/**
 * 路线模块：词条表、匹配规则、文案与发图降级
 *
 * 路线图是静态图片，没有 HTML 渲染这一步，所以这里不碰 puppeteer / miao：
 *   - `catalog`：词条表自洽（id 唯一、别名不撞车、分类与刷新周期都在枚举里）
 *   - `query`：五级降级各自走哪条分支
 *   - `text`：用户看到的那几句话
 *   - `index`：图在不在都回一条消息，私聊拒绝，且不 return false
 *
 * 图片还没补（`resources/route/img/` 尚不存在）时，`index` 那几条走的就是
 * 文本分支 —— 这正好是当前真机的行为，不是桩。
 */
import "./env.mjs"
import fs from "node:fs"
import path from "node:path"
import { BOARDS, CATEGORIES, ENTRIES, REFRESH, entriesByRefresh, entriesOf } from "../modules/route/catalog.js"
import { NEED_GROUP_TEXT, PENDING_TEXT } from "../modules/route/constants.js"
import { buildIndex, categoryTitleOf, normalize, search } from "../modules/route/query.js"
import { boardData } from "../modules/route/view.js"
import { createChecker, installFrameworkStubs, must, pluginRoot, same } from "./_helper.mjs"

const { check, finish } = createChecker("路线查询")

/**
 * `modules/route/index.js` 会 import `components/base.js`，那个文件在模块求值时就抓
 * `globalThis.plugin`，所以桩必须先装、再动态 import。
 */
installFrameworkStubs()
const route = await import("../modules/route/index.js")
const text = await import("../modules/route/text.js")

/** 假 ctx：只记 `reply` 收到的东西 */
const makeCtx = ({ groupId = "100000001" } = {}) => {
  const sent = []
  return { groupId, sent, reply: msg => (sent.push(msg), { message_id: sent.length }) }
}

/* ── 词条表 ─────────────────────────────────────────── */

check("词条表：id 与 title 都唯一，分类都在枚举里", () => {
  must(ENTRIES.length > 100, `词条太少（${ENTRIES.length} 条），多半是建表时漏了一段`)
  const ids = ENTRIES.map(e => e.id)
  must(new Set(ids).size === ids.length, "有重复的 id")
  const titles = ENTRIES.map(e => e.title)
  must(new Set(titles).size === titles.length, "有重复的 title（查询会分不清）")
  const known = new Set(CATEGORIES.map(c => c.id))
  const bad = ENTRIES.filter(e => !known.has(e.category)).map(e => `${e.id}→${e.category}`)
  must(bad.length === 0, `分类不在枚举里：${bad.join("、")}`)
})

check("词条表：刷新周期都在枚举里，采集类每条都有周期", () => {
  const known = new Set(REFRESH.map(r => r.id))
  const bad = ENTRIES.filter(e => e.refresh && !known.has(e.refresh)).map(e => `${e.id}→${e.refresh}`)
  must(bad.length === 0, `刷新周期不在枚举里：${bad.join("、")}`)
  const missing = entriesOf("gather").filter(e => !e.refresh).map(e => e.id)
  must(missing.length === 0, `采集类缺刷新周期：${missing.join("、")}`)
})

check("词条表：别名不跨词条撞车（撞了会让查询命中错图）", () => {
  const seen = new Map()
  const clashes = []
  for (const entry of ENTRIES) {
    for (const alias of entry.aliases ?? []) {
      const key = normalize(alias)
      const prev = seen.get(key)
      if (prev && prev !== entry.id) clashes.push(`${alias} → ${prev} / ${entry.id}`)
      seen.set(key, entry.id)
    }
    const title = normalize(entry.title)
    const prev = seen.get(title)
    if (prev && prev !== entry.id) clashes.push(`${entry.title} → ${prev} / ${entry.id}`)
    seen.set(title, entry.id)
  }
  must(clashes.length === 0, `别名撞车：${clashes.join("、")}`)
})

