<template>
  <div class="online-screen">
    <header class="topbar">
      <button class="btn ghost sm" @click="onBack">← {{ inRoom ? '离开房间' : '返回大厅' }}</button>
      <div class="status">
        <span class="dot" :class="{ on: state.connected }"></span>
        {{ state.connected ? '已连接' : '连接中…' }}
        <span v-if="state.profile" class="me-score">
          积分 <b :class="state.profile.score >= 0 ? 'pos' : 'neg'">{{ state.profile.score }}</b>
          · {{ state.profile.wins }}胜/{{ state.profile.games }}局
        </span>
      </div>
      <div class="top-right">
        <button class="icon-btn" :title="muted ? '取消静音' : '静音'" @click="onToggleMute">{{ muted ? '🔇' : '🔊' }}</button>
        <span class="brand-mini">斗地主 · 联机</span>
      </div>
    </header>

    <!-- ① 昵称 + 房间大厅 -->
    <section v-if="!inRoom" class="lobby-panel">
      <div class="nick-row">
        <span>昵称</span>
        <input v-model="nick" maxlength="12" placeholder="输入昵称" @change="saveNick" />
        <button class="btn sm" @click="saveNick">保存</button>
      </div>

      <div v-if="state.leaderboard.length" class="leaderboard">
        <h3>🏆 积分排行榜</h3>
        <ol>
          <li v-for="(p, i) in state.leaderboard" :key="i" :class="{ me: p.name === state.name }">
            <span class="lb-rank">{{ i + 1 }}</span>
            <span class="lb-name">{{ p.name }}</span>
            <span class="lb-score" :class="p.score >= 0 ? 'pos' : 'neg'">{{ p.score }}</span>
            <span class="lb-wl">{{ p.wins }}胜/{{ p.games }}局</span>
          </li>
        </ol>
      </div>

      <div class="rooms-head">
        <h3>牌桌（{{ state.rooms.length }}）</h3>
        <div>
          <button class="btn ghost sm" @click="refreshRooms">刷新</button>
          <button class="btn sm" @click="onCreate">＋ 创建房间</button>
        </div>
      </div>

      <div v-if="!state.rooms.length" class="empty">暂无房间，点击「创建房间」开一桌吧</div>
      <div class="room-grid">
        <RoomTable v-for="r in state.rooms" :key="r.id" :room="r" @join="joinRoom" />
      </div>
    </section>

    <!-- ② 等待室 -->
    <section v-else-if="!view" class="waiting-panel">
      <h2>{{ state.roomInfo?.name || '房间' }}</h2>
      <p class="hint">房间号 {{ state.roomId }} · 等待玩家加入，空位将由 AI 补齐</p>
      <div class="seat-cards">
        <div v-for="(s, i) in seatList" :key="i" class="seat-card" :class="{ me: i === state.mySeat }">
          <div class="sc-avatar">{{ s ? (s.kind === 'ai' ? '🤖' : '🙂') : '➕' }}</div>
          <div class="sc-name">{{ s ? s.name : '空位' }}</div>
          <div class="sc-tag">{{ i === state.mySeat ? '我' : s ? (s.kind === 'ai' ? 'AI' : '玩家') : '待补位' }}</div>
        </div>
      </div>
      <div class="waiting-actions">
        <button class="btn lg" @click="startGame">开始游戏（空位补 AI）</button>
        <p class="tip">分享房间号 <b>{{ state.roomId }}</b>，好友可在大厅加入</p>
      </div>
    </section>

    <!-- ③ 牌桌 -->
    <template v-else>
      <div class="felt">
        <div class="match-info">
          <span class="chip">底分 {{ view.base || '-' }}</span>
          <span class="chip gold">×{{ view.multiplier }}</span>
        </div>

        <div class="opp opp-left">
          <PlayerSeat
            :player="view.players[leftSeat]"
            side="left"
            :active="view.currentSeat === leftSeat && view.phase !== 'finished'"
            :is-landlord="view.landlordSeat === leftSeat"
            :bid-text="seatDoubleText(leftSeat)"
            :reveal-cards="revealFor(leftSeat)"
          />
        </div>
        <div class="opp opp-right">
          <PlayerSeat
            :player="view.players[rightSeat]"
            side="right"
            :active="view.currentSeat === rightSeat && view.phase !== 'finished'"
            :is-landlord="view.landlordSeat === rightSeat"
            :bid-text="seatDoubleText(rightSeat)"
            :reveal-cards="revealFor(rightSeat)"
          />
        </div>

        <div class="bottom-cards" v-if="view.bottom">
          <span class="bc-label">底牌</span>
          <div class="bc-row">
            <PlayingCard v-for="c in view.bottom" :key="c.id" :card="c" size="sm" />
          </div>
        </div>

        <div class="play-zone zone-left"><PlayedArea :entry="view.tableEntries[leftSeat]" from="left" /></div>
        <div class="play-zone zone-right"><PlayedArea :entry="view.tableEntries[rightSeat]" from="right" /></div>
        <div class="play-zone zone-me"><PlayedArea :entry="view.tableEntries[state.mySeat]" from="me" /></div>

        <div v-if="biddingHint" class="center-hint">{{ biddingHint }}</div>

        <transition name="boom">
          <div v-if="state.flash" class="boom" :class="state.flash">
            <span class="boom-text">{{ state.flash === 'rocket' ? '王 炸！' : '炸 弹！' }}</span>
          </div>
        </transition>
      </div>

      <div class="my-area">
        <div class="hand">
          <div
            v-for="(c, i) in myHand"
            :key="c.id"
            class="hand-slot"
            :style="{ marginLeft: i === 0 ? '0' : handOverlap, zIndex: i }"
          >
            <PlayingCard
              :card="c"
              size="lg"
              :selected="state.selected.has(c.id)"
              :disabled="view.phase !== 'playing' || !isMyTurn"
              @toggle="toggle(c)"
            />
          </div>
        </div>

        <div class="actions">
          <template v-if="view.phase === 'bidding' && view.currentSeat === state.mySeat">
            <span class="action-tip">请叫分：</span>
            <button class="btn ghost" @click="bid(0)">不叫</button>
            <button class="btn" :disabled="view.bidding.currentBid >= 1" @click="bid(1)">1 分</button>
            <button class="btn" :disabled="view.bidding.currentBid >= 2" @click="bid(2)">2 分</button>
            <button class="btn" :disabled="view.bidding.currentBid >= 3" @click="bid(3)">3 分</button>
          </template>
          <template v-else-if="view.phase === 'doubling' && view.currentSeat === state.mySeat">
            <span class="action-tip">{{ view.landlordSeat === state.mySeat ? '地主，是否加倍/明牌？' : '是否加倍？' }}</span>
            <button v-if="view.landlordSeat === state.mySeat" class="btn danger" @click="double('reveal')">明牌 ×4</button>
            <button class="btn" @click="double('double')">加倍 ×2</button>
            <button class="btn ghost" @click="double('none')">不加倍</button>
          </template>
          <template v-else-if="view.phase === 'doubling'">
            <span class="action-tip">等待其他玩家加倍…</span>
          </template>
          <template v-else-if="view.phase === 'playing'">
            <button class="btn ghost" :disabled="!isMyTurn || iHaveControl" @click="pass">不出</button>
            <button class="btn ghost sm" :disabled="!isMyTurn" @click="doHint">提示</button>
            <button class="btn" :disabled="!isMyTurn || !selectedValid" @click="doPlay">
              出牌<span v-if="comboName" class="combo-name"> · {{ comboName }}</span>
            </button>
          </template>
          <template v-else-if="view.phase === 'bidding'">
            <span class="action-tip">等待其他玩家叫分…</span>
          </template>
        </div>
      </div>
    </template>

    <transition name="fade"><div v-if="state.toast" class="toast">{{ state.toast }}</div></transition>

    <!-- 被顶号 -->
    <transition name="fade">
      <div v-if="state.kicked" class="result-overlay">
        <div class="result-card">
          <div class="result-emoji">👋</div>
          <h2>已断开</h2>
          <p class="result-sub">{{ state.kicked }}</p>
          <div class="result-actions">
            <button class="btn lg" @click="reconnect">在此设备重新连接</button>
            <button class="btn ghost" @click="onBack">返回大厅</button>
          </div>
        </div>
      </div>
    </transition>

    <!-- 结算 -->
    <transition name="fade">
      <div v-if="view && view.phase === 'finished' && view.result" class="result-overlay">
        <Confetti v-if="resultWin" />
        <div class="result-card" :class="resultWin ? 'win' : 'lose'">
          <div class="result-emoji">{{ resultWin ? '🎉' : '😖' }}</div>
          <h2>{{ resultWin ? '胜利！' : '失败' }}</h2>
          <p class="result-sub">{{ view.result.winner === 'landlord' ? '地主' : '农民' }}获胜 · 本局 {{ myDelta >= 0 ? '+' : '' }}{{ myDelta }}</p>

          <div v-if="remainingHands.length" class="reveal-hands">
            <div class="reveal-title">剩余手牌</div>
            <div v-for="p in remainingHands" :key="p.seat" class="reveal-row">
              <span class="reveal-name">
                {{ p.name }}<i v-if="view.landlordSeat === p.seat" class="rv-role">地主</i>
              </span>
              <CardGroup :cards="p.hand" size="sm" />
            </div>
          </div>

          <div class="result-actions">
            <button class="btn lg" @click="leaveRoom">返回大厅</button>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import PlayingCard from '../components/PlayingCard.vue';
