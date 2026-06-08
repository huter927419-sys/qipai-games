// AI 服务：把出牌决策派发到 Worker 线程池（用满多核、不阻塞主线程）。
// AI_WORKERS=0 时退回主线程同步计算（测试/低配环境）。
import { Worker } from 'node:worker_threads';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { decidePlay as decidePlaySync } from '../shared/doudizhu/ai.js';

const POOL_SIZE = Number(process.env.AI_WORKERS ?? Math.max(1, cpus().length - 1));
const WORKER_PATH = join(dirname(fileURLToPath(import.meta.url)), 'aiWorker.js');
const TIMEOUT_MS = 2000;

let workers = [];
const pending = new Map(); // id -> resolve
let seq = 1;
let rr = 0;
let inited = false;

function init() {
  if (inited) return;
  inited = true;
  if (POOL_SIZE <= 0) {
    console.log('[aiService] 同步模式（AI_WORKERS=0），AI 在主线程计算');
    return;
  }
  for (let i = 0; i < POOL_SIZE; i++) {
    const w = new Worker(WORKER_PATH);
    w.on('message', ({ id, res }) => {
      const resolve = pending.get(id);
      if (resolve) { pending.delete(id); resolve(res); }
    });
    w.on('error', (e) => console.error('[aiService] worker 错误:', e.message));
    w.unref(); // 不阻止进程退出
    workers.push(w);
  }
  console.log(`[aiService] 已启动 ${POOL_SIZE} 个 AI 工作线程`);
}

// 返回 Promise<{action, cards}>
export function decidePlayAsync(ctx) {
  init();
  if (workers.length === 0) return Promise.resolve(decidePlaySync(ctx));
  const id = seq++;
  const w = workers[rr++ % workers.length];
  return new Promise((resolve) => {
    pending.set(id, resolve);
    w.postMessage({ id, ctx });
    setTimeout(() => {
      if (pending.has(id)) {
        // worker 超时：主线程兜底（极少发生）
        pending.delete(id);
        resolve(decidePlaySync(ctx));
      }
    }, TIMEOUT_MS);
  });
}

export function shutdownAI() {
  workers.forEach((w) => w.terminate());
  workers = [];
  inited = false;
}
