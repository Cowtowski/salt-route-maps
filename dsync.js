// East-West Disposal: send dispatch's "All Sales Orders Today" to the app every minute.
// Run from the "⟳ Sync dispatch" bookmark on the dispatch page (lan.ewsblue.com/dispatch/Dispatch.php).
// It reads today's open sales orders, sends them to the office Google Sheet, and repeats every minute
// while this tab stays open. Drivers' phones pick up changes within about a minute.
(async function(){
  "use strict";
  const SITE = "https://cowtowski.github.io/salt-route-maps/";
  if (!/ewsblue\.com$/i.test(location.hostname)){ alert("Open the dispatch page (lan.ewsblue.com/dispatch/Dispatch.php) and log in, then click the bookmark again."); return; }
  if (window.__dSync){ window.__dSync.show(); return; }
  window.__dSync = {show(){}};

  let API = "";
  try { const m = await (await fetch(SITE + "meta.json?" + Date.now(), {cache: "no-store"})).json(); API = (m.config && m.config.logUrl) || ""; } catch(e){}
  if (!API){ delete window.__dSync; alert("Couldn't reach the East-West app site to find the Google Sheet. Check the internet connection and try again."); return; }

  const BTN = "font-size:15px;padding:9px 16px;border:0;border-radius:10px;font-weight:600;cursor:pointer";
  const INP = "box-sizing:border-box;font-size:15px;padding:9px 12px;border:1px solid #c9ced8;border-radius:10px";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const clock = t => new Date(t).toLocaleTimeString([], {hour: "numeric", minute: "2-digit", second: "2-digit"});
  const box = document.createElement("div"); box.id = "dSync";
  box.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(20,24,33,.55);display:flex;align-items:flex-start;justify-content:center;padding:30px 12px;overflow:auto;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1d2330";
  box.innerHTML = `<div style="background:#fff;border-radius:16px;max-width:620px;width:100%;padding:22px 22px 18px;box-shadow:0 12px 40px rgba(0,0,0,.3)">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0;font-size:21px">⟳ Sync dispatch → East-West Disposal</h2>
      <div><button id="dsMin" title="Minimize (keeps syncing)" style="border:0;background:none;font-size:22px;cursor:pointer">–</button><button id="dsX" title="Close (stops syncing)" style="border:0;background:none;font-size:24px;cursor:pointer">×</button></div></div>
    <p style="margin:6px 0 14px;color:#6b7385">Sends today's open sales orders to the East-West app every minute. In the app, the admin assigns drivers under East-West Disposal › 🚛 Assign drivers.</p>
    <form id="dsForm"><label style="font-weight:600">Admin password (the app's admin passcode)</label>
      <input id="dsPw" type="password" autocomplete="off" style="${INP};width:100%;margin:4px 0 12px">
      <button id="dsGo" style="${BTN};background:#1a73e8;color:#fff">Start syncing</button>
      <button id="dsStop" type="button" style="${BTN};background:#fce8e6;color:#c5221f;display:none">Stop</button></form>
    <div id="dsStatus" style="margin-top:12px;font-weight:600"></div>
    <div style="font-size:13px;color:#6b7385;margin-top:6px">Keep this tab open on the dispatch page and don't click around in it. Use – to hide this panel; × stops syncing. If the computer sleeps or the tab closes, syncing stops: click the bookmark again.</div>
    <div id="dsLog" style="font-size:13px;margin-top:10px;max-height:180px;overflow:auto;border-top:1px solid #e3e6ec;padding-top:6px"></div>
  </div>`;
  document.body.appendChild(box);
  const $ = s => box.querySelector(s);
  const badge = document.createElement("button");
  badge.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:2147483647;display:none;" + BTN + ";background:#e8710a;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.3)";
  document.body.appendChild(badge);
  const show = () => { box.style.display = "flex"; badge.style.display = "none"; };
  const hide = () => { box.style.display = "none"; badge.style.display = ""; paintBadge(); };
  window.__dSync = {show};
  badge.onclick = show;
  let PW = "", timer = null, busy = false, last = null;
  const setStatus = t => { $("#dsStatus").innerHTML = t; paintBadge(); };
  const log = t => { const d = document.createElement("div"); d.innerHTML = esc(clock(Date.now())) + " · " + t; $("#dsLog").prepend(d); while ($("#dsLog").children.length > 60) $("#dsLog").lastChild.remove(); };
  function paintBadge(){ badge.textContent = timer ? `⟳ Dispatch sync on${last ? " · " + clock(last) : ""}` : "⟳ Dispatch sync off"; }

  const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const txt = v => { const s = String(v == null ? "" : v); if (!/[<&]/.test(s)) return s.trim(); const d = new DOMParser().parseFromString("<b>" + s + "</b>", "text/html"); return (d.body.textContent || "").trim(); };
  async function readOrders(date){
    const url = "/dispatch/jsonGetSOGrid.php?q=1&SOOpen=Open&returnDate=" + date + "&nullDriver=false&showTracking=true&_search=false&rows=2000&page=1&sidx=Customer&sord=asc&totalrows=&filters=&nd=" + Date.now();
    const r = await fetch(url, {cache: "no-store", credentials: "same-origin"});
    const t = await r.text(), i = t.indexOf("{");
    let j = null; try { j = JSON.parse(t.slice(i)); } catch(e){}
    if (!j || !Array.isArray(j.rows)){ const e = new Error("Dispatch didn't send the order list. Are you still logged in?"); e.loggedOut = /login|password/i.test(t); throw e; }
    return j.rows.map(o => ({id: txt(o.TxnID) || txt(o.id), pin: txt(o.Pin), customer: txt(o.Customer), address: txt(o.Address), crossroads: txt(o.Crossroads),
      memo: txt(o.Memo), bin: txt(o.BinNum), days: txt(o.Days), lat: o.lat === "" || o.lat == null ? "" : +o.lat, lng: o.lng === "" || o.lng == null ? "" : +o.lng, driver: txt(o.Driver)}))
      .filter(o => o.id);
  }
  async function send(body){
    const r = await fetch(API, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body)});
    return r.json();
  }
  async function tick(){
    if (busy) return; busy = true;
    try {
      const date = today(), orders = await readOrders(date);
      const j = await send({action: "disposal.push", admin: PW, date, orders});
      if (!j || !j.ok){
        if (j && j.error === "not admin"){ stop(); setStatus("<span style='color:#c5221f'>Wrong admin password. Syncing stopped.</span>"); return; }
        throw new Error((j && j.error) || "The Google Sheet didn't answer");
      }
      last = Date.now();
      const what = [j.added && j.added + " new", j.changed && j.changed + " changed", j.removed && j.removed + " closed or cancelled"].filter(Boolean).join(", ");
      setStatus(`✓ Synced ${clock(last)} · ${j.count} orders today${j.check ? ` · <span style="color:#b06000">${j.check} to check in the app</span>` : ""}. Next in 1 minute.`);
      if (what) log(what + (j.check ? ` · ${j.check} to check` : ""));
    } catch(e){
      log("⚠ " + esc(e.message));
      if (e.loggedOut){ stop(); setStatus("<span style='color:#c5221f'>Stopped: logged out of dispatch. Log in, then click the bookmark again.</span>"); show(); }
      else setStatus(`<span style="color:#c5221f">Last try failed (${clock(Date.now())}). Trying again in a minute.</span>`);
    } finally { busy = false; }
  }
  function start(){
    clearInterval(timer); timer = setInterval(tick, 60000);
    window.onbeforeunload = () => "Dispatch sync is running in this tab.";
    $("#dsGo").style.display = "none"; $("#dsStop").style.display = ""; $("#dsPw").disabled = true; tick();
  }
  function stop(){
    clearInterval(timer); timer = null; window.onbeforeunload = null;
    $("#dsGo").style.display = ""; $("#dsStop").style.display = "none"; $("#dsPw").disabled = false; paintBadge();
  }
  $("#dsForm").onsubmit = e => { e.preventDefault(); PW = $("#dsPw").value.trim(); if (!PW) return $("#dsPw").focus(); setStatus("Starting…"); start(); };
  $("#dsStop").onclick = () => { stop(); setStatus("Syncing stopped."); };
  $("#dsMin").onclick = hide;
  $("#dsX").onclick = () => { if (timer && !confirm("Stop syncing dispatch orders to the app?")) return; stop(); box.remove(); badge.remove(); delete window.__dSync; };
  $("#dsPw").focus();
})();
