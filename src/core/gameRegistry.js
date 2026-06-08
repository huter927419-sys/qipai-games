// 多游戏注册框架 —— 新增棋牌游戏只需 registerGame 即可出现在大厅与路由中
const registry = new Map();

/**
 * 注册一个游戏
 * @param {object} def
 *   id           唯一标识，如 'doudizhu'
 *   name         显示名，如 '斗地主'
 *   subtitle     副标题
 *   description  简介
 *   icon         emoji 或图标
 *   accent       主题色（用于卡片渐变）
 *   players      '3人' 等说明
 *   modes        ['single','online'] 支持的模式
 *   singleView   () => import(...) 单机组件
 *   onlineView   () => import(...) 联机组件
 *   ready        是否可玩（false 显示“即将上线”）
 */
export function registerGame(def) {
  registry.set(def.id, { modes: ['single', 'online'], ready: true, ...def });
}

export function getGames() {
  return [...registry.values()];
}

export function getGame(id) {
  return registry.get(id);
}
