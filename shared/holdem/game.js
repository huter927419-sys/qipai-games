// 德州扑克 对局状态机 —— 9 人、无限注 No-Limit、含全下/边池。
// 一房一手牌：随机庄家按钮、贴盲、四轮下注（翻牌前/翻牌/转牌/河牌）、摊牌按边池分配。
import { createDeck, shuffle, sortCards } from '../zhajinhua/cards.js';
import { evaluate7, compareEval } from './evaluator.js';

export const Phase = { PREFLOP: 'preflop', FLOP: 'flop', TURN: 'turn', RIVER: 'river', FINISHED: 'finished' };

const STACK = 1000;
const SB = 5;
const BB = 10;

export function createGame(players, rng = Math.random) {
  const n = players.length;
  const deck = shuffle(createDeck(), rng);
  const button = Math.floor(rng() * n);
  const ps = players.map((p, seat) => ({
    seat, name: p.name, isAI: !!p.isAI,
    hole: [deck.pop(), deck.pop()],
    folded: false, allIn: false, revealed: false,
    stack: STACK, bet: 0, totalBet: 0, acted: false,
  }));
  const state = {
    phase: Phase.PREFLOP,
    players: ps,
    deck, board: [],
    button, sb: SB, bb: BB,
    betToCall: 0, minRaise: BB,
    pot: 0,
    currentSeat: 0,
    winners: null, result: null,
    history: [],
    log: [],
  };
  // 贴盲
  const sbSeat = (button + 1) % n;
  const bbSeat = (button + 2) % n;
  commit(state, sbSeat, SB);
  commit(state, bbSeat, BB);
  state.betToCall = BB;
  state.minRaise = BB;
  state.currentSeat = nextActable(state, bbSeat);
  state.log.push(`${ps[button].name} 庄家 · ${ps[sbSeat].name} 小盲 ${SB} · ${ps[bbSeat].name} 大盲 ${BB}`);
  recomputePot(state);
  return state;
}

// ===== 基础工具 =====
function liveSeats(s) { return s.players.filter((p) => !p.folded).map((p) => p.seat); }
function recomputePot(s) { s.pot = s.players.reduce((a, p) => a + p.totalBet, 0); }

// 把 amount 从座位筹码移入彩池（不足则全下）
function commit(s, seat, amount) {
  const p = s.players[seat];
  const pay = Math.min(amount, p.stack);
  p.stack -= pay;
  p.bet += pay;
  p.totalBet += pay;
  if (p.stack === 0) p.allIn = true;
  return pay;
}

// 从 fromSeat 起下一个「未弃牌且未全下」的座位；无则 -1
function nextActable(s, fromSeat) {
  const n = s.players.length;
  for (let i = 1; i <= n; i++) {
    const seat = (fromSeat + i) % n;
    const p = s.players[seat];
    if (!p.folded && !p.allIn) return seat;
  }
  return -1;
}

// 本街下注是否闭合：每个未弃牌者要么全下、要么已行动且投注等于 betToCall
function isRoundClosed(s) {
  return s.players.every((p) => p.folded || p.allIn || (p.acted && p.bet === s.betToCall));
}

function clone(s) {
  return {
    ...s,
    players: s.players.map((p) => ({ ...p, hole: p.hole.slice() })),
    deck: s.deck.slice(),
    board: s.board.slice(),
    history: s.history.slice(),
    log: s.log.slice(),
    result: s.result ? { ...s.result } : null,
  };
}

function preCheck(s, seat) {
  if (s.phase === Phase.FINISHED) return { ok: false, reason: '本手已结束' };
  if (seat !== s.currentSeat) return { ok: false, reason: '未轮到你' };
  const p = s.players[seat];
  if (p.folded) return { ok: false, reason: '你已弃牌' };
  if (p.allIn) return { ok: false, reason: '你已全下' };
  return null;
}

// ===== 动作 =====
export function applyFold(state, seat) {
  const g = preCheck(state, seat); if (g) return g;
  const s = clone(state);
  const p = s.players[seat];
  p.folded = true; p.acted = true;
  s.history.push({ seat, type: 'fold' });
  s.log.push(`${p.name} 弃牌`);
  postAction(s, seat);
  return { ok: true, state: s };
}

