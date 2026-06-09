// 炸金花 牌型评估与比较单测
import { makeCard } from '../shared/zhajinhua/cards.js';
import { evaluateHand, compareHands, Category, CATEGORY_NAME } from '../shared/zhajinhua/rules.js';

let pass = 0, fail = 0;
const C = (s, r) => makeCard(s, r);
function eq(name, got, want) {
  if (got === want) { pass++; }
  else { fail++; console.error(`✗ ${name}: 期望 ${want}，实际 ${got}`); }
}
// a 应当 > b
function gt(name, a, b) {
  const r = compareHands(a, b);
  if (r > 0) pass++;
  else { fail++; console.error(`✗ ${name}: 期望 a>b，实际 cmp=${r}`); }
}

// 牌型识别
eq('豹子 AAA', evaluateHand([C('S','A'),C('H','A'),C('C','A')]).category, Category.BAOZI);
eq('顺金 H 5-6-7', evaluateHand([C('H','5'),C('H','6'),C('H','7')]).category, Category.STRAIGHT_FLUSH);
eq('金花 S 2-9-K', evaluateHand([C('S','2'),C('S','9'),C('S','K')]).category, Category.FLUSH);
eq('顺子 杂花 9-10-J', evaluateHand([C('S','9'),C('H','10'),C('C','J')]).category, Category.STRAIGHT);
eq('对子 8-8-3', evaluateHand([C('S','8'),C('H','8'),C('C','3')]).category, Category.PAIR);
eq('高牌 A-9-5', evaluateHand([C('S','A'),C('H','9'),C('C','5')]).category, Category.HIGH);
// A-2-3 视为最小顺子
eq('A23 是顺子', evaluateHand([C('S','A'),C('H','2'),C('C','3')]).category, Category.STRAIGHT);
// Q-K-A 是最大顺子
eq('QKA 是顺子', evaluateHand([C('S','Q'),C('H','K'),C('C','A')]).category, Category.STRAIGHT);

// 牌型间大小
gt('豹子 > 顺金', [C('S','3'),C('H','3'),C('C','3')], [C('H','5'),C('H','6'),C('H','7')]);
gt('顺金 > 金花', [C('H','5'),C('H','6'),C('H','7')], [C('S','2'),C('S','9'),C('S','K')]);
gt('金花 > 顺子', [C('S','2'),C('S','9'),C('S','K')], [C('S','9'),C('H','10'),C('C','J')]);
gt('顺子 > 对子', [C('S','9'),C('H','10'),C('C','J')], [C('S','8'),C('H','8'),C('C','3')]);
gt('对子 > 高牌', [C('S','8'),C('H','8'),C('C','3')], [C('S','A'),C('H','9'),C('C','5')]);

// 同型比较
gt('豹子 AAA > KKK', [C('S','A'),C('H','A'),C('C','A')], [C('S','K'),C('H','K'),C('C','K')]);
gt('QKA顺 > A23顺(最小)', [C('S','Q'),C('H','K'),C('C','A')], [C('S','A'),C('H','2'),C('C','3')]);
gt('顺子 同代表值无关花色, 678>567', [C('S','6'),C('H','7'),C('C','8')], [C('S','5'),C('H','6'),C('C','7')]);
gt('对子 KK > 88(比对子值)', [C('S','K'),C('H','K'),C('C','2')], [C('S','8'),C('H','8'),C('C','A')]);
gt('对子 同对比单张 99A > 99K', [C('S','9'),C('H','9'),C('C','A')], [C('S','9'),C('D','9'),C('C','K')]);
gt('高牌 比次牌 AK5 > AQ9', [C('S','A'),C('H','K'),C('C','5')], [C('S','A'),C('H','Q'),C('C','9')]);
gt('金花 比最大牌 同花K..>同花Q..', [C('S','K'),C('S','5'),C('S','3')], [C('S','Q'),C('S','J'),C('S','2')]);

console.log(`\n炸金花牌型单测：通过 ${pass}，失败 ${fail}`);
process.exit(fail ? 1 : 0);
