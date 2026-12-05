# Together-Plugin

云崽插件：联机组队、生日与周年、群周报。设计文档在 `docs/设计文档.md`，**改行为前先读它**。

## 硬约束

- **不新增第三方依赖**：只用框架已有的 `yaml` / `art-template` / `puppeteer` / `segment` / `logger` / `Bot`
- **不写插件目录之外**：数据落 `data/`，配置落 `config/`，临时产物落 `test/.test-tmp/`
- **不执行 git 操作**：`add` / `commit` / `push` 一律由用户自己做
- **不加没要求的功能**：只做设计文档里写了的东西，不擅自发散

## 分层

| 目录 | 职责 | 禁止 |
| --- | --- | --- |
| `apps/` | 解析消息、调 modules、调渲染、`e.reply` | 直接读写数据文件 |
| `modules/<功能>/` | 业务规则、读写自己的 JSON、生成渲染数据 | 互相 import、直接发消息 |
| `components/` | 纯函数与共享服务（配置、渲染、字体、JSON 读写…） | 持业务状态 |
| `resources/` | 模板与静态资源 | 写文件 |

三个业务模块（coop / birthday / report）互不 import，跨模块数据一律经 `apps/` 传。

## 命令与正则

- 正则的**唯一来源**是 `components/constants.js` 的 `COMMANDS`，`REG` 由它派生
- 帮助文案从同一份 `COMMANDS` 生成（`resources/help/help-cfg.js`），不手写第二份
- `ready: false` 的命令表示「入口已挂、业务未实现」，命中时回「还没开放」并 `return true`
- **未命中一律 `return false`**，把命令让给别的插件；命中后不要 `return false`（那等于没处理）
- `#组队结束` / `#组队解散` 必须排在 `#组队` 之前，否则会被 `^#组队(?:\s+(.+))?$` 吃掉

## 配置

三层：`defSet/config.yaml`（锅巴模板）→ `config/config.yaml.example`（参考值）→ `components/config.js` 的 `DEFAULTS`（代码兜底）。

- 加配置项的**唯一路径**：`DEFAULTS` 加一行 → `FIELD_RANGES` 加范围（数值项）→ `defSet/config.yaml` 加 `${变量}` → `config/config.yaml.example` 加值 → `guoba/<模块>.js` 加 schema
- `test/config.test.mjs` 会核对这四处是否一致，漏一处就红
- 锅巴字段用点分路径（`coop.enabled`），模板变量用下划线（`coop_enabled`）

## 渲染

- 走 `e.runtime.render(plugin, tpl, data, { retType: "base64" })`，**只有真拿到图才回图**
- 图挂了回同源文本，**不重试**（重试会让群里出现两张图）
- 出图成功 `return true`，回退文本 `return false`
- 模板里**不能写 `{{* 注释 *}}`**（art-template 4.x 没有注释语法）
- 模板里引用本插件资源用 `{{pluginRes}}`，引用 miao 用 `{{miaoPath}}`；**不要用 `resPath`**，框架的 `dealTpl()` 会把它覆盖成 `./resources/`

## 数据

写入统一走 `components/json-file.js`：群级锁串行（10s 超时）、`*.tmp` → fsync → rename、坏文件改名 `*.broken-<时间戳>` 后重建。

## 测试

```bash
node test/run.mjs
```

- 每个套件的第一条 import 必须是 `./env.mjs`
- 临时产物只写 `test/.test-tmp/`，跑套件不许在仓库里留下 `config/config.yaml` 或 `data/` 下的文件
- 新增回归前，先临时还原被修的代码确认它会转红，再恢复
- 细节见 `test/README.md`
