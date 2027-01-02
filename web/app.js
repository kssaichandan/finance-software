'use strict';

// ── State ────────────────────────────────────────────────────────
let currentView = 'dashboard';
let searchQuery = '';      // each typed word must match name/father/guarantor/place/showroom/phone/vehicle/book ref
let receiptQuery = '';     // matches receipt numbers (separate input in toolbar)

// ── Search by field (separate boxes) ─────────────────────────────
// Each box looks ONLY in its own field(s). Filled boxes are ANDed with each
// other, with the all-in-one search box, the receipt box and the filters.
// Number-like boxes ignore spaces / dashes ("KA 16 EZ" finds "KA-16-EZ-4459").
const FIELD_SEARCH = [
  { key: 'name',      label: 'Name',         fields: ['name'],             ph: 'e.g. Ramesh' },
  { key: 'phone',     label: 'Phone',        fields: ['phone', 'phone2'],  ph: 'mobile / alternate no', num: true },
  { key: 'vehicle',   label: 'Vehicle No',   fields: ['vehicle_no'],       ph: 'e.g. KA 16 EZ 4459', num: true },
  { key: 'book',      label: 'Book No',      fields: ['book_ref'],         ph: 'e.g. B12', num: true },
  { key: 'key',       label: 'Key No',       fields: ['key_no'],           ph: 'key number', num: true },
  { key: 'engine',    label: 'Engine No',    fields: ['engine_no'],        ph: 'engine number', num: true },
  { key: 'chassis',   label: 'Chassis No',   fields: ['chassis_no'],       ph: 'chassis number', num: true },
  { key: 'serial',    label: 'Serial No',    fields: ['serial_no'],        ph: 'S.No', num: true },
  { key: 'father',    label: 'Father (S/o)', fields: ['father_name'],      ph: "father's name" },
  { key: 'guarantor', label: 'Guarantor',    fields: ['guarantor_name', 'guarantor_phone', 'guarantor_phone2'], ph: 'name or phone' },
  { key: 'place',     label: 'Place',        fields: ['address'],          ph: 'village / town' },
];
function emptyFieldSearch() {
  const o = {};
  FIELD_SEARCH.forEach(f => { o[f.key] = ''; });
  return o;
}
let fieldSearch = emptyFieldSearch();   // Borrowers page boxes
let _fsOpen = false;                    // Borrowers "Search by field" panel open?
// Does a field contain a typed word? A word with digits also matches ignoring
// dashes and spaces: KA06AB1234 finds KA-06-AB-1234.
function hasWord(field, word) {
  if (field.includes(word)) return true;
  const w = /\d/.test(word) && _fsNorm(word);
  return !!w && _fsNorm(field).includes(w);
}
const _fsNorm = v => (v || '').toString().toLowerCase().replace(/[\s\-\/.]/g, '');

// True when borrower `s` matches every filled box in `fs`.
function matchesFieldSearch(s, fs) {
  for (const f of FIELD_SEARCH) {
    const raw = ((fs && fs[f.key]) || '').trim();
    if (!raw) continue;
    const vals = f.fields.map(k => (s[k] || '').toString());
    if (f.num) {
      const q = _fsNorm(raw);
      if (q && !vals.some(v => _fsNorm(v).includes(q))) return false;
    } else {
      // Text box: every typed word must appear in the field (a word with
      // digits — e.g. a guarantor phone — also matches ignoring dashes).
      const lv = vals.map(v => v.toLowerCase());
      const words = raw.toLowerCase().split(/\s+/).filter(Boolean);
      const ok = words.every(w => lv.some(v => v.includes(w) || (/\d/.test(w) && _fsNorm(v).includes(_fsNorm(w)))));
      if (!ok) return false;
    }
  }
  return true;
}
function fieldSearchCount(fs) {
  return FIELD_SEARCH.filter(f => ((fs && fs[f.key]) || '').trim()).length;
}
// "Key No: K50 · Place: Sira" — for the PDF heading and the panel badge.
function fieldSearchParts(fs) {
  return FIELD_SEARCH.filter(f => ((fs && fs[f.key]) || '').trim())
    .map(f => `${f.label}: ${fs[f.key].trim()}`);
}
// The grid of labelled boxes (shared by the Borrowers page and Record Payment).
function fieldSearchGrid(fs, idPrefix, onInput, onKey) {
  return `<div class="filter-grid fs-grid">${FIELD_SEARCH.map(f => `
    <div class="filter-field">
      <label for="${idPrefix}${f.key}">${esc(f.label)}</label>
      <input class="form-control fs-input" id="${idPrefix}${f.key}" type="text" autocomplete="off"
        placeholder="${esc(f.ph)}" value="${esc(fs[f.key])}"
        oninput="${onInput}('${f.key}', this.value)"${onKey ? ` onkeydown="${onKey}(event)"` : ''} />
    </div>`).join('')}</div>`;
}

// ── Borrowers-list filter panel ──────────────────────────────────
// Every section below is ANDed together (plus the search + receipt boxes).
// Empty / 'any' values mean "no constraint for this section".
function defaultFilters() {
  return {
    status: 'everything',   // everything | active | closed
    standing: 'any',        // any | overdue | ontime | advance
    overdue: 'any',         // any | d30 | d60 | d90 | a1k | a5k | custom
    overdueDaysMin: '',     // custom: min days overdue
    overdueAmtMin: '',      // custom: min overdue ₹
    due: 'any',             // any | today | tomorrow | d3 | d7 | within | pick
    pickDate: '',           // ISO yyyy-mm-dd, used when due === 'pick'
    dueWithin: '',          // custom: due within N days, used when due === 'within'
    hasPenalty: false,      // a penalty entry is recorded
    periodOver: false,      // still owing after the loan period, or cleared late
    hasSeizing: false,
    place: '',              // exact match on address
    showroom: '',
    vehicleType: '',
    amountMin: '', amountMax: '',
    dateFrom: '', dateTo: '',   // loan-date range (ISO)
    custom: [],             // [{field, op, value}] — build-your-own, all ANDed
  };
}
let filters = defaultFilters();     // of the screen being shown: Borrowers, or Route List
let _otherFilters = defaultFilters();   // the other one's, swapped in by navigate()

// Fields the build-your-own custom filter can target. type drives which
// operators + value input are shown. All keys must exist on a summary object.
const CUSTOM_FIELDS = [
  { key: 'name',              label: 'Name',                type: 'text' },
  { key: 'key_no',            label: 'Key no',              type: 'text' },
  { key: 'engine_no',         label: 'Engine no',           type: 'text' },
  { key: 'chassis_no',        label: 'Chassis no',          type: 'text' },
  { key: 'serial_no',         label: 'Serial no (S.No)',    type: 'text' },
  { key: 'father_name',       label: 'Father name',         type: 'text' },
  { key: 'guarantor_name',    label: 'Guarantor name',      type: 'text' },
  { key: 'address',           label: 'Place / address',     type: 'text' },
  { key: 'showroom',          label: 'Showroom',            type: 'text' },
  { key: 'vehicle_type',      label: 'Vehicle type',        type: 'text' },
  { key: 'vehicle_no',        label: 'Vehicle no',          type: 'text' },
  { key: 'phone',             label: 'Phone',               type: 'text' },
  { key: 'phone2',            label: 'Alternate phone',     type: 'text' },
  { key: 'guarantor_phone',   label: 'Guarantor phone',     type: 'text' },
  { key: 'book_ref',          label: 'Book / S.No',         type: 'text' },
  { key: 'loan_amount',       label: 'Loan amount (₹)',     type: 'number' },
  { key: 'total_payable',     label: 'Total payable (₹)',   type: 'number' },
  { key: 'total_paid',        label: 'Total paid (₹)',      type: 'number' },
  { key: 'remaining',         label: 'Remaining (₹)',       type: 'number' },
  { key: 'overdue_amount',    label: 'Overdue amount (₹)',  type: 'number' },
  { key: 'days_overdue',      label: 'Days overdue',        type: 'number' },
  { key: 'total_penalties',   label: 'Penalty total (₹)',   type: 'number' },
  { key: 'total_seizings',    label: 'Seizing total (₹)',   type: 'number' },
  { key: 'interest_rate',     label: 'Interest rate (%)',   type: 'number' },
  { key: 'period_months',     label: 'Period (months)',     type: 'number' },
  { key: 'months_elapsed',    label: 'Months elapsed',      type: 'number' },
  { key: 'loan_date',         label: 'Loan date',           type: 'date' },
  { key: 'last_payment_date', label: 'Last payment date',   type: 'date' },
  { key: 'status_label',      label: 'Status',              type: 'enum',
    options: ['Overdue', 'On time', 'Advance', 'Closed'] },
];
const CUSTOM_OPS = {
  text:   [['contains', 'contains'], ['not_contains', 'does not contain'], ['equals', 'is exactly']],
  number: [['gt', '>'], ['gte', '≥'], ['lt', '<'], ['lte', '≤'], ['eq', '='], ['neq', '≠']],
  date:   [['on', 'on'], ['before', 'before'], ['after', 'after']],
  enum:   [['equals', 'is'], ['neq', 'is not']],
};

let _viewDirty = false;   // set by mutating ops; closeModal refreshes only if true
let _formDirty = false;   // set by typing in a form; Cancel warns only if true
let _filtersOpen = false;          // Borrowers filter panel starts collapsed
let _sortKey = null, _sortDir = 1; // Borrowers table column sort (1=asc, -1=desc)
let _selectedIds = new Set();      // Borrowers ticked for a selective PDF export

// ── Utilities ────────────────────────────────────────────────────
function money(v) {
  v = Math.round(parseFloat(v) || 0);
  const neg = v < 0;
  v = Math.abs(v);
  const s = String(v);
  let result;
  if (s.length <= 3) {
    result = s;
  } else {
    const last3 = s.slice(-3);
    let rest = s.slice(0, -3);
    const chunks = [];
    while (rest.length > 2) { chunks.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
    if (rest) chunks.unshift(rest);
    result = chunks.join(',') + ',' + last3;
  }
  return (neg ? '-' : '') + '₹' + result;
}

// Format an installment count: whole numbers plain, otherwise 1 decimal.
function fmtInst(n) {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

// "5 paid · 7 left" — installments done vs remaining, based on money paid.
function installmentText(s) {
  const emi = s.installment_amount || 0;
  const period = s.period_months || 0;
  if (emi <= 0 || period <= 0) return '—';
  const doneRaw = (s.total_paid || 0) / emi;
  const done = Math.min(doneRaw, period);            // never more than the full period
  const left = Math.max(0, period - doneRaw);        // never below zero
  return `<span class="inst-done">${fmtInst(done)} paid</span>`
       + `<span class="inst-sep"> · </span>`
       + `<span class="inst-left">${fmtInst(left)} left</span>`;
}

function badge(status) {
  const map = {
    'Overdue': 'danger', 'On time': 'success', 'Advance': 'primary',
    'Closed': 'gray',
  };
  return `<span class="badge badge-${map[status] || 'gray'}">${status}</span>`;
}

function esc(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Convert "YYYY-MM-DD" → "DD-MM-YY" for display. Leaves anything else untouched.
function fmtDate(s) {
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  if (!m) return String(s);
  return `${m[3]}-${m[2]}-${m[1].slice(2)}`;
}

// Today as "dd-mm-yy" for prefilling date inputs.
function todayDDMMYY() {
  const t = new Date();
  const d = String(t.getDate()).padStart(2, '0');
  const m = String(t.getMonth() + 1).padStart(2, '0');
  const y = String(t.getFullYear()).slice(2);
  return `${d}-${m}-${y}`;
}

// Parse user-typed "dd-mm-yy" / "dd-mm-yyyy" / "dd/mm/yy" → "YYYY-MM-DD" or null.
function parseUserDate(s) {
  if (!s) return null;
  const m = /^\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\s*$/.exec(String(s));
  if (!m) return null;
  let d = parseInt(m[1], 10), mo = parseInt(m[2], 10), y = parseInt(m[3], 10);
  if (y < 100) y += 2000;
  if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 1900 || y > 2100) return null;
  // Reject impossible calendar dates like 31-02 — the Date must round-trip.
  // A bad date stored as a loan_date used to crash the entire borrowers list.
  const probe = new Date(y, mo - 1, d);
  if (probe.getFullYear() !== y || probe.getMonth() !== mo - 1 || probe.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}

// Live validation for date text inputs — red border the moment the value is invalid.
function validateDateInput(el) {
  const ok = !el.value.trim() || parseUserDate(el.value) !== null;
  el.classList.toggle('input-invalid', !ok);
}

// Open the OS calendar for the dd-mm-yy text input that sits beside the 📅
// button, and write the chosen date back in dd-mm-yy form.
function openDatePicker(btn) {
  const target = btn.parentElement && btn.parentElement.querySelector('input[type="text"]');
  if (!target) return;
  let dp = document.getElementById('_hidden-datepicker');
  if (!dp) {
    dp = document.createElement('input');
    dp.type = 'date';
    dp.id = '_hidden-datepicker';
    dp.style.position = 'fixed';
    dp.style.left = '-9999px';
    dp.style.top = '0';
    document.body.appendChild(dp);
  }
  dp.value = parseUserDate(target.value) || '';
  dp.onchange = () => {
    if (dp.value) {
      target.value = fmtDate(dp.value);
      target.dispatchEvent(new Event('input', { bubbles: true }));   // same as typing it
    }
  };
  try {
    if (typeof dp.showPicker === 'function') dp.showPicker();
    else { dp.focus(); dp.click(); }
  } catch (e) { dp.focus(); dp.click(); }
}

function loading(show) {
  document.getElementById('loader').classList.toggle('hidden', !show);
}

function toast(msg, type = 'info', action = null) {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  const icons = { success: '✓', error: '✕', info: 'ℹ' };
  let actionHTML = '';
  if (action && action.label && typeof action.onClick === 'function') {
    actionHTML = `<button class="toast-action">${esc(action.label)}</button>`;
  }
  el.innerHTML = `<span>${icons[type]}</span><span class="toast-msg">${esc(msg)}</span>${actionHTML}`;
  document.getElementById('toasts').appendChild(el);
  if (action && action.onClick) {
    const btn = el.querySelector('.toast-action');
    if (btn) btn.addEventListener('click', () => { action.onClick(); el.remove(); });
  }
  // Toasts with an action stay longer so the user has time to click.
  const ttl = action ? 8000 : 3200;
  setTimeout(() => {
    el.style.animation = 'slide-out 0.2s ease forwards';
    setTimeout(() => el.remove(), 200);
  }, ttl);
}

// Show an API error toast. If the result has conflict_borrower_id, the toast
// gets a "View →" button that closes any open modal and jumps to that borrower.
function showApiError(result, fallback = 'unknown error') {
  const msg = (result && result.error) || fallback;
  if (result && result.conflict_borrower_id) {
    toast(msg, 'error', {
      label: 'View →',
      onClick: () => {
        try { closeModal(); } catch (_) {}
        navigate('borrowers');
        setTimeout(() => showDetail(result.conflict_borrower_id), 60);
      },
    });
  } else {
    toast('Error: ' + msg, 'error');
  }
}

// One request. Reading is tried again when the connection fails; saving is not,
// because it may have gone through.
async function apiFetch(method, args) {
  for (let left = method.startsWith('get_') ? 3 : 0; ; left--) {
    try {
      return await fetch('/api/' + method, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Token': window.SESSION_TOKEN || '',
        },
        body: JSON.stringify(args),
      });
    } catch (e) {
      if (left <= 0) throw e;
      await new Promise(r => setTimeout(r, 400));
    }
  }
}

async function api(method, ...args) {
  try {
    const res = await apiFetch(method, args);
    if (!res.ok) {
      const err = await res.text();
      throw new Error(err);
    }
    const out = await res.json();
    // Any successful change makes the cached borrower list stale.
    if (MUTATING_API.has(method) && out && out.success) _bCache = null;
    return out;
  } catch (e) {
    // fetch() itself failed: the program behind this window is not answering.
    if (e instanceof TypeError) showAppStopped();
    else toast(`API error: ${e.message || e}`, 'error');
    throw e;
  }
}

// Full-window message when the program is gone. What is typed stays on screen
// behind it, and it goes away by itself if the program answers again.
async function showAppStopped() {
  if (document.getElementById('app-stopped')) return;
  if (await _heartbeat() || document.getElementById('app-stopped')) {
    toast('That may not have gone through. Please check, then try again.', 'error');
    return;
  }
  document.body.insertAdjacentHTML('beforeend', `<div id="app-stopped" class="app-stopped"><div class="empty-state">
    <h3>Finance Tracker has stopped</h3>
    <p>Everything you saved is safe. Close this window and start Finance Tracker again.</p>
    <button class="btn btn-primary" style="margin-top:14px" onclick="_heartbeat()">⟳ Try again</button></div></div>`);
}

// ── Borrower list cache (search box, Record Payment picker) ──────
const MUTATING_API = new Set([
  'add_borrower', 'update_borrower', 'delete_borrower',
  'add_payment', 'add_payments_batch', 'update_payment', 'delete_payment',
  'add_penalty', 'update_penalty', 'delete_penalty',
  'add_seizing', 'update_seizing', 'delete_seizing', 'close_loan', 'reopen_loan',
]);
let _bCache = null, _bCacheAt = 0;
async function getBorrowersCached() {
  // Re-fetch after any change, or after 60s (the date can roll over at midnight).
  if (_bCache && Date.now() - _bCacheAt < 60000) return _bCache;
  _bCache = await api('get_all_borrowers');
  _bCacheAt = Date.now();
  return _bCache;
}

// Rank borrowers for a typed search. Every word must match some field;
// name-starts-with and exact book-no hits come first.
function searchBorrowers(list, q, limit) {
  const terms = (q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const out = [];
  for (const s of list || []) {
    const fields = searchFields(s).map(x => x[1]);
    if (!terms.every(t => fields.some(f => hasWord(f, t)))) continue;
    let score = 0;
    const n = (s.name || '').toLowerCase(), bk = (s.book_ref || '').toLowerCase();
    if (bk && bk === terms[0]) score -= 100;
    if (n.startsWith(terms[0])) score -= 50;
    if (!s.closed) score -= 10;
    out.push([score, s]);
  }
  out.sort((a, b) => a[0] - b[0] || (a[1].name || '').localeCompare(b[1].name || ''));
  return out.slice(0, limit || 8).map(x => x[1]);
}


// ── Date helpers ─────────────────────────────────────────────────
function jsAddMonths(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const tm = (m - 1) + n;
  const yr = y + Math.floor(tm / 12);
  const mo = (tm % 12) + 1;
  const last = new Date(yr, mo, 0).getDate();
  return `${yr}-${String(mo).padStart(2,'0')}-${String(Math.min(d, last)).padStart(2,'0')}`;
}

function nextDueDateFor(s) {
  if (s.next_due_date !== undefined) return s.next_due_date;   // server-computed (1.37 Extended)
  if (s.closed) return null;
  const next = s.expected_installments + 1;
  if (next > s.period_months) return null;
  return jsAddMonths(s.loan_date, next);
}

// Today as YYYY-MM-DD in the PC's LOCAL time zone. (toISOString() is UTC, so
// between midnight and 5:30 AM in India it used to return YESTERDAY.)
function localISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function todayISO() { return localISO(new Date()); }
// Whole days from `fromIso` to `toIso` (both YYYY-MM-DD).
function addDaysISO(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return localISO(new Date(y, m - 1, d + n));
}
function daysBetween(fromIso, toIso) {
  const [a, b, c] = fromIso.split('-').map(Number);
  const [x, y, z] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(x, y - 1, z) - Date.UTC(a, b - 1, c)) / 86400000);
}
// Days until this borrower's next installment: 0 when one falls due TODAY,
// otherwise days to the next not-yet-due one; null when nothing is left due.
// (Before, "due today" could never match — the next not-yet-due installment
// is always after today — so the Due-today list and filter stayed empty.)
function daysUntilDue(s, today) {
  if (s.closed) return null;
  if (s.due_today) return 0;
  const nd = nextDueDateFor(s);
  if (!nd) return null;
  return daysBetween(today || todayISO(), nd);
}

// Whole months from one YYYY-MM-DD date to another (same day-of-month rule).
function jsMonthsElapsed(fromStr, toStr) {
  const [fy, fm, fd] = fromStr.split('-').map(Number);
  const [ty, tm, td] = toStr.split('-').map(Number);
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  return Math.max(0, months);
}

// Render 3 selectable radio chips for payment mode. `name` must be unique within
// the form (use a per-block suffix in the multi-payment add form).
const PAYMENT_MODES = [
  { value: 'Cash',    icon: '💵', label: 'Cash' },
  { value: 'PhonePe', icon: '📱', label: 'PhonePe' },
  { value: 'Scanner', icon: '📷', label: 'Scanner' },
];
function modeIconFor(v) {
  const m = PAYMENT_MODES.find(x => x.value === v);
  return m ? m.icon : '';
}
// Compact pill for use inside the payments table — only shown if a mode is set.
function modePill(v) {
  if (!v) return '';   // no mode -> nothing rendered
  const slug = v.toLowerCase();
  return `<span class="mode-pill mode-${esc(slug)}">${modeIconFor(v)} ${esc(v)}</span>`;
}
function modeChips(name, current) {
  const cur = current || '';   // empty -> no chip pre-selected
  return `<div class="mode-chips">${PAYMENT_MODES.map(m => `
    <label class="mode-chip ${m.value === cur ? 'checked' : ''}">
      <input type="radio" name="${esc(name)}" value="${m.value}" ${m.value === cur ? 'checked' : ''}
        onchange="this.closest('.mode-chips').querySelectorAll('.mode-chip').forEach(el => el.classList.remove('checked')); this.closest('.mode-chip').classList.add('checked');" />
      <span>${m.icon} ${m.label}</span>
    </label>`).join('')}</div>`;
}

// Cached distinct showroom names, for the optional per-payment showroom picker.
let _showroomOpts = null;
async function ensureShowroomOpts() {
  if (_showroomOpts) return _showroomOpts;
  try {
    const sug = await api('get_suggestions');
    _showroomOpts = (sug && sug.showroom) || [];
  } catch (_) { _showroomOpts = []; }
  return _showroomOpts;
}
function showroomDatalistHtml(id) {
  return `<datalist id="${id}">${(_showroomOpts || []).map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>`;
}

// True if a borrower has a penalty situation — either PENALTY DUE (loan still
// running past its period with money owed) or PAID LATE (cleared after the
// loan period). Same logic as the badge shown in the borrower detail page.
function periodOver(s) {
  if (s.penalty_state !== undefined) return !!s.penalty_state;   // server-computed
  if (!s.loan_date || !s.period_months) return false;
  const lastDue = jsAddMonths(s.loan_date, s.period_months);
  const todayStr = todayISO();
  if (!s.closed && s.remaining > 0.01 && todayStr > lastDue) return true;   // PENALTY DUE
  if (s.last_payment_date && s.last_payment_date > lastDue) return true;    // PAID LATE
  return false;
}

// True if any penalty has been recorded against this borrower.
function hasPenalty(s) {
  return (s.total_penalties || 0) > 0.001;
}

// True if any seizing money has been recorded against this borrower.
function hasSeizing(s) {
  return (s.total_seizings || 0) > 0.001;
}

// ── WhatsApp / SMS reminders ─────────────────────────────────────
// Build a wa.me click-to-chat link. Assumes Indian numbers (prepends 91 to a
// bare 10-digit number). Returns null if there's no usable number.
function waHref(phone, text) {
  const num = mobileNo(phone);
  return num ? `https://wa.me/91${num}?text=${encodeURIComponent(text || '')}` : null;
}
// The first 10-digit mobile number in a phone box: "0" or "+91" in front is
// dropped, and with two numbers typed the first one is used.
function mobileNo(phone) {
  for (const part of (phone || '').toString().split(/[,;\/&|\n]|\band\b/i)) {
    const digits = part.replace(/\D/g, '').replace(/^0+/, '');
    const m = /^(?:91(?=\d{10}))?([1-9]\d{9})(?:0?(?:91)?[1-9]\d{9})?$/.exec(digits);
    if (m) return m[1];
  }
  return null;
}
// Opens WhatsApp with a polite prefilled reminder. `amountText` is already a
// money() string. Values come from data-* attributes so names with quotes are safe.
function openWhatsApp(phone, name, amountText, kind) {
  const biz = (window.BUSINESS_NAME || '').trim();
  const sign = biz ? `\n— ${biz}` : '';
  const msg = kind === 'overdue'
    ? `Namaste ${name}, your payment of ${amountText} is overdue. Kindly clear it at the earliest. Thank you.${sign}`
    : `Namaste ${name}, a gentle reminder that your installment of ${amountText} is due. Thank you.${sign}`;
  const href = waHref(phone, msg);
  if (!href) { toast('No valid 10-digit phone number for this borrower.', 'error'); return; }
  window.open(href, '_blank');
}
function remindFromBtn(btn) {
  openWhatsApp(btn.dataset.phone, btn.dataset.name, btn.dataset.amt, btn.dataset.kind);
}

// Jump to the Borrowers list pre-filtered to everyone overdue.
function gotoOverdue() { drill({ standing: 'overdue' }); }

// Global search (sidebar) — open the Borrowers list filtered to the typed text.
function globalSearchGo(v) {
  if (!okToLeaveForm()) return;
  searchQuery = (v || '').trim();
  receiptQuery = '';
  fieldSearch = emptyFieldSearch();
  // The Borrowers filters are the "other" ones while the Route List is open.
  if (currentView === 'route') _otherFilters = defaultFilters(); else filters = defaultFilters();
  hideGlobalResults();
  navigate('borrowers');
}

// Live results under the sidebar search box: the best 8 matches as you type.
// Click one (or press Enter on the highlighted one) to open that borrower.
let _gsSel = 0, _gsItems = [];
async function globalSearchInput(v) {
  const box = document.getElementById('global-results');
  if (!box) return;
  const q = (v || '').trim();
  if (!q) { hideGlobalResults(); return; }
  let list = [];
  try { list = await getBorrowersCached(); } catch (_) { return; }
  const inp = document.getElementById('global-search');
  if (!inp || inp.value.trim() !== q) return;   // user kept typing — a newer call will render
  _gsItems = searchBorrowers(list, q, 8);
  _gsSel = 0;
  renderGlobalResults(q);
}
function renderGlobalResults(q) {
  const box = document.getElementById('global-results');
  if (!box) return;
  if (!_gsItems.length) {
    box.innerHTML = `<div class="gs-empty">No borrower matches “${esc(q)}”</div>`;
  } else {
    box.innerHTML = _gsItems.map((s, i) => `
      <div class="gs-item ${i === _gsSel ? 'sel' : ''}" onmousedown="event.preventDefault(); pickGlobalResult(${i})">
        <div class="gs-line1"><span class="gs-name">${esc(s.name)}</span>${s.book_ref ? `<span class="gs-book">${esc(s.book_ref)}</span>` : ''}</div>
        <div class="gs-line2">${[s.phone, s.vehicle_no, s.address].filter(Boolean).map(esc).join(' · ') || '—'}</div>
        <div class="gs-line3">${statusDot(s)}${s.is_overdue ? `<span class="gs-od">${money(s.overdue_amount)} overdue</span>` : ''}</div>
      </div>`).join('') +
      `<div class="gs-all" onmousedown="event.preventDefault(); globalSearchGo(document.getElementById('global-search').value)">See all results in Borrowers →</div>`;
  }
  box.classList.remove('hidden');
}
function pickGlobalResult(i) {
  const s = _gsItems[i];
  if (!s) return;
  const inp = document.getElementById('global-search');
  if (inp) { inp.value = ''; inp.blur(); }
  hideGlobalResults();
  showDetail(s.borrower_id);
}
function hideGlobalResults() {
  const box = document.getElementById('global-results');
  if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
}
function globalSearchKey(e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!_gsItems.length) return;
    e.preventDefault();
    _gsSel = (_gsSel + (e.key === 'ArrowDown' ? 1 : -1) + _gsItems.length) % _gsItems.length;
    renderGlobalResults(e.target.value.trim());
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (_gsItems.length && e.target.value.trim()) pickGlobalResult(_gsSel);
    else if (e.target.value.trim()) { globalSearchGo(e.target.value); e.target.value = ''; }
  } else if (e.key === 'Escape') {
    e.target.value = ''; hideGlobalResults(); e.target.blur();
  }
}
document.addEventListener('click', e => {
  if (!e.target.closest || !e.target.closest('.sidebar-search')) hideGlobalResults();
});

// Small coloured dot + word for a borrower's standing (never colour alone).
function statusDot(s) {
  const map = { 'Overdue': 'danger', 'On time': 'success', 'Advance': 'primary', 'Closed': 'gray' };
  return `<span class="sdot sdot-${map[s.status_label] || 'gray'}"></span><span class="sdot-label">${esc(s.status_label)}</span>`;
}

