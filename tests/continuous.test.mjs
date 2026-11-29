// Direct attackers, Attribute auras and ATK that follows the board.   node --test tests/continuous.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuel, legalActions, apply, testing, atk, dfn } from '../js/duel_engine.js';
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
const up = (s, p, id, o = {}) => testing.place(s, p, id, 'mz', { faceUp: true, summonTurn: 0, ...o });
const refresh = (s) => { testing.settle(s); };

test('the 16 new monsters exist with real ids', () => {
  for (const id of ['jinzo_7', 'leghul', 'mystic_lamp', 'ooguchi', 'queens_double', 'rainbow_flower', 'bladefly', 'hoshiningen', 'little_chimera', 'milus_radiant', 'star_boy', 'witchs_apprentice', 'lava_battleguard', 'swamp_battleguard', 'muka_muka', 'shadow_ghoul']) {
    assert.ok(CARDS[id]?.ygo > 0 && CARDS[id].rarity && CARDS[id].text, id);
  }
});

test('Leghul can attack directly even when the opponent has monsters', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const l = up(s, me, 'leghul'), plain = up(s, me, 'silver_fang');
  const foe = up(s, opp, 'summoned_skull');
  do1(s, { type: 'toBattle' });
  assert.ok(find(s, (a) => a.type === 'attack' && a.uid === l && a.target === null), 'direct attack offered');
  assert.ok(find(s, (a) => a.type === 'attack' && a.uid === l && a.target === foe), 'a normal attack too');
  assert.ok(!find(s, (a) => a.type === 'attack' && a.uid === plain && a.target === null), 'other monsters still cannot');
  do1(s, find(s, (a) => a.type === 'attack' && a.uid === l && a.target === null));
  while (s.prio) do1(s, find(s, (a) => a.type === 'pass'));
  assert.equal(s.players[opp].lp, 8000 - 300);
  assert.ok(!find(s, (a) => a.type === 'attack' && a.uid === l), 'once per Battle Phase');
});

test('Bladefly: WIND +500, EARTH -400, and it ends when Bladefly leaves', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const b = up(s, me, 'bladefly');
  const wind = up(s, opp, 'princess_of_tsurugi');
  const earth = up(s, opp, 'silver_fang');         // EARTH 1200
  refresh(s);
  assert.equal(atk(s.cards[b]), 600 + 500, 'Bladefly is WIND itself');
  assert.equal(atk(s.cards[wind]), CARDS.princess_of_tsurugi.atk + 500);
  assert.equal(atk(s.cards[earth]), CARDS.silver_fang.atk - 400);
  assert.equal(dfn(s.cards[earth]), CARDS.silver_fang.def, 'ATK only');
  testing.toGy(s, b);
  assert.equal(atk(s.cards[earth]), CARDS.silver_fang.atk);
});

test('Attribute auras from two monsters apply to each other; a face-down one does nothing', () => {
  const s = board(), me = s.turnPlayer;
  const water = up(s, me, 'star_boy'), fire = up(s, me, 'little_chimera');
  const hidden = up(s, me, 'milus_radiant', { faceUp: false });
  const earth = up(s, me, 'silver_fang');
  refresh(s);
  assert.equal(atk(s.cards[water]), 550 + 500 - 400, 'Star Boy: its own +500, Little Chimera lowers WATER');
  assert.equal(atk(s.cards[fire]), 600 + 500 - 400, 'Little Chimera: its own +500, Star Boy lowers FIRE');
  assert.equal(atk(s.cards[earth]), CARDS.silver_fang.atk, 'the face-down Milus Radiant does not raise EARTH');
  s.cards[hidden].faceUp = true; refresh(s);
  assert.equal(atk(s.cards[earth]), CARDS.silver_fang.atk + 500);
});

test('Lava and Swamp Battleguard grow together', () => {
  const s = board(), me = s.turnPlayer;
  const lava = up(s, me, 'lava_battleguard');
  refresh(s);
  assert.equal(atk(s.cards[lava]), 1550);
  const sw = up(s, me, 'swamp_battleguard');
  refresh(s);
  assert.equal(atk(s.cards[lava]), 2050);
  assert.equal(atk(s.cards[sw]), 2300);
});

test('Muka Muka follows the hand, Shadow Ghoul follows the Graveyard', () => {
  const s = board(), me = s.turnPlayer;
  const mm = up(s, me, 'muka_muka'), sg = up(s, me, 'shadow_ghoul');
  refresh(s);
  assert.equal(atk(s.cards[mm]), 600);
  testing.place(s, me, 'silver_fang', 'hand'); testing.place(s, me, 'silver_fang', 'hand');
  const g = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true }); testing.toGy(s, g);
  refresh(s);
  assert.equal(atk(s.cards[mm]), 600 + 600);
  assert.equal(dfn(s.cards[mm]), 300 + 600);
  assert.equal(atk(s.cards[sg]), 1700);
});

