/**
 * 生日的文本出口
 *
 * 分两类（与联机模块同构）：
 *   - **回执**：登记 / 删除 / 建群日 成功后的那一句话
 *   - **回退**：列表与贺卡渲染不出来时的同源文本
 *
 * 只拼字符串，不做 IO、不看配置，方便直接断言。
 */
import { DAY_TYPES, LIST_TIP } from "./constants.js"

/** 日子类型 → 列表里那句人话 */
function dayLabel(row) {
  if (row.type === DAY_TYPES.birthday) return row.age > 0 ? `生日 · ${row.age} 岁` : "生日"
  if (row.type === DAY_TYPES.join) return `入群 ${row.years} 周年`
  if (row.type === DAY_TYPES.founding) return `建群 ${row.years} 周年`
  return "纪念日"
}

/** 还有几天 → 「就在今天」/「还有 8 天」 */
function daysText(days) {
  if (days === 0) return "就在今天"
  return `还有 ${days} 天`
}

/**
 * 登记回执（§7.5）
 *
 * 「还有 98 天」用 `days` 算出来，与列表口径一致（今天登记今天的生日就是「就在今天」）。
 */
export function registeredText({ md, year, days }) {
  const [month, day] = String(md).split("-").map(Number)
  const when = `${month} 月 ${day} 日`
  const tail = days === 0 ? "就是今天呢" : `还有 ${days} 天`
  const ageText = year ? `（${year} 年生）` : ""
  return `记住啦，${when} 是你的生日${ageText}，${tail}~`
}

/** 删除回执 */
export const removedText = () => "已经把你的生日删掉了。想重新登记就发 #生日 3-14~"

/** 没登记过却要删 */
export const NOT_REGISTERED_TEXT = "你还没登记过生日~"

/** 建群日回执 */
export const foundingText = iso => `记下啦，本群建群日是 ${iso}。到那天会发建群周年贺卡~`

/**
 * `#生日` 列表（§9.2）
 *
 * 格式照设计文档：
 *   12-14  样本甲  生日（还有 8 天）
 *
 * @param rows `upcomingDays()` 的结果
 * @param names qq → 昵称
 */
export function listText(rows, { names = {}, emptyTip, groupName = "" } = {}) {
  if (!rows.length) return emptyTip ?? "本群还没有登记生日，发 #生日 3-14 试试~"

  const lines = [`${groupName ? `【${groupName}】` : ""}本群最近的日子：`]
  for (const row of rows) {
    const name = row.qq ? names[row.qq] ?? `QQ ${String(row.qq).slice(-4)}` : "本群"
    lines.push(`${row.md}  ${name}  ${dayLabel(row)}（${daysText(row.days)}）`)
  }
  lines.push(LIST_TIP)
  return lines.join("\n")
}

/**
 * 贺卡的文本回退（§9.3）
 *
 * 图挂了也得把「今天是谁什么日子」说清楚，所以信息量与卡面一致：
 * 标题 / 称呼 / 副行 / 一起玩过 / 祝语。
 */
export function cardText(card) {
  if (card.merged) {
    const lines = [`【${card.groupName}】今天有 ${card.people.length} 个日子：`]
    for (const p of card.people) lines.push(`· ${p.nickname}  ${p.dayText}`)
    if (card.blessing) lines.push("", card.blessing)
    return lines.join("\n")
  }

  const lines = [`【${card.groupName}】${card.title}`, card.nickname]
  if (card.ageText) lines.push(card.ageText)
  if (card.secondary) lines.push(card.secondary)
  if (card.togetherText) lines.push(card.togetherText)
  if (card.blessing) lines.push("", card.blessing)
  return lines.join("\n")
}

/** 群周年卡（§7.6 最后一行：群名 + 建群年数 + 当前成员数） */
export function foundingCardText({ groupName, years, memberCount }) {
  const lines = [`【${groupName}】建群 ${years} 周年快乐~`]
  if (memberCount > 0) lines.push(`这个群现在有 ${memberCount} 位成员，一路同行到现在。`)
  return lines.join("\n")
}

/** 贺卡上「今天是你 N 岁生日」 */
export const ageTextOf = age => (age > 0 ? `今天是你 ${age} 岁生日` : "今天是你的生日")

/** 「一起玩过 N 次 · 入群第 N 天」 */
export function togetherText({ plays, joinDays }) {
  const parts = []
  if (plays > 0) parts.push(`一起玩过 ${plays} 次`)
  if (joinDays > 0) parts.push(`入群第 ${joinDays} 天`)
  return parts.join(" · ")
}