// ── Record Payment (from anywhere) ───────────────────────────────
// Step 1: pick the borrower (type to search). Step 2: the normal Add Payment form.
let _rpFields = emptyFieldSearch();   // Record Payment "Search by field" boxes
async function openRecordPayment(prefill) {
  _rpFields = emptyFieldSearch();
  let list = [];
  loading(true);
  try { list = await getBorrowersCached(); }
  catch (_) { return; }
  finally { loading(false); }
  document.getElementById('modal-inner').innerHTML = `
    <div class="mini-modal rp-modal">
      <div class="mm-head">
        <h3>₹ Record a Payment</h3>
        <button class="modal-close" onclick="closeModal()" title="Close">✕</button>
      </div>
      <p class="mm-lead">Step 1 of 2 — <b>Who paid?</b> Type their name, phone, vehicle number or book number.</p>
      <input class="form-control rp-search" id="rp-search" type="text" autocomplete="off"
        placeholder="Start typing… e.g. Ramesh, 98450…, KA-16, B12" value="${esc(prefill || '')}"
        oninput="renderRecordPaymentList(this.value)" onkeydown="recordPaymentKey(event)" />
      <div class="rp-fs">
        <button type="button" class="fp-toggle rp-fs-toggle" onclick="toggleRpFieldSearch()">
          <span class="fp-caret">▸</span> 🔎 Search by field
          <span class="muted-hint">(name, phone, vehicle, key no…)</span>
          <span class="fp-active" id="rp-fs-count"></span>
        </button>
        <div id="rp-fs-body" style="display:none">
          ${fieldSearchGrid(_rpFields, 'rpfs-', 'setRpField', 'recordPaymentKey')}
          <button type="button" class="btn btn-sm btn-ghost" style="margin-top:8px" onclick="clearRpFields()">✕ Clear boxes</button>
        </div>
      </div>
      <div id="rp-list" class="rp-list"></div>
    </div>`;
  window._rpList = list;
  openModal();
  renderRecordPaymentList(prefill || '');
  setTimeout(() => { const i = document.getElementById('rp-search'); if (i) i.focus(); }, 40);
}
let _rpSel = 0, _rpItems = [];
function renderRecordPaymentList(q) {
  const box = document.getElementById('rp-list');
  if (!box) return;
  q = (q || '').trim();
  const nBoxes = fieldSearchCount(_rpFields);
  // Separate boxes narrow the list first; the main box then ranks what is left.
  const list = (window._rpList || []).filter(s => matchesFieldSearch(s, _rpFields));
  const cnt = document.getElementById('rp-fs-count');
  if (cnt) { cnt.textContent = nBoxes ? `${nBoxes} active` : ''; cnt.classList.toggle('on', nBoxes > 0); }
  if (q) _rpItems = searchBorrowers(list, q, 12);
  else if (nBoxes) {
    // Boxes only: running loans first, then by name.
    _rpItems = list.slice().sort((a, b) => ((a.closed ? 1 : 0) - (b.closed ? 1 : 0)) || (a.name || '').localeCompare(b.name || '')).slice(0, 12);
  } else {
    // Nothing typed → show running loans that are due / overdue first (the usual payers).
    _rpItems = list.filter(s => !s.closed)
          .map(s => [s.is_overdue ? 0 : (daysUntilDue(s) ?? 99) <= 3 ? 1 : 2, s])
          .sort((a, b) => a[0] - b[0] || (a[1].name || '').localeCompare(b[1].name || ''))
          .slice(0, 12).map(x => x[1]);
  }
  _rpSel = 0;
  if (!_rpItems.length) {
    box.innerHTML = `<div class="rp-empty">No borrower found. Check the spelling, or search by phone / book no.</div>`;
    return;
  }
  box.innerHTML = (q || nBoxes ? '' : `<div class="rp-hint">Running loans — overdue &amp; due soon first</div>`) +
    _rpItems.map((s, i) => `
    <div class="rp-item ${i === _rpSel ? 'sel' : ''}" onclick="pickRecordPayment(${i})">
      <div class="rp-main">
        <div class="rp-name">${esc(s.name)} ${s.book_ref ? `<span class="book-ref-tag">${esc(s.book_ref)}</span>` : ''}</div>
        <div class="rp-sub">${[s.phone, s.vehicle_no, s.address].filter(Boolean).map(esc).join(' · ') || '—'}</div>
      </div>
      <div class="rp-side">
        <div>${statusDot(s)}</div>
        <div class="rp-amt">${s.closed ? 'Closed' : s.is_overdue ? `<span class="t-danger">${money(s.overdue_amount)} overdue</span>` : `EMI ${money(s.installment_amount)}`}</div>
      </div>
      <span class="rp-go">Select →</span>
    </div>`).join('');
}
function recordPaymentKey(e) {
  if (!_rpItems.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    _rpSel = (_rpSel + (e.key === 'ArrowDown' ? 1 : -1) + _rpItems.length) % _rpItems.length;
    document.querySelectorAll('#rp-list .rp-item').forEach((el, i) => el.classList.toggle('sel', i === _rpSel));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    pickRecordPayment(_rpSel);
  }
}
function toggleRpFieldSearch() {
  const body = document.getElementById('rp-fs-body');
  if (!body) return;
  const open = body.style.display === 'none';
  body.style.display = open ? '' : 'none';
  const caret = document.querySelector('.rp-fs-toggle .fp-caret');
  if (caret) caret.textContent = open ? '▾' : '▸';
  if (open) { const f = document.getElementById('rpfs-name'); if (f) f.focus(); }
}
function setRpField(key, value) {
  _rpFields[key] = value;
  const main = document.getElementById('rp-search');
  renderRecordPaymentList(main ? main.value : '');
}
function clearRpFields() {
  _rpFields = emptyFieldSearch();
  document.querySelectorAll('#rp-fs-body .fs-input').forEach(el => { el.value = ''; });
  const main = document.getElementById('rp-search');
  renderRecordPaymentList(main ? main.value : '');
}
function pickRecordPayment(i) {
  const s = _rpItems[i];
  if (s) showAddPayment(s.borrower_id);
}

// ── Navigation ───────────────────────────────────────────────────
// Each navigation gets a number. A screen that finishes loading after the
// user has already moved on (e.g. a background refresh after closing a
// popup) must not paint over the newer screen.
let _navSeq = 0;
function staleNav(my) { return my !== _navSeq; }

// Ask before a half-typed loan is thrown away. True = go ahead.
function okToLeaveForm() {
  if (currentView !== 'add' || !_formDirty) return true;
  if (!confirm('This loan form is not saved. Leave it and lose what you typed?')) return false;
  _formDirty = false;
  return true;
}

// Something is typed in the payment / penalty / seizing popup.
function popupTyped() {
  return [...document.querySelectorAll('#modal-inner form input:not([type=radio]), #modal-inner form textarea, #modal-inner form select')]
    .some(el => el.matches('.pb-receipt, .pb-amount, .pb-label, .pb-notes, .pb-showroom') ? el.value.trim()
      : 'defaultValue' in el && el.value !== el.defaultValue);
}
// Esc or a click outside is often a slip, so it asks before losing typed text.
function dismissModal() {
  if (popupTyped() && !confirm('This is not saved. Close it and lose what you typed?')) return;
  closeModal();
}

// Runs a form's save once: a second click while it is saving does nothing.
let _saving = false;
function saveOnce(save) {
  return async (e, ...rest) => {
    e.preventDefault();
    if (_saving) return;
    _saving = true;
    try { await save(e, ...rest); } finally { _saving = false; }
  };
}

// Ask before saving an entry that looks like a typing mistake. True = save it.
// entries: [{ date, amount }]; pay = true also checks the amount against what
// is left (old = the amount already saved for the payment being edited).
async function okOddEntry(borrowerId, entries, pay, old = 0) {
  const det = await api('get_borrower_detail', borrowerId);
  if (!det) return true;
  const today = todayISO(), loan = det.borrower.loan_date, odd = new Set();
  for (const x of entries) {
    if (x.date > today) odd.add(`The date ${fmtDate(x.date)} is in the future.`);
    if (x.date < loan) odd.add(`The date ${fmtDate(x.date)} is before the loan date ${fmtDate(loan)}.`);
  }
  const left = det.summary.remaining + old, sum = entries.reduce((t, x) => t + x.amount, 0);
  if (pay && sum > left + 2) odd.add(`${money(sum)} is more than the ${money(left)} left to pay.`);
  return !odd.size || confirm('⚠ Please check:\n\n' + [...odd].join('\n') + '\n\nSave anyway?');
}

async function navigate(view) {
  if (!okToLeaveForm()) return;
  _navSeq++;
  if ((view === 'route') !== (currentView === 'route')) [filters, _otherFilters] = [_otherFilters, filters];
  currentView = view;
  hideGlobalResults();
  const gs = document.getElementById('global-search');
  if (gs && document.activeElement !== gs) gs.value = '';
  if (window._abScanTimer && view !== 'settings') { clearInterval(window._abScanTimer); window._abScanTimer = null; }
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.view === view);
  });
  const container = document.getElementById('view');
  container.innerHTML = '';
  const main = document.querySelector('.main-content');
  if (main) main.scrollTop = 0;
  try {
    if (view === 'dashboard') await renderDashboard();
    else if (view === 'borrowers') await renderBorrowers();
    else if (view === 'add') renderAddBorrower();
    else if (view === 'collections') await renderCollections();
    else if (view === 'route') await renderRoute();
    else if (view === 'portfolio') await renderPortfolio();
    else if (view === 'help') renderHelp();
    else if (view === 'settings') await renderSettings();
  } catch (e) {
    // Never leave a blank white pane — show a retry card instead.
    loading(false);
    renderErrorState(e && e.message);
  }
}

// Friendly full-screen fallback when a view fails to load (server hiccup,
// just-shut-down, etc.). Always offers a Retry instead of a blank screen.
function renderErrorState(msg) {
  const v = document.getElementById('view');
  if (!v) return;
  v.innerHTML = `
    <div class="empty-state">
      <div class="empty-icon">⚠️</div>
      <h3>Couldn't load this screen</h3>
      <p>The app couldn't reach its data just now. This usually fixes itself.</p>
      <button class="btn btn-primary" style="margin-top:14px" onclick="refreshCurrentView()">⟳ Retry</button>
    </div>`;
}

// ── Password protection (v1.29) ──────────────────────────────────
// _hasPassword is the cached server state. We refresh it on app load and
// after any Settings action so the delete flow knows whether to prompt.
let _hasPassword = false;
async function refreshHasPassword() {
  try {
    const r = await api('has_password');
    _hasPassword = !!(r && r.has_password);
  } catch (_) { _hasPassword = false; }
  return _hasPassword;
}

// requirePasswordThen — show a password prompt before running `action`.
// If no password is set, falls back to a normal confirm() with `confirmMsg`.
// `description` is interpolated into the prompt: "This will delete <description>"
// Calls action(password) once the user confirms. The password is forwarded to
// the server so the delete is enforced there too (the server independently
// re-checks it — the browser gate alone is not trusted).
function requirePasswordThen(description, confirmMsg, action, opts) {
  opts = opts || {};
  const title = opts.title || '🔐 Confirm with Password';
  const btnLabel = opts.btnLabel || 'Confirm Delete';
  const btnClass = opts.btnClass || 'btn-danger';
  if (!_hasPassword) {
    if (!confirm(confirmMsg)) { if (opts.onCancel) opts.onCancel(); return; }
    action('');
    return;
  }
  window._pwOnCancel = opts.onCancel || null;
  document.getElementById('modal-inner').innerHTML = `
    <div class="mini-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <h3>${title}</h3>
        <button class="modal-close" onclick="pwCancel()">✕</button>
      </div>
      <p style="margin:0 0 14px;color:var(--text)">${esc(description)}</p>
      <form id="pw-prompt-form">
        <div class="form-group">
          <label>Password <span class="req">*</span></label>
          <input class="form-control" id="pw-prompt-input" type="password"
            autocomplete="current-password" placeholder="Enter your password" />
          <div class="form-hint" id="pw-prompt-error" style="color:var(--danger);margin-top:6px;display:none">Wrong password.</div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn ${btnClass}">${btnLabel}</button>
          <button type="button" class="btn btn-outline" onclick="pwCancel()">Cancel</button>
        </div>
      </form>
    </div>`;
  openModal();
  const input = document.getElementById('pw-prompt-input');
  setTimeout(() => input && input.focus(), 50);
  document.getElementById('pw-prompt-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pwd = input.value;
    const r = await api('verify_password', pwd);
    if (r && r.success) {
      window._pwOnCancel = null;
      closeModal();
      action(pwd);
    } else {
      const errEl = document.getElementById('pw-prompt-error');
      if (errEl) errEl.style.display = '';
      input.value = '';
      input.focus();
    }
  });
}

async function renderSettings() {
  if (currentView !== 'settings') return;   // the user has already moved on
  const my = _navSeq;
  await refreshHasPassword();
  let s = { business_name: '', text_size: 'normal', autobackup_enabled: false, autobackup_dir: '', last_backup_at: '' };
  try { s = await api('get_settings'); } catch (_) {}
  let detected = { folders: [] };
  try { detected = await api('detect_sync_folders'); } catch (_) {}
  let abStatus = {};
  try { abStatus = await api('autobackup_status'); } catch (_) {}
  if (staleNav(my)) return;

  const appCard = `
    <div class="card" style="padding:18px;margin-bottom:18px">
      <h3 style="margin-top:0">🏪 Business &amp; Display</h3>
      <div class="form-group" style="margin-bottom:16px">
        <label>Business / Shop Name <span style="color:var(--text-muted);font-weight:400">(shown in the sidebar &amp; on printouts)</span></label>
        <input class="form-control" id="set-business-name" maxlength="60" value="${esc(s.business_name || '')}" placeholder="e.g. Sri Lakshmi Finance" />
        <button type="button" class="btn btn-sm btn-outline" style="margin-top:8px;align-self:flex-start" onclick="saveBusinessName()">Save name</button>
      </div>
      <div class="form-group">
        <label>Text Size <span style="color:var(--text-muted);font-weight:400">(makes everything bigger)</span></label>
        <div class="text-size-options">
          ${[['normal','Normal'],['large','Large'],['xlarge','Extra Large']].map(([sz,lbl]) => `
            <label class="size-opt ${s.text_size===sz?'checked':''}">
              <input type="radio" name="text_size" value="${sz}" ${s.text_size===sz?'checked':''} onchange="applyTextSize('${sz}', true)" />
              <span>${lbl}</span>
            </label>`).join('')}
        </div>
      </div>
    </div>`;

  const backupCard = `
    <div class="card" style="padding:18px;margin-bottom:18px">
      <h3 style="margin-top:0">💾 Backup</h3>
      <p style="color:var(--text-muted);margin:0 0 14px">Save a complete copy of all your data to your <b>Downloads</b> folder, then copy it to a USB drive or Google Drive / OneDrive. Do this regularly.</p>
      <button type="button" class="btn btn-primary" onclick="doBackup()">💾 Back up now</button>
      <span class="ab-status ${s.last_backup_at ? 'ok' : 'err'}" style="margin-left:10px;display:inline-block">${s.last_backup_at ? '✓ Last backup: ' + esc(fmtDate(s.last_backup_at) + s.last_backup_at.slice(10)) : '⚠ No backup taken yet'}</span>
      <p style="color:var(--text-muted);font-size:12.5px;margin:12px 0 0">To restore on another PC: close the app, copy your backup file into the app's folder and rename it to <code>finance.db</code>, then start the app.</p>
    </div>`;

  const folderArea = folderAreaHtml(detected);

  const statusLine = (abStatus && abStatus.when)
    ? (abStatus.ok
        ? `<div class="ab-status ok">✓ Last auto-backup: ${esc(fmtDate(abStatus.when) + abStatus.when.slice(10))}</div>`
        : `<div class="ab-status err">⚠ Last auto-backup failed: ${esc(abStatus.error || 'unknown')}</div>`)
    : '';

  const autoBackupCard = `
    <div class="card" style="padding:18px;margin-bottom:18px">
      <h3 style="margin-top:0">🔄 Auto-backup to cloud</h3>
      <p style="color:var(--text-muted);margin:0 0 14px">
        After every change, a safe copy is written into a folder you choose. Point it at your
        <b>OneDrive</b> or <b>Google Drive</b> folder and it uploads to the cloud automatically —
        no manual copying. A dated copy is also kept each day so you can roll back.
      </p>
      <label style="display:flex;align-items:center;gap:8px;margin-bottom:14px;cursor:pointer;font-size:14px;font-weight:500">
        <input type="checkbox" id="ab-enabled" ${s.autobackup_enabled ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--primary)" onchange="saveAutobackup()" />
        <span>Turn on automatic backup (after every change)</span>
      </label>
      <div class="form-group" style="margin-bottom:10px">
        <label>Backup folder</label>
        <div id="ab-folder-area">${folderArea}</div>
        <button type="button" class="btn btn-sm btn-ghost" style="margin:2px 0 8px" onclick="rescanSyncFolders()">🔄 Re-scan folders</button>
        <input class="form-control" id="ab-dir" value="${esc(s.autobackup_dir || '')}"
          placeholder="e.g. C:\\Users\\you\\OneDrive\\FinanceTracker Backups" />
        <span class="form-hint">Tip: choose a folder inside OneDrive / Google Drive so it syncs to the cloud. If Google Drive isn't listed, start it and click “Re-scan folders”.</span>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button type="button" class="btn btn-primary" onclick="saveAutobackup()">Save folder</button>
        <button type="button" class="btn btn-outline" onclick="runAutobackupNow()">Back up now</button>
      </div>
      <p class="form-hint" style="margin-top:8px">The on/off switch saves by itself. Use “Save folder” only after changing the folder path.</p>
      ${statusLine}
    </div>`;

  const setForm = `
    <form id="set-password-form" class="card" style="padding:18px">
      <h3 style="margin-top:0">${_hasPassword ? '🔐 Change Delete Password' : '🔐 Set Delete Password'}</h3>
      ${_hasPassword
        ? `<p style="color:var(--text-muted);margin:0 0 14px">A password is currently required before any delete. To change it, enter your current password and the new one.</p>`
        : `<p style="color:var(--text-muted);margin:0 0 14px">Set a password to require confirmation before deleting any borrower, payment, penalty, or seizing entry.</p>`}
      ${_hasPassword ? `
        <div class="form-group">
          <label>Current Password <span class="req">*</span></label>
          <input class="form-control" name="current_password" type="password" autocomplete="current-password" required />
        </div>` : ''}
      <div class="form-group">
        <label>New Password <span class="req">*</span> <span style="color:var(--text-muted);font-weight:400">(at least 4 characters)</span></label>
        <input class="form-control" name="new_password" type="password" autocomplete="new-password" minlength="4" required />
      </div>
      <div class="form-group">
        <label>Confirm New Password <span class="req">*</span></label>
        <input class="form-control" name="confirm_password" type="password" autocomplete="new-password" minlength="4" required />
      </div>
      <button type="submit" class="btn btn-primary">${_hasPassword ? 'Update Password' : 'Set Password'}</button>
    </form>`;

  const resetCard = _hasPassword ? `
    <div class="card" style="padding:18px;margin-top:18px;border-color:var(--danger)">
      <h3 style="margin-top:0;color:var(--danger)">⚠ Forgot your password?</h3>
      <p style="color:var(--text-muted);margin:0 0 14px">
        This resets the delete password completely. Anyone with access to this PC can do it — it's a no-questions-asked escape hatch.
        Your loan data is <strong>not</strong> affected, only the password.
      </p>
      <button class="btn btn-danger" onclick="resetPasswordFlow()">Reset Password (no recovery)</button>
    </div>` : '';

  document.getElementById('view').innerHTML = `
    <div class="page-header">
      <h2>⚙ Settings</h2>
      <p style="color:var(--text-muted);margin:4px 0 0">Local app preferences and security.</p>
    </div>
    <div style="max-width:560px">
      ${appCard}
      ${backupCard}
      ${autoBackupCard}
      ${setForm}
      ${resetCard}
    </div>`;

  // If Google Drive is installed but its drive hasn't mounted yet, quietly
  // re-scan while the user sits on this page so the option appears on its own.
  startGDriveAutoScan(detected);

  document.getElementById('set-password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const np = (fd.get('new_password') || '').toString();
    const cp = (fd.get('confirm_password') || '').toString();
    if (np !== cp) { toast('New password and confirmation do not match.', 'error'); return; }
    const r = await api('set_password', np, fd.get('current_password') || '');
    if (r && r.success) {
      toast(_hasPassword ? 'Password updated.' : 'Password set — deletes are now protected.', 'success');
      await refreshHasPassword();
      renderSettings();
    } else {
      toast('Error: ' + (r && r.error || 'unknown'), 'error');
    }
  });
}

async function resetPasswordFlow() {
  if (!confirm('Reset the delete password? Anyone using this PC can do this. Your loan data stays intact.')) return;
  if (!confirm('Really reset? This is irreversible.')) return;
  const r = await api('reset_password');
  if (r && r.success) {
    toast('Password removed. Deletes are no longer protected.', 'success');
    await refreshHasPassword();
    renderSettings();
  } else {
    toast('Error: ' + (r && r.error || 'unknown'), 'error');
  }
}

// ── Business name + text size + backup ───────────────────────────
async function saveBusinessName() {
  const el = document.getElementById('set-business-name');
  const v = el ? el.value : '';
  const r = await api('set_setting', 'business_name', v);
  if (r && r.success) {
    window.BUSINESS_NAME = (v || '').trim();
    applyBusinessName();
    toast('Business name saved.', 'success');
  } else {
    toast('Error: ' + (r && r.error || 'unknown'), 'error');
  }
}

function applyBusinessName() {
  const el = document.querySelector('.brand-name');
  if (el) {
    el.innerHTML = (window.BUSINESS_NAME && window.BUSINESS_NAME.trim())
      ? esc(window.BUSINESS_NAME) : 'Finance<br>Tracker';
  }
}

async function applyTextSize(sz, persist) {
  document.documentElement.setAttribute('data-text-size', sz || 'normal');
  document.querySelectorAll('.size-opt').forEach(el => {
    const inp = el.querySelector('input');
    el.classList.toggle('checked', inp && inp.value === sz);
  });
  if (persist) { try { await api('set_setting', 'text_size', sz); } catch (_) {} }
}

async function doBackup() {
  loading(true);
  let r;
  try { r = await api('backup_db'); }
  catch (e) { return; }
  finally { loading(false); }
  if (r && r.success) {
    toast('Backup saved → ' + r.path, 'success');
    if (currentView === 'settings') renderSettings();
    else if (currentView === 'dashboard') refreshCurrentView();
  }
  else toast('Backup failed: ' + (r && r.error || 'unknown'), 'error');
}

// ── Auto-backup to a cloud-synced folder ─────────────────────────
function pickAutobackupFolder(btn) {
  const dir = document.getElementById('ab-dir');
  if (dir) dir.value = btn.dataset.path;
}

// Build the detected-folder buttons + any "start Google Drive" hint. Shared by
// the initial Settings render and the Re-scan button so both stay in sync.
function folderAreaHtml(detected) {
  const buttons = (detected.folders || []).map(f => {
    const target = f.path + '\\FinanceTracker Backups';
    return `<button type="button" class="btn btn-sm btn-outline" data-path="${esc(target)}" onclick="pickAutobackupFolder(this)">📁 ${esc(f.label)}</button>`;
  }).join('') || '<span style="color:var(--text-muted);font-size:12.5px">No OneDrive / Google Drive folder detected — paste a folder path below, or start your cloud app and click “Re-scan folders”.</span>';
  // Google Drive's drive only appears after the app starts — guide the user.
  const hint = (detected.gdrive_installed && !detected.gdrive_mounted)
    ? `<div class="form-hint" style="color:var(--danger);margin:6px 0 0">⚠ Google Drive is installed but not running yet, so its folder isn't available. Open Google Drive, wait a few seconds for it to start, then click “Re-scan folders”.</div>`
    : '';
  return `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">${buttons}</div>${hint}`;
}

async function rescanSyncFolders() {
  let detected = { folders: [] };
  try { detected = await api('detect_sync_folders'); } catch (_) {}
  const area = document.getElementById('ab-folder-area');
  if (area) area.innerHTML = folderAreaHtml(detected);
  const n = (detected.folders || []).length;
  if (n) toast(`Found ${n} cloud folder(s).`, 'success');
  else if (detected.gdrive_installed) toast('Google Drive not running yet — start it, then Re-scan.', 'error');
  else toast('No cloud folder found. Make sure OneDrive / Google Drive is running.', 'error');
}

// Auto-rescan loop for the Settings page: only runs while Google Drive is
// installed-but-not-mounted, and stops itself the moment the drive appears or
// the user leaves the page. Saves the user from clicking "Re-scan".
function startGDriveAutoScan(detected) {
  if (window._abScanTimer) { clearInterval(window._abScanTimer); window._abScanTimer = null; }
  if (!(detected && detected.gdrive_installed && !detected.gdrive_mounted)) return;
  window._abScanTimer = setInterval(async () => {
    const area = document.getElementById('ab-folder-area');
    if (!area) { clearInterval(window._abScanTimer); window._abScanTimer = null; return; }  // left Settings
    let d = {};
    try { d = await api('detect_sync_folders'); } catch (_) { return; }
    area.innerHTML = folderAreaHtml(d);
    if (d.gdrive_mounted) {            // it came up — stop polling and nudge the user
      clearInterval(window._abScanTimer); window._abScanTimer = null;
      toast('Google Drive is ready now — pick it above.', 'success');
    }
  }, 4000);
}

async function saveAutobackup() {
  const cb = document.getElementById('ab-enabled');
  const on = !!(cb && cb.checked);
  const dirEl = document.getElementById('ab-dir');
  const folder = ((dirEl && dirEl.value) || '').trim();
  if (on && !folder) {
    toast('Choose or paste a backup folder first.', 'error');
    if (cb) cb.checked = false;   // revert the tick
    return;
  }

  const apply = async () => {
    if (folder) await api('set_setting', 'autobackup_dir', folder);
    await api('set_setting', 'autobackup_enabled', on ? '1' : '0');
    if (on) {
      loading(true);
      let r;
      try { r = await api('run_autobackup_now'); } finally { loading(false); }
      if (r && r.success) toast('Auto-backup on. First backup saved → ' + r.path, 'success');
      else toast('Saved, but the test backup failed: ' + (r && r.error || 'unknown') + '. Check the folder path.', 'error');
    } else {
      toast('Auto-backup turned off.', 'success');
    }
    checkBackupHealth();
    renderSettings();
  };

  // Changing the auto-backup setting requires the password (if one is set).
  // On cancel, re-render so the checkbox snaps back to its real saved state.
  if (_hasPassword) {
    requirePasswordThen(
      'Enter your password to change automatic backup settings.',
      '',
      () => apply(),
      { title: '🔐 Confirm with Password', btnLabel: 'Confirm', btnClass: 'btn-primary',
        onCancel: () => renderSettings() }
    );
  } else {
    apply();
  }
}

async function runAutobackupNow() {
  const dirEl = document.getElementById('ab-dir');
  const folder = ((dirEl && dirEl.value) || '').trim();
  if (!folder) { toast('Choose or paste a backup folder first.', 'error'); return; }
  // Manual one-off backup — does NOT change saved settings and does NOT
  // re-render (so it can't wipe an in-progress toggle).
  loading(true);
  let r;
  try { r = await api('backup_to_folder', folder); } finally { loading(false); }
  if (r && r.success) toast('Backup saved → ' + r.path, 'success');
  else toast('Backup failed: ' + (r && r.error || 'unknown'), 'error');
  checkBackupHealth();
}

// Load persisted settings once at startup (text size + business name).
async function loadAppSettings() {
  try {
    const s = await api('get_settings');
    window.BUSINESS_NAME = (s && s.business_name) || '';
    applyTextSize((s && s.text_size) || 'normal', false);
    applyBusinessName();
  } catch (_) {}
}

function renderHelp() {
  const langs = window.HELP_LANGS || { en: 'English' };
  const allContent = window.HELP_CONTENT || {};
  let lang = '';
  try { lang = localStorage.getItem('helpLang') || ''; } catch (e) {}
  if (!langs[lang] || !allContent[lang]) lang = 'en';
  const content = allContent[lang] || allContent.en || { title: 'Help', sections: [] };

  const langOptions = Object.keys(langs).map(code =>
    `<option value="${code}" ${code === lang ? 'selected' : ''}>${esc(langs[code])}</option>`
  ).join('');

  const sectionsHTML = (content.sections || []).map(s => `
    <div class="help-section">
      <h3 class="help-section-title">${esc(s.h)}</h3>
      <div class="help-section-body">${s.body}</div>
    </div>
  `).join('');

  document.getElementById('view').innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">${esc(content.title || 'Help')}</div>
        <div class="page-subtitle">${esc(content.subtitle || '')}</div>
      </div>
      <div class="header-actions">
        <label style="font-size:13px;color:var(--text-muted);margin-right:8px">Language:</label>
        <select class="filter-select" onchange="setHelpLang(this.value)">${langOptions}</select>
      </div>
    </div>
    <div class="help-page">${sectionsHTML}</div>
  `;
}

function setHelpLang(code) {
  try { localStorage.setItem('helpLang', code); } catch (e) {}
  renderHelp();
}

async function refreshCurrentView() {
  const id = currentView === 'add' ? _editId : null;
  if (id && okToLeaveForm()) { loadEditForm(id); return; }
  if (id) return;
  await navigate(currentView);
}

// ── Dashboard view ───────────────────────────────────────────────
// Four tabs, all fed by ONE server call (get_dashboard_overview) so every
// number uses the same "today" and the same per-loan figures as Borrowers.
const DASH_TABS = [
  ['today',    '📅', 'Today'],
  ['business', '📊', 'Business Overview'],
  ['risk',     '⚠️', 'Overdue & Risk'],
  ['groups',   '🏪', 'Showroom & Area'],
];
let _dashTab = 'today';
try { _dashTab = localStorage.getItem('dashTab') || 'today'; } catch (_) {}
let _dashGroup = 'showroom';
let _dashData = null;

async function renderDashboard() {
  const my = _navSeq;
  loading(true);
  let d;
  try { d = await api('get_dashboard_overview'); }
  finally { loading(false); }
  if (staleNav(my)) return;
  _dashData = d;
  const view = document.getElementById('view');
  const todayFmt = new Date().toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long', year:'numeric' });

  // First-run / empty book → a friendly call to action, not empty panels.
  if (!d || !d.has_data) {
    view.innerHTML = `
      <div class="page-header">
        <div><div class="page-title">Dashboard</div><div class="page-subtitle">${todayFmt}</div></div>
      </div>
      <div class="empty-state">
        <div class="empty-icon">👋</div>
        <h3>Welcome to Finance Tracker</h3>
        <p>You haven't added any loans yet. Start by creating your first one.</p>
        <button class="btn btn-primary" style="margin-top:16px;font-size:15px" onclick="navigate('add')">➕ Add your first loan</button>
        <p style="margin-top:16px"><a onclick="navigate('help')" style="color:var(--primary)">Read the quick guide →</a></p>
      </div>`;
    return;
  }
  if (!DASH_TABS.some(t => t[0] === _dashTab)) _dashTab = 'today';

  view.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">Dashboard</div>
        <div class="page-subtitle">${todayFmt}</div>
      </div>
      <div class="header-actions">
        <button class="btn btn-outline" onclick="exportCSV()">⬇ Export CSV</button>
      </div>
    </div>
    ${backupBanner(d.backup)}
    <div class="tabs" role="tablist">
      ${DASH_TABS.map(([k, ic, lbl]) => `
        <button class="tab ${k === _dashTab ? 'active' : ''}" role="tab" aria-selected="${k === _dashTab}"
          onclick="setDashTab('${k}')"><span class="tab-ic">${ic}</span>${lbl}${k === 'risk' && d.overdue.count ? `<span class="tab-badge">${d.overdue.count}</span>` : ''}</button>`).join('')}
    </div>
    <div id="dash-body"></div>`;
  renderDashTab();
}

function setDashTab(k) {
  _dashTab = k;
  try { localStorage.setItem('dashTab', k); } catch (_) {}
  document.querySelectorAll('.tabs .tab').forEach((el, i) => {
    const on = DASH_TABS[i][0] === k;
    el.classList.toggle('active', on);
    el.setAttribute('aria-selected', on);
  });
  renderDashTab();
}

function renderDashTab() {
  const body = document.getElementById('dash-body');
  if (!body || !_dashData) return;
  const d = _dashData;
  if (_dashTab === 'business') body.innerHTML = dashBusiness(d);
  else if (_dashTab === 'risk') body.innerHTML = dashRisk(d);
  else if (_dashTab === 'groups') body.innerHTML = dashGroups(d);
  else body.innerHTML = dashToday(d);
}

// Nudge to back up when it has never been done / not for a week and the
// automatic cloud backup is off. Problems with the automatic backup are shown
// above every screen instead (checkBackupHealth).
function backupBanner(b) {
  if (!b) return '';
  if (b.auto_enabled) return '';
  const last = b.last_manual ? b.last_manual.slice(0, 10) : '';
  const age = last ? daysBetween(last, todayISO()) : null;
  if (age !== null && age < 7) return '';
  return `<div class="banner banner-warn"><span>💾 ${last ? `Your last backup was <b>${age} days ago</b>.` : `You have <b>not backed up</b> your data yet.`}
    A backup protects you if this computer breaks.</span>
    <button class="btn btn-sm btn-primary" onclick="doBackup()">Back up now</button>
    <button class="btn btn-sm btn-ghost" onclick="navigate('settings')">Turn on automatic backup</button></div>`;
}

