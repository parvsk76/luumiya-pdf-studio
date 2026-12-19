/* Accounts, download sign-in, saved settings, reviews, contact form, moderation. Tools work without any of this. */
(() => {
  const $ = s => document.querySelector(s);
  const meta = n => document.querySelector(`meta[name="${n}"]`)?.content || '';
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const GATE = meta('luumiya-gate') === '1', GID = meta('luumiya-google');
  const read = () => { try { return JSON.parse(localStorage.getItem('luumiya')) || {}; } catch { return {}; } };
  const write = d => { try { localStorage.setItem('luumiya', JSON.stringify(d)); } catch {} };
  const store = () => ({ presets: {}, history: [], ...read() });
  const flag = v => { try { v ? localStorage.setItem('luumiya-user', '1') : localStorage.removeItem('luumiya-user'); } catch {} };
  const loggedFlag = () => { try { return localStorage.getItem('luumiya-user') === '1'; } catch { return false; } };

  async function api(path, method = 'GET', body, headers = {}) {
    let r;
    try { r = await fetch('/api/' + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); }
    catch { const e = new Error('You seem to be offline.'); e.status = 0; throw e; }
    const j = await r.json().catch(() => ({ error: 'Accounts and messages are not available right now.' }));
    if (!r.ok) { const e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; }
    return j;
  }
  const sync = d => { write(d); if (loggedFlag()) api('data', 'PUT', d).catch(() => {}); };
  const derive = async (email, pass) => {
    const e = new TextEncoder();
    const k = await crypto.subtle.importKey('raw', e.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode('luumiya:' + email), iterations: 310000 }, k, 256);
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
  };

  /* ---------- who is signed in (also used by the download gate) ---------- */
  const Auth = window.LuuAuth = {
    state: 'unknown', user: null, listeners: [],
    needsLogin() { return GATE && this.state !== 'in' && this.state !== 'off'; },
    async require() { await this.check(); if (!this.needsLogin()) return true; return openModal(); },
    set(user) {
      this.user = user; this.state = user ? 'in' : 'out'; flag(!!user);
      if (user) {
        const local = store(), remote = user.data || {}, seen = new Set();
        const history = [...local.history, ...(remote.history || [])].sort((a, b) => b.at - a.at).filter(h => !seen.has(h.at) && seen.add(h.at)).slice(0, 50);
        sync({ presets: { ...remote.presets, ...local.presets }, history });
      }
      this.listeners.forEach(f => f(user));
    },
  };
  /* The sign-in state is only looked up where it matters (tool, account, contact and admin pages, or when a sign-in flag exists),
     so the home page and guides make no API request at all. */
  let checking;
  Auth.check = () => checking ||= api('me').then(j => Auth.set(j.user)).catch(e => { Auth.state = e.status === 401 ? 'out' : 'off'; Auth.listeners.forEach(f => f(null)); });
  Object.defineProperty(Auth, 'ready', { get: () => Auth.check() });
  if (loggedFlag() || document.querySelector('#app,#account,#auth-slot,#admin,#contact-form')) Auth.check();

  /* ---------- sign-in form (used by the account page and the download popup) ---------- */
  let gisPromise;
  const loadGoogle = () => gisPromise ||= new Promise((res, rej) => {
    if (window.google?.accounts?.id) return res();
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = res; s.onerror = rej; document.head.append(s);
  });

  function authForm(slot, { id, onDone }) {
    const msg = el('p', '', 'status'); msg.setAttribute('role', 'status');
    const say = (t, bad) => { msg.textContent = t; msg.classList.toggle('err', !!bad); };
    const finish = async () => { const j = await api('me'); Auth.set(j.user); onDone && onDone(j.user); };
    slot.replaceChildren();
    if (GID) {
      const g = el('div', null, 'g-slot'); slot.append(g, el('p', 'or sign in with email', 'divider'));
      loadGoogle().then(() => {
        google.accounts.id.initialize({ client_id: GID, callback: async r => { try { say('Signing in…'); await api('google', 'POST', { credential: r.credential }); await finish(); } catch (e) { say(e.message, true); } } });
        google.accounts.id.renderButton(g, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: 280 });
      }).catch(() => { g.textContent = 'Google sign-in could not load. Use email below.'; });
    }
    const form = document.createElement('form'); form.id = id; form.className = 'authform';
    form.innerHTML = '<label class="f">Email<input type="email" name="email" required autocomplete="email"></label>'
      + '<label class="f">Password (at least 8 characters)<input type="password" name="password" required minlength="8" autocomplete="current-password"></label>'
      + '<div class="hp" aria-hidden="true"><label>Leave empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>'
      + '<div class="btnrow"><button class="btn" value="login">Log in</button><button class="btn alt" value="signup">Create free account</button></div>'
      + '<p><button type="button" class="linkish" data-forgot>Forgot password?</button></p>';
    const forgot = document.createElement('form'); forgot.hidden = true; forgot.className = 'authform';
    forgot.innerHTML = '<p><strong>Reset your password</strong><br><small>Enter your account email. We will send a link that is valid for one hour.</small></p><label class="f">Email<input type="email" name="email" required autocomplete="email"></label>'
      + '<div class="hp" aria-hidden="true"><label>Leave empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div><div class="btnrow"><button class="btn">Send reset link</button><button type="button" class="btn alt" data-back>Back</button></div>';
    slot.append(form, forgot, msg);
    form.querySelector('[data-forgot]').onclick = () => { forgot.email.value = form.email.value; form.hidden = true; forgot.hidden = false; say(''); };
    forgot.querySelector('[data-back]').onclick = () => { forgot.hidden = true; form.hidden = false; say(''); };
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const email = form.email.value.trim().toLowerCase(), pass = form.password.value, path = ev.submitter?.value || 'login';
      if (pass.length < 8) return say('Password needs at least 8 characters.', true);
      say('Please wait…');
      try { await api(path, 'POST', { email, key: await derive(email, pass), website: form.website.value }); form.reset(); await finish(); say('You are signed in.'); }
      catch (e) { say(e.message, true); }
    });
    forgot.addEventListener('submit', async ev => {
      ev.preventDefault(); say('Please wait…');
      try {
        const j = await api('forgot', 'POST', { email: forgot.email.value, website: forgot.website.value });
        say(j.mail ? 'If that email has an account, a reset link is on its way. Please check your spam folder too.' : 'Password reset email is not set up on this site yet. Please sign in with Google or contact us.', !j.mail);
      } catch (e) { say(e.message, true); }
    });
  }

  /* ---------- sign-in popup for downloads ---------- */
  let dlg, pending = [];
  function openModal() {
    return new Promise(resolve => {
      pending.push(resolve);
      if (!dlg) {
        dlg = document.createElement('dialog'); dlg.className = 'modal'; dlg.setAttribute('aria-labelledby', 'm-title');
        dlg.innerHTML = '<button type="button" class="x" aria-label="Close">×</button><h2 id="m-title">Sign in to download</h2><p>Your file is ready and was made on your device. Sign in with a free account to download it. We never receive your file.</p><div id="m-slot"></div>';
        document.body.append(dlg);
        dlg.querySelector('.x').onclick = () => dlg.close();
        dlg.addEventListener('close', () => { const ok = Auth.state === 'in'; pending.splice(0).forEach(r => r(ok)); });
        dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
      }
      authForm(dlg.querySelector('#m-slot'), { id: 'auth-m', onDone: () => dlg.close() });
      dlg.showModal();
    });
  }

  /* history: tool name and time only, never file names */
  document.addEventListener('luumiya:done', e => { const d = store(); d.history = [{ tool: e.detail.tool, at: Date.now() }, ...d.history].slice(0, 50); sync(d); });

  /* saved settings */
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
    const status = $('#acc-status'), panel = $('#profile'), slot = $('#auth-slot');
    const show = user => {
      slot.hidden = !!user; panel.hidden = !user;
      if (user) $('#who').textContent = user.email; else authForm(slot, { id: 'auth', onDone: () => { status.textContent = 'You are logged in.'; } });
      const h = store().history;
      $('#history').replaceChildren(...(h.length ? h.map(x => el('li', `${x.tool} · ${new Date(x.at).toLocaleString()}`)) : [el('li', 'No activity yet.')]));
    };
    Auth.listeners.push(show);
    const leave = async (path, method, done) => { try { await api(path, method); Auth.state = 'out'; Auth.user = null; flag(false); write({}); show(null); status.textContent = done; } catch (e) { status.textContent = e.message; } };
    $('#logout').onclick = () => leave('logout', 'POST', 'Logged out. Data on this device was cleared.');
    $('#delete').onclick = () => { if (confirm('Delete your account and saved data permanently?')) leave('account', 'DELETE', 'Account deleted.'); };
    $('#clear').onclick = () => { sync({ presets: {}, history: [] }); show(Auth.user); };
    Auth.ready.then(() => { show(Auth.user); if (Auth.state === 'off') status.textContent = 'Accounts are not available right now.'; });
  }

  /* password reset page */
  const reset = $('#reset');
  if (reset) {
    const q = new URLSearchParams(location.search), email = (q.get('e') || '').toLowerCase(), token = q.get('t') || '';
    history.replaceState(null, '', location.pathname);
    const msg = $('#reset-msg'), form = $('#reset-form');
    if (!email || !token) { form.hidden = true; msg.textContent = 'This reset link is not valid. Please ask for a new one on the account page.'; msg.classList.add('err'); }
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (form.p1.value.length < 8) { msg.textContent = 'Password needs at least 8 characters.'; msg.classList.add('err'); return; }
      if (form.p1.value !== form.p2.value) { msg.textContent = 'The two passwords do not match.'; msg.classList.add('err'); return; }
      msg.classList.remove('err'); msg.textContent = 'Please wait…';
      try { await api('reset', 'POST', { email, token, key: await derive(email, form.p1.value) }); flag(true); form.hidden = true; msg.textContent = 'Password changed. You are signed in. Taking you to your account…'; setTimeout(() => { location.href = '/account'; }, 1500); }
      catch (e) { msg.textContent = e.message; msg.classList.add('err'); }
    });
  }

  /* contact form */
  const cf = $('#contact-form');
  if (cf) {
    Auth.ready.then(() => { if (Auth.user && !cf.email.value) cf.email.value = Auth.user.email; });
    cf.addEventListener('submit', async ev => {
      ev.preventDefault();
      const msg = $('#contact-msg'), btn = cf.querySelector('button'); btn.disabled = true; msg.classList.remove('err'); msg.textContent = 'Sending…';
      try { await api('contact', 'POST', { name: cf.name.value, email: cf.email.value, subject: cf.subject.value, message: cf.message.value, website: cf.website.value }); cf.reset(); msg.textContent = 'Thank you. Your message was sent. We will reply to the email address you gave.'; }
      catch (e) { msg.textContent = e.status === 503 || e.status === 404 ? 'The message form is not available right now. Please email us instead.' : e.message; msg.classList.add('err'); }
      btn.disabled = false;
    });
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

  /* moderation: reviews and contact messages */
  const admin = $('#admin');
  if (admin) {
    const msg = $('#admin-msg'), out = $('#admin-list'), box = $('#admin-msgs');
    const auth = () => ({ authorization: 'Bearer ' + $('#token').value });
    const load = async () => {
      try {
        const { reviews } = await api('admin/reviews', 'GET', null, auth());
        const { messages } = await api('admin/messages', 'GET', null, auth());
        msg.textContent = `${reviews.length} review(s), ${messages.length} message(s)`;
        out.replaceChildren(...reviews.map(r => {
          const d = el('div', null, 'review');
          d.append(el('strong', `[${r.status}] ${r.name} · ${r.rating}/5`), el('div', r.body));
          for (const [label, status] of [['Approve', 'approved'], ['Hide', 'pending'], ['Delete', 'delete']]) {
            const b = el('button', label, 'mini'); b.onclick = async () => { await api('admin/reviews', 'POST', { id: r.id, status }, auth()); load(); }; d.append(b, ' ');
          }
          return d;
        }));
        box.replaceChildren(...messages.map(m => {
          const d = el('div', null, 'review');
          d.append(el('strong', `${m.subject} · ${m.name} <${m.email}> · ${new Date(m.created * 1000).toLocaleString()}`), el('div', m.body));
          const b = el('button', 'Delete', 'mini'); b.onclick = async () => { await api('admin/messages', 'POST', { id: m.id }, auth()); load(); }; d.append(b);
          return d;
        }));
      } catch (e) { msg.textContent = e.message; }
    };
    $('#load').onclick = load;
  }
})();
