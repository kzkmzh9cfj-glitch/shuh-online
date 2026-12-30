'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { dealNextRank, isDealPlusOne, findDealRecipient, findDealDestination, BattleRules, makeDeck } = require('../game-rules');
const c = (s, r) => ({ s, r });

test('deck contains 36 regular cards and one certificate', () => {
  const deck = makeDeck();
  assert.equal(deck.length, 37);
  assert.equal(deck.filter(x => x.type === 'certificate').length, 1);
});

test('deal chain wraps Ace to six and ignores suit', () => {
  assert.equal(dealNextRank(14), 6);
  assert.equal(dealNextRank(5), null);
  assert.equal(isDealPlusOne(c('♠', 6), c('♥', 14)), true);
  assert.equal(isDealPlusOne({ type: 'certificate' }, c('♥', 5)), false);
});

test('deal recipient checks clockwise and own pile has priority', () => {
  const piles = [[c('♣', 8)], [c('♦', 9)], [c('♠', 9)], [c('♥', 9)]];
  assert.equal(findDealRecipient(c('♠', 10), 0, piles), 1);
  assert.equal(findDealDestination(c('♣', 9), 0, piles), 0);
});

test('spades can only be beaten by spades', () => {
  assert.equal(BattleRules.canBeat(c('♦', 14), c('♠', 8), 'top'), false);
  assert.equal(BattleRules.canBeat(c('♠', 9), c('♠', 8), 'top'), true);
  assert.equal(BattleRules.canBeat(c('♠', 7), c('♠', 8), 'bottom'), true);
});

test('diamonds beat clubs and hearts on top, but not spades', () => {
  assert.equal(BattleRules.canBeat(c('♦', 6), c('♣', 14), 'top'), true);
  assert.equal(BattleRules.canBeat(c('♦', 6), c('♥', 14), 'top'), true);
  assert.equal(BattleRules.canBeat(c('♦', 14), c('♠', 6), 'top'), false);
  assert.equal(BattleRules.canBeat(c('♦', 9), c('♦', 8), 'top'), true);
});

test('bottom placement and special cards follow v11 rules', () => {
  assert.equal(BattleRules.canBeat(c('♥', 6), c('♥', 7), 'bottom'), true);
  assert.equal(BattleRules.canBeat(c('♥', 12), c('♠', 14), 'top'), true);
  assert.deepEqual(BattleRules.legalMoves(c('♥', 12), []), []);
  assert.deepEqual(BattleRules.legalMoves(c('♣', 7), []), ['top']);
});
