# 如何新增一款棋牌游戏

本平台采用「注册制 + 适配器」架构，新增一款游戏**无需改动**大厅、路由、房间、联机、AI 线程池、协调层等核心代码——只要按约定提供三部分：①共享引擎 ②前端模块 ③服务端适配器，并各自注册一行。

下面以新增「跑得快」`paodekuai` 为例。

## 目录与命名规范

游戏标识 `<id>`（小写，如 `doudizhu` / `paodekuai` / `mahjong`），三处目录同名：

```
shared/<id>/            # ① 共享引擎（前后端复用，纯 ESM，无框架依赖）
  ...                   #    牌型/规则/状态机/AI 等，文件自定
src/games/<id>/         # ② 前端模块
  index.js              #    registerGame({...}) 注册到大厅
  views/SinglePlayer.vue / OnlineRoom.vue
  components/ ...
server/games/<id>.js    # ③ 服务端适配器（把引擎/AI 接到通用房间框架）
```

## ① 共享引擎 `shared/<id>/`

实现你的游戏逻辑，至少要能被适配器调用到：

- `createGame(players, rng) -> state`：发牌、初始化，返回权威状态对象（含 `phase`、`currentSeat`、`players[].hand` 等）。
- 推进函数：把每个玩家动作作用到状态，返回 `{ ok, state?, reason? }`。
- `viewFor(state, seat) -> view`：**脱敏视图**——只暴露该座位自己的手牌（其余只给数量），这是**防作弊的关键**。对局结束（`phase==='finished'`）可公开所有手牌。
- AI 决策函数（叫分/出牌等）。

> 斗地主见 `shared/doudizhu/`（cards/rules/moves/game/ai/decompose/endgame）。

## ② 前端模块 `src/games/<id>/`

`src/games/<id>/index.js`：

```js
import { registerGame } from '@/core/gameRegistry.js';
registerGame({
  id: 'paodekuai',
  name: '跑得快',
  subtitle: '...', description: '...', icon: '🃏', accent: ['#...','#...'],
  players: '3 人', modes: ['single', 'online'], ready: true,
  singleView: () => import('./views/SinglePlayer.vue'),
  onlineView: () => import('./views/OnlineRoom.vue'),
});
```

然后在 `src/games/index.js` 加一行 `import './paodekuai/index.js';`。

大厅会自动出现卡片，路由 `/game/paodekuai/single`、`/game/paodekuai/online` 自动可用。
- 单机：参考 `useSinglePlayer.js`（本地跑引擎+AI）。
- 联机：`OnlineRoom.vue` 里 `useOnline('paodekuai')`，建房自动带 `gameId`，大厅只显示本游戏房间。

## ③ 服务端适配器 `server/games/<id>.js`

把引擎/AI 包成统一接口并注册：

```js
import * as engine from '../../shared/paodekuai/game.js';
import * as ai from '../../shared/paodekuai/ai.js';
import { registerServerGame } from './registry.js';

registerServerGame({
  id: 'paodekuai',
  name: '跑得快',
  numPlayers: 3,        // 座位数（麻将填 4）
  minHumans: 1,         // 开局最少真人，空位补 AI
  Phase: engine.Phase,  // 至少含 FINISHED

  createGame: engine.createGame,
  viewFor: engine.viewFor,

  // 统一动作入口：人类与 AI 都走这里；play 的 payload 约定为 cardIds
  applyAction(state, seat, action, payload) {
    switch (action) {
      case 'play': { /* 解析 payload(cardIds) -> 出牌 */ }
      case 'pass': return engine.applyPass(state, seat);
      default: return { ok: false, reason: '未知动作' };
    }
  },

  ai: {
    quick(state, seat) { /* 轻量决策(主线程)，无则返回 null 走重计算 */ return null; },
    context(state, seat) { return ai.buildContext(state, seat); }, // 发往 worker 的输入(仅公开信息)
    heavy(ctx) { const d = ai.decide(ctx); return { action: d.action, payload: d.payload }; }, // worker 内执行
    fallback(state, seat) { /* 兜底动作 */ return { action: 'pass' }; },
  },
});
```

在 `server/games/index.js` 加一行 `import './paodekuai.js';`。

**完成。** 房间、联机、AI 线程池（按 `gameId` 派发到对应 `ai.heavy`）、单会话/单牌局/断线重连、SQLite 记分、Redis 协调与网关路由，全部自动适用于新游戏。

## 前端通用动作协议（可选）

新游戏的联机动作可走通用入口，无需改服务端核心：

```js
send({ t: 'action', action: 'play', payload: [...cardIds] });
send({ t: 'action', action: 'pass' });
```

服务端会路由到 `room.handleAction -> 适配器.applyAction`。（斗地主沿用 `bid/double/play/pass` 旧消息，二者皆可。）

## 检查清单

- [ ] `shared/<id>/` 引擎可独立运行（建议加单测，参考 `tests/test-engine.mjs`）
- [ ] `viewFor` 不泄露他人手牌（参考 `tests/cheat-audit.mjs`）
- [ ] 前端 `registerGame` + `src/games/index.js` 注册
- [ ] 服务端 `registerServerGame` + `server/games/index.js` 注册
- [ ] `numPlayers`/`minHumans` 正确
- [ ] AI 的 `quick/context/heavy/fallback` 齐全（重计算放 `heavy`，自动上 worker 线程池）
