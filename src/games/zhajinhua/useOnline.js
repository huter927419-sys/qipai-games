// 炸金花联机客户端 —— 复用通用 core，localStorage 命名空间 'zjh'。
// 下注动作经通用 action() 透传：{t:'action', action, payload}
import { createOnlineClient } from '@/core/useOnline.js';

export function useOnline(gameId = 'zhajinhua') {
  const o = createOnlineClient(gameId, 'zjh');
  return {
    ...o,
    call: () => o.action('call'),
    raise: (stake) => o.action('raise', { stake }),
    peek: () => o.action('peek'),
    fold: () => o.action('fold'),
    compare: (targetSeat) => o.action('compare', { targetSeat }),
  };
}
