// 斗地主 AI —— 蒙特卡洛 + 记牌 + 手牌拆解 + 启发式 rollout
// 公平性：只用「自己手牌 + 已出牌 + 公开底牌」推断对手未知牌池，绝不读取对手真实手牌。
import { ComboType, canBeat, parseCombo } from './rules.js';
import { enumerateLeads, enumerateBeats } from './moves.js';
import { countByValue, createDeck, removeCards } from './cards.js';
import { suggestLead, countHands } from './decompose.js';
import { solveLandlordWin } from './endgame.js';

// ===== 叫分 =====
export function decideBid(hand, currentBid = 0) {
  const score = handStrength(hand);
  let bid = 0;
  if (score >= 11) bid = 3;
  else if (score >= 8) bid = 2;
  else if (score >= 5) bid = 1;
  if (bid <= currentBid) return 0;
  return bid;
}

// ===== 加倍 =====
export function decideDouble(hand, isLandlord) {
  const s = handStrength(hand);
  if (isLandlord) {
    if (s >= 18) return 'reveal';
    if (s >= 12) return 'double';
    return 'none';
  }
  if (s >= 9) return 'double';
  return 'none';
}

export function handStrength(hand) {
  const counts = countByValue(hand);
  let score = 0;
  const hasSmall = counts.has(16);
  const hasBig = counts.has(17);
  if (hasSmall && hasBig) score += 6;
  else {
    if (hasBig) score += 3;
    if (hasSmall) score += 1.5;
  }
  for (const [v, c] of counts) {
    if (c === 4) score += 5;
    if (v === 15) score += c * 1.2;
    if (v === 14) score += c * 0.6;
    if (v === 13) score += c * 0.3;
  }
  return score;
}

// ===== 调优参数 =====
// rolloutsMid/End：中局/残局每次决策的总模拟次数上限；timeBudgetMs：单步墙钟封顶
// —— 单步耗时被硬性限制在 ~timeBudgetMs，避免并发牌局时阻塞单线程事件循环。
export const MC = { enabled: true, rolloutsMid: 160, rolloutsEnd: 360, maxCandidates: 10, skipOpeningFrom: 16, timeBudgetMs: 120 };

// ===== 从完整对局构造 AI 决策上下文（只用公开信息）=====
export function buildAIContext(game, seat) {
  const myHand = game.players[seat].hand;
  const played = game.history.filter((h) => h.type === 'play').flatMap((h) => h.cards);
  const myIds = new Set(myHand.map((c) => c.id));
  const playedIds = new Set(played.map((c) => c.id));
  const unseen = createDeck().filter((c) => !myIds.has(c.id) && !playedIds.has(c.id));
  const toBeat = game.lastPlay && game.controlSeat !== seat ? game.lastPlay.combo : null;
  return {
    hand: myHand,
    toBeat,
    mySeat: seat,
    landlordSeat: game.landlordSeat,
    lastPlayerSeat: game.lastPlay ? game.lastPlay.seat : null,
    handsCount: game.players.map((p) => p.hand.length),
    unseen,
    sim: {
      currentSeat: seat,
      controlSeat: game.controlSeat,
      lastPlay: game.lastPlay ? { seat: game.lastPlay.seat, combo: game.lastPlay.combo } : null,
      passesInRow: game.passesInRow,
      landlordSeat: game.landlordSeat,
      handsCount: game.players.map((p) => p.hand.length),
      bottom: game.bottom || [],
    },
  };
}

