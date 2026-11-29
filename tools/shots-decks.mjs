// Screenshots of the deck screens: the carousel, the opponent pills, and the builder.
//   node tools/shots-decks.mjs [outDir]
import fs from "node:fs";
import path from "node:path";
import { launch } from "./harness.mjs";

const out = process.argv[2] || path.join(process.env.TMPDIR || "/tmp", "deck-shots");
fs.mkdirSync(out, { recursive: true });
const h = await launch(out, { width: 1100, height: 900 });
await h.page.goto(h.url + "?mode=duel");
await h.wait(() => document.querySelectorAll(".dk").length > 5, null, "deck carousel", 60000);
await h.sleep(1500);                                   // the art loads
await h.shot("1-carousel");
await h.page.hover(".dk:nth-child(3)"); await h.sleep(300);
await h.shot("2-hover");
await h.page.click("#deckEdit");
await h.wait(() => document.querySelectorAll("#poolGrid .tile").length > 20, null, "builder pool", 30000);
await h.sleep(1800);
await h.shot("3-builder");
console.log("errors:", [...new Set(h.errors)].slice(0, 6));
await h.close();
