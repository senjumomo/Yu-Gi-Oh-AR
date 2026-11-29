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
//   oppDraw n | oppDiscardRandom n     the opponent draws / discards at random
//   shuffle: true                      shuffle your Deck
//   when { opp: 'summon', maxAtk: n, maxDef: n }   a Summon Trap that checks the summoned monster's ATK (at most) or DEF (at most)
//   temp { atk, def }                  with a monster target: change its ATK/DEF until the End Phase (Rush Recklessly, Snake Fang...)
//   fieldMod { attr, atk, def } | { pos, def }   a Field Spell that changes ATK/DEF of every monster of an Attribute (or in a position)
//   equip { atk, def } without a type  equips to any of your face-up monsters
//   fromDeck { attr, maxAtk }          (with trigger 'sentToGy', onlyBattle: true) Special Summon one such monster from your Deck
//   trigger 'toAtk' | 'toDef'          when this card is changed from Defense to Attack / from Attack to face-up Defense Position
//   trigger 'battleDamage'             when this monster (or a monster you control, for a Continuous Trap's second effect) inflicts Battle Damage
//   a selector can say where: 'gy' (a card in a Graveyard; with do: 'toHand' it is added to its owner's hand)
//   target sel | all sel | lowest sel   which cards it acts on: a chosen one, every one, the lowest-ATK one
//   do         what happens to them: 'destroy' | 'banish' | 'toHand' | 'attack' (to Attack Position) | 'defense'
//   attack     during an attack: 'negate' | 'negateEnd' (also ends the Battle Phase) | 'destroy' (the attacker) | 'reflect' (negate + damage = its ATK)
//   summoned   on a summon trap: 'destroy' | 'banish' the summoned monster
//   equip      { type, atk, def }: equip to your face-up monster of that type
//   field      { up: [types], down: [types] }: a Field Spell, ±200 ATK/DEF while face-up
//   cost       paid when activated: { lp: n | 'half' } | { discard: 1 } (you pick the card) | { tribute: 1 } (you pick the monster)
//   counter    a Counter Trap (use speed 3): 'spell' | 'trap' | 'spelltrap' negates the activation just made and destroys the card
//              (the Summon version is `when: { opp: 'summon' }, summoned: 'destroy'`)
//   oncePerTurn: true   this effect can be activated once per turn (a monster's own effect, a Quick effect...)
// A selector `sel` is { who: 'opp'|'me'|'both', kind: 'monster'|'spell'|'trap'|'spelltrap', faceUp, pos, type, other }.

const sides = (who, ctrl) => (who === 'me' ? [ctrl] : who === 'both' ? [0, 1] : [1 - ctrl]);

