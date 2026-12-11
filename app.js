
window.__appMain = (function(){
"use strict";
// Snapshot of this page's own source, taken before anything changes the DOM,
// so "Download map file" can write a copy with the data baked in.
let SOURCE = "<!DOCTYPE html>\n" + document.documentElement.outerHTML;
// The website is split into files (app.css, i18n.js, app.js, boot.js) so phones load and cache it faster.
// "Download map file" still needs one self-contained page, so those files are put back inline here.
(async () => { try {
  const re = /<script src="((?:i18n|app|boot)\.js\?v=[^"]*)"><\/script>|<link rel="stylesheet" href="(app\.css\?v=[^"]*)">/g;
  const parts = [...SOURCE.matchAll(re)]; if (!parts.length) return;
  let out = SOURCE;
  for (const m of parts){
    const f = m[1] || m[2], t = await (await fetch(f)).text();
    out = out.replace(m[0], () => m[2] ? "<style>" + t + "</style>" : "<script>" + t + "</scr" + "ipt>");
  }
  SOURCE = out;
} catch(e){} })();

const HOSTED = "https://cowtowski.github.io/salt-route-maps/";
const COLORS = ["#1a73e8","#d93025","#188038","#f29900","#9334e6","#e8710a","#12a4af","#c5221f","#5f6368","#b80672"];
const uid = () => Math.random().toString(36).slice(2,10) + Date.now().toString(36).slice(-4);
const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stopNum = (p, i) => { const m = /^#\s*(\d+)/.exec(p.note || ""); return m ? m[1] : (p.stopNo || String(i + 1)); };
const SM = window.EMBEDDED_SITEMAPS || {};
const hasSM = p => !!(p.smimg && SM[p.smimg]) || !!p.sitemap;
const smChip = (p, extra="") => hasSM(p) ? `<a class="smchip" href="${esc(p.smimg && SM[p.smimg] ? "#" : p.sitemap)}" ${p.smimg && SM[p.smimg] ? `data-sm="${p.id}"` : `target="_blank" rel="noopener"`} ${extra}>📄 Site map</a>` : "";
const hasLoc = p => typeof p.lat === "number" && typeof p.lng === "number" && !isNaN(p.lat) && !isNaN(p.lng);

// ---------- state ----------
function blankMap(){
  return {id: uid(), title: "Route Maps", savedAt: 0, showLines: true, layout: "mobile",
    view: {lat: 43.7, lng: -79.39, z: 11},
    lists: [{id: uid(), name: "My first list", color: COLORS[0], visible: true, places: []}]};
}
function normalize(m){
  if (!m || !Array.isArray(m.lists)) return blankMap();
  m.id = m.id || uid(); m.title = m.title || "Route Maps";
  if (typeof m.showLines !== "boolean") m.showLines = true;
  if (!["desktop","mobile","auto"].includes(m.layout)) m.layout = "mobile";
  m.lists.forEach((l,i) => { l.id = l.id || uid(); l.name = l.name || ("List " + (i+1));
    l.color = l.color || COLORS[i % COLORS.length]; l.visible = l.visible !== false;
    l.places = (l.places || []).map(p => ({id: p.id || uid(), name: p.name || "", address: p.address || "",
      note: p.note || "", sitemap: p.sitemap || "", smimg: p.smimg || "", lat: p.lat == null ? null : +p.lat, lng: p.lng == null ? null : +p.lng, ...(p.stopNo ? {stopNo: String(p.stopNo)} : {}), ...(p.sb != null && p.sb !== "" ? {sb: +p.sb} : {})})); });
  return m;
}
function lsGet(k){ try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } }
function lsSet(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }

// ---------- Admin / view-only ----------
// Everyone can view, drive and share. Only an admin (signed in on this device) can change routes, pins or info.
const ADMIN_SALT = "e415437f50c41d15", ADMIN_HASH = "fd2533b5c7753ef77d87e2cc6147a555fcae73ac07f460ec2c18d77497c3af3f";
let ADMIN = window.__ACCESS ? window.__ACCESS.role === "admin" : lsGet("routemaps:admin") === ADMIN_HASH;
async function sha256hex(t){ const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }
function applyRole(){ document.body.classList.toggle("viewonly", !ADMIN); document.body.classList.toggle("site", !!window.__FROM_SITE); const t = $("#mapTitle"); if (t) t.readOnly = !ADMIN; try { applyPins(); } catch(e){} }

// salt-box counts come only from the sync, so the admin's own copy always takes them from the published routes
function withSb(m, emb){
  const sb = {}; emb.lists.forEach(l => l.places.forEach(p => { if (p.sb != null) sb[p.id] = p.sb; }));
  m.lists.forEach(l => l.places.forEach(p => { if (sb[p.id] != null) p.sb = sb[p.id]; }));
  return m;
}
{ document.body.classList.remove("sec-snow", "sec-disposal", "sec-commercial"); document.body.classList.add("sec-" + (window.__SECTION || "snow")); }
function isDispLike(){ return window.__SECTION === "disposal" || window.__SECTION === "commercial"; }
let S = (function load(){
  const fromHash = window.__HASH_MAP;
  if (fromHash) return normalize(fromHash);
  const emb = window.EMBEDDED_MAP ? normalize(window.EMBEDDED_MAP) : null;
  if (emb && (!ADMIN || isDispLike())) return emb;   // viewers always see the published routes; disposal is always today's orders
  const lastId = lsGet("routemaps:last");
  const key = "routemaps:" + (emb ? emb.id : lastId);
  const local = lsGet(key);
  // only the admin's own unpublished edits may replace the published routes (never a copy saved while signed in as a driver)
  if (emb && local && local.savedBy === "admin" && (local.savedAt||0) > (emb.savedAt||0)){
    // a newer publish (e.g. from the snow-database sync) wins, unless the admin has real edits that were never published
    const newerPub = (emb.publishedAt || 0) > (local.publishedAt || 0), edited = (local.editedAt || 0) > (local.publishedAt || 0);
    if (!newerPub) return withSb(normalize(local), emb);
    if (!edited) return emb;
    window.__NEWER_PUBLISH = true; return withSb(normalize(local), emb);
  }
  if (emb) return emb;
  if (local) return normalize(local);
  return blankMap();
})();

let ui = {openList: null, selPlace: null, editPlace: null, results: null, pick: null};
let undoStack = [];

function save(){
  if (isDispLike()) return;   // disposal orders and commercial routes come from the office sheet; nothing to store
  if (!ADMIN && window.EMBEDDED_MAP) return;   // drivers and viewers never store their own copy of the routes
  S.savedAt = Date.now(); S.savedBy = ADMIN ? "admin" : "";
  lsSet("routemaps:" + S.id, S); lsSet("routemaps:last", S.id);
  if (ADMIN) scheduleRunsSync();
}
// ---------- Runs tab keeps itself up to date: a couple of minutes after the admin stops editing runs, it is re-measured and sent ----------
let runsSyncT = null;
function runsSig(){   // changes whenever a run is added, renamed, recoloured, or its stops change or move
  let h = 0; const str = JSON.stringify((S.lists || []).map(l => [l.id, l.name, l.color, (l.places || []).map(p => [p.id, p.stopNo, p.lat && +(+p.lat).toFixed(5), p.lng && +(+p.lng).toFixed(5)])]));
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return String(h);
}
function scheduleRunsSync(delay){
  if (isDispLike() || !ADMIN) return;
  clearTimeout(runsSyncT);
  runsSyncT = setTimeout(async () => {
    if (!ADMIN || !ADMIN_KEYS || !logUrl() || !navigator.onLine) return;   // only when already signed in as admin: never asks for the passcode
    if (typeof NAV !== "undefined" && NAV.on){ scheduleRunsSync(); return; }   // not while driving
    if (runsSig() === lsGet("routemaps:runsSig")) return;                    // nothing changed since the last update
    await updateRunsSheet(true);
  }, delay || 120000);
}
window.__runsSync = scheduleRunsSync;
// the published routes are newer than this admin's copy, which has unpublished edits: offer to switch
if (window.__NEWER_PUBLISH) setTimeout(() => {
  const b = document.createElement("button"); b.type = "button"; b.id = "newerPubBar";
  b.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(70px + env(safe-area-inset-bottom));z-index:100000;background:#e8710a;color:#fff;border:0;border-radius:14px;padding:12px 16px;font:600 14px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);max-width:92vw;text-align:left";
  b.innerHTML = "🔄 Newer routes were published (e.g. by the sync). Tap to load them.<br><small style='font-weight:400'>Your unpublished edits on this device will be replaced. To keep them instead, use Menu → ⬆ Publish to site.</small>";
  b.onclick = () => { try { localStorage.removeItem("routemaps:" + S.id); } catch(e){} location.reload(); };
  document.body.appendChild(b);
}, 1500);
setTimeout(() => scheduleRunsSync(20000), 0);   // also catch up shortly after the admin opens the app
function commit(fn, opts={}){
  if (!ADMIN && !opts.view){ toast("View only. Only the admin can change routes."); render({noFit: true}); return; }
  undoStack.push(JSON.stringify(S)); if (undoStack.length > 60) undoStack.shift();
  fn(); if (!opts.view) S.editedAt = Date.now(); save(); render(opts);
}
function undo(){
  if (!undoStack.length) return toast("Nothing to undo");
  S = JSON.parse(undoStack.pop()); save();
  if (ui.openList && !getList(ui.openList)) ui.openList = null;
  render(); toast("Undone");
}
const getList = id => S.lists.find(l => l.id === id);
function findPlace(pid){ for (const l of S.lists){ const i = l.places.findIndex(p => p.id === pid); if (i > -1) return {list: l, place: l.places[i], index: i}; } return null; }

// ---------- map ----------
const map = L.map("map", {zoomControl: true, rotate: true, touchRotate: false, zoomSnap: 0, zoomDelta: 1, wheelPxPerZoomLevel: 90, bearing: 0, shiftKeyRotate: true, rotateControl: {closeOnZeroBearing: true, position: "topleft"}}).setView([S.view.lat, S.view.lng], S.view.z);
const street = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
  {crossOrigin: true, maxZoom: 20, maxNativeZoom: 19, attribution: "Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors"});
const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  {maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
const esriAttr = "Imagery &copy; Esri, Maxar, Earthstar Geographics";
const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {maxZoom: 20, maxNativeZoom: 19, attribution: esriAttr});
const satLabels = L.layerGroup([
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {maxZoom: 20, maxNativeZoom: 19, attribution: esriAttr}),
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", {maxZoom: 20, maxNativeZoom: 19}),
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {maxZoom: 20, maxNativeZoom: 19})
]);
// Mapbox public token, locked in Mapbox to this site's address (it only works from cowtowski.github.io/salt-route-maps)
const MAPBOX_TOKEN = "pk.eyJ1IjoiZWFzdC13ZXN0LXNlcnZpY2UiLCJhIjoiY214ZHFiY2E1MDJhaTJ4b250azYwcWhhNyJ9.Kwkj45hngQLLJG9-mAi20A";
let MB_OFF = false;   // set if Mapbox refuses the token (wrong site, bad token): the free servers carry on alone
// ---------- Mapbox maps (the default): a Mapbox map is drawn under the regular map, which stays on top for pins, route lines
// and the crew dots and still handles every touch; the Mapbox map follows it. One Mapbox "map load" per app opening.
// Drive mode switches it to Mapbox's navigation style (day / night, live traffic on the roads). The Esri maps stay as options.
const GL = {map: null, div: null, loading: null, layer: null, style: "", ok: false};
const GLBase = L.Layer.extend({
  initialize(style){ this.mbStyle = style; },
  onAdd(){ GL.layer = this; glShow(); },
  onRemove(){ if (GL.layer === this){ GL.layer = null; glHide(); } }
});
const mbStreets = new GLBase("mapbox://styles/mapbox/streets-v12"), mbSat = new GLBase("mapbox://styles/mapbox/satellite-streets-v12");
const baseKey = "routemaps:base3";   // new key: everyone starts on the Mapbox map once
const bases = {"Mapbox": mbStreets, "Mapbox satellite": mbSat, "Map (Esri)": street, "Satellite (Esri)": sat, "Satellite + labels (Esri)": satLabels, "OpenStreetMap": osm};
(bases[lsGet(baseKey)] || (MAPBOX_TOKEN ? mbStreets : street)).addTo(map);
L.control.layers(bases, null, {position: "topright"}).addTo(map);
map.on("baselayerchange", e => { if (!GL.falling) lsSet(baseKey, e.name); });
const glNight = () => { const h = new Date().getHours(); return h >= 17 || h < 7; };
const glWantStyle = () => !GL.layer ? "" : (document.body.classList.contains("navmode") && lsGet("routemaps:navgl") === true)
  ? "mapbox://styles/mapbox/" + (glNight() ? "navigation-night-v1" : "navigation-day-v1") : GL.layer.mbStyle;
function glLoad(){
  if (window.mapboxgl) return Promise.resolve();
  if (GL.loading) return GL.loading;
  GL.loading = new Promise((res, rej) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://api.mapbox.com/mapbox-gl-js/v3.9.4/mapbox-gl.css"; document.head.appendChild(css);
    const js = document.createElement("script"); js.src = "https://api.mapbox.com/mapbox-gl-js/v3.9.4/mapbox-gl-csp.js"; js.onload = res; js.onerror = () => { GL.loading = null; rej(new Error("load")); };
    document.head.appendChild(js); });
  return GL.loading;
}
// Mapbox can't be used (offline, old phone, token refused): fall back to the Esri map
function glFallback(){ const l = GL.layer; if (!l) return; GL.falling = true; map.removeLayer(l); if (!map.hasLayer(street)) street.addTo(map); GL.falling = false;
  toast("Showing the regular map (Mapbox map unavailable" + (GL.lastErr ? ": " + GL.lastErr : "") + ")", 6000); }
async function glShow(){
  if (!MAPBOX_TOKEN || GL.off) return setTimeout(glFallback, 0);
  try { await glLoad(); } catch(e){ return glFallback(); }
  if (!GL.layer) return;
  if (mapboxgl.supported && !mapboxgl.supported()) return glFallback();
  mapboxgl.accessToken = MAPBOX_TOKEN;
  // the map's background worker is loaded from this site, so its tile requests carry the site's address and the locked token is accepted
  if (!GL.worker){ GL.worker = true; mapboxgl.workerUrl = new URL("mapbox-gl-csp-worker.js?v=3.9.4", location.href).href; }
  const st = glWantStyle(), c = map.getCenter();
  if (!GL.map){
    const d = document.createElement("div"); d.id = "glMap";
    d.style.cssText = "position:absolute;inset:0;z-index:1;pointer-events:none";
    map.getContainer().prepend(d); GL.div = d; GL.style = st;
    try { GL.map = new mapboxgl.Map({container: d, style: st, interactive: false, center: [c.lng, c.lat], zoom: map.getZoom() - 1,
      bearing: map.getBearing ? -map.getBearing() : 0, fadeDuration: 0, attributionControl: true, performanceMetricsCollection: false}); }
    catch(e){ d.remove(); GL.map = null; return glFallback(); }
    // "Working" = the style arrived and at least one map tile was drawn. (Mapbox's "load" waits for every tile on screen,
    // which never happens while Drive mode keeps the map moving, so it isn't used.)
    GL.map.on("style.load", () => { GL.styled = true; });
    GL.map.on("data", e => { if (e.dataType === "source" && e.tile) GL.ok = true; });
    GL.map.on("error", e => { const er = e && e.error, code = er && (er.status || 0), url = String(er && er.url || "");
      GL.lastErr = (code || "") + " " + (url.split("?")[0].replace(/^https:\/\/[^/]+/, "") || String(er && er.message || "").slice(0, 60));
      // only give up if the map itself is refused (its style) or nothing has drawn yet; one bad tile or a refused
      // traffic / usage-report request leaves the rest of the map working
      if ((code === 401 || code === 403) && (!GL.ok || /\/styles\/v1\/[^/]+\/[^/]+$/.test(url.split("?")[0]))){ GL.off = true; glFallback(); } });
    // nothing drawn after 15 s (no signal, blocked): use the regular map
    setTimeout(() => { if (!GL.ok && GL.layer){ GL.lastErr = GL.lastErr || (GL.styled ? "no tiles in 15 s" : "style not loaded in 15 s"); glFallback(); } }, 15000);
  } else { GL.div.style.display = ""; glRestyle(); GL.map.resize(); }
  document.body.classList.add("glbase"); glSync();
}
function glHide(){ if (GL.div) GL.div.style.display = "none"; document.body.classList.remove("glbase"); }
function glRestyle(){ const st = glWantStyle(); if (GL.map && st && GL.style !== st){ GL.style = st; GL.map.setStyle(st); } glToggleBtn(); }
// Draw the Mapbox map in the same frame as the regular map moves (otherwise it trails one frame behind and looks shaky)
// A pinch can move the map several times between two screen frames: draw at most once per frame (the first time, so it
// matches what's on screen), and once more at the end of the frame for the last position.
function glRedraw(){
  const m = GL.map; if (GL.noSync || !m || !m.style || typeof m._render !== "function") return;
  const now = performance.now();
  if (now - (GL.lastDraw || 0) < 12){ if (!GL.trail){ GL.trail = requestAnimationFrame(() => { GL.trail = 0; glRedraw(); }); } return; }
  GL.lastDraw = now;
  try { if (m._frame){ m._frame.cancel(); m._frame = null; } m._render(); } catch(e){ GL.noSync = true; }
}
function glSync(){
  if (!GL.layer || !GL.map || GL.anim) return;
  const c = map.getCenter();
  GL.map.jumpTo({center: [c.lng, c.lat], zoom: map.getZoom() - 1, bearing: map.getBearing ? -map.getBearing() : 0});
  glRedraw();
}
map.on("move zoom rotate viewreset", glSync);
// Two-finger rotate (Menu switch, off unless turned on on this phone; pinch zoom is smoother without it)
function applyRotate(){
  try { if (uiPref("rot")) map.touchRotate.enable(); else { map.touchRotate.disable(); if (map.getBearing && map.getBearing()) map.setBearing(0); } } catch(e){}
}
applyRotate();
// Zoom animations (+/−, double-tap, mouse wheel, end of a pinch): the regular map scales around one fixed point over 0.25 s
// with its own easing curve. The Mapbox map does exactly the same, around the same point, so the two stay glued together.
const zEase = (() => { const x1 = 0, y1 = 0, x2 = .25, y2 = 1;        // CSS cubic-bezier(0,0,.25,1), Leaflet's zoom curve
  const B = (t, a, b) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
  return x => { let lo = 0, hi = 1, t = x; for (let i = 0; i < 18; i++){ t = (lo + hi) / 2; if (B(t, x1, x2) < x) lo = t; else hi = t; } return B(t, y1, y2); }; })();
map.on("zoomanim", e => {
  if (!GL.layer || !GL.map) return;
  const z0 = map.getZoom(), k = Math.pow(2, e.zoom - z0), c0 = map.project(map.getCenter(), z0), c1 = map.project(e.center, z0);
  const opts = {zoom: e.zoom - 1, duration: 250, easing: zEase};
  if (Math.abs(k - 1) > 1e-6){ const fp = map.unproject(c1.multiplyBy(k).subtract(c0).divideBy(k - 1), z0); opts.around = [fp.lng, fp.lat]; }
  else opts.center = [e.center.lng, e.center.lat];
  GL.anim = true; clearTimeout(GL.animT);
  GL.map.easeTo(opts);
  GL.animT = setTimeout(() => { GL.anim = false; glSync(); }, 270);
});
map.on("resize", () => { if (GL.layer && GL.map){ GL.map.resize(); glSync(); } });
// Drive mode: a button to switch between Mapbox's driving map and the normal map
function glToggleBtn(){
  let b = document.getElementById("glToggle");
  if (!b){ b = document.createElement("button"); b.id = "glToggle"; b.type = "button"; document.body.appendChild(b);
    b.onclick = () => { lsSet("routemaps:navgl", lsGet("routemaps:navgl") !== true); glRestyle(); }; }
  const drv = lsGet("routemaps:navgl") === true;
  b.textContent = drv ? "🗺 Normal map" : "🧭 Driving map";
  b.style.display = GL.layer ? "" : "none";
}
// keep the Mapbox logo / credit above Drive mode's bottom card, and the switch under the top banner
setInterval(() => { if (!document.body.classList.contains("navmode")) return;
  const nb = $("#navBot"), nt = $("#navTop");
  if (nb) document.body.style.setProperty("--nbh", (nb.offsetHeight + 14) + "px");
  if (nt) document.body.style.setProperty("--nth", nt.offsetHeight + "px"); }, 1000);
L.control.scale({imperial: false}).addTo(map);
const layer = L.layerGroup().addTo(map);
const markers = {};
map.on("moveend", () => { const c = map.getCenter(); S.view = {lat: +c.lat.toFixed(5), lng: +c.lng.toFixed(5), z: map.getZoom()}; if (!isDispLike()) lsSet("routemaps:" + S.id, S); });

function pinIcon(color, label, dim){
  return L.divIcon({className: "", iconSize: [28,28], iconAnchor: [14,28], popupAnchor: [0,-26],
    html: `<div class="pin${dim?" dim":""}" style="background:${color}"><span>${label}</span></div>`});
}
function aerialUrl(p, w=600, h=340, halfWidthM=90){
  const halfH = halfWidthM * h / w;
  const dLat = halfH / 111320, dLng = halfWidthM / (111320 * Math.cos(p.lat * Math.PI / 180));
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${(p.lng-dLng).toFixed(6)},${(p.lat-dLat).toFixed(6)},${(p.lng+dLng).toFixed(6)},${(p.lat+dLat).toFixed(6)}&bboxSR=4326&imageSR=3857&size=${w},${h}&format=jpg&f=image`;
}
const streetEmbed = p => `https://maps.google.com/maps?layer=c&cbll=${p.lat},${p.lng}&cbp=12,0,0,0,0&output=svembed`;
const streetLink = p => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lng}`;
function popupHtml(l, p, i){
  const dir = hasLoc(p) ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : "";
  const photo = hasLoc(p) ? `<div class="photo" data-photo="${p.id}">
      <div class="photo-tabs"><button class="on" data-ptab="street">Street View</button><button data-ptab="aerial">Aerial</button></div>
      <div class="photo-body"><div class="msg">Loading Street View…</div></div>
    </div>` : "";
  const isD = getDone(l).has(stopNum(p, i));
  const acts = `<div class="pop-acts">${driveBtn(p, "🚗 Drive here")}${timerBtnHtml(l, stopNum(p, i), `type="button" class="pa-timer" data-ptimer="${p.id}"`)}${isD && isDispLike() ? `<button type="button" class="pa-done on" data-pdone="${p.id}">✓ Recorded · undo</button>` : ""}${logUrl() ? `<button type="button" class="pa-photo" data-pphoto="${p.id}">📷 Photo</button>` : ""}</div>`;
  return `<div class="pop">${acts}${photo}<b>${stopNum(p, i)}. ${esc(p.name || "Untitled")}</b>${p.address ? `<small>${esc(p.address)}</small>` : ""}
    <small>${esc(l.name)}</small>${isDispLike() ? scopeHtml(p) : ""}${sbHtml(p)}${wdHtml(l, stopNum(p, i), p)}${smChip(p)}
    <div class="links"><a href="#" data-edit="${p.id}">Edit</a>${dir ? `<a href="${dir}" target="_blank" rel="noopener">Directions</a><a href="${streetLink(p)}" target="_blank" rel="noopener">Street View ↗</a>` : ""}</div></div>`;
}
// Done / Photo buttons in map popups and the list (one handler, works after any re-render)
document.addEventListener("click", ev => {
  const pd = ev.target.closest && ev.target.closest("[data-pdone]");
  if (pd){ ev.preventDefault(); ev.stopPropagation(); const f = findPlace(pd.dataset.pdone); if (!f) return;
    if (!getDone(f.list).has(stopNum(f.place, f.index))) return;   // only "undo" lives here; recording starts with ▶ Start service
    completeStop(f.list, f.place, f.index, on => {
      if (!on) pd.remove();
      renderSide(); toast(on ? "Stop " + stopNum(f.place, f.index) + " done ✓" : "Marked not done"); }); return; }
  const pt = ev.target.closest && ev.target.closest("[data-ptimer]");
  if (pt){ ev.preventDefault(); ev.stopPropagation(); const f = findPlace(pt.dataset.ptimer); if (!f) return;
    const num = stopNum(f.place, f.index);
    if (!noSvcTimer() && !timerGet(f.list, num)){ timerStart(f.list, num); pt.outerHTML = timerBtnHtml(f.list, num, `type="button" class="pa-timer" data-ptimer="${f.place.id}"`); toast("⏱ Service started at stop " + num); return; }
    const places = f.list.places.filter((q, k) => stopNum(q, k) === num);
    doneForm(f.list, places.length ? places : [f.place], num, det => { markDone(f.list, f.place, f.index, true, det); renderSide();
      document.querySelectorAll(`[data-ptimer="${f.place.id}"]`).forEach(b => b.outerHTML = timerBtnHtml(f.list, num, `type="button" class="pa-timer" data-ptimer="${f.place.id}"`));
      const pt2 = document.querySelector(`[data-ptimer="${f.place.id}"]`);
      if (pt2 && isDispLike() && !document.querySelector(`[data-pdone="${f.place.id}"]`)) pt2.insertAdjacentHTML("afterend", `<button type="button" class="pa-done on" data-pdone="${f.place.id}">✓ Recorded · undo</button>`); });
    return; }
  const pp = ev.target.closest && ev.target.closest("[data-pphoto]");
  if (pp){ ev.preventDefault(); ev.stopPropagation(); const f = findPlace(pp.dataset.pphoto); if (f) takePhoto(f.list, f.place, stopNum(f.place, f.index)); }
}, true);
function bindPhoto(el){
  const box = el.querySelector("[data-photo]"); if (!box) return;
  const f = findPlace(box.dataset.photo); if (!f) return; const p = f.place;
  const body = box.querySelector(".photo-body");
  const show = tab => {
    box.querySelectorAll("[data-ptab]").forEach(b => b.classList.toggle("on", b.dataset.ptab === tab));
    if (tab === "aerial"){
      body.innerHTML = `<div class="msg">Loading photo…</div><img alt="Aerial photo" src="${aerialUrl(p)}"><span class="dot"></span>`;
      const img = body.querySelector("img");
      img.onload = () => body.querySelector(".msg").style.display = "none";
      img.onerror = () => { img.style.display = "none"; body.querySelector(".msg").textContent = "No aerial photo available here"; };
      img.onclick = () => bigPhoto(p);
    } else {
      body.innerHTML = `<div class="msg">Loading Street View…<br><a href="${streetLink(p)}" target="_blank" rel="noopener">Open in Google Maps ↗</a></div><iframe src="${streetEmbed(p)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen title="Street View"></iframe>`;
    }
  };
  box.querySelectorAll("[data-ptab]").forEach(b => b.onclick = ev => { ev.stopPropagation(); show(b.dataset.ptab); });
  show("street");
}
function showSiteMap(p){
  const src = SM[p.smimg]; if (!src) return;
  const d = $("#dlg");
  $("#dlgBody").innerHTML = `<h3 style="margin-bottom:6px">📄 Site map · ${esc(p.name)}</h3>
    <div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:8px">
      <button class="btn" id="smFit">Fit</button><button class="btn" id="smZoom">Zoom in</button>
      <button class="btn" id="smSave">⬇ Save image</button>
      ${p.sitemap ? `<a class="btn" href="${esc(p.sitemap)}" target="_blank" rel="noopener">PDF (office network)</a>` : ""}
    </div>
    <div id="smBox" style="max-height:72vh;overflow:auto;border:1px solid var(--line);border-radius:10px;background:#fafafa;-webkit-overflow-scrolling:touch">
      <img id="smImg" src="${src}" alt="Site map for ${esc(p.name)}" style="display:block;width:100%;height:auto;cursor:zoom-in"></div>
    <footer><button class="btn primary" id="smClose">Close</button></footer>`;
  d.style.maxWidth = "min(980px,96vw)"; d.showModal();
  const img = $("#smImg"); let z = 1;
  const setZ = v => { z = v; img.style.width = (100 * z) + "%"; img.style.cursor = z > 1 ? "zoom-out" : "zoom-in"; };
  $("#smFit").onclick = () => setZ(1); $("#smZoom").onclick = () => setZ(Math.min(z + 1, 4));
  img.onclick = () => setZ(z > 1 ? 1 : 2.5);
  $("#smSave").onclick = () => { const a = document.createElement("a"); a.href = src; a.download = "Site map - " + slug(p.name) + ".jpg"; document.body.appendChild(a); a.click(); a.remove(); };
  $("#smClose").onclick = () => d.close();
  d.addEventListener("close", () => { d.style.maxWidth = ""; }, {once: true});
}
document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("[data-sm]"); if (!a) return;
  e.preventDefault(); e.stopPropagation(); const f = findPlace(a.dataset.sm); if (f) showSiteMap(f.place); }, true);
function bigPhoto(p){
  $("#dlgBody").innerHTML = `<div class="photo-big" style="position:relative"><img alt="Aerial photo" src="${aerialUrl(p, 1200, 700, 140)}"><span style="position:absolute;left:50%;top:50%;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#ea4335;border:2px solid #fff;box-shadow:0 0 0 1px #0006"></span></div>
    <p style="margin:8px 0 0"><b>${esc(p.name)}</b>${p.address ? " · " + esc(p.address) : ""}</p>
    <footer><a class="btn" href="${streetLink(p)}" target="_blank" rel="noopener">Street View ↗</a><button class="btn" id="bpClose">Close</button></footer>`;
  $("#dlg").showModal(); $("#bpClose").onclick = () => $("#dlg").close();
}
function renderMap(){
  layer.clearLayers(); for (const k in markers) delete markers[k];
  S.lists.forEach(l => {
    if (ui.openList ? ui.openList !== l.id : !l.visible) return;
    const dim = ui.openList && ui.openList !== l.id;
    const pts = [];
    l.places.forEach((p, i) => {
      if (!hasLoc(p)) return;
      pts.push([p.lat, p.lng]);
      const editable = ui.openList === l.id;
      const m = L.marker([p.lat, p.lng], {icon: pinIcon(l.color, stopNum(p, i), dim), draggable: editable && ADMIN, zIndexOffset: dim ? 0 : 1000})
        .bindPopup(() => popupHtml(l, p, i), {minWidth: 260, maxWidth: 320, autoPan: false, className: "placepop"});
      m.on("click", () => { ui.selPlace = p.id; if (ui.openList !== l.id){ ui.openList = l.id; render({keepMap:false, noFit:true}); setTimeout(() => markers[p.id] && markers[p.id].openPopup(), 50);} else renderSide(); scrollToPlace(p.id); });
      m.on("dragend", e => { const ll = e.target.getLatLng(); commit(() => { p.lat = +ll.lat.toFixed(6); p.lng = +ll.lng.toFixed(6); }, {noFit: true}); notePinFix(p); toast(isDispLike() ? "Pin moved. Tap ⬆ Publish to site so drivers get it." : "Pin moved"); });
      m.addTo(layer); markers[p.id] = m;
    });
    if (S.showLines && pts.length > 1) L.polyline(pts, {color: l.color, weight: 3, opacity: dim ? .35 : .8, dashArray: "6 6"}).addTo(layer);
  });
}
// A property pop-up opens in the middle of the map and always fits: it gets the map's height minus a margin (scrolling
// inside if it's longer), the map buttons hide while it's open, and the map moves so the whole pop-up is in view.
function fitPopup(pp){
  const el = pp.getElement(), ll = pp.getLatLng(); if (!el || !ll || !map.hasLayer(pp)) return;
  const sz = map.getSize(), tip = 20, room = Math.max(160, sz.y - 24 - tip);   // tip = the little pointer under the pop-up
  const body = el.querySelector(".leaflet-popup-content");
  if (body){ body.style.maxHeight = (room - 16) + "px"; body.style.overflowY = "auto";
    const over = el.offsetHeight - (sz.y - 16 - tip); if (over > 0) body.style.maxHeight = Math.max(120, room - 16 - over) + "px"; }   // allow for the pop-up's own frame
  // measure where the pop-up really is on screen and move the map so its middle is the map's middle
  const r = el.getBoundingClientRect(), m = map.getContainer().getBoundingClientRect();
  const dx = (r.left + r.right) / 2 - (m.left + m.right) / 2, dy = (r.top + r.bottom) / 2 - (m.top + m.bottom) / 2;
  if (Math.abs(dx) > 2 || Math.abs(dy) > 2) map.panBy([dx, dy], {animate: true, duration: .3});
}
map.on("popupopen", e => {
  if (e.popup.options.className === "placepop"){ document.body.classList.add("popopen");
    fitPopup(e.popup); setTimeout(() => fitPopup(e.popup), 350);   // again once photos / Street View have taken their space
    const imgs = e.popup.getElement().querySelectorAll("img"); imgs.forEach(im => im.addEventListener("load", () => fitPopup(e.popup), {once: true})); }
  bindPhoto(e.popup.getElement());
  L.DomEvent.disableClickPropagation(e.popup.getElement());
  const a = e.popup.getElement().querySelector("[data-edit]");
  if (a) a.addEventListener("click", ev => { ev.preventDefault(); const f = findPlace(a.dataset.edit); if (!f) return;
    ui.openList = f.list.id; ui.selPlace = ui.editPlace = f.place.id; map.closePopup(); render({noFit: true}); scrollToPlace(f.place.id); });
});
map.on("popupclose", () => document.body.classList.remove("popopen"));
function fitList(l){
  const pts = l.places.filter(hasLoc).map(p => [p.lat, p.lng]);
  if (pts.length === 1) map.setView(pts[0], Math.max(map.getZoom(), 16));
  else if (pts.length) map.fitBounds(pts, {padding: [40,40], maxZoom: 17});
}
function fitAll(){
  const pts = []; S.lists.forEach(l => l.visible && l.places.forEach(p => hasLoc(p) && pts.push([p.lat,p.lng])));
  if (pts.length) map.fitBounds(pts, {padding: [40,40], maxZoom: 16});
}

// ---------- pick-on-map mode ----------
function startPick(text, cb){ ui.pick = cb; $("#bannerText").textContent = text; document.body.classList.add("pickmode"); }
function endPick(){ ui.pick = null; document.body.classList.remove("pickmode"); }
$("#bannerCancel").onclick = endPick;
map.on("click", e => { if (!ui.pick) return; const cb = ui.pick; endPick(); cb(e.latlng); });

// ---------- geocoding (OpenStreetMap Nominatim, Photon fallback) ----------
function shortAddr(a, fallback){
  if (!a) return fallback || "";
  const line1 = [a.house_number, a.road || a.pedestrian || a.footway].filter(Boolean).join(" ");
  const city = a.city || a.town || a.village || a.suburb || a.municipality || "";
  return [line1, city].filter(Boolean).join(", ") || fallback || "";
}
async function geocode(q, limit=6){
  const b = map.getBounds();
  const vb = [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].map(n => n.toFixed(4)).join(",");
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=${limit}&viewbox=${vb}&q=${encodeURIComponent(q)}`, {headers: {"Accept-Language": "en"}});
    if (!r.ok) throw 0;
    const j = await r.json();
    return j.map(x => ({name: x.name || (x.display_name||"").split(",")[0], address: shortAddr(x.address, x.display_name), full: x.display_name, lat: +x.lat, lng: +x.lon}));
  } catch(e){
    const c = map.getCenter();
    const r = await fetch(`https://photon.komoot.io/api/?limit=${limit}&lat=${c.lat}&lon=${c.lng}&q=${encodeURIComponent(q)}`);
    const j = await r.json();
    return (j.features||[]).map(f => { const p = f.properties; const line1 = [p.housenumber, p.street].filter(Boolean).join(" ");
      return {name: p.name || line1, address: [line1, p.city].filter(Boolean).join(", "), full: [p.name, line1, p.city, p.state].filter(Boolean).join(", "), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0]}; });
  }
}
async function reverse(ll){
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${ll.lat}&lon=${ll.lng}`, {headers: {"Accept-Language": "en"}});
    const j = await r.json(); return shortAddr(j.address, j.display_name);
  } catch(e){ return ""; }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- sidebar ----------
let sortables = [];
// Layout follows the device: phones/tablets open in Mobile, computers in Desktop. A pick from the menu is kept on this device only.
function deviceLayout(){
  const small = Math.min(screen.width, screen.height) < 768;
  const touchOnly = matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
  const mobUA = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);   // iPadOS says "Mac"
  return small || touchOnly || mobUA ? "mobile" : "desktop";
}
function applyLayout(){
  const pick = lsGet("routemaps:layout"), mode = ["desktop", "mobile", "auto"].includes(pick) ? pick : deviceLayout();
  document.body.classList.toggle("lay-desktop", mode === "desktop");
  document.body.classList.toggle("lay-mobile", mode === "mobile");
  // On a phone, "Desktop" shows the full desktop page (like the browser's "Desktop site" option)
  const small = Math.min(screen.width, screen.height) < 900;
  $("#vp").setAttribute("content", mode === "desktop" && small ? "width=1280" : "width=device-width, initial-scale=1");
  document.querySelectorAll("[data-chk]").forEach(c => c.textContent = c.dataset.chk === mode ? "✓" : "");
  setTimeout(() => map.invalidateSize(), 50);
}
// Bigger buttons / high contrast: easier with gloves on and in the dark (saved on this phone)
// both are on unless someone turns them off on this phone
function uiPref(k){ const v = lsGet("routemaps:ui-" + k); return v === null || v === undefined ? k !== "ptr" : !!v; }   // the direction arrow starts off; two-finger rotate starts on
function applyUiPrefs(){
  const big = uiPref("big"), hc = uiPref("hc");
  document.body.classList.toggle("bigui", big); document.body.classList.toggle("hicon", hc);
  document.querySelectorAll("[data-uichk]").forEach(c => c.textContent = uiPref(c.dataset.uichk) ? "✓" : "");
  setTimeout(() => { try { map.invalidateSize(); } catch(e){} }, 50);
}
function render(opts={}){ renderSide(); renderMap(); $("#mapTitle").value = S.title; document.title = "East-West Services"; $("#lineToggle").checked = !!S.showLines; $("#undoBtn").disabled = !undoStack.length; }
function renderSide(){
  sortables.forEach(s => s.destroy()); sortables = [];
  const side = $("#side");
  const l = ui.openList && getList(ui.openList);
  if (!l){ ui.openList = null; side.innerHTML = listsView(); bindListsView(); }
  else { if (ui.focusPlace && !l.places.some(p => p.id === ui.focusPlace)) ui.focusPlace = null;
    side.innerHTML = detailView(l); bindDetailView(l); }
  side.classList.toggle("focusing", !!(l && ui.focusPlace));
  if (!l) ui.focusPlace = null;
  $("#undoBtn").disabled = !undoStack.length;
}
function listsView(){
  const total = S.lists.reduce((n,l) => n + l.places.length, 0);
  return `<div class="toolbar"><button class="btn primary" id="newList">＋ New list</button><button class="btn" id="fitAll">Show all</button></div>
  <div class="section-title">Lists · ${S.lists.length} · ${total} places</div>
  ${S.publishedAt ? `<div class="updated">🕒 Routes last updated ${fmtStamp(S.publishedAt)}</div>` : ""}
  ${ACCESS && ACCESS.role === "crew" ? `<div class="updated">👤 Signed in as <b>${esc(ACCESS.name)}</b>${ACCESS.offline ? " · offline, showing your saved runs" : ""}</div>` : ""}
  <div id="lists">${S.lists.map(l => `
    <div class="list-item" data-id="${l.id}">
      <span class="handle" title="Drag to reorder">⋮⋮</span>
      <input type="color" class="swatch" value="${l.color}" data-color="${l.id}" title="List colour">
      <div class="name" data-open="${l.id}"><b>${esc(l.name)}</b><small>${l.places.length} place${l.places.length===1?"":"s"}${l.visible?"":" · hidden"}</small></div>
      <button class="icon" data-vis="${l.id}" title="${l.visible?"Hide":"Show"} on map">${l.visible?"👁":"🚫"}</button>
      <button class="icon" data-open="${l.id}" title="Open">›</button>
    </div>`).join("")}</div>
  ${S.lists.length ? "" : `<div class="hint">${ACCESS && ACCESS.role === "crew" ? "No runs are assigned to you yet. The office will add them, and they'll appear here automatically." : "No routes here yet. Open a 📱 route link that was sent to you, or use File → Import."}</div>`}
  <div class="hint edit-hint" style="margin-top:12px">Drag ⋮⋮ to reorder. Editing a place never changes its position.</div><div class="hint view-only" style="margin-top:12px">👀 View only. Tap a route to see its stops, drive it or share it.</div>`;
}
function bindListsView(){
  if (window.__SECTION === "commercial"){ let g = null;
    $("#lists").querySelectorAll(".list-item").forEach(el => { const l = getList(el.dataset.id); if (!l) return;
      if (ADMIN){ const sm = el.querySelector(".name small"); if (sm) sm.insertAdjacentText("beforeend", " · 👤 " + (l.driver || "No driver yet")); } }); }
  $("#newList").onclick = () => { const id = uid(); commit(() => S.lists.push({id, name: "New list", color: COLORS[S.lists.length % COLORS.length], visible: true, places: []})); ui.openList = id; render(); const t = $(".detail-head input.title"); t && (t.focus(), t.select()); };
  $("#fitAll").onclick = fitAll;
  $("#side").querySelectorAll("[data-open]").forEach(el => el.onclick = () => { ui.openList = el.dataset.open; ui.selPlace = ui.editPlace = null; ui.results = null; render(); fitList(getList(ui.openList)); });
  $("#side").querySelectorAll("[data-vis]").forEach(el => el.onclick = () => commit(() => { const l = getList(el.dataset.vis); l.visible = !l.visible; }, {view: true}));
  $("#side").querySelectorAll("[data-color]").forEach(el => el.onchange = () => commit(() => { getList(el.dataset.color).color = el.value; }));
  sortables.push(Sortable.create($("#lists"), {disabled: !ADMIN || isDispLike(), handle: ".handle", animation: 150, onEnd: e => { if (e.oldIndex === e.newIndex) return; commit(() => { const [x] = S.lists.splice(e.oldIndex, 1); S.lists.splice(e.newIndex, 0, x); }); }}));
}
function detailView(l){
  const others = S.lists.filter(x => x.id !== l.id);
  return `<div class="detail-head">
      <button class="icon" id="back" title="All lists">‹</button>
      <input type="color" class="swatch" id="lColor" value="${l.color}" title="List colour">
      <input class="title" id="lName" value="${esc(l.name)}" aria-label="List name" ${ADMIN ? "" : "readonly"}>
    </div>
    <form class="search" id="searchForm"><input id="q" placeholder="Search an address or place, press Enter" autocomplete="off" value="${esc(ui.q||"")}">
      ${ui.results ? `<div class="results">${ui.results.length ? ui.results.map((r,i) => `<div data-res="${i}"><b>${esc(r.name)}</b><small>${esc(r.full)}</small></div>`).join("") : `<div style="cursor:default"><small>No matches. Try adding the city, or drop a pin instead.</small></div>`}</div>` : ""}
    </form>
    <div class="toolbar">
      <button class="btn primary" id="drive">🚗 Drive</button>
      <button class="btn" id="dropPin">📍 Drop pin</button>
      ${ADMIN ? `<div class="menu" id="listMenu"><button class="btn" id="listMenuBtn">More ▾</button>
        <div class="menu-pop">
          <button data-lact="dup">Duplicate list</button>
          <button data-lact="reverse">Reverse order</button>
          <button data-lact="offline">⬇ Save map for offline</button>
          <button data-lact="resetdone">Clear ✓ Done marks</button>
          <button data-lact="csv">Export this list (CSV)</button>
          <button data-lact="kml">Export this list (KML)</button>
          <hr><button data-lact="del" style="color:var(--danger)">Delete list</button>
        </div></div>` : ""}
    </div>
    <div class="section-title">${l.places.length} place${l.places.length===1?"":"s"} · in your order</div>
    <div id="runTime"></div>
    <div class="focusbar"><button type="button" id="focusBack">‹ Back to list</button></div>
    <div id="places">${(() => { const fi = ui.focusPlace ? l.places.findIndex(p => p.id === ui.focusPlace) : -1;
      return fi >= 0 ? placeCard(l, l.places[fi], fi, others) : l.places.map((p,i) => placeCard(l,p,i,others)).join(""); })()}</div>
    ${l.places.length ? `<div class="hint edit-hint">Drag ⋮⋮ (or use ▲▼) to change order. Drag a pin on the map to move it.</div>` : `<div class="hint">Search above or drop a pin to add the first place.</div>`}`;
}
// 🚗 starts the app's own Drive (turn-by-turn) from where the phone is now to this property
const driveBtn = (p, label) => hasLoc(p) ? `<button type="button" class="drivebtn" data-drive="${p.id}" title="Drive here from where you are">${label || "<i>🚗</i>Drive"}</button>` : "";
// Tapping a property's 🚗 Drive opens the app's Drive mode heading to that property, and presses ▶ Start service for it
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest(".drivebtn[data-drive]"); if (!a) return;
  e.preventDefault(); e.stopPropagation(); unlockSpeech();
  const f = findPlace(a.dataset.drive); if (!f) return;
  const num = stopNum(f.place, f.index);
  if (logUrl() && !VIEW_ONLY && !noSvcTimer() && !getDone(f.list).has(num) && !timerGet(f.list, num)){ timerStart(f.list, num); toast("⏱ Service started at stop " + num); }
  try { map.closePopup(); } catch(err){}
  if (NAV.on && NAV.list && NAV.list.id === f.list.id){                       // already driving this run: head to this stop instead
    const i = navStops(f.list).findIndex(st => st.target && st.places.some(p => p.id === f.place.id));
    if (i >= 0){ NAV.idx = i; NAV.arrivedAt = null; NAV.route = null; drawNav(); navUI("Getting directions…"); fetchRoute(); }
    return;
  }
  if (NAV.on) stopNav();
  ui.selPlace = f.place.id; driveRun(f.list);
}, true);
// Scope of work as a bullet list: the database writes tasks as one line split by ";" "," or "+", with "Notes:" at the end
function scopeHtml(p, cls){
  const t = String(noteOf(p) || "").trim(); if (!t) return "";
  let head = "", body = t;
  const m = /^#\s*\d+\s*(.*?)\s*-\s+([\s\S]*)$/.exec(t);
  if (m){ head = (m[1] || "").trim(); body = (m[2] || "").trim(); }
  else body = t.replace(/^#\s*\d+\s*-?\s*/, "");
  let notes = ""; const ni = body.search(/\bNotes?:/i);
  if (ni >= 0){ notes = body.slice(ni).replace(/^Notes?:\s*/i, "").trim(); body = body.slice(0, ni).trim(); }
  const items = body.split(/\s*(?:;|\+|,(?![^()]*\)))\s*/).map(x => x.replace(/^[-•.\s]+|[.\s]+$/g, "")).filter(Boolean);
  return `<div class="${cls || "note"} scope">${head ? `<div class="scope-head">${esc(head)}</div>` : ""}${items.length ? `<ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>`;
}
// Salt boxes on the property (from the snow database, read-only)
const sbLine = p => p.sb == null || p.sb === "" ? "" : `<div class="sbline"><span class="saltico"></span>Salt Box Count: <b>${+p.sb || 0}</b></div>`;
// The "Notes:" part of the snow database's Tasks/Notes, kept behind a 📝 Notes button under the salt box count
function notesOf(p){
  const t = String(noteOf(p) || ""), i = t.search(/\bNotes?:/i);
  return i < 0 ? "" : t.slice(i).replace(/^Notes?:\s*/i, "").trim();
}
const OPEN_NOTES = new Set();
const notesBtn = p => { const n = notesOf(p); if (!n) return "";
  return `<div class="notesw${OPEN_NOTES.has(p.id) ? " open" : ""}" data-nw="${esc(p.id)}"><button type="button" class="notesbtn" data-nbtn="${esc(p.id)}">📝 Notes <span class="ncaret">▾</span></button><div class="notes-txt">${esc(n)}</div></div>`; };
const sbHtml = p => sbLine(p) + notesBtn(p);
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-nbtn]"); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const id = b.dataset.nbtn, on = !OPEN_NOTES.has(id); on ? OPEN_NOTES.add(id) : OPEN_NOTES.delete(id);
  document.querySelectorAll(`[data-nw="${CSS.escape(id)}"]`).forEach(w => w.classList.toggle("open", on));
}, true);
function placeCard(l,p,i,others){
  const editing = ui.editPlace === p.id, isDone = getDone(l).has(stopNum(p, i));
  return `<div class="place${ui.selPlace===p.id?" sel":""}${isDone?" done":""}" data-id="${p.id}" id="pl-${p.id}">
    <div class="place-head">
      <span class="handle" title="Drag to reorder">⋮⋮</span>
      <span class="num" style="background:${l.color}">${stopNum(p, i)}</span>
      <div class="place-body" data-go="${p.id}"><b>${esc(p.name || "Untitled")}</b>${p.address && editing ? `<small>${esc(p.address)}</small>` : ""}
        ${noteOf(p) && !editing && isDispLike() ? scopeHtml(p) : ""}${!editing ? sbHtml(p) + wdHtml(l, stopNum(p, i), p) : ""}${hasLoc(p) ? "" : `<div class="warn">⚠ No location yet: Edit → Set on map</div>`}${!editing ? smChip(p, `onclick="event.stopPropagation()"`) : ""}${isDone ? `<span class="donechip">✓ Done</span>` : ""}</div>
      <div class="place-actions">
        <div class="actcol">${driveBtn(p)}${(() => { const t0 = timerGet(l, stopNum(p, i));
          const num0 = stopNum(p, i);
          if (!isDispLike() && !t0 && stopAnyDone(l, num0)) return `<button class="donebtn playsub resv" data-resv="${esc(l.name)}" data-resvnum="${esc(num0)}" title="Reservice this property"><i>↻</i>Re-<br>Service</button>`;
          return isDone && !t0 && isDispLike() ? `<button class="donebtn on" data-done="${p.id}" title="Mark not done">✓ Done</button>`
            : t0 ? `<button class="donebtn run" data-done="${p.id}" title="Stop and record progress">■ <span data-tclock="${t0}">${fmtClock(Date.now() - t0)}</span></button>`
            : `<button class="donebtn playsub" data-done="${p.id}" title="Start service"><i>▶</i>${isDispLike() ? "Submit<br>Work" : "See<br>Scope"}</button>`; })()}${!isDispLike() && !isDone ? svcBtnHtml(l, stopNum(p, i), p.id) : ""}${logUrl() ? `<button class="photobtn" data-pphoto="${p.id}" title="Take or upload photos">📷</button>` : ""}${logUrl() && window.__SECTION === "disposal" ? wlBtnHtml(l, stopNum(p, i), `type="button" class="wlbtn" data-wl="${p.id}"`) : ""}</div>
      </div>
    </div>
    ${editing ? `<form class="edit" data-form="${p.id}">
      <label>Name<input name="name" value="${esc(p.name)}"></label>
      <label>Address<input name="address" value="${esc(p.address)}"></label>
      <label>Site map link<input name="sitemap" value="${esc(p.sitemap||"")}" placeholder="Paste a link to the site map (PDF or image)"></label>
      <label>Notes<textarea name="note" placeholder="e.g. Salt walkway + entrance, gate code…">${esc(noteOf(p))}</textarea></label>
      <label>Position in list<input name="pos" type="number" min="1" max="${l.places.length}" value="${i+1}"></label>
      ${others.length ? `<label>Move to list<select name="moveTo"><option value="">— keep in ${esc(l.name)} —</option>${others.map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join("")}</select></label>` : ""}
      <div class="row" style="flex-wrap:wrap">
        <button class="btn primary" type="submit">Save</button>
        <button class="btn" type="button" data-cancel>Cancel</button>
        <button class="btn" type="button" data-setloc="${p.id}">📍 Set on map</button>
        <div class="spacer"></div>
        <button class="btn danger" type="button" data-del="${p.id}">Delete</button>
      </div></form>` : ""}
  </div>`;
}
function scrollToPlace(id){ const el = document.getElementById("pl-" + id); el && el.scrollIntoView({block: "nearest", behavior: "smooth"}); }
function addPlace(l, data){
  const p = {id: uid(), name: data.name || "", address: data.address || "", note: data.note || "", lat: data.lat ?? null, lng: data.lng ?? null};
  commit(() => l.places.push(p)); ui.selPlace = p.id; renderSide(); scrollToPlace(p.id);
  if (hasLoc(p)) map.panTo([p.lat, p.lng]);
  return p;
}
function bindDetailView(l){
  const side = $("#side");
  $("#back").onclick = () => { ui.openList = null; ui.focusPlace = null; ui.selPlace = ui.editPlace = null; ui.results = null; ui.q = ""; render(); };
  $("#lName").onchange = e => commit(() => { l.name = e.target.value.trim() || "Untitled list"; }, {noFit: true});
  $("#lColor").onchange = e => commit(() => { l.color = e.target.value; });
  showRunTime(l);
  $("#drive").onclick = () => { unlockSpeech(); driveRun(l); };
  $("#dropPin").onclick = () => startPick("Click the map to add a place to “" + l.name + "”", async ll => {
    const p = addPlace(l, {name: "", lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6)});
    ui.editPlace = p.id; renderSide(); scrollToPlace(p.id);
    const addr = await reverse(ll);
    if (addr){ p.address = addr; if (!p.name) p.name = addr.split(",")[0]; save(); render({noFit: true}); }
  });
  $("#searchForm").onsubmit = async e => {
    e.preventDefault(); const q = $("#q").value.trim(); ui.q = q; if (!q){ ui.results = null; renderSide(); return; }
    toast("Searching…");
    try { ui.results = await geocode(q); } catch(err){ ui.results = []; toast("Search failed. Check your connection."); }
    renderSide(); const qi = $("#q"); qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length);
  };
  side.querySelectorAll("[data-res]").forEach(el => el.onclick = () => {
    const r = ui.results[+el.dataset.res]; ui.results = null; ui.q = "";
    addPlace(l, {name: r.name, address: r.address, lat: +r.lat.toFixed(6), lng: +r.lng.toFixed(6)});
    map.setView([r.lat, r.lng], Math.max(map.getZoom(), 16)); toast("Added to the bottom of " + l.name);
  });
  // list menu
  const lm = $("#listMenu"); if (lm) $("#listMenuBtn").onclick = ev => { ev.stopPropagation(); lm.classList.toggle("open"); };
  if (lm) lm.querySelectorAll("[data-lact]").forEach(b => b.onclick = () => { lm.classList.remove("open"); const a = b.dataset.lact;
    if (a === "dup"){ const c = JSON.parse(JSON.stringify(l)); c.id = uid(); c.name = l.name + " (copy)"; c.places.forEach(p => p.id = uid()); commit(() => S.lists.splice(S.lists.indexOf(l)+1, 0, c)); ui.openList = c.id; render(); }
    if (a === "reverse") commit(() => l.places.reverse(), {noFit: true});
    if (a === "offline") saveOffline(l);
    if (a === "resetdone"){ setDone(l, new Set()); renderSide(); toast("Done marks cleared"); }
    if (a === "csv") download(slug(l.name) + ".csv", toCSV([l]), "text/csv");
    if (a === "kml") download(slug(l.name) + ".kml", toKML([l]), "application/vnd.google-earth.kml+xml");
    if (a === "del"){ if (!confirm(`Delete “${l.name}” and its ${l.places.length} places? (You can Undo.)`)) return; commit(() => S.lists.splice(S.lists.indexOf(l), 1)); ui.openList = null; render(); toast("List deleted. Undo to restore."); }
  });
  // places
  const fb = $("#focusBack"); if (fb) fb.onclick = () => { const id = ui.focusPlace; ui.focusPlace = null; renderSide(); $("#side").scrollTop = 0; if (id) setTimeout(() => scrollToPlace(id), 30); };
  side.querySelectorAll("[data-go]").forEach(el => el.onclick = () => { const f = findPlace(el.dataset.go); ui.selPlace = f.place.id; ui.focusPlace = f.place.id; renderSide(); $("#side").scrollTop = 0;
    if (hasLoc(f.place)){ map.setView([f.place.lat, f.place.lng], Math.max(map.getZoom(), 17)); markers[f.place.id] && markers[f.place.id].openPopup(); } });
  side.querySelectorAll("[data-edit]").forEach(el => el.onclick = () => { ui.editPlace = ui.editPlace === el.dataset.edit ? null : el.dataset.edit; ui.selPlace = el.dataset.edit; renderSide(); scrollToPlace(el.dataset.edit); });
  const move = (id, d) => { const i = l.places.findIndex(p => p.id === id), j = i + d; if (j < 0 || j >= l.places.length) return; commit(() => { const [x] = l.places.splice(i,1); l.places.splice(j,0,x); }, {noFit: true}); };
  side.querySelectorAll("[data-done]").forEach(el => el.onclick = ev => { ev.stopPropagation(); const f = findPlace(el.dataset.done); if (!f) return;
    const num = stopNum(f.place, f.index);
    if (!noSvcTimer() && !getDone(f.list).has(num) && !timerGet(f.list, num)){ timerStart(f.list, num); renderSide(); toast("⏱ Service started at stop " + num); return; }
    completeStop(f.list, f.place, f.index, on => { renderSide(); toast(on ? "Stop " + num + " done ✓" : "Marked not done"); }); });
  side.querySelectorAll("[data-svc]").forEach(el => el.onclick = ev => { ev.stopPropagation(); const f = findPlace(el.dataset.svc); if (f) svcTap(f.list, stopNum(f.place, f.index), f.place, renderSide); });
  side.querySelectorAll("[data-up]").forEach(el => el.onclick = () => move(el.dataset.up, -1));
  side.querySelectorAll("[data-down]").forEach(el => el.onclick = () => move(el.dataset.down, 1));
  side.querySelectorAll("[data-form]").forEach(f => {
    const pid = f.dataset.form;
    f.onsubmit = e => { e.preventDefault(); const fd = new FormData(f);
      commit(() => { const i = l.places.findIndex(p => p.id === pid); const p = l.places[i];
        p.name = fd.get("name").trim(); p.address = fd.get("address").trim(); p.note = fd.get("note"); delete PRIV[p.id]; p.sitemap = (fd.get("sitemap") || "").trim();
        const to = fd.get("moveTo");
        if (to){ l.places.splice(i,1); getList(to).places.push(p); }
        else { const pos = Math.min(Math.max(parseInt(fd.get("pos"),10) || i+1, 1), l.places.length) - 1;
          if (pos !== i){ l.places.splice(i,1); l.places.splice(pos,0,p); } }
      }, {noFit: true});
      ui.editPlace = null; renderSide(); toast("Saved. Order unchanged unless you moved it."); };
    f.querySelector("[data-cancel]").onclick = () => { ui.editPlace = null; renderSide(); };
    f.querySelector("[data-del]").onclick = () => { commit(() => { const i = l.places.findIndex(p => p.id === pid); l.places.splice(i,1); }, {noFit: true}); ui.editPlace = null; renderSide(); toast("Place deleted. Undo to restore."); };
    f.querySelector("[data-setloc]").onclick = () => startPick("Click the map to set this place's location", ll => {
      commit(() => { const p = l.places.find(p => p.id === pid); p.lat = +ll.lat.toFixed(6); p.lng = +ll.lng.toFixed(6); }, {noFit: true}); notePinFix(l.places.find(p => p.id === pid)); });
  });
  sortables.push(Sortable.create($("#places"), {disabled: !ADMIN, handle: ".handle", animation: 150, onEnd: e => { if (e.oldIndex === e.newIndex) return;
    commit(() => { const [x] = l.places.splice(e.oldIndex,1); l.places.splice(e.newIndex,0,x); }, {noFit: true}); }}));
}

// ---------- Access codes: crew only ----------
// Public notes have lockbox/gate/alarm codes and phone numbers replaced with 🔒.
// The full notes live in routes-private.enc, encrypted with the crew password.
const SENS_RE = /\b(code|combo|lock ?box|key ?box|intercom|gate|passcode|password|pin|alarm)\b(\s*(?:for\s+gate\s*)?[:#-]?\s*)([A-Z]?\d[\d#]*(?:[\s,\/]+[A-Z]?\d[\d#]*)*)/gi;
const PHONE_RE = /\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g;
const CODEWORD_RE = /\b(code)(:?\s+)(?!for\b|left\b|in\b|to\b|on\b|is\b|at\b|the\b|box\b)([a-z]{3,})\b/gi;
function redact(t){ return String(t || "").replace(SENS_RE, (m, k, sep) => k + sep + "🔒").replace(PHONE_RE, "🔒 phone").replace(CODEWORD_RE, (m, k, sep) => k + sep + "🔒"); }
const CREW_SALT = "addcc14353cb7639", CREW_HASH = "b6be9e1ff0fa14a32173b79e33f19e1e2b9be1b679dde4df81f258445e551cd0";
let PRIV = {}, PRIV_LOADED = false;
let CREW_PW = "";
const noteOf = p => (p && PRIV[p.id]) || (p && p.note) || "";
async function pbkdf(pw, salt, use){
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({name: "PBKDF2", salt, iterations: 200000, hash: "SHA-256"}, base, {name: "AES-GCM", length: 256}, false, [use]);
}
async function encPack(obj, pw){
  const gz = new Uint8Array(await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, await pbkdf(pw, salt, "encrypt"), gz));
  const out = new Uint8Array(34 + ct.length); out.set(new TextEncoder().encode("RMENC1")); out.set(salt, 6); out.set(iv, 22); out.set(ct, 34); return out;
}
async function decPack(buf, pw){
  try {
    if (new TextDecoder().decode(buf.slice(0, 6)) !== "RMENC1") return null;
    const plain = await crypto.subtle.decrypt({name: "AES-GCM", iv: buf.slice(22, 34)}, await pbkdf(pw, buf.slice(6, 22), "decrypt"), buf.slice(34));
    return JSON.parse(await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  } catch(e){ return null; }
}
async function crewOk(pw){ try { return (await sha256hex(CREW_SALT + pw)) === CREW_HASH; } catch(e){ return false; } }
async function loadPriv(pw){
  if (!window.__FROM_SITE) { PRIV_LOADED = true; return true; }
  try {
    const r = await fetch("routes-private.enc", {cache: "no-cache"});
    if (r.status === 404){ PRIV_LOADED = true; return true; }
    if (!r.ok) return false;
    const o = await decPack(new Uint8Array(await r.arrayBuffer()), pw); if (!o) return false;
    PRIV = o; PRIV_LOADED = true; return true;
  } catch(e){ return false; }
}
function applyCrew(){ document.body.classList.toggle("crew", !!CREW_PW); }
function crewSignIn(then){
  $("#dlgBody").innerHTML = `<h3>🔓 Crew Sign-In</h3>
    <p>Shows lockbox, gate and alarm codes and contact numbers, and lets you log completed stops. Use the crew password from the office.</p>
    <form id="crForm"><input id="crPw" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Crew password" style="width:100%;box-sizing:border-box;font-size:17px;padding:11px 13px;border:1px solid var(--line);border-radius:10px">
    <p id="crErr" style="color:var(--danger);min-height:20px;margin:8px 0 0"></p>
    <footer><button class="btn" type="button" id="crCancel">Cancel</button><button class="btn primary" type="submit">Crew Sign-In</button></footer></form>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); $("#crPw").focus();
  $("#crCancel").onclick = () => d.close();
  $("#crForm").onsubmit = async e => {
    e.preventDefault(); const pw = $("#crPw").value;
    if (!(await crewOk(pw))){ $("#crErr").textContent = "Wrong password."; $("#crPw").select(); return; }
    if (!(await loadPriv(pw))){ $("#crErr").textContent = "Couldn't load the codes. Check your connection and try again."; return; }
    CREW_PW = pw; lsSet("routemaps:crew", pw); d.close(); applyCrew(); render({noFit: true}); flushLog();
    toast("Crew mode: codes are showing on this device.", 3000); then && then();
  };
}
function crewSignOut(){ CREW_PW = ""; PRIV = {}; PRIV_LOADED = false; try { localStorage.removeItem("routemaps:crew"); } catch(e){} applyCrew(); render({noFit: true}); toast("Signed out of crew mode."); }
async function initCrew(){
  if (ACCESS){ CREW_PW = ACCESS.logKey || ""; PRIV_LOADED = true; applyCrew(); flushLog(); startSession(); return; }
  const pw = lsGet("routemaps:crew"); if (!pw) return;
  if (!(await crewOk(pw))){ try { localStorage.removeItem("routemaps:crew"); } catch(e){} return; }
  CREW_PW = pw; applyCrew();
  if (await loadPriv(pw)) render({noFit: true});
}
// ---------- Crew session: truck & helpers at sign-in, GPS at sign-in/out, helper sign-out, a driver's helpers ----------
function startSession(){
  if (!ACCESS || ACCESS.role !== "crew") return;
  if (IS_HELPER){
    const dv = lsGet("routemaps:driver") || {}; lsSet("routemaps:driver", {...dv, name: ACCESS.name, truck: ACCESS.truck || dv.truck || "", helpers: []});
    const hb = document.createElement("button"); hb.className = "btn"; hb.id = "helperOut";
    hb.style.cssText = "background:#d93025;border-color:#d93025;color:#fff;font-weight:700";
    hb.textContent = "Sign out (helper)"; hb.title = "Signs this helper out";
    const hdr = $("header"); hdr.insertBefore(hb, hdr.querySelector(".spacer") || null);
    hb.onclick = () => { $("#dlgBody").innerHTML = `<h3>Sign out?</h3><p>${esc(ACCESS.name)} will be signed out on this phone. Your location is recorded in the log.</p>
      <footer><button class="btn" id="hoNo">Cancel</button><button class="btn danger" id="hoYes">Sign out</button></footer>`;
      const d = $("#dlg"); if (!d.open) d.showModal(); $("#hoNo").onclick = () => d.close(); $("#hoYes").onclick = () => { d.close(); signOutSite(false); }; };
    const banner = document.createElement("div");
    banner.style.cssText = "background:#e6f4ea;color:#137333;font-size:14px;text-align:center;padding:4px 8px;flex:1 1 100%";
    banner.textContent = (VIEW_ONLY ? "👀 View only · " : "") + "👷 Helper with " + ACCESS.driverName + (ACCESS.truck ? " · Truck " + ACCESS.truck : ""); hdr.appendChild(banner);
    if (VIEW_ONLY) document.body.classList.add("helperlook");   // view-only helper: no recording buttons
  }
  if (!ACCESS.fresh) return;
  try { const a = JSON.parse(localStorage.getItem("routemaps:access")); delete a.fresh; localStorage.setItem("routemaps:access", JSON.stringify(a)); } catch(e){}
  ACCESS.fresh = false;
  // where they signed in: shown as "Sign in: map" in the Map cell of each row they record
  // and a "Signed in" row on today's log, so the office sees them even before a shift or any work
  const signedIn = async () => { const g = await gpsNow(); if (g) lsSet("routemaps:signinPos", {lat: +g.lat.toFixed(6), lng: +g.lng.toFixed(6), t: Date.now()}); else localStorage.removeItem("routemaps:signinPos");
    logEvent("signin", null, null, "", "", {pos: g || undefined, noGps: !g}); };
  if (IS_HELPER) return signedIn();
  signedIn.skippable = true;
  askDriver(signedIn);                 // every sign-in: truck # and helpers (can skip), and where they signed in
}
// A driver's helpers: they sign in on their own phone with their own PIN and see the same runs.
// "Can record work" decides whether they may start/stop service and submit, or only look.
const permPill = on => on ? `<span style="color:#137333;font-weight:700">✍️ Can record work</span>` : `<span style="color:#5f6368;font-weight:700">👀 View only</span>`;
const permChoice = (name, on) => `<div style="display:grid;gap:6px;margin:4px 0 12px">
  <label style="display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:10px;padding:8px 10px;cursor:pointer"><input type="radio" name="${name}" value="no" ${on ? "" : "checked"} style="width:20px;height:20px;margin-top:2px"><span><b>👀 View only</b><small style="display:block;color:#6b7385">Sees the runs and what needs to be done. Can't record work.</small></span></label>
  <label style="display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:10px;padding:8px 10px;cursor:pointer"><input type="radio" name="${name}" value="yes" ${on ? "checked" : ""} style="width:20px;height:20px;margin-top:2px"><span><b>✍️ View &amp; record work</b><small style="display:block;color:#6b7385">Can start / stop service, take photos and submit progress.</small></span></label></div>`;
// One helper account inside 🚚 Truck & helpers: riding today?, PIN, permission, send sign-in
const helperCard = (h, i, today) => `<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
    <label style="display:flex;gap:10px;align-items:center;cursor:pointer;margin:0"><input type="checkbox" class="drToday" data-name="${esc(h.name)}" ${today ? "checked" : ""} style="width:22px;height:22px"><b>👷 ${esc(h.name)}</b></label>
    <span style="font:700 15px ui-monospace,Consolas,monospace;color:#174ea6;white-space:nowrap">PIN ${esc(h.pin)}</span></div>
  ${h.phone ? `<small style="color:#6b7385;display:block;margin:2px 0 0 32px">📱 ${esc(h.phone)}</small>` : ""}
  <label style="display:flex;gap:10px;align-items:center;margin:8px 0 8px 32px;cursor:pointer"><input type="checkbox" data-mhperm="${i}" ${h.canSubmit ? "checked" : ""} style="width:20px;height:20px"><span>Can record work <small style="color:#6b7385">(off = view only)</small></span></label>
  <button type="button" class="btn" data-mhsend="${i}" style="min-height:36px;margin-left:32px">📤 Send sign-in</button></div>`;
// Helpers must already be on the office's Others list (matched by phone number)
const helperErr = j => !j ? "Couldn't add the helper. Check your signal and try again." : j.error === "not in others" ? "Number not available. Try again."
  : j.error === "phone" ? "Type the helper's 10-digit phone number." : j.error === "already helper" ? "That person is already one of your helpers." : j.error === "helper elsewhere" ? "That person is already helping " + (j.driver || "another driver") + "." : "Couldn't add the helper. Check your signal and try again.";
function addMyHelper(back, onAdded){
  const fld = "width:100%;box-sizing:border-box;font-size:17px;padding:11px 13px;border:1px solid var(--line);border-radius:10px;margin:4px 0 12px";
  $("#dlgBody").innerHTML = `<h3>＋ Add helper</h3>
    <label style="font-weight:600">Helper's phone number</label><input id="mhPhone" type="tel" inputmode="tel" placeholder="e.g. 416 555 0123" style="${fld}">
    <label style="font-weight:600">Name <small style="font-weight:400;color:#6b7385">(optional)</small></label><input id="mhName" autocapitalize="words" style="${fld}">
    <label style="font-weight:600">What can they do?</label>${permChoice("mhPerm", false)}
    <p id="mhErr" style="color:var(--danger);min-height:20px;margin:0"></p>
    <footer><button class="btn" id="mhBack">Back</button><button class="btn primary" id="mhSave">Add &amp; get PIN</button></footer>`;
  $("#mhPhone").focus(); $("#mhBack").onclick = () => back();
  $("#mhSave").onclick = async () => {
    const name = $("#mhName").value.trim().replace(/\s+/g, " "), phone = $("#mhPhone").value.trim(), canSubmit = (document.querySelector('[name="mhPerm"]:checked') || {}).value === "yes";
    if (phone.replace(/\D/g, "").length < 10){ $("#mhPhone").focus(); return ($("#mhErr").textContent = "Type the helper's 10-digit phone number."); }
    $("#mhSave").disabled = true; $("#mhSave").textContent = "Adding…";
    let j; try { j = await window.__rmApi({action: "crew.addHelper", pin: ACCESS.pin, helper: {name, phone, canSubmit}}); } catch(e){}
    if (!j || !j.ok){ $("#mhSave").disabled = false; $("#mhSave").textContent = "Add & get PIN"; return ($("#mhErr").textContent = helperErr(j)); }
    onAdded && onAdded(j.helper);
    sendHelperPin(j.helper, ACCESS.name, back);
  };
}
// The message a helper gets: their PIN, in English or Spanish, by SMS / WhatsApp to their phone
// SMS goes out through the office's SMSText.php: Snow line for East-West Snow, Dispatch line for Disposal / Commercial
const smsLine = () => isDispLike() ? "Dispatch" : "Snow";
// 💬 SMS buttons: send from the office number through Plivo; if that can't happen, open the phone's messages app instead
async function officeSms(btn, phone, text, opts){
  opts = opts || {};
  const digits = String(phone || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const fallback = why => { if (why) toast(why + " Opening your messages app instead.", 4500);
    setTimeout(() => { location.href = "sms:" + (digits.length === 10 ? "+1" + digits : "") + "?&body=" + encodeURIComponent(text); }, why ? 900 : 0); };
  if (!ADMIN && !opts.helperId) return fallback("");
  if (digits.length !== 10) return toast("Add a 10-digit phone number first.", 3500);
  if (text.length > 1000) return fallback("That message is too long to send from the office number.");
  const label = btn && btn.textContent; if (btn){ btn.disabled = true; btn.textContent = "Sending…"; }
  let r = null; try { r = ADMIN ? await adminApi("sms.send", {to: [digits], text, app: smsLine()})
                            : await apiCall({action: "sms.helper", pin: ACCESS && ACCESS.pin, helperId: opts.helperId, text}, 30000); } catch(e){}
  if (btn){ btn.disabled = false; btn.textContent = label; }
  if (r && r.ok) return toast("💬 Text sent from the office number to " + (opts.name || phone), 3500);
  const err = r && (r.error || (r.results && r.results[0] && r.results[0].error));
  fallback("Couldn't send from the office number" + (err ? " (" + err + ")." : "."));
}
async function openSms(){
  if (!ADMIN) return;
  $("#dlgBody").innerHTML = `<h3>💬 Text crew</h3><p>Loading phone numbers…</p><footer><button class="btn" id="smClose">Close</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); $("#smClose").onclick = () => d.close();
  const [dj, gj] = await Promise.all([adminApi("drivers.list"), adminApi("guests.list")]); if (!d.open) return;
  if (!dj || !dj.ok){ $("#dlgBody").querySelector("p").textContent = "Couldn't load the crew: " + apiErr(dj); return; }
  const people = [];
  (dj.drivers || []).forEach(x => { people.push({kind: "Driver", name: x.name, phone: x.phone}); (x.helpers || []).forEach(h => people.push({kind: "Helper of " + x.name, name: h.name || "Helper", phone: h.phone})); });
  ((gj && gj.guests) || []).forEach(g => people.push({kind: "Other", name: g.name, phone: g.phone}));
  const ok = people.filter(p => String(p.phone || "").replace(/\D/g, "").length >= 10).sort((a, b) => a.name.localeCompare(b.name));
  const fld = "width:100%;box-sizing:border-box;font-size:16px;padding:9px 11px;border:1px solid var(--line);border-radius:10px";
  $("#dlgBody").innerHTML = `<h3>💬 Text crew</h3>
    <label style="font-weight:600">Send from</label>
    <select id="smFrom" style="${fld};margin:4px 0 10px"><option value="Snow">East-West Snow line</option><option value="Dispatch">East-West Dispatch line</option></select>
    <div class="row" style="justify-content:space-between;align-items:center"><b>To</b><span style="font-size:14px"><a href="#" id="smAllD">All drivers</a> · <a href="#" id="smAll">Everyone</a> · <a href="#" id="smNone">None</a></span></div>
    <input id="smQ" type="search" placeholder="🔍 Search" style="${fld};margin:6px 0">
    <div id="smList" style="max-height:34vh;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:4px 8px">${ok.map((p, i) => `<label data-q="${esc((p.name + " " + p.kind + " " + p.phone).toLowerCase())}" style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #f1f3f4">
      <input type="checkbox" data-smx="${i}"><span style="min-width:0"><b>${esc(p.name)}</b> <small style="color:#6b7385">${esc(p.kind)} · ${esc(p.phone)}</small></span></label>`).join("") || `<p style="color:#6b7385">No one has a phone number saved yet.</p>`}</div>
    <input id="smExtra" type="text" inputmode="tel" placeholder="Other numbers (optional, separate with commas)" style="${fld};margin:8px 0">
    <textarea id="smText" placeholder="Message" style="${fld};min-height:110px;font:15px/1.4 system-ui"></textarea>
    <label style="display:flex;gap:8px;align-items:center;margin:6px 0 2px;font-size:14px"><input type="checkbox" id="smHi" checked> Start each text with their first name ("Hi Jesse, …"), which helps texts get past spam filters</label>
    <small id="smCount" style="color:#6b7385"></small>
    <footer><button class="btn" id="smClose">Close</button><button class="btn primary" id="smGo" disabled>📲 Send</button></footer>`;
  $("#smFrom").value = smsLine();
  const boxes = () => [...$("#smList").querySelectorAll("[data-smx]")];
  const norm = x => String(x || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const people2 = () => { const t = boxes().filter(b => b.checked).map(b => ({phone: norm(ok[+b.dataset.smx].phone), name: ok[+b.dataset.smx].name}));
    String($("#smExtra").value || "").split(/[,;\n]+/).forEach(x => t.push({phone: norm(x), name: ""}));
    const seen = new Set(); return t.filter(x => x.phone.length === 10 && !seen.has(x.phone) && seen.add(x.phone)); };
  const targets = () => people2().map(x => x.phone);
  const first = n => String(n || "").trim().split(/\s+/)[0].replace(/[.,]+$/, "");
  const upd = () => { const n = targets().length, len = $("#smText").value.length;
    $("#smCount").textContent = `${n} recipient${n === 1 ? "" : "s"} · ${len} character${len === 1 ? "" : "s"}${len > 160 ? " (sent as " + Math.ceil(len / 153) + " texts)" : ""}`;
    if (!n || !$("#smText").value.trim()) $("#smCount").textContent += !n ? " · tick at least one person" : " · type a message to send";
    $("#smGo").disabled = !n || !$("#smText").value.trim(); };
  $("#dlgBody").addEventListener("input", upd); $("#dlgBody").addEventListener("change", upd); upd();
  $("#smQ").oninput = () => { const q = $("#smQ").value.trim().toLowerCase(); $("#smList").querySelectorAll("[data-q]").forEach(l => l.style.display = !q || l.dataset.q.includes(q) ? "" : "none"); };
  const setAll = f => e => { e.preventDefault(); boxes().forEach(b => b.checked = f(ok[+b.dataset.smx])); upd(); };
  $("#smAllD").onclick = setAll(p => p.kind === "Driver"); $("#smAll").onclick = setAll(() => true); $("#smNone").onclick = setAll(() => false);
  $("#smClose").onclick = () => d.close();
  $("#smGo").onclick = async () => {
    const list = people2(), text = $("#smText").value.trim(), hi = $("#smHi").checked, from = $("#smFrom").value; if (!list.length || !text) return;
    if (list.length > 1 && !confirm(`Send this text to ${list.length} people from the ${from} line?\n\nThey go out one at a time, a couple of seconds apart, so carriers don't block them as spam.`)) return;
    const go = $("#smGo"), bad = []; let sent = 0; go.disabled = true;
    for (let i = 0; i < list.length; i++){
      const p = list[i], f = hi && first(p.name), body = f ? `Hi ${f}, ${text}` : text;
      go.textContent = `Sending ${i + 1} of ${list.length}…`;
      let r = null; try { r = await adminApi("sms.send", {to: [p.phone], text: body, app: from}); } catch(e){}
      const res = r && r.results && r.results[0];
      if (r && r.ok) sent++; else bad.push((p.name || p.phone) + ((res && res.error) || (r && r.error) ? " (" + ((res && res.error) || r.error) + ")" : ""));
      if (i < list.length - 1) await new Promise(ok2 => setTimeout(ok2, 2500));
    }
    go.textContent = "📲 Send"; upd();
    toast(`📲 Sent ${sent} of ${list.length}${bad.length ? " · failed: " + bad.join(", ") : ""}`, bad.length ? 8000 : 3500);
    if (!bad.length){ $("#smText").value = ""; upd(); }
  };
}
// 🔔 Send notification (admin): pick drivers / helpers and write the message; it shows on phones that turned notifications on
async function openPushSend(){
  if (!ADMIN) return;
  $("#dlgBody").innerHTML = `<h3>🔔 Send notification</h3><p>Loading the crew…</p><footer><button class="btn" id="pnClose">Close</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); $("#pnClose").onclick = () => d.close();
  const dj = await adminApi("drivers.list"); if (!d.open) return;
  if (!dj || !dj.ok){ $("#dlgBody").querySelector("p").textContent = "Couldn't load the crew: " + apiErr(dj); return; }
  const SECN = {snow: "Snow", disposal: "Disposal", commercial: "Commercial"}, people = [];
  (dj.drivers || []).forEach(x => { const secs = (x.sections || []).map(s => SECN[s] || s);
    people.push({tag: "p_d" + x.id, kind: "Driver", name: x.name, secs: x.sections || [], info: secs.join(", ")});
    (x.helpers || []).forEach(h => people.push({tag: "p_h" + h.id, kind: "Helper", name: h.name || "Helper", secs: x.sections || [], info: "helps " + x.name})); });
  people.sort((a, b) => a.name.localeCompare(b.name));
  const fld = "width:100%;box-sizing:border-box;font-size:16px;padding:9px 11px;border:1px solid var(--line);border-radius:10px";
  $("#dlgBody").innerHTML = `<h3>🔔 Send notification</h3>
    <div class="row" style="justify-content:space-between;align-items:center"><b>To</b><span style="font-size:14px"><a href="#" id="pnAllD">All drivers</a> · <a href="#" id="pnAll">Everyone</a> · <a href="#" id="pnNone">None</a></span></div>
    <div style="font-size:14px;margin:4px 0">Section: <a href="#" data-pnsec="snow">❄ Snow</a> · <a href="#" data-pnsec="disposal">🚛 Disposal</a> · <a href="#" data-pnsec="commercial">🏢 Commercial</a></div>
    <input id="pnQ" type="search" placeholder="🔍 Search" style="${fld};margin:6px 0">
    <div id="pnList" style="max-height:32vh;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:4px 8px">${people.map((p, i) => `<label data-q="${esc((p.name + " " + p.kind + " " + p.info).toLowerCase())}" style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #f1f3f4">
      <input type="checkbox" data-pnx="${i}"><span style="min-width:0"><b>${esc(p.name)}</b> <small style="color:#6b7385">${p.kind === "Helper" ? "👷 Helper" : "🚚 Driver"}${p.info ? " · " + esc(p.info) : ""}</small></span></label>`).join("") || `<p style="color:#6b7385">No drivers yet.</p>`}</div>
    <input id="pnTitle" type="text" maxlength="80" placeholder="Title (optional, e.g. Office update)" style="${fld};margin:8px 0">
    <textarea id="pnText" maxlength="500" placeholder="Message" style="${fld};min-height:100px;font:15px/1.4 system-ui"></textarea>
    <small id="pnCount" style="color:#6b7385;display:block"></small>
    <small style="color:#6b7385;display:block;margin-top:4px">Only phones that turned on 🔔 Notifications in the app get it. Sent to a driver, it doesn't go to their helpers unless you tick them too.</small>
    <footer><button class="btn" id="pnClose">Close</button><button class="btn primary" id="pnGo" disabled>🔔 Send</button></footer>`;
  const boxes = () => [...$("#pnList").querySelectorAll("[data-pnx]")];
  const picked = () => boxes().filter(b => b.checked).map(b => people[+b.dataset.pnx]);
  const upd = () => { const n = picked().length, t = $("#pnText").value.trim();
    $("#pnCount").textContent = `${n} ${n === 1 ? "person" : "people"}` + (!n ? " · tick at least one person" : !t ? " · type a message to send" : "");
    $("#pnGo").disabled = !n || !t; };
  $("#dlgBody").addEventListener("input", upd); $("#dlgBody").addEventListener("change", upd); upd();
  $("#pnQ").oninput = () => { const q = $("#pnQ").value.trim().toLowerCase(); $("#pnList").querySelectorAll("[data-q]").forEach(l => l.style.display = !q || l.dataset.q.includes(q) ? "" : "none"); };
  const setAll = f => e => { e.preventDefault(); boxes().forEach(b => b.checked = f(people[+b.dataset.pnx])); upd(); };
  $("#pnAllD").onclick = setAll(p => p.kind === "Driver"); $("#pnAll").onclick = setAll(() => true); $("#pnNone").onclick = setAll(() => false);
  $("#dlgBody").querySelectorAll("[data-pnsec]").forEach(a => a.onclick = setAll(p => !p.secs.length || p.secs.indexOf(a.dataset.pnsec) > -1));
  $("#pnClose").onclick = () => d.close();
  $("#pnGo").onclick = async () => {
    const list = picked(), body = $("#pnText").value.trim(), title = $("#pnTitle").value.trim(); if (!list.length || !body) return;
    if (list.length > 1 && !confirm(`Send this notification to ${list.length} people?`)) return;
    const go = $("#pnGo"); go.disabled = true; go.textContent = "Sending…";
    let r = null; try { r = await adminApi("push.send", {to: list.map(p => p.tag), title, body}); } catch(e){}
    go.textContent = "🔔 Send"; upd();
    if (r && r.ok){ toast("🔔 Notification sent", 3000); $("#pnText").value = ""; $("#pnTitle").value = ""; upd(); }
    else toast(r && r.error === "nobody subscribed" ? "Nobody you picked has notifications turned on yet." : r && r.error === "no key" ? "Notifications aren't set up yet: add ONESIGNAL_KEY to the Google script's Script properties." : r && r.error === "Unknown action" ? "This needs the updated Google script." : "Couldn't send: " + apiErr(r), 6000);
  };
}
function sendHelperPin(h, driverName, back){
  const msgs = {
    en: () => `👷 ${h.name}, you're helping ${driverName} on the salt runs.\n\nOpen this link: ${HOSTED}\nYour PIN: ${h.pin}\n\n${h.canSubmit ? "You can see the runs and record work." : "You can see the runs and what needs to be done (view only)."}\nTap "Sign out (helper)" at the top when you're done.`,
    es: () => `👷 ${h.name}, vas a ayudar a ${driverName} en las rutas de sal.\n\nAbre este enlace: ${HOSTED}?lang=es\nTu PIN: ${h.pin}\n\n${h.canSubmit ? "Puedes ver las rutas y registrar el trabajo." : "Puedes ver las rutas y lo que hay que hacer (solo lectura)."}\nToca "Cerrar sesión (ayudante)" arriba cuando termines.`
  };
  let lang = window.__LANG === "es" ? "es" : "en";
  let n = String(h.phone || "").replace(/\D/g, ""); if (n.length === 10) n = "1" + n;
  $("#dlgBody").innerHTML = `<h3>📤 Send ${esc(h.name)} their PIN</h3>
    <div class="pinbox"><small>PIN</small><div class="pincode">${esc(h.pin)}</div><small>${permPill(h.canSubmit)}</small></div>
    <div class="row" style="gap:8px;margin-top:10px"><button class="btn" data-ml="en" style="flex:1;justify-content:center">English</button><button class="btn" data-ml="es" style="flex:1;justify-content:center">Español ${window.__flagMX}</button></div>
    <textarea id="mhMsg" style="width:100%;box-sizing:border-box;min-height:150px;font:15px/1.4 system-ui;padding:10px;border:1px solid var(--line);border-radius:10px;margin-top:10px"></textarea>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" id="mhWa" style="background:#25d366;border-color:#25d366;color:#fff">WhatsApp</button>
      <button class="btn primary" id="mhSms">💬 SMS</button><button class="btn" id="mhCopy">Copy text</button></div>
    ${n.length >= 11 ? `<small style="color:#6b7385;display:block;margin-top:6px">💬 SMS texts 📱 ${esc(h.phone)} straight from the office number.</small>` : ""}
    <footer><button class="btn" id="mhDone">Done</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  const setLang = l => { lang = l; $("#mhMsg").value = msgs[l](); $("#dlgBody").querySelectorAll("[data-ml]").forEach(b => b.classList.toggle("primary", b.dataset.ml === l)); };
  $("#dlgBody").querySelectorAll("[data-ml]").forEach(b => b.onclick = () => setLang(b.dataset.ml)); setLang(lang);
  const txt = () => encodeURIComponent($("#mhMsg").value);
  $("#mhWa").onclick = () => window.open("https://wa.me/" + (n.length >= 11 ? n : "") + "?text=" + txt(), "_blank", "noopener");
  $("#mhSms").onclick = () => officeSms($("#mhSms"), h.phone, $("#mhMsg").value, {helperId: h.id, name: h.name});
  $("#mhCopy").onclick = async () => { try { await navigator.clipboard.writeText($("#mhMsg").value); toast("Copied"); } catch(e){ $("#mhMsg").select(); } };
  $("#mhDone").onclick = () => back ? back() : d.close();
}
// ---------- Shift: Start shift / End shift (drivers & helpers); where each happened goes in the Map cell ----------
const SHIFT = "routemaps:shift";
// While a shift is on, keep the screen awake so the app stays open and keeps sending its location.
// Phones drop this lock whenever the app is hidden, so it's taken again when the app comes back.
const AWAKE = {lock: null, busy: false};
async function shiftAwake(){
  const on = !!lsGet(SHIFT) && !document.hidden && "wakeLock" in navigator;
  if (on && !AWAKE.lock && !AWAKE.busy){
    AWAKE.busy = true;
    try { AWAKE.lock = await navigator.wakeLock.request("screen"); AWAKE.lock.addEventListener("release", () => { AWAKE.lock = null; }); } catch(e){ AWAKE.lock = null; }
    AWAKE.busy = false;
  } else if (!lsGet(SHIFT) && AWAKE.lock){ try { await AWAKE.lock.release(); } catch(e){} AWAKE.lock = null; }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) shiftAwake(); });
setInterval(shiftAwake, 30000);
setTimeout(shiftAwake, 1500);
const shiftNow = () => lsGet(SHIFT);
function shiftBtnHtml(){
  if (!ACCESS || ACCESS.role !== "crew") return "";
  const sh = shiftNow();
  return sh ? `<button class="btn" id="shiftBtn" style="background:#d93025;border-color:#d93025;color:#fff;font-weight:700;font-variant-numeric:tabular-nums">■ End shift · <span data-tclock="${sh.t}">${fmtClock(Date.now() - sh.t)}</span></button>`
            : `<button class="btn" id="shiftBtn" style="background:#188038;border-color:#188038;color:#fff;font-weight:700">▶ Start shift</button>`;
}
function wireShift(){
  const b = $("#shiftBtn"); if (!b) return;
  const redraw = () => { const w = $("#shiftWrap"); if (w){ w.innerHTML = shiftBtnHtml(); wireShift(); } };
  b.onclick = async () => {
    const sh = shiftNow();
    if (!sh){
      b.disabled = true; b.textContent = "Starting…";
      const g = await gpsNow();
      const ns = {t: Date.now(), lat: g ? +g.lat.toFixed(6) : "", lng: g ? +g.lng.toFixed(6) : ""};
      lsSet(SHIFT, ns); shiftAwake();
      logEvent("shiftstart", null, null, "", "", {shift: ns, t: ns.t, pos: g || undefined, noGps: !g});
      toast("▶ Shift started" + (g ? "" : " (no GPS fix, location not recorded)"), 3000); return redraw();
    }
    $("#dlgBody").innerHTML = `<h3>■ End your shift?</h3>
      <p>Started at <b>${fmtClockT(sh.t)}</b>, <b>${svcDur(Date.now() - sh.t).replace(/ \d+ sec$/, "")}</b> ago.</p>
      <p style="font-size:14px;color:#6b7385">Where you start and end your shift is saved to the office log.</p>
      <footer><button class="btn" id="seNo">Keep working</button><button class="btn danger" id="seYes">End shift</button></footer>`;
    const d = $("#dlg"); if (!d.open) d.showModal(); $("#seNo").onclick = () => d.close();
    $("#seYes").onclick = async () => { $("#seYes").disabled = true; $("#seYes").textContent = "Ending…";
      await logEvent("shiftend", null, null, "", "", {shift: sh});
      localStorage.removeItem(SHIFT); shiftAwake(); d.close(); toast("■ Shift ended", 3000); redraw(); };
  };
}
// ---------- Salt refill counter (per shift; each refill goes to the log with GPS) ----------
const REFILLS = "routemaps:refills";
const refillCount = () => { const r = lsGet(REFILLS) || {}; return r.day === new Date().toDateString() && r.since === ((ACCESS && ACCESS.signedAt) || 0) ? r.n || 0 : 0; };
function setRefills(n){ lsSet(REFILLS, {n, day: new Date().toDateString(), since: (ACCESS && ACCESS.signedAt) || 0}); const e = $("#refillN"); if (e) e.textContent = n; }
function openRefills(){
  const n = refillCount();
  $("#dlgBody").innerHTML = `<h3><span class="saltico" style="width:1.3em;height:1.3em"></span>Salt refill</h3>
    <div style="text-align:center;margin:6px 0 14px"><div style="font-size:48px;font-weight:800;line-height:1" id="rfBig">${n}</div><small style="color:#6b7385">refills this shift</small></div>
    <button class="btn primary" id="rfAdd" style="width:100%;justify-content:center;min-height:52px;font-size:18px">＋ Record a refill</button>
    <p style="font-size:13.5px;color:#6b7385;margin:8px 0 0">Each refill is saved to the office log with the time and your location.</p>
    <footer><button class="btn" id="rfUndo" ${n ? "" : "disabled"}>− Undo last</button><button class="btn" id="rfClose">Close</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  $("#rfClose").onclick = () => d.close();
  $("#rfAdd").onclick = () => { const k = refillCount() + 1; setRefills(k); logEvent("refill", null, null, "", "", {comment: "Refill #" + k}); toast("Salt refill #" + k + " recorded"); d.close(); };
  $("#rfUndo").onclick = () => { const k = refillCount(); if (!k) return; setRefills(k - 1); logEvent("refillundo", null, null, "", "", {comment: "Refill #" + k + " removed"}); toast("Refill #" + k + " removed"); d.close(); };
}
// A copy of some lists that is safe to send outside the app (codes hidden).
const pubLists = lists => lists.map(l => ({...l, places: l.places.map(p => ({...p, note: redact(noteOf(p))}))}));

// ---------- Access: personal links + PINs ----------
const ACCESS = window.__ACCESS || null;
const PIN_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const b64e = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
const b64url = u8 => b64e(u8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function newPin(){ const r = crypto.getRandomValues(new Uint8Array(8)); let p = ""; r.forEach(x => p += PIN_ABC[x % PIN_ABC.length]); return p; }
const fmtPin = p => p.slice(0, 4) + "-" + p.slice(4);
const newKey = () => b64e(crypto.getRandomValues(new Uint8Array(32)));
async function encRaw(obj, keyB64){
  const gz = new Uint8Array(await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(atob(keyB64), c => c.charCodeAt(0)), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, gz));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return b64e(out);
}
// Key for one piece of a run (its header or one stop), made from the run's key. Same in the loader.
async function subKey(keyB64, label){
  const k = await crypto.subtle.importKey("raw", Uint8Array.from(atob(keyB64), c => c.charCodeAt(0)), {name: "HMAC", hash: "SHA-256"}, false, ["sign"]);
  return b64e(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(label))));
}
// Keys a driver gets: the whole run key, or (some properties only) the header key + one key per chosen stop.
async function accessKeys(ak, runs, stops){
  const keys = {};
  for (const id of runs){
    if (!ak.keys[id]) continue;
    const pick = stops && stops[id];
    if (!pick) keys[id] = ak.keys[id];
    else if ((window.__RUNS_V || 1) < 2) keys[id] = {k: ak.keys[id], only: pick};   // site not re-published yet: the phone hides the other stops
    else { const s = {}; for (const n of pick) s[n] = await subKey(ak.keys[id], "stop:" + n); keys[id] = {h: await subKey(ak.keys[id], "head"), s}; }
  }
  return keys;
}
let ADMIN_KEYS = ACCESS && ACCESS.role === "admin" ? {keys: {...ACCESS.keys}, logKey: ACCESS.logKey, pw: window.__ADMIN_PW} : null;
let KEYS_DIRTY = false, RESAVE_DRIVERS = false;
function askAdminPw(why){
  return new Promise(resolve => {
    $("#dlgBody").innerHTML = `<h3>🔑 Admin password</h3><p>${esc(why)}</p>
      <form id="apForm"><input id="apPw" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Admin password" style="width:100%;box-sizing:border-box;font-size:17px;padding:11px 13px;border:1px solid var(--line);border-radius:10px">
      <p id="apErr" style="color:var(--danger);min-height:20px;margin:8px 0 0"></p>
      <footer><button class="btn" type="button" id="apCancel">Cancel</button><button class="btn primary" type="submit">OK</button></footer></form>`;
    const d = $("#dlg"); if (!d.open) d.showModal(); $("#apPw").focus();
    $("#apCancel").onclick = () => { d.close(); resolve(null); };
    $("#apForm").onsubmit = e => { e.preventDefault(); resolve({pw: $("#apPw").value, err: m => { $("#apErr").textContent = m; $("#apPw").select(); }, close: () => d.close()}); };
  });
}
async function getAdminKeys(){
  if (ADMIN_KEYS && ADMIN_KEYS.pw) return ADMIN_KEYS;
  let buf;
  try { const r = await fetch((window.__FROM_SITE ? "" : HOSTED) + "keys.enc", {cache: "no-cache"}); if (!r.ok) throw 0; buf = new Uint8Array(await r.arrayBuffer()); }
  catch(e){ toast("Couldn't reach the site's key file. Check your connection.", 4000); return null; }
  for (;;){
    const a = await askAdminPw("Needed to make personal links and to publish."); if (!a) return null;
    const o = await decPack(buf, a.pw);
    if (o){ a.close(); ADMIN_KEYS = {keys: {...o.keys}, logKey: o.logKey, pw: a.pw}; return ADMIN_KEYS; }
    a.err("Wrong password.");
  }
}
async function signOutSite(toAdmin){
  try { await Promise.race([pushUntag(), new Promise(r => setTimeout(r, 2500))]); } catch(e){}   // a shared phone stops getting this driver's notifications
  if (ACCESS && ACCESS.role === "crew" && logUrl()){          // record where they signed out
    toast("Signing out…", 4000);
    const until = Date.now() + 9000;
    const open = lsGet(SHIFT); if (open){ await logEvent("shiftend", null, null, "", "", {shift: open}); localStorage.removeItem(SHIFT); }
    await logEvent("signout", null, null, "", "", {});
    await Promise.race([livePing(true), new Promise(r => setTimeout(r, 4000))]);
    while (Date.now() < until && (lsGet(LOGQ) || []).length){ await flushLog(); await new Promise(r => setTimeout(r, 400)); }
    try { localStorage.removeItem("routemaps:signinPos"); localStorage.removeItem("routemaps:timerPos"); } catch(e){}
  }
  try { localStorage.removeItem("routemaps:access"); localStorage.removeItem("routemaps:admin"); localStorage.removeItem("routemaps:crew"); } catch(e){}
  location.hash = toAdmin ? "admin" : ""; location.reload();
}

// Time-priority stops: only notes that say a real deadline ("by 7am", "before 6:30 AM", "no later than 8:00") count. A time on its own doesn't.
function deadlineOf(text){
  const m = /\b(?:by|before|no later than|not later than|prior to|deadline:?|(?:must be |to be )?(?:done|completed?|cleared|finished|plowed|salted|open(?:ed)?) by)\s*:?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?\s?m\b\.?|p\.?\s?m\b\.?)?/i.exec(String(text || ""));
  if (!m || (!m[2] && !m[3])) return "";                   // "by 7" with no am/pm or minutes is too vague
  let h = +m[1]; const mi = m[2] ? +m[2] : 0, ap = m[3] ? m[3][0].toLowerCase() : "";
  if (h > 23 || mi > 59 || (ap && (h < 1 || h > 12))) return "";
  if (ap === "p" && h < 12) h += 12; if (ap === "a" && h === 12) h = 0;
  return String(h).padStart(2, "0") + ":" + String(mi).padStart(2, "0");
}
function runDeadlines(l){
  const out = [], seen = new Set();
  l.places.forEach((p, i) => { const num = stopNum(p, i); if (seen.has(num)) return;
    const t = deadlineOf(noteOf(p)); if (!t) return; seen.add(num);
    out.push({run: l.name, stop: String(num), name: p.name || p.address || "", time: t}); });
  return out;
}
// A short fingerprint of a run's stops (order, address, notes): the script compares it to tell drivers when their run changed
function listSig(l){
  const t = l.places.map(p => [p.name, p.address, noteOf(p), p.lat, p.lng].join("|")).join("~");
  let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + "." + l.places.length;
}
// ---------- Publish (admin) ----------
// Runs tab in the Google Sheet: every run with stops, distance (first to last stop) and driving time
async function updateRunsSheet(quiet, published){
  if (isDispLike()) return;
  if (!ADMIN || !logUrl()) return quiet ? null : toast("Set up the completion log first (File → ⚙ Settings).", 4000);
  if (!quiet) toast("Measuring every run… (about a minute)", 4000);
  const sig = runsSig(), runs = [];
  for (const l of S.lists){
    const st = navStops(l).filter(x => x.target);
    let r = null; try { r = await runTime(l); } catch(e){}
    runs.push({name: l.name, color: l.color, stops: navStops(l).length, dist: r ? Math.round(r.dist) : 0, dur: r ? Math.round(r.dur) : 0, sig: listSig(l)});
    if (st.length > 1) await new Promise(res => setTimeout(res, 350));
  }
  const j = await adminApi("runs.save", {runs, published: published || 0, deadlines: published ? S.lists.flatMap(runDeadlines) : undefined});
  if (j && j.ok){ lsSet("routemaps:runsSheetAt", Date.now()); lsSet("routemaps:runsSig", sig); if (!quiet) toast("✓ Runs tab updated in the spreadsheet", 3500); }
  else if (!quiet) toast(j && j.error === "Unknown action" ? "The Runs tab needs the updated Google Sheet script (Code.gs)." : "Couldn't update the Runs tab: " + apiErr(j), 5000);
}
// Disposal / Commercial: a pin the admin moves is kept on this device until ⬆ Publish to site sends it to the script for every driver
function notePinFix(p){
  if (!isDispLike() || !ADMIN || !p || !p.pinKey || !hasLoc(p)) return;
  const pend = lsGet("routemaps:pinfixPending") || {}; pend[p.pinKey] = [p.lat, p.lng]; lsSet("routemaps:pinfixPending", pend);
}
async function publishPins(){
  const pend = lsGet("routemaps:pinfixPending") || {}, n = Object.keys(pend).length;
  if (!n) return toast("No moved pins to publish. Disposal and Commercial stops come from the office databases automatically; drag a pin first to fix its spot.", 5000);
  toast("Publishing " + n + " pin" + (n === 1 ? "" : "s") + "…", 2500);
  const j = await adminApi("pins.save", {fix: pend});
  if (j && j.ok){ localStorage.removeItem("routemaps:pinfixPending"); toast("✓ " + n + " pin" + (n === 1 ? "" : "s") + " published. Drivers get the new spot within a minute.", 4500); }
  else toast(j && j.error === "Unknown action" ? "This needs the updated Google script." : "Couldn't publish the pins: " + apiErr(j), 5000);
}
async function publishSite(){
  if (isDispLike()) return publishPins();
  if (!window.__FROM_SITE && !confirmLocalPublish()) return;
  const ak = await getAdminKeys(); if (!ak) return;
  toast("Locking the runs…", 2000);
  // Each run: a header plus one locked piece per stop, so single properties can be shared with a driver.
  const runs = {v: 2, order: [], runs: {}};
  for (const l of S.lists){
    if (!ak.keys[l.id]){ ak.keys[l.id] = newKey(); KEYS_DIRTY = true; }
    const head = JSON.parse(JSON.stringify(l)); delete head.places; head.visible = true;
    const groups = new Map();
    l.places.forEach((p, i) => { const num = stopNum(p, i), q = {...p, note: noteOf(p), stopNo: num}; if (!groups.has(num)) groups.set(num, []); groups.get(num).push(q); });
    const pieces = [];
    for (const [num, places] of groups){
      const sm = {}; places.forEach(p => { if (p.smimg && SM[p.smimg]) sm[p.smimg] = SM[p.smimg]; });
      pieces.push([num, await encRaw({places, sm}, await subKey(ak.keys[l.id], "stop:" + num))]);
    }
    runs.order.push(l.id); runs.runs[l.id] = {h: await encRaw({list: head}, await subKey(ak.keys[l.id], "head")), s: pieces};
  }
  const now = Date.now(); S.publishedAt = now; save();
  const meta = {id: S.id, title: S.title, publishedAt: now, savedAt: now, layout: S.layout, view: S.view, showLines: S.showLines, config: S.config || {}};
  const files = [["runs.enc", JSON.stringify(runs), "application/json"], ["meta.json", JSON.stringify(meta), "application/json"]];
  if (KEYS_DIRTY) files.push(["keys.enc", await encPack({keys: ak.keys, logKey: ak.logKey}, ak.pw), "application/octet-stream"]);
  setTimeout(() => updateRunsSheet(true, now), 4000);   // also tells drivers whose run changed, once the new files are live
  files.forEach(([n, data, type], i) => setTimeout(() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], {type})); a.download = n; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 1000); }, i * 700));
  const names = files.map(f => f[0]);
  if (KEYS_DIRTY && logUrl()) RESAVE_DRIVERS = true;
  KEYS_DIRTY = false;
  $("#dlgBody").innerHTML = `<h3>⬆ Publish to the site</h3>
    <p>${names.length} files were downloaded: ${names.map(n => `<b>${n}</b>`).join(", ")}.</p>
    ${RESAVE_DRIVERS ? `<p style="background:#fef7e0;border:1px solid #f9e29c;border-radius:8px;padding:8px 10px"><b>After uploading</b>, tap <b>Update drivers</b> so every driver gets the new locks.</p>` : ""}
    <ol style="padding-left:20px;line-height:1.6"><li>Open the GitHub upload page.</li><li>Drag in the downloaded files.</li><li>Click <b>Commit changes</b>. Crews see the update within a few minutes.</li></ol>
    <p style="font-size:14px;color:#6b7385">If Chrome asks to allow multiple downloads, choose Allow.</p>
    <footer><button class="btn" id="pbClose">Close</button>${RESAVE_DRIVERS ? `<button class="btn" id="pbDrivers">Update drivers</button>` : ""}<a class="btn primary" href="https://github.com/Cowtowski/salt-route-maps/upload/main" target="_blank" rel="noopener">Open GitHub upload ↗</a></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); $("#pbClose").onclick = () => d.close();
  const pd = $("#pbDrivers"); if (pd) pd.onclick = async () => { pd.disabled = true; await resaveDrivers(); RESAVE_DRIVERS = false; d.close(); };
}
function confirmLocalPublish(){ return true; }

// Reset everyone's access: new keys for every run (old personal links stop working after you publish)
function resetAccess(){
  $("#dlgBody").innerHTML = `<h3>🔄 Reset everyone's access?</h3>
    <p>Every run gets a new lock. After you publish, <b>all personal links and PINs stop working</b>, and you'll need to send new ones to each driver.</p>
    <p>Use this if a phone is lost or someone leaves the company.</p>
    <footer><button class="btn" id="raNo">Cancel</button><button class="btn danger" id="raYes">Reset and publish</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  $("#raNo").onclick = () => d.close();
  $("#raYes").onclick = async () => { const ak = await getAdminKeys(); if (!ak) return; S.lists.forEach(l => ak.keys[l.id] = newKey()); KEYS_DIRTY = true; RESAVE_DRIVERS = true; publishSite(); };
}

let SHARE_CTX = null;
function startShare(){ openDrivers(); }
// ---------- Drivers (admin): each driver signs in with their own PIN and sees only the runs you assign ----------
async function apiCall(body, ms = 20000){
  if (window.__rmApi) return window.__rmApi(body, ms);
  const url = logUrl(); if (!url) throw new Error("no server");
  const r = await fetch(url, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body)}); return r.json();
}
async function adminApi(action, extra = {}){
  const ak = await getAdminKeys(); if (!ak) return null;
  try { return await apiCall({action, admin: ak.pw, ...extra}); } catch(e){ return {ok: false, error: "offline"}; }
}
const runName = id => (getList(id) || {}).name || "(run not on the site)";
const apiErr = j => !j ? "" : j.error === "offline" ? "Couldn't reach your Google Sheet. Check your connection." :
  j.error === "not admin" ? "The Google Sheet script doesn't have the new admin password yet. Update Code.gs (see instructions)." :
  j.error === "pin taken" ? "Another driver already uses that PIN." : j.error === "bad pin format" ? "PINs need at least 6 letters or numbers." :
  /Unknown action|undefined/.test(j.error || "") ? "Your Google Sheet script is out of date. Paste in the new Code.gs and deploy a new version." : (j.error || "Something went wrong.");
let DRIVERS = [], GUESTS = [], GUEST_FREE = 0, DV_TAB = "drivers", SHEET_V = 0;   // SHEET_V 2 = Google Sheet script with guest passes + single properties
// Stops of a run in order: [{num, name}]
const runStops = l => { const seen = new Map(); l.places.forEach((p, i) => { const n = stopNum(p, i); if (!seen.has(n)) seen.set(n, p.name || p.address || "Stop " + n); }); return [...seen].map(([num, name]) => ({num, name})); };
// What someone can see, as text: "Run A · Run B (3 of 21 stops)"
const accessText = (runs, stops) => runs.map(id => { const l = getList(id), pick = stops && stops[id];
  return esc(runName(id)) + (pick && l ? ` <b style="color:#b06000">(${pick.length} of ${stopCount(l)} stops)</b>` : ""); }).join(" · ");
const accessPlain = (runs, stops) => runs.map(id => { const l = getList(id), pick = stops && stops[id];
  return runName(id) + (pick && l ? ` (${pick.length} of ${stopCount(l)} stops: #${pick.join(", #")})` : ""); });
// Only the properties someone was given (used for the message you send them)
const sharedLists = (runs, stops) => runs.map(getList).filter(Boolean).map(l => { const pick = stops && stops[l.id]; if (!pick) return l;
  const set = new Set(pick); return {...l, places: l.places.filter((p, i) => set.has(stopNum(p, i)))}; });
const fmtWhen = t => new Date(t).toLocaleString([], {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});
let DV_Q = "", DV_SORT = "az";
// 📤 Send sign-in to many drivers / others at once: pick people, edit one message, each person gets their own name and PIN
async function openBulkSignin(G, arr){
  const now = Date.now(), app = isDispLike() ? "East-West route app" : "salt route app";
  const people = (arr || []).map(x => ({name: x.name, pin: G ? x.code : x.pin, phone: String(x.phone || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""),
    ended: G && x.expires && x.expires < now})).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const can = p => p.phone.length === 10 && !p.ended;
  const def = `🔑 {name}, here's the ${app}.\n\nPlease press on the blue link: {link}\n\nSign in with your PIN: {pin}\nYou'll see the runs the office assigns you, and they update automatically.`;
  const saved = lsGet("routemaps:bulkmsg");
  const fld = "width:100%;box-sizing:border-box;font-size:16px;padding:9px 11px;border:1px solid var(--line);border-radius:10px";
  $("#dlgBody").innerHTML = `<h3>📤 Send sign-in to ${G ? "others" : "drivers"}</h3>
    <div class="row" style="justify-content:space-between;align-items:center"><b>Who</b><span style="font-size:14px"><a href="#" id="bsAll">Everyone</a> · <a href="#" id="bsNone">None</a></span></div>
    <div id="bsList" style="max-height:30vh;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:4px 8px;margin-top:6px">${people.map((p, i) => `<label style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #f1f3f4;${can(p) ? "" : "opacity:.5"}">
      <input type="checkbox" data-bsx="${i}" ${can(p) ? "checked" : "disabled"}><span style="min-width:0"><b>${esc(p.name)}</b> <small style="color:#6b7385">PIN ${esc(p.pin)} · ${p.ended ? "access ended" : p.phone.length === 10 ? esc(p.phone) : "no phone number"}</small></span></label>`).join("") || `<p style="color:#6b7385">Nobody here yet.</p>`}</div>
    <div class="row" style="justify-content:space-between;align-items:center;margin-top:10px"><b>Message</b><a href="#" id="bsReset" style="font-size:14px">Reset to standard</a></div>
    <small style="color:#3c4352;display:block;margin:2px 0 6px">Each person gets their own copy: <b>{name}</b>, <b>{pin}</b> and <b>{link}</b> are filled in for them.</small>
    <textarea id="bsText" style="${fld};min-height:150px;font:15px/1.4 system-ui"></textarea>
    <small style="color:#6b7385;display:block;margin-top:6px">Preview for <span id="bsWho">…</span>:</small>
    <div id="bsPrev" style="white-space:pre-wrap;background:#f3f5f9;border-radius:10px;padding:8px 10px;font-size:14px;margin-top:4px"></div>
    <small id="bsCount" style="color:#6b7385;display:block;margin-top:6px"></small>
    <footer><button class="btn" id="bsBack">Back</button><button class="btn primary" id="bsGo">💬 Send texts</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  $("#bsText").value = saved || def;
  const boxes = () => [...$("#bsList").querySelectorAll("[data-bsx]")];
  const picked = () => boxes().filter(b => b.checked).map(b => people[+b.dataset.bsx]);
  const fill = (t, p) => t.replace(/\{name\}/gi, p.name).replace(/\{pin\}/gi, p.pin).replace(/\{link\}/gi, HOSTED);
  const upd = () => { const ps = picked(), t = $("#bsText").value, ex = ps[0] || people.find(can) || {name: "Name", pin: "0000"};
    $("#bsWho").textContent = ex.name; $("#bsPrev").textContent = fill(t, ex);
    const missing = !/\{pin\}/i.test(t) ? " · ⚠️ the message has no {pin}" : "";
    $("#bsCount").textContent = `${ps.length} ${ps.length === 1 ? "person" : "people"} · ${people.filter(p => !can(p)).length ? people.filter(p => !can(p)).length + " greyed out (no phone or access ended)" : "everyone has a phone"}${missing}`;
    $("#bsGo").disabled = !ps.length || !t.trim(); };
  $("#dlgBody").addEventListener("input", upd); $("#dlgBody").addEventListener("change", upd); upd();
  $("#bsText").onchange = () => lsSet("routemaps:bulkmsg", $("#bsText").value === def ? null : $("#bsText").value);
  const setAll = on => e => { e.preventDefault(); boxes().forEach(b => { if (!b.disabled) b.checked = on; }); upd(); };
  $("#bsAll").onclick = setAll(true); $("#bsNone").onclick = setAll(false);
  $("#bsReset").onclick = e => { e.preventDefault(); $("#bsText").value = def; lsSet("routemaps:bulkmsg", null); upd(); };
  $("#bsBack").onclick = () => openDrivers(G ? "guests" : "drivers");
  $("#bsGo").onclick = async () => {
    const ps = picked(), t = $("#bsText").value; if (!ps.length || !t.trim()) return;
    if (!confirm(`Text the sign-in to ${ps.length} ${ps.length === 1 ? "person" : "people"} from the ${smsLine()} line?\n\nThey go out one at a time, a couple of seconds apart.`)) return;
    const go = $("#bsGo"), bad = []; let sent = 0; go.disabled = true;
    for (let i = 0; i < ps.length; i++){
      const p = ps[i]; go.textContent = `Sending ${i + 1} of ${ps.length}…`;
      let r = null; try { r = await adminApi("sms.send", {to: [p.phone], text: fill(t, p), app: smsLine()}); } catch(e){}
      const res = r && r.results && r.results[0];
      if (r && r.ok) sent++; else bad.push(p.name + ((res && res.error) || (r && r.error) ? " (" + ((res && res.error) || r.error) + ")" : ""));
      if (i < ps.length - 1) await new Promise(ok2 => setTimeout(ok2, 2500));
    }
    go.textContent = "💬 Send texts"; upd();
    toast(`💬 Sign-in sent to ${sent} of ${ps.length}${bad.length ? " · failed: " + bad.join(", ") : ""}`, bad.length ? 8000 : 4000);
  };
}
async function openDrivers(tab){
  if (!ADMIN) return;
  if (isDispLike()) return openSecDrivers();
  if (!logUrl()) return toast("Set up the completion log first (File → ⚙ Settings). Drivers are kept in that Google Sheet.", 5000);
  if (tab && tab !== DV_TAB){ DV_TAB = tab; DV_Q = ""; }
  const G = DV_TAB === "guests";
  const tabBtn = (k, label) => `<button class="btn ${DV_TAB === k ? "primary" : ""}" data-dvtab="${k}" style="flex:1;justify-content:center">${label}</button>`;
  const fld = "box-sizing:border-box;font-size:16px;padding:9px 11px;border:1px solid var(--line);border-radius:10px;min-height:42px";
  $("#dlgBody").innerHTML = `<h3>👥 Drivers</h3>
    <div class="row" style="gap:8px;margin-bottom:8px">${tabBtn("drivers", "👥 Drivers")}${tabBtn("guests", "🎫 Others")}</div>
    <button class="btn primary" id="dvBulk" style="width:100%;justify-content:center;min-height:44px;margin-bottom:8px">📤 Send sign-in to ${G ? "others" : "drivers"} (everyone or pick)</button>
    <div class="row" style="gap:8px;margin-bottom:4px;flex-wrap:nowrap">
      <input id="dvQ" type="search" value="${esc(DV_Q)}" placeholder="🔍 Search ${G ? "others" : "drivers"}" style="${fld};flex:1;min-width:0">
      <select id="dvSort" title="Sort" style="${fld};flex:none;max-width:42%">
        <option value="az">A → Z</option><option value="za">Z → A</option><option value="new">Newest</option><option value="old">Oldest</option>
      </select></div>
    <div id="dvBody"><p>Loading…</p></div>
    <footer><button class="btn" id="dvClose">Close</button><button class="btn primary" id="dvAdd">${G ? "＋ Add other" : "＋ Add driver"}</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  $("#dvSort").value = DV_SORT;
  $("#dlgBody").querySelectorAll("[data-dvtab]").forEach(b => b.onclick = () => openDrivers(b.dataset.dvtab));
  $("#dvClose").onclick = () => d.close();
  $("#dvBulk").onclick = () => { const arr = G ? GUESTS : DRIVERS; if (!$("#dvBody .btn")) return toast("Still loading… try again in a second."); openBulkSignin(G, arr); };
  $("#dvAdd").onclick = () => G ? (GUEST_FREE > 0 ? editAccess("guest", null) : toast("All 100 PINs for others are in use. End one first.", 4000)) : editAccess("driver", null);
  const card = inner => `<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0">${inner}</div>`;
  // search + sort; items keep their position in the original list (i) for the buttons
  const shown = (arr, pinOf, whenOf) => {
    const q = DV_Q.trim().toLowerCase();
    let v = arr.map((x, i) => ({x, i})).filter(({x}) => !q || [x.name, pinOf(x), x.phone || "", ...(x.helpers || []).map(h => h.name), ...accessPlain(x.runs, x.stops)].join(" ").toLowerCase().includes(q));
    const byName = (a, b) => String(a.x.name).localeCompare(String(b.x.name), undefined, {sensitivity: "base"});
    if (DV_SORT === "az") v.sort(byName); else if (DV_SORT === "za") v.sort((a, b) => byName(b, a));
    else v.sort((a, b) => (whenOf(a) - whenOf(b)) * (DV_SORT === "new" ? -1 : 1));
    return v;
  };
  let draw = () => {};
  $("#dvQ").oninput = () => { DV_Q = $("#dvQ").value; draw(); };
  $("#dvSort").onchange = () => { DV_SORT = $("#dvSort").value; draw(); };
  const none = n => `<p style="color:#6b7385">No ${n} match “${esc(DV_Q)}”.</p>`;
  if (G){
    const j = await adminApi("guests.list"); if (!$("#dvBody") || DV_TAB !== "guests") return;
    if (j && j.error === "Unknown action"){ GUEST_FREE = 0; $("#dvBody").innerHTML = `<p>Others need the updated Google Sheet script. When you can, paste the new <b>Code.gs</b> into the sheet's Apps Script and deploy a new version. Everything else works without it.</p>`; return; }
    if (!j || !j.ok){ $("#dvBody").innerHTML = `<p style="color:var(--danger)">${esc(apiErr(j) || "Cancelled.")}</p>`; return; }
    GUESTS = j.guests || []; GUEST_FREE = j.free || 0; SHEET_V = Math.max(SHEET_V, 2);   // guests only exist in the updated sheet script
    draw = () => {
      const now = Date.now(), v = shown(GUESTS, x => x.code, o => o.x.updated || 0);
      $("#dvBody").innerHTML = `<p style="font-size:14px;color:#3c4352;margin:4px 0">For people helping out who aren't on the regular team. There are 100 ready-made PINs: tap <b>＋ Add other</b>, type their name and pick what they can see. <b>${GUEST_FREE}</b> of 100 free.</p>
        ${!GUESTS.length ? `<p>Nobody here right now.</p>` : !v.length ? none("people") : `<div style="max-height:46vh;overflow:auto">${v.map(({x, i}) => { const over = x.expires && x.expires < now;
          return card(`<div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><b style="font-size:16px">🎫 ${esc(x.name)}</b>
            <span style="font:700 15px ui-monospace,Consolas,monospace;color:#174ea6">PIN ${esc(x.code)}</span></div>
            <small style="display:block;margin:2px 0;color:${over ? "var(--danger)" : "#6b7385"}">${over ? "Ended " + fmtWhen(x.expires) + " (PIN no longer works)" : x.expires ? "Works until " + fmtWhen(x.expires) : "Works until you end it"}</small>
            <small style="color:#3c4352;display:block;margin:4px 0 8px">${x.runs.length ? accessText(x.runs, x.stops) : "<i>Nothing assigned</i>"}</small>
            <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" data-gedit="${i}" style="min-height:36px">✏️ Edit</button>
            <button class="btn" data-gsend="${i}" style="min-height:36px">📤 Send sign-in</button>
            <button class="btn danger" data-gend="${i}" style="min-height:36px">⏹ End access</button></div>`); }).join("")}</div>`}`;
      $("#dvBody").querySelectorAll("[data-gedit]").forEach(b => b.onclick = () => editAccess("guest", GUESTS[+b.dataset.gedit]));
      $("#dvBody").querySelectorAll("[data-gend]").forEach(b => b.onclick = () => endGuest(GUESTS[+b.dataset.gend]));
      $("#dvBody").querySelectorAll("[data-gsend]").forEach(b => b.onclick = () => { const x = GUESTS[+b.dataset.gsend];
        SHARE_CTX = {lists: sharedLists(x.runs, x.stops), link: HOSTED, pin: x.code, name: x.name, phone: x.phone}; openShareDialog(); });
    };
    return draw();
  }
  const j = await adminApi("drivers.list", {section: "snow"}); if (!$("#dvBody") || DV_TAB !== "drivers") return;
  if (!j || !j.ok){ $("#dvBody").innerHTML = `<p style="color:var(--danger)">${esc(apiErr(j) || "Cancelled.")}</p>`; return; }
  DRIVERS = j.drivers || []; SHEET_V = j.v || 1;
  draw = () => {
    const v = shown(DRIVERS, x => x.pin, o => o.i);   // sheet order = order they were added
    $("#dvBody").innerHTML = !DRIVERS.length ? `<p>No drivers yet. Tap <b>＋ Add driver</b> to create one with their own PIN.</p>` : !v.length ? none("drivers")
      : `<div style="max-height:48vh;overflow:auto">${v.map(({x, i}) => card(`
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><b style="font-size:16px">${esc(x.name)}</b>
          <span style="font:700 15px ui-monospace,Consolas,monospace;color:#174ea6">PIN ${esc(x.pin)}</span></div>
        ${x.phone ? `<small style="color:#6b7385;display:block">📱 ${esc(x.phone)}</small>` : ""}
        ${(x.helpers || []).length ? `<small style="color:#137333;display:block">👷 ${x.helpers.map(h => esc(h.name) + (h.canSubmit ? "" : " (view only)")).join(", ")}</small>` : ""}
        <small style="color:#3c4352;display:block;margin:4px 0 8px">${x.runs.length ? accessText(x.runs, x.stops) : "<i>No runs assigned</i>"}</small>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" data-dvedit="${i}" style="min-height:36px">✏️ Edit</button>
          <button class="btn" data-dvsend="${i}" style="min-height:36px">📤 Send sign-in</button>
          <button class="btn danger" data-dvdel="${i}" style="min-height:36px">🗑 Delete</button></div>`)).join("")}</div>
      <p style="font-size:13.5px;color:#6b7385">${v.length < DRIVERS.length ? `Showing ${v.length} of ${DRIVERS.length}. ` : ""}Changes apply right away. A driver's phone picks them up the next time the app opens, or within 2 minutes.</p>`;
    $("#dvBody").querySelectorAll("[data-dvedit]").forEach(b => b.onclick = () => editAccess("driver", DRIVERS[+b.dataset.dvedit]));
    $("#dvBody").querySelectorAll("[data-dvdel]").forEach(b => b.onclick = () => deleteDriver(DRIVERS[+b.dataset.dvdel]));
    $("#dvBody").querySelectorAll("[data-dvsend]").forEach(b => b.onclick = () => { const x = DRIVERS[+b.dataset.dvsend];
      SHARE_CTX = {lists: sharedLists(x.runs, x.stops), link: HOSTED, pin: x.pin, name: x.name, phone: x.phone}; openShareDialog(); });
  };
  draw();
}
// ---------- Drivers for Disposal / Commercial: each section has its own list (removing someone here keeps them in Snow) ----------
async function openSecDrivers(){
  const sec = window.__SECTION, SN = SEC_NAME[sec], d = $("#dlg");
  $("#dlgBody").innerHTML = `<h3>👥 ${SN} drivers</h3><p>Loading…</p><footer><button class="btn" id="sdClose">Close</button></footer>`;
  if (!d.open) d.showModal(); $("#sdClose").onclick = () => d.close();
  const j = await adminApi("drivers.list", {section: sec}); if (!d.open) return;
  if (!j || !j.ok){ $("#dlgBody").querySelector("p").textContent = "Couldn't load the drivers: " + apiErr(j); return; }
  if (j.v < 4){ $("#dlgBody").querySelector("p").innerHTML = "Separate driver lists for Snow, Disposal and Commercial need the updated Google Sheet script. Paste the new <b>Code.gs</b> and deploy a new version, then try again."; return; }
  const drs = (j.drivers || []).slice().sort((a, b) => a.name.localeCompare(b.name)), others = (j.others || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const card = inner => `<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0">${inner}</div>`;
  $("#dlgBody").innerHTML = `<h3>👥 ${SN} drivers</h3>
    <p style="margin-top:0;color:#6b7385;font-size:14px">Only ${SN} uses this list. Removing someone here doesn't remove them from the other sections. Name, PIN and phone are the person's own, so editing them changes them everywhere they drive.</p>
    <div style="max-height:52vh;overflow:auto">${drs.length ? drs.map((x, i) => card(`
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><b style="font-size:16px">${esc(x.name)}</b>
        <span style="font:700 15px ui-monospace,Consolas,monospace;color:#174ea6">PIN ${esc(x.pin)}</span></div>
      ${x.phone ? `<small style="color:#6b7385;display:block">📱 ${esc(x.phone)}</small>` : ""}
      <small style="color:#6b7385;display:block;margin-bottom:8px">Also in: ${x.sections.filter(k => k !== sec).map(k => SEC_NAME[k]).join(", ") || "—"}</small>
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" data-sdedit="${i}" style="min-height:36px">✏️ Edit</button>
        <button class="btn" data-sdsms="${i}" style="min-height:36px">📤 Text sign-in</button>
        <button class="btn danger" data-sddel="${i}" style="min-height:36px">Remove from ${SN}</button></div>`)).join("") : `<p>No ${SN} drivers yet. Tap <b>＋ Add driver</b>.</p>`}</div>
    <footer><button class="btn" id="sdClose">Close</button><button class="btn primary" id="sdAdd">＋ Add driver</button></footer>`;
  $("#sdClose").onclick = () => d.close();
  $("#sdAdd").onclick = () => editSecDriver(null, others);
  $("#dlgBody").querySelectorAll("[data-sdedit]").forEach(b => b.onclick = () => editSecDriver(drs[+b.dataset.sdedit], others));
  $("#dlgBody").querySelectorAll("[data-sdsms]").forEach(b => b.onclick = () => { const x = drs[+b.dataset.sdsms];
    officeSms(b, x.phone, `Hi ${String(x.name).split(" ")[0]}, here's your East-West ${SN} sign-in.\n\nOpen: ${HOSTED}\nYour PIN: ${x.pin}`, {name: x.name}); });
  $("#dlgBody").querySelectorAll("[data-sddel]").forEach(b => b.onclick = () => { const x = drs[+b.dataset.sddel], rest = x.sections.filter(k => k !== sec);
    askYes("Remove " + x.name + " from " + SN + "?", rest.length ? `They stay a driver in ${rest.map(k => SEC_NAME[k]).join(" and ")} with the same PIN.` : `${SN} is the only section they're in, so their PIN (${x.pin}) stops working.`, "Remove", async () => {
      const r = await adminApi("drivers.delete", {id: x.id, section: sec});
      if (!r || !r.ok) toast("Couldn't remove: " + apiErr(r), 4000); else toast(x.name + " removed from " + SN);
      openSecDrivers(); }); });
}
function editSecDriver(x, others){
  const sec = window.__SECTION, SN = SEC_NAME[sec];
  const fld = "width:100%;box-sizing:border-box;font-size:16px;padding:10px 12px;border:1px solid var(--line);border-radius:10px";
  const suggest = () => { const r = crypto.getRandomValues(new Uint8Array(4)); let p = ""; r.forEach(v => p += "0123456789"[v % 10]); return p; };
  $("#dlgBody").innerHTML = `<h3>${x ? "Edit " + esc(x.name) : "＋ Add " + SN + " driver"}</h3>
    ${!x && others.length ? `<label style="display:block;font-weight:600">Already a driver in another section?</label>
      <div class="row" style="gap:8px;margin:4px 0 6px"><select id="sdPick" style="${fld};flex:1"><option value="">— Pick someone —</option>${others.map((o, i) => `<option value="${i}">${esc(o.name)} (${o.sections.map(k => SEC_NAME[k]).join(", ")})</option>`).join("")}</select>
      <button class="btn primary" id="sdJoin" type="button">Add</button></div>
      <p style="text-align:center;color:#6b7385;margin:8px 0">— or a new driver —</p>` : ""}
    <label style="display:block;font-weight:600">Name</label>
    <input id="sdName" value="${esc(x ? x.name : "")}" placeholder="First & last name" autocapitalize="words" style="${fld};margin:4px 0 12px">
    <label style="display:block;font-weight:600">PIN <small style="font-weight:400;color:#6b7385">(4 numbers, their own)</small></label>
    <div class="row" style="gap:8px;margin:4px 0 12px"><input id="sdPin" value="${esc(x ? x.pin : suggest())}" inputmode="numeric" maxlength="4" style="${fld};flex:1;font:700 20px ui-monospace,Consolas,monospace;letter-spacing:.3em">
      <button class="btn" id="sdGen" type="button">🎲 New</button></div>
    <label style="display:block;font-weight:600">📱 Phone</label>
    <input id="sdPhone" type="tel" inputmode="tel" value="${esc(x && x.phone || "")}" placeholder="e.g. 416 555 0123" style="${fld};margin:4px 0 12px">
    <p id="sdErr" style="color:var(--danger);margin:0;font-size:14px"></p>
    <footer><button class="btn" id="sdBack">Back</button><button class="btn primary" id="sdSave">Save</button></footer>`;
  $("#sdBack").onclick = () => openSecDrivers();
  $("#sdGen").onclick = () => { $("#sdPin").value = suggest(); };
  const jb = $("#sdJoin"); if (jb) jb.onclick = async () => { const o = others[+$("#sdPick").value]; if (!o) return toast("Pick someone first.");
    jb.disabled = true; const r = await adminApi("drivers.join", {id: o.id, section: sec});
    if (!r || !r.ok){ jb.disabled = false; return toast("Couldn't add: " + apiErr(r), 4000); }
    toast(o.name + " added to " + SN); openSecDrivers(); };
  $("#sdSave").onclick = async () => {
    const name = $("#sdName").value.trim().replace(/\s+/g, " "), pin = $("#sdPin").value.replace(/\D/g, ""), phone = $("#sdPhone").value.trim();
    if (!name) return ($("#sdErr").textContent = "Type the driver's name.");
    if (!/^\d{4}$/.test(pin) && !(x && pin === x.pin)) return ($("#sdErr").textContent = "PINs are 4 numbers, e.g. 4821.");
    $("#sdSave").disabled = true; $("#sdSave").textContent = "Saving…";
    const r = await adminApi("drivers.saveBasic", {section: sec, driver: {id: x ? x.id : "", name, pin, phone}});
    if (!r || !r.ok){ $("#sdSave").disabled = false; $("#sdSave").textContent = "Save";
      $("#sdErr").textContent = r && r.error === "pin taken" ? "Someone else already has that PIN. Tap 🎲 New (if they're already a driver in Snow, add them from the list above instead)." : r && r.error === "bad pin format" ? "PINs are 4 numbers, e.g. 4821." : apiErr(r); return; }
    toast(name + " saved", 3000); openSecDrivers();
  };
}
// Add / edit a driver or a guest: name, PIN (drivers) or end time (guests), and which runs or single properties they see.
function editAccess(kind, x){
  const guest = kind === "guest";
  const sel = new Map();   // run id -> Set of stop numbers
  S.lists.forEach(l => { if (x && x.runs.includes(l.id)) sel.set(l.id, new Set(x.stops && x.stops[l.id] ? x.stops[l.id] : runStops(l).map(s => s.num))); });
  const suggest = () => { const r = crypto.getRandomValues(new Uint8Array(4)); let p = ""; r.forEach(v => p += "0123456789"[v % 10]); return p; };
  const fld = "width:100%;box-sizing:border-box;font-size:16px;padding:10px 12px;border:1px solid var(--line);border-radius:10px";
  const endOpts = [["", "Until I end it"], ["today", "End of today"], ["24h", "24 hours from now"], ["3d", "3 days from now"], ["7d", "7 days from now"]];
  $("#dlgBody").innerHTML = `<h3>${x ? "Edit " + esc(x.name) : guest ? "＋ Add other" : "＋ Add driver"}</h3>
    <label style="display:block;font-weight:600">${guest ? "Their name" : "Name"}</label>
    <input id="dvName" value="${esc(x ? x.name : "")}" placeholder="${guest ? "First & last name" : "e.g. Caleb"}" style="${fld};margin:4px 0 12px">
    ${guest ? `<label style="display:block;font-weight:600">PIN <small style="font-weight:400;color:#6b7385">(4 numbers, their own)</small></label>
      <div class="row" style="gap:8px;margin:4px 0 4px"><input id="dvPin" value="${esc(x ? x.code : suggest())}" inputmode="numeric" maxlength="4" spellcheck="false" style="${fld};flex:1;font:700 20px ui-monospace,Consolas,monospace;letter-spacing:.3em">
      <button class="btn" id="dvGen" type="button">🎲 New</button></div>
      ${x && !/^\d{4}$/.test(x.code) ? `<small style="color:#b06000;display:block">Old-style PIN. Tap 🎲 New (or type 4 numbers) to switch them to a 4-number PIN.</small>` : ""}
      <div style="margin-bottom:12px"></div>
      <label style="display:block;font-weight:600">Access ends</label>
      <select id="gEnd" style="${fld};margin:4px 0 12px">${x && x.expires ? `<option value="keep" selected>Until ${esc(fmtWhen(x.expires))} (no change)</option>` : ""}${endOpts.map(([v, t]) => `<option value="${v}" ${x && !x.expires && v === "" ? "selected" : ""}>${t}</option>`).join("")}</select>`
    : `<label style="display:block;font-weight:600">PIN <small style="font-weight:400;color:#6b7385">(4 numbers, their own)</small></label>
      <div class="row" style="gap:8px;margin:4px 0 4px"><input id="dvPin" value="${esc(x ? x.pin : suggest())}" inputmode="numeric" maxlength="4" spellcheck="false" style="${fld};flex:1;font:700 20px ui-monospace,Consolas,monospace;letter-spacing:.3em">
      <button class="btn" id="dvGen" type="button">🎲 New</button></div>
      ${x && !/^\d{4}$/.test(x.pin) ? `<small style="color:#b06000;display:block">Old-style PIN. Tap 🎲 New (or type 4 numbers) to switch them to a 4-number PIN.</small>` : ""}
      <div style="margin-bottom:12px"></div>`}
    <label style="display:block;font-weight:600">📱 Phone <small style="font-weight:400;color:#6b7385">(for sending their sign-in by SMS / WhatsApp)</small></label>
    <input id="dvPhone" type="tel" inputmode="tel" value="${esc(x && x.phone || "")}" placeholder="e.g. 416 555 0123" style="${fld};margin:4px 0 12px">
    ${!guest && x ? `<div style="display:flex;justify-content:space-between;align-items:center"><b>👷 Helpers</b><a href="#" id="dvAddH">＋ Add helper</a></div>
      <div id="dvHelpers" style="margin:4px 0 12px">${(x.helpers || []).length ? x.helpers.map(h => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border:1px solid var(--line);border-radius:10px;padding:6px 10px;margin:4px 0">
        <span style="flex:1;min-width:0">👷 ${esc(h.name)} <small style="color:#6b7385">PIN ${esc(h.pin)}${h.phone ? " · 📱 " + esc(h.phone) : ""}</small>
          <label style="display:flex;gap:8px;align-items:center;font-size:14px;margin-top:4px;cursor:pointer"><input type="checkbox" data-hperm="${esc(h.id)}" ${h.canSubmit ? "checked" : ""} style="width:20px;height:20px">Can record work</label></span>
        <span style="display:flex;flex-direction:column;gap:4px"><button class="btn" data-hsend="${esc(h.id)}" style="min-height:32px;padding:0 10px">📤 Send</button>
        <button class="btn danger" data-hdel="${esc(h.id)}" style="min-height:32px;padding:0 10px">Remove</button></span></div>`).join("") : `<small style="color:#6b7385">None. Helpers sign in on their own phone and see the same runs as ${esc(x.name)}.</small>`}</div>` : ""}
    <div style="display:flex;justify-content:space-between;align-items:center"><b>What they can see</b><span><a href="#" id="dvAll">Select all</a> · <a href="#" id="dvNone">None</a></span></div>
    <small style="color:#6b7385">Tick a whole run, or tap <b>Pick properties</b> to give only some stops.</small>
    <div id="dvRuns" style="border:1px solid var(--line);border-radius:10px;padding:2px 10px;margin-top:6px"></div>
    <footer style="position:sticky;bottom:0;background:#fff;padding:8px 0 4px;margin-top:6px;box-shadow:0 -8px 10px -6px #0002;flex-wrap:wrap">
      <p id="dvErr" style="color:var(--danger);margin:0 0 4px;flex:1 1 100%;font-size:14px"></p>
      <button class="btn" id="dvBack">Back</button><button class="btn primary" id="dvSave">Save</button></footer>`;
  const open = new Set();
  const draw = () => {
    const dlgEl = $("#dlg"), keepTop = dlgEl.scrollTop;
    $("#dvRuns").innerHTML = S.lists.map(l => { const st = runStops(l), cur = sel.get(l.id) || new Set(), n = st.filter(s => cur.has(s.num)).length;
      return `<div style="border-bottom:1px solid #f0f2f5;padding:6px 0">
        <div style="display:flex;gap:10px;align-items:flex-start"><input type="checkbox" data-run="${l.id}" ${n && n === st.length ? "checked" : ""} style="width:22px;height:22px;flex:none;margin:2px 0 0">
          <span style="width:12px;height:12px;border-radius:50%;background:${l.color};flex:none;margin-top:7px"></span>
          <span style="flex:1;min-width:0;line-height:1.35"><span style="font-weight:600">${esc(l.name)}</span>
            <span style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-top:2px">
              <small style="color:${n && n < st.length ? "#b06000;font-weight:700" : "#6b7385"}">${n && n < st.length ? n + " of " : ""}${st.length} stops</small>
              <a href="#" data-popen="${l.id}" style="white-space:nowrap;font-size:14px;padding:4px 0">${open.has(l.id) ? "Hide ▴" : "Pick properties ▾"}</a></span></span></div>
        ${open.has(l.id) ? `<div style="margin:6px 0 4px 30px;border-left:3px solid #e8f0fe;padding-left:10px">
          <div style="font-size:13.5px;margin-bottom:2px"><a href="#" data-sall="${l.id}">Select all</a> · <a href="#" data-snone="${l.id}">None</a></div>
          ${st.map(s => `<label style="display:flex;gap:10px;align-items:center;padding:6px 0;cursor:pointer"><input type="checkbox" data-stop="${l.id}|${esc(s.num)}" ${cur.has(s.num) ? "checked" : ""} style="width:20px;height:20px;flex:none"><span><b>#${esc(s.num)}</b> ${esc(s.name)}</span></label>`).join("")}</div>` : ""}</div>`; }).join("");
    $("#dvRuns").querySelectorAll("[data-run]").forEach(b => { const l = getList(b.dataset.run), st = runStops(l), cur = sel.get(l.id);
      b.indeterminate = !!cur && cur.size > 0 && cur.size < st.length;
      b.onchange = () => { if (b.checked) sel.set(l.id, new Set(st.map(s => s.num))); else sel.delete(l.id); draw(); }; });
    $("#dvRuns").querySelectorAll("[data-popen]").forEach(a => a.onclick = e => { e.preventDefault(); const id = a.dataset.popen; open.has(id) ? open.delete(id) : open.add(id); draw(); });
    $("#dvRuns").querySelectorAll("[data-sall]").forEach(a => a.onclick = e => { e.preventDefault(); const l = getList(a.dataset.sall); sel.set(l.id, new Set(runStops(l).map(s => s.num))); draw(); });
    $("#dvRuns").querySelectorAll("[data-snone]").forEach(a => a.onclick = e => { e.preventDefault(); sel.delete(a.dataset.snone); draw(); });
    $("#dvRuns").querySelectorAll("[data-stop]").forEach(b => b.onchange = () => { const [id, num] = b.dataset.stop.split("|"); const cur = sel.get(id) || new Set();
      b.checked ? cur.add(num) : cur.delete(num); cur.size ? sel.set(id, cur) : sel.delete(id); draw(); });
    dlgEl.scrollTop = keepTop;
  };
  draw();
  $("#dvAll").onclick = e => { e.preventDefault(); S.lists.forEach(l => sel.set(l.id, new Set(runStops(l).map(s => s.num)))); draw(); };
  $("#dvNone").onclick = e => { e.preventDefault(); sel.clear(); draw(); };
  const gen = $("#dvGen"); if (gen) gen.onclick = () => { $("#dvPin").value = suggest(); };
  const ah = $("#dvAddH"); if (ah) ah.onclick = e => { e.preventDefault(); if ($("#dvHNew")) return;
    $("#dvHelpers").insertAdjacentHTML("beforeend", `<div id="dvHNew" style="border:1px dashed #9aa0a6;border-radius:10px;padding:8px;margin:6px 0">
      <input id="dvHPhone" type="tel" inputmode="tel" placeholder="Helper's phone number (must be in Others)" style="width:100%;box-sizing:border-box;font-size:16px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;margin-bottom:6px">
      <input id="dvHName" placeholder="Name (optional)" autocapitalize="words" style="width:100%;box-sizing:border-box;font-size:16px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;margin-bottom:6px">
      ${permChoice("dvHPerm", false)}
      <button class="btn primary" id="dvHGo" type="button">Add &amp; get PIN</button></div>`);
    $("#dvHPhone").focus();
    $("#dvHGo").onclick = async () => { const nm = $("#dvHName").value.trim().replace(/\s+/g, " "), ph = $("#dvHPhone").value.trim();
    if (ph.replace(/\D/g, "").length < 10){ toast("Type the helper's 10-digit phone number.", 3500); return $("#dvHPhone").focus(); }
    const canSubmit = (document.querySelector('[name="dvHPerm"]:checked') || {}).value === "yes";
    $("#dvHGo").disabled = true;
    const r = await adminApi("helpers.save", {helper: {driverId: x.id, name: nm.trim(), phone: ph.trim(), canSubmit}});
    if (!r || !r.ok){ $("#dvHGo").disabled = false; return toast(r && /^(not in others|phone|already helper|helper elsewhere)$/.test(r.error) ? helperErr(r) : "Couldn't add: " + apiErr(r), 4000); }
    x.helpers = (x.helpers || []).concat(r.helper); sendHelperPin(r.helper, x.name, () => editAccess(kind, x)); }; };
  document.querySelectorAll("[data-hsend]").forEach(b => b.onclick = () => { const h = (x.helpers || []).find(q => q.id === b.dataset.hsend); if (h) sendHelperPin(h, x.name, () => editAccess(kind, x)); });
  document.querySelectorAll("[data-hperm]").forEach(c => c.onchange = async () => { const h = (x.helpers || []).find(q => q.id === c.dataset.hperm); if (!h) return; c.disabled = true;
    const r = await adminApi("helpers.permission", {id: h.id, canSubmit: c.checked}); c.disabled = false;
    if (!r || !r.ok){ c.checked = !c.checked; return toast("Couldn't change: " + apiErr(r), 4000); }
    h.canSubmit = c.checked; toast(`${h.name}: ${c.checked ? "can record work" : "view only"}`, 3000); });
  document.querySelectorAll("[data-hdel]").forEach(b => b.onclick = async () => { const h = (x.helpers || []).find(q => q.id === b.dataset.hdel); if (!h) return;
    b.disabled = true; const r = await adminApi("helpers.delete", {id: h.id}); if (!r || !r.ok){ b.disabled = false; return toast("Couldn't remove: " + apiErr(r), 4000); }
    x.helpers = x.helpers.filter(q => q.id !== h.id); toast(h.name + " removed. Their PIN stops working within 2 minutes."); editAccess(kind, x); });
  $("#dvBack").onclick = () => openDrivers();
  $("#dvName").focus();
  $("#dvSave").onclick = async () => {
    const name = $("#dvName").value.trim().replace(/\s+/g, " ");
    const runs = S.lists.filter(l => sel.has(l.id)).map(l => l.id), stops = {};
    runs.forEach(id => { const st = runStops(getList(id)), cur = sel.get(id); if (cur.size < st.length) stops[id] = st.map(s => s.num).filter(n => cur.has(n)); });
    if (!name) return ($("#dvErr").textContent = guest ? "Type their name." : "Type the driver's name.");
    let pin = "";
    pin = $("#dvPin").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^\d{4}$/.test(pin) && !(x && pin === (guest ? x.code : x.pin))) return ($("#dvErr").textContent = "PINs are 4 numbers, e.g. 4821.");
    const phone = $("#dvPhone").value.trim();
    if (Object.keys(stops).length && SHEET_V < 2){ const chk = await adminApi("drivers.list"); if (chk && chk.ok) SHEET_V = chk.v || 1; }
    if (Object.keys(stops).length && SHEET_V < 2)
      return ($("#dvErr").innerHTML = "Giving single properties needs the updated Google Sheet script (<b>Code.gs</b>). Until then, tick whole runs.");
    const ak = await getAdminKeys(); if (!ak) return;
    const missing = runs.filter(id => !ak.keys[id]);
    if (missing.length) return ($("#dvErr").textContent = `Publish first: ${missing.map(runName).join(", ")} isn't on the site yet.`);
    $("#dvSave").disabled = true; $("#dvSave").textContent = "Saving…";
    const keys = await accessKeys(ak, runs, stops), runNames = accessPlain(runs, stops);
    let j;
    if (guest){
      const v = $("#gEnd").value, now = new Date();
      const expires = v === "keep" ? x.expires : v === "today" ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime()
        : v === "24h" ? now.getTime() + 864e5 : v === "3d" ? now.getTime() + 3 * 864e5 : v === "7d" ? now.getTime() + 7 * 864e5 : 0;
      j = await adminApi("guests.save", {guest: {code: x ? x.code : "", pin, name, runs, stops, runNames, keys, expires, phone}});
    } else j = await adminApi("drivers.save", {section: "snow", driver: {id: x ? x.id : "", name, pin, runs, stops, runNames, keys, phone}});
    if (!j || !j.ok){ $("#dvSave").disabled = false; $("#dvSave").textContent = "Save"; $("#dvErr").textContent = j && j.error === "no free guest" ? "All 100 PINs for others are in use. End one first." : j && j.error === "pin taken" ? "Someone else already has that PIN. Tap 🎲 New." : j && j.error === "bad pin format" ? "PINs are 4 numbers, e.g. 4821." : apiErr(j); return; }
    if (guest && !x){ toast(`${name} is set up: PIN ${j.code}`, 5000);
      SHARE_CTX = {lists: sharedLists(runs, stops), link: HOSTED, pin: j.code, name, phone}; DV_TAB = "guests"; return openShareDialog(); }
    if (guest && x && j.code && j.code !== x.code) toast(`${name}'s PIN is now ${j.code}. Send it to them; the old one stopped working.`, 6000);
    else toast(`${name} saved. Their phone updates automatically.`, 3000);
    openDrivers();
  };
}
function endGuest(x){
  $("#dlgBody").innerHTML = `<h3>⏹ End ${esc(x.name)}'s access?</h3>
    <p>PIN <b>${esc(x.code)}</b> stops working right away, and that slot gets a brand-new PIN for the next person. Their phone loses access within 2 minutes.</p>
    <p style="font-size:14px;color:#6b7385">Their recorded stops stay in the spreadsheet.</p>
    <footer><button class="btn" id="geNo">Cancel</button><button class="btn danger" id="geYes">End access</button></footer>`;
  $("#geNo").onclick = () => openDrivers("guests");
  $("#geYes").onclick = async () => { $("#geYes").disabled = true; const j = await adminApi("guests.end", {code: x.code});
    if (!j || !j.ok) toast(apiErr(j) || "Couldn't end their access", 4000); else toast(x.name + "'s access ended"); openDrivers("guests"); };
}
const SEC_NAME = {snow: "Snow", disposal: "Disposal", commercial: "Commercial"};
function deleteDriver(x){
  const elsewhere = (x.sections || []).filter(k => k !== "snow");
  if (elsewhere.length){
    $("#dlgBody").innerHTML = `<h3>Remove ${esc(x.name)} from Snow?</h3>
      <p>${esc(x.name)} loses their Snow runs. They stay a driver in <b>${elsewhere.map(k => SEC_NAME[k]).join(" and ")}</b> with the same PIN (<b>${esc(x.pin)}</b>).</p>
      <p style="font-size:14px;color:#6b7385">Their completed stops stay in the spreadsheet.</p>
      <footer><button class="btn" id="ddNo">Cancel</button><button class="btn danger" id="ddYes">Remove from Snow</button></footer>`;
    $("#ddNo").onclick = () => openDrivers();
    $("#ddYes").onclick = async () => { $("#ddYes").disabled = true; const j = await adminApi("drivers.delete", {id: x.id, section: "snow"});
      if (!j || !j.ok){ toast(apiErr(j) || "Couldn't remove", 4000); return openDrivers(); }
      toast(x.name + " removed from Snow"); openDrivers(); };
    return;
  }
  $("#dlgBody").innerHTML = `<h3>🗑 Delete ${esc(x.name)}?</h3>
    <p>${esc(x.name)}'s PIN (<b>${esc(x.pin)}</b>) stops working right away. Their phone loses access the next time the app opens or within 2 minutes.</p>
    <p style="font-size:14px;color:#6b7385">Their completed stops stay in the spreadsheet.</p>
    <footer><button class="btn" id="ddNo">Cancel</button><button class="btn danger" id="ddYes">Yes, delete</button></footer>`;
  $("#ddNo").onclick = () => openDrivers();
  $("#ddYes").onclick = async () => { $("#ddYes").disabled = true; const j = await adminApi("drivers.delete", {id: x.id, section: "snow"});
    if (!j || !j.ok){ toast(apiErr(j) || "Couldn't delete", 4000); return openDrivers(); }
    toast(x.name + " deleted"); openDrivers(); };
}
// After new keys are published, every driver and guest needs their keys refreshed.
async function resaveDrivers(){
  const ak = await getAdminKeys(); if (!ak) return;
  const j = await adminApi("drivers.list"); if (!j || !j.ok) return toast("Couldn't update drivers: " + apiErr(j), 5000);
  for (const x of j.drivers || []) await adminApi("drivers.save", {driver: {...x, runNames: accessPlain(x.runs, x.stops), keys: await accessKeys(ak, x.runs, x.stops)}});
  const g = await adminApi("guests.list");
  if (g && g.ok) for (const x of g.guests || []) await adminApi("guests.save", {guest: {...x, runNames: accessPlain(x.runs, x.stops), keys: await accessKeys(ak, x.runs, x.stops)}});
  toast("Drivers updated with the new locks", 3000);
}
// Drivers: pick up changes the office makes (runs added/removed, PIN changed, driver deleted)
let RELOAD_AFTER_NAV = false;
async function refreshAccess(){
  if (!ACCESS || ACCESS.role !== "crew" || !window.__rmApi || ACCESS.offlineCheck) return;
  let j; try { j = await window.__rmApi({action: "login", pin: ACCESS.pin}, 10000); } catch(e){ return; }
  const save = v => { try { v ? localStorage.setItem("routemaps:access", JSON.stringify(v)) : localStorage.removeItem("routemaps:access"); } catch(e){} };
  if (j && !j.ok && (j.error === "bad pin" || j.error === "expired")){ save(null); toast("Your access was changed by the office", 3000); setTimeout(() => location.reload(), 1500); return; }
  if (!j || !j.ok) return;
  const nk = j.keys || {}, ok = ACCESS.keys || {};
  const same = Object.keys(nk).length === Object.keys(ok).length && Object.keys(nk).every(k => JSON.stringify(nk[k]) === JSON.stringify(ok[k]));
  save({role: "crew", name: j.name, keys: nk, logKey: j.logKey || "", pin: ACCESS.pin, runs: j.runs || [], kind: j.kind || "driver", driverName: j.driverName || "", truck: j.truck || "", canSubmit: j.canSubmit !== false, signedAt: ACCESS.signedAt});
  if (IS_HELPER && (j.canSubmit !== false) !== (ACCESS.canSubmit !== false)){ toast(j.canSubmit === false ? "Your driver set you to view only" : "You can now record work", 3000); setTimeout(() => location.reload(), 1500); return; }
  if (!same){ if (NAV.on) RELOAD_AFTER_NAV = true; else { toast("The office updated your runs", 2500); setTimeout(() => location.reload(), 1500); } }
}
setInterval(refreshAccess, 120000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshAccess(); });

// ---------- Settings (admin) ----------
const DSYNC_BOOKMARKLET = `javascript:(()=>{const s=document.createElement('script');s.charset='utf-8';s.src='${HOSTED}dsync.js?'+Date.now();document.body.appendChild(s)})()`;
const CSYNC_BOOKMARKLET = `javascript:(()=>{const s=document.createElement('script');s.charset='utf-8';s.src='${HOSTED}csync.js?'+Date.now();document.body.appendChild(s)})()`;
const SYNC_BOOKMARKLET = `javascript:(()=>{const s=document.createElement('script');s.charset='utf-8';s.src='${HOSTED}sync.js?'+Date.now();document.body.appendChild(s)})()`;
function openSettings(){
  const c = S.config || {};
  $("#dlgBody").innerHTML = `<h3>⚙ Settings</h3>
    <label style="display:block;font-weight:600;margin-top:6px">Completion log link (Google Apps Script)</label>
    <input id="stLog" value="${esc(c.logUrl || "")}" placeholder="https://script.google.com/macros/s/…/exec" style="width:100%;box-sizing:border-box;font-size:15px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;margin-top:4px">
    <p style="font-size:13.5px;color:#6b7385;margin:6px 0 14px">When set, crews signed in on their phones log each ✓ Done stop and photo to your Google Sheet. Publish after changing it.</p>
    <label style="display:block;font-weight:600">Sync from the snow database</label>
    <p style="font-size:14px;margin:4px 0 8px">Drag this button to your bookmarks bar once. Then open the snow database, log in, and click it.</p>
    <a href="${esc(SYNC_BOOKMARKLET)}" class="btn" style="display:inline-flex;cursor:grab" data-bm="1">⟳ Sync salt routes</a>
    <label style="display:block;font-weight:600;margin-top:14px">Sync from dispatch (East-West Disposal)</label>
    <p style="font-size:14px;margin:4px 0 8px">Drag this button to the bookmarks bar on an office computer. Open the dispatch page, log in, click it, and leave that tab open. It sends today's orders every minute.</p>
    <a href="${esc(DSYNC_BOOKMARKLET)}" class="btn" style="display:inline-flex;cursor:grab" data-bm="1">⟳ Sync dispatch</a>
    <label style="display:block;font-weight:600;margin-top:14px">Sync commercial routes (East-West Commercial)</label>
    <p style="font-size:14px;margin:4px 0 8px">Drag this button to the bookmarks bar. Open the commercial database (east-westservices.com/dba/commercial), log in, click it and press Sync now. It sends the M-F and MP M-S routes; tick "Keep checking" to re-send every 30 minutes while that tab is open.</p>
    <a href="${esc(CSYNC_BOOKMARKLET)}" class="btn" style="display:inline-flex;cursor:grab" data-bm="1">⟳ Sync commercial</a>
    <div class="row" style="gap:8px;margin-top:16px;flex-wrap:wrap"><button class="btn" id="stDrivers">👥 Manage drivers</button>
    <button class="btn danger" id="stReset">🔄 Reset everyone's access</button></div>
    <footer><button class="btn" id="stCancel">Cancel</button><button class="btn primary" id="stSave">Save</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  $("#stCancel").onclick = () => d.close();
  $("#dlgBody").querySelectorAll("[data-bm]").forEach(a => a.onclick = ev => { ev.preventDefault(); toast("Drag this button up to your bookmarks bar.", 3000); });
  $("#stReset").onclick = () => resetAccess();
  $("#stDrivers").onclick = () => openDrivers();
  $("#stSave").onclick = () => { const v = $("#stLog").value.trim(); commit(() => { S.config = {...(S.config || {}), logUrl: v}; }, {noFit: true}); d.close(); toast(v ? "Saved. Publish so crews get it." : "Saved."); };
}

// ---------- Completion log ----------
const LOGQ = "routemaps:logq"; let FLUSHING = false, warnedCrew = false;
const logUrl = () => (S.config && S.config.logUrl) || "";
// Drivers are already known by their PIN, so only the truck number is asked (once per phone).
const knownDriver = () => (ACCESS && ACCESS.role === "crew" && ACCESS.name) || "";
const IS_HELPER = !!(ACCESS && ACCESS.role === "crew" && ACCESS.kind === "helper");
const VIEW_ONLY = IS_HELPER && ACCESS.canSubmit === false;   // a helper who can look but not record work
const IS_DRIVER = !!(ACCESS && ACCESS.role === "crew" && (ACCESS.kind || "driver") === "driver");
let DR_DRAFT = null;   // what was typed/ticked in Truck & helpers while adding or messaging a helper
function askDriver(then){
  const d0 = lsGet("routemaps:driver") || {}, known = knownDriver();
  if (window.__SECTION === "disposal") return askTruckOnly(then, d0, known);   // disposal has no helpers
  if (IS_DRIVER && known && window.__rmApi) return askDriverCrew(then, d0, known);
  const field = "width:100%;box-sizing:border-box;font-size:17px;padding:11px 13px;border:1px solid var(--line);border-radius:10px";
  const helpers0 = Array.isArray(d0.helpers) && d0.helpers.length ? d0.helpers : [""];
  const hRow = (v, i) => `<div class="row hrow" style="gap:6px;margin-bottom:8px"><input class="drHelper" value="${esc(v)}" placeholder="Helper's First & Last Name" autocapitalize="words" style="${field};flex:1">${i ? `<button type="button" class="btn drHdel" title="Remove this helper" style="min-width:44px">✕</button>` : ""}</div>`;
  $("#dlgBody").innerHTML = `<h3>🚚 ${known ? "Truck & helpers" : "Who's driving?"}</h3>
    <p>${known ? `Hi ${esc(known)}, which truck are you in? It's saved on this phone and added to each completed stop.` : "Saved on this phone and added to each completed stop."}</p>
    <form id="drForm">${known ? "" : `<input id="drName" value="${esc(d0.name || "")}" placeholder="Your name" style="${field};margin-bottom:8px">`}
    <label style="display:block;font-weight:600;margin-bottom:4px">Truck #</label>
    <input id="drTruck" value="${esc(d0.truck || "")}" placeholder="Truck # (e.g. 208)" inputmode="text" style="${field};margin-bottom:12px">
    <label style="display:block;font-weight:600;margin-bottom:4px">Helper's First &amp; Last Name: <small style="font-weight:400;color:#6b7385">(leave blank if none)</small></label>
    <div id="drHelpers">${helpers0.map(hRow).join("")}</div>
    <button type="button" class="btn" id="drAddH">＋ Add another Helper</button>
    <p id="drErr" style="color:var(--danger);min-height:20px;margin:6px 0 0"></p>
    <footer>${then && then.skippable ? `<button class="btn" type="button" id="drSkip">Skip</button>` : ""}<button class="btn primary" type="submit">Save</button></footer></form>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); (known ? $("#drTruck") : $("#drName")).focus();
  const sk = $("#drSkip"); if (sk) sk.onclick = () => { d.close(); then(); };
  const wire = () => $("#drHelpers").querySelectorAll(".drHdel").forEach(b => b.onclick = () => b.closest(".hrow").remove());
  wire();
  $("#drAddH").onclick = () => { $("#drHelpers").insertAdjacentHTML("beforeend", hRow("", 1)); wire(); const all = $("#drHelpers").querySelectorAll(".drHelper"); all[all.length - 1].focus(); };
  $("#drForm").onsubmit = e => { e.preventDefault();
    const name = known || ($("#drName") ? $("#drName").value.trim() : ""), truck = $("#drTruck").value.trim();
    const helpers = [...$("#drHelpers").querySelectorAll(".drHelper")].map(x => x.value.trim().replace(/\s+/g, " ")).filter(Boolean);
    if (!name){ $("#drErr").textContent = "Type your name."; return $("#drName").focus(); }
    if (!truck){ $("#drErr").textContent = "Type your truck number."; return $("#drTruck").focus(); }
    lsSet("routemaps:driver", {name, truck, helpers}); d.close();
    if (IS_DRIVER && window.__rmApi) window.__rmApi({action: "crew.truck", pin: ACCESS.pin, truck, helpers}).catch(() => {});
    then && then(); };
}
// East-West Disposal: just the truck # (no helpers in disposal)
function askTruckOnly(then, d0, known){
  const field = "width:100%;box-sizing:border-box;font-size:17px;padding:11px 13px;border:1px solid var(--line);border-radius:10px";
  $("#dlgBody").innerHTML = `<h3>🚚 ${known ? "Truck" : "Who's driving?"}</h3>
    <p>${known ? `Hi ${esc(known)}, which truck are you in? It's saved on this phone and added to each completed stop.` : "Saved on this phone and added to each completed stop."}</p>
    <form id="drForm">${known ? "" : `<input id="drName" value="${esc(d0.name || "")}" placeholder="Your name" style="${field};margin-bottom:8px">`}
    <label style="display:block;font-weight:600;margin-bottom:4px">Truck #</label>
    <input id="drTruck" value="${esc(d0.truck || (ACCESS && ACCESS.truck) || "")}" placeholder="Truck # (e.g. 208)" inputmode="text" style="${field};margin-bottom:6px">
    <p id="drErr" style="color:var(--danger);min-height:20px;margin:6px 0 0"></p>
    <footer>${then && then.skippable ? `<button class="btn" type="button" id="drSkip">Skip</button>` : `<button class="btn" type="button" id="drCancel">Cancel</button>`}<button class="btn primary" type="submit">Save</button></footer></form>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); (known ? $("#drTruck") : $("#drName")).focus();
  const sk = $("#drSkip"); if (sk) sk.onclick = () => { d.close(); then(); };
  const cc = $("#drCancel"); if (cc) cc.onclick = () => d.close();
  $("#drForm").onsubmit = e => { e.preventDefault();
    const name = known || ($("#drName") ? $("#drName").value.trim() : ""), truck = $("#drTruck").value.trim();
    if (!name){ $("#drErr").textContent = "Type your name."; return $("#drName").focus(); }
    if (!truck){ $("#drErr").textContent = "Type your truck number."; return $("#drTruck").focus(); }
    lsSet("routemaps:driver", {name, truck, helpers: []}); d.close();
    if (IS_DRIVER && window.__rmApi) window.__rmApi({action: "crew.truck", pin: ACCESS.pin, truck, helpers: []}).catch(() => {});
    then && then(); };
}
// Drivers: truck # plus their helpers in one place. Each helper has their own PIN; tick who's riding today.
async function askDriverCrew(then, d0, known){
  const field = "width:100%;box-sizing:border-box;font-size:17px;padding:11px 13px;border:1px solid var(--line);border-radius:10px";
  const dr = DR_DRAFT || {truck: d0.truck || ACCESS.truck || "", today: Array.isArray(d0.helpers) ? d0.helpers.slice() : []}; DR_DRAFT = null;
  $("#dlgBody").innerHTML = `<h3>🚚 Truck &amp; helpers</h3>
    <p>Hi ${esc(known)}, which truck are you in, and who's riding with you today?</p>
    <form id="drForm"><label style="display:block;font-weight:600;margin-bottom:4px">Truck #</label>
    <input id="drTruck" value="${esc(dr.truck)}" placeholder="Truck # (e.g. 208)" inputmode="text" style="${field};margin-bottom:14px">
    <label style="display:block;font-weight:600">👷 Helpers <small style="font-weight:400;color:#6b7385">(tick who's with you today)</small></label>
    <small style="display:block;color:#6b7385;margin:2px 0 4px">Each helper signs in on their own phone with their own PIN and sees your runs.</small>
    <div id="drAcc"><p>Loading helpers…</p></div>
    <button type="button" class="btn" id="drAddH">＋ Add helper</button>
    <p id="drErr" style="color:var(--danger);min-height:20px;margin:6px 0 0"></p>
    <footer>${then && then.skippable ? `<button class="btn" type="button" id="drSkip">Skip</button>` : `<button class="btn" type="button" id="drCancel">Cancel</button>`}<button class="btn primary" type="submit">Save</button></footer></form>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); if (!dr.truck) $("#drTruck").focus();
  const sk = $("#drSkip"); if (sk) sk.onclick = () => { d.close(); then(); };
  const cc = $("#drCancel"); if (cc) cc.onclick = () => d.close();
  const ticked = () => [...$("#dlgBody").querySelectorAll(".drToday:checked")].map(x => x.dataset.name);
  const keep = () => { DR_DRAFT = {truck: $("#drTruck").value.trim(), today: ticked()}; };
  const again = () => askDriver(then);
  $("#drAddH").onclick = () => { keep(); addMyHelper(again, h => DR_DRAFT.today.push(h.name)); };
  $("#drForm").onsubmit = e => { e.preventDefault();
    const truck = $("#drTruck").value.trim(), helpers = ticked();
    if (!truck){ $("#drErr").textContent = "Type your truck number."; return $("#drTruck").focus(); }
    lsSet("routemaps:driver", {name: known, truck, helpers}); d.close();
    window.__rmApi({action: "crew.truck", pin: ACCESS.pin, truck, helpers}).catch(() => {});
    then && then(); };
  let j; try { j = await window.__rmApi({action: "crew.helpers", pin: ACCESS.pin}); } catch(e){}
  const box = $("#drAcc"); if (!box) return;
  const hs = (j && j.ok && j.helpers) || [], names = hs.map(h => h.name);
  const extra = dr.today.filter(n => names.indexOf(n) < 0);   // typed earlier, no PIN of their own
  box.innerHTML = (j && j.ok ? "" : `<p style="color:var(--danger);font-size:14px">Couldn't load your helpers. Check your signal.</p>`)
    + hs.map((h, i) => helperCard(h, i, dr.today.indexOf(h.name) > -1)).join("")
    + extra.map(n => `<label style="display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0;cursor:pointer"><input type="checkbox" class="drToday" data-name="${esc(n)}" checked style="width:22px;height:22px"><b>👷 ${esc(n)}</b> <small style="color:#6b7385">(no PIN)</small></label>`).join("")
    + (!hs.length && !extra.length && j && j.ok ? `<p style="color:#6b7385">No helpers yet.</p>` : "");
  box.querySelectorAll("[data-mhsend]").forEach(b => b.onclick = () => { keep(); sendHelperPin(hs[+b.dataset.mhsend], known, again); });
  box.querySelectorAll("[data-mhperm]").forEach(c => c.onchange = async () => { const h = hs[+c.dataset.mhperm]; c.disabled = true;
    let r; try { r = await window.__rmApi({action: "crew.setHelper", pin: ACCESS.pin, id: h.id, canSubmit: c.checked}); } catch(e){}
    c.disabled = false; if (!r || !r.ok){ c.checked = !c.checked; return toast("Couldn't change that. Check your signal.", 3500); }
    h.canSubmit = c.checked; toast(`${h.name}: ${c.checked ? "can record work" : "view only"}. Their phone updates within 2 minutes.`, 4000); });
}
// Phone's real GPS position for the log (never the property's own pin).
function gpsNow(){
  if (NAV.pos && Date.now() - (NAV.posT || 0) < 30000) return Promise.resolve(NAV.pos);
  try { const p = LIVEME.pos; if (p && Date.now() - p.t < 30000 && p.acc <= 100) return Promise.resolve(p); } catch(e){}
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(q => res({lat: q.coords.latitude, lng: q.coords.longitude, acc: q.coords.accuracy}), () => res(null), {enableHighAccuracy: true, timeout: 10000, maximumAge: 20000});
  });
}
async function logEvent(event, l, p, num, photo, extra = {}){
  if (event === "done" && !extra.start && l){ const mv = svcGet(l, num);   // the driver's own Start / End Service comes first
    if (mv){ const t1 = mv.e || extra.t || Date.now(); extra = {...extra, start: mv.s, stop: t1, service: svcDur(t1 - mv.s), startPos: mv.pos || null}; svcClear(l, num); arrivalClear(l, num); } }
  if (event === "done" && !extra.start && l){ const ar = arrivalFor(l, num);
    if (ar){ const t1 = extra.t || Date.now(); extra = {...extra, start: ar.t, stop: t1, service: svcDur(t1 - ar.t), startPos: {lat: ar.lat, lng: ar.lng}}; arrivalClear(l, num); } }
  if (!logUrl()) return;
  if (VIEW_ONLY && event !== "signout" && event !== "shiftend" && event !== "shiftstart" && event !== "signin") return;
  if (!CREW_PW){ if (!warnedCrew){ warnedCrew = true; toast("Saved on this phone. Sign in as crew to send it to the office log.", 3500); } return; }
  const dv = lsGet("routemaps:driver") || {};
  if (knownDriver()) dv.name = knownDriver();
  if (!dv.name && ACCESS && ACCESS.name) dv.name = ACCESS.name;   // never log a blank driver
  if (IS_HELPER){ dv.name = ACCESS.name + " · with " + ACCESS.driverName; dv.truck = dv.truck || ACCESS.truck || ""; }
  l = l || {name: ""}; p = p || {name: ""};
  const t = extra.t || Date.now();
  const g = extra.noGps ? null : (extra.pos || await gpsNow());
  const dist = g && hasLoc(p) ? Math.round(hav([g.lat, g.lng], [p.lat, p.lng])) : "";
  const e = {id: uid() + uid(), t, event, run: l.name, stop: num, name: p.name, address: p.address || "", driver: dv.name, truck: dv.truck || "", helpers: (dv.helpers || []).join(", "),
    lat: g ? +g.lat.toFixed(6) : "", lng: g ? +g.lng.toFixed(6) : "", acc: g && g.acc ? Math.round(g.acc) : "", dist: extra.dist ?? dist,
    onsite: extra.onsite || "", signedIn: (window.__ACCESS && window.__ACCESS.signedAt) || "", photo: photo || "", work: extra.work || "", missed: extra.missed || "", materials: extra.materials || "", comment: extra.comment || "",
    startT: extra.start || "", stopT: extra.stop || "", service: extra.service || ""};
  const si = lsGet("routemaps:signinPos"); if (si){ e.siLat = si.lat; e.siLng = si.lng; e.siT = si.t; }
  if (ACCESS && ACCESS.role === "crew" && ACCESS.pin) e.pin = ACCESS.pin;
  if (isDispLike()) e.section = window.__SECTION;   // goes on the "Disposal <date>" / "Commercial <date>" tab
  if (extra.disp) Object.assign(e, extra.disp);
  if (extra.draft){ e.draft = extra.draft; e.draftT = extra.draftT || ""; }   // Disposal "Save for later": one "In progress" row, replaced on submit
  if (extra.comm) Object.assign(e, extra.comm);                  // commercial: lifts, bags                  // bin size, service, bin #, material, COD
  { const sh = extra.shift || lsGet(SHIFT); if (sh){ e.shT = sh.t; e.shLat = sh.lat; e.shLng = sh.lng; } }   // "Shift start: map"
  if (extra.startPos){ e.stLat = extra.startPos.lat; e.stLng = extra.startPos.lng; }
  if (extra.wparts && extra.wparts.length){ e.wparts = JSON.stringify(extra.wparts); e.wid = extra.wid || ""; }   // work per property, for shared progress
  const q = lsGet(LOGQ) || []; q.push(e);
  try { localStorage.setItem(LOGQ, JSON.stringify(q)); } catch(err){ sendLog(e); return; }
  flushLog();
}
// Each entry stays queued on the phone until the script answers that it's saved (busy or no signal: try again shortly)
async function sendLog(e){
  const r = await fetch(logUrl(), {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify({...e, key: CREW_PW})});
  let j = null; try { j = await r.json(); } catch(err){ throw new Error("no reply"); }
  if (j && j.ok) return;
  if (!j || j.error === "busy" || j.error === "bad request") throw new Error((j && j.error) || "no reply");
  // anything else (e.g. view-only helper) can never be saved: drop it instead of blocking the queue
}
async function flushLog(){
  if (FLUSHING || !logUrl() || !CREW_PW || navigator.onLine === false) return;
  let q = lsGet(LOGQ) || []; if (!q.length) return;
  FLUSHING = true;
  let failed = false;
  for (const e of q){ try { await sendLog(e); const rest = (lsGet(LOGQ) || []).filter(x => x.id !== e.id); lsSet(LOGQ, rest); } catch(err){ failed = true; break; } }
  FLUSHING = false;
  if (failed) setTimeout(flushLog, 8000);   // the office script was busy: try again in a few seconds, not a minute
  const left = (lsGet(LOGQ) || []).length; if (!left && q.length) toast(`Sent ${q.length} update${q.length === 1 ? "" : "s"} to the office log`);
}
window.addEventListener("online", flushLog); setInterval(flushLog, 60000);
function markDone(l, p, i, on, det){
  const num = stopNum(p, i), d = getDone(l);
  if (on === undefined) on = !d.has(num);
  on ? d.add(num) : d.delete(num); setDone(l, d); if (on) stampDone(l, num);
  if (on) logEvent("done", l, p, num, "", det || {});
  return on;
}
// ---------- Work already done on a property this storm (every driver on the run, kept in step every 15 s) ----------
// Each scope item someone recorded as done shows as done for everyone; the rest is the checklist still to do.
// Phones only ask about their own runs, the script only answers for runs that changed, and nothing refreshes in Drive mode.
const WD = {map: {}, raw: {}, have: {}, busy: false, onChange: null};
const wdNorm = t => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
const wdCut = () => Math.max(Date.now() - stormHours() * 3600e3, lsGet("routemaps:stormReset") || 0);
// Kept per property (run + stop # + property name): two addresses that share a stop number stay separate
const wdK = (run, stop, name) => run + "|" + stop + "|" + wdNorm(name);
// Every "done" and every "reservice" (reset) in time order: a reset puts items back on the list until someone does them again
function wdBuild(){
  const m = {}, cut = wdCut(), ev = [];
  Object.keys(WD.raw).forEach(run => (WD.raw[run] || []).forEach(x => ev.push({run, s: x.s, n: x.n || "", w: x.w, r: x.r, t: x.t})));
  const me = wdMe();
  (lsGet("routemaps:wdLocal") || []).forEach(x => ev.push({run: x.run, s: x.stop, n: x.name || "", w: x.work, r: x.reset, t: x.t, mine: x.by === undefined || x.by === me}));   // this phone's own, straight away
  const mine = {};   // items the signed-in driver did themselves (still counted, i.e. not reserviced since)
  ev.filter(x => x.t >= cut).sort((a, b) => a.t - b.t).forEach(x => {
    const k = wdK(x.run, x.s, x.n), e = m[k] = m[k] || {}, o = mine[k] = mine[k] || {};
    if (x.r){ const del = i => { delete e[i]; delete o[i]; }; if (x.r === "*") Object.keys(e).forEach(del); else String(x.r).split(";").map(wdNorm).filter(Boolean).forEach(del); }
    else String(x.w || "").split(";").map(y => y.trim()).filter(Boolean).forEach(it => { const i = wdNorm(it); e[i] = 1; if (x.mine) o[i] = 1; });
  });
  Object.keys(m).forEach(k => { if (!Object.keys(m[k]).length) delete m[k]; });
  Object.keys(mine).forEach(k => { if (!Object.keys(mine[k]).length) delete mine[k]; });
  WD.mineNext = mine;
  return m;
}
function wdApply(){
  const m = wdBuild(); if (JSON.stringify(m) === JSON.stringify(WD.map) && JSON.stringify(WD.mineNext) === JSON.stringify(WD.mine)) return;
  WD.map = m; WD.mine = WD.mineNext || {}; renderSide();
  if (WD.onChange) try { WD.onChange(); } catch(e){}
}
async function wdPoll(){
  if (isDispLike() || WD.busy || document.hidden || (typeof NAV !== "undefined" && NAV.on)) return;
  if (!S.lists.length || !logUrl() || !(CREW_PW || (ACCESS && ACCESS.pin))) return;   // no runs on this phone: nothing to check
  WD.busy = true;
  try {
    let j = null; try { j = await apiCall({action: "work.get", key: CREW_PW || undefined, pin: ACCESS && ACCESS.pin || undefined, runs: S.lists.map(l => l.name), have: WD.have}, 10000); } catch(e){}
    if (!j || !j.ok) return;
    Object.keys(j.runs || {}).forEach(r => { WD.raw[r] = j.runs[r]; WD.have[r] = (j.t || {})[r] || Date.now(); });
    wdApply();
  } finally { WD.busy = false; }
}
// Quick share of finished items (no photo, no log row): retried a few times so it reaches the office even on weak signal
async function wdSend(l, num, parts, wid, tries = 0, t0 = Date.now()){
  if (!parts.length || !logUrl()) return;
  let j = null; try { j = await apiCall({action: "work.add", key: CREW_PW || undefined, pin: ACCESS && ACCESS.pin || undefined, run: l.name, stop: String(num), parts, wid, t: t0}, 12000); } catch(e){}
  if ((!j || !j.ok) && tries < 4) setTimeout(() => wdSend(l, num, parts, wid, tries + 1, t0), 4000 * (tries + 1));
}
// Reservice: put done items back on the list (for this phone now, for everyone through the office)
function wdReset(l, num, parts){
  if (!parts.length) return; const wid = uid() + uid(), t = Date.now();
  const a = (lsGet("routemaps:wdLocal") || []).filter(r => Date.now() - r.t < 48 * 3600e3);
  parts.forEach(x => a.push({run: l.name, stop: String(num), name: x.n, reset: x.r, t})); lsSet("routemaps:wdLocal", a);
  wdSend(l, num, parts, wid, 0, t); wdApply();
  if (!l.places.filter((q, k) => String(stopNum(q, k)) === String(num)).some(q => Object.keys(wdState(l, num, q.name)).length)){   // nothing left done: not done any more
    const d = getDone(l); if (d.has(String(num)) || d.has(num)){ d.delete(String(num)); d.delete(num); setDone(l, d); renderSide(); } }
}
// "Would you like to reservice this property?": pick what needs doing again (the tapped item, or everything done)
function reservicePrompt(l, num, places, pre, after, finish, left, reopen){
  const rows = []; places.forEach(q => { const st = wdState(l, num, q.name); scopeItems([q]).forEach(t => { if (st[wdNorm(t)]) rows.push({q, t}); }); });
  if (!rows.length){ if (finish) return finish(); return toast("Nothing has been done here yet"); }
  const host = $("#dlg").open ? $("#dlg") : document.body;
  const old = document.getElementById("resAsk"); if (old) old.remove();
  const ov = document.createElement("div"); ov.id = "resAsk";
  ov.style.cssText = "position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px";
  const multi = places.length > 1;
  ov.innerHTML = `<form class="resbox" style="background:#fff;color:#1f2430;border-radius:18px;padding:16px;width:min(440px,100%);box-shadow:0 8px 30px rgba(0,0,0,.3)">
      <b style="font-size:18px">↻ Would you like to reservice this property?</b>
      <div style="color:#6b7385;margin:4px 0 10px">Tick what you're servicing again. You can submit it again; nothing is reset and the work already done stays done.</div>
      <div style="display:flex;justify-content:flex-end"><a href="#" id="resAll">Select all</a></div>
      <div style="max-height:40vh;overflow:auto">${rows.map((r, i) => `<label style="display:flex;gap:10px;align-items:center;padding:8px 2px;border-bottom:1px solid #f0f2f5">
        <input type="checkbox" value="${i}" style="width:22px;height:22px;flex:none"><span>${esc(r.t)}${multi ? ` <small style="color:#6b7385">· ${esc(r.q.name)}</small>` : ""}</span></label>`).join("")}</div>
      ${finish ? `<button type="button" class="btn" id="resFinish" style="width:100%;margin-top:12px;justify-content:center;border-color:#188038;color:#188038">▶ Submit the rest (${left} not done yet)</button>` : ""}
      <div style="display:flex;gap:10px;margin-top:12px"><button type="button" class="btn" style="flex:1">Cancel</button><button type="submit" class="btn primary" style="flex:1">↻ Reservice</button></div></form>`;
  host.appendChild(ov);
  const bs = () => [...ov.querySelectorAll("input[type=checkbox]")];
  ov.querySelector("#resAll").onclick = e => { e.preventDefault(); const on = bs().some(b => !b.checked); bs().forEach(b => b.checked = on); };
  ov.querySelector("button[type=button]:not(#resFinish)").onclick = () => ov.remove();
  { const fb = ov.querySelector("#resFinish"); if (fb) fb.onclick = () => { ov.remove(); finish(); }; }
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  ov.querySelector("form").onsubmit = e => { e.preventDefault();
    const picked = bs().filter(b => b.checked).map(b => rows[+b.value]); if (!picked.length) return ov.remove();
    ov.remove(); if (reopen) reopen(picked.map(r => r.t)); if (after) after();   // no reset: the picked items open up for one more submit
  };
}
// Snow: every scope item at the stop is done (a stop with no listed items: marked done on this phone)
// Snow: the signed-in driver has personally done at least one scope item here (still counted) → their yellow "↻ Re-Service" button.
// Work by other drivers alone leaves it green "▶ See Scope".
function stopAnyDone(l, num){
  if (!l || !l.places) return false;
  const places = l.places.filter((q, k) => String(stopNum(q, k)) === String(num)); let items = 0;
  for (const q of places){ const it = scopeItems([q]); items += it.length; const o = (WD.mine || {})[wdK(l.name, num, q.name)] || {}; if (it.some(t => o[wdNorm(t)])) return true; }
  return !items && (getDone(l).has(num) || getDone(l).has(String(num)));
}
function stopAllDone(l, num){
  if (!l || !l.places) return false;
  const places = l.places.filter((q, k) => String(stopNum(q, k)) === String(num)); let any = false;
  for (const q of places){ const items = scopeItems([q]); if (!items.length) continue; any = true;
    const st = wdState(l, num, q.name); if (items.some(t => !st[wdNorm(t)])) return false; }
  return any ? true : getDone(l).has(num) || getDone(l).has(String(num));
}
// "↻ Re-Service" button (yellow): the only way to reopen finished snow work
document.addEventListener("click", ev => {
  const a = ev.target.closest && ev.target.closest("[data-resv]"); if (!a) return;
  ev.preventDefault(); ev.stopPropagation();
  const l = S.lists.find(x => x.name === a.dataset.resv); if (!l) return;
  const num = a.dataset.resvnum, places = l.places.filter((q, k) => String(stopNum(q, k)) === String(num));
  const i = l.places.findIndex((q, k) => String(stopNum(q, k)) === String(num)), p = l.places[i];
  const save = det => { markDone(l, p, i, true, det); renderSide(); };
  if (!places.some(q => scopeItems([q]).length)) return doneForm(l, places, num, save);   // nothing listed to pick: just submit again
  const left = places.reduce((n, q) => { const st = wdState(l, num, q.name); return n + scopeItems([q]).filter(t => !st[wdNorm(t)]).length; }, 0);
  const finish = left ? () => doneForm(l, places, num, save) : null;
  reservicePrompt(l, num, places, null, null, finish, left, items => doneForm(l, places, num, save, {allow: items}));
}, true);
document.addEventListener("click", ev => {
  const a = ev.target.closest && ev.target.closest("[data-wdres]"); if (!a) return;
  ev.preventDefault(); ev.stopPropagation();
  const l = S.lists.find(x => x.name === a.dataset.wdrun) || (findPlace(a.dataset.wdres) || {}).list; if (!l) return;
  const num = a.dataset.wdnum, places = l.places.filter((q, k) => String(stopNum(q, k)) === String(num));
  const one = places.filter(q => q.id === a.dataset.wdres);
  reservicePrompt(l, num, one.length ? one : places, null);
}, true);
// Who's signed in on this phone (PIN, else driver name), so "my work" stays personal if phones are shared
function wdMe(){ return String((ACCESS && ACCESS.pin) || (typeof knownDriver === "function" && knownDriver()) || (lsGet("routemaps:driver") || {}).name || ""); }
function wdLocalAdd(l, num, parts){
  if (!parts || !parts.length) return; const a = (lsGet("routemaps:wdLocal") || []).filter(r => Date.now() - r.t < 48 * 3600e3);
  parts.forEach(x => a.push({run: l.name, stop: String(num), name: x.n, work: x.w, t: Date.now(), by: wdMe()})); lsSet("routemaps:wdLocal", a); wdApply();
}
const wdState = (l, num, name) => WD.map[wdK(l.name, num, name)] || {};
// Under the salt box count: the scope as a checklist (done items ticked, the rest still to do)
function wdHtml(l, num, p){
  if (isDispLike() || !p) return "";
  const items = scopeItems([p]); if (!items.length) return "";
  const st = wdState(l, num, p.name), left = items.filter(t => !st[wdNorm(t)]).length;
  if (left === items.length) return "";   // nothing done yet: no checklist
  // only what's still left, to keep the card short
  return `<div class="wchk"><div class="wchk-h">${left ? `⏳ Not done yet (${left} of ${items.length})` : "✓ All work done"}</div>`
    + items.filter(t => !st[wdNorm(t)]).map(t => `<div class="wci">☐ ${esc(t)}</div>`).join("") + `</div>`;
}
setTimeout(wdPoll, 1500);
setInterval(wdPoll, 5000);   // light check (only runs that changed come back), so it can run often
document.addEventListener("visibilitychange", () => { if (!document.hidden) wdPoll(); });
// ---------- Completion form: scope of work, materials, comments ----------
const MATERIALS = ["Bulk Salt Used", "Salt Bags Used", "Ice Melt Bags Used", "Salt Box Empty/Needs Re-fill", "Re-filled Salt Box"];
// "#4 - Driveway; Parking; Walkways Notes: Salt Required" -> ["Driveway", "Parking", "Walkways"]
function scopeItems(places){
  for (const p of places){
    let t = noteOf(p); if (!t) continue;
    const named = /^#\s*\d+\s+(?!Start\b|End\b)[A-Za-z].*?\s+-\s+.*?\.\s+(.*)$/i.exec(t);   // "#1 Exhibition - OTG, Go Station. Plow; Salt"
    if (named) t = named[1];
    t = t.replace(/^#\s*\d+\s*(Start|End)?\s*(\([^)]*\))?\s*(\(incl\.[^)]*\))?\s*/i, "");
    t = t.replace(/^-\s*/, "").replace(/^\(incl\.[^)]*\)\s*/i, "");
    t = t.split(/\s+Notes?:/i)[0];
    // Experimental (2026-12-07 b): every part is its own line — split on ";" "," and "+" (not inside brackets). Old version split on ";" only.
    const items = t.split(/\s*(?:;|\+|,(?![^()]*\)))\s*/).map(x => x.trim().replace(/^[-•.\s]+|[.\s]+$/g, "")).filter(x => x && x.length > 1 && !/^empty$/i.test(x));
    if (items.length) return items;
  }
  return [];
}
// ---------- Service timer: Start / Stop per property (each Start→Stop is one service run in the log) ----------
const TIMERS = "routemaps:timers", tKey = (l, num) => l.id + "|" + num;
// Disposal has no per-stop service timer: ▶ Submit Work opens the checklist straight away (the shift timer stays)
const noSvcTimer = () => true;   // no on-screen service timer: time on site comes from the phone's GPS (see arrivals below)
// ---------- Arrivals: when the phone first comes within 60 m of a stop, remember the time; Submit Work uses it as "Service start" ----------
const ARR_KEY = "routemaps:arrive", ARR_IN = 60, ARR_OUT = 150;
function noteNear(pos){
  if (!pos || !(pos.acc < 100) || !S || !S.lists) return;
  const here = [pos.lat, pos.lng], now = Date.now(), A = lsGet(ARR_KEY) || {};
  let changed = false;
  S.lists.forEach(l => (l.places || []).forEach((p, i) => { if (!hasLoc(p)) return;
    const k = tKey(l, stopNum(p, i)), d = hav(here, [p.lat, p.lng]), a = A[k];
    if (d <= ARR_IN){ if (!a || now - a.last > 30 * 60000){ A[k] = {t: now, last: now, lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6)}; changed = true; } else if (now - a.last > 60000){ a.last = now; changed = true; } }
    else if (a && d > ARR_OUT && now - a.last > 3 * 60000){ delete A[k]; changed = true; } }));
  Object.keys(A).forEach(k => { if (now - A[k].last > 6 * 3600000){ delete A[k]; changed = true; } });
  if (changed) lsSet(ARR_KEY, A);
}
// ---------- Start / End Service (orange button under See Scope): both ask first; the times go with the submitted work ----------
const SVC_KEY = "routemaps:svcman";
const svcGet = (l, num) => { const v = (lsGet(SVC_KEY) || {})[tKey(l, num)]; return v && Date.now() - v.s < 12 * 3600000 ? v : null; };
function svcSet(l, num, v){ const A = lsGet(SVC_KEY) || {}; if (v) A[tKey(l, num)] = v; else delete A[tKey(l, num)]; lsSet(SVC_KEY, A); }
const svcClear = (l, num) => svcSet(l, num, null);
function svcBtnHtml(l, num, pid){
  const v = svcGet(l, num);
  if (!v) return `<button class="svcbtn" data-svc="${pid}" title="Start service"><i>⏱️</i>Start<br>Service</button>`;
  if (!v.e) return `<button class="svcbtn on" data-svc="${pid}" title="End service"><i>■</i>End<br>Service<small>from ${fmtClockT(v.s)}</small></button>`;
  return `<button class="svcbtn" data-svc="${pid}" title="Service ended"><i>✓</i>Service<br>ended<small>${fmtClockT(v.s)}–${fmtClockT(v.e)}</small></button>`;
}
function svcTap(l, num, p, after){
  const v = svcGet(l, num), name = (p && p.name) || "this property";
  if (!v || v.e){
    askYes(v ? "Start service again?" : "Start service?", (v ? "This replaces the earlier start and end times at " : "Start the service time at ") + name + "?", "⏱️ Start Service", () => {
      const nv = {s: Date.now()}; svcSet(l, num, nv); after && after(); toast("Service started at " + fmtClockT(nv.s));
      gpsNow().then(g => { if (!g) return; const cur = svcGet(l, num); if (cur && cur.s === nv.s){ cur.pos = {lat: +g.lat.toFixed(6), lng: +g.lng.toFixed(6)}; svcSet(l, num, cur); } });
    });
  } else {
    askYes("End service?", "End the service at " + name + "? Started " + fmtClockT(v.s) + ".", "■ End Service", () => {
      v.e = Date.now(); svcSet(l, num, v); after && after(); toast("Service ended · " + svcDur(v.e - v.s));
    });
  }
}
// Big yes / no box (easier to hit with gloves than the phone's own confirm)
function askYes(title, msg, yes, onYes){
  const host = $("#dlg").open ? $("#dlg") : document.body;
  const old = document.getElementById("yesAsk"); if (old) old.remove();
  const ov = document.createElement("div"); ov.id = "yesAsk";
  ov.style.cssText = "position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px";
  ov.innerHTML = `<div style="background:#fff;border-radius:18px;padding:18px;width:min(420px,100%);box-shadow:0 8px 30px rgba(0,0,0,.3)">
      <b style="font-size:20px">${esc(title)}</b><p style="margin:8px 0 14px;font-size:16px;color:#3c4352">${esc(msg)}</p>
      <div style="display:flex;gap:10px"><button type="button" class="btn" data-n style="flex:1;min-height:52px;font-size:17px">Cancel</button>
      <button type="button" class="btn" data-y style="flex:1;min-height:52px;font-size:17px;background:#e8710a;border-color:#e8710a;color:#fff;font-weight:700">${esc(yes)}</button></div></div>`;
  host.appendChild(ov);
  ov.querySelector("[data-n]").onclick = () => ov.remove();
  ov.querySelector("[data-y]").onclick = () => { ov.remove(); onYes(); };
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
}
function arrivalFor(l, num){ const a = (lsGet(ARR_KEY) || {})[tKey(l, num)]; return a && Date.now() - a.t < 4 * 3600000 ? a : null; }
function arrivalClear(l, num){ const A = lsGet(ARR_KEY) || {}; delete A[tKey(l, num)]; lsSet(ARR_KEY, A); }
const timerGet = (l, num) => noSvcTimer() ? 0 : ((lsGet(TIMERS) || {})[tKey(l, num)] || 0);
function timerStart(l, num){ if (noSvcTimer()) return; const t = lsGet(TIMERS) || {}, k = tKey(l, num); t[k] = Date.now(); lsSet(TIMERS, t);
  gpsNow().then(g => { if (!g) return; const tp = lsGet("routemaps:timerPos") || {}; tp[k] = {lat: +g.lat.toFixed(6), lng: +g.lng.toFixed(6)}; lsSet("routemaps:timerPos", tp); });   // "Service start: map"
}
function timerClear(l, num){ const t = lsGet(TIMERS) || {}; delete t[tKey(l, num)]; lsSet(TIMERS, t); }
const svcDur = ms => { const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + " h " : "") + (h || m ? m + " min " : "") + x + " sec"; };
const fmtClock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
function timerBtnHtml(l, num, attrs){
  const t0 = timerGet(l, num);
  if (!t0 && !isDispLike() && stopAnyDone(l, num)) return `<button ${attrs.replace(/class="([^"]*)"/, 'class="$1 resv"').replace(/data-ptimer="[^"]*"/, "")} data-resv="${esc(l.name)}" data-resvnum="${esc(num)}">↻ Re-Service</button>`;
  return t0 ? `<button ${attrs.replace(/class="([^"]*)"/, 'class="$1 run"')}>■ Stop &amp; record · <span data-tclock="${t0}">${fmtClock(Date.now() - t0)}</span></button>`
            : `<button ${attrs}>${isDispLike() ? "▶ Submit Work" : "▶ See Scope"}</button>`;
}
setInterval(() => document.querySelectorAll("[data-tclock]").forEach(e => e.textContent = fmtClock(Date.now() - +e.dataset.tclock)), 1000);
const fmtClockT = t => new Date(t).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
// ---------- East-West Disposal: Submit Work checklist (bin size, service, material, COD, bin #, photos/comments) ----------
const D_SIZES = ["4", "6", "8", "10", "14", "20", "25", "40", "50"];
const D_SERVICES = ["Placement", "Pick-Up", "Exchange", "Dump & Return", "Weight & Load"];
const D_MATERIALS = ["Dirt", "Brick", "Concrete", "Bulk", "Mixed", "Metal/Scrap"];
const D_COMPANIES = ["East-West", "Black River"];
const D_MIXED = ["Waste", "Inert"];   // Mixed asks which one
// ---------- W&L (Weight & Load) timer: a button under 📷 on each disposal stop; tap to start, tap to pause, time adds up ----------
const WLK = "routemaps:wl";
const wlGet = (l, num) => (lsGet(WLK) || {})[tKey(l, num)] || null;
const wlMs = w => !w ? 0 : (w.acc || 0) + (w.run ? Date.now() - w.run : 0);
function wlToggle(l, num){ const all = lsGet(WLK) || {}, k = tKey(l, num), w = all[k] || {acc: 0, run: 0};
  if (w.run){ w.acc = (w.acc || 0) + Date.now() - w.run; w.run = 0; } else w.run = Date.now();
  all[k] = w; lsSet(WLK, all); return w; }
function wlTake(l, num){ const all = lsGet(WLK) || {}, k = tKey(l, num), ms = wlMs(all[k]); delete all[k]; lsSet(WLK, all); return ms; }
function wlBtnHtml(l, num, attrs){ const w = wlGet(l, num), ms = wlMs(w);
  return w && w.run ? `<button ${attrs} data-wlrun="1" title="Pause the W&L timer">■ W&amp;L <span data-tclock="${Date.now() - ms}">${fmtClock(ms)}</span></button>`
    : `<button ${attrs} title="${ms ? "Resume" : "Start"} the Weight &amp; Load timer">⏱ W&amp;L${ms ? " " + fmtClock(ms) : ""}</button>`; }
document.addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("[data-wl]"); if (!b) return;
  ev.preventDefault(); ev.stopPropagation(); const f = findPlace(b.dataset.wl); if (!f) return;
  const num = stopNum(f.place, f.index), w = wlToggle(f.list, num);
  document.querySelectorAll(`[data-wl="${f.place.id}"]`).forEach(x => { const a = x.id === "nvWL" ? `type="button" class="btn wlbtn" id="nvWL" data-wl="${f.place.id}"` : `type="button" class="wlbtn" data-wl="${f.place.id}"`; x.outerHTML = wlBtnHtml(f.list, num, a); });
  toast(w.run ? "⏱ W&L timer started" : "⏸ W&L timer paused at " + fmtClock(w.acc));
}, true);
// East-West Commercial Submit Work: 1. number of lifts, 2. number of bags (both required), then photos and comments
function commForm(l, places, num, onSave){
  const p0 = places[0], fld = "width:100%;box-sizing:border-box;font-size:20px;padding:12px;border:1px solid var(--line);border-radius:10px";
  let photos = 0;
  $("#dlgBody").innerHTML = `<style>.dreq{color:var(--danger)}</style>
    <h3>✓ Submit Work · #${esc(num)}</h3><p style="margin-top:0"><b>${esc(p0.name)}</b><br><small style="color:#6b7385">${esc(p0.address || "")}</small></p>
    <form id="cfForm">
      <b>1. Number of lifts <span class="dreq">*</span></b>
      <input id="cfLifts" type="number" inputmode="numeric" min="0" step="1" placeholder="How many lifts?" style="${fld};margin:6px 0 12px">
      <b>2. Number of bags <span class="dreq">*</span></b>
      <input id="cfBags" type="number" inputmode="numeric" min="0" step="1" placeholder="How many bags?" style="${fld};margin:6px 0 12px">
      <b>3. Photos and comments</b> <small style="color:#6b7385">optional</small>
      <div style="display:flex;gap:8px;align-items:center;margin:6px 0"><button type="button" class="btn" id="cfPhoto">📷 Add photos</button><span id="cfPhotoN" style="color:#6b7385;font-size:14px"></span></div>
      <textarea id="cfCom" placeholder="Comments for the office (optional)" style="width:100%;box-sizing:border-box;min-height:70px;margin-top:4px;border:1px solid var(--line);border-radius:10px;padding:10px;font-size:15px"></textarea>
      <p id="cfMiss" style="color:var(--danger);min-height:20px;margin:8px 0 0;font-size:14px"></p>
      <footer><button class="btn" type="button" id="cfCancel">Cancel</button><button class="btn primary" type="submit" id="cfGo" disabled>✓ Submit Work</button></footer></form>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  const f = $("#cfForm"), num0 = el => /^\d+$/.test(el.value.trim());
  const missing = () => [num0($("#cfLifts")) ? "" : "number of lifts", num0($("#cfBags")) ? "" : "number of bags"].filter(Boolean);
  const check = () => { const m = missing(); $("#cfGo").disabled = !!m.length; $("#cfMiss").textContent = m.length ? "Still needed: " + m.join(", ") + "." : ""; };
  f.addEventListener("input", check); check(); setTimeout(() => $("#cfLifts").focus(), 50);
  $("#cfPhoto").onclick = () => takePhoto(l, p0, num, n => { photos += n; $("#cfPhotoN").textContent = photos + " photo" + (photos === 1 ? "" : "s") + " added"; });
  $("#cfCancel").onclick = () => d.close();
  f.onsubmit = e => {
    e.preventDefault(); if (missing().length){ check(); return; }
    const lifts = String(+$("#cfLifts").value.trim()), bags = String(+$("#cfBags").value.trim());
    d.close();
    onSave({work: "Lifts " + lifts + " · Bags " + bags, missed: "", materials: "", comment: $("#cfCom").value.trim(), comm: {cLifts: lifts, cBags: bags}});
  };
}
function dispForm(l, places, num, onSave){
  const t0 = timerGet(l, num), p0 = places[0];
  const chips = (name, list, suffix) => `<div style="display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px">${list.map(v => `<label class="dchip"><input type="radio" name="${name}" value="${esc(v)}"><span>${esc(v)}${suffix || ""}</span></label>`).join("")}</div>`;
  const fld = "width:100%;box-sizing:border-box;font-size:17px;padding:11px 12px;border:1px solid var(--line);border-radius:10px";
  const phKey = tKey(l, num); let photos = (lsGet("routemaps:dphotos") || {})[phKey] || 0;   // photos already taken for this stop count too
  $("#dlgBody").innerHTML = `<style>.dchip{position:relative;cursor:pointer}.dchip input{position:absolute;opacity:0;pointer-events:none}
      .dchip span{display:inline-block;min-width:44px;text-align:center;padding:10px 14px;border:1.5px solid var(--line);border-radius:12px;font-weight:600;font-size:15px;background:#fff}
      .dchip input:checked+span{background:#1a73e8;border-color:#1a73e8;color:#fff}.dreq{color:var(--danger)}</style>
    <h3>✓ Submit Work · #${esc(num)}</h3><p style="margin-top:0"><b>${esc(p0.name)}</b><br><small style="color:#6b7385">${esc(p0.address || "")}</small></p>
    ${t0 ? `<p style="background:#e6f4ea;border:1px solid #b7e1c1;border-radius:10px;padding:8px 10px;margin:0 0 8px">⏱ Service run: <b><span data-tclock="${t0}">${fmtClock(Date.now() - t0)}</span></b> (started ${fmtClockT(t0)}). Submitting stops the timer.</p>` : ""}
    <form id="dfForm">
      <b>1. Bin size <span class="dreq">*</span></b>${chips("size", D_SIZES, " yd").replace(/<\/div>$/, `<label class="dchip"><input type="radio" name="size" value="Custom"><span>Custom bin size</span></label></div>`)}
      <input id="dfCustom" type="text" inputmode="text" autocomplete="off" placeholder="Custom bin size (e.g. 30 yd)" style="${fld};display:none;margin:-4px 0 12px">
      <b>2. Service <span class="dreq">*</span></b>${chips("svc", D_SERVICES)}
      <b>Company <span class="dreq">*</span></b>${chips("co", D_COMPANIES)}
      ${wlMs(wlGet(l, num)) ? `<p style="background:#fff4e5;border:1px solid #f5c98b;border-radius:10px;padding:8px 10px;margin:-4px 0 12px">⏱ W&amp;L timer: <b>${fmtClock(wlMs(wlGet(l, num)))}</b>. Submitting stops it and saves the time.</p>` : ""}
      <b>3. Material <span class="dreq">*</span></b>${chips("mat", D_MATERIALS)}
      <div id="dfMixed" style="display:none;margin:-6px 0 0"><small style="color:#6b7385">Mixed: is it Waste or Inert? <span class="dreq">*</span></small>${chips("mix", D_MIXED)}</div>
      <b>4. Payment (COD)</b> <small style="color:#6b7385">optional</small>
      <div style="position:relative;margin:6px 0 12px"><span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);font-size:17px;color:#6b7385">$</span>
        <input id="dfCod" type="text" inputmode="decimal" placeholder="Amount collected" style="${fld};padding-left:26px"></div>
      <b id="dfBinL">5. Bin number <span class="dreq">*</span></b>
      <input id="dfBin" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" placeholder="Required before you can submit" style="${fld};margin:6px 0 12px">
      <div id="dfBinOutW" style="display:none"><b>Bin Out # <span class="dreq">*</span></b>
      <input id="dfBinOut" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" placeholder="Bin you left on site" style="${fld};margin:6px 0 12px"></div>
      <b>6. Dump Site</b> <small style="color:#6b7385">optional</small>
      <input id="dfDump" type="text" list="dfDumpL" autocomplete="off" placeholder="Where the load went (pick or type)" style="${fld};margin:6px 0 12px">
      <datalist id="dfDumpL">${DUMPS.map(x => `<option value="${esc(x.n)}">`).join("")}</datalist>
      <div style="display:flex;align-items:center;gap:10px;margin:-4px 0 12px"><button type="button" class="btn" id="dfWtEdit">⚖️ Dump Weight</button><span id="dfWtV" style="color:#6b7385;font-size:14.5px">optional</span></div>
      <b>7. Photos <span class="dreq">*</span> and comments</b>
      <div style="display:flex;gap:8px;align-items:center;margin:6px 0"><button type="button" class="btn" id="dfPhoto">📷 Add photos</button><button type="button" class="btn" id="dfTicket">🧾 Take Photo of Dump Ticket</button></div>
      <div style="margin:0 0 6px"><span id="dfTicketN" style="color:#6b7385;font-size:14px"></span> <span id="dfPhotoN" style="color:#6b7385;font-size:14px">${photos ? photos + " photo" + (photos === 1 ? "" : "s") + " added" : "At least 1 photo required"}</span></div>
      <textarea id="dfCom" placeholder="Comments for the office (optional)" style="width:100%;box-sizing:border-box;min-height:70px;margin-top:4px;border:1px solid var(--line);border-radius:10px;padding:10px;font-size:15px"></textarea>
      <p id="dfMiss" style="color:var(--danger);min-height:20px;margin:8px 0 0;font-size:14px"></p>
      <footer style="flex-wrap:wrap"><button class="btn" type="button" id="dfCancel">Cancel</button><button class="btn" type="button" id="dfSave">💾 Save for later</button><button class="btn primary" type="submit" id="dfGo" disabled>✓ Submit Work</button></footer></form>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  const f = $("#dfForm"), val = n => (f.querySelector(`input[name=${n}]:checked`) || {}).value || "";
  // Saved progress: drivers rarely have everything at once, so whatever's filled in is kept on the phone until they submit
  const DRK = "routemaps:dispDraft", drAll = () => lsGet(DRK) || {}, TXT = ["dfCustom", "dfCod", "dfBin", "dfBinOut", "dfDump", "dfCom"];
  const drSave = () => { const a = drAll(), o = a[phKey] || {}, x = {t: Date.now(), weight, did: o.did || "", dt: o.dt || 0}; ["size", "svc", "co", "mat", "mix"].forEach(n => x[n] = val(n)); TXT.forEach(id => x[id] = $("#" + id).value);
    a[phKey] = x; lsSet(DRK, a); return x; };
  // What's filled in so far, as a one-line summary for the office's "In progress" row
  const partial = () => { const cs = $("#dfCustom").value.trim(), sz = val("size") === "Custom" ? (cs ? cs + " (custom)" : "") : val("size") ? val("size") + " yd" : "";
    const b1 = $("#dfBin").value.trim(), b2 = exch() ? $("#dfBinOut").value.trim() : "", dump = $("#dfDump").value.trim(), cod = $("#dfCod").value.trim().replace(/[^0-9.]/g, "");
    const mat = val("mat") === "Mixed" ? "Mixed" + (val("mix") ? " – " + val("mix") : "") : val("mat");
    const bits = [val("svc"), sz, exch() ? (b1 || b2 ? "Bin In " + (b1 || "?") + " / Out " + (b2 || "?") : "") : b1 ? "Bin " + b1 : "", weight ? "Dump weight " + weight : "", dump ? "Dump: " + dump : "", val("co")].filter(Boolean);
    return {work: "📝 Saved for later: " + (bits.join(" · ") || "nothing filled in yet"), missed: missing().join(", "), materials: mat + (cod ? (mat ? " · " : "") + "COD $" + cod : ""), comment: $("#dfCom").value.trim(),
      disp: {dService: val("svc"), dSize: sz, dBin: b1, dBinOut: b2, dDump: dump, dWeight: weight, dCompany: val("co"), dMaterial: mat, dCod: cod}}; };
  const drClear = () => { const a = drAll(); delete a[phKey]; lsSet(DRK, a); };
  let weight = "";
  const missing = () => { const m = [];
    if (!val("size")) m.push("bin size"); if (val("size") === "Custom" && !$("#dfCustom").value.trim()) m.push("the custom bin size");
    if (!val("svc")) m.push("service"); if (!val("mat")) m.push("material");
    if (val("mat") === "Mixed" && !val("mix")) m.push("Waste or Inert");
    if (!val("co")) m.push("company");
    if (!$("#dfBin").value.trim()) m.push(exch() ? "Bin In #" : "bin number"); if (exch() && !$("#dfBinOut").value.trim()) m.push("Bin Out #");
    if (!photos) m.push("a photo"); return m; };
  const exch = () => val("svc") === "Exchange";
  // Exchange: two bin numbers (Bin In # first: the bin picked up; Bin Out #: the bin left on site). Dump Weight: optional, only when the button is pressed
  const wtShow = () => { $("#dfWtV").innerHTML = weight ? `<b style="color:#1f2430">${esc(weight)}</b> · tap to change` : "optional"; };
  const askWt = () => askQty("⚖️ Dump Weight", weight, q => { if (q !== null) weight = q; wtShow(); drSave(); check(); }, "Optional: leave blank if you don't have it");
  const svcUi = () => { const x = exch(); $("#dfBinL").innerHTML = (x ? "5. Bin In #" : "5. Bin number") + ' <span class="dreq">*</span>'; $("#dfBinOutW").style.display = x ? "" : "none";
    $("#dfBin").placeholder = x ? "Bin you picked up" : "Required before you can submit"; wtShow(); };
  const check = () => { const m = missing(); $("#dfGo").disabled = !!m.length; $("#dfMiss").textContent = m.length ? "Still needed: " + m.join(", ") + "." : ""; };
  f.querySelectorAll("input[name=size]").forEach(r => r.onchange = () => { const o = $("#dfCustom"), on = val("size") === "Custom"; o.style.display = on ? "" : "none"; if (on) o.focus(); check(); });
  f.querySelectorAll("input[name=mat]").forEach(r => r.onchange = () => { $("#dfMixed").style.display = val("mat") === "Mixed" ? "" : "none"; check(); });
  f.querySelectorAll("input[name=svc]").forEach(r => r.addEventListener("change", svcUi));
  $("#dfWtEdit").onclick = e => { e.preventDefault(); askWt(); };
  // bring back saved progress for this stop
  { const x = drAll()[phKey]; if (x){
      ["size", "svc", "co", "mat", "mix"].forEach(n => { const r = x[n] && [...f.querySelectorAll(`input[name=${n}]`)].find(b => b.value === x[n]); if (r) r.checked = true; });
      TXT.forEach(id => { if (x[id]) $("#" + id).value = x[id]; }); weight = x.weight || "";
      $("#dfCustom").style.display = val("size") === "Custom" ? "" : "none"; $("#dfMixed").style.display = val("mat") === "Mixed" ? "" : "none";
      $("#dfMiss").insertAdjacentHTML("beforebegin", `<p style="background:#e8f0fe;border:1px solid #c6dafc;border-radius:10px;padding:8px 10px;margin:8px 0 0;font-size:14px">📝 Your saved progress from ${fmtClockT(x.t)} is filled in.</p>`); } }
  f.addEventListener("input", drSave); f.addEventListener("change", drSave);
  $("#dfSave").onclick = () => {
    const x = drSave(); if (!x.did){ x.did = uid() + uid(); x.dt = Date.now(); const a = drAll(); a[phKey] = x; lsSet(DRK, a); }
    logEvent("progress", l, p0, num, "", {...partial(), draft: x.did, draftT: x.dt, noGps: false});   // the office sees it as "In progress"
    d.close(); toast("💾 Saved and sent to the office. Open Submit Work again to finish it."); renderSide(); };
  let tickets = (lsGet("routemaps:dtickets") || {})[phKey] || 0;
  const tkTxt = () => { $("#dfTicketN").textContent = tickets ? "🧾 " + tickets + " dump ticket photo" + (tickets === 1 ? "" : "s") + " ·" : ""; }; tkTxt();
  $("#dfTicket").onclick = () => takePhoto(l, p0, num, n => { tickets += n; tkTxt(); }, "ticket");
  // W&L timer was used on this stop → Weight & Load is picked for Service (the driver can still change it)
  if (wlMs(wlGet(l, num))){ const r = f.querySelector('input[name=svc][value="Weight &amp; Load"], input[name=svc][value="Weight & Load"]'); if (r) r.checked = true; }
  f.addEventListener("input", check); f.addEventListener("change", check); svcUi(); check();
  $("#dfPhoto").onclick = () => takePhoto(l, p0, num, n => { photos += n; $("#dfPhotoN").textContent = photos + " photo" + (photos === 1 ? "" : "s") + " added"; check(); });
  $("#dfCancel").onclick = () => d.close();
  f.onsubmit = e => {
    e.preventDefault(); const m = missing(); if (m.length){ check(); return; }
    const cs = $("#dfCustom").value.trim(), size = val("size") === "Custom" ? cs + (/^\d+(\.\d+)?$/.test(cs) ? " yd" : "") + " (custom)" : val("size") + " yd";
    const svc = val("svc"), mat = val("mat") === "Mixed" ? "Mixed – " + val("mix") : val("mat");
    const dr0 = drAll()[phKey] || {};
    { const c = lsGet("routemaps:dphotos") || {}; delete c[phKey]; lsSet("routemaps:dphotos", c); const c2 = lsGet("routemaps:dtickets") || {}; delete c2[phKey]; lsSet("routemaps:dtickets", c2); }   // next submit for this stop needs its own photo
    drClear();
    const wl = wlTake(l, num), wlTxt = wl ? svcDur(wl) : "";
    document.querySelectorAll(".wlbtn").forEach(x => { const f2 = findPlace(x.dataset.wl); if (f2 && f2.list.id === l.id && stopNum(f2.place, f2.index) === num) x.outerHTML = wlBtnHtml(l, num, x.id === "nvWL" ? `type="button" class="btn wlbtn" id="nvWL" data-wl="${x.dataset.wl}"` : `type="button" class="wlbtn" data-wl="${x.dataset.wl}"`); });
    const cod = $("#dfCod").value.trim().replace(/[^0-9.]/g, ""), bin = $("#dfBin").value.trim(), binOut = svc === "Exchange" ? $("#dfBinOut").value.trim() : "";
    const dump = $("#dfDump").value.trim(), co = val("co"), wt = weight;
    d.close();
    const det = {work: svc + " · " + size + (binOut ? " · Bin In " + bin + " / Out " + binOut : " · Bin " + bin) + (wt ? " · Dump weight " + wt : "") + (tickets ? " · 🧾 ticket" : "") + (dump ? " · Dump: " + dump : "") + " · " + co + (wlTxt ? " · W&L " + wlTxt : ""),
      missed: "", materials: mat + (cod ? " · COD $" + cod : ""), comment: $("#dfCom").value.trim(),
      disp: {dService: svc, dSize: size, dBin: bin, dBinOut: binOut, dDump: dump, dWeight: wt, dCompany: co, dMaterial: mat, dCod: cod, dWL: wlTxt}};
    if (dr0.did){ det.draft = dr0.did; det.draftT = dr0.dt; }   // replaces the "In progress" row
    if (t0){ const t1 = Date.now(), tp = lsGet("routemaps:timerPos") || {}, k = tKey(l, num);
      Object.assign(det, {start: t0, stop: t1, service: svcDur(t1 - t0), startPos: tp[k] || null}); delete tp[k]; lsSet("routemaps:timerPos", tp); timerClear(l, num); }
    onSave(det);
  };
}
function doneForm(l, places, num, onSave, opts = {}){
  if (window.__SECTION === "disposal") return dispForm(l, places, num, onSave);
  if (window.__SECTION === "commercial") return commForm(l, places, num, onSave);
  const t0 = timerGet(l, num);
  const items = scopeItems(places), p0 = places[0];
  const notes = (noteOf(places.find(p => /Notes?:/i.test(noteOf(p))) || p0).split(/Notes?:/i)[1] || "").trim();
  const cb = (name, label, i) => `<label style="display:flex;gap:10px;align-items:flex-start;padding:8px 2px;border-bottom:1px solid #f0f2f5;cursor:pointer">
      <input type="checkbox" name="${name}" value="${i}" style="width:22px;height:22px;flex:none;margin-top:1px"><span>${esc(label)}</span></label>`;
  // which property each scope item belongs to (a stop can hold two addresses), and whether it's already done there
  const owner = items.map(t => places.find(q => scopeItems([q]).some(x => wdNorm(x) === wdNorm(t))) || p0);
  const doneBy = () => items.map((t, i) => wdState(l, num, owner[i].name)[wdNorm(t)] || null);
  $("#dlgBody").innerHTML = `<h3>✓ Record Progress · Stop ${esc(num)}</h3><p style="margin-top:0"><b>${esc(p0.name)}</b></p>
    ${t0 ? `<p style="background:#e6f4ea;border:1px solid #b7e1c1;border-radius:10px;padding:8px 10px;margin:0 0 8px">⏱ Service run: <b><span data-tclock="${t0}">${fmtClock(Date.now() - t0)}</span></b> (started ${fmtClockT(t0)}). Saving stops the timer.</p>` : ""}
    <form id="dfForm">
    ${items.length ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><b>Work completed</b><a href="#" id="dfAll">Select all</a></div>
      <div style="border:1px solid var(--line);border-radius:10px;padding:0 10px;margin:6px 0 10px;max-height:32vh;overflow:auto">${items.map((t, i) => cb("work", t, i)).join("")}</div>` : ""}
    <b>Materials</b>
    <div style="border:1px solid var(--line);border-radius:10px;padding:0 10px;margin:6px 0 10px">${MATERIALS.map((t, i) => cb("mat", t, i)).join("")}</div>
    <b>Comments</b>
    <textarea id="dfCom" placeholder="Anything the office should know (blocked lot, cars in the way, damage…)" style="width:100%;box-sizing:border-box;min-height:80px;margin-top:6px;border:1px solid var(--line);border-radius:10px;padding:10px;font-size:15px"></textarea>
    <div class="dfgrid" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:10px"><button class="btn" type="button" id="dfPhoto">📷 Add photo</button><button class="btn" type="button" id="dfNotes" ${notes ? "" : "disabled"}>${notes ? "📝 Notes" : "📝 No notes"}</button></div>
    <small id="dfPhotoN" style="color:#6b7385;display:block;margin-top:4px"></small>
    <p id="dfNeed" style="color:var(--danger);font-weight:600;min-height:0;margin:6px 0 0"></p>
    <footer class="dfgrid" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px"><button class="btn" type="button" id="dfCancel">Cancel</button><button class="btn primary" type="submit">✓ Submit</button></footer></form>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  // Bulk salt / salt bags / ice melt: ticking one asks how much (full keyboard); OK keeps it ticked even if blank, Cancel un-ticks it
  const QTY = {};
  $("#dfForm").querySelectorAll("input[name=mat]").forEach(b => { const i = +b.value; if (/Empty|Re-filled/i.test(MATERIALS[i])) return;   // salt box items are just ticks, no quantity
    const lab = b.nextElementSibling;
    b.onchange = () => { if (!b.checked){ delete QTY[i]; lab.textContent = MATERIALS[i]; return; }
      askQty(MATERIALS[i], QTY[i] || "", q => {
        if (q === null){ b.checked = false; delete QTY[i]; lab.textContent = MATERIALS[i]; return; }   // Cancel: not used
        if (q){ QTY[i] = q; lab.innerHTML = esc(MATERIALS[i]) + ` <b style="color:#1a73e8">· ${esc(q)}</b>`; }   // OK with an amount
        else { delete QTY[i]; lab.textContent = MATERIALS[i]; } }); };                                            // OK, left blank: still used
  });
  // Work already done this storm: ticked, greyed out and locked so nobody records it twice
  // Tapping a greyed item asks "Would you like to reservice this property?" (it snowed again, sidewalk needs a second pass…)
  const allow = new Set((opts.allow || []).map(wdNorm));   // done items picked for reservice: open for one more submit (nothing is reset)
  const lockDone = () => { const db = doneBy(); $("#dfForm").querySelectorAll("input[name=work]").forEach(b => { const v = db[+b.value], lab = b.closest("label"), sp = b.nextElementSibling;
      if (v && allow.has(wdNorm(items[+b.value]))){ if (!lab.classList.contains("dfres")){ b.disabled = false; b.checked = true; lab.classList.remove("dfdone"); lab.classList.add("dfres"); lab.onclick = null; lab.style.cursor = "pointer";
          const sm = sp.querySelector("small"); if (sm) sm.remove(); sp.insertAdjacentHTML("beforeend", ` <small style="color:#b06000;font-weight:700">· ↻ reservice</small>`); } return; }
      if (!v){ if (lab.classList.contains("dfdone")){ b.checked = false; b.disabled = false; lab.classList.remove("dfdone"); lab.style.cursor = "pointer"; lab.onclick = null;
          const sm = sp.querySelector("small"); if (sm) sm.remove(); } return; }
      b.checked = true; b.disabled = true; lab.classList.add("dfdone"); lab.style.cursor = "pointer";
      if (!sp.querySelector("small")) sp.insertAdjacentHTML("beforeend", ` <small>· already done · tap to reservice</small>`);
      lab.onclick = e => { e.preventDefault(); reservicePrompt(l, num, places, items[+b.value], null, null, 0, picked => { picked.forEach(t => allow.add(wdNorm(t))); lockDone(); }); }; }); };
  lockDone(); WD.onChange = () => { if ($("#dfForm")) lockDone(); else WD.onChange = null; }; wdPoll();
  const all = $("#dfAll"); if (all) all.onclick = e => { e.preventDefault(); const bs = [...$("#dfForm").querySelectorAll("input[name=work]:not(:disabled)")]; const on = bs.some(b => !b.checked); bs.forEach(b => b.checked = on); all.textContent = on ? "Clear all" : "Select all"; };
  $("#dfCancel").onclick = () => d.close();
  { const nb = $("#dfNotes"); if (nb && notes) nb.onclick = () => {   // the property's notes, big and easy to read
      const host = $("#dlg"), ov = document.createElement("div"); ov.id = "notesAsk";
      ov.style.cssText = "position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px";
      ov.innerHTML = `<div style="background:#fff;color:#1f2430;border-radius:18px;padding:16px;width:min(440px,100%);box-shadow:0 8px 30px rgba(0,0,0,.3)"><b style="font-size:18px">📝 Notes · ${esc(p0.name)}</b>
        <div style="font-size:17px;line-height:1.45;margin:10px 0 14px;white-space:pre-wrap;max-height:55vh;overflow:auto">${esc(notes)}</div><button type="button" class="btn primary" style="width:100%">OK</button></div>`;
      ov.onclick = e => { if (e.target === ov || e.target.closest("button")) ov.remove(); }; host.appendChild(ov); }; }
  // A photo is required for every submit (photos taken from the 📷 button count too)
  const phKey = tKey(l, num); let photos = (lsGet("routemaps:dphotos") || {})[phKey] || 0;
  const phTxt = () => { $("#dfPhotoN").textContent = photos ? photos + " photo" + (photos === 1 ? "" : "s") + " added" : ""; }; phTxt();
  $("#dfPhoto").onclick = () => takePhoto(l, p0, num, n => { photos = (lsGet("routemaps:dphotos") || {})[phKey] || (photos + n); phTxt(); $("#dfNeed").textContent = ""; });
  $("#dfForm").onsubmit = e => {
    e.preventDefault(); const f = $("#dfForm");
    const work = [...f.querySelectorAll("input[name=work]:checked:not(:disabled)")].map(b => items[+b.value]);   // only what THIS driver did
    const missed = items.filter((t, i) => !f.querySelector(`input[name=work][value="${i}"]`).checked);            // still not done by anyone
    const mats = [...f.querySelectorAll("input[name=mat]:checked")].map(b => MATERIALS[+b.value] + (QTY[+b.value] ? ": " + QTY[+b.value] : ""));
    if (!photos && logUrl()){ $("#dfNeed").textContent = "📷 Add a photo before submitting."; $("#dfPhoto").focus(); return; }   // every submit needs a photo
    { const c = lsGet("routemaps:dphotos") || {}; delete c[phKey]; lsSet("routemaps:dphotos", c); }   // the next visit needs its own photo
    d.close();
    const det = {work: work.join("; "), missed: missed.join("; "), materials: mats.join("; "), comment: $("#dfCom").value.trim()};
    const parts = places.map(q => ({n: q.name || "", w: work.filter(t => owner[items.indexOf(t)] === q).join("; ")})).filter(x => x.w);
    det.wparts = parts; det.wid = uid() + uid(); wdLocalAdd(l, num, parts);
    wdSend(l, num, parts, det.wid);   // tell the other phones right away, before the photo uploads
    if (t0){ const t1 = Date.now(), tp = lsGet("routemaps:timerPos") || {}, k = tKey(l, num);
      Object.assign(det, {start: t0, stop: t1, service: svcDur(t1 - t0), startPos: tp[k] || null}); delete tp[k]; lsSet("routemaps:timerPos", tp); timerClear(l, num); }
    onSave(det);
  };
}
// Small "How much?" box over the open form; the text field brings up the full keyboard
function askQty(label, val, done, sub){
  const host = $("#dlg").open ? $("#dlg") : document.body;
  const old = document.getElementById("qtyAsk"); if (old) old.remove();
  const ov = document.createElement("div"); ov.id = "qtyAsk";
  ov.style.cssText = "position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px";
  ov.innerHTML = `<form style="background:#fff;border-radius:18px;padding:16px;width:min(420px,100%);box-shadow:0 8px 30px rgba(0,0,0,.3)">
      <b style="font-size:18px">${esc(label)}</b><div style="color:#6b7385;margin:4px 0 10px">${esc(sub || "Quantity")}</div>
      <input type="text" inputmode="text" autocomplete="off" enterkeyhint="done" style="width:100%;box-sizing:border-box;font-size:20px;padding:12px;border:1.5px solid #c4c9d4;border-radius:12px">
      <div style="display:flex;gap:10px;margin-top:12px"><button type="button" class="btn" style="flex:1">Cancel</button><button type="submit" class="btn primary" style="flex:1">OK</button></div></form>`;
  host.appendChild(ov);
  const inp = ov.querySelector("input"); inp.value = val; setTimeout(() => inp.focus(), 50);
  const end = q => { ov.remove(); done(q); };
  ov.querySelector("form").onsubmit = e => { e.preventDefault(); end(inp.value.trim()); };
  ov.querySelector("button[type=button]").onclick = () => end(null);
}
// Marks a stop done (with the form) or undoes it; cb(on) after.
function completeStop(l, p, i, cb){
  const num = stopNum(p, i);
  if (getDone(l).has(num) && !timerGet(l, num)){ markDone(l, p, i, false); return cb(false); }
  const places = l.places.filter((q, k) => stopNum(q, k) === num);
  doneForm(l, places.length ? places : [p], num, det => { markDone(l, p, i, true, det); cb(true); });
}
// 📷 first asks: take a picture now, or upload from the gallery
function takePhoto(l, p, num, onAdded, kind){
  const host = $("#dlg").open ? $("#dlg") : document.body;   // inside an open form, or the form would block it
  const old = document.getElementById("photoAsk"); if (old) old.remove();
  const ov = document.createElement("div"); ov.id = "photoAsk";
  ov.style.cssText = "position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;padding:16px;padding-bottom:calc(16px + env(safe-area-inset-bottom))";
  const B = "display:block;width:100%;font:600 18px system-ui,sans-serif;padding:16px;border-radius:14px;border:0;margin-top:10px;cursor:pointer";
  ov.innerHTML = `<div style="background:#fff;border-radius:18px;padding:14px;width:min(420px,100%);box-shadow:0 8px 30px rgba(0,0,0,.3)">
    <div style="font:600 15px system-ui,sans-serif;color:#5f6368;text-align:center;padding:4px 0 2px">${kind === "ticket" ? "🧾 Dump ticket" : "Photo"} for stop ${esc(String(num))}</div>
    <button type="button" data-pa="cam" style="${B};background:#1a73e8;color:#fff">📷 Take a Picture</button>
    <button type="button" data-pa="gal" style="${B};background:#e8f0fe;color:#174ea6">🖼️ Upload From Gallery</button>
    <button type="button" data-pa="x" style="${B};background:#f1f3f4;color:#3c4043">Cancel</button></div>`;
  ov.onclick = e => { const b = e.target.closest("[data-pa]"); if (!b && e.target !== ov) return; ov.remove();
    if (b && b.dataset.pa !== "x") pickPhotos(l, p, num, onAdded, b.dataset.pa === "cam", kind); };
  host.appendChild(ov);
}
function pickPhotos(l, p, num, onAdded, camera, kind){
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
  if (camera) inp.setAttribute("capture", "environment"); else inp.multiple = true;   // camera: one shot at a time; gallery: pick several
  inp.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0"; ($("#dlg").open ? $("#dlg") : document.body).appendChild(inp);   // inside an open form, or the page would block it
  setTimeout(() => inp.remove(), 10 * 60000);
  inp.onchange = async () => {
    const files = [...(inp.files || [])]; inp.remove(); if (!files.length) return;
    let ok = 0, bad = 0;
    for (const f of files){
      try {
        const img = await createImageBitmap(f, {imageOrientation: "from-image"}); const k = Math.min(1, 1280 / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        const b64 = c.toDataURL("image/jpeg", .7).split(",")[1];
        logEvent("photo", l, p, num, b64, kind === "ticket" ? {work: "🧾 Dump ticket", comment: "Dump ticket"} : {}); ok++;
      } catch(e){ bad++; }
    }
    if (ok) toast(kind === "ticket" ? "🧾 Dump ticket saved for stop " + num : ok === 1 ? "📷 Photo saved for stop " + num : "📷 " + ok + " photos saved for stop " + num);
    if (bad) toast(bad === 1 ? "Couldn't read that photo" : "Couldn't read " + bad + " photos");
    if (ok){ const ck = kind === "ticket" ? "routemaps:dtickets" : "routemaps:dphotos", c = lsGet(ck) || {}, k = tKey(l, num); c[k] = (c[k] || 0) + ok; lsSet(ck, c); }   // a ticket isn't the site photo
    if (ok && onAdded) onAdded(ok);
  };
  inp.click();
}

// ---------- Storm progress ----------
let progTimer = null;
async function showProgress(){
  const hrs = lsGet("routemaps:proghrs") || 12;
  $("#dlgBody").innerHTML = `<h3>📊 Storm progress</h3>
    <div class="row" style="gap:8px;align-items:center;margin-bottom:8px"><span>Show the last</span>
      <select id="pgH" style="font-size:15px;padding:6px 8px;border:1px solid var(--line);border-radius:8px">${[6,12,24,48].map(h => `<option value="${h}" ${h == hrs ? "selected" : ""}>${h} hours</option>`).join("")}</select>
      <button class="btn" id="pgRefresh">↻</button></div>
    <div id="pgBody" style="max-height:60vh;overflow:auto"><p>Loading…</p></div>
    <footer><button class="btn danger" id="pgClear">🧹 Clear</button><button class="btn primary" id="pgClose">Close</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  const stop = () => { clearInterval(progTimer); progTimer = null; };
  $("#pgClear").onclick = () => { stop(); clearProgress(); };
  $("#pgClose").onclick = () => { stop(); d.close(); }; d.addEventListener("close", stop, {once: true});
  $("#pgH").onchange = () => { lsSet("routemaps:proghrs", +$("#pgH").value); loadProgress(); };
  $("#pgRefresh").onclick = loadProgress;
  loadProgress(); stop(); progTimer = setInterval(loadProgress, 60000);
}
const fmtT = t => new Date(t).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
const stormHours = () => lsGet("routemaps:proghrs") || 12;
// Progress counts from the later of: the time window, or the last "Clear" (this phone or shared by the admin).
function cutoff(since, rows){
  let c = Math.max(since, lsGet("routemaps:stormReset") || 0);
  (rows || []).forEach(r => { if (r.event === "reset" && r.t > c) c = r.t; });
  return c;
}
async function fetchLog(since){
  if (!logUrl() || !CREW_PW) return null;
  try { const r = await fetch(logUrl() + "?key=" + encodeURIComponent(CREW_PW) + "&since=" + since); const j = await r.json(); return j.ok ? j.rows : null; } catch(e){ return null; }
}
// Stops already serviced on THIS run (this phone + every truck in the log), within the storm window.
async function serviced(l){
  const out = new Map(), t = getDoneT(l), d = getDone(l);
  d.forEach(n => out.set(n, {t: (t[n] && t[n].t) || null, by: (t[n] && t[n].by) || "this phone"}));
  const rows = await fetchLog(Date.now() - stormHours() * 3600e3), cut = cutoff(Date.now() - stormHours() * 3600e3, rows);
  (rows || []).filter(r => r.event === "done" && r.run === l.name && r.t >= cut).forEach(r => {
    const n = String(r.stop), cur = out.get(n), by = r.driver ? r.driver + (r.truck ? " (" + r.truck + ")" : "") : "another truck";
    if (!cur || !cur.t || r.t > cur.t) out.set(n, {t: r.t, by});
  });
  return out;
}
function servicedPrompt(l, sv){
  return new Promise(resolve => {
    const st = navStops(l), list = st.filter(s => sv.has(s.num));
    const left = st.filter(s => !sv.has(s.num) && s.target).length;
    $("#dlgBody").innerHTML = `<h3>⚠ Already serviced on this run</h3>
      <p><b>${list.length}</b> of ${st.length} stops on <b>${esc(l.name)}</b> are already done:</p>
      <div style="max-height:40vh;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:4px 10px;margin-bottom:8px">${list.map(s => { const v = sv.get(s.num);
        return `<div style="padding:7px 0;border-bottom:1px solid var(--line)"><b>#${esc(s.num)} ${esc(s.places[0].name)}</b><br><small style="color:#6b7385">✓ ${v.t ? fmtT(v.t) + " · " : ""}${esc(v.by)}</small></div>`; }).join("")}</div>
      <p style="font-size:14px;color:#6b7385">Only this run counts. The same property on another run isn't affected.</p>
      <footer style="flex-wrap:wrap"><button class="btn" id="svCancel">Cancel</button><button class="btn" id="svAll">Service all again</button>
        <button class="btn primary" id="svSkip" ${left ? "" : "disabled"}>${left ? `Skip them · drive ${left} left` : "Nothing left to drive"}</button></footer>`;
    const dl = $("#dlg"); if (!dl.open) dl.showModal();
    const done = v => { dl.close(); resolve(v); };
    $("#svCancel").onclick = () => done("cancel"); $("#svAll").onclick = () => done("all"); $("#svSkip").onclick = () => done("skip");
  });
}
async function driveRun(l){
  if (uiPref("ptr")) compassStart();   // first thing in the Drive tap: iPhone only lets a page ask for the compass straight from a tap
  if (!(await askLocation(true))) return;
  NAV.sv = null;   // Drive starts straight away (no "already serviced" check)
  startNav(l);
}

function clearProgress(){
  const shared = ADMIN && logUrl() && CREW_PW;
  $("#dlgBody").innerHTML = `<h3>🧹 Clear storm progress?</h3>
    <p>This starts a fresh count for a new storm:</p>
    <ul style="padding-left:20px;line-height:1.6;margin:6px 0 10px">
      <li>Removes every ✓ Done mark on <b>this phone</b>, on all runs.</li>
      ${shared ? "<li>Resets Storm progress <b>for every truck</b>, counting from now.</li>" : "<li>Storm progress on this phone counts from now. <span style='color:#6b7385'>(Only an admin can reset it for every truck.)</span></li>"}
      <li><b>Nothing is deleted from the spreadsheet.</b> Every arrival and completion stays on record.</li></ul>
    <p style="font-weight:600">This can't be undone.</p>
    <footer><button class="btn" id="cpNo">Cancel</button><button class="btn danger" id="cpYes">Yes, clear progress</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  $("#cpNo").onclick = () => showProgress();
  $("#cpYes").onclick = () => {
    const now = Date.now();
    S.lists.forEach(l => setDone(l, new Set()));
    lsSet("routemaps:stormReset", now);
    if (shared) logEvent("reset", {name: "Storm resets"}, {name: "Storm progress cleared", address: ""}, "", "", {t: now, noGps: true});
    renderSide(); toast(shared ? "Storm progress cleared for everyone" : "Progress cleared on this phone", 3000);
    showProgress();
  };
}

async function loadProgress(){
  const box = $("#pgBody"); if (!box) return;
  const since = Date.now() - (+$("#pgH").value) * 3600e3;
  let rows = null, note = "";
  if (logUrl() && CREW_PW){ rows = await fetchLog(since); if (!rows) note = "Couldn't reach the log. Showing this phone only."; }
  else note = logUrl() ? "Sign in as crew to see every truck." : "The completion log isn't set up yet, so this shows this phone only.";
  const byRun = {}, cut = cutoff(since, rows);
  if (rows) rows.filter(r => r.t >= cut).forEach(r => { const b = byRun[r.run] = byRun[r.run] || {entries: [], photos: 0};
    if (r.event === "done") b.entries.push(r); if (r.event === "photo") b.photos++; });
  const items = S.lists.map(l => {
    const st = navStops(l); if (!st.length) return "";
    let entries, photos = 0;
    if (rows){ const b = byRun[l.name] || {entries: [], photos: 0}; entries = b.entries; photos = b.photos; }
    else { const t = getDoneT(l); entries = [...getDone(l)].map(n => { const s = st.find(x => x.num === n); return {stop: n, name: s ? s.places[0].name : "", t: t[n] && t[n].t, driver: (t[n] && t[n].by) || ""}; }); }
    const doneSet = new Set(entries.map(e => String(e.stop)));
    const n = st.filter(s => doneSet.has(s.num)).length, pct = Math.round(100 * n / st.length);
    entries = entries.slice().sort((a, b) => (+a.stop || 0) - (+b.stop || 0) || (a.t || 0) - (b.t || 0));
    const rowsHtml = entries.map(e => `<div style="display:flex;gap:10px;padding:6px 0;border-top:1px solid #f0f2f5;font-size:14px">
        <span style="font-weight:700;min-width:34px">#${esc(e.stop)}</span><span style="flex:1;min-width:0">${esc(e.name || "")}<br>
        <small style="color:#6b7385">${e.t ? fmtT(e.t) : ""}${e.driver ? " · " + esc(e.driver) + (e.truck ? " (" + esc(e.truck) + ")" : "") : ""}</small>
        ${e.missed ? `<small style="color:#c5221f;display:block">Not done: ${esc(e.missed)}</small>` : ""}${e.materials ? `<small style="display:block"><span class="saltico"></span>${esc(e.materials)}</small>` : ""}${e.comment ? `<small style="display:block">💬 ${esc(e.comment)}</small>` : ""}</span></div>`).join("");
    return `<details style="padding:8px 4px;border-bottom:1px solid var(--line)" ${entries.length ? "open" : ""}>
      <summary style="cursor:pointer;list-style:none">
        <div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:15px">${esc(l.name)}</b><span style="white-space:nowrap;font-weight:700">${n}/${st.length}</span></div>
        <div style="height:8px;background:#eef1f5;border-radius:6px;margin:6px 0;overflow:hidden"><div style="height:100%;width:${pct}%;background:${pct === 100 ? "#188038" : l.color}"></div></div>
        <small style="color:#6b7385">${entries.length ? entries.length + " done" : "Not started"}${photos ? ` · 📷 ${photos}` : ""}</small></summary>
      ${rowsHtml}${entries.length ? "" : ""}<div style="margin-top:6px"><button class="btn" data-pgopen="${l.id}" style="min-height:34px;padding:4px 10px;font-size:13px">Open run ›</button></div></details>`;
  }).join("");
  const openState = new Set([...box.querySelectorAll("details")].filter(d => d.open).map(d => d.querySelector("[data-pgopen]").dataset.pgopen));
  const first = !box.querySelector("details");
  const cutNote = cut > since ? `<p style="font-size:14px;color:#6b7385;margin-top:0">Counting from ${fmtT(cut)}, when progress was last cleared.</p>` : "";
  box.innerHTML = (note ? `<p style="font-size:14px;color:#6b7385;margin-top:0">${esc(note)}</p>` : "") + cutNote + items +
    `<p style="font-size:13px;color:#6b7385">Updated ${fmtT(Date.now())}. Refreshes every minute. Photos are in the Google Sheet.</p>`;
  if (!first) box.querySelectorAll("details").forEach(d => { d.open = openState.has(d.querySelector("[data-pgopen]").dataset.pgopen); });
  box.querySelectorAll("[data-pgopen]").forEach(el => el.onclick = () => { $("#dlg").close(); ui.openList = el.dataset.pgopen; render(); fitList(getList(ui.openList)); });
}

// ---------- Routing: Mapbox (live traffic) first, then the two free servers, then Google Maps ----------
const ROUTERS = ["https://router.project-osrm.org", "https://routing.openstreetmap.de/routed-car"];
// Toll roads: avoided unless the driver turns on "Tolls" in Drive mode (kept on this phone)
const tollsOk = () => lsGet("routemaps:tolls") === true;
const noToll = path => tollsOk() ? path : path + (path.includes("?") ? "&" : "?") + "exclude=toll";
// Mapbox answers in the same shape as the free servers. Its live-traffic profile takes A→B routes (2 points), which is what Drive mode asks for.
const mbUrl = path => { const m = /^\/route\/v1\/driving\/([^?]+)\?(.*)$/.exec(path); if (!m || m[1].split(";").length !== 2) return "";
  const extra = /steps=true/.test(m[2]) ? "&voice_instructions=true&banner_instructions=true&voice_units=metric&annotations=congestion" : "";
  return "https://api.mapbox.com/directions/v5/mapbox/driving-traffic/" + m[1] + "?" + m[2] + extra + (tollsOk() ? "" : "&exclude=toll") + (window.__LANG === "es" ? "&language=es" : "") + "&access_token=" + MAPBOX_TOKEN; };
// Ask Mapbox first; the main free server joins after 1.5 s and the backup after 3 s (or straight away if Mapbox can't be used).
// First good answer wins and the rest are cancelled.
async function osrm(path, ms = 7000){
  const ctrls = [];
  const one = (url, delay, isMB) => new Promise((res, rej) => setTimeout(async () => {
    if (ctrls.done) return rej(new Error("done"));
    const c = new AbortController(); ctrls.push(c); const t = setTimeout(() => c.abort(), ms);
    try { const r = await fetch(url, isMB ? {signal: c.signal, referrerPolicy: "no-referrer-when-downgrade", credentials: "omit"} : {signal: c.signal});
      if (isMB && (r.status === 401 || r.status === 403)) MB_OFF = true;
      const j = await r.json(); clearTimeout(t);
      if (j.code === "Ok" && j.routes && j.routes.length){ if (isMB) j.src = "mapbox"; res(j); } else rej(new Error(j.code || "No route")); }
    catch(e){ clearTimeout(t); rej(e); }
  }, delay));
  const mb = !MB_OFF && MAPBOX_TOKEN ? mbUrl(path) : "", gap = mb ? 1500 : 0;
  const tries = (mb ? [one(mb, 0, true)] : []).concat(ROUTERS.map((b, i) => one(b + noToll(path), gap + i * 1500)));
  if (!tollsOk()) tries.push(one(ROUTERS[0] + path, gap + 4500));   // last resort if no toll-free route comes back
  try { const j = await Promise.any(tries); return j; }
  catch(e){ throw new Error("No route"); }
  finally { ctrls.done = true; ctrls.forEach(c => { try { c.abort(); } catch(e){} }); }
}
// Whole-run drive time, stops in order (cached per route shape)
const RUNT = lsGet("routemaps:runt") || {};
async function runTime(l){
  const st = navStops(l).filter(s => s.target); if (st.length < 2) return null;
  const key = st.map(s => s.target.lat.toFixed(4) + "," + s.target.lng.toFixed(4)).join(";");
  const old = RUNT[l.id] && RUNT[l.id].key === key ? RUNT[l.id] : null;
  if (old && (old.src !== "mapbox" ? MB_OFF : Date.now() - (old.t || 0) < 120 * 60000)) return old;   // traffic run time: refreshed at most every 2 hours
  let r = null;
  if (!MB_OFF) try { r = await runTimeMB(st); r.key = key; } catch(e){ r = null; }
  if (!r){ if (old) return old;
    const j = await osrm(`/route/v1/driving/${st.map(s => s.target.lng + "," + s.target.lat).join(";")}?overview=false`, 15000);
    r = {key, dur: j.routes[0].duration, dist: j.routes[0].distance, legs: j.routes[0].legs.map(x => x.duration), nums: st.map(s => s.num), t: Date.now()}; }
  RUNT[l.id] = r; lsSet("routemaps:runt", RUNT); return r;
}
// Mapbox live traffic takes 3 points per request, so the run goes in overlapping pieces (A-B-C, C-D-E, …), 4 at a time
async function runTimeMB(st){
  const pts = st.map(s => s.target.lng.toFixed(6) + "," + s.target.lat.toFixed(6)), parts = [];
  for (let i = 0; i < pts.length - 1; i += 2) parts.push(pts.slice(i, i + 3));
  const out = new Array(parts.length);
  for (let i = 0; i < parts.length; i += 4) await Promise.all(parts.slice(i, i + 4).map(async (pp, k) => {
    const r = await fetch("https://api.mapbox.com/directions/v5/mapbox/driving-traffic/" + pp.join(";") + "?overview=false&access_token=" + MAPBOX_TOKEN,
      {referrerPolicy: "no-referrer-when-downgrade", credentials: "omit"});
    if (r.status === 401 || r.status === 403) MB_OFF = true;
    const j = await r.json(); if (j.code !== "Ok" || !j.routes || !j.routes.length) throw new Error("no route");
    out[i + k] = j.routes[0]; }));
  const legs = out.flatMap(x => x.legs.map(g => g.duration));
  return {dur: out.reduce((a, x) => a + x.duration, 0), dist: out.reduce((a, x) => a + x.distance, 0), legs, nums: st.map(s => s.num), t: Date.now(), src: "mapbox"};
}
function showRunTime(l){
  runTime(l).then(r => { const el = $("#runTime"); if (!r || !el || ui.openList !== l.id) return;
    el.innerHTML = `⏱ About <b>${fmtTime(r.dur)}</b> of driving · ${fmtDist(r.dist)} for ${r.nums.length} stops in order <span style="color:#6b7385">(time on site not included)</span>`; el.style.display = "block"; }).catch(() => {});
}
function runLeft(etaToStop){
  const r = NAV.runt, s = curStop(); if (!r || !s) return null;
  const k = r.nums.indexOf(s.num); if (k < 0) return null;
  return etaToStop + r.legs.slice(k).reduce((a, b) => a + b, 0);
}

// ---------- "New version available": check the website every few minutes, offer a one-tap reload ----------
const APP_VER = "2026-12-11 z2";   // keep in step with the version shown in ☰ (the check reads that line from the website)
let verBusy = false, verShown = false;
async function checkUpdate(){
  if (verBusy || verShown || !/^https?:$/.test(location.protocol) || !navigator.onLine) return; verBusy = true;
  try {
    const r = await fetch(location.pathname + "?v=" + Date.now(), {cache: "no-store"}); if (!r.ok) return;
    const m = /App version (\d{4}-\d{2}-\d{2} [a-z0-9]+)/.exec(await r.text());
    if (m && m[1] !== APP_VER){
      // update by itself when nothing is in progress (no Drive mode, no open form, nothing being typed); otherwise offer the button
      let tried = ""; try { tried = sessionStorage.getItem("routemaps:updTo") || ""; } catch(e){}
      const ae = document.activeElement, typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
      const busy = (typeof NAV !== "undefined" && NAV.on) || ($("#dlg") && $("#dlg").open) || typing || document.visibilityState !== "visible";
      if (!busy && tried !== m[1]){ try { sessionStorage.setItem("routemaps:updTo", m[1]); } catch(e){} toast("Updating the app…", 2000);
        try { await fetch(location.pathname, {cache: "reload"}); } catch(e){}   // refresh the saved copy first, so the reload opens the new version
        setTimeout(() => location.reload(), 300); return; }
      showUpdate(m[1]);
    }
  } catch(e){} finally { verBusy = false; }
}
function showUpdate(v){
  if (verShown || document.getElementById("updBar")) return; verShown = true;
  const b = document.createElement("button"); b.id = "updBar"; b.type = "button";
  b.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));z-index:100000;background:#1D3F8C;color:#fff;border:0;border-radius:999px;padding:12px 18px;font:600 15px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);max-width:92vw";
  b.textContent = "🔄 New version of the app — tap to update";
  b.onclick = () => { b.textContent = "Updating…"; try { sessionStorage.setItem("routemaps:updTo", v); } catch(e){} location.reload(); };
  document.body.appendChild(b);
}
window.__checkUpdate = checkUpdate;
setTimeout(checkUpdate, 2500); setInterval(checkUpdate, 5 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkUpdate(); });

// ---------- Offline ----------
function registerSW(){
  if (!("serviceWorker" in navigator) || !(location.protocol === "https:" || location.hostname === "localhost") || !window.__FROM_SITE) return;
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
async function saveOffline(l){
  if (!window.__FROM_SITE || !navigator.serviceWorker || !navigator.serviceWorker.controller) return toast("Offline maps work on the website (cowtowski.github.io). Open it there and try again.", 4500);
  const pts = l.places.filter(hasLoc); if (!pts.length) return toast("This list has no pins");
  let s = Math.min(...pts.map(p => p.lat)), n = Math.max(...pts.map(p => p.lat)), w = Math.min(...pts.map(p => p.lng)), e = Math.max(...pts.map(p => p.lng));
  const pad = .01; s -= pad; n += pad; w -= pad; e += pad;
  const tx = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z);
  const ty = (lat, z) => Math.floor((1 - Math.log(Math.tan(toRad(lat)) + 1 / Math.cos(toRad(lat))) / Math.PI) / 2 * 2 ** z);
  const tiles = [];
  for (let z = 10; z <= 16; z++){
    const x0 = tx(w, z), x1 = tx(e, z), y0 = ty(n, z), y1 = ty(s, z), cnt = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (tiles.length + cnt > 1500) break;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) tiles.push(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`);
  }
  let done = 0; toast(`Saving ${tiles.length} map tiles for offline…`, 3000);
  const work = async () => { while (tiles.length){ const u = tiles.pop(); try { await fetch(u, {mode: "cors"}); } catch(e){} done++; if (done % 100 === 0) toast(`Saving map for offline… ${done}`, 1500); } };
  await Promise.all([work(), work(), work(), work()]);
  toast(`✓ ${l.name} saved for offline use (${done} map tiles).`, 4000);
}

// ---------- Last updated ----------
const fmtStamp = t => new Date(t).toLocaleString([], {month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"});

function adminSignIn(){
  $("#dlgBody").innerHTML = `<h3>🔑 Admin Sign-In</h3>
    <p>Admins can change routes, pins and info on this device. Everyone else can view, drive and share only.</p>
    <form id="adForm"><input id="adPw" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Admin password" style="width:100%;box-sizing:border-box;font-size:17px;padding:11px 13px;border:1px solid var(--line);border-radius:10px">
    <p id="adErr" style="color:var(--danger);min-height:20px;margin:8px 0 0"></p>
    <footer><button class="btn" type="button" id="adCancel">Cancel</button><button class="btn primary" type="submit">Admin Sign-In</button></footer></form>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); $("#adPw").focus();
  $("#adCancel").onclick = () => d.close();
  $("#adForm").onsubmit = async e => {
    e.preventDefault();
    let h = ""; try { h = await sha256hex(ADMIN_SALT + $("#adPw").value); } catch(err){}
    if (h !== ADMIN_HASH){ $("#adErr").textContent = "Wrong password."; $("#adPw").select(); return; }
    ADMIN = true; lsSet("routemaps:admin", ADMIN_HASH); d.close(); applyRole(); render({noFit: true});
    toast("Admin mode: you can edit. Use Menu → Publish to update the site.", 4000);
  };
}

// ---------- header ----------
$("#mapTitle").onchange = e => commit(() => { S.title = e.target.value.trim() || "Route Maps"; });
$("#undoBtn").onclick = undo;
// Map or List: only one shows at a time (Drive mode always shows the map)
function setView(v){
  v = v === "map" ? "map" : "list";
  document.body.classList.toggle("mapcollapsed", v === "list"); document.body.classList.toggle("listcollapsed", v === "map");
  lsSet("routemaps:viewMode", v);
  document.querySelectorAll("#viewSeg [data-vm]").forEach(b => b.classList.toggle("on", b.dataset.vm === v));
  if (v === "map") setTimeout(() => map.invalidateSize(), 60);
}
function setMapHidden(h){ setView(h ? "list" : "map"); }
document.querySelectorAll("#viewSeg [data-vm]").forEach(b => b.onclick = () => setView(b.dataset.vm));
setView(lsGet("routemaps:viewMode") || "list");
(function(){ // drag the bar under the map to make it taller or shorter (phone layout)
  // the list under the map always keeps at least ~230px, so a tall map can never squeeze it to one row
  const g = $("#mapGrip"), maxH = () => { const hd = ($("header") || {}).offsetHeight || 0; return Math.max(140, Math.min(innerHeight * 0.6, innerHeight - hd - 230)); };
  const setH = px => { const h = Math.max(120, Math.min(maxH(), px)); document.body.style.setProperty("--maph", Math.round(h) + "px"); return h; };
  const saved = +lsGet("routemaps:mapH"); if (saved) setH(saved);
  addEventListener("resize", () => { const cur = +lsGet("routemaps:mapH"); if (cur){ setH(cur); map.invalidateSize(); } });
  let y0 = 0, h0 = 0, dragging = false;
  g.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); dragging = true; y0 = e.clientY; h0 = $(".mapwrap").getBoundingClientRect().height; g.setPointerCapture(e.pointerId); });
  g.addEventListener("pointermove", e => { if (!dragging) return; setH(h0 + e.clientY - y0); map.invalidateSize(); });
  const end = () => { if (!dragging) return; dragging = false; lsSet("routemaps:mapH", Math.round($(".mapwrap").getBoundingClientRect().height)); map.invalidateSize(); };
  g.addEventListener("pointerup", end); g.addEventListener("pointercancel", end);
  ["mousedown","touchstart","click","dblclick"].forEach(t => g.addEventListener(t, e => e.stopPropagation()));
})();
$("#lineToggle").onchange = e => commit(() => { S.showLines = e.target.checked; }, {view: true});
// Map pins (admin, this device only): off hides every stop pin and the route lines; crew locations and Drive mode stay
function applyPins(){
  const on = !ADMIN || lsGet("routemaps:pins") !== false;
  $("#pinToggle").checked = on; document.body.classList.toggle("nopins", !on);
  if (on){ if (!map.hasLayer(layer)) layer.addTo(map); } else if (map.hasLayer(layer)) map.removeLayer(layer);
}
$("#pinToggle").onchange = e => { lsSet("routemaps:pins", e.target.checked); applyPins(); };
applyPins(); applyUiPrefs();
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)){ e.preventDefault(); undo(); }
  if (e.key === "Escape" && ui.pick) endPick();
});
{ const tb = document.querySelector('[data-act="truck"]'); if (tb && IS_HELPER) tb.style.display = "none"; if (tb && window.__SECTION === "disposal") tb.textContent = "🚚 Truck"; const da = $("#dumpsAct"); if (da && window.__SECTION === "disposal") da.style.display = ""; }
{ const ca = $("#contactsAct"); if (ca && IS_DRIVER) ca.style.display = ""; }
// 🔔 Notifications (OneSignal): a phone follows its driver (a helper: the drivers they ride with) and gets a notification when the
// office changes their runs or orders, even with the app closed. iPhone: only once the app is on the home screen.
const PUSH = {app: "d4b0fe3d-48c1-47c8-8c92-11ee4db5593b", os: null, loading: null};
const pushOk = () => !!(window.__FROM_SITE && ((ACCESS && ACCESS.role === "crew" && (IS_DRIVER || IS_HELPER)) || ADMIN) && "serviceWorker" in navigator && "Notification" in window);
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isHomeApp = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
function pushSdk(){
  if (PUSH.loading) return PUSH.loading;
  PUSH.loading = new Promise((res, rej) => {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async OS => {
      try { await OS.init({appId: PUSH.app, safari_web_id: "web.onesignal.auto.45da02f8-0e2a-491b-9d85-c6fbaf55a283",
          serviceWorkerPath: "salt-route-maps/sw.js", serviceWorkerParam: {scope: "/salt-route-maps/"}, autoResubscribe: true});
        PUSH.os = OS; res(OS);
        // with the app open: the message takes over the screen instead of a small banner
        try { OS.Notifications.addEventListener("foregroundWillDisplay", ev => { try { ev.preventDefault(); } catch(e){} pushBig(ev.notification); }); } catch(e){}
        // tapped from the phone's notifications: open the app straight onto the full message
        try { OS.Notifications.addEventListener("click", ev => pushBig(ev.notification)); } catch(e){}
      } catch(e){ rej(e); } });
    const sc = document.createElement("script"); sc.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js"; sc.defer = true;
    sc.onerror = () => rej(new Error("sdk")); document.head.appendChild(sc);
    setTimeout(() => rej(new Error("timeout")), 20000);
  });
  PUSH.loading.catch(() => { PUSH.loading = null; });
  return PUSH.loading;
}
// Full-screen message (big text, vibrates) for a notification that arrives while the app is open or was tapped
function pushBig(n){
  if (!n) return;
  const title = n.title || "East-West", body = n.body || "";
  let ov = $("#pushBig"); if (ov) ov.remove();
  ov = document.createElement("dialog"); ov.id = "pushBig";   // a modal dialog sits above everything, even other open dialogs
  ov.style.cssText = "position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;border:0;box-sizing:border-box;z-index:5000;background:#14306E;color:#fff;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:calc(24px + env(safe-area-inset-top)) 22px calc(24px + env(safe-area-inset-bottom));gap:18px";
  ov.innerHTML = `<div style="font-size:64px;line-height:1">🔔</div>
    <div style="font:800 30px/1.2 system-ui,sans-serif;max-width:640px">${esc(title)}</div>
    <div style="font:500 22px/1.45 system-ui,sans-serif;max-width:640px;white-space:pre-wrap;overflow:auto;max-height:50vh">${esc(body)}</div>
    <button type="button" id="pushBigOk" style="margin-top:10px;min-width:220px;min-height:60px;border:0;border-radius:16px;background:#fff;color:#14306E;font:800 22px system-ui,sans-serif">OK</button>`;
  document.body.appendChild(ov); try { ov.showModal(); } catch(e){ ov.setAttribute("open", ""); }
  ov.addEventListener("cancel", e => { e.preventDefault(); ov.remove(); });
  try { navigator.vibrate && navigator.vibrate([400, 150, 400, 150, 400]); } catch(e){}
  $("#pushBigOk").onclick = () => { try { ov.close(); } catch(e){} ov.remove(); };
}
// Tag this phone with the driver ids it should hear about (and drop old ones)
async function pushTag(test){
  const OS = await pushSdk();
  if (ADMIN && !(ACCESS && ACCESS.role === "crew")){   // office phones: missed time-priority stop alerts
    try { await OS.User.addTags({office: "1"}); } catch(e){}
    lsSet("routemaps:pushOn", Date.now()); return {ok: true, ids: [], test: test ? "admin" : undefined};
  }
  let j = null; try { j = await apiCall({action: "push.ids", pin: ACCESS.pin, test: test ? 1 : 0}, 20000); } catch(e){}
  if (!j || !j.ids) return j;
  const want = {}; j.ids.forEach(id => want["d_" + id] = "1"); (j.me || []).forEach(t => want[t] = "1");   // d_: their driver's run changes · p_: messages to this person
  let have = {}; try { have = (await OS.User.getTags()) || {}; } catch(e){}
  const drop = Object.keys(have).filter(k => /^(d_|p_)/.test(k) && !(k in want));
  try { if (drop.length) await OS.User.removeTags(drop); await OS.User.addTags(want); } catch(e){}
  lsSet("routemaps:pushOn", Date.now());
  return j;
}
async function pushTurnOn(){
  const OS = await pushSdk();
  const ok = await OS.Notifications.requestPermission().then(() => OS.Notifications.permission).catch(() => false);
  if (!ok) return false;
  await pushTag(false);
  return true;
}
async function pushUntag(){
  if (!PUSH.os) return;
  try { const have = (await PUSH.os.User.getTags()) || {}, d = Object.keys(have).filter(k => /^(d_|p_|office$)/.test(k)); if (d.length) await PUSH.os.User.removeTags(d); } catch(e){}
  localStorage.removeItem("routemaps:pushOn");
}
function openNotify(auto){
  if (!pushOk()) return toast("Notifications work on the website, for drivers and helpers.", 4000);
  const d = $("#dlg"), perm = Notification.permission;
  const done = () => { lsSet("routemaps:pushAsked", Date.now()); d.close(); };
  if (isIOS() && !isHomeApp()){
    $("#dlgBody").innerHTML = `<h3>🔔 Notifications</h3><p>On iPhone, notifications only work from the app on your home screen.</p>
      <p>Tap <b>Share</b> <span style="font-size:18px">⎋</span> at the bottom of Safari, then <b>Add to Home Screen</b>. Open the app from the new icon and turn notifications on there.</p>
      <footer><button class="btn primary" id="nfOk">OK</button></footer>`;
    if (!d.open) d.showModal(); $("#nfOk").onclick = done; return;
  }
  if (perm === "denied"){
    $("#dlgBody").innerHTML = `<h3>🔔 Notifications are blocked</h3><p>This phone blocked notifications for the app. Turn them on in the phone's settings (Settings → Notifications, or the site settings in Chrome), then come back here.</p>
      <footer><button class="btn primary" id="nfOk">OK</button></footer>`;
    if (!d.open) d.showModal(); $("#nfOk").onclick = done; return;
  }
  const on = perm === "granted" && lsGet("routemaps:pushOn"), office = ADMIN && !(ACCESS && ACCESS.role === "crew");
  $("#dlgBody").innerHTML = `<h3>🔔 Notifications</h3>
    <p>${office ? (on ? "✅ Office alerts are on for this phone. You'll be told when a stop with a deadline in its notes (\"by 7am\") isn't done in time."
                      : "Get an alert on this phone when a stop with a deadline in its notes (\"by 7am\") isn't done in time.")
       : on ? "✅ Notifications are on. You'll get one when the office changes your runs or orders, even with the app closed."
             : "Get a notification when the office changes your runs or orders, even with the app closed."}</p>
    <p id="nfMsg" style="min-height:20px;color:#6b7385;font-size:14px"></p>
    <footer>${on ? `${office ? "" : `<button class="btn" id="nfTest">Send me a test</button>`}<button class="btn primary" id="nfOk">Close</button>`
                 : `<button class="btn" id="nfNo">${auto ? "Not now" : "Cancel"}</button><button class="btn primary" id="nfOn">🔔 Turn on</button>`}</footer>`;
  if (!d.open) d.showModal();
  const msg = t => { const m = $("#nfMsg"); if (m) m.textContent = t; };
  if ($("#nfNo")) $("#nfNo").onclick = done;
  if ($("#nfOk")) $("#nfOk").onclick = done;
  if ($("#nfOn")) $("#nfOn").onclick = async () => {
    $("#nfOn").disabled = true; msg("Turning on…");
    let ok = false; try { ok = await pushTurnOn(); } catch(e){}
    if (!d.open) return;
    if (ok){ lsSet("routemaps:pushAsked", Date.now()); toast("🔔 Notifications are on", 3000); openNotify(); }
    else { $("#nfOn").disabled = false; msg(Notification.permission === "denied" ? "Notifications were blocked. Turn them on in the phone's settings." : "Couldn't turn them on. Check your signal and try again."); }
  };
  if ($("#nfTest")) $("#nfTest").onclick = async () => {
    $("#nfTest").disabled = true; msg("Sending…");
    let j = null; try { j = await pushTag(true); } catch(e){}
    msg(j && j.test === "sent" ? "Sent. It should show up in a few seconds." : j && j.error === "wait" ? "Wait a minute before sending another test." : "Couldn't send the test (" + ((j && (j.test || j.error)) || "no signal") + ").");
    setTimeout(() => { const b = $("#nfTest"); if (b) b.disabled = false; }, 4000);
  };
}
// On start: keep the tags fresh where notifications are on; otherwise offer them once (after sign-in has settled)
function initPush(){
  if (!pushOk()) return;
  const na = $("#notifyAct"); if (na) na.style.display = "";
  if (Notification.permission === "granted" && lsGet("routemaps:pushOn")){ setTimeout(() => pushTag(false).catch(() => {}), 8000); return; }
  if (Notification.permission === "default" && !ADMIN && !lsGet("routemaps:pushAsked") && (!isIOS() || isHomeApp()))
    setTimeout(() => { if (!$("#dlg").open && !(typeof NAV !== "undefined" && NAV.on)) openNotify(true); }, 15000);
}
// ---------- 🏭 Dump Locations (Disposal): from the dispatch Dump Sites list; hours looked up online Dec 11, 2026 (not the dispatch notes) ----------
const NOHRS = "Hours not published online. Call before going.";
const DUMPS = [
  {n: "Bermondsey T.S.", a: "188 Bermondsey Rd, North York", p: "416-392-3133", lat: 43.720688, lng: -79.320152, h: ["Mon 6 AM – Fri 9 PM: open 24 hrs (pause 11:30 PM–12 AM)", "Sat 7 AM – 12:30 PM", "Sun closed"], w: "City notice: closed to the public from Dec 9 until further notice (scale replacement).", s: "toronto.ca"},
  {n: "Bowes/Draglam", a: "401 Bowes Rd, Concord", p: "416-840-4646", lat: 43.81295, lng: -79.494278, h: [NOHRS]},
  {n: "Cascades Etob", a: "66 Shorncliffe Rd, Etobicoke", p: "416-231-2525", lat: 43.627563, lng: -79.542831, h: [NOHRS]},
  {n: "Cascades Scar", a: "30 Thornmount Dr, Toronto", p: "416-281-6548 x62102", lat: 43.808094, lng: -79.197563, h: [NOHRS]},
  {n: "CMI Scrap Metal", a: "129 Fenmar Dr, North York", p: "416-642-7262", lat: 43.759544, lng: -79.550117, h: ["Public yard open Mon – Sat (times not published). Call before going."], s: "scrapmonster.com"},
  {n: "Commissioners T.S.", a: "400 Commissioners St, Toronto", p: "416-392-2292", lat: 43.651611, lng: -79.338982, h: ["Mon – Fri 6 AM – 6 PM", "Sat & Sun closed"], s: "toronto.ca"},
  {n: "Dirt Boyz", a: "14547 ON-48, Whitchurch-Stouffville", p: "905-642-1441", lat: 44.019753, lng: -79.293449, h: [NOHRS]},
  {n: "Disco Transfer Station", a: "120 Disco Rd, Etobicoke", p: "416-392-2292", lat: 43.701832, lng: -79.602852, h: ["Mon – Fri 6 AM – 6 PM", "Sat & Sun closed"], s: "toronto.ca"},
  {n: "GFL Mavis", a: "3575 Mavis Rd, Mississauga", p: "905-279-5122", lat: 43.57774, lng: -79.648727, h: ["Mon – Fri open 24 hrs", "Sat 7 AM – 2 PM", "Sun closed"], w: "From the site's provincial approval; call to confirm.", s: "ero.ontario.ca"},
  {n: "GFL Unwin", a: "400 Unwin Ave, Toronto", p: "416-469-5191", lat: 43.644924, lng: -79.336731, h: ["Listed 4 AM – 8 PM (directory listing)"], w: "Weekend hours not published; call to confirm.", s: "localmint.com"},
  {n: "Hymus Yard", a: "201 Hymus Rd, Toronto", p: "416-691-2626", lat: 43.720345, lng: -79.280907, h: [], bare: true},
  {n: "Ingram T.S.", a: "50 Ingram Dr, North York", p: "416-392-2489", lat: 43.701591, lng: -79.471443, h: ["Mon 6 AM – Sat 12:30 PM: open 24 hrs (pause 11:30 PM–12 AM)", "Sun closed"], s: "toronto.ca"},
  {n: "Leferink Transfer", a: "57 Armstrong Ave, Georgetown", p: "905-877-1420", lat: 43.656429, lng: -79.903648, h: ["Mon – Fri 8 AM – 4:30 PM", "Sat 9 AM – 3 PM", "Sun closed"], s: "hipinfo.ca"},
  {n: "Maple Transfer", a: "10525 Keele St, Vaughan", p: "905-832-9334", lat: 43.868111, lng: -79.513756, h: [NOHRS]},
  {n: "McPherson/UPAK", a: "1740 McPherson Ct, Pickering", p: "416-675-3700 x259", lat: 43.823254, lng: -79.059135, h: [NOHRS]},
  {n: "Mini Millennium", a: "2440 Beryl Rd, Oakville", p: "800-908-2720", lat: 43.491673, lng: -79.645325, h: [NOHRS]},
  {n: "Newmarket/Miller", a: "112 Bales Dr E, East Gwillimbury", p: "905-830-5623", lat: 44.0756, lng: -79.396049, h: ["Mon – Fri 6 AM – 5 PM", "Sat, Sun & holidays closed"], w: "Miller says this site isn't open to the public; third parties call 905-475-6356.", s: "millerwaste.ca"},
  {n: "Scarborough T.S.", a: "1 Transfer Pl, Scarborough", p: "416-392-3019", lat: 43.796207, lng: -79.242645, h: ["Mon – Fri 6 AM – 6 PM", "Sat 7 AM – 12:30 PM", "Sun closed"], s: "toronto.ca"},
  {n: "Sejj Environmental", a: "117 Toryork Dr, North York", p: "416-748-3606 x129", lat: 43.756451, lng: -79.551872, h: ["Mon – Fri 6 AM – 12 AM", "Sat 6 AM – 3 PM", "Sun closed"], s: "scrapmonster.com"},
  {n: "Strada Aggregates - Ajax", a: "81 Notion Rd, Ajax", p: "905-686-4539", lat: 43.84494, lng: -79.062111, h: ["Mon – Fri 6:30 AM – 5 PM", "Sat 7 AM – 12 PM"], w: "Company-wide hours; call to confirm this yard.", s: "scrapmonster.com"},
  {n: "Strada Aggregates - Brampton", a: "120 Wentworth Ct, Brampton", p: "905-793-3275", lat: 43.744999, lng: -79.663254, h: ["Mon – Fri 6:30 AM – 5 PM", "Sat 7 AM – 12 PM"], w: "Company-wide hours; call to confirm this yard.", s: "scrapmonster.com"},
  {n: "Strada Aggregates - Vaughan", a: "1667 Creditstone Rd, Concord", p: "905-303-8669", lat: 43.82962, lng: -79.518211, h: ["Mon – Fri 6:30 AM – 5 PM", "Sat 7 AM – 12 PM"], w: "Company-wide hours; call to confirm this yard.", s: "scrapmonster.com"},
  {n: "Tidemore/UPAK", a: "34 Tidemore Ave, Etobicoke", p: "416-675-3700 x281", lat: 43.712654, lng: -79.58461, h: [NOHRS]},
  {n: "Turcott/Miller", a: "300 Rodick Rd, Markham", p: "905-475-6356", lat: 43.834393, lng: -79.348137, h: ["Mon – Fri 7 AM – 7 PM", "Sat 8 AM – 5 PM", "Sun 10 AM – 3 PM", "Holidays 7 AM – 2 PM"], s: "millerwaste.ca"},
  {n: "Victoria Park", a: "3350 Victoria Park Ave, Toronto", p: "416-392-3025", lat: 43.803066, lng: -79.337151, h: ["Mon – Fri 6 AM – 6 PM", "Sat & Sun closed"], s: "toronto.ca"},
  {n: "Waste Connection", a: "650 Creditstone Rd, Vaughan", p: "905-669-1900", lat: 43.805614, lng: -79.520828, h: [NOHRS]},
  {n: "Wentworth/Draglam", a: "98 Wentworth Ct, Brampton", p: "416-840-4646", lat: 43.745464, lng: -79.665138, h: [NOHRS]},
  {n: "York1 Medulla", a: "63a Medulla Ave, Etobicoke", p: "416-239-9300", lat: 43.625259, lng: -79.546402, h: ["Mon – Fri 1 AM – 6 PM", "Sat 7 AM – 1 PM", "Sun closed"], s: "york1.com"},
  {n: "York1 Millwick", a: "48 Millwick Dr, Toronto", p: "416-688-4747", lat: 43.758991, lng: -79.560349, h: ["Mon – Fri 5 AM – 6 PM", "Sat 6 AM – 1 PM", "Sun closed"], s: "york1.com"},
  {n: "York1 Nugget", a: "300 Nugget Ave, Scarborough", p: "416-297-8697", lat: 43.79641, lng: -79.250923, h: ["Mon – Fri 6 AM – 6 PM", "Sat 6 AM – 1 PM", "After hours: Sun 9 PM – 12 AM, Mon – Fri 12 AM – 6 AM"], s: "york1.com"},
  {n: "York1 Warren (Whitby)", a: "113 Warren Rd, Whitby", p: "416-688-4747", lat: 43.878216, lng: -78.917786, h: ["Mon – Fri 5 AM – 6 PM", "Sat 7 AM – 12 PM", "Sun closed"], s: "york1.com"}
];
const dumpPhoto = d => `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/pin-l+e8710a(${d.lng},${d.lat})/${d.lng},${d.lat},16.3,0/600x260@2x?access_token=${MAPBOX_TOKEN}`;
const dumpDrive = d => `https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lng}&travelmode=driving`;
async function openDumps(){
  const d = $("#dlg"), fld = "width:100%;box-sizing:border-box;font-size:16px;padding:9px 11px;border:1px solid var(--line);border-radius:10px";
  let here = null;
  const card = (x) => { const km = here ? hav(here, [x.lat, x.lng]) / 1000 : null;
    return `<div data-q="${esc((x.n + " " + x.a).toLowerCase())}" style="border:1px solid var(--line);border-radius:14px;overflow:hidden;margin:10px 0;background:var(--card,#fff)">
      ${x.bare ? "" : `<img src="${esc(dumpPhoto(x))}" alt="Aerial photo of ${esc(x.n)}" loading="lazy" style="display:block;width:100%;height:130px;object-fit:cover;background:#dfe5ee" onerror="this.style.display='none'">`}
      <div style="padding:10px 12px">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><b style="font-size:17px">${esc(x.n)}</b>${km != null ? `<small style="white-space:nowrap;color:#6b7385">${km < 10 ? km.toFixed(1) : Math.round(km)} km</small>` : ""}</div>
        <div style="color:#3c4043;margin:2px 0 6px">${esc(x.a)}</div>
        ${x.h.length ? `<div style="font-size:14px;line-height:1.45">${x.h.map(t => `🕒 ${esc(t)}`).join("<br>")}</div>` : ""}
        ${x.w ? `<div style="font-size:13px;color:#b06000;margin-top:4px">⚠️ ${esc(x.w)}</div>` : ""}
        <div style="display:flex;gap:8px;margin-top:10px">
          <a class="btn" href="${esc(dumpDrive(x))}" target="_blank" rel="noopener" style="flex:1;justify-content:center;min-height:46px;background:#1a73e8;border-color:#1a73e8;color:#fff;font-weight:700;text-decoration:none">🚗 Drive</a>
          <a class="btn" href="tel:${esc(x.p.replace(/\s*x.*$/i, "").replace(/[^\d+]/g, ""))}" style="min-height:46px;text-decoration:none">📞 ${esc(x.p)}</a></div>
        ${x.s ? `<small style="display:block;color:#9aa0a6;margin-top:6px">Hours from ${esc(x.s)}, checked Dec 11, 2026</small>` : ""}
      </div></div>`; };
  const draw = () => {
    const list = here ? DUMPS.slice().sort((a, b) => hav(here, [a.lat, a.lng]) - hav(here, [b.lat, b.lng])) : DUMPS;
    $("#dmList").innerHTML = list.map(card).join("");
    const q = $("#dmQ").value.trim().toLowerCase(); if (q) $("#dmQ").oninput();
  };
  $("#dlgBody").innerHTML = `<h3>🏭 Dump Locations</h3>
    <input id="dmQ" type="search" placeholder="🔍 Search name or address" style="${fld};margin-bottom:4px">
    <small id="dmSort" style="color:#6b7385">A–Z · finding your location to sort by distance…</small>
    <div id="dmList" style="max-height:62vh;overflow:auto;margin-top:4px"></div>
    <footer><button class="btn" id="dmClose">Close</button></footer>`;
  if (!d.open) d.showModal(); $("#dmClose").onclick = () => d.close();
  $("#dmQ").oninput = () => { const q = $("#dmQ").value.trim().toLowerCase(); $("#dmList").querySelectorAll("[data-q]").forEach(x => x.style.display = !q || x.dataset.q.includes(q) ? "" : "none"); };
  draw();
  try {
    const pos = await new Promise((res, rej) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(res, rej, {maximumAge: 600000, timeout: 6000}) : rej());
    if (!d.open || !$("#dmList")) return;
    here = [pos.coords.latitude, pos.coords.longitude]; draw(); $("#dmSort").textContent = "Nearest first";
  } catch(e){ const s = $("#dmSort"); if (s) s.textContent = "A–Z"; }
}
// 📇 Crew contacts: drivers with routes assigned can reach the other drivers and helpers
async function openContacts(){
  if (!IS_DRIVER || !ACCESS || !ACCESS.pin) return;
  $("#dlgBody").innerHTML = `<h3>📇 Crew contacts</h3><p>Loading…</p><footer><button class="btn" id="ccClose">Close</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); $("#ccClose").onclick = () => d.close();
  let j = null; try { j = await apiCall({action: "crew.directory", pin: ACCESS.pin, section: window.__SECTION || "snow"}); } catch(e){}
  if (!d.open) return;
  const body = $("#dlgBody").querySelector("p");
  if (!j || !j.ok){ body.textContent = j && j.error === "Unknown action" ? "Crew contacts need the updated Google script. Ask the office to publish the new version." : "Couldn't load the contacts. Check your signal and try again."; return; }
  if (!j.assigned){ body.textContent = "Crew contacts show up once the office assigns you routes."; return; }
  const ppl = j.people || [], fld = "width:100%;box-sizing:border-box;font-size:16px;padding:9px 11px;border:1px solid var(--line);border-radius:10px";
  const fmt = n => n.length === 10 ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}` : n;
  $("#dlgBody").innerHTML = `<h3>📇 Crew contacts</h3>
    <input id="ccQ" type="search" placeholder="🔍 Search name or truck" style="${fld};margin-bottom:8px">
    <div id="ccList" style="max-height:55vh;overflow:auto">${ppl.map(p => `<div data-q="${esc((p.name + " " + p.kind + " " + (p.with || "") + " " + (p.truck || "") + " " + p.phone).toLowerCase())}" style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:6px 0;display:flex;gap:10px;align-items:center">
      <div style="flex:1;min-width:0"><b>${esc(p.name)}</b><small style="display:block;color:#6b7385">${p.kind === "Helper" ? "👷 Helper" + (p.with ? " · rides with " + esc(p.with) : "") : "🚚 Driver" + (p.truck ? " · truck " + esc(p.truck) : "")} · ${esc(fmt(p.phone))}</small></div>
      <a class="btn" href="tel:+1${esc(p.phone)}" style="min-height:40px">📞</a><a class="btn" href="sms:+1${esc(p.phone)}" style="min-height:40px">💬</a></div>`).join("") || `<p style="color:#6b7385">No phone numbers saved yet.</p>`}</div>
    <footer><button class="btn" id="ccClose">Close</button></footer>`;
  $("#ccClose").onclick = () => d.close();
  $("#ccQ").oninput = () => { const q = $("#ccQ").value.trim().toLowerCase(); $("#ccList").querySelectorAll("[data-q]").forEach(x => x.style.display = !q || x.dataset.q.includes(q) ? "" : "none"); };
}
// 📊 Dashboard inside the app (admins): the dashboard page opens in a full-screen panel, no Google sign-in needed
let DASH_URL = ADMIN ? (lsGet("routemaps:dashurl") || null) : null;   // remembered on admin phones, so the passcode isn't needed again
async function openDash(){
  if (!ADMIN) return;
  let pane = $("#dashPane");
  if (!pane){
    pane = document.createElement("div"); pane.id = "dashPane";
    pane.style.cssText = "position:fixed;inset:0;z-index:3000;background:#fff;display:flex;flex-direction:column";
    pane.style.paddingTop = "env(safe-area-inset-top)"; pane.style.background = "#14306E";
    pane.innerHTML = `<button class="btn" id="dashClose" style="position:absolute;top:calc(10px + env(safe-area-inset-top));right:10px;z-index:2;min-height:38px;background:#fff!important;color:#000!important;border-color:#fff!important;opacity:1!important;font-weight:600">✕ Close</button>
      <div id="dashMsg" style="padding:24px;font-size:16px;color:#fff">Opening the dashboard…</div>
      <iframe id="dashFrame" title="Dashboard" style="flex:1;border:0;width:100%;display:none" allow="clipboard-write"></iframe>`;
    document.body.appendChild(pane);
    $("#dashClose").onclick = () => { pane.style.display = "none"; };
    // put a Close button right next to the dashboard's own Refresh button (the floating one is only a fallback)
    $("#dashFrame").addEventListener("load", () => {
      try { const d = $("#dashFrame").contentDocument; ["click", "keydown", "input", "change"].forEach(ev => d.addEventListener(ev, () => { DASH_TOUCHED = true; }, true)); } catch(e){}
      let ok = false;
      try { const doc = $("#dashFrame").contentDocument, rb = doc && [...doc.querySelectorAll("button")].find(b => b.textContent.trim() === "Refresh");
        if (rb && !doc.getElementById("ewClose")){ const c = rb.cloneNode(false); c.id = "ewClose"; c.type = "button"; c.textContent = "✕ Close"; c.title = "Close the dashboard";
          c.style.marginLeft = "6px"; c.onclick = () => { pane.style.display = "none"; }; rb.after(c); }
        ok = !!(doc && doc.getElementById("ewClose")); } catch(e){}
      $("#dashClose").style.display = ok ? "none" : "";
    });
  }
  pane.style.display = "flex";
  if (!DASH_URL){
    const j = await adminApi("dash.link");
    if (!j || !j.ok){ $("#dashMsg").textContent = j && j.error === "Unknown action" ? "The dashboard needs the updated Google Sheet script. Publish the new version, then try again." : "Couldn't open the dashboard: " + apiErr(j); return; }
    DASH_URL = j.url; lsSet("routemaps:dashurl", DASH_URL);
  }
  loadDash(dashToday());   // every tap on Dashboard opens on today's date
}
// The dashboard's own date picker uses ?from=YYYY-MM-DD&to=YYYY-MM-DD (phone's local date)
function dashToday(){
  const d = new Date(), t = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  return DASH_URL + (DASH_URL.includes("?") ? "&" : "?") + "from=" + t + "&to=" + t;
}
// The page is fetched as text (no Google cookies, so no "unable to open the file" from being signed into several Google accounts).
// The last few pages are kept on this phone: opening shows the saved copy at once, then swaps in fresh numbers a few seconds later.
let DASH_CUR = null, DASH_SEQ = 0, DASH_TOUCHED = false;
const DASH_KEEP = "routemaps:dashpages";
function dashSaved(url){ const m = lsGet(DASH_KEEP) || {}; return m[url] || null; }
function dashSave(url, html){
  try { const m = lsGet(DASH_KEEP) || {}; m[url] = {html, t: Date.now()};
    const keep = Object.keys(m).sort((a, b) => m[b].t - m[a].t).slice(0, 4), out = {}; keep.forEach(k => out[k] = m[k]);
    localStorage.setItem(DASH_KEEP, JSON.stringify(out)); } catch(e){ try { localStorage.removeItem(DASH_KEEP); } catch(_){} }
}
async function dashFetch(url){
  const r = await fetch(url + (url.includes("?") ? "&" : "?") + "raw=1", {credentials: "omit"}); const j = await r.json();
  if (!j || !j.ok || !j.html) throw new Error("no page"); dashSave(url, j.html); return j.html;
}
function dashBadge(text, onTap){
  let b = $("#dashBadge");
  if (!b){ b = document.createElement("button"); b.id = "dashBadge"; b.type = "button";
    b.style.cssText = "position:absolute;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:3;border:0;border-radius:999px;padding:9px 16px;font:600 14px system-ui,sans-serif;background:#14306E;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.3)";
    $("#dashPane").appendChild(b); }
  if (!text){ b.style.display = "none"; return; }
  b.textContent = text; b.style.display = ""; b.onclick = onTap || null; b.style.cursor = onTap ? "pointer" : "default";
}
function dashShow(url, html){
  const f = $("#dashFrame"); DASH_CUR = url; DASH_TOUCHED = false; $("#dashClose").style.display = "";
  f.srcdoc = html; f.style.display = ""; $("#dashMsg").style.display = "none";
}
async function loadDash(url){
  if (!url) return; const seq = ++DASH_SEQ, msg = $("#dashMsg");
  const saved = dashSaved(url);
  if (saved){ dashShow(url, saved.html); dashBadge("⟳ Updating…"); }
  else { msg.textContent = "Loading the dashboard…"; msg.style.display = ""; dashBadge(""); }
  try {
    const html = await dashFetch(url); if (seq !== DASH_SEQ) return;
    if (!saved || DASH_CUR !== url){ dashShow(url, html); dashBadge(""); return; }
    if (saved.html === html){ dashBadge(""); return; }
    // someone is already clicking around the saved copy: don't yank the page away, offer the new numbers instead
    if (DASH_TOUCHED) dashBadge("New numbers ready · tap to show", () => { dashShow(url, html); dashBadge(""); });
    else { dashShow(url, html); dashBadge(""); }
  } catch(e){
    if (seq !== DASH_SEQ) return;
    if (saved) dashBadge("Showing the last saved copy (no connection)"); else msg.textContent = "Couldn't load the dashboard. Check the connection and tap ⟳ Refresh.";
  }
}
// get the dashboard ready in the background after an admin opens the app, so the first tap is instant
if (ADMIN && DASH_URL) setTimeout(() => { if (!navigator.onLine) return; dashFetch(dashToday()).catch(() => {}); }, 6000);
$("#dashBtn").onclick = openDash;
// the dashboard asks the app to load another of its pages (dates, SALT / Disposal) inside the panel
window.addEventListener("message", e => {
  const u = e.data && e.data.ewDashNav; if (!u || typeof u !== "string" || !/^https:\/\/script\.google\.com\//.test(u)) return;
  if ($("#dashPane") && $("#dashPane").style.display !== "none") loadDash(u);
});
{ const sw = $("#shiftWrap"); if (sw){ sw.innerHTML = shiftBtnHtml(); wireShift(); } }
{ const rb = $("#refillBtn"); if (rb){ rb.onclick = openRefills; $("#refillN").textContent = refillCount(); } }
{ const lb = $("#langBtn"); if (lb) lb.innerHTML = window.__LANG === "es" ? "English" : "Español " + window.__flagMX; }
const fm = $("#fileMenu");
$("#fileBtn").onclick = e => { e.stopPropagation(); fm.classList.toggle("open"); };
document.addEventListener("click", () => document.querySelectorAll(".menu.open").forEach(m => m.classList.remove("open")));
fm.querySelectorAll("[data-act]").forEach(b => b.onclick = () => { fm.classList.remove("open"); const a = b.dataset.act; const vis = S.lists;
  if (a === "import") $("#fileInput").click();
  if (a === "exp-kml") download(slug(S.title) + ".kml", toKML(vis), "application/vnd.google-earth.kml+xml");
  if (a === "exp-csv") download(slug(S.title) + ".csv", toCSV(vis), "text/csv");
  if (a === "exp-geojson") download(slug(S.title) + ".geojson", JSON.stringify(toGeoJSON(vis), null, 1), "application/geo+json");
  if (a === "exp-json") download(slug(S.title) + "-backup.json", JSON.stringify(S, null, 1), "application/json");
  if (a === "print") window.print();
  if (a === "runs-sheet"){ updateRunsSheet(false); return; }
  if (a === "lang"){ window.__setLang(window.__LANG === "es" ? "en" : "es"); return; }
  if (a === "truck"){ askDriver(() => toast("Saved on this phone")); return; }
  if (a === "sms"){ openSms(); return; }
  if (a === "pushsend"){ openPushSend(); return; }
  if (a === "ui-big" || a === "ui-hc"){ const k = a === "ui-big" ? "big" : "hc"; lsSet("routemaps:ui-" + k, !uiPref(k)); applyUiPrefs(); return; }
  if (a === "ui-rot"){ const on = !uiPref("rot"); lsSet("routemaps:ui-rot", on); applyUiPrefs(); applyRotate();
    toast(on ? "Two-finger rotate on: twist two fingers to turn the map" : "Two-finger rotate off: the map points north again", 3000); return; }
  if (a === "ui-ptr"){ const on = !uiPref("ptr"); lsSet("routemaps:ui-ptr", on); applyUiPrefs(); if (on) compassStart(); pointMe();
    toast(on ? "Direction arrow on: it shows which way your phone is pointing in Drive" : "Direction arrow off", 3000); return; }
  if (a === "contacts"){ openContacts(); return; }
  if (a === "notify"){ openNotify(); return; }
  if (a === "dumps"){ openDumps(); return; }
  if (a === "admin-in"){ if (window.__FROM_SITE) signOutSite(true); else adminSignIn(); }
  if (a === "signout") signOutSite(false);
  if (a === "sections"){ location.reload(); return; }
  if (a === "admin-out"){ try { localStorage.removeItem("routemaps:dashurl"); localStorage.removeItem(DASH_KEEP); } catch(e){} DASH_URL = null; DASH_CUR = null; }
  if (a === "admin-out" && window.__FROM_SITE) return signOutSite(false);
  if (a === "admin-out"){ ADMIN = false; try { localStorage.removeItem("routemaps:admin"); } catch(e){} undoStack = []; applyRole(); render(); toast("Signed out. View only."); }
  if (a === "publish") publishSite();
  if (a === "settings") openSettings();
  if (a === "crew-in") crewSignIn();
  if (a === "crew-out") crewSignOut();
  if (a === "progress" && ADMIN) showProgress();
  if (a.startsWith("lay-")){ const mode = a.slice(4); lsSet("routemaps:layout", mode); applyLayout(); toast(mode === "auto" ? "Layout: fits the screen (this device)" : "Layout: " + mode + " (this device)"); }
});

// ---------- export ----------
const slug = s => (s || "map").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "map";
function download(name, text, type){
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast("Downloaded " + name);
}
const csvCell = v => { v = String(v ?? ""); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
function toCSV(lists){
  const rows = [["List","Order","Name","Address","Notes","Latitude","Longitude","Site map"]];
  lists.forEach(l => l.places.forEach((p,i) => rows.push([l.name, i+1, p.name, p.address, p.note, p.lat ?? "", p.lng ?? "", p.sitemap || ""])));
  return rows.map(r => r.map(csvCell).join(",")).join("\r\n");
}
function toGeoJSON(lists){
  return {type: "FeatureCollection", features: lists.flatMap(l => l.places.filter(hasLoc).map((p,i) => ({type: "Feature",
    geometry: {type: "Point", coordinates: [p.lng, p.lat]},
    properties: {list: l.name, order: l.places.indexOf(p)+1, name: p.name, address: p.address, note: p.note, color: l.color}})))};
}
const xesc = s => String(s ?? "").replace(/[&<>]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
function toKML(lists){
  const kcol = hex => { const h = hex.replace("#",""); return "ff" + h.slice(4,6) + h.slice(2,4) + h.slice(0,2); };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xesc(S.title)}</name>\n` +
    lists.map(l => `<Style id="s${l.id}"><IconStyle><color>${kcol(l.color)}</color></IconStyle></Style>\n<Folder><name>${xesc(l.name)}</name>\n` +
      l.places.map((p,i) => hasLoc(p) ? `<Placemark><name>${xesc((i+1) + ". " + (p.name || "Untitled"))}</name><description>${xesc([p.address, p.note].filter(Boolean).join("\n"))}</description><styleUrl>#s${l.id}</styleUrl><Point><coordinates>${p.lng},${p.lat},0</coordinates></Point></Placemark>` : "").join("\n") +
      `\n</Folder>`).join("\n") + `\n</Document></kml>`;
}

// ---------- import ----------
$("#fileInput").onchange = async e => { const files = [...e.target.files]; e.target.value = ""; for (const f of files) await importFile(f); };
document.addEventListener("dragover", e => e.preventDefault());
document.addEventListener("drop", async e => { e.preventDefault(); for (const f of e.dataTransfer.files) await importFile(f); });

function parseCSV(text){
  const rows = []; let row = [], cell = "", q = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++){
    const c = text[i];
    if (q){ if (c === '"'){ if (text[i+1] === '"'){ cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ","){ row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r"){ if (c === "\r" && text[i+1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length){ row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ""));
}
function coordsFromUrl(u){
  if (!u) return null;
  let m = u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || u.match(/[?&](?:q|query|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  return m ? {lat: +m[1], lng: +m[2]} : null;
}
async function importFile(f){
  const text = await f.text(); const base = f.name.replace(/\.[^.]+$/, "");
  let lists = [];
  try {
    if (/\.kml$/i.test(f.name) || /^\s*<\?xml|<kml/i.test(text)) lists = fromKML(text, base);
    else if (/^\s*[\[{]/.test(text)){
      const j = JSON.parse(text);
      if (j.lists) lists = normalize(j).lists;
      else if (j.type === "FeatureCollection") lists = fromGeoJSON(j, base);
      else throw new Error("Unrecognised JSON");
    } else lists = fromCSV(text, base);
  } catch(err){ toast("Couldn't read " + f.name + ": " + err.message); return; }
  if (!lists.length){ toast("No places found in " + f.name); return; }
  lists.forEach((l,i) => { l.id = uid(); l.color = l.color || COLORS[(S.lists.length + i) % COLORS.length]; l.visible = true; l.places.forEach(p => p.id = uid()); });
  commit(() => S.lists.push(...lists));
  const n = lists.reduce((a,l) => a + l.places.length, 0);
  toast(`Imported ${n} places into ${lists.length} list${lists.length>1?"s":""}`);
  ui.openList = lists.length === 1 ? lists[0].id : null; render(); lists.length === 1 ? fitList(lists[0]) : fitAll();
  await geocodeMissing(lists);
}
function fromCSV(text, base){
  const rows = parseCSV(text); if (rows.length < 2) return [];
  const H = rows[0].map(h => h.trim().toLowerCase());
  const col = (...names) => H.findIndex(h => names.includes(h));
  const ci = {list: col("list","layer","route","folder"), order: col("order","#","stop","seq","sequence"), name: col("name","title","place","location name"),
    addr: col("address","street","full address","location"), note: col("note","notes","comment","comments","description"),
    url: col("url","link","google maps url"), sm: col("site map","sitemap","site map link"), lat: col("lat","latitude","y"), lng: col("lng","lon","long","longitude","x")};
  const byList = new Map();
  rows.slice(1).forEach(r => {
    const g = k => ci[k] > -1 ? (r[ci[k]] || "").trim() : "";
    const ln = g("list") || base;
    if (!byList.has(ln)) byList.set(ln, []);
    let lat = parseFloat(g("lat")), lng = parseFloat(g("lng"));
    if (isNaN(lat) || isNaN(lng)){ const c = coordsFromUrl(g("url")); lat = c ? c.lat : null; lng = c ? c.lng : null; }
    const note = [g("note"), ci.note !== H.indexOf("comment") && H.includes("comment") ? r[H.indexOf("comment")] : ""].filter(Boolean).join("\n");
    byList.get(ln).push({order: parseFloat(g("order")), p: {name: g("name") || g("addr"), address: g("addr"), note, lat, lng, _url: g("url"), sitemap: g("sm")}});
  });
  return [...byList].map(([name, arr]) => { if (arr.every(x => !isNaN(x.order))) arr.sort((a,b) => a.order - b.order); return {name, places: arr.map(x => x.p)}; });
}
function fromGeoJSON(j, base){
  const byList = new Map();
  (j.features || []).forEach(f => { if (!f.geometry || f.geometry.type !== "Point") return; const pr = f.properties || {};
    const ln = pr.list || base; if (!byList.has(ln)) byList.set(ln, {color: pr.color, items: []});
    byList.get(ln).items.push({order: +pr.order, p: {name: pr.name || pr.Name || pr.title || "", address: pr.address || "", note: pr.note || pr.description || "", lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0]}}); });
  return [...byList].map(([name, v]) => { if (v.items.every(x => !isNaN(x.order))) v.items.sort((a,b) => a.order - b.order); return {name, color: v.color, places: v.items.map(x => x.p)}; });
}
function fromKML(text, base){
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const txt = (el, tag) => { const n = el.getElementsByTagName(tag)[0]; return n ? n.textContent.trim() : ""; };
  const lists = [];
  const toPlace = pm => { const c = txt(pm, "coordinates").split(/[\s]+/)[0].split(",");
    const name = txt(pm, "name").replace(/^\d+\.\s+/, "");
    const desc = txt(pm, "description").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
    return {name, address: txt(pm, "address"), note: desc, lat: c.length > 1 ? +c[1] : null, lng: c.length > 1 ? +c[0] : null}; };
  const folders = [...doc.getElementsByTagName("Folder")].filter(f => [...f.children].some(ch => ch.tagName === "Placemark"));
  folders.forEach(f => lists.push({name: [...f.children].find(c => c.tagName === "name")?.textContent.trim() || base,
    places: [...f.children].filter(c => c.tagName === "Placemark").map(toPlace)}));
  const loose = [...doc.getElementsByTagName("Placemark")].filter(pm => pm.parentElement.tagName !== "Folder");
  if (loose.length) lists.push({name: base, places: loose.map(toPlace)});
  return lists;
}
async function geocodeMissing(lists){
  const todo = []; lists.forEach(l => l.places.forEach(p => { if (!hasLoc(p) && (p.address || p.name)) todo.push(p); }));
  if (!todo.length) return;
  let ok = 0;
  for (let i = 0; i < todo.length; i++){
    const p = todo[i]; toast(`Finding locations… ${i+1} / ${todo.length}`, 2500);
    try { const r = await geocode(p.address || p.name, 1); if (r[0]){ p.lat = +r[0].lat.toFixed(6); p.lng = +r[0].lng.toFixed(6); if (!p.address) p.address = r[0].address; ok++; } } catch(e){}
    if (i % 5 === 4){ save(); renderMap(); }
    await sleep(1100); // Nominatim allows ~1 request per second
  }
  lists.forEach(l => l.places.forEach(p => delete p._url));
  save(); render();
  toast(`Located ${ok} of ${todo.length}. ${todo.length - ok ? "Use Edit → Set on map for the rest." : ""}`, 5000);
}

// ---------- share ----------
function buildSelfFile(){
  const data = JSON.stringify({...S, lists: pubLists(S.lists)}).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16));
  return SOURCE.replace(/\/\*DATA_START\*\/[\s\S]*?\/\*DATA_END\*\//, () => "/*DATA_START*/" + data + "/*DATA_END*/");
}
async function linkFor(lists){
  const sub = {id: "link-" + lists.map(l => l.id).join("-").slice(0, 40), title: lists.length === 1 ? lists[0].name : S.title, savedAt: Date.now(),
    showLines: true, layout: S.layout, view: S.view,
    lists: lists.map(l => ({id: l.id, name: l.name, color: l.color, visible: true,
      places: l.places.map(p => ({id: p.id, name: p.name, address: p.address, note: redact(noteOf(p)), lat: p.lat, lng: p.lng}))}))};
  const bytes = new TextEncoder().encode(JSON.stringify(sub));
  const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const buf = new Uint8Array(await new Response(cs).arrayBuffer());
  let bin = ""; buf.forEach(b => bin += String.fromCharCode(b));
  return HOSTED + "#map=" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function makeLink(){
  const bytes = new TextEncoder().encode(JSON.stringify(S));
  const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const buf = new Uint8Array(await new Response(cs).arrayBuffer());
  let bin = ""; buf.forEach(b => bin += String.fromCharCode(b));
  return location.href.split("#")[0] + "#map=" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function routeLinks(places){
  // Google Maps directions links, max 10 stops each (origin + 8 waypoints + destination)
  const pts = places.filter(hasLoc), out = [];
  for (let i = 0; i < pts.length; i += 9){
    const seg = pts.slice(i, i + 10); if (seg.length < 2 && i > 0) break;
    const c = p => p.lat + "," + p.lng;
    if (seg.length === 1){ out.push({from: i+1, to: i+1, url: `https://www.google.com/maps/search/?api=1&query=${c(seg[0])}`}); break; }
    let u = `https://www.google.com/maps/dir/?api=1&origin=${c(seg[0])}&destination=${c(seg[seg.length-1])}&travelmode=driving`;
    if (seg.length > 2) u += "&waypoints=" + seg.slice(1, -1).map(c).join("%7C");
    out.push({from: i+1, to: i+seg.length, url: u});
  }
  return out;
}
function stopCount(l){ const n = new Set(l.places.map((p, i) => stopNum(p, i))); return n.size; }
function shareText(lists, perStop, routes){
  const parts = []; lists = pubLists(lists);
  lists.forEach(l => {
    const sc = stopCount(l);
    const lines = [`📍 ${l.name} (${sc} stop${sc===1?"":"s"})`];
    l.places.forEach((p, i) => {
      const hasNum = /^#\s*\d+/.test(p.note || "");
      let s = hasNum ? `${p.name || "Untitled"}` : `${i+1}. ${p.name || "Untitled"}`;
      if (p.address && p.address !== p.name) s += ` | ${p.address}`;
      if (p.note) s = hasNum ? `${p.note.replace(/\n+/g, " / ")}\n   ${s}` : s + `\n   ${p.note.replace(/\n+/g, " / ")}`;
      if (perStop && hasLoc(p)) s += `\n   https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
      if (p.smimg && SM[p.smimg]) s += `\n   Site map: in the map file (tap 📄 Site map)`;
      else if (p.sitemap) s += `\n   Site map: ${p.sitemap}`;
      lines.push(s);
    });
    if (routes){
      const rl = routeLinks(l.places);
      if (rl.length) lines.push("", rl.length === 1 ? "Route in Google Maps:" : "Route in Google Maps (in parts, 10 pins max per link):",
        ...rl.map(r => (rl.length > 1 ? `Pins ${r.from}-${r.to}: ` : "") + r.url));
    }
    parts.push(lines.join("\n"));
  });
  return parts.join("\n\n");
}
function routeFile(lists){
  // A stand-alone copy of the app holding only these routes
  const sub = JSON.parse(JSON.stringify(S));
  sub.lists = JSON.parse(JSON.stringify(pubLists(lists)));
  sub.lists.forEach(l => l.visible = true);
  sub.id = "share-" + lists.map(l => l.id).join("-").slice(0, 40);
  sub.title = lists.length === 1 ? lists[0].name : S.title;
  sub.savedAt = Date.now();
  sub.showLines = true;
  const data = JSON.stringify(sub).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16));
  const used = {}; sub.lists.forEach(l => l.places.forEach(p => { if (p.smimg && SM[p.smimg]) used[p.smimg] = SM[p.smimg]; }));
  const smData = Object.keys(used).length ? JSON.stringify(used) : "null";
  const html = SOURCE.replace(/\/\*DATA_START\*\/[\s\S]*?\/\*DATA_END\*\//, () => "/*DATA_START*/" + data + "/*DATA_END*/")
                     .replace(/\/\*SM_START\*\/[\s\S]*?\/\*SM_END\*\//, () => "/*SM_START*/" + smData + "/*SM_END*/");
  return {name: slug(sub.title) + ".html", html};
}
function openGoogleRoute(l){
  const rl = routeLinks(l.places);
  if (!rl.length) return toast("This route has no mapped stops");
  if (rl.length === 1){ window.open(rl[0].url, "_blank", "noopener"); return; }
  $("#dlgBody").innerHTML = `<h3>Open “${esc(l.name)}” in Google Maps</h3>
    <p>Google Maps takes up to 10 pins per route, so this route opens in ${rl.length} parts:</p>
    <div class="opts">${rl.map(r => `<a class="opt" href="${r.url}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><span style="font-size:20px">🗺️</span><span><b>Pins ${r.from}–${r.to}</b><small>Opens in Google Maps</small></span></a>`).join("")}</div>
    <footer><button class="btn" id="gmClose">Close</button></footer>`;
  $("#dlg").showModal(); $("#gmClose").onclick = () => $("#dlg").close();
}
$("#driversBtn").onclick = () => openDrivers();
// ---------- 📍 Crew: where every signed-in driver and helper is (admin only) ----------
const LIVE = {on: false, layer: null, people: [], timer: null, now: 0};
const agoTxt = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : new Date(t).toLocaleDateString([], {month: "short", day: "numeric"}); };
const liveColor = p => p.off ? "#80868b" : Date.now() - p.t < 60e3 ? "#188038" : Date.now() - p.t < 5 * 60e3 ? "#e37400" : "#80868b";   // green < 1 min, orange 1-5 min (signal lost), grey older / signed out
const liveWho = p => p.kind === "helper" ? `👷 ${esc(p.name)} <small style="color:#6b7385">(helper with ${esc(p.driver || "?")})</small>` : `🚚 ${esc(p.name)}`;
const liveState = p => p.off ? `Signed out ${p.offT ? new Date(p.offT).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}) : ""} · last seen ${agoTxt(p.t)}` : `Updated ${agoTxt(p.t)}`;
async function liveFetch(){
  const j = await adminApi("live.list"); if (!j || !j.ok) return false;
  LIVE.people = j.people || []; liveDraw(); const box = $("#lvList"); if (box) liveListHtml(box); return true;
}
function liveDraw(){
  if (!LIVE.layer) LIVE.layer = L.layerGroup();
  LIVE.layer.clearLayers(); if (!LIVE.on) return;
  LIVE.layer.addTo(map);
  LIVE.people.filter(p => isFinite(p.lat) && isFinite(p.lng)).forEach(p => {
    const ini = String(p.name || "?").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
    const icon = L.divIcon({className: "", iconSize: [34, 34], iconAnchor: [17, 17],
      html: `<div style="width:34px;height:34px;border-radius:50%;background:${liveColor(p)};color:#fff;font:700 13px system-ui;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)">${p.kind === "helper" ? "👷" : esc(ini)}</div>`});
    L.marker([p.lat, p.lng], {icon, zIndexOffset: 2000}).addTo(LIVE.layer)
      .bindTooltip(esc(p.name), {direction: "top", offset: [0, -16]})
      .bindPopup(`<b>${liveWho(p)}</b>${p.truck ? `<br>Truck ${esc(p.truck)}` : ""}<br>${liveState(p)}${p.acc ? ` · ±${p.acc} m` : ""}
        ${p.shift ? "<br>🟢 On shift" : ""}${p.nav ? `<br>🧭 ${esc(p.nav)}` : ""}
        <br><a href="https://www.google.com/maps?q=${p.lat},${p.lng}" target="_blank" rel="noopener">Open in Google Maps</a>`);
  });
}
function liveListHtml(box){
  box.innerHTML = LIVE.people.length ? LIVE.people.map((p, i) => `<div style="display:flex;gap:10px;align-items:center;padding:9px 0;border-top:1px solid var(--line)">
      <span style="width:12px;height:12px;border-radius:50%;background:${liveColor(p)};flex:none"></span>
      <div style="flex:1;min-width:0"><div>${liveWho(p)}${p.truck ? ` <small style="color:#6b7385">· Truck ${esc(p.truck)}</small>` : ""}</div>
        <small style="color:#6b7385">${liveState(p)}${p.shift ? " · 🟢 on shift" : ""}${p.nav ? `<br>🧭 ${esc(p.nav)}` : ""}</small></div>
      ${isFinite(p.lat) ? `<button class="btn" data-lvgo="${i}" style="min-height:34px;padding:4px 10px">Show</button>` : ""}</div>`).join("")
    : `<p style="color:#6b7385">No one has shared a location yet. Crews show up here once they open the app signed in.</p>`;
  box.querySelectorAll("[data-lvgo]").forEach(b => b.onclick = () => { const p = LIVE.people[+b.dataset.lvgo]; $("#dlg").close();
    map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15));
    LIVE.layer.eachLayer(m => { const ll = m.getLatLng(); if (ll.lat === p.lat && ll.lng === p.lng) m.openPopup(); }); });
}
async function openCrewLive(){
  LIVE.on = true; $("#crewLiveBtn").classList.add("primary");
  if (!LIVE.timer) LIVE.timer = setInterval(() => { if (LIVE.on && !document.hidden) liveFetch(); }, 15000);
  $("#dlgBody").innerHTML = `<h3>📍 Crew locations</h3>
    <p style="font-size:14px;color:#6b7385;margin-top:0">Drivers and helpers signed in to the app. Phones report every 30 seconds while the app is open. Green = within the last minute, orange = no signal for 1–5 min, grey = longer or signed out.</p>
    <div id="lvList"><p>Loading…</p></div>
    <footer><button class="btn" type="button" id="lvHide">Hide from map</button><button class="btn primary" type="button" id="lvClose">Close</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  $("#lvClose").onclick = () => d.close();
  $("#lvHide").onclick = () => { LIVE.on = false; liveDraw(); $("#crewLiveBtn").classList.remove("primary"); d.close(); };
  if (!(await liveFetch())){ const b = $("#lvList"); if (b) b.innerHTML = `<p style="color:var(--danger)">Couldn't load crew locations. Update the spreadsheet code (Code.gs) and check your connection.</p>`; }
}
$("#crewLiveBtn").onclick = () => openCrewLive();
if (ADMIN) $("#crewLiveBtn").style.display = "";
{ const n = $("#liveNoteMenu"); if (n && ACCESS && ACCESS.role === "crew" && (ACCESS.kind || "driver") !== "guest") n.style.display = ""; }
// ---------- Helpers for Disposal / Commercial: the admin adds a helper to a driver (same PIN in every section) ----------
if (window.__SECTION === "commercial" && ADMIN){ $("#helpersBtn").style.display = ""; $("#helpersBtn").onclick = () => openHelpers(); }
async function openHelpers(pick){
  $("#dlgBody").innerHTML = `<h3>👷 Helpers</h3><p>Loading drivers…</p><footer><button class="btn" id="hpClose">Close</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal(); $("#hpClose").onclick = () => d.close();
  const j = await adminApi("drivers.list", {section: window.__SECTION}); if (!d.open) return;
  if (!j || !j.ok){ $("#dlgBody").querySelector("p").textContent = "Couldn't load the drivers: " + apiErr(j); return; }
  const drs = (j.drivers || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const cur = drs.find(x => x.id === pick) || null;
  const fld = "width:100%;box-sizing:border-box;font-size:16px;padding:9px 11px;border:1px solid var(--line);border-radius:10px;min-height:42px";
  $("#dlgBody").innerHTML = `<h3>👷 Helpers</h3>
    <p style="margin-top:0;color:#6b7385;font-size:14px">A helper rides with one driver and sees that driver's work in every section (Snow, Disposal, Commercial). Their PIN is the same everywhere. The helper's phone number must already be in 👥 Drivers › 🎫 Others.</p>
    <label style="font-weight:600">Driver</label>
    <select id="hpDrv" style="${fld};margin:4px 0 10px"><option value="">— Pick a driver —</option>${drs.map(x => `<option value="${esc(x.id)}" ${cur && cur.id === x.id ? "selected" : ""}>${esc(x.name)}${(x.helpers || []).length ? " · " + x.helpers.length + " helper" + (x.helpers.length === 1 ? "" : "s") : ""}</option>`).join("")}</select>
    <div id="hpBody">${cur ? "" : `<p style="color:#6b7385">Pick a driver to see or add their helpers.</p>`}</div>
    <footer><button class="btn" id="hpClose">Close</button></footer>`;
  $("#hpClose").onclick = () => d.close();
  $("#hpDrv").onchange = () => openHelpers($("#hpDrv").value);
  if (!cur) return;
  const hs = cur.helpers || [];
  $("#hpBody").innerHTML = (hs.length ? hs.map(h => `<div style="border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin:6px 0">
      <b>${esc(h.name || "Helper")}</b> <small style="color:#6b7385">${esc(h.phone || "")} · PIN <b>${esc(h.pin)}</b></small>
      <div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap;align-items:center">
        <label style="display:flex;gap:6px;align-items:center;font-size:14px"><input type="checkbox" data-hperm="${esc(h.id)}" ${h.canSubmit ? "checked" : ""}> Can record work</label>
        <button class="btn" type="button" data-hsend="${esc(h.id)}">📤 Send PIN</button>
        <button class="btn danger" type="button" data-hdel="${esc(h.id)}">Remove</button></div></div>`).join("") : `<p style="color:#6b7385">${esc(cur.name)} has no helpers yet.</p>`) +
    `<div style="border:1px dashed #9aa0a6;border-radius:10px;padding:8px;margin:10px 0 0"><b>＋ Add a helper for ${esc(cur.name)}</b>
      <input id="hpPhone" type="tel" inputmode="tel" placeholder="Helper's phone number (must be in Others)" style="${fld};margin:6px 0">
      <input id="hpName" placeholder="Name (optional)" autocapitalize="words" style="${fld};margin-bottom:6px">
      ${permChoice("hpPerm", true)}
      <button class="btn primary" id="hpGo" type="button">Add &amp; get PIN</button></div>`;
  $("#hpGo").onclick = async () => { const ph = $("#hpPhone").value.trim(), nm = $("#hpName").value.trim().replace(/\s+/g, " ");
    if (ph.replace(/\D/g, "").length < 10){ toast("Type the helper's 10-digit phone number.", 3500); return $("#hpPhone").focus(); }
    const canSubmit = (document.querySelector('[name="hpPerm"]:checked') || {}).value === "yes";
    $("#hpGo").disabled = true;
    const r = await adminApi("helpers.save", {helper: {driverId: cur.id, name: nm, phone: ph, canSubmit}});
    if (!r || !r.ok){ $("#hpGo").disabled = false; return toast(r && /^(not in others|phone|already helper|helper elsewhere)$/.test(r.error) ? helperErr(r) : "Couldn't add: " + apiErr(r), 4000); }
    sendHelperPin(r.helper, cur.name, () => openHelpers(cur.id)); };
  $("#hpBody").querySelectorAll("[data-hsend]").forEach(b => b.onclick = () => { const h = hs.find(q => q.id === b.dataset.hsend); if (h) sendHelperPin(h, cur.name, () => openHelpers(cur.id)); });
  $("#hpBody").querySelectorAll("[data-hperm]").forEach(c => c.onchange = async () => { const h = hs.find(q => q.id === c.dataset.hperm); if (!h) return; c.disabled = true;
    const r = await adminApi("helpers.permission", {id: h.id, canSubmit: c.checked}); c.disabled = false;
    if (!r || !r.ok){ c.checked = !c.checked; return toast("Couldn't change: " + apiErr(r), 4000); }
    toast(`${h.name}: ${c.checked ? "can record work" : "view only"}`, 3000); });
  $("#hpBody").querySelectorAll("[data-hdel]").forEach(b => b.onclick = async () => { const h = hs.find(q => q.id === b.dataset.hdel); if (!h) return;
    b.disabled = true; const r = await adminApi("helpers.delete", {id: h.id}); if (!r || !r.ok){ b.disabled = false; return toast("Couldn't remove: " + apiErr(r), 4000); }
    toast((h.name || "Helper") + " removed. Their PIN stops working within 2 minutes."); openHelpers(cur.id); });
}
// ---------- East-West Commercial: M-F and MP M-S routes from the commercial database; the admin gives each route to a driver ----------
if (window.__SECTION === "commercial"){
  document.body.classList.add("commercial");
  if (ADMIN) $("#commAssignBtn").style.display = "";
  const fetchComm = async () => { try {
      return ADMIN ? await apiCall({action: "commercial.list", admin: (await getAdminKeys()).pw}, 20000)
                   : await apiCall({action: "commercial.mine", pin: ACCESS.pin}, 20000); } catch(e){ return null; } };
  const applyComm = j => { window.__COMM = j; const m = window.__commMap(j, ADMIN);
    const sig = JSON.stringify(m.lists.map(l => [l.id, l.driver, l.places.map(p => [p.id, p.name, p.note, p.lat, p.lng])]));
    if (sig === window.__COMM_SIG) return; window.__COMM_SIG = sig;
    S.lists = m.lists; if (ui.openList && !getList(ui.openList)) ui.openList = null; renderSide(); renderMap(); };
  setInterval(async () => { if (document.hidden || NAV.on || $("#dlg").open) return; const j = await fetchComm(); if (j && j.ok) applyComm(j); }, 5 * 60000);
  if (!ADMIN && !S.lists.length) setTimeout(() => toast("No commercial routes are given to you yet. The office assigns them.", 5000), 800);
  $("#commAssignBtn").onclick = async () => {
    $("#dlgBody").innerHTML = `<h3>🚚 Assign routes</h3><p>Loading…</p>`;
    const d = $("#dlg"); if (!d.open) d.showModal();
    const j = await fetchComm(); if (!d.open) return;
    if (!j || !j.ok){ $("#dlgBody").innerHTML = `<h3>🚚 Assign routes</h3><p>Couldn't load the routes: ${esc(apiErr(j))}</p><footer><button class="btn" id="caClose">Close</button></footer>`; $("#caClose").onclick = () => d.close(); return; }
    const drs = (j.drivers || []).slice().sort((a, b) => a.name.localeCompare(b.name)), sync = j.sync;
    const opts = r => `<option value="">— No driver —</option>` + drs.map(x => `<option value="${esc(x.id)}" ${x.id === r.driverId ? "selected" : ""}>${esc(x.name)}</option>`).join("");
    const grp = g => { const rs = (j.routes || []).filter(r => r.group === g); return rs.length ? rs.map(r => `<div class="row" style="justify-content:space-between;gap:8px;margin:12px 0;align-items:center;flex-wrap:nowrap">
        <span style="min-width:0"><b style="font-size:17px">${esc(g)}</b><br><small style="color:#6b7385">Today: ${esc(r.name.replace(/^.*?·\s*/, ""))} · ${r.stops.length} stop${r.stops.length === 1 ? "" : "s"} due</small></span>
        <select data-cnum="${esc(r.num)}" style="font-size:16px;padding:8px;border:1px solid var(--line);border-radius:10px;max-width:55%">${opts(r)}</select></div>`).join("") : ""; };
    $("#dlgBody").innerHTML = `<h3>🚚 Assign routes</h3>
      <p style="margin-top:0;color:#6b7385;font-size:14px">Pick who drives M-F and who drives MP M-S. It stays the same every day: each morning they (and their helpers) see that day's stops under East-West Commercial. M-F only shows what the run-sheet calendar says is due that day.</p>
      ${grp("M-F")}${grp("MP M-S")}
      <p style="font-size:13px;color:#6b7385;margin-top:14px">${sync ? "Routes last synced from the commercial database " + new Date(sync.t).toLocaleString([], {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}) + "." : "No routes synced yet."} To update them, use ⟳ Sync commercial on the commercial database page (Menu › ⚙ Settings has the button).</p>
      <footer><button class="btn primary" id="caClose">Done</button></footer>`;
    $("#caClose").onclick = () => { d.close(); applyComm(j); };
    $("#dlgBody").querySelectorAll("[data-cnum]").forEach(sel => sel.onchange = async () => {
      const r = j.routes.find(x => x.num === sel.dataset.cnum); sel.disabled = true;
      const res = await adminApi("commercial.assign", {num: r.num, driverId: sel.value}); sel.disabled = false;
      if (!res || !res.ok){ sel.value = r.driverId || ""; return toast("Couldn't save: " + apiErr(res), 4000); }
      const dr = drs.find(x => x.id === sel.value); r.driverId = dr ? dr.id : ""; r.driver = dr ? dr.name : "";
      toast(r.group + (dr ? " → " + dr.name : ": no driver"), 2500); });
  };
}
// ---------- East-West Disposal: today's sales orders, refreshed every minute; the admin assigns drivers ----------
const DISP = {sig: "", pending: null, timer: null};
if (window.__SECTION === "disposal"){
  document.body.classList.add("disposal");
  if (ADMIN) $("#assignBtn").style.display = "";
  const fetchDisp = async () => { try {
      return ADMIN ? await apiCall({action: "disposal.list", admin: (await getAdminKeys()).pw}, 20000)
                   : await apiCall({action: "disposal.mine", pin: ACCESS.pin}, 20000); } catch(e){ return null; } };
  const applyDisp = j => {
    window.__DISP = j; const l = S.lists[0]; if (!l) return;
    const m = window.__dispMap(j, ADMIN); l.places = m.lists[0].places; l.name = m.lists[0].name;
    const n = (j.orders || []).filter(o => o.status === "check").length, ac = $("#assignCheck"); if (ac) ac.textContent = ADMIN && n ? "· " + n + " to check" : "";
    renderSide(); renderMap();
  };
  DISP.sig = JSON.stringify([(window.__DISP || {}).orders || [], (window.__DISP || {}).pinFix || {}]);
  applyDisp(window.__DISP || {orders: []});
  DISP.timer = setInterval(async () => {          // every minute: pick up new, changed, moved or cancelled orders
    if (document.hidden) return;
    const j = await fetchDisp(); if (!j || !j.ok) return;
    const sig = JSON.stringify([j.orders || [], j.pinFix || {}]);   // a published pin fix also refreshes the list
    if (sig === DISP.sig){ window.__DISP = j; return; }
    if (NAV.on){ DISP.pending = j; if (!DISP.told){ DISP.told = true; toast("Orders changed. The list updates when you leave Drive mode.", 4000); } return; }
    const was = (window.__DISP && window.__DISP.orders || []).length;
    DISP.sig = sig; DISP.told = false; applyDisp(j);
    if (!ADMIN) toast(j.orders.length > was ? "🚛 New order added to your list" : "🚛 Your orders were updated", 3500);
    if ($("#dlg").open && $("#asList")) openAssign();
  }, 60000);
  setInterval(() => { if (!NAV.on && DISP.pending){ const j = DISP.pending; DISP.pending = null; DISP.sig = JSON.stringify(j.orders || []); DISP.told = false; applyDisp(j); } }, 5000);
}
function dispAgo(t){ if (!t) return "never"; const s = Math.round((Date.now() - t) / 1000); return s < 90 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : new Date(t).toLocaleString([], {hour: "numeric", minute: "2-digit", month: "short", day: "numeric"}); }
function openAssign(){
  const j = window.__DISP || {orders: [], drivers: []}, drs = (j.drivers || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const sync = j.sync, stale = !sync || Date.now() - sync.t > 5 * 60e3;
  const opts = sel => `<option value="">— Not assigned —</option>` + drs.map(d => `<option value="${esc(d.id)}" ${d.id === sel ? "selected" : ""}>${esc(d.name)}</option>`).join("");
  const row = o => `<div style="border:1px solid ${o.status === "check" ? "#f29900" : "var(--line)"};background:${o.status === "check" ? "#fff8e6" : "#fff"};border-radius:12px;padding:10px 12px;margin:8px 0">
      <div style="display:flex;gap:8px;align-items:baseline"><b style="min-width:30px">#${esc(o.pin)}</b><div style="flex:1;min-width:0"><b>${esc(o.customer)}</b><br><small style="color:#6b7385">${esc(o.address)}</small>
      ${o.memo ? `<small style="display:block">${esc(o.memo)}</small>` : ""}<small style="display:block;color:#6b7385">Dispatch driver: <b>${esc(o.dispatchDriver || "—")}</b></small>
      ${o.status === "check" ? `<small style="display:block;color:#b06000">⚠️ ${esc(o.reason || "Please check")}</small>` : ""}</div></div>
      <div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap">
        <select data-asel="${esc(o.id)}" style="flex:1;min-width:160px;font-size:16px;padding:8px;border:1px solid var(--line);border-radius:8px">${opts(o.driverId)}</select>
        ${o.status === "check" ? `<button type="button" class="btn primary" data-aok="${esc(o.id)}" style="min-height:38px">✓ Confirm</button>` : ""}
        ${o.dispatchDriver && !/^(HOLD|TBD|NONE)\W*$/i.test(o.dispatchDriver) ? `<label style="display:flex;gap:6px;align-items:center;font-size:13px;color:#6b7385;width:100%"><input type="checkbox" data-arem="${esc(o.id)}"> Always match "${esc(o.dispatchDriver)}" to this driver</label>` : ""}
      </div></div>`;
  const chk = (j.orders || []).filter(o => o.status === "check"), ok = (j.orders || []).filter(o => o.status !== "check");
  $("#dlgBody").innerHTML = `<h3>🚛 Assign drivers · today</h3>
    <p style="font-size:14px;margin-top:0;color:${stale ? "var(--danger)" : "#6b7385"}">${sync ? `Orders from dispatch updated ${dispAgo(sync.t)} · ${sync.count} orders` : "No orders received from dispatch yet."}${stale ? ` Is the dispatch sync tab open on the office computer? <a href="${esc(DSYNC_BOOKMARKLET)}" data-bm="1" style="font-weight:600">⟳ Sync dispatch</a> (drag to the bookmarks bar there)` : ""}</p>
    <div id="asList">${chk.length ? `<h4 style="margin:10px 0 0;color:#b06000">⚠️ Check these (${chk.length}). Not sent to anyone until confirmed</h4>${chk.map(row).join("")}` : ""}
    <h4 style="margin:14px 0 0">Assigned (${ok.length})</h4>${ok.map(row).join("") || `<p style="color:#6b7385">None yet.</p>`}</div>
    <footer><button class="btn primary" type="button" id="asClose">Done</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  $("#asClose").onclick = () => d.close();
  d.querySelectorAll("[data-bm]").forEach(a => a.onclick = ev => { ev.preventDefault(); toast("Drag this link to the bookmarks bar on the office computer.", 3500); });
  const send = async (id, driverId, btn) => {
    const rem = $(`[data-arem="${id}"]`); btn && (btn.disabled = true);
    const r = await adminApi("disposal.assign", {id, driverId, date: j.date, remember: !!(rem && rem.checked)});
    if (!r || !r.ok){ toast("Couldn't save that: " + apiErr(r), 4000); btn && (btn.disabled = false); return; }
    const o = (j.orders || []).find(x => x.id === id); if (o) Object.assign(o, r.order);
    if (r.also){ const f = await adminApi("disposal.list", {date: j.date}); if (f && f.ok) window.__DISP = f; }
    toast(driverId ? `✓ #${r.order.pin} → ${r.order.driver}${r.also ? ` (and ${r.also} more ${r.order.dispatchDriver} orders)` : ""}` : `#${r.order.pin} unassigned`, 3000);
    const st = d.querySelector("#asList").scrollTop; openAssign();
    const S0 = window.__DISP; const n = (S0.orders || []).filter(o => o.status === "check").length, ac = $("#assignCheck"); if (ac) ac.textContent = n ? "· " + n + " to check" : "";
    const l = S.lists[0]; if (l){ l.places = window.__dispMap(S0, true).lists[0].places; renderSide(); renderMap(); }
  };
  d.querySelectorAll("[data-asel]").forEach(sel => sel.onchange = () => send(sel.dataset.asel, sel.value));
  d.querySelectorAll("[data-aok]").forEach(b => b.onclick = () => { const v = d.querySelector(`[data-asel="${b.dataset.aok}"]`).value; if (!v) return toast("Pick a driver first", 2500); send(b.dataset.aok, v, b); });
}
$("#assignBtn").onclick = () => openAssign();

// ---------- crew phones: report where they are while the app is open (drivers and helpers only) ----------
const LIVEME = {last: null, lastT: 0, pos: null, watch: null, warned: false};
// Keep the GPS running while the app is open: a one-off reading often returns a rough cell-tower/Wi-Fi fix (±1-3 km)
// before the GPS locks on. Watching continuously gives the satellite fix (usually ±5-30 m).
function liveWatch(){
  if (LIVEME.watch != null || !navigator.geolocation || document.hidden) return;
  LIVEME.watch = navigator.geolocation.watchPosition(q => {
    const f = {lat: q.coords.latitude, lng: q.coords.longitude, acc: q.coords.accuracy || 9999, t: Date.now()}, old = LIVEME.pos;
    // keep a sharp fix over a rough one, unless the sharp one is getting old
    if (!old || f.acc <= old.acc * 1.5 || Date.now() - old.t > 45000) LIVEME.pos = f;
    try { noteNear(f); } catch(e){}
    if (f.acc > 500 && !LIVEME.warned && Date.now() - LIVEME.since > 60000){ LIVEME.warned = true;
      toast(`📍 Your phone is only giving a rough location (±${Math.round(f.acc / 100) / 10} km). Turn on Precise Location for your browser in the phone's Settings.`, 9000); }
  }, () => {}, {enableHighAccuracy: true, maximumAge: 5000, timeout: 30000});
}
function liveUnwatch(){ if (LIVEME.watch != null){ try { navigator.geolocation.clearWatch(LIVEME.watch); } catch(e){} LIVEME.watch = null; } }
async function liveFix(){
  for (let i = 0; i < 16; i++){                      // up to ~8 s for the GPS to answer
    const p = LIVEME.pos; if (p && Date.now() - p.t < 60000 && (p.acc <= 100 || i >= 10)) return p;
    await new Promise(r => setTimeout(r, 500));
  }
  const p = LIVEME.pos; if (p && Date.now() - p.t < 60000) return p;
  return gpsNow();
}
async function livePing(off){
  if (!(ACCESS && ACCESS.role === "crew" && ACCESS.pin && (ACCESS.kind || "driver") !== "guest") || !logUrl()) return;
  if (!off && document.hidden) return;
  if (!off) liveWatch();
  const g = off ? null : await liveFix(); if (!off && !g) return;
  let nav = ""; try { if (NAV.on && NAV.list){ const st = navStops(NAV.list)[NAV.idx]; nav = `${NAV.list.name} → stop ${st ? st.num : "?"}`; } } catch(e){}
  try { await apiCall({action: "crew.ping", pin: ACCESS.pin, off: !!off, lat: g ? +g.lat.toFixed(6) : "", lng: g ? +g.lng.toFixed(6) : "", acc: g ? Math.round(g.acc || 0) : "",
    shift: !!lsGet(SHIFT), truck: (lsGet("routemaps:driver") || {}).truck || ACCESS.truck || "", nav}, 12000);
    if (g){ LIVEME.last = g; LIVEME.lastT = Date.now(); } } catch(e){}
}
if (ACCESS && ACCESS.role === "crew" && (ACCESS.kind || "driver") !== "guest"){
  setTimeout(() => livePing(), 4000); setInterval(() => livePing(), 30000);   // every 30 s, so the office can tell when a phone loses signal
  LIVEME.since = Date.now(); liveWatch();
  document.addEventListener("visibilitychange", () => { if (!document.hidden){ LIVEME.lastT = 0; liveWatch(); livePing(); } else liveUnwatch(); });
  if (!lsGet("routemaps:liveNote")){ lsSet("routemaps:liveNote", 1); setTimeout(() => toast("📍 While this app is open, your location is shared with the office.", 6000), 4000); }
}
function openShareDialog(){
  const C = SHARE_CTX;
  const web = /^https?:/.test(location.protocol);
  const cur = ui.openList && getList(ui.openList);
  let canShareFiles = false;
  try { canShareFiles = !!(navigator.canShare && navigator.canShare({files: [new File(["x"], "t.html", {type: "text/html"})]})); } catch(e){}
  const isPhone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const opt = {...(lsGet("routemaps:shareopts") || {list: false, stops: false}), gmaps: false, file: false, link: true};   // Google Maps link off unless ticked each time
  $("#dlgBody").innerHTML = `<h3>Send to ${esc(C.name)}</h3>
    <div class="pinbox"><div style="font-size:14px">${esc(C.name)}'s PIN</div><div class="pincode">${esc(C.pin)}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:6px"><button class="btn" id="shCopyPin" style="min-height:36px">Copy PIN</button>
</div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-weight:600">📱 Phone
        <input id="shPhone" type="tel" inputmode="tel" placeholder="e.g. 416 555 0123" style="flex:1;min-width:0;font-size:16px;padding:8px 10px;border:1px solid var(--line);border-radius:8px"></label>
      <small style="color:#3c4352;display:block;margin-top:4px">💬 SMS texts this number straight from the office number. WhatsApp opens with the message filled in.</small>
      <small style="color:#3c4352;display:block;margin-top:6px">The PIN is included in the message. Runs right now: ${C.lists.map(l => esc(l.name)).join(", ") || "none"}.</small></div>
    <label style="display:none">Route
      <select id="shScope"><option value="ctx">ctx</option></select></label>
    <div class="section-title">Include</div>
    <div style="display:grid;gap:6px">
      <label class="opt" style="cursor:pointer"><input type="checkbox" id="inLink" checked disabled><span><b>🔑 Sign-in instructions</b><small>The app's web address and how to sign in with their PIN. They'll always see the runs you assign, even after you change them.</small></span></label>
      <label class="opt" style="cursor:pointer"><input type="checkbox" id="inFile" ${opt.file?"checked":""}><span><b>📄 Map file (.html)</b><small>A copy of these runs as a file (access codes hidden). <b>No PIN needed</b>: anyone with the file can open it.</small></span></label>
      <label class="opt" style="cursor:pointer"><input type="checkbox" id="inG" ${opt.gmaps?"checked":""}><span><b>🗺️ Google Maps route link</b><small>Opens the stops in order in the Google Maps app (up to 10 pins per link).</small></span></label>
      <label class="opt" style="cursor:pointer"><input type="checkbox" id="inList" ${opt.list?"checked":""}><span><b>📝 Stop list</b><small>Numbered stops with addresses and notes, written into the message. <label style="display:inline"><input type="checkbox" id="inStops" ${opt.stops?"checked":""}> add a map link for each stop</label></small></span></label>
    </div>
    <details style="margin-top:8px"><summary style="cursor:pointer;color:var(--muted);font-size:13px">Preview / edit message</summary>
      <textarea id="shText" style="width:100%;height:150px;margin-top:6px;border:1px solid var(--line);border-radius:8px;padding:8px;font:12.5px/1.4 ui-monospace,Consolas,monospace" spellcheck="false"></textarea>
      <small id="shCount" style="color:var(--muted)"></small>
    </details>
    <div class="section-title">Send with</div>
    <div class="row" style="flex-wrap:wrap;gap:8px">
      ${canShareFiles ? `<button class="btn primary" id="shNative">📤 Share…</button>` : ""}
      <button class="btn" id="shWa" style="background:#25d366;border-color:#25d366;color:#fff">WhatsApp</button>
      <button class="btn" id="shGmail" style="background:#ea4335;border-color:#ea4335;color:#fff">Gmail</button>
      <button class="btn" id="shMail">✉️ Email app</button>
      <button class="btn" id="shSms">💬 SMS</button>
      <button class="btn" id="shCopy">Copy text</button>
      <button class="btn" id="shCopyMail">📋 Copy for email</button>
      <button class="btn" id="shDl">⬇ Map file only</button>
    </div>
    <p id="shHint" style="font-size:12.5px;color:#6b7385;margin-top:10px"></p>
    <details><summary style="cursor:pointer;color:var(--muted);font-size:13px">More: whole map, KML, copy link</summary>
      <div class="opts" style="margin-top:6px">
        <button class="opt" id="shFile"><span style="font-size:20px">🗂️</span><span><b>Download full map file</b><small>Every route in one file, for someone who needs them all.</small></span></button>
        <button class="opt" id="shLink"><span style="font-size:20px">🔗</span><span><b>Copy phone link</b><small>Copies the web link for the route(s) picked above.</small></span></button>
        <button class="opt" id="shKml"><span style="font-size:20px">🌍</span><span><b>Export KML</b><small>For Google Earth or Google My Maps.</small></span></button>
      </div></details>
    <footer><button class="btn" id="shClose">Close</button></footer>`;
  const d = $("#dlg"); d.showModal();
  const ta = $("#shText"); let edited = false;
  const lists = () => C.lists;
  const title = () => { const ls = lists(); return ls.length === 1 ? ls[0].name : S.title; };
  const inc = () => ({file: $("#inFile").checked, link: $("#inLink").checked, gmaps: $("#inG").checked, list: $("#inList").checked, stops: $("#inStops").checked});
  let linkText = "";
  const build = () => {
    const o = inc(), ls = lists(), parts = [];
    if (o.link && linkText) parts.push(linkText);
    if (o.list) parts.push(shareText(ls, o.stops, false));
    else parts.push(ls.map(l => { const sc = stopCount(l); return `📍 ${l.name} (${sc} stop${sc===1?"":"s"})`; }).join("\n"));
    if (o.gmaps) ls.forEach(l => { const rl = routeLinks(l.places); if (rl.length) parts.push((ls.length > 1 ? l.name + "\n" : "") + (rl.length === 1 ? "Open in Google Maps:\n" : "Open in Google Maps (in parts, 10 pins max per link):\n") + rl.map(r => (rl.length > 1 ? `Pins ${r.from}-${r.to}: ` : "") + r.url).join("\n")); });
    return parts.join("\n\n");
  };
  const makeLinkText = async () => { linkText = "";
    if (!inc().link) return;
    linkText = `🔑 ${C.name}, here's the salt route app.\n\nPlease press on the blue link: ${C.link}\n\nSign in with your PIN: ${C.pin}\nYou'll see the runs the office assigns you, and they update automatically.`; };
  const refresh = async (relink) => { if (relink) { await makeLinkText(); }
    lsSet("routemaps:shareopts", inc()); if (!edited) ta.value = build(); const n = ta.value.length;
    $("#shCount").textContent = n + " characters" + (n > 1800 ? " · long: some email apps cut it off, so use Copy text or Share…" : "");
    $("#shHint").textContent = inc().file
      ? (canShareFiles ? (isPhone ? "Every button opens your phone’s share menu with the map file already attached. Pick the app and send."
                                         : "WhatsApp, Email, SMS and Share… open your computer’s share menu with the map file already attached. Gmail in the browser can’t receive files, so for Gmail the file downloads and you attach it with 📎.")
                       : "This browser can’t attach files for you: the map file downloads and you attach it with 📎 before sending. (Chrome on Windows/Android and Safari on iPhone can attach it automatically.)")
      : "Only the message text is sent. Turn on Map file to send a copy they can open as a map."; };
  ["inFile","inLink","inG","inList","inStops"].forEach(id => $("#" + id).onchange = () => { refresh(id === "inLink" || id === "inPin"); });
  $("#shCopyPin").onclick = async () => { try { await navigator.clipboard.writeText(C.pin); toast("PIN copied"); } catch(e){ toast("Couldn't copy here"); } };
  ta.oninput = () => { edited = true; refresh(); };
  refresh(true);
  const enc = s => encodeURIComponent(s);
  const dlFile = () => { const f = routeFile(lists()); download(f.name, f.html, "text/html"); return f.name; };
  const shareWithFile = async (app) => {
    // Hands the map file + message to the device's share menu; the chosen app gets the file already attached.
    const f = routeFile(lists());
    const data = {title: title(), text: ta.value + `\n\n🗺️ Attached: ${f.name}. Save it, then open it in a web browser (Chrome/Safari) to see the route on a map.`,
                  files: [new File([f.html], f.name, {type: "text/html"})]};
    try { await navigator.share(data); d.close(); toast("Sent to the share menu with the map file attached"); return true; }
    catch(e){ if (e.name === "AbortError") return true; return false; }
  };
  const viaLink = async (url, app) => {
    if (inc().file && canShareFiles && (app !== "Gmail" || isPhone)){
      toast(`Choose ${app === "your email app" ? "your email app" : app === "your messages app" ? "Messages" : app} in the share menu. The map file is already attached.`, 6000);
      if (await shareWithFile(app)) return;
    }
    let n = null;
    if (url.startsWith("http")){ window.open(url, "_blank", "noopener"); if (inc().file) n = dlFile(); }
    else { if (inc().file) n = dlFile(); setTimeout(() => { location.href = url; }, n ? 700 : 0); }
    if (n) showAttachSteps(n, app);
  };
  const showAttachSteps = (n, app) => {
    $("#dlgBody").innerHTML = `<h3>One more step: attach the map file</h3>
      <p>${esc(app)} can't take the file automatically, so it was saved to your <b>Downloads</b> folder:</p>
      <p style="font:13px ui-monospace,Consolas,monospace;background:#f3f5f9;padding:8px;border-radius:6px;word-break:break-all">${esc(n)}</p>
      <ol style="padding-left:18px;color:#3c4352;margin:8px 0">
        <li>In the ${esc(app)} message that just opened, click the 📎 attach button (or drag the file in from Downloads).</li>
        <li>Pick <b>${esc(n)}</b> and send.</li></ol>
      <p style="font-size:12.5px;color:#6b7385">The recipient saves the attachment and opens it in Chrome or Safari. Phone email apps often show HTML files as plain text, so the Google Maps links in the message are the quickest way to view the route on a phone.</p>
      <footer><button class="btn primary" id="okAttach">Done</button></footer>`;
    $("#okAttach").onclick = () => d.close();
  };
  // phone: remembered per person; a PIN that is a phone number is used automatically
  const phones = lsGet("routemaps:phones") || {}, pinDigits = String(C.pin || "").replace(/\D/g, "");
  const ph = $("#shPhone"); ph.value = C.phone || phones[C.name] || (/^1?\d{10}$/.test(pinDigits) ? pinDigits : "");
  ph.onchange = () => { const p2 = lsGet("routemaps:phones") || {}; p2[C.name] = ph.value.trim(); lsSet("routemaps:phones", p2); };
  const intl = () => { let d = ph.value.replace(/\D/g, ""); if (d.length === 10) d = "1" + d; return d.length >= 11 ? d : ""; };
  $("#shWa").onclick = () => { const n = intl(); viaLink("https://wa.me/" + n + "?text=" + enc(ta.value), "WhatsApp"); };
  $("#shMail").onclick = () => viaLink(`mailto:?subject=${enc(title())}&body=${enc(ta.value.replace(/\r?\n/g, "\r\n"))}`, "your email app");
  $("#shGmail").onclick = () => viaLink(`https://mail.google.com/mail/?view=cm&fs=1&su=${enc(title())}&body=${enc(ta.value)}`, "Gmail");
  $("#shSms").onclick = () => { if (!ADMIN){ const n = intl(); return viaLink("sms:" + (n ? "+" + n : "") + "?&body=" + enc(ta.value), "your messages app"); }
    officeSms($("#shSms"), ph.value, ta.value, {name: C.name}); };
  // Email version: "Please press on the blue link" becomes a real link with the address hidden behind it
  $("#shCopyMail").onclick = async () => {
    const lines = ta.value.split("\n").map(line => {
      const m = /^(.*)Please press on the blue link:\s*(https?:\/\/\S+)(.*)$/.exec(line);
      if (m) return `${esc(m[1])}<a href="${esc(m[2])}" style="color:#1a73e8;font-weight:bold">Please press on the blue link</a>${esc(m[3])}`;
      return esc(line).replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}">${/google\.com\/maps/.test(u) ? "Open in Google Maps" : u}</a>`);
    });
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">${lines.join("<br>")}</div>`;
    try {
      await navigator.clipboard.write([new ClipboardItem({"text/html": new Blob([html], {type: "text/html"}), "text/plain": new Blob([ta.value], {type: "text/plain"})})]);
      toast("Copied. Paste it into your email: the blue link is ready.", 4000);
    } catch(e){ toast("This browser can't copy links. Use Copy text instead."); }
  };
  $("#shCopy").onclick = async () => { try { await navigator.clipboard.writeText(ta.value); toast("Copied. Paste it into any app."); } catch(e){ toast("Couldn't copy here: open Preview and copy the text"); } };
  $("#shDl").onclick = () => dlFile();
  if (canShareFiles) $("#shNative").onclick = async () => {
    const data = {title: title(), text: ta.value};
    if (inc().file){ const f = routeFile(lists()); data.files = [new File([f.html], f.name, {type: "text/html"})]; data.text += `\n\n🗺️ Attached: ${f.name}. Save it, then open it in a web browser (Chrome/Safari) to see the route on a map.`; }
    try { await navigator.share(data); d.close(); }
    catch(e){ if (e.name !== "AbortError") toast("That app couldn't take the file. Try WhatsApp/Email (file downloads to attach)."); }
  };
  $("#shClose").onclick = () => d.close();
  $("#shFile").onclick = () => { save(); download(slug(S.title) + ".html", buildSelfFile(), "text/html"); };
  $("#shKml").onclick = () => download(slug(S.title) + ".kml", toKML(S.lists), "application/vnd.google-earth.kml+xml");
  $("#shLink").onclick = async () => { try { const u = C.link; await navigator.clipboard.writeText(u); toast("Phone link copied"); } catch(e){ toast("Couldn't copy the link in this browser"); } };
}

// ---------- Location permission ---------- (app build 2026-11-23c)
async function locState(){
  try { if (navigator.permissions && navigator.permissions.query) return (await navigator.permissions.query({name: "geolocation"})).state; } catch(e){}
  return "prompt";
}
function locHelp(){
  const ua = navigator.userAgent, samsung = /SamsungBrowser/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua), android = /Android/i.test(ua);
  const app = samsung ? "Samsung Internet" : ios ? "Safari" : "Chrome";
  const steps = ios ? [
      "Open the iPhone <b>Settings</b> app → <b>Privacy & Security</b> → <b>Location Services</b>, and turn it on.",
      "Still in Location Services, tap <b>Safari Websites</b> and choose <b>While Using the App</b>, with <b>Precise Location</b> on.",
      "Come back here, tap <b>AA</b> or the page menu in the address bar → <b>Website Settings</b> → <b>Location: Allow</b>.",
      "Reload this page and tap <b>🚗 Drive</b>."]
    : android ? [
      "Swipe down from the top of the screen and turn on <b>Location</b>.",
      `Open phone <b>Settings</b> → <b>Apps</b> → <b>${app}</b> → <b>Permissions</b> → <b>Location</b> → <b>Allow only while using the app</b>, with <b>Use precise location</b> on.`,
      `In ${app}, tap the icon to the left of the web address → <b>Permissions</b> → <b>Location</b> → <b>Allow</b>.`,
      "Reload this page and tap <b>🚗 Drive</b>."]
    : [
      "Click the icon to the left of the web address (a slider or padlock).",
      "Set <b>Location</b> to <b>Allow</b>.",
      "Reload this page and click <b>🚗 Drive</b>."];
  $("#dlgBody").innerHTML = `<h3>📍 Location is blocked</h3>
    <p>Drive mode needs your location to guide you to each stop. It was blocked for this page, so the browser won't ask again until you turn it back on:</p>
    <ol style="padding-left:20px;line-height:1.6;margin:10px 0">${steps.map(s => `<li style="margin-bottom:6px">${s}</li>`).join("")}</ol>
    <p style="font-size:14px;color:#6b7385">Your location stays on this device. It's only used to show your position and work out directions, never saved or sent anywhere else.</p>
    <footer><button class="btn" id="lhRetry">Try again</button><button class="btn primary" id="lhOk">OK</button></footer>`;
  const d = $("#dlg"); if (!d.open) d.showModal();
  $("#lhOk").onclick = () => d.close();
  $("#lhRetry").onclick = () => { d.close(); askLocation(true); };
}
// Shows our own explanation first, then triggers the browser's permission prompt from a tap.
function askLocation(fromUser, then){
  return new Promise(async resolve => {
    if (!navigator.geolocation){ toast("This browser can't use GPS"); return resolve(false); }
    const st = await locState();
    if (st === "granted"){ then && then(); return resolve(true); }
    if (st === "denied"){ locHelp(); return resolve(false); }
    $("#dlgBody").innerHTML = `<div style="text-align:center"><div style="font-size:52px;line-height:1">📍</div>
      <h3 style="margin:8px 0">Turn on location?</h3>
      <p>Drive mode uses your phone's GPS to show where you are and give turn-by-turn directions to each stop on the route.</p>
      <p style="font-size:14px;color:#6b7385">Next, your browser will ask to allow location. Tap <b>Allow</b> (or <b>While using the app</b>). Your location stays on this device and isn't saved or shared.</p></div>
      <footer style="justify-content:center"><button class="btn" id="lpLater">Not now</button><button class="btn primary" id="lpAllow">📍 Allow location</button></footer>`;
    const d = $("#dlg"); if (!d.open) d.showModal();
    $("#lpLater").onclick = () => { d.close(); lsSet("routemaps:locLater", Date.now()); resolve(false); };
    $("#lpAllow").onclick = () => {
      $("#lpAllow").disabled = true; $("#lpAllow").textContent = "Waiting for your browser…";
      navigator.geolocation.getCurrentPosition(
        () => { d.close(); toast("Location is on. Tap 🚗 Drive to start."); then && then(); resolve(true); },
        err => { d.close(); if (err.code === 1) locHelp(); else { toast("Couldn't get a GPS fix yet. Make sure Location is turned on."); } resolve(false); },
        {enableHighAccuracy: true, timeout: 20000, maximumAge: 60000});
    };
  });
}

// ---------- Drive mode: GPS turn-by-turn ----------
const NAV = {on: false, list: null, idx: 0, watch: null, pos: null, route: null, cum: [], lastFetch: 0, fetching: false,
  follow: true, voice: lsGet("routemaps:voice") !== false, spoken: {}, layer: L.layerGroup(), me: null, lock: null, arrivedAt: null};
const doneKey = l => "routemaps:done:" + l.id;
const getDone = l => new Set(lsGet(doneKey(l)) || []);
const setDone = (l, set) => { lsSet(doneKey(l), [...set]); const t = getDoneT(l); Object.keys(t).forEach(k => { if (!set.has(k)) delete t[k]; }); lsSet("routemaps:donet:" + l.id, t); };
const getDoneT = l => lsGet("routemaps:donet:" + l.id) || {};
const stampDone = (l, num, t = Date.now(), by = "") => { const o = getDoneT(l); o[num] = {t, by}; lsSet("routemaps:donet:" + l.id, o); };
function navStops(l){
  const out = [], seen = new Map();
  l.places.forEach((p, i) => { const n = stopNum(p, i); if (!seen.has(n)){ seen.set(n, out.length); out.push({num: n, places: [p]}); } else out[seen.get(n)].places.push(p); });
  return out.map(s => ({...s, target: s.places.find(hasLoc) || null}));
}
const R = 6371000, toRad = d => d * Math.PI / 180;
function hav(a, b){ const dLat = toRad(b[0]-a[0]), dLng = toRad(b[1]-a[1]);
  const x = Math.sin(dLat/2)**2 + Math.cos(toRad(a[0]))*Math.cos(toRad(b[0]))*Math.sin(dLng/2)**2; return 2*R*Math.asin(Math.sqrt(x)); }
function project(p, a, b){ // distance from p to segment ab (metres) and fraction along it
  const k = Math.cos(toRad(p[0])), ax = a[1]*k, ay = a[0], bx = b[1]*k, by = b[0], px = p[1]*k, py = p[0];
  const dx = bx-ax, dy = by-ay, L2 = dx*dx + dy*dy; let t = L2 ? ((px-ax)*dx + (py-ay)*dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
  return {d: hav(p, [ay + t*dy, (ax + t*dx)/k]), t};
}
const fmtDist = m => m >= 1000 ? (m/1000).toFixed(m >= 10000 ? 0 : 1) + " km" : (m >= 100 ? Math.round(m/10)*10 : Math.max(0, Math.round(m))) + " m";
const fmtTime = s => { const m = Math.round(s/60); return m < 60 ? m + " min" : Math.floor(m/60) + " h " + (m%60) + " min"; };
const ARROWS = {"left":"⬅","right":"➡","slight left":"↖","slight right":"↗","sharp left":"↰","sharp right":"↱","uturn":"↩","straight":"⬆"};
function instr(st){
  const m = st.maneuver || {}, mod = m.modifier || "", on = st.name ? ` onto ${st.name}` : "", t = m.type;
  if (t === "depart") return `Head ${m.bearing_after != null ? ["north","northeast","east","southeast","south","southwest","west","northwest"][Math.round(m.bearing_after/45)%8] : ""}${st.name ? " on " + st.name : ""}`;
  if (t === "arrive") return "Arrive at the stop" + (mod === "left" || mod === "right" ? `, on the ${mod}` : "");
  if (t === "roundabout" || t === "rotary") return `At the roundabout, take exit ${m.exit || 1}${on}`;
  if (t === "fork") return `Keep ${mod.replace("slight ","")}${on}`;
  if (t === "on ramp") return `Take the ramp${mod ? " on the " + mod.replace("slight ","") : ""}${on}`;
  if (t === "off ramp") return `Take the exit${mod ? " on the " + mod.replace("slight ","") : ""}${on}`;
  if (t === "merge") return `Merge${on}`;
  if (t === "new name" || t === "continue") return mod === "straight" || !mod ? `Continue${on}` : `Keep ${mod}${on}`;
  if (mod === "uturn") return "Make a U-turn" + (st.name ? " on " + st.name : "");
  if (mod === "straight") return `Continue straight${on}`;
  return `Turn ${mod}${on}`;
}
// Spoken directions. iPhone/iPad (Safari) only lets a page talk after the first speech starts inside a tap,
// drops speech started right after cancel(), and may have no voice for the exact language: all handled here.
const VOX = {ok: false, voices: []};
function loadVoices(){ try { VOX.voices = speechSynthesis.getVoices() || []; } catch(e){} }
if ("speechSynthesis" in window){ loadVoices(); try { speechSynthesis.addEventListener("voiceschanged", loadVoices); } catch(e){} }
function pickVoice(lang){ const v = VOX.voices; if (!v.length) loadVoices();
  return VOX.voices.find(x => x.lang === lang) || VOX.voices.find(x => x.lang && x.lang.slice(0, 2) === lang.slice(0, 2) && x.localService) || VOX.voices.find(x => x.lang && x.lang.slice(0, 2) === lang.slice(0, 2)) || null; }
function unlockSpeech(){   // call straight from a tap (no awaits before it)
  if (!("speechSynthesis" in window)) return;
  try { speechSynthesis.resume(); const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); VOX.ok = true; } catch(e){}
}
function say(text){
  if (!NAV.voice || !("speechSynthesis" in window)) return;
  try {
    const es = window.__LANG === "es", lang = es ? "es-MX" : "en-CA";
    const u = new SpeechSynthesisUtterance(es ? window.__tr(text) : text); u.lang = lang; u.rate = 1; u.volume = 1;
    const v = pickVoice(lang); if (v) u.voice = v;
    const go = () => { try { speechSynthesis.resume(); speechSynthesis.speak(u); } catch(e){} };
    if (speechSynthesis.speaking || speechSynthesis.pending){ speechSynthesis.cancel(); setTimeout(go, 150); } else go();
  } catch(e){}
}
function curStop(){ return NAV.list ? navStops(NAV.list)[NAV.idx] : null; }
function nextUndone(from){ const st = navStops(NAV.list), done = getDone(NAV.list);
  for (let i = from; i < st.length; i++) if (!done.has(st[i].num) && st[i].target) return i; return -1; }
async function startNav(l){
  if (!navigator.geolocation){ toast("This browser can't use GPS"); return; }
  if (uiPref("ptr")) compassStart();   // must start inside the Drive tap (iPhone asks permission for the compass)
  setTimeout(() => { if (!NAV.on || !uiPref("ptr")) return;
    if (COMPASS.h == null || Date.now() - COMPASS.t > 5000)
      toast(COMPASS.denied ? "Compass not allowed, so the arrow shows your driving direction. Allow Motion & Orientation for this site in Safari settings to use the compass."
                           : "No compass reading, so the arrow shows your driving direction. Tap ◎ to try the compass again.", 6000); }, 4000);
  NAV.runt = null; runTime(l).then(r => { NAV.runt = r; }).catch(() => {});
  NAV.list = l; NAV.on = true; NAV.route = null; NAV.follow = true; NAV.spoken = {}; NAV.arrivedAt = null; NAV.topHtml = NAV.botKey = null; NAV.cache = {}; NAV.off = 0; NAV.shown = null;
  // a property the user just tapped (pin or list) is where Drive starts; otherwise the next stop not done
  const picked = ui.selPlace ? navStops(l).findIndex(st => st.target && st.places.some(p => p.id === ui.selPlace)) : -1;
  let i = picked >= 0 ? picked : nextUndone(0);
  if (picked >= 0){ ui.selPlace = null; toast("Starting at stop " + navStops(l)[picked].num + ", the property you selected", 3000); }
  if (i < 0){ NAV.on = false; toast("Every stop on this run is already done.", 3000); return; }
  NAV.idx = i; document.body.classList.add("navmode"); NAV.layer.addTo(map); glRestyle();
  { const st0 = navStops(l)[i]; say(`Heading to stop ${st0.num}, ${st0.target ? st0.target.name : ""}`); }
  ui.openList = l.id; render({noFit: true}); setTimeout(() => map.invalidateSize(), 60);
  navUI("Finding your location…");
  try { if ("wakeLock" in navigator) NAV.lock = await navigator.wakeLock.request("screen"); } catch(e){}
  NAV.watch = navigator.geolocation.watchPosition(onPos, err => {
    if (err.code === 1){ stopNav(); locHelp(); } else navUI("Can't get a GPS fix yet. Make sure location is on.", true);
  }, {enableHighAccuracy: true, maximumAge: 1000, timeout: 20000});
}
function stopNav(){
  try { geofenceEnd(); } catch(e){}
  setTimeout(() => wdPoll(), 800);   // catch up on work other drivers recorded while this phone was in Drive
  setTimeout(glRestyle, 0);   // back to the normal Mapbox map once navmode is off
  if (RELOAD_AFTER_NAV){ setTimeout(() => location.reload(), 800); }
  NAV.on = false; if (NAV.watch != null) navigator.geolocation.clearWatch(NAV.watch); NAV.watch = null;
  try { NAV.lock && NAV.lock.release(); } catch(e){} NAV.lock = null;
  try { speechSynthesis.cancel(); } catch(e){}
  NAV.layer.clearLayers(); map.removeLayer(NAV.layer); NAV.me = null;
  document.body.classList.remove("navmode"); $("#navTop").innerHTML = ""; $("#navBot").innerHTML = ""; NAV.topHtml = NAV.botKey = null; NAV.cache = {}; NAV.off = 0;
  render({noFit: true}); setTimeout(() => map.invalidateSize(), 60);
}
function buildRoute(j){
  const rt = j.routes[0]; const coords = rt.geometry.coordinates.map(c => [c[1], c[0]]);
  const cum = [0]; for (let i = 1; i < coords.length; i++) cum.push(cum[i-1] + hav(coords[i-1], coords[i]));
  const steps = rt.legs[0].steps; const sc = []; let acc = 0; steps.forEach(st => { sc.push(acc); acc += st.distance; });
  const scale = acc ? cum[cum.length-1] / acc : 1; // align step distances with geometry length
  const cong = rt.legs[0].annotation && rt.legs[0].annotation.congestion || null;   // Mapbox: traffic per piece of the line
  return {coords, cum, steps, stepStart: sc.map(x => x * scale), duration: rt.duration, distance: cum[cum.length-1], cong, src: j.src || "osrm", scale};
}
const routePath = (a, b) => `/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson&steps=true`;
// Routes already worked out, by stop number, with where they start. Reused when the driver is still near that start point.
NAV.cache = {};
function cachedRoute(s){
  const c = NAV.cache[s.num]; if (!c || !NAV.pos) return null;
  if (c.to.lat !== s.target.lat || c.to.lng !== s.target.lng || Date.now() - c.t > 30 * 60000) return null;
  if (hav([NAV.pos.lat, NAV.pos.lng], [c.from.lat, c.from.lng]) > 150) return null;
  const r = {...c.route}; return r;
}
// While the driver is heading to / working at this stop, quietly work out the route from this stop to the next one
function prefetchNext(){
  if (!NAV.on || !NAV.list) return;
  const st = navStops(NAV.list), s = curStop(); if (!s || !s.target) return;
  let n = nextUndone(NAV.idx + 1); if (n < 0) n = nextUndone(0); if (n < 0 || n === NAV.idx) return;
  const nx = st[n]; if (!nx || !nx.target) return;
  const c = NAV.cache[nx.num], from = {lat: s.target.lat, lng: s.target.lng};
  if (c && hav([c.from.lat, c.from.lng], [from.lat, from.lng]) < 60 && Date.now() - c.t < 30 * 60000) return;
  if (NAV.prefetching === nx.num) return; NAV.prefetching = nx.num;
  osrm(routePath(from, nx.target), 12000).then(j => { NAV.cache[nx.num] = {from, to: {lat: nx.target.lat, lng: nx.target.lng}, route: buildRoute(j), t: Date.now()}; })
    .catch(() => {}).finally(() => { if (NAV.prefetching === nx.num) NAV.prefetching = null; });
}
async function refreshRoute(s){
  if (NAV.refreshing) return; NAV.refreshing = true;
  const a = {lat: NAV.pos.lat, lng: NAV.pos.lng}, b = s.target, idx = NAV.idx;
  try { const j = await osrm(routePath(a, b)); const r = buildRoute(j);
    NAV.cache[s.num] = {from: a, to: {lat: b.lat, lng: b.lng}, route: r, t: Date.now()};
    if (NAV.on && NAV.idx === idx && !NAV.arrivedAt){ NAV.route = r; NAV.off = 0; drawNav(); update(); }
  } catch(e){}
  NAV.refreshing = false;
}
async function fetchRoute(){
  const s = curStop(); if (!s || !NAV.pos || NAV.fetching) return;
  const hit = cachedRoute(s);
  if (hit){ NAV.route = hit; NAV.spoken = {}; NAV.off = 0; NAV.lastFetch = Date.now(); drawNav(); update(); prefetchNext();
    // worked out more than 5 minutes ago: drive on it now, and quietly get today's traffic for the same trip
    const age = Date.now() - ((NAV.cache[s.num] || {}).t || 0);
    if (age > 5 * 60000 && !MB_OFF) refreshRoute(s);
    return; }
  NAV.fetching = true; NAV.lastFetch = Date.now();
  const a = {lat: NAV.pos.lat, lng: NAV.pos.lng}, b = s.target, idx = NAV.idx;
  try {
    const j = await osrm(routePath(a, b));
    const r = buildRoute(j);
    NAV.cache[s.num] = {from: a, to: {lat: b.lat, lng: b.lng}, route: r, t: Date.now()};
    if (NAV.idx === idx){ NAV.route = r; NAV.spoken = {}; NAV.off = 0; }
  } catch(e){ if (NAV.idx === idx) NAV.route = {error: true}; }
  NAV.fetching = false; drawNav(); update(); prefetchNext();
  if (NAV.idx !== idx && !NAV.route) fetchRoute();   // the driver skipped ahead while this was loading
}
// ---------- Geofence: records arriving at and leaving each stop on the run being driven ----------
const GEO_IN = 50, GEO_OUT = 120, GEO_MAXACC = 75, GEO_COOLDOWN = 3 * 60000;
function stopDist(s, here){ let best = Infinity, bp = null; s.places.forEach(p => { if (hasLoc(p)){ const d = hav(here, [p.lat, p.lng]); if (d < best){ best = d; bp = p; } } }); return {d: best, p: bp}; }
const fmtDur = ms => { const m = Math.round(ms / 60000); return m < 1 ? "under 1 min" : m < 60 ? m + " min" : Math.floor(m / 60) + " h " + (m % 60) + " min"; };
function geofence(){
  if (!NAV.on || !NAV.list || !NAV.pos) return;
  const G = NAV.geo = NAV.geo || {inside: {}, left: {}}, here = [NAV.pos.lat, NAV.pos.lng], now = Date.now();
  if ((NAV.pos.acc || 999) > GEO_MAXACC) return;   // too fuzzy to count as proof
  navStops(NAV.list).forEach(s => {
    const {d, p} = stopDist(s, here); if (!p) return;
    const ins = G.inside[s.num];
    if (!ins && d <= GEO_IN && !(G.left[s.num] && now - G.left[s.num] < GEO_COOLDOWN)){
      G.inside[s.num] = {t: now, p};
      logEvent("arrived", NAV.list, p, s.num, "", {t: now, pos: {...NAV.pos}, dist: Math.round(d)});
      toast(`📍 Arrival at stop ${s.num} recorded`, 2500);
    } else if (ins && d > GEO_OUT){
      delete G.inside[s.num]; G.left[s.num] = now;
      logEvent("departed", NAV.list, ins.p, s.num, "", {t: now, pos: {...NAV.pos}, dist: Math.round(d), onsite: fmtDur(now - ins.t)});
    }
  });
}
function geofenceEnd(){
  const G = NAV.geo; if (!G || !NAV.list) return; const now = Date.now();
  Object.entries(G.inside).forEach(([num, ins]) => logEvent("departed", NAV.list, ins.p, num, "", {t: now, pos: NAV.pos ? {...NAV.pos} : null, onsite: fmtDur(now - ins.t) + " (drive ended)"}));
  NAV.geo = null;
}
function onPos(p){
  const c = p.coords; NAV.pos = {lat: c.latitude, lng: c.longitude, acc: c.accuracy, heading: c.heading, speed: c.speed}; NAV.posT = Date.now();
  try { noteNear(NAV.pos); } catch(e){}
  try { geofence(); } catch(e){}
  const ll = [NAV.pos.lat, NAV.pos.lng];
  if (!NAV.me){
    NAV.me = L.marker(ll, {icon: L.divIcon({className: "", iconSize: [26,26], iconAnchor: [13,13], html: '<div class="me"><div class="me-head"></div><div class="me-dot"></div></div>'}), zIndexOffset: 5000, interactive: false}).addTo(NAV.layer);
    NAV.acc = L.circle(ll, {radius: NAV.pos.acc || 20, color: "#1a73e8", weight: 1, opacity: .4, fillOpacity: .08, interactive: false}).addTo(NAV.layer);
    NAV.shown = ll; if (NAV.follow) map.setView(ll, Math.max(map.getZoom(), 17), {animate: false});
  } else glideMe(ll);
  pointMe();
  if (!NAV.route || NAV.route.error && Date.now() - NAV.lastFetch > 15000) fetchRoute(); else update();
}
// ---------- Which way the phone is pointing (the compass), shown by the arrow on the blue dot ----------
// Android: "absolute" orientation (alpha counts anticlockwise from north). iPhone: webkitCompassHeading (needs permission).
// Without a compass, the GPS direction of travel is used while moving.
const COMPASS = {h: null, t: 0, on: false, asked: false, raf: 0, src: ""};
const scrAngle = () => (screen.orientation && typeof screen.orientation.angle === "number") ? screen.orientation.angle : (window.orientation || 0);
// Android gives the phone's tilt too, so work out where the phone really points: the top of the screen when it's lying flat,
// the back (camera side) when it's held up, and a mix in between. alpha = turn from north (anticlockwise), beta = tilt forward, gamma = tilt sideways.
function headingFrom(a, b, g){
  const r = Math.PI / 180, cZ = Math.cos(a * r), sZ = Math.sin(a * r), cX = Math.cos(b * r), sX = Math.sin(b * r), cY = Math.cos(g * r), sY = Math.sin(g * r);
  const o = scrAngle() * r, so = Math.sin(o), co = Math.cos(o);
  // screen's "up" and the phone's back, in east / north terms
  const ux = so * (cZ * cY - sZ * sX * sY) + co * (-sZ * cX), uy = so * (sZ * cY + cZ * sX * sY) + co * (cZ * cX);
  const bx = -(cZ * sY + sZ * sX * cY), by = -(sZ * sY - cZ * sX * cY);
  const x = ux + bx, y = uy + by; if (Math.abs(x) + Math.abs(y) < 1e-3) return null;
  return (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
}
function compassStart(){
  if (COMPASS.on) return;
  const take = (h, src) => { if (h == null || isNaN(h)) return;
    h %= 360; if (h < 0) h += 360; COMPASS.src = src;
    if (COMPASS.h == null) COMPASS.h = h;
    else { let d = h - COMPASS.h; if (d > 180) d -= 360; if (d < -180) d += 360; COMPASS.h = (COMPASS.h + d * .25 + 360) % 360; }   // smooth out jitter
    COMPASS.t = Date.now();
    if (!COMPASS.raf) COMPASS.raf = requestAnimationFrame(() => { COMPASS.raf = 0; pointMe(); }); };
  const listen = () => { if (COMPASS.on) return; COMPASS.on = true;
    if ("ondeviceorientationabsolute" in window)
      addEventListener("deviceorientationabsolute", e => { if (e.alpha != null) take(headingFrom(e.alpha, e.beta || 0, e.gamma || 0), "android"); });
    addEventListener("deviceorientation", e => {
      if (e.webkitCompassHeading != null) take(e.webkitCompassHeading + scrAngle(), "iphone");   // iPhone: already clockwise from north, tilt handled by iOS
      else if (e.absolute && e.alpha != null && !("ondeviceorientationabsolute" in window)) take(headingFrom(e.alpha, e.beta || 0, e.gamma || 0), "abs"); });
  };
  try {
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function"){
      if (COMPASS.asked) return; COMPASS.asked = true;
      DeviceOrientationEvent.requestPermission().then(r => { if (r === "granted") listen(); else COMPASS.denied = true; }).catch(() => { COMPASS.asked = false; });
    } else listen();
  } catch(e){}
}
function pointMe(){
  if (!NAV.me) return;
  const el = NAV.me.getElement && NAV.me.getElement(), hd = el && el.querySelector(".me-head"); if (!hd) return;
  if (!uiPref("ptr")){ hd.style.display = "none"; return; }   // turned off in Menu → Direction arrow
  const c = NAV.pos || {}, gps = c.heading != null && !isNaN(c.heading) && (c.speed || 0) > 1.5 ? c.heading : null;
  const h = COMPASS.h != null && Date.now() - COMPASS.t < 5000 ? COMPASS.h : gps;
  if (h == null){ hd.style.display = "none"; return; }
  // the dot stays upright on screen, so turn the arrow with the map when the map has been rotated
  const b = map.getBearing ? map.getBearing() : 0;
  hd.style.display = "block"; hd.style.transform = `rotate(${(h + b + 360) % 360}deg)`;
}
map.on("rotate", () => { if (NAV.on) pointMe(); });
// Slide the blue dot from where it was to the new reading instead of jumping; the map follows gently
function glideMe(to){
  const cur = NAV.me.getLatLng(), from = [cur.lat, cur.lng], d = hav(from, to); NAV.shown = to;
  NAV.acc.setRadius(NAV.pos.acc || 20);
  cancelAnimationFrame(NAV.anim);
  if (d < .5 || d > 300){ NAV.me.setLatLng(to); NAV.acc.setLatLng(to); }       // no real move, or a big jump: just place it
  else { const t0 = performance.now(), dur = 1000;
    // dot and accuracy circle slide together at a steady speed, in step with the map following them, until the next GPS reading
    const step = now => { const k = Math.min(1, (now - t0) / dur), e = k, ll = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
      NAV.me.setLatLng(ll); NAV.acc.setLatLng(ll); if (k < 1) NAV.anim = requestAnimationFrame(step); };
    NAV.anim = requestAnimationFrame(step); }
  if (NAV.follow && d >= 1.5){
    if (map.getZoom() < 16) map.setView(to, 17, {animate: false});
    else map.panTo(to, {animate: true, duration: 1, easeLinearity: 1, noMoveStart: true});
  }
}
function progress(){
  const rt = NAV.route, p = [NAV.pos.lat, NAV.pos.lng]; let best = {d: Infinity, along: 0};
  for (let i = 1; i < rt.coords.length; i++){ const q = project(p, rt.coords[i-1], rt.coords[i]);
    if (q.d < best.d) best = {d: q.d, along: rt.cum[i-1] + q.t * (rt.cum[i] - rt.cum[i-1])}; }
  return best;
}
function update(){
  if (!NAV.on || !NAV.pos) return;
  const s = curStop(); if (!s) return;
  const here = [NAV.pos.lat, NAV.pos.lng], toStop = hav(here, [s.target.lat, s.target.lng]);
  if (toStop < 40 && !NAV.arrivedAt){ NAV.arrivedAt = Date.now(); say(`Arrived at stop ${s.num}, ${s.target.name}`); }
  if (NAV.arrivedAt){ navArrived(s); return; }
  const rt = NAV.route;
  if (!rt){ navUI("Getting directions…"); return; }
  if (rt.error){ navUI(`Directions unavailable right now. Stop ${s.num} is ${fmtDist(toStop)} away in a straight line.`, false, true); return; }
  const pr = progress();
  // Reroute only when clearly off the route: 60 m+ (more when GPS is shaky), on 3 readings in a row over 4+ seconds, while moving
  const acc = NAV.pos.acc || 30, offBy = Math.max(60, acc * 2);
  if (pr.d > offBy && acc < 50 && (NAV.pos.speed == null || NAV.pos.speed > 1)){
    NAV.off = (NAV.off || 0) + 1; if (NAV.off === 1) NAV.offT = Date.now();
    if (NAV.off >= 3 && Date.now() - NAV.offT > 4000 && Date.now() - NAV.lastFetch > 15000){ NAV.off = 0; say("Rerouting"); NAV.cache[s.num] = null; fetchRoute(); return; }
  } else if (pr.d < offBy * .6) NAV.off = 0;
  let k = 0; for (let i = 0; i < rt.steps.length; i++) if (rt.stepStart[i] <= pr.along + 5) k = i;
  const next = rt.steps[k+1] || rt.steps[k], toMan = (rt.stepStart[k+1] != null ? rt.stepStart[k+1] : rt.distance) - pr.along;
  const remain = Math.max(0, rt.distance - pr.along), eta = rt.duration * (remain / (rt.distance || 1));
  const text = (next.maneuver && next.maneuver.instruction) || instr(next), mod = (next.maneuver || {}).modifier, arrow = next.maneuver && next.maneuver.type === "arrive" ? "🏁" : (ARROWS[mod] || "⬆");
  const vis = (rt.steps[k].voiceInstructions || []).slice().sort((a, b) => a.distanceAlongGeometry - b.distanceAlongGeometry);
  if (vis.length){
    // Mapbox says when to speak each line ("In 400 metres, turn right onto Main Street, then turn left"); speak the latest one that's due
    const sc = rt.scale || 1, due = vis.findIndex(v => toMan <= v.distanceAlongGeometry * sc + 5);
    if (due > -1){ const key = k + ":v" + due;
      if (!NAV.spoken[key]){ for (let j = due; j < vis.length; j++) NAV.spoken[k + ":v" + j] = 1; say(vis[due].announcement); } }
  } else for (const th of [500, 150, 30]){ const key = (k+1) + ":" + th;
    if (toMan <= th && toMan > (th === 30 ? -20 : th * .4) && !NAV.spoken[key]){ NAV.spoken[key] = 1; say(th === 30 ? text : `In ${fmtDist(toMan)}, ${text}`); break; } }
  setTop(`<div class="nav-arrow">${arrow}</div><div class="nav-text"><div class="nav-dist">${fmtDist(toMan)}</div><div class="nav-instr">${esc(text)}</div></div>`);
  const rl = runLeft(eta);
  navBottom(s, `${fmtDist(remain)} · ${fmtTime(eta)}${rl != null ? " · run left ≈ " + fmtTime(rl) : ""}`);
}
// The top banner and bottom card are only rebuilt when something in them really changes, so buttons don't flicker or miss taps
function setTop(html){ if (NAV.topHtml !== html){ NAV.topHtml = html; $("#navTop").innerHTML = html; } }
function navBottom(s, meta, extra=""){
  const st = navStops(NAV.list), doneN = getDone(NAV.list).size;
  const sv = NAV.sv && NAV.sv.get(s.num);
  const key = [NAV.idx, s.num, !!NAV.arrivedAt, doneN, NAV.follow, NAV.voice, extra, !!sv, timerGet(NAV.list, s.num) ? 1 : 0, tollsOk() ? "T" : "", JSON.stringify(s.places.map(q => wdState(NAV.list, s.num, q.name)))].join("|");
  const metaHtml = m => [...String(m || "").split(" · ").filter(Boolean), `Stop ${NAV.idx+1} of ${st.length}`, `${doneN} done`].map(x => `<span>${esc(x)}</span>`).join("");
  if (NAV.botKey === key && $("#nvMeta")){ const m = metaHtml(meta); if (NAV.metaHtml !== m){ NAV.metaHtml = m; $("#nvMeta").innerHTML = m; metaWrap(); } return; }
  NAV.metaHtml = metaHtml(meta);
  NAV.botKey = key;
  $("#navBot").innerHTML = `<div class="nav-stop"><span class="num" style="background:${NAV.list.color}">${s.num}</span>
      <div style="min-width:0;flex:1"><b>${esc(s.target.name)}</b><small class="nvmeta" id="nvMeta">${NAV.metaHtml}</small>
      ${isDispLike() ? scopeHtml(s.places[0], "nav-note") : ""}${sbHtml(s.places[0])}${s.places.map(q => wdHtml(NAV.list, s.num, q)).join("")}</div></div>
    ${extra}
    ${NAV.arrivedAt ? "" : workRows(s)}
    <div class="nav-btns">
      <button class="btn" id="nvPrev" title="Previous stop" aria-label="Previous stop">◀</button>
      <button class="btn" id="nvSkip" title="Next stop" aria-label="Next stop">▶</button>
      <button class="btn${tollsOk() ? " on" : ""}" id="nvToll" title="Use toll roads" aria-pressed="${tollsOk()}">${tollsOk() ? "✓ " : ""}Tolls</button>
      <button class="btn" id="nvCenter" title="Recenter (and turn on the compass)">◎</button>
      <button class="btn" id="nvVoice">${NAV.voice ? "🔊" : "🔇"}</button>
      <button class="btn danger" id="nvEnd">End</button>
    </div>`;
  $("#nvPrev").onclick = () => goStop(-1); $("#nvSkip").onclick = () => goStop(1);
  $("#nvToll").onclick = () => { lsSet("routemaps:tolls", !tollsOk()); NAV.cache = {}; NAV.route = null; NAV.botKey = null; drawNav();
    toast(tollsOk() ? "Tolls on: routes can use toll roads" : "Tolls off: avoiding toll roads"); navUI("Getting directions…"); fetchRoute(); };
  $("#nvCenter").onclick = () => { if (uiPref("ptr")) compassStart(); NAV.follow = true; NAV.pos && map.setView([NAV.pos.lat, NAV.pos.lng], 17); update(); };
  $("#nvVoice").onclick = () => { NAV.voice = !NAV.voice; lsSet("routemaps:voice", NAV.voice); if (!NAV.voice) try{speechSynthesis.cancel();}catch(e){} else { unlockSpeech(); say("Voice on"); } update(); };
  $("#nvEnd").onclick = stopNav;
  metaWrap();
  const smb = $("#navBot [data-sm]"); // site map chip handled by global listener
  wireDone(s);
}
// When the stop info wraps, the new line starts with the next item, never with a " · "
function metaWrap(){
  const el = $("#nvMeta"); if (!el) return;
  el.querySelectorAll(".brk").forEach(b => b.remove());
  const sp = [...el.querySelectorAll("span")];
  for (let i = 1; i < sp.length; i++) if (sp[i].offsetTop > sp[i-1].offsetTop + 2) el.insertBefore(Object.assign(document.createElement("i"), {className: "brk"}), sp[i]);
}
addEventListener("resize", () => metaWrap());
function workRows(s){
  return `<div class="row" style="gap:8px;margin:8px 0">${timerBtnHtml(NAV.list, s.num, `class="btn tbtn" id="nvTimer" style="flex:1;justify-content:center;min-height:46px"`)}${logUrl() ? `<button class="btn" id="nvPhoto">📷 Photo</button>` : ""}${logUrl() && window.__SECTION === "disposal" && s.target ? wlBtnHtml(NAV.list, s.num, `type="button" class="btn wlbtn" id="nvWL" data-wl="${s.target.id}"`) : ""}</div>`;
}
// Start service → (timer runs) → Stop opens Record Progress; saving moves Drive on to the next stop
function wireDone(s){
  const nt = $("#nvTimer"); if (nt) nt.onclick = () => {
    if (!noSvcTimer() && !timerGet(NAV.list, s.num)){ timerStart(NAV.list, s.num); nt.outerHTML = timerBtnHtml(NAV.list, s.num, `class="btn tbtn" id="nvTimer" style="flex:1;justify-content:center;min-height:46px"`); wireDone(s); toast("⏱ Service started"); return; }
    doneForm(NAV.list, s.places, s.num, det => { const d = getDone(NAV.list); d.add(s.num); setDone(NAV.list, d); stampDone(NAV.list, s.num); renderSide(); logEvent("done", NAV.list, s.target, s.num, "", det);
      const n = nextUndone(NAV.idx + 1) >= 0 ? nextUndone(NAV.idx + 1) : nextUndone(0);
      if (n < 0){ say("Route complete"); toast("Route complete. Every stop is done."); stopNav(); return; }
      NAV.idx = n; NAV.arrivedAt = null; NAV.route = null; drawNav(); fetchRoute(); });
  };
  const np = $("#nvPhoto"); if (np) np.onclick = () => takePhoto(NAV.list, s.target, s.num);
}
function navArrived(s){
  setTop(`<div class="nav-arrow">🏁</div><div class="nav-text"><div class="nav-dist">Arrived</div><div class="nav-instr">Stop ${s.num} · ${esc(s.target.name)}</div></div>`);
  const k0 = NAV.botKey;
  navBottom(s, "You're here", (smChip(s.places[0]) ? `<div style="margin:8px 0 0">${smChip(s.places[0])}</div>` : "") + workRows(s));
  if (NAV.botKey !== k0) wireDone(s);
  prefetchNext();
}
function goStop(d){
  const st = navStops(NAV.list); let i = NAV.idx;
  do { i += d; } while (i >= 0 && i < st.length && !st[i].target);
  if (i < 0 || i >= st.length) return toast(d > 0 ? "That's the last stop" : "That's the first stop");
  NAV.idx = i; NAV.arrivedAt = null; NAV.route = null; drawNav(); navUI("Getting directions…"); fetchRoute();
}
function navUI(msg, err, gbtn){
  const s = curStop();
  setTop(`<div class="nav-arrow">${err ? "⚠" : "🧭"}</div><div class="nav-text"><div class="nav-instr">${esc(msg)}</div></div>`);
  if (s && s.target){
    navBottom(s, "", gbtn ? `<button class="btn primary" id="nvGo" style="width:100%;margin:8px 0">🗺️ Navigate to this stop in Google Maps</button>` : "");
    const g = $("#nvGo"); if (g) g.onclick = () => window.open(`https://www.google.com/maps/dir/?api=1&destination=${s.target.lat},${s.target.lng}&travelmode=driving&dir_action=navigate`, "_blank", "noopener");
  }
}
function drawNav(){
  NAV.layer.eachLayer(x => { if (x !== NAV.me && x !== NAV.acc) NAV.layer.removeLayer(x); });
  const s = curStop(); if (!s) return;
  L.circleMarker([s.target.lat, s.target.lng], {radius: 18, color: "#ea4335", weight: 3, fillOpacity: .1, interactive: false}).addTo(NAV.layer);
  if (NAV.route && NAV.route.coords){
    L.polyline(NAV.route.coords, {color: "#ffffff", weight: 5, opacity: .7, interactive: false}).addTo(NAV.layer);
    const cg = NAV.route.cong, C = {moderate: "#f9ab00", heavy: "#e8710a", severe: "#d93025"};
    if (cg && cg.length === NAV.route.coords.length - 1){
      // Mapbox traffic: blue = clear, yellow = slow, orange = heavy, red = stopped
      let i = 0; while (i < cg.length){ const col = C[cg[i]] || "#1a73e8"; let j = i; while (j + 1 < cg.length && (C[cg[j+1]] || "#1a73e8") === col) j++;
        L.polyline(NAV.route.coords.slice(i, j + 2), {color: col, weight: col === "#1a73e8" ? 3 : 4, opacity: .9, interactive: false}).addTo(NAV.layer); i = j + 1; }
    } else L.polyline(NAV.route.coords, {color: "#1a73e8", weight: 3, opacity: .85, interactive: false}).addTo(NAV.layer);
  }
}
map.on("dragstart", () => { if (NAV.on && NAV.follow){ NAV.follow = false; update(); } });
document.addEventListener("visibilitychange", async () => { if (NAV.on && document.visibilityState === "visible" && "wakeLock" in navigator){ try { NAV.lock = await navigator.wakeLock.request("screen"); } catch(e){} } });


// ---------- misc ----------
let toastT;
function toast(msg, ms=2200){ const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), ms); }

// Opening a share link (#map=...) loads that map as a separate copy
window.addEventListener("hashchange", () => { if (/^#map=/.test(location.hash)) location.reload(); });
(async function init(){
  const m = location.hash.match(/^#map=([\w-]+)/);
  if (m && "DecompressionStream" in window){
    try {
      const b = atob(m[1].replace(/-/g, "+").replace(/_/g, "/")); const u8 = Uint8Array.from(b, c => c.charCodeAt(0));
      const ds = new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      const shared = normalize(JSON.parse(await new Response(ds).text()));
      const local = lsGet("routemaps:" + shared.id);
      S = (local && (local.savedAt||0) > (shared.savedAt||0)) ? normalize(local) : shared;
      history.replaceState(null, "", location.pathname + location.search);
      save(); map.setView([S.view.lat, S.view.lng], S.view.z);
    } catch(e){ toast("That share link couldn't be opened"); }
  }
  if (/^https?:/.test(location.protocol) && !window.EMBEDDED_MAP && !m && !lsGet("routemaps:last")){
    S.title = "SALT Route Maps"; S.lists = []; }
  applyLayout(); applyRole(); applyCrew();
  if (S.lists.length === 1){ ui.openList = S.lists[0].id; }
  render();
  if (S.lists.length === 1) fitList(S.lists[0]);
  if (navigator.geolocation){
    const st = await locState(), later = lsGet("routemaps:locLater") || 0;
    if (st !== "granted" && Date.now() - later > 864e5) setTimeout(() => {
      if ($("#dlg").open) return;
      if (st === "denied"){ lsSet("routemaps:locLater", Date.now()); locHelp(); } else askLocation(false);
    }, 700);
  }
  initCrew(); if (ADMIN && logUrl() && Date.now() - (lsGet("routemaps:runsSheetAt") || 0) > 12 * 36e5) setTimeout(() => updateRunsSheet(true), 20000);   // keep the sheet's Runs tab fresh
registerSW(); setTimeout(flushLog, 3000); try { initPush(); } catch(e){}
  if (!window.EMBEDDED_MAP && !lsGet("routemaps:seen")){ lsSet("routemaps:seen", 1); toast("Tip: File → Import brings in a Google Takeout CSV or KML", 5000); }
})();
});
