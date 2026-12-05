/**
 * 生日状态机：下一次发生 / 当天命中 / 登记删除 / sent 去重
 *
 * 全是纯函数，`now` 由这里注入（设计文档 §14 的 `birthday-state`）。
 * 日期口径一律 +08:00，不用系统时区 —— 否则在 UTC 机器上「今天」会差一天（§5.6）。
 */
import "./env.mjs"
import {
  ageOf,
  daysOn,
  daysUntil,
  daysUntilAt,
  markSent,
  mdOf,
  nearestOf,
  nextOccurrence,
  register,
  refreshMembers,
  remove,
  sentKey,
  setFounding,
  splitMd,
  toMs,
  todayPeople,
  upcomingDays,
  wasSent,
  yearsSince,
} from "../modules/birthday/state.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("生日状态机")

/** 固定「现在」：2026-12-06 10:00 (+08:00) */
const NOW = Date.parse("2026-12-06T10:00:00+08:00")
const DAY = 24 * 3600 * 1000

/** 秒级时间戳（`join_time` 的形状） */
const sec = iso => Math.floor(Date.parse(`${iso}T12:00:00+08:00`) / 1000)

const empty = () => ({ schema: 1, group: "100000001", groupFounding: "", people: {}, sent: {} })

/** 开一次登记并断言成功 */
function reg(data, qq, month, day, year = null) {
  const { data: next, result } = register(data, { qq, month, day, year, now: NOW })
  must(result.ok, `登记应成功：${result.reason}`)
  return { data: next, result }
}

/* ── 日期解析 ───────────────────────────────────────── */

check("splitMd：合法月日能拆，02-29 允许（平年触发时顺延到 03-01）", () => {
  same(splitMd("03-14"), { month: 3, day: 14 })
  same(splitMd("2-9"), { month: 2, day: 9 })
  must(splitMd("02-29") !== null, "02-29 应允许登记（§5.6）")
})

check("splitMd：不存在的日期与乱写一律拒绝", () => {
  for (const bad of ["02-30", "13-01", "00-10", "3-32", "", "3/14", "abc", null]) {
    must(splitMd(bad) === null, `${JSON.stringify(bad)} 应被拒绝`)
  }
})

check("nextOccurrence：当天算「今天」，今年已过的顺延到明年", () => {
  const today = nextOccurrence("12-06", NOW)
  same(mdOf(today), "12-06", "今天应算作当天")
  same(daysUntil("12-06", NOW), 0)

  const passed = nextOccurrence("01-03", NOW)
  same(daysUntil("01-03", NOW), 28, "跨年应顺延到明年 01-03")
  must(passed > NOW, "顺延后的时间应在未来")
})

check("nextOccurrence：02-29 在平年落到 03-01", () => {
  /** 2027 是平年 */
  const at = nextOccurrence("02-29", Date.parse("2027-01-01T00:00:00+08:00"))
  same(mdOf(at), "03-01", `平年 02-29 应落到 03-01，实际 ${mdOf(at)}`)
})

check("daysUntilAt：直接按时间戳算天数（跨年不漏）", () => {
  same(daysUntilAt(NOW, NOW), 0)
  same(daysUntilAt(NOW + DAY, NOW), 1)
  same(daysUntilAt(NOW + 30 * DAY, NOW), 30)
})

/* ── 年龄与年数 ─────────────────────────────────────── */

check("ageOf：没登记年份返回 0（贺卡不写年龄）", () => {
  same(ageOf(undefined, NOW), 0)
  same(ageOf(null, NOW), 0)
  same(ageOf(0, NOW), 0)
  same(ageOf(1998, NOW), 28)
})

check("yearsSince：起始年当年不算周年", () => {
  same(yearsSince(toMs(sec("2026-03-14")), NOW), 0, "今年入群应算 0 年")
  same(yearsSince(toMs(sec("2023-03-14")), NOW), 3)
})

