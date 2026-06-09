// 联机后端：WebSocket 大厅 + 房间管理 + 权威对局
// 跨节点协调（单会话/单牌局/全局大厅/全局排行榜）经 coordinator 抽象，
// 默认内存后端（单进程）；设 REDIS_URL 即切换为多进程/多机水平扩展。
import { WebSocketServer } from 'ws';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Room } from './Room.js';
import './games/index.js'; // 注册所有游戏适配器
import { hasServerGame } from './games/registry.js';
import { upsertProfile, getProfile, applyResult } from './profiles.js';
import * as coord from './coordinator.js';

const PORT = process.env.PORT || 8787;

// 生产模式：同端口托管前端构建产物 dist/（单地址即可游玩）
const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};
async function serveStatic(req, res) {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = normalize(join(DIST, p));
  if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
  try {
    const data = await readFile(file);
    const ext = extname(file);
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    // 带内容哈希的资源可永久缓存；HTML 不缓存（每次取最新，发版即生效）
    if (p.startsWith('/assets/')) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    else if (ext === '.html') headers['Cache-Control'] = 'no-cache';
    res.writeHead(200, headers);
    res.end(data);
  } catch {
    // SPA 回退到 index.html（哈希路由）
    try {
      const idx = await readFile(join(DIST, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(idx);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('前端未构建，请先运行: npm run build');
    }
  }
}

const clients = new Map(); // 本节点的连接 clientId -> client
const rooms = new Map(); // 本节点持有的房间 roomId -> Room
let clientSeq = 1;

const httpServer = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, node: coord.nodeId, backend: coord.backend, rooms: rooms.size, clients: clients.size }));
    return;
  }
  serveStatic(req, res); // 托管前端
});

const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

// 跨节点踢人：被踢的本地连接关闭，且打标避免其 close 处理误删会话/座位
coord.onKick((clientId, msg) => {
  const c = clients.get(clientId);
  if (!c) return;
  c.kicked = true;
  send(c.ws, { t: 'kicked', msg });
  try { c.ws.close(); } catch {}
  clients.delete(clientId);
});
// 其它节点大厅有变 -> 刷新本节点客户端的大厅
coord.onLobbyChange(() => broadcastRooms());

wss.on('connection', (ws) => {
  const id = 'C' + coord.nodeId + '-' + clientSeq++;
  const client = { id, name: '玩家', ws, roomId: null, roomHost: null, homeNode: coord.nodeId, playerId: null, kicked: false, q: Promise.resolve() };
  clients.set(id, client);
  send(ws, { t: 'welcome', id, name: client.name });
  sendRooms(client);

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    // 每客户端串行处理，避免异步交错
    client.q = client.q.then(() => handle(client, msg)).catch((e) => console.error('[handle]', e.message));
  });

  ws.on('close', () => {
    client.q = client.q.then(() => onClose(client)).catch((e) => console.error('[close]', e.message));
  });
});

async function onClose(client) {
  if (client.kicked) {
    clients.delete(client.id);
    return;
  }
  await handleDisconnect(client);
  if (client.playerId) await coord.releaseSession(client.playerId, client.id);
  clients.delete(client.id);
}

