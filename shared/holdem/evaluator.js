// 德州扑克牌型评估：从 5~7 张里取最优 5 张，返回可全序比较的 {category, tiebreak[]}。
// 牌型（高→低）：同花顺 > 四条 > 葫芦 > 同花 > 顺子 > 三条 > 两对 > 一对 > 高牌。
// A 既可作最大（A-K-Q-J-10）也可作最小顺的 1（A-2-3-4-5「轮子」）。
// 复用炸金花牌组 {id,suit,rank,value}，value: 2..14（A=14）。

export const Category = {
  HIGH: 0,
  PAIR: 1,
  TWO_PAIR: 2,
  THREE_KIND: 3,
  STRAIGHT: 4,
  FLUSH: 5,
  FULL_HOUSE: 6,
  FOUR_KIND: 7,
  STRAIGHT_FLUSH: 8,
};

export const CATEGORY_NAME = {
  [Category.HIGH]: '高牌',
  [Category.PAIR]: '一对',
  [Category.TWO_PAIR]: '两对',
  [Category.THREE_KIND]: '三条',
  [Category.STRAIGHT]: '顺子',
  [Category.FLUSH]: '同花',
  [Category.FULL_HOUSE]: '葫芦',
  [Category.FOUR_KIND]: '四条',
  [Category.STRAIGHT_FLUSH]: '同花顺',
};

// 给新手的强弱档位
export const CATEGORY_TIER = {
  [Category.HIGH]: '弱',
  [Category.PAIR]: '弱',
  [Category.TWO_PAIR]: '中',
  [Category.THREE_KIND]: '中',
  [Category.STRAIGHT]: '中',
  [Category.FLUSH]: '强',
  [Category.FULL_HOUSE]: '强',
  [Category.FOUR_KIND]: '强',
  [Category.STRAIGHT_FLUSH]: '强',
};

// 评分恰好 5 张牌 → {category, tiebreak[]}（tiebreak 逐项数值比大小，已含踢脚）
function score5(cards) {
  const vals = cards.map((c) => c.value).sort((a, b) => b - a); // 大→小
  const suits = cards.map((c) => c.suit);
  const flush = suits.every((s) => s === suits[0]);

  // 计数：value -> count
  const cnt = new Map();
  for (const v of vals) cnt.set(v, (cnt.get(v) || 0) + 1);
  // 按 (出现次数, 牌值) 从高到低排序，作为同型踢脚序
  const groups = [...cnt.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  // 顺子检测（含 A2345 轮子）
  const uniq = [...new Set(vals)].sort((a, b) => b - a);
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    else if (uniq[0] === 14 && uniq[1] === 5 && uniq[4] === 2) straightHigh = 5; // A-2-3-4-5
  }

  if (flush && straightHigh) return { category: Category.STRAIGHT_FLUSH, tiebreak: [straightHigh] };
  if (groups[0][1] === 4) return { category: Category.FOUR_KIND, tiebreak: [groups[0][0], groups[1][0]] };
  if (groups[0][1] === 3 && groups[1][1] === 2) return { category: Category.FULL_HOUSE, tiebreak: [groups[0][0], groups[1][0]] };
  if (flush) return { category: Category.FLUSH, tiebreak: vals };
  if (straightHigh) return { category: Category.STRAIGHT, tiebreak: [straightHigh] };
  if (groups[0][1] === 3) return { category: Category.THREE_KIND, tiebreak: [groups[0][0], ...kickers(groups, [groups[0][0]])] };
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const hi = Math.max(groups[0][0], groups[1][0]);
    const lo = Math.min(groups[0][0], groups[1][0]);
    return { category: Category.TWO_PAIR, tiebreak: [hi, lo, ...kickers(groups, [hi, lo])] };
  }
  if (groups[0][1] === 2) return { category: Category.PAIR, tiebreak: [groups[0][0], ...kickers(groups, [groups[0][0]])] };
  return { category: Category.HIGH, tiebreak: vals };
}

// 取除 exclude 牌值外的散牌，从大到小
function kickers(groups, exclude) {
  return groups.filter(([v]) => !exclude.includes(v)).map(([v]) => v).sort((a, b) => b - a);
}

export function compareEval(a, b) {
  if (a.category !== b.category) return a.category - b.category;
  const n = Math.max(a.tiebreak.length, b.tiebreak.length);
  for (let i = 0; i < n; i++) {
    const x = a.tiebreak[i] ?? -1;
    const y = b.tiebreak[i] ?? -1;
    if (x !== y) return x - y;
  }
  return 0;
}

// 从 5~7 张中取最优 5 张
export function evaluate(cards) {
  if (cards.length < 5) throw new Error('需要至少 5 张牌');
  if (cards.length === 5) return score5(cards);
  let best = null;
  for (const combo of choose5(cards)) {
    const s = score5(combo);
    if (!best || compareEval(s, best) > 0) best = s;
  }
  return best;
}

// 便捷：底牌 + 公共牌
export function evaluate7(hole, board) {
  return evaluate([...hole, ...board]);
}

// 枚举 C(n,5)
function choose5(cards) {
  const res = [];
  const n = cards.length;
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++)
            res.push([cards[a], cards[b], cards[c], cards[d], cards[e]]);
  return res;
}
