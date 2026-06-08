// 精确残局求解：地主在【持有出牌权】时，能否必胜。
// 最坏情形模型：两位农民「共享」全部未知牌、协同最优地阻止地主 —— 这是地主能力的可靠下界：
// 若地主能赢过这个握有全部牌、每轮可两手的「超级对手」，则现实中必胜。
// 仅用于「证明必胜并给出必胜手」；证不出时返回 null，交回蒙特卡洛。
import { parseCombo, canBeat, ComboType } from './rules.js';
import { enumerateLeads, enumerateBeats } from './moves.js';
import { removeCards } from './cards.js';

// 座位：0=地主, 1=农民甲, 2=农民乙；出牌顺序 0→1→2→0；农民共享一副牌池
const NODE_BUDGET = 60000; // 节点上限
const TIME_CAP_MS = 60; // 墙钟上限，超时即放弃精确解，回退 MC（保证不阻塞事件循环）

export function solveLandlordWin(myHand, oppPool) {
  // 仅处理规模可控的残局
  if (myHand.length > 9 || oppPool.length > 13) return null;

  const memo = new Map();
  let nodes = 0;
  let aborted = false;
  const deadline = Date.now() + TIME_CAP_MS;

  // 状态：me(地主牌), opp(农民共享牌), turn(0/1/2), control(0/1/2), last(combo|null), passes
  function comboKey(c) {
    return c ? c.type + ':' + c.mainValue + ':' + c.length : 'L';
  }
  function countsKey(cards) {
    const v = new Array(18).fill(0); // 索引 3..17
    for (const c of cards) v[c.value]++;
    return v.join('');
  }

  // 返回：地主能否从此状态必胜
  function win(me, opp, turn, control, last, passes) {
    if (++nodes > NODE_BUDGET || (nodes & 2047) === 0 && Date.now() > deadline) {
      aborted = true;
      return false;
    }
    const key = turn + '|' + control + '|' + passes + '|' + comboKey(last) + '|' + countsKey(me) + '#' + countsKey(opp);
    if (memo.has(key)) return memo.get(key);

    let result;
    if (turn === 0) {
      // 地主行动（极大化）
      const leading = control === 0 || !last;
      const moves = leading ? enumerateLeads(me) : enumerateBeats(me, last);
      result = false;
      // 先试能直接打空的手，快速命中必胜
      const ordered = orderMoves(moves, me.length);
      for (const mv of ordered) {
        const nme = removeCards(me, mv.cards);
        if (nme.length === 0) { result = true; break; } // 地主出完即胜
        if (win(nme, opp, 1, 0, mv.combo, 0)) { result = true; break; }
      }
      // 地主跟牌时还可选择「过」
      if (!result && !leading) {
        if (advancePass(me, opp, 0, control, last, passes)) result = true;
      }
    } else {
      // 农民行动（极小化：只要存在一步让地主输，地主就不必胜）
      const seat = turn;
      const leading = control === seat || !last;
      const moves = leading ? enumerateLeads(opp) : enumerateBeats(opp, last);
      result = true; // 除非农民找到反例
      for (const mv of moves) {
        const nopp = removeCards(opp, mv.cards);
        if (nopp.length === 0) { result = false; break; } // 农民出完 -> 地主输
        if (!win(me, nopp, (seat + 1) % 3, seat, mv.combo, 0)) { result = false; break; }
      }
      // 农民跟牌时可「过」
      if (result && !leading) {
        if (!advancePass(me, opp, seat, control, last, passes)) result = false;
      }
    }
    memo.set(key, result);
    return result;
  }

  // 处理「过牌」后的状态推进
  function advancePass(me, opp, seat, control, last, passes) {
    const np = passes + 1;
    if (np >= 2) {
      // 两家过 -> 控制权回到 control，重新领出
      return win(me, opp, control, control, null, 0);
    }
    return win(me, opp, (seat + 1) % 3, control, last, np);
  }

  // 顶层：地主领出，找一手必胜
  const leads = orderMoves(enumerateLeads(myHand), myHand.length);
  for (const mv of leads) {
    const nme = removeCards(myHand, mv.cards);
    if (nme.length === 0) return { action: 'play', cards: mv.cards }; // 一手清空
    if (win(nme, oppPool, 1, 0, mv.combo, 0)) {
      return { action: 'play', cards: mv.cards };
    }
    if (aborted) return null; // 预算耗尽，放弃精确解
  }
  return null;
}

// 出牌排序：优先尝试更可能制胜的手（长牌/能减少手数），便于尽早命中必胜剪枝
function orderMoves(moves, handLen) {
  return moves.slice().sort((a, b) => {
    // 先大牌型（炸弹/火箭）压制，再长组合，再主牌大小
    const wa = weight(a.combo), wb = weight(b.combo);
    if (wa !== wb) return wb - wa;
    if (a.combo.length !== b.combo.length) return b.combo.length - a.combo.length;
    return a.combo.mainValue - b.combo.mainValue;
  });
}
function weight(c) {
  if (c.type === ComboType.ROCKET) return 3;
  if (c.type === ComboType.BOMB) return 2;
  return 1;
}