import PlayerSeat from '../components/PlayerSeat.vue';
import PlayedArea from '../components/PlayedArea.vue';
import CardGroup from '../components/CardGroup.vue';
import Confetti from '../components/Confetti.vue';
import RoomTable from '../components/RoomTable.vue';
import { useOnline } from '../useOnline.js';
import { parseCombo, canBeat, comboTypeName } from '@shared/doudizhu/rules.js';
import { enumerateBeats, enumerateLeads } from '@shared/doudizhu/moves.js';
import { isMuted, toggleMute, unlockAudio } from '@/core/sound.js';

const router = useRouter();
const o = useOnline('doudizhu');
const { state, connect, dispose, setName, createRoom, joinRoom, leaveRoom, startGame, bid, double, play, pass, refreshRooms } = o;

const DOUBLE_TEXT = { none: '不加倍', double: '加倍', reveal: '明牌' };
function seatDoubleText(seat) {
  const v = view.value;
  if (!v || v.phase !== 'doubling' || !v.doubling.choices[seat]) return '';
  return DOUBLE_TEXT[v.doubling.choices[seat]];
}
function revealFor(seat) {
  const v = view.value;
  if (!v || !v.landlordReveal || v.landlordSeat !== seat) return null;
  return v.players[seat].hand;
}

