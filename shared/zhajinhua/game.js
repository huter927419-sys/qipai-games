// 炸金花 对局状态机 —— 5 人、每人 3 张、下注博弈。
// 玩法：底注入池 → 轮转行动（跟注/加注/看牌/比牌/弃牌）。
// 闷牌（未看牌）单注 = stake；看牌后单注 = 2×stake（看牌翻倍）。
// 收官：只剩 1 人未弃牌赢全池；或达轮数上限强制摊牌、最大者赢。
import { deal, sortCards } from './cards.js';
import { compareHands, evaluateHand, compareEval } from './rules.js';

export const Phase = { BETTING: 'betting', FINISHED: 'finished' };

const ANTE = 10;        // 底注
const MAX_STAKE = 100;  // 单注（闷注口径）封顶
const MAX_ROUNDS = 8;   // 轮数上限（安全收官，防无限加注）

export function createGame(players, rng = Math.random) {
  const n = players.length;
  const hands = deal(n, rng);
  const start = Math.floor(rng() * n);
  const state = {
    phase: Phase.BETTING,
    players: players.map((p, seat) => ({
      seat,
      name: p.name,
      isAI: !!p.isAI,
      hand: hands[seat],
      folded: false,
      looked: false, // 是否已看牌
      bet: ANTE,     // 本局累计投入（含底注）
    })),
    currentSeat: start,
    pot: ANTE * n,
    ante: ANTE,
    stake: ANTE,       // 当前注码基准（闷注单注额）
    maxStake: MAX_STAKE,
    turnsTaken: 0,
    maxTurns: MAX_ROUNDS * n,
    lastCompare: null, // { a, b, winner }
    winner: null,
    result: null,
    history: [],
    log: [`开局：每人底注 ${ANTE}，${players[start].name} 先行动`],
  };
  return state;
}

// 某座位当前的「单注额」：看牌翻倍
function unitBet(state, seat) {
  return state.players[seat].looked ? state.stake * 2 : state.stake;
}

function aliveSeats(state) {
  return state.players.filter((p) => !p.folded).map((p) => p.seat);
}

function clone(state) {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, hand: p.hand.slice() })),
    history: state.history.slice(),
    log: state.log.slice(),
    lastCompare: state.lastCompare ? { ...state.lastCompare } : null,
    result: state.result ? { ...state.result } : null,
  };
}

// 推进到下一个未弃牌座位；超过轮数上限则强制摊牌
function advance(next, fromSeat) {
  next.turnsTaken += 1;
  const n = next.players.length;
  if (next.turnsTaken >= next.maxTurns) {
    forceShowdown(next);
    return;
  }
  let s = fromSeat;
  for (let i = 0; i < n; i++) {
    s = (s + 1) % n;
    if (!next.players[s].folded) {
      next.currentSeat = s;
      return;
    }
  }
}

function checkLastManWins(next) {
  const alive = aliveSeats(next);
  if (alive.length === 1) {
    settle(next, alive[0]);
    return true;
  }
  return false;
}

// ===== 动作 =====
export function applyCall(state, seat) {
  const guard = preCheck(state, seat);
  if (guard) return guard;
  const next = clone(state);
  const amt = unitBet(next, seat);
  pay(next, seat, amt);
  next.history.push({ seat, type: 'call', amt });
  next.log.push(`${next.players[seat].name} 跟注 ${amt}`);
  advance(next, seat);
  return { ok: true, state: next };
}

// payload: { stake: 新的闷注基准 }，必须 > 当前 stake 且 <= maxStake
export function applyRaise(state, seat, payload) {
  const guard = preCheck(state, seat);
  if (guard) return guard;
  const newStake = Math.floor(Number(payload && payload.stake));
  if (!Number.isFinite(newStake) || newStake <= state.stake) return { ok: false, reason: '加注必须高于当前注码' };
  if (newStake > state.maxStake) return { ok: false, reason: `单注已封顶 ${state.maxStake}` };
  const next = clone(state);
  next.stake = newStake;
  const amt = unitBet(next, seat);
  pay(next, seat, amt);
  next.history.push({ seat, type: 'raise', stake: newStake, amt });
  next.log.push(`${next.players[seat].name} 加注到 ${newStake}（投入 ${amt}）`);
  advance(next, seat);
  return { ok: true, state: next };
}

export function applyPeek(state, seat) {
  const guard = preCheck(state, seat);
  if (guard) return guard;
  if (state.players[seat].looked) return { ok: false, reason: '你已经看过牌了' };
  const next = clone(state);
  next.players[seat].looked = true;
  next.history.push({ seat, type: 'peek' });
  next.log.push(`${next.players[seat].name} 看牌`);
  // 看牌不结束本回合，仍由该座位继续行动
  return { ok: true, state: next };
}

