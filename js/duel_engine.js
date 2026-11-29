// Yu-Gi-Oh! duel rules engine. Pure JavaScript, no DOM, no three.js: runs in Node (tests) and the browser.
//
// Usage:
//   const s = createDuel({ decks: [deckIds0, deckIds1], seed: 1 });
//   while (s.winner == null) {
//     const acts = legalActions(s);              // what state.waiting (0 or 1) may do right now
//     const { events, error } = apply(s, acts[i]);  // events = what happened, for animation and sound
//   }
// The state is plain JSON (no functions, no Maps): it can be logged, saved or sent over a wire.
//
// Rules covered: 8000 LP, 5-card hand, draw/standby/main1/battle/main2/end phases, one Normal Summon or Set per
// turn, Tribute Summons (level 5-6 = 1 tribute, 7+ = 2), Set/Flip Summon, battle position changes, battle damage,
// direct attacks, the first player neither draws nor attacks on turn 1, 8-card hand limit, deck-out loss, Spells,
// Traps and Quick-Play Spells with a proper chain (spell speeds, response windows on summons and attack
// declarations, last link resolves first), Equip Spells, Flip effects and "sent to the Graveyard" effects (put on
// the chain as triggers), taking control until the End Phase, banishing, returning to the hand, and decisions in the
// middle of an effect (choose a target, discard, pick a card from the Deck: `s.choice`). Not covered yet:
// Fusion/Synchro/Xyz, Field Spells, Continuous cards, Counter Traps, damage-step timing, Special Summon procedures.
import { CARDS } from './duel_cards.js';

export const ZONES = 5;
export const START_LP = 8000;
export const HAND_LIMIT = 8;

