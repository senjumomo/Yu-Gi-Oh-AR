// Legend of Blue Eyes White Dragon: the cards added for it.   node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDuel, legalActions, apply, testing, atk } from '../js/duel_engine.js';
import { chooseAction } from '../js/duel_ai.js';
import { CARDS, registerVanilla } from '../js/duel_cards.js';

const VANILLA = JSON.parse(fs.readFileSync(new URL('../data/vanilla.json', import.meta.url)));
for (const row of VANILLA) registerVanilla(row);

const filler = (n, id = 'silver_fang') => Array(n).fill(id);
function board({ turn = 2, first = 0, deckSize = 20 } = {}) {
  const s = createDuel({ decks: [filler(deckSize), filler(deckSize)], shuffleDecks: false, first });
  while (s.turn < turn) do1(s, { type: 'endTurn' });
  testing.clearHand(s, 0); testing.clearHand(s, 1);
  return s;
}
function do1(s, a) { const r = apply(s, a); assert.equal(r.error, undefined, r.error); return r; }
const has = (s, pred) => legalActions(s).some(pred);
const act = (s, pred) => { const a = legalActions(s).find(pred); assert.ok(a, 'expected action not legal: ' + pred); return a; };
const choose = (s, uid) => do1(s, { type: 'choose', uid });
const activate = (s, uid, target) => do1(s, act(s, (a) => a.type === 'activate' && a.uid === uid && (target === undefined || a.target === target)));
const key = (ygo) => 'y' + ygo;

test('every new Legend of Blue Eyes card has a real id and a rarity', () => {
  for (const k of ['forest', 'umi', 'beast_fangs', 'final_flame', 'gravedigger_ghoul', 'swords_of_revealing_light', 'dragon_capture_jar', 'two_pronged_attack', 'armed_ninja', 'reaper_of_the_cards', 'exodia_the_forbidden_one']) {
    assert.ok(CARDS[k].ygo > 0 && CARDS[k].rarity, k);
  }
});

test('Terrain cards: Forest boosts Beasts on BOTH sides (not Dragons), and goes away with the Spell', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const wolf = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });             // Beast
  const drg = testing.place(s, op, 'curse_of_dragon', 'mz', { faceUp: true });
  const beast2 = testing.place(s, op, 'silver_fang', 'mz', { faceUp: true });
  const forest = testing.place(s, me, 'forest', 'hand');
  activate(s, forest);
  assert.equal(s.cards[forest].loc, 'sz', 'a Field Spell stays on the field');
  assert.equal(atk(s.cards[wolf]), 1400); assert.equal(atk(s.cards[beast2]), 1400); assert.equal(atk(s.cards[drg]), 2000);
  const mh = testing.place(s, me, 'dark_hole', 'hand');
  activate(s, mh);                                                                        // clears the monsters; Forest stays
  assert.equal(s.cards[forest].loc, 'sz');
  const late = testing.place(s, me, 'silver_fang', 'hand');
  do1(s, act(s, (a) => a.type === 'summon' && a.uid === late));
  assert.equal(atk(s.cards[late]), 1400, 'a monster that arrives later is boosted too');
});

test('Umi lowers Machines and Pyros by 200 and a new Field Spell replaces your old one', () => {
  const s = board(), me = s.turnPlayer;
  const robot = VANILLA.find((r) => r[5] === 'Machine' && r[3] >= 1000), fish = VANILLA.find((r) => r[5] === 'Aqua' && r[3] >= 800);
  const mach = testing.place(s, me, key(robot[0]), 'mz', { faceUp: true });
  const aqua = testing.place(s, 1 - me, key(fish[0]), 'mz', { faceUp: true });
  const umi = testing.place(s, me, 'umi', 'hand');
  activate(s, umi);
  assert.equal(atk(s.cards[mach]), robot[3] - 200, 'Machines lose 200');
  assert.equal(atk(s.cards[aqua]), fish[3] + 200, 'Aqua gains 200, on the opponent\'s side too');
  const yami = testing.place(s, me, 'yami', 'hand');
  activate(s, yami);
  assert.equal(s.cards[umi].loc, 'gy', 'Umi was replaced by Yami');
  assert.equal(s.cards[yami].loc, 'sz');
  assert.equal(atk(s.cards[mach]), robot[3], 'Umi\'s penalty went away with it');
  assert.equal(atk(s.cards[aqua]), fish[3]);
  const fiend = testing.place(s, me, 'feral_imp', 'hand');
  do1(s, act(s, (q) => q.type === 'summon' && q.uid === fiend));
  assert.equal(atk(s.cards[fiend]), 1300 + 200, 'Yami boosts Fiends');
});

