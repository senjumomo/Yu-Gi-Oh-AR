// Card data and effects for the duel engine. Pure data + functions: no DOM, no three.js, so it runs in Node.
//
// Effects get the engine's helper object `H` (so this file never imports the engine) and the duel state `s`:
//   effect.speed          1 = Normal Spell, 2 = Quick-Play / Trap
//   effect.trigger        'attackDeclared' | 'summoned' | undefined (undefined = can chain to anything)
//   effect.canActivate(H, s, ctrl, self, ev)   may it be activated now? (`ev` is the trigger event, if any)
//   effect.targets(H, s, ctrl, self)           optional: uids the activator can choose from (one target)
//   effect.resolve(H, s, link)                 link = { ctrl, uid, target, negated }
// Card names and stats are game data. No card art lives in this repo; images load at runtime.

export const CARDS = {};

function monster(id, name, level, atk, def, type = 'Warrior', attr = 'EARTH', effect = null, text = '') {
  CARDS[id] = { id, name, kind: 'monster', level, atk, def, type, attr, ...(effect ? { effect, text } : {}) };
}
function spell(id, name, sub, text, effect) {
  CARDS[id] = { id, name, kind: 'spell', sub, text, effect };
}
function trap(id, name, text, effect) {
  CARDS[id] = { id, name, kind: 'trap', sub: 'normal', text, effect };
}

// ---- Monsters (all vanilla: Normal Monsters only, no effects) -------------------------------------------------
monster('celtic_guardian', 'Celtic Guardian', 4, 1400, 1200, 'Warrior', 'EARTH');
monster('feral_imp', 'Feral Imp', 4, 1300, 1400, 'Fiend', 'DARK');
monster('giant_soldier_of_stone', 'Giant Soldier of Stone', 3, 1300, 2000, 'Rock', 'EARTH');
monster('mammoth_graveyard', 'Mammoth Graveyard', 3, 1200, 800, 'Dinosaur', 'EARTH');
monster('silver_fang', 'Silver Fang', 3, 1200, 800, 'Beast', 'EARTH');
monster('battle_ox', 'Battle Ox', 4, 1700, 1000, 'Beast-Warrior', 'EARTH');
monster('axe_raider', 'Axe Raider', 4, 1700, 1150, 'Warrior', 'EARTH');
monster('hitotsu_me_giant', 'Hitotsu-Me Giant', 4, 1200, 1000, 'Beast-Warrior', 'EARTH');
monster('la_jinn', 'La Jinn the Mystical Genie of the Lamp', 4, 1800, 1000, 'Fiend', 'DARK');
monster('curse_of_dragon', 'Curse of Dragon', 5, 2000, 1500, 'Dragon', 'DARK');
monster('summoned_skull', 'Summoned Skull', 6, 2500, 1200, 'Fiend', 'DARK');
monster('beast_of_talwar', 'Beast of Talwar', 6, 2400, 2150, 'Fiend', 'DARK');
monster('gaia_the_fierce_knight', 'Gaia The Fierce Knight', 7, 2300, 2100, 'Warrior', 'EARTH');
monster('red_eyes_black_dragon', 'Red-Eyes Black Dragon', 7, 2400, 2000, 'Dragon', 'DARK');
monster('dark_magician', 'Dark Magician', 7, 2500, 2100, 'Spellcaster', 'DARK');
monster('blue_eyes_white_dragon', 'Blue-Eyes White Dragon', 8, 3000, 2500, 'Dragon', 'LIGHT');

