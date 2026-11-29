// Metal Raiders: the cards and decks added for it.   node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDuel, legalActions, apply, testing, atk } from '../js/duel_engine.js';
import { chooseAction } from '../js/duel_ai.js';
import { CARDS, registerVanilla } from '../js/duel_cards.js';
import * as DL from '../js/decklib.js';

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

test('every new Metal Raiders card has a real id and a rarity', () => {
  for (const k of ['block_attack', 'tremendous_fire', 'soul_release', 'tribute_to_the_doomed', 'the_cheerful_coffin', 'share_the_pain', 'princess_of_tsurugi', 'dragon_piper']) {
    assert.ok(CARDS[k], `CARDS.${k} must exist`);
    assert.ok(CARDS[k].ygo > 0, `${k} must have a positive ygo id`);
    assert.ok(CARDS[k].rarity, `${k} must have a rarity`);
  }
});

test('every scripted card is the real card: its id exists in the full card list under the same name', () => {
  const all = new Map(JSON.parse(fs.readFileSync(new URL('../data/allcards.json', import.meta.url))).map(([id, name]) => [id, name]));
  for (const c of Object.values(CARDS)) {
    assert.ok(all.has(c.ygo), `${c.id}: ${c.ygo} is not a card id`);
    assert.equal(all.get(c.ygo), c.name, `${c.id} is named differently in the card list`);
  }
});

test('Block Attack: changes opponent face-up Attack monster to Defense position', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const target = testing.place(s, op, 'battle_ox', 'mz', { faceUp: true, pos: 'atk' });
  const faceDown = testing.place(s, op, 'axe_raider', 'mz', { faceUp: false, pos: 'def' });
  const block = testing.place(s, me, 'block_attack', 'hand');

  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === block && a.target === target));
  assert.ok(!has(s, (a) => a.type === 'activate' && a.uid === block && a.target === faceDown), 'cannot target face-down');

  activate(s, block, target);
  assert.equal(s.cards[target].pos, 'def');
  assert.equal(s.cards[block].loc, 'gy');
});

test('Tremendous Fire: inflicts 1000 damage to opponent and 500 damage to self', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const fire = testing.place(s, me, 'tremendous_fire', 'hand');
  const meLp = s.players[me].lp;
  const opLp = s.players[op].lp;

  activate(s, fire);
  assert.equal(s.players[op].lp, opLp - 1000);
  assert.equal(s.players[me].lp, meLp - 500);
  assert.equal(s.cards[fire].loc, 'gy');
});

test('Soul Release: banishes up to 5 cards from either or both Graveyards', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const a = testing.place(s, op, 'battle_ox', 'gy');
  const b = testing.place(s, op, 'axe_raider', 'gy');
  const c = testing.place(s, me, 'silver_fang', 'gy');
  const d = testing.place(s, me, 'dark_hole', 'gy');
  const e = testing.place(s, me, 'pot_of_greed', 'gy');
  const f = testing.place(s, op, 'fissure', 'gy');

  const sr = testing.place(s, me, 'soul_release', 'hand');
  activate(s, sr);
  assert.equal(s.choice.kind, 'gy');
  assert.equal(s.choice.count, 5);

  choose(s, a); choose(s, b); choose(s, c); choose(s, d); choose(s, e);
  assert.equal(s.cards[a].loc, 'banish');
  assert.equal(s.cards[b].loc, 'banish');
  assert.equal(s.cards[c].loc, 'banish');
  assert.equal(s.cards[d].loc, 'banish');
  assert.equal(s.cards[e].loc, 'banish');
  assert.equal(s.cards[f].loc, 'gy', 'unpicked card remains in Graveyard');
  assert.equal(s.choice, null);
});

test('Tribute to the Doomed: discards 1 card from hand, then destroys target monster', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const target = testing.place(s, op, 'blue_eyes_white_dragon', 'mz', { faceUp: true });
  const discardFodder = testing.place(s, me, 'silver_fang', 'hand');
  const tt = testing.place(s, me, 'tribute_to_the_doomed', 'hand');

  activate(s, tt, target);
  assert.equal(s.choice.kind, 'hand');
  assert.equal(s.choice.count, 1);

  choose(s, discardFodder);
  assert.equal(s.cards[discardFodder].loc, 'gy', 'discarded card is in Graveyard');
  assert.equal(s.cards[target].loc, 'gy', 'targeted monster is destroyed');
  assert.equal(s.cards[tt].loc, 'gy');
});

