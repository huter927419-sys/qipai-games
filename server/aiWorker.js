// AI 工作线程：在独立线程里跑蒙特卡洛/残局求解，避免阻塞主事件循环
import { parentPort } from 'node:worker_threads';
import { decidePlay } from '../shared/doudizhu/ai.js';

parentPort.on('message', ({ id, ctx }) => {
  let res;
  try {
    res = decidePlay(ctx);
  } catch (e) {
    res = { error: e.message };
  }
  parentPort.postMessage({ id, res });
});