check("toMs：秒级转毫秒，0 与非法值返回 0", () => {
  same(toMs(1_700_000_000), 1_700_000_000_000)
  same(toMs(0), 0)
  same(toMs(null), 0)
  same(toMs("abc"), 0)
  /** 已经是毫秒的（手改过的数据）不要再乘 1000 */
  same(toMs(1_700_000_000_000), 1_700_000_000_000)
})

/* ── 当天命中 ───────────────────────────────────────── */

check("daysOn：今天生日命中，并带上年龄", () => {
  const days = daysOn({ md: "12-06", year: 1998 }, { todayMd: "12-06", now: NOW })
  same(days.length, 1)
  same(days[0].type, "birthday")
  same(days[0].age, 28)
})

check("daysOn：今天生日 + 今天入群满年 → 两条（生日在前，§9.1）", () => {
  const days = daysOn({ md: "12-06", joinTime: sec("2023-12-06") }, { todayMd: "12-06", now: NOW })
  same(days.length, 2)
  same(days[0].type, "birthday")
  same(days[1].type, "join")
  same(days[1].years, 3)
})

check("daysOn：今年入群不算周年（当年不产生卡片）", () => {
  const days = daysOn({ joinTime: sec("2026-12-06") }, { todayMd: "12-06", now: NOW })
  same(days.length, 0, "当年入群不该发入群周年卡（§5.6）")
})

check("daysOn：关掉入群周年后只剩生日", () => {
  const days = daysOn({ md: "12-06", joinTime: sec("2023-12-06") }, { todayMd: "12-06", now: NOW, joinAnniversary: false })
  same(days.length, 1)
  same(days[0].type, "birthday")
})

/* ── 列表口径（§9.2） ──────────────────────────────── */

check("nearestOf：生日与入群周年取更近的那个", () => {
  const nearest = nearestOf({ md: "03-14", joinTime: sec("2023-12-20") }, { now: NOW })
  same(nearest.type, "join", "12-20 比明年 03-14 更近")
  same(nearest.years, 3)
})

check("nearestOf：今年入群的人，下一个周年在明年（不是「0 周年」）", () => {
  const nearest = nearestOf({ joinTime: sec("2026-03-14") }, { now: NOW })
  same(nearest.type, "join")
  same(nearest.years, 1, "应显示「入群 1 周年」而不是 0")
  same(nearest.md, "03-14")
  /** 12-06 → 明年 03-14 是 98 天（2027 平年） */
  same(daysUntilAt(nearest.at, NOW), 98, "应顺延到明年 03-14")
})

check("upcomingDays：按「下一次发生」升序，每人只留一行", () => {
  const data = empty()
  data.people = {
    "111": { md: "12-20", year: 1998 },
    "222": { md: "12-06" },
    "333": { joinTime: sec("2023-01-03") },
  }
  const rows = upcomingDays(data, { now: NOW })
  same(rows.map(r => r.md).join(","), "12-06,12-20,01-03", `顺序不对：${rows.map(r => r.md).join(",")}`)
  same(rows[0].days, 0, "今天应排最前且 days=0")
  same(rows[1].age, 28)
  same(rows[2].years, 3)
})

check("upcomingDays：limit 生效（列表最多 10 行）", () => {
  const data = empty()
  for (let i = 1; i <= 20; i++) data.people[String(100 + i)] = { md: `12-${String(i).padStart(2, "0")}` }
  same(upcomingDays(data, { now: NOW, limit: 10 }).length, 10)
  same(upcomingDays(data, { now: NOW }).length, 10, "默认就是 10 行")
})

check("upcomingDays：建群周年也进列表，qq 留空", () => {
  const data = empty()
  data.groupFounding = "2024-06-01"
  data.people = { "222": { md: "12-06" } }
  const rows = upcomingDays(data, { now: NOW })
  const founding = rows.find(r => r.type === "founding")
  must(founding, "建群周年应出现在列表里")
  same(founding.qq, "")
  same(founding.years, 3, "2024-06-01 到 2026 年应是 3 周年")
})