/** The cards a selector matches right now (never the card using it). */
export function pool(H, s, ctrl, self, sel = {}) {
  const kind = sel.kind || 'monster', out = [];
  if (sel.where === 'gy') {
    for (const p of sides(sel.who || 'me', ctrl)) for (const u of s.players[p].gy) { const c = s.cards[u]; if (H.def(c).kind === kind) out.push(c); }
    return out;
  }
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
  toHand: (H, s, c) => (c.loc === 'gy' ? H.gyToHand(s, c.uid) : H.toHand(s, c.uid)),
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

  if (spec.oncePerTurn) e.oncePerTurn = true;
  const cost = spec.cost;
  if (cost) {
    const lpCost = (s, ctrl) => (cost.lp === 'half' ? Math.floor(s.players[ctrl].lp / 2 / 50) * 50 : cost.lp);
    e.canPay = (H, s, ctrl) => (cost.lp ? s.players[ctrl].lp > lpCost(s, ctrl) : true)
      && (cost.discard ? s.players[ctrl].hand.length >= cost.discard : true) && (cost.tribute ? H.monsters(s, ctrl).length >= cost.tribute : true);
    if (cost.discard) e.targets = (H, s, ctrl) => [...s.players[ctrl].hand];
    if (cost.tribute) e.targets = (H, s, ctrl) => H.monsters(s, ctrl).map((c) => c.uid);
    e.costLabel = cost.discard ? 'Cost: discard a card' : cost.tribute ? 'Cost: Tribute a monster' : null;
    e.pay = (H, s, ctrl, self, target) => {
      if (cost.lp) H.damage(s, ctrl, lpCost(s, ctrl));
      if (cost.discard && target != null) H.discard(s, target);
      if (cost.tribute && target != null) H.sendToGy(s, target, 'tribute');
    };
  }
  if (spec.counter) {
    const kinds = spec.counter === 'spelltrap' ? ['spell', 'trap'] : [spec.counter];
    e.counterOf = kinds;
  }
  if (spec.target) e.targets = (H, s, ctrl, self) => pool(H, s, ctrl, self, { ...spec.target, isTarget: true }).map((c) => c.uid);

  e.canActivate = (H, s, ctrl, self, ev) => {
    if (spec.counter) {                                                      // answers the activation on top of the chain
      const top = s.chain[s.chain.length - 1], tc = top && s.cards[top.uid];
      if (!top || top.ctrl === ctrl || top.negated || !tc || !e.counterOf.includes(H.def(tc).kind)) return false;
    }
    if (w && w.opp === 'attack' && !attackedByOpponent(s, ctrl, ev)) return false;
    if (w && w.opp === 'summon') {
      const c = ev && ev.kind === 'summoned' && s.cards[ev.uid];
      if (!c || c.loc !== 'mz' || c.ctrl === ctrl || H.atk(c) < (w.minAtk || 0)) return false;
      if (w.maxAtk != null && H.atk(c) > w.maxAtk) return false;
      if (w.maxDef != null && H.dfn(c) > w.maxDef) return false;
    }
    if (sel && !spec.trigger && !pool(H, s, ctrl, self, spec.target ? { ...sel, isTarget: true } : sel).length) return false;
    if (spec.draw && s.players[ctrl].deck.length < spec.draw) return false;
    if (spec.oppDraw && s.players[1 - ctrl].deck.length < spec.oppDraw) return false;
    if (spec.equip && !H.monsters(s, ctrl).some((c) => c.faceUp && (!spec.equip.type || H.def(c).type === spec.equip.type))) return false;
    return true;
  };

  if (spec.equip) {
    const q = spec.equip;
    e.targets = (H, s, ctrl) => H.monsters(s, ctrl).filter((c) => c.faceUp && (!q.type || H.def(c).type === q.type)).map((c) => c.uid);
  }
  if (spec.fieldMod) {
    const q = spec.fieldMod;
    e.stays = true;
    e.fieldMod = (d, c) => ((q.attr ? d.attr === q.attr : true) && (q.pos ? c.pos === q.pos : true) && d.kind === 'monster' ? { atk: q.atk || 0, def: q.def || 0 } : null);
  }
  if (spec.field) {
    const { up = [], down = [] } = spec.field;
    e.stays = true;
    e.field = (d) => (d.kind !== 'monster' ? 0 : (up.includes(d.type) ? 200 : 0) - (down.includes(d.type) ? 200 : 0));
  }

  if (spec.fromDeck) e.stages = { summon: (H, s, link, picked) => { if (picked[0] != null) H.specialSummon(s, picked[0], link.ctrl, 'atk'); } };
  if (spec.onlyBattle) { const was = e.canActivate; e.canActivate = (H, s, ctrl, self, ev) => !!ev && ev.reason === 'battle' && was(H, s, ctrl, self, ev); }
  e.resolve = (H, s, link) => {
    const ctrl = link.ctrl, self = s.cards[link.uid];
    if (spec.counter) {
      const under = s.chain[s.chain.length - 1];
      if (under && !under.negated) {
        under.negated = true;
        const tc = s.cards[under.uid];
        if (tc && tc.loc === 'sz') H.destroy(s, tc.uid);
      }
    }
    if (spec.burn) H.damage(s, 1 - ctrl, spec.burn);
    if (spec.heal) H.heal(s, ctrl, spec.heal);
    if (spec.draw) H.draw(s, ctrl, spec.draw);
    if (spec.oppDraw) H.draw(s, 1 - ctrl, spec.oppDraw);
    if (spec.shuffle) H.shuffleDeck(s, ctrl);
    for (let i = 0; i < (spec.oppDiscardRandom || 0); i++) H.discardRandom(s, 1 - ctrl);
    if (spec.equip) H.equip(s, link.uid, link.target, spec.equip.atk || 0, spec.equip.def || 0);
    if (spec.field || spec.fieldMod) for (const c of H.spellTraps(s, ctrl)) if (c.uid !== link.uid && H.def(c).sub === 'field') H.destroy(s, c.uid);
    if (spec.temp && spec.target) { const c = s.cards[link.target]; if (c && c.loc === 'mz') { if (spec.temp.atk) { c.atkMod = (c.atkMod || 0) + spec.temp.atk; c.tempAtk = (c.tempAtk || 0) + spec.temp.atk; } if (spec.temp.def) { c.defMod = (c.defMod || 0) + spec.temp.def; c.tempDef = (c.tempDef || 0) + spec.temp.def; } } }
    if (spec.fromDeck) {
      const q = spec.fromDeck, opts = s.players[ctrl].deck.filter((u) => { const d = H.def(s.cards[u]); return d.kind === 'monster' && d.sub !== 'fusion' && (!q.attr || d.attr === q.attr) && d.atk <= q.maxAtk; });
      if (opts.length && H.freeMZ(s, ctrl) > 0) H.ask(s, { player: ctrl, kind: 'deck', options: opts, stage: 'summon', link });
    }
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
      if (spec.target) { const c = s.cards[link.target]; if (spec.target.where === 'gy' ? c && c.loc === 'gy' : onField(c)) ACT[spec.do](H, s, c); }
      else if (spec.all) for (const c of pool(H, s, ctrl, self, spec.all)) ACT[spec.do](H, s, c);
      else if (spec.lowest) {
        const list = pool(H, s, ctrl, self, spec.lowest).sort((a, b) => H.atk(a) - H.atk(b));
        if (list.length) ACT[spec.do](H, s, list[0]);
      }
    }
  };
  return e;
}
