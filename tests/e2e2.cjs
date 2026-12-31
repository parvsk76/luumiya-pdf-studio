// Second browser test: sign-in gate, contact, password reset, Google token check, OCR and Word. Start tests/server.mjs first (fresh).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { execFileSync } = require('child_process');
const { PDFDocument, StandardFonts } = require('../src/static/vendor/pdf-lib.min.js');
const B = 'http://localhost:8788', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'luu2-'));
let failed = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + ' ' + x); if (!ok) failed++; };
const b64u = b => Buffer.from(b).toString('base64url');

(async () => {
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica), pg1 = d.addPage([595, 842]);
  pg1.drawText('Quarterly report heading', { x: 60, y: 780, size: 22, font });
  for (let k = 0; k < 8; k++) pg1.drawText('This paragraph line number ' + k + ' comes from a normal text based PDF file.', { x: 60, y: 740 - k * 16, size: 11, font });
  const bold = await d.embedFont(StandardFonts.HelveticaBold);
  pg1.drawText('Region', { x: 60, y: 560, size: 11, font: bold }); pg1.drawText('Q1', { x: 200, y: 560, size: 11, font: bold }); pg1.drawText('Q2', { x: 300, y: 560, size: 11, font: bold });
  pg1.drawText('North', { x: 60, y: 544, size: 11, font }); pg1.drawText('1,200', { x: 200, y: 544, size: 11, font }); pg1.drawText('1,450', { x: 300, y: 544, size: 11, font });
  pg1.drawText('South', { x: 60, y: 528, size: 11, font }); pg1.drawText('980', { x: 200, y: 528, size: 11, font }); pg1.drawText('1,020', { x: 300, y: 528, size: 11, font });
  const textPdf = path.join(tmp, 'text.pdf'); fs.writeFileSync(textPdf, await d.save());
  const browser = await chromium.launch(), errors = [];
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1200, height: 900 } }), page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Parameter not found/.test(m.text())) errors.push(m.text()); });
  const step = async (n, f) => { try { await f(); } catch (e) { check(n, false, e.message.split('\n')[0]); } };

  await step('gate', async () => {
    await page.goto(B + '/merge-pdf', { waitUntil: 'networkidle' });
    await page.setInputFiles('.drop input', [textPdf, textPdf]); await page.waitForSelector('.files li');
    await page.getByRole('button', { name: 'Merge PDFs', exact: true }).click(); await page.waitForSelector('#app a.btn');
    check('gate message', /Sign in with a free account/.test(await page.textContent('#app .status')));
    await page.click('#app a.btn'); await page.waitForSelector('dialog.modal[open]'); check('gate modal opens', true);
    await page.fill('dialog [name=email]', 'gate@example.com'); await page.fill('dialog [name=password]', 'password123');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog button[value=signup]')]);
    check('download after sign-in', dl.suggestedFilename().endsWith('.pdf'));
  });
  await step('contact', async () => {
    const p2 = await ctx.newPage(); await p2.goto(B + '/contact', { waitUntil: 'networkidle' });
    await p2.fill('#contact-form [name=name]', 'Asha'); await p2.fill('#contact-form [name=email]', 'asha@example.com'); await p2.selectOption('#contact-form [name=subject]', 'Bug report'); await p2.fill('#contact-form [name=message]', 'The compress tool is great but the label is unclear on mobile.');
    await p2.click('#contact-form button'); await p2.waitForFunction(() => /sent|thank/i.test(document.querySelector('#contact-msg').textContent));
    const mails = await (await fetch(B + '/__mail')).json(); check('contact emailed to owner', mails.some(m => m.to[0] === 'owner@luumiya.test' && /label is unclear/.test(m.text)));
    await p2.goto(B + '/admin'); await p2.fill('#token', 'local-admin'); await p2.click('#load'); await p2.waitForSelector('#admin-msgs >> text=Asha'); check('admin sees message', true); await p2.close();
  });
  await step('reset', async () => {
    const p2 = await browser.newPage(); await p2.goto(B + '/account', { waitUntil: 'networkidle' });
    await p2.fill('#auth [name=email]', 'rs@example.com'); await p2.fill('#auth [name=password]', 'password123'); await p2.click('#auth button[value=signup]'); await p2.waitForSelector('#profile:not([hidden])'); await p2.click('#logout'); await p2.waitForSelector('#auth:not([hidden])');
    await p2.click('[data-forgot]'); await p2.fill('form.authform:not([hidden]) [name=email]', 'rs@example.com'); await p2.click('form.authform:not([hidden]) button[type=submit], form.authform:not([hidden]) button:not([data-back])');
    await p2.waitForTimeout(800);
    const mails = await (await fetch(B + '/__mail')).json(); const m = mails.find(x => x.to[0] === 'rs@example.com'); check('reset email sent', !!m);
    const link = m.text.match(/https?:\/\/\S+/)[0].replace(/^https?:\/\/[^/]+/, B);
    await p2.goto(link, { waitUntil: 'networkidle' }); await p2.fill('[name=p1]', 'newpass4567'); await p2.fill('[name=p2]', 'newpass4567'); await p2.click('#reset-form button'); await p2.waitForFunction(() => /updated|changed|signed in|saved/i.test(document.querySelector('#reset-msg').textContent));
    await p2.goto(B + '/account', { waitUntil: 'networkidle' }); await p2.waitForSelector('#profile:not([hidden])'); await p2.click('#logout'); await p2.waitForSelector('#auth:not([hidden])');
    await p2.fill('#auth [name=email]', 'rs@example.com'); await p2.fill('#auth [name=password]', 'newpass4567'); await p2.click('#auth button[value=login]'); await p2.waitForSelector('#profile:not([hidden])'); check('login with new password', true);
    await p2.goto(link, { waitUntil: 'networkidle' }); await p2.fill('[name=p1]', 'another12345'); await p2.fill('[name=p2]', 'another12345'); await p2.click('#reset-form button'); await p2.waitForTimeout(800);
    check('reset link is single use', /expired|already used|not valid/i.test(await p2.textContent('#reset-msg')), await p2.textContent('#reset-msg')); await p2.close();
  });
  await step('google', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    await fetch(B + '/__setjwks', { method: 'POST', body: JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] }) });
    const tok = claims => { const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })), p = b64u(JSON.stringify(claims)), s = crypto.sign('RSA-SHA256', Buffer.from(h + '.' + p), privateKey); return h + '.' + p + '.' + b64u(s); };
    const ok = { iss: 'https://accounts.google.com', aud: 'test-client', email: 'g@example.com', email_verified: true, exp: Math.floor(Date.now() / 1000) + 600 };
    const post = c => fetch(B + '/api/google', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ credential: c }) });
    const r1 = await post(tok(ok)); check('google valid token', r1.status === 200 && /sid=/.test(r1.headers.get('set-cookie') || ''), String(r1.status));
    check('google wrong audience rejected', (await post(tok({ ...ok, aud: 'other' }))).status === 401);
    check('google expired rejected', (await post(tok({ ...ok, exp: 1000 }))).status === 401);
    check('google unverified email rejected', (await post(tok({ ...ok, email_verified: false }))).status === 401);
    const bad = tok(ok).split('.'); bad[2] = b64u(crypto.randomBytes(256)); check('google forged signature rejected', (await post(bad.join('.'))).status === 401);
  });
  await step('word text pdf', async () => {
    await page.goto(B + '/pdf-to-word', { waitUntil: 'networkidle' }); await page.setInputFiles('.drop input', textPdf); await page.waitForSelector('text=1 page');
    await page.selectOption('#pb', 'yes'); await page.getByRole('button', { name: 'Convert to Word', exact: true }).click(); await page.waitForSelector('#app a.btn', { timeout: 120000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#app a.btn')]); const f = path.join(tmp, 'o.docx'); await dl.saveAs(f);
    const t = execFileSync('python3', ['-c', 'import docx,sys;print("\\n".join(p.text for p in docx.Document(sys.argv[1]).paragraphs))', f]).toString();
    const xml = execFileSync('python3', ['-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())', f]).toString();
    check('word keeps table, page size and bold', /<w:tbl>/.test(xml) && /w:pgSz w:w="11900" w:h="16840"/.test(xml) && /<w:b\/>/.test(xml), (xml.match(/<w:pgSz[^>]*>/) || [''])[0]);
    check('word from text pdf', /Quarterly report heading/.test(t) && /normal text based PDF/.test(t), t.slice(0, 80).replace(/\n/g, ' | '));
  });
  await step('word coloured table pdf', async () => {
    const pp = await browser.newPage(); await pp.setContent('<body style="font-family:Arial"><div style="background:#1a365d;color:#fff;padding:14px;font-size:20px">CERTIFICATE HEADER</div><table style="border-collapse:collapse;width:100%;margin-top:10px"><tr><td style="background:#eef3f8;border:1px solid #9bb;padding:6px"><b>Label</b></td><td style="border:1px solid #9bb;padding:6px">Value one</td></tr><tr><td style="background:#eef3f8;border:1px solid #9bb;padding:6px"><b>Other</b></td><td style="border:1px solid #9bb;padding:6px">Value two</td></tr></table><h3 style="color:#1a365d;border-bottom:2px solid #1a365d">Section heading</h3></body>');
    const cpdf = path.join(tmp, 'colour.pdf'); fs.writeFileSync(cpdf, await pp.pdf({ format: 'A4', printBackground: true })); await pp.close();
    await page.goto(B + '/pdf-to-word', { waitUntil: 'networkidle' }); await page.setInputFiles('.drop input', cpdf); await page.waitForSelector('text=1 page');
    await page.selectOption('#pb', 'yes'); await page.getByRole('button', { name: 'Convert to Word', exact: true }).click(); await page.waitForSelector('#app a.btn', { timeout: 120000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#app a.btn')]); const f = path.join(tmp, 'c.docx'); await dl.saveAs(f);
    const xml = execFileSync('python3', ['-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())', f]).toString();
    check('word keeps cell shading', /w:fill="1A365D"/i.test(xml) && /w:fill="EEF3F8"/i.test(xml), (xml.match(/w:fill="[0-9A-F]+"/gi) || []).slice(0, 4).join(','));
    check('word keeps white text on dark cell', /<w:color w:val="FFFFFF"\/>/i.test(xml));
    check('word keeps cell borders and a rule', /<w:tcBorders><w:top w:val="single"/.test(xml) && /<w:bottom w:val="single" w:sz="\d+" w:space="0" w:color="1A365D"/i.test(xml));
  });
  await step('ocr', async () => {
    const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 400); x.fillStyle = '#000'; x.font = '56px sans-serif'; x.fillText('Invoice total is 4500 rupees', 60, 150); x.fillText('Thank you for shopping', 60, 260); return c.toDataURL('image/png').split(',')[1]; });
    const f = path.join(tmp, 'scan.png'); fs.writeFileSync(f, Buffer.from(png, 'base64'));
    await page.goto(B + '/ocr', { waitUntil: 'networkidle' }); await page.setInputFiles('.drop input', f);
    await page.getByRole('button', { name: 'Extract text with OCR', exact: true }).click(); await page.waitForSelector('textarea[aria-label="Text preview"]', { timeout: 120000 }); const got = await page.inputValue('textarea[aria-label="Text preview"]');
    check('ocr reads english image', /Invoice/i.test(got) && /4500/.test(got), got.slice(0, 60).replace(/\n/g, ' '));
  });
  await page.setViewportSize({ width: 375, height: 800 });
  for (const s of ['ocr', 'pdf-to-word', 'contact', 'reset-password', 'account', 'redact-pdf', 'sign-pdf', 'watermark-pdf', 'about']) { await page.goto(B + '/' + s, { waitUntil: 'networkidle' }); check('mobile no overflow /' + s, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)); }
  check('no console errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '));
  await browser.close(); console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})();
