/* Réseau d'abord, copie locale sinon : l'app reste à jour en ligne et fonctionne hors connexion. */
const CACHE = 'capperdir-10';
const FICHIERS = ['./', 'index.html', 'styles.css', 'moteur.js', 'claude.js', 'app.js', 'situations.js', 'data/situation-exemple.json', 'manifest.webmanifest', 'fonts/playwrite.woff2', 'fonts/atkinson.woff2', 'icons/180.png', 'icons/192.png', 'icons/512.png',
  ...['sigles', 'sigles-plus', 'lois', 'structures', 'fiches', 'q1-discipline-lois', 'q2-budget-pro-ep', 'q3-eleves', 'q4-pilotage', 'q5-contexte', 'q6-strasbourg-actu', 'q7-internat-progres', 'q8-registres'].map(n => 'data/' + n + '.txt')];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
