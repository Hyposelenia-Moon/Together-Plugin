/**
 * 生日数据存取（设计文档 §5.5 / §14 的 `birthday-store`）
 *
 * 与 `coop-store` 同构：原子写、坏文件重建、群级锁。
 * 这里额外盯两件事：
 *   1. 生日与联机用的是两把锁（`birthday:<gid>` / `coop:<gid>`），不能互相阻塞
 *   2. `normalize` 要把缺字段补齐，但**不能**把用户登记的 `md`/`year` 弄丢
 *
 * 注意：本套件里的异步用例必须 `await`，否则会和后面用例的 `clean()` 抢文件。
 */
import fs from "node:fs"
import path from "node:path"
import "./env.mjs"
import { env } from "./env.mjs"
import {
  BIRTHDAY_SCHEMA,
  birthdayDir,
  birthdayFile,
  emptyBirthday,
  listGroups,
  mutateBirthday,
  readBirthday,
  writeBirthday,
} from "../modules/birthday/store.js"
import { coopDir, mutateCoop, readCoop } from "../modules/coop/store.js"
import { createChecker, must, same } from "./_helper.mjs"

const { check, finish } = createChecker("生日存取")

const GID = "100000001"
const GID2 = "100000002"

/** 每个用例都从干净的文件开始 */
function clean() {
  fs.rmSync(birthdayDir(), { recursive: true, force: true })
  fs.mkdirSync(birthdayDir(), { recursive: true })
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

check("空群：读出来是空结构，不落盘", () => {
  clean()
  const data = readBirthday(GID)
  same(data.schema, BIRTHDAY_SCHEMA)
  same(data.group, GID)
  same(data.groupFounding, "")
  same(Object.keys(data.people).length, 0)
  same(Object.keys(data.sent).length, 0)
  must(!fs.existsSync(birthdayFile(GID)), "只是读一下不该建文件")
})

check("写进去再读回来：内容一致", () => {
  clean()
  const data = emptyBirthday(GID)
  data.groupFounding = "2024-06-01"
  data.people["200000002"] = { md: "03-14", year: 1998, joinTime: 1_700_000_000_000, firstSeen: 1_760_000_000_000 }
  must(writeBirthday(GID, data) === true, "写入应成功")

  const back = readBirthday(GID)
  same(back.groupFounding, "2024-06-01")
  same(back.people["200000002"].md, "03-14")
  same(back.people["200000002"].year, 1998)
  same(back.people["200000002"].joinTime, 1_700_000_000_000)
})

check("原子写：不留下 .tmp 残file", () => {
  clean()
  writeBirthday(GID, emptyBirthday(GID))
  const files = fs.readdirSync(birthdayDir())
  must(files.length === 1, `目录里应只有 1 个文件，实际 ${files.join(", ")}`)
  must(files[0].endsWith(".json"), `应只有 .json，实际 ${files[0]}`)
})

check("坏文件：改名成 .broken-<ts> 并重建空结构", () => {
  clean()
  fs.writeFileSync(birthdayFile(GID), "{ 这不是 json", "utf8")
  const data = readBirthday(GID)
  same(Object.keys(data.people).length, 0, "应重建为空结构")

  const broken = fs.readdirSync(birthdayDir()).filter(f => f.includes(".broken-"))
  must(broken.length === 1, `应留下 1 个坏文件备份，实际 ${broken.join(", ")}`)
})

check("形状不对（people 不是对象）也当坏文件处理", () => {
  clean()
  fs.writeFileSync(birthdayFile(GID), JSON.stringify({ schema: 1, group: GID, people: "坏了" }), "utf8")
  const data = readBirthday(GID)
  must(data.people && typeof data.people === "object" && !Array.isArray(data.people), "people 应被补齐成对象")
  must(fs.readdirSync(birthdayDir()).some(f => f.includes(".broken-")), "应留下坏文件备份")
})

check("normalize：非法 md 会被丢掉，joinTime 秒级自动转毫秒", () => {
  clean()
  fs.writeFileSync(
    birthdayFile(GID),
    JSON.stringify({
      schema: 1,
      group: GID,
      people: {
        "200000001": { md: "02-30", joinTime: 1_700_000_000 },
        "200000002": { md: "03-14", joinTime: 1_700_000_000_000 },
        "200000003": { joinTime: 0 },
      },
    }),
    "utf8",
  )
  const data = readBirthday(GID)
  must(!("md" in data.people["200000001"]), "02-30 不存在，应被丢掉")
  same(data.people["200000001"].joinTime, 1_700_000_000_000, "秒级 joinTime 应转成毫秒")
  same(data.people["200000002"].joinTime, 1_700_000_000_000, "已经是毫秒的不要再乘")
  same(data.people["200000003"].joinTime, 0, "joinTime=0 应保留成 0")
})

await check("mutateBirthday：action 返回的 result 会带出来，数据也会落盘", async () => {
  clean()
  const r = await mutateBirthday(GID, data => {
    data.people["200000002"] = { md: "03-14" }
    return { data, result: { ok: true, changed: true, echo: "hi" } }
  })
  must(r.ok === true, `应成功，实际 ${JSON.stringify(r)}`)
  same(r.value.result.echo, "hi")
  same(readBirthday(GID).people["200000002"].md, "03-14", "changed=true 时应落盘")
})

await check("mutateBirthday：result.changed=false 时不落盘", async () => {
  clean()
  const r = await mutateBirthday(GID, data => {
    data.people["200000002"] = { md: "03-14" }
    return { data, result: { ok: true, changed: false } }
  })
  must(r.ok === true, "锁应正常拿到")
  must(!fs.existsSync(birthdayFile(GID)), "没变化就不该建文件")
})

await check("mutateBirthday：同一群的两个写操作串行，不会互相覆盖", async () => {
  clean()
  const task = label =>
    mutateBirthday(GID, async data => {
      await sleep(30)
      data.people[`2000000${label.charCodeAt(0)}`] = { md: "03-14" }
      return { data, result: { ok: true, changed: true } }
    })

  const results = await Promise.all([task("A"), task("B")])
  must(results.every(r => r.ok), `两个都应成功：${JSON.stringify(results.map(r => r.ok))}`)
  const people = readBirthday(GID).people
  same(Object.keys(people).length, 2, `两条都该留下，实际 ${Object.keys(people).join(", ")}`)
})

await check("生日锁与联机锁互不阻塞（两个模块各用一把锁）", async () => {
  clean()
  fs.rmSync(coopDir(), { recursive: true, force: true })
  fs.mkdirSync(coopDir(), { recursive: true })

  /** 生日锁占住 250ms，联机写在 10ms 内就要完成 */
  const bday = mutateBirthday(GID, async data => {
    await sleep(250)
    data.people["200000002"] = { md: "03-14" }
    return { data, result: { ok: true, changed: true } }
  })

  await sleep(20)
  const coop = await mutateCoop(
    GID,
    data => {
      data.nextId = 5
      return { data, result: { ok: true, changed: true } }
    },
    { waitMs: 100 },
  )
  must(coop.ok === true, "联机不该被生日锁挡住")
  same(readCoop(GID).nextId, 5)

  await bday
  same(readBirthday(GID).people["200000002"].md, "03-14")
})

await check("mutateBirthday：超时返回 lock-timeout，且第二个任务体不执行", async () => {
  clean()
  let secondRan = false
  const holder = mutateBirthday(GID, async data => {
    await sleep(300)
    data.groupFounding = "2024-06-01"
    return { data, result: { ok: true, changed: true } }
  })

  await sleep(20)
  const timedOut = await mutateBirthday(
    GID,
    async data => {
      secondRan = true
      return { data, result: { ok: true, changed: true } }
    },
    { waitMs: 50 },
  )
  must(timedOut.ok === false, "应超时")
  same(timedOut.reason, "lock-timeout")
  must(secondRan === false, "超时的任务体不该被执行")

  await holder
  same(readBirthday(GID).groupFounding, "2024-06-01", "先拿到锁的那个任务要正常完成")
})

await check("mutateBirthday：action 抛错时返回 task-failed，锁不会卡死", async () => {
  clean()
  const bad = await mutateBirthday(GID, () => {
    throw new Error("故意炸一下")
  })
  must(bad.ok === false, "应失败")
  same(bad.reason, "task-failed")
  must(bad.error instanceof Error, "应把原始错误带出来")

  const good = await mutateBirthday(GID, data => {
    data.people["200000002"] = { md: "03-14" }
    return { data, result: { ok: true, changed: true } }
  })
  must(good.ok === true, "锁不该卡死，后续写应成功")
})

await check("listGroups：只认纯数字文件名", async () => {
  clean()
  writeBirthday(GID, emptyBirthday(GID))
  writeBirthday(GID2, emptyBirthday(GID2))
  fs.writeFileSync(path.join(birthdayDir(), "notes.json"), "{}", "utf8")
  fs.writeFileSync(path.join(birthdayDir(), "123.tmp"), "{}", "utf8")

  const groups = await listGroups()
  same(groups.length, 2, `应只认出 2 个群，实际 ${groups.join(", ")}`)
  must(groups.includes(GID) && groups.includes(GID2), `群号应齐全，实际 ${groups.join(", ")}`)
})

await check("listGroups：目录不存在时返回空数组，不抛错", async () => {
  fs.rmSync(birthdayDir(), { recursive: true, force: true })
  const groups = await listGroups()
  same(groups.length, 0)
})

check("数据目录跟着 TOGETHER_DATA_DIR 走（套件不污染真实 data/）", () => {
  must(
    path.resolve(birthdayDir()).startsWith(path.resolve(env.dataDir)),
    `birthdayDir 应在临时目录下：${birthdayDir()} vs ${env.dataDir}`,
  )
  must(birthdayDir() !== coopDir(), "生日与联机应各用各的目录")
})

await finish()
