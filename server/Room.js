// 房间 —— 持有权威对局状态，驱动 AI，向人类玩家广播各自视图。
// 与具体游戏解耦：通过 gameId 取「游戏适配器」，所有引擎/AI 逻辑经适配器调用。
import { getServerGame } from './games/registry.js';
import { decideAsync } from './aiService.js';
import { randomBytes } from 'node:crypto';

// 密码学安全随机数 [0,1)，用于服务端洗牌，避免 Math.random 可预测带来的理论作弊风险
function cryptoRng() {
  return randomBytes(4).readUInt32BE(0) / 0x100000000;
}

const AI_NAMES = ['小智', '阿宝', '小六', '老王', '阿杰'];
const AI_DELAY = Number(process.env.AI_DELAY ?? 1000);

let roomSeq = 1;

export class Room {
  constructor(name, gameId = 'doudizhu') {
    this.gameId = gameId;
    this.A = getServerGame(gameId);
    if (!this.A) throw new Error('未知游戏: ' + gameId);
    this.Phase = this.A.Phase;
    this.id = 'R' + (roomSeq++).toString().padStart(4, '0');
    this.name = name || `房间 ${this.id}`;
    this.seats = new Array(this.A.numPlayers).fill(null); // 座位归属 playerId，clientId 仅当前连接
    this.game = null;
    this.status = 'waiting'; // waiting | playing | finished
    this.timer = null;
    this.destroyed = false;
    this.onBroadcast = null; // 由 server 注入
  }

  // ===== 座位管理 =====
  humanCount() {
    return this.seats.filter((s) => s && s.kind === 'human').length;
  }
  connectedHumanCount() {
    return this.seats.filter((s) => s && s.kind === 'human' && !s.disconnected && s.clientId).length;
  }
  isEmpty() {
    return this.humanCount() === 0;
  }
  seatOfClient(clientId) {
    return this.seats.findIndex((s) => s && s.kind === 'human' && s.clientId === clientId);
  }
  seatOfPlayer(playerId) {
    return this.seats.findIndex((s) => s && s.kind === 'human' && s.playerId === playerId);
  }
  isAuto(seat) {
    const s = this.seats[seat];
    return !!s && (s.kind === 'ai' || s.disconnected);
  }

  addHuman(client) {
    const existing = client.playerId ? this.seatOfPlayer(client.playerId) : -1;
    if (existing >= 0) {
      const s = this.seats[existing];
      s.clientId = client.id;
      s.name = client.name;
      s.homeNode = client.homeNode;
      s.disconnected = false;
      this.maybeDriveAI();
      return existing;
    }
    if (this.status !== 'waiting') return -1;
    const seat = this.seats.findIndex((s) => s === null);
    if (seat < 0) return -1;
    this.seats[seat] = {
      kind: 'human',
      playerId: client.playerId,
      clientId: client.id,
      name: client.name,
      homeNode: client.homeNode,
      disconnected: false,
    };
    return seat;
  }

  markDisconnected(clientId) {
    const seat = this.seatOfClient(clientId);
    if (seat < 0) return;
    if (this.status === 'playing') {
      const s = this.seats[seat];
      s.disconnected = true;
      s.clientId = null;
      this.maybeDriveAI();
    } else {
      this.seats[seat] = null;
    }
  }

  humanLeave(clientId) {
    const seat = this.seatOfClient(clientId);
    if (seat < 0) return;
    if (this.status === 'playing') {
      this.seats[seat] = { kind: 'ai', name: this.seats[seat].name + '(托管)' };
      this.maybeDriveAI();
    } else {
      this.seats[seat] = null;
    }
  }

  // ===== 开始游戏 =====
  start() {
    if (this.status === 'playing') return { ok: false, reason: '游戏已开始' };
    if (this.humanCount() < (this.A.minHumans || 1)) return { ok: false, reason: `至少需要 ${this.A.minHumans || 1} 名玩家` };
    let ai = 0;
    this.seats = this.seats.map((s) => s || { kind: 'ai', name: AI_NAMES[ai++ % AI_NAMES.length] });
    this.game = this.A.createGame(this.seats.map((s) => ({ name: s.name, isAI: s.kind === 'ai' })), cryptoRng);
    this.status = 'playing';
    this.broadcastRoom();
    this.broadcastState();
    this.maybeDriveAI();
    return { ok: true };
  }

  // ===== 玩家动作（统一入口）=====
  handleAction(clientId, action, payload) {
    const seat = this.seatOfClient(clientId);
    if (seat < 0) return this.err(clientId, '你不在座位上');
    const r = this.A.applyAction(this.game, seat, action, payload);
    if (!r.ok) return this.err(clientId, r.reason);
    this.game = r.state;
    this.afterMove();
  }

  afterMove() {
    this.broadcastState();
    if (this.game.phase === this.Phase.FINISHED) {
      this.status = 'finished';
      this.onSettle && this.onSettle(this);
      this.broadcastRoom();
      return;
    }
    this.maybeDriveAI();
  }

  // ===== AI 驱动 =====
  maybeDriveAI() {
    clearTimeout(this.timer);
    const g = this.game;
    if (!g || g.phase === this.Phase.FINISHED) return;
    const seat = g.currentSeat;
    if (this.isAuto(seat)) {
      this.timer = setTimeout(() => this.stepAI(seat).catch((e) => console.error('[Room] stepAI:', e.message)), AI_DELAY);
    }
  }

  async stepAI(seat) {
    const g = this.game;
    if (!g || g.currentSeat !== seat) return;
    // 轻量决策（主线程）
    const quick = this.A.ai.quick(g, seat);
    if (quick) {
      const r = this.A.applyAction(g, seat, quick.action, quick.payload);
      if (r.ok) this.game = r.state;
      this.afterMove();
      return;
    }
    // 重计算（worker 线程，不阻塞主线程）
    const ctx = this.A.ai.context(g, seat);
    const dec = await decideAsync(this.gameId, ctx);
    if (this.destroyed || !this.game || this.game.phase === this.Phase.FINISHED || this.game.currentSeat !== seat) return;
    const g2 = this.game;
    let r = dec && dec.action ? this.A.applyAction(g2, seat, dec.action, dec.payload) : null;
    if (!r || !r.ok) {
      const fb = this.A.ai.fallback(g2, seat);
      r = this.A.applyAction(g2, seat, fb.action, fb.payload);
    }
    if (r && r.ok) this.game = r.state;
    this.afterMove();
  }

  // ===== 广播 =====
  roomSummary() {
    return {
      id: this.id,
      gameId: this.gameId,
      name: this.name,
      status: this.status,
      seats: this.seats.map((s) => (s ? { kind: s.kind, name: s.name, disconnected: !!s.disconnected } : null)),
      humans: this.humanCount(),
    };
  }

  broadcastRoom() {
    this.onBroadcast && this.onBroadcast('room', this.roomSummary());
  }

  broadcastState() {
    if (!this.game) return;
    this.seats.forEach((s, seat) => {
      if (s && s.kind === 'human' && s.clientId && !s.disconnected) {
        this.sendTo && this.sendTo(s.clientId, { t: 'state', view: this.A.viewFor(this.game, seat) }, s.homeNode);
      }
    });
  }

  err(clientId, msg) {
    const seat = this.seatOfClient(clientId);
    const home = seat >= 0 ? this.seats[seat].homeNode : undefined;
    this.sendTo && this.sendTo(clientId, { t: 'error', msg }, home);
  }
}
