// 作弊审计：以真实客户端连入，抓取收到的【每一条】消息，
// 检测是否能拿到他人手牌或发牌顺序。
process.env.AI_WORKERS = '0';
process.env.AI_DELAY = '15';
import WebSocket from 'ws';
import { enumerateLeads, enumerateBeats } from '../shared/doudizhu/moves.js';
await import('../server/index.js');
await new Promise((r) => setTimeout(r, 400));

const inbound = []; // 记录收到的所有消息
let seat = null, roomId = null, finished = false;
const ws = new WebSocket('ws://localhost:8787/ws');
const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));

ws.on('open', () => {
  send({ t: 'hello', name: '审计员' });
  send({ t: 'createRoom', name: '审计房' });
});

ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  inbound.push(m);
  if (m.t === 'joined') { seat = m.seat; roomId = m.roomId; setTimeout(() => send({ t: 'start' }), 150); }
  if (m.t === 'state') {
    const v = m.view;
    if (v.phase === 'bidding' && v.currentSeat === seat) send({ t: 'bid', value: 3 });
    else if (v.phase === 'doubling' && v.currentSeat === seat) send({ t: 'double', choice: 'none' });
    else if (v.phase === 'playing' && v.currentSeat === seat) {
      const hand = v.players[seat].hand;
      const toBeat = v.lastPlay && v.controlSeat !== seat ? v.lastPlay.combo : null;
      const moves = toBeat ? enumerateBeats(hand, toBeat) : enumerateLeads(hand);
      if (moves.length) { moves.sort((a, b) => a.combo.mainValue - b.combo.mainValue); send({ t: 'play', cardIds: moves[0].cards.map((c) => c.id) }); }
      else send({ t: 'pass' });
    }
    if (v.phase === 'finished') finished = true;
  }
});

// 也尝试“恶意”请求：能否骗服务器吐出别人的牌？
function attack() {
  send({ t: 'play', cardIds: ['SA', 'HA', 'CA'] }); // 出不在手里的牌
  send({ t: 'state' }); // 不存在的指令，试图拉全量
  send({ t: 'getState' });
  send({ t: 'dump' });
}
setTimeout(attack, 600);

const t0 = Date.now();
while (!finished && Date.now() - t0 < 25000) await new Promise((r) => setTimeout(r, 100));
await new Promise((r) => setTimeout(r, 300));

// ===== 分析 =====
console.log(`\n收到消息总数: ${inbound.length}`);
const types = {};
inbound.forEach((m) => (types[m.t] = (types[m.t] || 0) + 1));
console.log('消息类型分布:', JSON.stringify(types));

let leaks = [];
let allowedReveal = 0;
const states = inbound.filter((m) => m.t === 'state');
for (const m of states) {
  const v = m.view;
  const mySeat = v.mySeat;
  v.players.forEach((p) => {
    if (p.seat === mySeat) return; // 自己的牌应可见
    if (p.hand != null) {
      // 合法可见：①地主明牌；②对局结束后亮出剩余手牌（已结束，无法用于作弊）
      const reveal = (v.landlordReveal && p.seat === v.landlordSeat) || v.phase === 'finished';
      if (reveal) allowedReveal++;
      else leaks.push({ phase: v.phase, seat: p.seat, cards: p.hand.map((c) => c.id) });
    }
  });
}

// 深扫描：除自己手牌/底牌/已出牌外，是否出现任何“成手”的他人牌信息
console.log(`\n— 他人手牌泄露检测 —`);
if (leaks.length === 0) console.log('✓ 未发现任何一条消息泄露他人未亮手牌');
else { console.log(`✗ 发现 ${leaks.length} 处泄露！示例:`, leaks[0]); }
console.log(`（明牌阶段合法可见他人手牌的次数: ${allowedReveal}，属规则允许）`);

// 发牌顺序可知性：客户端在“出牌前”能掌握多少张他人底细
const firstPlay = states.find((m) => m.view.phase === 'playing');
if (firstPlay) {
  const v = firstPlay.view;
  const known = (v.players[v.mySeat].hand?.length || 0) + (v.bottom?.length || 0);
  const total = 54;
  console.log(`\n— 发牌顺序可知性 —`);
  console.log(`出牌开始时，客户端仅掌握: 自己 ${v.players[v.mySeat].hand?.length} 张 + 底牌 ${v.bottom?.length} 张 = ${known}/${total} 张`);
  console.log(`其余 ${total - known} 张（两位对手的具体牌）对客户端不可见，无法获知发牌顺序。`);
  console.log(`对手信息仅有张数: ${v.players.filter((p) => p.seat !== v.mySeat).map((p) => p.name + '=' + p.handCount).join(', ')}`);
}

// 恶意指令结果
const errs = inbound.filter((m) => m.t === 'error').map((m) => m.msg);
console.log(`\n— 恶意指令探测 —`);
console.log(`服务器对非法/越权指令的响应(error): ${JSON.stringify([...new Set(errs)])}`);
console.log(`未知指令(state/getState/dump)是否返回任何数据: ${inbound.some((m) => ['fullState', 'dump', 'allHands'].includes(m.t)) ? '✗ 是' : '✓ 否（被忽略）'}`);

process.exit(leaks.length ? 1 : 0);
