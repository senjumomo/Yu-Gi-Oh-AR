// Decks: the card pool (scripted cards + every Normal Monster), ready-made themed decks built from it, validation,
// import/export (.ydk or a plain list of names) and saving your own decks. Pure JS (no DOM), so it runs in Node tests.
import { CARDS, STARTER_DECKS, registerVanilla, keyForYgo } from './duel_cards.js';

export const MIN_DECK = 40, MAX_DECK = 60, MAX_COPIES = 3, MAX_EXTRA = 15;
export const ATTR_COLOR = { DARK: '#a56cff', LIGHT: '#ffd36a', EARTH: '#8bd26f', WATER: '#4da6ff', FIRE: '#ff7a4d', WIND: '#6fe0cf', DIVINE: '#ffc400' };
export const KIND_COLOR = { spell: '#2fb592', trap: '#b9569a' };

/** Loads data/vanilla.json and registers every Normal Monster with the duel. [loadJson](url) returns the parsed JSON. */
export async function loadVanilla(loadJson, url = './data/vanilla.json') {
  const rows = await loadJson(url);
  return rows.map(registerVanilla);
}

// ---- every card that exists (names only), so the builder can show what the duel cannot play yet --------------------------
export const ALL = { cards: null, sets: {} };
const KIND_OF_CODE = { n: 'monster', e: 'monster', f: 'monster', s: 'monster', x: 'monster', l: 'monster', p: 'monster', r: 'monster', S: 'spell', T: 'trap' };
const WHY = {
  f: 'Fusion Monsters need the Extra Deck, which is coming later',
  s: 'Synchro Monsters need the Extra Deck, which is coming later',
  x: 'Xyz Monsters need the Extra Deck, which is coming later',
  l: 'Link Monsters need the Extra Deck, which is coming later',
  p: 'Pendulum cards are not supported yet',
  r: 'Ritual cards are not supported yet',
};
/** Loads data/allcards.json (+ data/sets.json). Rows become { id, name, code, kind, key (the playable card, or null), why }. */
export async function loadAll(loadJson, base = './data/') {
  if (ALL.cards) return ALL.cards;
  const [rows, sets] = await Promise.all([loadJson(base + 'allcards.json'), loadJson(base + 'sets.json').catch(() => ({}))]);
  ALL.sets = sets;
  ALL.cards = rows.map(([id, name, code]) => {
    const key = keyForYgo(id);
    return { id, name, code, kind: KIND_OF_CODE[code] || 'monster', key, why: key ? '' : (WHY[code] || 'its effect is not scripted yet') };
  });
  return ALL.cards;
}
/** How much of a set the duel can play: { total, playable, missing: [rows] }. */
export function setProgress(code) {
  const set = ALL.sets[code];
  if (!set || !ALL.cards) return null;
  const by = new Map(ALL.cards.map((c) => [c.id, c]));
  const rows = set.ids.map((id) => by.get(id)).filter(Boolean);
  return { name: set.name, total: rows.length, playable: rows.filter((r) => r.key).length, missing: rows.filter((r) => !r.key) };
}

export const cardsList = () => Object.values(CARDS);
const accentOf = (key) => { const c = CARDS[key]; return !c ? '#9a8cff' : c.kind === 'monster' ? ATTR_COLOR[c.attr] || '#9a8cff' : KIND_COLOR[c.kind]; };
export const accentForDeck = (keys, hero) => accentOf(hero || keys.find((k) => CARDS[k]?.kind === 'monster'));

