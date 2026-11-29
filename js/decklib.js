// Decks: the card pool (scripted cards + every Normal Monster), ready-made themed decks built from it, validation,
// import/export (.ydk or a plain list of names) and saving your own decks. Pure JS (no DOM), so it runs in Node tests.
import { CARDS, STARTER_DECKS, registerVanilla, keyForYgo } from './duel_cards.js';

export const MIN_DECK = 40, MAX_DECK = 60, MAX_COPIES = 3;
export const ATTR_COLOR = { DARK: '#a56cff', LIGHT: '#ffd36a', EARTH: '#8bd26f', WATER: '#4da6ff', FIRE: '#ff7a4d', WIND: '#6fe0cf', DIVINE: '#ffc400' };
export const KIND_COLOR = { spell: '#2fb592', trap: '#b9569a' };

/** Loads data/vanilla.json and registers every Normal Monster with the duel. [loadJson](url) returns the parsed JSON. */
export async function loadVanilla(loadJson, url = './data/vanilla.json') {
  const rows = await loadJson(url);
  return rows.map(registerVanilla);
}

export const cardsList = () => Object.values(CARDS);
const accentOf = (key) => { const c = CARDS[key]; return !c ? '#9a8cff' : c.kind === 'monster' ? ATTR_COLOR[c.attr] || '#9a8cff' : KIND_COLOR[c.kind]; };
export const accentForDeck = (keys, hero) => accentOf(hero || keys.find((k) => CARDS[k]?.kind === 'monster'));

// ---- checking a deck ---------------------------------------------------------------------------------------------------
export function validateDeck(keys) {
  const errors = [], n = {};
  for (const k of keys) { if (!CARDS[k]) errors.push(`unknown card ${k}`); n[k] = (n[k] || 0) + 1; }
  if (keys.length < MIN_DECK) errors.push(`needs at least ${MIN_DECK} cards (has ${keys.length})`);
  if (keys.length > MAX_DECK) errors.push(`has more than ${MAX_DECK} cards (${keys.length})`);
  for (const [k, c] of Object.entries(n)) if (c > MAX_COPIES && CARDS[k]) errors.push(`${CARDS[k].name}: at most ${MAX_COPIES} copies`);
  if (!keys.some((k) => CARDS[k]?.kind === 'monster')) errors.push('needs at least one monster');
  return { ok: errors.length === 0, errors };
}
export function deckStats(keys) {
  const s = { size: keys.length, monsters: 0, spells: 0, traps: 0, avgLevel: 0, avgAtk: 0, tributes: 0, attrs: {} };
  let lv = 0, atk = 0;
  for (const k of keys) {
    const c = CARDS[k]; if (!c) continue;
    if (c.kind === 'spell') s.spells++; else if (c.kind === 'trap') s.traps++;
    else { s.monsters++; lv += c.level; atk += c.atk; if (c.level >= 5) s.tributes++; s.attrs[c.attr] = (s.attrs[c.attr] || 0) + 1; }
  }
  if (s.monsters) { s.avgLevel = lv / s.monsters; s.avgAtk = atk / s.monsters; }
  return s;
}
export const sortDeck = (keys) => [...keys].sort((a, b) => {
  const A = CARDS[a], B = CARDS[b], ord = { monster: 0, spell: 1, trap: 2 };
  return ord[A.kind] - ord[B.kind] || (A.kind === 'monster' ? A.level - B.level || B.atk - A.atk : 0) || A.name.localeCompare(B.name);
});

