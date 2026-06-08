// 斗地主牌组定义与基础工具 —— 被前端与服务端共享
// 牌值用于大小比较：3 最小(3) ... 2(15)，小王(16)，大王(17)

export const SUITS = ['S', 'H', 'C', 'D']; // 黑桃 红桃 梅花 方块
export const SUIT_SYMBOL = { S: '♠', H: '♥', C: '♣', D: '♦' };
export const SUIT_COLOR = { S: 'black', C: 'black', H: 'red', D: 'red' };

// rank -> value
export const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
export const RANK_VALUE = RANKS.reduce((m, r, i) => ((m[r] = i + 3), m), {});
export const JOKER_SMALL_VALUE = 16;
export const JOKER_BIG_VALUE = 17;

export const VALUE_LABEL = {
  16: '小王',
  17: '大王',
};

// 生成一副完整 54 张牌
export function createDeck() {
  const deck = [];
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      deck.push(makeCard(suit, rank));
    }
  }
  deck.push({ id: 'joker-small', suit: null, rank: 'x', value: JOKER_SMALL_VALUE, label: '小王', isJoker: true });
  deck.push({ id: 'joker-big', suit: null, rank: 'X', value: JOKER_BIG_VALUE, label: '大王', isJoker: true });
  return deck;
}

export function makeCard(suit, rank) {
  return {
    id: suit + rank,
    suit,
    rank,
    value: RANK_VALUE[rank],
    label: rank,
    isJoker: false,
  };
}

// 洗牌（传入随机函数，便于服务端用可控随机；默认 Math.random）
export function shuffle(deck, rng = Math.random) {
  const a = deck.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 发牌：3 名玩家各 17 张，底牌 3 张
export function deal(rng = Math.random) {
  const deck = shuffle(createDeck(), rng);
  return {
    hands: [sortCards(deck.slice(0, 17)), sortCards(deck.slice(17, 34)), sortCards(deck.slice(34, 51))],
    bottom: sortCards(deck.slice(51, 54)),
  };
}

// 按牌值从大到小排序（手牌展示用），同值按花色稳定
export function sortCards(cards) {
  return cards.slice().sort((a, b) => b.value - a.value || suitOrder(b) - suitOrder(a));
}

function suitOrder(c) {
  if (c.isJoker) return 4;
  return { S: 3, H: 2, C: 1, D: 0 }[c.suit] ?? 0;
}

export function cardLabel(card) {
  if (card.isJoker) return card.label;
  return (SUIT_SYMBOL[card.suit] || '') + card.label;
}

// 统计每个牌值出现次数
export function countByValue(cards) {
  const m = new Map();
  for (const c of cards) m.set(c.value, (m.get(c.value) || 0) + 1);
  return m;
}

// 从手牌中移除指定牌（按 id）
export function removeCards(hand, cards) {
  const ids = new Set(cards.map((c) => c.id));
  return hand.filter((c) => !ids.has(c.id));
}
