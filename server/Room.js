// 房间 —— 持有权威对局状态，驱动 AI，向人类玩家广播各自视图
import { createGame, applyBid, applyDouble, applyPlay, applyPass, viewFor, Phase } from '../shared/doudizhu/game.js';
import { decideBid, decideDouble, buildAIContext } from '../shared/doudizhu/ai.js';
import { decidePlayAsync } from './aiService.js';
import { randomBytes } from 'node:crypto';

// 密码学安全随机数 [0,1)，用于服务端洗牌，避免 Math.random 可预测带来的理论作弊风险
function cryptoRng() {
  return randomBytes(4).readUInt32BE(0) / 0x100000000;
}

const AI_NAMES = ['小智', '阿宝', '小六', '老王', '阿杰'];
const AI_DELAY = Number(process.env.AI_DELAY ?? 1000);

let roomSeq = 1;

export class Room {
  constructor(name) {
    this.id = 'R' + (roomSeq++).toString().padStart(4, '0');
    this.name = name || `房间 ${this.id}`;
    this.seats = [null, null, null]; // 每个座位: { kind:'human'|'ai', clientId?, name }
    this.game = null;
    this.status = 'waiting'; // waiting | playing | finished
    this.timer = null;
    this.destroyed = false;
    this.onBroadcast = null; // 由 server 注入
  }

  // ===== 座位管理（座位归属于 playerId，clientId 仅为当前连接）=====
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
  // 该座位是否由 AI 代打（真 AI 或掉线托管）
  isAuto(seat) {
    const s = this.seats[seat];
    return !!s && (s.kind === 'ai' || s.disconnected);
  }

  // 加入或恢复座位（按 playerId）。返回座位号，满/进行中无法新加入返回 -1。
  addHuman(client) {
    const existing = client.playerId ? this.seatOfPlayer(client.playerId) : -1;
    if (existing >= 0) {
      // 重连恢复：重新绑定当前连接（可能换到了别的节点），解除托管
      const s = this.seats[existing];
      s.clientId = client.id;
      s.name = client.name;
      s.homeNode = client.homeNode;
      s.disconnected = false;
      this.maybeDriveAI();
      return existing;
    }
    if (this.status !== 'waiting') return -1; // 进行中的牌局不接受新玩家
    const seat = this.seats.findIndex((s) => s === null);
    if (seat < 0) return -1;
    this.seats[seat] = {
      kind: 'human',
      playerId: client.playerId,
      clientId: client.id,
      name: client.name,
      homeNode: client.homeNode, // 该玩家连接所在的节点（网关投递用）
      disconnected: false,
    };
    return seat;
  }

  // 连接断开：进行中则保留座位并由 AI 托管，等待重连；否则释放座位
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

