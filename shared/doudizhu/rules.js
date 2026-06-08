// 斗地主牌型识别与比较 —— 核心规则引擎
import { countByValue } from './cards.js';

// 牌型枚举
export const ComboType = {
  INVALID: 'invalid',
  SINGLE: 'single', // 单张
  PAIR: 'pair', // 对子
  TRIPLE: 'triple', // 三张
  TRIPLE_SINGLE: 'triple_single', // 三带一
  TRIPLE_PAIR: 'triple_pair', // 三带二
  STRAIGHT: 'straight', // 顺子(>=5)
  DOUBLE_STRAIGHT: 'double_straight', // 连对(>=3对)
  AIRPLANE: 'airplane', // 飞机(纯三顺,>=2)
  AIRPLANE_SINGLE: 'airplane_single', // 飞机带单
  AIRPLANE_PAIR: 'airplane_pair', // 飞机带对
  FOUR_TWO: 'four_two', // 四带二(两单)
  FOUR_TWO_PAIR: 'four_two_pair', // 四带两对
  BOMB: 'bomb', // 炸弹
  ROCKET: 'rocket', // 王炸/火箭
};

const TYPE_NAME = {
  single: '单张',
  pair: '对子',
  triple: '三张',
  triple_single: '三带一',
  triple_pair: '三带二',
  straight: '顺子',
  double_straight: '连对',
  airplane: '飞机',
  airplane_single: '飞机带单',
  airplane_pair: '飞机带对',
  four_two: '四带二',
  four_two_pair: '四带两对',
  bomb: '炸弹',
  rocket: '王炸',
};

export function comboTypeName(type) {
  return TYPE_NAME[type] || '';
}

// 解析一组牌 -> { type, mainValue, length, cards } ；非法返回 { type: INVALID }
export function parseCombo(cards) {
  if (!cards || cards.length === 0) return { type: ComboType.INVALID };
  const n = cards.length;
  const counts = countByValue(cards); // value -> count
  const values = [...counts.keys()].sort((a, b) => a - b);

  // 火箭
  if (n === 2 && counts.has(16) && counts.has(17)) {
    return { type: ComboType.ROCKET, mainValue: 17, length: n, cards };
  }
  // 炸弹
  if (n === 4 && counts.size === 1) {
    return { type: ComboType.BOMB, mainValue: values[0], length: n, cards };
  }

  // 按数量分组
  const byCount = groupByCount(counts); // count -> [values]
  const singles = byCount[1] || [];
  const pairs = byCount[2] || [];
  const triples = byCount[3] || [];
  const quads = byCount[4] || [];

  switch (n) {
    case 1:
      return single(ComboType.SINGLE, values[0], n, cards);
    case 2:
      if (pairs.length === 1) return single(ComboType.PAIR, pairs[0], n, cards);
      break;
    case 3:
      if (triples.length === 1) return single(ComboType.TRIPLE, triples[0], n, cards);
      break;
    case 4:
      if (triples.length === 1 && singles.length === 1)
        return single(ComboType.TRIPLE_SINGLE, triples[0], n, cards);
      break;
    case 5:
      if (triples.length === 1 && pairs.length === 1)
        return single(ComboType.TRIPLE_PAIR, triples[0], n, cards);
      break;
  }

  // 顺子：>=5 张，全单，连续，无 2/王
  if (n >= 5 && counts.size === n && isConsecutive(values) && values[values.length - 1] <= 14) {
    return single(ComboType.STRAIGHT, values[values.length - 1], n, cards);
  }
  // 连对：>=3 对，全对，连续，无 2/王
  if (n >= 6 && n % 2 === 0 && pairs.length === counts.size && isConsecutive(pairs) && pairs[pairs.length - 1] <= 14) {
    return single(ComboType.DOUBLE_STRAIGHT, pairs[pairs.length - 1], n, cards);
  }

  // 飞机及变体：找连续三张序列
  const airplane = parseAirplane(n, triples, pairs, singles, quads, counts, cards);
  if (airplane) return airplane;

  // 四带二（两单 或 一对当两单）
  if (n === 6 && quads.length === 1) {
    return single(ComboType.FOUR_TWO, quads[0], n, cards);
  }
  // 四带两对
  if (n === 8 && quads.length === 1 && pairs.length === 2) {
    return single(ComboType.FOUR_TWO_PAIR, quads[0], n, cards);
  }

  return { type: ComboType.INVALID };
}

