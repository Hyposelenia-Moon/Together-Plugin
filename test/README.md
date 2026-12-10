# Together-Plugin · 回归套件

## 怎么跑

```bash
node test/run.mjs              # 跑全部
node test/run.mjs --list       # 只列清单
node test/run.mjs config guoba # 只跑文件名含这些关键词的套件
pnpm test                      # 等价于 node test/run.mjs
```

单套超时默认 120 秒，可用 `TOGETHER_TEST_TIMEOUT_MS` 调；超时按**失败**计并杀掉整棵进程树。

## 两种运行环境

套件必须在下面两种目录里跑出同样结果：

| 环境 | 特征 | 期望 |
| --- | --- | --- |
| 独立 checkout（如 `D:\文件\...\Together-Plugin`） | 旁边没有 `miao-plugin`，`test/.bot-root` 可能不存在 | 全部通过；`ui-baseline` 因缺 miao 跳过 |
| 部署目录（`<bot根>/plugins/Together-Plugin`） | 旁边就是真实 miao，`test/.bot-root` 存在 | 全部通过（含 `ui-baseline`） |

两条纪律保证这件事：

- 会 `import("../../miao-plugin/...")` 的代码，加载器必须可注入（`gameNameOf` 的 `loadPlayer`），否则部署目录会真的把 miao 加载进来，进程不退出 → 表现为「套件超时被杀」
- 读 miao 资源的 view 函数要接受显式 `miaoDir`（`cardData` / `foundingCardData` / `portraitPool` / `pickPortrait`），套件传伪造目录，不依赖磁盘上有没有真 miao

## CI

`.github/workflows/ci.yml`（CI v7）在 push / PR 上跑全量套件，Node 24 + `TZ=Asia/Shanghai`。跳过数会写进 Step Summary —— 云端没有 miao，`ui-baseline` 必然跳过，这是设计使然。

CI 上**必须先装两份依赖**（就是下面「独立 checkout」那两行）：

```bash
npm install --no-save --no-audit --no-fund "yaml@^2.9.1" "art-template@^4.13.2"
```

云端没有 bot 根、也没有本机那两条 Junction，不装就会在 import 阶段 `ERR_MODULE_NOT_FOUND`，表现为「7 个套件秒失败、日志里只有 exit code 1」。`--no-save` 保证装完 `git status` 仍干净、也不生成 `package-lock.json`。

## 当前套件（0.8.0）

