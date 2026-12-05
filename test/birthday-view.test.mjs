/**
 * 生日贺卡的 view model（设计文档 §9.3 / §14 的 `birthday-view`）
 *
 * 这里盯三件事：
 *   1. 标题 / 副行 / 年龄 / 一起玩过 这些「有才写」的规则
 *   2. 单人卡 / 合并卡 / 群周年卡 三套分支
 *   3. 入群天数、昵称兜底这类字段级降级
 *
 * 立绘池与元素底在 `illustration` 套件里，这里只验卡片组装。
 * 立绘相关断言仍用伪造的 miao 资源树，不碰真实 miao（套件要能离线跑）。
 */
import fs from "node:fs"
import path from "node:path"
import "./env.mjs"
import { env } from "./env.mjs"
import { cardData, clearPortraitCache, foundingCardData, mergedCardData, shouldMerge } from "../modules/birthday/view.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("生日贺卡")

const NOW = Date.parse("2026-12-06T10:00:00+08:00")
const sec = iso => Math.floor(Date.parse(`${iso}T12:00:00+08:00`) / 1000)

/** 伪造的 miao 资源根（只要够卡片组装出立绘即可） */
const MIAO = path.join(env.dir, "fake-miao")

function buildMiao() {
  fs.rmSync(MIAO, { recursive: true, force: true })
  const imgRoot = path.join(MIAO, "character-img")
  fs.mkdirSync(path.join(imgRoot, "钟离"), { recursive: true })
  fs.writeFileSync(path.join(imgRoot, "钟离", "01.jpg"), "fake-jpg", "utf8")

  const metaRoot = path.join(MIAO, "meta-gs", "character")
  fs.mkdirSync(path.join(metaRoot, "钟离"), { recursive: true })
  fs.writeFileSync(path.join(metaRoot, "钟离", "data.json"), JSON.stringify({ name: "钟离", elem: "geo" }), "utf8")

  const bgRoot = path.join(MIAO, "common", "bg")
  fs.mkdirSync(bgRoot, { recursive: true })
  fs.writeFileSync(path.join(bgRoot, "bg-geo.webp"), "fake-webp", "utf8")

  clearPortraitCache()
}

buildMiao()

/* ── 单人贺卡（§9.3） ───────────────────────────────── */

const base = {
  groupId: "100000001",
  groupName: "提瓦特",
  qq: "200000002",
  nickname: "样本甲",
  now: NOW,
}

check("单人卡：生日当天的标题、年龄、祝语", () => {
  const card = cardData({ ...base, days: [{ type: "birthday", age: 28, years: 0 }] })
  same(card.merged, false)
  same(card.title, "生日快乐")
  same(card.ageText, "今天是你 28 岁生日")
  same(card.secondary, "")
  must(card.blessing.includes("十连出金"), `生日祝语应喜庆，实际：${card.blessing}`)
})

check("单人卡：没登记年份时不写年龄", () => {
  const card = cardData({ ...base, days: [{ type: "birthday", age: 0, years: 0 }] })
  same(card.ageText, "今天是你的生日")
})

check("单人卡：入群周年标题是「入群纪念」，祝语换成同行那句", () => {
  const card = cardData({ ...base, days: [{ type: "join", age: 0, years: 3 }] })
  same(card.title, "入群纪念")
  same(card.ageText, "", "不是生日就不该有年龄行")
  must(card.blessing.includes("一路同行"), `实际：${card.blessing}`)
})

check("单人卡：生日 + 入群同日 → 主标题用生日，副行写入群", () => {
  const card = cardData({ ...base, days: [{ type: "birthday", age: 28 }, { type: "join", years: 3 }] })
  same(card.title, "生日快乐")
  same(card.secondary, "也是入群 3 周年")
})

check("单人卡：一起玩过 + 入群第 N 天 都写出来", () => {
  const card = cardData({
    ...base,
    days: [{ type: "birthday", age: 28 }],
    person: { joinTime: sec("2025-08-08") },
    plays: 12,
  })
  same(card.togetherText, "一起玩过 12 次 · 入群第 486 天")
})

