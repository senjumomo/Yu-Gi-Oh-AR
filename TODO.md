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
- [x] **Extra Deck + Fusion Summon** (Polymerization and all 25 Fusion Monsters from Legend of Blue Eyes & Metal Raiders): a 15-card Extra Deck per player, a zone on the mat, Fusion Summon from hand/field using the listed materials, deck builder & validation support, YDK #extra import/export.
- [x] **Ritual Summon** (Chaos Form, Blue-Eyes Chaos MAX Dragon, Blue-Eyes Chaos Dragon): Main Deck ritual monsters (cannot Normal Summon/Set), ritual tribute combination solver, hand/field tribute & GY banish, indestructible & target immunity flags, double piercing damage.
- [x] **Synchro Summon & Tuner Monsters** (The White Stone of Legend, Sage with Eyes of Blue, Azure-Eyes Silver Dragon, Blue-Eyes Spirit Dragon): Extra Deck Synchro Monsters, Tuner monster classification, Level matching combo solver, field-to-GY materials, summoned trigger queueing, monster ignition activations, Dragon protection aura.
- **Counter Traps / spell speed 3**, **Continuous Spell/Trap** effects that trigger each turn, **once-per-turn** limits, monster **Quick effects** and **Ignition effects** (activate from the field in Main Phase).
- **Special Summon from hand/Deck conditions**, **Gemini/Spirit/Union** monsters, **Toon**.
- **Damage Step / battle timing** (currently simplified: no responses between damage calculation and the end of battle).

### 3. Quality and polish (any time, pure scene/UI work; do not combine with engine work)
- ~~Better card animations~~ done (and see the next line for round 2): attribute-coloured summon ring + light column, attack slash, destruction ring, LP plate shake/ring on damage, bigger victory/defeat finish with a turn/LP summary (`shockRing/beam/slash/shake/summonFx` in `js/duel_scene.js`). A red wash at the edges of your view (head-locked quad on the camera, `hitFlash` in `js/duel_scene.js`) when you take 1000+ damage. Still open: card-specific effect art.
- **Round 2 done** (`js/duel_fxkit.js` = beams, lightning, vortex, dome, orbs, card shatter, screen wash; `js/duel_cardfx.js` = what famous cards look like): Raigeki (lightning on each monster), Dark Hole (vortex), Pot of Greed, Graceful Charity, Mirror Force (barriers), Magic Cylinder, Sakuretsu Armor, Trap Hole, Monster Reborn, Heavy Storm, Mystical Space Typhoon, Fissure, Polymerization, Swords of Revealing Light, Change of Heart, the burn and heal Spells, the Counter Traps. Attacks are styled by the monster (Blue-Eyes breath, Blue-Eyes Ultimate triple beam, Red-Eyes fire, Dark Magician orb, Summoned Skull lightning; by Type for the rest). Destroyed cards shatter into pieces. Summons drop in with a squash, draws arc, position changes settle, an Equip Card sends a beam to its monster and leaves a faint gold edge. Life Point plates count down over about a second with a white trail, beat slowly below 25%, and the duel ends on a result screen with the duel's numbers (turns, damage dealt and taken, biggest hit, monsters destroyed/lost/summoned). To give a card its own look add it to `SPELLS` in `js/duel_cardfx.js`.
- **Guided practice duel done** (`js/duel_tutorial.js`; add steps there). Ideas: steps for Defense Position and Flip Summons, chains and Counter Traps, the Extra Deck and Fusion; a second lesson deck.
- **Sound and turn presentation done**: see README "Sound and turns". Untested on a real headset: levels and how loud the music sits against the effects.
- Start page and deck builder: the opponent list and the builder's set/type filters are now dropdowns (were ~25 chips each). The set filter shows a completion bar, and the two starter decks have their own hero art (Red-Eyes, La Jinn). Still open: a set picker with a cover card per set.
- Performance on the real headset: the rune ring and embers in `updateAmbient` (`js/duel_scene.js`) are the first things to thin out if frames drop.

### 4. Not for an agent: needs the owner's real Quest
- Whether the finger tap feels right (thresholds in `POKE` in `js/main.js`), whether resting hands cause stray taps, how the mat looks on a real table, performance.

