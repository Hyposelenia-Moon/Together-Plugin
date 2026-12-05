# 0.2.1

出图 UI 底座改造：模板不再手抄 miao 的样式，改为直接引用 miao 的 `common.css` 并沿用它的 layout 结构（`.head-box` / `.cont` / `.cont-title` / `.copyright`）。

- 新增 `resources/common/base.css` 作为**兜底**样式：只在 miao 不在场时被 link，保住版心与可读性，不追求与 miao 一致
- 删除 `resources/common/style.css`（手抄 miao 九条变量的那一份，§11.6.1 的根因）
- `components/render.js`：`commonData()` 增加 `cssHref`（miao 在 → miao 的 `common.css`；不在 → `base.css`）、`elem` / `elemBg`（固定 `hydro`）、`fontFamily` / `fontDisplay`；新增 `scaleAttr()` 与 `templateData()`
- `sys.scale` 由数字改为 miao 的 `style=transform:scale(x)` 字符串——传数字会展开成非法属性、缩放**静默失效**
- 新增 `TPL_SCALE`（帮助 1.2、联机 1.4）与 `LIMITS.renderScale = 2`，对齐 miao 的 `renderScale = 200` 基准
- 列表图 `resources/coop/board.html` 重做：整页 `bg-hydro.webp` 底、`.head-box` NZBZ 大标题、每队一张 `.cont`、成员行走 `.cont-table` 斑马行、48px 圆头像（`member.getAvatarUrl()`，1h 缓存 / 500 条上限 / 失败回落首字）、底部「最近结束」与 `.copyright` 页脚
- 帮助图 `resources/help/help.html` 重做：830px 版心、三列命令表（`.help-title` 金色 16px / `.help-desc` 13px / `.help-who` 灰字），命令之间**不画分割线**
- `resources/help/help-cfg.js`：`helpData()` 预切 `rows`（每行三列，末行补空单元格），模板只做两层 `{{each}}`
- `components/bindings.js`：新增 `avatarUrlOf()`，`bindingOf()` 一并返回 `avatar`；头像 URL 只交给浏览器加载，不下载转 base64
- `components/constants.js`：`botRoot()` 增加 `TOGETHER_BOT_ROOT` 与 `test/.bot-root` 两级兜底，供独立 checkout 找到 miao 资源
- 新增回归一套 `test/ui-baseline.test.mjs`：从 miao 的 `common.css` 读出版心 600px、`.head-box .title` 36px、`.cont` 圆角与 `card-bg.png`、金色 `#d3bc8e`、`.copyright` 14px、三族字体、hydro 底图等关键值，与本插件模板比对——miao 哪天改版这里先红
- `test/render-template.test.mjs` 按新口径重写视觉断言：查 `elem-` 类名、`{{sys.scale}}` 属性位、`cssHref` 指向、miao 类名使用情况、`scaleAttr()` 形状

已知限制：

- 生日（0.3.0）与周报（0.4.0）仍是「还没开放」
- `ui-baseline` 依赖本机 miao-plugin；miao 不在场时整套跳过（不算失败，也不算通过）
# 0.2.0

联机模块开放：开队 / 预约 / 上下车 / 收车 / 解散 / 到期 / 提醒 / 战绩，全部可用。

- 新增 `modules/coop/` 六个文件：`state.js` 状态机（纯函数）、`store.js` 群级读写、`stats.js` 收队统计与 recent、`view.js` 列表图数据、`text.js` 回执文案、`constants.js` 固定文案
- 新增 `modules/coop/index.js` 业务编排：命令入口统一走 `mutateCoop` 拿群级锁，`sweep()` 供定时任务调用
- 新增列表图 `resources/coop/board.html`：600px 版心、每队一张卡、满员与预约标记、成员三段信息、空群引导
- `apps/coop.js` 接上真实业务，并挂每分钟的 `sweep` 定时任务（到期收队 + 到点提醒 + 到点开始通知）
- 预约：`#组队 周本 明天 20:30` / `12-25 20:30` / `20:30` 三种写法，解析不了不猜；预约队的有效期从开始时间算
- 重启自愈：开始时间已过但不超过 30 分钟的补发一次到点提醒，更早的只置标记
- `components/json-file.js` 重写群级锁：超时**不**释放锁、任务异常单独归 `task-failed`，修掉锁链永久卡死的问题
- `#组队结束` / `#组队解散` / `#组队` / `#上车` / `#下车` 从「还没开放」转为正式实现
- 新增回归三套：`coop-time`（时间解析）、`coop-state`（状态机）、`coop-stats`（统计与 recent）、`coop-store`（原子写与群级锁）

已知限制：

- 生日（0.3.0）与周报（0.4.0）仍是「还没开放」
- 列表图只验到模板渲染，真实排版属于真机验收

# 0.1.0

首个版本：只交付骨架与底座，三个业务模块留了入口但未实现。

- 新增 `index.js` 薄加载器：生成配置 → 建数据目录 → 动态加载 `apps/` 下的插件类
- 新增 `apps/` 五个入口：`coop` / `birthday` / `report` / `help` / `admin`
- 新增 `components/` 九件底座：常量与命令表、三层配置、渲染、字体、版本、日志、JSON 原子读写、群级开关
- 新增 `defSet/config.yaml` + `config/config.yaml.example`：21 项配置（联机 9 / 生日 4 / 周报 8）
- 新增锅巴面板：三个分组、21 个字段、保存前逐键校验、失败时一个字节都不写
- 新增帮助图 `resources/help/help.html` + `resources/common/style.css`（照 miao 视觉基线）
- 新增 `test/` 四套回归：配置三层、锅巴面板、渲染模板、导入冒烟

已知限制：

- 联机 / 生日 / 周报的命令入口已挂上，命中时回「还没开放」
- 只做了帮助图一个模板，其余模板随各自模块补齐
