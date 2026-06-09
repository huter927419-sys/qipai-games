<template>
  <div class="online-screen">
    <header class="topbar">
      <button class="btn ghost sm" @click="onBack">← {{ inRoom ? '离开房间' : '返回大厅' }}</button>
      <div class="status">
        <span class="dot" :class="{ on: state.connected }"></span>{{ state.connected ? '已连接' : '连接中…' }}
        <span v-if="state.profile" class="me-score">积分 <b :class="state.profile.score >= 0 ? 'pos' : 'neg'">{{ state.profile.score }}</b> · {{ state.profile.wins }}胜/{{ state.profile.games }}局</span>
      </div>
      <div class="top-right">
        <button class="icon-btn" @click="onToggleMute">{{ muted ? '🔇' : '🔊' }}</button>
        <span class="brand-mini">跑得快 · 联机</span>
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
      <p class="hint">房间号 {{ state.roomId }} · 等待玩家加入，空位将由 AI 补齐</p>
      <div class="seat-cards">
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
        <div class="opp opp-left"><PlayerSeat :player="view.players[leftSeat]" side="left" hide-role :active="view.currentSeat === leftSeat && view.phase !== 'finished'" /></div>
        <div class="opp opp-right"><PlayerSeat :player="view.players[rightSeat]" side="right" hide-role :active="view.currentSeat === rightSeat && view.phase !== 'finished'" /></div>
        <div class="play-zone zone-left"><PlayedArea :entry="view.tableEntries[leftSeat]" from="left" /></div>
        <div class="play-zone zone-right"><PlayedArea :entry="view.tableEntries[rightSeat]" from="right" /></div>
        <div class="play-zone zone-me"><PlayedArea :entry="view.tableEntries[state.mySeat]" from="me" /></div>
      </div>
      <div class="my-area">
        <div class="hand">
          <div v-for="(c, i) in myHand" :key="c.id" class="hand-slot" :style="{ marginLeft: i === 0 ? '0' : handOverlap, zIndex: i }">
            <PlayingCard :card="c" size="lg" :selected="state.selected.has(c.id)" :disabled="view.phase !== 'playing' || !isMyTurn" @toggle="toggle(c)" />
          </div>
        </div>
        <div class="actions" v-if="view.phase === 'playing'">
          <button class="btn ghost" :disabled="!isMyTurn || iHaveControl" @click="pass">不出</button>
          <button class="btn ghost sm" :disabled="!isMyTurn" @click="doHint">提示</button>
          <button class="btn" :disabled="!isMyTurn || !selectedValid" @click="doPlay">出牌<span v-if="comboName" class="combo-name"> · {{ comboName }}</span></button>
        </div>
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
          <h2>{{ resultWin ? '跑得快！' : '没跑掉' }}</h2>
          <p class="result-sub">本局 {{ myDelta >= 0 ? '+' : '' }}{{ myDelta }}</p>
          <div v-if="remainingHands.length" class="reveal-hands">
            <div class="reveal-title">剩余手牌</div>
            <div v-for="p in remainingHands" :key="p.seat" class="reveal-row"><span class="reveal-name">{{ p.name }}</span><CardGroup :cards="p.hand" size="sm" /></div>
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
import PlayerSeat from '@/games/doudizhu/components/PlayerSeat.vue';
import PlayedArea from '@/games/doudizhu/components/PlayedArea.vue';
import CardGroup from '@/games/doudizhu/components/CardGroup.vue';
import Confetti from '@/games/doudizhu/components/Confetti.vue';
import RoomTable from '@/games/doudizhu/components/RoomTable.vue';
import { useOnline } from '@/games/doudizhu/useOnline.js';
import { parseCombo, canBeat, comboTypeName } from '@shared/doudizhu/rules.js';
import { enumerateBeats, enumerateLeads } from '@shared/doudizhu/moves.js';
import { isMuted, toggleMute, unlockAudio } from '@/core/sound.js';

const router = useRouter();
const o = useOnline('paodekuai');
const { state, connect, dispose, setName, createRoom, joinRoom, leaveRoom, startGame, play, pass, refreshRooms } = o;

const nick = ref(state.name || '');
const muted = ref(isMuted());
function onToggleMute() { muted.value = toggleMute(); }
onMounted(() => { unlockAudio(); connect(); });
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
const iHaveControl = computed(() => { const v = view.value; return v && (!v.lastPlay || v.controlSeat === state.mySeat); });
const selectedCards = computed(() => myHand.value.filter((c) => state.selected.has(c.id)));
const selectedCombo = computed(() => (selectedCards.value.length ? parseCombo(selectedCards.value) : null));
const selectedValid = computed(() => {
  if (!selectedCombo.value || selectedCombo.value.type === 'invalid') return false;
  if (!toBeat.value) return true;
  return canBeat(selectedCombo.value, toBeat.value);
});
const comboName = computed(() => (selectedValid.value ? comboTypeName(selectedCombo.value.type) : ''));
const handOverlap = computed(() => (myHand.value.length <= 14 ? '-30px' : '-40px'));
const myDelta = computed(() => view.value?.result?.deltas[state.mySeat] ?? 0);
const resultWin = computed(() => view.value?.result?.winnerSeat === state.mySeat);
const remainingHands = computed(() => {
  const v = view.value;
  if (!v || v.phase !== 'finished') return [];
  return v.players.filter((p) => p.hand && p.hand.length > 0);
});

function toggle(c) { if (!isMyTurn.value || view.value.phase !== 'playing') return; const s = new Set(state.selected); s.has(c.id) ? s.delete(c.id) : s.add(c.id); state.selected = s; }
function doPlay() { if (selectedValid.value) play(selectedCards.value); }
function doHint() {
  const moves = toBeat.value ? enumerateBeats(myHand.value, toBeat.value) : enumerateLeads(myHand.value);
  if (!moves.length) return o.flash(iHaveControl.value ? '没有可出的牌' : '没有能压过的牌');
  moves.sort((a, b) => a.combo.mainValue - b.combo.mainValue || a.cards.length - b.cards.length);
  state.selected = new Set(moves[0].cards.map((c) => c.id));
}
function saveNick() { if (nick.value.trim()) setName(nick.value.trim()); }
function onCreate() { if (!state.name) saveNick(); createRoom(`${state.name || '玩家'}的房间`); }
function onBack() { if (inRoom.value) leaveRoom(); else router.push('/'); }
function reconnect() { state.kicked = ''; connect(); }
</script>

<style scoped src="./online.css"></style>
