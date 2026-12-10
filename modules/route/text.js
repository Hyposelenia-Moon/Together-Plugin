/**
 * 路线模块的文本出口
 *
 * 分三类（与联机/生日同构）：
 *   - **回执**：查到了、查不到、命中太多
 *   - **回退**：图片发不出去时，把同一条词条摊成文本
 *   - **总览**：五条总览命令的文本版（图挂了也能看）
 *
 * 只拼字符串，不做 IO、不看配置，方便直接断言。
 */
import { BOARDS, CATEGORIES, DOCS, ENTRIES, LIMITS, entriesByRefresh, entriesOf, REFRESH } from "./catalog.js"
import { CATALOG_CMD, MENU_CMD, MENU_TIP, MISSING_IMAGE_TEXT, QUERY_TIP } from "./constants.js"
import { categoryTitleOf } from "./query.js"

/** 查询到词条时的正文（图片之外的补充信息） */
export function entryText(entry) {
  const lines = [`【${categoryTitleOf(entry.category)}】${entry.title}`]
  if (entry.note) lines.push(entry.note)
  if (entry.aliases?.length) lines.push(`也叫：${entry.aliases.join(" / ")}`)
  return lines.join("\n")
}

/** 图片缺失/发送失败时的完整回退（比 `entryText` 多一句说明） */
export function entryFallbackText(entry) {
  return `${entryText(entry)}\n${MISSING_IMAGE_TEXT}`
}

/** 多命中：列候选让人挑 */
export function ambiguousText(result) {
  const lines = [`「${result.query}」可匹配 ${result.total} 个词条，请补充更具体的名称。`]
  for (const entry of result.matches) lines.push(`· ${entry.title}（${categoryTitleOf(entry.category)}）`)
  if (result.total > result.matches.length) lines.push(`……另有 ${result.total - result.matches.length} 个未列出`)
  lines.push("", `亦可发送 ${CATALOG_CMD} 查看完整词条表。`)
  return lines.join("\n")
}

/** 完全没命中 */
export function notFoundText(query) {
  return [
    `未找到「${query}」对应的词条。`,
    `可发送 ${CATALOG_CMD} 或 #单人采集指令 查看可查询的内容。`,
  ].join("\n")
}

/** 空查询（只发了 `#路线`） */
export function emptyQueryText() {
  return ["请指定要查询的路线。", "示例：#路线 丘丘人、#路线 霓裳花、#路线 -6", `全部入口与分类请发送 ${MENU_CMD}。`].join("\n")
}

/** `#锄地指令` 的文本版：五条入口 + 九个分类（菜单图挂了就发它） */
export function menuText() {
  const lines = ["【锄地指令】", ""]
  lines.push("— 五条入口 —")
  for (const key of ["limits", "mining", "gather", "starter", "tips"]) {
    const board = BOARDS[key]
    lines.push(`#${board.title}　${board.desc}`)
  }
  lines.push("", "— 词条分类 —")
  for (const category of CATEGORIES) {
    lines.push(`${category.title}（${entriesOf(category.id).length}）　${category.desc}`)
  }
  lines.push("", `共 ${ENTRIES.length} 条词条`, MENU_TIP)
  return lines.join("\n")
}

/** 一条命令的文本版：标题 + 说明 + 词条清单 */
function boardText(title, desc, groups) {
  const lines = [`【${title}】${desc}`]
  for (const [groupTitle, entries] of groups) {
    if (!entries.length) continue
    lines.push("", `— ${groupTitle} —`)
    lines.push(entries.map(e => e.title).join(" / "))
  }
  return lines.join("\n")
}

/**
 * `#上限与刷新` 的文本版
 *
 * 数据来自 `catalog.js` 的 `LIMITS`（与出图同一份），`layout` 决定怎么摊平：
 * `inline` 用「 / 」连成一行，`rows` 一行一条。
 */
export function limitsText() {
  const lines = ["【上限与刷新】"]
  for (const block of LIMITS) {
    lines.push("", `— ${block.title} —`)
    if (block.layout === "inline") {
      lines.push(block.rows.map(r => `${r.name} ${r.value}`).join(" / "))
    } else {
      for (const row of block.rows) lines.push(`${row.name}：${row.value}`)
    }
  }
  return lines.join("\n")
}

/** `#锄地挖矿指令` 的文本版：怪物 / 肉类 / 矿物 三块 */
export function miningText() {
  return boardText("锄地挖矿指令", QUERY_TIP, [
    ["摩拉路线", entriesOf("mora")],
    ["普通怪物（上限 2000）", entriesOf("monster")],
    ["精英怪物（上限 400）", entriesOf("elite")],
    ["多种怪物综合路线", entriesOf("combo")],
    ["肉类", entriesOf("meat")],
    ["矿物", entriesOf("ore")],
    ["数据参考", entriesOf("data")],
  ])
}

/** `#单人采集指令` 的文本版：按刷新周期分块 */
export function gatherText() {
  const groups = REFRESH.map(r => [r.title, entriesByRefresh(r.id)])
  groups.push(["常用料理路线", entriesOf("cook")])
  return boardText("单人采集指令", QUERY_TIP, groups)
}

/** `#萌新锄地指南` 的文本版：路线名解释 + 文档链接 */
export function starterText() {
  const lines = ["【萌新锄地指南】路线名都是什么意思", ""]
  for (const entry of entriesOf("mora")) lines.push(`${entry.title}：${entry.note}`)
  lines.push("", "— 矿物路线名 —")
  /** 与 `view.js` 的 `starterGroups()` 同一口径：只列富矿 / 速矿，说明取自词条表 */
  for (const id of ["ore-rich", "ore-fast"]) {
    const entry = ENTRIES.find(e => e.id === id)
    if (entry) lines.push(`${entry.title}：${entry.note}`)
  }
  lines.push("", "详细文档：")
  for (const link of DOCS.starterDoc.links) lines.push(link.url)
  return lines.join("\n")
}

/** `#锄地技巧收录整合` 的文本版：只有链接 */
export function tipsText() {
  return ["【锄地技巧收录整合】", ...DOCS.tips.links.map(l => l.url)].join("\n")
}

