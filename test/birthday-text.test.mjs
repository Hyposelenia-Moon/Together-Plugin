/**
 * 生日的文本出口（设计文档 §9.2 / §9.3 / §14 的 `birthday-text`）
 *
 * 这里只断言**用户看到的那几句话**，不碰 IO：
 *   - `#生日` 列表的排版（`12-14  样本甲  生日（还有 8 天）`）
 *   - 登记 / 删除 / 建群日 的回执
 *   - 贺卡的文本回退（图挂了也照样说清楚）
 */
import "./env.mjs"
import {
  ageTextOf,
  cardText,
  foundingCardText,
  foundingText,
  listText,
  NOT_REGISTERED_TEXT,
  registeredText,
  removedText,
  togetherText,
} from "../modules/birthday/text.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("生日文案")

const NAMES = { "200000002": "样本甲", "200000003": "样本乙" }

/* ── 列表（§9.2） ───────────────────────────────────── */

check("列表：每行是「月日  昵称  类型（还有 N 天）」", () => {
  const text = listText(
    [
      { qq: "200000002", md: "12-14", type: "birthday", age: 0, years: 0, days: 8 },
      { qq: "200000003", md: "12-20", type: "join", age: 0, years: 3, days: 14 },
    ],
    { names: NAMES },
  )
  const lines = text.split("\n")
  same(lines[0], "本群最近的日子：")
  same(lines[1], "12-14  样本甲  生日（还有 8 天）")
  same(lines[2], "12-20  样本乙  入群 3 周年（还有 14 天）")
  must(/发 #生日 3-14/.test(lines[3]), `末行应带登记提示，实际：${lines[3]}`)
})

check("列表：今天发生的写「就在今天」", () => {
  const text = listText([{ qq: "200000002", md: "12-06", type: "birthday", age: 0, years: 0, days: 0 }], { names: NAMES })
  must(text.includes("就在今天"), `应标「就在今天」，实际：${text}`)
  must(!text.includes("还有 0 天"), "不该出现「还有 0 天」")
})

check("列表：登记了年份才显示年龄", () => {
  const withAge = listText([{ qq: "200000002", md: "12-14", type: "birthday", age: 28, years: 0, days: 8 }], { names: NAMES })
  must(withAge.includes("生日 · 28 岁"), `应显示年龄，实际：${withAge}`)
})

check("列表：建群周年那行昵称写「本群」", () => {
  const text = listText([{ qq: "", md: "06-01", type: "founding", age: 0, years: 3, days: 177 }], { names: NAMES })
  must(text.includes("06-01  本群  建群 3 周年"), `实际：${text}`)
})

check("列表：没登记时回空提示，可被覆盖", () => {
  same(listText([]), "本群还没有登记生日，发 #生日 3-14 试试~")
  same(listText([], { emptyTip: "群里没人登记" }), "群里没人登记")
})

check("列表：群名有就带上，没有就不加前缀", () => {
  must(listText([{ qq: "200000002", md: "12-14", type: "birthday", days: 8 }], { names: NAMES, groupName: "提瓦特" }).startsWith("【提瓦特】本群最近的日子："))
  must(listText([{ qq: "200000002", md: "12-14", type: "birthday", days: 8 }], { names: NAMES }).startsWith("本群最近的日子："))
})

check("列表：取不到昵称时用 QQ 后四位兜底，不露空位", () => {
  const text = listText([{ qq: "200000099", md: "12-14", type: "birthday", days: 8 }], { names: NAMES })
  must(text.includes("QQ 0099"), `应兜底成 QQ 后四位，实际：${text}`)
})

/* ── 回执（§7.5） ───────────────────────────────────── */

check("登记回执：带上月日与剩余天数", () => {
  same(registeredText({ md: "03-14", days: 98 }), "记住啦，3 月 14 日 是你的生日，还有 98 天~")
})

check("登记回执：今天就是生日时不写「还有 0 天」", () => {
  const text = registeredText({ md: "12-06", days: 0 })
  must(text.includes("就是今天"), `实际：${text}`)
  must(!text.includes("还有 0 天"), "不该出现「还有 0 天」")
})

check("登记回执：带年份时补「YYYY 年生」", () => {
  const text = registeredText({ md: "03-14", year: 1998, days: 98 })
  must(text.includes("1998 年生"), `实际：${text}`)
})

check("删除回执与「没登记过」是两句话", () => {
  must(removedText().includes("已经把你的生日删掉了"))
  must(NOT_REGISTERED_TEXT.includes("还没登记"))
  must(removedText() !== NOT_REGISTERED_TEXT)
})

check("建群日回执带上日期", () => {
  same(foundingText("2024-06-01"), "记下啦，本群建群日是 2024-06-01。到那天会发建群周年贺卡~")
})

/* ── 贺卡文本回退（§9.3） ───────────────────────────── */

check("单人卡回退：标题 / 称呼 / 年龄 / 一起玩过 / 祝语齐全", () => {
  const text = cardText({
    groupName: "提瓦特",
    title: "生日快乐",
    nickname: "样本甲",
    ageText: "今天是你 28 岁生日",
    secondary: "",
    togetherText: "一起玩过 12 次 · 入群第 486 天",
    blessing: "祝新的一年十连出金，深渊满星~",
  })
  const lines = text.split("\n")
  same(lines[0], "【提瓦特】生日快乐")
  same(lines[1], "样本甲")
  same(lines[2], "今天是你 28 岁生日")
  same(lines[3], "一起玩过 12 次 · 入群第 486 天")
  same(lines[4], "", "祝语前应空一行")
  same(lines[5], "祝新的一年十连出金，深渊满星~")
})

check("单人卡回退：没有的信息不留空行", () => {
  const text = cardText({ groupName: "提瓦特", title: "生日快乐", nickname: "样本甲", blessing: "" })
  same(text, "【提瓦特】生日快乐\n样本甲")
})

check("单人卡回退：同日有入群周年时副行写出来", () => {
  const text = cardText({ groupName: "提瓦特", title: "生日快乐", nickname: "样本甲", secondary: "也是入群 3 周年" })
  must(text.includes("也是入群 3 周年"), `实际：${text}`)
})

check("合并卡回退：人数 + 每人一行 + 祝语", () => {
  const text = cardText({
    merged: true,
    groupName: "提瓦特",
    people: [
      { nickname: "样本甲", dayText: "生日快乐" },
      { nickname: "样本乙", dayText: "入群 3 周年" },
    ],
    blessing: "一起快乐~",
  })
  const lines = text.split("\n")
  same(lines[0], "【提瓦特】今天有 2 个日子：")
  same(lines[1], "· 样本甲  生日快乐")
  same(lines[2], "· 样本乙  入群 3 周年")
  same(lines[3], "")
  same(lines[4], "一起快乐~")
})

check("群周年回退：年数 + 成员数", () => {
  const text = foundingCardText({ groupName: "提瓦特", years: 3, memberCount: 48 })
  const lines = text.split("\n")
  same(lines[0], "【提瓦特】建群 3 周年快乐~")
  same(lines[1], "这个群现在有 48 位成员，一路同行到现在。")
})

check("群周年回退：拿不到成员数就不写那句", () => {
  same(foundingCardText({ groupName: "提瓦特", years: 3, memberCount: 0 }), "【提瓦特】建群 3 周年快乐~")
})

/* ── 零碎句子 ───────────────────────────────────────── */

check("年龄句：有年龄说岁数，没年龄只说「今天是你的生日」", () => {
  same(ageTextOf(28), "今天是你 28 岁生日")
  same(ageTextOf(0), "今天是你的生日")
})

check("一起玩过：次数为 0 时只留入群天数", () => {
  same(togetherText({ plays: 12, joinDays: 486 }), "一起玩过 12 次 · 入群第 486 天")
  same(togetherText({ plays: 0, joinDays: 486 }), "入群第 486 天")
  same(togetherText({ plays: 0, joinDays: 0 }), "", "都没有就是空串，卡面不显示这一行")
})

await finish()
