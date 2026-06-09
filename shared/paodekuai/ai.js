// 跑得快 AI —— 启发式（轻量，主线程即可）。人人为己，无队友配合。
import { ComboType } from '../doudizhu/rules.js';
import { enumerateLeads, enumerateBeats } from '../doudizhu/moves.js';

const isBomb = (c) => c.type === ComboType.BOMB || c.type === ComboType.ROCKET;

// ctx: { hand, toBeat(combo|null), handsCount, mySeat }
export function decidePlay(ctx) {
  const { hand, toBeat } = ctx;
  const leading = !toBeat || toBeat.type === ComboType.INVALID;
  const moves = leading ? enumerateLeads(hand) : enumerateBeats(hand, toBeat);

  // 能一把出完直接获胜
  const finisher = moves.find((m) => m.cards.length === hand.length);
  if (finisher) return { action: 'play', cards: finisher.cards };

  if (!moves.length) return { action: 'pass' };

  const normal = moves.filter((m) => !isBomb(m.combo));
  const bombs = moves.filter((m) => isBomb(m.combo));
  const oppLow = otherSeatsMin(ctx) <= 2;
  const iAmShort = hand.length <= 4;

  if (leading) {
    // 领出：偏好长牌（减少手数）、再小牌；不主动拆 2/王、不主动用炸弹
    const pool = normal.length ? normal : moves;
    pool.sort((a, b) => leadRank(a.combo) - leadRank(b.combo));
    return { action: 'play', cards: pool[0].cards };
  }

  // 跟牌：用最小的非炸弹压；炸弹仅残局动用
  if (normal.length) {
    normal.sort((a, b) => a.combo.mainValue - b.combo.mainValue || a.cards.length - b.cards.length);
    const pick = normal[0];
    // 牌多且要拆 2/王 时，偶尔忍让
    if (pick.combo.mainValue >= 15 && !oppLow && !iAmShort && hand.length > 8) return { action: 'pass' };
    return { action: 'play', cards: pick.cards };
  }
  if (bombs.length && (oppLow || iAmShort)) {
    bombs.sort((a, b) => a.combo.mainValue - b.combo.mainValue);
    return { action: 'play', cards: bombs[0].cards };
  }
  return { action: 'pass' };
}

function leadRank(combo) {
  return -(combo.length || 1) * 0.5 + (combo.mainValue || 0) * 0.1 + (combo.mainValue >= 15 ? 100 : 0);
}
function otherSeatsMin(ctx) {
  const { handsCount, mySeat } = ctx;
  if (!handsCount) return 99;
  let min = 99;
  handsCount.forEach((n, s) => {
    if (s !== mySeat) min = Math.min(min, n);
  });
  return min;
}
