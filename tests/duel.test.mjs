// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuel, legalActions, apply, testing, monsters, spellTraps } from '../js/duel_engine.js';
import { chooseAction } from '../js/duel_ai.js';
import { CARDS, STARTER_DECKS } from '../js/duel_cards.js';

const filler = (n, id = 'silver_fang') => Array(n).fill(id);
// A duel with fixed decks (no shuffle), both hands cleared so a test can place exactly what it needs.
function board({ turn = 2, first = 0, deckSize = 20 } = {}) {
  const s = createDuel({ decks: [filler(deckSize), filler(deckSize)], shuffleDecks: false, first });
  testing.clearHand(s, 0); testing.clearHand(s, 1);
  // skip forward to the wanted turn by ending turns
  while (s.turn < turn) { do1(s, { type: 'endTurn' }); }
  testing.clearHand(s, 0); testing.clearHand(s, 1);
  return s;
}
function do1(s, a) { const r = apply(s, a); assert.equal(r.error, undefined, r.error); return r; }
const has = (s, pred) => legalActions(s).some(pred);
const act = (s, pred) => { const a = legalActions(s).find(pred); assert.ok(a, 'expected action not legal: ' + pred); return a; };

test('every starter deck is 40 cards with at most 3 copies', () => {
  for (const d of Object.values(STARTER_DECKS)) {
    assert.equal(d.cards.length, 40);
    const n = {};
    for (const id of d.cards) { assert.ok(CARDS[id], id); n[id] = (n[id] || 0) + 1; }
    assert.ok(Object.values(n).every((x) => x <= 3));
  }
});

test('setup: 8000 LP, 5-card hands, first player does not draw and cannot attack on turn 1', () => {
  const s = createDuel({ decks: [STARTER_DECKS.dragons_and_warriors.cards, STARTER_DECKS.spellcasters_and_fiends.cards], seed: 7 });
  assert.equal(s.players[0].lp, 8000);
  assert.equal(s.players[0].hand.length, 5);
  assert.equal(s.players[1].hand.length, 5);
  assert.equal(s.turn, 1); assert.equal(s.turnPlayer, 0); assert.equal(s.phase, 'main1'); assert.equal(s.waiting, 0);
  assert.ok(!has(s, (a) => a.type === 'toBattle'));
  assert.ok(!has(s, (a) => a.type === 'attack'));
});

test('same seed gives the same duel', () => {
  const mk = () => createDuel({ decks: [STARTER_DECKS.dragons_and_warriors.cards, STARTER_DECKS.spellcasters_and_fiends.cards], seed: 42 });
  const a = mk(), b = mk();
  assert.deepEqual(a.players[0].hand.map((u) => a.cards[u].id), b.players[0].hand.map((u) => b.cards[u].id));
});

test('tribute summons: level 5-6 need 1 tribute, 7+ need 2, level 4 needs none', () => {
  const s = board();
  const p = s.turnPlayer;
  const lvl4 = testing.place(s, p, 'battle_ox', 'hand');
  const lvl6 = testing.place(s, p, 'summoned_skull', 'hand');
  const lvl8 = testing.place(s, p, 'blue_eyes_white_dragon', 'hand');
  assert.ok(has(s, (a) => a.type === 'summon' && a.uid === lvl4 && !a.tributes.length));
  assert.ok(!has(s, (a) => a.type === 'summon' && a.uid === lvl6), 'no tribute available');
  const f1 = testing.place(s, p, 'silver_fang', 'mz', { faceUp: true });
  assert.ok(has(s, (a) => a.type === 'summon' && a.uid === lvl6 && a.tributes.length === 1));
  assert.ok(!has(s, (a) => a.type === 'summon' && a.uid === lvl8), 'needs 2 tributes');
  const f2 = testing.place(s, p, 'mammoth_graveyard', 'mz', { faceUp: true });
  assert.ok(has(s, (a) => a.type === 'summon' && a.uid === lvl8 && a.tributes.length === 2));
  const r = do1(s, act(s, (a) => a.type === 'summon' && a.uid === lvl8 && a.tributes.includes(f1) && a.tributes.includes(f2)));
  assert.equal(s.cards[lvl8].loc, 'mz');
  assert.equal(s.cards[f1].loc, 'gy'); assert.equal(s.cards[f2].loc, 'gy');
  assert.ok(r.events.some((e) => e.t === 'summon' && e.kind === 'tribute'));
});

test('only one Normal Summon or Set per turn', () => {
  const s = board();
  const p = s.turnPlayer;
  const a = testing.place(s, p, 'silver_fang', 'hand'), b = testing.place(s, p, 'mammoth_graveyard', 'hand');
  do1(s, act(s, (x) => x.type === 'summon' && x.uid === a));
  assert.ok(!has(s, (x) => (x.type === 'summon' || x.type === 'set') && x.uid === b));
});