// ---- small helpers ------------------------------------------------------------------------------------------------
export function rand(s) { // mulberry32 on s.rs, so a duel is reproducible from its seed
  s.rs = (s.rs + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rs ^ (s.rs >>> 15), 1 | s.rs);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(s, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}
const other = (p) => 1 - p;
export const def = (c) => {
  if (!c) return undefined;
  const base = CARDS[c.id];
  if (!base) return undefined;
  if (base.asCard && c.loc) return base.asCard(c, base);
  return base;
};
export const atk = (c) => Math.max(0, ((c.swapped ? CARDS[c.id].def : CARDS[c.id].atk) || 0) + (c.atkMod || 0) + (c.fMod || 0) + (c.aMod || 0));      // (equips change atkMod / defMod; Field Spells fMod)
export const dfn = (c) => Math.max(0, ((c.swapped ? CARDS[c.id].atk : CARDS[c.id].def) || 0) + (c.defMod || 0) + (c.fMod || 0) + (c.sDef || 0));
const freeIdx = (arr) => arr.findIndex((u) => u == null);
const freeCount = (arr) => arr.filter((u) => u == null).length;
export const monsters = (s, p) => s.players[p].mz.filter((u) => u != null).map((u) => s.cards[u]);
export const spellTraps = (s, p) => s.players[p].sz.filter((u) => u != null).map((u) => s.cards[u]);
export const freeMZ = (s, p) => freeCount(s.players[p].mz);
const tributesNeeded = (level) => (level <= 4 ? 0 : level <= 6 ? 1 : 2);
export function emit(s, ev) { s.events.push(ev); refreshFields(s); }
/** Field Spells (Forest, Umi, ...) raise or lower the ATK/DEF of every monster of certain types while they are face up. */
function refreshFields(s) {
  const fields = [];
  for (const p of [0, 1]) for (const u of s.players[p].sz) { const c = u != null && s.cards[u]; if (c && c.faceUp && CARDS[c.id].effect && CARDS[c.id].effect.field) fields.push(CARDS[c.id].effect.field); }
  for (const p of [0, 1]) for (const u of s.players[p].mz) {
    const c = u != null && s.cards[u];
    if (c) c.fMod = c.faceUp ? fields.reduce((n, f) => n + (f(CARDS[c.id]) || 0), 0) : 0;
  }
  // Monsters' own effects: ATK auras by Attribute (Bladefly...: ATK only) and ATK/DEF that follow the board (Muka Muka, Shadow Ghoul...)
  const auras = [], boosts = [], fieldMods = [];
  for (const p of [0, 1]) for (const u of s.players[p].sz) { const c = u != null && s.cards[u]; if (c && c.faceUp && CARDS[c.id].effect && CARDS[c.id].effect.fieldMod) fieldMods.push(CARDS[c.id].effect.fieldMod); }
  for (const p of [0, 1]) for (const u of s.players[p].mz) {
    const c = u != null && s.cards[u];
    if (!c || !c.faceUp || !CARDS[c.id].effect) continue;
    if (CARDS[c.id].effect.aura) auras.push(CARDS[c.id].effect.aura);
    if (CARDS[c.id].effect.typeBoost) { const b = CARDS[c.id].effect.typeBoost(H, s, c); if (b) boosts.push(b); }   // { type, atk, def }
  }
  for (const p of [0, 1]) for (const u of s.players[p].mz) {
    const c = u != null && s.cards[u];
    if (!c) continue;
    const d = CARDS[c.id], e = d.effect;
    c.aMod = 0; c.sDef = 0;
    if (!c.faceUp) continue;
    for (const a of auras) c.aMod += (a.up === d.attr ? (a.atk || 500) : 0) - (a.down === d.attr ? (a.dn || 400) : 0);
    for (const b of boosts) if (b.type === d.type) { c.aMod += b.atk || 0; c.sDef += b.def || 0; }
    for (const f of fieldMods) { const r = f(d, c); if (r) { c.aMod += r.atk || 0; c.sDef += r.def || 0; } }
    if (e && e.selfAtk) c.aMod += e.selfAtk(H, s, c) || 0;
    if (e && e.selfDef) c.sDef += e.selfDef(H, s, c) || 0;
  }
  for (const p of [0, 1]) for (const u of s.players[p].sz) {                // Equip Cards whose bonus follows the game (Megamorph)
    const q = u != null && s.cards[u];
    if (!q || !q.faceUp || q.equippedTo == null || !CARDS[q.id].effect?.equipMod) continue;
    const t = s.cards[q.equippedTo];
    if (t && t.loc === 'mz') { const r = CARDS[q.id].effect.equipMod(H, s, t, q); if (r) { t.aMod += r.atk || 0; t.sDef += r.def || 0; } }
  }
}
/** Is a face-up Spell/Trap on the field whose effect has this flag (a lock like "cannot attack")? [test] gets the effect and its card. */
const locks = (s, flag, test = () => true) => [0, 1].some((p) => spellTraps(s, p).some((c) => c.faceUp && CARDS[c.id].effect && CARDS[c.id].effect[flag] && test(CARDS[c.id].effect, c)));

// ---- moving cards -------------------------------------------------------------------------------------------------
function detach(s, c) {
  if (c.loc === 'sz' && c.equippedTo != null) {                // an Equip Card leaving: the monster loses its bonus
    const t = s.cards[c.equippedTo];
    if (t && t.loc === 'mz') { t.atkMod = (t.atkMod || 0) - (c.eqAtk || 0); t.defMod = (t.defMod || 0) - (c.eqDef || 0); }
    c.equippedTo = null;
  }
  if (c.loc === 'sz' && c.boundTo != null) { const t = s.cards[c.boundTo]; if (t) t.bound = false; c.boundTo = null; }   // Spellbinding Circle leaving frees its monster
  if (c.loc === 'mz') {                                        // a monster leaving: Spellbinding Circle on it goes too
    for (const p of [0, 1]) for (const u of s.players[p].sz) if (u != null && s.cards[u].boundTo === c.uid) { s.cards[u].boundTo = null; sendToGy(s, u, 'bound'); }
  }
  if (c.loc === 'mz') {                                        // a monster leaving: its Equip Cards go too
    for (const p of [0, 1]) for (const u of s.players[p].sz) if (u != null && s.cards[u].equippedTo === c.uid) { s.cards[u].equippedTo = null; sendToGy(s, u, 'equip'); }
    c.atkMod = 0; c.defMod = 0; c.fMod = 0; c.usedOnce = false; c.optTurn = null; c.castle = 0; c.pk = 0; c.doomTurn = null; c.noAttackTurn = null; c.tempAtk = 0; c.tempDef = 0; c.swapped = false; c.bound = false; c.controlUsed = false;
  }
  const own = s.players[c.owner];
  const ctl = s.players[c.ctrl];
  if (c.loc === 'deck' || c.loc === 'hand' || c.loc === 'gy' || c.loc === 'banish' || c.loc === 'extra') {
    const i = own[c.loc].indexOf(c.uid);
    if (i >= 0) own[c.loc].splice(i, 1);
  } else if (c.loc === 'mz') ctl.mz[c.zone] = null;
  else if (c.loc === 'sz') ctl.sz[c.zone] = null;
  c.loc = null;
  c.zone = -1;
}
function attach(s, c, loc, zone, ctrl) {
  if (loc === 'mz' || loc === 'sz') {
    c.ctrl = ctrl;
    s.players[ctrl][loc][zone] = c.uid;
    c.zone = zone;
  } else {
    c.ctrl = c.owner;
    s.players[c.owner][loc].push(c.uid);
    c.zone = -1;
  }
  c.loc = loc;
}
function sendToGy(s, uid, reason) {
  const c = s.cards[uid];
  if (reason !== 'discardCost' && [0, 1].some((q) => monsters(s, q).some((m) => m.faceUp && CARDS[m.id].effect && CARDS[m.id].effect.banishGy))) { banish(s, uid); return; }   // Banisher of the Light
  const from = c.loc;
  const ctrl = c.ctrl;
  const zone = c.zone;
  detach(s, c);
  attach(s, c, 'gy');
  c.faceUp = true;
  c.pos = 'atk';
  c.sentTurn = s.turn;
  emit(s, { t: 'toGy', uid, owner: c.owner, from, ctrl, zone, reason });
  const e = def(c).effect;
  if ((from === 'mz' || from === 'sz') && [e, def(c).effect2].some((x) => x && x.trigger === 'sentToGy')) s.triggers.push({ uid, kind: 'sentToGy', ctrl: c.owner, reason });
}
export function discard(s, uid) { sendToGy(s, uid, 'discard'); }
/** A monster goes back to its owner's hand (or Extra Deck for Fusion Monsters). */
export function toHand(s, uid) {
  const c = s.cards[uid];
  if (!c || (c.loc !== 'mz' && c.loc !== 'sz')) return false;
  const from = c.loc, ctrl = c.ctrl;
  detach(s, c);
  if (def(c).sub === 'fusion' || def(c).sub === 'synchro') {
    attach(s, c, 'extra');
    c.faceUp = false; c.pos = 'atk';
    emit(s, { t: 'toExtra', uid, owner: c.owner, from, ctrl });
  } else {
    attach(s, c, 'hand');
    c.faceUp = false; c.pos = 'atk';
    emit(s, { t: 'toHand', uid, owner: c.owner, from, ctrl });
  }
  return true;
}
/** Put a card on top of its owner's Deck (Horn of the Unicorn...). */
export function toDeckTop(s, uid) {
  const c = s.cards[uid];
  if (!c || c.loc === 'deck') return false;
  const from = c.loc;
  detach(s, c); attach(s, c, 'deck'); c.faceUp = false; c.pos = 'atk';
  emit(s, { t: 'toDeck', uid, owner: c.owner, from });
  return true;
}
export function banish(s, uid) {
  const c = s.cards[uid];
  if (!c || (c.loc !== 'mz' && c.loc !== 'sz' && c.loc !== 'gy' && c.loc !== 'hand' && c.loc !== 'deck')) return false;
  const from = c.loc, ctrl = c.ctrl, zone = c.zone;
  detach(s, c); attach(s, c, 'banish');
  c.faceUp = true;
  emit(s, { t: 'banish', uid, owner: c.owner, from, ctrl, zone });
  return true;
}
/** Change a face-up monster's battle position (an effect, so it does not use up the player's own position change). */
/** "When this card is changed from Defense to Attack Position" (toAtk) / "from Attack to Defense Position" (toDef). */
function queuePosTrigger(s, c, pos) {
  const kind = pos === 'atk' ? 'toAtk' : 'toDef', d = def(c);
  if (c.faceUp && [d.effect, d.effect2].some((e) => e && e.trigger === kind)) s.triggers.push({ uid: c.uid, kind, ctrl: c.ctrl });
}
export function setPosition(s, uid, pos) {
  const c = s.cards[uid];
  if (!c || c.loc !== 'mz' || !c.faceUp || c.pos === pos) return false;
  c.pos = pos;
  emit(s, { t: 'changePos', uid, p: c.ctrl, pos });
  queuePosTrigger(s, c, pos);
  return true;
}
/** Turn a face-down monster face up without Flip Summoning it (no Flip effect). */
export function reveal(s, uid) {
  const c = s.cards[uid];
  if (!c || c.loc !== 'mz' || c.faceUp) return false;
  c.faceUp = true;
  emit(s, { t: 'flip', uid, p: c.ctrl, kind: 'reveal' });
  return true;
}
/** Equip [equipUid] (a Spell on the field) to the monster [targetUid]: +atkMod/+defMod until either leaves. */
export function equip(s, equipUid, targetUid, atkMod, defMod) {
  const e = s.cards[equipUid], t = s.cards[targetUid];
  if (!e || !t || e.loc !== 'sz' || t.loc !== 'mz' || !t.faceUp) return false;
  e.equippedTo = targetUid; e.eqAtk = atkMod; e.eqDef = defMod;
  t.atkMod = (t.atkMod || 0) + atkMod; t.defMod = (t.defMod || 0) + defMod;
  emit(s, { t: 'equip', uid: equipUid, target: targetUid, atk: atkMod, def: defMod });
  return true;
}
/** Take control of [uid] (an opponent's monster) until the End Phase. */
export function takeControl(s, uid, p, permanent = false) {
  const c = s.cards[uid];
  if (!c || c.loc !== 'mz' || c.ctrl === p) return false;
  const z = freeIdx(s.players[p].mz);
  if (z < 0) return false;
  const from = c.ctrl;
  s.players[c.ctrl].mz[c.zone] = null; s.players[p].mz[z] = uid; c.ctrl = p; c.zone = z;
  if (!permanent) s.returns.push(uid);
  emit(s, { t: 'control', uid, p, zone: z });
  const e = def(c).effect;
  if (c.faceUp && e && e.controlShift && !c.controlUsed) { c.controlUsed = true; e.controlShift(H, s, c, from, p); }   // Ameba, Griggle
  return true;
}
/** Switch control of two monsters (Invader of the Throne). */
export function swapControl(s, a, b) {
  const ca = s.cards[a], cb = s.cards[b];
  if (!ca || !cb || ca.loc !== 'mz' || cb.loc !== 'mz' || ca.ctrl === cb.ctrl) return false;
  const pa = ca.ctrl, pb = cb.ctrl, za = ca.zone, zb = cb.zone;
  s.players[pa].mz[za] = null; s.players[pb].mz[zb] = null;
  s.players[pb].mz[zb] = a; s.players[pa].mz[za] = b;
  ca.ctrl = pb; ca.zone = zb; cb.ctrl = pa; cb.zone = za;
  emit(s, { t: 'control', uid: a, p: pb, zone: zb });
  emit(s, { t: 'control', uid: b, p: pa, zone: za });
  for (const [c, from, to] of [[ca, pa, pb], [cb, pb, pa]]) { const e = def(c).effect; if (c.faceUp && e && e.controlShift && !c.controlUsed) { c.controlUsed = true; e.controlShift(H, s, c, from, to); } }
  return true;
}
function giveBack(s) {
  for (const uid of s.returns.splice(0)) {
    const c = s.cards[uid];
    if (!c || c.loc !== 'mz' || c.ctrl === c.owner) continue;
    const z = freeIdx(s.players[c.owner].mz);
    if (z < 0) { sendToGy(s, uid, 'noZone'); continue; }
    s.players[c.ctrl].mz[c.zone] = null; s.players[c.owner].mz[z] = uid; c.ctrl = c.owner; c.zone = z;
    emit(s, { t: 'control', uid, p: c.owner, zone: z });
  }
}
/** Pause the effect that is resolving to let [player] pick [count] of [options] (uids); then the card's stages[stage] runs. */
export function ask(s, { player, kind, options, count = 1, stage, link }) {
  if (!options.length) return false;
  s.choice = { player, kind, options: [...options], count: Math.min(count, options.length), picked: [], stage, link, uid: link ? link.uid : null };
  return true;
}
/** Move a card from the Deck to its owner's hand (a search). */
/** Toss one coin (true = heads); emits an event so the scene can show it. Calls ("call it right") are made at random: the odds are the same. */
export function coin(s, p, label = '') {
  const heads = rand(s) < 0.5;
  emit(s, { t: 'coin', p, heads, label });
  return heads;
}
export function shuffleDeck(s, p) { shuffle(s, s.players[p].deck); }
/** Add a card from a Graveyard to its owner's hand (Magician of Faith, Mask of Darkness...). */
export function gyToHand(s, uid) {
  const c = s.cards[uid];
  if (!c || c.loc !== 'gy') return false;
  detach(s, c); attach(s, c, 'hand'); c.faceUp = false; c.pos = 'atk';
  emit(s, { t: 'toHand', uid, owner: c.owner, from: 'gy', ctrl: c.owner });
  return true;
}
/** Discard one card at random from a player's hand. */
export function discardRandom(s, p) {
  const hand = s.players[p].hand;
  if (!hand.length) return false;
  discard(s, hand[Math.floor(rand(s) * hand.length)]);
  return true;
}
/** Add a card from the Deck to the hand without shuffling (Cyber Jar). */
export function deckToHand(s, uid) {
  const c = s.cards[uid];
  if (!c || c.loc !== 'deck') return false;
  detach(s, c); attach(s, c, 'hand');
  emit(s, { t: 'search', uid, p: c.owner });
  return true;
}
export function searchToHand(s, uid) {
  const c = s.cards[uid];
  if (!c || c.loc !== 'deck') return false;
  detach(s, c); attach(s, c, 'hand');
  emit(s, { t: 'search', uid, p: c.owner });
  shuffle(s, s.players[c.owner].deck);
  return true;
}
export function hasDragonProtection(s, c) {
  if (!c || c.loc !== 'mz' || !c.faceUp) return false;
  const d = def(c);
  if (!d || d.type !== 'Dragon') return false;
  return (s.dragonProtection && s.dragonProtection[c.ctrl] >= s.turn) || false;
}
export function destroy(s, uid) {
  const c = s.cards[uid];
  if (!c) return;
  const d = def(c);
  if (c.faceUp && (d.effect?.indestructible || c.unaffected === s.turn || hasDragonProtection(s, c))) return;
  if (c.loc === 'mz' || c.loc === 'sz') sendToGy(s, uid, 'destroy');
}
export function draw(s, p, n = 1) {
  for (let i = 0; i < n; i++) {
    const me = s.players[p];
    if (!me.deck.length) { setWinner(s, other(p), 'deckout'); return; }
    const uid = me.deck.pop();
    attach(s, s.cards[uid], 'hand');
    emit(s, { t: 'draw', p, uid });
  }
}
export function damage(s, p, n) {
  if (n <= 0) return;
  s.players[p].lp = Math.max(0, s.players[p].lp - n);
  emit(s, { t: 'damage', p, amount: n, lp: s.players[p].lp });
  checkWin(s);
}
export function heal(s, p, n) {
  s.players[p].lp += n;
  emit(s, { t: 'heal', p, amount: n, lp: s.players[p].lp });
}
export function specialSummon(s, uid, p, pos = 'atk') {
  const c = s.cards[uid];
  const z = freeIdx(s.players[p].mz);
  if (z < 0) return false;
  const from = c.loc;
  detach(s, c);
  attach(s, c, 'mz', z, p);
  c.faceUp = true;
  c.pos = pos;
  c.summonTurn = s.turn;
  c.attacked = false;
  c.posChanged = false;
  emit(s, { t: 'summon', kind: 'special', uid, p, zone: z, pos, from });
  queueSummonTrigger(s, uid);
  return true;
}
export function matMatches(cardDef, matName) {
  if (!cardDef || !matName) return false;
  if (typeof matName === 'function') return !!matName(cardDef);
  return cardDef.name.toLowerCase() === String(matName).toLowerCase() || cardDef.id === matName || (cardDef.ygo && cardDef.ygo === matName);
}

export function availableMaterials(s, p) {
  const inHand = s.players[p].hand.filter((u) => def(s.cards[u])?.kind === 'monster');
  const onField = s.players[p].mz.filter((u) => u != null);
  return [...inHand, ...onField];
}

export function matchMaterials(defs, mats) {
  if (!defs || !mats || defs.length !== mats.length) return false;
  const n = mats.length;
  function canMatch(defIdx, usedMask) {
    if (defIdx === n) return true;
    const d = defs[defIdx];
    for (let j = 0; j < n; j++) {
      if (!(usedMask & (1 << j)) && matMatches(d, mats[j])) {
        if (canMatch(defIdx + 1, usedMask | (1 << j))) return true;
      }
    }
    return false;
  }
  return canMatch(0, 0);
}

export function findMaterialCombo(cards, mats, poolUids, hasFreeMZ) {
  if (!mats || (mats.length !== 2 && mats.length !== 3)) return null;
  const n = mats.length;
  if (n === 2) {
    for (let i = 0; i < poolUids.length; i++) {
      for (let j = 0; j < poolUids.length; j++) {
        if (i === j) continue;
        const c1 = cards[poolUids[i]], c2 = cards[poolUids[j]];
        if (!matchMaterials([def(c1), def(c2)], mats)) continue;
        if (!hasFreeMZ && c1.loc !== 'mz' && c2.loc !== 'mz') continue;
        return [poolUids[i], poolUids[j]];
      }
    }
    return null;
  }
  if (n === 3) {
    for (let i = 0; i < poolUids.length; i++) {
      for (let j = 0; j < poolUids.length; j++) {
        if (i === j) continue;
        for (let k = 0; k < poolUids.length; k++) {
          if (k === i || k === j) continue;
          const c1 = cards[poolUids[i]], c2 = cards[poolUids[j]], c3 = cards[poolUids[k]];
          if (!matchMaterials([def(c1), def(c2), def(c3)], mats)) continue;
          if (!hasFreeMZ && c1.loc !== 'mz' && c2.loc !== 'mz' && c3.loc !== 'mz') continue;
          return [poolUids[i], poolUids[j], poolUids[k]];
        }
      }
    }
    return null;
  }
  return null;
}

export function getValidNextMaterials(cards, mats, poolUids, hasFreeMZ, chosenUids = []) {
  if (!mats) return [];
  const n = mats.length;
  const step = chosenUids.length;
  const valid = new Set();
  const available = poolUids.filter((u) => !chosenUids.includes(u));

  if (n === 2) {
    if (step === 0) {
      for (let i = 0; i < available.length; i++) {
        for (let j = 0; j < available.length; j++) {
          if (i === j) continue;
          const c1 = cards[available[i]], c2 = cards[available[j]];
          if (!matchMaterials([def(c1), def(c2)], mats)) continue;
          if (!hasFreeMZ && c1.loc !== 'mz' && c2.loc !== 'mz') continue;
          valid.add(available[i]);
        }
      }
    } else if (step === 1) {
      const c1 = cards[chosenUids[0]];
      for (const uid of available) {
        const c2 = cards[uid];
        if (!matchMaterials([def(c1), def(c2)], mats)) continue;
        if (!hasFreeMZ && c1.loc !== 'mz' && c2.loc !== 'mz') continue;
        valid.add(uid);
      }
    }
  } else if (n === 3) {
    if (step === 0) {
      for (let i = 0; i < available.length; i++) {
        for (let j = 0; j < available.length; j++) {
          if (i === j) continue;
          for (let k = 0; k < available.length; k++) {
            if (k === i || k === j) continue;
            const c1 = cards[available[i]], c2 = cards[available[j]], c3 = cards[available[k]];
            if (!matchMaterials([def(c1), def(c2), def(c3)], mats)) continue;
            if (!hasFreeMZ && c1.loc !== 'mz' && c2.loc !== 'mz' && c3.loc !== 'mz') continue;
            valid.add(available[i]);
          }
        }
      }
    } else if (step === 1) {
      const c1 = cards[chosenUids[0]];
      for (let j = 0; j < available.length; j++) {
        for (let k = 0; k < available.length; k++) {
          if (j === k) continue;
          const c2 = cards[available[j]], c3 = cards[available[k]];
          if (!matchMaterials([def(c1), def(c2), def(c3)], mats)) continue;
          if (!hasFreeMZ && c1.loc !== 'mz' && c2.loc !== 'mz' && c3.loc !== 'mz') continue;
          valid.add(available[j]);
        }
      }
    } else if (step === 2) {
      const c1 = cards[chosenUids[0]], c2 = cards[chosenUids[1]];
      for (const uid of available) {
        const c3 = cards[uid];
        if (!matchMaterials([def(c1), def(c2), def(c3)], mats)) continue;
        if (!hasFreeMZ && c1.loc !== 'mz' && c2.loc !== 'mz' && c3.loc !== 'mz') continue;
        valid.add(uid);
      }
    }
  }
  return [...valid];
}

export const getValidFirstMaterials = (cards, mats, poolUids, hasFreeMZ) => getValidNextMaterials(cards, mats, poolUids, hasFreeMZ, []);
export const getValidSecondMaterials = (cards, mats, poolUids, hasFreeMZ, mat1Uid) => getValidNextMaterials(cards, mats, poolUids, hasFreeMZ, [mat1Uid]);
export const getValidThirdMaterials = (cards, mats, poolUids, hasFreeMZ, mat1Uid, mat2Uid) => getValidNextMaterials(cards, mats, poolUids, hasFreeMZ, [mat1Uid, mat2Uid]);

export function canFusionSummon(H, s, p) {
  const pool = availableMaterials(s, p);
  const hasFree = freeMZ(s, p) > 0;
  return s.players[p].extra.some((u) => {
    const d = def(s.cards[u]);
    return d && d.sub === 'fusion' && findMaterialCombo(s.cards, d.materials, pool, hasFree) != null;
  });
}

export function fusionSummon(s, fusionUid, p, matUids, pos = 'atk') {
  for (const u of matUids) sendToGy(s, u, 'fusion');
  const c = s.cards[fusionUid];
  const z = freeIdx(s.players[p].mz);
  if (z < 0) return false;
  detach(s, c);
  attach(s, c, 'mz', z, p);
  c.faceUp = true;
  c.pos = pos;
  c.summonTurn = s.turn;
  c.attacked = false;
  c.posChanged = false;
  emit(s, { t: 'fusionSummon', uid: fusionUid, p, materials: [...matUids], pos, zone: z });
  return true;
}

export function availableRitualTributes(s, p, allowGyBlueEyes = false, excludeUids = []) {
  const inHand = s.players[p].hand.filter((u) => !excludeUids.includes(u) && def(s.cards[u])?.kind === 'monster');
  const onField = s.players[p].mz.filter((u) => u != null && !excludeUids.includes(u));
  const pool = [...inHand, ...onField];
  if (allowGyBlueEyes) {
    const fromGy = s.players[p].gy.filter((u) => {
      if (excludeUids.includes(u)) return false;
      const d = def(s.cards[u]);
      if (!d) return false;
      return d.id === 'blue_eyes_white_dragon' || d.name === 'Blue-Eyes White Dragon' || d.id === 'dark_magician' || d.name === 'Dark Magician';
    });
    pool.push(...fromGy);
  }
  return pool;
}

export function findRitualTributeCombo(cards, tributeUids, reqLevel, exact = true, hasFreeMZ = true) {
  if (!tributeUids || !tributeUids.length) return null;
  const pool = tributeUids.map((u) => ({ uid: u, card: cards[u], level: def(cards[u])?.level || 0 }));

  function search(idx, currentUids, currentSum, hasField) {
    if (exact ? currentSum === reqLevel : currentSum >= reqLevel) {
      if (!hasFreeMZ && !hasField) return null;
      return currentUids;
    }
    if (currentSum > reqLevel && exact) return null;
    for (let i = idx; i < pool.length; i++) {
      const item = pool[i];
      if (item.level <= 0) continue;
      const res = search(
        i + 1,
        [...currentUids, item.uid],
        currentSum + item.level,
        hasField || item.card.loc === 'mz'
      );
      if (res) return res;
    }
    return null;
  }
  return search(0, [], 0, false);
}

export function getValidNextRitualTributes(cards, tributePool, reqLevel, chosenUids = [], exact = true, hasFreeMZ = true) {
  const remaining = tributePool.filter((u) => !chosenUids.includes(u));
  const currentSum = chosenUids.reduce((acc, u) => acc + (def(cards[u])?.level || 0), 0);
  const alreadyHasField = chosenUids.some((u) => cards[u]?.loc === 'mz');
  const needed = reqLevel - currentSum;
  if (needed <= 0) return [];

  const valid = [];
  for (const candidateUid of remaining) {
    const candCard = cards[candidateUid];
    const candLevel = def(candCard)?.level || 0;
    if (candLevel <= 0) continue;
    if (candLevel > needed && exact) continue;

    const nextRemaining = remaining.filter((u) => u !== candidateUid);
    const subReq = needed - candLevel;
    const canFulfill = subReq === 0
      ? (hasFreeMZ || alreadyHasField || candCard.loc === 'mz')
      : findRitualTributeCombo(cards, nextRemaining, subReq, exact, hasFreeMZ || alreadyHasField || candCard.loc === 'mz') != null;

    if (canFulfill) {
      valid.push(candidateUid);
    }
  }
  return valid;
}

export function ritualSummon(s, ritualUid, p, matUids, pos = 'atk') {
  for (const u of matUids) {
    const c = s.cards[u];
    if (!c) continue;
    if (c.loc === 'gy') banish(s, u);
    else sendToGy(s, u, 'tribute');
  }
  const c = s.cards[ritualUid];
  const z = freeIdx(s.players[p].mz);
  if (z < 0) return false;
  detach(s, c);
  attach(s, c, 'mz', z, p);
  c.faceUp = true;
  c.pos = pos;
  c.summonTurn = s.turn;
  c.attacked = false;
  c.posChanged = false;
  emit(s, { t: 'ritualSummon', uid: ritualUid, p, materials: [...matUids], pos, zone: z });
  return true;
}

export function isTuner(card) {
  if (!card) return false;
  const d = def(card);
  return !!(d && (d.tuner || d.effect?.tuner));
}

export function findSynchroCombos(cards, synchroUid, fieldMonsters) {
  const synchroCard = cards[synchroUid];
  const synchroDef = def(synchroCard);
  if (!synchroDef || synchroDef.sub !== 'synchro') return [];

  const req = synchroDef.synchroReq || {};
  const targetLevel = synchroDef.level;

  const tuners = fieldMonsters.filter((c) => {
    if (!c.faceUp || !isTuner(c)) return false;
    if (typeof req.tuner === 'function' && !req.tuner(def(c), c)) return false;
    return true;
  });

  const nonTuners = fieldMonsters.filter((c) => {
    if (!c.faceUp || isTuner(c)) return false;
    if (typeof req.nonTuner === 'function' && !req.nonTuner(def(c), c)) return false;
    return true;
  });

  const combos = [];
  for (const tuner of tuners) {
    const tunerLv = def(tuner).level || 0;
    if (tunerLv >= targetLevel) continue;
    const needed = targetLevel - tunerLv;

    function search(idx, current, sum) {
      if (sum === needed && current.length >= 1) {
        combos.push([tuner.uid, ...current.map((c) => c.uid)]);
        return;
      }
      if (sum >= needed) return;
      for (let i = idx; i < nonTuners.length; i++) {
        const nt = nonTuners[i];
        const lv = def(nt).level || 0;
        if (lv <= 0) continue;
        search(i + 1, [...current, nt], sum + lv);
      }
    }

    search(0, [], 0);
  }

  return combos;
}

export function synchroSummon(s, synchroUid, p, matUids, pos = 'atk') {
  for (const u of matUids) sendToGy(s, u, 'synchro');
  const c = s.cards[synchroUid];
  const z = freeIdx(s.players[p].mz);
  if (z < 0) return false;
  detach(s, c);
  attach(s, c, 'mz', z, p);
  c.faceUp = true;
  c.pos = pos;
  c.summonTurn = s.turn;
  c.attacked = false;
  c.posChanged = false;
  emit(s, { t: 'synchroSummon', uid: synchroUid, p, materials: [...matUids], pos, zone: z });
  openTrigger(s, { kind: 'summoned', uid: synchroUid });
  return true;
}

function setWinner(s, w, why) {
  if (s.winner == null) { s.winner = w; s.winReason = why; emit(s, { t: 'win', winner: w, reason: why }); }
}
const EXODIA = [33396948, 8124921, 44519536, 70903634, 7902349];       // Exodia the Forbidden One + the four limbs
function holdsExodia(s, p) {
  const have = new Set(s.players[p].hand.map((u) => CARDS[s.cards[u].id].ygo));
  return EXODIA.every((y) => have.has(y));
}
function checkWin(s) {
  if (s.winner != null) return;
  const ex = [s.turnPlayer, other(s.turnPlayer)].find((p) => holdsExodia(s, p));
  if (ex != null) { setWinner(s, ex, 'exodia'); return; }
  const a = s.players[0].lp <= 0, b = s.players[1].lp <= 0;
  if (a && b) setWinner(s, -1, 'lp');
  else if (a) setWinner(s, 1, 'lp');
  else if (b) setWinner(s, 0, 'lp');
}

// What the cards' effect code is allowed to call.
export const H = { monsters, spellTraps, freeMZ, draw, destroy, damage, heal, specialSummon, fusionSummon, canFusionSummon, availableMaterials, findMaterialCombo, getValidFirstMaterials, getValidSecondMaterials, getValidThirdMaterials, getValidNextMaterials, matMatches, ritualSummon, availableRitualTributes, findRitualTributeCombo, getValidNextRitualTributes, isTuner, findSynchroCombos, synchroSummon, hasDragonProtection, def, atk, dfn, discard, discardRandom, gyToHand, toDeckTop, deckToHand, rand, coin, shuffleDeck, toHand, banish, equip, takeControl, swapControl, ask, searchToHand, setPosition, reveal, sendToGy, detach, attach };

// ---- creating a duel ----------------------------------------------------------------------------------------------
export function createDuel({ decks, extraDecks = [[], []], seed = 1, first = 0, handSize = 5, shuffleDecks = true, lp = START_LP } = {}) {
  const s = {
    rs: seed | 0, uid: 0, turn: 0, turnPlayer: first, phase: null, waiting: null, winner: null, winReason: null,
    cards: {}, chain: [], prio: null, flow: null, discarding: false, events: [], first, choice: null, triggers: [], resolving: false, returns: [],
    players: [0, 1].map(() => ({ lp, deck: [], extra: [], hand: [], gy: [], banish: [], mz: Array(ZONES).fill(null), sz: Array(ZONES).fill(null), normalSummoned: false })),
  };
  for (const p of [0, 1]) {
    for (const id of decks[p]) {
      if (!CARDS[id]) throw new Error('unknown card ' + id);
      const uid = ++s.uid;
      s.cards[uid] = { uid, id, owner: p, ctrl: p, loc: 'deck', zone: -1, faceUp: false, pos: 'atk', setTurn: -1, summonTurn: -1, attacked: false, posChanged: false };
      s.players[p].deck.push(uid);
    }
    if (shuffleDecks) shuffle(s, s.players[p].deck);
    for (const id of (extraDecks[p] || [])) {
      if (!CARDS[id]) throw new Error('unknown extra card ' + id);
      const uid = ++s.uid;
      s.cards[uid] = { uid, id, owner: p, ctrl: p, loc: 'extra', zone: -1, faceUp: false, pos: 'atk', setTurn: -1, summonTurn: -1, attacked: false, posChanged: false };
      s.players[p].extra.push(uid);
    }
  }
  for (const p of [0, 1]) draw(s, p, handSize);
  checkWin(s);
  s.turnPlayer = other(first); // startTurn flips it back to `first`
  startTurn(s);
  settle(s);
  return s;
}

function startTurn(s) {
  s.turn++;
  s.turnPlayer = other(s.turnPlayer);
  const p = s.turnPlayer;
  s.players[p].normalSummoned = false;
  for (const c of monsters(s, p)) { c.attacked = false; c.attacksDone = 0; c.attackedTargets = []; c.posChanged = false; }
  emit(s, { t: 'turn', turn: s.turn, p });
  s.phase = 'draw';
  emit(s, { t: 'phase', phase: 'draw', p });
  if (s.turn > 1) draw(s, p, 1); // the first player does not draw on the first turn
  if (s.winner != null) return;
  s.phase = 'standby';
  emit(s, { t: 'phase', phase: 'standby', p });
  for (const c of monsters(s, p)) if (c.faceUp && def(c).effect?.standby) def(c).effect.standby(H, s, c, p);
  for (const c of spellTraps(s, p)) if (c.faceUp && def(c).effect?.standby) def(c).effect.standby(H, s, c, p);
  s.phase = 'main1';
  emit(s, { t: 'phase', phase: 'main1', p });
}

// ---- legal actions ------------------------------------------------------------------------------------------------
function tributeSets(s, p, n) {
  const mine = monsters(s, p).map((c) => c.uid);
  if (n === 0) return [[]];
  if (n === 1) return mine.map((u) => [u]);
  const out = [];
  for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) out.push([mine[i], mine[j]]);
  return out;
}