const nick = ref(state.name || '');
const muted = ref(isMuted());
function onToggleMute() {
  muted.value = toggleMute();
}
onMounted(() => {
  unlockAudio();
  connect();
});
onUnmounted(() => dispose());

const inRoom = computed(() => !!state.roomId);
const view = computed(() => state.view);
const seatList = computed(() => state.roomInfo?.seats || [null, null, null]);

const rightSeat = computed(() => (state.mySeat + 1) % 3);
const leftSeat = computed(() => (state.mySeat + 2) % 3);

const myHand = computed(() => view.value?.players[state.mySeat]?.hand || []);
const isMyTurn = computed(() => view.value && view.value.currentSeat === state.mySeat);

const toBeat = computed(() => {
  const v = view.value;
  if (!v || v.phase !== 'playing') return null;
  if (v.lastPlay && v.controlSeat !== state.mySeat) return v.lastPlay.combo;
  return null;
});
const iHaveControl = computed(() => {
  const v = view.value;
  return v && (!v.lastPlay || v.controlSeat === state.mySeat);
});

const selectedCards = computed(() => myHand.value.filter((c) => state.selected.has(c.id)));
const selectedCombo = computed(() => (selectedCards.value.length ? parseCombo(selectedCards.value) : null));
const selectedValid = computed(() => {
  if (!selectedCombo.value || selectedCombo.value.type === 'invalid') return false;
  if (!toBeat.value) return true;
  return canBeat(selectedCombo.value, toBeat.value);
});
const comboName = computed(() => (selectedValid.value ? comboTypeName(selectedCombo.value.type) : ''));

