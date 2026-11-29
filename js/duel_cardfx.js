// What famous cards look like when they act. `SPELLS[id]` plays when the card resolves; attacks are styled by the monster (a few
// have their own look, the rest by Type). Everything here is pure visuals: the engine already decided what happens.
import * as THREE from "three";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const up = (v, y) => V(v.x, v.y + y, v.z);
const COLORS = { LIGHT: 0xfff0b0, DARK: 0xb070ff, FIRE: 0xff7a3a, WATER: 0x4aa8ff, EARTH: 0xd2a35c, WIND: 0x6fe0a0, DIVINE: 0xffd24a };

/** `c` is the scene's toolbox: kit (beams, bolts, vortex, dome, orb, shatter, wash), the small effects (flash, burst, ring, slash), positions and timing. */
export function createCardFx(c) {
  const { kit, flash, burst, ring, slash, sleep, sfx, env } = c;
  const snd = (k, v = 1) => env.sound.synth(k, v);
  const hit = (p, color, big = false) => { flash(p, color, big ? 0.3 : 0.2, 0.5); ring(p, color, big ? 0.3 : 0.2, 0.5); burst(p, { count: big ? 36 : 22, color, speed: 0.3 }); };

  const SPELLS = {
    async raigeki(dc) {
      kit.wash(0xcfe6ff, 0.75, 3.2); snd("zap"); setTimeout(() => snd("boom", 0.6), 160); env.pulse(0.7, 90);
      for (const m of c.field(1 - dc.v.ctrl, "mz")) { const t = c.cardPos(m); kit.bolt(V(t.x + (Math.random() - 0.5) * 0.06, 0.55, t.z), t, { color: 0xdff0ff, spread: 0.12, dur: 0.45 }); hit(t, 0xcfe6ff); }
      await sleep(0.7);
    },
    async dark_hole(dc) {
      kit.vortex(V(0, 0, 0), { size: 0.75, dur: 1.4, spin: 5 }); kit.wash(0x5a2cff, 0.25, 1.6); snd("vortex");
      let i = 0;
      for (const p of [0, 1]) for (const m of c.field(p, "mz")) { const t = c.cardPos(m); setTimeout(() => kit.orb(t, V(0, 0.02, 0), { color: 0xb070ff, size: 0.06, dur: 0.55 }), i++ * 60); }
      await sleep(1.1);
    },
    async pot_of_greed(dc) {
      const at = c.cardPos(dc), tohand = c.handPos(dc.v.ctrl);
      kit.wash(0x7dffc4, 0.2, 2.2); ring(at, 0x7dffc4, 0.3, 0.7); burst(at, { count: 44, color: 0x7dffc4, speed: 0.22, gravity: -0.25, life: 1.1 });
      for (let i = 0; i < 4; i++) setTimeout(() => kit.orb(at, up(tohand, 0.03), { color: 0xb4ffe0, size: 0.045, dur: 0.6 }), i * 90);
      sfx("twinkle", 0.6, 1.2); await sleep(0.7);
    },
    async graceful_charity(dc) {
      const at = c.cardPos(dc), tohand = c.handPos(dc.v.ctrl), deck = c.deckPos(dc.v.ctrl);
      ring(at, 0xffb8e8, 0.26, 0.7); kit.wash(0xffc8f0, 0.14, 2);
      for (let i = 0; i < 3; i++) setTimeout(() => kit.orb(up(deck, 0.03), up(tohand, 0.03), { color: 0xffc8f0, size: 0.05, dur: 0.5 }), i * 110);
      sfx("twinkle", 0.5, 1.4); await sleep(0.6);
    },
    async mirror_force(dc) {
      const mine = dc.v.ctrl ?? 0;
      sfx("shimmer", 0.7, 1.4); kit.wash(0xbfe2ff, 0.35, 2.4); env.pulse(0.5, 60);
      for (const m of c.field(1 - mine, "mz")) { const t = c.cardPos(m); kit.dome(t, { color: 0xbfe2ff, size: 0.2, dur: 0.9 }); kit.ribbon(c.cardPos(dc), t, { color: 0xdff0ff, width: 0.025, dur: 0.5 }); hit(t, 0xbfe2ff); }
      kit.dome(V(0, 0, (1 - mine) * 0 + (mine === 0 ? -0.08 : 0.08)), { color: 0x9fd8ff, size: 0.62, dur: 1.0 });
      await sleep(0.8);
    },
    async magic_cylinder(dc) {
      const att = c.lastAttacker && c.lastAttacker(), lp = c.lpPos(att ? att.v.ctrl : 1 - dc.v.ctrl);
      const at = c.cardPos(dc);
      ring(at, 0x78c8ff, 0.32, 0.6); sfx("shimmer", 0.6, 1.1);
      if (att) { const t = c.cardPos(att); kit.orb(t, at, { color: 0x78c8ff, size: 0.07, dur: 0.4 }); setTimeout(() => kit.orb(at, lp, { color: 0xffffff, size: 0.09, dur: 0.45 }), 350); }
      await sleep(0.9);
    },
    async sakuretsu_armor(dc) {
      const att = c.lastAttacker && c.lastAttacker();
      if (!att) return;
      const t = c.cardPos(att);
      kit.wash(0xffa060, 0.45, 3); snd("boom"); hit(t, 0xff9050, true); ring(t, 0xffffff, 0.4, 0.5);
      for (let i = 0; i < 5; i++) kit.bolt(up(t, 0.02), V(t.x + (Math.random() - 0.5) * 0.3, 0.1, t.z + (Math.random() - 0.5) * 0.2), { color: 0xffb070, dur: 0.3, spread: 0.2, glow: false });
      await sleep(0.6);
    },
    async trap_hole(dc) {
      const t = c.lastSummoned && c.lastSummoned();
      if (t) { const p = c.cardPos(t); kit.vortex(p, { size: 0.24, dur: 1.0, spin: 6 }); snd("vortex", 0.7); }
      await sleep(0.8);
    },
    async bottomless_trap_hole(dc) { return SPELLS.trap_hole(dc); },
    async monster_reborn(dc) {
      const from = c.gyPos(dc.v.ctrl);
      const t = c.targetOf(dc.uid) != null ? c.cardPos(c.dc(c.targetOf(dc.uid))) : from;
      kit.wash(0xffd970, 0.25, 2); sfx("reveal_big", 0.5, 1.2);
      kit.ribbon(V(t.x, 0.0, t.z), V(t.x, 0.38, t.z), { color: 0xffe6a0, width: 0.1, dur: 1.0, grow: 0.3, pulse: false }); ring(t, 0xffd970, 0.34, 0.9);
      burst(t, { count: 48, color: 0xffe6a0, speed: 0.18, gravity: -0.2, life: 1.2 });
      await sleep(0.9);
    },
    async heavy_storm(dc) {
      kit.wash(0xb0ffd8, 0.22, 2);
      let i = 0;
      for (const p of [1, 0]) for (const k of c.field(p, "sz")) { const t = c.cardPos(k); setTimeout(() => { ring(t, 0xb0ffd8, 0.22, 0.6); burst(t, { count: 20, color: 0xb0ffd8, speed: 0.3 }); }, i++ * 70); }
      sfx("whoosh", 0.7, 0.7); await sleep(0.8);
    },
    async mystical_space_typhoon(dc) {
      const tg = c.targetOf(dc.uid), t = tg != null ? c.cardPos(c.dc(tg)) : c.cardPos(dc);
      ring(t, 0x9fe8ff, 0.3, 0.6); ring(t, 0xffffff, 0.2, 0.5); burst(t, { count: 30, color: 0x9fe8ff, speed: 0.35 }); sfx("whoosh", 0.6, 1.2); await sleep(0.55);
    },
    async fissure(dc) {
      const z = (1 - dc.v.ctrl) === 0 ? 0.1 : -0.1;
      kit.wash(0xffa060, 0.3, 2.4); env.pulse(0.6, 80); snd("boom", 0.8);
      slash(V(-0.3, 0.02, z - 0.02), V(0.3, 0.02, z + 0.02), 0xff8040, 0.5); slash(V(-0.25, 0.02, z + 0.04), V(0.28, 0.02, z - 0.03), 0xffc080, 0.45);
      burst(V(0, 0.02, z), { count: 40, color: 0xffa060, speed: 0.3 }); await sleep(0.6);
    },
    async polymerization(dc) {
      const at = c.cardPos(dc);
      kit.wash(0xc9a0ff, 0.28, 1.8); kit.vortex(V(0, 0, 0), { size: 0.42, dur: 1.1, color: 0xc9a0ff, spin: -6 });
      for (const [col, d] of [[0x78c8ff, 0], [0xff78dc, 120], [0xffcd50, 240]]) setTimeout(() => ring(V(0, 0.02, 0), col, 0.5, 0.9), d);
      sfx("shimmer", 0.6, 0.9); await sleep(0.8);
    },
    async swords_of_revealing_light(dc) {
      const side = 1 - dc.v.ctrl, z = side === 0 ? 0.1 : -0.1;
      kit.wash(0xfff0b0, 0.3, 2);
      for (let i = 0; i < 7; i++) { const x = -0.27 + i * 0.09; setTimeout(() => { kit.ribbon(V(x, 0.5, z), V(x, 0.0, z), { color: 0xfff0b0, width: 0.03, dur: 0.7, grow: 0.15, pulse: false }); ring(V(x, 0.02, z), 0xfff0b0, 0.14, 0.5); }, i * 70); }
      sfx("shimmer", 0.6, 1.5); await sleep(0.9);
    },
    async change_of_heart(dc) {
      const tg = c.targetOf(dc.uid); if (tg == null) return;
      const t = c.cardPos(c.dc(tg));
      kit.wash(0xff78dc, 0.22, 2); ring(t, 0xff78dc, 0.3, 0.8); burst(t, { count: 30, color: 0xff9ad0, speed: 0.2, gravity: -0.2, life: 1 });
      kit.orb(t, c.zonePos(dc.v.ctrl ?? 0, "mz", 2), { color: 0xff9ad0, size: 0.08, dur: 0.6 }); sfx("twinkle", 0.6, 0.9); await sleep(0.7);
    },
    async hinotama(dc) { return SPELLS._burn(dc, 0xff7a3a); },
    async final_flame(dc) { return SPELLS._burn(dc, 0xff5a20); },
    async sparks(dc) { return SPELLS._burn(dc, 0xffe070); },
    async ookazi(dc) { return SPELLS._burn(dc, 0xff6a2a); },
    async _burn(dc, color) {
      const lp = c.lpPos(1 - dc.v.ctrl);
      kit.orb(c.cardPos(dc), lp, { color, size: 0.09, dur: 0.5 }); await sleep(0.45); hit(lp, color, true); kit.wash(color, 0.15, 3); await sleep(0.2);
    },
    async dian_keto_the_cure_master(dc) { return SPELLS._heal(dc); },
    async goblins_secret_remedy(dc) { return SPELLS._heal(dc); },
    async red_medicine(dc) { return SPELLS._heal(dc); },
    async _heal(dc) {
      const lp = c.lpPos(dc.v.ctrl);
      kit.orb(c.cardPos(dc), lp, { color: 0x7dffc4, size: 0.08, dur: 0.5 }); await sleep(0.45); ring(lp, 0x7dffc4, 0.26, 0.7); kit.wash(0x7dffc4, 0.14, 2.4);
    },
    async solemn_judgment(dc) { kit.wash(0xffd970, 0.45, 2.2); ring(c.cardPos(dc), 0xffd970, 0.5, 0.9); sfx("reveal_big", 0.5, 1); await sleep(0.7); },
    async magic_jammer(dc) { kit.wash(0x6a8cff, 0.3, 2.4); ring(c.cardPos(dc), 0x6a8cff, 0.36, 0.7); sfx("rip", 0.4, 0.6); await sleep(0.6); },
    async seven_tools_of_the_bandit(dc) { return SPELLS.magic_jammer(dc); },
    async horn_of_heaven(dc) { return SPELLS.solemn_judgment(dc); },
  };
  SPELLS.dian_keto = SPELLS.dian_keto_the_cure_master;

  /** The look of an attack landing: by monster. Returns after the visual has had time to read. */
  async function attack(a, from, t) {
    const d = a.def, col = COLORS[d.attr] || 0xffa070, F = up(from, 0.04), T = up(t, 0.03);
    const style = ({ blue_eyes_white_dragon: "breath", blue_eyes_ultimate_dragon: "triple", red_eyes_black_dragon: "fire", dark_magician: "orb", summoned_skull: "bolt", exodia_the_forbidden_one: "orb" })[d.id]
      || ({ Dragon: "breath", Wyrm: "breath", Spellcaster: "orb", Thunder: "bolt", Fiend: "bolt", Zombie: "bolt", Machine: "laser", Aqua: "wave", Fish: "wave", "Sea Serpent": "wave", Pyro: "fire" })[d.type] || "slash";
    snd(({ breath: "boom", triple: "boom", fire: "boom", orb: "zap", bolt: "zap", laser: "zap", wave: "slash", slash: "slash" })[style], 0.8);
    if (style === "breath") { kit.ribbon(F, T, { color: d.id === "blue_eyes_white_dragon" ? 0xcfe8ff : col, width: 0.07, dur: 0.5, grow: 0.14 }); kit.wash(d.id === "blue_eyes_white_dragon" ? 0x9fd0ff : col, 0.2, 3); }
    else if (style === "triple") { for (const o of [-0.05, 0, 0.05]) kit.ribbon(V(F.x + o, F.y, F.z), V(T.x + o * 0.5, T.y, T.z), { color: 0xcfe8ff, width: 0.05, dur: 0.5, grow: 0.12 }); kit.wash(0x9fd0ff, 0.3, 2.6); }
    else if (style === "fire") { kit.orb(F, T, { color: 0xff7a3a, size: 0.1, dur: 0.3 }); kit.ribbon(F, T, { color: 0xff9a50, width: 0.05, dur: 0.45, grow: 0.12 }); kit.wash(0xff7a3a, 0.2, 3); }
    else if (style === "orb") { kit.orb(F, T, { color: d.id === "exodia_the_forbidden_one" ? 0xffe070 : 0xc080ff, size: 0.1, dur: 0.3 }); kit.ribbon(F, T, { color: 0xd8a8ff, width: 0.03, dur: 0.4, grow: 0.1 }); }
    else if (style === "bolt") { kit.bolt(F, T, { color: 0xd8a8ff, dur: 0.4, spread: 0.14 }); kit.wash(0xb070ff, 0.15, 3.5); }
    else if (style === "laser") { kit.ribbon(F, T, { color: 0x78e8ff, width: 0.025, dur: 0.3, grow: 0.05 }); }
    else if (style === "wave") { ring(F, 0x4aa8ff, 0.3, 0.4); kit.orb(F, T, { color: 0x6ac0ff, size: 0.09, dur: 0.3 }); }
    else { slash(F, T, col, 0.32); slash(V(F.x, F.y, F.z + 0.02), V(T.x + 0.02, T.y, T.z), 0xffffff, 0.25); }
    ring(T, col, 0.22, 0.45);
  }
  return { SPELLS, attack, has: (id) => !!SPELLS[id] && id[0] !== "_" };
}