function parseAirplane(n, triples, pairs, singles, quads, counts, cards) {
  if (triples.length < 2) return null;
  // 三张里取最长连续段（<=A）
  const run = longestConsecutiveRun(triples.filter((v) => v <= 14));
  if (run.length < 2) return null;
  const k = run.length;
  const mainValue = run[run.length - 1];

  // 纯飞机
  if (n === 3 * k && triples.length === k && pairs.length === 0 && singles.length === 0 && quads.length === 0) {
    return single(ComboType.AIRPLANE, mainValue, n, cards);
  }
  // 飞机带单：k 个三张 + k 个单牌（带牌不能与主体重复构成更长三顺，但宽松处理）
  if (n === 4 * k) {
    const wingCards = n - 3 * k; // = k
    // 主体占用 run 中的三张；剩余牌数应为 k
    if (countCardsForValues(counts, run) === 3 * k && wingCards === k) {
      // 翼牌不得包含炸弹之外的非法（宽松：允许任意 k 张，但不能是更长的三顺已被 run 取最长保证）
      return single(ComboType.AIRPLANE_SINGLE, mainValue, n, cards);
    }
  }
  // 飞机带对：k 个三张 + k 个对子
  if (n === 5 * k) {
    const wingPairs = pairs.length;
    if (wingPairs >= k && pairs.length === k && triples.length === k && singles.length === 0) {
      return single(ComboType.AIRPLANE_PAIR, mainValue, n, cards);
    }
  }
  return null;
}

function single(type, mainValue, length, cards) {
  return { type, mainValue, length, cards };
}

function groupByCount(counts) {
  const g = {};
  for (const [value, c] of counts) {
    (g[c] = g[c] || []).push(value);
  }
  for (const k in g) g[k].sort((a, b) => a - b);
  return g;
}

function isConsecutive(sortedValues) {
  for (let i = 1; i < sortedValues.length; i++) {
    if (sortedValues[i] !== sortedValues[i - 1] + 1) return false;
  }
  return true;
}

function longestConsecutiveRun(sortedValues) {
  if (sortedValues.length === 0) return [];
  let best = [sortedValues[0]];
  let cur = [sortedValues[0]];
  for (let i = 1; i < sortedValues.length; i++) {
    if (sortedValues[i] === sortedValues[i - 1] + 1) cur.push(sortedValues[i]);
    else cur = [sortedValues[i]];
    if (cur.length > best.length) best = cur.slice();
  }
  return best;
}

function countCardsForValues(counts, values) {
  return values.reduce((s, v) => s + (counts.get(v) || 0), 0);
}

// 判断 candidate 是否能压过 target（target 为上家出的牌）
export function canBeat(candidateCombo, targetCombo) {
  if (!candidateCombo || candidateCombo.type === ComboType.INVALID) return false;
  if (!targetCombo || targetCombo.type === ComboType.INVALID) return true; // 自由出牌

  // 火箭压一切
  if (candidateCombo.type === ComboType.ROCKET) return true;
  if (targetCombo.type === ComboType.ROCKET) return false;

  // 炸弹
  if (candidateCombo.type === ComboType.BOMB) {
    if (targetCombo.type === ComboType.BOMB) return candidateCombo.mainValue > targetCombo.mainValue;
    return true; // 炸弹压非炸弹
  }
  if (targetCombo.type === ComboType.BOMB) return false;

  // 普通牌型：类型与长度都需一致
  if (candidateCombo.type !== targetCombo.type) return false;
  if (candidateCombo.length !== targetCombo.length) return false;
  return candidateCombo.mainValue > targetCombo.mainValue;
}

// 校验出牌是否合法（针对当前桌面）
export function validatePlay(cards, lastCombo, isLeading) {
  const combo = parseCombo(cards);
  if (combo.type === ComboType.INVALID) return { ok: false, reason: '不是合法牌型', combo };
  if (isLeading || !lastCombo || lastCombo.type === ComboType.INVALID) {
    return { ok: true, combo };
  }
  if (!canBeat(combo, lastCombo)) return { ok: false, reason: '压不过上家', combo };
  return { ok: true, combo };
}

export { TYPE_NAME };