function getCardEffects(d) {
  if (!d) return [];
  const list = [];
  if (d.effect) list.push({ eff: d.effect, idx: 0 });
  if (d.effect2) list.push({ eff: d.effect2, idx: 1 });
  return list;
}

function canStartEffect(s, p, c, e, ev, minSpeed) {
  const d = def(c);
  if (!e || e.speed < minSpeed) return false;
  if (d.kind === 'monster') {
    if (c.loc === 'hand' && e.fromHand) { /* a Quick Effect that works from the hand */ }
    else if (c.loc !== 'mz' || !c.faceUp || c.negatedUntil >= s.turn) return false;
  } else if (c.loc === 'hand') {
    if (d.kind !== 'spell' || p !== s.turnPlayer || freeIdx(s.players[p].sz) < 0) return false;
  } else if (c.loc === 'sz') {
    if (c.faceUp) return false;
    if ((d.kind === 'trap' || d.sub === 'quick') && c.setTurn >= s.turn) return false; // not the turn it was Set
  } else return false;
  if (e.trigger && !(ev && ev.kind === e.trigger)) return false;
  if (!e.canActivate) return false;
  if (e.oncePerTurn && c.optTurn && c.optTurn[e === d.effect2 ? 1 : 0] === s.turn) return false;   // "Once per turn"
  if (e.canPay && !e.canPay(H, s, p, c)) return false;                                            // a cost it cannot pay
  return !!e.canActivate(H, s, p, c, ev);
}

