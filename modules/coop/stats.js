/**
 * 收队统计：`data/coop/<gid>.json` 的 `stats` 与 `recent`
 *
 * 口径（设计文档 §5.1 / §7.4）：
 *   - `stats` **只由 `done` 写入**；`expired` 与「解散」都不计
 *   - `goals` 只保留 top 5（按次数降序，次数相同按目标名升序，保证结果稳定）
 *   - `plays` 无上限，`lastPlayAt` 取最大值
 *   - `recent` 保留最近 20 条，**新的在前**
 */
import { LIMITS } from "../../components/constants.js"

/** 只保留次数最多的前 N 个目标 */
export function topGoals(goals, top = LIMITS.goalsTop) {
  const entries = Object.entries(goals ?? {})
  if (entries.length <= top) return Object.fromEntries(entries)
  entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
  return Object.fromEntries(entries.slice(0, top))
}

/** 某个人的统计（没有就给零值，不落盘） */
export const statsOf = (data, qq) => data?.stats?.[String(qq)] ?? { plays: 0, lastPlayAt: 0, goals: {} }

/** 某人跟这个群一起玩过几次 */
export const playsOf = (data, qq) => statsOf(data, qq).plays ?? 0

/**
 * 收队时累加统计
 *
 * @param data 联机数据（会被就地修改）
 * @param team 已结束的队伍
 * @param now 收队时间戳
 */
export function accumulate(data, team, now) {
  if (!data.stats || typeof data.stats !== "object") data.stats = {}
  for (const member of team?.members ?? []) {
    const qq = String(member.qq)
    const stat = data.stats[qq] ?? { plays: 0, lastPlayAt: 0, goals: {} }
    stat.plays = (stat.plays ?? 0) + 1
    stat.lastPlayAt = Math.max(stat.lastPlayAt ?? 0, Number(now) || 0)
    if (!stat.goals || typeof stat.goals !== "object") stat.goals = {}
    stat.goals[team.goal] = (stat.goals[team.goal] ?? 0) + 1
    stat.goals = topGoals(stat.goals)
    data.stats[qq] = stat
  }
  return data
}

/**
 * 写一条 recent（新的在前，超出上限丢最旧）
 *
 * 解散也进 recent（状态 `dissolved`），但**不累加 stats** ——
 * §5.1 只说 `done` / `expired`，§7.4 说解散也写；按「解散也是已结束」统一收进来，
 * 统计口径两边是一致的（只有 done 计）。
 */
export function pushRecent(data, record) {
  if (!Array.isArray(data.recent)) data.recent = []
  data.recent.unshift(record)
  if (data.recent.length > LIMITS.recentMax) data.recent.length = LIMITS.recentMax
  return data
}

/** 队伍 → recent 记录（只留展示要用的字段，不整队搬） */
export const recentOf = (team, endedAt, status) => ({
  id: team.id,
  goal: team.goal,
  kind: team.kind,
  status,
  startAt: team.startAt,
  endedAt: Number(endedAt) || 0,
  owner: team.owner,
  capacity: team.capacity,
  members: (team.members ?? []).map(m => ({ qq: String(m.qq) })),
})