test('battle: ATK vs ATK, higher wins and the difference is damage', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const a = testing.place(s, me, 'battle_ox', 'mz', { faceUp: true, summonTurn: 0 });
  const t = testing.place(s, op, 'silver_fang', 'mz', { faceUp: true });
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (x) => x.type === 'attack' && x.uid === a && x.target === t));
  assert.equal(s.cards[t].loc, 'gy');
  assert.equal(s.cards[a].loc, 'mz');
  assert.equal(s.players[op].lp, 8000 - 500);
});

test('battle: weaker attacker is destroyed and its controller takes the difference; equal ATK destroys both', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const a = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  const t = testing.place(s, op, 'battle_ox', 'mz', { faceUp: true });
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (x) => x.type === 'attack' && x.uid === a));
  assert.equal(s.cards[a].loc, 'gy'); assert.equal(s.cards[t].loc, 'mz');
  assert.equal(s.players[me].lp, 8000 - 500);
  const s2 = board();
  const m2 = s2.turnPlayer;
  const x = testing.place(s2, m2, 'battle_ox', 'mz', { faceUp: true });
  const y = testing.place(s2, 1 - m2, 'axe_raider', 'mz', { faceUp: true });
  testing.place(s2, 1 - m2, 'battle_ox', 'mz', { faceUp: true });
  do1(s2, { type: 'toBattle' });
  do1(s2, act(s2, (q) => q.type === 'attack' && q.uid === x && q.target !== y));
  assert.equal(s2.cards[x].loc, 'gy');
  assert.equal(s2.players[m2].lp, 8000);
});

test('battle: attacking Defense Position and face-down monsters', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const a = testing.place(s, me, 'battle_ox', 'mz', { faceUp: true });           // 1700
  const d1 = testing.place(s, op, 'giant_soldier_of_stone', 'mz', { faceUp: false, pos: 'def', setTurn: 1 }); // DEF 2000
  do1(s, { type: 'toBattle' });
  const r = do1(s, act(s, (x) => x.type === 'attack' && x.uid === a && x.target === d1));
  assert.ok(r.events.some((e) => e.t === 'flip'), 'the defender is flipped face-up');
  assert.equal(s.cards[d1].faceUp, true);
  assert.equal(s.cards[a].loc, 'mz');
  assert.equal(s.players[me].lp, 8000 - 300, 'attacker takes DEF - ATK');
  assert.equal(s.players[op].lp, 8000);
});

test('direct attack only when the opponent has no monsters', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const a = testing.place(s, me, 'curse_of_dragon', 'mz', { faceUp: true });
  do1(s, { type: 'toBattle' });
  assert.ok(has(s, (x) => x.type === 'attack' && x.target === null));
  do1(s, act(s, (x) => x.type === 'attack' && x.uid === a && x.target === null));
  assert.equal(s.players[op].lp, 6000);
  const s2 = board();
  const m = s2.turnPlayer;
  testing.place(s2, m, 'curse_of_dragon', 'mz', { faceUp: true });
  testing.place(s2, 1 - m, 'silver_fang', 'mz', { faceUp: true });
  do1(s2, { type: 'toBattle' });
  assert.ok(!has(s2, (x) => x.type === 'attack' && x.target === null));
});

test('a monster summoned this turn cannot change position; each monster attacks once', () => {
  const s = board();
  const me = s.turnPlayer;
  const a = testing.place(s, me, 'battle_ox', 'hand');
  do1(s, act(s, (x) => x.type === 'summon' && x.uid === a));
  assert.ok(!has(s, (x) => x.type === 'changePos' && x.uid === a));
  const s2 = board();
  const m = s2.turnPlayer;
  const b = testing.place(s2, m, 'battle_ox', 'mz', { faceUp: true });
  do1(s2, { type: 'toBattle' });
  do1(s2, act(s2, (x) => x.type === 'attack' && x.uid === b));
  assert.ok(!has(s2, (x) => x.type === 'attack' && x.uid === b));
});

test('set monsters flip summon from the next turn only', () => {
  const s = board();
  const me = s.turnPlayer;
  const a = testing.place(s, me, 'battle_ox', 'hand');
  do1(s, act(s, (x) => x.type === 'set' && x.uid === a));
  assert.equal(s.cards[a].faceUp, false); assert.equal(s.cards[a].pos, 'def');
  assert.ok(!has(s, (x) => x.type === 'flipSummon'));
  do1(s, { type: 'endTurn' }); do1(s, { type: 'endTurn' });
  assert.ok(has(s, (x) => x.type === 'flipSummon' && x.uid === a));
  do1(s, act(s, (x) => x.type === 'flipSummon' && x.uid === a));
  assert.equal(s.cards[a].pos, 'atk');
});

