/** 字体：只引用 miao 的字体文件，不复制（缺 miao 时给空串，模板退回系统字体） */
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { miaoResDir } from "./constants.js"

export const FONT_DIR = path.join(miaoResDir(), "common", "font")

/** 三族字体：正文 / 数字 / 标题（对应 miao 的 @font-face 声明） */
export const FONTS = {
  body: "HYWH-65W.woff",
  number: "tttgbnumber.woff",
  display: "NZBZ.woff",
}

const toUrl = file => {
  try {
    return fs.statSync(file).isFile() ? pathToFileURL(file).href : ""
  } catch {
    return ""
  }
}

/** 单个字体路径（不存在给空串，模板据此不写 @font-face） */
export const fontUrl = key => toUrl(path.join(FONT_DIR, FONTS[key] ?? ""))

/** 模板一次拿齐三个字体变量 */
export const fontUrls = () => ({
  fontBody: fontUrl("body"),
  fontNumber: fontUrl("number"),
  fontDisplay: fontUrl("display"),
})

/**
 * `@font-face` 声明串（miao 不在场时为空串）
 *
 * miao 在场时**不必**自己声明：模板 link 的是 miao 的 `common.css`，里面三族都声明好了。
 * 这个函数只服务于「miao 的 common.css 在、字体文件也在，但想让页面用我们自己的字体族名」的场景，
 * 以及本插件的 base.css 兜底。默认返回空串。
 */
export const fontFaceCss = () => {
  const urls = fontUrls()
  const rules = [
    ["Together-Number", urls.fontNumber],
    ["Together-Display", urls.fontDisplay],
    ["Together-Body", urls.fontBody],
  ]
  return rules
    .filter(([, url]) => url)
    .map(([family, url]) => `@font-face{font-family:"${family}";src:url("${url}") format("woff");font-display:swap;}`)
    .join("\n")
}

/** miao 是否可用：任何一张底图能读到就算在 */
export const miaoAvailable = () => Boolean(toUrl(path.join(miaoResDir(), "common", "cont", "card-bg.png")))