const handOverlap = computed(() => {
  const n = myHand.value.length;
  if (n <= 13) return '-30px';
  if (n <= 17) return '-38px';
  return '-44px';
});

const biddingHint = computed(() => {
  const v = view.value;
  if (!v) return '';
  if (v.phase === 'bidding') return '抢地主';
  if (v.phase === 'doubling') return '加倍阶段';
  return '';
});

const myDelta = computed(() => view.value?.result?.deltas[state.mySeat] ?? 0);
const resultWin = computed(() => myDelta.value >= 0);

// 结算时展示还有剩牌的玩家（服务端在结束阶段已公开所有手牌）
const remainingHands = computed(() => {
  const v = view.value;
  if (!v || v.phase !== 'finished') return [];
  return v.players.filter((p) => p.hand && p.hand.length > 0);
});

function toggle(c) {
  if (!isMyTurn.value || view.value.phase !== 'playing') return;
  const s = new Set(state.selected);
  s.has(c.id) ? s.delete(c.id) : s.add(c.id);
  state.selected = s;
}
function doPlay() {
  if (!selectedValid.value) return;
  play(selectedCards.value);
}
function doHint() {
  const moves = toBeat.value ? enumerateBeats(myHand.value, toBeat.value) : enumerateLeads(myHand.value);
  if (!moves.length) {
    o.flash(iHaveControl.value ? '没有可出的牌' : '没有能压过的牌');
    return;
  }
  moves.sort((a, b) => a.combo.mainValue - b.combo.mainValue || a.cards.length - b.cards.length);
  state.selected = new Set(moves[0].cards.map((c) => c.id));
}

function saveNick() {
  if (nick.value.trim()) setName(nick.value.trim());
}
function onCreate() {
  if (!state.name) saveNick();
  createRoom(`${state.name || '玩家'}的房间`);
}
function statusText(s) {
  return { waiting: '等待中', playing: '游戏中', finished: '已结束' }[s] || s;
}
function onBack() {
  if (inRoom.value) leaveRoom();
  else router.push('/');
}
function reconnect() {
  state.kicked = '';
  connect();
}
</script>

<style scoped>
.online-screen {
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
}
.status {
  font-size: 13px;
  color: var(--text-dim);
  display: flex;
  align-items: center;
  gap: 6px;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--red);
}
.dot.on {
  background: var(--green);
}
.me-score {
  margin-left: 12px;
  color: var(--text-dim);
}
.me-score b.pos {
  color: var(--gold);
}
.me-score b.neg {
  color: var(--red);
}
.pos {
  color: var(--green);
}
.neg {
  color: var(--red);
}
.leaderboard {
  margin-bottom: 22px;
  padding: 16px 18px;
  border-radius: 14px;
  background: var(--panel);
  border: 1px solid var(--panel-border);
}
.leaderboard h3 {
  margin-bottom: 10px;
}
.leaderboard ol {
  list-style: none;
}
.leaderboard li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 7px 8px;
  border-radius: 8px;
  font-size: 14px;
}
.leaderboard li.me {
  background: rgba(244, 201, 93, 0.1);
}
.lb-rank {
  width: 22px;
  text-align: center;
  color: var(--text-mute);
  font-weight: 700;
}
.lb-name {
  flex: 1;
  font-weight: 600;
}
.lb-score {
  width: 60px;
  text-align: right;
  font-weight: 700;
}
.lb-wl {
  width: 90px;
  text-align: right;
  color: var(--text-mute);
  font-size: 12px;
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
}
.icon-btn:hover {
  background: rgba(255, 255, 255, 0.12);
}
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

