// Counter Traps (spell speed 3), costs, once-per-turn and monster Ignition effects.   node --test tests/counter.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuel, legalActions, apply, testing } from '../js/duel_engine.js';
import { CARDS } from '../js/duel_cards.js';

const filler = (n, id = 'silver_fang') => Array(n).fill(id);
function board({ turn = 2 } = {}) {
  const s = createDuel({ decks: [filler(20), filler(20)], extraDecks: [[], []], shuffleDecks: false, first: 0 });
  while (s.turn < turn) do1(s, { type: 'endTurn' });
  testing.clearHand(s, 0); testing.clearHand(s, 1);
  return s;
}
function do1(s, a) { const r = apply(s, a); assert.equal(r.error, undefined, r.error); return r; }
const find = (s, pred) => legalActions(s).find(pred);
const setTrap = (s, p, id) => testing.place(s, p, id, 'sz', { faceUp: false, setTurn: 0 });
const loc = (s, u) => s.cards[u].loc;

test('the six new cards exist with real ids', () => {
  for (const id of ['magic_jammer', 'seven_tools_of_the_bandit', 'horn_of_heaven', 'solemn_judgment', 'cannon_soldier', 'catapult_turtle']) {
    assert.ok(CARDS[id]?.ygo > 0 && CARDS[id].rarity, id);
  }
  assert.equal(CARDS.solemn_judgment.effect.speed, 3);
});

test('Magic Jammer: discard 1 card, negate the Spell and destroy it', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const raigeki = testing.place(s, me, 'raigeki', 'hand');
  const victim = testing.place(s, opp, 'summoned_skull', 'mz', { faceUp: true });
  const jam = setTrap(s, opp, 'magic_jammer');
  const spare = testing.place(s, opp, 'silver_fang', 'hand');
  do1(s, { type: 'activate', uid: raigeki });
  assert.equal(s.waiting, opp);
  const a = find(s, (x) => x.type === 'activate' && x.uid === jam && x.target === spare);
  assert.ok(a, 'Magic Jammer can answer, picking the card to discard');
  do1(s, a);
  assert.equal(loc(s, spare), 'gy', 'the cost is paid at once');
  while (s.prio) do1(s, find(s, (x) => x.type === 'pass'));
  assert.equal(loc(s, victim), 'mz', 'Raigeki was negated');
  assert.equal(loc(s, raigeki), 'gy', 'and destroyed');
  assert.equal(loc(s, jam), 'gy');
});

test('Magic Jammer cannot be used with an empty hand', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const raigeki = testing.place(s, me, 'raigeki', 'hand');
  testing.place(s, opp, 'summoned_skull', 'mz', { faceUp: true });
  const jam = setTrap(s, opp, 'magic_jammer');
  do1(s, { type: 'activate', uid: raigeki });
  assert.ok(!find(s, (x) => x.uid === jam), 'no card to discard');
});

test('Seven Tools of the Bandit: pay 1000 LP, negate a Trap', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const atkr = testing.place(s, me, 'summoned_skull', 'mz', { faceUp: true, summonTurn: 0 });
  const mine = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true, summonTurn: 0 });
  const mf = setTrap(s, opp, 'mirror_force');
  const tools = setTrap(s, me, 'seven_tools_of_the_bandit');
  do1(s, { type: 'toBattle' });
  do1(s, find(s, (x) => x.type === 'attack' && x.uid === atkr && x.target === null));
  assert.equal(s.waiting, opp);
  do1(s, find(s, (x) => x.type === 'activate' && x.uid === mf));
  assert.equal(s.waiting, me);
  assert.ok(!find(s, (x) => x.uid === mf), 'sanity');
  const lp0 = s.players[me].lp;
  do1(s, find(s, (x) => x.type === 'activate' && x.uid === tools));
  assert.equal(s.players[me].lp, lp0 - 1000);
  while (s.prio) do1(s, find(s, (x) => x.type === 'pass'));
  assert.equal(loc(s, mf), 'gy');
  assert.equal(loc(s, atkr), 'mz', 'Mirror Force was negated, nothing was destroyed');
  assert.equal(loc(s, mine), 'mz');
});

