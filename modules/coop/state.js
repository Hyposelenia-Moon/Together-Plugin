/**
 * 联机状态机（**纯函数**）
 *
 * 入参永远是 `(data, 动作参数, 上下文)`，出参永远是 `{data, result}`：
 *   - 不读 fs、不发消息、不看时间（`now` 由调用方传）
 *   - `result.changed` 决定调用方要不要落盘
 *   - 拒绝时 `result.ok=false` 且 `result.reason` 是**给用户看的一句话**
 *
 * 这样 `coop-state` 套件不用起框架就能把「两人同时抢最后一个位」这类时序问题测出来。
 *
 * 状态流转（§7.4）：
 *
 *   recruiting ──满员──> full ──结束──> done
 *        │                  │
 *        ├──到期────────────┴──> expired
 *        └──解散──────────────> dissolved
 */
import { LIMITS } from "../../components/constants.js"
import { accumulate, pushRecent, recentOf } from "./stats.js"

export const STATUS = {
  recruiting: "recruiting",
  full: "full",
  done: "done",
  expired: "expired",
  dissolved: "dissolved",
}

/** 还能上车的状态 */
const JOINABLE = new Set([STATUS.recruiting])

const fail = (data, reason) => ({ data, result: { ok: false, changed: false, reason } })
const done_ = (data, message, extra = {}) => ({ data, result: { ok: true, changed: true, message, ...extra } })

/** 本群还没结束的队（recruiting / full） */
export const activeTeams = data => (data?.teams ?? []).filter(t => JOINABLE.has(t.status) || t.status === STATUS.full)

/** 找队（按编号） */
export const findTeam = (data, id) => (data?.teams ?? []).find(t => Number(t.id) === Number(id)) ?? null

/** 某人在哪一队（只找没结束的） */
export const teamOfMember = (data, qq) =>
  activeTeams(data).find(t => (t.members ?? []).some(m => String(m.qq) === String(qq))) ?? null

/** 有且只有一队进行中时返回它（`#上车` / `#下车` 不带编号用） */
export function soleActiveTeam(data) {
  const list = activeTeams(data)
  return list.length === 1 ? list[0] : null
}

/** 队伍是否还能上车 */
export function joinable(team, now) {
  if (!team) return false
  if (team.status !== STATUS.recruiting) return false
  if (Number(team.expireAt) <= Number(now)) return false
  return (team.members ?? []).length < Number(team.capacity)
}

/**
 * 建队（立即或预约）
 *
 * @param opts {qq, goal, kind, startAt, now, capacity, ttlMinutes, maxTeams}
 */
export function createTeam(data, { qq, goal, kind = "now", startAt = null, now, capacity = 4, ttlMinutes = 120, maxTeams = 5 }) {
  const gid = data.group
  const mine = teamOfMember(data, qq)
  if (mine) return fail(data, `你已在 #${mine.id}「${mine.goal}」中，请先 #下车 再发起新的队伍。`)

  if (activeTeams(data).length >= maxTeams)
    return fail(data, `本群已有 ${maxTeams} 队，请先 #组队结束 一队再发起。`)

  const id = Number(data.nextId) || 1
  const created = Number(now)
  const begin = kind === "scheduled" && startAt ? Number(startAt) : created

  const team = {
    id,
    goal: String(goal),
    kind,
    startAt: begin,
    createdAt: created,
    /** 预约队的有效期从**开始时间**算起，不然约明天的车今晚就过期了 */
    expireAt: begin + Number(ttlMinutes) * 60000,
    status: STATUS.recruiting,
    owner: String(qq),
    capacity: Number(capacity),
    members: [{ qq: String(qq), at: created }],
    remindBeforeSent: false,
    startNotified: false,
  }

  data.teams = [...(data.teams ?? []), team]
  data.nextId = id + 1

  /** 只有 1 人的队当然是 recruiting；capacity 最小 2，所以不会一建队就满 */
  return done_(data, "", { team, groupId: gid })
}

