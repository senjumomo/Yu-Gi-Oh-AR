// Synchro Summoning & Tuner tests.   node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDuel, legalActions, apply, testing, atk, toHand } from '../js/duel_engine.js';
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

test('Synchro & Tuner cards metadata and properties', () => {
  assert.ok(CARDS.the_white_stone_of_legend, 'The White Stone of Legend exists');
  assert.equal(CARDS.the_white_stone_of_legend.ygo, 79814787);
  assert.equal(CARDS.the_white_stone_of_legend.level, 1);
  assert.equal(CARDS.the_white_stone_of_legend.tuner, true);

  assert.ok(CARDS.sage_with_eyes_of_blue, 'Sage with Eyes of Blue exists');
  assert.equal(CARDS.sage_with_eyes_of_blue.ygo, 8240199);
  assert.equal(CARDS.sage_with_eyes_of_blue.level, 1);
  assert.equal(CARDS.sage_with_eyes_of_blue.tuner, true);

  assert.ok(CARDS.azure_eyes_silver_dragon, 'Azure-Eyes Silver Dragon exists');
  assert.equal(CARDS.azure_eyes_silver_dragon.ygo, 40908371);
  assert.equal(CARDS.azure_eyes_silver_dragon.sub, 'synchro');
  assert.equal(CARDS.azure_eyes_silver_dragon.level, 9);
  assert.equal(CARDS.azure_eyes_silver_dragon.atk, 2500);
  assert.equal(CARDS.azure_eyes_silver_dragon.def, 3000);

  assert.ok(CARDS.blue_eyes_spirit_dragon, 'Blue-Eyes Spirit Dragon exists');
  assert.equal(CARDS.blue_eyes_spirit_dragon.ygo, 59822133);
  assert.equal(CARDS.blue_eyes_spirit_dragon.sub, 'synchro');
  assert.equal(CARDS.blue_eyes_spirit_dragon.level, 9);
  assert.equal(CARDS.blue_eyes_spirit_dragon.atk, 2500);
  assert.equal(CARDS.blue_eyes_spirit_dragon.def, 3000);
});

test('Synchro Summon: Azure-Eyes Silver Dragon using Level 1 Tuner + Level 8 Blue-Eyes', () => {
  const s = board({ extra: ['azure_eyes_silver_dragon'] }), me = s.turnPlayer;
  const stone = testing.place(s, me, 'the_white_stone_of_legend', 'mz', { faceUp: true });
  const bewd = testing.place(s, me, 'blue_eyes_white_dragon', 'mz', { faceUp: true });
  // Put a Blue-Eyes in deck for the White Stone search trigger
  const bewdInDeck = testing.place(s, me, 'blue_eyes_white_dragon', 'deck');
  const azure = s.players[me].extra[0];

  assert.ok(has(s, (a) => a.type === 'synchro' && a.uid === azure));
  const synchroAct = act(s, (a) => a.type === 'synchro' && a.uid === azure);
  assert.deepEqual([...synchroAct.materials].sort(), [stone, bewd].sort());

  do1(s, synchroAct);

  // Synchro Monster is on the field
  assert.equal(s.cards[azure].loc, 'mz');
  assert.equal(s.cards[azure].faceUp, true);
  assert.equal(s.cards[azure].pos, 'atk');
  assert.equal(atk(s.cards[azure]), 2500);

  // Materials are sent to Graveyard
  assert.equal(s.cards[stone].loc, 'gy');
  assert.equal(s.cards[bewd].loc, 'gy');

  // The White Stone of Legend triggers upon being sent to GY
  assert.ok(s.choice && s.choice.stage === 'add', 'White Stone triggers search');
  choose(s, bewdInDeck);
  assert.equal(s.cards[bewdInDeck].loc, 'hand', 'Blue-Eyes added to hand from deck');
});

test('Synchro materials validation: non-Tuner restriction', () => {
  const s = board({ extra: ['azure_eyes_silver_dragon'] }), me = s.turnPlayer;
  const stone = testing.place(s, me, 'the_white_stone_of_legend', 'mz', { faceUp: true }); // Level 1 Tuner
  // Place an Effect monster that is NOT a Normal monster (Azure-Eyes requires Normal non-Tuners)
  const effectMon = testing.place(s, me, 'blue_eyes_chaos_dragon', 'mz', { faceUp: true }); // Level 8 Effect/Ritual
  const azure = s.players[me].extra[0];

  // Should NOT be legal to Synchro Summon Azure-Eyes because blue_eyes_chaos_dragon is not a Normal Monster
  assert.equal(has(s, (a) => a.type === 'synchro' && a.uid === azure), false);
});

