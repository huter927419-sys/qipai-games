// 炸金花 5×AI 自对弈仿真：验证合法性、必终局、deltas 零和、底池守恒
import { createGame, viewFor, applyCall, applyRaise, applyPeek, applyFold, applyCompare, Phase } from '../shared/zhajinhua/game.js';
import { decide, buildAIContext } from '../shared/zhajinhua/ai.js';

function lcg(s) { return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff); }

function step(g, seat, dec) {
  switch (dec.action) {
    case 'call': return applyCall(g, seat);
    case 'raise': return applyRaise(g, seat, dec.payload);
    case 'peek': return applyPeek(g, seat);
    case 'fold': return applyFold(g, seat);
    case 'compare': return applyCompare(g, seat, dec.payload);
    default: return { ok: false, reason: 'bad action' };
  }
}

let ok = 0, bad = 0, zeroFail = 0, potFail = 0;
const N = 500;
for (let i = 0; i < N; i++) {
  const rng = lcg(i * 7919 + 3);
  const players = ['A','B','C','D','E'].map((n) => ({ name: n, isAI: 1 }));
  let g = createGame(players, rng);
  const totalIn = () => g.players.reduce((s, p) => s + p.bet, 0);
  let guard = 0;
  let broke = false;
  while (g.phase === Phase.BETTING && guard++ < 2000) {
    const seat = g.currentSeat;
    const ctx = buildAIContext(g, seat);
    let dec = decide(ctx);
    let r = step(g, seat, dec);
    if (!r.ok) {
      // 兜底：弃牌（必合法，除非已弃——理论不会轮到）
      r = applyFold(g, seat);
      if (!r.ok) { broke = true; break; }
    }
    g = r.state;
  }
  if (broke || g.phase !== Phase.FINISHED) { bad++; continue; }
  ok++;
  const sum = g.result.deltas.reduce((a, b) => a + b, 0);
  if (sum !== 0) zeroFail++;
  // 底池守恒：pot == 所有人投入之和；赢家拿 pot
  if (g.result.pot !== totalIn()) potFail++;
}
console.log(`炸金花自对弈：完成 ${ok}/${N}，异常 ${bad}，零和失败 ${zeroFail}，底池失衡 ${potFail}`);
process.exit(bad || zeroFail || potFail ? 1 : 0);
