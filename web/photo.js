'use strict';

// ── Borrower photos + village QR codes (v1.41) ───────────────────
// A chosen picture is shrunk in the browser to two JPEGs before saving:
// `full` for the borrower screen / PDF card, `thumb` for lists.
// Each loan has two: the owner of the bike (the borrower) and the guarantor.
const PH_WHO = { owner: 'Owner', guarantor: 'Guarantor' };
let _thumbs = null;        // { borrower_id: dataURL }, loaded once and kept fresh
let _formPhoto = {};       // New Loan / Edit form, saved with it: { owner / guarantor: {full, thumb}, or null = removed }

async function loadThumbs() {
  if (!_thumbs) _thumbs = await api('get_photo_thumbs');
}

// Small round photo, or the first letter of the name when there is none.
function thumbHtml(s) {
  const src = _thumbs && _thumbs[s.borrower_id];
  return src ? `<img class="ph" src="${src}" alt="" />`
    : `<span class="ph">${esc([...(s.name || '?').trim()][0])}</span>`;
}

function shrinkPhoto(img, max, quality) {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d');
  g.fillStyle = '#fff';                       // transparent PNGs would turn black
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

// Picture file → {full, thumb}, or null (with a message) when it is no picture.
async function readPhoto(file) {
  let img;
  try { img = await createImageBitmap(file); }
  catch (_) { toast('This picture cannot be opened. Please use a JPG or PNG photo.', 'error'); return null; }
  return { full: shrinkPhoto(img, 900, 0.85), thumb: shrinkPhoto(img, 128, 0.8) };
}

// photo = {full, thumb}, or null to remove. Returns true when saved.
async function savePhoto(borrowerId, who, photo) {
  let r;
  try { r = await api('set_photo', borrowerId, photo, who); } catch (_) { return false; }
  if (!r.success) { showApiError(r); return false; }
  if (_thumbs && who === 'owner') { if (photo) _thumbs[borrowerId] = photo.thumb; else delete _thumbs[borrowerId]; }
  return true;
}

// ── The photo box: borrower screen (id given) and New Loan / Edit form ──
// On the borrower screen a change is saved at once, in the form with the form.
function photoBoxHtml(who, photo, id) {
  return `<div class="ph-box" tabindex="0" data-who="${who}" data-id="${id || ''}" title="Click here, then press Ctrl + V to paste a photo">
    <span class="ph-title">${PH_WHO[who]}</span>
    ${photo ? `<img class="ph-big" src="${photo}" alt="${PH_WHO[who]} photo" />` : '<div class="ph-big ph-none">No photo</div>'}
    <div class="ph-links"><button type="button" onclick="choosePhoto(this)">${photo ? 'Change' : '+ Add'}</button>
    <button type="button" onclick="pastePhoto(this)">Paste</button>
    ${photo ? `<button type="button" onclick="copyPhoto(this)">Copy</button>
    <button type="button" onclick="removePhoto(this)">Remove</button>` : ''}</div></div>`;
}

const phBox = el => el.closest('.ph-box');

async function putPhoto(box, photo) {
  const who = box.dataset.who, id = +box.dataset.id;
  if (id) {
    if (!await savePhoto(id, who, photo)) return;
    _viewDirty = true;
    toast(`${PH_WHO[who]} photo ${photo ? 'saved' : 'removed'}.`, 'success');
    if (box.isConnected) showDetail(id);        // not if the popup was closed meanwhile
    return;
  }
  if (!box.isConnected) return;
  _formPhoto[who] = photo;
  _formDirty = true;
  box.outerHTML = photoBoxHtml(who, photo && photo.full);
}

function choosePhoto(btn) {
  const box = phBox(btn), input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = async () => {
    const p = input.files.length && await readPhoto(input.files[0]);
    if (p) putPhoto(box, p);
  };
  input.click();
}

function removePhoto(btn) {
  const box = phBox(btn);
  if (confirm(`Remove the ${PH_WHO[box.dataset.who].toLowerCase()} photo?`)) putPhoto(box, null);
}

async function usePasted(box, file) {
  const p = await readPhoto(file);
  if (!p) return;
  if (box.querySelector('img') && !confirm(`Replace the ${PH_WHO[box.dataset.who].toLowerCase()} photo with the copied one?`)) return;
  putPhoto(box, p);
}

// The Paste button. Edge asks once for permission. A photo copied as a file in
// a folder is only handed out to Ctrl + V, so point there when nothing is found.
async function pastePhoto(btn) {
  const box = phBox(btn);
  box.focus();
  let blob = null;
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find(t => t.startsWith('image/'));
      if (type) { blob = await item.getType(type); break; }
    }
  } catch (_) {}
  if (blob) usePasted(box, blob);
  else { box.focus(); toast('Now press Ctrl + V. If nothing happens, copy the photo again first.', 'info'); }
}

