// 斗地主完整对局状态机 —— 纯函数式 reducer，单机与服务端共享
// 负责：发牌、叫分抢地主、出牌/过牌校验、胜负与倍数结算。
import { deal, removeCards, sortCards } from './cards.js';
import { parseCombo, canBeat, ComboType, comboTypeName } from './rules.js';

export const Phase = { BIDDING: 'bidding', DOUBLING: 'doubling', PLAYING: 'playing', FINISHED: 'finished' };

// 创建新对局。players: [{name,isAI}] 长度 3。
export function createGame(players, rng = Math.random) {
  const { hands, bottom } = deal(rng);
  const startSeat = Math.floor(rng() * 3);
  return {
    phase: Phase.BIDDING,
    players: players.map((p, seat) => ({
      seat,
      name: p.name,
      isAI: !!p.isAI,
      hand: hands[seat],
      role: 'farmer', // 'landlord' | 'farmer'
    })),
    bottom,
    landlordSeat: null,
    base: 0, // 底分（叫分结果 1~3）
    multiplier: 1, // 炸弹/王炸/春天累计倍数
    currentSeat: startSeat,
    lastPlay: null, // { seat, cards, combo }
    controlSeat: startSeat, // 拥有出牌权（其余人都过）的座位
    passesInRow: 0,
    tableEntries: [null, null, null], // 当前这一墩各座位的展示 { type:'play'|'pass', cards }
    bidding: { startSeat, order: [startSeat, (startSeat + 1) % 3, (startSeat + 2) % 3], idx: 0, currentBid: 0, bidder: null },
    doubling: null, // 加倍阶段 { order, idx, choices:[seat->'none'|'double'|'reveal'] }
    landlordReveal: false, // 地主是否明牌
    history: [], // 出牌记录 { seat, type:'play'|'pass', cards }
    winner: null, // 'landlord' | 'farmers'
    result: null, // 结算明细
    log: [],
  };
}

// ===== 叫分 =====
// value: 0 表示不叫，1/2/3 表示叫分（必须 > currentBid）
export function applyBid(state, seat, value) {
  if (state.phase !== Phase.BIDDING) return { ok: false, reason: '非叫分阶段' };
  if (seat !== currentBidSeat(state)) return { ok: false, reason: '未轮到你叫分' };
  const b = state.bidding;
  let bid = value;
  if (bid !== 0 && (bid <= b.currentBid || bid > 3)) return { ok: false, reason: '叫分无效' };

  const next = clone(state);
  const nb = next.bidding;
  const name = next.players[seat].name;
  if (bid === 0) {
    next.log.push(`${name} 不叫`);
  } else {
    nb.currentBid = bid;
    nb.bidder = seat;
    next.log.push(`${name} 叫 ${bid} 分`);
  }
  nb.idx += 1;

  // 结束条件：有人叫 3 分，或一轮结束
  if (bid === 3 || nb.idx >= 3) {
    finalizeBidding(next);
  } else {
    next.currentSeat = nb.order[nb.idx];
  }
  return { ok: true, state: next };
}

function currentBidSeat(state) {
  return state.bidding.order[state.bidding.idx];
}

function finalizeBidding(state) {
  const nb = state.bidding;
  if (nb.bidder == null) {
    // 无人叫分 —— 重新发牌
    const fresh = createGame(state.players.map((p) => ({ name: p.name, isAI: p.isAI })));
    Object.assign(state, fresh);
    state.log.push('无人叫分，重新发牌');
    return;
  }
  const landlord = nb.bidder;
  state.landlordSeat = landlord;
  state.base = nb.currentBid;
  state.players.forEach((p) => (p.role = p.seat === landlord ? 'landlord' : 'farmer'));
  // 地主获得底牌
  state.players[landlord].hand = sortCards([...state.players[landlord].hand, ...state.bottom]);
  state.log.push(`${state.players[landlord].name} 成为地主，底分 ${state.base}`);
  // 进入加倍阶段，从地主开始依次选择
  state.phase = Phase.DOUBLING;
  state.doubling = {
    order: [landlord, (landlord + 1) % 3, (landlord + 2) % 3],
    idx: 0,
    choices: [null, null, null],
  };
  state.currentSeat = landlord;
}