## Known simplifications (also listed in README "Simplified")
A Field Spell takes a Spell/Trap zone and replaces your previous one; Armed Ninja and Reaper of the Cards only target face-up cards; Stop Defense only targets
face-up monsters; Sangan and Witch of the Black Forest have no "once per turn / same name" lock; flip effects activate after the Summon's response window.

## Skipped (needs engine work)
### Metal Raiders (MRD)
- ~**Extra Deck / Fusion Summon (15 cards)**~: **DONE** — All 15 MRD Fusion Monsters (and all 10 LOB Fusion Monsters) + Polymerization are scripted, tested, and operational.
- ~**Counter Traps / Spell Speed 3 (4 cards)**: *Horn of Heaven, Magic Jammer, Seven Tools of the Bandit, Solemn Judgment* — MRD: needs Counter Trap / Spell Speed 3 chaining and cost mechanics.~ **DONE**: all four scripted (`fx({ speed: 3, counter: ..., cost: ... })`).
- **Special Summon Conditions (5 cards)**: Gate Guardian is DONE (`specialFromHand.options` lists the Tribute choices). Still skipped: *Harpie Lady Sisters, Elegant Egotist* (Harpie Lady is not scripted yet), *Great Moth, Larvae Moth* (need Petit Moth + Cocoon of Evolution turn counting) — MRD: needs Special Summon from hand/Deck conditions and procedures.
- **Monster Ignition / Field Activation (7 cards)** (Cannon Soldier, Catapult Turtle, Barrel Dragon, Time Wizard and The Little Swordsman of Aile are DONE; still skipped: *Blast Juggler* (a Standby Phase choice), *Cocoon of Evolution* (Petit Moth chain)): *Barrel Dragon, Blast Juggler, Cannon Soldier, Catapult Turtle, Cocoon of Evolution, The Little Swordsman of Aile, Time Wizard* — MRD: needs Main Phase monster Ignition/field activation actions.
- ~**Attribute Booster Auras (6 cards)**: *Bladefly, Hoshiningen, Little Chimera, Milus Radiant, Star Boy, Witch's Apprentice* — MRD: needs monster continuous attribute aura support in `refreshFields`.~ **DONE**: scripted with `effect.aura` (ATK-only, computed in `refreshFields`).
- ~**Direct Attack Monster Abilities (6 cards)**: *Jinzo #7, Leghul, Mystic Lamp, Ooguchi, Queen's Double, Rainbow Flower* — MRD: needs monster direct attack bypass in `legalActions` when opponent controls monsters.~ **DONE**: scripted with `effect.directAttack`.
- ~**Battle Damage Triggers (4 cards)**: *Masked Sorcerer, Robbin' Goblin, The Bistro Butcher, White Magical Hat* — MRD: needs damage step / battle damage trigger support.~ **DONE**: scripted with the `battleDamage` trigger (Masked Sorcerer, Bistro Butcher, White Magical Hat, Robbin' Goblin).
- ~**Quick / Battle Effect Monsters (4 cards)**: *Kazejin, Kuriboh, Sanga of the Thunder, Suijin* — MRD: needs Damage Step Quick Effects and hand activations during battle.~ **DONE**: Damage Step window (`trigger: 'damageCalc'`) + Quick Effects from the hand (`fromHand`); Kuriboh, Kazejin, Sanga, Suijin scripted.
- **Standby Phase / Turn Counter Triggers (4 cards)**: Castle of Dark Illusions, Pumpking and Steel Scorpion are DONE (`effect.standby`, `effect.typeBoost`, `card.doomTurn`). Still skipped: *Mushroom Man #2* (its End Phase "pay 500 LP to give it away" is a choice the End Phase has no way to ask yet) — MRD: needs multi-turn Standby Phase effect triggers.
- **Battle Position Change Triggers (4 cards)**: Crass Clown, Dream Clown and Tainted Wisdom are DONE (triggers `toAtk` / `toDef`). Still skipped: *Yado Karu* (needs choosing any number of cards and an order) — MRD: needs triggers for monster battle position changes.
- **Continuous Equip Standby / Special Mechanics (5 cards)**: *Germ Infection, Paralyzing Potion, Ring of Magnetism, Stim-Pack, Sword of Deep-Seated* — MRD: needs continuous equip standby degradation, per-monster attack locks, attack redirection, and non-monster Graveyard trigger hooks.
- ~**GY-to-Hand Retrieval (2 cards)**: *Magician of Faith, Mask of Darkness* — MRD: engine lacks Graveyard-to-hand retrieval helper (`H.toHand` only accepts `mz` and `H.searchToHand` only accepts `deck`).~ **DONE**: `H.gyToHand` + selector `where: 'gy'`; both scripted.
- **Deck Inspection / Reordering (1 card)**: *Big Eye* — MRD: needs deck top reordering UI/stage.
- ~**Dual Triggers (1 card)**: *The Immortal of Thunder* — MRD: engine only supports a single string trigger (`e.trigger`) per card, not dual Flip and sentToGy triggers.~ **DONE**: `effect` + `effect2` with different triggers (The Immortal of Thunder).
- ~**Attack Cost Hook (1 card)**: *Dark Elf* — MRD: needs attack declaration LP payment cost hook.~ **DONE**: `effect.attackCost` (Dark Elf).
- ~**Attack Declaration Coin Toss (1 card)**: *Jirai Gumo* — MRD: needs attack declaration trigger for attacking monster.~ **DONE**: `effect.onDeclare` + `H.coin` (Jirai Gumo).
- ~**Battle Destruction Trigger (1 card)**: *The Unhappy Maiden* — MRD: `sentToGy` trigger does not differentiate battle destruction vs card effect.~ **DONE**: `effect.endsBattle` (The Unhappy Maiden).
- ~**Dynamic Stat Swap (1 card)**: *Shield & Sword* — MRD: needs turn-duration original ATK/DEF swap in engine.~ **DONE**: `card.swapped`, cleared at the End Phase (Shield & Sword).
- ~**Hand Discard Monster Activation (1 card)**: *Thunder Dragon* — MRD: engine only allows monsters in hand to Summon or Set.~ **DONE**: `fromHand` ignition effects (Thunder Dragon).
- **Destruction Substitution (1 card)**: *Fake Trap* — MRD: needs trap destruction substitution hook.
- ~**Continuous Attacker Debuff (1 card)**: *Electric Lizard* — MRD: needs persistent tracking of which attacker cannot attack on next turn.~ **DONE**: `effect.onAttacked` + `card.noAttackTurn` (Electric Lizard).
- ~**Dynamic Stat Calculation Hooks (4 cards)**: *Lava Battleguard, Swamp Battleguard, Muka Muka, Shadow Ghoul* — MRD: `atk(c)` has no hooks for dynamic monster effect ATK calculation based on board, hand, or GY state.~ **DONE**: `effect.selfAtk/selfDef(H, s, card)` recomputed in `refreshFields`; all four scripted.

