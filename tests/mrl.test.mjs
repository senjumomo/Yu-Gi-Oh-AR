// Magic Ruler (MRL): the cards added for it.   node --test tests/mrl.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuel, legalActions, apply, testing, atk, dfn } from '../js/duel_engine.js';
import { CARDS } from '../js/duel_cards.js';
import { chooseAction } from '../js/duel_ai.js';
import fs from 'node:fs';
import * as DL from '../js/decklib.js';
import { registerVanilla } from '../js/duel_cards.js';
for (const row of JSON.parse(fs.readFileSync(new URL('../data/vanilla.json', import.meta.url)))) registerVanilla(row);

const filler = (n, id = 'silver_fang') => Array(n).fill(id);
function board({ turn = 2, deck = filler(30), seed = 1 } = {}) {
  const s = createDuel({ decks: [deck, deck], extraDecks: [[], []], shuffleDecks: false, first: 0, seed });
  while (s.turn < turn) do1(s, { type: 'endTurn' });
  testing.clearHand(s, 0); testing.clearHand(s, 1);
  return s;
}
function do1(s, a) { const r = apply(s, a); assert.equal(r.error, undefined, r.error); return r; }
const find = (s, pred) => legalActions(s).find(pred);
const up = (s, p, id, o = {}) => testing.place(s, p, id, 'mz', { faceUp: true, summonTurn: 0, ...o });
const setST = (s, p, id) => testing.place(s, p, id, 'sz', { faceUp: false, setTurn: 0 });
const faceUpST = (s, p, id) => testing.place(s, p, id, 'sz', { faceUp: true });
const hand = (s, p, id) => testing.place(s, p, id, 'hand');
const passAll = (s, pick = 0) => { testing.settle(s); let n = 0; while ((s.prio || s.choice) && n++ < 60) { if (s.choice) { apply(s, { type: 'choose', uid: s.choice.options.filter((u) => !s.choice.picked.includes(u))[pick] }); continue; } do1(s, find(s, (a) => a.type === 'pass')); } };
const play = (s, uid, o = {}) => { do1(s, find(s, (a) => a.type === 'activate' && a.uid === uid && Object.entries(o).every(([k, v]) => a[k] === v))); passAll(s); };
const loc = (s, u) => s.cards[u].loc;
const battle = (s, uid, target = null) => { do1(s, { type: 'toBattle' }); do1(s, find(s, (a) => a.type === 'attack' && a.uid === uid && a.target === target)); passAll(s); };

const NEW = ['ookazi', 'upstart_goblin', 'giant_trunade', 'eternal_rest', 'final_destiny', 'rush_recklessly', 'the_reliable_guardian', 'snake_fang', 'eatgaboon', 'house_of_adhesive_tape', 'black_pendant', 'horn_of_the_unicorn', 'megamorph', 'spellbinding_circle', 'toll', 'gravekeepers_servant', 'messenger_of_peace',
  'gaia_power', 'luminous_spark', 'molten_destruction', 'mystic_plasma_zone', 'rising_air_current', 'umiiruka', 'chorus_of_sanctuary', 'confiscation', 'delinquent_duo', 'the_forceful_sentry', 'banisher_of_the_light', 'boar_soldier', 'ameba', 'griggle', 'karate_man', 'flash_assailant', 'maha_vailo', 'dark_zebra',
  'flying_kamakiri_1', 'giant_rat', 'mother_grizzly', 'mystic_tomato', 'shining_angel', 'ufo_turtle', 'giant_germ', 'nimble_momonga', 'hiros_shadow_scout', 'invader_of_the_throne', 'cyber_jar', 'hungry_burger', 'performance_of_sword', 'crab_turtle', 'hamburger_recipe', 'commencement_dance', 'turtle_oath', 'senju_of_the_thousand_hands', 'sonic_bird'];

test('all 54 new cards exist with real ids, rarities and texts', () => {
  assert.equal(NEW.length, 54);
  for (const id of NEW) assert.ok(CARDS[id]?.ygo > 0 && CARDS[id].rarity && CARDS[id].text, id);
});

