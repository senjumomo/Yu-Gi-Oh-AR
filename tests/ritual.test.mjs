// Ritual Summoning & Chaos Form tests.   node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDuel, legalActions, apply, testing, atk } from '../js/duel_engine.js';
import { CARDS, registerVanilla } from '../js/duel_cards.js';
import * as DL from '../js/decklib.js';

const VANILLA = JSON.parse(fs.readFileSync(new URL('../data/vanilla.json', import.meta.url)));
for (const row of VANILLA) registerVanilla(row);

const filler = (n, id = 'silver_fang') => Array(n).fill(id);
function board({ turn = 2, first = 0, deckSize = 20 } = {}) {
  const s = createDuel({
    decks: [filler(deckSize), filler(deckSize)],
    shuffleDecks: false,
    first,
  });
  while (s.turn < turn) do1(s, { type: 'endTurn' });
  testing.clearHand(s, 0); testing.clearHand(s, 1);
  return s;
}
function do1(s, a) { const r = apply(s, a); assert.equal(r.error, undefined, r.error); return r; }
const has = (s, pred) => legalActions(s).some(pred);
const act = (s, pred) => { const a = legalActions(s).find(pred); assert.ok(a, 'expected action not legal: ' + pred); return a; };
const choose = (s, uid) => do1(s, { type: 'choose', uid });
const activate = (s, uid, target) => do1(s, act(s, (a) => a.type === 'activate' && a.uid === uid && (target === undefined || a.target === target)));

test('Ritual cards metadata and properties', () => {
  assert.ok(CARDS.chaos_form, 'Chaos Form exists');
  assert.equal(CARDS.chaos_form.ygo, 21082832);
  assert.equal(CARDS.chaos_form.kind, 'spell');
  assert.equal(CARDS.chaos_form.sub, 'normal');

  assert.ok(CARDS.blue_eyes_chaos_max_dragon, 'Blue-Eyes Chaos MAX Dragon exists');
  assert.equal(CARDS.blue_eyes_chaos_max_dragon.ygo, 55410871);
  assert.equal(CARDS.blue_eyes_chaos_max_dragon.kind, 'monster');
  assert.equal(CARDS.blue_eyes_chaos_max_dragon.sub, 'ritual');
  assert.equal(CARDS.blue_eyes_chaos_max_dragon.level, 8);
  assert.equal(CARDS.blue_eyes_chaos_max_dragon.atk, 4000);
  assert.equal(CARDS.blue_eyes_chaos_max_dragon.def, 0);

  assert.ok(CARDS.blue_eyes_chaos_dragon, 'Blue-Eyes Chaos Dragon exists');
  assert.equal(CARDS.blue_eyes_chaos_dragon.ygo, 20654247);
  assert.equal(CARDS.blue_eyes_chaos_dragon.kind, 'monster');
  assert.equal(CARDS.blue_eyes_chaos_dragon.sub, 'ritual');
  assert.equal(CARDS.blue_eyes_chaos_dragon.level, 8);
  assert.equal(CARDS.blue_eyes_chaos_dragon.atk, 3000);
  assert.equal(CARDS.blue_eyes_chaos_dragon.def, 0);
});

test('Ritual monsters cannot be Normal Summoned or Set', () => {
  const s = board(), me = s.turnPlayer;
  const max = testing.place(s, me, 'blue_eyes_chaos_max_dragon', 'hand');
  const chaos = testing.place(s, me, 'blue_eyes_chaos_dragon', 'hand');

  assert.equal(has(s, (a) => a.type === 'summon' && (a.uid === max || a.uid === chaos)), false);
  assert.equal(has(s, (a) => a.type === 'set' && (a.uid === max || a.uid === chaos)), false);
});

test('Chaos Form: Ritual Summon using tributes from hand and field', () => {
  const s = board(), me = s.turnPlayer;
  const chaosForm = testing.place(s, me, 'chaos_form', 'hand');
  const ritualMon = testing.place(s, me, 'blue_eyes_chaos_max_dragon', 'hand');
  const tribHand = testing.place(s, me, 'battle_ox', 'hand'); // Level 4
  const tribField = testing.place(s, me, 'celtic_guardian', 'mz', { faceUp: true }); // Level 4

  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === chaosForm));
  activate(s, chaosForm);

  // Stage 1: Choose Ritual Monster
  assert.ok(s.choice && s.choice.stage === 'pickRitual');
  assert.ok(s.choice.options.includes(ritualMon));
  choose(s, ritualMon);

  // Stage 2: Pick first tribute
  assert.ok(s.choice && s.choice.stage === 'pickTribute');
  assert.ok(s.choice.options.includes(tribHand));
  assert.ok(s.choice.options.includes(tribField));
  choose(s, tribHand);

  // Stage 3: Pick second tribute
  assert.ok(s.choice && s.choice.stage === 'pickTribute');
  assert.ok(s.choice.options.includes(tribField));
  choose(s, tribField);

  // Ritual Summon completes!
  assert.equal(s.cards[ritualMon].loc, 'mz');
  assert.equal(s.cards[ritualMon].faceUp, true);
  assert.equal(s.cards[ritualMon].pos, 'atk');
  assert.equal(atk(s.cards[ritualMon]), 4000);
  assert.equal(s.cards[tribHand].loc, 'gy');
  assert.equal(s.cards[tribField].loc, 'gy');
  assert.equal(s.cards[chaosForm].loc, 'gy');
});