function canStart(s, p, c, ev, minSpeed) {
  const d = def(c);
  return getCardEffects(d).some(({ eff }) => canStartEffect(s, p, c, eff, ev, minSpeed));
}
function activationsFor(s, p, c, ev, minSpeed) {
  const d = def(c);
  const out = [];
  const effects = getCardEffects(d);
  for (const { eff, idx } of effects) {
    if (!canStartEffect(s, p, c, eff, ev, minSpeed)) continue;
    if (eff.targets) {
      const valid = eff.targets(H, s, p, c).filter((t) => {
        const tc = s.cards[t];
        if (!tc) return false;
        if (tc.ctrl !== p && tc.faceUp) {
          if (def(tc).effect?.targetImmune || tc.unaffected === s.turn || hasDragonProtection(s, tc)) return false;
        }
        if (d.kind === 'trap' && (def(tc).effect?.trapImmune || tc.unaffected === s.turn)) return false;
        return true;
      });
      for (const t of valid) {
        if (idx > 0) out.push({ type: 'activate', uid: c.uid, effectIdx: idx, target: t });
        else out.push({ type: 'activate', uid: c.uid, target: t });
      }
    } else {
      if (idx > 0) out.push({ type: 'activate', uid: c.uid, effectIdx: idx });
      else out.push({ type: 'activate', uid: c.uid });
    }
  }
  return out;
}
function responses(s, p) {
  const top = s.chain[s.chain.length - 1];
  const minSpeed = Math.max(2, top ? top.speed : 2); // only Quick-Play Spells and Traps (speed 2+) can respond
  const ev = top ? null : s.prio && s.prio.trigger;
  const me = s.players[p];
  const out = [];
  for (const u of [...me.sz, ...me.hand, ...me.mz]) if (u != null) out.push(...activationsFor(s, p, s.cards[u], ev, minSpeed));
  return out;
}