/** 上车 */
export function joinTeam(data, { qq, id = null, now }) {
  const mine = teamOfMember(data, qq)
  if (mine) return fail(data, `你已在 #${mine.id}「${mine.goal}」中，请先 #下车 再加入其他队伍。`)

  let team
  if (id === null || id === undefined) {
    team = soleActiveTeam(data)
    if (!team) {
      const list = activeTeams(data)
      if (!list.length) return fail(data, "本群暂无进行中的队伍，发送 #组队 周本 可发起一队。")
      return fail(data, `本群有 ${list.length} 队正在等人，请带上编号：#上车 ${list[0].id}`)
    }
  } else {
    team = findTeam(data, id)
    if (!team) return fail(data, `未找到 #${id} 这一队，发送 #组队 可查看现有队伍。`)
  }

  if (team.status === STATUS.full) return fail(data, `#${team.id} 已满员，请查看其他队伍。`)
  if (!JOINABLE.has(team.status)) return fail(data, `#${team.id} 已结束。`)
  if (Number(team.expireAt) <= Number(now)) return fail(data, `#${team.id} 已过期，请重新发起队伍。`)
  if ((team.members ?? []).length >= Number(team.capacity)) {
    team.status = STATUS.full
    return fail(data, `#${team.id} 刚好满员，晚了一步。`)
  }

  team.members = [...(team.members ?? []), { qq: String(qq), at: Number(now) }]
  if (team.members.length >= Number(team.capacity)) team.status = STATUS.full

  return done_(data, "", { team })
}

/** 下车 */
export function leaveTeam(data, { qq, id = null, now }) {
  let team = id === null || id === undefined ? teamOfMember(data, qq) : findTeam(data, id)

  if (!team) {
    if (id === null || id === undefined) return fail(data, "你不在任何队伍中。")
    return fail(data, `未找到 #${id} 这一队。`)
  }

  const isMember = (team.members ?? []).some(m => String(m.qq) === String(qq))
  if (!isMember) return fail(data, `你不在 #${team.id} 中。`)

  const rest = (team.members ?? []).filter(m => String(m.qq) !== String(qq))

  /** 只剩发起人一个 → 自动解散（§7.3） */
  if (rest.length === 0) {
    data.teams = (data.teams ?? []).filter(t => t.id !== team.id)
    pushRecent(data, recentOf(team, now, STATUS.dissolved))
    return done_(data, "", { team, autoDissolved: true })
  }

  team.members = rest

  /** 发起人走了 → 顺延给下一个人（§7.3） */
  let ownerMoved = false
  if (String(team.owner) === String(qq)) {
    team.owner = String(rest[0].qq)
    ownerMoved = true
  }

  /** 从满员退下来要变回 recruiting，否则上不了新车 */
  if (team.status === STATUS.full && rest.length < Number(team.capacity)) team.status = STATUS.recruiting

  return done_(data, "", { team, ownerMoved })
}

/**
 * 结束（`#组队结束`）：计入 recent 与 stats
 *
 * @param allow 权限判定结果，调用方算好传进来（状态机不认识 e）
 */
export function finishTeam(data, { qq, id, now, allow = true }) {
  const team = findTeam(data, id)
  if (!team) return fail(data, `未找到 #${id} 这一队。`)
  if (!allow) return fail(data, `仅发起人或管理员可结束 #${team.id}。`)
  if (!JOINABLE.has(team.status) && team.status !== STATUS.full) return fail(data, `#${team.id} 已结束。`)

  team.status = STATUS.done
  data.teams = (data.teams ?? []).filter(t => t.id !== team.id)
  pushRecent(data, recentOf(team, now, STATUS.done))
  accumulate(data, team, now)

  return done_(data, "", { team, members: team.members.length })
}

/** 解散（`#组队解散`）：进 recent，**不计 stats** */
export function dissolveTeam(data, { qq, id, now, allow = true }) {
  const team = findTeam(data, id)
  if (!team) return fail(data, `未找到 #${id} 这一队。`)
  if (!allow) return fail(data, `仅发起人或管理员可解散 #${team.id}。`)
  if (!JOINABLE.has(team.status) && team.status !== STATUS.full) return fail(data, `#${team.id} 已结束。`)

  team.status = STATUS.dissolved
  data.teams = (data.teams ?? []).filter(t => t.id !== team.id)
  pushRecent(data, recentOf(team, now, STATUS.dissolved))

  return done_(data, "", { team, members: team.members.length })
}

