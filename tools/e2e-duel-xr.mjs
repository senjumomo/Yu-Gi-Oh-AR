// The duel on the real headset path: an emulated Meta Quest 3 (Meta's IWER) starts an immersive-ar session, the
// mat appears in front of the head, and an emulated controller (or bare hand) points at / pinches cards and buttons.
//   node tools/e2e-duel-xr.mjs [outDir]
//   HANDS=1   bare hands, pointing and pinching from a distance
//   DIRECT=1  bare hands reaching out and pinching things where they lie
//   POKE=1    bare hands, an open hand pushing a fingertip through buttons and cards (finger tap)
import fs from "node:fs";
import path from "node:path";
import { launch } from "./harness.mjs";

const out = process.argv[2] || "/tmp/duel-e2e-xr";
fs.mkdirSync(out, { recursive: true });
const iwer = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "iwer.min.js"), "utf8");
const t = await launch(out, {
  init: iwer + `
    (() => {
      const device = new IWER.XRDevice(IWER.metaQuest3);
      device.installRuntime({ forceInstall: true });
      device.position.set(0, 1.25, 0);                 // seated at a table
      device.quaternion.set(Math.sin(-0.3), 0, 0, Math.cos(-0.3));   // looking down at it (about 35 degrees)
      const hands = ${process.env.HANDS || process.env.DIRECT || process.env.POKE ? "true" : "false"};
      if (hands) device.primaryInputMode = "hand";
      const input = () => (hands ? device.hands.right : device.controllers.right);
      window.__device = device;
      const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
      window.__aim = (o, target) => {
        const c = input();
        c.position.set(...o);
        const a = [0, 0, -1], b = norm([target[0] - o[0], target[1] - o[1], target[2] - o[2]]);
        const dot = a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
        let q;
        if (dot < -0.9999) q = [0, 1, 0, 0];
        else { const cx = [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; q = norm([cx[0], cx[1], cx[2], 1 + dot]); }
        c.quaternion.set(q[0], q[1], q[2], q[3]);
      };
      window.__reach = (target) => {
        const h = device.hands.right, hp = h.position;
        const ptrs = __packvr.handPtrs.filter((p) => p.tracked);
        if (!ptrs.length) return null;
        let best = null, bd = 1e9;
        for (const p of ptrs) { const m = p.obj.position, d = Math.hypot(m.x - hp.x, m.y - hp.y, m.z - hp.z); if (d < bd) { bd = d; best = p; } }
        const m = best.obj.position;
        h.position.set(hp.x + target[0] - m.x, hp.y + target[1] - m.y, hp.z + target[2] - m.z);
        return Math.hypot(target[0] - m.x, target[1] - m.y, target[2] - m.z);
      };
      window.__calibTip = () => {                        // where the index fingertip sits relative to the hand (rigid: measured once, hand at rest)
        const h = device.hands.right, hp = h.position;
        let p = null, bd = 1e9;
        for (const q of __packvr.handPtrs.filter((q) => q.tracked)) { const m = q.obj.position, d = Math.hypot(m.x - hp.x, m.y - hp.y, m.z - hp.z); if (d < bd) { bd = d; p = q; } }
        if (!p) return null;
        const j = p.hand.joints["index-finger-tip"], m = j.getWorldPosition(new j.position.constructor());
        window.__tipOff = [m.x - hp.x, m.y - hp.y, m.z - hp.z];
        return window.__tipOff;
      };
      window.__reachTip = (target) => {                  // move the hand so its index fingertip is at target (in one step)
        const h = device.hands.right, o = window.__tipOff || window.__calibTip();
        h.position.set(target[0] - o[0], target[1] - o[1], target[2] - o[2]);
        return true;
      };
      window.__trigger = (v) => (hands ? device.hands.right.updatePinchValue(v) : device.controllers.right.updateButtonValue("trigger", v));
    })();`,
});
const { page, hook, sleep, shot, wait } = t;
const frames = (n) => sleep(n * 130);
const DIRECT = !!process.env.DIRECT, POKE = !!process.env.POKE;
const fails = [];
const check = (ok, what) => { console.log((ok ? "ok   " : "FAIL ") + what); if (!ok) fails.push(what); };

const dbg = (fn, arg) => hook(`(a) => { const d = __packvr.duel.debug; return (${fn.toString()})(d, a); }`.replace("(a) =>", "(a) =>"), arg);
const cardWorld = (uid) => hook((u) => { const d = __packvr.duel.debug, dc = d.dcs.get(u); return dc && dc.group.visible ? d.worldOf(dc.front) : null; }, uid);
const buttonWorld = (text) => hook((x) => { const d = __packvr.duel.debug; const b = d.btns.find((q) => q.interactive() && q.st.text === x); return b ? d.worldOf(b.face) : null; }, text);
const uiState = () => hook(() => { const d = __packvr.duel.debug; return { awaiting: d.pending().awaiting, sel: d.ui.sel, mode: d.ui.mode && d.ui.mode.kind, turn: d.s.turn, phase: d.s.phase }; });