export function applyCheck(state, seat) {
  const g = preCheck(state, seat); if (g) return g;
  const p0 = state.players[seat];
  if (p0.bet !== state.betToCall) return { ok: false, reason: '有下注在前，不能过牌' };
  const s = clone(state);
  s.players[seat].acted = true;
  s.history.push({ seat, type: 'check' });
  s.log.push(`${s.players[seat].name} 过牌`);
  postAction(s, seat);
  return { ok: true, state: s };
}

export function applyCall(state, seat) {
  const g = preCheck(state, seat); if (g) return g;
  const s = clone(state);
  const p = s.players[seat];
  const need = s.betToCall - p.bet;
  if (need <= 0) return { ok: false, reason: '无需跟注，可过牌' };
  const paid = commit(s, seat, need);
  p.acted = true;
  recomputePot(s);
  s.history.push({ seat, type: 'call', amt: paid });
  s.log.push(`${p.name} 跟注 ${paid}${p.allIn ? '（全下）' : ''}`);
  postAction(s, seat);
  return { ok: true, state: s };
}

// payload: { to } 本街投注提升到的目标额（口径同 betToCall）
export function applyRaise(state, seat, payload) {
  const g = preCheck(state, seat); if (g) return g;
  const p0 = state.players[seat];
  const to = Math.floor(Number(payload && payload.to));
  const maxTo = p0.bet + p0.stack;
  let minTo = state.betToCall > 0 ? state.betToCall + state.minRaise : state.bb;
  if (minTo > maxTo) minTo = maxTo; // 筹码不足时只能短全下
  if (!Number.isFinite(to)) return { ok: false, reason: '加注额无效' };
  if (to > maxTo) return { ok: false, reason: '筹码不足' };
  if (to <= state.betToCall) return { ok: false, reason: '加注必须高于当前注' };
  if (to < minTo && to !== maxTo) return { ok: false, reason: `至少加注到 ${minTo}` };
  return doRaise(state, seat, to);
}

export function applyAllIn(state, seat) {
  const g = preCheck(state, seat); if (g) return g;
  const p0 = state.players[seat];
  const to = p0.bet + p0.stack;
  if (to > state.betToCall) return doRaise(state, seat, to);
  // 全下也不够跟 → 当作（短）跟注全下
  return applyCall(state, seat);
}

function doRaise(state, seat, to) {
  const s = clone(state);
  const p = s.players[seat];
  const raiseSize = to - s.betToCall;
  commit(s, seat, to - p.bet); // 补到 to
  p.acted = true;
  if (raiseSize >= s.minRaise) s.minRaise = raiseSize; // 完整加注才抬高最小加注幅度
  s.betToCall = to;
  // 重开叫注：其余未弃牌未全下者需重新行动
  s.players.forEach((q) => { if (!q.folded && !q.allIn && q.seat !== seat) q.acted = false; });
  recomputePot(s);
  s.history.push({ seat, type: 'raise', to });
  s.log.push(`${p.name} ${p.allIn ? '全下' : '加注'}到 ${to}`);
  postAction(s, seat);
  return { ok: true, state: s };
}

// ===== 行动后推进 =====
function postAction(s, fromSeat) {
  const live = liveSeats(s);
  if (live.length === 1) { settleUncontested(s, live[0]); return; }
  if (isRoundClosed(s)) { proceed(s); return; }
  const nxt = nextActable(s, fromSeat);
  if (nxt < 0) { proceed(s); return; }
  s.currentSeat = nxt;
}

// 一街下注闭合后：发下一街公共牌；无人可下注则自动发完直至摊牌
function proceed(s) {
  const live = liveSeats(s);
  if (live.length === 1) { settleUncontested(s, live[0]); return; }
  if (s.phase === Phase.RIVER) { showdown(s); return; }
  if (s.phase === Phase.PREFLOP) dealBoard(s, 3, Phase.FLOP);
  else if (s.phase === Phase.FLOP) dealBoard(s, 1, Phase.TURN);
  else if (s.phase === Phase.TURN) dealBoard(s, 1, Phase.RIVER);
  // 清本街投注
  s.players.forEach((p) => { p.bet = 0; if (!p.folded && !p.allIn) p.acted = false; });
  s.betToCall = 0;
  s.minRaise = s.bb;
  const canAct = live.filter((seat) => !s.players[seat].allIn);
  if (canAct.length <= 1) { proceed(s); return; } // 无人可下注，继续发牌到摊牌
  s.currentSeat = nextActable(s, s.button);
}