// ---- checking a deck ---------------------------------------------------------------------------------------------------
export function validateDeck(keys, extra = []) {
  const errors = [], n = {};
  for (const k of keys) {
    if (!CARDS[k]) errors.push(`unknown card ${k}`);
    n[k] = (n[k] || 0) + 1;
    if (CARDS[k]?.sub === 'fusion' || CARDS[k]?.sub === 'synchro') errors.push(`${CARDS[k].name}: Extra Deck monsters belong in the Extra Deck`);
  }
  for (const k of extra) {
    if (!CARDS[k]) errors.push(`unknown extra card ${k}`);
    n[k] = (n[k] || 0) + 1;
    if (CARDS[k] && CARDS[k].sub !== 'fusion' && CARDS[k].sub !== 'synchro') errors.push(`${CARDS[k].name}: only Fusion Monsters and Synchro Monsters belong in the Extra Deck`);
  }
  if (keys.length < MIN_DECK) errors.push(`needs at least ${MIN_DECK} cards (has ${keys.length})`);
  if (keys.length > MAX_DECK) errors.push(`has more than ${MAX_DECK} cards (${keys.length})`);
  if (extra.length > MAX_EXTRA) errors.push(`Extra Deck has more than ${MAX_EXTRA} cards (${extra.length})`);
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
  const mons = cardsList().filter((c) => c.kind === 'monster' && c.sub !== 'fusion' && c.sub !== 'synchro' && theme.types.includes(c.type)).sort((a, b) => power(b) - power(a));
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
  const extra = cardsList().filter((c) => (c.sub === 'fusion' || c.sub === 'synchro') && theme.types.includes(c.type)).map((c) => c.id).slice(0, MAX_EXTRA);
  return { id: 'theme:' + theme.id, name: theme.name, tag: theme.tag, cards: sortDeck(keys), extra: sortDeck(extra), hero: heroKey, kind: 'preset' };
}