// Aim from a distance and pull the trigger, or (DIRECT) close the fingers away from everything and glide in.
async function press(target) {
  if (POKE) {                                           // open hand: the fingertip comes in from the side of the viewer and pushes through
    const head = [0, 1.25, 0], d = [head[0] - target[0], head[1] - target[1], head[2] - target[2]], l = Math.hypot(...d);
    const at = (k) => [target[0] + d[0] / l * k, target[1] + d[1] / l * k, target[2] + d[2] / l * k];
    await hook(() => __trigger(0)); await frames(3); await hook(() => __calibTip());
    for (const k of [0.1, 0.1]) { await hook((q) => __reachTip(q), at(k)); await frames(2); }
    await hook((q) => __reachTip(q), at(0.035)); await frames(2);        // armed: close in front of it
    await hook((q) => __reachTip(q), at(-0.004)); await frames(1);       // …then a quick push through
    await frames(3); await hook((q) => __reachTip(q), at(0.1)); await frames(3);
    return;
  }
  if (!DIRECT) {
    await hook(([t]) => __aim([t[0] + 0.1, t[1] + 0.25, t[2] + 0.45], t), [target]);
    await frames(2); await hook(() => __trigger(1)); await frames(3); await hook(() => __trigger(0)); await frames(3);
    return;
  }
  const from = [target[0], target[1] + 0.2, target[2] + 0.25];
  const settle = async (to, n) => { for (let i = 0; i < n; i++) { await hook((p) => __reach(p), to); await frames(2); } };
  await hook(() => __trigger(0)); await settle(from, 3);
  await hook(() => __trigger(1)); await frames(8); await settle(from, 2); await settle(target, 3); await frames(2);
  await hook(() => __trigger(0)); await frames(3);
}
const pressCard = async (uid) => { const w = await cardWorld(uid); if (!w) throw new Error("card not visible " + uid); await press(w); };
const pressBtn = async (text) => {
  await wait((x) => __packvr.duel.debug.btns.some((q) => q.interactive() && q.st.text === x), text, `button "${text}" usable`, 30000);
  await frames(2);
  await press(await buttonWorld(text));
};

await page.goto(t.url + "?mode=duel&seed=11&first=0&duelspeed=8&fx=2" + (POKE ? "&pokeany=1" : ""));
await wait(() => document.getElementById("status").textContent.includes("sets ready") || window.__packvr, null, "page loads");
await wait(() => !document.getElementById("enterAR").disabled, null, "AR available", 30000);
await page.click("#enterAR");
await wait(() => __packvr.state.phase === "duel" && __packvr.duel.state, null, "duel starts in AR", 30000);
console.log("input:", DIRECT ? "hands, touching and pinching" : process.env.HANDS ? "hands, pointing and pinching" : "controller (trigger)", "| session:", await hook(() => __packvr.state.mode));

// the mat is in front of the head, at table height
const mat = await hook(() => { const r = __packvr.duel.root; return { p: r.position.toArray(), yaw: r.rotation.y }; });
check(Math.abs(mat.p[0]) < 0.2 && mat.p[2] < -0.3 && mat.p[2] > -0.8, "the mat is placed in front of you: " + mat.p.map((v) => +v.toFixed(2)));
check(mat.p[1] > 0.5 && mat.p[1] < 1.0, "…at table height (" + mat.p[1].toFixed(2) + " m, you are at 1.25 m)");
await wait(() => __packvr.duel.debug.pending().awaiting, null, "your first turn", 60000);
await sleep(600);
await shot("xr-1-start");

// pick a monster you can Normal Summon and do it by pointing / pinching
let mon = await hook(() => { const d = __packvr.duel.debug; const a = d.ui.legal.find((x) => x.type === "summon" && !x.tributes.length); return a ? a.uid : null; });
if (mon == null) {                                      // (the dealt hand has none: hand you one, so the test doesn't depend on the shuffle)
  mon = await hook(() => { const d = __packvr.duel.debug; return d.place(0, "battle_ox", "hand"); });
  await sleep(600);
}
check(mon != null, "you hold a monster you can summon");
await pressCard(mon);
await wait(() => __packvr.duel.debug.ui.sel != null, null, "the card gets selected", 20000);
check((await uiState()).sel === mon, "pointing at a card in your hand selects it");
await shot("xr-2-selected");
await pressBtn("Summon");
await wait((u) => __packvr.duel.debug.s.cards[u].loc === "mz", mon, "the monster lands on the field", 30000);
check(true, "pressing Summon puts the monster on the field");
await wait(() => __packvr.duel.debug.pending().awaiting, null, "asked again", 30000);
await sleep(800);
await shot("xr-3-summoned");

