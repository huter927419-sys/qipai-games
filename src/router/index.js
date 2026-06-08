import { createRouter, createWebHashHistory } from 'vue-router';
import { getGame } from '@/core/gameRegistry.js';
import Lobby from '@/views/Lobby.vue';

const routes = [
  { path: '/', name: 'lobby', component: Lobby },
  { path: '/preview', name: 'preview', component: () => import('@/views/CardPreview.vue') },
  {
    path: '/game/:gameId/single',
    name: 'single',
    component: () => import('@/views/GameHost.vue'),
    props: (route) => ({ gameId: route.params.gameId, mode: 'single' }),
  },
  {
    path: '/game/:gameId/online',
    name: 'online',
    component: () => import('@/views/GameHost.vue'),
    props: (route) => ({ gameId: route.params.gameId, mode: 'online' }),
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

const router = createRouter({
  history: createWebHashHistory(),
  routes,
});

// 校验游戏是否存在
router.beforeEach((to) => {
  if (to.params.gameId && !getGame(to.params.gameId)) return { name: 'lobby' };
  return true;
});

export default router;
