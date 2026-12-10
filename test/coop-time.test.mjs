/**
 * 联机时间解析：`#组队 <目标> [时间]` 的词法切分与时间口径
 *
 * 只测纯函数（`components/time.js`），不起框架、不碰文件。
 * 抓的是设计文档 §7.2 / §13 里那几条最容易做错的：
 *   - 只从**尾部**切时间，目标里的数字（「深渊 12 层」）不能被当成日期
 *   - 时间不合法（25:99 / 02-30 / 超过 7 天）必须报错，**不许猜**
 *   - 全部按 +08:00 算，不看服务器时区
 */
import "./env.mjs"
import { DAY_MS, formatDateTime, parseCoopArg, parts, stamp } from "../components/time.js"
import { createChecker, must } from "./_helper.mjs"

const { check, finish } = createChecker("联机时间解析")

/** 固定「现在」：2026-12-06 20:00:00 (+08:00)，周六 */
const NOW = stamp({ year: 2026, month: 12, day: 6, hour: 20, minute: 0 })

const parse = arg => parseCoopArg(arg, { now: NOW })

check("基准时间按 +08:00 解释（不受进程时区影响）", () => {
  const p = parts(NOW)
  must(p.year === 2026 && p.month === 12 && p.day === 6, `日期字段错：${JSON.stringify(p)}`)
  must(p.hour === 20 && p.minute === 0, `时间字段错：${p.hour}:${p.minute}`)
})

check("不带时间：整串都是目标，kind = now", () => {
  const r = parse("周本")
  must(!r.error, `不该报错：${r.error}`)
  must(r.goal === "周本", `目标应为「周本」，实际「${r.goal}」`)
  must(r.startAt === null && r.kind === "now", `应为立即队，实际 ${r.kind}/${r.startAt}`)
})

check("目标里的数字不会被误当成时间（尾部没有时间片段）", () => {
  for (const arg of ["深渊 12 层", "周本 3 次", "刷 40 树脂"]) {
    const r = parse(arg)
    must(!r.error, `「${arg}」不该报错：${r.error}`)
    must(r.kind === "now", `「${arg}」应判为立即队，实际 ${r.kind}`)
    must(r.goal === arg, `「${arg}」应整串作目标，实际「${r.goal}」`)
  }
})

check("中文时间写法：`12点` / `12点半` / `12点30`", () => {
  const cases = [
    ["周本 12点", 12, 0],
    ["周本 12点半", 12, 30],
    ["周本 12点30", 12, 30],
    ["周本 12点30分", 12, 30],
    ["周本 12时30", 12, 30],
  ]
  for (const [arg, hour, minute] of cases) {
    const r = parse(arg)
    must(!r.error, `「${arg}」不该报错：${r.error}`)
    must(r.goal === "周本", `「${arg}」的目标应为「周本」，实际「${r.goal}」`)
    const p = parts(r.startAt)
    must(p.hour === hour && p.minute === minute, `「${arg}」应解析为 ${hour}:${minute}，实际 ${p.hour}:${p.minute}`)
  }
})

check("日期 + 中文时间：`12月10日 14点` 不能退化成「今天 14 点」", () => {
  const withGoal = parse("周本 12月10日 14点")
  must(!withGoal.error, `不该报错：${withGoal.error}`)
  must(withGoal.goal === "周本", `目标应为「周本」，实际「${withGoal.goal}」`)
  const p = parts(withGoal.startAt)
  must(p.month === 12 && p.day === 10 && p.hour === 14, `应解析为 12-10 14:00，实际 ${p.month}-${p.day} ${p.hour}:${p.minute}`)

  /** 只写时间、不写目标 → 报「缺目标」，而不是把日期丢掉 */
  const noGoal = parse("12月10日 14点")
  must(noGoal.error, "缺目标时应报错")
  must(/目标/.test(noGoal.error), `错误应提到目标，实际：${noGoal.error}`)
})

check("目标里的冒号不会被误切（末尾才是时间）", () => {
  const r = parse("深渊:12层")
  must(!r.error, `不该报错：${r.error}`)
  must(r.goal === "深渊:12层", `应整串作目标，实际「${r.goal}」`)
  must(r.kind === "now", `应为立即队，实际 ${r.kind}`)
})

check("纯时刻：今天已过 → 明天", () => {
  const r = parse("周本 18:30")
  must(!r.error, `不该报错：${r.error}`)
  must(r.goal === "周本", `目标应为「周本」，实际「${r.goal}」`)
  must(r.kind === "scheduled", `应为预约队，实际 ${r.kind}`)
  must(formatDateTime(r.startAt) === "12-07 18:30", `应顺延到明天 18:30，实际 ${formatDateTime(r.startAt)}`)
})

check("纯时刻：今天还没到 → 今天", () => {
  const r = parse("周本 21:30")
  must(!r.error, `不该报错：${r.error}`)
  must(formatDateTime(r.startAt) === "12-06 21:30", `应为今天 21:30，实际 ${formatDateTime(r.startAt)}`)
})

