<template>
  <div class="betting">
    <div v-if="compareMode" class="compare-bar">
      <span>点击上方一名玩家比牌</span>
      <button class="btn ghost sm" @click="$emit('cancelCompare')">取消</button>
    </div>
    <template v-else-if="raiseMode">
      <div class="raise-bar">
        <button class="step" @click="dec">−</button>
        <div class="raise-val">加注到 <b>{{ amount }}</b> <span class="cost">（投入 {{ looked ? amount * 2 : amount }}）</span></div>
        <button class="step" @click="inc">＋</button>
        <button class="btn sm" @click="confirmRaise">确认</button>
        <button class="btn ghost sm" @click="raiseMode = false">取消</button>
      </div>
    </template>
    <template v-else>
      <button v-if="!looked" class="btn gold" @click="$emit('peek')">看牌</button>
      <button class="btn" @click="$emit('call')">跟注 {{ toCall }}</button>
      <button class="btn ghost" :disabled="stake >= maxStake" @click="openRaise">加注</button>
      <button class="btn ghost" :disabled="!looked || !canCompare" @click="$emit('beginCompare')">比牌</button>
      <button class="btn danger" @click="$emit('fold')">弃牌</button>
    </template>
  </div>
</template>

<script setup>
import { ref } from 'vue';
const props = defineProps({
  toCall: { type: Number, default: 0 },
  stake: { type: Number, default: 0 },
  maxStake: { type: Number, default: 100 },
  step: { type: Number, default: 10 },
  looked: { type: Boolean, default: false },
  canCompare: { type: Boolean, default: true },
  compareMode: { type: Boolean, default: false },
});
const emit = defineEmits(['peek', 'call', 'raise', 'beginCompare', 'cancelCompare', 'fold']);

const raiseMode = ref(false);
const amount = ref(0);
function openRaise() {
  amount.value = Math.min(props.maxStake, props.stake + props.step);
  raiseMode.value = true;
}
function inc() { amount.value = Math.min(props.maxStake, amount.value + props.step); }
function dec() { amount.value = Math.max(props.stake + props.step, amount.value - props.step); }
function confirmRaise() { emit('raise', amount.value); raiseMode.value = false; }
</script>

<style scoped>
.betting { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; min-height: 48px; }
.btn.gold { background: linear-gradient(180deg, var(--gold), var(--gold-deep)); color: #2a1c00; border: none; }
.btn.danger { background: rgba(220,38,38,.15); border-color: rgba(220,38,38,.5); color: #fca5a5; }
.compare-bar, .raise-bar { display: flex; align-items: center; gap: 10px; font-size: 14px; color: var(--text-dim); }
.raise-val b { color: var(--gold); font-size: 18px; }
.cost { font-size: 12px; opacity: .75; }
.step { width: 34px; height: 34px; border-radius: 8px; border: 1px solid var(--panel-border); background: var(--panel); color: var(--text); font-size: 20px; cursor: pointer; }
.step:hover { background: rgba(255,255,255,.08); }
</style>
