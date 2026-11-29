// End-to-end check of the deck screens: pick a deck and an opponent, edit and save your own, import a list, then start a
// duel and check it really plays those decks.
//   node tools/e2e-decks.mjs [outDir]
import fs from "node:fs";
import path from "node:path";
import { launch } from "./harness.mjs";

const out = process.argv[2] || path.join(process.env.TMPDIR || "/tmp", "deck-e2e");
fs.mkdirSync(out, { recursive: true });
const h = await launch(out, { width: 1100, height: 900 });
let failures = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) failures++; };
const D = (fn, a) => h.page.evaluate(fn, a);

await h.page.goto(h.url + "?mode=duel&seed=3&first=0&duelspeed=8");
await h.wait(() => document.querySelectorAll(".dk").length > 5, null, "the deck carousel", 60000);
const n = await D(() => document.querySelectorAll(".dk:not(.add)").length);
ok(n >= 13, `the carousel shows ${n} ready-made decks (and a New deck card)`);
ok(await D(() => document.querySelector(".dk.sel b").textContent === "Dragons & Warriors"), "the first deck is selected to start with");

// pick a deck and an opponent
await h.page.click('.dk[data-id="theme:warriors"]');
ok(await D(() => document.querySelector(".dk.sel").dataset.id === "theme:warriors" && localStorage.getItem("yugioh.mine") === "theme:warriors"), "tapping a deck selects it and remembers it");
await h.page.selectOption("#oppPills select", { index: 4 });        // Surprise me, D&W, S&F, Dragon Lords, Warrior Legion...
const oppName = await D(() => document.querySelector("#oppPills select").selectedOptions[0].textContent);
ok(oppName !== "Surprise me", `the opponent can be chosen (${oppName})`);

// the builder
await h.page.click("#deckEdit");
await h.wait(() => document.getElementById("builder").classList.contains("open") && document.querySelectorAll("#poolGrid .tile").length > 20, null, "the builder", 30000);
ok(await D(() => document.getElementById("bCount").textContent.startsWith("40") && document.getElementById("bCount").classList.contains("ok")), "a ready-made deck opens as a legal 40-card deck");
ok(await D(() => document.getElementById("bName").value === "Warrior Legion (mine)"), "editing a ready-made deck makes your own copy");
const firstDeckTile = await D(() => document.querySelector("#deckGrid .tile").dataset.k);
await h.page.click("#deckGrid .tile");
ok(await D(() => document.getElementById("bCount").classList.contains("bad") && document.getElementById("bSave").disabled), "removing a card makes it illegal (39) and Save is off");
// add one back from the pool by searching for a card by name
await h.page.fill("#bSearch", "Dark Magician");
await h.wait(() => document.querySelectorAll("#poolGrid .tile").length < 12 && document.querySelectorAll("#poolGrid .tile").length > 0, null, "the search to filter", 20000);
const hits = await D(() => [...document.querySelectorAll("#poolGrid .tile")].map((t) => t.title));
ok(hits.every((t) => t.toLowerCase().includes("dark magician")) && hits.includes("Dark Magician"), `searching narrows the pool (${hits.length} cards, e.g. ${hits[0]})`);
const dm = await D(() => [...document.querySelectorAll("#poolGrid .tile")].find((t) => t.title === "Dark Magician").dataset.k);
for (let i = 0; i < 4; i++) await h.page.click(`#poolGrid .tile[data-k="${dm}"]`);
const copies = await D((k) => (document.querySelector(`#deckGrid .tile[data-k="${k}"] .badge`) || {}).textContent, dm);
ok(copies === "×3", `a card stops at 3 copies (${copies})`);
ok(await D(() => document.getElementById("bCount").textContent.startsWith("42")), "the count follows (42 cards)");
// "Everything": every card that exists is listed, the ones the duel can't play yet are greyed out; a set shows how complete it is
await h.page.fill("#bSearch", "");
await h.page.click("#bScope .pill:nth-child(2)");
await h.wait(() => /Everything \(1\d,\d{3}\)/.test(document.querySelector("#bScope .pill:nth-child(2)").textContent), null, "every card to load", 60000);
await h.page.fill("#bSearch", "Gaia the Dragon Champion");
await h.wait(() => !!document.querySelector("#poolGrid .tile.locked"), null, "a greyed-out card", 20000);
const gaia = await D(() => { const t = document.querySelector("#poolGrid .tile.locked"); return { title: t.title, soon: !!t.querySelector(".soon") }; });
ok(/Gaia the Dragon Champion/.test(gaia.title) && gaia.soon && /Extra Deck/.test(gaia.title), `an unplayable card is shown greyed out with the reason (${gaia.title})`);
await h.page.click("#poolGrid .tile.locked");
ok(await D(() => /Extra Deck/.test(document.querySelector(".toast").textContent) && document.getElementById("pvLine").textContent === "Not playable yet"), "tapping it says why instead of adding it");
await h.page.fill("#bSearch", "Blue-Eyes White Dragon");
await h.wait(() => [...document.querySelectorAll("#poolGrid .tile")].some((t) => t.title === "Blue-Eyes White Dragon"), null, "Blue-Eyes in the list", 20000);
ok(await D(() => !document.querySelector('#poolGrid .tile[title="Blue-Eyes White Dragon"]').classList.contains("locked")), "a playable card is not greyed out");
await h.page.fill("#bSearch", "");
const pickSet = (re) => D((src) => { const sel = document.querySelector("#bScope .selBox select"), o = [...sel.options].find((x) => new RegExp(src).test(x.textContent)); sel.value = o.value; sel.dispatchEvent(new Event("change")); }, re);
await h.wait(() => [...document.querySelectorAll("#bScope .selBox select option")].some((o) => /Legend of Blue Eyes/.test(o.textContent)), null, "the set list", 20000);
await pickSet("Legend of Blue Eyes");
await h.wait(() => /of 126 cards playable/.test(document.getElementById("bSetInfo").textContent), null, "the set progress", 30000);
const lob = await D(() => document.getElementById("bSetInfo").textContent);
ok(/1(1[2-9]|2\d) of 126/.test(lob) || /126 of 126/.test(lob), "the Legend of Blue Eyes set shows how much of it is playable: " + lob.slice(0, 90));
await h.shot("1b-set-progress");
await pickSet("^All sets");
await h.page.click("#bScope .pill:nth-child(1)"); await h.sleep(300);
await h.page.fill("#bName", "My Warrior Magic");
await h.page.click("#bDup");
await h.wait(() => document.querySelector(".dk.sel b")?.textContent === "My Warrior Magic", null, "the saved deck to appear", 20000);
ok(await D(() => !!document.querySelector(".dk.sel .own") && JSON.parse(localStorage.getItem("yugioh.decks.v1")).length === 1), "Save as new adds it to your decks, selected, and stores it");
await h.shot("1-saved");
await h.page.click("#bClose");

