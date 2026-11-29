// Tests for tribute summon selection logic and engine tribute variants.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuel, legalActions, apply, testing } from '../js/duel_engine.js';

const board = () => {
  const s = createDuel({
    decks: [Array(20).fill('silver_fang'), Array(20).fill('silver_fang')],
    shuffleDecks: false,
  });
  testing.clearHand(s, 0);
  testing.clearHand(s, 1);
  return s;
};

test('tribute selection: 1 tribute needed with 2 monsters on field gives independent choices', () => {
  const s = board();
  const p = s.turnPlayer;
  const m1 = testing.place(s, p, 'silver_fang', 'mz', { faceUp: true });
  const m2 = testing.place(s, p, 'celtic_guardian', 'mz', { faceUp: true });
  const skull = testing.place(s, p, 'summoned_skull', 'hand'); // Level 6, needs 1 tribute

  const summons = legalActions(s).filter((a) => a.type === 'summon' && a.uid === skull);
  assert.equal(summons.length, 2, 'two distinct tribute options');
  assert.ok(summons.some((a) => a.tributes.length === 1 && a.tributes[0] === m1));
  assert.ok(summons.some((a) => a.tributes.length === 1 && a.tributes[0] === m2));

  // Sacrificing m2 leaves m1 on the field
  const actM2 = summons.find((a) => a.tributes[0] === m2);
  const r = apply(s, actM2);
  assert.equal(r.error, undefined);
  assert.equal(s.cards[m2].loc, 'gy', 'm2 was tributed');
  assert.equal(s.cards[m1].loc, 'mz', 'm1 is still on the field');
  assert.equal(s.cards[skull].loc, 'mz', 'Summoned Skull is on the field');
});

test('tribute selection: 2 tributes needed with 3 monsters on field gives combinations of 2', () => {
  const s = board();
  const p = s.turnPlayer;
  const m1 = testing.place(s, p, 'silver_fang', 'mz', { faceUp: true });
  const m2 = testing.place(s, p, 'celtic_guardian', 'mz', { faceUp: true });
  const m3 = testing.place(s, p, 'battle_ox', 'mz', { faceUp: true });
  const bewd = testing.place(s, p, 'blue_eyes_white_dragon', 'hand'); // Level 8, needs 2 tributes

  const summons = legalActions(s).filter((a) => a.type === 'summon' && a.uid === bewd);
  assert.equal(summons.length, 3, '3 combinations of 2 from 3 monsters');

  // Choose to tribute m1 and m3, preserving m2
  const act = summons.find((a) => a.tributes.includes(m1) && a.tributes.includes(m3));
  assert.ok(act, 'variant with m1 and m3 exists');
  const r = apply(s, act);
  assert.equal(r.error, undefined);
  assert.equal(s.cards[m1].loc, 'gy', 'm1 tributed');
  assert.equal(s.cards[m3].loc, 'gy', 'm3 tributed');
  assert.equal(s.cards[m2].loc, 'mz', 'm2 remains untouched on field');
  assert.equal(s.cards[bewd].loc, 'mz', 'Blue-Eyes summoned');
});

test('tribute selection: Tribute Set requires tributes', () => {
  const s = board();
  const p = s.turnPlayer;
  const m1 = testing.place(s, p, 'silver_fang', 'mz', { faceUp: true });
  const skull = testing.place(s, p, 'summoned_skull', 'hand');

  const sets = legalActions(s).filter((a) => a.type === 'set' && a.uid === skull);
  assert.equal(sets.length, 1);
  assert.deepEqual(sets[0].tributes, [m1]);

  const r = apply(s, sets[0]);
  assert.equal(r.error, undefined);
  assert.equal(s.cards[m1].loc, 'gy');
  assert.equal(s.cards[skull].loc, 'mz');
  assert.equal(s.cards[skull].faceUp, false);
});

test('UI tribute selection state machine logic: need > 0 always prompts even if vs.length === 1', () => {
  // Simulate the UI state machine
  const simulatePickVariant = (vs) => {
    let submitted = null;
    let mode = null;
    const need = vs[0].tributes ? vs[0].tributes.length : 0;
    if (need > 0) {
      mode = {
        kind: 'tribute',
        uid: vs[0].uid,
        variants: vs,
        need,
        chosen: [],
        options: [...new Set(vs.flatMap((v) => v.tributes))],
      };
      return { mode, submitted };
    }
    if (vs.length === 1) {
      submitted = vs[0];
      return { mode, submitted };
    }
    return { mode, submitted };
  };

  const simulateTapCard = (mode, uid) => {
    if (!mode.options.includes(uid)) return { mode, submitted: null };
    const i = mode.chosen.indexOf(uid);
    if (i >= 0) mode.chosen.splice(i, 1);
    else mode.chosen.push(uid);

    if (mode.chosen.length === mode.need) {
      const want = [...mode.chosen].sort((a, b) => a - b).join();
      const v = mode.variants.find((x) => [...x.tributes].sort((a, b) => a - b).join() === want);
      if (v) return { mode: null, submitted: v };
      mode.chosen.pop();
    }
    return { mode, submitted: null };
  };

  // Case 1: 1 monster on field, need 1 tribute (vs.length === 1)
  const vs1 = [{ type: 'summon', uid: 10, tributes: [1] }];
  const res1 = simulatePickVariant(vs1);
  assert.equal(res1.submitted, null, 'must NOT auto-submit when vs.length === 1 if need > 0');
  assert.ok(res1.mode && res1.mode.kind === 'tribute', 'enters tribute mode');
  assert.equal(res1.mode.need, 1);
  assert.deepEqual(res1.mode.options, [1]);

  // Tap tribute monster 1 -> submits
  const tap1 = simulateTapCard(res1.mode, 1);
  assert.deepEqual(tap1.submitted, vs1[0], 'submits action after player chooses tribute');

  // Case 2: 2 monsters on field, need 2 tributes (vs.length === 1)
  const vs2 = [{ type: 'summon', uid: 20, tributes: [1, 2] }];
  const res2 = simulatePickVariant(vs2);
  assert.equal(res2.submitted, null, 'must NOT auto-submit 2-tribute summon');
  assert.ok(res2.mode && res2.mode.kind === 'tribute');
  assert.equal(res2.mode.need, 2);

  // Tap 1 -> chosen has [1], not submitted yet
  const tap2a = simulateTapCard(res2.mode, 1);
  assert.equal(tap2a.submitted, null);
  assert.deepEqual(tap2a.mode.chosen, [1]);

  // Tap 1 again -> toggles off (unselects)
  const tap2b = simulateTapCard(tap2a.mode, 1);
  assert.equal(tap2b.submitted, null);
  assert.deepEqual(tap2b.mode.chosen, [], 'unselected');

  // Tap 1 then tap 2 -> submitted
  simulateTapCard(res2.mode, 1);
  const tap2c = simulateTapCard(res2.mode, 2);
  assert.deepEqual(tap2c.submitted, vs2[0], 'submits 2-tribute summon after both are chosen');

  // Case 3: Level 4 monster (need === 0, vs.length === 1) -> submits immediately
  const vsNormal = [{ type: 'summon', uid: 30, tributes: [] }];
  const resNormal = simulatePickVariant(vsNormal);
  assert.deepEqual(resNormal.submitted, vsNormal[0], 'normal summon without tributes submits directly');
  assert.equal(resNormal.mode, null);
});
