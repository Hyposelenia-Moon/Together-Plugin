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

/** miao 是否可用：任何一张底图能读到就算在 */
export const miaoAvailable = () => Boolean(toUrl(path.join(miaoResDir(), "common", "cont", "card-bg.png")))
