# dsh-plugin-founders-way

[![CI](https://github.com/winston003/dsh-plugin-founders-way/actions/workflows/ci.yml/badge.svg)](https://github.com/winston003/dsh-plugin-founders-way/actions/workflows/ci.yml)

Founder's Way 的 DSH 面板托管壳：把服务端权威的经营模拟游戏前端装进 DSH 控制台，插件只做「已认证的代理 + 幕僚桥」。

**EN**: Managed DSH panel shell for Founder's Way, a server-authoritative business simulation game. The plugin embeds the game front end and proxies player actions, state and adviser artifacts — it never owns the economy.

| | |
| :--- | :--- |
| 版本 | 0.1.0 |
| 许可 | MIT |
| 运行时依赖 | 无。只使用宿主注入的 `webServer` / `connection` |
| Node | `>=24`（幕僚桥使用 `node:sqlite`） |
| 已测 DSH | `0.2.1-rc.5`（幕僚任务对引擎版本有硬校验） |

---

## 1. 它是什么

Founder's Way（FW）的经营裁决全在服务端：现金、租约、订单、
审批与验收都是服务端事实，浏览器只是投影。因此本插件**不自绘经营界面**，而是：

- 在 DSH 侧栏注册「商业模拟」面板，`main` 区用一个受限 iframe 加载
  FW 前端的 `/fw?server=1`；
- 在服务端注册 `/api/bizsim/*` 路由，把玩家的动作、观测、状态与幕僚产物
  用**实例凭据**（`Bearer BIZSIM_INSTANCE_TOKEN`）代理到 FW 实例 API。

```
DSH 控制台
 ├─ 侧栏「商业模拟」 ─ main 区 iframe ─────► FW 服务端  /fw?server=1     ← BIZSIM_PANEL_ORIGIN
 └─ 插件路由 /api/bizsim/* ─ Bearer 实例凭据 ─► FW 实例 API  /api/sim/*   ← BIZSIM_SERVICE_URL
       ├─ /action /observations /state            （动作·观测·状态，requestId 幂等）
       ├─ /panel/config /rental/config /customer/config
       └─ /adviser/jobs /adviser/profile /adviser/jobs/:id/file /adviser/jobs/:id/stage
```

## 2. 装进来的是什么

| 文件 | 内容 |
| :--- | :--- |
| `index.js` | 服务端路由：端点白名单分发、实例凭据代理、面板/租约确认配置下发、幕僚桥装配 |
| `client.js` | 浏览器托管壳（约 50 行）：侧栏入口 + main 区 iframe，面板地址取自 `/panel/config`，不自行拼接 |
| `adviser.js` | 幕僚桥：任务队列（落盘 + 幂等收据）、人设读写、交付物 SHA-256 冻结与下载 |
| `native-runner.js` | 幕僚任务的原生执行器：spawn 宿主 `dsh headless`，配额失败与执行失败分类、超时/中断不自动重跑 |
| `cordis.patch.yml` | cordis 插入配置（`dsh plugin add` 依据） |

## 3. 前置条件

插件需要连上一个**可访问的 FW 服务端**才能工作（FW 服务端是独立项目，
获取方式见本插件发布页）。全部未配置时是诚实的 fail-closed：
面板返回 503 `BIZSIM_UNCONFIGURED`，不会悄悄指向别处。

## 4. 安装

```sh
dsh plugin add https://github.com/winston003/dsh-plugin-founders-way
```

或手动安装本地目录，并在宿主配置里加一段 `cordis.patch.yml`：

```yaml
- insert:
    - id: founders-way
      name: dsh-plugin-founders-way
```

**装完需要重启宿主**——插件在 `apply()` 阶段注册路由与面板，不是热加载。

## 5. 配置（环境变量）

| 变量 | 必填 | 说明 |
| :--- | :--- | :--- |
| `BIZSIM_SERVICE_URL` | 是 | FW 实例 API 的 origin（`/api/sim/*` 的根）。必须是纯 origin（http/https，无路径） |
| `BIZSIM_INSTANCE_TOKEN` | 是 | 该实例的 Bearer 凭据（32–256 位 `A-Za-z0-9_-`） |
| `BIZSIM_PANEL_ORIGIN` | 建议 | 浏览器可达的面板 origin（iframe 加载 `<origin>/fw?server=1`）。容器内 `BIZSIM_SERVICE_URL` 常是内网地址，浏览器打不开时必须显式配置；非法值（带路径/非 http 协议）fail-closed 503 |
| `BIZSIM_RENTAL_CONFIRM_URL` | 否 | 租约确认服务的 `/bizsim/rental` 地址；仅在接受 https 或本机回环、且主机名与实例不同、无凭据无查询串时下发给面板 |
| `BIZSIM_ADVISER_DATA_DIR` | 否 | 幕僚工作区目录；缺省用 `$DSH_HOME/bizsim/rental-adviser`。两者都没有时幕僚面板关闭并打日志说明 |
| `BIZSIM_ADVISER_API_URL` | 否 | 幕僚任务的自定义运行端（缺省 spawn 宿主 `dsh`） |
| `DSH_ADVISER_BIN` / `DSH_ADVISER_MODEL` | 否 | 幕僚原生执行的二进制与模型（缺省 `dsh` / 引擎钉住版本） |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` | 幕僚需要 | 幕僚任务的模型路由 |

## 6. 安全模型

- **复用宿主准入门**：每个请求先过宿主的 `connection.requestRejection`；
  不从浏览器接收任何身份、凭据或 Cookie。
- **实例凭据只在服务端拼接**：浏览器伪造的 `Authorization`、
  `oai-authenticated-*`、`X-Bizsim-Market` 一律不透传（有测试断言）。
- **变更动作从严**：仅 POST + JSON（`415` 否决其它类型）、同源 `Origin`
  校验（`403`）、body 上限 16 KB（`413`）、上游超时 10 秒。
- **上游响应白名单**：非 `application/json` 一律 502，不转发未知内容。
- **租约确认地址不乱发**：`BIZSIM_RENTAL_CONFIRM_URL` 只有在
  https（或本机回环 http）、主机名与实例不同、且无凭据/查询串时才下发。
- **不托管静态资产**：FW 前端（含 3D 资源）全部由 FW 服务端交付；
  插件的历史资产地址一律 404（有测试断言）。

## 7. 已验证 / 未验证

跑 `npm test`，5 项全过（本地 Node 24）。

| 已验证 | 方法 |
| :--- | :--- |
| 只代理白名单端点；已退役地址（广场/信箱/教师/静态资产）404 且上游零调用 | 假上游收包断言 |
| 浏览器伪造身份头不透传；上游只收到实例 `Bearer`；Cookie 不转发 | 逐头断言 |
| `BIZSIM_PANEL_ORIGIN` 与内网 `BIZSIM_SERVICE_URL` 解耦；非法值 fail-closed 503 | 挂载矩阵断言 |
| manifest 一致性：`dsh.bundle`、cordis insert id、客户端模块 id、`files` 清单、`engines.dsh` 与代码钉住版本 | manifest 守卫测试 |
| 同代插件已在本地 DSH 实例 + FW 服务端拓扑真机跑通（面板加载、动作代理、幕僚桥） | 本仓代码源自该内部版本的稳定线 |

**未验证（装完请当成自检清单）**：本仓首版在活实例上的完整链路
（安装 → 侧栏面板 → iframe 加载 → 一次动作 → 幕僚产物下载）；Windows 宿主。

### 安装后自检

1. 重启宿主后侧栏出现「商业模拟」；
2. 配好三个必填/建议变量后打开面板，iframe 加载 `/fw?server=1`；
3. 面板里做一次无害动作（如改公司名），FW 服务端账本出现对应分录；
4. 从 cordis 配置移除本插件后重启，「商业模拟」不再出现。

## 8. 许可

MIT，见 [LICENSE](./LICENSE)。

Founder's Way（FW 服务端与游戏前端）是独立项目，其许可与商标
不属于本插件仓库。
