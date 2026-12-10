/**
 * 路线词条表：**唯一来源**
 *
 * 查询（`query.js`）、文本回退（`text.js`）、总览命令（`index.js`）与
 * `test/route-query.test.mjs` 都读这一份。加词条只改这里 + 往
 * `resources/route/img/<category>/<id>.jpg` 放图（多图见 `imagePaths()`）。
 *
 * 词条字段：
 *   id       唯一键，也是图片文件名（`img/<category>/<id>.jpg`）
 *   title    展示名，查询时**精确命中优先级最高**
 *   aliases  别名，精确命中后依次尝试
 *   category 分类，见 CATEGORIES
 *   sub      子分类（只有怪物类用：摩拉 / 普通 / 精英 / 综合）
 *   refresh  刷新周期（采集物用），见 REFRESH
 *   note     备注，总览图与文本回退会带出来
 *   images   图片路径，相对 `resources/route/`；多图按 `-2` / `-3` 后缀排
 *
 * **图片不在这里校验**：`route-query` 套件只在 `resources/route/img/`
 * 存在时逐张核对，没图时整段跳过 —— 图片是最后一步补的。
 */

/** 分类（顺序即总览图与帮助的顺序） */
export const CATEGORIES = [
  { id: "mora", title: "摩拉路线", desc: "上限型锄地路线，按收益与难度分档" },
  { id: "monster", title: "普通怪物", desc: "每日获取上限 2000 只" },
  { id: "elite", title: "精英怪物", desc: "每日获取上限 400 只" },
  { id: "combo", title: "多种怪物综合路线", desc: "一次串联多种敌人" },
  { id: "meat", title: "肉类", desc: "每日获取上限 200 只" },
  { id: "ore", title: "矿物", desc: "收益共享，无每日上限" },
  { id: "gather", title: "采集", desc: "单人采集，无每日上限" },
  { id: "cook", title: "料理", desc: "常用料理的材料路线" },
  { id: "data", title: "数据参考", desc: "数值与概率类资料" },
]

/** 刷新周期（单人采集总览按这个分组） */
export const REFRESH = [
  { id: "12h", title: "12 小时刷新" },
  { id: "daily0", title: "每日 0 点刷新" },
  { id: "46h", title: "46 小时刷新 · 特产" },
  { id: "24h", title: "24 小时刷新 · 调查点" },
  { id: "twice0", title: "经过 2 次 0 点刷新" },
]

/**
 * 五条总览命令
 *
 * 0.6.0 起这五条**全部是 HTML 出图**（`resources/route/<key>.html`），
 * 不再引用 `img/index/*.jpg`：那些静态图一直没做出来，群里只能看到占位图 + 长文本。
 * 图里的正文就来自这份表（标题 / 说明）与下面的 `LIMITS`。
 */
export const BOARDS = {
  limits: {
    title: "上限与刷新",
    desc: "每日获取上限、背包上限、材料刷新时间",
  },
  mining: {
    title: "锄地挖矿指令",
    desc: "怪物 / 肉类 / 矿物的全部可查词条",
  },
  gather: {
    title: "单人采集指令",
    desc: "按刷新周期排列的可采集物",
  },
  starter: {
    title: "萌新锄地指南",
    desc: "路线名（-6 / +6V2 / 6+2 / 小怪a / 禁传 / 富矿 / 速矿）都是什么意思",
  },
  tips: {
    title: "锄地技巧收录整合",
    desc: "锄地技巧与冷知识合集",
  },
}

/**
 * `#上限与刷新` 的三张表：**唯一来源**
 *
 * 出图（`view.js`）与文本回退（`text.js`）都读这一份，改数值只改这里。
 * `layout` 决定两种落法：
 *   - `inline`：一行内 `名称 值 / 名称 值`（文本回退）或格子（图）
 *   - `rows`：一行一条 `名称：值`
 */
