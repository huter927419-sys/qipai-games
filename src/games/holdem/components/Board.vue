<template>
  <div class="board">
    <div class="pot-label">底池 <b>{{ pot }}</b></div>
    <div class="board-cards">
      <template v-for="i in 5" :key="i">
        <PlayingCard v-if="board[i - 1]" :card="board[i - 1]" size="md" disabled />
        <div v-else class="card-slot"></div>
      </template>
    </div>
    <div v-if="street" class="street-label">{{ streetName }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import PlayingCard from '@/games/doudizhu/components/PlayingCard.vue';

const props = defineProps({
  board: { type: Array, default: () => [] },
  pot: { type: Number, default: 0 },
  street: { type: String, default: '' },
});
const streetName = computed(() => ({ preflop: '翻牌前', flop: '翻牌', turn: '转牌', river: '河牌', finished: '摊牌' }[props.street] || ''));
</script>

<style scoped>
.board { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.pot-label { font-size: 16px; color: var(--gold); font-weight: 700; text-shadow: 0 2px 6px rgba(0,0,0,.6); }
.pot-label b { font-size: 22px; }
.board-cards { display: flex; gap: 6px; }
.card-slot { width: 64px; height: 90px; border-radius: 9px; border: 1.5px dashed rgba(255,255,255,.14); background: rgba(255,255,255,.03); }
.street-label { font-size: 13px; color: var(--text-dim); letter-spacing: .15em; }
</style>
