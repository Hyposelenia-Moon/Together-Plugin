/**
 * 周报模块的业务编排
 *
 * 与 `modules/coop` / `modules/birthday` 同构，但多了两件别处没有的事：
 *   1. **常驻监听**：每条群消息都要计数（§7.7），所以有 `onMessage()` 与内存计数
 *   2. **定时落盘**：内存计数每 60s 原子写一次（§10.4），由 `flush()` 完成
 *
 * 跨模块数据由 app 层注入（D1）：本周日子来自生日模块，走 `opts.daysOf`，
 * 本模块不 import `modules/birthday`。
 */
import { config, moduleEnabled } from "../../components/config.js"
import { log } from "../../components/logger.js"
import { renderDirect, renderOrFallback, TPL } from "../../components/render.js"
import { readState } from "../../components/state.js"
import { isoWeekOf, parts, weekId } from "../../components/time.js"
import { LIMITS } from "../../components/constants.js"
import { HIGHLIGHT_LOST, NO_DATA_TIP, QUIET_TIP } from "./constants.js"
import { pickHighlights } from "./highlight.js"
import { aggregate, emptyCurrent, recordMessage, rollWeek } from "./state.js"
import { listGroups, readReport, writeReport } from "./store.js"
import { weeklyText } from "./text.js"
import { weeklyData } from "./view.js"

/** 当前配置里的周报段（每次现读，热重载才生效） */
const reportCfg = () => config?.report ?? {}

/* ------------------------------------------------------------ 内存计数 */

/**
 * 内存里的本周数据：`群号 → 数据`
 *
 * 只在第一次 `onMessage` / `flush` / `sweep` 时从磁盘读一次，
 * 之后每条消息都只改内存（§10.4：每群每秒 < 10 条也扛得住）。
 */
const cache = new Map()
/** 有变化、等着落盘的群 */
const dirty = new Set()
/** 群级开关的短缓存：每条消息都读一次 state.json 就白做了内存计数 */
let enabledCache = new Map()
let enabledAt = 0
/** 本周已经发过周报的群（内存去重，重启后可能重发一次，可接受） */
const sentWeeks = new Set()

/** 测试用：清掉内存状态 */
export function resetCache() {
  cache.clear()
  dirty.clear()
  sentWeeks.clear()
  enabledCache = new Map()
  enabledAt = 0
}

/** 取本群数据（缓存优先） */
function entryOf(gid) {
  const key = String(gid)
  let entry = cache.get(key)
  if (!entry) {
    entry = { data: readReport(key) }
    cache.set(key, entry)
  }
  return entry
}

/** 群级开关：`state.json` 的显式值 + 全局配置，60s 刷一次 */
function refreshEnabled(now = Date.now()) {
  if (now - enabledAt < LIMITS.flushIntervalMs && enabledCache.size) return
  const state = readState()
  enabledCache = new Map()
  for (const gid of new Set([...listGroups(), ...cache.keys()])) {
    enabledCache.set(String(gid), moduleEnabled(state, String(gid), "report"))
  }
  enabledAt = now
}

/** 本群周报是否开着（全局 + 群级） */
export function groupEnabled(gid, now = Date.now()) {
  if (reportCfg().enabled === false) return false
  refreshEnabled(now)
  const key = String(gid)
  if (!enabledCache.has(key)) enabledCache.set(key, moduleEnabled(readState(), key, "report"))
  return enabledCache.get(key) === true
}

/* ------------------------------------------------------------ 采集 */

/**
 * 把一条群消息摊成计数字段（§6.3 的读字段清单）
 *
 * 只读**结构**，不读正文内容：文本只取长度，图片 / 语音 / at / reply 只数个数。
 */
export function parseMessage(e) {
  const segments = Array.isArray(e?.message) ? e.message : []
  let len = 0
  let images = 0
  let voices = 0
  let ats = 0
  let replyTo = 0

  for (const seg of segments) {
    if (!seg || typeof seg !== "object") continue
    switch (seg.type) {
      case "text":
        len += [...String(seg.text ?? "")].length
        break
      case "image":
        images++
        break
      case "record":
        voices++
        break
      case "at":
        ats++
        break
      case "reply":
        replyTo = Number(seg.id) || 0
        break
      default:
        break
    }
  }

  return {
    qq: String(e?.user_id ?? ""),
    /** 事件时间是秒，数据里统一用毫秒 */
    at: Number(e?.time) ? Number(e.time) * 1000 : Date.now(),
    id: Number(e?.message_id) || 0,
    len,
    images,
    voices,
    ats,
    replyTo,
  }
}

/**
 * 记一条群消息（§7.7）
 *
 * 三个前置判断按「最便宜的最先」排：自己发的不算 → 私聊不算 → 模块关着不算。
 *
 * @returns {{recorded: boolean, reason?: string}}
 */
