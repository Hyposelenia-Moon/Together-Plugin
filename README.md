# Together-Plugin

云崽（Yunzai-Bot / TRSS-Yunzai）插件：**联机组队 · 生日与周年 · 群周报**。

当前版本 **0.1.0**：骨架、配置三层、渲染底座、帮助图、锅巴面板。
业务模块（联机 / 生日 / 周报）在 0.2.0 – 0.4.0 逐步开放，命令入口已经挂上，命中未实现的功能会回一句「还没开放」。

## 安装

把本目录放到 `<bot根>/plugins/Together-Plugin`，重启机器人即可。

框架已有的 `yaml` / `art-template` 是运行依赖，本插件**不额外装任何第三方包**。

## 命令（0.1.0 可用）

| 命令 | 权限 | 说明 |
| --- | --- | --- |
| `#组队帮助` | 所有人 | 帮助图（图挂了回文本） |
| `#生日帮助` | 所有人 | 生日与周年帮助图 |
| `#组队开关` | master | 开关本群的联机模块 |
| `#生日开关` | master | 开关本群的生日模块 |
| `#周报开关` | master | 开关本群的周报模块 |

`#组队` / `#上车` / `#下车` / `#组队结束` / `#组队解散` / `#生日` / `#建群日` / `#周报` 的正则已经就位，但业务在后续版本才实现，现在命中会回「还没开放」。

## 配置

- `defSet/config.yaml` —— 锅巴后台用的模板，**不要手改**（`${变量}` 占位符由面板替换）
- `config/config.yaml.example` —— 参考值，首次运行会复制成 `config/config.yaml`
- `config/config.yaml` —— 运行时实际读的那份，**不入库**

三层兜底：运行时配置读不出来 → 退回参考值 → 再退回代码里的 `DEFAULTS`，并且会把不合法的值逐条打进日志。

21 个配置项分三组（联机 9 / 生日 4 / 周报 8），在锅巴后台「Together-Plugin」面板里改，保存后立即生效（`reloadConfig()` 原地改写，不用重启）。

## 数据

```
data/state.json              群级模块开关（只记显式切换过的群）
data/coop/<群号>.json        联机（0.2.0）
data/birthday/<群号>.json    生日与周年（0.3.0）
data/report/<群号>.json      群周报（0.4.0）
```

写入统一走 `components/json-file.js`：群级锁串行、`*.tmp` → fsync → rename 原子替换、坏文件改名 `*.broken-<时间戳>` 后重建。

## 目录结构

```
index.js                入口：生成配置 → 建数据目录 → 加载 apps/
apps/                   命令入口（coop / birthday / report / help / admin）
components/             配置、常量、渲染、字体、版本、日志、JSON 读写、群级开关
defSet/config.yaml      锅巴配置模板
guoba.support.js        锅巴接入入口 → guoba/
resources/help/         帮助图模板与文案（命令清单的唯一来源在 components/constants.js）
test/                   回归套件，见 test/README.md
```

## 测试

```bash
node test/run.mjs
```

独立 checkout（不在 bot 的 `plugins/` 下）需要先把框架的 `yaml` / `art-template` 借过来，做法见 [test/README.md](test/README.md)。

## 许可

与云崽生态一致，仅供学习交流。
