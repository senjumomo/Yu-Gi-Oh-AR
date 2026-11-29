// Card data and effects for the duel engine. Pure data + functions: no DOM, no three.js, so it runs in Node.
//
// Effects get the engine's helper object `H` (so this file never imports the engine) and the duel state `s`:
//   effect.speed          1 = Normal Spell, 2 = Quick-Play / Trap
//   effect.trigger        'attackDeclared' | 'summoned' | undefined (undefined = can chain to anything)
//   effect.canActivate(H, s, ctrl, self, ev)   may it be activated now? (`ev` is the trigger event, if any)
//   effect.targets(H, s, ctrl, self)           optional: uids the activator can choose from (one target)
//   effect.resolve(H, s, link)                 link = { ctrl, uid, target, negated }
// Card names and stats are game data. No card art lives in this repo; images load at runtime.

import { fx } from './duel_fx.js';

export const CARDS = {};

function monster(id, name, level, atk, def, type = 'Warrior', attr = 'EARTH', effect = null, text = '', tuner = false) {
  CARDS[id] = { id, name, kind: 'monster', level, atk, def, type, attr, tuner: tuner || !!effect?.tuner, ...(effect ? { effect } : {}), ...(text ? { text } : {}) };
}
function spell(id, name, sub, text, effect) {
  CARDS[id] = { id, name, kind: 'spell', sub, text, effect };
}
function trap(id, name, text, effect) {
  CARDS[id] = { id, name, kind: 'trap', sub: 'normal', text, effect };
}
function fusionMonster(id, name, level, atk, def, type = 'Warrior', attr = 'EARTH', materials = [], effect = null, text = '') {
  CARDS[id] = { id, name, kind: 'monster', sub: 'fusion', level, atk, def, type, attr, materials, ...(effect ? { effect, text } : {}) };
}
function ritualMonster(id, name, level, atk, def, type = 'Dragon', attr = 'DARK', effect = null, text = '') {
  CARDS[id] = { id, name, kind: 'monster', sub: 'ritual', level, atk, def, type, attr, ...(effect ? { effect } : {}), ...(text ? { text } : {}) };
}
function synchroMonster(id, name, level, atk, def, type = 'Dragon', attr = 'LIGHT', synchroReq = null, effect = null, text = '') {
  CARDS[id] = { id, name, kind: 'monster', sub: 'synchro', level, atk, def, type, attr, ...(synchroReq ? { synchroReq } : {}), ...(effect ? { effect, text } : {}) };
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
monster('man_eater_bug', 'Man-Eater Bug', 2, 450, 600, 'Insect', 'EARTH', fx({ trigger: 'flip', target: { who: 'both' }, do: 'destroy' }), 'FLIP: Target 1 monster on the field; destroy it.');
monster('hane_hane', 'Hane-Hane', 2, 450, 500, 'Beast', 'EARTH', fx({ trigger: 'flip', target: { who: 'both' }, do: 'toHand' }), "FLIP: Select 1 monster on the field and return it to its owner's hand.");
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
spell('pot_of_greed', 'Pot of Greed', 'normal', 'Draw 2 cards.', fx({ draw: 2 }));

spell('raigeki', 'Raigeki', 'normal', 'Destroy all monsters your opponent controls.', fx({ all: { who: 'opp' }, do: 'destroy' }));

spell('dark_hole', 'Dark Hole', 'normal', 'Destroy all monsters on the field.', fx({ all: { who: 'both' }, do: 'destroy' }));

spell('monster_reborn', 'Monster Reborn', 'normal', 'Special Summon 1 monster from either Graveyard.', {
  speed: 1,
  targets: (H, s, ctrl) => [0, 1].flatMap((p) => s.players[p].gy.filter((u) => s.cards[u].id && H.def(s.cards[u]).kind === 'monster')),
  canActivate: (H, s, ctrl, self) => H.freeMZ(s, ctrl) > 0 && [0, 1].some((p) => s.players[p].gy.some((u) => H.def(s.cards[u]).kind === 'monster')),
  resolve: (H, s, link) => {
    const c = s.cards[link.target];
    if (c && c.loc === 'gy' && H.freeMZ(s, link.ctrl) > 0) H.specialSummon(s, link.target, link.ctrl, 'atk');
  },
});

spell('fissure', 'Fissure', 'normal', 'Destroy the face-up monster your opponent controls with the lowest ATK.', fx({ lowest: { who: 'opp', faceUp: true }, do: 'destroy' }));

spell('hinotama', 'Hinotama', 'normal', 'Inflict 500 damage to your opponent.', fx({ burn: 500 }));

spell('dian_keto', 'Dian Keto the Cure Master', 'normal', 'Gain 1000 Life Points.', fx({ heal: 1000 }));

spell('heavy_storm', 'Heavy Storm', 'normal', 'Destroy all other Spell and Trap Cards on the field.', fx({ all: { who: 'both', kind: 'spelltrap' }, do: 'destroy' }));

spell('mystical_space_typhoon', 'Mystical Space Typhoon', 'quick', 'Target 1 Spell/Trap on the field; destroy it.', fx({ speed: 2, target: { who: 'both', kind: 'spelltrap' }, do: 'destroy' }));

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

const equipSpell = (id, name, type, text) => spell(id, name, 'equip', text, fx({ equip: { type, atk: 300, def: 300 } }));
equipSpell('legendary_sword', 'Legendary Sword', 'Warrior', 'Equip only to a Warrior monster you control. It gains 300 ATK/DEF.');
equipSpell('dragon_treasure', 'Dragon Treasure', 'Dragon', 'Equip only to a Dragon monster you control. It gains 300 ATK/DEF.');

// ---- Traps ----------------------------------------------------------------------------------------------------

trap('mirror_force', 'Mirror Force', "When an opponent's monster declares an attack: destroy all your opponent's Attack Position monsters.", fx({ speed: 2, when: { opp: 'attack' }, all: { who: 'opp', pos: 'atk' }, do: 'destroy' }));

trap('negate_attack', 'Negate Attack', "When an opponent's monster declares an attack: negate the attack, then end the Battle Phase.", fx({ speed: 2, when: { opp: 'attack' }, attack: 'negateEnd' }));

trap('sakuretsu_armor', 'Sakuretsu Armor', "When an opponent's monster declares an attack: destroy the attacking monster.", fx({ speed: 2, when: { opp: 'attack' }, attack: 'destroy' }));

trap('magic_cylinder', 'Magic Cylinder', "When an opponent's monster declares an attack: negate the attack, and inflict damage to your opponent equal to its ATK.", fx({ speed: 2, when: { opp: 'attack' }, attack: 'reflect' }));

trap('trap_hole', 'Trap Hole', 'When your opponent Normal or Flip Summons 1 monster with 1000 or more ATK: destroy that monster.', fx({ speed: 2, when: { opp: 'summon', minAtk: 1000 }, summoned: 'destroy' }));

trap('bottomless_trap_hole', 'Bottomless Trap Hole', 'When your opponent Summons a monster with 1500 or more ATK: destroy it and banish it.', fx({ speed: 2, when: { opp: 'summon', minAtk: 1500 }, summoned: 'banish' }));

// ---- Legend of Blue Eyes White Dragon: the rest of the set (Fusion Monsters and Polymerization need the Extra Deck: not yet) ----
const fieldSpell = (id, name, text, up, down = []) => spell(id, name, 'field', text, fx({ field: { up, down } }));
fieldSpell('forest', 'Forest', 'All Insect, Beast, Plant and Beast-Warrior monsters on the field gain 200 ATK/DEF.', ['Insect', 'Beast', 'Plant', 'Beast-Warrior']);
fieldSpell('mountain', 'Mountain', 'All Dragon, Winged Beast and Thunder monsters on the field gain 200 ATK/DEF.', ['Dragon', 'Winged Beast', 'Thunder']);
fieldSpell('sogen', 'Sogen', 'All Warrior and Beast-Warrior monsters on the field gain 200 ATK/DEF.', ['Warrior', 'Beast-Warrior']);
fieldSpell('umi', 'Umi', 'All Fish, Sea Serpent, Thunder and Aqua monsters on the field gain 200 ATK/DEF; all Machine and Pyro monsters lose 200 ATK/DEF.', ['Fish', 'Sea Serpent', 'Thunder', 'Aqua'], ['Machine', 'Pyro']);
fieldSpell('wasteland', 'Wasteland', 'All Dinosaur, Zombie and Rock monsters on the field gain 200 ATK/DEF.', ['Dinosaur', 'Zombie', 'Rock']);
fieldSpell('yami', 'Yami', 'All Fiend and Spellcaster monsters on the field gain 200 ATK/DEF; all Fairy monsters lose 200 ATK/DEF.', ['Fiend', 'Spellcaster'], ['Fairy']);

equipSpell('beast_fangs', 'Beast Fangs', 'Beast', 'Equip only to a Beast monster you control. It gains 300 ATK/DEF.');
equipSpell('book_of_secret_arts', 'Book of Secret Arts', 'Spellcaster', 'Equip only to a Spellcaster monster you control. It gains 300 ATK/DEF.');
equipSpell('dark_energy', 'Dark Energy', 'Fiend', 'Equip only to a Fiend monster you control. It gains 300 ATK/DEF.');
equipSpell('electro_whip', 'Electro-Whip', 'Thunder', 'Equip only to a Thunder monster you control. It gains 300 ATK/DEF.');
equipSpell('follow_wind', 'Follow Wind', 'Winged Beast', 'Equip only to a Winged Beast monster you control. It gains 300 ATK/DEF.');
equipSpell('laser_cannon_armor', 'Laser Cannon Armor', 'Insect', 'Equip only to an Insect monster you control. It gains 300 ATK/DEF.');
equipSpell('machine_conversion_factory', 'Machine Conversion Factory', 'Machine', 'Equip only to a Machine monster you control. It gains 300 ATK/DEF.');
equipSpell('mystical_moon', 'Mystical Moon', 'Beast-Warrior', 'Equip only to a Beast-Warrior monster you control. It gains 300 ATK/DEF.');
equipSpell('power_of_kaishin', 'Power of Kaishin', 'Aqua', 'Equip only to an Aqua monster you control. It gains 300 ATK/DEF.');
equipSpell('raise_body_heat', 'Raise Body Heat', 'Dinosaur', 'Equip only to a Dinosaur monster you control. It gains 300 ATK/DEF.');
equipSpell('silver_bow_and_arrow', 'Silver Bow and Arrow', 'Fairy', 'Equip only to a Fairy monster you control. It gains 300 ATK/DEF.');
equipSpell('vile_germs', 'Vile Germs', 'Plant', 'Equip only to a Plant monster you control. It gains 300 ATK/DEF.');
equipSpell('violet_crystal', 'Violet Crystal', 'Zombie', 'Equip only to a Zombie monster you control. It gains 300 ATK/DEF.');

spell('final_flame', 'Final Flame', 'normal', 'Inflict 600 damage to your opponent.', fx({ burn: 600 }));
spell('sparks', 'Sparks', 'normal', 'Inflict 200 damage to your opponent.', fx({ burn: 200 }));
spell('goblins_secret_remedy', "Goblin's Secret Remedy", 'normal', 'Gain 600 Life Points.', fx({ heal: 600 }));
spell('red_medicine', 'Red Medicine', 'normal', 'Gain 500 Life Points.', fx({ heal: 500 }));

const gyMonsters = (H, s, p) => s.players[p].gy.filter((u) => H.def(s.cards[u]).kind === 'monster');
spell('gravedigger_ghoul', 'Gravedigger Ghoul', 'normal', "Banish up to 2 monsters from your opponent's Graveyard.", {
  speed: 1,
  canActivate: (H, s, ctrl) => gyMonsters(H, s, 1 - ctrl).length > 0,
  resolve: (H, s, link) => { H.ask(s, { player: link.ctrl, kind: 'gy', options: gyMonsters(H, s, 1 - link.ctrl), count: 2, stage: 'banish', link }); },
  stages: { banish: (H, s, link, picked) => picked.forEach((u) => H.banish(s, u)) },
});

spell('remove_trap', 'Remove Trap', 'normal', 'Target 1 face-up Trap Card on the field; destroy it.', fx({ target: { who: 'both', kind: 'trap', faceUp: true }, do: 'destroy' }));
spell('stop_defense', 'Stop Defense', 'normal', 'Target 1 face-up Defense Position monster your opponent controls; change it to Attack Position.', fx({ target: { who: 'opp', faceUp: true, pos: 'def' }, do: 'attack' }));
spell('swords_of_revealing_light', 'Swords of Revealing Light', 'normal',
  "Flip all monsters your opponent controls face-up. This card stays on the field for 3 of your opponent's turns (destroyed at the End Phase of the 3rd); your opponent's monsters cannot declare an attack while it is face-up.", {
  speed: 1, stays: true,
  noAttack: true,
  canActivate: () => true,
  resolve: (H, s, link) => {
    for (const c of H.monsters(s, 1 - link.ctrl)) H.reveal(s, c.uid);
    const me = s.cards[link.uid]; if (me) me.timer = 3;
  },
  endPhase: (H, s, c, turnPlayer) => { if (turnPlayer !== c.ctrl && --c.timer <= 0) H.destroy(s, c.uid); },
});

// ---- MRD Spells ----
spell('block_attack', 'Block Attack', 'normal', 'Target 1 face-up Attack Position monster your opponent controls; change that target to face-up Defense Position.', fx({ target: { who: 'opp', faceUp: true, pos: 'atk' }, do: 'defense' }));

spell('tremendous_fire', 'Tremendous Fire', 'normal', "Inflict 1000 points of damage to your opponent's Life Points and 500 points of damage to your Life Points.", {
  speed: 1,
  canActivate: () => true,
  resolve: (H, s, link) => {
    H.damage(s, 1 - link.ctrl, 1000);
    H.damage(s, link.ctrl, 500);
  },
});

spell('soul_release', 'Soul Release', 'normal', 'Target up to 5 cards in any Graveyard(s); banish them.', {
  speed: 1,
  canActivate: (H, s) => [0, 1].some((p) => s.players[p].gy.some((u) => s.cards[u].id)),
  resolve: (H, s, link) => {
    const gyCards = [0, 1].flatMap((p) => s.players[p].gy.filter((u) => s.cards[u].id));
    if (!gyCards.length) return;
    H.ask(s, { player: link.ctrl, kind: 'gy', options: gyCards, count: Math.min(5, gyCards.length), stage: 'banish', link });
  },
  stages: { banish: (H, s, link, picked) => picked.forEach((u) => H.banish(s, u)) },
});

spell('tribute_to_the_doomed', 'Tribute to the Doomed', 'normal', 'Discard 1 card, then target 1 monster on the field; destroy it.', {
  speed: 1,
  targets: (H, s) => [0, 1].flatMap((p) => H.monsters(s, p).map((c) => c.uid)),
  canActivate: (H, s, ctrl, self) => {
    const otherInHand = s.players[ctrl].hand.filter((u) => u !== self.uid).length;
    const hasMonsters = [0, 1].some((p) => H.monsters(s, p).length > 0);
    return otherInHand >= 1 && hasMonsters;
  },
  resolve: (H, s, link) => {
    const inHand = s.players[link.ctrl].hand;
    if (!inHand.length) {
      if (link.target && s.cards[link.target]?.loc === 'mz') H.destroy(s, link.target);
      return;
    }
    H.ask(s, { player: link.ctrl, kind: 'hand', options: inHand, count: 1, stage: 'discard', link });
  },
  stages: {
    discard: (H, s, link, picked) => {
      picked.forEach((u) => H.discard(s, u));
      if (link.target && s.cards[link.target]?.loc === 'mz') H.destroy(s, link.target);
    },
  },
});

spell('the_cheerful_coffin', 'The Cheerful Coffin', 'normal', 'Discard up to 3 Monster Cards from your hand to the Graveyard.', {
  speed: 1,
  canActivate: (H, s, ctrl, self) => s.players[ctrl].hand.some((u) => u !== self.uid && H.def(s.cards[u]).kind === 'monster'),
  resolve: (H, s, link) => {
    const mons = s.players[link.ctrl].hand.filter((u) => H.def(s.cards[u]).kind === 'monster');
    if (!mons.length) return;
    H.ask(s, { player: link.ctrl, kind: 'hand', options: mons, count: Math.min(3, mons.length), stage: 'discard', link });
  },
  stages: { discard: (H, s, link, picked) => picked.forEach((u) => H.discard(s, u)) },
});

spell('share_the_pain', 'Share the Pain', 'normal', 'Tribute 1 monster; make your opponent Tribute 1 monster.', {
  speed: 1,
  canActivate: (H, s, ctrl) => H.monsters(s, ctrl).length >= 1 && H.monsters(s, 1 - ctrl).length >= 1,
  resolve: (H, s, link) => {
    const mine = H.monsters(s, link.ctrl).map((c) => c.uid);
    if (!mine.length || !H.monsters(s, 1 - link.ctrl).length) return;
    H.ask(s, { player: link.ctrl, kind: 'board', options: mine, count: 1, stage: 'mine', link });
  },
  stages: {
    mine: (H, s, link, picked) => {
      link.tribute1 = picked[0];
      const theirs = H.monsters(s, 1 - link.ctrl).map((c) => c.uid);
      if (!theirs.length) {
        if (link.tribute1 && s.cards[link.tribute1]?.loc === 'mz') H.destroy(s, link.tribute1);
        return;
      }
      H.ask(s, { player: 1 - link.ctrl, kind: 'board', options: theirs, count: 1, stage: 'theirs', link });
    },
    theirs: (H, s, link, picked) => {
      if (link.tribute1 && s.cards[link.tribute1]?.loc === 'mz') H.destroy(s, link.tribute1);
      if (picked[0] && s.cards[picked[0]]?.loc === 'mz') H.destroy(s, picked[0]);
    },
  },
});

// ---- Traps ----
trap('dragon_capture_jar', 'Dragon Capture Jar', 'Change all face-up Dragon monsters on the field to Defense Position. While this card is face-up, they cannot change their battle positions.', {
  speed: 2, stays: true,
  lockPos: (d) => d.type === 'Dragon',
  canActivate: (H, s) => [0, 1].some((p) => H.monsters(s, p).some((c) => c.faceUp && c.pos === 'atk' && H.def(c).type === 'Dragon')),
  resolve: (H, s) => [0, 1].forEach((p) => H.monsters(s, p).forEach((c) => { if (c.faceUp && H.def(c).type === 'Dragon') H.setPosition(s, c.uid, 'def'); })),
});
CARDS.dragon_capture_jar.sub = 'continuous';
trap('two_pronged_attack', 'Two-Pronged Attack', 'Destroy 2 monsters you control and 1 monster your opponent controls.', {
  speed: 2,
  canActivate: (H, s, ctrl) => H.monsters(s, ctrl).length >= 2 && H.monsters(s, 1 - ctrl).length >= 1,
  resolve: (H, s, link) => {
    if (H.monsters(s, link.ctrl).length < 2 || !H.monsters(s, 1 - link.ctrl).length) return;
    H.ask(s, { player: link.ctrl, kind: 'board', options: H.monsters(s, link.ctrl).map((c) => c.uid), count: 2, stage: 'mine', link });
  },
  stages: {
    mine: (H, s, link, picked) => { link.mine = picked; H.ask(s, { player: link.ctrl, kind: 'board', options: H.monsters(s, 1 - link.ctrl).map((c) => c.uid), count: 1, stage: 'theirs', link }); },
    theirs: (H, s, link, picked) => [...(link.mine || []), ...picked].forEach((u) => { const c = s.cards[u]; if (c && c.loc === 'mz') H.destroy(s, u); }),
  },
});

// ---- Effect monsters ----
monster('armed_ninja', 'Armed Ninja', 1, 300, 300, 'Warrior', 'EARTH', fx({ trigger: 'flip', target: { who: 'both', kind: 'spell', faceUp: true }, do: 'destroy' }), 'FLIP: Target 1 face-up Spell Card on the field; destroy it.');
monster('reaper_of_the_cards', 'Reaper of the Cards', 5, 1380, 1930, 'Fiend', 'DARK', fx({ trigger: 'flip', target: { who: 'both', kind: 'trap', faceUp: true }, do: 'destroy' }), 'FLIP: Target 1 face-up Trap Card on the field; destroy it.');
monster('princess_of_tsurugi', 'Princess of Tsurugi', 3, 900, 700, 'Warrior', 'WIND', {
  speed: 1,
  trigger: 'flip',
  resolve: (H, s, link) => {
    const opp = 1 - link.ctrl;
    const n = H.spellTraps(s, opp).length;
    if (n > 0) H.damage(s, opp, n * 500);
  },
}, "FLIP: Inflict 500 damage to your opponent for each Spell and Trap Card on your opponent's side of the field.");
monster('dragon_piper', 'Dragon Piper', 3, 200, 1800, 'Pyro', 'FIRE', {
  speed: 1,
  trigger: 'flip',
  resolve: (H, s) => {
    let destroyed = false;
    for (const p of [0, 1]) {
      for (const c of H.spellTraps(s, p)) {
        if (c.faceUp && c.id === 'dragon_capture_jar') {
          H.destroy(s, c.uid);
          destroyed = true;
        }
      }
    }
    if (destroyed) {
      for (const p of [0, 1]) {
        for (const c of H.monsters(s, p)) {
          if (c.faceUp && H.def(c).type === 'Dragon') {
            H.setPosition(s, c.uid, 'atk');
          }
        }
      }
    }
  },
}, 'FLIP: Destroy all face-up "Dragon Capture Jar"(s) on the field. If you destroy any, change all face-up Dragon-Type monsters on the field to Attack Position.');
monster('exodia_the_forbidden_one', 'Exodia the Forbidden One', 3, 1000, 1000, 'Spellcaster', 'DARK');
CARDS.exodia_the_forbidden_one.text = 'If you have this card and "Right Leg", "Left Leg", "Right Arm" and "Left Arm of the Forbidden One" in your hand, you win the Duel.';

// ---- Fusion Spell & Monsters ----------------------------------------------------------------------------------
spell('polymerization', 'Polymerization', 'normal',
  'Send Fusion Material Monsters that are listed on a Fusion Monster Card from your hand or on your side of the field to the Graveyard, and Special Summon that Fusion Monster from your Extra Deck.', {
    speed: 1,
    canActivate: (H, s, ctrl) => H.canFusionSummon(H, s, ctrl),
    resolve: (H, s, link) => {
      const pool = H.availableMaterials(s, link.ctrl);
      const hasFree = H.freeMZ(s, link.ctrl) > 0;
      const opts = s.players[link.ctrl].extra.filter((u) => {
        const d = H.def(s.cards[u]);
        return d && d.sub === 'fusion' && H.findMaterialCombo(s.cards, d.materials, pool, hasFree) != null;
      });
      if (!opts.length) return;
      H.ask(s, { player: link.ctrl, kind: 'extra', options: opts, count: 1, stage: 'pickFusion', link });
    },
    stages: {
      pickFusion: (H, s, link, picked) => {
        const fusionUid = picked[0];
        link.fusionUid = fusionUid;
        const fusionDef = H.def(s.cards[fusionUid]);
        if (!fusionDef) return;
        const mats = fusionDef.materials;
        const pool = H.availableMaterials(s, link.ctrl);
        const hasFree = H.freeMZ(s, link.ctrl) > 0;
        const opts = H.getValidFirstMaterials(s.cards, mats, pool, hasFree);
        if (!opts.length) return;
        H.ask(s, { player: link.ctrl, kind: 'material', options: opts, count: 1, stage: 'pickMat1', link });
      },
      pickMat1: (H, s, link, picked) => {
        const mat1Uid = picked[0];
        link.mat1Uid = mat1Uid;
        const fusionDef = H.def(s.cards[link.fusionUid]);
        if (!fusionDef) return;
        const mats = fusionDef.materials;
        const pool = H.availableMaterials(s, link.ctrl);
        const hasFree = H.freeMZ(s, link.ctrl) > 0;
        const opts = H.getValidSecondMaterials(s.cards, mats, pool, hasFree, mat1Uid);
        if (!opts.length) return;
        H.ask(s, { player: link.ctrl, kind: 'material', options: opts, count: 1, stage: 'pickMat2', link });
      },
      pickMat2: (H, s, link, picked) => {
        const mat2Uid = picked[0];
        link.mat2Uid = mat2Uid;
        const fusionDef = H.def(s.cards[link.fusionUid]);
        if (!fusionDef) return;
        if (fusionDef.materials.length === 2) {
          H.fusionSummon(s, link.fusionUid, link.ctrl, [link.mat1Uid, mat2Uid]);
          return;
        }
        const mats = fusionDef.materials;
        const pool = H.availableMaterials(s, link.ctrl);
        const hasFree = H.freeMZ(s, link.ctrl) > 0;
        const opts = H.getValidThirdMaterials(s.cards, mats, pool, hasFree, link.mat1Uid, mat2Uid);
        if (!opts.length) return;
        H.ask(s, { player: link.ctrl, kind: 'material', options: opts, count: 1, stage: 'pickMat3', link });
      },
      pickMat3: (H, s, link, picked) => {
        const mat3Uid = picked[0];
        H.fusionSummon(s, link.fusionUid, link.ctrl, [link.mat1Uid, link.mat2Uid, mat3Uid]);
      },
    },
  });

// LOB Fusion Monsters (10) + Blue-Eyes Ultimate Dragon
fusionMonster('fusionist', 'Fusionist', 3, 900, 700, 'Beast', 'EARTH', ['Petit Angel', 'Mystical Sheep #2']);
fusionMonster('metal_dragon', 'Metal Dragon', 6, 1850, 1700, 'Machine', 'WIND', ['Steel Ogre Grotto #1', 'Lesser Dragon']);
fusionMonster('darkfire_dragon', 'Darkfire Dragon', 4, 1500, 1250, 'Dragon', 'DARK', ['Firegrass', 'Petit Dragon']);
fusionMonster('charubin_the_fire_knight', 'Charubin the Fire Knight', 3, 1100, 800, 'Pyro', 'FIRE', ['Monster Egg', 'Hinotama Soul']);
fusionMonster('flame_swordsman', 'Flame Swordsman', 5, 1800, 1600, 'Warrior', 'FIRE', ['Flame Manipulator', 'Masaki the Legendary Swordsman']);
fusionMonster('karbonala_warrior', 'Karbonala Warrior', 4, 1500, 1200, 'Warrior', 'EARTH', ['M-Warrior #1', 'M-Warrior #2']);
fusionMonster('flame_ghost', 'Flame Ghost', 3, 1000, 800, 'Zombie', 'DARK', ['Skull Servant', 'Dissolverock']);
fusionMonster('gaia_the_dragon_champion', 'Gaia the Dragon Champion', 7, 2600, 2100, 'Dragon', 'WIND', ['Gaia The Fierce Knight', 'Curse of Dragon']);
fusionMonster('dragoness_the_wicked_knight', 'Dragoness the Wicked Knight', 3, 1200, 900, 'Warrior', 'WIND', ['Armaill', 'One-Eyed Shield Dragon']);
fusionMonster('flower_wolf', 'Flower Wolf', 5, 1800, 1400, 'Beast', 'EARTH', ['Silver Fang', 'Darkworld Thorns']);
fusionMonster('blue_eyes_ultimate_dragon', 'Blue-Eyes Ultimate Dragon', 12, 4500, 3800, 'Dragon', 'LIGHT', ['Blue-Eyes White Dragon', 'Blue-Eyes White Dragon', 'Blue-Eyes White Dragon']);

// MRD Fusion Monsters (15)
fusionMonster('skull_knight', 'Skull Knight', 7, 2650, 2250, 'Spellcaster', 'DARK', ['Tainted Wisdom', 'Ancient Brain']);
fusionMonster('kaminari_attack', 'Kaminari Attack', 5, 1900, 1400, 'Thunder', 'WIND', ['Ocubeam', 'Mega Thunderball']);
fusionMonster('black_skull_dragon', 'Black Skull Dragon', 9, 3200, 2500, 'Dragon', 'DARK', ['Summoned Skull', 'Red-Eyes Black Dragon']);
fusionMonster('empress_judge', 'Empress Judge', 6, 2100, 1700, 'Warrior', 'EARTH', ["Queen's Double", 'Hibikime']);
fusionMonster('roaring_ocean_snake', 'Roaring Ocean Snake', 6, 2100, 1800, 'Aqua', 'WATER', ['Mystic Lamp', 'Hyosube']);
fusionMonster('bickuribox', 'Bickuribox', 7, 2300, 2000, 'Fiend', 'DARK', ['Crass Clown', 'Dream Clown']);
fusionMonster('deepsea_shark', 'Deepsea Shark', 5, 1900, 1600, 'Fish', 'WATER', ['Bottom Dweller', 'Tongyo']);
fusionMonster('thousand_dragon', 'Thousand Dragon', 7, 2400, 2000, 'Dragon', 'WIND', ['Time Wizard', 'Baby Dragon']);
fusionMonster('giltia_the_d_knight', 'Giltia the D. Knight', 5, 1850, 1500, 'Warrior', 'LIGHT', ['Guardian of the Labyrinth', 'Protector of the Throne']);
fusionMonster('twin_headed_thunder_dragon', 'Twin-Headed Thunder Dragon', 7, 2800, 2100, 'Thunder', 'LIGHT', ['Thunder Dragon', 'Thunder Dragon']);
fusionMonster('musician_king', 'Musician King', 5, 1750, 1500, 'Spellcaster', 'LIGHT', ['Witch of the Black Forest', 'Lady of Faith']);
fusionMonster('punished_eagle', 'Punished Eagle', 6, 2100, 1800, 'Winged Beast', 'WIND', ['Blue-Winged Crown', 'Niwatori']);
fusionMonster('cyber_saurus', 'Cyber Saurus', 5, 1800, 1400, 'Machine', 'EARTH', ['Blast Juggler', 'Two-Headed King Rex']);
fusionMonster('rabid_horseman', 'Rabid Horseman', 6, 2000, 1700, 'Beast-Warrior', 'EARTH', ['Battle Ox', 'Mystic Horseman']);
fusionMonster('labyrinth_tank', 'Labyrinth Tank', 7, 2400, 2400, 'Machine', 'DARK', ['Giga-Tech Wolf', 'Cannon Soldier']);

// ---- Ritual Spell & Monsters ----------------------------------------------------------------------------------
spell('chaos_form', 'Chaos Form', 'normal',
  'This card can be used to Ritual Summon any "Chaos" or "Black Luster Soldier" Ritual Monster. You must also Tribute monsters from your hand or field, and/or banish "Blue-Eyes White Dragon" or "Dark Magician" from your GY, whose total Levels equal the Level of the Chaos or "Black Luster Soldier" Ritual Monster you Ritual Summon.', {
    speed: 1,
    canActivate: (H, s, ctrl) => {
      const hasFree = H.freeMZ(s, ctrl) > 0;
      return s.players[ctrl].hand.some((u) => {
        const d = H.def(s.cards[u]);
        if (!d || d.sub !== 'ritual' || (!d.name.includes('Chaos') && !d.name.includes('Black Luster Soldier'))) return false;
        const pool = H.availableRitualTributes(s, ctrl, true, [u]);
        return H.findRitualTributeCombo(s.cards, pool, d.level, true, hasFree) != null;
      });
    },
    resolve: (H, s, link) => {
      const hasFree = H.freeMZ(s, link.ctrl) > 0;
      const opts = s.players[link.ctrl].hand.filter((u) => {
        const d = H.def(s.cards[u]);
        if (!d || d.sub !== 'ritual' || (!d.name.includes('Chaos') && !d.name.includes('Black Luster Soldier'))) return false;
        const pool = H.availableRitualTributes(s, link.ctrl, true, [u]);
        return H.findRitualTributeCombo(s.cards, pool, d.level, true, hasFree) != null;
      });
      if (!opts.length) return;
      H.ask(s, { player: link.ctrl, kind: 'ritual', options: opts, count: 1, stage: 'pickRitual', link });
    },
    stages: {
      pickRitual: (H, s, link, picked) => {
        const ritualUid = picked[0];
        link.ritualUid = ritualUid;
        link.pickedTributes = [];
        const ritualDef = H.def(s.cards[ritualUid]);
        if (!ritualDef) return;
        const reqLevel = ritualDef.level;
        link.reqLevel = reqLevel;
        const pool = H.availableRitualTributes(s, link.ctrl, true, [ritualUid]);
        const hasFree = H.freeMZ(s, link.ctrl) > 0;
        const opts = H.getValidNextRitualTributes(s.cards, pool, reqLevel, [], true, hasFree);
        if (!opts.length) return;
        H.ask(s, { player: link.ctrl, kind: 'tribute', options: opts, count: 1, stage: 'pickTribute', link });
      },
      pickTribute: (H, s, link, picked) => {
        const tribUid = picked[0];
        link.pickedTributes.push(tribUid);
        const currentSum = link.pickedTributes.reduce((sum, u) => sum + (H.def(s.cards[u])?.level || 0), 0);
        if (currentSum === link.reqLevel) {
          H.ritualSummon(s, link.ritualUid, link.ctrl, link.pickedTributes);
          return;
        }
        const pool = H.availableRitualTributes(s, link.ctrl, true, [link.ritualUid]);
        const hasFree = H.freeMZ(s, link.ctrl) > 0;
        const opts = H.getValidNextRitualTributes(s.cards, pool, link.reqLevel, link.pickedTributes, true, hasFree);
        if (!opts.length) return;
        H.ask(s, { player: link.ctrl, kind: 'tribute', options: opts, count: 1, stage: 'pickTribute', link });
      },
    },
  });

ritualMonster('blue_eyes_chaos_max_dragon', 'Blue-Eyes Chaos MAX Dragon', 8, 4000, 0, 'Dragon', 'DARK', {
  indestructible: true,
  targetImmune: true,
  piercing: 2,
}, 'You can Ritual Summon this card with "Chaos Form". Must be Ritual Summoned. Cannot be targeted, or destroyed by, an opponent\'s card effects. If this card attacks a Defense Position monster, inflict double piercing battle damage.');

ritualMonster('blue_eyes_chaos_dragon', 'Blue-Eyes Chaos Dragon', 8, 3000, 0, 'Dragon', 'DARK', {
  indestructible: true,
}, 'You can Ritual Summon this card with "Chaos Form". Must be Ritual Summoned. Cannot be destroyed by your opponent\'s card effects.');

// ---- Tuners & Synchro Monsters --------------------------------------------------------------------------------
monster('the_white_stone_of_legend', 'The White Stone of Legend', 1, 300, 250, 'Dragon', 'LIGHT', {
  speed: 1, trigger: 'sentToGy', tuner: true,
  resolve: (H, s, link) => {
    const opts = s.players[link.ctrl].deck.filter((u) => {
      const d = H.def(s.cards[u]);
      return d && (d.id === 'blue_eyes_white_dragon' || d.name === 'Blue-Eyes White Dragon');
    });
    if (!opts.length) return;
    H.ask(s, { player: link.ctrl, kind: 'deck', options: opts, stage: 'add', link });
  },
  stages: { add: (H, s, link, picked) => H.searchToHand(s, picked[0]) },
}, 'If this card is sent to the Graveyard: Add 1 "Blue-Eyes White Dragon" from your Deck to your hand.', true);

monster('sage_with_eyes_of_blue', 'Sage with Eyes of Blue', 1, 0, 1500, 'Spellcaster', 'LIGHT', {
  speed: 1, trigger: 'summoned', tuner: true,
  canActivate: (H, s, ctrl, self, ev) => ev && ev.kind === 'summoned' && ev.uid === self.uid,
  resolve: (H, s, link) => {
    const opts = s.players[link.ctrl].deck.filter((u) => {
      const d = H.def(s.cards[u]);
      return d && d.kind === 'monster' && d.level === 1 && d.attr === 'LIGHT' && (d.tuner || d.effect?.tuner) && d.id !== 'sage_with_eyes_of_blue';
    });
    if (!opts.length) return;
    H.ask(s, { player: link.ctrl, kind: 'deck', options: opts, stage: 'add', link });
  },
  stages: { add: (H, s, link, picked) => H.searchToHand(s, picked[0]) },
}, 'When this card is Normal Summoned: You can add 1 Level 1 LIGHT Tuner monster from your Deck to your hand, except "Sage with Eyes of Blue".', true);

synchroMonster('azure_eyes_silver_dragon', 'Azure-Eyes Silver Dragon', 9, 2500, 3000, 'Dragon', 'LIGHT',
  { tuner: 1, nonTuner: (d) => d && d.kind === 'monster' && (!d.effect || d.sub === 'normal') },
  {
    speed: 1, trigger: 'summoned',
    canActivate: (H, s, ctrl, self, ev) => ev && ev.kind === 'summoned' && ev.uid === self.uid,
    resolve: (H, s, link) => {
      s.dragonProtection = s.dragonProtection || {};
      s.dragonProtection[link.ctrl] = s.turn + 2;
    },
    standby: (H, s, c, p) => {
      if (H.freeMZ(s, p) <= 0) return;
      const opts = s.players[p].gy.filter((u) => {
        const d = H.def(s.cards[u]);
        return d && d.kind === 'monster' && (!d.effect || d.sub === 'normal');
      });
      if (opts.length) {
        H.specialSummon(s, opts[0], p, 'def');
      }
    },
  },
  '1 Tuner + 1+ non-Tuner Normal Monsters. If this card is Special Summoned: Until the end of the next turn, neither player can target Dragon monsters you currently control with card effects, also they cannot be destroyed by card effects. Once per turn, during your Standby Phase: You can target 1 Normal Monster in your GY; Special Summon it.'
);

synchroMonster('blue_eyes_spirit_dragon', 'Blue-Eyes Spirit Dragon', 9, 2500, 3000, 'Dragon', 'LIGHT',
  { tuner: 1, nonTuner: (d) => d && (d.name?.includes('Blue-Eyes') || d.id === 'blue_eyes_white_dragon') },
  {
    speed: 1,
    canActivate: (H, s, ctrl, self) => self.loc === 'mz' && self.faceUp && s.players[ctrl].extra.some((u) => {
      const d = H.def(s.cards[u]);
      return d && d.sub === 'synchro' && d.attr === 'LIGHT' && d.type === 'Dragon' && d.id !== 'blue_eyes_spirit_dragon';
    }),
    resolve: (H, s, link) => {
      H.sendToGy(s, link.uid, 'tribute');
      const opts = s.players[link.ctrl].extra.filter((u) => {
        const d = H.def(s.cards[u]);
        return d && d.sub === 'synchro' && d.attr === 'LIGHT' && d.type === 'Dragon' && d.id !== 'blue_eyes_spirit_dragon';
      });
      if (opts.length) H.specialSummon(s, opts[0], link.ctrl, 'def');
    },
  },
  '1 Tuner + 1+ non-Tuner "Blue-Eyes" monsters. Neither player can Special Summon 2 or more monsters at the same time. You can Tribute this Synchro Summoned card; Special Summon 1 LIGHT Dragon Synchro Monster from your Extra Deck in Defense Position, except "Blue-Eyes Spirit Dragon".'
);

monster('blue_eyes_alternative_white_dragon', 'Blue-Eyes Alternative White Dragon', 8, 3000, 2500, 'Dragon', 'LIGHT', {
  speed: 1,
  canActivate: (H, s, ctrl, self) => self.loc === 'mz' && self.faceUp && !self.usedIgnition && H.monsters(s, 1 - ctrl).length > 0,
  targets: (H, s, ctrl) => H.monsters(s, 1 - ctrl).map((c) => c.uid),
  resolve: (H, s, link) => {
    const self = s.cards[link.uid];
    if (self) {
      self.usedIgnition = true;
      self.attacked = true;
    }
    if (link.target != null) H.destroy(s, link.target);
  },
}, 'Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand) by revealing "Blue-Eyes White Dragon" in your hand. This card\'s name becomes "Blue-Eyes White Dragon" while on the field or in the GY. Once per turn: You can target 1 monster your opponent controls; destroy it. This card cannot attack the turn this effect is activated.');
CARDS['blue_eyes_alternative_white_dragon'].noNormalSummon = true;
CARDS['blue_eyes_alternative_white_dragon'].specialFromHand = {
  canSpecial: (H, s, p, self) => s.players[p].hand.some((u) => u !== self.uid && (H.def(s.cards[u])?.id === 'blue_eyes_white_dragon' || H.def(s.cards[u])?.name === 'Blue-Eyes White Dragon')),
  resolve: (H, s, p, self) => {
    const bewd = s.players[p].hand.find((u) => u !== self.uid && (H.def(s.cards[u])?.id === 'blue_eyes_white_dragon' || H.def(s.cards[u])?.name === 'Blue-Eyes White Dragon'));
    if (bewd) H.reveal?.(s, bewd, p);
  }
};
CARDS['blue_eyes_alternative_white_dragon'].asCard = (c, base) => (c.loc === 'mz' || c.loc === 'gy') ? { ...base, name: 'Blue-Eyes White Dragon' } : base;

monster('the_white_stone_of_ancients', 'The White Stone of Ancients', 1, 600, 500, 'Dragon', 'LIGHT', {
  speed: 1,
  endPhaseGy: (H, s, c, p) => {
    if (H.freeMZ(s, p) <= 0) return;
    const opts = s.players[p].deck.filter((u) => {
      const d = H.def(s.cards[u]);
      return d && d.kind === 'monster' && (d.id === 'blue_eyes_white_dragon' || d.name?.includes('Blue-Eyes'));
    });
    if (opts.length) H.specialSummon(s, opts[0], p, 'atk');
  },
  gyIgnition: {
    canActivate: (H, s, p, self) => s.players[p].gy.some((u) => u !== self.uid && (H.def(s.cards[u])?.id === 'blue_eyes_white_dragon' || H.def(s.cards[u])?.name?.includes('Blue-Eyes'))),
    targets: (H, s, p, self) => s.players[p].gy.filter((u) => u !== self.uid && (H.def(s.cards[u])?.id === 'blue_eyes_white_dragon' || H.def(s.cards[u])?.name?.includes('Blue-Eyes'))),
    resolve: (H, s, p, self, target) => {
      H.banish(s, self.uid);
      if (target != null) {
        const tc = s.cards[target];
        if (tc && tc.loc === 'gy') {
          H.detach(s, tc);
          H.attach(s, tc, 'hand');
        }
      }
    }
  }
}, 'Once per turn, during the End Phase, if this card is in the GY because it was sent there this turn: You can Special Summon 1 "Blue-Eyes" monster from your Deck. You can banish this card from your GY, then target 1 "Blue-Eyes" monster in your GY; add it to your hand.', true);

monster('dragon_spirit_of_white', 'Dragon Spirit of White', 8, 2500, 2000, 'Dragon', 'LIGHT', {
  speed: 1, trigger: 'summoned',
  canActivate: (H, s, ctrl, self, ev) => ev && ev.kind === 'summoned' && ev.uid === self.uid && H.spellTraps(s, 1 - ctrl).length > 0,
  targets: (H, s, ctrl) => H.spellTraps(s, 1 - ctrl).map((c) => c.uid),
  resolve: (H, s, link) => {
    if (link.target != null) H.banish(s, link.target);
  }
}, '(This card is always treated as a "Blue-Eyes" card.) This card is treated as a Normal Monster while in the hand or GY. When this card is Normal or Special Summoned: You can target 1 Spell/Trap your opponent controls; banish it. (Quick Effect): You can Tribute this card; Special Summon 1 "Blue-Eyes White Dragon" from your hand.');
CARDS['dragon_spirit_of_white'].asCard = (c, base) => (c.loc === 'hand' || c.loc === 'gy') ? { ...base, sub: 'normal' } : base;
CARDS['dragon_spirit_of_white'].effect2 = {
  speed: 2,
  canActivate: (H, s, ctrl, self) => self.loc === 'mz' && self.faceUp && s.players[ctrl].hand.some((u) => { const d = H.def(s.cards[u]); return d && (d.id === 'blue_eyes_white_dragon' || d.name === 'Blue-Eyes White Dragon'); }),
  resolve: (H, s, link) => {
    H.sendToGy(s, link.uid, 'tribute');
    const bewd = s.players[link.ctrl].hand.find((u) => { const d = H.def(s.cards[u]); return d && (d.id === 'blue_eyes_white_dragon' || d.name === 'Blue-Eyes White Dragon'); });
    if (bewd != null) H.specialSummon(s, bewd, link.ctrl, 'atk');
  }
};

fusionMonster('blue_eyes_twin_burst_dragon', 'Blue-Eyes Twin Burst Dragon', 10, 3000, 2500, 'Dragon', 'LIGHT',
  ['blue_eyes_white_dragon', 'blue_eyes_white_dragon'],
  {
    battleIndestructible: true,
    attacks: 2,
    afterBattleBanish: true,
  },
  '2 "Blue-Eyes White Dragon". Must be either Fusion Summoned, or Special Summoned by sending the above monsters you control to the GY. Cannot be destroyed by battle. This card can make up to 2 attacks on monsters during each Battle Phase. At the end of the Damage Step, if this card attacked an opponent\'s monster, but the opponent\'s monster was not destroyed by the battle: You can banish that opponent\'s monster.'
);
CARDS['blue_eyes_twin_burst_dragon'].contactFusion = {
  findCombos: (H, s, p, myMonsters) => {
    const bewds = myMonsters.filter((c) => c.faceUp && H.def(c)?.name === 'Blue-Eyes White Dragon').map((c) => c.uid);
    if (bewds.length < 2) return [];
    const combos = [];
    for (let i = 0; i < bewds.length; i++) {
      for (let j = i + 1; j < bewds.length; j++) {
        combos.push([bewds[i], bewds[j]]);
      }
    }
    return combos;
  }
};

fusionMonster('neo_blue_eyes_ultimate_dragon', 'Neo Blue-Eyes Ultimate Dragon', 12, 4500, 3800, 'Dragon', 'LIGHT',
  ['blue_eyes_white_dragon', 'blue_eyes_white_dragon', 'blue_eyes_white_dragon'],
  { attacks: 3 },
  '3 "Blue-Eyes White Dragon". At the end of the Damage Step, if this Fusion Summoned card attacked: You can attack up to 3 times per Battle Phase. During either player\'s turn, when a card or effect is activated that targets a "Blue-Eyes" monster(s) you control: You can banish this card from your GY; negate the activation, and if you do, destroy that card.'
);

fusionMonster('blue_eyes_tyrant_dragon', 'Blue-Eyes Tyrant Dragon', 8, 3400, 2900, 'Dragon', 'LIGHT',
  ['blue_eyes_white_dragon', (d) => d && d.type === 'Dragon'],
  {
    trapImmune: true,
    attackAll: true,
  },
  '"Blue-Eyes White Dragon" + 1 Dragon monster. Must first be either Fusion Summoned, or Special Summoned by Tributing 1 "Blue-Eyes White Dragon" equipped with a Fusion Monster. Unaffected by Trap Cards or effects. This card can attack all monsters your opponent controls once each.'
);

spell('burst_stream_of_destruction', 'Burst Stream of Destruction', 'normal',
  'If you control a "Blue-Eyes White Dragon": Destroy all monsters your opponent controls. "Blue-Eyes White Dragon" you control cannot attack the turn you activate this card.',
  {
    speed: 1,
    canActivate: (H, s, ctrl) => H.monsters(s, ctrl).some((c) => c.faceUp && H.def(c)?.name === 'Blue-Eyes White Dragon') && H.monsters(s, 1 - ctrl).length > 0,
    resolve: (H, s, link) => {
      for (const c of H.monsters(s, 1 - link.ctrl)) H.destroy(s, c.uid);
      for (const c of H.monsters(s, link.ctrl)) if (H.def(c)?.name === 'Blue-Eyes White Dragon') c.attacked = true;
    }
  }
);

spell('the_melody_of_awakening_dragon', 'The Melody of Awakening Dragon', 'normal',
  'Discard 1 card; add up to 2 Dragon monsters with 3000 or more ATK and 2500 or less DEF from your Deck to your hand.',
  {
    speed: 1,
    canActivate: (H, s, ctrl, self) => s.players[ctrl].hand.length >= 2 && s.players[ctrl].deck.some((u) => {
      const d = H.def(s.cards[u]);
      return d && d.kind === 'monster' && d.type === 'Dragon' && d.atk >= 3000 && d.def <= 2500;
    }),
    resolve: (H, s, link) => {
      const hand = s.players[link.ctrl].hand.filter((u) => u !== link.uid);
      if (!hand.length) return;
      H.ask(s, { player: link.ctrl, kind: 'hand', options: hand, count: 1, stage: 'pickDragons', link });
    },
    stages: {
      pickDragons: (H, s, link, picked) => {
        H.discard(s, picked[0]);
        const dragons = s.players[link.ctrl].deck.filter((u) => {
          const d = H.def(s.cards[u]);
          return d && d.kind === 'monster' && d.type === 'Dragon' && d.atk >= 3000 && d.def <= 2500;
        });
        if (!dragons.length) return;
        const count = Math.min(2, dragons.length);
        H.ask(s, { player: link.ctrl, kind: 'deck', options: dragons, count, stage: 'addDragons', link });
      },
      addDragons: (H, s, link, picked) => {
        for (const u of picked) H.searchToHand(s, u);
      }
    }
  }
);

spell('trade_in', 'Trade-In', 'normal',
  'Discard 1 Level 8 monster; draw 2 cards.',
  {
    speed: 1,
    canActivate: (H, s, ctrl, self) => s.players[ctrl].deck.length >= 2 && s.players[ctrl].hand.some((u) => u !== self.uid && H.def(s.cards[u])?.kind === 'monster' && H.def(s.cards[u])?.level === 8),
    resolve: (H, s, link) => {
      const lv8s = s.players[link.ctrl].hand.filter((u) => u !== link.uid && H.def(s.cards[u])?.kind === 'monster' && H.def(s.cards[u])?.level === 8);
      if (!lv8s.length) return;
      H.ask(s, { player: link.ctrl, kind: 'hand', options: lv8s, count: 1, stage: 'draw', link });
    },
    stages: {
      draw: (H, s, link, picked) => {
        H.discard(s, picked[0]);
        H.draw(s, link.ctrl, 2);
      }
    }
  }
);

trap('the_ultimate_creature_of_destruction', 'The Ultimate Creature of Destruction',
  'Target 1 "Blue-Eyes" monster you control; this turn, that face-up monster is unaffected by card effects, except its own, it cannot be destroyed by battle, also any opponent\'s monster it battles is destroyed at the end of the Damage Step.',
  {
    speed: 2,
    canActivate: (H, s, ctrl) => H.monsters(s, ctrl).some((c) => c.faceUp && (H.def(c)?.id === 'blue_eyes_white_dragon' || H.def(c)?.name?.includes('Blue-Eyes'))),
    targets: (H, s, ctrl) => H.monsters(s, ctrl).filter((c) => c.faceUp && (H.def(c)?.id === 'blue_eyes_white_dragon' || H.def(c)?.name?.includes('Blue-Eyes'))).map((c) => c.uid),
    resolve: (H, s, link) => {
      if (link.target != null) {
        const c = s.cards[link.target];
        if (c) {
          c.unaffected = s.turn;
          c.battleIndestructible = s.turn;
          c.destroyBattledOpponent = s.turn;
        }
      }
    }
  }
);

trap('destined_rivals', 'Destined Rivals',
  'If you control "Blue-Eyes White Dragon" or "Dark Magician": Negate the effects of all face-up monsters your opponent currently controls until the end of this turn.',
  {
    speed: 2,
    canActivate: (H, s, ctrl) => H.monsters(s, ctrl).some((c) => c.faceUp && (H.def(c)?.name === 'Blue-Eyes White Dragon' || H.def(c)?.name === 'Dark Magician')) && H.monsters(s, 1 - ctrl).some((c) => c.faceUp),
    resolve: (H, s, link) => {
      for (const c of H.monsters(s, 1 - link.ctrl)) {
        if (c.faceUp) c.negatedUntil = s.turn;
      }
    }
  }
);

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
// ---- Counter Traps (spell speed 3) and monster Ignition effects ----
trap('magic_jammer', 'Magic Jammer', 'When a Spell Card is activated: Discard 1 card; negate the activation, and if you do, destroy it.', fx({ speed: 3, counter: 'spell', cost: { discard: 1 } }));
trap('seven_tools_of_the_bandit', 'Seven Tools of the Bandit', 'When a Trap Card is activated: Pay 1000 LP; negate the activation, and if you do, destroy it.', fx({ speed: 3, counter: 'trap', cost: { lp: 1000 } }));
trap('horn_of_heaven', 'Horn of Heaven', 'When a monster(s) would be Summoned: Tribute 1 monster; negate the Summon, and if you do, destroy that monster(s).', fx({ speed: 3, when: { opp: 'summon' }, summoned: 'destroy', cost: { tribute: 1 } }));
trap('solemn_judgment', 'Solemn Judgment', 'When a monster(s) would be Summoned, OR a Spell/Trap Card is activated: Pay half your LP; negate the Summon or activation, and if you do, destroy that card.', fx({ speed: 3, when: { opp: 'summon' }, summoned: 'destroy', cost: { lp: 'half' } }));
CARDS.solemn_judgment.effect2 = fx({ speed: 3, counter: 'spelltrap', cost: { lp: 'half' } });
monster('cannon_soldier', 'Cannon Soldier', 4, 1400, 1300, 'Machine', 'DARK', fx({ burn: 500, cost: { tribute: 1 } }), 'You can Tribute 1 monster; inflict 500 damage to your opponent.');
{
  const e = fx({ oncePerTurn: true, cost: { tribute: 1 } });
  e.pay = (H, s, ctrl, self, target) => { self.lastTribute = Math.floor(H.atk(s.cards[target]) / 2); H.sendToGy(s, target, 'tribute'); };
  e.resolve = (H, s, link) => { const c = s.cards[link.uid]; H.damage(s, 1 - link.ctrl, c.lastTribute || 0); };
  monster('catapult_turtle', 'Catapult Turtle', 5, 1000, 2000, 'Aqua', 'WATER', e, "Once per turn: You can Tribute 1 monster; inflict damage to your opponent equal to half the Tributed monster's ATK on the field.");
}

// ---- Monsters with continuous effects: direct attackers, Attribute auras, ATK that follows the board ----
const directAttacker = (id, name, level, atk, def, type, attr) => monster(id, name, level, atk, def, type, attr, { directAttack: true }, "This monster can attack your opponent's Life Points directly.");
directAttacker('jinzo_7', 'Jinzo #7', 2, 500, 400, 'Machine', 'DARK');
directAttacker('leghul', 'Leghul', 1, 300, 350, 'Insect', 'EARTH');
directAttacker('mystic_lamp', 'Mystic Lamp', 1, 400, 300, 'Spellcaster', 'DARK');
directAttacker('ooguchi', 'Ooguchi', 1, 300, 250, 'Aqua', 'WATER');
directAttacker('queens_double', "Queen's Double", 1, 350, 300, 'Warrior', 'EARTH');
directAttacker('rainbow_flower', 'Rainbow Flower', 2, 400, 500, 'Plant', 'EARTH');
const auraMonster = (id, name, level, atk, def, type, attr, up, down) => monster(id, name, level, atk, def, type, attr, { aura: { up, down } },
  `All ${up} monsters on the field gain 500 ATK, also all ${down} monsters on the field lose 400 ATK.`);
auraMonster('bladefly', 'Bladefly', 2, 600, 700, 'Insect', 'WIND', 'WIND', 'EARTH');
auraMonster('hoshiningen', 'Hoshiningen', 2, 500, 700, 'Fairy', 'LIGHT', 'LIGHT', 'DARK');
auraMonster('little_chimera', 'Little Chimera', 2, 600, 550, 'Beast', 'FIRE', 'FIRE', 'WATER');
auraMonster('milus_radiant', 'Milus Radiant', 1, 300, 250, 'Beast', 'EARTH', 'EARTH', 'WIND');
auraMonster('star_boy', 'Star Boy', 2, 550, 500, 'Aqua', 'WATER', 'WATER', 'FIRE');
auraMonster('witchs_apprentice', "Witch's Apprentice", 2, 550, 500, 'Spellcaster', 'DARK', 'DARK', 'LIGHT');
const countNamed = (H, s, c, name) => H.monsters(s, c.ctrl).filter((m) => m.faceUp && H.def(m).name === name).length;
monster('lava_battleguard', 'Lava Battleguard', 5, 1550, 1800, 'Warrior', 'EARTH', { selfAtk: (H, s, c) => 500 * countNamed(H, s, c, 'Swamp Battleguard') }, 'This card gains 500 ATK for each "Swamp Battleguard" you control.');
monster('swamp_battleguard', 'Swamp Battleguard', 5, 1800, 1500, 'Warrior', 'EARTH', { selfAtk: (H, s, c) => 500 * countNamed(H, s, c, 'Lava Battleguard') }, 'This card gains 500 ATK for each "Lava Battleguard" you control.');
monster('muka_muka', 'Muka Muka', 2, 600, 300, 'Rock', 'EARTH', { selfAtk: (H, s, c) => 300 * s.players[c.ctrl].hand.length, selfDef: (H, s, c) => 300 * s.players[c.ctrl].hand.length }, 'This card gains 300 ATK and DEF for each card in your hand.');
monster('shadow_ghoul', 'Shadow Ghoul', 5, 1600, 1300, 'Zombie', 'DARK', { selfAtk: (H, s, c) => 100 * s.players[c.ctrl].gy.filter((u) => H.def(s.cards[u]).kind === 'monster').length }, 'This card gains 100 ATK for each monster in your Graveyard.');

// ---- Battle Damage triggers, Graveyard retrieval ----
monster('masked_sorcerer', 'Masked Sorcerer', 4, 900, 1400, 'Spellcaster', 'DARK', fx({ trigger: 'battleDamage', draw: 1 }), 'When this card inflicts Battle Damage to your opponent\'s Life Points, draw 1 card from your Deck.');
monster('the_bistro_butcher', 'The Bistro Butcher', 4, 1800, 1000, 'Fiend', 'DARK', fx({ trigger: 'battleDamage', oppDraw: 2 }), 'When this card inflicts Battle Damage to your opponent, your opponent draws 2 cards.');
monster('white_magical_hat', 'White Magical Hat', 3, 1000, 700, 'Spellcaster', 'LIGHT', fx({ trigger: 'battleDamage', oppDiscardRandom: 1 }), "When this card inflicts Battle Damage to your opponent's Life Points, your opponent discards 1 card randomly from his/her hand.");
monster('magician_of_faith', 'Magician of Faith', 1, 300, 400, 'Spellcaster', 'LIGHT', fx({ trigger: 'flip', target: { who: 'me', kind: 'spell', where: 'gy' }, do: 'toHand' }), 'FLIP: Target 1 Spell in your GY; add that target to your hand.');
monster('mask_of_darkness', 'Mask of Darkness', 2, 900, 400, 'Fiend', 'DARK', fx({ trigger: 'flip', target: { who: 'me', kind: 'trap', where: 'gy' }, do: 'toHand' }), 'FLIP: Target 1 Trap in your GY; add that target to your hand.');
trap('robbin_goblin', "Robbin' Goblin", "Each time a monster you control inflicts Battle Damage to your opponent, your opponent discards 1 random card.", { speed: 2, stays: true, canActivate: () => true, resolve: () => {} });
CARDS.robbin_goblin.sub = 'continuous';
CARDS.robbin_goblin.effect2 = fx({ trigger: 'battleDamage', oppDiscardRandom: 1 });

// ---- Damage Step Quick Effects, Standby Phase counters, attack costs ----
monster('kuriboh', 'Kuriboh', 1, 300, 200, 'Fiend', 'DARK', {
  speed: 2, trigger: 'damageCalc', fromHand: true,
  canActivate: (H, s, ctrl, self, ev) => self.loc === 'hand' && !!ev && !!s.cards[ev.attacker] && s.cards[ev.attacker].ctrl !== ctrl,
  pay: (H, s, ctrl, self) => H.discard(s, self.uid),
  resolve: (H, s, link) => { if (s.flow) s.flow.noDamageFor = link.ctrl; },
}, 'During damage calculation, if your opponent\'s monster attacks (Quick Effect): You can discard this card; you take no battle damage from that battle.');
const damageGuard = (id, name, atk, def, type, attr) => monster(id, name, 7, atk, def, type, attr, {
  speed: 2, trigger: 'damageCalc',
  canActivate: (H, s, ctrl, self, ev) => self.loc === 'mz' && self.faceUp && !self.usedOnce && !!ev && ev.target === self.uid && s.cards[ev.attacker]?.ctrl !== ctrl,
  resolve: (H, s, link) => { s.cards[link.uid].usedOnce = true; if (s.flow) s.flow.zeroAtk = true; },
}, "During damage calculation in your opponent's turn, if this card is being attacked: You can target the attacking monster; make that target's ATK 0 during damage calculation only (this is a Quick Effect). This effect can only be used once while this card is face-up on the field.");
damageGuard('kazejin', 'Kazejin', 2400, 2200, 'Spellcaster', 'WIND');
damageGuard('sanga_of_the_thunder', 'Sanga of the Thunder', 2600, 2200, 'Thunder', 'LIGHT');
damageGuard('suijin', 'Suijin', 2500, 2400, 'Aqua', 'WATER');
const castleOnField = (H, s) => [0, 1].some((p) => H.monsters(s, p).some((m) => m.faceUp && H.def(m).name === 'Castle of Dark Illusions'));
monster('castle_of_dark_illusions', 'Castle of Dark Illusions', 4, 920, 1930, 'Fiend', 'DARK', {
  speed: 1, trigger: 'flip', canActivate: () => true,
  resolve: (H, s, link) => { s.cards[link.uid].castle = 1; },
  standby: (H, s, c) => { if (c.castle && c.castle < 5) c.castle++; },
  typeBoost: (H, s, c) => (c.castle ? { type: 'Zombie', atk: 200 * c.castle, def: 200 * c.castle } : null),
}, 'FLIP: All Zombie-Type monsters gain 200 ATK and DEF. During each of your next 4 Standby Phases, each of those Zombie-Type monsters gains 200 more ATK and DEF. These effects last as long as this card is face-up on the field.');
{
  const gain = (H, s, c) => { if (!castleOnField(H, s)) { c.pk = 0; return 0; } return 100 * (1 + Math.min(c.pk || 0, 3)); };
  monster('pumpking_the_king_of_ghosts', 'Pumpking the King of Ghosts', 6, 1800, 2000, 'Zombie', 'DARK', {
    selfAtk: gain, selfDef: gain,
    standby: (H, s, c) => { if (castleOnField(H, s)) c.pk = Math.min((c.pk || 0) + 1, 3); else c.pk = 0; },
  }, 'Gains 100 ATK/DEF while "Castle of Dark Illusions" is on the field. Also, during your Standby Phase, if "Castle of Dark Illusions" is on the field: This card gains 100 ATK/DEF. This effect activates once per turn, for four of your Standby Phases (counting this as the first). "Castle of Dark Illusions" must be on the field to activate and to resolve this effect. If "Castle of Dark Illusions" is not on the field, this ATK/DEF gain disappears and this effect resets.');
}
monster('steel_scorpion', 'Steel Scorpion', 1, 250, 300, 'Machine', 'EARTH', {
  onAttacked: (H, s, c, att) => { if (H.def(att).type !== 'Machine') att.doomTurn = s.turn + 4; },
}, 'A non Machine-Type Monster attacking "Steel Scorpion" will be destroyed at the End Phase of your opponent\'s 2nd turn after the attack.');
monster('electric_lizard', 'Electric Lizard', 3, 850, 800, 'Thunder', 'EARTH', {
  onAttacked: (H, s, c, att) => { if (H.def(att).type !== 'Zombie') att.noAttackTurn = s.turn + 2; },
}, 'A non Zombie-Type monster attacking "Electric Lizard" cannot attack on its following turn.');
monster('dark_elf', 'Dark Elf', 4, 2000, 800, 'Spellcaster', 'DARK', { attackCost: 1000 }, 'This card requires a cost of 1000 of your own Life Points to attack.');
monster('the_unhappy_maiden', 'The Unhappy Maiden', 1, 0, 100, 'Spellcaster', 'LIGHT', { endsBattle: true }, 'When this card is sent to the Graveyard as a result of battle, the Battle Phase for that turn ends immediately.');

// ---- Coin tosses, Special Summon conditions, position-change triggers, one-off effects ----
{
  const e = fx({ oncePerTurn: true, target: { who: 'opp' } });
  e.resolve = (H, s, link) => {
    const t = s.cards[link.target];
    let heads = 0;
    for (let i = 0; i < 3; i++) if (H.coin(s, link.ctrl, 'Barrel Dragon')) heads++;
    if (heads >= 2 && t && t.loc === 'mz') H.destroy(s, t.uid);
  };
  monster('barrel_dragon', 'Barrel Dragon', 7, 2600, 2200, 'Machine', 'DARK', e, 'Once per turn: You can target 1 monster your opponent controls; toss a coin 3 times and destroy it if at least 2 of the results are heads.');
}
{
  const e = fx({ oncePerTurn: true });
  e.resolve = (H, s, link) => {
    const ctrl = link.ctrl, call = H.rand(s) < 0.5;                       // (your call is made at random: the odds are the same)
    const heads = H.coin(s, ctrl, call ? 'called heads' : 'called tails');
    if (heads === call) { for (const c of H.monsters(s, 1 - ctrl)) H.destroy(s, c.uid); return; }
    const mine = H.monsters(s, ctrl), total = mine.filter((c) => c.faceUp).reduce((n, c) => n + H.atk(c), 0);
    for (const c of mine) H.destroy(s, c.uid);
    H.damage(s, ctrl, Math.floor(total / 2));
  };
  monster('time_wizard', 'Time Wizard', 2, 500, 400, 'Spellcaster', 'LIGHT', e, 'Once per turn: You can toss a coin and call it. If you call it right, destroy all monsters your opponent controls. If you call it wrong, destroy as many monsters you control as possible, and if you do, take damage equal to half the total ATK those destroyed monsters had while face-up on the field.');
}
monster('jirai_gumo', 'Jirai Gumo', 4, 2200, 100, 'Insect', 'EARTH', {
  onDeclare: (H, s, c) => { const call = H.rand(s) < 0.5; if (H.coin(s, c.ctrl, call ? 'called heads' : 'called tails') !== call) H.damage(s, c.ctrl, Math.floor(s.players[c.ctrl].lp / 2 / 50) * 50); },
}, 'When this card declares an attack: Toss a coin and call it. If you call it wrong, lose half your Life Points.');
monster('gate_guardian', 'Gate Guardian', 11, 3750, 3400, 'Warrior', 'DARK', null, 'Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand) by Tributing 1 "Sanga of the Thunder", "Kazejin", and "Suijin".');
CARDS.gate_guardian.noNormalSummon = true;
CARDS.gate_guardian.text = 'Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand) by Tributing 1 "Sanga of the Thunder", "Kazejin", and "Suijin".';
CARDS.gate_guardian.specialFromHand = {
  options: (H, s, p) => {
    const mine = (id) => H.monsters(s, p).filter((m) => m.id === id).map((m) => m.uid);
    const out = [];
    for (const a of mine('sanga_of_the_thunder')) for (const b of mine('kazejin')) for (const c of mine('suijin')) out.push([a, b, c]);
    return out;
  },
  canSpecial: (H, s, p, c) => CARDS.gate_guardian.specialFromHand.options(H, s, p).length > 0,
};
monster('crass_clown', 'Crass Clown', 4, 1350, 1400, 'Fiend', 'DARK', fx({ trigger: 'toAtk', target: { who: 'opp' }, do: 'toHand' }), "When this card is changed from Defense Position to Attack Position, return 1 monster on your opponent's side of the field to the owner's hand.");
monster('dream_clown', 'Dream Clown', 3, 1200, 900, 'Warrior', 'EARTH', fx({ trigger: 'toDef', target: { who: 'opp' }, do: 'destroy' }), 'When this card is changed from Attack Position to face-up Defense Position, select 1 monster your opponent controls and destroy it.');
monster('tainted_wisdom', 'Tainted Wisdom', 3, 1250, 800, 'Fiend', 'DARK', fx({ trigger: 'toDef', shuffle: true }), 'If this Attack Position card is changed to face-up Defense Position: Shuffle your Deck.');
{
  const e = fx({ cost: { tribute: 1 } });
  e.targets = (H, s, ctrl, self) => H.monsters(s, ctrl).filter((m) => m.uid !== self.uid).map((m) => m.uid);
  e.canPay = (H, s, ctrl, self) => H.monsters(s, ctrl).some((m) => m.uid !== self.uid);
  e.resolve = (H, s, link) => { const c = s.cards[link.uid]; if (c.loc === 'mz') { c.atkMod = (c.atkMod || 0) + 700; c.tempAtk = (c.tempAtk || 0) + 700; } };
  e.endPhase = (H, s, c) => { if (c.tempAtk) { c.atkMod -= c.tempAtk; c.tempAtk = 0; } };
  monster('the_little_swordsman_of_aile', 'The Little Swordsman of Aile', 3, 800, 1300, 'Warrior', 'WATER', e, "Offer 1 monster on your side of the field as a Tribute to increase this monster's ATK by 700 points until the end of the turn.");
}
monster('the_immortal_of_thunder', 'The Immortal of Thunder', 4, 1500, 1300, 'Thunder', 'LIGHT', fx({ trigger: 'flip', heal: 3000 }), 'FLIP: Increase your Life Points by 3000 points. When this card is sent from the field to the Graveyard, you lose 5000 Life Points.');
CARDS.the_immortal_of_thunder.effect2 = { ...fx({ trigger: 'sentToGy' }), resolve: (H, s, link) => H.damage(s, link.ctrl, 5000) };
spell('shield_and_sword', 'Shield & Sword', 'normal', 'Switch the original ATK and DEF of all face-up monsters currently on the field, until the end of this turn.', {
  speed: 1,
  canActivate: (H, s) => [0, 1].some((p) => H.monsters(s, p).some((m) => m.faceUp)),
  resolve: (H, s) => { for (const p of [0, 1]) for (const m of H.monsters(s, p)) if (m.faceUp) m.swapped = true; },
});
{
  const e = { speed: 1, fromHand: true,
    canActivate: (H, s, ctrl, self) => self.loc === 'hand' && s.players[ctrl].deck.some((u) => s.cards[u].id === 'thunder_dragon'),
    pay: (H, s, ctrl, self) => H.discard(s, self.uid),
    resolve: (H, s, link) => { let n = 0; for (const u of [...s.players[link.ctrl].deck]) if (n < 2 && s.cards[u].id === 'thunder_dragon') { H.searchToHand(s, u); n++; } } };
  monster('thunder_dragon', 'Thunder Dragon', 5, 1600, 1500, 'Thunder', 'LIGHT', e, 'You can discard this card; add up to 2 "Thunder Dragon" from your Deck to your hand.');
}

// ================================================== Magic Ruler (MRL) ==================================================
// ---- Spells ----
spell('ookazi', 'Ookazi', 'normal', 'Inflict 800 damage to your opponent.', fx({ burn: 800 }));
{
  const e = fx({ draw: 1 }); const base = e.resolve;
  e.resolve = (H, s, link) => { base(H, s, link); H.heal(s, 1 - link.ctrl, 1000); };
  spell('upstart_goblin', 'Upstart Goblin', 'normal', 'Draw 1 card, then your opponent gains 1000 LP.', e);
}
spell('giant_trunade', 'Giant Trunade', 'normal', 'Return all Spell and Trap Cards on the field to the hand.', fx({ all: { who: 'both', kind: 'spelltrap' }, do: 'toHand' }));
spell('eternal_rest', 'Eternal Rest', 'normal', 'Destroy all monsters equipped with Equip Cards.', {
  speed: 1,
  canActivate: (H, s) => [0, 1].some((p) => H.spellTraps(s, p).some((c) => c.equippedTo != null)),
  resolve: (H, s) => { const ids = new Set(); for (const p of [0, 1]) for (const c of H.spellTraps(s, p)) if (c.equippedTo != null) ids.add(c.equippedTo); for (const u of ids) H.destroy(s, u); },
});
spell('final_destiny', 'Final Destiny', 'normal', 'Discard 5 cards from your hand. Destroy all cards on the field.', {
  speed: 1,
  canActivate: (H, s, ctrl, self) => s.players[ctrl].hand.filter((u) => u !== self.uid).length >= 5,
  resolve: (H, s, link) => H.ask(s, { player: link.ctrl, kind: 'hand', options: s.players[link.ctrl].hand, count: 5, stage: 'discard', link }),
  stages: { discard: (H, s, link, picked) => {
    picked.forEach((u) => H.discard(s, u));
    for (const p of [0, 1]) { for (const c of H.monsters(s, p)) H.destroy(s, c.uid); for (const c of H.spellTraps(s, p)) if (c.uid !== link.uid) H.destroy(s, c.uid); }
  } },
});
spell('rush_recklessly', 'Rush Recklessly', 'quick', 'Target 1 face-up monster on the field; it gains 700 ATK until the end of this turn.', fx({ speed: 2, target: { who: 'both', faceUp: true }, temp: { atk: 700 } }));
spell('the_reliable_guardian', 'The Reliable Guardian', 'quick', "Increase 1 face-up monster's DEF by 700 points until the end of this turn.", fx({ speed: 2, target: { who: 'both', faceUp: true }, temp: { def: 700 } }));
trap('snake_fang', 'Snake Fang', "Decrease 1 selected monster's DEF by 500 points during the turn this card is activated.", fx({ speed: 2, target: { who: 'both', faceUp: true }, temp: { def: -500 } }));
trap('eatgaboon', 'Eatgaboon', 'If the ATK of a monster summoned by your opponent (excluding Special Summon) is 500 points or less, the monster is destroyed.', fx({ speed: 2, when: { opp: 'summon', maxAtk: 500 }, summoned: 'destroy' }));
trap('house_of_adhesive_tape', 'House of Adhesive Tape', 'If the DEF of a monster summoned by your opponent (excluding Special Summon) is 500 points or less, the monster is destroyed.', fx({ speed: 2, when: { opp: 'summon', maxDef: 500 }, summoned: 'destroy' }));
spell('black_pendant', 'Black Pendant', 'equip', 'The equipped monster gains 500 ATK. When this card is sent from the field to the Graveyard: Inflict 500 damage to your opponent.', fx({ equip: { atk: 500 } }));
CARDS.black_pendant.effect2 = fx({ trigger: 'sentToGy', burn: 500 });
spell('horn_of_the_unicorn', 'Horn of the Unicorn', 'equip', 'The equipped monster gains 700 ATK and DEF. When this card is sent from the field to the Graveyard: Return it to the top of the Deck.', fx({ equip: { atk: 700, def: 700 } }));
CARDS.horn_of_the_unicorn.effect2 = { ...fx({ trigger: 'sentToGy' }), resolve: (H, s, link) => { H.toDeckTop(s, link.uid); } };
{
  const e = fx({ equip: {} });
  e.equipMod = (H, s, t, q) => { const base = CARDS[t.id].atk || 0, mine = s.players[q.ctrl].lp, theirs = s.players[1 - q.ctrl].lp; return mine < theirs ? { atk: base } : mine > theirs ? { atk: -Math.floor(base / 2) } : null; };
  spell('megamorph', 'Megamorph', 'equip', "While your LP is lower than your opponent's, the equipped monster's ATK becomes double its original ATK. While your LP is higher, the equipped monster's ATK becomes half its original ATK.", e);
}
{
  const e = fx({ speed: 2, stays: true, target: { who: 'opp', faceUp: true } });
  e.resolve = (H, s, link) => { const t = s.cards[link.target], c = s.cards[link.uid]; if (t && t.loc === 'mz' && c.loc === 'sz') { t.bound = true; c.boundTo = t.uid; } };
  trap('spellbinding_circle', 'Spellbinding Circle', 'Activate this card by targeting 1 monster your opponent controls; it cannot attack or change its battle position. When that monster is destroyed, destroy this card.', e);
  CARDS.spellbinding_circle.sub = 'continuous';
}
spell('toll', 'Toll', 'continuous', 'Each player must pay 500 Life Points to declare an attack.', {
  speed: 1, stays: true, canActivate: () => true, resolve: () => {},
  attackTax: { canPay: (H, s, p) => s.players[p].lp > 500, pay: (H, s, p) => H.damage(s, p, 500) },
});
spell('gravekeepers_servant', "Gravekeeper's Servant", 'continuous', 'Your opponent must send 1 card from the top of their Deck to the Graveyard to declare an attack.', {
  speed: 1, stays: true, canActivate: () => true, resolve: () => {},
  attackTax: { canPay: (H, s, p, f) => p === f.ctrl || s.players[p].deck.length > 0, pay: (H, s, p, f) => { if (p !== f.ctrl && s.players[p].deck.length) H.sendToGy(s, s.players[p].deck[s.players[p].deck.length - 1], 'mill'); } },
});
spell('messenger_of_peace', 'Messenger of Peace', 'continuous', 'Monsters with 1500 or more ATK cannot declare an attack. Once per turn, during your Standby Phase, pay 100 LP or destroy this card.', {
  speed: 1, stays: true, canActivate: () => true, resolve: () => {}, noAttackAtk: 1500,
  standby: (H, s, c, p) => { if (p !== c.ctrl) return; if (s.players[p].lp > 100) H.damage(s, p, 100); else H.destroy(s, c.uid); },
});
for (const [id, name, attr] of [['gaia_power', 'Gaia Power', 'EARTH'], ['luminous_spark', 'Luminous Spark', 'LIGHT'], ['molten_destruction', 'Molten Destruction', 'FIRE'], ['mystic_plasma_zone', 'Mystic Plasma Zone', 'DARK'], ['rising_air_current', 'Rising Air Current', 'WIND'], ['umiiruka', 'Umiiruka', 'WATER']]) {
  spell(id, name, 'field', `All ${attr} monsters gain 500 ATK and lose 400 DEF.`, fx({ fieldMod: { attr, atk: 500, def: -400 } }));
}
spell('chorus_of_sanctuary', 'Chorus of Sanctuary', 'field', 'Increase the DEF of all Defense Position monsters by 500 points.', fx({ fieldMod: { pos: 'def', def: 500 } }));
{
  const e = fx({ cost: { lp: 1000 } }); const was = e.canActivate;
  e.canActivate = (H, s, ctrl, self, ev) => was(H, s, ctrl, self, ev) && s.players[1 - ctrl].hand.length > 0;
  e.resolve = (H, s, link) => H.ask(s, { player: link.ctrl, kind: 'oppHand', options: s.players[1 - link.ctrl].hand, stage: 'pick', link });
  e.stages = { pick: (H, s, link, picked) => { if (picked[0] != null) H.discard(s, picked[0]); } };
  spell('confiscation', 'Confiscation', 'normal', "Pay 1000 Life Points. Look at your opponent's hand, select 1 card in it and discard that card.", e);
}
{
  const e = fx({ cost: { lp: 1000 } }); const was = e.canActivate;
  e.canActivate = (H, s, ctrl, self, ev) => was(H, s, ctrl, self, ev) && s.players[1 - ctrl].hand.length > 0;
  e.resolve = (H, s, link) => { H.discardRandom(s, 1 - link.ctrl); if (s.players[1 - link.ctrl].hand.length) H.ask(s, { player: link.ctrl, kind: 'oppHand', options: s.players[1 - link.ctrl].hand, stage: 'pick', link }); };
  e.stages = { pick: (H, s, link, picked) => { if (picked[0] != null) H.discard(s, picked[0]); } };
  spell('delinquent_duo', 'Delinquent Duo', 'normal', 'Pay 1000 LP; your opponent discards 1 random card, and if they have any other cards in their hand, discard 1 more card of their choice.', e);
}
{
  const e = fx({}); const was = e.canActivate;
  e.canActivate = (H, s, ctrl, self, ev) => was(H, s, ctrl, self, ev) && s.players[1 - ctrl].hand.length > 0;
  e.resolve = (H, s, link) => H.ask(s, { player: link.ctrl, kind: 'oppHand', options: s.players[1 - link.ctrl].hand, stage: 'pick', link });
  e.stages = { pick: (H, s, link, picked) => { if (picked[0] != null) { H.toDeckTop(s, picked[0]); H.shuffleDeck(s, 1 - link.ctrl); } } };
  spell('the_forceful_sentry', 'The Forceful Sentry', 'normal', "Look at your opponent's hand. Select 1 card among them and return it to his/her Deck. The Deck is then shuffled.", e);
}
// ---- Monsters ----
monster('banisher_of_the_light', 'Banisher of the Light', 3, 100, 2000, 'Fairy', 'LIGHT', { banishGy: true }, 'Any card sent to the Graveyard is banished instead.');
monster('boar_soldier', 'Boar Soldier', 4, 2000, 500, 'Beast-Warrior', 'EARTH', {
  speed: 1, trigger: 'summoned', canActivate: (H, s, ctrl, self, ev) => !!ev && ev.how === 'normal' && ev.uid === self.uid, resolve: (H, s, link) => H.destroy(s, link.uid),
  selfAtk: (H, s, c) => (H.monsters(s, 1 - c.ctrl).length ? -1000 : 0),
}, 'If this card is Normal Summoned, destroy this card. If your opponent controls 1 or more monsters, decrease the ATK of this card by 1000 points.');
monster('ameba', 'Ameba', 1, 300, 350, 'Aqua', 'WATER', { controlShift: (H, s, c, from, to) => H.damage(s, to, 2000) }, "When the control of this face-up card on the field shifts to your opponent, inflict 2000 points of damage to your opponent's Life Points. This effect can only be used once as long as this card remains face-up on the field.");
monster('griggle', 'Griggle', 1, 350, 300, 'Plant', 'EARTH', { controlShift: (H, s, c, from) => H.heal(s, from, 3000) }, 'When the control of this face-up card on the field shifts to your opponent, increase your Life Points by 3000 points. This effect can only be used once as long as this card remains face-up on the field.');
{
  const e = fx({ oncePerTurn: true });
  e.resolve = (H, s, link) => { const c = s.cards[link.uid]; if (c.loc !== 'mz') return; const up = CARDS[c.id].atk; c.atkMod = (c.atkMod || 0) + up; c.tempAtk = (c.tempAtk || 0) + up; c.doomTurn = s.turn; };
  monster('karate_man', 'Karate Man', 3, 1000, 1000, 'Warrior', 'EARTH', e, 'You can double the original ATK of this card once per turn. If you used this effect, destroy this card during the End Phase.');
}
monster('flash_assailant', 'Flash Assailant', 4, 2000, 2000, 'Fiend', 'DARK', { selfAtk: (H, s, c) => -400 * s.players[c.ctrl].hand.length, selfDef: (H, s, c) => -400 * s.players[c.ctrl].hand.length }, 'Decrease the ATK and DEF of this card by 400 points for each card in your hand.');
monster('maha_vailo', 'Maha Vailo', 4, 1550, 1400, 'Spellcaster', 'LIGHT', { selfAtk: (H, s, c) => 500 * [0, 1].reduce((n, p) => n + H.spellTraps(s, p).filter((q) => q.equippedTo === c.uid).length, 0) }, 'This card gains 500 ATK for each Equip Card equipped to this card.');
monster('dark_zebra', 'Dark Zebra', 4, 1800, 400, 'Beast', 'EARTH', { standby: (H, s, c, p) => { if (p === c.ctrl && H.monsters(s, p).length === 1 && H.setPosition(s, c.uid, 'def')) c.posChanged = true; } }, 'If this is the only Monster Card in your control during your Standby Phase, it is changed to Defense Position. You cannot change the position of this card during the same turn.');
for (const [id, name, lv, atk, def, type, attr] of [['flying_kamakiri_1', 'Flying Kamakiri #1', 4, 1400, 900, 'Insect', 'WIND'], ['giant_rat', 'Giant Rat', 4, 1400, 1450, 'Beast', 'EARTH'], ['mother_grizzly', 'Mother Grizzly', 4, 1400, 1000, 'Beast-Warrior', 'WATER'],
  ['mystic_tomato', 'Mystic Tomato', 4, 1400, 1100, 'Plant', 'DARK'], ['shining_angel', 'Shining Angel', 4, 1400, 800, 'Fairy', 'LIGHT'], ['ufo_turtle', 'UFO Turtle', 4, 1400, 1200, 'Machine', 'FIRE']]) {
  monster(id, name, lv, atk, def, type, attr, fx({ trigger: 'sentToGy', onlyBattle: true, fromDeck: { attr, maxAtk: 1500 } }),
    `When this card is destroyed by battle and sent to the Graveyard: You can Special Summon 1 ${attr} monster with 1500 or less ATK from your Deck, in face-up Attack Position.`);
}
{
  const e = fx({ trigger: 'sentToGy', onlyBattle: true });
  e.resolve = (H, s, link) => { H.damage(s, 1 - link.ctrl, 500); for (const u of [...s.players[link.ctrl].deck]) if (s.cards[u].id === 'giant_germ' && H.freeMZ(s, link.ctrl) > 0) H.specialSummon(s, u, link.ctrl, 'atk'); };
  monster('giant_germ', 'Giant Germ', 2, 1000, 100, 'Fiend', 'DARK', e, 'When this card is destroyed by battle and sent to the Graveyard: Inflict 500 damage to your opponent, then you can Special Summon any number of "Giant Germs" from your Deck in face-up Attack Position.');
}
{
  const e = fx({ trigger: 'sentToGy', onlyBattle: true });
  e.resolve = (H, s, link) => { H.heal(s, link.ctrl, 1000); for (const u of [...s.players[link.ctrl].deck]) if (s.cards[u].id === 'nimble_momonga' && H.freeMZ(s, link.ctrl) > 0) H.specialSummon(s, u, link.ctrl, 'def'); };
  monster('nimble_momonga', 'Nimble Momonga', 2, 1000, 100, 'Beast', 'EARTH', e, 'When this card is destroyed by battle and sent to the Graveyard: Gain 1000 Life Points, then you can Special Summon any number of "Nimble Momongas" from your Deck in face-down Defense Position.');
}
monster('hiros_shadow_scout', "Hiro's Shadow Scout", 2, 650, 500, 'Fiend', 'DARK', {
  speed: 1, trigger: 'flip', canActivate: () => true,
  resolve: (H, s, link) => { const opp = 1 - link.ctrl, before = new Set(s.players[opp].hand); H.draw(s, opp, 3); for (const u of [...s.players[opp].hand]) if (!before.has(u) && H.def(s.cards[u]).kind === 'spell') H.discard(s, u); },
}, 'FLIP: Your opponent draws 3 cards. Both players look at the cards. If there are any Spell Cards among them, discard all those Spell Card(s) to the Graveyard.');
monster('invader_of_the_throne', 'Invader of the Throne', 4, 1350, 1700, 'Warrior', 'EARTH', {
  ...fx({ trigger: 'flip', target: { who: 'opp' } }),
  canActivate: (H, s, ctrl) => s.phase !== 'battle' && H.monsters(s, 1 - ctrl).length > 0,
  resolve: (H, s, link) => { H.swapControl(s, link.uid, link.target); },
}, "FLIP: Select 1 monster on your opponent's side of the field and switch control of it with this card. This effect cannot be activated during the Battle Phase.");
monster('cyber_jar', 'Cyber Jar', 3, 900, 900, 'Rock', 'DARK', {
  speed: 1, trigger: 'flip', canActivate: () => true,
  resolve: (H, s, link) => {
    for (const p of [0, 1]) for (const c of H.monsters(s, p)) H.destroy(s, c.uid);
    for (const p of [link.ctrl, 1 - link.ctrl]) {
      const top = s.players[p].deck.slice(-5).reverse();
      for (const u of top) {
        const d = H.def(s.cards[u]);
        if (d.kind === 'monster' && d.level <= 4 && H.freeMZ(s, p) > 0) H.specialSummon(s, u, p, 'atk'); else H.deckToHand(s, u);
      }
    }
  },
}, 'FLIP: Destroy all monsters on the field, then both players reveal the top 5 cards from their Decks, then Special Summon all revealed Level 4 or lower monsters in face-up Attack Position or face-down Defense Position, also add any remaining cards to their hand. (If either player has less than 5 cards in their Deck, reveal as many as possible.)');
// ---- Ritual Monsters and Spells ----
ritualMonster('hungry_burger', 'Hungry Burger', 6, 2000, 1850, 'Warrior', 'DARK', null, 'This monster can only be Ritual Summoned with the Ritual Spell Card, "Hamburger Recipe". You must also Tribute monsters whose total Level Stars equal 6 or more from the field or your hand.');
ritualMonster('performance_of_sword', 'Performance of Sword', 6, 1950, 1850, 'Warrior', 'EARTH', null, 'This monster can only be Ritual Summoned with the Ritual Spell Card, "Commencement Dance". You must also Tribute monsters whose total Level Stars equal 6 or more from the field or your hand.');
ritualMonster('crab_turtle', 'Crab Turtle', 8, 2550, 2500, 'Aqua', 'WATER', null, 'This monster can only be Ritual Summoned with the Ritual Spell Card, "Turtle Oath". You must also offer monsters whose total Level Stars equal 8 or more as a Tribute from the field or your hand.');
for (const [id, name, rid, text] of [['hamburger_recipe', 'Hamburger Recipe', 'hungry_burger', 'This card is used to Ritual Summon "Hungry Burger". You must also Tribute monsters whose total Level Stars equal 6 or more from the field or your hand.'],
  ['commencement_dance', 'Commencement Dance', 'performance_of_sword', 'This card is used to Ritual Summon "Performance of Sword". You must also Tribute monsters whose total Level Stars equal 6 or more from the field or your hand.'],
  ['turtle_oath', 'Turtle Oath', 'crab_turtle', 'This card is used to Ritual Summon "Crab Turtle". You must also offer monsters whose total Level Stars equal 8 or more as a Tribute from the field or your hand.']]) {
  const target = (H, s, ctrl) => s.players[ctrl].hand.filter((u) => s.cards[u].id === rid);
  const ok = (H, s, ctrl, u) => { const pool = H.availableRitualTributes(s, ctrl, false, [u]); return H.findRitualTributeCombo(s.cards, pool, H.def(s.cards[u]).level, false, H.freeMZ(s, ctrl) > 0) != null; };
  spell(id, name, 'ritual', text, {
    speed: 1,
    canActivate: (H, s, ctrl) => target(H, s, ctrl).some((u) => ok(H, s, ctrl, u)),
    resolve: (H, s, link) => {
      const u = target(H, s, link.ctrl).find((x) => ok(H, s, link.ctrl, x));
      if (u == null) return;
      link.ritualUid = u; link.pickedTributes = []; link.reqLevel = H.def(s.cards[u]).level;
      const pool = H.availableRitualTributes(s, link.ctrl, false, [u]), opts = H.getValidNextRitualTributes(s.cards, pool, link.reqLevel, [], false, H.freeMZ(s, link.ctrl) > 0);
      if (opts.length) H.ask(s, { player: link.ctrl, kind: 'tribute', options: opts, count: 1, stage: 'pickTribute', link });
    },
    stages: {
      pickTribute: (H, s, link, picked) => {
        link.pickedTributes.push(picked[0]);
        const sum = link.pickedTributes.reduce((n, x) => n + (H.def(s.cards[x])?.level || 0), 0);
        if (sum >= link.reqLevel) { H.ritualSummon(s, link.ritualUid, link.ctrl, link.pickedTributes); return; }
        const pool = H.availableRitualTributes(s, link.ctrl, false, [link.ritualUid]), opts = H.getValidNextRitualTributes(s.cards, pool, link.reqLevel, link.pickedTributes, false, H.freeMZ(s, link.ctrl) > 0);
        if (opts.length) H.ask(s, { player: link.ctrl, kind: 'tribute', options: opts, count: 1, stage: 'pickTribute', link });
      },
    },
  });
}
const searcher = (id, name, lv, atk, def, type, attr, what, pred) => {
  const e = { speed: 1, trigger: 'summoned', canActivate: (H, s, ctrl, self, ev) => !!ev && ev.uid === self.uid && ev.how !== 'special' && s.players[ctrl].deck.some((u) => pred(H.def(s.cards[u]))),
    resolve: (H, s, link) => { const opts = s.players[link.ctrl].deck.filter((u) => pred(H.def(s.cards[u]))); H.ask(s, { player: link.ctrl, kind: 'deck', options: opts, stage: 'add', link }); },
    stages: { add: (H, s, link, picked) => { if (picked[0] != null) H.searchToHand(s, picked[0]); } } };
  monster(id, name, lv, atk, def, type, attr, e, `When this card is Normal or Flip Summoned: You can add 1 ${what} from your Deck to your hand.`);
};
searcher('senju_of_the_thousand_hands', 'Senju of the Thousand Hands', 4, 1400, 1000, 'Fairy', 'LIGHT', 'Ritual Monster', (d) => d.sub === 'ritual');
searcher('sonic_bird', 'Sonic Bird', 4, 1400, 1000, 'Winged Beast', 'WIND', 'Ritual Spell', (d) => d.kind === 'spell' && d.sub === 'ritual');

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
 "dragon_treasure": {"ygo": 1435851, "rarity": "Common"},
 "beast_fangs": {
  "ygo": 46009906,
  "rarity": "Short Print"
 },
 "book_of_secret_arts": {
  "ygo": 91595718,
  "rarity": "Short Print"
 },
 "dark_energy": {
  "ygo": 4614116,
  "rarity": "Short Print"
 },
 "electro_whip": {
  "ygo": 37820550,
  "rarity": "Common"
 },
 "follow_wind": {
  "ygo": 98252586,
  "rarity": "Short Print"
 },
 "laser_cannon_armor": {
  "ygo": 77007920,
  "rarity": "Short Print"
 },
 "machine_conversion_factory": {
  "ygo": 25769732,
  "rarity": "Short Print"
 },
 "mystical_moon": {
  "ygo": 36607978,
  "rarity": "Short Print"
 },
 "power_of_kaishin": {
  "ygo": 77027445,
  "rarity": "Short Print"
 },
 "raise_body_heat": {
  "ygo": 51267887,
  "rarity": "Short Print"
 },
 "silver_bow_and_arrow": {
  "ygo": 1557499,
  "rarity": "Short Print"
 },
 "vile_germs": {
  "ygo": 39774685,
  "rarity": "Short Print"
 },
 "violet_crystal": {
  "ygo": 15052462,
  "rarity": "Short Print"
 },
 "final_flame": {
  "ygo": 73134082,
  "rarity": "Rare"
 },
 "sparks": {
  "ygo": 76103675,
  "rarity": "Common"
 },
 "goblins_secret_remedy": {
  "ygo": 11868825,
  "rarity": "Rare"
 },
 "red_medicine": {
  "ygo": 38199696,
  "rarity": "Common"
 },
 "gravedigger_ghoul": {
  "ygo": 82542267,
  "rarity": "Rare"
 },
 "remove_trap": {
  "ygo": 51482758,
  "rarity": "Common"
 },
 "stop_defense": {
  "ygo": 63102017,
  "rarity": "Rare"
 },
 "swords_of_revealing_light": {
  "ygo": 72302403,
  "rarity": "Super Rare"
 },
 "forest": {
  "ygo": 87430998,
  "rarity": "Common"
 },
 "mountain": {
  "ygo": 50913601,
  "rarity": "Common"
 },
 "sogen": {
  "ygo": 86318356,
  "rarity": "Common"
 },
 "umi": {
  "ygo": 22702055,
  "rarity": "Common"
 },
 "wasteland": {
  "ygo": 23424603,
  "rarity": "Common"
 },
 "yami": {
  "ygo": 59197169,
  "rarity": "Common"
 },
 "dragon_capture_jar": {
  "ygo": 50045299,
  "rarity": "Rare"
 },
 "two_pronged_attack": {
  "ygo": 83887306,
  "rarity": "Rare"
 },
 "armed_ninja": {
  "ygo": 9076207,
  "rarity": "Rare"
 },
 "reaper_of_the_cards": {
  "ygo": 33066139,
  "rarity": "Rare"
 },
 "exodia_the_forbidden_one": {
  "ygo": 33396948,
  "rarity": "Ultra Rare"
 },
 "block_attack": {
  "ygo": 25880422,
  "rarity": "Common"
 },
 "tremendous_fire": {
  "ygo": 46918794,
  "rarity": "Common"
 },
 "soul_release": {
  "ygo": 5758500,
  "rarity": "Common"
 },
 "tribute_to_the_doomed": {
  "ygo": 79759861,
  "rarity": "Super Rare"
 },
 "the_cheerful_coffin": {
  "ygo": 41142615,
  "rarity": "Common"
 },
 "share_the_pain": {
  "ygo": 56830749,
  "rarity": "Common"
 },
 "princess_of_tsurugi": {
  "ygo": 51371017,
  "rarity": "Rare"
 },
 "dragon_piper": {
  "ygo": 55763552,
  "rarity": "Common"
 },
 "polymerization": {
  "ygo": 24094653,
  "rarity": "Super Rare"
 },
 "fusionist": {
  "ygo": 1641882,
  "rarity": "Rare"
 },
 "metal_dragon": {
  "ygo": 9293977,
  "rarity": "Rare"
 },
 "darkfire_dragon": {
  "ygo": 17881964,
  "rarity": "Rare"
 },
 "charubin_the_fire_knight": {
  "ygo": 37421579,
  "rarity": "Common"
 },
 "flame_swordsman": {
  "ygo": 45231177,
  "rarity": "Super Rare"
 },
 "karbonala_warrior": {
  "ygo": 54541900,
  "rarity": "Rare"
 },
 "flame_ghost": {
  "ygo": 58528964,
  "rarity": "Common"
 },
 "gaia_the_dragon_champion": {
  "ygo": 66889139,
  "rarity": "Secret Rare"
 },
 "dragoness_the_wicked_knight": {
  "ygo": 70681994,
  "rarity": "Rare"
 },
 "flower_wolf": {
  "ygo": 95952802,
  "rarity": "Rare"
 },
 "skull_knight": {
  "ygo": 2504891,
  "rarity": "Super Rare"
 },
 "kaminari_attack": {
  "ygo": 9653271,
  "rarity": "Rare"
 },
 "black_skull_dragon": {
  "ygo": 11901678,
  "rarity": "Ultra Rare"
 },
 "empress_judge": {
  "ygo": 15237615,
  "rarity": "Rare"
 },
 "roaring_ocean_snake": {
  "ygo": 19066538,
  "rarity": "Rare"
 },
 "bickuribox": {
  "ygo": 25655502,
  "rarity": "Rare"
 },
 "deepsea_shark": {
  "ygo": 28593363,
  "rarity": "Rare"
 },
 "thousand_dragon": {
  "ygo": 41462083,
  "rarity": "Secret Rare"
 },
 "giltia_the_d_knight": {
  "ygo": 51828629,
  "rarity": "Rare"
 },
 "twin_headed_thunder_dragon": {
  "ygo": 54752875,
  "rarity": "Super Rare"
 },
 "musician_king": {
  "ygo": 56907389,
  "rarity": "Rare"
 },
 "punished_eagle": {
  "ygo": 74703140,
  "rarity": "Rare"
 },
 "cyber_saurus": {
  "ygo": 89112729,
  "rarity": "Rare"
 },
 "rabid_horseman": {
  "ygo": 94905343,
  "rarity": "Rare"
 },
 "labyrinth_tank": {
  "ygo": 99551425,
  "rarity": "Rare"
 },
 "blue_eyes_ultimate_dragon": {
  "ygo": 23995346,
  "rarity": "Secret Rare"
 },
 "chaos_form": {
  "ygo": 21082832,
  "rarity": "Super Rare"
 },
 "blue_eyes_chaos_max_dragon": {
  "ygo": 55410871,
  "rarity": "Ultra Rare"
 },
 "blue_eyes_chaos_dragon": {
  "ygo": 20654247,
  "rarity": "Ultra Rare"
 },
 "the_white_stone_of_legend": {
  "ygo": 79814787,
  "rarity": "Common"
 },
 "sage_with_eyes_of_blue": {
  "ygo": 8240199,
  "rarity": "Ultra Rare"
 },
 "azure_eyes_silver_dragon": {
  "ygo": 40908371,
  "rarity": "Ultra Rare"
 },
 "blue_eyes_spirit_dragon": {
  "ygo": 59822133,
  "rarity": "Ultra Rare"
 },
 "blue_eyes_alternative_white_dragon": {
  "ygo": 38517737,
  "rarity": "Ultra Rare"
 },
 "the_white_stone_of_ancients": {
  "ygo": 71039903,
  "rarity": "Super Rare"
 },
 "dragon_spirit_of_white": {
  "ygo": 45467446,
  "rarity": "Ultra Rare"
 },
 "blue_eyes_twin_burst_dragon": {
  "ygo": 2129638,
  "rarity": "Ultra Rare"
 },
 "neo_blue_eyes_ultimate_dragon": {
  "ygo": 56532353,
  "rarity": "Super Rare"
 },
 "blue_eyes_tyrant_dragon": {
  "ygo": 11443677,
  "rarity": "Super Rare"
 },
 "burst_stream_of_destruction": {
  "ygo": 17655904,
  "rarity": "Ultra Rare"
 },
 "the_melody_of_awakening_dragon": {
  "ygo": 48800175,
  "rarity": "Super Rare"
 },
 "trade_in": {
  "ygo": 38120068,
  "rarity": "Common"
 },
 "the_ultimate_creature_of_destruction": {
  "ygo": 56920308,
  "rarity": "Super Rare"
 },
 "destined_rivals": {
  "ygo": 22634473,
  "rarity": "Common"
 }
};
Object.assign(META, {
  magic_jammer: { ygo: 77414722, rarity: 'Ultra Rare' }, seven_tools_of_the_bandit: { ygo: 3819470, rarity: 'Ultra Rare' },
  horn_of_heaven: { ygo: 98069388, rarity: 'Ultra Rare' }, solemn_judgment: { ygo: 41420027, rarity: 'Ultra Rare' },
  cannon_soldier: { ygo: 11384280, rarity: 'Rare' }, catapult_turtle: { ygo: 95727991, rarity: 'Super Rare' },
  jinzo_7: { ygo: 32809211, rarity: 'Short Print' }, leghul: { ygo: 12472242, rarity: 'Short Print' }, mystic_lamp: { ygo: 98049915, rarity: 'Short Print' },
  ooguchi: { ygo: 58861941, rarity: 'Short Print' }, queens_double: { ygo: 5901497, rarity: 'Short Print' }, rainbow_flower: { ygo: 21347810, rarity: 'Short Print' },
  bladefly: { ygo: 28470714, rarity: 'Rare' }, hoshiningen: { ygo: 67629977, rarity: 'Rare' }, little_chimera: { ygo: 68658728, rarity: 'Rare' },
  milus_radiant: { ygo: 7489323, rarity: 'Rare' }, star_boy: { ygo: 8201910, rarity: 'Rare' }, witchs_apprentice: { ygo: 80741828, rarity: 'Rare' },
  masked_sorcerer: { ygo: 10189126, rarity: 'Rare' }, the_bistro_butcher: { ygo: 71107816, rarity: 'Common' }, white_magical_hat: { ygo: 15150365, rarity: 'Rare' },
  magician_of_faith: { ygo: 31560081, rarity: 'Rare' }, mask_of_darkness: { ygo: 28933734, rarity: 'Rare' }, robbin_goblin: { ygo: 88279736, rarity: 'Rare' },
  kuriboh: { ygo: 40640057, rarity: 'Super Rare' }, kazejin: { ygo: 62340868, rarity: 'Super Rare' }, sanga_of_the_thunder: { ygo: 25955164, rarity: 'Super Rare' }, suijin: { ygo: 98434877, rarity: 'Super Rare' },
  castle_of_dark_illusions: { ygo: 62121, rarity: 'Common' }, pumpking_the_king_of_ghosts: { ygo: 29155212, rarity: 'Common' }, steel_scorpion: { ygo: 13599884, rarity: 'Common' },
  electric_lizard: { ygo: 55875323, rarity: 'Common' }, dark_elf: { ygo: 21417692, rarity: 'Rare' }, the_unhappy_maiden: { ygo: 51275027, rarity: 'Short Print' },
  barrel_dragon: { ygo: 81480461, rarity: 'Ultra Rare' }, time_wizard: { ygo: 71625222, rarity: 'Ultra Rare' }, jirai_gumo: { ygo: 94773007, rarity: 'Common' }, gate_guardian: { ygo: 25833572, rarity: 'Secret Rare' },
  crass_clown: { ygo: 93889755, rarity: 'Short Print' }, dream_clown: { ygo: 13215230, rarity: 'Short Print' }, tainted_wisdom: { ygo: 28725004, rarity: 'Common' },
  the_little_swordsman_of_aile: { ygo: 25109950, rarity: 'Common' }, the_immortal_of_thunder: { ygo: 84926738, rarity: 'Common' }, shield_and_sword: { ygo: 52097679, rarity: 'Rare' }, thunder_dragon: { ygo: 31786629, rarity: 'Short Print' },
  lava_battleguard: { ygo: 20394040, rarity: 'Common' }, swamp_battleguard: { ygo: 40453765, rarity: 'Common' }, muka_muka: { ygo: 46657337, rarity: 'Rare' }, shadow_ghoul: { ygo: 30778711, rarity: 'Rare' },
});
Object.assign(META, {
  ookazi: { ygo: 19523799, rarity: 'Common' }, upstart_goblin: { ygo: 70368879, rarity: 'Common' }, giant_trunade: { ygo: 42703248, rarity: 'Super Rare' }, eternal_rest: { ygo: 95051344, rarity: 'Super Short Print' },
  final_destiny: { ygo: 18591904, rarity: 'Common' }, rush_recklessly: { ygo: 70046172, rarity: 'Rare' }, the_reliable_guardian: { ygo: 16430187, rarity: 'Common' }, snake_fang: { ygo: 596051, rarity: 'Common' },
  eatgaboon: { ygo: 42578427, rarity: 'Common' }, house_of_adhesive_tape: { ygo: 15083728, rarity: 'Common' }, black_pendant: { ygo: 65169794, rarity: 'Super Rare' }, horn_of_the_unicorn: { ygo: 64047146, rarity: 'Rare' },
  megamorph: { ygo: 22046459, rarity: 'Ultra Rare' }, spellbinding_circle: { ygo: 18807109, rarity: 'Ultra Rare' }, toll: { ygo: 82003859, rarity: 'Super Short Print' }, gravekeepers_servant: { ygo: 16762927, rarity: 'Short Print' },
  messenger_of_peace: { ygo: 44656491, rarity: 'Super Rare' }, gaia_power: { ygo: 56594520, rarity: 'Short Print' }, luminous_spark: { ygo: 81777047, rarity: 'Short Print' }, molten_destruction: { ygo: 19384334, rarity: 'Short Print' },
  mystic_plasma_zone: { ygo: 18161786, rarity: 'Common' }, rising_air_current: { ygo: 45778932, rarity: 'Short Print' }, umiiruka: { ygo: 82999629, rarity: 'Short Print' }, chorus_of_sanctuary: { ygo: 81380218, rarity: 'Common' },
  confiscation: { ygo: 17375316, rarity: 'Super Rare' }, delinquent_duo: { ygo: 44763025, rarity: 'Ultra Rare' }, the_forceful_sentry: { ygo: 42829885, rarity: 'Ultra Rare' },
  banisher_of_the_light: { ygo: 61528025, rarity: 'Super Rare' }, boar_soldier: { ygo: 21340051, rarity: 'Common' }, ameba: { ygo: 95174353, rarity: 'Rare' }, griggle: { ygo: 95744531, rarity: 'Common' }, karate_man: { ygo: 23289281, rarity: 'Rare' },
  flash_assailant: { ygo: 96890582, rarity: 'Common' }, maha_vailo: { ygo: 93013676, rarity: 'Super Rare' }, dark_zebra: { ygo: 59784896, rarity: 'Common' },
  flying_kamakiri_1: { ygo: 84834865, rarity: 'Rare' }, giant_rat: { ygo: 97017120, rarity: 'Rare' }, mother_grizzly: { ygo: 57839750, rarity: 'Rare' }, mystic_tomato: { ygo: 83011278, rarity: 'Rare' }, shining_angel: { ygo: 95956346, rarity: 'Rare' }, ufo_turtle: { ygo: 60806437, rarity: 'Rare' },
  giant_germ: { ygo: 95178994, rarity: 'Rare' }, nimble_momonga: { ygo: 22567609, rarity: 'Rare' }, hiros_shadow_scout: { ygo: 81863068, rarity: 'Rare' }, invader_of_the_throne: { ygo: 3056267, rarity: 'Super Rare' }, cyber_jar: { ygo: 34124316, rarity: 'Rare' },
  hungry_burger: { ygo: 30243636, rarity: 'Common' }, performance_of_sword: { ygo: 4849037, rarity: 'Common' }, crab_turtle: { ygo: 91782219, rarity: 'Common' },
  hamburger_recipe: { ygo: 80811661, rarity: 'Common' }, commencement_dance: { ygo: 43417563, rarity: 'Common' }, turtle_oath: { ygo: 76806714, rarity: 'Common' },
  senju_of_the_thousand_hands: { ygo: 23401839, rarity: 'Rare' }, sonic_bird: { ygo: 57617178, rarity: 'Common' },
});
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