export function legalActions(s) {
  if (s.winner != null || s.waiting == null) return [];
  const p = s.waiting;
  const me = s.players[p], opp = s.players[other(p)];
  if (s.choice) return s.choice.options.filter((u) => !s.choice.picked.includes(u)).map((uid) => ({ type: 'choose', uid }));
  if (s.prio) return [{ type: 'pass' }, ...responses(s, p)];
  if (s.discarding) return me.hand.map((uid) => ({ type: 'discard', uid }));
  const out = [];
  const mainPhase = s.phase === 'main1' || s.phase === 'main2';
  if (mainPhase) {
    for (const uid of me.hand) {
      const c = s.cards[uid], d = def(c);
      if (d.specialFromHand && d.specialFromHand.canSpecial(H, s, p, c)) {
        const opts = d.specialFromHand.options ? d.specialFromHand.options(H, s, p, c) : [null];       // (a list of Tribute choices, if it costs monsters)
        for (const t of opts) if (freeMZ(s, p) + (t ? t.length : 0) > 0) out.push(t ? { type: 'specialFromHand', uid, tributes: t } : { type: 'specialFromHand', uid });
      }
      if (d.kind === 'monster' && d.effect?.fromHand && d.effect.speed === 1) out.push(...activationsFor(s, p, c, null, 1));         // (Thunder Dragon: an ignition effect from the hand)
      if (d.kind === 'monster') {
        if (d.sub === 'ritual' || d.noNormalSummon) continue;
        if (me.normalSummoned) continue;
        for (const tr of tributeSets(s, p, tributesNeeded(d.level))) {
          if (freeMZ(s, p) + tr.length < 1) continue;
          out.push({ type: 'summon', uid, tributes: tr }, { type: 'set', uid, tributes: tr });
        }
      } else {
        if (freeIdx(me.sz) >= 0) out.push({ type: 'setST', uid });
        out.push(...activationsFor(s, p, c, null, 1));
      }
    }
    for (const c of spellTraps(s, p)) if (!c.faceUp) out.push(...activationsFor(s, p, c, null, 1));
    for (const c of monsters(s, p)) {
      if (c.faceUp && !c.attacked && !c.posChanged && !c.bound && c.summonTurn !== s.turn && !locks(s, 'lockPos', (e) => e.lockPos(def(c)))) out.push({ type: 'changePos', uid: c.uid });
      if (!c.faceUp && c.setTurn < s.turn && !c.posChanged) out.push({ type: 'flipSummon', uid: c.uid });
      if (c.faceUp) out.push(...activationsFor(s, p, c, null, 1));
    }
    for (const uid of me.gy) {
      const c = s.cards[uid], d = def(c);
      if (d && d.effect?.gyIgnition && d.effect.gyIgnition.canActivate(H, s, p, c)) {
        if (d.effect.gyIgnition.targets) {
          for (const t of d.effect.gyIgnition.targets(H, s, p, c)) {
            out.push({ type: 'activateGy', uid, target: t });
          }
        } else {
          out.push({ type: 'activateGy', uid });
        }
      }
    }
    const myMonsters = monsters(s, p);
    for (const uid of me.extra) {
      const c = s.cards[uid], d = def(c);
      if (d && d.contactFusion) {
        const combos = d.contactFusion.findCombos(H, s, p, myMonsters);
        for (const mats of combos) out.push({ type: 'contactFusion', uid, materials: mats });
      }
      if (d && d.sub === 'synchro') {
        const combos = findSynchroCombos(s.cards, uid, myMonsters);
        for (const mats of combos) out.push({ type: 'synchro', uid, materials: mats });
      }
    }
  }
  if (s.phase === 'battle' && s.turn > 1 && !locks(s, 'noAttack', (e, c) => c.ctrl !== p)) {
    const targets = monsters(s, other(p));
    for (const c of monsters(s, p)) {
      if (!c.faceUp || c.pos !== 'atk' || c.attacked || c.noAttackTurn === s.turn || c.bound || c.cantAttackTurn === s.turn) continue;
      if (attackBlocked(s, p, c)) continue;
      const d = def(c);
      if (d.effect?.attackCost && s.players[p].lp <= d.effect.attackCost) continue;
      const isAttackAll = !!d.effect?.attackAll;
      const attackedTargets = c.attackedTargets || [];
      const validTargets = isAttackAll ? targets.filter((t) => !attackedTargets.includes(t.uid)) : targets;

      if (!targets.length) {
        if (!c.attacksDone) out.push({ type: 'attack', uid: c.uid, target: null });
      } else if (d.effect?.directAttack && !c.attacksDone) {           // "can attack your opponent's Life Points directly": also an option while they have monsters
        out.push({ type: 'attack', uid: c.uid, target: null });
        for (const t of validTargets) out.push({ type: 'attack', uid: c.uid, target: t.uid });
      } else {
        for (const t of validTargets) out.push({ type: 'attack', uid: c.uid, target: t.uid });
      }
    }
  }
  if (s.phase === 'main1' && s.turn > 1) out.push({ type: 'toBattle' });
  if (s.phase === 'battle') out.push({ type: 'toMain2' });
  out.push({ type: 'endTurn' });
  return out;
}

