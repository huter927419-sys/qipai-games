<template>
  <component :is="view" v-if="view" />
  <div v-else class="loading">加载中…</div>
</template>

<script setup>
import { computed, shallowRef, watchEffect, defineAsyncComponent } from 'vue';
import { getGame } from '@/core/gameRegistry.js';

const props = defineProps({
  gameId: { type: String, required: true },
  mode: { type: String, default: 'single' }, // 'single' | 'online'
});

const view = shallowRef(null);

watchEffect(() => {
  const game = getGame(props.gameId);
  if (!game) return;
  const loader = props.mode === 'online' ? game.onlineView : game.singleView;
  if (loader) view.value = defineAsyncComponent(loader);
});
</script>

<style scoped>
.loading {
  display: grid;
  place-items: center;
  min-height: 100vh;
  color: #cbd5e1;
  font-size: 18px;
}
</style>
