// Only handle game files under this project's own Pages scope.
const prefix='na-tahu:'+self.registration.scope+':';
const release=prefix+'f53bc1c0c380a498';
const files=[
 'mundo.html','mundo.js','mundo-bank.js','mundo-ui.js',
 'tv.html','tv.css','tv.js','tvhra.js','spojeni.js','nespi.js','hlasuj.html','hlasuj.css','hlasuj.js','odpocet.js','audio/lounge.mp3',
 'mobily.webmanifest','obtiznost.js','dva.html','parta.html','parta.js','parta.css','zvirata.js','pravidla.js','selfie.js','vendor/qr.min.js','vendor/paho.min.js',
 'index.html','game.js','style.css','questions.js','art.js','icon.svg',
 'manifest.webmanifest','fox-192.png','fox-512.png','audio/go.mp3',
 'audio/right.mp3','audio/wrong.mp3','audio/final.mp3',
 'outfit-extra-wght-normal.woff2','outfit-latin-wght-normal.woff2',
 'outfit-latin-ext-wght-normal.woff2'
];
const urls=new Set(files.map(x=>new URL(x,self.registration.scope).href));
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(release).then(cache=>cache.addAll(
  Array.from(urls,url=>new Request(url,{cache:'reload'}))
 )).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(k=>k.startsWith(prefix)&&k!==release).map(k=>caches.delete(k))
 )).then(()=>self.clients.claim()));
});
// Some TV and mobile browsers request media files a few bytes at a time.
function sliceMedia(response,match,type){
 return response.arrayBuffer().then(buffer=>{
  const from=Number(match[1]),size=buffer.byteLength;
  const to=match[2]?Math.min(Number(match[2]),size-1):size-1;
  if(from>to)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  return new Response(buffer.slice(from,to+1),{status:206,headers:{
   'Content-Type':type,'Content-Length':String(to-from+1),
   'Accept-Ranges':'bytes','Content-Range':'bytes '+from+'-'+to+'/'+size
  }});
 });
}
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET')return;
 const url=new URL(req.url);
 url.search='';url.hash='';
 if(url.href===self.registration.scope)url.pathname+='index.html';
 if(!urls.has(url.href))return;
 event.respondWith(caches.open(release).then(cache=>cache.match(url.href)).then(res=>{
  if(!res)return fetch(req);
  const bytes=/^bytes=(\d+)-(\d*)$/i.exec(req.headers.get('Range')||'');
  const type=url.pathname.endsWith('.mp3')?'audio/mpeg':null;
  return bytes&&type?sliceMedia(res,bytes,type):res;
 }).catch(()=>fetch(req)));
});