export const LIMITS = [
  {
    id: "daily",
    title: "每日获取上限",
    layout: "inline",
    cols: 4,
    rows: [
      { name: "精英怪", value: "400 只" },
      { name: "普通怪", value: "2000 只" },
      { name: "肉类", value: "200 只" },
      { name: "矿物", value: "无上限" },
    ],
    note: "上限以掉落数量划分，不是击杀数",
  },
  {
    id: "meat",
    title: "肉类明细",
    layout: "rows",
    cols: 2,
    rows: [
      { name: "兽肉 · 松鼠", value: "1 肉" },
      { name: "兽肉 · 猪 / 冻肉猪 / 蕈猪", value: "2 肉" },
      { name: "兽肉 · 小驮兽", value: "3 肉" },
      { name: "兽肉 · 大驮兽", value: "4–5 肉" },
      { name: "大雪猪王", value: "20 只" },
      { name: "禽肉 · 小鸟 / 大鸟", value: "1 / 2 / 3 肉，合计 1200" },
      { name: "鱼肉", value: "1 肉，抓鱼无上限" },
    ],
    note: "「只」是每日可获取的动物数，不是肉的数量",
  },
  {
    id: "bag",
    title: "背包上限",
    layout: "inline",
    cols: 3,
    rows: [
      { name: "采集物", value: "9999" },
      { name: "矿物", value: "99999" },
      { name: "料理", value: "2000" },
      { name: "口袋锚点", value: "99" },
      { name: "加工材料", value: "9999" },
      { name: "便携锅", value: "99" },
      { name: "木材", value: "9999" },
      { name: "种子", value: "40" },
      { name: "仙速瓶", value: "99" },
    ],
  },
  {
    id: "refresh",
    title: "刷新时间",
    layout: "rows",
    cols: 1,
    rows: [
      { name: "上限刷新", value: "每日 4:00" },
      { name: "精英怪", value: "每日 4:00" },
      { name: "普通怪", value: "击杀后 12 小时" },
      { name: "兽肉 / 禽肉", value: "击杀后 12 小时；吓跑后 0 点与 12 点" },
      { name: "鱼肉", value: "击杀后 12 小时" },
      { name: "采集动物与昆虫", value: "12 小时；吓跑后传送回来刷新" },
      { name: "水晶 / 紫水晶 / 萃凝晶", value: "经过 3 次 0 点" },
      { name: "白铁矿 / 星银矿", value: "经过 2 次 0 点" },
      { name: "铁矿", value: "每日 0 点" },
      { name: "地方特产", value: "46 小时" },
      { name: "非特产", value: "每日 0 点" },
      { name: "小动物", value: "12 小时" },
    ],
  },
  {
    id: "firefly",
    title: "萤火虫刷法",
    layout: "rows",
    cols: 1,
    rows: [
      { name: "刷新", value: "夜晚随现实时间刷新并累计，有存在数量上限" },
      { name: "刷法", value: "在富集点把游戏时间调成夜晚，挂在时钟界面（时间是停的，但草坪在晃动），每隔半小时游戏时间抓一次" },
    ],
  },
]

/** 只有链接、没有图的命令 */
export const DOCS = {
  tips: {
    title: "锄地技巧收录整合",
    desc: "锄地技巧与冷知识合集",
    pending: true,
    links: [
      { title: "腾讯文档 · 锄地技巧收录整合", url: "https://docs.qq.com/doc/p/6740cfbf103e2c90eceadb2f86f7f11b70a33e0a" },
    ],
  },
  starterDoc: {
    title: "腾讯文档 · 萌新锄地指南",
    pending: true,
    links: [{ title: "腾讯文档 · 萌新锄地指南", url: "https://docs.qq.com/doc/p/42149c2dc4b67fef176d966d928fc1d35e819289" }],
  },
}

/**
 * 一条词条的图片路径
 *
 * 单图就是 `img/<分类>/<id>.jpg`；多图按 `-2` / `-3` 后缀往后排
 * （`小怪a` 两张：路线地图 + 传送指示；`禁传` 两张：V4.7 + 6.5 版）。
 *
 * **发图时仍然只看「文件在不在」**：缺哪张跳过哪张，一张都没有就走
 * 「占位图 + 同源文本」。所以补图不需要改这里的张数以外的任何东西。
 */
const imagePaths = (category, id, shots = 1) => {
  const base = `img/${category}/${id}`
  const total = Math.max(1, Math.trunc(Number(shots) || 1))
  if (total === 1) return [`${base}.jpg`]
  return Array.from({ length: total }, (_, i) => (i === 0 ? `${base}.jpg` : `${base}-${i + 1}.jpg`))
}

