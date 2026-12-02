// My CRM: caches the app screens only, never client data.
const CACHE = 'mycrm-v3';
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('mycrm-') && x !== CACHE).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.open(CACHE).then(c => c.match(e.request).then(r => r || c.match('./index.html')))));
});

// Reminder: the push has no text in it; ask the server what is due, then show it.
self.addEventListener('push', e => e.waitUntil((async () => {
  let list = [], seen = [];
  const c = await caches.open('mycrmauth');
  try {
    const a = await (await c.match('./auth')).json();
    const r = await (await fetch(a.url, { method: 'POST', body: JSON.stringify({ token: a.token, action: 'dueNow' }) })).json();
    if (r.ok) list = r.data;
    const old = await c.match('./seen'); if (old) seen = await old.json();
  } catch (err) {}
  const fresh = list.filter(x => !seen.includes(x.k));
  if (fresh.length) {
    await c.put('./seen', new Response(JSON.stringify(seen.concat(fresh.map(x => x.k)).slice(-40))));
    await Promise.all(fresh.map(x => show(x.t, x.b, x.k)));
  } else await show('My CRM', 'You have a to-do due', 'due');
})()));
function show(title, body, tag) { return self.registration.showNotification('⏰ ' + title, { body, tag, renotify: true, requireInteraction: true, vibrate: [300, 150, 300], icon: 'icon-192.png', badge: 'icon-192.png' }); }
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(w => { const m = w.find(x => x.url.startsWith(self.registration.scope)); return m ? m.focus() : clients.openWindow(self.registration.scope); }));
});
