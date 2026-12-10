/** 锅巴 schema：联机 */
import { FIELD_RANGES } from "../components/config.js"

const range = field => FIELD_RANGES[field] ?? {}

export function getSchema() {
  return [
    { label: "联机", component: "SOFT_GROUP_BEGIN" },
    {
      field: "coop.enabled",
      label: "启用联机",
      bottomHelpMessage: "关掉后本插件不响应任何 #组队 / #上车 / #下车 命令（群里单独关过的群不受影响）",
      component: "Switch",
    },
    {
      field: "coop.capacity",
      label: "每队人数",
      bottomHelpMessage: "一支队伍最多几个人（含发起人）",
      component: "InputNumber",
      componentProps: { ...range("coop.capacity"), placeholder: "4" },
    },
    {
      field: "coop.maxTeams",
      label: "单群同时最多队伍数",
      bottomHelpMessage: "超过之后发起新队会被拒绝，先结束或解散旧队",
      component: "InputNumber",
      componentProps: { ...range("coop.maxTeams"), placeholder: "5" },
    },
    {
      field: "coop.ttlMinutes",
      label: "队伍有效期（分钟）",
      bottomHelpMessage: "到点还没发车的队伍自动过期，过期后不再出现在 #组队 里",
      component: "InputNumber",
      componentProps: { ...range("coop.ttlMinutes"), placeholder: "120" },
    },
    {
      field: "coop.goalMaxLength",
      label: "目标文字上限",
      bottomHelpMessage: "发起队伍时写的目标最多几个字，超过会被直接拒绝（不会截断）",
      component: "InputNumber",
      componentProps: { ...range("coop.goalMaxLength"), placeholder: "12" },
    },
    {
      field: "coop.scheduleMaxDays",
      label: "预约最远天数",
      bottomHelpMessage: "可以预约到几天之内的时间，超过会被拒绝",
      component: "InputNumber",
      componentProps: { ...range("coop.scheduleMaxDays"), placeholder: "7" },
    },
    {
      field: "coop.remindBeforeMinutes",
      label: "发车前提醒（分钟）",
      bottomHelpMessage: "发车还有多少分钟时在群里 @ 一遍队员；填 0 = 不提醒",
      component: "InputNumber",
      componentProps: { ...range("coop.remindBeforeMinutes"), placeholder: "10" },
    },
    {
      field: "coop.notifyAtStart",
      label: "到点再提醒一次",
      bottomHelpMessage: "到发车时刻在群里再 @ 一遍（提醒已经发过也照发）",
      component: "Switch",
    },
    {
      field: "coop.showUid",
      label: "出图显示 UID",
      bottomHelpMessage: "关掉后队伍图里不显示成员的 UID（群里有人介意时用）",
      component: "Switch",
    },
  ]
}