// ---- ready-made decks, built from the pool ------------------------------------------------------------------------------
export const THEMES = [
  { id: 'dragons', name: 'Dragon Lords', tag: 'Big dragons, bigger damage.', types: ['Dragon', 'Wyrm'], hero: 74677422, equip: 'dragon_treasure' },
  { id: 'warriors', name: 'Warrior Legion', tag: 'Steel, swords and tributes.', types: ['Warrior', 'Beast-Warrior'], hero: 6368038, equip: 'legendary_sword' },
  { id: 'spellcasters', name: 'Spellcaster Circle', tag: 'Magic first, questions later.', types: ['Spellcaster', 'Fairy'], hero: 46986414 },
  { id: 'fiends', name: 'Fiend Army', tag: 'Dark power, dark deals.', types: ['Fiend'], hero: 70781052 },
  { id: 'beasts', name: 'Beast Pack', tag: 'Teeth, claws and wings.', types: ['Beast', 'Winged Beast'] },
  { id: 'machines', name: 'Machine Works', tag: 'Cold steel, no mercy.', types: ['Machine'] },
  { id: 'aqua', name: 'Deep Sea', tag: 'The tide pulls you under.', types: ['Aqua', 'Fish', 'Sea Serpent'] },
  { id: 'insects', name: 'Swarm', tag: 'Bugs, plants and lizards.', types: ['Insect', 'Plant', 'Reptile'] },
  { id: 'undead', name: 'Undead Horde', tag: 'They keep coming back.', types: ['Zombie'] },
  { id: 'stone', name: 'Stone Fortress', tag: 'Hard to crack, harder to move.', types: ['Rock', 'Dinosaur'] },
  { id: 'storm', name: 'Storm & Fire', tag: 'Lightning, flame and fury.', types: ['Thunder', 'Pyro'] },
];
const SPELLS = ['pot_of_greed', 'raigeki', 'dark_hole', 'monster_reborn', 'mystical_space_typhoon', 'graceful_charity', 'change_of_heart', 'heavy_storm'];
const TRAPS = ['mirror_force', 'trap_hole', 'bottomless_trap_hole', 'sakuretsu_armor', 'magic_cylinder', 'negate_attack'];
const power = (c) => c.atk + c.def * 0.4 - (c.level >= 7 ? 500 : c.level >= 5 ? 150 : 0) + (c.effect ? 450 : 0);

/** A 40-card deck for [theme]: ~24 monsters of its types (the strongest per level band; effect monsters included) and 16 Spells/Traps. */
export function buildThemeDeck(theme) {
  const mons = cardsList().filter((c) => c.kind === 'monster' && theme.types.includes(c.type)).sort((a, b) => power(b) - power(a));
  const take = [], add = (c, n) => { for (let i = 0; i < n; i++) if (take.filter((k) => k === c.id).length < MAX_COPIES) take.push(c.id); };
  const heroCard = theme.hero && CARDS[keyForYgo(theme.hero)];
  if (heroCard && heroCard.kind === 'monster') add(heroCard, heroCard.level >= 7 ? 2 : 3);      // the deck's signature card is always in
  const fx = mons.filter((c) => c.effect).slice(0, 3);
  for (const c of fx) add(c, 1);
  for (const c of mons.filter((c) => !c.effect && c.level >= 7 && c !== heroCard).slice(0, heroCard && heroCard.level >= 7 ? 1 : 2)) add(c, 1);
  for (const c of mons.filter((c) => !c.effect && c.level >= 5 && c.level <= 6).slice(0, 4)) add(c, 1);
  const low = mons.filter((c) => !c.effect && c.level <= 4);
  low.slice(0, 6).forEach((c) => add(c, 2));
  for (const c of low.slice(6)) { if (take.length >= 24) break; add(c, 1); }
  for (let round = 0; take.length < 24 && round < 3; round++) for (const c of mons) { if (take.length >= 24) break; add(c, 1); }
  const spells = [...SPELLS, theme.equip && CARDS[theme.equip] ? theme.equip : 'fissure'].filter(Boolean);
  while (spells.length < 10) spells.push(['hinotama', 'dian_keto', 'fissure'].find((k) => !spells.includes(k)));
  const keys = [...take.slice(0, 24), ...spells.slice(0, 10), ...TRAPS].filter((k) => CARDS[k]);
  const heroKey = (heroCard && take.includes(heroCard.id) && heroCard.id) || take.slice().sort((a, b) => CARDS[b].atk - CARDS[a].atk)[0] || keys[0];     // (no signature card: the strongest one)
  return { id: 'theme:' + theme.id, name: theme.name, tag: theme.tag, cards: sortDeck(keys), hero: heroKey, kind: 'preset' };
}