check("相对日：今天 / 明天 / 后天", () => {
  const today = parse("周本 今天 22:00")
  must(!today.error, `今天不该报错：${today.error}`)
  must(formatDateTime(today.startAt) === "12-06 22:00", `今天应是 12-06 22:00，实际 ${formatDateTime(today.startAt)}`)

  const tomorrow = parse("周本 明天 09:00")
  must(!tomorrow.error, `明天不该报错：${tomorrow.error}`)
  must(formatDateTime(tomorrow.startAt) === "12-07 09:00", `明天应是 12-07 09:00，实际 ${formatDateTime(tomorrow.startAt)}`)

  const after = parse("周本 后天 09:00")
  must(!after.error, `后天不该报错：${after.error}`)
  must(formatDateTime(after.startAt) === "12-08 09:00", `后天应是 12-08 09:00，实际 ${formatDateTime(after.startAt)}`)
})

check("「今天 18:30」已过就报错，不自动推到明天（用户明确说了今天）", () => {
  const r = parse("周本 今天 18:30")
  must(r.error, "应报错而不是静默顺延")
  must(/今天.*过/.test(r.error), `错误文案应说明今天已过，实际：${r.error}`)
})

check("月日：当年已过 → 次年", () => {
  /** 跨月/跨年用例都要放宽天数上限，否则先被 scheduleMaxDays 拦掉 */
  const wide = arg => parseCoopArg(arg, { now: NOW, scheduleMaxDays: 400 })

  const thisYear = wide("周本 12-20 20:30")
  must(!thisYear.error, `不该报错：${thisYear.error}`)
  must(formatDateTime(thisYear.startAt) === "12-20 20:30", `应是 12-20，实际 ${formatDateTime(thisYear.startAt)}`)

  const nextYear = wide("周本 03-14 20:30")
  must(!nextYear.error, `不该报错：${nextYear.error}`)
  const p = parts(nextYear.startAt)
  must(p.year === 2027, `3 月 14 日已过，应顺延到 2027，实际 ${p.year}`)
  must(p.month === 3 && p.day === 14, `月日错：${p.month}-${p.day}`)
})

check("中文月日写法：`12月25日 20:30` 与 `12-25 20:30` 等价", () => {
  const wide = arg => parseCoopArg(arg, { now: NOW, scheduleMaxDays: 400 })
  const cn = wide("周本 12月25日 20:30")
  const dash = wide("周本 12-25 20:30")
  must(!cn.error, `中文写法不该报错：${cn.error}`)
  must(cn.startAt === dash.startAt, `两种写法结果应一致：${cn.startAt} vs ${dash.startAt}`)
})

check("超过 scheduleMaxDays 天的预约被拒绝", () => {
  const ok = parseCoopArg("周本 12-13 20:00", { now: NOW, scheduleMaxDays: 7 })
  must(!ok.error, `第 7 天应该允许：${ok.error}`)

  const far = parseCoopArg("周本 12-14 20:00", { now: NOW, scheduleMaxDays: 7 })
  must(far.error, "第 8 天应被拒绝")
  must(/最多/.test(far.error), `错误文案应说明天数上限，实际：${far.error}`)
})

check("非法时间一律报错，不猜（25:99 / 02-30 / 13-01）", () => {
  for (const arg of ["周本 25:99", "周本 02-30 10:00", "周本 13-01 10:00", "周本 12月32日 10:00"]) {
    const r = parse(arg)
    must(r.error, `「${arg}」应报错`)
  }
})

check("02-29 落在平年时顺延到 03-01（§5.6 的口径，不静默滚成别的日子）", () => {
  /** 2026、2027 都不是闰年，2028 才是：解析器按「闰年有这一天」判合法 */
  const r = parseCoopArg("周本 02-29 10:00", { now: NOW, scheduleMaxDays: 800 })
  must(!r.error, `02-29 应被接受：${r.error}`)
  const p = parts(r.startAt)
  must(p.month === 3 && p.day === 1, `平年应顺延到 03-01，实际 ${formatDateTime(r.startAt)}`)
})

check("目标过长被拒绝", () => {
  const long = "周本".repeat(10)
  const r = parseCoopArg(long, { now: NOW, goalMaxLength: 12 })
  must(r.error, "超长目标应被拒绝")
  must(/过长/.test(r.error), `错误文案应说明过长，实际：${r.error}`)
})

check("空参数给引导语", () => {
  for (const arg of ["", "   "]) {
    const r = parse(arg)
    must(r.error, `「${arg}」应报错`)
    must(/#组队/.test(r.error), `错误文案应带示例，实际：${r.error}`)
  }
})

check("「20:30」单独一个时间不算目标（前面没目标就整串当目标）", () => {
  const r = parse("20:30")
  must(!r.error, `不该报错：${r.error}`)
  must(r.kind === "now", `没有目标时不该当预约队，实际 ${r.kind}`)
  must(r.goal === "20:30", `应整串作目标，实际「${r.goal}」`)
})

check("预约队的开始时间至少在未来（不允许等于现在）", () => {
  const r = parse("周本 20:00")
  /** 「今天 20:00」正好是 now：clock 分支按「已过或等于」顺延到明天 */
  must(!r.error, `不该报错：${r.error}`)
  must(r.startAt > NOW, `开始时间必须晚于现在，实际 ${formatDateTime(r.startAt)}`)
  must(r.startAt - NOW <= DAY_MS, `应只顺延一天，实际 ${(r.startAt - NOW) / DAY_MS} 天`)
})

await finish()
