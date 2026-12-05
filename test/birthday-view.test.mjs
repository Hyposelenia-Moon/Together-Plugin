/**
 * 生日贺卡的 view model（设计文档 §9.3 / §9.4 / §14 的 `birthday-view`）
 *
 * 这里盯三件事：
 *   1. 立绘选择是**稳定**的（同一人同一年永远同一张，不然每次刷新都换人）
 *   2. 标题 / 副行 / 年龄 / 一起玩过 这些「有才写」的规则
 *   3. miao 不在场时不炸（池子空 → 纯色卡）
 *
 * 用临时目录伪造一个 miao 资源树，不去碰真实 miao（套件要能离线跑）。
 */
import fs from "node:fs"
import path from "node:path"
import "./env.mjs"
import { env } from "./env.mjs"
import {
  cardData,
  clearPortraitCache,
  elemOf,
  foundingCardData,
  mergedCardData,
  pickPortrait,
  portraitPool,
  shouldMerge,
} from "../modules/birthday/view.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("生日贺卡")

const NOW = Date.parse("2026-12-06T10:00:00+08:00")
const sec = iso => Math.floor(Date.parse(`${iso}T12:00:00+08:00`) / 1000)

/** 伪造的 miao 资源根 */
const MIAO = path.join(env.dir, "fake-miao")
const CHARS = ["钟离", "雷电将军", "胡桃", "无元素路人", "空目录"]

function buildMiao() {
  fs.rmSync(MIAO, { recursive: true, force: true })
  const imgRoot = path.join(MIAO, "character-img")
  for (const name of CHARS) {
    fs.mkdirSync(path.join(imgRoot, name), { recursive: true })
    /** 「空目录」故意不给 01.jpg，验证候选池会跳过它 */
    if (name !== "空目录") fs.writeFileSync(path.join(imgRoot, name, "01.jpg"), "fake-jpg", "utf8")
  }
  /** default 目录永远不该进池子 */
  fs.mkdirSync(path.join(imgRoot, "default"), { recursive: true })
  fs.writeFileSync(path.join(imgRoot, "default", "01.jpg"), "fake-jpg", "utf8")

  const metaRoot = path.join(MIAO, "meta-gs", "character")
  const elems = { 钟离: "geo", 雷电将军: "electro", 胡桃: "pyro" }
  for (const [name, elem] of Object.entries(elems)) {
    fs.mkdirSync(path.join(metaRoot, name), { recursive: true })
    fs.writeFileSync(path.join(metaRoot, name, "data.json"), JSON.stringify({ name, elem }), "utf8")
  }
  /** 脏数据：elem 不在白名单里 */
  fs.mkdirSync(path.join(metaRoot, "无元素路人"), { recursive: true })
  fs.writeFileSync(path.join(metaRoot, "无元素路人", "data.json"), JSON.stringify({ elem: "dirt" }), "utf8")

  const bgRoot = path.join(MIAO, "common", "bg")
  fs.mkdirSync(bgRoot, { recursive: true })
  for (const elem of ["geo", "electro", "pyro", "hydro"]) {
    fs.writeFileSync(path.join(bgRoot, `bg-${elem}.webp`), "fake-webp", "utf8")
  }

  clearPortraitCache()
}

buildMiao()

/* ── 立绘候选池（§9.4） ─────────────────────────────── */

check("候选池：只收有 01.jpg 的目录，跳过 default", () => {
  const pool = portraitPool({ now: NOW, miaoDir: MIAO })
  same(pool.length, 4, `应收到 4 个，实际 ${pool.join(", ")}`)
  must(!pool.includes("default"), "default 不该进池子")
  must(!pool.includes("空目录"), "没有 01.jpg 的目录不该进池子")
})

check("候选池：有缓存（10 分钟内不重复扫盘）", () => {
  const first = portraitPool({ now: NOW, miaoDir: MIAO })
  /** 把磁盘上的角色删掉，缓存期内仍应返回旧结果 */
  fs.rmSync(path.join(MIAO, "character-img", "胡桃"), { recursive: true, force: true })
  const second = portraitPool({ now: NOW + 60_000, miaoDir: MIAO })
  same(second.length, first.length, "缓存期内不该重扫")

  /** 超过 TTL 后重扫，胡桃应消失 */
  const third = portraitPool({ now: NOW + 11 * 60_000, miaoDir: MIAO })
  must(!third.includes("胡桃"), `过期后应重扫，实际 ${third.join(", ")}`)

  buildMiao()
})

