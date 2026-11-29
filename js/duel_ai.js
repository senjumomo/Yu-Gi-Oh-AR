// A simple opponent for the duel engine: picks one of legalActions(state) with sensible rules of thumb.
// It sees the same information as the engine's state (it does not peek at the human's hand on purpose: it only
// looks at what is on the field, in the graveyards and at life points).
import { monsters, spellTraps, atk, dfn, def, legalActions } from './duel_engine.js';

const nameOf = (s, uid) => s.cards[uid].id;

export function chooseAction(s) {
  curState = s;
  const acts = legalActions(s);
  const p = s.waiting;
  const me = s.players[p], opp = s.players[1 - p];
  const pick = (pred) => acts.find(pred);

  if (s.choice) return chooseChoice(s, p, acts);
  if (s.discarding) {
    // throw away the weakest card
    const worst = [...acts].sort((a, b) => cardValue(s, a.uid) - cardValue(s, b.uid))[0];
    return worst;
  }

  if (s.prio) return chooseResponse(s, p, acts);

  const myMons = monsters(s, p), oppMons = monsters(s, 1 - p);
  const oppUp = oppMons.filter((c) => c.faceUp);

  if (s.phase === 'main1' || s.phase === 'main2') {
    // 0. Synchro Summon if possible
    const synchros = acts.filter((x) => x.type === 'synchro');
    if (synchros.length) return synchros.sort((a, b) => (def(s.cards[b.uid]).atk || 0) - (def(s.cards[a.uid]).atk || 0))[0];

    // 0a. Special Summons from the hand (Gate Guardian, Blue-Eyes Alternative White Dragon): if there is room, always worth it
    const specials = acts.filter((x) => x.type === 'specialFromHand');
    if (specials.length) return specials.sort((x, y) => (def(s.cards[y.uid]).atk || 0) - (def(s.cards[x.uid]).atk || 0) || (x.tributes?.length || 0) - (y.tributes?.length || 0))[0];
    for (const a of acts.filter((x) => x.type === 'activate' && def(s.cards[x.uid]).kind === 'monster' && x.target == null)) {
      const id = nameOf(s, a.uid);
      if (id === 'thunder_dragon') return a;
      if (id === 'time_wizard') {
        const theirs = oppMons.reduce((n, c) => n + atk(c), 0), mine = myMons.filter((c) => c.uid !== a.uid).reduce((n, c) => n + atk(c), 0);
        if (oppMons.length >= 2 && theirs > mine * 1.5 + 500) return a;
      }
    }
    for (const a of acts.filter((x) => x.type === 'activate' && nameOf(s, x.uid) === 'barrel_dragon' && x.target != null).sort((x, y) => atk(s.cards[y.target]) - atk(s.cards[x.target]))) return a;
    // 0b. Monster Ignition effects (Cannon Soldier, Catapult Turtle)
    for (const a of acts.filter((x) => x.type === 'activate' && def(s.cards[x.uid]).kind === 'monster' && x.target != null)) {
      const id = nameOf(s, a.uid), best = cheapest(acts, a), fodder = s.cards[best.target];
      if (id === 'cannon_soldier' && (opp.lp <= 500 * Math.min(2, myMons.length) || (atk(fodder) <= 800 && opp.lp <= 3000))) return best;
      if (id === 'catapult_turtle' && (opp.lp <= Math.floor(atk(fodder) / 2) || (atk(fodder) <= 1000 && opp.lp <= 2500))) return best;
    }

    // 1. Spells worth playing
    for (const a of acts.filter((x) => x.type === 'activate')) {
      const id = nameOf(s, a.uid);
      if (id === 'pot_of_greed') return a;
      if (id === 'polymerization') return a;
      if (id === 'chaos_form') return a;
      if (id === 'raigeki' && oppMons.length && oppMons.length >= myMons.length) return a;
      if (id === 'dark_hole' && oppMons.length > myMons.length) return a;
      if (id === 'fissure' && oppUp.length) return a;
      if (id === 'heavy_storm' && spellTraps(s, 1 - p).length > spellTraps(s, p).length) return a;
      if (id === 'dian_keto' && me.lp <= 6500) return a;
      if (/^(hinotama|final_flame|sparks)$/.test(id) && (opp.lp <= 2500 || me.hand.length > 6)) return a;
      if (/^(goblins_secret_remedy|red_medicine)$/.test(id) && me.lp <= 6500) return a;
      if (id === 'gravedigger_ghoul' && s.players[1 - p].gy.filter((u) => def(s.cards[u]).kind === 'monster').length >= 2) return a;
      if (id === 'remove_trap' && s.cards[a.target].ctrl !== p) return a;
      if (id === 'stop_defense' && s.phase === 'main1' && s.turn > 1 && myMons.some((m) => m.faceUp && m.pos === 'atk' && atk(m) > dfn(s.cards[a.target]))) return a;
      if (id === 'swords_of_revealing_light' && oppMons.length && oppMons.reduce((m, c) => Math.max(m, seenAtk(c)), 0) >= myMons.reduce((m, c) => Math.max(m, atk(c)), 0)) return a;
      if (def(s.cards[a.uid]).sub === 'field') {                                  // a Terrain card: only if it helps us more than them
        const ef = def(s.cards[a.uid]).effect;
        const f = ef.field || ((d) => { const r = ef.fieldMod && ef.fieldMod(d, { pos: 'atk' }); return r ? (r.atk || 0) + (r.def || 0) / 2 : 0; });
        const net = (list) => list.reduce((n, c) => n + f(def(c)), 0);
        if (net(myMons) - net(oppMons) > 0) return a;
      }
      if (id === 'graceful_charity' && me.hand.length <= 6) return a;
      if (id === 'card_destruction' && me.hand.length <= 2 && opp.hand.length >= 3) return a;
    }
    // Take the opponent's strongest monster when it outclasses ours (and then attack with it: it stays until the End Phase)
    if (s.phase === 'main1' && s.turn > 1) {
      const coh = acts.filter((x) => x.type === 'activate' && nameOf(s, x.uid) === 'change_of_heart');
      const myBest = myMons.reduce((m, c) => Math.max(m, c.pos === 'atk' ? atk(c) : 0), 0);
      if (coh.length) {
        const best = coh.sort((a, b) => seenAtk(s.cards[b.target]) - seenAtk(s.cards[a.target]))[0];
        if (seenAtk(s.cards[best.target]) > myBest) return best;
      }
    }
    // Equip the strongest monster it can
    const eq = acts.filter((x) => x.type === 'activate' && def(s.cards[x.uid]).sub === 'equip');
    if (eq.length) return eq.sort((a, b) => atk(s.cards[b.target]) - atk(s.cards[a.target]))[0];
    const reborn = acts.filter((x) => x.type === 'activate' && nameOf(s, x.uid) === 'monster_reborn');
    if (reborn.length) {
      const best = reborn.sort((a, b) => atk(s.cards[b.target]) - atk(s.cards[a.target]))[0];
      if (atk(s.cards[best.target]) >= 1800) return best;
    }
    const mst = acts.filter((x) => x.type === 'activate' && nameOf(s, x.uid) === 'mystical_space_typhoon' && s.cards[x.target].ctrl !== p && s.cards[x.target].loc === 'sz');
    if (mst.length) return mst[0];

    // 2. Flip a face-down monster that would win (or at least trade) against what the opponent has
    for (const a of acts.filter((x) => x.type === 'flipSummon')) {
      const c = s.cards[a.uid];
      if (!oppMons.length || oppMons.every((t) => t.pos === 'def' || atk(t) < atk(c))) return a;
    }

    // 3. Summon the best monster we can, only tributing if it is a clear upgrade
    const summons = acts.filter((x) => x.type === 'summon');
    let best = null, bestGain = 0;
    for (const a of summons) {
      const c = s.cards[a.uid];
      const lost = (a.tributes || []).reduce((n, t) => n + atk(s.cards[t]), 0);
      const gain = atk(c) - lost;
      if (gain > bestGain && (!(a.tributes || []).length || gain >= 500)) { best = a; bestGain = gain; }
    }
    if (best) {
      const strongestOpp = oppUp.reduce((m, c) => Math.max(m, c.pos === 'atk' ? atk(c) : 0), 0);
      const plainSet = acts.find((x) => x.type === 'set' && !(x.tributes || []).length);
      // outgunned and nothing strong to summon: hide a monster face-down instead
      const outgunned = atk(s.cards[best.uid]) < strongestOpp && !(best.tributes || []).length && plainSet;
      return outgunned ? plainSet : best;
    }
    const sets = acts.filter((x) => x.type === 'set' && !(x.tributes || []).length);
    if (sets.length) return sets.sort((a, b) => dfn(s.cards[b.uid]) - dfn(s.cards[a.uid]))[0];

    // 4. Traps and unused Spells face-down
    const trapSet = pick((x) => x.type === 'setST' && def(s.cards[x.uid]).kind === 'trap');
    if (trapSet) return trapSet;
    const spellSet = pick((x) => x.type === 'setST' && def(s.cards[x.uid]).kind === 'spell' && s.players[p].hand.length > 5);
    if (spellSet) return spellSet;

    // After fighting, pull weak monsters back into Defense Position when the opponent's attackers would beat them
    if (s.phase === 'main2') {
      const threat = oppUp.reduce((m, c) => Math.max(m, c.pos === 'atk' ? atk(c) : 0), 0);
      const guard = acts.find((x) => x.type === 'changePos' && s.cards[x.uid].pos === 'atk' && atk(s.cards[x.uid]) < threat && dfn(s.cards[x.uid]) >= atk(s.cards[x.uid]) - 200);
      if (guard) return guard;
    }
    if (s.phase === 'main1') { const b = pick((x) => x.type === 'toBattle'); if (b) return b; }
    return pick((x) => x.type === 'endTurn');
  }

  if (s.phase === 'battle') {
    const attacks = acts.filter((x) => x.type === 'attack');
    // direct attacks first
    const direct = attacks.find((x) => x.target == null);
    if (direct) return direct;
    // attacks that win without losing the attacker, strongest first
    const scored = [];
    for (const a of attacks) {
      const m = s.cards[a.uid], t = s.cards[a.target];
      let score = -1;
      if (!t.faceUp) score = atk(m) >= 1700 ? 1 : -1;
      else if (t.pos === 'atk') score = atk(m) > atk(t) ? 3 + (atk(t) - 0) / 10000 : atk(m) === atk(t) && atk(m) <= 1500 && me.lp > opp.lp ? 0.5 : -1;
      else score = atk(m) > dfn(t) ? 2 : -1;
      if (score > 0) scored.push({ a, score });
    }
    if (scored.length) return scored.sort((x, y) => y.score - x.score)[0].a;
    return pick((x) => x.type === 'toMain2');
  }
  return acts[0];
}

