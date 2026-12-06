/**
 * 帮助图的文案数据
 *
 * 命令清单**不在这里手写**：`components/constants.js` 的 COMMANDS 是唯一来源，
 * 这里只做「按模块分组 + 补一句用法说明」的排版，所以新增命令不用改两个地方。
 */
import { COMMANDS, PLUGIN_TITLE } from "../../components/constants.js"

/** 帮助图分五组：四个业务模块 + 帮助与运维 */
const GROUPS = [
  { module: "coop", title: "联机" },
  { module: "route", title: "路线查询" },
  { module: "birthday", title: "生日与周年" },
  { module: "report", title: "群周报" },
  { module: "meta", title: "帮助与运维" },
]

/**
 * 命令归到哪个模块
 *
 * 直接读 `COMMANDS` 里的 `module` 字段：早先按 key 前缀猜，路线命令（`route*`）
 * 猜不出来，会被最后那行兜底算进「群周报」，截图上看是分组错位。
 * 显式字段还顺带让 `test/render-template.test.mjs` 能逐条钉住归属。
 */
const moduleOf = cmd => cmd.module

/**
 * 帮助页数据
 *
 * 只有一页：命令清单是全量（只列 ready 的），所以不需要按模块分页。
 *
 * 每格**只放命令名**：0.5.0 起不再输出描述与权限，
 * 一是命令多了以后三行一格太占版面，二是描述本来就该写在文档里。
 *
 * `help: false` 的命令（如 `#路线 <词条>`）不进帮助页：它们是发出去给二级内容的入口，
 * 占着总表只会把真正要人记的命令挤下去。
 */
export function helpData() {
  /** 每行几列：照 miao 帮助页的三列（`resources/help/index.css` 的 `.help-table .td`） */
  const colCount = 3

  const helpGroups = GROUPS.map(g => {
    const list = COMMANDS.filter(c => c.ready && c.help !== false && moduleOf(c) === g.module).map(c => ({ title: c.cmd }))
    /**
     * 摊平成「行 → 列」交给模板
     *
     * 不用模板里现算：art-template 4.x 的 `{{set}}` 做不了二维切分，
     * 而 `<% %>` 原始语句在编译期就跑、拿不到 `each` 的作用域变量。
     * 在 JS 里切好，模板只做 `{{each rows}}` 两层循环。
     */
    const rows = []
    for (let i = 0; i < list.length; i += colCount) {
      const cells = list.slice(i, i + colCount)
      /** 补齐空列，否则最后一行的单元格宽度会被内容撑开，表格右边缘不齐 */
      while (cells.length < colCount) cells.push(null)
      rows.push({ cells })
    }
    return { group: g.title, list, rows }
  }).filter(g => g.list.length)

  return {
    title: PLUGIN_TITLE,
    colCount,
    helpGroups,
  }
}

/** 帮助图的纯文本回退（图挂了也得能看到命令） */
export function helpText() {
  const data = helpData()
  const lines = [data.title]
  for (const g of data.helpGroups) {
    lines.push("", `【${g.group}】`)
    for (const item of g.list) lines.push(`· ${item.title}`)
  }
  return lines.join("\n")
}
