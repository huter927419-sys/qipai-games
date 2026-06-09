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
        <span class="brand-mini">德州扑克 · 联机</span>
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
      <p class="hint">房间号 {{ state.roomId }} · 等待玩家加入，空位将由 AI 补齐（共 9 座）</p>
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
        <div v-for="p in opponents" :key="p.seat" class="seat-pos" :class="'pos-' + rel(p.seat)">
          <HoldemSeat :player="p" :active="view.currentSeat === p.seat && view.phase !== 'finished'"
            :is-button="view.button === p.seat" :is-s-b="sbSeat === p.seat" :is-b-b="bbSeat === p.seat" />
        </div>
        <div class="center-area">
          <Board :board="view.board" :pot="view.pot" :street="view.phase" />
          <div class="center-msg">{{ centerMsg }}</div>
        </div>
      </div>

      <div class="my-zone" v-if="mePlayer">
        <div class="my-head">
          <span>{{ mePlayer.name }}</span>
          <span v-if="view.button === mySeat" class="badge dealer">D</span>
          <span class="chip">💰 {{ mePlayer.stack }}</span>
          <span v-if="myHandType" class="hand-type" :class="'tier-' + myHandType.cls">当前最佳 {{ myHandType.name }} · {{ myHandType.tier }}</span>
          <span v-if="mePlayer.folded" class="badge fold">已弃牌</span>
        </div>
        <div class="my-cards">
          <PlayingCard v-for="(c, i) in myHole" :key="i" :card="c" size="lg" disabled />
        </div>
        <BetControls v-if="isMyTurn"
          :to-call="view.toCall" :can-check="view.toCall === 0" :min-raise-to="minRaiseTo" :max-raise-to="maxRaiseTo" :pot="view.pot" :bb="view.bb"
          @fold="o.fold" @check="o.check" @call="o.call" @raise="o.raise" @allin="o.allin" />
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
          <h2>{{ resultWin ? '赢得底池！' : (mePlayer?.folded ? '你已弃牌' : '惜败') }}</h2>
          <p class="result-reason">{{ resultReason }}</p>
          <p class="result-sub">底池 {{ view.result.pot }} · 本局 <b :class="myDelta >= 0 ? 'pos' : 'neg'">{{ myDelta >= 0 ? '+' : '' }}{{ myDelta }}</b></p>
          <div class="board-show"><PlayingCard v-for="(c, i) in view.result.board" :key="i" :card="c" size="sm" disabled /></div>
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
import Confetti from '@/games/doudizhu/components/Confetti.vue';
import RoomTable from '@/games/doudizhu/components/RoomTable.vue';
import HoldemSeat from '../components/HoldemSeat.vue';
import Board from '../components/Board.vue';
import BetControls from '../components/BetControls.vue';
import { useOnline } from '../useOnline.js';
import { evaluate, CATEGORY_NAME, CATEGORY_TIER } from '@shared/holdem/evaluator.js';
import { isMuted, toggleMute, unlockAudio } from '@/core/sound.js';

const router = useRouter();
const o = useOnline('holdem');
const { state, connect, dispose, setName, createRoom, joinRoom, leaveRoom, startGame, refreshRooms } = o;

const nick = ref(state.name || '');
const muted = ref(isMuted());
function onToggleMute() { muted.value = toggleMute(); }
onMounted(() => { unlockAudio(); connect(); });
onUnmounted(() => dispose());

const inRoom = computed(() => !!state.roomId);
const view = computed(() => state.view);
const seatList = computed(() => state.roomInfo?.seats || Array(9).fill(null));
const mySeat = computed(() => view.value?.mySeat ?? state.mySeat);
const n = computed(() => view.value?.players.length || 9);
const sbSeat = computed(() => (view.value ? (view.value.button + 1) % n.value : -1));
const bbSeat = computed(() => (view.value ? (view.value.button + 2) % n.value : -1));
const mePlayer = computed(() => view.value?.players.find((p) => p.seat === mySeat.value));
const myHole = computed(() => mePlayer.value?.hole || []);
const opponents = computed(() => (view.value ? view.value.players.filter((p) => p.seat !== mySeat.value) : []));
const rel = (seat) => ((seat - mySeat.value + n.value) % n.value);
const isMyTurn = computed(() => view.value && view.value.phase !== 'finished' && view.value.currentSeat === mySeat.value && mePlayer.value && !mePlayer.value.folded && !mePlayer.value.allIn);
const minRaiseTo = computed(() => {
  const v = view.value, p = mePlayer.value; if (!v || !p) return 0;
  return Math.min(p.bet + p.stack, v.betToCall + v.minRaise);
});
const maxRaiseTo = computed(() => { const p = mePlayer.value; return p ? p.bet + p.stack : 0; });

const myHandType = computed(() => {
  if (!myHole.value.length || !view.value) return null;
  const cards = [...myHole.value, ...view.value.board];
  if (cards.length < 5) return null;
  const e = evaluate(cards);
  const tier = CATEGORY_TIER[e.category];
  return { name: CATEGORY_NAME[e.category], tier, cls: { 强: 'hi', 中: 'mid', 弱: 'lo' }[tier] };
});

const myDelta = computed(() => view.value?.result?.deltas[mySeat.value] ?? 0);
const resultWin = computed(() => view.value?.result?.winners?.includes(mySeat.value));
const centerMsg = computed(() => {
  const v = view.value;
  if (!v || v.phase === 'finished') return '';
  if (isMyTurn.value) return v.toCall === 0 ? '轮到你 · 可过牌或加注' : `轮到你 · 跟注需 ${v.toCall}`;
  return `${v.players[v.currentSeat]?.name || ''} 行动中…`;
});
const revealRows = computed(() => {
  const v = view.value;
  if (!v?.result) return [];
  return v.result.hands.map((h) => ({
    seat: h.seat, name: v.players[h.seat]?.name, cards: h.cards, folded: h.folded,
    catName: h.eval ? CATEGORY_NAME[h.eval.category] : '', delta: h.delta, win: v.result.winners.includes(h.seat),
  }));
});
const resultReason = computed(() => {
  const v = view.value;
  if (!v?.result) return '';
  const r = v.result;
  const nm = (s) => v.players[s]?.name;
  const winNames = r.winners.map(nm).join('、');
  if (r.winners.includes(mySeat.value)) {
    const myEval = r.hands[mySeat.value]?.eval;
    return myEval ? `你以「${CATEGORY_NAME[myEval.category]}」赢得底池 ${r.pot}` : `对手弃牌，你赢得底池 ${r.pot}`;
  }
  if (mePlayer.value?.folded) return `你已弃牌，本手由 ${winNames} 赢得底池`;
  const wEval = r.hands[r.winners[0]]?.eval;
  const myEval = r.hands[mySeat.value]?.eval;
  if (wEval && myEval) return `摊牌：${winNames} 的「${CATEGORY_NAME[wEval.category]}」胜过你的「${CATEGORY_NAME[myEval.category]}」`;
  return `${winNames} 赢得本手`;
});

function saveNick() { if (nick.value.trim()) setName(nick.value.trim()); }
function onCreate() { if (!state.name) saveNick(); createRoom(`${state.name || '玩家'}的房间`); }
function onBack() { if (inRoom.value) leaveRoom(); else router.push('/'); }
function reconnect() { state.kicked = ''; connect(); }
</script>

<style scoped src="./table.css"></style>
