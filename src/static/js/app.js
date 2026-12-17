/* Optional extras: saved presets, local history, account sync and reviews. Tools work without all of this. */
(() => {
  const $ = s => document.querySelector(s);
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const read = () => { try { return JSON.parse(localStorage.getItem('luumiya')) || {}; } catch { return {}; } };
  const write = d => { try { localStorage.setItem('luumiya', JSON.stringify(d)); } catch {} };
  const store = () => ({ presets: {}, history: [], ...read() });
  const loggedIn = () => { try { return localStorage.getItem('luumiya-user') === '1'; } catch { return false; } };
  const flag = v => { try { v ? localStorage.setItem('luumiya-user', '1') : localStorage.removeItem('luumiya-user'); } catch {} };
  async function api(path, method = 'GET', body, headers = {}) {
    const r = await fetch('/api/' + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: 'Accounts and reviews are not available right now.' }));
    if (!r.ok) throw new Error(j.error || 'Request failed');
    return j;
  }
  const sync = d => { write(d); if (loggedIn()) api('data', 'PUT', d).catch(() => {}); };

  /* history: tool name and time only, never file names */
  document.addEventListener('luumiya:done', e => { const d = store(); d.history = [{ tool: e.detail.tool, at: Date.now() }, ...d.history].slice(0, 50); sync(d); });

  /* presets */
  const bar = $('#presets');
  if (bar) {
    const tool = $('#app').dataset.tool, msg = el('span');
    const fields = () => [...document.querySelectorAll('#app input[id]:not([type=file]):not([type=date]), #app select[id], #app textarea[id]')].filter(f => f.id !== 'num');
    const save = el('button', 'Save these settings', 'mini'), load = el('button', 'Use saved settings', 'mini');
    save.type = load.type = 'button';
    save.onclick = () => { const d = store(); d.presets[tool] = Object.fromEntries(fields().map(f => [f.id, f.value.slice(0, 600)])); sync(d); msg.textContent = ' Saved.'; };
    load.onclick = () => { const p = store().presets[tool]; if (!p) { msg.textContent = ' Nothing saved yet.'; return; } fields().forEach(f => { if (f.id in p) { f.value = p[f.id]; f.dispatchEvent(new Event('input', { bubbles: true })); } }); msg.textContent = ' Loaded.'; };
    bar.append(save, ' ', load, msg);
  }

  /* account page */
  const acc = $('#account');
  if (acc) {
    const status = $('#acc-status'), form = $('#auth'), panel = $('#profile');
    const show = user => {
      form.hidden = !!user; panel.hidden = !user; flag(!!user);
      if (user) {
        $('#who').textContent = user.email;
        const local = store(), remote = user.data || {};
        const seen = new Set();
        const history = [...local.history, ...(remote.history || [])].sort((a, b) => b.at - a.at).filter(h => !seen.has(h.at) && seen.add(h.at)).slice(0, 50);
        sync({ presets: { ...remote.presets, ...local.presets }, history });
      }
      const h = store().history;
      $('#history').replaceChildren(...(h.length ? h.map(x => el('li', `${x.tool} · ${new Date(x.at).toLocaleString()}`)) : [el('li', 'No activity yet.')]));
    };
    const derive = async (email, pass) => {
      const e = new TextEncoder();
      const k = await crypto.subtle.importKey('raw', e.encode(pass), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode('luumiya:' + email), iterations: 310000 }, k, 256);
      return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
    };
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const email = form.email.value.trim().toLowerCase(), pass = form.password.value;
      const path = ev.submitter?.value || 'login';
      if (pass.length < 8) { status.textContent = 'Password needs at least 8 characters.'; return; }
      status.textContent = 'Please wait…';
      try { await api(path, 'POST', { email, key: await derive(email, pass), website: form.website.value }); form.reset(); show((await api('me')).user); status.textContent = 'You are logged in.'; }
      catch (e) { status.textContent = e.message; }
    });
    const leave = async (path, method, done) => { try { await api(path, method); flag(false); write({}); show(null); status.textContent = done; } catch (e) { status.textContent = e.message; } };
    $('#logout').onclick = () => leave('logout', 'POST', 'Logged out. Data on this device was cleared.');
    $('#delete').onclick = () => { if (confirm('Delete your account and saved data permanently?')) leave('account', 'DELETE', 'Account deleted.'); };
    $('#clear').onclick = () => { sync({ presets: {}, history: [] }); show(panel.hidden ? null : { email: $('#who').textContent, data: {} }); };
    show(null);
    api('me').then(j => show(j.user)).catch(e => { status.textContent = e.message; });
  }

  /* public reviews */
  const list = $('#review-list');
  if (list) {
    api('reviews').then(({ reviews }) => {
      list.replaceChildren(...(reviews.length ? reviews.map(r => { const d = el('div', null, 'review'); d.append(el('strong', `${r.name} · ${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}`), el('div', r.body)); return d; }) : [el('p', 'No reviews yet. Be the first to share your experience.')]));
    }).catch(() => { $('#reviews').hidden = true; });
    $('#review-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const f = ev.target, msg = $('#review-msg');
      try { await api('reviews', 'POST', { name: f.elements.name.value, rating: +f.elements.rating.value, body: f.elements.body.value, website: f.elements.website.value }); f.reset(); msg.textContent = 'Thank you. Your review will appear after moderation.'; }
      catch (e) { msg.textContent = e.message; }
    });
  }

  /* moderation */
  const admin = $('#admin');
  if (admin) {
    const msg = $('#admin-msg'), out = $('#admin-list');
    const auth = () => ({ authorization: 'Bearer ' + $('#token').value });
    const load = async () => {
      try {
        const { reviews } = await api('admin/reviews', 'GET', null, auth());
        msg.textContent = `${reviews.length} review(s)`;
        out.replaceChildren(...reviews.map(r => {
          const d = el('div', null, 'review');
          d.append(el('strong', `[${r.status}] ${r.name} · ${r.rating}/5`), el('div', r.body));
          for (const [label, status] of [['Approve', 'approved'], ['Hide', 'pending'], ['Delete', 'delete']]) {
            const b = el('button', label, 'mini'); b.onclick = async () => { await api('admin/reviews', 'POST', { id: r.id, status }, auth()); load(); }; d.append(b, ' ');
          }
          return d;
        }));
      } catch (e) { msg.textContent = e.message; }
    };
    $('#load').onclick = load;
  }
})();
