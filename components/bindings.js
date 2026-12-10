/**
 * D6 三段信息：群昵称 / 原神 UID / 游戏昵称
 *
 * 三段都**只用于渲染**，取不到就给降级值，绝不阻塞出图（设计文档 §11 降级矩阵）：
 *
 *   群昵称    e.group.pickMember(qq)?.card || nickname   → 失败回落 `QQ <尾号>`
 *   UID       Redis `Yz:genshin:mys:qq-uid:<qq>`，回退 `genshin:id-uid:<qq>`（同 miao ProfileRank 的读法）
 *   游戏昵称  miao 的 `new Player(uid, 'gs').name`        → 失败回落「昵称未获取」
 *
 * 游戏昵称带 5 分钟内存缓存：一次列表图最多 4 人 × 若干队，
 * 不缓存的话每次渲染都要摸一遍 miao 的本地面板数据。
 */
import { LIMITS } from "./constants.js"
import { log } from "./logger.js"

/** 游戏昵称缓存：qq → {name, at} */
const NAME_TTL = 5 * 60 * 1000
const nameCache = new Map()

/** 群昵称缓存：`<gid>:<qq>` → {name, at}；群名片改得慢，缓存 10 分钟 */
const CARD_TTL = 10 * 60 * 1000
const cardCache = new Map()

/** 头像缓存：qq → {url, at}；1 小时，失败也缓存（避免每次渲染都等超时） */
/**
 * 给可能挂住的框架调用加一个时间上限
 *
 * 头像走的是框架的 `pickMember()` / `getAvatarUrl()`，底层是网络请求；接口不响应时
 * 整个列表图会一直等。超时按「取不到」处理，交给首字色块兜底（`LIMITS.avatarTimeoutMs`）。
 */
function withTimeout(promise, ms) {
  return new Promise(resolve => {
    /**
     * 计时器在**结算时清掉**，不要 `unref()`：`unref` 之后如果事件循环里没有别的活儿，
     * 进程会先退出，这个 Promise 就永远不结算（套件会报 unsettled top-level await）。
     */
    const timer = setTimeout(() => resolve(""), ms)
    Promise.resolve(promise).then(
      value => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve("")
      },
    )
  })
}

const AVATAR_TTL = 60 * 60 * 1000
const avatarCache = new Map()

/** 测试与「刷新成员表」时清空缓存 */
export function clearBindingsCache() {
  nameCache.clear()
  cardCache.clear()
  avatarCache.clear()
}

/** 取 redis（框架在 `lib/config/redis.js` 里挂 global.redis；套件里没有就返回 null） */
const redisClient = () => {
  const r = globalThis.redis
  return r && typeof r.get === "function" ? r : null
}

/**
 * 原神 UID
 *
 * 只读 redis，**不触发任何网络请求**（不调 mys 接口，不给用户凭空发绑定提示）。
 * @returns {Promise<string>} 9 位 UID，取不到给空串
 */
export async function uidOf(qq) {
  const id = String(qq ?? "").trim()
  if (!id) return ""
  const redis = redisClient()
  if (!redis) return ""
  for (const key of [`Yz:genshin:mys:qq-uid:${id}`, `genshin:id-uid:${id}`]) {
    try {
      const uid = await redis.get(key)
      if (uid) return String(uid).trim()
    } catch (err) {
      log("warn", `[Together][bindings] 读 UID 失败（${key}）：${String(err?.message ?? err)}`)
    }
  }
  return ""
}

/**
 * 游戏昵称
 *
 * 动态 import miao 的 `models/index.js`：miao 不在就返回空串（软依赖，D8）。
 * miao 的 `Player` 读的是本地面板数据，不联网。
 *
 * `loadPlayer` 只给测试用：套件要能在「有 miao 的部署目录」和「没 miao 的独立
 * checkout」两种环境里跑出同样结果，不能让 import 是否成功取决于磁盘上有没有兄弟目录。
 */
export async function gameNameOf(uid, { now = Date.now(), loadPlayer } = {}) {
  const key = String(uid ?? "").trim()
  if (!key) return ""

  const hit = nameCache.get(key)
  if (hit && now - hit.at < NAME_TTL) return hit.name

  let name = ""
  try {
    const load = loadPlayer ?? (() => import("../../miao-plugin/models/index.js"))
    const { default: Player } = await load()
    name = String(new Player(key, "gs").name ?? "").trim()
  } catch {
    /** miao 缺失 / 面板数据不存在：都是「取不到」，不是错误，不打 error 日志 */
    name = ""
  }

  nameCache.set(key, { name, at: now })
  return name
}

