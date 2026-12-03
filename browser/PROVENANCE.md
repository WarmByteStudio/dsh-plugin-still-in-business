# browser/ 来源与改动说明（PROVENANCE）

本目录是 **Founder's Way 玩家前端**的随包分发副本，供单机模式在 DSH 内直接运行
（本地引擎 + 浏览器存档，无需服务端）。

## 来源

- 上游：Founder's Way（FW）`web/` 玩家前端，快照取自上游主线提交
  `6161d50`（2026-12-03）。
- `fw-three.min.js`：[three.js](https://github.com/mrdoob/three.js)，MIT License。

## 与上游的差异（除此之外逐字节一致）

- `fw.html`：资产引用由根绝对路径（`/fw-*.js`、`/fw-shell.css`）改为相对路径，
  使本前端可挂载在插件的 `/fw` 路由前缀下；新增第一个脚本引用 `fw-features.js`。
- `fw-features.js`（**本插件新增**）：部署特性开关的引导脚本；插件在分发时于该文件
  前拼接 `window.__FW_CONFIG__` 配置行（由 `FOUNDERS_WAY_CONFIG` /
  `FOUNDERS_WAY_CONFIG_FILE` 生成）。不配置即全量开放。
- 消费点：`fw-operating-model.js`（`canOpen`/`syncSurfaces` 模块显隐）、
  `fw-content-mentor.js`（标题页入口按钮）、`fw-sim-world.js`（目标面板）按
  `FW_FEATURES` 开关收起对应入口；开关关闭时仅隐藏入口，不改经济逻辑。
- 注释级清洗（**不改变任何运行行为**）：移除上游快照里的内部过程注释
  （内部改造分级标记、内部项目名、内部代号与后续集成计划）；`fw-operating-model.js`
  的页面标题后缀统一为 `Founder's Way`。游戏文案（含 i18n 词典）未改动。
- 未包含上游的 `ops.*`（运营/教师观测台）——那属于服务端部署，不属于玩家前端。

## 许可

- 本目录代码按 **GNU AGPL-3.0** 发布（见 [LICENSE](./LICENSE)）；
  `fw-three.min.js` 上游为 MIT。
- 插件桥接代码（仓库根的 `index.js` / `client.js` / `adviser.js` /
  `native-runner.js`）与本文件按 **MIT** 发布，见仓库根 [LICENSE](../LICENSE)。
- 上游的完整第三方声明见 FW 服务端仓库的 `THIRD-PARTY-NOTICES.md`。

## 升级流程

上游前端更新后：复制对应 `web/fw-*` 文件与本说明的快照提交号、重跑
`fw.html` 的相对路径改写、核对 `frontFiles` 白名单与 `test/manifest.test.js`
的资产完整性守卫，一次性提交。