/** Continuous Spell/Trap rules about attacking: bans by ATK (Messenger of Peace) and costs (Toll, Gravekeeper's Servant). */
function attackBlocked(s, p, c) {
  for (const q of [0, 1]) for (const f of spellTraps(s, q)) {
    const e = f.faceUp && def(f).effect;
    if (!e) continue;
    if (e.noAttackAtk && atk(c) >= e.noAttackAtk) return true;
    if (e.attackTax && !e.attackTax.canPay(H, s, p, f)) return true;
  }
  return false;
}
function payAttackTaxes(s, p) {
  for (const q of [0, 1]) for (const f of spellTraps(s, q)) { const e = f.faceUp && def(f).effect; if (e && e.attackTax) e.attackTax.pay(H, s, p, f); }
}
const keyOf = (a) => JSON.stringify({ ...a, zone: undefined });

// ---- applying an action -------------------------------------------------------------------------------------------
export function apply(s, action) {
  s.events = [];
  const legal = legalActions(s);
  const k = keyOf(action);
  if (!legal.some((a) => keyOf(a) === k)) return { events: [], error: 'illegal action: ' + k };
  const p = s.waiting;
  const me = s.players[p];
  switch (action.type) {
    case 'summon':
    case 'set': {
      const c = s.cards[action.uid];
      for (const t of action.tributes || []) sendToGy(s, t, 'tribute');
      let z = Number.isInteger(action.zone) && me.mz[action.zone] == null ? action.zone : freeIdx(me.mz);
      detach(s, c);
      attach(s, c, 'mz', z, p);
      me.normalSummoned = true;
      c.summonTurn = s.turn;
      c.posChanged = false;
      if (action.type === 'summon') {
        c.faceUp = true; c.pos = 'atk'; c.setTurn = -1;
        emit(s, { t: 'summon', kind: (action.tributes || []).length ? 'tribute' : 'normal', uid: c.uid, p, zone: z, pos: 'atk', tributes: action.tributes || [] });
        openTrigger(s, { kind: 'summoned', uid: c.uid, how: 'normal' });
      } else {
        c.faceUp = false; c.pos = 'def'; c.setTurn = s.turn;
        emit(s, { t: 'set', uid: c.uid, p, zone: z, tributes: action.tributes || [] });
      }
      break;
    }
    case 'flipSummon': {
      const c = s.cards[action.uid];
      c.faceUp = true; c.pos = 'atk'; c.posChanged = true;
      emit(s, { t: 'flip', uid: c.uid, p, kind: 'flipSummon' });
      queueFlip(s, c);
      openTrigger(s, { kind: 'summoned', uid: c.uid, how: 'flip' });
      break;
    }
    case 'specialFromHand': {
      const c = s.cards[action.uid], d = def(c);
      for (const u of action.tributes || []) sendToGy(s, u, 'tribute');
      if (d && d.specialFromHand && d.specialFromHand.resolve) {
        d.specialFromHand.resolve(H, s, p, c);
      }
      specialSummon(s, action.uid, p, action.pos || 'atk');
      break;
    }
    case 'contactFusion': {
      for (const u of (action.materials || [])) sendToGy(s, u, 'fusion');
      const c = s.cards[action.uid];
      const z = freeIdx(me.mz);
      if (z >= 0) {
        detach(s, c);
        attach(s, c, 'mz', z, p);
        c.faceUp = true;
        c.pos = action.pos || 'atk';
        c.summonTurn = s.turn;
        c.attacked = false;
        c.posChanged = false;
        emit(s, { t: 'fusionSummon', uid: action.uid, p, materials: action.materials, pos: c.pos, zone: z });
        queueSummonTrigger(s, action.uid);
      }
      break;
    }
    case 'activateGy': {
      const c = s.cards[action.uid], d = def(c);
      if (d && d.effect?.gyIgnition) {
        d.effect.gyIgnition.resolve(H, s, p, c, action.target);
      }
      break;
    }
    case 'changePos': {
      const c = s.cards[action.uid];
      c.pos = c.pos === 'atk' ? 'def' : 'atk';
      c.posChanged = true;
      emit(s, { t: 'changePos', uid: c.uid, p, pos: c.pos });
      queuePosTrigger(s, c, c.pos);
      break;
    }
    case 'synchro': {
      synchroSummon(s, action.uid, p, action.materials || [], action.pos || 'atk');
      break;
    }
    case 'setST': {
      const c = s.cards[action.uid];
      const z = Number.isInteger(action.zone) && me.sz[action.zone] == null ? action.zone : freeIdx(me.sz);
      detach(s, c);
      attach(s, c, 'sz', z, p);
      c.faceUp = false; c.setTurn = s.turn;
      emit(s, { t: 'setST', uid: c.uid, p, zone: z });
      break;
    }
    case 'activate': activate(s, p, action); break;
    case 'choose': {
      s.choice.picked.push(action.uid);
      if (s.choice.picked.length >= s.choice.count) finishChoice(s);
      break;
    }
    case 'pass': {
      s.prio.passes++;
      s.prio.player = other(s.prio.player);
      break;
    }
    case 'attack': declareAttack(s, p, action.uid, action.target); break;
    case 'toBattle': s.phase = 'battle'; emit(s, { t: 'phase', phase: 'battle', p }); break;
    case 'toMain2': s.phase = 'main2'; emit(s, { t: 'phase', phase: 'main2', p }); break;
    case 'endTurn': endTurn(s); break;
    case 'discard': {
      sendToGy(s, action.uid, 'discard');
      if (me.hand.length <= HAND_LIMIT) { s.discarding = false; nextTurn(s); }
      break;
    }
  }
  checkWin(s);
  settle(s);
  return { events: s.events };
}

