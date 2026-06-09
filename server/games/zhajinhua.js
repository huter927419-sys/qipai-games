// 炸金花 服务端适配器 —— 接通用房间框架（下注博弈型，5 人）
import { createGame, viewFor, applyCall, applyRaise, applyPeek, applyFold, applyCompare, Phase } from '../../shared/zhajinhua/game.js';
import { decide, buildAIContext } from '../../shared/zhajinhua/ai.js';
import { registerServerGame } from './registry.js';

const adapter = {
  id: 'zhajinhua',
  name: '炸金花',
  numPlayers: 5,
  minHumans: 1,
  Phase,

  createGame,
  viewFor,

  // 统一动作入口：客户端经 {t:'action', action, payload} 发来
  applyAction(state, seat, action, payload) {
    switch (action) {
      case 'call':
        return applyCall(state, seat);
      case 'raise':
        return applyRaise(state, seat, payload);
      case 'peek':
        return applyPeek(state, seat);
      case 'fold':
        return applyFold(state, seat);
      case 'compare':
        return applyCompare(state, seat, payload);
      default:
        return { ok: false, reason: '未知动作' };
    }
  },

  ai: {
    // 全程为下注决策，交 worker 跑（看牌后含蒙特卡洛估胜率）
    quick() {
      return null;
    },
    context(state, seat) {
      return buildAIContext(state, seat);
    },
    heavy(ctx) {
      return decide(ctx); // { action, payload? }
    },
    // 兜底：注小则跟，否则弃；未看牌先看牌
    fallback(state, seat) {
      const p = state.players[seat];
      if (!p.looked) return { action: 'peek' };
      const toCall = p.looked ? state.stake * 2 : state.stake;
      if (toCall <= state.ante) return { action: 'call' };
      return { action: 'fold' };
    },
  },
};

registerServerGame(adapter);
export default adapter;
