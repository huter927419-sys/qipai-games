<template>
  <div class="table-screen">
    <header class="topbar">
      <button class="btn ghost sm" @click="onBack">← {{ inRoom ? '离开房间' : '返回大厅' }}</button>
      <div class="status">
        <span class="dot" :class="{ on: state.connected }"></span>{{ state.connected ? '已连接' : '连接中…' }}
        <span v-if="state.profile" class="me-score">积分 <b :class="state.profile.score >= 0 ? 'pos' : 'neg'">{{ state.profile.score }}</b></span>
      </div>
      <div class="top-right">
        <button class="icon-btn" @click="onToggleMute">{{ muted ? '🔇' : '🔊' }}</button>
        <span class="brand-mini">炸金花 · 联机</span>
      </div>
    </header>

    <!-- 大厅 -->
    <section v-if="!inRoom" class="lobby-panel">
      <div class="nick-row"><span>昵称</span><input v-model="nick" maxlength="12" placeholder="输入昵称" @change="saveNick" /><button class="btn sm" @click="saveNick">保存</button></div>
      <div v-if="state.leaderboard.length" class="leaderboard">
        <h3>🏆 积分排行榜</h3>
        <ol><li v-for="(p, i) in state.leaderboard" :key="i" :class="{ me: p.name === state.name }"><span class="lb-rank">{{ i + 1 }}</span><span class="lb-name">{{ p.name }}</span><span class="lb-score" :class="p.score >= 0 ? 'pos' : 'neg'">{{ p.score }}</span><span class="lb-wl">{{ p.wins }}胜/{{ p.games }}局</span></li></ol>
      </div>
      <div class="rooms-head"><h3>牌桌（{{ state.rooms.length }}）</h3><div><button class="btn ghost sm" @click="refreshRooms">刷新</button><button class="btn sm" @click="onCreate">＋ 创建房间</button></div></div>
      <div v-if="!state.rooms.length" class="empty">暂无房间，点击「创建房间」开一桌吧</div>
      <div class="room-grid"><RoomTable v-for="r in state.rooms" :key="r.id" :room="r" @join="joinRoom" /></div>
    </section>

    <!-- 等待室 -->
    <section v-else-if="!view" class="waiting-panel">
      <h2>{{ state.roomInfo?.name || '房间' }}</h2>
      <p class="hint">房间号 {{ state.roomId }} · 等待玩家加入，空位将由 AI 补齐（共 5 座）</p>
      <div class="seat-cards-wait">
        <div v-for="(s, i) in seatList" :key="i" class="seat-card" :class="{ me: i === state.mySeat }">
          <div class="sc-avatar">{{ s ? (s.kind === 'ai' ? '🤖' : '🙂') : '➕' }}</div>
          <div class="sc-name">{{ s ? s.name : '空位' }}</div>
          <div class="sc-tag">{{ i === state.mySeat ? '我' : s ? (s.kind === 'ai' ? 'AI' : '玩家') : '待补位' }}</div>
        </div>
      </div>
      <button class="btn lg" @click="startGame">开始游戏（空位补 AI）</button>
      <p class="tip">分享房间号 <b>{{ state.roomId }}</b>，好友可在大厅加入</p>
    </section>

    <!-- 牌桌 -->
    <template v-else>
      <div class="felt">
        <div class="opps">
          <ZjhSeat v-for="p in opponents" :key="p.seat" :player="p"
            :active="view.currentSeat === p.seat && view.phase !== 'finished'"
            :selectable="compareMode && !p.folded"
            small @compare="doCompare" />
        </div>
        <div class="center-pot">
          <PotDisplay :pot="view.pot" :stake="view.stake" :max-stake="view.maxStake" />
          <div class="center-msg">{{ centerMsg }}</div>
        </div>
      </div>

      <div class="my-zone">
        <div class="my-head">
          <span>{{ mePlayer?.name || '我' }}</span>
          <span class="badge" :class="myFolded ? 'fold' : (view.myLooked ? 'look' : 'blind')">{{ myFolded ? '已弃牌' : (view.myLooked ? '已看牌' : '闷牌中') }}</span>
          <span v-if="myHandType" class="hand-type" :class="'tier-' + myHandType.cls">牌型 {{ myHandType.name }} · {{ myHandType.tier }}</span>
          <span>本局投入 {{ mePlayer?.bet ?? 0 }}</span>
        </div>
        <div class="my-cards" :class="{ hidden: !view.myLooked, peekable: !view.myLooked && isMyTurn }" @click="!view.myLooked && isMyTurn && peek()">
          <PlayingCard v-for="(c, i) in myCards" :key="i" :card="c.card" :face-down="c.down" size="lg" disabled />
          <div v-if="!view.myLooked && !myFolded" class="peek-overlay">
            <span v-if="isMyTurn">👆 点此看牌<small>（看后下注翻倍）</small></span>
            <span v-else>🔒 闷牌中</span>
          </div>
        </div>
        <BettingPanel v-if="isMyTurn && !myFolded"
          :to-call="view.toCall" :stake="view.stake" :max-stake="view.maxStake" :looked="view.myLooked"
          :can-compare="aliveOthers >= 1" :compare-mode="compareMode"
          @peek="peek" @call="call" @raise="onRaise"
          @begin-compare="compareMode = true" @cancel-compare="compareMode = false" @fold="fold" />
      </div>
    </template>

    <transition name="fade"><div v-if="state.toast" class="toast">{{ state.toast }}</div></transition>
    <transition name="fade">
      <div v-if="state.kicked" class="result-overlay"><div class="result-card"><div class="result-emoji">👋</div><h2>已断开</h2><p class="result-sub">{{ state.kicked }}</p><div class="result-actions"><button class="btn lg" @click="reconnect">重新连接</button><button class="btn ghost" @click="onBack">返回大厅</button></div></div></div>
    </transition>
    <transition name="fade">
      <div v-if="view && view.phase === 'finished' && view.result" class="result-overlay">
        <Confetti v-if="resultWin" />
        <div class="result-card" :class="resultWin ? 'win' : 'lose'">
          <div class="result-emoji">{{ resultWin ? '🎉' : '😖' }}</div>
          <h2>{{ resultWin ? '通杀！赢得底池' : (myFolded ? '你已弃牌' : '惜败') }}</h2>
          <p class="result-reason">{{ resultReason }}</p>
          <p class="result-sub">底池 {{ view.result.pot }} · 本局 <b :class="myDelta >= 0 ? 'pos' : 'neg'">{{ myDelta >= 0 ? '+' : '' }}{{ myDelta }}</b></p>
          <div class="reveal-hands">
            <div class="reveal-title">🃏 全场亮牌</div>
            <div v-for="r in revealRows" :key="r.seat" class="reveal-row" :class="{ mine: r.seat === mySeat }">
              <span class="reveal-name" :class="{ winner: r.seat === view.result.winnerSeat }">{{ r.name }}{{ r.seat === view.result.winnerSeat ? ' 👑' : '' }}</span>
              <span class="reveal-cat">{{ r.catName }}</span>
              <div class="reveal-cards"><PlayingCard v-for="c in r.cards" :key="c.id" :card="c" size="sm" disabled /></div>
              <span class="reveal-delta" :class="r.delta >= 0 ? 'pos' : 'neg'">{{ r.delta >= 0 ? '+' : '' }}{{ r.delta }}</span>
            </div>
          </div>
          <div class="result-actions"><button class="btn lg" @click="leaveRoom">返回大厅</button></div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import PlayingCard from '@/games/doudizhu/components/PlayingCard.vue';
