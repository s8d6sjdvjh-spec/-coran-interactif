const VERSION = "coran-moteur-v2-2";
const STATIC_CACHE = `${VERSION}-static`;
const DATA_CACHE = `${VERSION}-data`;
const AUDIO_CACHE = `${VERSION}-audio`;

self.addEventListener("install", event => self.skipWaiting());
self.addEventListener("activate", event => {
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith("coran-moteur-") &&
      ![STATIC_CACHE,DATA_CACHE,AUDIO_CACHE].includes(k)).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.method!=="GET")return;
  const url=new URL(req.url);
  if(url.hostname==="everyayah.com"){
    event.respondWith((async()=>{
      const cache=await caches.open(AUDIO_CACHE),hit=await cache.match(req);
      if(hit)return hit;
      return fetch(req);
    })());
    return;
  }
  if(url.origin===self.location.origin){
    event.respondWith((async()=>{
      const cache=await caches.open(url.pathname.endsWith(".json")?DATA_CACHE:STATIC_CACHE);
      const hit=await cache.match(req); if(hit)return hit;
      const response=await fetch(req);
      if(response.ok)await cache.put(req,response.clone());
      return response;
    })());
  }
});
self.addEventListener("message",event=>{
  if(event.data?.type!=="CACHE_SURAH")return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    try{
      const dataCache=await caches.open(DATA_CACHE),staticCache=await caches.open(STATIC_CACHE);
      for(const path of ["./","./index.html","./app.js","./style.css","./catalogue.json","./sw.js","./manifest.webmanifest"]){
        try{const u=new URL(path,self.registration.scope).href;const r=await fetch(u);if(r.ok)await staticCache.put(u,r.clone());}catch{}
      }
      const dataResponse=await fetch(event.data.dataUrl);
      if(!dataResponse.ok)throw new Error("Fichier de données de la sourate introuvable.");
      await dataCache.put(event.data.dataUrl,dataResponse.clone());
      const audioCache=await caches.open(AUDIO_CACHE),urls=event.data.audioUrls||[];
      let done=0;
      for(const url of urls){
        const req=new Request(url,{mode:"no-cors"});
        if(!await audioCache.match(req)){
          const response=await fetch(req);
          if(!response || (response.type!=="opaque"&&!response.ok))throw new Error("Une piste audio n’a pas pu être téléchargée.");
          await audioCache.put(req,response);
        }
        done++;port.postMessage({type:"progress",done,total:urls.length});
      }
      port.postMessage({type:"complete",total:urls.length});
    }catch(error){port.postMessage({type:"error",message:error.message||"Erreur inconnue"});}
  })());
});
