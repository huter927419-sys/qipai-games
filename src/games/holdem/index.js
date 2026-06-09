import { registerGame } from '@/core/gameRegistry.js';

registerGame({
  id: 'holdem',
  name: '德州扑克',
  subtitle: '无限注，敢梭哈',
  description: '9 人桌德州扑克。两张底牌 + 五张公共牌，翻牌前/翻牌/转牌/河牌四轮下注，可全下。支持单机 AI 与真人联机。',
  icon: '♠️',
  accent: ['#15803d', '#14532d'],
  players: '9 人',
  modes: ['single', 'online'],
  ready: true,
  singleView: () => import('./views/SinglePlayer.vue'),
  onlineView: () => import('./views/OnlineRoom.vue'),
});
