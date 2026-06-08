<template>
  <div class="preview">
    <h2>大厅牌桌卡片预览</h2>
    <div class="room-grid">
      <RoomTable v-for="r in mockRooms" :key="r.id" :room="r" />
    </div>
    <h2 style="margin-top:28px">牌面预览</h2>
    <div class="felt-bg">
      <div class="row" v-for="(grp, gi) in groups" :key="gi">
        <PlayingCard v-for="c in grp" :key="c.id" :card="c" size="lg" />
      </div>
      <div class="row">
        <PlayingCard :card="{}" face-down size="lg" />
        <PlayingCard :card="jokerSmall" size="lg" />
        <PlayingCard :card="jokerBig" size="lg" />
        <PlayingCard :card="sel" size="lg" :selected="true" />
      </div>
    </div>
  </div>
</template>
<script setup>
import PlayingCard from '@/games/doudizhu/components/PlayingCard.vue';
import RoomTable from '@/games/doudizhu/components/RoomTable.vue';
import { createDeck, makeCard } from '@shared/doudizhu/cards.js';

const mockRooms = [
  { id: 'R1', name: '高手如云', status: 'waiting', humans: 1, seats: [{ kind: 'human', name: '张三' }, null, null] },
  { id: 'R2', name: '三缺一', status: 'waiting', humans: 2, seats: [{ kind: 'human', name: '王五' }, { kind: 'human', name: '赵六' }, null] },
  { id: 'R3', name: '欢乐场', status: 'playing', humans: 1, seats: [{ kind: 'human', name: '李四' }, { kind: 'ai', name: '小智' }, { kind: 'ai', name: '阿宝' }] },
  { id: 'R4', name: '老友局', status: 'waiting', humans: 2, seats: [{ kind: 'human', name: '钱七' }, { kind: 'human', name: '孙八', disconnected: true }, null] },
];
const deck = createDeck().filter((c) => !c.isJoker);
// 取每个点数一张（黑桃为主，A/红桃做红色示例）
const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const spades = ranks.map((r) => makeCard('S', r));
const hearts = ranks.map((r) => makeCard('H', r));
const groups = [spades.slice(0, 7), spades.slice(7), hearts.slice(0, 7), hearts.slice(7)];
const jokerSmall = { id: 'js', isJoker: true, value: 16, label: 'x' };
const jokerBig = { id: 'jb', isJoker: true, value: 17, label: 'X' };
const sel = makeCard('D', 'Q');
</script>
<style scoped>
.preview { padding: 24px; }
h2 { margin-bottom: 16px; }
.room-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 16px;
  max-width: 820px;
}
.felt-bg {
  padding: 28px;
  border-radius: 20px;
  background: radial-gradient(120% 90% at 50% 0%, #15724a, #0a3d27);
}
.row { display: flex; gap: 12px; margin-bottom: 30px; flex-wrap: wrap; }
</style>
