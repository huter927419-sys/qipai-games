import { makeCard, createDeck, deal } from '../shared/doudizhu/cards.js';
import { parseCombo, canBeat, ComboType, comboTypeName } from '../shared/doudizhu/rules.js';
import { enumerateLeads, enumerateBeats } from '../shared/doudizhu/moves.js';

const C = (suit, rank) => makeCard(suit, rank);
const J = (v) => v===16?{id:'joker-small',suit:null,rank:'x',value:16,label:'小王',isJoker:true}:{id:'joker-big',suit:null,rank:'X',value:17,label:'大王',isJoker:true};
let pass=0, fail=0;
function eq(name, got, want){ if(got===want){pass++;} else {fail++; console.log('FAIL',name,'got',got,'want',want);} }

// 牌型识别
eq('单张', parseCombo([C('S','3')]).type, ComboType.SINGLE);
eq('对子', parseCombo([C('S','5'),C('H','5')]).type, ComboType.PAIR);
eq('三张', parseCombo([C('S','7'),C('H','7'),C('C','7')]).type, ComboType.TRIPLE);
eq('三带一', parseCombo([C('S','7'),C('H','7'),C('C','7'),C('S','3')]).type, ComboType.TRIPLE_SINGLE);
eq('三带二', parseCombo([C('S','7'),C('H','7'),C('C','7'),C('S','3'),C('H','3')]).type, ComboType.TRIPLE_PAIR);
eq('炸弹', parseCombo([C('S','9'),C('H','9'),C('C','9'),C('D','9')]).type, ComboType.BOMB);
eq('王炸', parseCombo([J(16),J(17)]).type, ComboType.ROCKET);
eq('顺子5', parseCombo(['3','4','5','6','7'].map(r=>C('S',r))).type, ComboType.STRAIGHT);
eq('顺子含2非法', parseCombo(['J','Q','K','A','2'].map(r=>C('S',r))).type, ComboType.INVALID);
eq('连对', parseCombo([C('S','3'),C('H','3'),C('S','4'),C('H','4'),C('S','5'),C('H','5')]).type, ComboType.DOUBLE_STRAIGHT);
eq('飞机纯', parseCombo([C('S','5'),C('H','5'),C('C','5'),C('S','6'),C('H','6'),C('C','6')]).type, ComboType.AIRPLANE);
eq('飞机带单', parseCombo([C('S','5'),C('H','5'),C('C','5'),C('S','6'),C('H','6'),C('C','6'),C('S','3'),C('S','4')]).type, ComboType.AIRPLANE_SINGLE);
eq('飞机带对', parseCombo([C('S','5'),C('H','5'),C('C','5'),C('S','6'),C('H','6'),C('C','6'),C('S','3'),C('H','3'),C('S','4'),C('H','4')]).type, ComboType.AIRPLANE_PAIR);
eq('四带二', parseCombo([C('S','8'),C('H','8'),C('C','8'),C('D','8'),C('S','3'),C('S','4')]).type, ComboType.FOUR_TWO);

// 比较
const t = (a)=>parseCombo(a);
eq('炸压三带一', canBeat(t([C('S','9'),C('H','9'),C('C','9'),C('D','9')]), t([C('S','7'),C('H','7'),C('C','7'),C('S','3')])), true);
eq('王炸压炸弹', canBeat(t([J(16),J(17)]), t([C('S','9'),C('H','9'),C('C','9'),C('D','9')])), true);
eq('大单压小单', canBeat(t([C('S','K')]), t([C('S','9')])), true);
eq('小单不压大单', canBeat(t([C('S','5')]), t([C('S','9')])), false);
eq('不同型不能压', canBeat(t([C('S','5'),C('H','5')]), t([C('S','9')])), false);

// 枚举
const hand = ['3','4','5','6','7'].map(r=>C('S',r));
const leads = enumerateLeads(hand);
eq('5连枚举出顺子', leads.some(m=>m.combo.type===ComboType.STRAIGHT && m.combo.length===5), true);
const beats = enumerateBeats(hand, t([C('H','4')]));
eq('能压4的单张存在', beats.length>0, true);
eq('压4的都比4大', beats.every(m=>m.combo.mainValue>4), true);

// 发牌
const d = deal();
eq('三家手牌17', d.hands.every(h=>h.length===17), true);
eq('底牌3', d.bottom.length, 3);
eq('总54', d.hands.flat().length + d.bottom.length, 54);

console.log(`\n通过 ${pass}，失败 ${fail}`);
process.exit(fail?1:0);
