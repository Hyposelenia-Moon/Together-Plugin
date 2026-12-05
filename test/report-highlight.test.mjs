/**
 * 高能片段（设计文档 §7.9 / §14 的 `report-highlight`）
 *
 * 这一块的安全要求比功能要求更重要：
 * - 原文**不落库**，只在生成图时临时 `get_msg` 取回
 * - 取不到就写「（原文已取不到）」，不重试、不报错
 * - `highlight=false` / `showContent=false` 时连取都不取
 * - 带图片/语音的候选直接跳过（避免把别人的图贴到周报里）
 */
import "./env.mjs"
import { HIGHLIGHT_LOST } from "../modules/report/constants.js"
import { cleanText, pickHighlights, truncate } from "../modules/report/highlight.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("高能片段")

const AT = Date.parse("2026-12-06T10:00:00+08:00")

/** 造一批候选（replies 从高到低混着给，故意打乱顺序） */
const candidates = () => [
  { id: 1, qq: "200000001", at: AT, len: 10, replies: 2 },
  { id: 2, qq: "200000002", at: AT + 1000, len: 10, replies: 9 },
  { id: 3, qq: "200000003", at: AT + 2000, len: 10, replies: 5 },
  { id: 4, qq: "200000004", at: AT + 3000, len: 10, replies: 0 },
]

/** 假的 fetchText：按 id 返回文本，5 号故意抛错 */
const fakeFetch = async id => {
  if (Number(id) === 5) throw new Error("消息已过期")
  if (Number(id) === 6) return { text: "", media: false }
  if (Number(id) === 7) return { text: "这是图", media: true }
  return { text: `消息 ${id} 的内容`, media: false }
}

check("cleanText：去掉 CQ 码、合并空白", () => {
  same(cleanText("你好[CQ:face,id=1]  世界"), "你好 世界")
  same(cleanText("  多\n行\t空白  "), "多 行 空白")
  same(cleanText(""), "")
  same(cleanText(null), "")
})

check("truncate：按码点截断并加省略号，短的不动", () => {
  same(truncate("短", 24), "短")
  const long = "一".repeat(30)
  same(truncate(long, 24), `${"一".repeat(24)}…`)
  same([...truncate(long, 24)].length, 25, "24 个字 + 1 个省略号")
  /** emoji 是代理对，按码点切不会切坏 */
  const emoji = "🎉".repeat(30)
  same(truncate(emoji, 3), "🎉🎉🎉…")
})

await check("按被回复数降序取前 3，0 回复的直接不取", async () => {
  const out = await pickHighlights(candidates(), { fetchText: fakeFetch, top: 3 })
  same(out.length, 3)
  same(out.map(i => i.id).join(","), "2,3,1")
  must(out.every(i => i.replies > 0), "0 回复不该入选")
})

await check("取回的原文会清理并截断到 24 字", async () => {
  const out = await pickHighlights([{ id: 1, qq: "200000001", at: AT, len: 10, replies: 3 }], {
    fetchText: async () => ({ text: `  ${"很".repeat(40)}  `, media: false }),
  })
  same(out.length, 1)
  same([...out[0].text].length, 25, "24 个字 + 省略号")
  must(!out[0].lost, "取到了就不是 lost")
})

await check("原文取不到时写「（原文已取不到）」且标记 lost，不抛错", async () => {
  const out = await pickHighlights([{ id: 5, qq: "200000001", at: AT, len: 10, replies: 3 }], { fetchText: fakeFetch })
  same(out.length, 1)
  same(out[0].text, HIGHLIGHT_LOST)
  same(out[0].lost, true)
})

await check("取回空文本也算取不到（不显示空引号）", async () => {
  const out = await pickHighlights([{ id: 6, qq: "200000001", at: AT, len: 10, replies: 3 }], { fetchText: fakeFetch })
  same(out[0].text, HIGHLIGHT_LOST)
  same(out[0].lost, true)
})

await check("带图片/语音的候选整条跳过（不把别人的图贴进周报）", async () => {
  const out = await pickHighlights([{ id: 7, qq: "200000001", at: AT, len: 10, replies: 3 }], { fetchText: fakeFetch })
  same(out.length, 0, "媒体消息应整条跳过")
})

await check("showContent=false 时连取都不取（隐私）", async () => {
  let called = 0
  const out = await pickHighlights(candidates(), {
    fetchText: async () => {
      called += 1
      return { text: "不该被取", media: false }
    },
    showContent: false,
  })
  same(called, 0, "不该调用 fetchText")
  same(out.length, 3, "仍然列出被回复的事实")
  must(out.every(i => i.text === ""), "不展示内容时 text 为空")
  must(out.every(i => !i.lost), "不展示内容不算 lost")
})

await check("highlight=false 时上层传空候选，这里什么都不返回", async () => {
  const out = await pickHighlights([], { fetchText: fakeFetch })
  same(out.length, 0)
})

await check("没有 fetchText 时不展示内容（只给被回复次数）", async () => {
  const out = await pickHighlights(candidates(), { top: 2 })
  same(out.length, 2)
  must(out.every(i => i.text === ""), "没有取文本的手段就不展示")
})

await check("top 可调，且不会超过候选数", async () => {
  const one = await pickHighlights(candidates(), { fetchText: fakeFetch, top: 1 })
  same(one.length, 1)
  const many = await pickHighlights(candidates(), { fetchText: fakeFetch, top: 99 })
  same(many.length, 3, "只有 3 条有回复")
})

await check("返回结构是 {id, qq, text, replies, lost}，不带原文以外的字段", async () => {
  const out = await pickHighlights([{ id: 1, qq: "200000001", at: AT, len: 10, replies: 3 }], { fetchText: fakeFetch })
  same(Object.keys(out[0]).sort().join(","), "id,lost,qq,replies,text")
})

await finish()
