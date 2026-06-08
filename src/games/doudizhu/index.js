import { registerGame } from '@/core/gameRegistry.js';

registerGame({
  id: 'doudizhu',
  name: '斗地主',
  subtitle: '经典三人对战',
  description: '叫分抢地主，单挑两农民。支持单机 AI 陪打与真人联机对战。',
  icon: '🃏',
  accent: ['#c2410c', '#7c2d12'],
  players: '3 人',
  modes: ['single', 'online'],
  ready: true,
  singleView: () => import('./views/SinglePlayer.vue'),
  onlineView: () => import('./views/OnlineRoom.vue'),
});
