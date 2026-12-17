/* Cookie notice with Google Consent Mode v2. Essential storage is always on; ad cookies need a choice. */
(() => {
  const KEY = 'luumiya-consent';
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const save = v => { try { localStorage.setItem(KEY, v); } catch {} };
  const grant = v => window.gtag('consent', 'update', {
    ad_storage: v, ad_user_data: v, ad_personalization: v, analytics_storage: v
  });

  function showBanner() {
    if (document.getElementById('cookie-banner')) return;
    const box = document.createElement('section');
    box.id = 'cookie-banner';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Cookie notice');
    box.innerHTML = '<p><strong>We use cookies.</strong> Essential storage remembers your saved settings. ' +
      'Advertising cookies are used only if you accept them. <a href="/privacy-policy#cookies">Read our cookie section</a>.</p>' +
      '<div class="cb-actions"><button type="button" class="btn alt" data-c="denied">Essential only</button>' +
      '<button type="button" class="btn" data-c="granted">Accept all</button></div>';
    box.addEventListener('click', e => {
      const v = e.target.getAttribute && e.target.getAttribute('data-c');
      if (!v) return;
      save(v); grant(v); box.remove();
    });
    document.body.appendChild(box);
  }

  const current = stored();
  if (current === 'granted') grant('granted');
  if (!current) showBanner();

  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href="#cookie-settings"]');
    if (!a) return;
    e.preventDefault();
    try { localStorage.removeItem(KEY); } catch {}
    showBanner();
  });
})();
