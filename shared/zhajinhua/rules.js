// 炸金花牌型评估与比较 —— 全序可比。
// 牌型大小（高→低）：豹子 > 顺金(同花顺) > 金花(同花) > 顺子 > 对子 > 高牌。
// 特例：A-2-3 视为最小顺子（排在所有其它顺子之下）。
import { RANK_VALUE } from './cards.js';

export const Category = {
  HIGH: 0,    // 高牌（散牌）
  PAIR: 1,    // 对子
  STRAIGHT: 2,// 顺子（杂花）
  FLUSH: 3,   // 金花（同花）
  STRAIGHT_FLUSH: 4, // 顺金（同花顺）
  BAOZI: 5,   // 豹子（三条）
};

export const CATEGORY_NAME = {
  [Category.HIGH]: '高牌',
  [Category.PAIR]: '对子',
  [Category.STRAIGHT]: '顺子',
  [Category.FLUSH]: '金花',
  [Category.STRAIGHT_FLUSH]: '顺金',
  [Category.BAOZI]: '豹子',
};

// 强弱档位（给新手的提示）：强=大牌可加注/比牌，中=可跟，弱=谨慎
export const CATEGORY_TIER = {
  [Category.HIGH]: '弱',
  [Category.PAIR]: '中',
  [Category.STRAIGHT]: '中',
  [Category.FLUSH]: '中',
  [Category.STRAIGHT_FLUSH]: '强',
  [Category.BAOZI]: '强',
};

// 判断 3 张是否构成顺子；返回该顺子的「代表值」（最大牌值；A23 特判为 3）或 null
function straightHigh(values) {
  const v = values.slice().sort((a, b) => a - b);
  // A-2-3：value 为 [2,3,14]，视为最小顺子，代表值取 3
  if (v[0] === 2 && v[1] === 3 && v[2] === 14) return 3;
  if (v[2] - v[1] === 1 && v[1] - v[0] === 1) return v[2];
  return null;
}

// 评估一手（3 张）→ { category, tiebreak:[...] }，tiebreak 按重要性从高到低，逐项数值比大小
export function evaluateHand(cards) {
  const values = cards.map((c) => c.value);
  const suits = cards.map((c) => c.suit);
  const sameSuit = suits.every((s) => s === suits[0]);
  const sorted = values.slice().sort((a, b) => b - a); // 大→小

  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);

  // 豹子
  if (counts.size === 1) return { category: Category.BAOZI, tiebreak: [sorted[0]] };

  const sHigh = straightHigh(values);
  const isStraight = sHigh != null;

  if (isStraight && sameSuit) return { category: Category.STRAIGHT_FLUSH, tiebreak: [sHigh] };
  if (sameSuit) return { category: Category.FLUSH, tiebreak: sorted };
  if (isStraight) return { category: Category.STRAIGHT, tiebreak: [sHigh] };

  // 对子：对子值优先，再比单张
  if (counts.size === 2) {
    let pairVal = 0;
    let kicker = 0;
    for (const [v, c] of counts) (c === 2 ? (pairVal = v) : (kicker = v));
    return { category: Category.PAIR, tiebreak: [pairVal, kicker] };
  }

  // 高牌
  return { category: Category.HIGH, tiebreak: sorted };
}

// 比较两手：返回 >0 表示 a 大，<0 表示 b 大，0 平。
export function compareHands(aCards, bCards) {
  return compareEval(evaluateHand(aCards), evaluateHand(bCards));
}

export function compareEval(ea, eb) {
  if (ea.category !== eb.category) return ea.category - eb.category;
  const n = Math.max(ea.tiebreak.length, eb.tiebreak.length);
  for (let i = 0; i < n; i++) {
    const x = ea.tiebreak[i] ?? -1;
    const y = eb.tiebreak[i] ?? -1;
    if (x !== y) return x - y;
  }
  return 0;
}

export { RANK_VALUE };