check("词条表：图片路径是 img/<分类>/<id>.jpg，多图按 -2/-3 后缀", () => {
  /** 与 `catalog.js` 的 `imagePaths()` 同一套约定：第 n 张是 `-n` 后缀 */
  const expectedImages = entry => {
    const base = `img/${entry.category}/${entry.id}`
    if (entry.images.length <= 1) return [`${base}.jpg`]
    return Array.from({ length: entry.images.length }, (_, i) => (i === 0 ? `${base}.jpg` : `${base}-${i + 1}.jpg`))
  }
  const bad = ENTRIES.filter(e => !same(e.images, expectedImages(e))).map(e => e.id)
  must(bad.length === 0, `这些词条的图片路径不符合约定：${bad.join("、")}`)
  must(ENTRIES.every(e => e.images.length <= 5), "单条词条超过 5 张图，先确认真要一次发这么多")
})

check("分类取词条：每类都能取到，且加起来等于总表", () => {
  let sum = 0
  for (const category of CATEGORIES) {
    const list = entriesOf(category.id)
    must(list.length > 0, `分类「${category.title}」一条词条都没有`)
    sum += list.length
  }
  must(sum === ENTRIES.length, `分类合计 ${sum} 与总表 ${ENTRIES.length} 对不上`)
  must(entriesByRefresh("daily0").length > 0, "每日 0 点刷新的采集物一条都没有")
})

/* ── 查询 ───────────────────────────────────────────── */

check("归一化：全角转半角、去空白、英文小写", () => {
  same(normalize("  ＱＱ人 "), "qq人")
  same(normalize("鱼肉 三连"), "鱼肉三连")
  same(normalize("＋6V2"), "+6v2")
  same(normalize(""), "")
})

check("精确命中 title 与 alias 都算 exact", () => {
  const byTitle = search("丘丘人")
  must(byTitle.status === "exact" && byTitle.entry.title === "丘丘人", `按 title 应精确命中，实际 ${byTitle.status}`)
  const byAlias = search("qq人")
  must(byAlias.status === "exact" && byAlias.entry.title === "丘丘人", `按别名应精确命中，实际 ${byAlias.status}`)
  const numeric = search("-6")
  must(numeric.status === "exact" && numeric.entry.id === "mora-6", `「-6」应命中摩拉路线，实际 ${numeric.status}`)
})

check("包含匹配：唯一命中算 contains，多处命中算 ambiguous", () => {
  const unique = search("霓裳")
  must(unique.status === "contains" || unique.status === "exact", `「霓裳」应能查到，实际 ${unique.status}`)
  const many = search("花")
  must(many.status === "ambiguous", `「花」应命中多条，实际 ${many.status}`)
  must(many.matches.length <= 8, "候选最多列 8 条")
  must(many.total >= many.matches.length, "total 不该小于列出来的条数")
})

check("没命中与空查询分得开", () => {
  const none = search("这条路线不存在")
  must(none.status === "none", `不存在的词条应回 none，实际 ${none.status}`)
  must(!none.reason, "普通未命中不该带 empty 标记")
  const empty = search("   ")
  must(empty.status === "none" && empty.reason === "empty", "空查询应标记 reason: empty")
})

check("不做模糊纠错（错字就回没找到，不猜）", () => {
  /** 词条名都很短，编辑距离一放宽就会把「蘑菇」纠到「蕈猪」上去 */
  const typo = search("丘丘任")
  must(typo.status === "none", `错字不该被猜成别的词条，实际 ${typo.status}→${typo.entry?.title}`)
})

check("索引可注入（测试用自己的词条表，不依赖真实数量）", () => {
  const index = buildIndex([
    { id: "a", title: "甲", category: "monster", aliases: ["小甲"] },
    { id: "b", title: "乙", category: "monster", aliases: ["小甲"] },
  ])
  const hit = search("小甲", { index })
  must(hit.status === "exact" && hit.entry.id === "a", "别名撞车时应先登记的优先")
  same(categoryTitleOf("monster"), "普通怪物")
})

/* ── 文案 ───────────────────────────────────────────── */

