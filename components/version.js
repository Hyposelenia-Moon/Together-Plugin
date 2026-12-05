/** 版本与版权行（插件版本取 package.json，框架名与版本取 bot 根） */
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { PLUGIN } from "./constants.js"

const require = createRequire(import.meta.url)
const pkg = require("../package.json")

export const pluginVersion = pkg.version ?? "0.0.0"
export const pluginName = PLUGIN

const UNKNOWN = { name: "Yunzai-Bot", version: "未知" }

/** 插件不在 `<bot>/plugins/` 下时（独立 checkout）拿不到框架信息，给固定兜底 */
function readHost() {
  const pluginsDir = path.dirname(path.resolve(import.meta.dirname, ".."))
  if (path.basename(pluginsDir) !== "plugins") return UNKNOWN
  const root = path.dirname(pluginsDir)
  try {
    const hostPkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"))
    const raw = String(hostPkg?.name ?? "")
    /** trss-yunzai 的包名不是给人看的，显示名照社区习惯写 */
    const name = /trss/i.test(raw) ? "TRSS-Yunzai" : raw || UNKNOWN.name
    return { name, version: String(hostPkg?.version ?? UNKNOWN.version) }
  } catch {
    return UNKNOWN
  }
}

export const host = readHost()
export const yunzaiName = host.name
export const yunzaiVersion = host.version

/** 页脚：`Created By TRSS-Yunzai 3.1.3 & Together-Plugin 0.1.0` */
export const versionFooter = (name = pluginName) =>
  `Created By ${yunzaiName} ${yunzaiVersion} & ${name} ${pluginVersion}`
