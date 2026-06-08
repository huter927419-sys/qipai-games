<template>
  <transition :name="'fly-' + from" mode="out-in">
    <div v-if="entry && entry.type === 'play'" :key="entryKey" class="played">
      <CardGroup :cards="entry.cards" size="sm" />
    </div>
    <div v-else-if="entry && entry.type === 'pass'" :key="'pass'" class="pass-bubble">不出</div>
  </transition>
</template>

<script setup>
import { computed } from 'vue';
import CardGroup from './CardGroup.vue';

const props = defineProps({
  entry: { type: Object, default: null }, // { type:'play'|'pass', cards }
  from: { type: String, default: 'me' }, // me | left | right —— 决定飞入方向
});

// 用牌的 id 串作为 key，保证每手新牌都触发进入动画
const entryKey = computed(() =>
  props.entry && props.entry.cards ? props.entry.cards.map((c) => c.id).join(',') : 'none'
);
</script>

<style scoped>
.played {
  filter: drop-shadow(0 8px 14px rgba(0, 0, 0, 0.45));
}
.pass-bubble {
  padding: 8px 18px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.18);
  color: #f1f5f9;
  font-weight: 600;
  font-size: 15px;
}

/* 飞入动画：从各自玩家方向甩向桌面中心 */
.fly-me-enter-active,
.fly-left-enter-active,
.fly-right-enter-active {
  transition: transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1.2), opacity 0.28s ease;
}
.fly-me-leave-active,
.fly-left-leave-active,
.fly-right-leave-active {
  transition: transform 0.18s ease, opacity 0.18s ease;
}
.fly-me-leave-to,
.fly-left-leave-to,
.fly-right-leave-to {
  opacity: 0;
  transform: scale(0.85);
}
.fly-me-enter-from {
  opacity: 0;
  transform: translateY(90px) scale(0.7);
}
.fly-left-enter-from {
  opacity: 0;
  transform: translate(-120px, -40px) scale(0.7) rotate(-12deg);
}
.fly-right-enter-from {
  opacity: 0;
  transform: translate(120px, -40px) scale(0.7) rotate(12deg);
}
</style>