// ---- decks made only from Legend of Blue Eyes White Dragon cards (the original 2002 set) ---------------------------------------
const LOB_DECKS = [
  { id: 'lob:kaiba', name: 'Kaiba: Blue-Eyes', tag: 'Legend of Blue Eyes: three dragons and a mountain of power.', hero: 'Blue-Eyes White Dragon', cards: {
    'Blue-Eyes White Dragon': 3, 'Tri-Horned Dragon': 2, 'Red-Eyes Black Dragon': 2, 'Curse of Dragon': 3, 'Lesser Dragon': 3, 'One-Eyed Shield Dragon': 2, 'Petit Dragon': 2,
    'Giant Soldier of Stone': 3, 'Hitotsu-Me Giant': 2, 'Silver Fang': 3,
    'Dragon Treasure': 2, 'Mountain': 2, 'Monster Reborn': 1, 'Dark Hole': 1, 'Raigeki': 1, 'Pot of Greed': 1, 'Fissure': 1, 'Swords of Revealing Light': 1, 'Stop Defense': 2,
    'Trap Hole': 3 } },
  { id: 'lob:yugi', name: 'Yugi: Magic & Honour', tag: 'Legend of Blue Eyes: Dark Magician leads a band of heroes.', hero: 'Dark Magician', cards: {
    'Dark Magician': 3, 'Gaia The Fierce Knight': 2, 'Celtic Guardian': 3, 'Mystical Elf': 3, 'Aqua Madoor': 2, 'Spirit of the Harp': 2, 'Flame Manipulator': 2, 'Masaki the Legendary Swordsman': 2,
    'Beaver Warrior': 2, 'Skull Red Bird': 2, 'Man-Eater Bug': 1, 'Armed Ninja': 1,
    'Book of Secret Arts': 3, 'Legendary Sword': 2, 'Silver Bow and Arrow': 1, 'Dark Hole': 1, 'Raigeki': 1, 'Pot of Greed': 1, 'Monster Reborn': 1, 'Gravedigger Ghoul': 1, 'Fissure': 1,
    'Trap Hole': 2, 'Two-Pronged Attack': 1 } },
  { id: 'lob:exodia', name: 'The Forbidden One', tag: 'Legend of Blue Eyes: stall, draw, and hold all five pieces.', hero: 'Exodia the Forbidden One', cards: {
    'Exodia the Forbidden One': 1, 'Right Leg of the Forbidden One': 1, 'Left Leg of the Forbidden One': 1, 'Right Arm of the Forbidden One': 1, 'Left Arm of the Forbidden One': 1,
    'Giant Soldier of Stone': 3, 'Spirit of the Harp': 3, 'Mystical Elf': 3, 'Aqua Madoor': 2, 'Hard Armor': 2, 'Turtle Tiger': 2, 'Armored Starfish': 2, 'Tripwire Beast': 1, 'Man-Eater Bug': 1,
    'Pot of Greed': 1, 'Swords of Revealing Light': 3, 'Dark Hole': 1, 'Raigeki': 1, 'Red Medicine': 3, "Goblin's Secret Remedy": 2,
    'Trap Hole': 3, 'Two-Pronged Attack': 1, 'Dragon Capture Jar': 1 } },
  { id: 'lob:forest', name: 'Forest & Sogen', tag: 'Legend of Blue Eyes: warriors and beasts, boosted by the land.', hero: 'Celtic Guardian', cards: {
    'Celtic Guardian': 3, 'Masaki the Legendary Swordsman': 3, 'Beaver Warrior': 3, 'Hitotsu-Me Giant': 3, 'Silver Fang': 3, 'Frenzied Panda': 3, 'Darkworld Thorns': 3, 'Man Eater': 1,
    'Gaia The Fierce Knight': 2, 'Succubus Knight': 2,
    'Forest': 3, 'Sogen': 3, 'Legendary Sword': 1, 'Beast Fangs': 1, 'Mystical Moon': 1, 'Dark Hole': 1, 'Pot of Greed': 1,
    'Trap Hole': 3 } },
  { id: 'lob:umi', name: 'Umi: Tides & Thunder', tag: 'Legend of Blue Eyes: the sea lifts everything that swims.', hero: 'Spike Seadra', cards: {
    'Spike Seadra': 3, 'Misairuzame': 3, 'Enchanting Mermaid': 3, 'Root Water': 3, 'Turtle Tiger': 3, 'Armored Starfish': 2, 'The Furious Sea King': 2, 'Tripwire Beast': 3, 'Aqua Madoor': 2,
    'Umi': 3, 'Power of Kaishin': 2, 'Electro-Whip': 2, 'Dark Hole': 1, 'Raigeki': 1, 'Pot of Greed': 1, 'Monster Reborn': 1, 'Final Flame': 1, 'Sparks': 1,
    'Trap Hole': 3 } },
  { id: 'lob:legend_of_blue_eyes', name: 'Legend of Blue Eyes White Dragon', tag: 'Legend of Blue Eyes: the ultimate dragon, Polymerization, and the legendary classic lineup.', hero: 'Blue-Eyes White Dragon', cards: {
    'Blue-Eyes White Dragon': 3, 'Curse of Dragon': 3, 'Red-Eyes Black Dragon': 2, 'Gaia The Fierce Knight': 2,
    'Celtic Guardian': 3, 'Giant Soldier of Stone': 3, 'Silver Fang': 3, 'Mystical Elf': 3, 'Man-Eater Bug': 2,
    'Polymerization': 3, 'Dragon Treasure': 2, 'Mountain': 2, 'Monster Reborn': 1, 'Pot of Greed': 1,
    'Raigeki': 1, 'Dark Hole': 1, 'Swords of Revealing Light': 1,
    'Trap Hole': 3, 'Two-Pronged Attack': 1 }, extra: {
    'Blue-Eyes Ultimate Dragon': 3, 'Gaia the Dragon Champion': 2 } },
];
/** The Legend of Blue Eyes decks (by card name), skipping a card the duel does not have. */
function lobDecks() {
  const byName = new Map(cardsList().map((c) => [c.name, c.id]));
  return LOB_DECKS.map((d) => {
    const keys = [], extraKeys = [];
    for (const [name, n] of Object.entries(d.cards)) { const k = byName.get(name); if (k) for (let i = 0; i < n; i++) keys.push(k); }
    for (const [name, n] of Object.entries(d.extra || {})) { const k = byName.get(name); if (k) for (let i = 0; i < n; i++) extraKeys.push(k); }
    return { id: d.id, name: d.name, tag: d.tag, cards: sortDeck(keys), extra: sortDeck(extraKeys), hero: byName.get(d.hero) || keys[0], kind: 'preset' };
  });
}