// ---- Effect monsters: Flip effects and "sent to the Graveyard" effects --------------------------------------------------
// (Triggers go on the chain; the owner picks the target when the effect activates, or the card from the Deck when it resolves.)
const allMonsters = (H, s) => [0, 1].flatMap((p) => H.monsters(s, p).map((c) => c.uid));
monster('man_eater_bug', 'Man-Eater Bug', 2, 450, 600, 'Insect', 'EARTH', {
  speed: 1, trigger: 'flip',
  targets: (H, s) => allMonsters(H, s),
  resolve: (H, s, link) => { const c = s.cards[link.target]; if (c && c.loc === 'mz') H.destroy(s, c.uid); },
}, 'FLIP: Target 1 monster on the field; destroy it.');
monster('hane_hane', 'Hane-Hane', 2, 450, 500, 'Beast', 'EARTH', {
  speed: 1, trigger: 'flip',
  targets: (H, s) => allMonsters(H, s),
  resolve: (H, s, link) => { const c = s.cards[link.target]; if (c && c.loc === 'mz') H.toHand(s, c.uid); },
}, "FLIP: Select 1 monster on the field and return it to its owner's hand.");
const searchMonster = (id, name, level, atkv, defv, type, attr, stat, text) => monster(id, name, level, atkv, defv, type, attr, {
  speed: 1, trigger: 'sentToGy',
  resolve: (H, s, link) => {
    const opts = s.players[link.ctrl].deck.filter((u) => { const d = H.def(s.cards[u]); return d.kind === 'monster' && d[stat] <= 1500; });
    H.ask(s, { player: link.ctrl, kind: 'deck', options: opts, stage: 'add', link });
  },
  stages: { add: (H, s, link, picked) => H.searchToHand(s, picked[0]) },
}, text);
searchMonster('sangan', 'Sangan', 3, 1000, 600, 'Fiend', 'DARK', 'atk', 'If this card is sent from the field to the Graveyard: add 1 monster with 1500 or less ATK from your Deck to your hand.');
searchMonster('witch_of_the_black_forest', 'Witch of the Black Forest', 4, 1100, 1200, 'Spellcaster', 'DARK', 'def', 'If this card is sent from the field to the Graveyard: add 1 monster with 1500 or less DEF from your Deck to your hand.');

// ---- Spells ---------------------------------------------------------------------------------------------------
spell('pot_of_greed', 'Pot of Greed', 'normal', 'Draw 2 cards.', {
  speed: 1,
  canActivate: (H, s, ctrl) => s.players[ctrl].deck.length >= 2,
  resolve: (H, s, link) => H.draw(s, link.ctrl, 2),
});

spell('raigeki', 'Raigeki', 'normal', "Destroy all monsters your opponent controls.", {
  speed: 1,
  canActivate: (H, s, ctrl) => H.monsters(s, 1 - ctrl).length > 0,
  resolve: (H, s, link) => H.monsters(s, 1 - link.ctrl).forEach((c) => H.destroy(s, c.uid)),
});

spell('dark_hole', 'Dark Hole', 'normal', 'Destroy all monsters on the field.', {
  speed: 1,
  canActivate: (H, s) => H.monsters(s, 0).length + H.monsters(s, 1).length > 0,
  resolve: (H, s) => [0, 1].forEach((p) => H.monsters(s, p).forEach((c) => H.destroy(s, c.uid))),
});

spell('monster_reborn', 'Monster Reborn', 'normal', 'Special Summon 1 monster from either Graveyard.', {
  speed: 1,
  targets: (H, s, ctrl) => [0, 1].flatMap((p) => s.players[p].gy.filter((u) => s.cards[u].id && H.def(s.cards[u]).kind === 'monster')),
  canActivate: (H, s, ctrl, self) => H.freeMZ(s, ctrl) > 0 && [0, 1].some((p) => s.players[p].gy.some((u) => H.def(s.cards[u]).kind === 'monster')),
  resolve: (H, s, link) => {
    const c = s.cards[link.target];
    if (c && c.loc === 'gy' && H.freeMZ(s, link.ctrl) > 0) H.specialSummon(s, link.target, link.ctrl, 'atk');
  },
});

spell('fissure', 'Fissure', 'normal', "Destroy the face-up monster your opponent controls with the lowest ATK.", {
  speed: 1,
  canActivate: (H, s, ctrl) => H.monsters(s, 1 - ctrl).some((c) => c.faceUp),
  resolve: (H, s, link) => {
    const ups = H.monsters(s, 1 - link.ctrl).filter((c) => c.faceUp);
    if (!ups.length) return;
    ups.sort((a, b) => H.atk(a) - H.atk(b));
    H.destroy(s, ups[0].uid);
  },
});

spell('hinotama', 'Hinotama', 'normal', 'Inflict 500 damage to your opponent.', {
  speed: 1,
  canActivate: () => true,
  resolve: (H, s, link) => H.damage(s, 1 - link.ctrl, 500),
});

spell('dian_keto', 'Dian Keto the Cure Master', 'normal', 'Gain 1000 Life Points.', {
  speed: 1,
  canActivate: () => true,
  resolve: (H, s, link) => H.heal(s, link.ctrl, 1000),
});

spell('heavy_storm', 'Heavy Storm', 'normal', 'Destroy all other Spell and Trap Cards on the field.', {
  speed: 1,
  canActivate: (H, s, ctrl, self) => [0, 1].some((p) => H.spellTraps(s, p).some((c) => c.uid !== self.uid)),
  resolve: (H, s, link) => [0, 1].forEach((p) => H.spellTraps(s, p).forEach((c) => { if (c.uid !== link.uid) H.destroy(s, c.uid); })),
});