| 套件 | 验什么 |
| --- | --- |
| `config.test.mjs` | 配置三层：`defSet/config.yaml` 占位符、`config/config.yaml.example` 参考值、`components/config.js` 的 `DEFAULTS` 三者键与值必须一致；`yamlValue` 的转义、数值范围、坏值回退、`reloadConfig` 原地改写 |
| `guoba-schema.test.mjs` | 锅巴面板：schema 字段与 `CONFIG_FIELDS` 一一对应、分组头在最前、数值 min/max 与 `FIELD_RANGES` 一致；`getConfigData` / `setConfigData` 的读写与**保存失败时一个字节都不写** |
| `render-template.test.mjs` | 模板：`TPL` 里的模板都存在、能编译能渲染、没有 4.x 不认的 `{{* *}}` 注释、帮助图里只出现已实现命令、列表图能出队伍与成员、空群给引导语、贺卡三套分支、`base.css` 兜底样式存在且 `style.css` 已删除 |
| `ui-baseline.test.mjs` | UI 基线：从 miao 的 `common.css` 读出版心 600px、`.head-box .title` 36px、`.cont` 圆角与 `card-bg.png`、金 `#d3bc8e`、`.copyright` 14px、三族字体、hydro 底图，与本插件模板比对；miao 改版这里先红 |
| `smoke-imports.test.mjs` | 入口：`index.js` 导出的七个 app 能被 `new`、rule 与命令清单一一对应、`#组队结束/解散` 排在 `#组队` 之前、`#路线` 与 `#路线开关` 各走各的、更新别名排在 Atlas 兜底之前、`#周报` 数据不足时回人话而不是 `return false`、出图成功 `return true` / 回退文本 `return false`、task 的 `fnc` 是函数 |
| `route-query.test.mjs` | 路线：词条表 id/title 唯一、分类与刷新周期都在枚举里、别名不跨词条撞车、图片路径等于 `img/<分类>/<id>.jpg`；`normalize` 全角转半角；五级降级（标题精确 / 别名精确 / 唯一包含 / 多命中给候选 / 没找到）、不做模糊纠错、空泛词当没写词条；五个总览的文本回退；图缺时 `showBoard` 仍 `return true`、私聊抛 `ValidationError`；图都到位时逐张核对大小（没图就跳过） |
| `update-alias.test.mjs` | 更新别名：`#联机更新` 只认整串（旧名 `#更新联机` 不复活）、命令名不以「更新」开头（避开 MCSM-Plugin 的 accept 前缀吞消息）、转发串是插件目录名、优先级 3000 排在 Atlas 兜底（10000）之前、影子事件只换 `msg` 不污染原事件、目录不是 git 仓库时抛人话而不是静默 |
| `at-guard.test.mjs` | 转发守卫：`@` 的是别的 bot 时七个 app 的所有可运行入口一律 `return false` 且不发送消息；`@` 本 bot、未 @ 任何人、私聊三种情况不误伤；`e.at` 为数组时也能判定 |
| `coop-time.test.mjs` | 时间解析：三种写法、跨天跨月跨年、`02-29` 平年顺延、超 `scheduleMaxDays` 拒绝、非法输入一律报错不猜、目标里的数字与冒号不误切 |
| `coop-state.test.mjs` | 状态机：建队与上限、一人一队、满员、上下车、队长顺延、自动解散、收车 / 解散 / 到期、提前提醒不重发、重启自愈的 30 分钟窗口 |
| `coop-stats.test.mjs` | 统计：`done` 才计、`expired` 与解散不计、`goals` 只留前 5、`lastPlayAt` 取最大、`recent` 截断到 20 条 |
| `coop-store.test.mjs` | 数据：原子写不留 `.tmp`、坏文件改名重建、群级锁串行、**超时后任务体不执行**、任务异常不卡死锁、`listGroups` 只认纯数字文件名 |
| `birthday-state.test.mjs` | 日子计算：月日合法性（含 `02-29` 平年顺延 `03-01`）、「下一次发生」跨年顺延、周年年数（起始年当年不算）、登记 / 删除 / 建群日、成员表刷新只动 `joinTime`、`sent` 去重、当天名单 |
| `birthday-store.test.mjs` | 数据：原子写、坏文件改名重建、`people` 形状校验（`people: "坏了"` 要被拒）、秒级 `joinTime` 归一、生日锁与联机锁互不阻塞、`sent` 跨天清理 |
| `birthday-text.test.mjs` | 文案：列表排版 `12-14  样本甲  生日（还有 8 天）`、登记 / 删除 / 建群日回执、贺卡文本回退三套分支 |
| `birthday-view.test.mjs` | 贺卡数据：单人 / 合并 / 群周年三套卡、标题与副行口径、年龄只在该写时写、`一起玩过 N 次 · 入群第 N 天` 的组合与省略、`joinTime` 缺失退回 `firstSeen`、昵称兜底 |
| `bindings.test.mjs` | 三段信息：群昵称（名片 → 昵称 → `QQ 尾号`）与 10 分钟缓存、UID 两套键、redis 缺失或报错返回空串、游戏昵称在 miao 缺席时返回空、头像只认 `https?://` 且失败也缓存、`bindingOf` 的 `uidText` / `nameText` 三态、批量去重与单点失败不拖垮整批 |
| `illustration.test.mjs` | 立绘：候选池只收有 `01.jpg` 的目录（跳过 `default`）、拼音序稳定、10 分钟缓存与过期重扫、miao 或 `character-img` 缺失返回空、元素白名单与坏 `data.json` 降级、`sha1` 选角同人同年稳定且跨年散开、池空与无元素退回 hydro、贺卡无立绘时收掉立绘区 |
| `report-record.test.mjs` | 采集口径：条数 / 字符数上限 500 / 图语音 @ 按段计数 / 活跃天数去重且最多 7 天 / 候选环只收有正文的消息且只存 `{id,qq,at,len,replies}` / 被回复数只在环内统计 / 环超 1500 丢最旧 / `keepRing=false` 不维护环 / 分钟峰值只留最高的一分钟 |
| `report-aggregate.test.mjs` | 汇总与周界：ISO 周（周一零点整换周、跨年按本周周四定年份）、`weekStart` 是 +08:00 周一零点、`weekRange` 与 `weekId` 互为反函数、活跃榜排序稳定、`late` 取 00:00–05:59、`candidates` 按被回复数降序、`rollWeek` 跨周收尾且**落后多周只收尾一次不补算** |
| `report-highlight.test.mjs` | 高能片段：按被回复数降序取前 3、`cleanText` 去 CQ 码、`truncate` 按码点截断加省略号、取不到写「（原文已取不到）」不重试、带图片/语音的候选整条跳过、`showContent=false` 时连取都不取、没有 `fetchText` 时不展示内容 |
| `report-store.test.mjs` | 数据：原子写不留 `.tmp`、坏文件改名重建、`normalize` 补 24 格 `hours`、`writeMany` 只写变了的群（没变的群 mtime 不动）、`listGroups` 只认纯数字、崩溃恢复（上周数据被 `rollWeek` 收进 `last`）、落后三周不补算 |
不跑 puppeteer：套件只验数据形状与模板能否编译，真实排版属于真机验收。

