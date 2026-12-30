'use strict';
const CACHE='airclip-shell-f53ecf403a5a';
const SHELL=['./','index.html','clip.html','photo.html','audio.html','design.html','suite.css','suite.js',
 'assets/airclip-cloud.svg','assets/airphoto-cloud.svg','assets/airaudio-cloud.svg','assets/airdesign-cloud.svg',
 'site.css','app.js','manifest.webmanifest',
 'assets/airclip-logo.png','assets/airclip-icon.png','assets/airclip-mark.png',
 'assets/icon-192.png','assets/icon-512.png'];
self.addEventListener('install',e=>{
 e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(p=>new Request(p,{cache:'reload'})))));
});
self.addEventListener('message',e=>{if(e.data?.type==='ACTIVATE')self.skipWaiting();});
self.addEventListener('activate',e=>{
 e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('airclip-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url),scope=new URL(self.registration.scope);
 if(r.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname)||u.pathname.includes('/downloads/'))return;
 if(r.mode==='navigate'){
  e.respondWith(fetch(r).catch(()=>caches.match(r,{ignoreSearch:true}).then(v=>v||caches.match('index.html'))));return;
 }
 e.respondWith(caches.match(r).then(v=>v||fetch(r)));
});
