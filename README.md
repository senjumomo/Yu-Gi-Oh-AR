# Yu-Gi-Oh! AR (formerly PackVR): pack opening on the Meta Quest

This repo also holds **Card Binder**, the Android collection tracker, in [`CardCollection/`](CardCollection/).


A web page you open in the **Meta Quest Browser**. Booster packs float in front of you through the
passthrough cameras; you pick one, tear it open by hand, and the cards come out one at a time. It does
**pack opening only** and sits next to the Android app it shares its foil shader with (`CardCollection/`, see its README).

## Using it
1. Host the folder over HTTPS (WebXR needs it): turn on GitHub Pages for the repo (Settings → Pages →
   Deploy from a branch → pick the branch, folder `/ (root)`), then open
   `https://senjumomo.github.io/Yu-Gi-Oh-AR/` in the Quest Browser. (On a free GitHub plan, Pages only
   works while the repository is public.)
2. On the start page search for a set (name or code; its pack shows in the corner), choose **Graphics**
   (*Sharp* renders the headset view bigger; *Smooth* is lighter if it ever stutters), tap **Enter AR**
   and allow it. The packs appear about 55 cm in front of you, leaning back a little so they face you.
3. **The shelf**: five packs on an arc with their real artwork. **Newer / Older** page through every set;
   **Sets** (menu bar) jumps to a year. **Reach out and pinch a pack** with thumb and index finger to pick
   it (or point at it and pinch; with controllers, aim and pull the trigger).
4. **Pinch the top edge of the pack and drag across** to tear it. Let go early and it closes again.
   **Shelf** (menu bar) puts the pack back.
5. **The cards**: Rare and better flip by themselves after a glow and shake; Super and up get a rarity
   banner and sparkles, Ultra and up add spinning god rays. **Grab a card** to turn it in your hand (the
   foil follows how you tilt it and where your head is), **throw it away** for the next.
   **Previous** brings the last card back; **Skip** jumps to the summary.
6. **The summary**: all nine cards, the pack's value, your best pull and a count per rarity. Pinch any
   card to look closer (it grows in your hand and goes back when you let go). **Open another pack** gives a
   new pack of the same set straight away; **Back to shelf** goes back to the packs.
7. **The menu bar** is always at the bottom, tilted toward your eyes: Shelf (Back in the year picker),
   Previous, Skip, Sets, Recenter (moves everything in front of you again), Sound, Exit. Leaving a pack
   half-way and Exit ask "Sure?" first: press again within a few seconds.

"Preview on screen" runs the same thing in a normal browser with the mouse as the hand.

## How it's built
- `index.html` (start page), `js/main.js`: the scene (three.js, vendored in `vendor/`), hands/controllers,
  the screens (shelf, year picker, pack, cards, summary), tearing, effects. `js/packs.js`: set/card data
  from YGOPRODeck and the pack generator, a port of the Android app's `PackData.kt` (same pull rates).
  `js/art.js`: the pack wrapper (port of `PackArt`).
