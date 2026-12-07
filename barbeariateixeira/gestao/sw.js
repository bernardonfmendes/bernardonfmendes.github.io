// Guarda a "casca" da app para abrir depressa e funcionar com rede fraca.
// Os dados (marcações) vêm sempre da internet; nunca ficam em cache.
const CACHE = 'agenda-teixeira-v1';
const BASE = [
  './', './index.html', './manifest.webmanifest', './icone-192.png',
  './js/app.js', './js/ui.js', './js/agenda.js', './js/folhas.js', './js/clientes.js', './js/caixa.js', './js/relatorios.js', './js/mais.js',
  '../agenda/js/api.js', '../agenda/js/config.js', '../agenda/js/datas.js', '../agenda/js/emails.js',
  '../agenda/vendor/preact.js', '../agenda/vendor/supabase.js',
  '../fonts/be68b30077.woff2', '../fonts/4f0f26f139.woff2', '../fonts/800311e32d.woff2', '../img/195479e93c.webp',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Ficheiros da app: rede primeiro (para apanhar versões novas), cache se não houver rede.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
