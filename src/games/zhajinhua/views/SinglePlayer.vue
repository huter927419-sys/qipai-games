<template>
  <div class="table-screen">
    <header class="topbar">
      <button class="btn ghost sm" @click="goHome">← 退出</button>
      <div class="match-info" v-if="game">
        <span class="chip">炸金花</span>
        <span class="chip">累计积分 <b :class="state.totalScore >= 0 ? 'pos' : 'neg'">{{ state.totalScore }}</b></span>
      </div>
      <span class="brand-mini">炸金花 · 单机</span>
    </header>

    <div class="felt" v-if="game">
      <div class="opps">
        <ZjhSeat v-for="p in opponents" :key="p.seat" :player="p"
          :active="currentSeat === p.seat && phase !== Phase.FINISHED"
          :selectable="state.compareTarget && !p.folded"
          small @compare="humanCompare" />
      </div>
      <div class="center-pot">
        <PotDisplay :pot="pot" :stake="stake" :max-stake="game.maxStake" />
        <div class="center-msg">{{ centerMsg }}</div>
      </div>
    </div>

    <div class="my-zone" v-if="game">
      <div class="my-head">
        <span>{{ me.name }}</span>
        <span class="badge" :class="myFolded ? 'fold' : (myLooked ? 'look' : 'blind')">{{ myFolded ? '已弃牌' : (myLooked ? '已看牌' : '闷牌中') }}</span>
        <span v-if="myHandType" class="hand-type" :class="'tier-' + myHandType.cls">牌型 {{ myHandType.name }} · {{ myHandType.tier }}</span>
        <span>本局投入 {{ me.bet }}</span>
      </div>
      <div class="my-cards" :class="{ hidden: !myLooked, peekable: !myLooked && isMyTurn }" @click="!myLooked && isMyTurn && humanPeek()">
        <PlayingCard v-for="(c, i) in myHand" :key="c.id" :card="c" :face-down="!myLooked" size="lg" disabled />
        <div v-if="!myLooked && !myFolded" class="peek-overlay">
          <span v-if="isMyTurn">👆 点此看牌<small>（看后下注翻倍）</small></span>
          <span v-else>🔒 闷牌中</span>
        </div>
      </div>
      <BettingPanel v-if="isMyTurn && !myFolded"
        :to-call="toCall" :stake="stake" :max-stake="game.maxStake" :looked="myLooked"
        :can-compare="aliveOthers.length >= 1" :compare-mode="state.compareTarget"
        @peek="humanPeek" @call="humanCall" @raise="humanRaise"
        @begin-compare="beginCompare" @cancel-compare="cancelCompare" @fold="humanFold" />
    </div>

    <transition name="fade"><div v-if="state.toast" class="toast">{{ state.toast }}</div></transition>

    <transition name="fade">
      <div v-if="state.showResult && game?.result" class="result-overlay">
        <Confetti v-if="resultWin" />
        <div class="result-card" :class="resultWin ? 'win' : 'lose'">
          <div class="result-emoji">{{ resultWin ? '🎉' : '😖' }}</div>
          <h2>{{ resultWin ? '通杀！赢得底池' : (myFolded ? '你已弃牌' : '惜败') }}</h2>
          <p class="result-reason">{{ resultReason }}</p>
          <p class="result-sub">底池 {{ game.result.pot }} · 本局 <b :class="myDelta >= 0 ? 'pos' : 'neg'">{{ myDelta >= 0 ? '+' : '' }}{{ myDelta }}</b></p>
          <div class="reveal-hands">
            <div class="reveal-title">🃏 全场亮牌</div>
            <div v-for="r in revealRows" :key="r.seat" class="reveal-row" :class="{ mine: r.seat === mySeat }">
              <span class="reveal-name" :class="{ winner: r.seat === game.result.winnerSeat }">{{ r.name }}{{ r.seat === game.result.winnerSeat ? ' 👑' : '' }}</span>
              <span class="reveal-cat">{{ r.catName }}</span>
              <div class="reveal-cards"><PlayingCard v-for="c in r.cards" :key="c.id" :card="c" size="sm" disabled /></div>
              <span class="reveal-delta" :class="r.delta >= 0 ? 'pos' : 'neg'">{{ r.delta >= 0 ? '+' : '' }}{{ r.delta }}</span>
            </div>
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
import CardGroup from '@/games/doudizhu/components/CardGroup.vue';
import Confetti from '@/games/doudizhu/components/Confetti.vue';
import ZjhSeat from '../components/ZjhSeat.vue';
import PotDisplay from '../components/PotDisplay.vue';
import BettingPanel from '../components/BettingPanel.vue';
import { useSinglePlayer } from '../useSinglePlayer.js';
import { evaluateHand, CATEGORY_NAME, CATEGORY_TIER } from '@shared/zhajinhua/rules.js';

const router = useRouter();
const sp = useSinglePlayer('你');
const {
  state, game, phase, mySeat, me, myLooked, myHand, currentSeat, isMyTurn,
  pot, stake, toCall, myFolded, aliveOthers,
  newGame, humanPeek, humanCall, humanRaise, humanFold, beginCompare, cancelCompare, humanCompare, Phase,
} = sp;

onMounted(() => newGame());

const opponents = computed(() => (game.value ? game.value.players.filter((p) => p.seat !== mySeat) : []));
const myHandType = computed(() => {
  if (!myLooked.value || myHand.value.length < 3) return null;
  const e = evaluateHand(myHand.value);
  const tier = CATEGORY_TIER[e.category];
  return { name: CATEGORY_NAME[e.category], tier, cls: { 强: 'hi', 中: 'mid', 弱: 'lo' }[tier] };
});
const myDelta = computed(() => game.value?.result?.deltas[mySeat] ?? 0);
const resultWin = computed(() => game.value?.result?.winnerSeat === mySeat);
const resultReason = computed(() => {
  const g = game.value;
  if (!g?.result) return '';
  const r = g.result;
  const cat = (seat) => CATEGORY_NAME[r.hands[seat].eval.category];
  const nm = (seat) => g.players[seat].name;
  const w = r.winnerSeat;
  if (w === mySeat) return `你以「${cat(mySeat)}」赢得底池 ${r.pot}`;
  if (myFolded.value) {
    const lc = g.lastCompare;
    if (lc && lc.loser === mySeat) return `比牌失利：你的「${cat(mySeat)}」不敌 ${nm(lc.winner)} 的「${cat(lc.winner)}」，已出局`;
    return `你主动弃牌放弃本局，最终由 ${nm(w)}（${cat(w)}）赢得底池`;
  }
  return `摊牌比大小：${nm(w)} 的「${cat(w)}」最大，你的「${cat(mySeat)}」较小`;
});
const centerMsg = computed(() => {
  const g = game.value;
  if (!g || g.phase === Phase.FINISHED) return '';
  if (state.compareTarget) return '选择一名玩家比牌';
  if (isMyTurn.value) return myLooked.value ? `轮到你 · 跟注 ${toCall.value}` : '轮到你 · 可看牌或闷下注';
  return `${g.players[g.currentSeat].name} 行动中…`;
});
const revealRows = computed(() => {
  const g = game.value;
  if (!g?.result) return [];
  return g.result.hands.map((h) => ({
    seat: h.seat,
    name: g.players[h.seat].name,
    cards: h.cards,
    catName: CATEGORY_NAME[h.eval.category],
    delta: g.result.deltas[h.seat],
  }));
});

function goHome() { router.push('/'); }
</script>

<style scoped src="./table.css"></style>