test('a Counter Trap can only be answered by another Counter Trap', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const raigeki = testing.place(s, me, 'raigeki', 'hand');
  const sj = setTrap(s, opp, 'solemn_judgment');
  const mf = setTrap(s, me, 'mirror_force');
  testing.place(s, opp, 'summoned_skull', 'mz', { faceUp: true });
  do1(s, { type: 'activate', uid: raigeki });
  do1(s, find(s, (x) => x.type === 'activate' && x.uid === sj));
  assert.equal(s.waiting, me);
  assert.ok(!find(s, (x) => x.uid === mf), 'speed 2 cannot answer speed 3');
});

test('Horn of Heaven: tribute a monster to negate a Summon and destroy the monster', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const skull = testing.place(s, me, 'silver_fang', 'hand');
  const horn = setTrap(s, opp, 'horn_of_heaven');
  const fodder = testing.place(s, opp, 'mammoth_graveyard', 'mz', { faceUp: true });
  do1(s, find(s, (x) => x.type === 'summon' && x.uid === skull));
  assert.equal(s.waiting, opp);
  do1(s, find(s, (x) => x.type === 'activate' && x.uid === horn && x.target === fodder));
  assert.equal(loc(s, fodder), 'gy', 'the Tribute is the cost');
  while (s.prio) do1(s, find(s, (x) => x.type === 'pass'));
  assert.equal(loc(s, skull), 'gy', 'the Summon is negated and the monster destroyed');
});

test('Solemn Judgment: pays half the Life Points, and answers a Summon or a Spell', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const mon = testing.place(s, me, 'silver_fang', 'hand');
  const sj = setTrap(s, opp, 'solemn_judgment');
  do1(s, find(s, (x) => x.type === 'summon' && x.uid === mon));
  const a = find(s, (x) => x.type === 'activate' && x.uid === sj);
  assert.ok(a, 'answers a Summon');
  assert.ok(!a.effectIdx);
  do1(s, a);
  assert.equal(s.players[opp].lp, 4000, 'half of 8000');
  while (s.prio) do1(s, find(s, (x) => x.type === 'pass'));
  assert.equal(loc(s, mon), 'gy');

  const s2 = board(), me2 = s2.turnPlayer, opp2 = 1 - me2;
  const pot = testing.place(s2, me2, 'pot_of_greed', 'hand');
  const sj2 = setTrap(s2, opp2, 'solemn_judgment');
  s2.players[opp2].lp = 1000;
  do1(s2, { type: 'activate', uid: pot });
  const b = find(s2, (x) => x.type === 'activate' && x.uid === sj2);
  assert.equal(b.effectIdx, 1, 'answers a Spell with its second effect');
  do1(s2, b);
  assert.equal(s2.players[opp2].lp, 500);
  while (s2.prio) do1(s2, find(s2, (x) => x.type === 'pass'));
  assert.equal(loc(s2, pot), 'gy');
  assert.equal(s2.players[me2].hand.length, 0, 'Pot of Greed drew nothing');
});

test('Cannon Soldier: Tribute 1 monster (even itself), 500 damage, as often as you like', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const cs = testing.place(s, me, 'cannon_soldier', 'mz', { faceUp: true, summonTurn: 0 });
  const f1 = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true, summonTurn: 0 });
  do1(s, find(s, (x) => x.type === 'activate' && x.uid === cs && x.target === f1));
  while (s.prio) do1(s, find(s, (x) => x.type === 'pass'));
  assert.equal(s.players[opp].lp, 7500);
  assert.equal(loc(s, f1), 'gy');
  do1(s, find(s, (x) => x.type === 'activate' && x.uid === cs && x.target === cs));
  while (s.prio) do1(s, find(s, (x) => x.type === 'pass'));
  assert.equal(s.players[opp].lp, 7000);
  assert.equal(loc(s, cs), 'gy');
});

