// 炸金花 单机控制器：驱动引擎 + 5 家 AI 下注节奏 + 人类动作
import { reactive, computed } from 'vue';
import { createGame, applyCall, applyRaise, applyPeek, applyFold, applyCompare, Phase } from '@shared/zhajinhua/game.js';
import { decide, buildAIContext } from '@shared/zhajinhua/ai.js';
import { sfx } from '@/core/sound.js';

const MY_SEAT = 0;
const AI_DELAY = 900;
const NAMES = ['你', '小智', '阿宝', '小六', '老王'];

export function useSinglePlayer(playerName = '你') {
  const state = reactive({
    game: null,
    busy: false,
    toast: '',
    showResult: false,
    scored: false,
    dealId: 0,
    totalScore: Number(localStorage.getItem('zjh_single_score') || 0),
    compareTarget: false, // 是否处于「选择比牌对象」模式
  });
  const players = NAMES.map((n, i) => ({ name: i === 0 ? playerName : n, isAI: i !== 0 }));

  function newGame() {
    state.game = createGame(players);
    state.showResult = false;
    state.busy = false;
    state.scored = false;
    state.compareTarget = false;
    state.dealId++;
    sfx.deal();
    drive();
  }

  const game = computed(() => state.game);
  const phase = computed(() => state.game?.phase);
  const me = computed(() => state.game?.players[MY_SEAT]);
  const myLooked = computed(() => !!me.value?.looked);
  const myHand = computed(() => me.value?.hand || []);
  const currentSeat = computed(() => state.game?.currentSeat);
  const isMyTurn = computed(() => state.game && state.game.phase === Phase.BETTING && state.game.currentSeat === MY_SEAT && !state.busy);
  const pot = computed(() => state.game?.pot || 0);
  const stake = computed(() => state.game?.stake || 0);
  const myFolded = computed(() => !!me.value?.folded);
  const toCall = computed(() => (myLooked.value ? stake.value * 2 : stake.value));
  const aliveOthers = computed(() => (state.game ? state.game.players.filter((p) => !p.folded && p.seat !== MY_SEAT) : []));

  function apply(fn) {
    const r = fn();
    if (!r.ok) return flash(r.reason);
    state.game = r.state;
    state.compareTarget = false;
    drive();
    return true;
  }
  function humanPeek() { if (isMyTurn.value) { if (apply(() => applyPeek(state.game, MY_SEAT))) { sfx.card(); } } }
  function humanCall() { if (isMyTurn.value && apply(() => applyCall(state.game, MY_SEAT))) sfx.bid(); }
  function humanRaise(newStake) { if (isMyTurn.value && apply(() => applyRaise(state.game, MY_SEAT, { stake: newStake }))) sfx.bid(); }
  function humanFold() { if (isMyTurn.value) apply(() => applyFold(state.game, MY_SEAT)); }
  function beginCompare() { if (isMyTurn.value && myLooked.value) state.compareTarget = true; }
  function cancelCompare() { state.compareTarget = false; }
  function humanCompare(targetSeat) { if (isMyTurn.value && apply(() => applyCompare(state.game, MY_SEAT, { targetSeat }))) sfx.bomb(); }

  let timer = null;
  function drive() {
    clearTimeout(timer);
    const g = state.game;
    if (!g) return;
    if (g.phase === Phase.FINISHED) {
      state.busy = false;
      state.showResult = true;
      if (!state.scored && g.result) {
        state.scored = true;
        state.totalScore += g.result.deltas[MY_SEAT];
        localStorage.setItem('zjh_single_score', String(state.totalScore));
      }
      const win = g.result?.winnerSeat === MY_SEAT;
      setTimeout(() => (win ? sfx.win() : sfx.lose()), 250);
      return;
    }
    if (g.currentSeat === MY_SEAT) {
      state.busy = false;
      sfx.yourTurn();
      return;
    }
    state.busy = true;
    timer = setTimeout(stepAI, AI_DELAY);
  }

  function stepAI() {
    const g = state.game;
    if (!g || g.phase !== Phase.BETTING || g.currentSeat === MY_SEAT) return (state.busy = false);
    const seat = g.currentSeat;
    const dec = decide(buildAIContext(g, seat));
    let r = dispatch(g, seat, dec);
    if (!r || !r.ok) r = applyFold(g, seat); // 兜底
    if (r.ok) {
      state.game = r.state;
      if (dec.action === 'peek') sfx.card();
      else if (dec.action === 'compare') sfx.bomb();
      else if (dec.action !== 'fold') sfx.bid();
    }
    drive();
  }

  function dispatch(g, seat, dec) {
    switch (dec.action) {
      case 'call': return applyCall(g, seat);
      case 'raise': return applyRaise(g, seat, dec.payload);
      case 'peek': return applyPeek(g, seat);
      case 'fold': return applyFold(g, seat);
      case 'compare': return applyCompare(g, seat, dec.payload);
      default: return { ok: false };
    }
  }

  function flash(msg) {
    state.toast = msg;
    setTimeout(() => { if (state.toast === msg) state.toast = ''; }, 1800);
  }

  return {
    state, game, phase, mySeat: MY_SEAT, me, myLooked, myHand, currentSeat, isMyTurn,
    pot, stake, toCall, myFolded, aliveOthers,
    newGame, humanPeek, humanCall, humanRaise, humanFold, beginCompare, cancelCompare, humanCompare,
    Phase,
  };
}