// ===== 加倍 =====
// choice: 'none'(不加倍) | 'double'(×2) | 'reveal'(地主明牌 ×4)
export function applyDouble(state, seat, choice) {
  if (state.phase !== Phase.DOUBLING) return { ok: false, reason: '非加倍阶段' };
  const d = state.doubling;
  if (seat !== d.order[d.idx]) return { ok: false, reason: '未轮到你' };
  const isLandlord = seat === state.landlordSeat;
  if (choice === 'reveal' && !isLandlord) return { ok: false, reason: '只有地主能明牌' };
  if (!['none', 'double', 'reveal'].includes(choice)) return { ok: false, reason: '无效选择' };

  const next = clone(state);
  const nd = next.doubling;
  const name = next.players[seat].name;
  const factor = choice === 'reveal' ? 4 : choice === 'double' ? 2 : 1;
  next.multiplier *= factor;
  nd.choices[seat] = choice;
  if (choice === 'reveal') {
    next.landlordReveal = true;
    next.log.push(`${name} 明牌！倍数 ×4`);
  } else if (choice === 'double') {
    next.log.push(`${name} 加倍 ×2`);
  } else {
    next.log.push(`${name} 不加倍`);
  }
  nd.idx += 1;
  if (nd.idx >= 3) {
    next.phase = Phase.PLAYING;
    next.currentSeat = next.landlordSeat;
    next.controlSeat = next.landlordSeat;
    next.lastPlay = null;
    next.passesInRow = 0;
    next.log.push('开始出牌');
  } else {
    next.currentSeat = nd.order[nd.idx];
  }
  return { ok: true, state: next };
}

// ===== 出牌 =====
export function applyPlay(state, seat, cards) {
  if (state.phase !== Phase.PLAYING) return { ok: false, reason: '非出牌阶段' };
  if (seat !== state.currentSeat) return { ok: false, reason: '未轮到你出牌' };
  const player = state.players[seat];
  // 校验手里确实有这些牌
  const handIds = new Set(player.hand.map((c) => c.id));
  if (!cards.every((c) => handIds.has(c.id)) || cards.length === 0) {
    return { ok: false, reason: '手牌中不存在这些牌' };
  }
  const combo = parseCombo(cards);
  if (combo.type === ComboType.INVALID) return { ok: false, reason: '不是合法牌型' };

  const isLeading = !state.lastPlay || state.controlSeat === seat;
  if (!isLeading && !canBeat(combo, state.lastPlay.combo)) {
    return { ok: false, reason: '压不过上家' };
  }

  const next = clone(state);
  const np = next.players[seat];
  np.hand = removeCards(np.hand, cards);
  if (isLeading) next.tableEntries = [null, null, null]; // 新一墩，清空桌面
  next.tableEntries[seat] = { type: 'play', cards };
  next.lastPlay = { seat, cards, combo };
  next.controlSeat = seat;
  next.passesInRow = 0;
  next.history.push({ seat, type: 'play', cards, comboType: combo.type });
  next.log.push(`${np.name} 出 ${comboTypeName(combo.type)}`);

  // 炸弹/王炸翻倍
  if (combo.type === ComboType.BOMB || combo.type === ComboType.ROCKET) {
    next.multiplier *= 2;
  }

  if (np.hand.length === 0) {
    settle(next, seat);
    return { ok: true, state: next };
  }
  next.currentSeat = (seat + 1) % 3;
  return { ok: true, state: next };
}

// ===== 过牌 =====
export function applyPass(state, seat) {
  if (state.phase !== Phase.PLAYING) return { ok: false, reason: '非出牌阶段' };
  if (seat !== state.currentSeat) return { ok: false, reason: '未轮到你' };
  if (!state.lastPlay || state.controlSeat === seat) {
    return { ok: false, reason: '你拥有出牌权，必须出牌' };
  }
  const next = clone(state);
  next.passesInRow += 1;
  next.tableEntries[seat] = { type: 'pass', cards: [] };
  next.history.push({ seat, type: 'pass' });
  next.log.push(`${next.players[seat].name} 不出`);
  next.currentSeat = (seat + 1) % 3;
  // 两家都过 -> 控制权回到上次出牌者，清空桌面
  if (next.passesInRow >= 2) {
    next.lastPlay = null;
    next.currentSeat = next.controlSeat;
    next.passesInRow = 0;
  }
  return { ok: true, state: next };
}

