/**
 * `#生日` / `#建群日` —— 生日与周年入口
 *
 * 0.1.0 只挂入口，业务在 0.3.0 补。
 */
import { AppBase } from "../components/base.js"
import { PLUGIN_DSC, PLUGIN, PRIORITY, REG } from "../components/constants.js"
import { config, moduleEnabled } from "../components/config.js"
import { readState } from "../components/state.js"

const PENDING = "生日功能还没开放（当前版本 0.1.0 只有帮助与开关）。"

export class TogetherBirthday extends AppBase {
  constructor() {
    super({
      name: PLUGIN,
      dsc: PLUGIN_DSC,
      event: "message",
      priority: PRIORITY,
      rule: [
        { reg: REG.birthdayList, fnc: "birthdayList" },
        { reg: REG.founding, fnc: "founding", permission: "master" },
      ],
    })
  }

  enabled() {
    return moduleEnabled(readState(), this.groupId, "birthday") && Boolean(config?.birthday?.enabled)
  }

  async birthdayList() {
    if (!this.enabled()) return false
    return this.safe(() => this.reply(PENDING))
  }

  async founding() {
    if (!this.enabled()) return false
    return this.safe(() => this.reply(PENDING))
  }
}
