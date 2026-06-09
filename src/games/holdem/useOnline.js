// 德州扑克联机客户端 —— 复用通用 core，localStorage 命名空间 'tex'。
import { createOnlineClient } from '@/core/useOnline.js';

export function useOnline(gameId = 'holdem') {
  const o = createOnlineClient(gameId, 'tex');
  return {
    ...o,
    fold: () => o.action('fold'),
    check: () => o.action('check'),
    call: () => o.action('call'),
    raise: (to) => o.action('raise', { to }),
    allin: () => o.action('allin'),
  };
}
