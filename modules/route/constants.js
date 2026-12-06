/**
 * 路线模块的固定文案
 *
 * 只放「多处共用」的句子：`text.js` 拼文本回退、`index.js` 判降级都要用同一份，
 * 写在两处迟早会漂。单处使用的长文案留在 `text.js` 里。
 */

/** 私聊里发路线命令时的提示（与联机/生日口径一致） */
export const NEED_GROUP_TEXT = "这条命令要在群里用~"

/** 图还没补上 / 发图失败时的说明（`entryFallbackText` 与总览命令共用） */
export const MISSING_IMAGE_TEXT = "这张图暂缺，稍后补上。"
/** 词条查询的通配提示：每处文本回退都会带一句「怎么查」 */
export const QUERY_TIP = "发 #路线 <词条> 查具体路线~"

/** 词条表命令名（候选过多、没查到时都指向它） */
export const CATALOG_CMD = "#锄地挖矿指令"

/** 菜单图（`#锄地指令`）的触发命令：帮助页与文本回退都指向它 */
export const MENU_CMD = "#锄地指令"

/** 菜单图底部的一句话：分类只是索引，真正查词条走 `#路线` */
export const MENU_TIP = "查具体路线：发 #路线 <词条>，例：#路线 丘丘人"