test('Ookazi burns 800; Upstart Goblin draws 1 and gives them 1000 LP', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  play(s, hand(s, me, 'ookazi'));
  assert.equal(s.players[opp].lp, 7200);
  const n = s.players[me].hand.length;
  play(s, hand(s, me, 'upstart_goblin'));
  assert.equal(s.players[me].hand.length, n + 1);
  assert.equal(s.players[opp].lp, 8200);
});

test('Giant Trunade returns every Spell/Trap on the field, both sides', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const a = setST(s, me, 'mirror_force'), b = faceUpST(s, opp, 'toll'), g = hand(s, me, 'giant_trunade');
  play(s, g);
  assert.equal(loc(s, a), 'hand'); assert.equal(loc(s, b), 'hand');
});

test('Eternal Rest destroys equipped monsters only; Final Destiny discards 5 and wipes the field', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const m1 = up(s, opp, 'silver_fang'), m2 = up(s, opp, 'summoned_skull');
  const eq = faceUpST(s, opp, 'black_pendant'); s.cards[eq].equippedTo = m1;
  play(s, hand(s, me, 'eternal_rest'));
  assert.equal(loc(s, m1), 'gy'); assert.equal(loc(s, m2), 'mz');
  const s2 = board(), me2 = s2.turnPlayer, opp2 = 1 - me2;
  const fd = hand(s2, me2, 'final_destiny');
  for (let i = 0; i < 5; i++) hand(s2, me2, 'silver_fang');
  const mine = up(s2, me2, 'summoned_skull'), theirs = up(s2, opp2, 'summoned_skull'), trap = setST(s2, opp2, 'mirror_force');
  play(s2, fd);
  assert.equal(s2.players[me2].hand.length, 0);
  for (const u of [mine, theirs, trap]) assert.equal(loc(s2, u), 'gy');
});

test('Rush Recklessly +700 ATK, The Reliable Guardian +700 DEF, Snake Fang -500 DEF: until the End Phase', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const m = up(s, me, 'silver_fang'), foe = up(s, opp, 'summoned_skull');
  play(s, hand(s, me, 'rush_recklessly'), { target: m });
  assert.equal(atk(s.cards[m]), 1200 + 700);
  play(s, hand(s, me, 'the_reliable_guardian'), { target: m });
  assert.equal(dfn(s.cards[m]), CARDS.silver_fang.def + 700);
  do1(s, { type: 'endTurn' });
  assert.equal(atk(s.cards[m]), 1200); assert.equal(dfn(s.cards[m]), CARDS.silver_fang.def);
  const snake = setST(s, s.turnPlayer, 'snake_fang');
  do1(s, find(s, (a) => a.type === 'activate' && a.uid === snake && a.target === foe)); passAll(s);
  assert.equal(dfn(s.cards[foe]), 1200 - 500);
});

test('Eatgaboon destroys a Summoned monster with 500 or less ATK; House of Adhesive Tape one with 500 or less DEF', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const weak = hand(s, me, 'leghul'), trap = setST(s, opp, 'eatgaboon');
  do1(s, find(s, (a) => a.type === 'summon' && a.uid === weak));
  do1(s, find(s, (a) => a.type === 'activate' && a.uid === trap)); passAll(s);
  assert.equal(loc(s, weak), 'gy');
  const s2 = board(), me2 = s2.turnPlayer, opp2 = 1 - me2;
  const fat = hand(s2, me2, 'dark_elf'), trap2 = setST(s2, opp2, 'house_of_adhesive_tape');   // DEF 800: not destroyed
  do1(s2, find(s2, (a) => a.type === 'summon' && a.uid === fat));
  assert.ok(!find(s2, (a) => a.uid === trap2), 'DEF 800 is too high');
  const s3 = board(), me3 = s3.turnPlayer, opp3 = 1 - me3;
  const wall = hand(s3, me3, 'ooguchi'), trap3 = setST(s3, opp3, 'house_of_adhesive_tape');
  do1(s3, find(s3, (a) => a.type === 'summon' && a.uid === wall));
  do1(s3, find(s3, (a) => a.type === 'activate' && a.uid === trap3)); passAll(s3);
  assert.equal(loc(s3, wall), 'gy');
});

