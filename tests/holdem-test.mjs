// 德州扑克 联机 e2e：建德州房，AI 补满 9 座，用通用 {t:'action'} 走完整手到摊牌
process.env.AI_WORKERS = '0';
process.env.AI_DELAY = '10';
process.env.PORT = '8796';
import WebSocket from 'ws';
await import('../server/index.js');
await new Promise((r) => setTimeout(r, 600));

const ws = new WebSocket('ws://localhost:8796/ws');
let seat = null, done = false, gotRoom = false, acted = 0;
const s = (o) => ws.send(JSON.stringify(o));
const action = (type, payload) => s({ t: 'action', action: type, payload });

ws.on('open', () => {
  s({ t: 'hello', name: '牌手', playerId: 'tex1' });
  setTimeout(() => s({ t: 'createRoom', name: '德州房', gameId: 'holdem' }), 120);
});
ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.t === 'joined') { seat = m.seat; setTimeout(() => s({ t: 'start' }), 150); }
  if (m.t === 'room' && m.room && m.room.gameId === 'holdem') gotRoom = true;
  if (m.t === 'error') console.log('ERROR', m.msg);
  if (m.t === 'state') {
    const v = m.view;
    if (v.phase === 'finished' && !done) {
      done = true;
      const zero = v.result.deltas.reduce((a, b) => a + b, 0);
      const handRevealed = v.players.filter((p) => p.hole).length; // 摊牌亮出的家数
      console.log('RESULT gameId:', v.gameId, '| 房间标记德州:', gotRoom, '| 人类动作数:', acted, '| 公共牌', v.board.length);
      console.log('RESULT 结束：赢家', JSON.stringify(v.result.winners), '底池', v.result.pot, 'deltas零和', zero === 0);
      process.exit(zero === 0 && v.gameId === 'holdem' ? 0 : 1);
    }
    if (v.phase === 'finished' || v.currentSeat !== seat) return;
    acted++;
    // 人类策略：能过牌就过，否则小注跟一手、之后弃牌（让 AI 厮杀到摊牌）
    if (v.toCall === 0) return action('check');
    if (v.toCall <= v.bb * 2 && acted < 3) return action('call');
    return action('fold');
  }
});
setTimeout(() => { console.log('RESULT 超时'); process.exit(1); }, 25000);
