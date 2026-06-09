<template>
  <div class="table-screen">
    <header class="topbar">
      <button class="btn ghost sm" @click="goHome">← 退出</button>
      <div class="match-info" v-if="game">
        <span class="chip">跑得快</span>
        <span class="chip">累计积分 <b :class="state.totalScore >= 0 ? 'pos' : 'neg'">{{ state.totalScore }}</b></span>
      </div>
      <span class="brand-mini">跑得快 · 单机</span>
    </header>

    <div class="felt" v-if="game">
      <div class="opp opp-left">
        <PlayerSeat :player="game.players[2]" side="left" hide-role
          :active="currentSeat === 2 && phase !== Phase.FINISHED"
          :thinking="state.busy && currentSeat === 2" />
      </div>
      <div class="opp opp-right">
        <PlayerSeat :player="game.players[1]" side="right" hide-role
          :active="currentSeat === 1 && phase !== Phase.FINISHED"
          :thinking="state.busy && currentSeat === 1" />
      </div>

      <div class="play-zone zone-left"><PlayedArea :entry="state.table[2]" from="left" /></div>
      <div class="play-zone zone-right"><PlayedArea :entry="state.table[1]" from="right" /></div>
      <div class="play-zone zone-me"><PlayedArea :entry="state.table[0]" from="me" /></div>

      <transition name="fade">
        <div v-if="centerHint" class="center-hint">{{ centerHint }}</div>
      </transition>

      <!-- 炸弹/王炸特效 -->
      <transition name="boom">
        <div v-if="state.flash" class="boom" :class="state.flash">
          <span class="boom-text">{{ state.flash === 'rocket' ? '王 炸！' : '炸 弹！' }}</span>
        </div>
      </transition>
    </div>

    <div class="my-area" v-if="game">
      <div class="my-meta"><span class="me-badge"><span class="me-avatar">😎</span><span class="me-name">{{ game.players[0].name }}</span></span></div>
      <div class="hand" :key="state.dealId">
        <div v-for="(c, i) in myHand" :key="c.id" class="hand-slot deal-in"
          :style="{ marginLeft: i === 0 ? '0' : handOverlap, zIndex: i, animationDelay: i * 26 + 'ms' }">
          <PlayingCard :card="c" size="lg" :selected="state.selected.has(c.id)"
            :disabled="phase !== Phase.PLAYING || !isMyTurn" @toggle="toggleCard(c)" />
        </div>
      </div>
      <div class="actions" v-if="phase === Phase.PLAYING">
        <button class="btn ghost" :disabled="!isMyTurn || iHaveControl" @click="humanPass">不出</button>
        <button class="btn ghost sm" :disabled="!isMyTurn" @click="hint">提示</button>
        <button class="btn" :disabled="!isMyTurn || !selectedValid" @click="humanPlay">
          出牌<span v-if="comboName" class="combo-name"> · {{ comboName }}</span>
        </button>
      </div>
    </div>

    <transition name="fade"><div v-if="state.toast" class="toast">{{ state.toast }}</div></transition>

    <transition name="fade">
      <div v-if="state.showResult && game?.result" class="result-overlay">
        <Confetti v-if="resultWin" />
        <div class="result-card" :class="resultWin ? 'win' : 'lose'">
          <div class="result-emoji">{{ resultWin ? '🎉' : '😖' }}</div>
          <h2>{{ resultWin ? '跑得快！' : '没跑掉' }}</h2>
          <p class="result-sub">{{ game.players[game.result.winnerSeat].name }} 先出完</p>
          <div v-if="remainingHands.length" class="reveal-hands">
            <div class="reveal-title">剩余手牌</div>
            <div v-for="p in remainingHands" :key="p.seat" class="reveal-row">
              <span class="reveal-name">{{ p.name }}</span>
              <CardGroup :cards="p.hand" size="sm" />
            </div>
          </div>
          <div class="result-detail">
            <div class="big"><span>本局得分</span><b :class="myDelta >= 0 ? 'pos' : 'neg'">{{ myDelta >= 0 ? '+' : '' }}{{ myDelta }}</b></div>
            <div><span>累计积分</span><b :class="state.totalScore >= 0 ? 'pos' : 'neg'">{{ state.totalScore }}</b></div>
          </div>
          <div class="result-actions">
            <button class="btn lg" @click="newGame">再来一局</button>
            <button class="btn ghost" @click="goHome">返回大厅</button>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import PlayingCard from '@/games/doudizhu/components/PlayingCard.vue';
