// 斗地主联机客户端 —— 复用通用 core，localStorage 命名空间 'ddz'（保持原有键名不变）
import { createOnlineClient } from '@/core/useOnline.js';

export function useOnline(gameId = 'doudizhu') {
  return createOnlineClient(gameId, 'ddz');
}
