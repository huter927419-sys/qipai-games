<template>
  <div class="zjh-seat" :class="{ active, folded: player.folded, me, selectable }" @click="selectable && $emit('compare', player.seat)">
    <div class="seat-cards" :class="{ small }">
      <PlayingCard v-for="(c, i) in shownCards" :key="i" :card="c.card" :face-down="c.down" :size="small ? 'sm' : 'md'" disabled />
    </div>
    <div class="seat-info">
      <span class="seat-avatar">{{ player.isAI ? '🤖' : (me ? '😎' : '🙂') }}</span>
      <div class="seat-meta">
        <div class="seat-name">{{ player.name }}<span v-if="me" class="tag-me">我</span></div>
        <div class="seat-sub">
          <span class="bet">投 {{ player.bet }}</span>
          <span v-if="player.folded" class="badge fold">弃</span>
          <span v-else-if="player.looked" class="badge look">看</span>
          <span v-else class="badge blind">闷</span>
        </div>
      </div>
    </div>
    <div v-if="selectable" class="compare-hint">比牌</div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import PlayingCard from '@/games/doudizhu/components/PlayingCard.vue';

const props = defineProps({
  player: { type: Object, required: true }, // { seat,name,isAI,folded,looked,bet,handCount,hand }
  active: { type: Boolean, default: false },
  me: { type: Boolean, default: false },
  small: { type: Boolean, default: false },
  selectable: { type: Boolean, default: false }, // 比牌可选目标
});
defineEmits(['compare']);

// hand 非空（看牌或终局）→ 显示真牌；否则按 handCount 显示牌背
const shownCards = computed(() => {
  const n = props.player.handCount ?? 3;
  if (props.player.hand) return props.player.hand.map((card) => ({ card, down: false }));
  return Array.from({ length: n }, () => ({ card: {}, down: true }));
});
</script>

<style scoped>
.zjh-seat { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 8px; border-radius: 14px; transition: all .2s; }
.zjh-seat.active { background: rgba(244,201,93,.12); box-shadow: 0 0 0 2px var(--gold), 0 0 18px rgba(244,201,93,.3); }
.zjh-seat.folded { opacity: .45; filter: grayscale(.6); }
.zjh-seat.selectable { cursor: pointer; box-shadow: 0 0 0 2px var(--red); animation: pulse 1s infinite; }
.zjh-seat.selectable:hover { background: rgba(220,38,38,.18); }
@keyframes pulse { 50% { box-shadow: 0 0 0 2px var(--red), 0 0 16px rgba(220,38,38,.5); } }
.seat-cards { display: flex; gap: 2px; }
.seat-cards .card { margin-left: -16px; }
.seat-cards .card:first-child { margin-left: 0; }
.seat-info { display: flex; align-items: center; gap: 8px; padding: 4px 10px; border-radius: 999px; background: var(--panel); border: 1px solid var(--panel-border); }
.seat-avatar { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: #243152; font-size: 15px; flex: none; }
.seat-meta { display: flex; flex-direction: column; line-height: 1.2; }
.seat-name { font-weight: 600; font-size: 13px; }
.tag-me { margin-left: 5px; font-size: 11px; color: var(--gold); }
.seat-sub { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--text-dim); }
.badge { padding: 1px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; }
.badge.fold { background: rgba(148,163,184,.2); color: #94a3b8; }
.badge.look { background: rgba(34,197,94,.18); color: var(--green); }
.badge.blind { background: rgba(244,201,93,.18); color: var(--gold); }
.compare-hint { font-size: 11px; color: var(--red); font-weight: 700; }
</style>
