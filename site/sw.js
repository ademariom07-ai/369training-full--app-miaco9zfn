// 369 WELLNESS · Service worker do app instalado (PWA).
// - Páginas: busca a versão mais nova na rede. Se a rede demorar mais de 3 s (4G fraco), abre a última
//   versão guardada do app (/acesso) e o aviso de "versão nova" cuida da atualização. Sem internet: /offline.html.
// - Estilos da marca (/brand.css): abre o guardado na hora e atualiza em segundo plano.
// - Arquivos com versão no nome (/access-assets) e imagens da marca: guardados no aparelho.
// - Nunca guarda nada de outros endereços (Supabase, YouTube): dados e login sempre online.
const VERSION = 'v3'
const SHELL = '369-shell-' + VERSION
const STATIC = '369-static-' + VERSION
const PRECACHE = ['/offline.html', '/brand.css', '/assets/pwa/icon-192.png', '/assets/brand/logo-primary.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(STATIC).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('369-') && key !== STATIC && key !== SHELL).map(key => caches.delete(key))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    const isApp = url.pathname === '/acesso' || url.pathname === '/acesso.html' || url.pathname === '/acesso/'
    if (!isApp) { event.respondWith(fetch(request).catch(() => caches.match('/offline.html'))); return }
    const network = fetch(request).then(response => {
      if (response.ok && response.type === 'basic') { const copy = response.clone(); caches.open(SHELL).then(cache => cache.put('/acesso', copy)) }
      return response
    })
    event.waitUntil(network.catch(() => {}))
    const slow = new Promise(resolve => setTimeout(resolve, 3000)).then(() => caches.match('/acesso')).then(hit => hit || network)
    event.respondWith(Promise.race([network, slow]).catch(() => caches.match('/acesso').then(hit => hit || caches.match('/offline.html'))))
    return
  }
  if (url.pathname === '/brand.css') {
    const network = fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(STATIC).then(cache => cache.put(request, copy)) }
      return response
    })
    event.waitUntil(network.catch(() => {}))
    event.respondWith(caches.match(request).then(hit => hit || network))
    return
  }
  if (url.pathname.startsWith('/access-assets/') || url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(STATIC).then(cache => cache.put(request, copy)) }
      return response
    })))
  }
})

// Notificações push (enviadas pela função "push" do Supabase).
self.addEventListener('push', event => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data ? event.data.text() : '' } }
  const title = data.title || '369 WELLNESS'
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '', icon: '/assets/pwa/icon-192.png', badge: '/assets/pwa/icon-192.png',
    tag: data.tag || undefined, renotify: !!data.tag, vibrate: [200, 100, 200],
    // Lembrete do planner fica na tela até a pessoa tocar.
    requireInteraction: data.tag === 'planner', data: { url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/acesso' },
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/acesso'
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if (new URL(client.url).origin === self.location.origin && 'focus' in client) { client.navigate(url).catch(() => {}); return client.focus() }
    }
    return self.clients.openWindow(url)
  }))
})
