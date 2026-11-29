// Drawing for the duel: the playmat and a generated card face (used while the real scan downloads, when offline,
// and in tests). Original artwork only: nothing here copies a real card's art.
import * as THREE from "three";

// ---- The mat's layout, in metres. x runs left → right as the player sees it, z runs away from the opponent (+z is
// toward the player). Cards are 5.9 × 8.6 cm, like the real thing.
export const CARD = { w: 0.059, h: 0.086 };
export const MAT = { w: 0.74, d: 0.5, pitchX: 0.088, pitchZ: 0.098 };
export const ROW_Z = { monster: 0.049, spell: 0.147 };           // for the player; the opponent's rows mirror them

/** Where a card of [owner] (0 = the player at the near edge, 1 = the opponent) sits: the centre of a zone, mat-local. */
export function zoneXZ(owner, kind, i) {
  const sign = owner === 0 ? 1 : -1;
  if (kind === "mz") return { x: sign * (i - 2) * MAT.pitchX, z: sign * ROW_Z.monster };
  if (kind === "sz") return { x: sign * (i - 2) * MAT.pitchX, z: sign * ROW_Z.spell };
  if (kind === "gy") return { x: sign * 3 * MAT.pitchX, z: sign * ROW_Z.monster };
  if (kind === "deck") return { x: sign * 3 * MAT.pitchX, z: sign * ROW_Z.spell };
  if (kind === "field") return { x: -sign * 3 * MAT.pitchX, z: sign * ROW_Z.monster };
  return { x: -sign * 3 * MAT.pitchX, z: sign * ROW_Z.spell };    // "extra"
}

const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

