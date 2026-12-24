const PAGE_CACHE = 'mon-coran-s100-page-v3';
const AUDIO_CACHE = 'mon-coran-s100-audio-v2';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => (name.startsWith('mon-coran-s100-')) &&
                      name !== PAGE_CACHE && name !== AUDIO_CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Audio is served from the local cache whenever it has been downloaded.
  if (url.hostname === 'everyayah.com' && url.pathname.startsWith('/data/')) {
    event.respondWith((async () => {
      const cache = await caches.open(AUDIO_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      return fetch(request);
    })());
    return;
  }

  // Same-origin pages and resources: cache-first after the package is downloaded.
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(PAGE_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok) await cache.put(request, response.clone());
      return response;
    })());
  }
});

self.addEventListener('message', event => {
  if (event.data?.type !== 'DOWNLOAD_SURAH_100') return;
  const port = event.ports[0];

  event.waitUntil((async () => {
    try {
      const pageCache = await caches.open(PAGE_CACHE);
      const pageRequest = new Request(event.data.pageUrl, {cache:'reload'});
      const pageResponse = await fetch(pageRequest);
      if (!pageResponse.ok) throw new Error('la page HTML n’a pas pu être récupérée');
      await pageCache.put(pageRequest, pageResponse.clone());

      // Store the worker itself as well, so the browser can retrieve it again.
      const workerUrl = new URL('./sw.js', self.registration.scope).href;
      const workerResponse = await fetch(workerUrl, {cache:'reload'});
      if (workerResponse.ok) await pageCache.put(workerUrl, workerResponse.clone());

      const audioCache = await caches.open(AUDIO_CACHE);
      const urls = event.data.audioUrls || [];
      let done = 0;
      for (const url of urls) {
        const request = new Request(url, {mode:'no-cors'});
        const alreadyStored = await audioCache.match(request);
        if (!alreadyStored) {
          const response = await fetch(request);
          if (!response || (response.type !== 'opaque' && !response.ok)) {
            throw new Error('une piste audio n’a pas pu être téléchargée');
          }
          await audioCache.put(request, response);
        }
        done += 1;
        port.postMessage({type:'progress', done, total:urls.length});
      }
      port.postMessage({type:'complete'});
    } catch (error) {
      port.postMessage({type:'error', message:error?.message || 'erreur inconnue'});
    }
  })());
});