// Warning above every screen while the automatic backup cannot reach its folder
// (usually: Google Drive is closed or signed out). It goes away by itself.
// Quiet on purpose: a failed check must never disturb the screen in use.
async function checkBackupHealth() {
  const box = document.getElementById('backup-alert');
  if (!box) return;
  let h;
  try {
    const res = await apiFetch('backup_health', []);
    if (!res.ok) return;
    h = await res.json();
  } catch (_) { return; }
  let msg = '';
  if (h.enabled && !h.reachable) {
    msg = h.cloud
      ? `<b>${esc(h.cloud)} is not connected, so new changes are not being backed up.</b> Open ${esc(h.cloud)} on this computer and sign in. This message goes away by itself.`
      : `<b>The backup folder cannot be found, so new changes are not being backed up.</b> ${esc(h.folder)}`;
  } else if (h.enabled && h.ok === false) {
    msg = `<b>The last automatic backup failed.</b> ${esc(h.error || '')}`;
  }
  const html = msg ? `<div class="banner banner-danger"><span>⚠ ${msg}</span>
    <button class="btn btn-sm btn-outline" onclick="navigate('settings')">Backup settings →</button></div>` : '';
  if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
}
setInterval(checkBackupHealth, 20000);

// ── Drill-down: open the Borrowers list with a filter already applied ──
function drill(opts) {
  if (!okToLeaveForm()) return;
  filters = defaultFilters();
  Object.assign(filters, opts || {});
  searchQuery = '';
  receiptQuery = '';
  fieldSearch = emptyFieldSearch();
  _filtersOpen = false;
  navigate('borrowers');
}
function drillGroup(kind, name) {
  if (kind === 'showroom') drill({ showroom: name });
  else if (kind === 'place') drill({ place: name });
  else drill({ vehicleType: name });
}
function drillClosedThisMonth() {
  const before = addDaysISO(todayISO().slice(0, 8) + '01', -1);
  drill({ status: 'closed', custom: [{ field: 'last_payment_date', op: 'after', value: fmtDate(before) }] });
}
function drillDays(min, max) {
  const custom = [{ field: 'days_overdue', op: 'gte', value: String(min) }];
  if (max !== null && max !== undefined) custom.push({ field: 'days_overdue', op: 'lte', value: String(max) });
  drill({ standing: 'overdue', custom });
}

function pct(a, b) { return b > 0 ? Math.round((a / b) * 100) : 0; }

// Short Indian money for chart axes: ₹1.2Cr, ₹4.5L, ₹12K.
function moneyShort(v) {
  v = Math.round(v || 0);
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  const trim = x => x.toFixed(1).replace(/\.0$/, '');
  if (a >= 1e7) return `${s}₹${trim(a / 1e7)}Cr`;
  if (a >= 1e5) return `${s}₹${trim(a / 1e5)}L`;
  if (a >= 1e3) return `${s}₹${trim(a / 1e3)}K`;
  return `${s}₹${a}`;
}

function kpi(o) {
  // o: {label, value, sub, cls, onclick, tip}
  const click = o.onclick ? ` clickable" onclick="${o.onclick}" role="button" tabindex="0"` : '"';
  return `
    <div class="kpi-card ${o.cls || ''}${click} ${o.tip ? `data-tip="${esc(o.tip)}"` : ''}>
      <div class="kpi-card-label">${o.label}</div>
      <div class="kpi-card-value">${o.value}</div>
      ${o.sub ? `<div class="kpi-card-sub">${o.sub}</div>` : ''}
      ${o.onclick ? `<div class="kpi-card-go">View →</div>` : ''}
    </div>`;
}

function remindBtn(s, kind) {
  if (!s.phone) return '';
  const amt = kind === 'overdue' ? s.overdue_amount : s.installment_amount;
  return `<button class="icon-btn wa" title="Send WhatsApp reminder"
    data-phone="${esc(s.phone)}" data-name="${esc(s.name)}" data-amt="${esc(money(amt))}" data-kind="${kind}"
    onclick="event.stopPropagation(); remindFromBtn(this)">💬</button>`;
}
function payBtn(s) {
  return `<button class="icon-btn pay" title="Record a payment from ${esc(s.name)}"
    onclick="event.stopPropagation(); showAddPayment(${s.borrower_id})">₹</button>`;
}

function personRow(s, right, opts) {
  opts = opts || {};
  return `
    <div class="prow ${opts.cls || ''}" onclick="showDetail(${s.borrower_id})" title="Open ${esc(s.name)}">
      <div class="prow-main">
        <div class="prow-name">${esc(s.name)} ${s.book_ref ? `<span class="book-ref-tag">${esc(s.book_ref)}</span>` : ''}</div>
        <div class="prow-sub">${[s.phone ? '📞 ' + s.phone : '', s.vehicle_no, s.address].filter(Boolean).map(esc).join(' · ') || '—'}</div>
      </div>
      <div class="prow-right">${right}</div>
      <div class="prow-actions">${opts.remind ? remindBtn(s, opts.remind) : ''}${opts.pay ? payBtn(s) : ''}</div>
    </div>`;
}

function listCard(title, cls, count, inner, foot) {
  return `
    <div class="list-card ${cls}">
      <div class="list-card-head"><span class="list-card-title">${title}</span>${count !== null ? `<span class="list-card-count">${count}</span>` : ''}</div>
      <div class="list-card-body">${inner}</div>
      ${foot ? `<div class="list-card-foot">${foot}</div>` : ''}
    </div>`;
}

// ── Tab 1: Today — the original 1.37 Dashboard layout (same cards, same
// lists) fed from the server's numbers, plus a second row of cards/lists in
// the very same style for the new figures.
function dashToday(d) {
  const today = d.today;
  const c = d.collected || {};
  // Due Today & Tomorrow — an installment falls due today (paid or not), or
  // the next one is due tomorrow for a borrower who is not behind.
  const dueToday = (d.due_today || []).map(s => Object.assign({ _d: 0 }, s))
    .concat((d.due_tomorrow || []).filter(s => !s.is_overdue).map(s => Object.assign({ _d: 1 }, s)))
    .sort((a, b) => (a._d - b._d) || ((a.due_today_paid ? 1 : 0) - (b.due_today_paid ? 1 : 0)));
  const unpaid = dueToday.filter(s => !s.due_today_paid);
  const toCollect = unpaid.reduce((a, s) => a + (s.installment_amount || 0), 0);
  const recentOverdue = d.missed_recent || [];
  const od = d.overdue || {};
  const t = d.target || {};
  const mPct = pct(c.month || 0, t.amount || 0);
  const vsLast = c.last_mtd > 0 ? Math.round(((c.month - c.last_mtd) / c.last_mtd) * 100) : null;
  const week = d.due_week || [];
  const weekAmt = (d.due_tomorrow || []).filter(s => !s.is_overdue).reduce((a, s) => a + s.installment_amount, 0) + (d.due_week_amount || 0);
  const weekN = (d.due_tomorrow || []).filter(s => !s.is_overdue).length + week.length;

  const card = (s, kind, right) => `
    <div class="dash-card ${kind === 'overdue' ? 'overdue-card' : 'due-card'}" onclick="showDetail(${s.borrower_id})">
      <div class="dash-card-top">
        <span class="dash-name">${esc(s.name)}</span>
        ${s.book_ref ? `<span class="book-ref-tag">${esc(s.book_ref)}</span>` : ''}
      </div>
      <div class="dash-card-mid">
        <span class="dash-phone">📞 ${esc(s.phone) || '—'}</span>
        <span class="dash-vehicle">${esc(s.vehicle_no) || ''}</span>
      </div>
      <div class="dash-card-bot">${right}</div>
    </div>`;
  const remind = (s, kind, amt) => s.phone ? `<button class="dash-remind" title="Send WhatsApp reminder"
      data-phone="${esc(s.phone)}" data-name="${esc(s.name)}" data-amt="${esc(money(amt))}" data-kind="${kind}"
      onclick="event.stopPropagation(); remindFromBtn(this)">💬</button>` : '';

  const dueHtml = dueToday.length === 0
    ? `<div class="dash-empty">No payments due today or tomorrow</div>`
    : dueToday.map(s => {
        const paid = s._d === 0 && s.due_today_paid;
        const dLabel = paid ? '✓ Paid today' : s._d === 0 ? 'Due Today' : 'Due Tomorrow';
        const dStyle = paid ? 'background:#e2e8f0;color:#334155'
          : s._d === 0 ? 'background:#bbf7d0;color:#15803d' : 'background:#fef9c3;color:#b45309';
        return card(s, 'due', `
          <span class="dash-amount due-amount">${money(s.installment_amount)} due</span>
          <span class="dash-card-actions">${paid ? '' : remind(s, 'due', s.installment_amount)}
            <span class="dash-days" style="${dStyle}">${dLabel}</span></span>`);
      }).join('');

  const missedHtml = recentOverdue.length === 0
    ? `<div class="dash-empty">No one became overdue in the last 10 days</div>`
    : recentOverdue.map(s => card(s, 'overdue', `
          <span class="dash-amount overdue-amount">${money(s.overdue_amount)} overdue</span>
          <span class="dash-card-actions">${remind(s, 'overdue', s.overdue_amount)}
            <span class="dash-days">${s.days_since_missed}d ago</span></span>`)).join('');

  const weekHtml = week.length === 0
    ? `<div class="dash-empty">Nothing else due in the next 7 days</div>`
    : week.map(s => card(s, 'due', `
          <span class="dash-amount due-amount">${money(s.installment_amount)} due</span>
          <span class="dash-card-actions">${remind(s, 'due', s.installment_amount)}
            <span class="dash-days" style="background:#e0e7ff;color:#3730a3">in ${s.days_until_next} days · ${fmtDate(s.next_due_date)}</span></span>`)).join('');

  const rec = d.recent_payments || [];
  const recHtml = rec.length === 0
    ? `<div class="dash-empty">No payments recorded yet</div>`
    : rec.map(p => `
      <div class="dash-card due-card" onclick="showDetail(${p.borrower_id})">
        <div class="dash-card-top">
          <span class="dash-name">${esc(p.name)}</span>
          ${p.book_ref ? `<span class="book-ref-tag">${esc(p.book_ref)}</span>` : ''}
        </div>
        <div class="dash-card-bot">
          <span class="dash-amount due-amount">${money(p.amount)}</span>
          <span class="dash-card-actions">${p.mode ? modePill(p.mode) : ''}
            <span class="dash-hint">${fmtDate(p.date)}${p.receipt_no ? ' · ' + esc(p.receipt_no) : ''}</span></span>
        </div>
      </div>`).join('');

  return `
    <div class="stat-grid dash-stats">
      <div class="stat-card success">
        <div class="stat-label">To Collect — Today &amp; Tomorrow</div>
        <div class="stat-value success stat-value-md">${money(toCollect)}</div>
        <div class="stat-sub">${unpaid.length} installment${unpaid.length !== 1 ? 's' : ''} still to collect${dueToday.length > unpaid.length ? ` · ${dueToday.length - unpaid.length} already paid today` : ''}</div>
      </div>
      <div class="stat-card ${od.count ? 'danger' : 'gray'} clickable" onclick="gotoOverdue()" title="View all overdue borrowers">
        <div class="stat-label">Overdue (all)</div>
        <div class="stat-value ${od.count ? 'danger' : ''} stat-value-md">${money(od.amount || 0)}</div>
        <div class="stat-sub">${od.count || 0} borrower${od.count !== 1 ? 's' : ''}${od.over10 ? ` · ${od.over10} over 10 days` : ''} · View all →</div>
      </div>
      <div class="stat-card gray">
        <div class="stat-label">Active Loans</div>
        <div class="stat-value stat-value-md">${d.counts.active}</div>
        <div class="stat-sub">${d.counts.total} total in your book</div>
      </div>
    </div>
    <div class="stat-grid dash-stats">
      <div class="stat-card success clickable" onclick="openCollections('today')" title="See today's payments">
        <div class="stat-label">Collected Today</div>
        <div class="stat-value success stat-value-md">${money(c.today || 0)}</div>
        <div class="stat-sub">${c.today_n || 0} payment${c.today_n !== 1 ? 's' : ''} · yesterday ${money(c.yesterday || 0)} · View →</div>
      </div>
      <div class="stat-card primary clickable" onclick="openCollections('month')" title="See this month's payments">
        <div class="stat-label">${esc(d.this_month_label)} So Far</div>
        <div class="stat-value primary stat-value-md">${money(c.month || 0)}</div>
        <div class="stat-sub">${t.amount > 0 ? `${mPct}% of ${money(t.amount)} EMIs due this month` : `${c.month_n || 0} payments`}${vsLast !== null ? ` · <span style="color:${vsLast >= 0 ? 'var(--success)' : 'var(--danger)'}">${vsLast >= 0 ? '▲' : '▼'} ${Math.abs(vsLast)}% vs same date last month</span>` : ''}</div>
      </div>
      <div class="stat-card gray clickable" onclick="drill({due:'d7'})" title="Borrowers due in the next 7 days">
        <div class="stat-label">Expected — Next 7 Days</div>
        <div class="stat-value stat-value-md">${money(weekAmt)}</div>
        <div class="stat-sub">${weekN} installment${weekN !== 1 ? 's' : ''} (borrowers not behind) · View →</div>
      </div>
    </div>

    <div class="dash-grid">
      <div class="dash-section">
        <div class="dash-section-header due-today-header">
          <span class="dash-section-title">Due Today &amp; Tomorrow</span>
          <span class="dash-section-count">${dueToday.length} borrower${dueToday.length !== 1 ? 's' : ''}</span>
        </div>
        <div class="dash-section-body">${dueHtml}</div>
      </div>
      <div class="dash-section">
        <div class="dash-section-header overdue-header">
          <span class="dash-section-title">Missed — Last 10 Days</span>
          <span class="dash-section-count">${recentOverdue.length} borrower${recentOverdue.length !== 1 ? 's' : ''}</span>
        </div>
        <div class="dash-section-body">${missedHtml}</div>
      </div>
    </div>

    <div class="dash-grid" style="margin-top:20px">
      <div class="dash-section">
        <div class="dash-section-header week-header">
          <span class="dash-section-title">Due in the Next 7 Days</span>
          <span class="dash-section-count">${week.length} borrower${week.length !== 1 ? 's' : ''}</span>
        </div>
        <div class="dash-section-body">${weekHtml}</div>
      </div>
      <div class="dash-section">
        <div class="dash-section-header recent-header">
          <span class="dash-section-title">Payments Just Entered</span>
          <span class="dash-section-count clickable" onclick="openCollections('today')">Today's collections →</span>
        </div>
        <div class="dash-section-body">${recHtml}</div>
      </div>
    </div>`;
}

// ── Tab 2: Business overview ────────────────────────────────────
function dashBusiness(d) {
  const m = d.money, c = d.collected, cnt = d.counts;
  const money1 = `
    <div class="section-title-row"><h3 class="sec-title">💰 Your money at a glance</h3><span class="sec-hint">All loans, all time</span></div>
    <div class="kpi-grid">
      ${kpi({ label: 'Total money lent', value: money(m.total_principal), sub: `${cnt.total} loans given`, cls: 'k-primary',
              tip: 'Principal of every loan you have ever given' })}
      ${kpi({ label: 'Total collected', value: money(c.all_time), sub: 'All installment payments received', cls: 'k-success',
              onclick: "openCollections('all')" })}
      ${kpi({ label: 'Balance still to collect', value: money(m.balance), sub: `from ${cnt.active} running loans`, cls: 'k-warn',
              onclick: "drill({status:'active'})", tip: 'What running loans still have to pay (principal + interest)' })}
      ${kpi({ label: 'Profit earned so far', value: money(m.interest_earned), sub: 'Interest part of money collected', cls: 'k-success',
              tip: 'Each payment is split into interest and principal using that loan\'s own interest ratio' })}
    </div>
    <div class="money-split card">
      <div class="ms-row">
        <div class="ms-item"><div class="ms-val">${money(m.capital_out)}</div><div class="ms-lbl">Your capital still with customers</div></div>
        <div class="ms-op">+</div>
        <div class="ms-item"><div class="ms-val">${money(m.interest_to_come)}</div><div class="ms-lbl">Interest still to come</div></div>
        <div class="ms-op">=</div>
        <div class="ms-item strong"><div class="ms-val">${money(m.balance)}</div><div class="ms-lbl">Balance to collect</div></div>
      </div>
      <div class="ms-row ms-row2">
        <div class="ms-item"><div class="ms-val t-success">${money(m.interest_earned)}</div><div class="ms-lbl">Interest earned</div></div>
        <div class="ms-op">+</div>
        <div class="ms-item"><div class="ms-val t-success">${money(m.penalties)}</div><div class="ms-lbl">Penalties collected</div></div>
        <div class="ms-op">−</div>
        <div class="ms-item"><div class="ms-val t-danger">${money(m.seizings)}</div><div class="ms-lbl">Seizing / recovery spent</div></div>
        <div class="ms-op">=</div>
        <div class="ms-item strong"><div class="ms-val">${money(m.net_earned)}</div><div class="ms-lbl">Net earnings so far</div></div>
      </div>
    </div>`;

  const tr = d.trend || [];
  const last = tr.length >= 2 ? tr[tr.length - 2] : null;
  const cur = tr.length ? tr[tr.length - 1] : null;
  const cmpRow = (label, a, b, isMoney = true, invert = false) => {
    const fa = isMoney ? money(a) : a, fb = isMoney ? money(b) : b;
    let ch = '';
    if (b > 0) {
      const p = Math.round(((a - b) / b) * 100);
      const good = invert ? p <= 0 : p >= 0;
      ch = `<span class="${good ? 't-success' : 't-danger'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`;
    } else if (a > 0) ch = '<span class="t-muted">new</span>';
    else ch = '<span class="t-muted">—</span>';
    return `<tr><td>${label}</td><td class="num"><b>${fa}</b></td><td class="num">${fb}</td><td class="num">${ch}</td></tr>`;
  };
  const compare = (cur && last) ? `
    <div class="card">
      <div class="card-header"><span class="card-title">📆 This month vs last month</span>
        <span class="sec-hint">${esc(d.this_month_label)} is still running — by this date last month you had collected <b>${money(c.last_mtd)}</b></span></div>
      <div class="table-wrap"><table class="data-table compact">
        <thead><tr><th></th><th class="num">${esc(d.this_month_label)} (so far)</th><th class="num">${esc(d.last_month_label)}</th><th class="num">Change</th></tr></thead>
        <tbody>
          ${cmpRow('💵 Money collected', cur.collected, last.collected)}
          ${cmpRow('📈 Interest earned (profit)', cur.interest, last.interest)}
          ${cmpRow('🧾 Number of payments', cur.payments, last.payments, false)}
          ${cmpRow('➕ New loans given', cur.new_loans, last.new_loans, false)}
          ${cmpRow('💸 Money lent in new loans', cur.new_principal, last.new_principal)}
          ${cmpRow('⚠ Penalties collected', cur.penalties, last.penalties)}
          ${cmpRow('🚚 Seizing spent', cur.seizings, last.seizings, true, true)}
        </tbody>
      </table></div>
    </div>` : '';

  const charts = `
    <div class="chart-grid">
      <div class="card chart-card">
        <div class="card-header"><span class="card-title">💵 Money collected — last 12 months</span></div>
        ${columnChart(tr, 'collected', r => [`<b>${esc(r.label)}</b>`, `Collected: ${money(r.collected)}`, `Interest (profit): ${money(r.interest)}`, `${r.payments} payment(s)`])}
      </div>
      <div class="card chart-card">
        <div class="card-header"><span class="card-title">💸 New loans given — last 12 months</span></div>
        ${columnChart(tr, 'new_principal', r => [`<b>${esc(r.label)}</b>`, `Lent: ${money(r.new_principal)}`, `${r.new_loans} new loan(s)`], 'alt')}
      </div>
    </div>
    <details class="card table-toggle">
      <summary>📋 Show these numbers as a table</summary>
      <div class="table-wrap"><table class="data-table compact">
        <thead><tr><th>Month</th><th class="num">Collected</th><th class="num">Interest</th><th class="num">Payments</th><th class="num">New loans</th><th class="num">Lent</th><th class="num">Penalties</th><th class="num">Seizing</th></tr></thead>
        <tbody>${tr.slice().reverse().map(r => `<tr><td>${esc(r.label)}</td><td class="num">${money(r.collected)}</td><td class="num">${money(r.interest)}</td><td class="num">${r.payments}</td><td class="num">${r.new_loans}</td><td class="num">${money(r.new_principal)}</td><td class="num">${money(r.penalties)}</td><td class="num">${money(r.seizings)}</td></tr>`).join('')}</tbody>
      </table></div>
    </details>`;

  const modes = d.modes_month || [];
  const modeTot = modes.reduce((a, x) => a + x.amount, 0);
  const modeMax = Math.max(1, ...modes.map(x => x.amount));
  const modeHtml = modes.length ? modes.map(x => `
    <div class="hbar-row">
      <div class="hbar-label">${x.mode === 'Not recorded' ? 'Not recorded' : modeIconFor(x.mode) + ' ' + esc(x.mode)}</div>
      <div class="hbar-track"><div class="hbar-fill" style="width:${Math.max(1, pct(x.amount, modeMax))}%"></div></div>
      <div class="hbar-val">${money(x.amount)} <span class="t-muted">${pct(x.amount, modeTot)}%</span></div>
    </div>`).join('') : `<div class="list-empty">No payments yet this month</div>`;

  const healthDefs = [
    ['overdue', 'danger', 'Overdue', 'Behind on payments', "drill({standing:'overdue'})"],
    ['on_time', 'success', 'On time', 'Paying on schedule', "drill({standing:'ontime'})"],
    ['advance', 'primary', 'Advance', 'Paid ahead', "drill({standing:'advance'})"],
    ['closed', 'gray', 'Closed', 'Nothing left to collect', "drill({status:'closed'})"],
  ];
  const tot = cnt.total || 1;
  const health = `
    <div class="lh-bar big">${healthDefs.map(([k, cls, lbl]) => cnt[k] ? `<div class="lh-seg lh-${cls}" style="width:${(cnt[k] / tot) * 100}%" data-tip="${lbl}: ${cnt[k]} loan(s)"></div>` : '').join('')}</div>
    <div class="lh-legend">${healthDefs.map(([k, cls, lbl, sub, on]) => `
      <div class="lh-leg clickable" onclick="${on}"><span class="sdot sdot-${cls}"></span><b>${cnt[k]}</b> ${lbl} <span class="t-muted">· ${sub} · ${pct(cnt[k], tot)}%</span></div>`).join('')}</div>`;

  return `
    ${money1}
    ${compare}
    ${charts}
    <div class="two-col">
      <div class="card">
        <div class="card-header"><span class="card-title">💳 How customers paid — ${esc(d.this_month_label)}</span></div>
        <div class="pad">${modeHtml}</div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">❤️ Loan health — where your book stands</span></div>
        <div class="pad">${health}</div>
      </div>
    </div>
    <div class="mini-stats">
      <div class="mini-stat clickable" onclick="drillClosedThisMonth()"><b>${d.closed_this_month}</b> loan(s) fully paid this month</div>
      <div class="mini-stat"><b>${d.new_loans_month.count}</b> new loan(s) this month · ${money(d.new_loans_month.principal)}</div>
      <div class="mini-stat"><b>${money(m.net_month)}</b> net earnings this month <span class="t-muted">(interest + penalties − seizing)</span></div>
    </div>`;
}

// Single-series column chart (SVG). Bars ≤ 24px, rounded data-end, hairline
// baseline, 3 recessive gridlines, hover tooltip via data-tip on a wide hit area.
function columnChart(rows, key, tipFn, variant) {
  rows = rows || [];
  if (!rows.length) return `<div class="list-empty">No data yet</div>`;
  const W = 520, H = 220, padL = 56, padR = 8, padT = 12, padB = 30;
  const max = Math.max(1, ...rows.map(r => r[key] || 0));
  // Nice round top for the axis
  const raw = max / 3, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(v => v >= raw) || 10 * mag;
  const top = step * 3;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const band = plotW / rows.length;
  const bw = Math.min(24, band * 0.6);
  let grid = '';
  for (let i = 0; i <= 3; i++) {
    const v = top * i / 3, y = padT + plotH - (v / top) * plotH;
    grid += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" class="${i === 0 ? 'ax-base' : 'ax-grid'}"/>` +
            `<text x="${padL - 6}" y="${y + 4}" class="ax-label" text-anchor="end">${moneyShort(v)}</text>`;
  }
  const curIdx = rows.length - 1;
  const bars = rows.map((r, i) => {
    const v = r[key] || 0;
    const h = Math.max(v > 0 ? 2 : 0, (v / top) * plotH);
    const x = padL + band * i + (band - bw) / 2, y = padT + plotH - h;
    const rr = Math.min(4, h, bw / 2);
    const path = h > 0
      ? `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + bw - rr},${y} Q${x + bw},${y} ${x + bw},${y + rr} L${x + bw},${y + h} Z`
      : '';
    const lbl = (r.label || '').split(' ');
    const tip = esc(tipFn(r).join('<br>'));
    return `<g class="bar-g" data-tip="${tip}" data-tip-html="1">
      <rect x="${padL + band * i}" y="${padT}" width="${band}" height="${plotH}" class="bar-hit"/>
      ${path ? `<path d="${path}" class="bar ${variant === 'alt' ? 'bar-alt' : ''}"/>` : ''}
      <text x="${padL + band * i + band / 2}" y="${H - 14}" class="ax-label ${i === curIdx ? 'ax-cur' : ''}" text-anchor="middle">${esc(lbl[0] || '')}</text>
      <text x="${padL + band * i + band / 2}" y="${H - 2}" class="ax-label ax-year" text-anchor="middle">${i === 0 || lbl[0] === 'Jan' ? esc(lbl[1] || '') : ''}</text>
    </g>`;
  }).join('');
  return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" class="col-chart" role="img" aria-label="Column chart">${grid}${bars}</svg></div>`;
}

// ── Tab 3: Overdue & risk ───────────────────────────────────────
function dashRisk(d) {
  const o = d.overdue;
  const bucketCls = ['k-warn', 'k-orange', 'k-danger', 'k-dark'];
  const buckets = (o.buckets || []).map((b, i) => kpi({
    label: `⏱ ${b.label} overdue`, value: money(b.amount), cls: bucketCls[i] || '',
    sub: `${b.count} borrower${b.count !== 1 ? 's' : ''}`,
    onclick: `drillDays(${b.min}, ${b.max === null ? 'null' : b.max})`,
    tip: 'Grouped by "Days Overdue" — the same number shown on each borrower',
  })).join('');
  const bh = o.behind || {};
  const behind = `
    <div class="mini-stats">
      <div class="mini-stat"><b>${bh.one || 0}</b> behind by up to 1 EMI</div>
      <div class="mini-stat"><b>${bh.two || 0}</b> behind by up to 2 EMIs</div>
      <div class="mini-stat danger"><b>${bh.three_plus || 0}</b> behind by more than 2 EMIs</div>
      <div class="mini-stat clickable" onclick="drill({hasSeizing:true})"><b>${d.seized_count}</b> with seizing / recovery costs →</div>
    </div>`;

  const top = (o.top || []);
  const topRows = top.length ? top.map((s, i) => `
    <tr onclick="showDetail(${s.borrower_id})">
      <td class="t-muted">${i + 1}</td>
      <td><strong>${esc(s.name)}</strong> ${s.book_ref ? `<span class="book-ref-tag">${esc(s.book_ref)}</span>` : ''}<div class="cell-sub">${esc(s.address || '')}</div></td>
      <td>${esc(s.phone) || '—'}</td>
      <td class="num t-danger"><b>${money(s.overdue_amount)}</b></td>
      <td class="num">${s.days_overdue} days</td>
      <td class="num">${fmtInst(s.emis_behind)}</td>
      <td class="num">${money(s.remaining)}</td>
      <td class="action-cell">${remindBtn(s, 'overdue')}${payBtn(s)}</td>
    </tr>`).join('') : `<tr class="no-data"><td colspan="8">Nobody is overdue 🎉</td></tr>`;

  const pe = d.past_end || { count: 0, amount: 0, list: [] };
  const peHtml = pe.list.length ? pe.list.map(s => personRow(s,
      `<div class="prow-amt t-danger">${money(s.remaining)}</div><div class="prow-note">ended ${fmtDate(s.last_due_date)}</div>`,
      { remind: 'overdue', pay: true })).join('')
    : `<div class="list-empty">No loan is past its end date with money left 👍</div>`;
  const es = d.ending_soon || { count: 0, list: [] };
  const esHtml = es.list.length ? es.list.map(s => personRow(s,
      `<div class="prow-amt">${money(s.remaining)} left</div><div class="prow-note">ends ${fmtDate(s.last_due_date)}</div>`)).join('')
    : `<div class="list-empty">No loan ends in the next 30 days</div>`;
  const np = d.no_payment_yet || { count: 0, list: [] };
  const npHtml = np.list.length ? np.list.map(s => personRow(s,
      `<div class="prow-amt t-danger">${money(s.overdue_amount)}</div><div class="prow-note">${s.days_overdue} days</div>`,
      { remind: 'overdue', pay: true })).join('')
    : `<div class="list-empty">Every running loan has made at least one payment 👍</div>`;

  return `
    <div class="section-title-row"><h3 class="sec-title">⏱ How long money has been overdue</h3>
      <span class="sec-hint">Total overdue <b class="t-danger">${money(o.amount)}</b> from ${o.count} borrower(s) — click a box to see who</span></div>
    <div class="kpi-grid">${buckets}</div>
    ${behind}
    <div class="card">
      <div class="card-header"><span class="card-title">🔝 Biggest overdue amounts</span>
        <a class="link" onclick="gotoOverdue()">See all ${o.count} →</a></div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>#</th><th>Borrower</th><th>Phone</th><th class="num">Overdue</th><th class="num">Days</th><th class="num">EMIs behind</th><th class="num">Balance left</th><th></th></tr></thead>
        <tbody>${topRows}</tbody>
      </table></div>
    </div>
    <div class="list-grid three">
      ${listCard('🚨 Loan period over, money still due', 'lc-danger', pe.count, peHtml,
        pe.count ? `${money(pe.amount)} still owed · <a onclick="drill({periodOver:true, status:'active'})">See all →</a>` : '')}
      ${listCard('🏁 Loans ending in next 30 days', 'lc-warn', es.count, esHtml, '')}
      ${listCard('🚫 No payment made yet', 'lc-danger', np.count, npHtml, '')}
    </div>`;
}

