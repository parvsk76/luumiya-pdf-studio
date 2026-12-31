/* Luumiya tools: files are processed in this browser tab. The one exception is the opt-in Server mode of
   PDF to Word (serverConvert), which uploads a PDF only after the visitor selects it and ticks the consent box. */
const app = document.getElementById('app');
const tool = app.dataset.tool;
const { PDFDocument, degrees, StandardFonts, rgb } = window.PDFLib || {};
const MAX_MB = 100;

let pdfjsPromise;
function pdfjs() {
  pdfjsPromise ||= import('/vendor/pdf.min.mjs').then(m => {
    m.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
    return m;
  });
  return pdfjsPromise;
}

/* ---------- small helpers ---------- */
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.filter(x => x != null));
  return e;
};
const statusEl = h('p', { className: 'status', role: 'status' });
const say = (msg, err) => { statusEl.textContent = msg; statusEl.classList.toggle('err', !!err); statusEl.classList.toggle('busy', !err && /…$/.test(msg)); };
const out = h('div');
const size = n => n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
const stem = f => f.name.replace(/\.[^.]+$/, '');
const tick = () => new Promise(r => setTimeout(r));
const val = id => document.getElementById(id).value;

function offer(bytes, name, type = 'application/pdf') {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  out.querySelectorAll('a').forEach(a => URL.revokeObjectURL(a.href));
  const a = h('a', { className: 'btn', href: url, download: name }, `Download ${name} (${size(blob.size)})`);
  const gated = () => !!(window.LuuAuth && window.LuuAuth.needsLogin());
  a.addEventListener('click', async e => {
    if (a.dataset.passed || !gated()) return;
    e.preventDefault();
    if (await window.LuuAuth.require()) { a.dataset.passed = '1'; a.click(); }
  });
  out.replaceChildren(a);
  say(gated() ? 'Done. Sign in with a free account to download your file.' : 'Done. Your file is ready.');
  document.dispatchEvent(new CustomEvent('luumiya:done', { detail: { tool } }));
}

function action(label, fn) {
  const b = h('button', { type: 'button', className: 'btn' }, label);
  b.addEventListener('click', async () => {
    b.disabled = true; out.replaceChildren(); say('Working in your browser…');
    try { await tick(); await fn(); }
    catch (e) {
      console.error(e);
      say(e.userMessage || (/encrypt/i.test(e.message) ? 'This PDF is password protected. Please unlock it first.' : 'Could not finish: ' + e.message), true);
    }
    b.disabled = false;
  });
  return b;
}
const fail = m => { const e = new Error(m); e.userMessage = m; throw e; };

const UP_ICON = '<svg viewBox="0 0 48 48" class="ic"><path d="M13 6h16l8 8v28H13z"/><path d="M29 6v8h8"/><g class="a"><path d="M24 35V22M18.5 27.5 24 22l5.5 5.5"/></g></svg>';
function dropzone({ accept, multiple, label, onFiles }) {
  const input = h('input', { type: 'file', accept, multiple: !!multiple });
  const zone = h('label', { className: 'drop' }, h('span', { className: 'up', ariaHidden: 'true', innerHTML: UP_ICON }), h('strong', {}, label), h('span', {}, 'Click or drag files here. They stay on your device.'), input);
  const take = async list => {
    const files = [...list];
    if (!files.length) return;
    if (files.some(f => f.size > MAX_MB * 1048576)) return say(`Each file must be under ${MAX_MB} MB.`, true);
    out.replaceChildren(); say('Reading…');
    try { await onFiles(files); if (statusEl.textContent === 'Reading…') say(''); }
    catch (e) { console.error(e); say(e.userMessage || (/password/i.test(e.name + e.message) ? 'This PDF is password protected. Please unlock it first.' : 'Could not read that file. Is it a valid ' + (accept.includes('pdf') ? 'PDF' : 'image') + '?'), true); }
  };
  input.addEventListener('change', () => { take(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach(t => zone.addEventListener(t, e => { e.preventDefault(); zone.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => zone.addEventListener(t, e => { e.preventDefault(); zone.classList.remove('over'); }));
  zone.addEventListener('drop', e => take(e.dataTransfer.files));
  return zone;
}

async function openPdf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false, cMapUrl: '/vendor/cmaps/', cMapPacked: true, standardFontDataUrl: '/vendor/standard_fonts/' }).promise;
  return { file, bytes, doc };
}

async function render(doc, n, scale) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const s = Math.min(scale, 4096 / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale: s });
  const c = h('canvas', { width: Math.ceil(vp.width), height: Math.ceil(vp.height) });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return { canvas: c, width: base.width, height: base.height };
}

const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Page is too large for this device')), type, q));
const blobBytes = async b => new Uint8Array(await b.arrayBuffer());

/* Build a new image-only PDF from page canvases. */
async function flatten(src, scale, quality, decorate) {
  const pdf = await PDFDocument.create();
  for (let n = 1; n <= src.doc.numPages; n++) {
    say(`Processing page ${n} of ${src.doc.numPages}…`);
    const r = await render(src.doc, n, scale);
    decorate?.(r.canvas, n);
    const img = await pdf.embedJpg(await blobBytes(await toBlob(r.canvas, 'image/jpeg', quality)));
    pdf.addPage([r.width, r.height]).drawImage(img, { x: 0, y: 0, width: r.width, height: r.height });
    r.canvas.width = 0;
  }
  return pdf.save();
}

function parseRanges(text, max) {
  const groups = [];
  for (const part of text.split(',').map(s => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) fail(`"${part}" is not a page or range. Use a format like 1-3, 5, 8-10.`);
    const a = +m[1], b = +(m[2] || m[1]);
    if (a < 1 || b > max || a > b) fail(`Pages must be between 1 and ${max}.`);
    groups.push(Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
  }
  return groups;
}

async function copyPages(bytes, indices) {
  const src = await PDFDocument.load(bytes);
  const dst = await PDFDocument.create();
  (await dst.copyPages(src, indices)).forEach(p => dst.addPage(p));
  return dst.save();
}

function fileList(items, redraw) {
  const move = (i, d) => { const j = i + d; if (j >= 0 && j < items.length) { [items[i], items[j]] = [items[j], items[i]]; redraw(); } };
  return h('ol', { className: 'files' }, ...items.map((f, i) => h('li', {},
    h('span', {}, `${i + 1}. ${f.name} (${size(f.size)})`),
    h('button', { type: 'button', className: 'mini', ariaLabel: 'Move up', onclick: () => move(i, -1) }, '↑'),
    h('button', { type: 'button', className: 'mini', ariaLabel: 'Move down', onclick: () => move(i, 1) }, '↓'),
    h('button', { type: 'button', className: 'mini', onclick: () => { items.splice(i, 1); redraw(); } }, 'Remove'))));
}

const field = (label, el) => h('label', { className: 'f' }, label, el);
const select = (id, opts) => h('select', { id }, ...opts.map(([v, t]) => h('option', { value: v }, t)));
const input = (id, type, value = '', extra = {}) => h('input', { id, type, value, ...extra });

/* Draw text on a canvas so that any script (including Hindi) and the ₹ sign work. */
function textImage(text, font, color) {
  const c = h('canvas'); let x = c.getContext('2d');
  x.font = font; const m = x.measureText(text);
  const px = parseInt(font.match(/(\d+)px/)[1], 10);
  c.width = Math.ceil(m.width) + px; c.height = Math.ceil(px * 1.6);
  x = c.getContext('2d'); x.font = font; x.fillStyle = color; x.textBaseline = 'middle';
  x.fillText(text, px / 2, c.height / 2);
  return c;
}

/* ---------- mask styles for the redact tool ---------- */
const MASKS = [['black', 'Solid black'], ['scratch', 'Scratch card (silver foil)'], ['checker', 'Checker squares'], ['hatch', 'Diagonal stripes'], ['mosaic', 'Mosaic (pixelated)'], ['confetti', 'Colour blocks'], ['white', 'Solid white'], ['color', 'Custom colour']];
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function paintMask(x, srcC, b, st, col, u, seed = 1) {
  if (b.w < 1 || b.h < 1) return;
  const r = rng(seed); x.save(); x.beginPath(); x.rect(b.x, b.y, b.w, b.h); x.clip();
  if (st === 'white') { x.fillStyle = '#fff'; x.fillRect(b.x, b.y, b.w, b.h); }
  else if (st === 'color') { x.fillStyle = col || '#7c3aed'; x.fillRect(b.x, b.y, b.w, b.h); }
  else if (st === 'scratch') {
    const g = x.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
    g.addColorStop(0, '#d9dce1'); g.addColorStop(.25, '#9aa0aa'); g.addColorStop(.5, '#e8eaee'); g.addColorStop(.75, '#8d939e'); g.addColorStop(1, '#cfd3d9');
    x.fillStyle = g; x.fillRect(b.x, b.y, b.w, b.h);
    const dots = Math.min(2500, b.w * b.h / (u * u * 5));
    for (let i = 0; i < dots; i++) { x.fillStyle = r() < .5 ? 'rgba(255,255,255,.55)' : 'rgba(60,66,78,.35)'; x.fillRect(b.x + r() * b.w, b.y + r() * b.h, 1.4 * u, 1.4 * u); }
    x.lineWidth = .9 * u; for (let i = 0; i < Math.min(40, b.w * b.h / (u * u * 400)); i++) { const px = b.x + r() * b.w, py = b.y + r() * b.h, a = r() * Math.PI, l = (6 + r() * 16) * u; x.strokeStyle = r() < .5 ? 'rgba(255,255,255,.7)' : 'rgba(70,76,90,.45)'; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
  }
  else if (st === 'checker') {
    const c = 7 * u; for (let j = 0; j * c < b.h; j++) for (let i = 0; i * c < b.w; i++) { x.fillStyle = (i + j) % 2 ? '#fff' : '#111'; x.fillRect(b.x + i * c, b.y + j * c, c + .5, c + .5); }
  }
  else if (st === 'hatch') {
    x.fillStyle = col && col !== '#7c3aed' ? col : '#1f2937'; x.fillRect(b.x, b.y, b.w, b.h);
    x.strokeStyle = '#fff'; x.lineWidth = 2.4 * u; const s = 7 * u;
    for (let k = -b.h; k < b.w + b.h; k += s) { x.beginPath(); x.moveTo(b.x + k, b.y + b.h); x.lineTo(b.x + k + b.h, b.y); x.stroke(); }
  }
  else if (st === 'mosaic') {
    const c = Math.max(8, 11 * u), sx = Math.max(0, Math.floor(b.x)), sy = Math.max(0, Math.floor(b.y));
    const sw = Math.min(srcC.width - sx, Math.ceil(b.w + (b.x - sx))), sh = Math.min(srcC.height - sy, Math.ceil(b.h + (b.y - sy)));
    if (sw > 0 && sh > 0) {
      const d = srcC.getContext('2d').getImageData(sx, sy, sw, sh).data;
      for (let j = 0; j < sh; j += c) for (let i = 0; i < sw; i += c) {
        let R = 0, G = 0, B = 0, N = 0;
        for (let y = j; y < Math.min(sh, j + c); y += 2) for (let xx = i; xx < Math.min(sw, i + c); xx += 2) { const o = (y * sw + xx) * 4; R += d[o]; G += d[o + 1]; B += d[o + 2]; N++; }
        x.fillStyle = `rgb(${R / N | 0},${G / N | 0},${B / N | 0})`; x.fillRect(sx + i, sy + j, c + .5, c + .5);
      }
    }
  }
  else if (st === 'confetti') {
    const P = ['#f43f5e', '#f59e0b', '#10b981', '#0ea5e9', '#8b5cf6', '#ec4899', '#111827', '#facc15'], c = 6 * u;
    for (let j = 0; j * c < b.h; j++) for (let i = 0; i * c < b.w; i++) { x.fillStyle = P[Math.floor(r() * P.length)]; x.fillRect(b.x + i * c, b.y + j * c, c + .5, c + .5); }
  }
  else { x.fillStyle = '#000'; x.fillRect(b.x, b.y, b.w, b.h); }
  x.restore();
}

/* ---------- free handwriting fonts (self-hosted, open licences) ---------- */
const LAT = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2212,U+FEFF,U+FFFD';
const DEV = 'U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF';
const SIGN_FONTS = [
  ['dancing', 'Dancing Script', 'dancing-script', 0], ['vibes', 'Great Vibes', 'great-vibes', 0], ['allura', 'Allura', 'allura', 0], ['sacra', 'Sacramento', 'sacramento', 0],
  ['satisfy', 'Satisfy', 'satisfy', 0], ['yellow', 'Yellowtail', 'yellowtail', 0], ['kaushan', 'Kaushan Script', 'kaushan-script', 0], ['pacifico', 'Pacifico', 'pacifico', 0],
  ['caveat', 'Caveat', 'caveat', 0], ['apple', 'Homemade Apple', 'homemade-apple', 0],
  ['kalam', 'Kalam (Hindi + English)', 'kalam', 1], ['amita', 'Amita (Hindi + English)', 'amita', 1], ['tillana', 'Tillana (Hindi + English)', 'tillana', 1], ['yatra', 'Yatra One (Hindi + English)', 'yatra-one', 1]];
const fontCache = {};
function loadFont([key, name, file, dev]) {
  return fontCache[key] ||= (async () => {
    try {
      const faces = [new FontFace(name, `url(/fonts/sign/${file}-latin-400-normal.woff2)`, { unicodeRange: LAT })];
      if (dev) faces.push(new FontFace(name, `url(/fonts/sign/${file}-devanagari-400-normal.woff2)`, { unicodeRange: DEV }));
      for (const f of faces) { await f.load(); document.fonts.add(f); }
      return true;
    } catch (e) { console.warn('font', name, e); return false; }
  })();
}
const loadAllFonts = () => Promise.all(SIGN_FONTS.map(loadFont));

/* ---------- OCR and Word (open-source Tesseract, runs in the browser) ---------- */
const OCR = '/vendor/tesseract';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
let ocrWorker = null, ocrLang = '', ocrTick = null, stopFlag = false;
const stopped = () => { if (stopFlag) { stopFlag = false; fail('Stopped. Nothing was saved.'); } };

async function ocrEngine(lang) {
  if (!window.Tesseract) fail('The OCR engine did not load. Please refresh the page and try again.');
  if (ocrWorker && ocrLang === lang) return ocrWorker;
  if (ocrWorker) { await ocrWorker.terminate(); ocrWorker = null; }
  say('Loading the OCR engine (first time only, a few MB)…');
  try {
    ocrWorker = await Tesseract.createWorker(lang.split('+'), 1, {
      workerPath: OCR + '/worker.min.js', corePath: OCR + '/tesseract-core-simd-lstm.wasm.js', langPath: OCR + '/lang', workerBlobURL: false,
      logger: m => { if (m.status === 'recognizing text' && ocrTick) ocrTick(m.progress); },
    });
  } catch (e) { console.error(e); fail('This browser could not start the OCR engine. Please use an up-to-date Chrome, Edge, Firefox or Safari.'); }
  ocrLang = lang; return ocrWorker;
}

async function ocrCanvas(canvas, lang, label) {
  const w = await ocrEngine(lang);
  ocrTick = p => say(`${label}: reading text… ${Math.round(p * 100)}%`);
  let data;
  try { ({ data } = await w.recognize(canvas, {}, { text: true, blocks: true })); } finally { ocrTick = null; }
  const paras = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) {
    const t = p.text.replace(/\s*\n\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
    if (t) paras.push({ text: t });
  }
  if (!paras.length) (data.text || '').split(/\n{2,}/).forEach(t => { t = t.replace(/\s*\n\s*/g, ' ').trim(); if (t) paras.push({ text: t }); });
  return { paras, conf: data.confidence };
}

/* Real text in a PDF page, grouped into lines and paragraphs. */
async function textParas(page) {
  const tc = await page.getTextContent();
  const lines = []; let cur = null;
  for (const it of tc.items) {
    if (!it.str && !it.hasEOL) continue;
    const size = Math.abs(it.transform[3]) || it.height || 10, x = it.transform[4], y = it.transform[5];
    if (cur && Math.abs(y - cur.y) <= Math.max(2, cur.size * 0.5)) {
      const gap = x - cur.end;
      if (gap > size * 2.5) cur.text += '\t';
      else if (gap > size * 0.15 && !/\s$/.test(cur.text) && !/^\s/.test(it.str)) cur.text += ' ';
      cur.text += it.str; cur.end = x + it.width; cur.size = Math.max(cur.size, size);
    } else {
      if (cur) lines.push(cur);
      cur = { text: it.str, y, start: x, end: x + it.width, size };
    }
    if (it.hasEOL && cur) { lines.push(cur); cur = null; }
  }
  if (cur) lines.push(cur);
  const clean = lines.map(l => ({ ...l, text: l.text.replace(/^[ ]+|[ ]+$/g, '') })).filter(l => l.text.trim());
  if (!clean.length) return [];
  const sizes = clean.map(l => l.size).sort((a, b) => a - b), med = sizes[Math.floor(sizes.length / 2)] || 10;
  const maxW = Math.max(...clean.map(l => l.end - l.start), 1);
  const paras = []; let prev = null, para = null;
  for (const l of clean) {
    const heading = l.size >= med * 1.3 && l.text.length < 120;
    const bullet = /^([•▪●○*–-]|\d{1,2}[.)])\s/.test(l.text);
    const dy = prev ? prev.y - l.y : 0;
    const join = para && !heading && !para.heading && !bullet && dy > 0 && dy <= l.size * 1.7 && Math.abs(prev.size - l.size) < 1.5
      && !(prev.end - prev.start < maxW * 0.55 && /[.!?:;।]$/.test(prev.text)) && !l.text.includes('\t') && !prev.text.includes('\t');
    if (join) para.text += (/[A-Za-z]-$/.test(para.text) ? '' : ' ') + l.text;
    else { para = { text: l.text, heading }; paras.push(para); }
    prev = l;
  }
  return paras;
}

async function pageParas(doc, n, mode, lang, label) {
  const page = await doc.getPage(n);
  if (mode !== 'ocr') {
    const paras = await textParas(page);
    if (mode === 'text' || paras.reduce((s, p) => s + p.text.length, 0) >= 25) return { paras, ocr: false };
  }
  const vp = page.getViewport({ scale: 1 });
  const r = await render(doc, n, Math.min(4, 2400 / Math.max(vp.width, vp.height)));
  const o = await ocrCanvas(r.canvas, lang, label); r.canvas.width = 0;
  return { paras: o.paras, ocr: true, conf: o.conf };
}

const xmlEsc = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const runsXml = t => t.split('\t').map((x, i) => (i ? '<w:r><w:tab/></w:r>' : '') + (x ? `<w:r><w:t xml:space="preserve">${xmlEsc(x)}</w:t></w:r>` : '')).join('');

async function buildDocx(pages, pageBreaks) {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const body = pages.map((pg, pi) => pg.paras.map((p, k) => `<w:p><w:pPr>${p.heading ? '<w:pStyle w:val="Heading1"/>' : ''}${pi && !k && pageBreaks ? '<w:pageBreakBefore/>' : ''}</w:pPr>${runsXml(p.text)}</w:p>`).join('')).join('');
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Mangal"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-IN" w:eastAsia="en-IN" w:bidi="hi-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style></w:styles>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME, compression: 'DEFLATE' });
}

/* ---------- layout-preserving PDF to Word ---------- */
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
function mapFont(name, generic) {
  const n = (name || '').replace(/^[A-Z]{6}\+/, '');
  const F = [[/times|nimbusrom|liberationserif|tinos/i, 'Times New Roman'], [/arial|helvet|liberationsans|nimbussans|arimo/i, 'Arial'], [/courier|consol|lucidaconsole|liberationmono|cousine|monospace/i, 'Courier New'],
    [/calibri|carlito/i, 'Calibri'], [/cambria|caladea/i, 'Cambria'], [/verdana/i, 'Verdana'], [/tahoma/i, 'Tahoma'], [/georgia/i, 'Georgia'], [/trebuchet/i, 'Trebuchet MS'], [/segoe/i, 'Segoe UI'],
    [/garamond/i, 'Garamond'], [/palatino|bookantiqua/i, 'Palatino Linotype'], [/comic/i, 'Comic Sans MS'], [/impact/i, 'Impact'], [/mangal/i, 'Mangal'], [/kokila/i, 'Kokila'], [/nirmala/i, 'Nirmala UI']];
  for (const [re, f] of F) if (re.test(n)) return f;
  if (/devanagari|sanskrit|kruti|noto.*dev|hind|poppins|mukta/i.test(n) && /dev|hind|mukta/i.test(n)) return 'Mangal';
  if (/serif/i.test(generic || '') && !/sans/i.test(generic || '')) return 'Times New Roman';
  if (/mono/i.test(generic || '')) return 'Courier New';
  if (/serif|roman|minion|charter|bodoni|didot|baskerville|century|book|song/i.test(n) && !/sans/i.test(n)) return 'Times New Roman';
  return 'Arial';
}
/* some PDFs store the Devanagari short-i matra before its consonant (visual order); move it back so that Word shows the right word */
const fixIndic = t => /\u093F/.test(t) ? t.replace(/(^|[^\u0915-\u0939\u093C\u0958-\u095F\u094D])\u093F((?:[\u0915-\u0939\u0958-\u095F]\u093C?\u094D)*[\u0915-\u0939\u0958-\u095F]\u093C?)/g, '$1$2\u093F') : t;

/* Some producers (Chrome, Skia) keep the real text of shaped clusters only in /ActualText; pdf.js drops it, so read it from the page content ourselves */
const ACTUAL_CACHE = new WeakMap();
function pdfString(t) {
  t = t.trim(); let b = [];
  if (t[0] === '<') { const hx = t.slice(1, t.indexOf('>') < 0 ? undefined : t.indexOf('>')).replace(/\s+/g, ''); for (let i = 0; i + 1 < hx.length + 1; i += 2) b.push(parseInt(hx.substr(i, 2).padEnd(2, '0'), 16)); }
  else { const body = t.slice(1, t.lastIndexOf(')')); for (let i = 0; i < body.length; i++) { const c = body[i]; if (c !== '\\') { b.push(body.charCodeAt(i) & 255); continue; } const n = body[++i]; if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(body[i + 1] || '')) o += body[++i]; b.push(parseInt(o, 8) & 255); } else b.push({ n: 10, r: 13, t: 9, b: 8, f: 12 }[n] ?? n.charCodeAt(0)); } }
  if (b[0] === 0xFE && b[1] === 0xFF) { let o = ''; for (let i = 2; i + 1 < b.length; i += 2) o += String.fromCharCode(b[i] << 8 | b[i + 1]); return o; }
  return b.map(c => String.fromCharCode(c)).join('');
}
async function actualTexts(bytes, pageNo) {
  const PL = window.PDFLib; if (!PL || !bytes) return null;
  let d = ACTUAL_CACHE.get(bytes); if (!d) { d = await PL.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }); ACTUAL_CACHE.set(bytes, d); }
  const node = d.getPages()[pageNo - 1]?.node; if (!node) return null;
  let c = node.Contents(); if (!c) return null; const parts = [];
  const take = o => { const x = d.context.lookup(o); if (x && x.constructor.name === 'PDFArray') x.asArray().forEach(take); else if (x) { try { parts.push(PL.decodePDFRawStream(x).decode()); } catch { } } };
  take(c);
  let txt = parts.map(u => { let o = ''; for (let i = 0; i < u.length; i += 8192) o += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return o; }).join('\n');
  const out = [], re = /\/[^\s\/<>\[\]()]+\s*(?:<<([\s\S]*?)>>|\/[^\s\/<>\[\]()]+)\s*BDC|\/[^\s\/<>\[\]()]+\s+BMC/g; let m;
  while ((m = re.exec(txt))) {
    let v = null; if (m[1]) { const a = /\/ActualText\s*(<[0-9A-Fa-f\s]*>|\((?:\\.|[^\\)])*\))/.exec(m[1]); if (a) v = pdfString(a[1]); }
    out.push(v);
  }
  return out;
}
function applyActual(tm, list) {
  const out = []; const stack = []; let idx = 0;
  const begins = tm.items.filter(i => i.type && /^beginMarkedContent/.test(i.type)).length; if (begins !== list.length) return null;
  const sink = () => stack.length ? stack.at(-1).items : out;
  for (const it of tm.items) {
    if (it.type && /^beginMarkedContent/.test(it.type)) stack.push({ actual: list[idx++], items: [] });
    else if (it.type === 'endMarkedContent') {
      const g = stack.pop(); if (!g) continue; const tgt = sink();
      if (g.actual != null && g.actual !== '' && g.items.length) {
        const ws = i => !i.str || !i.str.trim(); let a0 = 0, a1 = g.items.length; while (a0 < a1 && ws(g.items[a0])) a0++; while (a1 > a0 && ws(g.items[a1 - 1])) a1--;
        const core = g.items.slice(a0, a1); tgt.push(...g.items.slice(0, a0));
        if (core.length) {
          const real = core.find(i => i.str.trim() && !/\u0000/.test(i.str)) || core[0], first = core[0], last = core.at(-1);
          tgt.push({ ...real, str: g.actual, transform: first.transform, width: Math.max(0.1, last.transform[4] + (last.width || 0) - first.transform[4]) });
        }
        tgt.push(...g.items.slice(a1));
      } else tgt.push(...g.items);
    } else if (it.str !== undefined) sink().push(it);
  }
  while (stack.length) { const g = stack.pop(); (stack.length ? stack.at(-1).items : out).push(...g.items); }
  return { items: out, styles: tm.styles };
}
async function pdfRuns(page, lib, vp, extractImages, bytes) {
  let tc = await page.getTextContent(); const runs = [], imgs = [];
  if (bytes && tc.items.some(i => typeof i.str === 'string' && i.str.includes('\u0000'))) {
    try { const list = await actualTexts(bytes, page.pageNumber); if (list && list.some(v => v)) { const fx = applyActual(await page.getTextContent({ includeMarkedContent: true }), list); if (fx) tc = fx; } } catch (e) { console.warn('actual text skipped', e); }
  }
  let ops = null; try { ops = await page.getOperatorList(); } catch (e) { console.warn(e); }
  const cache = {};
  const finfo = fn => cache[fn] ||= (() => {
    let nm = ''; try { if (page.commonObjs.has(fn)) nm = page.commonObjs.get(fn)?.name || ''; } catch { }
    const st = tc.styles[fn] || {}, fam = nm || st.fontFamily || '';
    return { fam: mapFont(nm, st.fontFamily), b: /bold|black|heavy|semibold|demi|extrab/i.test(fam), i: /italic|oblique|slanted/i.test(fam) };
  })();
  for (const it of tc.items) {
    if (it.str === undefined || (!it.str.length)) continue;
    const t = it.transform, fs0 = Math.hypot(t[0], t[1]) || it.height || 10, [vx, vy] = vp.convertToViewportPoint(t[4], t[5]), f = finfo(it.fontName);
    const [ex, ey] = vp.convertToViewportPoint(t[4] + t[0], t[5] + t[1]);
    runs.push({ rot: Math.abs(ey - vy) > 0.02 * Math.hypot(ex - vx, ey - vy) || ex < vx, s: fixIndic(it.str.replace(/[\uF000-\uF0FF]/g, '\u2022').replace(/[\u0000-\u001F]+/g, ' ')), x: vx, y: vy, w: it.width > 0 ? it.width * vp.scale : it.str.length * fs0 * vp.scale * 0.5, fs: Math.max(4, Math.round(fs0 * vp.scale * 2) / 2), fam: f.fam, b: f.b, i: f.i });
  }
  if (extractImages && ops) {
    const OPS = lib.OPS; let ctm = [1, 0, 0, 1, 0, 0]; const stack = [];
    const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
    for (let k = 0; k < ops.fnArray.length && imgs.length < 40; k++) {
      const fn = ops.fnArray[k], a = ops.argsArray[k];
      if (fn === OPS.save) stack.push(ctm.slice());
      else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === OPS.transform) ctm = mul(ctm, a);
      else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm.slice()); if (a && a[0]) ctm = mul(ctm, a[0]); }
      else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
      else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
        const [x0, y0] = vp.convertToViewportPoint(ctm[4], ctm[5]), [x1, y1] = vp.convertToViewportPoint(ctm[4] + ctm[0] + ctm[2], ctm[5] + ctm[1] + ctm[3]);
        const box = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
        if (box.w < 14 || box.h < 14 || box.w * box.h > 0.8 * vp.width * vp.height) continue;
        try {
          let o = a[0]; if (fn === OPS.paintImageXObject) o = await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('image timeout')), 4000); page.objs.get(a[0], v => { clearTimeout(t); res(v); }); });
          const png = await imageToPng(o, box.w > box.h ? 1600 : 1600); if (png) imgs.push({ ...box, png: png.buf, pw: png.w, ph: png.h });
        } catch (e) { console.warn('image skipped', e.message); }
      }
    }
  }
  let shapes = null; if (extractImages && ops) { try { shapes = pdfShapes(ops, lib, vp); } catch (e) { console.warn('shapes skipped', e.message); } }
  return { runs, imgs, shapes };
}
async function imageToPng(o, maxSide) {
  if (!o) return null; let src, w, h2;
  if (o.bitmap) { src = o.bitmap; w = src.width; h2 = src.height; }
  else if (o.data && o.width) {
    w = o.width; h2 = o.height; const c = h('canvas', { width: w, height: h2 }), x = c.getContext('2d'), im = x.createImageData(w, h2), d = o.data, px = w * h2;
    if (d.length === px * 4) im.data.set(d);
    else if (d.length === px * 3) for (let i = 0, j = 0; i < px; i++) { im.data[j++] = d[i * 3]; im.data[j++] = d[i * 3 + 1]; im.data[j++] = d[i * 3 + 2]; im.data[j++] = 255; }
    else if (d.length === px) for (let i = 0; i < px; i++) { const v = d[i]; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
    else if (d.length >= Math.ceil(w / 8) * h2) { const rb = Math.ceil(w / 8); for (let yy = 0; yy < h2; yy++) for (let xx = 0; xx < w; xx++) { const v = (d[yy * rb + (xx >> 3)] >> (7 - (xx & 7))) & 1 ? 255 : 0, q = (yy * w + xx) * 4; im.data[q] = im.data[q + 1] = im.data[q + 2] = v; im.data[q + 3] = 255; } }
    else return null;
    x.putImageData(im, 0, 0); src = c;
  } else return null;
  const sc = Math.min(1, maxSide / Math.max(w, h2)), c2 = h('canvas', { width: Math.max(1, Math.round(w * sc)), height: Math.max(1, Math.round(h2 * sc)) });
  c2.getContext('2d').drawImage(src, 0, 0, c2.width, c2.height);
  const blob = await new Promise(r => c2.toBlob(r, 'image/png')); if (!blob) return null;
  return { buf: await blob.arrayBuffer(), w: c2.width, h: c2.height };
}

/* ---- vector shapes: cell fills, borders and rules ---- */
const hex2 = (r, g, b) => [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
function pdfShapes(ops, lib, vp) {
  const O = lib.OPS, fills = [], N = ops.fnArray.length; if (N > 60000) return { fills };
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  let ctm = [1, 0, 0, 1, 0, 0], fc = '000000', sc = '000000', lw = 1, sub = [], fpat = false; const stack = [];
  const pt = (x, y) => vp.convertToViewportPoint(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]);
  const addPath = a => {
    if (!a || !a[0] || !a[1]) return; const pops = a[0], co = a[1]; let ci = 0, cur = null;
    const end = () => { if (cur && cur.length) sub.push(cur); cur = null; };
    for (const op of pops) {
      if (op === O.moveTo) { end(); cur = [pt(co[ci], co[ci + 1])]; ci += 2; }
      else if (op === O.lineTo) { if (!cur) cur = []; cur.push(pt(co[ci], co[ci + 1])); ci += 2; }
      else if (op === O.curveTo) { if (cur) { cur.curve = true; cur.push(pt(co[ci + 4], co[ci + 5])); } ci += 6; }
      else if (op === O.curveTo2 || op === O.curveTo3) { if (cur) { cur.curve = true; cur.push(pt(co[ci + 2], co[ci + 3])); } ci += 4; }
      else if (op === O.closePath) { if (cur) cur.closed = true; }
      else if (op === O.rectangle) { end(); const x = co[ci], y = co[ci + 1], w = co[ci + 2], hh = co[ci + 3]; ci += 4; sub.push(Object.assign([pt(x, y), pt(x + w, y), pt(x + w, y + hh), pt(x, y + hh)], { rect: true })); }
    }
    end();
  };
  const paint = (fill, stroke) => {
    for (const p of sub) {
      if (p.curve || p.length < 2) continue;
      const xs = p.map(q => q[0]), ys = p.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (!p.every(q => (Math.abs(q[0] - x0) < 0.4 || Math.abs(q[0] - x1) < 0.4) && (Math.abs(q[1] - y0) < 0.4 || Math.abs(q[1] - y1) < 0.4))) continue;
      const isRect = p.length >= 4 && x1 - x0 > 0.05 && y1 - y0 > 0.05, sw = Math.max(0.3, lw * Math.hypot(ctm[0], ctm[1]) * vp.scale);
      if (fill && isRect && fills.length < 4000) fills.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, c: fc, pat: fpat });
      if (stroke && fills.length < 4000) {
        if (isRect) { fills.push({ x: x0, y: y0 - sw / 2, w: x1 - x0, h: sw, c: sc, line: 1 }, { x: x0, y: y1 - sw / 2, w: x1 - x0, h: sw, c: sc, line: 1 }, { x: x0 - sw / 2, y: y0, w: sw, h: y1 - y0, c: sc, line: 1 }, { x: x1 - sw / 2, y: y0, w: sw, h: y1 - y0, c: sc, line: 1 }); }
        else if (p.length === 2) { if (Math.abs(y1 - y0) < 0.4) fills.push({ x: x0, y: (y0 + y1) / 2 - sw / 2, w: x1 - x0, h: sw, c: sc, line: 1 }); else if (Math.abs(x1 - x0) < 0.4) fills.push({ x: (x0 + x1) / 2 - sw / 2, y: y0, w: sw, h: y1 - y0, c: sc, line: 1 }); }
      }
    }
    sub = [];
  };
  for (let k = 0; k < N; k++) {
    const fn = ops.fnArray[k], a = ops.argsArray[k];
    if (fn === O.save) stack.push([ctm.slice(), fc, sc, lw, fpat]);
    else if (fn === O.restore) { const s = stack.pop(); if (s) [ctm, fc, sc, lw, fpat] = s; }
    else if (fn === O.transform) ctm = mul(ctm, a);
    else if (fn === O.paintFormXObjectBegin) { stack.push([ctm.slice(), fc, sc, lw, fpat]); if (a && a[0]) ctm = mul(ctm, a[0]); }
    else if (fn === O.paintFormXObjectEnd) { const s = stack.pop(); if (s) [ctm, fc, sc, lw, fpat] = s; }
    else if (fn === O.setFillRGBColor) { fc = hex2(a[0], a[1], a[2]); fpat = false; }
    else if (fn === O.setFillColorN) fpat = true;
    else if (fn === O.setStrokeRGBColor) sc = hex2(a[0], a[1], a[2]);
    else if (fn === O.setLineWidth) lw = a[0];
    else if (fn === O.constructPath) addPath(a);
    else if (fn === O.fill || fn === O.eoFill) paint(true, false);
    else if (fn === O.stroke || fn === O.closeStroke) paint(false, true);
    else if (fn === O.fillStroke || fn === O.eoFillStroke || fn === O.closeFillStroke || fn === O.closeEOFillStroke) paint(true, true);
    else if (fn === O.endPath || fn === O.clip || fn === O.eoClip) sub = [];
  }
  return { fills };
}