// ---- decks made only from Metal Raiders cards (2002 set) -----------------------------------------------------
const MRD_DECKS = [
  { id: 'mrd:beatdown', name: 'MRD: Skulls & Raiders', tag: 'Metal Raiders: Summoned Skull leads high-ATK beatsticks into battle.', hero: 'Summoned Skull', cards: {
    'Summoned Skull': 3, '7 Colored Fish': 3, 'Battle Steer': 3, 'Leogun': 3, 'Bottom Dweller': 3,
    'Ryu-Kishin Powered': 3, 'Blue-Winged Crown': 3, 'Sangan': 2, 'Witch of the Black Forest': 2,
    'Tribute to the Doomed': 3, 'Block Attack': 2, 'Share the Pain': 2, 'Soul Release': 2,
    'Change of Heart': 1, 'Heavy Storm': 1, 'Mirror Force': 1, 'Tremendous Fire': 3 } },
  { id: 'mrd:burn', name: 'MRD: Fire & Needles', tag: 'Metal Raiders: burn, stall with high-DEF shields, and punish Spell/Traps.', hero: 'Princess of Tsurugi', cards: {
    'Princess of Tsurugi': 3, 'Prevent Rat': 3, 'Illusionist Faceless Mage': 3, 'Trent': 2, 'Ocubeam': 2,
    'Saggi the Dark Clown': 2, 'Dragon Piper': 2, 'Sangan': 3, 'Witch of the Black Forest': 3,
    'Flame Cerebrus': 2, 'Tremendous Fire': 3, 'Tribute to the Doomed': 2, 'Block Attack': 3,
    'The Cheerful Coffin': 2, 'Soul Release': 2, 'Mirror Force': 1, 'Change of Heart': 1, 'Heavy Storm': 1 } },
  { id: 'mrd:guardians', name: 'MRD: Machine & Beast', tag: 'Metal Raiders: heavy beasts and machines crush the opposition.', hero: 'Garnecia Elefantis', cards: {
    'Garnecia Elefantis': 2, 'Launcher Spider': 2, '7 Colored Fish': 3, 'Battle Steer': 3,
    'Ground Attacker Bugroth': 3, 'Armored Lizard': 3, 'Armored Zombie': 3, 'Hunter Spider': 3,
    'Gazelle the King of Mythical Beasts': 3, 'Sangan': 2, 'Witch of the Black Forest': 2,
    'Block Attack': 2, 'Tribute to the Doomed': 2, 'Share the Pain': 2, 'Heavy Storm': 1,
    'Mirror Force': 1, 'Change of Heart': 1, 'Tremendous Fire': 2 } },
];
const MRL_DECKS = [
  { id: 'mrl:ritual', name: 'MRL: Ritual Feast', tag: 'Magic Ruler: Senju and Sonic Bird fetch the Rituals, Hungry Burger and Crab Turtle feast.', hero: 'Hungry Burger', cards: {
    'Hungry Burger': 2, 'Hamburger Recipe': 3, 'Performance of Sword': 2, 'Commencement Dance': 2, 'Crab Turtle': 1, 'Turtle Oath': 1, 'Senju of the Thousand Hands': 3, 'Sonic Bird': 3,
    'Guardian of the Throne Room': 3, 'Whiptail Crow': 3, 'Man-Eating Treasure Chest': 2, 'Neo the Magic Swordsman': 3, 'High Tide Gyojin': 2, 'Hitotsu-Me Giant': 2,
    'Giant Trunade': 1, 'Confiscation': 1, 'Rush Recklessly': 2, 'Black Pendant': 2, 'Horn of the Unicorn': 2 } },
  { id: 'mrl:field', name: 'MRL: Field Day', tag: 'Magic Ruler: Field Spells by Attribute, and monsters that call a friend when they fall.', hero: 'Mystic Tomato', cards: {
    'Umiiruka': 2, 'Mystic Plasma Zone': 2, 'Gaia Power': 2, 'Rising Air Current': 1, 'Giant Rat': 3, 'Mystic Tomato': 3, 'Mother Grizzly': 3, 'Shining Angel': 2, 'UFO Turtle': 2, 'Flying Kamakiri #1': 2,
    'Maha Vailo': 3, 'Black Pendant': 3, 'Horn of the Unicorn': 2, 'Fire Kraken': 2, 'High Tide Gyojin': 2, 'Red Archery Girl': 2, 'Ookazi': 2, 'Snake Fang': 2 } },
  { id: 'mrl:lock', name: 'MRL: Lockdown', tag: 'Magic Ruler: take their hand apart, tax every attack, and bind what is left.', hero: 'Banisher of the Light', cards: {
    'Banisher of the Light': 3, 'Spellbinding Circle': 3, 'Toll': 2, "Gravekeeper's Servant": 2, 'Messenger of Peace': 3, 'Confiscation': 3, 'Delinquent Duo': 2, 'The Forceful Sentry': 2, 'Eatgaboon': 1, 'House of Adhesive Tape': 1, 'Cyber Jar': 1, 'Pale Beast': 2,
    'Labyrinth Wall': 3, 'Sand Stone': 2, 'Queen Bird': 3, 'Metal Fish': 2, 'One-Eyed Shield Dragon': 2, 'Giant Turtle Who Feeds on Flames': 3 } },
  { id: 'mrl:chaos', name: 'MRL: Chaos Jar', tag: 'Magic Ruler: flip, burn, swap and wipe the field, then watch what comes out of the jar.', hero: 'Cyber Jar', cards: {
    'Cyber Jar': 3, "Hiro's Shadow Scout": 3, 'Invader of the Throne': 3, 'Karate Man': 3, 'Boar Soldier': 2, 'Flash Assailant': 3, 'Ameba': 2, 'Giant Germ': 3, 'Nimble Momonga': 3, 'Dark Zebra': 2,
    'Ookazi': 3, 'Upstart Goblin': 2, 'Final Destiny': 1, 'Giant Trunade': 2, 'Eternal Rest': 1, 'Megamorph': 2, 'Rush Recklessly': 2 } },
];
/** The Metal Raiders and Magic Ruler decks (by card name), skipping a card the duel does not have. */
function mrdDecks() {
  return [...setDecks(MRD_DECKS), ...setDecks(MRL_DECKS)];
}
function setDecks(list) {
  const byName = new Map(cardsList().map((c) => [c.name, c.id]));
  return list.map((d) => {
    const keys = [], extraKeys = [];
    for (const [name, n] of Object.entries(d.cards)) { const k = byName.get(name); if (k) for (let i = 0; i < n; i++) keys.push(k); }
    for (const [name, n] of Object.entries(d.extra || {})) { const k = byName.get(name); if (k) for (let i = 0; i < n; i++) extraKeys.push(k); }
    return { id: d.id, name: d.name, tag: d.tag, cards: sortDeck(keys), extra: sortDeck(extraKeys), hero: byName.get(d.hero) || keys[0], kind: 'preset' };
  });
}

