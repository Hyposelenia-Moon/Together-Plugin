/**
 * 生日模块的业务编排
 *
 * 与 `modules/coop/index.js` 同构：只做「读事件 → 取配置 → 调状态机 → 落盘 → 回执」，
 * 状态规则在 `state.js`（纯函数）、持久化在 `store.js`、文案在 `text.js`、贺卡数据在 `view.js`。
 *
 * **跨模块数据由 app 层传入**（D1：三模块互不 import）：
 * 「一起玩过 N 次」来自联机的 `stats`，由 `apps/birthday.js` 读好塞进 `opts.plays`。
 */
import { ValidationError } from "../../components/base.js"
import { config } from "../../components/config.js"
import { log } from "../../components/logger.js"
import { renderDirect, TPL } from "../../components/render.js"
import { parseFullDate, parseMonthDay, parts } from "../../components/time.js"
import { LOCK_TIMEOUT_TEXT, LIST_MAX, MERGE_THRESHOLD } from "./constants.js"
import {
  daysOn,
  markSent,
  mdOf,
  register,
  refreshMembers,
  remove,
  sentKey,
  setFounding,
  toMs,
  todayPeople,
  upcomingDays,
  wasSent,
  yearsSince,
} from "./state.js"
import { listGroups, mutateBirthday, readBirthday } from "./store.js"
import { foundingCardText, listText, removedText, registeredText } from "./text.js"
import { cardData, foundingCardData, mergedCardData, shouldMerge } from "./view.js"

/** 当前配置里的生日段（每次现读，热重载才生效） */
const birthdayCfg = () => config?.birthday ?? {}

/** 群号，私聊直接拒绝（本模块只在群里工作） */
function needGroup(ctx) {
  const gid = ctx.groupId
  if (!gid) throw new ValidationError("这条命令要在群里用~")
  return gid
}

/** 群名：事件里带就用，不带就笼统叫「本群」 */
const groupNameOf = e => String(e?.group_name ?? e?.group?.name ?? "").trim() || "本群"

/**
 * 跑一次读改写
 *
 * 与联机模块同一套约定：锁超时是**用户可见**的失败，转成 ValidationError 回一句话；
 * 任务体自己抛的错原样抛出（那是真 bug，该进 error 日志）。
 */
async function run(gid, action) {
  const res = await mutateBirthday(gid, action)
  if (!res.ok) {
    if (res.reason === "task-failed") throw res.error
    throw new ValidationError(LOCK_TIMEOUT_TEXT)
  }
  const { data, result } = res.value
  if (!result.ok) throw new ValidationError(result.reason || "没做成，再试一次？")
  return { data, result }
}

/**
 * `#生日` 不带参数：列表（**文本**，§9.2 没要求出图）
 *
 * 名单里的昵称从 `e.group` 拿：`#生日` 是即时命令，有 `e` 可用，
 * 不像 cron 那样只能靠 `Bot.pickGroup()`。
 */
export async function list(ctx, e) {
  const gid = needGroup(ctx)
  const data = readBirthday(gid)
  const now = Date.now()
  const cfg = birthdayCfg()

  const rows = upcomingDays(data, {
    now,
    joinAnniversary: cfg.joinAnniversary !== false,
    limit: LIST_MAX,
  })

  const names = {}
  for (const row of rows) {
    if (!row.qq) continue
    names[row.qq] = await nicknameOf(e, row.qq)
  }

  return ctx.reply(
    listText(rows, {
      names,
      groupName: groupNameOf(e),
      emptyTip: `本群还没有登记生日，发 #生日 3-14 试试~`,
    }),
  )
}

/** 群昵称 → 名片 → QQ；拿不到就留空由 `listText` 兜底 */
async function nicknameOf(e, qq) {
  try {
    const member = e?.group?.pickMember?.(qq)
    if (member?.card) return String(member.card)
    if (member?.nickname) return String(member.nickname)
  } catch {
    /* 拿不到就用 QQ 尾号 */
  }
  return ""
}

/**
 * `#生日 <MM-DD>` / `#生日 <YYYY-MM-DD>`：登记（§7.5）
 *
 * 只改**自己**的数据。带年份才记年份，贺卡才显示年龄。
 */
export async function registerBirthday(ctx, e, arg) {
  const gid = needGroup(ctx)
  const raw = String(arg ?? "").trim()
  const now = Date.now()

  /** 先试完整日期，再试月日：`1998-03-14` 也能被 `parseMonthDay` 吃掉尾部，顺序不能反 */
  const full = parseFullDate(raw)
  const monthDay = full ? null : parseMonthDay(raw)

  if (!full && !monthDay) {
    throw new ValidationError("日期要像 3-14 或 1998-03-14 这样~")
  }

  const month = full?.month ?? monthDay.month
  const day = full?.day ?? monthDay.day
  const year = full?.year ?? null

  /** 登记前先算「还有几天」，与列表口径一致 */
  const md = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
  const rows = upcomingDays({ people: { [ctx.userId]: { md } } }, { now, joinAnniversary: false, limit: 1 })
  const days = rows[0]?.days ?? 0

  await run(gid, data => register(data, { qq: ctx.userId, month, day, year, now }))

  return ctx.reply(registeredText({ md, year, days }))
}

