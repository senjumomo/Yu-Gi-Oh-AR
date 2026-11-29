// Fusion Summoning & Extra Deck tests.   node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDuel, legalActions, apply, testing, atk } from '../js/duel_engine.js';
import { chooseAction } from '../js/duel_ai.js';
import { CARDS, registerVanilla } from '../js/duel_cards.js';
import * as DL from '../js/decklib.js';

const VANILLA = JSON.parse(fs.readFileSync(new URL('../data/vanilla.json', import.meta.url)));
for (const row of VANILLA) registerVanilla(row);

const keyByName = new Map(Object.values(CARDS).map((c) => [c.name.toLowerCase(), c.id]));
const cardKey = (name) => {
  const k = keyByName.get(name.toLowerCase());
  assert.ok(k, 'card found: ' + name);
  return k;
};

const filler = (n, id = 'silver_fang') => Array(n).fill(id);
function board({ turn = 2, first = 0, deckSize = 20, extra = [] } = {}) {
  const s = createDuel({
    decks: [filler(deckSize), filler(deckSize)],
    extraDecks: [extra, extra],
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

test('every Fusion monster has materials, ygo id, and rarity', () => {
  assert.ok(CARDS.polymerization && CARDS.polymerization.ygo === 24094653);
  const fusions = Object.values(CARDS).filter((c) => c.sub === 'fusion');
  assert.ok(fusions.length >= 26, 'at least 26 fusion monsters (10 LOB + 15 MRD + Blue-Eyes fusions)');
  for (const f of fusions) {
    assert.ok(f.ygo > 0, `${f.name} has ygo id`);
    assert.ok(f.rarity, `${f.name} has rarity`);
    assert.ok(Array.isArray(f.materials) && (f.materials.length === 2 || f.materials.length === 3), `${f.name} has 2 or 3 materials`);
  }
});

test('Polymerization: Fusion Summon using materials from hand', () => {
  const s = board({ extra: ['flame_swordsman'] }), me = s.turnPlayer;
  const poly = testing.place(s, me, 'polymerization', 'hand');
  const mat1 = testing.place(s, me, cardKey('Flame Manipulator'), 'hand');
  const mat2 = testing.place(s, me, cardKey('Masaki the Legendary Swordsman'), 'hand');

  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === poly));
  activate(s, poly);

  // Stage 1: Choose Fusion Monster from Extra Deck
  assert.ok(s.choice && s.choice.stage === 'pickFusion');
  const fusionCard = s.players[me].extra[0];
  choose(s, fusionCard);

  // Stage 2: Choose first material
  assert.ok(s.choice && s.choice.stage === 'pickMat1');
  assert.ok(s.choice.options.includes(mat1) && s.choice.options.includes(mat2));
  choose(s, mat1);

  // Stage 3: Choose second material
  assert.ok(s.choice && s.choice.stage === 'pickMat2');
  assert.ok(s.choice.options.includes(mat2));
  choose(s, mat2);

  // Verify result
  assert.equal(s.cards[fusionCard].loc, 'mz', 'Flame Swordsman is on monster zone');
  assert.equal(s.cards[fusionCard].faceUp, true);
  assert.equal(s.cards[fusionCard].pos, 'atk');
  assert.equal(atk(s.cards[fusionCard]), 1800);
  assert.equal(s.cards[mat1].loc, 'gy', 'Material 1 sent to GY');
  assert.equal(s.cards[mat2].loc, 'gy', 'Material 2 sent to GY');
  assert.equal(s.cards[poly].loc, 'gy', 'Polymerization sent to GY');
});

test('Polymerization: Fusion Summon using materials from field and hand', () => {
  const s = board({ extra: ['gaia_the_dragon_champion'] }), me = s.turnPlayer;
  const poly = testing.place(s, me, 'polymerization', 'hand');
  const gaia = testing.place(s, me, 'gaia_the_fierce_knight', 'mz', { faceUp: true });
  const curse = testing.place(s, me, 'curse_of_dragon', 'hand');

  activate(s, poly);
  const fusionUid = s.players[me].extra[0];
  choose(s, fusionUid);
  choose(s, gaia);
  choose(s, curse);

  assert.equal(s.cards[fusionUid].loc, 'mz');
  assert.equal(atk(s.cards[fusionUid]), 2600);
  assert.equal(s.cards[gaia].loc, 'gy');
  assert.equal(s.cards[curse].loc, 'gy');
});

test('Polymerization: works when monster zones are full if field material vacates a zone', () => {
  const s = board({ extra: ['black_skull_dragon'] }), me = s.turnPlayer;
  const poly = testing.place(s, me, 'polymerization', 'hand');
  // Fill all 5 monster zones; one of them is Summoned Skull
  const skull = testing.place(s, me, 'summoned_skull', 'mz', { faceUp: true });
  testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  assert.equal(s.players[me].mz.filter((u) => u != null).length, 5);

  const redeyes = testing.place(s, me, 'red_eyes_black_dragon', 'hand');

  // Since Summoned Skull is on field, sending it to GY will vacate a zone
  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === poly));
  activate(s, poly);
  const dragon = s.players[me].extra[0];
  choose(s, dragon);
  choose(s, skull);
  choose(s, redeyes);

  assert.equal(s.cards[dragon].loc, 'mz');
  assert.equal(atk(s.cards[dragon]), 3200);
  assert.equal(s.cards[skull].loc, 'gy');
  assert.equal(s.cards[redeyes].loc, 'gy');
});

