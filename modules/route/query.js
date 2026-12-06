/**
 * 路线查询：纯函数，不碰 IO
 *
 * 五级降级（顺序即优先级）：
 *   1. 精确命中 title        → `exact`
 *   2. 精确命中 alias        → `exact`
 *   3. title/alias 包含关键词（唯一）→ `contains`
 *   4. 多处命中             → `ambiguous`（回候选列表，不发图）
 *   5. 一处都没命中          → `none`（回引导语）
 *
 * **为什么不做模糊纠错**：词条名多是「丘丘人」「霓裳花」这类短词，
 * 编辑距离一放宽就会把「蘑菇」纠到「蕈猪」上去，错图比没图更糟。
 * 宁可贵一句「没找到」，让人补一次关键词。
 */
import { CATEGORIES, ENTRIES } from "./catalog.js"

/** 归一化：全角转半角、去空白、统一小写（中文不受影响，英文别名要） */
export const normalize = raw =>
  String(raw ?? "")
    .replace(/[\uff01-\uff5e]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, " ")
    .replace(/\s+/g, "")
    .trim()
    .toLowerCase()

/**
 * 建索引
 *
 * 导出成函数是为了测试能传自己的词条表（验边界，不依赖真实词条数量）。
 */
export function buildIndex(entries = ENTRIES) {
  const byTitle = new Map()
  const byAlias = new Map()
  const all = []

  for (const entry of entries) {
    const title = normalize(entry.title)
    if (title) byTitle.set(title, entry)
    for (const alias of entry.aliases ?? []) {
      const key = normalize(alias)
      /** 别名撞车时不覆盖：title 永远优先，先登记的别名优先 */
      if (key && !byAlias.has(key)) byAlias.set(key, entry)
    }
    all.push({ entry, title, aliases: (entry.aliases ?? []).map(normalize).filter(Boolean) })
  }

  return { byTitle, byAlias, all }
}

/** 分类顺序 → 排序权重（多命中时按词条表原序展示，用户看着稳定） */
const ORDER = new Map(ENTRIES.map((entry, i) => [entry.id, i]))

const DEFAULT_INDEX = buildIndex()

/**
 * 查询
 *
 * @returns {{status:"exact"|"contains"|"ambiguous"|"none", entry?:object, matches?:object[], total?:number, query:string, reason?:string}}
 */
export function search(rawQuery, { index = DEFAULT_INDEX } = {}) {
  const query = normalize(rawQuery)
  if (!query) return { status: "none", query: String(rawQuery ?? ""), reason: "empty" }

  const hit = index.byTitle.get(query) ?? index.byAlias.get(query)
  if (hit) return { status: "exact", entry: hit, query }

  /**
   * 包含匹配
   *
   * 只比 title 与 alias，**不比 note**：note 里有「含镀金旅团材料」这种长句，
   * 比进去会让「旅团」命中一堆不相干的词条。
   */
  const matches = []
  for (const row of index.all) {
    if ([row.title, ...row.aliases].some(text => text.includes(query))) matches.push(row.entry)
  }

  if (matches.length === 1) return { status: "contains", entry: matches[0], query }
  if (matches.length > 1) {
    matches.sort((a, b) => (ORDER.get(a.id) ?? 0) - (ORDER.get(b.id) ?? 0))
    return { status: "ambiguous", matches: matches.slice(0, 8), total: matches.length, query }
  }

  return { status: "none", query }
}

/** 分类中文名（回执与候选列表用；找不到给空串，调用方自己兜底） */
export const categoryTitleOf = categoryId => CATEGORIES.find(c => c.id === categoryId)?.title ?? ""

/** 词条的展示标签：`怪物 · 丘丘人` 这种，候选列表与文本回退共用 */
export const labelOf = entry => [categoryTitleOf(entry.category), entry.title].filter(Boolean).join(" · ")