// ── Tab 4: Showroom & area ──────────────────────────────────────
function dashGroups(d) {
  const kinds = [['showroom', '🏪 Showroom', d.by_showroom], ['place', '📍 Place / village', d.by_place], ['vehicle', '🏍 Vehicle type', d.by_vehicle]];
  const cur = kinds.find(k => k[0] === _dashGroup) || kinds[0];
  const rows = cur[2] || [];
  const empties = ['(No showroom)', '(No place)', '(Not entered)'];
  const tot = rows.reduce((a, r) => ({ loans: a.loans + r.loans, principal: a.principal + r.principal, collected: a.collected + r.collected,
    running: a.running + r.running, balance: a.balance + r.balance, oc: a.oc + r.overdue_count, oa: a.oa + r.overdue_amount }),
    { loans: 0, principal: 0, collected: 0, running: 0, balance: 0, oc: 0, oa: 0 });
  const body = rows.length ? rows.map(r => {
    const can = !empties.includes(r.name);
    const risk = pct(r.overdue_count, r.running);
    return `
    <tr ${can ? `onclick="drillGroup('${cur[0]}', this.dataset.name)" data-name="${esc(r.name)}" title="See these borrowers"` : 'class="no-click"'}>
      <td><strong>${esc(r.name)}</strong></td>
      <td class="num">${r.loans}</td>
      <td class="num">${money(r.principal)}</td>
      <td class="num">${money(r.collected)}</td>
      <td class="num">${r.running}</td>
      <td class="num">${money(r.balance)}</td>
      <td class="num ${r.overdue_count ? 't-danger' : ''}">${r.overdue_count ? `${r.overdue_count} · ${money(r.overdue_amount)}` : '—'}</td>
      <td class="num"><span class="risk-pill ${risk >= 50 ? 'r-high' : risk >= 25 ? 'r-mid' : 'r-low'}">${r.running ? risk + '%' : '—'}</span></td>
    </tr>`;
  }).join('') : `<tr class="no-data"><td colspan="8">No data</td></tr>`;

  return `
    <div class="seg">
      ${kinds.map(k => `<button class="seg-btn ${k[0] === cur[0] ? 'active' : ''}" onclick="_dashGroup='${k[0]}'; renderDashTab()">${k[1]}</button>`).join('')}
    </div>
    <div class="card">
      <div class="card-header"><span class="card-title">Business by ${cur[1].replace(/^\S+\s/, '').toLowerCase()}</span>
        <span class="sec-hint">Click a row to see those borrowers · "Risk" = share of running loans that are overdue</span></div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>${cur[1].replace(/^\S+\s/, '')}</th><th class="num">Loans</th><th class="num">Money lent</th><th class="num">Collected</th><th class="num">Running</th><th class="num">Balance left</th><th class="num">Overdue</th><th class="num">Risk</th></tr></thead>
        <tbody>${body}</tbody>
        <tfoot><tr><td>Total</td><td class="num">${tot.loans}</td><td class="num">${money(tot.principal)}</td><td class="num">${money(tot.collected)}</td><td class="num">${tot.running}</td><td class="num">${money(tot.balance)}</td><td class="num">${tot.oc ? `${tot.oc} · ${money(tot.oa)}` : '—'}</td><td class="num">${tot.running ? pct(tot.oc, tot.running) + '%' : '—'}</td></tr></tfoot>
      </table></div>
    </div>`;
}

// ── Hover tooltips for anything with data-tip ───────────────────
(function initTips() {
  let tipEl = null;
  function el() {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip hidden'; document.body.appendChild(tipEl); }
    return tipEl;
  }
  document.addEventListener('mouseover', e => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) { if (tipEl) tipEl.classList.add('hidden'); return; }
    const box = el();
    if (t.dataset.tipHtml) box.innerHTML = t.dataset.tip;   // already escaped when built
    else box.textContent = t.dataset.tip;
    box.classList.remove('hidden');
  });
  document.addEventListener('mousemove', e => {
    if (!tipEl || tipEl.classList.contains('hidden')) return;
    const pad = 14, w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let x = e.clientX + pad, y = e.clientY + pad;
    if (x + w > window.innerWidth - 8) x = e.clientX - w - pad;
    if (y + h > window.innerHeight - 8) y = e.clientY - h - pad;
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  });
  document.addEventListener('scroll', () => { if (tipEl) tipEl.classList.add('hidden'); }, true);
})();

// ── All Borrowers view ───────────────────────────────────────────
// One-click preset filters shown as chips above the table. Each one is just
// a starting set of filters — the full filter panel below still works on top.
const QUICK_CHIPS = [
  ['all',      'All',                 {}],
  ['running',  'Running',             { status: 'active' }],
  ['overdue',  '⚠ Overdue',           { standing: 'overdue' }],
  ['duetoday', '📅 Due today',        { due: 'today' }],
  ['week',     '⏰ Due in 7 days',    { due: 'd7' }],
  ['pastend',  '🚨 Period over',      { status: 'active', periodOver: true }],
  ['advance',  '⭐ Paid ahead',       { standing: 'advance' }],
  ['closed',   '✔ Closed',            { status: 'closed' }],
];
function chipFilters(key) {
  const c = QUICK_CHIPS.find(x => x[0] === key);
  return Object.assign(defaultFilters(), c ? c[2] : {});
}
function applyQuickChip(key) {
  filters = chipFilters(key);
  _filtersOpen = false;   // a one-click preset never needs the big panel
  renderBorrowers();
}
// Which chip (if any) exactly matches the current filters.
function activeChipKey() {
  const cur = JSON.stringify(filters);
  const hit = QUICK_CHIPS.find(([k]) => JSON.stringify(chipFilters(k)) === cur);
  return hit ? hit[0] : '';
}

