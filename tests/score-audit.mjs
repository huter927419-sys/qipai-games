// 记分准确性 + 身份持久化审计：
// 1) 每局 deltas 零和；2) 服务端累计积分 == 各局之和；3) 断线重连按 playerId 恢复积分。
process.env.AI_WORKERS = '0';
process.env.AI_DELAY = '8';
process.env.PORT = '8799';
import WebSocket from 'ws';
import { enumerateLeads, enumerateBeats } from '../shared/doudizhu/moves.js';
import { rmSync } from 'node:fs';
// 用干净的档案库
try { ['qipai.db','qipai.db-wal','qipai.db-shm'].forEach(n=>{try{rmSync(new URL('../server/data/'+n,import.meta.url),{force:true})}catch{}}); } catch {}
await import('../server/index.js');
await new Promise((r) => setTimeout(r, 300));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PLAYER_ID = 'audit-player-fixed-001';

function makeClient(playerId, name) {
  const ws = new WebSocket('ws://localhost:8799/ws');
  const c = { ws, seat: null, roomId: null, profile: null, pending: null, lastResult: null };
  const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
  c.send = send;
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'profile') c.profile = m.profile;
    if (m.t === 'joined') { c.seat = m.seat; c.roomId = m.roomId; }
    if (m.t === 'state') {
      const v = m.view;
      if (v.phase === 'bidding' && v.currentSeat === c.seat) send({ t: 'bid', value: v.bidding.currentBid < 1 ? 1 : 0 });
      else if (v.phase === 'doubling' && v.currentSeat === c.seat) send({ t: 'double', choice: 'none' });
      else if (v.phase === 'playing' && v.currentSeat === c.seat) {
        const hand = v.players[c.seat].hand;
        const toBeat = v.lastPlay && v.controlSeat !== c.seat ? v.lastPlay.combo : null;
        const moves = toBeat ? enumerateBeats(hand, toBeat) : enumerateLeads(hand);
        if (moves.length) { moves.sort((a, b) => a.combo.mainValue - b.combo.mainValue); send({ t: 'play', cardIds: moves[0].cards.map((x) => x.id) }); }
        else send({ t: 'pass' });
      }
      if (v.phase === 'finished' && c.pending) {
        const p = c.pending; c.pending = null;
        c.lastResult = v.result;
        p({ deltas: v.result.deltas, mySeat: c.seat });
      }
    }
  });
  return new Promise((res) => ws.on('open', () => { send({ t: 'hello', name, playerId }); setTimeout(() => res(c), 150); }));
}

function playOneGame(c) {
  return new Promise((resolve) => {
    c.pending = resolve;
    c.send({ t: 'createRoom', name: '审计房' });
    setTimeout(() => c.send({ t: 'start' }), 250);
  });
}

let pass = 0, fail = 0;
const ok = (n, cond) => { cond ? pass++ : fail++; console.log((cond ? '✓ ' : '✗ ') + n); };

const c = await makeClient(PLAYER_ID, '审计员');
const GAMES = 6;
let sumMyDelta = 0;
for (let i = 0; i < GAMES; i++) {
  const r = await playOneGame(c);
  const zero = r.deltas.reduce((a, b) => a + b, 0);
  ok(`第${i + 1}局 三家 deltas 零和 (=${zero})`, zero === 0);
  sumMyDelta += r.deltas[r.mySeat];
  await sleep(150); // 等 profile 推送
  ok(`第${i + 1}局 服务端累计 == 各局之和 (server=${c.profile?.score}, sum=${sumMyDelta})`, c.profile?.score === sumMyDelta);
}
const finalScore = c.profile.score;
const finalGames = c.profile.games;
console.log(`\n累计：积分 ${finalScore}，局数 ${finalGames}`);
ok('局数累计正确', finalGames === GAMES);

// 断线重连：同 playerId 恢复积分
c.ws.close();
await sleep(200);
const c2 = await makeClient(PLAYER_ID, '审计员');
await sleep(200);
ok(`断线重连(同 playerId) 恢复积分 ${finalScore}`, c2.profile?.score === finalScore && c2.profile?.games === finalGames);

// 新身份：全新档案，积分为 0
const c3 = await makeClient('a-brand-new-id-xyz', '新人');
await sleep(200);
ok('全新 playerId 档案积分为 0', c3.profile?.score === 0 && c3.profile?.games === 0);

console.log(`\n通过 ${pass}  失败 ${fail}`);
process.exit(fail ? 1 : 0);
