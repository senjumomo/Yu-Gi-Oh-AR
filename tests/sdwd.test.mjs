// Structure Deck: Blue-Eyes White Destiny (SDWD) tests.   node --test tests/sdwd.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDuel, legalActions, apply, testing, atk, toHand, monsters } from '../js/duel_engine.js';
import { CARDS, registerVanilla } from '../js/duel_cards.js';
import * as DL from '../js/decklib.js';

const VANILLA = JSON.parse(fs.readFileSync(new URL('../data/vanilla.json', import.meta.url)));
for (const row of VANILLA) registerVanilla(row);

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

test('SDWD Batch 1 cards metadata and properties', () => {
  const ids = [
    'blue_eyes_alternative_white_dragon',
    'the_white_stone_of_ancients',
    'dragon_spirit_of_white',
    'blue_eyes_twin_burst_dragon',
    'neo_blue_eyes_ultimate_dragon',
    'blue_eyes_tyrant_dragon',
    'burst_stream_of_destruction',
    'the_melody_of_awakening_dragon',
    'trade_in',
    'the_ultimate_creature_of_destruction',
    'destined_rivals',
  ];
  for (const id of ids) {
    assert.ok(CARDS[id], `${id} exists`);
    assert.ok(CARDS[id].ygo > 0, `${id} has ygo id`);
    assert.ok(CARDS[id].rarity, `${id} has rarity`);
  }
});

test('Blue-Eyes Alternative White Dragon: Special Summon from hand & destruction effect', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const bewd = testing.place(s, me, 'blue_eyes_white_dragon', 'hand');
  const alt = testing.place(s, me, 'blue_eyes_alternative_white_dragon', 'hand');
  const enemy = testing.place(s, opp, 'feral_imp', 'mz', { faceUp: true, pos: 'atk' });

  // Cannot Normal Summon without condition
  assert.equal(has(s, (a) => a.type === 'summon' && a.uid === alt), false);

  // Can Special Summon from hand by revealing BEWD
  assert.ok(has(s, (a) => a.type === 'specialFromHand' && a.uid === alt));
  do1(s, { type: 'specialFromHand', uid: alt });
  assert.equal(s.cards[alt].loc, 'mz');

  // Name is treated as Blue-Eyes White Dragon on field
  assert.equal(CARDS.blue_eyes_alternative_white_dragon.asCard(s.cards[alt], CARDS.blue_eyes_alternative_white_dragon).name, 'Blue-Eyes White Dragon');

  // Once per turn destruction effect
  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === alt && a.target === enemy));
  do1(s, { type: 'activate', uid: alt, target: enemy });

  assert.equal(s.cards[enemy].loc, 'gy');
  assert.equal(s.cards[alt].attacked, true, 'Alternative Dragon cannot attack turn effect is used');
});

test('The White Stone of Ancients: End Phase summon trigger and GY recovery', () => {
  const s = board(), me = s.turnPlayer;
  const stone = testing.place(s, me, 'the_white_stone_of_ancients', 'mz', { faceUp: true });
  const bewdInDeck = testing.place(s, me, 'blue_eyes_white_dragon', 'deck');
  const bewdInGy = testing.place(s, me, 'blue_eyes_white_dragon', 'gy');

  // Send stone to GY via card effect or battle
  testing.toGy(s, stone);
  assert.equal(s.cards[stone].loc, 'gy');
  assert.equal(s.cards[stone].sentTurn, s.turn);

  // End turn: triggers End Phase Special Summon of BEWD from deck
  do1(s, { type: 'endTurn' });
  assert.equal(s.cards[bewdInDeck].loc, 'mz');

  // Next turn for me (turn 4)
  do1(s, { type: 'endTurn' }); // pass opp turn
  assert.equal(s.turnPlayer, me);

  // GY ignition effect: banish stone to add BEWD from GY to hand
  assert.ok(has(s, (a) => a.type === 'activateGy' && a.uid === stone && a.target === bewdInGy));
  do1(s, { type: 'activateGy', uid: stone, target: bewdInGy });

  assert.equal(s.cards[stone].loc, 'banish');
  assert.equal(s.cards[bewdInGy].loc, 'hand');
});