### Magic Ruler (MRL)
54 of 81 missing cards are scripted (see Task 10). Still skipped:
- **Toon family (5)**: *Toon World, Toon Mermaid, Toon Summoned Skull, Manga Ryu-Ran, Blue-Eyes Toon Dragon* — need "Special Summon only while you control Toon World", no attack on the turn they come in, 500 LP per attack, destroyed with Toon World, and the direct-attack-unless-they-have-a-Toon rule.
- **Equip cards that come back or take control (4)**: *Axe of Despair, Horn of Light, Malevolent Nuzzler* (optional "pay LP / Tribute to put it on top of the Deck": the engine has no yes/no prompt), *Snatch Steal* (permanent control tied to an Equip Card plus a Standby Phase effect).
- **Needs a yes/no prompt or a choice the engine lacks**: *Painful Choice* (the opponent picks from 5 cards you show), *Tailor of the Fickle* (move an Equip Card), *Fairy's Hand Mirror* (redirect a Spell's target), *Curse of Fiend* (activates in the Standby Phase), *Darkness Approaches*, *Jigen Bakudan*, *Spear Cretin*, *Weather Report* (extra Battle Phase), *Kotodama* (destroy same-name monsters as they appear).
- **Discard-by-effect triggers**: *Electric Snake, Minar, Penguin Knight* (the engine does not record who made a discard).
- **Other**: *Chain Energy* (every play from hand costs LP), *Ceremonial Bell* (hands stay revealed), *Black Illusion Ritual + Relinquished* (its Equip-the-monster effect), *Magical Labyrinth + Wall Shadow*.