test('Polymerization: cannot activate when 5 monster zones full and both materials in hand', () => {
  const s = board({ extra: ['black_skull_dragon'] }), me = s.turnPlayer;
  const poly = testing.place(s, me, 'polymerization', 'hand');
  // 5 fillers on field
  for (let i = 0; i < 5; i++) testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  // Materials in hand
  testing.place(s, me, 'summoned_skull', 'hand');
  testing.place(s, me, 'red_eyes_black_dragon', 'hand');

  assert.ok(!has(s, (a) => a.type === 'activate' && a.uid === poly), 'cannot activate: no zone would be freed');
});

test('Polymerization: cannot activate without required materials or extra deck card', () => {
  const s = board({ extra: ['flame_swordsman'] }), me = s.turnPlayer;
  const poly = testing.place(s, me, 'polymerization', 'hand');
  testing.place(s, me, cardKey('Flame Manipulator'), 'hand');
  // Missing Masaki
  assert.ok(!has(s, (a) => a.type === 'activate' && a.uid === poly));
});

test('Hane-Hane / toHand bounces Fusion Monster back to Extra Deck, not hand', () => {
  const s = board({ extra: ['black_skull_dragon'] }), me = s.turnPlayer, op = 1 - me;
  const dragon = testing.place(s, op, 'black_skull_dragon', 'mz', { faceUp: true });
  const hane = testing.place(s, me, 'hane_hane', 'mz', { faceUp: false, pos: 'def', setTurn: 1 });

  // Flip Summon Hane-Hane
  do1(s, act(s, (a) => a.type === 'flipSummon' && a.uid === hane));
  assert.ok(s.choice && s.choice.stage === 'trigger');
  choose(s, dragon);

  assert.equal(s.cards[dragon].loc, 'extra', 'Fusion Monster bounced to Extra Deck');
  assert.equal(s.players[op].extra.includes(dragon), true);
  assert.equal(s.players[op].hand.includes(dragon), false);
});

test('Deck validation: Extra Deck rules', () => {
  const legalDeck = DL.presetDecks()[0].cards;
  // Legal deck with Extra Deck
  assert.ok(DL.validateDeck(legalDeck, ['flame_swordsman', 'black_skull_dragon']).ok);

  // Fusion monster in main deck is illegal
  const withFusionInMain = [...legalDeck.slice(1), 'flame_swordsman'];
  const v1 = DL.validateDeck(withFusionInMain, []);
  assert.ok(!v1.ok && v1.errors.some((e) => e.includes('Extra Deck')));

  // Non-fusion monster in extra deck is illegal
  const v2 = DL.validateDeck(legalDeck, ['celtic_guardian']);
  assert.ok(!v2.ok && v2.errors.some((e) => e.includes('only Fusion Monsters')));

  // More than 15 in Extra Deck is illegal
  const v3 = DL.validateDeck(legalDeck, Array(16).fill('flame_swordsman'));
  assert.ok(!v3.ok && v3.errors.some((e) => e.includes('more than 15')));

  // More than 3 copies across Main + Extra is illegal
  assert.ok(!DL.validateDeck(legalDeck, Array(4).fill('flame_swordsman')).ok);
});

