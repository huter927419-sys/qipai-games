# 棋牌乐 · 网页棋牌游戏平台

已上线 **斗地主**、**跑得快**，均支持**单机 AI 陪打**与**真人联机对战**。「注册制 + 适配器」多游戏架构，新增麻将 / 掼蛋等只需写引擎 + 两处注册 + 一个适配器（见 [docs/ADDING_A_GAME.md](docs/ADDING_A_GAME.md)）。

技术栈：**Vue 3 + Vite + Vue Router + Pinia** 前端，**Node.js + ws** 联机后端，规则引擎前后端共享。

---

## 快速开始

```bash
npm install            # 安装依赖（首次）
npm start              # 同时启动前端(5173) + 联机后端(8787)
```

打开浏览器访问 **http://localhost:5173**

- 单独启动前端：`npm run dev`
- 单独启动后端：`npm run server`
- 生产构建：`npm run build`（产物在 `dist/`）

### 生产/单端口运行（页面 + WebSocket 同端口）

构建后用 Node 一个端口托管全部（无需 Vite 代理）：
```bash
npm run serve              # = vite build && node server/index.js，默认端口 8787
PORT=8080 npm run serve    # 指定端口
```
浏览器访问 `http://localhost:8080` 即可（单机模式连服务端都不需要；联机自动连同端口 `/ws`）。

### 在 VNC 桌面里查看（本机带桌面的场景）

```bash
bash run-vnc.sh            # 构建 + 单端口起服务(默认8080) + 在 VNC 桌面(:1)自动开浏览器
```
保持该终端开启即服务运行中。然后用你的 **noVNC（6080）** 连上桌面，就能看到自动打开的游戏页面。
> 注：`6080` 是 noVNC（网页版 VNC）自身的端口，别让游戏占用它；游戏跑在 `8080`，通过桌面里的浏览器访问 `localhost:8080` 即可。

---

## 玩法

### 单机练习
大厅 → 斗地主 → **单机练习**。你与「小智」「阿宝」两位 AI 对战：叫分抢地主 → **加倍/明牌** → 出牌 → 结算。
- **叫地主**：轮流叫 1/2/3 分，最高者当地主，叫的分数即底分。
- **加倍阶段**：地主可选 **明牌(×4 亮牌)** / 加倍(×2) / 不加倍；农民可选 加倍/不加倍，倍数累乘。
- **自动倍数**：炸弹 ×2、王炸 ×2、春天/反春 ×2。
- 支持**提示**（自动选出一手可出的牌）、出牌/发牌/炸弹/胜负**动画与音效**（右上角可静音）。

### 联机对战
大厅 → 斗地主 → **联机对战**。设置昵称 → 创建/加入房间 → 开始（**空位自动由 AI 补齐**，1 人即可开打，也可等 2~3 个真人）。掉线由 AI 托管。
- 真人联机需后端在线（`npm start` 已包含）。
- 分享房间号给好友，在大厅「加入」即可同桌。

---

## 目录结构

```
qipai-games/
├── shared/doudizhu/        # 规则引擎（前后端共享，纯 ESM）
│   ├── cards.js            # 牌组、发牌、排序
│   ├── rules.js            # 牌型识别 + 大小比较
│   ├── moves.js            # 合法出牌枚举（AI/提示用）
│   ├── ai.js               # 启发式 AI（叫分 + 出牌）
│   └── game.js             # 对局状态机（叫分→出牌→结算）
├── src/                    # Vue 前端
│   ├── core/gameRegistry.js   # ★ 多游戏注册框架
│   ├── games/
│   │   ├── index.js           # 注册入口（新增游戏在此 import）
│   │   └── doudizhu/
│   │       ├── index.js       # 斗地主游戏定义
│   │       ├── useSinglePlayer.js  # 单机控制器（驱动 AI 节奏）
│   │       ├── useOnline.js        # 联机客户端（WebSocket）
│   │       ├── views/         # SinglePlayer.vue / OnlineRoom.vue
│   │       └── components/    # 扑克牌 / 玩家座位 / 出牌区
│   ├── views/              # Lobby 大厅 / GameHost 游戏宿主
│   ├── router/ styles/
│   └── main.js
├── server/                 # 联机后端
│   ├── index.js            # WebSocket 大厅 + 房间路由
│   └── Room.js             # 房间：权威对局 + AI 驱动 + 广播
└── tests/                  # 引擎单测 / AI 对战仿真 / 联机端到端
```