## Report
### Task 1: Metal Raiders (MRD) Set Scripting (branch `gemini/metal-raiders`)
- **What was scripted**:
  - Added `"MRD": "Metal Raiders"` to `SETS` in `tools/update-vanilla.py`, regenerated `data/sets.json`.
  - 64 cards in Metal Raiders are now playable in duel mode (51 Normal Monsters via `data/vanilla.json`, 5 existing scripted cards + 2 vanilla base cards, and 8 newly scripted cards).
  - 8 new cards scripted in `js/duel_cards.js` with verified `META` entries:
    - `Block Attack` (Normal Spell, Common)
    - `Tremendous Fire` (Normal Spell, Common)
    - `Soul Release` (Normal Spell, Common)
    - `Tribute to the Doomed` (Normal Spell, Super Rare)
    - `The Cheerful Coffin` (Normal Spell, Common)
    - `Share the Pain` (Normal Spell, Common)
    - `Princess of Tsurugi` (Flip Effect Monster, Rare)
    - `Dragon Piper` (Flip Effect Monster, Common)
  - Created 3 legal, MRD-exclusive theme decks in `js/decklib.js`:
    - `mrd:beatdown` ("MRD: Skulls & Raiders", Hero: Summoned Skull)
    - `mrd:burn` ("MRD: Fire & Needles", Hero: Princess of Tsurugi)
    - `mrd:guardians` ("MRD: Machine & Beast", Hero: Garnecia Elefantis)
  - Added `tests/mrd.test.mjs` with 11 tests covering IDs, rarities, card mechanics, deck legality, and AI-vs-AI duels.
  - Stamped modules with `python tools/stamp.py`.
- **What was skipped**:
  - 80 cards requiring engine work (Extra Deck Fusion, Counter Traps, Ignition/field activation, Standby triggers, position change triggers, GY-to-hand retrieval, damage step battle triggers, etc.) — all detailed in "Skipped (needs engine work)" above.
- **What failed**:
  - Initial `update-vanilla.py` and `stamp.py` failed with `UnicodeEncodeError` on Windows default `cp1252`; fixed by specifying `encoding="utf-8"`.
- **What could not be tested**:
  - Real Quest headset comfort, hand tracking feel (pinch/poke), mat positioning in physical AR, and headset rendering frame rates. All tested via headless Node unit/integration tests.

