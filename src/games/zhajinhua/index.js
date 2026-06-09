import { registerGame } from '@/core/gameRegistry.js';

registerGame({
  id: 'zhajinhua',
  name: '炸金花',
  subtitle: '下注博弈，敢闷敢比',
  description: '5 人对战，每人 3 张。闷牌/看牌、跟注/加注、比牌淘汰，赢家通吃底池。支持单机 AI 与真人联机。',
  icon: '🎴',
  accent: ['#b91c1c', '#7f1d1d'],
  players: '5 人',
  modes: ['single', 'online'],
  ready: true,
  singleView: () => import('./views/SinglePlayer.vue'),
  onlineView: () => import('./views/OnlineRoom.vue'),
});
