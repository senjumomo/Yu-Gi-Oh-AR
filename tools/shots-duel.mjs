// A quick look at the duel in the flat preview: starts a duel and saves screenshots as it deals and plays.
//   node tools/shots-duel.mjs [outDir]       (set AUTO=1 to let the AI play both sides)
import fs from "node:fs";
import path from "node:path";
import { launch } from "./harness.mjs";

const out = process.argv[2] || path.join(process.env.TMPDIR || "/tmp", "duel-shots");
fs.mkdirSync(out, { recursive: true });
const h = await launch(out, { width: 1280, height: 800 });
const q = new URLSearchParams({ mode: "duel", duelspeed: process.env.SPEED || "4", seed: "5", first: "0", ...(process.env.AUTO ? { autoduel: "1" } : {}) });
await h.page.goto(h.url + "?" + q);
await h.wait(() => window.__packvr, null, "page loaded");
await h.hook(() => document.getElementById("flat").click());
await h.wait(() => __packvr.state.phase === "duel" && __packvr.duel.state, null, "duel started");
for (const [i, ms] of [[1, 1500], [2, 3500], [3, 4000]]) { await h.sleep(ms); await h.shot("duel-" + i); }
console.log("errors:", [...new Set(h.errors)].slice(0, 8));
await h.close();