### Task 2: Extra Deck & Fusion Summoning Engine Feature (branch `gemini/engine-fusion`)
- **What was implemented**:
  - **Rules Engine (`js/duel_engine.js`)**:
    - `s.players[p].extra` 15-card Extra Deck per player initialized in `createDuel({ decks, extraDecks = [[], []], ... })`.
    - `detach` supports `c.loc === 'extra'`.
    - `toHand` bounces Fusion monsters (`def(c).sub === 'fusion'`) back to `extra` instead of `hand`, emitting `toExtra`.
    - Helpers: `matMatches`, `availableMaterials`, `findMaterialCombo`, `getValidFirstMaterials`, `getValidSecondMaterials`, `canFusionSummon`, and `fusionSummon`.
  - **Cards & META (`js/duel_cards.js`)**:
    - `fusionMonster(...)` definition helper for Fusion monsters.
    - `polymerization` Normal Spell with staged decision flow (`pickFusion` -> `pickMat1` -> `pickMat2`).
    - All 10 Fusion Monsters from Legend of Blue Eyes (LOB): *Fusionist, Metal Dragon, Darkfire Dragon, Charubin the Fire Knight, Flame Swordsman, Karbonala Warrior, Flame Ghost, Gaia the Dragon Champion, Dragoness the Wicked Knight, Flower Wolf*.
    - All 15 Fusion Monsters from Metal Raiders (MRD): *Skull Knight, Kaminari Attack, Black Skull Dragon, Empress Judge, Roaring Ocean Snake, Bickuribox, Deepsea Shark, Thousand Dragon, Giltia the D. Knight, Twin-Headed Thunder Dragon, Musician King, Punished Eagle, Cyber Saurus, Rabid Horseman, Labyrinth Tank*.
    - Complete `META` entries for all 26 cards with verified YGOPRODeck IDs and print rarities.
  - **Deck Management & Serialization (`js/decklib.js`)**:
    - `MAX_EXTRA = 15`.
    - `validateDeck(keys, extra = [])`: enforces max 15 Extra Deck cards, only Fusion monsters in Extra Deck, no Fusion monsters in Main Deck, and max 3 copies of any card across Main + Extra.
    - `buildThemeDeck`: ensures Main Deck only selects non-Fusion monsters, and populates `extra` with matching fusions.
    - `parseDeckList`: parses `#extra` section into `extra: [...]`.
    - `exportYdk`: exports `#extra` section IDs.
    - `DeckStore`: saves and loads `extra` per deck.
  - **Visuals & 3D Scene (`js/duel_art.js` & `js/duel_scene.js`)**:
    - Added `ICON.extra` and `EXTRA` zone drawing on the playmat.
    - Added violet/purple `FRAME.fusion` for generated Fusion card faces.
    - Extra Deck cards positioned on the Extra zone in 3D scene.
    - Handled `fusionSummon` and `toExtra` animation events.
  - **AI (`js/duel_ai.js`)**:
    - Polymerization priority activation in Main Phase.
    - `chooseChoice` handles `extra` (highest ATK fusion) and `material`.
  - **Tests (`tests/fusion.test.mjs` & `tests/lob.test.mjs`)**:
    - Created `tests/fusion.test.mjs` with 10 comprehensive tests.
    - Updated `tests/lob.test.mjs`: asserts Legend of Blue Eyes is now 100% playable (126/126 cards).
    - 88 tests passing across all test suites.
- **What was skipped**:
  - Other Task 2 items (Counter Traps, Continuous Spell/Trap triggers, Ritual Summon, etc.) are slated for subsequent tasks.
- **What could not be tested**:
  - Real VR headset pass-through and physical finger poke on Extra Deck pile.

### Task 4: Ritual Summon Engine Feature (branch `gemini/features`)
- **Rules Engine (`js/duel_engine.js`)**:
  - `ritualSummon(...)`, `availableRitualTributes(...)`, `findRitualTributeCombo(...)`, `getValidNextRitualTributes(...)`.
  - Disallowed Normal Summon and Normal Set for `sub === 'ritual'`.
  - Target immunity (`targetImmune`) and indestructible (`indestructible`) passive flags in engine.
  - Double piercing battle damage in `damageCalc`.
- **Cards & META (`js/duel_cards.js`)**:
  - `ritualMonster(...)` helper.
  - Scripted `chaos_form`, `blue_eyes_chaos_max_dragon`, `blue_eyes_chaos_dragon`.
  - Registered META entries for all ritual cards with authentic YGOPRODeck IDs.
- **Visuals & AI**:
  - Dark blue/cerulean frame (`FRAME.ritual = ["#1b4d89", "#0f2b4c"]`).
  - Blue particle ring and mystic summoning burst.
  - AI Ritual Summoning valuation and logic.
- **Deck & Tests**:
  - `tests/ritual.test.mjs` (8 test cases).

### Task 5: Synchro Summoning & Tuner Engine Feature (branch `gemini/features`)
- **Rules Engine (`js/duel_engine.js`)**:
  - `isTuner(card)` Tuner classification (`d.tuner` or `d.effect?.tuner`).
  - `findSynchroCombos(cards, synchroUid, fieldMonsters)` exact Level summation matching 1 Tuner + 1+ non-Tuners satisfying card requirements.
  - `synchroSummon(s, synchroUid, p, matUids, pos)` sending materials to GY and placing Synchro monster into MZ from Extra Deck.
  - `toHand` bouncing Synchro monsters (`def(c).sub === 'synchro'`) back to Extra Deck.
  - Summoned trigger queueing (`queueSummonTrigger` & `openTrigger`) for SEGOC summoned effects.
  - Monster field activation support: `canStart` recognizes face-up monsters in MZ, `monsters(s, p)` in Main Phase generates activation actions, `responses` evaluates face-up MZ monsters.
  - `hasDragonProtection(s, tc)` Dragon effect protection preventing targeting and effect destruction.
  - Exposed `sendToGy` on engine helper table `H`.
