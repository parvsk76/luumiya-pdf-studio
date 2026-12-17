(() => {
  const q = document.getElementById('q'), out = document.getElementById('q-results');
  q?.addEventListener('input', () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = words.length ? window.SEARCH_INDEX.filter(p => words.every(w => (p.title + ' ' + p.desc).toLowerCase().includes(w))).slice(0, 8) : [];
    out.replaceChildren(...hits.map(p => { const li = document.createElement('li'), a = document.createElement('a'); a.href = p.url; a.textContent = p.title; li.append(a); return li; }));
  });
})();
