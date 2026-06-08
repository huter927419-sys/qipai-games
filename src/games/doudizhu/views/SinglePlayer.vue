<template>
  <div class="table-screen">
    <!-- 顶栏 -->
    <header class="topbar">
      <button class="btn ghost sm" @click="goHome">← 退出</button>
      <div class="match-info" v-if="game">
        <span class="chip">底分 {{ game.base || '-' }}</span>
        <span class="chip gold">倍数 ×{{ game.multiplier }}</span>
        <span class="chip">累计积分 <b :class="state.totalScore >= 0 ? 'pos' : 'neg'">{{ state.totalScore }}</b></span>
      </div>
      <div class="top-right">
        <button class="icon-btn" :title="muted ? '取消静音' : '静音'" @click="onToggleMute">
          {{ muted ? '🔇' : '🔊' }}
        </button>
        <span class="brand-mini">斗地主 · 单机</span>
      </div>
    </header>

    <!-- 牌桌 -->
    <div class="felt" v-if="game">
      <!-- 对手座位 -->
      <div class="opp opp-left">
        <PlayerSeat
          :player="game.players[2]"
          side="left"
          :active="currentSeat === 2 && phase !== Phase.FINISHED"
          :is-landlord="game.landlordSeat === 2"
          :thinking="state.busy && currentSeat === 2 && phase === Phase.PLAYING"
          :bid-text="seatLabel(2)"
          :reveal-cards="revealFor(2)"
        />
      </div>
      <div class="opp opp-right">
        <PlayerSeat
          :player="game.players[1]"
          side="right"
          :active="currentSeat === 1 && phase !== Phase.FINISHED"
          :is-landlord="game.landlordSeat === 1"
          :thinking="state.busy && currentSeat === 1 && phase === Phase.PLAYING"
          :bid-text="seatLabel(1)"
          :reveal-cards="revealFor(1)"
        />
      </div>

      <!-- 底牌 -->
      <div class="bottom-cards" v-if="game.bottom">
        <span class="bc-label">底牌</span>
        <div class="bc-row">
          <PlayingCard
            v-for="c in game.bottom"
            :key="c.id"
            :card="c"
            :face-down="phase === Phase.BIDDING"
            size="sm"
          />
        </div>
      </div>

      <!-- 出牌展示区 -->
      <div class="play-zone zone-left">
        <PlayedArea :entry="state.table[2]" from="left" />
      </div>
      <div class="play-zone zone-right">
        <PlayedArea :entry="state.table[1]" from="right" />
      </div>
      <div class="play-zone zone-me">
        <PlayedArea :entry="state.table[0]" from="me" />
      </div>

      <!-- 中央提示 -->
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

    <!-- 我的区域 -->
    <div class="my-area" v-if="game">
      <div class="my-meta">
        <PlayerSeatBadge
          :name="me.name"
          :is-landlord="game.landlordSeat === 0"
          :active="isMyTurn"
        />
      </div>

      <!-- 手牌 -->
      <div class="hand" :key="state.dealId">
        <div
          v-for="(c, i) in myHand"
          :key="c.id"
          class="hand-slot deal-in"
          :style="{ marginLeft: i === 0 ? '0' : handOverlap, zIndex: i, animationDelay: i * 28 + 'ms' }"
        >
          <PlayingCard
            :card="c"
            size="lg"
            :selected="state.selected.has(c.id)"
            :disabled="phase !== Phase.PLAYING || !isMyTurn"
            @toggle="toggleCard(c)"
          />
        </div>
      </div>

      <!-- 操作栏 -->
      <div class="actions">
        <!-- 叫分 -->
        <template v-if="phase === Phase.BIDDING && currentSeat === 0">
          <span class="action-tip">请叫分：</span>
          <button class="btn ghost" @click="humanBid(0)">不叫</button>
          <button class="btn" :disabled="game.bidding.currentBid >= 1" @click="humanBid(1)">1 分</button>
          <button class="btn" :disabled="game.bidding.currentBid >= 2" @click="humanBid(2)">2 分</button>
          <button class="btn" :disabled="game.bidding.currentBid >= 3" @click="humanBid(3)">3 分</button>
        </template>

        <!-- 加倍 -->
        <template v-else-if="phase === Phase.DOUBLING && currentSeat === 0">
          <span class="action-tip">{{ game.landlordSeat === 0 ? '地主，是否加倍/明牌？' : '是否加倍？' }}</span>
          <button v-if="game.landlordSeat === 0" class="btn danger" @click="humanDouble('reveal')">明牌 ×4</button>
          <button class="btn" @click="humanDouble('double')">加倍 ×2</button>
          <button class="btn ghost" @click="humanDouble('none')">不加倍</button>
        </template>
        <template v-else-if="phase === Phase.DOUBLING">
          <span class="action-tip">等待其他玩家加倍…</span>
        </template>

        <!-- 出牌 -->
        <template v-else-if="phase === Phase.PLAYING">
          <button class="btn ghost" :disabled="!isMyTurn || iHaveControl" @click="humanPass">不出</button>
          <button class="btn ghost sm" :disabled="!isMyTurn" @click="hint">提示</button>
          <button
            class="btn"
            :disabled="!isMyTurn || !selectedCards.length || !selectedValid"
            @click="humanPlay"
          >
            出牌<span v-if="selectedCombo && selectedValid" class="combo-name"> · {{ comboName }}</span>
          </button>
        </template>

        <template v-else-if="phase === Phase.BIDDING">
          <span class="action-tip">等待其他玩家叫分…</span>
        </template>
      </div>
    </div>

    <!-- Toast -->
    <transition name="fade">
      <div v-if="state.toast" class="toast">{{ state.toast }}</div>
    </transition>

    <!-- 结算 -->
    <transition name="fade">
      <div v-if="state.showResult && game?.result" class="result-overlay">
        <Confetti v-if="resultWin" />
        <div class="result-card" :class="resultWin ? 'win' : 'lose'">
          <div class="result-emoji">{{ resultWin ? '🎉' : '😖' }}</div>
          <h2>{{ resultWin ? '胜利！' : '失败' }}</h2>
          <p class="result-sub">{{ game.result.winner === 'landlord' ? '地主' : '农民' }}获胜</p>

          <!-- 剩余手牌（没出完的牌）-->
          <div v-if="remainingHands.length" class="reveal-hands">
            <div class="reveal-title">剩余手牌</div>
            <div v-for="p in remainingHands" :key="p.seat" class="reveal-row">
              <span class="reveal-name">
                {{ p.name }}<i v-if="game.landlordSeat === p.seat" class="rv-role">地主</i>
              </span>
              <CardGroup :cards="p.hand" size="sm" />
            </div>
          </div>

          <div class="result-detail">
            <div><span>底分</span><b>{{ game.result.base }}</b></div>
            <div><span>倍数</span><b>×{{ game.result.multiplier }}</b></div>
            <div v-if="game.result.spring"><span>春天</span><b>🌸</b></div>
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
import { computed, onMounted, onUnmounted, ref, h } from 'vue';
import { useRouter } from 'vue-router';
import PlayingCard from '../components/PlayingCard.vue';
import PlayerSeat from '../components/PlayerSeat.vue';
import PlayedArea from '../components/PlayedArea.vue';
import CardGroup from '../components/CardGroup.vue';
import Confetti from '../components/Confetti.vue';
import { useSinglePlayer } from '../useSinglePlayer.js';
import { comboTypeName, canBeat } from '@shared/doudizhu/rules.js';
import { isMuted, toggleMute, unlockAudio } from '@/core/sound.js';

