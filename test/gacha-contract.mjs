/** 评审用的命令和发送协议样例，不对运行中的机器人注册规则。 */
import { ten } from "../modules/gacha/model.js"

export function classify(msg, enabled) {
  if (!enabled) return false
  if (/^#十连\s*(角色|武器)\s*[12]?$/.test(msg)) return "ten"
  if (/^#抽奖/.test(msg)) return false
  if (/^#+(?:10|[武器池常驻]*[一二三四五六七八九]?[十百]+|抽|单)[连抽卡奖][123武器池常驻]*$/.test(msg) ||
      /^#+定轨$|^#定轨.*$/.test(msg)) return "usage"
  const query = msg.match(/^#(攒抽|抽卡概率)\s*(.*)$/)
  return query ? query[2] ? query[1] : "usage" : false
}

const pending = new Set()
export async function requestTen(account, sendImage, random) {
  if (pending.has(account.key) || !account.remaining) return false
  pending.add(account.key)
  try {
    const { draws, next } = ten(account.state, random)
    if (!await sendImage(draws)) return false
    account.state = next
    account.remaining--
    return true
  } finally {
    pending.delete(account.key)
  }
}
