// Service worker: funciona sin conexión (lo básico) y recibe notificaciones push.
const CACHE = 'muebles-v2'
self.addEventListener('install', e => { self.skipWaiting() })
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin) return
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return r })
    .catch(() => caches.match(e.request).then(r => r || caches.match('./'))))
})
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json() } catch { d = { title: 'Muebles', body: e.data && e.data.text() } }
  e.waitUntil(self.registration.showNotification(d.title || 'Muebles', {
    body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', tag: d.tag, image: d.image || undefined, data: { url: d.url || './' },
  }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope)) { w.navigate(url); return w.focus() }
    return clients.openWindow(url)
  }))
})
