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

/** The playmat texture: a dark mat with gold zone outlines. */
export function drawMat() {
  const PX = 2800, W = Math.round(MAT.w * PX), H = Math.round(MAT.d * PX);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  const toPx = (mx, mz) => [(mx + MAT.w / 2) * PX, (mz + MAT.d / 2) * PX];
  const g = x.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, W * 0.62);
  g.addColorStop(0, "#241a3d"); g.addColorStop(0.6, "#150f27"); g.addColorStop(1, "#0a0716");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // a faint ring and a centre line
  x.save(); x.globalAlpha = 0.16; x.strokeStyle = "#c9a8ff"; x.lineWidth = 6;
  x.beginPath(); x.arc(W / 2, H / 2, H * 0.34, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.moveTo(W * 0.06, H / 2); x.lineTo(W * 0.94, H / 2); x.stroke();
  x.restore();
  const zone = (owner, kind, i, label, alpha = 1) => {
    const { x: cx, z: cz } = zoneXZ(owner, kind, i);
    const [px, pz] = toPx(cx, cz);
    const w = CARD.w * PX * 1.06, h = CARD.h * PX * 1.06;
    x.save();
    x.translate(px, pz);
    if (owner === 1) x.rotate(Math.PI);
    x.globalAlpha = alpha;
    x.fillStyle = "rgba(255,255,255,0.035)"; rr(x, -w / 2, -h / 2, w, h, 14); x.fill();
    x.lineWidth = 5; x.strokeStyle = owner === 0 ? "rgba(255,205,80,0.85)" : "rgba(255,120,220,0.7)";
    rr(x, -w / 2, -h / 2, w, h, 14); x.stroke();
    if (label) {
      x.fillStyle = owner === 0 ? "rgba(255,205,80,0.55)" : "rgba(255,120,220,0.5)";
      x.font = "600 38px system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(label, 0, 0);
    }
    x.restore();
  };
  for (const owner of [0, 1]) {
    for (let i = 0; i < 5; i++) { zone(owner, "mz", i); zone(owner, "sz", i); }
    zone(owner, "gy", 0, "GRAVE");
    zone(owner, "deck", 0, "DECK");
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---- A generated card face ------------------------------------------------------------------------------------------
const FRAME = { normal: ["#d9b44a", "#8a6a1c"], spell: ["#2fb592", "#126650"], trap: ["#b9569a", "#6a2056"] };

/** A 400 × 583 canvas showing [def] (name, level, ATK/DEF, effect text) in a made-up frame. */
export function drawCardFace(def, extra = {}) {
  const W = 400, H = 583;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  const [c1, c2] = FRAME[def.kind === "monster" ? "normal" : def.kind];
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
