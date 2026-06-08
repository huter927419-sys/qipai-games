// 会话/牌局约束审计：单牌局、顶号(单会话)、断线重连恢复、不同用户并存
process.env.AI_WORKERS = '0';
process.env.AI_DELAY = '10';
process.env.PORT = '8801';
import WebSocket from 'ws';
import { rmSync } from 'node:fs';
try { ['qipai.db','qipai.db-wal','qipai.db-shm'].forEach(n=>{try{rmSync(new URL('../server/data/'+n,import.meta.url),{force:true})}catch{}}); } catch {}
await import('../server/index.js');
await new Promise((r) => setTimeout(r, 300));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? '✓ ' : '✗ ') + n); };

function client(playerId, name) {
  const ws = new WebSocket('ws://localhost:8801/ws');
  const c = { ws, msgs: [], roomId: null, seat: null, kicked: false };
  c.send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    c.msgs.push(m);
    if (m.t === 'joined') { c.roomId = m.roomId; c.seat = m.seat; }
    if (m.t === 'kicked') c.kicked = true;
    if (m.t === 'error') c.lastError = m.msg;
  });
  return new Promise((res) => ws.on('open', () => { c.send({ t: 'hello', name, playerId }); setTimeout(() => res(c), 150); }));
}
const has = (c, t) => c.msgs.some((m) => m.t === t);
const lastErr = (c) => [...c.msgs].reverse().find((m) => m.t === 'error')?.msg;

console.log('— 单牌局约束 —');
const A = await client('pid-A', '甲');
A.send({ t: 'createRoom', name: '甲的房' });
await sleep(200);
const roomA = A.roomId;
ok('甲创建并加入房间A', !!roomA);
const B = await client('pid-B', '乙');
B.send({ t: 'createRoom', name: '乙的房' });
await sleep(200);
const roomB = B.roomId;
A.msgs.length = 0;
A.send({ t: 'joinRoom', roomId: roomB }); // 甲已在A，禁止进B
await sleep(200);
ok('甲在A中再进B 被拒绝', lastErr(A) && lastErr(A).includes('另一个牌局'));
A.msgs.length = 0;
A.send({ t: 'createRoom', name: '再开一个' }); // 已在房间，禁止再建
await sleep(200);
ok('甲再建房 被拒绝', lastErr(A) && lastErr(A).includes('牌局'));

console.log('\n— 不同用户并存 —');
ok('甲、乙分处不同房间且都正常', roomA && roomB && roomA !== roomB && !A.kicked && !B.kicked);

console.log('\n— 顶号（单会话）—');
const A2 = await client('pid-A', '甲(新标签)'); // 同 playerId 第二连接
await sleep(300);
ok('旧连接甲 收到 kicked', A.kicked === true);
ok('新连接甲2 接管并恢复到房间A', A2.roomId === roomA);

console.log('\n— 断线重连恢复对局 —');
const X = await client('pid-X', '丙');
X.send({ t: 'createRoom', name: '丙的房' });
await sleep(200);
const roomX = X.roomId;
X.send({ t: 'start' }); // 空位补 AI，开打
await sleep(400);
ok('丙开局进入对局(收到 state)', has(X, 'state'));
X.ws.close(); // 断线
await sleep(300);
const X2 = await client('pid-X', '丙'); // 同 pid 重连
await sleep(400);
ok('丙重连 恢复到原房间', X2.roomId === roomX);
ok('丙重连 收到对局 state(继续游戏)', has(X2, 'state'));

console.log(`\n通过 ${pass}  失败 ${fail}`);
process.exit(fail ? 1 : 0);
