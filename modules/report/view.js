/**
 * 周报图的 view model（**纯数据**，不含 DOM 字符串）
 *
 * 输入是 `state.aggregate()` 的汇总 + 外面查好的昵称 / 头像 / 本周日子，
 * 输出是模板能直接 `{{each}}` 的结构。断言因此完全不碰浏览器。
 */
import { formatClock } from "../../components/time.js"
import { RANK_AVATAR_MAX, WEEKLY_TIP } from "./constants.js"

/** 千分位：`4120` → `4,120` */
export const comma = n => String(Number(n) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ",")

/** 环比：上周为 0 时不显示百分比（除以 0 没意义），返回空串 */
export function deltaText(current, previous) {
  const now = Number(current) || 0
  const before = Number(previous) || 0
  if (!before) return ""
  const pct = Math.round(((now - before) / before) * 100)
  if (pct === 0) return "与上周持平"
  return `比上周 ${pct > 0 ? "+" : ""}${pct}%`
}

/** 24 小时柱状图：高度按最大值归一，最低留 4% 免得看不见 */
function hourBars(hours) {
  const list = Array.isArray(hours) ? hours : []
  const max = Math.max(1, ...list.map(n => Number(n) || 0))
  return list.map((count, hour) => {
    const value = Number(count) || 0
    const height = value > 0 ? Math.max(4, Math.round((value / max) * 100)) : 0
    return {
      hour,
      label: String(hour).padStart(2, "0"),
      count: value,
      height,
      /** 每 3 小时标一次刻度，24 个全标会挤成一坨 */
      tick: hour % 3 === 0,
    }
  })
}

/**
 * 周报图数据（§7.8 / §10.1）
 *
 * @param summary `state.aggregate()` 的结果
 * @param opts
 *   - `groupName` 群名
 *   - `names` `{qq: 昵称}`（拿不到就退回 QQ 尾号）
 *   - `avatars` `{qq: url}`
 *   - `days` 本周日子 `[{name, label}]`（由 app 层从生日模块取，D1）
 *   - `highlights` `highlight.pickHighlights()` 的结果
 *   - `compare` 上周同口径的 totals（算环比用）
 *   - `topN` 活跃榜人数
 *   - `partial` 是否「本周至今」（§10.3）
 */
export function weeklyData(summary, {
  groupName = "本群",
  names = {},
  avatars = {},
  days = [],
  highlights = [],
  compare = null,
  topN = 5,
  partial = false,
  now = Date.now(),
} = {}) {
  const totals = summary?.totals ?? { msgs: 0, members: 0, images: 0, voices: 0, activeDays: 0 }
  const ranking = (summary?.ranking ?? []).slice(0, Math.max(1, Number(topN) || 5)).map((row, index) => {
    const nickname = String(names[row.qq] ?? "").trim() || `QQ ${String(row.qq).slice(-4)}`
    return {
      rank: index + 1,
      qq: row.qq,
      nickname,
      initial: [...nickname][0] ?? "?",
      msgs: row.msgs,
      chars: comma(row.chars),
      /** 榜上人少时给头像，多了图会太长 */
      avatar: index < RANK_AVATAR_MAX ? String(avatars[row.qq] ?? "") : "",
    }
  })

  const peak = summary?.peak
  const peakText = peak
    ? `最热闹的一分钟 ${formatClock(Number(peak.minute) * 60000)}（${peak.count} 条）`
    : ""

  const late = summary?.late
  const lateText = late
    ? `深夜最活跃：${String(names[late.qq] ?? "").trim() || `QQ ${String(late.qq).slice(-4)}`}（${late.msgs} 条）`
    : ""

  return {
    title: "群周报",
    groupName,
    week: summary?.week ?? "",
    weekNo: summary?.weekNo ?? 0,
    rangeText: `${summary?.from ?? ""} ~ ${summary?.to ?? ""}`,
    partial,
    /** 四格数字：条消息 / 人发言 / 张图 / 段语音 */
    stats: [
      { label: "条消息", value: comma(totals.msgs) },
      { label: "人发言", value: comma(totals.members) },
      { label: "张图", value: comma(totals.images) },
      { label: "段语音", value: comma(totals.voices) },
    ],
    /** 环比 + 峰值，两项都没有时整行省略 */
    deltaText: compare ? deltaText(totals.msgs, compare.msgs) : "",
    peakText,
    hasLine2: Boolean((compare && deltaText(totals.msgs, compare.msgs)) || peakText),
    activeDays: totals.activeDays,
    ranking,
    hours: hourBars(summary?.hours),
    highlights: (highlights ?? []).map(item => ({
      text: item.text,
      lost: Boolean(item.lost),
      nickname: String(names[item.qq] ?? "").trim() || `QQ ${String(item.qq).slice(-4)}`,
      replies: item.replies,
    })),
    days: (days ?? []).map(item => ({ name: item.name, label: item.label })),
    lateText,
    tip: WEEKLY_TIP,
    /** 页脚用：`#周报` 是手动查，图里不写死时间 */
    now,
  }
}

/** 有没有榜（空榜整块省略，不留空标题） */
export const hasRanking = data => Array.isArray(data?.ranking) && data.ranking.length > 0
