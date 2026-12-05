/**
 * 生日状态机（**纯函数**）
 *
 * 与 `modules/coop/state.js` 同构：入参永远是 `(data, 动作参数, 上下文)`，
 * 出参永远是 `{data, result}`；不读 fs、不发消息、不看真实时间（`now` 由调用方传）。
 *
 * 三件事在这里算清楚，测试不用起框架：
 *   1. **下一次发生**：`MM-DD` → 从 `now` 往后最近的哪一天（跨年自动顺延，§9.2）
 *   2. **当天命中**：谁今天过生日 / 入群满年 / 建群满年（§7.6）
 *   3. **发过没发**：`sent[today]` 去重（§5.2）
 */
import { isValidMonthDay } from "../../components/time.js"
import { DAY_TYPES, SENT_MAX_PER_DAY } from "./constants.js"

const fail = (data, reason) => ({ data, result: { ok: false, changed: false, reason } })
const done_ = (data, extra = {}) => ({ data, result: { ok: true, changed: true, ...extra } })

/**
 * `"03-14"` → `{month: 3, day: 14}`；不合法返回 null
 *
 * 合法性交给 `components/time.js` 的 `isValidMonthDay`（唯一来源）：
 * 它按闰年判，所以 **02-29 允许登记**（§5.6：平年触发时顺延到 03-01），
 * 而 02-30 这类不存在的日期会被拒。
 */
export function splitMd(md) {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(String(md ?? "").trim())
  if (!m) return null
  const month = Number(m[1])
  const day = Number(m[2])
  if (!isValidMonthDay(month, day)) return null
  return { month, day }
}

/**
 * 某年的某月某日 00:00（+08:00）→ 毫秒时间戳
 *
 * 用 `Date.UTC` 而不是 `new Date("2026-02-29T...")`：后者对非法日期返回 `NaN`，
 * 而 `Date.UTC` 会**自动进位**（`Date.UTC(2026, 1, 29)` → 03-01），
 * 正是 §5.6 要的「平年的 2-29 按 03-01 计」。
 *
 * 反过来，要判断一个日期**是否真实存在**时不能用它，见 `strictDate`。
 */
function dateOf(year, month, day) {
  const ts = Date.UTC(Number(year), Number(month) - 1, Number(day)) - 8 * 3600 * 1000
  return Number.isFinite(ts) ? ts : null
}

/**
 * 严格校验「这一天真实存在」并返回时间戳
 *
 * 与 `dateOf` 的区别：`2024-02-30` 在这里返回 null（真实日期里没有 2 月 30 日），
 * 而在 `dateOf` 里会进位成 03-01。`#建群日` 必须用它——用户敲错日期要报错，不能悄悄改。
 */
function strictDate(year, month, day) {
  const y = Number(year)
  const m = Number(month)
  const d = Number(day)
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null
  if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const probe = new Date(Date.UTC(y, m - 1, d))
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null
  return probe.getTime() - 8 * 3600 * 1000
}

/** `Date` 的 +08:00 年 / 月 / 日 */
function ymd(ts) {
  const d = new Date(Number(ts) + 8 * 3600 * 1000)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }
}