/* paint each text run with the colour it is drawn in (sampled from a render of the page) */
function colourRuns(runs, canvas, sc) {
  let d; const W = canvas.width, H = canvas.height; try { d = canvas.getContext('2d').getImageData(0, 0, W, H).data; } catch { return; }
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  for (const r of runs) {
    if (!r.s.trim()) continue;
    const x0 = Math.max(0, Math.floor(r.x * sc)), x1 = Math.min(W, Math.ceil((r.x + r.w) * sc)), y0 = Math.max(0, Math.floor((r.y - r.fs * 0.85) * sc)), y1 = Math.min(H, Math.ceil((r.y + r.fs * 0.2) * sc));
    if (x1 - x0 < 2 || y1 - y0 < 2) continue;
    const cnt = new Map(), step = Math.max(1, Math.floor((x1 - x0) / 40));
    for (const y of [y0, y1 - 1]) for (let x = x0; x < x1; x += step) { const i = (y * W + x) * 4, k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4); cnt.set(k, (cnt.get(k) || 0) + 1); }
    let bk = 0, bm = 0; for (const [k, v] of cnt) if (v > bm) { bm = v; bk = k; }
    const bg = [((bk >> 8) & 15) * 17, ((bk >> 4) & 15) * 17, (bk & 15) * 17], far = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4, p = [d[i], d[i + 1], d[i + 2]], ds = dist(p, bg); if (ds > 150) far.push([ds, p]); }
    if (far.length < 3) continue;
    far.sort((a, b) => b[0] - a[0]); const top = far.slice(0, Math.max(3, Math.ceil(far.length * 0.12))), m = [0, 1, 2].map(j => top.reduce((s, q) => s + q[1][j], 0) / top.length);
    if (dist(m, [0, 0, 0]) < 90) continue;
    r.c = hex2(m[0], m[1], m[2]);
  }
}

/* gradient or pattern fills have no single colour: take it from the rendered page */
function sampleFills(fills, canvas, sc) {
  let d; const W = canvas.width, H = canvas.height; try { d = canvas.getContext('2d').getImageData(0, 0, W, H).data; } catch { return; }
  for (const f of fills) {
    if (!f.pat || f.line || Math.min(f.w, f.h) < 4) continue;
    const pts = []; const ix = Math.min(3, f.w / 4), iy = Math.min(3, f.h / 4);
    for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]]) {
      const x = Math.round((f.x + ix + fx * (f.w - 2 * ix)) * sc), y = Math.round((f.y + iy + fy * (f.h - 2 * iy)) * sc); if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = (y * W + x) * 4; pts.push([d[i], d[i + 1], d[i + 2]]);
    }
    if (!pts.length) continue; const m = [0, 1, 2].map(j => pts.reduce((s, p) => s + p[j], 0) / pts.length); f.c = hex2(m[0], m[1], m[2]);
  }
}