test('Catapult Turtle: once per turn, damage = half the Tributed monster\'s ATK', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const ct = testing.place(s, me, 'catapult_turtle', 'mz', { faceUp: true, summonTurn: 0 });
  const big = testing.place(s, me, 'summoned_skull', 'mz', { faceUp: true, summonTurn: 0 });
  const small = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true, summonTurn: 0 });
  do1(s, find(s, (x) => x.type === 'activate' && x.uid === ct && x.target === big));
  while (s.prio) do1(s, find(s, (x) => x.type === 'pass'));
  assert.equal(s.players[opp].lp, 8000 - 1250);
  assert.ok(!find(s, (x) => x.type === 'activate' && x.uid === ct), 'not twice in one turn');
  do1(s, { type: 'endTurn' });
  assert.equal(s.turnPlayer, opp);
  do1(s, { type: 'endTurn' });
  assert.ok(find(s, (x) => x.type === 'activate' && x.uid === ct && x.target === small), 'available again on the next turn');
});

import { chooseAction } from '../js/duel_ai.js';

test('the AI answers a Spell with Magic Jammer, discarding its cheapest card', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const pot = testing.place(s, me, 'pot_of_greed', 'hand');
  const jam = setTrap(s, opp, 'magic_jammer');
  const keep = testing.place(s, opp, 'raigeki', 'hand');
  const junk = testing.place(s, opp, 'silver_fang', 'hand');
  do1(s, { type: 'activate', uid: pot });
  const a = chooseAction(s);
  assert.equal(a.uid, jam);
  assert.equal(a.target, junk, 'the weak card goes, Raigeki stays');
  assert.ok(keep);
});

test('AI vs AI duels with Counter Traps and Ignition monsters in the decks finish without errors', () => {
  const mk = () => [...filler(14, 'summoned_skull'), ...filler(3, 'magic_jammer'), ...filler(3, 'solemn_judgment'), ...filler(3, 'horn_of_heaven'), ...filler(3, 'seven_tools_of_the_bandit'),
    ...filler(3, 'cannon_soldier'), ...filler(3, 'catapult_turtle'), ...filler(3, 'mirror_force'), ...filler(3, 'raigeki'), ...filler(3, 'pot_of_greed'), ...filler(2, 'trap_hole')];
  for (let seed = 1; seed <= 12; seed++) {
    const s = createDuel({ decks: [mk(), mk()], extraDecks: [[], []], seed, first: seed % 2 });
    let n = 0;
    while (s.winner == null && n++ < 6000) { const r = apply(s, chooseAction(s)); assert.equal(r.error, undefined, 'seed ' + seed + ': ' + r.error); }
    assert.ok(s.winner != null, 'seed ' + seed + ' finished (' + n + ' steps, turn ' + s.turn + ')');
  }
});

test('AI vs AI duels with every new card in the decks finish without errors', () => {
  const pool = ['jinzo_7', 'leghul', 'mystic_lamp', 'ooguchi', 'queens_double', 'rainbow_flower', 'bladefly', 'hoshiningen', 'little_chimera', 'milus_radiant', 'star_boy', 'witchs_apprentice', 'lava_battleguard', 'swamp_battleguard', 'muka_muka', 'shadow_ghoul',
    'masked_sorcerer', 'the_bistro_butcher', 'white_magical_hat', 'magician_of_faith', 'mask_of_darkness', 'robbin_goblin', 'cannon_soldier', 'catapult_turtle', 'magic_jammer', 'solemn_judgment', 'horn_of_heaven', 'seven_tools_of_the_bandit', 'summoned_skull', 'pot_of_greed', 'raigeki', 'mirror_force', 'monster_reborn'];
  const mk = (off) => Array.from({ length: 40 }, (_, i) => pool[(i * 7 + off) % pool.length]);
  for (let seed = 1; seed <= 25; seed++) {
    const s = createDuel({ decks: [mk(seed), mk(seed * 3)], extraDecks: [[], []], seed, first: seed % 2 });
    let n = 0;
    while (s.winner == null && n++ < 8000) { const r = apply(s, chooseAction(s)); assert.equal(r.error, undefined, 'seed ' + seed + ': ' + r.error); }
    assert.ok(s.winner != null, 'seed ' + seed + ' finished (' + n + ' steps, turn ' + s.turn + ')');
  }
});
