// 跑得快 服务端适配器
import { createGame, applyPlay, applyPass, viewFor, Phase } from '../../shared/paodekuai/game.js';
import { decidePlay } from '../../shared/paodekuai/ai.js';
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

function aiCtx(state, seat) {
  return {
    hand: state.players[seat].hand,
    toBeat: state.lastPlay && state.controlSeat !== seat ? state.lastPlay.combo : null,
    handsCount: state.players.map((p) => p.hand.length),
    mySeat: seat,
  };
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
    // 跑得快 AI 为启发式，轻量，主线程直接算（无需 worker）
    quick(state, seat) {
      const dec = decidePlay(aiCtx(state, seat));
      if (dec.action === 'play') return { action: 'play', payload: dec.cards.map((c) => c.id) };
      return { action: 'pass' };
    },
    context(state, seat) {
      return aiCtx(state, seat);
    },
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
