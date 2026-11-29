# TODO: Yu-Gi-Oh! AR duel mode

> **Note for Gemini (or any agent picking this up): start here.**
> - Your job is **Task 1 only**: script the **Metal Raiders** set (MRD). Do not start Task 2 (engine work); another agent owns `js/duel_engine.js` and `js/duel_scene.js`.
> - Create a new branch from `main` named `gemini/metal-raiders`. Never push to `main`; the owner reviews and merges.
> - Work in small batches (about 15 to 25 cards), and after each batch run `node --test tests/*.test.mjs` and `python3 tools/stamp.py`, then commit and push.
> - If a card needs something the engine cannot do, **do not fake it**: skip it and list it under "Skipped (needs engine work)" at the bottom of this file with the reason.
> - When you finish or get stuck, add a short "Report" section at the bottom of this file: what you scripted, what you skipped, what failed, and what you could not test.
> - Match each card's real text from YGOPRODeck. If you simplify a rule, write it in `README.md` under "Simplified". Do not invent card text or ids.

Read `CLAUDE.md` (rules for working in this repo) and the "Duel mode" section of `README.md` first. This file lists what is left,
in priority order, with how to check each piece is done. The goal is to make more of the real card pool playable, one set at a time,
oldest first (Legend of Blue Eyes is done except the Extra Deck cards).

## Ground rules for anyone (human or AI agent) working here

- **Work on your own branch** (never push to `main`; the owner merges). Commit small, push often.
- **Run the tests before you push:** `node --test tests/*.test.mjs` (the `tests/` directory form does NOT work). All must pass.
  For anything the player sees, also run `tools/e2e-duel.mjs` (needs `NODE_PATH=$(npm root -g)`; takes ~10 min; do not edit files while it runs).
- **After changing anything in `js/` or `gen/`, run `python3 tools/stamp.py`** before committing (cache-busting for GitHub Pages).
- **Never commit card art or images.** Names, stats and effect text are fine. Pictures load at runtime from YGOPRODeck.
- **A card's `ygo` id must be its MAIN id from `data/allcards.json`**, not an alt-art id (the set query returns the printing's art id: e.g. Final Flame 73134081
  vs main 73134082). `tests/lob.test.mjs` checks every scripted card's id and name against `allcards.json`.
- **Don't edit `js/duel_engine.js` or `js/duel_scene.js` at the same time as someone else**: they are shared by everything. Cards (`js/duel_cards.js`)
  and tests are safe to work on in parallel if you each take different cards.
- Be honest about what you could not test (real Quest headset, hand tracking, performance). Nothing has been run on a real headset.

## How a card is added

1. Find the card in `data/allcards.json` (`[id, name, code]`); `tools/update-vanilla.py` rebuilds the data files and has the `SETS` list.
   Card text and stats: `https://db.ygoprodeck.com/api/v7/cardinfo.php?name=...` (send a User-Agent like `CardBinder/2.0 (Android)`).
2. Plain Normal Monsters need nothing: they are registered automatically from `data/vanilla.json`.
3. Simple effects are **templates** (`js/duel_fx.js`, documented at the top of that file):
   `spell('hinotama', 'Hinotama', 'normal', 'Inflict 500 damage to your opponent.', fx({ burn: 500 }));`
   Equips, burn/heal, destroy/banish/return all/one/lowest, attack-window Traps (negate/destroy/reflect), Field Spells and Flip effects are covered.
4. Anything unusual is written by hand as `{ speed, canActivate(H, s, ctrl, self, ev), targets?, resolve(H, s, link), stages? }`
   (see Graceful Charity, Swords of Revealing Light, Two-Pronged Attack in `js/duel_cards.js`). If three cards share a new pattern, add it to `duel_fx.js` with a test in `tests/fx.test.mjs`.
5. Add its `META` entry (`ygo` id and the print `rarity`) at the bottom of `js/duel_cards.js` (copy the pattern of the others; the rarity comes from the set).
6. Add a test in `tests/` for every new behaviour (look at `tests/lob.test.mjs`). Check the card's real text on YGOPRODeck and match it, or write down the simplification in `README.md` ("Simplified").
7. If the AI should use the card well, teach `js/duel_ai.js` (it only picks among legal actions; unknown cards are still played in a basic way).

## Tasks, in order

### 1. Next set: Metal Raiders (MRD), then Magic Ruler (MRL), Pharaoh's Servant (PSV), ...
- Add the set to `SETS` in `tools/update-vanilla.py` (code and the exact YGOPRODeck set name), run it, commit the regenerated `data/*.json`.
- Script every card in the set that the engine can already do (use templates where they fit). `DL.setProgress(code)` (js/decklib.js) lists what is missing;
  the deck builder shows it under the set chip. Skip (leave for task 2) any card that needs the Extra Deck, Ritual or Pendulum summons, Counter Traps or a feature the engine lacks.
- Add 3 to 5 decks made only of that set's cards to `LOB_DECKS` in `js/decklib.js` (rename it to something per-set), validated by `tests/lob.test.mjs`-style tests (40 cards, at most 3 copies, every card from the set, AI plays them without errors).
- Done when: all new tests pass, AI vs AI duels with the new decks finish, and the set's progress in the builder is as high as the engine allows.

### 2. Engine features the later sets need (one at a time, each with tests; coordinate before touching `duel_engine.js`)
- **Extra Deck + Fusion Summon** (Polymerization and the 10 Legend of Blue Eyes Fusion Monsters): a 15-card Extra Deck per player, a zone on the mat, Fusion Summon from hand/field using the listed materials, deck builder section.
- **Counter Traps / spell speed 3**, **Continuous Spell/Trap** effects that trigger each turn, **once-per-turn** limits, monster **Quick effects** and **Ignition effects** (activate from the field in Main Phase).
- **Ritual Summon**, **Special Summon from hand/Deck conditions**, **Gemini/Spirit/Union** monsters, **Toon**.
- **Damage Step / battle timing** (currently simplified: no responses between damage calculation and the end of battle).

### 3. Quality and polish (any time, pure scene/UI work; do not combine with engine work)
- Better card animations (summon bursts by attribute, attack slashes, destruction shatter), screen pulse on big damage, win/lose screen.
- Start page and deck builder visual pass (the 3D duel scene was already restyled: felt mat, rune circle, framed zones, embers, LP plates, phase track).
- Performance on the real headset: the rune ring and embers in `updateAmbient` (`js/duel_scene.js`) are the first things to thin out if frames drop.

### 4. Not for an agent: needs the owner's real Quest
- Whether the finger tap feels right (thresholds in `POKE` in `js/main.js`), whether resting hands cause stray taps, how the mat looks on a real table, performance.

## Known simplifications (also listed in README "Simplified")
A Field Spell takes a Spell/Trap zone and replaces your previous one; Armed Ninja and Reaper of the Cards only target face-up cards; Stop Defense only targets
face-up monsters; Sangan and Witch of the Black Forest have no "once per turn / same name" lock; flip effects activate after the Summon's response window.

## Skipped (needs engine work)
(An agent adds lines here: card name, set, why.)

## Report
(An agent adds its report here when done.)
