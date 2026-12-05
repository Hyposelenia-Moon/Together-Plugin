/**
 * 联机状态机：建队 / 上下车 / 收车 / 解散 / 到期 / 提醒
 *
 * 全是纯函数，`now` 由这里注入，所以「两人同时抢最后一个位」这类时序问题
 * 不用起框架就能测（设计文档 §14 的 `coop-state`）。
 */
import "./env.mjs"
import {
  activeTeams,
  createTeam,
  dissolveTeam,
  expireTeams,
  finishTeam,
  joinTeam,
  leaveTeam,
  RECOVER_WINDOW_MS,
  soleActiveTeam,
  STATUS,
  summarize,
  sweepReminders,
  sweepStarts,
  teamOfMember,
} from "../modules/coop/state.js"
import { statsOf } from "../modules/coop/stats.js"
import { createChecker, must } from "./_helper.mjs"

const { check, finish } = createChecker("联机状态机")

/** 固定「现在」 */
const NOW = 1_800_000_000_000
const HOUR = 3600_000

const empty = () => ({ schema: 1, group: "100000001", nextId: 1, teams: [], recent: [], stats: {} })

/** 开一队并断言成功 */
function open(data, qq, goal = "周本", extra = {}) {
  const { data: next, result } = createTeam(data, { qq, goal, now: NOW, ...extra })
  must(result.ok, `建队应成功：${result.reason}`)
  return { data: next, team: result.team }
}

check("建队：第一队编号从 1 开始，队长是自己，状态 recruiting", () => {
  const { data, team } = open(empty(), "200000002")
  must(team.id === 1, `编号应为 1，实际 ${team.id}`)
  must(team.owner === "200000002", `队长应为发起人，实际 ${team.owner}`)
  must(team.status === STATUS.recruiting, `状态应为 recruiting，实际 ${team.status}`)
  must(team.members.length === 1, `应只有 1 人，实际 ${team.members.length}`)
  must(team.kind === "now", `应为立即队，实际 ${team.kind}`)
  must(data.nextId === 2, `nextId 应推进到 2，实际 ${data.nextId}`)
})

check("建队：立即队的有效期 = 现在 + ttlMinutes", () => {
  const { team } = open(empty(), "200000002", "周本", { ttlMinutes: 120 })
  must(team.expireAt === NOW + 120 * 60 * 1000, `有效期错：${team.expireAt - NOW}`)
})

check("建队：预约队的有效期从开始时间算起（约明天不会今晚就过期）", () => {
  const startAt = NOW + 20 * HOUR
  const { team } = open(empty(), "200000002", "周本", { kind: "scheduled", startAt, ttlMinutes: 120 })
  must(team.startAt === startAt, `开始时间错：${team.startAt}`)
  must(team.expireAt === startAt + 120 * 60 * 1000, `有效期应从 startAt 算，实际差 ${team.expireAt - startAt}`)
})

