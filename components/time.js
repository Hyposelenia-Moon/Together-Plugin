/**
 * 时间口径
 *
 * 一律按 **Asia/Shanghai（+08:00）** 算，而且显式用偏移，**不依赖服务器时区**（设计文档 §5.6）：
 * 服务器跑在 UTC 时 `new Date().getHours()` 拿到的是 UTC 小时，所有「今天 / 明天 / 已过」都会错位。
 *
 * 做法：把时间戳先加 8 小时再用 `getUTC*` 读日历字段，等于「假装本地就是 +08:00」。
 */

/** +08:00 */
const TZ_OFFSET = 8 * 60 * 60 * 1000
const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
export const DAY_MS = 24 * HOUR_MS

/** 当前时刻（毫秒）。做成函数是为了套件能注入固定时间 */
export const nowMs = () => Date.now()

const pad = n => String(n).padStart(2, "0")

/** 时间戳 → +08:00 的日历字段 */
export function parts(ts = nowMs()) {
  const d = new Date(Number(ts) + TZ_OFFSET)
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    /** 0 = 周日 */
    weekday: d.getUTCDay(),
  }
}

/** 用 +08:00 的年月日时分拼时间戳（与 `parts()` 互逆） */
export function stamp({ year, month, day, hour = 0, minute = 0 }) {
  return Date.UTC(year, month - 1, day, hour, minute) - TZ_OFFSET
}

