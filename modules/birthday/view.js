/**
 * 生日贺卡的 view model（**纯数据**，不含任何 DOM 字符串）
 *
 * 除了「读 miao 的角色目录」这一件 IO，其余全是拼装，方便断言不碰浏览器。
 *
 * 立绘选择（§9.4）：
 *   1. 候选池 = miao `resources/character-img/` 下**有 `01.jpg`** 的目录
 *   2. `seed = sha1(groupId + qq + year)` 取模 → 同人同年稳定
 *   3. 元素底读 `resources/meta-gs/character/<角色>/data.json` 的 `elem`
 */
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parts } from "../../components/time.js"
import { miaoResDir } from "../../components/constants.js"
import { CARD_TIP, DAY_TITLES, DAY_TYPES, FALLBACK_ELEM, MERGE_THRESHOLD, POOL_TTL_MS, SECONDARY_TITLES } from "./constants.js"
import { toMs } from "./state.js"
import { ageTextOf, togetherText } from "./text.js"

/** 候选池缓存：`{ at, list }` */
let poolCache = { at: 0, list: [] }
/** 元素缓存：角色名 → elem，省得每张卡都读一遍 json */
const elemCache = new Map()

const toUrl = file => {
  try {
    return fs.statSync(file).isFile() ? pathToFileURL(file).href : ""
  } catch {
    return ""
  }
}

/**
 * 立绘候选池
 *
 * 扫 97 个目录要几十毫秒，不能每张卡扫一次；给 10 分钟缓存，
 * miao 更新角色后最多 10 分钟就能感知到。
 *
 * @returns {string[]} 角色目录名（升序，保证取模稳定）
 */
export function portraitPool({ now = Date.now(), miaoDir = miaoResDir() } = {}) {
  /** 缓存要认 `miaoDir`：不同资源根不能共用一份池子（测试会同时用真 miao 与伪造目录） */
  if (poolCache.list.length && poolCache.dir === miaoDir && now - poolCache.at < POOL_TTL_MS) return poolCache.list

  const root = path.join(miaoDir, "character-img")
  let list = []
  try {
    list = fs
      .readdirSync(root, { withFileTypes: true })
      .filter(d => d.isDirectory() && d.name !== "default")
      .filter(d => fs.existsSync(path.join(root, d.name, "01.jpg")))
      .map(d => d.name)
      .sort((a, b) => a.localeCompare(b, "zh-CN"))
  } catch {
    list = []
  }

  poolCache = { at: now, list, dir: miaoDir }
  return list
}

/** 测试用：清掉候选池与元素缓存 */
export function clearPortraitCache() {
  poolCache = { at: 0, list: [] }
  elemCache.clear()
}

/** 角色的元素（`pyro` / `hydro` …）；取不到返回空串 */
export function elemOf(name, { miaoDir = miaoResDir() } = {}) {
  const key = String(name ?? "").trim()
  if (!key) return ""
  if (elemCache.has(key)) return elemCache.get(key)

  let elem = ""
  try {
    const raw = fs.readFileSync(path.join(miaoDir, "meta-gs", "character", key, "data.json"), "utf8")
    const data = JSON.parse(raw.replace(/^\uFEFF/, ""))
    elem = String(data?.elem ?? "").trim().toLowerCase()
  } catch {
    elem = ""
  }
  /** 只认 miao 的那几个元素键，脏数据一律当取不到 */
  if (!/^(anemo|cryo|dendro|electro|geo|hydro|pyro|quantum|sr)$/.test(elem)) elem = ""
  elemCache.set(key, elem)
  return elem
}

/**
 * 按 `sha1(groupId + qq + year)` 选一个角色
 *
 * @returns {{name: string, url: string, elem: string, elemUrl: string}}
 *   `name` 空串表示池子为空（模板走纯色卡）
 */
export function pickPortrait({ groupId, qq, year, miaoDir = miaoResDir() } = {}) {
  const pool = portraitPool({ miaoDir })
  if (!pool.length) return { name: "", url: "", elem: "", elemUrl: "" }

  const seed = crypto.createHash("sha1").update(`${groupId}:${qq}:${year}`).digest()
  const index = seed.readUInt32BE(0) % pool.length
  const name = pool[index]

  const url = toUrl(path.join(miaoDir, "character-img", name, "01.jpg"))
  const elem = elemOf(name, { miaoDir }) || FALLBACK_ELEM
  const elemUrl = toUrl(path.join(miaoDir, "common", "bg", `bg-${elem}.webp`))
  return { name, url, elem, elemUrl }
}