export function onMessage(e) {
  const gid = String(e?.group_id ?? "")
  if (!gid) return { recorded: false, reason: "not-group" }
  if (String(e?.user_id ?? "") === String(e?.self_id ?? "")) return { recorded: false, reason: "self" }
  if (!groupEnabled(gid)) return { recorded: false, reason: "disabled" }

  const cfg = reportCfg()
  const entry = entryOf(gid)
  const now = Date.now()

  /** 跨周了先收尾，否则周一凌晨的消息会记进上一周 */
  if (entry.data.current?.week !== weekId(now)) rollWeek(entry.data, { now })

  const { changed } = recordMessage(entry.data.current, parseMessage(e), {
    ringMax: LIMITS.msgRingMax,
    charsMax: LIMITS.charsPerMsgMax,
    /** `highlight=false` 时连候选环都不维护（§10.5） */
    keepRing: cfg.highlight !== false,
  })
  if (changed) dirty.add(gid)
  return { recorded: changed }
}

/**
 * 落盘（§10.4）
 *
 * 只写**变了的群**；群开关关掉后已采集的当前周数据在这里清空（§10.5）。
 *
 * @returns {{written: number, cleared: number, failed: number}}
 */
export function flush() {
  refreshEnabled()
  let written = 0
  let cleared = 0
  let failed = 0

  for (const [gid, entry] of cache) {
    /** 关掉采集的群：手上这份直接作废，不留半周数据 */
    if (!groupEnabled(gid)) {
      const empty = emptyCurrent(weekId(), Date.now())
      entry.data.current = empty
      dirty.delete(gid)
      cleared++
      continue
    }
    if (!dirty.has(gid)) continue
    if (writeReport(gid, entry.data)) written++
    else failed++
    dirty.delete(gid)
  }
  return { written, cleared, failed }
}

/* ------------------------------------------------------------ 渲染 */

/** 群对象：优先 `Bot.pickGroup`（cron 与命令都能用），退回事件上的 `e.group` */
function groupOf(Bot, e, gid) {
  try {
    const group = Bot?.pickGroup?.(gid)
    if (group) return group
  } catch {
    /* 拿不到就退回事件里的 */
  }
  return e?.group ?? null
}

/** 昵称：群名片 → 昵称 → 空（由 view 兜底成 QQ 尾号） */
async function nicknameOf(group, qq) {
  try {
    const member = await group?.pickMember?.(qq)
    return String(member?.card || member?.nickname || "")
  } catch {
    return ""
  }
}

/** 头像 URL（取不到返回空串，模板画首字色块） */
async function avatarOf(group, qq) {
  try {
    const member = await group?.pickMember?.(qq)
    const url = await member?.getAvatarUrl?.()
    return /^https?:\/\//.test(String(url ?? "")) ? String(url) : ""
  } catch {
    return ""
  }
}

/** 查昵称与头像（只查榜上的人，不多查） */
async function bindingsOf(group, qqs) {
  const names = {}
  const avatars = {}
  for (const qq of qqs) {
    names[qq] = await nicknameOf(group, qq)
    avatars[qq] = await avatarOf(group, qq)
  }
  return { names, avatars }
}

/** 高能片段：取原文走 `group.getMsg(id)`（§7.9 第 2 条），不落库不写日志 */
function fetchTextOf(group) {
  return async id => {
    if (typeof group?.getMsg !== "function") return null
    const msg = await group.getMsg(id)
    if (!msg) return null
    const segments = Array.isArray(msg.message) ? msg.message : []
    /** 带图片 / 语音的候选跳过（§7.9 第 3 条） */
    const media = segments.some(seg => seg?.type === "image" || seg?.type === "record")
    const text = segments
      .filter(seg => seg?.type === "text")
      .map(seg => String(seg.text ?? ""))
      .join(" ")
    return { text, media }
  }
}

/**
 * 把汇总拼成图数据（要异步查昵称 / 头像 / 日子，所以单独一层）
 *
 * @param opts.daysOf `(gid, {from, to}) => Array<{name, label}>`，由 app 层注入
 */
async function buildView(summary, { gid, e, Bot, groupName, compare, partial, daysOf }) {
  const group = groupOf(Bot, e, gid)
  const cfg = reportCfg()
  const topN = Number(cfg.topN) || 5

  const qqs = new Set((summary.ranking ?? []).slice(0, Math.max(topN, LIMITS.highlightTop)).map(r => r.qq))
  const candidates = cfg.highlight === false ? [] : summary.candidates ?? []
  const highlights = candidates.length
    ? await pickHighlights(candidates, {
        fetchText: fetchTextOf(group),
        top: LIMITS.highlightTop,
        len: LIMITS.highlightLen,
        showContent: cfg.showContent !== false,
      })
    : []
  /** 高能片段也要昵称，补进查询集合 */
  for (const item of highlights) qqs.add(item.qq)
  if (summary.late?.qq) qqs.add(summary.late.qq)

  const { names, avatars } = await bindingsOf(group, [...qqs])

  let days = []
  if (typeof daysOf === "function") {
    try {
      days = await daysOf(gid, { from: summary.from, to: summary.to, week: summary.week })
    } catch (err) {
      log("error", `[Together][report] 取本周日子失败（群 ${gid}）：${String(err?.message ?? err)}`)
      days = []
    }
  }

  return weeklyData(summary, {
    groupName,
    names,
    avatars,
    days,
    highlights,
    compare,
    topN,
    partial,
  })
}

