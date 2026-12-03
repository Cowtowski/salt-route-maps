// SALT Routes sync core: shared by the bookmark sync (sync.js) and the GitHub auto-sync (tools/auto-sync.mjs).
// Works in browsers and in Node 18+ (needs crypto.subtle, CompressionStream, atob/btoa, fetch).
// Loaded as a plain script it sets globalThis.RMCore; in Node, require() it.
(function(root){
  "use strict";

  // ---------- encoding + crypto (same as the app) ----------
  const b64d = s => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const b64e = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
  const newKey = () => b64e(crypto.getRandomValues(new Uint8Array(32)));
  const gz = async o => new Uint8Array(await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const gunzip = async buf => JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  async function pbkdf(pw, salt, use){
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({name: "PBKDF2", salt, iterations: 200000, hash: "SHA-256"}, base, {name: "AES-GCM", length: 256}, false, [use]);
  }
  async function encPack(obj, pw){
    const z = await gz(obj);
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, await pbkdf(pw, salt, "encrypt"), z));
    const out = new Uint8Array(34 + ct.length); out.set(new TextEncoder().encode("RMENC1")); out.set(salt, 6); out.set(iv, 22); out.set(ct, 34); return out;
  }
  async function decPack(buf, pw){
    try { const plain = await crypto.subtle.decrypt({name: "AES-GCM", iv: buf.slice(22, 34)}, await pbkdf(pw, buf.slice(6, 22), "decrypt"), buf.slice(34));
      return await gunzip(plain); } catch(e){ return null; }
  }
  async function decRaw(b64, k){ const buf = b64d(b64), key = await crypto.subtle.importKey("raw", b64d(k), "AES-GCM", false, ["decrypt"]);
    return gunzip(await crypto.subtle.decrypt({name: "AES-GCM", iv: buf.slice(0, 12)}, key, buf.slice(12))); }
  async function encRaw(o, k){ const key = await crypto.subtle.importKey("raw", b64d(k), "AES-GCM", false, ["encrypt"]), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, await gz(o))); const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return b64e(out); }
  // Key for one piece of a run (its header or one stop): HMAC-SHA256(runKey, label). Same as the app.
  async function subKey(keyB64, label){
    const k = await crypto.subtle.importKey("raw", b64d(keyB64), {name: "HMAC", hash: "SHA-256"}, false, ["sign"]);
    return b64e(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(label))));
  }
  async function sha256hex(s){ const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))); return [...h].map(x => x.toString(16).padStart(2, "0")).join(""); }
  const stopNum = (p, i) => { const m = /^#\s*(\d+)/.exec(p.note || ""); return m ? m[1] : (p.stopNo || String(i + 1)); };
  const norm = s => String(s || "").toLowerCase().replace(/crescent/g, "cres").replace(/avenue/g, "ave").replace(/street/g, "st").replace(/road/g, "rd").replace(/[^a-z0-9]/g, "");
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  // ---------- open the published site ----------
  // keysBuf: keys.enc bytes; meta: parsed meta.json; runs: parsed runs.enc (v1 or v2); pw: admin password
  async function openSite({keysBuf, meta, runs, pw}){
    const K = keysBuf ? await decPack(keysBuf, pw) : null;
    if (!K) throw new Error("The admin password didn't open the site's keys.");
    async function openRun(id, key){
      const r = runs.runs[id];
      if (typeof r === "string") return decRaw(r, key);                              // v1: whole run in one piece
      const head = await decRaw(r.h, await subKey(key, "head")), list = head.list, sm = {}; list.places = [];
      for (const [num, blob] of r.s){ const o = await decRaw(blob, await subKey(key, "stop:" + num)); o.places.forEach(p => { delete p.stopNo; list.places.push(p); }); Object.assign(sm, o.sm || {}); }
      return {list, sm};
    }
    const lists = [], SMALL = {};
    for (const id of runs.order){ if (!K.keys[id]) continue; const o = await openRun(id, K.keys[id]); lists.push(o.list); Object.assign(SMALL, o.sm || {}); }
    return {K, meta, runs, lists, SMALL};
  }

  // ---------- database stops -> map pins (ported from the original import) ----------
  const RNG = /^(\d+[A-Za-z]?)((?:\s*[-\/]\s*\d+[A-Za-z]?)+)\s+(.+)$/;
  function splitParts(loc){
    const parts = loc.split("+").map(x => x.trim()), out = [];
    parts.forEach((p, i) => {
      if (/^\d+[A-Za-z]?$/.test(p)){
        const q = parts.slice(i + 1).find(q => !/^\d+[A-Za-z]?$/.test(q)) || "";
        p = p + " " + q.replace(/^[\d\-\/A-Za-z]*\d[A-Za-z]?\s+/, "");
      }
      out.push(p);
    });
    return out;
  }
  // stop: {n, customer, location, crossroads, tasks}
  function stopPins(stop){
    const sb = sbCount(stop.sb);
    return stopPins0(stop).map(pin => sb == null ? pin : {...pin, sb});
  }
  function stopPins0(stop){
    const n = String(stop.n).trim(), cust = stop.customer || "", loc = String(stop.location || "").trim(), cross = stop.crossroads || "";
    const tasks = String(stop.tasks || "").trim() || "Empty";
    if (!/^\d/.test(loc)){
      const desc = [cust, cross].filter(Boolean).join(", ");
      return [{name: loc, note: `#${n} ${loc} - ${desc}. ${tasks}`, kind: "named", key: norm(loc), loc}];
    }
    const parts = splitParts(loc), first = parts[0], incl = parts.slice(1);
    const tag = /\((ABS|TV)\)$/.exec(first), base = first.replace(/\s*\((ABS|TV)\)$/, "");
    const inc = incl.length ? ` (incl. ${incl.join(" + ")})` : "";
    const m = RNG.exec(base);
    if (m){
      const [, a, rest, street] = m; const nums = rest.trim().replace(/^[-\/\s]+|[-\/\s]+$/g, "").split(/\s*[-\/]\s*/);
      let b = nums[nums.length - 1];
      if (b.length < a.length && /^\d+$/.test(a) && /^\d+$/.test(b)) b = a.slice(0, a.length - b.length) + b;
      return [{name: `${a} ${street}`, note: `#${n} Start (${base})${inc} - ${tasks}`, kind: "start", key: norm(base), loc},
              {name: `${b} ${street}`, note: `#${n} End (${base})`, kind: "end", key: norm(base), loc}];
    }
    return [{name: base + (tag ? " " + tag[0] : ""), note: `#${n} -${inc} ${tasks}`.replace("-  ", "- "), kind: "plain", key: norm(base + (tag ? " " + tag[0] : "")), loc}];
  }
  // Master List table row (array of cell texts) -> stop object. Column 9 holds the salt tasks.
  // Column 8 (SB) is the number of salt boxes on the property: a number, or "No" for none.
  const rowToStop = row => ({n: row[0], customer: row[1], location: row[2], crossroads: row[3], sb: row[8], tasks: row[9]});
  const sbCount = v => { v = String(v == null ? "" : v).trim(); return /^\d+$/.test(v) ? +v : /^no/i.test(v) ? 0 : null; };

  // Free geocoder used for brand-new addresses the database has no coordinates for
  async function photon(name){
    const j = await (await fetch(`https://photon.komoot.io/api/?limit=1&lat=43.7&lon=-79.4&q=${encodeURIComponent(name.replace(/\s*\((ABS|TV)\)$/, "") + ", Toronto, Ontario")}`)).json();
    const f = j.features && j.features[0]; if (!f || !f.geometry) return null;
    const pr = f.properties || {};
    return {lat: +f.geometry.coordinates[1].toFixed(6), lng: +f.geometry.coordinates[0].toFixed(6),
      address: [[pr.housenumber, pr.street].filter(Boolean).join(" "), pr.city, pr.state, pr.postcode].filter(Boolean).join(", ")};
  }

  // ---------- compare the database with the site ----------
  // dbRuns: [{num, name, stops:[{n, customer, location, crossroads, tasks}], markers:[{address, lat, lng}]}]
  async function diff(site, dbRuns, {season, geocode = photon, log = () => {}} = {}){
    const S = site.lists;
    const idx = {named: {}, start: {}, end: {}, plain: {}};
    S.forEach(l => l.places.forEach(p => {
      const x = {l, p, full: p.note || ""};
      let m = /^#\s*\d+\s*(Start|End)\s*\(([^)]*)\)/.exec(x.full);
      if (m){ (idx[m[1].toLowerCase()][norm(m[2])] ||= []).push(x); return; }
      m = /^#\s*\d+\s+([A-Za-z].*?)\s+-\s/.exec(x.full);
      if (m){ (idx.named[norm(m[1])] ||= []).push(x); return; }
      (idx.plain[norm(p.name)] ||= []).push(x);
    }));
    const used = new Set();
    const findOld = (pin, listName) => {
      const arr = (idx[pin.kind][pin.key] || []).filter(x => !used.has(x.p.id));
      return arr.find(x => x.l.name === listName) || arr[0] || null;
    };
    const newLists = [], summary = [], geocodeQ = [];
    for (const r of dbRuns){
      const coords = {}; (r.markers || []).forEach(m => { const la = +m.lat, ln = +m.lng; if (la && ln) coords[norm(m.address)] ||= [la, ln]; });
      const listName = season ? `${r.name} ${season}` : r.name;
      const old = S.find(l => l.name === listName) || S.find(l => l.name.startsWith(r.name));
      const places = [];
      (r.stops || []).filter(s => s && String(s.n || "").trim() && String(s.location || "").trim()).forEach(stop => stopPins(stop).forEach(pin => {
        const o = findOld(pin, old ? old.name : listName);
        let p;
        if (o){ used.add(o.p.id); p = {...o.p, name: o.p.name || pin.name, note: pin.note}; if (pin.sb != null) p.sb = pin.sb; p._was = o; }
        else {
          const c = coords[norm(pin.loc)] || null;
          p = {id: uid(), name: pin.name, address: "", note: pin.note, lat: c ? c[0] : null, lng: c ? c[1] : null}; if (pin.sb != null) p.sb = pin.sb;
          if (!c) geocodeQ.push(p); p._new = true;
        }
        places.push(p);
      }));
      const oldPl = old ? old.places : [];
      const added = places.filter(p => p._new || (p._was && p._was.l !== old)).map(p => p.name);
      const keep = new Set(places.map(p => p.id));
      const removed = oldPl.filter(p => !keep.has(p.id)).map(p => p.name);
      const commonOld = oldPl.filter(p => keep.has(p.id)).map(p => p.id), commonNew = places.filter(p => commonOld.includes(p.id)).map(p => p.id);
      const reordered = commonOld.join() !== commonNew.join();
      const noteCh = places.filter(p => p._was && ((p._was.full || "") !== p.note || (p._was.p.sb ?? null) !== (p.sb ?? null))).length;   // salt-box count changes count as note changes
      summary.push({name: listName, added, removed, reordered, noteCh, isNew: !old, before: oldPl.length, after: places.length});
      newLists.push({id: old ? old.id : uid(), name: listName, color: old ? old.color : "#1a73e8", visible: true, places});
      log(`\u{2022} ${listName}: ${places.length} pins`);
    }
    if (geocodeQ.length && geocode){
      log(`Finding locations for ${geocodeQ.length} new address${geocodeQ.length === 1 ? "" : "es"}\u{2026}`);
      for (const p of geocodeQ){
        try { const g = await geocode(p.name); if (g){ p.lat = g.lat; p.lng = g.lng; if (g.address) p.address = g.address; p._guess = true; } } catch(e){}
        await new Promise(r => setTimeout(r, 400));
      }
    }
    newLists.forEach(l => l.places.forEach(p => { delete p._was; delete p._new; }));
    const flagged = []; newLists.forEach(l => l.places.forEach(p => { if (p._guess || p.lat == null) flagged.push({run: l.name, name: p.name, none: p.lat == null}); delete p._guess; }));
    const changed = summary.filter(s => s.isNew || s.added.length || s.removed.length || s.reordered || s.noteCh);
    const removedRuns = S.filter(l => !newLists.some(n => n.id === l.id)).map(l => l.name);
    return {newLists, summary, changed, removedRuns, flagged, any: changed.length + removedRuns.length > 0, at: Date.now()};
  }

  // ---------- rules: which changes publish by themselves, which wait for a person ----------
  const DEFAULT_RULES = {
    noteChanges: "auto",
    stopOrderChanges: "auto",
    stopsAdded: {auto_up_to: 5},
    stopsRemoved: {auto_up_to: 4, max_percent_of_run: 25},
    newRun: "review",
    runRemoved: "review",
    runWithNoStops: "review",
    newStopsWithoutLocation: "auto",
    totalStopsDrop: {review_if_over_percent: 10}
  };
  function mergeRules(r){
    const out = JSON.parse(JSON.stringify(DEFAULT_RULES));
    if (r && typeof r === "object") for (const k of Object.keys(r)){ if (k.startsWith("_")) continue; const v = r[k];
      out[k] = v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" ? {...out[k], ...v} : v; }
    return out;
  }
  const isReview = v => String(v).toLowerCase() === "review";
  const isAuto = v => String(v).toLowerCase() === "auto";
  // Returns a list of reasons the changes need a person. Empty list = safe to publish by itself.
  function classify(res, rules){
    const R = mergeRules(rules), why = [];
    if (res.removedRuns.length && !isAuto(R.runRemoved)) why.push(`Run${res.removedRuns.length === 1 ? "" : "s"} removed: ${res.removedRuns.join(", ")}`);
    for (const s of res.changed){
      if (s.isNew){ if (!isAuto(R.newRun)) why.push(`New run: ${s.name} (assign it to drivers in the app)`); continue; }
      if (s.after === 0 && !isAuto(R.runWithNoStops)) why.push(`${s.name} would have no stops`);
      if (s.noteCh && isReview(R.noteChanges)) why.push(`${s.name}: ${s.noteCh} note(s) changed`);
      if (s.reordered && isReview(R.stopOrderChanges)) why.push(`${s.name}: stop order changed`);
      const a = R.stopsAdded;
      if (s.added.length && (isReview(a) || (typeof a === "object" && a.auto_up_to != null && s.added.length > +a.auto_up_to)))
        why.push(`${s.name}: ${s.added.length} pin(s) added`);
      const d = R.stopsRemoved;
      if (s.removed.length && (isReview(d) || (typeof d === "object" && ((d.auto_up_to != null && s.removed.length > +d.auto_up_to) ||
          (d.max_percent_of_run != null && s.before && s.removed.length > s.before * (+d.max_percent_of_run) / 100)))))
        why.push(`${s.name}: ${s.removed.length} of ${s.before} pin(s) removed`);
    }
    if (res.flagged.some(f => f.none) && isReview(R.newStopsWithoutLocation)) why.push(`New stop(s) with no map location: ${res.flagged.filter(f => f.none).map(f => f.name).join(", ")}`);
    const t = R.totalStopsDrop, before = res.summary.reduce((x, s) => x + s.before, 0), after = res.summary.reduce((x, s) => x + s.after, 0);
    if (t && typeof t === "object" && t.review_if_over_percent != null && before && after < before * (1 - (+t.review_if_over_percent) / 100))
      why.push(`Pins across all runs drop from ${before} to ${after}`);
    return why;
  }

  // ---------- build the files to publish (v2, the same format the app's Publish uses) ----------
  async function buildFiles(res, site, pw){
    const {K, meta, SMALL} = site;
    let newRun = false; const runsOut = {v: 2, order: [], runs: {}};
    for (const l of res.newLists){
      if (!K.keys[l.id]){ K.keys[l.id] = newKey(); newRun = true; }
      const head = JSON.parse(JSON.stringify(l)); delete head.places; head.visible = true;
      const groups = new Map();
      l.places.forEach((p, i) => { const num = stopNum(p, i); if (!groups.has(num)) groups.set(num, []); groups.get(num).push({...p, stopNo: num}); });
      const pieces = [];
      for (const [num, places] of groups){
        const sm = {}; places.forEach(p => { if (p.smimg && SMALL[p.smimg]) sm[p.smimg] = SMALL[p.smimg]; });
        pieces.push([num, await encRaw({places, sm}, await subKey(K.keys[l.id], "stop:" + num))]);
      }
      runsOut.order.push(l.id); runsOut.runs[l.id] = {h: await encRaw({list: head}, await subKey(K.keys[l.id], "head")), s: pieces};
    }
    const now = Date.now();
    const files = [["runs.enc", JSON.stringify(runsOut)], ["meta.json", JSON.stringify({...meta, publishedAt: now, savedAt: now})]];
    if (newRun) files.push(["keys.enc", await encPack({keys: K.keys, logKey: K.logKey}, pw)]);
    return {files, newRun};
  }

  // ---------- text for logs, commits and pull requests ----------
  const describe = res => res.changed.map(s => s.isNew ? `${s.name} (new run, ${s.after} pins)` :
      `${s.name}: ${[s.added.length && `+${s.added.length} added`, s.removed.length && `\u{2212}${s.removed.length} removed`, s.reordered && "order changed", s.noteCh && `${s.noteCh} note(s) updated`].filter(Boolean).join(", ")}`)
    .concat(res.removedRuns.map(n => `${n} (run removed)`));
  function detailMarkdown(res){
    const out = [];
    for (const s of res.changed){
      out.push(`### ${s.name}${s.isNew ? " (new run)" : ""}`);
      if (s.added.length) out.push(`- \u{FF0B} ${s.added.length} added: ${s.added.join(", ")}`);
      if (s.removed.length) out.push(`- \u{2212} ${s.removed.length} removed: ${s.removed.join(", ")}`);
      if (s.reordered) out.push(`- \u{2195} Stop order changed`);
      if (s.noteCh) out.push(`- \u{270E} ${s.noteCh} note(s) updated`);
      out.push("");
    }
    if (res.removedRuns.length) out.push(`### Runs no longer in the database\n${res.removedRuns.map(n => `- ${n}`).join("\n")}\n`);
    if (res.flagged.length) out.push(`### Check these pins after publishing\n(Admin \u{2192} Edit \u{2192} \u{1F4CD} Set on map)\n${res.flagged.map(f => `- ${f.run}: ${f.name} ${f.none ? "**(no location found)**" : "(location guessed)"}`).join("\n")}\n`);
    return out.join("\n");
  }
  // Same changes -> same fingerprint (used so a rejected pull request isn't opened again every half hour)
  const fingerprint = (res, baseId) => sha256hex(JSON.stringify([baseId || "", res.changed.map(s => [s.name, s.added, s.removed, s.reordered, s.noteCh, s.isNew]), res.removedRuns,
    res.newLists.map(l => [l.name, l.places.map(p => [p.name, p.note])])]));

  const api = {b64d, b64e, newKey, encPack, decPack, decRaw, encRaw, subKey, sha256hex, stopNum, norm, uid,
    openSite, stopPins, rowToStop, photon, diff, DEFAULT_RULES, mergeRules, classify, buildFiles, describe, detailMarkdown, fingerprint};
  root.RMCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