spell('mystical_space_typhoon', 'Mystical Space Typhoon', 'quick', 'Target 1 Spell/Trap on the field; destroy it.', {
  speed: 2,
  targets: (H, s, ctrl, self) => [0, 1].flatMap((p) => H.spellTraps(s, p).filter((c) => c.uid !== self.uid).map((c) => c.uid)),
  canActivate: (H, s, ctrl, self) => [0, 1].some((p) => H.spellTraps(s, p).some((c) => c.uid !== self.uid)),
  resolve: (H, s, link) => {
    const c = s.cards[link.target];
    if (c && c.loc === 'sz') H.destroy(s, c.uid);
  },
});

spell('graceful_charity', 'Graceful Charity', 'normal', 'Draw 3 cards, then discard 2 cards.', {
  speed: 1,
  canActivate: (H, s, ctrl) => s.players[ctrl].deck.length >= 3,
  resolve: (H, s, link) => {
    H.draw(s, link.ctrl, 3);
    H.ask(s, { player: link.ctrl, kind: 'hand', options: s.players[link.ctrl].hand, count: 2, stage: 'discard', link });
  },
  stages: { discard: (H, s, link, picked) => picked.forEach((u) => H.discard(s, u)) },
});

spell('card_destruction', 'Card Destruction', 'normal', 'Both players discard their hands, then each draws as many cards as they discarded.', {
  speed: 1,
  canActivate: () => true,
  resolve: (H, s, link) => {
    const order = [link.ctrl, 1 - link.ctrl], n = {};
    for (const p of order) { n[p] = s.players[p].hand.length; for (const u of [...s.players[p].hand]) H.discard(s, u); }
    for (const p of order) if (n[p]) H.draw(s, p, n[p]);
  },
});

spell('change_of_heart', 'Change of Heart', 'normal', 'Target 1 monster your opponent controls; take control of it until the End Phase.', {
  speed: 1,
  targets: (H, s, ctrl) => H.monsters(s, 1 - ctrl).map((c) => c.uid),
  canActivate: (H, s, ctrl) => H.monsters(s, 1 - ctrl).length > 0 && H.freeMZ(s, ctrl) > 0,
  resolve: (H, s, link) => { H.takeControl(s, link.target, link.ctrl); },
});

const equipSpell = (id, name, type, text) => spell(id, name, 'equip', text, {
  speed: 1,
  targets: (H, s, ctrl) => H.monsters(s, ctrl).filter((c) => c.faceUp && H.def(c).type === type).map((c) => c.uid),
  canActivate: (H, s, ctrl) => H.monsters(s, ctrl).some((c) => c.faceUp && H.def(c).type === type),
  resolve: (H, s, link) => { H.equip(s, link.uid, link.target, 300, 300); },
});
equipSpell('legendary_sword', 'Legendary Sword', 'Warrior', 'Equip only to a Warrior monster you control. It gains 300 ATK/DEF.');
equipSpell('dragon_treasure', 'Dragon Treasure', 'Dragon', 'Equip only to a Dragon monster you control. It gains 300 ATK/DEF.');

// ---- Traps ----------------------------------------------------------------------------------------------------
const attackedByOpponent = (s, ctrl, ev) => ev && ev.kind === 'attackDeclared' && s.cards[ev.attacker] && s.cards[ev.attacker].ctrl !== ctrl;

trap('mirror_force', 'Mirror Force', "When an opponent's monster declares an attack: destroy all your opponent's Attack Position monsters.", {
  speed: 2,
  trigger: 'attackDeclared',
  canActivate: (H, s, ctrl, self, ev) => attackedByOpponent(s, ctrl, ev),
  resolve: (H, s, link) => H.monsters(s, 1 - link.ctrl).filter((c) => c.pos === 'atk').forEach((c) => H.destroy(s, c.uid)),
});

trap('negate_attack', 'Negate Attack', "When an opponent's monster declares an attack: negate the attack, then end the Battle Phase.", {
  speed: 2,
  trigger: 'attackDeclared',
  canActivate: (H, s, ctrl, self, ev) => attackedByOpponent(s, ctrl, ev),
  resolve: (H, s) => { if (s.flow && s.flow.kind === 'attack') { s.flow.negated = true; s.flow.endBattle = true; } },
});

trap('sakuretsu_armor', 'Sakuretsu Armor', "When an opponent's monster declares an attack: destroy the attacking monster.", {
  speed: 2,
  trigger: 'attackDeclared',
  canActivate: (H, s, ctrl, self, ev) => attackedByOpponent(s, ctrl, ev),
  resolve: (H, s) => { if (s.flow && s.flow.kind === 'attack') H.destroy(s, s.flow.atk); },
});

