'use strict';

// ── Route List: Map view (v1.41) ─────────────────────────────────
// Pins for the places on saved routes, over a free OpenStreetMap-based map
// (tiles: openfreemap.org, no key). Needs internet; the List view does not.
// Only place names are ever sent out (find_place) — never borrower details.
const RM_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
let _rmLib = null;         // MapLibre module, loaded the first time it is needed
let _rmMap = null;         // the one map; its element is re-used between redraws
let _rmBox = null;
let _rmMarkers = [];
let _rmPopup = null;
let _rmFitFor = null;      // From|To the camera was last fitted to
let _rmSet = null;         // { key, results, draft: marker|null } while placing a pin

const rmPin = k => _rtData.pins[k];                       // [lat, lng] or undefined
const rmLngLat = k => [rmPin(k)[1], rmPin(k)[0]];

// The places shown: the chosen ones, or every saved place. Key '' = borrowers
// whose village is not known: in the side list only, and only if there are any.
// "All villages" leaves out the ones with nobody, as its list does.
function rmStops() {
  return rtStops(rtChosen() || [...rtPlaces().keys()]).filter(s => s.items.length || (s.key && _rt.mode !== 'all'));
}

function rtMapHtml() {
  return `<div class="card rt-gap rm-wrap"><div class="rm-side" id="rm-side">${rmSideHtml()}</div>
    <div class="rm-map" id="rm-map"></div></div>
    <div class="form-hint rt-gap" id="rm-hint">${rmHintHtml()}</div>`;
}

function rmHintHtml() {
  if (_rt.mode === 'all') return 'Every village with its number of people. Click a pin to see who they are.';
  if (_rt.mode === 'around' && _rt.hub) return `The blue circle is ${_rt.radius} km from ${esc(rtPlaces().get(_rt.hub))} in every direction.`;
  const saved = !(_rt.from && _rt.to) || rtParts(_rt.from, _rt.to).length;
  return (saved ? 'The blue line joins the places of a saved route in order.' : 'The blue line is straight from place to place.') + ' It is not the exact road.';
}

function rmSideHtml() {
  if (_rmSet) {
    const name = rtPlaces().get(_rmSet.key);
    return `<div class="rm-head"><b>Where is ${esc(name)}?</b>
        <div class="form-hint">Search, or click the spot on the map. You can drag the pin.</div>
        <div class="rm-search"><input class="form-control" id="rm-q" value="${esc(_rmSet.q)}" aria-label="Place to search"
          oninput="_rmSet.q=this.value" onkeydown="if(event.key==='Enter')searchRoutePlace()" />
          <button class="btn btn-primary btn-sm" onclick="searchRoutePlace()">Search</button></div>
        <div class="rt-btns"><button class="btn btn-success btn-sm" onclick="saveRoutePin()" ${_rmSet.draft ? '' : 'disabled'}>Save location</button>
          <button class="btn btn-ghost btn-sm" onclick="endRoutePin(); drawRoute()">Cancel</button>
          ${_rtData.places.some(p => rtKey(p) === _rmSet.key) ? '<button class="btn btn-ghost btn-sm" onclick="removeRoutePlace()">Remove place</button>' : ''}</div></div>
      ${_rmSet.results ? (_rmSet.results.map((r, i) => `<button class="rm-stop" onclick="pickRouteResult(${i})">
          <span><b>${esc(r.name)}</b><span class="cell-sub">${esc(r.full)}</span></span></button>`).join('')
          || '<div class="rm-head form-hint">Not found. Try another spelling or add the taluk, or click the map.</div>') : ''}
      <div class="rm-head form-hint">Search data © OpenStreetMap contributors</div>`;
  }
  const stops = rmStops();
  const unset = stops.filter(s => s.key && !rmPin(s.key)).length;
  return `<div class="rm-head"><b>${stops.reduce((t, s) => t + s.items.length, 0)} borrowers · ${esc(rtShowLabel())}</b>
      ${unset ? `<div class="form-hint">${unset} place${unset !== 1 ? 's are' : ' is'} not on the map yet. Click “Set location”.</div>` : ''}</div>
    ${stops.map(s => `<div class="rm-row"><button class="rm-stop" onclick="${!s.key ? `document.querySelector('.rt-part-need').scrollIntoView()` : rmPin(s.key) ? `openRouteStop('${s.key}')` : `startRoutePin('${s.key}')`}">
        <span class="rm-dot ${rmColour(s)}">${s.items.length}</span>
        <span><b>${esc(s.name)}</b><span class="cell-sub">${rtSum(s.items, rtOwed) ? money(rtSum(s.items, rtOwed)) + ' overdue' : 'nothing overdue'}</span></span></button>
        ${!s.key || rmPin(s.key) ? '' : `<button class="btn btn-outline btn-sm" onclick="startRoutePin('${s.key}')">Set location</button>`}</div>`).join('')}`;
}

