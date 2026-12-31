const RELEASE_VERSION = "b40ec1918fcdae54476fddf442d058bfe37bdc8d";
const PAGE_CACHE = `mon-coran-s100-page-${RELEASE_VERSION}`;
const AUDIO_CACHE = "mon-coran-s100-audio-v2";

self.addEventListener("install", event => {
  // L'ancienne page reste active jusqu'à ce que l'utilisateur accepte l'actualisation.
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith("mon-coran-s100-page-") && name !== PAGE_CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Le manifeste de version doit toujours être vérifié sur le réseau.
  if (url.origin === self.location.origin && url.pathname.endsWith("/version.json")) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }

  // Les pistes audio déjà téléchargées restent disponibles hors connexion.
  if (url.hostname === "everyayah.com" && url.pathname.startsWith("/data/")) {
    event.respondWith((async () => {
      const cache = await caches.open(AUDIO_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      return fetch(request);
    })());
    return;
  }

  // Les fichiers du site sont servis depuis le cache lorsqu'ils sont disponibles.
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

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if (event.data?.type !== "DOWNLOAD_SURAH_100") return;
  const port = event.ports[0];

  event.waitUntil((async () => {
    try {
      const pageCache = await caches.open(PAGE_CACHE);
      const pageRequest = new Request(event.data.pageUrl, { cache: "reload" });
      const pageResponse = await fetch(pageRequest);
      if (!pageResponse.ok) throw new Error("la page HTML n’a pas pu être récupérée");
      await pageCache.put(pageRequest, pageResponse.clone());

      const workerUrl = new URL("./sw.js", self.registration.scope).href;
      const workerResponse = await fetch(workerUrl, { cache: "reload" });
      if (workerResponse.ok) await pageCache.put(workerUrl, workerResponse.clone());

      const audioCache = await caches.open(AUDIO_CACHE);
      const urls = event.data.audioUrls || [];
      let done = 0;
      for (const url of urls) {
        const request = new Request(url, { mode: "no-cors" });
        const alreadyStored = await audioCache.match(request);
        if (!alreadyStored) {
          const response = await fetch(request);
          if (!response || (response.type !== "opaque" && !response.ok)) {
            throw new Error("une piste audio n’a pas pu être téléchargée");
          }
          await audioCache.put(request, response);
        }
        done += 1;
        port.postMessage({ type: "progress", done, total: urls.length });
      }
      port.postMessage({ type: "complete" });
    } catch (error) {
      port.postMessage({ type: "error", message: error?.message || "erreur inconnue" });
    }
  })());
});