/**
 * 建词条：`[id, title, aliases?, note?, refresh?, shots?]` → 完整对象
 *
 * 第五段 `refresh` 只给肉类那几条用（同一个分类里刷新周期不一样），
 * 其余分类整批传 `options.refresh`；第六段 `shots` 是图片张数，默认 1。
 */
const build = (category, rows, { sub = "", refresh = "" } = {}) =>
  rows.map(([id, title, aliases = [], note = "", ownRefresh = "", shots = 1]) => ({
    id,
    title,
    category,
    sub,
    refresh: ownRefresh || refresh,
    aliases,
    note,
    images: imagePaths(category, id, shots),
  }))

/** 摩拉路线（`#萌新锄地指南` 的文字版就是这五条的 note） */
const MORA = build("mora", [
  ["mora-6", "-6", ["减6", "摩拉-6"], "上限型精英怪锄地路线【效率最高 收益平衡 入门推荐】"],
  ["mora-6v2", "+6V2", ["6v2", "加6v2", "+6v2"], "上限型精英怪锄地路线【收益和难度最高 萌新慎入】"],
  ["mora-6plus2", "6+2", ["6加2"], "上限型精英怪路线【收益和效率中等 不推荐萌新尝试】"],
  /** 两张：路线地图 + 传送指示 */
  ["mora-xiaoguai-a", "小怪a", ["小怪A"], "上限型非精英怪锄地路线A【理论上限最快 时间长】", "", 2],
  /** 两张：V4.7 + 6.5 版；「传奇原海」不并进来，它是独立的 `传原` 词条 */
  ["mora-jinzhuan", "禁传", ["禁传送"], "禁止传送的一种娱乐玩法【非常不推荐萌新尝试】", "", 2],
])

/** 普通怪物（每日上限 2000 只） */
const MONSTER = build(
  "monster",
  [
    ["hilichurl", "丘丘人", ["丘丘", "qq人"], "推荐：丘丘驮兽"],
    ["hilichurl-shooter", "丘丘射手", ["射手", "弓丘丘"]],
    ["hilichurl-shaman", "丘丘萨满", ["萨满"]],
    ["slime", "史莱姆", ["史莱母"]],
    ["whopperflower", "骗骗花", ["骗骗"]],
    ["fatui", "愚人众", ["愚人"]],
    ["treasure-hoarder", "盗宝团", ["盗宝"]],
    ["whopperfly", "蚊子", ["飞萤"]],
    ["nobushi", "刀镡", ["海乱鬼", "野伏众"]],
    ["specter", "飘浮灵", ["飘浮"]],
    ["fungus", "蕈兽", ["普蕈", "普通蕈兽"]],
    ["eremite", "镀金旅团", ["镀金"], "推荐：镀金驮"],
    ["ruin-machine", "发条", ["齿轮", "发条机关"]],
    ["aberrant", "原海", ["原海异种"]],
    ["legend-aberrant", "传原", ["传奇原海"]],
    ["saurian", "龙众", ["纳塔龙众"]],
    ["fairy", "肌生晶石的妖精", ["妖精"]],
    ["monster-beast", "异种合成魔兽", ["魔兽"]],
  ],
  { sub: "普通" },
)