check("候选池：miao 不在场时返回空数组，不抛错", () => {
  const pool = portraitPool({ now: NOW, miaoDir: path.join(MIAO, "不存在") })
  same(pool.length, 0)
  clearPortraitCache()
})

/* ── 元素 ───────────────────────────────────────────── */

check("elemOf：读得到角色元素", () => {
  same(elemOf("钟离", { miaoDir: MIAO }), "geo")
  same(elemOf("雷电将军", { miaoDir: MIAO }), "electro")
})

check("elemOf：脏数据 / 查不到 / 空名一律返回空串", () => {
  same(elemOf("无元素路人", { miaoDir: MIAO }), "", "不在白名单的 elem 应被丢掉")
  same(elemOf("查无此人", { miaoDir: MIAO }), "")
  same(elemOf("", { miaoDir: MIAO }), "")
  same(elemOf(null, { miaoDir: MIAO }), "")
})

/* ── 选角稳定性 ─────────────────────────────────────── */

check("pickPortrait：同一人同一年永远同一张（§9.4）", () => {
  const a = pickPortrait({ groupId: "100000001", qq: "200000002", year: 2026, miaoDir: MIAO })
  const b = pickPortrait({ groupId: "100000001", qq: "200000002", year: 2026, miaoDir: MIAO })
  same(a.name, b.name, "同一年不该换人")
  same(a.url, b.url)
  must(a.name !== "", "应选到一个角色")
})

check("pickPortrait：不同群 / 不同人 / 不同年 会散开（不是永远同一个人）", () => {
  const names = new Set()
  for (let i = 0; i < 40; i++) {
    names.add(pickPortrait({ groupId: "100000001", qq: `2000000${i}`, year: 2026, miaoDir: MIAO }).name)
  }
  must(names.size > 1, `40 个人不该全是同一个角色，实际 ${[...names].join(",")}`)
})

check("pickPortrait：带上角色自己的元素底", () => {
  const picked = pickPortrait({ groupId: "100000001", qq: "200000002", year: 2026, miaoDir: MIAO })
  must(/^file:\/\/\//.test(picked.url), `立绘应是 file:// 地址，实际 ${picked.url}`)
  must(["geo", "electro", "pyro", "hydro"].includes(picked.elem), `元素应在白名单内，实际 ${picked.elem}`)
  must(/bg-\w+\.webp$/.test(decodeURIComponent(picked.elemUrl)), `元素底应是 bg-*.webp，实际 ${picked.elemUrl}`)
})

check("pickPortrait：池子为空时返回空结构（模板走纯色卡）", () => {
  const empty = pickPortrait({ groupId: "1", qq: "2", year: 2026, miaoDir: path.join(MIAO, "不存在") })
  same(empty, { name: "", url: "", elem: "", elemUrl: "" })
})

check("pickPortrait：角色没有元素数据时退回 hydro", () => {
  /** 只有一个角色的池子，且它没有 meta → 元素应退成 hydro */
  const tiny = path.join(env.dir, "tiny-miao")
  fs.rmSync(tiny, { recursive: true, force: true })
  fs.mkdirSync(path.join(tiny, "character-img", "无元素路人"), { recursive: true })
  fs.writeFileSync(path.join(tiny, "character-img", "无元素路人", "01.jpg"), "x", "utf8")
  fs.mkdirSync(path.join(tiny, "common", "bg"), { recursive: true })
  fs.writeFileSync(path.join(tiny, "common", "bg", "bg-hydro.webp"), "x", "utf8")
  clearPortraitCache()

  const picked = pickPortrait({ groupId: "1", qq: "2", year: 2026, miaoDir: tiny })
  same(picked.name, "无元素路人")
  same(picked.elem, "hydro")
  must(/bg-hydro\.webp$/.test(decodeURIComponent(picked.elemUrl)), `实际 ${picked.elemUrl}`)

  fs.rmSync(tiny, { recursive: true, force: true })
  clearPortraitCache()
})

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
  const card = cardData({ ...base, days: [{ type: "birthday", age: 28 }] })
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
  const card = foundingCardData({ groupName: "提瓦特", years: 3, groupId: "100000001" })
  must(card.portraitUrl.startsWith("file:///"), `实际 ${card.portraitUrl}`)
  must(card.elemUrl.length > 0)
})

await finish()