/** `YYYY-MM-DD`（+08:00） */
export function isoDay(ts) {
  const { year, month, day } = ymd(ts)
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

/** `MM-DD`（+08:00） */
export function mdOf(ts) {
  const { month, day } = ymd(ts)
  return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

/** 秒级时间戳（`join_time`）→ 毫秒；0 / 缺失 / 非法都返回 0 */
export function toMs(seconds) {
  const n = Number(seconds)
  if (!Number.isFinite(n) || n <= 0) return 0
  /** 已经是毫秒的（手改过的数据）就别再乘 1000 */
  return n > 1e12 ? Math.floor(n) : Math.floor(n * 1000)
}

/**
 * 下一次发生的时间戳
 *
 * 口径（§9.2）：从 `now` 当天开始找，**当天也算**（今天过生日要排最前），
 * 当年没有就顺延到明年。跨年自动处理，不需要调用方判断。
 *
 * @returns {number|null} 毫秒时间戳；`md` 不合法返回 null
 */
export function nextOccurrence(md, now) {
  const parts = splitMd(md)
  if (!parts) return null
  const today = ymd(now)
  const todayStart = dateOf(today.year, today.month, today.day)
  if (todayStart === null) return null

  const thisYear = dateOf(today.year, parts.month, parts.day)
  if (thisYear !== null && thisYear >= todayStart) return thisYear

  const nextYear = dateOf(today.year + 1, parts.month, parts.day)
  return nextYear
}

/**
 * 离下一次发生还有几天（0 = 就在今天）
 *
 * @returns {number|null}
 */
export function daysUntil(md, now) {
  const target = nextOccurrence(md, now)
  if (target === null) return null
  const today = ymd(now)
  const todayStart = dateOf(today.year, today.month, today.day)
  return Math.round((target - todayStart) / (24 * 3600 * 1000))
}

/**
 * 周年年数：`当前年 - 起始年`，起始年当年不算（§5.6）
 *
 * @param startMs 起始时间（毫秒）
 * @param now 当前时间（毫秒）
 * @returns {number} 0 表示当年，调用方据此跳过
 */
export function yearsSince(startMs, now) {
  const start = Number(startMs)
  if (!Number.isFinite(start) || start <= 0) return 0
  return ymd(now).year - ymd(start).year
}

/**
 * 生日年龄：只有登记了年份才有
 *
 * @param year 出生年（如 1998）
 * @returns {number} 0 表示没登记年份
 */
export function ageOf(year, now) {
  const y = Number(year)
  if (!Number.isInteger(y) || y < 1900) return 0
  const age = ymd(now).year - y
  return age > 0 && age < 200 ? age : 0
}

/** 某人今天有哪些日子（§7.6 的 `days` 数组） */
export function daysOn(person, { todayMd, now, joinAnniversary = true }) {
  const days = []
  if (person?.md === todayMd) {
    days.push({ type: DAY_TYPES.birthday, years: 0, age: ageOf(person?.year, now) })
  }
  if (joinAnniversary) {
    const joined = toMs(person?.joinTime)
    if (joined && mdOf(joined) === todayMd) {
      const years = yearsSince(joined, now)
      /** 当年入群不算周年（§5.6） */
      if (years >= 1) days.push({ type: DAY_TYPES.join, years, age: 0 })
    }
  }
  return days
}

/** 某人最近的一次日子（列表用；生日与入群周年各算一次，取更近的） */
export function nearestOf(person, { now, joinAnniversary = true }) {
  const candidates = []
  if (person?.md) {
    const at = nextOccurrence(person.md, now)
    if (at !== null) candidates.push({ type: DAY_TYPES.birthday, md: person.md, at, age: ageOf(person?.year, now), years: 0 })
  }
  if (joinAnniversary) {
    const joined = toMs(person?.joinTime)
    if (joined) {
      const md = mdOf(joined)
      let at = nextOccurrence(md, now)
      /**
       * 入群当年不算周年（§5.6）：今年入群的人，下一个「周年」在**明年**，
       * 所以今年那一次要跳过，否则列表里会出现「入群 0 周年」。
       */
      if (at !== null && ymd(at).year - ymd(joined).year < 1) at = nextOccurrence(md, at + 24 * 3600 * 1000)
      if (at !== null) {
        const years = ymd(at).year - ymd(joined).year
        if (years >= 1) candidates.push({ type: DAY_TYPES.join, md, at, age: 0, years })
      }
    }
  }
  if (!candidates.length) return null
  /** 同一天生日优先于入群周年（§9.1 生日在前） */
  candidates.sort((a, b) => a.at - b.at || (a.type === DAY_TYPES.birthday ? -1 : 1))
  return candidates[0]
}

/**
 * 离某个时间戳还有几天（0 = 就在今天）
 *
 * 不能用 `daysUntil(md, now)` 反推：`nearestOf` 可能因为「当年不算周年」
 * 把下一次推到**明年**，这时 `md` 对应的今年那一天已经过去了，反推会算成过去的天数。
 */
export function daysUntilAt(at, now) {
  const target = Number(at)
  if (!Number.isFinite(target)) return null
  const today = ymd(now)
  const todayStart = dateOf(today.year, today.month, today.day)
  if (todayStart === null) return null
  return Math.round((target - todayStart) / (24 * 3600 * 1000))
}

/**
 * 本群最近的日子（`#生日` 列表，§9.2）
 *
 * 每人取最近的一次；按「下一次发生」升序；最多 `limit` 行。
 * 同一天有多人时保持稳定顺序（按 QQ 升序），避免每次刷新顺序乱跳。
 *
 * @returns {Array<{qq, type, md, at, days, age, years}>}
 */
export function upcomingDays(data, { now, joinAnniversary = true, limit = 10, groupFounding } = {}) {
  const rows = []
  const people = data?.people ?? {}
  /** 建群日就在数据里，默认自己取，省得每个调用方都记得传 */
  const foundingIso = groupFounding ?? data?.groupFounding ?? ""

  for (const [qq, person] of Object.entries(people)) {
    const nearest = nearestOf(person, { now, joinAnniversary })
    if (!nearest) continue
    rows.push({ qq, ...nearest, days: daysUntilAt(nearest.at, now) ?? 0 })
  }

  /** 建群周年也进列表（§9.1 第三类），但没有「人」，`qq` 留空 */
  if (foundingIso) {
    const founding = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(foundingIso))
    if (founding) {
      const md = `${founding[2]}-${founding[3]}`
      const at = nextOccurrence(md, now)
      if (at !== null) {
        const years = ymd(at).year - Number(founding[1])
        if (years >= 1) rows.push({ qq: "", type: DAY_TYPES.founding, md, at, days: daysUntilAt(at, now) ?? 0, age: 0, years })
      }
    }
  }

  rows.sort((a, b) => a.at - b.at || String(a.qq).localeCompare(String(b.qq)))
  return rows.slice(0, limit)
}

/**
 * 登记生日（§7.5）
 *
 * 只改自己那一条；`joinTime` / `firstSeen` 保留不动。
 */
export function register(data, { qq, month, day, year = null, now }) {
  const key = String(qq)
  if (!key) return fail(data, "拿不到你的 QQ 号，稍后再试~")

  const md = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
  const person = data.people[key] ?? { joinTime: 0, firstSeen: Number(now) || 0 }
  person.md = md
  if (Number.isInteger(year) && year > 1900) person.year = Number(year)
  else delete person.year
  if (!person.firstSeen) person.firstSeen = Number(now) || 0
  data.people[key] = person

  return done_(data, { person, md, year: person.year ?? null })
}

/** 删除自己的生日（保留 `joinTime` / `firstSeen`，§7.5） */
export function remove(data, { qq }) {
  const key = String(qq)
  const person = data.people?.[key]
  if (!person || !person.md) return fail(data, "你还没登记过生日~")

  delete person.md
  delete person.year
  /** 什么都没剩就把整条删掉，别留空对象污染数据文件 */
  if (!person.joinTime && !person.firstSeen) delete data.people[key]

  return done_(data, { person })
}

/** 设置建群日（§9.1，master） */
export function setFounding(data, { iso }) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim())
  if (!m) return fail(data, "日期格式要像 2024-06-01 这样~")

  const ts = strictDate(m[1], m[2], m[3])
  if (ts === null) return fail(data, "这一天不存在，检查一下月份和日期~")

  data.groupFounding = `${m[1]}-${m[2]}-${m[3]}`
  return done_(data, { founding: data.groupFounding })
}

