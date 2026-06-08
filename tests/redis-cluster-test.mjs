// Redis 多节点协调测试：起两个真实服务进程（同一 Redis），验证跨节点协调
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import Redis from 'ioredis';

const REDIS_URL = 'redis://localhost:6379';
const r = new Redis(REDIS_URL);
await r.flushall(); // 干净状态
await r.quit();

const base = { ...process.env, REDIS_URL, AI_WORKERS: '0', AI_DELAY: '20' };
const procs = [];
function startNode(port, nodeId) {
  const p = spawn('node', ['server/index.js'], { env: { ...base, PORT: String(port), NODE_ID: nodeId }, stdio: 'ignore' });
  procs.push(p);
  return p;
}
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
async function waitReady(port) {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://localhost:${port}/health`);
      const j = await res.json();
      if (j.ok) return j;
    } catch {}
    await sleep(150);
  }
  throw new Error('node ' + port + ' 未就绪');
}

startNode(8810, 'nodeA');
startNode(8811, 'nodeB');
const ha = await waitReady(8810);
const hb = await waitReady(8811);
console.log(`节点A: ${ha.backend}/${ha.node}　节点B: ${hb.backend}/${hb.node}\n`);

function client(port, playerId, name) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const c = { ws, msgs: [], kicked: false, rooms: [] };
  c.send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    c.msgs.push(m);
    if (m.t === 'kicked') c.kicked = true;
    if (m.t === 'rooms') c.rooms = m.rooms;
    if (m.t === 'joined') c.roomId = m.roomId;
    if (m.t === 'error') c.lastError = m.msg;
  });
  return new Promise((res) => ws.on('open', () => { c.send({ t: 'hello', name, playerId }); setTimeout(() => res(c), 200); }));
}
const lastErr = (c) => [...c.msgs].reverse().find((m) => m.t === 'error')?.msg;

let pass = 0, fail = 0;
const ok = (n, cond) => { cond ? pass++ : fail++; console.log((cond ? '✓ ' : '✗ ') + n); };

// 1) 全局大厅：A 建房，B 能看到
const A = await client(8810, 'pid-A', '甲');
A.send({ t: 'createRoom', name: 'A节点的房' });
await sleep(400);
const B = await client(8811, 'pid-B', '乙');
B.send({ t: 'listRooms' });
await sleep(400);
ok('全局大厅：B 看到 A 节点创建的房间', B.rooms.some((x) => x.name === 'A节点的房'));

// 2) 跨节点顶号：同 playerId 先连 A 再连 B，A 被踢
const X1 = await client(8810, 'pid-X', '丙');
await sleep(300);
const X2 = await client(8811, 'pid-X', '丙');
await sleep(500);
ok('跨节点顶号：X 在 A 的连接被踢', X1.kicked === true);
ok('跨节点顶号：X 在 B 接管（未被踢）', X2.kicked === false);

// 3) 跨节点单牌局：甲在 A 已有房，用同 pid 连 B 再建房被拒
const A2 = await client(8811, 'pid-A', '甲');
await sleep(300);
A2.send({ t: 'createRoom', name: '想再开' });
await sleep(400);
ok('跨节点单牌局：已在A的牌局，连B建房被拒', lastErr(A2) && lastErr(A2).includes('牌局'));

console.log(`\n通过 ${pass}  失败 ${fail}`);
procs.forEach((p) => p.kill());
const r2 = new Redis(REDIS_URL);
await r2.flushall();
await r2.quit();
process.exit(fail ? 1 : 0);