test('Chaos Form: Ritual Summon banishing Blue-Eyes White Dragon from GY', () => {
  const s = board(), me = s.turnPlayer;
  const chaosForm = testing.place(s, me, 'chaos_form', 'hand');
  const ritualMon = testing.place(s, me, 'blue_eyes_chaos_dragon', 'hand');
  const bewdGy = testing.place(s, me, 'blue_eyes_white_dragon', 'gy'); // Level 8

  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === chaosForm));
  activate(s, chaosForm);

  // Stage 1: Choose Ritual Monster
  assert.ok(s.choice && s.choice.stage === 'pickRitual');
  choose(s, ritualMon);

  // Stage 2: Pick Blue-Eyes from GY
  assert.ok(s.choice && s.choice.stage === 'pickTribute');
  assert.ok(s.choice.options.includes(bewdGy));
  choose(s, bewdGy);

  // Ritual Summon completes!
  assert.equal(s.cards[ritualMon].loc, 'mz');
  assert.equal(s.cards[ritualMon].faceUp, true);
  assert.equal(atk(s.cards[ritualMon]), 3000);
  assert.equal(s.cards[bewdGy].loc, 'banish', 'Blue-Eyes White Dragon was banished from GY');
  assert.equal(s.cards[chaosForm].loc, 'gy');
});

test('Chaos Form cannot activate if monster zones are full and tributes do not vacate a zone', () => {
  const s = board(), me = s.turnPlayer;
  const chaosForm = testing.place(s, me, 'chaos_form', 'hand');
  const ritualMon = testing.place(s, me, 'blue_eyes_chaos_max_dragon', 'hand');
  const bewdGy = testing.place(s, me, 'blue_eyes_white_dragon', 'gy');
  // Fill all 5 monster zones with random monsters
  for (let i = 0; i < 5; i++) testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });

  // Bewd is in GY, so tributing it from GY cannot vacate any MZ! Thus cannot activate.
  assert.equal(has(s, (a) => a.type === 'activate' && a.uid === chaosForm), false);
});

test('Blue-Eyes Chaos MAX Dragon has target immunity from opponent card effects', () => {
  const s = board({ turn: 3 }), me = s.turnPlayer; // turn 3: player 1's turn
  const opp = 1 - me;
  const chaosMax = testing.place(s, opp, 'blue_eyes_chaos_max_dragon', 'mz', { faceUp: true });
  const otherMon = testing.place(s, opp, 'silver_fang', 'mz', { faceUp: true });
  const coh = testing.place(s, me, 'change_of_heart', 'hand');

  // Change of Heart targets 1 opponent monster. Chaos MAX should NOT be in targets!
  const cohActions = legalActions(s).filter((a) => a.type === 'activate' && a.uid === coh);
  assert.ok(cohActions.length > 0, 'Change of Heart can activate targeting other monster');
  assert.ok(cohActions.every((a) => a.target !== chaosMax), 'Chaos MAX cannot be targeted');
  assert.ok(cohActions.some((a) => a.target === otherMon), 'Other monster can be targeted');
});

test('Blue-Eyes Chaos MAX Dragon and Chaos Dragon are indestructible by card effects', () => {
  const s = board({ turn: 2 }), me = s.turnPlayer;
  const opp = 1 - me;
  const chaosMax = testing.place(s, opp, 'blue_eyes_chaos_max_dragon', 'mz', { faceUp: true });
  const chaos = testing.place(s, opp, 'blue_eyes_chaos_dragon', 'mz', { faceUp: true });
  const vanilla = testing.place(s, opp, 'silver_fang', 'mz', { faceUp: true });
  const raigeki = testing.place(s, me, 'raigeki', 'hand');

  activate(s, raigeki);

  assert.equal(s.cards[vanilla].loc, 'gy', 'Silver Fang was destroyed by Raigeki');
  assert.equal(s.cards[chaosMax].loc, 'mz', 'Chaos MAX survived Raigeki due to indestructible');
  assert.equal(s.cards[chaos].loc, 'mz', 'Chaos Dragon survived Raigeki due to indestructible');
});

test('Blue-Eyes Chaos MAX Dragon inflicts double piercing battle damage', () => {
  const s = board({ turn: 3, first: 1 }), me = s.turnPlayer; // Player 0's turn, battle phase legal
  const opp = 1 - me;
  const chaosMax = testing.place(s, me, 'blue_eyes_chaos_max_dragon', 'mz', { faceUp: true, pos: 'atk' });
  const defender = testing.place(s, opp, 'giant_soldier_of_stone', 'mz', { faceUp: true, pos: 'def' }); // 2000 DEF

  do1(s, { type: 'toBattle' });
  assert.equal(s.players[opp].lp, 8000);

  do1(s, { type: 'attack', uid: chaosMax, target: defender });

  // 4000 ATK vs 2000 DEF -> diff = 2000. Double piercing = 4000 damage!
  assert.equal(s.players[opp].lp, 4000, 'Opponent took 4000 double piercing damage');
  assert.equal(s.cards[defender].loc, 'gy', 'Defender destroyed by battle');
});

test('sd:blue_eyes_destiny structure deck validates and includes ritual cards', () => {
  const deck = DL.presetDecks().find((d) => d.id === 'sd:blue_eyes_destiny');
  assert.ok(deck, 'Structure Deck exists');
  assert.equal(deck.cards.length, 40, 'Main deck is 40 cards');
  assert.ok(deck.extra.length >= 4, 'Extra deck has at least 4 cards');

  const names = deck.cards.map((k) => CARDS[k].name);
  assert.ok(names.includes('Blue-Eyes Chaos MAX Dragon'));
  assert.ok(names.includes('Blue-Eyes Chaos Dragon'));
  assert.ok(names.includes('Chaos Form'));
  assert.ok(names.includes('Blue-Eyes White Dragon'));

  const v = DL.validateDeck(deck.cards, deck.extra);
  assert.equal(v.ok, true, 'Deck validation passes: ' + JSON.stringify(v.errors));
});
