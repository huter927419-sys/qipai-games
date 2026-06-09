<template>
  <div class="table-screen">
    <header class="topbar">
      <button class="btn ghost sm" @click="goHome">← 退出</button>
      <div class="match-info" v-if="game">
        <span class="chip">德州扑克</span>
        <span class="chip">累计积分 <b :class="state.totalScore >= 0 ? 'pos' : 'neg'">{{ state.totalScore }}</b></span>
      </div>
      <span class="brand-mini">德州扑克 · 单机</span>
    </header>

    <div class="felt" v-if="game">
      <div v-for="p in opponents" :key="p.seat" class="seat-pos" :class="'pos-' + rel(p.seat)">
        <HoldemSeat :player="p" :active="currentSeat === p.seat && phase !== Phase.FINISHED" :me="false"
          :is-button="game.button === p.seat" :is-s-b="sbSeat === p.seat" :is-b-b="bbSeat === p.seat" />
      </div>
      <div class="center-area">
        <Board :board="board" :pot="pot" :street="phase" />
        <div class="center-msg">{{ centerMsg }}</div>
      </div>
    </div>

    <div class="my-zone" v-if="game && me">
      <div class="my-head">
        <span>{{ me.name }}</span>
        <span v-if="game.button === mySeat" class="badge dealer">D</span>
        <span class="chip">💰 {{ me.stack }}</span>
        <span v-if="myHandType" class="hand-type" :class="'tier-' + myHandType.cls">当前最佳 {{ myHandType.name }} · {{ myHandType.tier }}</span>
        <span v-if="myFolded" class="badge fold">已弃牌</span>
      </div>
      <div class="my-cards">
        <PlayingCard v-for="(c, i) in myHole" :key="i" :card="c" size="lg" disabled />
      </div>
      <BetControls v-if="isMyTurn"
        :to-call="toCall" :can-check="canCheck" :min-raise-to="minRaiseTo" :max-raise-to="maxRaiseTo" :pot="pot" :bb="game.bb"
        @fold="humanFold" @check="humanCheck" @call="humanCall" @raise="humanRaise" @allin="humanAllIn" />
    </div>

    <transition name="fade"><div v-if="state.toast" class="toast">{{ state.toast }}</div></transition>

    <transition name="fade">
      <div v-if="state.showResult && game?.result" class="result-overlay">
        <Confetti v-if="resultWin" />
        <div class="result-card" :class="resultWin ? 'win' : 'lose'">
          <div class="result-emoji">{{ resultWin ? '🎉' : '😖' }}</div>
          <h2>{{ resultWin ? '赢得底池！' : (myFolded ? '你已弃牌' : '惜败') }}</h2>
          <p class="result-reason">{{ resultReason }}</p>
          <p class="result-sub">底池 {{ game.result.pot }} · 本局 <b :class="myDelta >= 0 ? 'pos' : 'neg'">{{ myDelta >= 0 ? '+' : '' }}{{ myDelta }}</b></p>
          <div class="board-show"><PlayingCard v-for="(c, i) in game.result.board" :key="i" :card="c" size="sm" disabled /></div>
          <div class="reveal-hands">
            <div class="reveal-title">🃏 摊牌（弃牌者不亮牌）</div>
            <div v-for="r in revealRows" :key="r.seat" class="reveal-row" :class="{ mine: r.seat === mySeat, winner: r.win }">
              <span class="reveal-name">{{ r.name }}{{ r.win ? ' 👑' : '' }}</span>
              <span class="reveal-cat">{{ r.catName }}</span>
              <div v-if="r.cards" class="reveal-cards"><PlayingCard v-for="c in r.cards" :key="c.id" :card="c" size="sm" disabled /></div>
              <span v-else class="reveal-folded">{{ r.folded ? '弃牌' : '未亮牌' }}</span>
              <span class="reveal-delta" :class="r.delta >= 0 ? 'pos' : 'neg'">{{ r.delta >= 0 ? '+' : '' }}{{ r.delta }}</span>
            </div>
          </div>
          <div class="result-actions">
            <button class="btn lg" @click="newGame">下一手</button>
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
import Confetti from '@/games/doudizhu/components/Confetti.vue';
import HoldemSeat from '../components/HoldemSeat.vue';
import Board from '../components/Board.vue';
import BetControls from '../components/BetControls.vue';
import { useSinglePlayer } from '../useSinglePlayer.js';
import { evaluate, CATEGORY_NAME, CATEGORY_TIER } from '@shared/holdem/evaluator.js';

