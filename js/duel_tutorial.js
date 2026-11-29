// The guided practice duel: a fixed hand and a short script of steps. The coach panel shows one step at a time and moves on when
// you do the thing it asks for (or something later in the list, if you get ahead). It never blocks anything.

/** Decks are lists of card keys; the draw is from the END of the list, so the last five are your opening hand
 *  (Pot of Greed, Mirror Force, Celtic Guardian, Giant Soldier of Stone, Summoned Skull). Neither deck is shuffled. */
export function tutorialDecks() {
  const mine = [...Array(8).fill("silver_fang"), ...Array(6).fill("mammoth_graveyard"), ...Array(4).fill("axe_raider"), ...Array(3).fill("battle_ox"), ...Array(2).fill("celtic_guardian"),
    "mirror_force", "raigeki", "dark_hole", "monster_reborn",
    ...Array(6).fill("silver_fang"), ...Array(4).fill("giant_soldier_of_stone"), "gaia_the_fierce_knight", "axe_raider", "battle_ox",
    "summoned_skull", "giant_soldier_of_stone", "celtic_guardian", "mirror_force", "pot_of_greed"];
  const theirs = [...Array(14).fill("silver_fang"), ...Array(10).fill("mammoth_graveyard"), ...Array(8).fill("giant_soldier_of_stone"), ...Array(4).fill("battle_ox"), ...Array(4).fill("axe_raider")];
  return [mine, theirs];
}

const act = (type) => (n) => n.type === "action" && n.a.type === type;

export const TUTORIAL_STEPS = [
  { title: "Welcome", text: "This is a practice duel. Your hand is at the bottom of the mat: tap any card to read it.", when: (n) => n.type === "tap" },
  { title: "Spells", text: "Green cards are Spells. Tap Pot of Greed, then press Activate: it draws you 2 cards.", hint: "pot_of_greed", when: (n) => act("activate")(n) && n.id === "pot_of_greed" },
  { title: "Monsters", text: "Tap Celtic Guardian, then press Summon. Level 4 or lower monsters need no sacrifice. You can Summon one monster per turn.", hint: "celtic_guardian", when: act("summon") },
  { title: "Traps", text: "Pink cards are Traps. Tap Mirror Force, then press Set. It waits face-down until the right moment.", hint: "mirror_force", when: act("setST") },
  { title: "End your turn", text: "Nobody can attack on the first turn. Press End Turn.", when: act("endTurn") },
  { title: "Opponent's turn", text: "The AI plays now. The strip at the bottom tells you what happens. If it attacks, you may get a chance to answer with your Trap.", when: (n) => n.type === "turn" && n.p === 0 && n.turn > 1 },
  { title: "Tribute Summon", text: "Summoned Skull is Level 6, so it needs one Tribute: tap it, press Summon, then tap one of your monsters to sacrifice.", hint: "summoned_skull", when: (n) => act("summon")(n) && (n.a.tributes || []).length > 0 },
  { title: "Battle", text: "Press Battle Phase, tap a monster that can attack, then pick a target (or Direct attack if they have no monsters).", when: act("attack") },
  { title: "Win the duel", text: "Take their Life Points to 0 to win. Practise as long as you like: Menu, then Exit, leaves at any time.", final: true },
];
