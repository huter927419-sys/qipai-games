<template>
  <div class="bet-controls">
    <template v-if="raiseMode">
      <div class="raise-bar">
        <input type="range" :min="minRaiseTo" :max="maxRaiseTo" :step="bb" v-model.number="amount" />
        <div class="raise-val">加注到 <b>{{ amount }}</b></div>
        <div class="quick">
          <button class="btn ghost xs" @click="setPot(0.5)">½池</button>
          <button class="btn ghost xs" @click="setPot(1)">底池</button>
          <button class="btn ghost xs" @click="amount = maxRaiseTo">最大</button>
        </div>
        <button class="btn sm" @click="confirm">确认</button>
        <button class="btn ghost sm" @click="raiseMode = false">取消</button>
      </div>
    </template>
    <template v-else>
      <button class="btn danger" @click="$emit('fold')">弃牌</button>
      <button v-if="canCheck" class="btn" @click="$emit('check')">过牌</button>
      <button v-else class="btn" @click="$emit('call')">跟注 {{ toCall }}</button>
      <button class="btn gold" :disabled="!canRaise" @click="openRaise">加注</button>
      <button class="btn danger-solid" @click="$emit('allin')">全下 {{ maxRaiseTo }}</button>
    </template>
  </div>
</template>

<script setup>
import { ref } from 'vue';
const props = defineProps({
  toCall: { type: Number, default: 0 },
  canCheck: { type: Boolean, default: false },
  minRaiseTo: { type: Number, default: 0 },
  maxRaiseTo: { type: Number, default: 0 },
  pot: { type: Number, default: 0 },
  bb: { type: Number, default: 10 },
});
const emit = defineEmits(['fold', 'check', 'call', 'raise', 'allin']);

const raiseMode = ref(false);
const amount = ref(0);
const canRaise = props.maxRaiseTo > props.minRaiseTo || props.maxRaiseTo >= props.minRaiseTo; // 有加注空间
function openRaise() { amount.value = props.minRaiseTo; raiseMode.value = true; }
function setPot(frac) {
  const v = props.toCall + Math.round(props.pot * frac);
  amount.value = Math.max(props.minRaiseTo, Math.min(props.maxRaiseTo, v));
}
function confirm() {
  if (amount.value >= props.maxRaiseTo) emit('allin');
  else emit('raise', amount.value);
  raiseMode.value = false;
}
</script>

<style scoped>
.bet-controls { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; min-height: 48px; }
.btn.gold { background: linear-gradient(180deg, var(--gold), var(--gold-deep)); color: #2a1c00; border: none; }
.btn.danger { background: rgba(220,38,38,.15); border-color: rgba(220,38,38,.5); color: #fca5a5; }
.btn.danger-solid { background: linear-gradient(180deg, #ef4444, #b91c1c); border: none; color: #fff; }
.btn.xs { padding: 3px 8px; font-size: 12px; }
.raise-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: center; }
.raise-bar input[type=range] { width: 180px; accent-color: var(--gold); }
.raise-val b { color: var(--gold); font-size: 18px; }
.quick { display: flex; gap: 5px; }
</style>