/**
 * 用成员表刷新 `joinTime` / `firstSeen`（§5.2 / §7.6）
 *
 * 只更新这两个字段，**不动 `md` / `year`** —— 生日是用户自己登记的，成员表里没有。
 * 拿不到 `joinTime` 的成员沿用上次缓存（§9.5）；从没见过的人记下 `firstSeen`。
 *
 * @param members Array<{qq, joinTime}>（`joinTime` 是秒级时间戳，0 表示拿不到）
 * @returns {{data, result:{changed: boolean, added: number, updated: number}}}
 */
export function refreshMembers(data, { members = [], now } = {}) {
  let added = 0
  let updated = 0

  for (const member of members) {
    const key = String(member?.qq ?? "")
    if (!key) continue
    const joined = toMs(member?.joinTime)

    let person = data.people[key]
    if (!person) {
      person = { joinTime: joined || 0, firstSeen: Number(now) || 0 }
      data.people[key] = person
      added++
      continue
    }
    if (!person.firstSeen) {
      person.firstSeen = Number(now) || 0
      updated++
    }
    /** 只在新值可用时才覆盖，拿不到就保留旧值（§9.5） */
    if (joined && joined !== person.joinTime) {
      person.joinTime = joined
      updated++
    }
  }

  return { data, result: { ok: true, changed: added > 0 || updated > 0, added, updated } }
}

/**
 * 今天发过没（§5.2 的 `sent` 去重）
 *
 * 键是 `YYYY-MM-DD`，值是 `["birthday:100000001", "join:100000002"]` 这类串。
 */
export function sentKey(type, qq) {
  return `${type}:${qq || "group"}`
}

export function wasSent(data, { today, type, qq }) {
  const list = data?.sent?.[today]
  return Array.isArray(list) && list.includes(sentKey(type, qq))
}

/**
 * 记一条「今天发过」
 *
 * 顺手丢掉跨天的旧键：只留今天与前一天的（凌晨扫描可能还在处理昨天的尾巴）。
 * 不无脑清空是因为「发图成功才写 sent」在跨零点时可能补写昨天那条。
 */
export function markSent(data, { today, type, qq }) {
  if (!data.sent || typeof data.sent !== "object") data.sent = {}
  const key = sentKey(type, qq)
  const list = Array.isArray(data.sent[today]) ? data.sent[today] : []
  if (!list.includes(key)) list.push(key)
  data.sent[today] = list.slice(-SENT_MAX_PER_DAY)

  for (const day of Object.keys(data.sent)) {
    if (day !== today) delete data.sent[day]
  }
  return done_(data)
}

/** 今天要发卡的人（§7.6 的主循环；排序保证同一批的顺序稳定） */
export function todayPeople(data, { now, joinAnniversary = true } = {}) {
  const todayMd = mdOf(now)
  const out = []
  for (const [qq, person] of Object.entries(data?.people ?? {})) {
    const days = daysOn(person, { todayMd, now, joinAnniversary })
    if (days.length) out.push({ qq, person, days })
  }
  out.sort((a, b) => String(a.qq).localeCompare(String(b.qq)))
  return out
}
