<template>
  <div
    class="card"
    :class="[`size-${size}`, { back: faceDown, selected, disabled, red: isRed }]"
    @click="!disabled && faceDown === false && $emit('toggle')"
  >
    <template v-if="!faceDown">
      <!-- 内描边纸面 -->
      <div class="face">
        <!-- 大小王 -->
        <div v-if="card.isJoker" class="joker" :class="card.value === 17 ? 'big' : 'small'">
          <div class="corner tl">
            <span class="rank">{{ card.value === 17 ? '大' : '小' }}</span>
            <span class="suit jk-suit">{{ card.value === 17 ? '★' : '☆' }}</span>
          </div>
          <div class="joker-center">
            <span class="jk-crown">{{ card.value === 17 ? '♚' : '♟' }}</span>
            <span class="jk-label">{{ card.value === 17 ? '大王' : '小王' }}</span>
            <span class="jk-en">JOKER</span>
          </div>
          <div class="corner br">
            <span class="rank">{{ card.value === 17 ? '大' : '小' }}</span>
            <span class="suit jk-suit">{{ card.value === 17 ? '★' : '☆' }}</span>
          </div>
        </div>

        <!-- 普通牌 -->
        <template v-else>
          <div class="corner tl">
            <span class="rank">{{ card.label }}</span>
            <span class="suit">{{ suitSymbol }}</span>
          </div>
          <div class="corner br">
            <span class="rank">{{ card.label }}</span>
            <span class="suit">{{ suitSymbol }}</span>
          </div>

          <!-- 中央：人物牌 / A / 点数排布 -->
          <div class="center">
            <div v-if="isCourt" class="court">
              <span class="court-frame"></span>
              <span class="court-letter">{{ card.label }}</span>
              <span class="court-figure">{{ courtFigure }}</span>
              <span class="court-suit top">{{ suitSymbol }}</span>
              <span class="court-suit bottom">{{ suitSymbol }}</span>
            </div>
            <div v-else-if="isAce" class="ace">
              <span class="ace-pip">{{ suitSymbol }}</span>
            </div>
            <div v-else class="pips">
              <span
                v-for="(p, i) in pipLayout"
                :key="i"
                class="pip"
                :class="{ flip: p[1] > 50 }"
                :style="{ left: p[0] + '%', top: p[1] + '%' }"
                >{{ suitSymbol }}</span
              >
            </div>
          </div>
        </template>
      </div>
    </template>

    <!-- 背面 -->
    <div v-else class="card-back">
      <div class="back-frame">
        <div class="back-lattice"></div>
        <div class="back-medallion">棋</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { SUIT_SYMBOL, SUIT_COLOR } from '@shared/doudizhu/cards.js';

const props = defineProps({
  card: { type: Object, default: () => ({}) },
  faceDown: { type: Boolean, default: false },
  selected: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  size: { type: String, default: 'md' },
});
defineEmits(['toggle']);

const suitSymbol = computed(() => (props.card.isJoker ? '' : SUIT_SYMBOL[props.card.suit] || ''));
const isRed = computed(() => {
  if (props.card.isJoker) return props.card.value === 17;
  return SUIT_COLOR[props.card.suit] === 'red';
});

const isCourt = computed(() => ['J', 'Q', 'K'].includes(props.card.label));
const isAce = computed(() => props.card.label === 'A');
// 用国际象棋字形作为人物（单色、普通字体即可渲染，避免 emoji 缺字）
const courtFigure = computed(() => ({ J: '♞', Q: '♛', K: '♚' }[props.card.label] || ''));

// 经典扑克点数排布（x%, y%）；y>50 的花色上下翻转
const PIP_LAYOUTS = {
  2: [[50, 16], [50, 84]],
  3: [[50, 16], [50, 50], [50, 84]],
  4: [[30, 16], [70, 16], [30, 84], [70, 84]],
  5: [[30, 16], [70, 16], [50, 50], [30, 84], [70, 84]],
  6: [[30, 16], [70, 16], [30, 50], [70, 50], [30, 84], [70, 84]],
  7: [[30, 16], [70, 16], [50, 33], [30, 50], [70, 50], [30, 84], [70, 84]],
  8: [[30, 16], [70, 16], [50, 33], [30, 50], [70, 50], [50, 67], [30, 84], [70, 84]],
  9: [[30, 14], [70, 14], [30, 37], [70, 37], [50, 50], [30, 63], [70, 63], [30, 86], [70, 86]],
  10: [[30, 14], [70, 14], [50, 26], [30, 37], [70, 37], [30, 63], [70, 63], [50, 74], [30, 86], [70, 86]],
};
const pipLayout = computed(() => PIP_LAYOUTS[props.card.label] || []);
</script>

<style scoped>
.card {
  --w: 64px;
  --h: 90px;
  position: relative;
  width: var(--w);
  height: var(--h);
  border-radius: 9px;
  background: linear-gradient(160deg, #fdfdfd, #eef1f6);
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35), 0 1px 0 rgba(255, 255, 255, 0.6) inset;
  color: #20283a;
  user-select: none;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
  flex: none;
}
.card.red {
  color: #d11f3c;
}
.size-sm {
  --w: 44px;
  --h: 62px;
}
.size-md {
  --w: 64px;
  --h: 90px;
}
.size-lg {
  --w: 80px;
  --h: 112px;
}
.card:not(.disabled):not(.back) {
  cursor: pointer;
}
.card.selected {
  transform: translateY(-22px);
  box-shadow: 0 16px 26px rgba(0, 0, 0, 0.45), 0 0 0 2px var(--gold);
}
.card.disabled {
  filter: grayscale(0.3) brightness(0.9);
}

