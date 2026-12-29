'use strict';

// ── Village list (v1.41) ─────────────────────────────────────────
// villages-list.json holds every village of Karnataka and the Andhra Pradesh
// mandals next to Pavagada, with taluk and location. It ships with the app, so
// typing an address needs no internet.
// Data © OpenStreetMap contributors and DataMeet Community, ODbL 1.0.
let _vil = null;           // [{ name, taluk, pin, also: [spellings], town, key, full, sound }]
let _vilNames = null;      // rtKey(name or other spelling) → [village]
let _vilSounds = null;     // vilSound(name or other spelling) → [village]
let _vilGuess = new Set(); // address keys the app had to guess: shown for checking, never saved

async function loadVillageList() {
  if (_vil) return;
  let d;
  try { d = await (await fetch('villages-list.json')).json(); }
  catch (_) { toast('The village list could not be loaded. You can still type the address.', 'error'); return; }
  const names = new Map(), sounds = new Map();
  const put = (m, k, v) => { if (!m.has(k)) m.set(k, [v]); else if (!m.get(k).includes(v)) m.get(k).push(v); };
  const list = d.villages.map(r => {
    const also = typeof r[4] === 'string' && r[4] ? r[4].split('|') : [];
    const v = { name: r[0], taluk: d.taluks[r[1]], pin: [r[2], r[3]], also, town: r[r.length - 1] === 1 };
    v.key = rtKey(v.name); v.full = rtKey(v.name + ' ' + v.taluk); v.sound = vilSound(v.name);
    [v.name, ...also].forEach(n => { put(names, rtKey(n), v); put(sounds, vilSound(n), v); });
    return v;
  });
  vilNameTwins(list).forEach(v => put(names, rtKey(`${v.name} near ${v.near}`), v));
  _vil = list; _vilNames = names; _vilSounds = sounds;
}

// Villages with the same name in the same taluk are told apart by the closest
// other village: "Hosahalli (near Kotagudda), Pavagada". Returns those villages.
function vilNameTwins(list) {
  const same = new Map(), taluks = new Map(), out = [];
  list.forEach(v => {
    v.plain = v.full;
    if (same.has(v.full)) same.get(v.full).push(v); else same.set(v.full, [v]);
    if (taluks.has(v.taluk)) taluks.get(v.taluk).push(v); else taluks.set(v.taluk, [v]);
  });
  for (const twins of same.values()) {
    if (twins.length < 2) continue;
    const used = new Set();
    twins.forEach(v => {
      let best = null, km = Infinity;
      for (const o of taluks.get(v.taluk)) {
        if (same.get(o.plain).length > 1 || used.has(o.key)) continue;
        const d = vilKm(v.pin, o.pin);
        if (d < km) { km = d; best = o; }
      }
      if (!best) return;
      used.add(best.key);
      v.near = best.name;
      v.full = rtKey(vilText(v));
      out.push(v);
    });
  }
  return out;
}

// One form for spellings that sound alike: Doddachalluru = Dodda Chelluru.
function vilSound(s) {
  s = rtKey(s).replace(/ /g, '');
  for (const [a, b] of [['th', 't'], ['dh', 'd'], ['bh', 'b'], ['kh', 'k'], ['gh', 'g'], ['ph', 'p'], ['sh', 's'], ['ch', 'c'], ['ck', 'k'],
    ['ee', 'i'], ['oo', 'u'], ['ou', 'u'], ['ow', 'u'], ['w', 'v'], ['y', 'i'], ['z', 'j']]) s = s.replaceAll(a, b);
  // Sogenaalli = Sogenahalli: an h between two vowels is often left out.
  s = s.replace(/([aeiou])h(?=[aeiou])/g, '$1').replace(/(.)\1+/g, '$1').replace(/puram$/, 'pura');
  return s.replace(/[aeiou]+$/, '') || s;
}

