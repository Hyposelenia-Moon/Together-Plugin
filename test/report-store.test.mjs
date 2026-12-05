/**
 * 周报存取（设计文档 §10.4 / §14 的 `report-store`）
 *
 * 与联机 / 生日的存取套件不同，这一套的重点是**批量写**：
 * 采集是内存计数，每 60s 才 flush 一次，且只写「变了的群」。
 * 还要验：坏文件重建、崩溃恢复（落后一周）、不补算缺失的周。
 */
import fs from "node:fs"
import path from "node:path"
import "./env.mjs"
import { env } from "./env.mjs"
import {
  listGroups,
  normalize,
  readReport,
  reportDir,
  reportFile,
  writeMany,
  writeReport,
} from "../modules/report/store.js"
import { emptyReport, recordMessage, REPORT_SCHEMA, rollWeek } from "../modules/report/state.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("周报存取")

const GID = "100000001"
const GID2 = "100000002"
const SUNDAY = Date.parse("2026-12-06T10:00:00+08:00")
const MONDAY = Date.parse("2026-12-07T00:00:00+08:00")

function clean() {
  fs.rmSync(reportDir(), { recursive: true, force: true })
  fs.mkdirSync(reportDir(), { recursive: true })
}

check("空群：读出来是空结构，不落盘", () => {
  clean()
  const data = readReport(GID)
  same(data.schema, REPORT_SCHEMA)
  same(data.group, GID)
  same(data.last, null)
  same(Object.keys(data.current.members).length, 0)
  must(!fs.existsSync(reportFile(GID)), "只是读一下不该建文件")
})

check("写进去再读回来：计数与候选环都在", () => {
  clean()
  const data = emptyReport(GID, SUNDAY)
  recordMessage(data.current, { qq: "200000001", at: SUNDAY, id: 1, len: 10 })
  must(writeReport(GID, data) === true, "写入应成功")

  const back = readReport(GID)
  same(back.current.week, "2026-W49")
  same(back.current.members["200000001"].msgs, 1)
  same(back.current.msgs.length, 1)
})

check("原子写：目录里不留下 .tmp 残file", () => {
  clean()
  writeReport(GID, emptyReport(GID, SUNDAY))
  const files = fs.readdirSync(reportDir())
  same(files.length, 1, `应只有 1 个文件，实际 ${files.join(", ")}`)
  must(files[0].endsWith(".json"))
})

check("坏文件：改名成 .broken-<ts> 并重建空结构", () => {
  clean()
  fs.writeFileSync(reportFile(GID), "{ 这不是 json", "utf8")
  const data = readReport(GID)
  same(Object.keys(data.current.members).length, 0, "应重建为空结构")
  must(
    fs.readdirSync(reportDir()).some(f => f.includes(".broken-")),
    `应留下坏文件备份，实际 ${fs.readdirSync(reportDir()).join(", ")}`,
  )
})

check("形状不对（schema 不对）也当坏文件处理", () => {
  clean()
  fs.writeFileSync(reportFile(GID), JSON.stringify({ schema: 99, group: GID }), "utf8")
  const data = readReport(GID)
  same(data.schema, REPORT_SCHEMA, "schema 应被订正回当前版本")
  must(fs.readdirSync(reportDir()).some(f => f.includes(".broken-")), "应留下坏文件备份")
})

check("normalize：老数据缺 hours / days 时补齐，不抛错", () => {
  const broken = {
    schema: REPORT_SCHEMA,
    group: GID,
    current: { week: "2026-W49", startedAt: SUNDAY, members: { "200000001": { msgs: 5, chars: 10 } } },
  }
  const out = normalize(broken, GID)
  const m = out.current.members["200000001"]
  same(m.hours.length, 24, "hours 应补成 24 格")
  must(m.hours.every(n => n === 0))
  must(Array.isArray(m.days))
  same(out.current.msgs.length, 0, "msgs 应补成空数组")
})

check("normalize：members 里的 hours 少于 24 格时按位置补齐", () => {
  const broken = {
    schema: REPORT_SCHEMA,
    group: GID,
    current: { week: "2026-W49", startedAt: SUNDAY, members: { "200000001": { msgs: 1, hours: [1, 2, 3] } }, msgs: [] },
  }
  const out = normalize(broken, GID)
  const hours = out.current.members["200000001"].hours
  same(hours.length, 24)
  same(hours[0], 1)
  same(hours[2], 3)
  same(hours[23], 0)
})

