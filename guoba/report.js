/** 锅巴 schema：群周报 */
import { FIELD_RANGES } from "../components/config.js"

const range = field => FIELD_RANGES[field] ?? {}

export function getSchema() {
  return [
    { label: "群周报", component: "SOFT_GROUP_BEGIN" },
    {
      field: "report.enabled",
      label: "启用周报采集",
      bottomHelpMessage: "关掉后不监听群消息、不计数，也不出周报",
      component: "Switch",
    },
    {
      field: "report.autoSend",
      label: "到点自动发周报",
      bottomHelpMessage: "关掉后只在有人发 #周报 时出图",
      component: "Switch",
    },
    {
      field: "report.sendWeekday",
      label: "周几发（1 = 周一 … 7 = 周日）",
      bottomHelpMessage: "按 ISO 周算：发的是「上一个完整周」的周报",
      component: "InputNumber",
      componentProps: { ...range("report.sendWeekday"), placeholder: "1" },
    },
    {
      field: "report.sendHour",
      label: "几点发（0–23）",
      bottomHelpMessage: "与「周几发」配合使用，整点触发",
      component: "InputNumber",
      componentProps: { ...range("report.sendHour"), placeholder: "9" },
    },
    {
      field: "report.topN",
      label: "活跃榜人数",
      bottomHelpMessage: "周报里列前几名发言最多的人",
      component: "InputNumber",
      componentProps: { ...range("report.topN"), placeholder: "5" },
    },
    {
      field: "report.highlight",
      label: "统计高能片段",
      bottomHelpMessage: "统计每条消息被回复了多少次，挑出被回复最多的几条当「高能」",
      component: "Switch",
    },
    {
      field: "report.showContent",
      label: "展示片段原文",
      bottomHelpMessage: "关掉后只写「第几楼、被回复几次」，不贴原话（候选环本来就不存正文，这里只是控制要不要去取）",
      component: "Switch",
    },
    {
      field: "report.minMessages",
      label: "低于多少条不出周报",
      bottomHelpMessage: "这周消息总数不够就回「这周群里有点安静」，不硬凑一张图",
      component: "InputNumber",
      componentProps: { ...range("report.minMessages"), placeholder: "30" },
    },
  ]
}