check("upcomingDays：当年建群不产生「0 周年」", () => {
  const data = empty()
  data.groupFounding = "2026-06-01"
  same(upcomingDays(data, { now: NOW }).length, 0, "当年建群不该进列表")
})

check("upcomingDays：关掉入群周年后，只有生日的人还在", () => {
  const data = empty()
  data.people = { "111": { md: "12-20" }, "333": { joinTime: sec("2023-01-03") } }
  const rows = upcomingDays(data, { now: NOW, joinAnniversary: false })
  same(rows.length, 1)
  same(rows[0].qq, "111")
})

/* ── 登记 / 删除 / 建群日 ───────────────────────────── */

check("register：写进 md 与 year，firstSeen 记下，joinTime 不动", () => {
  const data = empty()
  data.people["200000002"] = { joinTime: 1_700_000_000_000, firstSeen: 1_760_000_000_000 }
  const { data: next } = reg(data, "200000002", 3, 14, 1998)
  same(next.people["200000002"].md, "03-14")
  same(next.people["200000002"].year, 1998)
  same(next.people["200000002"].joinTime, 1_700_000_000_000, "登记不该动 joinTime")
  same(next.people["200000002"].firstSeen, 1_760_000_000_000, "登记不该动 firstSeen")
})

check("register：不带年份时清掉旧年份（改了就是改了）", () => {
  const data = empty()
  reg(data, "200000002", 3, 14, 1998)
  const { data: next } = reg(data, "200000002", 5, 1)
  same(next.people["200000002"].md, "05-01")
  must(!("year" in next.people["200000002"]), "不带年份应把旧年份删掉")
})

check("register：新人登记时补 firstSeen", () => {
  const { data } = reg(empty(), "200000009", 3, 14)
  same(data.people["200000009"].firstSeen, NOW)
  same(data.people["200000009"].joinTime, 0)
})

check("remove：清掉 md 与 year，保留 joinTime", () => {
  const data = empty()
  data.people["200000002"] = { md: "03-14", year: 1998, joinTime: 1_700_000_000_000, firstSeen: 1_760_000_000_000 }
  const { data: next, result } = remove(data, { qq: "200000002" })
  must(result.ok, "删除应成功")
  must(!("md" in next.people["200000002"]), "md 应被删掉")
  must(!("year" in next.people["200000002"]), "year 应被删掉")
  same(next.people["200000002"].joinTime, 1_700_000_000_000, "joinTime 应保留（§7.5）")
})

check("remove：什么都没剩时整条删掉，不留空对象", () => {
  const data = empty()
  data.people["200000002"] = { md: "03-14", firstSeen: 0 }
  const { data: next } = remove(data, { qq: "200000002" })
  must(!next.people["200000002"], "空记录应被整条删掉")
})

check("remove：没登记过时拒绝并说明", () => {
  const { result } = remove(empty(), { qq: "200000002" })
  must(!result.ok, "没登记过应被拒绝")
  must(/还没登记/.test(result.reason), `理由应说清楚，实际：${result.reason}`)
})

check("setFounding：合法日期写进去", () => {
  const { data, result } = setFounding(empty(), { iso: "2024-06-01" })
  must(result.ok, `应成功：${result.reason}`)
  same(data.groupFounding, "2024-06-01")
})

check("setFounding：不存在的日期要报错，不能悄悄进位", () => {
  for (const bad of ["2024-02-30", "2024-13-01", "2024-00-10", "2024-6-1", "abc", ""]) {
    const { result } = setFounding(empty(), { iso: bad })
    must(!result.ok, `${JSON.stringify(bad)} 应被拒绝`)
  }
})

/* ── 成员表刷新 ─────────────────────────────────────── */

check("refreshMembers：新成员记下 joinTime 与 firstSeen", () => {
  const { data, result } = refreshMembers(empty(), { members: [{ qq: "200000002", joinTime: sec("2023-03-14") }], now: NOW })
  must(result.changed, "应标记有变化")
  same(result.added, 1)
  same(data.people["200000002"].joinTime, sec("2023-03-14") * 1000)
  same(data.people["200000002"].firstSeen, NOW)
})

