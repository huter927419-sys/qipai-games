// 跑得快 单机控制器：驱动引擎 + AI 节奏 + 选牌/提示
import { reactive, computed } from 'vue';
import { createGame, applyPlay, applyPass, Phase } from '@shared/paodekuai/game.js';
import { decidePlay } from '@shared/paodekuai/ai.js';
import { enumerateLeads, enumerateBeats } from '@shared/doudizhu/moves.js';
import { parseCombo, canBeat } from '@shared/doudizhu/rules.js';
import { sfx } from '@/core/sound.js';

const MY_SEAT = 0;
const AI_DELAY = 800;

export function useSinglePlayer(playerName = '你') {
  const state = reactive({
    game: null,
    selected: new Set(),
    busy: false,
    toast: '',
    table: [null, null, null],
    showResult: false,
    scored: false,
    flash: null,
    dealId: 0,
    totalScore: Number(localStorage.getItem('pdk_single_score') || 0),
  });
  const players = [{ name: playerName, isAI: false }, { name: '小智', isAI: true }, { name: '阿宝', isAI: true }];

  function newGame() {
    state.game = createGame(players);
    state.selected = new Set();
    state.table = [null, null, null];
    state.showResult = false;
    state.busy = false;
    state.scored = false;
    state.flash = null;
    state.dealId++;
    sfx.deal();
    drive();
  }

  const game = computed(() => state.game);
  const phase = computed(() => state.game?.phase);
  const myHand = computed(() => state.game?.players[MY_SEAT]?.hand || []);
  const currentSeat = computed(() => state.game?.currentSeat);
  const isMyTurn = computed(() => state.game && state.game.currentSeat === MY_SEAT && !state.busy);
  const toBeat = computed(() => {
    const g = state.game;
    if (!g || g.phase !== Phase.PLAYING) return null;
    if (g.lastPlay && g.controlSeat !== g.currentSeat) return g.lastPlay.combo;
    return null;
  });
  const iHaveControl = computed(() => {
    const g = state.game;
    return g && (!g.lastPlay || g.controlSeat === MY_SEAT);
  });
  const selectedCards = computed(() => myHand.value.filter((c) => state.selected.has(c.id)));
  const selectedCombo = computed(() => (selectedCards.value.length ? parseCombo(selectedCards.value) : null));

  function toggleCard(card) {
    if (!isMyTurn.value || phase.value !== Phase.PLAYING) return;
    const s = new Set(state.selected);
    s.has(card.id) ? s.delete(card.id) : s.add(card.id);
    state.selected = s;
  }

  function humanPlay() {
    if (!isMyTurn.value) return;
    const cards = selectedCards.value;
    if (!cards.length) return flash('请选择要出的牌');
    const lead = iHaveControl.value;
    const r = applyPlay(state.game, MY_SEAT, cards);
    if (!r.ok) return flash(r.reason);
    record(MY_SEAT, cards, lead);
    sfx.card();
    state.game = r.state;
    state.selected = new Set();
    drive();
  }
  function humanPass() {
    if (!isMyTurn.value) return;
    const r = applyPass(state.game, MY_SEAT);
    if (!r.ok) return flash(r.reason);
    record(MY_SEAT, [], false);
    sfx.pass();
    state.game = r.state;
    state.selected = new Set();
    drive();
  }
  function hint() {
    if (!isMyTurn.value) return;
    const moves = toBeat.value ? enumerateBeats(myHand.value, toBeat.value) : enumerateLeads(myHand.value);
    if (!moves.length) return flash(iHaveControl.value ? '没有可出的牌' : '没有能压过的牌');
    moves.sort((a, b) => a.combo.mainValue - b.combo.mainValue || a.cards.length - b.cards.length);
    state.selected = new Set(moves[0].cards.map((c) => c.id));
  }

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
        localStorage.setItem('pdk_single_score', String(state.totalScore));
      }
      const win = (g.result?.deltas[MY_SEAT] ?? 0) >= 0;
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
    if (!g || g.currentSeat === MY_SEAT) return (state.busy = false);
    const seat = g.currentSeat;
    const ctx = {
      hand: g.players[seat].hand,
      toBeat: g.lastPlay && g.controlSeat !== seat ? g.lastPlay.combo : null,
      handsCount: g.players.map((p) => p.hand.length),
      mySeat: seat,
    };
    const lead = ctx.toBeat === null;
    const dec = decidePlay(ctx);
    let r = dec.action === 'play' ? applyPlay(g, seat, dec.cards) : applyPass(g, seat);
    if (!r.ok) {
      if (lead) {
        const c = [...g.players[seat].hand].sort((a, b) => a.value - b.value)[0];
        r = applyPlay(g, seat, [c]);
        if (r.ok) record(seat, [c], true);
      } else {
        r = applyPass(g, seat);
        if (r.ok) record(seat, [], false);
      }
    } else {
      if (dec.action === 'play') { record(seat, dec.cards, lead); sfx.card(); } else { record(seat, [], false); sfx.pass(); }
    }
    if (r.ok) state.game = r.state;
    drive();
  }

  function record(seat, cards, isLead) {
    const arr = isLead ? [null, null, null] : state.table.slice();
    arr[seat] = { type: cards.length ? 'play' : 'pass', cards };
    state.table = arr;
  }
  function flash(msg) {
    state.toast = msg;
    setTimeout(() => { if (state.toast === msg) state.toast = ''; }, 1800);
  }

  return { state, game, phase, mySeat: MY_SEAT, myHand, currentSeat, isMyTurn, toBeat, iHaveControl, selectedCards, selectedCombo, newGame, toggleCard, humanPlay, humanPass, hint, Phase };
}