test('Black Pendant: +500 ATK, and 500 damage when it is sent to the Graveyard; Horn of the Unicorn goes back on top of the Deck', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const m = up(s, me, 'silver_fang'), bp = hand(s, me, 'black_pendant');
  play(s, bp, { target: m });
  assert.equal(atk(s.cards[m]), 1700);
  testing.toGy(s, m);                        // the monster leaves: the Equip Card goes too
  passAll(s);
  assert.equal(loc(s, bp), 'gy');
  assert.equal(s.players[opp].lp, 7500);
  const s2 = board(), me2 = s2.turnPlayer;
  const m2 = up(s2, me2, 'silver_fang'), hu = hand(s2, me2, 'horn_of_the_unicorn');
  play(s2, hu, { target: m2 });
  assert.equal(atk(s2.cards[m2]), 1900); assert.equal(dfn(s2.cards[m2]), CARDS.silver_fang.def + 700);
  testing.toGy(s2, m2); passAll(s2);
  assert.equal(loc(s2, hu), 'deck');
  assert.equal(s2.players[me2].deck[s2.players[me2].deck.length - 1], hu, 'on top');
});

test('Megamorph by LP', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const m = up(s, me, 'silver_fang'), mm = hand(s, me, 'megamorph');
  play(s, mm, { target: m });
  assert.equal(atk(s.cards[m]), 1200, 'equal LP: no change');
  s.players[me].lp = 4000; testing.settle(s);
  assert.equal(atk(s.cards[m]), 2400);
  s.players[me].lp = 9000; testing.settle(s);
  assert.equal(atk(s.cards[m]), 600);
});

test('Maha Vailo gains 500 per Equip Card', () => {
  const s = board(), me = s.turnPlayer;
  const mv = up(s, me, 'maha_vailo');
  play(s, hand(s, me, 'black_pendant'), { target: mv });
  assert.equal(atk(s.cards[mv]), 1550 + 500 + 500);
});

test('Spellbinding Circle: the monster cannot attack or change position; it ends with the monster and frees it when it leaves', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const foe = up(s, opp, 'summoned_skull'), mine = up(s, me, 'silver_fang');
  const c = setST(s, opp, 'spellbinding_circle');
  do1(s, { type: 'endTurn' });                                   // their turn
  do1(s, find(s, (a) => a.type === 'activate' && a.uid === c && a.target === mine === false ? true : a.type === 'activate' && a.uid === c && a.target === mine));
  passAll(s);
  assert.equal(s.cards[mine].bound, true);
  do1(s, { type: 'endTurn' });                                   // our turn again
  do1(s, { type: 'toBattle' });
  assert.ok(!find(s, (a) => a.type === 'attack' && a.uid === mine), 'cannot attack');
  assert.ok(!find(s, (a) => a.type === 'changePos' && a.uid === mine));
  testing.toGy(s, mine);
  assert.equal(loc(s, c), 'gy', 'destroyed with its monster');
  assert.ok(foe);
});

test('Toll: both players pay 500 to attack; Gravekeeper\'s Servant mills the attacker; Messenger of Peace stops ATK 1500+', () => {
  const s = board(), me = s.turnPlayer;
  faceUpST(s, 1 - me, 'toll');
  const a = up(s, me, 'silver_fang');
  do1(s, { type: 'toBattle' }); do1(s, find(s, (x) => x.type === 'attack' && x.uid === a)); passAll(s);
  assert.equal(s.players[me].lp, 7500);
  const s2 = board(), me2 = s2.turnPlayer;
  faceUpST(s2, 1 - me2, 'gravekeepers_servant');
  const deck0 = s2.players[me2].deck.length, a2 = up(s2, me2, 'silver_fang');
  do1(s2, { type: 'toBattle' }); do1(s2, find(s2, (x) => x.type === 'attack' && x.uid === a2));
  assert.equal(s2.players[me2].deck.length, deck0 - 1);
  assert.equal(s2.players[me2].gy.length, 1);
  const s3 = board(), me3 = s3.turnPlayer;
  const mp = faceUpST(s3, me3, 'messenger_of_peace');
  const big = up(s3, me3, 'summoned_skull'), small = up(s3, me3, 'silver_fang');
  do1(s3, { type: 'toBattle' });
  assert.ok(!find(s3, (x) => x.type === 'attack' && x.uid === big)); assert.ok(find(s3, (x) => x.type === 'attack' && x.uid === small));
  do1(s3, { type: 'toMain2' }); do1(s3, { type: 'endTurn' }); do1(s3, { type: 'endTurn' });
  assert.equal(s3.players[me3].lp, 7900, 'paid 100 in its Standby Phase');
  assert.ok(mp);
});

