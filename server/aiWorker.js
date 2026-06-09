// AI 工作线程：在独立线程里跑各游戏的重计算（如斗地主蒙特卡洛/残局），不阻塞主事件循环
import { parentPort } from 'node:worker_threads';
import './games/index.js'; // 注册所有游戏适配器
import { getServerGame } from './games/registry.js';

parentPort.on('message', ({ id, gameId, ctx }) => {
  let res;
  try {
    const game = getServerGame(gameId);
    res = game ? game.ai.heavy(ctx) : { error: '未知游戏: ' + gameId };
  } catch (e) {
    res = { error: e.message };
  }
  parentPort.postMessage({ id, res });
});