export function applyFold(state, seat) {
  const guard = preCheck(state, seat);
  if (guard) return guard;
  const next = clone(state);
  next.players[seat].folded = true;
  next.history.push({ seat, type: 'fold' });
  next.log.push(`${next.players[seat].name} 弃牌`);
  if (checkLastManWins(next)) return { ok: true, state: next };
  advance(next, seat);
  return { ok: true, state: next };
}

// payload: { targetSeat }
export function applyCompare(state, seat, payload) {
  const guard = preCheck(state, seat);
  if (guard) return guard;
  const target = Math.floor(Number(payload && payload.targetSeat));
  if (!Number.isInteger(target) || target < 0 || target >= state.players.length) return { ok: false, reason: '比牌对象无效' };
  if (target === seat) return { ok: false, reason: '不能和自己比牌' };
  if (state.players[target].folded) return { ok: false, reason: '该玩家已弃牌' };
  const next = clone(state);
  const amt = unitBet(next, seat);
  pay(next, seat, amt); // 比牌需付一注
  const me = next.players[seat];
  const op = next.players[target];
  const cmp = compareHands(me.hand, op.hand); // >0 我大；平局发起方判负
  const loser = cmp > 0 ? target : seat;
  const winner = cmp > 0 ? seat : target;
  next.players[loser].folded = true;
  next.lastCompare = { a: seat, b: target, winner, loser, amt };
  next.history.push({ seat, type: 'compare', target, winner, loser, amt });
  next.log.push(`${me.name} 比牌 ${op.name} → ${next.players[winner].name} 胜`);
  if (checkLastManWins(next)) return { ok: true, state: next };
  advance(next, seat);
  return { ok: true, state: next };
}

function preCheck(state, seat) {
  if (state.phase !== Phase.BETTING) return { ok: false, reason: '非下注阶段' };
  if (seat !== state.currentSeat) return { ok: false, reason: '未轮到你' };
  if (state.players[seat].folded) return { ok: false, reason: '你已弃牌' };
  return null;
}

function pay(next, seat, amt) {
  next.players[seat].bet += amt;
  next.pot += amt;
}

function forceShowdown(next) {
  const alive = aliveSeats(next);
  let best = alive[0];
  let bestEval = evaluateHand(next.players[best].hand);
  for (const s of alive.slice(1)) {
    const e = evaluateHand(next.players[s].hand);
    if (compareEval(e, bestEval) > 0) { best = s; bestEval = e; }
  }
  next.log.push('达轮数上限，强制摊牌');
  settle(next, best);
}

function settle(state, winnerSeat) {
  state.phase = Phase.FINISHED;
  state.winner = winnerSeat;
  const deltas = state.players.map((p) => (p.seat === winnerSeat ? state.pot - p.bet : -p.bet));
  state.result = {
    winnerSeat,
    deltas,
    pot: state.pot,
    base: state.ante,
    multiplier: 1,
    hands: state.players.map((p) => ({ seat: p.seat, cards: p.hand, eval: evaluateHand(p.hand) })),
  };
  state.log.push(`${state.players[winnerSeat].name} 赢得底池 ${state.pot}`);
}

// ===== 玩家视图（脱敏）=====
// 闷牌时自己也看不到牌；看牌后或对局结束才可见。
export function viewFor(state, seat) {
  const finished = state.phase === Phase.FINISHED;
  const me = state.players[seat];
  return {
    gameId: 'zhajinhua',
    phase: state.phase,
    mySeat: seat,
    currentSeat: state.currentSeat,
    pot: state.pot,
    ante: state.ante,
    stake: state.stake,
    maxStake: state.maxStake,
    myLooked: !!me && me.looked,
    toCall: me && !me.folded ? (me.looked ? state.stake * 2 : state.stake) : 0,
    lastCompare: state.lastCompare,
    winner: state.winner,
    result: state.result,
    log: state.log.slice(-12),
    players: state.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      isAI: p.isAI,
      folded: p.folded,
      looked: p.looked,
      bet: p.bet,
      handCount: p.hand.length,
      // 仅自己看牌后、或终局，可见牌面
      hand: (p.seat === seat && p.looked) || finished ? p.hand : null,
    })),
  };
}

export { ANTE, MAX_STAKE, MAX_ROUNDS, unitBet, aliveSeats, sortCards };
