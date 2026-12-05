/**
 * `#组队` —— 联机模块入口
 *
 * 0.1.0 只把入口挂上（正则已就位、模块开关已生效），业务在 0.2.0 补。
 * 未实现的命令必须回一句「还没开放」而不是 `return false`：
 * `return false` 会让框架继续匹配后面的插件，等于把命令让给别的插件。
 */
import { AppBase } from "../components/base.js"
import { PLUGIN_DSC, PLUGIN, PRIORITY, REG } from "../components/constants.js"
import { config, moduleEnabled } from "../components/config.js"
import { readState } from "../components/state.js"

const PENDING = "联机功能还没开放（当前版本 0.1.0 只有帮助与开关）。"

export class TogetherCoop extends AppBase {
  constructor() {
    super({
      name: PLUGIN,
      dsc: PLUGIN_DSC,
      event: "message",
      priority: PRIORITY,
      rule: [
        /** 顺序即匹配顺序：`#组队结束` / `#组队解散` 必须排在 `#组队` 之前 */
        { reg: REG.coopFinish, fnc: "coopFinish" },
        { reg: REG.coopDissolve, fnc: "coopDissolve" },
        { reg: REG.coopBoard, fnc: "coopBoard" },
        { reg: REG.coopJoin, fnc: "coopJoin" },
        { reg: REG.coopLeave, fnc: "coopLeave" },
      ],
    })
  }

  /** 本群联机模块是否开着（关着时静默放行给别的插件） */
  enabled() {
    return moduleEnabled(readState(), this.groupId, "coop") && Boolean(config?.coop?.enabled)
  }

  async coopFinish() {
    if (!this.enabled()) return false
    return this.safe(() => this.reply(PENDING))
  }

  async coopDissolve() {
    if (!this.enabled()) return false
    return this.safe(() => this.reply(PENDING))
  }

  async coopBoard() {
    if (!this.enabled()) return false
    return this.safe(() => this.reply(PENDING))
  }

  async coopJoin() {
    if (!this.enabled()) return false
    return this.safe(() => this.reply(PENDING))
  }

  async coopLeave() {
    if (!this.enabled()) return false
    return this.safe(() => this.reply(PENDING))
  }
}