test('type equips only fit their type, and give +300/+300', () => {
  const s = board(), me = s.turnPlayer;
  const wolf = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });             // Beast
  const fangs = testing.place(s, me, 'beast_fangs', 'hand');
  const kaishin = testing.place(s, me, 'power_of_kaishin', 'hand');                      // Aqua only
  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === fangs));
  assert.ok(!has(s, (a) => a.type === 'activate' && a.uid === kaishin));
  activate(s, fangs);
  assert.equal(atk(s.cards[wolf]), 1500);
});

test('burn and healing Spells', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  activate(s, testing.place(s, me, 'final_flame', 'hand')); assert.equal(s.players[op].lp, 7400);
  activate(s, testing.place(s, me, 'sparks', 'hand')); assert.equal(s.players[op].lp, 7200);
  activate(s, testing.place(s, me, 'goblins_secret_remedy', 'hand')); assert.equal(s.players[me].lp, 8600);
  activate(s, testing.place(s, me, 'red_medicine', 'hand')); assert.equal(s.players[me].lp, 9100);
});

test('Gravedigger Ghoul banishes up to 2 monsters from the opponent\'s Graveyard', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const a = testing.place(s, op, 'battle_ox', 'gy'), b = testing.place(s, op, 'axe_raider', 'gy'), c = testing.place(s, op, 'celtic_guardian', 'gy');
  const mine = testing.place(s, me, 'silver_fang', 'gy');
  const gg = testing.place(s, me, 'gravedigger_ghoul', 'hand');
  activate(s, gg);
  assert.equal(s.choice.kind, 'gy'); assert.deepEqual([...s.choice.options].sort(), [a, b, c].sort(), 'only the opponent\'s monsters are offered');
  choose(s, a); choose(s, c);
  assert.equal(s.cards[a].loc, 'banish'); assert.equal(s.cards[c].loc, 'banish'); assert.equal(s.cards[b].loc, 'gy'); assert.equal(s.cards[mine].loc, 'gy');
  assert.equal(s.choice, null);
});

test('Remove Trap only targets FACE-UP Traps; Stop Defense turns a Defense monster to Attack', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const faceDown = testing.place(s, op, 'mirror_force', 'sz', { faceUp: false, setTurn: 0 });
  const rt = testing.place(s, me, 'remove_trap', 'hand');
  assert.ok(!has(s, (a) => a.type === 'activate' && a.uid === rt), 'a Set Trap cannot be targeted');
  const jar = testing.place(s, op, 'dragon_capture_jar', 'sz', { faceUp: true });
  activate(s, rt, jar);
  assert.equal(s.cards[jar].loc, 'gy'); assert.equal(s.cards[faceDown].loc, 'sz');
  const t = testing.place(s, op, 'giant_soldier_of_stone', 'mz', { faceUp: true, pos: 'def' });
  const sd = testing.place(s, me, 'stop_defense', 'hand');
  activate(s, sd, t);
  assert.equal(s.cards[t].pos, 'atk');
});

test('Swords of Revealing Light: flips their monsters, stops their attacks for 3 turns, then goes', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const hidden = testing.place(s, op, 'battle_ox', 'mz', { faceUp: false, pos: 'def', setTurn: 0 });
  const mine = testing.place(s, me, 'axe_raider', 'mz', { faceUp: true, summonTurn: 0 });
  const sw = testing.place(s, me, 'swords_of_revealing_light', 'hand');
  activate(s, sw);
  assert.equal(s.cards[hidden].faceUp, true, 'their Set monster is turned face-up');
  assert.equal(s.cards[sw].loc, 'sz');
  do1(s, { type: 'toBattle' });
  assert.ok(has(s, (a) => a.type === 'attack' && a.uid === mine), 'you can still attack');
  do1(s, { type: 'endTurn' });                                        // opponent's turn 1 of 3
  s.cards[hidden].pos = 'atk'; s.cards[hidden].summonTurn = 0;
  do1(s, { type: 'toBattle' });
  assert.ok(!has(s, (a) => a.type === 'attack'), 'their monsters cannot declare an attack');
  do1(s, { type: 'endTurn' }); do1(s, { type: 'endTurn' });           // their 1st ends, mine, then their 2nd begins
  assert.equal(s.cards[sw].loc, 'sz');
  do1(s, { type: 'endTurn' }); do1(s, { type: 'endTurn' });           // me, then the end of their 3rd
  assert.equal(s.cards[sw].loc, 'sz', 'still there until the END of their 3rd turn');
  do1(s, { type: 'endTurn' });
  assert.equal(s.cards[sw].loc, 'gy', 'destroyed at the End Phase of the opponent\'s 3rd turn');
});