function endTurn(s) {
  const p = s.turnPlayer;
  s.phase = 'end';
  emit(s, { t: 'phase', phase: 'end', p });
  giveBack(s);                                                   // monsters taken "until the End Phase" go home
  for (const q of [0, 1]) for (const c of monsters(s, q)) { c.swapped = false; if (c.tempAtk) { c.atkMod -= c.tempAtk; c.tempAtk = 0; } if (c.tempDef) { c.defMod -= c.tempDef; c.tempDef = 0; } if (c.doomTurn === s.turn) H.destroy(s, c.uid); }
  for (const q of [0, 1]) {
    for (const c of spellTraps(s, q)) if (c.faceUp && def(c).effect && def(c).effect.endPhase) def(c).effect.endPhase(H, s, c, p);
    for (const c of monsters(s, q)) if (c.faceUp && def(c).effect && def(c).effect.endPhase) def(c).effect.endPhase(H, s, c, p);
    for (const uid of [...s.players[q].gy]) {
      const c = s.cards[uid];
      if (c && c.sentTurn === s.turn && def(c)?.effect?.endPhaseGy) {
        def(c).effect.endPhaseGy(H, s, c, q);
      }
    }
  }
  if (s.players[p].hand.length > HAND_LIMIT) { s.discarding = true; return; }
  nextTurn(s);
}
function nextTurn(s) { startTurn(s); }

function queueSummonTrigger(s, uid, how = 'special') {
  const c = s.cards[uid];
  const e = def(c)?.effect;
  if (e && e.trigger === 'summoned' && !s.triggers.some((t) => t.uid === uid && t.kind === 'summoned')) {
    s.triggers.push({ uid: c.uid, kind: 'summoned', ctrl: c.ctrl, how });
  }
}

// Open a response window for the opponent (the turn player has implicitly passed).
function openTrigger(s, trigger) {
  if (trigger && trigger.kind === 'summoned') queueSummonTrigger(s, trigger.uid, trigger.how);
  s.prio = { player: other(s.turnPlayer), passes: 1, trigger };
}

function activate(s, p, action) {
  const c = s.cards[action.uid];
  const d = def(c);
  const me = s.players[p];
  if (c.loc === 'hand' && d.kind !== 'monster') {
    const z = freeIdx(me.sz);
    detach(s, c);
    attach(s, c, 'sz', z, p);
  }
  c.faceUp = true;
  const trigger = s.chain.length ? null : (s.prio && s.prio.trigger) || null;
  const eff = action.effectIdx === 1 && d.effect2 ? d.effect2 : d.effect;
  if (eff.oncePerTurn) { c.optTurn = c.optTurn || {}; c.optTurn[action.effectIdx === 1 ? 1 : 0] = s.turn; }
  if (eff.pay) eff.pay(H, s, p, c, action.target);                                                // costs are paid on activation, not on resolution
  const link = { ctrl: p, uid: c.uid, target: action.target, speed: eff.speed, negated: false, trigger, effectIdx: action.effectIdx || 0 };
  s.chain.push(link);
  emit(s, { t: 'activate', uid: c.uid, p, zone: c.zone, target: action.target, chainLink: s.chain.length });
  if (s.prio) { s.prio.passes = 0; s.prio.player = other(p); }
  else s.prio = { player: other(p), passes: 0, trigger: null };
}

function declareAttack(s, p, atkUid, tgtUid) {
  const a = s.cards[atkUid];
  const d = def(a);
  a.attacksDone = (a.attacksDone || 0) + 1;
  a.attackedTargets = a.attackedTargets || [];
  if (tgtUid != null) a.attackedTargets.push(tgtUid);

  const maxAttacks = d.effect?.attacks || 1;
  const isAttackAll = !!d.effect?.attackAll;
  const oppMonsters = monsters(s, other(p));

  if (isAttackAll) {
    if (oppMonsters.every((m) => a.attackedTargets.includes(m.uid))) {
      a.attacked = true;
    }
  } else if (a.attacksDone >= maxAttacks) {
    a.attacked = true;
  }
  payAttackTaxes(s, p);
  if (d.effect?.onDeclare) d.effect.onDeclare(H, s, a);                                   // Jirai Gumo
  if (d.effect?.attackCost) damage(s, p, d.effect.attackCost);                         // Dark Elf: 1000 LP to attack
  const tgtCard = tgtUid != null && s.cards[tgtUid];
  if (tgtCard && def(tgtCard).effect?.onAttacked) def(tgtCard).effect.onAttacked(H, s, tgtCard, a);   // Steel Scorpion, Electric Lizard
  s.flow = { kind: 'attack', atk: atkUid, tgt: tgtUid, negated: false, endBattle: false };
  emit(s, { t: 'attack', uid: atkUid, target: tgtUid, p });
  openTrigger(s, { kind: 'attackDeclared', attacker: atkUid, target: tgtUid });
}

function closePrio(s) {
  s.prio = null;
  s.resolving = true;
  continueResolving(s);
}
/** "When this card inflicts Battle Damage" (and Continuous cards like Robbin' Goblin): queue those effects for the attacker's controller. */
function queueBattleDamage(s, a) {
  if (!a || a.loc !== 'mz') return;
  const p = a.ctrl;
  for (const c of [a, ...spellTraps(s, p).filter((x) => x.faceUp)]) {
    const d = def(c);
    if ([d.effect, d.effect2].some((e) => e && e.trigger === 'battleDamage')) s.triggers.push({ uid: c.uid, kind: 'battleDamage', ctrl: p });
  }
}
/** Resolves the chain from the last link back; stops if an effect needs a decision (s.choice), to carry on after it. */
function continueResolving(s) {
  while (s.chain.length && !s.choice) {
    const link = s.chain.pop();
    const c = s.cards[link.uid];
    const cardDef = def(c);
    const eff = link.effectIdx === 1 && cardDef.effect2 ? cardDef.effect2 : cardDef.effect;
    emit(s, { t: 'resolve', uid: link.uid, p: link.ctrl, chainLink: s.chain.length + 1 });
    if (!link.negated && eff) eff.resolve(H, s, link);
    if (s.choice) return;                                        // (the link is finished once the choice is made)
    finalizeLink(s, link);
    checkWin(s);
    if (s.winner != null) break;
  }
  if (s.choice) return;
  s.resolving = false;
  if (s.winner == null && s.flow && s.flow.kind === 'attack') finishAttack(s);
}
function finalizeLink(s, link) {
  const c = s.cards[link.uid];
  if (c.loc !== 'sz' || !c.faceUp) return;
  const cardDef = def(c);
  const eff = link.effectIdx === 1 && cardDef.effect2 ? cardDef.effect2 : cardDef.effect;
  if (cardDef.sub === 'equip' && c.equippedTo != null) return;    // an Equip Card stays on the field while it has a monster
  if (eff && eff.stays) return;                                // Field Spells and Continuous cards stay
  sendToGy(s, c.uid, 'spent');
}
function finishChoice(s) {
  const ch = s.choice;
  s.choice = null;
  if (ch.stage === 'trigger') { pushTriggerLink(s, ch.trig.uid, ch.player, ch.picked[0], ch.trig.idx); return; }
  const cardDef = def(s.cards[ch.link.uid]);
  const eff = ch.link.effectIdx === 1 && cardDef.effect2 ? cardDef.effect2 : cardDef.effect;
  eff.stages[ch.stage](H, s, ch.link, ch.picked);
  if (s.choice) return;                                          // another decision follows
  finalizeLink(s, ch.link);
  checkWin(s);
  if (s.winner == null) continueResolving(s);
}