  // 主动离开：进行中则把座位交给 AI（永久），否则释放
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
    if (this.humanCount() < 1) return { ok: false, reason: '至少需要 1 名玩家' };
    // 空位补 AI
    let ai = 0;
    this.seats = this.seats.map((s) => s || { kind: 'ai', name: AI_NAMES[ai++ % AI_NAMES.length] });
    this.game = createGame(this.seats.map((s) => ({ name: s.name, isAI: s.kind === 'ai' })), cryptoRng);
    this.status = 'playing';
    this.broadcastRoom();
    this.broadcastState();
    this.maybeDriveAI();
    return { ok: true };
  }

  // ===== 玩家动作 =====
  handleBid(clientId, value) {
    const seat = this.seatOfClient(clientId);
    if (seat < 0) return this.err(clientId, '你不在座位上');
    const r = applyBid(this.game, seat, value);
    if (!r.ok) return this.err(clientId, r.reason);
    this.game = r.state;
    this.afterMove();
  }

  handleDouble(clientId, choice) {
    const seat = this.seatOfClient(clientId);
    if (seat < 0) return this.err(clientId, '你不在座位上');
    const r = applyDouble(this.game, seat, choice);
    if (!r.ok) return this.err(clientId, r.reason);
    this.game = r.state;
    this.afterMove();
  }

  handlePlay(clientId, cardIds) {
    const seat = this.seatOfClient(clientId);
    if (seat < 0) return this.err(clientId, '你不在座位上');
    const cards = this.resolveCards(seat, cardIds);
    if (!cards) return this.err(clientId, '手牌不匹配');
    const r = applyPlay(this.game, seat, cards);
    if (!r.ok) return this.err(clientId, r.reason);
    this.game = r.state;
    this.afterMove();
  }

  handlePass(clientId) {
    const seat = this.seatOfClient(clientId);
    if (seat < 0) return this.err(clientId, '你不在座位上');
    const r = applyPass(this.game, seat);
    if (!r.ok) return this.err(clientId, r.reason);
    this.game = r.state;
    this.afterMove();
  }

  resolveCards(seat, cardIds) {
    const hand = this.game.players[seat].hand;
    const map = new Map(hand.map((c) => [c.id, c]));
    const cards = [];
    for (const id of cardIds) {
      if (!map.has(id)) return null;
      cards.push(map.get(id));
    }
    return cards;
  }

  afterMove() {
    this.broadcastState();
    if (this.game.phase === Phase.FINISHED) {
      this.status = 'finished';
      this.onSettle && this.onSettle(this); // 累计积分（按 playerId）
      this.broadcastRoom();
      return;
    }
    this.maybeDriveAI();
  }

  // ===== AI 驱动 =====
  maybeDriveAI() {
    clearTimeout(this.timer);
    const g = this.game;
    if (!g || g.phase === Phase.FINISHED) return;
    const seat = g.currentSeat;
    if (this.isAuto(seat)) {
      this.timer = setTimeout(() => this.stepAI(seat).catch((e) => console.error('[Room] stepAI:', e.message)), AI_DELAY);
    }
  }

  async stepAI(seat) {
    const g = this.game;
    if (!g || g.currentSeat !== seat) return;
    // 叫分/加倍是轻量计算，主线程直接做
    if (g.phase === Phase.BIDDING) {
      const r = applyBid(g, seat, decideBid(g.players[seat].hand, g.bidding.currentBid));
      if (r.ok) this.game = r.state;
      this.afterMove();
      return;
    }
    if (g.phase === Phase.DOUBLING) {
      const r = applyDouble(g, seat, decideDouble(g.players[seat].hand, seat === g.landlordSeat));
      if (r.ok) this.game = r.state;
      this.afterMove();
      return;
    }
    if (g.phase === Phase.PLAYING) {
      // 出牌（重计算）丢到工作线程，不阻塞主线程
      const ctx = buildAIContext(g, seat);
      const dec = await decidePlayAsync(ctx);
      // 异步返回后状态可能已变（房间销毁/局已切换），需校验
      if (this.destroyed || !this.game || this.game.phase !== Phase.PLAYING || this.game.currentSeat !== seat) return;
      const g2 = this.game;
      let r;
      if (dec && dec.action === 'play' && dec.cards) r = applyPlay(g2, seat, dec.cards);
      else if (dec && dec.action === 'pass') r = applyPass(g2, seat);
      if (!r || !r.ok) {
        // 兜底：worker 异常或非法步
        if (ctx.toBeat === null) {
          const c = [...g2.players[seat].hand].sort((a, b) => a.value - b.value)[0];
          r = applyPlay(g2, seat, [c]);
        } else r = applyPass(g2, seat);
      }
      if (r && r.ok) this.game = r.state;
      this.afterMove();
    }
  }

  // ===== 广播 =====
  roomSummary() {
    return {
      id: this.id,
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
        this.sendTo && this.sendTo(s.clientId, { t: 'state', view: viewFor(this.game, seat) }, s.homeNode);
      }
    });
  }

  err(clientId, msg) {
    const seat = this.seatOfClient(clientId);
    const home = seat >= 0 ? this.seats[seat].homeNode : undefined;
    this.sendTo && this.sendTo(clientId, { t: 'error', msg }, home);
  }
}