## 环境隔离

`test/env.mjs` **必须是每个套件的第一条 import**。

原因：`components/config.js` 在模块求值时就 `loadConfig()` 并导出 `config` 快照，而 ESM 的静态 import 先于文件顶层代码执行 —— 先 import 再设环境变量来不及。把「设环境变量 + 重载配置」收进一个模块，用 import 顺序保证时序。

它做的事：

- `TOGETHER_TEST_PATHS=1` 打开环境变量闸门（`testPathsAllowed()` 只认 `1/true/yes/on`）
- `TOGETHER_CONFIG` 指向 `test/.test-tmp/env-*/config.yaml`（从 `config/config.yaml.example` 复制）
- `TOGETHER_DATA_DIR` 指向同一个临时目录下的 `data/`
- 设完做一次**自检**：路径没落进临时目录就直接抛，避免套件写脏仓库

临时产物全部在 `test/.test-tmp/`（已 gitignore），跑完不删，出问题好翻现场。

## 独立 checkout（不在 `<bot根>/plugins/` 下）怎么跑

框架已有的 `yaml` / `art-template` 是插件运行的硬依赖，但**本仓库不把它们写进 `package.json`**——写进去会和 bot 根统一管理的 pnpm workspace 锁文件打架（同目录的 `abyss-queue` 也是这个口径）。

所以独立 checkout 跑套件前，先把框架那两份借过来。两种做法任选：

```bash
# 做法一：临时装一份（不写进 package.json）
npm install --no-save yaml art-template
```

```powershell
# 做法二（Windows 推荐）：直接把 bot 的包目录链接过来，不落任何声明
New-Item -ItemType Junction -Path node_modules\yaml -Target "<bot根>\node_modules\yaml"
New-Item -ItemType Junction -Path node_modules\art-template -Target "<bot根>\node_modules\art-template"
```

本机实际的 `<bot根>` 是 `D:\Program Files\Yunzai\Yunzai`。

装好之后 `node test/run.mjs` 就能跑。缺依赖时套件会在 import 阶段直接报 `ERR_MODULE_NOT_FOUND`，不会静默跳过。

## 加套件时的约定

- 文件名 `<主题>.test.mjs`，`run.mjs` 自动发现，不用登记
- 第一条 import 必须是 `./env.mjs`
- 用 `_helper.mjs` 的 `createChecker` / `must`，别自己写断言器
- 涉及框架全局（`plugin` / `logger` / `segment` / `Bot`）时先 `installFrameworkStubs()`，**必须在 import 插件代码之前**
- 异步用例要 `await check(...)`，否则断言结果会在 `finish()` 之后才到
- 只写 `test/.test-tmp/`，不碰 `data/` 与 `config/`