function rmColour(s) {
  if (!s.items.length) return 'rm-none';
  return rtSum(s.items, rtOwed) > 0 ? 'rm-due' : 'rm-ok';
}

// Put the map into the freshly drawn page and refresh its pins.
async function mountRouteMap() {
  try {
    if (!_rmLib) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="vendor/maplibre-gl.css">');
      _rmLib = await import('./vendor/maplibre-gl.mjs');
    }
    const slot = document.getElementById('rm-map');
    if (!slot) return;                       // user moved on while it loaded
    if (!_rmMap) {
      _rmBox = document.createElement('div');
      _rmBox.className = 'rm-box';
      slot.replaceChildren(_rmBox);
      const map = _rmMap = new _rmLib.Map({ container: _rmBox, style: RM_STYLE, center: [79, 21], zoom: 4 });
      map.addControl(new _rmLib.NavigationControl(), 'bottom-right');
      map.addControl(new _rmLib.ScaleControl(), 'bottom-left');
      // Zoomed out, village names only pile up on each other.
      const names = () => _rmBox.classList.toggle('rm-far', map.getZoom() < 10.5);
      map.on('zoom', names); names();
      map.on('click', e => { if (_rmSet) setRouteDraft(e.lngLat); });
      // 'style.load', not 'load': the latter waits for every tile, so one slow
      // tile would hold up the route line.
      map.on('style.load', () => { map._rmReady = true; drawRouteMap(); });
      map.on('error', () => { if (!map._rmReady && _rmMap === map) rmFail(); });
    } else {
      slot.replaceChildren(_rmBox);
      _rmMap.resize();
    }
    drawRouteMap();
  } catch (_) { rmFail(); }
}

function rmFail() {
  if (_rmMap) { try { _rmMap.remove(); } catch (_) {} }
  _rmMap = null; _rmMarkers = []; _rmPopup = null; _rmFitFor = null;
  if (_rmSet) _rmSet.draft = null;
  const slot = document.getElementById('rm-map');
  if (slot) slot.innerHTML = `<div class="empty-state"><h3>The map could not load</h3>
    <p>The map needs internet. The List view works without it.</p>
    <button class="btn btn-primary" style="margin-top:14px" onclick="mountRouteMap()">⟳ Try again</button></div>`;
}

// The circle's edge as [lng, lat] points.
function rmCircle(key, km) {
  const [lat, lng] = rmPin(key);
  return Array.from({ length: 73 }, (_, i) => {
    const a = i * 5 * Math.PI / 180;
    return [lng + km * Math.sin(a) / (111.32 * Math.cos(lat * Math.PI / 180)), lat + km * Math.cos(a) / 110.57];
  });
}

function drawRouteMap() {
  const map = _rmMap;
  if (!map) return;
  _rmMarkers.forEach(m => m.remove());
  if (_rmPopup) { _rmPopup.remove(); _rmPopup = null; }
  const stops = rmStops().filter(s => rmPin(s.key));
  _rmMarkers = stops.map(s => {
    const el = document.createElement('button');
    el.className = 'rm-pin ' + rmColour(s);
    el.title = s.name;
    el.innerHTML = `<span class="rm-drop"><i>${s.items.length}</i></span><span class="rm-name">${esc(s.name)}</span>`;
    el.addEventListener('click', e => { if (!_rmSet) { e.stopPropagation(); openRouteStop(s.key); } });
    return new _rmLib.Marker({ element: el, anchor: 'top', offset: [0, -34] }).setLngLat(rmLngLat(s.key)).addTo(map);
  });
  map.getCanvas().style.cursor = _rmSet ? 'crosshair' : '';

  if (map._rmReady) {
    let parts = rtParts(_rt.from, _rt.to);
    if (!parts.length) parts = _rt.from && _rt.to ? [[_rt.from, _rt.to]] : _rtData.routes.map(r => r.map(rtKey));
    const lines = _rt.mode === 'all' ? [] : _rt.mode === 'around' ? (_rt.hub ? [rmCircle(_rt.hub, _rt.radius)] : [])
      : parts.map(p => p.filter(rmPin)).filter(p => p.length > 1).map(p => p.map(rmLngLat));
    const data = { type: 'FeatureCollection', features: lines
      .map(coordinates => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })) };
    if (map.getSource('rm-line')) map.getSource('rm-line').setData(data);
    else {
      const layout = { 'line-join': 'round', 'line-cap': 'round' };
      map.addSource('rm-line', { type: 'geojson', data });
      map.addLayer({ id: 'rm-line-edge', type: 'line', source: 'rm-line', layout, paint: { 'line-color': '#1557b0', 'line-width': 8 } });
      map.addLayer({ id: 'rm-line', type: 'line', source: 'rm-line', layout, paint: { 'line-color': '#4285f4', 'line-width': 5 } });
    }
  }

  // Move the camera only when the chosen stretch changes, not on every redraw.
  const circle = _rt.mode === 'around' && _rt.hub;
  const fit = _rt.mode === 'all' ? 'all' : circle ? _rt.hub + '|' + _rt.radius : _rt.from + '|' + _rt.to;
  if (stops.length && _rmFitFor !== fit && !_rmSet) {
    _rmFitFor = fit;
    const b = new _rmLib.LngLatBounds();
    if (circle) rmCircle(_rt.hub, _rt.radius).forEach(x => b.extend(x));
    else stops.forEach(s => b.extend(rmLngLat(s.key)));
    map.fitBounds(b, { padding: circle ? 20 : 70, maxZoom: 13, duration: 0 });
  }
}