function vilKm(a, b) {
  return Math.hypot((a[0] - b[0]) * 110.57, (a[1] - b[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180));
}

// The middle of the user's own places: nearer villages are listed first.
function vilHome() {
  const p = Object.values(_rtData.pins);
  if (!p.length) return null;
  const mid = i => p.map(x => x[i]).sort((a, b) => a - b)[p.length >> 1];
  return [mid(0), mid(1)];
}

const vilText = v => (v.near ? `${v.name} (near ${v.near})` : v.name) + (v.taluk && v.taluk !== v.name ? `, ${v.taluk}` : '');

// Letters that differ between two short words, giving up past max.
function vilDiff(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length];
}

// Villages for the typed text, best match first, then nearest first.
// score: below 0 is the exact name, 0 starts with it, 1 a later word does, 2-3 sounds like it, 4 close spelling.
const VIL_MAX = 100;
function vilSearch(text, loose = true) {
  if (!_vil) return [];
  const q = rtKey(text), home = vilHome();
  const near = v => home ? vilKm(home, v.pin) : 0;
  const rank = rows => rows.sort((a, b) => a.score - b.score || a.km - b.km || a.v.name.localeCompare(b.v.name)).slice(0, VIL_MAX);
  if (!q) return rank(_vil.map(v => ({ v, score: 0, km: near(v) })));
  const sq = vilSound(q), rows = [];
  for (const v of _vil) {
    const also = v.also.find(n => rtKey(n).startsWith(q));
    const score = v.key === q ? (v.town ? -2 : -1) : v.key.startsWith(q) || v.full.startsWith(q) || v.plain.startsWith(q) || also ? 0
      : v.plain.includes(' ' + q) ? 1
      : loose && sq.length > 2 && v.sound.startsWith(sq) ? 2
      : loose && sq.length > 3 && v.sound.includes(sq) ? 3 : -9;
    // A later word counts like the first when the village is near.
    if (score > -3) rows.push({ v, score: score === 1 ? 0 : score, km: near(v) + (score === 1 ? 30 : 0), also });
  }
  if (loose && rows.length < 8 && sq.length > 4) {
    const have = new Set(rows.map(r => r.v)), max = sq.length > 8 ? 2 : 1;
    for (const v of _vil) if (!have.has(v) && vilDiff(sq, v.sound, max) <= max) rows.push({ v, score: 4, km: near(v) });
  }
  return rank(rows);
}

// The village an address surely means, or null. Handles "Village, Taluk" as
// picked from the list, "Street Village, Taluk", "Village NearbyTown", and a
// village name on its own when only one is near. note.guess is set when other
// villages fit just as well and the nearest was taken.
function vilOfAddress(address, places, note = {}) {
  if (!_vil) return null;
  const w = rtKey(address).split(' '), home = vilHome();
  const nearest = (list, from) => from ? list.slice().sort((a, b) => vilKm(from, a.pin) - vilKm(from, b.pin)) : list;
  for (let len = w.length; len > 1; len--) {
    for (let i = 0; i + len <= w.length; i++) {
      const part = w.slice(i, i + len);
      for (let cut = len - 1; cut > 0; cut--) {
        const taluk = part.slice(cut).join(' ');
        const hit = (_vilNames.get(part.slice(0, cut).join(' ')) || []).filter(v => rtKey(v.taluk) === taluk);
        if (hit.length) {
          const v = nearest(hit, home)[0];
          note.guess = hit.some(o => vilKm(o.pin, v.pin) >= 4);
          return v;
        }
      }
    }
  }
  // Sure only when every village found is the same one, give or take 4 km.
  const only = (list, from, km) => {
    const n = nearest((list || []).filter(v => vilKm(from, v.pin) <= km), from);
    return n.length && n.every(v => vilKm(v.pin, n[0].pin) < 4) ? n[0] : null;
  };
  const hatti = s => /a+t$/.test(s);      // Devarahatti and Devarahalli are two villages
  const find = (name, from, km) => {
    const s = vilSound(name);
    return only(_vilNames.get(name), from, km) || (s.length > 4 ? only(_vilSounds.get(s), from, km) : null)
      || (s.length > 7 ? only(_vil.filter(v => vilKm(from, v.pin) <= km && vilDiff(s, v.sound, 1) < 2 && hatti(s) === hatti(v.sound)), from, km) : null);
  };
  // Another village of exactly this name not much further away.
  const twin = (v, name, from, km) => (_vilNames.get(name) || []).some(o => vilKm(from, o.pin) <= km && vilKm(o.pin, v.pin) >= 4);
  for (let cut = w.length - 1; cut > 0; cut--) {
    const pin = _rtData.pins[w.slice(cut).join(' ')];
    const v = pin && places.has(w.slice(cut).join(' ')) && find(w.slice(0, cut).join(' '), pin, 25);
    if (v) { note.guess = twin(v, w.slice(0, cut).join(' '), pin, 40); return v; }
  }
  const v = home && w[0] && !places.has(w.join(' ')) ? find(w.join(' '), home, 60) : null;
  if (v) note.guess = twin(v, w.join(' '), home, 100);
  return v;
}

