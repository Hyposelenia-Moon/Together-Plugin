/**
 * 插件级常量：名字、命令表与正则、路径、上限
 *
 * 这里是**唯一来源**：app 只引用 `REG.<key>`，帮助图只引用 `COMMANDS`，
 * 测试断言两者与实际挂上的规则一致（见 test/smoke-imports.test.mjs）。
 */
import fs from "node:fs"
import path from "node:path"

export const PLUGIN = "Together-Plugin"
export const PLUGIN_TITLE = "联机 · 路线 · 生日 · 周报"
export const PLUGIN_DSC = "联机组队、路线查询、生日与周年、群周报"
/**
 * 模块命令统一优先级：**排在所有外部插件之前**（数字越小越先跑）
 *
 * 0.7.0 起从 4000 压到 -200000，起因是实测被 Meta-Plugin 抢走：
 * `#萌新锄地指南` 命中它的 `CODEX_SUFFIX_RULE`（`…(?:攻略|指南)` 后缀式），
 * 它用 `PREEMPT_PRIORITY = -100000` 抢占，日志里表现为
 * `[#萌新锄地指南][Meta攻略(handleSuffix)] → [Meta] 没有「萌新锄地」的攻略数据`。
 *
 * 现有竞争者（框架 `loader.js:124` 按 priority 升序派发，命中后 `return`）：
 *   Axiu 抽卡记录 -1000000（`^#更新抽卡记录$` 等，与我们的命令不重叠）
 *   Meta 攻略 / 帮助 -100000（后缀式 `攻略|指南`、`#攻略帮助`）
 *   Atlas 快捷入口 -99999（`#<角色><图鉴|天赋|命座|…>` 后缀式）
 *   miao 查询类 50、Atlas 兜底 `^#(.+)$` 10000
 *
 * 取 -200000 而不是「刚好压过 -100000」的 -100001：留一档余量，
 * 免得上游哪天再把 Meta 往前挪。**我们全部正则都是 `^#…$` 整串锚定**，
 * 压到最前也不会误吃别人的命令；模块关闭时仍 `return false` 放行。
 */
export const PRIORITY = -200000

/**
 * 更新简写的优先级（比模块命令再靠前一档）
 *
 * `#联机更新` 的竞争者同样是 Atlas 的 `^#(.+)$` 兜底（默认 10000）。更新是运维命令，
 * 一旦排在别人后面，症状是「发出去没反应」——消息被接住又不认识，比「抢了别人的命令」
 * 难查得多。所以比模块命令再靠前 1000，保持「运维最优先」的语义。
 */
export const UPDATE_PRIORITY = -201000

/** 插件根目录（components/ 的上一层） */
export const pluginRoot = path.resolve(import.meta.dirname, "..")

/**
 * 协议级上限：写进数据格式或模板结构，不做成配置项
 *
 * 与 config 的区别：这些改了会让**已有数据**读不出来（比如候选环长度、sent 上限），
 * 所以不给锅巴开关。
 */
export const LIMITS = {
  /** data/coop 的 recent 保留条数 */
  recentMax: 20,
  /** stats.goals 保留的目标种类 */
  goalsTop: 5,
  /** 周报候选环：只存 id/qq/时间/长度/被回复数，不存正文 */
  msgRingMax: 1500,
  /** birthday.sent 每天最多记多少条 */
  sentMaxPerDay: 100,
  /** 周报单条消息计入的字符上限 */
  charsPerMsgMax: 500,
  /** 高能片段取前几条 */
  highlightTop: 3,
  /** 高能片段原文截断长度 */
  highlightLen: 24,
  /** #生日 列表最多几行 */
  birthdayListMax: 10,
  /** 群级锁等待上限（毫秒） */
  lockWaitMs: 10000,
  /** 周报内存计数落盘间隔（毫秒） */
  flushIntervalMs: 60000,
  /** 头像缓存上限（条）与单张超时（毫秒），§11.2 */
  avatarCacheMax: 500,
  avatarTimeoutMs: 5000,
}

/**
 * 整页元素底（§11.6.2）
 *
 * 联机与周报没有元素语义，固定 hydro —— miao `common/layout/default.html` 的兜底元素
 * 就是 hydro（深蓝星空），三个模块视觉统一。生日贺卡按角色元素走，另行覆盖。
 */
export const DEFAULT_ELEM = "hydro"

