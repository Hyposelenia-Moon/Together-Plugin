/**
 * 路线模块的 view model
 *
 * 与 `coop/view.js` / `birthday/view.js` / `report/view.js` 同构：**只组装数据**，
 * 不拼 HTML、不看配置、不做文案判断（句子在 `text.js`，固定串在 `constants.js`）。
 *
 * 两张图：
 *   - `menuData()`：`#锄地指令` 的索引页（五条入口 + 九个分类）
 *   - `boardData()`：五条总览命令各自的正文页（0.6.0 起全部是 HTML 出图）
 *
 * 菜单只列「五条入口 + 九个分类」，**不列 158 条词条**：全列出来会有 3000px 高，
 * 而且词条本来就该走 `#路线 <词条>` 一条条查（设计文档 §16.3 的三级结构）。
 */
import { BOARDS, CATEGORIES, DOCS, ENTRIES, LIMITS, entriesByRefresh, entriesOf, REFRESH } from "./catalog.js"
import { BOARD_HINTS, BOARD_TIPS, MENU_TIP, PENDING_TEXT } from "./constants.js"

/** 五条入口在菜单里的顺序（与帮助页、`apps/route.js` 的 rule 顺序一致） */
const BOARD_KEYS = ["limits", "mining", "gather", "starter", "tips"]

/**
 * `#单人采集指令` 图上真正画出来的条目数
 *
 * 分组按 `refresh` 过滤（**跨分类**），所以 `12h` 组里会带上 4 条肉类
 * （兽肉 / 禽肉 / 鱼肉 / 神秘肉），比 `entriesOf("gather")` 多 4 条。
 * 菜单的「N 条词条」与图上副标题都走这一个数，别再各处手算 `entriesOf(...)`。
 */
const gatherEntryCount = () =>
  REFRESH.reduce((n, refresh) => n + entriesByRefresh(refresh.id).length, 0) + entriesOf("cook").length

/**
 * 菜单右侧那列「输出形态」
 *
 * 0.6.0 起五条**全部是 HTML 图**，所以这里不再写「图 / 文本」，
 * 改成图上真正能看到的东西（几条词条 / 几张表 / 有没有外链），信息量更高。
 */
const OUTPUT_HINT = {
  limits: "3 张表",
  mining: `${["mora", "monster", "elite", "combo", "meat", "ore", "data"].reduce((n, id) => n + entriesOf(id).length, 0)} 条词条`,
  gather: `${gatherEntryCount()} 条词条`,
  starter: `${entriesOf("mora").length} 条路线 + 文档`,
  tips: "文档链接",
}

/**
 * 菜单图数据
 *
 * @param {object} [opts]
 * @param {string} [opts.groupName] 群名，放在副标题上
 * @returns {object} 模板数据（纯 JSON 结构，能直接 JSON.stringify）
 */
export function menuData({ groupName = "本群" } = {}) {
  const entries = BOARD_KEYS.map(key => {
    const board = BOARDS[key]
    return {
      key,
      /** 命令就是 `#` + 标题，不另存一份（改了标题命令跟着变，避免两处漂） */
      cmd: `#${board.title}`,
      desc: board.desc,
      out: OUTPUT_HINT[key] ?? "",
    }
  })

  const categories = CATEGORIES.map(category => ({
    id: category.id,
    title: category.title,
    desc: category.desc,
    count: entriesOf(category.id).length,
  }))

  return {
    title: "锄地指令",
    groupName,
    summaryText: `共 ${ENTRIES.length} 条词条 · ${CATEGORIES.length} 类`,
    entries,
    categories,
    tip: MENU_TIP,
  }
}

/* ── 五条总览图（0.6.0 起） ─────────────────────────── */

/** 一组词条 → 模板要的胶囊数组（只写标题，用户 2026-12-06 定） */
const chipsOf = entries => entries.map(entry => ({ id: entry.id, title: entry.title }))

/** 卡片：标题 + 条数 + 胶囊 */
const chipGroup = (title, entries, { note = "" } = {}) => ({
  kind: "chips",
  title,
  count: entries.length,
  note,
  chips: chipsOf(entries),
})

/** 卡片：标题 + 一行说明 + 键值行（`#萌新锄地指南` 的路线名解释） */
const listGroup = (title, rows) => ({ kind: "list", title, count: rows.length, rows })

/** 卡片：标题 + 外链（`#萌新锄地指南` / `#锄地技巧收录整合` 的文档） */
const linkGroup = (title, links) => ({ kind: "links", title, count: links.length, links })

/** `#上限与刷新`：数据来自 `catalog.js` 的 `LIMITS`（每节可带一句 `note`） */
const limitsGroups = () =>
  LIMITS.map(block => ({
    kind: block.layout === "inline" ? "stats" : "rows",
    title: block.title,
    count: block.rows.length,
    cols: block.cols,
    rows: block.rows,
    note: block.note ?? "",
  }))