/** 群昵称：名片 → 昵称 → `QQ <尾号>` */
export async function groupNickname(e, qq, { now = Date.now() } = {}) {
  const id = String(qq ?? "").trim()
  if (!id) return ""
  if (String(e?.user_id ?? "") === id && e?.sender) {
    const own = String(e.sender.card || e.sender.nickname || "").trim()
    if (own) return own
  }

  const cacheKey = `${e?.group_id ?? ""}:${id}`
  const hit = cardCache.get(cacheKey)
  if (hit && now - hit.at < CARD_TTL) return hit.name

  let name = ""
  try {
    const member = await e?.group?.pickMember?.(id)
    name = String(member?.card || member?.nickname || "").trim()
  } catch {
    name = ""
  }
  if (!name) name = `QQ ${id.slice(-4)}`

  cardCache.set(cacheKey, { name, at: now })
  return name
}

/**
 * 头像 URL（§11.2）
 *
 * 照 miao `ProfileRank.js:225` 的取法：`e.group.pickMember(qq).getAvatarUrl()`。
 * 这里**只取 URL 不下载**——puppeteer 加载 `file://` 页面时能直接加载 https 图片，
 * 转 data URI 会把整张图撑大几十倍，而 §11.3 有体积预算。
 *
 * 失败给空串，模板回落成 48px 圆形色块 + 昵称首字（§13 降级矩阵）。
 * 超时也按失败缓存，避免每次渲染都等满 5 秒。
 */
export async function avatarUrlOf(e, qq, { now = Date.now(), timeoutMs = LIMITS.avatarTimeoutMs } = {}) {
  const id = String(qq ?? "").trim()
  if (!id) return ""

  const hit = avatarCache.get(id)
  if (hit && now - hit.at < AVATAR_TTL) return hit.url

  let url = ""
  try {
    /** `pickMember` 是异步的，漏掉 await 会让它抛的错变成未捕获拒绝 */
    const member = await withTimeout(e?.group?.pickMember?.(id), timeoutMs)
    const raw = await withTimeout(member?.getAvatarUrl?.(), timeoutMs)
    url = typeof raw === "string" && /^https?:\/\//.test(raw) ? raw : ""
  } catch {
    url = ""
  }

  /** 缓存上限：超了就丢最早的一条（Map 保持插入序） */
  if (avatarCache.size >= LIMITS.avatarCacheMax) avatarCache.delete(avatarCache.keys().next().value)
  avatarCache.set(id, { url, at: now })
  return url
}

/**
 * 一次拿齐某人的三段信息 + 头像
 *
 * @returns {Promise<{qq, nickname, uid, gameName, uidText, nameText, avatar}>}
 *   `uidText` / `nameText` 是**给模板直接用的展示串**（空值已换成灰标文案）
 *   `avatar` 是头像 URL，拿不到就是空串（模板回落成首字色块）
 */
export async function bindingOf(e, qq, { now = Date.now(), showUid = true, loadPlayer, timeoutMs } = {}) {
  const id = String(qq ?? "").trim()
  const [nickname, uid, avatar] = await Promise.all([
    groupNickname(e, id, { now }),
    uidOf(id),
    avatarUrlOf(e, id, { now, timeoutMs }),
  ])
  const gameName = uid ? await gameNameOf(uid, { now, loadPlayer }) : ""
  return {
    qq: id,
    nickname: nickname || `QQ ${id.slice(-4)}`,
    uid,
    gameName,
    uidText: !showUid ? "" : uid || "未绑定",
    nameText: gameName || (uid ? "昵称未获取" : ""),
    avatar,
  }
}

/** 批量：一队人一次拿齐（并发，单个失败不影响其它人） */
export async function bindingsOf(e, qqs, opts = {}) {
  const list = [...new Set((qqs ?? []).map(q => String(q ?? "").trim()).filter(Boolean))]
  const out = await Promise.all(list.map(qq => bindingOf(e, qq, opts)))
  return Object.fromEntries(out.map(item => [item.qq, item]))
}
