// Increment for each release. Only exact, public shell paths enter this cache.
const prefix='fare-shell-'
const version=prefix+'8'
const shell=['./','index.html','style.css','main.js','ui.js','views.js','model.js',
  'api.js','demo.js','editor.js','app.webmanifest','icon-192.png','icon-512.png','maskable.png','apple.png']
  .map(path=>new URL(path,self.registration.scope).href)
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(version)
  await cache.addAll(shell.map(url=>new Request(url,{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const keys=await caches.keys()
  await Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k)))
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  const r=e.request
  if(r.method!=='GET'||r.headers.has('Authorization')) return
  const url=new URL(r.url)
  url.hash=''
  if(r.mode==='navigate') url.search=''
  if(!shell.includes(url.href)) return
  e.respondWith((async()=>{
    const cache=await caches.open(version)
    return await cache.match(url.href)||fetch(r)
  })())
})
