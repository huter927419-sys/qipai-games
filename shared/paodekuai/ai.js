// 跑得快 AI —— 蒙特卡洛 + 记牌 + 手牌拆解 + 精确残局 + 启发式 rollout
// 与斗地主不同：3 人「人人为己」，胜者唯一、无队友、无地主、无底牌。
// 公平性：只用「自己手牌 + 已出牌」推断未知牌池，绝不读取对手真实手牌。
import { ComboType, canBeat, parseCombo } from '../doudizhu/rules.js';
import { enumerateLeads, enumerateBeats } from '../doudizhu/moves.js';
import { createDeck, removeCards } from '../doudizhu/cards.js';
import { suggestLead } from '../doudizhu/decompose.js';
import { solveLandlordWin } from '../doudizhu/endgame.js';

const isBombLike = (c) => c.type === ComboType.BOMB || c.type === ComboType.ROCKET;

// ===== 调优参数（对标斗地主）=====
// rolloutsMid/End：中局/残局每步总模拟上限；timeBudgetMs：单步墙钟封顶（多桌并发不阻塞事件循环）
export const MC = { enabled: true, rolloutsMid: 160, rolloutsEnd: 360, maxCandidates: 10, skipOpeningFrom: 13, timeBudgetMs: 120 };

// ===== 从完整对局构造决策上下文（只用公开信息）=====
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
    handsCount: game.players.map((p) => p.hand.length),
    unseen,
    sim: {
      currentSeat: seat,
      controlSeat: game.controlSeat,
      lastPlay: game.lastPlay ? { seat: game.lastPlay.seat, combo: game.lastPlay.combo } : null,
      passesInRow: game.passesInRow,
      handsCount: game.players.map((p) => p.hand.length),
    },
  };
}

// ===== 主决策：有 sim/unseen 走蒙特卡洛/残局，否则回退启发式 =====
export function decidePlay(ctx) {
  if (!MC.enabled || !ctx.sim || !ctx.unseen) return heuristicPlay(ctx);
  // 开局领出：手牌多、分支多、决策不关键 —— 直接启发式省时
  if (ctx.hand.length >= MC.skipOpeningFrom && !ctx.toBeat) return heuristicPlay(ctx);
  // 一致性校验：未知牌池应等于两位对手手牌总数
  const seat = ctx.sim.currentSeat;
  const need = ctx.sim.handsCount.reduce((s, n, i) => (i === seat ? s : s + n), 0);
  if (ctx.unseen.length !== need) return heuristicPlay(ctx);

  // 精确残局：持出牌权且剩牌少时，把全部未知牌当作单一超级对手 —— 证出必胜手则直接走
  if (!ctx.toBeat && ctx.hand.length <= 9 && ctx.unseen.length <= 13) {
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
      if (winner === seat) wins[i]++; // 人人为己：只有自己出完才算赢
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

// 候选裁剪：限制到 maxCandidates，保留多样性（小牌优先 + 最大一手作控制 + pass）
function pruneCandidates(cands, leading) {
  if (cands.length <= MC.maxCandidates) return cands;
  const plays = cands.filter((c) => c.action === 'play');
  const pass = cands.find((c) => c.action === 'pass');
  plays.sort((a, b) => a.combo.mainValue - b.combo.mainValue || a.cards.length - b.cards.length);
  const keep = [];
  const n = MC.maxCandidates - (pass ? 1 : 0);
  keep.push(...plays.slice(0, Math.max(1, n - 1)));
  keep.push(plays[plays.length - 1]); // 最大的一手（控制/收官）
  if (pass) keep.push(pass);
  const seen = new Set();
  return keep.filter((c) => {
    const key = c.action === 'pass' ? 'pass' : c.cards.map((x) => x.id).sort().join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// 同分时偏好「更省」的一手：过牌最省，否则主牌小、非炸弹优先
function cheaper(a, b) {
  const cost = (c) => {
    if (c.action === 'pass') return -1;
    let x = c.combo.mainValue;
    if (c.combo.type === ComboType.BOMB) x += 50;
    if (c.combo.type === ComboType.ROCKET) x += 80;
    return x;
  };
  return cost(a) < cost(b);
}

// 把未知牌随机分配给两位对手（按各自手牌数），返回 [h0,h1,h2]
function sampleHands(ctx, seat) {
  const others = [0, 1, 2].filter((s) => s !== seat);
  const counts = ctx.sim.handsCount;
  const pool = ctx.unseen.slice();
  const hands = [null, null, null];
  hands[seat] = ctx.hand.slice();
  shuffleInPlace(pool);
  for (const s of others) {
    hands[s] = pool.splice(0, counts[s]);
  }
  if (hands.some((h) => h == null)) return null;
  return hands;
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
  // 能一把出完直接获胜
  const finisher = leadsAll.find((m) => m.cards.length === hand.length && (!toBeat || canBeat(m.combo, toBeat)));
  if (finisher) return { action: 'play', cards: finisher.cards };

  if (!toBeat || toBeat.type === ComboType.INVALID) return leadMove(ctx, leadsAll);
  return followMove(ctx);
}

function leadMove(ctx, leadsAll) {
  const opponentLow = otherSeatsMin(ctx) <= 2;
  // 对手将走：出大单/大对压制，争取控住这一墩
  if (opponentLow) {
    const big = leadsAll
      .filter((m) => m.combo.type === ComboType.SINGLE || m.combo.type === ComboType.PAIR)
      .sort((a, b) => b.combo.mainValue - a.combo.mainValue)[0];
    if (big) return { action: 'play', cards: big.cards };
  }
  // 优先用拆解给出的「最省一手」领牌（保留炸弹/2/王）
  const suggested = suggestLead(ctx.hand);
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
  const { hand, toBeat } = ctx;
  const beatsList = enumerateBeats(hand, toBeat);
  if (beatsList.length === 0) return { action: 'pass' };
  const normal = beatsList.filter((m) => !isBombLike(m.combo));
  const bombs = beatsList.filter((m) => isBombLike(m.combo));
  const opponentLow = otherSeatsMin(ctx) <= 2;
  const iAmShort = hand.length <= 4;

  if (normal.length > 0) {
    normal.sort((a, b) => a.combo.mainValue - b.combo.mainValue || a.cards.length - b.cards.length);
    const pick = normal[0];
    // 牌多且要拆 2/王 时，对手不紧张则忍让
    if (pick.combo.mainValue >= 15 && !opponentLow && !iAmShort && hand.length > 8) return { action: 'pass' };
    return { action: 'play', cards: pick.cards };
  }
  if (bombs.length > 0 && (opponentLow || iAmShort)) {
    bombs.sort((a, b) => a.combo.mainValue - b.combo.mainValue);
    return { action: 'play', cards: bombs[0].cards };
  }
  return { action: 'pass' };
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
