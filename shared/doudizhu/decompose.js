// 手牌拆解：把一副手牌贪心拆成尽量少的「出牌手数」，用于领牌建议与手牌评估
import { RANK_VALUE } from './cards.js';

function group(pool) {
  const m = new Map();
  for (const c of pool) {
    if (!m.has(c.value)) m.set(c.value, []);
    m.get(c.value).push(c);
  }
  return m;
}
const sortedVals = (m) => [...m.keys()].sort((a, b) => a - b);
const rm = (pool, cards) => {
  const ids = new Set(cards.map((c) => c.id));
  return pool.filter((c) => !ids.has(c.id));
};

// 在 m 中找从某点开始的最长连续序列（每个值至少 minCount 张，值 <=14），长度 >= minLen
function longestRun(m, minCount, minLen) {
  const vals = sortedVals(m).filter((v) => v <= 14 && m.get(v).length >= minCount);
  let best = [];
  let cur = [];
  for (let i = 0; i < vals.length; i++) {
    if (i > 0 && vals[i] === vals[i - 1] + 1) cur.push(vals[i]);
    else cur = [vals[i]];
    if (cur.length > best.length) best = cur.slice();
  }
  return best.length >= minLen ? best : null;
}

// 贪心拆解 -> 返回手数（combo 数组的列表），每个 combo 是 card 数组
export function planHand(cards) {
  let pool = cards.slice();
  const plan = [];
  let m = group(pool);

  // 火箭
  if (m.has(16) && m.has(17)) {
    const r = [...m.get(16), ...m.get(17)];
    plan.push(r);
    pool = rm(pool, r);
    m = group(pool);
  }
  // 炸弹
  for (const v of sortedVals(m)) {
    if (m.get(v).length === 4) {
      const b = m.get(v).slice();
      plan.push(b);
      pool = rm(pool, b);
    }
  }
  m = group(pool);
  // 顺子（最长优先，>=5）
  for (let run; (run = longestRun(m, 1, 5)); ) {
    const cs = run.map((v) => m.get(v)[0]);
    plan.push(cs);
    pool = rm(pool, cs);
    m = group(pool);
  }
  // 连对（>=3 对）
  for (let run; (run = longestRun(m, 2, 3)); ) {
    const cs = run.flatMap((v) => m.get(v).slice(0, 2));
    plan.push(cs);
    pool = rm(pool, cs);
    m = group(pool);
  }
  // 飞机（连续三张 >=2）
  for (let run; (run = longestRun(m, 3, 2)); ) {
    const cs = run.flatMap((v) => m.get(v).slice(0, 3));
    plan.push(cs);
    pool = rm(pool, cs);
    m = group(pool);
  }

  // 剩余：三张、对子、单张。三张尽量带一张散单（三带一，减少手数）
  m = group(pool);
  const triples = [];
  const pairs = [];
  const singles = [];
  for (const v of sortedVals(m)) {
    const arr = m.get(v).slice();
    while (arr.length >= 3) triples.push(arr.splice(0, 3));
    if (arr.length === 2) pairs.push(arr.splice(0, 2));
    else if (arr.length === 1) singles.push(arr.splice(0, 1));
  }
  // 三带一/二：优先用散单，其次用对子
  for (const t of triples) {
    if (singles.length) t.push(...singles.shift());
    else if (pairs.length) t.push(...pairs.shift());
    plan.push(t);
  }
  for (const p of pairs) plan.push(p);
  for (const s of singles) plan.push(s);

  return plan;
}

// 估计出净手牌所需手数（越小越强）
export function countHands(cards) {
  return planHand(cards).length;
}

// 领牌建议：从拆解里挑「主牌值最小且非炸弹/火箭」的一手；返回 card 数组或 null
export function suggestLead(cards) {
  const plan = planHand(cards);
  let best = null;
  let bestKey = Infinity;
  for (const combo of plan) {
    if (isBombLike(combo)) continue; // 留着炸弹/火箭
    const mainV = comboMain(combo);
    // 偏好：主牌小优先；同等时手数多的（长牌）优先消，避免主动拆 2/王
    const key = mainV + (mainV >= 15 ? 100 : 0) - combo.length * 0.3;
    if (key < bestKey) {
      bestKey = key;
      best = combo;
    }
  }
  return best;
}

function isBombLike(combo) {
  if (combo.length === 2 && combo.every((c) => c.isJoker)) return true; // 火箭
  if (combo.length === 4 && combo.every((c) => c.value === combo[0].value)) return true; // 炸弹
  return false;
}
function comboMain(combo) {
  // 取出现次数最多的牌值作为主牌
  const m = group(combo);
  let main = -1;
  let cnt = 0;
  for (const [v, arr] of m) {
    if (arr.length > cnt || (arr.length === cnt && v > main)) {
      cnt = arr.length;
      main = v;
    }
  }
  return main;
}

export { RANK_VALUE };