test('Sage with Eyes of Blue: Normal Summon search trigger', () => {
  const s = board(), me = s.turnPlayer;
  const sage = testing.place(s, me, 'sage_with_eyes_of_blue', 'hand');
  const stoneInDeck = testing.place(s, me, 'the_white_stone_of_legend', 'deck');

  // Normal Summon Sage
  do1(s, { type: 'summon', uid: sage, tributes: [] });

  // Sage triggers on Normal Summon to search Level 1 LIGHT Tuner
  assert.ok(s.choice && s.choice.stage === 'add');
  assert.ok(s.choice.options.includes(stoneInDeck));
  choose(s, stoneInDeck);

  assert.equal(s.cards[stoneInDeck].loc, 'hand');
});

test('Azure-Eyes Silver Dragon: Dragon protection effect', () => {
  const s = board({ extra: ['azure_eyes_silver_dragon'], turn: 2 }), me = s.turnPlayer;
  const opp = 1 - me;
  const stone = testing.place(s, me, 'the_white_stone_of_legend', 'mz', { faceUp: true });
  const bewd = testing.place(s, me, 'blue_eyes_white_dragon', 'mz', { faceUp: true });
  const azure = s.players[me].extra[0];

  do1(s, { type: 'synchro', uid: azure, materials: [stone, bewd] });

  // Pass turn to opponent (turn 3)
  do1(s, { type: 'endTurn' });
  assert.equal(s.turnPlayer, opp);

  // Opponent has Raigeki and Change of Heart
  const raigeki = testing.place(s, opp, 'raigeki', 'hand');
  const coh = testing.place(s, opp, 'change_of_heart', 'hand');

  // Dragons cannot be targeted: Change of Heart cannot target Azure-Eyes
  const cohActions = legalActions(s).filter((a) => a.type === 'activate' && a.uid === coh);
  assert.equal(cohActions.some((a) => a.target === azure), false, 'Azure-Eyes cannot be targeted by opponent');

  // Dragons cannot be destroyed by card effects: Raigeki does not destroy Azure-Eyes
  do1(s, { type: 'activate', uid: raigeki });
  assert.equal(s.cards[azure].loc, 'mz', 'Azure-Eyes survived Raigeki due to Dragon protection');
});

test('Blue-Eyes Spirit Dragon: tag-out into Azure-Eyes Silver Dragon', () => {
  const s = board({ extra: ['azure_eyes_silver_dragon'] }), me = s.turnPlayer;
  const spirit = testing.place(s, me, 'blue_eyes_spirit_dragon', 'mz', { faceUp: true, pos: 'atk' });
  const azure = s.players[me].extra[0];

  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === spirit));
  do1(s, { type: 'activate', uid: spirit });

  // Spirit Dragon tributed to GY, Azure-Eyes summoned to MZ in Defense
  assert.equal(s.cards[spirit].loc, 'gy');
  assert.equal(s.cards[azure].loc, 'mz');
  assert.equal(s.cards[azure].pos, 'def');
});

test('Bouncing Synchro Monster returns to Extra Deck', () => {
  const s = board({ extra: ['azure_eyes_silver_dragon'] }), me = s.turnPlayer;
  const azure = testing.place(s, me, 'azure_eyes_silver_dragon', 'mz', { faceUp: true });

  toHand(s, azure);
  assert.equal(s.cards[azure].loc, 'extra', 'Synchro Monster returned to Extra Deck');
});

test('Structure deck sd:blue_eyes_destiny validation and decklist', () => {
  const deck = DL.presetDecks().find((d) => d.id === 'sd:blue_eyes_destiny');
  assert.ok(deck, 'Structure deck exists');
  assert.equal(deck.cards.length, 40, 'Main deck is 40 cards');
  assert.ok(deck.extra.length >= 4, 'Extra deck has at least 4 cards');

  const extraNames = deck.extra.map((k) => CARDS[k].name);
  assert.ok(extraNames.includes('Azure-Eyes Silver Dragon'));
  assert.ok(extraNames.includes('Blue-Eyes Spirit Dragon'));
  assert.ok(extraNames.includes('Blue-Eyes Ultimate Dragon'));

  const v = DL.validateDeck(deck.cards, deck.extra);
  assert.equal(v.ok, true, 'Deck validation passes: ' + JSON.stringify(v.errors));
});
