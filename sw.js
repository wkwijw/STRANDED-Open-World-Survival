const APP_CACHE = 'stranded-app-v1';
const ENGINE_CACHE = 'stranded-engine-v1';

const APP_FILES = [
  './',
  './index.html',
  './style.css',
  './game.js',
  './manifest.json'
];

const THREE_URL =
  'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const appCache = await caches.open(APP_CACHE);

    await appCache.addAll(APP_FILES);

    try {
      const engineCache = await caches.open(ENGINE_CACHE);

      const engineResponse = await fetch(
        THREE_URL,
        { mode: 'cors' }
      );

      if (engineResponse.ok) {
        await engineCache.put(
          THREE_URL,
          engineResponse
        );
      }
    } catch (error) {
      // The game still works online if this optional
      // pre-cache is blocked by the browser.

    }

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => {
        return Promise.all(
          keys
            .filter((key) => {
              return ![
                APP_CACHE,
                ENGINE_CACHE
              ].includes(key);
            })
            .map((key) => caches.delete(key))
        );
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;

  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) {
          return cached;
        }

        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();

            caches.open(APP_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }

          return response;
        });
      })
    );

    return;
  }

  if (request.url === THREE_URL) {
    event.respondWith((async () => {
      const cache = await caches.open(ENGINE_CACHE);
      const cached = await cache.match(request);

      if (cached) {
        return cached;
      }

      try {
        const response = await fetch(request);

        if (response && response.ok) {
          await cache.put(
            request,
            response.clone()
          );
        }

        return response;
      } catch (error) {
        return new Response(
          'Three.js is not cached yet. Connect to the internet and reload STRANDED.',
          {
            status: 503,
            headers: {
              'Content-Type': 'text/plain'
            }
          }
        );
      }
    })());
  }
});