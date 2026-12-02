// Guarda o app para abrir rápido e funcionar sem internet (com a última grade baixada).
const CACHE = 'grade-v1'
const ARQUIVOS = ['./', 'index.html', 'manifest.json', 'icons/icon.svg', 'icons/icon-192.png']

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
  )
})

// Sempre tenta a rede primeiro; se falhar, usa o que estiver guardado.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(
    fetch(e.request)
      .then(r => {
        const copia = r.clone()
        const chave = e.request.url.includes('grade.json') ? new Request('data/grade.json') : e.request
        caches.open(CACHE).then(c => c.put(chave, copia))
        return r
      })
      .catch(() => caches.match(e.request.url.includes('grade.json') ? 'data/grade.json' : e.request))
  )
})