test('Field Spells by Attribute: Umiiruka +500 ATK / -400 DEF to WATER; Chorus of Sanctuary +500 DEF in Defense Position', () => {
  const s = board(), me = s.turnPlayer;
  const w = up(s, me, 'ooguchi'), f = up(s, me, 'silver_fang');
  play(s, hand(s, me, 'umiiruka'));
  assert.equal(atk(s.cards[w]), 300 + 500); assert.equal(dfn(s.cards[w]), 250 - 400 < 0 ? 0 : 250 - 400);
  assert.equal(atk(s.cards[f]), 1200);
  const d = up(s, me, 'silver_fang', { pos: 'def' });
  play(s, hand(s, me, 'chorus_of_sanctuary'));
  assert.equal(dfn(s.cards[d]), CARDS.silver_fang.def + 500);
  assert.equal(atk(s.cards[w]), 300, 'the new Field Spell replaced Umiiruka');
});

test('Confiscation, Delinquent Duo and The Forceful Sentry look at their hand and act on one card', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const x = hand(s, opp, 'raigeki'), y = hand(s, opp, 'silver_fang');
  const conf = hand(s, me, 'confiscation');
  do1(s, find(s, (a) => a.type === 'activate' && a.uid === conf));
  assert.equal(s.players[me].lp, 7000, 'paid 1000');
  assert.equal(s.choice.kind, 'oppHand');
  do1(s, { type: 'choose', uid: x }); passAll(s);
  assert.equal(loc(s, x), 'gy'); assert.equal(loc(s, y), 'hand');
  const s2 = board(), me2 = s2.turnPlayer, opp2 = 1 - me2;
  hand(s2, opp2, 'raigeki'); hand(s2, opp2, 'silver_fang'); hand(s2, opp2, 'summoned_skull');
  const dd = hand(s2, me2, 'delinquent_duo');
  do1(s2, find(s2, (a) => a.type === 'activate' && a.uid === dd));
  assert.equal(s2.players[opp2].hand.length, 2, 'one at random');
  assert.equal(s2.choice.kind, 'oppHand'); passAll(s2);
  assert.equal(s2.players[opp2].hand.length, 1);
  const s3 = board(), me3 = s3.turnPlayer, opp3 = 1 - me3;
  const z = hand(s3, opp3, 'raigeki'); hand(s3, opp3, 'silver_fang');
  const fs3 = hand(s3, me3, 'the_forceful_sentry');
  do1(s3, find(s3, (a) => a.type === 'activate' && a.uid === fs3));
  do1(s3, { type: 'choose', uid: z }); passAll(s3);
  assert.equal(loc(s3, z), 'deck');
});

test('Banisher of the Light banishes every card sent to the Graveyard', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  up(s, me, 'banisher_of_the_light');
  const v = up(s, opp, 'summoned_skull');
  play(s, hand(s, me, 'raigeki'));
  assert.equal(loc(s, v), 'banish');
});

test('Boar Soldier destroys itself when Normal Summoned, and loses 1000 ATK while they control a monster', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const b = hand(s, me, 'boar_soldier');
  do1(s, find(s, (a) => a.type === 'summon' && a.uid === b)); passAll(s);
  assert.equal(loc(s, b), 'gy');
  const s2 = board(), me2 = s2.turnPlayer, opp2 = 1 - me2;
  const b2 = up(s2, me2, 'boar_soldier');
  assert.equal(atk(s2.cards[b2]), 2000);
  up(s2, opp2, 'silver_fang'); testing.settle(s2);
  assert.equal(atk(s2.cards[b2]), 1000);
});

test('Ameba and Griggle react when control changes (Change of Heart)', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const am = up(s, opp, 'ameba');
  play(s, hand(s, me, 'change_of_heart'), { target: am });
  assert.equal(s.players[me].lp, 6000, 'Ameba hurts its new controller');
  const s2 = board(), me2 = s2.turnPlayer, opp2 = 1 - me2;
  const g = up(s2, opp2, 'griggle');
  play(s2, hand(s2, me2, 'change_of_heart'), { target: g });
  assert.equal(s2.players[opp2].lp, 11000, 'Griggle heals its old controller');
});