## 如何新增一款游戏

「注册制 + 适配器」架构，新增游戏**无需改动核心**（大厅/路由/房间/联机/AI线程池/协调层），只需三处同名目录 `<id>` 各注册一行：

| 部分 | 位置 | 注册 |
|---|---|---|
| ① 共享引擎 | `shared/<id>/` | —（被适配器调用） |
| ② 前端模块 | `src/games/<id>/` | `registerGame({...})` + 在 `src/games/index.js` import |
| ③ 服务端适配器 | `server/games/<id>.js` | `registerServerGame({...})` + 在 `server/games/index.js` import |

大厅自动出现卡片，路由 `/game/<id>/single|online` 自动可用；房间/联机/AI/记分/Redis协调全部自动适配。

**完整步骤与适配器接口见 [docs/ADDING_A_GAME.md](docs/ADDING_A_GAME.md)。**

## 测试

```bash
node tests/test-engine.mjs    # 规则引擎单测（25 项）
node tests/sim.mjs            # 200 局 AI 自动对战（叫分→加倍→出牌→结算）
node tests/online-test.mjs   # 同进程：2 真人 + AI 完整联机对局（含明牌/加倍）

# 浏览器端真人模拟对打（需先 npm run dev，再另开一个终端）：
node tests/ui-play.mjs        # Puppeteer 操控真实 UI：叫分/加倍/出牌/不出 → 结算
```

> `tests/ui-play.mjs` 用 puppeteer-core 复用系统 Chrome（`/usr/bin/google-chrome`），
> 全程点击真实 DOM 完成一局，并在叫分/加倍/中局/结算各截图到 `/tmp/ui-*.png`。

## 协议（联机，JSON over WebSocket `/ws`）

客户端→服务端：`hello` `listRooms` `createRoom` `joinRoom` `leaveRoom` `start` `bid` `play` `pass`
服务端→客户端：`welcome` `rooms` `joined` `room` `state`(各自视图) `error`

## AI 策略

出牌 AI 为 **蒙特卡洛 + 记牌 + 手牌拆解 + 启发式 rollout**（[shared/doudizhu/ai.js](shared/doudizhu/ai.js)）：
- **记牌**：由「全副牌 − 自己手牌 − 已出牌」推断对手未知牌池（仅用公开信息，**不读取对手真实手牌**，公平）。
- **蒙特卡洛**：决策时把未知牌随机发给两位对手若干次，用启发式策略快速推演到底，选**胜率最高**的一手；残局自动加大样本，逼近精确解。
- **手牌拆解**（[decompose.js](shared/doudizhu/decompose.js)）：把手牌贪心拆成最少手数，用于领牌建议与评估。
- **精确残局求解**（[endgame.js](shared/doudizhu/endgame.js)）：地主**持出牌权**且双方剩牌少时，用 minimax 对「两农民共享全部未知牌、协同最优」的最坏情形精确「算杀」——证出必胜线就直接走，**收官永不漏杀**（这是地主能力的可靠下界）。
- **启发式**：作为 rollout 的快速策略与回退（会留炸弹、保大牌、农民配合）。

实测（`node tests/sim.mjs`，MC vs 启发式对抗）：MC 一方在两种对位均**碾压**启发式——地主用 MC 胜率 ~70%、农民用 MC 胜率 ~80%。单步决策约 200ms，远低于出牌间隔。

调参：`MC.rolloutsMid/rolloutsEnd`（中局/残局模拟次数）、`MC.enabled=false` 可退回纯启发式。

## 用户身份与记分

- **持久身份**：前端首次进入生成稳定 `playerId`（localStorage `ddz_pid`），随 `hello` 上报；**断线/重开浏览器仍是同一用户**，积分不丢。
- **单局记分**：零和——地主 ±2×底分×倍数，农民 ∓1×；炸弹/王炸/春天倍数累乘（[game.js](shared/doudizhu/game.js) `settle`）。
- **累计积分**：
  - 联机：服务端按 `playerId` 累加 `score/games/wins`，持久化到 **SQLite**（`server/data/qipai.db`，事务原子累加 + 对局流水表 `games` 可审计；[profiles.js](server/profiles.js)，旧 `profiles.json` 会自动迁移）。结算后推送个人档案与排行榜。
  - 单机：本地累计到 localStorage `ddz_single_score`，顶栏与结算页展示。
- **准确性已验证**（`node tests/score-audit.mjs`，15/15）：每局零和、服务端累计 == 各局之和、断线重连按 `playerId` 恢复积分、新身份从 0 开始。

