# Yu-Gi-Oh! AR (formerly PackVR)

WebXR page for the Meta Quest Browser: pack opening in mixed reality (three.js vendored in `vendor/`, no
build step), served by GitHub Pages at https://senjumomo.github.io/Yu-Gi-Oh-AR/. Read `README.md` first.
Split out of `senjumomo/General-Android-Apps` (branch `ccr-e423f599-x1rxa7`, folder `PackVR/`) with history.

## Working with the user
- They judge visually and in the headset. Render/test what you can (`tools/e2e.mjs` flat preview,
  `tools/e2e-xr.mjs` emulated Quest 3) and say plainly what couldn't be tested on a real headset (hand
  tracking feel, comfort, performance). They have no working controllers: hands are the main input.
- Plain-language summaries. Never commit Konami card art; images load at runtime via wsrv.nl.
- After changing anything in `js/` or `gen/`, run `python3 tools/stamp.py` before committing.
- `gen/holo_shaders.js` and `sounds/` are COPIED from the Android app (`sync_from_app.py`, which needs a
  checkout of General-Android-Apps). Never edit `gen/` by hand.
- Tests: `node tools/e2e.mjs`, `node tools/e2e-xr.mjs` (Playwright + Chromium are preinstalled;
  run with `NODE_PATH=$(npm root -g)`). Details in README.
- Planned: a duel mode (rules engine in plain JS with unit tests, AI opponent, AR playmat).
