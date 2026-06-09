<template>
  <div class="seat" :class="[side, { active, landlord: isLandlord }]">
    <div class="avatar-wrap">
      <div class="avatar">{{ isLandlord ? '👑' : avatarEmoji }}</div>
      <div v-if="!hideRole && isLandlord" class="role-badge landlord-badge">地主</div>
      <div v-else-if="!hideRole" class="role-badge">农民</div>
      <div v-if="active" class="turn-ring"></div>
    </div>
    <div class="info">
      <div class="name">{{ player.name }}</div>
      <div class="count">
        <span class="card-ico">🂠</span>{{ count }}
        <span v-if="thinking" class="thinking">思考中…</span>
        <span v-else-if="bidText" class="bid-text">{{ bidText }}</span>
      </div>
    </div>
    <!-- 明牌：正面展示手牌 -->
    <div v-if="revealCards && revealCards.length" class="back-fan reveal">
      <div
        v-for="(c, i) in revealCards"
        :key="c.id"
        class="back-card"
        :style="{ marginLeft: i === 0 ? 0 : '-32px' }"
      >
        <PlayingCard :card="c" size="sm" disabled />
      </div>
    </div>
    <!-- 普通：对手手牌背面叠放 -->
    <div v-else class="back-fan">
      <div
        v-for="n in Math.min(count, 14)"
        :key="n"
        class="back-card"
        :style="{ marginLeft: n === 1 ? 0 : '-30px' }"
      >
        <PlayingCard :card="{}" face-down size="sm" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import PlayingCard from './PlayingCard.vue';

const props = defineProps({
  player: { type: Object, required: true },
  side: { type: String, default: 'left' }, // left | right
  active: { type: Boolean, default: false },
  isLandlord: { type: Boolean, default: false },
  thinking: { type: Boolean, default: false },
  bidText: { type: String, default: '' },
  hideRole: { type: Boolean, default: false },
  revealCards: { type: Array, default: null }, // 明牌时展示的正面手牌
});

const avatarEmoji = computed(() => (props.side === 'left' ? '🤖' : '🐼'));
// 兼容：联机视图给 handCount，单机原始状态给 hand 数组
const count = computed(() => props.player.handCount ?? props.player.hand?.length ?? 0);
</script>

<style scoped>
.seat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 150px;
}
.avatar-wrap {
  position: relative;
}
.avatar {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 32px;
  background: linear-gradient(160deg, #243152, #18203a);
  border: 2px solid rgba(255, 255, 255, 0.15);
  box-shadow: var(--shadow-md);
}
.seat.active .avatar {
  border-color: var(--gold);
}
.turn-ring {
  position: absolute;
  inset: -5px;
  border-radius: 50%;
  border: 2px solid var(--gold);
  animation: pulse 1.2s ease-in-out infinite;
}
@keyframes pulse {
  0%,
  100% {
    opacity: 0.4;
    transform: scale(1);
  }
  50% {
    opacity: 1;
    transform: scale(1.08);
  }
}
.role-badge {
  position: absolute;
  bottom: -6px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid var(--panel-border);
  color: var(--text-dim);
  white-space: nowrap;
}
.landlord-badge {
  color: #1a1206;
  background: linear-gradient(180deg, var(--gold), var(--gold-deep));
  border: none;
  font-weight: 700;
}
.info {
  text-align: center;
}
.name {
  font-weight: 600;
  font-size: 15px;
}
.count {
  font-size: 13px;
  color: var(--text-dim);
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 4px;
  justify-content: center;
}
.card-ico {
  color: var(--gold);
}
.thinking {
  color: var(--gold);
  animation: blink 1s ease-in-out infinite;
}
.bid-text {
  color: var(--green);
}
@keyframes blink {
  50% {
    opacity: 0.4;
  }
}
.back-fan {
  display: flex;
  margin-top: 2px;
  height: 60px;
}
.back-card {
  transition: margin 0.2s ease;
}
</style>