function dealBoard(s, count, phase) {
  for (let i = 0; i < count; i++) s.board.push(s.deck.pop());
  s.phase = phase;
  s.log.push(`${phaseName(phase)}：${s.board.map((c) => c.suit + c.rank).join(' ')}`);
}
function phaseName(p) { return { flop: '翻牌', turn: '转牌', river: '河牌' }[p] || p; }

// ===== 结算 =====
function settleUncontested(s, winnerSeat) {
  const won = s.pot;
  s.players[winnerSeat].stack += won;
  finalize(s, [winnerSeat], `${s.players[winnerSeat].name} 赢得底池 ${won}（无人跟注）`, false);
}

function showdown(s) {
  // 为未弃牌者评牌
  const live = liveSeats(s);
  for (const seat of live) { s.players[seat].revealed = true; s.players[seat].eval = evaluate7(s.players[seat].hole, s.board); }
  // 构建边池并分配
  const winnings = new Array(s.players.length).fill(0);
  const levels = [...new Set(s.players.filter((p) => p.totalBet > 0).map((p) => p.totalBet))].sort((a, b) => a - b);
  let prev = 0;
  const allWinners = new Set();
  for (const L of levels) {
    const layer = L - prev;
    const contributors = s.players.filter((p) => p.totalBet >= L);
    const amount = layer * contributors.length;
    const eligible = contributors.filter((p) => !p.folded).map((p) => p.seat);
    prev = L;
    if (amount <= 0 || eligible.length === 0) continue;
    // 该池最优手
    let best = null;
    for (const seat of eligible) if (!best || compareEval(s.players[seat].eval, s.players[best].eval) > 0) best = seat;
    const winners = eligible.filter((seat) => compareEval(s.players[seat].eval, s.players[best].eval) === 0);
    const share = Math.floor(amount / winners.length);
    let rem = amount - share * winners.length;
    for (const seat of winners) { winnings[seat] += share + (rem-- > 0 ? 1 : 0); allWinners.add(seat); }
  }
  s.players.forEach((p) => { p.stack += winnings[p.seat]; });
  finalize(s, [...allWinners], `摊牌：${[...allWinners].map((w) => s.players[w].name).join('、')} 获胜`, true);
}

function finalize(s, winners, msg, showdownReveal) {
  s.phase = Phase.FINISHED;
  s.winners = winners;
  const deltas = s.players.map((p) => p.stack - STACK);
  s.result = {
    winners,
    deltas,
    pot: s.pot,
    board: s.board.slice(),
    base: s.bb,
    multiplier: 1,
    hands: s.players.map((p) => ({
      seat: p.seat,
      cards: showdownReveal && p.revealed ? p.hole : null,
      eval: showdownReveal && p.revealed ? p.eval : null,
      folded: p.folded,
      delta: p.stack - STACK,
    })),
  };
  s.log.push(msg);
}

// ===== 玩家视图（脱敏）=====
export function viewFor(state, seat) {
  const finished = state.phase === Phase.FINISHED;
  const me = state.players[seat];
  const toCall = me && !me.folded && !me.allIn ? Math.min(state.betToCall - me.bet, me.stack) : 0;
  return {
    gameId: 'holdem',
    phase: state.phase,
    mySeat: seat,
    currentSeat: state.currentSeat,
    button: state.button,
    sb: state.sb, bb: state.bb,
    board: state.board,
    pot: state.pot,
    betToCall: state.betToCall,
    minRaise: state.minRaise,
    toCall: Math.max(0, toCall),
    winners: state.winners,
    result: state.result,
    log: state.log.slice(-12),
    players: state.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      isAI: p.isAI,
      folded: p.folded,
      allIn: p.allIn,
      stack: p.stack,
      bet: p.bet,
      totalBet: p.totalBet,
      // 自己底牌始终可见；他人仅摊牌且需亮牌时可见
      hole: p.seat === seat || (finished && p.revealed) ? p.hole : null,
    })),
  };
}

export { STACK, SB, BB, liveSeats, nextActable };
