/**
 * `#生日` / `#建群日` —— 生日与周年入口
 *
 * 与 `apps/coop.js` 同构：只做「判模块开关、抽正则参数、把活交给 modules/birthday」。
 * 业务规则一行都不写在 app 里，方便 `birthday-*` 套件不起框架就能测。
 */
import { AppBase } from "../components/base.js"
import { PLUGIN_DSC, PLUGIN, PRIORITY, REG } from "../components/constants.js"
import { config, moduleEnabled } from "../components/config.js"
import { log } from "../components/logger.js"
import { readState } from "../components/state.js"
import { playsOf } from "../modules/coop/stats.js"
import { readCoop } from "../modules/coop/store.js"
import * as birthday from "../modules/birthday/index.js"

/**
 * 「一起玩过 N 次」由**这里**从联机模块读好再传下去（D1：三模块互不 import）
 *
 * 生日模块自己不 import `modules/coop`，所以哪怕联机模块整个删掉，
 * 生日也能照常出卡（`plays` 传 0，卡面自动省略那一行，§9.3）。
 */
const playsFor = (gid, qq) => {
  try {
    return playsOf(readCoop(gid), qq)
  } catch {
    return 0
  }
}

export class TogetherBirthday extends AppBase {
  constructor() {
    super({
      name: PLUGIN,
      dsc: PLUGIN_DSC,
      event: "message",
      priority: PRIORITY,
      rule: [
        /** `#建群日` 与 `#生日` 的正则不重叠，顺序无所谓，按帮助图顺序排 */
        { reg: REG.founding, fnc: "founding", permission: "master" },
        { reg: REG.birthdayList, fnc: "birthdayList" },
      ],
    })

    /**
     * 每小时整点扫一遍（§7.6）
     *
     * 只在配置的 `notifyHour` 那一个整点真干活，其余整点由 `sweep()` 立刻返回，
     * 所以挂成每小时跑一次，而不是每天一次 —— 后者会在 bot 重启后错过当天。
     *
     * `fnc` 必须是函数：框架 `loader.js:570` 是 `await i.fnc()` 直接调用，
     * 写成方法名字符串会在真机抛 `i.fnc is not a function`（rule 的 `fnc` 才是字符串）。
     */
    this.task = [
      { cron: "0 * * * * *", name: "生日扫描", fnc: this.birthdaySweep.bind(this) },
    ]
  }

  /** 本群生日模块是否开着（关着时静默放行给别的插件） */
  enabled() {
    return moduleEnabled(readState(), this.groupId, "birthday") && Boolean(config?.birthday?.enabled)
  }

  /** `#生日`：不带参数出列表，带日期登记，带「删除」清除 */
  async birthdayList() {
    if (!this.enabled()) return false
    return this.safe(async () => {
      const arg = String(this.e?.msg ?? "").match(REG.birthdayList)?.[1] ?? ""
      const text = arg.trim()
      if (!text) return birthday.list(this, this.e)
      if (text === "删除" || text === "取消") return birthday.removeBirthday(this)
      return birthday.registerBirthday(this, this.e, text)
    })
  }

  async founding() {
    if (!this.enabled()) return false
    return this.safe(async () => {
      const iso = String(this.e?.msg ?? "").match(REG.founding)?.[1] ?? ""
      return birthday.setGroupFounding(this, iso)
    })
  }

  /** cron 入口：无 `e`，所以不能走 `safe()`（它失败时要 `reply`） */
  async birthdaySweep() {
    if (config?.birthday?.enabled === false) return false
    try {
      return await birthday.sweep({ playsOf: playsFor })
    } catch (err) {
      log("error", `[Together][birthday] 定时扫描失败：${String(err?.stack ?? err)}`)
      return false
    }
  }
}