/** `#生日 删除`：清除自己的生日（§7.5） */
export async function removeBirthday(ctx) {
  const gid = needGroup(ctx)
  await run(gid, data => remove(data, { qq: ctx.userId }))
  return ctx.reply(removedText())
}

/** `#建群日 <YYYY-MM-DD>`：设置建群日（master，§9.1） */
export async function setGroupFounding(ctx, iso) {
  const gid = needGroup(ctx)
  const { result } = await run(gid, data => setFounding(data, { iso }))
  return ctx.reply(`记下啦，本群建群日是 ${result.founding}。到那天会发建群周年贺卡~`)
}

/**
 * 刷新成员表（§7.6）
 *
 * cron 拿不到 `e`，只能走 `Bot.pickGroup(gid).getMemberMap()`。
 * 拿不到就什么都不做——沿用上次缓存的 `joinTime`（§9.5）。
 */
async function refreshFromGroup(gid, { now, Bot }) {
  const group = Bot?.pickGroup?.(gid)
  if (typeof group?.getMemberMap !== "function") return { changed: false, members: 0 }

  let map
  try {
    map = await group.getMemberMap()
  } catch (err) {
    log("error", `[Together][birthday] 群 ${gid} 拉成员表失败：${String(err?.message ?? err)}`)
    return { changed: false, members: 0 }
  }

  const members = []
  for (const [qq, info] of map ?? []) members.push({ qq, joinTime: info?.join_time ?? 0 })

  const { result } = await run(gid, data => refreshMembers(data, { members, now }))
  return { changed: result.changed, members: members.length }
}

/**
 * 每小时整点扫描（§7.6）
 *
 * 只在 `notifyHour` 那一个整点干活；其余时刻直接返回，不做任何 IO。
 *
 * 顺序有讲究：**先刷新成员表再算日子** —— 不刷新的话今天新入群的人
 * 拿不到 `joinTime`，今年就发不出他的入群周年卡。
 *
 * @param opts.playsOf `(gid, qq) => number`，由 app 层注入（D1：跨模块数据只经 apps/ 传递）
 */
export async function sweep({ playsOf = () => 0 } = {}) {
  const Bot = globalThis.Bot
  const cfg = birthdayCfg()
  if (cfg.enabled === false) return { groups: 0, cards: 0 }

  const now = Date.now()
  const hour = parts(now).hour
  const notifyHour = Number(cfg.notifyHour)
  if (Number.isInteger(notifyHour) && hour !== notifyHour) return { groups: 0, cards: 0, skipped: "hour" }

  const groups = listGroups()
  if (!groups.length) return { groups: 0, cards: 0 }

  let cards = 0
  for (const gid of groups) {
    try {
      cards += await scanGroup(gid, { now, cfg, Bot, playsOf })
    } catch (err) {
      log("error", `[Together][birthday] 扫描群 ${gid} 失败：${String(err?.message ?? err)}`)
    }
  }
  return { groups: groups.length, cards }
}

/**
 * 扫一个群：刷新成员 → 算今天谁有日子 → 发卡 → 记 `sent`
 *
 * 发图**成功才写 `sent`**（§7.6）：图挂了不写标记，而不是「发过标记写了但消息没发出去」。
 * 注意每天只扫一次（cron 由 `notifyHour` 生成），所以图挂了当天不会自动补发 ——
 * 要补只能等第二天（那天若有别人的日子才顺带再试），或手动重启插件后重扫。
 */
