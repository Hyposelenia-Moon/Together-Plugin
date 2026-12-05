/**
 * 周报计数与汇总（**纯函数**，不碰文件、不碰网络）
 *
 * 设计文档 §5.3 / §7.7 / §10.2 的落地：
 *   - 每条群消息只做计数，**不存正文**（隐私，§10.5）
 *   - 候选环只存 id / qq / 时间 / 长度 / 被回复数，超长丢最旧（§5.3）
 *   - 周界按 ISO 周（周一首日，+08:00），跨周由 `rollWeek()` 收尾
 *
 * 这一层之所以要纯：`report-record` / `report-aggregate` 两套件全靠它，
 * 不起框架、不写文件也能把口径钉死。
 */
import { DAY_MS, formatDay, isoWeekOf, parts, weekId, weekRange } from "../../components/time.js"
import { LATE_HOURS } from "./constants.js"

export const REPORT_SCHEMA = 1

/** 空的一周 */
export const emptyCurrent = (week = "", now = Date.now()) => ({
  week,
  startedAt: now,
  members: {},
  peak: null,
  /**
   * 正在累计的这一分钟
   *
   * 只留一个 `peak` 是不够的：峰值要等这一分钟结束才知道它有多高，
   * 所以拿 `minute` 记「当前这一轮」，结束时再和 `peak` 比（见 `recordMessage`）。
   */
  minute: null,
  msgs: [],
})

/** 空结构（新建或坏文件重建都用它） */
export const emptyReport = (groupId, now = Date.now()) => ({
  schema: REPORT_SCHEMA,
  group: String(groupId),
  current: emptyCurrent(weekId(now), now),
  last: null,
})

const emptyMember = () => ({
  msgs: 0,
  chars: 0,
  images: 0,
  voices: 0,
  ats: 0,
  /** 有发言的日期（`YYYY-MM-DD`），最多 7 个 */
  days: [],
  /** 24 个小时的分布 */
  hours: new Array(24).fill(0),
  lastAt: 0,
})

/** 把上一分钟的累计结算进 `peak` */
export function settleMinute(current) {
  const run = current.minute
  if (!run) return
  if (!current.peak || run.count > current.peak.count) current.peak = { minute: run.key, count: run.count }
  current.minute = null
}

/**
 * 记一条群消息（§7.7 / §10.2）
 *
 * 只做计数：**调用方负责把正文长度算好**（`len`），这里不看消息内容。
 *
 * @param current 本周数据（会被就地修改）
 * @param msg {qq, at, id, len, images, voices, ats, replyTo}
 *   - `len` 文本长度（调用方已按 `charsPerMsgMax` 截断前的原值）
 *   - `images` / `voices` / `ats` 本条消息里各类段的数量
 *   - `replyTo` 被回复消息的 id（没有就不传）
 * @param opts {ringMax, charsMax, keepRing}
 *   - `keepRing=false` 时连候选环都不维护（§10.5：`highlight=false`）
 * @returns {{changed: boolean}}
 */
export function recordMessage(current, msg, { ringMax = 1500, charsMax = 500, keepRing = true } = {}) {
  const qq = String(msg?.qq ?? "")
  const at = Number(msg?.at)
  if (!qq || !Number.isFinite(at) || at <= 0) return { changed: false }

  const p = parts(at)
  const hour = p.hour
  const day = formatDay(at)
  const len = Math.max(0, Number(msg?.len) || 0)

  const member = current.members[qq] ?? (current.members[qq] = emptyMember())
  member.msgs += 1
  member.chars += Math.min(len, charsMax)
  member.images += Math.max(0, Number(msg?.images) || 0)
  member.voices += Math.max(0, Number(msg?.voices) || 0)
  member.ats += Math.max(0, Number(msg?.ats) || 0)
  member.hours[hour] = (member.hours[hour] ?? 0) + 1
  if (!member.days.includes(day) && member.days.length < 7) member.days.push(day)
  member.lastAt = at

  /** 分钟峰值：同一分钟累加，换分钟时先结算上一轮 */
  const minute = Math.floor(at / 60000)
  if (current.minute?.key === minute) current.minute.count += 1
  else {
    settleMinute(current)
    current.minute = { key: minute, count: 1 }
  }

  if (!keepRing) return { changed: true }

  /** 被回复数只在候选环内统计（§10.2）：出了环就是「统计不到」，不猜 */
  const replyTo = Number(msg?.replyTo)
  if (Number.isFinite(replyTo) && replyTo > 0) {
    const target = current.msgs.find(item => Number(item.id) === replyTo)
    if (target) target.replies = (Number(target.replies) || 0) + 1
  }

  /** 只有真带文字的消息进候选环（高能片段要的是「说了什么」） */
  if (len > 0 && Number(msg?.id) > 0) {
    current.msgs.push({ id: Number(msg.id), qq, at, len, replies: 0 })
    if (current.msgs.length > ringMax) current.msgs.splice(0, current.msgs.length - ringMax)
  }

  return { changed: true }
}