check("单人卡：没组队记录就只留入群天数", () => {
  const card = cardData({ ...base, days: [{ type: "birthday", age: 28 }], person: { joinTime: sec("2025-08-08") }, plays: 0 })
  same(card.togetherText, "入群第 486 天")
})

check("单人卡：既没组队也没 joinTime → togetherText 为空（卡面不显示这行）", () => {
  const card = cardData({ ...base, days: [{ type: "birthday", age: 28 }], plays: 0 })
  same(card.togetherText, "")
})

check("单人卡：joinTime 缺失时用 firstSeen 算入群天数（§9.5）", () => {
  const firstSeen = NOW - 100 * 24 * 3600 * 1000
  const card = cardData({ ...base, days: [{ type: "birthday", age: 28 }], person: { firstSeen } })
  same(card.togetherText, "入群第 100 天")
})

check("单人卡：没昵称时用 QQ 后四位兜底", () => {
  const card = cardData({ ...base, nickname: "", days: [{ type: "birthday", age: 28 }] })
  same(card.nickname, "QQ 0002")
})

check("单人卡：带上立绘与元素底（模板用得到）", () => {
  /** 显式传伪造的 miaoDir，不依赖磁盘上有没有真实 miao（CI / 干净 checkout 也能跑） */
  const card = cardData({ ...base, days: [{ type: "birthday", age: 28 }], miaoDir: MIAO })
  must(card.portraitUrl.startsWith("file:///"), `实际 ${card.portraitUrl}`)
  must(card.elem.length > 0)
  must(card.elemUrl.length > 0)
  same(card.tip.length > 0, true)
})

/* ── 合并卡（§7.6） ─────────────────────────────────── */

check("shouldMerge：超过 3 人才合并", () => {
  same(shouldMerge([1, 2, 3]), false, "3 人还各自出卡")
  same(shouldMerge([1, 2, 3, 4]), true, "4 人要合并")
})

check("合并卡：每人一行，带首字兜底与日子文案", () => {
  const card = mergedCardData({
    groupName: "提瓦特",
    now: NOW,
    people: [
      { qq: "200000002", nickname: "样本甲", days: [{ type: "birthday", age: 28 }], avatar: "https://example.com/a.png" },
      { qq: "200000003", nickname: "样本乙", days: [{ type: "join", years: 3 }] },
    ],
  })
  same(card.merged, true)
  same(card.people.length, 2)
  same(card.people[0].dayText, "生日快乐")
  same(card.people[1].dayText, "入群纪念")
  same(card.people[0].avatar, "https://example.com/a.png")
  same(card.people[1].avatar, "", "没有头像时留空，模板走首字")
  same(card.people[0].initial, "样")
})

check("合并卡：生日 + 入群同日的人，dayText 两句都写", () => {
  const card = mergedCardData({
    groupName: "提瓦特",
    now: NOW,
    people: [{ qq: "200000002", nickname: "样本甲", days: [{ type: "birthday", age: 28 }, { type: "join", years: 3 }] }],
  })
  same(card.people[0].dayText, "生日快乐 · 入群纪念")
})

/* ── 群周年卡 ───────────────────────────────────────── */

check("群周年卡：标题照 §9.3 用「建群纪念」，年数单独给模板", () => {
  const card = foundingCardData({ groupName: "提瓦特", years: 3, memberCount: 48, groupId: "100000001" })
  same(card.founding, true)
  same(card.title, "建群纪念")
  same(card.years, 3)
  same(card.memberText, "现在有 48 位成员")
})

check("群周年卡：拿不到成员数就不写那句", () => {
  const card = foundingCardData({ groupName: "提瓦特", years: 3, memberCount: 0, groupId: "100000001" })
  same(card.memberText, "")
})

check("群周年卡：也有立绘与元素底", () => {
  const card = foundingCardData({ groupName: "提瓦特", years: 3, groupId: "100000001", miaoDir: MIAO })
  must(card.portraitUrl.startsWith("file:///"), `实际 ${card.portraitUrl}`)
  must(card.elemUrl.length > 0)
})

await finish()
