/**
 * 渲染底座：模板 → 图片消息段
 *
 * 走框架的 `runtime.render(plugin, tpl, data, cfg)`（TRSS 的入口，`lib/plugins/runtime.js`），
 * 它负责算 `pluResPath` / `tplFile` / `saveId` 并调 puppeteer。
 *
 * 两条铁律（设计文档 D7 / §11.4）：
 *   1. 只有真拿到图片才回图，拿不到一律回退同源文本，绝不「静默无响应」
 *   2. 渲染失败**不重试**——重试会让群里出现两张图
 */
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { PLUGIN, LIMITS, pluginRoot, miaoResDir } from "./constants.js"
import { fontUrls } from "./font.js"
import { log } from "./logger.js"
import { pluginVersion, yunzaiName, yunzaiVersion } from "./version.js"

/**
 * 模板名（相对 resources/），与 resources/<dir>/<file>.html 一一对应
 *
 * 只列**本版本真的有模板**的：0.2.0 有帮助图与联机列表图，
 * 0.3.0 / 0.4.0 会依次补上 `birthday/card`、`report/weekly`。
 * `test/render-template.test.mjs` 会逐个编译这里列出的模板，加一条就得有一份能编译的 html。
 */
export const TPL = {
  help: "help/help",
  coop: "coop/board",
}

/** 模板文件是否存在（测试与降级判断用，不触发渲染） */
export const tplFile = tpl => path.join(pluginRoot, "resources", `${tpl}.html`)
export const hasTpl = tpl => fs.existsSync(tplFile(tpl))

const toUrl = file => {
  try {
    return fs.statSync(file).isFile() ? pathToFileURL(file).href : ""
  } catch {
    return ""
  }
}

/**
 * 模板公共数据：字体、miao 资源路径、页脚
 *
 * 路径一律用 `file://` 绝对地址：框架的 `dealTpl()` 会把 `data.resPath` 覆盖成
 * `./resources/`（那是给 miao 老模板用的），所以这里**不能**用 `resPath` 这个名字。
 * 模板里引用本插件资源用 `pluginRes`，引用 miao 用 `miaoPath`。
 */
export const commonData = () => ({
  pluginRes: `${pathToFileURL(pluginRoot).href}/resources/`,
  miaoPath: `${pathToFileURL(miaoResDir()).href}/`,
  miaoReady: Boolean(toUrl(path.join(miaoResDir(), "common", "cont", "card-bg.png"))),
  cardBg: toUrl(path.join(miaoResDir(), "common", "cont", "card-bg.png")),
  logo: toUrl(path.join(miaoResDir(), "common", "cont", "logo.png")),
  renderScale: LIMITS.renderScale,
  version: pluginVersion,
  yunzaiName,
  yunzaiVersion,
  ...fontUrls(),
})

/**
 * 把渲染结果统一成「能直接 reply 的东西」
 *
 * 框架在不同入口下可能给：图片段对象、Buffer、base64 串、或 `true`（已自己发出）。
 */
const asImage = img => {
  if (!img) return null
  if (typeof img === "object" && !Buffer.isBuffer(img)) return img
  const make = globalThis.segment?.image
  if (typeof make !== "function") return null
  if (Buffer.isBuffer(img)) return make(img)
  const s = String(img).trim()
  if (/^(base64:\/\/|data:image\/)/.test(s)) return make(s)
  if (s.length > 256 && !/[/\\]/.test(s)) return make(`base64://${s}`)
  return make(s)
}

/**
 * 调框架渲染
 *
 * `e.runtime.render` 是 TRSS 的正常入口；没有 runtime（老版本 / 桩）时退回 `ctx.renderImg`。
 * `retType: "base64"` 让框架**不要自己发**，由调用方把图和文案合成一条消息。
 */
export async function renderImage(ctx, e, tpl, data = {}) {
  if (!hasTpl(tpl)) {
    log("error", `[Together][render] 模板不存在：${tpl}`)
    return null
  }
  const render = e?.runtime?.render?.bind(e.runtime) ?? ctx?.renderImg?.bind(ctx)
  if (typeof render !== "function") {
    log("error", `[Together][render] 拿不到渲染入口（${tpl}）`)
    return null
  }
  try {
    const payload = { ...data, ...commonData(), sys: { ...(data?.sys ?? {}), scale: LIMITS.renderScale } }
    const img = await render(PLUGIN, tpl, payload, { e, scale: LIMITS.renderScale, retType: "base64" })
    if (!img) return null
    if (img === true) return true
    return asImage(img)
  } catch (err) {
    log("error", `[Together][render] 渲染失败（${tpl}）：${String(err?.message ?? err)}`)
    return null
  }
}

/** 发送失败在 TRSS 里是返回 `{error:[...]}` 而不是抛错，得自己认 */
const sendFailed = res =>
  Boolean(res && typeof res === "object" && !Array.isArray(res) && res.error)

async function send(ctx, msg, via) {
  const res = await (via ? via(msg) : ctx.reply(msg))
  if (sendFailed(res)) throw new Error(String(res.error?.[0]?.message ?? res.error))
  return res
}

/**
 * 出图或回退文本
 *
 * @param ctx 插件实例（`this`）
 * @param e 事件
 * @param tpl 模板名
 * @param makeData 返回模板数据的函数（渲染前才调，省得白算）
 * @param text 同源文本回退（**必填**：图挂了也得把信息发出去）
 * @returns {boolean} 是否发的是图（调用方据此决定 reply 后 return true/false）
 */
export async function renderOrFallback(ctx, e, tpl, makeData, text, { via = null } = {}) {
  let img = null
  try {
    img = await renderImage(ctx, e, tpl, makeData?.() ?? {})
  } catch (err) {
    log("error", `[Together][render] 出图失败（${tpl}），改用文本：${String(err?.message ?? err)}`)
  }
  if (img && img !== true) {
    try {
      await send(ctx, [img], via)
      return true
    } catch (err) {
      log("error", `[Together][render] 图片发送失败（${tpl}），改用文本：${String(err?.message ?? err)}`)
    }
  }
  if (img === true) return true
  try {
    await send(ctx, text, via)
  } catch (err) {
    log("error", `[Together][render] 文本兜底也发不出去（${tpl}）：${String(err?.message ?? err)}`)
  }
  return false
}