/** 活跃榜：按条数降序，条数相同按字符数降序，再按 QQ 升序保证稳定 */
const rankOf = members =>
  Object.entries(members)
    .map(([qq, m]) => ({ qq, msgs: m.msgs, chars: m.chars, images: m.images, voices: m.voices, ats: m.ats }))
    .sort((a, b) => b.msgs - a.msgs || b.chars - a.chars || a.qq.localeCompare(b.qq))

/** 24 小时分布：所有人加起来 */
function hoursOf(members) {
  const hours = new Array(24).fill(0)
  for (const m of Object.values(members)) for (let i = 0; i < 24; i++) hours[i] += m.hours?.[i] ?? 0
  return hours
}

/** 凌晨最活跃的人（00:00–05:59），没有则 null */
function lateOf(members) {
  let best = null
  for (const [qq, m] of Object.entries(members)) {
    const msgs = LATE_HOURS.reduce((sum, h) => sum + (m.hours?.[h] ?? 0), 0)
    if (msgs <= 0) continue
    if (!best || msgs > best.msgs || (msgs === best.msgs && qq.localeCompare(best.qq) < 0)) best = { qq, msgs }
  }
  return best
}

/**
 * 汇总一周（§7.8 的 view model，除了需要异步查的昵称 / 头像 / 日子）
 *
 * @param current 本周数据
 * @param opts.now 结算时刻（默认现在）
 * @returns 汇总对象；`from` / `to` 是 `MM-DD`，`week` 是 `YYYY-Www`
 */
export function aggregate(current, { now = Date.now() } = {}) {
  settleMinute(current)

  const members = current?.members ?? {}
  const ranking = rankOf(members)
  const hours = hoursOf(members)
  const totals = {
    msgs: ranking.reduce((sum, r) => sum + r.msgs, 0),
    members: ranking.length,
    images: ranking.reduce((sum, r) => sum + r.images, 0),
    voices: ranking.reduce((sum, r) => sum + r.voices, 0),
    /** 有发言的天数：取所有人 days 的并集 */
    activeDays: new Set(Object.values(members).flatMap(m => m.days ?? [])).size,
  }

  const week = current?.week ?? weekId(now)
  const range = weekRange(week)
  const iso = isoWeekOf(range?.start ?? now)

  return {
    week,
    weekNo: iso.week,
    from: range ? formatDay(range.start).slice(5) : "",
    to: range ? formatDay(range.end).slice(5) : "",
    totals,
    ranking,
    hours,
    peak: current?.peak ?? null,
    late: lateOf(members),
    /** 候选环里的高能候选（未取原文，§7.9 由 highlight.js 处理） */
    candidates: (current?.msgs ?? []).filter(item => Number(item.replies) > 0),
    activeDays: totals.activeDays,
  }
}

/**
 * 跨周收尾（§10.3）
 *
 * 只要 `current.week` 与「现在所属的 ISO 周」不一致就收尾一次：
 * 把本周汇总塞进 `last`，再开一个干净的当前周。
 * **不补算中间缺失的周** —— 停机三周回来只保留最后一次汇总，缺失就缺失。
 *
 * @returns {{changed: boolean, rolled: boolean, week?: string}}
 */
export function rollWeek(data, { now = Date.now() } = {}) {
  const week = weekId(now)
  const current = data?.current
  if (!current) {
    data.current = emptyCurrent(week, now)
    return { changed: true, rolled: false }
  }
  if (current.week === week) return { changed: false, rolled: false }

  const summary = aggregate(current, { now })
  data.last = { week: current.week, summary }
  data.current = emptyCurrent(week, now)
  return { changed: true, rolled: true, week: current.week }
}

/** 现在是不是「这一周还没结束」（`#周报` 用，§10.3） */
export const isCurrentWeek = (week, now = Date.now()) => week === weekId(now)

/** 一天有多少毫秒（模板算柱状图高度时会用到） */
export const MS_PER_DAY = DAY_MS