function cardValue(s, uid) {
  const c = s.cards[uid], d = def(c);
  if (d.kind === 'monster') return d.atk / 1000;
  const keep = { pot_of_greed: 5, polymerization: 4, chaos_form: 4, raigeki: 5, dark_hole: 4, monster_reborn: 4, mirror_force: 5, negate_attack: 3, sakuretsu_armor: 4, magic_cylinder: 4, trap_hole: 3, bottomless_trap_hole: 3, heavy_storm: 3,
    change_of_heart: 5, graceful_charity: 4, legendary_sword: 1.5, dragon_treasure: 1.5, sage_with_eyes_of_blue: 3.5, the_white_stone_of_legend: 3 };
  return keep[c.id] || 2;
}

/** Of several ways to activate the same card (one per card that could pay its cost), the one that costs the least. */
function cheapest(acts, a) {
  const same = acts.filter((x) => x.type === 'activate' && x.uid === a.uid && (x.effectIdx || 0) === (a.effectIdx || 0));
  return same.sort((x, y) => (x.target == null ? 0 : cardValue(curState, x.target)) - (y.target == null ? 0 : cardValue(curState, y.target)))[0] || a;
}
let curState = null;
function chooseResponse(s, p, acts) {
  const pass = acts.find((x) => x.type === 'pass');
  const trig = s.prio.trigger;
  const me = s.players[p], opp = s.players[1 - p];
  for (const a of acts.filter((x) => x.type === 'activate')) {
    const id = nameOf(s, a.uid);
    if (trig && trig.kind === 'attackDeclared' && !s.chain.length) {
      const attacker = s.cards[trig.attacker];
      const power = atk(attacker);
      const theirAtkMons = monsters(s, 1 - p).filter((c) => c.pos === 'atk');
      if (id === 'mirror_force' && (theirAtkMons.length >= 2 || power >= 1800)) return a;
      if (id === 'two_pronged_attack') {                                           // costs two of ours: only for a big threat
        const mine = monsters(s, p).map((c) => atk(c)).sort((x, y) => x - y);
        if (power >= 2000 && mine[0] + mine[1] < power) return a;
      }
      if (id === 'sakuretsu_armor' && power >= 1500) return a;
      if (id === 'magic_cylinder' && power >= 1200) return a;
      if (id === 'negate_attack' && (power >= 1800 || me.lp <= power + 1000)) return a;
    }
    if (trig && trig.kind === 'damageCalc' && !s.chain.length) {
      const att = s.cards[trig.attacker], tgt = trig.target != null && s.cards[trig.target];
      const hit = tgt ? (tgt.pos === 'atk' ? Math.max(0, atk(att) - atk(tgt)) : 0) : atk(att);
      if (id === 'kuriboh' && (hit >= 800 || me.lp <= hit + 1500)) return a;
      if (/^(kazejin|sanga_of_the_thunder|suijin)$/.test(id) && tgt && tgt.uid === a.uid && tgt.pos === 'atk' && atk(att) >= atk(tgt) - 200) return a;
    }
    const top = s.chain[s.chain.length - 1], topCard = top && s.cards[top.uid];
    if (id === 'magic_jammer' && topCard && top.ctrl !== p && def(topCard).kind === 'spell') return cheapest(acts, a);
    if (id === 'seven_tools_of_the_bandit' && me.lp > 2000 && topCard && top.ctrl !== p && def(topCard).kind === 'trap') return a;
    if (id === 'solemn_judgment' && me.lp > 3000 && ((a.effectIdx === 1 && topCard && top.ctrl !== p) || (!a.effectIdx && trig && trig.kind === 'summoned' && atk(s.cards[trig.uid]) >= 1800))) return a;
    if (id === 'horn_of_heaven' && trig && trig.kind === 'summoned' && !s.chain.length && atk(s.cards[trig.uid]) >= 1800) return cheapest(acts, a);
    if (trig && trig.kind === 'summoned' && !s.chain.length && (id === 'trap_hole' || id === 'bottomless_trap_hole')) return a;
    if (id === 'dragon_capture_jar' && !s.chain.length) {
      const dr = (list) => list.filter((c) => c.faceUp && c.pos === 'atk' && def(c).type === 'Dragon').length;
      if (dr(monsters(s, 1 - p)) > dr(monsters(s, p))) return a;
    }
  }
  return pass;
}