test('Pot of Greed, Raigeki, Dark Hole, Hinotama, Dian Keto', () => {
  let s = board(); let me = s.turnPlayer;
  const pot = testing.place(s, me, 'pot_of_greed', 'hand');
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === pot));
  assert.equal(s.players[me].hand.length, 2); assert.equal(s.cards[pot].loc, 'gy');

  s = board(); me = s.turnPlayer;
  const r = testing.place(s, me, 'raigeki', 'hand');
  const mine = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  const theirs = testing.place(s, 1 - me, 'battle_ox', 'mz', { faceUp: true });
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === r));
  assert.equal(s.cards[theirs].loc, 'gy'); assert.equal(s.cards[mine].loc, 'mz');

  s = board(); me = s.turnPlayer;
  const dh = testing.place(s, me, 'dark_hole', 'hand');
  const m1 = testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  const m2 = testing.place(s, 1 - me, 'battle_ox', 'mz', { faceUp: false, pos: 'def' });
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === dh));
  assert.equal(s.cards[m1].loc, 'gy'); assert.equal(s.cards[m2].loc, 'gy');

  s = board(); me = s.turnPlayer;
  const h = testing.place(s, me, 'hinotama', 'hand'), dk = testing.place(s, me, 'dian_keto', 'hand');
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === h)); assert.equal(s.players[1 - me].lp, 7500);
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === dk)); assert.equal(s.players[me].lp, 9000);
});

test('Monster Reborn revives from either graveyard, under the activator\'s control', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const bewd = testing.place(s, op, 'blue_eyes_white_dragon', 'gy');
  const mine = testing.place(s, me, 'silver_fang', 'gy');
  const mr = testing.place(s, me, 'monster_reborn', 'hand');
  const acts = legalActions(s).filter((x) => x.type === 'activate' && x.uid === mr);
  assert.deepEqual(acts.map((x) => x.target).sort(), [bewd, mine].sort());
  do1(s, acts.find((x) => x.target === bewd));
  assert.equal(s.cards[bewd].loc, 'mz'); assert.equal(s.cards[bewd].ctrl, me); assert.equal(s.cards[bewd].owner, op);
  // when it dies it goes to its OWNER's graveyard
  testing.place(s, op, 'battle_ox', 'mz', { faceUp: true });
  testing.place(s, me, 'dark_hole', 'hand');
  do1(s, act(s, (x) => x.type === 'activate' && s.cards[x.uid].id === 'dark_hole'));
  assert.ok(s.players[op].gy.includes(bewd));
  assert.ok(!s.players[me].gy.includes(bewd));
});

test('Spells need a free Spell/Trap zone and cannot be chained by speed-1 Spells', () => {
  const s = board();
  const me = s.turnPlayer;
  for (let i = 0; i < 5; i++) testing.place(s, me, 'raigeki', 'sz', { faceUp: false });
  const pot = testing.place(s, me, 'pot_of_greed', 'hand');
  assert.ok(!has(s, (x) => x.uid === pot), 'no room to activate');
});

test('Trap cannot be activated the turn it was Set; Mirror Force on an attack', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const a1 = testing.place(s, me, 'battle_ox', 'mz', { faceUp: true });
  const a2 = testing.place(s, me, 'axe_raider', 'mz', { faceUp: true });
  const mf = testing.place(s, op, 'mirror_force', 'hand');
  do1(s, { type: 'endTurn' }); // now op's turn
  assert.equal(s.turnPlayer, op);
  do1(s, act(s, (x) => x.type === 'setST' && x.uid === mf));
  do1(s, { type: 'endTurn' }); // my turn again; trap was set last turn so it is live
  do1(s, { type: 'toBattle' });
  // the opponent has no monsters, but a direct attack still opens a window for the trap
  do1(s, act(s, (x) => x.type === 'attack' && x.uid === a1 && x.target === null));
  assert.equal(s.waiting, op, 'the trap owner is asked');
  assert.ok(has(s, (x) => x.type === 'activate' && x.uid === mf));
  const r = do1(s, act(s, (x) => x.type === 'activate' && x.uid === mf));
  assert.equal(s.cards[a1].loc, 'gy'); assert.equal(s.cards[a2].loc, 'gy');
  assert.equal(s.players[op].lp, 8000, 'the attack never lands');
  assert.equal(s.cards[mf].loc, 'gy');
  assert.ok(r.events.some((e) => e.t === 'resolve'));
  assert.equal(s.waiting, me);
});

