// 跑得快联机客户端 —— 复用通用 core，localStorage 命名空间 'pdk'（与斗地主身份/昵称隔离）
import { createOnlineClient } from '@/core/useOnline.js';

export function useOnline(gameId = 'paodekuai') {
  return createOnlineClient(gameId, 'pdk');
}
