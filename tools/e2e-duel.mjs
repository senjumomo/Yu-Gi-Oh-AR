// End-to-end check of the duel in the flat preview: plays by CLICKING the cards and buttons on screen (the same way
// a player would with the mouse), taking its moves from the AI's suggestions, so every kind of action goes through
// the real menus: summon/set (with tributes), spells and traps (with targets), responses, attacks, position changes,
// discards, ending turns. Then lets the AI play both sides to the end and checks the scene never drifted from the engine.
//   node tools/e2e-duel.mjs [outDir]          env: TURNS (your turns to click through, default 6), SPEED (default 8)
import fs from "node:fs";
import path from "node:path";
import { launch } from "./harness.mjs";

const out = process.argv[2] || path.join(process.env.TMPDIR || "/tmp", "duel-e2e");
fs.mkdirSync(out, { recursive: true });
const TURNS = Number(process.env.TURNS) || 6;
const h = await launch(out, { width: 1280, height: 800 });
let failures = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) failures++; };

async function startDuel(extra = {}) {
  const q = new URLSearchParams({ mode: "duel", duelspeed: process.env.SPEED || "8", ...extra });
  await h.page.goto(h.url + "?" + q);
  await h.wait(() => window.__packvr, null, "page loaded");
  await h.hook(() => document.getElementById("flat").click());
  await h.wait(() => __packvr.state.phase === "duel" && __packvr.duel.state, null, "duel started");
}

// ---- helpers that run in the page: where things are on screen ----
const where = {
  card: (uid) => h.hook((u) => { const d = __packvr.duel.debug, dc = d.dcs.get(u); return dc && dc.group.visible ? d.screenOf(dc.front, __packvr.camera) : null; }, uid),
  button: (text) => h.hook((t) => { const d = __packvr.duel.debug; const b = [...d.btns].find((x) => x.interactive() && x.st.text === t); return b ? d.screenOf(b.face, __packvr.camera) : null; }, text),
  pile: (owner, kind) => h.hook(([o, k]) => { const d = __packvr.duel.debug, p = d.piles[o + k]; return d.screenOf(p.hit, __packvr.camera); }, [owner, kind]),
  viewerCard: (uid) => h.hook((u) => { const d = __packvr.duel.debug; const c = d.viewerCards.find((x) => x.owner.uid === u); return c ? d.screenOf(c.mesh, __packvr.camera) : null; }, uid),
};
const uiState = () => h.hook(() => { const d = __packvr.duel.debug; return { awaiting: d.pending().awaiting, mode: d.ui.mode && { kind: d.ui.mode.kind, options: d.ui.mode.options, chosen: d.ui.mode.chosen }, sel: d.ui.sel, over: !!__packvr.duel.over, winner: d.s.winner, turn: d.s.turn }; });
async function click(pt, label) {
  if (!pt) throw new Error("nothing to click for " + label);
  await h.page.mouse.move(pt.x, pt.y);
  await h.sleep(70);
  await h.page.mouse.down(); await h.sleep(40); await h.page.mouse.up();
  await h.sleep(120);
}

