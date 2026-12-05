/**
 * 联机模块的固定文案
 *
 * 单独一份是为了让 `view.js` 与 `text.js` 引用**同一句**引导语，
 * 不至于图里一套、文本里另一套。
 */

/** 空状态引导（列表图与文本回退共用） */
export const EMPTY_BOARD_TIP = "这个群还没有队伍，发 #组队 周本 开第一车~"

/** 列表图底部提示 */
export const BOARD_TIP = "发 #组队 <目标> 开车 · #联机帮助 查看全部"

/** 群级锁超时（§5.5 / §13） */
export const LOCK_TIMEOUT_TEXT = "操作太频繁，请稍后再试~"

/** 只有 master 或管理能做的动作被普通人触发时的提示 */
export const NEED_OWNER_OR_ADMIN = "只有发起人或管理能操作这队~"