test('Dragon Capture Jar puts Dragons in Defense and stops them changing position', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const jar = testing.place(s, op, 'dragon_capture_jar', 'sz', { faceUp: false, setTurn: 0 });
  const dragon = testing.place(s, me, 'curse_of_dragon', 'mz', { faceUp: true, summonTurn: 0 });
  const ox = testing.place(s, me, 'battle_ox', 'hand');
  do1(s, act(s, (a) => a.type === 'summon' && a.uid === ox));          // the opponent may respond to the summon
  assert.equal(s.waiting, op);
  activate(s, jar);
  assert.equal(s.cards[dragon].pos, 'def');
  assert.equal(s.cards[jar].loc, 'sz'); assert.equal(s.cards[jar].faceUp, true, 'a Continuous Trap stays');
  const wolf = ox;
  do1(s, { type: 'endTurn' }); do1(s, { type: 'endTurn' });             // next turn of mine
  assert.ok(!has(s, (a) => a.type === 'changePos' && a.uid === dragon), 'the Dragon cannot change position');
  assert.ok(has(s, (a) => a.type === 'changePos' && a.uid === wolf), 'other monsters can');
});

test('Two-Pronged Attack: you pick 2 of yours and 1 of theirs, and all three are destroyed', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const tpa = testing.place(s, op, 'two_pronged_attack', 'sz', { faceUp: false, setTurn: 0 });
  const a = testing.place(s, op, 'silver_fang', 'mz', { faceUp: true }), b = testing.place(s, op, 'battle_ox', 'mz', { faceUp: true }), c = testing.place(s, op, 'axe_raider', 'mz', { faceUp: true });
  const x = testing.place(s, me, 'summoned_skull', 'mz', { faceUp: true }), y = testing.place(s, me, 'feral_imp', 'hand');
  do1(s, act(s, (q) => q.type === 'summon' && q.uid === y));        // opens a window for the Trap's owner
  activate(s, tpa);
  assert.equal(s.choice.kind, 'board'); assert.equal(s.choice.count, 2);
  choose(s, a); choose(s, b);
  assert.equal(s.choice.count, 1); assert.ok(s.choice.options.includes(x) && !s.choice.options.includes(a), 'now pick one of theirs');
  choose(s, x);
  assert.equal(s.cards[a].loc, 'gy'); assert.equal(s.cards[b].loc, 'gy'); assert.equal(s.cards[x].loc, 'gy');
  assert.equal(s.cards[c].loc, 'mz'); assert.equal(s.cards[y].loc, 'mz');
});

test('Armed Ninja destroys a face-up Spell, Reaper of the Cards a face-up Trap (Flip effects)', () => {
  for (const [id, setup, kind] of [['armed_ninja', 'legendary_sword', 'spell'], ['reaper_of_the_cards', 'dragon_capture_jar', 'trap']]) {
    const s = board(), me = s.turnPlayer, op = 1 - me;
    const m = testing.place(s, me, id, 'mz', { faceUp: false, pos: 'def', setTurn: 0, summonTurn: 0 });
    const hiddenSet = testing.place(s, op, 'mirror_force', 'sz', { faceUp: false, setTurn: 0 });
    const target = testing.place(s, op, setup, 'sz', { faceUp: true });
    do1(s, act(s, (a) => a.type === 'flipSummon' && a.uid === m));
    while (s.prio && s.waiting === op) do1(s, { type: 'pass' });
    assert.ok(s.choice && s.choice.options.includes(target), kind + ' target offered');
    assert.ok(!s.choice.options.includes(hiddenSet), 'a Set card is not offered');
    choose(s, target);
    while (s.waiting === op && s.prio) do1(s, { type: 'pass' });
    assert.equal(s.cards[target].loc, 'gy');
  }
});

