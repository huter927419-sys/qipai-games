// 跑得快 服务端适配器
import { createGame, applyPlay, applyPass, viewFor, Phase } from '../../shared/paodekuai/game.js';
import { decidePlay, buildAIContext } from '../../shared/paodekuai/ai.js';
import { registerServerGame } from './registry.js';

function resolveCards(state, seat, cardIds) {
  const map = new Map(state.players[seat].hand.map((c) => [c.id, c]));
  const cards = [];
  for (const id of cardIds || []) {
    if (!map.has(id)) return null;
    cards.push(map.get(id));
  }
  return cards;
}

const adapter = {
  id: 'paodekuai',
  name: '跑得快',
  numPlayers: 3,
  minHumans: 1,
  Phase,

  createGame,
  viewFor,

  applyAction(state, seat, action, payload) {
    switch (action) {
      case 'pass':
        return applyPass(state, seat);
      case 'play': {
        const cards = resolveCards(state, seat, payload);
        if (!cards || cards.length === 0) return { ok: false, reason: '手牌不匹配' };
        return applyPlay(state, seat, cards);
      }
      default:
        return { ok: false, reason: '未知动作' };
    }
  },

  ai: {
    // 跑得快仅有 PLAYING 阶段，全程为重计算 —— quick 返回 null，交由 worker 跑蒙特卡洛/残局
    quick() {
      return null;
    },
    // 构造发往 worker 的上下文（仅公开信息：自己手牌 + 已出牌，保证公平）
    context(state, seat) {
      return buildAIContext(state, seat);
    },
    // worker 内执行的重计算（蒙特卡洛/残局）；payload 统一为 cardIds
    heavy(ctx) {
      const dec = decidePlay(ctx);
      if (dec.action === 'play') return { action: 'play', payload: dec.cards.map((c) => c.id) };
      return { action: 'pass' };
    },
    fallback(state, seat) {
      const leading = !state.lastPlay || state.controlSeat === seat;
      if (leading) {
        const c = [...state.players[seat].hand].sort((a, b) => a.value - b.value)[0];
        return { action: 'play', payload: [c.id] };
      }
      return { action: 'pass' };
    },
  },
};

registerServerGame(adapter);
export default adapter;
