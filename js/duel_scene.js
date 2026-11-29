// The duel on a real-sized playmat (Meta Quest passthrough, or the flat preview). It shows what duel_engine.js
// decides: the engine plays by the rules, this file turns its events into motion and its legal actions into
// things you can touch.
//
// How it fits together:
//  * `view` mirrors the engine's state, but is updated one EVENT at a time as the animations play, so cards move
//    in the order things happened. After each batch it is checked against the engine (and fixed if it drifted).
//  * Every card has a target pose derived from its view state; the card eases toward it each frame.
//  * The human is always player 0 (the near side). `run()` loops: AI turns play themselves, for yours it shows
//    the menu and waits for you to pick one of the engine's legal actions.
import * as THREE from "three";
import * as UI from "./ui.js";
import * as P from "./packs.js";
import { makeHoloMaterial, holoTexture, updateTilt } from "./shaders.js";
import { makeSoftGlow } from "./fx.js";
import { roundedMask } from "./art.js";
import { createDuel, legalActions, apply, testing, atk as atkOf, dfn as dfnOf } from "./duel_engine.js";
import { chooseAction } from "./duel_ai.js";
import { CARDS } from "./duel_cards.js";
import { CARD, MAT, zoneXZ, drawMat, drawCardFace } from "./duel_art.js";
import { createFxKit } from "./duel_fxkit.js";
import { createCardFx } from "./duel_cardfx.js";
import { tutorialDecks, TUTORIAL_STEPS } from "./duel_tutorial.js";

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (cur, target, dt, rate) => cur + (target - cur) * (1 - Math.exp(-dt * rate));
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const BIG = { w: 0.118, h: 0.118 * CARD.h / CARD.w };
const HAND_TILT = 1.0;                       // how far the cards in your hand lean back (radians from flat)