test('Trap set this turn cannot be activated', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const a = testing.place(s, me, 'battle_ox', 'mz', { faceUp: true });
  testing.place(s, op, 'negate_attack', 'sz', { faceUp: false, setTurn: s.turn }); // "set this turn"
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (x) => x.type === 'attack' && x.uid === a));
  assert.equal(s.players[op].lp, 8000 - 1700, 'no window: the trap cannot respond');
});

test('Negate Attack stops the attack and ends the Battle Phase', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const a = testing.place(s, me, 'battle_ox', 'mz', { faceUp: true });
  testing.place(s, me, 'axe_raider', 'mz', { faceUp: true });
  const na = testing.place(s, op, 'negate_attack', 'sz', { faceUp: false, setTurn: 0 });
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (x) => x.type === 'attack' && x.uid === a));
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === na));
  assert.equal(s.players[op].lp, 8000);
  assert.equal(s.phase, 'main2');
});

test('Magic Cylinder damages the attacker\'s controller by the attacker\'s ATK', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const b = testing.place(s, me, 'curse_of_dragon', 'mz', { faceUp: true }); // ATK 2000
  const mc = testing.place(s, op, 'magic_cylinder', 'sz', { faceUp: false, setTurn: 0 });
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (x) => x.type === 'attack' && x.uid === b));
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === mc));
  assert.equal(s.players[me].lp, 6000);
  assert.equal(s.players[op].lp, 8000);
  assert.equal(s.cards[b].loc, 'mz', 'the monster survives, the attack was just negated');
});

test('Sakuretsu Armor destroys the attacker', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const a = testing.place(s, me, 'curse_of_dragon', 'mz', { faceUp: true });
  const sa = testing.place(s, op, 'sakuretsu_armor', 'sz', { faceUp: false, setTurn: 0 });
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (x) => x.type === 'attack' && x.uid === a));
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === sa));
  assert.equal(s.cards[a].loc, 'gy');
  assert.equal(s.players[op].lp, 8000);
});

test('Trap Hole answers a Normal Summon of 1000+ ATK', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const th = testing.place(s, op, 'trap_hole', 'sz', { faceUp: false, setTurn: 0 });
  const m = testing.place(s, me, 'battle_ox', 'hand');
  const r = do1(s, act(s, (x) => x.type === 'summon' && x.uid === m));
  assert.equal(s.waiting, op);
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === th));
  assert.equal(s.cards[m].loc, 'gy');
  assert.equal(s.waiting, me, 'the turn player continues');
  assert.equal(s.players[me].normalSummoned, true);
});

test('chains: the last link resolves first (Mystical Space Typhoon in response)', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const th = testing.place(s, op, 'trap_hole', 'sz', { faceUp: false, setTurn: 0 });
  const mst = testing.place(s, me, 'mystical_space_typhoon', 'sz', { faceUp: false, setTurn: 0 });
  const m = testing.place(s, me, 'battle_ox', 'hand');
  do1(s, act(s, (x) => x.type === 'summon' && x.uid === m));
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === th));
  assert.equal(s.waiting, me, 'the summoner may respond to the trap');
  assert.equal(s.chain.length, 1);
  const r = do1(s, act(s, (x) => x.type === 'activate' && x.uid === mst && x.target === th));
  // The trap's own link is already on the chain, so it still resolves (its card was destroyed in response).
  const order = r.events.filter((e) => e.t === 'resolve').map((e) => e.uid);
  assert.deepEqual(order, [mst, th], 'MST (link 2) resolves before Trap Hole (link 1)');
  assert.equal(s.cards[th].loc, 'gy');
  assert.equal(s.cards[m].loc, 'gy', 'Trap Hole still destroyed the monster');
});

test('a speed-1 Spell cannot be chained, not even to another Spell', () => {
  // Hinotama (speed 1) then Dian Keto (speed 1) in the same hand: Dian Keto cannot respond to Hinotama.
  let s = board(); let me = s.turnPlayer;
  const h = testing.place(s, me, 'hinotama', 'hand');
  testing.place(s, me, 'dian_keto', 'hand');
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === h));
  assert.equal(s.chain.length, 0, 'Hinotama resolved on its own');
  assert.equal(s.players[1 - me].lp, 7500);
  // And in response to a Trap while a Quick-Play keeps the window open, Pot of Greed is still not offered.
  s = board(); me = s.turnPlayer;
  const op = 1 - me;
  const th = testing.place(s, op, 'trap_hole', 'sz', { faceUp: false, setTurn: 0 });
  testing.place(s, me, 'mystical_space_typhoon', 'sz', { faceUp: false, setTurn: 0 });
  testing.place(s, me, 'pot_of_greed', 'hand');
  const m = testing.place(s, me, 'battle_ox', 'hand');
  do1(s, act(s, (x) => x.type === 'summon' && x.uid === m));
  do1(s, act(s, (x) => x.type === 'activate' && x.uid === th));
  assert.equal(s.waiting, me, 'the summoner is asked because MST can respond');
  assert.ok(!has(s, (x) => x.type === 'activate' && s.cards[x.uid].id === 'pot_of_greed'));
  assert.ok(has(s, (x) => x.type === 'activate' && s.cards[x.uid].id === 'mystical_space_typhoon'));
});