// import
await h.page.click("#deckImport");
await h.page.fill("#ioText", "3 Dark Magician\nBlue-Eyes White Dragon x2\n2 Pot of Greed\nMade-Up Dragon\n#main\n46986414");
await h.page.click("#ioGo");
await h.wait(() => document.getElementById("builder").classList.contains("open"), null, "the imported deck", 20000);
ok(await D(() => document.getElementById("bName").value === "Imported deck" && document.getElementById("bCount").textContent.startsWith("8")), "importing a list opens it in the builder (unknown cards are skipped)");
ok(await D(() => /Made-Up Dragon/.test(document.querySelector(".toast").textContent)), "and says which cards could not be imported");
await h.page.keyboard.press("Escape"); await h.sleep(200);
if (await D(() => document.getElementById("builder").classList.contains("open"))) { h.page.once("dialog", (d) => d.accept()); await h.page.keyboard.press("Escape"); await h.sleep(300); }

// the duel really uses the chosen decks
const mineCards = await D(() => JSON.parse(localStorage.getItem("yugioh.decks.v1"))[0].cards);
await h.hook(() => document.getElementById("flat").click());
await h.wait(() => __packvr.state.phase === "duel" && __packvr.duel.state, null, "the duel to start", 60000);
const dealt = await D(() => { const s = __packvr.duel.debug.s; const ids = (p) => [...s.players[p].deck, ...s.players[p].hand].map((u) => s.cards[u].id); return [ids(0), ids(1)]; });
const sortedEq = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
ok(sortedEq(dealt[0], mineCards), `the duel deals from your saved deck (${dealt[0].length} cards)`);
const oppCards = await D((name) => { const d = [...document.querySelectorAll(".x")]; return null; }, null);
ok(dealt[1].length >= 40 && !sortedEq(dealt[1], dealt[0]), `the opponent plays a different deck (${dealt[1].length} cards)`);
await h.shot("2-duel-started");

const errors = [...new Set(h.errors)].filter((e) => !/GL Driver|Failed to load resource/.test(e));
ok(errors.length === 0, "no console errors" + (errors.length ? ": " + errors.slice(0, 4).join(" | ") : ""));
await h.close();
console.log(failures ? failures + " check(s) FAILED" : "all good");
process.exit(failures ? 1 : 0);