/* 大厅 */
.lobby-panel {
  max-width: 720px;
  width: 100%;
  margin: 0 auto;
  padding: 24px;
  overflow: auto;
}
.nick-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
}
.nick-row span {
  color: var(--text-dim);
}
.nick-row input {
  flex: 1;
  max-width: 220px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--panel);
  border: 1px solid var(--panel-border);
  color: var(--text);
  font-size: 15px;
  outline: none;
}
.nick-row input:focus {
  border-color: var(--gold);
}
.rooms-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.rooms-head > div {
  display: flex;
  gap: 8px;
}
.empty {
  text-align: center;
  color: var(--text-mute);
  padding: 50px 0;
}
.room-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 16px;
}
.room-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.room-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-radius: 14px;
  background: var(--panel);
  border: 1px solid var(--panel-border);
}
.ri-name {
  font-weight: 600;
  font-size: 16px;
}
.ri-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 5px;
  font-size: 12px;
  color: var(--text-dim);
}
.ri-status.waiting {
  color: var(--green);
}
.ri-status.playing {
  color: var(--gold);
}
.seat-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  margin-right: 3px;
  background: rgba(255, 255, 255, 0.15);
}
.seat-dot.human {
  background: var(--green);
}
.seat-dot.ai {
  background: var(--accent);
}
.ri-seats {
  display: inline-flex;
}

/* 等待室 */
.waiting-panel {
  max-width: 640px;
  margin: 0 auto;
  padding: 40px 24px;
  text-align: center;
}
.waiting-panel h2 {
  font-size: 26px;
}
.waiting-panel .hint {
  color: var(--text-dim);
  margin-top: 8px;
}
.seat-cards {
  display: flex;
  gap: 18px;
  justify-content: center;
  margin: 36px 0;
}
.seat-card {
  width: 130px;
  padding: 22px 14px;
  border-radius: 16px;
  background: var(--panel);
  border: 1px solid var(--panel-border);
}
.seat-card.me {
  border-color: var(--gold);
}
.sc-avatar {
  font-size: 40px;
}
.sc-name {
  margin-top: 10px;
  font-weight: 600;
}
.sc-tag {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-dim);
}
.tip {
  margin-top: 16px;
  color: var(--text-dim);
  font-size: 14px;
}
.tip b {
  color: var(--gold);
}

/* 牌桌（与单机一致风格） */
.felt {
  position: relative;
  flex: 1;
  margin: 14px;
  border-radius: 26px;
  background: radial-gradient(120% 90% at 50% 0%, #15724a 0%, var(--felt-0) 45%, var(--felt-1) 100%);
  border: 2px solid rgba(0, 0, 0, 0.3);
  box-shadow: inset 0 0 80px rgba(0, 0, 0, 0.45), var(--shadow-lg);
  overflow: hidden;
}
.match-info {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 8px;
  z-index: 2;
}
.chip {
  font-size: 13px;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid var(--panel-border);
  color: var(--text-dim);
}
.chip.gold {
  color: var(--gold);
}
.opp {
  position: absolute;
  top: 60px;
}
.opp-left {
  left: 24px;
}
.opp-right {
  right: 24px;
}
.bottom-cards {
  position: absolute;
  top: 54px;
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
}
.my-area {
  padding: 0 18px 18px;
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
  padding: 10px 22px;
  border-radius: 999px;
  font-size: 14px;
  z-index: 50;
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
  margin-top: 6px;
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
.result-actions {
  margin-top: 20px;
}
</style>