const router = useRouter();
const sp = useSinglePlayer('你');
const {
  state, game, phase, me, myHand, currentSeat, isMyTurn, toBeat, iHaveControl,
  selectedCards, selectedCombo, newGame, toggleCard, humanBid, humanDouble, humanPlay, humanPass, hint, Phase,
} = sp;

// 地主明牌时，把其正面手牌传给对应对手座位
function revealFor(seat) {
  const g = game.value;
  if (!g || !g.landlordReveal || g.landlordSeat !== seat) return null;
  return g.players[seat].hand;
}
const DOUBLE_TEXT = { none: '不加倍', double: '加倍', reveal: '明牌' };

const muted = ref(isMuted());
function onToggleMute() {
  muted.value = toggleMute();
}

onMounted(() => {
  unlockAudio();
  newGame();
});
onUnmounted(() => {});

const handOverlap = computed(() => {
  const n = myHand.value.length;
  // 牌多时收紧间距
  if (n <= 13) return '-30px';
  if (n <= 17) return '-38px';
  return '-44px';
});

const selectedValid = computed(() => {
  if (!selectedCombo.value || selectedCombo.value.type === 'invalid') return false;
  if (!toBeat.value) return true;
  return canBeat(selectedCombo.value, toBeat.value);
});

const comboName = computed(() => (selectedCombo.value ? comboTypeName(selectedCombo.value.type) : ''));

const myDelta = computed(() => game.value?.result?.deltas[0] ?? 0);
const resultWin = computed(() => myDelta.value >= 0);

// 结算时展示还有剩牌的玩家（赢家手牌为空）
const remainingHands = computed(() => {
  const g = game.value;
  if (!g || g.phase !== Phase.FINISHED) return [];
  return g.players.filter((p) => p.hand && p.hand.length > 0);
});