- **Cards & META (`js/duel_cards.js`)**:
  - `synchroMonster(...)` helper.
  - `monster(...)` updated to accept `tuner` parameter.
  - Scripted `the_white_stone_of_legend`, `sage_with_eyes_of_blue`, `azure_eyes_silver_dragon`, `blue_eyes_spirit_dragon`.
  - Registered META entries (`79814787`, `8240199`, `40908371`, `59822133`).
- **Visuals & 3D Scene (`js/duel_art.js` & `js/duel_scene.js`)**:
  - White/silver Synchro card frame (`FRAME.synchro = ["#f8f9fa", "#dcdde1"]`).
  - Radiant silver/white particle burst on Synchro Summon.
  - `pickVariant` extended to support `materials` for interactive Extra Deck summoning.
  - Extra Deck pile tap opens Extra Deck viewer with Synchro Summon action buttons.
- **AI & Deck Management (`js/duel_ai.js` & `js/decklib.js`)**:
  - AI Main Phase Synchro Summoning priority and Tuner card evaluation.
  - `validateDeck` allows Synchro monsters in Extra Deck (max 15).
  - `buildThemeDeck` excludes Synchro monsters from Main Deck pools.
  - Updated `sd:blue_eyes_destiny` decklist with Tuner and Synchro monsters.
- **Tests**:
  - `tests/synchro.test.mjs` (8 test cases, all 110 tests passing across entire repo).

### Task 6: Structure Deck: Blue-Eyes White Destiny (SDWD) - Batch 1 (branch `gemini/features`)
- **Rules Engine (`js/duel_engine.js`)**:
  - Dynamic card properties via `base.asCard(c, base)` (e.g. *Dragon Spirit of White* treated as Normal Monster in hand/GY, *Blue-Eyes Alternative White Dragon* becoming *Blue-Eyes White Dragon* while on field or in GY).
  - Backtracking/permutation Fusion material matching (`matchMaterials` with bitmask solver) supporting exact name and generic predicate mixing.
  - Contact Fusion (`contactFusion` action) sending materials from field to GY without Polymerization.
  - Special Summon from hand via reveal condition (`specialFromHand` action).
  - End Phase Graveyard triggers (`endPhaseGy` processed in `endTurn` for cards sent to GY this turn).
  - Graveyard Ignition activations (`activateGy` action).
  - Multi-attack (`attacks: 2`) and all-monsters attack (`attackAll: true`) mechanics.
  - Battle indestructible flags and post-battle effects (`afterBattleBanish` for Twin Burst, `destroyBattledOpponent` for Ultimate Creature).
  - Complete card effect immunity (`c.unaffected === s.turn`) and battle immunity (`c.battleIndestructible === s.turn`).
  - Speed-2 Trap activations without triggers in Main Phase.
  - Support for multiple effects per card via `effect2` with backward-compatible action serialization.
- **Cards & META (`js/duel_cards.js`)**:
  - Scripted 11 authentic cards from the official SDWD Neuron decklist:
    - Fusions: *Blue-Eyes Twin Burst Dragon* (`2129638`), *Neo Blue-Eyes Ultimate Dragon* (`56532353`), *Blue-Eyes Tyrant Dragon* (`11443677`).
    - Spells: *Burst Stream of Destruction* (`17655904`), *The Melody of Awakening Dragon* (`48800175`), *Trade-In* (`38120068`).
    - Traps: *The Ultimate Creature of Destruction* (`56920308`), *Destined Rivals* (`22634473`).
    - Monsters/Tuners: *Blue-Eyes Alternative White Dragon* (`38517737`), *The White Stone of Ancients* (`71039903`), *Dragon Spirit of White* (`45467446`).
- **Deck Management (`js/decklib.js`)**:
  - Updated `sd:blue_eyes_destiny` preset deck with newly scripted cards (40 Main Deck + 7 Extra Deck).
