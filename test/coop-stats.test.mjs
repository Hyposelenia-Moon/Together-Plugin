/**
 * 收队统计与 recent（设计文档 §5.1 / §7.4 / §14 的 `coop-stats`）
 */
import "./env.mjs"
import { LIMITS } from "../components/constants.js"
import { accumulate, playsOf, pushRecent, recentOf, statsOf, topGoals } from "../modules/coop/stats.js"
import { STATUS } from "../modules/coop/state.js"
import { createChecker, must } from "./_helper.mjs"

const { check, finish } = createChecker("联机统计")

const NOW = 1_800_000_000_000

/** 造一条已经结束的队 */
const team = (goal, members, extra = {}) => ({
  id: 1,
  goal,
  kind: "now",
  startAt: NOW,
  createdAt: NOW,
  expireAt: NOW + 7200_000,
  status: STATUS.done,
  owner: String(members[0]),
  capacity: 4,
  members: members.map(qq => ({ qq: String(qq), at: NOW })),
  ...extra,
})

check("topGoals：次数降序，次数相同按目标名升序（保证两次跑出来一样）", () => {
  const goals = { 周本: 3, 深渊: 1, 刷树脂: 3, 挖矿: 2 }
  const top = topGoals(goals, 2)
  must(Object.keys(top).length === 2, `应只留 2 个，实际 ${Object.keys(top).length}`)
  must(top["周本"] === 3 && top["刷树脂"] === 3, `应留下次数最多的两个，实际 ${JSON.stringify(top)}`)
})

check("topGoals：不超过上限时原样返回", () => {
  const goals = { 周本: 1, 深渊: 2 }
  must(JSON.stringify(topGoals(goals, 5)) === JSON.stringify(goals), "不该改动内容")
})

check("topGoals：空对象不炸", () => {
  must(Object.keys(topGoals({})).length === 0, "空对象应返回空对象")
  must(Object.keys(topGoals(undefined)).length === 0, "undefined 也应返回空对象")
})

check("statsOf：没玩过的人返回零值，但不写进数据", () => {
  const data = { stats: {} }
  const s = statsOf(data, "200000009")
  must(s.plays === 0 && s.lastPlayAt === 0, "应是零值")
  must(Object.keys(s.goals).length === 0, "目标应为空")
  must(Object.keys(data.stats).length === 0, "读一下不该写数据")
})

check("accumulate：每个成员 plays +1、lastPlayAt 取最大、目标次数 +1", () => {
  const data = { stats: { "200000003": { plays: 2, lastPlayAt: NOW - 1000, goals: { 深渊: 1 } } } }
  accumulate(data, team("周本", ["200000002", "200000003"]), NOW)

  const a = statsOf(data, "200000002")
  must(a.plays === 1, `新成员应记 1 次，实际 ${a.plays}`)
  must(a.lastPlayAt === NOW, `lastPlayAt 应为收队时间，实际 ${a.lastPlayAt}`)
  must(a.goals["周本"] === 1, `目标应记 1 次，实际 ${a.goals["周本"]}`)

  const b = statsOf(data, "200000003")
  must(b.plays === 3, `老成员应累加到 3 次，实际 ${b.plays}`)
  must(b.lastPlayAt === NOW, "lastPlayAt 应更新到更大值")
  must(b.goals["深渊"] === 1 && b.goals["周本"] === 1, `两个目标都应保留，实际 ${JSON.stringify(b.goals)}`)
})

check("accumulate：lastPlayAt 不会被更早的时间覆盖", () => {
  const data = { stats: { "200000002": { plays: 1, lastPlayAt: NOW, goals: {} } } }
  accumulate(data, team("周本", ["200000002"]), NOW - 5000)
  must(statsOf(data, "200000002").lastPlayAt === NOW, "应保留较大的那个时间戳")
})

check("accumulate：goals 只留前 5", () => {
  const data = { stats: {} }
  for (let i = 1; i <= 7; i++) accumulate(data, team(`目标${i}`, ["200000002"]), NOW + i)
  const goals = statsOf(data, "200000002").goals
  must(Object.keys(goals).length === LIMITS.goalsTop, `应只留 ${LIMITS.goalsTop} 个，实际 ${Object.keys(goals).length}`)
})

check("accumulate：队伍里没有人时不炸", () => {
  const data = { stats: {} }
  accumulate(data, { goal: "空队", members: [] }, NOW)
  must(Object.keys(data.stats).length === 0, "没人就不该写任何东西")
})

check("playsOf：没记录的人算 0 次", () => {
  must(playsOf({ stats: {} }, "200000009") === 0, "应是 0")
  must(playsOf({}, "200000009") === 0, "连 stats 都没有也应是 0")
})

check("pushRecent：新的在最前", () => {
  const data = { recent: [] }
  pushRecent(data, { id: 1, goal: "先收的" })
  pushRecent(data, { id: 2, goal: "后收的" })
  must(data.recent[0].goal === "后收的", `最新一条应在最前，实际「${data.recent[0].goal}」`)
  must(data.recent[1].goal === "先收的", "旧的一条在后")
})

check("pushRecent：超过 20 条丢最旧的", () => {
  const data = { recent: [] }
  for (let i = 1; i <= LIMITS.recentMax + 5; i++) pushRecent(data, { id: i })
  must(data.recent.length === LIMITS.recentMax, `应截断到 ${LIMITS.recentMax} 条，实际 ${data.recent.length}`)
  must(data.recent[0].id === LIMITS.recentMax + 5, "最前面应是最新的一条")
  must(data.recent.at(-1).id === 6, `最后一条应是第 6 条，实际 ${data.recent.at(-1).id}`)
})

check("recentOf：只搬展示要用的字段，成员只留 qq", () => {
  const record = recentOf(team("周本", ["200000002", "200000003"]), NOW + 1000, STATUS.dissolved)
  must(record.status === STATUS.dissolved, `状态应原样带上，实际 ${record.status}`)
  must(record.endedAt === NOW + 1000, "结束时间应原样带上")
  must(record.members.length === 2, "成员应搬过来")
  must(Object.keys(record.members[0]).join() === "qq", `成员只该留 qq，实际 ${Object.keys(record.members[0]).join()}`)
  must(record.members[0].qq === "200000002", "qq 应是字符串")
})

check("recentOf：解散记录进 recent 但不计战绩（stats 不动）", () => {
  const data = { stats: {}, recent: [] }
  const t = team("周本", ["200000002"], { status: STATUS.dissolved })
  pushRecent(data, recentOf(t, NOW, STATUS.dissolved))
  must(data.recent.length === 1, "应写进 recent")
  must(statsOf(data, "200000002").plays === 0, "解散不该计战绩")
})

check("重复收车幂等：同一队再 accumulate 一次才会重复计，所以状态机必须先移出队", () => {
  /** 这条是「口径提醒」：accumulate 本身不管幂等，幂等由 state.js 的「移出 teams」保证 */
  const data = { stats: {}, teams: [] }
  const t = team("周本", ["200000002"])
  accumulate(data, t, NOW)
  accumulate(data, t, NOW)
  must(statsOf(data, "200000002").plays === 2, "accumulate 是纯累加，调用两次就是 2 次")
  must(!data.teams.some(x => x.id === t.id), "队已不在 teams 里，所以不会二次触发")
})

await finish()
