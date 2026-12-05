/**
 * 高能片段（设计文档 §7.9）
 *
 * 六条规则：
 *   1. 候选 = 候选环里 `replies > 0` 的，按被回复数降序取前 N
 *   2. 原文靠 `fetchText(id)` 现取（`Bot.pickGroup(gid).getMsg(id)`），**不落库**
 *   3. 只取文本段、合并空白、去 CQ 码、截断 24 字；带图片 / 语音的候选跳过
 *   4. 取不到（消息过期、接口报错）→ 显示「（原文已取不到）」，**不重试**
 *   5. `highlight=false` 或 `showContent=false` 时整块省略
 *   6. 原文不写日志
 *
 * 这一层不 import 任何框架代码：取原文的动作由调用方包成 `fetchText` 传进来，
 * 所以 `report-highlight` 套件可以完全不起框架。
 */
import { HIGHLIGHT_LOST } from "./constants.js"

/** 去掉 OneBot 的 CQ 码（`[CQ:face,id=1]` 这种），再合并空白 */
export function cleanText(raw) {
  return String(raw ?? "")
    .replace(/\[CQ:[^\]]*\]/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** 按「字符」截断（中文按 1 个算，与设计文档的「24 字」口径一致） */
export function truncate(text, len) {
  const chars = [...String(text ?? "")]
  if (chars.length <= len) return chars.join("")
  return `${chars.slice(0, len).join("")}…`
}

/**
 * 挑出高能片段
 *
 * @param candidates 候选（`aggregate()` 给的 `candidates`，含 `{id, qq, at, replies}`）
 * @param opts
 *   - `fetchText(id)` → `Promise<{text?: string, media?: boolean} | null>`；取不到返回 null
 *   - `top` 最多几条（默认 3）
 *   - `len` 截断长度（默认 24）
 *   - `showContent` 是否去取原文；false 时只给「被回复几次」
 * @returns {Promise<Array<{qq, replies, text, lost}>>}
 */
export async function pickHighlights(candidates, { fetchText = null, top = 3, len = 24, showContent = true } = {}) {
  const sorted = [...(candidates ?? [])]
    .filter(item => Number(item?.replies) > 0)
    .sort((a, b) => Number(b.replies) - Number(a.replies) || Number(a.at) - Number(b.at) || Number(a.id) - Number(b.id))
    .slice(0, Math.max(0, top))

  const out = []
  for (const item of sorted) {
    const base = { qq: String(item.qq ?? ""), replies: Number(item.replies) || 0, id: Number(item.id) || 0 }

    /** 不展示原文：连取都不取（§10.5 的隐私口径，少一次 API 调用） */
    if (!showContent || typeof fetchText !== "function") {
      out.push({ ...base, text: "", lost: false })
      continue
    }

    let detail = null
    try {
      detail = await fetchText(base.id)
    } catch {
      /** 取原文失败不重试、不打日志（§7.9 第 4 条 + 第 6 条） */
      detail = null
    }

    /** 带图片 / 语音的候选跳过（§7.9 第 3 条） */
    if (detail?.media) continue

    const text = truncate(cleanText(detail?.text), len)
    if (!text) {
      out.push({ ...base, text: HIGHLIGHT_LOST, lost: true })
      continue
    }
    out.push({ ...base, text, lost: false })
  }
  return out
}