/* 纸面与内描边、顶部高光 */
.face {
  position: absolute;
  inset: 0;
  border-radius: 9px;
  overflow: hidden;
}
.face::before {
  content: '';
  position: absolute;
  inset: 3px;
  border-radius: 6px;
  border: 1px solid rgba(0, 0, 0, 0.07);
  pointer-events: none;
}
.face::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(120% 60% at 22% 8%, rgba(255, 255, 255, 0.75), transparent 60%);
  pointer-events: none;
}

/* 角标 */
.corner {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 0.92;
  font-weight: 800;
  z-index: 2;
}
.corner.tl {
  top: 5px;
  left: 5px;
}
.corner.br {
  bottom: 5px;
  right: 5px;
  transform: rotate(180deg);
}
.rank {
  font-size: calc(var(--h) * 0.195);
  letter-spacing: -0.04em;
  font-family: 'Helvetica Neue', Arial, sans-serif;
}
.suit {
  font-size: calc(var(--h) * 0.15);
  margin-top: 1px;
}

/* 中央 */
.center {
  position: absolute;
  inset: calc(var(--h) * 0.12) calc(var(--w) * 0.16);
  z-index: 1;
}
.pips {
  position: absolute;
  inset: 0;
}
.pip {
  position: absolute;
  transform: translate(-50%, -50%);
  font-size: calc(var(--h) * 0.18);
  line-height: 1;
}
.pip.flip {
  transform: translate(-50%, -50%) rotate(180deg);
}

/* A：单枚大花色 */
.ace {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}
.ace-pip {
  font-size: calc(var(--h) * 0.46);
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.18));
}

/* 人物牌 J/Q/K */
.court {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}
.court-frame {
  position: absolute;
  inset: 2%;
  border-radius: 6px;
  border: 1.5px solid var(--gold-deep);
  background: linear-gradient(150deg, rgba(244, 201, 93, 0.16), rgba(244, 201, 93, 0.04));
  box-shadow: inset 0 0 0 1px rgba(217, 164, 65, 0.3);
}
.court-figure {
  font-size: calc(var(--h) * 0.42);
  line-height: 1;
  z-index: 1;
  color: currentColor;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.3));
}
.court-letter {
  position: absolute;
  font-size: calc(var(--h) * 0.62);
  font-weight: 700;
  color: currentColor;
  opacity: 0.1;
  z-index: 0;
  font-family: 'Georgia', 'Times New Roman', serif;
}
.court-suit {
  position: absolute;
  font-size: calc(var(--h) * 0.14);
  z-index: 1;
}
.court-suit.top {
  top: 6%;
  left: 8%;
}
.court-suit.bottom {
  bottom: 6%;
  right: 8%;
  transform: rotate(180deg);
}

/* 大小王 */
.joker-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
}
.jk-crown {
  font-size: calc(var(--h) * 0.34);
  line-height: 1;
}
.jk-label {
  font-size: calc(var(--h) * 0.18);
  font-weight: 800;
  writing-mode: vertical-rl;
  letter-spacing: 0.08em;
  margin-top: 2px;
}
.jk-en {
  font-size: calc(var(--h) * 0.085);
  letter-spacing: 0.18em;
  opacity: 0.55;
  font-weight: 700;
  margin-top: 2px;
}
.joker .corner .rank {
  font-size: calc(var(--h) * 0.17);
}
.jk-suit {
  font-size: calc(var(--h) * 0.12);
}
.joker.big {
  color: #d11f3c;
}
.joker.small {
  color: #20283a;
}

/* 背面 */
.card.back {
  background: linear-gradient(135deg, #243b8f, #1a1748);
}
.card-back {
  position: absolute;
  inset: 0;
}
.back-frame {
  position: absolute;
  inset: 4px;
  border-radius: 6px;
  border: 1.5px solid rgba(244, 201, 93, 0.55);
  box-shadow: inset 0 0 0 1px rgba(244, 201, 93, 0.2);
  background: linear-gradient(135deg, #2b46a6, #2a2566);
  overflow: hidden;
  display: grid;
  place-items: center;
}
.back-lattice {
  position: absolute;
  inset: 0;
  background:
    repeating-linear-gradient(45deg, rgba(244, 201, 93, 0.12) 0 2px, transparent 2px 9px),
    repeating-linear-gradient(-45deg, rgba(244, 201, 93, 0.12) 0 2px, transparent 2px 9px);
}
.back-medallion {
  position: relative;
  width: 52%;
  aspect-ratio: 1;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--gold);
  font-weight: 800;
  font-size: calc(var(--h) * 0.26);
  background: radial-gradient(circle, rgba(244, 201, 93, 0.22), rgba(244, 201, 93, 0.04));
  border: 1.5px solid rgba(244, 201, 93, 0.6);
  box-shadow: 0 0 10px rgba(244, 201, 93, 0.25);
}
</style>
