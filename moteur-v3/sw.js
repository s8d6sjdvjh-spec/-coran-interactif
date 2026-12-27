const CACHE_VERSION="coran-v3-ash-shams-2";
const ASSETS=[
 "./","./index.html","./app.js","./style.css","./manifest.webmanifest",
 "./data/surahs/091/091-index.json",
 ...Array.from({length:15},(_,i)=>"./data/surahs/091/verses/091-"+String(i+1).padStart(3,"0")+".json")
];
self.addEventListener("install",event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE_VERSION);await cache.addAll(ASSETS);await self.skipWaiting()})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith("coran-v3-")&&k!==CACHE_VERSION).map(k=>caches.delete(k)));await self.clients.claim()})()));
self.addEventListener("fetch",event=>{const req=event.request;if(req.method!=="GET")return;const url=new URL(req.url);if(url.origin!==self.location.origin)return;event.respondWith((async()=>{const cache=await caches.open(CACHE_VERSION);const cached=await cache.match(req);if(cached)return cached;try{const response=await fetch(req);if(response.ok)await cache.put(req,response.clone());return response}catch(error){return new Response("Ressource indisponible hors ligne.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}})}})())});
