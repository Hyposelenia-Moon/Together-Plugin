/**
 * 周报采集口径（设计文档 §10.2 / §14 的 `report-record`）
 *
 * 这一套只测 `state.recordMessage()` 这一个纯函数 —— 它是所有数字的唯一来源，
 * 口径错了后面全错。要点：
 * - 消息条数每条 +1，字符数单条上限 500
 * - 图片 / 语音 / @ 按**段**计数（一条多图算多张）
 * - 活跃天数去重，最多 7 天
 * - 被回复数只在候选环里找得到目标时才算
 * - bot 自己发的消息由调用方挡掉，这里不判
 */
import "./env.mjs"
import { LIMITS } from "../components/constants.js"
import { emptyCurrent, emptyReport, recordMessage, settleMinute } from "../modules/report/state.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("周报采集")

/** 2026-12-06 10:00:00 +08:00，落在 2026-W49 */
const NOW = Date.parse("2026-12-06T10:00:00+08:00")

const fresh = () => emptyReport("100000001", NOW).current

check("空周：结构齐全是空的", () => {
  const current = fresh()
  same(current.week, "2026-W49")
  same(Object.keys(current.members).length, 0)
  same(current.msgs.length, 0)
  same(current.peak, null)
})

check("一条纯文本：条数 +1、字符数按长度、当天计入活跃天数", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 1, len: 12 })
  const m = current.members["200000002"]
  same(m.msgs, 1)
  same(m.chars, 12)
  same(m.days.length, 1)
  same(m.hours[10], 1, "10 点这一格 +1")
  same(m.lastAt, NOW)
  same(current.msgs.length, 1)
})

check("字符数单条上限 500（超长消息不能把统计撑爆）", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 1, len: 5000 })
  same(current.members["200000002"].chars, LIMITS.charsPerMsgMax)
})

check("图片 / 语音 / @ 按段计数，一条多图算多张", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 1, len: 4, images: 3, voices: 2, ats: 5 })
  const m = current.members["200000002"]
  same(m.images, 3)
  same(m.voices, 2)
  same(m.ats, 5)
})

check("同一个人多次发言：累加，不重复建成员", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 1, len: 10 })
  recordMessage(current, { qq: "200000002", at: NOW + 60_000, id: 2, len: 20 })
  same(Object.keys(current.members).length, 1)
  const m = current.members["200000002"]
  same(m.msgs, 2)
  same(m.chars, 30)
})

check("活跃天数去重：同一天说十句也只算 1 天", () => {
  const current = fresh()
  for (let i = 0; i < 10; i++) recordMessage(current, { qq: "200000002", at: NOW + i * 1000, id: i + 1, len: 1 })
  same(current.members["200000002"].days.length, 1)
})

check("活跃天数最多 7 天（一周就 7 天，不会越攒越多）", () => {
  const current = fresh()
  for (let i = 0; i < 10; i++) {
    recordMessage(current, { qq: "200000002", at: NOW + i * 24 * 3600 * 1000, id: i + 1, len: 1 })
  }
  same(current.members["200000002"].days.length, 7)
})

check("hours 是 24 格，按 +08:00 的小时落格", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 1, len: 1 })
  const m = current.members["200000002"]
  same(m.hours.length, 24)
  same(m.hours[10], 1)
  same(m.hours.reduce((a, b) => a + b, 0), 1)
})

check("候选环只收有正文的消息（纯图纯表情不进环）", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 1, len: 0, images: 1 })
  same(current.msgs.length, 0, "len=0 不该进候选环")
  recordMessage(current, { qq: "200000002", at: NOW, id: 2, len: 5 })
  same(current.msgs.length, 1)
})

check("候选环只存 id/qq/at/len/replies，不存正文（§10.5 隐私）", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 7, len: 5 })
  const item = current.msgs[0]
  same(Object.keys(item).sort().join(","), "at,id,len,qq,replies")
})

check("被回复数：目标还在环里就 +1", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000001", at: NOW, id: 100, len: 5 })
  recordMessage(current, { qq: "200000002", at: NOW + 1000, id: 101, len: 5, replyTo: 100 })
  same(current.msgs[0].replies, 1, "被回复的那条应 +1")
  same(current.msgs[1].replies, 0, "回复者自己不算被回复")
})

check("被回复数：目标已出环就静默丢弃，不报错", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 101, len: 5, replyTo: 999 })
  same(current.msgs.length, 1)
  same(current.msgs[0].replies, 0)
})

check("候选环超过上限时丢最旧的（保留最近 1500 条）", () => {
  const current = fresh()
  for (let i = 1; i <= LIMITS.msgRingMax + 10; i++) {
    recordMessage(current, { qq: "200000002", at: NOW + i * 1000, id: i, len: 1 })
  }
  same(current.msgs.length, LIMITS.msgRingMax)
  same(current.msgs[0].id, 11, `应丢掉最旧的 10 条，实际首条 id=${current.msgs[0].id}`)
})

check("keepRing=false 时不维护候选环（highlight 关掉时省内存）", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 1, len: 5 }, { keepRing: false })
  same(current.msgs.length, 0)
  same(current.members["200000002"].msgs, 1, "计数仍然要算")
})

check("分钟峰值：同一分钟累加，换分钟才结算", () => {
  const current = fresh()
  const base = NOW
  for (let i = 0; i < 3; i++) recordMessage(current, { qq: "200000002", at: base + i * 1000, id: i + 1, len: 1 })
  same(current.peak, null, "这一分钟还没过完，不该有峰值")
  same(current.minute.count, 3)

  /** 下一分钟来一条，触发上一分钟的结算 */
  recordMessage(current, { qq: "200000002", at: base + 60_000, id: 9, len: 1 })
  same(current.peak.count, 3, "上一分钟 3 条应被记成峰值")
  same(current.minute.count, 1, "新的一分钟从 1 开始")
})

check("分钟峰值只留最高的一分钟", () => {
  const current = fresh()
  const at = minute => NOW + minute * 60_000
  /** 第一分钟 2 条，第二分钟 5 条 */
  for (let i = 0; i < 2; i++) recordMessage(current, { qq: "200000002", at: at(0) + i * 1000, id: i + 1, len: 1 })
  for (let i = 0; i < 5; i++) recordMessage(current, { qq: "200000002", at: at(1) + i * 1000, id: 10 + i, len: 1 })
  settleMinute(current)
  same(current.peak.count, 5, "应取更高的那一分钟")
})

check("settleMinute 幂等：没有进行中的分钟时不动", () => {
  const current = fresh()
  recordMessage(current, { qq: "200000002", at: NOW, id: 1, len: 1 })
  settleMinute(current)
  const peak = { ...current.peak }
  settleMinute(current)
  same(current.peak.count, peak.count)
  same(current.minute, null)
})

check("bot 自己发的消息由调用方挡掉（recordMessage 不做判断）", () => {
  /** 这里只锁定「本函数没有 self 过滤」，防止有人把过滤逻辑挪进来导致 onMessage 双保险失效 */
  const current = fresh()
  recordMessage(current, { qq: "300000003", at: NOW, id: 1, len: 1 })
  same(current.members["300000003"].msgs, 1)
})

check("空 current 的 week 由调用方给（不自己算，方便测跨周）", () => {
  const a = emptyCurrent("2026-W49", NOW)
  const b = emptyCurrent("2026-W50", NOW)
  same(a.week, "2026-W49")
  same(b.week, "2026-W50")
  same(a.startedAt, NOW)
})

await finish()