const centerHint = computed(() => {
  const g = game.value;
  if (!g) return '';
  if (g.phase === Phase.BIDDING) return '抢地主';
  if (g.phase === Phase.DOUBLING) return '加倍阶段';
  if (g.phase === Phase.PLAYING && isMyTurn.value) {
    return iHaveControl.value ? '请出牌（你先手）' : '请出牌或不出';
  }
  return '';
});

// 座位上方的状态文字：叫分阶段显示叫分，加倍阶段显示加倍选择
function seatLabel(seat) {
  const g = game.value;
  if (!g) return '';
  if (g.phase === Phase.DOUBLING && g.doubling.choices[seat]) {
    return DOUBLE_TEXT[g.doubling.choices[seat]];
  }
  if (g.phase === Phase.BIDDING) {
    const log = g.log.filter((l) => l.startsWith(g.players[seat].name));
    const last = log[log.length - 1] || '';
    if (last.includes('叫')) return last.split(' ').slice(1).join('');
    if (last.includes('不叫')) return '不叫';
  }
  return '';
}

function goHome() {
  router.push('/');
}

// 内联小徽标组件
const PlayerSeatBadge = {
  props: { name: String, isLandlord: Boolean, active: Boolean },
  setup(p) {
    return () =>
      h('div', { class: ['me-badge', { active: p.active, landlord: p.isLandlord }] }, [
        h('span', { class: 'me-avatar' }, p.isLandlord ? '👑' : '😎'),
        h('span', { class: 'me-name' }, p.name),
        h('span', { class: 'me-role' }, p.isLandlord ? '地主' : '农民'),
      ]);
  },
};
</script>

<style scoped>
.table-screen {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
}
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  background: rgba(8, 14, 28, 0.6);
  border-bottom: 1px solid var(--panel-border);
  backdrop-filter: blur(6px);
  z-index: 5;
}
.match-info {
  display: flex;
  gap: 10px;
}
.chip {
  font-size: 13px;
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--panel);
  border: 1px solid var(--panel-border);
  color: var(--text-dim);
}
.chip.gold {
  color: var(--gold);
  border-color: rgba(244, 201, 93, 0.4);
}
.top-right {
  display: flex;
  align-items: center;
  gap: 12px;
}
.brand-mini {
  color: var(--text-mute);
  font-size: 13px;
}
.icon-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--panel);
  border: 1px solid var(--panel-border);
  font-size: 17px;
  line-height: 1;
  transition: background 0.2s ease;
}
.icon-btn:hover {
  background: rgba(255, 255, 255, 0.12);
}

/* 炸弹/王炸特效 */
.boom {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: grid;
  place-items: center;
  pointer-events: none;
}
.boom.bomb {
  background: radial-gradient(circle at 50% 50%, rgba(255, 120, 40, 0.35), transparent 60%);
}
.boom.rocket {
  background: radial-gradient(circle at 50% 50%, rgba(255, 80, 80, 0.4), rgba(99, 102, 241, 0.2) 40%, transparent 65%);
}
.boom-text {
  font-size: 56px;
  font-weight: 900;
  letter-spacing: 0.1em;
  color: #fff;
  text-shadow: 0 0 18px rgba(255, 140, 60, 0.9), 0 4px 12px rgba(0, 0, 0, 0.6);
  animation: boomPop 0.7s ease-out;
}
.boom.rocket .boom-text {
  text-shadow: 0 0 18px rgba(255, 90, 90, 0.9), 0 0 30px rgba(99, 102, 241, 0.8);
}
@keyframes boomPop {
  0% {
    transform: scale(0.3) rotate(-8deg);
    opacity: 0;
  }
  40% {
    transform: scale(1.25) rotate(3deg);
    opacity: 1;
  }
  100% {
    transform: scale(1) rotate(0);
    opacity: 0;
  }
}
.boom-enter-active,
.boom-leave-active {
  transition: opacity 0.2s ease;
}
.boom-enter-from,
.boom-leave-to {
  opacity: 0;
}