// ===== 主决策：有 sim/unseen 信息则走蒙特卡洛，否则回退启发式 =====
export function decidePlay(ctx) {
  if (!MC.enabled || !ctx.sim || !ctx.unseen) return heuristicPlay(ctx);
  // 开局手牌很多、且是领出时，决策不关键且分支多 —— 直接启发式以省时
  if (ctx.hand.length >= MC.skipOpeningFrom && !ctx.toBeat) return heuristicPlay(ctx);
  // 一致性校验：未知牌池应等于两位对手手牌总数
  const seat = ctx.sim.currentSeat;
  const need = ctx.sim.handsCount.reduce((s, n, i) => (i === seat ? s : s + n), 0);
  if (ctx.unseen.length !== need) return heuristicPlay(ctx);

  // 精确残局：地主持出牌权且双方剩牌少时，先算「必胜手」，证出则直接走
  if (seat === ctx.sim.landlordSeat && !ctx.toBeat && ctx.hand.length <= 9 && ctx.unseen.length <= 13) {
    const winMove = solveLandlordWin(ctx.hand, ctx.unseen);
    if (winMove) return winMove;
  }
  return monteCarlo(ctx);
}

// ===== 蒙特卡洛 =====
function monteCarlo(ctx) {
  const seat = ctx.sim.currentSeat;
  const myHand = ctx.hand;
  const leading = !ctx.toBeat;
  const moves = leading ? enumerateLeads(myHand) : enumerateBeats(myHand, ctx.toBeat);
  let cands = moves.map((m) => ({ action: 'play', cards: m.cards, combo: m.combo }));
  if (!leading) cands.push({ action: 'pass' });
  if (cands.length === 0) return heuristicPlay(ctx);
  if (cands.length === 1) return cands[0];

  cands = pruneCandidates(cands, leading);

  const small = myHand.length <= 8;
  const budget = small ? MC.rolloutsEnd : MC.rolloutsMid;
  const rounds = Math.max(8, Math.min(80, Math.floor(budget / cands.length)));
  const deadline = Date.now() + MC.timeBudgetMs;

  // 轮转采样：每轮给每个候选打一个样本 —— 即便墙钟早停，各候选样本数也均衡
  const wins = new Array(cands.length).fill(0);
  const plays = new Array(cands.length).fill(0);
  for (let r = 0; r < rounds; r++) {
    if (r >= 4 && (r & 1) === 0 && Date.now() > deadline) break; // 至少跑几轮再受时间约束
    for (let i = 0; i < cands.length; i++) {
      const hands = sampleHands(ctx, seat);
      if (!hands) return heuristicPlay(ctx);
      const st = buildSimState(ctx, hands, seat);
      applyMove(st, seat, cands[i]);
      const winner = st.terminalWinner != null ? st.terminalWinner : rollout(st);
      if (onMyTeam(winner, seat, ctx.sim.landlordSeat)) wins[i]++;
      plays[i]++;
    }
  }

  let best = cands[0];
  let bestScore = -1;
  for (let i = 0; i < cands.length; i++) {
    if (plays[i] === 0) continue;
    const score = wins[i] / plays[i];
    if (score > bestScore + 1e-9 || (Math.abs(score - bestScore) < 0.02 && cheaper(cands[i], best))) {
      bestScore = score;
      best = cands[i];
    }
  }
  return best;
}

