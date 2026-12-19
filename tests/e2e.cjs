// Browser test of every tool. Start tests/server.mjs first. Needs Playwright.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const { PDFDocument, StandardFonts, degrees } = require('../src/static/vendor/pdf-lib.min.js');
const B = 'http://localhost:8788';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'luu-'));
let failed = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + extra); if (!ok) failed++; };

async function sample(name, pages, rotate = 0) {
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) {
    const p = d.addPage([595, 842]); if (rotate) p.setRotation(degrees(rotate));
    p.drawText(`SECRET-12345 page ${i}`, { x: 60, y: 780, size: 24, font });
    for (let k = 0; k < 35; k++) p.drawText('The quick brown fox jumps over the lazy dog and keeps running.', { x: 60, y: 740 - k * 18, size: 11, font });
  }
  const f = path.join(tmp, name); fs.writeFileSync(f, await d.save()); return f;
}

(async () => {
  const a = await sample('a.pdf', 3), b = await sample('b.pdf', 2), rot = await sample('rot.pdf', 1, 90);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1200, height: 900 } });
  const page = await ctx.newPage();
  const errors = [], external = [], uploads = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Parameter not found/.test(m.text())) errors.push(m.text()); });
  page.on('request', r => { const u = r.url(); if (!u.startsWith(B) && !/^(blob|data):/.test(u)) external.push(u); if (r.method() !== 'GET' && !u.includes('/api/')) uploads.push(u); });

  const open = async slug => { await page.goto(B + '/' + slug, { waitUntil: 'networkidle' }); };
  const give = async (files, ready) => { await page.setInputFiles('.drop input', files); await ready(); };
  const text = async sel => page.waitForSelector(sel);
  async function get(button) {
    await page.getByRole('button', { name: button, exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#app a.btn') || document.querySelector('.status.err'), null, { timeout: 90000 });
    const err = await page.$('.status.err'); if (err) throw new Error(await err.textContent());
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#app a.btn')]);
    const f = path.join(tmp, Date.now() + '-' + dl.suggestedFilename()); await dl.saveAs(f);
    return { f, bytes: fs.readFileSync(f), name: dl.suggestedFilename() };
  }
  const pagesOf = async r => (await PDFDocument.load(r.bytes)).getPageCount();
  const textOf = async r => page.evaluate(async data => {
    const lib = await import('/vendor/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
    const doc = await lib.getDocument({ data: new Uint8Array(data) }).promise; let s = '';
    for (let i = 1; i <= doc.numPages; i++) s += (await (await doc.getPage(i)).getTextContent()).items.map(x => x.str).join(' ');
    return s;
  }, [...r.bytes]);
  const step = async (name, fn) => { try { await fn(); } catch (e) { check(name, false, e.message.split('\n')[0]); } };

  await step('account', async () => {
    await open('account'); await page.fill('#auth [name=email]', 'test@example.com'); await page.fill('#auth [name=password]', 'password123'); await page.click('button[value=signup]');
    await page.waitForSelector('#profile:not([hidden])'); check('signup', true);
    await page.click('#logout'); await page.waitForSelector('#auth:not([hidden])');
    await page.fill('#auth [name=email]', 'test@example.com'); await page.fill('#auth [name=password]', 'password123'); await page.click('button[value=login]'); await page.waitForSelector('#profile:not([hidden])'); check('login', true);
  });
  await step('merge', async () => { await open('merge-pdf'); await give([a, b], () => text('.files li')); const r = await get('Merge PDFs'); check('merge', await pagesOf(r) === 5); });
  await step('split', async () => { await open('split-pdf'); await give(a, () => page.waitForSelector('text=3 pages')); await page.selectOption('#mode', 'extract'); await page.fill('#ranges', '2-3'); check('split extract', await pagesOf(await get('Split PDF')) === 2); await page.selectOption('#mode', 'each'); check('split zip', (await get('Split PDF')).name.endsWith('.zip')); });
  await step('organize', async () => { await open('organize-pdf'); await give(a, () => page.waitForFunction(() => document.querySelectorAll('.thumb').length === 3)); await page.getByRole('button', { name: 'Delete page' }).first().click(); check('organize', await pagesOf(await get('Save new PDF')) === 2); });
  await step('compress', async () => { await open('compress-pdf'); await give(a, () => page.waitForSelector('text=3 pages')); await page.fill('#kb', '1000'); check('compress passthrough', (await get('Compress PDF')).bytes.length <= 1024000);
    const big = await sample('big.pdf', 40); await give(big, () => page.waitForSelector('text=40 pages')); await page.fill('#kb', '3000'); await get('Compress PDF');
    await give(a, () => page.waitForSelector('text=3 pages')); });
  await step('compress images', async () => {
    await open('compress-pdf');
    const noisy = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1400; c.height = 1900; const x = c.getContext('2d'); const im = x.createImageData(1400, 1900); for (let i = 0; i < im.data.length; i++) im.data[i] = i % 4 === 3 ? 255 : 180 + Math.random() * 70; x.putImageData(im, 0, 0); return c.toDataURL('image/png').split(',')[1]; });
    const d = await PDFDocument.create(), img = await d.embedPng(Buffer.from(noisy, 'base64')); d.addPage([595, 842]).drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
    const f = path.join(tmp, 'scan.pdf'); fs.writeFileSync(f, await d.save());
    await give(f, () => page.waitForSelector('text=1 pages')); await page.fill('#kb', '200'); const r = await get('Compress PDF');
    check('compress to target', r.bytes.length <= 204800, `${fs.statSync(f).size} -> ${r.bytes.length}`);
  });
  await step('redact', async () => {
    await open('redact-pdf'); await give(a, () => text('.stage canvas'));
    const drag = async (x0, y0, x1, y1) => { await (await page.$('.stage')).scrollIntoViewIfNeeded(); const bx = await (await page.$('.stage')).boundingBox(); await page.mouse.move(bx.x + x0, bx.y + y0); await page.mouse.down(); await page.mouse.move(bx.x + x1, bx.y + y1, { steps: 5 }); await page.mouse.up(); };
    const count = async () => (await page.textContent('p.gate-note ~ p.gate-note, p.gate-note + p.gate-note')) || '';
    const stat = () => page.evaluate(() => [...document.querySelectorAll('.gate-note')].map(e => e.textContent).find(t => /mask\(s\)/.test(t)) || '');
    await page.selectOption('#mask', 'scratch'); await drag(30, 250, 400, 310);
    check('redact draws a mask', /1 mask\(s\) on this page, 1 in total/.test(await stat()), await stat());
    await page.keyboard.press('Control+z'); check('Ctrl+Z undo', /0 mask\(s\) on this page, 0 in total/.test(await stat()), await stat());
    await page.keyboard.press('Control+y'); check('Ctrl+Y redo', /1 in total/.test(await stat()), await stat());
    { const bx = await (await page.$('.stage')).boundingBox(); await page.mouse.click(bx.x + 200, bx.y + 280); }
    await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v'); check('Ctrl+C / Ctrl+V', /2 in total/.test(await stat()), await stat());
    await page.keyboard.press('Delete'); check('Delete selected', /1 in total/.test(await stat()), await stat());
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
    for (const st of ['black', 'checker', 'hatch', 'mosaic', 'confetti', 'white', 'color']) { await page.selectOption('#mask', st); await drag(30, 340 + 36 * ['black', 'checker', 'hatch', 'mosaic', 'confetti', 'white', 'color'].indexOf(st), 300, 366 + 36 * ['black', 'checker', 'hatch', 'mosaic', 'confetti', 'white', 'color'].indexOf(st)); }
    await page.screenshot({ path: '/tmp/redact-styles.png', clip: await (await page.$('.stage')).boundingBox() });
    check('7 styles drawn', /7 in total/.test(await stat()), await stat());
    const r = await get('Apply redaction'); const t = await textOf(r); check('redact removes text', !t.includes('SECRET') && await pagesOf(r) === 3);
    fs.copyFileSync(r.f, '/tmp/redacted.pdf');
  });
  await step('pdf-to-image', async () => { await open('pdf-to-image'); await give(a, () => page.waitForSelector('text=3 pages')); check('images zip', (await get('Convert to images')).name.endsWith('.zip')); await page.fill('#ranges', '1'); const r = await get('Convert to images'); check('single jpg', r.bytes[0] === 0xff && r.bytes[1] === 0xd8);
    fs.copyFileSync(r.f, path.join(tmp, 'img.jpg')); });
  await step('image-to-pdf', async () => { await open('image-to-pdf'); await give([path.join(tmp, 'img.jpg'), path.join(tmp, 'img.jpg')], () => text('.files li')); check('image to pdf', await pagesOf(await get('Create PDF')) === 2); });
  await step('watermark', async () => { await open('watermark-pdf'); await give(a, () => page.waitForSelector('text=3 pages')); await page.fill('#wm', 'मसौदा DRAFT'); check('watermark', await pagesOf(await get('Add watermark')) === 3);
    await give(rot, () => page.waitForSelector('text=1 pages')); const r = await get('Add watermark'); fs.copyFileSync(r.f, '/tmp/wm-rot.pdf'); });
  await step('sign', async () => { await open('sign-pdf'); await give(rot, () => text('.stage canvas')); await page.fill('#typed', 'Parveen Kumar'); await page.click('.stage', { position: { x: 300, y: 300 } }); await text('.sig'); const r = await get('Save signed PDF'); check('sign', await pagesOf(r) === 1); fs.copyFileSync(r.f, '/tmp/signed-rot.pdf'); await page.screenshot({ path: '/tmp/sign.png' }); });
  await step('invoice', async () => { await open('invoice-generator'); await page.fill('#from', 'Luumiya\nHansi, Haryana'); await page.fill('#to', 'ग्राहक नाम'); await page.fill('.item .d', 'Design service'); await page.fill('.item .r', '10000'); await page.fill('#disc', '500'); check('invoice total', (await page.textContent('#app')).includes('11,210.00')); const r = await get('Download PDF'); check('invoice pdf', await pagesOf(r) === 1); fs.copyFileSync(r.f, '/tmp/invoice.pdf'); });

  await step('rotate', async () => { await open('rotate-pdf'); await give(a, () => page.waitForSelector('text=3 pages')); await page.fill('#ranges', '1'); const r = await get('Rotate PDF'); const d = await PDFDocument.load(r.bytes); check('rotate', d.getPage(0).getRotation().angle === 90 && d.getPage(1).getRotation().angle === 0); });
  await step('pagenumbers', async () => { await open('add-page-numbers'); await give(rot, () => page.waitForSelector('text=1 pages')); await page.selectOption('#style', 'page'); const r1 = await get('Add page numbers'); fs.copyFileSync(r1.f, '/tmp/num-rot.pdf');
    await give(a, () => page.waitForSelector('text=3 pages')); await page.selectOption('#skip', 'yes'); const r = await get('Add page numbers'); const t = await textOf(r); check('page numbers', t.includes('Page 2') && !t.includes('Page 3') && await pagesOf(r) === 3, t.match(/Page \d/g)?.join(',')); });
  await step('pdf-to-text', async () => { await open('pdf-to-text'); await give(a, () => page.waitForSelector('text=3 pages')); const r = await get('Extract text'); check('pdf to text', r.bytes.toString().includes('SECRET-12345 page 2') && r.name.endsWith('.txt')); });
  await step('resize-image', async () => {
    await open('resize-image');
    const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 700; const x = c.getContext('2d'); const im = x.createImageData(900, 700); for (let i = 0; i < im.data.length; i++) im.data[i] = i % 4 === 3 ? 255 : Math.random() * 255; x.putImageData(im, 0, 0); return c.toDataURL('image/png').split(',')[1]; });
    const f = path.join(tmp, 'noise.png'); fs.writeFileSync(f, Buffer.from(png, 'base64'));
    await give(f, () => text('.files li')); await page.selectOption('#preset', '200x230'); await page.fill('#kb', '50');
    const r = await get('Resize image'); const dim = await page.evaluate(async d => { const b = await createImageBitmap(new Blob([new Uint8Array(d)])); return [b.width, b.height]; }, [...r.bytes]);
    check('resize image', r.bytes.length <= 51200 && dim[0] === 200 && dim[1] === 230, `${r.bytes.length} bytes ${dim}`);
  });
  await step('theme', async () => { await open(''); await page.click('#theme'); const t1 = await page.evaluate(() => document.documentElement.dataset.theme); await page.click('#theme'); const t2 = await page.evaluate(() => document.documentElement.dataset.theme); check('theme toggle', t1 && t2 && t1 !== t2, t1 + '/' + t2); });
  await step('filter', async () => { await open(''); await page.click('.chip[data-cat=convert]'); const vis = await page.$$eval('.tools-grid li:not([hidden])', l => l.length); check('category filter', vis === 5, String(vis)); });
  await step('reviews', async () => {
    await open(''); await page.click('text=Write a review'); await page.fill('[name=name]', 'Asha'); await page.selectOption('[name=rating]', '5'); await page.fill('[name=body]', 'Compression worked well for my form.'); await page.click('text=Submit review');
    await page.waitForSelector('text=after moderation'); await open(''); check('review hidden until approved', !(await page.textContent('#review-list')).includes('Asha'));
    await open('admin'); await page.fill('#token', 'local-admin'); await page.click('#load'); await page.getByRole('button', { name: 'Approve' }).click(); await page.waitForSelector('text=[approved]');
    await open(''); await page.waitForSelector('#review-list .review'); check('review approved', true);
  });
  await step('search', async () => { await page.fill('#q', 'compress'); check('search', (await page.$$('#q-results li')).length > 0); });
  await page.screenshot({ path: '/tmp/home.png' });
  await page.setViewportSize({ width: 375, height: 800 });
  for (const s of ['', 'compress-pdf', 'invoice-generator', 'resize-image', 'about', 'privacy-policy', 'blog/how-to-redact-pdf-safely']) { await open(s); check('mobile no overflow /' + s, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)); }
  await open(''); await page.screenshot({ path: '/tmp/mobile-home.png' }); await open('compress-pdf'); await page.screenshot({ path: '/tmp/mobile.png' });
  check('no external requests', !external.length, external.slice(0, 3).join(' '));
  check('no non-API uploads', !uploads.length);
  check('no console errors', !errors.length, [...new Set(errors)].slice(0, 5).join(' | '));
  await browser.close();
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})();