/** 入群第几天（`joinTime` 缺失时退回 `firstSeen`） */
function joinDaysOf(person, now) {
  const start = toMs(person?.joinTime) || Number(person?.firstSeen) || 0
  if (!start) return 0
  const days = Math.floor((Number(now) - start) / (24 * 3600 * 1000))
  return days > 0 ? days : 0
}

/** 一天里的多种日子 → 主标题 + 副行（§9.3） */
function titlesOf(days) {
  const order = [DAY_TYPES.birthday, DAY_TYPES.join, DAY_TYPES.founding]
  const sorted = [...days].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type))
  const main = sorted[0]
  const rest = sorted.slice(1).map(d => (SECONDARY_TITLES[d.type] ?? "").replace("{years}", String(d.years ?? 0)))
  return { title: DAY_TITLES[main?.type] ?? "纪念日", secondary: rest.filter(Boolean).join(" · ") }
}

/**
 * 单人贺卡（§9.3）
 *
 * @param opts {groupId, groupName, qq, nickname, days, person, now, plays, miaoDir}
 *   `miaoDir` 只给测试用：显式指定资源根，避免套件依赖磁盘上有没有真实 miao。
 */
export function cardData({
  groupId,
  groupName = "本群",
  qq,
  nickname,
  days = [],
  person = {},
  now = Date.now(),
  plays = 0,
  miaoDir,
} = {}) {
  const { title, secondary } = titlesOf(days)
  const birthday = days.find(d => d.type === DAY_TYPES.birthday)
  const age = birthday?.age ?? 0
  const year = parts(now).year
  const portrait = pickPortrait({ groupId, qq, year, miaoDir })

  return {
    merged: false,
    groupName,
    title,
    nickname: nickname || `QQ ${String(qq).slice(-4)}`,
    /** 「今天是你 28 岁生日」；没登记年份就不写（§9.3） */
    ageText: birthday ? ageTextOf(age) : "",
    secondary,
    /** 「一起玩过 N 次 · 入群第 N 天」；两项都 0 就不显示（§9.3） */
    togetherText: togetherText({ plays: Number(plays) || 0, joinDays: joinDaysOf(person, now) }),
    blessing: birthday ? "祝新的一年十连出金，深渊满星~" : "感谢一路同行，愿之后的日子也热闹~",
    portraitName: portrait.name,
    portraitUrl: portrait.url,
    elem: portrait.elem,
    elemUrl: portrait.elemUrl,
    tip: CARD_TIP,
    dayText: days.map(d => DAY_TITLES[d.type]).filter(Boolean).join(" · "),
  }
}

/**
 * 多人合并卡（同日超过 `MERGE_THRESHOLD` 人时，§7.6）
 *
 * 不显示立绘，每人一行 32px 头像 + 昵称 + 类型。
 *
 * @param people Array<{qq, nickname, days, avatar}>
 */
export function mergedCardData({ groupName = "本群", people = [], now = Date.now() } = {}) {
  const year = parts(now).year
  const rows = people.map(p => ({
    qq: String(p.qq),
    nickname: p.nickname || `QQ ${String(p.qq).slice(-4)}`,
    initial: [...String(p.nickname || "?")][0] ?? "?",
    avatar: p.avatar ?? "",
    dayText: p.days.map(d => DAY_TITLES[d.type]).filter(Boolean).join(" · "),
  }))

  return {
    merged: true,
    groupName,
    title: "今天有多个日子",
    people: rows,
    blessing: "一起祝他们快乐吧~",
    tip: CARD_TIP,
    year,
  }
}

/**
 * 群周年卡（§7.6 最后一行）
 *
 * @param opts {groupName, years, memberCount, groupId}
 */
export function foundingCardData({ groupName = "本群", years = 0, memberCount = 0, groupId = "", miaoDir } = {}) {
  const portrait = pickPortrait({ groupId, qq: "group", year: years, miaoDir })
  return {
    founding: true,
    groupName,
    /** 标题照 §9.3 的「建群纪念」，年数放在卡面里用大字号写（§9.1 的「建群 N 周年」是列表口径） */
    title: DAY_TITLES[DAY_TYPES.founding],
    years,
    subtitle: groupName,
    memberText: memberCount > 0 ? `现在有 ${memberCount} 位成员` : "",
    blessing: "谢谢大家一直在这里~",
    portraitUrl: portrait.url,
    elem: portrait.elem,
    elemUrl: portrait.elemUrl,
    tip: CARD_TIP,
  }
}

/** 判断要不要合并成一张列表卡 */
export const shouldMerge = people => people.length > MERGE_THRESHOLD