check("一人一队：已经在队里的人不能再开新队", () => {
  const { data } = open(empty(), "200000002")
  const { result } = createTeam(data, { qq: "200000002", goal: "深渊", now: NOW })
  must(!result.ok, "应被拒绝")
  must(/#1/.test(result.reason), `拒绝理由应指出已有的队，实际：${result.reason}`)
})

check("队伍数上限：到 maxTeams 后拒绝开新队", () => {
  let data = empty()
  for (let i = 1; i <= 2; i++) data = open(data, `20000000${i}`, `目标${i}`, { maxTeams: 2 }).data
  const { result } = createTeam(data, { qq: "200000009", goal: "第三个", now: NOW, maxTeams: 2 })
  must(!result.ok, "超过上限应被拒绝")
  must(/2 队/.test(result.reason), `理由应提到上限，实际：${result.reason}`)
})

check("上车：满员后状态变 full，再有人上车被拒绝", () => {
  let { data } = open(empty(), "200000002", "周本", { capacity: 2 })
  const joined = joinTeam(data, { qq: "200000003", id: 1, now: NOW })
  must(joined.result.ok, `第二人应能上车：${joined.result.reason}`)
  must(joined.result.team.status === STATUS.full, `2 人车应满员，实际 ${joined.result.team.status}`)

  data = joined.data
  const third = joinTeam(data, { qq: "200000004", id: 1, now: NOW })
  must(!third.result.ok, "第三个人应被拒绝")
  must(/满员/.test(third.result.reason), `理由应说满员，实际：${third.result.reason}`)
})

check("上车：已在别的队里的人不能串队", () => {
  let { data } = open(empty(), "200000002", "周本")
  data = open(data, "200000003", "深渊").data
  const { result } = joinTeam(data, { qq: "200000003", id: 1, now: NOW })
  must(!result.ok, "应被拒绝")
  must(/#2/.test(result.reason), `理由应指出他已在 #2，实际：${result.reason}`)
})

check("上车：不带编号时有且只有一队就直接进", () => {
  const { data } = open(empty(), "200000002")
  const { result } = joinTeam(data, { qq: "200000003", now: NOW })
  must(result.ok, `应能上车：${result.reason}`)
  must(result.team.id === 1, `应进 #1，实际 #${result.team.id}`)
})

check("上车：不带编号且有多队时提示带编号", () => {
  let { data } = open(empty(), "200000002", "周本")
  data = open(data, "200000003", "深渊").data
  const { result } = joinTeam(data, { qq: "200000004", now: NOW })
  must(!result.ok, "多队时应拒绝并要求带编号")
  must(/#上车 1/.test(result.reason), `理由应给示例，实际：${result.reason}`)
})

check("上车：过期队不能再上", () => {
  const { data } = open(empty(), "200000002")
  const { result } = joinTeam(data, { qq: "200000003", now: NOW + 3 * HOUR })
  must(!result.ok, "过期队应拒绝上车")
  must(/过期/.test(result.reason), `理由应说过期，实际：${result.reason}`)
})

check("下车：队长走了顺延给下一位", () => {
  let { data } = open(empty(), "200000002", "周本", { capacity: 4 })
  data = joinTeam(data, { qq: "200000003", id: 1, now: NOW }).data
  const { result } = leaveTeam(data, { qq: "200000002", now: NOW })
  must(result.ok, `应能下车：${result.reason}`)
  must(result.ownerMoved === true, "应标记队长已顺延")
  must(result.team.owner === "200000003", `队长应变成 200000003，实际 ${result.team.owner}`)
})

check("下车：只剩一个人时自动解散，并进 recent", () => {
  const { data } = open(empty(), "200000002", "周本")
  const { data: after, result } = leaveTeam(data, { qq: "200000002", now: NOW })
  must(result.ok, `应能下车：${result.reason}`)
  must(result.autoDissolved === true, "应标记自动解散")
  must(after.teams.length === 0, `队应被移除，实际剩 ${after.teams.length}`)
  must(after.recent.length === 1, `应写一条 recent，实际 ${after.recent.length}`)
  must(after.recent[0].status === STATUS.dissolved, `recent 状态应为 dissolved，实际 ${after.recent[0].status}`)
})

check("下车：从满员退下来要变回 recruiting", () => {
  let { data } = open(empty(), "200000002", "周本", { capacity: 2 })
  data = joinTeam(data, { qq: "200000003", id: 1, now: NOW }).data
  must(activeTeams(data)[0].status === STATUS.full, "前提：应已满员")
  const { result } = leaveTeam(data, { qq: "200000003", now: NOW })
  must(result.team.status === STATUS.recruiting, `应退回 recruiting，实际 ${result.team.status}`)
})

check("下车：不在队里的人下车被拒绝", () => {
  const { data } = open(empty(), "200000002")
  const { result } = leaveTeam(data, { qq: "200000009", now: NOW })
  must(!result.ok, "应被拒绝")
  must(/不在/.test(result.reason), `理由应说不在队里，实际：${result.reason}`)
})

check("收车：状态 done、进 recent、累加 stats", () => {
  let { data } = open(empty(), "200000002", "周本")
  data = joinTeam(data, { qq: "200000003", id: 1, now: NOW }).data
  const { data: after, result } = finishTeam(data, { qq: "200000002", id: 1, now: NOW, allow: true })
  must(result.ok, `收车应成功：${result.reason}`)
  must(result.members === 2, `应记 2 人，实际 ${result.members}`)
  must(after.teams.length === 0, "队应被移除")
  must(after.recent[0].status === STATUS.done, `recent 状态应为 done，实际 ${after.recent[0].status}`)
  must(statsOf(after, "200000002").plays === 1, "队长应记 1 次")
  must(statsOf(after, "200000003").plays === 1, "队员应记 1 次")
  must(statsOf(after, "200000002").goals["周本"] === 1, "目标次数应 +1")
})

check("收车：没有权限的人被拒绝，且不改数据", () => {
  const { data } = open(empty(), "200000002")
  const { result, data: after } = finishTeam(data, { qq: "200000009", id: 1, now: NOW, allow: false })
  must(!result.ok, "应被拒绝")
  must(/发起人|管理/.test(result.reason), `理由应说权限，实际：${result.reason}`)
  must(after.teams.length === 1, "被拒绝时不该动数据")
  must(after.recent.length === 0, "被拒绝时不该写 recent")
})

check("解散：进 recent 但不计 stats", () => {
  const { data } = open(empty(), "200000002", "周本")
  const { data: after, result } = dissolveTeam(data, { qq: "200000002", id: 1, now: NOW, allow: true })
  must(result.ok, `解散应成功：${result.reason}`)
  must(after.recent[0].status === STATUS.dissolved, `recent 状态应为 dissolved，实际 ${after.recent[0].status}`)
  must(statsOf(after, "200000002").plays === 0, "解散不该计入战绩")
})

check("到期扫描：只收过期队，其余不动", () => {
  let { data } = open(empty(), "200000002", "快到期", { ttlMinutes: 60 })
  data = open(data, "200000003", "还在等", { ttlMinutes: 600 }).data

  const { data: after, result } = expireTeams(data, { now: NOW + 2 * HOUR })
  must(result.changed, "应有变化")
  must(result.expired.length === 1, `应过期 1 队，实际 ${result.expired.length}`)
  must(result.expired[0].goal === "快到期", `过期的应是「快到期」，实际「${result.expired[0].goal}」`)
  must(after.teams.length === 1, `应剩 1 队，实际 ${after.teams.length}`)
  must(after.teams[0].goal === "还在等", "剩下的是还没过期的那队")
  must(after.recent[0].status === STATUS.expired, `recent 状态应为 expired，实际 ${after.recent[0].status}`)
  must(statsOf(after, "200000002").plays === 0, "过期不计战绩")
})

check("到期扫描：没有过期队时不改数据（changed = false）", () => {
  const { data } = open(empty(), "200000002", "周本", { ttlMinutes: 600 })
  const { result } = expireTeams(data, { now: NOW + 60_000 })
  must(result.changed === false, "不该有变化")
  must(result.expired.length === 0, "不该有过期队")
})

check("提醒：到点前 N 分钟发一次，重复扫不重发", () => {
  const startAt = NOW + 20 * 60_000
  let { data } = open(empty(), "200000002", "周本", { kind: "scheduled", startAt })

  /** 20 分钟后开始、提前 10 分钟提醒 → 窗口从 NOW+10min 开 */
  const first = sweepReminders(data, { now: NOW + 5 * 60_000, remindBeforeMinutes: 10 })
  must(first.result.notices.length === 0, "还差 15 分钟时不该提醒")

  const second = sweepReminders(first.data, { now: NOW + 10 * 60_000, remindBeforeMinutes: 10 })
  must(second.result.notices.length === 1, `应提醒一次，实际 ${second.result.notices.length}`)
  must(second.result.notices[0].kind === "remind", "类型应为 remind")
  must(second.result.notices[0].minutes === 10, `应说 10 分钟，实际 ${second.result.notices[0].minutes}`)

  const third = sweepReminders(second.data, { now: NOW + 12 * 60_000, remindBeforeMinutes: 10 })
  must(third.result.notices.length === 0, "已提醒过，不该重发")
  must(third.result.changed === false, "已提醒过，不该标 changed")
})

check("提醒：remindBeforeMinutes = 0 时整段跳过", () => {
  const startAt = NOW + 60_000
  const { data } = open(empty(), "200000002", "周本", { kind: "scheduled", startAt })
  const { result } = sweepReminders(data, { now: NOW + 30_000, remindBeforeMinutes: 0 })
  must(result.notices.length === 0, "关掉提醒后不该发")
  must(result.changed === false, "关掉提醒后不该改数据")
})

check("到点提醒：只发一次，且只对预约队", () => {
  let { data } = open(empty(), "200000002", "预约的", { kind: "scheduled", startAt: NOW + 60_000 })
  data = open(data, "200000003", "立即的").data

  const { data: after, result } = sweepStarts(data, { now: NOW + 90_000 })
  must(result.notices.length === 1, `只该提醒预约的那队，实际 ${result.notices.length}`)
  must(result.notices[0].team.goal === "预约的", `提醒错队：${result.notices[0].team.goal}`)

  const again = sweepStarts(after, { now: NOW + 120_000 })
  must(again.result.notices.length === 0, "不该重复提醒")
})

check("重启自愈：开始时间已过 30 分钟内的补发一次", () => {
  const startAt = NOW + 60_000
  const { data } = open(empty(), "200000002", "周本", { kind: "scheduled", startAt })
  const { result } = sweepStarts(data, { now: startAt + RECOVER_WINDOW_MS - 1 })
  must(result.notices.length === 1, `30 分钟内应补发，实际 ${result.notices.length}`)
})

check("重启自愈：开始时间已过 30 分钟以上只标标记不发消息", () => {
  const startAt = NOW + 60_000
  const { data } = open(empty(), "200000002", "周本", { kind: "scheduled", startAt })
  const { data: after, result } = sweepStarts(data, { now: startAt + RECOVER_WINDOW_MS + 1 })
  must(result.notices.length === 0, "超过 30 分钟不该补发")
  must(result.changed === true, "但要标掉标记，避免下次再补")
  must(after.teams[0].startNotified === true, "标记应已置位")
})

check("关掉到点提醒时仍然标标记（下次打开不会补发一堆）", () => {
  const startAt = NOW + 60_000
  const { data } = open(empty(), "200000002", "周本", { kind: "scheduled", startAt })
  const { data: after, result } = sweepStarts(data, { now: startAt + 1000, notifyAtStart: false })
  must(result.notices.length === 0, "关掉后不该发")
  must(after.teams[0].startNotified === true, "标记仍要置位")
})

check("一个人只在一条队里（teamOfMember 只认没结束的）", () => {
  let { data } = open(empty(), "200000002", "周本")
  data = joinTeam(data, { qq: "200000003", id: 1, now: NOW }).data
  must(teamOfMember(data, "200000003")?.id === 1, "应能找到所在的队")
  must(teamOfMember(data, "200000009") === null, "没进队的人应找不到")
})

check("soleActiveTeam：只有一队时返回它，多队时返回 null", () => {
  let { data } = open(empty(), "200000002")
  must(soleActiveTeam(data)?.id === 1, "只有一队时应返回它")
  data = open(data, "200000003", "深渊").data
  must(soleActiveTeam(data) === null, "多队时应返回 null")
})

check("汇总：人数按去重算，队数按 kind 分", () => {
  let { data } = open(empty(), "200000002", "周本")
  data = open(data, "200000003", "深渊", { kind: "scheduled", startAt: NOW + HOUR }).data
  const s = summarize(data, { now: NOW })
  must(s.total === 2, `队数应为 2，实际 ${s.total}`)
  must(s.nowCount === 1 && s.scheduledCount === 1, `应立即 1 预约 1，实际 ${s.nowCount}/${s.scheduledCount}`)
  must(s.memberCount === 2, `人数应为 2，实际 ${s.memberCount}`)
})

await finish()
