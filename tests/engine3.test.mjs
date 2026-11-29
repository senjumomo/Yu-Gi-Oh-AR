// Coin tosses, Special Summon with chosen Tributes, position-change triggers, one-off effects.   node --test tests/engine3.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuel, legalActions, apply, testing, atk, dfn } from '../js/duel_engine.js';
import { CARDS } from '../js/duel_cards.js';
import { chooseAction } from '../js/duel_ai.js';

const filler = (n, id = 'silver_fang') => Array(n).fill(id);
function board({ turn = 2, deck = filler(20), seed = 1 } = {}) {
  const s = createDuel({ decks: [deck, deck], extraDecks: [[], []], shuffleDecks: false, first: 0, seed });
  while (s.turn < turn) do1(s, { type: 'endTurn' });
  testing.clearHand(s, 0); testing.clearHand(s, 1);
  return s;
}
function do1(s, a) { const r = apply(s, a); assert.equal(r.error, undefined, r.error); return r; }
const find = (s, pred) => legalActions(s).find(pred);
const up = (s, p, id, o = {}) => testing.place(s, p, id, 'mz', { faceUp: true, summonTurn: 0, ...o });
const passAll = (s) => { let n = 0; while ((s.prio || s.choice) && n++ < 50) { if (s.choice) { apply(s, { type: 'choose', uid: s.choice.options[0] }); continue; } do1(s, find(s, (a) => a.type === 'pass')); } };
const coins = (s) => s.events.filter((e) => e.t === 'coin');

test('the new cards exist with real ids', () => {
  for (const id of ['barrel_dragon', 'time_wizard', 'jirai_gumo', 'gate_guardian', 'crass_clown', 'dream_clown', 'tainted_wisdom', 'the_little_swordsman_of_aile', 'the_immortal_of_thunder', 'shield_and_sword', 'thunder_dragon']) {
    assert.ok(CARDS[id]?.ygo > 0 && CARDS[id].rarity && CARDS[id].text, id);
  }
});

test('Barrel Dragon tosses a coin 3 times and destroys the target on 2+ heads; once per turn', () => {
  let destroyed = 0, kept = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = board({ seed }), me = s.turnPlayer, opp = 1 - me;
    const bd = up(s, me, 'barrel_dragon'), foe = up(s, opp, 'summoned_skull');
    s.events.length = 0;
    do1(s, find(s, (a) => a.type === 'activate' && a.uid === bd && a.target === foe));
    passAll(s);
    const c = coins(s);
    assert.equal(c.length, 3);
    const heads = c.filter((x) => x.heads).length;
    assert.equal(s.cards[foe].loc === 'gy', heads >= 2, 'destroyed exactly on 2+ heads');
    if (heads >= 2) destroyed++; else kept++;
    assert.ok(!find(s, (a) => a.type === 'activate' && a.uid === bd), 'once per turn');
  }
  assert.ok(destroyed > 5 && kept > 5, `both outcomes happen (${destroyed}/${kept})`);
});

test('Time Wizard: right call destroys their monsters, wrong call destroys yours and costs half their ATK', () => {
  let right = 0, wrong = 0;
  for (let seed = 1; seed <= 40 && (!right || !wrong); seed++) {
    const s = board({ seed }), me = s.turnPlayer, opp = 1 - me;
    const tw = up(s, me, 'time_wizard'), mine = up(s, me, 'summoned_skull'), foe = up(s, opp, 'silver_fang');
    do1(s, find(s, (a) => a.type === 'activate' && a.uid === tw));
    passAll(s);
    if (s.cards[foe].loc === 'gy') { right++; assert.equal(s.cards[mine].loc, 'mz'); assert.equal(s.players[me].lp, 8000); }
    else { wrong++; assert.equal(s.cards[mine].loc, 'gy'); assert.equal(s.cards[tw].loc, 'gy'); assert.equal(s.players[me].lp, 8000 - (500 + 2500) / 2); assert.equal(s.cards[foe].loc, 'mz'); }
  }
  assert.ok(right && wrong, 'both outcomes were seen');
});

test('Jirai Gumo: a wrong call costs half your Life Points', () => {
  let lost = 0, safe = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = board({ seed }), me = s.turnPlayer;
    const j = up(s, me, 'jirai_gumo');
    do1(s, { type: 'toBattle' });
    do1(s, find(s, (a) => a.type === 'attack' && a.uid === j));
    passAll(s);
    if (s.players[me].lp === 4000) lost++; else { safe++; assert.equal(s.players[me].lp, 8000); }
  }
  assert.ok(lost > 5 && safe > 5, `both outcomes (${lost}/${safe})`);
});

test('Gate Guardian: Special Summon from the hand by Tributing Sanga, Kazejin and Suijin; cannot be Normal Summoned', () => {
  const s = board(), me = s.turnPlayer;
  const gg = testing.place(s, me, 'gate_guardian', 'hand');
  assert.ok(!find(s, (a) => a.type === 'specialFromHand' && a.uid === gg), 'not without the three');
  const a = up(s, me, 'sanga_of_the_thunder'), b = up(s, me, 'kazejin'), c = up(s, me, 'suijin');
  assert.ok(!find(s, (x) => x.type === 'summon' && x.uid === gg), 'no Normal Summon');
  const act = find(s, (x) => x.type === 'specialFromHand' && x.uid === gg);
  assert.deepEqual([...act.tributes].sort(), [a, b, c].sort());
  do1(s, act);
  assert.equal(s.cards[gg].loc, 'mz');
  for (const u of [a, b, c]) assert.equal(s.cards[u].loc, 'gy');
});

