// 德州扑克 AI —— 蒙特卡洛权益估算 + 底池赔率下注决策。
// 公平性：只用自己底牌 + 公共牌，从未知牌池采样对手底牌与未来公共牌。
import { createDeck } from '../zhajinhua/cards.js';
import { evaluate7, compareEval } from './evaluator.js';

const SAMPLES = 160;
const TIME_BUDGET_MS = 120;

export function buildAIContext(game, seat) {
  const me = game.players[seat];
  const known = new Set([...me.hole, ...game.board].map((c) => c.id));
  const unseen = createDeck().filter((c) => !known.has(c.id));
  const liveOpps = game.players.filter((p) => !p.folded && p.seat !== seat).length;
  const toCall = Math.min(game.betToCall - me.bet, me.stack);
  return {
    hole: me.hole,
    board: game.board,
    unseen,
    opps: liveOpps,
    pot: game.pot,
    toCall: Math.max(0, toCall),
    myBet: me.bet,
    myStack: me.stack,
    betToCall: game.betToCall,
    minRaise: game.minRaise,
    bb: game.bb,
    street: game.phase,
  };
}

// 蒙特卡洛胜率：我战胜全部对手的概率（平局折算）
function equity(ctx) {
  const opps = ctx.opps;
  if (opps <= 0) return 1;
  const need = 5 - ctx.board.length; // 还需补的公共牌
  const pool = ctx.unseen;
  const m = pool.length;
  const deadline = Date.now() + TIME_BUDGET_MS;
  let win = 0, total = 0;
  for (let s = 0; s < SAMPLES; s++) {
    if (s >= 16 && (s & 7) === 0 && Date.now() > deadline) break;
    // 部分洗牌取前 opps*2 + need 张
    const k = opps * 2 + need;
    const idx = pool.map((_, i) => i);
    for (let i = 0; i < k; i++) {
      const j = i + Math.floor(Math.random() * (m - i));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    let t = 0;
    const extraBoard = [];
    for (let i = 0; i < need; i++) extraBoard.push(pool[idx[t++]]);
    const fullBoard = ctx.board.concat(extraBoard);
    const myEval = evaluate7(ctx.hole, fullBoard);
    let bestOpp = null;
    for (let o = 0; o < opps; o++) {
      const oh = [pool[idx[t++]], pool[idx[t++]]];
      const oe = evaluate7(oh, fullBoard);
      if (!bestOpp || compareEval(oe, bestOpp) > 0) bestOpp = oe;
    }
    const cmp = compareEval(myEval, bestOpp);
    if (cmp > 0) win += 1;
    else if (cmp === 0) win += 0.5;
    total += 1;
  }
  return total ? win / total : 0;
}

export function decide(ctx) {
  const eq = equity(ctx);
  const maxTo = ctx.myBet + ctx.myStack;

  // 无人下注，可过牌
  if (ctx.toCall === 0) {
    if (eq > 0.62) return raiseTo(ctx, ctx.betToCall + betSize(ctx, 0.6), maxTo, eq);
    return { action: 'check' };
  }

  // 面对下注
  const potOdds = ctx.toCall / (ctx.pot + ctx.toCall);
  // 必须全下才能跟
  const mustAllInToCall = ctx.toCall >= ctx.myStack;

  if (eq > 0.82 && !mustAllInToCall) {
    const to = ctx.betToCall + betSize(ctx, 0.8);
    return raiseTo(ctx, to, maxTo, eq);
  }
  if (eq >= potOdds + 0.03) return { action: 'call' };
  return { action: 'fold' };
}

// 下注尺度：底池的 frac，至少一个最小加注幅度，整数
function betSize(ctx, frac) {
  return Math.max(ctx.minRaise, Math.round(ctx.pot * frac));
}

function raiseTo(ctx, to, maxTo, eq) {
  const minTo = ctx.betToCall + ctx.minRaise;
  if (to < minTo) to = minTo;
  if (to >= maxTo) {
    // 够全下：强牌全下，否则收一收只加到上限
    return eq > 0.75 ? { action: 'allin' } : { action: 'raise', payload: { to: maxTo } };
  }
  return { action: 'raise', payload: { to } };
}