/* tables drawn with filled rectangles (cells) and thin rectangles / lines (borders, rules): rebuild the cell grid from them */
function rectTables(sh, runs, imgs, W, H) {
  const all = sh.fills; if (!all.length || all.length > 3000) return null;
  const THIN = 3.4, inside = (a, b, t = 1.2) => a.x >= b.x - t && a.y >= b.y - t && a.x + a.w <= b.x + b.w + t && a.y + a.h <= b.y + b.h + t;
  const thin = all.filter(r => Math.min(r.w, r.h) <= THIN && Math.max(r.w, r.h) >= 8 && r.c !== 'FFFFFF');
  let blocks = all.filter(r => Math.min(r.w, r.h) > THIN && !r.line && r.w * r.h < 0.85 * W * H && !(r.w > 0.96 * W && r.h > 0.9 * H));
  blocks.sort((a, b) => b.w * b.h - a.w * a.h);
  const kept = []; for (const b of blocks) if (!kept.some(k => k.c === b.c && inside(b, k))) kept.push(b);
  blocks = kept.filter(b => kept.filter(o => o !== b && inside(o, b) && o.c !== b.c).length < 1);
  const els = [...blocks.map(b => ({ ...b, k: 'b' })), ...thin.map(t => ({ ...t, src: t, k: t.w >= t.h ? 'h' : 'v' }))];
  if (!els.length || els.length > 1500) return null;
  const par = els.map((_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i]));
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i], b = els[j], gx = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w), gy = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
    if (gx <= THIN && gy <= THIN) par[find(i)] = find(j);
  }
  const comps = {}; els.forEach((e, i) => (comps[find(i)] ||= []).push(e));
  const usedRuns = new Set(), usedImgs = new Set(), items = [], usedThin = new Set(), tableBoxes = [];
  const clusterEdges = vals => { vals.sort((a, b) => a - b); const out = []; for (const v of vals) { const l = out.at(-1); if (l && v - l.max <= 4.6) { l.max = v; l.sum += v; l.n++; } else out.push({ max: v, sum: v, n: 1 }); } return out.map(g => g.sum / g.n); };
  const nearest = (arr, v) => { let bi = 0; for (let i = 1; i < arr.length; i++) if (Math.abs(arr[i] - v) < Math.abs(arr[bi] - v)) bi = i; return bi; };
  for (const comp of Object.values(comps)) {
    const bls = comp.filter(e => e.k === 'b'), hls = comp.filter(e => e.k === 'h'), vls = comp.filter(e => e.k === 'v');
    const enclosed = bls.length > 0 || (hls.length >= 2 && vls.length >= 2); if (!enclosed) continue;
    const xr = [...vls.map(v => v.x + v.w / 2), ...bls.flatMap(b => [b.x, b.x + b.w]), ...hls.flatMap(l => [l.x, l.x + l.w])], yr = [...hls.map(l => l.y + l.h / 2), ...bls.flatMap(b => [b.y, b.y + b.h]), ...vls.flatMap(v => [v.y, v.y + v.h])];
    const xs = clusterEdges(xr), ys = clusterEdges(yr), R = ys.length - 1, C = xs.length - 1;
    if (C < 1 || R < 1 || R * C > 600) continue;
    const owner = (r, c) => { const px = (xs[c] + xs[c + 1]) / 2, py = (ys[r] + ys[r + 1]) / 2; let best = null; for (const b of bls) if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h && (!best || b.w * b.h < best.w * best.h)) best = b; return best; };
    const own = Array.from({ length: R }, (_, r) => Array.from({ length: C }, (_, c) => owner(r, c)));
    const vsep = (r, c) => { /* line between column c-1 and c in row r */
      if (c <= 0 || c >= C) return true; if (own[r][c - 1] !== own[r][c]) return true;
      for (const v of vls) if (nearest(xs, v.x + v.w / 2) === c && Math.min(v.y + v.h, ys[r + 1]) - Math.max(v.y, ys[r]) >= 0.5 * (ys[r + 1] - ys[r])) return true; return false;
    };
    const hsep = (r, c) => {
      if (r <= 0 || r >= R) return true; if (own[r - 1][c] !== own[r][c]) return true;
      for (const l of hls) if (nearest(ys, l.y + l.h / 2) === r && Math.min(l.x + l.w, xs[c + 1]) - Math.max(l.x, xs[c]) >= 0.5 * (xs[c + 1] - xs[c])) return true; return false;
    };
    const gp = Array.from({ length: R * C }, (_, i) => i), gf = i => gp[i] === i ? i : (gp[i] = gf(gp[i]));
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { if (c + 1 < C && !vsep(r, c + 1)) gp[gf(r * C + c)] = gf(r * C + c + 1); if (r + 1 < R && !hsep(r + 1, c)) gp[gf(r * C + c)] = gf((r + 1) * C + c); }
    const groups = {}; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) (groups[gf(r * C + c)] ||= []).push([r, c]);
    const occ = Array.from({ length: R }, () => new Array(C).fill(null)), placed = [];
    for (const g of Object.values(groups)) {
      const r0 = Math.min(...g.map(q => q[0])), r1 = Math.max(...g.map(q => q[0])) + 1, c0 = Math.min(...g.map(q => q[1])), c1 = Math.max(...g.map(q => q[1])) + 1;
      const parts = (r1 - r0) * (c1 - c0) === g.length ? [[r0, r1, c0, c1]] : g.map(q => [q[0], q[0] + 1, q[1], q[1] + 1]);
      for (const [a0, a1, b0, b1] of parts) {
        const ow = own[a0][b0], cell = { x: xs[b0], y: ys[a0], w: xs[b1] - xs[b0], h: ys[a1] - ys[a0], c: ow ? ow.c : null }, o = { cell, c0: b0, c1: b1, r0: a0, r1: a1 };
        for (let r = a0; r < a1; r++) for (let c = b0; c < b1; c++) occ[r][c] = o; placed.push(o);
      }
    }
    const cr = new Map(), ci = new Map(); placed.forEach(o => { cr.set(o.cell, []); ci.set(o.cell, []); });
    const cellOf = (px, py) => { let best = null; for (const o of placed) { const c = o.cell; if (px >= c.x - 0.5 && px <= c.x + c.w + 0.5 && py >= c.y - 0.5 && py <= c.y + c.h + 0.5 && (!best || c.w * c.h < best.w * best.h)) best = c; } return best; };
    let nText = 0, nImg = 0; const myRuns = [], myImgs = [];
    for (const r of runs) { const c = cellOf(r.x + r.w / 2, r.y - 0.3 * r.fs); if (c) { cr.get(c).push(r); myRuns.push(r); nText++; } }
    for (const im of imgs) { const c = cellOf(im.x + im.w / 2, im.y + im.h / 2); if (c) { ci.get(c).push(im); myImgs.push(im); nImg++; } }
    const bx = xs[0], bxr = xs[C], by = ys[0], byb = ys[R];
    if (!nText && !nImg && !(vls.length || hls.length) && !(bxr - bx >= 0.25 * W && byb - by >= 4)) continue;
    myRuns.forEach(r => usedRuns.add(r)); myImgs.forEach(r => usedImgs.add(r)); tableBoxes.push({ x: bx, y: by, w: bxr - bx, h: byb - by });
    const edge = (o, side) => {
      const c = o.cell; let best = null;
      for (const t of thin) {
        const horiz = t.w >= t.h; if (horiz !== (side === 'top' || side === 'bottom')) continue;
        if (horiz) { const yc = t.y + t.h / 2, ey = side === 'top' ? c.y : c.y + c.h, ov = Math.min(t.x + t.w, c.x + c.w) - Math.max(t.x, c.x); if (Math.abs(yc - ey) <= THIN && ov >= 0.4 * c.w) { const d = Math.abs(yc - ey); if (!best || t.h > best.t.h + 0.2 || (Math.abs(t.h - best.t.h) <= 0.2 && d < best.d)) best = { t, d }; } }
        else { const xc = t.x + t.w / 2, ex = side === 'left' ? c.x : c.x + c.w, ov = Math.min(t.y + t.h, c.y + c.h) - Math.max(t.y, c.y); if (Math.abs(xc - ex) <= THIN && ov >= 0.4 * c.h) { const d = Math.abs(xc - ex); if (!best || t.w > best.t.w + 0.2 || (Math.abs(t.w - best.t.w) <= 0.2 && d < best.d)) best = { t, d }; } }
      }
      if (!best) return null; return { c: best.t.c, w: Math.min(best.t.w, best.t.h) };
    };
    for (const o of placed) o.b = { top: edge(o, 'top'), left: edge(o, 'left'), bottom: edge(o, 'bottom'), right: edge(o, 'right') };
    comp.forEach(e => { if (e.k !== 'b') usedThin.add(e.src); });
    items.push({ t: 'rtbl', top: by, bottom: byb, left: bx, right: bxr, xs, ys, R, C, occ, placed, cr, ci });
  }
  /* free-standing horizontal rules: thin rectangles that are not part of a table */
  const rules = thin.filter(t => !usedThin.has(t) && t.w >= t.h && t.w >= 24 && t.h <= THIN).sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = []; for (const r of rules) { const g = rows.find(q => Math.abs(q.y - r.y) <= 1.6); if (g) g.segs.push(r); else rows.push({ y: r.y, segs: [r] }); }
  for (const g of rows) { g.segs.sort((a, b) => a.x - b.x); const h2 = Math.max(...g.segs.map(s => s.h)); items.push({ t: 'rule', top: g.y, bottom: g.y + h2, left: g.segs[0].x, right: g.segs.at(-1).x + g.segs.at(-1).w, segs: g.segs.map(s => ({ x: s.x, w: s.w, c: s.c, sz: Math.max(2, Math.min(24, Math.round(Math.max(s.h, 0.4) * 8))) })) }); }
  return items.length ? { items, usedRuns, usedImgs } : null;
}

/* runs -> lines of segments */
const INDIC = /[\u0900-\u097F]/;
function clusterRows(runs) {
  runs = runs.filter(r => r.s.trim().length).sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const r of runs) {
    const row = rows.find(q => Math.abs(q.y - r.y) <= 0.42 * Math.min(q.fs, r.fs) + 0.3);
    if (row) { row.r.push(r); row.fs = Math.max(row.fs, r.fs); } else rows.push({ y: r.y, fs: r.fs, r: [r] });
  }
  return rows;
}
function rowToLine(row) {
  row.r.sort((a, b) => a.x - b.x);
  const segs = []; let seg = null, end = -1e9, lastFs = row.fs;
  for (const r of row.r) {
    const gap = r.x - end, big = gap > Math.max(2.3 * lastFs, 14);
    if (!seg || big) { seg = { x0: r.x, x1: r.x + r.w, runs: [] }; segs.push(seg); }
    else if (gap > (INDIC.test(r.s) || INDIC.test(seg.runs.at(-1).s) ? 0.3 : 0.1) * Math.min(lastFs, r.fs) && !/\s$/.test(seg.runs.at(-1).s) && !/^\s/.test(r.s)) seg.runs.push({ s: ' ', fs: r.fs, fam: r.fam, b: seg.runs.at(-1).b, i: seg.runs.at(-1).i, c: seg.runs.at(-1).c });
    const last = seg.runs.at(-1);
    if (last && last.fs === r.fs && last.fam === r.fam && last.b === r.b && last.i === r.i && last.c === r.c) last.s += r.s; else seg.runs.push({ s: r.s, fs: r.fs, fam: r.fam, b: r.b, i: r.i, c: r.c });
    seg.x1 = Math.max(seg.x1, r.x + r.w); end = r.x + r.w; lastFs = r.fs;
  }
  for (const s of segs) { if (s.runs.length) { s.runs.at(-1).s = s.runs.at(-1).s.replace(/\s+$/, ''); s.runs[0].s = s.runs[0].s.replace(/^\s+/, ''); } s.text = s.runs.map(q => q.s).join(''); }
  const good = segs.filter(s => s.text.trim()); if (!good.length) return null;
  const chars = good.reduce((n, s) => n + s.text.length, 0), bold = good.reduce((n, s) => n + s.runs.filter(q => q.b).reduce((m, q) => m + q.s.length, 0), 0);
  return { y: row.y, fs: row.fs, segs: good, x0: good[0].x0, x1: good.at(-1).x1, chars, bold: bold > chars * 0.6 };
}
const buildLines = runs => clusterRows(runs).map(rowToLine).filter(Boolean).sort((a, b) => a.y - b.y);

function findGutter(rows, L, R) {
  if (rows.length < 4) return null;
  const W = R - L, bins = new Array(Math.ceil(W) + 2).fill(0);
  for (const l of rows) for (const s of l.r) for (let x = Math.max(0, Math.floor(s.x - L)); x <= Math.min(bins.length - 1, Math.ceil(s.x + s.w - L)); x++) bins[x]++;
  let best = null, st = -1; const hi = Math.ceil(W * 0.7);
  for (let x = Math.floor(W * 0.3); x <= hi + 1; x++) {
    const empty = x <= hi && bins[x] <= rows.length * 0.1;
    if (empty && st < 0) st = x; if (!empty && st >= 0) { if (x - st >= 10 && (!best || x - st > best[1] - best[0])) best = [st, x]; st = -1; }
  }
  if (!best) return null;
  const gx = L + (best[0] + best[1]) / 2; let both = 0, full = 0;
  for (const l of rows) {
    const a = l.r.filter(s => s.x + s.w / 2 < gx), b = l.r.filter(s => s.x + s.w / 2 >= gx);
    if (a.length && b.length) { both++; const aw = Math.max(...a.map(s => s.x + s.w)) - Math.min(...a.map(s => s.x)), bw = Math.max(...b.map(s => s.x + s.w)) - Math.min(...b.map(s => s.x)); if (aw >= 0.55 * (gx - L) && bw >= 0.55 * (R - gx)) full++; }
  }
  return both >= 4 && full >= 0.5 * both ? gx : null;
}

function layoutPage(runs, imgs, W, H, shapes) {
  let rt = null; try { rt = shapes ? rectTables(shapes, runs, imgs, W, H) : null; } catch (e) { console.warn('tables skipped', e); }
  const fsAll = pct(runs.filter(r => r.s.trim().length > 3).map(r => r.fs), 0.5) || 11;
    if (rt) { runs = runs.filter(r => !rt.usedRuns.has(r)); imgs = imgs.filter(i => !rt.usedImgs.has(i)); }
  const rows = clusterRows(runs), lines = rows.map(rowToLine).filter(Boolean), body = lines.filter(l => l.chars > 0);
  const out = { blocks: [], W, H }, floats = rt ? rt.items : [];
  if (!body.length && !imgs.length && !floats.length) return Object.assign(out, { L: 36, R: W - 36, top: 36 });
  let L = body.length ? pct(body.map(l => l.x0), 0.03) : 1e9, R = body.length ? pct(body.map(l => l.x1), 0.97) : -1e9;
  for (const f of floats) { L = Math.min(L, f.left); R = Math.max(R, f.right); }
  if (L > 1e8) L = 36; if (R < -1e8) R = W - 36;
  const fsBody = pct(body.filter(l => l.chars > 20).map(l => l.fs), 0.5) || pct(body.map(l => l.fs), 0.5) || fsAll;
  const gx = findGutter(rows, L, R), items = [];
  const regions = [];
  if (gx) {
    let band = [];
    const flush = () => { if (!band.length) return; const left = [], right = []; for (const row of band) { const a = row.r.filter(s => s.x + s.w / 2 < gx), b = row.r.filter(s => s.x + s.w / 2 >= gx); if (a.length) { const l = rowToLine({ ...row, r: a }); if (l) left.push(l); } if (b.length) { const l = rowToLine({ ...row, r: b }); if (l) right.push(l); } } if (left.length && right.length) regions.push({ pair: true, gx, a: { L, R: gx - 6, lines: left.sort((p, q) => p.y - q.y) }, b: { L: gx + 6, R, lines: right.sort((p, q) => p.y - q.y) } }); else if (left.length) regions.push({ L, R: gx - 6, lines: left.sort((p, q) => p.y - q.y) }); else if (right.length) regions.push({ L: gx + 6, R, lines: right.sort((p, q) => p.y - q.y) }); band = []; };
    for (const row of rows.slice().sort((p, q) => p.y - q.y)) { const span = row.r.some(s => s.x < gx - 4 && s.x + s.w > gx + 4) || row.fs >= 1.3 * fsBody; if (span) { flush(); const l = rowToLine(row); if (l) regions.push({ L, R, lines: [l] }); } else band.push(row); }
    flush();
  } else regions.push({ L, R, lines: body.sort((a, b) => a.y - b.y) });
  const prep = rg => { const longRight = pct(rg.lines.filter(l => l.segs.length === 1 && l.chars >= 30).map(l => l.x1), 0.92) || rg.R; rg.Reff = Math.min(rg.R, Math.max(longRight, rg.L + 40)); rg.fs = fsBody; return rg; };
  for (const rg of regions) {
    if (rg.pair) {
      const A = prep(rg.a), B = prep(rg.b), ba = regionBlocks(A), bb = regionBlocks(B), all = [...ba, ...bb];
      items.push({ t: 'cols', top: Math.min(...all.map(x => x.top)), bottom: Math.max(...all.map(x => x.bottom)), cols: [{ x0: A.L, x1: B.L, blocks: ba, pad: B.L - A.R }, { x0: B.L, x1: B.R, blocks: bb, pad: 0 }] });
    } else for (const b of regionBlocks(prep(rg))) items.push(b);
  }
  for (const im of imgs) items.push({ t: 'img', top: im.y, bottom: im.y + im.h, x: im.x, w: im.w, h: im.h, png: im.png, pw: im.pw, ph: im.ph });
  for (const f of floats) { if (f.t === 'rtbl') prepCells(f, fsBody); items.push(f); }
  /* keep column order for regions of the same band: sort only images, tables and rules into the flow by top */
  const FL = new Set(['img', 'rtbl', 'rule']), flow = []; const imgsSorted = items.filter(b => FL.has(b.t)).sort((a, b) => a.top - b.top), rest = items.filter(b => !FL.has(b.t));
  for (const b of rest) { while (imgsSorted.length && imgsSorted[0].top <= b.top - 1) flow.push(imgsSorted.shift()); flow.push(b); }
  flow.push(...imgsSorted);
  out.blocks = flow; out.L = L; out.R = R; out.fsBody = fsBody; out.top = Math.min(...flow.map(b => b.top).concat([H]));
  return out;
}

const BULLET = /^(?:[\u2022\u25AA\u25E6\u25CF\u25CB\u25A0\u2023\u2043\u2219\u00B7\-\u2013\u2014\*]|\(?\d{1,3}[.)]|\(?[a-zA-Z][.)]|\(?[ivxIVX]{1,4}[.)])\s+/;
function regionBlocks(rg) {
  const lines = rg.lines, blocks = []; let i = 0;
  const multi = l => l.segs.length >= 2;
  while (i < lines.length) {
    /* table: consecutive lines with several aligned segments */
    if (multi(lines[i]) && i + 1 < lines.length && (multi(lines[i + 1]) || (lines[i + 1].segs.length === 1 && i + 2 < lines.length && multi(lines[i + 2])))) {
      let j = i; const rows = [];
      while (j < lines.length) {
        const l = lines[j], pitch = j > i ? l.y - lines[j - 1].y : 0, fsr = l.fs;
        if (j > i && pitch > 3.4 * fsr) break;
        if (multi(l)) rows.push(l); else if (j + 1 < lines.length && multi(lines[j + 1]) && pitch < 1.9 * fsr) rows.push(l); else break;
        j++;
      }
      if (rows.filter(multi).length >= 2) { const t = makeTable(rows, rg); if (t) { blocks.push(t); i = j; continue; } }
    }
    /* paragraph */
    const first = lines[i];
    if (multi(first)) { blocks.push(paraFrom([first], rg, true)); i++; continue; }
    const grp = [first]; let k = i + 1;
    while (k < lines.length) {
      const prev = grp.at(-1), nx = lines[k];
      if (multi(nx)) break;
      const pitch = nx.y - prev.y, tight = grp.length > 1 ? Math.max(1.3 * (grp.at(-1).y - grp.at(-2).y), 1.45 * prev.fs) : 1.65 * Math.max(prev.fs, nx.fs);
      const bulletNext = BULLET.test(nx.segs[0].text) && !(prev.segs[0].text && /^[a-z]/.test(nx.segs[0].text.replace(BULLET, '')) && false);
      const sizeChg = Math.abs(nx.fs - prev.fs) > 0.12 * prev.fs, styleChg = nx.bold !== prev.bold;
      const indentNew = nx.x0 > grp[0].x0 + 1.2 * prev.fs && nx.x0 > prev.x0 + 1.2 * prev.fs && grp.length > 0 && !(grp.length > 1 && nx.x0 > grp[1].x0 - 1);
      const words = nx.segs[0].text.split(/\s+/)[0] || '', avg = (prev.x1 - prev.x0) / Math.max(1, prev.chars), fits = prev.x1 + avg * (words.length + 1) <= rg.Reff + 0.4 * avg;
      const ctr = l => Math.abs((l.x0 + l.x1) / 2 - (rg.L + rg.R) / 2) < 0.02 * (rg.R - rg.L) && l.x0 > rg.L + 0.06 * (rg.R - rg.L);
      const alignChg = ctr(prev) !== ctr(nx);
      if (pitch > tight || bulletNext || sizeChg || styleChg || indentNew || fits || alignChg || pitch < 0.4 * prev.fs) break;
      grp.push(nx); k++;
    }
    blocks.push(paraFrom(grp, rg, false)); i = k;
  }
  return blocks;
}
function paraFrom(grp, rg, tabbed) {
  const first = grp[0], last = grp.at(-1), width = rg.R - rg.L, ctr = l => Math.abs((l.x0 + l.x1) / 2 - (rg.L + rg.R) / 2) < 0.02 * width && l.x0 > rg.L + 0.06 * width;
  let align = 'left';
  if (!tabbed) {
    if (grp.every(ctr)) align = 'center';
    else if (grp.every(l => Math.abs(l.x1 - rg.R) < 0.015 * width && l.x0 > rg.L + 0.2 * width)) align = 'right';
    else if (grp.length >= 3 && grp.slice(0, -1).every(l => Math.abs(l.x1 - rg.Reff) < 0.012 * width)) align = 'both';
  }
  const bodyX = grp.length > 1 ? Math.min(...grp.slice(1).map(l => l.x0)) : first.x0, hang = first.x0 - bodyX;
  const left = align === 'left' || align === 'both' ? Math.max(0, bodyX - rg.L) : 0;
  const lineRuns = [];
  grp.forEach((l, gi) => {
    if (gi) { const prevText = lineRuns.length ? lineRuns.at(-1).s : ''; if (align !== 'left' && align !== 'both') lineRuns.push({ br: true }); else if (/[A-Za-z\u0900-\u097F]-$/.test(prevText) && /^[a-z]/.test(l.segs[0].text)) lineRuns.at(-1).s = prevText.slice(0, -1); else if (prevText && !/\s$/.test(prevText)) lineRuns.push({ ...l.segs[0].runs[0], s: ' ' }); }
    l.segs.forEach((s, si) => { if (si) lineRuns.push({ tab: true, at: s.x0 }); s.runs.forEach(r => lineRuns.push({ ...r })); });
  });
  const pitch = grp.length > 1 ? (last.y - first.y) / (grp.length - 1) : 0;
  const tabs = tabbed ? first.segs.slice(1).map(s => ({ at: s.x0, right: s.x1 > rg.R - 4 && s.x0 > rg.L + 0.5 * width })) : [];
  return { t: 'p', top: first.y - 0.8 * first.fs, bottom: last.y + 0.25 * last.fs, y0: first.y, y1: last.y, fs: first.fs, pitch, align, left: tabbed ? Math.max(0, first.x0 - rg.L) : left, first: tabbed ? 0 : (hang > 0.5 ? hang : (hang < -0.5 ? hang : 0)), runs: lineRuns, tabs, L: rg.L, bold: first.bold, big: false };
}
function makeTable(rows, rg) {
  const xs = []; rows.forEach(r => r.segs.forEach(s => xs.push(s.x0))); xs.sort((a, b) => a - b);
  const anchors = []; for (const x of xs) { const a = anchors.at(-1); if (a && x - a.x < 7) { a.n++; a.x = (a.x * (a.n - 1) + x) / a.n; } else anchors.push({ x, n: 1 }); }
  const need = Math.max(2, Math.round(rows.length * 0.3)), cols = anchors.filter(a => a.n >= need).map(a => a.x);
  if (cols.length < 2) return null;
  const colOf = x => { let c = 0; for (let k = 0; k < cols.length; k++) if (x >= cols[k] - 7) c = k; return c; };
  const rowOut = [];
  for (const r of rows) {
    const cells = new Array(cols.length).fill(null);
    for (const s of r.segs) { const c = colOf(s.x0); let span = 1; while (c + span < cols.length && cols[c + span] < s.x1 - 7) span++; if (!cells[c]) cells[c] = { s, span }; else { cells[c].s = { ...cells[c].s, runs: [...cells[c].s.runs, { s: ' ', fs: s.runs[0].fs, fam: s.runs[0].fam }, ...s.runs] }; } }
    rowOut.push({ cells, fs: r.fs, y: r.y });
  }
  const right = Math.max(...rows.map(r => r.x1)), widths = cols.map((x, k) => (k + 1 < cols.length ? cols[k + 1] : Math.min(rg.R, right + 8)) - x);
  const last = rows.at(-1), first = rows[0];
  return { t: 'tbl', top: first.y - 0.8 * first.fs, bottom: last.y + 0.3 * last.fs, y0: first.y, left: cols[0] - rg.L, widths, rows: rowOut, L: rg.L };
}

