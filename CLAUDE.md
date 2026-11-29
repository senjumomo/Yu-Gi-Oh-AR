# Yu-Gi-Oh! AR

Everything Yu-Gi-Oh! for one user (South Africa, prices in rand, phone on Android 17, Meta Quest):

| Where | What |
|---|---|
| repo root (`index.html`, `js/`, `gen/`, `tools/`) | **Yu-Gi-Oh! AR** (was PackVR): pack opening in mixed reality on the Meta Quest, a WebXR page served by GitHub Pages at https://senjumomo.github.io/Yu-Gi-Oh-AR/ |
| `CardCollection/` | **Card Binder**: Android app (`com.senjumomo.cards`), collection tracker with holo card viewer and pack opening simulator, its own Gradle project |

Both were split out of `senjumomo/General-Android-Apps` with history (the old Card Binder APK copies were
dropped from history to keep the repo small). `README.md` covers the AR page; `CardCollection/README.md`
covers the app. Read the relevant one before changing it.

## Working with the user

- **Card Binder**: they install the **release APK** sideloaded. After every change: build `assembleRelease`,
  copy it to `CardCollection/apk/CardBinder.apk`, commit, push, and send it. Release builds are signed with
  the debug key on purpose (installs straight over the previous version).
- **AR page**: they open it in the Quest Browser. After changing anything in `js/` or `gen/`, run
  `python3 tools/stamp.py` before committing. They have no working controllers: hands are the main input.
- They judge things visually and send screenshots. Before handing over a visual change, render it
  (Paparazzi snapshots, the holo preview tools, `tools/e2e*.mjs`) and look at it yourself.
- Plain-language summaries; be upfront about what couldn't be tested on a real device (camera, haptics,
  motion feel, performance, headset hand tracking).