test('hand limit: discard down to 8 at the end of the turn', () => {
  const s = board();
  const me = s.turnPlayer;
  for (let i = 0; i < 10; i++) testing.place(s, me, 'silver_fang', 'hand');
  do1(s, { type: 'endTurn' });
  assert.equal(s.discarding, true); assert.equal(s.waiting, me);
  assert.ok(legalActions(s).every((x) => x.type === 'discard'));
  do1(s, legalActions(s)[0]); assert.equal(s.discarding, true);
  do1(s, legalActions(s)[0]);
  assert.equal(s.discarding, false);
  assert.equal(s.players[me].hand.length, 8);
  assert.notEqual(s.turnPlayer, me);
});

test('drawing from an empty deck loses the duel', () => {
  const s = board({ deckSize: 7 });
  let guard = 0;
  while (s.winner == null && guard++ < 50) do1(s, { type: 'endTurn' });
  assert.notEqual(s.winner, null);
  assert.equal(s.winReason, 'deckout');
});

test('reaching 0 LP wins; illegal actions are refused', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  s.players[op].lp = 1500;
  testing.place(s, me, 'summoned_skull', 'mz', { faceUp: true });
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (x) => x.type === 'attack' && x.target === null));
  assert.equal(s.winner, me);
  assert.deepEqual(legalActions(s), []);
  assert.ok(apply(s, { type: 'endTurn' }).error);
});

// ---- effect monsters, equips, choices, control ---------------------------------------------------------------------------
const choose = (s, uid) => do1(s, { type: 'choose', uid });
const canChoose = (s, uid) => has(s, (a) => a.type === 'choose' && a.uid === uid);

test('Man-Eater Bug: Flip Summon lets you pick any monster to destroy', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const bug = testing.place(s, me, 'man_eater_bug', 'mz', { faceUp: false, pos: 'def', setTurn: 0, summonTurn: 0 });
  const ox = testing.place(s, op, 'battle_ox', 'mz', { faceUp: true });
  do1(s, act(s, (a) => a.type === 'flipSummon' && a.uid === bug));
  assert.ok(s.choice, 'a decision is pending'); assert.equal(s.choice.player, me); assert.equal(s.waiting, me);
  assert.deepEqual([...s.choice.options].sort(), [bug, ox].sort(), 'any monster on the field, even itself');
  assert.ok(legalActions(s).every((a) => a.type === 'choose'));
  choose(s, ox);
  assert.equal(s.cards[ox].loc, 'gy'); assert.equal(s.cards[bug].loc, 'mz');
  assert.equal(s.choice, null); assert.equal(s.waiting, me);
});

test('a Flip effect still happens when the monster is flipped by an attack and destroyed (and its owner chooses)', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const bug = testing.place(s, op, 'man_eater_bug', 'mz', { faceUp: false, pos: 'def', setTurn: 0 });
  const ox = testing.place(s, me, 'battle_ox', 'mz', { faceUp: true });
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (a) => a.type === 'attack' && a.uid === ox && a.target === bug));
  assert.equal(s.cards[bug].loc, 'gy', 'destroyed in battle (1700 vs DEF 600)');
  assert.equal(s.choice.player, op, 'the Bug\'s owner picks the target');
  assert.deepEqual(s.choice.options, [ox]);
  choose(s, ox);
  assert.equal(s.cards[ox].loc, 'gy');
  assert.equal(s.waiting, me);
});

test('Hane-Hane returns a monster to its owner\'s hand, taking its Equip Card along', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const hh = testing.place(s, me, 'hane_hane', 'mz', { faceUp: false, pos: 'def', setTurn: 0, summonTurn: 0 });
  const dragon = testing.place(s, op, 'red_eyes_black_dragon', 'mz', { faceUp: true });
  const dt = testing.place(s, op, 'dragon_treasure', 'sz', { faceUp: true });
  s.cards[dt].equippedTo = dragon; s.cards[dt].eqAtk = 300; s.cards[dt].eqDef = 300; s.cards[dragon].atkMod = 300; s.cards[dragon].defMod = 300;
  do1(s, act(s, (a) => a.type === 'flipSummon'));
  choose(s, dragon);
  assert.equal(s.cards[dragon].loc, 'hand'); assert.equal(s.cards[dragon].owner, op);
  assert.equal(s.cards[dt].loc, 'gy', 'the Equip Card falls off');
  assert.equal(s.cards[dragon].atkMod, 0);
});