test('Gate Guardian can be summoned even when the field is full, because the Tributes make room', () => {
  const s = board(), me = s.turnPlayer;
  const gg = testing.place(s, me, 'gate_guardian', 'hand');
  up(s, me, 'sanga_of_the_thunder'); up(s, me, 'kazejin'); up(s, me, 'suijin'); up(s, me, 'silver_fang'); up(s, me, 'silver_fang');
  assert.ok(find(s, (x) => x.type === 'specialFromHand' && x.uid === gg));
});

test('Crass Clown returns a monster when it goes to Attack Position; Dream Clown destroys one when it goes to Defense', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const cc = up(s, me, 'crass_clown', { pos: 'def' }), foe = up(s, opp, 'summoned_skull');
  do1(s, find(s, (a) => a.type === 'changePos' && a.uid === cc));
  passAll(s);
  assert.equal(s.cards[foe].loc, 'hand');
  const s2 = board(), me2 = s2.turnPlayer, opp2 = 1 - me2;
  const dc = up(s2, me2, 'dream_clown'), foe2 = up(s2, opp2, 'summoned_skull');
  do1(s2, find(s2, (a) => a.type === 'changePos' && a.uid === dc));
  passAll(s2);
  assert.equal(s2.cards[foe2].loc, 'gy');
});

test('Tainted Wisdom shuffles the Deck when it goes to Defense Position', () => {
  const deck = Array.from({ length: 30 }, (_, i) => (i % 2 ? 'silver_fang' : 'mammoth_graveyard'));
  const s = board({ deck }), me = s.turnPlayer;
  const tw = up(s, me, 'tainted_wisdom');
  const before = s.players[me].deck.join(',');
  do1(s, find(s, (a) => a.type === 'changePos' && a.uid === tw));
  passAll(s);
  assert.notEqual(s.players[me].deck.join(','), before);
});

test('The Little Swordsman of Aile: Tribute another monster for +700 ATK until the End Phase', () => {
  const s = board(), me = s.turnPlayer;
  const sw = up(s, me, 'the_little_swordsman_of_aile'), f = up(s, me, 'silver_fang');
  assert.ok(!find(s, (a) => a.type === 'activate' && a.uid === sw && a.target === sw), 'not itself');
  do1(s, find(s, (a) => a.type === 'activate' && a.uid === sw && a.target === f));
  passAll(s);
  assert.equal(atk(s.cards[sw]), 1500);
  assert.equal(s.cards[f].loc, 'gy');
  do1(s, { type: 'endTurn' });
  assert.equal(atk(s.cards[sw]), 800, 'back to normal');
});

test('The Immortal of Thunder: +3000 on the Flip, -5000 when it leaves the field', () => {
  const s = board(), me = s.turnPlayer;
  const im = testing.place(s, me, 'the_immortal_of_thunder', 'mz', { faceUp: false, pos: 'def', setTurn: 0 });
  do1(s, find(s, (a) => a.type === 'flipSummon' && a.uid === im));
  passAll(s);
  assert.equal(s.players[me].lp, 11000);
  testing.toGy(s, im);
  passAll(s);
  testing.settle(s);
  let n = 0; while ((s.prio || s.choice) && n++ < 20) passAll(s);
  assert.equal(s.players[me].lp, 6000);
});

test('Shield & Sword swaps ATK and DEF of all face-up monsters until the End Phase', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const sp = testing.place(s, me, 'shield_and_sword', 'hand');
  const a = up(s, me, 'gaia_the_fierce_knight'), b = up(s, opp, 'summoned_skull'), hid = up(s, opp, 'silver_fang', { faceUp: false, pos: 'def' });
  do1(s, { type: 'activate', uid: sp });
  passAll(s);
  assert.equal(atk(s.cards[a]), 2100); assert.equal(dfn(s.cards[a]), 2300);
  assert.equal(atk(s.cards[b]), 1200);
  assert.equal(atk(s.cards[hid]), CARDS.silver_fang.atk, 'face-down monsters are not switched');
  do1(s, { type: 'endTurn' });
  assert.equal(atk(s.cards[a]), 2300);
});

test('Thunder Dragon: discard it from the hand to add up to 2 Thunder Dragon from the Deck', () => {
  const deck = [...filler(10), 'thunder_dragon', 'thunder_dragon', 'thunder_dragon', ...filler(10)];
  const s = board({ deck }), me = s.turnPlayer;
  const td = testing.place(s, me, 'thunder_dragon', 'hand');
  do1(s, find(s, (a) => a.type === 'activate' && a.uid === td));
  passAll(s);
  assert.equal(s.cards[td].loc, 'gy');
  assert.equal(s.players[me].hand.filter((u) => s.cards[u].id === 'thunder_dragon').length, 2);
});

test('AI vs AI duels with these cards finish without errors', () => {
  const pool = ['barrel_dragon', 'time_wizard', 'jirai_gumo', 'gate_guardian', 'sanga_of_the_thunder', 'kazejin', 'suijin', 'crass_clown', 'dream_clown', 'tainted_wisdom', 'the_little_swordsman_of_aile', 'the_immortal_of_thunder', 'shield_and_sword', 'thunder_dragon', 'summoned_skull', 'raigeki', 'pot_of_greed', 'mirror_force'];
  const mk = (off) => Array.from({ length: 40 }, (_, i) => pool[(i * 5 + off) % pool.length]);
  for (let seed = 1; seed <= 25; seed++) {
    const s = createDuel({ decks: [mk(seed), mk(seed * 3)], extraDecks: [[], []], seed, first: seed % 2 });
    let n = 0;
    while (s.winner == null && n++ < 8000) { const r = apply(s, chooseAction(s)); assert.equal(r.error, undefined, 'seed ' + seed + ': ' + r.error); }
    assert.ok(s.winner != null, 'seed ' + seed + ' finished');
  }
});
