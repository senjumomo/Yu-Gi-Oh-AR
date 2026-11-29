// The effect templates (js/duel_fx.js): a card described as data behaves like hand-written code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuel, legalActions, apply, testing } from '../js/duel_engine.js';
import { CARDS } from '../js/duel_cards.js';
import { fx } from '../js/duel_fx.js';

const board = () => { const s = createDuel({ decks: [Array(20).fill('silver_fang'), Array(20).fill('silver_fang')], shuffleDecks: false }); testing.clearHand(s, 0); testing.clearHand(s, 1); return s; };
const activate = (s, uid, target) => { const a = legalActions(s).find((x) => x.type === 'activate' && x.uid === uid && (target === undefined || x.target === target)); assert.ok(a, 'activation is legal'); const r = apply(s, a); assert.equal(r.error, undefined); };

// cards that exist only for this test, made from templates alone
CARDS.t_storm = { id: 't_storm', name: 'T Storm', kind: 'spell', sub: 'normal', text: '', effect: fx({ all: { who: 'me', kind: 'spelltrap' }, do: 'destroy' }), ygo: 1 };
CARDS.t_bolt = { id: 't_bolt', name: 'T Bolt', kind: 'spell', sub: 'normal', text: '', effect: fx({ burn: 700, draw: 1 }), ygo: 2 };
CARDS.t_banish = { id: 't_banish', name: 'T Banish', kind: 'spell', sub: 'normal', text: '', effect: fx({ target: { who: 'opp', faceUp: true, type: 'Beast' }, do: 'banish' }), ygo: 3 };

test('a template can destroy only your own Spells/Traps (all + who:me)', () => {
  const s = board(), me = s.turnPlayer;
  const mine = testing.place(s, me, 'mirror_force', 'sz', { faceUp: false, setTurn: 0 }), theirs = testing.place(s, 1 - me, 'mirror_force', 'sz', { faceUp: false, setTurn: 0 });
  activate(s, testing.place(s, me, 't_storm', 'hand'));
  assert.equal(s.cards[mine].loc, 'gy'); assert.equal(s.cards[theirs].loc, 'sz');
});
test('a template can combine pieces (burn + draw) and is not activatable without enough cards', () => {
  const s = board(), me = s.turnPlayer;
  const hand = s.players[me].hand.length;
  activate(s, testing.place(s, me, 't_bolt', 'hand'));
  assert.equal(s.players[1 - me].lp, 7300); assert.equal(s.players[me].hand.length, hand + 1);
  const t = board(); t.players[t.turnPlayer].deck.length = 0;
  const c = testing.place(t, t.turnPlayer, 't_bolt', 'hand');
  assert.ok(!legalActions(t).some((a) => a.type === 'activate' && a.uid === c), 'cannot draw from an empty Deck');
});
test('selectors filter by side, face-up and type, and the target must exist', () => {
  const s = board(), me = s.turnPlayer, op = 1 - me;
  const spell = testing.place(s, me, 't_banish', 'hand');
  assert.ok(!legalActions(s).some((a) => a.type === 'activate' && a.uid === spell), 'no target yet');
  const down = testing.place(s, op, 'silver_fang', 'mz', { faceUp: false, pos: 'def' });
  const dragon = testing.place(s, op, 'curse_of_dragon', 'mz', { faceUp: true });
  const beast = testing.place(s, op, 'silver_fang', 'mz', { faceUp: true });
  const opts = legalActions(s).filter((a) => a.type === 'activate' && a.uid === spell).map((a) => a.target);
  assert.deepEqual(opts, [beast], 'only the face-up Beast');
  activate(s, spell, beast);
  assert.equal(s.cards[beast].loc, 'banish'); assert.equal(s.cards[dragon].loc, 'mz'); assert.equal(s.cards[down].loc, 'mz');
});
test('most of the simple cards are templates now', () => {
  const plain = ['pot_of_greed', 'raigeki', 'mirror_force', 'trap_hole', 'forest', 'beast_fangs', 'man_eater_bug'];
  for (const k of plain) assert.ok(typeof CARDS[k].effect.resolve === 'function' && CARDS[k].effect.canActivate, k);
});