check("refreshMembers：拿不到 joinTime 时保留旧值（§9.5）", () => {
  const data = empty()
  data.people["200000002"] = { joinTime: 1_700_000_000_000, firstSeen: 1_760_000_000_000 }
  const { data: next, result } = refreshMembers(data, { members: [{ qq: "200000002", joinTime: 0 }], now: NOW })
  same(next.people["200000002"].joinTime, 1_700_000_000_000, "拿不到就不该覆盖")
  must(!result.changed, "没有变化不该标 changed")
})

check("refreshMembers：不动用户自己登记的 md / year", () => {
  const data = empty()
  data.people["200000002"] = { md: "03-14", year: 1998, joinTime: 1_700_000_000_000, firstSeen: 1_760_000_000_000 }
  const { data: next } = refreshMembers(data, { members: [{ qq: "200000002", joinTime: sec("2022-01-01") }], now: NOW })
  same(next.people["200000002"].md, "03-14", "生日是用户登记的，成员表里没有")
  same(next.people["200000002"].year, 1998)
  same(next.people["200000002"].joinTime, sec("2022-01-01") * 1000, "joinTime 应更新")
})

/* ── sent 去重 ──────────────────────────────────────── */

check("sent：发过就记下，同一天同一人只认一次", () => {
  const data = empty()
  const today = mdOf(NOW)
  must(!wasSent(data, { today, type: "birthday", qq: "200000002" }), "一开始不该发过")
  markSent(data, { today, type: "birthday", qq: "200000002" })
  must(wasSent(data, { today, type: "birthday", qq: "200000002" }), "记过之后应算发过")
  must(!wasSent(data, { today, type: "join", qq: "200000002" }), "生日发过不代表入群周年发过")
  must(!wasSent(data, { today, type: "birthday", qq: "200000003" }), "别人的生日不算发过")
})

check("sent：跨天自动丢弃旧键（只留今天）", () => {
  const data = empty()
  markSent(data, { today: "2026-12-05", type: "birthday", qq: "200000002" })
  markSent(data, { today: "2026-12-06", type: "birthday", qq: "200000002" })
  same(Object.keys(data.sent).join(","), "2026-12-06", `旧键应被丢掉，实际 ${Object.keys(data.sent).join(",")}`)
})

check("sent：群周年用 group 占位，不与人冲突", () => {
  const today = mdOf(NOW)
  same(sentKey("founding", ""), "founding:group")
  const data = empty()
  markSent(data, { today, type: "founding", qq: "" })
  must(wasSent(data, { today, type: "founding", qq: "" }), "群周年应能查到")
  must(!wasSent(data, { today, type: "founding", qq: "200000002" }), "不该误判成人")
})

/* ── 当天名单 ───────────────────────────────────────── */

check("todayPeople：只返回今天有日子的人，按 QQ 升序", () => {
  const data = empty()
  data.people = {
    "300000003": { md: "12-06" },
    "200000002": { joinTime: sec("2023-12-06") },
    "400000004": { md: "03-14" },
  }
  const people = todayPeople(data, { now: NOW })
  same(people.map(p => p.qq).join(","), "200000002,300000003")
  same(people[1].days[0].type, "birthday")
})

check("todayPeople：生日 + 入群同日时，days 里两条都在且生日在前", () => {
  const data = empty()
  data.people = { "200000002": { md: "12-06", joinTime: sec("2023-12-06") } }
  const [item] = todayPeople(data, { now: NOW })
  same(item.days.length, 2)
  same(item.days[0].type, "birthday")
  same(item.days[1].type, "join")
})

check("todayPeople：关掉入群周年后，只剩生日的人", () => {
  const data = empty()
  data.people = { "200000002": { joinTime: sec("2023-12-06") } }
  same(todayPeople(data, { now: NOW, joinAnniversary: false }).length, 0)
})

await finish()