> 注：`playerId` 是匿名设备级身份（够稳定、零摩擦），尚非账号登录。如需跨设备/防顶号，可加邮箱或第三方登录换发 token。

## 多牌局与单牌局约束

平台支持**多个牌局并存**，不同用户可同时在不同房间；但**同一用户同一时刻只能在一个牌局中**：
- **座位绑定 playerId**（非临时连接）：[Room.js](server/Room.js) 座位记录 `playerId`，连接只是当前通道。
- **单会话顶号**：同一 `playerId` 开第二个标签页/第二处登录时，旧连接收到 `kicked` 并断开，新连接**接管**（前端不再自动重连，避免来回抢）。
- **单牌局**：已在某房间时，加入/创建另一房间被拒（`你已在另一个牌局中`）。
- **断线托管 + 重连恢复**：对局中断线，座位保留并由 AI 托管；同 `playerId` 重连**自动回到原牌局**继续（全员掉线则宽限 90s 后清理房间）。

已验证（`node tests/session-audit.mjs`，9/9）：单牌局拒绝、不同用户并存、顶号接管、断线重连恢复对局。

## 性能与容量

- **瓶颈**：Node 单线程，AI（蒙特卡洛/残局）是同步 CPU，会阻塞事件循环。
- **解决**：AI 出牌决策派发到 **Worker 线程池**（[aiService.js](server/aiService.js) + [aiWorker.js](server/aiWorker.js)），用满多核且**永不阻塞主线程**；叫分/加倍是轻量计算仍在主线程。
- **单步封顶**：MC 120ms 墙钟 + 轮转采样，残局求解 60ms/6 万节点——单次 AI 最坏耗时被硬限制。
- **实测**（`node tests/load-test.mjs`，8 核 / 7 工作线程）：并发 **48** 桌同时算 AI，主线程事件循环卡顿 **p95≈1ms**（单线程同口径为 3000ms+）。

容量量级（单进程、本机 8 核）：
- 连接 / 在线不打 / 真人对真人房：**数千**（受内存/FD 限制，AI 不耗 CPU）。
- 并发"AI 在思考"的牌局：**~50–70 桌**（受工作线程数限制；超出后 AI 出牌变慢，但人类操作仍不卡）。
- 再大规模：多进程/多机水平扩展（见下）。
- 调参：`AI_WORKERS=N` 设线程数（`0`=主线程同步，用于测试/低配）。

## 水平扩展（Redis 多节点）

跨节点协调经 [coordinator.js](server/coordinator.js) 抽象，**双后端**：
- **内存后端**（默认，不设 `REDIS_URL`）：单进程，行为同原版，零依赖。
- **Redis 后端**（设 `REDIS_URL`）：多个服务进程/多台机器共享一个 Redis，承载——
  - **全局大厅**：房间注册表（Redis HASH），各节点的房间统一可见；
  - **单会话顶号**：会话表 + Pub/Sub，跨节点踢掉旧连接；
  - **单牌局约束**：`playerId→roomId` 全局校验；
  - **全局排行榜/战绩**：Redis ZSET + HASH 聚合所有节点。

每个房间的**权威对局仍在其所属节点内存**（+ 该节点的 AI 线程池）；启动多节点：
```bash
REDIS_URL=redis://localhost:6379 NODE_ID=nodeA PORT=8810 npm run server
REDIS_URL=redis://localhost:6379 NODE_ID=nodeB PORT=8811 npm run server
```
- **网关路由（透明跨节点游玩）**：玩家保持连在入口节点，加入/游玩**其它节点**的房间时，动作经 Redis 总线（`qp:node:<id>` 频道）转发到房间宿主节点，状态再投递回来——玩家无感，单入口即可，无需每个节点公网可达。

已验证：
- `node tests/redis-cluster-test.mjs`（4/4）：全局大厅、跨节点顶号、跨节点单牌局。
- `node tests/gateway-test.mjs`（6/6）：A 节点玩家加入并打完 **B 节点房间**的整局，状态经网关投递、双方胜负一致零和。

容量 ≈ `节点数 × 每节点~50–70 并发AI桌`，线性扩展。前端无需改动（始终只连一个入口地址）。

## 已知与可增强
- 联机为内存态房间（重启清空），可接入持久化与断线重连令牌。
- AI 可进一步升级：精确残局求解器、对手建模、或 DouZero 式神经网络。