test('YDK import/export with Extra Deck', () => {
  const main = ['celtic_guardian', 'feral_imp', 'dark_magician'];
  const extra = ['flame_swordsman', 'black_skull_dragon'];
  const ydk = DL.exportYdk(main, extra);
  assert.ok(ydk.includes('#extra\n45231177\n11901678'));

  const parsed = DL.parseDeckList(ydk);
  assert.deepEqual(parsed.cards, main);
  assert.deepEqual(parsed.extra, extra);
});

test('AI plays duel with Extra Deck and Polymerization to completion without breaking rules', () => {
  const fm = cardKey('Flame Manipulator');
  const masaki = cardKey('Masaki the Legendary Swordsman');
  const deck = [
    ...filler(3, fm),
    ...filler(3, masaki),
    ...filler(3, 'polymerization'),
    ...filler(3, 'pot_of_greed'),
    ...filler(3, 'raigeki'),
    ...filler(3, 'dark_hole'),
    ...filler(3, 'monster_reborn'),
    ...filler(3, 'mystical_space_typhoon'),
    ...filler(3, 'change_of_heart'),
    ...filler(3, 'mirror_force'),
    ...filler(3, 'trap_hole'),
    ...filler(3, 'battle_ox'),
    ...filler(3, 'celtic_guardian'),
    'silver_fang',
  ];
  assert.equal(deck.length, 40);
  assert.ok(DL.validateDeck(deck).ok);
  const extra = filler(3, 'flame_swordsman');

  for (let seed = 1; seed <= 15; seed++) {
    const s = createDuel({
      decks: [deck, deck],
      extraDecks: [extra, extra],
      seed,
    });
    for (let step = 0; step < 2000 && s.winner == null; step++) {
      const a = chooseAction(s);
      const r = apply(s, a);
      assert.equal(r.error, undefined, `seed ${seed}: ${r.error}`);
    }
    assert.notEqual(s.winner, null, `seed ${seed} finished`);
  }
});

test('Polymerization: 3-material Fusion Summon Blue-Eyes Ultimate Dragon using 3 Blue-Eyes White Dragons', () => {
  const s = board({ extra: ['blue_eyes_ultimate_dragon'] }), me = s.turnPlayer;
  const poly = testing.place(s, me, 'polymerization', 'hand');
  const be1 = testing.place(s, me, 'blue_eyes_white_dragon', 'hand');
  const be2 = testing.place(s, me, 'blue_eyes_white_dragon', 'hand');
  const be3 = testing.place(s, me, 'blue_eyes_white_dragon', 'mz', { faceUp: true });

  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === poly));
  activate(s, poly);

  // Stage 1: Choose Fusion Monster from Extra Deck
  assert.ok(s.choice && s.choice.stage === 'pickFusion');
  const fusionCard = s.players[me].extra[0];
  choose(s, fusionCard);

  // Stage 2: Choose first material
  assert.ok(s.choice && s.choice.stage === 'pickMat1');
  assert.ok(s.choice.options.includes(be1));
  assert.ok(s.choice.options.includes(be2));
  assert.ok(s.choice.options.includes(be3));
  choose(s, be1);

  // Stage 3: Choose second material
  assert.ok(s.choice && s.choice.stage === 'pickMat2');
  assert.ok(!s.choice.options.includes(be1), 'already picked');
  assert.ok(s.choice.options.includes(be2));
  assert.ok(s.choice.options.includes(be3));
  choose(s, be2);

  // Stage 4: Choose third material
  assert.ok(s.choice && s.choice.stage === 'pickMat3');
  assert.ok(!s.choice.options.includes(be1) && !s.choice.options.includes(be2));
  assert.ok(s.choice.options.includes(be3));
  choose(s, be3);

  // Resolution: Blue-Eyes Ultimate Dragon summoned with 4500 ATK
  assert.equal(s.cards[fusionCard].loc, 'mz');
  assert.equal(s.cards[fusionCard].pos, 'atk');
  assert.equal(s.cards[fusionCard].faceUp, true);
  assert.equal(CARDS[s.cards[fusionCard].id].atk, 4500);

  // All 3 materials sent to GY as fusion
  assert.equal(s.cards[be1].loc, 'gy');
  assert.equal(s.cards[be2].loc, 'gy');
  assert.equal(s.cards[be3].loc, 'gy');
});
