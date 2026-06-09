// 跑得快 联机 e2e：建跑得快房间，AI 补位，打完整局（验证服务端适配器 + gameId 路由）
process.env.AI_WORKERS = '0';
process.env.AI_DELAY = '15';
process.env.PORT = '8794';
import WebSocket from 'ws';
import { enumerateLeads, enumerateBeats } from '../shared/doudizhu/moves.js';
await import('../server/index.js');
await new Promise((r) => setTimeout(r, 600));

const ws = new WebSocket('ws://localhost:8794/ws');
let seat = null, done = false, gotRoom = false;
const s = (o) => ws.send(JSON.stringify(o));
ws.on('open', () => { s({ t: 'hello', name: '快手', playerId: 'pk1' }); setTimeout(() => s({ t: 'createRoom', name: '跑得快房', gameId: 'paodekuai' }), 120); });
ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.t === 'joined') { seat = m.seat; setTimeout(() => s({ t: 'start' }), 150); }
  if (m.t === 'room' && m.room && m.room.gameId === 'paodekuai') gotRoom = true;
  if (m.t === 'error') console.log('ERROR', m.msg);
  if (m.t === 'state') {
    const v = m.view;
    if (v.phase === 'finished' && !done) {
      done = true;
      const zero = v.result.deltas.reduce((a, b) => a + b, 0);
      console.log('RESULT gameId:', v.gameId, '| 房间标记跑得快:', gotRoom);
      console.log('RESULT 完整对局结束，赢家座位', v.result.winnerSeat, 'deltas', JSON.stringify(v.result.deltas), '零和', zero === 0);
      console.log('RESULT 结束亮牌:', v.players.filter(p => p.seat !== v.mySeat).every(p => p.hand !== null) ? '是' : '否');
      process.exit(zero === 0 && v.gameId === 'paodekuai' ? 0 : 1);
    }
    if (v.currentSeat !== seat) return;
    const hand = v.players[seat].hand;
    const tb = v.lastPlay && v.controlSeat !== seat ? v.lastPlay.combo : null;
    const mv = tb ? enumerateBeats(hand, tb) : enumerateLeads(hand);
    if (mv.length) { mv.sort((a, b) => a.combo.mainValue - b.combo.mainValue); s({ t: 'play', cardIds: mv[0].cards.map((c) => c.id) }); }
    else s({ t: 'pass' });
  }
});
setTimeout(() => { console.log('RESULT 超时'); process.exit(1); }, 20000);
