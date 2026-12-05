/**
 * 插件级常量：名字、命令表与正则、路径、上限
 *
 * 这里是**唯一来源**：app 只引用 `REG.<key>`，帮助图只引用 `COMMANDS`，
 * 测试断言两者与实际挂上的规则一致（见 test/smoke-imports.test.mjs）。
 */
import path from "node:path"

export const PLUGIN = "Together-Plugin"
export const PLUGIN_TITLE = "联机 · 生日 · 周报"
export const PLUGIN_DSC = "联机组队、生日与周年、群周报"
/** 三条模块命令统一优先级：比 miao 低，不抢它的命令 */
export const PRIORITY = 4000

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
  /** miao 版心缩放 */
  renderScale: 1.4,
}

/**
 * 命令表
 *
 * - `reg` 是正则的**唯一来源**，app 的 rule 直接引用 `REG[key]`
 * - `app` 决定这条命令挂在哪个 app 文件上，测试据此核对「声明的都挂上了」
 * - `ready` 标记本版本是否已实现：帮助图只列 `ready` 的，避免宣传还没做的命令
 * - **顺序即 app 内 rule 的顺序**：`#组队结束` / `#组队解散` 必须排在 `#组队` 之前，
 *   否则 `#组队` 的正则会先把它们吃掉（框架按 rule 数组顺序匹配）
 */
export const COMMANDS = [
  {
    key: "coopFinish",
    cmd: "#组队结束 <编号>",
    app: "coop",
    who: "发起人 / 管理",
    out: "文本",
    ready: false,
    reg: /^#组队结束\s*(\d+)?$/,
    desc: "正常收车，计入 recent 与 stats",
  },
  {
    key: "coopDissolve",
    cmd: "#组队解散 <编号>",
    app: "coop",
    who: "发起人 / 管理",
    out: "文本",
    ready: false,
    reg: /^#组队解散\s*(\d+)?$/,
    desc: "直接解散，不计入 recent / stats",
  },
  {
    key: "coopBoard",
    cmd: "#组队 [目标] [时间]",
    app: "coop",
    who: "所有人",
    out: "图 / 文本",
    ready: false,
    reg: /^#组队(?:\s+(.+))?$/,
    desc: "不带参数看本群队伍；带参数立即发起或预约发起",
  },
  {
    key: "coopJoin",
    cmd: "#上车 [编号]",
    app: "coop",
    who: "所有人",
    out: "文本",
    ready: false,
    reg: /^#上车\s*(\d+)?$/,
    desc: "加入队伍；不编号时进唯一进行中的车",
  },
  {
    key: "coopLeave",
    cmd: "#下车 [编号]",
    app: "coop",
    who: "所有人",
    out: "文本",
    ready: false,
    reg: /^#下车\s*(\d+)?$/,
    desc: "退出队伍；不编号时退自己所在的唯一一队",
  },
  {
    key: "coopHelp",
    cmd: "#组队帮助",
    app: "help",
    who: "所有人",
    out: "图",
    ready: true,
    reg: /^#组队帮助$/,
    desc: "帮助图（联机页）",
  },
  {
    key: "coopSwitch",
    cmd: "#组队开关",
    app: "admin",
    who: "master",
    out: "文本",
    ready: true,
    reg: /^#组队开关$/,
    desc: "切换本群联机模块开关",
  },
  {
    key: "birthdayHelp",
    cmd: "#生日帮助",
    app: "help",
    who: "所有人",
    out: "图",
    ready: true,
    reg: /^#生日帮助$/,
    desc: "帮助图（生日页）",
  },
  {
    key: "birthdaySwitch",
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
    cmd: "#生日 [日期 | 删除]",
    app: "birthday",
    who: "所有人",
    out: "文本",
    ready: false,
    reg: /^#生日(?:\s+(.+))?$/,
    desc: "不带参数看本月与下月；带日期登记，带「删除」清除",
  },
  {
    key: "founding",
    cmd: "#建群日 <YYYY-MM-DD>",
    app: "birthday",
    who: "master",
    out: "文本",
    ready: false,
    reg: /^#建群日\s+(\d{4}-\d{2}-\d{2})$/,
    desc: "设置本群建群日，决定建群周年",
  },
  {
    key: "reportShow",
    cmd: "#周报",
    app: "report",
    who: "所有人",
    out: "图",
    ready: false,
    reg: /^#周报$/,
    desc: "最近一个完整周的群周报",
  },
  {
    key: "reportSwitch",
    cmd: "#周报开关",
    app: "admin",
    who: "master",
    out: "文本",
    ready: true,
    reg: /^#周报开关$/,
    desc: "切换本群周报采集与发送",
  },
]

/** key → 正则，app 的 rule 只引用这里 */
export const REG = Object.fromEntries(COMMANDS.map(c => [c.key, c.reg]))

/** 本版本已经能用的命令（帮助图与测试都以此为准） */
export const READY_COMMANDS = COMMANDS.filter(c => c.ready)

/** 三个模块的固定键，state.json 与开关命令共用 */
export const MODULES = ["coop", "birthday", "report"]

export const MODULE_TITLES = { coop: "联机", birthday: "生日", report: "周报" }

/**
 * miao 资源根目录（绝对路径）
 *
 * 优先按插件自己的位置推 bot 根（`<bot>/plugins/<插件>`），推不出来再退回 cwd。
 * 只读引用，不复制资源（设计文档 D8）。
 */
export const botRoot = () => {
  const pluginsDir = path.dirname(pluginRoot)
  return path.basename(pluginsDir) === "plugins" ? path.dirname(pluginsDir) : process.cwd()
}

export const miaoResDir = () => path.join(botRoot(), "plugins", "miao-plugin", "resources")
