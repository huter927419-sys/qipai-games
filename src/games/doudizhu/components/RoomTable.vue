<template>
  <div class="room-table" :class="{ playing: room.status === 'playing', full: isFull }" @click="onClick">
    <!-- 迷你牌桌 -->
    <div class="felt">
      <span class="emblem">斗</span>
      <div class="seat s-top-left"><Seat :s="room.seats[2]" /></div>
      <div class="seat s-top-right"><Seat :s="room.seats[1]" /></div>
      <div class="seat s-bottom"><Seat :s="room.seats[0]" /></div>
    </div>
    <!-- 房间信息 -->
    <div class="caption">
      <span class="rt-name" :title="room.name">{{ room.name }}</span>
      <span class="rt-badge" :class="room.status">{{ statusText }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed, h } from 'vue';

const props = defineProps({ room: { type: Object, required: true } });
const emit = defineEmits(['join']);

const isFull = computed(() => props.room.seats.every((s) => s !== null));
const statusText = computed(() => (props.room.status === 'playing' ? '游戏中' : props.room.status === 'finished' ? '已结束' : '等待中'));

function onClick() {
  if (props.room.status === 'playing' || isFull.value) return;
  emit('join', props.room.id);
}

// 座位小组件：头像 + 名字（空位/AI/真人/掉线）
const Seat = {
  props: { s: { type: Object, default: null } },
  setup(p) {
    return () => {
      const s = p.s;
      const empty = !s;
      const ai = s && s.kind === 'ai';
      const dis = s && s.disconnected;
      const avatar = empty ? '➕' : ai ? '🤖' : dis ? '😴' : '🙂';
      const name = empty ? '空位' : s.name;
      return h('div', { class: ['rt-seat-inner', { empty, dis }] }, [
        h('span', { class: 'rt-avatar' }, avatar),
        h('span', { class: 'rt-pname' }, name),
      ]);
    };
  },
};
</script>

<style scoped>
.room-table {
  border-radius: 16px;
  background: linear-gradient(160deg, #1b2540, #131c33);
  border: 1px solid var(--panel-border);
  padding: 12px;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.room-table:hover {
  transform: translateY(-4px);
  border-color: var(--gold);
  box-shadow: var(--shadow-md);
}
.room-table.playing,
.room-table.full {
  cursor: not-allowed;
  opacity: 0.7;
}
.room-table.playing:hover,
.room-table.full:hover {
  transform: none;
  border-color: var(--panel-border);
  box-shadow: none;
}

/* 迷你牌桌 */
.felt {
  position: relative;
  height: 132px;
  border-radius: 999px / 60px;
  background: radial-gradient(120% 100% at 50% 30%, #15724a, #0a3d27 80%);
  border: 2px solid rgba(0, 0, 0, 0.3);
  box-shadow: inset 0 0 24px rgba(0, 0, 0, 0.45);
  overflow: hidden;
}
.emblem {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 40px;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.06);
}
.seat {
  position: absolute;
}
.s-top-left {
  top: 8px;
  left: 10px;
}
.s-top-right {
  top: 8px;
  right: 10px;
}
.s-bottom {
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
}
:deep(.rt-seat-inner) {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 64px;
}
:deep(.rt-avatar) {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 18px;
  background: rgba(10, 16, 30, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.18);
}
:deep(.rt-seat-inner.empty .rt-avatar) {
  border-style: dashed;
  opacity: 0.7;
}
:deep(.rt-seat-inner.dis) {
  opacity: 0.55;
}
:deep(.rt-pname) {
  font-size: 11px;
  color: #e8edf6;
  max-width: 64px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
}
:deep(.rt-seat-inner.empty .rt-pname) {
  color: var(--text-mute);
}

/* 信息 */
.caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 10px;
  gap: 8px;
}
.rt-name {
  font-weight: 600;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rt-badge {
  flex: none;
  font-size: 11px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--panel-border);
  color: var(--text-dim);
}
.rt-badge.waiting {
  color: var(--green);
  border-color: rgba(52, 211, 153, 0.4);
}
.rt-badge.playing {
  color: var(--gold);
  border-color: rgba(244, 201, 93, 0.4);
}
</style>
