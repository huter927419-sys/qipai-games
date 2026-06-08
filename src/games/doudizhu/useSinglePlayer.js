// 单机对局控制器：封装状态机 + AI 节奏 + 选牌/提示/出牌动画钩子
import { reactive, computed, ref } from 'vue';
import { createGame, applyBid, applyDouble, applyPlay, applyPass, Phase } from '@shared/doudizhu/game.js';
import { decideBid, decideDouble, decidePlay, buildAIContext } from '@shared/doudizhu/ai.js';
import { enumerateBeats, enumerateLeads } from '@shared/doudizhu/moves.js';
import { parseCombo, ComboType } from '@shared/doudizhu/rules.js';
import { sfx } from '@/core/sound.js';

const MY_SEAT = 0;
const AI_DELAY = 850; // AI 思考间隔(ms)

export function useSinglePlayer(playerName = '你') {
  const state = reactive({
    game: null,
    selected: new Set(),
    busy: false, // AI 行动中，锁定人类操作
    toast: '',
    table: [null, null, null], // 当前这一墩每个座位的展示 { type:'play'|'pass', cards }
    showResult: false,
    flash: null, // 炸弹/王炸全屏特效 'bomb' | 'rocket'
    dealId: 0, // 每次发牌自增，用于触发发牌动画
    totalScore: Number(localStorage.getItem('ddz_single_score') || 0), // 本地累计积分
    scored: false, // 本局是否已计入累计（防重复）
  });

  const players = [
    { name: playerName, isAI: false },
    { name: '小智', isAI: true },
    { name: '阿宝', isAI: true },
  ];

  function newGame() {
    state.game = createGame(players);
    state.selected = new Set();
    state.table = [null, null, null];
    state.showResult = false;
    state.busy = false;
    state.flash = null;
    state.scored = false;
    state.dealId++;
    sfx.deal();
    drive();
  }

  // 出牌音效与炸弹特效
  function playSound(cards) {
    const combo = parseCombo(cards);
    if (combo.type === ComboType.ROCKET) {
      sfx.rocket();
      triggerFlash('rocket');
    } else if (combo.type === ComboType.BOMB) {
      sfx.bomb();
      triggerFlash('bomb');
    } else {
      sfx.card();
    }
  }
  let flashTimer = null;
  function triggerFlash(type) {
    state.flash = type;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (state.flash = null), 700);
  }

  // ===== 计算属性 =====
  const game = computed(() => state.game);
  const phase = computed(() => state.game?.phase);
  const mySeat = MY_SEAT;
  const me = computed(() => state.game?.players[MY_SEAT]);
  const myHand = computed(() => state.game?.players[MY_SEAT]?.hand || []);
  const currentSeat = computed(() => state.game?.currentSeat);
  const isMyTurn = computed(() => state.game && state.game.currentSeat === MY_SEAT && !state.busy);

  // 当前轮到我时，桌面需要压过的牌型（null=我领出）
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

  // ===== 选牌 =====
  function toggleCard(card) {
    if (!isMyTurn.value || phase.value !== Phase.PLAYING) return;
    const s = new Set(state.selected);
    if (s.has(card.id)) s.delete(card.id);
    else s.add(card.id);
    state.selected = s;
  }

  const selectedCards = computed(() => myHand.value.filter((c) => state.selected.has(c.id)));

  const selectedCombo = computed(() => (selectedCards.value.length ? parseCombo(selectedCards.value) : null));

  // ===== 人类操作 =====
  function humanBid(value) {
    if (!state.game || state.game.phase !== Phase.BIDDING) return;
    if (state.game.currentSeat !== MY_SEAT) return;
    const r = applyBid(state.game, MY_SEAT, value);
    if (!r.ok) return flash(r.reason);
    sfx.bid();
    state.game = r.state;
    drive();
  }

  function humanDouble(choice) {
    if (!state.game || state.game.phase !== Phase.DOUBLING) return;
    if (state.game.currentSeat !== MY_SEAT) return;
    const r = applyDouble(state.game, MY_SEAT, choice);
    if (!r.ok) return flash(r.reason);
    sfx.bid();
    state.game = r.state;
    drive();
  }

  function humanPlay() {
    if (!isMyTurn.value) return;
    const cards = selectedCards.value;
    if (!cards.length) return flash('请选择要出的牌');
    const lead = iHaveControl.value;
    const r = applyPlay(state.game, MY_SEAT, cards);
    if (!r.ok) return flash(r.reason);
    recordPlay(MY_SEAT, cards, lead);
    playSound(cards);
    state.game = r.state;
    state.selected = new Set();
    drive();
  }

  function humanPass() {
    if (!isMyTurn.value) return;
    const r = applyPass(state.game, MY_SEAT);
    if (!r.ok) return flash(r.reason);
    recordPlay(MY_SEAT, [], false); // 不出
    sfx.pass();
    state.game = r.state;
    state.selected = new Set();
    drive();
  }

  // 提示：自动选出一手可出的牌
  function hint() {
    if (!isMyTurn.value) return;
    const moves = toBeat.value
      ? enumerateBeats(myHand.value, toBeat.value)
      : enumerateLeads(myHand.value);
    if (!moves.length) {
      if (!iHaveControl.value) flash('没有能压过的牌，可以选择不出');
      else flash('没有可出的牌');
      return;
    }
    // 选最小的一手
    moves.sort((a, b) => a.combo.mainValue - b.combo.mainValue || a.cards.length - b.cards.length);
    const pick = moves[0];
    state.selected = new Set(pick.cards.map((c) => c.id));
  }

  // ===== AI 驱动 =====
  let timer = null;
  function drive() {
    clearTimeout(timer);
    const g = state.game;
    if (!g) return;
    if (g.phase === Phase.FINISHED) {
      state.busy = false;
      state.showResult = true;
      // 累计积分（每局只计一次）
      if (!state.scored && g.result) {
        state.scored = true;
        state.totalScore += g.result.deltas[MY_SEAT];
        localStorage.setItem('ddz_single_score', String(state.totalScore));
      }
      const win = (g.result?.deltas[MY_SEAT] ?? 0) >= 0;
      setTimeout(() => (win ? sfx.win() : sfx.lose()), 250);
      return;
    }
    if (g.currentSeat === MY_SEAT) {
      state.busy = false;
      if (g.phase === Phase.PLAYING) sfx.yourTurn();
      return; // 等待人类
    }
    state.busy = true;
    timer = setTimeout(stepAI, AI_DELAY);
  }

  function stepAI() {
    const g = state.game;
    if (!g) return;
    const seat = g.currentSeat;
    if (seat === MY_SEAT) {
      state.busy = false;
      return;
    }
    if (g.phase === Phase.BIDDING) {
      const bid = decideBid(g.players[seat].hand, g.bidding.currentBid);
      const r = applyBid(g, seat, bid);
      if (r.ok) {
        if (bid > 0) sfx.bid();
        state.game = r.state;
      }
    } else if (g.phase === Phase.DOUBLING) {
      const choice = decideDouble(g.players[seat].hand, seat === g.landlordSeat);
      const r = applyDouble(g, seat, choice);
      if (r.ok) {
        sfx.bid();
        state.game = r.state;
      }
    } else if (g.phase === Phase.PLAYING) {
      const ctx = buildAIContext(g, seat);
      const lead = ctx.toBeat === null;
      const dec = decidePlay(ctx);
      let r;
      if (dec.action === 'play') {
        r = applyPlay(g, seat, dec.cards);
        if (r.ok) {
          recordPlay(seat, dec.cards, lead);
          playSound(dec.cards);
        }
      } else {
        r = applyPass(g, seat);
        if (r.ok) {
          recordPlay(seat, [], false);
          sfx.pass();
        }
      }
      // 兜底：AI 给出非法步时退化处理
      if (!r || !r.ok) {
        if (ctx.toBeat === null) {
          const c = [...g.players[seat].hand].sort((a, b) => a.value - b.value)[0];
          r = applyPlay(g, seat, [c]);
          if (r.ok) {
            recordPlay(seat, [c], true);
            playSound([c]);
          }
        } else {
          r = applyPass(g, seat);
          if (r.ok) {
            recordPlay(seat, [], false);
            sfx.pass();
          }
        }
      }
      if (r && r.ok) state.game = r.state;
    }
    drive();
  }

  function recordPlay(seat, cards, isLead) {
    let arr = isLead ? [null, null, null] : state.table.slice();
    arr[seat] = { type: cards.length ? 'play' : 'pass', cards };
    state.table = arr;
  }

  function flash(msg) {
    state.toast = msg;
    setTimeout(() => {
      if (state.toast === msg) state.toast = '';
    }, 1800);
  }

  return {
    state,
    game,
    phase,
    mySeat,
    me,
    myHand,
    currentSeat,
    isMyTurn,
    toBeat,
    iHaveControl,
    selectedCards,
    selectedCombo,
    newGame,
    toggleCard,
    humanBid,
    humanDouble,
    humanPlay,
    humanPass,
    hint,
    Phase,
  };
}
