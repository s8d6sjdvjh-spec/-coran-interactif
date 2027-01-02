const RELEASE_VERSION = "20270102-mosquees-detoupees-transparentes";
const PAGE_CACHE = `coran-moteur-v2-${RELEASE_VERSION}-static`;
const DATA_CACHE = `coran-moteur-v2-${RELEASE_VERSION}-data`;
const AUDIO_CACHE = "coran-moteur-v2-audio";

self.addEventListener("install", event => self.skipWaiting());

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith("coran-moteur-v2-") &&
        ![PAGE_CACHE, DATA_CACHE, AUDIO_CACHE].includes(key))
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Le manifeste de version est toujours vérifié sur le réseau.
  if (url.pathname.endsWith("/version.json")) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }

  // La page principale est vérifiée sur le réseau afin qu'un rechargement
  // après notification installe effectivement la nouvelle version.
  if (url.pathname.endsWith("/index.html") || url.pathname.endsWith("/")) {
    event.respondWith((async () => {
      const cache = await caches.open(PAGE_CACHE);
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch (error) {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(url.pathname.endsWith(".json") ? DATA_CACHE : PAGE_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type !== "CACHE_SURAH") return;
  const port = event.ports[0];
  event.waitUntil((async () => {
    try {
      const dataCache = await caches.open(DATA_CACHE);
      const staticCache = await caches.open(PAGE_CACHE);
      for (const path of ["./", "./index.html", "./app.js", "./style.css", "./catalogue.json", "./sw.js", "./manifest.webmanifest"]) {
        try {
          const url = new URL(path, self.registration.scope).href;
          const response = await fetch(url, { cache: "no-store" });
          if (response.ok) await staticCache.put(url, response.clone());
        } catch (_) {}
      }
      const dataResponse = await fetch(event.data.dataUrl);
      if (!dataResponse.ok) throw new Error("Fichier de données de la sourate introuvable.");
      await dataCache.put(event.data.dataUrl, dataResponse.clone());

      const audioCache = await caches.open(AUDIO_CACHE);
      const urls = event.data.audioUrls || [];
      let done = 0;
      for (const url of urls) {
        const request = new Request(url, { mode: "no-cors" });
        if (!await audioCache.match(request)) {
          const response = await fetch(request);
          if (!response || (response.type !== "opaque" && !response.ok)) {
            throw new Error("Une piste audio n’a pas pu être téléchargée.");
          }
          await audioCache.put(request, response);
        }
        done++;
        port.postMessage({ type: "progress", done, total: urls.length });
      }
      port.postMessage({ type: "complete", total: urls.length });
    } catch (error) {
      port.postMessage({ type: "error", message: error.message || "Erreur inconnue" });
    }
  })());
});
