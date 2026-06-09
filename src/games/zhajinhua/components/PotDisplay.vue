<template>
  <div class="pot">
    <div class="pot-chips">
      <span class="chip-stack" v-for="i in stacks" :key="i"></span>
      <span class="pot-coin">🪙</span>
    </div>
    <div class="pot-amt">底池 <b>{{ pot }}</b></div>
    <div class="pot-stake">单注 {{ stake }}<span v-if="maxStake"> · 封顶 {{ maxStake }}</span></div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
const props = defineProps({
  pot: { type: Number, default: 0 },
  stake: { type: Number, default: 0 },
  maxStake: { type: Number, default: 0 },
});
const stacks = computed(() => Math.min(6, 1 + Math.floor(props.pot / 50)));
</script>

<style scoped>
.pot { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.pot-chips { position: relative; display: flex; align-items: flex-end; gap: 3px; height: 26px; }
.chip-stack { width: 14px; height: 20px; border-radius: 3px; background: linear-gradient(180deg, var(--gold), var(--gold-deep)); box-shadow: inset 0 -3px 0 rgba(0,0,0,.18), 0 2px 4px rgba(0,0,0,.4); }
.pot-coin { font-size: 22px; margin-left: 4px; }
.pot-amt { font-size: 18px; color: var(--gold); font-weight: 800; text-shadow: 0 2px 6px rgba(0,0,0,.6); }
.pot-amt b { font-size: 22px; }
.pot-stake { font-size: 12px; color: var(--text-dim); }
</style>
