// Salt Route Maps: offline support and fast start.
// The app's own files (index.html, app.js, app.css, i18n.js, boot.js, icons) open instantly from the saved copy and refresh
// in the background; the app checks for a new version itself and reloads when nothing is in progress.
// Route data (runs.enc, keys.enc, meta.json) and anything asked for with "no-store"/"reload" always comes from the network first.
// Push notifications (OneSignal) share this service worker. If the file can't load (offline at first install), the rest still works.
try { importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js"); } catch(e){}
const V = "rm-v2", DATA = "rm-data-v1", TILES = "rm-tiles-v1", LIBS = "rm-libs-v1", SHELL = "rm-shell-v2";
const LIB_URLS = ["https://unpkg.com/leaflet@1.9.4/dist/leaflet.css", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  "https://unpkg.com/leaflet-rotate@0.6.2/dist/leaflet-rotate.js", "https://cdnjs.cloudflare.com/ajax/libs/Sortable/1.15.2/Sortable.min.js"];
const isShell = url => /\/(?:index\.html)?$|\/(?:app|i18n|boot)\.js$|\/app\.css$|\/icon-\d+\.png$|\/manifest\.webmanifest$/.test(url.pathname);
self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const d = await caches.open(SHELL); await d.addAll(["./", "manifest.webmanifest", "icon-192.png"]).catch(() => {});
    const l = await caches.open(LIBS); await Promise.all(LIB_URLS.map(u => fetch(u, {mode: "cors"}).then(r => r.ok && l.put(u, r)).catch(() => {})));
    self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![DATA, TILES, LIBS, SHELL].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});
let puts = 0;
async function trimTiles(){
  const c = await caches.open(TILES), keys = await c.keys();
  if (keys.length > 6000) for (const k of keys.slice(0, keys.length - 5000)) await c.delete(k);
}
const pageKey = (req, url) => url.pathname.endsWith(".html") || url.pathname.endsWith("/") ? new Request(url.origin + url.pathname) : req;
async function networkFirst(req, cacheName){
  const c = await caches.open(cacheName), key = pageKey(req, new URL(req.url));
  try { const r = await fetch(req, {cache: "no-cache"}); if (r.ok) c.put(key, r.clone()); return r; }
  catch(err){ return (await c.match(req, {ignoreSearch: true})) || (req.mode === "navigate" && await c.match("./")) || Response.error(); }
}
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin){
    // the update check and "refresh first" ask for no-store / reload: always the network (and save what comes back)
    if (req.cache === "no-store" || req.cache === "reload" || !isShell(url)){ e.respondWith(networkFirst(req, isShell(url) ? SHELL : DATA)); return; }
    // app files: the saved copy straight away, a fresh copy saved in the background
    e.respondWith((async () => {
      const c = await caches.open(SHELL);
      const key = pageKey(req, url);
      const hit = await c.match(key);
      const fresh = fetch(req, {cache: "no-cache"}).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
      if (hit){ e.waitUntil(fresh); return hit; }
      return (await fresh) || (req.mode === "navigate" && await c.match("./")) || Response.error();
    })());
    return;
  }
  if (LIB_URLS.includes(req.url)){
    e.respondWith(caches.open(LIBS).then(async c => (await c.match(req.url)) || fetch(req).then(r => { if (r.ok) c.put(req.url, r.clone()); return r; })));
    return;
  }
  // Map tiles: saved copy first, then network (and save it)
  if (url.hostname === "server.arcgisonline.com" && url.pathname.includes("/tile/")){
    e.respondWith((async () => {
      const c = await caches.open(TILES), hit = await c.match(req.url);
      if (hit) return hit;
      try { const r = await fetch(req); if (r.ok || r.type === "opaque"){ c.put(req.url, r.clone()); if (++puts % 200 === 0) trimTiles(); } return r; }
      catch(err){ return Response.error(); }
    })());
  }
});