/** 精英怪物（每日上限 400 只） */
const ELITE = build(
  "elite",
  [
    ["ruin-guard", "遗迹守卫", ["遗述"]],
    ["abyss-mage", "深渊法师", ["法师"]],
    ["abyss-herald", "使徒", ["深渊咏者", "深渊使徒"]],
    ["fatui-agent", "讨债人", ["债务处理人"]],
    ["electro-fungus", "雷火", ["雷火蕈兽", "雷火大蕈"]],
    ["riftwolf", "流血狗", ["兽境之狼"]],
    ["shadowy-husk", "空壳", ["黯色空壳"]],
    ["geovishap", "龙蜥", ["岩龙蜥", "深海龙蜥"]],
    ["ruin-drake", "龙兽", ["遗迹龙兽"]],
    ["primal-construct", "元能", ["元能构装体", "元能构造体"]],
    ["sacred-beast", "圣骸兽", ["圣骸"]],
    ["hilichurl-rogue", "丘丘游侠", ["游侠"]],
    ["rift-hound", "隙境", ["隙境原体"]],
    ["turbid", "浊水", ["浊水幻灵"]],
    ["fatui-operative", "役人", ["愚人众·役人"]],
    ["xuanwen", "玄文兽", ["玄文"]],
    ["golem", "魔像", ["魔像禁卫"]],
    ["avatar", "化身", ["大灵显化身"]],
    ["secret-source", "秘源机兵", ["机兵"]],
    ["lava", "熔岩", ["熔岩游像"]],
    ["deep-abyss", "深邃", ["深邃拟覆叶"]],
    ["weasel", "山鼬", ["炉壳山鼬"]],
    ["glowbeast", "蕴光灵兽", ["灵兽"]],
    ["wild-hunt", "狂猎", ["荒野狂猎"]],
    ["frostnight", "霜夜灵嗣", ["灵嗣"]],
    ["angler", "钓客", ["深黯钓客"]],
    ["warden", "守护者", ["辖域守护者"]],
    ["primal-array", "先驱秘源统辖阵列", ["月铁", "统辖阵列"]],
    ["treant", "树妖", ["荒野树妖"]],
    ["brute", "兽怪暴徒", ["暴徒"]],
    ["mindless-ice", "无智的凝冰体", ["冰心"]],
  ],
  { sub: "精英" },
)

/** 多种怪物综合路线 */
const COMBO = build(
  "combo",
  [
    ["combo-bow", "弓萨", ["丘丘射手丘丘萨满", "弓萨满"], "丘丘射手 + 丘丘萨满"],
    ["combo-dragon-whistle", "龙哨", ["纳塔龙众部族武士"], "纳塔龙众 + 部族武士"],
    ["combo-patrol", "特巡", ["愚人众特辖队巡陆艇"], "愚人众特辖队 + 巡陆艇"],
    ["combo-yaomo", "妖魔", ["妖精魔兽"], "肌生晶石的妖精 + 异种合成魔兽"],
    /**
     * 下面七条来自 `#锄地挖矿指令` 原图的「多种怪物综合路线」一栏。
     * **括号里的组合照原文逐字抄**：图上给的是简称连写（如「丘丘王遗迹重机龙蜥」），
     * 不拆成 `A + B`——拆错了比不拆更糟。
     */
    ["combo-qiu-bao-xi", "丘宝蜥", [], "丘丘王遗迹重机龙蜥"],
    ["combo-jing-tao-ying", "镜讨萤", [], "镜女讨债人萤术士"],
    ["combo-you-sheng", "游圣", [], "游侠圣骸兽"],
    ["combo-you-long-sheng", "游龙圣", [], "游侠龙兽圣骸兽"],
    ["combo-rong-xian-mi", "熔显秘", [], "熔岩秘源化身"],
    ["combo-kuang-shuang-yun", "狂霜蕴", [], "狂猎霜夜蕴光"],
    ["combo-huang-shou", "荒兽", [], "荒野树妖兽怪暴徒"],
  ],
  { sub: "综合" },
)

/** 肉类 */
const MEAT = build("meat", [
  ["meat-beast", "兽肉", ["兽肉三连"], "三连路线", "12h"],
  ["meat-bird", "禽肉", ["禽肉三连"], "须弥禽肉 / 1-2 禽肉", "12h"],
  ["meat-fish", "鱼肉", ["鱼肉三连"], "三连 / 二连", "12h"],
  ["meat-mystery", "神秘肉", [], "", "12h"],
  ["meat-boar-truck", "猪车冻肉", ["冻肉"], ""],
  ["meat-pack", "大驮兽", ["36大驮兽", "灭绝驮兽"], ""],
  ["meat-all", "肉类四合一", ["四合一"], "兽肉 + 鱼肉 + 禽肉 + 神秘肉 + 镀金 + 愚人众 + 丘丘人"],
  ["meat-gilded", "镀金驮", ["镀金驮兽"], "含镀金旅团材料"],
  ["meat-hilichurl", "丘丘驮兽", ["丘丘人驮兽"], "含丘丘人材料"],
])

