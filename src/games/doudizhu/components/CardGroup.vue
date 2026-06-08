<template>
  <div class="card-group" :class="size">
    <div
      v-for="(c, i) in cards"
      :key="c.id"
      class="slot"
      :style="{ marginLeft: i === 0 ? '0' : overlap }"
    >
      <PlayingCard :card="c" :size="size" />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import PlayingCard from './PlayingCard.vue';

const props = defineProps({
  cards: { type: Array, default: () => [] },
  size: { type: String, default: 'sm' },
});
const overlap = computed(() => (props.size === 'sm' ? '-26px' : '-40px'));
</script>

<style scoped>
.card-group {
  display: flex;
  align-items: center;
}
.slot {
  transition: margin 0.2s ease;
}
</style>
