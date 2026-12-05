/**
 * 帮助图的文案数据
 *
 * 命令清单**不在这里手写**：`components/constants.js` 的 COMMANDS 是唯一来源，
 * 这里只做「按模块分组 + 补一句用法说明」的排版，所以新增命令不用改两个地方。
 */
import { COMMANDS, PLUGIN_TITLE } from "../../components/constants.js"

/** 帮助图分四组：三个业务模块 + 帮助与运维 */
const GROUPS = [
  { module: "coop", title: "联机" },
  { module: "birthday", title: "生日与周年" },
  { module: "report", title: "群周报" },
  { module: "meta", title: "帮助与运维" },
]

/**
 * 命令归到哪个模块
 *
 * `app` 说的是「挂在哪个文件上」（帮助与开关是跨模块的 app），
 * 分组要看命令本身属于哪个模块，所以按 key 前缀判。
 */
const moduleOf = cmd => {
  if (cmd.key.startsWith("coop")) return "coop"
  if (cmd.key.startsWith("birthday") || cmd.key === "founding") return "birthday"
  /** 帮助与更新都是「命令之外」的命令，合成一组放最后 */
  if (cmd.key === "helpSelf" || cmd.key.startsWith("update")) return "meta"
  return "report"
}

/**
 * 帮助页数据
 *
 * 只有一页：命令清单是全量（只列 ready 的），所以不需要按模块分页。
 */
export function helpData() {
  /** 每行几列：照 miao 帮助页的三列（`resources/help/index.css` 的 `.help-table .td`） */
  const colCount = 3

  const helpGroups = GROUPS.map(g => {
    const list = COMMANDS.filter(c => c.ready && moduleOf(c) === g.module).map(c => ({
      title: c.cmd,
      desc: c.desc,
      who: c.who,
    }))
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

  const pending = COMMANDS.filter(c => !c.ready).length

  return {
    title: PLUGIN_TITLE,
    colCount,
    helpGroups,
    note: [
      pending ? `还有 ${pending} 条命令在后续版本开放。` : "",
      "所有命令都以 # 开头；不带参数的列表命令会出图，其余回文本。",
    ]
      .filter(Boolean)
      .join(""),
  }
}

/** 帮助图的纯文本回退（图挂了也得能看到命令） */
export function helpText() {
  const data = helpData()
  const lines = [data.title]
  for (const g of data.helpGroups) {
    lines.push("", `【${g.group}】`)
    for (const item of g.list) lines.push(`· ${item.title}${item.desc ? ` — ${item.desc}` : ""}`)
  }
  if (data.note) lines.push("", data.note)
  return lines.join("\n")
}
