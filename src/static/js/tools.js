/* Luumiya tools: every file is processed in this browser tab. Nothing here sends file data anywhere. */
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
  out.replaceChildren(h('a', { className: 'btn', href: url, download: name }, `Download ${name} (${size(blob.size)})`));
  say('Done. Your file is ready.');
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
    let src, n = 1, boxes = {}; const stageWrap = h('div'); const nav = h('p');
    async function show() {
      const r = await render(src.doc, n, 1.3);
      const stage = h('div', { className: 'stage' }, r.canvas);
      const add = b => {
        const el = h('div', { className: 'box' });
        Object.assign(el.style, { left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' });
        stage.append(el); return el;
      };
      (boxes[n] ||= []).forEach(add);
      let start, live;
      const pos = e => { const q = stage.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - q.left) / q.width)), Math.min(1, Math.max(0, (e.clientY - q.top) / q.height))]; };
      const rect = e => { const [x, y] = pos(e); return { x: Math.min(x, start[0]), y: Math.min(y, start[1]), w: Math.abs(x - start[0]), h: Math.abs(y - start[1]) }; };
      stage.addEventListener('pointerdown', e => { e.preventDefault(); stage.setPointerCapture(e.pointerId); start = pos(e); live = add({ x: start[0], y: start[1], w: 0, h: 0 }); });
      stage.addEventListener('pointermove', e => { if (!start) return; const b = rect(e); Object.assign(live.style, { left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' }); });
      stage.addEventListener('pointerup', e => { if (!start) return; const b = rect(e); start = null; if (b.w > 0.005 && b.h > 0.005) boxes[n].push(b); else live.remove(); });
      stageWrap.replaceChildren(stage);
      nav.replaceChildren(
        h('button', { type: 'button', className: 'mini', onclick: () => { if (n > 1) { n--; show(); } } }, '← Previous'),
        ` Page ${n} of ${src.doc.numPages} `,
        h('button', { type: 'button', className: 'mini', onclick: () => { if (n < src.doc.numPages) { n++; show(); } } }, 'Next →'), ' ',
        h('button', { type: 'button', className: 'mini', onclick: () => { boxes[n].pop(); show(); } }, 'Undo box'));
    }
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF', onFiles: async ([f]) => { src = await openPdf(f); n = 1; boxes = {}; await show(); } }),
      h('p', {}, 'Drag on the page to black out text, numbers or photos.'), nav, stageWrap,
      action('Apply redaction', async () => {
        if (!src) fail('Choose a PDF first.');
        if (!Object.values(boxes).some(b => b.length)) fail('Draw at least one black box first.');
        offer(await flatten(src, 2, 0.88, (c, p) => {
          const x = c.getContext('2d'); x.fillStyle = '#000';
          (boxes[p] || []).forEach(b => x.fillRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height));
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
      h('div', { className: 'row' }, field('Watermark text', input('wm', 'text', 'DRAFT', { maxLength: 60 })), field('Colour', select('color', [['#c1121f', 'Red'], ['#444444', 'Grey'], ['#1d4ed8', 'Blue']])),
        field('Position', select('pos', [['diag', 'Diagonal, centre'], ['tile', 'Repeated'], ['top', 'Top'], ['bottom', 'Bottom']]))),
      field('Opacity', input('op', 'range', '0.22', { min: 0.05, max: 0.8, step: 0.01 })),
      action('Add watermark', async () => {
        if (!src) fail('Choose a PDF first.');
        const text = val('wm').trim(); if (!text) fail('Type the watermark text.');
        const pdf = await PDFDocument.load(src.bytes);
        const png = await pdf.embedPng(textImage(text, 'bold 120px sans-serif', val('color')).toDataURL('image/png'));
        const opacity = +val('op'), pos = val('pos');
        for (const page of pdf.getPages()) {
          const box = page.getCropBox(), rot = ((page.getRotation().angle % 360) + 360) % 360;
          const [W, H] = rot % 180 ? [box.height, box.width] : [box.width, box.height];
          const w = W * (pos === 'diag' ? 0.8 : pos === 'tile' ? 0.34 : 0.45), hh = w * png.height / png.width;
          const tilt = pos === 'diag' || pos === 'tile' ? 40 : 0;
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
    let src, n = 1, sig = null, place = null; const stageWrap = h('div'), nav = h('p'), preview = h('p');
    const pad = h('canvas', { className: 'pad', width: 500, height: 180, ariaLabel: 'Signature drawing area' });
    const px = pad.getContext('2d'); let drawing = false, inked = false;
    const at = e => { const q = pad.getBoundingClientRect(); return [(e.clientX - q.left) * 500 / q.width, (e.clientY - q.top) * 180 / q.height]; };
    pad.addEventListener('pointerdown', e => { drawing = true; pad.setPointerCapture(e.pointerId); px.beginPath(); px.moveTo(...at(e)); });
    pad.addEventListener('pointermove', e => { if (!drawing) return; px.lineWidth = 3; px.lineCap = 'round'; px.strokeStyle = '#0a1f6b'; px.lineTo(...at(e)); px.stroke(); inked = true; });
    pad.addEventListener('pointerup', () => { drawing = false; if (inked) use(trim(pad)); });
    function trim(c) {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 10) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      if (x1 <= x0 || y1 <= y0) return c;
      const t = h('canvas', { width: x1 - x0 + 9, height: y1 - y0 + 9 });
      t.getContext('2d').drawImage(c, x0 - 4, y0 - 4, t.width, t.height, 0, 0, t.width, t.height);
      return t;
    }
    function use(canvas) { sig = canvas; preview.textContent = 'Signature ready. Now click on the page where it should go.'; mark(); }
    function mark() {
      const stage = stageWrap.firstChild; if (!stage) return;
      stage.querySelector('.sig')?.remove();
      if (!sig || !place || place.page !== n) return;
      const w = +val('sw') / 100, img = h('img', { className: 'sig', src: sig.toDataURL(), alt: '' });
      Object.assign(img.style, { width: w * 100 + '%', left: (place.x - w / 2) * 100 + '%', top: place.y * 100 + '%', transform: 'translateY(-50%)' });
      stage.append(img);
    }
    async function show() {
      const r = await render(src.doc, n, 1.3);
      const stage = h('div', { className: 'stage' }, r.canvas);
      stage.addEventListener('click', e => { const q = stage.getBoundingClientRect(); place = { page: n, x: (e.clientX - q.left) / q.width, y: (e.clientY - q.top) / q.height }; mark(); });
      stageWrap.replaceChildren(stage); mark();
      nav.replaceChildren(h('button', { type: 'button', className: 'mini', onclick: () => { if (n > 1) { n--; show(); } } }, '← Previous'), ` Page ${n} of ${src.doc.numPages} `,
        h('button', { type: 'button', className: 'mini', onclick: () => { if (n < src.doc.numPages) { n++; show(); } } }, 'Next →'));
    }
    const sw = input('sw', 'range', '25', { min: 8, max: 60 }); sw.addEventListener('input', mark);
    const upload = input('sigfile', 'file', '', { accept: 'image/png,image/jpeg' });
    upload.addEventListener('change', async () => { const f = upload.files[0]; if (!f) return; const b = await createImageBitmap(f); const c = h('canvas', { width: b.width, height: b.height }); c.getContext('2d').drawImage(b, 0, 0); use(c); });
    const typed = input('typed', 'text', '', { maxLength: 40 });
    typed.addEventListener('input', () => { if (typed.value.trim()) use(textImage(typed.value.trim(), 'italic 64px cursive', '#0a1f6b')); });
    return [dropzone({ accept: 'application/pdf,.pdf', label: 'Choose a PDF to sign', onFiles: async ([f]) => { src = await openPdf(f); n = 1; place = null; await show(); } }),
      h('h3', {}, '1. Create your signature'), h('p', {}, 'Draw it here:'), pad,
      h('button', { type: 'button', className: 'mini', onclick: () => { px.clearRect(0, 0, 500, 180); inked = false; sig = null; preview.textContent = ''; mark(); } }, 'Clear'),
      h('div', { className: 'row' }, field('…or type your name', typed), field('…or upload an image', upload), field('Signature width', sw)), preview,
      h('h3', {}, '2. Click the page to place it'), nav, stageWrap,
      action('Save signed PDF', async () => {
        if (!src) fail('Choose a PDF first.');
        if (!sig) fail('Draw, type or upload your signature first.');
        if (!place) fail('Click on the page to choose where the signature goes.');
        const pdf = await PDFDocument.load(src.bytes), page = pdf.getPage(place.page - 1);
        const png = await pdf.embedPng(sig.toDataURL('image/png'));
        const view = (await src.doc.getPage(place.page)).getViewport({ scale: 1 });
        const w = view.width * +val('sw') / 100, hh = w * png.height / png.width;
        const left = place.x * view.width - w / 2, bottom = place.y * view.height + hh / 2;
        const [x, y] = view.convertToPdfPoint(left, bottom);
        page.drawImage(png, { x, y, width: w, height: hh, rotate: degrees(view.rotation) });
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
      h('h3', {}, 'Items'), rows,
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

if (!window.PDFLib) say('A required script did not load. Please refresh the page.', true);
app.replaceChildren(...tools[tool](), statusEl, out,
  h('p', { className: 'receipt' }, 'PRIVACY RECEIPT · File uploads by this tool: none · Processing: this device · Check it yourself: open your browser’s Network tab while the tool runs and see that nothing is uploaded.'));