async function scanGroup(gid, { now, cfg, Bot, playsOf = () => 0 }) {
  if (cfg.joinAnniversary !== false) await refreshFromGroup(gid, { now, Bot })

  const data = readBirthday(gid)
  const today = mdOf(now)
  const people = todayPeople(data, { now, joinAnniversary: cfg.joinAnniversary !== false })

  let sent = 0
  const pending = []

  for (const item of people) {
    /** 一人一天只发一张卡；今天发过就跳过 */
    const already = item.days.some(day => wasSent(data, { today, type: day.type, qq: item.qq }))
    if (already) continue
    pending.push(item)
  }

  /** 建群周年单独一张（§7.6 最后一行），与个人卡互不影响 */
  const foundingDue = foundingDueOf(data, { now, cfg })

  if (!pending.length && !foundingDue) return 0

  const send = async (data_, text) => {
    const group = Bot?.pickGroup?.(gid)
    if (typeof group?.sendMsg !== "function") return false
    try {
      await group.sendMsg(data_ ?? text)
      return true
    } catch (err) {
      log("error", `[Together][birthday] 向群 ${gid} 发贺卡失败：${String(err?.message ?? err)}`)
      return false
    }
  }

  /** 人多时合并成一张列表卡（§7.6） */
  if (shouldMerge(pending)) {
    const rows = await Promise.all(
      pending.map(async item => ({
        qq: item.qq,
        nickname: await nicknameOfBot(Bot, gid, item.qq),
        days: item.days,
        avatar: await avatarOfBot(Bot, gid, item.qq),
      })),
    )
    const card = mergedCardData({ groupName: groupNameOfBot(Bot, gid), people: rows, now })
    if (await sendImage(Bot, gid, card)) {
      await run(gid, data_ => {
        for (const item of pending) {
          for (const day of item.days) markSent(data_, { today, type: day.type, qq: item.qq })
        }
        return { data: data_, result: { ok: true, changed: true } }
      })
      sent++
    }
  } else {
    for (const item of pending) {
      const card = cardData({
        groupId: gid,
        groupName: groupNameOfBot(Bot, gid),
        qq: item.qq,
        nickname: await nicknameOfBot(Bot, gid, item.qq),
        days: item.days,
        person: item.person,
        now,
        plays: Number(playsOf(gid, item.qq)) || 0,
      })
      if (!(await sendImage(Bot, gid, card))) continue
      await run(gid, data_ => {
        for (const day of item.days) markSent(data_, { today, type: day.type, qq: item.qq })
        return { data: data_, result: { ok: true, changed: true } }
      })
      sent++
    }
  }

  if (foundingDue) {
    const card = foundingCardData({ groupName: groupNameOfBot(Bot, gid), years: foundingDue.years, groupId: gid })
    if (await sendImage(Bot, gid, card)) {
      await run(gid, data_ => markSent(data_, { today, type: "founding", qq: "" }))
      sent++
    }
  }

  return sent
}

/** 今天是不是建群周年（且还没发过） */
function foundingDueOf(data, { now, cfg }) {
  if (!data.groupFounding) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data.groupFounding)
  if (!m) return null
  if (`${m[2]}-${m[3]}` !== mdOf(now)) return null
  const years = yearsSince(toMs(Math.floor(new Date(`${data.groupFounding}T00:00:00+08:00`).getTime() / 1000)), now)
  if (years < 1) return null
  if (wasSent(data, { today: mdOf(now), type: "founding", qq: "" })) return null
  return { years }
}

/** cron 里拿昵称：优先群名片，其次昵称 */
async function nicknameOfBot(Bot, gid, qq) {
  try {
    const member = await Bot?.pickGroup?.(gid)?.pickMember?.(qq)
    return String(member?.card || member?.nickname || "")
  } catch {
    return ""
  }
}

/** cron 里拿头像 URL（§9.3 合并卡要 32px 头像） */
async function avatarOfBot(Bot, gid, qq) {
  try {
    const member = await Bot?.pickGroup?.(gid)?.pickMember?.(qq)
    const url = await member?.getAvatarUrl?.()
    return /^https?:\/\//.test(String(url ?? "")) ? String(url) : ""
  } catch {
    return ""
  }
}

/** cron 里拿群名 */
function groupNameOfBot(Bot, gid) {
  try {
    return String(Bot?.pickGroup?.(gid)?.name ?? "").trim() || "本群"
  } catch {
    return "本群"
  }
}

/**
 * 出图并发送
 *
 * 与联机模块的 `renderOrFallback` 不同：贺卡**没有文本兜底**（群里一天一条祝福，
 * 图挂了别退化成刷屏的纯文本）。
 * 所以这里只在真发出图时返回 true，调用方据此决定要不要写 `sent`。
 */
async function sendImage(Bot, gid, card) {
  const group = Bot?.pickGroup?.(gid)
  if (typeof group?.sendMsg !== "function") return false

  let img = null
  try {
    /** cron 没有 `e`，走不依赖 `e.runtime` 的那条渲染链（components/render.js 的 renderDirect） */
    img = await renderDirect(TPL.birthday, card)
  } catch (err) {
    log("error", `[Together][birthday] 贺卡渲染失败（群 ${gid}）：${String(err?.message ?? err)}`)
    return false
  }
  if (!img || img === true) return false

  try {
    await group.sendMsg(img)
    return true
  } catch (err) {
    log("error", `[Together][birthday] 向群 ${gid} 发贺卡失败：${String(err?.message ?? err)}`)
    return false
  }
}

export { MERGE_THRESHOLD, sentKey }
