// 炸金花 AI —— 看牌后用蒙特卡洛估算胜率，结合底池赔率决定 跟/加/比/弃。
// 公平性：只用「自己手牌（已看）+ 已知公开信息」推断，从 49 张未知牌中采样对手手牌。
import { createDeck } from './cards.js';
import { evaluateHand, compareEval, Category } from './rules.js';

// 从完整对局构造决策上下文（仅公开信息）
export function buildAIContext(game, seat) {
  const me = game.players[seat];
  const myIds = new Set(me.hand.map((c) => c.id));
  const unseen = createDeck().filter((c) => !myIds.has(c.id));
  const alive = game.players.filter((p) => !p.folded);
  return {
    hand: me.hand,
    looked: me.looked,
    mySeat: seat,
    stake: game.stake,
    pot: game.pot,
    ante: game.ante,
    maxStake: game.maxStake,
    myBet: me.bet,
    toCall: me.looked ? game.stake * 2 : game.stake,
    aliveSeats: alive.map((p) => p.seat),
    aliveCount: alive.length,
    unseen,
    turnsTaken: game.turnsTaken,
    maxTurns: game.maxTurns,
  };
}

// 蒙特卡洛估算：我这手牌战胜全部在场对手的概率
function winProbability(ctx, samples = 320) {
  const myEval = evaluateHand(ctx.hand);
  const opps = ctx.aliveCount - 1;
  if (opps <= 0) return 1;
  let wins = 0;
  const pool = ctx.unseen;
  const m = pool.length;
  for (let s = 0; s < samples; s++) {
    // 部分洗牌取前 opps*3 张，分给各对手
    const idx = pool.map((_, i) => i);
    for (let i = 0; i < opps * 3; i++) {
      const j = i + Math.floor(Math.random() * (m - i));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    let beatAll = true;
    for (let o = 0; o < opps; o++) {
      const h = [pool[idx[o * 3]], pool[idx[o * 3 + 1]], pool[idx[o * 3 + 2]]];
      if (compareEval(myEval, evaluateHand(h)) <= 0) { beatAll = false; break; }
    }
    if (beatAll) wins++;
  }
  return wins / samples;
}

// 主决策。返回 { action, payload? }
export function decide(ctx) {
  // 闷牌：先看牌（不结束本回合，下一步再按胜率行动）
  if (!ctx.looked) return { action: 'peek' };

  const p = winProbability(ctx);
  const call = ctx.toCall;
  const potOdds = call / (ctx.pot + call); // 跟注所需的最低胜率
  const cat = evaluateHand(ctx.hand).category;
  const heads = ctx.aliveCount === 2; // 只剩两家

  // 极强牌（顺子及以上，或胜率很高）：加注 / 收割
  if (p > 0.82 || cat >= Category.STRAIGHT) {
    if (heads && p > 0.7) return { action: 'compare', payload: { targetSeat: otherAlive(ctx) } };
    if (ctx.stake < ctx.maxStake) {
      const next = Math.min(ctx.maxStake, ctx.stake + Math.max(ctx.ante, Math.floor(ctx.stake * 0.5)));
      if (next > ctx.stake) return { action: 'raise', payload: { stake: next } };
    }
    return { action: 'call' };
  }

  // 中等牌：胜率高于底池赔率加一点安全边际则跟，否则弃
  if (p >= potOdds + 0.08) {
    // 两家且优势明显，直接比牌定胜负，避免被慢慢加注
    if (heads && p > 0.6) return { action: 'compare', payload: { targetSeat: otherAlive(ctx) } };
    return { action: 'call' };
  }

  // 弱牌：注小就跟着看看，注大就弃
  if (call <= ctx.ante && p > 0.25) return { action: 'call' };
  return { action: 'fold' };
}

function otherAlive(ctx) {
  return ctx.aliveSeats.find((s) => s !== ctx.mySeat);
}
