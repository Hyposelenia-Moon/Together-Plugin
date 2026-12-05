/**
 * 立绘池与元素底（设计文档 §9.4 / §13 的 `illustration`）
 *
 * 生日贺卡的立绘是**只读引用** miao 的资源（D8：不复制、不下载）。这一套守的是：
 *   1. 候选池的筛选口径——只收有 `01.jpg` 的目录，`default` 永远不进池子
 *   2. 选角稳定性——`sha1(群 + QQ + 年)` 取模，同一人同一年永远同一张
 *   3. 降级——miao 不在场 / 角色没有元素数据 / 池子为空，都要退到能出图的状态
 *
 * 用临时目录伪造 miao 资源树，不碰真实 miao（套件要能离线跑）。
 * 贺卡 view model 本身在 `birthday-view` 套件里，这里只管立绘。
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
  pickPortrait,
  portraitPool,
} from "../modules/birthday/view.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("立绘与元素底")

const NOW = Date.parse("2026-12-06T10:00:00+08:00")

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

/* ── 候选池筛选（§9.4） ─────────────────────────────── */

check("候选池：只收有 01.jpg 的目录，跳过 default", () => {
  const pool = portraitPool({ now: NOW, miaoDir: MIAO })
  same(pool.length, 4, `应收到 4 个，实际 ${pool.join(", ")}`)
  must(!pool.includes("default"), "default 不该进池子")
  must(!pool.includes("空目录"), "没有 01.jpg 的目录不该进池子")
})

check("候选池：按中文拼音升序（同一份资源每次顺序一致）", () => {
  const pool = portraitPool({ now: NOW, miaoDir: MIAO })
  const sorted = [...pool].sort((a, b) => a.localeCompare(b, "zh-CN"))
  same(pool, sorted, `顺序应与 localeCompare 一致，实际 ${pool.join(", ")}`)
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

check("候选池：miao 不在场时返回空数组，不抛错（D8 软依赖）", () => {
  const pool = portraitPool({ now: NOW, miaoDir: path.join(MIAO, "不存在") })
  same(pool.length, 0)
  clearPortraitCache()
})

check("候选池：character-img 整个目录缺失也不抛错", () => {
  const bare = path.join(env.dir, "bare-miao")
  fs.rmSync(bare, { recursive: true, force: true })
  fs.mkdirSync(bare, { recursive: true })
  clearPortraitCache()
  same(portraitPool({ now: NOW, miaoDir: bare }).length, 0)
  fs.rmSync(bare, { recursive: true, force: true })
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

check("elemOf：data.json 坏掉时返回空串，不抛错", () => {
  const bad = path.join(MIAO, "meta-gs", "character", "坏文件")
  fs.mkdirSync(bad, { recursive: true })
  fs.writeFileSync(path.join(bad, "data.json"), "{ 这不是 JSON", "utf8")
  same(elemOf("坏文件", { miaoDir: MIAO }), "")
})

/* ── 选角稳定性（§9.4） ─────────────────────────────── */

check("pickPortrait：同一人同一年永远同一张", () => {
  const a = pickPortrait({ groupId: "100000001", qq: "200000002", year: 2026, miaoDir: MIAO })
  const b = pickPortrait({ groupId: "100000001", qq: "200000002", year: 2026, miaoDir: MIAO })
  same(a.name, b.name, "同一年不该换人")
  same(a.url, b.url)
  must(a.name !== "", "应选到一个角色")
})

check("pickPortrait：换年 / 换群 / 换人 会重新散开", () => {
  const base = { groupId: "100000001", qq: "200000002", year: 2026, miaoDir: MIAO }
  const byYear = new Set()
  for (const year of [2026, 2027, 2028, 2029, 2030, 2031]) byYear.add(pickPortrait({ ...base, year }).name)
  must(byYear.size > 1, `跨年不该永远同一个人，实际 ${[...byYear].join(",")}`)

  const names = new Set()
  for (let i = 0; i < 40; i++) names.add(pickPortrait({ ...base, qq: `2000000${i}` }).name)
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

/* ── 卡片层的立绘降级（§13） ────────────────────────── */

check("贺卡：拿不到立绘时 portraitUrl 为空串，模板收掉立绘区", () => {
  const card = cardData({
    groupId: "100000001",
    groupName: "提瓦特",
    qq: "200000002",
    nickname: "样本甲",
    now: NOW,
    days: [{ type: "birthday", age: 28 }],
    miaoDir: path.join(MIAO, "不存在"),
  })
  same(card.portraitUrl, "", "没立绘就该是空串")
  same(card.elem, "")
  same(card.elemUrl, "")
  /** 其余字段照常，不能因为没立绘就整张卡废掉 */
  same(card.title, "生日快乐")
  same(card.nickname, "样本甲")
})

check("群周年卡：拿不到立绘时同样退化成纯色卡", () => {
  const card = foundingCardData({
    groupName: "提瓦特",
    years: 3,
    groupId: "100000001",
    miaoDir: path.join(MIAO, "不存在"),
  })
  same(card.portraitUrl, "")
  same(card.title, "建群纪念", "没立绘也要能出卡")
})

await finish()
