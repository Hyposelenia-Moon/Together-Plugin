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
