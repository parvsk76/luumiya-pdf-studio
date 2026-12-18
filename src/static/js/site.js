/* Site polish: theme toggle, scroll reveal, tool filter, menu. Tools work without it. */
(function () {
  var d = document.documentElement;
  var btn = document.getElementById('theme');
  if (btn) btn.addEventListener('click', function () {
    var cur = d.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var next = cur === 'dark' ? 'light' : 'dark';
    d.setAttribute('data-theme', next);
    try { localStorage.setItem('luumiya-theme', next); } catch (e) {}
  });
  var items = document.querySelectorAll('.rv');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    items.forEach(function (el, i) { el.style.setProperty('--i', i % 8); io.observe(el); });
  } else items.forEach(function (el) { el.classList.add('in'); });
  var chips = document.querySelectorAll('.chip');
  chips.forEach(function (c) {
    c.addEventListener('click', function () {
      chips.forEach(function (x) { x.setAttribute('aria-pressed', x === c ? 'true' : 'false'); });
      var cat = c.dataset.cat;
      document.querySelectorAll('.tools-grid li[data-cat]').forEach(function (li) { li.hidden = !(cat === 'all' || li.dataset.cat === cat); });
    });
  });
  document.querySelectorAll('nav.main a').forEach(function (a) { a.addEventListener('click', function () { var cb = document.getElementById('navcb'); if (cb) cb.checked = false; }); });
})();