test('Dragon Spirit of White: Normal status, summon banish, and tag-out Quick effect', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const dsw = testing.place(s, me, 'dragon_spirit_of_white', 'hand');
  const oppTrap = testing.place(s, opp, 'fissure', 'sz', { faceUp: false });
  const bewdInHand = testing.place(s, me, 'blue_eyes_white_dragon', 'hand');

  // In hand: treated as a Normal Monster
  assert.equal(CARDS.dragon_spirit_of_white.asCard(s.cards[dsw], CARDS.dragon_spirit_of_white).sub, 'normal');

  // Tribute summon DSW (Level 8 requires 2 tributes)
  const tribute1 = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  const tribute2 = testing.place(s, me, 'celtic_guardian', 'mz', { faceUp: true });
  do1(s, { type: 'summon', uid: dsw, tributes: [tribute1, tribute2] });

  // Summon trigger: banish opponent's Spell/Trap
  assert.ok(s.choice && s.choice.kind === 'target');
  choose(s, oppTrap);
  if (s.prio) do1(s, { type: 'pass' });
  assert.equal(s.cards[oppTrap].loc, 'banish');

  // Quick Effect (effect2): tribute DSW to Special Summon BEWD from hand
  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === dsw && a.effectIdx === 1));
  do1(s, { type: 'activate', uid: dsw, effectIdx: 1 });
  if (s.prio) do1(s, { type: 'pass' });

  assert.equal(s.cards[dsw].loc, 'gy');
  assert.equal(s.cards[bewdInHand].loc, 'mz');
});

test('Blue-Eyes Twin Burst Dragon: Contact Fusion, battle indestructibility, and post-battle banish', () => {
  const s = board({ extra: ['blue_eyes_twin_burst_dragon'] }), me = s.turnPlayer, opp = 1 - me;
  const bewd1 = testing.place(s, me, 'blue_eyes_white_dragon', 'mz', { faceUp: true, pos: 'atk' });
  const bewd2 = testing.place(s, me, 'blue_eyes_white_dragon', 'mz', { faceUp: true, pos: 'atk' });
  const enemy = testing.place(s, opp, 'blue_eyes_chaos_max_dragon', 'mz', { faceUp: true, pos: 'atk' }); // 4000 ATK, battle indestructible
  const twin = s.players[me].extra[0];

  // Contact Fusion using 2 BEWD on field
  assert.ok(has(s, (a) => a.type === 'contactFusion' && a.uid === twin));
  do1(s, { type: 'contactFusion', uid: twin, materials: [bewd1, bewd2] });

  assert.equal(s.cards[bewd1].loc, 'gy');
  assert.equal(s.cards[bewd2].loc, 'gy');
  assert.equal(s.cards[twin].loc, 'mz');

  // Enter Battle Phase
  do1(s, { type: 'toBattle' });

  // Attack 4000 ATK enemy with 3000 ATK Twin Burst
  do1(s, { type: 'attack', uid: twin, target: enemy });

  // Twin Burst is battle indestructible (takes 1000 damage, survives)
  assert.equal(s.cards[twin].loc, 'mz');
  assert.equal(s.players[me].lp, 7000);

  // Enemy was not destroyed by battle, so Twin Burst banishes it at end of Damage Step
  assert.equal(s.cards[enemy].loc, 'banish');
});

test('Blue-Eyes Tyrant Dragon: Fusion summon with Dragon monster & Trap immunity', () => {
  const s = board({ extra: ['blue_eyes_tyrant_dragon'] }), me = s.turnPlayer, opp = 1 - me;
  const poly = testing.place(s, me, 'polymerization', 'hand');
  const bewd = testing.place(s, me, 'blue_eyes_white_dragon', 'hand');
  const dragon = testing.place(s, me, 'the_white_stone_of_legend', 'hand'); // Dragon monster
  const tyrant = s.players[me].extra[0];

  // Fusion summon Tyrant Dragon using BEWD + Dragon material
  do1(s, { type: 'activate', uid: poly });
  choose(s, tyrant);
  choose(s, bewd);
  choose(s, dragon);

  assert.equal(s.cards[tyrant].loc, 'mz');

  // Pass turn to opponent
  do1(s, { type: 'endTurn' });

  // Opponent tries to target with Sakuretsu Armor or Trap
  assert.equal(CARDS.blue_eyes_tyrant_dragon.effect.trapImmune, true);
});

