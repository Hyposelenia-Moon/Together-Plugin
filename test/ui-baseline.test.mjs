import "./env.mjs"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { commonData, TPL } from "../components/render.js"
import { botRoot, miaoResDir } from "../components/constants.js"
import { createChecker, must, readText } from "./_helper.mjs"

const { check, finish } = createChecker("UI 基线")

check("模板的全部 style 标签均使用主题色变量", () => {
  for (const tpl of Object.values(TPL)) {
    const html = readText(`resources/${tpl}.html`)
    for (const [, css] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      const colors = css.match(/#[\da-f]{3,8}\b|\b(?:rgba?|hsla?)\(/gi) ?? []
      must(!colors.length, `${tpl} 出现硬编码色值：${colors.join("、")}`)
    }
  }
})

check("miao 提供两份字体和 hydro 底图", () => {
  const data = commonData()
  for (const key of ["elemBg", "fontBody", "fontNumber"]) {
    must(data[key] && fs.statSync(new URL(data[key])).isFile(), `miao 缺少 ${key}`)
  }
  must(data.miaoReady, "缺少 miao 资源")
}, !fs.existsSync(path.dirname(miaoResDir())) && "未安装 miao-plugin")

// 两边的字体、背景注入与专用组件有差异，分别锁定审阅过的版本。只统一检出时的换行符。
const hashes = {
  "base.css": [
    "e35f2479dc186d70734a94abd7b922b0b5f25379939196f2980e31e5066b17d4",
    "dba220458933e98cec45d2e3b2004e3c1bb0a12223e2a688dc481a4829f69d11",
  ],
  "components.css": [
    "9c5e8cc28aa2992291391df5ea1be346d477d401ab0593803e3b6a0a26ec7916",
    "967e4c2ed51a9350cc95e39816ea11da83949648aa5ff9739a99c4c0e8b8b09f",
  ],
}
const digest = css => createHash("sha256").update(css.replace(/\r\n/g, "\n")).digest("hex")
const meta = path.join(botRoot(), "plugins", "Meta-Plugin")
for (const [name, [local, upstream]] of Object.entries(hashes)) {
  check(`本地主题 ${name} 未发生未审阅改动`, () => {
    must(digest(readText(`resources/common/theme/${name}`)) === local, `请与 Meta 核对 ${name}`)
  })
  check(`Meta 主题 ${name} 与已核对版本一致`, () => {
    const css = fs.readFileSync(path.join(meta, "resources", "common", name), "utf8")
    must(digest(css) === upstream, `Meta 的 ${name} 已变化，核对与本地差异后更新基线`)
  }, !fs.existsSync(meta) && "未安装 Meta-Plugin")
}

await finish()