// The saved place for a village, added to _rtData when it is not there yet.
function vilPlace(v) {
  const places = rtPlaces();
  const spelled = new Set([v.name, ...v.also, `${v.name} ${v.taluk}`, `${v.name} near ${v.near}`].map(vilSound));
  for (const k of places.keys()) {
    const pin = _rtData.pins[k];
    if (pin && spelled.has(vilSound(k)) && vilKm(pin, v.pin) < 4) return k;
  }
  const first = v.near ? `${v.name} (near ${v.near})` : v.name;
  let name = first;
  for (let n = 1; places.has(rtKey(name)); n++) {
    if (!_rtData.pins[rtKey(name)]) { _rtData.pins[rtKey(name)] = v.pin; return rtKey(name); }
    name = `${first} (${v.taluk || 'other'}${n > 1 ? ' ' + n : ''})`;
  }
  _rtData.places.push(name);
  _rtData.pins[rtKey(name)] = v.pin;
  return rtKey(name);
}

// Give every address its village without the user doing anything. Only in
// memory: the same answer comes out each time, and a choice the user makes wins.
function vilMatch(addresses) {
  new Set(addresses.map(rtKey)).forEach(a => {
    const places = rtPlaces(), link = _rtData.links[a];
    if (!a || (link && link !== '-' && places.has(link))) return;
    const note = {}, v = vilOfAddress(a, places, note);
    if (!v) return;
    _rtData.links[a] = vilPlace(v);
    if (note.guess) _vilGuess.add(a);
  });
}

// Words that are part of an address but never the name of a village.
const VIL_FILLER = new Set(('sc st s c t colony street st road rd main cross near opp opposite behind beside at post po p o tq taluk tal dist district '
  + 'ward no door house h d nagar layout extension extn temple school bus stand stop circle old new town village vill gate mandal').split(' '));

// The words before the place found in an address that no village explains, as
// in "Xyzhalli Pavagada" with no Xyzhalli known. '' when there are none.
function vilUnknown(address, places) {
  const a = rtKey(address), link = _rtData.links[a];
  if (!a || places.has(a) || (link && places.has(link))) return '';
  const k = rtPlaceOf(a, places), i = k ? (' ' + a + ' ').indexOf(' ' + k + ' ') : 0;
  return a.slice(0, i).split(' ').filter(w => w && !/^\d+$/.test(w) && !VIL_FILLER.has(w)).join(' ');
}

// Saved places plus the village list; call before building a PDF.
async function loadVillages(addresses) {
  [_rtData] = await Promise.all([api('get_routes'), loadVillageList()]);
  if (addresses) vilMatch(addresses);
}

// ── Type-or-select box ───────────────────────────────────────────
// One floating list shared by every box. opts: [{ html, k, pick() }]
let _cb = null;            // { input, opts, at }

function cbShow(input, opts, note, at) {
  let box = document.getElementById('cb-list');
  if (!box) {
    box = document.createElement('div');
    box.id = 'cb-list'; box.className = 'rt-opts';
    // Keep the focus in the box while the list is clicked or scrolled.
    box.addEventListener('mousedown', e => {
      e.preventDefault();
      const el = e.target.closest('.rt-opt');
      if (el && _cb) cbPick(+el.dataset.i);
    });
    document.body.appendChild(box);
    window.addEventListener('scroll', e => { if (_cb && e.target !== box) cbPlace(); }, true);
    window.addEventListener('resize', () => { if (_cb) cbPlace(); });
  }
  _cb = { input, opts, at };
  box.innerHTML = opts.map((o, i) => `<div class="rt-opt ${i === at ? 'on' : ''}" data-i="${i}" data-k="${esc(o.k)}">${o.html}</div>`).join('')
    + (note ? `<div class="rt-note">${note}</div>` : '');
  box.scrollTop = 0;
  cbPlace();
}

