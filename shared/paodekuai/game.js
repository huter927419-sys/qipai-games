// 跑得快 对局状态机 —— 3人、每人18张、无叫地主/加倍、按剩牌计分。
// 牌型识别/比较复用斗地主的通用「梯子牌」规则（单/对/三/三带/顺子/连对/炸弹/王炸）。
import { createDeck, shuffle, sortCards, removeCards } from '../doudizhu/cards.js';
import { parseCombo, canBeat, ComboType, comboTypeName } from '../doudizhu/rules.js';

export const Phase = { PLAYING: 'playing', FINISHED: 'finished' };

// 发牌：54 张，3 人各 18 张
function deal(rng = Math.random) {
  const d = shuffle(createDeck(), rng);
  return [sortCards(d.slice(0, 18)), sortCards(d.slice(18, 36)), sortCards(d.slice(36, 54))];
}

export function createGame(players, rng = Math.random) {
  const hands = deal(rng);
  // 持方块3者先出
  let startSeat = hands.findIndex((h) => h.some((c) => c.id === 'D3'));
  if (startSeat < 0) startSeat = Math.floor(rng() * 3);
  return {
    phase: Phase.PLAYING,
    players: players.map((p, seat) => ({ seat, name: p.name, isAI: !!p.isAI, hand: hands[seat] })),
    currentSeat: startSeat,
    controlSeat: startSeat, // 拥有出牌权（其余都过）的座位
    lastPlay: null, // { seat, cards, combo }
    passesInRow: 0,
    tableEntries: [null, null, null], // 当前这一墩各座位展示
    history: [],
    winner: null,
    result: null,
    log: [`${players[startSeat].name} 持方块3先出`],
  };
}

export function applyPlay(state, seat, cards) {
  if (state.phase !== Phase.PLAYING) return { ok: false, reason: '非出牌阶段' };
  if (seat !== state.currentSeat) return { ok: false, reason: '未轮到你出牌' };
  const hand = state.players[seat].hand;
  const ids = new Set(hand.map((c) => c.id));
  if (!cards.length || !cards.every((c) => ids.has(c.id))) return { ok: false, reason: '手牌中不存在这些牌' };
  const combo = parseCombo(cards);
  if (combo.type === ComboType.INVALID) return { ok: false, reason: '不是合法牌型' };
  const isLeading = !state.lastPlay || state.controlSeat === seat;
  if (!isLeading && !canBeat(combo, state.lastPlay.combo)) return { ok: false, reason: '压不过上家' };

  const next = clone(state);
  const np = next.players[seat];
  np.hand = removeCards(np.hand, cards);
  if (isLeading) next.tableEntries = [null, null, null];
  next.tableEntries[seat] = { type: 'play', cards };
  next.lastPlay = { seat, cards, combo };
  next.controlSeat = seat;
  next.passesInRow = 0;
  next.history.push({ seat, type: 'play', cards, comboType: combo.type });
  next.log.push(`${np.name} 出 ${comboTypeName(combo.type)}`);
  if (np.hand.length === 0) settle(next, seat);
  else next.currentSeat = (seat + 1) % 3;
  return { ok: true, state: next };
}

export function applyPass(state, seat) {
  if (state.phase !== Phase.PLAYING) return { ok: false, reason: '非出牌阶段' };
  if (seat !== state.currentSeat) return { ok: false, reason: '未轮到你' };
  if (!state.lastPlay || state.controlSeat === seat) return { ok: false, reason: '你拥有出牌权，必须出牌' };
  const next = clone(state);
  next.passesInRow += 1;
  next.tableEntries[seat] = { type: 'pass', cards: [] };
  next.history.push({ seat, type: 'pass' });
  next.log.push(`${next.players[seat].name} 不出`);
  next.currentSeat = (seat + 1) % 3;
  if (next.passesInRow >= 2) {
    next.lastPlay = null;
    next.currentSeat = next.controlSeat;
    next.passesInRow = 0;
  }
  return { ok: true, state: next };
}

function settle(state, winnerSeat) {
  state.phase = Phase.FINISHED;
  state.winner = winnerSeat;
  // 计分：赢家 +其余剩牌数之和；输家 −自己剩牌数（剩满18张=没出过牌，关门×2）
  const deltas = [0, 0, 0];
  let gain = 0;
  state.players.forEach((p) => {
    if (p.seat === winnerSeat) return;
    let cnt = p.hand.length;
    if (cnt >= 18) cnt *= 2; // 关门（一张未出）翻倍
    deltas[p.seat] = -cnt;
    gain += cnt;
  });
  deltas[winnerSeat] = gain;
  state.result = { winnerSeat, deltas, remaining: state.players.map((p) => p.hand.length) };
  state.log.push(`${state.players[winnerSeat].name} 跑得快！`);
}

export function viewFor(state, seat) {
  return {
    gameId: 'paodekuai',
    phase: state.phase,
    mySeat: seat,
    currentSeat: state.currentSeat,
    controlSeat: state.controlSeat,
    lastPlay: state.lastPlay,
    tableEntries: state.tableEntries,
    winner: state.winner,
    result: state.result,
    log: state.log.slice(-12),
    players: state.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      isAI: p.isAI,
      handCount: p.hand.length,
      hand: p.seat === seat || state.phase === Phase.FINISHED ? p.hand : null,
    })),
  };
}

function clone(state) {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, hand: p.hand.slice() })),
    tableEntries: state.tableEntries.map((e) => (e ? { ...e, cards: e.cards.slice() } : null)),
    history: state.history.slice(),
    log: state.log.slice(),
    lastPlay: state.lastPlay ? { ...state.lastPlay, cards: state.lastPlay.cards.slice() } : null,
    result: state.result ? { ...state.result } : null,
  };
}
