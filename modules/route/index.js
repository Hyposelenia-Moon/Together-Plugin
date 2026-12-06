/**
 * 路线模块的业务编排
 *
 * 这一层只做「取词条 → 找图 → 发图或回文本」：
 * 词条表在 `catalog.js`（唯一来源）、匹配规则在 `query.js`（纯函数）、
 * 文案在 `text.js`。`apps/route.js` 里每个 rule 只是转发到这里。
 *
 * **路线图是静态图片，不走 HTML 渲染**（设计文档 §16.1）：
 * 图是别人画好的整张路线图，套模板反而失真；`segment.image` 直接发原图，
 * 省掉 puppeteer，也省掉 miao 资源依赖。
 */
import fs from "node:fs"
import path from "node:path"
import { ValidationError } from "../../components/base.js"
import { pluginRoot } from "../../components/constants.js"
import { log } from "../../components/logger.js"
import { BOARDS } from "./catalog.js"
import { NEED_GROUP_TEXT } from "./constants.js"
import { search } from "./query.js"
import * as text from "./text.js"

/** 图片根目录：`resources/route/`（`catalog.js` 里的路径都相对它） */
const ROUTE_RES = path.join(pluginRoot, "resources", "route")

/**
 * 相对路径 → 图片消息段
 *
 * 用 `file://` + **正斜杠的原始绝对路径**，照 miao 的写法
 * （`plugins/miao-plugin/apps/profile/ProfileUtils.js:56`）。
 * 不能用 `pathToFileURL()`：它会把中文与空格百分号编码，框架的
 * `Bot.Buffer()` 只剥掉 `file://` 前缀、不做解码，结果是一个不存在的路径。
 */
function imageOf(rel) {
  const file = path.join(ROUTE_RES, String(rel).replace(/\//g, path.sep))
  if (!fs.existsSync(file)) return null
  const make = globalThis.segment?.image
  if (typeof make !== "function") return null
  return make(`file://${file.replace(/\\/g, "/")}`)
}

/** 一批相对路径 → 能发的图片段；一张都没有就返回空数组 */
const imagesOf = rels => (rels ?? []).map(imageOf).filter(Boolean)

/** 发送失败在 TRSS 里是返回 `{error:[...]}` 而不是抛错，得自己认 */
const sendFailed = res => Boolean(res && typeof res === "object" && !Array.isArray(res) && res.error)

/** 回一条消息，发不出去就记日志（路线模块没有「必须送达」的东西） */
async function reply(ctx, msg) {
  try {
    const res = await ctx.reply(msg)
    if (sendFailed(res)) throw new Error(String(res.error?.[0]?.message ?? res.error))
    return true
  } catch (err) {
    log("error", `[Together][route] 发送失败：${String(err?.message ?? err)}`)
    return false
  }
}

/**
 * 有图发图、没图回文本
 *
 * **不重试**（与出图口径一致，设计文档 D7）：图发不出去就回同源文本，
 * 重试会让群里出现两张图。图片还没补上的阶段走的就是文本分支。
 */
async function imagesOrText(ctx, rels, fallbackText) {
  const images = imagesOf(rels)
  if (images.length) {
    const ok = await reply(ctx, images.length === 1 ? images : images)
    if (ok) return true
  }
  return reply(ctx, fallbackText)
}

/** 群号，私聊直接拒绝（与联机/生日同口径：路线图是给群里发的） */
function needGroup(ctx) {
  const gid = ctx.groupId
  if (!gid) throw new ValidationError(NEED_GROUP_TEXT)
  return gid
}

/** 五条总览命令的文本回退 */
const BOARD_TEXT = {
  limits: () => text.limitsText(),
  mining: () => text.miningText(),
  gather: () => text.gatherText(),
  starter: () => text.starterText(),
  tips: () => text.tipsText(),
}

/** `#上限与刷新` / `#锄地挖矿指令` / `#单人采集指令` / `#萌新锄地指南` / `#锄地技巧收录整合` */
export async function showBoard(ctx, key) {
  needGroup(ctx)
  const board = BOARDS[key]
  if (!board) throw new ValidationError(`没有这张总览图：${key}`)
  return imagesOrText(ctx, board.images, BOARD_TEXT[key]?.() ?? `【${board.title}】${board.desc}`)
}

/** `#路线`：不带参数时的引导 */
export async function guide(ctx) {
  needGroup(ctx)
  return reply(ctx, text.emptyQueryText())
}

/**
 * `#路线 <词条>`
 *
 * 五级降级见 `query.js` 的头注释；这里只负责把每种结果翻成一条消息。
 * 「列表 / 全部 / 目录 / 词条」这类空泛词当没写词条处理，回引导语 ——
 * 拿它们去查只会得到一句「没找到」，而用户显然是想知道能查什么。
 */
export async function query(ctx, raw) {
  needGroup(ctx)
  const result = search(raw)

  if (result.status === "none") {
    if (result.reason === "empty" || CATALOG_WORDS.has(result.query)) return reply(ctx, text.emptyQueryText())
    return reply(ctx, text.notFoundText(raw))
  }

  if (result.status === "ambiguous") return reply(ctx, text.ambiguousText(result))

  const entry = result.entry
  return imagesOrText(ctx, entry.images, text.entryFallbackText(entry))
}

/** 词条总表的触发词：`#路线 列表` 这类写法直接给全表（省得先想查什么） */
export const CATALOG_WORDS = new Set(["列表", "全部", "目录", "词条"])
