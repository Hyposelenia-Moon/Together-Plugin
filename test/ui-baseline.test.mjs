/**
 * UI 基线：盯住 miao 的 `common.css` 有没有变
 *
 * 我们的模板**不再手抄** miao 的样式（§11.6.1），而是直接 link 它的 `common.css`。
 * 好处是版式永远跟着 miao 走，坏处是 miao 哪天改版我们**没有任何信号**——
 * 页面可能当场就塌，也可能悄悄变丑，两种情况都不会让别的套件变红。
 *
 * 这个套件就是把「我们依赖的那几个值」写成断言：miao 一动，这里先红。
 * 红了不代表 miao 改错了，而是提示我们去看一眼、必要时调整模板。
 *
 * miao 不在场时整套跳过（软依赖，与 §11.5 的口径一致）。
 */
import "./env.mjs"
import fs from "node:fs"
import path from "node:path"
import { commonData, TPL } from "../components/render.js"
import { miaoResDir } from "../components/constants.js"
import { createChecker, must, readText, skip } from "./_helper.mjs"

const { check, finish } = createChecker("UI 基线")

const MIAO_CSS = path.join(miaoResDir(), "common", "common.css")
const miaoOk = fs.existsSync(MIAO_CSS)

if (!miaoOk) {
  skip("miao-plugin 不在场，UI 基线无从比对")
} else {
  const css = fs.readFileSync(MIAO_CSS, "utf8")

  /** 断言某段规则里含某个值（规则按选择器前缀定位，取到下一个 `}` 为止） */
  const ruleOf = selector => {
    const at = css.indexOf(`${selector} {`)
    must(at >= 0, `miao 的 common.css 里找不到规则 ${selector}`)
    const end = css.indexOf("}", at)
    return css.slice(at, end)
  }

  check("miao 的版心仍是 600px（我们的模板按这个宽度排版）", () => {
    must(/\.container\s*\{[^}]*width:\s*600px/.test(css), "miao 的 .container 不再是 600px")
    must(/body\s*\{[^}]*width:\s*600px/.test(css), "miao 的 body 不再是 600px")
  })

  check("miao 的 .head-box .title 仍是 36px 描边大标题", () => {
    const rule = ruleOf(".head-box .title")
    must(rule.includes("36px"), "miao 的 .head-box .title 字号变了")
    must(rule.includes("text-shadow"), "miao 的 .head-box .title 描边没了")
  })

  check("miao 的 .cont 仍是 10px 圆角 + card-bg 平铺", () => {
    const rule = ruleOf(".cont")
    must(rule.includes("border-radius: 10px"), "miao 的 .cont 圆角变了")
    must(rule.includes("card-bg.png"), "miao 的 .cont 不再用 card-bg.png")
    must(rule.includes("repeat-x"), "miao 的 .cont 底图平铺方式变了")
  })

  check("miao 的 .cont-title / .cont-body 底色与金色标题没变", () => {
    must(ruleOf(".cont-title").includes("rgba(0, 0, 0, 0.4)"), "miao 的 .cont-title 底色变了")
    must(ruleOf(".cont-title").includes("#d3bc8e"), "miao 的 .cont-title 不再是金色")
    must(ruleOf(".cont-body").includes("rgba(0, 0, 0, 0.5)"), "miao 的 .cont-body 底色变了")
  })

  check("miao 的斑马行与白分隔线还在（成员行靠它出层次）", () => {
    must(css.includes("rgba(50, 50, 50, 0.4)"), "miao 的奇数行底色变了")
    must(css.includes("rgba(0, 0, 0, 0.4)"), "miao 的偶数行底色变了")
    must(/\.cont-table \.tr > div[^{]*\{[^}]*box-shadow/.test(css), "miao 的表格分隔线没了")
  })

  check("miao 的 .copyright 仍是 14px 居中带阴影", () => {
    const rule = ruleOf(".copyright")
    must(rule.includes("14px"), "miao 的 .copyright 字号变了")
    must(rule.includes("text-shadow"), "miao 的 .copyright 阴影没了")
  })

  check("miao 仍声明 Number / NZBZ / YS 三族字体", () => {
    for (const family of ["Number", "NZBZ", "YS"]) {
      must(new RegExp(`font-family:\\s*["']?${family}["']?\\s*;`).test(css) || css.includes(`font-family: "${family}"`), `miao 的 @font-face 少了 ${family}`)
    }
    must(css.includes("tttgbnumber.woff"), "miao 的数字字体文件变了")
    must(css.includes("HYWH-65W.woff"), "miao 的正文字体文件变了")
    must(css.includes("NZBZ.woff"), "miao 的标题字体文件变了")
  })

  check("miao 仍提供 hydro 元素底图（我们固定用它，§11.6.2）", () => {
    must(css.includes("bg-hydro.webp"), "miao 的 hydro 底图规则没了")
    must(/\.elem-hydro \.elem-bg/.test(css), "miao 的 .elem-hydro .elem-bg 选择器变了")
  })

  check("我们的模板依赖的 miao 资源都还在磁盘上", () => {
    const common = commonData()
    must(common.miaoReady, "miaoReady 应为真")
    /** 主题页只用 miao 的三样东西：字体（@font-face）、元素底图、头像与立绘 */
    for (const [name, url] of [
      ["bg-hydro.webp", common.elemBg],
      ["HYWH-65W.woff", common.fontBody],
      ["tttgbnumber.woff", common.fontNumber],
    ]) {
      must(typeof url === "string" && url.startsWith("file://"), `${name} 没有解析成 file:// 地址`)
      must(fs.existsSync(new URL(url)), `${name} 在磁盘上不存在：${url}`)
    }
    for (const [name, url] of [
      ["theme/base.css", common.themeBaseCss],
      ["theme/components.css", common.themeComponentsCss],
    ]) {
      must(typeof url === "string" && url.startsWith("file://"), `${name} 没有解析成 file:// 地址`)
      must(fs.existsSync(new URL(url)), `${name} 在磁盘上不存在：${url}`)
    }
  })

  check("模板里没有硬编码的色值（视觉一律交给 :root 令牌）", () => {
    /** 主题页的颜色只允许来自 `--*` 令牌；`{{@themeFontFace}}` / `{{@themeArt}}` 注入的串不算模板自己的 */
    for (const tpl of Object.values(TPL)) {
      const html = readText(`resources/${tpl}.html`)
      const style = html.slice(html.indexOf("<style>"), html.indexOf("</style>"))
      const found = style.match(/#[0-9a-fA-F]{3,6}\b/g) ?? []
      must(found.length === 0, `${tpl} 里出现了硬编码色值：${found.join("、")}（应改用 var(--*)）`)
    }
  })
}

await finish()