test('Burst Stream of Destruction wipes opponent monsters', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const bewd = testing.place(s, me, 'blue_eyes_white_dragon', 'mz', { faceUp: true });
  const burst = testing.place(s, me, 'burst_stream_of_destruction', 'hand');
  const enemy1 = testing.place(s, opp, 'silver_fang', 'mz', { faceUp: true });
  const enemy2 = testing.place(s, opp, 'celtic_guardian', 'mz', { faceUp: true });

  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === burst));
  do1(s, { type: 'activate', uid: burst });

  assert.equal(s.cards[enemy1].loc, 'gy');
  assert.equal(s.cards[enemy2].loc, 'gy');
  assert.equal(s.cards[bewd].attacked, true, 'BEWD cannot attack this turn');
});

test('The Melody of Awakening Dragon: search 2 high-ATK Dragons', () => {
  const s = board(), me = s.turnPlayer;
  const melody = testing.place(s, me, 'the_melody_of_awakening_dragon', 'hand');
  const discardFodder = testing.place(s, me, 'silver_fang', 'hand');
  const bewdInDeck = testing.place(s, me, 'blue_eyes_white_dragon', 'deck');
  const altInDeck = testing.place(s, me, 'blue_eyes_alternative_white_dragon', 'deck');

  do1(s, { type: 'activate', uid: melody });
  choose(s, discardFodder); // discard cost
  choose(s, bewdInDeck);
  choose(s, altInDeck);

  assert.equal(s.cards[discardFodder].loc, 'gy');
  assert.equal(s.cards[bewdInDeck].loc, 'hand');
  assert.equal(s.cards[altInDeck].loc, 'hand');
});

test('Trade-In: discard Level 8 monster to draw 2 cards', () => {
  const s = board(), me = s.turnPlayer;
  const tradeIn = testing.place(s, me, 'trade_in', 'hand');
  const bewd = testing.place(s, me, 'blue_eyes_white_dragon', 'hand');

  const deckCountBefore = s.players[me].deck.length;
  do1(s, { type: 'activate', uid: tradeIn });
  choose(s, bewd);

  assert.equal(s.cards[bewd].loc, 'gy');
  assert.equal(s.players[me].hand.length, 2);
  assert.equal(s.players[me].deck.length, deckCountBefore - 2);
});

test('The Ultimate Creature of Destruction grants complete immunity and kills attacker', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const bewd = testing.place(s, me, 'blue_eyes_white_dragon', 'mz', { faceUp: true, pos: 'atk' });
  const ucd = testing.place(s, me, 'the_ultimate_creature_of_destruction', 'sz', { faceUp: false, setTurn: 1 });

  // Activate Trap targeting BEWD
  do1(s, { type: 'activate', uid: ucd, target: bewd });

  assert.equal(s.cards[bewd].unaffected, s.turn);
  assert.equal(s.cards[bewd].battleIndestructible, s.turn);
  assert.equal(s.cards[bewd].destroyBattledOpponent, s.turn);

  // Opponent's 4000 ATK monster attacks
  const bigBoss = testing.place(s, opp, 'blue_eyes_ultimate_dragon', 'mz', { faceUp: true, pos: 'atk' });
  do1(s, { type: 'toBattle' });
  do1(s, { type: 'attack', uid: bewd, target: bigBoss });

  // BEWD survives, bigBoss is destroyed by UCD
  assert.equal(s.cards[bewd].loc, 'mz');
  assert.equal(s.cards[bigBoss].loc, 'gy');
});

test('Destined Rivals negates all opponent monster effects', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  testing.place(s, me, 'blue_eyes_white_dragon', 'mz', { faceUp: true });
  const rivals = testing.place(s, me, 'destined_rivals', 'sz', { faceUp: false, setTurn: 1 });
  const oppMonster = testing.place(s, opp, 'blue_eyes_alternative_white_dragon', 'mz', { faceUp: true });

  do1(s, { type: 'activate', uid: rivals });

  assert.equal(s.cards[oppMonster].negatedUntil, s.turn);
});
