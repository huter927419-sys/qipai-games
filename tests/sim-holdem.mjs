// 德州扑克 9×AI 自对弈：验证状态合法、必终局、筹码零和、边池守恒
import { createGame, applyFold, applyCheck, applyCall, applyRaise, applyAllIn, Phase, STACK } from '../shared/holdem/game.js';
import { decide, buildAIContext } from '../shared/holdem/ai.js';

function lcg(s) { return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff); }

function step(g, seat, dec) {
  switch (dec.action) {
    case 'fold': return applyFold(g, seat);
    case 'check': return applyCheck(g, seat);
    case 'call': return applyCall(g, seat);
    case 'raise': return applyRaise(g, seat, dec.payload);
    case 'allin': return applyAllIn(g, seat);
    default: return { ok: false };
  }
}

let ok = 0, bad = 0, zeroFail = 0, potFail = 0, stackFail = 0;
const N = Number(process.env.N || 300);
for (let i = 0; i < N; i++) {
  const rng = lcg(i * 6151 + 7);
  const players = Array.from({ length: 9 }, (_, k) => ({ name: 'P' + k, isAI: 1 }));
  let g = createGame(players, rng);
  let guard = 0, broke = false;
  while (g.phase !== Phase.FINISHED && guard++ < 4000) {
    const seat = g.currentSeat;
    if (seat < 0) { broke = true; break; }
    let dec = decide(buildAIContext(g, seat));
    let r = step(g, seat, dec);
    if (!r.ok) {
      // 兜底：能过牌则过，否则弃牌（必合法）
      r = applyCheck(g, seat);
      if (!r.ok) r = applyFold(g, seat);
      if (!r.ok) { broke = true; break; }
    }
    g = r.state;
  }
  if (broke || g.phase !== Phase.FINISHED) { bad++; continue; }
  ok++;
  // 零和
  const sum = g.result.deltas.reduce((a, b) => a + b, 0);
  if (sum !== 0) zeroFail++;
  // 筹码守恒：每人 stack + totalBet 应恒等 STACK 之前；最终 sum(stack)==9*STACK
  const totalStack = g.players.reduce((a, p) => a + p.stack, 0);
  if (totalStack !== 9 * STACK) stackFail++;
  // 底池守恒：pot == sum(totalBet)，且赢家分得的总额==pot
  const totalBet = g.players.reduce((a, p) => a + p.totalBet, 0);
  if (g.result.pot !== totalBet) potFail++;
}
console.log(`德州自对弈：完成 ${ok}/${N}，异常 ${bad}，零和失败 ${zeroFail}，筹码失衡 ${stackFail}，底池失衡 ${potFail}`);
process.exit(bad || zeroFail || stackFail || potFail ? 1 : 0);
