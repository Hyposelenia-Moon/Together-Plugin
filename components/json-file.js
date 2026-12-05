/**
 * JSON 文件读写底座：原子写 + 群级锁 + 坏文件重建
 *
 * 设计文档 §5.5 的四条在这里落地：
 *   1. 群级锁：同一群的读改写串行，等待上限 10s
 *   2. 原子写：同目录 `*.tmp` → fsync → rename
 *   3. 读容错：解析失败改名 `*.broken-<时间戳>` 用空结构重建
 *   4. 不写插件目录之外（测试用环境变量改落点时由 testPathsAllowed() 放行）
 */
import fs from "node:fs"
import path from "node:path"
import { LIMITS } from "./constants.js"
import { log } from "./logger.js"

/** 群级锁：key → 链尾 Promise */
const chains = new Map()

/**
 * 串行执行同一 key 的任务
 *
 * 超时不抛错而是让调用方自己决定：拿到 `{ok:false}` 说明没抢到锁。
 * 直接 reject 会让上层忘写 catch 就变成未处理拒绝。
 */
export function withLock(key, task, { waitMs = LIMITS.lockWaitMs } = {}) {
  const previous = chains.get(key) ?? Promise.resolve()
  let release
  const current = new Promise(resolve => (release = resolve))
  chains.set(key, previous.then(() => current))

  const run = previous.then(task).finally(() => {
    release()
    if (chains.get(key) === current) chains.delete(key)
  })

  const timeout = new Promise(resolve =>
    setTimeout(() => resolve({ ok: false, reason: "lock-timeout" }), waitMs).unref?.(),
  )
  return Promise.race([run.then(value => ({ ok: true, value })), timeout])
}

/** 原子写：临时文件 → fsync → rename；失败清理临时文件 */
export function writeJsonAtomic(file, value) {
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = path.join(dir, `${path.basename(file)}.${process.pid}.tmp`)
  const text = JSON.stringify(value, null, 2)
  let fd
  try {
    fd = fs.openSync(tmp, "w")
    fs.writeFileSync(fd, text, "utf8")
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = undefined
    fs.renameSync(tmp, file)
    return true
  } catch (err) {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {}
    }
    try {
      fs.rmSync(tmp, { force: true })
    } catch {}
    log("error", `[Together] 写文件失败（${file}）：${String(err?.message ?? err)}`)
    return false
  }
}

/** 坏文件改名留存，返回改名后的路径（没改成返回空串） */
function quarantine(file) {
  const target = `${file}.broken-${Date.now()}`
  try {
    fs.renameSync(file, target)
    return target
  } catch {
    return ""
  }
}

/**
 * 读 JSON，坏了就重建
 *
 * @param file 绝对路径
 * @param makeEmpty 返回空结构（坏文件与不存在都走它）
 * @param shape 可选的形状校验（返回 false 视为不认识，按坏文件处理）
 */
export function readJsonSafe(file, makeEmpty, shape = null) {
  let raw
  try {
    raw = fs.readFileSync(file, "utf8")
  } catch (err) {
    if (err?.code === "ENOENT") return makeEmpty()
    log("error", `[Together] 读文件失败（${file}）：${String(err?.message ?? err)}`)
    return makeEmpty()
  }
  try {
    const parsed = JSON.parse(raw)
    if (shape && !shape(parsed)) throw new Error("结构不认识")
    return parsed
  } catch (err) {
    const moved = quarantine(file)
    log(
      "error",
      `[Together] 数据文件损坏，已重建：${file}${moved ? `（原文件改名为 ${path.basename(moved)}）` : ""}：${String(err?.message ?? err)}`,
    )
    return makeEmpty()
  }
}
