// 跨节点协调层 —— 单会话、单牌局、全局大厅、全局排行榜、Pub/Sub
// 双后端：默认内存（单进程，行为同原版）；设 REDIS_URL 时走 Redis（多进程/多机水平扩展）。
import Redis from 'ioredis';

export const nodeId = process.env.NODE_ID || 'node-' + process.pid;
const URL = process.env.REDIS_URL;
export const backend = URL ? 'redis' : 'memory';

let pub, sub;
let kickHandler = () => {};
let lobbyHandler = () => {};
let nodeHandler = () => {};
const chNode = 'qp:node:' + nodeId; // 本节点的点对点消息通道

// 内存后端的本地存储（等价于原来的几个 Map）
const mem = { rooms: new Map(), sessions: new Map(), proom: new Map(), lb: new Map() };

const K = {
  rooms: 'qp:rooms', // HASH roomId -> {node,summary}
  session: (p) => 'qp:session:' + p, // STRING -> {node,clientId}
  proom: (p) => 'qp:proom:' + p, // STRING -> roomId
  lbScore: 'qp:lb', // ZSET playerId -> score
  lbName: 'qp:lbn', // HASH playerId -> name
  lbGames: 'qp:lbg', // HASH playerId -> games
  lbWins: 'qp:lbw', // HASH playerId -> wins
  chKick: 'qp:kick',
  chLobby: 'qp:lobby',
};

export async function init() {
  if (backend === 'memory') {
    console.log('[coordinator] 内存后端（单进程）');
    return;
  }
  pub = new Redis(URL);
  sub = new Redis(URL);
  await sub.subscribe(K.chKick, K.chLobby, chNode);
  sub.on('message', (ch, raw) => {
    if (ch === K.chKick) {
      const m = JSON.parse(raw);
      if (m.node === nodeId) kickHandler(m.clientId, m.msg);
    } else if (ch === K.chLobby) {
      lobbyHandler();
    } else if (ch === chNode) {
      nodeHandler(JSON.parse(raw));
    }
  });
  console.log(`[coordinator] Redis 后端，节点 ${nodeId}`);
}

// ===== 房间注册表（全局大厅）=====
export async function registerRoom(roomId, summary) {
  if (backend === 'redis') {
    await pub.hset(K.rooms, roomId, JSON.stringify({ node: nodeId, summary }));
    await pub.publish(K.chLobby, '1');
  } else mem.rooms.set(roomId, { node: nodeId, summary });
}
export const updateRoom = registerRoom;
export async function unregisterRoom(roomId) {
  if (backend === 'redis') {
    await pub.hdel(K.rooms, roomId);
    await pub.publish(K.chLobby, '1');
  } else mem.rooms.delete(roomId);
}
export async function listRooms() {
  if (backend === 'redis') {
    const all = await pub.hgetall(K.rooms);
    return Object.values(all).map((v) => JSON.parse(v).summary);
  }
  return [...mem.rooms.values()].map((r) => r.summary);
}
export async function roomHost(roomId) {
  if (backend === 'redis') {
    const v = await pub.hget(K.rooms, roomId);
    return v ? JSON.parse(v).node : null;
  }
  const r = mem.rooms.get(roomId);
  return r ? r.node : null;
}

// ===== 单会话 =====
// 抢占会话，返回此前的会话 {node,clientId}|null
export async function claimSession(playerId, clientId) {
  if (backend === 'redis') {
    const key = K.session(playerId);
    const prev = await pub.get(key);
    await pub.set(key, JSON.stringify({ node: nodeId, clientId }));
    return prev ? JSON.parse(prev) : null;
  }
  const prev = mem.sessions.get(playerId) || null;
  mem.sessions.set(playerId, { node: nodeId, clientId });
  return prev;
}
export async function releaseSession(playerId, clientId) {
  if (backend === 'redis') {
    const v = await pub.get(K.session(playerId));
    if (v && JSON.parse(v).clientId === clientId) await pub.del(K.session(playerId));
    return;
  }
  const s = mem.sessions.get(playerId);
  if (s && s.clientId === clientId) mem.sessions.delete(playerId);
}
export async function publishKick(node, clientId, msg) {
  if (backend === 'redis') await pub.publish(K.chKick, JSON.stringify({ node, clientId, msg }));
  else if (node === nodeId) kickHandler(clientId, msg);
}

// ===== 单牌局 =====
export async function setPlayerRoom(playerId, roomId) {
  if (backend === 'redis') await pub.set(K.proom(playerId), roomId);
  else mem.proom.set(playerId, roomId);
}
export async function getPlayerRoom(playerId) {
  if (backend === 'redis') return await pub.get(K.proom(playerId));
  return mem.proom.get(playerId) || null;
}
export async function clearPlayerRoom(playerId) {
  if (backend === 'redis') await pub.del(K.proom(playerId));
  else mem.proom.delete(playerId);
}

// ===== 全局排行榜 =====
export async function recordResults(entries) {
  if (backend === 'redis') {
    const p = pub.multi();
    for (const e of entries) {
      if (!e.playerId) continue;
      p.zincrby(K.lbScore, e.delta, e.playerId);
      p.hincrby(K.lbGames, e.playerId, 1);
      if (e.win) p.hincrby(K.lbWins, e.playerId, 1);
      if (e.name) p.hset(K.lbName, e.playerId, e.name);
    }
    await p.exec();
    return;
  }
  for (const e of entries) {
    if (!e.playerId) continue;
    const r = mem.lb.get(e.playerId) || { name: e.name || '玩家', score: 0, games: 0, wins: 0 };
    r.score += e.delta;
    r.games += 1;
    if (e.win) r.wins += 1;
    if (e.name) r.name = e.name;
    mem.lb.set(e.playerId, r);
  }
}
export async function leaderboard(n = 10) {
  if (backend === 'redis') {
    const flat = await pub.zrevrange(K.lbScore, 0, n - 1, 'WITHSCORES');
    const out = [];
    for (let i = 0; i < flat.length; i += 2) {
      const id = flat[i];
      out.push({
        name: (await pub.hget(K.lbName, id)) || '玩家',
        score: Number(flat[i + 1]),
        games: Number((await pub.hget(K.lbGames, id)) || 0),
        wins: Number((await pub.hget(K.lbWins, id)) || 0),
      });
    }
    return out;
  }
  return [...mem.lb.values()]
    .sort((a, b) => b.score - a.score || b.wins - a.wins)
    .slice(0, n)
    .map((r) => ({ name: r.name, score: r.score, games: r.games, wins: r.wins }));
}

// 全局个人战绩（多节点时作为权威累计）
export async function getPlayerStats(playerId) {
  if (backend === 'redis') {
    const score = await pub.zscore(K.lbScore, playerId);
    if (score == null) return null;
    return {
      playerId,
      name: (await pub.hget(K.lbName, playerId)) || '玩家',
      score: Number(score),
      games: Number((await pub.hget(K.lbGames, playerId)) || 0),
      wins: Number((await pub.hget(K.lbWins, playerId)) || 0),
    };
  }
  const r = mem.lb.get(playerId);
  return r ? { playerId, name: r.name, score: r.score, games: r.games, wins: r.wins } : null;
}

export function onKick(cb) {
  kickHandler = cb;
}
export function onLobbyChange(cb) {
  lobbyHandler = cb;
}

// ===== 节点点对点路由（网关）=====
export async function publishToNode(node, env) {
  if (backend === 'redis') await pub.publish('qp:node:' + node, JSON.stringify(env));
  else if (node === nodeId) nodeHandler(env); // 单进程：直接回环
}
export function onNodeMessage(cb) {
  nodeHandler = cb;
}
