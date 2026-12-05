/** 各 app 的公共基类：统一错误处理与群/用户信息读取 */
import { log } from "./logger.js"

/** 命令参数不合法时抛它，`safe()` 会把它当提示原样回给用户（不进 error 日志） */
export class ValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = "ValidationError"
  }
}

/**
 * 框架在加载插件前把 `plugin` 挂到全局（`lib/plugins/loader.js` 顶部两行）；测试里由 `test/_helper.mjs` 先装桩。
 *
 * 拿不到时直接抛一句人话：不拦的话这里会报 `Class extends value undefined`，
 * 完全看不出是「没在框架里加载」还是「桩没装」。
 */
const PluginBase = globalThis.plugin
if (typeof PluginBase !== "function") {
  throw new Error("[Together] 找不到框架的 plugin 基类：本插件要在云崽里加载，跑套件要先 import test/_helper.mjs 装桩")
}

export class AppBase extends PluginBase {
  /** 群号（私聊返回空串） */
  get groupId() {
    return this.e?.isGroup ? String(this.e.group_id ?? "") : ""
  }

  /** 发消息的人 */
  get userId() {
    return String(this.e?.user_id ?? "")
  }

  /** 群昵称 → 名片 → QQ，取第一个非空的 */
  get nickname() {
    const sender = this.e?.sender ?? {}
    return String(sender.card || sender.nickname || this.userId || "")
  }

  /**
   * 包一层错误处理
   *
   * 业务错误（ValidationError）只回一句话，不打堆栈；
   * 其余异常记 error 日志并回一句「出错了」，避免群里刷屏。
   */
  async safe(fn) {
    try {
      return await fn()
    } catch (err) {
      if (err instanceof ValidationError) {
        log("info", `[Together] ${err.message}`)
        return this.reply(err.message)
      }
      log("error", `[Together] ${err?.stack ?? err}`)
      return this.reply(`出错了：${err?.message ?? err}`)
    }
  }
}
