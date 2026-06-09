// 德州扑克 服务端适配器 —— 接通用房间框架（无限注，9 人）
import { createGame, viewFor, applyFold, applyCheck, applyCall, applyRaise, applyAllIn, Phase } from '../../shared/holdem/game.js';
import { decide, buildAIContext } from '../../shared/holdem/ai.js';
import { registerServerGame } from './registry.js';

const adapter = {
  id: 'holdem',
  name: '德州扑克',
  numPlayers: 9,
  minHumans: 1,
  Phase,

  createGame,
  viewFor,

  // 客户端经 {t:'action', action, payload} 发来
  applyAction(state, seat, action, payload) {
    switch (action) {
      case 'fold': return applyFold(state, seat);
      case 'check': return applyCheck(state, seat);
      case 'call': return applyCall(state, seat);
      case 'raise': return applyRaise(state, seat, payload);
      case 'allin': return applyAllIn(state, seat);
      default: return { ok: false, reason: '未知动作' };
    }
  },

  ai: {
    // 下注决策含蒙特卡洛权益，交 worker
    quick() { return null; },
    context(state, seat) { return buildAIContext(state, seat); },
    heavy(ctx) { return decide(ctx); },
    // 兜底：能过牌则过，否则弃牌
    fallback(state, seat) {
      const p = state.players[seat];
      if (p.bet === state.betToCall) return { action: 'check' };
      return { action: 'fold' };
    },
  },
};

registerServerGame(adapter);
export default adapter;