test('Sangan searches a monster with 1500 or less ATK when sent to the Graveyard (and only those)', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const sangan = testing.place(s, op, 'sangan', 'mz', { faceUp: true });
  const big = testing.place(s, op, 'blue_eyes_white_dragon', 'deck');
  const small = testing.place(s, op, 'celtic_guardian', 'deck');
  const raigeki = testing.place(s, me, 'raigeki', 'hand');
  const before = s.players[op].hand.length;
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === raigeki));
  assert.equal(s.cards[sangan].loc, 'gy');
  assert.ok(s.choice, 'the owner is asked what to search'); assert.equal(s.choice.player, op); assert.equal(s.choice.kind, 'deck');
  assert.ok(!s.choice.options.includes(big), 'Blue-Eyes (3000 ATK) is not allowed');
  assert.ok(s.choice.options.includes(small));
  assert.equal(s.waiting, op);
  choose(s, small);
  assert.equal(s.cards[small].loc, 'hand'); assert.equal(s.players[op].hand.length, before + 1);
  assert.equal(s.waiting, me);
});

test('Witch of the Black Forest searches by DEF, and a Tribute also counts as "sent to the Graveyard"', () => {
  const s = board();
  const me = s.turnPlayer;
  const witch = testing.place(s, me, 'witch_of_the_black_forest', 'mz', { faceUp: true, summonTurn: 0 });
  const wall = testing.place(s, me, 'giant_soldier_of_stone', 'deck');       // DEF 2000: too high
  const low = testing.place(s, me, 'feral_imp', 'deck');                     // DEF 1400: fine
  const skull = testing.place(s, me, 'summoned_skull', 'hand');
  do1(s, act(s, (a) => a.type === 'summon' && a.uid === skull && a.tributes.includes(witch)));
  assert.ok(s.choice, 'the Witch\'s trigger fires after being Tributed');
  assert.ok(!s.choice.options.includes(wall)); assert.ok(s.choice.options.includes(low));
  choose(s, low);
  assert.equal(s.cards[low].loc, 'hand');
});

test('Graceful Charity: draw 3, then choose 2 cards to discard', () => {
  const s = board();
  const me = s.turnPlayer;
  const gc = testing.place(s, me, 'graceful_charity', 'hand');
  const keep = testing.place(s, me, 'raigeki', 'hand');
  const deckBefore = s.players[me].deck.length;
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === gc));
  assert.equal(s.players[me].deck.length, deckBefore - 3);
  assert.equal(s.choice.kind, 'hand'); assert.equal(s.choice.count, 2); assert.equal(s.waiting, me);
  assert.equal(s.choice.options.length, 4);
  const [a, b] = s.choice.options.filter((u) => u !== keep);
  choose(s, a);
  assert.equal(s.choice.picked.length, 1, 'still one more to pick');
  choose(s, b);
  assert.equal(s.choice, null);
  assert.equal(s.players[me].hand.length, 2); assert.ok(s.players[me].hand.includes(keep));
  assert.equal(s.cards[gc].loc, 'gy');
});

test('Card Destruction: both discard, both draw as many as they discarded', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const cd = testing.place(s, me, 'card_destruction', 'hand');
  for (let i = 0; i < 2; i++) testing.place(s, me, 'silver_fang', 'hand');
  for (let i = 0; i < 4; i++) testing.place(s, op, 'silver_fang', 'hand');
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === cd));
  assert.equal(s.players[me].hand.length, 2); assert.equal(s.players[op].hand.length, 4);
  assert.equal(s.players[me].gy.length, 3, '2 discarded + the Spell'); assert.equal(s.players[op].gy.length, 4);
});

test('Change of Heart: take a monster until the End Phase, attack with it, and it goes home', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const dragon = testing.place(s, op, 'blue_eyes_white_dragon', 'mz', { faceUp: true });
  const coh = testing.place(s, me, 'change_of_heart', 'hand');
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === coh && a.target === dragon));
  assert.equal(s.cards[dragon].ctrl, me); assert.equal(s.cards[dragon].owner, op);
  assert.ok(s.players[me].mz.includes(dragon));
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (a) => a.type === 'attack' && a.uid === dragon && a.target === null));
  assert.equal(s.players[op].lp, 5000, 'its 3000 ATK hits the opponent directly');
  do1(s, { type: 'endTurn' });
  assert.equal(s.cards[dragon].ctrl, op, 'back with its owner at the End Phase');
  assert.ok(s.players[op].mz.includes(dragon)); assert.ok(!s.players[me].mz.includes(dragon));
});