/* ---- blocks -> WordprocessingML ---- */
const tw = pt => Math.round(pt * 20);
function runXml(r) {
  if (r.br) return '<w:r><w:br/></w:r>'; if (r.tab) return '<w:r><w:tab/></w:r>';
  const sz = Math.max(2, Math.round(r.fs * 2)), f = r.fam || 'Arial';
  return `<w:r><w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="Mangal"/>${r.b ? '<w:b/><w:bCs/>' : ''}${r.i ? '<w:i/><w:iCs/>' : ''}${r.c ? `<w:color w:val="${r.c}"/>` : ''}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(r.s)}</w:t></w:r>`;
}
const spXml = (before, line) => `<w:spacing w:before="${tw(Math.max(0, before))}" w:after="0"${line ? ` w:line="${tw(line)}" w:lineRule="atLeast"` : ' w:line="240" w:lineRule="auto"'}/>`;
const capGap = v => Math.min(v, 700);
const spacerP = gap => gap > 4 ? `<w:p><w:pPr><w:spacing w:before="${tw(Math.max(0, gap - 1))}" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr><w:r><w:rPr><w:sz w:val="2"/></w:rPr></w:r></w:p>` : '';
const imgXml = (b, L, R, ctx, cursor) => {
  const id = ++ctx.img, rid = 'rIdImg' + id, wmax = R - L, sc = Math.min(1, wmax / b.w), w = b.w * sc, hh = b.h * sc; ctx.media.push({ rid, name: `image${id}.png`, buf: b.png });
  const before = capGap(b.top - cursor), cx = Math.round(w * 12700), cy = Math.round(hh * 12700), centered = Math.abs(b.x + b.w / 2 - (L + R) / 2) < 0.03 * (R - L) && b.x > L + 0.05 * (R - L);
  return `<w:p><w:pPr>${spXml(before, 0)}<w:ind w:left="${centered ? 0 : tw(Math.max(0, Math.min(b.x - L, wmax - w)))}"/>${centered ? '<w:jc w:val="center"/>' : ''}</w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
};
const NOBORDER = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="nil"/>`).join('');

/* content of one cell of a rectangle table */
function prepCells(tb, fsBody) {
  for (const o of tb.placed) {
    const c = o.cell, cr = tb.cr.get(c), ci = tb.ci.get(c), L = c.x + 2, R = c.x + c.w - 2;
    const lines = clusterRows(cr).map(rowToLine).filter(Boolean).sort((a, b) => a.y - b.y), rg = { L, R, Reff: R, fs: fsBody };
    let blocks = lines.map(l => paraFrom([l], rg, l.segs.length > 1)); const imgs = ci.map(im => ({ t: 'img', top: im.y, bottom: im.y + im.h, x: im.x, w: im.w, h: im.h, png: im.png, pw: im.pw, ph: im.ph }));
    let cursor = c.y;
    if (imgs.length && blocks.length) {
      const minX = Math.min(...blocks.map(b => b.runs.length ? b.L + b.left : 1e9).filter(v => v < 1e9), 1e9), tx = Math.min(...lines.map(l => l.x0));
      const left = imgs.filter(im => im.x + im.w <= tx + 3);
      if (left.length === imgs.length) {
        const ix1 = Math.max(...imgs.map(im => im.x + im.w)), x1 = Math.max(ix1 + 2, tx - 3), top = Math.min(...imgs.map(im => im.top), ...blocks.map(b => b.top)), bottom = Math.max(...imgs.map(im => im.bottom), ...blocks.map(b => b.bottom));
        const rg2 = { L: x1, R, Reff: R, fs: fsBody }; blocks = lines.map(l => paraFrom([l], rg2, l.segs.length > 1));
        blocks = [{ t: 'cols', top, bottom, cols: [{ x0: L, x1, blocks: imgs, pad: 0, cursor: c.y }, { x0: x1, x1: R, blocks, pad: 0, cursor: c.y }] }];
        void minX;
      } else blocks = [...imgs, ...blocks].sort((a, b) => a.top - b.top);
    } else if (imgs.length) blocks = imgs;
    o.blocks = blocks; o.L = L; o.R = R; o.hasImg = imgs.length > 0;
    if (!blocks.length) { o.v = 'top'; o.cursor = c.y; continue; }
    const first = blocks[0], last = blocks.at(-1), above = first.top - c.y, below = c.y + c.h - last.bottom;
    o.need = blocks.reduce((n, b) => n + (b.t === 'p' ? Math.max(b.pitch || 0, 1.17 * b.fs) * Math.max(1, b.runs.filter(r => r.br).length + 1) : (b.bottom - b.top)), 0);
    if (Math.abs(above - below) <= 0.28 * c.h + 1.5) { o.v = 'center'; const lh = first.t === 'p' ? Math.max(first.pitch || 0, 1.17 * first.fs) : 0; o.cursor = first.t === 'p' ? first.top + 0.8 * first.fs - 0.8 * lh : first.top; }
    else { o.v = 'top'; o.cursor = c.y; }
  }
}
const bdrXml = (name, b) => b ? `<w:${name} w:val="single" w:sz="${Math.max(2, Math.min(36, Math.round(b.w * 8)))}" w:space="0" w:color="${b.c}"/>` : `<w:${name} w:val="nil"/>`;
const EMPTYP = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr><w:r><w:rPr><w:sz w:val="2"/></w:rPr></w:r></w:p>';
function rtblXml(b, L, ctx) {
  const widths = b.xs.slice(1).map((x, i) => x - b.xs[i]), tot = b.right - b.left;
  let xml = `<w:tbl><w:tblPr><w:tblW w:w="${tw(tot)}" w:type="dxa"/><w:tblInd w:w="${tw(b.left - L)}" w:type="dxa"/><w:tblBorders>${NOBORDER}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${tw(w)}"/>`).join('')}</w:tblGrid>`;
  for (let r = 0; r < b.R; r++) {
    const rh = b.ys[r + 1] - b.ys[r], rowCells = []; let q = 0, needMax = 0, imgRow = false, spanRow = false;
    while (q < b.C) {
      const o = b.occ[r][q];
      if (!o) { let e = q; while (e < b.C && !b.occ[r][e]) e++; rowCells.push(`<w:tc><w:tcPr><w:tcW w:w="${tw(b.xs[e] - b.xs[q])}" w:type="dxa"/>${e - q > 1 ? `<w:gridSpan w:val="${e - q}"/>` : ''}<w:tcBorders>${['top', 'left', 'bottom', 'right'].map(n => `<w:${n} w:val="nil"/>`).join('')}</w:tcBorders></w:tcPr>${EMPTYP}</w:tc>`); q = e; continue; }
      const span = o.c1 - o.c0, wd = b.xs[o.c1] - b.xs[o.c0], first = r === o.r0, c = o.cell;
      const shd = c.c && c.c !== 'FFFFFF' ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.c}"/>` : '';
      const vm = o.r1 - o.r0 > 1 ? (first ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>') : '';
      const bd = `<w:tcBorders>${bdrXml('top', o.b.top)}${bdrXml('left', o.b.left)}${bdrXml('bottom', o.b.bottom)}${bdrXml('right', o.b.right)}</w:tcBorders>`;
      let inner = EMPTYP;
      if (first) { const x = o.blocks.length ? renderBlocks(o.blocks, o.cursor, o.L, o.R, ctx) : ''; if (x) inner = x; if (o.blocks.length && !/<\/w:p>$/.test(x)) inner = x + EMPTYP; needMax = Math.max(needMax, o.r1 - o.r0 > 1 ? 0 : o.need || 0); if (o.hasImg) imgRow = true; }
      if (o.r1 - o.r0 > 1) spanRow = true;
      rowCells.push(`<w:tc><w:tcPr><w:tcW w:w="${tw(wd)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${vm}${bd}${shd}<w:tcMar><w:top w:w="0" w:type="dxa"/><w:left w:w="${tw(2)}" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="${tw(2)}" w:type="dxa"/></w:tcMar><w:vAlign w:val="${o.v === 'center' ? 'center' : 'top'}"/></w:tcPr>${inner}</w:tc>`);
      q = o.c1;
    }
    const exact = !imgRow && !spanRow && needMax * 1.12 + 1 <= rh;
    xml += `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${tw(rh)}" w:hRule="${exact ? 'exact' : 'atLeast'}"/></w:trPr>${rowCells.join('')}</w:tr>`;
  }
  return xml + '</w:tbl>';
}
function ruleXml(b, L) {
  const cols = []; let x = b.left; const cells = [];
  for (const s of b.segs) { if (s.x - x > 0.5) { cols.push(s.x - x); cells.push(null); } cols.push(s.w); cells.push(s); x = s.x + s.w; }
  let xml = `<w:tbl><w:tblPr><w:tblW w:w="${tw(b.right - b.left)}" w:type="dxa"/><w:tblInd w:w="${tw(b.left - L)}" w:type="dxa"/><w:tblBorders>${NOBORDER}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${cols.map(w => `<w:gridCol w:w="${tw(w)}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:trHeight w:val="20" w:hRule="exact"/></w:trPr>`;
  cells.forEach((s, i) => { xml += `<w:tc><w:tcPr><w:tcW w:w="${tw(cols[i])}" w:type="dxa"/><w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:right w:val="nil"/>${s ? `<w:bottom w:val="single" w:sz="${s.sz}" w:space="0" w:color="${s.c}"/>` : '<w:bottom w:val="nil"/>'}</w:tcBorders></w:tcPr>${EMPTYP}</w:tc>`; });
  return xml + '</w:tr></w:tbl>';
}
function renderBlocks(blocks, cursor, L, R, ctx) {
  let xml = '';
  for (const b of blocks) {
    if (b.t === 'p') {
      const lh = Math.max(b.pitch || 0, 1.17 * b.fs), before = capGap(b.top + 0.8 * b.fs - 0.8 * lh - cursor);
      const ind = b.first < 0 ? `<w:ind w:left="${tw(b.left)}" w:hanging="${tw(-b.first)}"/>` : `<w:ind w:left="${tw(b.left)}"${b.first > 0 ? ` w:firstLine="${tw(b.first)}"` : ''}/>`;
      const tabs = b.tabs.length ? `<w:tabs>${b.tabs.map(t => `<w:tab w:val="${t.right ? 'right' : 'left'}" w:pos="${tw(t.at - L)}"/>`).join('')}</w:tabs>` : '';
      const jc = b.align === 'left' ? '' : `<w:jc w:val="${b.align}"/>`;
      xml += `<w:p><w:pPr>${tabs}${spXml(before, b.pitch > 0 ? b.pitch : 0)}${ind}${jc}</w:pPr>${b.runs.map(runXml).join('')}</w:p>`;
    } else if (b.t === 'tbl') {
      xml += spacerP(capGap(b.top - cursor));
      const tot = b.widths.reduce((a, c) => a + c, 0), bd = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join('');
      xml += `<w:tbl><w:tblPr><w:tblW w:w="${tw(tot)}" w:type="dxa"/><w:tblInd w:w="${tw(b.left)}" w:type="dxa"/><w:tblBorders>${bd}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${b.widths.map(w => `<w:gridCol w:w="${tw(w)}"/>`).join('')}</w:tblGrid>`;
      for (const r of b.rows) {
        xml += '<w:tr>'; let c = 0;
        while (c < r.cells.length) {
          const cell = r.cells[c];
          if (!cell) { let e = c; while (e < r.cells.length && !r.cells[e]) e++; const w = b.widths.slice(c, e).reduce((a, x) => a + x, 0); xml += `<w:tc><w:tcPr><w:tcW w:w="${tw(w)}" w:type="dxa"/>${e - c > 1 ? `<w:gridSpan w:val="${e - c}"/>` : ''}</w:tcPr><w:p><w:pPr>${spXml(0, 0)}</w:pPr></w:p></w:tc>`; c = e; continue; }
          const w = b.widths.slice(c, c + cell.span).reduce((a, x) => a + x, 0);
          xml += `<w:tc><w:tcPr><w:tcW w:w="${tw(w)}" w:type="dxa"/>${cell.span > 1 ? `<w:gridSpan w:val="${cell.span}"/>` : ''}</w:tcPr><w:p><w:pPr>${spXml(1, 0)}</w:pPr>${cell.s.runs.map(runXml).join('')}</w:p></w:tc>`; c += cell.span;
        }
        xml += '</w:tr>';
      }
      xml += '</w:tbl>';
    } else if (b.t === 'rtbl' || b.t === 'rule') {
      if (/<\/w:tbl>$/.test(xml)) xml += EMPTYP;
      xml += spacerP(capGap(b.top - cursor)); xml += b.t === 'rtbl' ? rtblXml(b, L, ctx) : ruleXml(b, L);
    } else if (b.t === 'cols') {
      xml += spacerP(capGap(b.top - cursor));
      const tot = b.cols.reduce((a, c) => a + (c.x1 - c.x0), 0);
      xml += `<w:tbl><w:tblPr><w:tblW w:w="${tw(tot)}" w:type="dxa"/><w:tblInd w:w="${tw(b.cols[0].x0 - L)}" w:type="dxa"/><w:tblBorders>${NOBORDER}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${b.cols.map(c => `<w:gridCol w:w="${tw(c.x1 - c.x0)}"/>`).join('')}</w:tblGrid><w:tr>`;
      for (const c of b.cols) { const inner = renderBlocks(c.blocks, c.cursor != null ? c.cursor : c.blocks.length ? c.blocks[0].top : 0, c.x0, c.x1, ctx); xml += `<w:tc><w:tcPr><w:tcW w:w="${tw(c.x1 - c.x0)}" w:type="dxa"/>${c.pad ? `<w:tcMar><w:right w:w="${tw(c.pad)}" w:type="dxa"/></w:tcMar>` : ''}</w:tcPr>${inner || `<w:p><w:pPr>${spXml(0, 0)}</w:pPr></w:p>`}</w:tc>`; }
      xml += '</w:tr></w:tbl>';
    } else xml += imgXml(b, L, R, ctx, cursor);
    cursor = b.bottom;
  }
  if (/<\/w:tbl>$/.test(xml)) xml += `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr><w:r><w:rPr><w:sz w:val="2"/></w:rPr></w:r></w:p>`;
  return xml;
}
function docxPage(pg, ctx) {
  const c0 = ctx.cont && ctx.n ? (pg.blocks[0] ? pg.blocks[0].top - 10 : 0) : pg.topM; ctx.n = (ctx.n || 0) + 1;
  return renderBlocks(pg.blocks, c0, pg.L, pg.R, ctx);
}
const sect = pg => `<w:sectPr><w:pgSz w:w="${tw(pg.W)}" w:h="${tw(pg.H)}"${pg.W > pg.H ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${tw(pg.topM)}" w:right="${tw(Math.max(8, pg.W - pg.R))}" w:bottom="${tw(14)}" w:left="${tw(pg.L)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
async function buildLayoutDocx(pages, sections) {
  const ctx = { img: 0, media: [], cont: !sections }; let body = '';
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  pages.forEach((pg, pi) => {
    pg.L = Math.max(10, Math.min(pg.L, pg.W * 0.45)); pg.R = Math.min(pg.W - 8, Math.max(pg.R, pg.W * 0.55)); pg.topM = Math.max(0, Math.min((pg.top ?? 36) - 1, pg.H * 0.4));
    const first = pages[0]; if (!sections && pi) { pg.L = first.L; pg.R = first.R; pg.topM = first.topM; pg.W = first.W; pg.H = first.H; }
    let x = docxPage(pg, ctx);
    if (!x) x = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>';
    if (sections) {
      if (/<\/w:tbl>$/.test(x) || /<\/w:drawing><\/w:r><\/w:p>$/.test(x) && false) x += '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>';
      if (pi < pages.length - 1) x = x.replace(/<\/w:pPr>(?!.*<\/w:pPr>)/s, m => sect(pg) + m);
    }
    body += x;
  });
  const lastPg = pages.at(-1), zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdSet" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' + ctx.media.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('') + '</Relationships>');
  zip.file('word/settings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>');
  ctx.media.forEach(m => zip.file('word/media/' + m.name, m.buf));
  zip.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Mangal"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-IN" w:bidi="hi-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${sect(lastPg)}</w:body></w:document>`);
  return zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME, compression: 'DEFLATE' });
}

/* OCR words -> same runs as a text PDF */
async function ocrRuns(canvas, scale, lang, label) {
  const w = await ocrEngine(lang); ocrTick = p => say(`${label}: reading text… ${Math.round(p * 100)}%`);
  let data; try { ({ data } = await w.recognize(canvas, {}, { text: true, blocks: true })); } finally { ocrTick = null; }
  const lines = []; for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) if ((l.words || []).length) lines.push(l);
  const med = pct(lines.map(l => l.bbox.y1 - l.bbox.y0), 0.5) || 20, runs = [];
  for (const l of lines) {
    const lh = l.bbox.y1 - l.bbox.y0, ratio = lh / med, fs = Math.max(5, Math.round((ratio > 0.8 && ratio < 1.3 ? 1 : ratio) * med * 1.0 / scale * 2) / 2);
    for (const wd of l.words) { if (!wd.text.trim()) continue; const slope = l.baseline && l.baseline.has_baseline !== false ? (l.baseline.y1 - l.baseline.y0) / Math.max(1, l.baseline.x1 - l.baseline.x0) : 0, base = l.baseline && l.baseline.has_baseline !== false ? l.baseline.y0 + (wd.bbox.x0 - l.baseline.x0) * slope : l.bbox.y1 - 0.2 * lh; runs.push({ k: wd.confidence, s: wd.text, x: wd.bbox.x0 / scale, y: base / scale, w: (wd.bbox.x1 - wd.bbox.x0) / scale, fs, fam: 'Arial', b: ratio > 1.25 && l.words.length < 14, i: false }); }
  }
  return { runs, conf: data.confidence };
}
let ocrChain = Promise.resolve();
const ocrOnce = fn => { const run = ocrChain.then(fn, fn); ocrChain = run.catch(() => { }); return run; };
/* Vector charts, barcodes, QR codes and stencil images cannot be rebuilt as Word text or tables.
   Find the areas they cover, so that those areas can be copied from the rendered page as pictures. */
