// 炸金花 联机 e2e：建炸金花房，AI 补满 5 座，用通用 {t:'action'} 协议走完整局
// 验证服务端适配器 + gameId 路由 + 下注/看牌/弃牌动作 + 结算零和
process.env.AI_WORKERS = '0';
process.env.AI_DELAY = '12';
process.env.PORT = '8795';
import WebSocket from 'ws';
await import('../server/index.js');
await new Promise((r) => setTimeout(r, 600));

const ws = new WebSocket('ws://localhost:8795/ws');
let seat = null, done = false, gotRoom = false, acted = 0;
const s = (o) => ws.send(JSON.stringify(o));
const action = (type, payload) => s({ t: 'action', action: type, payload });

ws.on('open', () => {
  s({ t: 'hello', name: '金主', playerId: 'zjh1' });
  setTimeout(() => s({ t: 'createRoom', name: '炸金花房', gameId: 'zhajinhua' }), 120);
});
ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.t === 'joined') { seat = m.seat; setTimeout(() => s({ t: 'start' }), 150); }
  if (m.t === 'room' && m.room && m.room.gameId === 'zhajinhua') gotRoom = true;
  if (m.t === 'error') console.log('ERROR', m.msg);
  if (m.t === 'state') {
    const v = m.view;
    if (v.phase === 'finished' && !done) {
      done = true;
      const zero = v.result.deltas.reduce((a, b) => a + b, 0);
      const revealed = v.players.every((p) => p.hand !== null);
      console.log('RESULT gameId:', v.gameId, '| 房间标记炸金花:', gotRoom, '| 人类动作数:', acted);
      console.log('RESULT 结束：赢家座位', v.result.winnerSeat, '底池', v.result.pot, 'deltas', JSON.stringify(v.result.deltas), '零和', zero === 0);
      console.log('RESULT 结束亮牌:', revealed ? '是' : '否');
      process.exit(zero === 0 && v.gameId === 'zhajinhua' && revealed ? 0 : 1);
    }
    if (v.phase !== 'betting' || v.currentSeat !== seat) return;
    acted++;
    // 人类策略：先看牌；看后注小就跟两手，否则弃牌（让 AI 厮杀到收官）
    if (!v.myLooked) return action('peek');
    if (v.toCall <= v.ante && acted < 4) return action('call');
    return action('fold');
  }
});
setTimeout(() => { console.log('RESULT 超时'); process.exit(1); }, 25000);