// ---- small vector icons for the zones, drawn around (0, 0) at size s ---------------------------------------------------
const ICON = {
  mz(x, s) {                                                      // crossed swords
    x.lineWidth = s * 0.09; x.lineCap = "round";
    for (const k of [1, -1]) {
      x.save(); x.rotate(k * Math.PI / 4);
      x.beginPath(); x.moveTo(0, -s * 0.5); x.lineTo(0, s * 0.34); x.stroke();
      x.beginPath(); x.moveTo(-s * 0.17, s * 0.2); x.lineTo(s * 0.17, s * 0.2); x.stroke();
      x.restore();
    }
  },
  sz(x, s) {                                                      // a four-point star
    x.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.13 : s * 0.46, a = i * Math.PI / 4 - Math.PI / 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    x.closePath(); x.lineWidth = s * 0.07; x.stroke();
  },
  deck(x, s) {                                                    // a stack of cards
    x.lineWidth = s * 0.07;
    for (let i = 0; i < 3; i++) { x.beginPath(); x.roundRect(-s * 0.24 + i * s * 0.07, -s * 0.34 + i * s * 0.07, s * 0.4, s * 0.56, s * 0.04); x.stroke(); }
  },
  gy(x, s) {                                                      // a tombstone with a cross
    x.lineWidth = s * 0.07;
    x.beginPath(); x.moveTo(-s * 0.26, s * 0.36); x.lineTo(-s * 0.26, -s * 0.12); x.arc(0, -s * 0.12, s * 0.26, Math.PI, 0); x.lineTo(s * 0.26, s * 0.36); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(0, -s * 0.22); x.lineTo(0, s * 0.14); x.moveTo(-s * 0.12, -s * 0.08); x.lineTo(s * 0.12, -s * 0.08); x.stroke();
  },
  extra(x, s) {                                                   // fusion vortex / interlocking rings
    x.lineWidth = s * 0.08;
    x.beginPath(); x.arc(-s * 0.12, 0, s * 0.22, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.arc(s * 0.12, 0, s * 0.22, 0, Math.PI * 2); x.stroke();
  },
};

/** The playmat texture: felt with a woven grain, an ornate gold border, a rune circle in the middle, and framed zones with icons. */
export function drawMat() {
  const PX = 2800, W = Math.round(MAT.w * PX), H = Math.round(MAT.d * PX);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  const toPx = (mx, mz) => [(mx + MAT.w / 2) * PX, (mz + MAT.d / 2) * PX];
  const GOLD = "255,205,80", PINK = "255,120,220";
  // the cloth: a deep violet pool of light, a faint tint for each side, felt speckle and a woven grain
  const g = x.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.66);
  g.addColorStop(0, "#2c2050"); g.addColorStop(0.55, "#17102e"); g.addColorStop(1, "#08050f");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const mine = x.createLinearGradient(0, H / 2, 0, H); mine.addColorStop(0, `rgba(${GOLD},0)`); mine.addColorStop(1, `rgba(${GOLD},0.09)`);
  const theirs = x.createLinearGradient(0, H / 2, 0, 0); theirs.addColorStop(0, `rgba(${PINK},0)`); theirs.addColorStop(1, `rgba(${PINK},0.09)`);
  x.fillStyle = mine; x.fillRect(0, H / 2, W, H / 2); x.fillStyle = theirs; x.fillRect(0, 0, W, H / 2);
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 90000; i++) { x.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.10)"; x.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 3, 2 + rnd() * 3); }
  x.save(); x.globalAlpha = 0.05; x.strokeStyle = "#c9a8ff"; x.lineWidth = 2;
  for (let k = -H; k < W; k += 26) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + H, H); x.stroke(); }
  x.restore();
  // the rune circle in the middle: rings, tick marks, triangles, and a gem on the dividing line
  const cx = W / 2, cy = H / 2, R = H * 0.3;
  x.save(); x.translate(cx, cy);
  x.strokeStyle = `rgba(${GOLD},0.34)`; x.lineWidth = 6;
  for (const r of [R, R * 0.93, R * 0.62]) { x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.stroke(); }
  x.lineWidth = 3;
  for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, l = i % 6 === 0 ? 34 : 16; x.beginPath(); x.moveTo(Math.cos(a) * R * 0.93, Math.sin(a) * R * 0.93); x.lineTo(Math.cos(a) * (R * 0.93 - l), Math.sin(a) * (R * 0.93 - l)); x.stroke(); }
  x.strokeStyle = `rgba(${PINK},0.26)`; x.lineWidth = 5;
  for (let t = 0; t < 2; t++) { x.beginPath(); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + (t ? Math.PI / 3 : 0) - Math.PI / 2; x.lineTo(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62); } x.closePath(); x.stroke(); }
  x.restore();
  const dl = x.createLinearGradient(W * 0.05, 0, W * 0.95, 0);                    // the dividing line, fading out to the sides
  dl.addColorStop(0, `rgba(${GOLD},0)`); dl.addColorStop(0.2, `rgba(${GOLD},0.4)`); dl.addColorStop(0.5, `rgba(${GOLD},0.7)`); dl.addColorStop(0.8, `rgba(${GOLD},0.4)`); dl.addColorStop(1, `rgba(${GOLD},0)`);
  x.strokeStyle = dl; x.lineWidth = 5; x.beginPath(); x.moveTo(W * 0.05, cy); x.lineTo(W * 0.95, cy); x.stroke();
  x.save(); x.translate(cx, cy); x.rotate(Math.PI / 4); x.fillStyle = "#171027"; x.strokeStyle = `rgba(${GOLD},0.95)`; x.lineWidth = 6; x.fillRect(-18, -18, 36, 36); x.strokeRect(-18, -18, 36, 36); x.restore();

  // a zone: a glowing frame with corner brackets, a faint inner wash and an icon
  const zone = (owner, kind, i, label) => {
    const { x: zx, z: zz } = zoneXZ(owner, kind, i);
    const [px, pz] = toPx(zx, zz);
    const w = CARD.w * PX * 1.06, h = CARD.h * PX * 1.06, col = owner === 0 ? GOLD : PINK;
    x.save(); x.translate(px, pz); if (owner === 1) x.rotate(Math.PI);
    const wash = x.createLinearGradient(0, -h / 2, 0, h / 2); wash.addColorStop(0, `rgba(${col},0.10)`); wash.addColorStop(1, `rgba(${col},0.02)`);
    x.fillStyle = wash; rr(x, -w / 2, -h / 2, w, h, 16); x.fill();
    x.shadowColor = `rgba(${col},0.75)`; x.shadowBlur = 18;                          // the glow
    x.lineWidth = 5; x.strokeStyle = `rgba(${col},0.9)`; rr(x, -w / 2, -h / 2, w, h, 16); x.stroke();
    x.shadowBlur = 0; x.lineWidth = 2; x.strokeStyle = `rgba(${col},0.38)`; rr(x, -w / 2 + 12, -h / 2 + 12, w - 24, h - 24, 10); x.stroke();
    x.lineWidth = 9; x.lineCap = "round"; x.strokeStyle = `rgba(255,240,200,0.9)`;      // corner brackets
    const b = 34;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { x.beginPath(); x.moveTo(sx * w / 2, sy * (h / 2 - b)); x.lineTo(sx * w / 2, sy * h / 2); x.lineTo(sx * (w / 2 - b), sy * h / 2); x.stroke(); }
    x.strokeStyle = `rgba(${col},0.4)`; x.fillStyle = `rgba(${col},0.4)`;
    ICON[kind](x, w * 0.5);
    if (label) { x.font = "700 34px system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.letterSpacing = "4px"; x.fillStyle = `rgba(${col},0.62)`; x.fillText(label, 0, h * 0.36); }
    x.restore();
  };
  for (const owner of [0, 1]) {
    for (let i = 0; i < 5; i++) { zone(owner, "mz", i); zone(owner, "sz", i); }
    zone(owner, "gy", 0, "GRAVE"); zone(owner, "deck", 0, "DECK");
    zone(owner, "extra", 0, "EXTRA");
  }
  // the border: a gold double frame with corner ornaments, and a dark edge inside the cut
  const inset = 22;
  x.save();
  const bg = x.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#fff0b0"); bg.addColorStop(0.5, "#c9922a"); bg.addColorStop(1, "#fff0b0");
  x.strokeStyle = bg; x.lineWidth = 12; rr(x, inset, inset, W - inset * 2, H - inset * 2, 34); x.stroke();
  x.lineWidth = 3; x.strokeStyle = `rgba(${GOLD},0.55)`; rr(x, inset + 22, inset + 22, W - (inset + 22) * 2, H - (inset + 22) * 2, 22); x.stroke();
  for (const [ox, oy, sx, sy] of [[inset, inset, 1, 1], [W - inset, inset, -1, 1], [W - inset, H - inset, -1, -1], [inset, H - inset, 1, -1]]) {
    x.save(); x.translate(ox, oy); x.scale(sx, sy);
    x.fillStyle = bg; x.beginPath(); x.moveTo(0, 0); x.lineTo(96, 0); x.lineTo(0, 96); x.closePath(); x.globalAlpha = 0.9; x.fill();
    x.globalAlpha = 1; x.fillStyle = "#171027"; x.beginPath(); x.moveTo(26, 26); x.lineTo(62, 26); x.lineTo(26, 62); x.closePath(); x.fill();
    x.restore();
  }
  x.restore();
  const vg = x.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.62);   // a soft vignette
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.5)");
  x.fillStyle = vg; x.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---- A generated card face ------------------------------------------------------------------------------------------
