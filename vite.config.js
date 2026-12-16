import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  plugins: [
    {
      name: "offline-shell",
      apply: "build",
      generateBundle(options, bundle) {
        const files = [
          "./",
          "./icon.svg",
          "./manifest.webmanifest",
          ...Object.keys(bundle).filter((x) => x.startsWith("assets/")),
        ];
        const cache = "ladderpad-" + Date.now();
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `
const prefix=self.registration.scope+'ladderpad-'
const name=self.registration.scope+'${cache}'
const files=${JSON.stringify(files)}
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(
  files.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'}))
))))
self.addEventListener('message',e=>{
  if(e.data==='SKIP_WAITING')e.waitUntil(self.skipWaiting())
})
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==name).map(k=>caches.delete(k))))))
self.addEventListener('fetch',e=>{
if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
e.respondWith(caches.open(name).then(async c=>(await c.match(e.request.mode==='navigate'?'./':e.request,{ignoreVary:true}))||fetch(e.request)))
})`,
        });
      },
    },
  ],
});