async function handle(client, msg) {
  switch (msg.t) {
    case 'hello': {
      if (msg.name) client.name = String(msg.name).slice(0, 12);
      if (msg.playerId) {
        client.playerId = String(msg.playerId).slice(0, 64);
        // 单会话：抢占并踢掉旧连接（可能在别的节点）
        const prev = await coord.claimSession(client.playerId, client.id);
        if (prev && !(prev.node === coord.nodeId && prev.clientId === client.id)) {
          await coord.publishKick(prev.node, prev.clientId, '你的账号已在别处登录');
        }
        upsertProfile(client.playerId, client.name);
        send(client.ws, { t: 'profile', profile: await profileFor(client.playerId, client.name) });
        await resumeRoom(client); // 仅当原房间在本节点时可直接恢复
      }
      send(client.ws, { t: 'welcome', id: client.id, name: client.name });
      await sendLeaderboard(client);
      break;
    }
    case 'listRooms':
      await sendRooms(client);
      break;
    case 'createRoom': {
      const cur = client.playerId ? await coord.getPlayerRoom(client.playerId) : null;
      if (cur) {
        send(client.ws, { t: 'error', msg: '你已在一个牌局中，请先退出' });
        break;
      }
      const gameId = msg.gameId || 'doudizhu';
      if (!hasServerGame(gameId)) {
        send(client.ws, { t: 'error', msg: '暂不支持的游戏: ' + gameId });
        break;
      }
      const room = new Room(msg.name, gameId);
      wireRoom(room);
      rooms.set(room.id, room);
      await coord.registerRoom(room.id, room.roomSummary());
      await joinRoom(client, room.id);
      break;
    }
    case 'joinRoom':
      await joinRoom(client, msg.roomId);
      break;
    case 'leaveRoom':
      await leaveRoom(client);
      await sendRooms(client);
      break;
    case 'start':
      routeAction(client, 'start');
      break;
    // 斗地主动作（兼容旧消息）
    case 'bid':
      routeAction(client, 'bid', msg.value);
      break;
    case 'double':
      routeAction(client, 'double', msg.choice);
      break;
    case 'play':
      routeAction(client, 'play', msg.cardIds || []);
      break;
    case 'pass':
      routeAction(client, 'pass');
      break;
    // 通用动作入口：新游戏可用 {t:'action', action, payload} 而无需改核心
    case 'action':
      routeAction(client, msg.action, msg.payload);
      break;
  }
}

// 宿主节点处理来自其它节点的路由消息（网关）
coord.onNodeMessage(async (env) => {
  try {
    if (env.kind === 'deliver') {
      const c = clients.get(env.clientId);
      if (c) send(c.ws, env.payload);
      return;
    }
    if (env.kind === 'join') {
      const room = rooms.get(env.roomId);
      const reply = (payload) => coord.publishToNode(env.home.node, { kind: 'deliver', clientId: env.home.clientId, payload });
      if (!room) return reply({ t: 'error', msg: '房间不存在' });
      if (room.status === 'playing' && room.seatOfPlayer(env.player.playerId) < 0) return reply({ t: 'error', msg: '游戏已开始，无法加入' });
      const fake = { id: env.home.clientId, playerId: env.player.playerId, name: env.player.name, homeNode: env.home.node };
      clearTimeout(room.abandonTimer);
      room.abandonTimer = null;
      const seat = room.addHuman(fake);
      if (seat < 0) return reply({ t: 'error', msg: '房间已满' });
      reply({ t: 'joined', roomId: env.roomId, seat });
      room.broadcastRoom();
      if (room.game) room.broadcastState();
      broadcastRooms();
      return;
    }
    if (env.kind === 'action') {
      const room = rooms.get(env.roomId);
      if (room) applyLocalAction(room, env.clientId, env.action, env.payload);
      return;
    }
    if (env.kind === 'disconnect') {
      const room = rooms.get(env.roomId);
      if (!room) {
        if (env.playerId) await coord.clearPlayerRoom(env.playerId);
        return;
      }
      const wasPlaying = room.status === 'playing';
      room.markDisconnected(env.clientId);
      room.broadcastRoom();
      if (!wasPlaying && env.playerId) await coord.clearPlayerRoom(env.playerId); // 等待中：彻底离开
      if (room.isEmpty()) destroyRoom(room);
      else if (room.connectedHumanCount() === 0) {
        clearTimeout(room.abandonTimer);
        room.abandonTimer = setTimeout(() => destroyRoom(room), 90000);
      }
      broadcastRooms();
      return;
    }
  } catch (e) {
    console.error('[onNodeMessage]', e.message);
  }
});

// 个人战绩：多节点(redis) 用全局；单节点用 SQLite（durable）
async function profileFor(playerId, name) {
  if (coord.backend === 'redis') {
    const s = await coord.getPlayerStats(playerId);
    return s || { playerId, name, score: 0, games: 0, wins: 0 };
  }
  return getProfile(playerId) || { playerId, name, score: 0, games: 0, wins: 0 };
}