const FRAME = { normal: ["#d9b44a", "#8a6a1c"], fusion: ["#9b59b6", "#5b2c6f"], synchro: ["#f8f9fa", "#dcdde1"], ritual: ["#2980b9", "#1a5276"], spell: ["#2fb592", "#126650"], trap: ["#b9569a", "#6a2056"] };

/** A 400 × 583 canvas showing [def] (name, level, ATK/DEF, effect text) in a made-up frame. */
export function drawCardFace(def, extra = {}) {
  const W = 400, H = 583;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  const frameKey = def.sub === "fusion" ? "fusion" : def.sub === "synchro" ? "synchro" : def.sub === "ritual" ? "ritual" : def.kind === "monster" ? "normal" : def.kind;
  const [c1, c2] = FRAME[frameKey] || FRAME.normal;
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  x.fillStyle = g; rr(x, 0, 0, W, H, 18); x.fill();
  x.fillStyle = "rgba(255,255,255,0.88)"; rr(x, 22, 24, W - 44, 50, 6); x.fill();                 // name bar
  x.fillStyle = "#1b1424"; x.textBaseline = "middle"; x.textAlign = "left";
  let size = 30; x.font = `700 ${size}px system-ui, sans-serif`;
  while (x.measureText(def.name).width > W - 70 && size > 14) { size -= 1; x.font = `700 ${size}px system-ui, sans-serif`; }
  x.fillText(def.name, 34, 50);
  // the picture area: a soft emblem, not a copy of any card art
  const a = x.createRadialGradient(W / 2, 220, 10, W / 2, 220, 190);
  a.addColorStop(0, "rgba(255,255,255,0.55)"); a.addColorStop(1, "rgba(30,20,50,0.9)");
  x.fillStyle = a; x.fillRect(48, 112, W - 96, 220);
  x.strokeStyle = "rgba(0,0,0,0.5)"; x.lineWidth = 4; x.strokeRect(48, 112, W - 96, 220);
  x.fillStyle = "rgba(20,12,36,0.55)"; x.font = "700 110px system-ui, sans-serif"; x.textAlign = "center";
  x.fillText(def.kind === "monster" ? (def.attr || "?")[0] : def.kind === "spell" ? "✦" : "⚡", W / 2, 224);
  if (def.kind === "monster") {
    x.textAlign = "right"; x.fillStyle = "#fff"; x.font = "700 24px system-ui, sans-serif";
    x.fillText("★".repeat(Math.min(def.level, 8)), W - 30, 94);
  } else {
    x.textAlign = "right"; x.fillStyle = "#fff"; x.font = "700 22px system-ui, sans-serif";
    x.fillText(`[${def.kind === "spell" ? "SPELL" : "TRAP"}${def.sub === "quick" ? " · QUICK-PLAY" : ""}]`, W - 30, 94);
  }
  // text box
  x.fillStyle = "rgba(255,248,226,0.94)"; rr(x, 30, 350, W - 60, 190, 6); x.fill();
  x.fillStyle = "#2a2132"; x.textAlign = "left"; x.textBaseline = "top"; x.font = "600 21px system-ui, sans-serif";
  const body = def.kind === "monster" ? `[${def.type} / ${def.attr}]${def.text ? " " + def.text : ""}` : def.text || "";
  let line = "", y = 362;
  for (const word of body.split(/\s+/)) {
    const test = line ? line + " " + word : word;
    if (x.measureText(test).width > W - 90 && line) { x.fillText(line, 42, y); y += 25; line = word; } else line = test;
  }
  if (line) x.fillText(line, 42, y);
  if (def.kind === "monster") {
    x.textAlign = "right"; x.textBaseline = "alphabetic"; x.font = "800 25px system-ui, sans-serif";
    x.fillStyle = "#1b1424";
    x.fillText(`ATK/${def.atk}  DEF/${def.def}`, W - 42, 528);
  }
  if (extra.badge) { x.fillStyle = "#fff"; x.textAlign = "left"; x.font = "600 14px system-ui"; x.fillText(extra.badge, 34, 560); }
  return cv;
}
