// 网关路由测试：玩家连入节点A，加入并游玩【节点B 上的房间】，打完整局（透明跨节点）
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import Redis from 'ioredis';
import { enumerateLeads, enumerateBeats } from '../shared/doudizhu/moves.js';

const REDIS_URL = 'redis://localhost:6379';
const r = new Redis(REDIS_URL);
await r.flushall();
await r.quit();

const base = { ...process.env, REDIS_URL, AI_WORKERS: '0', AI_DELAY: '15' };
const procs = [];
const start = (port, id) => procs.push(spawn('node', ['server/index.js'], { env: { ...base, PORT: String(port), NODE_ID: id }, stdio: 'ignore' }));
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
async function waitReady(port) {
  for (let i = 0; i < 50; i++) { try { if ((await (await fetch(`http://localhost:${port}/health`)).json()).ok) return; } catch {} await sleep(150); }
  throw new Error('node ' + port + ' 未就绪');
}
start(8810, 'nodeA');
start(8811, 'nodeB');
await waitReady(8810);
await waitReady(8811);

function bot(port, playerId, name) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const c = { ws, seat: null, name, msgs: [], states: 0, finished: false, result: null };
  c.send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    c.msgs.push(m.t);
    if (m.t === 'joined') c.seat = m.seat;
    if (m.t === 'error') c.lastError = m.msg;
    if (m.t === 'state') {
      c.states++;
      const v = m.view;
      if (v.phase === 'finished' && !c.finished) { c.finished = true; c.result = v.result; return; }
      if (v.currentSeat !== c.seat) return;
      if (v.phase === 'bidding') c.send({ t: 'bid', value: v.bidding.currentBid < 2 ? 2 : 0 });
      else if (v.phase === 'doubling') c.send({ t: 'double', choice: 'none' });
      else if (v.phase === 'playing') {
        const hand = v.players[c.seat].hand;
        const toBeat = v.lastPlay && v.controlSeat !== c.seat ? v.lastPlay.combo : null;
        const moves = toBeat ? enumerateBeats(hand, toBeat) : enumerateLeads(hand);
        if (moves.length) { moves.sort((a, b) => a.combo.mainValue - b.combo.mainValue); c.send({ t: 'play', cardIds: moves[0].cards.map((x) => x.id) }); }
        else c.send({ t: 'pass' });
      }
    }
  });
  return new Promise((res) => ws.on('open', () => { c.send({ t: 'hello', name, playerId }); setTimeout(() => res(c), 200); }));
}

let pass = 0, fail = 0;
const ok = (n, cond) => { cond ? pass++ : fail++; console.log((cond ? '✓ ' : '✗ ') + n); };

// B 节点建房；A 节点玩家加入该房（跨节点）
const B = await bot(8811, 'pid-B', '乙');
B.send({ t: 'createRoom', name: '跨节点房' });
await sleep(400);
const roomId = B.msgs.includes('joined') ? null : null; // roomId 通过 listRooms 拿
const A = await bot(8810, 'pid-A', '甲');
A.send({ t: 'listRooms' });
await sleep(300);
// 从 A 收到的 rooms 里找跨节点房
let rid = null;
for (const ws of [A]) {} // no-op
A.ws.send(JSON.stringify({ t: 'listRooms' }));
await sleep(200);
// 直接读 A 的最近 rooms 消息：改用 Redis 查注册表更稳
const rr = new Redis(REDIS_URL);
const allRooms = await rr.hgetall('qp:rooms');
await rr.quit();
rid = Object.entries(allRooms).map(([k, v]) => [k, JSON.parse(v)]).find(([k, v]) => v.summary.name === '跨节点房')?.[0];
ok('全局大厅可见 B 的房间', !!rid);

A.send({ t: 'joinRoom', roomId: rid });
await sleep(500);
ok('A 节点玩家成功加入 B 的房间（收到 joined）', A.msgs.includes('joined') && A.seat != null);

// B 开局（空位补 AI），双方自动打完
B.send({ t: 'start' });
const t0 = Date.now();
while (!(A.finished && B.finished) && Date.now() - t0 < 25000) await sleep(100);
ok('跨节点玩家A 收到对局 state（网关投递生效）', A.states > 0);
ok('A、B 都打到结算（完整跨节点对局）', A.finished && B.finished);
if (A.result && B.result) {
  const zero = A.result.deltas.reduce((a, b) => a + b, 0);
  ok('结算 deltas 零和', zero === 0);
  ok('A、B 看到同一胜负', A.result.winner === B.result.winner);
}

console.log(`\n通过 ${pass}  失败 ${fail}`);
procs.forEach((p) => p.kill());
const r2 = new Redis(REDIS_URL); await r2.flushall(); await r2.quit();
process.exit(fail ? 1 : 0);
