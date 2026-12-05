/** 锅巴 schema：生日与周年 */
import { FIELD_RANGES } from "../components/config.js"

const range = field => FIELD_RANGES[field] ?? {}

export function getSchema() {
  return [
    { label: "生日与周年", component: "SOFT_GROUP_BEGIN" },
    {
      field: "birthday.enabled",
      label: "启用生日",
      bottomHelpMessage: "关掉后不响应 #生日 / #建群日，也不发贺卡",
      component: "Switch",
    },
    {
      field: "birthday.notifyHour",
      label: "贺卡发送时刻",
      bottomHelpMessage: "每天这个整点检查一次谁过生日 / 谁入群满年，命中就发（本地时间，0–23）",
      component: "InputNumber",
      componentProps: { ...range("birthday.notifyHour"), placeholder: "9" },
    },
    {
      field: "birthday.cardEnabled",
      label: "自动发贺卡",
      bottomHelpMessage: "关掉后只登记日子、到点不打扰（#生日 仍能查）",
      component: "Switch",
    },
    {
      field: "birthday.joinAnniversary",
      label: "算入群周年",
      bottomHelpMessage: "把「入群满一年」这类日子也算作要提醒的日子（需要框架能拿到入群时间）",
      component: "Switch",
    },
  ]
}