// ===== 结算 =====
function settle(state, winnerSeat) {
  state.phase = Phase.FINISHED;
  const winnerIsLandlord = winnerSeat === state.landlordSeat;
  state.winner = winnerIsLandlord ? 'landlord' : 'farmers';

  // 春天判定：地主只出过一手（农民全程没出）-> 春天；农民反春类似
  const landlordPlays = state.history.filter((h) => h.type === 'play' && h.seat === state.landlordSeat).length;
  const farmerPlays = state.history.filter((h) => h.type === 'play' && h.seat !== state.landlordSeat).length;
  let springMult = 1;
  if (winnerIsLandlord && farmerPlays === 0) springMult = 2; // 春天
  if (!winnerIsLandlord && landlordPlays <= 1) springMult = 2; // 反春天
  state.multiplier *= springMult;

  const score = state.base * state.multiplier;
  // 地主赢：地主 +2*score，两农民各 -score；农民赢反之
  const deltas = [0, 0, 0];
  state.players.forEach((p) => {
    if (p.seat === state.landlordSeat) deltas[p.seat] = winnerIsLandlord ? 2 * score : -2 * score;
    else deltas[p.seat] = winnerIsLandlord ? -score : score;
  });
  state.result = {
    winner: state.winner,
    winnerSeat,
    base: state.base,
    multiplier: state.multiplier,
    spring: springMult > 1,
    score,
    deltas,
  };
  state.log.push(`对局结束：${winnerIsLandlord ? '地主' : '农民'}胜，倍数 ${state.multiplier}`);
}

// 生成给某个座位看的「视图」（隐藏他人手牌，仅给数量）
export function viewFor(state, seat) {
  return {
    phase: state.phase,
    mySeat: seat,
    landlordSeat: state.landlordSeat,
    base: state.base,
    multiplier: state.multiplier,
    currentSeat: state.currentSeat,
    controlSeat: state.controlSeat,
    lastPlay: state.lastPlay,
    tableEntries: state.tableEntries,
    bidding: state.bidding,
    doubling: state.doubling,
    landlordReveal: state.landlordReveal,
    winner: state.winner,
    result: state.result,
    bottom:
      state.phase === Phase.PLAYING || state.phase === Phase.FINISHED || state.phase === Phase.DOUBLING
        ? state.bottom
        : null,
    log: state.log.slice(-12),
    players: state.players.map((p) => {
      // 自己的手牌始终可见；地主明牌后其手牌对所有人可见；对局结束后亮出所有剩余手牌
      const visible =
        p.seat === seat ||
        (state.landlordReveal && p.seat === state.landlordSeat) ||
        state.phase === Phase.FINISHED;
      return {
        seat: p.seat,
        name: p.name,
        isAI: p.isAI,
        role: p.role,
        handCount: p.hand.length,
        hand: visible ? p.hand : null,
      };
    }),
  };
}

function clone(state) {
  // 结构化克隆，牌对象不可变可浅引用
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, hand: p.hand.slice() })),
    bidding: { ...state.bidding, order: state.bidding.order.slice() },
    doubling: state.doubling
      ? { ...state.doubling, order: state.doubling.order.slice(), choices: state.doubling.choices.slice() }
      : null,
    history: state.history.slice(),
    log: state.log.slice(),
    lastPlay: state.lastPlay
      ? { ...state.lastPlay, cards: state.lastPlay.cards.slice() }
      : null,
    result: state.result ? { ...state.result } : null,
    bottom: state.bottom.slice(),
    tableEntries: state.tableEntries.map((e) => (e ? { ...e, cards: e.cards.slice() } : null)),
  };
}
