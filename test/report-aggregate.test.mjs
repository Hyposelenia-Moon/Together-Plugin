/**
 * 周报汇总与周界（设计文档 §10.3 / §14 的 `report-aggregate`）
 *
 * 三件事：ISO 周的计算、汇总口径、跨周收尾。
 * ISO 周最容易被写错 —— +08:00 的周一零点在 UTC 里是周日 16:00，
 * 直接 `Math.floor(ts / DAY_MS)` 会把周一凌晨算进上一周。
 */
import "./env.mjs"
import { isoWeekOf, weekId, weekRange, weekStart } from "../components/time.js"
import { aggregate, emptyReport, recordMessage, rollWeek } from "../modules/report/state.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("周报汇总")

/** 2026-12-06 是周日，落在 2026-W49；12-07 周一是 W50 的第一天 */
const SUNDAY = Date.parse("2026-12-06T10:00:00+08:00")
const MONDAY = Date.parse("2026-12-07T00:00:00+08:00")
const MONDAY_EARLY = Date.parse("2026-12-07T00:30:00+08:00")

check("ISO 周：周日属于本周，周一零点整就换周", () => {
  same(weekId(SUNDAY), "2026-W49")
  same(weekId(MONDAY), "2026-W50")
  same(weekId(MONDAY_EARLY), "2026-W50", "周一凌晨不能算进上一周")
})

check("ISO 周：跨年周按「本周周四」定年份（12-31 可能属于下一年的第 1 周）", () => {
  /** 2026-12-31 是周四，ISO 里属于 2026-W53 */
  const a = isoWeekOf(Date.parse("2026-12-31T12:00:00+08:00"))
  same(a.year, 2026)
  /** 2027-01-01 是周五，与 12-31 同一周，所以年份仍是 2026 */
  const b = isoWeekOf(Date.parse("2027-01-01T12:00:00+08:00"))
  same(b.year, 2026, "元旦与 12-31 同周，年份应跟着那一周的周四")
})

check("weekStart 是本周周一 00:00（+08:00）", () => {
  const start = weekStart(SUNDAY)
  const p = new Date(start + 8 * 3600 * 1000)
  same(p.getUTCDay(), 1, "应是周一")
  same(p.getUTCHours(), 0)
  same(p.getUTCMinutes(), 0)
  same(weekStart(MONDAY), MONDAY, "周一零点整的 weekStart 就是它自己")
})

check("weekRange：起止是同一周，end 是周日 23:59:59.999", () => {
  const range = weekRange("2026-W49")
  must(range, "应解析成功")
  same(range.start, weekStart(SUNDAY))
  same(range.end - range.start, 7 * 24 * 3600 * 1000 - 1)
})

check("weekRange：格式不对返回 null（不抛错）", () => {
  for (const bad of ["", "2026-W", "W49", "2026-49", null, undefined, "abc"]) {
    same(weekRange(bad), null, `${bad} 应返回 null`)
  }
})

check("weekRange 与 weekId 互为反函数（一整周的每一天都能回到同一个 id）", () => {
  const range = weekRange("2026-W49")
  for (let i = 0; i < 7; i++) {
    const ts = range.start + i * 24 * 3600 * 1000
    same(weekId(ts), "2026-W49", `第 ${i} 天应属于 W49`)
  }
  same(weekId(range.end), "2026-W49", "周日 23:59 仍属于本周")
})

check("aggregate：汇总四格数字、活跃榜排序、24 小时分布", () => {
  const data = emptyReport("100000001", SUNDAY)
  const current = data.current
  recordMessage(current, { qq: "200000001", at: SUNDAY, id: 1, len: 100, images: 2 })
  recordMessage(current, { qq: "200000001", at: SUNDAY + 1000, id: 2, len: 50 })
  recordMessage(current, { qq: "200000002", at: SUNDAY + 2000, id: 3, len: 300, voices: 1 })

  const summary = aggregate(current, { now: SUNDAY })
  same(summary.week, "2026-W49")
  same(summary.weekNo, 49)
  same(summary.totals.msgs, 3)
  same(summary.totals.members, 2)
  same(summary.totals.images, 2)
  same(summary.totals.voices, 1)
  same(summary.totals.activeDays, 1)

  same(summary.ranking[0].qq, "200000001", "条数多的排前面")
  same(summary.ranking[0].msgs, 2)
  same(summary.ranking[1].qq, "200000002")
  same(summary.hours.length, 24)
})

