/**
 * 周报数据读写：`data/report/<groupId>.json`
 *
 * 与 `modules/coop/store.js` / `modules/birthday/store.js` 同构：
 * 只做「读 → 交给纯函数 → 写回」，原子写、坏文件重建、群级锁都来自 `components/json-file.js`。
 *
 * 与那两个模块的差别：周报的写入更频繁（内存计数每 60s 落一次），
 * 所以额外提供 `writeMany()` —— 一次 flush 只把**变了的群**写一遍，不逐条落盘（§10.4）。
 */
import fs from "node:fs"
import path from "node:path"
import { dataDir } from "../../components/config.js"
import { readJsonSafe, writeJsonAtomic } from "../../components/json-file.js"
import { emptyReport, REPORT_SCHEMA } from "./state.js"

/** 数据目录（测试时被 TOGETHER_DATA_DIR 改到临时目录） */
export const reportDir = () => path.join(dataDir(), "report")

export const reportFile = groupId => path.join(reportDir(), `${String(groupId)}.json`)

const isPlainObject = value => Boolean(value) && typeof value === "object" && !Array.isArray(value)

const shape = value => isPlainObject(value) && value.schema === REPORT_SCHEMA && isPlainObject(value.current)

/** 补齐可能缺失的字段（老数据 / 手改过的文件 / 跨版本升级） */
export function normalize(data, groupId) {
  const out = isPlainObject(data) ? data : emptyReport(groupId)
  out.schema = REPORT_SCHEMA
  out.group = String(groupId)
  if (!isPlainObject(out.current)) out.current = emptyReport(groupId).current
  const current = out.current
  if (typeof current.week !== "string") current.week = ""
  if (!Number.isFinite(current.startedAt)) current.startedAt = 0
  if (!isPlainObject(current.members)) current.members = {}
  if (!Array.isArray(current.msgs)) current.msgs = []
  if (!isPlainObject(current.peak)) current.peak = null
  if (!isPlainObject(current.minute)) current.minute = null
  /** 老数据可能没有 hours：补成 24 个 0，否则汇总时会读到 undefined */
  for (const member of Object.values(current.members)) {
    if (!Array.isArray(member.hours) || member.hours.length !== 24) {
      const hours = new Array(24).fill(0)
      for (let i = 0; i < 24; i++) hours[i] = Number(member.hours?.[i]) || 0
      member.hours = hours
    }
    if (!Array.isArray(member.days)) member.days = []
  }
  if (!isPlainObject(out.last) || typeof out.last.week !== "string") out.last = null
  return out
}

/** 读本群数据（不存在给空结构，不落盘） */
export function readReport(groupId) {
  return normalize(readJsonSafe(reportFile(groupId), () => emptyReport(groupId), shape), groupId)
}

/** 写本群数据（原子写） */
export function writeReport(groupId, data) {
  return writeJsonAtomic(reportFile(groupId), normalize(data, groupId))
}

/**
 * 批量写（flush 用）
 *
 * 只写真正有变化的那几个群：`changed` 是 `Set<群号>`，其余群一个字节都不动。
 *
 * @returns {{written: number, failed: number}}
 */
export function writeMany(datas, changed) {
  let written = 0
  let failed = 0
  for (const gid of changed ?? []) {
    const data = datas?.get?.(gid)
    if (!data) continue
    if (writeReport(gid, data)) written++
    else failed++
  }
  return { written, failed }
}

/**
 * 扫所有群：`data/report/*.json`
 *
 * sweep 要用。读不出来 / 坏文件由 `readJsonSafe` 自己处理，这里只负责列出群号。
 */
export function listGroups() {
  try {
    return fs
      .readdirSync(reportDir())
      .filter(name => name.endsWith(".json"))
      .map(name => name.slice(0, -".json".length))
      .filter(name => /^\d+$/.test(name))
  } catch {
    return []
  }
}
