/**
 * 联机模块的固定文案
 *
 * 单独一份是为了让 `view.js` 与 `text.js` 引用**同一句**引导语，
 * 不至于图里一套、文本里另一套。
 */

/** 空状态引导（列表图与文本回退共用） */
export const EMPTY_BOARD_TIP = "本群暂无进行中的队伍。发送 #组队 周本 可发起第一队。"

/** 列表图底部提示 */
export const BOARD_TIP = "发送 #组队 <目标> 发起 · #联机帮助 查看全部"

/** 群级锁超时（§5.5 / §13） */
export const LOCK_TIMEOUT_TEXT = "操作过于频繁，请稍后再试。"

/** 只有 master 或管理能做的动作被普通人触发时的提示 */
export const NEED_OWNER_OR_ADMIN = "仅发起人或管理员可执行该操作。"