.felt {
  position: relative;
  flex: 1;
  margin: 14px;
  border-radius: 26px;
  background:
    radial-gradient(120% 90% at 50% 0%, #15724a 0%, var(--felt-0) 45%, var(--felt-1) 100%);
  border: 2px solid rgba(0, 0, 0, 0.3);
  box-shadow: inset 0 0 80px rgba(0, 0, 0, 0.45), var(--shadow-lg);
  overflow: hidden;
}
.felt::after {
  content: '斗地主';
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 90px;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.04);
  letter-spacing: 0.3em;
  pointer-events: none;
}
.opp {
  position: absolute;
  top: 20px;
}
.opp-left {
  left: 24px;
}
.opp-right {
  right: 24px;
}
.bottom-cards {
  position: absolute;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
}
.bc-label {
  display: block;
  color: rgba(255, 255, 255, 0.7);
  font-size: 12px;
  margin-bottom: 6px;
}
.bc-row {
  display: flex;
  gap: 6px;
}
.play-zone {
  position: absolute;
  display: grid;
  place-items: center;
  min-height: 80px;
}
/* 三家出牌都聚拢到牌桌中央，按方向略微偏置以便分辨谁出的 */
.zone-left {
  left: 32%;
  top: 40%;
  transform: translate(-50%, -50%);
}
.zone-right {
  left: 68%;
  top: 40%;
  transform: translate(-50%, -50%);
}
.zone-me {
  left: 50%;
  top: 62%;
  transform: translate(-50%, -50%);
}
.center-hint {
  position: absolute;
  left: 50%;
  top: 52%;
  transform: translate(-50%, -50%);
  color: var(--gold);
  font-size: 18px;
  font-weight: 700;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
  letter-spacing: 0.1em;
  pointer-events: none;
}

.my-area {
  padding: 0 18px 18px;
}
.my-meta {
  display: flex;
  align-items: center;
  margin-bottom: 6px;
}
.hand {
  display: flex;
  justify-content: center;
  align-items: flex-end;
  min-height: 120px;
  padding-top: 22px;
}
.hand-slot {
  transition: margin 0.2s ease;
}
.hand-slot.deal-in {
  animation: dealIn 0.42s cubic-bezier(0.2, 0.8, 0.3, 1.1) both;
}
@keyframes dealIn {
  0% {
    opacity: 0;
    transform: translateY(70px) scale(0.8) rotate(-6deg);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1) rotate(0);
  }
}
.actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-top: 14px;
  min-height: 48px;
}
.action-tip {
  color: var(--text-dim);
}
.combo-name {
  font-size: 13px;
  opacity: 0.8;
}

.toast {
  position: fixed;
  top: 78px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(15, 23, 42, 0.95);
  border: 1px solid var(--panel-border);
  color: var(--text);
  padding: 10px 22px;
  border-radius: 999px;
  font-size: 14px;
  z-index: 50;
  box-shadow: var(--shadow-md);
}

.result-overlay {
  position: fixed;
  inset: 0;
  background: rgba(5, 8, 16, 0.7);
  backdrop-filter: blur(6px);
  display: grid;
  place-items: center;
  z-index: 100;
}
.result-card {
  width: min(420px, 90vw);
  padding: 34px;
  border-radius: 24px;
  text-align: center;
  background: linear-gradient(160deg, var(--bg-2), var(--bg-1));
  border: 1px solid var(--panel-border);
  box-shadow: var(--shadow-lg);
}
.result-card.win {
  border-color: rgba(244, 201, 93, 0.5);
  box-shadow: 0 0 60px rgba(244, 201, 93, 0.2), var(--shadow-lg);
}
.result-emoji {
  font-size: 64px;
}
.result-card h2 {
  font-size: 30px;
  margin-top: 6px;
}
.result-sub {
  color: var(--text-dim);
  margin-top: 4px;
}
.reveal-hands {
  margin: 16px 0 4px;
  padding: 12px;
  border-radius: 12px;
  background: rgba(0, 0, 0, 0.25);
  border: 1px solid var(--panel-border);
}
.reveal-title {
  font-size: 13px;
  color: var(--text-dim);
  margin-bottom: 10px;
}
.reveal-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.reveal-row:last-child {
  margin-bottom: 0;
}
.reveal-name {
  width: 56px;
  flex: none;
  text-align: left;
  font-size: 13px;
  font-weight: 600;
}
.rv-role {
  display: block;
  font-size: 11px;
  font-style: normal;
  color: var(--gold);
}
.result-detail {
  margin: 22px 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.result-detail > div {
  display: flex;
  justify-content: space-between;
  padding: 8px 16px;
  border-radius: 10px;
  background: var(--panel);
}
.result-detail span {
  color: var(--text-dim);
}
.result-detail .big {
  background: rgba(244, 201, 93, 0.1);
  font-size: 18px;
}
.pos {
  color: var(--green);
}
.neg {
  color: var(--red);
}
.result-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}

:deep(.me-badge) {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px 4px 4px;
  border-radius: 999px;
  background: var(--panel);
  border: 1px solid var(--panel-border);
}
:deep(.me-badge.active) {
  border-color: var(--gold);
}
:deep(.me-avatar) {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #243152;
  font-size: 16px;
}
:deep(.me-name) {
  font-weight: 600;
}
:deep(.me-role) {
  font-size: 12px;
  color: var(--text-dim);
}
:deep(.me-badge.landlord .me-role) {
  color: var(--gold);
}
</style>