// Performs [a] through the menus. Returns false if the UI couldn't do it.
const actionCount = () => h.hook(() => __packvr.duel.stats.actions);
async function perform(a) {
  const n0 = await actionCount();
  const clickCard = async (uid) => click(await where.card(uid), "card " + uid);
  const clickBtn = async (t) => click(await where.button(t), "button " + t);
  switch (a.type) {
    case "summon": case "set": {
      await clickCard(a.uid); await clickBtn(a.type === "summon" ? "Summon" : "Set");
      for (const t of a.tributes || []) { const m = (await uiState()).mode; if (m && m.kind === "tribute") await clickCard(t); }
      break;
    }
    case "setST": await clickCard(a.uid); await clickBtn("Set"); break;
    case "activate": {
      await clickCard(a.uid); await clickBtn("Activate");
      const m = (await uiState()).mode;
      if (m && m.kind === "target") {
        const inGy = await h.hook((t) => ["gy"].includes(__packvr.duel.debug.dcs.get(t).v.loc), a.target);
        if (inGy) { const owner = await h.hook((t) => __packvr.duel.debug.dcs.get(t).owner, a.target); await click(await where.pile(owner, "gy"), "gy"); await click(await where.viewerCard(a.target), "gy card"); }
        else await clickCard(a.target);
      }
      break;
    }
    case "flipSummon": await clickCard(a.uid); await clickBtn("Flip Summon"); break;
    case "changePos": { await clickCard(a.uid); await clickBtn((await h.hook((u) => __packvr.duel.debug.dcs.get(u).v.pos, a.uid)) === "atk" ? "Defense Position" : "Attack Position"); break; }
    case "attack": {
      await clickCard(a.uid);
      if ((await uiState()).mode?.kind !== "attack") await clickBtn("Attack");
      if (a.target == null) await clickBtn("Direct attack"); else await clickCard(a.target);
      break;
    }
    case "pass": await clickBtn("Pass"); break;
    case "toBattle": await clickBtn("Battle Phase"); break;
    case "toMain2": await clickBtn("Main Phase 2"); break;
    case "endTurn": await clickBtn("End Turn"); break;
    case "discard": await clickCard(a.uid); break;
    default: return false;
  }
  // it worked if the engine took the action (you are often asked again at once, so count actions, not "awaiting")
  for (let i = 0; i < 40; i++) { if ((await actionCount()) > n0) return true; await h.sleep(100); }
  return false;
}

// ================= 1. you play by clicking ===================================================================
await startDuel({ seed: "11", first: "0" });
await h.shot("1-start");
const counts = {};
let uiFails = 0, yourTurns = 0, lastTurn = 0, shots = 0;
for (let n = 0; n < 400 && yourTurns < TURNS; n++) {
  const st = await uiState();
  if (st.over) break;
  if (!st.awaiting) { await h.sleep(150); continue; }
  if (st.turn !== lastTurn) { lastTurn = st.turn; yourTurns++; }
  const a = await h.hook(() => __packvr.duel.debug.suggest());
  counts[a.type] = (counts[a.type] || 0) + 1;
  let done = false;
  try { done = await perform(a); } catch (e) { console.log("  click failed:", e.message); }
  if (!done) {
    uiFails++;
    console.log("  UI could not do", JSON.stringify(a), "| state", JSON.stringify(await uiState()));
    await h.shot("ui-fail-" + uiFails);
    await h.hook((x) => { const d = __packvr.duel.debug; d.ui.mode = null; d.ui.sel = null; d.submit(x); }, a);   // keep going
  }
  if (["summon", "activate", "attack"].includes(a.type) && shots < 6) { shots++; await h.sleep(500); await h.shot(`2-${a.type}-${shots}`); }
}
console.log("your moves by type:", JSON.stringify(counts));
ok(uiFails === 0, `every move could be made through the on-screen menus (${uiFails} failed)`);
ok(Object.keys(counts).length >= 4, "several kinds of move were exercised: " + Object.keys(counts).join(", "));
const drift1 = await h.hook(() => __packvr.duel.drift);
ok(drift1 === 0, "the scene never drifted from the engine's state (" + drift1 + ")");

// ================= 2. the AI plays both sides to the end ======================================================
await startDuel({ seed: "3", first: "1", autoduel: "1", duelspeed: "40" });
await h.wait(() => __packvr.duel.over, null, "the duel to finish", 240000);
const end = await h.hook(() => ({ drift: __packvr.duel.drift, winner: __packvr.duel.debug.s.winner, turn: __packvr.duel.debug.s.turn, lp: __packvr.duel.debug.s.players.map((p) => p.lp), err: String(__packvr.duel.error || ""), events: __packvr.duel.stats.events }));
await h.sleep(800); await h.shot("3-end");
console.log("AI vs AI:", JSON.stringify(end));
ok(end.winner != null && end.drift === 0 && !end.err, "a whole duel plays out in the scene with no drift and no error");

const errors = [...new Set(h.errors)].filter((e) => !/GL Driver|Failed to load resource/.test(e));
ok(errors.length === 0, "no console errors" + (errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""));
await h.close();
console.log(failures ? failures + " check(s) FAILED" : "all good");
process.exit(failures ? 1 : 0);
