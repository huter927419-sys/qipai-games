// AI 自对弈仿真：支持按座位配置策略（heuristic / mc），用于量化提升
import { createGame, applyBid, applyDouble, applyPlay, applyPass, Phase } from '../shared/doudizhu/game.js';
import { decideBid, decideDouble, decidePlay, heuristicPlay, buildAIContext, MC } from '../shared/doudizhu/ai.js';

// 基准测速：默认调低预算，命令行可调
MC.rolloutsMid = Number(process.env.MID ?? 160);
MC.rolloutsEnd = Number(process.env.END ?? 360);

function lcg(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff);
}

// policies: { landlord:'mc'|'heuristic', farmer:'mc'|'heuristic' }
function runOne(seed, policies) {
  const rng = lcg(seed);
  let g = createGame([{ name: 'A', isAI: true }, { name: 'B', isAI: true }, { name: 'C', isAI: true }], rng);
  let guard = 0;
  while (g.phase === Phase.BIDDING && guard++ < 20) {
    const seat = g.currentSeat;
    const r = applyBid(g, seat, decideBid(g.players[seat].hand, g.bidding.currentBid));
    if (!r.ok) throw new Error('bid ' + r.reason);
    g = r.state;
  }
  if (g.phase === Phase.BIDDING) return { redeal: true };
  guard = 0;
  while (g.phase === Phase.DOUBLING && guard++ < 10) {
    const seat = g.currentSeat;
    const r = applyDouble(g, seat, decideDouble(g.players[seat].hand, seat === g.landlordSeat));
    if (!r.ok) throw new Error('double ' + r.reason);
    g = r.state;
  }
  if (g.phase !== Phase.PLAYING) return { redeal: true };

  guard = 0;
  while (g.phase === Phase.PLAYING && guard++ < 600) {
    const seat = g.currentSeat;
    const ctx = buildAIContext(g, seat);
    const pol = seat === g.landlordSeat ? policies.landlord : policies.farmer;
    const dec = pol === 'mc' ? decidePlay(ctx) : heuristicPlay(ctx);
    let r;
    if (dec.action === 'play') r = applyPlay(g, seat, dec.cards);
    else r = applyPass(g, seat);
    if (!r.ok) {
      if (ctx.toBeat === null) {
        const c = [...g.players[seat].hand].sort((a, b) => a.value - b.value)[0];
        r = applyPlay(g, seat, [c]);
      } else r = applyPass(g, seat);
      if (!r.ok) throw new Error('move fail seat' + seat + ' ' + r.reason);
    }
    g = r.state;
  }
  return { winner: g.winner };
}

function scenario(name, policies, n, seed0) {
  const t0 = Date.now();
  let ll = 0, fm = 0, redeals = 0, total = 0;
  for (let i = 0; i < n; i++) {
    const r = runOne(seed0 + i * 7919 + 13, policies);
    if (r.redeal) { redeals++; continue; }
    total++;
    if (r.winner === 'landlord') ll++; else fm++;
  }
  const ms = Date.now() - t0;
  console.log(
    `${name.padEnd(34)} 局数 ${total}  地主胜 ${((ll / total) * 100).toFixed(0)}%  农民胜 ${((fm / total) * 100).toFixed(0)}%  (${ms}ms, ${(ms / total).toFixed(0)}ms/局)`
  );
  return { ll, fm, total };
}

const N = Number(process.env.N ?? 60);
console.log(`== AI 对弈仿真 (N=${N}, MC预算 mid=${MC.rolloutsMid}/end=${MC.rolloutsEnd}) ==\n`);
console.log('【自对弈：胜率越接近真实(地主~略占优)越好】');
scenario('全启发式 (baseline)', { landlord: 'heuristic', farmer: 'heuristic' }, N, 1000);
scenario('全蒙特卡洛 (new)', { landlord: 'mc', farmer: 'mc' }, N, 1000);
console.log('\n【对抗：固定一方启发式，看另一方上 MC 是否更强】');
scenario('地主MC vs 农民启发式', { landlord: 'mc', farmer: 'heuristic' }, N, 2000);
scenario('地主启发式 vs 农民MC', { landlord: 'heuristic', farmer: 'mc' }, N, 2000);
