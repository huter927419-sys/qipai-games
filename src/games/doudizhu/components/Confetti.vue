<template>
  <div class="confetti">
    <span
      v-for="p in pieces"
      :key="p.i"
      class="piece"
      :style="{
        left: p.left + '%',
        background: p.color,
        animationDelay: p.delay + 's',
        animationDuration: p.dur + 's',
        width: p.size + 'px',
        height: p.size * 0.6 + 'px',
      }"
    ></span>
  </div>
</template>

<script setup>
const COLORS = ['#f4c95d', '#ef4444', '#34d399', '#6366f1', '#ffffff', '#f59e0b'];
const pieces = Array.from({ length: 90 }, (_, i) => ({
  i,
  left: Math.round((i * 137.5) % 100), // 黄金角散布，避免随机依赖
  color: COLORS[i % COLORS.length],
  delay: ((i % 10) * 0.12).toFixed(2),
  dur: (2.2 + (i % 7) * 0.25).toFixed(2),
  size: 7 + (i % 5) * 2,
}));
</script>

<style scoped>
.confetti {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 120;
}
.piece {
  position: absolute;
  top: -20px;
  border-radius: 2px;
  opacity: 0.95;
  animation-name: fall;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}
@keyframes fall {
  0% {
    transform: translateY(-20px) rotateZ(0deg);
    opacity: 1;
  }
  100% {
    transform: translateY(105vh) rotateZ(720deg);
    opacity: 0.9;
  }
}
</style>
