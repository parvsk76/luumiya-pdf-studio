/* Optional accounts and moderated reviews. Needs a D1 database bound as DB. PDF files never reach this API. */
const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rand = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const err = (message, status = 400) => json({ error: message }, status);
const cookie = (value, age) => `sid=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const now = () => Math.floor(Date.now() / 1000);

async function limited(db, request, bucket, max, windowSec) {
  const k = bucket + ':' + (await sha('luumiya' + (request.headers.get('cf-connecting-ip') || 'local')));
  await db.prepare('DELETE FROM hits WHERE t < ?').bind(now() - 86400).run();
  const row = await db.prepare('SELECT COUNT(*) AS n FROM hits WHERE k = ? AND t > ?').bind(k, now() - windowSec).first();
  if (row.n >= max) return true;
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

export async function onRequest({ request, env }) {
  const url = new URL(request.url), path = url.pathname.replace(/^\/api\//, ''), method = request.method;
  const db = env.DB;
  if (!db) return err('Accounts and reviews are not switched on yet.', 503);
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

  if ((path === 'signup' || path === 'login') && method === 'POST') {
    if (body.website) return err('Request rejected.');
    const email = String(body.email || '').trim().toLowerCase(), key = String(body.key || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120 || !/^[a-f0-9]{64}$/.test(key)) return err('Enter a valid email and password.');
    if (await limited(db, request, path, path === 'signup' ? 5 : 10, 3600)) return err('Too many attempts. Try again in an hour.', 429);
    const user = await db.prepare('SELECT id, salt, hash FROM users WHERE email = ?').bind(email).first();
    if (path === 'signup') {
      if (user) return err('Could not create that account. Try logging in.');
      const salt = rand();
      const made = await db.prepare('INSERT INTO users(email,salt,hash,created) VALUES(?,?,?,?) RETURNING id').bind(email, salt, await sha(salt + key), now()).first();
      return json({ ok: true }, 200, { 'set-cookie': await startSession(db, made.id) });
    }
    if (!user || (await sha(user.salt + key)) !== user.hash) return err('Wrong email or password.', 401);
    return json({ ok: true }, 200, { 'set-cookie': await startSession(db, user.id) });
  }

  if (path.startsWith('admin/')) {
    const given = request.headers.get('authorization') || '';
    if (!env.ADMIN_TOKEN || (await sha(given)) !== (await sha('Bearer ' + env.ADMIN_TOKEN))) return err('Not allowed.', 401);
    if (path === 'admin/reviews' && method === 'GET') {
      const { results } = await db.prepare("SELECT * FROM reviews ORDER BY status = 'pending' DESC, created DESC LIMIT 100").all();
      return json({ reviews: results });
    }
    if (path === 'admin/reviews' && method === 'POST') {
      if (body.status === 'delete') await db.prepare('DELETE FROM reviews WHERE id = ?').bind(Number(body.id)).run();
      else if (['approved', 'pending'].includes(body.status)) await db.prepare('UPDATE reviews SET status = ? WHERE id = ?').bind(body.status, Number(body.id)).run();
      else return err('Bad status.');
      return json({ ok: true });
    }
    return err('Not found.', 404);
  }

  const user = await currentUser(db, request);
  if (path === 'me' && method === 'GET') return json({ user: user ? { email: user.email, data: JSON.parse(user.data) } : null });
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
    await db.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();
    return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  }
  return err('Not found.', 404);
}
