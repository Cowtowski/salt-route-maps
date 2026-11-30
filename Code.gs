/**
 * SALT Log — data feed for the dashboard
 * ---------------------------------------
 * A small, READ-ONLY web app that sends the SALT Completion Log to the
 * dashboard page as JSON.
 *
 * What it sends: the day tabs (e.g. "2026-11-29 (Sun)") and the run list
 * from the "Runs" tab.
 * What it NEVER sends: the "Info" tab (crew PINs and phone numbers) or any
 * other tab.
 *
 * It never writes to the log, so it can't interfere with the route app.
 * The only thing it stores is a cache of property addresses → map
 * coordinates (in this script's own Script Properties, not in the sheet).
 *
 * Setup: see README.md (create a NEW project at script.google.com, paste
 * this file plus Dashboard.html, Deploy → Web app).
 */

// ===== Settings ==========================================================
const SPREADSHEET_ID = '1Luuzm16ErVxOcQckcRbT6I2XlSdR4ieFEedhBmbSvHI';

// Only needed for the optional ?key= JSON feed (dashboard hosted elsewhere).
// The normal setup (dashboard served by this script) doesn't use it.
const ACCESS_KEY = 'CHANGE-ME-to-a-long-random-phrase';

const RUNS_TAB = 'Runs';
const DAY_TAB_PATTERN = /^\d{4}-\d{2}-\d{2}/; // "2026-11-29 (Sun)"
const TIME_ZONE = 'America/Toronto';
// ========================================================================

/**
 * Opening the web app URL shows the dashboard (Dashboard.html).
 * Adding ?key=... returns the raw data as JSON instead (only needed if you
 * ever host the dashboard somewhere else, e.g. the GitHub site).
 */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.key === undefined) {
    return HtmlService.createHtmlOutputFromFile('Dashboard')
      .setTitle('SALT Log')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  if (!ACCESS_KEY || ACCESS_KEY.indexOf('CHANGE-ME') === 0) {
    return json_({ error: 'Set ACCESS_KEY in the script before using ?key=.' });
  }
  if (p.key !== ACCESS_KEY) {
    return json_({ error: 'unauthorized' });
  }
  return json_(getData(p.day));
}

/** Called by the dashboard page (google.script.run.getData). */
function getData(requestedDay) {
  const p = { day: requestedDay };
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const dayTabs = ss.getSheets()
    .map(function (s) { return s.getName(); })
    .filter(function (n) { return DAY_TAB_PATTERN.test(n); })
    .sort()
    .reverse(); // newest first

  // Which day: the one asked for, else today's tab, else the newest tab.
  const todayPrefix = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
  let day = dayTabs.indexOf(p.day) >= 0 ? p.day : null;
  if (!day) day = dayTabs.filter(function (n) { return n.indexOf(todayPrefix) === 0; })[0] || dayTabs[0] || null;

  const out = {
    ok: true,
    updated: new Date().toISOString(),
    days: dayTabs,
    day: day,
    today: todayPrefix,
    runs: readRuns_(ss),
    entries: day ? readDay_(ss.getSheetByName(day)) : []
  };
  return out;
}

/** One log tab → list of entries, keyed by the column headers. */
function readDay_(sheet) {
  if (!sheet) return [];
  const values = sheet.getDataRange().getDisplayValues();
  if (values.length < 2) return [];

  const idx = headerIndex_(values[0]);
  const col = function (row, key) {
    const i = idx[key];
    return i === undefined ? '' : String(row[i] || '').trim();
  };
  const geo = {}; // per-request memo

  const entries = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (!row.join('').trim()) continue;
    const address = col(row, 'address');
    entries.push({
      row: r + 1,
      id: col(row, 'entryid'),
      driver: col(row, 'driver'),
      doneTime: col(row, 'donetime'),
      status: col(row, 'status'),
      run: col(row, 'run'),
      stop: col(row, 'stop'),
      property: col(row, 'property'),
      address: address,
      helpers: col(row, 'helpers'),
      truck: col(row, 'truck'),
      signIn: col(row, 'signin'),
      signOut: col(row, 'signout'),
      shiftStart: col(row, 'shiftstart'),
      shiftEnd: col(row, 'shiftend'),
      shiftLength: col(row, 'shiftlength'),
      serviceStart: col(row, 'servicestart'),
      serviceEnd: col(row, 'serviceend'),
      lat: num_(col(row, 'gpslat')),
      lng: num_(col(row, 'gpslng')),
      accuracy: num_(col(row, 'gpsaccuracym')),
      distance: num_(col(row, 'distancefrompropertym')),
      photo: col(row, 'photo'),
      workDone: col(row, 'workdone'),
      notDone: col(row, 'notdone'),
      materials: col(row, 'materials'),
      comments: col(row, 'comments'),
      propertyLocation: address ? (geo[address] || (geo[address] = geocode_(address))) : null
    });
  }
  return entries;
}

/** "Runs" tab → [{name, stops}] (column A = run name, column B = stop count). */
function readRuns_(ss) {
  const sheet = ss.getSheetByName(RUNS_TAB);
  if (!sheet) return [];
  return sheet.getDataRange().getDisplayValues()
    .filter(function (r) { return /^SALT\b/i.test(String(r[0] || '').trim()); })
    .map(function (r) { return { name: String(r[0]).trim(), stops: num_(r[1]) }; });
}

/** Header text → simple key: "📍 Shift start" → "shiftstart", "Stop #" → "stop". */
function headerIndex_(headers) {
  const idx = {};
  headers.forEach(function (h, i) {
    const key = String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (key && idx[key] === undefined) idx[key] = i;
  });
  return idx;
}

/** Address → {lat, lng}, cached forever in Script Properties. */
function geocode_(address) {
  const props = PropertiesService.getScriptProperties();
  const k = 'geo:' + address.toLowerCase();
  const cached = props.getProperty(k);
  if (cached) return cached === 'none' ? null : JSON.parse(cached);
  try {
    const res = Maps.newGeocoder().setRegion('ca').geocode(address);
    if (res.status === 'OK' && res.results && res.results.length) {
      const loc = res.results[0].geometry.location;
      const v = { lat: loc.lat, lng: loc.lng };
      props.setProperty(k, JSON.stringify(v));
      return v;
    }
    props.setProperty(k, 'none');
  } catch (err) {
    // Daily geocoding quota reached: try again on a later request.
  }
  return null;
}

function num_(v) {
  const n = parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? null : n;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Run this once from the editor to test (View → Logs). */
function testFeed() {
  const data = getData('');
  Logger.log('Day: %s · entries: %s · runs: %s', data.day, (data.entries || []).length, (data.runs || []).length);
  if (data.entries && data.entries[0]) Logger.log(JSON.stringify(data.entries[0], null, 2));
}