/* ------------------------------------------------------------ 命令入口 */

/**
 * `#周报`：最近一个完整周（没有就退化成「本周至今」，§10.3）
 *
 * @param opts.daysOf 同 `buildView`
 */
export async function show(ctx, e, { daysOf = null } = {}) {
  const gid = String(ctx?.groupId ?? "")
  const now = Date.now()
  const cfg = reportCfg()
  const data = readReport(gid)
  const week = weekId(now)

  const currentHasData = Boolean(
    Object.keys(data.current?.members ?? {}).length || (data.current?.msgs ?? []).length,
  )

  let summary = null
  let partial = false
  if (data.current?.week === week) {
    if (currentHasData) {
      summary = aggregate(data.current, { now })
      partial = true
    } else if (data.last?.summary) {
      summary = data.last.summary
    }
  } else if (currentHasData) {
    /** 停机跨周：手上这份本身就是已结束的一周 */
    summary = aggregate(data.current, { now })
  } else if (data.last?.summary) {
    summary = data.last.summary
  }

  if (!summary) return ctx.reply(NO_DATA_TIP)
  if (Number(summary.totals?.msgs ?? 0) < (Number(cfg.minMessages) || 0)) return ctx.reply(QUIET_TIP)

  const compare = data.last?.summary?.totals ?? null
  const Bot = globalThis.Bot
  const groupName = String(groupOf(Bot, e, gid)?.name ?? e?.group_name ?? "").trim() || "本群"

  /** 渲染前才拼数据：图挂了也不白查一堆昵称 */
  let view = null
  const makeData = async () => {
    view = await buildView(summary, { gid, e, Bot, groupName, compare, partial, daysOf })
    return view
  }

  return renderOrFallback(ctx, e, TPL.report, makeData, weeklyText(await makeData()))
}

/* ------------------------------------------------------------ 定时任务 */

/**
 * 每小时整点（§6.4 / §7.7）
 *
 * 三件事，顺序不能反：
 *   1. `flush()` 把上一分钟攒的计数落盘
 *   2. 跨周收尾（周一 00:00 那一次把上周塞进 `last`）
 *   3. 到点发周报（`sendWeekday` + `sendHour`）
 *
 * @param opts.daysOf 同 `buildView`
 */
export async function sweep({ daysOf = null } = {}) {
  const cfg = reportCfg()
  if (cfg.enabled === false) return { groups: 0, sent: 0 }

  const now = Date.now()
  const flushed = flush()

  /** 2. 跨周收尾：磁盘上的数据也要收，不只是内存里的 */
  let rolled = 0
  for (const gid of listGroups()) {
    const entry = entryOf(gid)
    const res = rollWeek(entry.data, { now })
    if (res.changed) {
      dirty.add(gid)
      if (res.rolled) rolled++
    }
  }
  if (dirty.size) flush()

  /** 3. 到点发周报 */
  const p = parts(now)
  const weekday = p.weekday === 0 ? 7 : p.weekday
  const sendWeekday = Number(cfg.sendWeekday) || 1
  const sendHour = Number(cfg.sendHour) || 0
  if (cfg.autoSend === false || weekday !== sendWeekday || p.hour !== sendHour) {
    return { groups: cache.size, sent: 0, rolled, flushed: flushed.written }
  }

  const Bot = globalThis.Bot
  const minMessages = Number(cfg.minMessages) || 0
  let sent = 0
  for (const gid of listGroups()) {
    try {
      if (!groupEnabled(gid)) continue
      const entry = entryOf(gid)
      const summary = entry.data.last?.summary
      if (!summary) continue
      /** 一周只发一次（内存去重：重启后可能重发，可接受） */
      const key = `${gid}:${summary.week}`
      if (sentWeeks.has(key)) continue
      if (Number(summary.totals?.msgs ?? 0) < minMessages) continue

      const group = Bot?.pickGroup?.(gid)
      if (typeof group?.sendMsg !== "function") continue

      const view = await buildView(summary, {
        gid,
        e: null,
        Bot,
        groupName: String(group.name ?? "").trim() || "本群",
        compare: null,
        partial: false,
        daysOf,
      })
      const img = await renderDirect(TPL.report, view)
      if (!img || img === true) continue
      await group.sendMsg(img)
      sentWeeks.add(key)
      sent++
    } catch (err) {
      log("error", `[Together][report] 群 ${gid} 发周报失败：${String(err?.message ?? err)}`)
    }
  }
  return { groups: cache.size, sent, rolled, flushed: flushed.written }
}

/** 上周的 ISO 周号（测试与文案用） */
export const previousWeek = (now = Date.now()) => {
  const iso = isoWeekOf(now - 7 * 24 * 3600 * 1000)
  return `${iso.year}-W${String(iso.week).padStart(2, "0")}`
}

export { HIGHLIGHT_LOST, weeklyText }
