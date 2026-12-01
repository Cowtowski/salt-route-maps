// SALT Routes: sync from the snow database.
// Run from the "\u{27F3} Sync salt routes" bookmark while logged in to east-westservices.com/dba/snow.
// - Manual: enter the admin password, review the changes, then Publish (straight to GitHub) or Download.
// - Automatic: tick "Keep checking" and leave this tab open. It checks on a timer and publishes small
//   changes by itself (or only tells you, if you choose). Big changes always wait for you.
(async function(){
  "use strict";
  const SITE = "https://cowtowski.github.io/salt-route-maps/";
  const SEASON = "2026-27";
  const OWNER = "Cowtowski", REPO = "salt-route-maps", BRANCH = "main";
  if (!/east-westservices\.com$/i.test(location.hostname)){ alert("Open the snow database (east-westservices.com/dba/snow) and log in, then click Sync again."); return; }
  if (window.__rmSync){ window.__rmSync.show(); return; }

  const LS = "rmSync:";
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(LS + k)); } catch(e){ return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(LS + k) : localStorage.setItem(LS + k, JSON.stringify(v)); } catch(e){} };

  // ---------- panel ----------
  const BTN = "font-size:15px;padding:9px 16px;border:0;border-radius:10px;font-weight:600;cursor:pointer";
  const INP = "box-sizing:border-box;font-size:15px;padding:9px 12px;border:1px solid #c9ced8;border-radius:10px";
  const box = document.createElement("div"); box.id = "rmSync";
  box.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(20,24,33,.55);display:flex;align-items:flex-start;justify-content:center;padding:30px 12px;overflow:auto;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1d2330";
  box.innerHTML = `<div style="background:#fff;border-radius:16px;max-width:680px;width:100%;padding:22px 22px 18px;box-shadow:0 12px 40px rgba(0,0,0,.3)">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0;font-size:21px">\u{27F3} Sync salt routes</h2>
      <div><button id="rsMin" title="Hide (keeps running)" style="border:0;background:none;font-size:22px;cursor:pointer">\u{2013}</button><button id="rsX" title="Stop and close" style="border:0;background:none;font-size:24px;cursor:pointer">\u{D7}</button></div></div>
    <p style="margin:6px 0 14px;color:#6b7385">Reads every SALT run from the snow database, compares it with the routes on the site, and publishes the changes.</p>
    <form id="rsForm"><label style="font-weight:600">Admin password</label>
      <input id="rsPw" type="password" autocomplete="current-password" style="${INP};width:100%;margin:4px 0 12px">
      <button id="rsGo" style="${BTN};background:#1a73e8;color:#fff">Start sync</button></form>
    <details id="rsGhBox" style="margin-top:14px;border:1px solid #e3e6ec;border-radius:10px;padding:8px 12px">
      <summary style="cursor:pointer;font-weight:600">GitHub publishing: <span id="rsGhState"></span></summary>
      <p style="font-size:14px;margin:8px 0">With a GitHub token, Publish sends the files straight to the site. Make a <b>fine-grained token</b> for only the <b>${REPO}</b> repo with <b>Contents: Read and write</b>, paste it here, and click Start sync. It's saved on this computer, locked with your admin password.</p>
      <input id="rsTok" type="password" placeholder="github_pat_\u{2026}" autocomplete="off" style="${INP};width:100%">
      <div style="margin-top:8px"><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Make a token on GitHub \u{2197}</a>
        <button id="rsTokDel" type="button" style="${BTN};background:#fce8e6;color:#c5221f;padding:5px 10px;font-size:13px;margin-left:10px">Remove saved token</button></div>
    </details>
    <div style="margin-top:10px;border:1px solid #e3e6ec;border-radius:10px;padding:8px 12px">
      <label style="font-weight:600;display:flex;gap:8px;align-items:center"><input id="rsAuto" type="checkbox"> Keep checking automatically while this tab is open</label>
      <div style="display:flex;flex-wrap:wrap;gap:8px 16px;margin:6px 0 2px 24px;font-size:14px">
        <label>Every <select id="rsEvery" style="${INP};padding:4px 8px;font-size:14px"><option value="15">15 min</option><option value="30">30 min</option><option value="60">1 hour</option><option value="120">2 hours</option></select></label>
        <label><input type="radio" name="rsMode" value="publish"> Publish small changes by itself</label>
        <label><input type="radio" name="rsMode" value="notify"> Only tell me</label>
      </div>
      <div style="font-size:13px;color:#6b7385;margin-left:24px">Big changes (a run added or removed, or many stops removed) always wait for you. Keep this tab open and don't click around in it.</div>
      <div id="rsStatus" style="font-size:14px;margin:6px 0 0 24px;font-weight:600"></div>
    </div>
    <div id="rsLog" style="margin-top:14px;white-space:pre-wrap;font-size:14px"></div>
    <div id="rsOut"></div></div>`;
  document.body.appendChild(box);
  const badge = document.createElement("button");
  badge.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:2147483647;display:none;" + BTN + ";background:#1a73e8;color:#fff;box-shadow:0 4px 16px rgba(0,0,0,.3);font:600 14px system-ui,sans-serif";
  document.body.appendChild(badge);
  const $ = s => box.querySelector(s);
  const log = t => { $("#rsLog").textContent += t + "\n"; };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const clock = t => new Date(t).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
  const TITLE = document.title;

  let PW = null, TOKEN = null, timer = null, nextAt = 0, busy = false, last = null, alertOn = false;
  const show = () => { box.style.display = "flex"; badge.style.display = "none"; };
  const hide = () => { box.style.display = "none"; badge.style.display = "block"; paintBadge(); };
  window.__rmSync = {show};
  $("#rsMin").onclick = hide;
  badge.onclick = show;
  $("#rsX").onclick = () => { stopAuto(); box.remove(); badge.remove(); document.title = TITLE; window.onbeforeunload = null; delete window.__rmSync; };

  const setStatus = t => { $("#rsStatus").textContent = t; paintBadge(); };
  function paintBadge(){
    const s = $("#rsStatus").textContent;
    badge.textContent = alertOn ? "\u{26A0} Salt sync: changes need review" : timer ? `\u{27F3} Auto-sync on \u{00B7} next ${clock(nextAt)}` : "\u{27F3} Sync salt routes";
    badge.title = s; badge.style.background = alertOn ? "#c5221f" : "#1a73e8";
  }
  setInterval(paintBadge, 30000);
  function flag(on){ alertOn = on; document.title = on ? "\u{26A0} Salt sync needs review" : TITLE; paintBadge(); }

  // settings
  const cfg = Object.assign({every: 30, mode: "publish"}, lsGet("cfg") || {});
  $("#rsEvery").value = String(cfg.every);
  box.querySelectorAll("[name=rsMode]").forEach(r => r.checked = r.value === cfg.mode);
  const saveCfg = () => { cfg.every = +$("#rsEvery").value; cfg.mode = (box.querySelector("[name=rsMode]:checked") || {}).value || "publish"; lsSet("cfg", cfg); if (timer) schedule(); };
  $("#rsEvery").onchange = saveCfg; box.querySelectorAll("[name=rsMode]").forEach(r => r.onchange = saveCfg);
  const ghState = () => { $("#rsGhState").textContent = TOKEN ? "\u{2713} connected" : lsGet("gh") ? "token saved (unlocks with your password)" : "not set up (you'll download files instead)"; };
  ghState();
  $("#rsTokDel").onclick = () => { lsSet("gh", null); TOKEN = null; ghState(); log("Saved GitHub token removed from this computer."); };

  // ---------- shared helpers (same as the app) ----------
  const SENS_RE = /\b(code|combo|lock ?box|key ?box|intercom|gate|passcode|password|pin|alarm)\b(\s*(?:for\s+gate\s*)?[:#-]?\s*)([A-Z]?\d[\d#]*(?:[\s,\/]+[A-Z]?\d[\d#]*)*)/gi;
  const PHONE_RE = /\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g;
  const CODEWORD_RE = /\b(code)(:?\s+)(?!for\b|left\b|in\b|to\b|on\b|is\b|at\b|the\b|box\b)([a-z]{3,})\b/gi;
  const redact = t => String(t || "").replace(SENS_RE, (m, k, sep) => k + sep + "\u{1F512}").replace(PHONE_RE, "\u{1F512} phone").replace(CODEWORD_RE, (m, k, sep) => k + sep + "\u{1F512}");
  const b64d = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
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
  const stopNum = (p, i) => { const m = /^#\s*(\d+)/.exec(p.note || ""); return m ? m[1] : (p.stopNo || String(i + 1)); };
  const norm = s => String(s || "").toLowerCase().replace(/crescent/g, "cres").replace(/avenue/g, "ave").replace(/street/g, "st").replace(/road/g, "rd").replace(/[^a-z0-9]/g, "");
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  // ---------- GitHub ----------
  async function gh(path, opt = {}){
    const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${path}`, {...opt, cache: "no-store", headers: {Authorization: "Bearer " + TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opt.body ? {"Content-Type": "application/json"} : {})}});
    if (!r.ok){ let m = ""; try { m = (await r.json()).message; } catch(e){} const e = new Error(`GitHub said ${r.status}${m ? ": " + m : ""}`); e.status = r.status; throw e; }
    return r.status === 204 ? null : r.json();
  }
  async function ghCheck(){
    const j = await gh("");
    if (j.permissions && j.permissions.push === false) throw new Error("That GitHub token can read the repo but can't change files. Give it Contents: Read and write.");
  }
  // Latest committed files (the site itself can lag a few minutes behind a commit)
  async function ghRead(names){
    const ref = await gh(`/git/ref/heads/${BRANCH}`), commit = await gh(`/git/commits/${ref.object.sha}`), tree = await gh(`/git/trees/${commit.tree.sha}`);
    const out = {};
    for (const n of names){ const e = tree.tree.find(t => t.path === n); out[n] = e ? b64d((await gh(`/git/blobs/${e.sha}`)).content.replace(/\s/g, "")) : null; }
    return out;
  }
  async function ghCommit(files, message){
    const blobs = [];
    for (const [path, data] of files){
      const u8 = typeof data === "string" ? new TextEncoder().encode(data) : data;
      const b = await gh("/git/blobs", {method: "POST", body: JSON.stringify({content: b64e(u8), encoding: "base64"})});
      blobs.push({path, mode: "100644", type: "blob", sha: b.sha});
    }
    for (let attempt = 0; attempt < 2; attempt++){
      const ref = await gh(`/git/ref/heads/${BRANCH}`), base = ref.object.sha, commit = await gh(`/git/commits/${base}`);
      const t = await gh("/git/trees", {method: "POST", body: JSON.stringify({base_tree: commit.tree.sha, tree: blobs})});
      const c = await gh("/git/commits", {method: "POST", body: JSON.stringify({message, tree: t.sha, parents: [base]})});
      try { await gh(`/git/refs/heads/${BRANCH}`, {method: "PATCH", body: JSON.stringify({sha: c.sha})}); return c.sha; }
      catch(e){ if (e.status === 422 && attempt === 0) continue; throw e; }   // someone committed in between: redo on top of theirs
    }
  }

  // Turns one database row into map pins, in the same note format as the app (ported from the original import).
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
  function stopPins(row){
    const [n, cust, loc0, cross, , , , , , tasks0] = row; const loc = loc0.trim();
    const tasks = (tasks0 || "").trim() || "Empty";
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

  // ---------- manual start ----------
  $("#rsForm").onsubmit = async e => {
    e.preventDefault(); const pw = $("#rsPw").value; if (!pw) return $("#rsPw").focus();
    if (busy) return;
    $("#rsGo").disabled = true; $("#rsGo").textContent = "Working\u{2026}";
    try {
      await unlock(pw);
      const res = await analyze(true);
      showResult(res, false);
    } catch(err){ log("\u{26A0} Stopped: " + err.message); }
    $("#rsGo").disabled = false; $("#rsGo").textContent = "Check again";
  };

  async function unlock(pw){
    const typed = $("#rsTok").value.trim();
    if (typed){
      TOKEN = typed;
      try { await ghCheck(); } catch(e){ TOKEN = null; throw new Error("GitHub token didn't work. " + e.message); }
      lsSet("gh", b64e(await encPack({t: typed}, pw))); $("#rsTok").value = ""; log("\u{2713} GitHub token saved on this computer.");
    } else if (!TOKEN && lsGet("gh")){
      const o = await decPack(b64d(lsGet("gh")), pw);
      if (o && o.t) TOKEN = o.t; else log("\u{26A0} The saved GitHub token didn't open with this password. Paste a token again, or Remove it.");
    }
    PW = pw; ghState();
    $("#rsGhBox").open = !TOKEN;
  }

  // ---------- read the site + database and work out the changes ----------
  async function analyze(verbose){
    const say = verbose ? log : () => {};
    if (verbose){ $("#rsLog").textContent = ""; $("#rsOut").innerHTML = ""; }
    say("Loading the routes on the site\u{2026}");
    let keysBuf, meta, RUNS;
    if (TOKEN){
      const f = await ghRead(["keys.enc", "meta.json", "runs.enc"]);
      if (!f["keys.enc"] || !f["meta.json"] || !f["runs.enc"]) throw new Error("The repo is missing keys.enc, meta.json or runs.enc.");
      keysBuf = f["keys.enc"]; const td = new TextDecoder(); meta = JSON.parse(td.decode(f["meta.json"])); RUNS = JSON.parse(td.decode(f["runs.enc"]));
    } else {
      const kr = await fetch(SITE + "keys.enc?" + Date.now(), {cache: "no-store"});
      keysBuf = kr.ok ? new Uint8Array(await kr.arrayBuffer()) : null;
      meta = await (await fetch(SITE + "meta.json?" + Date.now(), {cache: "no-store"})).json();
      RUNS = await (await fetch(SITE + "runs.enc?" + Date.now(), {cache: "no-store"})).json();
    }
    const K = keysBuf ? await decPack(keysBuf, PW) : null;
    if (!K) throw new Error("That admin password didn't open the site's keys.");

    // open each run (v1: one locked blob per run; v2: header + one locked piece per stop, as the app publishes)
    async function openRun(id, key){
      const r = RUNS.runs[id];
      if (typeof r === "string") return decRaw(r, key);
      const head = await decRaw(r.h, await subKey(key, "head")), list = head.list, sm = {}; list.places = [];
      for (const [num, blob] of r.s){ const o = await decRaw(blob, await subKey(key, "stop:" + num)); o.places.forEach(p => { delete p.stopNo; list.places.push(p); }); Object.assign(sm, o.sm || {}); }
      return {list, sm};
    }
    const curLists = [], SMALL = {};
    for (const id of RUNS.order){ if (!K.keys[id]) continue; const o = await openRun(id, K.keys[id]); curLists.push(o.list); Object.assign(SMALL, o.sm || {}); }
    const S = {...meta, lists: curLists};
    const priv = {};
    // index the current pins so locations, site maps and IDs carry over
    const all = []; S.lists.forEach(l => l.places.forEach(p => all.push({l, p, full: priv[p.id] || p.note})));
    const idx = {named: {}, start: {}, end: {}, plain: {}};
    all.forEach(x => {
      const nt = x.full || "";
      let m = /^#\s*\d+\s*(Start|End)\s*\(([^)]*)\)/.exec(nt);
      if (m){ (idx[m[1].toLowerCase()][norm(m[2])] ||= []).push(x); return; }
      m = /^#\s*\d+\s+([A-Za-z].*?)\s+-\s/.exec(nt);
      if (m){ (idx.named[norm(m[1])] ||= []).push(x); return; }
      (idx.plain[norm(x.p.name)] ||= []).push(x);
    });
    const used = new Set();
    const findOld = (pin, listName) => {
      const arr = (idx[pin.kind][pin.key] || []).filter(x => !used.has(x.p.id));
      return arr.find(x => x.l.name === listName) || arr[0] || null;
    };

    say("Reading the list of SALT runs\u{2026}");
    const home = new DOMParser().parseFromString(await (await fetch("HomeBase.php", {credentials: "include", cache: "no-store"})).text(), "text/html");
    const sel = [...home.querySelectorAll("form")].find(f => f.querySelector("input[name=routeType][value=Salt]"));
    if (!sel){ const e = new Error("Couldn't find the SALT run list. Are you still logged in to the snow database?"); e.loggedOut = true; throw e; }
    const runs = [...sel.querySelectorAll("select[name=routeNum] option")].filter(o => o.value !== "999999" && !/^_/.test(o.text.trim())).map(o => ({num: o.value, name: o.text.trim()}));
    if (!runs.length) throw new Error("The snow database listed no SALT runs. Nothing was changed.");
    say(`Found ${runs.length} runs.`);

    const newLists = [], summary = [], geocodeQ = [];
    for (const r of runs){
      const html = await (await fetch("RoutePrint.php", {method: "POST", credentials: "include", headers: {"Content-Type": "application/x-www-form-urlencoded"},
        body: `routeType=Salt&routeNum=${encodeURIComponent(r.num)}&cmdSubmit=Master+List`})).text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      const rows = [...doc.querySelectorAll("table")].filter(t => t.rows[0] && t.rows[0].cells[0] && t.rows[0].cells[0].textContent.trim() === "#")
        .flatMap(t => [...t.rows].slice(1).map(tr => [...tr.cells].map(c => c.textContent.replace(/\s+/g, " ").trim()))).filter(c => c.length >= 10 && c[0]);
      const xml = new DOMParser().parseFromString(await (await fetch(`GMapgenxml.php?routeNum=${encodeURIComponent(r.num)}&routeType=Salt`, {credentials: "include"})).text(), "text/xml");
      const coords = {}; [...xml.getElementsByTagName("marker")].forEach(m => { const la = +m.getAttribute("lat"), ln = +m.getAttribute("lng"); if (la && ln) coords[norm(m.getAttribute("address"))] ||= [la, ln]; });
      const listName = `${r.name} ${SEASON}`;
      const old = S.lists.find(l => l.name === listName) || S.lists.find(l => l.name.startsWith(r.name));
      const places = [];
      rows.forEach(row => stopPins(row).forEach(pin => {
        const o = findOld(pin, old ? old.name : listName);
        let p;
        if (o){ used.add(o.p.id); p = {...o.p, name: o.p.name || pin.name, note: pin.note}; p._was = o; }
        else {
          const c = coords[norm(pin.loc)] || null;
          p = {id: uid(), name: pin.name, address: "", note: pin.note, lat: c ? c[0] : null, lng: c ? c[1] : null};
          if (!c) geocodeQ.push(p); p._new = true;
        }
        places.push(p);
      }));
      // changes for this run
      const oldPl = old ? old.places : [];
      const added = places.filter(p => p._new || (p._was && p._was.l !== old)).map(p => p.name);
      const keep = new Set(places.map(p => p.id));
      const removed = oldPl.filter(p => !keep.has(p.id)).map(p => p.name);
      const commonOld = oldPl.filter(p => keep.has(p.id)).map(p => p.id), commonNew = places.filter(p => commonOld.includes(p.id)).map(p => p.id);
      const reordered = commonOld.join() !== commonNew.join();
      const noteCh = places.filter(p => p._was && (p._was.full || "") !== p.note).length;
      summary.push({name: listName, added, removed, reordered, noteCh, isNew: !old, before: oldPl.length, after: places.length});
      newLists.push({id: old ? old.id : uid(), name: listName, color: old ? old.color : "#1a73e8", visible: true, places});
      say(`\u{2022} ${listName}: ${places.length} pins`);
    }

    // find locations for brand-new addresses
    if (geocodeQ.length){
      say(`Finding locations for ${geocodeQ.length} new address${geocodeQ.length === 1 ? "" : "es"}\u{2026}`);
      for (const p of geocodeQ){
        try {
          const j = await (await fetch(`https://photon.komoot.io/api/?limit=1&lat=43.7&lon=-79.4&q=${encodeURIComponent(p.name.replace(/\s*\((ABS|TV)\)$/, "") + ", Toronto, Ontario")}`)).json();
          const f = j.features && j.features[0];
          if (f && f.geometry){ p.lng = +f.geometry.coordinates[0].toFixed(6); p.lat = +f.geometry.coordinates[1].toFixed(6); p._guess = true;
            const pr2 = f.properties || {}; p.address = [[pr2.housenumber, pr2.street].filter(Boolean).join(" "), pr2.city, pr2.state, pr2.postcode].filter(Boolean).join(", "); }
        } catch(e){}
        await new Promise(r => setTimeout(r, 400));
      }
    }

    newLists.forEach(l => l.places.forEach(p => { delete p._was; delete p._new; }));
    const flagged = []; newLists.forEach(l => l.places.forEach(p => { if (p._guess || p.lat == null) flagged.push({run: l.name, name: p.name, none: p.lat == null}); delete p._guess; }));
    const changed = summary.filter(s => s.isNew || s.added.length || s.removed.length || s.reordered || s.noteCh);
    const removedRuns = S.lists.filter(l => !newLists.some(n => n.id === l.id)).map(l => l.name);
    return {K, meta, RUNS, SMALL, newLists, summary, changed, removedRuns, flagged, at: Date.now()};
  }

  // Changes too big to publish without a person looking first
  function bigReasons(res){
    const why = [];
    if (res.removedRuns.length) why.push(`run${res.removedRuns.length === 1 ? "" : "s"} removed: ${res.removedRuns.join(", ")}`);
    res.changed.filter(s => s.isNew).forEach(s => why.push(`new run: ${s.name} (assign it to drivers)`));
    res.changed.filter(s => !s.isNew && s.after === 0).forEach(s => why.push(`${s.name} would have no stops`));
    res.changed.filter(s => !s.isNew && s.after && (s.removed.length >= 5 || s.removed.length > s.before * 0.25)).forEach(s => why.push(`${s.name}: ${s.removed.length} of ${s.before} pins removed`));
    const before = res.summary.reduce((a, s) => a + s.before, 0), after = res.summary.reduce((a, s) => a + s.after, 0);
    if (before && after < before * 0.9) why.push(`pins across all runs drop from ${before} to ${after}`);
    return why;
  }

  // ---------- build files (v2, the same format the app's Publish uses) ----------
  async function buildFiles(res){
    const {K, meta, SMALL, newLists} = res;
    let dirty = false; const runsOut = {v: 2, order: [], runs: {}};
    for (const l of newLists){
      if (!K.keys[l.id]){ K.keys[l.id] = newKey(); dirty = true; }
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
    if (dirty) files.push(["keys.enc", await encPack({keys: K.keys, logKey: K.logKey}, PW)]);
    return {files, newRun: dirty};
  }
  const describe = res => res.changed.map(s => s.isNew ? `${s.name} (new)` : `${s.name}: ${[s.added.length && `+${s.added.length}`, s.removed.length && `\u{2212}${s.removed.length}`, s.reordered && "order", s.noteCh && `${s.noteCh} notes`].filter(Boolean).join(" ")}`)
    .concat(res.removedRuns.map(n => `${n} (removed)`));
  async function publish(res, auto){
    if (!TOKEN) throw new Error("No GitHub token, so download the files instead.");
    const {files, newRun} = await buildFiles(res);
    const msg = `${auto ? "Auto-sync" : "Sync"} salt routes from snow database: ${res.changed.length + res.removedRuns.length} run(s) changed\n\n` + describe(res).join("\n");
    await ghCommit(files, msg);
    return {newRun};
  }
  async function download(res){
    const {files, newRun} = await buildFiles(res);
    files.forEach(([name, data], i) => setTimeout(() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], {type: name.endsWith(".enc") && typeof data !== "string" ? "application/octet-stream" : "application/json"})); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 1000); }, i * 700));
    return {newRun};
  }

  // ---------- show changes ----------
  function showResult(res, fromAuto){
    last = res;
    const any = res.changed.length || res.removedRuns.length, big = bigReasons(res);
    $("#rsOut").innerHTML = `<h3 style="margin:16px 0 6px">${any ? "Changes found" : "\u{2713} Everything already matches the database"}${fromAuto ? ` <span style="font-weight:400;color:#6b7385;font-size:14px">(automatic check, ${clock(res.at)})</span>` : ""}</h3>
      ${big.length ? `<div style="background:#fce8e6;border:1px solid #f4c7c3;border-radius:10px;padding:8px 12px;margin:8px 0"><b>Big change, please check before publishing:</b><br>${big.map(esc).join("<br>")}</div>` : ""}
      ${res.changed.map(s => `<div style="border:1px solid #e3e6ec;border-radius:10px;padding:8px 12px;margin:6px 0"><b>${esc(s.name)}</b>${s.isNew ? " <span style='color:#188038'>(new run)</span>" : ""}
        ${s.added.length ? `<div style="color:#188038">\u{FF0B} ${s.added.length} added: ${s.added.map(esc).join(", ")}</div>` : ""}
        ${s.removed.length ? `<div style="color:#c5221f">\u{2212} ${s.removed.length} removed: ${s.removed.map(esc).join(", ")}</div>` : ""}
        ${s.reordered ? `<div>\u{2195} Stop order changed</div>` : ""}${s.noteCh ? `<div>\u{270E} ${s.noteCh} note${s.noteCh === 1 ? "" : "s"} updated</div>` : ""}</div>`).join("")}
      ${res.removedRuns.length ? `<div style="color:#c5221f;margin:6px 0">Runs no longer in the database: ${res.removedRuns.map(esc).join(", ")}</div>` : ""}
      ${res.flagged.length ? `<div style="background:#fef7e0;border:1px solid #f9e29c;border-radius:10px;padding:8px 12px;margin:10px 0"><b>Check these pins after publishing</b> (Admin \u{2192} Edit \u{2192} \u{1F4CD} Set on map):<br>${res.flagged.map(f => `${esc(f.run)}: ${esc(f.name)} ${f.none ? "<b>(no location found)</b>" : "(location guessed)"}`).join("<br>")}</div>` : ""}
      ${any ? (TOKEN
        ? `<button id="rsPub" style="${BTN};background:#188038;color:#fff">\u{2B06} Publish to site</button> <a href="#" id="rsDl" style="margin-left:10px;font-size:14px">or download the files</a>`
        : `<button id="rsDl" style="${BTN};background:#188038;color:#fff">\u{2B07} Download the files</button>
           <p style="font-size:14px">Then upload the downloaded files (<b>runs.enc</b>, <b>meta.json</b>, and <b>keys.enc</b> if there's a new run) on the <a href="https://github.com/${OWNER}/${REPO}/upload/${BRANCH}" target="_blank" rel="noopener">GitHub upload page</a> and click Commit changes. Add a GitHub token above to skip this step next time.</p>`) : ""}`;
    const pb = $("#rsPub");
    if (pb) pb.onclick = async () => {
      if (busy) return; busy = true; pb.disabled = true; pb.textContent = "Publishing\u{2026}";
      try { const r = await publish(res, false); pb.textContent = "\u{2713} Published"; flag(false);
        log(`\u{2713} Published at ${clock(Date.now())}. The site updates in about a minute.` + (r.newRun ? " New run added: assign it to drivers in the app (\u{1F465} Drivers)." : ""));
        setStatus(`Published ${clock(Date.now())}`); }
      catch(e){ pb.disabled = false; pb.textContent = "\u{2B06} Try again"; log("\u{26A0} Couldn't publish: " + e.message); }
      busy = false;
    };
    const db = $("#rsDl");
    if (db) db.onclick = async ev => {
      ev.preventDefault(); if (busy) return; busy = true;
      try { const r = await download(res); log("\u{2713} Files downloaded." + (r.newRun ? " New run added: after uploading, assign it to drivers in the app (\u{1F465} Drivers)." : "")); if (db.tagName === "BUTTON"){ db.disabled = true; db.textContent = "\u{2713} Downloaded"; } flag(false); }
      catch(e){ log("\u{26A0} Couldn't make the files: " + e.message); }
      busy = false;
    };
  }

  // ---------- automatic checking ----------
  $("#rsAuto").onchange = () => {
    if (!$("#rsAuto").checked){ stopAuto(); setStatus("Automatic checking is off."); return; }
    if (!PW){ $("#rsAuto").checked = false; setStatus("Enter the admin password and click Start sync first."); $("#rsPw").focus(); return; }
    saveCfg(); schedule(); setStatus(`Automatic checking on. Next check ${clock(nextAt)}.` + (cfg.mode === "publish" && !TOKEN ? " (No GitHub token, so it will only tell you about changes.)" : ""));
  };
  function schedule(){
    clearTimeout(timer); nextAt = Date.now() + cfg.every * 60000;
    timer = setTimeout(tick, cfg.every * 60000);
    window.onbeforeunload = () => "Salt route auto-sync is running in this tab.";
    paintBadge();
  }
  function stopAuto(){ clearTimeout(timer); timer = null; window.onbeforeunload = null; if ($("#rsAuto")) $("#rsAuto").checked = false; paintBadge(); }
  async function tick(){
    if (busy){ schedule(); return; }
    busy = true; setStatus(`Checking\u{2026} (${clock(Date.now())})`);
    try {
      const res = await analyze(false);
      const any = res.changed.length || res.removedRuns.length;
      if (!any){ setStatus(`Last check ${clock(res.at)}: no changes. Next ${clock(Date.now() + cfg.every * 60000)}.`); }
      else {
        const big = bigReasons(res);
        if (cfg.mode === "publish" && TOKEN && !big.length){
          const r = await publish(res, true);
          showResult(res, true);
          const pb = $("#rsPub"); if (pb){ pb.disabled = true; pb.textContent = "\u{2713} Published automatically"; }
          log(`\u{2713} Auto-published ${describe(res).length} run change(s) at ${clock(Date.now())}: ${describe(res).join("; ")}` + (r.newRun ? " New run: assign it to drivers." : ""));
          setStatus(`Auto-published ${clock(Date.now())}. Next check ${clock(Date.now() + cfg.every * 60000)}.`);
          if (res.flagged.length) flag(true);
        } else {
          showResult(res, true); flag(true);
          setStatus(`Changes found ${clock(res.at)}: ${big.length ? "big change, waiting for you" : "waiting for you to publish"}.`);
        }
      }
    } catch(e){
      log("\u{26A0} Automatic check failed: " + e.message);
      if (e.loggedOut){ busy = false; stopAuto(); flag(true); setStatus("Stopped: logged out of the snow database. Log in, click the bookmark, and turn automatic checking back on."); return; }
      setStatus(`Last check failed (${clock(Date.now())}). Will try again.`);
    }
    busy = false;
    if (timer) schedule();
  }

  // Keep the snow database login alive between checks (the checks themselves also do this)
  setInterval(() => { if (timer) fetch("HomeBase.php", {credentials: "include", cache: "no-store"}).catch(() => {}); }, 10 * 60000);
})();
