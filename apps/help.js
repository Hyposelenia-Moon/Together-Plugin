/** `#组队帮助` / `#生日帮助` —— 帮助图 */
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
      rule: [
        { reg: REG.coopHelp, fnc: "coopHelp" },
        { reg: REG.birthdayHelp, fnc: "birthdayHelp" },
      ],
    })
  }

  async coopHelp() {
    return this.safe(() => this.replyHelp("coop"))
  }

  async birthdayHelp() {
    return this.safe(() => this.replyHelp("birthday"))
  }

  /** 两页共用一套逻辑：图挂了回同源文本 */
  async replyHelp(page) {
    return renderOrFallback(
      this,
      this.e,
      TPL.help,
      () => helpData(page),
      helpText(page),
    )
  }
}