check("writeMany：只写变了的群，没变的群一个字节都不动", () => {
  clean()
  const datas = new Map()
  const a = emptyReport(GID, SUNDAY)
  const b = emptyReport(GID2, SUNDAY)
  recordMessage(a.current, { qq: "200000001", at: SUNDAY, id: 1, len: 10 })
  recordMessage(b.current, { qq: "200000002", at: SUNDAY, id: 2, len: 10 })
  datas.set(GID, a)
  datas.set(GID2, b)

  /** 先落一次，拿到两边的 mtime */
  writeMany(datas, new Set([GID, GID2]))
  const before = fs.statSync(reportFile(GID2)).mtimeMs

  /** 只标 GID 变了 */
  const out = writeMany(datas, new Set([GID]))
  same(out.written, 1)
  same(out.failed, 0)
  same(fs.statSync(reportFile(GID2)).mtimeMs, before, "没变的群不该被重写")
})

check("writeMany：Set 里有群但 datas 里没有时跳过，不算失败", () => {
  clean()
  const out = writeMany(new Map(), new Set(["999999999"]))
  same(out.written, 0)
  same(out.failed, 0)
})

check("writeMany：空 Set 时什么都不做", () => {
  clean()
  const out = writeMany(new Map(), new Set())
  same(out.written, 0)
  must(!fs.existsSync(reportDir()) || fs.readdirSync(reportDir()).length === 0)
})

check("listGroups：只认纯数字文件名", () => {
  clean()
  writeReport(GID, emptyReport(GID, SUNDAY))
  writeReport(GID2, emptyReport(GID2, SUNDAY))
  fs.writeFileSync(path.join(reportDir(), "notes.json"), "{}", "utf8")
  fs.writeFileSync(path.join(reportDir(), "123.tmp"), "{}", "utf8")

  const groups = listGroups()
  same(groups.length, 2, `应只认出 2 个群，实际 ${groups.join(", ")}`)
  must(groups.includes(GID) && groups.includes(GID2))
})

check("listGroups：目录不存在时返回空数组，不抛错", () => {
  fs.rmSync(reportDir(), { recursive: true, force: true })
  same(listGroups().length, 0)
})

check("崩溃恢复：落盘的还是上周数据时，rollWeek 能把它收进 last（§10.3）", () => {
  clean()
  /** 模拟「周日晚上写完盘，进程就挂了」，周一启动读到的是 W49 的数据 */
  const stale = emptyReport(GID, SUNDAY)
  recordMessage(stale.current, { qq: "200000001", at: SUNDAY, id: 1, len: 10 })
  recordMessage(stale.current, { qq: "200000002", at: SUNDAY, id: 2, len: 20 })
  writeReport(GID, stale)

  /** 启动后读到它，发现周变了 */
  const data = readReport(GID)
  same(data.current.week, "2026-W49")
  const out = rollWeek(data, { now: MONDAY })
  same(out.changed, true)
  same(data.last.week, "2026-W49")
  same(data.last.summary.totals.msgs, 2, "上周的数据要完整搬进 last")
  same(data.current.week, "2026-W50")

  writeReport(GID, data)
  const back = readReport(GID)
  same(back.last.week, "2026-W49", "last 要能落盘")
  same(back.current.week, "2026-W50")
  same(Object.keys(back.current.members).length, 0)
})

check("崩溃恢复：落后三周时只收尾一次，不补算中间两周", () => {
  clean()
  const stale = emptyReport(GID, SUNDAY)
  recordMessage(stale.current, { qq: "200000001", at: SUNDAY, id: 1, len: 10 })
  writeReport(GID, stale)

  const data = readReport(GID)
  const out = rollWeek(data, { now: SUNDAY + 21 * 24 * 3600 * 1000 })
  same(out.changed, true)
  same(data.last.week, "2026-W49", "last 只留被收尾的那一周，中间两周缺失就缺失")
  same(data.current.week, "2026-W52")
})

check("last.summary 落盘后字段完整（含 ranking / hours / totals）", () => {
  clean()
  const data = emptyReport(GID, SUNDAY)
  recordMessage(data.current, { qq: "200000001", at: SUNDAY, id: 1, len: 10, images: 1 })
  rollWeek(data, { now: MONDAY })
  writeReport(GID, data)

  const back = readReport(GID)
  const s = back.last.summary
  must(Array.isArray(s.ranking) && s.ranking.length === 1, "ranking 要落盘")
  same(s.hours.length, 24)
  same(s.totals.msgs, 1)
  same(s.totals.images, 1)
})

check("数据目录跟着 TOGETHER_DATA_DIR 走（套件不污染真实 data/）", () => {
  must(
    path.resolve(reportDir()).startsWith(path.resolve(env.dataDir)),
    `reportDir 应在临时目录下：${reportDir()} vs ${env.dataDir}`,
  )
})

await finish()