import PlayerSeat from '@/games/doudizhu/components/PlayerSeat.vue';
import PlayedArea from '@/games/doudizhu/components/PlayedArea.vue';
import CardGroup from '@/games/doudizhu/components/CardGroup.vue';
import Confetti from '@/games/doudizhu/components/Confetti.vue';
import { useSinglePlayer } from '../useSinglePlayer.js';
import { comboTypeName, canBeat } from '@shared/doudizhu/rules.js';

const router = useRouter();
const sp = useSinglePlayer('你');
const { state, game, phase, myHand, currentSeat, isMyTurn, toBeat, iHaveControl, selectedCards, selectedCombo, newGame, toggleCard, humanPlay, humanPass, hint, Phase } = sp;

onMounted(() => newGame());

const handOverlap = computed(() => (myHand.value.length <= 14 ? '-32px' : '-40px'));
const selectedValid = computed(() => {
  if (!selectedCombo.value || selectedCombo.value.type === 'invalid') return false;
  if (!toBeat.value) return true;
  return canBeat(selectedCombo.value, toBeat.value);
});
const comboName = computed(() => (selectedValid.value ? comboTypeName(selectedCombo.value.type) : ''));
const myDelta = computed(() => game.value?.result?.deltas[0] ?? 0);
const resultWin = computed(() => game.value?.result?.winnerSeat === 0);
const remainingHands = computed(() => {
  const g = game.value;
  if (!g || g.phase !== Phase.FINISHED) return [];
  return g.players.filter((p) => p.hand && p.hand.length > 0);
});
const centerHint = computed(() => {
  if (game.value?.phase === Phase.PLAYING && isMyTurn.value) return iHaveControl.value ? '请出牌（你先手）' : '请出牌或不出';
  return '';
});
function goHome() { router.push('/'); }
</script>

