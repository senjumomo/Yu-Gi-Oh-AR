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
const TURNS = process.env.TURNS != null ? Number(process.env.TURNS) : 6;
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
async function waitBtn(text, ms = 6000) {                // buttons fade in over a fraction of a second: wait until one can be pressed
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await where.button(text)) return true; await h.sleep(100); }
  return false;
}
const uiState = () => h.hook(() => { const d = __packvr.duel.debug; return { awaiting: d.pending().awaiting, mode: d.ui.mode && { kind: d.ui.mode.kind, options: d.ui.mode.options, chosen: d.ui.mode.chosen }, sel: d.ui.sel, over: !!__packvr.duel.over, winner: d.s.winner, turn: d.s.turn }; });
async function click(pt, label) {
  if (!pt) throw new Error("nothing to click for " + label);
  await h.page.mouse.move(pt.x, pt.y);
  await h.sleep(160);                                   // (let a frame see the hover first: the test renderer is slow)
  await h.page.mouse.down(); await h.sleep(60); await h.page.mouse.up();
  await h.sleep(120);
}

// Performs [a] through the menus. Returns false if the UI couldn't do it.
const actionCount = () => h.hook(() => __packvr.duel.stats.actions);
async function perform(a) {
  const n0 = await actionCount();
  const clickCard = async (uid) => click(await where.card(uid), "card " + uid);
  const clickBtn = async (t) => { await waitBtn(t); await click(await where.button(t), "button " + t); };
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
    case "choose": {                                     // a card picked out of an effect's list: the Deck viewer (it pages), or a card on the board
      for (let page = 0; page < 8; page++) {
        const vc = await where.viewerCard(a.uid);
        if (vc) { await click(vc, "offered card " + a.uid); break; }
        const more = await h.hook(() => { const d = __packvr.duel.debug; const b = d.btns.find((q) => q.interactive() && /^More cards/.test(q.st.text || "")); return b ? d.screenOf(b.face, __packvr.camera) : null; });
        if (more && (await h.hook(() => !!__packvr.duel.debug.ui.viewer))) { await click(more, "More cards"); await h.sleep(300); continue; }
        await clickCard(a.uid); break;
      }
      break;
    }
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

// ================= 1b. board scenarios: the menus the random game rarely reaches ===============================
const dbgx = (fn, arg) => h.page.evaluate(fn, arg);
const waitAsk = (label) => h.wait(() => __packvr.duel.debug.pending().awaiting, null, label, 60000);
const clickCard = async (uid) => click(await where.card(uid), "card " + uid);
const clickBtn = async (t) => { await waitBtn(t); await click(await where.button(t), "button " + t); };
const place = (p, id, loc, o) => h.hook(([p, id, loc, o]) => __packvr.duel.debug.place(p, id, loc, o), [p, id, loc, o || {}]);
const locOf = (uid) => h.hook((u) => __packvr.duel.debug.s.cards[u].loc, uid);
async function scenario(seed, first = "0", extra = {}) {
  await startDuel({ seed, first, ...extra });
  await waitAsk("your first turn");
  await h.sleep(300);
  await h.hook(() => { const d = __packvr.duel.debug; d.clearHand(0); d.clearHand(1); });
}

// A. Tribute Summon: pick the monster to sacrifice by tapping it
await scenario("21");
const skull = await place(0, "summoned_skull", "hand");
const fang = await place(0, "silver_fang", "mz", { faceUp: true, summonTurn: 0 });
const other = await place(0, "mammoth_graveyard", "mz", { faceUp: true, summonTurn: 0 });
await h.sleep(500);
await clickCard(skull); await clickBtn("Summon");
ok((await uiState()).mode?.kind === "tribute", "A. a level 6 monster asks which monster to Tribute");
await h.shot("4a-tribute");
await clickCard(fang);
await h.sleep(900);
ok((await locOf(skull)) === "mz" && (await locOf(fang)) === "gy" && (await locOf(other)) === "mz", "A. tapping the monster sacrifices it and summons Summoned Skull");

// B. Monster Reborn: choose a target out of the opponent's Graveyard viewer
await scenario("22");
const bewd = await place(1, "blue_eyes_white_dragon", "gy");
await place(0, "silver_fang", "gy");                       // (a second choice: with only one target the game picks it for you)
const mr = await place(0, "monster_reborn", "hand");
await h.sleep(500);
await clickCard(mr); await clickBtn("Activate");
ok((await uiState()).mode?.kind === "target", "B. Monster Reborn asks for a target");
await h.sleep(600);                                        // (the Graveyard list opens by itself when the targets are in a Graveyard)
await h.shot("4b-graveyard");
ok(!!(await where.viewerCard(bewd)), "B. tapping the Graveyard shows its cards");
await click(await where.viewerCard(bewd), "viewer card");
await h.sleep(1500);
ok((await locOf(bewd)) === "mz", "B. picking the dragon in the viewer revives it on your side");

// C. Responding to the opponent: a Trap Hole you Set answers its summon; a second time you pass
for (const [label, pass] of [["activate", false], ["pass", true]]) {
  await scenario(pass ? "24" : "23");
  const th = await place(0, "trap_hole", "sz", { faceUp: false, setTurn: 0 });
  const ox = await place(1, "battle_ox", "hand");
  await h.sleep(500);
  await clickBtn("End Turn");
  await h.wait(() => { const d = __packvr.duel.debug; return d.pending().awaiting && d.s.prio; }, null, "the prompt to respond to the summon", 90000);
  await h.sleep(500);
  await h.shot("4c-respond-" + label);
  const prompt = await h.hook(() => __packvr.duel.debug.s.prio.trigger);
  ok(prompt && prompt.kind === "summoned", `C. you are asked to respond when the opponent summons (${label})`);
  if (!pass) {
    await clickCard(th); await clickBtn("Activate");
    await h.sleep(1800);
    ok((await locOf(ox)) === "gy", "C. Trap Hole destroys the summoned monster");
  } else {
    await clickBtn("Pass");
    await h.sleep(1200);
    ok((await locOf(ox)) === "mz", "C. passing lets the summon stand");
  }
}

// D. Hand limit: discard down to eight by tapping cards
await scenario("25");
const extra = [];
for (let i = 0; i < 10; i++) extra.push(await place(0, "silver_fang", "hand"));
await h.sleep(400);
await clickBtn("End Turn");
await h.wait(() => __packvr.duel.debug.s.discarding, null, "the discard prompt", 30000);
await h.sleep(300);
await h.shot("4d-discard");
await clickCard(extra[0]); await h.sleep(500); await clickCard(extra[1]); await h.sleep(800);
ok((await h.hook(() => __packvr.duel.debug.s.players[0].hand.length)) === 8, "D. over the hand limit you tap cards to discard down to 8");

// E. Flip Summon and changing position
await scenario("26");
const setm = await place(0, "battle_ox", "mz", { faceUp: false, pos: "def", setTurn: 0, summonTurn: 0 });
const upm = await place(0, "axe_raider", "mz", { faceUp: true, summonTurn: 0 });
await h.sleep(500);
await clickCard(setm); await clickBtn("Flip Summon"); await h.sleep(900);
ok((await h.hook((u) => { const c = __packvr.duel.debug.s.cards[u]; return c.faceUp && c.pos === "atk"; }, setm)), "E. a Set monster can be Flip Summoned");
await clickCard(upm); await clickBtn("Defense Position"); await h.sleep(900);
ok((await h.hook((u) => __packvr.duel.debug.s.cards[u].pos, upm)) === "def", "E. a monster can be switched to Defense Position");
await h.shot("4e-positions");

// F. Sangan: its search opens your Deck (a long list, so it pages) and you pick the card to add
await scenario("31");
const sangan = await place(0, "sangan", "mz", { faceUp: true, summonTurn: 0 });
const bigDragon = await place(0, "blue_eyes_white_dragon", "deck");
for (let i = 0; i < 14; i++) await place(0, "silver_fang", "deck");              // (a long list, so the viewer needs a second page)
const dh = await place(0, "dark_hole", "hand");
await h.sleep(500);
await clickCard(dh); await clickBtn("Activate");
await h.wait(() => __packvr.duel.debug.s.choice && __packvr.duel.debug.pending().awaiting, null, "Sangan's search", 30000);
await h.sleep(500);
await h.shot("5f-search");
ok((await h.hook(() => __packvr.duel.debug.s.choice.kind)) === "deck" && !!(await where.button("More cards › (1/2)")), "F. Sangan opens your Deck for you to pick from, with a page button");
ok(!(await where.viewerCard(bigDragon)), "F. Blue-Eyes (3000 ATK) is not on offer");
const handBefore = await h.hook(() => __packvr.duel.debug.s.players[0].hand.length);
const first = await h.hook(() => __packvr.duel.debug.viewerCards[0].owner.uid);
await click(await where.viewerCard(first), "first offered card");
await h.sleep(1500);
ok((await locOf(first)) === "hand" && (await h.hook(() => __packvr.duel.debug.s.players[0].hand.length)) === handBefore + 1, "F. tapping a card in the list adds it to your hand");

// G. Graceful Charity: draw 3, then tap two cards of your hand to discard
await scenario("32");
const gc = await place(0, "graceful_charity", "hand");
await h.sleep(500);
await clickCard(gc); await clickBtn("Activate");
await h.wait(() => __packvr.duel.debug.s.choice && __packvr.duel.debug.pending().awaiting, null, "the discard choice", 30000);
await h.sleep(500);
await h.shot("5g-charity");
const pick2 = await h.hook(() => __packvr.duel.debug.s.choice.options.slice(0, 2));
await clickCard(pick2[0]); await h.sleep(900);
ok((await h.hook(() => __packvr.duel.debug.s.choice?.picked.length)) === 1, "G. one discard down, one to go");
await clickCard(pick2[1]); await h.sleep(1200);
ok((await h.hook(() => __packvr.duel.debug.s.players[0].hand.length)) === 1 && !(await h.hook(() => __packvr.duel.debug.s.choice)), "G. after two discards you hold the 1 card left");

// H. Man-Eater Bug: Flip Summon it, then tap the monster to destroy
await scenario("33");
const bug = await place(0, "man_eater_bug", "mz", { faceUp: false, pos: "def", setTurn: 0, summonTurn: 0 });
const foe = await place(1, "battle_ox", "mz", { faceUp: true });
await h.sleep(500);
await clickCard(bug); await clickBtn("Flip Summon");
await h.wait(() => __packvr.duel.debug.s.choice && __packvr.duel.debug.pending().awaiting, null, "the flip target choice", 30000);
await h.sleep(400);
await h.shot("5h-flip-target");
await clickCard(foe); await h.sleep(1500);
ok((await locOf(foe)) === "gy" && (await locOf(bug)) === "mz", "H. a Flip effect asks for a target and destroys it");

// I. Equip Spell: pick the Warrior to equip; its plate shows the bonus
await scenario("34");
const axe2 = await place(0, "axe_raider", "mz", { faceUp: true, summonTurn: 0 });
await place(0, "celtic_guardian", "mz", { faceUp: true, summonTurn: 0 });
const sword = await place(0, "legendary_sword", "hand");
await h.sleep(500);
await clickCard(sword); await clickBtn("Activate");
ok((await uiState()).mode?.kind === "target", "I. an Equip Spell asks which monster to equip");
await clickCard(axe2); await h.sleep(1500);
ok((await h.hook((u) => __packvr.duel.debug.s.cards[u].atkMod, axe2)) === 300, "I. the chosen monster gains +300");
await h.shot("5i-equip");
ok(await h.hook((u) => { const dc = __packvr.duel.debug.dcs.get(u); return !!dc.stat && dc.stat.visible && dc.statKey.startsWith("2000/1450"); }, axe2), "I. its ATK/DEF plate shows the new 2000/1450");

// J. Change of Heart: take a monster, then end the turn and it goes home
await scenario("35");
const dragon = await place(1, "blue_eyes_white_dragon", "mz", { faceUp: true });
await place(1, "silver_fang", "mz", { faceUp: true });
const coh = await place(0, "change_of_heart", "hand");
await h.sleep(500);
await clickCard(coh); await clickBtn("Activate");
ok((await uiState()).mode?.kind === "target", "J. Change of Heart asks which monster to take");
await clickCard(dragon); await h.sleep(1500);
ok((await h.hook((u) => __packvr.duel.debug.s.cards[u].ctrl, dragon)) === 0, "J. you control the dragon");
await h.shot("5j-control");
await clickBtn("End Turn"); await h.sleep(1500);
ok((await h.hook((u) => __packvr.duel.debug.s.cards[u].ctrl, dragon)) === 1, "J. it goes back to its owner at the End Phase");

// L. Tapping a card brings it up big, with its text and what you can do with it
await scenario("37");
const oxL = await place(0, "battle_ox", "hand");
await place(1, "la_jinn", "mz", { faceUp: true });
await h.sleep(500);
await clickCard(oxL); await h.sleep(600);
ok(await h.hook((u) => { const d = __packvr.duel.debug; return d.ui.popup === u && d.popup.visible && d.popup.scale.x > 0.5; }, oxL), "L. tapping a card brings it up big");
ok(!!(await where.button("Summon")) && !!(await where.button("Set")) && !!(await where.button("Close")), "L. with Summon, Set and Close right there on it");
await h.shot("6l-popup");
await clickBtn("Close"); await h.sleep(500);
ok(!(await where.button("Summon")) && (await h.hook(() => __packvr.duel.debug.ui.popup)) === null, "L. Close puts it away");
const foeL = await h.hook(() => __packvr.duel.debug.s.players[1].mz.find((u) => u != null));
await clickCard(foeL); await h.sleep(600);
ok(await h.hook((u) => __packvr.duel.debug.ui.popup === u, foeL) && !(await where.button("Summon")) && !!(await where.button("Close")), "L. the opponent's card pops up too, to read, with only Close");
await clickBtn("Close"); await h.sleep(300);

// M. An activation is shown big with its text, held long enough to read, with Continue to move on and "Last move" to see it again
await scenario("38", "0", { duelspeed: "1" });         // (normal speed: at x8 the hold is over before a slow test browser can press Continue)
const pot = await place(0, "pot_of_greed", "hand");
await h.sleep(500);
await clickCard(pot); await clickBtn("Activate");
await h.wait(() => __packvr.duel.debug.holding, null, "the activation to be shown", 20000);
ok(await h.hook(() => __packvr.duel.debug.show.visible && __packvr.duel.debug.showText.visible), "M. the activated card is shown large, with its text");
ok(!!(await where.button("Continue")), "M. there is a Continue button");
await h.sleep(300); await h.shot("6m-showcase");
await clickBtn("Continue");
await h.wait(() => !__packvr.duel.debug.holding, null, "Continue to skip ahead", 20000);
ok(true, "M. Continue skips ahead");
await waitAsk("asked again");
const lastBtn = await h.hook(() => { const d = __packvr.duel.debug, b = Object.values(d.sys).find((q) => q.st.text === "Last move"); return b ? d.screenOf(b.face, __packvr.camera) : null; });
await click(lastBtn, "Last move");
await h.wait(() => __packvr.duel.debug.holding, null, "Last move shows it again", 20000);
ok(true, "M. 'Last move' shows the latest activation again");
if (await where.button("Continue")) await clickBtn("Continue");          // (at test speed the replay can already be over)
await h.sleep(500);

// N. Legend of Blue Eyes: a Field Spell boosts monsters on both sides and the plates show it
await scenario("42");
const wolfN = await place(0, "silver_fang", "mz", { faceUp: true, summonTurn: 0 });
const foeN = await place(1, "silver_fang", "mz", { faceUp: true });
const forestN = await place(0, "forest", "hand");
await h.sleep(500);
await clickCard(forestN); await clickBtn("Activate");
await h.sleep(2500);
ok((await h.hook(([a, b]) => { const d = __packvr.duel.debug; return [d.s.cards[a], d.s.cards[b]].map((c) => c.fMod); }, [wolfN, foeN])).every((m) => m === 200), "N. Forest gives +200 to Beasts on both sides");
ok(await h.hook((u) => { const dc = __packvr.duel.debug.dcs.get(u); return !!dc.stat && dc.stat.visible && dc.statKey.startsWith("1400/1000"); }, wolfN), "N. the plate shows the boosted 1400/1000");
await h.shot("6n-forest");

// O. Gravedigger Ghoul: pick two monsters out of the opponent's Graveyard to banish
await scenario("43");
const g1 = await place(1, "battle_ox", "gy"), g2 = await place(1, "axe_raider", "gy"), g3 = await place(1, "celtic_guardian", "gy");
const ghoul = await place(0, "gravedigger_ghoul", "hand");
await h.sleep(500);
await clickCard(ghoul); await clickBtn("Activate");
await h.wait(() => { const d = __packvr.duel.debug; return d.s.choice && d.s.choice.kind === "gy" && d.pending().awaiting && d.viewerCards.length === 3; }, null, "the Graveyard list", 30000);
await h.sleep(400);
await h.shot("6o-gravedigger");
await click(await where.viewerCard(g1), "first card");
await h.wait(() => { const d = __packvr.duel.debug; return d.pending().awaiting && d.viewerCards.length === 2; }, null, "the list to refresh", 30000);
await click(await where.viewerCard(g3), "second card"); await h.sleep(1500);
ok((await locOf(g1)) === "banish" && (await locOf(g3)) === "banish" && (await locOf(g2)) === "gy", "O. Gravedigger Ghoul banishes the two picked monsters");

// P. Swords of Revealing Light flips their monsters; Exodia wins the duel from your hand
await scenario("44");
const hid = await place(1, "battle_ox", "mz", { faceUp: false, pos: "def", setTurn: 0 });
const swords = await place(0, "swords_of_revealing_light", "hand");
await h.sleep(500);
await clickCard(swords); await clickBtn("Activate");
await h.wait(() => __packvr.duel.debug.holding, null, "the activation to be shown", 20000);
await clickBtn("Continue");                                  // (the long text is held for several seconds)
await h.wait((u) => __packvr.duel.debug.dcs.get(u).v.faceUp === true, hid, "their monster to turn over", 30000);
ok(await h.hook((u) => __packvr.duel.debug.s.cards[u].faceUp === true && __packvr.duel.debug.dcs.get(u).v.faceUp === true, hid), "P. Swords of Revealing Light turns their Set monster face-up (in the engine and on the mat)");
await scenario("45");
for (const y of [8124921, 44519536, 70903634, 7902349]) await place(0, "y" + y, "hand");
await place(0, "exodia_the_forbidden_one", "hand");
await h.sleep(500);
await clickBtn("End Turn");
await h.wait(() => __packvr.duel.debug.s.winner != null, null, "the win", 30000);
ok(await h.hook(() => __packvr.duel.debug.s.winner === 0 && __packvr.duel.debug.s.winReason === "exodia"), "P. holding all five pieces of Exodia wins the duel");
await h.sleep(800);
ok(await h.hook(() => __packvr.duel.debug.show.visible), "P. and the card is shown");
await h.shot("6p-exodia");

// Q. Gemini's new actions have buttons: Special Summon from the hand, Contact Fusion (Extra Deck), Graveyard activation
await scenario("46");
const bewdH = await place(0, "blue_eyes_white_dragon", "hand");
const altH = await place(0, "blue_eyes_alternative_white_dragon", "hand");
await h.sleep(500);
await clickCard(altH); await clickBtn("Special Summon");
await h.wait((u) => __packvr.duel.debug.s.cards[u].loc === "mz", altH, "the Special Summon", 20000);
ok(await locOf(altH) === "mz", "Q. 'Special Summon' puts the card from your hand onto the field");
await scenario("47");
const m1 = await place(0, "blue_eyes_white_dragon", "mz", { faceUp: true, summonTurn: 0 });
const m2 = await place(0, "blue_eyes_white_dragon", "mz", { faceUp: true, summonTurn: 0 });
const twinX = await place(0, "blue_eyes_twin_burst_dragon", "extra");
await h.sleep(500);
await clickBtn("Fusion: Blue-Eyes Twin Burst Dragon");
for (const u of [m1, m2]) { await h.wait(() => __packvr.duel.debug.ui.mode?.kind === "tribute", null, "the material picker", 20000); await clickCard(u); await h.sleep(200); }
await h.wait((u) => __packvr.duel.debug.s.cards[u].loc === "mz", twinX, "the Contact Fusion", 30000);
ok(await locOf(twinX) === "mz" && await locOf(m1) === "gy", "Q. Contact Fusion is offered in the middle, asks for the materials, and summons the Fusion Monster");

// R. A cost you pick (Cannon Soldier tributes a monster), and a card picked from your own Graveyard (Magician of Faith)
await scenario("48");
const cs = await place(0, "cannon_soldier", "mz", { faceUp: true, summonTurn: 0 });
const fodder = await place(0, "silver_fang", "mz", { faceUp: true, summonTurn: 0 });
await h.sleep(500);
await clickCard(cs); await clickBtn("Activate");
ok((await uiState()).mode?.kind === "target", "R. Cannon Soldier asks which monster to Tribute");
await clickCard(fodder);
await h.wait((u) => __packvr.duel.debug.s.cards[u].loc === "gy", fodder, "the Tribute", 20000);
await h.wait(() => __packvr.duel.debug.s.players[1].lp === 7500, null, "500 damage", 20000);
ok(true, "R. tapping the monster pays the cost and inflicts 500 damage");
await scenario("49");
const potGy = await place(0, "pot_of_greed", "gy");
await place(0, "raigeki", "gy");
const mof = await place(0, "magician_of_faith", "mz", { faceUp: false, pos: "def", setTurn: 0 });
await h.sleep(500);
await clickCard(mof); await clickBtn("Flip Summon");
await h.wait(() => __packvr.duel.debug.s.choice, null, "the Graveyard pick", 30000);
await h.sleep(600);
ok(!!(await where.viewerCard(potGy)), "R. the Graveyard list opens for the Flip effect's target");
await click(await where.viewerCard(potGy), "a Spell in the list");
await h.wait((u) => __packvr.duel.debug.s.cards[u].loc === "hand", potGy, "the Spell back in hand", 30000);
ok(true, "R. tapping the Spell adds it to your hand");

// S. The Damage Step: the AI answers your attack with Kuriboh from its hand (no Battle Damage), and the duel carries on
await scenario("51", "1");
const skull2 = await place(0, "summoned_skull", "mz", { faceUp: true, summonTurn: 0 });
const kur = await place(1, "kuriboh", "hand");
await h.hook(() => __packvr.duel.debug.clearField(1));
await h.sleep(500);
await clickBtn("Battle Phase");
await h.wait(() => __packvr.duel.debug.s.phase === "battle" && __packvr.duel.debug.pending().awaiting, null, "the Battle Phase", 20000);
await h.sleep(600);
await clickCard(skull2);
if ((await uiState()).mode?.kind !== "attack") await clickBtn("Attack");
await clickBtn("Direct attack");
for (let i = 0; i < 100 && (await locOf(kur)) !== "gy"; i++) { if (await h.hook(() => __packvr.duel.debug.holding)) await clickBtn("Continue"); await h.sleep(400); }
ok((await locOf(kur)) === "gy", "S. the AI discards Kuriboh in the Damage Step");
await h.sleep(2500);
ok(await h.hook(() => __packvr.duel.debug.s.players[1].lp === 8000), "S. and takes no Battle Damage from the attack");
ok((await h.hook(() => __packvr.duel.drift)) === 0, "S. the scene did not drift from the engine");

// T. Special Summon by Tributing three named monsters (Gate Guardian), and a coin-toss effect (Barrel Dragon)
await scenario("52");
const sa = await place(0, "sanga_of_the_thunder", "mz", { faceUp: true, summonTurn: 0 });
const ka = await place(0, "kazejin", "mz", { faceUp: true, summonTurn: 0 });
const su = await place(0, "suijin", "mz", { faceUp: true, summonTurn: 0 });
const gg = await place(0, "gate_guardian", "hand");
await h.sleep(500);
await clickCard(gg); await clickBtn("Special Summon");
ok((await uiState()).mode?.kind === "tribute", "T. Gate Guardian asks which monsters to Tribute");
for (const u of [sa, ka, su]) { await clickCard(u); await h.sleep(250); }
await h.wait((u) => __packvr.duel.debug.s.cards[u].loc === "mz", gg, "Gate Guardian on the field", 30000);
ok((await locOf(sa)) === "gy" && (await locOf(su)) === "gy", "T. the three Tributes are paid and Gate Guardian is summoned");
await scenario("53");
const bd = await place(0, "barrel_dragon", "mz", { faceUp: true, summonTurn: 0 });
const vic = await place(1, "summoned_skull", "mz", { faceUp: true });
await h.sleep(500);
await clickCard(bd); await clickBtn("Activate");
if ((await uiState()).mode?.kind === "target") await clickCard(vic);
for (let i = 0; i < 60 && !(await h.hook((u) => __packvr.duel.debug.s.cards[u].optTurn != null, bd)); i++) await h.sleep(300);
for (let i = 0; i < 40; i++) { if (await h.hook(() => __packvr.duel.debug.holding)) await clickBtn("Continue"); await h.sleep(300); }
ok(await h.hook((u) => __packvr.duel.debug.s.cards[u].optTurn != null, bd), "T. Barrel Dragon's effect was used (coin tosses played out)");
ok((await h.hook(() => __packvr.duel.drift)) === 0, "T. the scene did not drift from the engine");

// U. Magic Ruler: look at their hand and discard a card (Confiscation); a Ritual Summon by tapping the Tributes (Hamburger Recipe)
await scenario("54");
const raigU = await place(1, "raigeki", "hand");
const fangU = await place(1, "silver_fang", "hand");
const confU = await place(0, "confiscation", "hand");
await h.sleep(500);
await clickCard(confU); await clickBtn("Activate");
for (let i = 0; i < 60 && !(await h.hook(() => !!__packvr.duel.debug.ui.viewer)); i++) { if (await h.hook(() => __packvr.duel.debug.holding)) await clickBtn("Continue"); await h.sleep(300); }
await h.sleep(300);
ok(!!(await where.viewerCard(raigU)), "U. Confiscation shows their hand to pick from");
await click(await where.viewerCard(raigU), "their Raigeki");
await h.wait((u) => __packvr.duel.debug.s.cards[u].loc === "gy", raigU, "the discard", 30000);
ok((await locOf(fangU)) === "hand" && (await h.hook(() => __packvr.duel.debug.s.players[0].lp)) === 7000, "U. the chosen card is discarded, the other stays, and 1000 LP were paid");
await scenario("55");
const hbU = await place(0, "hungry_burger", "hand");
const hrU = await place(0, "hamburger_recipe", "hand");
const skU = await place(0, "summoned_skull", "mz", { faceUp: true, summonTurn: 0 });
await h.sleep(500);
await clickCard(hrU); await clickBtn("Activate");
for (let i = 0; i < 40 && !(await h.hook(() => __packvr.duel.debug.s.choice)); i++) { if (await h.hook(() => __packvr.duel.debug.holding)) await clickBtn("Continue"); await h.sleep(300); }
ok((await h.hook(() => __packvr.duel.debug.s.choice?.kind)) === "tribute", "U. Hamburger Recipe asks for the Tributes");
for (let i = 0; i < 60 && !(await h.hook(() => __packvr.duel.debug.pending().awaiting && !__packvr.duel.debug.holding && __packvr.duel.debug.ui.mode?.kind === "choice")); i++) { if (await h.hook(() => __packvr.duel.debug.holding)) await clickBtn("Continue"); await h.sleep(300); }
await clickCard(skU);
await h.wait((u) => __packvr.duel.debug.s.cards[u].loc === "mz", hbU, "Hungry Burger on the field", 30000);
ok((await locOf(skU)) === "gy", "U. tapping the Tribute completes the Ritual Summon");
ok((await h.hook(() => __packvr.duel.drift)) === 0, "U. the scene did not drift from the engine");

// V. The guided practice duel: the coach follows what you do (read a card, Spell, Summon, Set a Trap, End Turn, the AI's turn)
await startDuel({ tutorial: "1" });
await waitAsk("the practice duel's first turn");
const coachStep = () => h.hook(() => __packvr.duel.debug.coachStep());
const inHand = (id) => h.hook((i) => { const d = __packvr.duel.debug; return d.s.players[0].hand.find((u) => d.s.cards[u].id === i) ?? null; }, id);
const pressContinue = async () => { for (let i = 0; i < 40; i++) { if (await h.hook(() => __packvr.duel.debug.holding)) { await clickBtn("Continue"); return; } await h.sleep(150); } };
ok((await coachStep()) === 0 && (await h.hook(() => __packvr.duel.debug.s.players[0].hand.length)) === 5, "V. the practice duel starts at step 1 with the fixed five-card hand");
await h.sleep(500);
await clickCard(await inHand("celtic_guardian"));
await h.wait(() => __packvr.duel.debug.coachStep() >= 1, null, "the coach to notice the tap", 20000);
ok(true, "V. tapping a card moves the coach on");
await clickCard(await inHand("pot_of_greed")); await clickBtn("Activate"); await pressContinue();
await h.wait(() => __packvr.duel.debug.coachStep() >= 2, null, "the coach to notice the Spell", 30000);
await h.wait(() => __packvr.duel.debug.pending().awaiting && !__packvr.duel.debug.holding, null, "your turn again", 30000);
await clickCard(await inHand("celtic_guardian")); await clickBtn("Summon");
await h.wait(() => __packvr.duel.debug.coachStep() >= 3, null, "the coach to notice the Summon", 30000);
await h.wait(() => __packvr.duel.debug.pending().awaiting && !__packvr.duel.debug.holding, null, "your turn again", 30000);
await clickCard(await inHand("mirror_force")); await clickBtn("Set");
await h.wait(() => __packvr.duel.debug.coachStep() >= 4, null, "the coach to notice the Set Trap", 30000);
await h.wait(() => __packvr.duel.debug.pending().awaiting && !__packvr.duel.debug.holding, null, "your turn again", 30000);
await clickBtn("End Turn");
await h.wait(() => __packvr.duel.debug.coachStep() >= 5, null, "the coach to notice End Turn", 30000);
ok(true, "V. Spell, Summon, Set and End Turn each move the coach on");
for (let i = 0; i < 400 && (await coachStep()) < 6; i++) {        // (the AI may attack into your Set Mirror Force: that is a question for you; just pass)
  if (await h.hook(() => __packvr.duel.debug.holding)) await clickBtn("Continue");
  else if (await h.hook(() => __packvr.duel.debug.pending().awaiting && !!__packvr.duel.debug.s.prio)) await clickBtn("Pass");
  await h.sleep(300);
}
ok((await coachStep()) >= 6, "V. after the opponent's turn the coach moves to the Tribute Summon step");

// K. Stopping the duel in the middle of an animation (Exit, or a rematch) leaves nothing behind
await scenario("36");
const mid = await place(0, "battle_ox", "hand");
await h.sleep(400);
const errsBefore = h.errors.length;
await clickCard(mid); await clickBtn("Summon");
await h.hook(() => __packvr.duel.stop());              // right while the summon is still playing
await h.sleep(1500);
ok(h.errors.length === errsBefore && !(await h.hook(() => __packvr.duel.active)), "K. stopping mid-animation is clean (no errors, nothing keeps running)");

ok((await h.hook(() => __packvr.duel.drift)) === 0, "the scenarios never drifted either");

// ================= 2. the AI plays both sides to the end ======================================================
await startDuel({ seed: "3", first: "1", autoduel: "1", duelspeed: "40" });
await h.wait(() => __packvr.duel.over, null, "the duel to finish", 240000);
const end = await h.hook(() => ({ drift: __packvr.duel.drift, winner: __packvr.duel.debug.s.winner, turn: __packvr.duel.debug.s.turn, lp: __packvr.duel.debug.s.players.map((p) => p.lp), err: String(__packvr.duel.error || ""), events: __packvr.duel.stats.events }));
await h.sleep(800); await h.shot("3-end");
console.log("AI vs AI:", JSON.stringify(end));
ok(end.winner != null && end.drift === 0 && !end.err, "a whole duel plays out in the scene with no drift and no error");
ok(await h.hook(() => __packvr.duel.debug.resultShown()), "the result screen (Victory / Defeat with the duel's numbers) is shown when the duel ends");

const errors = [...new Set(h.errors)].filter((e) => !/GL Driver|Failed to load resource/.test(e));
ok(errors.length === 0, "no console errors" + (errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""));
await h.close();
console.log(failures ? failures + " check(s) FAILED" : "all good");
process.exit(failures ? 1 : 0);