import CardGroup from '@/games/doudizhu/components/CardGroup.vue';
import Confetti from '@/games/doudizhu/components/Confetti.vue';
import RoomTable from '@/games/doudizhu/components/RoomTable.vue';
import ZjhSeat from '../components/ZjhSeat.vue';
import PotDisplay from '../components/PotDisplay.vue';
import BettingPanel from '../components/BettingPanel.vue';
import { useOnline } from '../useOnline.js';
import { evaluateHand, CATEGORY_NAME, CATEGORY_TIER } from '@shared/zhajinhua/rules.js';
import { isMuted, toggleMute, unlockAudio } from '@/core/sound.js';

const router = useRouter();
const o = useOnline('zhajinhua');
const { state, connect, dispose, setName, createRoom, joinRoom, leaveRoom, startGame, refreshRooms } = o;

const nick = ref(state.name || '');
const muted = ref(isMuted());
const compareMode = ref(false);
function onToggleMute() { muted.value = toggleMute(); }
onMounted(() => { unlockAudio(); connect(); });
onUnmounted(() => dispose());

const inRoom = computed(() => !!state.roomId);
const view = computed(() => state.view);
const seatList = computed(() => state.roomInfo?.seats || [null, null, null, null, null]);
const mySeat = computed(() => view.value?.mySeat ?? state.mySeat);
const mePlayer = computed(() => view.value?.players.find((p) => p.seat === mySeat.value));
const myFolded = computed(() => !!mePlayer.value?.folded);
const opponents = computed(() => (view.value ? view.value.players.filter((p) => p.seat !== mySeat.value) : []));
const aliveOthers = computed(() => opponents.value.filter((p) => !p.folded).length);
const isMyTurn = computed(() => view.value && view.value.phase === 'betting' && view.value.currentSeat === mySeat.value);
const myCards = computed(() => {
  const p = mePlayer.value;
  if (!p) return [];
  if (p.hand) return p.hand.map((card) => ({ card, down: false }));
  return Array.from({ length: p.handCount ?? 3 }, () => ({ card: {}, down: true }));
});
const myHandType = computed(() => {
  const p = mePlayer.value;
  if (!view.value?.myLooked || !p?.hand || p.hand.length < 3) return null;
  const e = evaluateHand(p.hand);
  const tier = CATEGORY_TIER[e.category];
  return { name: CATEGORY_NAME[e.category], tier, cls: { 强: 'hi', 中: 'mid', 弱: 'lo' }[tier] };
});
const myDelta = computed(() => view.value?.result?.deltas[mySeat.value] ?? 0);
const resultWin = computed(() => view.value?.result?.winnerSeat === mySeat.value);
const resultReason = computed(() => {
  const v = view.value;
  if (!v?.result) return '';
  const r = v.result;
  const cat = (seat) => CATEGORY_NAME[r.hands[seat].eval.category];
  const nm = (seat) => v.players[seat]?.name;
  const w = r.winnerSeat;
  const seat = mySeat.value;
  if (w === seat) return `你以「${cat(seat)}」赢得底池 ${r.pot}`;
  if (myFolded.value) {
    const lc = v.lastCompare;
    if (lc && lc.loser === seat) return `比牌失利：你的「${cat(seat)}」不敌 ${nm(lc.winner)} 的「${cat(lc.winner)}」，已出局`;
    return `你主动弃牌放弃本局，最终由 ${nm(w)}（${cat(w)}）赢得底池`;
  }
  return `摊牌比大小：${nm(w)} 的「${cat(w)}」最大，你的「${cat(seat)}」较小`;
});
const centerMsg = computed(() => {
  const v = view.value;
  if (!v || v.phase === 'finished') return '';
  if (compareMode.value) return '选择一名玩家比牌';
  if (isMyTurn.value) return v.myLooked ? `轮到你 · 跟注 ${v.toCall}` : '轮到你 · 可看牌或闷下注';
  return `${v.players[v.currentSeat]?.name || ''} 行动中…`;
});
const revealRows = computed(() => {
  const v = view.value;
  if (!v?.result) return [];
  return v.result.hands.map((h) => ({
    seat: h.seat, name: v.players[h.seat]?.name, cards: h.cards,
    catName: CATEGORY_NAME[h.eval.category], delta: v.result.deltas[h.seat],
  }));
});

function peek() { o.peek(); }
function call() { o.call(); }
function onRaise(stake) { o.raise(stake); }
function fold() { o.fold(); }
function doCompare(targetSeat) { compareMode.value = false; o.compare(targetSeat); }

function saveNick() { if (nick.value.trim()) setName(nick.value.trim()); }
function onCreate() { if (!state.name) saveNick(); createRoom(`${state.name || '玩家'}的房间`); }
function onBack() { if (inRoom.value) leaveRoom(); else router.push('/'); }
function reconnect() { state.kicked = ''; connect(); }
</script>

<style scoped src="./table.css"></style>
