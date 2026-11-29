// Visual building blocks for the duel: beams, lightning, vortexes, domes, card shatter and screen washes.
// Everything is additive (or a plain dark disc), time-based, and removed by itself. Positions are in the mat's coordinates (`root`).
import * as THREE from "three";

export function createFxKit({ root, camera, CARD, plainTex }) {
  const items = [];
  const cache = {};
  const tex = (name, w, h, paint) => {
    if (cache[name]) return cache[name];
    const c = document.createElement("canvas"); c.width = w; c.height = h; paint(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (cache[name] = t);
  };
  const add = (map, color, op = 1) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: op, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  const rand = (a, b) => a + Math.random() * (b - a);
  const dispose = (o) => { o.parent?.remove(o); o.traverse?.((m) => { m.geometry?.dispose?.(); if (m.material && !m.material.userData?.shared) m.material.dispose?.(); }); };

  // ---- textures -------------------------------------------------------------------------------------------------------
  const beamTex = () => tex("beamH", 128, 64, (x, w, h) => {                       // soft across the width (y), a little fade at both ends (x)
    const v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(0, "rgba(255,255,255,0)"); v.addColorStop(0.35, "rgba(255,255,255,0.55)"); v.addColorStop(0.5, "rgba(255,255,255,1)"); v.addColorStop(0.65, "rgba(255,255,255,0.55)"); v.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = v; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "destination-in";
    const e = x.createLinearGradient(0, 0, w, 0); e.addColorStop(0, "rgba(0,0,0,0)"); e.addColorStop(0.1, "rgba(0,0,0,1)"); e.addColorStop(0.9, "rgba(0,0,0,1)"); e.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = e; x.fillRect(0, 0, w, h);
  });
  const glowTex = () => tex("glow", 128, 128, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.3, "rgba(255,255,255,0.45)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
  const swirlTex = () => tex("swirl", 256, 256, (x, w, h) => {                      // a dark spiral: used for Dark Hole and friends
    const cx = w / 2, cy = h / 2;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, w / 2); g.addColorStop(0, "rgba(6,0,18,0.95)"); g.addColorStop(0.6, "rgba(40,10,70,0.7)"); g.addColorStop(1, "rgba(60,20,110,0)");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.lineCap = "round";
    for (let arm = 0; arm < 5; arm++) {
      x.beginPath();
      for (let t = 0; t <= 1; t += 0.02) { const a = arm * 1.2566 + t * 5.2, r = t * w * 0.46; const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r; t ? x.lineTo(px, py) : x.moveTo(px, py); }
      x.strokeStyle = "rgba(190,120,255,0.55)"; x.lineWidth = 5; x.stroke();
      x.strokeStyle = "rgba(255,255,255,0.35)"; x.lineWidth = 1.6; x.stroke();
    }
  });
  const washTex = () => tex("wash", 256, 256, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.5); g.addColorStop(0, "rgba(255,255,255,0.55)"); g.addColorStop(0.6, "rgba(255,255,255,0.75)"); g.addColorStop(1, "rgba(255,255,255,0.95)");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });

  // ---- screen wash (head-locked) ----------------------------------------------------------------------------------------
  const washMat = new THREE.MeshBasicMaterial({ map: washTex(), color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const washMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), washMat);
  washMesh.renderOrder = 199; washMesh.visible = false; washMesh.frustumCulled = false;
  if (camera) { camera.add(washMesh); washMesh.position.set(0, 0, -0.29); }
  let washK = 0, washDecay = 3;
  /** A colour wash over the whole view that fades out: lightning flash, a green glow, a violet pulse... */
  function wash(color = 0xffffff, strength = 0.6, decay = 3) { washMat.color.set(color); washK = Math.max(washK, strength); washDecay = decay; }

  // ---- beams -----------------------------------------------------------------------------------------------------------
  const X = new THREE.Vector3(1, 0, 0), q = new THREE.Quaternion();
  /** A glowing ribbon from [a] to [b] (two crossed planes, so it reads from any side). */
  function ribbon(a, b, { color = 0xffffff, width = 0.03, dur = 0.5, grow = 0.18, pulse = true } = {}) {
    const dir = new THREE.Vector3().subVectors(b, a), len = Math.max(0.001, dir.length());
    const g = new THREE.Group();
    for (const rot of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), add(beamTex(), color));
      m.rotation.x = rot; g.add(m);
    }
    g.position.copy(a).add(b).multiplyScalar(0.5);
    q.setFromUnitVectors(X, dir.clone().normalize()); g.quaternion.copy(q);
    g.renderOrder = 60; g.traverse((o) => { o.renderOrder = 60; });
    root.add(g);
    items.push({ kind: "ribbon", g, age: 0, dur, len, width, grow, pulse, mats: g.children.map((c) => c.material) });
    return g;
  }
  /** A jagged bolt of lightning, redrawn a few times while it lasts. */
  function bolt(a, b, { color = 0xcfe8ff, segs = 9, dur = 0.35, spread = 0.1, glow = true } = {}) {
    const n = segs + 1;
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const line = new THREE.Line(geo, mat); line.renderOrder = 61; line.frustumCulled = false;
    const line2 = new THREE.Line(geo, mat); line2.renderOrder = 61; line2.frustumCulled = false; line2.position.set(0.0012, 0.0012, 0);
    root.add(line, line2);
    const it = { kind: "bolt", line, line2, geo, mat, a: a.clone(), b: b.clone(), n, age: 0, dur, spread, redraw: 0 };
    redrawBolt(it);
    items.push(it);
    if (glow) ribbon(a, b, { color, width: 0.012, dur: dur * 0.8, grow: 0.1, pulse: false });
  }
  function redrawBolt(it) {
    const arr = it.geo.attributes.position.array, len = it.a.distanceTo(it.b);
    for (let i = 0; i < it.n; i++) {
      const t = i / (it.n - 1), edge = Math.sin(Math.PI * t);
      arr[i * 3] = it.a.x + (it.b.x - it.a.x) * t + (i && i < it.n - 1 ? rand(-1, 1) * it.spread * len * edge * 0.6 : 0);
      arr[i * 3 + 1] = it.a.y + (it.b.y - it.a.y) * t + (i && i < it.n - 1 ? rand(-1, 1) * it.spread * len * edge * 0.3 : 0);
      arr[i * 3 + 2] = it.a.z + (it.b.z - it.a.z) * t + (i && i < it.n - 1 ? rand(-1, 1) * it.spread * len * edge * 0.6 : 0);
    }
    it.geo.attributes.position.needsUpdate = true;
  }

  // ---- discs and domes ---------------------------------------------------------------------------------------------------
  /** A dark swirling vortex lying on the mat (Dark Hole, Trap Hole...). */
  function vortex(pos, { size = 0.3, dur = 1.0, color = 0xffffff, spin = 4 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ map: swirlTex(), color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(pos.x, 0.007, pos.z); m.renderOrder = 55; m.scale.setScalar(0.01);
    root.add(m);
    items.push({ kind: "vortex", m, mat, age: 0, dur, size, spin });
  }
  /** A glowing hemisphere that swells and fades (Mirror Force's barrier, Sakuretsu...). */
  function dome(pos, { color = 0x9fd8ff, size = 0.35, dur = 0.9 } = {}) {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    const grid = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    g.add(shell, grid); g.position.set(pos.x, 0.004, pos.z); g.renderOrder = 58; g.traverse((o) => { o.renderOrder = 58; });
    root.add(g);
    items.push({ kind: "dome", g, shell, grid, age: 0, dur, size });
  }
  /** A soft glowing ball that can travel from [a] to [b] (fireballs, magic orbs). */
  function orb(a, b, { color = 0xffa040, size = 0.05, dur = 0.45, trail = true } = {}) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    m.position.copy(a); m.scale.setScalar(size); m.renderOrder = 62;
    root.add(m);
    items.push({ kind: "orb", m, a: a.clone(), b: b.clone(), age: 0, dur, size, color, trail, last: 0 });
  }

  // ---- card shatter ------------------------------------------------------------------------------------------------------
  /** Break a face-up card into pieces that fly out and fall (the card's own group is hidden by the caller for a moment). */
  function shatter(dc, { cols = 4, rows = 5, power = 1, color = 0xffa060 } = {}) {
    const map = plainTex(dc.f);
    if (!map) return false;
    const g = new THREE.Group();
    g.position.copy(dc.group.position); g.quaternion.copy(dc.group.quaternion); g.scale.copy(dc.group.scale);
    const cw = CARD.w / cols, ch = CARD.h / rows, parts = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const geo = new THREE.PlaneGeometry(cw, ch), uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (i + uv.getX(k)) / cols, (rows - 1 - j + uv.getY(k)) / rows);
      const mat = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, toneMapped: false });
      const m = new THREE.Mesh(geo, mat);
      const px = (i + 0.5) * cw - CARD.w / 2, py = CARD.h / 2 - (j + 0.5) * ch;
      m.position.set(px, py, 0); m.renderOrder = 57;
      const out = new THREE.Vector2(px, py).normalize().multiplyScalar(rand(0.05, 0.16) * power);
      parts.push({ m, vx: out.x + rand(-0.03, 0.03), vy: out.y + rand(-0.03, 0.03), vz: rand(0.12, 0.34) * power, sx: rand(-7, 7), sy: rand(-7, 7), sz: rand(-5, 5) });
      g.add(m);
    }
    root.add(g);
    items.push({ kind: "shatter", g, parts, age: 0, dur: 0.95 });
    return true;
  }

  // ---- the frame loop ---------------------------------------------------------------------------------------------------
  function update(dt) {
    if (washK > 0.003) { washK = Math.max(0, washK - dt * washDecay); washMesh.visible = true; washMat.opacity = washK; } else if (washMesh.visible) { washMesh.visible = false; washMat.opacity = 0; }
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.age += dt;
      const k = Math.min(1, it.age / it.dur);
      if (it.kind === "ribbon") {
        const grow = Math.min(1, it.age / Math.max(0.001, it.grow)), fade = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55, w = it.width * (it.pulse ? 1 + 0.25 * Math.sin(it.age * 40) : 1) * (0.5 + 0.5 * Math.min(1, it.age / 0.06)) * (1 - 0.5 * k);
        it.g.scale.set(it.len * grow, w, w);
        for (const m of it.mats) m.opacity = fade;
        // (planes are unit squares: scale.y / scale.z are the widths of the two crossed planes)
      } else if (it.kind === "bolt") {
        it.redraw -= dt; if (it.redraw <= 0) { redrawBolt(it); it.redraw = 0.045; }
        it.mat.opacity = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
      } else if (it.kind === "vortex") {
        const open = Math.min(1, it.age / 0.25), close = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
        it.m.scale.setScalar(it.size * (0.1 + 0.9 * open) * (0.6 + 0.4 * close)); it.m.rotation.z += dt * it.spin; it.mat.opacity = 0.95 * close * open;
      } else if (it.kind === "dome") {
        const e = 1 - Math.pow(1 - Math.min(1, k * 1.6), 3);
        it.g.scale.setScalar(it.size * (0.35 + 0.65 * e)); const f = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
        it.shell.material.opacity = 0.22 * f; it.grid.material.opacity = 0.7 * f;
      } else if (it.kind === "orb") {
        const e = k * k * (3 - 2 * k);
        it.m.position.lerpVectors(it.a, it.b, e); it.m.scale.setScalar(it.size * (1 + 0.4 * Math.sin(it.age * 30)));
        it.m.material.opacity = k > 0.9 ? 1 - (k - 0.9) / 0.1 : 1;
        if (it.trail && it.age - it.last > 0.03) { it.last = it.age; const t = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: it.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); t.position.copy(it.m.position); t.scale.setScalar(it.size * 0.6); t.renderOrder = 61; root.add(t); items.push({ kind: "puff", m: t, age: 0, dur: 0.3, size: it.size * 0.6 }); }
      } else if (it.kind === "puff") {
        it.m.material.opacity = 1 - k; it.m.scale.setScalar(it.size * (1 - 0.6 * k));
      } else if (it.kind === "shatter") {
        for (const p of it.parts) {
          p.vz -= 1.3 * dt;
          p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
          if (p.m.position.z < 0) { p.m.position.z = 0; p.vz *= -0.25; p.vx *= 0.6; p.vy *= 0.6; }
          p.m.rotation.x += p.sx * dt * (1 - k); p.m.rotation.y += p.sy * dt * (1 - k); p.m.rotation.z += p.sz * dt * (1 - k);
          p.m.material.opacity = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
        }
      }
      if (k >= 1) { dispose(it.g || it.line || it.m); if (it.line2) dispose(it.line2); items.splice(i, 1); }
    }
  }
  function clear() { for (const it of items.splice(0)) { dispose(it.g || it.line || it.m); if (it.line2) dispose(it.line2); } washK = 0; washMesh.visible = false; }
  function destroy() { clear(); washMesh.parent?.remove(washMesh); washMat.dispose(); }
  return { ribbon, bolt, vortex, dome, orb, shatter, wash, update, clear, destroy, glowTex };
}