/**
 * 到期扫描（sweep 调）
 *
 * 只处理「已经过期」的队：标 expired、进 recent、**不计 stats**。
 * 提醒标记的推进由 `sweepReminders` 单独做，两者互不影响。
 */
export function expireTeams(data, { now }) {
  const expired = []
  const keep = []

  for (const team of data.teams ?? []) {
    if (Number(team.expireAt) <= Number(now)) {
      team.status = STATUS.expired
      pushRecent(data, recentOf(team, now, STATUS.expired))
      expired.push(team)
    } else keep.push(team)
  }

  if (!expired.length) return { data, result: { ok: true, changed: false, expired: [] } }

  data.teams = keep
  return { data, result: { ok: true, changed: true, expired } }
}

/**
 * 开播提醒扫描（sweep 调）
 *
 * 开始前 `remindBeforeMinutes` 分钟提醒一次：「#1「目标」还有 10 分钟开始」。
 * 先置标记再交给调用方发送（§8.3：宁可丢一条，不刷屏）。
 */
export function sweepReminders(data, { now, remindBeforeMinutes = 10 }) {
  const out = []
  let changed = false
  const remindAt = Number(remindBeforeMinutes) * 60000
  if (!(remindAt > 0)) return { data, result: { ok: true, changed, notices: out } }

  for (const team of data.teams ?? []) {
    if (team.kind !== "scheduled") continue
    if (team.status !== STATUS.recruiting && team.status !== STATUS.full) continue

    const startAt = Number(team.startAt)
    if (team.remindBeforeSent) continue
    if (startAt - remindAt > Number(now)) continue
    if (startAt <= Number(now)) continue

    team.remindBeforeSent = true
    changed = true
    out.push({ kind: "remind", team, minutes: Math.max(1, Math.round((startAt - Number(now)) / 60000)) })
  }

  return { data, result: { ok: true, changed, notices: out } }
}

/**
 * 到点提醒（sweep 与重启自愈共用，§7.4）
 *
 * 只在 `startAt` 过后 **30 分钟内**补发：bot 停了一整天再起来时，
 * 对早就该出发的车喊「该出发了」只会让人困惑，所以只标掉标记、不发消息。
 */
export const RECOVER_WINDOW_MS = 30 * 60 * 1000

export function sweepStarts(data, { now, notifyAtStart = true }) {
  const out = []
  let changed = false

  for (const team of data.teams ?? []) {
    if (team.kind !== "scheduled") continue
    if (team.startNotified) continue
    if (team.status !== STATUS.recruiting && team.status !== STATUS.full) continue
    const startAt = Number(team.startAt)
    if (startAt > Number(now)) continue

    team.startNotified = true
    changed = true
    /** 关掉「到点提醒」时也要标掉标记，否则下次打开会补发一堆早就过期的提醒 */
    if (notifyAtStart && Number(now) - startAt <= RECOVER_WINDOW_MS) out.push({ kind: "start", team })
  }

  return { data, result: { ok: true, changed, notices: out } }
}

/**
 * 列表图要的汇总数字
 */
export function summarize(data, { now }) {
  const active = activeTeams(data)
  const nowTeams = active.filter(t => t.kind === "now")
  const scheduled = active.filter(t => t.kind === "scheduled")
  const members = new Set()
  for (const t of active) for (const m of t.members ?? []) members.add(String(m.qq))
  return {
    total: active.length,
    nowCount: nowTeams.length,
    scheduledCount: scheduled.length,
    memberCount: members.size,
    capacitySum: active.reduce((sum, t) => sum + Number(t.capacity ?? 0), 0),
  }
}

/**
 * 队伍排序：按编号升序
 *
 * 设计文档 §8 的示意图里 `#1` 在 `#2` 上面，且全群最多 5 队，
 * 编号顺序对用户最可预期（大家用 `#上车 <编号>` 交流，列表顺序和编号一致才不会看串）。
 * 预约队不提前——它的「预约 · MM-DD HH:mm」徽标已经足够醒目。
 */
export function sortedTeams(data) {
  return [...activeTeams(data)].sort((a, b) => Number(a.id) - Number(b.id))
}

export { LIMITS }