// ---- triggered effects (Flip, "sent to the Graveyard") ------------------------------------------------------------------
function queueFlip(s, c) {
  const e = def(c).effect;
  if (e && e.trigger === 'flip') s.triggers.push({ uid: c.uid, kind: 'flip', ctrl: c.ctrl });
}
function startTrigger(s) {
  const t = s.triggers.shift();
  const c = s.cards[t.uid];
  const d = def(c);
  if (!d || (t.kind === 'sentToGy' && c.loc !== 'gy') || (t.kind === 'summoned' && c.loc !== 'mz')) return;
  const eff = (d.effect && d.effect.trigger === t.kind) ? d.effect : (d.effect2 && d.effect2.trigger === t.kind) ? d.effect2 : null;
  if (!eff) return;
  t.idx = eff === d.effect2 && eff !== d.effect ? 1 : 0;
  if (eff.canActivate && !eff.canActivate(H, s, t.ctrl, c, { kind: t.kind, uid: t.uid, reason: t.reason, how: t.how })) return;
  if (eff.targets) {
    const opts = eff.targets(H, s, t.ctrl, c).filter((u) => {
      const tc = s.cards[u];
      return !(tc && tc.ctrl !== t.ctrl && tc.faceUp && (def(tc).effect?.targetImmune || hasDragonProtection(s, tc)));
    });
    if (!opts.length) return;
    s.choice = { player: t.ctrl, kind: 'target', options: opts, count: 1, picked: [], stage: 'trigger', trig: t, uid: t.uid, link: null };
    return;
  }
  pushTriggerLink(s, t.uid, t.ctrl, undefined, t.idx);
}
function pushTriggerLink(s, uid, ctrl, target, idx = 0) {
  s.chain.push({ ctrl, uid, target, speed: 1, negated: false, trigger: null, effectIdx: idx });
  emit(s, { t: 'effect', uid, p: ctrl, target });
  s.prio = { player: other(ctrl), passes: 0, trigger: null };    // the other player may respond
}

function finishAttack(s) {
  const f = s.flow;
  const a = s.cards[f.atk];
  if (f.endBattle) { s.phase = 'main2'; emit(s, { t: 'phase', phase: 'main2', p: s.turnPlayer }); }
  if (f.negated || a.loc !== 'mz') { s.flow = null; emit(s, { t: 'attackNegated', uid: f.atk }); return; }
  if (!f.calcDone) {                                            // the Damage Step: Quick Effects (Kuriboh, Kazejin...) may answer before damage is dealt
    f.calcDone = true;
    openTrigger(s, { kind: 'damageCalc', attacker: f.atk, target: f.tgt });
    return;
  }
  s.flow = null;
  const dmg = (who, n) => { if (n <= 0 || f.noDamageFor === who) return false; damage(s, who, n); return true; };
  const A0 = f.zeroAtk ? 0 : atk(a);
  const defender = other(a.ctrl);
  if (f.tgt == null) {
    if (monsters(s, defender).length && !def(a).effect?.directAttack) return; // a monster appeared meanwhile: the attack is cancelled
    emit(s, { t: 'directAttack', uid: a.uid });
    if (dmg(defender, A0)) queueBattleDamage(s, a);
    return;
  }
  const t = s.cards[f.tgt];
  if (t.loc !== 'mz') return; // the target left the field: attack cancelled
  if (!t.faceUp) { t.faceUp = true; emit(s, { t: 'flip', uid: t.uid, p: t.ctrl, kind: 'battle' }); queueFlip(s, t); }
  const A = A0, tctrl = t.ctrl;                         // (who controls it now: a destroyed monster goes home to its owner)
  if (t.pos === 'atk') {
    const T = atk(t);
    emit(s, { t: 'battle', attacker: a.uid, target: t.uid, A, T });
    if (A > T) { destroyBattle(s, t); if (dmg(tctrl, A - T)) queueBattleDamage(s, a); }
    else if (A < T) { const ctrl = a.ctrl; destroyBattle(s, a); if (dmg(ctrl, T - A)) queueBattleDamage(s, t); }
    else { destroyBattle(s, t); destroyBattle(s, a); }
  } else {
    const D = dfn(t);
    emit(s, { t: 'battle', attacker: a.uid, target: t.uid, A, T: D, defense: true });
    if (A > D) {
      destroyBattle(s, t);
      const mult = def(a).effect?.piercing || (def(a).effect?.pierce ? 1 : 0);
      if (mult > 0 && dmg(tctrl, (A - D) * mult)) queueBattleDamage(s, a);
    }
    else if (A < D) { if (dmg(a.ctrl, D - A)) queueBattleDamage(s, t); }
  }

  for (const x of [a, t]) if (x.loc === 'gy' && x.sentTurn === s.turn && def(x).effect?.endsBattle && s.phase === 'battle') { s.phase = 'main2'; emit(s, { t: 'phase', phase: 'main2', p: s.turnPlayer }); break; }
  // Post-battle effects (e.g. Twin Burst banish, Ultimate Creature destroy)
  if (a.loc === 'mz') {
    if (def(a).effect?.afterBattleBanish && t.loc === 'mz') {
      banish(s, t.uid);
    }
    if (a.destroyBattledOpponent === s.turn && t.loc === 'mz') {
      destroyBattle(s, t);
    }
  }
  if (t.loc === 'mz' && t.destroyBattledOpponent === s.turn && a.loc === 'mz') {
    destroyBattle(s, a);
  }
}
function destroyBattle(s, c) {
  if (c.loc === 'mz') {
    const d = def(c);
    if (d.effect?.battleIndestructible || c.battleIndestructible === s.turn) return;
    sendToGy(s, c.uid, 'battle');
  }
}

// Move the duel forward until a player must decide something. Players with nothing legal to respond with pass
// automatically, so the human is only asked when they actually have a response.
function settle(s) { refreshFields(s); settleLoop(s); refreshFields(s); }
function settleLoop(s) {
  for (let guard = 0; guard < 1000; guard++) {
    if (s.winner != null) { s.waiting = null; s.prio = null; s.flow = null; s.chain = []; s.choice = null; return; }
    if (s.choice) { s.waiting = s.choice.player; return; }
    if (s.prio) {
      if (s.prio.passes >= 2) { closePrio(s); continue; }
      if (responses(s, s.prio.player).length === 0) { s.prio.passes++; s.prio.player = other(s.prio.player); continue; }
      s.waiting = s.prio.player;
      return;
    }
    if (s.triggers.length && !s.resolving && !s.flow) { startTrigger(s); continue; }
    s.waiting = s.turnPlayer;
    return;
  }
  throw new Error('settle did not converge');
}

// Test helper: put a card straight into a place (so a test can set up a board without playing to it).
export const testing = {
  place(s, p, id, loc, opts = {}) {
    const uid = ++s.uid;
    const c = { uid, id, owner: p, ctrl: p, loc: null, zone: -1, faceUp: !!opts.faceUp, pos: opts.pos || 'atk', setTurn: opts.setTurn ?? -1, summonTurn: opts.summonTurn ?? -1, sentTurn: opts.sentTurn ?? -1, attacked: false, posChanged: false };
    s.cards[uid] = c;
    const zone = opts.zone ?? (loc === 'mz' ? freeIdx(s.players[p].mz) : loc === 'sz' ? freeIdx(s.players[p].sz) : -1);
    attach(s, c, loc, zone, p);
    return uid;
  },
  toGy(s, uid) { sendToGy(s, uid, 'test'); },
  clearHand(s, p) { for (const u of [...s.players[p].hand]) { const c = s.cards[u]; detach(s, c); attach(s, c, 'banish'); } },
  settle,
};
