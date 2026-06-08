// 出牌枚举：给定手牌与上家牌型，枚举所有合法出牌
import { parseCombo, canBeat, ComboType } from './rules.js';

// 把手牌按牌值分组：value -> [cards]
function groupHand(hand) {
  const g = new Map();
  for (const c of hand) {
    if (!g.has(c.value)) g.set(c.value, []);
    g.get(c.value).push(c);
  }
  return g;
}

function take(group, value, k) {
  return group.get(value).slice(0, k);
}

// 枚举所有可作为「领出」的牌型（自由出牌时的候选）
export function enumerateLeads(hand) {
  const g = groupHand(hand);
  const values = [...g.keys()].sort((a, b) => a - b);
  const out = [];

  // 单张 / 对子 / 三张 / 炸弹
  for (const v of values) {
    const cnt = g.get(v).length;
    if (cnt >= 1) out.push({ cards: take(g, v, 1) });
    if (cnt >= 2) out.push({ cards: take(g, v, 2) });
    if (cnt >= 3) {
      out.push({ cards: take(g, v, 3) }); // 纯三张
      // 三带一 / 三带二（带最小的牌）
      addTripleKickers(out, g, values, v);
    }
    if (cnt === 4) out.push({ cards: take(g, v, 4) }); // 炸弹
  }

  // 火箭
  if (g.has(16) && g.has(17)) out.push({ cards: [...g.get(16), ...g.get(17)] });

  // 顺子
  addStraights(out, g, values);
  // 连对
  addDoubleStraights(out, g, values);
  // 飞机
  addAirplanes(out, g, values);

  // 去重并附上解析结果
  return finalize(out);
}

// 枚举所有能压过 target 的出牌
export function enumerateBeats(hand, targetCombo) {
  if (!targetCombo || targetCombo.type === ComboType.INVALID) return enumerateLeads(hand);
  const leads = enumerateLeads(hand);
  return leads.filter((m) => canBeat(m.combo, targetCombo));
}

function addTripleKickers(out, g, values, tripleValue) {
  const triple = take(g, tripleValue, 3);
  // 三带一：找一张最小单牌（不与三张同值）
  for (const v of values) {
    if (v === tripleValue) continue;
    out.push({ cards: [...triple, ...take(g, v, 1)] });
    if (g.get(v).length >= 2) out.push({ cards: [...triple, ...take(g, v, 2)] });
  }
}

function addStraights(out, g, values) {
  const usable = values.filter((v) => v <= 14); // 3..A
  for (let len = 5; len <= usable.length; len++) {
    for (let i = 0; i + len <= usable.length; i++) {
      const seg = usable.slice(i, i + len);
      if (isRun(seg)) out.push({ cards: seg.map((v) => take(g, v, 1)[0]) });
    }
  }
}

function addDoubleStraights(out, g, values) {
  const usable = values.filter((v) => v <= 14 && g.get(v).length >= 2);
  for (let len = 3; len <= usable.length; len++) {
    for (let i = 0; i + len <= usable.length; i++) {
      const seg = usable.slice(i, i + len);
      if (isRun(seg)) out.push({ cards: seg.flatMap((v) => take(g, v, 2)) });
    }
  }
}

function addAirplanes(out, g, values) {
  const tripleVals = values.filter((v) => v <= 14 && g.get(v).length >= 3);
  for (let len = 2; len <= tripleVals.length; len++) {
    for (let i = 0; i + len <= tripleVals.length; i++) {
      const seg = tripleVals.slice(i, i + len);
      if (!isRun(seg)) continue;
      const body = seg.flatMap((v) => take(g, v, 3));
      out.push({ cards: body }); // 纯飞机
      // 飞机带单：取 len 张最小的可用单牌（不在主体中）
      const wingSingles = collectKickers(g, values, seg, len, 1);
      if (wingSingles) out.push({ cards: [...body, ...wingSingles] });
      // 飞机带对：取 len 个最小可用对子
      const wingPairs = collectKickers(g, values, seg, len, 2);
      if (wingPairs) out.push({ cards: [...body, ...wingPairs] });
    }
  }
}

// 从手牌取 count 组、每组 size 张、不与 exclude 值冲突的带牌
function collectKickers(g, values, excludeVals, count, size) {
  const exclude = new Set(excludeVals);
  const picks = [];
  for (const v of values) {
    if (exclude.has(v)) continue;
    if (g.get(v).length >= size && v < 16) {
      // 不把单只王拆成对；王不做对子带牌
      picks.push(...take(g, v, size));
      if (picks.length === count * size) return picks;
    }
  }
  return null;
}

function isRun(seg) {
  for (let i = 1; i < seg.length; i++) if (seg[i] !== seg[i - 1] + 1) return false;
  return true;
}

function finalize(list) {
  const seen = new Set();
  const result = [];
  for (const m of list) {
    if (!m.cards || m.cards.some((c) => !c)) continue;
    const key = m.cards.map((c) => c.id).sort().join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const combo = parseCombo(m.cards);
    if (combo.type === ComboType.INVALID) continue;
    result.push({ cards: m.cards, combo });
  }
  return result;
}