/**
 * 命令表
 *
 * - `reg` 是正则的**唯一来源**，app 的 rule 直接引用 `REG[key]`
 * - `app` 决定这条命令挂在哪个 app 文件上，测试据此核对「声明的都挂上了」
 * - `module` 决定帮助图把它归到哪一组，以及模块开关管不管它
 *   （**显式写出来**：早先是按 key 前缀猜的，路线命令前缀猜不出来，
 *   而猜错的后果是命令被静默算进「群周报」那一组）
 * - `ready` 标记本版本是否已实现：帮助图只列 `ready` 的，避免宣传还没做的命令
 * - `help: false` 表示**不进帮助图**但命令照常可用（路线查询这类「发出去给二级内容」的入口）
 * - **顺序即 app 内 rule 的顺序**：`#组队结束` / `#组队解散` 必须排在 `#组队` 之前，
 *   否则 `#组队` 的正则会先把它们吃掉（框架按 rule 数组顺序匹配）
 */
export const COMMANDS = [
  {
    key: "coopFinish",
    module: "coop",
    cmd: "#组队结束 <编号>",
    app: "coop",
    who: "发起人 / 管理",
    out: "文本",
    ready: true,
    reg: /^#组队结束\s*(\d+)?$/,
    desc: "正常收车，计入 recent 与 stats",
  },
  {
    key: "coopDissolve",
    module: "coop",
    cmd: "#组队解散 <编号>",
    app: "coop",
    who: "发起人 / 管理",
    out: "文本",
    ready: true,
    reg: /^#组队解散\s*(\d+)?$/,
    desc: "直接解散，只记 recent，不计 stats",
  },
  {
    key: "coopBoard",
    module: "coop",
    cmd: "#组队 [目标] [时间]",
    app: "coop",
    who: "所有人",
    out: "图 / 文本",
    ready: true,
    reg: /^#组队(?:\s+(.+))?$/,
    desc: "不带参数看本群队伍；带参数立即发起或预约发起",
  },
  {
    key: "coopJoin",
    module: "coop",
    cmd: "#上车 [编号]",
    app: "coop",
    who: "所有人",
    out: "文本",
    ready: true,
    reg: /^#上车\s*(\d+)?$/,
    desc: "加入队伍；不编号时进唯一进行中的车",
  },
  {
    key: "coopLeave",
    module: "coop",
    cmd: "#下车 [编号]",
    app: "coop",
    who: "所有人",
    out: "文本",
    ready: true,
    reg: /^#下车\s*(\d+)?$/,
    desc: "退出队伍；不编号时退自己所在的唯一一队",
  },
  {
    key: "routeMenu",
    module: "route",
    cmd: "#锄地指令",
    app: "route",
    who: "所有人",
    out: "图 / 文本",
    ready: true,
    reg: /^#锄地指令$/,
    desc: "五条入口与词条分类的总菜单",
  },
  {
    key: "routeQuery",
    module: "route",
    cmd: "#路线 <词条>",
    app: "route",
    who: "所有人",
    out: "图 / 文本",
    ready: true,
    /** 词条查询是三级入口，总帮助页只留 #锄地指令，这条不占位置 */
    help: false,
    reg: /^#路线(?:\s+(.+))?$/,
    desc: "按词条查路线图；不带参数给查询引导",
  },
  {
    key: "routeLimits",
    module: "route",
    cmd: "#上限与刷新",
    app: "route",
    who: "所有人",
    out: "图 / 文本",
    ready: true,
    /** 三级入口：从 #锄地指令 的菜单图进来，不占总帮助页的位置 */
    help: false,
    reg: /^#上限与刷新$/,
    desc: "每日获取上限、背包上限与材料刷新时间",
  },
  {
    key: "routeMining",
    module: "route",
    cmd: "#锄地挖矿指令",
    app: "route",
    who: "所有人",
    out: "图 / 文本",
    ready: true,
    help: false,
    reg: /^#锄地挖矿指令$/,
    desc: "怪物、肉类、矿物的全部可查词条",
  },
  {
    key: "routeGather",
    module: "route",
    cmd: "#单人采集指令",
    app: "route",
    who: "所有人",
    out: "图 / 文本",
    ready: true,
    help: false,
    reg: /^#单人采集指令$/,
    desc: "按刷新周期排列的单人采集物",
  },
  {
    key: "routeStarter",
    module: "route",
    cmd: "#萌新锄地指南",
    app: "route",
    who: "所有人",
    out: "图 / 文本",
    ready: true,
    help: false,
    reg: /^#萌新锄地指南$/,
    desc: "路线名（-6 / +6V2 / 6+2 / 小怪a / 禁传 / 富矿 / 速矿）的含义",
  },
  {
    key: "routeTips",
    module: "route",
    cmd: "#锄地技巧收录整合",
    app: "route",
    who: "所有人",
    out: "文本",
    ready: true,
    help: false,
    reg: /^#锄地技巧收录整合$/,
    desc: "锄地技巧与冷知识合集的文档链接",
  },
  {
    key: "routeSwitch",
    module: "route",
    cmd: "#路线开关",
    app: "admin",
    who: "master",
    out: "文本",
    ready: true,
    reg: /^#路线开关$/,
    desc: "切换本群路线查询开关",
  },
  {
    key: "helpSelf",
    module: "meta",
    cmd: "#联机帮助",
    app: "help",
    who: "所有人",
    out: "图",
    ready: true,
    reg: /^#联机帮助$/,
    desc: "帮助图（全部命令一页）",
  },
  {
    key: "coopSwitch",
    module: "coop",
    cmd: "#组队开关",
    app: "admin",
    who: "master",
    out: "文本",
    ready: true,
    reg: /^#组队开关$/,
    desc: "切换本群联机模块开关",
  },
  {
    key: "birthdaySwitch",
    module: "birthday",
    cmd: "#生日开关",
    app: "admin",
    who: "master",
    out: "文本",
    ready: true,
    reg: /^#生日开关$/,
    desc: "切换本群生日模块开关",
  },
  {
    key: "birthdayList",
    module: "birthday",
    cmd: "#生日 [日期 | 删除]",
    app: "birthday",
    who: "所有人",
    out: "文本",
    ready: true,
    reg: /^#生日(?:\s+(.+))?$/,
    desc: "不带参数看最近的日子（最多 10 行）；带日期登记，带「删除」清除",
  },
  {
    key: "founding",
    module: "birthday",
    cmd: "#建群日 <YYYY-MM-DD>",
    app: "birthday",
    who: "master",
    out: "文本",
    ready: true,
    reg: /^#建群日\s+(\d{4}-\d{2}-\d{2})$/,
    desc: "设置本群建群日，决定建群周年",
  },
  {
    key: "reportShow",
    module: "report",
    cmd: "#周报",
    app: "report",
    who: "所有人",
    out: "图",
    ready: true,
    reg: /^#周报$/,
    desc: "最近一个完整周的群周报",
  },
  {
    key: "reportSwitch",
    module: "report",
    cmd: "#周报开关",
    app: "admin",
    who: "master",
    out: "文本",
    ready: true,
    reg: /^#周报开关$/,
    desc: "切换本群周报采集与发送",
  },
  {
    key: "updateSelf",
    module: "meta",
    cmd: "#联机更新",
    app: "update",
    who: "master",
    out: "文本",
    ready: true,
    /**
     * 只有一种写法：`#联机更新`。
     *
     * **不能写成 `#更新联机`**（0.6.1 改）：MCSM-Plugin 的 `apps/restart.js`
     * 有一条 `^#(安?静)?(强制)?更新` 的 accept 前缀规则，命中就 `return 'return'`
     * 吞掉整条消息；它再从消息里抠插件名，抠出「联机」后查不到目录，静默 `return false`。
     * 把「更新」挪到后面，就落不进那个前缀了。
     *
     * 也**不保留旧名兼容**：旧名在装了 MCSM 的机器上本来就发不出效果，
     * 留着只会让人以为命令还在。
     */
    reg: /^#联机更新$/,
    desc: "更新本插件（转发给框架的 #更新Together-Plugin）",
  },
]