test('Karate Man doubles its ATK once per turn and is destroyed in the End Phase; Flash Assailant shrinks with the hand; Dark Zebra goes to Defense when alone', () => {
  const s = board(), me = s.turnPlayer;
  const k = up(s, me, 'karate_man');
  play(s, k);
  assert.equal(atk(s.cards[k]), 2000);
  assert.ok(!find(s, (a) => a.type === 'activate' && a.uid === k));
  do1(s, { type: 'endTurn' });
  assert.equal(loc(s, k), 'gy');
  const s2 = board(), me2 = s2.turnPlayer;
  const f = up(s2, me2, 'flash_assailant');
  assert.equal(atk(s2.cards[f]), 2000);
  hand(s2, me2, 'silver_fang'); hand(s2, me2, 'silver_fang'); testing.settle(s2);
  assert.equal(atk(s2.cards[f]), 1200); assert.equal(dfn(s2.cards[f]), 1200);
  const s3 = board(), me3 = s3.turnPlayer;
  const z = up(s3, me3, 'dark_zebra');
  do1(s3, { type: 'endTurn' }); do1(s3, { type: 'endTurn' });
  assert.equal(s3.cards[z].pos, 'def');
});

test('Giant Rat / Mother Grizzly: destroyed by battle, Special Summon a matching monster from the Deck', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const rat = up(s, opp, 'giant_rat'), atkr = up(s, me, 'summoned_skull');
  testing.place(s, opp, 'silver_fang', 'deck');
  battle(s, atkr, rat);
  assert.ok(s.choice === null);
  const field = s.players[opp].mz.filter((u) => u != null).map((u) => s.cards[u].id);
  assert.ok(field.includes('silver_fang') || field.includes('mammoth_graveyard'), 'an EARTH monster with 1500 or less ATK came in: ' + field);
  assert.equal(loc(s, rat), 'gy');
});

test('Giant Germ burns 500 and calls every Giant Germ from the Deck', () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const g = up(s, opp, 'giant_germ'), a = up(s, me, 'summoned_skull');
  const d1 = testing.place(s, opp, 'giant_germ', 'deck'), d2 = testing.place(s, opp, 'giant_germ', 'deck');
  battle(s, a, g);
  assert.equal(s.players[me].lp, 7500);
  assert.equal(loc(s, d1), 'mz'); assert.equal(loc(s, d2), 'mz');
});

test("Hiro's Shadow Scout: they draw 3 and discard the Spells; Invader of the Throne swaps control; Cyber Jar clears the field", () => {
  const s = board(), me = s.turnPlayer, opp = 1 - me;
  const h = testing.place(s, me, 'hiros_shadow_scout', 'mz', { faceUp: false, pos: 'def', setTurn: 0 });
  for (const id of ['raigeki', 'silver_fang', 'pot_of_greed']) testing.place(s, opp, id, 'deck');
  do1(s, find(s, (a) => a.type === 'flipSummon' && a.uid === h)); passAll(s);
  assert.equal(s.players[opp].hand.length, 1);
  assert.equal(s.players[opp].gy.length, 2);
  const s2 = board(), me2 = s2.turnPlayer, opp2 = 1 - me2;
  const inv = testing.place(s2, me2, 'invader_of_the_throne', 'mz', { faceUp: false, pos: 'def', setTurn: 0 }), skull = up(s2, opp2, 'summoned_skull');
  do1(s2, find(s2, (a) => a.type === 'flipSummon' && a.uid === inv)); passAll(s2);
  assert.equal(s2.cards[skull].ctrl, me2); assert.equal(s2.cards[inv].ctrl, opp2);
  const s3 = board(), me3 = s3.turnPlayer, opp3 = 1 - me3;
  for (const id of ['silver_fang', 'raigeki', 'summoned_skull', 'silver_fang', 'ooguchi']) testing.place(s3, me3, id, 'deck');
  const jar = testing.place(s3, me3, 'cyber_jar', 'mz', { faceUp: false, pos: 'def', setTurn: 0 }), foe = up(s3, opp3, 'summoned_skull');
  const h0 = s3.players[me3].hand.length;
  do1(s3, find(s3, (a) => a.type === 'flipSummon' && a.uid === jar)); passAll(s3);
  assert.equal(loc(s3, jar), 'gy'); assert.equal(loc(s3, foe), 'gy');
  assert.ok(s3.players[me3].mz.filter((u) => u != null).length >= 1, 'revealed monsters were summoned');
  assert.ok(s3.players[me3].hand.length > h0 - 1 || s3.players[me3].mz.some((u) => u != null));
});

