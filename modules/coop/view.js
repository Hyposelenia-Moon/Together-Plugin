/**
 * 联机列表图的 view model（**纯数据**，不含任何 DOM 字符串）
 *
 * 模板只负责摆位置，这里负责把「数据 + 三段信息」拼成模板能直接 `{{each}}` 的结构。
 * 这样断言可以完全不碰浏览器。
 */
import { formatRemain, formatSchedule, relativeLabel } from "../../components/time.js"
import { BOARD_TIP, EMPTY_BOARD_TIP } from "./constants.js"
import { activeTeams, sortedTeams, STATUS, summarize } from "./state.js"

/** 一队 → 模板卡片 */
function teamCard(team, { bindings = {}, now, showUid = true }) {
  const capacity = Number(team.capacity) || 4
  const members = (team.members ?? []).map(m => {
    const info = bindings[String(m.qq)] ?? {}
    const nickname = info.nickname ?? `QQ ${String(m.qq).slice(-4)}`
    return {
      qq: String(m.qq),
      nickname,
      /** 头像 URL；空串时模板画首字色块（§13 降级矩阵） */
      avatar: info.avatar ?? "",
      /** 头像位降级：只放昵称首字 */
      initial: [...nickname][0] ?? "?",
      uidText: showUid ? info.uidText ?? "未绑定" : "",
      nameText: info.nameText ?? "",
      isOwner: String(m.qq) === String(team.owner),
    }
  })

  const empty = Math.max(0, capacity - members.length)
  const scheduled = team.kind === "scheduled"
  const full = team.status === STATUS.full || empty === 0

  return {
    id: Number(team.id),
    goal: String(team.goal ?? ""),
    scheduled,
    full,
    owner: String(team.owner),
    capacity,
    count: members.length,
    members,
    empty,
    /**
     * 徽标：预约队标「预约 · 明天 16:00」，立即队满员标「满员」，其余标「进行中」
     *
     * 预约优先于满员：预约队到点前本来就还能上车（§7.3），提前标红「满员」会让人以为废了；
     * 满员的预约队在 `timeText` 后面已经用 `N/N 人` 显示出来。
     */
    badge: scheduled ? `预约 · ${formatSchedule(team.startAt, now)}` : full ? "满员" : "进行中",
    /** 预约队显示倒计时；立即队显示还剩多久过期 */
    timeText: scheduled ? relativeLabel(team.startAt, now) : formatRemain(team.expireAt, now),
    joinHint: empty > 0 ? `#上车 ${team.id}` : "",
  }
}

/**
 * 列表图数据
 *
 * @param data 联机数据
 * @param opts {groupName, bindings, now, showUid}
 */
export function boardData(data, { groupName = "本群", bindings = {}, now = Date.now(), showUid = true } = {}) {
  const teams = sortedTeams(data).map(team => teamCard(team, { bindings, now, showUid }))
  const summary = summarize(data, { now })
  const recent = recentLines(data, { limit: 3, now })
  return {
    title: "联机 · 组队列表",
    groupName,
    teams,
    empty: teams.length === 0,
    emptyTip: EMPTY_BOARD_TIP,
    recent,
    recentTitle: "最近结束",
    summary,
    summaryText: teams.length
      ? `进行中 ${summary.nowCount} 队 · 预约 ${summary.scheduledCount} 队 · 共 ${summary.memberCount} 人`
      : "暂无进行中的队伍",
    tip: BOARD_TIP,
  }
}

/** 最近结束的车（`recent`）→ 列表页底部的一行 */
export function recentLines(data, { limit = 3, now = Date.now() } = {}) {
  const label = { done: "已收车", expired: "已过期", dissolved: "已解散" }
  return (data?.recent ?? []).slice(0, limit).map(item => ({
    id: item.id,
    goal: item.goal,
    label: label[item.status] ?? "已结束",
    timeText: formatSchedule(item.endedAt || item.startAt, now),
  }))
}

/** 有没有队伍（列表图与文本回退的分支依据） */
export const hasTeams = data => activeTeams(data).length > 0