check("词条回执带分类、标题与别名", () => {
  const entry = ENTRIES.find(e => e.id === "mora-6")
  const body = text.entryText(entry)
  must(body.includes("摩拉路线"), `应带分类名，实际：${body}`)
  must(body.includes("-6"), `应带标题，实际：${body}`)
  must(body.includes("减6"), `应带别名，实际：${body}`)
})

check("图缺了要说出来，而不是假装有图", () => {
  const entry = ENTRIES.find(e => e.id === "mora-6")
  const body = text.entryFallbackText(entry)
  must(body.includes(text.entryText(entry)), "回退文本应包含正文")
  must(/暂缺/.test(body), `回退文本应说明图暂缺，实际：${body}`)
})

check("候选列表、未命中、空查询各有各的说法", () => {
  const many = text.ambiguousText({ query: "花", total: 10, matches: [{ title: "霓裳花", category: "gather" }] })
  must(many.includes("10"), `应说明命中了多少条，实际：${many}`)
  must(many.includes("还有 9 个没列出来"), `应说明没列全，实际：${many}`)
  must(text.notFoundText("不存在的词条").includes("不存在的词条"), "未命中应回显查询词")
  must(text.emptyQueryText().includes("#路线"), "空查询应给出用法示例")
})

check("总览文本版都有内容，且带上了查询入口", () => {
  for (const [name, fn] of Object.entries({
    limits: text.limitsText,
    mining: text.miningText,
    gather: text.gatherText,
    starter: text.starterText,
    tips: text.tipsText,
  })) {
    const body = fn()
    must(typeof body === "string" && body.length > 20, `${name} 的文本太短`)
  }
  must(text.miningText().includes("#路线"), "总览里应提示用 #路线 查具体词条")
  must(text.tipsText().includes("https://"), "技巧整合应带文档链接")
})

check("菜单文本版：五条入口 + 九个分类都在，且带词条总数", () => {
  const body = text.menuText()
  for (const board of Object.values(BOARDS)) must(body.includes(`#${board.title}`), `菜单文本里没有「#${board.title}」`)
  for (const category of CATEGORIES) must(body.includes(category.title), `菜单文本里没有分类「${category.title}」`)
  must(body.includes(String(ENTRIES.length)), `菜单文本应带上词条总数 ${ENTRIES.length}`)
  must(body.includes("#路线"), "菜单文本应给出查词条的方式")
})

/* ── 发图与降级 ─────────────────────────────────────── */

await check("五条总览命令都走 HTML 出图（渲染入口拿不到图时回同源文本）", async () => {
  for (const key of ["limits", "mining", "gather", "starter", "tips"]) {
    const ctx = makeCtx()
    /** 桩里没有 `e.runtime`，`renderImage` 会记一条 error 日志并返回 null，于是回退文本 */
    const out = await route.showBoard(ctx, { group_name: "测试群" }, key)
    must(out === false, `${key} 没拿到图时应回退文本（return false 表示发的是文本）`)
    must(ctx.sent.length === 1, `${key} 应回一条消息，实际 ${ctx.sent.length} 条`)
    must(typeof ctx.sent[0] === "string", `${key} 回退的应是文本，实际 ${JSON.stringify(ctx.sent[0]).slice(0, 60)}`)
    must(String(ctx.sent[0]).includes(BOARDS[key].title), `${key} 的文本回退里应有标题「${BOARDS[key].title}」`)
  }
})

await check("五条总览的文本回退各自带正文（不是一句空壳）", () => {
  must(text.limitsText().includes("400 只"), "上限与刷新应带每日上限数值")
  must(text.limitsText().includes("46 小时"), "上限与刷新应带特产刷新时间")
  must(text.miningText().includes("丘丘人"), "挖矿指令应列出普通怪物词条")
  must(text.gatherText().includes("霓裳花"), "单人采集应列出 46 小时特产")
  must(text.starterText().includes("富矿"), "萌新指南应解释矿物路线名")
  must(text.tipsText().includes("https://"), "技巧整合应带文档链接")
})

