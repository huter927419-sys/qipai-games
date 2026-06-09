import { registerGame } from '@/core/gameRegistry.js';

registerGame({
  id: 'paodekuai',
  name: '跑得快',
  subtitle: '人人为己，先跑为快',
  description: '3 人对战，每人 18 张，无地主。最先出完牌者获胜，按剩牌计分。支持单机 AI 与真人联机。',
  icon: '🏃',
  accent: ['#0d9488', '#134e4a'],
  players: '3 人',
  modes: ['single', 'online'],
  ready: true,
  singleView: () => import('./views/SinglePlayer.vue'),
  onlineView: () => import('./views/OnlineRoom.vue'),
});