// 候选裁剪：限制到 maxCandidates，保留多样性
function pruneCandidates(cands, leading) {
  if (cands.length <= MC.maxCandidates) return cands;
  const plays = cands.filter((c) => c.action === 'play');
  const pass = cands.find((c) => c.action === 'pass');
  // 按主牌值排序，优先保留小牌；同时保留少量大牌作控制
  plays.sort((a, b) => a.combo.mainValue - b.combo.mainValue || a.cards.length - b.cards.length);
  const keep = [];
  const n = MC.maxCandidates - (pass ? 1 : 0);
  keep.push(...plays.slice(0, Math.max(1, n - 1)));
  keep.push(plays[plays.length - 1]); // 最大的一手（控制/收官）
  if (pass) keep.push(pass);
  // 去重
  const seen = new Set();
  return keep.filter((c) => {
    const key = c.action === 'pass' ? 'pass' : c.cards.map((x) => x.id).sort().join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// 同分时偏好「更省」的一手：非炸弹、主牌小、出牌少、不浪费
function cheaper(a, b) {
  const cost = (c) => {
    if (c.action === 'pass') return -1; // 过牌最省（保留实力）
    let x = c.combo.mainValue;
    if (c.combo.type === ComboType.BOMB) x += 50;
    if (c.combo.type === ComboType.ROCKET) x += 80;
    return x;
  };
  return cost(a) < cost(b);
}

function onMyTeam(winner, seat, landlordSeat) {
  if (winner == null) return false;
  if (seat === landlordSeat) return winner === landlordSeat;
  return winner !== landlordSeat;
}

// 把未知牌随机分配给两位对手（已知底牌强制归地主），返回 [h0,h1,h2]
function sampleHands(ctx, seat) {
  const others = [0, 1, 2].filter((s) => s !== seat);
  const counts = ctx.sim.handsCount;
  const pool = ctx.unseen.slice();
  const hands = [null, null, null];
  hands[seat] = ctx.hand.slice();

  // 已知底牌（仍未打出）归地主
  const landlord = ctx.sim.landlordSeat;
  const forced = { [others[0]]: [], [others[1]]: [] };
  if (landlord !== seat && ctx.sim.bottom && ctx.sim.bottom.length) {
    const bottomIds = new Set(ctx.sim.bottom.map((c) => c.id));
    const inPool = pool.filter((c) => bottomIds.has(c.id));
    for (const c of inPool) {
      if (forced[landlord].length < counts[landlord]) forced[landlord].push(c);
    }
    const fIds = new Set(forced[landlord].map((c) => c.id));
    remaining(pool, fIds);
  }
  // 洗牌剩余
  shuffleInPlace(pool);
  for (const s of others) {
    const need = counts[s] - (forced[s] ? forced[s].length : 0);
    const take = pool.splice(0, need);
    hands[s] = [...(forced[s] || []), ...take];
  }
  // 校验
  if (hands.some((h) => h == null)) return null;
  return hands;
}

function remaining(pool, ids) {
  for (let i = pool.length - 1; i >= 0; i--) if (ids.has(pool[i].id)) pool.splice(i, 1);
}
function shuffleInPlace(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

function buildSimState(ctx, hands, seat) {
  return {
    hands,
    currentSeat: seat,
    controlSeat: ctx.sim.controlSeat,
    lastPlay: ctx.sim.lastPlay ? { seat: ctx.sim.lastPlay.seat, combo: ctx.sim.lastPlay.combo } : null,
    passesInRow: ctx.sim.passesInRow,
    landlordSeat: ctx.sim.landlordSeat,
    terminalWinner: null,
  };
}

function applyMove(st, seat, move) {
  if (move.action === 'pass') {
    st.passesInRow += 1;
    if (st.passesInRow >= 2) {
      st.lastPlay = null;
      st.currentSeat = st.controlSeat;
      st.passesInRow = 0;
    } else {
      st.currentSeat = (seat + 1) % 3;
    }
    return;
  }
  st.hands[seat] = removeCards(st.hands[seat], move.cards);
  st.lastPlay = { seat, combo: move.combo || parseCombo(move.cards) };
  st.controlSeat = seat;
  st.passesInRow = 0;
  if (st.hands[seat].length === 0) st.terminalWinner = seat;
  else st.currentSeat = (seat + 1) % 3;
}

// 用启发式策略把对局推演到底，返回胜者座位
function rollout(st) {
  let guard = 0;
  while (st.terminalWinner == null && guard++ < 300) {
    const s = st.currentSeat;
    const toBeat = st.lastPlay && st.controlSeat !== s ? st.lastPlay.combo : null;
    const ctx2 = {
      hand: st.hands[s],
      toBeat,
      mySeat: s,
      landlordSeat: st.landlordSeat,
      lastPlayerSeat: st.lastPlay ? st.lastPlay.seat : null,
      handsCount: st.hands.map((h) => h.length),
    };
    const mv = heuristicPlay(ctx2);
    applyMove(st, s, mv);
  }
  return st.terminalWinner;
}

// ============================================================
// 启发式快速策略（用于 rollout 与无 MC 信息时的回退）
// ============================================================
export function heuristicPlay(ctx) {
  const { hand, toBeat } = ctx;
  const leadsAll = enumerateLeads(hand);
  const finisher = leadsAll.find((m) => m.cards.length === hand.length && (!toBeat || canBeat(m.combo, toBeat)));
  if (finisher && hand.length <= 5) return { action: 'play', cards: finisher.cards };

  if (!toBeat || toBeat.type === ComboType.INVALID) return leadMove(ctx, leadsAll);
  return followMove(ctx);
}

function leadMove(ctx, leadsAll) {
  // 优先用手牌拆解给出的「最省一手」领牌
  const suggested = suggestLead(ctx.hand);
  const opponentLow = otherSeatsMin(ctx) <= 2 && ctx.mySeat !== ctx.landlordSeat;

  if (opponentLow) {
    // 对手将走，出大单/大对压制
    const big = leadsAll
      .filter((m) => m.combo.type === ComboType.SINGLE || m.combo.type === ComboType.PAIR)
      .sort((a, b) => b.combo.mainValue - a.combo.mainValue)[0];
    if (big) return { action: 'play', cards: big.cards };
  }
  if (suggested) return { action: 'play', cards: suggested };

  // 兜底：非炸弹里最小一手
  const pool = leadsAll.filter((m) => !isBombLike(m.combo));
  const list = pool.length ? pool : leadsAll;
  list.sort((a, b) => leadRank(a.combo) - leadRank(b.combo));
  return { action: 'play', cards: list[0].cards };
}

function leadRank(combo) {
  return -(combo.length || 1) * 0.5 + (combo.mainValue || 0) * 0.1 + (combo.mainValue >= 15 ? 100 : 0);
}

function followMove(ctx) {
  const { hand, toBeat, lastPlayerSeat } = ctx;
  if (isTeammate(ctx, lastPlayerSeat)) return { action: 'pass' };

  const beatsList = enumerateBeats(hand, toBeat);
  if (beatsList.length === 0) return { action: 'pass' };
  const normal = beatsList.filter((m) => !isBombLike(m.combo));
  const bombs = beatsList.filter((m) => isBombLike(m.combo));
  const opponentLow = otherSeatsMin(ctx) <= 2;
  const iAmShort = hand.length <= 5;

  if (normal.length > 0) {
    normal.sort((a, b) => a.combo.mainValue - b.combo.mainValue || a.cards.length - b.cards.length);
    const pick = normal[0];
    const amLandlord = ctx.mySeat === ctx.landlordSeat;
    const lastIsLandlord = lastPlayerSeat === ctx.landlordSeat;
    if (amLandlord && pick.combo.mainValue >= 15 && !opponentLow && !iAmShort && hand.length > 6) {
      return { action: 'pass' };
    }
    if (!amLandlord && !lastIsLandlord && pick.combo.mainValue >= 16 && hand.length > 8) {
      return { action: 'pass' };
    }
    return { action: 'play', cards: pick.cards };
  }
  if (bombs.length > 0 && (opponentLow || iAmShort)) {
    bombs.sort((a, b) => a.combo.mainValue - b.combo.mainValue);
    return { action: 'play', cards: bombs[0].cards };
  }
  return { action: 'pass' };
}

function isBombLike(combo) {
  return combo.type === ComboType.BOMB || combo.type === ComboType.ROCKET;
}
function isTeammate(ctx, seat) {
  if (seat == null) return false;
  const { mySeat, landlordSeat } = ctx;
  if (mySeat === landlordSeat) return false;
  if (seat === landlordSeat) return false;
  return seat !== mySeat;
}
function otherSeatsMin(ctx) {
  const { handsCount, mySeat } = ctx;
  if (!handsCount) return 99;
  let min = 99;
  handsCount.forEach((n, seat) => {
    if (seat !== mySeat) min = Math.min(min, n);
  });
  return min;
}
