/**
 * `#周报` —— 群周报入口
 *
 * 与其它 app 同构：只做「判模块开关、抽正则参数、把活交给 modules/report」。
 *
 * 额外职责（本插件里唯一一个）：**常驻监听群消息**（§7.7）。
 * 为什么放这里而不是 `index.js`：
 *   - `index.js` 每次热重载都会重新 import，监听器会**重复注册**，计数翻倍
 *   - 框架给插件类提供了正规的生命周期钩子：`init()` 里 `addCleanup(dispose)`，
 *     插件卸载 / 重载时框架自动调 `dispose`（`lib/plugins/loader.js` 的 `disposeInitializers`）
 * 所以这里 `init()` 注册、`addCleanup()` 注销，热重载不会漏。
 */
import { AppBase } from "../components/base.js"
import { PLUGIN_DSC, PLUGIN, PRIORITY, REG } from "../components/constants.js"
import { config, moduleEnabled } from "../components/config.js"
import { log } from "../components/logger.js"
import { readState } from "../components/state.js"
import * as report from "../modules/report/index.js"

/** 监听器句柄（dispose 时按它注销） */
let handler = null

export class TogetherReport extends AppBase {
  constructor() {
    super({
      name: PLUGIN,
      dsc: PLUGIN_DSC,
      event: "message",
      priority: PRIORITY,
      rule: [{ reg: REG.reportShow, fnc: "reportShow" }],
    })

    /**
     * 每小时整点跑一次（§6.4）
     *
     * 间隔正好 60 分钟，但周报的落盘要求是「每 60 秒」（§10.4），
     * 所以**另外挂一条每分钟的**，两条都指向 `reportSweep` —— 由它自己判断该做什么。
     * 这里不用 `setInterval`：热重载时定时器不会自己清掉，cron 由框架统一管。
     *
     * `log: false`：两条 cron 都会每分钟打「开始处理 / 完成」，控制台会被刷满。
     * 降到 debug 后仍可在 `log_level: debug` 下看到，失败由 `flush()` / `sweep()` 内部记录。
     */
    this.task = [
      { cron: "0 * * * * *", name: "周报落盘", fnc: this.reportFlush.bind(this), log: false },
      { cron: "0 0 * * * *", name: "周报结算", fnc: this.reportSweep.bind(this), log: false },
    ]
  }

  /**
   * 插件初始化：挂群消息监听（§7.7）
   *
   * 返回 `"return"` 会让框架放弃加载本插件，所以这里永远不返回它。
   */
  async init() {
    const Bot = globalThis.Bot
    if (typeof Bot?.on !== "function") {
      log("error", "[Together][report] 拿不到 Bot.on，周报采集不会工作")
      return
    }

    /** 全局关掉时干脆不挂监听（§10.5：不监听不计数不落盘） */
    if (config?.report?.enabled === false) return

    handler = e => {
      try {
        report.onMessage(e)
      } catch (err) {
        log("error", `[Together][report] 采集失败：${String(err?.message ?? err)}`)
      }
    }
    Bot.on("message.group", handler)

    /** 卸载 / 热重载时由框架调用，避免监听器越积越多 */
    this.addCleanup(() => {
      if (!handler) return
      if (typeof Bot.off === "function") Bot.off("message.group", handler)
      handler = null
    })
  }

  /** 本群周报模块是否开着（关着时静默放行给别的插件） */
  enabled() {
    return moduleEnabled(readState(), this.groupId, "report") && Boolean(config?.report?.enabled)
  }

  /** `#周报`：最近一个完整周 */
  async reportShow() {
    if (!this.enabled()) return false
    return this.safe(() => report.show(this, this.e, { daysOf: this.daysOf() }))
  }

  /**
   * 「本周日子」由**这里**从生日模块取好再传下去（D1：三模块互不 import）
   *
   * 只取落在**这一周区间内**的日子：`upcomingDays` 给的是「下一次发生」，
   * 拿它直接塞进周报会把下个月生日也列进来。生日模块整个删掉也不影响周报
   * （import 失败 → 空数组 → 图里整块省略）。
   */
  daysOf() {
    return async (gid, { week } = {}) => {
      try {
        const [{ upcomingDays }, { readBirthday }, { weekRange, formatMonthDay }] = await Promise.all([
          import("../modules/birthday/state.js"),
          import("../modules/birthday/store.js"),
          import("../components/time.js"),
        ])
        const range = weekRange(week)
        if (!range) return []

        const data = readBirthday(gid)
        const rows = upcomingDays(data, { now: Date.now(), joinAnniversary: true, limit: 50 })
        const label = { birthday: "生日", join: "入群周年", founding: "建群周年" }

        return rows
          .filter(row => Number(row.at) >= range.start && Number(row.at) <= range.end)
          .map(row => ({
            name: row.qq ? `QQ ${String(row.qq).slice(-4)}` : "本群",
            label: `${formatMonthDay(row.at)} ${label[row.type] ?? "纪念日"}`,
          }))
      } catch {
        return []
      }
    }
  }

  /** cron 入口：每分钟落盘（§10.4） */
  async reportFlush() {
    if (config?.report?.enabled === false) return false
    try {
      return report.flush()
    } catch (err) {
      log("error", `[Together][report] 定时落盘失败：${String(err?.stack ?? err)}`)
      return false
    }
  }

  /** cron 入口：每小时结算 + 到点发周报（§6.4） */
  async reportSweep() {
    if (config?.report?.enabled === false) return false
    try {
      return await report.sweep({ daysOf: this.daysOf() })
    } catch (err) {
      log("error", `[Together][report] 定时结算失败：${String(err?.stack ?? err)}`)
      return false
    }
  }
}
