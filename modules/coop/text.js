/**
 * 联机的文本出口
 *
 * 分两类：
 *   - **回执**：建队 / 上车 / 下车 / 收车 / 解散成功后的那一句话（设计文档 D7：文本只做回执与回退）
 *   - **回退**：列表图渲染不出来时，把同一份 view model 摊成文本（§13）
 *
 * 两类都只拼字符串，不做 IO、不看配置，方便直接断言。
 */
import { formatRemain, formatSchedule, relativeLabel } from "../../components/time.js"
import { recentLines } from "./view.js"

/** 建队回执 */
export function createdText(team, { now = Date.now() } = {}) {
  const cap = Number(team.capacity)
  if (team.kind === "scheduled")
    return [
      `已约好 #${team.id}「${team.goal}」，${formatSchedule(team.startAt, now)} 开始（${relativeLabel(team.startAt, now)}）。`,
      `${cap} 人车，发送 #上车 ${team.id} 占位。`,
    ].join("\n")
  return `已开队 #${team.id}「${team.goal}」，${cap} 人车，发送 #上车 ${team.id} 加入（${formatRemain(team.expireAt, now)}）。`
}

/** 上车回执 */
export function joinedText(team, { now = Date.now() } = {}) {
  const count = (team.members ?? []).length
  const cap = Number(team.capacity)
  const left = Math.max(0, cap - count)
  const head = `已上 #${team.id}「${team.goal}」（${count}/${cap}）`
  if (left === 0) return `${head}，已满员，人齐即可出发。`
  if (team.kind === "scheduled") return `${head}，${formatSchedule(team.startAt, now)} 开始，还差 ${left} 人。`
  return `${head}，还差 ${left} 人，发送 #上车 ${team.id} 可邀请他人。`
}

/** 下车回执 */
export function leftText(team, { ownerMoved = false, autoDissolved = false } = {}) {
  if (autoDissolved) return `#${team.id}「${team.goal}」没人了，已自动解散。`
  const lines = [`已从 #${team.id}「${team.goal}」下车。`]
  if (ownerMoved) lines.push(`车头顺延给下一位，现在由 QQ ${String(team.owner).slice(-4)} 带队。`)
  return lines.join("\n")
}

/** 收车回执 */
export const finishedText = (team, members) =>
  `#${team.id}「${team.goal}」已收车，共 ${members} 人，已计入本群战绩。`

/** 解散回执 */
export const dissolvedText = (team, members) =>
  `#${team.id}「${team.goal}」已解散（${members} 人），不计入战绩。`

/** 到期回执（sweep 里发一次） */
export const expiredText = (team, members) =>
  `#${team.id}「${team.goal}」已过期（${members} 人）。如需继续，请重新发起队伍。`

/** 预约提醒（开始前 N 分钟） */
export const remindText = (team, minutes) =>
  `#${team.id}「${team.goal}」距开始还有 ${minutes} 分钟，请确认人员是否到齐。`

/** 到点提醒 */
export const startText = team => `#${team.id}「${team.goal}」已到开始时间，可以出发了。`

/** 列表图的文本回退：与图同源，一队一行 */
export function boardText(board) {
  if (board.empty) return board.emptyTip

  const lines = [`【${board.groupName}】${board.summaryText}`]
  for (const team of board.teams) {
    const head = team.scheduled
      ? `#${team.id}「${team.goal}」${team.badge}（${team.count}/${team.capacity}）`
      : `#${team.id}「${team.goal}」（${team.count}/${team.capacity}）${team.full ? "满员" : team.timeText}`
    lines.push(head)
    for (const member of team.members) {
      const tail = [member.uidText, member.nameText].filter(Boolean).join(" · ")
      lines.push(`  · ${member.nickname}${member.isOwner ? "（车头）" : ""}${tail ? `  ${tail}` : ""}`)
    }
    if (team.joinHint) lines.push(`  ${team.joinHint}`)
  }
  lines.push(board.tip)
  return lines.join("\n")
}

/** 最近结束的车：附在文本回退末尾一行 */
export function recentText(data, opts = {}) {
  const lines = recentLines(data, opts)
  if (!lines.length) return ""
  return `最近：${lines.map(l => `#${l.id}${l.goal}（${l.label}）`).join(" · ")}`
}