/** All ready-made decks: the two hand-tuned starters, then one per theme. */
export function presetDecks() {
  const starters = [
    { id: 'theme:starter-dragons', name: 'Dragons & Warriors', tag: 'The classic: big hitters and traps.', cards: sortDeck(STARTER_DECKS.dragons_and_warriors.cards), hero: 'blue_eyes_white_dragon', kind: 'preset' },
    { id: 'theme:starter-casters', name: 'Spellcasters & Fiends', tag: 'Magic, monsters and tricks.', cards: sortDeck(STARTER_DECKS.spellcasters_and_fiends.cards), hero: 'dark_magician', kind: 'preset' },
  ];
  return [...starters, ...THEMES.map(buildThemeDeck)];
}

// ---- import / export -----------------------------------------------------------------------------------------------------
const nameIndex = () => { const m = new Map(); for (const c of cardsList()) m.set(c.name.toLowerCase(), c.id); return m; };
/** Reads a deck from text: a .ydk file (YGOPRODeck / EDOPro: card ids under "#main"), or lines like "3 Dark Magician", "Dark Magician x3", "Dark Magician". */
export function parseDeckList(text) {
  const names = nameIndex(), cards = [], missing = [];
  let section = 'main';
  for (let line of String(text).split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('//')) continue;
    if (line.startsWith('#') || line.startsWith('!')) { section = line.replace(/^[#!]/, '').trim().toLowerCase(); continue; }
    if (section === 'extra' || section === 'side') continue;           // (no Extra Deck monsters here)
    if (/^\d{3,}$/.test(line)) { const k = keyForYgo(line); if (k) cards.push(k); else missing.push(line); continue; }
    const m = line.match(/^(?:(\d+)\s*x?\s+)?(.+?)(?:\s*x\s*(\d+))?$/i);
    const n = Number(m[1] || m[3] || 1), nm = m[2].trim().toLowerCase();
    const k = names.get(nm);
    if (k) for (let i = 0; i < n; i++) cards.push(k); else missing.push(m[2].trim());
  }
  return { cards, missing: [...new Set(missing)] };
}
export function exportYdk(keys) {
  return ['#created by Yu-Gi-Oh! AR', '#main', ...keys.map((k) => CARDS[k].ygo), '#extra', '!side', ''].join('\n');
}
export function exportNames(keys) {
  const n = {};
  for (const k of keys) n[k] = (n[k] || 0) + 1;
  return sortDeck([...new Set(keys)]).map((k) => `${n[k]} ${CARDS[k].name}`).join('\n');
}

// ---- your own decks --------------------------------------------------------------------------------------------------------
const STORE_KEY = 'yugioh.decks.v1';
export class DeckStore {
  constructor(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) { this.storage = storage; }
  list() {
    try {
      const raw = this.storage && this.storage.getItem(STORE_KEY);
      return (raw ? JSON.parse(raw) : []).map((d) => ({ ...d, kind: 'user', cards: d.cards.filter((k) => CARDS[k]) }));
    } catch (e) { return []; }
  }
  _write(list) { try { this.storage && this.storage.setItem(STORE_KEY, JSON.stringify(list.map(({ id, name, cards, hero }) => ({ id, name, cards, hero })))); return true; } catch (e) { return false; } }
  save(deck) {
    const list = this.list();
    const d = { id: deck.id && deck.id.startsWith('user:') ? deck.id : 'user:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name: (deck.name || 'My deck').slice(0, 40), cards: deck.cards.filter((k) => CARDS[k]), hero: deck.hero };
    const i = list.findIndex((x) => x.id === d.id);
    if (i >= 0) list[i] = d; else list.push(d);
    this._write(list);
    return { ...d, kind: 'user' };
  }
  remove(id) { this._write(this.list().filter((d) => d.id !== id)); }
}