- **Tests**:
  - `tests/sdwd.test.mjs` (11 comprehensive unit tests covering all 11 cards and new mechanics; all 121 tests passing across repo).



### Task 7: Engine batch 1 (branch `engine1`, by the engine agent, not Gemini)
- **New engine features** (all with tests in `tests/counter.test.mjs` and `tests/continuous.test.mjs`):
  - Counter Traps: a speed-3 effect can only be answered by speed 3 (the chain rule already did this); `fx({ counter: 'spell'|'trap'|'spelltrap' })` negates the activation below it and destroys the card.
  - Activation costs, paid when the card is activated, before it goes on the chain: `fx({ cost: { lp: n | 'half', discard: 1, tribute: 1 } })`. A cost you pick (a card to discard or Tribute) is the action's `target`, so the duel screen asks you to tap it.
  - `oncePerTurn: true` on any effect (tracked per card and effect, `card.optTurn`); monster Ignition effects (a face-up monster's own effect in your Main Phase) already worked once cards used it.
  - `effect.directAttack`, `effect.aura {up, down}` (Attribute ATK auras), `effect.selfAtk/selfDef` (ATK/DEF that follow the board), trigger `battleDamage` (monsters, and a Continuous Trap's second effect), `H.gyToHand`, `H.discardRandom`, selector `where: 'gy'`.
- **New cards (28)**: Magic Jammer, Seven Tools of the Bandit, Horn of Heaven, Solemn Judgment, Cannon Soldier, Catapult Turtle, Jinzo #7, Leghul, Mystic Lamp, Ooguchi, Queen's Double, Rainbow Flower, Bladefly, Hoshiningen, Little Chimera, Milus Radiant, Star Boy, Witch's Apprentice, Lava Battleguard, Swamp Battleguard, Muka Muka, Shadow Ghoul, Masked Sorcerer, The Bistro Butcher, White Magical Hat, Magician of Faith, Mask of Darkness, Robbin' Goblin.
- **Simplified**: Horn of Heaven / Solemn Judgment (Summon) act in the window after the Summon: the monster is already on the field and is destroyed (the same as Trap Hole), not stopped before it lands. Solemn Judgment's Special Summon clause is not covered. Muka Muka / Shadow Ghoul / auras are recomputed whenever the engine emits an event.

### Task 8: Engine batch 2: Damage Step and Standby Phase (branch `engine2`, by the engine agent)
- **Damage Step**: after the attack-declaration window closes and before damage is dealt, a `damageCalc` response window opens (`s.prio.trigger = { kind: 'damageCalc', attacker, target }`). It is skipped at once if nobody can respond. Effects can set `s.flow.zeroAtk` (attacker's ATK is 0 for this battle) or `s.flow.noDamageFor = player` (that player takes no Battle Damage). Quick Effects can be activated from the hand with `fromHand: true` plus a `pay` that discards the card.
- **Standby Phase**: the engine already ran `effect.standby(H, s, card, turnPlayer)`; new are card counters that reset when the card leaves the field (`castle`, `pk`, `doomTurn`, `noAttackTurn`, `usedOnce`, `optTurn`) and `effect.typeBoost(H, s, card) -> { type, atk, def }` (a monster that boosts every monster of a Type, recomputed in `refreshFields`).
- **New cards (10)**: Kuriboh, Kazejin, Sanga of the Thunder, Suijin, Castle of Dark Illusions, Pumpking the King of Ghosts, Steel Scorpion, Electric Lizard, Dark Elf, The Unhappy Maiden. Tests: `tests/damagestep.test.mjs`; e2e scenario S (the AI uses Kuriboh against your attack).
- **Simplified / interpretations**: only the player being attacked gets the Damage Step window (the attacker's side cannot respond there); Steel Scorpion destroys the attacker at the End Phase of its controller's turn 4 turns after the attack (the 2nd of that player's turns after the attack, read literally); Castle of Dark Illusions only boosts Zombies after its FLIP effect has resolved; Pumpking gains +100 per Standby Phase to a maximum of +400 and resets when no Castle is face-up.

### Task 9: Engine batch 3 (branch `engine3`, by the engine agent)
- **New engine pieces** (tests in `tests/engine3.test.mjs`): `H.coin(s, player, label)` (emits a `coin` event the scene shows as HEADS / TAILS), `H.shuffleDeck`, attack-declaration hook `effect.onDeclare`, Special Summon from hand with chosen Tributes (`specialFromHand.options(H, s, p, card)` returns the Tribute combinations; actions carry `tributes`), position-change triggers `toAtk` / `toDef`, a second `sentToGy` trigger on `effect2`, `card.swapped` (original ATK/DEF switched until the End Phase), `card.tempAtk`.
- **New cards (11)**: Barrel Dragon, Time Wizard, Jirai Gumo, Gate Guardian, Crass Clown, Dream Clown, Tainted Wisdom, The Little Swordsman of Aile, The Immortal of Thunder, Shield & Sword, Thunder Dragon.
- **The AI** now Special Summons from the hand (it never did before), uses Barrel Dragon on the strongest monster, Time Wizard when behind on the board, and Thunder Dragon.
- **UI fix**: Cancel (while choosing Tributes or targets) moved from floating over the middle of the monster row to the command bar, where it was covering the monsters you needed to tap.
- **Simplified**: a coin "call" is made at random (the odds are identical to a human call); Thunder Dragon adds as many as possible (up to 2) rather than letting you take fewer.
- **Still skipped**: Mushroom Man #2, Yado Karu, Big Eye, Blast Juggler, Fake Trap, the Harpie Lady / Elegant Egotist pair, and the Petit Moth / Cocoon of Evolution / Larvae Moth / Great Moth chain.

### Task 10: Magic Ruler (MRL) (branch `mrl`, by the engine agent)
- `MRL` added to `SETS` (131 cards); 54 scripted: 17 Spells/Traps with templates or small hand-written effects, 7 Field Spells by Attribute/position, 3 hand-looking Spells, 6 "destroyed by battle, summon from the Deck" monsters, Giant Germ, Nimble Momonga, Banisher of the Light, Boar Soldier, Ameba, Griggle, Karate Man, Flash Assailant, Maha Vailo, Dark Zebra, Hiro's Shadow Scout, Invader of the Throne, Cyber Jar, 3 Ritual Monsters with their 3 Ritual Spells, Senju of the Thousand Hands, Sonic Bird. With the plain Normal Monsters the set is 104 of 131 playable.
- **New engine pieces**: `effect.fieldMod(def, card) -> {atk, def}` (Field Spells by Attribute or position), `effect.equipMod` (Equip Card bonus that follows the game: Megamorph), `temp {atk, def}` until the End Phase (`card.tempAtk/tempDef`), `effect.banishGy`, `effect.controlShift`, `H.swapControl`, `H.toDeckTop`, `H.deckToHand`, the `how` of a Summon (`normal` | `flip` | `special`) in `summoned` triggers, the `reason` of a `sentToGy` trigger (`battle` ...), `sentToGy` triggers from the Spell/Trap zone, `effect.attackTax {canPay, pay}` and `effect.noAttackAtk` (Toll, Gravekeeper's Servant, Messenger of Peace), `card.bound` (Spellbinding Circle), Standby Phase effects on Spell/Trap cards, `H.toHand` from the Spell/Trap zone, choice kind `oppHand` (the duel screen lists their hand), fx pieces `fromDeck`, `onlyBattle`, `fieldMod`, `temp`, `when.maxAtk/maxDef`.
- **Decks**: Ritual Feast, Field Day, Lockdown, Chaos Jar (`MRL_DECKS` in `js/decklib.js`, 40 cards each, all from the set), played against each other by the AI in `tests/mrl.test.mjs`.
- **Simplified**: Messenger of Peace pays its 100 LP automatically (the engine has no yes/no prompt; it is destroyed when you cannot pay). The "you can" Special Summon of the six battle-destroyed monsters is mandatory when a target exists. Nimble Momonga's copies come in face-up Defense Position (the engine only does face-up Special Summons). Cyber Jar's revealed monsters come in face-up Attack Position. Hiro's Shadow Scout shows the drawn cards only when the Spells among them are discarded. Megamorph can only be equipped to your own monsters. A coin-less list of Summon Traps (Eatgaboon, House of Adhesive Tape) also sees Flip Summons.
