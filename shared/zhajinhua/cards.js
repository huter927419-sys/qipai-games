// 炸金花牌组：52 张无大小王，A 最大（A=14 … 2=2）。
// 牌对象沿用通用结构 {id,suit,rank,value,label}，以便复用前端 PlayingCard 渲染。
export const SUITS = ['S', 'H', 'C', 'D']; // 黑桃 红桃 梅花 方块
export const SUIT_SYMBOL = { S: '♠', H: '♥', C: '♣', D: '♦' };
export const SUIT_COLOR = { S: 'black', C: 'black', H: 'red', D: 'red' };

// A 最大：A=14, K=13 … 3=3, 2=2
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const RANK_VALUE = RANKS.reduce((m, r, i) => ((m[r] = i + 2), m), {});

export function makeCard(suit, rank) {
  return { id: suit + rank, suit, rank, value: RANK_VALUE[rank], label: rank, isJoker: false };
}

// 一副 52 张
export function createDeck() {
  const deck = [];
  for (const rank of RANKS) for (const suit of SUITS) deck.push(makeCard(suit, rank));
  return deck;
}

export function shuffle(deck, rng = Math.random) {
  const a = deck.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 发牌：n 名玩家各 3 张，返回 hands[n]
export function deal(n, rng = Math.random) {
  const deck = shuffle(createDeck(), rng);
  const hands = [];
  for (let i = 0; i < n; i++) hands.push(sortCards(deck.slice(i * 3, i * 3 + 3)));
  return hands;
}

// 展示用：从大到小
export function sortCards(cards) {
  return cards.slice().sort((a, b) => b.value - a.value || suitOrder(b) - suitOrder(a));
}
function suitOrder(c) {
  return { S: 3, H: 2, C: 1, D: 0 }[c.suit] ?? 0;
}

export function cardLabel(card) {
  return (SUIT_SYMBOL[card.suit] || '') + card.label;
}
