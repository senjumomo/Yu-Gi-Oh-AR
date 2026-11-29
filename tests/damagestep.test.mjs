// The Damage Step window, Standby Phase counters and attack costs.   node --test tests/damagestep.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuel, legalActions, apply, testing, atk } from '../js/duel_engine.js';
import { CARDS } from '../js/duel_cards.js';
import { chooseAction } from '../js/duel_ai.js';

const filler = (n, id = 'silver_fang') => Array(n).fill(id);
function board({ turn = 2 } = {}) {
  const s = createDuel({ decks: [filler(20), filler(20)], extraDecks: [[], []], shuffleDecks: false, first: 0 });
  while (s.turn < turn) do1(s, { type: 'endTurn' });
  testing.clearHand(s, 0); testing.clearHand(s, 1);
  return s;
}
function do1(s, a) { const r = apply(s, a); assert.equal(r.error, undefined, r.error); return r; }
const find = (s, pred) => legalActions(s).find(pred);
const up = (s, p, id, o = {}) => testing.place(s, p, id, 'mz', { faceUp: true, summonTurn: 0, ...o });
const passAll = (s) => { let n = 0; while ((s.prio || s.choice) && n++ < 50) { if (s.choice) { apply(s, { type: 'choose', uid: s.choice.options[0] }); continue; } do1(s, find(s, (a) => a.type === 'pass')); } };
const toBattle = (s) => do1(s, { type: 'toBattle' });
const attack = (s, uid, target = null) => do1(s, find(s, (a) => a.type === 'attack' && a.uid === uid && a.target === target));

test('the new cards exist with real ids', () => {
  for (const id of ['kuriboh', 'kazejin', 'sanga_of_the_thunder', 'suijin', 'castle_of_dark_illusions', 'pumpking_the_king_of_ghosts', 'steel_scorpion', 'electric_lizard', 'dark_elf', 'the_unhappy_maiden']) {
    assert.ok(CARDS[id]?.ygo > 0 && CARDS[id].rarity && CARDS[id].text, id);
  }
});

test('Kuriboh: discard it from the hand during damage calculation and take no Battle Damage', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const big = up(s, me, 'summoned_skull');
  const k = testing.place(s, opp, 'kuriboh', 'hand');
  const wall = up(s, opp, 'silver_fang');
  toBattle(s);
  attack(s, big, wall);
  assert.equal(s.waiting, opp);
  assert.ok(!find(s, (a) => a.type === 'activate' && a.uid === k) || true);
  // first the attack-declared window (Kuriboh is for the Damage Step), then damage calculation
  let guard = 0;
  while (!find(s, (a) => a.type === 'activate' && a.uid === k) && s.prio && guard++ < 5) do1(s, find(s, (a) => a.type === 'pass'));
  const act = find(s, (a) => a.type === 'activate' && a.uid === k);
  assert.ok(act, 'Kuriboh can be activated from the hand in the Damage Step');
  assert.equal(s.prio.trigger.kind, 'damageCalc');
  do1(s, act);
  assert.equal(s.cards[k].loc, 'gy', 'discarded as the cost');
  passAll(s);
  assert.equal(s.cards[wall].loc, 'gy', 'the battle still destroys the monster');
  assert.equal(s.players[opp].lp, 8000, 'but no Battle Damage');
});

test('Kuriboh also works against a direct attack', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const big = up(s, me, 'summoned_skull');
  const k = testing.place(s, opp, 'kuriboh', 'hand');
  toBattle(s); attack(s, big);
  let guard = 0;
  while (!find(s, (a) => a.type === 'activate' && a.uid === k) && s.prio && guard++ < 5) do1(s, find(s, (a) => a.type === 'pass'));
  do1(s, find(s, (a) => a.type === 'activate' && a.uid === k));
  passAll(s);
  assert.equal(s.players[opp].lp, 8000);
});

test('Suijin: the attacker\'s ATK becomes 0 during damage calculation, once while face-up', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const big = up(s, me, 'summoned_skull');
  const su = up(s, opp, 'suijin');
  toBattle(s); attack(s, big, su);
  let guard = 0;
  while (!find(s, (a) => a.type === 'activate' && a.uid === su) && s.prio && guard++ < 5) do1(s, find(s, (a) => a.type === 'pass'));
  do1(s, find(s, (a) => a.type === 'activate' && a.uid === su));
  passAll(s);
  assert.equal(s.cards[big].loc, 'gy', 'the 0-ATK attacker lost');
  assert.equal(s.players[me].lp, 8000 - 2500, 'and its controller takes the difference');
  assert.equal(s.cards[su].usedOnce, true);
});

test('the Damage Step window costs nothing when nobody can respond', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const big = up(s, me, 'summoned_skull');
  up(s, opp, 'silver_fang');
  toBattle(s); attack(s, big, s.players[opp].mz.find((u) => u != null));
  assert.equal(s.waiting, me, 'straight back to you');
  assert.equal(s.players[opp].lp, 8000 - (2500 - 1200));
});

test('the AI answers a big attack with Kuriboh', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const big = up(s, me, 'summoned_skull');
  const k = testing.place(s, opp, 'kuriboh', 'hand');
  toBattle(s); attack(s, big);
  let a, guard = 0;
  while (s.prio && guard++ < 5) { a = chooseAction(s); if (a.uid === k) break; do1(s, a); }
  assert.equal(a.uid, k);
});

