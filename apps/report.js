/**
 * `#周报` —— 群周报入口
 *
 * 0.4.0 之前只挂入口：命中回「还没开放」并 `return true`（不能 `return false`，那等于没处理）。
 */
import { AppBase } from "../components/base.js"
import { PLUGIN_DSC, PLUGIN, PRIORITY, REG } from "../components/constants.js"
import { config, moduleEnabled } from "../components/config.js"
import { readState } from "../components/state.js"

const PENDING = "周报功能还没开放（当前版本 0.3.0 只有联机与生日可用）。"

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
