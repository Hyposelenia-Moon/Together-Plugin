/**
 * 周报的文本出口
 *
 * 与 `modules/coop/text.js` 同源：**回退**用 —— 图渲染不出来时，
 * 把同一份 view model 摊成文本（§13 降级矩阵的「同源文本回退」）。
 */
import { NO_DATA_TIP, QUIET_TIP } from "./constants.js"

/** 数据不足 / 没数据：直接一句 */
export const quietText = () => QUIET_TIP
export const noDataText = () => NO_DATA_TIP

/**
 * 周报图的文本回退
 *
 * @param data `view.weeklyData()` 的结果
 */
export function weeklyText(data) {
  if (!data) return NO_DATA_TIP

  const head = `${data.title} · ${data.groupName}${data.partial ? "（本周至今）" : ""}`
  const lines = [head, `${data.rangeText} · 第 ${data.weekNo} 周`, ""]

  lines.push(data.stats.map(s => `${s.value} ${s.label}`).join(" · "))
  const line2 = [data.deltaText, data.peakText].filter(Boolean).join(" · ")
  if (line2) lines.push(line2)

  if (data.ranking?.length) {
    lines.push("", "【活跃榜】")
    for (const row of data.ranking) lines.push(`${row.rank}. ${row.nickname} ${row.msgs} 条 · ${row.chars} 字`)
  }

  const top = data.hours?.filter(h => h.count > 0).sort((a, b) => b.count - a.count)[0]
  if (top) lines.push("", `最活跃的时段：${top.label} 点（${top.count} 条）`)
  if (data.lateText) lines.push(data.lateText)

  if (data.highlights?.length) {
    lines.push("", "【高能片段】")
    for (const item of data.highlights) lines.push(`「${item.text}」—— ${item.nickname} · 被回复 ${item.replies} 次`)
  }

  if (data.days?.length) {
    lines.push("", "【本周日子】")
    for (const item of data.days) lines.push(`${item.name} ${item.label}`)
  }

  lines.push("", data.tip)
  return lines.join("\n")
}
