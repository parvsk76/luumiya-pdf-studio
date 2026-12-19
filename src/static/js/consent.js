/* Ad choices. Until the visitor chooses, only non-personalised ads are requested.
   This runs only on pages that can show ads (the build adds it only when AdSense is configured). */
(function () {
  var KEY = 'luumiya-consent', ls = function (f) { try { return f(); } catch (e) { return null; } };
  var v = ls(function () { return localStorage.getItem(KEY); });
  window.adsbygoogle = window.adsbygoogle || [];
  if (v !== 'all') window.adsbygoogle.requestNonPersonalizedAds = 1;
  function set(val) { ls(function () { localStorage.setItem(KEY, val); }); window.adsbygoogle.requestNonPersonalizedAds = val === 'all' ? 0 : 1; var b = document.getElementById('consent'); if (b) b.remove(); }
  function show() {
    if (document.getElementById('consent')) return;
    var b = document.createElement('section'); b.id = 'consent'; b.setAttribute('aria-label', 'Advertising choices');
    b.innerHTML = '<p><strong>Your ad choices.</strong> Luumiya may show Google ads to pay for hosting. Ads can use cookies. Your files are never shared with them. Read the <a href="/privacy-policy#s7">privacy policy</a>.</p>' +
      '<div><button type="button" data-v="all">Allow personalised ads</button><button type="button" data-v="none">Non-personalised ads only</button></div>';
    b.addEventListener('click', function (e) { var x = e.target.getAttribute && e.target.getAttribute('data-v'); if (x) set(x); });
    document.body.appendChild(b); b.querySelector('button').focus({ preventScroll: true });
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-consent]')) show(); });
  document.addEventListener('DOMContentLoaded', function () { if (!v) show(); });
})();
