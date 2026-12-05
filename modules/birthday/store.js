/**
 * 生日数据读写：`data/birthday/<groupId>.json`
 *
 * 与 `modules/coop/store.js` 同构：只做「读 → 交给状态机 → 写回」，
 * 业务规则全在 `state.js`（纯函数）。原子写、坏文件重建、群级锁来自 `components/json-file.js`（§5.5）。
 */
import fs from "node:fs"
import path from "node:path"
import { dataDir } from "../../components/config.js"
import { LIMITS } from "../../components/constants.js"
import { readJsonSafe, withLock, writeJsonAtomic } from "../../components/json-file.js"
import { isValidMonthDay } from "../../components/time.js"
import { toMs } from "./state.js"

export const BIRTHDAY_SCHEMA = 1

/** 数据目录（测试时被 TOGETHER_DATA_DIR 改到临时目录） */
export const birthdayDir = () => path.join(dataDir(), "birthday")

export const birthdayFile = groupId => path.join(birthdayDir(), `${String(groupId)}.json`)

/** 空结构：新建或坏文件重建都用它（§5.2） */
export const emptyBirthday = groupId => ({
  schema: BIRTHDAY_SCHEMA,
  group: String(groupId),
  groupFounding: "",
  people: {},
  sent: {},
})

/** 形状校验：`people` 必须真是对象，被手改成字符串/数组都算坏文件 */
const isPlainObject = value => Boolean(value) && typeof value === "object" && !Array.isArray(value)

const shape = value => Boolean(value) && typeof value === "object" && value.schema === BIRTHDAY_SCHEMA && isPlainObject(value.people)

/** 补齐可能缺失的字段（老数据 / 手改过的文件） */
function normalize(data, groupId) {
  const out = data && typeof data === "object" ? data : emptyBirthday(groupId)
  out.schema = BIRTHDAY_SCHEMA
  out.group = String(groupId)
  if (typeof out.groupFounding !== "string") out.groupFounding = ""
  if (!isPlainObject(out.people)) out.people = {}
  if (!isPlainObject(out.sent)) out.sent = {}
  out.people = normalizePeople(out.people)
  return out
}

/**
 * 逐人补齐字段（手改过的文件兜底）
 *
 * 非法 `md`（比如 02-30）直接丢掉 —— 留着会让列表和贺卡每天都判错。
 * `joinTime` 统一成毫秒（框架给的是秒），已经是毫秒的不要再乘（见 `state.js` 的 `toMs`）。
 */
function normalizePeople(people) {
  const out = {}
  for (const [qq, person] of Object.entries(people)) {
    if (!isPlainObject(person)) continue
    const next = { ...person }
    if (typeof next.md === "string" && !isValidMonthDay(next.md)) delete next.md
    next.joinTime = toMs(next.joinTime)
    if (typeof next.firstSeen !== "number" || !Number.isFinite(next.firstSeen) || next.firstSeen < 0) next.firstSeen = 0
    if (next.year !== undefined && next.year !== null && !Number.isInteger(next.year)) delete next.year
    out[qq] = next
  }
  return out
}

/** 读本群数据（不存在给空结构，不落盘） */
export function readBirthday(groupId) {
  return normalize(readJsonSafe(birthdayFile(groupId), () => emptyBirthday(groupId), shape), groupId)
}

/** 写本群数据（原子写） */
export function writeBirthday(groupId, data) {
  return writeJsonAtomic(birthdayFile(groupId), normalize(data, groupId))
}

/**
 * 在群级锁里做一次读改写
 *
 * 锁的 key 用 `birthday:<gid>`，与联机的 `coop:<gid>` 分开：
 * 两个模块写的是不同文件，没必要互相排队。
 *
 * @returns {Promise<{ok: boolean, value?: {data, result}, reason?: string}>}
 *   `ok:false` 只表示**没抢到锁**（10s 超时），业务拒绝放在 `result` 里
 */
export async function mutateBirthday(groupId, action, { waitMs = LIMITS.lockWaitMs } = {}) {
  const key = `birthday:${String(groupId)}`
  return withLock(
    key,
    async () => {
      const before = readBirthday(groupId)
      const { data, result } = await action(before)
      if (data && result?.changed) writeBirthday(groupId, data)
      return { data, result }
    },
    { waitMs },
  )
}

/**
 * 扫所有群：`data/birthday/*.json`
 *
 * cron 要用。只列群号，坏文件由 `readJsonSafe` 自己处理。
 */
export function listGroups() {
  try {
    return fs
      .readdirSync(birthdayDir())
      .filter(name => name.endsWith(".json"))
      .map(name => name.slice(0, -".json".length))
      .filter(name => /^\d+$/.test(name))
  } catch {
    return []
  }
}