const router = useRouter();
const sp = useSinglePlayer('你');
const {
  state, game, phase, mySeat, me, myHole, board, pot, currentSeat,
  myFolded, isMyTurn, toCall, canCheck, minRaiseTo, maxRaiseTo,
  newGame, humanFold, humanCheck, humanCall, humanRaise, humanAllIn, Phase,
} = sp;

onMounted(() => newGame());

const n = computed(() => game.value?.players.length || 9);
const sbSeat = computed(() => (game.value ? (game.value.button + 1) % n.value : -1));
const bbSeat = computed(() => (game.value ? (game.value.button + 2) % n.value : -1));
const opponents = computed(() => (game.value ? game.value.players.filter((p) => p.seat !== mySeat) : []));
const rel = (seat) => ((seat - mySeat + n.value) % n.value); // 1..8 环绕位

const myHandType = computed(() => {
  if (!myHole.value.length) return null;
  const cards = [...myHole.value, ...board.value];
  if (cards.length < 5) return null; // 翻牌前不算（仅 2 张）
  const e = evaluate(cards);
  const tier = CATEGORY_TIER[e.category];
  return { name: CATEGORY_NAME[e.category], tier, cls: { 强: 'hi', 中: 'mid', 弱: 'lo' }[tier] };
});

const myDelta = computed(() => game.value?.result?.deltas[mySeat] ?? 0);
const resultWin = computed(() => game.value?.result?.winners?.includes(mySeat));
const centerMsg = computed(() => {
  const g = game.value;
  if (!g || g.phase === Phase.FINISHED) return '';
  if (isMyTurn.value) return canCheck.value ? '轮到你 · 可过牌或加注' : `轮到你 · 跟注需 ${toCall.value}`;
  return `${g.players[g.currentSeat]?.name || ''} 行动中…`;
});
const revealRows = computed(() => {
  const g = game.value;
  if (!g?.result) return [];
  return g.result.hands.map((h) => ({
    seat: h.seat, name: g.players[h.seat].name, cards: h.cards, folded: h.folded,
    catName: h.eval ? CATEGORY_NAME[h.eval.category] : '', delta: h.delta, win: g.result.winners.includes(h.seat),
  }));
});
const resultReason = computed(() => {
  const g = game.value;
  if (!g?.result) return '';
  const r = g.result;
  const nm = (s) => g.players[s].name;
  const winNames = r.winners.map(nm).join('、');
  if (r.winners.includes(mySeat)) {
    const myEval = r.hands[mySeat]?.eval;
    return myEval ? `你以「${CATEGORY_NAME[myEval.category]}」赢得底池 ${r.pot}` : `对手弃牌，你赢得底池 ${r.pot}`;
  }
  if (myFolded.value) return `你已弃牌，本手由 ${winNames} 赢得底池`;
  const wEval = r.hands[r.winners[0]]?.eval;
  const myEval = r.hands[mySeat]?.eval;
  if (wEval && myEval) return `摊牌：${winNames} 的「${CATEGORY_NAME[wEval.category]}」胜过你的「${CATEGORY_NAME[myEval.category]}」`;
  return `${winNames} 赢得本手`;
});

function goHome() { router.push('/'); }
</script>

<style scoped src="./table.css"></style>
