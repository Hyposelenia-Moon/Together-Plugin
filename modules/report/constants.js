/**
 * 周报模块的固定文案与口径
 *
 * 与 `modules/coop/constants.js` 同一用途：让 `view.js` 与 `text.js` 引用**同一句**话，
 * 不至于图里一套、文本回退里另一套。
 */

/** 数据不足（总条数 < minMessages）：不出图，回这句（§10.1 / §13） */
export const QUIET_TIP = "这周群里有点安静，下周再报~"

/** 从来没采集过（连 current 都没有）：引导先聊两句 */
export const NO_DATA_TIP = "还没有采集到数据，先聊两句吧~ 发 #周报开关 可以开关采集。"

/** 群级锁超时（§5.5 / §13） */
export const LOCK_TIMEOUT_TEXT = "操作太频繁，请稍后再试~"

/** 周报图底部提示 */
export const WEEKLY_TIP = "发 #周报 随时查看 · #联机帮助 查看全部"

/** 高能片段原文取不到时的占位（§7.9 第 4 条：不重试） */
export const HIGHLIGHT_LOST = "（原文已取不到）"

/** 凌晨活跃的时段（含 0 点，不含 6 点），§10.2 */
export const LATE_HOURS = [0, 1, 2, 3, 4, 5]

/** 本周至今的标题后缀（§10.3） */
export const PARTIAL_SUFFIX = "（本周至今）"

/** 榜上超过这个人数才列头像（再多图会太长） */
export const RANK_AVATAR_MAX = 5
