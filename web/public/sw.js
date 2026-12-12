// Service worker: funciona sin conexión (lo básico) y recibe notificaciones push.
const CACHE = 'muebles-v15'
self.addEventListener('install', e => { self.skipWaiting() })
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim())))
const IMG = 'muebles-fotos'
const put = (name, req, r) => { if (r.ok) { const c = r.clone(); caches.open(name).then(ca => ca.put(req, c)) } return r }
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url)
  if (req.method !== 'GET') return
  // Fotos reducidas: de la caché al instante
  if (u.hostname === 'wsrv.nl') {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(n => put(IMG, req, n))))
    return
  }
  if (u.origin !== location.origin) return
  // Archivos con huella (assets/…): nunca cambian, siempre de la caché
  if (u.pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(n => put(CACHE, req, n))))
    return
  }
  // La página: se abre al momento con la copia guardada y se actualiza por detrás
  e.respondWith(caches.match(req).then(cached => {
    const net = fetch(req).then(n => put(CACHE, req, n)).catch(() => cached || caches.match('./'))
    return cached || net
  }))
})
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json() } catch { d = { title: 'AMUEBLAPP', body: e.data && e.data.text() } }
  e.waitUntil(self.registration.showNotification(d.title || 'AMUEBLAPP', {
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
