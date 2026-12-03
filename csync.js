// East-West Commercial: send the commercial routes (Monday–Friday and MP Monday–Saturday) to the app.
// Run from the "⟳ Sync commercial" bookmark on the commercial database (east-westservices.com/dba/commercial/HomeBase.php).
// It reads each route's stops (address, customer, notes, service days, map location) and sends them to the office
// Google Sheet. Tick "Keep checking" to repeat every 30 minutes while this tab stays open.
(async function(){
  "use strict";
  const SITE = "https://cowtowski.github.io/salt-route-maps/";
  if (!/east-westservices\.com$/i.test(location.hostname) || !/\/dba\/commercial\//i.test(location.pathname)){
    alert("Open the commercial database (east-westservices.com/dba/commercial/HomeBase.php) and log in, then click the bookmark again."); return; }
  if (window.__cSync){ window.__cSync.show(); return; }
  window.__cSync = {show(){}};

  let API = "";
  try { const m = await (await fetch(SITE + "meta.json?" + Date.now(), {cache: "no-store"})).json(); API = (m.config && m.config.logUrl) || ""; } catch(e){}
  if (!API){ delete window.__cSync; alert("Couldn't reach the East-West app site to find the Google Sheet. Check the internet connection and try again."); return; }

  const BTN = "font-size:15px;padding:9px 16px;border:0;border-radius:10px;font-weight:600;cursor:pointer";
  const INP = "box-sizing:border-box;font-size:15px;padding:9px 12px;border:1px solid #c9ced8;border-radius:10px";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const clock = t => new Date(t).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
  const box = document.createElement("div"); box.id = "cSync";
  box.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(20,24,33,.55);display:flex;align-items:flex-start;justify-content:center;padding:30px 12px;overflow:auto;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#202124";
  box.innerHTML = `<div style="background:#fff;border-radius:16px;max-width:620px;width:100%;padding:22px 22px 18px;box-shadow:0 12px 40px rgba(0,0,0,.3)">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0;font-size:21px">⟳ Sync commercial → East-West Commercial</h2>
      <div><button id="csMin" title="Minimize (keeps checking)" style="border:0;background:none;font-size:22px;cursor:pointer">–</button><button id="csX" title="Close" style="border:0;background:none;font-size:22px;cursor:pointer">×</button></div></div>
    <p style="margin:6px 0 14px;color:#6b7385">Sends <b>M-F</b> (what the View/Print Run Sheets calendar says is due each day, for the next 7 days) and the <b>MP M-S</b> routes (MP Monday–MP Saturday) to the East-West app. In the app, the admin gives M-F and MP M-S each to a driver under East-West Commercial › 🚚 Assign routes.</p>
    <form id="csForm"><label style="font-weight:600">Admin password (the app's admin passcode)</label>
      <input id="csPw" type="password" autocomplete="off" style="${INP};width:100%;margin:4px 0 10px">
      <label style="display:flex;gap:8px;align-items:center;margin:0 0 12px"><input type="checkbox" id="csKeep" checked> Keep checking every 30 minutes while this tab is open</label>
      <button id="csGo" style="${BTN};background:#1a73e8;color:#fff">Sync now</button>
      <button id="csStop" type="button" style="${BTN};background:#fce8e6;color:#c5221f;display:none">Stop checking</button></form>
    <div id="csStatus" style="margin-top:12px;font-weight:600"></div>
    <div id="csLog" style="font-size:13px;margin-top:10px;max-height:180px;overflow:auto;border-top:1px solid #e3e6ec;padding-top:6px"></div>
  </div>`;
  document.body.appendChild(box);
  const $ = s => box.querySelector(s);
  const badge = document.createElement("button");
  badge.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:2147483647;display:none;" + BTN + ";background:#188038;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.3)";
  document.body.appendChild(badge);
  const show = () => { box.style.display = "flex"; badge.style.display = "none"; };
  const hide = () => { box.style.display = "none"; badge.style.display = ""; paintBadge(); };
  window.__cSync = {show};
  badge.onclick = show;
  let PW = "", timer = null, busy = false, last = null;
  const setStatus = t => { $("#csStatus").innerHTML = t; paintBadge(); };
  const log = t => { const d = document.createElement("div"); d.innerHTML = esc(clock(Date.now())) + " · " + t; $("#csLog").prepend(d); while ($("#csLog").children.length > 60) $("#csLog").lastChild.remove(); };
  function paintBadge(){ badge.textContent = timer ? `⟳ Commercial sync on${last ? " · " + clock(last) : ""}` : "⟳ Commercial sync"; }

  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const groupOf = name => /^(Monday|Tuesday|Wednesday|Thursday|Friday)$/i.test(name) ? "M-F" : /^MP (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)$/i.test(name) ? "MP M-S" : "";
  async function readRoutes(){
    const home = new DOMParser().parseFromString(await (await fetch("HomeBase.php", {credentials: "include", cache: "no-store"})).text(), "text/html");
    const sel = home.querySelector("select[name=routeNum]");
    if (!sel){ const e = new Error("Couldn't find the route list. Are you still logged in to the commercial database?"); e.loggedOut = true; throw e; }
    const list = [...sel.options].map(o => ({num: o.value, name: o.text.trim()})).filter(o => groupOf(o.name));
    if (!list.length) throw new Error("No Monday–Friday or MP routes were listed. Nothing was sent.");
    const routes = [];
    for (const r of list){
      const xt = await (await fetch(`GMapgenxml.php?routeNum=${encodeURIComponent(r.num)}&routeType=Garbage`, {credentials: "include", cache: "no-store"})).text();
      const x = new DOMParser().parseFromString(xt, "text/xml");
      const stops = [...x.getElementsByTagName("location")].map(l => ({order: l.getAttribute("order") || "", address: (l.getAttribute("address") || "").trim(),
        customer: (l.getAttribute("customer") || "").trim(), notes: (l.getAttribute("notes") || "").trim(), days: (l.getAttribute("servicedays") || "").trim(),
        lat: +l.getAttribute("lat") || "", lng: +l.getAttribute("lng") || ""})).filter(s => s.address)
        .sort((a, b) => (+a.order || 999) - (+b.order || 999));
      routes.push({num: r.num, name: r.name, group: groupOf(r.name), stops});
    }
    const day = n => DAYS.indexOf(n.replace(/^MP /, ""));
    return routes.sort((a, b) => (a.group === b.group ? 0 : a.group === "M-F" ? -1 : 1) || day(a.name) - day(b.name));
  }
  // M-F by date: the "View/Print Run Sheets" calendar lists only the properties due that day (weekly, every-2-weeks, monthly…)
  const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const norm = a => String(a || "").toLowerCase().replace(/\bunit\b/g, "").replace(/[^a-z0-9]/g, "");
  async function readRunSheet(date, lookup){
    const html = await (await fetch("VPRoutes.php", {method: "POST", credentials: "include", cache: "no-store", headers: {"Content-Type": "application/x-www-form-urlencoded"},
      body: "routeType=Garbage&routeDesc=Rear+Packer&cmdSubmit=Run+Sheets&dateRoute=" + date})).text();
    const doc = new DOMParser().parseFromString(html, "text/html"), stops = [];
    const cellTxt = c => (c ? c.textContent : "").replace(/\s+/g, " ").trim();
    doc.querySelectorAll("table").forEach(t => {
      const rows = [...t.rows];
      rows.forEach((tr, i) => {
        const c = [...tr.cells]; if (c.length < 8 || !/^\d+$/.test(cellTxt(c[0]))) return;
        const address = cellTxt(c[1]); if (!address) return;
        const nx = rows[i + 1] ? [...rows[i + 1].cells].map(cellTxt) : [];
        const notes = (nx.find(x => /^Notes:/i.test(x)) || "").replace(/^Notes:\s*/i, "").trim();
        const cross = (nx.find(x => /^Crossroads:/i.test(x)) || "").replace(/^Crossroads:\s*/i, "").trim();
        const sign = /^yes$/i.test(cellTxt(c[7]));
        const m = lookup[norm(address)] || {};
        stops.push({order: cellTxt(c[0]), address, customer: m.customer || "", days: m.days || "",
          notes: [notes, cross && "Crossroads: " + cross, sign && "Sign & Slip required"].filter(Boolean).join("; "),
          lat: m.lat || "", lng: m.lng || ""});
      });
    });
    return stops;
  }
  async function send(body){
    const r = await fetch(API, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body)});
    return r.json();
  }
  async function tick(){
    if (busy) return; busy = true;
    try {
      setStatus("Reading the routes…");
      const all = await readRoutes(), lookup = {};
      all.filter(r => r.group === "M-F").forEach(r => r.stops.forEach(st => { lookup[norm(st.address)] ||= st; }));
      const routes = all.filter(r => r.group !== "M-F"), days = {};
      setStatus("Reading the run-sheet calendar…");
      for (let k = 0; k < 7; k++){ const d = new Date(); d.setDate(d.getDate() + k); if (d.getDay() === 0 || d.getDay() === 6) continue;
        days[ymd(d)] = await readRunSheet(ymd(d), lookup); }
      const j = await send({action: "commercial.push", admin: PW, routes, days});
      if (!j || !j.ok){
        if (j && j.error === "not admin"){ stop(); setStatus("<span style='color:#c5221f'>Wrong admin password. Nothing was sent.</span>"); return; }
        throw new Error((j && j.error) || "The Google Sheet didn't answer");
      }
      last = Date.now();
      const t0 = days[ymd(new Date())];
      setStatus(`✓ Synced ${clock(last)} · M-F today: ${t0 ? t0.length + " stops due" : "none (weekend)"} · MP M-S: ${routes.length} routes${timer ? ". Next check in 30 minutes." : "."}`);
      log("M-F by date: " + Object.keys(days).map(k => k.slice(5) + " " + days[k].length).join(" · ") + " | " + routes.map(r => esc(r.name) + " " + r.stops.length).join(" · "));
    } catch(e){
      log("⚠ " + esc(e.message));
      if (e.loggedOut){ stop(); setStatus("<span style='color:#c5221f'>Stopped: logged out of the commercial database. Log in, then click the bookmark again.</span>"); show(); }
      else setStatus(`<span style="color:#c5221f">Sync failed (${clock(Date.now())}): ${esc(e.message)}</span>`);
    } finally { busy = false; }
  }
  function start(){
    if ($("#csKeep").checked){ clearInterval(timer); timer = setInterval(tick, 30 * 60000); window.onbeforeunload = () => "Commercial sync is running in this tab.";
      $("#csStop").style.display = ""; }
    tick();
  }
  function stop(){
    clearInterval(timer); timer = null; window.onbeforeunload = null;
    $("#csStop").style.display = "none"; paintBadge();
  }
  $("#csForm").onsubmit = e => { e.preventDefault(); PW = $("#csPw").value.trim(); if (!PW) return $("#csPw").focus(); start(); };
  $("#csStop").onclick = () => { stop(); setStatus("Automatic checking stopped."); };
  $("#csMin").onclick = hide;
  $("#csX").onclick = () => { if (timer && !confirm("Stop checking the commercial routes?")) return; stop(); box.remove(); badge.remove(); delete window.__cSync; };
  $("#csPw").focus();
})();
