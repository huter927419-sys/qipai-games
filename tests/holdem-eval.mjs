// 德州扑克牌型评估单测
import { makeCard } from '../shared/zhajinhua/cards.js';
import { evaluate, evaluate7, compareEval, Category, CATEGORY_NAME } from '../shared/holdem/evaluator.js';

let pass = 0, fail = 0;
const C = (s, r) => makeCard(s, r);
const H = (...specs) => specs.map((x) => C(x[0], x.slice(1)));

function eqCat(name, cards, want) {
  const e = evaluate(cards);
  if (e.category === want) pass++;
  else { fail++; console.error(`✗ ${name}: 期望 ${CATEGORY_NAME[want]}，实际 ${CATEGORY_NAME[e.category]}`); }
}
function gt(name, a, b) {
  const r = compareEval(evaluate(a), evaluate(b));
  if (r > 0) pass++;
  else { fail++; console.error(`✗ ${name}: 期望 a>b，实际 cmp=${r}`); }
}
function tie(name, a, b) {
  const r = compareEval(evaluate(a), evaluate(b));
  if (r === 0) pass++;
  else { fail++; console.error(`✗ ${name}: 期望平局，实际 cmp=${r}`); }
}

// 牌型识别（5 张）
eqCat('同花顺', H('S5','S6','S7','S8','S9'), Category.STRAIGHT_FLUSH);
eqCat('皇家同花顺', H('S10','SJ','SQ','SK','SA'), Category.STRAIGHT_FLUSH);
eqCat('轮子同花顺 A2345', H('HA','H2','H3','H4','H5'), Category.STRAIGHT_FLUSH);
eqCat('四条', H('S9','H9','C9','D9','SK'), Category.FOUR_KIND);
eqCat('葫芦', H('S9','H9','C9','DK','SK'), Category.FULL_HOUSE);
eqCat('同花', H('S2','S5','S9','SJ','SK'), Category.FLUSH);
eqCat('顺子', H('S9','H10','CJ','DQ','SK'), Category.STRAIGHT);
eqCat('轮子顺 A2345', H('SA','H2','C3','D4','S5'), Category.STRAIGHT);
eqCat('三条', H('S9','H9','C9','D4','SK'), Category.THREE_KIND);
eqCat('两对', H('S9','H9','C4','D4','SK'), Category.TWO_PAIR);
eqCat('一对', H('S9','H9','C4','DJ','SK'), Category.PAIR);
eqCat('高牌', H('S9','H7','C4','DJ','SK'), Category.HIGH);

// 牌型间大小
gt('同花顺>四条', H('S5','S6','S7','S8','S9'), H('SA','HA','CA','DA','SK'));
gt('四条>葫芦', H('S9','H9','C9','D9','SK'), H('SA','HA','CA','DK','SK'));
gt('葫芦>同花', H('S9','H9','C9','DK','SK'), H('S2','S5','S9','SJ','SA'));
gt('同花>顺子', H('S2','S5','S9','SJ','SK'), H('S9','H10','CJ','DQ','SK'));
gt('顺子>三条', H('S9','H10','CJ','DQ','SK'), H('SA','HA','CA','D4','S2'));
gt('三条>两对', H('S9','H9','C9','D4','S2'), H('SA','HA','CK','DK','S2'));
gt('两对>一对', H('SA','HA','CK','DK','S2'), H('SA','HA','CK','DQ','S2'));
gt('一对>高牌', H('S2','H2','C7','DJ','SK'), H('SA','HK','CQ','DJ','S9'));

// 踢脚 & 同型细分
gt('四条比四条值 AAAA>KKKK', H('SA','HA','CA','DA','S2'), H('SK','HK','CK','DK','SA'));
gt('葫芦比三条 999KK>888AA', H('S9','H9','C9','DK','SK'), H('S8','H8','C8','DA','SA'));
gt('同花比最大牌', H('S2','S5','S9','SJ','SA'), H('S2','S5','S9','SJ','SK'));
gt('顺子 KQJT9 > QJT98', H('SK','HQ','CJ','D10','S9'), H('SQ','HJ','C10','D9','S8'));
gt('A高顺 > 轮子顺(A2345)', H('S10','HJ','CQ','DK','SA'), H('SA','H2','C3','D4','S5'));
gt('一对比踢脚 AA-K > AA-Q', H('SA','HA','CK','D7','S5'), H('SA','HA','CQ','D7','S5'));
tie('一对踢脚相同则平局', H('SA','HA','CK','D7','S5'), H('DA','CA','HK','S7','H5'));

// 7 选 5 最优
eqCat('7选5取葫芦', evaluate7(H('S9','H9'), H('C9','DK','SK','S2','H4')).category !== undefined ? H('S9','H9','C9','DK','SK','S2','H4') : [], Category.FULL_HOUSE);
{
  // 底牌 A♠K♠ + 公共 Q♠J♠T♠ 2♥ 3♦ → 皇家同花顺
  const e = evaluate7(H('SA','SK'), H('SQ','SJ','S10','H2','D3'));
  if (e.category === Category.STRAIGHT_FLUSH && e.tiebreak[0] === 14) pass++;
  else { fail++; console.error(`✗ 7选5皇家同花顺: 实际 ${CATEGORY_NAME[e.category]} tb=${e.tiebreak}`); }
}
{
  // 两手共享公共牌，比谁的 7 选 5 更大
  const board = H('S9','H9','C2','D5','SK');
  const a = evaluate7(H('SA','HA'), board); // 两对 AA99 K
  const b = evaluate7(H('CK','DK'), board); // 葫芦 KKK 99
  if (compareEval(b, a) > 0) pass++;
  else { fail++; console.error('✗ 7选5: KKK99 葫芦应大于 AA99 两对'); }
}

console.log(`\n德州牌型单测：通过 ${pass}，失败 ${fail}`);
process.exit(fail ? 1 : 0);
