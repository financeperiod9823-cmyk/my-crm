// My CRM: caches the app screens only, never client data.
const CACHE = 'mycrm-v5';
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('mycrm-') && x !== CACHE).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.open(CACHE).then(c => c.match(e.request).then(r => r || c.match('./index.html')))));
});

// The push has no text in it; ask the server what is due, then show it. Alarms sound again and again until stopped.
const stopped = new Set(), sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(action, payload) {
  const a = await (await (await caches.open('mycrmauth')).match('./auth')).json();
  const r = await (await fetch(a.url, { method: 'POST', body: JSON.stringify({ token: a.token, action, payload }) })).json();
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
self.addEventListener('push', e => e.waitUntil((async () => {
  let list;
  try { list = await api('dueNow'); } catch (err) { return show('My CRM', 'You have a to-do due', 'due'); }
  const c = await caches.open('mycrmauth'), old = await c.match('./seen'), seen = old ? await old.json() : [];
  const ring = list.filter(x => x.ring && !stopped.has(x.k)), fresh = list.filter(x => !x.ring && !seen.includes(x.k) && !stopped.has(x.k));
  await c.put('./seen', new Response(JSON.stringify([...new Set(seen.concat(ring.concat(fresh).map(x => x.k)))].slice(-40))));
  await Promise.all(fresh.map(x => show(x.t, x.b, x.k)));
  if (ring.length) {
    const open = (await clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(w => w.url.startsWith(self.registration.scope) && w.visibilityState === 'visible');
    open.forEach(w => w.postMessage({ ring }));
    for (const x of ring) {   // the server sends a new push for every ring; a brand-new notification each time always makes a sound
      const before = (await self.registration.getNotifications()).filter(n => n.data && n.data.k === x.k);
      if (!stopped.has(x.k)) await show(x.t, x.b, x.k + '#' + Date.now(), x);
      before.forEach(n => n.close());
    }
  } else if (!fresh.length) {   // already stopped: show nothing that lasts
    await self.registration.showNotification('My CRM', { tag: 'quiet', silent: true });
    await sleep(500);
    (await self.registration.getNotifications({ tag: 'quiet' })).forEach(n => n.close());
  }
})()));
function show(title, body, tag, ring) {
  return self.registration.showNotification('⏰ ' + title, { body, tag, renotify: true, requireInteraction: true, vibrate: ring ? [700, 200, 700, 200, 700, 200, 700] : [300, 150, 300], icon: 'icon-192.png', badge: 'icon-192.png',
    data: ring ? { k: ring.k, id: ring.id } : null,
    actions: ring ? [{ action: 'stop', title: 'Stop' }].concat(ring.id === 'test' ? [] : [{ action: 'done', title: 'Done' }]) : [] });
}
async function halt(k) { stopped.add(k); (await self.registration.getNotifications()).filter(n => n.data && n.data.k === k).forEach(n => n.close()); try { await api('stopRing', { k }); } catch (err) {} }
self.addEventListener('notificationclose', e => { const d = e.notification.data; if (d && d.k) e.waitUntil(halt(d.k)); });
self.addEventListener('notificationclick', e => {
  const d = e.notification.data;
  e.notification.close();
  e.waitUntil((async () => {
    if (!e.action) {
      const w = (await clients.matchAll({ type: 'window', includeUncontrolled: true })).find(x => x.url.startsWith(self.registration.scope));
      await (w ? w.focus() : clients.openWindow(self.registration.scope));
    }
    if (d && d.k) { await halt(d.k); if (e.action === 'done') try { await api('doneTodo', { id: d.id, done: true }); } catch (err) {} }
  })());
});