function wireRoom(room) {
  // 出站投递：本地连接直发；远程玩家经 Redis 转发到其入口节点
  room.sendTo = (clientId, payload, homeNode) => {
    if (!homeNode || homeNode === coord.nodeId) {
      const c = clients.get(clientId);
      if (c) send(c.ws, payload);
    } else {
      coord.publishToNode(homeNode, { kind: 'deliver', clientId, payload });
    }
  };
  room.onBroadcast = (kind, data) => {
    room.seats.forEach((s) => {
      if (s && s.kind === 'human' && s.clientId) room.sendTo(s.clientId, { t: kind, [kind]: data }, s.homeNode);
    });
    if (kind === 'room') {
      coord.updateRoom(room.id, room.roomSummary());
      broadcastRooms();
    }
  };
  room.onSettle = (r) => {
    const deltas = r.game?.result?.deltas;
    if (!deltas) return;
    const entries = [];
    r.seats.forEach((s, seat) => {
      if (s && s.kind === 'human' && s.playerId) {
        entries.push({ playerId: s.playerId, name: s.name, delta: deltas[seat], win: deltas[seat] >= 0 });
      }
    });
    const res = r.game.result;
    applyResult(entries, { roomId: r.id, winner: res.winner, base: res.base, multiplier: res.multiplier }); // SQLite 持久 + 流水
    coord.recordResults(entries).then(async () => {
      // 推送更新后的个人档案（本地直发/远程经网关投递）与全局排行榜
      for (const s of r.seats) {
        if (s && s.kind === 'human' && s.playerId && s.clientId) {
          room.sendTo(s.clientId, { t: 'profile', profile: await profileFor(s.playerId, s.name) }, s.homeNode);
        }
      }
      broadcastLeaderboard();
    });
  };
}

async function sendLeaderboard(client) {
  send(client.ws, { t: 'leaderboard', leaderboard: await coord.leaderboard(10) });
}
async function broadcastLeaderboard() {
  const lb = await coord.leaderboard(10);
  for (const c of clients.values()) send(c.ws, { t: 'leaderboard', leaderboard: lb });
}

// 重连恢复：仅当原房间在本节点时直接恢复（跨节点恢复需网关/重定向，见 README）
async function resumeRoom(client) {
  const pid = client.playerId;
  const rid = await coord.getPlayerRoom(pid);
  if (!rid) return;
  const host = await coord.roomHost(rid);
  if (!host) {
    await coord.clearPlayerRoom(pid);
    return;
  }
  if (host === coord.nodeId) {
    const room = rooms.get(rid);
    if (!room || room.seatOfPlayer(pid) < 0) return;
    clearTimeout(room.abandonTimer);
    room.abandonTimer = null;
    const seat = room.addHuman(client);
    client.roomId = rid;
    client.roomHost = coord.nodeId;
    send(client.ws, { t: 'joined', roomId: rid, seat });
    room.broadcastRoom();
    if (room.game) room.broadcastState();
  } else {
    // 远程房间：经网关 re-attach（宿主 addHuman 会按 playerId 恢复座位）
    client.roomId = rid;
    client.roomHost = host;
    await coord.publishToNode(host, {
      kind: 'join',
      roomId: rid,
      player: { playerId: pid, name: client.name },
      home: { node: coord.nodeId, clientId: client.id },
    });
  }
}

async function joinRoom(client, roomId) {
  const host = await coord.roomHost(roomId);
  if (!host) return send(client.ws, { t: 'error', msg: '房间不存在' });
  // 单牌局约束（全局）
  const cur = client.playerId ? await coord.getPlayerRoom(client.playerId) : null;
  if (cur && cur !== roomId) {
    return send(client.ws, { t: 'error', msg: '你已在另一个牌局中，请先退出' });
  }
  if (host === coord.nodeId) {
    // 本节点房间：直接入座
    const room = rooms.get(roomId);
    if (!room) return send(client.ws, { t: 'error', msg: '房间不存在' });
    if (room.status === 'playing' && room.seatOfPlayer(client.playerId) < 0) {
      return send(client.ws, { t: 'error', msg: '游戏已开始，无法加入' });
    }
    const seat = room.addHuman(client);
    if (seat < 0) return send(client.ws, { t: 'error', msg: '房间已满' });
    client.roomId = room.id;
    client.roomHost = coord.nodeId;
    if (client.playerId) await coord.setPlayerRoom(client.playerId, room.id);
    send(client.ws, { t: 'joined', roomId: room.id, seat });
    room.broadcastRoom();
    if (room.game) room.broadcastState();
    broadcastRooms();
  } else {
    // 网关路由：房间在别的节点，转发入座请求，由宿主节点回投 joined/state
    client.roomId = roomId;
    client.roomHost = host;
    if (client.playerId) await coord.setPlayerRoom(client.playerId, roomId);
    await coord.publishToNode(host, {
      kind: 'join',
      roomId,
      player: { playerId: client.playerId, name: client.name },
      home: { node: coord.nodeId, clientId: client.id },
    });
  }
}