/** ATK as the opponent can know it: a face-down monster is a guess. */
const seenAtk = (c) => (c.faceUp ? atk(c) : 1500);

/** A decision in the middle of an effect: which card to discard, search for, or target. */
function chooseChoice(s, p, acts) {
  const ch = s.choice;
  const by = (score) => [...acts].sort((a, b) => score(s.cards[b.uid]) - score(s.cards[a.uid]))[0];
  if (ch.kind === 'oppHand') return by((c) => cardValue(s, c.uid));                      // take the best card out of their hand
  if (ch.kind === 'hand') return by((c) => -cardValue(s, c.uid));                         // discard the least useful
  if (ch.kind === 'deck') return by((c) => def(c).atk - (def(c).level > 4 ? 900 : 0));     // search for the best monster we can summon
  if (ch.kind === 'extra') return by((c) => def(c).atk || 0);                             // summon strongest Fusion Monster
  if (ch.kind === 'ritual') return by((c) => def(c).atk || 0);                            // summon strongest Ritual Monster
  if (ch.kind === 'material' || ch.kind === 'tribute') return acts[0];                    // any valid material / tribute
  // a trigger's target: Man-Eater Bug / Hane-Hane. Go for their strongest monster; if there is only ours, our weakest.
  const theirs = acts.filter((a) => s.cards[a.uid].ctrl !== p);
  if (theirs.length) return [...theirs].sort((a, b) => seenAtk(s.cards[b.uid]) - seenAtk(s.cards[a.uid]))[0];
  return [...acts].sort((a, b) => atk(s.cards[a.uid]) - atk(s.cards[b.uid]))[0];
}
