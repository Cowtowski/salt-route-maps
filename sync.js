// SALT Routes: sync from the snow database.
// Run from the "\u{27F3} Sync salt routes" bookmark while logged in to east-westservices.com/dba/snow.
// - Manual: enter the admin password, review the changes, then Publish (straight to GitHub) or Download.
// - Automatic (optional): tick "Keep checking" and leave this tab open. Small changes publish by themselves
//   (or it only tells you, if you choose). Big changes wait for you unless "Publish all changes" is picked.
// Small vs big is set in sync-rules.json in the repo. The shared logic is in sync-core.js.
(async function(){
  "use strict";
  const SITE = "https://cowtowski.github.io/salt-route-maps/";
  const SEASON = "2026-27";
  const OWNER = "Cowtowski", REPO = "salt-route-maps", BRANCH = "main";
  if (!/east-westservices\.com$/i.test(location.hostname)){ alert("Open the snow database (east-westservices.com/dba/snow) and log in, then click Sync again."); return; }
  if (window.__rmSync){ window.__rmSync.show(); return; }
  window.__rmSync = {show(){}};   // block a double click while loading

  // shared logic
  try {
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = SITE + "sync-core.js?" + Date.now(); s.charset = "utf-8"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    if (!window.RMCore) throw 0;
  } catch(e){ delete window.__rmSync; alert("Couldn't load sync-core.js from the site. Check that it's uploaded to the repo, then click Sync again."); return; }
  const C = window.RMCore;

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
      <div><button id="rsMin" title="Minimize (keeps automatic syncing running)" style="border:0;background:none;font-size:22px;cursor:pointer">\u{2013}</button><button id="rsX" title="Close (stops automatic syncing)" style="border:0;background:none;font-size:24px;cursor:pointer">\u{D7}</button></div></div>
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
    <details id="rsRulesBox" style="margin-top:10px;border:1px solid #e3e6ec;border-radius:10px;padding:8px 12px">
      <summary style="cursor:pointer;font-weight:600">Small vs big changes</summary>
      <div id="rsRules" style="font-size:14px;margin-top:6px">Loads when you click Start sync.</div>
      <div style="font-size:13px;color:#6b7385;margin-top:6px">To change these, edit <a href="https://github.com/${OWNER}/${REPO}/edit/${BRANCH}/sync-rules.json" target="_blank" rel="noopener">sync-rules.json on GitHub \u{2197}</a>, commit, then click Check again here.</div>
    </details>
    <div style="margin-top:10px;border:1px solid #e3e6ec;border-radius:10px;padding:8px 12px">
      <label style="font-weight:600;display:flex;gap:8px;align-items:center"><input id="rsAuto" type="checkbox"> Keep checking automatically while this tab is open</label>
      <div style="display:flex;flex-wrap:wrap;gap:8px 16px;margin:6px 0 2px 24px;font-size:14px">
        <label>Every <select id="rsEvery" style="${INP};padding:4px 8px;font-size:14px"><option value="1">1 min</option><option value="5">5 min</option><option value="15">15 min</option><option value="30">30 min</option><option value="60">1 hour</option><option value="120">2 hours</option></select></label>
        <label><input type="radio" name="rsMode" value="publish"> Publish small changes by itself</label>
        <label><input type="radio" name="rsMode" value="publishall"> Publish all changes by itself (small and big)</label>
        <label><input type="radio" name="rsMode" value="notify"> Only tell me</label>
      </div>
      <div style="font-size:13px;color:#6b7385;margin-left:24px">Big changes wait for you, unless you pick "Publish all changes". Keep this tab open and don't click around in it. Use \u{2013} (minimize) to hide this panel; \u{D7} (close) stops automatic syncing.</div>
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

  let PW = null, TOKEN = null, RULES = C.mergeRules(null), timer = null, nextAt = 0, busy = false, alertOn = false;
  const show = () => { box.style.display = "flex"; badge.style.display = "none"; };
  const hide = () => { box.style.display = "none"; badge.style.display = "block"; paintBadge(); };
  window.__rmSync = {show};
  $("#rsMin").onclick = hide;
  badge.onclick = show;
  const closeAll = () => { stopAuto(); box.remove(); badge.remove(); document.title = TITLE; window.onbeforeunload = null; delete window.__rmSync; };
  // Fail-safe: closing while automatic checking is on would quietly stop it, so ask first and offer Minimize
  $("#rsX").onclick = () => {
    if (!timer) return closeAll();
    if (box.querySelector("#rsAsk")) return;
    const ask = document.createElement("div"); ask.id = "rsAsk";
    ask.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(20,24,33,.45);display:flex;align-items:center;justify-content:center;padding:12px";
    ask.innerHTML = `<div role="alertdialog" aria-labelledby="rsAskT" style="background:#fff;border-radius:14px;max-width:420px;width:100%;padding:20px;box-shadow:0 12px 40px rgba(0,0,0,.35)">
      <h3 id="rsAskT" style="margin:0 0 8px;font-size:18px">\u{26A0} Closing stops automatic syncing</h3>
      <p style="margin:0 0 14px;font-size:14.5px">If you close the panel, the salt routes won't be checked or published until you click the bookmark again. To keep it running, minimize instead. It stays in the corner of this page.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end">
        <button id="rsAskCancel" style="${BTN};background:#f1f3f4;color:#1d2330">Cancel</button>
        <button id="rsAskStop" style="${BTN};background:#fce8e6;color:#c5221f">Stop and close</button>
        <button id="rsAskMin" style="${BTN};background:#1a73e8;color:#fff">Minimize instead</button></div></div>`;
    box.appendChild(ask);
    const done = () => ask.remove();
    ask.querySelector("#rsAskMin").onclick = () => { done(); hide(); };
    ask.querySelector("#rsAskStop").onclick = () => { done(); closeAll(); };
    ask.querySelector("#rsAskCancel").onclick = done;
    ask.onclick = ev => { if (ev.target === ask) done(); };
    ask.querySelector("#rsAskMin").focus();
  };

  const setStatus = t => { $("#rsStatus").textContent = t; paintBadge(); };
  function paintBadge(){
    badge.textContent = alertOn ? "\u{26A0} Salt sync: changes need review" : timer ? `\u{27F3} Auto-sync on \u{00B7} next ${clock(nextAt)}` : "\u{27F3} Sync salt routes";
    badge.title = $("#rsStatus").textContent; badge.style.background = alertOn ? "#c5221f" : "#1a73e8";
  }
  setInterval(paintBadge, 30000);
  function flag(on){ alertOn = on; document.title = on ? "\u{26A0} Salt sync needs review" : TITLE; paintBadge(); }

  // panel settings (remembered on this computer)
  const cfg = Object.assign({every: 30, mode: "publish"}, lsGet("cfg") || {});
  $("#rsEvery").value = String(cfg.every);
  box.querySelectorAll("[name=rsMode]").forEach(r => r.checked = r.value === cfg.mode);
  const saveCfg = () => { cfg.every = +$("#rsEvery").value; cfg.mode = (box.querySelector("[name=rsMode]:checked") || {}).value || "publish"; lsSet("cfg", cfg); if (timer) schedule(); };
  $("#rsEvery").onchange = saveCfg; box.querySelectorAll("[name=rsMode]").forEach(r => r.onchange = saveCfg);
  const ghState = () => { $("#rsGhState").textContent = TOKEN ? "\u{2713} connected" : lsGet("gh") ? "token saved (unlocks with your password)" : "not set up (you'll download files instead)"; };
  ghState();
  $("#rsTokDel").onclick = () => { lsSet("gh", null); TOKEN = null; ghState(); log("Saved GitHub token removed from this computer."); };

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
    for (const n of names){ const e = tree.tree.find(t => t.path === n); out[n] = e ? C.b64d((await gh(`/git/blobs/${e.sha}`)).content.replace(/\s/g, "")) : null; }
    return out;
  }
  async function ghCommit(files, message){
    const blobs = [];
    for (const [path, data] of files){
      const u8 = typeof data === "string" ? new TextEncoder().encode(data) : data;
      const b = await gh("/git/blobs", {method: "POST", body: JSON.stringify({content: C.b64e(u8), encoding: "base64"})});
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

  // ---------- manual start ----------
  $("#rsForm").onsubmit = async e => {
    e.preventDefault(); const pw = $("#rsPw").value; if (!pw) return $("#rsPw").focus();
    if (busy) return;
    busy = true; $("#rsGo").disabled = true; $("#rsGo").textContent = "Working\u{2026}";
    try { await unlock(pw); showResult(await analyze(true), false); }
    catch(err){ log("\u{26A0} Stopped: " + err.message); }
    busy = false; $("#rsGo").disabled = false; $("#rsGo").textContent = "Check again";
  };

  async function unlock(pw){
    const typed = $("#rsTok").value.trim();
    if (typed){
      TOKEN = typed;
      try { await ghCheck(); } catch(e){ TOKEN = null; throw new Error("GitHub token didn't work. " + e.message); }
      lsSet("gh", C.b64e(await C.encPack({t: typed}, pw))); $("#rsTok").value = ""; log("\u{2713} GitHub token saved on this computer.");
    } else if (!TOKEN && lsGet("gh")){
      const o = await C.decPack(C.b64d(lsGet("gh")), pw);
      if (o && o.t) TOKEN = o.t; else log("\u{26A0} The saved GitHub token didn't open with this password. Paste a token again, or Remove it.");
    }
    PW = pw; ghState();
    $("#rsGhBox").open = !TOKEN;
  }

  // ---------- rules ----------
  async function loadRules(fileBytes){
    let raw = null, src = "built-in defaults (no sync-rules.json found)";
    try {
      if (fileBytes) { raw = JSON.parse(new TextDecoder().decode(fileBytes)); src = "sync-rules.json"; }
      else { const r = await fetch(SITE + "sync-rules.json?" + Date.now(), {cache: "no-store"}); if (r.ok){ raw = await r.json(); src = "sync-rules.json"; } }
    } catch(e){ src = "built-in defaults (sync-rules.json has a typo: " + e.message + ")"; }
    RULES = C.mergeRules(raw);
    const R = RULES, word = v => String(v).toLowerCase() === "review" ? "<b style='color:#c5221f'>big</b>" : "<b style='color:#188038'>small</b>";
    const add = R.stopsAdded, rem = R.stopsRemoved, drop = R.totalStopsDrop;
    $("#rsRules").innerHTML = `<div style="color:#6b7385;margin-bottom:4px">Using ${esc(src)}</div><ul style="margin:0;padding-left:18px">
      <li>Note/task changes: ${word(R.noteChanges)}</li>
      <li>Stop order changes: ${word(R.stopOrderChanges)}</li>
      <li>Stops added: ${typeof add === "object" ? `small up to <b>${esc(add.auto_up_to)}</b> per run, more is big` : word(add)}</li>
      <li>Stops removed: ${typeof rem === "object" ? `small up to <b>${esc(rem.auto_up_to)}</b> per run and at most <b>${esc(rem.max_percent_of_run)}%</b> of the run, more is big` : word(rem)}</li>
      <li>New run: ${word(R.newRun)} \u{00B7} Run removed: ${word(R.runRemoved)} \u{00B7} Run left with no stops: ${word(R.runWithNoStops)}</li>
      <li>New stop with no map location: ${word(R.newStopsWithoutLocation)}</li>
      <li>Total stops across all runs dropping: ${typeof drop === "object" ? `big if more than <b>${esc(drop.review_if_over_percent)}%</b>` : word(drop)}</li></ul>`;
  }

  // ---------- read the site + database and work out the changes ----------
  let SITEDATA = null;
  async function analyze(verbose){
    const say = verbose ? log : () => {};
    if (verbose){ $("#rsLog").textContent = ""; $("#rsOut").innerHTML = ""; }
    say("Loading the routes on the site\u{2026}");
    let keysBuf, meta, runs, rulesBytes = null;
    if (TOKEN){
      const f = await ghRead(["keys.enc", "meta.json", "runs.enc", "sync-rules.json"]);
      if (!f["keys.enc"] || !f["meta.json"] || !f["runs.enc"]) throw new Error("The repo is missing keys.enc, meta.json or runs.enc.");
      const td = new TextDecoder(); keysBuf = f["keys.enc"]; meta = JSON.parse(td.decode(f["meta.json"])); runs = JSON.parse(td.decode(f["runs.enc"])); rulesBytes = f["sync-rules.json"];
    } else {
      const kr = await fetch(SITE + "keys.enc?" + Date.now(), {cache: "no-store"});
      keysBuf = kr.ok ? new Uint8Array(await kr.arrayBuffer()) : null;
      meta = await (await fetch(SITE + "meta.json?" + Date.now(), {cache: "no-store"})).json();
      runs = await (await fetch(SITE + "runs.enc?" + Date.now(), {cache: "no-store"})).json();
    }
    await loadRules(rulesBytes);
    const site = await C.openSite({keysBuf, meta, runs, pw: PW});

    say("Reading the list of SALT runs\u{2026}");
    const home = new DOMParser().parseFromString(await (await fetch("HomeBase.php", {credentials: "include", cache: "no-store"})).text(), "text/html");
    const sel = [...home.querySelectorAll("form")].find(f => f.querySelector("input[name=routeType][value=Salt]"));
    if (!sel){ const e = new Error("Couldn't find the SALT run list. Are you still logged in to the snow database?"); e.loggedOut = true; throw e; }
    const list = [...sel.querySelectorAll("select[name=routeNum] option")].filter(o => o.value !== "999999" && !/^_/.test(o.text.trim())).map(o => ({num: o.value, name: o.text.trim()}));
    if (!list.length) throw new Error("The snow database listed no SALT runs. Nothing was changed.");
    say(`Found ${list.length} runs.`);
    const dbRuns = [];
    for (const r of list){
      const html = await (await fetch("RoutePrint.php", {method: "POST", credentials: "include", headers: {"Content-Type": "application/x-www-form-urlencoded"},
        body: `routeType=Salt&routeNum=${encodeURIComponent(r.num)}&cmdSubmit=Master+List`})).text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      const rows = [...doc.querySelectorAll("table")].filter(t => t.rows[0] && t.rows[0].cells[0] && t.rows[0].cells[0].textContent.trim() === "#")
        .flatMap(t => [...t.rows].slice(1).map(tr => [...tr.cells].map(c => c.textContent.replace(/\s+/g, " ").trim()))).filter(c => c.length >= 10 && c[0]);
      const xml = new DOMParser().parseFromString(await (await fetch(`GMapgenxml.php?routeNum=${encodeURIComponent(r.num)}&routeType=Salt`, {credentials: "include"})).text(), "text/xml");
      dbRuns.push({num: r.num, name: r.name, stops: rows.map(C.rowToStop),
        markers: [...xml.getElementsByTagName("marker")].map(m => ({address: m.getAttribute("address"), lat: m.getAttribute("lat"), lng: m.getAttribute("lng")}))});
    }
    const res = await C.diff(site, dbRuns, {season: SEASON, log: say});
    res.big = C.classify(res, RULES);
    SITEDATA = site;
    return res;
  }

  async function publish(res, auto){
    if (!TOKEN) throw new Error("No GitHub token, so download the files instead.");
    const {files, newRun} = await C.buildFiles(res, SITEDATA, PW);
    const list = C.describe(res);
    await ghCommit(files, `${auto ? "Auto-sync" : "Sync"} salt routes from snow database: ${list.length} change(s)\n\n` + list.join("\n"));
    return {newRun};
  }
  async function download(res){
    const {files, newRun} = await C.buildFiles(res, SITEDATA, PW);
    files.forEach(([name, data], i) => setTimeout(() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], {type: typeof data === "string" ? "application/json" : "application/octet-stream"})); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 1000); }, i * 700));
    return {newRun};
  }

  // ---------- show changes ----------
  function showResult(res, fromAuto){
    const big = res.big || [];
    $("#rsOut").innerHTML = `<h3 style="margin:16px 0 6px">${res.any ? (big.length ? "Big changes found" : "Small changes found") : "\u{2713} Everything already matches the database"}${fromAuto ? ` <span style="font-weight:400;color:#6b7385;font-size:14px">(automatic check, ${clock(res.at)})</span>` : ""}</h3>
      ${big.length ? `<div style="background:#fce8e6;border:1px solid #f4c7c3;border-radius:10px;padding:8px 12px;margin:8px 0"><b>Big change, please check before publishing:</b><br>${big.map(esc).join("<br>")}</div>` : ""}
      ${res.changed.map(s => `<div style="border:1px solid #e3e6ec;border-radius:10px;padding:8px 12px;margin:6px 0"><b>${esc(s.name)}</b>${s.isNew ? " <span style='color:#188038'>(new run)</span>" : ""}
        ${s.added.length ? `<div style="color:#188038">\u{FF0B} ${s.added.length} added: ${s.added.map(esc).join(", ")}</div>` : ""}
        ${s.removed.length ? `<div style="color:#c5221f">\u{2212} ${s.removed.length} removed: ${s.removed.map(esc).join(", ")}</div>` : ""}
        ${s.reordered ? `<div>\u{2195} Stop order changed</div>` : ""}${s.noteCh ? `<div>\u{270E} ${s.noteCh} note${s.noteCh === 1 ? "" : "s"} updated</div>` : ""}</div>`).join("")}
      ${res.removedRuns.length ? `<div style="color:#c5221f;margin:6px 0">Runs no longer in the database: ${res.removedRuns.map(esc).join(", ")}</div>` : ""}
      ${res.flagged.length ? `<div style="background:#fef7e0;border:1px solid #f9e29c;border-radius:10px;padding:8px 12px;margin:10px 0"><b>Check these pins after publishing</b> (Admin \u{2192} Edit \u{2192} \u{1F4CD} Set on map):<br>${res.flagged.map(f => `${esc(f.run)}: ${esc(f.name)} ${f.none ? "<b>(no location found)</b>" : "(location guessed)"}`).join("<br>")}</div>` : ""}
      ${res.any ? (TOKEN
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

  // ---------- automatic checking (optional) ----------
  $("#rsAuto").onchange = () => {
    if (!$("#rsAuto").checked){ stopAuto(); setStatus("Automatic checking is off."); return; }
    if (!PW){ $("#rsAuto").checked = false; setStatus("Enter the admin password and click Start sync first."); $("#rsPw").focus(); return; }
    saveCfg(); schedule(); setStatus(`Automatic checking on. Next check ${clock(nextAt)}.` + ((cfg.mode === "publish" || cfg.mode === "publishall") && !TOKEN ? " (No GitHub token, so it will only tell you about changes.)" : ""));
  };
  function schedule(){
    clearTimeout(timer); nextAt = Date.now() + cfg.every * 60000;
    timer = setTimeout(tick, cfg.every * 60000);
    window.onbeforeunload = () => "Salt route auto-sync is running in this tab.";
    paintBadge();
  }
  function stopAuto(){ clearTimeout(timer); timer = null; window.onbeforeunload = null; $("#rsAuto").checked = false; paintBadge(); }
  async function tick(){
    if (busy){ schedule(); return; }
    busy = true; setStatus(`Checking\u{2026} (${clock(Date.now())})`);
    try {
      const res = await analyze(false);
      if (!res.any){ setStatus(`Last check ${clock(res.at)}: no changes. Next ${clock(Date.now() + cfg.every * 60000)}.`); }
      else if (TOKEN && (cfg.mode === "publishall" || (cfg.mode === "publish" && !res.big.length))){   // "publish all": big changes too
        const r = await publish(res, true);
        showResult(res, true);
        const pb = $("#rsPub"); if (pb){ pb.disabled = true; pb.textContent = "\u{2713} Published automatically"; }
        log(`\u{2713} Auto-published at ${clock(Date.now())}: ${C.describe(res).join("; ")}` + (r.newRun ? " New run: assign it to drivers." : ""));
        setStatus(`Auto-published ${clock(Date.now())}. Next check ${clock(Date.now() + cfg.every * 60000)}.`);
        if (res.flagged.length) flag(true);
      } else {
        showResult(res, true); flag(true);
        setStatus(`Changes found ${clock(res.at)}: ${res.big.length ? "big change, waiting for you" : "waiting for you to publish"}.`);
      }
    } catch(e){
      log("\u{26A0} Automatic check failed: " + e.message);
      if (e.loggedOut){ busy = false; stopAuto(); flag(true); setStatus("Stopped: logged out of the snow database. Log in, click the bookmark, and turn automatic checking back on."); return; }
      setStatus(`Last check failed (${clock(Date.now())}). Will try again.`);
    }
    busy = false;
    if (timer) schedule();
  }

  // Keep the snow database session alive between checks
  setInterval(() => { if (timer) fetch("HomeBase.php", {credentials: "include", cache: "no-store"}).catch(() => {}); }, 10 * 60000);
})();