test('The Cheerful Coffin: discards up to 3 monsters from hand to Graveyard', () => {
  const s = board(), me = s.turnPlayer;
  const m1 = testing.place(s, me, 'silver_fang', 'hand');
  const m2 = testing.place(s, me, 'battle_ox', 'hand');
  const spell1 = testing.place(s, me, 'pot_of_greed', 'hand');
  const coffin = testing.place(s, me, 'the_cheerful_coffin', 'hand');

  activate(s, coffin);
  assert.equal(s.choice.kind, 'hand');
  assert.deepEqual(s.choice.options.sort(), [m1, m2].sort(), 'only monster cards from hand are offered');

  choose(s, m1); choose(s, m2);
  assert.equal(s.cards[m1].loc, 'gy');
  assert.equal(s.cards[m2].loc, 'gy');
  assert.equal(s.cards[spell1].loc, 'hand');
  assert.equal(s.choice, null);
});

test('Share the Pain: activator tributes 1 monster, opponent tributes 1 monster', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const myMon = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  const oppMon = testing.place(s, op, 'blue_eyes_white_dragon', 'mz', { faceUp: true });
  const share = testing.place(s, me, 'share_the_pain', 'hand');

  activate(s, share);
  assert.equal(s.choice.player, me, 'activator picks first');
  assert.equal(s.choice.kind, 'board');

  choose(s, myMon);
  assert.equal(s.choice.player, op, 'opponent picks next');
  assert.equal(s.choice.kind, 'board');

  choose(s, oppMon);
  assert.equal(s.cards[myMon].loc, 'gy');
  assert.equal(s.cards[oppMon].loc, 'gy');
  assert.equal(s.choice, null);
});

test('Princess of Tsurugi: FLIP inflicts 500 damage per opponent Spell/Trap card', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  testing.place(s, op, 'mirror_force', 'sz', { faceUp: false, setTurn: 0 });
  testing.place(s, op, 'heavy_storm', 'sz', { faceUp: false, setTurn: 0 });
  const princess = testing.place(s, me, 'princess_of_tsurugi', 'mz', { faceUp: false, pos: 'def', setTurn: 0 });

  const opLp = s.players[op].lp;
  do1(s, act(s, (a) => a.type === 'flipSummon' && a.uid === princess));
  assert.equal(s.players[op].lp, opLp - 1000, '2 Spell/Traps -> 1000 damage');
});

test('Dragon Piper: FLIP destroys Dragon Capture Jar and sets Dragons to Attack position', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const jar = testing.place(s, op, 'dragon_capture_jar', 'sz', { faceUp: true });
  const dragon = testing.place(s, op, 'blue_eyes_white_dragon', 'mz', { faceUp: true, pos: 'def' });
  const piper = testing.place(s, me, 'dragon_piper', 'mz', { faceUp: false, pos: 'def', setTurn: 0 });

  do1(s, act(s, (a) => a.type === 'flipSummon' && a.uid === piper));
  assert.equal(s.cards[jar].loc, 'gy', 'Dragon Capture Jar was destroyed');
  assert.equal(s.cards[dragon].pos, 'atk', 'Dragon changed to Attack position');
});

test('the Metal Raiders decks are legal and only use cards from that set; every deck can play whole duels against the others', () => {
  const mrd = new Set(JSON.parse(fs.readFileSync(new URL('../data/sets.json', import.meta.url))).MRD.ids);
  const decks = DL.presetDecks().filter((d) => d.id.startsWith('mrd:'));
  assert.equal(decks.length, 3);
  for (const d of decks) {
    assert.ok(DL.validateDeck(d.cards).ok, d.name + ': ' + DL.validateDeck(d.cards).errors);
    for (const k of d.cards) assert.ok(mrd.has(CARDS[k].ygo), `${d.name}: ${CARDS[k].name} (${CARDS[k].ygo}) is not from Metal Raiders`);
  }
  let seed = 200;
  for (const a of decks) for (const b of decks) {
    const s = createDuel({ decks: [a.cards, b.cards], seed: seed++ });
    for (let i = 0; i < 4000 && s.winner == null; i++) {
      const r = apply(s, chooseAction(s));
      assert.equal(r.error, undefined, `${a.id} vs ${b.id}: ${r.error}`);
    }
    assert.notEqual(s.winner, null, `${a.id} vs ${b.id} finished`);
  }
});
