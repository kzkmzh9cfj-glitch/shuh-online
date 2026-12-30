'use strict';

// Server-side, DOM-free copy of the exact v11 card legality rules.
// Keep deal rules and battle rules separate: neither module calls the other.

const SUITS = Object.freeze(['♠', '♣', '♦', '♥']);
const RANKS = Object.freeze([6, 7, 8, 9, 10, 11, 12, 13, 14]);

function dealNextRank(rank) {
  const n = Number(rank);
  if (!Number.isInteger(n) || n < 6 || n > 14) return null;
  return n === 14 ? 6 : n + 1;
}

function isDealPlusOne(card, top) {
  if (!card || !top || card.type === 'certificate' || top.type === 'certificate') return false;
  const expected = dealNextRank(top.r);
  return expected !== null && Number(card.r) === expected;
}

function findDealRecipient(card, from, piles) {
  if (!card || card.type === 'certificate' || !Number.isInteger(from) || from < 0 || from > 3) return -1;
  if (!Array.isArray(piles) || piles.length !== 4) throw new TypeError('piles must contain four player piles');
  for (let step = 1; step <= 3; step++) {
    const i = (from + step) % 4;
    const pile = piles[i];
    const top = pile?.length ? pile[pile.length - 1] : null;
    if (isDealPlusOne(card, top)) return i;
  }
  return -1;
}

function findDealDestination(card, from, piles) {
  if (!card || card.type === 'certificate') return -1;
  if (!Array.isArray(piles) || piles.length !== 4 || !Number.isInteger(from) || from < 0 || from > 3) {
    throw new TypeError('from and piles must describe four players');
  }
  const own = piles[from];
  const ownTop = own?.length ? own[own.length - 1] : null;
  if (isDealPlusOne(card, ownTop)) return from;
  return findDealRecipient(card, from, piles);
}

const BattleRules = Object.freeze({
  canBeat(card, edge, side) {
    if (!card) return false;
    if (!edge) return true;
    if (!['top', 'bottom'].includes(side)) return false;
    if (card.type === 'certificate' || edge.type === 'certificate') return false;
    if (card.s === '♥' && card.r === 12) return true;

    if (edge.s === '♠') {
      if (card.s !== '♠') return false;
      return side === 'bottom' ? card.r === edge.r - 1 : card.r > edge.r;
    }
    if (card.s === '♠') {
      if (edge.s !== '♠') return false;
      return side === 'bottom' ? card.r === edge.r - 1 : card.r > edge.r;
    }

    if (card.s === '♦') {
      if (side === 'bottom') return edge.s === '♦' && edge.r > 6 && card.r === edge.r - 1;
      if (edge.s === '♦') return card.r > edge.r;
      return edge.s === '♣' || edge.s === '♥';
    }

    if (card.s === '♥' && card.r === 6 && side === 'bottom' && edge.s === '♥' && edge.r === 7) return true;
    if (card.s !== edge.s) return false;
    return side === 'bottom' ? edge.r > 6 && card.r === edge.r - 1 : card.r > edge.r;
  },

  legalMoves(card, tableCards = []) {
    if (!Array.isArray(tableCards)) throw new TypeError('tableCards must be an array');
    if (!tableCards.length) return (card?.r !== 12 || card?.s !== '♥') ? ['top'] : [];
    const bottom = tableCards[0];
    const top = tableCards[tableCards.length - 1];
    const moves = [];
    if (this.canBeat(card, bottom, 'bottom')) moves.push('bottom');
    if (this.canBeat(card, top, 'top')) moves.push('top');
    return moves;
  }
});

function makeDeck() {
  const cards = [];
  for (const s of SUITS) for (const r of RANKS) cards.push({ s, r, id: s + r });
  cards.push({ type: 'certificate', id: 'certificate' });
  return cards;
}

module.exports = { SUITS, RANKS, dealNextRank, isDealPlusOne, findDealRecipient, findDealDestination, BattleRules, makeDeck };
