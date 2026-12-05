/**
 * 渲染模板：模板文件、模板语法、视觉基线
 *
 * 不跑 puppeteer（套件里没有浏览器，也不该为了测模板去起一个）：
 * 用框架同一套 art-template 把模板**编译并渲染一遍**，再把渲染出的 HTML 当文本断言。
 * 这样能抓到「模板写错 / 变量名对不上 / 注释语法用了 4.x 不认的写法」，
 * 抓不到的是真实排版 —— 那属于真机验收。
 */
import "./env.mjs"
import fs from "node:fs"
import path from "node:path"
import template from "art-template"
import { TPL, commonData, hasTpl, tplFile } from "../components/render.js"
import { helpData, helpText } from "../resources/help/help-cfg.js"
import { createChecker, must, pluginRoot, readText } from "./_helper.mjs"

const { check, finish } = createChecker("渲染模板")

/** 模板 → 数据（新增模板时这里也要加一行，否则下面的遍历会漏掉它） */
const DATA = {
  "help/help": () => helpData("coop"),
}

check("TPL 里列出的模板文件都存在", () => {
  const missing = Object.values(TPL).filter(tpl => !hasTpl(tpl))
  must(missing.length === 0, `缺模板文件：${missing.join("、")}`)
})

check("每个模板都有对应的数据构造（不然渲染出来是空的）", () => {
  const missing = Object.values(TPL).filter(tpl => typeof DATA[tpl] !== "function")
  must(missing.length === 0, `缺数据构造：${missing.join("、")}`)
})

check("模板里没有 art-template 4.x 不认的注释语法 {{* … *}}", () => {
  const bad = Object.values(TPL).filter(tpl => readText(`resources/${tpl}.html`).includes("{{*"))
  must(bad.length === 0, `这些模板用了不支持的注释语法：${bad.join("、")}`)
})

check("模板都保留了 scale 缩放（miao 的版心靠它撑开）", () => {
  for (const tpl of Object.values(TPL)) {
    const html = readText(`resources/${tpl}.html`)
    must(/scale\(\{\{renderScale\}\}\)/.test(html), `${tpl} 缺少 transform: scale({{renderScale}})`)
  }
})

check("模板能编译并渲染出 HTML", () => {
  for (const tpl of Object.values(TPL)) {
    const file = tplFile(tpl)
    const html = template.render(fs.readFileSync(file, "utf8"), { ...DATA[tpl](), ...commonData() })
    must(html.length > 500, `${tpl} 渲染结果过短（${html.length} 字节），八成没插值成功`)
    must(!/\{\{[^}]*\}\}/.test(html), `${tpl} 渲染后仍有未替换的 {{…}} 占位符`)
    must(html.includes("<!DOCTYPE html>"), `${tpl} 渲染结果不像完整 HTML`)
  }
})

check("帮助图渲染结果里有每条 ready 命令与页脚", () => {
  const tpl = TPL.help
  const html = template.render(fs.readFileSync(tplFile(tpl), "utf8"), { ...helpData("coop"), ...commonData() })
  const data = helpData("coop")
  const all = data.helpGroups.flatMap(g => g.list)
  must(all.length > 0, "帮助数据里一条命令都没有")
  for (const item of all) must(html.includes(item.title), `帮助图里没有命令 ${item.title}`)
  must(html.includes("Created By"), "帮助图缺少页脚")
  must(html.includes("Together-Plugin"), "页脚里应出现插件名")
})

check("帮助图只列本版本已实现的命令（不许宣传还没做的）", () => {
  const data = helpData("coop")
  const titles = data.helpGroups.flatMap(g => g.list).map(i => i.title)
  const pending = ["#组队结束 <编号>", "#组队解散 <编号>", "#组队 [目标] [时间]", "#上车 [编号]", "#下车 [编号]", "#生日 [日期 | 删除]", "#建群日 <YYYY-MM-DD>", "#周报"]
  const leaked = pending.filter(t => titles.includes(t))
  must(leaked.length === 0, `帮助图里混进了未实现的命令：${leaked.join("、")}`)
})

check("帮助文本回退包含同样的命令（图挂了也得看得到）", () => {
  const text = helpText("coop")
  const data = helpData("coop")
  for (const item of data.helpGroups.flatMap(g => g.list)) must(text.includes(item.title), `文本回退里没有 ${item.title}`)
  must(text.split("\n").length > 5, "文本回退太短")
})

check("生日页与联机页的页头文案不同（否则两页长得一模一样）", () => {
  const coop = helpData("coop")
  const birthday = helpData("birthday")
  must(coop.subTitle !== birthday.subTitle, "两页的副标题应不同")
})

check("公共样式含设计文档 §11.1 的关键色值与版心", () => {
  const css = readText("resources/common/style.css")
  const expect = [
    ["金色", "#d3bc8e"],
    ["达标绿", "#90e800"],
    ["警示红", "#e85656"],
    ["卡片圆角", "10px"],
    ["标题条底色", "rgba(0, 0, 0, 0.4)"],
    ["正文条底色", "rgba(0, 0, 0, 0.5)"],
    ["斑马行奇", "rgba(50, 50, 50, 0.4)"],
    ["斑马行偶", "rgba(0, 0, 0, 0.4)"],
    ["版心", "600px"],
  ]
  for (const [name, value] of expect) must(css.includes(value), `style.css 缺少${name}（${value}）`)
  must(!/\{\{/.test(css), "style.css 不该有模板占位符（框架不会渲染 .css）")
})

check("样式表能被模板正确引用（用 file:// 绝对地址，不用相对路径）", () => {
  const common = commonData()
  must(common.pluginRes.startsWith("file://"), `pluginRes 应为 file:// 地址，实际 ${common.pluginRes}`)
  must(!common.resPath, "不该导出 resPath：框架的 dealTpl() 会把它覆盖成 ./resources/")
  const html = readText("resources/help/help.html")
  must(html.includes("{{pluginRes}}common/style.css"), "模板应通过 {{pluginRes}} 引用样式表")
})

check("miao 资源路径指向 bot 的 miao-plugin（软依赖，缺了也只是空串）", () => {
  const common = commonData()
  must(typeof common.miaoPath === "string" && common.miaoPath.endsWith("/"), "miaoPath 应以 / 结尾")
  must(common.miaoPath.includes("miao-plugin"), `miaoPath 应指向 miao-plugin，实际 ${common.miaoPath}`)
  must(typeof common.miaoReady === "boolean", "miaoReady 应是布尔值")
  must(typeof common.cardBg === "string", "cardBg 应是字符串（可能为空串）")
})

check("插件自身资源目录存在且被算进 pluginRes", () => {
  const common = commonData()
  must(common.pluginRes.includes("resources/"), "pluginRes 应指向 resources/")
  must(fs.existsSync(path.join(pluginRoot, "resources", "common", "style.css")), "resources/common/style.css 不存在")
})

await finish()
