// Looks at the duel's menus and the opponent-reaction showcase at normal speed. Saves screenshots.
//   node tools/shots-duel-ux.mjs [outDir]
import fs from "node:fs";
import path from "node:path";
import { launch } from "./harness.mjs";

const out = process.argv[2] || path.join(process.env.TMPDIR || "/tmp", "duel-ux");
fs.mkdirSync(out, { recursive: true });
const h = await launch(out, { width: 1280, height: 800 });
await h.page.goto(h.url + "?mode=duel&seed=41&first=1&duelspeed=" + (process.env.SPEED || "1"));
await h.wait(() => window.__packvr, null, "page loaded");
await h.hook(() => document.getElementById("flat").click());
await h.wait(() => __packvr.state.phase === "duel" && __packvr.duel.debug.pending().awaiting, null, "first turn", 120000);
const D = (fn, a) => h.page.evaluate(fn, a);
const place = (p, id, loc, o) => D(([p, id, loc, o]) => __packvr.duel.debug.place(p, id, loc, o || {}), [p, id, loc, o]);
const at = (uid) => D((u) => { const d = __packvr.duel.debug, dc = d.dcs.get(u); return d.screenOf(dc.front, __packvr.camera); }, uid);
const btn = (t) => D((x) => { const d = __packvr.duel.debug; const b = d.btns.find((q) => q.interactive() && q.st.text === x); return b ? d.screenOf(b.face, __packvr.camera) : null; }, t);
const click = async (pt) => { await h.page.mouse.move(pt.x, pt.y); await h.sleep(160); await h.page.mouse.down(); await h.sleep(60); await h.page.mouse.up(); await h.sleep(250); };
await D(() => { const d = __packvr.duel.debug; d.clearHand(0); d.clearHand(1); });
const ox = await place(0, "battle_ox", "hand");
await place(0, "pot_of_greed", "hand"); await place(0, "legendary_sword", "hand");
const dragon = await place(0, "curse_of_dragon", "mz", { faceUp: true, summonTurn: 0 });
await place(1, "mirror_force", "sz", { faceUp: false, setTurn: 0 });
await place(1, "la_jinn", "mz", { faceUp: true });
await h.sleep(700);
await click(await at(ox)); await h.sleep(500);
await h.shot("1-menu-on-hand-card");
await click(await btn("Close")); await h.sleep(500);
const foe0 = await D(() => { const s = __packvr.duel.debug.s; return s.players[1].mz.find((u) => u != null) ?? s.players[1].hand[0]; });
await click(await at(foe0)); await h.sleep(600);
await h.shot("1b-popup-opponent-card");
await click(await btn("Close")); await h.sleep(400);
await click(await btn("Battle Phase")); await h.sleep(500);
await click(await at(dragon)); await h.sleep(600);
await h.shot("2-attack-menu");
const foe = await D(() => __packvr.duel.debug.s.players[1].mz.find((u) => u != null));
await click(foe ? await at(foe) : await btn("Direct attack"));
await h.sleep(2500);                                   // the opponent's Mirror Force
await h.shot("3-opponent-trap");
await h.sleep(3500);
await h.shot("4-after-trap");
console.log("errors:", [...new Set(h.errors)].slice(0, 6));
await h.close();
