/**
 * 路线菜单的 view model（`#锄地指令` 那张图）
 *
 * 与 `coop/view.js` / `birthday/view.js` / `report/view.js` 同构：**只组装数据**，
 * 不拼 HTML、不看配置、不做文案判断（句子在 `text.js`，固定串在 `constants.js`）。
 *
 * 菜单只列「五条入口 + 九个分类」，**不列 151 条词条**：全列出来会有 3000px 高，
 * 而且词条本来就该走 `#路线 <词条>` 一条条查（设计文档 §16.3 的三级结构）。
 */
import { BOARDS, CATEGORIES, ENTRIES, entriesOf } from "./catalog.js"
import { MENU_TIP } from "./constants.js"

/** 五条入口在菜单里的顺序（与帮助页、`apps/route.js` 的 rule 顺序一致） */
const BOARD_KEYS = ["limits", "mining", "gather", "starter", "tips"]

/**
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
      /** 只有技巧整合是纯文本，其余四条都有图 */
      out: board.images?.length ? "图 / 文本" : "文本",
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