await check("#锄地技巧收录整合 的图上也标注「内容整理中」，不假装做完", () => {
  const data = boardData("tips", { groupName: "测试群" })
  must(data.pending === true, "技巧整合应标 pending")
  same(data.pendingText, PENDING_TEXT)
  must(data.summaryText.includes(PENDING_TEXT), `副标题应写「${PENDING_TEXT}」，实际：${data.summaryText}`)
})

await check("五条总览的 view model 都能组装出分组，且不串味", () => {
  const limits = boardData("limits", { groupName: "测试群" })
  same(limits.groups.map(g => g.kind), ["stats", "rows", "stats", "rows", "rows"])
  same(limits.groups.map(g => g.title), ["每日获取上限", "肉类明细", "背包上限", "刷新时间", "萤火虫刷法"])
  must(limits.groups[0].rows.some(r => r.name === "精英怪" && r.value === "400 只"), "每日上限缺精英怪那行")
  must(limits.groups[0].note.includes("掉落数量"), "每日上限该说明「上限以掉落数量划分」")
  must(limits.groups[1].rows.some(r => r.name === "鱼肉" && r.value.includes("无上限")), "肉类明细缺鱼肉无上限")
  must(limits.groups[4].rows.some(r => r.value.includes("半小时")), "萤火虫刷法缺「每隔半小时」那句")

  const mining = boardData("mining", { groupName: "测试群" })
  same(mining.groups.map(g => g.kind), ["chips", "chips", "chips", "chips", "chips", "chips", "chips"])
  const elite = mining.groups.find(g => g.title === "精英怪物")
  must(elite.count === entriesOf("elite").length, `精英怪物条数不对：${elite.count}`)
  must(elite.chips.every(c => c.title && !("note" in c)), "胶囊只该带标题，不该带备注")
  must(mining.hint.length === 3, `挖矿指令顶部该有三行指引，实际 ${mining.hint.length} 行`)
  must(mining.hint.some(h => h.includes("#上限与刷新")), "顶部指引缺「上限指令」")

  const gather = boardData("gather", { groupName: "测试群" })
  same(gather.groups.map(g => g.title), [...REFRESH.map(r => r.title), "常用料理路线"])

  const starter = boardData("starter", { groupName: "测试群" })
  same(starter.groups.map(g => g.kind), ["list", "list", "links"])
  must(starter.groups[2].links[0].url.includes("https://"), "萌新指南应带腾讯文档链接")

  must(boardData("不存在", {}) === null, "不认识的 key 应返回 null")
})

await check("指南图里的备注都进表了（综合路线组合、矿物明细、分组说明）", () => {
  /** 7 条综合路线原先刻意留空，现在按「锄地挖矿指令」原图括号逐字补上 */
  for (const entry of entriesOf("combo")) {
    must(entry.note.length > 0, `综合路线「${entry.title}」缺组合说明`)
  }
  must(entriesOf("combo").find(e => e.title === "丘宝蜥").note.includes("遗迹重机"), "丘宝蜥的组合没照原图抄")

  /** 矿物路线要写清能采到什么 */
  for (const id of ["ore-rich", "ore-fast", "ore-fine"]) {
    const entry = ENTRIES.find(e => e.id === id)
    must(entry.note.includes("水晶"), `「${entry.title}」的说明缺产出明细：${entry.note}`)
  }

  const mining = boardData("mining", { groupName: "测试群" })
  const meat = mining.groups.find(g => g.title === "肉类")
  must(meat.note.includes("#上限与刷新"), "肉类分组该带「上限指令：#上限与刷新」")
  must(meat.note.includes("混合路线"), "肉类分组该说明肉类四合一 / 镀金驮 / 丘丘驮兽 是混合路线")
  const ore = mining.groups.find(g => g.title === "矿物")
  must(ore.note.includes("多种矿物效率路线"), "矿物分组该区分「多种矿物效率路线」与「单种矿物路线」")

  const gather = boardData("gather", { groupName: "测试群" })
  const specialty = gather.groups.find(g => g.title.includes("46 小时"))
  must(specialty.note.includes("输入特产名称"), "46 小时特产组该写「输入特产名称即可查询」")
  must(gather.hint.some(h => h.includes("单人采集无每日上限")), "单人采集图顶部缺「无每日上限」")
  must(gather.hint.some(h => h.includes("#上限与刷新")), "单人采集图顶部缺「肉类上限查询指令」")

  /** 原图写「遗迹守卫」，早期词条表把标题写成了「遗述守卫」 */
  must(ENTRIES.some(e => e.title === "遗迹守卫"), "词条表里找不到「遗迹守卫」（标题错字回归）")
})