// end the turn; the AI plays; you are asked again
const turn0 = (await uiState()).turn;
await pressBtn("End Turn");
await wait((n) => __packvr.duel.debug.s.turn > n, turn0, "the turn passes", 60000);
await wait(() => __packvr.duel.debug.pending().awaiting || __packvr.duel.over, null, "the AI finishes and you are asked again", 180000);
check(true, "the opponent took its turn and handed back to you");
await shot("xr-4-after-ai");

// move the mat: 'Move mat', then grab the mat and drag it sideways
const sysWorld = async (text) => {
  if (text !== "Menu" && text !== "Speed ×1" && text !== "Last move" && !(await sysWorld0(text))) { const m = await sysWorld0("Menu"); if (m) { await press(m); await frames(40); } }
  return sysWorld0(text);
};
const sysWorld0 = (text) => hook((x) => { const d = __packvr.duel.debug; const b = Object.values(d.sys).find((q) => q.interactive() && q.st.text === x); return b ? d.worldOf(b.face) : null; }, text);
if (POKE) {                                              // a hand that merely rests or drifts onto a button must NOT press it
  check(!!(await sysWorld("Finger tap: On")), "there is a 'Finger tap' switch on the mat");
  const cool0 = await hook(() => JSON.stringify(__packvr.handPtrs.map((p) => p.pokeCool || 0)));
  const w = await sysWorld("Sound"), muted0 = await hook(() => document.getElementById("mute").checked);
  const head = [0, 1.25, 0], d = [head[0] - w[0], head[1] - w[1], head[2] - w[2]], l = Math.hypot(...d);
  const at = (k) => [w[0] + d[0] / l * k, w[1] + d[1] / l * k, w[2] + d[2] / l * k];
  await hook(() => __trigger(0)); await frames(3); await hook(() => __calibTip());
  for (let k = 0.08; k > -0.045; k -= 0.002) { await hook((q) => __reachTip(q), at(k)); await frames(3); }   // 2 mm a step: a slow drift all the way through
  await hook((q) => __reachTip(q), at(0.1)); await frames(3);
  check((await hook(() => document.getElementById("mute").checked)) === muted0, "a fingertip drifting slowly onto a button does not press it " + cool0 + " -> " + (await hook(() => JSON.stringify(__packvr.handPtrs.map((p) => p.pokeCool || 0)))));
}
await press(await sysWorld("Move mat"));
await wait(() => __packvr.duel.debug.ui.moveMat, null, "Move mat mode", 20000);
check(true, "the 'Move mat' button switches to moving the mat");
const before = await hook(() => __packvr.duel.root.position.toArray());
const matAt = await hook(() => { const d = __packvr.duel.debug; return d.worldOf(d.matHit); });
const dest = [matAt[0] + 0.2, matAt[1], matAt[2]];
if (POKE) { /* (dragging the mat needs a pinch: not tested in this mode) */ } else if (!DIRECT) {
  await hook(([t]) => __aim([t[0] + 0.1, t[1] + 0.3, t[2] + 0.5], t), [matAt]); await frames(2);
  await hook(() => __trigger(1)); await frames(3);
  for (const k of [0.25, 0.5, 0.75, 1]) { await hook(([a, b, k]) => __aim([a[0] + (b[0] - a[0]) * k + 0.1, a[1] + 0.3, a[2] + 0.5], [a[0] + (b[0] - a[0]) * k, a[1], a[2]]), [matAt, dest, k]); await frames(2); }
  await hook(() => __trigger(0)); await frames(3);
} else {
  const settle = async (to, n) => { for (let i = 0; i < n; i++) { await hook((p) => __reach(p), to); await frames(2); } };
  await hook(() => __trigger(0)); await settle([matAt[0], matAt[1] + 0.2, matAt[2]], 3);
  await hook(() => __trigger(1)); await frames(8); await settle([matAt[0], matAt[1] + 0.2, matAt[2]], 2); await settle(matAt, 3);
  await settle(dest, 4); await hook(() => __trigger(0)); await frames(3);
}
const after = await hook(() => __packvr.duel.root.position.toArray());
if (!POKE) check(after[0] - before[0] > 0.08, `dragging the mat moves it (${(after[0] - before[0]).toFixed(2)} m to the right)`);
await shot("xr-5-moved");
await pressBtn("Done");
await wait(() => !__packvr.duel.debug.ui.moveMat, null, "Done leaves Move mat", 20000);
check(true, "'Done' puts the mat down and returns to the duel");
const errors = [...new Set(t.errors)].filter((e) => !/GL Driver|Failed to load resource/.test(e));
check(errors.length === 0, "no console errors" + (errors.length ? ": " + errors.slice(0, 4).join(" | ") : ""));
console.log("drift:", await hook(() => __packvr.duel.drift));
await t.close();
console.log(fails.length ? fails.length + " check(s) FAILED" : "all good");
process.exit(fails.length ? 1 : 0);