<style scoped>
.table-screen { display: flex; flex-direction: column; height: 100vh; height: 100dvh; overflow: hidden; }
.topbar { display: flex; align-items: center; justify-content: space-between; padding: 12px 18px; background: rgba(8,14,28,.6); border-bottom: 1px solid var(--panel-border); }
.match-info { display: flex; gap: 10px; }
.chip { font-size: 13px; padding: 5px 12px; border-radius: 999px; background: var(--panel); border: 1px solid var(--panel-border); color: var(--text-dim); }
.brand-mini { color: var(--text-mute); font-size: 13px; }
.pos { color: var(--green); } .neg { color: var(--red); }
.felt { position: relative; flex: 1; margin: 14px; border-radius: 26px; background: radial-gradient(120% 90% at 50% 0%, #15724a, var(--felt-0) 45%, var(--felt-1)); border: 2px solid rgba(0,0,0,.3); box-shadow: inset 0 0 80px rgba(0,0,0,.45), var(--shadow-lg); overflow: hidden; }
.felt::after { content: '跑得快'; position: absolute; inset: 0; display: grid; place-items: center; font-size: 84px; font-weight: 800; color: rgba(255,255,255,.04); letter-spacing: .3em; pointer-events: none; }
.opp { position: absolute; top: 20px; } .opp-left { left: 24px; } .opp-right { right: 24px; }
.play-zone { position: absolute; display: grid; place-items: center; min-height: 80px; }
.zone-left { left: 32%; top: 40%; transform: translate(-50%,-50%); }
.zone-right { left: 68%; top: 40%; transform: translate(-50%,-50%); }
.zone-me { left: 50%; top: 62%; transform: translate(-50%,-50%); }
.center-hint { position: absolute; left: 50%; top: 52%; transform: translate(-50%,-50%); color: var(--gold); font-size: 18px; font-weight: 700; text-shadow: 0 2px 8px rgba(0,0,0,.6); letter-spacing: .1em; pointer-events: none; }
.my-area { padding: 0 18px 18px; }
.my-meta { display: flex; margin-bottom: 6px; }
.me-badge { display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px 4px 4px; border-radius: 999px; background: var(--panel); border: 1px solid var(--panel-border); }
.me-avatar { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: #243152; font-size: 16px; }
.me-name { font-weight: 600; }
.hand { display: flex; justify-content: center; align-items: flex-end; min-height: 120px; padding-top: 22px; }
.hand-slot { transition: margin .2s ease; }
.hand-slot.deal-in { animation: dealIn .4s cubic-bezier(.2,.8,.3,1.1) both; }
@keyframes dealIn { 0% { opacity: 0; transform: translateY(70px) scale(.8) rotate(-6deg); } 100% { opacity: 1; transform: none; } }
.actions { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 14px; min-height: 48px; }
.combo-name { font-size: 13px; opacity: .8; }
.toast { position: fixed; top: 78px; left: 50%; transform: translateX(-50%); background: rgba(15,23,42,.95); border: 1px solid var(--panel-border); padding: 10px 22px; border-radius: 999px; font-size: 14px; z-index: 50; }
.result-overlay { position: fixed; inset: 0; background: rgba(5,8,16,.7); backdrop-filter: blur(6px); display: grid; place-items: center; z-index: 100; }
.result-card { width: min(420px, 90vw); padding: 34px; border-radius: 24px; text-align: center; background: linear-gradient(160deg, var(--bg-2), var(--bg-1)); border: 1px solid var(--panel-border); box-shadow: var(--shadow-lg); }
.result-card.win { border-color: rgba(244,201,93,.5); }
.result-emoji { font-size: 64px; } .result-card h2 { font-size: 30px; margin-top: 6px; } .result-sub { color: var(--text-dim); margin-top: 4px; }
.reveal-hands { margin: 16px 0 4px; padding: 12px; border-radius: 12px; background: rgba(0,0,0,.25); border: 1px solid var(--panel-border); }
.reveal-title { font-size: 13px; color: var(--text-dim); margin-bottom: 10px; }
.reveal-row { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.reveal-row:last-child { margin-bottom: 0; }
.reveal-name { width: 56px; flex: none; text-align: left; font-size: 13px; font-weight: 600; }
.result-detail { margin: 18px 0; display: flex; flex-direction: column; gap: 8px; }
.result-detail > div { display: flex; justify-content: space-between; padding: 8px 16px; border-radius: 10px; background: var(--panel); }
.result-detail span { color: var(--text-dim); }
.result-detail .big { background: rgba(244,201,93,.1); font-size: 18px; }
.result-actions { display: flex; gap: 12px; justify-content: center; }
.boom { position: absolute; inset: 0; z-index: 30; display: grid; place-items: center; pointer-events: none; }
.boom.bomb { background: radial-gradient(circle at 50% 50%, rgba(255,120,40,.35), transparent 60%); }
.boom.rocket { background: radial-gradient(circle at 50% 50%, rgba(255,80,80,.4), rgba(99,102,241,.2) 40%, transparent 65%); }
.boom-text { font-size: 56px; font-weight: 900; letter-spacing: .1em; color: #fff; text-shadow: 0 0 18px rgba(255,140,60,.9), 0 4px 12px rgba(0,0,0,.6); animation: boomPop .7s ease-out; }
.boom.rocket .boom-text { text-shadow: 0 0 18px rgba(255,90,90,.9), 0 0 30px rgba(99,102,241,.8); }
@keyframes boomPop { 0% { transform: scale(.3) rotate(-8deg); opacity: 0; } 40% { transform: scale(1.25) rotate(3deg); opacity: 1; } 100% { transform: scale(1) rotate(0); opacity: 0; } }
.boom-enter-active, .boom-leave-active { transition: opacity .2s ease; }
.boom-enter-from, .boom-leave-to { opacity: 0; }
</style>