trap('magic_cylinder', 'Magic Cylinder', "When an opponent's monster declares an attack: negate the attack, and inflict damage to your opponent equal to its ATK.", {
  speed: 2,
  trigger: 'attackDeclared',
  canActivate: (H, s, ctrl, self, ev) => attackedByOpponent(s, ctrl, ev),
  resolve: (H, s, link) => {
    if (!(s.flow && s.flow.kind === 'attack')) return;
    const a = s.cards[s.flow.atk];
    s.flow.negated = true;
    if (a && a.loc === 'mz') H.damage(s, 1 - link.ctrl, H.atk(a));
  },
});

trap('trap_hole', 'Trap Hole', 'When your opponent Normal or Flip Summons 1 monster with 1000 or more ATK: destroy that monster.', {
  speed: 2,
  trigger: 'summoned',
  canActivate: (H, s, ctrl, self, ev) => {
    if (!ev || ev.kind !== 'summoned') return false;
    const c = s.cards[ev.uid];
    return !!c && c.loc === 'mz' && c.ctrl !== ctrl && H.atk(c) >= 1000;
  },
  resolve: (H, s, link) => {
    const ev = link.trigger;
    const c = ev && s.cards[ev.uid];
    if (c && c.loc === 'mz') H.destroy(s, c.uid);
  },
});

trap('bottomless_trap_hole', 'Bottomless Trap Hole', 'When your opponent Summons a monster with 1500 or more ATK: destroy it and banish it.', {
  speed: 2,
  trigger: 'summoned',
  canActivate: (H, s, ctrl, self, ev) => {
    if (!ev || ev.kind !== 'summoned') return false;
    const c = s.cards[ev.uid];
    return !!c && c.loc === 'mz' && c.ctrl !== ctrl && H.atk(c) >= 1500;
  },
  resolve: (H, s, link) => {
    const c = link.trigger && s.cards[link.trigger.uid];
    if (c && c.loc === 'mz' && H.atk(c) >= 1500) H.banish(s, c.uid);
  },
});

// ---- Starter decks (40 cards each, at most 3 copies of a card) --------------------------------------------------
function deck(spec) {
  const out = [];
  for (const [id, n] of Object.entries(spec)) for (let i = 0; i < n; i++) out.push(id);
  return out;
}

export const STARTER_DECKS = {
  dragons_and_warriors: {
    name: 'Dragons & Warriors',
    cards: deck({
      blue_eyes_white_dragon: 2, red_eyes_black_dragon: 2, curse_of_dragon: 3, summoned_skull: 1, gaia_the_fierce_knight: 2,
      battle_ox: 3, axe_raider: 3, celtic_guardian: 3, giant_soldier_of_stone: 2, mammoth_graveyard: 2, silver_fang: 2,
      man_eater_bug: 1, sangan: 1,
      pot_of_greed: 1, raigeki: 1, monster_reborn: 1, dark_hole: 1, mystical_space_typhoon: 1, legendary_sword: 1, dragon_treasure: 1,
      change_of_heart: 1, graceful_charity: 1, mirror_force: 1, trap_hole: 1, negate_attack: 1, sakuretsu_armor: 1,
    }),
  },
  spellcasters_and_fiends: {
    name: 'Spellcasters & Fiends',
    cards: deck({
      dark_magician: 2, summoned_skull: 1, beast_of_talwar: 2, la_jinn: 3, feral_imp: 2, hitotsu_me_giant: 2, celtic_guardian: 2,
      giant_soldier_of_stone: 2, battle_ox: 2, silver_fang: 2, mammoth_graveyard: 1, gaia_the_fierce_knight: 1, axe_raider: 2,
      witch_of_the_black_forest: 2, hane_hane: 1, sangan: 2,
      pot_of_greed: 1, heavy_storm: 1, hinotama: 1, dark_hole: 1, monster_reborn: 1, mystical_space_typhoon: 1, card_destruction: 1,
      graceful_charity: 1, mirror_force: 1, magic_cylinder: 1, bottomless_trap_hole: 1,
    }),
  },
};

