# HANDOFF · 部署方 UI 配置（`ui` 段）

> 分支 `feat/ui-copy`（`275dea7` 文案覆盖、`95be9d1` 统计条隐藏）。`npm test` 期望 41 绿。
> 这份改动只做"部署方能改文字、能收起统计条"，不做运行时管理界面。

## 配置面

`deployment.json` 的第三个顶层键（`service` / `features` 之外），或环境变量
`STILL_IN_BUSINESS_UI`（env 永远覆盖文件）：

```json
{"ui": {"copy": {"title.tag": "课堂版", "cash": "现金余额"}, "hide": ["cash"]}}
```

完整键表见 `README.md` §5「文案覆盖」与「隐藏统计条单元」。

## 三个设计约束（改动前先读）

1. **`ui` 段不能并进 `features`**：`front-config` 遇未知键会整份 fail-open 到全量，
   把 copy 塞进去会让开关跟着一起丢。两个模块并行、各管一段、失败方向相反。
2. **一条引导资产**：`index.js` 的 `featuresAsset()` 拼 `__FW_CONFIG__` → `__FW_UI__` → 引导脚本；
   MCP 内联包（`lib/ui-bundle.mjs`）走同一处。不要新增第二个配置文件。
3. **`fw-features.js` 必须仍是第一个脚本**：`ui-bundle.mjs` 有硬断言，测试也会红。

## 加东西改哪里

- 新文案键：`lib/ui-config.mjs` 的 `COPY_KEYS` **和**页面上的 `data-fw-label` 钩子。
  `test/ui-config.test.js` 会断言两边一一对应——这是故意的护栏。
- 新隐藏单元：`HIDE_KEYS`，且必须是 `browser/fw.html` 里真实存在的 `data-v` 取值。
  同时确认 `fw-hud-menus.js` 里对该节点的访问有空值守卫（否则隐藏就把刷新链路打断）。
- 想加 dock 菜单显隐：**别加在这里**。dock 由 `disabledModules` 负责，已有 `data-feat` 门控。

## 已知坑

- `.tlogo` 的两行品牌字：第二行是 `<span>`，CSS `.tlogo span{color:#ffd27e}` 会让新加的
  第一行 `<span class="l1">` 也变金色，必须保留 `.tlogo .l1{color:#fff}`。
- 侧栏插件名不在这条链路：DSH 的 `panellist` label 是只读投影，改它要走 `sidebar.brand.name`
  槽或接受重载，不要经 `panel/config`（那只是面板路由器）。
- MCP 内联包在构建期把配置烘死，改了 `ui` 要重新打包才生效；`/fw` 分发则随请求生成。

## 与服务端（bizsim-app）的契约

键名与失败语义两边同名同义，但**实现各写一份**（本仓前端为 AGPL 衍生，严禁向闭源仓共享代码）：

| 项 | 本仓 | bizsim-app |
| :-- | :-- | :-- |
| 注入 | `window.__FW_UI__` | `operatingModel.ui` |
| 存储 | `deployment.json` / env | `sim_ui_config` 表 |
| 写入 | 改文件后重装 | `scripts/set-ui-config.mjs` / 将来的 `/ops` 表单 |

新增键必须两边同时加，否则同一条配置在两种形态下表现不一致。

## 待办

- [ ] 真实浏览器首开目检：两行品牌字、副标题、`.tver` 版本行、隐藏统计条后的布局
- [ ] 若后续要隐藏菜单项：先给 `fw-hud-menus.js` 的对应选择器补守卫，再开白名单
- [ ] 菜单/HUD 的"注册表化"仍是长期项（当前是 markup 属性 + 内联赋值）