async function copyPhoto(btn) {
  const img = phBox(btn).querySelector('img');
  const png = new Promise((ok, no) => {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    c.toBlob(b => b ? ok(b) : no(), 'image/png');
  });
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); toast('Photo copied.', 'success'); }
  catch (_) { toast('The photo could not be copied. Click the window and try again.', 'error'); }
}

// Ctrl + V: into the photo box that was clicked, or the one under the mouse.
document.addEventListener('paste', e => {
  const popup = !document.getElementById('modal-overlay').classList.contains('hidden');
  const area = document.getElementById(popup ? 'modal-inner' : 'view');
  if (!area.querySelector('.ph-box')) return;
  const at = document.activeElement;
  const file = [...e.clipboardData.files].find(f => f.type.startsWith('image/'));
  if (!file) {
    if (at.closest('.ph-box')) toast('There is no copied photo. Copy the photo first, then press Ctrl + V.', 'error');
    return;
  }
  // Copied from Excel or Word: text for the box being typed in, not a photo.
  if (at.matches('input, textarea') && e.clipboardData.getData('text/plain')) return;
  e.preventDefault();
  const box = at.closest('.ph-box') || area.querySelector('.ph-box:hover');
  if (box) usePasted(box, file);
  else toast('Click the Owner or Guarantor photo first, then press Ctrl + V.', 'info');
});

// Everything about these borrowers for a PDF, fetched in small parts. In a long
// list the photos are made just large enough for paper (about 350 dots per
// inch), else a few hundred borrowers make a PDF too big to open or send.
async function printData(ids) {
  const data = [];
  for (let i = 0; i < ids.length; i += 25) {
    const r = await api('get_borrowers_full', ids.slice(i, i + 25));
    if (!r.success) return r;
    if (ids.length > 25) {
      await Promise.all(r.data.flatMap(x => ['photo', 'guarantor_photo'].map(async k => {
        if (x[k]) x[k] = shrinkPhoto(await createImageBitmap(await (await fetch(x[k])).blob()), 620, 0.8);
      })));
    }
    data.push(...r.data);
  }
  return { success: true, data };
}

// ── Village QR code ──────────────────────────────────────────────
// Scanning opens Google Maps directions from wherever the phone is. The code
// holds only the village's location. '' when the village has no location yet.
function villageQrHtml(placeKey) {
  const pin = placeKey && _rtData.pins[placeKey];
  if (!pin) return '';
  const qr = qrcode(0, 'L')          /* fewest squares = easiest to scan when printed small */;
  qr.addData(`https://www.google.com/maps/dir/?api=1&destination=${pin[0].toFixed(5)},${pin[1].toFixed(5)}&dir_action=navigate`);
  qr.make();
  return `<div class="qr">${qr.createSvgTag({ scalable: true, cellSize: 2, margin: 8 })}<div>${esc(rtPlaces().get(placeKey))}</div></div>`;
}
