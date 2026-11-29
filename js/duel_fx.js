// Effect templates: describe a common effect as data and get the effect object the engine runs, instead of writing the
// functions by hand. Cards with unusual rules still write `{ speed, canActivate, resolve, ... }` themselves.
//
//   fx({ burn: 500 })                                          Hinotama
//   fx({ all: { who: 'opp' }, do: 'destroy' })                 Raigeki
//   fx({ target: { who: 'both' }, do: 'toHand', trigger: 'flip' })        Hane-Hane's Flip effect
//   fx({ speed: 2, when: { opp: 'attack' }, attack: 'negate' })           Negate Attack
//
// Pieces (combine what the card needs):
//   speed      1 (default for Spells/Flip) or 2 (Quick-Play Spells and Traps)
//   trigger    'flip' | 'sentToGy' (the engine's trigger names);   stays: true  (stays on the field after resolving)
//   when       the window a Trap answers: { opp: 'attack' } or { opp: 'summon', minAtk: 1000 }
//   burn n | heal n | draw n          damage the opponent / gain Life Points / draw cards
//   target sel | all sel | lowest sel   which cards it acts on: a chosen one, every one, the lowest-ATK one
//   do         what happens to them: 'destroy' | 'banish' | 'toHand' | 'attack' (to Attack Position) | 'defense'
//   attack     during an attack: 'negate' | 'negateEnd' (also ends the Battle Phase) | 'destroy' (the attacker) | 'reflect' (negate + damage = its ATK)
//   summoned   on a summon trap: 'destroy' | 'banish' the summoned monster
//   equip      { type, atk, def }: equip to your face-up monster of that type
//   field      { up: [types], down: [types] }: a Field Spell, ±200 ATK/DEF while face-up
// A selector `sel` is { who: 'opp'|'me'|'both', kind: 'monster'|'spell'|'trap'|'spelltrap', faceUp, pos, type, other }.

const sides = (who, ctrl) => (who === 'me' ? [ctrl] : who === 'both' ? [0, 1] : [1 - ctrl]);

/** The cards a selector matches right now (never the card using it). */
export function pool(H, s, ctrl, self, sel = {}) {
  const kind = sel.kind || 'monster', out = [];
  for (const p of sides(sel.who || 'opp', ctrl)) {
    if (kind === 'monster') out.push(...H.monsters(s, p));
    else out.push(...H.spellTraps(s, p).filter((c) => (kind === 'spelltrap' || H.def(c).kind === kind)));
  }
  return out.filter((c) =>
    (!self || kind === 'monster' || c.uid !== self.uid) &&
    (!sel.faceUp || c.faceUp) &&
    (!sel.pos || c.pos === sel.pos) &&
    (!sel.type || H.def(c).type === sel.type) &&
    !(sel.isTarget && c.ctrl !== ctrl && c.faceUp && (H.def(c).effect?.targetImmune || H.hasDragonProtection?.(s, c)))
  );
}

const ACT = {
  destroy: (H, s, c) => H.destroy(s, c.uid),
  banish: (H, s, c) => H.banish(s, c.uid),
  toHand: (H, s, c) => H.toHand(s, c.uid),
  attack: (H, s, c) => H.setPosition(s, c.uid, 'atk'),
  defense: (H, s, c) => H.setPosition(s, c.uid, 'def'),
};
const onField = (c) => c && (c.loc === 'mz' || c.loc === 'sz');
const attackedByOpponent = (s, ctrl, ev) => ev && ev.kind === 'attackDeclared' && s.cards[ev.attacker] && s.cards[ev.attacker].ctrl !== ctrl;

export function fx(spec) {
  const e = { speed: spec.speed || 1 };
  if (spec.trigger) e.trigger = spec.trigger;
  if (spec.stays) e.stays = true;
  const sel = spec.target || spec.all || spec.lowest;
  const w = spec.when;
  if (w && w.opp === 'attack') e.trigger = 'attackDeclared';
  if (w && w.opp === 'summon') e.trigger = 'summoned';

  if (spec.target) e.targets = (H, s, ctrl, self) => pool(H, s, ctrl, self, { ...spec.target, isTarget: true }).map((c) => c.uid);

  e.canActivate = (H, s, ctrl, self, ev) => {
    if (w && w.opp === 'attack' && !attackedByOpponent(s, ctrl, ev)) return false;
    if (w && w.opp === 'summon') {
      const c = ev && ev.kind === 'summoned' && s.cards[ev.uid];
      if (!c || c.loc !== 'mz' || c.ctrl === ctrl || H.atk(c) < (w.minAtk || 0)) return false;
    }
    if (sel && !spec.trigger && !pool(H, s, ctrl, self, spec.target ? { ...sel, isTarget: true } : sel).length) return false;
    if (spec.draw && s.players[ctrl].deck.length < spec.draw) return false;
    if (spec.equip && !H.monsters(s, ctrl).some((c) => c.faceUp && H.def(c).type === spec.equip.type)) return false;
    return true;
  };

  if (spec.equip) {
    const q = spec.equip;
    e.targets = (H, s, ctrl) => H.monsters(s, ctrl).filter((c) => c.faceUp && H.def(c).type === q.type).map((c) => c.uid);
  }
  if (spec.field) {
    const { up = [], down = [] } = spec.field;
    e.stays = true;
    e.field = (d) => (d.kind !== 'monster' ? 0 : (up.includes(d.type) ? 200 : 0) - (down.includes(d.type) ? 200 : 0));
  }

  e.resolve = (H, s, link) => {
    const ctrl = link.ctrl, self = s.cards[link.uid];
    if (spec.burn) H.damage(s, 1 - ctrl, spec.burn);
    if (spec.heal) H.heal(s, ctrl, spec.heal);
    if (spec.draw) H.draw(s, ctrl, spec.draw);
    if (spec.equip) H.equip(s, link.uid, link.target, spec.equip.atk, spec.equip.def);
    if (spec.field) for (const c of H.spellTraps(s, ctrl)) if (c.uid !== link.uid && H.def(c).sub === 'field') H.destroy(s, c.uid);
    if (spec.attack && s.flow && s.flow.kind === 'attack') {
      const f = s.flow, a = s.cards[f.atk];
      if (spec.attack === 'negate' || spec.attack === 'negateEnd' || spec.attack === 'reflect') f.negated = true;
      if (spec.attack === 'negateEnd') f.endBattle = true;
      if (spec.attack === 'destroy') H.destroy(s, f.atk);
      if (spec.attack === 'reflect' && a && a.loc === 'mz') H.damage(s, 1 - ctrl, H.atk(a));
    }
    if (spec.summoned) {
      const c = link.trigger && s.cards[link.trigger.uid];
      if (c && c.loc === 'mz' && H.atk(c) >= (w.minAtk || 0)) ACT[spec.summoned](H, s, c);
    }
    if (spec.do && sel) {
      if (spec.target) { const c = s.cards[link.target]; if (onField(c)) ACT[spec.do](H, s, c); }
      else if (spec.all) for (const c of pool(H, s, ctrl, self, spec.all)) ACT[spec.do](H, s, c);
      else if (spec.lowest) {
        const list = pool(H, s, ctrl, self, spec.lowest).sort((a, b) => H.atk(a) - H.atk(b));
        if (list.length) ACT[spec.do](H, s, list[0]);
      }
    }
  };
  return e;
}
