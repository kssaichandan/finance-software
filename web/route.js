'use strict';

// ── Route List (v1.41) ───────────────────────────────────────────
// Everyone living within so many km of a place, or between two places in road
// order, ready to print. Roads are typed in once by the user (places in road order), so
// this needs no internet, no map service and no API key.
//
// Saved shape: { routes: [[place, place, …], …], links: { addressKey: placeKey },
//                pins: { placeKey: [lat, lng] }, places: [place, …] }
// places are villages on no saved route. Between any two located places the
// app finds the villages near the line itself, so saving routes is optional.
// links hold the user's manual corrections. Addresses without one are matched
// to the village list by vilMatch (villages.js).
// mode 'around' = everyone within `radius` km of the place `hub`, in every
// direction; 'between' = from → to.
let _rt = { mode: 'around', hub: '', radius: 50, from: '', to: '', show: 'overdue', view: 'list', km: 5 };
let _rtData = { routes: [], links: {}, pins: {}, places: [] };
let _rtList = [];          // all borrower summaries
let _rtEdit = null;        // { idx, text } while a route is being typed (idx -1 = new)
let _rtAddrs = [];         // address rows on screen, so handlers can use an index
let _rtAddrOpen = { need: true, check: true, ok: false };   // which address parts are unfolded
let _rtSug = {};           // choices for the Place / Showroom / Vehicle filters
let _rtPick = new Set();   // ticked borrower ids; when empty, printing covers everyone shown

const RT_SHOW = [
  ['overdue', 'Not paid (overdue)'],
  ['d30',     '≥ 30 days late'],
  ['d60',     '≥ 60 days late'],
  ['d90',     '≥ 90 days late'],
  ['month',   'No payment this month'],
  ['week',    'Due in 7 days'],
  ['pastend', 'Period over'],
  ['all',     'All running loans'],
];