/** `YYYY-MM-DD` */
export function formatDay(ts) {
  const p = parts(ts)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** `MM-DD` */
export function formatMonthDay(ts) {
  const p = parts(ts)
  return `${pad(p.month)}-${pad(p.day)}`
}

/** `HH:mm` */
export function formatClock(ts) {
  const p = parts(ts)
  return `${pad(p.hour)}:${pad(p.minute)}`
}

/** `MM-DD HH:mm` */
export const formatDateTime = ts => `${formatMonthDay(ts)} ${formatClock(ts)}`

/** 当天 00:00（+08:00） */
export function startOfDay(ts) {
  const p = parts(ts)
  return stamp({ ...p, hour: 0, minute: 0 })
}

/** 两个时间戳相差几个「自然日」（按 +08:00 的 00:00 对齐，不是 24 小时整除） */
export function dayDiff(a, b) {
  return Math.round((startOfDay(a) - startOfDay(b)) / DAY_MS)
}

/** 某年某月有几天（2 月按闰年算，用来判断 02-29 合不合法） */
export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/* ---------------------------------------------------------------- 周口径 */

/**
 * 以 +08:00 的 00:00 为界的「第几天」（1970-01-01 为 0）
 *
 * 周报的周界只能按**自然日**算，不能拿毫秒整除：+08:00 的零点在 UTC 里是前一天的 16:00，
 * 直接 `Math.floor(ts / DAY_MS)` 会把周一凌晨算进上一周。
 */
const dayNumOf = ts => Math.floor((Number(ts) + TZ_OFFSET) / DAY_MS)

/** 天序号 → 当天 00:00（+08:00）的时间戳 */
const dayStartOf = dayNum => dayNum * DAY_MS - TZ_OFFSET

/** 天序号 → 周几（0 = 周一 … 6 = 周日）。1970-01-01 是周四，所以偏移 3 */
const weekdayOf = dayNum => (((dayNum + 3) % 7) + 7) % 7

/**
 * ISO 周（设计文档 §5.3 / §10.3）
 *
 * 「属于哪一年」由**本周周四**落在哪年决定，不能用日历年份直接拼：
 * 2025-12-29 是周一，但它在 ISO 口径里属于 2026 年第 1 周。
 *
 * @returns {{year: number, week: number}}
 */
export function isoWeekOf(ts = nowMs()) {
  const dayNum = dayNumOf(ts)
  const thursday = dayNum - weekdayOf(dayNum) + 3
  const year = parts(dayStartOf(thursday)).year
  const jan4 = dayNumOf(stamp({ year, month: 1, day: 4 }))
  const firstThursday = jan4 - weekdayOf(jan4) + 3
  return { year, week: Math.round((thursday - firstThursday) / 7) + 1 }
}

/** `2026-W49`（周一首日，Asia/Shanghai） */
export function weekId(ts = nowMs()) {
  const { year, week } = isoWeekOf(ts)
  return `${year}-W${pad(week)}`
}

/** 本周周一 00:00（+08:00） */
export function weekStart(ts = nowMs()) {
  const dayNum = dayNumOf(ts)
  return dayStartOf(dayNum - weekdayOf(dayNum))
}

/**
 * 周次 → 起止时间戳
 *
 * @returns {{start: number, end: number}|null} `end` 是周日 23:59:59.999；格式不对返回 null
 */
export function weekRange(id) {
  const m = /^(\d{4})-W(\d{1,2})$/.exec(String(id ?? "").trim())
  if (!m) return null
  const year = Number(m[1])
  const week = Number(m[2])
  if (week < 1 || week > 53) return null
  /** ISO 第 1 周 = 含 1 月 4 日的那一周 */
  const jan4 = dayNumOf(stamp({ year, month: 1, day: 4 }))
  const firstMonday = jan4 - weekdayOf(jan4)
  const start = dayStartOf(firstMonday + (week - 1) * 7)
  return { start, end: start + 7 * DAY_MS - 1 }
}

/**
 * 月日合法性
 *
 * **02-29 允许登记**（设计文档 §5.6）：平年触发时顺延到 03-01，
 * 所以这里不能按「当年是不是闰年」卡死，只能按「闰年有没有这一天」判断。
 */
export function isValidMonthDay(month, day) {
  const m = Number(month)
  const d = Number(day)
  if (!Number.isInteger(m) || !Number.isInteger(d)) return false
  if (m < 1 || m > 12) return false
  if (d < 1) return false
  return d <= daysInMonth(2024, m)
}

/**
 * 解析月日：`3-14` / `03-14` / `3月14日` / `3月14`
 *
 * @returns {{md: string, month: number, day: number} | null}
 */
export function parseMonthDay(text) {
  const s = String(text ?? "").trim()
  const m = /^(\d{1,2})\s*[-月/]\s*(\d{1,2})\s*日?$/.exec(s)
  if (!m) return null
  const month = Number(m[1])
  const day = Number(m[2])
  if (!isValidMonthDay(month, day)) return null
  return { md: `${pad(month)}-${pad(day)}`, month, day }
}

/**
 * 解析完整日期：`1998-03-14` / `1998-3-14`
 *
 * @returns {{iso: string, year: number, month: number, day: number} | null}
 */
export function parseFullDate(text) {
  const s = String(text ?? "").trim()
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (year < 1900 || year > 9999) return null
  if (!isValidMonthDay(month, day)) return null
  /** 带年份的必须真有这一天（1999-02-29 不存在，不能顺延） */
  if (day > daysInMonth(year, month)) return null
  return { iso: `${year}-${pad(month)}-${pad(day)}`, year, month, day }
}

/** 「还有 3 小时」「就在现在」这类相对描述（用于列表图与回执） */
export function relativeLabel(target, from = nowMs()) {
  const diff = Number(target) - Number(from)
  if (diff <= 0) return "已开始"
  if (diff < MINUTE_MS) return "马上开始"
  if (diff < HOUR_MS) return `还有 ${Math.floor(diff / MINUTE_MS)} 分钟`
  if (diff < DAY_MS) return `还有 ${Math.floor(diff / HOUR_MS)} 小时`
  return `还有 ${Math.floor(diff / DAY_MS)} 天`
}

/** 「今天 20:30」「明天 20:30」「12-06 20:30」——列表图上的时间标签 */
export function formatSchedule(ts, from = nowMs()) {
  const diff = dayDiff(ts, from)
  const clock = formatClock(ts)
  if (diff === 0) return `今天 ${clock}`
  if (diff === 1) return `明天 ${clock}`
  if (diff === 2) return `后天 ${clock}`
  return `${formatMonthDay(ts)} ${clock}`
}

/** 一天的毫秒数换算成「还剩多久过期」，用于立即发起的卡片 */
export function formatRemain(expireAt, from = nowMs()) {
  const diff = Number(expireAt) - Number(from)
  if (diff <= 0) return "已过期"
  if (diff < HOUR_MS) return `剩 ${Math.max(1, Math.floor(diff / MINUTE_MS))} 分钟`
  return `剩 ${Math.floor(diff / HOUR_MS)} 小时`
}

/**
 * 尾部时间片段（按「从具体到宽泛」排列，先匹配到的算数）
 *
 * 都锚在字符串末尾：只有**整段结尾**像时间才切分，避免把「深渊 12 层」这类
 * 目标里的数字误当成日期。
 */
const TAILS = [
  { kind: "relative", reg: /(今天|明天|后天)\s*(\d{1,2})\s*[:：]\s*(\d{2})$/ },
  { kind: "monthday", reg: /(\d{1,2})\s*月\s*(\d{1,2})\s*日?\s*(\d{1,2})\s*[:：]\s*(\d{2})$/ },
  { kind: "monthday", reg: /(\d{1,2})-(\d{1,2})\s+(\d{1,2})\s*[:：]\s*(\d{2})$/ },
  { kind: "clock", reg: /(\d{1,2})\s*[:：]\s*(\d{2})$/ },
]

const RELATIVE_OFFSET = { 今天: 0, 明天: 1, 后天: 2 }

/**
 * 解析 `#组队 <目标> [时间]` 的参数
 *
 * 切分规则：从尾部找时间片段，**找到才切**，找不到整串都算目标。
 * 找到但语义不合法（25:99、02-30、超过 scheduleMaxDays）→ 返回错误，**不猜**（§7.2）。
 *
 * @returns {{goal: string, startAt: number|null, kind: "now"|"scheduled", error?: string}}
 */
export function parseCoopArg(arg, { now = nowMs(), goalMaxLength = 12, scheduleMaxDays = 7 } = {}) {
  const raw = String(arg ?? "").trim()
  const fail = (goal, error) => ({ goal, startAt: null, kind: "now", error })

  if (!raw) return fail("", "说个目标吧，比如 #组队 周本~")

  let goal = raw
  let startAt = null

  for (const { kind, reg } of TAILS) {
    const m = reg.exec(raw)
    if (!m) continue
    const before = raw.slice(0, m.index).trim()
    /** 时间片段前面没目标（比如 `#组队 20:30`）就不切，整串当目标 */
    if (!before) continue

    const parsed = buildStart(kind, m, now)
    if (parsed.error) return fail(before, parsed.error)

    goal = before
    startAt = parsed.startAt
    break
  }

  if ([...goal].length > goalMaxLength) return fail(goal, `目标太长了（最多 ${goalMaxLength} 字）~`)
  if (startAt === null) return { goal, startAt: null, kind: "now" }

  if (startAt <= now) return fail(goal, "这个时间已经过去了，换一个吧~")
  if (startAt - now > scheduleMaxDays * DAY_MS)
    return fail(goal, `最多只能约到 ${scheduleMaxDays} 天后~`)

  return { goal, startAt, kind: "scheduled" }
}

/** 把正则匹配到的时间片段算成时间戳 */
function buildStart(kind, m, now) {
  const p = parts(now)
  const bad = "时间没看懂，试试 #组队 周本 明天 20:30~"

  if (kind === "relative") {
    const offset = RELATIVE_OFFSET[m[1]]
    const hour = Number(m[2])
    const minute = Number(m[3])
    if (hour > 23 || minute > 59) return { error: bad }
    const dayTs = startOfDay(now) + offset * DAY_MS
    const dp = parts(dayTs)
    const startAt = stamp({ year: dp.year, month: dp.month, day: dp.day, hour, minute })
    /** 「今天 20:30」已过就是已过，不自动推到明天（用户明确说了今天） */
    if (offset === 0 && startAt <= now) return { error: "今天这个点已经过了，换明天？" }
    return { startAt }
  }

  if (kind === "monthday") {
    const month = Number(m[1])
    const day = Number(m[2])
    const hour = Number(m[3])
    const minute = Number(m[4])
    if (!isValidMonthDay(month, day) || hour > 23 || minute > 59) return { error: bad }
    /**
     * 当年；已过 → 次年（§7.2 的表格口径）。
     *
     * `02-29` 落在平年时 `Date.UTC` 会滚到 03-01 —— 这正是 §5.6 要的口径，不用额外处理。
     */
    let year = p.year
    let startAt = stamp({ year, month, day, hour, minute })
    if (startAt <= now) {
      year += 1
      startAt = stamp({ year, month, day, hour, minute })
    }
    return { startAt }
  }

  /** clock：今天；已过 → 明天 */
  const hour = Number(m[1])
  const minute = Number(m[2])
  if (hour > 23 || minute > 59) return { error: bad }
  let startAt = stamp({ year: p.year, month: p.month, day: p.day, hour, minute })
  if (startAt <= now) startAt += DAY_MS
  return { startAt }
}