/** `#锄地挖矿指令`：七组词条 */
const miningGroups = () => [
  chipGroup("摩拉路线", entriesOf("mora"), { note: "上限型精英怪锄地路线，按收益与难度分档" }),
  chipGroup("普通怪物", entriesOf("monster"), { note: "每日获取上限 2000 只" }),
  chipGroup("精英怪物", entriesOf("elite"), { note: "每日获取上限 400 只" }),
  chipGroup("多种怪物综合路线", entriesOf("combo"), { note: "一趟清掉好几种怪" }),
  chipGroup("肉类", entriesOf("meat"), {
    note: "每日上限 200 只；上限指令 #上限与刷新；肉类四合一 / 镀金驮 / 丘丘驮兽 是肉类与材料混合路线",
  }),
  chipGroup("矿物", entriesOf("ore"), {
    note: "收益共享，无每日上限；富矿 / 速矿 / 精矿 是多种矿物效率路线，其余是单种矿物路线",
  }),
  chipGroup("数据参考", entriesOf("data"), { note: "数值与概率类资料" }),
]

/**
 * 分组说明（照「单人采集指令」原图各组标题下的那行小字）
 *
 * 46 小时特产那组的原图写的是「输入特产名称即可查询 / 除以下特产均有」。
 */
const REFRESH_NOTES = {
  "46h": "输入特产名称即可查询；除以下特产均有",
}

/** `#单人采集指令`：按刷新周期分组，末尾带常用料理 */
const gatherGroups = () => [
  ...REFRESH.map(refresh => chipGroup(refresh.title, entriesByRefresh(refresh.id), { note: REFRESH_NOTES[refresh.id] ?? "" })),
  chipGroup("常用料理路线", entriesOf("cook")),
]

/** `#萌新锄地指南`：路线名解释 + 文档链接 */
const starterGroups = () => [
  listGroup(
    "摩拉路线名",
    entriesOf("mora").map(entry => ({ name: entry.title, value: entry.note })),
  ),
  /** 矿物路线名只列 富矿 / 速矿（原图「萌新锄地指南」就是这两条），说明从词条表取，不手写第二份 */
  listGroup(
    "矿物路线名",
    ["ore-rich", "ore-fast"].map(id => {
      const entry = ENTRIES.find(e => e.id === id)
      return { name: entry?.title ?? id, value: entry?.note ?? "" }
    }),
  ),
  linkGroup("详细文档", DOCS.starterDoc.links),
]

/** `#锄地技巧收录整合`：只有文档链接（正文还在腾讯文档里） */
const tipsGroups = () => [linkGroup("文档", DOCS.tips.links)]

const GROUP_BUILDERS = {
  limits: limitsGroups,
  mining: miningGroups,
  gather: gatherGroups,
  starter: starterGroups,
  tips: tipsGroups,
}

/** 副标题里的统计（每张图都说清楚「这页有多少东西」） */
const SUMMARY = {
  limits: () => `${LIMITS.length} 张表 · ${LIMITS.reduce((n, b) => n + b.rows.length, 0)} 条数值`,
  mining: () => {
    const ids = ["mora", "monster", "elite", "combo", "meat", "ore", "data"]
    return `${ids.length} 组 · 共 ${ids.reduce((n, id) => n + entriesOf(id).length, 0)} 条词条`
  },
  gather: () => `${REFRESH.length + 1} 组 · 共 ${gatherEntryCount()} 条词条`,
  starter: () => `${entriesOf("mora").length} 条摩拉路线 · 2 条矿物路线`,
  tips: () => DOCS.tips.pending ? PENDING_TEXT : `${DOCS.tips.links.length} 份文档`,
}

/**
 * 胶囊配色轮换
 *
 * 几十个胶囊糊成一片同色会看得很累（用户 2026-12-06 提的「密集恐惧」），
 * 所以相邻分组轮换四种色（金 / 蓝 / 紫 / 绿），配色本身写在模板的 `.tone-N .chip` 里，
 * 这里只负责给每个分组一个 0–3 的序号。非胶囊分组（stats / rows / list / links）不受影响。
 */
const TONES = 4

/**
 * 五条总览图的数据
 *
 * @param {string} key `limits` / `mining` / `gather` / `starter` / `tips`
 * @param {object} [opts]
 * @param {string} [opts.groupName] 群名，放在副标题上
 * @returns {object|null} 模板数据；`key` 不认识返回 null（调用方回文本兜底）
 */
export function boardData(key, { groupName = "本群" } = {}) {
  const board = BOARDS[key]
  const build = GROUP_BUILDERS[key]
  if (!board || !build) return null

  return {
    title: board.title,
    desc: board.desc,
    groupName,
    summaryText: SUMMARY[key]?.(key) ?? "",
    groups: build().map((group, index) => ({ ...group, tone: index % TONES })),
    hint: BOARD_HINTS[key] ?? [],
    tip: BOARD_TIPS[key] ?? "",
    /** 正文还没落地的页（只有链接）在图上标一句，不假装已经做完 */
    pending: Boolean(DOCS[key]?.pending),
    pendingText: PENDING_TEXT,
  }
}