// ---- Structure Decks -----------------------------------------------------------------------------------------
const STRUCTURE_DECKS = [
  { id: 'sd:blue_eyes_destiny', name: 'Blue-Eyes White Destiny', tag: 'Structure Deck: search, Synchro Summon, ritual summon Chaos dragons, and fuse the ultimate dragon with overwhelming power.', hero: 'Blue-Eyes White Dragon', cards: {
    'Blue-Eyes White Dragon': 3, 'Blue-Eyes Alternative White Dragon': 2, 'Dragon Spirit of White': 1,
    'Blue-Eyes Chaos MAX Dragon': 1, 'Blue-Eyes Chaos Dragon': 1,
    'Sage with Eyes of Blue': 3, 'The White Stone of Ancients': 3, 'The White Stone of Legend': 2,
    'Witch of the Black Forest': 2, 'Sangan': 2, 'Man-Eater Bug': 2,
    'The Melody of Awakening Dragon': 2, 'Trade-In': 2, 'Burst Stream of Destruction': 1,
    'Chaos Form': 2, 'Polymerization': 2, 'Monster Reborn': 1, 'Pot of Greed': 1, 'Dark Hole': 1,
    'The Ultimate Creature of Destruction': 2, 'Destined Rivals': 1, 'Mirror Force': 1, 'Bottomless Trap Hole': 1, 'Trap Hole': 1 }, extra: {
    'Blue-Eyes Twin Burst Dragon': 1, 'Blue-Eyes Tyrant Dragon': 1, 'Neo Blue-Eyes Ultimate Dragon': 1, 'Blue-Eyes Ultimate Dragon': 1,
    'Azure-Eyes Silver Dragon': 1, 'Blue-Eyes Spirit Dragon': 2 } },
];
/** The Structure Decks (by card name), skipping a card the duel does not have. */
function structureDecks() {
  const byName = new Map(cardsList().map((c) => [c.name, c.id]));
  return STRUCTURE_DECKS.map((d) => {
    const keys = [], extraKeys = [];
    for (const [name, n] of Object.entries(d.cards)) { const k = byName.get(name); if (k) for (let i = 0; i < n; i++) keys.push(k); }
    for (const [name, n] of Object.entries(d.extra || {})) { const k = byName.get(name); if (k) for (let i = 0; i < n; i++) extraKeys.push(k); }
    return { id: d.id, name: d.name, tag: d.tag, cards: sortDeck(keys), extra: sortDeck(extraKeys), hero: byName.get(d.hero) || keys[0], kind: 'preset' };
  });
}