// 游戏动作路由：本节点房间本地处理，远程房间经总线转发到宿主节点
function routeAction(client, action, payload) {
  if (!client.roomId) return;
  if (!client.roomHost || client.roomHost === coord.nodeId) {
    const room = rooms.get(client.roomId);
    if (!room) return;
    applyLocalAction(room, client.id, action, payload, client);
  } else {
    coord.publishToNode(client.roomHost, {
      kind: 'action',
      roomId: client.roomId,
      clientId: client.id,
      action,
      payload,
      home: { node: coord.nodeId, clientId: client.id },
    });
  }
}

function applyLocalAction(room, clientId, action, payload) {
  switch (action) {
    case 'start': {
      const r = room.start();
      if (!r.ok) room.err(clientId, r.reason);
      break;
    }
    case 'leave':
      room.humanLeave(clientId);
      room.broadcastRoom();
      if (room.isEmpty()) destroyRoom(room);
      broadcastRooms();
      break;
    default:
      // 游戏动作（bid/double/play/pass 及未来其它）统一经适配器处理
      room.handleAction(clientId, action, payload);
  }
}

async function leaveRoom(client) {
  if (!client.roomId) return;
  const roomId = client.roomId, host = client.roomHost, pid = client.playerId;
  client.roomId = null;
  client.roomHost = null;
  if (pid) await coord.clearPlayerRoom(pid);
  if (host && host !== coord.nodeId) {
    await coord.publishToNode(host, { kind: 'action', roomId, clientId: client.id, action: 'leave' });
    return;
  }
  const room = rooms.get(roomId);
  if (!room) return;
  room.humanLeave(client.id);
  room.broadcastRoom();
  if (room.isEmpty()) await destroyRoom(room);
  broadcastRooms();
}

async function handleDisconnect(client) {
  const roomId = client.roomId, host = client.roomHost, pid = client.playerId;
  client.roomId = null;
  client.roomHost = null;
  if (!roomId) {
    if (pid) await coord.clearPlayerRoom(pid);
    return;
  }
  if (host && host !== coord.nodeId) {
    // 远程房间：通知宿主标记托管，保留 playerRoom 以便跨节点重连恢复
    await coord.publishToNode(host, { kind: 'disconnect', roomId, clientId: client.id, playerId: pid });
    return;
  }
  const room = rooms.get(roomId);
  if (!room) {
    if (pid) await coord.clearPlayerRoom(pid);
    return;
  }
  const wasPlaying = room.status === 'playing';
  room.markDisconnected(client.id);
  room.broadcastRoom();
  if (!wasPlaying && pid) await coord.clearPlayerRoom(pid);
  if (room.isEmpty()) await destroyRoom(room);
  else if (room.connectedHumanCount() === 0) {
    clearTimeout(room.abandonTimer);
    room.abandonTimer = setTimeout(() => destroyRoom(room), 90000);
  }
  broadcastRooms();
}

async function destroyRoom(room) {
  room.destroyed = true;
  clearTimeout(room.timer);
  clearTimeout(room.abandonTimer);
  for (const s of room.seats) {
    if (s && s.kind === 'human' && s.playerId) await coord.clearPlayerRoom(s.playerId);
  }
  rooms.delete(room.id);
  await coord.unregisterRoom(room.id);
  broadcastRooms();
}

function roomOf(client) {
  return client.roomId ? rooms.get(client.roomId) : null;
}

async function sendRooms(client) {
  send(client.ws, { t: 'rooms', rooms: await coord.listRooms() });
}

async function broadcastRooms() {
  const list = await coord.listRooms();
  for (const c of clients.values()) send(c.ws, { t: 'rooms', rooms: list });
}

function send(ws, payload) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
}

await coord.init();
httpServer.listen(PORT, () => {
  console.log(`[棋牌乐] 联机服务已启动: http://localhost:${PORT}  ws://localhost:${PORT}/ws  [${coord.backend}/${coord.nodeId}]`);
});