check("aggregate：条数相同时按字符数降序，再相同按 QQ 升序（排序稳定）", () => {
  const data = emptyReport("100000001", SUNDAY)
  const current = data.current
  recordMessage(current, { qq: "200000003", at: SUNDAY, id: 1, len: 10 })
  recordMessage(current, { qq: "200000002", at: SUNDAY, id: 2, len: 10 })
  recordMessage(current, { qq: "200000001", at: SUNDAY, id: 3, len: 99 })

  const summary = aggregate(current, { now: SUNDAY })
  same(summary.ranking.map(r => r.qq).join(","), "200000001,200000002,200000003")
})

check("aggregate：from/to 是 MM-DD，rangeText 用得上", () => {
  const summary = aggregate(emptyReport("100000001", SUNDAY).current, { now: SUNDAY })
  same(summary.from, "11-30")
  same(summary.to, "12-06")
})

check("aggregate：late 取 00:00–05:59 最活跃的人，没人熬夜就是 null", () => {
  const data = emptyReport("100000001", SUNDAY)
  const current = data.current
  const lateNight = Date.parse("2026-12-06T03:00:00+08:00")
  recordMessage(current, { qq: "200000001", at: lateNight, id: 1, len: 10 })
  recordMessage(current, { qq: "200000001", at: lateNight + 1000, id: 2, len: 10 })
  recordMessage(current, { qq: "200000002", at: SUNDAY, id: 3, len: 10 })

  const summary = aggregate(current, { now: SUNDAY })
  same(summary.late.qq, "200000001")
  same(summary.late.msgs, 2)

  same(aggregate(emptyReport("100000002", SUNDAY).current, { now: SUNDAY }).late, null)
})

check("aggregate：candidates 只留被回复过的，按被回复数降序", () => {
  const data = emptyReport("100000001", SUNDAY)
  const current = data.current
  recordMessage(current, { qq: "200000001", at: SUNDAY, id: 1, len: 10 })
  recordMessage(current, { qq: "200000002", at: SUNDAY, id: 2, len: 10 })
  for (let i = 0; i < 3; i++) {
    recordMessage(current, { qq: "200000003", at: SUNDAY + 1000 + i, id: 10 + i, len: 5, replyTo: 2 })
  }

  const summary = aggregate(current, { now: SUNDAY })
  same(summary.candidates.length, 1)
  same(summary.candidates[0].id, 2)
  same(summary.candidates[0].replies, 3)
})

check("aggregate：空周也能汇总（四格全 0，不抛错）", () => {
  const summary = aggregate(emptyReport("100000001", SUNDAY).current, { now: SUNDAY })
  same(summary.totals.msgs, 0)
  same(summary.totals.members, 0)
  same(summary.ranking.length, 0)
  same(summary.candidates.length, 0)
  same(summary.late, null)
})

check("rollWeek：周没变时不动（changed=false）", () => {
  const data = emptyReport("100000001", SUNDAY)
  recordMessage(data.current, { qq: "200000001", at: SUNDAY, id: 1, len: 10 })
  const out = rollWeek(data, { now: SUNDAY + 3600_000 })
  same(out.changed, false)
  same(data.last, null)
  same(data.current.members["200000001"].msgs, 1)
})

check("rollWeek：跨周时把上周汇总搬进 last，并清空 current", () => {
  const data = emptyReport("100000001", SUNDAY)
  recordMessage(data.current, { qq: "200000001", at: SUNDAY, id: 1, len: 10 })
  recordMessage(data.current, { qq: "200000002", at: SUNDAY, id: 2, len: 20 })

  const out = rollWeek(data, { now: MONDAY })
  same(out.changed, true)
  same(out.rolled, "2026-W49")
  same(data.last.week, "2026-W49")
  same(data.last.summary.totals.msgs, 2)
  same(data.current.week, "2026-W50")
  same(Object.keys(data.current.members).length, 0, "新的一周从空开始")
  same(data.current.msgs.length, 0, "候选环也要清空（§10.4）")
})

check("rollWeek：落后多周时只收尾一次，不补算中间缺失的周（§10.3）", () => {
  const data = emptyReport("100000001", SUNDAY)
  recordMessage(data.current, { qq: "200000001", at: SUNDAY, id: 1, len: 10 })
  /** 直接跳到三周后 */
  const out = rollWeek(data, { now: SUNDAY + 21 * 24 * 3600 * 1000 })
  same(out.changed, true)
  same(data.last.week, "2026-W49", "last 只留被收尾的那一周")
  same(data.current.week, weekId(SUNDAY + 21 * 24 * 3600 * 1000))
  same(data.current.week, "2026-W52")
})

check("rollWeek：空周跨周也正常（last 是空汇总，不报错）", () => {
  const data = emptyReport("100000001", SUNDAY)
  const out = rollWeek(data, { now: MONDAY })
  same(out.changed, true)
  same(data.last.summary.totals.msgs, 0)
})

await finish()
