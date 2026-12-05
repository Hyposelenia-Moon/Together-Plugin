/** `#联机帮助` —— 帮助图（全部命令一页） */
import { AppBase } from "../components/base.js"
import { PLUGIN_DSC, PLUGIN, PRIORITY, REG } from "../components/constants.js"
import { renderOrFallback, TPL } from "../components/render.js"
import { helpData, helpText } from "../resources/help/help-cfg.js"

export class TogetherHelp extends AppBase {
  constructor() {
    super({
      name: PLUGIN,
      dsc: PLUGIN_DSC,
      event: "message",
      priority: PRIORITY,
      rule: [{ reg: REG.helpSelf, fnc: "helpSelf" }],
    })
  }

  async helpSelf() {
    return this.safe(() => renderOrFallback(this, this.e, TPL.help, helpData, helpText()))
  }
}