- **UI** (`js/ui.js`): every panel and button is a canvas drawn in millimetres at about 5400 pixels per
  metre with mipmaps and anisotropic filtering (the headset shows ~2600 at arm's length), so text stays
  sharp. Glass look, Material icons, hover glow and press feedback on every button. `tools/ui-sheet.html`
  is a contact sheet of all of it (open it through the dev server).
- **Atmosphere** (`js/fx.js`): a haze behind the stage, drifting motes, god rays, shockwave rings, glow
  behind cards, the tear guide and loading ring. On the headset it thins itself out if the frame rate drops.
- **The foil is the app's own shader.** `sync_from_app.py` copies the shader core and wrapper from
  `CardCollection/app/src/main/res/raw/holo_core.agsl` (this repo) + `HoloShaders.kt` into `gen/holo_shaders.js`, and the
  sounds into `sounds/`. Run `python3 sync_from_app.py` after changing either in the app; never edit
  `gen/` by hand. The foil's "tilt" comes from where a fixed room light reflects given the card's
  orientation and your head position (`updateTilt` in `js/shaders.js`). Interface blips are generated in
  `js/sound.js`.
- Card images come through **wsrv.nl** (a free image relay): YGOPRODeck's image server doesn't allow web
  pages to use its pictures in 3D (no CORS header) and the relay adds it. Card data, exchange rates and the
  card back come straight from their sources. No card art is stored in the repo.
- **After changing anything in `js/` or `gen/`, run `python3 tools/stamp.py`.** GitHub Pages lets a
  browser keep a file for ten minutes, and this page is several modules; the script gives every module a new
  address (a hash of the code, in the import map in `index.html`) so a reload can't mix old and new.
- Icons are Material Design icons (Apache License 2.0).

## Testing without a headset
`node tools/e2e.mjs` runs the flat preview in headless Chromium (mouse as the hand) through pick,
put back, tear, previous, skip, the summary, open another, the year picker and exit.
`node tools/e2e-xr.mjs` (`HANDS=1` pointing and pinching with bare hands, `DIRECT=1` reaching out and
touching with bare hands, no controllers) runs an emulated Quest 3 (Meta's IWER, `tools/iwer.min.js`) through a
real `immersive-ar` session, including the menu bar buttons. `node tools/shots-rare.mjs` forces a
line-up with big pulls and takes screenshots of the effects. All need Playwright installed globally, use
curl for the real network data (cached in the system temp folder), and pass `?fx=2` so the slow test machine doesn't
trigger the thinning-out (the emulated-hand runs also pass `&confirm=30`, because "Sure?" would time out).
What they can't check: how it feels on the headset (comfort, hand tracking, performance, haptics, sound).

## Duel mode
(What is left to build, and how to add cards: see `TODO.md`.)

Pick **Duel the AI** on the start page, choose a deck, and play a full Yu-Gi-Oh! duel on a real-sized playmat (5.9 × 8.6 cm
cards, about 70 cm wide) on your table in mixed reality, or on screen with the mouse. The AI plays the other deck.

- **Decks:** a rail of deck cards (carousel) with the deck's hero card, its colours and what is in it. There are 13 ready-made
  themed decks (Dragons, Warriors, Spellcasters, Fiends, Beasts, Machines, Aqua, Insects, Undead, Stone, Storm, and the two
  originals), plus **five Legend of Blue Eyes decks** made only from that set (Kaiba: Blue-Eyes, Yugi: Magic & Honour, The Forbidden
  One (Exodia), Forest & Sogen, Umi). The card pool is every **Normal Monster** in the game (687 of them, from YGOPRODeck, baked
  into `data/vanilla.json`) plus the 72 scripted cards (effect monsters, Spells and Traps). The builder's **Everything** chip lists all
  14,000+ cards (`data/allcards.json`, names only), with the ones the duel can't play yet greyed out and the reason when tapped
  (Fusion/Synchro/Xyz/Link need the Extra Deck, which isn't built; others aren't scripted yet). The set chip (**Legend of Blue Eyes**,
  `data/sets.json`) shows how much of that set is playable. `python3 tools/update-vanilla.py` refreshes all three data files. **New deck** (or editing one of the ready-made decks)
  opens the deck builder: browse/search/filter the pool, tap to add (max 3 copies, 40-60 cards), save it (kept in this browser),
  **Import** a `.ydk` file or a plain list of card names, **Export** back out. The opponent can be a specific deck or
  **Surprise me**.

- **Your turn:** point at (or pinch) a card in your hand or on your field, and its options (**Summon**, **Set**, **Activate**,
  **Attack**, **Flip Summon**, a position change) pop up right on the card. Level 5+ monsters ask you to tap the monsters to
  Tribute. In the Battle Phase tap a monster, then what to attack (or **Direct attack**). **Battle Phase**, **Main Phase 2** and
  **End Turn** are on the bar to the right of the mat.
- **Responding:** when the opponent summons or attacks and you have a Trap or Quick-Play Spell that fits, a prompt in the middle
  says what is happening ("Battle Ox attacks Gaia") with **Activate …** and **Pass**. Otherwise the duel carries on by itself.
  Chains resolve last-in-first-out.
- **Reactions you can read:** every time a Spell, Trap or effect activates (yours or the opponent's) it appears large with who
  played it, its name and its effect text, held long enough to read (longer for the opponent's, and for long text).
  **Continue** moves on early, **Last move** (left of the mat) shows it again, and damage says what caused it
  ("Magic Cylinder: you take 2000 damage").
- **Reading cards and choosing what to do:** tap any card you can see and it comes up **big in front of you** (foil shader,
  name, type, stats and effect text) with what you can do with it as buttons right beside it: **Summon**, **Set**,
  **Activate**, **Attack**, **Flip Summon**, a position change, and **Close**. The opponent's cards pop up the same way, to read,
  with only **Close**. Picking something from the menu steps the popup aside so you can tap the target (a monster to Tribute,
  something to attack, a card to discard). Tap a Graveyard pile to browse it (and to pick a Monster Reborn target).
- **Hands:** pinch from a distance (point and pinch), pinch right on a card or button, or just **tap with a fingertip**: point with your
  index finger and push it through the button or card (a quick push; resting hands do nothing). **Finger tap: On/Off** (left of the mat) turns it off.
- **Look:** the mat is felt with a gold border, a rune circle and framed zones with icons (swords, stars, deck, graveyard); a gold rim and a soft shadow lift it off the table, a slow rune ring and drifting embers surround it, and the free zones a chosen card can go to glow. The life-point plates are segmented bars (red when low) and the turn strip shows Draw / Main / Battle / Main 2 / End.
- **The mat:** **Move mat** (left of the mat) lets you pick the mat up and put it on your real table; **Higher / Lower** and
  **Face me** fine-tune it. The mat starts about 50 cm in front of you, 50 cm below your eyes.
- **Effects you'll meet:** Flip effects (Man-Eater Bug destroys a monster, Hane-Hane bounces one), "sent to the Graveyard"
  searches (Sangan, Witch of the Black Forest: pick from a list of your Deck), Equip Spells (Legendary Sword, Dragon Treasure),
  taking control until the End Phase (Change of Heart), draw-and-discard (Graceful Charity, Card Destruction), banishing
  (Bottomless Trap Hole). When an effect needs a decision you tap the card to discard, the monster to target, or the card
  to add from your Deck (long lists have a **More cards ›** button).
- **Reading the table:** every face-up monster has an ATK/DEF plate (green = boosted), the opponent's last actions show under
  "Your turn", and resting the pointer on any card for a moment reads it on the left. **Speed ×2** (left of the mat) doubles
  the animations.
- **What's in it:** 72 scripted cards (`js/duel_cards.js`): 23 monsters (6 with effects, Exodia), 41 Spells (equips of every type, burn and healing, Terrain/Field cards, Swords of Revealing Light, ...), 8 Traps, plus every other
  Normal Monster registered from `data/vanilla.json` (`registerVanilla`), and the decks above. Real card scans load from YGOPRODeck at runtime (a made-up face shows meanwhile); nothing from them is stored in the repo.
- **Guided practice duel:** tick "New to Yu-Gi-Oh!?" on the Duel page (or `?tutorial=1`) before starting. You get a fixed hand and a coach panel on the left of the mat that teaches, one step at a time: reading a card, a Spell, a Summon, setting a Trap, ending the turn, the opponent's turn, a Tribute Summon and attacking. It moves on when you do what it asks (or something further along), glows the card to tap, and never blocks anything. Script: `js/duel_tutorial.js`; test: scenario V in `tools/e2e-duel.mjs`.
- **Sound and turns:** the duel has its own synthesised sounds (hits, slashes, lightning, explosions, shatter, summons, a vortex, turn chimes, Victory and Defeat stings: `Sound.synth` in `js/sound.js`, no recorded audio) and optional ambient music (Menu → Music, off by default, remembered). Each turn change sends a wave across the mat in your colour (gold) or theirs (pink) and tints the rim and rune ring; the Battle Phase crosses two blades over the mat.
- **Look of the duel:** famous cards have their own animations and attacks are styled by monster (`js/duel_cardfx.js`, building blocks in `js/duel_fxkit.js`); destroyed cards shatter; the duel ends on a result screen with the numbers. These are pure visuals and never change a rule. Untested on a real headset: how they look at arm's length and whether the lightning, vortex and shatter pieces cost frames.
- **Simplified (Magic Ruler):** Messenger of Peace pays its 100 LP on its own; the six "destroyed by battle, Special Summon from your Deck" monsters must summon when they can; Nimble Momonga's copies come in face-up Defense Position; Cyber Jar's monsters come in face-up Attack Position; Megamorph only equips your own monsters. A coin "call" (Time Wizard, Jirai Gumo) is made at random, which has the same odds as choosing; Thunder Dragon adds as many as possible (up to 2). Only the player being attacked can respond in the Damage Step (Kuriboh, Kazejin...); Steel Scorpion's "2nd turn after the attack" is read literally (4 game turns later). Horn of Heaven and Solemn Judgment (Summon) act right after the Summon (the monster is destroyed, like Trap Hole) rather than before it lands; Solemn Judgment's Special Summon clause is not covered. Sangan and Witch of the Black Forest have no "once per turn / same name" lock; equips go on your own monsters
  only; flip effects activate after the Summon's response window; no damage-step timing.
- **Legend of Blue Eyes White Dragon** (the original set): 114 of its 126 cards play; what's missing is the 10 Fusion Monsters and
  Polymerization (they need the Extra Deck). Terrain cards (Forest, Mountain, Sogen, Umi, Wasteland, Yami) are Field Spells that boost
  or weaken matching monsters on both sides; Swords of Revealing Light and Dragon Capture Jar stay on the field; holding Exodia and its
  four limbs wins the duel. Simplified: a Field Spell takes a Spell/Trap zone and replaces your previous one; Armed Ninja and Reaper of
  the Cards only target face-up cards; Stop Defense only targets face-up monsters.
- **Not there yet:** the Extra Deck (Fusion/Synchro/Xyz/Link), Pendulum and Ritual cards, Counter Traps, online play.

How it is built:
- `js/duel_fx.js`: effect templates: a simple card is one line of data ("burn 500", "destroy all of the opponent's monsters") and the
  engine gets the same effect as hand-written code. Cards with unusual rules are still written by hand.
- `js/duel_engine.js`: the rules (phases, summons and tributes, battle, Spells/Traps/Quick-Play with a chain and response
  windows, Equip Spells, triggered effects, control change, and decisions in the middle of an effect via `s.choice`).
  Plain JS, no DOM, runs in Node. The state is plain JSON.
- `js/duel_cards.js`: the scripted cards. `js/decklib.js`: the deck library (themes, the Legend of Blue Eyes decks, validation, `.ydk`/name import, export, the full card list,
  `DeckStore` in localStorage). `js/deckui.js`: the deck carousel and builder on the start page (DOM, not 3D).
  `js/duel_ai.js`: the opponent (it only picks one of the engine's legal actions).
- `js/duel_scene.js`: the mat, cards and menus in three.js. It plays the engine's *events* one at a time (so cards move in the
  order things happened) and checks afterwards that what it shows matches the engine. `js/duel_art.js`: the mat and the
  made-up card faces.
- Tests: `node --test tests/*.test.mjs` (rules, 300 AI-vs-AI duels, deck library), `node tools/e2e-decks.mjs` (the deck
  screens: carousel, builder, import/export, saving), `node tools/e2e-duel.mjs` (plays by clicking the
  on-screen menus in headless Chromium, then lets the AI play a whole duel in the scene), `node tools/e2e-duel-xr.mjs`
  (emulated Quest 3: aim and pull the trigger, `HANDS=1` / `DIRECT=1` for bare hands, drag the mat).
  `node tools/shots-duel.mjs` / `shots-duel-ux.mjs` / `shots-decks.mjs` just save screenshots. Page parameters for tests:
  `?mode=duel&seed=N&first=0|1&duelspeed=N&autoduel=1&mydeck=<id>&oppdeck=<id>`.
