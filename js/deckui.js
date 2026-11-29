// The deck screens on the start page: a carousel of decks (with the signature card's art), who the opponent plays, and a
// deck builder (search and filter every card the duel knows, add/remove, live stats, save, import, export).
// Card pictures are loaded from YGOPRODeck as plain <img>/background images while you look; none are stored in the repo.
import { CARDS } from './duel_cards.js';
import * as DL from './decklib.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const picY = (ygo, kind) => `https://images.ygoprodeck.com/images/${kind}/${ygo}.jpg`;
const pic = (key, kind) => picY(CARDS[key].ygo, kind);
const pref = {
  get(k, d) { try { return localStorage.getItem('yugioh.' + k) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('yugioh.' + k, v); } catch (e) { /* private window */ } },
};
const PAGE = 96;

export function initDeckUI({ loadJson = (u) => fetch(u).then((r) => r.json()) } = {}) {
  const store = new DL.DeckStore();
  const presets = DL.presetDecks().filter((d) => DL.validateDeck(d.cards).ok);
  let users = store.list();
  const decks = () => [...users, ...presets];
  const byId = (id) => decks().find((d) => d.id === id);
  let mineId = pref.get('mine', presets[0].id);
  if (!byId(mineId)) mineId = presets[0].id;
  let oppId = pref.get('opp', 'surprise');
  if (oppId !== 'surprise' && !byId(oppId)) oppId = 'surprise';

  // ---- toast ---------------------------------------------------------------------------------------------------------------
  let toastEl = null, toastT = 0;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.style.display = 'block';
    clearTimeout(toastT); toastT = setTimeout(() => { toastEl.style.display = 'none'; }, 2400);
  }

  // ---- the carousel ----------------------------------------------------------------------------------------------------------
  function deckCard(d) {
    const st = DL.deckStats(d.cards), accent = DL.accentForDeck(d.cards, d.hero);
    const total = d.cards.length || 1;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'dk' + (d.id === mineId ? ' sel' : ''); b.dataset.id = d.id;
    b.style.setProperty('--accent', accent);
    const hero = CARDS[d.hero];
    b.innerHTML = `<div class="art" style="background-image:url(${hero ? pic(d.hero, 'cards_cropped') : ''})"></div><div class="shine"></div>
      ${d.kind === 'user' ? '<span class="own">MY DECK</span>' : ''}<span class="ribbon">YOUR DECK</span>
      <div class="meta"><b>${esc(d.name)}</b><small>${esc(d.tag || (d.kind === 'user' ? 'Built by you' : ''))}</small>
      <div class="mix"><i style="width:${st.monsters / total * 100}%;background:${accent}"></i><i style="width:${st.spells / total * 100}%;background:${DL.KIND_COLOR.spell}"></i><i style="width:${st.traps / total * 100}%;background:${DL.KIND_COLOR.trap}"></i></div>
      <span class="cnt">${st.monsters} monsters · ${st.spells} spells · ${st.traps} traps</span></div>`;
    b.addEventListener('click', () => { mineId = d.id; pref.set('mine', mineId); for (const e of $('deckRail').children) e.classList.toggle('sel', e.dataset.id === mineId); renderOpp(); });
    b.addEventListener('pointermove', (e) => {                       // a little tilt and a glint that follow the pointer
      const r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      b.style.setProperty('--ry', ((x - 0.5) * 14).toFixed(1) + 'deg'); b.style.setProperty('--rx', ((0.5 - y) * 14).toFixed(1) + 'deg');
      b.style.setProperty('--mx', (x * 100).toFixed(0) + '%'); b.style.setProperty('--my', (y * 100).toFixed(0) + '%');
    });
    b.addEventListener('pointerleave', () => { b.style.setProperty('--rx', '0deg'); b.style.setProperty('--ry', '0deg'); });
    return b;
  }
  function renderRail() {
    const rail = $('deckRail');
    rail.innerHTML = '';
    for (const d of decks()) rail.appendChild(deckCard(d));
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'dk add'; add.innerHTML = '<span>+</span>New deck';
    add.addEventListener('click', () => openBuilder(null));
    rail.appendChild(add);
    const sel = rail.querySelector('.sel');
    if (sel) rail.scrollLeft = Math.max(0, sel.offsetLeft - rail.clientWidth / 2 + sel.offsetWidth / 2);
  }
  function renderOpp() {
    const box = $('oppPills');
    box.innerHTML = '';
    const sel = document.createElement('select'); sel.className = 'bigSel'; sel.setAttribute('aria-label', 'Opponent deck');
    const mk = (id, label) => { const o = document.createElement('option'); o.value = id; o.textContent = label; if (oppId === id) o.selected = true; sel.appendChild(o); };
    mk('surprise', 'Surprise me');
    for (const d of decks()) mk(d.id, d.name);
    sel.addEventListener('change', () => { oppId = sel.value; pref.set('opp', oppId); });
    box.appendChild(sel);
  }
  function refresh() { users = store.list(); if (!byId(mineId)) mineId = presets[0].id; if (oppId !== 'surprise' && !byId(oppId)) oppId = 'surprise'; renderRail(); renderOpp(); }

  // ---- the builder -----------------------------------------------------------------------------------------------------------
  const B = { id: null, name: '', cards: [], base: null, kind: 'all', type: 'all', q: '', limit: PAGE, dirty: false, list: [], scope: 'playable', set: 'all' };
  const counts = () => { const n = {}; for (const k of B.cards) n[k] = (n[k] || 0) + 1; return n; };
  const typesInPool = () => [...new Set(DL.cardsList().filter((c) => c.kind === 'monster').map((c) => c.type))].sort();

  // One row per card shown: { key (the playable card or null), id (card number), name, kind, why (when it can't be played yet) }.
  function pool() {
    const q = B.q.trim().toLowerCase(), inSet = B.set !== 'all' && DL.ALL.sets[B.set] ? new Set(DL.ALL.sets[B.set].ids) : null;
    const everything = B.scope === 'all' && DL.ALL.cards;
    let rows;
    if (everything) rows = DL.ALL.cards.map((c) => ({ key: c.key, id: c.id, name: c.name, kind: c.kind, why: c.why, atk: c.key ? CARDS[c.key].atk || 0 : -1 }));
    else rows = DL.cardsList().map((c) => ({ key: c.id, id: c.ygo, name: c.name, kind: c.kind, why: '', atk: c.atk || 0 }));
    return rows.filter((r) => (B.kind === 'all' || r.kind === B.kind) && (!q || r.name.toLowerCase().includes(q)) && (!inSet || inSet.has(r.id))
        && (B.type === 'all' || (r.key && CARDS[r.key].type === B.type)))
      .sort((a, b) => (!!b.key - !!a.key) || (a.kind === 'monster' ? 0 : 1) - (b.kind === 'monster' ? 0 : 1) || b.atk - a.atk || a.name.localeCompare(b.name));
  }
  function tile(row, fromPool) {
    const k = typeof row === 'string' ? row : row.key, t = document.createElement('div');
    const c = k ? CARDS[k] : row, small = k ? pic(k, 'cards_small') : picY(row.id, 'cards_small');
    t.className = 'tile' + (k ? '' : ' locked'); t.dataset.k = k || ''; t.title = k ? c.name : `${c.name}: ${row.why}`;
    t.style.backgroundImage = `url(${small})`;
    t.innerHTML = `<span class="nm">${esc(c.name)}</span><span class="badge"></span>${k ? '' : '<span class="soon">Not yet</span>'}`;
    const im = new Image(); im.onerror = () => t.classList.add('noimg'); im.src = small;
    t.addEventListener('click', () => { if (!k) { toast(`${c.name}: ${row.why}`); preview(row); } else if (fromPool) add(k, t); else remove(k); });
    t.addEventListener('pointerenter', () => preview(k || row));
    return t;
  }
  function badges() {
    const n = counts();
    for (const t of document.querySelectorAll('#poolGrid .tile, #deckGrid .tile')) {
      if (!t.dataset.k) continue;
      const c = n[t.dataset.k] || 0, bd = t.querySelector('.badge');
      bd.textContent = c ? '×' + c : ''; bd.style.display = c ? '' : 'none'; bd.classList.toggle('max', c >= DL.MAX_COPIES);
    }
  }
  function renderPool(reset = true) {
    const grid = $('poolGrid');
    if (reset) { B.list = pool(); B.limit = PAGE; grid.innerHTML = ''; }
    const from = grid.children.length, to = Math.min(B.list.length, B.limit);
    const frag = document.createDocumentFragment();
    for (let i = from; i < to; i++) frag.appendChild(tile(B.list[i], true));
    grid.appendChild(frag);
    $('poolMore').style.display = B.list.length > to ? 'block' : 'none';
    if (!B.list.length) grid.innerHTML = '<div class="empty">No cards match.</div>';
    badges();
  }
  function renderDeck() {
    const host = $('deckGrid');
    host.innerHTML = '';
    const n = counts(), keys = DL.sortDeck([...new Set(B.cards)]);
    if (!keys.length) host.innerHTML = '<div class="empty">Your deck is empty. Tap cards on the left to add them (up to 3 copies each, 40 to 60 cards).</div>';
    for (const [kind, label] of [['monster', 'Monsters'], ['spell', 'Spells'], ['trap', 'Traps']]) {
      const ks = keys.filter((k) => CARDS[k].kind === kind);
      if (!ks.length) continue;
      const h = document.createElement('div'); h.className = 'bHead'; h.textContent = `${label} · ${ks.reduce((a, k) => a + n[k], 0)}`;
      const g = document.createElement('div'); g.className = 'grid';
      for (const k of ks) g.appendChild(tile(k, false));
      host.append(h, g);
    }
    const st = DL.deckStats(B.cards), v = DL.validateDeck(B.cards);
    const curve = [1, 2, 3, 4, 5, 6, 7, 8].map((lv) => B.cards.filter((k) => CARDS[k].kind === 'monster' && Math.min(8, CARDS[k].level) === lv).length);
    const top = Math.max(1, ...curve);
    $('bStats').innerHTML = `<div class="curve" title="Monsters by level (1 to 8+)">${curve.map((c) => `<i style="height:${Math.max(2, c / top * 34)}px"></i>`).join('')}</div>
      <div><b>${st.monsters}</b> monsters · <b>${st.spells}</b> spells · <b>${st.traps}</b> traps<br>average ATK <b>${Math.round(st.avgAtk)}</b> · ${st.tributes} need a Tribute</div>`;
    const cnt = $('bCount');
    cnt.textContent = `${B.cards.length} / ${DL.MIN_DECK}–${DL.MAX_DECK}`; cnt.className = v.ok ? 'ok' : 'bad'; cnt.title = v.errors.join('\n');
    $('bSave').disabled = !v.ok; $('bDup').disabled = !v.ok;
    $('bDel').style.display = B.id && B.id.startsWith('user:') ? '' : 'none';
    badges();
  }
  function add(k, tileEl) {
    const n = counts()[k] || 0;
    if (n >= DL.MAX_COPIES) { if (tileEl) { tileEl.classList.remove('shake'); void tileEl.offsetWidth; tileEl.classList.add('shake'); } toast(`${CARDS[k].name}: 3 copies is the limit`); return; }
    if (B.cards.length >= DL.MAX_DECK) { toast(`A deck holds at most ${DL.MAX_DECK} cards`); return; }
    B.cards.push(k); B.dirty = true; renderDeck();
  }
  function remove(k) { const i = B.cards.indexOf(k); if (i >= 0) { B.cards.splice(i, 1); B.dirty = true; renderDeck(); } }
  function preview(k) {
    if (k && typeof k === 'object') {                                    // a card the duel cannot play yet
      $('pvBig').style.backgroundImage = `url(${picY(k.id, 'cards')})`;
      $('pvName').textContent = k.name; $('pvLine').textContent = 'Not playable yet'; $('pvText').textContent = k.why.charAt(0).toUpperCase() + k.why.slice(1) + '.';
      return;
    }
    const c = CARDS[k];
    $('pvBig').style.backgroundImage = `url(${pic(k, 'cards')})`;
    $('pvName').textContent = c.name;
    $('pvLine').textContent = c.kind === 'monster' ? `${c.attr} · ${c.type} · Level ${c.level} · ATK ${c.atk} / DEF ${c.def}` : (c.kind === 'spell' ? ({ quick: 'Quick-Play Spell', equip: 'Equip Spell', field: 'Field Spell' }[c.sub] || 'Spell') : (c.sub === 'continuous' ? 'Continuous Trap' : 'Trap'));
    $('pvText').textContent = c.text || (c.kind === 'monster' ? 'A Normal Monster.' : '');
  }
  function renderFilters() {
    const kinds = $('bKinds'); kinds.innerHTML = '';
    for (const [id, label] of [['all', 'All'], ['monster', 'Monsters'], ['spell', 'Spells'], ['trap', 'Traps']]) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'pill' + (B.kind === id ? ' sel' : ''); b.textContent = label;
      b.addEventListener('click', () => { B.kind = id; if (id === 'spell' || id === 'trap') B.type = 'all'; renderFilters(); renderPool(); });
      kinds.appendChild(b);
    }
    const scope = $('bScope'); scope.innerHTML = '';
    const sp = (label, on, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'pill' + (on ? ' sel' : ''); b.textContent = label; b.addEventListener('click', fn); scope.appendChild(b); };
    sp('Playable', B.scope === 'playable', () => { B.scope = 'playable'; renderFilters(); renderPool(); });
    sp(DL.ALL.cards ? `Everything (${DL.ALL.cards.length.toLocaleString()})` : 'Everything', B.scope === 'all', async () => {
      B.scope = 'all'; renderFilters();
      if (!DL.ALL.cards) { $('bSetInfo').textContent = 'Loading every card…'; try { await DL.loadAll(loadJson); } catch (e) { B.scope = 'playable'; toast('Could not load the full card list'); } }
      renderFilters(); renderPool();
    });
    const row = document.createElement('div'); row.className = 'selRow';
    const mkSel = (label, opts, value, onChange) => {
      const w = document.createElement('label'); w.className = 'selBox'; w.textContent = label;
      const sel = document.createElement('select');
      for (const [v, t] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = t; if (v === value) o.selected = true; sel.appendChild(o); }
      sel.addEventListener('change', () => onChange(sel.value)); w.appendChild(sel); row.appendChild(w);
    };
    const setOpts = [['all', 'All sets']];
    for (const [code, set] of Object.entries(DL.ALL.sets)) {
      const pr = DL.ALL.cards ? DL.setProgress(code) : null;
      setOpts.push([code, set.name + (pr ? ` (${pr.playable}/${pr.total} playable)` : '')]);
    }
    mkSel('Set', setOpts, B.set, async (code) => {
      B.set = code;
      if (code !== 'all' && !DL.ALL.cards) { try { await DL.loadAll(loadJson); } catch (e) { toast('Could not load the set lists'); B.set = 'all'; } }
      renderFilters(); renderPool();
    });
    if (B.kind !== 'spell' && B.kind !== 'trap') mkSel('Type', [['all', 'Any type'], ...typesInPool().map((t) => [t, t])], B.type, (t) => { B.type = t; renderFilters(); renderPool(); });
    scope.appendChild(row);
    const info = $('bSetInfo'), prog = B.set !== 'all' && DL.ALL.cards ? DL.setProgress(B.set) : null;
    info.textContent = prog ? `${prog.name}: ${prog.playable} of ${prog.total} cards playable` + (prog.missing.length ? ` · still to do: ${prog.missing.map((m) => m.name).slice(0, 12).join(', ')}${prog.missing.length > 12 ? '…' : ''}` : ' · complete!') : '';
    if (prog) {                                                  // a progress bar under the line: how much of the set the duel can play
      const bar = document.createElement('div'); bar.className = 'setBar';
      const fill = document.createElement('i'); fill.style.width = Math.round(100 * prog.playable / prog.total) + '%'; bar.appendChild(fill);
      info.appendChild(bar);
    }
    $('bTypes').innerHTML = '';
  }
  function openBuilder(deck) {
    const copy = deck && deck.kind === 'preset';
    Object.assign(B, { id: deck && !copy ? deck.id : null, name: deck ? (copy ? deck.name + ' (mine)' : deck.name) : 'New deck', cards: deck ? [...deck.cards] : [], base: deck ? deck.id : null,
      kind: 'all', type: 'all', q: '', dirty: !deck || copy });
    $('bName').value = B.name; $('bSearch').value = '';
    $('builder').dataset.tab = window.innerWidth <= 900 ? 'pool' : 'deck';
    $('builder').classList.add('open');
    if (!Object.keys(DL.ALL.sets).length) loadJson('./data/sets.json').then((s) => { DL.ALL.sets = s; renderFilters(); }).catch(() => {});
    renderFilters(); renderPool(); renderDeck();
    const first = B.cards[0] || (B.list[0] && B.list[0].key); if (first) preview(first);
    $('builder').scrollTop = 0;
  }
  function closeBuilder() {
    if (B.dirty && B.cards.length && !confirm('Close without saving this deck?')) return;
    $('builder').classList.remove('open'); B.dirty = false;
  }
  function save(asNew) {
    const heroKey = B.cards.filter((k) => CARDS[k].kind === 'monster').sort((a, b) => CARDS[b].atk - CARDS[a].atk)[0];
    const d = store.save({ id: asNew ? null : B.id, name: $('bName').value.trim() || 'My deck', cards: DL.sortDeck(B.cards), hero: heroKey });
    B.id = d.id; B.dirty = false; mineId = d.id; pref.set('mine', mineId);
    refresh(); toast(`Saved “${d.name}”`); renderDeck();
  }

  // ---- import / export ---------------------------------------------------------------------------------------------------------
  let ioMode = null;
  function openIO(mode, text = '') {
    ioMode = mode;
    $('ioTitle').textContent = mode === 'export' ? 'Export this deck' : 'Import a deck';
    $('ioHelp').textContent = mode === 'export' ? 'A .ydk list: paste it into EDOPro or YGOPRODeck, or keep it as a backup.' : 'Paste a .ydk file, or a list of names (like “3 Dark Magician”). Cards the duel can’t play yet are skipped and listed.';
    $('ioText').value = text; $('ioText').readOnly = mode === 'export';
    $('ioNote').textContent = ''; $('ioGo').textContent = mode === 'export' ? 'Copy' : 'Open in the builder';
    $('ioModal').classList.add('open');
  }
  function ioGo() {
    const text = $('ioText').value;
    if (ioMode === 'export') { try { navigator.clipboard.writeText(text); $('ioNote').textContent = 'Copied.'; } catch (e) { $('ioText').select(); $('ioNote').textContent = 'Select all and copy.'; } return; }
    const r = DL.parseDeckList(text);
    if (!r.cards.length) { $('ioNote').textContent = 'Nothing playable found in that list.'; return; }
    $('ioModal').classList.remove('open');
    openBuilder({ id: null, name: 'Imported deck', cards: r.cards, kind: 'user' });
    B.name = 'Imported deck'; B.dirty = true;
    toast(r.missing.length ? `Imported ${r.cards.length} cards. Not playable yet (skipped): ${r.missing.slice(0, 4).join(', ')}${r.missing.length > 4 ? '…' : ''}` : `Imported ${r.cards.length} cards.`);
  }

  // ---- wiring ------------------------------------------------------------------------------------------------------------------
  $('deckEdit').addEventListener('click', () => openBuilder(byId(mineId)));
  $('deckImport').addEventListener('click', () => openIO('import'));
  $('bClose').addEventListener('click', closeBuilder);
  $('bSave').addEventListener('click', () => save(false));
  $('bDup').addEventListener('click', () => save(true));
  $('bDel').addEventListener('click', () => { if (B.id && confirm('Delete this deck?')) { store.remove(B.id); B.dirty = false; refresh(); $('builder').classList.remove('open'); toast('Deck deleted'); } });
  $('bExport').addEventListener('click', () => openIO('export', DL.exportYdk(B.cards)));
  $('bImport').addEventListener('click', () => openIO('import'));
  $('bName').addEventListener('input', () => { B.dirty = true; });
  $('bSearch').addEventListener('input', (e) => { B.q = e.target.value; renderPool(); });
  $('poolMore').addEventListener('click', () => { B.limit += PAGE; renderPool(false); });
  $('ioGo').addEventListener('click', ioGo);
  $('ioCancel').addEventListener('click', () => $('ioModal').classList.remove('open'));
  $('tabPool').addEventListener('click', () => { $('builder').dataset.tab = 'pool'; $('tabPool').classList.add('sel'); $('tabDeck').classList.remove('sel'); });
  $('tabDeck').addEventListener('click', () => { $('builder').dataset.tab = 'deck'; $('tabDeck').classList.add('sel'); $('tabPool').classList.remove('sel'); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if ($('ioModal').classList.contains('open')) $('ioModal').classList.remove('open'); else if ($('builder').classList.contains('open')) closeBuilder(); } });
  renderRail(); renderOpp();

  return {
    mine: () => byId(mineId),
    /** The deck the AI plays: your choice, or a random ready-made one that isn't yours. */
    opponent(rng = Math.random) {
      if (oppId !== 'surprise' && byId(oppId)) return byId(oppId);
      const others = presets.filter((d) => d.id !== mineId);
      return others[Math.floor(rng() * others.length)];
    },
    byId, refresh, openBuilder,
  };
}
