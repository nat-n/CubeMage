// Only the public, static CubeMage files belong here. No user-created
// media, puzzle history, platform endpoints or third-party requests.
'use strict';
/* release */
const VERSION="52a536fcecf07a5a";
const FILES=[
 "analytics.js",
 "app.js",
 "ar-geometry.js",
 "ar-perception.js",
 "ar-pose.js",
 "ar-render.js",
 "ar-scene.js",
 "ar-track.js",
 "ar-view.js",
 "ar-vision.js",
 "ar-worker.js",
 "ar.css",
 "ar.js",
 "book.js",
 "camera-worker.js",
 "camera.js",
 "cases.js",
 "cfop.js",
 "coach.js",
 "curriculum.js",
 "explore.js",
 "icons/apple-touch-icon.png",
 "icons/cubemage-192.png",
 "icons/cubemage-512.png",
 "icons/maskable-512.png",
 "./",
 "inference.js",
 "install.css",
 "install.js",
 "learn.js",
 "logo.svg",
 "manifest.webmanifest",
 "pages.css",
 "routes.js",
 "scan.js",
 "scanner.css",
 "solve.js",
 "solver-worker.js",
 "solver.js",
 "storage.js",
 "style.css",
 "teaching.css",
 "teaching.js",
 "tracker.js",
 "training.css",
 "training.js",
 "twin-ui.js",
 "twin.css",
 "twin.js",
 "vendor/cube.js",
 "vendor/icons.js",
 "vendor/manrope.woff2",
 "vendor/mono.woff2",
 "vendor/sans.woff2",
 "view.js",
 "vision.js"
];
/* end release */
// A GitHub Pages project can share its origin with other sites.
const root=new URL(self.registration.scope);
const prefix='cubemage-shell:'+root.pathname+':',nameOfCache=prefix+VERSION;
const paths=FILES.map(file=>new URL(file,root).pathname);
const allowed=new Set(paths);
function cacheKey(req){
  if(req.method!=='GET'||req.headers.has('range'))return null;
  const url=new URL(req.url);
  if(url.origin!==root.origin)return null;
  if(req.mode==='navigate'&&(url.pathname===root.pathname||url.pathname===root.pathname+'index.html'))return root.pathname;
  if(url.search||!allowed.has(url.pathname))return null;
  return url.pathname
}
self.addEventListener('install',event=>{
  // addAll is atomic. A missing file leaves the previously active
  // release intact. Updates wait for current sessions to close.
  event.waitUntil((async()=>{
    const cache=await caches.open(nameOfCache);
    await cache.addAll(paths.map(path=>new Request(new URL(path,root),{cache:'reload'})))
  })())
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    const obsolete=k=>k!==nameOfCache&&(k.startsWith(prefix)||
      (root.pathname==='/'&&(k.startsWith('cubemage-shell-')||k.startsWith('turnwise-shell-'))));
    await Promise.all(keys.filter(obsolete).map(k=>caches.delete(k)));
    await self.clients.claim()
  })())
});
async function serve(request,key){
  // Get current hosted files online. A failed request or a stalled
  // connection can fall back to the last complete installation.
  const cached=caches.match(key,{cacheName:nameOfCache,ignoreVary:true}).catch(()=>null);
  if(self.navigator.onLine===false){
    const saved=await cached;
    if(saved)return saved
  }
  const live=fetch(request);
  let timer;
  try{
    const response=await Promise.race([live,new Promise(resolve=>{timer=setTimeout(resolve,3500)})]);
    if(response&&response.status<500)return response;
    return (await cached)||response||await live
  }catch(error){
    const saved=await cached;
    if(saved)return saved;
    throw error
  }finally{clearTimeout(timer)}
}
self.addEventListener('fetch',event=>{
  const key=cacheKey(event.request);
  if(key)event.respondWith(serve(event.request,key))
});
self.addEventListener('message',event=>{
  if(event.data!=='offline-status'||!event.ports[0])return;
  event.waitUntil((async()=>{
    const cache=await caches.open(nameOfCache);
    const saved=new Set((await cache.keys()).map(r=>new URL(r.url).pathname));
    event.ports[0].postMessage({complete:paths.every(path=>saved.has(path))})
  })())
});
