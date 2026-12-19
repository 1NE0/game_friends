const ASSET_CACHE = '5hunter-assets-v1';
const CODE_CACHE = '5hunter-code-v1';

const CACHE_FIRST_PREFIXES = ['/models/', '/audio/', '/img/', '/skybox/'];

function isCacheFirstRequest(url) {
  if (url.origin === self.location.origin) {
    return CACHE_FIRST_PREFIXES.some((p) => url.pathname.startsWith(p));
  }
  return url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/three@0.170.0/');
}

function isCodeRequest(url) {
  if (url.origin !== self.location.origin) return false;
  return (
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname.startsWith('/src/')
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== ASSET_CACHE && k !== CODE_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.pathname === '/ws' || url.pathname.startsWith('/api/') || url.pathname === '/sw.js') {
    return;
  }

  // Modelos 3D, texturas, audios, imágenes de libreta y Three.js CDN: Cache-First persistente
  if (isCacheFirstRequest(url)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;

        const netRes = await fetch(req);
        if (netRes && netRes.status === 200 && (netRes.type === 'basic' || netRes.type === 'cors')) {
          cache.put(req, netRes.clone()).catch(() => {});
        }
        return netRes;
      })
    );
    return;
  }

  // Código HTML/JS/CSS: Network-First para recibir despliegues nuevos sin retraso, con respaldo en caché
  if (isCodeRequest(url)) {
    event.respondWith(
      caches.open(CODE_CACHE).then(async (cache) => {
        try {
          const netRes = await fetch(req);
          if (netRes && netRes.status === 200) {
            cache.put(req, netRes.clone()).catch(() => {});
          }
          return netRes;
        } catch (err) {
          const cached = await cache.match(req);
          if (cached) return cached;
          throw err;
        }
      })
    );
  }
});