// ---- Real-world ids (YGOPRODeck / card password) and print rarity: the page loads the scans from YGOPRODeck at runtime ----
const META = {
 "celtic_guardian": {
  "ygo": 91152256,
  "rarity": "Common"
 },
 "feral_imp": {
  "ygo": 41392891,
  "rarity": "Common"
 },
 "giant_soldier_of_stone": {
  "ygo": 13039848,
  "rarity": "Common"
 },
 "mammoth_graveyard": {
  "ygo": 40374923,
  "rarity": "Common"
 },
 "silver_fang": {
  "ygo": 90357090,
  "rarity": "Common"
 },
 "battle_ox": {
  "ygo": 5053103,
  "rarity": "Common"
 },
 "axe_raider": {
  "ygo": 48305365,
  "rarity": "Common"
 },
 "hitotsu_me_giant": {
  "ygo": 76184692,
  "rarity": "Common"
 },
 "la_jinn": {
  "ygo": 97590747,
  "rarity": "Rare"
 },
 "curse_of_dragon": {
  "ygo": 28279543,
  "rarity": "Super Rare"
 },
 "summoned_skull": {
  "ygo": 70781052,
  "rarity": "Ultra Rare"
 },
 "beast_of_talwar": {
  "ygo": 11761845,
  "rarity": "Rare"
 },
 "gaia_the_fierce_knight": {
  "ygo": 6368038,
  "rarity": "Super Rare"
 },
 "red_eyes_black_dragon": {
  "ygo": 74677422,
  "rarity": "Ultra Rare"
 },
 "dark_magician": {
  "ygo": 46986414,
  "rarity": "Ultra Rare"
 },
 "blue_eyes_white_dragon": {
  "ygo": 89631139,
  "rarity": "Ultra Rare"
 },
 "pot_of_greed": {
  "ygo": 55144522,
  "rarity": "Rare"
 },
 "raigeki": {
  "ygo": 12580477,
  "rarity": "Super Rare"
 },
 "dark_hole": {
  "ygo": 53129443,
  "rarity": "Super Rare"
 },
 "monster_reborn": {
  "ygo": 83764719,
  "rarity": "Ultra Rare"
 },
 "fissure": {
  "ygo": 66788016,
  "rarity": "Common"
 },
 "hinotama": {
  "ygo": 46130346,
  "rarity": "Common"
 },
 "dian_keto": {
  "ygo": 84257640,
  "rarity": "Common"
 },
 "heavy_storm": {
  "ygo": 19613556,
  "rarity": "Super Rare"
 },
 "mystical_space_typhoon": {
  "ygo": 5318639,
  "rarity": "Super Rare"
 },
 "mirror_force": {
  "ygo": 44095762,
  "rarity": "Ultra Rare"
 },
 "negate_attack": {
  "ygo": 14315573,
  "rarity": "Common"
 },
 "sakuretsu_armor": {
  "ygo": 56120475,
  "rarity": "Super Rare"
 },
 "magic_cylinder": {
  "ygo": 62279055,
  "rarity": "Super Rare"
 },
 "trap_hole": {
  "ygo": 4206964,
  "rarity": "Common"
 },
 "man_eater_bug": {"ygo": 54652250, "rarity": "Super Rare"},
 "hane_hane": {"ygo": 7089711, "rarity": "Rare"},
 "sangan": {"ygo": 26202165, "rarity": "Super Rare"},
 "witch_of_the_black_forest": {"ygo": 78010363, "rarity": "Rare"},
 "graceful_charity": {"ygo": 79571449, "rarity": "Ultra Rare"},
 "card_destruction": {"ygo": 72892473, "rarity": "Rare"},
 "change_of_heart": {"ygo": 4031928, "rarity": "Super Rare"},
 "bottomless_trap_hole": {"ygo": 29401950, "rarity": "Rare"},
 "legendary_sword": {"ygo": 61854111, "rarity": "Common"},
 "dragon_treasure": {"ygo": 1435851, "rarity": "Common"}
};
for (const [id, m] of Object.entries(META)) Object.assign(CARDS[id], m);

// ---- Cards added at runtime: every plain Normal Monster (data/vanilla.json) plays with no scripting -------------------
const BY_YGO = new Map(Object.values(CARDS).filter((c) => c.ygo).map((c) => [c.ygo, c.id]));
/** The card key for a YGOPRODeck id, if the duel knows that card. */
export const keyForYgo = (ygo) => BY_YGO.get(Number(ygo)) || null;
/** Adds one Normal Monster row [id, name, level, atk, def, type, attribute]; returns its key (an existing scripted card keeps its own). */
export function registerVanilla([ygo, name, level, atk, def, type, attr]) {
  const have = BY_YGO.get(ygo);
  if (have) return have;
  const id = 'y' + ygo;
  const rarity = atk >= 2800 ? 'Ultra Rare' : atk >= 2300 ? 'Super Rare' : atk >= 1800 ? 'Rare' : 'Common';   // (only decides how much foil it shows)
  CARDS[id] = { id, name, kind: 'monster', level, atk, def, type, attr, ygo, rarity };
  BY_YGO.set(ygo, id);
  return id;
}
