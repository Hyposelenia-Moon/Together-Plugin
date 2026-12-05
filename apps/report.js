/**
 * `#周报` —— 群周报入口
 *
 * 0.1.0 只挂入口，采集与出图在 0.4.0 补。
 */
import { AppBase } from "../components/base.js"
import { PLUGIN_DSC, PLUGIN, PRIORITY, REG } from "../components/constants.js"
import { config, moduleEnabled } from "../components/config.js"
import { readState } from "../components/state.js"

const PENDING = "周报功能还没开放（当前版本 0.1.0 只有帮助与开关）。"

export class TogetherReport extends AppBase {
  constructor() {
    super({
      name: PLUGIN,
      dsc: PLUGIN_DSC,
      event: "message",
      priority: PRIORITY,
      rule: [{ reg: REG.reportShow, fnc: "reportShow" }],
    })
  }

  enabled() {
    return moduleEnabled(readState(), this.groupId, "report") && Boolean(config?.report?.enabled)
  }

  async reportShow() {
    if (!this.enabled()) return false
    return this.safe(() => this.reply(PENDING))
  }
}