- Push to `main` only when asked unless told otherwise.
- **Duel mode** (`js/duel_*.js`, see README "Duel mode"): the engine/cards/AI are pure JS with tests (`node --test tests/duel.test.mjs`);
  the scene (`duel_scene.js`) turns engine EVENTS into motion (a `view` model updated per event, eased poses) and the
  engine's `legalActions` into menus. Engine API: `createDuel`, `legalActions(s)` (for `s.waiting`), `apply(s, action)` →
  `{events}`. Players with no legal response are passed automatically (`settle`); speed-1 Spells can never be chained
  (tested). The human is always seat 0. Check duel changes with `tools/e2e-duel.mjs` (clicks the real menus, then an AI-vs-AI
  duel) and `tools/e2e-duel-xr.mjs` (emulated Quest); `?mode=duel&seed=N&first=0|1&duelspeed=8&autoduel=1` on the page for
  tests. Effects: a card's `effect` has `speed`, optional `trigger` ('flip' | 'sentToGy' | a window like 'summoned'),
  `targets`, `resolve` and `stages` (named follow-ups run after a decision: `H.ask(...)` pauses the chain and sets
  `s.choice`; the scene turns `s.choice` into taps). Stat changes live in `card.atkMod/defMod` (equips); never read raw
  `CARDS[id].atk` for a card on the field, use `atk(c)`. New events the scene must handle: effect, equip, control, toHand,
  banish, search. Real-headset feel (hand tracking, comfort, the mat on a real table, performance) is untested: say so.
  Menus: items from `itemsFor()` carry `where`: `bar` (phases), `card` (floats on the selected card, billboarded to the head)
  or `center` (decisions: respond/pass, Continue, rematch). Activations go through `holdShowcase()` (card + text + Continue);
  never replace it with a bare sleep or players cannot read what the opponent did.
  Card data (`ygo` ids, stats) was checked against YGOPRODeck; verify any new card the same way.
  **Deck library / popup:** `data/vanilla.json` (673 Normal Monsters from YGOPRODeck, refresh with `tools/update-vanilla.py`) is
  registered at startup by `registerVanilla` (keys `y<ygoId>`, so a deck is just a list of card keys); `js/decklib.js` has the pure
  logic (themes, `validateDeck` 40-60 cards / 3 copies, `.ydk` + name import, export, `DeckStore` = localStorage
  `yugioh.decks.v1`) and `js/deckui.js` the DOM carousel/builder (prefs `yugioh.mine`, `yugioh.opp`). Card images on the page are
  plain `<img>` from images.ygoprodeck.com; WebGL textures need the wsrv.nl relay. In the scene, tapping a card opens `cardPop`
  (big card + text + the `where: "popup"` menu items from `itemsFor()`); picking something that needs a target closes it
  (`ui.mode` set → popup steps aside). Opponent cards get Close only. Tests: `node --test tests/*.test.mjs` (the directory form
  `tests/` does not work), `tools/e2e-decks.mjs`, scenarios L (popup) and M (showcase/Continue/Last move) in `tools/e2e-duel.mjs`.
  **Effect templates** (`js/duel_fx.js`): `fx({ burn: 500 })`, `fx({ all: {who:'opp'}, do:'destroy' })`, `fx({ target:{...}, do:'toHand',
  trigger:'flip' })`, `fx({ speed:2, when:{opp:'attack'}, attack:'negate' })` etc. build the same effect object as hand-written code
  (pieces and selectors are documented at the top of the file). ~40 cards use them; write NEW simple cards as templates and only
  hand-code cards with unusual rules (they can mix: spread an `fx(...)` result and override `resolve`). Add a piece to `duel_fx.js`
  (with a test in `tests/fx.test.mjs`) when you see a pattern three cards share.
  **Finger tap** (duel only, `updatePoke` in `js/main.js`): a pointing fingertip (index out past middle/ring) that was >1.4 cm in
  front of a button/card and then moves through it at >0.12 m/s (over >=60 ms) presses it; 0.45 s cooldown; switch on the mat
  ("Finger tap: On/Off", pref `yugioh.poke`, `?poke=0|1`). Pinch (far or near) still works as before. Test: `POKE=1 node
  tools/e2e-duel-xr.mjs` (uses `?pokeany=1`, which skips the finger-pose check because the emulated hand
  cannot curl fingers); it also checks a slow drift onto a button does NOT press. Real-headset
  feel (thresholds, false taps from resting hands) is untested: tune `POKE` constants if the user reports misfires.
  **Set-by-set plan** (the user chose "complete a set at a time, oldest first"; Legend of Blue Eyes is done except the Extra Deck
  cards): `data/allcards.json` (every card, `[id, name, code]`), `data/sets.json` (`SETS` in `tools/update-vanilla.py`) and
  `DL.setProgress(code)` show what's missing. **A card's `ygo` must be its MAIN id from allcards.json, not an alt-art id** (the
  cardset query returns the printing's art id, e.g. Final Flame 73134081 vs main 73134082; `tests/lob.test.mjs` audits ids and
  names). Effect flags the engine understands: `stays` (stays on the field after resolving), `field(def) → ±ATK/DEF` (Field Spells,
  recomputed on every event into `fMod`), `noAttack`, `lockPos(def)`, `endPhase(H,s,card,turnPlayer)`; helpers `H.setPosition`,
  `H.reveal`; `s.choice.kind` may be `hand|deck|gy|board` (`gy` opens the opponent's Graveyard list). Exodia: `checkWin`
  (`winReason: 'exodia'`). Next sets: add to `SETS`, script their cards in batches with tests, add decks in `decklib.js` (`LOB_DECKS`).
  In e2e scripts menu buttons fade in: use `waitBtn`, and don't edit files while a suite runs (the page is served live).

**What is left to do, in priority order, with ground rules for other agents: `TODO.md`.**

## Environment setup (cloud container)

No Android SDK is preinstalled. Install it (about a minute; dl.google.com is reachable):

```
mkdir -p /root/android-sdk/cmdline-tools && cd /root/android-sdk/cmdline-tools
curl -s -o clt.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
unzip -q clt.zip && mv cmdline-tools latest && rm clt.zip
yes | latest/bin/sdkmanager --licenses >/dev/null
latest/bin/sdkmanager "platforms;android-35" "build-tools;35.0.0" "platform-tools"
echo "sdk.dir=/root/android-sdk" > CardCollection/local.properties   # local.properties is git-ignored
```

- Java 21 is installed; projects target JVM 17. Gradle wrapper 8.14.3, AGP 8.7.3, Kotlin 2.0.21.
- **Maven Central sometimes returns HTTP 429** (rate limit). Just retry the Gradle command after ~30 s.
- No KVM → no emulator. Visual checks use Paparazzi (JVM rendering) and headless Chromium/WebGL.
- Node + Playwright + Chromium are preinstalled (`NODE_PATH=$(npm root -g) node script.js`).

## Build and test

```
cd CardCollection
./gradlew testDebugUnitTest verifyPaparazziDebug assembleRelease
./gradlew recordPaparazziDebug          # after intentional UI changes; then look at the PNGs
```

Snapshots live in `app/src/test/snapshots/images/` and are committed. `assembleRelease` runs lint;
lint errors fail the build (e.g. duplicate view ids inside one layout → use `<include>`).

Card Binder opt-in tests:
- `LIVE=1 ./gradlew testDebugUnitTest`: hits TCGplayer, YGOPRODeck, the exchange-rate API, Yugipedia.
- `CARD_EXPORT=/path/to/export.json`: checks the user's real collection export parses and round-trips
  (380 entries, 413 copies, R9,843.50 at the time). The export isn't in the repo; ask the user to
  re-upload it if needed.

---

## Card Binder (CardCollection)

### Layout

- `data/`: Room DB (`Card` entity, migration 1→2 added `imageUrl`, `priceUpdatedAt`), JSON import/export
  (`CollectionJson`, the user's collection-app export format, all values strings), price refresh, image
  resolver, set-code OCR parsing, lookups.
- `net/`: `Http` (HttpURLConnection; headers must be set **before** writing a POST body), `Tcgplayer`
  (+ `TcgSearch`, `Exchange`), `Ygoprodeck`.
- `ui/`: main screen (tabs Collection / Wishlist / Packs / Stats; list/grid), read-only card detail,
  edit form, search-to-add, camera scan, charts.
- `holo/`: holographic card viewer (OpenGL ES 2.0).
- `packs/`: pack opening simulator.

### Data sources (no API keys)

- **YGOPRODeck API** (`db.ygoprodeck.com/api/v7`): card info, set lists, set card lists.
  `cardsetsinfo.php?setcode=X` returns the **artwork id of that printing** (alt arts resolve correctly);
  images at `images.ygoprodeck.com/images/cards/{id}.jpg` (813×1185), `cards_small` (268×391),
  `cards_cropped` (624×624 art). Limit is 20 req/s: `ImageResolver` paces to ~6/s and stores results.
  Cloudflare blocks default Python/urllib user agents; the app sends `CardBinder/2.0 (Android)`.
- **TCGplayer**: official API is closed to new developers, so the app uses the endpoints TCGplayer's own
  site uses (unofficial; may break): market price `mpapi.tcgplayer.com/v2/product/{id}/pricepoints`,
  search (POST) `mp-search-api.tcgplayer.com/v1/search/request` (by name or set code), images
  `tcgplayer-cdn.tcgplayer.com/product/{id}_200w.jpg` / `_in_1000x1000.jpg`.
  **Prices are per edition**: `pricepoints` blends editions (for old cards printed in 1st Edition and
  Unlimited it's the Unlimited price: Archlord Kristya SOVR-EN096 $99.99 vs $370 1st Ed). The app uses
  SKUs instead: `mp-search-api.tcgplayer.com/v2/product/{id}/details` lists skus (variant = edition,
  condition, language), `mpgateway.tcgplayer.com/v1/pricepoints/marketprice/skus/search` (POST
  `{"skuIds":[…]}`, batched) gives each SKU's market price. Edition from the rarity label, Near Mint,
  English (`Tcgplayer.pickSku`); single-edition products use their only edition; no SKU price →
  `pricepoints`. Matches Shiny and TCGplayer's "Near Mint Comparison Prices". Adds/scans re-price the
  saved card right after (`PriceRefresher.repriceSoon`), since search results carry the blended price.
  `infinite-api` (price history) and `latestsales` return 403 to the app: don't try to get around it.
  The user's export values = TCGplayer market price (USD) × USD→ZAR, verified to within a cent.
- **open.er-api.com**: USD exchange rates (cached 1 h).
- **Yugipedia**: official card back `img.yugipedia.com/e/e5/Back-EN.png` (927×1353), downloaded at
  runtime. The MediaWiki API (`yugipedia.com/api.php?...prop=imageinfo`) works; wiki pages return 403.

Images: YGOPRODeck scans everywhere (matched by set code, saved in `Card.imageUrl`; `""` = looked up,
not found), TCGplayer as fallback. **Never commit Konami card art or TCGplayer/YGOPRODeck images**
(tests use made-up cards; real art is only downloaded into `app/build/`).

### Scanning (`ScanActivity`)

- **Bundled** ML Kit text recognition (`com.google.mlkit:text-recognition`), not the Play-services one:
  the user's phone may lack Google Play services / the model download (scanner "detected nothing").
  APK is arm64-v8a only (`abiFilters`), else the OCR native libs make it ~50 MB (now ~20 MB).
- Analysis frames 1920×1080 (`ResolutionSelector`): at the default 640×480 a 1.5 mm set code is ~12 px
  tall, below OCR's ~16 px. Tap the preview to focus. Recognition errors are shown on screen; a live
  hint says whether text/codes are being seen. A code seen twice in the last 6 frames is confirmed.
- `SetCode` tolerates OCR slips: dash variants or a lost dash (only with a real region code), O/Q/D→0,
  I/L→1, Z→2, S→5, B→8 in the number (which must contain a real digit).

### Product decisions (from the user)

- Tapping a card opens a **read-only** detail screen; editing only via the Edit button.
- **Market value is never typed in**: it comes from TCGplayer (refresh all or per card). Cards without
  a TCGplayer link get "Find on TCGplayer" to link them. "Paid" stays editable.
- Add card = search-as-you-type against TCGplayer (ranked so real name matches come first), scan, or
  (fallback) manual entry.
- Wishlist cards don't count towards collection value.

### Holo viewer (`holo/`): the user loves this, especially Ultimate Rare emboss

- Rendered with **OpenGL ES 2.0** (`HoloGLView`), not AGSL RuntimeShader. The earlier RuntimeShader
  version silently fell back to one identical gradient on the user's Android 17 phone, so every
  rarity looked the same. Keep GL, and never add a silent fallback: errors are shown on screen.
- One shared shader core: `res/raw/holo_core.agsl` (AGSL type names; `HoloShaders` adds `#define`s for
  GLSL). `HoloShaders.fragment()` adds rounded corners, tear/fade uniforms (defaults = card).
- Rarity → foil mode in `HoloStyle` (keep in sync with the mode list at the top of the shader).
  Starlight (matched to a close-up of the user's real CORI Uria; took many rounds, don't regress):
  a lattice of round dots (~8 px cells, varied size/brightness); whole ROWS and COLUMNS of dots light
  up together in bundles that sweep with the tilt (the "crossroads"), each row its own colour; dark
  ink blocks the foil (dots × luma) so outlines/darks stay dark; text box gets only faint sparse
  specks; soft overlay rainbow sheen; bloom (halo round lit dots, glow along lit bands, soft flare
  where a lit row crosses a lit column). Not lines, not streaks, not uniform glitter, not screen-blended.
- Card layout constants (fractions of the card): artwork 0.119/0.180–0.881/0.705 (Pendulum
  0.067/0.178–0.933/0.629); name bar x 0.068–0.835, **lettering spans y 0.057–0.099**, plain margins
  0.045–0.055 and 0.099–0.105. Name foil detects letters as strokes on the text's side of their
  surroundings; text polarity (dark or light letters) = which way the lettering rows stray from the
  plain margins above/below them (y 0.052, 0.1015). Sampling only the centre line was a coin flip.
  Two contrast rings (far 0.012/0.008 for thick strokes, near 0.0055/0.0045 for squeezed long names,
  whose letters sit closer than the far ring) gated by brightness relative to bar vs. letter level. Don't sample a "background colour" (hits
  the bevel → whole bar turns metallic) and don't trim the mask inside 0.099 (cuts letter bottoms).
  Descenders (J tail) reach 0.108; the bar's bottom bevel starts at 0.1089 on every frame, so the mask
  ends at 0.1075. Card fills 1.72 of the GL view's height (not 1.84) and the shadow fades out near the
  view's edges (`uViewSize`), else a tilted card's shadow is clipped into a hard line.
- Kotlin pitfall: inside `someView.apply { … }` a bare `findViewById` is the *view's* (searches its
  children → null). Use `this@Activity.findViewById` (a Snackbar on null crashed the vibration switch).
- Crashes are saved by `CrashLog` (installed in `CardsApp`) and shown once on the next launch with a
  "Copy details" button: ask the user to paste it when something closes unexpectedly.
- GLSL ES pitfalls: `pow(x, y)` with negative `x` is undefined (square instead); identifiers ending `_`
  are fine but `half` is reserved; loops need constant bounds.

Preview tools (see `CardCollection/tools/holo-preview/README.md`):
- `HoloTest.writeGlShaders` writes the exact GL shaders to `app/build/holo/`;
  `gl-check.js` compiles them in WebGL (strict GLSL ES, like phone drivers) and renders cards through
  the same pipeline (`VW=700` for bigger tiles). `render.js` renders the core quickly for tuning.
- Download real card images into the scratchpad to test (e.g. the user's cards by TCGplayer id or
  YGOPRODeck id), render several tilts, crop and inspect. Make GIFs with PIL for motion.

### Pack opening (`packs/`)

- Sets from YGOPRODeck (booster-like only: ≥30 cards, decks/promos excluded), cached on disk.
- Pack wrapper is generated (`PackArt`: featured top card art + crimped foil ends), since official
  pack images are low-res, sometimes boxes or Japanese. Rendered with the shared shader (`PackGLView`):
  swipe the top to tear (glowing tear line), the strip peels off sideways, the pack drops away.
  Packs get `uPillow = 1`: 3D foil-bag lighting from a height field (puffy body, crinkles, ridged
  crimps at y<0.085 / >0.93), tilt-driven specular, sides pinched toward the crimps. Preview: gl-pack.js.
- `PackGenerator`: 9 cards = 7 Commons + 1 Rare (or a Super in sets with no Rares) + 1 foil slot (Ultra
  1/6, Secret 1/12, QCSR/Prismatic/Platinum 1/24, Collector's 1/48, Starlight/Ghost 1/288); all-foil sets
  fill every slot from the foil distribution. Approximate community odds, covered by a 20k-pack test.
- Reveal: Commons face up; Rare+ land face down and flip by themselves after `AUTO_FLIP_MS` (user
  found tapping to reveal annoying; a tap still flips early), with a rarity-coloured glow and shake first;
  Ultra+ shown in `HoloGLView`. Revealed cards are swiped away either side (drag follows the
  finger, flick or drag past 28% throws it; on the holo view the same drag also tilts). Faces use 813×1185 scans; back is the official Yugipedia image
  (`CardBack.get()` draws a stand-in only while loading or offline).
- Simulator only: pulls are never added to the collection automatically (♡ adds to wishlist).
- Light effects (`PackFx`, plain Canvas, clock-driven so `HoloTest.packEffects` can freeze frames):
  `fxBack` behind everything (dim while cutting, rainbow rays + sparks from the tear line on rip,
  colour-flooded background for Ultra+), `fxFront` above the card (twinkles on landing, flare on
  Super+). Ultra+ spin 540° back→face (`spin`), rarity label pops in. "Hold" button fast-forwards
  (flips/throws every 110 ms) and stops at an Ultra+ so the big pull is never skipped.
  Inspired by the user's Pokémon TCG Pocket video: same kind of effects, none of its assets.
  Round 3 ("all out"): pack drops in spinning and bounces (`PackGLView.INTRO_MS`); tilt-parallax
  starfield (`fxBack.starfieldTilt`); tear glow + foil flakes at the finger; rip = flash + confetti +
  screen shake; cards rise out of the pack tipping up (rotationX + overshoot); Ultra+ sparkle rain,
  Secret+ shake + falling gold confetti + shooting stars. Particles are time-based (frozen in tests).
- **Vibration switch** next to mute (`Haptics.enabled`, prefs "packs"/"vibrate", default on).
- **Sounds** (`PackSounds`, SoundPool, mute remembered): synthesised WAVs in `res/raw/pack_*.wav` from
  `tools/sounds/make_sounds.py` (noise/filters/sine partials only; never add recorded/borrowed audio).
  Tear tick, rip + shimmer, whoosh (throw), flip, build-up (rate-matched to the shake), reveal chimes.
- **Pull history / binder** (simulator only): separate Room DB `pulls.db` (`PullDatabase`: `openings`,
  `pulls`) so the collection DB is never touched or migrated. Recorded when the pack rips
  (`PullRecorder`, outlives the screen). `PackExpectation` simulates 400 packs of the set for expected
  value and Ultra+/Secret+ counts per pack; `PullSummary.luck()` compares actual vs expected (Secret+ if
  ≥1 expected, else Ultra+, else value; needs ≥3 packs). Packs tab header (`view_pull_header`, first item
  of a ConcatAdapter, full span): stats, luck, best pulls (`ShineImageView`, tap → HoloViewer), set
  binders → `PullBinderActivity` (set list + pulls → `BinderEntry.build`; pulled in colour, missing grey).
  Set tiles show binder progress; the pack summary has a "Set binder" button.
- `ShineImageView`: foil gleam sweeping across pack/best-pull images; phase offset by screen position so
  it ripples and moves with scrolling; sleeps between sweeps; off when system animations are off.
- Paparazzi quirks: progress bars only draw progress set after attach; Coil placeholders are async (set
  the placeholder with `setImageResource` first or snapshots flake).

## Yu-Gi-Oh! AR page (was PackVR): Meta Quest pack opening, web only

- A WebXR page (three.js vendored, no build step) the user opens in the Quest Browser over HTTPS
  (GitHub Pages). `immersive-ar` + `local-floor`, hands or controllers via `select` events (pinch = select).
  The web page never edits the app; the only sharing is `sync_from_app.py`, which COPIES the foil
  shader (`holo_core.agsl` + the wrapper in `HoloShaders.kt`) into `gen/holo_shaders.js` and the
  pack sounds into `sounds/`. Re-run it after changing the app's shaders/sounds; don't edit `gen/`.
- Card images must go through the wsrv.nl relay (images.ygoprodeck.com has no CORS header, so a page can't
  use them as WebGL textures); the API, exchange-rate and Yugipedia hosts allow CORS. Textures for the holo
  shader need `flipY = false` (the app's UVs run top-down).
- Test without a headset: `tools/e2e.mjs` (flat preview) and `e2e-xr.mjs` (emulated Quest 3 via IWER,
  `forceInstall` because headless Chromium has its own empty WebXR). Real-headset feel/performance is
  untested: say so. Pointer taps can be shorter than a frame: edges are latched by `pendingDown/Up`.
- Hands: far pinch = the system `select` ray; **direct touch** = `handPtrs` (thumb-tip/index-tip joints,
  pinch when they're < 2.4 cm apart, released > 4.2 cm; the pinch point follows the wrist's rotation; a
  target is "near" within 6 cm in front/behind and 3.5 cm beyond its edges). While a hand is near
  something its ray is suppressed (`touching`). The user has no working controllers: hands are the main
  input. `e2e-xr.mjs` modes: controller / `HANDS=1` / `DIRECT=1` (emulated fingers close before moving in;
  buttons are touched with open fingers that pinch once on the button, because fingers closing in mid-air
  also fire the pointing ray at whatever it hits). Tracking lost mid-grab = let go at once (a card never
  stays frozen in the air). The stage is placed from the headset's pose (`readHead`: the plain `camera`
  only gets it when rendering, a frame late, which once put the stage at the default height).
- **UI is crisp on purpose** (the user said the first version looked low-res): `js/ui.js` draws every panel,
  button and icon in millimetres into canvases at ~5400 px/m (mipmaps + anisotropy); never go back to
  640 px labels. `tools/ui-sheet.html` shows all of it (look at it after changing a look). Atmosphere in
  `js/fx.js` (additive quads: `renderOrder` −20…−5 behind cards, 30–55 in front; thins out via `fx.setLevel`
  when the headset drops below ~52 fps; `?fx=0|1|2` pins it, tests use `?fx=2`). Graphics setting on the
  start page: Sharp = framebuffer ×1.25 + foveation 0.4, Smooth = ×1.0 + 1.0 (untested on a headset).
- **Navigation** (the user complained they couldn't go back once a pack was open): the menu bar (`dockBtn`,
  tilted toward the eyes) is always there: Shelf/Back, Previous (undo the last throw), Skip (to the summary),
  Sets (year picker → shelf of that year), Recenter, Sound, Exit. Mid-pack Shelf and Exit ask "Sure?" (press
  again within 3.5 s; `?confirm=30` stretches it for the slow emulator). The shelf is a window of 5 over the newest-first set list (Newer/Older page it).
  Summary: "Open another pack" = same set straight away (set data is cached), "Back to shelf", pinch a card
  to inspect it. Screens are rebuilt by `clearScene()`; tweens carry an `epoch` so leaving a screen drops
  its pending callbacks, and `state.token` abandons async loads. Buttons are pinched, not poked (a poke
  near the resting hands would misfire).
- **GitHub Pages caches ~10 min and the page is several modules**: run `python3 tools/stamp.py` after
  changing `js/` or `gen/` (it rewrites the import map in `index.html` with a hash of the code).
- The repo was public only so Pages could serve it; the user set it back to private ("for now"), which on a
  free plan takes the Pages site offline until it's public again.

### Ideas not built yet (pack opening round 2)

Open a whole box, special reveals for Starlight/Ghost/QCSR, god packs, share a pull, "was it worth it"
(sealed pack price vs pulls), achievements.
