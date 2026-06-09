// 跑得快 AI 自对弈仿真：验证合法性、能终局、计分零和
import { createGame, applyPlay, applyPass, Phase } from '../shared/paodekuai/game.js';
import { decidePlay } from '../shared/paodekuai/ai.js';
function lcg(s){return ()=>((s=(s*1103515245+12345)&0x7fffffff),s/0x7fffffff);}
let ok=0,bad=0,zeroFail=0;
for(let i=0;i<300;i++){
  const rng=lcg(i*7919+1);
  let g=createGame([{name:'A',isAI:1},{name:'B',isAI:1},{name:'C',isAI:1}],rng);
  let guard=0;
  while(g.phase===Phase.PLAYING && guard++<600){
    const seat=g.currentSeat;
    const ctx={hand:g.players[seat].hand,toBeat:(g.lastPlay&&g.controlSeat!==seat)?g.lastPlay.combo:null,handsCount:g.players.map(p=>p.hand.length),mySeat:seat};
    const dec=decidePlay(ctx);
    let r=dec.action==='play'?applyPlay(g,seat,dec.cards):applyPass(g,seat);
    if(!r.ok){ if(ctx.toBeat===null){const c=[...g.players[seat].hand].sort((a,b)=>a.value-b.value)[0];r=applyPlay(g,seat,[c]);} else r=applyPass(g,seat); if(!r.ok){bad++;break;} }
    g=r.state;
  }
  if(g.phase!==Phase.FINISHED){bad++;continue;}
  ok++; if(g.result.deltas.reduce((a,b)=>a+b,0)!==0)zeroFail++;
}
console.log(`完成 ${ok} 局，异常 ${bad}，零和失败 ${zeroFail}`);
process.exit(bad||zeroFail?1:0);