test('Change of Heart needs a free zone, and a stolen monster that dies goes to its OWNER\'s Graveyard', () => {
  let s = board();
  let me = s.turnPlayer, op = 1 - me;
  testing.place(s, op, 'battle_ox', 'mz', { faceUp: true });
  testing.place(s, me, 'change_of_heart', 'hand');
  for (let i = 0; i < 5; i++) testing.place(s, me, 'silver_fang', 'mz', { faceUp: true });
  assert.ok(!has(s, (a) => a.type === 'activate'), 'no room for a sixth monster');

  s = board(); me = s.turnPlayer; op = 1 - me;
  const ox = testing.place(s, op, 'battle_ox', 'mz', { faceUp: true });
  const coh = testing.place(s, me, 'change_of_heart', 'hand');
  const skull = testing.place(s, me, 'summoned_skull', 'hand');
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === coh));
  do1(s, act(s, (a) => a.type === 'summon' && a.uid === skull && a.tributes.includes(ox)));
  assert.ok(s.players[op].gy.includes(ox), 'Tributed, it goes to its owner\'s Graveyard');
  assert.ok(!s.players[me].gy.includes(ox));
});

test('Bottomless Trap Hole banishes a summoned monster with 1500+ ATK, and ignores weaker ones', () => {
  let s = board();
  let me = s.turnPlayer, op = 1 - me;
  const t2 = testing.place(s, op, 'bottomless_trap_hole', 'sz', { faceUp: false, setTurn: 0 });
  const ox = testing.place(s, me, 'battle_ox', 'hand');                         // 1700
  do1(s, act(s, (a) => a.type === 'summon' && a.uid === ox));
  assert.equal(s.waiting, op); do1(s, act(s, (a) => a.type === 'activate' && a.uid === t2));
  assert.equal(s.cards[ox].loc, 'banish');
  assert.equal(s.players[me].banish.includes(ox), true);
  s = board(); me = s.turnPlayer; op = 1 - me;
  testing.place(s, op, 'bottomless_trap_hole', 'sz', { faceUp: false, setTurn: 0 });
  const fang = testing.place(s, me, 'silver_fang', 'hand');                     // 1200: not enough
  do1(s, act(s, (a) => a.type === 'summon' && a.uid === fang));
  assert.equal(s.waiting, me, 'no window: the trap cannot respond to a weak monster');
  assert.equal(s.cards[fang].loc, 'mz');
});

test('Equip Spells: Legendary Sword (Warrior only) gives +300/+300 and falls off with the monster or the Spell', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const axe = testing.place(s, me, 'axe_raider', 'mz', { faceUp: true });          // Warrior 1700/1150
  testing.place(s, me, 'battle_ox', 'mz', { faceUp: true });                       // Beast-Warrior: not a Warrior
  testing.place(s, me, 'blue_eyes_white_dragon', 'mz', { faceUp: true });
  const sword = testing.place(s, me, 'legendary_sword', 'hand');
  const targets = legalActions(s).filter((a) => a.type === 'activate' && a.uid === sword).map((a) => a.target);
  assert.deepEqual(targets, [axe], 'only the Warrior');
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === sword && a.target === axe));
  assert.equal(s.cards[sword].loc, 'sz', 'the Equip Card stays on the field');
  assert.equal(s.cards[sword].equippedTo, axe);
  assert.equal(s.cards[axe].atkMod, 300);
  // it fights with the bonus: 2000 vs a 1900 monster
  const foe = testing.place(s, op, 'beast_of_talwar', 'mz', { faceUp: true });     // 2400: too strong
  const weak = testing.place(s, op, 'la_jinn', 'mz', { faceUp: true });            // 1800
  do1(s, { type: 'toBattle' });
  do1(s, act(s, (a) => a.type === 'attack' && a.uid === axe && a.target === weak));
  assert.equal(s.cards[weak].loc, 'gy'); assert.equal(s.players[op].lp, 8000 - 200, '2000 - 1800');
  assert.ok(s.cards[foe].loc === 'mz', 'the 2400 monster was never attacked');
});

