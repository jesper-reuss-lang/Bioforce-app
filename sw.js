/* BioForce – Service Worker
   Sorgt für Offline-Betrieb und Installierbarkeit als PWA.
   Wenn du die App änderst: CACHE-Version unten hochzählen (v1 -> v2),
   damit die neue Version sicher ausgeliefert wird. */
const CACHE = 'bioforce-v2';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './exercises.json',
  './videos.json'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// Nur erfolgreiche, vollständige Antworten in den Cache legen
function putInCache(req, res) {
  if (!res || res.status !== 200 || res.type !== 'basic') return;
  var copy = res.clone();
  caches.open(CACHE).then(function (c) { c.put(req, copy); });
}

// Zuerst Netz (für Updates), bei Offline aus dem Cache
function networkFirst(req, fallbackUrl) {
  return fetch(req).then(function (res) {
    putInCache(req, res);
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (r) {
      if (r) return r;
      if (fallbackUrl) return caches.match(fallbackUrl);
      return null;
    }).then(function (r) {
      return r || new Response('Offline', { status: 503, statusText: 'Offline' });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;

  // Fremde Adressen (GitHub-API, raw.githubusercontent.com, YouTube, Fonts)
  // nicht abfangen: sonst würden veraltete API-Antworten ausgeliefert.
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // HTML-Seiten
  if (req.mode === 'navigate') {
    e.respondWith(networkFirst(req, './index.html'));
    return;
  }

  // Datendateien sollen aktuell sein
  if (/\.json$/i.test(url.pathname)) {
    e.respondWith(networkFirst(req));
    return;
  }

  // Übrige Dateien (Bilder, Icons): zuerst Cache, sonst Netz
  e.respondWith(
    caches.match(req).then(function (c) {
      if (c) return c;
      return fetch(req).then(function (res) {
        putInCache(req, res);
        return res;
      }).catch(function () {
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    })
  );
});
