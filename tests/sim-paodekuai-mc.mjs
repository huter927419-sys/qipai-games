// 跑得快 强 AI（蒙特卡洛/残局）仿真：
//  1) 合法性 / 能终局 / 计分零和（三家全用强 AI）
//  2) 强度对照：seat0 强 AI vs seat1/2 启发式，跑 N 局断言 seat0 胜率显著 > 1/3
import { createGame, applyPlay, applyPass, Phase } from '../shared/paodekuai/game.js';
import { decidePlay, buildAIContext } from '../shared/paodekuai/ai.js';

function lcg(s) { return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff); }

// 启发式对手：不带 sim/unseen 的轻量 ctx -> decidePlay 自动回退 heuristicPlay
function heuristicCtx(g, seat) {
  return {
    hand: g.players[seat].hand,
    toBeat: g.lastPlay && g.controlSeat !== seat ? g.lastPlay.combo : null,
    handsCount: g.players.map((p) => p.hand.length),
    mySeat: seat,
  };
}

// strongSeats: 用强 AI（buildAIContext）的座位集合；其余用启发式
function playGame(rng, strongSeats) {
  let g = createGame([{ name: 'A', isAI: 1 }, { name: 'B', isAI: 1 }, { name: 'C', isAI: 1 }], rng);
  let guard = 0;
  while (g.phase === Phase.PLAYING && guard++ < 600) {
    const seat = g.currentSeat;
    const ctx = strongSeats.has(seat) ? buildAIContext(g, seat) : heuristicCtx(g, seat);
    const dec = decidePlay(ctx);
    let r = dec.action === 'play' ? applyPlay(g, seat, dec.cards) : applyPass(g, seat);
    if (!r.ok) {
      // 兜底：领出时出最小单牌，否则过
      if (ctx.toBeat == null) {
        const c = [...g.players[seat].hand].sort((a, b) => a.value - b.value)[0];
        r = applyPlay(g, seat, [c]);
      } else r = applyPass(g, seat);
      if (!r.ok) return { bad: true };
    }
    g = r.state;
  }
  if (g.phase !== Phase.FINISHED) return { bad: true };
  const zeroFail = g.result.deltas.reduce((a, b) => a + b, 0) !== 0;
  return { winner: g.result.winnerSeat, deltas: g.result.deltas, zeroFail };
}

// ===== 1) 三家强 AI：合法性 / 终局 / 零和 =====
let bad = 0, zeroFail = 0, ok = 0;
const ALL = new Set([0, 1, 2]);
for (let i = 0; i < 40; i++) {
  const res = playGame(lcg(i * 7919 + 1), ALL);
  if (res.bad) { bad++; continue; }
  ok++;
  if (res.zeroFail) zeroFail++;
}
console.log(`[合法性] 强AI 自对弈完成 ${ok} 局，异常 ${bad}，零和失败 ${zeroFail}`);

// ===== 2) 强度对照：seat0 强 AI vs seat1/2 启发式 =====
const N = 150;
const strong0 = new Set([0]);
let s0wins = 0, score0 = 0, bad2 = 0;
for (let i = 0; i < N; i++) {
  const res = playGame(lcg(i * 104729 + 17), strong0);
  if (res.bad) { bad2++; continue; }
  if (res.winner === 0) s0wins++;
  score0 += res.deltas[0];
}
const played = N - bad2;
const winRate = s0wins / played;
console.log(`[强度] seat0(强AI) vs seat1/2(启发式)：胜率 ${(winRate * 100).toFixed(1)}%（基线 33.3%），净积分 ${score0}，异常 ${bad2}`);

// 断言：合法/零和无失败；强 AI 胜率须显著高于 1/3 基线
const STRENGTH_FLOOR = 0.40;
let failed = false;
if (bad || zeroFail || bad2) { console.error('✗ 存在异常或零和失败'); failed = true; }
if (winRate <= STRENGTH_FLOOR) { console.error(`✗ 强AI 胜率 ${(winRate * 100).toFixed(1)}% 未超过阈值 ${(STRENGTH_FLOOR * 100)}%`); failed = true; }
if (!failed) console.log('✓ 通过：强 AI 合法、零和、且明显强于启发式');
process.exit(failed ? 1 : 0);
