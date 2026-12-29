'use strict';

// ── Borrower photos + village QR codes (v1.41) ───────────────────
// A chosen picture is shrunk in the browser to two JPEGs before saving:
// `full` for the borrower screen / PDF card, `thumb` for lists.
let _thumbs = null;        // { borrower_id: dataURL }, loaded once and kept fresh
let _formPhoto;            // New Loan / Edit form: undefined = untouched, null = removed, else {full, thumb}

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

// Ask for a picture file; calls done({full, thumb}).
function pickPhoto(done) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = async () => {
    if (!input.files.length) return;
    let img;
    try { img = await createImageBitmap(input.files[0]); }
    catch (_) { toast('This picture cannot be opened. Please use a JPG or PNG photo.', 'error'); return; }
    done({ full: shrinkPhoto(img, 900, 0.85), thumb: shrinkPhoto(img, 128, 0.8) });
  };
  input.click();
}

// photo = {full, thumb}, or null to remove. Returns true when saved.
async function savePhoto(borrowerId, photo) {
  let r;
  try { r = await api('set_photo', borrowerId, photo); } catch (_) { return false; }
  if (!r.success) { showApiError(r); return false; }
  if (_thumbs) { if (photo) _thumbs[borrowerId] = photo.thumb; else delete _thumbs[borrowerId]; }
  return true;
}

// ── On the borrower screen ───────────────────────────────────────
function detailPhotoHtml(id, photo) {
  return `<div class="ph-box">
    ${photo ? `<img class="ph-big" src="${photo}" alt="Borrower photo" />` : '<div class="ph-big ph-none">No photo</div>'}
    <div class="ph-links"><button type="button" onclick="changeDetailPhoto(${id})">${photo ? 'Change' : '+ Add photo'}</button>
    ${photo ? `<button type="button" onclick="removeDetailPhoto(${id})">Remove</button>` : ''}</div></div>`;
}

function changeDetailPhoto(id) {
  pickPhoto(async p => {
    if (await savePhoto(id, p)) { _viewDirty = true; toast('Photo saved.', 'success'); showDetail(id); }
  });
}

async function removeDetailPhoto(id) {
  if (!confirm('Remove this photo?')) return;
  if (await savePhoto(id, null)) { _viewDirty = true; toast('Photo removed.', 'success'); showDetail(id); }
}

// ── On the New Loan / Edit form (saved together with the form) ───
function formPhotoHtml(photo) {
  return `${photo ? `<img class="ph-big" src="${photo}" alt="Borrower photo" />` : '<div class="ph-big ph-none">No photo</div>'}
    <div class="ph-links"><button type="button" onclick="changeFormPhoto()">${photo ? 'Change' : '+ Add photo'}</button>
    ${photo ? '<button type="button" onclick="setFormPhoto(null)">Remove</button>' : ''}</div>`;
}

function changeFormPhoto() { pickPhoto(setFormPhoto); }

function setFormPhoto(p) {
  _formPhoto = p;
  _formDirty = true;
  const el = document.getElementById('form-photo');
  if (el) el.innerHTML = formPhotoHtml(p && p.full);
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
