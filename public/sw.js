const CACHE_NAME = 'lineage163-shell-v14';
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    const ours=(await caches.keys()).filter(k=>/^lineage163-shell-v\d+$/.test(k)&&k!==CACHE_NAME);
    await Promise.all(ours.map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});

// Never intercept authentication, navigation, database calls or save files.
// The deployment includes a version in the resource URL or filename. Limit the
// cache to known game resources. Web SDK calls still go directly to Firebase.
self.addEventListener('fetch', event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin||req.headers.has('range'))return;
  const named=/^\/(?:friends|solo)-[a-f0-9]{14}\.js$/.test(url.pathname)&&!url.search;
  const versioned=/^\?v=[a-z0-9]{1,20}$/.test(url.search)&&(
    /^\/(?:real_assets|classic-navigation|darkelf-override|dungeon-rules)\.js$/.test(url.pathname)||
    /^\/maps\/(?:[a-z0-9_]+\.webp|maps_meta\.js)$/.test(url.pathname)||
    ['/style.css','/world-data.json'].includes(url.pathname));
  if(!named&&!versioned)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME).catch(()=>null);
    const previous=cache&&await cache.match(req).catch(()=>null);
    if(previous&&req.cache!=='reload')return previous;
    let fresh;
    try{fresh=await fetch(req);}catch(err){if(previous)return previous;throw err;}
    if(cache&&fresh.status===200&&!fresh.redirected&&!fresh.headers.get('content-type')?.includes('text/html')){
      await cache.put(req,fresh.clone()).catch(()=>{});
      if(named){
        const prefix=url.pathname.startsWith('/solo-')?'/solo-':'/friends-';
        const old=(await cache.keys().catch(()=>[])).filter(r=>new URL(r.url).pathname.startsWith(prefix)&&r.url!==req.url);
        for(const r of old.slice(0,-1))await cache.delete(r);
      }
    }
    return fresh;
  })());
});