function cbPlace() {
  const box = document.getElementById('cb-list'), r = _cb.input.getBoundingClientRect();
  if (!_cb.input.isConnected || r.bottom < 0 || r.top > innerHeight) { cbHide(); return; }
  const below = innerHeight - r.bottom - 12, up = below < 200 && r.top > below;
  box.style.cssText = `display:block;left:${r.left}px;min-width:${r.width}px;max-height:${Math.min(320, up ? r.top - 12 : below)}px;`
    + (up ? `bottom:${innerHeight - r.top + 4}px` : `top:${r.bottom + 4}px`);
}

function cbHide() {
  _cb = null;
  const box = document.getElementById('cb-list');
  if (box) box.style.display = 'none';
}

function cbPick(i) {
  const o = _cb.opts[i];
  cbHide();
  o.pick();
}

function cbKey(e) {
  if (!_cb) return;
  if (e.key === 'Escape') { e.stopPropagation(); cbHide(); return; }
  if (e.key === 'Enter') { if (_cb.opts[_cb.at]) { e.preventDefault(); cbPick(_cb.at); } return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  if (!_cb.opts.length) return;
  _cb.at = Math.max(0, Math.min(_cb.opts.length - 1, _cb.at + (e.key === 'ArrowDown' ? 1 : -1)));
  document.querySelectorAll('#cb-list .rt-opt').forEach((el, i) => {
    el.classList.toggle('on', i === _cb.at);
    if (i === _cb.at) el.scrollIntoView({ block: 'nearest' });
  });
}

const vilRowHtml = r => `${esc(r.v.name)}<span class="cell-sub">${[r.also && r.also !== r.v.name ? r.also : '', r.v.near ? 'near ' + r.v.near : '', r.v.taluk].filter(Boolean).map(esc).join(' · ')}</span>`;
const vilNote = rows => rows.length >= VIL_MAX ? `Type more letters to see the rest of the ${_vil.length.toLocaleString('en-IN')} villages` : '';

// ── Address boxes on the New Loan / Edit form ────────────────────
// Enter never picks here unless the arrow keys were used: any address may be typed.
let _adrUsed = [];         // addresses typed before

function openAddress(input) {
  const text = input.value.trim();
  const put = v => { input.value = v; _formDirty = true; };
  const used = text ? _adrUsed.filter(a => rtKey(a).startsWith(rtKey(text)) && a !== text).slice(0, 4) : [];
  // "SC Colony Konana…": when the whole text is no village, try its last words
  // and keep what was typed before them.
  const words = text.split(/\s+/);
  let rows = vilSearch(text, false), kept = '';
  for (let i = 1; !rows.length && i < words.length; i++) {
    const rest = words.slice(i).join(' ');
    if (rtKey(rest).length < 3) break;
    rows = vilSearch(rest, false);
    kept = words.slice(0, i).join(' ') + ' ';
  }
  if (!rows.length) { kept = ''; rows = vilSearch(text); }
  // Already filled in from the list: nothing more to offer.
  if (rows.some(r => kept + vilText(r.v) === text)) { cbHide(); return; }
  const opts = [...used.map(a => ({ k: '', html: `${esc(a)}<span class="cell-sub">typed before</span>`, pick: () => put(a) })),
    ...rows.map(r => ({ k: r.v.full, html: vilRowHtml(r), pick: () => put(kept + vilText(r.v)) }))];
  if (opts.length) cbShow(input, opts, vilNote(rows), -1); else cbHide();
}

async function loadAddressBoxes(used) {
  _adrUsed = used;
  await loadVillages();
  const el = document.activeElement;
  if (el && ['address', 'guarantor_address'].includes(el.name) && !_cb) openAddress(el);
}
