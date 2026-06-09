// 通用联机客户端：管理 WebSocket 连接、大厅房间列表、对局视图。
// 各游戏通过 createOnlineClient(gameId, prefix) 复用 —— prefix 用于 localStorage 命名空间，
// 使不同游戏的身份/昵称互不串扰（如 ddz_*、pdk_*）。
// 牌型/特效用斗地主的通用「梯子牌」规则（各棋牌共用）。
import { reactive } from 'vue';
import { sfx } from '@/core/sound.js';
import { parseCombo, ComboType } from '@shared/doudizhu/rules.js';

// 持久用户身份：本地生成一次，断线/重开浏览器仍是同一用户（按游戏命名空间隔离）
function getPlayerId(prefix) {
  const key = `${prefix}_pid`;
  let id = localStorage.getItem(key);
  if (!id) {
    id = (crypto.randomUUID && crypto.randomUUID()) || 'p_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(key, id);
  }
  return id;
}

export function createOnlineClient(gameId, prefix) {
  const nameKey = `${prefix}_name`;
  const playerId = getPlayerId(prefix);
  const state = reactive({
    connected: false,
    clientId: null,
    playerId,
    name: localStorage.getItem(nameKey) || '',
    rooms: [],
    roomId: null,
    mySeat: null,
    roomInfo: null, // { id,name,status,seats }
    view: null, // 对局视图（来自服务端 viewFor）
    toast: '',
    selected: new Set(),
    flash: null, // 炸弹/王炸特效
    profile: null, // 我的累计档案 { name, score, games, wins }
    leaderboard: [], // 排行榜
    kicked: '', // 被顶号时的提示
  });

  let ws = null;
  let prevView = null;
  let flashTimer = null;

  function connect() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onopen = () => {
      state.connected = true;
      sendHello();
      send({ t: 'listRooms' });
    };
    ws.onclose = () => {
      state.connected = false;
      if (state.kicked) return; // 被顶号，不自动重连，避免与新会话来回抢
      setTimeout(() => connect(), 1500);
    };
    ws.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      onMessage(msg);
    };
  }

  function onMessage(msg) {
    switch (msg.t) {
      case 'welcome':
        state.clientId = msg.id;
        if (!state.name) state.name = msg.name;
        break;
      case 'rooms':
        // 只显示本游戏的房间（大厅是全局的，可能含其它棋牌）
        state.rooms = (msg.rooms || []).filter((r) => !r.gameId || r.gameId === gameId);
        break;
      case 'joined':
        state.roomId = msg.roomId;
        state.mySeat = msg.seat;
        break;
      case 'room':
        state.roomInfo = msg.room;
        if (msg.room && state.roomId === msg.room.id && msg.room.status === 'waiting') {
          state.view = null;
        }
        break;
      case 'state':
        reactToState(prevView, msg.view);
        prevView = msg.view;
        state.view = msg.view;
        state.mySeat = msg.view.mySeat;
        state.selected = new Set();
        break;
      case 'kicked':
        state.kicked = msg.msg || '你的账号已在别处登录';
        state.view = null;
        state.roomId = null;
        flash(state.kicked);
        break;
      case 'profile':
        state.profile = msg.profile;
        break;
      case 'leaderboard':
        state.leaderboard = msg.leaderboard || [];
        break;
      case 'error':
        flash(msg.msg);
        break;
    }
  }

  function sendHello() {
    send({ t: 'hello', name: state.name || undefined, playerId: state.playerId });
  }

  function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  }

  // 对比前后视图，触发音效与特效
  function reactToState(prev, next) {
    if (!next) return;
    const key = (e) => (e && e.cards ? e.cards.map((c) => c.id).join(',') : e ? 'pass' : '');
    next.tableEntries?.forEach((e, seat) => {
      const before = prev?.tableEntries?.[seat];
      if (key(e) === key(before)) return; // 该座位无变化
      if (!e) return;
      if (e.type === 'pass') sfx.pass();
      else if (e.type === 'play') {
        const combo = parseCombo(e.cards);
        if (combo.type === ComboType.ROCKET) {
          sfx.rocket();
          doFlash('rocket');
        } else if (combo.type === ComboType.BOMB) {
          sfx.bomb();
          doFlash('bomb');
        } else sfx.card();
      }
    });
    // 轮到我
    if (next.phase === 'playing' && next.currentSeat === next.mySeat && prev?.currentSeat !== next.mySeat) {
      sfx.yourTurn();
    }
    // 发牌（首次进入出牌阶段）
    if (next.phase === 'playing' && prev?.phase !== 'playing') sfx.deal();
    // 叫分（仅含此阶段的游戏会触发，如斗地主）
    if (next.phase === 'bidding' && prev && prev.bidding?.idx !== next.bidding?.idx) sfx.bid();
    // 加倍选择
    if (next.phase === 'doubling' && prev && prev.doubling?.idx !== next.doubling?.idx) sfx.bid();
    // 结算
    if (next.phase === 'finished' && prev?.phase !== 'finished') {
      const win = (next.result?.deltas[next.mySeat] ?? 0) >= 0;
      setTimeout(() => (win ? sfx.win() : sfx.lose()), 250);
    }
  }

  function doFlash(type) {
    state.flash = type;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (state.flash = null), 700);
  }

  function setName(name) {
    state.name = name.slice(0, 12);
    localStorage.setItem(nameKey, state.name);
    sendHello();
  }

  function createRoom(name) {
    send({ t: 'createRoom', name, gameId });
  }
  function joinRoom(roomId) {
    send({ t: 'joinRoom', roomId });
  }
  function leaveRoom() {
    send({ t: 'leaveRoom' });
    state.roomId = null;
    state.roomInfo = null;
    state.view = null;
    state.mySeat = null;
  }
  function startGame() {
    send({ t: 'start' });
  }
  function bid(value) {
    send({ t: 'bid', value });
  }
  function double(choice) {
    send({ t: 'double', choice });
  }
  function play(cards) {
    send({ t: 'play', cardIds: cards.map((c) => c.id) });
  }
  function pass() {
    send({ t: 'pass' });
  }
  // 通用动作入口：新游戏（如炸金花）用 action('bet', {amount}) 等，无需扩协议
  function action(type, payload) {
    send({ t: 'action', action: type, payload });
  }
  function refreshRooms() {
    send({ t: 'listRooms' });
  }

  function flash(msg) {
    state.toast = msg;
    setTimeout(() => {
      if (state.toast === msg) state.toast = '';
    }, 1800);
  }

  function dispose() {
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
  }

  return {
    state,
    connect,
    dispose,
    setName,
    createRoom,
    joinRoom,
    leaveRoom,
    startGame,
    bid,
    double,
    play,
    pass,
    action,
    refreshRooms,
    flash,
  };
}
