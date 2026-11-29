// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CARDS } from '../js/duel_cards.js';
import { loadVanilla, presetDecks, THEMES, validateDeck, deckStats, parseDeckList, exportYdk, exportNames, DeckStore, cardsList, MAX_COPIES } from '../js/decklib.js';
import { createDuel, apply } from '../js/duel_engine.js';
import { chooseAction } from '../js/duel_ai.js';

const rows = JSON.parse(fs.readFileSync(new URL('../data/vanilla.json', import.meta.url), 'utf8'));
await loadVanilla(async () => rows);

test('every Normal Monster in data/vanilla.json is playable, and scripted cards keep their own entry', () => {
  assert.ok(rows.length > 600);
  for (const [ygo, name, level, atk, def, type, attr] of rows) {
    const key = cardsList().find((c) => c.ygo === ygo)?.id;
    assert.ok(key, `${name} is registered`);
    const c = CARDS[key];
    assert.equal(c.kind, 'monster'); assert.equal(c.atk, atk); assert.equal(c.def, def); assert.equal(c.level, level); assert.equal(c.type, type); assert.equal(c.attr, attr);
  }
  assert.equal(CARDS.blue_eyes_white_dragon.ygo, 89631139, 'Blue-Eyes is still the scripted entry (no duplicate)');
  assert.equal(cardsList().filter((c) => c.ygo === 89631139).length, 1);
});

test('every ready-made deck is legal: 40 cards, at most 3 copies, real cards, a hero', () => {
  const decks = presetDecks();
  assert.ok(decks.length >= 12);
  const ids = new Set();
  for (const d of decks) {
    assert.ok(!ids.has(d.id), 'unique id ' + d.id); ids.add(d.id);
    const v = validateDeck(d.cards);
    assert.ok(v.ok, `${d.name}: ${v.errors.join('; ')}`);
    assert.equal(d.cards.length, 40, d.name);
    assert.ok(CARDS[d.hero] && d.cards.includes(d.hero), `${d.name}: the hero card is in the deck`);
    const st = deckStats(d.cards);
    assert.ok(st.monsters >= 20 && st.monsters <= 30, `${d.name}: ${st.monsters} monsters`);
    assert.equal(st.spells + st.traps + st.monsters, 40);
  }
});

test('theme decks are really about their theme', () => {
  for (const t of THEMES) {
    const d = presetDecks().find((x) => x.id === 'theme:' + t.id);
    const mons = d.cards.filter((k) => CARDS[k].kind === 'monster');
    const on = mons.filter((k) => t.types.includes(CARDS[k].type)).length;
    assert.ok(on >= mons.length - 2, `${t.name}: ${on} of ${mons.length} monsters are ${t.types.join('/')}`);
  }
  assert.ok(presetDecks().find((d) => d.id === 'theme:dragons').cards.includes('dragon_treasure'), 'Dragons get their equip');
  assert.ok(presetDecks().find((d) => d.id === 'theme:warriors').cards.includes('legendary_sword'), 'Warriors get theirs');
});

test('validateDeck says what is wrong', () => {
  assert.ok(!validateDeck(['pot_of_greed']).ok);
  const four = Array(40).fill('battle_ox');
  assert.ok(validateDeck(four).errors.some((e) => e.includes(`at most ${MAX_COPIES}`)));
  assert.ok(validateDeck([...Array(39).fill('pot_of_greed'), 'nope']).errors.some((e) => e.includes('unknown')));
  assert.ok(!validateDeck(Array(61).fill('x')).ok);
});

test('import: a .ydk, a list with counts, and plain names; unknown cards are reported, not guessed', () => {
  const a = parseDeckList('#created by someone\n#main\n89631139\n89631139\n46986414\n99999999\n#extra\n11111111\n!side\n22222222\n');
  assert.deepEqual(a.cards, ['blue_eyes_white_dragon', 'blue_eyes_white_dragon', 'dark_magician']);
  assert.deepEqual(a.missing, ['99999999']);
  const b = parseDeckList('3 Dark Magician\nBlue-Eyes White Dragon x2\nPot of Greed\nMade-Up Card\n// a comment\n');
  assert.deepEqual(b.cards, ['dark_magician', 'dark_magician', 'dark_magician', 'blue_eyes_white_dragon', 'blue_eyes_white_dragon', 'pot_of_greed']);
  assert.deepEqual(b.missing, ['Made-Up Card']);
});

test('export then import gives the same deck back', () => {
  const d = presetDecks()[3];
  const sorted = (x) => [...x].sort();
  assert.deepEqual(sorted(parseDeckList(exportYdk(d.cards)).cards), sorted(d.cards));
  assert.deepEqual(sorted(parseDeckList(exportNames(d.cards)).cards), sorted(d.cards));
});

test('saved decks: save, edit, list, delete; broken storage never throws', () => {
  const mem = new Map();
  const store = new DeckStore({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) });
  const d = store.save({ name: 'My dragons', cards: presetDecks()[2].cards, hero: 'blue_eyes_white_dragon' });
  assert.ok(d.id.startsWith('user:'));
  assert.equal(store.list().length, 1);
  const again = store.save({ ...d, name: 'Renamed' });
  assert.equal(again.id, d.id); assert.equal(store.list().length, 1); assert.equal(store.list()[0].name, 'Renamed');
  store.remove(d.id);
  assert.equal(store.list().length, 0);
  const broken = new DeckStore({ getItem() { throw new Error('private window'); }, setItem() { throw new Error('private window'); } });
  assert.deepEqual(broken.list(), []); assert.doesNotThrow(() => broken.save({ name: 'x', cards: [] }));
  assert.deepEqual(new DeckStore(null).list(), []);
});

test('AI plays every theme deck against another to the end without breaking a rule or losing a card', () => {
  const decks = presetDecks();
  const count = (s) => [0, 1].reduce((n, p) => { const pl = s.players[p]; return n + pl.deck.length + pl.hand.length + pl.gy.length + pl.banish.length + pl.mz.filter((u) => u != null).length + pl.sz.filter((u) => u != null).length; }, 0);
  let finished = 0;
  for (let i = 0; i < decks.length; i++) {
    const a = decks[i], b = decks[(i * 5 + 3) % decks.length];
    for (const first of [0, 1]) {
      const s = createDuel({ decks: [a.cards, b.cards], seed: i * 7 + first + 1, first });
      const total = count(s); let steps = 0;
      while (s.winner == null) {
        assert.ok(steps++ < 4000, `${a.name} vs ${b.name} did not finish`);
        const r = apply(s, chooseAction(s));
        assert.equal(r.error, undefined, `${a.name} vs ${b.name}: ${r.error}`);
        if (steps % 40 === 0) assert.equal(count(s), total);
      }
      assert.equal(count(s), total); finished++;
    }
  }
  assert.equal(finished, decks.length * 2);
});
