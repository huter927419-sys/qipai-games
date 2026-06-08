// 同进程内启动服务端 + 两个真人客户端 + 1个AI补位，打完整局
process.env.AI_WORKERS = '0';
process.env.AI_DELAY = '20';
import WebSocket from 'ws';
import { enumerateLeads, enumerateBeats } from '../shared/doudizhu/moves.js';
await import('../server/index.js'); // 启动监听
await new Promise(r => setTimeout(r, 400));

function bot(name, onJoined) {
  const ws = new WebSocket('ws://localhost:8787/ws');
  const send = (o) => ws.readyState===1 && ws.send(JSON.stringify(o));
  const st = { ws, send, seat: null, name, finished:false, delta:null };
  ws.on('open', () => { send({t:'hello',name}); onJoined && onJoined(st); });
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t==='joined'){ st.seat=m.seat; }
    if (m.t==='state'){
      const v=m.view;
      if (v.phase==='bidding' && v.currentSeat===st.seat) send({t:'bid', value: v.bidding.currentBid<2?2:0});
      else if (v.phase==='doubling' && v.currentSeat===st.seat){
        send({t:'double', choice: v.landlordSeat===st.seat ? 'reveal' : 'double'});
      }
      else if (v.phase==='playing' && v.currentSeat===st.seat){
        const hand=v.players[st.seat].hand;
        const toBeat=(v.lastPlay&&v.controlSeat!==st.seat)?v.lastPlay.combo:null;
        const moves=toBeat?enumerateBeats(hand,toBeat):enumerateLeads(hand);
        if(moves.length){moves.sort((a,b)=>a.combo.mainValue-b.combo.mainValue||a.cards.length-b.cards.length);send({t:'play',cardIds:moves[0].cards.map(c=>c.id)});}
        else send({t:'pass'});
      }
      if (v.phase==='finished' && !st.finished){ st.finished=true; st.delta=v.result.deltas[st.seat]; st.winner=v.result.winner; }
    }
    if (m.t==='error') console.log(`[${name}] ERROR`, m.msg);
  });
  return st;
}

// 客户端A创建房间，B加入同一房间
let roomId=null;
const A = bot('玩家A');
A.ws.on('message',(raw)=>{ const m=JSON.parse(raw); if(m.t==='joined'&&!roomId){roomId=m.roomId;} });
await new Promise(r=>setTimeout(r,300));
A.send({t:'createRoom', name:'联调房'});
await new Promise(r=>setTimeout(r,400));
const B = bot('玩家B');
await new Promise(r=>setTimeout(r,300));
B.send({t:'joinRoom', roomId});
await new Promise(r=>setTimeout(r,500));
console.log('房间:', roomId, '| A席', A.seat, '| B席', B.seat, '(第三席将由AI补位)');
A.send({t:'start'});

// 等待对局结束
const t0=Date.now();
while(!(A.finished&&B.finished) && Date.now()-t0<20000){ await new Promise(r=>setTimeout(r,100)); }
if(A.finished&&B.finished){
  console.log(`✓ 完整对局结束: ${A.winner==='landlord'?'地主':'农民'}胜 | A得分 ${A.delta} | B得分 ${B.delta}`);
  console.log('✓ 两个真人客户端 + AI补位 同房联机正常');
} else {
  console.log('✗ 未在时限内结束 (A.finished='+A.finished+', B.finished='+B.finished+')');
}
process.exit(0);
