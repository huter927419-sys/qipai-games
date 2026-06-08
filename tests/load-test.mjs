// 压测：并发 AI 牌局数 vs 事件循环卡顿（lag）。
// 单进程模型下，AI(蒙特卡洛) 是同步 CPU，会阻塞事件循环——这是容量瓶颈。
process.env.AI_DELAY = process.env.AI_DELAY || '500';
process.env.PORT = '8803';
import WebSocket from 'ws';
import { enumerateLeads, enumerateBeats } from '../shared/doudizhu/moves.js';
import { rmSync } from 'node:fs';
try { rmSync(new URL('../server/data/profiles.json', import.meta.url), { force: true }); } catch {}
await import('../server/index.js');
await new Promise((r) => setTimeout(r, 300));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 事件循环卡顿监控：每 50ms 计一次，记录实际延迟 - 期望
let lagSamples = [];
let lastTick = process.hrtime.bigint();
const EXPECT = 50;
const monitor = setInterval(() => {
  const now = process.hrtime.bigint();
  const delta = Number(now - lastTick) / 1e6;
  lagSamples.push(Math.max(0, delta - EXPECT));
  lastTick = now;
}, EXPECT);

function pct(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

// 一个持续打牌的机器人房间：开局->打完->立刻再来一局，保持 AI 负荷
function spawnRoom(idx) {
  const ws = new WebSocket('ws://localhost:8803/ws');
  const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
  let seat = null, alive = true;
  ws.on('open', () => { send({ t: 'hello', name: 'L' + idx, playerId: 'load-' + idx }); setTimeout(() => send({ t: 'createRoom', name: 'load' + idx }), 100); });
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'joined') { seat = m.seat; setTimeout(() => send({ t: 'start' }), 100); }
    if (m.t === 'state') {
      const v = m.view;
      if (v.phase === 'finished') { setTimeout(() => alive && send({ t: 'createRoom', name: 'load' + idx }), 200); return; }
      if (v.currentSeat !== seat) return;
      if (v.phase === 'bidding') send({ t: 'bid', value: v.bidding.currentBid < 2 ? 2 : 0 });
      else if (v.phase === 'doubling') send({ t: 'double', choice: 'none' });
      else if (v.phase === 'playing') {
        const hand = v.players[seat].hand;
        const toBeat = v.lastPlay && v.controlSeat !== seat ? v.lastPlay.combo : null;
        const moves = toBeat ? enumerateBeats(hand, toBeat) : enumerateLeads(hand);
        if (moves.length) { moves.sort((a, b) => a.combo.mainValue - b.combo.mainValue); send({ t: 'play', cardIds: moves[0].cards.map((c) => c.id) }); }
        else send({ t: 'pass' });
      }
    }
  });
  return { close: () => { } };
}

async function phase(label, targetRooms, rooms) {
  while (rooms.length < targetRooms) rooms.push(spawnRoom(rooms.length));
  await sleep(1200); // 预热
  lagSamples = [];
  await sleep(4500); // 测量窗口
  console.log(
    `${label.padEnd(16)} 事件循环卡顿: p50 ${pct(lagSamples, 50).toFixed(0)}ms  p95 ${pct(lagSamples, 95).toFixed(0)}ms  max ${Math.max(...lagSamples).toFixed(0)}ms`
  );
}

const rooms = [];
console.log(`AI_DELAY=${process.env.AI_DELAY}ms，每房 1 真人 + 2 AI（2/3 回合为服务端 AI 计算）\n`);
await phase('4 并发牌局', 4, rooms);
await phase('12 并发牌局', 12, rooms);
await phase('24 并发牌局', 24, rooms);
await phase('48 并发牌局', 48, rooms);
clearInterval(monitor);
console.log('\n判读：p95 < 50ms 基本无感；50~150ms 偶有顿挫；>200ms 明显卡顿。');
process.exit(0);