// ---- Battle Damage triggers and Graveyard retrieval -------------------------------------------------------------------
const passAll = (s) => { let n = 0; while ((s.prio || s.choice) && n++ < 50) { if (s.choice) { apply(s, { type: 'choose', uid: s.choice.options[0] }); continue; } do1(s, find(s, (a) => a.type === 'pass')); } };
const battle = (s, uid, target = null) => { do1(s, { type: 'toBattle' }); do1(s, find(s, (a) => a.type === 'attack' && a.uid === uid && a.target === target)); passAll(s); };

test('Masked Sorcerer draws a card when it inflicts Battle Damage (not when it hits a Defense Position monster)', () => {
  const s = board(), me = s.turnPlayer;
  const m = up(s, me, 'masked_sorcerer');
  const n0 = s.players[me].hand.length;
  battle(s, m);
  assert.equal(s.players[1 - me].lp, 8000 - 900);
  assert.equal(s.players[me].hand.length, n0 + 1, 'drew 1');
  const s2 = board(), me2 = s2.turnPlayer;
  const m2 = up(s2, me2, 'masked_sorcerer'); up(s2, 1 - me2, 'silver_fang', { pos: 'def' });
  const n1 = s2.players[me2].hand.length;
  battle(s2, m2, s2.players[1 - me2].mz.find((u) => u != null));
  assert.equal(s2.players[me2].hand.length, n1, 'no Battle Damage, no draw');
});

test('The Bistro Butcher makes the opponent draw 2; White Magical Hat makes them discard at random', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const b = up(s, me, 'the_bistro_butcher');
  battle(s, b);
  assert.equal(s.players[opp].hand.length, 2);
  const s2 = board(), me2 = s2.turnPlayer;
  const h = up(s2, me2, 'white_magical_hat');
  testing.place(s2, 1 - me2, 'silver_fang', 'hand'); testing.place(s2, 1 - me2, 'raigeki', 'hand');
  battle(s2, h);
  assert.equal(s2.players[1 - me2].hand.length, 1);
  assert.equal(s2.players[1 - me2].gy.length, 1);
});

test("Robbin' Goblin: each Battle Damage by any of your monsters makes them discard", () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const rg = setTrapFaceDown(s, me, 'robbin_goblin');
  do1(s, find(s, (a) => a.type === 'activate' && a.uid === rg));
  passAll(s);
  assert.equal(s.cards[rg].loc, 'sz'); assert.ok(s.cards[rg].faceUp, 'it stays on the field');
  testing.place(s, opp, 'silver_fang', 'hand'); testing.place(s, opp, 'silver_fang', 'hand');
  const f = up(s, me, 'silver_fang');
  battle(s, f);
  assert.equal(s.players[opp].hand.length, 1);
});
function setTrapFaceDown(s, p, id) { return testing.place(s, p, id, 'sz', { faceUp: false, setTurn: 0 }); }

test('Magician of Faith and Mask of Darkness fetch a Spell / Trap from your Graveyard', () => {
  const s = board(), me = s.turnPlayer;
  const sp = testing.place(s, me, 'pot_of_greed', 'hand'); testing.toGy(s, sp);
  const tr = testing.place(s, me, 'mirror_force', 'hand'); testing.toGy(s, tr);
  const mof = testing.place(s, me, 'magician_of_faith', 'mz', { faceUp: false, pos: 'def', setTurn: 0 });
  do1(s, find(s, (a) => a.type === 'flipSummon' && a.uid === mof));
  passAll(s);
  assert.equal(s.cards[sp].loc, 'hand', 'the Spell came back');
  assert.equal(s.cards[tr].loc, 'gy', 'the Trap did not');
  const s2 = board(), me2 = s2.turnPlayer;
  const sp2 = testing.place(s2, me2, 'pot_of_greed', 'hand'); testing.toGy(s2, sp2);
  const tr2 = testing.place(s2, me2, 'mirror_force', 'hand'); testing.toGy(s2, tr2);
  const mod = testing.place(s2, me2, 'mask_of_darkness', 'mz', { faceUp: false, pos: 'def', setTurn: 0 });
  do1(s2, find(s2, (a) => a.type === 'flipSummon' && a.uid === mod));
  passAll(s2);
  assert.equal(s2.cards[tr2].loc, 'hand');
  assert.equal(s2.cards[sp2].loc, 'gy');
});
