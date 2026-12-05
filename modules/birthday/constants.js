/**
 * 生日模块的固定文案与上限
 *
 * 与联机模块同构：文案单独一份，`view.js`（贺卡）与 `text.js`（回执）引用同一句，
 * 不至于图里一套、文本里另一套。
 */

/** 空状态引导（`#生日` 列表与文本回退共用） */
export const EMPTY_LIST_TIP = "本群还没有登记生日，发 #生日 3-14 试试~"

/** 列表底部提示 */
export const LIST_TIP = "发 #生日 3-14 登记你的生日 · #联机帮助 查看全部"

/** 群级锁超时（§5.5 / §13） */
export const LOCK_TIMEOUT_TEXT = "操作太频繁，请稍后再试~"

/**
 * 贺卡底部提示（§9.5：立绘是随机祝福角色，不代表寿星本人）
 *
 * 不写插件名 —— 页脚 `copyright` 已经有了，重复一遍只是噪音。
 */
export const CARD_TIP = "立绘为随机祝福角色，不代表本人 · #联机帮助 查看全部"

/** 三类日子的键，与数据里的 `type` 一一对应（§9.1） */
export const DAY_TYPES = {
  birthday: "birthday",
  join: "join",
  founding: "founding",
}

/** 主标题：同一天有多种日子时取**优先级最高**的那个（生日 > 入群 > 建群） */
export const DAY_TITLES = {
  birthday: "生日快乐",
  join: "入群纪念",
  founding: "建群纪念",
}

/** 同一天既过生日又入群满年时的副行（§9.3） */
export const SECONDARY_TITLES = {
  join: "也是入群 {years} 周年",
  founding: "也是建群 {years} 周年",
}

/** 一人一天只发一张卡；同日超过这个人数就合并成一张列表卡（§7.6） */
export const MERGE_THRESHOLD = 3

/** `sent` 里每天最多记多少条（§5.2），超出说明有人手动刷，直接截断 */
export const SENT_MAX_PER_DAY = 100

/** 列表最多几行（§9.2） */
export const LIST_MAX = 10

/**
 * 立绘候选池的缓存时长
 *
 * 目录扫描要 readdir 97 个目录，不能每张卡都扫一次；
 * 但 miao 更新角色后要能感知，所以给个 10 分钟而不是永久缓存。
 */
export const POOL_TTL_MS = 10 * 60 * 1000

/** 取立绘元素底失败时的兜底（§9.4） */
export const FALLBACK_ELEM = "hydro"