/** key → 正则，app 的 rule 只引用这里 */
export const REG = Object.fromEntries(COMMANDS.map(c => [c.key, c.reg]))

/** 本版本已经能用的命令（帮助图与测试都以此为准） */
export const READY_COMMANDS = COMMANDS.filter(c => c.ready)

/** 各模块的固定键，state.json 与开关命令共用（顺序即开关命令回执里的列举顺序） */
export const MODULES = ["coop", "route", "birthday", "report"]

export const MODULE_TITLES = { coop: "联机", route: "路线", birthday: "生日", report: "周报" }

/**
 * miao 资源根目录（绝对路径）
 *
 * 三级兜底：环境变量 `TOGETHER_BOT_ROOT` → 插件根下的 `test/.bot-root` 文件
 * → 按插件自己的位置推 bot 根（`<bot>/plugins/<插件>`）→ cwd。
 * 只读引用，不复制资源（设计文档 D8）。
 *
 * 后两级是为**独立 checkout**（不在 `<bot根>/plugins/` 下开发）留的：
 * 那种布局下按位置推不出来，只能显式告诉它 bot 在哪。
 * `test/.bot-root` 是本机路径，已 gitignore，不随仓库分发。
 */
export const botRoot = () => {
  const explicit = String(process.env.TOGETHER_BOT_ROOT ?? "").trim()
  if (explicit) return explicit

  try {
    const hint = fs.readFileSync(path.join(pluginRoot, "test", ".bot-root"), "utf8").trim()
    if (hint) return hint
  } catch {
    /** 没有提示文件就走下一级 */
  }

  const pluginsDir = path.dirname(pluginRoot)
  return path.basename(pluginsDir) === "plugins" ? path.dirname(pluginsDir) : process.cwd()
}

export const miaoResDir = () => path.join(botRoot(), "plugins", "miao-plugin", "resources")
