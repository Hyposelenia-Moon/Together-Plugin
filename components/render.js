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
import { DEFAULT_ELEM, LIMITS, PLUGIN, botRoot, pluginRoot, TPL_SCALE, miaoResDir } from "./constants.js"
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
  birthday: "birthday/card",
  report: "report/weekly",
  /** 路线菜单：五条入口 + 词条分类（0.5.1 起，`#锄地指令` 用它） */
  route: "route/menu",
}

/** 模板文件是否存在（测试与降级判断用，不触发渲染） */
export const tplFile = tpl => path.join(pluginRoot, "resources", `${tpl}.html`)
export const hasTpl = tpl => fs.existsSync(tplFile(tpl))

/** `"coop/board"` → `"coop"`（`TPL_SCALE` 的键） */
export const tplKey = tpl => String(tpl).split("/")[0]

const toUrl = file => {
  try {
    return fs.statSync(file).isFile() ? pathToFileURL(file).href : ""
  } catch {
    return ""
  }
}

/**
 * 模板公共数据：样式表、字体、miao 资源路径、页脚
 *
 * 路径一律用 `file://` 绝对地址：框架的 `dealTpl()` 会把 `data.resPath` 覆盖成
 * `./resources/`（那是给 miao 老模板用的），所以这里**不能**用 `resPath` 这个名字。
 * 模板里引用本插件资源用 `pluginRes`，引用 miao 用 `miaoPath`。
 *
 * **UI 口径（§11.1 / §11.6）**：模板不再手抄 miao 的样式，而是 link miao 的
 * `common/common.css` 并沿用 miao 的 layout 结构（`.head-box` / `.cont` / `.cont-title`）。
 * miao 不在场时整份降级到本插件的 `base.css`，不半截。
 */
export const commonData = () => {
  const miaoDir = miaoResDir()
  const miaoCss = path.join(miaoDir, "common", "common.css")
  const miaoReady = Boolean(toUrl(miaoCss))
  const baseCss = toUrl(path.join(pluginRoot, "resources", "common", "base.css"))

  return {
    pluginRes: `${pathToFileURL(pluginRoot).href}/resources/`,
    miaoPath: `${pathToFileURL(miaoDir).href}/`,
    miaoReady,
    /** 模板唯一要 link 的样式表：miao 在就用 miao 的，不在就用本插件兜底 */
    cssHref: miaoReady ? toUrl(miaoCss) : baseCss,
    /** 字体族前缀：miao 的 @font-face 已声明好，直接用；缺失时退回系统字体 */
    fontFamily: miaoReady
      ? 'Number, "汉仪文黑-65W", YS, PingFangSC-Medium, "PingFang SC", sans-serif'
      : 'PingFangSC-Medium, "PingFang SC", "Microsoft YaHei", sans-serif',
    fontDisplay: miaoReady
      ? 'Number, "印品南征北战NZBZ体", NZBZ, "汉仪文黑-65W", YS, PingFangSC-Medium, "PingFang SC", sans-serif'
      : 'PingFangSC-Medium, "PingFang SC", "Microsoft YaHei", sans-serif',
    cardBg: toUrl(path.join(miaoDir, "common", "cont", "card-bg.png")),
    logo: toUrl(path.join(miaoDir, "common", "cont", "logo.png")),
    /** 整页元素底（§11.6.2）：联机与周报固定 hydro */
    elem: DEFAULT_ELEM,
    elemBg: toUrl(path.join(miaoDir, "common", "bg", `bg-${DEFAULT_ELEM}.webp`)),
    version: pluginVersion,
    yunzaiName,
    yunzaiVersion,
    ...fontUrls(),
  }
}

/**
 * 模板缩放：miao 的 `Cfg.scale()` 返回的是 `style=transform:scale(x)` 这一整段字符串
 *
 * 照抄它的形状很重要：模板里 `{{sys.scale}}` 直接落在标签属性位，
 * 传数字会展开成非法属性 `1.4`，缩放**静默失效**（§11.1 机制 1）。
 */
export const scaleAttr = (tpl = "coop") => {
  const pct = TPL_SCALE[tpl] ?? 1
  const scale = Math.min(2, Math.max(0.5, LIMITS.renderScale)) * pct
  return `style=transform:scale(${Number(scale.toFixed(2))})`
}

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
 * 模板最终数据：业务数据 + 公共数据 + `sys.scale`
 *
 * `sys` 整个覆盖框架默认的 `{scale:1}`，所以 `scale` 必须自己给全。
 * 其余 miao 数据（`_miao_path` / `_res_path` / `copyright` / `elemLayout`）由框架注入，
 * 我们只用自己那份 `commonData()`，两边互不依赖。
 *
 * 测试与真机走同一个函数，避免「测试里能渲染、真机上少个 sys」。
 */
export const templateData = (tpl, data = {}) => ({
  ...commonData(),
  ...data,
  sys: { ...(data?.sys ?? {}), scale: scaleAttr(tplKey(tpl)) },
})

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
    const img = await render(PLUGIN, tpl, templateData(tpl, data), { e, retType: "base64" })
    if (!img) return null
    if (img === true) return true
    return asImage(img)
  } catch (err) {
    log("error", `[Together][render] 渲染失败（${tpl}）：${String(err?.message ?? err)}`)
    return null
  }
}

/**
 * 不走 `e.runtime` 的渲染（cron 用）
 *
 * 定时任务里拿不到 `e`（框架 `startTask` 只调 `fnc()`），但 `Runtime.render`
 * 本身**不依赖 `this.e`**，所以有两条路：
 *   1. `new Runtime({})` —— 会连带触发 `initUser()`，没必要
 *   2. 直接调框架的 puppeteer —— 只要求 `process.cwd()` 是 bot 根
 *      （`renderers/puppeteer/lib/puppeteer.js` 用 `page.goto(file://${_path}${savePath})`）
 *
 * 这里选 2：依赖面最小，且与 `e.runtime.render` 走的是同一条截图链。
 *
 * @returns {Promise<object|null>} 图片消息段；失败返回 null（调用方据此决定要不要记 `sent`）
 */
export async function renderDirect(tpl, data = {}) {
  if (!hasTpl(tpl)) {
    log("error", `[Together][render] 模板不存在：${tpl}`)
    return null
  }

  const entry = path.join(botRoot(), "lib", "puppeteer", "puppeteer.js")
  let puppeteer
  try {
    puppeteer = (await import(pathToFileURL(entry).href)).default
  } catch (err) {
    log("error", `[Together][render] 拿不到框架的 puppeteer：${String(err?.message ?? err)}`)
    return null
  }
  if (typeof puppeteer?.screenshot !== "function") {
    log("error", "[Together][render] 框架 puppeteer 没有 screenshot 方法")
    return null
  }

  try {
    const full = templateData(tpl, {
      ...data,
      /** 框架的 `dealTpl()` 靠这个找模板文件，相对 bot 根 */
      tplFile: `./plugins/${PLUGIN}/resources/${tpl}.html`,
      saveId: data.saveId ?? `${tplKey(tpl)}-${Date.now()}`,
    })
    const img = await puppeteer.screenshot(`${PLUGIN}/${tpl}`, full)
    return img || null
  } catch (err) {
    log("error", `[Together][render] 直接渲染失败（${tpl}）：${String(err?.message ?? err)}`)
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