/** 矿物（收益共享，无每日上限） */
const ORE = build("ore", [
  ["ore-rich", "富矿", ["富矿路线"], "水晶 + 紫晶 + 萃凝晶 + 魔晶"],
  ["ore-fast", "速矿", ["速矿路线"], "水晶 + 紫晶 + 萃凝晶 + 魔晶，用时更短"],
  ["ore-fine", "精矿", ["精矿路线"], "水晶 + 萃凝晶 + 虹滴晶 + 魔晶"],
  ["ore-crystal", "水晶矿", ["水晶"]],
  ["ore-amethyst", "紫晶", ["紫晶矿"]],
  ["ore-condessence", "萃凝晶", ["萃凝晶矿"]],
  ["ore-rainbow", "虹滴晶", ["虹滴晶矿"]],
  ["ore-iron", "铁块", ["铁矿"]],
  ["ore-white-iron", "白铁块", ["白铁矿"]],
  ["ore-electro-crystal", "电气水晶", ["电气"]],
])

/** 采集：12 小时刷新 */
const GATHER_12H = build(
  "gather",
  [
    ["gather-frog", "青蛙", ["蛙"]],
    ["gather-butterfly", "晶蝶", ["蝴蝶"]],
    ["gather-lizard-tail", "蜥蜴尾巴", ["蜥蜴"]],
    ["gather-crab", "螃蟹", ["蟹"]],
    ["gather-glow-marrow", "发光髓", ["髓"]],
    ["gather-eel", "鳗肉", ["鳗鱼"]],
    ["gather-boar", "蕈猪", ["蕈猪肉"]],
    ["gather-hilichurl-herder", "丘丘驮兽（采集）", ["驮兽"], "与肉类分类中的「丘丘驮兽」为同一种敌人，此处提供的是采集路线"],
  ],
  { refresh: "12h" },
)

/** 采集：每日 0 点刷新 */
const GATHER_DAILY = build(
  "gather",
  [
    ["gather-bird-egg", "鸟蛋", ["蛋"]],
    ["gather-sweet-flower", "甜甜花", ["甜花"]],
    ["gather-berry", "树莓", ["莓"]],
    ["gather-mint", "薄荷"],
    ["gather-matsutake", "松茸"],
    ["gather-pinecone", "松果"],
    ["gather-sunsettia", "日落果", ["日落"]],
    ["gather-carrot-radish", "胡萝卜与白萝卜", ["胡萝卜", "白萝卜", "萝卜"]],
    ["gather-goldfish-weed", "金鱼草", ["金鱼"]],
    ["gather-apple", "苹果"],
    ["gather-mushroom", "蘑菇"],
    ["gather-lotus", "莲蓬", ["莲花"]],
    ["gather-horsetail", "马尾", ["马尾草"]],
    ["gather-luminous-jade", "鳅鳅宝玉", ["鳅鳅"]],
    ["gather-bamboo", "竹笋", ["竹"]],
    ["gather-eggplant", "堇瓜", ["瓜"]],
    ["gather-seagrass", "海草", ["海藻"]],
    ["gather-sumeru-rose", "须弥蔷薇", ["蔷薇"]],
    ["gather-peach", "墩墩桃", ["墩桃"]],
    ["gather-spice", "香辛果", ["香料"]],
    ["gather-date", "枣椰", ["枣"]],
    ["gather-algae", "沙藻", ["藻"]],
    ["gather-jasmine", "茉洁草", ["茉洁"]],
    ["gather-bubble-orange", "泡泡桔", ["泡泡橘"]],
    ["gather-granule", "颗粒果", ["颗粒"]],
    ["gather-clear-crystal", "澄晶石", ["澄晶"]],
    ["gather-ember-flower", "烬芯花", ["烬芯"]],
    ["gather-bitter-seed", "苦种", ["苦种子"]],
    ["gather-white-fruit", "白灵果", ["白灵"]],
    ["gather-summer-oak", "夏槲果", ["夏槲"]],
    ["gather-cold-stone", "寒涌石", ["寒涌"]],
    ["gather-night-flower", "宿影花", ["宿影"]],
    ["gather-ice-currant", "冰醋栗", ["醋栗"]],
    ["gather-red-beet", "红甜菜", ["甜菜"]],
    ["gather-ice-star", "冰星果", ["冰星"]],
    ["gather-snowball", "雪球花", ["雪球"]],
    ["gather-glow-fluor", "幽光萤石", ["萤石"]],
    ["gather-cage-acid", "笼酸浆", ["酸浆"]],
  ],
  { refresh: "daily0" },
)