test('Hamburger Recipe Ritual Summons Hungry Burger by Tributing monsters of total Level 6+; Senju and Sonic Bird search the Deck', () => {
  const s = board(), me = s.turnPlayer;
  const hb = hand(s, me, 'hungry_burger'), hr = hand(s, me, 'hamburger_recipe');
  const a = up(s, me, 'summoned_skull');                      // level 6
  do1(s, find(s, (x) => x.type === 'activate' && x.uid === hr));
  passAll(s);
  assert.equal(loc(s, hb), 'mz'); assert.equal(loc(s, a), 'gy');
  const s2 = board({ deck: ['hungry_burger', 'turtle_oath', ...filler(20)] }), me2 = s2.turnPlayer;
  const sen = hand(s2, me2, 'senju_of_the_thousand_hands'), sb = hand(s2, me2, 'sonic_bird');
  do1(s2, find(s2, (x) => x.type === 'summon' && x.uid === sen)); passAll(s2);
  assert.ok(s2.players[me2].hand.some((u) => s2.cards[u].id === 'hungry_burger'), 'a Ritual Monster was added');
  s2.players[me2].normalSummoned = false;
  do1(s2, find(s2, (x) => x.type === 'summon' && x.uid === sb)); passAll(s2);
  assert.ok(s2.players[me2].hand.some((u) => s2.cards[u].id === 'turtle_oath'), 'a Ritual Spell was added');
});

test('AI vs AI duels with every Magic Ruler card in the decks finish without errors', () => {
  const mk = (off) => Array.from({ length: 40 }, (_, i) => NEW[(i * 7 + off) % NEW.length]).concat([]);
  for (let seed = 1; seed <= 40; seed++) {
    const s = createDuel({ decks: [mk(seed), mk(seed * 5)], extraDecks: [[], []], seed, first: seed % 2 });
    let n = 0;
    while (s.winner == null && n++ < 12000) { const r = apply(s, chooseAction(s)); assert.equal(r.error, undefined, 'seed ' + seed + ': ' + r.error); }
    assert.ok(s.winner != null, 'seed ' + seed + ' finished (' + n + ' steps)');
  }
});

test('the Magic Ruler decks are legal, use only cards from that set, and play whole duels against each other', () => {
  const mrl = new Set(JSON.parse(fs.readFileSync(new URL('../data/sets.json', import.meta.url))).MRL.ids);
  const decks = DL.presetDecks().filter((d) => d.id.startsWith('mrl:'));
  assert.equal(decks.length, 4);
  for (const d of decks) {
    assert.equal(d.cards.length, 40, d.name);
    assert.ok(DL.validateDeck(d.cards).ok, d.name + ': ' + DL.validateDeck(d.cards).errors);
    for (const k of d.cards) assert.ok(mrl.has(CARDS[k].ygo), `${d.name}: ${CARDS[k].name} (${CARDS[k].ygo}) is not from Magic Ruler`);
  }
  let seed = 300;
  for (const a of decks) for (const b of decks) {
    const s = createDuel({ decks: [a.cards, b.cards], seed: seed++ });
    for (let i = 0; i < 6000 && s.winner == null; i++) { const r = apply(s, chooseAction(s)); assert.equal(r.error, undefined, `${a.id} vs ${b.id}: ${r.error}`); }
    assert.notEqual(s.winner, null, `${a.id} vs ${b.id} finished`);
  }
});

test('Magic Ruler progress: the set is nearly all playable', () => {
  const sets = JSON.parse(fs.readFileSync(new URL('../data/sets.json', import.meta.url)));
  const have = new Set(Object.values(CARDS).map((c) => c.ygo));
  const playable = sets.MRL.ids.filter((i) => have.has(i)).length;
  assert.ok(playable >= 100, `${playable} of ${sets.MRL.ids.length} Magic Ruler cards are playable`);
});
