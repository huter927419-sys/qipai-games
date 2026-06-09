// 德州扑克 单机控制器：驱动引擎 + 9 家 AI 下注节奏 + 人类动作
import { reactive, computed } from 'vue';
import { createGame, applyFold, applyCheck, applyCall, applyRaise, applyAllIn, Phase } from '@shared/holdem/game.js';
import { decide, buildAIContext } from '@shared/holdem/ai.js';
import { sfx } from '@/core/sound.js';

const MY_SEAT = 0;
const AI_DELAY = 750;
const NAMES = ['你', '小智', '阿宝', '小六', '老王', '阿杰', '大壮', '丽姐', '阿康'];

export function useSinglePlayer(playerName = '你') {
  const state = reactive({
    game: null,
    busy: false,
    toast: '',
    showResult: false,
    scored: false,
    dealId: 0,
    totalScore: Number(localStorage.getItem('tex_single_score') || 0),
  });
  const players = NAMES.map((n, i) => ({ name: i === 0 ? playerName : n, isAI: i !== 0 }));

  function newGame() {
    state.game = createGame(players);
    state.showResult = false;
    state.busy = false;
    state.scored = false;
    state.dealId++;
    sfx.deal();
    drive();
  }

  const game = computed(() => state.game);
  const phase = computed(() => state.game?.phase);
  const me = computed(() => state.game?.players[MY_SEAT]);
  const myHole = computed(() => me.value?.hole || []);
  const board = computed(() => state.game?.board || []);
  const pot = computed(() => state.game?.pot || 0);
  const currentSeat = computed(() => state.game?.currentSeat);
  const betToCall = computed(() => state.game?.betToCall || 0);
  const minRaise = computed(() => state.game?.minRaise || 0);
  const myStack = computed(() => me.value?.stack || 0);
  const myBet = computed(() => me.value?.bet || 0);
  const myFolded = computed(() => !!me.value?.folded);
  const isMyTurn = computed(() => state.game && state.game.phase !== Phase.FINISHED && state.game.currentSeat === MY_SEAT && !me.value?.folded && !me.value?.allIn && !state.busy);
  const toCall = computed(() => Math.max(0, Math.min(betToCall.value - myBet.value, myStack.value)));
  const canCheck = computed(() => toCall.value === 0);
  // 加注下限/上限（to 口径）
  const minRaiseTo = computed(() => Math.min(myBet.value + myStack.value, betToCall.value + minRaise.value));
  const maxRaiseTo = computed(() => myBet.value + myStack.value);

  function apply(fn) {
    const r = fn();
    if (!r.ok) return flash(r.reason);
    state.game = r.state;
    drive();
    return true;
  }
  function humanFold() { if (isMyTurn.value) apply(() => applyFold(state.game, MY_SEAT)); }
  function humanCheck() { if (isMyTurn.value && apply(() => applyCheck(state.game, MY_SEAT))) sfx.pass(); }
  function humanCall() { if (isMyTurn.value && apply(() => applyCall(state.game, MY_SEAT))) sfx.bid(); }
  function humanRaise(to) { if (isMyTurn.value && apply(() => applyRaise(state.game, MY_SEAT, { to }))) sfx.bid(); }
  function humanAllIn() { if (isMyTurn.value && apply(() => applyAllIn(state.game, MY_SEAT))) sfx.bomb(); }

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
        localStorage.setItem('tex_single_score', String(state.totalScore));
      }
      const win = g.result?.winners?.includes(MY_SEAT);
      setTimeout(() => (win ? sfx.win() : sfx.lose()), 250);
      return;
    }
    if (g.currentSeat === MY_SEAT && !g.players[MY_SEAT].folded && !g.players[MY_SEAT].allIn) {
      state.busy = false;
      sfx.yourTurn();
      return;
    }
    state.busy = true;
    timer = setTimeout(stepAI, AI_DELAY);
  }

  function stepAI() {
    const g = state.game;
    if (!g || g.phase === Phase.FINISHED) return (state.busy = false);
    const seat = g.currentSeat;
    if (seat === MY_SEAT && !g.players[MY_SEAT].folded && !g.players[MY_SEAT].allIn) return (state.busy = false);
    const dec = decide(buildAIContext(g, seat));
    let r = dispatch(g, seat, dec);
    if (!r || !r.ok) { r = applyCheck(g, seat); if (!r.ok) r = applyFold(g, seat); }
    if (r.ok) {
      state.game = r.state;
      if (dec.action === 'allin') sfx.bomb();
      else if (dec.action === 'fold') sfx.pass();
      else sfx.bid();
    }
    drive();
  }

  function dispatch(g, seat, dec) {
    switch (dec.action) {
      case 'fold': return applyFold(g, seat);
      case 'check': return applyCheck(g, seat);
      case 'call': return applyCall(g, seat);
      case 'raise': return applyRaise(g, seat, dec.payload);
      case 'allin': return applyAllIn(g, seat);
      default: return { ok: false };
    }
  }

  function flash(msg) {
    state.toast = msg;
    setTimeout(() => { if (state.toast === msg) state.toast = ''; }, 1800);
  }

  return {
    state, game, phase, mySeat: MY_SEAT, me, myHole, board, pot, currentSeat,
    betToCall, minRaise, myStack, myBet, myFolded, isMyTurn, toCall, canCheck, minRaiseTo, maxRaiseTo,
    newGame, humanFold, humanCheck, humanCall, humanRaise, humanAllIn, Phase,
  };
}