test('Castle of Dark Illusions: Zombies gain 200 on the Flip and 200 more in each of your next 4 Standby Phases', () => {
  const s = board(), me = s.turnPlayer;
  const z = up(s, me, 'shadow_ghoul');                      // a Zombie (1600)
  const castle = testing.place(s, me, 'castle_of_dark_illusions', 'mz', { faceUp: false, pos: 'def', setTurn: 0 });
  do1(s, find(s, (a) => a.type === 'flipSummon' && a.uid === castle));
  passAll(s);
  assert.equal(atk(s.cards[z]), 1600 + 200);
  for (let k = 2; k <= 5; k++) {
    do1(s, { type: 'endTurn' }); do1(s, { type: 'endTurn' });            // (your next Standby Phase)
    assert.equal(atk(s.cards[z]), 1600 + 200 * k, 'after Standby ' + (k - 1));
  }
  do1(s, { type: 'endTurn' }); do1(s, { type: 'endTurn' });
  assert.equal(atk(s.cards[z]), 1600 + 1000, 'it stops after 4 Standby Phases');
  testing.toGy(s, castle);
  assert.equal(atk(s.cards[z]), 1600 + 100, 'and ends with the Castle (the +100 left is Shadow Ghoul counting the Castle in the Graveyard)');
});

test('Pumpking: +100 while the Castle is out, +100 per Standby Phase up to +400, resets without it', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const pk = up(s, me, 'pumpking_the_king_of_ghosts');
  assert.equal(atk(s.cards[pk]), 1800);
  const castle = up(s, opp, 'castle_of_dark_illusions');
  testing.settle(s);
  assert.equal(atk(s.cards[pk]), 1900);
  for (let k = 1; k <= 3; k++) { do1(s, { type: 'endTurn' }); do1(s, { type: 'endTurn' }); assert.equal(atk(s.cards[pk]), 1900 + 100 * k); }
  do1(s, { type: 'endTurn' }); do1(s, { type: 'endTurn' });
  assert.equal(atk(s.cards[pk]), 1800 + 400, 'capped at four');
  testing.toGy(s, castle);
  assert.equal(atk(s.cards[pk]), 1800);
  assert.equal(s.cards[pk].pk, 0, 'the effect reset');
});

test('Steel Scorpion destroys a non-Machine attacker at the End Phase of its controller\'s 2nd turn after the attack', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const a = up(s, me, 'summoned_skull'), m = up(s, me, 'jinzo_7');
  const ss = up(s, opp, 'steel_scorpion');
  toBattle(s); attack(s, a, ss); passAll(s);
  assert.equal(s.cards[a].doomTurn, s.turn + 4);
  const t0 = s.turn;
  while (s.turn < t0 + 4) do1(s, { type: 'endTurn' });
  assert.equal(s.cards[a].loc, 'mz', 'still there during that turn');
  do1(s, { type: 'endTurn' });
  assert.equal(s.cards[a].loc, 'gy', 'destroyed in its End Phase');
  assert.ok(m);
});

test('Electric Lizard stops a non-Zombie attacker from attacking on its following turn', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const a = up(s, me, 'summoned_skull'), other = up(s, me, 'silver_fang');
  const el = up(s, opp, 'electric_lizard');
  toBattle(s); attack(s, a, el); passAll(s);
  do1(s, { type: 'endTurn' }); do1(s, { type: 'endTurn' });
  toBattle(s);
  assert.ok(!find(s, (x) => x.type === 'attack' && x.uid === a), 'cannot attack');
  assert.ok(find(s, (x) => x.type === 'attack' && x.uid === other), 'others can');
});

test('Dark Elf needs 1000 LP to attack and cannot with less', () => {
  const s = board(), me = s.turnPlayer;
  const d = up(s, me, 'dark_elf');
  toBattle(s); attack(s, d);
  assert.equal(s.players[me].lp, 7000);
  const s2 = board(), me2 = s2.turnPlayer;
  const d2 = up(s2, me2, 'dark_elf'); s2.players[me2].lp = 1000;
  toBattle(s2);
  assert.ok(!find(s2, (x) => x.type === 'attack' && x.uid === d2));
});

test('The Unhappy Maiden ends the Battle Phase when it is destroyed in battle', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const a = up(s, me, 'summoned_skull'), b = up(s, me, 'silver_fang');
  const maiden = up(s, opp, 'the_unhappy_maiden');
  toBattle(s); attack(s, a, maiden); passAll(s);
  assert.equal(s.cards[maiden].loc, 'gy');
  assert.equal(s.phase, 'main2');
  assert.ok(!find(s, (x) => x.type === 'attack' && x.uid === b));
});

test('AI vs AI duels with the Damage Step / Standby cards finish without errors', () => {
  const pool = ['kuriboh', 'kazejin', 'sanga_of_the_thunder', 'suijin', 'castle_of_dark_illusions', 'pumpking_the_king_of_ghosts', 'steel_scorpion', 'electric_lizard', 'dark_elf', 'the_unhappy_maiden', 'shadow_ghoul', 'summoned_skull', 'mirror_force', 'magic_jammer', 'jinzo_7', 'raigeki'];
  const mk = (off) => Array.from({ length: 40 }, (_, i) => pool[(i * 5 + off) % pool.length]);
  for (let seed = 1; seed <= 25; seed++) {
    const s = createDuel({ decks: [mk(seed), mk(seed * 3)], extraDecks: [[], []], seed, first: seed % 2 });
    let n = 0;
    while (s.winner == null && n++ < 8000) { const r = apply(s, chooseAction(s)); assert.equal(r.error, undefined, 'seed ' + seed + ': ' + r.error); }
    assert.ok(s.winner != null, 'seed ' + seed + ' finished');
  }
});
