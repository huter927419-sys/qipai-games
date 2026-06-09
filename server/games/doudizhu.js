// 斗地主 服务端适配器 —— 把 shared/doudizhu 的引擎与 AI 接到通用房间框架
import { createGame, applyBid, applyDouble, applyPlay, applyPass, viewFor, Phase } from '../../shared/doudizhu/game.js';
import { decideBid, decideDouble, decidePlay, buildAIContext } from '../../shared/doudizhu/ai.js';
import { registerServerGame } from './registry.js';

// 把 cardIds 解析为玩家手牌中的牌对象
function resolveCards(state, seat, cardIds) {
  const hand = state.players[seat].hand;
  const map = new Map(hand.map((c) => [c.id, c]));
  const cards = [];
  for (const id of cardIds || []) {
    if (!map.has(id)) return null;
    cards.push(map.get(id));
  }
  return cards;
}

const adapter = {
  id: 'doudizhu',
  name: '斗地主',
  numPlayers: 3,
  minHumans: 1,
  Phase,

  createGame,
  viewFor,

  // 统一动作入口：人类与 AI 都走这里（play 的 payload 一律是 cardIds）
  applyAction(state, seat, action, payload) {
    switch (action) {
      case 'bid':
        return applyBid(state, seat, payload);
      case 'double':
        return applyDouble(state, seat, payload);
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
    // 叫分/加倍为轻量决策，主线程直接算
    quick(state, seat) {
      if (state.phase === Phase.BIDDING) {
        return { action: 'bid', payload: decideBid(state.players[seat].hand, state.bidding.currentBid) };
      }
      if (state.phase === Phase.DOUBLING) {
        return { action: 'double', payload: decideDouble(state.players[seat].hand, seat === state.landlordSeat) };
      }
      return null; // PLAYING 为重计算
    },
    // 出牌为重计算，构造发往 worker 的上下文（仅公开信息，保证公平）
    context(state, seat) {
      return buildAIContext(state, seat);
    },
    // 在 worker 内执行的重计算（蒙特卡洛/残局）；payload 统一为 cardIds
    heavy(ctx) {
      const dec = decidePlay(ctx);
      if (dec.action === 'play') return { action: 'play', payload: dec.cards.map((c) => c.id) };
      return { action: 'pass' };
    },
    // 兜底：领出时出最小单牌，否则过
    fallback(state, seat) {
      const g = state;
      const leading = !g.lastPlay || g.controlSeat === seat;
      if (leading) {
        const c = [...g.players[seat].hand].sort((a, b) => a.value - b.value)[0];
        return { action: 'play', payload: [c.id] };
      }
      return { action: 'pass' };
    },
  },
};

registerServerGame(adapter);
export default adapter;