// Compare places ignoring case, punctuation and extra spaces. Vowel signs
// (\p{M}) are kept: without them Kannada / Hindi / Telugu names fall apart.
function rtKey(s) {
  return String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

// key → name for every saved place.
function rtPlaces() {
  const m = new Map();
  [..._rtData.routes, _rtData.places].forEach(r => r.forEach(p => { if (!m.has(rtKey(p))) m.set(rtKey(p), p); }));
  return m;
}

// Which saved place an address belongs to ('' = none). The user's own choice
// wins, then an exact match, then the first place named inside the address
// ("Village, Post, Taluk" → the village); the longer name wins a tie.
function rtPlaceOf(address, places) {
  const a = rtKey(address);
  if (!a) return '';
  const link = Object.prototype.hasOwnProperty.call(_rtData.links, a) ? _rtData.links[a] : '';
  if (link && places.has(link)) return link;
  if (places.has(a)) return a;
  let best = '', at = Infinity;
  for (const k of places.keys()) {
    const i = (' ' + a + ' ').indexOf(' ' + k + ' ');
    if (i >= 0 && (i < at || (i === at && k.length > best.length))) { best = k; at = i; }
  }
  return best;
}

// One list of place keys, from → to in travel order with both ends included,
// for each saved route that joins the two places.
function rtParts(from, to) {
  return _rtData.routes.map(r => {
    const keys = r.map(rtKey);
    const i = keys.indexOf(from), j = keys.indexOf(to);
    if (i < 0 || j < 0) return null;
    return i <= j ? keys.slice(i, j + 1) : keys.slice(j, i + 1).reverse();
  }).filter(Boolean);
}

// With no saved route: every located place within _rt.km of the straight line
// from → to, in order along it.
function rtNearLine(from, to) {
  const A = _rtData.pins[from], B = _rtData.pins[to];
  if (!A || !B) return [];
  if (from === to) return [to];
  const kx = 111.32 * Math.cos((A[0] + B[0]) / 2 * Math.PI / 180);
  const xy = p => [(p[1] - A[1]) * kx, (p[0] - A[0]) * 110.57];     // km from A
  const [bx, by] = xy(B), len2 = bx * bx + by * by || 1e-9;
  const mid = [];
  for (const k of rtPlaces().keys()) {
    if (k === from || k === to || !_rtData.pins[k]) continue;
    const [x, y] = xy(_rtData.pins[k]);
    const t = (x * bx + y * by) / len2;
    if (t >= 0 && t <= 1 && Math.hypot(x - t * bx, y - t * by) <= _rt.km) mid.push([t, k]);
  }
  return [from, ...mid.sort((a, b) => a[0] - b[0]).map(m => m[1]), to];
}

// Every place from → to as one list. A saved route wins; if several join the
// two places all are covered, and no place repeats.
function rtBetween(from, to) {
  const parts = rtParts(from, to);
  if (!parts.length) return rtNearLine(from, to);
  return [...new Set(parts.flat().filter(k => k !== to)), to];
}

// Every located place within _rt.radius km of `hub`, nearest first.
function rtAround(at) {
  const c = _rtData.pins[at];
  if (!c) return [];
  return [...rtPlaces().keys()].filter(k => _rtData.pins[k]).map(k => [vilKm(c, _rtData.pins[k]), k])
    .filter(x => x[0] <= _rt.radius).sort((a, b) => a[0] - b[0]).map(x => x[1]);
}

// "12 km north-east" of the centre; '' for the centre itself and between two places.
const RT_DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
function rtAway(key) {
  const a = _rt.mode === 'around' && _rtData.pins[_rt.hub], b = _rtData.pins[key];
  if (!a || !b || key === _rt.hub) return '';
  const deg = Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI;
  return `${Math.max(1, Math.round(vilKm(a, b)))} km ${RT_DIRS[Math.round((deg + 360) / 45) % 8]}`;
}

// The place keys the screen is about, or null while nothing is chosen yet.
function rtChosen() {
  if (_rt.mode === 'around') return _rt.hub ? rtAround(_rt.hub) : null;
  return _rt.from && _rt.to ? rtBetween(_rt.from, _rt.to) : null;
}

function rtWanted(s) {
  if (s.closed || !passesFilterPanel(s, todayISO())) return false;
  if (_rt.show === 'overdue') return s.is_overdue;
  if (_rt.show === 'd30' || _rt.show === 'd60' || _rt.show === 'd90') return s.is_overdue && s.days_overdue >= +_rt.show.slice(1);
  if (_rt.show === 'week') { const d = daysUntilDue(s, todayISO()); return d !== null && d >= 0 && d <= 7; }
  if (_rt.show === 'pastend') return periodOver(s);
  if (_rt.show === 'month') {
    // A brand-new loan with no installment due yet has nothing to pay.
    return s.expected_installments > 0 && (s.last_payment_date || '') < todayISO().slice(0, 8) + '01';
  }
  return true;
}

// [{ key, name, items }] for the given place keys, in that order.
function rtStops(keys) {
  const places = rtPlaces();
  const by = new Map(keys.map(k => [k, []]));
  _rtList.filter(rtWanted).forEach(s => {
    const k = rtPlaceOf(s.address, places);
    if (by.has(k)) by.get(k).push(s);
  });
  return [...by].map(([key, items]) => ({
    key,
    name: places.get(key),
    away: rtAway(key),
    items: items.sort((a, b) => b.overdue_amount - a.overdue_amount || a.name.localeCompare(b.name)),
  }));
}

// The chosen places, only those that have someone.
function rtGroups() {
  return rtStops(rtChosen() || []).filter(g => g.items.length);
}

const rtOwed = s => Math.max(0, s.overdue_amount);
const rtSum = (items, fn) => items.reduce((t, s) => t + fn(s), 0);

// ── Screen ───────────────────────────────────────────────────────
async function renderRoute() {
  const my = _navSeq;
  loading(true);
  let saved, list;
  try { [saved, list, , _rtSug] = await Promise.all([api('get_routes'), getBorrowersCached(), loadThumbs(), api('get_suggestions'), loadVillageList()]); }
  finally { loading(false); }
  if (staleNav(my)) return;
  _rtData = saved;
  _rtList = list || [];
  vilMatch(_rtList.map(s => s.address));
  if (!_rt.hub && rtPlaces().size) {
    const v = vilSearch('Pavagada').find(r => r.v.town);
    if (v) _rt.hub = vilPlace(v.v);
  }
  drawRoute();
}

function drawRoute() {
  cbHide();
  const places = rtPlaces();
  const around = _rt.mode === 'around';
  if (!places.has(_rt.hub) || !_rtData.pins[_rt.hub]) _rt.hub = '';
  if (!places.has(_rt.from)) _rt.from = '';
  const reach = [...places.keys()].filter(k => _rt.from && (rtParts(_rt.from, k).length || (_rtData.pins[_rt.from] && _rtData.pins[k])));
  if (!reach.includes(_rt.to)) _rt.to = '';
  rtPrunePicks();
  document.getElementById('view').innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">🛣 Route List</div>
        <div class="page-subtitle">${around ? 'Every borrower around a place, in all directions, nearest first' : 'Pick two places to see every borrower between them, in road order'}</div>
      </div>
      <div class="header-actions">
        <button class="btn btn-primary" onclick="printRouteList()" title="One table, with space to write what was collected">🖨 Print list<span class="rt-n"></span></button>
        <button class="btn btn-outline" onclick="printRouteFull()" title="Everything about each borrower, including all payments">🖨 Print full details<span class="rt-n"></span></button>
      </div>
    </div>
    ${places.size ? `
      <div class="chip-row">${[['around', '🎯 Around a place'], ['between', '🛣 Between two places']].map(([k, l]) => `<button class="qchip ${_rt.mode === k ? 'active' : ''}" data-mode="${k}" onclick="setRouteMode('${k}')">${l}</button>`).join('')}</div>
      ${around ? `<div class="col-custom">
        <label for="rt-radius">Within</label>
        <select class="filter-select" id="rt-radius" onchange="_rt.radius=+this.value; drawRoute()" title="Straight-line distance, not road distance">
          ${[5, 10, 20, 30, 40, 50, 60, 75, 100].map(k => `<option value="${k}" ${k === _rt.radius ? 'selected' : ''}>${k} km</option>`).join('')}</select>
        <label for="rt-hub">of</label>${rtComboHtml('hub', places)}
        <span class="form-hint">in all directions (straight line)</span>
      </div>` : `<div class="col-custom">
        <label for="rt-from">From</label>${rtComboHtml('from', places)}
        <label for="rt-to">To</label>${rtComboHtml('to', places)}
        <button class="btn btn-outline btn-sm" onclick="swapRoute()" ${_rt.to ? '' : 'disabled'}>⇄ Reverse</button>
        ${_rt.to ? (rtParts(_rt.from, _rt.to).length ? '<span class="form-hint">Using your saved route</span>' : `<label for="rt-km">Villages within</label>
        <select class="filter-select" id="rt-km" onchange="_rt.km=+this.value; drawRoute()" title="Distance from the straight line between the two places">
          ${[2, 3, 5, 8, 12].map(k => `<option value="${k}" ${k === _rt.km ? 'selected' : ''}>${k} km</option>`).join('')}</select>
        <span class="form-hint">of the straight line</span>`) : ''}
      </div>`}
      <div class="chip-row">
        ${RT_SHOW.map(([k, l]) => `<button class="qchip ${_rt.show === k ? 'active' : ''}" data-show="${k}" onclick="_rt.show='${k}'; drawRoute()">${l}</button>`).join('')}
        <span class="rt-view">${[['list', '☰ List'], ['map', '🗺 Map']].map(([k, l]) => `<button class="qchip ${_rt.view === k ? 'active' : ''}" onclick="setRouteView('${k}')">${l}</button>`).join('')}</span>
      </div>` : ''}
    ${places.size ? renderFilterPanel(_rtSug) : ''}
    <div id="rt-result">${places.size && _rt.view === 'map' ? rtMapHtml() : rtResultHtml()}</div>
    ${rtAddressHtml(places)}
    ${rtRoutesHtml()}`;
  rtUpdatePicks();
  updateActiveFilterCount();
  if (places.size && _rt.view === 'map') mountRouteMap();
}

function rtPrunePicks() {
  const shown = new Set(rtGroups().flatMap(g => g.items).map(s => s.borrower_id));
  _rtPick = new Set([..._rtPick].filter(id => shown.has(id)));
}

// After a change in the Filters panel: refresh only the results, so the box
// being typed in keeps its focus.
function drawRouteResults() {
  // "On time" / "Advance" can never match one of the late-only buttons.
  if (['ontime', 'advance'].includes(filters.standing) && ['overdue', 'd30', 'd60', 'd90'].includes(_rt.show)) {
    _rt.show = 'all';
    document.querySelectorAll('.qchip[data-show]').forEach(el => el.classList.toggle('active', el.dataset.show === 'all'));
  }
  rtPrunePicks();
  if (_rt.view === 'map') { rmRedrawSide(); drawRouteMap(); }
  else document.getElementById('rt-result').innerHTML = rtResultHtml();
  rtUpdatePicks();
  updateActiveFilterCount();
}

// ── Place boxes: type to search, or select from the list ─────────
// which = 'from', 'to', or the index of an address row in _rtAddrs.
function rtComboHtml(which, places) {
  const adr = _rtAddrs[which], off = which === 'to' && !_rt.from;
  return `<input class="form-control rt-combo" id="rt-${which}" type="text" autocomplete="off" ${adr ? `aria-label="Village for ${esc(adr.text)}"` : ''}
      placeholder="${off ? 'Choose From first' : 'Type or select a village'}" value="${esc(places.get(rtComboKey(which)))}" ${off ? 'disabled' : ''}
      onfocus="this.select(); openRtCombo('${which}', '')" onclick="if(!_cb)openRtCombo('${which}', '')" oninput="openRtCombo('${which}', this.value)"
      onkeydown="cbKey(event)" onblur="closeRtCombo('${which}')" />`;
}

function rtComboKey(which) { return which in _rt ? _rt[which] : _rtAddrs[which].place; }

// Saved places matching the text, best first. The spellings used in borrowers'
// addresses count too, so "hullikatte" finds the place saved as Huralikatte.
function rtSearchPlaces(text) {
  const places = rtPlaces(), q = rtKey(text);
  const names = new Map([...places.keys()].map(k => [k, []]));
  Object.entries(_rtData.links).forEach(([addr, k]) => { if (names.has(k)) names.get(k).push(addr); });
  const rows = [];
  for (const [k, spelled] of names) {
    const also = spelled.find(a => a.includes(q));
    const score = !q || k.startsWith(q) ? 0 : k.includes(q) ? 1 : also ? 2 : -1;
    if (score >= 0) rows.push({ key: k, name: places.get(k), score, also: score === 2 ? also : '' });
  }
  return rows.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
}

function openRtCombo(which, text) {
  let q = text.trim();
  const adr = _rtAddrs[which];
  // An address with no village yet: open with the villages that look like it.
  const guess = !q && adr && !adr.place ? adr.key.split(' ') : null;
  const mine = guess ? [] : rtSearchPlaces(q);
  let vils = vilSearch(guess ? guess.join(' ') : q);
  for (let n = guess ? guess.length - 1 : 0; !vils.length && n > 0; n--) vils = vilSearch(guess.slice(0, n).join(' '));
  if (guess && !vils.length) vils = vilSearch('');
  const pins = mine.map(o => _rtData.pins[o.key]).filter(Boolean);
  vils = vils.filter(r => !pins.some(p => vilKm(p, r.v.pin) < 1.5));      // already in the first part
  const opts = [...mine.map(o => {
    const far = which === 'hub' ? !_rtData.pins[o.key]
      : which === 'to' && !(rtParts(_rt.from, o.key).length || (_rtData.pins[_rt.from] && _rtData.pins[o.key]));
    return { k: o.key, far, html: `${esc(o.name)}${o.also ? `<span class="cell-sub">${esc(o.also)}</span>` : ''}${far ? '<span class="cell-sub">location not set yet</span>' : ''}`,
      pick: () => chooseRtPlace(which, o.key, far) };
  }), ...vils.map(r => ({ k: r.v.full, html: vilRowHtml(r), pick: () => chooseRtPlace(which, vilPlace(r.v), false, true) }))];
  // Only for a village that is in no list at all.
  if (rtKey(q) && !opts.length) opts.push({ k: '', html: `➕ Add “${esc(q)}” and show it on the map`, pick: () => newRoutePlace(q, _rtData.links, which) });
  cbShow(document.getElementById('rt-' + which), opts, vilNote(vils), q && !opts[0].html.startsWith('➕') ? 0 : -1);
}

function closeRtCombo(which) {
  cbHide();
  const input = document.getElementById('rt-' + which);
  if (input) input.value = rtPlaces().get(rtComboKey(which)) || '';     // half-typed text is not a choice
}

async function chooseRtPlace(which, key, far, isNew) {
  if (!(which in _rt)) { _vilGuess.delete(_rtAddrs[which].key); await saveRoutes({ ..._rtData, links: { ..._rtData.links, [_rtAddrs[which].key]: key } }); return; }
  // Without a location there is no way to tell what lies between: set it first.
  if (far && which === 'hub') { _rt.view = 'map'; startRoutePin(key, which); return; }
  if (far) { _rt.view = 'map'; startRoutePin(rmPin(_rt.from) ? key : _rt.from, rmPin(_rt.from) ? which : ''); return; }
  endRoutePin();
  _rt[which] = key;
  if (isNew) await saveRoutes(_rtData); else drawRoute();
}

// Save a new village, then go straight to choosing its location on the map.
// useAs = 'from' / 'to' selects it in that box once the location is saved.
async function newRoutePlace(name, links, useAs) {
  const adr = _rtAddrs[useAs];
  if (adr) { _vilGuess.delete(adr.key); links = { ...links, [adr.key]: rtKey(name) }; useAs = ''; }
  if (!await saveRoutes({ ..._rtData, links, places: [..._rtData.places, name.trim()] })) return;
  _rt.view = 'map';
  startRoutePin(rtKey(name), useAs);
  document.querySelector('.main-content').scrollTop = 0;
}

// ── Ticking borrowers to print ───────────────────────────────────
function rtTick(ids, on) {
  ids.forEach(id => { if (on) _rtPick.add(id); else _rtPick.delete(id); });
  rtUpdatePicks();
}

// Bring every tick box and the button labels in line with _rtPick.
function rtUpdatePicks() {
  document.querySelectorAll('.rt-tick').forEach(el => {
    const ids = el.dataset.ids.split(',').map(Number);
    const n = ids.filter(id => _rtPick.has(id)).length;
    el.checked = n === ids.length;
    el.indeterminate = n > 0 && n < ids.length;
  });
  document.querySelectorAll('.rt-n').forEach(el => { el.textContent = _rtPick.size ? ` (${_rtPick.size} ticked)` : ''; });
}

function rtTickHtml(items, label) {
  return `<input type="checkbox" class="row-check rt-tick" data-ids="${items.map(s => s.borrower_id).join(',')}" aria-label="${esc(label)}"
    onclick="event.stopPropagation(); rtTick(this.dataset.ids.split(',').map(Number), this.checked)" />`;
}

function setRouteView(v) {
  endRoutePin();
  _rt.view = v;
  drawRoute();
}

function setRouteMode(m) {
  endRoutePin();
  _rt.mode = m;
  drawRoute();
}

function swapRoute() {
  [_rt.from, _rt.to] = [_rt.to, _rt.from];
  drawRoute();
}

function rtResultHtml() {
  if (!rtPlaces().size) {
    return _rtEdit ? '' : `<div class="card rt-gap"><div class="empty-state">
      <div class="empty-icon">🛣</div><h3>Add your villages</h3>
      <p>Under “Village needed” below, type or select the village for each address.</p>
      <button class="btn btn-outline" style="margin-top:14px" onclick="editRoute(-1)">+ Add route</button></div></div>`;
  }
  if (!rtChosen()) {
    if (_rt.mode === 'around') return '<div class="card rt-gap"><div class="empty-state"><h3>Choose a place</h3><p>Type or select it in the box above.</p></div></div>';
    return `<div class="card rt-gap"><div class="empty-state"><h3>Choose From and To</h3>
      <p>Both places are included in the list.</p></div></div>`;
  }
  const groups = rtGroups();
  const all = groups.flatMap(g => g.items);
  // A place with no location cannot be measured, so say who is missing.
  const places = rtPlaces();
  const lost = _rt.mode === 'around' ? _rtList.filter(rtWanted).map(s => rtPlaceOf(s.address, places)).filter(k => k && !_rtData.pins[k]) : [];
  const warn = lost.length ? `<div class="rt-warn">⚠ <b>${lost.length}</b> not counted: ${[...new Set(lost)].map(k => esc(places.get(k))).join(', ')} ${new Set(lost).size > 1 ? 'have' : 'has'} no location yet. Set it in the Map view.</div>` : '';
  if (!all.length) {
    return `${warn}<div class="card rt-gap"><div class="empty-state"><h3>No borrowers to show here</h3>
      <p>Nobody ${_rt.mode === 'around' ? `within ${_rt.radius} km of ${esc(rtPlaces().get(_rt.hub))}` : 'between these places'} matches “${esc(rtShowLabel())}”.</p></div></div>`;
  }
  let n = 0;
  return `${warn}
    <div class="kpi-grid">
      ${kpi({ label: 'Borrowers', value: String(all.length), sub: `in ${groups.length} place${groups.length !== 1 ? 's' : ''}`, cls: 'k-primary' })}
      ${kpi({ label: 'Overdue to collect', value: money(rtSum(all, rtOwed)), sub: 'late installments', cls: 'k-danger' })}
      ${kpi({ label: 'Full balance', value: money(rtSum(all, s => s.remaining)), sub: 'if everyone cleared the loan', cls: 'k-violet' })}
    </div>
    <div class="form-hint" style="margin-bottom:8px">Tick borrowers to print only those. With nothing ticked, everyone in the list is printed.</div>
    <div class="card rt-gap"><div class="table-wrap"><table class="data-table">
      <thead><tr><th class="td-check">${rtTickHtml(all, 'Tick everyone')}</th><th>#</th><th>Borrower</th><th>Phone</th><th>Vehicle</th><th class="num">EMI</th><th>Last paid</th><th class="num">Overdue</th><th class="num">Balance</th></tr></thead>
      <tbody>${groups.map(g => `
        <tr class="rt-place"><td class="td-check">${rtTickHtml(g.items, 'Tick everyone in ' + g.name)}</td><td colspan="6">📍 ${esc(g.name)} (${g.items.length})${g.away ? ` <span class="rt-away">${g.away}</span>` : ''}</td><td class="num">${money(rtSum(g.items, rtOwed))}</td><td class="num">${money(rtSum(g.items, s => s.remaining))}</td></tr>
        ${g.items.map(s => `<tr onclick="showDetail(${s.borrower_id})" title="Open ${esc(s.name)}">
          <td class="td-check">${rtTickHtml([s], 'Tick ' + s.name)}</td><td>${++n}</td>
          <td><div class="ph-name">${thumbHtml(s)}<div><strong>${esc(s.name)}</strong> ${s.book_ref ? `<span class="book-ref-tag">${esc(s.book_ref)}</span>` : ''}
            <div class="cell-sub">${[s.father_name ? 'S/o ' + s.father_name : '', s.address].filter(Boolean).map(esc).join(' · ')}</div></div></div></td>
          <td>${[s.phone, s.phone2].filter(Boolean).map(esc).join('<br>') || '—'}</td>
          <td>${esc(s.vehicle_no) || '—'}<div class="cell-sub">${esc(s.vehicle_type)}</div></td>
          <td class="num">${money(s.installment_amount)}</td>
          <td>${fmtDate(s.last_payment_date) || 'Never'}</td>
          <td class="num">${s.is_overdue ? `<b class="t-danger">${money(s.overdue_amount)}</b><div class="cell-sub">${s.days_overdue} days</div>` : '—'}</td>
          <td class="num">${money(s.remaining)}</td></tr>`).join('')}`).join('')}
      </tbody></table></div></div>`;
}

function rtShowLabel() { return [RT_SHOW.find(x => x[0] === _rt.show)[1], ...activeFilterParts()].join(' · '); }

// Which village each address belongs to: first the addresses still waiting for
// one (with the borrowers' names, as they are in no route list), then the rest.
function rtAddressHtml(places) {
  const rows = new Map();
  const blank = [];
  _rtList.filter(s => !s.closed).forEach(s => {
    const k = rtKey(s.address);
    if (!k) { blank.push(s); return; }
    if (!rows.has(k)) rows.set(k, { key: k, text: s.address.trim(), who: [] });
    rows.get(k).who.push(s);
  });
  _rtAddrs = [...rows.values()].map(r => ({ ...r, place: rtPlaceOf(r.text, places) }))
    .sort((a, b) => a.text.localeCompare(b.text));
  _rtAddrs.forEach((r, i) => { r.i = i; });
  // Placed, but not surely: an unknown village kept at its town, or several
  // villages with this name.
  _rtAddrs.forEach(r => { r.doubt = !r.place ? '' : _vilGuess.has(r.key) ? 'More than one village has this name' : vilUnknown(r.text, places) ? 'Village not known, kept here for now' : ''; });
  const need = _rtAddrs.filter(r => !r.place), check = _rtAddrs.filter(r => r.doubt), ok = _rtAddrs.filter(r => r.place && !r.doubt);
  const loans = list => rtSum(list, r => r.who.length);
  const people = who => who.map(s => `<a class="rt-who" onclick="showDetail(${s.borrower_id})">${esc(s.name)}</a>`).join(', ');
  const row = (r, showWho) => `<tr><td>${esc(r.text)}</td>${showWho ? `<td>${people(r.who)}</td>` : `<td class="num">${r.who.length}</td>`}
    <td>${rtComboHtml(r.i, places)}${r.doubt ? `<div class="cell-sub">${r.doubt}</div><button class="btn btn-outline btn-sm" onclick="chooseRtPlace(${r.i}, _rtAddrs[${r.i}].place)">✓ This is right</button>` : ''}</td></tr>`;
  const part = (id, title, list, showWho, extra) => list.length || extra ? `
    <details class="card table-toggle rt-part-${id}" ${_rtAddrOpen[id] ? 'open' : ''} ontoggle="_rtAddrOpen.${id}=this.open">
      <summary>${title}</summary>
      <div class="table-wrap"><table class="data-table compact">
        <thead><tr><th>Address typed</th>${showWho ? '<th>Borrowers</th>' : '<th class="num">Running loans</th>'}<th>Village</th></tr></thead>
        <tbody>${extra || ''}${list.map(r => row(r, showWho)).join('')}</tbody></table></div>
    </details>` : '';
  const noAddress = blank.length ? `<tr><td class="t-muted">No address typed</td><td>${people(blank)}</td><td class="t-muted">Open the borrower and add the address</td></tr>` : '';
  const hidden = loans(need) + blank.length;
  return `
    ${hidden && places.size ? `<div class="rt-warn">⚠ <b>${hidden}</b> running loan${hidden !== 1 ? 's have' : ' has'} no village yet, so ${hidden !== 1 ? 'they are' : 'it is'} in no route list. Choose the village below.</div>` : ''}
    ${part('need', `⚠ Village needed (${hidden} loan${hidden !== 1 ? 's' : ''})`, need, true, noAddress)}
    ${part('check', `❓ Check the village (${loans(check)} loan${loans(check) !== 1 ? 's' : ''})`, check, true)}
    ${part('ok', `✅ Village known (${loans(ok)} loans, ${ok.length} addresses)`, ok, false)}`;
}

// ── Saved routes ─────────────────────────────────────────────────
function rtRoutesHtml() {
  const rows = _rtData.routes.map((r, i) => `
    <div class="rt-route"><div><b>${esc(r[0])} → ${esc(r[r.length - 1])}</b>
      <div class="cell-sub">${r.map(esc).join(' → ')}</div></div>
      <div class="rt-btns"><button class="btn btn-outline btn-sm" onclick="editRoute(${i})">Edit</button>
      <button class="btn-danger-sm" onclick="deleteRoute(${i})">Delete</button></div></div>`).join('');
  return `<div class="card rt-gap">
    <div class="card-header"><span class="card-title">Saved routes (${_rtData.routes.length})</span>
      <span class="rt-btns"><button class="btn btn-outline btn-sm" onclick="importVillages()" title="Load places, map locations and address matches from a villages file">⬆ Import villages</button>
      <button class="btn btn-outline btn-sm" onclick="editRoute(-1)">+ Add route</button></span></div>
    ${rows || _rtEdit ? '' : '<div class="rm-head form-hint">Optional. Save a route only when the straight line misses the road you take.</div>'}
    <div class="rm-head form-hint">Village list © OpenStreetMap contributors and DataMeet Community (ODbL)</div>
    ${_rtEdit ? `<div class="rt-edit">
      <label for="rt-text"><b>${_rtEdit.idx < 0 ? 'New route' : 'Edit route'}</b> — one place per line, in the order you pass them on the road</label>
      <textarea class="form-control" id="rt-text" rows="9" placeholder="Kolar&#10;Village A&#10;Village B&#10;Bangarpet"
        oninput="_rtEdit.text=this.value">${esc(_rtEdit.text)}</textarea>
      <div class="form-hint">Click an address you have already used to add it at the end:</div>
      <div class="chip-row rt-chips">${rtKnownAddresses().map(a => `<button type="button" class="qchip" onclick="addRoutePlace(this.textContent)">${esc(a)}</button>`).join('') || '<span class="form-hint">None yet</span>'}</div>
      <div class="rt-btns"><button class="btn btn-primary" onclick="submitRoute()">Save route</button>
      <button class="btn btn-ghost" onclick="_rtEdit=null; drawRoute()">Cancel</button></div></div>` : ''}
    ${rows}</div>`;
}

function rtKnownAddresses() {
  const m = new Map();
  _rtList.forEach(s => { const k = rtKey(s.address); if (k && !m.has(k)) m.set(k, s.address.trim()); });
  return [...m.values()].sort((a, b) => a.localeCompare(b));
}

function editRoute(i) {
  _rtEdit = { idx: i, text: i < 0 ? '' : _rtData.routes[i].join('\n') };
  drawRoute();
  document.getElementById('rt-text').focus();
}

function addRoutePlace(name) {
  const lines = _rtEdit.text.split('\n').map(x => x.trim()).filter(Boolean);
  if (lines.some(l => rtKey(l) === rtKey(name))) { toast(`${name} is already in this route.`, 'info'); return; }
  _rtEdit.text = [...lines, name].join('\n');
  document.getElementById('rt-text').value = _rtEdit.text;
}

async function submitRoute() {
  const stops = _rtEdit.text.split('\n').map(x => x.trim()).filter(x => rtKey(x));
  const keys = stops.map(rtKey);
  const twice = stops.find((_, i) => keys.indexOf(keys[i]) !== i);
  if (twice) { toast(`${twice} is in the list twice. Keep it once.`, 'error'); return; }
  if (stops.length < 2) { toast('Enter at least two places, one per line.', 'error'); return; }
  const routes = _rtData.routes.slice();
  if (_rtEdit.idx < 0) routes.push(stops); else routes[_rtEdit.idx] = stops;
  if (await saveRoutes({ ..._rtData, routes }, () => { _rtEdit = null; })) toast('Route saved.', 'success');
}

async function deleteRoute(i) {
  const r = _rtData.routes[i];
  if (!confirm(`Delete the route ${r[0]} → ${r[r.length - 1]}?\n\nBorrowers and payments are not affected.`)) return;
  const routes = _rtData.routes.filter((_, j) => j !== i);
  endRoutePin();
  await saveRoutes({ ..._rtData, routes }, () => { _rtEdit = null; });
}

// Load a villages file ({routes, links, pins, places}). It only adds: anything
// already set up in this app is kept as it is.
function importVillages() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = async () => {
    if (!input.files.length) return;
    let f;
    try { f = JSON.parse(await input.files[0].text()); } catch (_) { f = null; }
    if (!f || !Array.isArray(f.places) || !Array.isArray(f.routes) || !f.links || !f.pins) {
      toast('This is not a villages file.', 'error'); return;
    }
    const have = rtPlaces();
    const places = f.places.filter(p => !have.has(rtKey(p)));
    if (!confirm(`Add ${places.length} new places from this file?\n\nPlaces you already set up stay as they are. Borrowers and payments are not affected.`)) return;
    const same = r => JSON.stringify(r.map(rtKey));
    const old = new Set(_rtData.routes.map(same));
    Object.keys(f.links).forEach(a => { if (_vilGuess.delete(a)) delete _rtData.links[a]; });   // the file knows better than a guess
    if (await saveRoutes({
      routes: [..._rtData.routes, ...f.routes.filter(r => !old.has(same(r)))],
      links: { ...f.links, ..._rtData.links },
      pins: { ...f.pins, ..._rtData.pins },
      places: [..._rtData.places, ...places],
    })) toast(`${places.length} places added.`, 'success');
  };
  input.click();
}

async function saveRoutes(next, onSaved) {
  let r;
  // A guess is worked out again each time, so it is never stored as if chosen.
  const links = Object.fromEntries(Object.entries(next.links).filter(([a]) => !_vilGuess.has(a)));
  try { r = await api('save_routes', { ...next, links }); } catch (_) { drawRoute(); return false; }
  if (!r.success) { showApiError(r); drawRoute(); return false; }
  _rtData = next;
  if (onSaved) onSaved();
  if (currentView === 'route') drawRoute();
  return true;
}

// ── Printing ─────────────────────────────────────────────────────
// Groups for printing, or null (with a message) when there is nothing to print.
function rtPrintable() {
  if (!rtChosen()) { toast(_rt.mode === 'around' ? 'Choose a place first.' : 'Choose From and To first.', 'error'); return null; }
  let groups = rtGroups();
  if (_rtPick.size) {
    groups = groups.map(g => ({ ...g, items: g.items.filter(s => _rtPick.has(s.borrower_id)) })).filter(g => g.items.length);
  }
  if (!groups.length) { toast('Nothing to print in this list.', 'error'); return null; }
  return groups;
}

function rtTitle() {
  const p = rtPlaces();
  const where = _rt.mode === 'around' ? `Within ${_rt.radius} km of ${p.get(_rt.hub)}` : `${p.get(_rt.from)} → ${p.get(_rt.to)}`;
  return `${where} · ${rtShowLabel()}${_rtPick.size ? ' · selected borrowers' : ''}`;
}

function rtOpenPrint(html) {
  const win = window.open('', '_blank', 'width=1100,height=800');
  if (!win) { toast('Pop-up blocked. Allow pop-ups for this app and try again.', 'error'); return; }
  win.document.open(); win.document.write(html); win.document.close();
}

// photos = { borrower_id: full-size picture }: the small list picture would
// print blurred. Every village gets its own heading, count and table.
function rtPrintHtml(groups, photos) {
  const all = groups.flatMap(g => g.items);
  const biz = (window.BUSINESS_NAME || '').trim();
  const two = (a, b) => [a, b].filter(Boolean).map(esc).join('<br>');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Route list ${esc(rtTitle())}</title>
  <style>@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}body{font:9pt 'Segoe UI','Nirmala UI',Arial,sans-serif;color:#111;margin:0}
  h1{font-size:14pt;margin:0}.meta{margin:2px 0 8px}table{width:calc(100% - 1px);border-collapse:collapse}
  th,td{border:1px solid #999;padding:3px 5px;text-align:left;vertical-align:top}th{background:#eee}
  .n{text-align:right;white-space:nowrap}.w{width:28mm}tr{page-break-inside:avoid}
  .village{margin-top:7mm}
  .place{display:flex;align-items:center;gap:6mm;border:1px solid #333;border-bottom:none;background:#e8eefc;padding:1.5mm 3mm;margin-right:1px;page-break-inside:avoid;page-break-after:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .place h2{font-size:14pt;margin:0;flex:1}.place small{font-size:9.5pt;font-weight:400}.place .cnt{font-size:12pt;font-weight:700}.place .qr div{display:none}.qr svg{width:22mm;height:22mm;display:block}
  thead{display:table-header-group}
  .pic{width:25mm;height:31mm;object-fit:cover;display:block}.nopic{color:#888;font-size:7.5pt}
  ${VILLAGE_INDEX_CSS}
  .toolbar{margin-bottom:10px}@media print{.toolbar{display:none}}</style></head><body>
  <div class="toolbar"><button onclick="window.print()">🖨 Print / Save as PDF</button> <button onclick="window.close()">Close</button></div>
  <h1>${biz ? esc(biz) + ' — ' : ''}${esc(rtTitle())}</h1>
  <div class="meta">${all.length} borrower${all.length !== 1 ? 's' : ''} in ${groups.length} village${groups.length !== 1 ? 's' : ''} · Overdue <b>${money(rtSum(all, rtOwed))}</b> · Balance <b>${money(rtSum(all, s => s.remaining))}</b> · Printed ${fmtDate(todayISO())} · Scan a village's QR code to start directions in Google Maps</div>
  ${villageIndexHtml(groups)}
  ${groups.map(g => `<section class="village"><div class="place"><h2>📍 ${esc(g.name)}${g.away ? ` <small>${g.away}</small>` : ''}</h2><span class="cnt">${peopleText(g.items.length)}</span><span>Overdue <b>${money(rtSum(g.items, rtOwed))}</b></span><span>Balance <b>${money(rtSum(g.items, s => s.remaining))}</b></span>${villageQrHtml(g.key)}</div>
  <table><thead><tr><th>#</th><th>Photo</th><th>Borrower</th><th>Address</th><th>Phone</th><th>Guarantor</th><th>Vehicle</th><th class="n">EMI</th><th>Last paid</th><th class="n">Overdue</th><th class="n">Days</th><th class="n">Balance</th><th class="w">Collected / notes</th></tr></thead><tbody>
  ${g.items.map((s, i) => `<tr><td>${i + 1}</td><td>${photos[s.borrower_id] ? `<img class="pic" src="${photos[s.borrower_id]}" alt="">` : '<div class="nopic">No photo</div>'}</td><td><b>${esc(s.name)}</b>${s.father_name ? `<br>S/o ${esc(s.father_name)}` : ''}${s.book_ref ? `<br>Book ${esc(s.book_ref)}` : ''}</td>
    <td>${esc(s.address)}</td><td>${two(s.phone, s.phone2)}</td><td>${two(s.guarantor_name, s.guarantor_phone)}</td><td>${two(s.vehicle_no, s.vehicle_type)}</td>
    <td class="n">${money(s.installment_amount)}</td><td class="n">${fmtDate(s.last_payment_date) || 'Never'}</td><td class="n">${s.is_overdue ? money(s.overdue_amount) : '—'}</td><td class="n">${s.is_overdue ? s.days_overdue : '—'}</td><td class="n">${money(s.remaining)}</td><td></td></tr>`).join('')}
  </tbody></table></section>`).join('')}
  <script>window.addEventListener('load',()=>setTimeout(()=>window.print(),300));<\/script></body></html>`;
}

const peopleText = n => `${n} ${n === 1 ? 'person' : 'people'}`;

// The list of villages with their counts, at the top of every PDF.
const VILLAGE_INDEX_CSS = `.vindex{columns:4;column-gap:6mm;border:1px solid #999;padding:2mm 3mm;font-size:9pt}
  .vindex div{display:flex;justify-content:space-between;gap:3mm;border-bottom:1px dotted #bbb;padding:.6mm 0;break-inside:avoid}`;
function villageIndexHtml(groups) {
  return `<div class="vindex">${groups.map(g => `<div><span>${esc(g.name)}</span><b>${peopleText(g.items.length)}</b></div>`).join('')}</div>`;
}

async function printRouteList() {
  const groups = rtPrintable();
  if (!groups) return;
  const ids = groups.flatMap(g => g.items).map(s => s.borrower_id).filter(id => _thumbs[id]);
  const photos = {};
  if (ids.length) {
    loading(true);
    let r;
    try { r = await api('get_borrowers_full', ids); }
    catch (_) { return; }
    finally { loading(false); }
    if (!r.success) { showApiError(r); return; }
    r.data.forEach(x => { photos[x.borrower.id] = x.photo; });
  }
  rtOpenPrint(rtPrintHtml(groups, photos));
}

async function printRouteFull() {
  const groups = rtPrintable();
  if (!groups) return;
  const ids = groups.flatMap(g => g.items).map(s => s.borrower_id);
  const title = rtTitle();
  loading(true);
  let r;
  try { r = await api('get_borrowers_full', ids); }
  catch (_) { return; }
  finally { loading(false); }
  if (!r.success) { showApiError(r); return; }
  rtOpenPrint(buildBorrowersPdfHtml(r.data, title, r.data.length, 'route'));
}