// ---- panel painters --------------------------------------------------------------------------------------------------
function drawLP(ctx, w, h, st) {
  if (st.lp == null) return;
  const low = st.lp / st.max < 0.25, col = low ? UI.THEME.red : st.color;
  ctx.save();
  if (st.active) { ctx.shadowColor = st.color; ctx.shadowBlur = 10; }                     // the player whose turn it is glows
  UI.glass(ctx, 0, 0, w, h, { r: 9, alpha: 0.86, tint: st.active ? st.color : null, edge: st.active ? 1.4 : 1 });
  ctx.restore();
  const bar = ctx.createLinearGradient(0, 0, 0, h); bar.addColorStop(0, col); bar.addColorStop(1, "rgba(255,255,255,0.15)");
  ctx.fillStyle = bar; ctx.beginPath(); ctx.roundRect(7, 12, 4, h - 24, 2); ctx.fill();   // the accent bar down the left
  ctx.textBaseline = "middle"; ctx.textAlign = "left";
  ctx.fillStyle = st.color; ctx.font = `800 11px ${UI.FONT}`; ctx.letterSpacing = "2px";
  ctx.fillText(st.name.toUpperCase(), 19, 15); ctx.letterSpacing = "0px";
  ctx.fillStyle = UI.THEME.dim; ctx.font = `700 9px ${UI.FONT}`; ctx.textAlign = "right"; ctx.fillText("LP", w - 12, 14);
  ctx.textAlign = "right"; ctx.font = `800 31px ${UI.FONT}`;
  ctx.shadowColor = col; ctx.shadowBlur = low ? 10 : 6; ctx.fillStyle = low ? UI.THEME.red : UI.THEME.text;
  ctx.fillText(String(Math.round(st.lp)), w - 12, 38); ctx.shadowBlur = 0;
  const N = 20, bx = 19, bw = w - 31, seg = bw / N, fill = clamp01(st.lp / st.max) * N;      // a segmented bar
  const ghost = clamp01((st.ghost ?? st.lp) / st.max) * N;                                    // the part you just lost drains out slowly in white
  for (let i = 0; i < N; i++) {
    const on = i + 1 <= Math.ceil(fill - 0.001), part = on && i + 1 > fill ? fill - i : 1;
    const trail = !on && i + 1 <= Math.ceil(ghost - 0.001);
    ctx.fillStyle = on ? col : trail ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.12)";
    ctx.beginPath(); ctx.roundRect(bx + i * seg + 0.8, h - 15, Math.max(1, (seg - 1.6) * (on ? part : 1)), 5, 1.5); ctx.fill();
  }
}
function drawCoach(ctx, w, h, st) {
  if (!st.title) return;
  const accent = st.done ? UI.THEME.mint : UI.THEME.gold;
  ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 10;
  UI.glass(ctx, 0, 0, w, h, { r: 12, alpha: 0.92, tint: accent, edge: 1.4 });
  ctx.restore();
  ctx.textBaseline = "middle"; ctx.textAlign = "left";
  ctx.font = `800 12px ${UI.FONT}`; ctx.letterSpacing = "2px"; ctx.fillStyle = accent; ctx.fillText(st.title.toUpperCase(), 18, 18); ctx.letterSpacing = "0px";
  ctx.textAlign = "right"; ctx.font = `700 10px ${UI.FONT}`; ctx.fillStyle = UI.THEME.dim; ctx.fillText(`${st.n} / ${st.total}`, w - 16, 18);
  ctx.textAlign = "left"; ctx.font = `600 13.5px ${UI.FONT}`; ctx.fillStyle = UI.THEME.text;
  let y = 42;
  for (const line of UI.wrap(ctx, st.text, w - 36).slice(0, 6)) { ctx.fillText(line, 18, y); y += 18; }
  const bw = (w - 36) / st.total;                                                           // progress dots along the bottom
  for (let i = 0; i < st.total; i++) { ctx.fillStyle = i < st.n ? accent : "rgba(255,255,255,0.16)"; ctx.beginPath(); ctx.roundRect(18 + i * bw + 1, h - 10, bw - 3, 3, 1.5); ctx.fill(); }
}
function drawResult(ctx, w, h, st) {
  if (!st.title) return;
  const col = st.color;
  ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 16;
  UI.glass(ctx, 0, 0, w, h, { r: 14, alpha: 0.95, tint: col, edge: 1.6 });
  ctx.restore();
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.letterSpacing = "6px"; UI.fit(ctx, st.title, w - 40, 34, 16, "800");
  ctx.shadowColor = col; ctx.shadowBlur = 18; ctx.fillStyle = col; ctx.fillText(st.title, w / 2, 36);
  ctx.shadowBlur = 5; ctx.fillStyle = "#fff"; ctx.globalAlpha = 0.9; ctx.fillText(st.title, w / 2, 36); ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.letterSpacing = "0px";
  ctx.font = `600 11px ${UI.FONT}`; ctx.fillStyle = UI.THEME.dim; ctx.fillText(st.sub || "", w / 2, 62);
  ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fillRect(24, 76, w - 48, 1);
  const cols = 2, cw = (w - 48) / cols, rowH = 31;
  (st.rows || []).forEach(([label, value], i) => {
    const x = 24 + (i % cols) * cw, y = 94 + Math.floor(i / cols) * rowH;
    ctx.textAlign = "left"; ctx.font = `700 9px ${UI.FONT}`; ctx.letterSpacing = "1.4px"; ctx.fillStyle = UI.THEME.dim; ctx.fillText(label.toUpperCase(), x, y);
    ctx.letterSpacing = "0px"; ctx.font = `800 17px ${UI.FONT}`; ctx.fillStyle = UI.THEME.text; ctx.fillText(String(value), x, y + 15);
  });
}
function drawStatus(ctx, w, h, st) {
  if (!st.phase) return;
  const accent = st.mine ? UI.THEME.gold : UI.THEME.pink;
  UI.glass(ctx, 0, 0, w, h, { r: h / 2 - 3, alpha: 0.82, tint: accent });
  ctx.textBaseline = "middle"; ctx.textAlign = "left";
  ctx.font = `800 14px ${UI.FONT}`; ctx.fillStyle = accent; ctx.letterSpacing = "1.5px";
  ctx.fillText(st.mine ? "YOUR TURN" : "OPPONENT'S TURN", 22, h / 2 - 7); ctx.letterSpacing = "0px";
  ctx.fillStyle = UI.THEME.dim; ctx.font = `700 10px ${UI.FONT}`; ctx.fillText(`Turn ${st.turn}`, 22, h / 2 + 9);
  const steps = [["DRAW", ["draw", "standby"]], ["MAIN", ["main1"]], ["BATTLE", ["battle"]], ["MAIN 2", ["main2"]], ["END", ["end"]]];
  const cw = 50, gap = 5;
  let x = w - 18 - steps.length * (cw + gap) + gap;
  ctx.textAlign = "center"; ctx.font = `800 9px ${UI.FONT}`;
  const cur = steps.findIndex(([, ph]) => ph.includes(st.phase));
  steps.forEach(([label], i) => {
    const on = i === cur, done = i < cur;
    if (on) { ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 8; }
    ctx.fillStyle = on ? accent : done ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.09)";
    ctx.beginPath(); ctx.roundRect(x, h / 2 - 11, cw, 22, 11); ctx.fill();
    if (on) ctx.restore();
    ctx.fillStyle = on ? UI.THEME.ink : done ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.45)";
    ctx.fillText(label, x + cw / 2, h / 2 + 0.5);
    x += cw + gap;
  });
}
function drawInspect(ctx, w, h, st) {
  if (!st.name) return;
  UI.glass(ctx, 0, 0, w, h, { r: 9, alpha: 0.86 });
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  UI.fit(ctx, st.name, w - 24, 17, 10, "800"); ctx.fillStyle = UI.THEME.text; ctx.fillText(st.name, 12, 24);
  ctx.font = `600 11.5px ${UI.FONT}`; ctx.fillStyle = UI.THEME.dim; ctx.fillText(st.line, 12, 40);
  if (st.stats) { UI.fit(ctx, st.stats, w - 24, 14, 8, "800"); ctx.fillStyle = UI.THEME.gold; ctx.fillText(st.stats, 12, 60); }
  ctx.font = `500 11px ${UI.FONT}`; ctx.fillStyle = "rgba(255,255,255,0.88)";
  let y = st.stats ? 78 : 62;
  for (const l of UI.wrap(ctx, st.text || "", w - 24).slice(0, 7)) { ctx.fillText(l, 12, y); y += 14; }
}
function drawStat(ctx, w, h, st) {
  if (st.a == null) return;
  ctx.fillStyle = "rgba(10,8,20,0.8)"; ctx.beginPath(); ctx.roundRect(0, 0, w, h, h / 2); ctx.fill();
  ctx.lineWidth = 0.7; ctx.strokeStyle = st.pos === "atk" ? "rgba(255,205,80,0.8)" : "rgba(120,200,255,0.8)"; ctx.beginPath(); ctx.roundRect(0.4, 0.4, w - 0.8, h - 0.8, h / 2); ctx.stroke();
  ctx.textBaseline = "middle"; ctx.textAlign = "center";
  const on = st.pos === "atk", ca = st.am > 0 ? UI.THEME.mint : st.am < 0 ? UI.THEME.red : "#fff";
  ctx.font = `${on ? 800 : 600} 9.6px ${UI.FONT}`; ctx.fillStyle = on ? ca : UI.THEME.dim; ctx.fillText(`${st.a}`, w * 0.29, h / 2 + 0.3);
  ctx.fillStyle = "rgba(255,255,255,0.4)"; ctx.fillText("/", w / 2, h / 2 + 0.3);
  const cd = st.dm > 0 ? UI.THEME.mint : st.dm < 0 ? UI.THEME.red : "#fff";
  ctx.font = `${on ? 600 : 800} 9.6px ${UI.FONT}`; ctx.fillStyle = on ? UI.THEME.dim : cd; ctx.fillText(`${st.d}`, w * 0.71, h / 2 + 0.3);
}
function drawShowcaseText(ctx, w, h, st) {
  if (!st.name) return;
  UI.glass(ctx, 0, 0, w, h, { r: 11, alpha: 0.92, tint: st.color || null });
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.font = `800 10.5px ${UI.FONT}`; ctx.fillStyle = st.color || UI.THEME.gold; ctx.letterSpacing = "1.2px"; ctx.fillText((st.who || "").toUpperCase(), 14, 19); ctx.letterSpacing = "0px";
  UI.fit(ctx, st.name, w - 28, 22, 13, "800"); ctx.fillStyle = UI.THEME.text; ctx.fillText(st.name, 14, 43);
  ctx.font = `600 12px ${UI.FONT}`; ctx.fillStyle = UI.THEME.dim; ctx.fillText(st.line || "", 14, 60);
  let y = 83;
  if (st.stats) { UI.fit(ctx, st.stats, w - 28, 15, 9, "800"); ctx.fillStyle = UI.THEME.gold; ctx.fillText(st.stats, 14, 80); y = 102; }
  ctx.font = `500 14.5px ${UI.FONT}`; ctx.fillStyle = "rgba(255,255,255,0.95)";
  for (const l of UI.wrap(ctx, st.text || "", w - 28).slice(0, st.stats ? 4 : 5)) { ctx.fillText(l, 14, y); y += 19; }
}
function drawCount(ctx, w, h, st) {
  if (st.n == null) return;
  ctx.fillStyle = "rgba(10,8,20,0.75)"; ctx.beginPath(); ctx.roundRect(0, 0, w, h, h / 2); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = `800 ${h * 0.62}px ${UI.FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(String(st.n), w / 2, h / 2 + 0.5);
}

// ---------------------------------------------------------------------------------------------------------------------
export function createDuelScene(env) {
  const SPEED0 = Number(new URLSearchParams(location.search).get("duelspeed")) || 1;
  let fast = false;                                   // the Speed button doubles everything
  const root = new THREE.Group();                    // the mat's centre; its +Z faces you
  root.visible = false;
  root.rotation.order = "YXZ";
  env.scene.add(root);
  const self = { root, active: false, moving: false, drift: 0, stats: { events: 0, actions: 0 } };

  // --- the mat -------------------------------------------------------------------------------------------------------
  const matTex = drawMat();
  const matMesh = new THREE.Mesh(new THREE.PlaneGeometry(MAT.w, MAT.d), new THREE.MeshBasicMaterial({ map: matTex, toneMapped: false }));
  matMesh.rotation.x = -Math.PI / 2;
  root.add(matMesh);
  const matHit = new THREE.Mesh(new THREE.PlaneGeometry(MAT.w, MAT.d), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  matHit.rotation.x = -Math.PI / 2; matHit.position.y = 0.004; matHit.visible = false;
  matHit.userData = { kind: "duelMat", owner: { mat: true, hoverAt: -9 } };
  root.add(matHit);

  // --- around the mat: a gold rim with thickness, a soft shadow on the table, a slow rune ring, drifting embers, zone glows ---------
  const ambient = new THREE.Group(); root.add(ambient);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(MAT.w + 0.012, 0.007, MAT.d + 0.012),
    [0x6a4a14, 0x6a4a14, 0xa57a26, 0x241a0a, 0x86601b, 0x86601b].map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false })));
  rim.position.y = -0.0039; ambient.add(rim);
  const radial = (stops, size = 256) => {
    const cv = document.createElement("canvas"); cv.width = cv.height = size; const c = cv.getContext("2d");
    const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [o, col] of stops) g.addColorStop(o, col);
    c.fillStyle = g; c.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(MAT.w + 0.22, MAT.d + 0.22),
    new THREE.MeshBasicMaterial({ map: radial([[0, "rgba(0,0,0,0.75)"], [0.55, "rgba(0,0,0,0.4)"], [1, "rgba(0,0,0,0)"]]), transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.0078; shadow.renderOrder = -30; ambient.add(shadow);
  const ringTex = (() => {
    const S = 1024, cv = document.createElement("canvas"); cv.width = cv.height = S; const c = cv.getContext("2d");
    c.translate(S / 2, S / 2); c.strokeStyle = "rgba(255,205,120,0.9)"; c.fillStyle = "rgba(255,205,120,0.9)";
    for (const [r, w] of [[490, 5], [470, 2], [400, 3]]) { c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); }
    for (let i = 0; i < 96; i++) { const a = i / 96 * Math.PI * 2, l = i % 8 === 0 ? 30 : 12; c.lineWidth = 3; c.beginPath(); c.moveTo(Math.cos(a) * 470, Math.sin(a) * 470); c.lineTo(Math.cos(a) * (470 - l), Math.sin(a) * (470 - l)); c.stroke(); }
    c.strokeStyle = "rgba(255,130,230,0.75)"; c.lineWidth = 3;
    for (let t = 0; t < 2; t++) { c.beginPath(); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + t * Math.PI / 3; c.lineTo(Math.cos(a) * 400, Math.sin(a) * 400); } c.closePath(); c.stroke(); }
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * 435, Math.sin(a) * 435, 9, 0, Math.PI * 2); c.fill(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = -0.0075; ring.renderOrder = -29; ambient.add(ring);
  const EMBERS = 70, emberPos = new Float32Array(EMBERS * 3), emberCol = new Float32Array(EMBERS * 3), emberV = [];
  const spawnEmber = (i, fresh) => {
    emberPos[i * 3] = (Math.random() - 0.5) * (MAT.w + 0.2); emberPos[i * 3 + 1] = fresh ? Math.random() * 0.14 : 0.002; emberPos[i * 3 + 2] = (Math.random() - 0.5) * (MAT.d + 0.2);
    const gold = Math.random() < 0.65; emberCol.set(gold ? [1, 0.8, 0.35] : [1, 0.5, 0.9], i * 3);
    emberV[i] = { vy: 0.012 + Math.random() * 0.03, ph: Math.random() * 6.28, sw: 0.004 + Math.random() * 0.01 };
  };
  for (let i = 0; i < EMBERS; i++) spawnEmber(i, true);
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3)); emberGeo.setAttribute("color", new THREE.BufferAttribute(emberCol, 3));
  const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({ size: 0.007, map: UI.glowTexture(), vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  embers.frustumCulled = false; embers.renderOrder = 5; ambient.add(embers);
  const zoneGlow = [];                                // soft light on the free zones a card could go to
  for (const kind of ["mz", "sz"]) for (let i = 0; i < 5; i++) {
    const g = makeSoftGlow(CARD.w * 1.35, CARD.h * 1.3, kind === "mz" ? 0xffd970 : 0x7dffc4);
    const { x: gx, z: gz } = zoneXZ(0, kind, i);
    g.rotation.x = -Math.PI / 2; g.position.set(gx, 0.0035, gz); g.visible = true; g.material.opacity = 0; g.renderOrder = -4;
    ambient.add(g); zoneGlow.push({ g, kind, i, v: 0 });
  }

  // --- textures: a made-up face at once, the real scan when it arrives --------------------------------------------------
  const mask = roundedMask();
  const faces = new Map();                           // card id -> { img, plain, holo, loaded }
  function face(id) {
    let f = faces.get(id);
    if (f) return f;
    const def = CARDS[id];
    f = { id, def, img: drawCardFace(def), plain: null, holo: null, loaded: false, mats: new Set() };
    faces.set(id, f);
    env.loadImage(P.cardImageUrl(def.ygo)).then((t) => {
      f.img = t.image; f.loaded = true;
      for (const tex of [f.plain, f.holo]) if (tex) { tex.dispose(); tex.image = f.img; tex.needsUpdate = true; }
      for (const m of f.mats) if (m.uniforms) m.uniforms.texel.value.set(1 / (f.img.width || 813), 1 / (f.img.height || 1185));
      t.dispose();
    }).catch(() => { /* stays the made-up face */ });
    return f;
  }
  const plainTex = (f) => (f.plain ||= Object.assign(new THREE.Texture(f.img), { colorSpace: THREE.SRGBColorSpace, needsUpdate: true, anisotropy: 4 }));
  const holoTex = (f) => (f.holo ||= holoTexture(Object.assign(new THREE.Texture(f.img), { colorSpace: THREE.SRGBColorSpace, needsUpdate: true })));
  const modeOf = (def) => P.foilMode(def.rarity || "Common");
  function faceMaterial(f) {
    const mode = modeOf(f.def);
    if (mode === 0) return new THREE.MeshBasicMaterial({ map: plainTex(f), alphaMap: mask, alphaTest: 0.5, toneMapped: false });
    const m = makeHoloMaterial({ mode });
    m.uniforms.uImage.value = holoTex(f);
    m.uniforms.texel.value.set(1 / (f.img.width || 400), 1 / (f.img.height || 583));
    m.depthWrite = true;
    f.mats.add(m);
    return m;
  }
  let backMat = null;
  const cardGeo = new THREE.PlaneGeometry(CARD.w, CARD.h);
  cardGeo.userData.shared = true;
  const BLUE = new THREE.Color(0x9fd8ff);

  // --- cards ----------------------------------------------------------------------------------------------------------
  let s = null;                                      // the engine's state
  const dcs = new Map();                             // uid -> card object
  function makeDc(c) {
    const f = face(c.id);
    const group = new THREE.Group(), inner = new THREE.Group();
    group.rotation.order = "YXZ";
    group.add(inner);
    const front = new THREE.Mesh(cardGeo, faceMaterial(f));
    front.position.z = 0.0003;
    const back = new THREE.Mesh(cardGeo, backMat);
    back.rotation.y = Math.PI; back.position.z = -0.0003;
    inner.add(front, back);
    const glow = makeSoftGlow(CARD.w * 1.5, CARD.h * 1.35, 0xffffff);
    glow.position.z = -0.002; glow.renderOrder = 4;
    group.add(glow);
    const dc = { uid: c.uid, id: c.id, def: CARDS[c.id], owner: c.owner, group, inner, front, back, glow, f,
      v: { loc: "deck", zone: -1, faceUp: false, pos: "atk", ctrl: c.owner },
      cur: { x: 0, y: 0, z: 0, yaw: 0, pitch: -Math.PI / 2, flip: Math.PI, scale: 1 },
      tgt: { x: 0, y: 0, z: 0, yaw: 0, pitch: -Math.PI / 2, flip: Math.PI, scale: 1 },
      off: new THREE.Vector3(), offT: new THREE.Vector3(), hoverAt: -9, hoverK: 0, glowColor: new THREE.Color(0xffffff), glowT: 0, glowK: 0, aim: false, stat: null, statKey: "" };
    front.userData = { kind: "duelCard", owner: dc };
    back.userData = { kind: "duelCard", owner: dc };
    root.add(group);
    return dc;
  }

  // The deck and graveyard stacks (one box each, so 80 cards aren't 80 meshes).
  const piles = {};
  function makePile(owner, kind) {
    const g = new THREE.Group();
    const side = () => new THREE.MeshBasicMaterial({ color: 0x2a1608 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(CARD.w, 1, CARD.h), [side(), side(), kind === "deck" ? new THREE.MeshBasicMaterial({ map: env.getBackTexture(), toneMapped: false }) : side(), side(), side(), side()]);
    box.geometry.translate(0, 0.5, 0);
    g.add(box);
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(CARD.w, CARD.h), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.rotation.x = -Math.PI / 2;
    const count = UI.makePanel(0.032, 0.016, drawCount, { order: 53 });
    const { x, z } = zoneXZ(owner, kind, 0);
    g.position.set(x, 0, z);
    count.position.set(x, 0.02, z + (owner === 0 ? 0.05 : -0.05)); count.rotation.x = -0.9;
    const p = { owner, kind, group: g, box, hit, count, n: -1, hoverAt: -9 };
    hit.userData = { kind: "duelPile", owner: p };
    root.add(g, count);
    g.add(hit);
    piles[owner + kind] = p;
    return p;
  }
  function setPile(p, n) {
    if (p.n === n) return;
    p.n = n;
    p.box.visible = n > 0; p.box.scale.y = Math.max(0.0005, n * 0.00045);
    p.hit.position.y = n * 0.00045 + 0.003;
    p.count.userData.redraw({ n });
    p.count.visible = n > 0 || p.kind === "deck";
  }

  // --- view model + poses ---------------------------------------------------------------------------------------------
  let view = null;                                   // { deck:[[],[]], extra:[[],[]], hand, gy: arrays of uids }
  function viewFromEngine() {
    const v = { deck: [[], []], extra: [[], []], hand: [[], []], gy: [[], []] };
    for (const p of [0, 1]) {
      const pl = s.players[p];
      v.deck[p] = [...pl.deck]; v.extra[p] = [...(pl.extra || [])]; v.hand[p] = [...pl.hand]; v.gy[p] = [...pl.gy];
      for (const uid of pl.banish) setV(uid, "banish", -1, false, "atk", p);
      for (const uid of pl.deck) setV(uid, "deck", -1, false, "atk", p);
      for (const uid of (pl.extra || [])) setV(uid, "extra", -1, false, "atk", p);
      pl.hand.forEach((uid) => setV(uid, "hand", -1, false, "atk", p));
      pl.gy.forEach((uid) => setV(uid, "gy", -1, true, "atk", p));
      pl.mz.forEach((uid, i) => { if (uid != null) { const c = s.cards[uid]; setV(uid, "mz", i, c.faceUp, c.pos, p); } });
      pl.sz.forEach((uid, i) => { if (uid != null) { const c = s.cards[uid]; setV(uid, "sz", i, c.faceUp, c.pos, p); } });
    }
    return v;
  }
  function setV(uid, loc, zone, faceUp, pos, ctrl) {
    const dc = dcs.get(uid);
    Object.assign(dc.v, { loc, zone, faceUp, pos, ctrl });
  }
  /** Moves a card in the view: takes it out of wherever it was, puts it where the event says. */
  function vMove(uid, loc, zone = -1, { faceUp = null, pos = "atk", ctrl = null } = {}) {
    const dc = dcs.get(uid);
    const old = dc.v;
    for (const list of [view.deck[dc.owner], view.extra?.[dc.owner], view.hand[dc.owner], view.gy[dc.owner]]) {
      if (list) { const i = list.indexOf(uid); if (i >= 0) list.splice(i, 1); }
    }
    if (loc === "deck") view.deck[dc.owner].push(uid);
    if (loc === "extra") (view.extra ||= [[], []])[dc.owner].push(uid);
    if (loc === "hand") view.hand[dc.owner].push(uid);
    if (loc === "gy") view.gy[dc.owner].push(uid);
    const up = faceUp != null ? faceUp : (loc === "gy" || loc === "mz" || loc === "sz" ? old.faceUp || loc === "gy" : false);
    Object.assign(dc.v, { loc, zone, faceUp: loc === "gy" ? true : up, pos, ctrl: ctrl ?? dc.owner });
  }
  const own = (dc) => dc.v.ctrl === 0;

  function handPose(p, i, n) {
    const spacing = Math.min(0.064, 0.5 / Math.max(1, n - 1));
    const k = n > 1 ? i - (n - 1) / 2 : 0;
    return p === 0
      ? { x: k * spacing, y: 0.065 - 0.0012 * k * k, z: 0.395 + 0.0015 * k * k + i * 0.0006, yaw: -k * 0.05, pitch: -HAND_TILT, scale: 1.18 }
      : { x: -k * spacing, y: 0.06, z: -0.352 - i * 0.0006, yaw: 0, pitch: -HAND_TILT, scale: 0.92 };
  }
  function retarget() {
    for (const dc of dcs.values()) {
      const v = dc.v, t = dc.tgt;
      let pose;
      if (v.loc === "hand") {
        const list = view.hand[dc.owner];
        pose = handPose(dc.owner, list.indexOf(dc.uid), list.length);
        t.flip = dc.owner === 0 ? 0 : Math.PI;
      } else if (v.loc === "mz" || v.loc === "sz") {
        const { x, z } = zoneXZ(v.ctrl, v.loc, v.zone);
        const side = v.ctrl === 0 ? 0 : Math.PI;
        pose = { x, y: 0.0016, z, yaw: side + (v.pos === "def" ? (v.ctrl === 0 ? Math.PI / 2 : -Math.PI / 2) : 0), pitch: -Math.PI / 2, scale: 1 };
        t.flip = v.faceUp ? 0 : Math.PI;
      } else if (v.loc === "gy") {
        const list = view.gy[dc.owner];
        const { x, z } = zoneXZ(dc.owner, "gy", 0);
        pose = { x, y: 0.003 + list.indexOf(dc.uid) * 0.00045, z, yaw: dc.owner === 0 ? 0 : Math.PI, pitch: -Math.PI / 2, scale: 1 };
        t.flip = 0;
      } else if (v.loc === "extra") {
        const list = (view.extra && view.extra[dc.owner]) || [];
        const { x, z } = zoneXZ(dc.owner, "extra", 0);
        pose = { x, y: 0.003 + list.indexOf(dc.uid) * 0.00045, z, yaw: dc.owner === 0 ? 0 : Math.PI, pitch: -Math.PI / 2, scale: 1 };
        t.flip = Math.PI;
      } else {                                       // deck
        const { x, z } = zoneXZ(dc.owner, "deck", 0);
        pose = { x, y: 0.003 + view.deck[dc.owner].length * 0.00045, z, yaw: dc.owner === 0 ? 0 : Math.PI, pitch: -Math.PI / 2, scale: 1 };
        t.flip = Math.PI;
      }
      Object.assign(t, pose);
      t.yaw = dc.cur.yaw + wrapPi(t.yaw - dc.cur.yaw);
    }
    setPile(piles["0deck"], view.deck[0].length); setPile(piles["1deck"], view.deck[1].length);
    setPile(piles["0gy"], view.gy[0].length); setPile(piles["1gy"], view.gy[1].length);
    if (piles["0extra"]) setPile(piles["0extra"], (view.extra && view.extra[0].length) || 0);
    if (piles["1extra"]) setPile(piles["1extra"], (view.extra && view.extra[1].length) || 0);
  }
  function snapAll() {
    for (const dc of dcs.values()) { Object.assign(dc.cur, dc.tgt); }
  }

  /** Does the view match the engine's state? If not, fix it (and count it, so tests notice). */
  function syncCheck() {
    let bad = 0;
    const want = viewFromEngineProbe();
    for (const [uid, dc] of dcs) {
      const w = want.get(uid), v = dc.v;
      if (!w || w.loc !== v.loc || (w.loc === "mz" || w.loc === "sz" ? w.zone !== v.zone || w.faceUp !== v.faceUp || (w.loc === "mz" && w.pos !== v.pos) || w.ctrl !== v.ctrl : false)) bad++;
    }
    for (const p of [0, 1]) {
      if (view.hand[p].join() !== s.players[p].hand.join() || view.deck[p].length !== s.players[p].deck.length || ((view.extra && view.extra[p].length) || 0) !== ((s.players[p].extra && s.players[p].extra.length) || 0) || view.gy[p].join() !== s.players[p].gy.join()) bad++;
    }
    if (bad) { self.drift += bad; console.warn("[duel] view drifted from the engine:", bad); }
    view = viewFromEngine();
    retarget();
  }
  function viewFromEngineProbe() {
    const m = new Map();
    for (const p of [0, 1]) {
      const pl = s.players[p];
      pl.deck.forEach((u) => m.set(u, { loc: "deck" })); (pl.extra || []).forEach((u) => m.set(u, { loc: "extra" })); pl.hand.forEach((u) => m.set(u, { loc: "hand" })); pl.gy.forEach((u) => m.set(u, { loc: "gy" }));
      pl.banish.forEach((u) => m.set(u, { loc: "banish" }));
      pl.mz.forEach((u, i) => { if (u != null) m.set(u, { loc: "mz", zone: i, faceUp: s.cards[u].faceUp, pos: s.cards[u].pos, ctrl: p }); });
      pl.sz.forEach((u, i) => { if (u != null) m.set(u, { loc: "sz", zone: i, faceUp: s.cards[u].faceUp, pos: s.cards[u].pos, ctrl: p }); });
    }
    return m;
  }

  // --- panels ---------------------------------------------------------------------------------------------------------
  const lpMine = UI.makePanel(0.13, 0.07, drawLP, { order: 53 }), lpOpp = UI.makePanel(0.13, 0.07, drawLP, { order: 53 });
  lpMine.position.set(-0.278, 0.012, 0.105); lpMine.rotation.x = -1.25;            // (clear of the first monster zone)
  lpOpp.position.set(0.278, 0.012, -0.105); lpOpp.rotation.x = -1.25;
  const lp = [{ mesh: lpMine, shown: 8000, target: 8000, max: 8000, name: "You", color: UI.THEME.gold }, { mesh: lpOpp, shown: 8000, target: 8000, max: 8000, name: "Opponent", color: UI.THEME.pink }];
  const status = UI.makePanel(0.4, 0.05, drawStatus, { order: 53 });
  status.position.set(0, 0.02, -0.305); status.rotation.x = -1.1;
  const prompt = UI.makePanel(0.5, 0.056, UI.drawHint, { order: 53 });
  prompt.position.set(0, 0.03, 0.5); prompt.rotation.x = -1.15;
  const banner = UI.makePanel(0.5, 0.075, UI.drawBanner, { order: 58 });
  banner.position.set(0, 0.2, 0.02); banner.rotation.x = -0.55; banner.visible = false;
  root.add(lpMine, lpOpp, status, prompt, banner);
  // The result screen: what happened in the duel, shown over the mat when it ends.
  const resultPanel = UI.makePanel(0.42, 0.235, drawResult, { order: 58 });
  resultPanel.position.set(0, 0.17, 0.1); resultPanel.rotation.x = -0.8; resultPanel.visible = false;
  root.add(resultPanel);
  // The guided practice duel's coach: one step at a time, moving on when you do what it asks (see js/duel_tutorial.js).
  const coachPanel = UI.makePanel(0.36, 0.17, drawCoach, { order: 57 });
  coachPanel.position.set(-0.52, 0.09, -0.08); coachPanel.rotation.set(-0.75, 0.42, 0, "YXZ"); coachPanel.visible = false;
  root.add(coachPanel);
  let coach = null, coachT = 0;
  const coachShow = () => { const st = coach.steps[coach.i]; coachPanel.userData.redraw({ title: st.title, text: st.text, n: coach.i + 1, total: coach.steps.length, done: !!st.final }); coachPanel.visible = true; coachPanel.scale.setScalar(0.6); coachT = 0; };
  const coachNotify = (n) => {
    if (!coach || !s) return;
    const st = coach.steps[coach.i];
    if (st.final) return;
    let j = -1;
    for (let k = coach.i; k < coach.steps.length - 1; k++) if (coach.steps[k].when(n)) { j = k; break; }     // (a step further on counts too: you got ahead)
    if (j < 0) return;
    coach.i = j + 1; env.sound.ui("pick", 0.7); coachShow();
  };
  const coachHint = () => { if (!coach || !s) return null; const id = coach.steps[coach.i].hint; if (!id) return null; const u = s.players[0].hand.find((x) => s.cards[x].id === id); return u ?? null; };
  let resultT = 0, ms = null;
  const resetMatchStats = () => { ms = { dealt: 0, taken: 0, biggest: 0, destroyedFoe: 0, destroyedMine: 0, summons: 0, spells: 0 }; };
  resetMatchStats();
  let bannerT = 0;
  function showResult(st) { resultPanel.userData.redraw(st); resultPanel.visible = true; resultPanel.scale.setScalar(0.4); resultT = 0; }
  function showBanner(text, color, dur = 1.1, sub = null) { banner.userData.redraw({ text, color, sub }); banner.visible = true; bannerT = dur; banner.material.opacity = 0; }
  let promptKey = "";
  function setPrompt(main, sub = "") {
    const k = main + "|" + sub;
    if (k !== promptKey) { promptKey = k; prompt.userData.redraw({ main, sub }); }
  }
  function redrawLP(i) { const l = lp[i]; l.mesh.userData.redraw({ name: l.name, lp: l.shown, ghost: l.ghost ?? l.shown, max: l.max, color: l.color, active: s && s.turnPlayer === i }); }
  function setStatus() {
    if (!s) return;
    status.userData.redraw({ phase: s.phase, turn: s.turn, mine: s.turnPlayer === 0 });
    redrawLP(0); redrawLP(1);
  }

  // the inspector (left of the mat): a big card in the foil shader, and its text
  const inspect = new THREE.Group();
  inspect.position.set(0.5, 0.075, -0.1); inspect.rotation.set(-0.75, -0.42, 0, "YXZ");
  const inspMat = makeHoloMaterial({ mode: 0 }); inspMat.depthWrite = true;
  const inspCard = new THREE.Mesh(new THREE.PlaneGeometry(BIG.w, BIG.h), inspMat);
  inspCard.position.set(0, 0.1, 0);
  const inspBack = new THREE.Mesh(new THREE.PlaneGeometry(BIG.w, BIG.h), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  inspBack.position.copy(inspCard.position); inspBack.visible = false;
  const inspText = UI.makePanel(0.2, 0.125, drawInspect, { order: 53 });
  inspText.position.set(0, -0.052, 0.002);
  inspect.add(inspCard, inspBack, inspText);
  root.add(inspect);
  let inspUid = null;
  /** What to tell the player about a card: null if it is face-down and not theirs. */
  function cardInfo(uid) {
    const dc = dcs.get(uid);
    if (!dc) return null;
    const def = dc.def, known = dc.v.faceUp || dc.owner === 0 || dc.v.loc === "gy";
    if (!known) return { known: false, dc, name: "Face-down card", line: dc.v.loc === "hand" ? "In the opponent's hand" : "Set by the opponent", stats: "", text: "" };
    const line = def.kind === "monster" ? `${def.attr} · ${def.type} · Level ${def.level}` : `${kindName(def)} · ${def.rarity}`;
    const ec = s.cards[uid];
    const bonus = (cur, base) => (cur === base ? "" : ` (${cur > base ? "+" : ""}${cur - base})`);
    const stats = def.kind === "monster" ? `ATK ${atkOf(ec)}${bonus(atkOf(ec), def.atk)}   DEF ${dfnOf(ec)}${bonus(dfnOf(ec), def.def)}` : "";
    let text = def.kind === "monster" ? (def.effect ? def.text : def.desc || "A Normal Monster.") : def.text;
    if (def.sub === "equip" && ec.equippedTo != null) text = `Equipped to ${CARDS[s.cards[ec.equippedTo].id].name}. ${text}`;
    if (def.kind === "monster" && !def.effect && !def.desc) fetchDesc(def, uid);
    return { known: true, dc, name: def.name, line, stats, text };
  }
  function inspectCard(uid) {
    const info = cardInfo(uid);
    if (!info) return;
    inspUid = uid;
    const { dc } = info, def = dc.def;
    if (!info.known) {
      inspCard.visible = false; inspBack.visible = true; inspBack.material.map = backMat.map; inspBack.material.needsUpdate = true;
      inspText.userData.redraw({ name: info.name, line: info.line, text: "" });
      return;
    }
    inspBack.visible = false; inspCard.visible = true;
    const f = dc.f;
    inspMat.uniforms.uImage.value = holoTex(f);
    inspMat.uniforms.texel.value.set(1 / (f.img.width || 400), 1 / (f.img.height || 583));
    inspMat.uniforms.mode.value = modeOf(def);
    f.mats.add(inspMat);
    inspText.userData.redraw({ name: info.name, line: info.line, stats: info.stats, text: info.text });
  }
  const descCache = new Map();
  function fetchDesc(def, uid) {                       // the real flavour text, from YGOPRODeck
    if (descCache.has(def.id)) return;
    descCache.set(def.id, null);
    fetch(`https://db.ygoprodeck.com/api/v7/cardinfo.php?id=${def.ygo}`).then((r) => r.json()).then((j) => {
      const d = j.data?.[0]?.desc; if (!d) return;
      def.desc = d;
      if (inspUid === uid) inspectCard(uid);
      if (ui.popup === uid) fillPopup(uid);
    }).catch(() => {});
  }

  // the showcase: a big card that appears when something is activated
  const showcase = new THREE.Mesh(new THREE.PlaneGeometry(BIG.w * 1.25, BIG.h * 1.25), makeHoloMaterial({ mode: 0 }));
  showcase.material.depthWrite = true; showcase.renderOrder = 57;
  const showGroup = new THREE.Group();                // the card and, under it, what it does
  showGroup.position.set(0, 0.13, 0.0); showGroup.rotation.x = -0.6; showGroup.visible = false;
  showcase.position.set(0, 0.112, 0);
  const showText = UI.makePanel(0.34, 0.2, drawShowcaseText, { order: 58 });
  showText.position.set(0, -0.112, 0.004);
  showGroup.add(showcase, showText);
  root.add(showGroup);
  let showcaseT = 0, lastShow = null;
  const kindName = (def) => def.kind === "spell" ? ({ quick: "Quick-Play Spell", equip: "Equip Spell", field: "Field Spell" }[def.sub] || "Spell") : def.sub === "continuous" ? "Continuous Trap" : "Trap";
  const KIND = { spell: "Spell", trap: "Trap", monster: "Monster effect" };
  function showShowcase(dc, dur = 1.0, p = null, verb = "activates") {
    const f = dc.f, m = showcase.material;
    m.uniforms.uImage.value = holoTex(f); m.uniforms.mode.value = modeOf(dc.def);
    m.uniforms.texel.value.set(1 / (f.img.width || 400), 1 / (f.img.height || 583));
    f.mats.add(m);
    showGroup.visible = true; showcaseT = dur; showGroup.scale.setScalar(0.3); showcase.material.opacity = 0;
    if (p != null) {
      const sub = dc.def.kind === "monster" ? "Monster effect" : kindName(dc.def);
      showText.userData.redraw({ who: `${p === 0 ? "You" : "Opponent"} ${verb}`, name: dc.def.name, line: sub, text: dc.def.text || "", color: p === 0 ? UI.THEME.gold : UI.THEME.pink });
      showText.visible = true;
    } else showText.visible = false;
  }
  // Holds the showcase long enough to read (longer for the opponent's cards and for long text); Continue skips ahead.
  let holding = false, skipHold = false;
  async function holdShowcase(dc, p, verb = "activates") {
    lastShow = { uid: dc.uid, p, verb };
    showShowcase(dc, 999, p, verb);
    const sec = Math.min(5.5, (p === 1 ? 2.2 : 1.3) + (dc.def.text || "").length / 45);
    skipHold = false; holding = true; refreshUI();
    let t = 0;
    while (!skipHold && t < sec) { await sleep(0.1); t += 0.1; }
    holding = false; showcaseT = 0.15; refreshUI();
  }

  // --- the card popup: tap a card and it comes up big, with what it does and what you can do with it ------------------------
  const cardPop = new THREE.Group();
  cardPop.visible = false; cardPop.scale.setScalar(0.01);
  const POP_W = 0.15, POP_H = POP_W * CARD.h / CARD.w;
  const popMat = makeHoloMaterial({ mode: 0 }); popMat.depthWrite = true;
  const popCard = new THREE.Mesh(new THREE.PlaneGeometry(POP_W, POP_H), popMat);
  popCard.position.set(-0.14, 0, 0); popCard.renderOrder = 59;
  const popBack = new THREE.Mesh(new THREE.PlaneGeometry(POP_W, POP_H), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: true }));
  popBack.position.copy(popCard.position); popBack.visible = false; popBack.renderOrder = 59;
  const popGlow = makeSoftGlow(POP_W * 1.45, POP_H * 1.3, 0xffd970);
  popGlow.position.set(-0.14, 0, -0.003); popGlow.visible = true; popGlow.material.opacity = 0.7; popGlow.renderOrder = 58;
  const popText = UI.makePanel(0.27, 0.17, drawShowcaseText, { order: 59 });
  popText.position.set(0.12, POP_H / 2 - 0.085, 0.002);
  cardPop.add(popGlow, popCard, popBack, popText);
  const popBtns = [];
  for (let i = 0; i < 6; i++) {
    const b = UI.makeButton({ w: 0.27, h: 0.042, draw: UI.drawPill, state: { text: "", tone: "glass" }, onPress: () => {} });
    b.group.position.set(0.12, POP_H / 2 - 0.17 - 0.03 - i * 0.049, 0.004); b.show(false);
    b.face.renderOrder = 61; b.halo.renderOrder = 60;                               // above every other panel
    cardPop.add(b.group); popBtns.push(b);
  }
  root.add(cardPop);
  function fillPopup(uid) {
    const info = cardInfo(uid);
    if (!info) return;
    const { dc } = info, def = dc.def;
    if (!info.known) {
      popCard.visible = false; popBack.visible = true; popBack.material.map = backMat.map; popBack.material.needsUpdate = true;
      popGlow.material.color.set(0x9a8cff);
    } else {
      popBack.visible = false; popCard.visible = true;
      popMat.uniforms.uImage.value = holoTex(dc.f);
      popMat.uniforms.texel.value.set(1 / (dc.f.img.width || 400), 1 / (dc.f.img.height || 583));
      popMat.uniforms.mode.value = modeOf(def);
      dc.f.mats.add(popMat);
      popGlow.material.color.set(UI.THEME.rarity[P.tierOf(def.rarity || "Common")] || "#ffffff");
    }
    const mine = dc.v.ctrl === 0 || dc.owner === 0;
    const where = dc.v.loc === "hand" ? (dc.owner === 0 ? "In your hand" : "In the opponent's hand") : dc.v.loc === "gy" ? "In the Graveyard"
      : dc.v.loc === "mz" ? (dc.v.ctrl === 0 ? "Your monster" : "Opponent's monster") : dc.v.loc === "sz" ? (dc.v.ctrl === 0 ? "Your Spell/Trap" : "Opponent's Spell/Trap") : "";
    popText.userData.redraw({ who: where, name: info.name, line: info.line, stats: info.stats, text: info.text, color: mine ? UI.THEME.gold : UI.THEME.pink });
  }
  function openPopup(uid) { ui.popup = uid; fillPopup(uid); cardPop.userData.fresh = true; }
  function closePopup() { ui.popup = null; ui.sel = null; refreshUI(); }

  // --- the command bar (right of the mat) ----------------------------------------------------------------------------
  const bar = new THREE.Group();
  bar.position.set(0.33, 0.03, 0.46); bar.rotation.set(-1.15, -0.2, 0, "YXZ");
  root.add(bar);
  const btns = [];
  for (let i = 0; i < 9; i++) {
    const b = UI.makeButton({ w: 0.2, h: 0.052, draw: UI.drawPill, state: { text: "", tone: "glass" }, onPress: () => {} });
    b.group.position.set(0, i * 0.06, 0); b.show(false);
    bar.add(b.group); btns.push(b);
  }
  function makeMenu(n, w, h, step) {
    const group = new THREE.Group();
    root.add(group);
    const list = [];
    for (let i = 0; i < n; i++) {
      const b = UI.makeButton({ w, h, draw: UI.drawPill, state: { text: "", tone: "glass" }, onPress: () => {} });
      b.group.position.set(0, i * step, 0); b.show(false);
      group.add(b.group); list.push(b);
    }
    return { group, btns: list, step };
  }
  const cardMenu = makeMenu(6, 0.13, 0.036, 0.041);       // opens on the card you tapped
  const centerMenu = makeMenu(9, 0.22, 0.046, 0.052);    // decisions: respond or pass, continue, rematch
  const centerTitle = UI.makePanel(0.36, 0.056, UI.drawHint, { order: 54 });
  centerTitle.visible = false; centerMenu.group.add(centerTitle);
  let centerCount = 0;
  function fillButtons(list, items) {
    list.forEach((b, i) => {
      const it = items[i];
      if (!it) { b.show(false); return; }
      if (b.st.text !== it.text || b.st.tone !== (it.tone || "glass") || b.st.icon !== it.icon) b.set({ text: it.text, tone: it.tone || "glass", icon: it.icon });
      b.onPress = () => it.run();
      b.show(true);
    });
  }
  /** Items say where they belong: `where` is "bar" (phases), "card" (next to the selected card) or "center" (a decision). */
  function setButtons(items, head = null) {
    const by = { bar: [], card: [], center: [], popup: [] };
    for (const it of items) (by[it.where] || by.bar).push(it);
    fillButtons(btns, by.bar); fillButtons(cardMenu.btns, by.card); fillButtons(centerMenu.btns, by.center); fillButtons(popBtns, by.popup);
    centerCount = by.center.length;
    if (head && centerCount) { centerTitle.userData.redraw({ main: head[0], sub: head[1] }); centerTitle.visible = true; } else centerTitle.visible = false;
  }
  const allButtons = () => [...btns, ...cardMenu.btns, ...centerMenu.btns, ...popBtns, ...Object.values(sysBtns)];

  // --- always-there buttons (left of the mat): Menu, Speed, Last move; Menu opens Finger tap, Sound, Move mat, Exit -------------------------------------------------
  const sys = new THREE.Group();
  sys.position.set(-0.46, 0.03, 0.35); sys.rotation.set(-1.15, 0.32, 0, "YXZ");
  root.add(sys);
  let exitArmed = 0;
  let menuOpen = false;
  const sysBtns = {
    menu: UI.makeButton({ w: 0.15, h: 0.04, draw: UI.drawPill, state: { text: "Menu", icon: "hand", tone: "glass" }, onPress: () => { menuOpen = !menuOpen; env.sound.ui("click"); } }),
    move: UI.makeButton({ w: 0.15, h: 0.04, draw: UI.drawPill, state: { text: "Move mat", icon: "recenter", tone: "glass" }, onPress: () => { menuOpen = false; self.beginMove(); } }),
    sound: UI.makeButton({ w: 0.15, h: 0.04, draw: UI.drawPill, state: { text: "Sound", icon: "sound", tone: "glass" }, onPress: () => env.toggleSound() }),
    last: UI.makeButton({ w: 0.15, h: 0.04, draw: UI.drawPill, state: { text: "Last move", icon: "undo", tone: "glass" }, onPress: () => {
      if (!lastShow || holding || !s) return;
      const dc = dcs.get(lastShow.uid);
      if (dc) holdShowcase(dc, lastShow.p, lastShow.verb);
    } }),
    poke: UI.makeButton({ w: 0.15, h: 0.04, draw: UI.drawPill, state: { text: "Finger tap: On", icon: "hand", tone: "glass" }, onPress: () => { env.togglePoke(); env.sound.ui("click"); } }),
    music: UI.makeButton({ w: 0.15, h: 0.04, draw: UI.drawPill, state: { text: "Music: Off", icon: "sound", tone: "glass" }, onPress: () => { const on = env.toggleMusic(); if (on) env.sound.startMusic(); else env.sound.stopMusic(); env.sound.ui("click"); } }),
    speed: UI.makeButton({ w: 0.15, h: 0.04, draw: UI.drawPill, state: { text: "Speed ×1", icon: "skip", tone: "glass" }, onPress: () => { fast = !fast; env.sound.ui("click"); } }),
    exit: UI.makeButton({ w: 0.15, h: 0.04, draw: UI.drawPill, state: { text: "Exit", icon: "exit", tone: "glass" }, onPress: () => {
      if (env.now() < exitArmed) { exitArmed = 0; menuOpen = false; env.leave(); } else { exitArmed = env.now() + 3.5; env.sound.ui("warn"); } } }),
  };
  Object.values(sysBtns).forEach((b, i) => { b.group.position.set(0, i * 0.046, 0); sys.add(b.group); });

  // --- effects ----------------------------------------------------------------------------------------------------------
  const fxList = [];
  function flash(pos, color = 0xffe6a0, size = 0.16, dur = 0.45) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: UI.glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    m.position.copy(pos); m.scale.setScalar(size * 0.4); m.renderOrder = 60;
    root.add(m); fxList.push({ m, age: 0, dur, size, kind: "flash" });
  }
  function burst(pos, { count = 40, speed = 0.35, color = 0xffd970, life = 0.9, size = 0.01, gravity = 0.4 } = {}) {
    const arr = new Float32Array(count * 3), vel = [];
    for (let i = 0; i < count; i++) {
      arr.set([pos.x, pos.y, pos.z], i * 3);
      const a = Math.random() * 6.283, e = Math.random() * 1.2, sp = speed * (0.3 + Math.random());
      vel.push(new THREE.Vector3(Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 0.12, Math.sin(a) * Math.cos(e) * sp));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: UI.glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    pts.frustumCulled = false; pts.renderOrder = 60;
    root.add(pts); fxList.push({ m: pts, vel, arr, age: 0, dur: life, gravity, kind: "burst" });
  }
  // Rings, light beams and slashes (additive, flat on the mat or billboarded).
  const ATTR_COLOR = { LIGHT: 0xfff0b0, DARK: 0xb070ff, FIRE: 0xff7a3a, WATER: 0x4aa8ff, EARTH: 0xd2a35c, WIND: 0x6fe0a0, DIVINE: 0xffd24a };
  const attrColor = (def) => ATTR_COLOR[def?.attr] || 0xffe6a0;
  const fxTex = {};
  function tex(name, w, h, paint) {
    if (fxTex[name]) return fxTex[name];
    const c = document.createElement("canvas"); c.width = w; c.height = h; paint(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (fxTex[name] = t);
  }
  const fxRingTex = () => tex("ring", 256, 256, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 70, w / 2, h / 2, 126);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.7, "rgba(255,255,255,0.95)"); g.addColorStop(0.86, "rgba(255,255,255,0.3)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
  const beamTex = () => tex("beam", 64, 256, (x, w, h) => {
    const v = x.createLinearGradient(0, h, 0, 0); v.addColorStop(0, "rgba(255,255,255,1)"); v.addColorStop(0.6, "rgba(255,255,255,0.35)"); v.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = v; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "destination-in";
    const hz = x.createLinearGradient(0, 0, w, 0); hz.addColorStop(0, "rgba(0,0,0,0)"); hz.addColorStop(0.5, "rgba(0,0,0,1)"); hz.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = hz; x.fillRect(0, 0, w, h);
  });
  const slashTex = () => tex("slash", 256, 48, (x, w, h) => {
    const v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(0, "rgba(255,255,255,0)"); v.addColorStop(0.5, "rgba(255,255,255,1)"); v.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = v; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "destination-in";
    const hz = x.createLinearGradient(0, 0, w, 0); hz.addColorStop(0, "rgba(0,0,0,0)"); hz.addColorStop(0.25, "rgba(0,0,0,1)"); hz.addColorStop(0.8, "rgba(0,0,0,1)"); hz.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = hz; x.fillRect(0, 0, w, h);
  });
  const addMat = (map, color) => ({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
  function shockRing(pos, color = 0xffe6a0, size = 0.2, dur = 0.6) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(addMat(fxRingTex(), color)));
    m.rotation.x = -Math.PI / 2; m.position.set(pos.x, pos.y + 0.004, pos.z); m.scale.setScalar(size * 0.15); m.renderOrder = 58;
    root.add(m); fxList.push({ m, age: 0, dur, size, kind: "ring" });
  }
  function beam(pos, color = 0xffe6a0, w = 0.06, h = 0.24, dur = 0.7) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial(addMat(beamTex(), color)));
    m.center.set(0.5, 0); m.position.copy(pos); m.scale.set(w, 0.01, 1); m.renderOrder = 59;
    root.add(m); fxList.push({ m, age: 0, dur, w, h, kind: "beam" });
  }
  function slash(from, to, color = 0xff9060, dur = 0.3) {
    const dx = to.x - from.x, dz = to.z - from.z, len = Math.hypot(dx, dz) || 0.05;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(addMat(slashTex(), color)));
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(-dz, dx);
    m.position.set((from.x + to.x) / 2, Math.max(from.y, to.y) + 0.02, (from.z + to.z) / 2); m.renderOrder = 59;
    root.add(m); fxList.push({ m, age: 0, dur, len, kind: "slash" });
  }
  // A red wash at the edges of your view when you take a big hit (head-locked: it follows where you look).
  const hitMat = new THREE.MeshBasicMaterial({ map: tex("vignette", 256, 256, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, w * 0.14, w / 2, h / 2, w * 0.38);
    g.addColorStop(0, "rgba(255,40,50,0)"); g.addColorStop(0.55, "rgba(255,30,45,0.4)"); g.addColorStop(1, "rgba(255,20,40,0.95)");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }), transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const hitFx = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), hitMat);
  hitFx.renderOrder = 200; hitFx.visible = false; hitFx.frustumCulled = false;
  if (env.camera) { env.camera.add(hitFx); hitFx.position.set(0, 0, -0.28); } else env.scene.add(hitFx);
  let hitK = 0;
  const hitFlash = (k) => { hitK = Math.max(hitK, Math.min(1, k)); };
  function updateHit(dt) {
    hitK = Math.max(0, hitK - dt * 1.4);
    hitFx.visible = hitK > 0.01; hitMat.opacity = hitK;
  }
  const shakes = [];
  function shake(obj, amp = 0.006, dur = 0.45) { shakes.push({ obj, base: obj.position.clone(), age: 0, dur, amp }); }
  /** The ring + light column every summon gets, tinted by the card's attribute (stronger for big monsters). */
  function summonFx(def, pos, big = false, color = attrColor(def)) {
    shockRing(pos, color, big ? 0.34 : 0.22, big ? 0.8 : 0.55);
    beam(pos, color, big ? 0.075 : 0.05, big ? 0.34 : 0.2, big ? 0.9 : 0.6);
    if (big) shockRing(pos, 0xffffff, 0.22, 0.5);
  }
  function popup(text, pos, color) {                  // a floating number
    const m = UI.makePanel(0.1, 0.04, UI.drawBanner, { order: 59 });
    m.userData.redraw({ text, color });
    m.position.copy(pos); m.rotation.x = -0.6;
    root.add(m); fxList.push({ m, age: 0, dur: 1.3, kind: "pop", y0: pos.y });
  }
  function updateFx(dt) {
    for (let i = shakes.length - 1; i >= 0; i--) {
      const h = shakes[i]; h.age += dt;
      const k = clamp01(h.age / h.dur), a = h.amp * (1 - k);
      h.obj.position.set(h.base.x + Math.sin(h.age * 70) * a, h.base.y + Math.cos(h.age * 90) * a * 0.6, h.base.z);
      if (k >= 1) { h.obj.position.copy(h.base); shakes.splice(i, 1); }
    }
    for (let i = fxList.length - 1; i >= 0; i--) {
      const e = fxList[i];
      e.age += dt;
      const k = clamp01(e.age / e.dur);
      if (e.kind === "ring") { const ek = 1 - Math.pow(1 - k, 3); e.m.scale.setScalar(e.size * (0.15 + 0.85 * ek)); e.m.material.opacity = Math.pow(1 - k, 1.5) * 0.95; }
      else if (e.kind === "beam") { const ek = 1 - Math.pow(1 - clamp01(k * 3), 2); e.m.scale.set(e.w * (1 - 0.5 * k), e.h * ek, 1); e.m.material.opacity = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65; }
      else if (e.kind === "slash") { e.m.scale.set(e.len * (0.4 + 0.8 * clamp01(k * 2.5)), 0.03 * (1 - k * 0.6), 1); e.m.material.opacity = k < 0.3 ? 1 : 1 - (k - 0.3) / 0.7; }
      else if (e.kind === "flash") { e.m.scale.setScalar(e.size * (0.4 + 0.9 * k)); e.m.material.opacity = (1 - k) * (1 - k); }
      else if (e.kind === "burst") {
        e.vel.forEach((v, j) => { v.y -= e.gravity * dt; e.arr[j * 3] += v.x * dt; e.arr[j * 3 + 1] += v.y * dt; e.arr[j * 3 + 2] += v.z * dt; });
        e.m.geometry.attributes.position.needsUpdate = true; e.m.material.opacity = 1 - k;
      } else { e.m.position.y = e.y0 + 0.05 * k; e.m.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3; }
      if (k >= 1) { root.remove(e.m); UI.disposeTree(e.m); e.m.material?.dispose?.(); fxList.splice(i, 1); }
    }
  }

  // --- time: sleep() resolves on the scene's clock (so a slow frame rate slows the duel, not skips it) ------------------
  const sleepers = [];
  const STOPPED = Symbol("stopped");                  // thrown out of any animation still running when the duel is stopped
  const sleep = (sec) => {
    const tok = runToken;
    return new Promise((res) => sleepers.push({ t: sec / (SPEED0 * (fast ? 2 : 1)), res })).then(() => { if (tok !== runToken) throw STOPPED; });
  };
  let runToken = 0;

  // --- positions of things in the world, for effects --------------------------------------------------------------------
  const cardPos = (dc) => new THREE.Vector3(dc.cur.x, dc.cur.y + 0.012, dc.cur.z);
  const zonePos = (owner, kind, i) => { const { x, z } = zoneXZ(owner, kind, i); return new THREE.Vector3(x, 0.012, z); };
  const sfx = (name, vol = 0.8, rate = 1) => env.sound.play(name, vol, rate);
  // Signature looks for famous cards, attack styles and the card shatter (js/duel_fxkit.js, js/duel_cardfx.js)
  const kit = createFxKit({ root, camera: env.camera, CARD, plainTex });
  const lastTargets = new Map();
  let lastAttackUid = null, lastSummonUid = null;
  const zv = (owner, kind, i = 0) => { const { x, z } = zoneXZ(owner, kind, i); return new THREE.Vector3(x, 0.02, z); };
  const cardFx = createCardFx({
    kit, flash, burst, ring: shockRing, slash, sleep, sfx, env, cardPos, zonePos,
    field: (p, kind) => [...dcs.values()].filter((d) => d.v.loc === kind && d.v.ctrl === p),
    handPos: (p) => new THREE.Vector3(0, 0.07, p === 0 ? 0.4 : -0.35), deckPos: (p) => zv(p, "deck"), gyPos: (p) => zv(p, "gy"),
    lpPos: (p) => new THREE.Vector3(p === 0 ? -0.278 : 0.278, 0.06, p === 0 ? 0.105 : -0.105),
    targetOf: (u) => lastTargets.get(u), dc: (u) => dcs.get(u), lastAttacker: () => dcs.get(lastAttackUid), lastSummoned: () => dcs.get(lastSummonUid),
  });
  const safely = async (fn) => { try { await fn(); } catch (e) { if (e === STOPPED) throw e; console.warn("[fx]", (e && e.stack) || e); } };

  // --- playing the engine's events --------------------------------------------------------------------------------------
  const nm = (uid) => CARDS[s.cards[uid].id].name;
  async function playEvents(events, token) {
    for (const ev of events) {
      self.stats.events++;
      await playEvent(ev);
      if (token !== runToken) return;
    }
    for (const dc of dcs.values()) { dc.offT.set(0, 0, 0); dc.aim = false; }
    syncCheck();
    setStatus();
  }
  async function playEvent(ev) {
    switch (ev.t) {
      case "turn":
        if (ev.p === 1) recentAI = [];
        setStatus();
        showBanner(ev.p === 0 ? "YOUR TURN" : "OPPONENT'S TURN", ev.p === 0 ? UI.THEME.gold : UI.THEME.pink, 1.1, `TURN ${ev.turn}`);
        turnOwner = ev.p; if (coach) coachNotify({ type: "turn", p: ev.p, turn: ev.turn }); shockRing(new THREE.Vector3(0, 0.01, 0), ev.p === 0 ? 0xffcd50 : 0xff78dc, 0.9, 1.0); kit.wash(ev.p === 0 ? 0xffcd50 : 0xff78dc, 0.1, 2.2);
        env.sound.synth(ev.p === 0 ? "turn" : "turnFoe", 0.8);
        await sleep(0.85); break;
      case "phase":
        if (s) { status.userData.redraw({ phase: ev.phase, turn: s.turn, mine: ev.p === 0 }); }
        if (ev.phase === "battle") {
          showBanner("BATTLE PHASE", UI.THEME.red, 0.9); env.sound.synth("battle", 0.8);
          kit.ribbon(new THREE.Vector3(-0.32, 0.03, 0.14), new THREE.Vector3(0.32, 0.03, -0.14), { color: 0xff6070, width: 0.03, dur: 0.7, grow: 0.25, pulse: false });
          kit.ribbon(new THREE.Vector3(0.32, 0.03, 0.14), new THREE.Vector3(-0.32, 0.03, -0.14), { color: 0xff6070, width: 0.03, dur: 0.7, grow: 0.25, pulse: false });
          kit.wash(0xff4050, 0.12, 2.4); await sleep(0.55);
        } else if (ev.p === 0 && (ev.phase === "main2" || ev.phase === "end")) { showBanner(ev.phase === "main2" ? "MAIN PHASE 2" : "END PHASE", ev.phase === "main2" ? UI.THEME.blue : UI.THEME.dim, 0.6); await sleep(0.3); }
        else await sleep(0.04);
        break;
      case "draw": {
        vMove(ev.uid, "hand", -1, { faceUp: false }); retarget(); dcs.get(ev.uid).boost = 0.07;
        env.sound.ui("hover", 0.5);
        await sleep(0.2); break;
      }
      case "summon": {
        for (const t of ev.tributes || []) { /* tributes already left via toGy */ }
        vMove(ev.uid, "mz", ev.zone, { faceUp: true, pos: ev.pos, ctrl: ev.p }); retarget();
        lastSummonUid = ev.uid; if (ev.p === 0) ms.summons++; { const d0 = dcs.get(ev.uid); d0.cur.scale *= 1.3; d0.boost = 0.09; }
        sfx("flip", 0.6, 0.8); env.sound.ui("place"); env.sound.synth(dcs.get(ev.uid).def.atk >= 2000 ? "summon" : "thud", dcs.get(ev.uid).def.atk >= 2000 ? 0.8 : 0.35);
        say(`${ev.p === 0 ? "You summon" : "Opponent summons"} ${dcs.get(ev.uid).def.name}`, ev.p);
        await sleep(0.28);
        const dc = dcs.get(ev.uid), pos = zonePos(ev.p, "mz", ev.zone);
        flash(pos, attrColor(dc.def), 0.17, 0.5); summonFx(dc.def, pos, dc.def.atk >= 2000);
        if (dc.def.atk >= 2000) { burst(pos, { count: 36, color: 0xffd970 }); env.pulse(0.3, 30); }
        await sleep(0.3); break;
      }
      case "fusionSummon": {
        vMove(ev.uid, "mz", ev.zone, { faceUp: true, pos: ev.pos, ctrl: ev.p }); retarget();
        sfx("shimmer", 0.6, 1.2); env.sound.ui("place");
        say(`${ev.p === 0 ? "You Fusion Summon" : "Opponent Fusion Summons"} ${dcs.get(ev.uid).def.name}!`, ev.p);
        await sleep(0.35);
        const dc = dcs.get(ev.uid), pos = zonePos(ev.p, "mz", ev.zone);
        flash(pos, 0xdf88ff, 0.25, 0.7); summonFx(dc.def, pos, true, 0xdf88ff);
        burst(pos, { count: 42, color: 0xdf88ff, speed: 0.35 }); env.pulse(0.4, 40);
        await sleep(0.35); break;
      }
      case "ritualSummon": {
        vMove(ev.uid, "mz", ev.zone, { faceUp: true, pos: ev.pos, ctrl: ev.p }); retarget();
        sfx("shimmer", 0.6, 1.2); env.sound.ui("place");
        say(`${ev.p === 0 ? "You Ritual Summon" : "Opponent Ritual Summons"} ${dcs.get(ev.uid).def.name}!`, ev.p);
        await sleep(0.35);
        const dc = dcs.get(ev.uid), pos = zonePos(ev.p, "mz", ev.zone);
        flash(pos, 0x3498db, 0.25, 0.7); summonFx(dc.def, pos, true, 0x3498db);
        burst(pos, { count: 42, color: 0x3498db, speed: 0.35 }); env.pulse(0.4, 40);
        await sleep(0.35); break;
      }
      case "synchroSummon": {
        vMove(ev.uid, "mz", ev.zone, { faceUp: true, pos: ev.pos || "atk", ctrl: ev.p }); retarget();
        sfx("shimmer", 0.6, 1.3); env.sound.ui("place");
        say(`${ev.p === 0 ? "You Synchro Summon" : "Opponent Synchro Summons"} ${dcs.get(ev.uid).def.name}!`, ev.p);
        await sleep(0.35);
        const dc = dcs.get(ev.uid), pos = zonePos(ev.p, "mz", ev.zone);
        flash(pos, 0xffffff, 0.28, 0.7); summonFx(dc.def, pos, true, 0xf5f6fa);
        burst(pos, { count: 48, color: 0xf5f6fa, speed: 0.38 }); env.pulse(0.4, 40);
        await sleep(0.35); break;
      }
      case "set":
        vMove(ev.uid, "mz", ev.zone, { faceUp: false, pos: "def", ctrl: ev.p }); retarget();
        sfx("flip", 0.5, 1.1); env.sound.ui("place"); say(`${ev.p === 0 ? "You set" : "Opponent sets"} a monster`, ev.p); await sleep(0.5); break;
      case "setST":
        vMove(ev.uid, "sz", ev.zone, { faceUp: false, ctrl: ev.p }); retarget();
        sfx("flip", 0.5, 1.2); env.sound.ui("place"); say(`${ev.p === 0 ? "You set" : "Opponent sets"} a card`, ev.p); await sleep(0.45); break;
      case "flip": {
        const dc = dcs.get(ev.uid);
        Object.assign(dc.v, { faceUp: true, pos: ev.kind === "flipSummon" ? "atk" : dc.v.pos }); retarget();
        sfx("flip", 0.7); flash(cardPos(dc), 0xaad8ff, 0.14, 0.4);
        await sleep(0.45); break;
      }
      case "changePos": {
        const dc = dcs.get(ev.uid); dc.v.pos = ev.pos; retarget(); dc.boost = 0.04; dc.cur.scale *= 1.08; shockRing(cardPos(dc), 0xcfd8ff, 0.16, 0.4); sfx("flip", 0.4, 1.3); await sleep(0.4); break;
      }
      case "activate": {
        const dc = dcs.get(ev.uid); lastTargets.set(ev.uid, ev.target);
        if (dc.v.loc === "hand") vMove(ev.uid, "sz", ev.zone, { faceUp: true, ctrl: ev.p }); else Object.assign(dc.v, { faceUp: true });
        retarget();
        sfx("shimmer", 0.5, 1.2);
        flash(cardPos(dc), 0xc8a8ff, 0.2, 0.7);
        lastSource = dc.def.name;
        say(`${ev.p === 0 ? "You activate" : "Opponent activates"} ${dc.def.name}`, ev.p);
        await holdShowcase(dc, ev.p); break;
      }
      case "resolve": {
        const dc = dcs.get(ev.uid);
        flash(cardPos(dc), 0xffffff, 0.22, 0.5); sfx("twinkle", 0.35, 1.1);
        if (cardFx.has(dc.def.id)) await safely(() => cardFx.SPELLS[dc.def.id](dc, ev)); else await sleep(0.3);
        break;
      }
      case "attack": {
        const a = dcs.get(ev.uid); lastAttackUid = ev.uid;
        const t = ev.target != null ? cardPos(dcs.get(ev.target)) : zonePos(1 - a.v.ctrl, "mz", 2).setZ(a.v.ctrl === 0 ? -0.12 : 0.12);
        a.aim = true; a.glowColor.set(0xff6070); a.glowT = 1;
        a.offT.copy(t).sub(cardPos(a)).multiplyScalar(0.12); a.offT.y += 0.03;
        lastSource = `${nm(ev.uid)}'s attack`;
        say(`${nm(ev.uid)} attacks ${ev.target != null ? nm(ev.target) : "directly"}`, a.v.ctrl);
        sfx("whoosh", 0.5, 1.1); env.pulse(0.2, 25);
        await sleep(0.55); break;
      }
      case "battle": case "directAttack": {
        const a = dcs.get(ev.uid ?? ev.attacker), tuid = ev.target;
        const t = tuid != null ? cardPos(dcs.get(tuid)) : zonePos(1 - a.v.ctrl, "mz", 2).setZ(a.v.ctrl === 0 ? -0.1 : 0.1);
        const from = cardPos(a);
        a.offT.copy(t).sub(cardPos(a)).multiplyScalar(0.85); a.offT.y += 0.02;
        sfx("whoosh", 0.7, 1.4);
        await sleep(0.2);
        safely(() => cardFx.attack(a, from, t)); shockRing(t, 0xff9060, 0.2, 0.4);
        flash(t, 0xff9060, 0.22, 0.5); burst(t, { count: 30, color: 0xffa070, speed: 0.3 }); sfx("rip", 0.45, 1.6); env.pulse(0.6, 60);
        await sleep(0.12);
        a.offT.set(0, 0, 0); a.aim = false; a.glowT = 0;
        await sleep(0.15); break;
      }
      case "attackNegated": {
        const a = dcs.get(ev.uid); a.offT.set(0, 0, 0); a.aim = false; a.glowT = 0; sfx("shimmer", 0.4, 0.7);
        say("The attack was negated"); await sleep(0.4); break;
      }
      case "coin": {
        sfx("shimmer", 0.35, ev.heads ? 1.5 : 1.0);
        say(`Coin toss${ev.label ? " (" + ev.label + ")" : ""}: ${ev.heads ? "heads" : "tails"}`, ev.p);
        showBanner(ev.heads ? "HEADS" : "TAILS", ev.heads ? UI.THEME.gold : UI.THEME.blue, 0.7);
        await sleep(0.7); break;
      }
      case "toGy": {
        const dc = dcs.get(ev.uid);
        if (ev.reason === "equip") flash(cardPos(dc), 0xffd970, 0.14, 0.4);
        if (ev.reason === "battle" || ev.reason === "destroy" || ev.reason === "noZone") {
          const at = cardPos(dc);
          say(`${dc.def.name} is destroyed`);
          if (dc.v.ctrl === 0) ms.destroyedMine++; else ms.destroyedFoe++;
          flash(at, 0xff7040, 0.2, 0.55); burst(at, { count: 36, color: 0xff9050 }); shockRing(at, 0xff6030, 0.26, 0.5);
          burst(at, { count: 18, color: attrColor(dc.def), speed: 0.5, size: 0.006, life: 0.7 }); sfx("rip", 0.5, 1.2);
          if (dc.v.faceUp === false) { dc.v.faceUp = true; retarget(); await sleep(0.2); }
          if ((dc.v.loc === "mz" || dc.v.loc === "sz") && kit.shatter(dc)) { dc.hideT = 0.45; env.sound.synth("shatter", 0.9); }
          await sleep(0.2);
        }
        vMove(ev.uid, "gy"); retarget();
        await sleep(ev.reason === "tribute" ? 0.3 : 0.4); break;
      }
      case "damage": case "heal": {
        const i = ev.p, l = lp[i];
        if (ev.t === "damage") { if (i === 1) { ms.dealt += ev.amount; ms.biggest = Math.max(ms.biggest, ev.amount); } else ms.taken += ev.amount; }
        l.target = ev.lp;
        const at = new THREE.Vector3(i === 0 ? -0.278 : 0.278, 0.06, i === 0 ? 0.105 : -0.105);
        popup((ev.t === "damage" ? "-" : "+") + ev.amount, at, ev.t === "damage" ? UI.THEME.red : UI.THEME.mint);
        say(`${lastSource ? lastSource + ": " : ""}${i === 0 ? "you" : "the opponent"} ${ev.t === "damage" ? "take" + (i === 0 ? "" : "s") : "gain" + (i === 0 ? "" : "s")} ${ev.amount} ${ev.t === "damage" ? "damage" : "Life Points"}`, ev.p);
        if (ev.t === "damage") {
          sfx("buildup", 0.25, 2.2); env.pulse(0.5, 80); env.sound.ui("hit");
          const big = ev.amount >= 1500;
          if (i === 0 && ev.amount >= 1000) hitFlash(0.35 + ev.amount / 5000);
          shake(l.mesh, big ? 0.012 : 0.006, big ? 0.7 : 0.45); shockRing(at.clone().setY(0.012), UI.THEME.red, big ? 0.3 : 0.18, 0.6); flash(at, 0xff3040, big ? 0.3 : 0.18, 0.5);
          if (big) burst(at, { count: 30, color: 0xff6070, speed: 0.3 });
        } else { sfx("twinkle", 0.5, 1.3); shockRing(at.clone().setY(0.012), UI.THEME.mint, 0.2, 0.7); beam(at.clone().setY(0.012), UI.THEME.mint, 0.04, 0.12, 0.7); }
        await sleep(1.1); break;
      }
      case "effect": {
        const dc = dcs.get(ev.uid);
        flash(cardPos(dc), 0xc8a8ff, 0.2, 0.7); sfx("shimmer", 0.5, 1.2);
        lastSource = dc.def.name;
        say(`${ev.p === 0 ? "Your" : "Opponent's"} ${dc.def.name} activates its effect`, ev.p);
        if (ev.target != null) flash(cardPos(dcs.get(ev.target)), 0xff9ad0, 0.18, 0.9);
        await holdShowcase(dc, ev.p, "triggers"); break;
      }
      case "equip": {
        const t = dcs.get(ev.target), at = cardPos(t);
        flash(at, 0xffd970, 0.2, 0.6); burst(at, { count: 24, color: 0xffd970, speed: 0.25 }); sfx("twinkle", 0.5, 1.5); env.sound.ui("pick", 0.6);
        kit.ribbon(cardPos(dcs.get(ev.uid)), at, { color: 0xffd970, width: 0.022, dur: 0.7, grow: 0.2 }); shockRing(at, 0xffd970, 0.22, 0.6);
        say(`${dcs.get(ev.uid).def.name} equipped to ${t.def.name}`);
        await sleep(0.6); break;
      }
      case "control": {
        const dc = dcs.get(ev.uid);
        vMove(ev.uid, "mz", ev.zone, { faceUp: dc.v.faceUp, pos: dc.v.pos, ctrl: ev.p }); retarget();
        sfx("whoosh", 0.5, 0.8); flash(zonePos(ev.p, "mz", ev.zone), 0xff78dc, 0.2, 0.6);
        say(`${ev.p === 0 ? "You take" : "Opponent takes"} control of ${dc.def.name}`, ev.p);
        await sleep(0.7); break;
      }
      case "toHand": {
        const dc = dcs.get(ev.uid);
        flash(cardPos(dc), 0xaad8ff, 0.18, 0.5); sfx("whoosh", 0.5, 1.3);
        vMove(ev.uid, "hand", -1, { faceUp: false }); retarget();
        say(`${dc.def.name} returns to ${ev.owner === 0 ? "your" : "the opponent's"} hand`);
        await sleep(0.55); break;
      }
      case "toDeck": {
        const dc = dcs.get(ev.uid);
        flash(cardPos(dc), 0xaad8ff, 0.16, 0.45); sfx("whoosh", 0.45, 0.9);
        vMove(ev.uid, "deck", -1, { faceUp: false }); retarget();
        say(`${dc.def.name} goes back on top of ${ev.owner === 0 ? "your" : "the opponent's"} Deck`);
        await sleep(0.5); break;
      }
      case "toExtra": {
        const dc = dcs.get(ev.uid);
        flash(cardPos(dc), 0xdf88ff, 0.18, 0.5); sfx("whoosh", 0.5, 1.3);
        vMove(ev.uid, "extra", -1, { faceUp: false }); retarget();
        say(`${dc.def.name} returns to the Extra Deck`);
        await sleep(0.55); break;
      }
      case "banish": {
        const dc = dcs.get(ev.uid), at = cardPos(dc);
        flash(at, 0xb060ff, 0.24, 0.7); burst(at, { count: 30, color: 0xb060ff, speed: 0.3 }); sfx("rip", 0.4, 0.7);
        vMove(ev.uid, "banish"); retarget();
        say(`${dc.def.name} is banished`);
        await sleep(0.5); break;
      }
      case "search": {
        const dc = dcs.get(ev.uid);
        vMove(ev.uid, "hand", -1, { faceUp: false }); retarget();
        sfx("twinkle", 0.5, 1.2);
        say(`${ev.p === 0 ? "You add" : "Opponent adds"} ${dc.def.name} to ${ev.p === 0 ? "your" : "their"} hand`, ev.p);
        showShowcase(dc, 1.6, null); showText.visible = false;
        await sleep(1.6); break;
      }
      case "win": {
        if (ev.reason === "exodia") {
          const ex = s.players[ev.winner].hand.find((u) => CARDS[s.cards[u].id].ygo === 33396948), dc = ex != null && dcs.get(ex);
          sfx("shimmer", 0.8, 0.8);
          if (dc) { say(`${ev.winner === 0 ? "You" : "Opponent"} hold all five pieces of Exodia!`); showShowcase(dc, 3, ev.winner, "wins with"); await sleep(3); }
        }
        break;
      }
    }
  }
  let lastSource = "";                                // what caused the latest damage, so the life points don't just drop
  let recentAI = [];                                  // what the opponent did on its turn, shown when you are asked again
  function say(text, p = null) {
    if (p === 1) recentAI.push(text.replace(/^Opponent /, "").replace(/^[a-z]/, (c) => c.toUpperCase()));
    if (!self.humanTurnPrompt) setPrompt(text);
  }

  // --- the human's decisions ---------------------------------------------------------------------------------------------
  let awaiting = false, resolveHuman = null;
  const ui = { sel: null, mode: null, popup: null, legal: [], viewer: null, moveMat: false };
  function submit(a) {
    if (!awaiting || !resolveHuman) return;
    if (coach && s) coachNotify({ type: "action", a, id: a.uid != null ? s.cards[a.uid]?.id : null });
    const r = resolveHuman; resolveHuman = null; awaiting = false;
    ui.sel = null; ui.mode = null; ui.popup = null; closeViewer(); refreshUI();
    r(a);
  }

  /** Picks the variant of an action when there is more than one way (tributes, targets, materials), else just does it. */
  function pickVariant(uid, vs) {
    const key = vs[0].tributes ? "tributes" : vs[0].materials ? "materials" : null;
    const need = key ? vs[0][key].length : 0;
    if (need > 0) { ui.mode = { kind: "tribute", uid, variants: vs, need, key, chosen: [], options: [...new Set(vs.flatMap((v) => v[key]))] }; refreshUI(); return; }
    if (vs.length === 1) { submit(vs[0]); return; }
    if (vs[0].target != null) {
      ui.mode = { kind: "target", uid, variants: vs, options: vs.map((v) => v.target) }; refreshUI();
      if (ui.mode.options.every((u) => s.cards[u].loc === "gy")) openViewer(s.cards[ui.mode.options[0]].owner, 0, ui.mode.options, "Choose a card from the Graveyard");
      return;
    }
    submit(vs[0]);
  }

  function itemsFor() {
    const items = [];
    const m = ui.mode, L = ui.legal;
    const cancel = { text: "Cancel", tone: "glass", icon: "back", where: "bar", run: () => { ui.mode = null; ui.sel = null; ui.popup = null; closeViewer(); refreshUI(); } };
    const closeIt = { text: "Close", tone: "glass", icon: "back", where: "popup", run: () => closePopup() };
    if (m && m.kind === "choice") return [];                                  // (the prompt strip says what to tap)
    if (ui.moveMat) {
      return [{ text: "Done", tone: "primary", run: () => { ui.moveMat = false; matHit.visible = false; refreshUI(); } },
        { text: "Face me", run: () => faceHead() }, { text: "Higher", run: () => { root.position.y += 0.03; } }, { text: "Lower", run: () => { root.position.y -= 0.03; } }];
    }
    if (m && (m.kind === "tribute" || m.kind === "target")) return [cancel];     // (the prompt strip says what to tap)
    if (m && m.kind === "attack") {
      const direct = L.find((a) => a.type === "attack" && a.uid === m.uid && a.target === null);
      return [...(direct ? [{ text: "Direct attack", tone: "primary", where: "card", run: () => submit(direct) }] : []), cancel];
    }
    if (s.discarding) return [];
    const uid = ui.sel;
    if (uid != null) {                                                          // what this card can do: right next to it
      const own = L.filter((a) => a.uid === uid);
      const group = (type) => own.filter((a) => a.type === type);
      const c = (it) => items.push({ where: "popup", ...it });
      if (group("summon").length) c({ text: "Summon", tone: "primary", run: () => pickVariant(uid, group("summon")) });
      if (group("set").length) c({ text: "Set", run: () => pickVariant(uid, group("set")) });
      if (group("setST").length) c({ text: "Set", run: () => submit(group("setST")[0]) });
      if (group("activate").length) c({ text: "Activate", tone: "primary", run: () => pickVariant(uid, group("activate")) });
      if (group("flipSummon").length) c({ text: "Flip Summon", tone: "primary", run: () => submit(group("flipSummon")[0]) });
      if (group("changePos").length) { const pos = dcs.get(uid).v.pos; c({ text: pos === "atk" ? "Defense Position" : "Attack Position", run: () => submit(group("changePos")[0]) }); }
      if (group("synchro").length) c({ text: "Synchro Summon", tone: "primary", run: () => pickVariant(uid, group("synchro")) });
      if (group("specialFromHand").length) c({ text: "Special Summon", tone: "primary", run: () => pickVariant(uid, group("specialFromHand")) });
      if (group("contactFusion").length) c({ text: "Fusion Summon", tone: "primary", run: () => pickVariant(uid, group("contactFusion")) });
      if (group("activateGy").length) c({ text: "Activate", tone: "primary", run: () => pickVariant(uid, group("activateGy")) });
      const atks = group("attack");
      if (atks.length) c({ text: "Attack", tone: "primary", run: () => { ui.mode = { kind: "attack", uid, options: atks.map((a) => a.target).filter((t) => t != null) }; refreshUI(); } });
      items.push(closeIt);
    }
    if (s.prio) {                                                               // a response window: the choice is in the middle
      const seen = new Set();
      for (const a of L) {
        if (a.type !== "activate" || seen.has(a.uid)) continue;
        seen.add(a.uid);
        items.push({ where: "center", text: `Activate ${dcs.get(a.uid).def.name}`, tone: "primary", run: () => pickVariant(a.uid, L.filter((x) => x.type === "activate" && x.uid === a.uid)) });
      }
      items.push({ where: "center", text: "Pass", tone: "glass", run: () => submit({ type: "pass" }) });
    }
    const synchros = L.filter((a) => a.type === "synchro");
    if (synchros.length && !s.prio && !m) {
      const seen = new Set();
      for (const a of synchros) {
        if (seen.has(a.uid)) continue;
        seen.add(a.uid);
        items.push({ where: "center", text: `Synchro: ${dcs.get(a.uid).def.name}`, tone: "primary", run: () => pickVariant(a.uid, L.filter((x) => x.type === "synchro" && x.uid === a.uid)) });
      }
    }
    if (!s.prio && !m) {                                                         // Extra Deck and Graveyard cards can't be tapped on the mat: list them in the middle
      const seen = new Set();
      for (const a of L) {
        if ((a.type !== "contactFusion" && a.type !== "activateGy") || seen.has(a.type + a.uid)) continue;
        seen.add(a.type + a.uid);
        items.push({ where: "center", text: `${a.type === "contactFusion" ? "Fusion" : "Graveyard"}: ${dcs.get(a.uid).def.name}`, tone: "primary", run: () => pickVariant(a.uid, L.filter((x) => x.type === a.type && x.uid === a.uid)) });
      }
    }
    for (const a of L) {
      if (a.type === "toBattle") items.push({ text: "Battle Phase", tone: "glass", icon: "right", run: () => submit(a) });
      else if (a.type === "toMain2") items.push({ text: "Main Phase 2", tone: "glass", icon: "right", run: () => submit(a) });
      else if (a.type === "endTurn") items.push({ text: "End Turn", tone: "primary", run: () => submit(a) });
    }
    return items;
  }

  /** A button to see the next twelve cards when a list (a Graveyard, your Deck) is longer than one page. */
  function viewerItems() {
    const v = ui.viewer;
    if (!v || v.pages < 2) return [];
    return [{ text: `More cards › (${v.page + 1}/${v.pages})`, run: () => { openViewer(v.player, (v.page + 1) % v.pages, v.list, v.title); refreshUI(); } }];
  }
  function describePrompt() {
    if (s.winner != null) return ["", ""];
    if (ui.moveMat) return ["Drag the mat to your table", "Pinch the mat and move it · or use the buttons"];
    const m = ui.mode;
    if (m && m.kind === "choice") {
      const ch = m.choice, src = ch.uid != null ? dcs.get(ch.uid)?.def.name : "", left = ch.count - ch.picked.length;
      if (ch.kind === "hand") return [`${src}: discard ${left} card${left === 1 ? "" : "s"}`, "Tap a card in your hand"];
      if (ch.kind === "deck") return [`${src}: pick a card from your Deck`, "Tap a card in the list"];
      if (ch.kind === "oppHand") return [`${src}: choose a card from their hand`, "Tap a card in the list"];
      if (ch.kind === "gy") return [`${src}: banish ${left === 1 ? "a monster" : left + " monsters"} from their Graveyard`, "Tap a card in the list"];
      if (ch.kind === "board") return [`${src}: choose ${left} monster${left === 1 ? "" : "s"}`, "Tap a highlighted monster"];
      if (m.options.length && m.options.every((u) => s.cards[u].loc === "gy")) return [`${src}: choose a card from your Graveyard`, "Tap a card in the list"];
      return [`${src}: choose a target`, "Tap a highlighted monster"];
    }
    if (m && m.kind === "tribute") return [`Choose ${m.need - m.chosen.length} monster${m.need - m.chosen.length === 1 ? "" : "s"} to Tribute`, "Tap your monsters on the field"];
    if (m && m.kind === "target") {
      const cd = CARDS[s.cards[m.uid]?.id], ef = m.variants?.[0]?.effectIdx === 1 && cd?.effect2 ? cd.effect2 : cd?.effect;
      if (ef?.costLabel) return [`${cd.name}: ${ef.costLabel.replace("Cost: ", "")}`, "Tap a highlighted card to pay the cost"];
      return ["Choose a target", "Tap a highlighted card"];
    }
    if (m && m.kind === "attack") return ["Choose what to attack", "Tap a highlighted monster"];
    if (s.discarding) return ["Hand limit: discard a card", `You hold ${s.players[0].hand.length}, the limit is 8`];
    if (s.prio) {
      const top = s.chain[s.chain.length - 1], tr = s.prio.trigger;
      if (top) return [`${nm(top.uid)} was activated`, "Respond with a Trap or Quick-Play, or pass"];
      if (tr?.kind === "attackDeclared") return [`${nm(tr.attacker)} attacks${tr.target != null ? " " + nm(tr.target) : " you directly"}`, "Respond with a Trap, or pass"];
      if (tr?.kind === "summoned") return [`${nm(tr.uid)} was summoned`, "Respond with a Trap, or pass"];
      if (tr?.kind === "damageCalc") return [`Damage calculation: ${nm(tr.attacker)} attacks${tr.target != null ? " " + nm(tr.target) : " you directly"}`, "Respond with a Quick Effect, or pass"];
      return ["Respond?", "Tap a card to activate it, or pass"];
    }
    const ph = s.phase === "main1" ? "Main Phase 1" : s.phase === "main2" ? "Main Phase 2" : s.phase === "battle" ? "Battle Phase" : s.phase;
    const hint = ui.sel != null ? "Pick what to do with it" : s.phase === "battle" ? "Tap a monster to attack" : "Tap a card in your hand or on your field";
    return [`Your turn · ${ph}`, recentAI.length && ui.sel == null ? `Opponent: ${recentAI.slice(-3).join(" · ")}`.slice(0, 96) : hint];
  }

  function refreshUI() {
    if (!s) return;
    ui.legal = awaiting ? legalActions(s) : [];
    if (awaiting && s.choice && s.waiting === 0) {                // an effect is waiting for you: discard, search, or pick a target
      const ch = s.choice;
      ui.sel = null;
      ui.mode = { kind: "choice", choice: ch, options: ch.options.filter((u) => !ch.picked.includes(u)) };
      if (ch.kind === "deck" && !ui.viewer) openViewer(0, 0, ui.mode.options, "Your Deck");
      if (ch.kind === "oppHand" && !ui.viewer) openViewer(1, 0, ui.mode.options, "Opponent's hand");
      if (ch.kind === "gy" && !ui.viewer) openViewer(1, 0, ui.mode.options, "Opponent's Graveyard");
      if (ch.kind === "target" && ui.mode.options.length && ui.mode.options.every((u) => s.cards[u].loc === "gy") && !ui.viewer) openViewer(s.cards[ui.mode.options[0]].owner, 0, ui.mode.options, "Your Graveyard");
    } else if (ui.mode?.kind === "choice") ui.mode = null;
    if (ui.sel != null && !ui.legal.some((a) => a.uid === ui.sel) && !ui.mode) ui.sel = null;
    if (ui.mode || ui.moveMat || holding) ui.popup = null;                       // picking a target needs the field: the popup steps aside
    if (ui.popup != null && !dcs.get(ui.popup)) ui.popup = null;
    const items = awaiting || ui.moveMat ? [...itemsFor(), ...viewerItems()] : [];
    if (ui.popup != null && !items.some((i) => i.where === "popup")) items.push({ text: "Close", tone: "glass", icon: "back", where: "popup", run: () => closePopup() });
    if (holding) items.push({ where: "center", text: "Continue", tone: "primary", icon: "right", run: () => { skipHold = true; } });
    setButtons(items, s.prio && awaiting && !ui.mode ? describePrompt() : null);
    if (awaiting || ui.moveMat) { self.humanTurnPrompt = true; const [a, b] = describePrompt(); setPrompt(a, b); } else self.humanTurnPrompt = false;
  }

  // what a card should glow like right now
  let turnOwner = 0, coachHintUid = null;
  let equipped = new Set();
  function glowFor(dc) {
    const g = glowBase(dc);
    if (coachHintUid != null && dc.uid === coachHintUid) return [0xffd970, 0.85];             // the coach points at the card to tap
    return g[1] === 0 && equipped.has(dc.uid) ? [0xffd970, 0.3] : g;      // a monster with an Equip Card keeps a faint gold edge
  }
  function glowBase(dc) {
    const o = dc.uid;
    if (ui.mode?.kind === "choice") return ui.mode.options.includes(o) ? [0xffd970, 1] : [0, 0];
    if (ui.mode?.kind === "tribute") return ui.mode.chosen.includes(o) ? [0xffd970, 1] : ui.mode.options.includes(o) ? [0x78c8ff, 0.8] : [0, 0];
    if (ui.mode?.kind === "target") return ui.mode.options.includes(o) ? [0xff9ad0, 0.9] : [0, 0];
    if (ui.mode?.kind === "attack") return ui.mode.uid === o ? [0xffd970, 1] : ui.mode.options.includes(o) ? [0xff6070, 0.95] : [0, 0];
    if (!awaiting) return dc.aim ? [0xff6070, 0.9] : [0, 0];
    if (ui.sel === o) return [0xffd970, 1];
    if (s.discarding) return dc.v.loc === "hand" && dc.owner === 0 ? [0xff9a60, 0.6] : [0, 0];
    return ui.legal.some((a) => a.uid === o) ? [0x78e0ff, 0.45] : [0, 0];
  }

  function onCardPress(dc) {
    if (coach) coachNotify({ type: "tap" });
    inspectCard(dc.uid);
    env.sound.ui("click", 0.5);
    const picking = awaiting && ui.mode && ["choice", "tribute", "target", "attack"].includes(ui.mode.kind);
    if (!picking && !ui.moveMat) { openPopup(dc.uid); if (!awaiting) refreshUI(); }
    if (!awaiting) return;
    const m = ui.mode;
    if (m?.kind === "choice") { if (m.options.includes(dc.uid)) submit({ type: "choose", uid: dc.uid }); return; }
    if (m?.kind === "tribute") {
      if (!m.options.includes(dc.uid)) return;
      const i = m.chosen.indexOf(dc.uid);
      if (i >= 0) m.chosen.splice(i, 1); else m.chosen.push(dc.uid);
      if (m.chosen.length === m.need) {
        const want = [...m.chosen].sort((a, b) => a - b).join();
        const v = m.variants.find((x) => [...x[m.key || "tributes"]].sort((a, b) => a - b).join() === want);
        if (v) { submit(v); return; }
        m.chosen.pop();                              // (not a combination the engine allows)
      }
      refreshUI(); return;
    }
    if (m?.kind === "target") { if (m.options.includes(dc.uid)) submit(m.variants.find((v) => v.target === dc.uid)); return; }
    if (m?.kind === "attack") {
      if (m.options.includes(dc.uid)) { submit(ui.legal.find((a) => a.type === "attack" && a.uid === m.uid && a.target === dc.uid)); return; }
    }
    if (s.discarding) { const a = ui.legal.find((x) => x.uid === dc.uid); if (a) submit(a); return; }
    if (ui.legal.some((a) => a.uid === dc.uid)) {
      ui.sel = dc.uid; ui.mode = null;
      // a monster that can attack goes straight to choosing its target
      const atks = ui.legal.filter((a) => a.type === "attack" && a.uid === dc.uid);
      const others = ui.legal.filter((a) => a.uid === dc.uid && a.type !== "attack");
      if (atks.length && !others.length) ui.mode = { kind: "attack", uid: dc.uid, options: atks.map((a) => a.target).filter((t) => t != null) };
    } else { ui.sel = null; ui.mode = null; }
    refreshUI();
  }

  // The graveyard viewer: a floating grid of the cards in one graveyard.
  const viewer = new THREE.Group();
  viewer.position.set(0, 0.12, 0.17); viewer.rotation.x = -0.95;       // over your side, where you are looking viewer.visible = false;
  root.add(viewer);
  const viewerCards = [];
  function closeViewer() {
    while (viewerCards.length) { const c = viewerCards.pop(); viewer.remove(c.mesh); c.mesh.material.dispose(); }
    viewer.visible = false; ui.viewer = null;
  }
  function openViewer(player, page = 0, list = null, title = null) {
    closeViewer();
    const uids = list ? [...list] : [...view.gy[player]].reverse();
    if (!uids.length) { setPrompt("The Graveyard is empty"); return; }
    const per = 12, cols = 6, start = page * per;
    ui.viewer = { player, page, list: uids, title, pages: Math.ceil(uids.length / per) };
    viewer.visible = true;
    uids.slice(start, start + per).forEach((uid, i) => {
      const dc = dcs.get(uid);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CARD.w * 1.1, CARD.h * 1.1), new THREE.MeshBasicMaterial({ map: plainTex(dc.f), alphaMap: mask, alphaTest: 0.5, toneMapped: false }));
      mesh.position.set((i % cols - (cols - 1) / 2) * 0.072, -Math.floor(i / cols) * 0.1 + 0.05, 0);
      const owner = { uid, hoverAt: -9, viewer: true };
      mesh.userData = { kind: "duelView", owner };
      viewer.add(mesh); viewerCards.push({ mesh, owner });
    });
    const picking = awaiting && ui.mode?.kind === "target";
    if (ui.mode?.kind === "choice") { const [a, b] = describePrompt(); setPrompt(a, b); return; }
    setPrompt(`${title || (player === 0 ? "Your Graveyard" : "Opponent's Graveyard")} · ${uids.length} card${uids.length === 1 ? "" : "s"}`,
      picking ? "Tap the card you want" : uids.length > per ? "Tap a card to read it" : "Tap a card to read it · tap the pile again to close");
  }
  function onViewerPress(owner) {
    inspectCard(owner.uid);
    const m = ui.mode;
    if (awaiting && m?.kind === "choice" && m.options.includes(owner.uid)) submit({ type: "choose", uid: owner.uid });
    else if (awaiting && m?.kind === "target" && m.options.includes(owner.uid)) submit(m.variants.find((v) => v.target === owner.uid));
    else if (awaiting && !m && ui.legal.some((a) => a.uid === owner.uid)) {
      openPopup(owner.uid);
      refreshUI();
    }
  }
  function onPilePress(p) {
    if (p.kind === "gy") { if (ui.viewer && ui.viewer.player === p.owner) closeViewer(); else openViewer(p.owner); }
    else if (p.kind === "extra") { if (ui.viewer && ui.viewer.player === p.owner) closeViewer(); else openViewer(p.owner, 0, (view.extra && view.extra[p.owner]) || [], p.owner === 0 ? "Your Extra Deck" : "Opponent's Extra Deck"); }
    else setPrompt(p.owner === 0 ? `Your Deck: ${view.deck[0].length} cards` : `Opponent's Deck: ${view.deck[1].length} cards`);
  }

  // --- moving the mat -------------------------------------------------------------------------------------------------------
  let drag = null;
  const _o = new THREE.Vector3(), _d = new THREE.Vector3();
  function pointerPoint(p) {
    if (p.kind === "hand") { p.obj.updateWorldMatrix(true, false); return new THREE.Vector3().setFromMatrixPosition(p.obj.matrixWorld); }
    p.obj.updateWorldMatrix(true, false);
    _o.setFromMatrixPosition(p.obj.matrixWorld); _d.set(0, 0, -1).transformDirection(p.obj.matrixWorld);
    if (Math.abs(_d.y) < 0.02) return null;
    const t = (root.position.y - _o.y) / _d.y;
    return t > 0 ? _o.clone().addScaledVector(_d, t) : null;
  }
  function faceHead() {
    root.rotation.set(0, Math.atan2(env.head.x - root.position.x, env.head.z - root.position.z), 0);
  }
  function placeInFront() {
    if (!env.isXR()) { root.position.set(0, 0.8, -0.62); root.rotation.set(0, 0, 0); return; }
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(env.headQuat); fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
    fwd.normalize();
    root.position.copy(env.head).addScaledVector(fwd, 0.52); root.position.y = env.head.y - 0.5;
    root.rotation.set(0, Math.atan2(-fwd.x, -fwd.z) + Math.PI, 0);
    faceHead();
  }

  // --- the game loop ------------------------------------------------------------------------------------------------------------
  let opts = {};
  async function humanAction() {
    if (opts.auto) { await sleep(0.1); return chooseAction(s); }
    awaiting = true; refreshUI();
    return new Promise((res) => { resolveHuman = res; });
  }
  async function step(a, token) {
    const r = apply(s, a);
    if (r.error) { console.error("[duel]", r.error); return false; }
    self.stats.actions++;
    await playEvents(r.events, token);
    return true;
  }
  async function run(token) {
    await playEvents(s.events.splice(0), token);
    while (token === runToken && s.winner == null) {
      let a;
      if (s.waiting === 1) {
        self.humanTurnPrompt = false;
        setPrompt(s.prio ? "Opponent is deciding…" : "Opponent's turn", "");
        await sleep(opts.auto ? 0.1 : 0.55);
        if (token !== runToken) return;
        a = chooseAction(s);
      } else a = await humanAction();
      if (token !== runToken) return;
      if (!(await step(a, token))) { await sleep(0.1); }
    }
    if (token !== runToken) return;
    await finish();
  }
  function fail(e) {
    awaiting = false; self.humanTurnPrompt = true;
    setPrompt("Something went wrong in the duel", String((e && e.message) || e).slice(0, 90));
    setButtons([{ where: "center", text: "Start a new duel", tone: "primary", icon: "right", run: () => self.start({ ...opts, seed: undefined }) }, { where: "center", text: "Back to menu", run: () => env.leave() }]);
  }
  async function finish() {
    const mine = s.winner === 0, draw = s.winner === -1;
    awaiting = false; self.humanTurnPrompt = true;
    banner.visible = false;
    const why = s.winReason === "deckout" ? "A deck ran out of cards" : s.winReason === "exodia" ? "All five pieces of Exodia" : s.winReason === "lp" || !s.winReason ? (mine ? "Their Life Points reached 0" : draw ? "Both Life Points reached 0" : "Your Life Points reached 0") : "";
    showResult({ title: draw ? "DRAW" : mine ? "VICTORY" : "DEFEAT", color: draw ? UI.THEME.blue : mine ? UI.THEME.gold : UI.THEME.red, sub: why,
      rows: [["Turns", s.turn], ["Your Life Points", Math.max(0, s.players[0].lp)], ["Damage dealt", ms.dealt], ["Damage taken", ms.taken], ["Biggest hit", ms.biggest], ["Monsters you destroyed", ms.destroyedFoe], ["Monsters you lost", ms.destroyedMine], ["Monsters you summoned", ms.summons]] });
    const mid = new THREE.Vector3(0, 0.02, 0);
    if (mine) {
      burst(new THREE.Vector3(0, 0.1, 0), { count: 120, speed: 0.6, color: 0xffd970, life: 2 }); sfx("reveal_big", 0.8); env.sound.ui("win"); env.sound.synth("sting_win");
      for (let i = 0; i < 5; i++) { beam(zonePos(0, "mz", i), 0xffd970, 0.07, 0.5, 1.8); shockRing(zonePos(0, "mz", i), 0xffe6a0, 0.3, 1.2); }
      shockRing(mid, 0xffd970, 0.8, 1.6); flash(new THREE.Vector3(0, 0.1, 0), 0xffe6a0, 0.7, 1.4);
    } else {
      sfx("shimmer", 0.5, 0.6); env.sound.ui(draw ? "back" : "lose"); if (!draw) env.sound.synth("sting_lose");
      if (!draw) { shockRing(mid, 0xff4050, 0.8, 1.6); flash(new THREE.Vector3(0, 0.08, 0), 0xff3040, 0.7, 1.6); for (let i = 0; i < 5; i++) shockRing(zonePos(1, "mz", i), 0xff5060, 0.24, 1.1); }
    }
    const left = `Turn ${s.turn} · ${s.players[0].lp} LP left · opponent ${s.players[1].lp} LP`;
    setPrompt(draw ? "It's a draw" : mine ? "You won the duel!" : "You lost the duel", (s.winReason === "deckout" ? "A deck ran out of cards · " : s.winReason === "exodia" ? "Exodia the Forbidden One: all five pieces in hand · " : "") + left);
    setButtons([{ where: "center", text: "Rematch", tone: "primary", icon: "right", run: () => self.start({ ...opts, seed: undefined, first: 1 - s.first }) },
      { where: "center", text: "Back to menu", run: () => env.leave() }]);
    self.over = true;
  }

  self.targets = () => {
    if (!self.active) return [];
    const out = [];
    for (const b of allButtons()) if (b.interactive()) out.push(b.face);
    if (ui.moveMat) { out.push(matHit); return out; }
    for (const c of viewerCards) out.push(c.mesh);
    for (const dc of dcs.values()) if (dc.group.visible) out.push(dc.front, dc.back);
    for (const p of Object.values(piles)) if (p.n > 0) out.push(p.hit);
    return out;
  };
  self.onDown = (hit, p) => {
    const { kind, owner } = hit.object.userData;
    if (kind === "duelCard") onCardPress(owner);
    else if (kind === "duelView") onViewerPress(owner);
    else if (kind === "duelPile") onPilePress(owner);
    else if (kind === "duelMat") {
      const pt = pointerPoint(p);
      if (pt) drag = { p, off: root.position.clone().sub(pt), keepY: p.kind !== "hand" };
    }
  };
  self.onUp = (p) => { if (drag && drag.p === p) drag = null; };
  self.beginMove = () => { ui.moveMat = true; ui.sel = null; ui.mode = null; closeViewer(); matHit.visible = true; refreshUI(); };

  // --- start / stop -------------------------------------------------------------------------------------------------------------
  self.start = (o = {}) => {
    self.stop(true);
    opts = o;
    if (!backMat) backMat = new THREE.MeshBasicMaterial({ map: env.getBackTexture(), alphaMap: mask, alphaTest: 0.5, toneMapped: false });
    const first = o.tutorial ? 0 : o.first ?? (Math.random() < 0.5 ? 0 : 1);
    const tut = !!o.tutorial;
    if (tut) { o = { ...o, deckCards: tutorialDecks(), first: 0, names: ["You", "Practice opponent"] }; opts = o; }
    s = createDuel({
      shuffleDecks: !tut,
      decks: [o.deckCards[0], o.deckCards[1]],
      extraDecks: [o.extraCards?.[0] || [], o.extraCards?.[1] || []],
      seed: o.seed ?? (Math.random() * 1e9) | 0,
      first,
    });
    self.state = s;
    for (const c of Object.values(s.cards)) { const dc = makeDc(c); dcs.set(c.uid, dc); }
    for (const [i, kind] of [[0, "deck"], [0, "gy"], [0, "extra"], [1, "deck"], [1, "gy"], [1, "extra"]]) makePile(i, kind);
    view = viewFromEngine();
    // everything starts in the decks: the first draws deal the hands
    for (const p of [0, 1]) {
      view.hand[p] = [];
      view.deck[p] = [...s.players[p].deck, ...s.players[p].hand];
      for (const u of view.deck[p]) Object.assign(dcs.get(u).v, { loc: "deck" });
      for (const u of (view.extra?.[p] || [])) Object.assign(dcs.get(u).v, { loc: "extra" });
    }
    retarget(); snapAll();
    lp.forEach((l, i) => { l.shown = l.target = l.ghost = l.max = s.players[i].lp; l.mesh.scale.setScalar(1); });
    resetMatchStats(); resultPanel.visible = false;
    coach = tut ? { steps: TUTORIAL_STEPS, i: 0 } : null; if (coach) coachShow(); else coachPanel.visible = false;
    lp[0].name = "You"; lp[1].name = "Opponent";
    redrawLP(0); redrawLP(1);
    root.visible = true; self.active = true; self.over = false;
    if (env.music()) env.sound.startMusic();
    placeInFront();
    inspUid = null;
    inspCard.visible = false; inspBack.visible = true; inspBack.material.map = backMat.map;
    inspText.userData.redraw({ name: "Tap any card", line: "to read it here", text: "" });
    ui.sel = null; ui.mode = null; ui.moveMat = false;
    setPrompt("Shuffling up…", o.names && o.names[0] ? `${o.names[0]} vs ${o.names[1] || "the AI"}` : "");
    const token = ++runToken;
    run(token).catch((e) => { if (e === STOPPED) return; console.error("[duel] stopped:", e); self.error = e; if (token === runToken) fail(e); });
    return s;
  };
  self.stop = (keepActive = false) => {
    runToken++;                                       // abandons the running loop
    resolveHuman = null; awaiting = false; drag = null;
    sleepers.splice(0).forEach((x) => x.res());
    closeViewer();
    for (const e of fxList.splice(0)) { root.remove(e.m); UI.disposeTree(e.m); }
    for (const dc of dcs.values()) { root.remove(dc.group); dc.front.material.dispose(); dc.glow.material.dispose(); if (dc.stat) { root.remove(dc.stat); UI.disposeTree(dc.stat); } }
    dcs.clear();
    for (const p of Object.values(piles)) { root.remove(p.group, p.count); UI.disposeTree(p.group); UI.disposeTree(p.count); }
    for (const k of Object.keys(piles)) delete piles[k];
    for (const f of faces.values()) { f.mats.clear(); }
    kit.clear(); holding = false; skipHold = false; lastShow = null; lastSource = "";
    s = null; self.state = null; setButtons([]); ui.sel = null; ui.mode = null; ui.popup = null; cardPop.visible = false; cardPop.scale.setScalar(0.01); ui.moveMat = false; matHit.visible = false; inspUid = null;
    banner.visible = false; showGroup.visible = false; resultPanel.visible = false; coachPanel.visible = false; coach = null;
    if (!keepActive) { self.active = false; root.visible = false; env.sound.stopMusic(); }
  };

  // --- every frame ------------------------------------------------------------------------------------------------------------------
  self.update = (dt, time, head) => {
    if (!self.active) return;
    for (const x of [...sleepers]) { x.t -= dt; if (x.t <= 0) { sleepers.splice(sleepers.indexOf(x), 1); x.res(); } }
    for (const b of allButtons()) b.update(dt, time);
    // the card menu floats beside the selected card and faces you; the decision menu hangs over the middle of the mat
    const anchor = ui.mode && ui.mode.uid != null ? dcs.get(ui.mode.uid) : ui.sel != null ? dcs.get(ui.sel) : null;
    if (anchor && cardMenu.btns.some((b) => b.shown)) {
      const c = anchor.cur, inHand = anchor.v.loc === "hand";
      const lim = inHand ? 0.5 : 0.15, tx = Math.max(-lim, Math.min(lim, c.x)), ty = inHand ? 0.2 : 0.05, tz = inHand ? c.z - 0.02 : c.z + (anchor.v.ctrl === 0 ? 0.085 : -0.085);
      const g = cardMenu.group;
      if (!g.userData.placed) { g.position.set(tx, ty, tz); g.userData.placed = true; } else g.position.set(smooth(g.position.x, tx, dt, 14), smooth(g.position.y, ty, dt, 14), smooth(g.position.z, tz, dt, 14));
      g.lookAt(head);
    } else cardMenu.group.userData.placed = false;
    const wantPop = ui.popup != null;
    cardPop.scale.setScalar(smooth(cardPop.scale.x, wantPop ? 0.95 : 0.01, dt, 14));
    cardPop.visible = cardPop.scale.x > 0.05;
    if (cardPop.visible) {
      if (cardPop.userData.fresh) { cardPop.userData.fresh = false; cardPop.scale.setScalar(0.3); }
      cardPop.position.set(0, 0.2, 0.08);
      cardPop.lookAt(head);
      if (popCard.visible) updateTilt(popCard, head, time);
    }
    if (centerCount) {
      centerMenu.group.position.set(0, 0.06, 0.25);
      centerMenu.group.lookAt(head);
      centerTitle.position.set(0, centerCount * centerMenu.step + 0.02, 0);
    }
    const order = ["menu", "speed", "last", "poke", "music", "sound", "move", "exit"], core = ["menu", "speed", "last"];
    let slot = 0;
    for (const k of order) { const b = sysBtns[k], on = menuOpen || core.includes(k); b.show(on); if (on) b.group.position.y = slot++ * 0.046; }
    const mt = menuOpen ? "Close menu" : "Menu";
    if (sysBtns.menu.st.text !== mt) sysBtns.menu.set({ text: mt, tone: menuOpen ? "primary" : "glass" });
    const armed = env.now() < exitArmed;
    if ((sysBtns.exit.st.text === "Sure?") !== armed) sysBtns.exit.set({ text: armed ? "Sure?" : "Exit", tone: armed ? "danger" : "glass" });
    const muTxt = env.music() ? "Music: On" : "Music: Off";
    if (sysBtns.music.st.text !== muTxt) sysBtns.music.set({ text: muTxt, tone: env.music() ? "primary" : "glass" });
    const spTxt = fast ? "Speed ×2" : "Speed ×1";
    if (sysBtns.speed.st.text !== spTxt) sysBtns.speed.set({ text: spTxt, tone: fast ? "primary" : "glass" });
    const pk = env.poke(), pkTxt = pk ? "Finger tap: On" : "Finger tap: Off";
    if (sysBtns.poke.st.text !== pkTxt) sysBtns.poke.set({ text: pkTxt, tone: pk ? "primary" : "glass" });
    const muted = env.sound.muted;
    if ((sysBtns.sound.st.icon === "mute") !== muted) sysBtns.sound.set({ text: muted ? "Muted" : "Sound", icon: muted ? "mute" : "sound" });
    if (drag) {
      const pt = pointerPoint(drag.p);
      if (pt) { root.position.x = pt.x + drag.off.x; root.position.z = pt.z + drag.off.z; if (!drag.keepY) root.position.y = pt.y + drag.off.y; }
    }
    coachHintUid = coachHint();
    if (coachPanel.visible) { coachT += dt; const k = Math.min(1, coachT / 0.35); coachPanel.scale.setScalar(0.6 + 0.4 * (1 - Math.pow(1 - k, 3))); }
    // cards
    const t = time;
    equipped = new Set(); if (s) for (const p of [0, 1]) for (const u of s.players[p].sz) { const q = u != null && s.cards[u]; if (q && q.faceUp && q.equippedTo != null) equipped.add(q.equippedTo); }
    for (const dc of dcs.values()) {
      const c = dc.cur, g = dc.tgt;
      dc.hoverK = smooth(dc.hoverK, time - dc.hoverAt < 0.12 ? 1 : 0, dt, 14);
      const inHand = dc.v.loc === "hand" && dc.owner === 0;
      const sel = ui.sel === dc.uid;
      const rate = 11;
      c.x = smooth(c.x, g.x, dt, rate); c.z = smooth(c.z, g.z, dt, rate); c.y = smooth(c.y, g.y + (inHand ? 0.02 * dc.hoverK + (sel ? 0.035 : 0) : 0), dt, rate);
      c.yaw = smooth(c.yaw, g.yaw, dt, rate); c.pitch = smooth(c.pitch, inHand && (dc.hoverK > 0.5 || sel) ? -HAND_TILT - 0.2 : g.pitch, dt, rate);
      c.flip = smooth(c.flip, g.flip, dt, 13); c.scale = smooth(c.scale, g.scale * (1 + (inHand ? 0.1 : 0.04) * dc.hoverK), dt, rate);
      dc.off.lerp(dc.offT, 1 - Math.exp(-dt * 16));
      const moving = Math.hypot(c.x - g.x, c.z - g.z) + Math.abs(c.y - g.y) > 0.004 || Math.abs(c.flip - g.flip) > 0.05;
      const pileHidden = !moving && (dc.v.loc === "deck" || (dc.v.loc === "gy" && view.gy[dc.owner][view.gy[dc.owner].length - 1] !== dc.uid));
      if (dc.hideT > 0) dc.hideT -= dt;
      dc.boost = (dc.boost || 0) * Math.exp(-dt * 5);
      dc.group.visible = !pileHidden && dc.v.loc !== "banish" && !(dc.hideT > 0);
      // ATK / DEF plate on a face-up monster on the field
      const showStat = dc.group.visible && dc.v.loc === "mz" && dc.v.faceUp && s;
      if (showStat) {
        const ec = s.cards[dc.uid], A = atkOf(ec), D = dfnOf(ec), key = `${A}/${D}/${dc.v.pos}`;
        if (!dc.stat) { dc.stat = UI.makePanel(0.056, 0.018, drawStat, { order: 51 }); dc.stat.rotation.x = -1.0; root.add(dc.stat); }
        if (dc.statKey !== key) { dc.statKey = key; dc.stat.userData.redraw({ a: A, d: D, pos: dc.v.pos, am: A - (dc.def.atk || 0), dm: D - (dc.def.def || 0) }); }
        const side = dc.v.ctrl === 0 ? 1 : -1, reach = dc.v.pos === "def" ? 0.026 : 0.038;
        dc.stat.position.set(c.x, 0.008, c.z + side * reach);
        dc.stat.visible = true;
      } else if (dc.stat) dc.stat.visible = false;
      if (!dc.group.visible) continue;
      const dist = Math.hypot(c.x - g.x, c.z - g.z);
      const lift = Math.min(0.07, dist * 0.35) + Math.abs(Math.sin(c.flip)) * CARD.w * 0.5 + (dc.boost || 0);
      dc.group.position.set(c.x + dc.off.x, c.y + dc.off.y + lift, c.z + dc.off.z);
      dc.group.rotation.set(c.pitch, c.yaw, 0);
      dc.group.scale.setScalar(c.scale);
      dc.inner.rotation.y = c.flip;
      const [col, want] = glowFor(dc);
      dc.glowT = want; if (want) dc.glowColor.set(col);
      dc.glowK = smooth(dc.glowK, Math.max(want, 0.5 * dc.hoverK) * (want ? 0.75 + 0.25 * Math.sin(t * 5 + dc.uid) : 1), dt, 12);
      dc.glow.visible = dc.glowK > 0.02;
      dc.glow.material.opacity = Math.min(1, dc.glowK);
      dc.glow.material.color.copy(want ? dc.glowColor : BLUE);
      if (dc.front.material.uniforms && (dc.v.faceUp || inHand)) updateTilt(dc.front, head, time);
    }
    // LP counters count up/down
    for (let i = 0; i < 2; i++) {
      const l = lp[i];
      let dirty = false;
      if (Math.abs(l.shown - l.target) > 0.5) {
        const step = Math.max(90, Math.abs(l.target - l.shown) * 2.2) * dt;               // counts down over about a second
        l.shown += Math.sign(l.target - l.shown) * Math.min(step, Math.abs(l.target - l.shown));
        dirty = true;
      }
      if ((l.ghost ?? l.shown) > l.shown + 0.5) { l.ghost = Math.max(l.shown, l.ghost - Math.max(120, (l.ghost - l.shown) * 0.8) * dt); dirty = true; }
      else if (l.ghost !== l.shown) { l.ghost = l.shown; dirty = true; }
      if (dirty) redrawLP(i);
      const lowLP = s && l.target > 0 && l.target / l.max < 0.25 && !self.over;                 // a slow heartbeat on the plate when the Life Points are low
      if (lowLP) {
        const beat = Math.pow(Math.max(0, Math.sin(time * 6.2)), 3);
        l.mesh.scale.setScalar(1 + 0.06 * beat);
        if (i === 0 && Math.floor(time * 6.2 / Math.PI) !== l.lastBeat) { l.lastBeat = Math.floor(time * 6.2 / Math.PI); if (l.lastBeat % 2 === 0) env.sound.ui("hit", 0.16); }
      } else if (l.mesh.scale.x !== 1) l.mesh.scale.setScalar(1);
    }
    if (resultPanel.visible) { resultT += dt; const k = Math.min(1, resultT / 0.45), e = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2); resultPanel.scale.setScalar(0.4 + 0.6 * Math.max(0, e)); }
    // banner, showcase, inspector
    if (banner.visible) {
      bannerT -= dt;
      banner.material.opacity = Math.min(1, smooth(banner.material.opacity, bannerT > 0.25 ? 1 : 0, dt, 12));
      banner.scale.setScalar(0.85 + 0.15 * Math.min(1, banner.material.opacity));
      if (bannerT <= 0 && banner.material.opacity < 0.02) banner.visible = false;
    }
    if (showGroup.visible) {
      showcaseT -= dt;
      const k = showcaseT > 0.2 ? 1 : 0;
      showGroup.scale.setScalar(smooth(showGroup.scale.x, k ? 0.78 : 0.4, dt, 10));
      showcase.material.opacity = smooth(showcase.material.opacity ?? 1, k, dt, 12);
      showcase.material.uniforms.uFade.value = 1 - showcase.material.opacity;
      updateTilt(showcase, head, time);
      if (showcaseT <= 0 && showGroup.scale.x < 0.45) showGroup.visible = false;
    }
    if (inspCard.visible) updateTilt(inspCard, head, time);
    for (const c of viewerCards) c.mesh.scale.setScalar(smooth(c.mesh.scale.x, c.owner.hoverAt > time - 0.12 ? 1.1 : 1, dt, 12));
    // resting the pointer on a card for a moment reads it (no tap needed)
    let hov = null, best = -9;
    for (const dc of dcs.values()) if (dc.group.visible && time - dc.hoverAt < 0.12 && dc.hoverAt > best) { best = dc.hoverAt; hov = dc.uid; }
    for (const vc of viewerCards) if (time - vc.owner.hoverAt < 0.12 && vc.owner.hoverAt > best) { best = vc.owner.hoverAt; hov = vc.owner.uid; }
    if (hov != null && hov === dwell.uid) { dwell.t += dt; if (dwell.t > 0.4 && inspUid !== hov) inspectCard(hov); } else { dwell.uid = hov; dwell.t = 0; }
    updateFx(dt); kit.update(dt);
    updateAmbient(dt, time); updateHit(dt);
  };
  const rimTop = rim.material[2], GOLD = new THREE.Color(0xa57a26), ROSE = new THREE.Color(0xa0406e), RING_GOLD = new THREE.Color(0xffffff), RING_ROSE = new THREE.Color(0xffa0d8);
  function updateAmbient(dt, time) {
    rimTop.color.lerp(turnOwner === 0 ? GOLD : ROSE, 1 - Math.exp(-dt * 2.5));          // the rim and the rune ring take the colour of whoever's turn it is
    ring.material.color.lerp(turnOwner === 0 ? RING_GOLD : RING_ROSE, 1 - Math.exp(-dt * 2.5));
    ring.rotation.z += dt * 0.05;
    ring.material.opacity = (env.isXR() ? 0.22 : 0.4) * (0.8 + 0.2 * Math.sin(time * 0.8));
    for (let i = 0; i < EMBERS; i++) {
      const v = emberV[i];
      emberPos[i * 3 + 1] += v.vy * dt; emberPos[i * 3] += Math.sin(time * 0.7 + v.ph) * v.sw * dt;
      if (emberPos[i * 3 + 1] > 0.15) spawnEmber(i, false);
    }
    emberGeo.attributes.position.needsUpdate = true;
    // zones lit while a card is chosen: the ones it could be put in
    const want = { mz: false, sz: false };
    const uid = ui.sel ?? ui.popup;
    if (awaiting && uid != null && !ui.mode && s) {
      const acts = ui.legal.filter((a) => a.uid === uid);
      want.mz = acts.some((a) => a.type === "summon" || a.type === "set");
      want.sz = acts.some((a) => a.type === "setST" || (a.type === "activate" && s.cards[uid].loc === "hand"));
    }
    for (const z of zoneGlow) {
      const free = s && s.players[0][z.kind][z.i] == null;
      const target = want[z.kind] && free ? 0.62 + 0.2 * Math.sin(time * 5) : 0;
      z.v = smooth(z.v, target, dt, 10);
      z.g.material.opacity = Math.min(1, Math.max(0, z.v));
    }
  }
  const dwell = { uid: null, t: 0 };

  self.dispose = () => { self.stop(); kit.destroy(); hitFx.parent?.remove(hitFx); hitMat.dispose(); env.scene.remove(root); UI.disposeTree(root); matTex.dispose(); ringTex.dispose(); };

  // for tests
  self.debug = {
    get ui() { return ui; }, get s() { return s; }, popup: cardPop, popText, dcs, piles, get btns() { return [...btns, ...cardMenu.btns, ...centerMenu.btns, ...popBtns]; }, sys: sysBtns, matHit, show: showGroup, showText, get holding() { return holding; }, root, viewerCards, submit, refreshUI, pickVariant, pressCard: (uid) => onCardPress(dcs.get(uid)),
    pending: () => ({ awaiting, ui: { ...ui, legal: ui.legal.length } }),
    suggest: () => chooseAction(s),
    /** Test helpers: put a card somewhere (the scene shows it at once), clear a hand, and re-read the engine's state. */
    place(player, id, loc, o = {}) {
      const uid = testing.place(s, player, id, loc, o);
      const dc = makeDc(s.cards[uid]); dcs.set(uid, dc);
      view = viewFromEngine(); retarget(); Object.assign(dc.cur, dc.tgt); refreshUI();
      return uid;
    },
    coachStep: () => (coach ? coach.i : -1), resultShown: () => resultPanel.visible, hitFlash, hitState: () => ({ k: hitK, vis: hitFx.visible, pos: hitFx.position.toArray(), op: hitMat.opacity }),
    clearField(player) { for (const u of [...s.players[player].mz]) if (u != null) testing.toGy(s, u); view = viewFromEngine(); retarget(); refreshUI(); },
    clearHand(player) { testing.clearHand(s, player); view = viewFromEngine(); retarget(); refreshUI(); },
    settle() { testing.settle(s); view = viewFromEngine(); retarget(); refreshUI(); },
    worldOf(obj) { return obj.getWorldPosition(new THREE.Vector3()).toArray(); },
    screenOf(obj, camera) { const v = new THREE.Vector3(); obj.getWorldPosition(v); v.project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; },
  };
  return self;
}