/** All ready-made decks: the two hand-tuned starters, then one per theme. */
export function presetDecks() {
  const starters = [
    { id: 'theme:starter-dragons', name: 'Dragons & Warriors', tag: 'The classic: big hitters and traps.', cards: sortDeck(STARTER_DECKS.dragons_and_warriors.cards), extra: [], hero: 'blue_eyes_white_dragon', kind: 'preset' },
    { id: 'theme:starter-casters', name: 'Spellcasters & Fiends', tag: 'Magic, monsters and tricks.', cards: sortDeck(STARTER_DECKS.spellcasters_and_fiends.cards), extra: [], hero: 'dark_magician', kind: 'preset' },
  ];
  return [...starters, ...lobDecks(), ...mrdDecks(), ...structureDecks(), ...THEMES.map(buildThemeDeck)];
}

// ---- import / export -----------------------------------------------------------------------------------------------------
const nameIndex = () => { const m = new Map(); for (const c of cardsList()) m.set(c.name.toLowerCase(), c.id); return m; };
/** Reads a deck from text: a .ydk file (YGOPRODeck / EDOPro: card ids under "#main"), or lines like "3 Dark Magician", "Dark Magician x3", "Dark Magician". */
export function parseDeckList(text) {
  const names = nameIndex(), cards = [], extra = [], missing = [];
  let section = 'main';
  for (let line of String(text).split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('//')) continue;
    if (line.startsWith('#') || line.startsWith('!')) { section = line.replace(/^[#!]/, '').trim().toLowerCase(); continue; }
    if (section === 'side') continue;
    if (section === 'extra') {
      if (/^\d{3,}$/.test(line)) { const k = keyForYgo(line); if (k) extra.push(k); continue; }
      const m = line.match(/^(?:(\d+)\s*x?\s+)?(.+?)(?:\s*x\s*(\d+))?$/i);
      if (m) {
        const n = Number(m[1] || m[3] || 1), nm = m[2].trim().toLowerCase();
        const k = names.get(nm);
        if (k) for (let i = 0; i < n; i++) extra.push(k);
      }
      continue;
    }
    if (/^\d{3,}$/.test(line)) { const k = keyForYgo(line); if (k) cards.push(k); else missing.push(line); continue; }
    const m = line.match(/^(?:(\d+)\s*x?\s+)?(.+?)(?:\s*x\s*(\d+))?$/i);
    const n = Number(m[1] || m[3] || 1), nm = m[2].trim().toLowerCase();
    const k = names.get(nm);
    if (k) for (let i = 0; i < n; i++) cards.push(k); else missing.push(m[2].trim());
  }
  return { cards, extra, missing: [...new Set(missing)] };
}
export function exportYdk(keys, extra = []) {
  return ['#created by Yu-Gi-Oh! AR', '#main', ...keys.map((k) => CARDS[k].ygo), '#extra', ...extra.map((k) => CARDS[k].ygo), '!side', ''].join('\n');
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
      return (raw ? JSON.parse(raw) : []).map((d) => ({
        ...d,
        kind: 'user',
        cards: (d.cards || []).filter((k) => CARDS[k]),
        extra: (d.extra || []).filter((k) => CARDS[k]),
      }));
    } catch (e) { return []; }
  }
  _write(list) {
    try {
      this.storage && this.storage.setItem(STORE_KEY, JSON.stringify(list.map(({ id, name, cards, extra, hero }) => ({ id, name, cards, extra: extra || [], hero }))));
      return true;
    } catch (e) { return false; }
  }
  save(deck) {
    const list = this.list();
    const d = {
      id: deck.id && deck.id.startsWith('user:') ? deck.id : 'user:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name: (deck.name || 'My deck').slice(0, 40),
      cards: (deck.cards || []).filter((k) => CARDS[k]),
      extra: (deck.extra || []).filter((k) => CARDS[k]),
      hero: deck.hero,
    };
    const i = list.findIndex((x) => x.id === d.id);
    if (i >= 0) list[i] = d; else list.push(d);
    this._write(list);
    return { ...d, kind: 'user' };
  }
  remove(id) { this._write(this.list().filter((d) => d.id !== id)); }
}
