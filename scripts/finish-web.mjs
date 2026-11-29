import { readdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve, relative } from "node:path";
import { createHash } from "node:crypto";
const root = resolve(import.meta.dirname, "../web/dist");
const files = [];
function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = resolve(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (
      !p.endsWith(".ts") &&
      !p.endsWith("sw.js") &&
      !["_headers", "_redirects", "_routes.json"].includes(e.name)
    )
      files.push(p);
  }
}
walk(root);
const version = createHash("sha256");
version.update("offline-directory-entry-v2");
files.sort().forEach((p) => version.update(readFileSync(p)));
const cache = "kittray-" + version.digest("hex").slice(0, 12);
// Pretty-URL hosts redirect index.html to the directory URL. Cache the directory
// response directly so navigation never receives a cached redirected response.
const paths = files.map((p) => {
  const path = relative(root, p);
  return path === "index.html" ? "./" : "./" + path;
});
// Remove caches created before the project was renamed as well.
const cachePrefixes = ["kittray-", "toolkits-"];
writeFileSync(
  resolve(root, "sw.js"),
  `const CACHE=${JSON.stringify(cache)};const PREFIXES=${JSON.stringify(cachePrefixes)};const FILES=${JSON.stringify(paths)};self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)));self.skipWaiting()});self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>PREFIXES.some(p=>k.startsWith(p))&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&new URL(e.request.url).origin===self.location.origin)e.respondWith(caches.match(e.request).then(r=>r||(e.request.mode==='navigate'?caches.match(new URL('./',self.registration.scope).href).then(c=>c||fetch(e.request)):fetch(e.request))))});`,
);
console.log(`Offline application cache: ${files.length} resources, ${cache}`);