function graphicRegions(ops, lib, vp, runs) {
  const O = lib.OPS, N = ops.fnArray.length; if (N > 60000) return [];
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  let ctm = [1, 0, 0, 1, 0, 0], fc = '000000', pending = []; const stack = [], paths = [], masks = [];
  const pt = (x, y) => vp.convertToViewportPoint(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]);
  const boxOf = pts => { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
  const addPath = ([pops, co]) => {
    let ci = 0, cur = null;
    const end = () => { if (cur && cur.pts.length > 1) { const b = Object.assign(boxOf(cur.pts), { art: cur.art, rect: cur.rect }); if (!b.rect) b.rect = !b.art && cur.pts.length >= 4; pending.push(b); } cur = null; };
    const line = p => { const q = cur.pts.at(-1); if (Math.abs(p[0] - q[0]) > 1 && Math.abs(p[1] - q[1]) > 1) cur.art++; cur.pts.push(p); };
    for (const op of pops) {
      if (op === O.moveTo) { end(); cur = { pts: [pt(co[ci], co[ci + 1])], art: 0 }; ci += 2; }
      else if (op === O.lineTo) { if (cur) line(pt(co[ci], co[ci + 1])); ci += 2; }
      else if (op === O.curveTo || op === O.curveTo2 || op === O.curveTo3) { const k = op === O.curveTo ? 6 : 4; if (cur) { cur.art++; for (let q = 0; q < k; q += 2) cur.pts.push(pt(co[ci + q], co[ci + q + 1])); } ci += k; }
      else if (op === O.rectangle) { end(); const [x, y, w, hh] = [co[ci], co[ci + 1], co[ci + 2], co[ci + 3]]; ci += 4; pending.push(Object.assign(boxOf([pt(x, y), pt(x + w, y + hh), pt(x + w, y), pt(x, y + hh)]), { art: 0, rect: true })); }
    }
    end();
  };
  const commit = filled => { for (const p of pending) if (!(filled && fc === 'FFFFFF') && paths.length < 6000) paths.push({ ...p, filled, c: fc }); pending = []; };
  for (let k = 0; k < N; k++) {
    const fn = ops.fnArray[k], a = ops.argsArray[k];
    if (fn === O.save) stack.push([ctm.slice(), fc]);
    else if (fn === O.restore || fn === O.paintFormXObjectEnd) [ctm, fc] = stack.pop() || [ctm, fc];
    else if (fn === O.paintFormXObjectBegin) { stack.push([ctm.slice(), fc]); if (a && a[0]) ctm = mul(ctm, a[0]); }
    else if (fn === O.transform) ctm = mul(ctm, a);
    else if (fn === O.setFillRGBColor) fc = hex2(a[0], a[1], a[2]);
    else if (fn === O.constructPath) addPath(a);
    else if (fn === O.fill || fn === O.eoFill || fn === O.fillStroke || fn === O.eoFillStroke || fn === O.closeFillStroke || fn === O.closeEOFillStroke) commit(true);
    else if (fn === O.stroke || fn === O.closeStroke) commit(false);
    else if (fn === O.endPath) pending = [];
    else if (fn === O.paintImageMaskXObject) masks.push(boxOf([pt(0, 0), pt(1, 1), pt(1, 0), pt(0, 1)]));
  }
  const W = vp.width, H = vp.height, bw = b => b.x1 - b.x0, bh = b => b.y1 - b.y0, area = b => bw(b) * bh(b);
  const union = list => list.reduce((u, b) => ({ x0: Math.min(u.x0, b.x0), y0: Math.min(u.y0, b.y0), x1: Math.max(u.x1, b.x1), y1: Math.max(u.y1, b.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const near = (a, b, g) => a.x0 <= b.x1 + g && b.x0 <= a.x1 + g && a.y0 <= b.y1 + g && b.y0 <= a.y1 + g;
  const cluster = (list, gap) => {
    const par = list.map((_, i) => i), root = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const s = list.map((b, i) => i).sort((i, j) => list[i].x0 - list[j].x0);
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length && list[s[j]].x0 <= list[s[i]].x1 + gap; j++) if (near(list[s[i]], list[s[j]], gap)) par[root(s[j])] = root(s[i]);
    const g = new Map(); list.forEach((b, i) => { const r = root(i); if (!g.has(r)) g.set(r, []); g.get(r).push(b); }); return [...g.values()];
  };
  const textIn = b => runs.filter(r => { const x = r.x + r.w / 2, y = r.y - r.fs * 0.3; return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; });
  const wordy = b => { const t = textIn(b); return t.reduce((s, r) => s + r.s.trim().length, 0) > 400 || t.reduce((s, r) => s + r.w * r.fs, 0) > area(b) * 0.3; };
  const withLabels = u => union([u, ...runs.filter(r => { const t = r.s.trim(), x = r.x + r.w / 2, y = r.y - r.fs * 0.3; return t && t.length <= 8 && x >= u.x0 - 22 && x <= u.x1 + 22 && y >= u.y0 - 14 && y <= u.y1 + 18; })
    .map(r => ({ x0: r.x, y0: r.y - r.fs, x1: r.x + r.w, y1: r.y + r.fs * 0.25 }))]);
  const small = paths.filter(p => area(p) < W * H * 0.5 && !(bw(p) > W * 0.8 && bh(p) < 3));
  const found = masks.filter(b => bw(b) >= 14 && bh(b) >= 14);
  /* barcodes and QR codes: many small dark filled modules packed closely */
  const dark = c => parseInt(c.slice(0, 2), 16) + parseInt(c.slice(2, 4), 16) + parseInt(c.slice(4), 16) < 300;
  for (const g of cluster(small.filter(p => p.filled && p.rect && dark(p.c) && Math.min(bw(p), bh(p)) <= 8 && Math.max(bw(p), bh(p)) <= 90), 7)) {
    const u = union(g); if (g.length >= 20 && bw(u) >= 24 && bh(u) >= 24 && g.reduce((s, b) => s + area(b), 0) >= area(u) * 0.18) found.push(u);
  }
  /* charts and drawings with curves or slanted lines (a single rounded box has too few to count) */
  for (const g of cluster(small, 8)) {
    const u = union(g), art = g.reduce((s, b) => s + b.art, 0), slices = new Set(g.filter(b => b.filled && b.art).map(b => b.c)).size;
    if ((art >= 8 || (art >= 4 && slices >= 2)) && bw(u) >= 30 && bh(u) >= 30 && area(u) <= W * H * 0.7 && !wordy(u)) found.push(withLabels(u));
  }
  /* plain bar charts: coloured bars of different heights standing on one baseline */
  const bars = small.filter(p => p.filled && p.rect && bw(p) >= 4 && bh(p) >= 4).sort((a, b) => a.y1 - b.y1);
  for (let i = 0, j; i < bars.length; i = j) {
    for (j = i + 1; j < bars.length && bars[j].y1 - bars[i].y1 < 1.5; j++);
    const g = bars.slice(i, j).sort((a, b) => a.x0 - b.x0), ws = g.map(bw), u = union(g);
    if (g.length >= 3 && new Set(g.map(b => Math.round(bh(b) / 3))).size >= 3 && Math.max(...ws) < Math.min(...ws) * 1.6
      && g.every((b, n) => !n || b.x0 - g[n - 1].x1 > 1) && g.filter(b => textIn(b).length).length < g.length / 2 && !wordy(u))
      found.push(withLabels(union([u, ...small.filter(p => Math.min(bw(p), bh(p)) < 2 && near(p, u, 4) && Math.max(bw(p), bh(p)) < Math.max(bw(u), bh(u)) * 1.4)])));
  }
  let merged = found, n;
  do { n = merged.length; merged = cluster(merged, 3).map(union); } while (merged.length < n);
  /* graphics standing side by side, with no text between them, become one picture so that they stay side by side */
  merged.sort((a, b) => a.x0 - b.x0);
  for (let i = 0; i < merged.length; i++) for (let j = i + 1; j < merged.length; j++) {
    const a = merged[i], b = merged[j], overlap = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), gap = { x0: a.x1, y0: Math.min(a.y0, b.y0), x1: b.x0, y1: Math.max(a.y1, b.y1) };
    if (overlap > Math.min(bh(a), bh(b)) * 0.5 && (gap.x1 <= gap.x0 || !textIn(gap).some(r => r.s.trim()))) { merged[i] = union([a, b]); merged.splice(j, 1); j = i; }
  }
  return merged.map(b => ({ x0: Math.max(0, b.x0 - 3), y0: Math.max(0, b.y0 - 3), x1: Math.min(W, b.x1 + 3), y1: Math.min(H, b.y1 + 3) })).filter(b => area(b) <= W * H * 0.8).slice(0, 20);
}
async function cropRegions(doc, n, vp, regions) {
  const sc = Math.min(3, 3000 / Math.max(vp.width, vp.height)), r = await render(doc, n, sc), out = [];
  for (const b of regions) {
    const w = b.x1 - b.x0, hh = b.y1 - b.y0, c = h('canvas', { width: Math.max(1, Math.round(w * sc)), height: Math.max(1, Math.round(hh * sc)) });
    c.getContext('2d').drawImage(r.canvas, b.x0 * sc, b.y0 * sc, w * sc, hh * sc, 0, 0, c.width, c.height);
    out.push({ x: b.x0, y: b.y0, w, h: hh, png: await (await toBlob(c, 'image/png')).arrayBuffer(), pw: c.width, ph: c.height });
  }
  r.canvas.width = 0; return out;
}
async function layoutForPage(doc, n, mode, lang, label, lib, bytes) {
  const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 });
  if (mode !== 'ocr') {
    let { runs, imgs, shapes } = await pdfRuns(page, lib, vp, true, bytes);
    const chars = runs.reduce((s, r) => s + r.s.trim().length, 0), dev = runs.filter(r => INDIC.test(r.s)), broken = dev.length > 8 && dev.filter(r => /[\uFFFD]/.test(r.s)).length > dev.length * 0.15;
    if (mode === 'text' || (chars >= 25 && !(mode === 'auto' && broken))) {
      try { const csc = Math.min(1.6, 2000 / Math.max(vp.width, vp.height)), rc = await render(doc, n, csc); colourRuns(runs, rc.canvas, csc); if (shapes) sampleFills(shapes.fills, rc.canvas, csc); rc.canvas.width = 0; } catch (e) { console.warn('colours skipped', e); }
      try {
        const regions = graphicRegions(await page.getOperatorList(), lib, vp, runs);
        if (regions.length) {
          const crops = await cropRegions(doc, n, vp, regions), inside = (x, y) => regions.some(b => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
          runs = runs.filter(r => !inside(r.x + r.w / 2, r.y - r.fs * 0.3));
          imgs = [...imgs.filter(i => !inside(i.x + i.w / 2, i.y + i.h / 2)), ...crops];
          if (shapes) shapes.fills = shapes.fills.filter(f => !inside(f.x + f.w / 2, f.y + f.h / 2));
        }
      } catch (e) { console.warn('graphics skipped', e); }
      return { pg: layoutPage(runs, imgs, vp.width, vp.height, shapes), ocr: false };
    }
  }
  return ocrOnce(async () => {
    const sc = Math.min(4, 2400 / Math.max(vp.width, vp.height)), r = await render(doc, n, sc), o = await ocrRuns(r.canvas, sc, lang, label); r.canvas.width = 0;
    return { pg: layoutPage(o.runs, [], vp.width, vp.height), ocr: true, conf: o.conf };
  });
}

/* ---------- "Exact look" mode ----------
   Everything that is not text stays in a picture behind the page, exactly as the PDF draws it.
   The text is placed on top, line by line, in editable Word frames at its original position. */
let paintChain = Promise.resolve();
function paintPage(doc, n, scale, withText = true) {
  const run = paintChain.then(async () => {
    if (withText) return render(doc, n, scale);
    const protos = [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D].filter(Boolean).map(c => c.prototype), saved = [];
    for (const p of protos) for (const name of ['fillText', 'strokeText']) {
      const original = p[name]; saved.push([p, name, original]);
      /* rotated or mirrored text (watermarks, side labels) stays in the picture */
      p[name] = function (...args) { const m = this.getTransform(); if (Math.abs(m.b) > Math.abs(m.a) * 0.02 || m.a < 0) return original.apply(this, args); };
    }
    try { return await render(doc, n, scale); } finally { for (const [p, name, original] of saved) p[name] = original; }
  });
  paintChain = run.catch(() => { });
  return run;
}
/* paint over words that are part of a scanned picture, using the colour around each word, and remember the ink colour */
function eraseRuns(canvas, runs, sc) {
  const x = canvas.getContext('2d', { willReadFrequently: true });
  for (const r of runs) {
    const l = Math.max(0, Math.floor((r.x - 0.5) * sc)), t = Math.max(0, Math.floor((r.y - r.fs * 0.85) * sc)), w = Math.min(canvas.width - l, Math.ceil((r.w + 1) * sc)), hh = Math.min(canvas.height - t, Math.ceil(r.fs * 1.12 * sc));
    if (w < 3 || hh < 3) continue;
    const d = x.getImageData(l, t, w, hh).data, edge = [];
    for (let i = 0; i < w; i++) edge.push(i * 4, ((hh - 1) * w + i) * 4);
    for (let j = 0; j < hh; j++) edge.push(j * w * 4, (j * w + w - 1) * 4);
    const bg = [0, 1, 2].map(c => edge.map(i => d[i + c]).sort((a, b) => a - b)[Math.floor(edge.length / 2)]), ink = [];
    for (let i = 0; i < d.length; i += 4) { const far = Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]); if (far > 150) ink.push([far, i]); }
    ink.sort((a, b) => b[0] - a[0]);
    const top = ink.slice(0, Math.ceil(ink.length * 0.15));
    if (top.length) { const c = [0, 1, 2].map(j => top.reduce((s, q) => s + d[q[1] + j], 0) / top.length); r.c = c[0] + c[1] + c[2] < 90 ? undefined : hex2(...c); }
    x.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`; x.fillRect(l, t, w, hh);
  }
}
/* OCR gives word boxes, not font sizes: choose one size per line that matches the width of its words */
function fitSizes(runs) {
  const ruler = h('canvas').getContext('2d'), lines = new Map();
  for (const r of runs) { const key = Math.round(r.y / 3); if (!lines.has(key)) lines.set(key, []); lines.get(key).push(r); }
  for (const line of lines.values()) {
    const est = line.map(r => { ruler.font = `${r.b ? 'bold ' : ''}100px Arial, sans-serif`; return r.w * 100 / (ruler.measureText(r.s).width || 1); }).sort((a, b) => a - b)[Math.floor(line.length / 2)];
    for (const r of line) r.fs = Math.round(Math.max(r.fs * 0.6, Math.min(r.fs * 1.1, est)) * 2) / 2;
  }
}
function textSegments(runs) {
  const list = runs.filter(r => !r.rot && r.s.length).sort((a, b) => a.y - b.y || a.x - b.x), rows = [];
  for (const r of list) { const row = rows.at(-1); if (row && Math.abs(r.y - row.y) <= Math.max(1.2, r.fs * 0.2)) row.r.push(r); else rows.push({ y: r.y, r: [r] }); }
  const segs = [];
  for (const row of rows) {
    let cur = null;
    for (const r of row.r.sort((a, b) => a.x - b.x)) {
      const gap = cur ? r.x - cur.end : 0;
      if (cur && !r.s.trim() && r.w > r.fs) { cur = null; continue; }
      if (cur && gap < r.fs * 0.9 && gap > -r.fs) {
        const space = gap > r.fs * 0.15 && !/\s$/.test(cur.runs.at(-1).s) && !/^\s/.test(r.s);
        cur.runs.push(space ? { ...r, s: ' ' + r.s } : r); cur.end = Math.max(cur.end, r.x + r.w); cur.fs = Math.max(cur.fs, r.fs);
      } else if (r.s.trim()) { cur = { x: r.x, y: row.y, end: r.x + r.w, fs: r.fs, runs: [r] }; segs.push(cur); }
    }
  }
  return segs;
}
async function exactPage(doc, n, mode, lang, label, lib, bytes) {
  const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 }), sc = Math.min(3, 2600 / Math.max(vp.width, vp.height));
  let runs = [], scanned = mode === 'ocr', conf;
  if (mode !== 'ocr') {
    ({ runs } = await pdfRuns(page, lib, vp, false, bytes));
    const chars = runs.reduce((s, r) => s + r.s.trim().length, 0), ops = await page.getOperatorList();
    /* searchable scans carry invisible text over a picture: that picture must be cleaned like a scan */
    const invisible = ops.fnArray.some((f, i) => f === lib.OPS.setTextRenderingMode && ops.argsArray[i][0] === 3);
    if (mode === 'auto' && (chars < 25 || invisible)) scanned = true;
  }
  let canvas;
  if (scanned) {
    ({ canvas } = await paintPage(doc, n, sc));
    await ocrOnce(async () => {
      const r = await paintPage(doc, n, Math.min(4, 2400 / Math.max(vp.width, vp.height))), o = await ocrRuns(r.canvas, r.canvas.width / vp.width, lang, label); r.canvas.width = 0;
      /* doubtful words and lone marks (stamps, signatures, box borders) stay in the picture untouched */
      runs = o.runs.filter(w => (w.k == null || w.k >= (w.s.length > 2 ? 45 : 65)) && /[\p{L}\p{N}]/u.test(w.s)); conf = o.conf;
      /* OCR can report the same letters twice: keep the longer word when two boxes cover each other */
      runs = runs.filter((w, i) => !runs.some((v, j) => i !== j && Math.abs(v.y - w.y) < w.fs * 0.5 && Math.min(v.x + v.w, w.x + w.w) - Math.max(v.x, w.x) > w.w * 0.6 && (v.s.length > w.s.length || (v.s.length === w.s.length && j < i))));
    });
    eraseRuns(canvas, runs, sc); fitSizes(runs);
  } else {
    const full = await paintPage(doc, n, sc); colourRuns(runs, full.canvas, sc); full.canvas.width = 0;
    ({ canvas } = await paintPage(doc, n, sc, false));
  }
  const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let blank = true; for (let i = 0; i < px.length; i += 4) if (px[i] < 250 || px[i + 1] < 250 || px[i + 2] < 250) { blank = false; break; }
  let bg = null;
  if (!blank) {
    let blob = await toBlob(canvas, 'image/png'), ext = 'png';
    if (blob.size > 900000) { blob = await toBlob(canvas, 'image/jpeg', 0.9); ext = 'jpeg'; }
    bg = { ext, buf: await blob.arrayBuffer() };
  }
  canvas.width = 0;
  return { pg: { W: vp.width, H: vp.height, bg, segs: textSegments(runs), blocks: [1] }, ocr: scanned, conf };
}
async function buildExactDocx(pages) {
  const ruler = h('canvas').getContext('2d'), media = [];
  const twip = v => Math.round(v * 20);
  /* match the width of each piece of text to the PDF, even when Word uses a different font */
  const fitted = r => {
    ruler.font = `${r.i ? 'italic ' : ''}${r.b ? 'bold ' : ''}100px "${r.fam || 'Arial'}", sans-serif`;
    const natural = ruler.measureText(r.s.trim()).width * r.fs / 100, k = natural > 0 && r.w > 0 ? Math.max(50, Math.min(200, Math.floor(r.w / natural * 100))) : 100;
    return runXml(r).replace('<w:sz ', `<w:w w:val="${k}"/><w:sz `);
  };
  const body = pages.map((pg, i) => {
    const frames = pg.segs.map(s => `<w:p><w:pPr><w:framePr w:w="${twip(s.end - s.x + s.fs * 3)}" w:h="${twip(s.fs * 1.2)}" w:hRule="exact" w:wrap="none" w:hAnchor="page" w:vAnchor="page" w:x="${Math.max(1, twip(s.x))}" w:y="${Math.max(1, twip(s.y - s.fs * 0.93))}"/><w:spacing w:before="0" w:after="0" w:line="${twip(s.fs * 1.15)}" w:lineRule="exact"/></w:pPr>${s.runs.map(fitted).join('')}</w:p>`).join('');
    let pic = '';
    if (pg.bg) {
      const id = media.length + 1, name = `page${id}.${pg.bg.ext}`, cx = Math.round(pg.W * 12700), cy = Math.round(pg.H * 12700);
      media.push({ rid: 'rIdP' + id, name, buf: pg.bg.buf });
      pic = `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${id}" behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:wrapNone/><wp:docPr id="${id}" name="Page ${id} graphics"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdP${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
    }
    const sectPr = `<w:sectPr><w:pgSz w:w="${twip(pg.W)}" w:h="${twip(pg.H)}"${pg.W > pg.H ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
    const last = i === pages.length - 1;
    return `${frames}<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${last ? '' : sectPr}</w:pPr>${pic}</w:p>${last ? sectPr : ''}`;
  }).join('');
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', zip = new JSZip();
  zip.file('[Content_Types].xml', head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  zip.file('_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/_rels/document.xml.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/>${media.map(m => `<Relationship Id="${m.rid}" Type="${REL}/image" Target="media/${m.name}"/>`).join('')}</Relationships>`);
  media.forEach(m => zip.file('word/media/' + m.name, m.buf));
  zip.file('word/styles.xml', head + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Mangal"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-IN" w:bidi="hi-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>');
  zip.file('word/document.xml', `${head}<w:document ${NS}><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME, compression: 'DEFLATE' });
}

const LANGS = [['eng', 'English'], ['hin+eng', 'Hindi + English'], ['hin', 'Hindi only']];
const stopBtn = () => h('button', { type: 'button', className: 'mini', hidden: true, onclick: () => { stopFlag = true; say('Stopping after this page…'); } }, 'Stop');

/* Server mode exists only when the site is built with "server_convert": true. */
const SERVER_MODE = !!document.querySelector('meta[name="luumiya-server"]');
const SERVER_MB = 20;
const receipt = h('p', { className: 'receipt' });
const setReceipt = server => { receipt.textContent = server
  ? 'PRIVACY NOTICE · Server mode: your PDF is uploaded over HTTPS to our converter and its temporary file is deleted right after conversion.'
  : 'PRIVACY RECEIPT · File uploads by this tool: none · Processing: this device · Check it yourself: open your browser’s Network tab while the tool runs and see that nothing is uploaded.'; };
setReceipt(false);

async function serverConvert(file, engine) {
  say('Uploading and converting on the server…');
  let r;
  try { r = await fetch('/api/pdf-to-word?engine=' + encodeURIComponent(engine), { method: 'POST', headers: { 'content-type': 'application/pdf', 'x-upload-consent': 'yes' }, body: file }); }
  catch { fail('Could not reach the server. Check your connection or use Browser mode.'); }
  if (!r.ok || !(r.headers.get('content-type') || '').startsWith(DOCX_MIME)) fail((await r.json().catch(() => ({}))).error || 'Server conversion failed. Please use Browser mode.');
  offer(await r.blob(), stem(file) + '.docx', DOCX_MIME);
  say('Done. Converted on the server. Open the file in Word and proofread it.');
}

const ocrTools = {
  /* Three screens: choose a file, set options, download the result. */
  'pdf-to-word'() {
    let src = null, hasScans = false;
    const stop = stopBtn(), consent = h('input', { type: 'checkbox', id: 'consent' });
    const root = h('div', { className: 'p2w' });
    const bar = h('progress', { className: 'p2w-bar', hidden: true, max: 100, ariaLabel: 'Conversion progress' });

    const drop = dropzone({ accept: 'application/pdf,.pdf', label: 'Select PDF file', onFiles: async ([f]) => {
      src = null; consent.checked = false;
      const opened = await openPdf(f), pagesN = opened.doc.numPages;
      /* look at the first pages to suggest OCR only when it is needed */
      let scanned = 0;
      for (let n = 1; n <= Math.min(10, pagesN); n++) {
        const tc = await (await opened.doc.getPage(n)).getTextContent();
        if (tc.items.reduce((c, i) => c + (i.str || '').trim().length, 0) < 25) scanned++;
      }
      const first = await opened.doc.getPage(1), v = first.getViewport({ scale: 1 }), r = await render(opened.doc, 1, 320 / v.width);
      r.canvas.setAttribute('aria-label', 'Preview of page 1'); r.canvas.setAttribute('role', 'img');
      src = opened; hasScans = scanned > 0;
      thumb.replaceChildren(r.canvas);
      info.textContent = `${f.name}: ${pagesN} pages, ${size(f.size)}`;
      note.hidden = !hasScans;
      root.querySelector(`input[name="ocrmode"][value="${hasScans ? 'ocr' : 'text'}"]`).checked = true;
      langField.hidden = !hasScans;
      show('options');
    } });
    drop.querySelector('strong + span').textContent = SERVER_MODE ? 'or drop it here. In Browser mode it stays on your device.' : 'or drop it here. It stays on your device.';

    const thumb = h('div', { className: 'p2w-thumb' }), info = h('p');
    const remove = h('button', { type: 'button', className: 'mini', onclick: () => { src = null; out.replaceChildren(); say(''); show('start'); } }, 'Choose another file');

    const radio = (value, title, text) => h('label', { className: 'p2w-choice' }, h('input', { type: 'radio', name: 'ocrmode', value, checked: value === 'text' }), h('span', {}, h('strong', {}, title), h('small', {}, text)));
    const note = h('p', { className: 'p2w-note', hidden: true }, 'This PDF seems to contain scanned pages. OCR is selected so that their text can be read.');
    const langField = field('Document language', select('lang', LANGS)); langField.hidden = true;
    const choices = h('fieldset', { className: 'p2w-choices' }, h('legend', {}, 'Text recognition'),
      radio('text', 'No OCR', 'For PDFs where you can select the text.'),
      radio('ocr', 'OCR', 'For scanned pages and photos. Text pages are still read directly.'));
    choices.addEventListener('change', () => { langField.hidden = choices.querySelector('input:checked').value !== 'ocr'; });

    const advanced = h('details', {}, h('summary', {}, 'More options'),
      field('Pages (blank = all)', input('ranges', 'text')),
      h('label', { className: 'p2w-check' }, h('input', { type: 'checkbox', id: 'forceocr' }), ' Run OCR on every page (if copied text looks wrong)'));
    const outputField = field('Word output', select('pb', [['exact', 'Exact look: same page as the PDF'], ['yes', 'Easy editing: real tables and paragraphs'], ['no', 'Continuous text']]));
    const browserOptions = h('div', {}, outputField, note, choices, langField, advanced);

    const where = select('where', [['browser', 'Browser: no upload (default)'], ['server', 'Server: uploads the file']]);
    const serverOptions = h('div', { hidden: true },
      h('p', { className: 'p2w-note' }, h('strong', {}, 'Server mode uploads your PDF. '), 'It is sent over HTTPS to our converter and its temporary file is deleted right after conversion. Do not use it for identity, bank, medical or confidential documents. Up to 20 MB; no OCR; all pages are converted. ', h('a', { href: '/privacy-policy' }, 'Privacy policy')),
      field('Server engine', select('engine', [['auto', 'Automatic'], ['pdf2docx', 'pdf2docx: flowing text and tables'], ['libreoffice', 'LibreOffice: positioned text boxes']])),
      h('label', { className: 'p2w-check' }, consent, ' I agree to upload this file, and I have the right to convert it.'));
    where.addEventListener('change', () => {
      const server = where.value === 'server';
      serverOptions.hidden = !server; browserOptions.hidden = server; consent.checked = false; setReceipt(server); say('');
    });

    const readInBrowser = async () => {
      const n = src.doc.numPages, idx = val('ranges').trim() ? parseRanges(val('ranges'), n).flat() : Array.from({ length: n }, (_, i) => i);
      if (idx.length > 300) fail('Please convert at most 300 pages at a time.');
      const ocrChoice = root.querySelector('input[name="ocrmode"]:checked').value;
      const mode = document.getElementById('forceocr').checked ? 'ocr' : ocrChoice === 'ocr' ? 'auto' : 'text';
      const layout = val('pb'), readPage = layout === 'exact' ? exactPage : layoutForPage;
      const pages = [], confs = []; let ocrCount = 0; stop.hidden = false; bar.value = 0; const lib = await pdfjs();
      try {
        /* pages are read in parallel; Word layout of each page is independent of the others */
        const lim = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)), lang = val('lang'); let next = 0, done = 0, err = null;
        const res = new Array(idx.length);
        await Promise.all(Array.from({ length: Math.min(lim, idx.length) }, async () => {
          while (!err) {
            if (stopFlag) { err = new Error('Stopped. Nothing was saved.'); break; }
            const k = next++; if (k >= idx.length) return;
            try {
              const r = await readPage(src.doc, idx[k] + 1, mode, lang, `Page ${k + 1} of ${idx.length}`, lib, src.bytes);
              if (r.ocr) { ocrCount++; if (ocrCount > 40) throw new Error('OCR is limited to 40 pages at a time in the browser. Choose a range such as 1-40.'); if (r.conf != null) confs.push(r.conf); }
              res[k] = r.pg; done++; bar.value = Math.round(done / idx.length * 100); say(`Converted ${done} of ${idx.length} pages…`);
            } catch (e) { err = err || e; }
          }
        }));
        if (err) { stopFlag = false; throw err; }
        pages.push(...res);
      } finally { stop.hidden = true; stopFlag = false; }
      if (layout !== 'exact' && !pages.some(p => p.blocks.length)) fail('No text was found. If the pages are scans, choose OCR.');
      offer(await (layout === 'exact' ? buildExactDocx(pages) : buildLayoutDocx(pages, layout === 'yes')), stem(src.file) + '.docx', DOCX_MIME);
      const avg = confs.length ? ` OCR confidence averaged ${Math.round(confs.reduce((a, b) => a + b, 0) / confs.length)}%.` : '';
      say(`Done. ${pages.length - ocrCount} page(s) read as text and ${ocrCount} with OCR.${avg} Open the file in Word and proofread it.`);
    };

    const convert = action('Convert to Word', async () => {
      if (!src) fail('Choose a PDF first.');
      const server = SERVER_MODE && val('where') === 'server';
      if (server) {
        if (!consent.checked) fail('Tick the box to agree to the upload, or switch to Browser mode.');
        if (src.file.size > SERVER_MB * 1048576) fail(`Server mode accepts files up to ${SERVER_MB} MB. Use Browser mode for this file.`);
      }
      bar.hidden = false; bar.removeAttribute('value'); side.inert = true; remove.disabled = true;
      try {
        if (server) await serverConvert(src.file, val('engine')); else await readInBrowser();
        show('result');
      } finally { bar.hidden = true; side.inert = false; remove.disabled = false; }
    });
    convert.classList.add('p2w-go');

    const side = h('div', { className: 'p2w-options' }, h('h2', {}, 'PDF to Word'), SERVER_MODE ? field('Conversion mode', where) : null, browserOptions, SERVER_MODE ? serverOptions : null);
    const screens = {
      start: h('div', {}, drop),
      options: h('div', { className: 'p2w-work', hidden: true }, h('div', { className: 'p2w-file' }, thumb, info, remove), h('div', { className: 'p2w-side' }, side, convert, stop, bar)),
      result: h('div', { className: 'p2w-result', hidden: true }, h('h2', {}, 'Your Word file is ready'),
        h('button', { type: 'button', className: 'mini', onclick: () => { out.replaceChildren(); say(''); show('options'); } }, 'Change options'),
        h('button', { type: 'button', className: 'mini', onclick: () => { src = null; out.replaceChildren(); say(''); show('start'); } }, 'Convert another PDF')),
    };
    function show(name) { for (const [k, el] of Object.entries(screens)) el.hidden = k !== name; }
    root.append(...Object.values(screens));
    return [root];
  },

  ocr() {
    let src = null, imgs = []; const info = h('p'), stop = stopBtn();
    return [dropzone({ accept: 'application/pdf,.pdf,image/jpeg,image/png,image/webp', multiple: true, label: 'Choose a scanned PDF or images', onFiles: async fl => {
      const pdf = fl.find(f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
      if (pdf) { src = await openPdf(pdf); imgs = []; info.textContent = `${pdf.name}: ${src.doc.numPages} pages`; }
      else { src = null; imgs = fl.filter(f => f.type.startsWith('image/')); if (!imgs.length) fail('Choose a PDF or an image.'); info.textContent = `${imgs.length} image(s) ready`; }
    } }), info,
      h('div', { className: 'row' }, field('Language', select('lang', LANGS)), field('PDF pages (blank = all)', input('ranges', 'text'))),
      action('Extract text with OCR', async () => {
        if (!src && !imgs.length) fail('Choose a scanned PDF or an image first.');
        const parts = [], confs = []; stop.hidden = false;
        try {
          if (src) {
            const n = src.doc.numPages, idx = val('ranges').trim() ? parseRanges(val('ranges'), n).flat() : Array.from({ length: n }, (_, i) => i);
            if (idx.length > 40) fail('OCR is limited to 40 pages at a time in the browser. Choose a range such as 1-40.');
            for (const [k, i] of idx.entries()) { stopped(); const label = `Page ${k + 1} of ${idx.length}`; say(label + '…'); const r = await pageParas(src.doc, i + 1, 'ocr', val('lang'), label); parts.push(r.paras.map(p => p.text).join('\n\n')); if (r.conf != null) confs.push(r.conf); }
          } else {
            for (const [k, f] of imgs.entries()) {
              stopped(); const label = `Image ${k + 1} of ${imgs.length}`; say(label + '…');
              const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }), long = Math.max(bmp.width, bmp.height), s = long < 1000 ? 2 : long > 3500 ? 3500 / long : 1;
              const c = h('canvas', { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) }), x = c.getContext('2d');
              x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
              const r = await ocrCanvas(c, val('lang'), label); parts.push((imgs.length > 1 ? `----- ${f.name} -----\n` : '') + r.paras.map(p => p.text).join('\n\n')); confs.push(r.conf);
            }
          }
        } finally { stop.hidden = true; stopFlag = false; }
        const all = parts.join('\n\n----- next page -----\n\n').trim();
        if (!all) fail('No text could be read. Try a sharper, straighter scan or choose the right language.');
        offer(new Blob([all], { type: 'text/plain;charset=utf-8' }), (src ? stem(src.file) : 'ocr-text') + '.txt');
        out.append(h('textarea', { readOnly: true, rows: 10, value: all.slice(0, 6000) + (all.length > 6000 ? '\n… (preview shortened, the download has everything)' : ''), ariaLabel: 'Text preview' }));
        const avg = confs.length ? Math.round(confs.reduce((a, b) => a + b, 0) / confs.length) : 0;
        say(`Done. OCR confidence averaged ${avg}%. Proofread numbers and names against the original.`);
      }), stop];
  },
};

/* ---------- tools ---------- */
const tools = {
  merge() {
    const files = []; const list = h('div');
    const redraw = () => list.replaceChildren(fileList(files, redraw));
    return [dropzone({ accept: 'application/pdf,.pdf', multiple: true, label: 'Add PDF files', onFiles: f => { files.push(...f); redraw(); } }), list,
      action('Merge PDFs', async () => {
        if (files.length < 2) fail('Add at least two PDF files.');
        const dst = await PDFDocument.create();
        for (const f of files) {
          say('Adding ' + f.name);
          const src = await PDFDocument.load(await f.arrayBuffer());
          (await dst.copyPages(src, src.getPageIndices())).forEach(p => dst.addPage(p));
        }
        offer(await dst.save(), 'merged.pdf');
      })];
  },

  split() {
    let src; const info = h('p');
    const mode = select('mode', [['extract', 'Extract the chosen pages into one PDF'], ['ranges', 'One PDF for each range (ZIP)'], ['each', 'Every page as its own PDF (ZIP)']]);
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF', onFiles: async ([f]) => { src = await openPdf(f); info.textContent = `${f.name}: ${src.doc.numPages} pages`; } }), info,
      field('What do you want?', mode), field('Pages (example: 1-3, 5, 8-10)', input('ranges', 'text', '1')),
      action('Split PDF', async () => {
        if (!src) fail('Choose a PDF first.');
        const n = src.doc.numPages;
        const groups = val('mode') === 'each' ? Array.from({ length: n }, (_, i) => [i]) : parseRanges(val('ranges'), n);
        if (!groups.length) fail('Enter at least one page number.');
        if (val('mode') === 'extract') return offer(await copyPages(src.bytes, groups.flat()), stem(src.file) + '-pages.pdf');
        const zip = new JSZip();
        for (const [i, g] of groups.entries()) {
          say(`Creating part ${i + 1} of ${groups.length}…`);
          zip.file(`${stem(src.file)}-${i + 1}-p${g[0] + 1}${g.length > 1 ? '-' + (g.at(-1) + 1) : ''}.pdf`, await copyPages(src.bytes, g));
        }
        offer(await zip.generateAsync({ type: 'blob' }), stem(src.file) + '-split.zip');
      })];
  },

  organize() {
    let src, pages = []; const grid = h('div', { className: 'thumbs' });
    const draw = () => grid.replaceChildren(...pages.map((p, i) => {
      const move = d => { const j = i + d; if (j >= 0 && j < pages.length) { [pages[i], pages[j]] = [pages[j], pages[i]]; draw(); } };
      p.thumb.style.transform = `rotate(${p.rot}deg)`;
      const b = (label, aria, fn) => h('button', { type: 'button', className: 'mini', ariaLabel: aria, onclick: fn }, label);
      return h('div', { className: 'thumb' + (p.off ? ' off' : '') }, p.thumb, h('div', {}, `Page ${p.i + 1}`),
        b('←', 'Move earlier', () => move(-1)), b('→', 'Move later', () => move(1)),
        b('⟳', 'Rotate', () => { p.rot = (p.rot + 90) % 360; draw(); }),
        b(p.off ? 'Keep' : '✕', p.off ? 'Keep page' : 'Delete page', () => { p.off = !p.off; draw(); }));
    }));
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF', onFiles: async ([f]) => {
      src = await openPdf(f); pages = [];
      if (src.doc.numPages > 300) fail('Page view supports up to 300 pages. Use Split PDF for bigger files.');
      for (let n = 1; n <= src.doc.numPages; n++) {
        say(`Preparing page ${n}…`);
        pages.push({ i: n - 1, rot: 0, off: false, thumb: (await render(src.doc, n, 0.22)).canvas });
      }
      draw();
    } }), grid,
    action('Save new PDF', async () => {
      if (!src) fail('Choose a PDF first.');
      const keep = pages.filter(p => !p.off);
      if (!keep.length) fail('Keep at least one page.');
      const s = await PDFDocument.load(src.bytes), d = await PDFDocument.create();
      (await d.copyPages(s, keep.map(p => p.i))).forEach((pg, i) => { pg.setRotation(degrees((pg.getRotation().angle + keep[i].rot) % 360)); d.addPage(pg); });
      offer(await d.save(), stem(src.file) + '-organized.pdf');
    })];
  },

  compress() {
    let src; const info = h('p');
    const preset = select('preset', [['', 'Custom'], ['100', 'Under 100 KB'], ['200', 'Under 200 KB'], ['500', 'Under 500 KB'], ['1024', 'Under 1 MB']]);
    preset.value = '200';
    preset.addEventListener('change', () => { if (preset.value) document.getElementById('kb').value = preset.value; });
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF', onFiles: async ([f]) => { src = await openPdf(f); info.textContent = `${f.name}: ${size(f.size)}, ${src.doc.numPages} pages`; } }), info,
      h('div', { className: 'row' }, field('Target', preset), field('Maximum size in KB (1 KB = 1024 bytes)', input('kb', 'number', '200', { min: 10 }))),
      action('Compress PDF', async () => {
        if (!src) fail('Choose a PDF first.');
        const target = Math.floor(+val('kb') * 1024);
        if (!(target >= 10240)) fail('Enter a target of at least 10 KB.');
        const name = stem(src.file) + '-compressed.pdf';
        if (src.bytes.length <= target) { offer(src.bytes, name); return say('Your file is already under the target, so it is unchanged.'); }
        /* 1: lossless re-save keeps text selectable */
        const light = await (await PDFDocument.load(src.bytes)).save({ useObjectStreams: true });
        if (light.length <= target) { offer(light, name); return say('Done without quality loss. Text is still selectable.'); }
        /* 2: image-based, highest quality that fits */
        let best, smallest = Infinity;
        for (const scale of [2, 1.5, 1.15, 0.9, 0.7, 0.55]) {
          let lo = 0.25, hi = 0.92;
          const floor = await flatten(src, scale, lo);
          smallest = Math.min(smallest, floor.length);
          if (floor.length > target) continue;
          best = floor;
          for (let k = 0; k < 4; k++) {
            const mid = (lo + hi) / 2, tryOut = await flatten(src, scale, mid);
            if (tryOut.length <= target) { best = tryOut; lo = mid; } else hi = mid;
          }
          break;
        }
        if (!best) fail(`This file cannot go below about ${size(smallest)} with readable pages. Split it or raise the target.`);
        offer(best, name);
        say(`Done: ${size(src.bytes.length)} → ${size(best.length)}. Pages are now images, so please check readability.`);
      })];
  },

  redact() {
    let src, n = 1, boxes = {}, sel = null, clip = null, cur = 'black'; const hist = [], redo = []; let curCol = '#7c3aed';
    const stageWrap = h('div'), nav = h('p'), note = h('p', { className: 'gate-note' });
    let ov = null, base = null;
    const snap = () => JSON.stringify(boxes);
    hist.push('{}');
    const commit = () => { const s = snap(); if (s !== hist[hist.length - 1]) { hist.push(s); redo.length = 0; if (hist.length > 80) hist.shift(); } paint(); };
    const restore = s => { boxes = JSON.parse(s); sel = null; paint(); };
    const undo = () => { if (hist.length > 1) { redo.push(hist.pop()); restore(hist[hist.length - 1]); } };
    const redoIt = () => { if (redo.length) { const s = redo.pop(); hist.push(s); restore(s); } };
    const list = () => (boxes[n] ||= []);
    const styleSel = select('mask', MASKS), colIn = input('maskcolor', 'color', curCol);
    styleSel.addEventListener('change', () => { cur = styleSel.value; if (sel && sel.page === n && list()[sel.i]) { list()[sel.i].st = cur; list()[sel.i].col = colIn.value; commit(); } });
    colIn.addEventListener('input', () => { curCol = colIn.value; if (sel && sel.page === n && list()[sel.i]) { list()[sel.i].col = curCol; paint(); } });
    colIn.addEventListener('change', () => commit());
    function paint() {
      if (!ov) { note.textContent = ''; return; }
      const x = ov.getContext('2d'), u = ov.width / 600;
      x.clearRect(0, 0, ov.width, ov.height);
      list().forEach(b => paintMask(x, base, { x: b.x * ov.width, y: b.y * ov.height, w: b.w * ov.width, h: b.h * ov.height }, b.st, b.col, u, b.seed));
      if (sel && sel.page === n && list()[sel.i]) {
        const b = list()[sel.i], X = b.x * ov.width, Y = b.y * ov.height, W = b.w * ov.width, H = b.h * ov.height;
        x.save(); x.lineWidth = 2 * u; x.strokeStyle = '#fff'; x.strokeRect(X, Y, W, H); x.setLineDash([6 * u, 5 * u]); x.strokeStyle = '#5b3df5'; x.strokeRect(X, Y, W, H);
        x.setLineDash([]); x.fillStyle = '#fff'; x.strokeStyle = '#5b3df5'; const s = 9 * u; x.fillRect(X + W - s / 2, Y + H - s / 2, s, s); x.strokeRect(X + W - s / 2, Y + H - s / 2, s, s); x.restore();
      }
      const total = Object.values(boxes).reduce((a, b) => a + b.length, 0);
      note.textContent = `${list().length} mask(s) on this page, ${total} in total.` + (sel ? ' One is selected: drag to move, drag the corner to resize, Delete removes it.' : '');
    }
    function show() {
      return render(src.doc, n, 1.3).then(r => {
        base = r.canvas;
        ov = h('canvas', { className: 'ov', width: r.canvas.width, height: r.canvas.height });
        const stage = h('div', { className: 'stage' }, r.canvas, ov);
        let mode = null, start, orig, grab;
        const pos = e => { const q = stage.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - q.left) / q.width)), Math.min(1, Math.max(0, (e.clientY - q.top) / q.height))]; };
        stage.addEventListener('pointerdown', e => {
          e.preventDefault(); stage.setPointerCapture(e.pointerId); const [px, py] = pos(e), L = list();
          const q = stage.getBoundingClientRect(), hx = 14 / q.width, hy = 14 / q.height;
          const s = sel && sel.page === n ? L[sel.i] : null;
          if (s && Math.abs(px - (s.x + s.w)) < hx && Math.abs(py - (s.y + s.h)) < hy) { mode = 'resize'; orig = { ...s }; start = [px, py]; return; }
          for (let i = L.length - 1; i >= 0; i--) { const b = L[i]; if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) { sel = { page: n, i }; mode = 'move'; orig = { ...b }; start = [px, py]; paint(); return; } }
          sel = null; mode = 'draw'; start = [px, py]; L.push({ x: px, y: py, w: 0, h: 0, st: cur, col: colIn.value, seed: Math.floor(Math.random() * 1e9) }); sel = { page: n, i: L.length - 1, fresh: true }; paint();
        });
        stage.addEventListener('pointermove', e => {
          if (!mode) return; const [px, py] = pos(e), b = list()[sel.i];
          if (mode === 'draw') Object.assign(b, { x: Math.min(px, start[0]), y: Math.min(py, start[1]), w: Math.abs(px - start[0]), h: Math.abs(py - start[1]) });
          else if (mode === 'move') { b.x = Math.min(1 - b.w, Math.max(0, orig.x + px - start[0])); b.y = Math.min(1 - b.h, Math.max(0, orig.y + py - start[1])); }
          else { b.w = Math.max(0.01, Math.min(1 - b.x, orig.w + px - start[0])); b.h = Math.max(0.01, Math.min(1 - b.y, orig.h + py - start[1])); }
          paint();
        });
        const end = () => {
          if (!mode) return; const L = list(), b = L[sel.i];
          if (mode === 'draw' && (b.w < 0.005 || b.h < 0.005)) { L.pop(); sel = null; }
          else if (mode === 'draw') delete sel.fresh;
          mode = null; commit();
        };
        stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
        stageWrap.replaceChildren(stage); paint();
        nav.replaceChildren(
          h('button', { type: 'button', className: 'mini', onclick: () => go(n - 1) }, '← Previous'), ` Page ${n} of ${src.doc.numPages} `,
          h('button', { type: 'button', className: 'mini', onclick: () => go(n + 1) }, 'Next →'));
      });
    }
    const go = k => { if (src && k >= 1 && k <= src.doc.numPages) { n = k; sel = null; show(); } };
    const del = () => { if (sel && sel.page === n) { list().splice(sel.i, 1); sel = null; commit(); } };
    const copy = () => { if (sel && sel.page === n && list()[sel.i]) { clip = { ...list()[sel.i] }; return true; } };
    const paste = () => { if (!clip || !src) return; const b = { ...clip, seed: Math.floor(Math.random() * 1e9) }; b.x = Math.min(1 - b.w, b.x + 0.02); b.y = Math.min(1 - b.h, b.y + 0.02); clip = { ...b }; list().push(b); sel = { page: n, i: list().length - 1 }; commit(); };
    if (!window.__redactKeys) {
      window.__redactKeys = true;
      document.addEventListener('keydown', e => {
        if (!src || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range' && document.activeElement.type !== 'color') return;
        const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey; let ok = true;
        if (mod && k === 'z') (e.shiftKey ? redoIt : undo)();
        else if (mod && k === 'y') redoIt();
        else if (mod && k === 'c') ok = copy();
        else if (mod && k === 'x') { if (copy()) del(); else ok = false; }
        else if (mod && k === 'v') { if (clip) paste(); else ok = false; }
        else if (k === 'delete' || k === 'backspace') { if (sel) del(); else ok = false; }
        else if (k === 'escape') { sel = null; paint(); }
        else if (k.startsWith('arrow') && sel && sel.page === n && list()[sel.i]) { const d = e.shiftKey ? 0.01 : 0.002, b = list()[sel.i]; if (k === 'arrowleft') b.x = Math.max(0, b.x - d); if (k === 'arrowright') b.x = Math.min(1 - b.w, b.x + d); if (k === 'arrowup') b.y = Math.max(0, b.y - d); if (k === 'arrowdown') b.y = Math.min(1 - b.h, b.y + d); commit(); }
        else ok = false;
        if (ok) e.preventDefault();
      });
    }
    const btn = (t, fn) => h('button', { type: 'button', className: 'mini', onclick: fn }, t);
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF', onFiles: async ([f]) => { src = await openPdf(f); n = 1; boxes = {}; sel = null; hist.length = 1; redo.length = 0; await show(); } }),
      h('div', { className: 'row' }, field('Mask style', styleSel), field('Colour (for “Custom colour” and stripes)', colIn)),
      h('p', {}, 'Drag on the page to cover text, numbers or photos. Click a mask to select it, then move, resize, copy or delete it.'),
      h('p', { className: 'gate-note' }, 'Shortcuts: Ctrl+Z undo, Ctrl+Y redo, Ctrl+C / Ctrl+V copy and paste a mask, Delete removes it, arrow keys nudge it. Solid, Scratch card, Checker, Stripes and Colour blocks cover completely; Mosaic only blurs, so use a solid style for passwords and ID numbers.'),
      h('div', { className: 'btnrow' }, btn('↶ Undo', undo), btn('↷ Redo', redoIt), btn('Copy', copy), btn('Paste', paste), btn('Delete', del), btn('Clear this page', () => { if (list().length) { boxes[n] = []; sel = null; commit(); } })),
      nav, note, stageWrap,
      action('Apply redaction', async () => {
        if (!src) fail('Choose a PDF first.');
        if (!Object.values(boxes).some(b => b.length)) fail('Draw at least one mask first.');
        offer(await flatten(src, 2, 0.88, (c, p) => {
          const x = c.getContext('2d'), copyC = h('canvas', { width: c.width, height: c.height }), u = c.width / 600;
          copyC.getContext('2d').drawImage(c, 0, 0);
          (boxes[p] || []).forEach(b => paintMask(x, copyC, { x: b.x * c.width, y: b.y * c.height, w: b.w * c.width, h: b.h * c.height }, b.st, b.col, u, b.seed));
        }), stem(src.file) + '-redacted.pdf');
        say('Done. Every page was rebuilt as an image. Open the file and check it before sharing.');
      })];
  },

  'pdf-to-image'() {
    let src; const info = h('p');
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF', onFiles: async ([f]) => { src = await openPdf(f); info.textContent = `${f.name}: ${src.doc.numPages} pages`; } }), info,
      h('div', { className: 'row' }, field('Format', select('fmt', [['jpeg', 'JPG'], ['png', 'PNG']])), field('Resolution', select('dpi', [['96', '96 DPI (screen)'], ['150', '150 DPI (good)'], ['220', '220 DPI (print)']])),
        field('Pages (blank = all)', input('ranges', 'text'))),
      action('Convert to images', async () => {
        if (!src) fail('Choose a PDF first.');
        const n = src.doc.numPages;
        const idx = val('ranges').trim() ? parseRanges(val('ranges'), n).flat() : Array.from({ length: n }, (_, i) => i);
        const fmt = val('fmt'), ext = fmt === 'jpeg' ? 'jpg' : 'png', zip = new JSZip();
        let single;
        for (const i of idx) {
          say(`Converting page ${i + 1}…`);
          const r = await render(src.doc, i + 1, +val('dpi') / 72);
          single = await toBlob(r.canvas, 'image/' + fmt, 0.9);
          zip.file(`page-${i + 1}.${ext}`, single);
          r.canvas.width = 0;
        }
        if (idx.length === 1) offer(single, `${stem(src.file)}-page-${idx[0] + 1}.${ext}`);
        else offer(await zip.generateAsync({ type: 'blob' }), stem(src.file) + '-images.zip');
      })];
  },

  'image-to-pdf'() {
    const files = []; const list = h('div');
    const redraw = () => list.replaceChildren(fileList(files, redraw));
    return [dropzone({ accept: 'image/jpeg,image/png,image/webp', multiple: true, label: 'Add JPG, PNG or WebP images', onFiles: f => { files.push(...f.filter(x => x.type.startsWith('image/'))); redraw(); } }), list,
      h('div', { className: 'row' }, field('Page size', select('page', [['a4', 'A4'], ['letter', 'US Letter'], ['fit', 'Same as image']])), field('Margin', select('margin', [['24', 'Small'], ['0', 'None'], ['54', 'Wide']]))),
      action('Create PDF', async () => {
        if (!files.length) fail('Add at least one image.');
        const pdf = await PDFDocument.create(), m = +val('margin'), kind = val('page');
        for (const f of files) {
          say('Adding ' + f.name);
          const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
          const c = h('canvas', { width: bmp.width, height: bmp.height }), x = c.getContext('2d');
          x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0);
          const png = f.type === 'image/png';
          const bytes = await blobBytes(await toBlob(c, png ? 'image/png' : 'image/jpeg', 0.92));
          const img = png ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
          let [W, H] = kind === 'a4' ? [595.28, 841.89] : kind === 'letter' ? [612, 792] : [img.width * 0.75 + 2 * m, img.height * 0.75 + 2 * m];
          if (kind !== 'fit' && img.width > img.height) [W, H] = [H, W];
          const s = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height);
          pdf.addPage([W, H]).drawImage(img, { x: (W - img.width * s) / 2, y: (H - img.height * s) / 2, width: img.width * s, height: img.height * s });
          bmp.close();
        }
        offer(await pdf.save(), 'images.pdf');
      })];
  },

  watermark() {
    let src; const info = h('p');
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose your own PDF', onFiles: async ([f]) => { src = await openPdf(f); info.textContent = `${f.name}: ${src.doc.numPages} pages`; } }), info,
      h('div', { className: 'row' }, field('Watermark text', input('wm', 'text', 'DRAFT', { maxLength: 60 })), field('Colour', input('color', 'color', '#c1121f')),
        field('Font', select('wmfont', [['bold 120px sans-serif', 'Sans bold'], ['bold 120px serif', 'Serif bold'], ['bold 110px monospace', 'Typewriter'], ...SIGN_FONTS.map(f => [`120px "${f[1]}", cursive`, f[1].replace(' (Hindi + English)', ' (Hindi)')])])),
        field('Position', select('pos', [['diag', 'Diagonal, centre'], ['tile', 'Repeated'], ['top', 'Top'], ['bottom', 'Bottom']]))),
      h('div', { className: 'row' }, field('Opacity', input('op', 'range', '0.22', { min: 0.05, max: 0.8, step: 0.01 })), field('Size', input('wmsize', 'range', '100', { min: 30, max: 120 })), field('Angle (diagonal and repeated)', input('wmang', 'range', '40', { min: 0, max: 90 }))),
      action('Add watermark', async () => {
        if (!src) fail('Choose a PDF first.');
        const text = val('wm').trim(); if (!text) fail('Type the watermark text.');
        const pdf = await PDFDocument.load(src.bytes);
        await loadAllFonts();
        const png = await pdf.embedPng(textImage(text, val('wmfont'), val('color')).toDataURL('image/png'));
        const opacity = +val('op'), pos = val('pos');
        for (const page of pdf.getPages()) {
          const box = page.getCropBox(), rot = ((page.getRotation().angle % 360) + 360) % 360;
          const [W, H] = rot % 180 ? [box.height, box.width] : [box.width, box.height];
          const w = W * (pos === 'diag' ? 0.8 : pos === 'tile' ? 0.34 : 0.45) * +val('wmsize') / 100, hh = w * png.height / png.width;
          const tilt = pos === 'diag' || pos === 'tile' ? +val('wmang') : 0;
          /* (cx, cy) is in the page as the reader sees it */
          const put = (cx, cy) => {
            const [ux, uy] = rot === 90 ? [box.width - cy, cx] : rot === 180 ? [box.width - cx, box.height - cy] : rot === 270 ? [cy, box.height - cx] : [cx, cy];
            const a = (tilt + rot) * Math.PI / 180;
            page.drawImage(png, { x: box.x + ux - (w / 2) * Math.cos(a) + (hh / 2) * Math.sin(a), y: box.y + uy - (w / 2) * Math.sin(a) - (hh / 2) * Math.cos(a), width: w, height: hh, rotate: degrees(tilt + rot), opacity });
          };
          if (pos === 'tile') for (const fx of [0.25, 0.75]) for (const fy of [0.17, 0.5, 0.83]) put(W * fx, H * fy);
          else put(W / 2, pos === 'top' ? H - hh : pos === 'bottom' ? hh : H / 2);
        }
        offer(await pdf.save(), stem(src.file) + '-watermarked.pdf');
      })];
  },

  sign() {
    let src, n = 1, base = null, place = null, mode = 'type', fontKey = 'dancing', rawUpload = null; const stageWrap = h('div'), nav = h('p'), preview = h('p', { className: 'gate-note' });
    let sig = null; const strokes = [];
    const pad = h('canvas', { className: 'pad', width: 500, height: 180, ariaLabel: 'Signature drawing area' });
    const px = pad.getContext('2d'); let drawing = false;
    const colIn = input('sigcol', 'color', '#0a1f6b'), penIn = input('pen', 'range', '3', { min: 1, max: 10, step: 0.5 });
    const typed = input('typed', 'text', '', { maxLength: 40, placeholder: 'Type your name' });
    const rot = input('rot', 'range', '0', { min: -30, max: 30, step: 1 });
    const sw = input('sw', 'range', '25', { min: 8, max: 70 });
    const line = input('uline', 'checkbox'), dt = input('sdate', 'checkbox'), nobg = input('nobg', 'checkbox'); nobg.checked = true;
    const at = e => { const q = pad.getBoundingClientRect(); return [(e.clientX - q.left) * 500 / q.width, (e.clientY - q.top) * 180 / q.height]; };
    const redrawPad = () => {
      px.clearRect(0, 0, 500, 180); px.lineCap = px.lineJoin = 'round'; px.strokeStyle = colIn.value; px.lineWidth = +penIn.value;
      for (const s of strokes) { px.beginPath(); s.forEach((p, i) => i ? px.lineTo(...p) : px.moveTo(...p)); if (s.length === 1) px.lineTo(s[0][0] + .1, s[0][1]); px.stroke(); }
    };
    pad.addEventListener('pointerdown', e => { drawing = true; pad.setPointerCapture(e.pointerId); strokes.push([at(e)]); redrawPad(); });
    pad.addEventListener('pointermove', e => { if (!drawing) return; strokes[strokes.length - 1].push(at(e)); redrawPad(); });
    pad.addEventListener('pointerup', () => { drawing = false; refresh(); });
    function trim(c) {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 10) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      if (x1 <= x0 || y1 <= y0) return null;
      const t = h('canvas', { width: x1 - x0 + 17, height: y1 - y0 + 17 });
      t.getContext('2d').drawImage(c, x0 - 8, y0 - 8, t.width, t.height, 0, 0, t.width, t.height);
      return t;
    }
    function makeBase() {
      if (mode === 'draw') return strokes.length ? trim(pad) : null;
      if (mode === 'type') { const t = typed.value.trim(); if (!t) return null; const f = SIGN_FONTS.find(f => f[0] === fontKey); return trim(textImage(t, `110px "${f[1]}", cursive`, colIn.value)); }
      if (!rawUpload) return null;
      const c = h('canvas', { width: rawUpload.width, height: rawUpload.height }), x = c.getContext('2d'); x.drawImage(rawUpload, 0, 0);
      if (nobg.checked) { const im = x.getImageData(0, 0, c.width, c.height), d = im.data; for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; d[i + 3] = l > 225 ? 0 : l > 170 ? Math.round(d[i + 3] * (225 - l) / 55) : d[i + 3]; } x.putImageData(im, 0, 0); }
      return trim(c);
    }
    function compose() {
      base = makeBase(); if (!base) return null;
      const bw = base.width, bh = base.height, fs = Math.max(14, Math.round(bh * 0.22)), label = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      const extra = (line.checked ? Math.round(bh * 0.08) + 6 : 0) + (dt.checked ? fs + 8 : 0);
      const c = h('canvas', { width: Math.max(bw, dt.checked ? Math.round(fs * 7) : 0), height: bh + extra }), x = c.getContext('2d');
      x.drawImage(base, Math.round((c.width - bw) / 2), 0); let y = bh;
      if (line.checked) { x.strokeStyle = colIn.value; x.lineWidth = Math.max(2, bh * 0.018); x.beginPath(); x.moveTo(4, y + 4); x.lineTo(c.width - 4, y + 4); x.stroke(); y += Math.round(bh * 0.08) + 6; }
      if (dt.checked) { x.fillStyle = colIn.value; x.font = `${fs}px "Plus Jakarta Sans", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'top'; x.fillText(label, c.width / 2, y + 2); }
      return c;
    }
    function refresh() {
      sig = compose();
      preview.textContent = sig ? 'Signature ready. Click the page to place it, drag it to move, drag its corner or use the slider to resize.' : '';
      mark();
    }
    const box = h('div', { className: 'sigbox' }); const img = h('img', { className: 'sig', alt: '' }), handle = h('span', { className: 'sighandle' });
    box.append(img, handle);
    function mark() {
      const stage = stageWrap.firstChild; if (!stage) return;
      box.remove();
      if (!sig || !place || place.page !== n) return;
      const w = +sw.value / 100; img.src = sig.toDataURL();
      Object.assign(box.style, { width: w * 100 + '%', left: (place.x - w / 2) * 100 + '%', top: place.y * 100 + '%', transform: `translateY(-50%) rotate(${-rot.value}deg)` });
      stage.append(box);
    }
    box.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); box.setPointerCapture(e.pointerId);
      const stage = stageWrap.firstChild, q = stage.getBoundingClientRect(), resize = e.target === handle, x0 = e.clientX, y0 = e.clientY, p0 = { ...place }, w0 = +sw.value;
      const mv = ev => {
        if (resize) { sw.value = Math.max(8, Math.min(70, w0 + (ev.clientX - x0) / q.width * 200)); }
        else { place.x = Math.min(1, Math.max(0, p0.x + (ev.clientX - x0) / q.width)); place.y = Math.min(1, Math.max(0, p0.y + (ev.clientY - y0) / q.height)); }
        mark();
      };
      const up = () => { box.removeEventListener('pointermove', mv); box.removeEventListener('pointerup', up); };
      box.addEventListener('pointermove', mv); box.addEventListener('pointerup', up);
    });
    async function show() {
      const r = await render(src.doc, n, 1.3);
      const stage = h('div', { className: 'stage' }, r.canvas);
      stage.addEventListener('click', e => { if (e.target.closest('.sigbox')) return; const q = stage.getBoundingClientRect(); place = { page: n, x: (e.clientX - q.left) / q.width, y: (e.clientY - q.top) / q.height }; mark(); });
      stageWrap.replaceChildren(stage); mark();
      nav.replaceChildren(h('button', { type: 'button', className: 'mini', onclick: () => { if (n > 1) { n--; show(); } } }, '← Previous'), ` Page ${n} of ${src.doc.numPages} `,
        h('button', { type: 'button', className: 'mini', onclick: () => { if (n < src.doc.numPages) { n++; show(); } } }, 'Next →'));
    }
    [colIn, penIn, line, dt, nobg].forEach(e => e.addEventListener('input', () => { if (e === colIn || e === penIn) redrawPad(); refresh(); }));
    typed.addEventListener('input', refresh); rot.addEventListener('input', mark); sw.addEventListener('input', mark);
    const upload = input('sigfile', 'file', '', { accept: 'image/png,image/jpeg' });
    upload.addEventListener('change', async () => { const f = upload.files[0]; if (!f) return; rawUpload = await createImageBitmap(f); refresh(); });
    const fontGrid = h('div', { className: 'fontgrid', role: 'radiogroup', ariaLabel: 'Signature style' });
    const fontBtns = SIGN_FONTS.map(f => { const b = h('button', { type: 'button', className: 'fbtn', role: 'radio', title: f[1], onclick: () => { fontKey = f[0]; fontBtns.forEach(x => x.setAttribute('aria-checked', x === b)); refresh(); } }, h('span', { style: `font-family:"${f[1]}",cursive` }, 'Your Name'), h('small', {}, f[1].replace(' (Hindi + English)', ' · हिंदी'))); b.setAttribute('aria-checked', f[0] === fontKey); fontGrid.append(b); return b; });
    const sync = () => { const t = typed.value.trim() || 'Your Name'; fontBtns.forEach((b, i) => { b.firstChild.textContent = t; }); };
    typed.addEventListener('input', sync);
    loadAllFonts().then(() => refresh());
    const panes = { type: h('div', {}, field('Your name (Hindi works with the “Hindi” styles)', typed), h('p', { className: 'gate-note' }, 'Choose a style:'), fontGrid),
      draw: h('div', {}, h('p', {}, 'Draw with your finger, mouse or pen:'), pad, h('div', { className: 'row' }, field('Pen thickness', penIn)),
        h('button', { type: 'button', className: 'mini', onclick: () => { strokes.length = 0; redrawPad(); refresh(); } }, 'Clear'), ' ', h('button', { type: 'button', className: 'mini', onclick: () => { strokes.pop(); redrawPad(); refresh(); } }, 'Undo stroke')),
      upload: h('div', {}, field('Photo or scan of your signature (PNG or JPG)', upload), h('label', { className: 'chk' }, nobg, ' Make the white background transparent')) };
    const tabs = h('div', { className: 'btnrow', role: 'tablist' });
    const tabBtns = { type: 'Type it', draw: 'Draw it', upload: 'Upload image' };
    const setMode = m => { mode = m; Object.entries(panes).forEach(([k, p]) => p.hidden = k !== m); [...tabs.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); refresh(); };
    Object.entries(tabBtns).forEach(([k, t]) => tabs.append(h('button', { type: 'button', className: 'chip', 'data-m': k, onclick: () => setMode(k) }, t)));
    Object.values(panes).forEach(p => p.hidden = true); panes.type.hidden = false; tabs.children[0].setAttribute('aria-pressed', 'true');
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF to sign', onFiles: async ([f]) => { src = await openPdf(f); n = 1; place = null; await show(); } }),
      h('h2', { className: 'sub' }, '1. Create your signature'), tabs, panes.type, panes.draw, panes.upload,
      h('div', { className: 'row' }, field('Ink colour', colIn), field('Size on page', sw), field('Tilt (degrees)', rot)),
      h('div', { className: 'btnrow' }, h('label', { className: 'chk' }, line, ' Line under signature'), h('label', { className: 'chk' }, dt, ' Add today’s date')), preview,
      h('h2', { className: 'sub' }, '2. Click the page to place it'), field('Put it on', select('applyto', [['this', 'This page only'], ['all', 'Every page'], ['first', 'First page'], ['last', 'Last page']])), nav, stageWrap,
      action('Save signed PDF', async () => {
        if (!src) fail('Choose a PDF first.');
        if (!sig) fail('Type, draw or upload your signature first.');
        if (!place) fail('Click on the page to choose where the signature goes.');
        const pdf = await PDFDocument.load(src.bytes), png = await pdf.embedPng(sig.toDataURL('image/png')), total = src.doc.numPages, ap = val('applyto');
        const pages = ap === 'all' ? Array.from({ length: total }, (_, i) => i + 1) : ap === 'first' ? [1] : ap === 'last' ? [total] : [place.page];
        for (const p of pages) {
          const view = (await src.doc.getPage(p)).getViewport({ scale: 1 }), w = view.width * +sw.value / 100, hh = w * png.height / png.width;
          const [cx, cy] = view.convertToPdfPoint(place.x * view.width, place.y * view.height), ang = (+rot.value + view.rotation) * Math.PI / 180;
          pdf.getPage(p - 1).drawImage(png, { x: cx - (w / 2) * Math.cos(ang) + (hh / 2) * Math.sin(ang), y: cy - (w / 2) * Math.sin(ang) - (hh / 2) * Math.cos(ang), width: w, height: hh, rotate: degrees(ang * 180 / Math.PI) });
        }
        offer(await pdf.save(), stem(src.file) + '-signed.pdf');
      })];
  },

  invoice() {
    const rows = h('div');
    const addRow = (d = '', q = 1, r = 0) => {
      const row = h('div', { className: 'row item' },
        field('Item', h('input', { type: 'text', className: 'd', value: d, maxLength: 90 })),
        field('Qty', h('input', { type: 'number', className: 'q', value: q, min: 0, step: 'any' })),
        field('Rate', h('input', { type: 'number', className: 'r', value: r, min: 0, step: 'any' })),
        h('div', {}, h('button', { type: 'button', className: 'mini', onclick: () => { row.remove(); total(); } }, 'Remove item')));
      rows.append(row);
    };
    const totalEl = h('p', { className: 'status' });
    const read = () => {
      const items = [...rows.querySelectorAll('.item')].map(e => ({ d: e.querySelector('.d').value.trim(), q: +e.querySelector('.q').value || 0, r: +e.querySelector('.r').value || 0 })).filter(i => i.d);
      const round = x => Math.round((x + Number.EPSILON) * 100) / 100;
      const sub = round(items.reduce((s, i) => s + round(i.q * i.r), 0));
      const disc = round(Math.min(sub, +val('disc') || 0)), taxable = round(sub - disc);
      const rate = +val('tax') || 0, mode = val('taxmode');
      const taxes = mode === 'split' ? [['CGST ' + rate / 2 + '%', round(taxable * rate / 200)], ['SGST ' + rate / 2 + '%', round(taxable * rate / 200)]]
        : mode === 'none' ? [] : [[(mode === 'igst' ? 'IGST ' : 'Tax ') + rate + '%', round(taxable * rate / 100)]];
      return { items, sub, disc, taxes, total: round(taxable + taxes.reduce((s, t) => s + t[1], 0)) };
    };
    const money = n => val('cur') + ' ' + n.toLocaleString(val('cur') === '₹' ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const total = () => { totalEl.textContent = 'Total: ' + money(read().total); };
    const today = new Date().toLocaleDateString('en-CA');
    const form = h('div', { oninput: total },
      h('div', { className: 'row' }, field('Document type', select('kind', [['INVOICE', 'Invoice'], ['QUOTATION', 'Quotation'], ['PROFORMA INVOICE', 'Proforma invoice'], ['TAX INVOICE', 'Tax invoice']])),
        field('Number', input('num', 'text', 'INV-001')), field('Date', input('date', 'date', today)), field('Currency', select('cur', [['₹', '₹ INR'], ['$', '$ USD'], ['€', '€ EUR'], ['£', '£ GBP']]))),
      h('div', { className: 'row' }, field('From (your name, address, GSTIN)', h('textarea', { id: 'from', rows: 4 })), field('Bill to', h('textarea', { id: 'to', rows: 4 }))),
      h('h2', { className: 'sub' }, 'Items'), rows,
      h('button', { type: 'button', className: 'mini', onclick: () => addRow() }, '+ Add item'),
      h('div', { className: 'row' }, field('Discount (amount)', input('disc', 'number', '0', { min: 0 })), field('Tax rate %', input('tax', 'number', '18', { min: 0, max: 100 })),
        field('Tax type', select('taxmode', [['split', 'CGST + SGST'], ['igst', 'IGST'], ['single', 'Single tax'], ['none', 'No tax']]))),
      field('Notes / payment details / terms', h('textarea', { id: 'notes', rows: 3 })), totalEl);
    queueMicrotask(() => { addRow(); total(); });

    function draw(data) {
      const W = 1240, H = 1754, M = 80, pages = []; let c, x, y;
      const page = () => { c = h('canvas', { width: W, height: H }); x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textBaseline = 'top'; pages.push(c); y = M; };
      const font = (s, b) => { x.font = `${b ? 'bold ' : ''}${s}px system-ui, "Noto Sans", sans-serif`; x.fillStyle = '#14213d'; };
      const text = (t, tx, ty, align = 'left') => { x.textAlign = align; x.fillText(t, tx, ty); };
      const wrap = (t, width) => t.split('\n').flatMap(line => {
        const res = []; let cur = '';
        for (let word of line.split(' ')) {
          while (x.measureText(word).width > width) { let k = word.length - 1; while (k > 1 && x.measureText(word.slice(0, k)).width > width) k--; if (cur) { res.push(cur); cur = ''; } res.push(word.slice(0, k)); word = word.slice(k); }
          const next = cur ? cur + ' ' + word : word;
          if (x.measureText(next).width > width) { res.push(cur); cur = word; } else cur = next;
        }
        return [...res, cur];
      });
      const need = px => { if (y + px > H - M) { page(); font(24); } };
      page();
      font(52, true); text(val('kind'), M, y);
      font(24); text('No: ' + val('num'), W - M, y + 6, 'right'); text('Date: ' + val('date').split('-').reverse().join('-'), W - M, y + 40, 'right');
      y += 120;
      const top = y; let bottom = y;
      for (const [label, id, lx] of [['From', 'from', M], ['Bill to', 'to', W / 2 + 20]]) {
        y = top; font(20, true); text(label.toUpperCase(), lx, y); y += 34; font(24);
        for (const l of wrap(val(id), W / 2 - M - 30).slice(0, 10)) { text(l, lx, y); y += 34; }
        bottom = Math.max(bottom, y);
      }
      y = bottom + 30;
      const head = () => { x.fillStyle = '#14213d'; x.fillRect(M, y, W - 2 * M, 48); font(22, true); x.fillStyle = '#fff'; text('Item', M + 14, y + 12); text('Qty', 760, y + 12, 'right'); text('Rate', 940, y + 12, 'right'); text('Amount', W - M - 14, y + 12, 'right'); y += 62; font(24); };
      head();
      for (const i of data.items) {
        font(24); const lines = wrap(i.d, 560);
        if (y + lines.length * 34 + 20 > H - M) { page(); head(); }
        lines.forEach((l, k) => text(l, M + 14, y + k * 34));
        text(String(i.q), 760, y, 'right'); text(money(i.r), 940, y, 'right'); text(money(Math.round(i.q * i.r * 100) / 100), W - M - 14, y, 'right');
        y += lines.length * 34 + 10; x.fillStyle = '#ddd'; x.fillRect(M, y, W - 2 * M, 1); y += 12;
      }
      need(260);
      const line = (label, amount, big) => { font(big ? 32 : 24, big); text(label, 860, y, 'right'); text(money(amount), W - M - 14, y, 'right'); y += big ? 52 : 36; };
      y += 10; line('Subtotal', data.sub); if (data.disc) line('Discount', -data.disc); data.taxes.forEach(t => line(...t)); y += 8; line('Total', data.total, true);
      y += 30; font(22);
      for (const l of wrap(val('notes'), W - 2 * M)) { need(32); text(l, M, y); y += 32; }
      return pages;
    }

    return [form, action('Download PDF', async () => {
      const data = read();
      if (!data.items.length) fail('Add at least one item with a name.');
      const pdf = await PDFDocument.create();
      for (const c of draw(data)) {
        const img = await pdf.embedJpg(await blobBytes(await toBlob(c, 'image/jpeg', 0.92)));
        pdf.addPage([595.28, 841.89]).drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
      }
      offer(await pdf.save(), val('num').replace(/[^\w-]+/g, '-') + '.pdf');
    })];
  },

  rotate() {
    let src; const info = h('p');
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF', onFiles: async ([f]) => { src = await openPdf(f); info.textContent = `${f.name}: ${src.doc.numPages} pages`; } }), info,
      h('div', { className: 'row' }, field('Rotate by', select('deg', [['90', '90° clockwise'], ['180', '180°'], ['270', '90° anticlockwise']])), field('Pages (blank = all)', input('ranges', 'text'))),
      action('Rotate PDF', async () => {
        if (!src) fail('Choose a PDF first.');
        const only = val('ranges').trim() ? new Set(parseRanges(val('ranges'), src.doc.numPages).flat()) : null;
        const pdf = await PDFDocument.load(src.bytes);
        pdf.getPages().forEach((p, i) => { if (!only || only.has(i)) p.setRotation(degrees((p.getRotation().angle + +val('deg')) % 360)); });
        offer(await pdf.save(), stem(src.file) + '-rotated.pdf');
      })];
  },

  pagenumbers() {
    let src; const info = h('p');
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF', onFiles: async ([f]) => { src = await openPdf(f); info.textContent = `${f.name}: ${src.doc.numPages} pages`; } }), info,
      h('div', { className: 'row' },
        field('Position', select('pos', [['bc', 'Bottom centre'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['tl', 'Top left']])),
        field('Style', select('style', [['n', '1, 2, 3'], ['of', '1 of 10'], ['page', 'Page 1']])),
        field('Start at', input('start', 'number', '1', { min: 0, step: 1 })),
        field('Text size', select('fs', [['10', 'Small'], ['12', 'Medium'], ['15', 'Large']])),
        field('First page', select('skip', [['no', 'Number it'], ['yes', 'Skip it (cover page)']]))),
      action('Add page numbers', async () => {
        if (!src) fail('Choose a PDF first.');
        const pdf = await PDFDocument.load(src.bytes), font = await pdf.embedFont(StandardFonts.Helvetica);
        const pages = pdf.getPages(), size = +val('fs'), start = Math.trunc(+val('start')) || 1, pos = val('pos'), style = val('style');
        pages.forEach((page, i) => {
          if (i === 0 && val('skip') === 'yes') return;
          const n = start + i - (val('skip') === 'yes' ? 1 : 0), last = start + pages.length - 1 - (val('skip') === 'yes' ? 1 : 0);
          const label = style === 'of' ? `${n} of ${last}` : style === 'page' ? `Page ${n}` : String(n);
          const box = page.getCropBox(), rot = ((page.getRotation().angle % 360) + 360) % 360;
          const [W, H] = rot % 180 ? [box.height, box.width] : [box.width, box.height];
          const w = font.widthOfTextAtSize(label, size), m = 28;
          const rx = pos[1] === 'c' ? (W - w) / 2 : pos[1] === 'r' ? W - m - w : m, ry = pos[0] === 'b' ? m : H - m - size;
          const [ux, uy] = rot === 90 ? [box.width - ry, rx] : rot === 180 ? [box.width - rx, box.height - ry] : rot === 270 ? [ry, box.height - rx] : [rx, ry];
          page.drawText(label, { x: box.x + ux, y: box.y + uy, size, font, color: rgb(0.1, 0.1, 0.1), rotate: degrees(rot) });
        });
        offer(await pdf.save(), stem(src.file) + '-numbered.pdf');
      })];
  },

  'pdf-to-text'() {
    let src; const info = h('p');
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF', onFiles: async ([f]) => { src = await openPdf(f); info.textContent = `${f.name}: ${src.doc.numPages} pages`; } }), info,
      action('Extract text', async () => {
        if (!src) fail('Choose a PDF first.');
        let all = '';
        for (let n = 1; n <= src.doc.numPages; n++) {
          say(`Reading page ${n} of ${src.doc.numPages}…`);
          const items = (await (await src.doc.getPage(n)).getTextContent()).items;
          let line = '', y = null;
          for (const it of items) {
            const iy = it.transform ? it.transform[5] : y;
            if (y !== null && Math.abs(iy - y) > 3 && line) { all += line.trimEnd() + '\n'; line = ''; }
            line += it.str + (it.hasEOL ? '\n' : ''); y = iy;
            if (it.hasEOL) { all += line; line = ''; }
          }
          all += line.trimEnd() + (src.doc.numPages > 1 ? `\n\n----- end of page ${n} -----\n\n` : '\n');
        }
        if (!all.replace(/-----.*?-----|\s/g, '')) fail('No selectable text was found. This looks like a scanned PDF. This site does not do OCR (reading text from pictures).');
        offer(new Blob([all], { type: 'text/plain;charset=utf-8' }), stem(src.file) + '.txt');
        out.append(h('textarea', { readOnly: true, rows: 10, value: all.slice(0, 6000) + (all.length > 6000 ? '\n… (preview shortened, the download has everything)' : ''), ariaLabel: 'Text preview' }));
      })];
  },

  'resize-image'() {
    const files = []; const list = h('div');
    const redraw = () => list.replaceChildren(fileList(files, redraw));
    const presets = select('preset', [['', 'Custom'], ['200x230', 'Passport photo 200 × 230 px'], ['140x60', 'Signature 140 × 60 px'], ['413x531', 'Photo 3.5 × 4.5 cm (413 × 531 px)']]);
    presets.addEventListener('change', () => { if (presets.value) { const [w, hh] = presets.value.split('x'); document.getElementById('w').value = w; document.getElementById('hh').value = hh; document.getElementById('mode').value = 'exact'; } });
    return [dropzone({ accept: 'image/jpeg,image/png,image/webp', multiple: true, label: 'Add photos, scans or signatures', onFiles: f => { files.push(...f.filter(x => x.type.startsWith('image/'))); redraw(); } }), list,
      h('div', { className: 'row' }, field('Quick sizes', presets), field('Width (px)', input('w', 'number', '', { min: 16, max: 6000 })), field('Height (px)', input('hh', 'number', '', { min: 16, max: 6000 })),
        field('Resize mode', select('mode', [['fit', 'Fit inside (keeps shape)'], ['exact', 'Exact size (crops to fill)']])), field('Maximum size in KB (blank = none)', input('kb', 'number', '50', { min: 5 }))),
      action('Resize image', async () => {
        if (!files.length) fail('Add at least one image.');
        const W = Math.trunc(+val('w')) || 0, H = Math.trunc(+val('hh')) || 0, kb = +val('kb') || 0, exact = val('mode') === 'exact';
        if (exact && !(W && H)) fail('Exact size needs both width and height.');
        const zip = new JSZip(); let last, lastName, report = [];
        for (const f of files) {
          say('Processing ' + f.name);
          const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
          let tw = bmp.width, th = bmp.height;
          if (exact) { tw = W; th = H; } else if (W || H) { const s = Math.min(W ? W / bmp.width : Infinity, H ? H / bmp.height : Infinity, 1); tw = Math.max(1, Math.round(bmp.width * s)); th = Math.max(1, Math.round(bmp.height * s)); }
          let blob = null, scale = 1;
          while (!blob && scale > 0.15) {
            const cw = Math.max(1, Math.round(tw * scale)), ch = Math.max(1, Math.round(th * scale));
            const c = h('canvas', { width: cw, height: ch }), x = c.getContext('2d');
            x.fillStyle = '#fff'; x.fillRect(0, 0, cw, ch); x.imageSmoothingQuality = 'high';
            if (exact) { const s = Math.max(cw / bmp.width, ch / bmp.height), dw = bmp.width * s, dh = bmp.height * s; x.drawImage(bmp, (cw - dw) / 2, (ch - dh) / 2, dw, dh); }
            else x.drawImage(bmp, 0, 0, cw, ch);
            if (!kb) { blob = await toBlob(c, 'image/jpeg', 0.9); break; }
            const limit = kb * 1024; let b = await toBlob(c, 'image/jpeg', 0.1);
            if (b.size <= limit) { let lo = 0.1, hi = 0.95; blob = b; for (let k = 0; k < 7; k++) { const mid = (lo + hi) / 2, t = await toBlob(c, 'image/jpeg', mid); if (t.size <= limit) { blob = t; lo = mid; } else hi = mid; } }
            else if (exact) fail(`${f.name} cannot reach ${kb} KB at exactly ${W} × ${H} px. Raise the KB limit or use Fit inside.`);
            else scale *= 0.85;
          }
          bmp.close();
          if (!blob) fail(`${f.name} cannot get under ${kb} KB. Try a higher limit.`);
          last = blob; lastName = stem(f) + '-resized.jpg'; zip.file(lastName, blob); report.push(`${f.name}: ${size(blob.size)}`);
        }
        if (files.length === 1) offer(last, lastName); else offer(await zip.generateAsync({ type: 'blob' }), 'resized-images.zip');
        say('Done. ' + report.join(' · '));
      })];
  }

};

Object.assign(tools, ocrTools);
if (!window.PDFLib) say('A required script did not load. Please refresh the page.', true);
app.replaceChildren(...tools[tool](), statusEl, out, receipt);