/** 采集：46 小时刷新（特产） */
const GATHER_SPECIALTY = build(
  "gather",
  [
    ["gather-nichang-flower", "霓裳花", ["霓裳"], "璃月"],
    ["gather-glaze-lily", "琉璃百合", ["百合"], "璃月"],
    ["gather-crystal-marrow", "晶化骨髓", ["骨髓"], "稻妻"],
    ["gather-blaze-daisy", "灼灼彩菊", ["彩菊"], "纳塔"],
    ["gather-cloudleaf", "云岩裂叶", ["裂叶"], "纳塔"],
    ["gather-sulfur-ore", "琉鳞石矿", ["琉鳞石"], "纳塔"],
    ["gather-frost-bloom", "霜盏花", ["霜盏"], "挪德卡莱"],
    ["gather-portable-bearing", "便携轴承", ["轴承"], "挪德卡莱"],
    ["gather-moon-tear", "凝月泪滴", ["月泪滴", "泪滴"], "挪德卡莱"],
    ["gather-frost-fairy", "霜仙花", ["霜仙"], "至冬"],
    ["gather-specialty-generic", "其他特产", ["特产", "其余特产"], "未列出的特产同样 46 小时刷新"],
  ],
  { refresh: "46h" },
)

/** 采集：24 小时刷新（调查点） */
const GATHER_24H = build(
  "gather",
  [
    ["gather-artifact-fodder", "圣遗物", ["狗粮", "圣遗物狗粮"], "调查点，24 小时刷新"],
    ["gather-capsule-jar", "胶囊罐", ["罐子", "胶囊"], "调查点，24 小时刷新"],
    ["gather-jade-tea", "沉玉仙茗", ["仙茗", "沉玉"], "调查点，24 小时刷新"],
    ["gather-wind-flower", "风息花", ["风息"], "调查点，24 小时刷新"],
  ],
  { refresh: "24h" },
)

/** 采集：经过 2 次 0 点刷新 */
const GATHER_TWICE = build(
  "gather",
  [
    ["gather-flame-flower", "烈焰花", ["烈焰"]],
    ["gather-mist-flower", "冰雾花", ["冰雾"]],
  ],
  { refresh: "twice0" },
)

/** 常用料理路线 */
const COOK = build("cook", [
  ["cook-water-potion", "水伤药", ["激流精油", "精油"], "激流精油的材料路线"],
  ["cook-gilded-pot", "镀金锅", ["锅"], ""],
  ["cook-lotus-egg", "莲子禽蛋羹", ["禽蛋羹", "莲子羹"], ""],
  ["cook-rainforest-salad", "雨林沙拉", ["沙拉"], ""],
])

/** 数据参考 */
const DATA = build("data", [
  ["data-graduation", "毕业进度", ["毕业"]],
  ["data-hp", "血量", ["生命值", "HP"]],
  ["data-drop-rate", "掉率", ["掉落率"]],
  ["data-level-rate", "等级掉率比例", ["等级掉率"]],
  ["data-mora-stat", "摩拉掉落统计", ["摩拉统计"]],
  ["data-cook-recommend", "料理推荐", ["推荐料理"]],
  ["data-special-cook", "特殊料理出率", ["特殊料理"]],
])

/** 全部词条（顺序：分类顺序 → 组内顺序） */
export const ENTRIES = [
  ...MORA,
  ...MONSTER,
  ...ELITE,
  ...COMBO,
  ...MEAT,
  ...ORE,
  ...GATHER_12H,
  ...GATHER_DAILY,
  ...GATHER_SPECIALTY,
  ...GATHER_24H,
  ...GATHER_TWICE,
  ...COOK,
  ...DATA,
]

/** 按分类取词条（总览图与文本回退用） */
export const entriesOf = category => ENTRIES.filter(e => e.category === category)

/** 按刷新周期取词条（单人采集总览用） */
export const entriesByRefresh = refresh => ENTRIES.filter(e => e.refresh === refresh)