function openRouteStop(key) {
  const s = rmStops().find(x => x.key === key);
  if (!_rmMap || !s) return;
  if (_rmPopup) _rmPopup.remove();
  _rmMap.easeTo({ center: rmLngLat(key), zoom: Math.max(_rmMap.getZoom(), 10) });
  _rmPopup = new _rmLib.Popup({ offset: 34, maxWidth: '300px' }).setLngLat(rmLngLat(key)).setHTML(`
    <div class="rm-pop"><b class="rm-pop-title">${esc(s.name)}</b>
      <div class="cell-sub">${s.items.length} borrower${s.items.length !== 1 ? 's' : ''} · ${money(rtSum(s.items, rtOwed))} overdue</div>
      <div class="rm-pop-list">${s.items.map(x => `<button class="rm-stop" onclick="showDetail(${x.borrower_id})">
        <span><b>${esc(x.name)}</b><span class="cell-sub">${esc(x.phone) || 'No phone'}</span></span>
        <span class="rm-amt">${x.is_overdue ? `<b class="t-danger">${money(x.overdue_amount)}</b><span class="cell-sub">${x.days_overdue} days</span>` : ''}</span></button>`).join('')}</div>
      <button class="btn btn-ghost btn-sm" onclick="startRoutePin('${key}')">Move this pin</button></div>`).addTo(_rmMap);
}

// ── Setting where a place is ─────────────────────────────────────
function startRoutePin(key, useAs) {
  endRoutePin();
  _rmSet = { key, useAs, q: rtPlaces().get(key), results: null, draft: null };
  drawRoute();
}

function endRoutePin() {
  if (_rmSet && _rmSet.draft) _rmSet.draft.remove();
  _rmSet = null;
}

function rmRedrawSide() {
  const el = document.getElementById('rm-side');
  if (el) el.innerHTML = rmSideHtml();
  const hint = document.getElementById('rm-hint');
  if (hint) hint.innerHTML = rmHintHtml();
}

function setRouteDraft(lngLat) {
  if (!_rmMap) return;
  if (_rmSet.draft) _rmSet.draft.setLngLat(lngLat);
  else _rmSet.draft = new _rmLib.Marker({ color: '#7c3aed', draggable: true }).setLngLat(lngLat).addTo(_rmMap);
  rmRedrawSide();
}

async function searchRoutePlace() {
  const set = _rmSet;
  if (!set.q.trim()) return;
  const near = Object.values(_rtData.pins)[0] || null;    // prefer matches in the user's own area
  loading(true);
  let r;
  try { r = await api('find_place', set.q, near); }
  catch (_) { return; }
  finally { loading(false); }
  if (_rmSet !== set) return;
  if (!r.success) { toast(r.error, 'error'); return; }
  set.results = r.results;
  if (r.results.length) pickRouteResult(0); else rmRedrawSide();
}

function pickRouteResult(i) {
  const r = _rmSet.results[i];
  if (!_rmMap) return;
  setRouteDraft([r.lng, r.lat]);
  _rmMap.easeTo({ center: [r.lng, r.lat], zoom: 12 });
}

async function removeRoutePlace() {
  const key = _rmSet.key;
  if (!confirm(`Remove ${rtPlaces().get(key)}?\n\nBorrowers and payments are not affected.`)) return;
  const pins = { ..._rtData.pins };
  if (!_rtData.routes.some(r => r.map(rtKey).includes(key))) delete pins[key];
  await saveRoutes({ ..._rtData, pins, places: _rtData.places.filter(p => rtKey(p) !== key) }, endRoutePin);
}

async function saveRoutePin() {
  const p = _rmSet.draft.getLngLat().wrap();
  const pins = { ..._rtData.pins, [_rmSet.key]: [p.lat, p.lng] };
  const done = () => { if (_rmSet.useAs) _rt[_rmSet.useAs] = _rmSet.key; endRoutePin(); };
  if (await saveRoutes({ ..._rtData, pins }, done)) toast('Location saved.', 'success');
}
