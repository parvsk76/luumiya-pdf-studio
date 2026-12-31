/* Accounts (email + Google), password reset, moderated reviews and the contact form.
   Needs a Cloudflare D1 database bound as DB (except /api/pdf-to-word).
   The only route that ever receives a file is /api/pdf-to-word, the opt-in server mode of PDF to Word. It forwards the
   PDF to the converter service (CONVERTER_URL + secret CONVERTER_TOKEN) and stores nothing. See converter/README.md.
   Optional env: GOOGLE_CLIENT_ID, RESEND_API_KEY + MAIL_FROM (free-tier email), CONTACT_TO, ADMIN_TOKEN. */
const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rand = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    ...headers,
  },
});
const err = (message, status = 400) => json({ error: message }, status);
const cookie = (value, age) => `sid=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const now = () => Math.floor(Date.now() / 1000);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parsePositiveInt(val) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function limited(db, request, bucket, max, windowSec) {
  const k = bucket + ':' + (await sha('luumiya' + (request.headers.get('cf-connecting-ip') || 'local')));
  await db.prepare('DELETE FROM hits WHERE t < ?').bind(now() - 86400).run();
  const row = await db.prepare('SELECT COUNT(*) AS n FROM hits WHERE k = ? AND t > ?').bind(k, now() - windowSec).first();
  if ((row?.n ?? 0) >= max) return true;
  await db.prepare('INSERT INTO hits(k,t) VALUES(?,?)').bind(k, now()).run();
  return false;
}

async function currentUser(db, request) {
  const sid = (request.headers.get('cookie') || '').match(/(?:^|;\s*)sid=([a-f0-9]{64})/)?.[1];
  if (!sid) return null;
  return db.prepare('SELECT u.id, u.email, u.data, s.token FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?').bind(await sha(sid), now()).first();
}

async function startSession(db, userId) {
  const sid = rand(), age = 60 * 60 * 24 * 30;
  await db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').bind(await sha(sid), userId, now() + age).run();
  return cookie(sid, age);
}

/* Email through Resend's free tier (or any compatible API). Returns false when not configured. */
async function sendMail(env, { to, subject, text, replyTo }) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/* Verify a Google Sign-In ID token (RS256 JWT) against Google's public keys. No paid service. */
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
let jwks = { keys: [], at: 0 };
async function googleKeys(env, force) {
  if (!force && jwks.keys.length && Date.now() - jwks.at < 3600e3) return jwks.keys;
  const r = await fetch(env.GOOGLE_JWKS_URL || 'https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) throw new Error('keys');
  jwks = { keys: (await r.json()).keys || [], at: Date.now() };
  return jwks.keys;
}
async function verifyGoogle(env, token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('format');
  const dec = new TextDecoder(), header = JSON.parse(dec.decode(b64u(parts[0]))), p = JSON.parse(dec.decode(b64u(parts[1])));
  if (header.alg !== 'RS256') throw new Error('alg');
  let jwk = (await googleKeys(env)).find(k => k.kid === header.kid) || (await googleKeys(env, true)).find(k => k.kid === header.kid);
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), enc.encode(parts[0] + '.' + parts[1])))) throw new Error('signature');
  if (p.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(p.iss) || p.exp < now() || !p.email || p.email_verified !== true) throw new Error('claims');
  return String(p.email).toLowerCase();
}

/* ----- opt-in PDF to Word server mode ----- */
const MAX_PDF = 20 * 1024 * 1024;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
async function pdfToWord(request, env, url) {
  if (request.method !== 'POST') return err('Use POST.', 405);
  if (request.headers.get('origin') !== url.origin) return err('Bad origin.', 403);
  const target = String(env.CONVERTER_URL || '').replace(/\/+$/, '');
  if (!env.CONVERTER_TOKEN || !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(target + '/')) return err('Server mode is not available. Please use Browser mode.', 503);
  if (request.headers.get('x-upload-consent') !== 'yes') return err('Please agree to the upload first.');
  if (!/^application\/pdf\b/i.test(request.headers.get('content-type') || '')) return err('Send a PDF file.', 415);
  const tooBig = () => err('Server mode accepts files up to 20 MB.', 413);
  if (Number(request.headers.get('content-length') || 0) > MAX_PDF) return tooBig();
  const engine = url.searchParams.get('engine') || 'auto';
  if (!['auto', 'pdf2docx', 'libreoffice'].includes(engine)) return err('Unknown engine.');
  if (env.DB && await limited(env.DB, request, 'convert', 10, 3600)) return err('Server mode allows 10 conversions an hour. Try later or use Browser mode.', 429);
  const data = await request.arrayBuffer();
  if (data.byteLength > MAX_PDF) return tooBig();
  if (new TextDecoder().decode(data.slice(0, 5)) !== '%PDF-') return err('Send a PDF file.', 415);
  let r;
  try {
    r = await fetch(`${target}/convert?engine=${engine}`, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(200000),
      headers: { authorization: 'Bearer ' + env.CONVERTER_TOKEN, 'content-type': 'application/pdf' }, body: data });
  } catch {
    return err('The converter did not respond. Please use Browser mode.', 502);
  }
  if (!r.ok || !String(r.headers.get('content-type')).startsWith(DOCX)) {
    const message = [413, 415, 422, 429, 504].includes(r.status) ? (await r.json().catch(() => ({}))).error : '';
    return err(message || 'The converter failed. Please use Browser mode.', message ? r.status : 502);
  }
  return new Response(r.body, { headers: { 'content-type': DOCX, 'content-disposition': 'attachment; filename="converted.docx"',
    'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-engine': r.headers.get('x-engine') || engine } });
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url), path = url.pathname.replace(/^\/api\//, ''), method = request.method;
  if (path === 'pdf-to-word') return pdfToWord(request, env, url);
  const db = env.DB;
  if (!db) return err('Accounts and messages are not switched on yet.', 503);
  if (method !== 'GET') {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return err('Bad origin.', 403);
  }
  let body = {};
  if (method === 'POST' || method === 'PUT') {
    const raw = await request.text();
    if (raw.length > 20000) return err('Too large.', 413);
    try { body = JSON.parse(raw || '{}') || {}; } catch { return err('Bad request.'); }
  }

  /* ----- public: reviews ----- */
  if (path === 'reviews' && method === 'GET') {
    const { results } = await db.prepare("SELECT name, rating, body, created FROM reviews WHERE status = 'approved' ORDER BY created DESC LIMIT 30").all();
    return json({ reviews: results });
  }
  if (path === 'reviews' && method === 'POST') {
    if (body.website) return json({ ok: true });
    const name = String(body.name || '').trim(), text = String(body.body || '').trim(), rating = Number(body.rating);
    if (name.length < 2 || name.length > 40) return err('Name must be 2 to 40 characters.');
    if (text.length < 15 || text.length > 600) return err('Review must be 15 to 600 characters.');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return err('Choose a rating from 1 to 5.');
    if (/(https?:|www\.|\.(com|in|net|org|xyz|ru)\b|<[a-z/])/i.test(name + ' ' + text)) return err('Links and HTML are not allowed.');
    if (await limited(db, request, 'review', 3, 86400)) return err('Daily review limit reached.', 429);
    await db.prepare('INSERT INTO reviews(name,rating,body,created) VALUES(?,?,?,?)').bind(name, rating, text, now()).run();
    return json({ ok: true });
  }

  /* ----- public: contact form ----- */
  if (path === 'contact' && method === 'POST') {
    if (body.website) return json({ ok: true });
    const name = String(body.name || '').trim(), email = String(body.email || '').trim(), subject = String(body.subject || '').trim(), text = String(body.message || '').trim();
    if (name.length < 2 || name.length > 60) return err('Please enter your name (2 to 60 characters).');
    if (!EMAIL.test(email) || email.length > 120) return err('Please enter a valid email address so that we can reply.');
    if (subject.length < 3 || subject.length > 80) return err('Please choose a subject.');
    if (text.length < 20 || text.length > 3000) return err('Your message must be 20 to 3000 characters.');
    if (await limited(db, request, 'contact', 4, 86400)) return err('Daily message limit reached. Please try again tomorrow.', 429);
    await db.prepare('INSERT INTO messages(name,email,subject,body,created) VALUES(?,?,?,?,?)').bind(name, email, subject, text, now()).run();
    await sendMail(env, { to: env.CONTACT_TO || 'vaniparveenhindi@gmail.com', subject: `[Luumiya] ${subject}`, text: `From: ${name} <${email}>\n\n${text}`, replyTo: email });
    return json({ ok: true });
  }

  /* ----- accounts: email + password ----- */
  if ((path === 'signup' || path === 'login') && method === 'POST') {
    if (body.website) return err('Request rejected.');
    const email = String(body.email || '').trim().toLowerCase(), key = String(body.key || '');
    if (!EMAIL.test(email) || email.length > 120 || !/^[a-f0-9]{64}$/.test(key)) return err('Enter a valid email and password.');
    if (await limited(db, request, path, path === 'signup' ? 5 : 10, 3600)) return err('Too many attempts. Try again in an hour.', 429);
    const user = await db.prepare('SELECT id, salt, hash FROM users WHERE email = ?').bind(email).first();
    if (path === 'signup') {
      if (user) return err('Could not create that account. Try logging in, or use "Forgot password".');
      const salt = rand();
      const made = await db.prepare('INSERT INTO users(email,salt,hash,created) VALUES(?,?,?,?) RETURNING id').bind(email, salt, await sha(salt + key), now()).first();
      return json({ ok: true }, 200, { 'set-cookie': await startSession(db, made.id) });
    }
    if (!user || (await sha(user.salt + key)) !== user.hash) return err('Wrong email or password.', 401);
    return json({ ok: true }, 200, { 'set-cookie': await startSession(db, user.id) });
  }

  /* ----- accounts: Google ----- */
  if (path === 'google' && method === 'POST') {
    if (!env.GOOGLE_CLIENT_ID) return err('Google sign-in is not set up on this site yet.', 503);
    if (await limited(db, request, 'google', 30, 3600)) return err('Too many attempts. Try again in an hour.', 429);
    let email;
    try { email = await verifyGoogle(env, body.credential); } catch { return err('Google could not verify that sign-in. Please try again.', 401); }
    let user = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (!user) { const salt = rand(); user = await db.prepare('INSERT INTO users(email,salt,hash,created) VALUES(?,?,?,?) RETURNING id').bind(email, salt, await sha(salt + rand()), now()).first(); }
    return json({ ok: true }, 200, { 'set-cookie': await startSession(db, user.id) });
  }

  /* ----- accounts: forgot / reset password ----- */
  if (path === 'forgot' && method === 'POST') {
    if (body.website) return json({ ok: true });
    const email = String(body.email || '').trim().toLowerCase();
    if (!EMAIL.test(email)) return err('Enter the email address of your account.');
    const mailReady = !!(env.RESEND_API_KEY && env.MAIL_FROM);
    if (await limited(db, request, 'forgot', 5, 3600)) return err('Too many requests. Try again in an hour.', 429);
    const user = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (user && mailReady) {
      const token = rand();
      await db.prepare('DELETE FROM resets WHERE user_id = ?').bind(user.id).run();
      await db.prepare('INSERT INTO resets(token,user_id,expires) VALUES(?,?,?)').bind(await sha(token), user.id, now() + 3600).run();
      await sendMail(env, { to: email, subject: 'Reset your Luumiya password', text: `Someone asked to reset the password for this email address on Luumiya.\n\nOpen this link within one hour to choose a new password:\n${url.origin}/reset-password?e=${encodeURIComponent(email)}&t=${token}\n\nIf you did not ask for this, you can ignore this email. Your password will not change.` });
    }
    return json({ ok: true, mail: mailReady });
  }
  if (path === 'reset' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase(), token = String(body.token || ''), key = String(body.key || '');
    if (!EMAIL.test(email) || !/^[a-f0-9]{64}$/.test(token) || !/^[a-f0-9]{64}$/.test(key)) return err('This reset link is not valid.');
    if (await limited(db, request, 'reset', 10, 3600)) return err('Too many attempts. Try again in an hour.', 429);
    const row = await db.prepare('SELECT r.user_id AS id FROM resets r JOIN users u ON u.id = r.user_id WHERE r.token = ? AND r.expires > ? AND u.email = ?').bind(await sha(token), now(), email).first();
    if (!row) return err('This reset link has expired or was already used. Please ask for a new one.', 400);
    const salt = rand();
    await db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(salt, await sha(salt + key), row.id).run();
    await db.prepare('DELETE FROM resets WHERE user_id = ?').bind(row.id).run();
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.id).run();
    return json({ ok: true }, 200, { 'set-cookie': await startSession(db, row.id) });
  }

  /* ----- admin (Bearer ADMIN_TOKEN) ----- */
  if (path.startsWith('admin/')) {
    const given = request.headers.get('authorization') || '';
    if (!env.ADMIN_TOKEN || (await sha(given)) !== (await sha('Bearer ' + env.ADMIN_TOKEN))) return err('Not allowed.', 401);
    if (path === 'admin/reviews' && method === 'GET') {
      const { results } = await db.prepare("SELECT * FROM reviews ORDER BY status = 'pending' DESC, created DESC LIMIT 100").all();
      return json({ reviews: results });
    }
    if (path === 'admin/reviews' && method === 'POST') {
      const id = parsePositiveInt(body.id);
      if (!id) return err('Invalid review id.');
      if (body.status === 'delete') await db.prepare('DELETE FROM reviews WHERE id = ?').bind(id).run();
      else if (['approved', 'pending'].includes(body.status)) await db.prepare('UPDATE reviews SET status = ? WHERE id = ?').bind(body.status, id).run();
      else return err('Bad status.');
      return json({ ok: true });
    }
    if (path === 'admin/messages' && method === 'GET') {
      const { results } = await db.prepare('SELECT * FROM messages ORDER BY created DESC LIMIT 100').all();
      return json({ messages: results });
    }
    if (path === 'admin/messages' && method === 'POST') {
      const id = parsePositiveInt(body.id);
      if (!id) return err('Invalid message id.');
      await db.prepare('DELETE FROM messages WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
    return err('Not found.', 404);
  }

  /* ----- signed-in area ----- */
  const user = await currentUser(db, request);
  if (path === 'me' && method === 'GET') {
    let parsedData = {};
    if (user?.data) {
      try { parsedData = JSON.parse(user.data); } catch { parsedData = {}; }
    }
    return json({ user: user ? { email: user.email, data: parsedData } : null });
  }
  if (!user) return err('Please log in.', 401);
  if (path === 'logout' && method === 'POST') {
    await db.prepare('DELETE FROM sessions WHERE token = ?').bind(user.token).run();
    return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  }
  if (path === 'data' && method === 'PUT') {
    const data = JSON.stringify({ presets: body.presets || {}, history: (Array.isArray(body.history) ? body.history : []).slice(0, 50) });
    if (data.length > 16000) return err('Saved data is too large.', 413);
    await db.prepare('UPDATE users SET data = ? WHERE id = ?').bind(data, user.id).run();
    return json({ ok: true });
  }
  if (path === 'account' && method === 'DELETE') {
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
    await db.prepare('DELETE FROM resets WHERE user_id = ?').bind(user.id).run();
    await db.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();
    return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  }
  return err('Not found.', 404);
}