async function renderBorrowers() {
  const my = _navSeq;
  loading(true);
  let summaries;
  try { summaries = await api('get_all_borrowers'); }
  finally { loading(false); }

  // Choices for the Place / Showroom / Vehicle-type filters come from values
  // already entered on borrowers. Non-critical — fall back to empty lists.
  let suggestions = {};
  try { suggestions = await api('get_suggestions'); } catch (_) {}
  if (staleNav(my)) return;
  _bCache = summaries; _bCacheAt = Date.now();

  const today = todayISO();
  // Chip counts use the very same filter predicate as the table.
  const savedF = filters, savedFS = fieldSearch;
  fieldSearch = emptyFieldSearch();
  const chipCounts = {};
  for (const [k] of QUICK_CHIPS) {
    filters = chipFilters(k);
    chipCounts[k] = summaries.filter(s => passesBorrowerFilter(s, today, '')).length;
  }
  filters = savedF; fieldSearch = savedFS;
  const activeChip = activeChipKey();
  const overdueSummaries = summaries.filter(s => s.is_overdue);
  const dueSoonCount = summaries.filter(s => {
    const d = daysUntilDue(s, today);
    return d !== null && d >= 0 && d <= 7;
  }).length;
  const totalOverdueAmt = overdueSummaries.reduce((sum, s) => sum + s.overdue_amount, 0);

  const view = document.getElementById('view');
  view.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">Borrowers</div>
        <div class="quick-stats">
          <span class="qstat danger">${overdueSummaries.length} overdue &nbsp;·&nbsp; ${money(totalOverdueAmt)}</span>
          <span class="qstat warning">${dueSoonCount} due this week</span>
          <span class="qstat muted">${summaries.filter(s=>!s.closed).length} active</span>
        </div>
        <div id="borrow-count" style="font-size:12px;color:var(--text-muted);margin-top:3px"></div>
      </div>
      <div class="header-actions">
        <button class="btn btn-outline" onclick="exportCSV()">⬇ Export CSV</button>
        <button class="btn btn-primary" onclick="navigate('add')">➕ New Loan</button>
      </div>
    </div>
    <div class="chip-row" aria-label="Quick filters">
      ${QUICK_CHIPS.map(([k, lbl]) => `
        <button class="qchip ${k === activeChip ? 'active' : ''} qchip-${k}" onclick="applyQuickChip('${k}')">
          ${lbl}<span class="qchip-n">${chipCounts[k]}</span></button>`).join('')}
    </div>
    <div class="search-row">
      <input class="search-input" id="borrow-search" type="text"
        placeholder="Search name, phone, vehicle, book, key / engine / chassis no…"
        title="Type a name, phone, vehicle no, book no, key no, engine no, chassis no or serial no. Keep adding words (father, guarantor, place, showroom) to narrow down — every word must match."
        value="${esc(searchQuery)}"
        oninput="filterBorrowers(this.value)" />
      <input class="search-input search-input-receipt" id="receipt-search" type="text"
        placeholder="🧾 Search receipt no…"
        value="${esc(receiptQuery)}"
        oninput="setReceiptQuery(this.value)" />
      ${searchQuery || receiptQuery || fieldSearchCount(fieldSearch) ? `<button class="btn btn-ghost btn-sm" onclick="clearBorrowerSearch()">✕ Clear search</button>` : ''}
      <button class="btn btn-outline btn-sm" onclick="exportBorrowersExcel()"
        title="Save the rows shown (or only the ticked ones) as an Excel (CSV) file in your Downloads folder">
        ⬇ Excel
      </button>
      <button id="pdf-export-btn" class="btn btn-outline btn-sm" onclick="exportBorrowersPDF()"
        title="Tick the rows you want to export only those. Tick none to export the whole filtered list.">
        📄 Export to PDF
      </button>
      <span id="selection-info" class="selection-info"></span>
    </div>
    ${renderFieldSearchPanel()}
    ${renderFilterPanel(suggestions)}
    <div id="receipt-match-slot"></div>
    <div class="card">
      <div class="table-wrap table-scroll-full">
        <table class="data-table">
          <thead>
            <tr>
              <th class="th-check"><input type="checkbox" id="select-all-rows" title="Select / clear all shown" onclick="toggleSelectAll(this.checked)"></th>
              <th class="th-sort" data-sort="book_ref" onclick="sortBorrowers('book_ref')">Book Ref<span class="sort-caret"></span></th>
              <th class="th-sort" data-sort="name" onclick="sortBorrowers('name')">Name<span class="sort-caret"></span></th>
              <th>Phone</th><th>Vehicle No</th>
              <th class="th-sort" data-sort="loan_date" onclick="sortBorrowers('loan_date')">Loan Date<span class="sort-caret"></span></th>
              <th class="th-sort" data-sort="loan_amount" onclick="sortBorrowers('loan_amount')">Principal<span class="sort-caret"></span></th>
              <th>Installments</th>
              <th class="th-sort" data-sort="overdue_amount" onclick="sortBorrowers('overdue_amount')">Overdue<span class="sort-caret"></span></th>
              <th class="th-sort" data-sort="status_label" onclick="sortBorrowers('status_label')">Status<span class="sort-caret"></span></th>
            </tr>
          </thead>
          <tbody id="borrow-tbody"></tbody>
        </table>
      </div>
    </div>
  `;

  window._allSummaries = summaries;
  _selectedIds = new Set();   // fresh selection each time the page is built
  filterBorrowers(searchQuery);
}

function clearBorrowerSearch() {
  searchQuery = ''; receiptQuery = '';
  fieldSearch = emptyFieldSearch();
  renderBorrowers();
}

// "🔎 Search by field" panel — same look and behaviour as the Filters panel.
function renderFieldSearchPanel() {
  if (fieldSearchCount(fieldSearch)) _fsOpen = true;   // never hide boxes that are in use
  const open = _fsOpen;
  return `
  <div class="filter-panel fs-panel ${open ? 'open' : 'collapsed'}" id="fs-panel">
    <div class="filter-panel-head">
      <button class="fp-toggle" onclick="toggleFieldSearch()" aria-expanded="${open}">
        <span class="fp-caret">${open ? '▾' : '▸'}</span> 🔎 Search by field
      </button>
      <span class="fp-active" id="fs-active-count"></span>
      <span class="muted-hint fs-hint">Separate boxes for name, phone, vehicle, book, key, engine, chassis, serial no…</span>
      <button class="btn btn-sm btn-outline fp-clear" onclick="clearFieldSearch()" title="Empty all the boxes below">✕ Clear boxes</button>
    </div>
    <div class="filter-body" ${open ? '' : 'style="display:none"'}>
      ${fieldSearchGrid(fieldSearch, 'fs-', 'setFieldSearch', null)}
    </div>
  </div>`;
}
function toggleFieldSearch() {
  _fsOpen = !_fsOpen;
  const panel = document.getElementById('fs-panel');
  if (!panel) return;
  const body = panel.querySelector('.filter-body');
  if (body) body.style.display = _fsOpen ? '' : 'none';
  const caret = panel.querySelector('.fp-caret');
  if (caret) caret.textContent = _fsOpen ? '▾' : '▸';
  const t = panel.querySelector('.fp-toggle');
  if (t) t.setAttribute('aria-expanded', _fsOpen);
  panel.classList.toggle('open', _fsOpen);
  panel.classList.toggle('collapsed', !_fsOpen);
  if (_fsOpen) { const first = document.getElementById('fs-name'); if (first) first.focus(); }
}
function setFieldSearch(key, value) {
  fieldSearch[key] = value;
  filterBorrowers(searchQuery);
}
function clearFieldSearch() {
  fieldSearch = emptyFieldSearch();
  document.querySelectorAll('#fs-panel .fs-input').forEach(el => { el.value = ''; });
  filterBorrowers(searchQuery);
}
function updateFieldSearchCount() {
  const el = document.getElementById('fs-active-count');
  if (!el) return;
  const n = fieldSearchCount(fieldSearch);
  el.textContent = n ? `${n} active` : '';
  el.classList.toggle('on', n > 0);
}

function setReceiptQuery(v) {
  receiptQuery = v;
  filterBorrowers(searchQuery);   // re-runs the filter + re-renders the match card
}

// Render the small card above the Borrowers table when the receipt search
// box has a value: shows the matched payment's full details, or "no match".
function renderReceiptMatchCard() {
  const slot = document.getElementById('receipt-match-slot');
  if (!slot) return;
  const q = (receiptQuery || '').trim();
  if (!q) { slot.innerHTML = ''; return; }
  const matches = findReceiptMatches();
  if (matches.length === 0) {
    slot.innerHTML = `
      <div class="receipt-match-card empty">
        <div class="rmc-icon">🔍</div>
        <div>No payment found with receipt <strong>${esc(q)}</strong>.</div>
      </div>`;
    return;
  }
  const head = matches.length === 1
    ? `<div class="rmc-header">🧾 Match found for <strong>${esc(q)}</strong></div>`
    : `<div class="rmc-header">🧾 ${matches.length} matches for <strong>${esc(q)}</strong></div>`;
  const rows = matches.map(m => {
    const p = m.payment;
    const modeBit = p.payment_mode ? modePill(p.payment_mode) : '';
    const notesBit = p.notes ? `<div class="rmc-notes">📝 ${esc(p.notes)}</div>` : '';
    return `
      <div class="rmc-row">
        <div class="rmc-main">
          <div class="rmc-line1">
            <span class="rmc-receipt">${esc(p.receipt_no)}</span>
            <span class="rmc-amount">${money(p.amount)}</span>
            <span class="rmc-date">${fmtDate(p.payment_date)}</span>
            ${modeBit}
          </div>
          <div class="rmc-line2">
            <strong>${esc(m.borrower_name) || '—'}</strong>
            ${m.book_ref ? `<span class="book-ref-tag">${esc(m.book_ref)}</span>` : ''}
          </div>
          ${notesBit}
        </div>
        <button class="btn btn-sm btn-outline" onclick="showDetail(${m.borrower_id})">View →</button>
      </div>`;
  }).join('');
  slot.innerHTML = `<div class="receipt-match-card">${head}${rows}</div>`;
}

// Pure predicate — true if a summary should be shown given current filter+search.
// Factored out so both the Borrowers list and the PDF export use the exact same logic.
function passesBorrowerFilter(s, today, q) {
  if (!passesFilterPanel(s, today)) return false;

  // ── Search by field: each filled box must match its own field ──
  if (!matchesFieldSearch(s, fieldSearch)) return false;

  // Normal search box: each typed word must match at least one field, so you
  // can start with the name and keep adding words (father / guarantor / place /
  // showroom) to narrow down when several borrowers share the same name.
  if (q) {
    const fields = searchFields(s).map(x => x[1]);
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const matched = terms.every(t => fields.some(f => hasWord(f, t)));
    if (!matched) return false;
  }
  // Dedicated receipt search box: check this borrower's receipts
  if (receiptQuery) {
    const lr = receiptQuery.toLowerCase();
    const receipts = s.receipts || [];
    const hit = receipts.some(p =>
      ((p && (p.receipt_no || p)) || '').toString().toLowerCase().includes(lr));
    if (!hit) return false;
  }
  return true;
}

// Just the Filters panel (also used by the Route List).
function passesFilterPanel(s, today) {
  const f = filters;

  // ── Status (lifecycle) ──
  if (f.status === 'active' && s.closed) return false;
  if (f.status === 'closed' && !s.closed) return false;

  // ── Standing ──
  if (f.standing === 'overdue' && !s.is_overdue) return false;
  if (f.standing === 'ontime'  && (s.closed || s.is_overdue || s.is_advance)) return false;
  if (f.standing === 'advance' && !s.is_advance) return false;

  // ── Overdue severity (implies overdue) ──
  if (f.overdue !== 'any') {
    if (!s.is_overdue) return false;
    if (f.overdue === 'd30' && s.days_overdue < 30) return false;
    if (f.overdue === 'd60' && s.days_overdue < 60) return false;
    if (f.overdue === 'd90' && s.days_overdue < 90) return false;
    if (f.overdue === 'a1k' && s.overdue_amount < 1000) return false;
    if (f.overdue === 'a5k' && s.overdue_amount < 5000) return false;
    if (f.overdue === 'custom') {
      const dMin = parseFloat(f.overdueDaysMin);
      if (!isNaN(dMin) && s.days_overdue < dMin) return false;
      const aMin = parseFloat(f.overdueAmtMin);
      if (!isNaN(aMin) && s.overdue_amount < aMin) return false;
    }
  }

  // ── Flags ──
  if (f.hasPenalty && !hasPenalty(s)) return false;
  if (f.periodOver && !periodOver(s)) return false;
  if (f.hasSeizing && !hasSeizing(s)) return false;

  // ── Due-date window ──
  if (f.due !== 'any') {
    // 0 = an installment falls due today; otherwise days to the next one.
    const daysUntil = daysUntilDue(s, today);
    if (daysUntil === null) return false;
    const nd = daysUntil === 0 ? today : nextDueDateFor(s);
    if (f.due === 'today'    && daysUntil !== 0) return false;
    if (f.due === 'tomorrow' && daysUntil !== 1) return false;
    if (f.due === 'd3'       && (daysUntil < 0 || daysUntil > 3)) return false;
    if (f.due === 'd7'       && (daysUntil < 0 || daysUntil > 7)) return false;
    if (f.due === 'within') {
      const n = parseFloat(f.dueWithin);
      if (!isNaN(n) && (daysUntil < 0 || daysUntil > n)) return false;
    }
    if (f.due === 'pick'     && f.pickDate && nd !== f.pickDate) return false;
  }

  // ── Category exact matches (case-insensitive) ──
  // (trimmed: the dropdown lists trimmed values, so "Tumkur " must match "Tumkur")
  const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
  if (f.place && !same(s.address, f.place)) return false;
  if (f.showroom && !same(s.showroom, f.showroom)) return false;
  if (f.vehicleType && !same(s.vehicle_type, f.vehicleType)) return false;

  // ── Loan amount range ──
  const amin = parseFloat(f.amountMin);
  if (!isNaN(amin) && s.loan_amount < amin) return false;
  const amax = parseFloat(f.amountMax);
  if (!isNaN(amax) && s.loan_amount > amax) return false;

  // ── Loan date range (ISO string compare is safe for yyyy-mm-dd) ──
  if (f.dateFrom && s.loan_date < f.dateFrom) return false;
  if (f.dateTo && s.loan_date > f.dateTo) return false;

  // ── Build-your-own custom conditions (all must match) ──
  for (const c of (f.custom || [])) {
    if (!matchesCustomCondition(s, c)) return false;
  }

  return true;
}

// Every text a search word can match, as [label, lower-case value]. The first
// group is shown in the table already; the rest (key / engine / chassis /
// serial no, extra phones) get a small "matched" hint under the name.
const SEARCH_EXTRA = [
  ['key_no', '🔑 Key'], ['engine_no', 'Engine'], ['chassis_no', 'Chassis'],
  ['serial_no', 'S.No'], ['phone2', 'Alt phone'], ['guarantor_phone', 'Guarantor ph'],
  ['guarantor_phone2', 'Guarantor ph'],
];
function searchFields(s) {
  const base = [s.name, s.phone, s.vehicle_no, s.book_ref,
                s.father_name, s.guarantor_name, s.address, s.showroom]
    .map(x => ['', (x || '').toString().toLowerCase()]);
  return base.concat(SEARCH_EXTRA.map(([k, lbl]) => [lbl, (s[k] || '').toString().toLowerCase()]));
}
// "🔑 Key: K5012" when a search word matched only a field that is not a
// column in the table, so the user can see WHY this borrower is listed.
function searchHint(s, q) {
  const terms = (q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length && !fieldSearchCount(fieldSearch)) return '';
  const base = searchFields(s).filter(x => !x[0]).map(x => x[1]);
  const hits = [];
  for (const t of terms) {
    if (base.some(f => hasWord(f, t))) continue;
    for (const [k, lbl] of SEARCH_EXTRA) {
      const v = (s[k] || '').toString();
      if (v && hasWord(v.toLowerCase(), t) && !hits.some(h => h[0] === lbl)) hits.push([lbl, v]);
    }
  }
  // Separate boxes for fields that are not columns in the table.
  const boxHints = [['key', 'key_no', '🔑 Key'], ['engine', 'engine_no', 'Engine'],
                    ['chassis', 'chassis_no', 'Chassis'], ['serial', 'serial_no', 'S.No']];
  for (const [box, k, lbl] of boxHints) {
    if ((fieldSearch[box] || '').trim() && s[k] && !hits.some(h => h[0] === lbl)) hits.push([lbl, s[k]]);
  }
  if ((fieldSearch.phone || '').trim() && s.phone2 &&
      _fsNorm(s.phone2).includes(_fsNorm(fieldSearch.phone)) && !_fsNorm(s.phone).includes(_fsNorm(fieldSearch.phone)) &&
      !hits.some(h => h[0] === 'Alt phone')) hits.push(['Alt phone', s.phone2]);
  return hits.map(([lbl, v]) => `<div class="search-hit">${esc(lbl)}: <b>${esc(v)}</b></div>`).join('');
}

// Find every payment whose receipt matches the current receipt query, across
// all loaded summaries. Used to render the small "matched receipt" card above
// the Borrowers table.
function findReceiptMatches() {
  const lr = (receiptQuery || '').trim().toLowerCase();
  if (!lr) return [];
  const out = [];
  for (const s of (window._allSummaries || [])) {
    for (const p of (s.receipts || [])) {
      const rno = (p && (p.receipt_no || p)) || '';
      if (rno.toString().toLowerCase().includes(lr)) {
        out.push({
          payment: typeof p === 'object' ? p : { receipt_no: rno },
          borrower_id: s.borrower_id,
          borrower_name: s.name,
          book_ref: s.book_ref,
        });
      }
    }
  }
  return out;
}

// Human-readable summary of every active filter — used as the PDF heading and
// as the "n active" hint in the panel. Returns 'All Borrowers' when nothing set.
function activeFilterParts() {
  const f = filters;
  const parts = [];
  if (f.status === 'active') parts.push('Active only');
  else if (f.status === 'closed') parts.push('Closed only');
  if (f.standing === 'overdue') parts.push('Overdue');
  else if (f.standing === 'ontime') parts.push('On time');
  else if (f.standing === 'advance') parts.push('Advance');
  const odMap = { d30: 'Overdue ≥30d', d60: 'Overdue ≥60d', d90: 'Overdue ≥90d',
                  a1k: 'Overdue >₹1,000', a5k: 'Overdue >₹5,000' };
  if (odMap[f.overdue]) parts.push(odMap[f.overdue]);
  else if (f.overdue === 'custom') {
    const bits = [];
    if (f.overdueDaysMin) bits.push(`≥${f.overdueDaysMin}d`);
    if (f.overdueAmtMin) bits.push(`≥₹${f.overdueAmtMin}`);
    parts.push(bits.length ? 'Overdue ' + bits.join(' & ') : 'Overdue (custom)');
  }
  if (f.hasPenalty) parts.push('Has penalty');
  if (f.periodOver) parts.push('Period over');
  if (f.hasSeizing) parts.push('Has seizing');
  const dueMap = { today: 'Due today', tomorrow: 'Due tomorrow', d3: 'Due in 3 days',
                   d7: 'Due in 7 days' };
  if (dueMap[f.due]) parts.push(dueMap[f.due]);
  else if (f.due === 'within') parts.push(`Due within ${f.dueWithin || '—'} days`);
  else if (f.due === 'pick') parts.push(`Due on ${f.pickDate ? fmtDate(f.pickDate) : '—'}`);
  if (f.place) parts.push(`Place: ${f.place}`);
  if (f.showroom) parts.push(`Showroom: ${f.showroom}`);
  if (f.vehicleType) parts.push(`Vehicle: ${f.vehicleType}`);
  if (f.amountMin || f.amountMax)
    parts.push(`Amount ${f.amountMin || '0'}–${f.amountMax || '∞'}`);
  if (f.dateFrom || f.dateTo)
    parts.push(`Loan date ${f.dateFrom ? fmtDate(f.dateFrom) : '…'}–${f.dateTo ? fmtDate(f.dateTo) : '…'}`);
  for (const c of (f.custom || [])) {
    if (!c || !c.field || c.value === '' || c.value == null) continue;
    const meta = CUSTOM_FIELDS.find(m => m.key === c.field);
    const opLabel = (CUSTOM_OPS[meta ? meta.type : 'text'].find(o => o[0] === c.op) || ['', c.op])[1];
    parts.push(`${meta ? meta.label : c.field} ${opLabel} ${c.value}`);
  }
  return parts;
}

function currentFilterLabel() {
  const parts = activeFilterParts();
  let label = parts.length ? parts.join(' · ') : 'All Borrowers (Active + Closed)';
  if (searchQuery) label += ` · search: "${searchQuery}"`;
  const fsp = fieldSearchParts(fieldSearch);
  if (fsp.length) label += ' · ' + fsp.join(' · ');
  return label;
}

function filterBorrowers(q) {
  if (currentView === 'route') { drawRouteResults(); return; }   // panel is shared
  searchQuery = q;
  renderReceiptMatchCard();   // update the inline card whenever search changes
  const summaries = window._allSummaries || [];
  const tbody = document.getElementById('borrow-tbody');
  if (!tbody) return;
  if (!_thumbs) loadThumbs().then(() => filterBorrowers(searchQuery)).catch(() => {});
  const today = todayISO();

  const rows = summaries.filter(s => passesBorrowerFilter(s, today, q));

  // Optional column sort (default order = server's overdue-first grouping).
  if (_sortKey) {
    const k = _sortKey, dir = _sortDir;
    rows.sort((a, b) => {
      let va = a[k], vb = b[k];
      if (k === 'name' || k === 'status_label' || k === 'book_ref' || k === 'loan_date') {
        va = (va || '').toString().toLowerCase();
        vb = (vb || '').toString().toLowerCase();
        return va < vb ? -dir : va > vb ? dir : 0;
      }
      return ((parseFloat(va) || 0) - (parseFloat(vb) || 0)) * dir;
    });
  }

  // Totals of exactly what is shown (handy for "how much is out with showroom X").
  const tot = f => rows.reduce((t, s) => t + (f(s) || 0), 0);
  document.getElementById('borrow-count').innerHTML =
    `Showing ${rows.length} of ${summaries.length} borrowers` +
    `<span class="tb-sep">·</span>Principal <b>${money(tot(s => s.loan_amount))}</b>` +
    `<span class="tb-sep">·</span>Paid <b>${money(tot(s => s.total_paid))}</b>` +
    `<span class="tb-sep">·</span>Remaining <b>${money(tot(s => s.closed ? 0 : s.remaining))}</b>` +
    `<span class="tb-sep">·</span>Overdue <b style="color:var(--danger)">${money(tot(s => s.is_overdue ? s.overdue_amount : 0))}</b>`;
  // Keep the quick-filter chips in step with the filter panel.
  const ak = activeChipKey();
  document.querySelectorAll('.qchip').forEach(el =>
    el.classList.toggle('active', !!ak && el.classList.contains('qchip-' + ak)));
  updateActiveFilterCount();
  updateFieldSearchCount();
  updateSortCarets();
  updateSelectAllState(rows);
  updateSelectionUI();

  tbody.innerHTML = '';
  if (rows.length === 0) {
    tbody.innerHTML = `<tr class="no-data"><td colspan="10">No borrowers found.</td></tr>`;
    return;
  }
  rows.forEach(s => {
    const rowCls = s.closed ? 'row-closed' : s.is_overdue ? 'row-overdue' : s.is_advance ? 'row-advance' : '';
    const overdueTd = s.is_overdue
      ? `<span style="color:var(--danger);font-weight:600">${money(s.overdue_amount)}</span>`
      : '—';
    const bookRefTd = s.book_ref
      ? `<span class="book-ref-tag">${esc(s.book_ref)}</span>`
      : '<span style="color:var(--text-muted);font-size:12px">—</span>';
    const tr = document.createElement('tr');
    tr.className = rowCls;
    const checked = _selectedIds.has(s.borrower_id) ? 'checked' : '';
    tr.innerHTML = `
      <td class="td-check"><input type="checkbox" class="row-check" ${checked}
        onclick="event.stopPropagation(); toggleRowSelect(${s.borrower_id}, this.checked)"></td>
      <td>${bookRefTd}</td>
      <td><div class="ph-name">${thumbHtml(s)}<div><strong>${esc(s.name)}</strong>${searchHint(s, q)}</div></div></td>
      <td>${esc(s.phone) || '—'}</td>
      <td><code style="font-size:12px">${esc(s.vehicle_no) || '—'}</code></td>
      <td>${fmtDate(s.loan_date)}</td>
      <td>${money(s.loan_amount)}</td>
      <td>${installmentText(s)}</td>
      <td>${overdueTd}</td>
      <td>${badge(s.status_label)}</td>
    `;
    tr.style.cursor = 'pointer';
    tr.onclick = () => showDetail(s.borrower_id);
    tbody.appendChild(tr);
  });
}

// Save exactly the rows on screen (or the ticked ones) as a CSV for Excel.
async function exportBorrowersExcel() {
  const all = window._allSummaries || [];
  const today = todayISO();
  const rows = _selectedIds.size > 0
    ? all.filter(s => _selectedIds.has(s.borrower_id))
    : all.filter(s => passesBorrowerFilter(s, today, searchQuery));
  if (!rows.length) { toast('No borrowers to export.', 'error'); return; }
  const headers = ['Book No', 'Name', 'Father', 'Phone', 'Alt Phone', 'Place', 'Showroom', 'Vehicle Type',
    'Vehicle No', 'Key No', 'Engine No', 'Chassis No', 'Serial No', 'Loan Date', 'Principal',
    'Interest % / yr', 'Months', 'EMI', 'Total Payable', 'Paid', 'Remaining', 'Overdue', 'Days Overdue',
    'Next Due', 'Last Payment', 'Penalties', 'Seizing', 'Status'];
  const data = rows.map(s => {
    const du = daysUntilDue(s, today);
    return [s.book_ref, s.name, s.father_name, s.phone, s.phone2, s.address, s.showroom, s.vehicle_type,
      s.vehicle_no, s.key_no, s.engine_no, s.chassis_no, s.serial_no, fmtDate(s.loan_date),
      Math.round(s.loan_amount), s.interest_rate, s.period_months, Math.round(s.installment_amount),
      Math.round(s.total_payable), Math.round(s.total_paid), Math.round(s.remaining),
      Math.round(s.is_overdue ? s.overdue_amount : 0), s.is_overdue ? s.days_overdue : 0,
      du === null ? '' : du === 0 ? fmtDate(today) : fmtDate(nextDueDateFor(s)),
      fmtDate(s.last_payment_date), Math.round(s.total_penalties), Math.round(s.total_seizings || 0),
      s.status_label];
  });
  loading(true);
  let r;
  try { r = await api('export_rows_csv', 'borrowers', headers, data); }
  catch (_) { return; }
  finally { loading(false); }
  if (r && r.success) toast(`Saved ${r.count} borrower(s) → ${r.path}`, 'success');
  else toast('Export failed: ' + (r && r.error || 'unknown'), 'error');
}

// ── Row selection (for selective PDF export) ─────────────────────
function _shownRows() {
  const summaries = window._allSummaries || [];
  const today = todayISO();
  return summaries.filter(s => passesBorrowerFilter(s, today, searchQuery));
}

function toggleRowSelect(id, checked) {
  if (checked) _selectedIds.add(id); else _selectedIds.delete(id);
  updateSelectAllState(_shownRows());
  updateSelectionUI();
}

function toggleSelectAll(checked) {
  _shownRows().forEach(s => {
    if (checked) _selectedIds.add(s.borrower_id); else _selectedIds.delete(s.borrower_id);
  });
  document.querySelectorAll('#borrow-tbody .row-check').forEach(cb => { cb.checked = checked; });
  const sa = document.getElementById('select-all-rows');
  if (sa) sa.indeterminate = false;
  updateSelectionUI();
}

function clearSelection() {
  _selectedIds.clear();
  document.querySelectorAll('#borrow-tbody .row-check').forEach(cb => { cb.checked = false; });
  const sa = document.getElementById('select-all-rows');
  if (sa) { sa.checked = false; sa.indeterminate = false; }
  updateSelectionUI();
}

// Tri-state header checkbox: checked if all shown are selected, dash if some.
function updateSelectAllState(shownRows) {
  const sa = document.getElementById('select-all-rows');
  if (!sa) return;
  const shown = shownRows || [];
  const allSel = shown.length > 0 && shown.every(s => _selectedIds.has(s.borrower_id));
  sa.checked = allSel;
  sa.indeterminate = !allSel && shown.some(s => _selectedIds.has(s.borrower_id));
}

function updateSelectionUI() {
  const n = _selectedIds.size;
  const info = document.getElementById('selection-info');
  if (info) info.innerHTML = n > 0
    ? `<b>${n}</b> selected · <a class="sel-clear" onclick="clearSelection()">clear</a>`
    : '';
  const btn = document.getElementById('pdf-export-btn');
  if (btn) btn.textContent = n > 0 ? `📄 Export ${n} to PDF` : '📄 Export to PDF';
}

// ── Filter panel: rendering ──────────────────────────────────────
function optionList(values, selected) {
  const opts = ['<option value="">— Any —</option>'];
  for (const v of (values || [])) {
    opts.push(`<option value="${esc(v)}" ${selected === v ? 'selected' : ''}>${esc(v)}</option>`);
  }
  return opts.join('');
}

function renderFilterPanel(sug) {
  sug = sug || {};
  const f = filters;
  const sel = (cur, val) => cur === val ? 'selected' : '';
  // Open the panel automatically if any filter is already active, otherwise
  // keep it collapsed so the table isn't pushed down by the big panel.
  // A plain quick-chip preset keeps it closed (the chip already shows it).
  if (activeFilterParts().length > 0 && !activeChipKey()) _filtersOpen = true;
  const open = _filtersOpen;
  // The Route List has its own buttons for these, so they are not shown twice.
  const route = currentView === 'route';
  const notRoute = route ? 'hidden' : '';
  return `
  <div class="filter-panel ${open ? 'open' : 'collapsed'}" id="filter-panel">
    <div class="filter-panel-head">
      <button class="fp-toggle" onclick="toggleFilters()" aria-expanded="${open}">
        <span class="fp-caret">${open ? '▾' : '▸'}</span> 🔧 ${route ? 'More filters' : 'Filters'}
      </button>
      <span class="fp-active" id="fp-active-count"></span>
      <button class="btn btn-sm btn-outline fp-clear ${notRoute}" onclick="clearAllFilters()">✕ Clear all</button>
    </div>
    <div class="filter-body" ${open ? '' : 'style="display:none"'}>
    <div class="filter-grid">
      <div class="filter-field ${notRoute}">
        <label>Status</label>
        <select class="filter-select" onchange="setFilter('status', this.value)">
          <option value="everything" ${sel(f.status,'everything')}>Active + Closed</option>
          <option value="active" ${sel(f.status,'active')}>Active only</option>
          <option value="closed" ${sel(f.status,'closed')}>Closed only</option>
        </select>
      </div>
      <div class="filter-field ${notRoute}">
        <label>Standing</label>
        <select class="filter-select" onchange="setFilter('standing', this.value)">
          <option value="any" ${sel(f.standing,'any')}>Any</option>
          <option value="overdue" ${sel(f.standing,'overdue')}>Overdue</option>
          <option value="ontime" ${sel(f.standing,'ontime')}>On time</option>
          <option value="advance" ${sel(f.standing,'advance')}>Advance (paid ahead)</option>
        </select>
      </div>
      <div class="filter-field">
        <label>${route ? 'Overdue amount' : 'Overdue severity'}</label>
        <select class="filter-select" onchange="setFilterOverdue(this.value)">
          <option value="any" ${sel(f.overdue,'any')}>Any</option>
          ${route ? '' : `<option value="d30" ${sel(f.overdue,'d30')}>≥ 30 days</option>
          <option value="d60" ${sel(f.overdue,'d60')}>≥ 60 days</option>
          <option value="d90" ${sel(f.overdue,'d90')}>≥ 90 days</option>`}
          <option value="a1k" ${sel(f.overdue,'a1k')}>over ₹1,000</option>
          <option value="a5k" ${sel(f.overdue,'a5k')}>over ₹5,000</option>
          <option value="custom" ${sel(f.overdue,'custom')}>Custom…</option>
        </select>
        <div class="filter-range" id="overdue-custom"
          style="margin-top:6px;${f.overdue !== 'custom' ? 'display:none' : ''}">
          <input type="number" class="form-control" placeholder="≥ days" min="0"
            value="${esc(f.overdueDaysMin)}" oninput="setFilter('overdueDaysMin', this.value)" />
          <span class="range-dash">&</span>
          <input type="number" class="form-control" placeholder="≥ ₹" min="0"
            value="${esc(f.overdueAmtMin)}" oninput="setFilter('overdueAmtMin', this.value)" />
        </div>
      </div>
      <div class="filter-field">
        <label>Due date</label>
        <select class="filter-select" onchange="setFilterDue(this.value)">
          <option value="any" ${sel(f.due,'any')}>Any</option>
          <option value="today" ${sel(f.due,'today')}>Due today</option>
          <option value="tomorrow" ${sel(f.due,'tomorrow')}>Due tomorrow</option>
          <option value="d3" ${sel(f.due,'d3')}>Due in 3 days</option>
          ${route ? '' : `<option value="d7" ${sel(f.due,'d7')}>Due in 7 days</option>`}
          <option value="within" ${sel(f.due,'within')}>Due within N days…</option>
          <option value="pick" ${sel(f.due,'pick')}>Due on date…</option>
        </select>
        <input type="number" id="filter-due-within" class="form-control" placeholder="within N days" min="0"
          value="${esc(f.dueWithin)}"
          style="margin-top:6px;${f.due !== 'within' ? 'display:none' : ''}"
          oninput="setFilter('dueWithin', this.value)" />
        <input type="text" id="filter-pick-date" class="form-control" placeholder="dd-mm-yy"
          maxlength="10" value="${esc(fmtDate(f.pickDate))}"
          style="margin-top:6px;${f.due !== 'pick' ? 'display:none' : ''}"
          onchange="setFilterPickDate(this.value)" />
      </div>
      <div class="filter-field ${notRoute}">
        <label>Place / address</label>
        <select class="filter-select" onchange="setFilter('place', this.value)">
          ${optionList(sug.address, f.place)}
        </select>
      </div>
      <div class="filter-field">
        <label>Showroom</label>
        <select class="filter-select" onchange="setFilter('showroom', this.value)">
          ${optionList(sug.showroom, f.showroom)}
        </select>
      </div>
      <div class="filter-field">
        <label>Vehicle type</label>
        <select class="filter-select" onchange="setFilter('vehicleType', this.value)">
          ${optionList(sug.vehicle_type, f.vehicleType)}
        </select>
      </div>
      <div class="filter-field">
        <label>Loan amount (₹)</label>
        <div class="filter-range">
          <input type="number" class="form-control" placeholder="min" min="0" value="${esc(f.amountMin)}"
            oninput="setFilter('amountMin', this.value)" />
          <span class="range-dash">–</span>
          <input type="number" class="form-control" placeholder="max" min="0" value="${esc(f.amountMax)}"
            oninput="setFilter('amountMax', this.value)" />
        </div>
      </div>
      <div class="filter-field">
        <label>Loan date</label>
        <div class="filter-range">
          <input type="text" class="form-control" placeholder="from dd-mm-yy" maxlength="10"
            value="${esc(fmtDate(f.dateFrom))}" onchange="setFilterDate('dateFrom', this.value)" />
          <span class="range-dash">–</span>
          <input type="text" class="form-control" placeholder="to dd-mm-yy" maxlength="10"
            value="${esc(fmtDate(f.dateTo))}" onchange="setFilterDate('dateTo', this.value)" />
        </div>
      </div>
      <div class="filter-field">
        <label>Flags</label>
        <div class="filter-checks">
          <label class="filter-label"><input type="checkbox" ${f.hasPenalty ? 'checked' : ''}
            onchange="toggleFilterFlag('hasPenalty', this.checked)" /> Has penalty</label>
          <label class="filter-label ${notRoute}"><input type="checkbox" ${f.periodOver ? 'checked' : ''}
            onchange="toggleFilterFlag('periodOver', this.checked)" /> Period over</label>
          <label class="filter-label"><input type="checkbox" ${f.hasSeizing ? 'checked' : ''}
            onchange="toggleFilterFlag('hasSeizing', this.checked)" /> Has seizing</label>
        </div>
      </div>
    </div>
    <div class="filter-custom">
      <div class="fc-head">
        <span class="fc-title">Custom conditions <span class="muted-hint">(build your own — all must match)</span></span>
        <button class="btn btn-sm btn-outline" onclick="addCustomRow()">➕ Add condition</button>
      </div>
      <div id="custom-conditions">${renderCustomConditions()}</div>
    </div>
    </div>
  </div>`;
}

// Collapse / expand the Borrowers filter panel.
function toggleFilters() {
  _filtersOpen = !_filtersOpen;
  const panel = document.getElementById('filter-panel');
  if (!panel) return;
  const body = panel.querySelector('.filter-body');
  const caret = panel.querySelector('.fp-caret');
  const toggle = panel.querySelector('.fp-toggle');
  if (body) body.style.display = _filtersOpen ? '' : 'none';
  if (caret) caret.textContent = _filtersOpen ? '▾' : '▸';
  if (toggle) toggle.setAttribute('aria-expanded', _filtersOpen);
  panel.classList.toggle('open', _filtersOpen);
  panel.classList.toggle('collapsed', !_filtersOpen);
}

// Sort the Borrowers table by a column; clicking the same column flips order.
function sortBorrowers(key) {
  if (_sortKey === key) _sortDir = -_sortDir;
  else { _sortKey = key; _sortDir = 1; }
  filterBorrowers(searchQuery);
}

function updateSortCarets() {
  document.querySelectorAll('th.th-sort').forEach(th => {
    const c = th.querySelector('.sort-caret');
    if (!c) return;
    c.textContent = (th.dataset.sort === _sortKey) ? (_sortDir > 0 ? ' ▲' : ' ▼') : '';
  });
}

// HTML for the build-your-own custom-condition rows.
function renderCustomConditions() {
  if (!filters.custom.length) {
    return '<div class="fc-empty">No custom conditions. Click “Add condition” to filter on any field (e.g. Days overdue &gt; 45, Place is exactly Pavagada).</div>';
  }
  return filters.custom.map((c, i) => {
    const meta = CUSTOM_FIELDS.find(m => m.key === c.field) || CUSTOM_FIELDS[0];
    const fieldSel = CUSTOM_FIELDS.map(m =>
      `<option value="${m.key}" ${m.key === c.field ? 'selected' : ''}>${esc(m.label)}</option>`).join('');
    const opSel = (CUSTOM_OPS[meta.type] || CUSTOM_OPS.text).map(o =>
      `<option value="${o[0]}" ${o[0] === c.op ? 'selected' : ''}>${esc(o[1])}</option>`).join('');
    let valInput;
    if (meta.type === 'enum') {
      const opts = (meta.options || []).map(o =>
        `<option value="${esc(o)}" ${o === c.value ? 'selected' : ''}>${esc(o)}</option>`).join('');
      valInput = `<select class="filter-select cc-value" onchange="setCustom(${i}, 'value', this.value)">
        <option value="">— pick —</option>${opts}</select>`;
    } else {
      const ph = meta.type === 'date' ? 'dd-mm-yy' : (meta.type === 'number' ? 'value' : 'text');
      valInput = `<input type="text" class="form-control cc-value" placeholder="${ph}"
        value="${esc(c.value)}" oninput="setCustom(${i}, 'value', this.value)" />`;
    }
    return `
      <div class="cc-row">
        <select class="filter-select cc-field" onchange="changeCustomField(${i}, this.value)">${fieldSel}</select>
        <select class="filter-select cc-op" onchange="setCustom(${i}, 'op', this.value)">${opSel}</select>
        ${valInput}
        <button class="btn btn-sm btn-outline cc-del" title="Remove this condition"
          onclick="removeCustomRow(${i})">✕</button>
      </div>`;
  }).join('');
}

// True if a single custom condition matches a summary. Empty value = ignored.
function matchesCustomCondition(s, c) {
  if (!c || !c.field || c.value === '' || c.value == null) return true;
  const meta = CUSTOM_FIELDS.find(m => m.key === c.field);
  if (!meta) return true;
  if (meta.type === 'number') {
    const fieldVal = parseFloat(s[c.field]) || 0;
    const v = parseFloat(c.value);
    if (isNaN(v)) return true;
    switch (c.op) {
      case 'gt':  return fieldVal >  v;
      case 'gte': return fieldVal >= v;
      case 'lt':  return fieldVal <  v;
      case 'lte': return fieldVal <= v;
      case 'eq':  return Math.round(fieldVal) === Math.round(v);
      case 'neq': return Math.round(fieldVal) !== Math.round(v);
      default:    return true;
    }
  }
  if (meta.type === 'date') {
    const iso = parseUserDate(c.value);
    if (!iso) return true;                 // not a valid date yet — don't filter
    const fieldVal = s[c.field] || '';
    if (!fieldVal) return false;
    switch (c.op) {
      case 'on':     return fieldVal === iso;
      case 'before': return fieldVal <  iso;
      case 'after':  return fieldVal >  iso;
      default:       return true;
    }
  }
  if (meta.type === 'enum') {
    const fieldVal = s.status_label || '';
    return c.op === 'neq' ? fieldVal !== c.value : fieldVal === c.value;
  }
  // text
  const fieldVal = (s[c.field] || '').toString().toLowerCase();
  const v = c.value.toString().toLowerCase();
  switch (c.op) {
    case 'not_contains': return !fieldVal.includes(v);
    case 'equals':       return fieldVal === v;
    default:             return fieldVal.includes(v);
  }
}

// ── Filter panel: state handlers ─────────────────────────────────
function setFilter(key, value) {
  filters[key] = value;
  filterBorrowers(searchQuery);
}

function setFilterDue(value) {
  filters.due = value;
  const pick = document.getElementById('filter-pick-date');
  const within = document.getElementById('filter-due-within');
  if (pick) pick.style.display = value === 'pick' ? '' : 'none';
  if (within) within.style.display = value === 'within' ? '' : 'none';
  filterBorrowers(searchQuery);
}

// Overdue severity: reveal the custom day/amount thresholds when "Custom…" picked.
function setFilterOverdue(value) {
  filters.overdue = value;
  const box = document.getElementById('overdue-custom');
  if (box) box.style.display = value === 'custom' ? '' : 'none';
  filterBorrowers(searchQuery);
}

function setFilterPickDate(val) {
  const iso = parseUserDate(val);
  filters.pickDate = iso || '';
  if (val && !iso) toast('Invalid date. Use dd-mm-yy.', 'error');
  filterBorrowers(searchQuery);
}

function setFilterDate(key, val) {
  const iso = parseUserDate(val);
  filters[key] = iso || '';
  if (val && !iso) toast('Invalid date. Use dd-mm-yy.', 'error');
  filterBorrowers(searchQuery);
}

function toggleFilterFlag(key, checked) {
  filters[key] = !!checked;
  filterBorrowers(searchQuery);
}

function addCustomRow() {
  filters.custom.push({ field: CUSTOM_FIELDS[0].key, op: CUSTOM_OPS.text[0][0], value: '' });
  refreshCustomConditions();
  filterBorrowers(searchQuery);
}

function removeCustomRow(i) {
  filters.custom.splice(i, 1);
  refreshCustomConditions();
  filterBorrowers(searchQuery);
}

// Changing the field also resets the operator to the first valid one for the
// new field type (a number op makes no sense on a text field, etc.).
function changeCustomField(i, fieldKey) {
  const meta = CUSTOM_FIELDS.find(m => m.key === fieldKey) || CUSTOM_FIELDS[0];
  filters.custom[i].field = fieldKey;
  filters.custom[i].op = (CUSTOM_OPS[meta.type] || CUSTOM_OPS.text)[0][0];
  refreshCustomConditions();   // op list + value input depend on the field type
  filterBorrowers(searchQuery);
}

function setCustom(i, prop, value) {
  if (!filters.custom[i]) return;
  filters.custom[i][prop] = value;
  filterBorrowers(searchQuery);
}

function refreshCustomConditions() {
  const box = document.getElementById('custom-conditions');
  if (box) box.innerHTML = renderCustomConditions();
}

function clearAllFilters() {
  filters = defaultFilters();
  renderBorrowers();   // rebuild the whole panel back to defaults
}

// Show "(n active)" next to the panel title.
function updateActiveFilterCount() {
  const el = document.getElementById('fp-active-count');
  if (!el) return;
  const n = activeFilterParts().length;
  el.textContent = n ? `${n} active` : '';
  el.classList.toggle('on', n > 0);
}

// ── PDF export of the currently-filtered borrowers list ──────────
// Opens a new window with a dense print-styled report and auto-prints it.
// User picks "Save as PDF" in the Edge print dialog (default option on Windows).
async function exportBorrowersPDF() {
  const summaries = window._allSummaries || [];
  if (summaries.length === 0) {
    toast('Borrowers list not loaded yet. Open the Borrowers page first.', 'error');
    return;
  }
  const today = todayISO();
  // If any rows are ticked, export exactly those; otherwise the whole filtered list.
  const useSel = _selectedIds.size > 0;
  const targets = useSel
    ? summaries.filter(s => _selectedIds.has(s.borrower_id))
    : summaries.filter(s => passesBorrowerFilter(s, today, searchQuery));
  if (targets.length === 0) {
    toast('No borrowers to export.', 'error');
    return;
  }
  const label = useSel
    ? `${targets.length} selected borrower${targets.length !== 1 ? 's' : ''}`
    : currentFilterLabel();
  await printBorrowers(async () => {
    await loadVillages(targets.map(s => s.address));
    return printData(targets.map(s => s.borrower_id));
  }, data => buildBorrowersPdfHtml(data, label, data.length, 'name'));
}

// Opens the print window at once: a browser only allows that right after a click,
// and collecting the details and photos can take longer. null = blocked.
function openPrint() {
  const win = window.open('', '_blank', 'width=1100,height=800');
  if (!win) { toast('Pop-up blocked. Allow pop-ups for this app and try again.', 'error'); return null; }
  win.document.write('<title>Preparing…</title><p style="font:16px \'Segoe UI\',Arial;padding:40px;color:#555">Preparing the pages. Please wait…</p>');
  return win;
}

// Prints { success, data } from getData() through html(data). Closing the window
// while it is being prepared cancels it.
async function printBorrowers(getData, html) {
  const win = openPrint();
  if (!win) return;
  loading(true);
  let r = null;
  try { r = await getData(); }
  catch (_) { win.close(); return; }           // the message is on screen already
  finally { loading(false); }
  if (win.closed) return;
  if (!r.success || !r.data.length) { win.close(); showApiError(r, 'nothing to print'); return; }
  win.document.open();
  win.document.write(html(r.data));
  win.document.close();
}

// Build the full HTML document (with embedded CSS + auto-print script) for the
// PDF window. Landscape A4, compact per-borrower cards including every key field
// + full payments / penalties / seizings tables. Auto-fires window.print() once
// the document is loaded so Edge's "Save as PDF" dialog appears immediately.
// byVillage: 'name' = one block per village A–Z, 'route' = villages in the order
// they first appear in items, not given = no village blocks (single statement).
function buildBorrowersPdfHtml(items, filterLabel, count, byVillage) {
  const todayStr = fmtDate(todayISO());
  const card = (it, i) => borrowerPdfCard(it, i + 1);
  let cards = '';
  if (byVillage) {
    const places = rtPlaces(), by = new Map();
    items.forEach(it => {
      const k = rtPlaceOf(it.borrower.address, places);
      if (!by.has(k)) by.set(k, { key: k, name: places.get(k) || 'Village not known', items: [] });
      by.get(k).items.push(it);
    });
    const groups = [...by.values()];
    if (byVillage === 'name') groups.sort((a, b) => !a.key - !b.key || a.name.localeCompare(b.name));
    cards = villageIndexHtml(groups) + groups.map(g => `<section class="village"><div class="place"><h2>📍 ${esc(g.name)}${byVillage === 'route' && rtAway(g.key) ? ` <small>${rtAway(g.key)}</small>` : ''}</h2><b>${peopleText(g.items.length)}</b>
      <span>Overdue <b>${money(rtSum(g.items, it => rtOwed(it.summary)))}</b></span>
      <span>Balance <b>${money(rtSum(g.items, it => rtBalance(it.summary)))}</b></span></div>${g.items.map(card).join('')}</section>`).join('');
  } else cards = items.map(card).join('');
  return `<!doctype html>
<html><head><meta charset="utf-8">
<title>Borrowers Export — ${esc(filterLabel)} — ${todayStr}</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  html { margin: 0; padding: 0; }
  body { margin: 0; padding: 0 0.6mm; width: 281mm; }    /* padding: else the right border is cut off */
  body { font: 9pt 'Segoe UI','Nirmala UI',Arial,sans-serif; color: #111; }
  .report-header {
    display: flex; justify-content: space-between; align-items: flex-end;
    border-bottom: 2px solid #333; padding-bottom: 3mm; margin-bottom: 4mm;
  }
  .report-header h1 { margin: 0; font-size: 14pt; min-width: 0; overflow-wrap: anywhere; }
  .report-header .meta { white-space: nowrap; margin-left: 8mm; font-size: 9pt; color: #555; text-align: right; line-height: 1.5; }
  .toolbar {
    display: flex; gap: 8px; margin-bottom: 4mm;
  }
  .toolbar button {
    font: inherit; padding: 4px 12px; border: 1px solid #333; background: #f4f4f4;
    border-radius: 3px; cursor: pointer;
  }
  @media print { .toolbar { display: none; } }
  .card {
    border: 1px solid #777; border-radius: 4px; padding: 3mm 4mm; margin-bottom: 5mm;
    -webkit-box-decoration-break: clone; box-decoration-break: clone;
  }
  /* One borrower is never cut in two, unless it is too long for a page (.long,
     set by the script below). Then only the payments continue on the next page. */
  .card:not(.long), .card-main, .half, table.mini tr { break-inside: avoid; }
  .half { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; align-items: start; margin-bottom: 1.5mm; }
  .section-title { break-after: avoid; }
  table.mini thead { display: table-header-group; }
  .card-head {
    display: flex; justify-content: space-between; align-items: center; gap: 6mm;
    border-bottom: 1px solid #999; padding-bottom: 1.5mm; margin-bottom: 3mm;
  }
  .card-head .name { font-size: 13pt; font-weight: 700; min-width: 0; overflow-wrap: anywhere; }
  .card-head .sl { color: #666; font-weight: 500; margin-right: 1mm; }
  .card-head .book { color: #444; font-weight: 600; font-size: 9.5pt; margin-left: 4mm; }
  .card-head .late { color: #b00020; font-size: 8.5pt; font-weight: 600; margin-left: auto; text-align: right; }
  .card-head .status {
    font-size: 9pt; font-weight: 700; padding: 1px 8px; border-radius: 999px;
    border: 1px solid #888; white-space: nowrap;
  }
  .status.Overdue { color: #b00020; border-color: #b00020; }
  .status.Closed  { color: #6b21a8; border-color: #6b21a8; }
  .status.Advance, .status.On { color: #15803d; border-color: #15803d; }
  .top { display: flex; gap: 5mm; align-items: flex-start; }
  .pics { display: flex; gap: 3mm; flex-shrink: 0; }
  .pics figure { margin: 0; width: 34mm; text-align: center; }
  .pics figcaption { font-size: 8.5pt; font-weight: 700; margin-top: 1mm; }
  .photo { width: 34mm; height: 44mm; object-fit: cover; border: 1px solid #888; border-radius: 2px; display: block; }
  .nopic { border-style: dashed; color: #888; font-size: 8pt; display: flex; align-items: center; justify-content: center; }
  .facts { flex: 1; min-width: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 3mm 6mm; }
  .facts h3 {
    font-size: 8pt; margin: 0 0 1mm; color: #1e3a8a; text-transform: uppercase;
    letter-spacing: 0.04em; border-bottom: 1px solid #ccc; padding-bottom: 0.5mm;
  }
  .kv { display: grid; grid-template-columns: 23mm 1fr; gap: 2mm; font-size: 9pt; line-height: 1.35; padding: 0.35mm 0; }
  .kv .k { color: #555; }
  .kv .v { font-weight: 600; min-width: 0; overflow-wrap: anywhere; }
  .money { display: grid; grid-template-columns: repeat(6, 1fr); border: 1px solid #aaa; border-width: 1px 0 0 1px; margin-top: 3mm; }
  .money div { border: 1px solid #aaa; border-width: 0 1px 1px 0; padding: 1mm 2mm; min-width: 0; }
  .money span { display: block; font-size: 7.5pt; color: #555; }
  .money b { font-size: 9.5pt; overflow-wrap: anywhere; }
  .money .danger { color: #b00020; }
  .note { font-size: 9pt; margin-top: 2mm; overflow-wrap: anywhere; white-space: pre-wrap; }
  .section-title {
    font-size: 8.5pt; font-weight: 700; color: #1e3a8a;
    text-transform: uppercase; letter-spacing: 0.04em; margin: 3.5mm 0 1mm;
  }
  table.mini { font-size: 8.5pt; width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.mini th, table.mini td {
    padding: 0.8mm 2mm; border-bottom: 1px solid #ddd; text-align: left; vertical-align: top; overflow-wrap: anywhere;
  }
  table.mini th { background: #f0f0f0; font-weight: 600; color: #444; }
  table.mini .amt { text-align: right; font-variant-numeric: tabular-nums; }
  .empty { font-size: 8.5pt; color: #888; font-style: italic; margin-top: 3mm; }
  ${VILLAGE_INDEX_CSS}
  .village { margin-top: 6mm; }
  .place { display: flex; align-items: center; gap: 8mm; background: #e8eefc; border: 1px solid #333; border-radius: 4px; padding: 1.5mm 4mm; margin-bottom: 3mm; font-size: 11pt; break-inside: avoid; break-after: avoid; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .place h2 { font-size: 14pt; margin: 0; flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .place small { font-size: 9.5pt; font-weight: 400; }
  .place span, .place > b { white-space: nowrap; }
  .qr { width: 27mm; flex-shrink: 0; text-align: center; font-size: 7.5pt; font-weight: 600; line-height: 1.2; overflow-wrap: anywhere; }
  .qr svg { width: 27mm; height: 27mm; display: block; }
</style>
</head>
<body>
  <div class="toolbar">
    <button onclick="window.print()">🖨 Print / Save as PDF</button>
    <button onclick="window.close()">Close</button>
  </div>
  <div class="report-header">
    <h1>${esc([(window.BUSINESS_NAME || '').trim(), byVillage ? 'Borrowers Report' : '', filterLabel].filter(Boolean).join(' — '))}</h1>
    <div class="meta">
      <div><b>${count}</b> borrower${count===1?'':'s'}</div>
      <div>Generated: ${todayStr}</div>
    </div>
  </div>
  ${cards}
  <script>
    // 160 mm: what is left on a page under the report and village headings.
    document.querySelectorAll('.card').forEach(c => { if (c.offsetHeight > 160 * 96 / 25.4) c.classList.add('long'); });
    // Give the browser one paint frame to lay everything out, then trigger print.
    window.addEventListener('load', () => setTimeout(() => window.print(), 300));
  </script>
</body></html>`;
}

// Print / save a single borrower's full statement (reuses the PDF card).
async function printBorrowerStatement(borrowerId) {
  await printBorrowers(async () => {
    const r = await printData([borrowerId]);
    if (r.success) await loadVillages(r.data.map(x => x.borrower.address));
    return r;
  }, data => buildBorrowersPdfHtml(data, `Statement — ${data[0].borrower.name || 'Borrower'}`, 1));
}

// One borrower on paper: both photos, four blocks of details, the money line,
// then every payment, penalty and seizing entry.
function borrowerPdfCard(it, sl) {
  const b = it.borrower, s = it.summary;
  const pays = it.payments || [], pens = it.penalties || [], seiz = it.seizings || [];
  const join = (...x) => x.filter(Boolean).join(' / ');
  const pic = (label, src) => `<figure>${src ? `<img class="photo" src="${src}" alt="">` : '<div class="photo nopic">No photo</div>'}<figcaption>${label}</figcaption></figure>`;
  const block = (title, rows) => `<div><h3>${title}</h3>${rows.map(([k, v]) =>
    `<div class="kv"><span class="k">${k}</span><span class="v">${esc(v) || '—'}</span></div>`).join('')}</div>`;
  const cash = (label, v, cls) => `<div><span>${label}</span><b class="${cls || ''}">${v}</b></div>`;
  // cols: [heading, width %, 'amt' for right-aligned]
  const table = (cols, rows) => `<table class="mini"><colgroup>${cols.map(c => `<col style="width:${c[1]}%">`).join('')}</colgroup>
        <thead><tr>${cols.map(c => `<th class="${c[2] || ''}">${c[0]}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(r => `<tr>${r.map((v, i) => `<td class="${cols[i][2] || ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const title = (name, rows) => `<div class="section-title">${name} (${rows.length})</div>`;

  // A few payments: one wide table. More: two side by side, in blocks of 24 that
  // read down the left half, then down the right.
  const payCols = [['Date', 14], ['Receipt', 14], ['EMI no', 13], ['Amount', 15, 'amt'], ['Mode', 22], ['Notes', 22]];
  const payRows = pays.map(p => [fmtDate(p.payment_date), esc(p.receipt_no) || '—', esc(p.installment_label) || '—', money(p.amount),
    [esc(p.payment_mode), esc(p.showroom)].filter(Boolean).join(' · '), esc(p.notes)]);
  let payments = '<div class="empty">No payments recorded.</div>';
  if (payRows.length) payments = title('Payments', payRows);
  if (payRows.length && payRows.length <= 6) payments += table(payCols, payRows);
  else for (let i = 0; i < payRows.length; i += 24) {
    const part = payRows.slice(i, i + 24), n = Math.ceil(part.length / 2);
    payments += `<div class="half">${table(payCols, part.slice(0, n))}${part.length > 1 ? table(payCols, part.slice(n)) : ''}</div>`;
  }
  const extras = [
    pens.length ? title('Penalties', pens) + table([['Date', 16], ['Receipt', 20], ['Amount', 18, 'amt'], ['Notes', 46]],
      pens.map(p => [fmtDate(p.charge_date), esc(p.receipt_no) || '—', money(p.amount), esc(p.notes)])) : '',
    seiz.length ? title('Seizing money', seiz) + table([['Date', 16], ['Amount', 18, 'amt'], ['Reason', 66]],
      seiz.map(p => [fmtDate(p.seizing_date), money(p.amount), esc(p.reason)])) : '',
  ].filter(Boolean);
  const late = lateNote(b, s);

  return `
  <div class="card">
    <div class="card-main">
      <div class="card-head">
        <div class="name"><span class="sl">${sl}.</span> ${esc(b.name) || '—'}${b.book_ref ? `<span class="book">📒 ${esc(b.book_ref)}</span>` : ''}</div>
        ${late ? `<div class="late">⚠ ${late}</div>` : ''}
        <div class="status ${esc(s.status_label)}">${esc(s.status_label)}</div>
      </div>
      <div class="top">
        <div class="pics">${pic('Owner', it.photo)}${pic('Guarantor', it.guarantor_photo)}</div>
        <div class="facts">
          ${block('Owner', [['S/o', b.father_name], ['Phone', join(b.phone, b.phone2)], ['Address', b.address]])}
          ${block('Guarantor', [['Name', b.guarantor_name], ['Phone', join(b.guarantor_phone, b.guarantor_phone2)], ['Address', b.guarantor_address]])}
          ${block('Vehicle', [['Type', b.vehicle_type], ['Number', b.vehicle_no], ['Engine no', b.engine_no], ['Chassis no', b.chassis_no],
            ['Key / S.No', join(b.key_no, b.serial_no)], ['Showroom', b.showroom]])}
          ${block('Loan', [['Principal', money(b.loan_amount)], ['Interest', `${b.interest_rate}% per year`], ['Loan date', fmtDate(b.loan_date)],
            ['Period', `${b.period_months} months`], ['Last due', b.loan_date && b.period_months ? fmtDate(jsAddMonths(b.loan_date, b.period_months)) : ''],
            ['Next EMI', nextInstallmentText(s)]])}
        </div>
        ${villageQrHtml(rtPlaceOf(b.address, rtPlaces()))}
      </div>
      <div class="money">
        ${cash('Total payable', money(s.total_payable))}
        ${cash('Monthly EMI', money(b.installment_amount))}
        ${cash('Paid', money(s.total_paid))}
        ${cash('EMIs paid', installmentText(s).replace(/<[^>]+>/g, ''))}
        ${cash('Balance', money(s.remaining))}
        ${cash('Overdue', s.is_overdue ? `${money(s.overdue_amount)} (${s.days_overdue} days)` : '—', s.is_overdue ? 'danger' : '')}
        ${cash('Should be paid by today', money(s.expected_paid_by_today))}
        ${cash('Months passed', `${s.months_elapsed} / ${s.period_months}`)}
        ${cash('Last payment', fmtDate(s.last_payment_date) || '—')}
        ${cash('Penalties', money(s.total_penalties))}
        ${cash('Seizing money', money(s.total_seizings || 0))}
        ${cash('To close loan today', it.settle ? money(it.settle.still) : '—')}
      </div>
    </div>
    ${b.notes ? `<div class="note"><b>Notes:</b> ${esc(b.notes)}</div>` : ''}
    ${payments}
    ${extras.length ? `<div class="half">${extras.map(x => `<div>${x}</div>`).join('')}</div>` : ''}
  </div>`;
}

// ── Add / Edit Borrower form ─────────────────────────────────────
function renderAddBorrower(borrower = null) {
  const isEdit = !!borrower;
  _editId = isEdit ? borrower.id : null;
  _formPhoto = {};
  const b = borrower || {};
  const view = document.getElementById('view');

  view.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">${isEdit ? 'Edit Borrower' : 'New Loan'}</div>
        <div class="page-subtitle">${isEdit ? 'Update borrower details' : 'Enter borrower and loan details'}</div>
      </div>
    </div>

    <form class="form-page" id="borrower-form" onsubmit="submitBorrower(event, ${isEdit ? b.id : 'null'})">

      <div class="book-ref-banner">
        <div class="form-group">
          <label style="font-size:14px;font-weight:700;color:#1e40af">
            📒 Book No / S.No
          </label>
          <input class="form-control book-ref-input" name="book_ref"
            value="${esc(b.book_ref || '')}"
            placeholder="e.g. M-104 · Book-2/P-45 · B3-111"
            autocomplete="off" />
          <span class="form-hint">Your physical register reference — search this number anytime to find this loan instantly.</span>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title">Borrower</div>
        <div class="ph-row ph-form">${photoBoxHtml('owner', b.photo)}${photoBoxHtml('guarantor', b.guarantor_photo)}
          <span class="form-hint">To paste: copy a photo, click <b>Paste</b> under Owner or Guarantor. Or click the photo box and press Ctrl + V.</span></div>
        <div class="form-grid">
          <div class="form-group">
            <label>Name <span class="req">*</span></label>
            <input class="form-control" name="name" required value="${esc(b.name)}" placeholder="Full name" />
          </div>
          <div class="form-group">
            <label>S/o (Father's Name)</label>
            <input class="form-control" name="father_name" list="dl-father_name" autocomplete="off"
                   value="${esc(b.father_name)}" placeholder="Father's name" />
          </div>
          <div class="form-group form-full">
            <label>Address</label>
            <input class="form-control" name="address" autocomplete="off"
                   value="${esc(b.address)}" placeholder="Type or select the village"
                   onfocus="openAddress(this)" onclick="if(!_cb)openAddress(this)" oninput="openAddress(this)" onkeydown="cbKey(event)" onblur="cbHide()" />
            <span class="form-hint">Type a few letters and select the village. A street or colony can go before it.</span>
          </div>
          <div class="form-group">
            <label>Phone</label>
            <input class="form-control" name="phone" type="tel" maxlength="10" value="${esc(b.phone)}" placeholder="10-digit mobile" />
          </div>
          <div class="form-group">
            <label>Alternate Phone</label>
            <input class="form-control" name="phone2" type="tel" maxlength="10" value="${esc(b.phone2)}" placeholder="Optional 2nd number" />
          </div>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title">Loan Terms</div>
        <div class="form-grid">
          <div class="form-group">
            <label>Loan Date <span class="req">*</span></label>
            <div class="date-field">
              <input class="form-control" name="loan_date" type="text" required maxlength="10"
                placeholder="dd-mm-yy" inputmode="numeric"
                oninput="validateDateInput(this)"
                value="${esc(fmtDate(b.loan_date)) || todayDDMMYY()}" />
              <button type="button" class="date-pick-btn" title="Pick from calendar" onclick="openDatePicker(this)">📅</button>
            </div>
            <span class="form-hint">Format: dd-mm-yy (e.g. 19-05-26)</span>
          </div>
          <div class="form-group">
            <label>Principal Amount (₹) <span class="req">*</span></label>
            <input class="form-control" name="loan_amount" type="number" min="1" required
              value="${b.loan_amount || ''}" placeholder="e.g. 75000"
              oninput="recalcInstallment()" />
          </div>
          <div class="form-group">
            <label>Interest Rate (% per year) <span class="req">*</span></label>
            <input class="form-control" name="interest_rate" type="number" min="0" max="100" step="0.1" required
              value="${b.interest_rate ?? 24}" placeholder="e.g. 24"
              oninput="recalcInstallment()" />
            <span class="form-hint">Annual rate, prorated by loan months.</span>
          </div>
          <div class="form-group">
            <label>Period (months) <span class="req">*</span></label>
            <input class="form-control" name="period_months" type="number" min="1" max="240" required
              value="${b.period_months || 12}" placeholder="e.g. 12"
              oninput="recalcInstallment()" />
          </div>
          <div class="form-group">
            <label>Total Payable (auto-calculated)</label>
            <div class="calc-display" id="total-payable-display">₹0</div>
          </div>
          <div class="form-group">
            <label>Monthly Installment (₹) <span class="req">*</span></label>
            <input class="form-control" name="installment_amount" id="installment-field" type="number" min="1" required
              value="${b.installment_amount || ''}" placeholder="Auto-filled"
              oninput="onInstallmentEdited(this)" />
            <span class="form-hint">Auto-calculated. Override if needed.</span>
          </div>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title">Guarantor</div>
        <div class="form-grid">
          <div class="form-group">
            <label>Guarantor Name</label>
            <input class="form-control" name="guarantor_name" list="dl-guarantor_name" autocomplete="off"
                   value="${esc(b.guarantor_name)}" placeholder="Name" />
          </div>
          <div class="form-group">
            <label>Guarantor Phone</label>
            <input class="form-control" name="guarantor_phone" type="tel" maxlength="10" value="${esc(b.guarantor_phone)}" placeholder="10-digit mobile" />
          </div>
          <div class="form-group">
            <label>Guarantor Alt Phone</label>
            <input class="form-control" name="guarantor_phone2" type="tel" maxlength="10" value="${esc(b.guarantor_phone2)}" placeholder="Optional 2nd number" />
          </div>
          <div class="form-group form-full">
            <label>Guarantor Address</label>
            <input class="form-control" name="guarantor_address" autocomplete="off"
                   value="${esc(b.guarantor_address)}" placeholder="Type or select the village"
                   onfocus="openAddress(this)" onclick="if(!_cb)openAddress(this)" oninput="openAddress(this)" onkeydown="cbKey(event)" onblur="cbHide()" />
          </div>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title">Vehicle</div>
        <div class="form-grid">
          <div class="form-group">
            <label>Vehicle Type</label>
            <input class="form-control" name="vehicle_type" list="dl-vehicle_type" autocomplete="off"
                   value="${esc(b.vehicle_type)}" placeholder="e.g. Splendor, Pulsar, Auto" />
          </div>
          <div class="form-group">
            <label>Vehicle Number</label>
            <input class="form-control" name="vehicle_no" value="${esc(b.vehicle_no)}" placeholder="e.g. KA-16-EZ-4459" style="text-transform:uppercase" />
          </div>
          <div class="form-group">
            <label>Engine No</label>
            <input class="form-control" name="engine_no" value="${esc(b.engine_no)}" placeholder="Engine number" />
          </div>
          <div class="form-group">
            <label>Chassis No</label>
            <input class="form-control" name="chassis_no" value="${esc(b.chassis_no)}" placeholder="Chassis number" />
          </div>
          <div class="form-group">
            <label>Key No</label>
            <input class="form-control" name="key_no" value="${esc(b.key_no)}" placeholder="Key number" />
          </div>
          <div class="form-group">
            <label>Serial No (S.No)</label>
            <input class="form-control" name="serial_no" value="${esc(b.serial_no)}" placeholder="Serial number" />
          </div>
          <div class="form-group">
            <label>Show Room</label>
            <input class="form-control" name="showroom" list="dl-showroom" autocomplete="off"
                   value="${esc(b.showroom)}" placeholder="Show room name" />
          </div>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title">Notes</div>
        <div class="form-group">
          <textarea class="form-control" name="notes" rows="3" placeholder="Any additional notes…">${esc(b.notes)}</textarea>
        </div>
      </div>

      <div class="form-actions">
        <button type="submit" class="btn btn-primary" id="save-btn">
          ${isEdit ? '💾 Save Changes' : '✅ Create Loan'}
        </button>
        <button type="button" class="btn btn-outline" onclick="cancelBorrowerForm()">Cancel</button>
      </div>

      <datalist id="dl-vehicle_type"></datalist>
      <datalist id="dl-showroom"></datalist>
      <datalist id="dl-father_name"></datalist>
      <datalist id="dl-guarantor_name"></datalist>
    </form>
  `;

  // On EDIT, the saved installment may be a deliberate manual override — mark
  // the field as user-edited BEFORE the first recalc so it isn't overwritten.
  if (isEdit && b.installment_amount) {
    const ins = document.getElementById('installment-field');
    if (ins) ins.dataset.userEdited = '1';
  }
  recalcInstallment();
  loadSuggestions();
  // Reset and start tracking edits — Cancel will warn if anything's been typed.
  _formDirty = false;
  document.getElementById('borrower-form').addEventListener('input',
    () => { _formDirty = true; }, { once: true });
}

// Called when the user types in the EMI field: lock it so the auto-calculator
// (which runs on principal/rate/period changes) stops overwriting their value.
function onInstallmentEdited(el) {
  el.dataset.userEdited = '1';
  _formDirty = true;
}

function cancelBorrowerForm() {
  navigate('borrowers');   // asks first if something was typed
}

async function loadSuggestions() {
  try {
    const sug = await api('get_suggestions');
    loadAddressBoxes([...new Set([...sug.address, ...sug.guarantor_address])]);
    for (const field of ['vehicle_type', 'showroom', 'father_name', 'guarantor_name']) {
      const dl = document.getElementById('dl-' + field);
      if (!dl || !sug[field]) continue;
      dl.innerHTML = sug[field].map(v => `<option value="${esc(v)}"></option>`).join('');
    }
  } catch (e) {
    // Silent — autocomplete is non-critical
  }
}

function recalcInstallment() {
  const principal = parseFloat(document.querySelector('[name=loan_amount]')?.value) || 0;
  const rate = parseFloat(document.querySelector('[name=interest_rate]')?.value) || 0;
  const period = parseInt(document.querySelector('[name=period_months]')?.value) || 1;
  // Rate is annual (per year). Prorate over the loan period.
  const effectiveRate = rate * (period / 12);
  const total = principal + (principal * effectiveRate / 100);
  const el = document.getElementById('total-payable-display');
  const ins = document.getElementById('installment-field');
  if (el) el.textContent = money(total);
  if (ins && !ins.dataset.userEdited) ins.value = (period > 0 && total > 0) ? Math.round(total / period) : '';
}

async function submitBorrower(e, existingId) {
  e.preventDefault();
  const form = e.target;
  const btn = document.getElementById('save-btn');
  btn.disabled = true; btn.textContent = 'Saving…';

  const data = {};
  new FormData(form).forEach((val, key) => { data[key] = val; });

  const iso = parseUserDate(data.loan_date);
  if (!iso) {
    btn.disabled = false; btn.textContent = existingId ? '💾 Save Changes' : '✅ Create Loan';
    toast('Loan Date is invalid. Use dd-mm-yy (e.g. 19-05-26).', 'error');
    const ld = form.querySelector('[name=loan_date]');
    if (ld) { ld.classList.add('input-invalid'); ld.focus(); ld.scrollIntoView({ block: 'center' }); }
    return;
  }
  data.loan_date = iso;
  if (iso > todayISO() && !confirm(`⚠ The loan date ${fmtDate(iso)} is in the future.\n\nSave anyway?`)) {
    btn.disabled = false; btn.textContent = existingId ? '💾 Save Changes' : '✅ Create Loan';
    return;
  }

  const dup = await findVehicleDuplicates(data, existingId);
  if (dup && !confirm(dup + '\n\nSave anyway?')) {
    btn.disabled = false; btn.textContent = existingId ? '💾 Save Changes' : '✅ Create Loan';
    return;
  }

  let result;
  try {
    result = existingId
      ? await api('update_borrower', existingId, data)
      : await api('add_borrower', data);
  } catch (e) {
    // api() already showed an error toast — just un-stick the button.
    btn.disabled = false; btn.textContent = existingId ? '💾 Save Changes' : '✅ Create Loan';
    return;
  }

  btn.disabled = false; btn.textContent = existingId ? '💾 Save Changes' : '✅ Create Loan';

  if (result.success) {
    _formDirty = false;
    for (const [who, p] of Object.entries(_formPhoto)) await savePhoto(existingId || result.id, who, p);
    toast(existingId ? 'Borrower updated.' : 'Loan created successfully!', 'success');
    navigate('borrowers');
  } else {
    showApiError(result);
  }
}

// Returns a warning message if this vehicle no / engine no / chassis no is
// already saved on ANOTHER borrower, else ''. Comparison ignores case, spaces
// and dashes ("KA 16 EZ 4459" = "KA-16-EZ-4459"). Never blocks a save.
async function findVehicleDuplicates(data, existingId) {
  const norm = v => (v || '').toString().toUpperCase().replace(/[\s\-\/.]/g, '');
  const checks = [['vehicle_no', 'Vehicle No'], ['engine_no', 'Engine No'], ['chassis_no', 'Chassis No']]
    .map(([k, lbl]) => [k, lbl, norm(data[k])]).filter(x => x[2].length >= 4);
  if (!checks.length) return '';
  let list = [];
  try { list = await api('get_all_borrowers'); } catch (_) { return ''; }
  const lines = [];
  for (const [k, lbl, v] of checks) {
    const other = list.find(s => s.borrower_id !== existingId && norm(s[k]) === v);
    if (other) lines.push(`${lbl} ${data[k]} is already saved for ${other.name}${other.book_ref ? ' (book ' + other.book_ref + ')' : ''} — ${other.status_label}.`);
  }
  return lines.length ? '⚠ ' + lines.join('\n⚠ ') : '';
}

// "PENALTY DUE — …" / "PAID LATE — …", or '' when neither applies:
//   1. Loan still running, past its period, money still owed -> PENALTY DUE
//   2. Loan cleared, but the final payment came after the due date -> PAID LATE
//      (this one stays forever as a permanent record).
function lateNote(b, s) {
  if (!b.loan_date || !b.period_months) return '';
  const lastDue = jsAddMonths(b.loan_date, b.period_months), today = todayISO();
  const plural = n => `${n} month${n > 1 ? 's' : ''}`;
  if (!s.closed && s.remaining > 0.01 && today > lastDue) {
    const n = jsMonthsElapsed(lastDue, today);
    return `PENALTY DUE — ${n >= 1 ? plural(n) + ' ' : ''}past loan period · loan was due ${fmtDate(lastDue)}`;
  }
  if (s.last_payment_date && s.last_payment_date > lastDue) {
    const n = jsMonthsElapsed(lastDue, s.last_payment_date);
    return `PAID LATE — cleared ${n >= 1 ? plural(n) + ' ' : ''}after loan period · loan was due ${fmtDate(lastDue)}`;
  }
  return '';
}

// ── Borrower Detail modal ────────────────────────────────────────
async function showDetail(borrowerId) {
  loading(true);
  let data;
  try { data = await api('get_borrower_detail', borrowerId); }
  finally { loading(false); }
  if (!data) { toast('Borrower not found.', 'error'); return; }

  const { borrower: b, summary: s, payments, penalties, seizings } = data;

  const statusColor = { Overdue: 'danger', 'On time': 'success', Advance: 'success', Closed: 'gray' };
  const sc = statusColor[s.status_label] || 'gray';

  const payRows = payments.length > 0
    ? payments.map(p => `
        <tr>
          <td>${fmtDate(p.payment_date)}</td>
          <td>${esc(p.receipt_no) || '—'}</td>
          <td>${esc(p.installment_label) || '—'}</td>
          <td><strong>${money(p.amount)}</strong></td>
          <td>${modePill(p.payment_mode)}${p.showroom ? `<span class="sh-pill">🏪 ${esc(p.showroom)}</span>` : ''}</td>
          <td>${esc(p.notes) || '—'}</td>
          <td class="action-cell">
            <button class="btn btn-xs btn-outline" title="Edit this entry" onclick="showEditPayment(${p.id},${b.id})">✏</button>
            <button class="btn btn-xs btn-danger-sm" title="Delete this entry" onclick="deletePayment(${p.id},${b.id})">🗑</button>
          </td>
        </tr>`).join('')
    : `<tr class="no-data"><td colspan="7">No payments recorded yet.</td></tr>`;

  const penRows = penalties.length > 0
    ? penalties.map(p => `
        <tr>
          <td>${fmtDate(p.charge_date)}</td>
          <td>${esc(p.receipt_no) || '—'}</td>
          <td><strong>${money(p.amount)}</strong></td>
          <td>${esc(p.notes) || '—'}</td>
          <td class="action-cell">
            <button class="btn btn-xs btn-outline" title="Edit this entry" onclick="showEditPenalty(${p.id},${b.id})">✏</button>
            <button class="btn btn-xs btn-danger-sm" title="Delete this entry" onclick="deletePenalty(${p.id},${b.id})">🗑</button>
          </td>
        </tr>`).join('')
    : `<tr class="no-data"><td colspan="5">No penalties recorded.</td></tr>`;

  const seizList = seizings || [];
  const seizRows = seizList.length > 0
    ? seizList.map(p => `
        <tr>
          <td>${fmtDate(p.seizing_date)}</td>
          <td><strong>${money(p.amount)}</strong></td>
          <td>${esc(p.reason) || '—'}</td>
          <td class="action-cell">
            <button class="btn btn-xs btn-outline" title="Edit this entry" onclick="showEditSeizing(${p.id},${b.id})">✏</button>
            <button class="btn btn-xs btn-danger-sm" title="Delete this entry" onclick="deleteSeizing(${p.id},${b.id})">🗑</button>
          </td>
        </tr>`).join('')
    : `<tr class="no-data"><td colspan="4">No seizing money recorded.</td></tr>`;

  const closedBtn = s.closed
    ? `<button class="btn btn-sm btn-outline" onclick="reopenLoan(${b.id})">🔓 Re-open Loan</button>`
    : `<button class="btn btn-sm btn-success" onclick="confirmCloseLoan(${b.id})">✔ Mark Closed</button>`;

  const late = lateNote(b, s);
  const penaltyAlert = late ? `<div class="penalty-alert">⚠ ${late}</div>` : '';

  document.getElementById('modal-inner').innerHTML = `
    <div class="detail-header">
      <div class="ph-row">${photoBoxHtml('owner', data.photo, b.id)}${photoBoxHtml('guarantor', data.guarantor_photo, b.id)}</div>
      <div class="detail-who">
        <div class="detail-name">${esc(b.name)}</div>
        ${penaltyAlert}
        <div class="detail-meta">
          ${b.book_ref ? `<span class="book-ref-tag" style="font-size:13px">📒 ${esc(b.book_ref)}</span>` : ''}
          ${b.vehicle_no ? `<span>${esc(b.vehicle_no)}</span>` : ''}
          ${b.phone ? `<span>📞 ${esc(b.phone)}${b.phone2 ? `, ${esc(b.phone2)}` : ''}</span>` : ''}
          ${b.serial_no ? `<span>S.No: ${esc(b.serial_no)}</span>` : ''}
          <span>${badge(s.status_label)}</span>
        </div>
      </div>
      <button class="modal-close" onclick="closeModal()">✕</button>
    </div>

    <div class="detail-body">
      <div class="detail-info">
        <div class="detail-section-title">Loan Info</div>
        <div class="info-grid">
          ${infoRow('S/o', b.father_name)}
          ${infoRow('Address', b.address)}
          ${infoRow('Alt Phone', b.phone2)}
          ${infoRow('Guarantor', b.guarantor_name ? `${b.guarantor_name} — ${b.guarantor_phone || '—'}${b.guarantor_phone2 ? `, ${b.guarantor_phone2}` : ''}` : null)}
          ${infoRow('Guar. Address', b.guarantor_address)}
          ${infoRow('Vehicle Type', b.vehicle_type)}
          ${infoRow('Engine / Chassis', [b.engine_no, b.chassis_no].filter(Boolean).join(' / ') || null)}
          ${infoRow('Key No / S.No', [b.key_no, b.serial_no].filter(Boolean).join(' / ') || null)}
          ${infoRow('Show Room', b.showroom)}
          ${infoRow('Loan Date', fmtDate(b.loan_date))}
          ${infoRow('Period', `${b.period_months} months`)}
          ${infoRow('Last Payment Due', b.loan_date && b.period_months
              ? fmtDate(jsAddMonths(b.loan_date, b.period_months)) : null, 'val-red')}
          ${infoRow('Principal', money(b.loan_amount))}
          ${infoRow('Interest', `${b.interest_rate}% per year`)}
          ${infoRow('Installment', money(b.installment_amount))}
          ${infoRow('Notes', b.notes)}
        </div>
      </div>

      <div class="detail-summary">
        <div class="detail-section-title">Summary</div>
        <div class="summary-row"><span class="summary-key">Total Payable</span><span class="summary-val">${money(s.total_payable)}</span></div>
        <div class="summary-row"><span class="summary-key">Paid So Far</span><span class="summary-val primary">${money(s.total_paid)}</span></div>
        <div class="summary-row"><span class="summary-key">Remaining</span><span class="summary-val">${money(s.remaining)}</span></div>
        <div class="summary-row"><span class="summary-key">Installments</span><span class="summary-val">${installmentText(s)}</span></div>
        <div class="summary-row"><span class="summary-key">Expected by Today</span><span class="summary-val">${money(s.expected_paid_by_today)}</span></div>
        <div class="summary-row">
          <span class="summary-key">Overdue Amount</span>
          <span class="summary-val ${s.is_overdue ? 'danger' : 'success'}">${s.is_overdue ? money(s.overdue_amount) : '—'}</span>
        </div>
        <div class="summary-row">
          <span class="summary-key">Days Overdue</span>
          <span class="summary-val ${s.is_overdue ? 'danger' : ''}">${s.is_overdue ? s.days_overdue + ' days' : '—'}</span>
        </div>
        <div class="summary-row"><span class="summary-key">Months Elapsed</span><span class="summary-val">${s.months_elapsed} / ${s.period_months}</span></div>
        <div class="summary-row"><span class="summary-key">Penalties Paid</span><span class="summary-val">${money(s.total_penalties)}</span></div>
        <div class="summary-row"><span class="summary-key">Seizing Money</span><span class="summary-val">${money(s.total_seizings || 0)}</span></div>
        <div class="summary-row"><span class="summary-key">Last Payment</span><span class="summary-val">${fmtDate(s.last_payment_date) || '—'}</span></div>
        <div class="summary-row"><span class="summary-key">Next Installment</span><span class="summary-val">${nextInstallmentText(s)}</span></div>
        ${data.settle ? `<div class="summary-row" title="If the borrower wants to close the whole loan today: principal + interest only for the days used so far, minus what is already paid.">
          <span class="summary-key">To Close Loan Today ⓘ</span><span class="summary-val primary">${money(data.settle.still)}</span></div>` : ''}
      </div>
    </div>

    <div class="detail-actions">
      <button class="btn btn-sm btn-primary" onclick="showAddPayment(${b.id})">➕ Add Payment</button>
      <button class="btn btn-sm btn-outline" onclick="showAddPenalty(${b.id})">⚠ Add Penalty (O/D)</button>
      <button class="btn btn-sm btn-outline" onclick="showAddSeizing(${b.id})">🚚 Add Seizing Money</button>
      <button class="btn btn-sm btn-outline" onclick="showPaymentSchedule(${b.id})">📅 Schedule</button>
      ${b.phone ? `<button class="btn btn-sm btn-outline" title="Send WhatsApp reminder"
        data-phone="${esc(b.phone)}" data-name="${esc(b.name)}"
        data-amt="${esc(money(s.is_overdue ? s.overdue_amount : s.installment_amount))}"
        data-kind="${s.is_overdue ? 'overdue' : 'due'}" onclick="remindFromBtn(this)">💬 Remind</button>` : ''}
      <button class="btn btn-sm btn-outline" onclick="printBorrowerStatement(${b.id})">🖨 Print</button>
      <button class="btn btn-sm btn-outline" onclick="editBorrower(${b.id})">✏ Edit</button>
      ${closedBtn}
    </div>

    <div class="detail-tables">
      <div class="detail-table-section">
        <h4>Payments</h4>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Date</th><th>Receipt</th><th>Inst#</th><th>Amount</th><th>Mode</th><th>Notes</th><th></th></tr></thead>
            <tbody>${payRows}</tbody>
          </table>
        </div>
      </div>
      <div class="detail-table-section">
        <h4>Penalties (O/D)</h4>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Date</th><th>Receipt</th><th>Amount</th><th>Notes</th><th></th></tr></thead>
            <tbody>${penRows}</tbody>
          </table>
        </div>
      </div>
      <div class="detail-table-section">
        <h4>Seizing Money (O/D)</h4>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Date</th><th>Amount</th><th>Reason</th><th></th></tr></thead>
            <tbody>${seizRows}</tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="detail-danger">
      <button class="btn btn-sm btn-danger" data-bid="${b.id}" data-bname="${esc(b.name)}" onclick="confirmDeleteBorrower(this)">🗑 Delete this borrower</button>
      <span class="detail-danger-hint">Permanently removes this borrower and all their payments, penalties &amp; seizing entries.</span>
    </div>
  `;

  openModal();
}

// "Today ✓ paid" / "Tomorrow" / "05-12-26 (in 9 days)" / "Loan period over".
function nextInstallmentText(s) {
  if (s.closed) return '—';
  const du = daysUntilDue(s);
  if (du === null) return 'Loan period over';
  if (du === 0) return s.due_today_paid ? 'Today — ✓ paid' : `Today — ${money(s.installment_amount)}`;
  if (du === 1) return `Tomorrow — ${money(s.installment_amount)}`;
  return `${fmtDate(nextDueDateFor(s))} (in ${du} days)`;
}

function infoRow(key, val, valClass) {
  if (!val) return '';
  const cls = valClass ? ` ${valClass}` : '';
  return `<div class="info-row"><span class="info-key">${esc(key)}</span><span class="info-val${cls}">${esc(val)}</span></div>`;
}

// ── Add Payment / Penalty modals ─────────────────────────────────
const MAX_PAYMENTS_AT_ONCE = 60;  // safety cap for the Custom option

async function showAddPayment(borrowerId) {
  // Single payment by default — the common case. "Add another payment" appends
  // more blocks for the occasional bulk back-entry (capped for safety).
  await ensureShowroomOpts();   // for the showroom datalist in each block
  // Who is paying + EMI, so the user can confirm the person and fill the
  // amount with one click.
  let det = null;
  try { det = await api('get_borrower_detail', borrowerId); } catch (_) {}
  const ps = det && det.summary;
  window._payEMI = ps ? Math.round(ps.installment_amount) : 0;
  window._payOD = ps && ps.is_overdue ? Math.round(ps.overdue_amount) : 0;
  const who = ps ? `
      <div class="pay-who">
        <strong>${esc(ps.name)}</strong>${ps.book_ref ? ` <span class="book-ref-tag">${esc(ps.book_ref)}</span>` : ''}
        <span class="pay-who-nums">EMI <b>${money(ps.installment_amount)}</b> · Overdue
          <b style="color:${ps.is_overdue ? 'var(--danger)' : 'var(--success)'}">${ps.is_overdue ? money(ps.overdue_amount) : 'none'}</b>
          · Remaining <b>${money(ps.remaining)}</b></span>
      </div>` : '';
  document.getElementById('modal-inner').innerHTML = `
    <div class="mini-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <h3 style="margin:0">Add Payment</h3>
        <button class="modal-close" onclick="showDetail(${borrowerId})">✕</button>
      </div>
      ${who}
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap">
        <label style="font-size:13px;font-weight:600;color:var(--text);margin:0">How many payments to add?</label>
        <input type="number" id="pay-count" class="form-control" min="1" max="${MAX_PAYMENTS_AT_ONCE}" value="1"
          style="width:84px" oninput="setPaymentCount(this.value)" />
        <span style="font-size:12.5px;color:var(--text-muted)">type a number (max ${MAX_PAYMENTS_AT_ONCE})</span>
      </div>
      <form onsubmit="submitPaymentBatch(event, ${borrowerId})">
        <div class="pay-blocks-wrap" id="pay-blocks-wrap"></div>
        <button type="button" class="btn btn-outline btn-sm" style="margin-top:4px"
          onclick="addPaymentBlock()">➕ Add another payment</button>
        <div style="display:flex;gap:10px;margin-top:16px">
          <button type="submit" class="btn btn-primary">Save</button>
          <button type="button" class="btn btn-outline" onclick="showDetail(${borrowerId})">Cancel</button>
        </div>
      </form>
      ${showroomDatalistHtml('dl-pay-showroom')}
    </div>`;
  buildPaymentBlocks(1);
  openModal();
}

// Build exactly N payment blocks from the "How many payments?" box.
function setPaymentCount(v) {
  let n = parseInt(v, 10) || 1;
  if (n < 1) n = 1;
  if (n > MAX_PAYMENTS_AT_ONCE) n = MAX_PAYMENTS_AT_ONCE;
  buildPaymentBlocks(n);
}

// Append one more payment block (up to the safety cap), keeping typed values.
function addPaymentBlock() {
  const n = document.querySelectorAll('#pay-blocks-wrap .pay-block').length;
  if (n >= MAX_PAYMENTS_AT_ONCE) {
    toast(`You can add up to ${MAX_PAYMENTS_AT_ONCE} payments at once.`, 'info');
    return;
  }
  buildPaymentBlocks(n + 1);
}

// Remove one payment block by index, keeping the rest of the typed values.
function removePaymentBlock(i) {
  const rows = _readPaymentBlocks();
  if (rows.length <= 1) return;
  rows.splice(i, 1);
  buildPaymentBlocks(rows.length, rows);
}

// Read whatever is currently typed in the payment blocks (preserved across rebuilds).
function _readPaymentBlocks() {
  const out = [];
  document.querySelectorAll('#pay-blocks-wrap .pay-block').forEach(blk => {
    const get = sel => { const el = blk.querySelector(sel); return el ? el.value : ''; };
    const modeRadio = blk.querySelector('input[type="radio"]:checked');
    out.push({
      payment_date: get('.pb-date'),
      receipt_no: get('.pb-receipt'),
      amount: get('.pb-amount'),
      installment_label: get('.pb-label'),
      notes: get('.pb-notes'),
      payment_mode: modeRadio ? modeRadio.value : '',   // empty if user didn't pick
      showroom: get('.pb-showroom'),
    });
  });
  return out;
}

function buildPaymentBlocks(count, preset) {
  count = Math.max(1, Math.min(MAX_PAYMENTS_AT_ONCE, count || 1));
  const existing = preset || _readPaymentBlocks();   // keep anything already typed
  const today = todayDDMMYY();
  let html = '';
  for (let i = 1; i <= count; i++) {
    const prev = existing[i - 1];   // undefined for newly-added blocks
    const d = prev ? prev.payment_date : today;
    const r = prev ? prev.receipt_no : '';
    const a = prev ? prev.amount : '';
    const l = prev ? prev.installment_label : '';
    const n = prev ? prev.notes : '';
    const mode = prev ? (prev.payment_mode || '') : '';   // new blocks start unselected
    const sh = prev ? (prev.showroom || '') : '';
    html += `
      <div class="pay-block">
        <div class="pay-block-title">Payment ${i}
          ${count > 1 ? `<button type="button" class="pay-block-del" title="Remove this payment" onclick="removePaymentBlock(${i - 1})">✕</button>` : ''}
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Payment Date <span class="req">*</span></label>
            <div class="date-field">
              <input class="form-control pb-date" type="text" maxlength="10"
                placeholder="dd-mm-yy" inputmode="numeric"
                oninput="validateDateInput(this)" value="${esc(d)}" />
              <button type="button" class="date-pick-btn" title="Pick from calendar" onclick="openDatePicker(this)">📅</button>
            </div>
          </div>
          <div class="form-group">
            <label>Receipt No</label>
            <input class="form-control pb-receipt" placeholder="Receipt number" value="${esc(r)}" />
          </div>
          <div class="form-group">
            <label>Amount (₹) <span class="req">*</span></label>
            <input class="form-control pb-amount" type="number" min="1" placeholder="${window._payEMI ? 'e.g. ' + window._payEMI : 'e.g. 7750'}" value="${esc(a)}" />
            ${window._payEMI ? `<div class="amt-quick">
              <button type="button" class="btn btn-xs btn-outline" onclick="this.closest('.form-group').querySelector('.pb-amount').value=${window._payEMI}">Use EMI ${money(window._payEMI)}</button>
              ${window._payOD && window._payOD !== window._payEMI ? `<button type="button" class="btn btn-xs btn-outline" onclick="this.closest('.form-group').querySelector('.pb-amount').value=${window._payOD}">Full overdue ${money(window._payOD)}</button>` : ''}
            </div>` : ''}
          </div>
          <div class="form-group">
            <label>Installment Label</label>
            <input class="form-control pb-label" placeholder="e.g. 1st, 2nd" value="${esc(l)}" />
          </div>
          <div class="form-group form-full">
            <label>Payment Mode &amp; Showroom</label>
            <div class="mode-showroom-row">
              ${modeChips(`pay-mode-${i}`, mode)}
              <input class="form-control pb-showroom" list="dl-pay-showroom"
                placeholder="Showroom (optional)" value="${esc(sh)}" autocomplete="off" />
            </div>
          </div>
          <div class="form-group form-full">
            <label>Notes</label>
            <input class="form-control pb-notes" placeholder="Optional notes" value="${esc(n)}" />
          </div>
        </div>
      </div>`;
  }
  document.getElementById('pay-blocks-wrap').innerHTML = html;
  const cnt = document.getElementById('pay-count');   // keep the count box in sync
  if (cnt && String(count) !== cnt.value) cnt.value = count;
}

const submitPaymentBatch = saveOnce(async (e, borrowerId) => {
  const rows = _readPaymentBlocks();
  const payments = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const iso = parseUserDate((row.payment_date || '').trim());
    if (!iso) { toast(`Payment ${i + 1}: date is invalid. Use dd-mm-yy.`, 'error'); return; }
    const amount = parseFloat((row.amount || '').trim());
    if (!amount || amount <= 0) { toast(`Payment ${i + 1}: enter a valid amount.`, 'error'); return; }
    payments.push({
      payment_date: iso,
      amount: amount,
      receipt_no: row.receipt_no,
      installment_label: row.installment_label,
      notes: row.notes,
      payment_mode: row.payment_mode || '',
      showroom: row.showroom || '',
    });
  }
  if (!await okOddEntry(borrowerId, payments.map(x => ({ date: x.payment_date, amount: x.amount })), true)) return;
  const r = await api('add_payments_batch', borrowerId, payments);
  if (r.success) {
    _viewDirty = true;
    toast(`${r.count} payment(s) saved!`, 'success');
    await showDetail(borrowerId);
  } else {
    showApiError(r);
  }
});

function showAddPenalty(borrowerId) {
  const today = todayDDMMYY();
  document.getElementById('modal-inner').innerHTML = `
    <div class="mini-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
        <h3>Add Penalty (O/D Charge)</h3>
        <button class="modal-close" onclick="showDetail(${borrowerId})">✕</button>
      </div>
      <form onsubmit="submitPenalty(event, ${borrowerId})">
        <div class="form-grid" style="margin-bottom:16px">
          <div class="form-group">
            <label>Charge Date <span class="req">*</span></label>
            <div class="date-field">
              <input class="form-control" name="charge_date" type="text" required maxlength="10"
                placeholder="dd-mm-yy" inputmode="numeric"
                oninput="validateDateInput(this)" value="${today}" />
              <button type="button" class="date-pick-btn" title="Pick from calendar" onclick="openDatePicker(this)">📅</button>
            </div>
          </div>
          <div class="form-group">
            <label>Receipt No</label>
            <input class="form-control" name="receipt_no" placeholder="Receipt number" />
          </div>
          <div class="form-group">
            <label>Penalty Amount (₹) <span class="req">*</span></label>
            <input class="form-control" name="amount" type="number" min="1" required placeholder="e.g. 500" />
          </div>
          <div class="form-group form-full">
            <label>Notes</label>
            <input class="form-control" name="notes" placeholder="O/D reason, etc." />
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-danger">Save Penalty</button>
          <button type="button" class="btn btn-outline" onclick="showDetail(${borrowerId})">Cancel</button>
        </div>
      </form>
    </div>`;
}

const submitPenalty = saveOnce(async (e, borrowerId) => {
  const fd = new FormData(e.target);
  const data = { borrower_id: borrowerId };
  fd.forEach((v, k) => { data[k] = v; });
  const iso = parseUserDate(data.charge_date);
  if (!iso) { toast('Charge Date invalid. Use dd-mm-yy.', 'error'); return; }
  data.charge_date = iso;
  if (!await okOddEntry(borrowerId, [{ date: iso, amount: 0 }], false)) return;
  const result = await api('add_penalty', data);
  if (result.success) { _viewDirty = true; toast('Penalty saved!', 'success'); await showDetail(borrowerId); }
  else toast('Error: ' + result.error, 'error');
});

// ── Delete payment / penalty ─────────────────────────────────────
// Fetch one sub-record (payment/penalty/seizing) so a delete can offer Undo.
async function _grabRecord(borrowerId, kind, id) {
  try {
    const d = await api('get_borrower_detail', borrowerId);
    return ((d && d[kind]) || []).find(x => x.id === id) || null;
  } catch (_) { return null; }
}

function deletePayment(paymentId, borrowerId) {
  requirePasswordThen(
    'This will delete this payment.',
    'Delete this payment?',
    async (pwd) => {
      const rec = await _grabRecord(borrowerId, 'payments', paymentId);
      const r = await api('delete_payment', paymentId, pwd || '');
      if (r.success) {
        _viewDirty = true; showDetail(borrowerId);
        toast('Payment deleted.', 'success', rec ? { label: 'Undo', onClick: () => undoPayment(borrowerId, rec) } : null);
      } else toast('Error: ' + r.error, 'error');
    });
}

function undoPayment(borrowerId, rec) {
  api('add_payment', {
    borrower_id: borrowerId, payment_date: rec.payment_date, amount: rec.amount,
    receipt_no: rec.receipt_no || '', installment_label: rec.installment_label || '',
    notes: rec.notes || '', payment_mode: rec.payment_mode || '', showroom: rec.showroom || '',
  }).then(r => {
    if (r && r.success) { _viewDirty = true; toast('Payment restored.', 'success'); showDetail(borrowerId); }
    else toast('Could not undo: ' + (r && r.error || 'unknown'), 'error');
  }).catch(() => {});
}

function deletePenalty(penaltyId, borrowerId) {
  requirePasswordThen(
    'This will delete this penalty entry.',
    'Delete this penalty?',
    async (pwd) => {
      const rec = await _grabRecord(borrowerId, 'penalties', penaltyId);
      const r = await api('delete_penalty', penaltyId, pwd || '');
      if (r.success) {
        _viewDirty = true; showDetail(borrowerId);
        toast('Penalty deleted.', 'success', rec ? { label: 'Undo', onClick: () => undoPenalty(borrowerId, rec) } : null);
      } else toast('Error: ' + r.error, 'error');
    });
}

function undoPenalty(borrowerId, rec) {
  api('add_penalty', {
    borrower_id: borrowerId, charge_date: rec.charge_date, amount: rec.amount,
    receipt_no: rec.receipt_no || '', notes: rec.notes || '',
  }).then(r => {
    if (r && r.success) { _viewDirty = true; toast('Penalty restored.', 'success'); showDetail(borrowerId); }
    else toast('Could not undo: ' + (r && r.error || 'unknown'), 'error');
  }).catch(() => {});
}

// ── Edit payment / penalty ───────────────────────────────────────
async function showEditPayment(paymentId, borrowerId) {
  let detail;
  try { detail = await api('get_borrower_detail', borrowerId); } catch (e) { return; }
  if (!detail || !detail.payments) return;
  const p = detail.payments.find(x => x.id === paymentId);
  if (!p) return;
  await ensureShowroomOpts();
  document.getElementById('modal-inner').innerHTML = `
    <div class="mini-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
        <h3>Edit Payment</h3>
        <button class="modal-close" onclick="showDetail(${borrowerId})">✕</button>
      </div>
      <form onsubmit="submitEditPayment(event,${paymentId},${borrowerId})">
        <div class="form-grid" style="margin-bottom:16px">
          <div class="form-group">
            <label>Payment Date <span class="req">*</span></label>
            <input class="form-control" name="payment_date" type="text" required maxlength="10"
              placeholder="dd-mm-yy" inputmode="numeric"
              oninput="validateDateInput(this)" value="${esc(fmtDate(p.payment_date))}" />
          </div>
          <div class="form-group">
            <label>Receipt No</label>
            <input class="form-control" name="receipt_no" value="${esc(p.receipt_no || '')}" />
          </div>
          <div class="form-group">
            <label>Amount (₹) <span class="req">*</span></label>
            <input class="form-control" name="amount" type="number" min="1" required value="${p.amount}" />
          </div>
          <div class="form-group">
            <label>Installment Label</label>
            <input class="form-control" name="installment_label" value="${esc(p.installment_label || '')}" />
          </div>
          <div class="form-group form-full">
            <label>Payment Mode &amp; Showroom</label>
            <div class="mode-showroom-row">
              ${modeChips('payment_mode', p.payment_mode || '')}
              <input class="form-control" name="showroom" list="dl-pay-showroom"
                placeholder="Showroom (optional)" value="${esc(p.showroom || '')}" autocomplete="off" />
            </div>
          </div>
          <div class="form-group form-full">
            <label>Notes</label>
            <input class="form-control" name="notes" value="${esc(p.notes || '')}" />
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-primary">Update Payment</button>
          <button type="button" class="btn btn-outline" onclick="showDetail(${borrowerId})">Cancel</button>
        </div>
      </form>
      ${showroomDatalistHtml('dl-pay-showroom')}
    </div>`;
  openModal();
}

const submitEditPayment = saveOnce(async (e, paymentId, borrowerId) => {
  const data = {};
  new FormData(e.target).forEach((v, k) => { data[k] = v; });
  if (!data.payment_mode) data.payment_mode = '';   // allow clearing
  const iso = parseUserDate(data.payment_date);
  if (!iso) { toast('Payment Date invalid. Use dd-mm-yy.', 'error'); return; }
  data.payment_date = iso;
  const was = parseFloat(e.target.querySelector('[name=amount]').defaultValue) || 0;
  if (!await okOddEntry(borrowerId, [{ date: iso, amount: parseFloat(data.amount) || 0 }], true, was)) return;
  const r = await api('update_payment', paymentId, data);
  if (r.success) { _viewDirty = true; toast('Payment updated!', 'success'); await showDetail(borrowerId); }
  else showApiError(r);
});

async function showEditPenalty(penaltyId, borrowerId) {
  let detail;
  try { detail = await api('get_borrower_detail', borrowerId); } catch (e) { return; }
  if (!detail || !detail.penalties) return;
  const p = detail.penalties.find(x => x.id === penaltyId);
  if (!p) return;
  document.getElementById('modal-inner').innerHTML = `
    <div class="mini-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
        <h3>Edit Penalty</h3>
        <button class="modal-close" onclick="showDetail(${borrowerId})">✕</button>
      </div>
      <form onsubmit="submitEditPenalty(event,${penaltyId},${borrowerId})">
        <div class="form-grid" style="margin-bottom:16px">
          <div class="form-group">
            <label>Charge Date <span class="req">*</span></label>
            <input class="form-control" name="charge_date" type="text" required maxlength="10"
              placeholder="dd-mm-yy" inputmode="numeric"
              oninput="validateDateInput(this)" value="${esc(fmtDate(p.charge_date))}" />
          </div>
          <div class="form-group">
            <label>Receipt No</label>
            <input class="form-control" name="receipt_no" value="${esc(p.receipt_no || '')}" />
          </div>
          <div class="form-group">
            <label>Amount (₹) <span class="req">*</span></label>
            <input class="form-control" name="amount" type="number" min="1" required value="${p.amount}" />
          </div>
          <div class="form-group form-full">
            <label>Notes</label>
            <input class="form-control" name="notes" value="${esc(p.notes || '')}" />
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-danger">Update Penalty</button>
          <button type="button" class="btn btn-outline" onclick="showDetail(${borrowerId})">Cancel</button>
        </div>
      </form>
    </div>`;
  openModal();
}

const submitEditPenalty = saveOnce(async (e, penaltyId, borrowerId) => {
  const data = {};
  new FormData(e.target).forEach((v, k) => { data[k] = v; });
  const iso = parseUserDate(data.charge_date);
  if (!iso) { toast('Charge Date invalid. Use dd-mm-yy.', 'error'); return; }
  data.charge_date = iso;
  if (!await okOddEntry(borrowerId, [{ date: iso, amount: 0 }], false)) return;
  const r = await api('update_penalty', penaltyId, data);
  if (r.success) { _viewDirty = true; toast('Penalty updated!', 'success'); await showDetail(borrowerId); }
  else toast('Error: ' + r.error, 'error');
});

// ── Seizing money (O/D recovery costs) ───────────────────────────
function showAddSeizing(borrowerId) {
  const today = todayDDMMYY();
  document.getElementById('modal-inner').innerHTML = `
    <div class="mini-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
        <h3>Add Seizing Money</h3>
        <button class="modal-close" onclick="showDetail(${borrowerId})">✕</button>
      </div>
      <form onsubmit="submitSeizing(event, ${borrowerId})">
        <div class="form-grid" style="margin-bottom:16px">
          <div class="form-group">
            <label>Date <span class="req">*</span></label>
            <div class="date-field">
              <input class="form-control" name="seizing_date" type="text" required maxlength="10"
                placeholder="dd-mm-yy" inputmode="numeric"
                oninput="validateDateInput(this)" value="${today}" />
              <button type="button" class="date-pick-btn" title="Pick from calendar" onclick="openDatePicker(this)">📅</button>
            </div>
          </div>
          <div class="form-group">
            <label>Amount (₹) <span class="req">*</span></label>
            <input class="form-control" name="amount" type="number" min="1" required placeholder="e.g. 1500" />
          </div>
          <div class="form-group form-full">
            <label>Reason</label>
            <input class="form-control" name="reason" placeholder="e.g. towing, garage, recovery agent" />
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-danger">Save Seizing Money</button>
          <button type="button" class="btn btn-outline" onclick="showDetail(${borrowerId})">Cancel</button>
        </div>
      </form>
    </div>`;
}

const submitSeizing = saveOnce(async (e, borrowerId) => {
  const fd = new FormData(e.target);
  const data = { borrower_id: borrowerId };
  fd.forEach((v, k) => { data[k] = v; });
  const iso = parseUserDate(data.seizing_date);
  if (!iso) { toast('Date invalid. Use dd-mm-yy.', 'error'); return; }
  data.seizing_date = iso;
  if (!await okOddEntry(borrowerId, [{ date: iso, amount: 0 }], false)) return;
  const result = await api('add_seizing', data);
  if (result.success) { _viewDirty = true; toast('Seizing money saved!', 'success'); await showDetail(borrowerId); }
  else toast('Error: ' + result.error, 'error');
});

function deleteSeizing(seizingId, borrowerId) {
  requirePasswordThen(
    'This will delete this seizing money entry.',
    'Delete this seizing money entry?',
    async (pwd) => {
      const rec = await _grabRecord(borrowerId, 'seizings', seizingId);
      const r = await api('delete_seizing', seizingId, pwd || '');
      if (r.success) {
        _viewDirty = true; showDetail(borrowerId);
        toast('Seizing entry deleted.', 'success', rec ? { label: 'Undo', onClick: () => undoSeizing(borrowerId, rec) } : null);
      } else toast('Error: ' + r.error, 'error');
    });
}

function undoSeizing(borrowerId, rec) {
  api('add_seizing', {
    borrower_id: borrowerId, seizing_date: rec.seizing_date, amount: rec.amount,
    reason: rec.reason || '',
  }).then(r => {
    if (r && r.success) { _viewDirty = true; toast('Seizing entry restored.', 'success'); showDetail(borrowerId); }
    else toast('Could not undo: ' + (r && r.error || 'unknown'), 'error');
  }).catch(() => {});
}

async function showEditSeizing(seizingId, borrowerId) {
  let detail;
  try { detail = await api('get_borrower_detail', borrowerId); } catch (e) { return; }
  if (!detail) return;
  const p = (detail.seizings || []).find(x => x.id === seizingId);
  if (!p) return;
  document.getElementById('modal-inner').innerHTML = `
    <div class="mini-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
        <h3>Edit Seizing Money</h3>
        <button class="modal-close" onclick="showDetail(${borrowerId})">✕</button>
      </div>
      <form onsubmit="submitEditSeizing(event,${seizingId},${borrowerId})">
        <div class="form-grid" style="margin-bottom:16px">
          <div class="form-group">
            <label>Date <span class="req">*</span></label>
            <input class="form-control" name="seizing_date" type="text" required maxlength="10"
              placeholder="dd-mm-yy" inputmode="numeric"
              oninput="validateDateInput(this)" value="${esc(fmtDate(p.seizing_date))}" />
          </div>
          <div class="form-group">
            <label>Amount (₹) <span class="req">*</span></label>
            <input class="form-control" name="amount" type="number" min="1" required value="${p.amount}" />
          </div>
          <div class="form-group form-full">
            <label>Reason</label>
            <input class="form-control" name="reason" value="${esc(p.reason || '')}" />
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-danger">Update Seizing Money</button>
          <button type="button" class="btn btn-outline" onclick="showDetail(${borrowerId})">Cancel</button>
        </div>
      </form>
    </div>`;
  openModal();
}

const submitEditSeizing = saveOnce(async (e, seizingId, borrowerId) => {
  const data = {};
  new FormData(e.target).forEach((v, k) => { data[k] = v; });
  const iso = parseUserDate(data.seizing_date);
  if (!iso) { toast('Date invalid. Use dd-mm-yy.', 'error'); return; }
  data.seizing_date = iso;
  if (!await okOddEntry(borrowerId, [{ date: iso, amount: 0 }], false)) return;
  const r = await api('update_seizing', seizingId, data);
  if (r.success) { _viewDirty = true; toast('Seizing money updated!', 'success'); await showDetail(borrowerId); }
  else toast('Error: ' + r.error, 'error');
});

// ── Close / reopen loan ──────────────────────────────────────────
async function confirmCloseLoan(borrowerId) {
  if (!confirm('Mark this loan as fully closed? This removes it from the overdue list.')) return;
  const r = await api('close_loan', borrowerId);
  if (r.success) { _viewDirty = true; toast('Loan marked as closed.', 'success'); closeModal(); }
  else toast('Error: ' + r.error, 'error');
}

async function reopenLoan(borrowerId) {
  const r = await api('reopen_loan', borrowerId);
  if (r.success) { _viewDirty = true; toast('Loan re-opened.', 'success'); showDetail(borrowerId); }
  else toast('Error: ' + r.error, 'error');
}

function confirmDeleteBorrower(btn) {
  const borrowerId = parseInt(btn.dataset.bid, 10);
  const name = btn.dataset.bname || 'this borrower';
  const longMsg = `PERMANENTLY DELETE "${name}"?\n\n` +
                  `This will also delete ALL their payments, penalties, and seizing money entries.\n` +
                  `This CANNOT be undone.\n\n` +
                  `Click OK to delete, Cancel to keep.`;
  // Always require the two-step confirm dialog (independent of the password
  // gate) so the user is forced to read the consequences.
  if (!confirm(longMsg)) return;
  if (!confirm(`Really delete "${name}"? Last chance — click OK to confirm.`)) return;
  requirePasswordThen(
    `This will delete borrower "${name}" and ALL their payments / penalties / seizings. It cannot be undone.`,
    `Final confirmation: delete "${name}" now?`,
    async (pwd) => {
      const r = await api('delete_borrower', borrowerId, pwd || '');
      if (r.success) {
        _viewDirty = true;
        toast(`${name} deleted permanently.`, 'success');
        closeModal();
      } else {
        toast('Error: ' + r.error, 'error');
      }
    });
}

// ── Edit borrower (from detail modal) ───────────────────────────
let _editId = null;        // borrower open in the Edit form (null = New Loan)
function editBorrower(id) {
  if (!okToLeaveForm()) return;
  closeModal();
  navigate('add');
  loadEditForm(id);
}

async function loadEditForm(borrowerId) {
  loading(true);
  let data;
  try { data = await api('get_borrower_detail', borrowerId); }
  finally { loading(false); }
  if (!data) return;
  if (currentView === 'add') renderAddBorrower({ ...data.borrower, photo: data.photo, guarantor_photo: data.guarantor_photo });
}

// ── CSV Export ───────────────────────────────────────────────────
async function exportCSV() {
  loading(true);
  let r;
  try { r = await api('export_csv'); }
  finally { loading(false); }
  if (r.success) toast(`Exported ${r.count} row(s) → ${r.path}`, 'success');
  else toast('Export failed: ' + (r.error || 'unknown'), 'error');
}

// ── Modal helpers ────────────────────────────────────────────────
function openModal() {
  document.getElementById('modal-overlay').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
  document.getElementById('modal-inner').innerHTML = '';
  // Never redraw a loan form behind the popup: it would empty what is typed.
  if (_viewDirty) { _viewDirty = false; if (currentView !== 'add') refreshCurrentView(); }
}

function handleOverlayClick(e) {
  if (e.target === document.getElementById('modal-overlay')) dismissModal();
}

// Cancel a password prompt and run its onCancel (e.g. to revert a toggle).
function pwCancel() {
  const cb = window._pwOnCancel;
  window._pwOnCancel = null;
  closeModal();
  if (cb) cb();
}

// ── Keyboard shortcuts ───────────────────────────────────────────
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') dismissModal();
  if (e.key === 'F5') { e.preventDefault(); refreshCurrentView(); }
});

// ── Portfolio view ───────────────────────────────────────────────
async function renderPortfolio() {
  const my = _navSeq;
  loading(true);
  let p;
  try { p = await api('get_portfolio_summary'); }
  finally { loading(false); }
  if (staleNav(my)) return;

  const collectedPct = p.total_payable > 0
    ? Math.min(100, Math.round((p.total_collected / p.total_payable) * 100))
    : 0;

  // ── "If every customer clears their dues" ──
  // Loan money only (principal + interest) — penalties/seizing excluded.
  const fcCollected   = p.total_collected || 0;        // already received
  const fcSettleStill = p.clear_today_still || 0;       // to close every loan TODAY
  const fcSettleTotal = p.clear_today_total || 0;       // collected + settle-still
  const fcFullTotal   = (p.full_term_total !== undefined ? p.full_term_total : p.total_payable) || 0;  // collected + running balances
  const fcFutureInt   = p.clear_future_interest || 0;   // interest skipped by settling today
  const fcStillOwing  = p.active_loans || 0;            // customers who haven't cleared yet
  const fcFullyDone   = fcSettleStill <= 0 && fcSettleTotal > 0;

  // Cache the payload so the month selector can re-render without refetching.
  window._portfolioData = p;
  window._selMonth = (p.this_month || {}).month || '';
  const nowLabel = (p.this_month || {}).label || '';

  // ── Interest earned vs expected ──
  const intExp = p.total_interest_expected || 0;
  const intEarned = p.total_interest_earned || 0;
  const intPct = intExp > 0 ? Math.min(100, Math.round((intEarned / intExp) * 100)) : 0;

  // ── 6-month collection trend (bars scaled to the biggest month) ──
  const monthly = p.monthly || [];
  const maxC = Math.max(1, ...monthly.map(m => m.collected || 0));
  const trendBars = monthly.map(m => {
    const w = Math.round(((m.collected || 0) / maxC) * 100);
    const isNow = m.label === nowLabel;
    return `
      <div class="mtrend-row">
        <div class="mtrend-label">${esc(m.label)}${isNow ? ' •' : ''}</div>
        <div class="mtrend-bar-wrap"><div class="mtrend-bar${isNow ? ' now' : ''}" style="width:${w}%"></div></div>
        <div class="mtrend-val">${money(m.collected || 0)}<span class="mtrend-int">int ${money(m.interest || 0)}</span></div>
      </div>`;
  }).join('');

  // ── Collections by showroom (all-time) ──
  const shRows = (p.by_showroom || []).map(r => `
    <tr>
      <td><strong>${esc(r.showroom)}</strong></td>
      <td>${r.loans}</td>
      <td>${money(r.principal)}</td>
      <td>${money(r.collected)}</td>
      <td>${r.outstanding > 0 ? money(r.outstanding) : '—'}</td>
    </tr>`).join('') || '<tr class="no-data"><td colspan="5">No showroom data yet.</td></tr>';

  // ── Loan health breakdown (counts + still-owed per status) ──
  const sb = p.status_breakdown || {};
  const sbDefs = [
    ['overdue', 'danger',  'Behind on payments'],
    ['on_time', 'success', 'Paying on schedule'],
    ['advance', 'primary', 'Paid ahead'],
    ['closed',  'gray',    'Nothing left to collect'],
  ];
  const sbTotal = sbDefs.reduce((t, [k]) => t + ((sb[k] || {}).count || 0), 0) || 1;
  const healthCards = sbDefs.map(([k, cls, sub]) => {
    const r = sb[k] || { label: k, count: 0, outstanding: 0 };
    const owed = (k !== 'closed' && r.outstanding > 0) ? money(r.outstanding) + ' owed' : sub;
    return `
      <div class="stat-card ${cls}">
        <div class="stat-label">${esc(r.label || k)}</div>
        <div class="stat-value ${cls === 'gray' ? '' : cls}" style="font-size:22px">${r.count}</div>
        <div class="stat-sub">${owed}</div>
      </div>`;
  }).join('');
  const healthBar = sbDefs.map(([k, cls]) => {
    const pct = Math.round(((sb[k] || {}).count || 0) / sbTotal * 100);
    return pct > 0 ? `<div class="lh-seg lh-${cls}" style="width:${pct}%" title="${esc((sb[k] || {}).label || k)}: ${(sb[k] || {}).count || 0}"></div>` : '';
  }).join('');

  // ── Key numbers (KPIs) ──
  const kpis = [
    [money(p.avg_loan || 0), 'Average loan size'],
    [(p.avg_rate || 0).toFixed(0) + '%', 'Avg interest rate / yr'],
    [Math.round(p.avg_period || 0) + ' mo', 'Avg loan period'],
    [money(p.biggest_loan || 0), 'Biggest single loan'],
  ];
  const kpiHtml = kpis.map(([v, l]) =>
    `<div class="kpi"><div class="kpi-val">${v}</div><div class="kpi-label">${l}</div></div>`).join('');

  // ── Cash-flow forecast (money coming in soon) ──
  const up = p.upcoming || {};
  const upRows = (up.list || []).map(u => `
    <div class="up-row clickable" onclick="showDetail(${u.borrower_id})">
      <span class="up-name">${esc(u.name)}</span>
      <span class="up-when">${u.days_until === 0 ? 'today' : u.days_until === 1 ? 'tomorrow' : 'in ' + u.days_until + ' days'} · ${fmtDate(u.due_date)}</span>
      <span class="up-amt">${money(u.amount)}</span>
    </div>`).join('') || '<div class="fc-empty" style="padding:14px 20px">No installments due in the near future.</div>';

  document.getElementById('view').innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">Portfolio Summary</div>
        <div class="page-subtitle">Overall health of your lending book</div>
      </div>
    </div>

    <div class="card fc2-card">
      <div class="card-header"><span class="card-title">💰 If Every Customer Clears Their Dues</span></div>
      <div class="fc2-grid">

        <div class="fc2-panel today">
          <div class="fc2-head">🟢 If everyone pays off TODAY</div>
          <div class="fc2-hero">${money(fcSettleTotal)}</div>
          <div class="fc2-herosub">total money you'd have in hand</div>
          <div class="fc2-break">
            <div class="fc2-bit">
              <div class="fc2-bit-val">${money(fcCollected)}</div>
              <div class="fc2-bit-lbl">already in hand</div>
            </div>
            <div class="fc2-op">+</div>
            <div class="fc2-bit">
              <div class="fc2-bit-val">${money(fcSettleStill)}</div>
              <div class="fc2-bit-lbl">still to collect</div>
            </div>
          </div>
          <div class="fc2-foot">Early payoff — you don't charge interest for the months not yet used.</div>
        </div>

        <div class="fc2-panel fullterm">
          <div class="fc2-head">📅 If they keep paying till the END</div>
          <div class="fc2-hero">${money(fcFullTotal)}</div>
          <div class="fc2-herosub">total money you'd have in hand</div>
          <div class="fc2-extra">${fcFutureInt > 0 ? `+ ${money(fcFutureInt)} more than paying off today` : 'same as paying off today'}</div>
          <div class="fc2-foot">The extra is the interest from the remaining months of each loan.</div>
        </div>

      </div>
      <div class="fc2-note">
        ${fcFullyDone
          ? `🎉 Everyone has cleared their dues — you've received <strong>${money(fcSettleTotal)}</strong>.`
          : `<strong>${fcStillOwing}</strong> customer(s) still owe you. Penalties &amp; seizing money are not counted here.`}
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:16px">
      <div class="stat-card primary">
        <div class="stat-label">Total Capital Lent</div>
        <div class="stat-value primary" style="font-size:22px">${money(p.total_principal)}</div>
        <div class="stat-sub">${p.total_loans} loan(s) total</div>
      </div>
      <div class="stat-card primary">
        <div class="stat-label">Total Payable (with interest)</div>
        <div class="stat-value primary" style="font-size:22px">${money(p.total_payable)}</div>
        <div class="stat-sub">Principal + flat interest</div>
      </div>
      <div class="stat-card gray">
        <div class="stat-label">Loans</div>
        <div class="stat-value" style="font-size:22px">${p.active_loans} active · ${p.closed_loans} closed</div>
        <div class="stat-sub">${p.total_loans} total</div>
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat-card primary">
        <div class="stat-label">Total Collected</div>
        <div class="stat-value primary" style="font-size:22px">${money(p.total_collected)}</div>
        <div class="stat-sub">${collectedPct}% of total payable recovered</div>
      </div>
      <div class="stat-card ${p.total_outstanding > 0 ? 'danger' : 'gray'}">
        <div class="stat-label">Outstanding (still owed)</div>
        <div class="stat-value ${p.total_outstanding > 0 ? 'danger' : ''}" style="font-size:22px">${money(p.total_outstanding)}</div>
        <div class="stat-sub">Balance left on all running loans</div>
      </div>
      <div class="stat-card ${p.overdue_count > 0 ? 'danger' : 'gray'}">
        <div class="stat-label">Overdue</div>
        <div class="stat-value ${p.overdue_count > 0 ? 'danger' : ''}" style="font-size:22px">${money(p.total_overdue_amount)}</div>
        <div class="stat-sub">${p.overdue_count} borrower(s) behind on payments</div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-header"><span class="card-title">Loan Health — Where Your Book Stands</span></div>
      <div style="padding:16px 20px 6px">
        <div class="lh-bar">${healthBar}</div>
      </div>
      <div class="stat-grid" style="grid-template-columns:repeat(4,1fr);padding:6px 20px 18px;gap:12px">
        ${healthCards}
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-header"><span class="card-title">Key Numbers</span></div>
      <div class="kpi-row">${kpiHtml}</div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-header"><span class="card-title">Money Coming In Soon — Cash-Flow Forecast</span></div>
      <div class="stat-grid" style="grid-template-columns:repeat(2,1fr);padding:18px 20px 8px;gap:12px">
        <div class="stat-card success">
          <div class="stat-label">Expected Next 7 Days</div>
          <div class="stat-value success" style="font-size:22px">${money(up.due_7 || 0)}</div>
          <div class="stat-sub">${up.due_7_count || 0} installment(s) due</div>
        </div>
        <div class="stat-card primary">
          <div class="stat-label">Expected Next 30 Days</div>
          <div class="stat-value primary" style="font-size:22px">${money(up.due_30 || 0)}</div>
          <div class="stat-sub">${up.due_30_count || 0} installment(s) due</div>
        </div>
      </div>
      <div class="up-list">${upRows}</div>
    </div>

    <div id="month-section">${renderMonthSection(p.this_month)}</div>

    <div class="card" style="margin-top:16px">
      <div class="card-header"><span class="card-title">Last 6 Months — Collection Trend</span></div>
      <div style="padding:18px 24px">
        ${trendBars || '<div style="color:var(--text-muted);font-size:13px">No collection data.</div>'}
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-header"><span class="card-title">Interest — Earned vs Expected</span></div>
      <div style="padding:20px 24px">
        <div style="display:flex;justify-content:space-between;font-size:13px;color:var(--text-muted);margin-bottom:8px">
          <span>Earned so far: <strong style="color:var(--success)">${money(intEarned)}</strong></span>
          <span>${intPct}%</span>
          <span>Total expected: <strong>${money(intExp)}</strong></span>
        </div>
        <div style="height:14px;background:var(--border);border-radius:999px;overflow:hidden">
          <div style="height:100%;width:${intPct}%;background:var(--success);border-radius:999px;transition:width 0.5s"></div>
        </div>
        <div style="font-size:12px;color:var(--text-muted);margin-top:8px">Interest is the profit baked into each loan (total payable − principal). "Earned" is the share already collected.</div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-header"><span class="card-title">Collections by Showroom (all-time)</span></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Showroom</th><th>Loans</th><th>Principal Lent</th>
              <th>Collected (all-time)</th><th>Outstanding</th>
            </tr>
          </thead>
          <tbody>${shRows}</tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-top:24px">
      <div class="card-header"><span class="card-title">Penalties &amp; Recovery Costs (O/D)</span></div>
      <div class="recovery-grid">
        <div class="recovery-item">
          <div class="recovery-val">${money(p.total_penalties)}</div>
          <div class="recovery-label">Penalties collected — O/D charges across all borrowers</div>
        </div>
        <div class="recovery-item">
          <div class="recovery-val">${money(p.total_seizings || 0)}</div>
          <div class="recovery-label">Seizing money spent — towing / recovery / garage</div>
        </div>
      </div>
    </div>
  `;
}

// The month-selectable "Earnings" block. `m` is a month-breakdown object
// (shape of get_portfolio_summary()['this_month'] / get_month_summary()).
function renderMonthSection(m) {
  m = m || {};
  const p = window._portfolioData || {};
  const sel = window._selMonth || m.month || '';
  const months = (p.available_months && p.available_months.length)
    ? p.available_months
    : [{ month: m.month, label: m.label }];
  const opts = months.map(o =>
    `<option value="${esc(o.month)}" ${o.month === sel ? 'selected' : ''}>${esc(o.label)}</option>`).join('');

  const byModeStr = (m.by_mode && m.by_mode.length)
    ? m.by_mode.map(x => `${esc(x.mode)}: <strong>${money(x.amount)}</strong>`).join('&nbsp;&nbsp;·&nbsp;&nbsp;')
    : 'No payments in this month';

  const shList = (m.by_showroom && m.by_showroom.length)
    ? m.by_showroom.map(x => `
        <div class="msh-row">
          <span class="msh-name">${esc(x.showroom)}</span>
          <span class="msh-amt">${money(x.amount)}</span>
        </div>`).join('')
    : '<div class="fc-empty">No collection from any showroom in this month.</div>';

  return `
    <div class="section-heading month-heading">
      <span>Earnings for</span>
      <select class="filter-select" id="month-select" onchange="selectPortfolioMonth(this.value)">${opts}</select>
    </div>
    <div class="stat-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:8px">
      <div class="stat-card success">
        <div class="stat-label">Collected</div>
        <div class="stat-value success" style="font-size:22px">${money(m.collected || 0)}</div>
        <div class="stat-sub">${m.payments_count || 0} payment(s)</div>
      </div>
      <div class="stat-card success">
        <div class="stat-label">Interest Earned</div>
        <div class="stat-value success" style="font-size:22px">${money(m.interest || 0)}</div>
        <div class="stat-sub">Interest portion of the collection</div>
      </div>
      <div class="stat-card gray">
        <div class="stat-label">Principal Returned</div>
        <div class="stat-value" style="font-size:22px">${money(m.principal || 0)}</div>
        <div class="stat-sub">Capital recovered</div>
      </div>
      <div class="stat-card ${(m.penalties || m.seizings) ? 'primary' : 'gray'}">
        <div class="stat-label">Penalty / Seizing</div>
        <div class="stat-value" style="font-size:22px">${money(m.penalties || 0)} <span style="font-size:13px;color:var(--text-muted)">/ ${money(m.seizings || 0)}</span></div>
        <div class="stat-sub">Penalties collected / seizing spent</div>
      </div>
    </div>
    <div class="card" style="margin-bottom:8px">
      <div style="padding:12px 20px;font-size:13px;color:var(--text-muted)">
        <strong style="color:var(--text)">By payment mode:</strong>&nbsp;&nbsp;${byModeStr}
      </div>
    </div>
    <div class="card" style="margin-bottom:24px">
      <div class="card-header"><span class="card-title">Collected by Showroom — ${esc(m.label || '')}</span></div>
      <div class="msh-list">${shList}</div>
    </div>`;
}

async function selectPortfolioMonth(ym) {
  window._selMonth = ym;
  const slot = document.getElementById('month-section');
  if (!slot) return;
  let m;
  // The current month is already in the cached payload — no need to refetch it.
  const p = window._portfolioData || {};
  if (p.this_month && p.this_month.month === ym) {
    m = p.this_month;
  } else {
    loading(true);
    try { m = await api('get_month_summary', ym); }
    finally { loading(false); }
  }
  slot.innerHTML = renderMonthSection(m);
}

// ── Collections (day book) ───────────────────────────────────────
// Every payment / penalty / seizing entry between two dates, across all
// borrowers, with totals by type, by payment mode and by day.
const COL_PRESETS = [
  ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'],
  ['month', 'This month'], ['lastmonth', 'Last month'], ['all', 'All time'], ['custom', 'Pick dates…'],
];
let _col = { preset: 'today', from: '', to: '', kind: 'all', mode: '', showroom: '', q: '' };
let _colData = null;

function colRange(preset) {
  const t = todayISO();
  const [y, m] = t.split('-').map(Number);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  switch (preset) {
    case 'today': return [t, t];
    case 'yesterday': { const d = addDaysISO(t, -1); return [d, d]; }
    case 'week': return [addDaysISO(t, -6), t];
    case 'month': return [first, t];
    case 'lastmonth': {
      const lastEnd = addDaysISO(first, -1);
      return [lastEnd.slice(0, 8) + '01', lastEnd];
    }
    case 'all': return ['1900-01-01', t];
    default: return [_col.from || t, _col.to || t];
  }
}

// Open the Collections screen on a preset (used by Dashboard cards).
function openCollections(preset) {
  _col = { preset: preset || 'today', from: '', to: '', kind: 'all', mode: '', showroom: '', q: '' };
  navigate('collections');
}

async function renderCollections() {
  const [from, to] = colRange(_col.preset);
  _col.from = from; _col.to = to;
  const my = _navSeq;
  loading(true);
  let r;
  try { r = await api('get_collections', from, to); }
  finally { loading(false); }
  if (staleNav(my)) return;
  if (!r || !r.success) { renderErrorState(r && r.error); return; }
  _colData = r;
  const showrooms = [...new Set(r.rows.map(x => (x.showroom || '').trim()).filter(Boolean))].sort();
  const rangeLbl = from === to ? fmtDate(from) : (_col.preset === 'all' ? 'All time' : `${fmtDate(from)} → ${fmtDate(to)}`);

  document.getElementById('view').innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">🧾 Collections — Day Book</div>
        <div class="page-subtitle">Every payment received, from every borrower, by date · <b>${rangeLbl}</b></div>
      </div>
      <div class="header-actions">
        <button class="btn btn-primary" onclick="openRecordPayment()">₹ Record Payment</button>
        <button class="btn btn-outline" onclick="exportCollectionsExcel()" title="Save the rows shown as an Excel (CSV) file in Downloads">⬇ Excel</button>
        <button class="btn btn-outline" onclick="printCollections()" title="Print or save as PDF">🖨 Print</button>
      </div>
    </div>
    <div class="chip-row">
      ${COL_PRESETS.map(([k, l]) => `<button class="qchip ${_col.preset === k ? 'active' : ''}" onclick="setColPreset('${k}')">${l}</button>`).join('')}
    </div>
    <div class="col-custom ${_col.preset === 'custom' ? '' : 'hidden'}">
      <label>From</label>
      <div class="date-field"><input class="form-control" id="col-from" type="text" maxlength="10" placeholder="dd-mm-yy"
        value="${esc(fmtDate(from))}" oninput="validateDateInput(this)" /><button type="button" class="date-pick-btn" onclick="openDatePicker(this)" title="Pick from calendar">📅</button></div>
      <label>To</label>
      <div class="date-field"><input class="form-control" id="col-to" type="text" maxlength="10" placeholder="dd-mm-yy"
        value="${esc(fmtDate(to))}" oninput="validateDateInput(this)" /><button type="button" class="date-pick-btn" onclick="openDatePicker(this)" title="Pick from calendar">📅</button></div>
      <button class="btn btn-primary btn-sm" onclick="applyColCustom()">Show</button>
    </div>
    <div class="col-filters">
      <select class="filter-select" onchange="_col.kind=this.value; drawCollections()" title="What kind of entries to show">
        <option value="all" ${_col.kind === 'all' ? 'selected' : ''}>All entries</option>
        <option value="payment" ${_col.kind === 'payment' ? 'selected' : ''}>💵 Installment payments only</option>
        <option value="penalty" ${_col.kind === 'penalty' ? 'selected' : ''}>⚠ Penalties only</option>
        <option value="seizing" ${_col.kind === 'seizing' ? 'selected' : ''}>🚚 Seizing spent only</option>
      </select>
      <select class="filter-select" onchange="_col.mode=this.value; drawCollections()" title="Payment mode">
        <option value="">Any payment mode</option>
        ${PAYMENT_MODES.map(m => `<option value="${m.value}" ${_col.mode === m.value ? 'selected' : ''}>${m.icon} ${m.label}</option>`).join('')}
        <option value="__none" ${_col.mode === '__none' ? 'selected' : ''}>Mode not recorded</option>
      </select>
      <select class="filter-select" onchange="_col.showroom=this.value; drawCollections()" title="Borrower's showroom">
        <option value="">Any showroom</option>
        ${showrooms.map(v => `<option value="${esc(v)}" ${_col.showroom === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
      </select>
      <input class="search-input" id="col-q" type="text" placeholder="Search name, book no, receipt…" value="${esc(_col.q)}"
        oninput="_col.q=this.value; drawCollections()" />
    </div>
    <div id="col-body"></div>`;
  drawCollections();
}

function setColPreset(k) {
  _col.preset = k;
  if (k === 'custom') {
    // Just reveal the date boxes; keep the current range until "Show" is clicked.
    document.querySelectorAll('.chip-row .qchip').forEach((el, i) => el.classList.toggle('active', COL_PRESETS[i][0] === k));
    const box = document.querySelector('.col-custom');
    if (box) box.classList.remove('hidden');
    return;
  }
  renderCollections();
}
function applyColCustom() {
  const f = parseUserDate(document.getElementById('col-from').value);
  const t = parseUserDate(document.getElementById('col-to').value);
  if (!f || !t) { toast('Please enter both dates as dd-mm-yy.', 'error'); return; }
  _col.preset = 'custom';
  _col.from = f <= t ? f : t; _col.to = f <= t ? t : f;
  renderCollections();
}

function colFilteredRows() {
  const rows = (_colData && _colData.rows) || [];
  const q = (_col.q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(x => {
    if (_col.kind !== 'all' && x.kind !== _col.kind) return false;
    if (_col.mode) {
      if (x.kind !== 'payment') return false;
      if (_col.mode === '__none' ? !!x.mode : x.mode !== _col.mode) return false;
    }
    if (_col.showroom && (x.showroom || '').trim() !== _col.showroom) return false;
    if (q.length) {
      const hay = [x.name, x.book_ref, x.receipt_no, x.phone, x.notes, x.address].map(v => (v || '').toString().toLowerCase());
      if (!q.every(t => hay.some(h => h.includes(t)))) return false;
    }
    return true;
  });
}

function drawCollections() {
  const body = document.getElementById('col-body');
  if (!body) return;
  const rows = colFilteredRows();
  const pays = rows.filter(x => x.kind === 'payment');
  const pens = rows.filter(x => x.kind === 'penalty');
  const seiz = rows.filter(x => x.kind === 'seizing');
  const tot = a => a.reduce((t, x) => t + x.amount, 0);
  const tPay = tot(pays), tPen = tot(pens), tSeiz = tot(seiz);
  const tInt = pays.reduce((t, x) => t + (x.interest || 0), 0);

  const byMode = {};
  pays.forEach(x => { const k = x.mode || 'Not recorded'; byMode[k] = (byMode[k] || 0) + x.amount; });
  const modeHtml = Object.keys(byMode).length
    ? Object.entries(byMode).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
        `<span class="mode-total">${k === 'Not recorded' ? '❔ Not recorded' : modeIconFor(k) + ' ' + esc(k)} <b>${money(v)}</b></span>`).join('')
    : '<span class="t-muted">No installment payments in this view</span>';

  // Day-by-day totals (newest first) when the range covers more than one day.
  const days = {};
  rows.forEach(x => {
    const d = days[x.date] || (days[x.date] = { n: 0, pay: 0, pen: 0, seiz: 0 });
    if (x.kind === 'payment') { d.n++; d.pay += x.amount; }
    else if (x.kind === 'penalty') d.pen += x.amount;
    else d.seiz += x.amount;
  });
  const dayKeys = Object.keys(days).sort().reverse();
  const dayTable = dayKeys.length > 1 ? `
    <details class="card table-toggle" ${dayKeys.length <= 31 ? 'open' : ''}>
      <summary>📅 Day-by-day totals (${dayKeys.length} days)</summary>
      <div class="table-wrap"><table class="data-table compact">
        <thead><tr><th>Date</th><th class="num">Payments</th><th class="num">Installments</th><th class="num">Penalties</th><th class="num">Seizing spent</th><th class="num">Net cash in</th></tr></thead>
        <tbody>${dayKeys.map(k => { const d = days[k]; return `<tr><td>${fmtDate(k)} <span class="t-muted">${new Date(k + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short' })}</span></td><td class="num">${d.n}</td><td class="num">${money(d.pay)}</td><td class="num">${money(d.pen)}</td><td class="num">${money(d.seiz)}</td><td class="num"><b>${money(d.pay + d.pen - d.seiz)}</b></td></tr>`; }).join('')}</tbody>
      </table></div>
    </details>` : '';

  const kindPill = { payment: '<span class="pill pill-success">Installment</span>', penalty: '<span class="pill pill-warn">Penalty</span>', seizing: '<span class="pill pill-danger">Seizing spent</span>' };
  const list = rows.length ? rows.map(x => `
    <tr onclick="showDetail(${x.borrower_id})" title="Open ${esc(x.name)}">
      <td>${fmtDate(x.date)}</td>
      <td>${x.receipt_no ? `<span class="mono">${esc(x.receipt_no)}</span>` : '<span class="t-muted">—</span>'}</td>
      <td><strong>${esc(x.name)}</strong> ${x.book_ref ? `<span class="book-ref-tag">${esc(x.book_ref)}</span>` : ''}${x.showroom ? `<div class="cell-sub">🏪 ${esc(x.showroom)}</div>` : ''}</td>
      <td>${kindPill[x.kind]}${x.installment_label ? `<div class="cell-sub">${esc(x.installment_label)}</div>` : ''}</td>
      <td>${x.kind === 'payment' ? (modePill(x.mode) || '<span class="t-muted">—</span>') : ''}</td>
      <td class="num"><b class="${x.kind === 'seizing' ? 't-danger' : ''}">${x.kind === 'seizing' ? '−' : ''}${money(x.amount)}</b></td>
      <td class="cell-notes">${esc(x.notes) || ''}</td>
    </tr>`).join('')
    : `<tr class="no-data"><td colspan="7"><div class="nd-big">No entries in this period.</div><div>Pick another date range above.</div></td></tr>`;

  body.innerHTML = `
    <div class="kpi-grid five">
      ${kpi({ label: '💵 Installments received', value: money(tPay), sub: `${pays.length} payment${pays.length !== 1 ? 's' : ''}`, cls: 'k-success' })}
      ${kpi({ label: '📈 Interest part (profit)', value: money(tInt), sub: `principal back ${money(Math.max(0, tPay - tInt))}`, cls: 'k-primary',
              tip: 'Each payment split into interest and principal using that loan\'s own interest ratio' })}
      ${kpi({ label: '⚠ Penalties collected', value: money(tPen), sub: `${pens.length} entr${pens.length !== 1 ? 'ies' : 'y'}`, cls: 'k-warn' })}
      ${kpi({ label: '🚚 Seizing spent', value: money(tSeiz), sub: `${seiz.length} entr${seiz.length !== 1 ? 'ies' : 'y'}`, cls: 'k-danger' })}
      ${kpi({ label: '🏦 Net cash in', value: money(tPay + tPen - tSeiz), sub: 'installments + penalties − seizing', cls: 'k-violet' })}
    </div>
    <div class="card mode-strip"><b>By payment mode:</b> ${modeHtml}</div>
    ${dayTable}
    <div class="card">
      <div class="card-header"><span class="card-title">All entries (${rows.length})</span><span class="sec-hint">Click a row to open the borrower</span></div>
      <div class="table-wrap table-scroll-full"><table class="data-table">
        <thead><tr><th>Date</th><th>Receipt</th><th>Borrower</th><th>Type</th><th>Mode</th><th class="num">Amount</th><th>Notes</th></tr></thead>
        <tbody>${list}</tbody>
      </table></div>
    </div>`;
}

async function exportCollectionsExcel() {
  const rows = colFilteredRows();
  if (!rows.length) { toast('Nothing to export in this view.', 'error'); return; }
  const kindName = { payment: 'Installment', penalty: 'Penalty', seizing: 'Seizing spent' };
  const headers = ['Date', 'Receipt No', 'Borrower', 'Book No', 'Phone', 'Showroom', 'Type', 'Mode', 'Amount', 'Interest part', 'Installment label', 'Notes'];
  const data = rows.map(x => [fmtDate(x.date), x.receipt_no || '', x.name, x.book_ref, x.phone, x.showroom,
    kindName[x.kind], x.mode || '', Math.round(x.kind === 'seizing' ? -x.amount : x.amount),
    Math.round(x.interest || 0), x.installment_label || '', x.notes || '']);
  loading(true);
  let r;
  try { r = await api('export_rows_csv', 'collections', headers, data); }
  catch (_) { return; }
  finally { loading(false); }
  if (r && r.success) toast(`Saved ${r.count} row(s) → ${r.path}`, 'success');
  else toast('Export failed: ' + (r && r.error || 'unknown'), 'error');
}

function printCollections() {
  const rows = colFilteredRows();
  if (!rows.length) { toast('Nothing to print in this view.', 'error'); return; }
  const biz = (window.BUSINESS_NAME || '').trim();
  const pays = rows.filter(x => x.kind === 'payment'), pens = rows.filter(x => x.kind === 'penalty'), seiz = rows.filter(x => x.kind === 'seizing');
  const tot = a => a.reduce((t, x) => t + x.amount, 0);
  const range = _col.from === _col.to ? fmtDate(_col.from) : (_col.preset === 'all' ? 'All time' : `${fmtDate(_col.from)} to ${fmtDate(_col.to)}`);
  const kindName = { payment: 'Installment', penalty: 'Penalty', seizing: 'Seizing spent' };
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Collections ${esc(range)}</title>
  <style>@page{size:A4;margin:10mm}body{font:10pt 'Segoe UI','Nirmala UI',Arial,sans-serif;color:#111}
  h1{font-size:15pt;margin:0}.meta{color:#555;margin:2px 0 10px}.tot{display:flex;gap:18px;margin:8px 0 12px;flex-wrap:wrap}
  .tot div{border:1px solid #bbb;border-radius:6px;padding:6px 10px}table{width:100%;border-collapse:collapse}
  th,td{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left}th{background:#f0f0f0}td.n,th.n{text-align:right}
  .toolbar{margin-bottom:10px}@media print{.toolbar{display:none}}</style></head><body>
  <div class="toolbar"><button onclick="window.print()">🖨 Print / Save as PDF</button> <button onclick="window.close()">Close</button></div>
  <h1>${biz ? esc(biz) + ' — ' : ''}Collections</h1><div class="meta">${esc(range)} · printed ${fmtDate(todayISO())}</div>
  <div class="tot"><div>Installments: <b>${money(tot(pays))}</b> (${pays.length})</div><div>Penalties: <b>${money(tot(pens))}</b></div>
  <div>Seizing spent: <b>${money(tot(seiz))}</b></div><div>Net cash in: <b>${money(tot(pays) + tot(pens) - tot(seiz))}</b></div></div>
  <table><thead><tr><th>#</th><th>Date</th><th>Receipt</th><th>Borrower</th><th>Book</th><th>Type</th><th>Mode</th><th class="n">Amount</th></tr></thead><tbody>
  ${rows.map((x, i) => `<tr><td>${i + 1}</td><td style="white-space:nowrap">${fmtDate(x.date)}</td><td>${esc(x.receipt_no || '')}</td><td>${esc(x.name)}</td><td>${esc(x.book_ref)}</td><td>${kindName[x.kind]}</td><td>${esc(x.mode || '')}</td><td class="n">${x.kind === 'seizing' ? '−' : ''}${money(x.amount)}</td></tr>`).join('')}
  </tbody></table><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),300));<\/script></body></html>`;
  const win = window.open('', '_blank', 'width=1000,height=800');
  if (!win) { toast('Pop-up blocked. Allow pop-ups for this app and try again.', 'error'); return; }
  win.document.open(); win.document.write(html); win.document.close();
}

// ── Payment Schedule modal ───────────────────────────────────────
async function showPaymentSchedule(borrowerId) {
  loading(true);
  let detail, schedule;
  try {
    [detail, schedule] = await Promise.all([
      api('get_borrower_detail', borrowerId),
      api('get_payment_schedule', borrowerId),
    ]);
  } finally { loading(false); }
  if (!detail) return;
  if (!Array.isArray(schedule)) schedule = [];

  const { borrower: b, summary: s } = detail;
  // Nothing is overdue or still to come on a closed loan: it was paid in full
  // (a few rupees of rounding aside), or closed early with the rest let go.
  if (s.closed) {
    schedule = schedule.map(i => i.status === 'paid' ? i : { ...i, status: s.remaining < 0.01 ? 'paid' : 'closed' });
  }

  const statusIcon = { paid: '✅', overdue: '❌', upcoming: '⏳', closed: '✔' };
  const statusLabel = { paid: 'Paid', overdue: 'Overdue', upcoming: 'Upcoming', closed: 'Loan closed' };
  const rowCls = { paid: '', overdue: 'row-overdue', upcoming: '', closed: '' };

  const rows = schedule.map(inst => `
    <tr class="${rowCls[inst.status]}">
      <td style="font-weight:600;color:var(--text-muted)">${inst.no}</td>
      <td>${fmtDate(inst.due_date)}</td>
      <td>${money(inst.amount)}</td>
      <td style="font-size:12px;color:var(--text-muted)">${money(inst.expected_cumulative)}</td>
      <td>${statusIcon[inst.status]} <span style="font-size:12px">${statusLabel[inst.status]}</span></td>
    </tr>`).join('');

  const paid = schedule.filter(i => i.status === 'paid').length;
  const overdue = schedule.filter(i => i.status === 'overdue').length;
  const upcoming = schedule.filter(i => i.status === 'upcoming').length;

  document.getElementById('modal-inner').innerHTML = `
    <div style="padding:24px 28px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
        <div>
          <div style="font-size:18px;font-weight:700">${esc(b.name)} — Payment Schedule</div>
          <div style="font-size:13px;color:var(--text-muted);margin-top:2px">
            ${esc(b.vehicle_no) || ''} &nbsp;·&nbsp; ${s.period_months} installments of ${money(s.installment_amount)}
          </div>
        </div>
        <button class="modal-close" onclick="showDetail(${b.id})">✕</button>
      </div>

      <div style="display:flex;gap:16px;margin:16px 0;flex-wrap:wrap">
        <span class="badge badge-success">✅ Paid: ${paid}</span>
        ${s.closed ? '<span class="badge badge-gray">✔ Loan closed</span>' : `<span class="badge badge-danger">❌ Overdue: ${overdue}</span>
        <span class="badge badge-gray">⏳ Upcoming: ${upcoming}</span>`}
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>#</th><th>Due Date</th><th>Amount</th>
              <th>Cumulative Expected</th><th>Status</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>

      <div style="margin-top:16px;display:flex;gap:10px">
        <button class="btn btn-outline" onclick="showDetail(${b.id})">← Back to Details</button>
      </div>
    </div>`;
}

// ── Bootstrap ────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  refreshHasPassword();   // load password state so delete prompts know whether to ask
  loadAppSettings();      // text size + business name
  navigate('dashboard');
  checkBackupHealth();
});

// Enter / Space on a clickable card (role=button) works like a click.
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute &&
      e.target.getAttribute('role') === 'button' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    e.target.click();
  }
});

// Prevent mouse-wheel from silently changing a focused number input.
document.addEventListener('wheel', e => {
  if (e.target && e.target.type === 'number' && document.activeElement === e.target) {
    e.target.blur();
  }
}, { passive: true });

// Block keyboard up/down/PgUp/PgDn on number inputs — only manual typing
// should change the value. Tab, Enter, Backspace, Delete, ←/→ still work.
document.addEventListener('keydown', e => {
  if (e.target && e.target.type === 'number') {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' ||
        e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
    }
  }
});

// Tells the local server that this window is open, so that closing it closes the
// program too. One request is held open for as long as the window exists: unlike
// a timer, Edge does not slow it down in a minimized window.
async function _holdOpen() {
  for (;;) {
    try {
      const res = await fetch('/alive', { method: 'POST', headers: { 'X-Session-Token': window.SESSION_TOKEN || '' } });
      const body = res.body.getReader();
      while (!(await body.read()).done);
    } catch (_) {}
    await new Promise(r => setTimeout(r, 2000));
  }
}
_holdOpen();

// True when the program answers.
async function _heartbeat() {
  try {
    const res = await fetch('/heartbeat', { method: 'POST', headers: { 'X-Session-Token': window.SESSION_TOKEN || '' } });
    if (!res.ok) return false;
  } catch (_) { return false; }
  const box = document.getElementById('app-stopped');
  if (box) box.remove();
  return true;
}
setInterval(_heartbeat, 5000);
window.addEventListener('pagehide', () => {
  fetch('/bye', { method: 'POST', keepalive: true, headers: { 'X-Session-Token': window.SESSION_TOKEN || '' } }).catch(() => {});
});
