/* "What's new" bell: unseen updates are counted in localStorage. Desktop alerts only if the visitor allows them. */
(() => {
  const SEEN = 'luumiya-seen';
  const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN)) || []; } catch { return []; } };
  const markSeen = ids => { try { localStorage.setItem(SEEN, JSON.stringify(ids)); } catch {} };
  const bell = document.getElementById('bell');
  if (!bell) return;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  fetch('/updates.json').then(r => r.json()).then(items => {
    const read = seen();
    const fresh = items.filter(u => !read.includes(u.id));
    const dot = bell.querySelector('.dot');
    if (fresh.length) {
      dot.hidden = false; dot.textContent = fresh.length;
      bell.classList.add('ring');
      notifyOnce(fresh);
    }
    bell.addEventListener('click', () => {
      const open = document.querySelector('.panel');
      if (open) { open.remove(); return; }
      const panel = document.createElement('div');
      panel.className = 'panel';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Updates');
      panel.innerHTML = '<h3>What\'s new</h3><ul>' + items.map(u =>
        `<li><strong>${esc(u.title)}</strong>${read.includes(u.id) ? '' : ' <span class="new">new</span>'}<small>${esc(u.date)}</small><p>${esc(u.text)}</p></li>`
      ).join('') + '</ul>' +
      '<button type="button" class="mini" id="notif-on">Allow desktop alerts</button>';
      bell.parentElement.appendChild(panel);
      markSeen(items.map(u => u.id));
      dot.hidden = true;
      panel.querySelector('#notif-on').addEventListener('click', askPermission);
    });
  }).catch(() => {});

  function askPermission() {
    if (!('Notification' in window)) return;
    Notification.requestPermission().then(p => {
      const b = document.getElementById('notif-on');
      if (b) b.textContent = p === 'granted' ? 'Desktop alerts on' : 'Alerts not allowed';
    });
  }
  function notifyOnce(fresh) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const key = 'luumiya-notified';
    let sent = []; try { sent = JSON.parse(localStorage.getItem(key)) || []; } catch {}
    const todo = fresh.filter(u => !sent.includes(u.id));
    if (!todo.length) return;
    new Notification('Luumiya: ' + todo[0].title, { body: todo[0].text, icon: '/favicon.svg' });
    try { localStorage.setItem(key, JSON.stringify(sent.concat(todo.map(u => u.id)))); } catch {}
  }
})();