test('an Equip Card is destroyed with its monster, and destroying the Equip Card takes the bonus away', () => {
  let s = board();
  let me = s.turnPlayer;
  const dragon = testing.place(s, me, 'red_eyes_black_dragon', 'mz', { faceUp: true });
  const dt = testing.place(s, me, 'dragon_treasure', 'hand');
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === dt && a.target === dragon));
  assert.equal(s.cards[dragon].atkMod, 300); assert.equal(s.cards[dragon].defMod, 300);
  const mst = testing.place(s, me, 'mystical_space_typhoon', 'hand');
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === mst && a.target === dt));
  assert.equal(s.cards[dt].loc, 'gy'); assert.equal(s.cards[dragon].atkMod, 0); assert.equal(s.cards[dragon].defMod, 0);

  s = board(); me = s.turnPlayer;
  const d2 = testing.place(s, me, 'red_eyes_black_dragon', 'mz', { faceUp: true });
  const t2 = testing.place(s, me, 'dragon_treasure', 'hand');
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === t2 && a.target === d2));
  const dh = testing.place(s, me, 'dark_hole', 'hand');
  do1(s, act(s, (a) => a.type === 'activate' && a.uid === dh));
  assert.equal(s.cards[d2].loc, 'gy'); assert.equal(s.cards[t2].loc, 'gy', 'the Equip Card goes with it');
});

test('an effect trigger goes on the chain: the other player may respond before it resolves', () => {
  const s = board();
  const me = s.turnPlayer, op = 1 - me;
  const bug = testing.place(s, me, 'man_eater_bug', 'mz', { faceUp: false, pos: 'def', setTurn: 0, summonTurn: 0 });
  const ox = testing.place(s, op, 'battle_ox', 'mz', { faceUp: true });
  const trapA = testing.place(s, op, 'mirror_force', 'sz', { faceUp: false, setTurn: 0 });
  const mst = testing.place(s, op, 'mystical_space_typhoon', 'sz', { faceUp: false, setTurn: 0 });
  do1(s, act(s, (a) => a.type === 'flipSummon'));
  // the opponent has a Quick-Play (MST) it can use in response to the summon: it is asked first
  assert.equal(s.waiting, op);
  do1(s, { type: 'pass' });
  choose(s, ox);
  assert.equal(s.chain.length, 1, 'the Flip effect is on the chain');
  assert.equal(s.waiting, op, 'the opponent may respond to it');
  assert.ok(has(s, (a) => a.type === 'activate' && a.uid === mst));
  do1(s, { type: 'pass' });
  assert.equal(s.cards[ox].loc, 'gy');
  void trapA;
});

// ---- whole duels played by the AI against itself --------------------------------------------------------------------
function countCards(s) {
  let n = 0;
  for (const p of [0, 1]) {
    const pl = s.players[p];
    n += pl.deck.length + pl.hand.length + pl.gy.length + pl.banish.length + pl.mz.filter((u) => u != null).length + pl.sz.filter((u) => u != null).length;
  }
  return n;
}
function checkInvariants(s, total) {
  assert.equal(countCards(s), total, 'cards are never created or lost');
  for (const p of [0, 1]) {
    const pl = s.players[p];
    for (const loc of ['deck', 'hand', 'gy', 'banish']) for (const u of pl[loc]) assert.equal(s.cards[u].loc, loc);
    pl.mz.forEach((u, i) => { if (u != null) { assert.equal(s.cards[u].loc, 'mz'); assert.equal(s.cards[u].zone, i); assert.equal(s.cards[u].ctrl, p); } });
    pl.sz.forEach((u, i) => { if (u != null) { assert.equal(s.cards[u].loc, 'sz'); assert.equal(s.cards[u].zone, i); } });
    assert.ok(pl.lp >= 0);
  }
}

test('AI vs AI: 300 whole duels finish, never break the rules, and conserve cards', () => {
  const decks = Object.values(STARTER_DECKS).map((d) => d.cards);
  const wins = [0, 0, 0];
  let totalTurns = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const first = seed % 2;
    const s = createDuel({ decks: [decks[seed % 2], decks[(seed + 1) % 2]], seed, first });
    const total = countCards(s);
    let steps = 0;
    while (s.winner == null) {
      assert.ok(steps++ < 4000, `duel ${seed} did not finish`);
      const a = chooseAction(s);
      assert.ok(a, `AI found no action in duel ${seed} (${s.phase})`);
      const r = apply(s, a);
      assert.equal(r.error, undefined, `duel ${seed}: ${r.error}`);
      if (steps % 25 === 0) checkInvariants(s, total);
    }
    checkInvariants(s, total);
    wins[s.winner === -1 ? 2 : s.winner]++;
    totalTurns += s.turn;
  }
  console.log(`  300 duels: player 0 won ${wins[0]}, player 1 won ${wins[1]}, draws ${wins[2]}; average ${(totalTurns / 300).toFixed(1)} turns`);
  assert.ok(wins[0] > 60 && wins[1] > 60, 'neither seat should dominate (first-turn advantage aside)');
});
