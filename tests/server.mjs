// Local preview that mimics Cloudflare Pages: clean URLs, _headers and the /api function with an in-memory D1.
// Run: python3 build.py && node tests/server.mjs   (Node 22+)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/[[path]].js';

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const DB = { prepare(q) { let args = []; const s = { bind(...a) { args = a; return s; }, async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; }, async run() { sql.prepare(q).run(...args); return {}; } }; return s; } };
const env = { DB, ADMIN_TOKEN: 'local-admin', RESEND_API_KEY: 'test', MAIL_FROM: 'Luumiya <test@luumiya.test>', CONTACT_TO: 'owner@luumiya.test', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_JWKS_URL: 'http://localhost:8788/__jwks' };
const mails = []; let jwks = { keys: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => { if (String(u).startsWith('https://api.resend.com')) { mails.push(JSON.parse(o.body)); return new Response('{}', { status: 200 }); } return realFetch(u, o); };
const dist = new URL('../dist', import.meta.url).pathname;
const types = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', svg: 'image/svg+xml', xml: 'application/xml', txt: 'text/plain' };
const headers = Object.fromEntries(readFileSync(dist + '/_headers', 'utf8').split('\n').slice(1).filter(Boolean).slice(0, readFileSync(dist + '/_headers', 'utf8').split('\n').slice(1).filter(Boolean).findIndex(l => !l.startsWith(' '))).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + req.headers.host);
  if (url.pathname === '/__mail') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(mails)); }
  if (url.pathname === '/__jwks') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(jwks)); }
  if (url.pathname === '/__setjwks') { const c = []; for await (const x of req) c.push(x); jwks = JSON.parse(Buffer.concat(c).toString()); res.writeHead(200); return res.end('ok'); }
  if (url.pathname.startsWith('/api/')) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await onRequest({ env, request: new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }) });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(await r.text());
  }
  const p = url.pathname.replace(/\.\./g, '');
  const file = [p === '/' ? '/index.html' : p, p + '.html'].map(x => dist + x).find(x => existsSync(x) && statSync(x).isFile());
  res.writeHead(file ? 200 : 404, { ...headers, 'content-type': types[(file || '.html').split('.').pop()] || 'application/octet-stream' });
  res.end(await readFile(file || dist + '/404.html'));
}).listen(8788, () => console.log('http://localhost:8788'));
