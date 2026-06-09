// 服务端游戏注册表 —— 每款棋牌游戏提供一个「适配器」，把自己的引擎/AI 接到通用的房间与联机框架上。
// 新增游戏：写一个适配器并在 ./index.js 注册，无需改动 Room/index/coordinator。
const registry = new Map();

/**
 * 注册一个服务端游戏适配器
 * @param {object} adapter
 *   id           唯一标识，需与前端 registerGame 的 id 一致，如 'doudizhu'
 *   numPlayers   座位数（斗地主 3、麻将 4 …）
 *   minHumans    开局所需最少真人数（默认 1，空位补 AI）
 *   Phase        阶段枚举对象（至少含 FINISHED）
 *   createGame(players, rng) -> state
 *   viewFor(state, seat) -> view        // 给某座位的脱敏视图
 *   applyAction(state, seat, action, payload) -> { ok, state?, reason? }
 *   ai: {
 *     quick(state, seat) -> {action,payload} | null   // 轻量决策(主线程)；返回 null 表示需重计算
 *     context(state, seat) -> ctx                      // 重计算的输入(发往 worker)
 *     heavy(ctx) -> {action, payload}                  // 重计算(worker 内执行)
 *     fallback(state, seat) -> {action, payload}       // 兜底(主线程)
 *   }
 */
export function registerServerGame(adapter) {
  registry.set(adapter.id, adapter);
}

export function getServerGame(id) {
  return registry.get(id);
}

export function hasServerGame(id) {
  return registry.has(id);
}

export function listServerGames() {
  return [...registry.keys()];
}
