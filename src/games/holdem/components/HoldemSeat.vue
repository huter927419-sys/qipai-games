<template>
  <div class="tex-seat" :class="{ active, folded: player.folded, me }">
    <div class="tex-cards">
      <PlayingCard v-for="(c, i) in shownCards" :key="i" :card="c.card" :face-down="c.down" size="sm" disabled />
    </div>
    <div class="tex-info">
      <div class="tex-name">
        {{ player.name }}
        <span v-if="isButton" class="btn-badge dealer">D</span>
        <span v-if="isSB" class="btn-badge blind">SB</span>
        <span v-if="isBB" class="btn-badge blind">BB</span>
      </div>
      <div class="tex-stack">💰 {{ player.stack }}</div>
    </div>
    <div v-if="player.folded" class="tex-state fold">弃牌</div>
    <div v-else-if="player.allIn" class="tex-state allin">全下</div>
    <div v-if="player.bet > 0" class="tex-bet">{{ player.bet }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import PlayingCard from '@/games/doudizhu/components/PlayingCard.vue';

const props = defineProps({
  player: { type: Object, required: true },
  active: { type: Boolean, default: false },
  me: { type: Boolean, default: false },
  isButton: { type: Boolean, default: false },
  isSB: { type: Boolean, default: false },
  isBB: { type: Boolean, default: false },
});

const shownCards = computed(() => {
  if (props.player.hole) return props.player.hole.map((card) => ({ card, down: false }));
  return [{ card: {}, down: true }, { card: {}, down: true }];
});
</script>

<style scoped>
.tex-seat { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 6px 8px; border-radius: 12px; background: rgba(8,14,28,.55); border: 1px solid var(--panel-border); width: 96px; transition: all .2s; }
.tex-seat.active { box-shadow: 0 0 0 2px var(--gold), 0 0 16px rgba(244,201,93,.35); }
.tex-seat.folded { opacity: .42; filter: grayscale(.6); }
.tex-seat.me { border-color: var(--gold); }
.tex-cards { display: flex; gap: 2px; }
.tex-cards .card { transform: scale(.82); margin: -4px -2px; }
.tex-info { text-align: center; line-height: 1.25; }
.tex-name { font-size: 12px; font-weight: 600; display: flex; align-items: center; gap: 3px; justify-content: center; }
.tex-stack { font-size: 12px; color: var(--gold); font-weight: 700; }
.btn-badge { font-size: 9px; font-weight: 800; padding: 0 4px; border-radius: 6px; }
.btn-badge.dealer { background: #fff; color: #111; }
.btn-badge.blind { background: rgba(99,102,241,.3); color: #c7d2fe; }
.tex-state { position: absolute; top: -8px; left: 50%; transform: translateX(-50%); font-size: 10px; font-weight: 800; padding: 1px 8px; border-radius: 999px; }
.tex-state.fold { background: rgba(148,163,184,.3); color: #cbd5e1; }
.tex-state.allin { background: var(--red); color: #fff; }
.tex-bet { position: absolute; bottom: -22px; left: 50%; transform: translateX(-50%); font-size: 12px; font-weight: 800; color: #2a1c00; background: linear-gradient(180deg, var(--gold), var(--gold-deep)); padding: 1px 9px; border-radius: 999px; box-shadow: 0 2px 5px rgba(0,0,0,.4); white-space: nowrap; }
</style>