await check("#路线 <词条> 查到词条时发「占位图 + 文本」（图还没补）", async () => {
  const ctx = makeCtx()
  const out = await route.query(ctx, "丘丘人")
  must(out === true, "查到词条应 return true")
  must(ctx.sent.length === 1, `应回一条消息，实际 ${ctx.sent.length} 条`)
  const msg = ctx.sent[0]
  must(Array.isArray(msg) && msg[0]?.type === "image", "第一段应是占位图")
  must(String(msg[1]).includes("丘丘人"), `应回显词条名，实际：${String(msg[1]).slice(0, 40)}`)
})

await check("#路线 不带词条给引导，词条不存在回没找到", async () => {
  const guide = makeCtx()
  await route.guide(guide)
  must(guide.sent.length === 1, "引导应只回一条")
  must(String(guide.sent[0]).includes("#路线"), "引导里应有用法示例")

  const none = makeCtx()
  await route.query(none, "不存在的词条")
  must(none.sent.length === 1, "未命中应只回一条")
  must(String(none.sent[0]).includes("没找到"), `应回没找到，实际：${String(none.sent[0]).slice(0, 40)}`)
})

await check("「列表 / 全部」这类空泛词当没写词条处理", async () => {
  const ctx = makeCtx()
  await route.query(ctx, "列表")
  must(ctx.sent.length === 1, "应只回一条")
  must(String(ctx.sent[0]).includes("#路线"), "应回引导语而不是「没找到」")
})

await check("私聊里拒绝，并说明要在群里用", async () => {
  const ctx = makeCtx({ groupId: "" })
  let err
  try {
    await route.showBoard(ctx, {}, "limits")
  } catch (e) {
    err = e
  }
  must(err, "私聊应抛 ValidationError")
  same(err.message, NEED_GROUP_TEXT)
  must(ctx.sent.length === 0, "抛错时不该自己发消息（交给 app 的 safe()）")
})

check("占位图在位（缺图时靠它顶住，删了会退回纯文本）", () => {
  const file = path.join(pluginRoot, "resources", "route", "img", "placeholder.png")
  must(fs.existsSync(file), "resources/route/img/placeholder.png 不见了")
  must(fs.statSync(file).size > 1024, "占位图体积过小，多半是坏图")
})

await check("词条图逐张核对（没有的跳过；分批补图时只校验已放进来的）", () => {
  const root = path.join(pluginRoot, "resources", "route")
  /** 0.6.0 起总览命令不再有静态图，这里只剩词条图（多图词条一条占多个文件） */
  const entryImages = ENTRIES.flatMap((e) => e.images)
  const present = entryImages.filter((rel) => fs.existsSync(path.join(root, rel)))

  if (!present.length) {
    console.log("  （resources/route/img/ 还没有词条图，跳过逐张核对）")
    return
  }
  /**
   * **允许分批补图**：早期这里是「只要有一张就必须全有」，结果补一张就红，
   * 与「把文件丢进 img/<分类>/<id>.jpg 即自动生效」的补图流程正相反。
   * 现在只要求：已经放进来的都是能看的图；覆盖率只打印，不作为门禁。
   */
  if (present.length < entryImages.length) {
    console.log(`  （词条图覆盖 ${present.length} / ${entryImages.length}，分批补齐即可）`)
  }
  for (const rel of present) {
    const size = fs.statSync(path.join(root, rel)).size
    must(size > 1024, `${rel} 体积只有 ${size} 字节，多半是坏图`)
  }
})

await finish()