test('Exodia: holding all five pieces wins at once (drawing the last one)', () => {
  const s = board({ deckSize: 30 }), me = s.turnPlayer, op = 1 - me;
  for (const y of [8124921, 44519536, 70903634, 7902349]) testing.place(s, op, key(y), 'hand');
  const ex = testing.place(s, op, 'exodia_the_forbidden_one', 'deck');
  s.players[op].deck.splice(s.players[op].deck.indexOf(ex), 1); s.players[op].deck.push(ex);   // the next card they draw
  do1(s, { type: 'endTurn' });
  assert.equal(s.winner, op); assert.equal(s.winReason, 'exodia');
});

test('Exodia pieces are not enough without the head, and the AI can play a Terrain/Swords/Jar deck without breaking the rules', () => {
  const s = board(), op = 1 - s.turnPlayer;
  for (const y of [8124921, 44519536, 70903634, 7902349]) testing.place(s, op, key(y), 'hand');
  do1(s, { type: 'endTurn' });
  assert.equal(s.winner, null);
  const deck = [...filler(4, 'forest'), ...filler(3, 'umi'), ...filler(3, 'swords_of_revealing_light'), ...filler(3, 'dragon_capture_jar'), ...filler(3, 'two_pronged_attack'),
    ...filler(3, 'armed_ninja'), ...filler(3, 'reaper_of_the_cards'), ...filler(3, 'gravedigger_ghoul'), ...filler(3, 'stop_defense'), ...filler(3, 'remove_trap'), ...filler(3, 'beast_fangs'),
    ...filler(3, 'curse_of_dragon'), ...filler(3, 'battle_ox'), ...filler(3, 'silver_fang'), ...filler(3, 'summoned_skull')];
  for (let seed = 1; seed <= 40; seed++) {
    const d = createDuel({ decks: [deck, deck], seed });
    for (let i = 0; i < 4000 && d.winner == null; i++) {
      const a = chooseAction(d);
      const r = apply(d, a);
      assert.equal(r.error, undefined, `seed ${seed}: ${r.error} ${JSON.stringify(a)}`);
    }
    assert.notEqual(d.winner, null, 'seed ' + seed + ' finished');
  }
});

test('every scripted card is the real card: its id exists in the full card list under the same name', () => {
  const all = new Map(JSON.parse(fs.readFileSync(new URL('../data/allcards.json', import.meta.url))).map(([id, name]) => [id, name]));
  for (const c of Object.values(CARDS)) {
    assert.ok(all.has(c.ygo), `${c.id}: ${c.ygo} is not a card id`);
    assert.equal(all.get(c.ygo), c.name, `${c.id} is named differently in the card list`);
  }
});

test('Legend of Blue Eyes: everything but the Fusion cards is playable', () => {
  const all = new Map(JSON.parse(fs.readFileSync(new URL('../data/allcards.json', import.meta.url))).map(([id, name, code]) => [id, { name, code }]));
  const set = JSON.parse(fs.readFileSync(new URL('../data/sets.json', import.meta.url))).LOB.ids;
  assert.equal(set.length, 126);
  const playable = new Set(Object.values(CARDS).map((c) => c.ygo));
  const missing = set.filter((id) => !playable.has(id)).map((id) => all.get(id));
  assert.ok(missing.every((m) => m.code === 'f' || m.name === 'Polymerization'), 'only Fusion cards are missing: ' + missing.map((m) => m.name));
});

import * as DL from '../js/decklib.js';
test('the Legend of Blue Eyes decks are legal and only use cards from that set; every deck can play whole duels against the others', () => {
  const lob = new Set(JSON.parse(fs.readFileSync(new URL('../data/sets.json', import.meta.url))).LOB.ids);
  const decks = DL.presetDecks().filter((d) => d.id.startsWith('lob:'));
  assert.equal(decks.length, 5);
  for (const d of decks) {
    assert.ok(DL.validateDeck(d.cards).ok, d.name + ': ' + DL.validateDeck(d.cards).errors);
    for (const k of d.cards) assert.ok(lob.has(CARDS[k].ygo), `${d.name}: ${CARDS[k].name} is not from Legend of Blue Eyes`);
  }
  let seed = 100;
  for (const a of decks) for (const b of decks) {
    const s = createDuel({ decks: [a.cards, b.cards], seed: seed++ });
    for (let i = 0; i < 4000 && s.winner == null; i++) { const r = apply(s, chooseAction(s)); assert.equal(r.error, undefined, `${a.id} vs ${b.id}: ${r.error}`); }
    assert.notEqual(s.winner, null, `${a.id} vs ${b.id} finished`);
  }
});
