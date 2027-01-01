// Big Board: one small server. It hosts the page and fetches every feed,
// so the page only ever talks to this program. No dependencies; needs Node 18 or newer.
// Run:  node server.js      then open http://localhost:8787
// Run with sample data (no internet needed):  DEMO=1 node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

// ---------- settings ----------
// config.json holds the defaults. Your own settings go in data/config.json (never touched by updates), or, when
// running as a Home Assistant add-on, on the add-on's Configuration tab (read from /data/options.json).
const ADDON = fs.existsSync('/data/options.json');
const DATA = process.env.BIGBOARD_DATA || (ADDON ? '/config' : path.join(__dirname, 'data'));
try { fs.mkdirSync(DATA, { recursive: true }); } catch (e) { /* read-only is handled where files are written */ }
const CFG = {};
const merge = (base, over) => { for (const [k, v] of Object.entries(over)) { if (v === undefined) continue; if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) merge(base[k], v); else base[k] = v; } return base; };
// Home Assistant add-on options, named the way they appear on the Configuration tab. Blank means "not set".
// Screen names as they appear in settings, and the page's own ids for them.
const SCREEN_KEY = { home: 'home', planes: 'planes', metars: 'cats', delays: 'delays', space: 'space', radar: 'radar', tides: 'tides', today: 'today', month: 'wx', 'water + wind': 'wx2', water_wind: 'wx2', wind: 'wx2', water: 'lake', lake: 'lake', snow: 'snow', snow_watch: 'snow2', live: 'splive', overview: 'spover', watchlist: 'spwatch', season: 'spteam', game: 'spgame', sports: 'sports' };
function fromOptions(o) {
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined), num = (v) => (typeof v === 'number' && isFinite(v) ? v : undefined);
  const list = (v, f) => { const r = (Array.isArray(v) ? v : []).map(f).filter(Boolean); return r.length ? r : undefined; };
  const up = (v) => (str(v) ? str(v).toUpperCase() : undefined);
  return {
    home: { name: str(o.home_name), lat: num(o.latitude), lon: num(o.longitude), station: up(o.airport) },
    rotateSeconds: num(o.rotate_seconds), metarMap: str(o.metar_map),
    screenSeconds: (() => { const r = {}; for (const x of Array.isArray(o.screen_times) ? o.screen_times : []) if (x && str(x.screen) && isFinite(x.seconds)) r[SCREEN_KEY[x.screen.trim().toLowerCase()] || x.screen.trim().toLowerCase()] = x.seconds; return Object.keys(r).length ? r : undefined; })(),
    weatherlink: { apiKey: str(o.weatherlink_api_key), apiSecret: str(o.weatherlink_api_secret), stationId: str(o.weatherlink_station_id) },
    climateStation: up(o.climate_station),
    adsb: { url: str(o.adsb_receiver_url), ringMiles: num(o.ring_miles), alertSeconds: num(o.alert_seconds), networks: o.adsb_public_networks === false ? [] : undefined },
    tideStations: list(o.tide_stations, (x) => str(String(x))),
    currentStations: list(o.current_stations, (x) => str(String(x))),
    calendars: list(o.calendars, (x) => str(String(x))),
    homeTideStation: str(o.home_tide_station),
    lake: str(o.lake_gauge) ? { name: str(o.lake_name) || up(o.lake_gauge), gauge: up(o.lake_gauge), nearName: str(o.lake_near_name), nearGauge: up(o.lake_near_gauge) } : undefined,
    sportsFeed: str(o.sports_calendar_rss), sportsTeamName: str(o.sports_team_name), sportsShortName: str(o.sports_short_name),
    sportsTeamId: str(o.sports_espn_team_id), sportsHomeCity: str(o.sports_home_city), sportsColor: str(o.sports_color),
    sportsFollow: list(o.sports_follow, (x) => (str(String(x)) ? { name: str(String(x)) } : null)),
    elsewhere: list(o.elsewhere, (x) => (x && str(x.name) && isFinite(x.latitude) && isFinite(x.longitude) ? { name: x.name, lat: x.latitude, lon: x.longitude } : null)),
    worldClock: list(o.world_clock, (x) => (x && str(x.name) && str(x.timezone) ? { name: x.name, tz: x.timezone } : null)),
  };
}
// Settings are layered, later ones winning: config.json, data/config.json, the add-on's Configuration tab, then
// whatever was changed on Big Board's own settings page (settings.json in the data folder).
const MINE = path.join(DATA, 'settings.json');
const readMine = () => { try { return JSON.parse(fs.readFileSync(MINE, 'utf8')); } catch (e) { return {}; } };
const WHOLE = ['screenSeconds', 'lake']; // replaced as a unit rather than merged, so a removed entry stays removed
// Coordinates typed by hand go wrong in two common ways: the minus sign on the longitude gets lost, or the pair is swapped.
// Every place here is in the United States, so both can be put right. Four decimals (about 35 feet) is all the Weather Service takes.
function fixPlace(p) {
  let lat = +p.lat, lon = +p.lon;
  if (Math.abs(lat) > 72 && Math.abs(lat) <= 180 && lon > 17 && lon < 72) [lat, lon] = [lon, lat];
  if (lat > 17 && lat < 72 && lon > 60 && lon < 140) lon = -lon;
  return { ...p, lat: +lat.toFixed(4), lon: +lon.toFixed(4) };
}
// The Configuration tab's values, with a copy kept in the data folder. Home Assistant drops an option for good once an
// update no longer lists it, so the copy is what lets the tab be emptied later without losing what was typed there.
const TAB = path.join(DATA, 'configuration-tab.json');
function tabOptions() {
  let now = null, kept = null;
  try { now = JSON.parse(fs.readFileSync('/data/options.json', 'utf8')); } catch (e) { console.log('Add-on options could not be read: ' + e.message); }
  try { kept = JSON.parse(fs.readFileSync(TAB, 'utf8')); } catch (e) { /* none kept yet */ }
  if (!now || !Object.keys(now).length) return kept || {};
  if (JSON.stringify(now) !== JSON.stringify(kept)) try { fs.writeFileSync(TAB + '.tmp', JSON.stringify(now, null, 2), { mode: 0o600 }); fs.renameSync(TAB + '.tmp', TAB); } catch (e) { console.log('The Configuration tab could not be copied: ' + e.message); }
  console.log('Using the add-on options from Home Assistant');
  return now;
}
// How the board looks: the theme, and whether the Christmas one has its lights and snow. Until a theme is saved on the
// settings page, name is null and each screen keeps the one it was given with the T key or ?theme=.
const THEMES = { dark: 'Navy', sectional: 'Sectional', almanac: 'Almanac', eink: 'E-ink', splitflap: 'Split-flap', christmas: 'Christmas' };
const themeCfg = () => { const t = CFG.theme || {}; return { name: Object.hasOwn(THEMES, t.name || '') ? t.name : null, lights: t.lights !== false, snow: t.snow !== false }; };
const CHANNELS = { main: 'Main', weather: 'Weather', sports: 'Sports' };
const startChannel = () => (Object.hasOwn(CHANNELS, CFG.startChannel || '') ? CFG.startChannel : 'main');
function loadSettings() {
  const c = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8')), own = path.join(DATA, 'config.json');
  if (fs.existsSync(own)) { try { const o = JSON.parse(fs.readFileSync(own, 'utf8')); merge(c, o); console.log(`Using your settings from ${own}: ` + Object.keys(o).join(', ')); } catch (e) { console.log(`${own} could not be read, so it was ignored: ` + e.message); } }
  if (ADDON) merge(c, fromOptions(tabOptions()));
  const m = readMine(); merge(c, m); for (const k of WHOLE) if (k in m) c[k] = m[k];
  if (Object.keys(m).length) console.log('Using changes from the settings page: ' + Object.keys(m).join(', '));
  // the plane map must be big enough to show the ring
  if (c.adsb.ringMiles * 1.5 > c.adsb.mapMiles) c.adsb.mapMiles = +(c.adsb.ringMiles * 1.613).toFixed(2);
  if (Array.isArray(c.elsewhere)) c.elsewhere = c.elsewhere.map(fixPlace);
  for (const k of Object.keys(CFG)) delete CFG[k];
  Object.assign(CFG, c);
}
loadSettings();
const wlOn = () => !!(CFG.weatherlink && CFG.weatherlink.apiKey && CFG.weatherlink.apiSecret);
// ESPN paths for live scores, found from the sport's name so nobody has to look them up.
const ESPN = { football: 'football/college-football', "men's basketball": 'basketball/mens-college-basketball', "women's basketball": 'basketball/womens-college-basketball', baseball: 'baseball/college-baseball', softball: 'baseball/college-softball', "men's soccer": 'soccer/usa.ncaa.m.1', "women's soccer": 'soccer/usa.ncaa.w.1', volleyball: 'volleyball/womens-college-volleyball', "women's volleyball": 'volleyball/womens-college-volleyball' };
const DEMO = process.env.DEMO === '1';
const UA = { 'User-Agent': 'big-board/0.1 (home info display)', Accept: 'application/json' };
const PUB = path.join(__dirname, 'public');
const US = { w: -125, e: -66.5, s: 24.5, n: 49.5 };

// ---------- small helpers ----------
const cache = new Map(), asking = new Map();
async function cached(key, ttlSec, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttlSec * 1000) return hit.v;
  // screens that ask while a read is under way share its answer, so several screens cost a source no more than one
  let read = asking.get(key);
  if (!read) {
    read = Promise.resolve().then(fn).then(
      (v) => { if (asking.get(key) === read) { asking.delete(key); cache.set(key, { t: Date.now(), v }); } return v; }, // not kept if the settings changed meanwhile
      (err) => { if (asking.get(key) === read) asking.delete(key); throw err; });
    asking.set(key, read);
  }
  try {
    return await read;
  } catch (err) {
    if (hit) return hit.v; // serve stale data rather than nothing
    throw err;
  }
}
async function getJson(url, headers, ms = 20000) {
  const r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw Object.assign(new Error(`${r.status} from ${new URL(url).host}`), { status: r.status });
  return r.json();
}
async function getBuf(url, ms = 30000) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return { buf: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') || 'application/octet-stream' };
}
const cToF = (c) => (c == null ? null : Math.round(c * 9 / 5 + 32));
const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
function milesAndBearing(lat1, lon1, lat2, lon2) {
  const R = 3958.8, toR = Math.PI / 180;
  const dLat = (lat2 - lat1) * toR, dLon = (lon2 - lon1) * toR;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(dLon / 2) ** 2;
  const y = Math.sin(dLon) * Math.cos(lat2 * toR);
  const x = Math.cos(lat1 * toR) * Math.sin(lat2 * toR) - Math.sin(lat1 * toR) * Math.cos(lat2 * toR) * Math.cos(dLon);
  return { miles: 2 * R * Math.asin(Math.sqrt(a)), bearing: (Math.atan2(y, x) / toR + 360) % 360 };
}

// ---------- feeds ----------
const wlCall = (p, extra = '') => getJson(`https://api.weatherlink.com/v2/${p}?api-key=${encodeURIComponent(CFG.weatherlink.apiKey)}${extra}`, { 'X-Api-Secret': CFG.weatherlink.apiSecret });
async function wlStationId() {
  if (CFG.weatherlink.stationId) return CFG.weatherlink.stationId;
  const list = await cached('wl:stations', 86400, () => wlCall('stations'));
  if (!list.stations || !list.stations.length) throw new Error('no stations on that WeatherLink account');
  return list.stations[0].station_id;
}

// ---------- a month of station history, one record per day ----------
// First choice: WeatherLink's archive (needs a Pro or Pro+ plan). If the archive is refused, the
// board builds the history itself from the live readings it already polls, so it fills in from today.
const WXH = path.join(DATA, 'weather-days.json');
// Davis works out the rain rate from the time between two tips of the bucket, 0.01 inch each. A knock, or frost sliding
// off, can tip it twice within half a second and read as 80 inches an hour, so a rate above this is not counted.
const RATE_MAX = 30; // inches an hour, the most the gauge is rated for
const rainRate = (v) => (num(v) != null && v <= RATE_MAX ? v : null);
function loadWx() {
  let h; try { h = JSON.parse(fs.readFileSync(WXH, 'utf8')); } catch (e) { return {}; }
  // a rate like that saved by an earlier version is cleared, and the day is read again if it is one of the last 30
  for (const d of Object.values(h)) if (d && d.rate > RATE_MAX) { d.rate = null; delete d.done; }
  return h;
}
function saveWx(h) { try { fs.mkdirSync(path.dirname(WXH), { recursive: true }); fs.writeFileSync(WXH, JSON.stringify(h)); } catch (e) { /* optional */ } }
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
// The Davis archive does not carry evaporation, so each finished day gets an estimate from the
// standard FAO-56 reference formula, using that day's temperature, humidity, wind and sunshine.
function etInches(day, dateKey) {
  if ([day.tHi, day.tLo, day.humHi, day.humLo, day.windMean, day.solarKwh].some((v) => v == null)) return null;
  const tMax = (day.tHi - 32) / 1.8, tMin = (day.tLo - 32) / 1.8, tMean = (tMax + tMin) / 2, e0 = (t) => 0.6108 * Math.exp(17.27 * t / (t + 237.3));
  const es = (e0(tMax) + e0(tMin)) / 2, ea = (e0(tMin) * day.humHi + e0(tMax) * day.humLo) / 200, delta = 4098 * e0(tMean) / (tMean + 237.3) ** 2, gamma = 0.0674;
  const dt = new Date(dateKey + 'T12:00'), J = Math.floor((dt - new Date(dt.getFullYear(), 0, 0)) / 86400000), phi = CFG.home.lat * Math.PI / 180;
  const dr = 1 + 0.033 * Math.cos(2 * Math.PI * J / 365), dec = 0.409 * Math.sin(2 * Math.PI * J / 365 - 1.39), ws = Math.acos(-Math.tan(phi) * Math.tan(dec));
  const Ra = 24 * 60 / Math.PI * 0.082 * dr * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws)), Rso = 0.75 * Ra, Rs = day.solarKwh * 3.6;
  const Rnl = 4.903e-9 * ((tMax + 273.16) ** 4 + (tMin + 273.16) ** 4) / 2 * (0.34 - 0.14 * Math.sqrt(ea)) * (1.35 * Math.min(1, Rs / Rso) - 0.35), Rn = 0.77 * Rs - Rnl, u2 = day.windMean * 0.44704;
  const mm = (0.408 * delta * Rn + gamma * 900 / (tMean + 273) * u2 * (es - ea)) / (delta + gamma * (1 + 0.34 * u2));
  return mm > 0 ? +(mm / 25.4).toFixed(3) : 0;
}
function dayFromArchive(recs) {
  const d = { tHi: null, tLo: null, rain: 0, gust: null, windAvg: null, barSum: 0, barN: 0, barHi: null, barLo: null, solarPeak: null, solarWh: 0, n: 0, humHi: null, humLo: null, windSum: 0, windN: 0, rate: null, dewHi: null, dewLo: null, dirs: new Array(16).fill(0) };
  const up = (k, v) => { if (v != null && (d[k] == null || v > d[k])) d[k] = v; }, down = (k, v) => { if (v != null && (d[k] == null || v < d[k])) d[k] = v; };
  for (const r of recs) {
    d.n++;
    up('tHi', num(r.temp_hi) ?? num(r.temp_last) ?? num(r.temp_avg)); down('tLo', num(r.temp_lo) ?? num(r.temp_last) ?? num(r.temp_avg));
    d.rain += num(r.rainfall_in) ?? 0;
    up('gust', num(r.wind_speed_hi)); up('windAvg', num(r.wind_speed_avg));
    const bar = num(r.bar_sea_level); if (bar != null) { d.barSum += bar; d.barN++; }
    up('barHi', num(r.bar_hi) ?? bar); down('barLo', num(r.bar_lo) ?? bar);
    up('solarPeak', num(r.solar_rad_hi) ?? num(r.solar_rad_avg));
    if (num(r.solar_rad_avg) != null) d.solarWh += r.solar_rad_avg * (num(r.arch_int) ?? 900) / 3600; // W/m2 over the interval
    up('humHi', num(r.hum_hi) ?? num(r.hum_last)); down('humLo', num(r.hum_lo) ?? num(r.hum_last));
    if (num(r.wind_speed_avg) != null) { d.windSum += r.wind_speed_avg; d.windN++; }
    up('rate', rainRate(r.rain_rate_hi_in));
    up('dewHi', num(r.dew_point_hi) ?? num(r.dew_point_last)); down('dewLo', num(r.dew_point_lo) ?? num(r.dew_point_last));
    const dir = num(r.wind_dir_of_prevail) ?? num(r.wind_dir_of_avg), spd = num(r.wind_speed_avg);
    if (dir != null && spd > 0) d.dirs[Math.round(dir / 22.5) % 16] += spd;
  }
  return d.n ? { tHi: d.tHi, tLo: d.tLo, rain: +d.rain.toFixed(2), gust: d.gust, windAvg: d.windAvg, bar: d.barN ? +(d.barSum / d.barN).toFixed(3) : null, barHi: d.barHi, barLo: d.barLo, solarPeak: d.solarPeak, solarKwh: +(d.solarWh / 1000).toFixed(2), humHi: d.humHi, humLo: d.humLo, windMean: d.windN ? +(d.windSum / d.windN).toFixed(2) : null, rate: d.rate, dewHi: d.dewHi, dewLo: d.dewLo, dirs: d.dirs.map((x) => Math.round(x)), src: 'archive', v: 3 } : null;
}
let lastLive = 0;
const TODAYF = path.join(DATA, 'weather-today.json');
let TODAY = (() => { try { return JSON.parse(fs.readFileSync(TODAYF, 'utf8')); } catch (e) { return { date: '', pts: [], src: 'collected' }; } })();
const YESTF = path.join(DATA, 'weather-yesterday.json');
let YEST = (() => { try { return JSON.parse(fs.readFileSync(YESTF, 'utf8')); } catch (e) { return { date: '', pts: [] }; } })();
const saveYest = () => { try { fs.mkdirSync(path.dirname(YESTF), { recursive: true }); fs.writeFileSync(YESTF, JSON.stringify(YEST)); } catch (e) { /* optional */ } };
const yesterdayKey = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return localDay(new Date(d.getTime() - 43200000)); };
const midway = (lo, hi) => (lo != null && hi != null ? +((lo + hi) / 2).toFixed(1) : null);
// One day's archive records as chart points, with rain as a running total.
// A record's closing dew point is sometimes blank while its high and low are there; halfway between them stands in.
function ptsFrom(recs) { let run = 0; return recs.map((r) => { run += num(r.rainfall_in) ?? 0; return { t: r.ts * 1000, temp: num(r.temp_last) ?? num(r.temp_avg), dew: num(r.dew_point_last) ?? midway(num(r.dew_point_lo), num(r.dew_point_hi)), wind: num(r.wind_speed_avg), gust: num(r.wind_speed_hi), solar: num(r.solar_rad_avg), rain: +run.toFixed(2), bar: num(r.bar_sea_level) }; }); }
function pushToday(p, src) {
  const key = localDay(new Date());
  if (TODAY.date !== key) { if (TODAY.date === yesterdayKey() && TODAY.pts.length) { YEST = TODAY; saveYest(); } TODAY = { date: key, pts: [], src }; }
  TODAY.pts.push(p);
  try { fs.mkdirSync(path.dirname(TODAYF), { recursive: true }); fs.writeFileSync(TODAYF, JSON.stringify(TODAY)); } catch (e) { /* optional */ }
}
function logLive(v) { // builds today's record from live readings; only used when the archive is not available
  const h = loadWx(), key = localDay(new Date()), now = Date.now();
  if (h._archive === 'ok') return; // the archive is doing this job
  if (now - lastLive < 110000) return; // a point every two minutes is plenty for the day's chart
  pushToday({ t: now, temp: v.temp, dew: v.dew, wind: v.windAvg ?? v.windMph, gust: v.gustMph, solar: v.solar, rain: v.rainToday, bar: v.pressureIn }, 'collected');
  const d = h[key] || { tHi: null, tLo: null, rain: 0, gust: null, windAvg: null, barSum: 0, barN: 0, barHi: null, barLo: null, solarPeak: null, solarWh: 0, et: null, rate: null, dewHi: null, dewLo: null, dirs: new Array(16).fill(0), src: 'collected' };
  if (!d.dirs) d.dirs = new Array(16).fill(0);
  const up = (k, x) => { if (x != null && (d[k] == null || x > d[k])) d[k] = x; }, down = (k, x) => { if (x != null && (d[k] == null || x < d[k])) d[k] = x; };
  up('tHi', v.temp); down('tLo', v.temp); if (v.rainToday != null) d.rain = v.rainToday;
  up('gust', v.gustMph); up('windAvg', v.windAvg ?? v.windMph);
  if (v.pressureIn != null) { d.barSum += v.pressureIn; d.barN++; d.bar = +(d.barSum / d.barN).toFixed(3); up('barHi', v.pressureIn); down('barLo', v.pressureIn); }
  up('solarPeak', v.solar); up('rate', rainRate(v.rainRate)); up('dewHi', v.dew); down('dewLo', v.dew);
  if (v.etDay != null) d.et = v.etDay;
  if (v.windDir != null && v.windMph > 0) d.dirs[Math.round(v.windDir / 22.5) % 16] += v.windMph;
  if (v.solar != null && lastLive) d.solarWh += v.solar * Math.min(900, (now - lastLive) / 1000) / 3600;
  d.solarKwh = +(d.solarWh / 1000).toFixed(2); lastLive = now; h[key] = d; saveWx(h);
}
// Quietly collect the station's whole archive, oldest days last, one request every 6 seconds so the
// board stays well inside Davis's request limits. Finished days are kept, so this only runs once.
let backfilling = false;
async function backfillArchive(id) {
  if (backfilling) return; backfilling = true;
  try {
    const list = await cached('wl:stations', 86400, () => wlCall('stations')), st = (list.stations || []).find((x) => String(x.station_id) === String(id)) || {};
    const first = (st.registered_date || 0) * 1000, today = new Date(); today.setHours(0, 0, 0, 0);
    let empty = 0;
    for (let i = 31; i < 3660 && empty < 5; i++) {
      const start = new Date(today.getTime() - i * 86400000), key = localDay(start);
      if (first && start.getTime() < first - 86400000) break;
      const h = loadWx();
      if (h[key] && h[key].v === 3) continue;
      const s0 = Math.floor(start.getTime() / 1000);
      const j = await wlCall('historic/' + id, `&start-timestamp=${s0}&end-timestamp=${s0 + 86400}`);
      const byTs = new Map();
      for (const sen of j.sensors || []) for (const r of sen.data || []) byTs.set(r.ts, { ...(byTs.get(r.ts) || {}), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v != null)) });
      const rec = dayFromArchive([...byTs.values()]);
      if (rec) { rec.et = etInches(rec, key); const h2 = loadWx(); h2[key] = rec; saveWx(h2); empty = 0; } else empty++;
      await new Promise((ok) => setTimeout(ok, 6000));
    }
    const h = loadWx(); h._full = new Date().toISOString(); saveWx(h);
  } catch (e) { /* try again on the next start */ }
  backfilling = false;
}
async function weatherHistory() {
  if (!CFG.weatherlink || !CFG.weatherlink.apiKey) return { configured: false, days: [] };
  return cached('wxhist', 900, async () => {
    const h = loadWx(), id = await wlStationId(), today = new Date(); today.setHours(0, 0, 0, 0);
    if (h._archive !== 'refused' || h._checked !== localDay(new Date())) {
      h._checked = localDay(new Date());
      try {
        for (let i = 30; i >= 0; i--) {
          const start = new Date(today.getTime() - i * 86400000), key = localDay(start);
          // A day is kept for good only once it was read after it had ended (with half an hour for the station to upload).
          // Before that it holds whatever had arrived when someone last had the board open.
          if (i > 0 && h[key] && h[key].src === 'archive' && h[key].v === 3 && h[key].done && !(i === 1 && YEST.date !== key)) continue;
          const s0 = Math.floor(start.getTime() / 1000), s1 = Math.min(s0 + 86400, Math.floor(Date.now() / 1000));
          const j = await wlCall('historic/' + id, `&start-timestamp=${s0}&end-timestamp=${s1}`);
          const byTs = new Map(); // the outdoor sensors and the barometer report separately; join them by time
          for (const sen of j.sensors || []) for (const r of sen.data || []) byTs.set(r.ts, { ...(byTs.get(r.ts) || {}), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v != null)) });
          const recs = [...byTs.values()].sort((a, b) => a.ts - b.ts), rec = dayFromArchive(recs);
          if (rec) { rec.et = i > 0 ? etInches(rec, key) : null; if (Date.now() / 1000 > s0 + 86400 + 1800) rec.done = true; h[key] = rec; }
          if (i === 0) TODAY = { date: key, src: 'archive', pts: ptsFrom(recs) };
          if (i === 1 && recs.length) { YEST = { date: key, src: 'archive', pts: ptsFrom(recs) }; saveYest(); }
        }
        h._archive = 'ok'; delete h._note;
        if (!h._full && !DEMO) setTimeout(() => backfillArchive(id), 30000);
        try { const live = await davis(), tk = localDay(new Date()); if (live && h[tk] && live.etDay != null) h[tk].et = live.etDay; } catch (e) { /* today's evaporation comes from the live reading */ }
      } catch (e) { // only a real refusal (a plan without history, a bad key) waits until tomorrow; a dropped connection is tried again in 15 minutes
        if (/^4(0[0-4]|22)\b/.test(String(e.message))) h._archive = 'refused'; else if (h._archive === 'refused') delete h._archive;
        h._note = String(e.message || e); }
      saveWx(h);
    }
    const days = [];
    for (let i = 29; i >= 0; i--) { const key = localDay(new Date(today.getTime() - i * 86400000)); days.push({ date: key, ...(h[key] || {}) }); }
    return { configured: true, time: new Date().toISOString(), source: h._archive === 'ok' ? 'archive' : 'collected', note: h._note || null, archiveDays: Object.keys(h).filter((k) => k[0] !== '_').length, have: days.filter((d) => d.tHi != null).length, days, today: TODAY.date === localDay(new Date()) ? TODAY : { date: localDay(new Date()), pts: [], src: 'collected' }, yesterday: YEST.date === yesterdayKey() ? YEST : null };
  });
}

// A station's humidity can go blank for a minute or two while everything else arrives. The last humidity and dew point
// stand in for up to half an hour; after that they show as missing.
const HOLD_MS = 30 * 60000, lastHum = new Map();
function holdHumidity(id, out) {
  const t = Date.parse(out.time); if (!isFinite(t)) return;
  const h = lastHum.get(id) || {}; lastHum.set(id, h);
  for (const k of ['humidity', 'dew']) {
    if (out[k] != null) h[k] = { t, v: out[k] };
    else if (h[k] && t - h[k].t <= HOLD_MS) out[k] = h[k].v;
  }
}
// Your own Davis station, through the WeatherLink cloud (v2 API). Set weatherlink.apiKey and
// weatherlink.apiSecret in config.json. The station is found automatically if stationId is blank.
// Field names differ a little between Davis devices, so each value tries a few known names.
async function davis(stationId) {
  const W = CFG.weatherlink || {};
  if (!W.apiKey || !W.apiSecret) return null;
  const call = wlCall;
  const id = stationId || await wlStationId();
  return cached('wl:' + id, 25, async () => { // WeatherLink has a new reading every minute on a Pro+ plan and allows 1,000 calls an hour
    const cur = await call('current/' + id), all = {};
    let newest = 0;
    for (const sen of cur.sensors || []) for (const rec of sen.data || []) {
      for (const k in rec) if (rec[k] != null && all[k] == null) all[k] = rec[k];
      if (rec.ts > newest) newest = rec.ts;
    }
    const pick = (...names) => { for (const n of names) if (all[n] != null) return all[n]; return null; }, r = (v, d = 0) => (v == null ? null : +(+v).toFixed(d));
    const out = {
      station: 'Your station', time: newest ? new Date(newest * 1000).toISOString() : null,
      temp: r(pick('temp', 'temp_out')), dew: r(pick('dew_point')), feels: r(pick('thw_index', 'heat_index', 'wind_chill', 'temp')),
      humidity: r(pick('hum', 'hum_out')), windMph: r(pick('wind_speed_last', 'wind_speed_avg_last_1_min', 'wind_speed')), gustMph: r(pick('wind_speed_hi_last_10_min', 'wind_gust_10_min', 'wind_speed_hi_last_2_min')),
      windDir: pick('wind_dir_last', 'wind_dir_scalar_avg_last_1_min', 'wind_dir'), pressureIn: r(pick('bar_sea_level', 'bar'), 2),
      rainToday: r(pick('rainfall_day_in', 'rainfall_daily_in', 'rain_day_in'), 2), rainRate: r(pick('rain_rate_last_in', 'rain_rate_in'), 2),
      barTrend: r(pick('bar_trend'), 3), etDay: r(pick('et_day'), 3), solar: r(pick('solar_rad')), uv: r(pick('uv_index'), 1), windAvg: r(pick('wind_speed_avg_last_10_min', 'wind_speed_avg_last_2_min')),
    };
    holdHumidity(String(id), out);
    if (!stationId) { try { logLive(out); } catch (e) { /* history is optional */ } }
    return out;
  });
}

// Every kind of station near a place, from NOAA's MADIS: backyard stations, forest and road stations, and airports.
// Gives the nearest one with a fresh reading at about the same height as the place, or null.
const NEAR_MILES = 10; // a station this close needs no mention on the board
async function nearbyStation(lat, lon, elev) {
  const list = await cached(`madis:${lat},${lon}`, 900, async () => {
    const dy = 0.32, dx = dy / Math.cos(lat * Math.PI / 180), q = new URLSearchParams({ rdr: '', time: 0, minbck: -75, minfwd: 0, recwin: 4, dfltrsel: 1, state: '', latll: (lat - dy).toFixed(3), lonll: (lon - dx).toFixed(3), latur: (lat + dy).toFixed(3), lonur: (lon + dx).toFixed(3), stanam: '', stasel: 0, pvdrsel: 0, varsel: 1, nvars: 'T', qctype: 0, qcsel: 1, xml: 1, csvmiss: 0 });
    const r = await fetch('https://madis-data.ncep.noaa.gov/madisPublic1/cgi-bin/madisXmlPublicDir?' + q, { headers: UA, signal: AbortSignal.timeout(45000) }); if (!r.ok) throw new Error('MADIS said ' + r.status);
    const best = new Map();
    for (const m of (await r.text()).matchAll(/<record ([^>]+)\/>/g)) {
      const a = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]])), t = Date.parse(a.ObTime + 'Z'), f = (+a.data_value - 273.15) * 1.8 + 32;
      if (a.var !== 'V-T' || !isFinite(f) || f < -80 || f > 135 || /[XQB]/.test(a.QCD || '') || !isFinite(t)) continue; // X, Q and B are readings NOAA's own checks turned down
      const old = best.get(a.shef_id); if (!old || t > old.t) best.set(a.shef_id, { id: a.shef_id.trim(), t, temp: f, elev: +a.elev, miles: milesAndBearing(lat, lon, +a.lat, +a.lon).miles });
    }
    return [...best.values()].sort((a, b) => a.miles - b.miles);
  });
  const ok = list.filter((s) => Date.now() - s.t < 90 * 60000 && (elev == null || Math.abs(s.elev - elev) < 250)); if (!ok.length) return null;
  // one sensor in the sun or a broken one shouldn't win: it has to be within 9 degrees of the middle of its neighbors
  const mid = ok.slice(0, 7).map((s) => s.temp).sort((a, b) => a - b)[Math.floor((Math.min(7, ok.length) - 1) / 2)];
  return ok.find((s) => ok.length < 3 || Math.abs(s.temp - mid) <= 9) || null;
}
// An airport's weather codes in words: "-RA BR" is light rain and mist; the first, main one is enough here.
function wxWords(c) {
  const w = String(c || '').trim().split(/\s+/)[0]; if (!w) return null;
  const P = { DZ: 'drizzle', RA: 'rain', SN: 'snow', SG: 'snow grains', PL: 'sleet', GR: 'hail', GS: 'small hail', UP: 'precipitation', BR: 'mist', FG: 'fog', FU: 'smoke', HZ: 'haze', DU: 'dust', SA: 'sand', SQ: 'squalls', FC: 'funnel cloud' }, b = w.replace(/^[-+]|^VC/, ''), k = b.replace(/^(TS|SH|FZ|BL|DR|MI|BC|PR)/, '').match(/^[A-Z]{2}/), n = k && P[k[0]];
  const s = /^TS/.test(b) ? 'thunderstorm' : n ? (/^SH/.test(b) ? n + ' showers' : /^FZ/.test(b) ? 'freezing ' + n : /^BL/.test(b) ? 'blowing ' + n : n) : null; if (!s) return null;
  const t = (w[0] === '-' ? 'light ' : w[0] === '+' ? 'heavy ' : '') + s + (/^VC/.test(w) ? ' nearby' : ''); return t[0].toUpperCase() + t.slice(1);
}
// Weather now and the 7 day forecast. If a Davis station is set up for the place, its readings replace the airport's and
// are asked for far more often than the forecast. The sky description still comes from the airport, since a home station
// does not report one.
async function weather(place) {
  const p = place || CFG.home, w = await forecast(p);
  if (p !== CFG.home && !p.weatherlinkStation) return w;
  try { const d = await davis(p.weatherlinkStation); return d ? { ...w, now: { ...d, sky: w.now && w.now.sky, airport: w.airport } } : w; }
  catch (e) { return { ...w, now: { ...(w.now || {}), stationError: String(e.message || e) } }; }
}
// The National Weather Service's part of it: the airport's report and the forecast.
async function forecast(p) {
  return cached(`wx:${p.lat},${p.lon}`, 240, async () => {
    // The forecast and the station are fetched separately, so one failing does not blank the other.
    let fc = { properties: { periods: [] } }, forecastError = null, nearest = null, stElev = null, ptHourly = null, grid = null, zone = null;
    try {
      const pt = await cached(`pt:${p.lat},${p.lon}`, 86400, () => getJson(`https://api.weather.gov/points/${p.lat},${p.lon}`));
      // a place away from home gets its own nearest observing station, not the home airport
      if (p !== CFG.home && !p.station) {
        try { const st = await cached(`obs:${p.lat},${p.lon}`, 7 * 86400, () => getJson(pt.properties.observationStations)); nearest = (st.features || []).map((f) => f.properties.stationIdentifier)[0] || null; } catch (e) { /* forecast still works */ }
      }
      fc = await cached(`fc:${p.lat},${p.lon}`, 900, () => getJson(pt.properties.forecast));
      ptHourly = pt.properties.forecastHourly; grid = pt.properties.forecastGridData; zone = pt.properties.timeZone;
    } catch (e) { forecastError = String(e.message || e); }
    const days = [];
    for (const per of fc.properties.periods) {
      const day = per.startTime.slice(0, 10);
      let d = days.find((x) => x.date === day);
      if (!d) { d = { date: day, hi: null, lo: null, sky: null, pop: null }; days.push(d); }
      const pp = per.probabilityOfPrecipitation && per.probabilityOfPrecipitation.value;
      if (pp != null) d.pop = Math.max(d.pop ?? 0, pp); // the higher of the day and night chance
      if (per.isDaytime) { d.hi = per.temperature; d.sky = per.shortForecast; }
      else { d.lo = per.temperature; if (!d.sky) d.sky = per.shortForecast; }
    }
    // The Weather Service's copy can be an hour or more old, so just after midnight it may still open with yesterday evening.
    const onDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: zone || undefined }), today = onDay(Date.now());
    const week = days.filter((x) => x.date >= today).slice(0, 7), first = week[0], end = week[week.length - 1];
    // The forecast is always 14 half days. From evening on, today's high is no longer in it, and after midnight, when the first is
    // what is left of the night, it stops at the seventh day's afternoon with no low. Both come from the forecast grid the list is
    // made from, when it has them.
    if (grid && first && (first.hi == null || end.lo == null)) {
      try {
        const g = (await cached(`grid:${p.lat},${p.lon}`, 1800, () => getJson(grid))).properties;
        const of = (k, date) => { const m = ((g[k] || {}).values || []).find((x) => x.value != null && onDay(x.validTime.split('/')[0]) === date); return m ? cToF(m.value) : null; };
        if (first.hi == null) { first.hi = of('maxTemperature', first.date); first.hiPast = first.date === today; }
        if (end.lo == null) end.lo = of('minTemperature', end.date);
      } catch (e) { /* the day keeps what it has */ }
    }
    const P = fc.properties.periods, nx = P.find((x) => !x.isDaytime), night = nx ? { lo: nx.temperature, date: nx.endTime.slice(0, 10), on: nx === P[0] } : null; // the next low, and the morning it falls on
    let now = null;
    const st = p.station || (p === CFG.home ? CFG.home.station : nearest);
    if (st) {
      try {
        const o = (await getJson(`https://api.weather.gov/stations/${st}/observations/latest`)).properties;
        stElev = o.elevation && o.elevation.value;
        now = {
          station: st, time: o.timestamp, sky: o.textDescription,
          temp: cToF(o.temperature.value), dew: cToF(o.dewpoint.value), feels: cToF(o.heatIndex.value ?? o.windChill.value ?? o.temperature.value),
          humidity: o.relativeHumidity.value == null ? null : Math.round(o.relativeHumidity.value),
          windMph: o.windSpeed.value == null ? null : Math.round(o.windSpeed.value * 0.621371),
          gustMph: o.windGust.value == null ? null : Math.round(o.windGust.value * 0.621371),
          windDir: o.windDirection.value,
          pressureIn: o.barometricPressure.value == null ? null : +(o.barometricPressure.value / 3386.389).toFixed(2),
        };
      } catch (e) { now = { error: String(e.message || e) }; }
      // The Weather Service's copy of an observation sometimes arrives with every number blank. The airport's own
      // report (the METAR) usually has them, so fill in from that when it is the home airport.
      if (st === CFG.home.station && (!now || now.error || now.temp == null)) {
        try {
          const m = (await metars()).home;
          if (m && m.tempC != null) {
            const RH = m.dewC == null ? null : Math.round(100 * Math.exp((17.625 * m.dewC) / (243.04 + m.dewC)) / Math.exp((17.625 * m.tempC) / (243.04 + m.tempC)));
            const sky = wxWords(m.wx) || (m.layers.length ? ({ FEW: 'Mostly clear', SCT: 'Partly cloudy', BKN: 'Mostly cloudy', OVC: 'Cloudy' }[m.layers[m.layers.length - 1].cover] || null) : 'Clear');
            now = { station: st, time: m.time, sky: (now && now.sky) || sky, temp: cToF(m.tempC), dew: cToF(m.dewC), feels: cToF(m.tempC), humidity: RH,
              windMph: m.wind == null ? null : Math.round(m.wind * 1.15078), gustMph: m.gust ? Math.round(m.gust * 1.15078) : null, windDir: m.dir === 'VRB' ? null : +m.dir, pressureIn: m.alt, from: 'metar' };
          }
        } catch (e) { /* keep what we had */ }
      }
    }
    // Away from home, a station much higher or lower than the place (a valley airport for a mountain town) misleads:
    // use the Weather Service's current-hour forecast for the place itself instead, and say it is an estimate.
    if (p !== CFG.home && ptHourly && (!now || now.error || now.temp == null || (stElev != null))) {
      try {
        const hr = await cached(`hr:${p.lat},${p.lon}`, 1800, () => getJson(ptHourly)), here = hr.properties.elevation && hr.properties.elevation.value;
        const cur = (hr.properties.periods || []).find((x) => Date.parse(x.endTime) > Date.now());
        // the station's report came back blank: the current-hour forecast stands in, marked as an estimate
        if (cur && (!now || now.error || now.temp == null)) now = { ...(now && !now.error ? now : {}), temp: cur.temperature, sky: (now && now.sky) || cur.shortForecast, estimated: true, note: 'station report blank; hourly forecast' };
        else if (cur && here != null && stElev != null && Math.abs(here - stElev) > 300) now = { ...now, temp: cur.temperature, feels: cur.temperature, dew: null, humidity: null, sky: cur.shortForecast, estimated: true, note: `${Math.round(here * 3.281).toLocaleString()} ft forecast; ${now.station} is at ${Math.round(stElev * 3.281).toLocaleString()} ft` };
      } catch (e) { /* keep the station reading */ }
    }
    // Away from home, the nearest station of any kind beats a distant airport or a forecast.
    if (p !== CFG.home && !p.station && !p.weatherlinkStation) {
      try {
        let here = null; if (ptHourly) { const hr = await cached(`hr:${p.lat},${p.lon}`, 1800, () => getJson(ptHourly)); here = hr.properties.elevation && hr.properties.elevation.value; }
        const s = await nearbyStation(p.lat, p.lon, here);
        if (s) now = { ...(now && !now.error ? now : {}), station: s.id, time: new Date(s.t).toISOString(), temp: Math.round(s.temp), feels: Math.round(s.temp), dew: null, humidity: null, miles: Math.round(s.miles), estimated: false, note: null, from: 'madis' };
      } catch (e) { /* keep what we had */ }
      if (now && !now.error) now.mark = now.estimated ? 'forecast, no station near' : now.miles > NEAR_MILES ? `station ${now.miles} mi away` : null;
    }
    return { name: p.name, source: 'National Weather Service', airport: st, now, night, days: week, forecastError };
  });
}

// Flight category for every reporting airport in the lower 48.
async function metars() {
  return cached('metars', 300, async () => {
    const { buf } = await getBuf('https://aviationweather.gov/data/cache/metars.cache.csv.gz');
    const lines = zlib.gunzipSync(buf).toString('utf8').split('\n');
    const h = lines.findIndex((l) => l.startsWith('raw_text,'));
    if (h < 0) throw new Error('METAR file format changed');
    const cols = lines[h].split(',');
    const iId = cols.indexOf('station_id'), iLat = cols.indexOf('latitude'), iLon = cols.indexOf('longitude'), iCat = cols.indexOf('flight_category');
    const out = [], counts = { VFR: 0, MVFR: 0, IFR: 0, LIFR: 0 };
    let home = null;
    for (const line of lines.slice(h + 1)) {
      // raw_text is the first column and never contains a comma, so a plain split is safe here
      const f = line.split(',');
      if (f[iId] === CFG.home.station) home = homeMetar(cols, f);
      const cat = f[iCat], lat = +f[iLat], lon = +f[iLon];
      if (!counts.hasOwnProperty(cat) || !(lat > US.s && lat < US.n && lon > US.w && lon < US.e)) continue;
      counts[cat]++;
      out.push([f[iId], +lat.toFixed(2), +lon.toFixed(2), cat]);
    }
    return { time: new Date().toISOString(), counts, stations: out, home };
  });
}
// Your airport's full report, decoded. Column names repeat for the cloud layers, so they are read by position.
function homeMetar(cols, f) {
  const v = (name) => { const x = f[cols.indexOf(name)]; return x === undefined || x === '' ? null : x; }, n = (name) => (v(name) == null ? null : +v(name));
  const layers = [];
  cols.forEach((c, i) => { if (c === 'sky_cover' && f[i]) layers.push({ cover: f[i], base: f[i + 1] === '' ? null : +f[i + 1] }); });
  const ceil = layers.find((l) => ['BKN', 'OVC', 'OVX'].includes(l.cover));
  return {
    raw: (v('raw_text') || '').replace(/^"|"$/g, ''), time: v('observation_time'), cat: v('flight_category'),
    tempC: n('temp_c'), dewC: n('dewpoint_c'), dir: v('wind_dir_degrees'), wind: n('wind_speed_kt'), gust: n('wind_gust_kt'),
    vis: v('visibility_statute_mi'), alt: n('altim_in_hg'), wx: v('wx_string'), layers, ceiling: ceil ? ceil.base : (n('vert_vis_ft') ?? null),
  };
}

// Tides: high and low predictions, plus the live gauge where a station has one.
async function tides() {
  if (!(CFG.tideStations || []).length) return { configured: false, stations: [] };
  return cached('tides', 600, async () => {
    const base = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?datum=MLLW&time_zone=lst_ldt&units=english&format=json&application=big-board';
    const d0 = new Date(Date.now() - 86400000), d1 = new Date(Date.now() + 2 * 86400000);
    const out = [];
    await Promise.all(CFG.tideStations.map(async (s) => {
      const row = { ...s, hilo: [], observed: null, error: null };
      try {
        const p = await getJson(`${base}&station=${s.id}&product=predictions&interval=hilo&begin_date=${ymd(d0)}&end_date=${ymd(d1)}`);
        if (p.error) throw new Error(p.error.message);
        row.hilo = p.predictions.map((x) => ({ t: x.t, ft: +x.v, type: x.type }));
      } catch (e) { row.error = String(e.message || e); }
      try {
        const o = await getJson(`${base}&station=${s.id}&product=water_level&date=latest`);
        if (o.data && o.data[0]) row.observed = { t: o.data[0].t, ft: +o.data[0].v };
      } catch (e) { /* many stations have no live gauge; that is fine */ }
      try {
        const dz = await cached(`datum:${s.id}`, 7 * 86400, () => getJson(`https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/${s.id}/datums.json?units=english`));
        const get = (n) => (dz.datums || []).find((x) => x.name === n);
        const mllw = get('MLLW'), mhw = get('MHW'), mlw = get('MLW');
        if (mllw && mhw && mlw) row.mean = { high: +(mhw.value - mllw.value).toFixed(2), low: +(mlw.value - mllw.value).toFixed(2) };
      } catch (e) { /* no datums for this station */ }
      out.push(row);
    }));
    out.sort((a, b) => CFG.tideStations.findIndex((s) => s.id === a.id) - CFG.tideStations.findIndex((s) => s.id === b.id));
    return { time: new Date().toISOString(), stations: out };
  });
}

// The lake's own history, one low and high per day, kept in data/lake-history.json so the
// 30 day, 6 month and 12 month averages build up over time.
const HIST = path.join(DATA, 'lake-history.json');
function loadHist() {
  let h = {};
  try { h = JSON.parse(fs.readFileSync(HIST, 'utf8')); } catch (e) { /* first run */ }
  try { const seed = JSON.parse(fs.readFileSync(path.join(DATA, 'lake-seed.json'), 'utf8')); for (const d in seed) if (!h[d]) h[d] = seed[d]; } catch (e) { /* no seed file */ }
  return h;
}
function saveHist(h) { try { fs.mkdirSync(path.dirname(HIST), { recursive: true }); fs.writeFileSync(HIST, JSON.stringify(h)); } catch (e) { /* history is a nice-to-have */ } }
function addDay(h, day, v) { const d = h[day]; if (!d) h[day] = { lo: v, hi: v }; else { if (v < d.lo) d.lo = v; if (v > d.hi) d.hi = v; } }
// The history starts with the 30 days the national water site keeps. The rest of the year comes from the archive behind the
// year chart: each time that loads, its days are added here, so the averages and the chart rest on the same readings. Until
// a year has been added, every lake update (15 minutes) asks for it again.
function keepYear(days) {
  const h = loadHist();
  for (const x of days) { addDay(h, x.date, x.lo); addDay(h, x.date, x.hi); }
  h._year = CFG.lake.gauge; delete h._backfill; delete h._backfillNote;
  saveHist(h); cache.delete('lake'); // the next look at the lake has the new ranges
}
// How far apart two lakes usually sit: the middle of a year of daily differences. Kept with the history, so it is there right after a restart.
function keepUsual(key, days, near) {
  const other = new Map(near.map((x) => [x.date, x.avg])), gaps = days.filter((x) => other.has(x.date)).map((x) => x.avg - other.get(x.date)).sort((a, b) => a - b), n = gaps.length;
  if (n < 30) return; // too few days to call usual
  const h = loadHist(); h._usual = { key, off: +((gaps[(n - 1) >> 1] + gaps[n >> 1]) / 2).toFixed(4) };
  saveHist(h); cache.delete('lake');
}
function lakeRanges(h) {
  const days = Object.keys(h).filter((k) => k[0] !== '_').sort();
  const since = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  // a span's average is the mean of each day's midpoint, so a day with a storm in it counts no more than any other
  const span = (n) => { const ks = days.filter((k) => k >= since(n)); return ks.length ? { lo: Math.min(...ks.map((k) => h[k].lo)), hi: Math.max(...ks.map((k) => h[k].hi)), avg: +(ks.reduce((a, k) => a + (h[k].lo + h[k].hi) / 2, 0) / ks.length).toFixed(3) } : null; };
  const d365 = span(365);
  return { d30: span(30), d180: span(180), d365, avg: d365 ? d365.avg : null, historyDays: days.length ? Math.round((Date.now() - Date.parse(days[0])) / 86400000) + 1 : 0 };
}

// A lake or river level from a National Water Prediction Service gauge, with daily rain from your Davis station when it
// has a week of history, otherwise from the airport.
// ---------- tidal currents at the passes (NOAA current predictions) ----------
// Stations come from settings (currentStations) or are picked inside the tide map: up to six, spread out, preferring
// entrances, passes and inlets, where the water moving in and out of a bay is fastest.
async function allCurrentStations() {
  const file = path.join(DATA, 'current-stations.json');
  let all = null; try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); if (Date.now() - c.t < 30 * 86400000) all = c.list; } catch (e) { /* first run */ }
  if (!all) {
    const j = await getJson('https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=currentpredictions');
    const seen = new Set(); all = [];
    for (const x of j.stations || []) if (!seen.has(x.id)) { seen.add(x.id); all.push({ id: x.id, name: x.name, lat: x.lat, lon: x.lng, bin: x.currbin }); }
    try { fs.writeFileSync(file, JSON.stringify({ t: Date.now(), list: all })); } catch (e) { /* optional */ }
  }
  return all;
}
async function currentStationList() {
  if (!CFG.tideBox) return [];
  const want = (CFG.currentStations || []).map(String), all = await allCurrentStations();
  if (want.length) return want.map((id) => all.find((x) => x.id === id)).filter(Boolean);
  const B = CFG.tideBox, inBox = all.filter((x) => x.lat > B.s && x.lat < B.n && x.lon > B.w && x.lon < B.e);
  const score = (x) => (/entrance|pass\b|inlet|approach/i.test(x.name) ? 0 : 1);
  return inBox.sort((a, b) => score(a) - score(b)); // candidates in order; flow() keeps the first that answer, spread out
}
const shortCurrent = (n) => n.replace(/\s*\(.*?\)\s*/g, ' ').replace(/,?\s*(midchannel|marker '?\w+'?)$/i, '').replace(/\s+/g, ' ').trim();
async function flow() {
  if (!(CFG.tideStations || []).length) return { configured: false, passes: [] };
  return cached('flow', 3600, async () => {
    const list = await currentStationList(), d0 = new Date(); d0.setHours(0, 0, 0, 0), chosen = (CFG.currentStations || []).length > 0;
    const passes = [];
    for (const x of list) {
      if (passes.length >= 6) break;
      if (!chosen && passes.some((p) => Math.abs(p.lat - x.lat) < 0.45 && Math.abs(p.lon - x.lon) < 0.45)) continue;
      try {
        const j = await getJson(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=currents_predictions&station=${x.id}&begin_date=${ymd(d0)}&range=60&interval=30&units=english&time_zone=lst_ldt&format=json&application=big-board`);
        const pts = ((j.current_predictions || {}).cp || []).map((p) => ({ t: p.Time, v: +p.Velocity_Major, type: p.Type || null }));
        const any = ((j.current_predictions || {}).cp || [])[0];
        if (pts.length) passes.push({ id: x.id, name: shortCurrent(x.name), lat: x.lat, lon: x.lon, floodDir: any.meanFloodDir, ebbDir: any.meanEbbDir, events: !!any.Type, pts });
      } catch (e) { /* that station has no predictions now: try the next one */ }
    }
    return { time: new Date().toISOString(), passes: passes.sort((a, b) => a.lon - b.lon) };
  });
}

// ---------- trips from calendars ----------
// Calendars are Home Assistant calendar entities (calendar.xxx, read through the Supervisor) or private iCal links (https://…ics).
// Events in the next 30 days with a location more than 50 miles from home become trips on Home, with that place's
// weather now and for the days of the trip. Only the place and the dates are shown, never the event's title.
function icsEvents(text) {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/), out = [];
  let ev = null;
  const when = (line) => {
    const [k, v] = [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()];
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/); if (!m) return null;
    if (!m[4]) return { date: `${m[1]}-${m[2]}-${m[3]}`, allDay: true };
    if (m[7]) return { t: Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) };
    // a local time in the event's own zone: close enough for picking a day, so read it as the board's local time
    return { t: new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime(), tz: (k.match(/TZID=([^;:]+)/) || [])[1] };
  };
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') ev = {};
    else if (line === 'END:VEVENT') { if (ev && ev.start && ev.location) out.push(ev); ev = null; }
    else if (ev) {
      if (/^DTSTART[:;]/.test(line)) ev.start = when(line);
      else if (/^DTEND[:;]/.test(line)) ev.end = when(line);
      else if (/^LOCATION[:;]/.test(line)) ev.location = line.slice(line.indexOf(':') + 1).replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ', ').trim();
      else if (/^STATUS:CANCELLED/.test(line)) ev.cancelled = true;
    }
  }
  return out.filter((e) => !e.cancelled && e.location);
}
const dayOf = (w) => (w.date || new Date(w.t).toLocaleDateString('en-CA')); // YYYY-MM-DD, local
// A Google Calendar address that opens a web page (the embed, share or browser one) instead of the calendar's data.
const calPage = (c) => /^\w+:\/\/(www\.google\.com\/calendar|calendar\.google\.com)(\/|$)/i.test(c) && !/\/ical\//i.test(c);
const CAL_PAGE = 'That link opens a calendar web page, which the board can\'t read. In Google Calendar\'s settings, pick the calendar and copy "Secret address in iCal format". It ends in .ics';
async function readCalendar(c, from, to) {
  if (/^calendar\./.test(c)) {
    if (!process.env.SUPERVISOR_TOKEN) throw new Error('Home Assistant calendars need the Home Assistant app');
    const j = await getJson(`http://supervisor/core/api/calendars/${encodeURIComponent(c)}?start=${encodeURIComponent(from.toISOString())}&end=${encodeURIComponent(to.toISOString())}`, { Authorization: 'Bearer ' + process.env.SUPERVISOR_TOKEN });
    return j.filter((e) => e.location).map((e) => ({ location: e.location, start: e.start.date ? { date: e.start.date, allDay: true } : { t: Date.parse(e.start.dateTime) }, end: e.end && (e.end.date ? { date: e.end.date, allDay: true } : { t: Date.parse(e.end.dateTime) }) }));
  }
  if (calPage(c)) throw new Error(CAL_PAGE);
  if (!/^(https?|webcal):\/\//i.test(c)) throw new Error('That is not a calendar');
  const res = await fetch(c.replace(/^webcal:/i, 'https:'), { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(res.status === 404 ? 'The calendar was not found. Its link may have been reset, or copied only in part' : `The calendar's site answered with error ${res.status}`);
  const text = await res.text();
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) throw new Error('That link opens a web page, not a calendar. Look for an iCal address, which usually ends in .ics');
  return icsEvents(text).filter((e) => {
    const st = e.start.t ?? Date.parse(e.start.date + 'T12:00'), en = e.end ? (e.end.t ?? Date.parse(e.end.date + 'T00:00') - 1) : st;
    return en >= from.getTime() && st <= to.getTime();
  });
}
// How the last reading of each calendar went, for the settings page: { error } or { trips, near, missed, unanswered }.
let CALS = new Map();
async function calendarEvents(from, to) {
  const evs = [], notes = new Map();
  for (const c of CFG.calendars || []) {
    try {
      for (const e of await readCalendar(c, from, to)) evs.push({ ...e, cal: c });
      notes.set(c, { trips: [], near: 0, missed: [], unanswered: 0 });
    } catch (e) {
      const why = /^(fetch failed|The operation|.*aborted)/i.test(e.message || '') ? 'The calendar is not answering' : String(e.message || e);
      notes.set(c, { error: why }); console.log('calendar', maskCal(c).label + ':', why); // never the link itself, which works like a password
    }
  }
  CALS = notes;
  return evs;
}
// Where an event's location is: OpenStreetMap's search for the whole text, then for shorter tails of it ("Estes Park, CO"),
// remembered in the data folder so each place is looked up once.
const GEO_FILE = () => path.join(DATA, 'geocode.json');
let GEO = null, geoLast = 0;
const ONLINE = /^https?:|zoom\.us|meet\.google|teams\.microsoft|webex/i;
async function geocode(text) {
  if (!GEO) { try { GEO = JSON.parse(fs.readFileSync(GEO_FILE(), 'utf8')); } catch (e) { GEO = {}; } }
  const key = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (key in GEO) return GEO[key];
  if (ONLINE.test(key)) return (GEO[key] = null);
  const parts = text.split(',').map((x) => x.trim()).filter(Boolean), tries = [];
  for (let i = 0; i < parts.length - 1; i++) tries.push(parts.slice(i).join(', '));
  if (!tries.length) tries.push(text);
  let hit = null;
  for (const q of tries.slice(0, 3)) {
    const wait = geoLast + 1100 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); // their limit: one a second
    geoLast = Date.now();
    try {
      const j = await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&countrycodes=us&q=${encodeURIComponent(q)}`, { 'User-Agent': 'big-board/0.2 (https://github.com/rdboyle/big-board)' });
      if (j[0]) {
        const a = j[0].address || {}, town = a.city || a.town || a.village || a.hamlet || a.county || j[0].name;
        const ST = (a['ISO3166-2-lvl4'] || '').replace('US-', '');
        hit = { lat: +(+j[0].lat).toFixed(4), lon: +(+j[0].lon).toFixed(4), name: town + (ST ? ', ' + ST : '') };
        break;
      }
    } catch (e) { return undefined; } // try again next time rather than remembering a failure
  }
  GEO[key] = hit;
  try { fs.writeFileSync(GEO_FILE(), JSON.stringify(GEO)); } catch (e) { /* optional */ }
  return hit;
}
async function trips() {
  if (!(CFG.calendars || []).length) return [];
  const shaky = [...CALS.values()].some((n) => n.error || n.unanswered); // a calendar or lookup that failed is tried again sooner
  return cached('trips', shaky ? 300 : 1800, async () => {
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const to = new Date(from.getTime() + 30 * 86400000), found = [];
    const nextDay = (d, n) => new Date(Date.parse(d + 'T12:00') + n * 86400000).toLocaleDateString('en-CA');
    const evs = await calendarEvents(from, to), notes = CALS;
    for (const e of evs.sort((a, b) => (dayOf(a.start) < dayOf(b.start) ? -1 : 1))) {
      const g = await geocode(e.location), note = notes.get(e.cal);
      if (!g) { if (g === undefined) note.unanswered++; else if (!ONLINE.test(e.location) && !note.missed.includes(e.location)) note.missed.push(e.location); continue; }
      if (milesAndBearing(CFG.home.lat, CFG.home.lon, g.lat, g.lon).miles < 50) { note.near++; continue; }
      const d0 = dayOf(e.start), d1 = e.end ? (e.end.allDay ? new Date(Date.parse(e.end.date + 'T12:00') - 86400000).toLocaleDateString('en-CA') : dayOf(e.end)) : d0;
      note.trips.push({ name: g.name, from: d0, to: d1 < d0 ? d0 : d1 });
      // several events in one place are one trip only when their dates touch; a second visit later in the month is its own trip
      const near = found.find((x) => milesAndBearing(x.lat, x.lon, g.lat, g.lon).miles < 25 && d0 <= nextDay(x.to, 2) && d1 >= nextDay(x.from, -2));
      if (near) { if (d0 < near.from) near.from = d0; if (d1 > near.to) near.to = d1; }
      else found.push({ ...g, from: d0, to: d1 < d0 ? d0 : d1 });
    }
    return found.sort((a, b) => (a.from < b.from ? -1 : 1));
  });
}
// ---------- the Weather channel ----------
// The area around home for the close-up radar: about 145 miles up and down, wider side to side, in the map panel's shape.
function regionBox() { const dLat = 2.1, dLon = dLat * (1480 / 880) / Math.cos(CFG.home.lat * Math.PI / 180); return { w: +(CFG.home.lon - dLon).toFixed(4), e: +(CFG.home.lon + dLon).toFixed(4), s: +(CFG.home.lat - dLat).toFixed(4), n: +(CFG.home.lat + dLat).toFixed(4) }; }
const esriRegion = (svc) => { const b = regionBox(), h = 880, w = Math.round(h * (b.e - b.w) / (b.n - b.s)); return `https://services.arcgisonline.com/ArcGIS/rest/services/${svc}/MapServer/export?bbox=${b.w},${b.s},${b.e},${b.n}&bboxSR=4326&imageSR=4326&size=${w},${h}&format=png32&transparent=true&f=image`; };
// Alerts in force at home, and every tornado, severe storm and flash flood warning whose outline touches the close-up map.
async function alerts() {
  return cached('alerts', 60, async () => {
    const H = { Accept: 'application/geo+json' }, { lat, lon } = CFG.home, b = regionBox();
    const [mine, warn] = await Promise.all([
      getJson(`https://api.weather.gov/alerts/active?point=${lat},${lon}`, H),
      getJson('https://api.weather.gov/alerts/active?event=' + encodeURIComponent('Tornado Warning,Severe Thunderstorm Warning,Flash Flood Warning'), H).catch(() => null)]);
    const slim = (p) => ({ event: p.event, severity: p.severity, ends: p.ends || p.expires, headline: p.headline, area: p.areaDesc, text: p.description || '', what: p.instruction || '' });
    const rank = (e) => (/Tornado Warning/.test(e) ? 0 : /Warning/.test(e) ? 1 : /Watch/.test(e) ? 2 : 3);
    const near = [];
    for (const f of (warn && warn.features) || []) {
      const g = f.geometry; if (!g) continue;
      const ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null; if (!ring) continue;
      if (!ring.some(([x, y]) => x > b.w && x < b.e && y > b.s && y < b.n)) continue;
      // distance to the nearest edge of the warned area; 0 when home is inside it
      let inside = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > lat) !== (ring[j][1] > lat) && lon < (ring[j][0] - ring[i][0]) * (lat - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) inside = !inside;
      const mb = inside ? { miles: 0, bearing: null } : ring.flatMap((q, i) => { const n = ring[(i + 1) % ring.length]; return [0, 0.25, 0.5, 0.75].map((k) => milesAndBearing(lat, lon, q[1] + (n[1] - q[1]) * k, q[0] + (n[0] - q[0]) * k)); }).reduce((p, x) => (x.miles < p.miles ? x : p));
      near.push({ ...slim(f.properties), ring, miles: Math.round(mb.miles), bearing: mb.bearing });
    }
    return { time: new Date().toISOString(), warningsKnown: !!warn, home: (mine.features || []).map((f) => slim(f.properties)).sort((x, y) => rank(x.event) - rank(y.event)), near: near.sort((x, y) => rank(x.event) - rank(y.event) || x.miles - y.miles) };
  });
}
async function hourly() {
  return cached('hourly', 900, async () => {
    const { lat, lon } = CFG.home, pt = await cached(`pt:${lat},${lon}`, 86400, () => getJson(`https://api.weather.gov/points/${lat},${lon}`));
    const j = await getJson(pt.properties.forecastHourly);
    return { hours: j.properties.periods.slice(0, 49).map((p) => ({ t: p.startTime, temp: p.temperature, dew: p.dewpoint && p.dewpoint.value != null ? cToF(p.dewpoint.value) : null, pop: (p.probabilityOfPrecipitation && p.probabilityOfPrecipitation.value) || 0, wind: parseInt(p.windSpeed, 10) || 0, dir: p.windDirection, sky: p.shortForecast })) };
  });
}
// The last 365 days against normal: your own station when it has nearly all of them, otherwise the climate station.
async function weatherYear() {
  if (!CFG.climateStation) return { configured: false, days: [] };
  return cached('wxyear', 6 * 3600, async () => {
    const end = new Date(), start = new Date(end.getTime() - 364 * 86400000);
    const r = await fetch('https://data.rcc-acis.org/StnData', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ sid: CFG.climateStation, sdate: localDay(start), edate: localDay(end), elems: [{ name: 'maxt' }, { name: 'mint' }, { name: 'pcpn' }, { name: 'maxt', normal: '1' }, { name: 'mint', normal: '1' }, { name: 'pcpn', normal: '1' }] }) });
    if (!r.ok) throw new Error('climate service said ' + r.status);
    const n = (v) => (v === 'T' ? 0 : isFinite(parseFloat(v)) ? parseFloat(v) : null), own = loadWx();
    let days = ((await r.json()).data || []).map((x) => ({ date: x[0], hi: n(x[1]), lo: n(x[2]), rain: n(x[3]), nHi: n(x[4]), nLo: n(x[5]), nRain: n(x[6]) }));
    const mine = days.filter((x) => own[x.date] && own[x.date].tHi != null && own[x.date].rain != null).length >= days.length * 0.95;
    if (mine) days = days.map((x) => { const o = own[x.date] || {}; return { ...x, hi: num(o.tHi), lo: num(o.tLo), rain: num(o.rain) }; });
    return { source: mine ? 'your station' : CFG.climateStation, normals: CFG.climateStation, days };
  });
}

// ---------- the Sports channel: whole-league scoreboards ----------
const L = (name, path, q) => ({ name, path, q });
const LEAGUES = {
  nfl: L('NFL', 'football/nfl'), cfb: L('College football', 'football/college-football', 'groups=80&limit=100'),
  cbb: L('College basketball', 'basketball/mens-college-basketball', 'groups=50&limit=200'), wcbb: L("Women's college basketball", 'basketball/womens-college-basketball', 'groups=50&limit=200'),
  nba: L('NBA', 'basketball/nba'), wnba: L('WNBA', 'basketball/wnba'), mlb: L('MLB', 'baseball/mlb'), nhl: L('NHL', 'hockey/nhl'),
  cbase: L('College baseball', 'baseball/college-baseball', 'limit=200'), csoft: L('College softball', 'baseball/college-softball', 'limit=200'),
  mls: L('MLS', 'soccer/usa.1'), nwsl: L('NWSL', 'soccer/usa.nwsl'), epl: L('Premier League', 'soccer/eng.1'),
  wsoc: L("Women's college soccer", 'soccer/usa.ncaa.w.1', 'limit=200'), msoc: L("Men's college soccer", 'soccer/usa.ncaa.m.1', 'limit=200'), vball: L('College volleyball', 'volleyball/womens-college-volleyball', 'limit=200'),
};
const BOARDS = () => (Array.isArray(CFG.boards) ? CFG.boards.filter((k) => LEAGUES[k]) : ['nfl', 'cfb', 'cbb', 'nba']);
const keyOf = (espn) => Object.keys(LEAGUES).find((k) => LEAGUES[k].path === espn);
// Every team in a league, kept in the data folder for a week. This is what the settings page searches.
async function teamsOf(k) {
  return cached('teams:' + k, 86400, async () => {
    const file = path.join(DATA, 'teams.json'); let all = {}; try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first time */ }
    if (all[k] && Date.now() - all[k].t < 7 * 86400000) return all[k].list;
    try {
      const j = await getJson(`https://site.api.espn.com/apis/site/v2/sports/${LEAGUES[k].path}/teams?limit=1000`);
      const list = j.sports[0].leagues[0].teams.map(({ team: t }) => ({ id: String(t.id), name: t.displayName, short: t.shortDisplayName || t.displayName, loc: t.location || t.displayName, abbr: t.abbreviation || '', color: t.color ? '#' + t.color : null }));
      try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first time */ }
      all[k] = { t: Date.now(), list }; try { fs.writeFileSync(file, JSON.stringify(all)); } catch (e) { /* optional */ }
      return list;
    } catch (e) { if (all[k]) return all[k].list; throw e; }
  });
}
// ESPN numbers a school differently in each sport (Florida State is 52 in football but 72 in baseball), so the
// main team's id is looked up by the school's name for every sport it is followed in.
async function mainTeam(espn) {
  const k = keyOf(espn), id = String(CFG.sportsTeamId || ''); if (!k || !id) return id ? { id } : null;
  let loc = null;
  for (const h of ['cfb', 'cbb']) { const t = (await teamsOf(h)).find((x) => x.id === id); if (t) { loc = t.loc; break; } }
  if (h52(k)) { const t = (await teamsOf(k)).find((x) => x.id === id); if (t) return t; }
  return (loc && (await teamsOf(k)).find((x) => x.loc === loc)) || null;
}
const h52 = (k) => k === 'cfb' || k === 'cbb';
// An answer with some of its reads failed counts how many times in a row that has happened (partial), and is kept only 15
// seconds, then 30 and 60, before the usual 2 minutes: a sport ESPN never answers for doesn't keep the rest asking.
const partOf = (was, missed) => (missed ? (was.partial || 0) + 1 : 0);
const keepFor = (was) => (was.live && (was.live === true || was.live.length) ? 20 : was.partial ? Math.min(120, 15 * 2 ** (was.partial - 1)) : 120);
// The teams on the Sports overview: chosen on the settings page, or the main team in each of its followed sports.
async function follows() {
  if (Array.isArray(CFG.follows)) return CFG.follows.filter((f) => f && LEAGUES[f.league] && f.id);
  const out = []; let err = null;
  for (const f of CFG.sportsFollow || []) { const k = keyOf(f.espn || ESPN[f.name.toLowerCase()]); if (!k) continue; try { const t = await mainTeam(LEAGUES[k].path); if (t && t.name) out.push({ league: k, ...t }); } catch (e) { err = e; } }
  if (!out.length && err) throw err; // no answer is not the same as no teams
  return out;
}
// The main team in every college sport it plays, as league and id ("cfb52"). These are the top team; everyone else followed is on the watch list.
async function topKeys(leagues) {
  const L = [...new Set(leagues)].filter((k) => COLLEGE.includes(k));
  return new Set((await Promise.all(L.map((k) => mainTeam(LEAGUES[k].path).then((m) => m && k + m.id).catch(() => null)))).filter(Boolean));
}
const soccer = (k) => LEAGUES[k].path.startsWith('soccer');
async function followSchedule(f, ttl) {
  return cached(`fsch:${f.league}:${f.id}`, ttl, async () => {
    const base = `https://site.api.espn.com/apis/site/v2/sports/${LEAGUES[f.league].path}/teams/${encodeURIComponent(f.id)}/schedule`;
    let j = await getJson(base); if (!(j.events || []).length) j = await getJson(base + '?seasontype=2');
    if (soccer(f.league)) { try { const n = await getJson(base + '?fixture=true'), have = new Set((j.events || []).map((e) => e.id)); j = { ...j, events: [...(j.events || []), ...(n.events || []).filter((e) => !have.has(e.id))] }; } catch (e) { /* results only */ } }
    return j;
  });
}
const sumRaw = (k, id, ttl) => cached(`gs:${id}`, ttl, () => getJson(`https://site.api.espn.com/apis/site/v2/sports/${LEAGUES[k].path}/summary?event=${encodeURIComponent(id)}`));
// One game off a team's schedule, seen from that team's side.
function gameOf(e, id) {
  const c = e.competitions[0], us = c.competitors.find((x) => String(x.team.id) === String(id)), them = c.competitors.find((x) => x !== us); if (!us || !them) return null;
  const pts = (x) => (x.score == null ? null : typeof x.score === 'object' ? x.score.displayValue : String(x.score)), rk = them.curatedRank && them.curatedRank.current;
  return { id: e.id, t: Date.parse(e.date), tba: e.timeValid === false || c.timeValid === false, state: c.status.type.state, off: /POSTPONED|CANCELED|CANCELLED/.test(c.status.type.name || ''), detail: c.status.type.shortDetail, home: us.homeAway === 'home', neutral: !!c.neutralSite, us: pts(us), them: pts(them), won: us.winner === true ? true : them.winner === true ? false : null, opp: them.team.shortDisplayName || them.team.displayName, oppId: String(them.team.id), oppAbbr: them.team.abbreviation, oppColor: them.team.color ? '#' + them.team.color : null, rank: rk > 0 && rk < 26 ? rk : null, tv: (c.broadcasts || []).map((b) => (b.media && b.media.shortName) || (b.names || [])[0]).filter(Boolean).slice(0, 2).join(', ') };
}
const gamesOf = (j, f) => (j.events || []).map((e) => gameOf(e, f.id)).filter((x) => x && !x.off).sort((a, b) => a.t - b.t); // called-off games are left out
// A team's games in order, read again every 45 seconds around game time.
async function teamEvents(f) {
  const now = Date.now(), any = (await followSchedule(f, 1800)).events || [];
  const near = any.some((e) => Math.abs(Date.parse(e.date) - now) < 5 * 3600000 && e.competitions[0].status.type.state !== 'post');
  const j = near ? await followSchedule(f, 45) : { ...(await followSchedule(f, 1800)) };
  return { j, now, evs: gamesOf(j, f) };
}
// During a game the schedule's score lags, so the score and clock come from the game itself.
async function freshScore(f, g) {
  try { const h = (await sumRaw(f.league, g.id, 15)).header.competitions[0], u = h.competitors.find((x) => String(x.team.id) === String(f.id)), o = h.competitors.find((x) => x !== u); Object.assign(g, { us: u.score, them: o.score, detail: h.status.type.shortDetail || g.detail }); } catch (e) { /* the schedule's own score stands */ }
}
const playedIn = (rec) => rec.split('-').reduce((a, x) => a + (+x || 0), 0);
// One card per followed team: the game on now, the last result and what is next. top: it is the main team, so it goes on that team's own page.
async function overview() {
  const list = await follows(), was = (cache.get('overview') || {}).v || {};
  return cached('overview', keepFor(was), async () => {
    let missed = 0; const top = await topKeys(list.map((f) => f.league));
    const teams = await Promise.all(list.map(async (f) => {
      const out = { top: top.has(f.league + f.id), league: f.league, leagueName: LEAGUES[f.league].name, sport: LEAGUES[f.league].path.split('/')[0], id: f.id, name: f.short || f.name, full: f.name, color: f.color };
      try {
        const { j, evs, now } = await teamEvents(f);
        out.record = (j.team && j.team.recordSummary) || ''; out.standing = (j.team && j.team.standingSummary) || '';
        const gr = out.record ? await Promise.race([groupRecord(f).catch(() => null), new Promise((r) => setTimeout(r, 5000, null))]) : null; // a slow answer doesn't hold up the scores
        // Early in a season the standings can still hold last year's, which has more games than the record on the card
        if (gr && playedIn(gr.overall || gr.record) <= playedIn(out.record) + 1) out.group = { record: gr.record, name: gr.name };
        out.live = evs.find((x) => x.state === 'in') || null; out.last = evs.filter((x) => x.state === 'post').pop() || null; out.next = evs.find((x) => x.state === 'pre' && x.t > now - 3 * 3600000) || null;
        if (out.live) await freshScore(f, out.live);
      } catch (e) { missed++; out.error = String(e.message || e); }
      return out;
    }));
    return { time: new Date().toISOString(), live: teams.some((t) => t.live), teams, partial: partOf(was, missed) };
  });
}
// ---------- a page for each sport the main team has in season ----------
const COLLEGE = ['cfb', 'cbb', 'wcbb', 'cbase', 'csoft', 'wsoc', 'msoc', 'vball'];
const DAY = 86400000;
// In season: from two weeks before the first game until ten days after the last one, or while a later game is on the schedule.
const inSeason = (evs, now) => evs.length > 0 && evs[0].t < now + 14 * DAY && evs[evs.length - 1].t > now - 10 * DAY;
// Once the postseason starts ESPN's schedule holds only those games, so the regular season is added back.
async function seasonEvents(f) {
  const { j, evs, now } = await teamEvents(f); if (!((j.season || {}).type === 3 || (j.requestedSeason || {}).type === 3)) return { j, evs, now };
  try {
    const r = await cached(`rsch:${f.league}:${f.id}`, 21600, () => getJson(`https://site.api.espn.com/apis/site/v2/sports/${LEAGUES[f.league].path}/teams/${encodeURIComponent(f.id)}/schedule?seasontype=2`)), have = new Set(evs.map((x) => x.id));
    return { j, now, evs: [...gamesOf(r, f).filter((x) => !have.has(x.id)), ...evs].sort((a, b) => a.t - b.t) };
  } catch (e) { return { j, evs, now }; }
}
// Every stat in ESPN's categories, by name. The first of two with the same name wins.
const statMap = (cats) => { const m = {}; for (const c of cats || []) for (const s of c.stats || []) if (s.displayValue != null && !(s.name in m)) m[s.name] = { v: +s.value, d: s.displayValue, rank: s.rankDisplayValue || '' }; return m; };
// What the page shows for each sport: the team's numbers, then who leads it. per: a season total to divide by games.
// A leader needs at least half the team's games, and for a percentage enough tries a game (min) that one lucky shot doesn't count.
const SEASON_STATS = {
  basketball: [['avgPoints', 'Points'], ['allowed', 'Allowed'], ['fieldGoalPct', 'Field goal %'], ['threePointFieldGoalPct', '3-point %'], ['freeThrowPct', 'Free throw %'], ['avgRebounds', 'Rebounds'], ['avgAssists', 'Assists'], ['avgSteals', 'Steals'], ['avgBlocks', 'Blocks'], ['avgTurnovers', 'Turnovers']],
  football: [['totalPointsPerGame', 'Points'], ['allowed', 'Allowed'], ['totalYards', 'Total yards', 'per'], ['passingYards', 'Passing yards', 'per'], ['rushingYards', 'Rushing yards', 'per'], ['yardsPerRushAttempt', 'Yards a carry'], ['thirdDownConvPct', '3rd down %'], ['sacks', 'Sacks, season'], ['totalTakeaways', 'Takeaways, season'], ['turnOverDifferential', 'Turnover margin']],
};
const LEADERS = [['avgPoints', 'Points'], ['avgRebounds', 'Rebounds'], ['avgAssists', 'Assists'], ['avgSteals', 'Steals'], ['avgBlocks', 'Blocks'], ['fieldGoalPct', 'Field goal %', 'avgFieldGoalsAttempted', 3], ['threePointFieldGoalPct', '3-point %', 'avgThreePointFieldGoalsAttempted', 1.5], ['freeThrowPct', 'Free throw %', 'avgFreeThrowsAttempted', 1.5]];
const YARDS = { passing: 'Passing yards', rushing: 'Rushing yards', receiving: 'Receiving yards' };
async function seasonStats(f, kind) {
  if (!SEASON_STATS[kind]) return null; // ESPN keeps no season stats for the other college sports
  const j = await cached(`tstat:${f.league}:${f.id}`, 1800, () => getJson(`https://site.web.api.espn.com/apis/site/v2/sports/${LEAGUES[f.league].path}/teams/${encodeURIComponent(f.id)}/athletes/statistics`));
  const team = statMap(j.teamTotals), games = (team.gamesPlayed || {}).v || 0, name = (a) => a.shortName || a.displayName;
  let leaders;
  if (kind === 'football') leaders = (j.results || []).filter((r) => YARDS[r.name]).map((r) => ({ label: YARDS[r.name], top: (r.leaders || []).slice(0, 2).map((x) => ({ n: name(x.athlete), v: x.displayValue })) }));
  else {
    const P = ((j.results || [])[0] || {}).leaders || [], all = P.map((x) => ({ n: name(x.athlete), s: statMap(x.statistics) })).filter((p) => p.s.gamesPlayed && p.s.gamesPlayed.v >= games / 2);
    leaders = LEADERS.map(([k, label, tries, min]) => ({ label, top: all.filter((p) => p.s[k] && (!tries || (p.s[tries] && p.s[tries].v >= min))).sort((a, b) => b.s[k].v - a.s[k].v).slice(0, 2).map((p) => ({ n: p.n, v: p.s[k].d })) }));
  }
  return { games, team, leaders: leaders.filter((l) => l.top.length) };
}
// The smallest group in ESPN's standings that has the team in it: a conference for a college, a division for a pro team
// (a conference where the league has no divisions).
async function standingsGroup(f) {
  const lg = LEAGUES[f.league].path, college = COLLEGE.includes(f.league);
  const g = college ? await cached(`grp:${f.league}:${f.id}`, 86400, async () => ((await getJson(`https://site.api.espn.com/apis/site/v2/sports/${lg}/teams/${encodeURIComponent(f.id)}`)).team || {}).groups || {}) : {};
  const j = await cached(`conf:${f.league}:${g.id || ''}`, 1800, () => getJson(`https://site.api.espn.com/apis/v2/sports/${lg}/standings${!college ? '?level=3' : g.id ? '?group=' + encodeURIComponent(g.id) : ''}`));
  const find = (n) => { for (const c of n.children || []) { const r = find(c); if (r) return r; } const e = (n.standings || {}).entries || []; return e.some((x) => String(x.team.id) === String(f.id)) ? n : null; };
  return find(j);
}
// The short name on a team's card: "ACC", "NFC South", "AL East", "SE". ESPN's own are uneven ("acc", "EAST" for the AFC East, "ALE").
const DIV_ABBR = { Atlantic: 'ATL', Central: 'CEN', Metropolitan: 'MET', Northwest: 'NW', Pacific: 'PAC', Southeast: 'SE', Southwest: 'SW' };
const groupAbbr = (f, n) => {
  if (COLLEGE.includes(f.league)) return n.shortName || n.abbreviation || n.name || '';
  const name = (n.name || n.shortName || '').replace(/ (Division|Conference)$/, '').replace(/^American League/, 'AL').replace(/^National League/, 'NL').replace(/^(East|West)ern$/, '$1');
  return DIV_ABBR[name] || name;
};
// The team's record inside its conference or division, or null before its first such game and where ESPN doesn't keep one (soccer, college baseball).
async function groupRecord(f) {
  const n = await standingsGroup(f); if (!n) return null;
  const { stats } = n.standings.entries.find((x) => String(x.team.id) === String(f.id)), rec = (k) => { const x = (stats || []).find((q) => q.type === k), v = x && String(x.summary || x.displayValue || ''); return /^\d+(-\d+)+$/.test(v) && /[1-9]/.test(v) ? v : ''; };
  const v = COLLEGE.includes(f.league) || / Conference$/.test(n.name || '') ? rec('vsconf') : rec('vsdiv') || rec('intradivision');
  return v ? { record: v, name: groupAbbr(f, n), overall: rec('total') } : null;
}
// The team's conference table.
async function confTable(f) {
  const n = await standingsGroup(f); if (!n) return null;
  const rows = n.standings.entries.map(({ team: t, stats }) => {
    const s = Object.fromEntries((stats || []).map((x) => [x.type, x])), text = (k) => (s[k] ? s[k].summary || s[k].displayValue || '' : ''), num = (k) => (s[k] && isFinite(s[k].value) ? +s[k].value : null);
    const conf = text('vsconf'), [w, l, d] = conf.split('-').map(Number), n = w + l + (d || 0);
    return { id: String(t.id), name: t.shortDisplayName || t.location || t.displayName, conf, all: text('total'), seed: num('playoffseed') || 999, played: n > 0, cp: n > 0 ? (w + (d || 0) / 2) / n : 0, p: num('winpercent') ?? 0, allowed: s.avgpointsagainst ? s.avgpointsagainst.displayValue : '' };
  });
  // Places go by conference record. Until the first conference game everyone is level, so the order is by overall record and nobody has a place.
  const begun = rows.some((r) => r.played), pct = (r) => (begun ? r.cp : 0); rows.sort((a, b) => pct(b) - pct(a) || (begun ? a.seed - b.seed : 0) || b.p - a.p || a.seed - b.seed);
  if (begun) for (const r of rows) { r.place = 1 + rows.filter((x) => x.cp > r.cp).length; r.tied = rows.some((x) => x !== r && x.cp === r.cp); }
  return { name: (/[A-Z]/.test(n.abbreviation || '') ? n.abbreviation : n.shortName || (n.abbreviation || '').toUpperCase()) || n.name || '', rows };
}
// Today's national ranking by team id: the playoff committee's once it is out, otherwise the AP poll. The schedule keeps
// each past opponent's ranking from the day of the game, so this is what says where they stand now.
async function ranksNow(k) {
  const P = (await cached('ranks:' + k, 3600, () => getJson(`https://site.api.espn.com/apis/site/v2/sports/${LEAGUES[k].path}/rankings`))).rankings || [], poll = P.find((p) => p.type === 'cfp') || P.find((p) => p.type === 'ap') || P[0];
  return poll && (poll.ranks || []).length ? new Map(poll.ranks.map((r) => [String(r.team.id), r.current])) : null;
}
async function season() {
  const was = (cache.get('season') || {}).v || {};
  return cached('season', keepFor(was), async () => {
    const list = await follows(), teams = [], fails = []; let missed = 0; const miss = () => { missed++; return null; };
    for (const k of COLLEGE) {
      try {
        const m = list.some((f) => f.league === k) && (await mainTeam(LEAGUES[k].path)), f = m && list.find((x) => x.league === k && String(x.id) === String(m.id)); if (!f) continue;
        const { j, evs, now } = await seasonEvents(f); if (!inSeason(evs, now)) continue;
        const kind = LEAGUES[k].path.split('/')[0], [stats, conf, ranks] = await Promise.all([seasonStats(f, kind).catch(miss), confTable(f).catch(miss), ranksNow(k).catch(miss)]);
        // a game to come shows the ranking now; a past one keeps its own and gets today's beside it (0: not ranked now)
        if (ranks) for (const g of evs) { const r = ranks.get(g.oppId) || null; if (g.state === 'pre') g.rank = r; else if (g.state === 'post' && (g.rank || r)) g.rankNow = r || 0; }
        const inConf = new Set((conf ? conf.rows : []).map((r) => r.id)), us = conf && conf.rows.find((r) => r.id === String(f.id)), t = { league: k, leagueName: LEAGUES[k].name, kind, id: String(f.id), name: f.name, color: f.color, record: (j.team && j.team.recordSummary) || (us && us.all) || '' };
        t.live = evs.find((x) => x.state === 'in') || null; t.next = evs.find((x) => x.state === 'pre' && x.t > now - 3 * 3600000) || null; if (t.live) await freshScore(f, t.live);
        t.games = evs.map((g) => ({ ...g, conf: inConf.has(g.oppId) }));
        if (conf) t.conf = { name: conf.name, record: us.conf, place: us.place || null, tied: !!us.tied, rows: conf.rows.map(({ id, name, conf: c, all, place }) => ({ id, name, conf: c, all, place })) };
        if (stats) t.stats = { games: stats.games, leaders: stats.leaders, team: SEASON_STATS[kind].map(([key, label, per]) => {
          if (key === 'allowed') return us && us.allowed ? { label, v: us.allowed, rank: '' } : null;
          const x = stats.team[key]; return !x ? null : per ? (stats.games ? { label, v: (x.v / stats.games).toFixed(1), rank: '' } : null) : { label, v: x.d, rank: x.rank };
        }).filter(Boolean) };
        teams.push(t);
      } catch (e) { fails.push(e); missed++; }
    }
    if (!teams.length && fails.length) throw fails[0];
    return { time: new Date().toISOString(), live: teams.some((t) => t.live), teams, partial: partOf(was, missed) };
  });
}
// Possessions counted from the play-by-play: a new one starts whenever the team with the ball changes. Technical fouls are skipped.
// The same count as on fsu.html, and it knows only how ESPN words college games.
function countPossessions(plays, ids) {
  const n = { [ids[0]]: 0, [ids[1]]: 0 }, secs = (p) => { const [a, b] = String((p.clock || {}).displayValue || '0').split(':'); return b == null ? +a || 0 : a * 60 + +b; };
  const kind = (p) => (p.type && p.type.text) || '', per = (p) => (p.period || {}).number, at = (p) => per(p) + '|' + (p.clock || {}).displayValue;
  const tech = new Set(plays.filter((p) => /technical/i.test(kind(p) + ' ' + p.text)).map(at));
  for (const q of new Set(plays.map(per))) {
    let have = null, ended = null; const list = plays.filter((p) => per(p) === q), over = list.some((p) => /^End (Period|Game)/.test(kind(p)));
    for (const p of list) {
      const t = p.team && String(p.team.id), k = kind(p), x = p.text || ''; if (!(t in n)) continue;
      const ft = /free throw/i.test(x), turn = /turnover/i.test(k), shot = /shot|dunk|layup|tip/i.test(k) && !/block/i.test(k);
      if (tech.has(at(p)) && (ft || (turn && /^\S.* turnover$/.test(x) && !/bad pass|lost ball|travel|\n/i.test(x)))) continue;
      if (ft || turn || shot || /^Offensive Rebound/i.test(k)) { if (t !== have) { n[t]++; have = t; } ended = turn || (shot && p.scoringPlay) || (ft && p.scoringPlay && /(\d) of \1/.test(x)) ? secs(p) : null; }
      else if (/^Defensive Rebound/i.test(k) && t !== have) ended = secs(p);
    }
    if (over && have && ended > 4) n[ids.find((i) => i !== have)]++; // the other team had the ball at the end but did nothing the log records
  }
  return n;
}
// Basketball's team stats, worked out from the box score: the four factors first, then efficiency, shooting and the counts.
// A row has each side's main text, a smaller second one (us2, them2), and v: the two numbers its bars compare, out of `of` or of the larger one.
function hoopStats(j, path, usId, themId) {
  const facts = (id) => {
    const t = ((j.boxscore || {}).teams || []).find((b) => String(b.team.id) === id), s = Object.fromEntries(((t && t.statistics) || []).map((q) => [q.name, q.displayValue]));
    const two = (k) => String(s[`${k}Made-${k}Attempted`] || '').split('-').map(Number), n = (k) => (s[k] == null || s[k] === '' || isNaN(s[k]) ? null : +s[k]), c = j.header.competitions[0].competitors.find((q) => String(q.team.id) === id);
    return { fg: two('fieldGoals'), t3: two('threePointFieldGoals'), ft: two('freeThrows'), pts: +c.score || 0, or: n('offensiveRebounds'), dr: n('defensiveRebounds'), reb: n('totalRebounds'), ast: n('assists'), stl: n('steals'), blk: n('blocks'), to: n('totalTurnovers') ?? n('turnovers'), pf: n('fouls'), paint: n('pointsInPaint') };
  };
  const U = facts(usId), T = facts(themId), both = [U, T];
  if (!both.every((x) => x.fg.length === 2 && x.t3.length === 2 && x.ft.length === 2 && x.or != null && x.dr != null && x.to != null)) return null; // before tip-off ESPN sends season averages instead
  const college = /college/.test(path), ftw = college ? 0.475 : 0.44, est = both.map((x) => Math.max(0, x.fg[1] - x.or + x.to + ftw * x.ft[1])); // the usual share of free throws that end a possession
  const n = college ? countPossessions(j.plays || [], [usId, themId]) : {}, counted = [usId, themId].every((id, i) => n[id] > 0 && Math.abs(n[id] - est[i]) <= 7); // a count far from the estimate means plays are missing
  const mean = (est[0] + est[1]) / 2; both.forEach((x, i) => { x.poss = counted ? n[[usId, themId][i]] : est[i]; x.per = counted ? x.poss : mean; });
  const div = (a, b) => (b > 0 ? a / b * 100 : null), pc = (v, d = 0) => (v == null ? '–' : v.toFixed(d) + '%');
  const row = (label, f, more) => { const a = f(U, T), b = f(T, U); return { label, us: a[1], them: b[1], us2: a[2] ?? '', them2: b[2] ?? '', v: [a[0], b[0]], ...more }; };
  const rate = (v, raw) => [v, pc(v, 1), raw], made = ([m, a]) => [div(m, a), `${m}-${a}`, a ? pc(div(m, a)) : ''], count = (k) => (x) => [x[k], String(x[k] ?? '–')];
  return {
    possessions: Math.round((U.per + T.per) / 2),
    factors: [
      row('Effective FG', (x) => rate(div(x.fg[0] + x.t3[0] / 2, x.fg[1])), { of: 100 }),
      row('Turnovers', (x) => rate(div(x.to, x.poss), x.to), { low: true }),
      row('Off. rebounds', (x, o) => rate(div(x.or, x.or + o.dr), x.or), { of: 100 }),
      row('Free throw rate', (x) => rate(div(x.ft[1], x.fg[1]))),
    ],
    rest: [
      row('Points per 100', (x) => { const v = div(x.pts, x.per); return [v, v == null ? '–' : v.toFixed(1)]; }),
      row('Field goals', (x) => made(x.fg), { of: 100 }), row('3-pointers', (x) => made(x.t3), { of: 100 }), row('Free throws', (x) => made(x.ft), { of: 100 }),
      row('Rebounds', count('reb')), row('Assists', (x) => [x.ast, String(x.ast ?? '–'), x.fg[0] && x.ast != null ? pc(div(x.ast, x.fg[0])) : '']), row('Steals', count('stl')), row('Blocks', count('blk')),
      row('Points in paint', count('paint')), row('Fouls', count('pf'), { low: true }),
    ].filter((q) => q.v[0] != null || q.v[1] != null || !/paint|Fouls/.test(q.label)),
  };
}
// Everything ESPN has on a game: every team stat and every player's line. The games on now if there are any,
// otherwise the main team's latest (or the latest of anyone followed).
async function gameDeep(onlyLeague) {
  const o = await overview();
  const T = o.teams.filter((t) => !onlyLeague || t.league === onlyLeague), isMain = (t) => t.top;
  let pick = T.filter((t) => t.live).sort((a, b) => isMain(b) - isMain(a)).slice(0, 4).map((t) => ({ t, g: t.live }));
  if (!pick.length) pick = T.filter((t) => t.last).sort((a, b) => isMain(b) - isMain(a) || b.last.t - a.last.t).slice(0, 1).map((t) => ({ t, g: t.last }));
  const games = [];
  for (const { t, g } of pick) {
    try {
      const j = await sumRaw(t.league, g.id, g.state === 'in' ? 15 : 3600), x = summarize(j, t.leagueName, LEAGUES[t.league].path, t.id), H = j.header.competitions[0].competitors, themId = String(H.find((c) => String(c.team.id) !== String(t.id)).team.id);
      const st = (id) => (((j.boxscore || {}).teams || []).find((b) => String(b.team.id) === String(id)) || {}).statistics || [], flat = (a) => a.flatMap((q) => (q.stats ? q.stats.map((r) => ({ label: r.displayName || r.label, displayValue: r.displayValue })) : [q]));
      const them = new Map(flat(st(themId)).map((q) => [q.label, q.displayValue]));
      const all = flat(st(t.id)).filter((q) => q.label && q.displayValue != null).map((q) => ({ label: q.label, us: q.displayValue, them: them.get(q.label) ?? '–' }));
      const box = (id) => ((((j.boxscore || {}).players || []).find((b) => String(b.team.id) === String(id)) || {}).statistics || []).map((c) => ({ name: c.name || c.type || '', labels: c.labels || c.names || [], rows: (c.athletes || []).filter((a) => (a.stats || []).length && !a.didNotPlay).map((a) => ({ n: a.athlete.displayName || a.athlete.shortName, s: a.stats, st: !!a.starter })), totals: c.totals || null })).filter((c) => c.rows.length);
      games.push({ ...x, league: t.league, kind: t.sport, all, hoops: t.sport === 'basketball' ? hoopStats(j, LEAGUES[t.league].path, String(t.id), themId) : null, players: { us: box(t.id), them: box(themId) } });
    } catch (e) { games.push({ error: String(e.message || e) }); }
  }
  return { time: new Date().toISOString(), games, partial: !!o.partial || games.some((g) => g.error) };
}
const scoreTtl = {};
// Is this a playoff game? ESPN marks bowls and small tournaments as postseason too, so college games go by their title.
function isPlayoff(lg, slug, note) {
  if (/pro bowl|all-star/i.test(note)) return false;
  if (lg === 'cfb') return /post-season/.test(slug) && /playoff|championship/i.test(note); // not the other bowls, nor a conference title game
  if (['cbb', 'wcbb', 'cbase', 'csoft', 'vball'].includes(lg)) return /\bNCAA\b.*(championship|tournament)|college world series/i.test(note);
  return /post-season|play-in|playoff|mls-cup/i.test(slug);
}
// Every game on a league's scoreboard. The league pages and the Live page share it, so a league is asked for once.
async function allGames(lg) {
  return cached('scores:' + lg, scoreTtl[lg] || 300, async () => {
    const { path: p, q } = LEAGUES[lg], j = await getJson(`https://site.api.espn.com/apis/site/v2/sports/${p}/scoreboard${q ? '?' + q : ''}`);
    const games = (j.events || []).map((e) => {
      const c = e.competitions[0], s = c.status || e.status, side = (h) => { const t = c.competitors.find((x) => x.homeAway === h) || {}, tm = t.team || {}, rk = t.curatedRank && t.curatedRank.current;
        return { id: String(tm.id), abbr: tm.abbreviation, name: tm.shortDisplayName || tm.displayName, color: tm.color ? '#' + tm.color : null, score: t.score, rank: rk > 0 && rk < 26 ? rk : null, record: ((t.records || [])[0] || {}).summary || '', won: !!t.winner }; };
      const sit = c.situation || {};
      return { id: e.id, t: Date.parse(e.date), tba: c.timeValid === false || /^STATUS_(POSTPONED|CANCELED)$/.test(s.type.name || ''), state: s.type.state, detail: s.type.shortDetail, away: side('away'), home: side('home'), tv: (c.broadcasts || []).flatMap((b) => b.names).slice(0, 2).join(', '), note: ((c.notes || [])[0] || {}).headline || '', playoff: isPlayoff(lg, (e.season && e.season.slug) || '', ((c.notes || [])[0] || {}).headline || ''), down: sit.shortDownDistanceText ? sit.shortDownDistanceText + (sit.possessionText ? ' at ' + sit.possessionText : '') : '', ball: sit.possession ? String(sit.possession) : null, redZone: !!sit.isRedZone };
    });
    const mine = new Set((await follows().catch(() => [])).filter((f) => f.league === lg).map((f) => String(f.id)));
    for (const g of games) g.mine = mine.has(g.home.id) || mine.has(g.away.id);
    // with nothing on, look again when the next game is due to start
    const next = Math.min(...games.filter((g) => g.state === 'pre').map((g) => (g.t - Date.now()) / 1000));
    scoreTtl[lg] = games.some((g) => g.state === 'in') ? 25 : Math.max(30, Math.min(300, next));
    return games;
  });
}
async function scores(lg) {
  let games = await allGames(lg); const now = Date.now();
  if (lg === 'cbb' || lg === 'wcbb') { const top = games.filter((g) => g.mine || g.home.rank || g.away.rank); if (top.length) games = top; }
  const order = { in: 0, pre: 1, post: 2 };
  games = games.filter((g) => g.state !== 'post' || now - g.t < 40 * 3600000).sort((a, b) => order[a.state] - order[b.state] || b.mine - a.mine || (a.state === 'post' ? b.t - a.t : a.t - b.t));
  return { league: lg, games };
}
// Every game being played now in the leagues picked under Scoreboards, and followed teams' games in any other league. Sports come in the
// order of LEAGUES; within a league it is followed teams, then ranked ones, then by start time, so games hold their places.
// Games due to start within the hour come along in soon, grouped the same way, for the page to show when it has room.
const SPORT_NAME = { football: 'Football', basketball: 'Basketball', baseball: 'Baseball', hockey: 'Hockey', soccer: 'Soccer', volleyball: 'Volleyball' };
const LEAGUE_TAG = { cfb: 'College', cbb: "Men's", wcbb: "Women's", cbase: 'College', csoft: 'Softball', epl: 'Premier', wsoc: "Women's", msoc: "Men's", vball: 'College' };
// Badge colors, dark enough for white text. No two leagues of one sport share one; men's college is orange and women's purple throughout.
const LEAGUE_COLOR = { nfl: '#2f6fdb', cfb: '#b4541a', cbb: '#b4541a', wcbb: '#8e4cc4', nba: '#cf3341', wnba: '#0f7a86', mlb: '#2f6fdb', nhl: '#5b6f86', cbase: '#b4541a', csoft: '#8e4cc4', mls: '#cf3341', nwsl: '#0f7a86', epl: '#2a7d4f', wsoc: '#8e4cc4', msoc: '#b4541a', vball: '#b4541a' };
async function liveNow() {
  const picked = BOARDS(), mine = new Set((await follows().catch(() => [])).map((f) => f.league)), keys = Object.keys(LEAGUES).filter((k) => picked.includes(k) || mine.has(k)), got = await Promise.all(keys.map((k) => allGames(k).catch(() => null))), missing = keys.filter((k, i) => !got[i]).map((k) => LEAGUES[k].name), now = Date.now();
  if (keys.length && missing.length === keys.length) throw new Error('ESPN is not answering');
  const ranked = (g) => !!(g.home.rank || g.away.rank);
  const bySport = (want) => { const sports = new Map(); keys.forEach((k, i) => {
    const on = (got[i] || []).filter((g) => (g.mine || picked.includes(k)) && want(g)).sort((a, b) => b.mine - a.mine || ranked(b) - ranked(a) || a.t - b.t || a.id - b.id); if (!on.length) return;
    const s = LEAGUES[k].path.split('/')[0]; if (!sports.has(s)) sports.set(s, { sport: s, name: SPORT_NAME[s], games: [] });
    sports.get(s).games.push(...on.map((g) => ({ ...g, league: LEAGUE_TAG[k] || LEAGUES[k].name, leagueColor: LEAGUE_COLOR[k] })));
  }); return [...sports.values()]; }, count = (list) => list.reduce((n, s) => n + s.games.length, 0);
  // when ESPN stops answering the last scoreboard is kept, so a game that began long ago is not taken as still on
  const list = bySport((g) => g.state === 'in' && now - g.t < 10 * 3600000);
  const soon = bySport((g) => g.state === 'pre' && !g.tba && g.t - now <= 3600000 && now - g.t < 1800000); // a late start stays for half an hour
  return { time: new Date().toISOString(), count: count(list), sports: list, soon, soonCount: count(soon), missing };
}

// The normal high and low for a place on a date, from the nearest climate station that has them (NOAA's 30-year normals).
async function usualFor(lat, lon, date) {
  return cached(`usual:${lat.toFixed(2)},${lon.toFixed(2)},${date}`, 7 * 86400, async () => {
    const b = 0.4, past = (+date.slice(0, 4) - 1) + (date.slice(5) === '02-29' ? '-02-28' : date.slice(4));
    const r = await fetch('https://data.rcc-acis.org/MultiStnData', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body: JSON.stringify({ bbox: `${lon - b},${lat - b},${lon + b},${lat + b}`, date: past, meta: ['ll'], elems: [{ name: 'maxt', normal: '1' }, { name: 'mint', normal: '1' }] }), signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('climate service said ' + r.status);
    const ok = ((await r.json()).data || []).map((x) => ({ d: milesAndBearing(lat, lon, x.meta.ll[1], x.meta.ll[0]).miles, hi: parseFloat(x.data[0]), lo: parseFloat(x.data[1]) })).filter((x) => isFinite(x.hi) && isFinite(x.lo)).sort((x, y) => x.d - y.d);
    return ok.length ? { hi: ok[0].hi, lo: ok[0].lo } : null;
  });
}
// The weather at the places picked under Elsewhere.
async function elsewhere() {
  return Promise.all((CFG.elsewhere || []).map(async (p) => {
    try { return { ...await weather(p), name: p.name }; } catch (e) { return { name: p.name, error: String(e.message || e) }; }
  }));
}
// The trips on the calendars, each with the weather there now and, for every day of the stay, the forecast or, when that is
// still too far off, what is usual. Home has room for the days of two trips, so later ones have only their name and dates.
async function tripWeather() {
  const today = localDay(new Date()), list = (await trips()).filter((t) => t.to >= today);
  const out = await Promise.all(list.map(async (t, i) => {
    const trip = { name: t.name, from: t.from, to: t.to, stay: [] };
    if (i > 1) return trip;
    try {
      const w = await weather({ name: t.name, lat: t.lat, lon: t.lon });
      for (let d = t.from > today ? t.from : today; d <= t.to && trip.stay.length < 7; d = localDay(new Date(Date.parse(d + 'T12:00') + 86400000))) trip.stay.push({ date: d, ...w.days.find((x) => x.date === d) });
      await Promise.all(trip.stay.map(async (x) => { if (x.hi == null && x.lo == null) { const u = await usualFor(t.lat, t.lon, x.date).catch(() => null); if (u) Object.assign(x, u, { usual: true }); } }));
      return { ...trip, now: w.now, sky: (w.now && w.now.sky) || (w.days[0] && w.days[0].sky) || null, forecastError: w.forecastError };
    } catch (e) { return { ...trip, error: String(e.message || e) }; }
  }));
  const notes = [...CALS.values()], bad = notes.filter((n) => n.error).length, lost = new Set(notes.flatMap((n) => n.missed || [])).size;
  return { trips: out, trouble: bad ? `${bad > 1 ? bad + ' calendars' : notes.length > 1 ? 'A calendar' : 'Your calendar'} can't be read.` : lost ? `${lost > 1 ? lost + ' places' : 'A place'} on your calendars couldn't be found.` : null };
}

// A year of the lake: the national water site keeps only 30 days, so the year comes from Iowa State's archive of the
// same gauge (every reading since the gauge began), boiled down to each day's low, high and average.
// Where a flight is going, looked up by callsign. First the Virtual Radar Server project's route list, the one behind
// adsb.lol's routes and the routes on a feeder's own map: free, no key, rebuilt every night, one file per airline on GitHub.
// Then, only when the page asks because nothing there fits the plane, adsbdb's list. Either can be out of date, so the page
// checks each route against where the plane is and which way it is going. Private planes (N-numbers) have none to look up.
const VRS = 'https://raw.githubusercontent.com/vradarserver/standing-data/main/';
// One of its files as text, read at most once a day; null when there is no such file
const vrsFile = (file) => cached('vrs:' + file, 24 * 3600, async () => {
  const r = await fetch(VRS + file, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${r.status} from ${new URL(VRS).host}`);
  return '\n' + await r.text();
});
// The row that starts with this code, split into its columns
async function vrsRow(file, code) {
  const t = await vrsFile(file), i = t ? t.indexOf(`\n${code},`) : -1; if (i < 0) return null;
  return [...t.slice(i + 1).split(/\r?\n/, 1)[0].matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] != null ? m[1].replace(/""/g, '"') : m[2]));
}
async function vrsRoute(cs) {
  const [, al, n, tail] = /^([A-Z]{3})0*(\d+)([A-Z]*)$/.exec(cs), num = n + tail, dir = `routes/schema-01/${al[0]}/${al}-`;
  // airlines with over 10,000 routes have a file for each first digit instead of one for all
  const all = await vrsFile(dir + 'all.csv'), row = await vrsRow(dir + (all ? 'all' : num[0]) + '.csv', al + num);
  if (!row || !row[4]) return null;
  const stops = await Promise.all(row[4].split('-').map(async (c) => { const a = await vrsRow(`airports/schema-01/${c[0]}/${c.slice(0, 2)}.csv`, c); return a && { code: a[3] || a[2] || c, city: a[4] || a[1], lat: +a[6], lon: +a[7] }; }));
  if (stops.length < 2 || stops.some((x) => !x || !isFinite(x.lat) || !isFinite(x.lon))) return null;
  const line = await vrsRow('airlines/schema-01/airlines.csv', row[3] || al).catch(() => null);
  return { airline: line ? line[1] : null, stops };
}
const adsbdbRoute = (cs) => cached('route:' + cs, 12 * 3600, async () => {
  try {
    const j = await getJson(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`);
    const f = j.response && j.response.flightroute; if (!f) return null;
    const ap = (a) => ({ code: a.iata_code || a.icao_code, city: a.municipality || a.name, lat: a.latitude, lon: a.longitude });
    return { airline: f.airline ? f.airline.name : null, stops: [ap(f.origin), ap(f.destination)] };
  } catch (e) { if (e.status === 404) return null; throw e; } // not in the list; anything else is tried again
});
async function route(cs, second) {
  cs = String(cs || '').trim().toUpperCase();
  if (DEMO || !/^[A-Z]{3}\d{1,4}[A-Z]{0,2}$/.test(cs)) return { stops: [] };
  return await (second ? adsbdbRoute(cs) : vrsRoute(cs)) || { stops: [] };
}

// The gauge archive's readings for the last so many days, oldest first
async function hads(gauge, back, ms = 60000) {
    const end = new Date(), start = new Date(end.getTime() - back * 86400000), iso = (d) => d.toISOString().slice(0, 16) + 'Z';
    const r = await fetch(`https://mesonet.agron.iastate.edu/cgi-bin/request/hads.py?stations=${encodeURIComponent(gauge)}&sts=${iso(start)}&ets=${iso(end)}&what=txt&delim=comma`, { headers: UA, signal: AbortSignal.timeout(ms) });
    if (!r.ok) throw new Error(`${r.status} from the gauge archive`);
    const lines = (await r.text()).trim().split('\n'), head = lines.shift().split(','), ti = head.indexOf('utc_valid'), vi = head.findIndex((h) => /^H[GP]/.test(h));
    if (ti < 0 || vi < 0) return [];
    return lines.map((ln) => { const f = ln.split(','), t = f[ti].replace(' ', 'T') + 'Z'; return { t, ms: Date.parse(t), ft: parseFloat(f[vi]) }; }).filter((x) => isFinite(x.ft) && x.ft > -900);
}
async function lakeDays(gauge) {
    const by = new Map();
    for (const { ms, ft: v } of await hads(gauge, 366)) {
      const day = new Date(ms).toLocaleDateString('en-CA'), x = by.get(day) || { lo: v, hi: v, sum: 0, n: 0 };
      x.lo = Math.min(x.lo, v); x.hi = Math.max(x.hi, v); x.sum += v; x.n++; by.set(day, x);
    }
    return [...by.entries()].sort().map(([date, x]) => ({ date, lo: +x.lo.toFixed(3), hi: +x.hi.toFixed(3), avg: +(x.sum / x.n).toFixed(3) }));
}
let yearRun = null; // the board and the averages can ask at once: one download serves both
function lakeYear() {
  if (!CFG.lake || !CFG.lake.gauge) return { configured: false, days: [] };
  return yearRun = yearRun || loadYear().finally(() => { yearRun = null; });
}
let nearYearMissing = false; // asked for again sooner when only the second lake's year failed
function loadYear() {
  return cached('lakeyear', nearYearMissing ? 900 : 6 * 3600, async () => {
    const id = CFG.lake.gauge; let days = null;
    for (let i = 0; !days; i++) { // the archive turns away quick repeats, and the page asks for the year only now and then
      try { days = await lakeDays(id); } catch (e) { if (i === 2) throw e; await new Promise((r) => setTimeout(r, 5000)); }
    }
    if (days.length && CFG.lake && CFG.lake.gauge === id) keepYear(days);
    let near = null;
    // tried again after a pause, because this answer is kept for hours and the archive turns away quick repeats
    for (let i = 0; i < 3 && !near && days.length && CFG.lake && CFG.lake.nearGauge; i++) {
      if (i) await new Promise((r) => setTimeout(r, 5000));
      try { near = (await lakeDays(CFG.lake.nearGauge)).map((x) => ({ date: x.date, avg: x.avg })); } catch (e) { if (i === 2) console.log('Second lake, year of readings: ' + e.message); }
    }
    if (near && CFG.lake && CFG.lake.gauge === id && CFG.lake.nearGauge) keepUsual(id + '/' + CFG.lake.nearGauge, days, near);
    nearYearMissing = !!(CFG.lake && CFG.lake.nearGauge) && !near;
    // Rain for the same days: your own station when its archive covers the year, otherwise the climate station (the airport)
    const from = days.length ? days[0].date : null, rain = {};
    let rainSource = null;
    if (from) {
      const h = loadWx(), mine = Object.keys(h).filter((k) => /^\d{4}-/.test(k) && k >= from && h[k].rain != null);
      if (mine.length >= days.length * 0.9) { for (const k of mine) rain[k] = h[k].rain; rainSource = 'your station'; }
      else if (CFG.climateStation) {
        try {
          const j = await getJson(`https://data.rcc-acis.org/StnData?sid=${encodeURIComponent(CFG.climateStation)}&sdate=${from}&edate=${new Date().toLocaleDateString('en-CA')}&elems=pcpn&output=json`);
          for (const [d, p] of j.data || []) rain[d] = p === 'T' ? 0 : p === 'M' ? null : +p;
          rainSource = CFG.climateStation;
        } catch (e) { /* the lake still shows */ }
      }
    }
    for (const x of days) x.rain = rain[x.date] ?? null;
    // rain that fell after the gauge's last reading, so a gauge that stops doesn't take the rain with it
    const rainAfter = days.length ? Object.keys(rain).filter((k) => k > days[days.length - 1].date && rain[k] != null).sort().map((date) => ({ date, rain: rain[date] })) : [];
    return { days, near, rainAfter, since: from, rainSource };
  });
}
// The same readings for a second lake nearby, if one is set, and how far to shift them to line up with the main lake. The two
// sit at different heights: usual is the gap they keep over a year, so the lines part when the lakes do. off is the gap where both
// last reported (a 6-hour average, as the board draws them): if the main gauge stops, the second line carries on from there. That match is kept with the history, because the national water
// site drops readings after 30 days.
async function nearLake(main, hist) {
  const id = CFG.lake.nearGauge; if (!id) return null;
  const key = CFG.lake.gauge + '/' + id, W = 6 * 3600000, was = hist._near && hist._near.key === key ? hist._near : null;
  // The national water site lists some gauges without any readings, though the gauge archive has them
  let obs = [], why = null;
  try { const g = await getJson(`https://api.water.noaa.gov/nwps/v1/gauges/${id}/stageflow`); obs = ((g.observed && g.observed.data) || []).filter((x) => x.primary > -900).map((x) => ({ t: x.validTime, ms: Date.parse(x.validTime), ft: x.primary })); } catch (e) { why = e; }
  for (let i = 0; i < 3 && !obs.length; i++) { // the archive turns away quick repeats, so wait a little between tries
    if (i) await new Promise((r) => setTimeout(r, 3000));
    try { obs = await hads(id, 30, 15000); why = null; break; } catch (e) { why = e; }
  }
  if (why) throw why;
  const avg = (list, end) => { const q = list.filter((x) => x.ms > end - W && x.ms <= end); return q.length ? q.reduce((a, x) => a + x.ft, 0) / q.length : null; };
  let match = was;
  for (let i = main.length - 1; i >= 0; i -= 10) { // back from the main lake's last reading, an hour or so at a time
    const at = main[i].ms, n = avg(obs, at); if (n == null) continue;
    match = { key, off: +(avg(main, at) - n).toFixed(4), t: main[i].t, ft: main[i].ft }; break;
  }
  if (!obs.length) throw new Error('that gauge has no readings in the last 30 days');
  if (!match) throw new Error('the two gauges have no readings from the same time');
  hist._near = match;
  const cut = Date.now() - 8 * 86400000;
  return { name: CFG.lake.nearName || id, off: match.off, usual: hist._usual && hist._usual.key === key ? hist._usual.off : null, matched: match.t, level: obs.filter((x) => x.ms >= cut).map((x) => ({ t: x.t, ft: x.ft })) };
}
let nearError = null; // why the second lake is missing, for the log and the settings page
async function lake() {
  if (!CFG.lake || !CFG.lake.gauge) return { configured: false, level: [], rain: [] };
  return cached('lake', nearError ? 180 : 900, async () => {
    const g = await getJson(`https://api.water.noaa.gov/nwps/v1/gauges/${CFG.lake.gauge}/stageflow`);
    const obs = (g.observed && g.observed.data) || [];
    const cut = Date.now() - 8 * 86400000;
    const good = obs.filter((x) => x.primary > -900).map((x) => ({ t: x.validTime, ms: Date.parse(x.validTime), ft: x.primary }));
    let hist = loadHist(); const newest = good.length ? good[good.length - 1].ms : 0;
    // a gauge that stopped more than a week ago still shows its last day of readings, or its last one if that is all there is
    let level = good.filter((x) => x.ms >= Math.min(cut, newest - 86400000)).map((x) => ({ t: x.t, ft: x.ft })), near = null;
    if (!level.length && hist._near && CFG.lake.nearGauge && hist._near.key === CFG.lake.gauge + '/' + CFG.lake.nearGauge) level = [{ t: hist._near.t, ft: hist._near.ft }];
    try { near = await nearLake(good, hist); nearError = null; } catch (e) { if (nearError !== e.message) console.log('Second lake: ' + e.message); nearError = e.message; } // the lake itself still shows
    { const m = hist._near; hist = loadHist(); if (m) hist._near = m; } // read again: the year may have been added while waiting
    for (const x of obs) if (x.primary > -900) addDay(hist, x.validTime.slice(0, 10), x.primary);
    saveHist(hist);
    if (hist._year !== CFG.lake.gauge) lakeYear().catch(() => { /* tried again at the next update */ });
    let rain = [], rainSource = null;
    try {
      const now = new Date(), months = [[now.getFullYear(), now.getMonth() + 1]];
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      if (now.getDate() < 8) months.unshift([prev.getFullYear(), prev.getMonth() + 1]);
      for (const [y, m] of months) {
        const r = await getJson(`https://mesonet.agron.iastate.edu/api/1/daily.json?network=${CFG.lake.rainNetwork}&station=${CFG.lake.rainStation}&year=${y}&month=${m}`);
        for (const d of r.data || []) if (Date.parse(d.date) >= cut - 86400000) rain.push({ date: d.date, inches: d.precip == null || d.precip < 0 ? 0 : d.precip });
      }
      rainSource = 'Airport gauge';
    } catch (e) { rainSource = null; }
    // Prefer your own rain gauge over the airport's, day by day, wherever the station history has it.
    try {
      const wx = loadWx(), own = [];
      for (let i = 8; i >= 0; i--) { const key = localDay(new Date(Date.now() - i * 86400000)); if (wx[key] && wx[key].rain != null) own.push({ date: key, inches: wx[key].rain }); }
      if (own.length >= 7) { rain = own; rainSource = 'Your gauge'; }
    } catch (e) { /* keep the airport figures */ }
    return { time: new Date().toISOString(), name: CFG.lake.name, units: (g.observed && g.observed.primaryUnits) || 'ft', level, near, rain, rainSource, ranges: lakeRanges(hist) };
  });
}

// A school's athletics calendar (the RSS feed that Sidearm-built athletics sites publish at /calendar.ashx/calendar.rss),
// every sport, plus a live score from ESPN's public scoreboard for followed sports ESPN covers.
// Item titles read "<date> <time> [x] <School>  <Sport> vs|at <Opponent>"; the school's name comes from the feed's own title.
const unesc = (t) => t.replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (item, name) => { const m = item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)); return m ? unesc(m[1].trim()) : ''; };
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function parseCalendar(xml) {
  const games = [], chan = tag(xml.split('<item>')[0], 'title').replace(/\s+Athletics\s*$/i, '').trim();
  const school = chan ? new RegExp(`^${reEsc(chan).replace(/\s+/g, '\\s+')}\\s+(.+?) (vs\\.?|at) (.+)$`, 'i') : null;
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1], title = tag(it, 'title').replace(/^\d{1,2}\/\d{1,2}(\s+\d{1,2}:\d\d\s*[AP]M)?(\s*\[[^\]]*\])?\s*/i, '');
    let t = (school && title.match(school)) || title.match(/University\s+(.+?) (vs\.?|at) (.+)$/);
    // meets and invitationals have no opponent: "<School> Track & Field  Air Force Holiday Open"
    if (!t && chan) { const ev = title.match(new RegExp(`^${reEsc(chan).replace(/\s+/g, '\\s+')}\\s+(.+?)\\s{2,}(.+)$`, 'i')); if (ev && !/radio|show|tv\b/i.test(ev[1])) t = [null, ev[1], 'event', ev[2]]; }
    if (!t) continue;
    const start = tag(it, 'ev:startdate'), allDay = !start.includes('T'), when = Date.parse(allDay ? start + 'T12:00:00' : start);
    if (!isFinite(when)) continue;
    const loc = tag(it, 'ev:location'), r = (tag(it, 'description').split('\\n')[1] || '').trim().match(/^([WLT]),? (.+)$/);
    games.push({ sport: t[1].trim(), when, date: new Date(when).toISOString(), allDay, opponent: tag(it, 's:opponent') || t[3], promo: tag(it, 's:gamepromoname') || null, location: loc, city: loc.split(',')[0].trim(), event: t[2] === 'event', away: /^at$/i.test(t[2]), result: r ? { wl: r[1], score: r[2] } : null });
  }
  // the home city: as set, or the city most "vs" games are played in
  let city = CFG.sportsHomeCity;
  if (!city) { const n = {}; for (const g of games) if (!g.away && !g.event && g.city) n[g.city] = (n[g.city] || 0) + 1; city = Object.keys(n).sort((a, b) => n[b] - n[a])[0] || ''; }
  for (const g of games) g.home = !!city && g.city.toLowerCase() === city.toLowerCase();
  return { school: chan, homeCity: city, games: games.sort((a, b) => a.when - b.when) };
}
async function liveScore(espnPath) {
  const me = await mainTeam(espnPath); if (!me) return null;
  const j = await getJson(`https://site.api.espn.com/apis/site/v2/sports/${espnPath}/teams/${me.id}/schedule`);
  for (const ev of j.events || []) {
    const c = ev.competitions && ev.competitions[0], st = c && c.status && c.status.type;
    if (!st || st.state !== 'in') continue;
    const us = c.competitors.find((x) => String(x.team.id) === String(me.id)), them = c.competitors.find((x) => x !== us);
    const sc = (x) => (x && x.score && (x.score.displayValue ?? x.score.value)) ?? (x && x.score) ?? null;
    return { us: sc(us), them: sc(them), detail: st.shortDetail || st.detail || 'In progress' };
  }
  return null;
}
// ---------- live and recent games (ESPN) ----------
// For each followed sport ESPN covers: the team's schedule says which game is live and which finished last; the game's
// summary has the score, period and clock, each side's leaders, team stats and win probability.
const STAT_PICK = {
  basketball: ['Field Goal %', 'Three Point %', 'Rebounds', 'Assists', 'Turnovers'],
  football: ['Total Yards', 'Passing', 'Rushing', 'Turnovers', '1st Downs', 'Possession'],
  baseball: ['Hits', 'Errors', 'Home Runs', 'Walks', 'Strikeouts'],
  soccer: ['Shots', 'On Goal', 'Possession', 'Corner Kicks', 'Saves'],
  volleyball: ['Kills', 'Aces', 'Blocks', 'Digs', 'Hitting %'],
};
function summarize(j, sportName, espnPath, teamId) {
  const c = j.header.competitions[0], st = c.status.type, id = String(teamId || CFG.sportsTeamId);
  const usC = c.competitors.find((x) => String(x.team.id) === id) || c.competitors[0], themC = c.competitors.find((x) => x !== usC);
  const side = (x) => ({ abbr: x.team.abbreviation, name: x.team.shortDisplayName || x.team.displayName, score: x.score ?? null, color: x.team.color ? '#' + x.team.color : null,
    record: (x.record || []).map((r) => r.summary || r.displayValue)[0] || null, periods: (x.linescores || []).map((l) => l.displayValue ?? l.value) });
  const lead = (teamId) => { const L = (j.leaders || []).find((l) => String(l.team && l.team.id) === String(teamId)); return L ? L.leaders.slice(0, 3).map((cat) => cat.leaders && cat.leaders[0] ? { cat: cat.displayName, short: cat.shortDisplayName || cat.abbreviation || cat.displayName, name: cat.leaders[0].athlete.shortName || cat.leaders[0].athlete.displayName, value: cat.leaders[0].displayValue } : null).filter(Boolean) : []; };
  const kind = espnPath.split('/')[0], want = STAT_PICK[kind] || [];
  const tStats = (teamId) => { const t = ((j.boxscore || {}).teams || []).find((x) => String(x.team.id) === String(teamId)); return new Map(((t && t.statistics) || []).map((x) => [x.label, x.displayValue])); };
  const su = tStats(usC.team.id), sh = tStats(themC.team.id);
  let labels = want.filter((l) => su.has(l)); if (!labels.length) labels = [...su.keys()].slice(0, 5);
  const wp = (j.winprobability || []).slice(-1)[0], usHome = usC.homeAway === 'home';
  // The whole game's win probability, placed by game time: each play's period and clock give how far into the game it came.
  // Sports without a clock (baseball, softball) are spaced by play instead.
  const plays = new Map();
  for (const p of j.plays || []) plays.set(String(p.id), p);
  for (const d of [...(((j.drives || {}).previous) || []), ...(j.drives && j.drives.current ? [j.drives.current] : [])]) for (const p of d.plays || []) plays.set(String(p.id), p);
  const secs = (c) => { const m = String((c && c.displayValue) || '').match(/^(\d+):(\d+)/); return m ? +m[1] * 60 + +m[2] : null; };
  const wps = (j.winprobability || []).map((w) => { const p = plays.get(String(w.playId)); return { pct: usHome ? w.homeWinPercentage : 1 - w.homeWinPercentage - (w.tiePercentage || 0), per: p && p.period ? p.period.number : null, clk: p ? secs(p.clock) : null }; });
  let wpSeries = null, wpPeriods = [];
  if (wps.length > 1) {
    const len = new Map(); // each period's length: the most time its clock showed
    for (const w of wps) if (w.per != null && w.clk != null) len.set(w.per, Math.max(len.get(w.per) || 0, w.clk));
    const timed = wps.filter((w) => w.per != null && w.clk != null).length > wps.length * 0.8 && [...len.values()].every((v) => v > 0);
    let xs;
    if (timed) {
      const pers = [...len.keys()].sort((a, b) => a - b), start = new Map(); let acc = 0;
      for (const n of pers) { start.set(n, acc); acc += len.get(n); }
      let last = 0; xs = wps.map((w) => (last = w.per != null && w.clk != null ? (start.get(w.per) + len.get(w.per) - w.clk) / acc : last));
      wpPeriods = pers.slice(1).map((n) => +(start.get(n) / acc).toFixed(4));
    } else xs = wps.map((w, i) => i / (wps.length - 1));
    // ESPN sometimes lists a few plays out of order: keep the longest run that only moves forward in time, so the line never doubles back
    { const n = xs.length, best = new Array(n).fill(1), prev = new Array(n).fill(-1); let e = 0;
      for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) if (xs[k] <= xs[i] + 1e-9 && best[k] + 1 > best[i]) { best[i] = best[k] + 1; prev[i] = k; } if (best[i] >= best[e]) e = i; }
      const keep = new Set(); for (let i = e; i >= 0; i = prev[i]) keep.add(i);
      for (let i = n - 1; i >= 0; i--) if (!keep.has(i)) { xs.splice(i, 1); wps.splice(i, 1); } }
    if (st.completed && +usC.score !== +themC.score) { const w = +usC.score > +themC.score ? 1 : 0; if (wps[wps.length - 1].pct !== w) { wps.push({ pct: w }); xs.push(1); } } // a finished game ends at its result
    const step = Math.max(1, Math.ceil(wps.length / 240)); wpSeries = [];
    for (let i = 0; i < wps.length; i += step) wpSeries.push([+xs[i].toFixed(4), Math.round(wps[i].pct * 1000) / 10]);
    const L = wps.length - 1; if ((L % step) !== 0) wpSeries.push([+xs[L].toFixed(4), Math.round(wps[L].pct * 1000) / 10]);
  }
  return {
    id: j.header.id, sport: sportName, state: st.state, detail: st.shortDetail || st.detail, completed: !!st.completed, date: c.date,
    us: side(usC), them: side(themC), home: usHome, neutral: !!c.neutralSite, venue: (j.gameInfo && j.gameInfo.venue && j.gameInfo.venue.fullName) || null,
    leaders: { us: lead(usC.team.id), them: lead(themC.team.id) },
    stats: labels.map((l) => ({ label: l, us: su.get(l) ?? '–', them: sh.get(l) ?? '–' })),
    winPct: wpSeries ? Math.round(wpSeries[wpSeries.length - 1][1]) : wp ? Math.round(100 * (usHome ? wp.homeWinPercentage : 1 - wp.homeWinPercentage - (wp.tiePercentage || 0))) : null,
    wpSeries, wpPeriods,
    situation: (j.situation && (j.situation.downDistanceText || j.situation.shortDownDistanceText)) || null,
  };
}
// A team's ESPN schedule. Out of season the default can point at an empty postseason, so fall back to the regular season.
async function teamSchedule(espn, ttl) {
  return cached(`sch:${espn}`, ttl, async () => {
    const me = await mainTeam(espn); if (!me) return { events: [] };
    const base = `https://site.api.espn.com/apis/site/v2/sports/${espn}/teams/${me.id}/schedule`;
    const j = await getJson(base);
    if ((j.events || []).length) return j;
    return getJson(base + '?seasontype=2');
  });
}
async function games() {
  const follow = (CFG.sportsFollow || []).map((f) => ({ name: f.name, espn: f.espn || ESPN[f.name.toLowerCase()] })).filter((f) => f.espn);
  if (!CFG.sportsTeamId || !follow.length) return { configured: false, live: [], last: null };
  const was = (cache.get('games') || {}).v || {}, anyLive = (was.live || []).length;
  return cached('games', keepFor(was), async () => {
    const live = [], done = []; let missed = 0;
    await Promise.all(follow.map(async (f) => {
      try {
        const sch = await teamSchedule(f.espn, anyLive ? 60 : 600);
        for (const ev of sch.events || []) {
          const st = ev.competitions && ev.competitions[0] && ev.competitions[0].status && ev.competitions[0].status.type;
          if (st && st.state === 'in') live.push({ f, ev });
          if (st && st.state === 'post') done.push({ f, ev });
        }
      } catch (e) { missed++; /* not answering, or no ESPN schedule for that sport */ }
    }));
    const sum = async ({ f, ev }, ttl) => summarize(await cached(`gs:${ev.id}`, ttl, () => getJson(`https://site.api.espn.com/apis/site/v2/sports/${f.espn}/summary?event=${ev.id}`)), f.name, f.espn, ((await mainTeam(f.espn)) || {}).id);
    done.sort((a, b) => Date.parse(b.ev.date) - Date.parse(a.ev.date));
    const out = { live: [], last: null, time: new Date().toISOString() };
    for (const g of live) { try { out.live.push(await sum(g, 15)); } catch (e) { missed++; /* summary not ready */ } }
    if (done[0]) { try { out.last = await sum(done[0], 3600); } catch (e) { missed++; } }
    out.partial = partOf(was, missed); return out;
  });
}
// A pretend live game for trying the ticker and stats panel when nothing is on: ?mock=live (one game) or live2 (two),
// built from the most recent real games.
async function gamesMock(kind) {
  const g = await games(); if (!g.last) return g;
  const fake = (x, detail, us, them, wp, sit) => ({ ...x, state: 'in', completed: false, detail, us: { ...x.us, score: String(us) }, them: { ...x.them, score: String(them) }, winPct: wp, situation: sit || null, mock: true, wpSeries: x.wpSeries ? x.wpSeries.filter((q) => q[0] <= 0.78) : null });
  const live = [fake(g.last, '6:12 - 2nd Half', 58, 61, 38)];
  if (kind === 'live2') {
    const other = (CFG.sportsFollow || []).map((f) => ({ name: f.name, espn: f.espn || ESPN[f.name.toLowerCase()] })).find((f) => f.espn && f.name !== g.last.sport && f.espn.startsWith('football'));
    if (other) {
      try {
        const sch = await teamSchedule(other.espn, 600);
        const ev = (sch.events || []).filter((e) => e.competitions[0].status.type.state === 'post').pop();
        if (ev) live.push(fake(summarize(await cached(`gs:${ev.id}`, 3600, () => getJson(`https://site.api.espn.com/apis/site/v2/sports/${other.espn}/summary?event=${ev.id}`)), other.name, other.espn), '8:41 - 3rd', 24, 17, 71, '2nd & 7 at FSU 42'));
      } catch (e) { /* one game is enough */ }
    }
  }
  return { ...g, live };
}
async function sports() {
  if (!CFG.sportsFeed && !process.env.SPORTS_FEED_FILE) return { configured: false, sports: [] };
  return cached('sports', 120, async () => {
    const src = process.env.SPORTS_FEED_FILE;
    const xml = src ? fs.readFileSync(src, 'utf8') : await cached('sportsFeed', 1800, async () => (await getBuf(CFG.sportsFeed)).buf.toString('utf8'));
    const cal = parseCalendar(xml), games = cal.games, now = Date.now(), by = new Map();
    for (const g of games) { if (!by.has(g.sport)) by.set(g.sport, []); by.get(g.sport).push(g); }
    const follow = (CFG.sportsFollow || []).map((f) => f.name.toLowerCase()), out = [];
    for (const [name, list] of by) {
      const ahead = list.filter((g) => !g.result && g.when > now - (g.allDay ? 86400000 : 4 * 3600000));
      const done = list.filter((g) => g.result);
      const row = { name, followed: follow.includes(name.toLowerCase()), next: ahead[0] || null, nextHome: ahead.find((g) => g.home) || null, upcoming: ahead.slice(0, 30), today: list.filter((g) => localDay(new Date(g.when)) === localDay(new Date())), last: done[done.length - 1] || null, live: null };
      const f = (CFG.sportsFollow || []).find((x) => x.name.toLowerCase() === name.toLowerCase()), espn = f && (f.espn || ESPN[f.name.toLowerCase()]);
      if (f && espn && CFG.sportsTeamId && row.next && !row.next.allDay && row.next.when < now + 15 * 60000) {
        try { row.live = await liveScore(espn); } catch (e) { row.liveError = String(e.message || e); }
      }
      out.push(row);
    }
    out.sort((a, b) => (b.followed - a.followed) || ((a.next ? a.next.when : 9e15) - (b.next ? b.next.when : 9e15)));
    return { time: new Date().toISOString(), team: CFG.sportsTeamName || cal.school || 'Sports', homeCity: cal.homeCity, sports: out };
  });
}

// Plane sources, tried in order until one answers: your own receiver (adsb.url) if set, then the public networks.
// Your own receiver is read every second, which is how often it writes a new file; the networks keep their slower pace.
const planesMiles = () => Math.max(CFG.adsb.mapMiles || 16, CFG.adsb.planesMiles || 75); // from the middle of the Planes page's map to its top
function planeSources() {
  const nm = Math.min(250, Math.max(Math.ceil(watchCfg().miles / 1.15078) + 2, Math.ceil(planesMiles() * 1.45))); // nautical miles, enough to reach the corners of the wide Planes map
  const nets = [].concat(CFG.adsb.networks || CFG.adsb.network || []).filter(Boolean);
  return (CFG.adsb.url ? [{ name: 'receiver', url: CFG.adsb.url, own: true }] : []).concat(nets.map((u) => ({
    name: new URL(u).hostname.replace(/^(api|opendata)\./, ''), own: false,
    url: u.replace('{lat}', CFG.home.lat).replace('{lon}', CFG.home.lon).replace('{nm}', nm).replace('{mi}', Math.ceil(nm * 1.15078)),
  })));
}
let planeErrLogged = 0;
// ---------- planes worth calling out ----------
// The plane networks mark military and unusual aircraft; heavy jets and helicopters come from the plane's own broadcast.
// The list is yours: a tail number (N628TS), the start of a callsign (NASA, RCH) or an aircraft type (B52).
const watchCfg = () => ({ emergency: true, military: true, rare: true, jets: true, heavy: true, helicopter: false, miles: 25, seconds: 20, list: [], ...(CFG.watch || {}) });
const HEAVY = /^(A124|A225|A3[0345]\w|A38\w|B74\w|B76\w|B77\w|B78\w|BLCF|C5M?|C17|DC10|K35\w|KC\w+|MD11|E3\w\w|B52|B1|B2)$/;
const TYPE_NAME = { CRJ2: 'Bombardier CRJ-200', CRJ7: 'Bombardier CRJ-700', CRJ9: 'Bombardier CRJ-900', E170: 'Embraer 170', E75S: 'Embraer 175', E75L: 'Embraer 175', A124: 'Antonov An-124', A332: 'Airbus A330', A333: 'Airbus A330', A339: 'Airbus A330neo', A359: 'Airbus A350', A35K: 'Airbus A350-1000', A388: 'Airbus A380', B744: 'Boeing 747-400', B748: 'Boeing 747-8', B752: 'Boeing 757', B753: 'Boeing 757-300', B762: 'Boeing 767', B763: 'Boeing 767-300', B764: 'Boeing 767-400', B772: 'Boeing 777-200', B77L: 'Boeing 777 freighter', B77W: 'Boeing 777-300', B788: 'Boeing 787-8', B789: 'Boeing 787-9', B78X: 'Boeing 787-10', BLCF: 'Boeing Dreamlifter', MD11: 'McDonnell Douglas MD-11', DC10: 'DC-10',
  C5M: 'C-5 Galaxy', C17: 'C-17 Globemaster', C130: 'C-130 Hercules', C30J: 'C-130J Super Hercules', K35R: 'KC-135 Stratotanker', KC46: 'KC-46 Pegasus', B52: 'B-52 Stratofortress', B1: 'B-1 Lancer', B2: 'B-2 Spirit', E3TF: 'E-3 Sentry', E3CF: 'E-3 Sentry', E6: 'E-6 Mercury', P3: 'P-3 Orion', P8: 'P-8 Poseidon', U2: 'U-2', F15: 'F-15 Eagle', F16: 'F-16 Fighting Falcon', F18S: 'F/A-18 Super Hornet', F18H: 'F/A-18 Hornet', F22: 'F-22 Raptor', F35: 'F-35 Lightning II', A10: 'A-10 Thunderbolt II', T38: 'T-38 Talon', TEX2: 'T-6 Texan II', HAWK: 'T-45 Goshawk', V22: 'V-22 Osprey', H60: 'Black Hawk or Seahawk', H47: 'CH-47 Chinook', H64: 'AH-64 Apache', H53S: 'CH-53 Super Stallion', EC45: 'UH-72 Lakota or EC145', AS65: 'MH-65 Dolphin', BE20: 'King Air 200', BE30: 'King Air 300', WB57: 'NASA WB-57', GLF4: 'Gulfstream IV', GLF5: 'Gulfstream V' };
// Few of these still fly, or only one or two were ever made. The networks' own "interesting" mark covers only a few dozen planes, so this adds to it.
const RARE = new Set('A124 A225 A3ST A337 BLCF B74S B29 B17 B24 B25 B26 P51 P82 P47 P40 P38 P39 P63 CORS HCAT WCAT ZERO TBM SBD SPIT HURI CONI L101 DC2 DC3 DC4 DC6 DC7 C46 C97 L10 L18 L188 LANC MOSQ ME09 ME62 F86 SSAB F104 F4 T33 MG15 MG17 MG19 MG21 MG23 MG25 MG29 METR VAMP HUNT CAT U2 WB57 B52 B1 B2 E6 SGUP B720 B721 PRTS WHKN WHK2 SLCH'.split(' '));
// The bigger business jets and the newest long-haul airliners.
const JETS = new Set('ASTR G150 G159 G250 G280 GALX GLF2 GLF3 GLF4 GLF5 GLF6 GA3C GA4C GA5C GA6C GA7C GA8C GL5T GLEX GL7T CL60 F2TH F900 FA6X FA7X FA8X E35L A359 A35K A388 B788 B789 B78X'.split(' '));
const TYPE_LISTS = { rare: RARE, jets: JETS };
// Every aircraft type and its code, from the open tar1090 database, for the search in settings and the names on alerts.
let PLANE_TYPES = null;
// The list as edited on the settings page. Only the changes are saved, so later additions to the built-in list still arrive.
const listTypes = (W, k) => [...TYPE_LISTS[k]].filter((x) => !(W[k + 'Drop'] || []).includes(x)).concat((W[k + 'Add'] || []).filter((x) => !TYPE_LISTS[k].has(x)));
const onList = (W, k, t) => !(W[k + 'Drop'] || []).includes(t) && (TYPE_LISTS[k].has(t) || (W[k + 'Add'] || []).includes(t));
const NICK = { A10: 'warthog', H60: 'blackhawk seahawk jayhawk pave hawk', B52: 'buff', B1: 'bone', B2: 'stealth bomber', F16: 'viper', C130: 'herc', C30J: 'herc', V22: 'tiltrotor', B748: 'jumbo jet', B744: 'jumbo jet', A388: 'superjumbo', DC3: 'c-47 skytrain gooney bird', U2: 'dragon lady spy plane', T38: 'thunderbirds', F18S: 'blue angels', C172: 'cessna skyhawk', EC45: 'lakota', AS65: 'coast guard dolphin', H47: 'chinook' };
const prettyType = (s) => String(s).replace(/&amp[;,]?/g, '&').replace(/LOCKHED/, 'LOCKHEED').replace(/^GULFSTREAM AEROSPACE /, '').replace(/^MCDONNELL/, 'McDonnell').replace(/^DE HAV/, 'De HAV').replace(/[A-Z]{4,}/g, (w) => w[0] + w.slice(1).toLowerCase()).trim();
async function planeTypes() {
  if (PLANE_TYPES) return PLANE_TYPES;
  const file = path.join(DATA, 'plane-types.json'); let old = null; try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first run */ }
  if (!old || Date.now() - old.t > 60 * 86400000) {
    try {
      const { buf } = await getBuf('https://raw.githubusercontent.com/wiedehopf/tar1090-db/master/db/icao_aircraft_types2.js'), j = JSON.parse(zlib.gunzipSync(buf).toString('utf8')), list = {};
      for (const [k, v] of Object.entries(j)) if (/^[A-Z0-9]{2,4}$/.test(k) && v && v[0]) list[k] = prettyType(v[0]);
      if (Object.keys(list).length < 500) throw new Error('the aircraft type list changed'); old = { t: Date.now(), list };
      try { fs.writeFileSync(file, JSON.stringify(old)); } catch (e) { /* optional */ }
    } catch (e) { if (!old) throw e; }
  }
  return (PLANE_TYPES = old.list);
}
const typeName = (t) => TYPE_NAME[t] || (PLANE_TYPES && PLANE_TYPES[t]) || null;
// "b52", "B-52", "warthog" and "boeing 747" all find what you'd expect: each word must start a word of the name, or the code
async function findTypes(q) {
  const list = await planeTypes(), flat = (x) => x.toLowerCase().replace(/(?<=\b[a-z]{1,3})-(?=\d)/g, ''), words = flat(q).split(/\s+/).filter(Boolean);
  return Object.entries(list).map(([code, name]) => { const c = code.toLowerCase(), hay = ' ' + flat([name, TYPE_NAME[code] || '', NICK[code] || ''].join(' ')); if (!words.every((w) => c.startsWith(w) || hay.includes(' ' + w) || hay.includes('-' + w))) return null; return { code, name: TYPE_NAME[code] || name, s: (words.some((w) => w === c) ? 50 : 0) + (TYPE_NAME[code] ? 20 : 0) + (NICK[code] || RARE.has(code) || JETS.has(code) ? 12 : 0) + (words.every((w) => (hay + ' ').includes(' ' + w + ' ')) ? 15 : 0) }; }).filter(Boolean).sort((a, b) => b.s - a.s || a.name.localeCompare(b.name, 'en', { numeric: true })).slice(0, 30).map(({ code, name }) => ({ code, name }));
}
function watchOf(a, W) {
  const sq = String(a.squawk || ''), hex = parseInt(String(a.hex || '').replace('~', ''), 16), t = String(a.t || '').toUpperCase(), fl = String(a.flight || '').trim().toUpperCase(), reg = String(a.r || '').toUpperCase().replace(/-/g, '');
  if (W.emergency && /^7[567]00$/.test(sq)) return { kind: 'emergency', word: { 7500: 'Hijack code', 7600: 'Radio failure', 7700: 'Emergency' }[sq] };
  if (W.list.some((q) => { const k = String(q).toUpperCase().replace(/-/g, ''); return k && (k === reg || k === t || fl.startsWith(k)); })) return { kind: 'list', word: 'On your list' };
  if (W.military && ((a.dbFlags & 1) || (hex >= 0xadf7c8 && hex <= 0xafffff))) return { kind: 'military', word: 'Military' };
  if (W.rare && (onList(W, 'rare', t) || ((a.dbFlags & 2) && !(W.rareDrop || []).includes(t)))) return { kind: 'rare', word: 'Rare aircraft' };
  if (W.jets && onList(W, 'jets', t)) return { kind: 'jets', word: 'Favorites' };
  if (W.heavy && (a.category === 'A5' || HEAVY.test(t))) return { kind: 'heavy', word: 'Heavy jet' };
  if (W.helicopter && a.category === 'A7') return { kind: 'helicopter', word: 'Helicopter' };
  return null;
}
// A source that refuses or fails is left alone until it is due again: its own reset time when it gives one,
// otherwise 10 seconds, doubling on each failure up to 15 minutes.
const planeRest = new Map();
// adsb.lol answers each address 500 times a day (the day turns over at midnight UTC), so as the backup it is read every
// 30 seconds, and once half the day's reads are gone, only as often as the rest will last until the reset.
const BACKUP_GAP = 30, DAILY = { 'adsb.lol': 500 };
const planeNext = new Map(); // when each source with a daily limit may be read again
function paceDaily(src, headers) {
  if (!DAILY[src.name]) return;
  const num = (h) => { const v = headers.get(h); return v == null || !Number.isFinite(+v) ? null : +v; };
  const left = num('x-ratelimit-remaining'), reset = num('x-ratelimit-reset') || 86400 - (Date.now() / 1000) % 86400;
  const gap = left == null ? 60 : left > DAILY[src.name] / 2 ? BACKUP_GAP : Math.max(BACKUP_GAP, reset / Math.max(1, left));
  planeNext.set(src.name, Date.now() + gap * 1000);
}
// How many times each public network was asked each day, and how often it refused: shown on the settings page, with a
// line in the log for each finished day.
const PLANE_COUNTS = path.join(DATA, 'plane-requests.json');
let planeCounts = {}, planeCountsSaved = Date.now(); try { planeCounts = JSON.parse(fs.readFileSync(PLANE_COUNTS, 'utf8')); } catch (e) { /* first run */ }
const countText = (day) => Object.entries(day).map(([n, c]) => `${c.asked.toLocaleString('en-US')} to ${n}${c.refused ? ` (${c.refused.toLocaleString('en-US')} refused)` : ''}`).join(', ');
function countPlaneRead(name, refused) {
  const today = ymd(new Date()), days = Object.keys(planeCounts).sort(), last = days[days.length - 1];
  if (!planeCounts[today]) {
    if (last) console.log(`Plane requests on ${last.slice(0, 4)}-${last.slice(4, 6)}-${last.slice(6)}: ${countText(planeCounts[last])}`);
    planeCounts[today] = {}; for (const d of days.slice(0, -61)) delete planeCounts[d];
  }
  const c = planeCounts[today][name] = planeCounts[today][name] || { asked: 0, refused: 0 };
  if (refused) c.refused++; else c.asked++;
  if (Date.now() - planeCountsSaved > 60000) { planeCountsSaved = Date.now(); try { fs.writeFileSync(PLANE_COUNTS, JSON.stringify(planeCounts)); } catch (e) { /* optional */ } }
}
// Today's count, and the total of up to 30 finished days
function planeRequests() {
  const today = ymd(new Date()), past = Object.keys(planeCounts).filter((d) => d !== today).sort().slice(-30), sum = {};
  for (const d of past) for (const [n, c] of Object.entries(planeCounts[d])) { const t = sum[n] = sum[n] || { asked: 0, refused: 0 }; t.asked += c.asked; t.refused += c.refused; }
  return { today: countText(planeCounts[today] || {}), days: past.length, past: countText(sum) };
}
const waitText = (ms) => { const s = Math.ceil(ms / 1000); return s < 90 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h`; };
async function fetchPlanes(src) {
  const rest = planeRest.get(src.name);
  if (rest && Date.now() < rest.until) throw new Error(`${rest.why}, trying again in ${waitText(rest.until - Date.now())}`);
  try {
    if (!src.own) countPlaneRead(src.name);
    const r = await fetch(src.url, { headers: UA, signal: AbortSignal.timeout(src.own ? 5000 : 15000) });
    if (!src.own && r.status === 429) countPlaneRead(src.name, true);
    paceDaily(src, r.headers);
    if (!r.ok) {
      const wait = Number(r.headers.get('retry-after')) || Number(r.headers.get('x-ratelimit-reset')) || 0;
      const e = new Error(r.status === 429 ? (wait > 3600 ? "the day's requests are used up" : 'asked too often') : `${r.status} error`); e.wait = wait; throw e;
    }
    planeRest.delete(src.name);
    return await r.json();
  } catch (e) {
    if (src.own) throw e; // your own receiver is always retried
    const n = (rest ? rest.n : 0) + 1, wait = e.wait ? e.wait * 1000 : Math.min(900, 10 * 2 ** (n - 1)) * 1000;
    planeRest.set(src.name, { n, until: Date.now() + wait, why: e.message });
    throw e;
  }
}
// Each answer says how old its positions are, so the arrows keep gliding from where the planes were when they were read.
const NET_GAP = () => Math.max(2, CFG.adsb.networkSeconds || 5);
let planesKeep = 0; // seconds the latest answer is kept. A second's worth is a little under one, so a board asking every second always gets a new one
let lastPlanes = null; // the last good answer, shown for up to 5 minutes when nothing newer can be had
async function planes() {
  const v = await readPlanes();
  return v.time ? { ...v, age: Math.round((Date.now() - Date.parse(v.time)) / 100) / 10 } : v;
}
async function readPlanes() {
  const sources = planeSources();
  if (!sources.length) return { configured: false, planes: [], noPosition: [] };
  return cached('planes', planesKeep, async () => {
    planesKeep = sources.length === 1 && sources[0].own ? 2 : NET_GAP(); // unless the receiver answers, below
    const fails = [], last = lastPlanes, lastAge = last ? Date.now() - Date.parse(last.time) : Infinity;
    for (const src of sources) {
      let j;
      // a backup with a daily limit isn't read again until it is due
      if (Date.now() < (planeNext.get(src.name) || 0) && Date.now() >= ((planeRest.get(src.name) || {}).until || 0)) {
        if (last && lastAge < 300000) return last;
        fails.push(`${src.name}: next read in ${waitText(planeNext.get(src.name) - Date.now())}`); continue;
      }
      try { j = await fetchPlanes(src); } catch (e) {
        if (src.own && last && !last.network && Date.now() - Date.parse(last.time) < 5000) { planesKeep = 0.7; return last; } // one missed read: ask it again before turning to a network
        fails.push(`${src.name}: ${e.message}`); continue;
      }
      if (src.own) planesKeep = 0.7;
      const planes = [], noPosition = [], W = watchCfg();
      for (const a of j.aircraft || j.ac || []) {
        if (a.seen != null && a.seen > 60) continue;
        if (a.alt_baro === 'ground') continue; // parked and taxiing aircraft only clutter the map
        const base = { hex: a.hex, flight: (a.flight || '').trim() || null, alt: typeof a.alt_baro === 'number' ? a.alt_baro : (a.alt_baro === 'ground' ? 0 : null), speed: a.gs == null ? null : Math.round(a.gs), track: a.track ?? null, vrate: a.baro_rate ?? a.geom_rate ?? null, type: a.t || null, rssi: a.rssi ?? null, squawk: a.squawk || null, reg: a.r || null, posAge: a.seen_pos || 0, typeName: typeName(a.t), watch: watchOf(a, W) };
        if (typeof a.lat === 'number' && typeof a.lon === 'number') {
          const d = milesAndBearing(CFG.home.lat, CFG.home.lon, a.lat, a.lon);
          planes.push({ ...base, lat: a.lat, lon: a.lon, miles: +d.miles.toFixed(1), bearing: Math.round(d.bearing) });
        } else if (a.rssi != null && src.own) noPosition.push(base); // signal strength only means something on your own antenna
      }
      planes.sort((x, y) => x.miles - y.miles);
      noPosition.sort((x, y) => y.rssi - x.rssi);
      if (fails.length && Date.now() - planeErrLogged > 60000) { planeErrLogged = Date.now(); console.log(`Planes: using ${src.name}; failed first: ${fails.join('; ')}`); }
      return lastPlanes = { configured: true, network: src.own ? null : src.name, fellBack: fails.length ? fails.map((f) => f.split(':')[0]) : null, time: new Date().toISOString(), ringMiles: CFG.adsb.ringMiles, planes, noPosition: noPosition.slice(0, 5) };
    }
    if (last && lastAge < 300000) return last;
    if (Date.now() - planeErrLogged > 60000) { planeErrLogged = Date.now(); console.log('Planes: no source answered: ' + fails.join('; ')); }
    return { configured: true, error: fails.join('; '), network: sources.map((x) => x.name).join(', '), ringMiles: CFG.adsb.ringMiles, planes: [], noPosition: [] };
  });
}

// ---------- airport delays ----------
// The FAA's own status board (nasstatus.faa.gov): ground stops, ground delay programs, arrival and departure delays,
// closures and de-icing, plus the day's plan for what may come next. It lists only airports with something going on,
// so the big ones below are drawn as running normally when it doesn't mention them.
const HUBS = { ATL: [33.64, -84.43, 'Atlanta'], BOS: [42.36, -71.01, 'Boston'], BWI: [39.18, -76.67, 'Baltimore'], CLE: [41.41, -81.85, 'Cleveland'], CLT: [35.21, -80.94, 'Charlotte'], CVG: [39.05, -84.67, 'Cincinnati'], DCA: [38.85, -77.04, 'Reagan'], DEN: [39.86, -104.67, 'Denver'], DFW: [32.9, -97.04, 'Dallas'], DTW: [42.21, -83.35, 'Detroit'], EWR: [40.69, -74.17, 'Newark'], FLL: [26.07, -80.15, 'Fort Lauderdale'], IAD: [38.94, -77.46, 'Dulles'], IAH: [29.98, -95.34, 'Houston'], JFK: [40.64, -73.78, 'Kennedy'], LAS: [36.08, -115.15, 'Las Vegas'], LAX: [33.94, -118.41, 'Los Angeles'], LGA: [40.78, -73.87, 'LaGuardia'], MCO: [28.43, -81.31, 'Orlando'], MDW: [41.79, -87.75, 'Midway'], MEM: [35.04, -89.98, 'Memphis'], MIA: [25.79, -80.29, 'Miami'], MSP: [44.88, -93.22, 'Minneapolis'], MSY: [29.99, -90.26, 'New Orleans'], ORD: [41.98, -87.9, "O'Hare"], PDX: [45.59, -122.6, 'Portland'], PHL: [39.87, -75.24, 'Philadelphia'], PHX: [33.43, -112.01, 'Phoenix'], PIT: [40.49, -80.23, 'Pittsburgh'], SAN: [32.73, -117.19, 'San Diego'], SEA: [47.45, -122.31, 'Seattle'], SFO: [37.62, -122.38, 'San Francisco'], SLC: [40.79, -111.98, 'Salt Lake City'], STL: [38.75, -90.37, 'St. Louis'], TPA: [27.98, -82.53, 'Tampa'], RDU: [35.88, -78.79, 'Raleigh'], BNA: [36.12, -86.68, 'Nashville'], AUS: [30.19, -97.67, 'Austin'], DAL: [32.85, -96.85, 'Love Field'], HOU: [29.65, -95.28, 'Hobby'], OAK: [37.72, -122.22, 'Oakland'], SJC: [37.36, -121.93, 'San Jose'], SMF: [38.7, -121.59, 'Sacramento'], MCI: [39.3, -94.71, 'Kansas City'], IND: [39.72, -86.29, 'Indianapolis'], JAX: [30.49, -81.69, 'Jacksonville'], ABQ: [35.04, -106.61, 'Albuquerque'] };
const mins = (t) => { if (typeof t === 'number') return t; const s = String(t || ''), h = +(s.match(/(\d+)\s*hour/) || [])[1] || 0, m = +(s.match(/(\d+)\s*min/) || [])[1] || 0; return h || m ? h * 60 + m : /^\d+(\.\d+)?$/.test(s) ? +s : null; };
function delayWhy(t) {
  t = String(t || '').trim(); if (!t) return '';
  if (!/:/.test(t)) return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  const W = [[/THUNDER|TSTM/i, 'thunderstorms'], [/SNOW|ICE/i, 'snow and ice'], [/LOW (CIG|CEIL|VIS)/i, 'low clouds'], [/WIND/i, 'wind'], [/WX|WEATHER/i, 'weather'], [/VOL/i, 'heavy traffic'], [/RWY|RUNWAY/i, 'runway'], [/EQUIP/i, 'equipment'], [/STAFF/i, 'staffing'], [/MIT|MINIT|STOP|TM INIT|TBFM/i, 'traffic spacing']], hit = W.filter(([r]) => r.test(t)).map((x) => x[1]);
  const s = [...new Set(hit)].slice(0, 2).join(', '); return s ? s.charAt(0).toUpperCase() + s.slice(1) : t.split(':').pop();
}
const DELAYF = path.join(DATA, 'delay-history.json');
let DHIST = null; // how long each airport's delay has been over the last few hours, to tell better from worse
async function delays() {
  return cached('delays', 120, async () => {
    const [ev, plan] = await Promise.all([getJson('https://nasstatus.faa.gov/api/airport-events'), getJson('https://nasstatus.faa.gov/api/operations-plan').catch(() => null)]);
    if (!Array.isArray(ev)) throw new Error('the FAA status page changed');
    if (!DHIST) { try { DHIST = JSON.parse(fs.readFileSync(DELAYF, 'utf8')); } catch (e) { DHIST = {}; } }
    const now = Date.now(), over = (e) => e && e.endTime && Date.parse(e.endTime) < now, list = [], ice = [];
    for (const a of ev) {
      const id = a.airportId, hub = HUBS[id], base = { id, name: hub ? hub[2] : String(a.airportLongName || id).replace(/ (International|Intl|Regional|Airport).*$/, ''), lat: hub ? hub[0] : +a.latitude, lon: hub ? hub[1] : +a.longitude };
      if (a.deicing && !(Date.parse(a.deicing.expTime) < now)) ice.push(id);
      const gs = !over(a.groundStop) && a.groundStop, gd = !over(a.groundDelay) && a.groundDelay, cl = !over(a.airportClosure) && a.airportClosure;
      const ad = [a.departureDelay, a.arrivalDelay].filter(Boolean).map((x) => { const r = x.arrivalDeparture || {}, lo = mins(r.min), hi = mins(r.max), avg = lo != null && hi != null ? (lo + hi) / 2 : mins(x.averageDelay); return { way: /arr/i.test(r.type || '') || x === a.arrivalDelay ? 'Arrivals' : 'Departures', lo, hi, avg, trend: String(r.trend || x.trend || '').toLowerCase(), why: delayWhy(x.reason) }; }).sort((x, y) => (y.avg || 0) - (x.avg || 0));
      let it = null;
      if (cl && hub) it = { ...base, kind: 'closed', why: 'Airport closed', until: cl.endTime };
      else if (gs) it = { ...base, kind: 'stop', why: delayWhy(gs.impactingCondition || gs.reason), until: gs.endTime || null, more: gs.probabilityOfExtension ? String(gs.probabilityOfExtension).toLowerCase() : null, avg: gd ? mins(gd.avgDelay) : null };
      else if (gd) it = { ...base, kind: 'program', avg: mins(gd.avgDelay), max: mins(gd.maxDelay), why: delayWhy(gd.impactingCondition), from: Date.parse(gd.startTime) > now ? gd.startTime : null, until: gd.endTime };
      else if (ad.length) it = { ...base, kind: 'delay', ...ad[0], faaTrend: ad[0].trend };
      if (!it) continue;
      // better or worse: the FAA says so for some; for the rest, compare with what it said up to two hours ago
      const h = (DHIST[id] = (DHIST[id] || []).filter((q) => now - q[0] < 6 * 3600000)); if (it.avg != null && (!h.length || h[h.length - 1][1] !== it.avg || now - h[h.length - 1][0] > 900000)) h.push([now, it.avg]);
      const past = h.find((q) => now - q[0] < 2 * 3600000 + 60000), d = past && it.avg != null ? it.avg - past[1] : 0;
      it.trend = /incr/.test(it.faaTrend || '') ? 'worse' : /decr/.test(it.faaTrend || '') ? 'better' : past && now - past[0] > 600000 ? (d >= 5 ? 'worse' : d <= -5 ? 'better' : 'steady') : null;
      if (past && Math.abs(d) >= 5) it.change = { min: Math.round(d), since: past[0] };
      list.push(it);
    }
    for (const id of Object.keys(DHIST)) if (!list.some((x) => x.id === id) && !DHIST[id].some((q) => now - q[0] < 6 * 3600000)) delete DHIST[id];
    try { fs.writeFileSync(DELAYF, JSON.stringify(DHIST)); } catch (e) { /* optional */ }
    const rank = (x) => (x.kind === 'closed' ? 1e5 : x.kind === 'stop' ? 1e4 : 0) + (x.avg || 0); list.sort((a, b) => rank(b) - rank(a));
    // the day's plan, such as "AFTER 2000 -BOS GROUND STOP/DELAY PROGRAM POSSIBLE" (times are UTC)
    const utc = (t) => { const m = String(t).match(/(?:(\d\d)\/)?(\d\d)(\d\d)$/); if (!m) return null; const x = new Date(now); x.setUTCHours(+m[2], +m[3], 0, 0); if (m[1]) { while (x.getUTCDate() !== +m[1]) x.setUTCDate(x.getUTCDate() + 1); } else if (x.getTime() < now - 6 * 3600000) x.setUTCDate(x.getUTCDate() + 1); return x.toISOString(); };
    const next = []; for (const p of (plan && plan.terminalPlanned) || []) {
      const m = String(p.event || '').match(/^-?\s*([A-Z0-9/ ]+?)\s+(GROUND STOP\/(?:GROUND )?DELAY PROGRAMS?|GROUND STOPS?|(?:GROUND )?DELAY PROGRAMS?)\s*(POSSIBLE|PROBABLE|EXPECTED|LIKELY)?/); if (!m) continue;
      const w = String(p.time || '').trim(), t = w.match(/^(AFTER|UNTIL)\s+(\S+)/), at = t ? utc(t[2]) : null; if (t && t[1] === 'UNTIL' && at && Date.parse(at) < now) continue;
      for (const id of m[1].split(/[/ ]+/).filter((x) => /^[A-Z]{3}$/.test(x))) if (!list.some((x) => x.id === id && x.kind !== 'delay')) next.push({ id, name: (HUBS[id] || [])[2] || id, what: /STOP\/|STOP.*DELAY/.test(m[2]) ? 'stop or delays' : /STOP/.test(m[2]) ? 'ground stop' : 'delays', odds: (m[3] || 'possible').toLowerCase(), when: t ? t[1].toLowerCase() : null, at });
    }
    return { time: new Date().toISOString(), list, next, ice, hubs: Object.entries(HUBS).map(([id, h]) => [id, h[0], h[1]]) };
  });
}

function moon() {
  const syn = 29.530588853, ref = Date.UTC(2000, 0, 6, 18, 14); // a known new moon
  const age = (((Date.now() - ref) / 86400000) % syn + syn) % syn;
  const lit = Math.round((1 - Math.cos(2 * Math.PI * age / syn)) / 2 * 100);
  const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  const idx = age < 1 ? 0 : age < 6.4 ? 1 : age < 8.4 ? 2 : age < 13.8 ? 3 : age < 15.8 ? 4 : age < 21.1 ? 5 : age < 23.1 ? 6 : age < 28.5 ? 7 : 0;
  const daysToFull = ((syn / 2 - age) + syn) % syn;
  return { age: +age.toFixed(1), lit, name: names[idx], waxing: age < syn / 2, daysToFull: +daysToFull.toFixed(1) };
}

// Map pictures, fetched here so the page never loads from another site.
const wms = (b, w, h) => `SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG:4326&BBOX=${b.w},${b.s},${b.e},${b.n}&WIDTH=${w}&HEIGHT=${h}`;
function localBox() { const k = Math.cos(CFG.home.lat * Math.PI / 180), dLat = 120 / 69.05, dLon = dLat * (880 / 800) / k; return { w: CFG.home.lon - dLon, e: CFG.home.lon + dLon, s: CFG.home.lat - dLat, n: CFG.home.lat + dLat }; }
function homeBox(aspect, miles = CFG.adsb.mapMiles) {
  const dLat = miles / 69.05, dLon = dLat / Math.cos(CFG.home.lat * Math.PI / 180) * aspect;
  return { w: CFG.home.lon - dLon, e: CFG.home.lon + dLon, s: CFG.home.lat - dLat, n: CFG.home.lat + dLat };
}
// For an image with several sources: try each in order, skip one that failed in the last 10 minutes,
// and remember which one answered so the screen can say where the picture came from.
// Background maps hardly ever change, so each is kept in the data folder once it has loaded: a restart or a bad day at the
// map server doesn't blank them. An answer that isn't a picture is never kept, and is asked for again a minute later.
const MAPS = path.join(DATA, 'maps'), MAP_REST = new Map();
async function baseMap(url) {
  const f = path.join(MAPS, crypto.createHash('sha256').update(url).digest('hex').slice(0, 24)), kind = (b) => (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : null);
  let old = null; try { const buf = fs.readFileSync(f); if (kind(buf)) old = { buf, type: kind(buf) }; } catch (e) { /* not saved yet */ }
  if (old && Date.now() - fs.statSync(f).mtimeMs < 30 * 86400000) return old;
  const rest = MAP_REST.get(url); if (rest && Date.now() < rest) { if (old) return old; throw new Error('the map server is not answering'); }
  try {
    const v = await getBuf(url); if (!kind(v.buf)) throw new Error('map server did not return a picture');
    try { fs.mkdirSync(MAPS, { recursive: true }); fs.writeFileSync(f, v.buf); } catch (e) { /* optional */ }
    return { buf: v.buf, type: kind(v.buf) };
  } catch (e) { MAP_REST.set(url, Date.now() + 60000); if (old) return old; throw e; }
}
const IMG_REST = new Map(), IMG_INFO = {};
async function imageFrom(key, sources) {
  const fails = [];
  for (const src of sources) {
    const restKey = key + ':' + src.name, until = IMG_REST.get(restKey);
    if (until && Date.now() < until) { fails.push(src.name); continue; }
    try {
      const r = await fetch(src.url(), { headers: UA, signal: AbortSignal.timeout(12000) });
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !/^image\//.test(type)) throw new Error(`${r.status} ${type}`);
      IMG_REST.delete(restKey);
      IMG_INFO[key] = { source: src.name, skipped: fails, time: new Date().toISOString() };
      if (fails.length) console.log(`${key}: using ${src.name}; not answering: ${fails.join(', ')}`);
      return { buf: Buffer.from(await r.arrayBuffer()), type };
    } catch (e) { IMG_REST.set(restKey, Date.now() + 600000); fails.push(src.name); }
  }
  IMG_INFO[key] = { source: null, skipped: fails, time: new Date().toISOString() };
  throw new Error('no radar source answered: ' + fails.join(', '));
}
const esriArea = (svc, fmt) => { const b = homeBox(1180 / 904, planesMiles()); return `https://services.arcgisonline.com/arcgis/rest/services/${svc}/MapServer/export?bbox=${b.w},${b.s},${b.e},${b.n}&bboxSR=4326&imageSR=4326&size=${Math.round(904 * (b.e - b.w) / (b.n - b.s))},904&format=${fmt}&transparent=true&f=image`; };
const IMAGES = {
  'base-region': { ttl: 30 * 86400, url: () => esriRegion('Canvas/World_Dark_Gray_Base') },
  'lines-region': { ttl: 30 * 86400, url: () => esriRegion('Reference/World_Boundaries_and_Places') },
  // Lighter bases for the METARs map, a little taller than the 800-px plot so they fill the whole 880-px panel.
  // chart: Esri World Physical (pale relief and water, close to a sectional's palette). The FAA sectional mosaic was
  // tried and left out: at national scale it is cluttered, has white gaps over water, and does not line up.
  'base-us-chart': { ttl: 30 * 86400, url: () => `https://services.arcgisonline.com/arcgis/rest/services/World_Physical_Map/MapServer/export?bbox=${US.w},${US.s - 1.25},${US.e},${US.n + 1.25}&bboxSR=4326&imageSR=4326&size=${Math.round(880 * (US.e - US.w) / (US.n - US.s + 2.5))},880&format=jpg&f=image` }, // shaped like the area itself, or the service widens the area to fit; the page stretches it to 1480x880 to match the dots
  'base-us': { ttl: 30 * 86400, url: () => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?${wms(US, 1480, 800)}&LAYERS=BlueMarble_ShadedRelief_Bathymetry&FORMAT=image/jpeg` },
  'base-home': { ttl: 30 * 86400, url: () => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?${wms(homeBox(1), 1500, 1500)}&LAYERS=Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual&FORMAT=image/jpeg` },
  'base-home-planes': { ttl: 30 * 86400, url: () => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?${wms(homeBox(1180 / 904), 1770, 1356)}&LAYERS=Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual&FORMAT=image/jpeg` },
  // the Planes page: the whole region, with towns named
  'base-area': { ttl: 30 * 86400, url: () => esriArea('World_Imagery', 'jpg') },
  'lines-area': { ttl: 30 * 86400, url: () => esriArea('Canvas/World_Dark_Gray_Reference', 'png32') },
  'base-home-wide': { ttl: 30 * 86400, url: () => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?${wms(homeBox(752 / 440), 1504, 880)}&LAYERS=Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual&FORMAT=image/jpeg` },
  // the home screen's local radar tile (used when no lake is set): about 120 miles each way, tile-shaped
  'base-local': { ttl: 30 * 86400, url: () => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?${wms(localBox(), 880, 800)}&LAYERS=Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual&FORMAT=image/jpeg` },
  'radar-local': { ttl: 300, sources: [
    { name: 'Iowa State (IEM)', url: () => `https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q.cgi?${wms(localBox(), 880, 800)}&LAYERS=nexrad-n0q&FORMAT=image/png&TRANSPARENT=TRUE` },
    { name: 'NOAA nowCOAST', url: () => `https://nowcoast.noaa.gov/geoserver/observations/weather_radar/ows?${wms(localBox(), 880, 800)}&LAYERS=base_reflectivity_mosaic&FORMAT=image/png&TRANSPARENT=TRUE` },
    { name: 'NOAA NCEP (MRMS)', url: () => `https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?${wms(localBox(), 880, 800)}&LAYERS=conus_bref_qcd&FORMAT=image/png&TRANSPARENT=TRUE` },
  ] },
  'base-tides': { ttl: 30 * 86400, url: () => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?${wms(CFG.tideBox || { w: -88.3, e: -80.77, s: 27.3, n: 31.2 }, 1480, 880)}&LAYERS=BlueMarble_ShadedRelief_Bathymetry&FORMAT=image/jpeg` },
  // National radar, from the first source that answers: Iowa State's NEXRAD mosaic, then NOAA's nowCOAST, then NOAA/NCEP's MRMS.
  // All three are drawn in the same map frame, so any of them lines up with the base map.
  'radar-us': { ttl: 300, sources: [
    { name: 'Iowa State (IEM)', url: () => `https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q.cgi?${wms(US, 1480, 800)}&LAYERS=nexrad-n0q&FORMAT=image/png&TRANSPARENT=TRUE` },
    { name: 'NOAA nowCOAST', url: () => `https://nowcoast.noaa.gov/geoserver/observations/weather_radar/ows?${wms(US, 1480, 800)}&LAYERS=base_reflectivity_mosaic&FORMAT=image/png&TRANSPARENT=TRUE` },
    { name: 'NOAA NCEP (MRMS)', url: () => `https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?${wms(US, 1480, 800)}&LAYERS=conus_bref_qcd&FORMAT=image/png&TRANSPARENT=TRUE` },
  ] },
};

// ---------- the close-up radar loop's sources, tried in this order ----------
// NCEP comes before nowCOAST because its colors nearly match Iowa State's.
// (nowCOAST lists times only on its lower-48 layer, not on the all-areas one the still pictures use.)
// Iowa State draws any 5-minute mark. NOAA's servers only hold the scans they list, so the list is read first and the scan
// nearest the mark is used, or none when the closest is more than 2.5 minutes off.
class NoScan extends Error {}
async function noaaScans(base, layer) {
  return cached(`scans:${base}`, 60, async () => {
    const xml = (await getBuf(`${base}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities`, 12000)).buf.toString();
    const at = xml.search(new RegExp(`<Name>(?:[\\w-]+:)?${layer}</Name>`)), own = at < 0 ? '' : xml.slice(at).split(/<Layer[\s>]|<\/Layer>/)[0];
    const m = own.match(/<(?:Dimension|Extent)[^>]*name="time"[^>]*>([^<]+)</i); if (!m) throw new Error('no scan times listed');
    const out = [];
    for (const part of m[1].trim().split(/\s*,\s*/)) {
      const [a, b, step] = part.split('/'), t0 = Date.parse(a); if (!isFinite(t0)) continue;
      const d = /^P(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)$/.exec(step || ''), ms = d ? ((+d[1] || 0) * 3600 + (+d[2] || 0) * 60 + (+d[3] || 0)) * 1000 : 0;
      if (!b || !ms) { out.push({ at: t0, raw: a }); continue; }
      const t1 = Date.parse(b); // a range: only the end of it matters here
      for (let t = t0 + Math.max(0, Math.ceil((t1 - 3 * 3600000 - t0) / ms)) * ms; t <= t1; t += ms) out.push({ at: t, raw: new Date(t).toISOString() });
    }
    return out;
  });
}
const noaaLoop = (base, layer) => async (at) => {
  const near = (await noaaScans(base, layer)).reduce((p, x) => (!p || Math.abs(x.at - at) < Math.abs(p.at - at) ? x : p), null);
  if (!near || Math.abs(near.at - at) > 150000) throw new NoScan('no scan near that time');
  return `${base}?${wms(regionBox(), 1480, 880)}&LAYERS=${layer}&FORMAT=image/png&TRANSPARENT=TRUE&TIME=${encodeURIComponent(near.raw)}`;
};
const LOOP_SOURCES = [
  { id: 'iem', name: 'Iowa State', url: async (at) => `https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q-t.cgi?${wms(regionBox(), 1480, 880)}&LAYERS=nexrad-n0q-wmst&FORMAT=image/png&TRANSPARENT=TRUE&TIME=${new Date(at).toISOString().slice(0, 16)}:00Z` },
  { id: 'ncep', name: 'NOAA NCEP', url: noaaLoop('https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows', 'conus_bref_qcd') },
  { id: 'nowcoast', name: 'NOAA nowCOAST', url: noaaLoop('https://nowcoast.noaa.gov/geoserver/observations/weather_radar/ows', 'conus_base_reflectivity_mosaic') },
];
const loopFrame = (src, at) => cached(`loop:${new Date(at).toISOString().slice(0, 16)}:${src.id}`, 3 * 3600, async () => {
  const v = await getBuf(await src.url(at), 12000); if (!/^image\//.test(v.type)) throw new Error('no picture'); return v;
});
// Which source the whole loop comes from: they color rain differently, so one loop never mixes them. A source is good when it
// can draw a recent mark (NOAA's newest scan can run late, so the last few are tried); one that fails is left alone for 10 minutes.
let loopWas = null;
const loopSource = () => cached('loopsource', 45, async () => {
  const end = Math.floor((Date.now() - 6 * 60000) / 300000) * 300000, skipped = []; let source = null;
  for (const src of LOOP_SOURCES) {
    if (Date.now() < (IMG_REST.get('loop:' + src.name) || 0)) { skipped.push(src.name); continue; }
    try {
      for (let i = 0; !source; i++) try { await loopFrame(src, end - i * 300000); source = src; } catch (e) { if (!(e instanceof NoScan) || i === 3) throw e; }
      break;
    } catch (e) { IMG_REST.set('loop:' + src.name, Date.now() + 600000); skipped.push(src.name); }
  }
  const now = source ? source.name : 'none'; if (now !== loopWas && (skipped.length || loopWas)) console.log(`radar loop: using ${now}${skipped.length ? '; not answering: ' + skipped.join(', ') : ''}`); loopWas = now;
  return { id: source && source.id, source: source && source.name, skipped };
});

// ---------- the climate station's full record (often 80+ years), for "how unusual is today" ----------
// Pulled once from the NOAA regional climate centers (ACIS) and kept in data/climate.json.
// For each calendar day it stores the record high and low with their years, the coldest high and warmest low, and the spread of
// highs and lows across every year (using the 3 days either side as well, to smooth it).
const CLIM = path.join(DATA, 'climate.json');
async function climate() {
  if (!CFG.climateStation) return { configured: false };
  return cached('climate', 86400, async () => {
    let c = null;
    try { c = JSON.parse(fs.readFileSync(CLIM, 'utf8')); } catch (e) { /* not built yet */ }
    if (!c || !('hMin' in (Object.values(c.days)[0] || {})) || Date.now() - Date.parse(c.built) > 30 * 86400000) { // files built by older versions lack hMin
      try {
        const r = await fetch('https://data.rcc-acis.org/StnData', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body: JSON.stringify({ sid: CFG.climateStation, sdate: 'por', edate: 'por', elems: [{ name: 'maxt' }, { name: 'mint' }] }), signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw new Error('climate service said ' + r.status);
        const j = await r.json(), byDay = {}, doyOf = (m, d) => Math.round((Date.UTC(2000, m - 1, d) - Date.UTC(2000, 0, 1)) / 86400000);
        const hi = Array.from({ length: 366 }, () => []), lo = Array.from({ length: 366 }, () => []);
        for (const row of j.data) { const y = +row[0].slice(0, 4), k = doyOf(+row[0].slice(5, 7), +row[0].slice(8, 10)), a = parseFloat(row[1]), b = parseFloat(row[2]); if (isFinite(a)) hi[k].push([a, y]); if (isFinite(b)) lo[k].push([b, y]); }
        const quant = (k, arr) => { const v = []; for (let o = -3; o <= 3; o++) for (const x of arr[(k + o + 366) % 366]) v.push(x[0]); v.sort((p, q) => p - q); return Array.from({ length: 21 }, (_, i) => v[Math.min(v.length - 1, Math.round(i / 20 * (v.length - 1)))]); };
        for (let m = 1; m <= 12; m++) for (let d = 1; d <= 31; d++) {
          if (new Date(Date.UTC(2000, m - 1, d)).getUTCMonth() !== m - 1) continue;
          const k = doyOf(m, d); if (!hi[k].length || !lo[k].length) continue;
          const rh = hi[k].reduce((p, q) => (q[0] >= p[0] ? q : p)), rl = lo[k].reduce((p, q) => (q[0] <= p[0] ? q : p));
          byDay[`${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`] = { rh: rh[0], rhY: rh[1], rl: rl[0], rlY: rl[1], hMin: Math.min(...hi[k].map((x) => x[0])), lMax: Math.max(...lo[k].map((x) => x[0])), hq: quant(k, hi), lq: quant(k, lo) };
        }
        c = { built: new Date().toISOString(), station: j.meta && j.meta.name, from: j.data[0][0].slice(0, 4), days: byDay };
        try { fs.mkdirSync(path.dirname(CLIM), { recursive: true }); fs.writeFileSync(CLIM, JSON.stringify(c)); } catch (e) { /* optional */ }
      } catch (e) { if (!c) throw e; }
    }
    return c;
  });
}

// ---------- sample data, for DEMO=1 ----------
function demo(name) {
  const iso = (h) => new Date(Date.now() + h * 3600000).toISOString();
  const local = (h) => { const d = new Date(Date.now() + h * 3600000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  if (name === 'weather') return { name: 'Home', source: 'Sample data', now: { station: 'KTLH', sky: 'Clear', temp: 52, dew: 45, feels: 50, humidity: 78, windMph: 6, gustMph: 11, windDir: 30, pressureIn: 30.14 }, days: [[44, 66, 'Clear'], [47, 69, 'Mostly Sunny'], [53, 71, 'Chance Showers And Thunderstorms', 40], [49, 62, 'Rain Showers Likely then Mostly Cloudy', 80], [38, 57, 'Clearing'], [35, 58, 'Sunny'], [39, 63, 'Sunny']].map((d, i) => ({ date: iso(i * 24).slice(0, 10), lo: d[0], hi: d[1], sky: d[2], pop: d[3] ?? 0 })) };
  if (name === 'metars') { const st = [], c = { VFR: 0, MVFR: 0, IFR: 0, LIFR: 0 }; let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 900; i++) { const lat = 26 + r() * 22, lon = -123 + r() * 54, d = Math.hypot((lon + 84.5) * 0.79, lat - 44.5); const cat = d < 2 ? 'LIFR' : d < 4.5 ? 'IFR' : d < 7 ? 'MVFR' : 'VFR'; c[cat]++; st.push(['K' + i, +lat.toFixed(2), +lon.toFixed(2), cat]); } return { time: iso(0), counts: c, stations: st }; }
  if (name === 'tides') return { time: iso(0), stations: CFG.tideStations.map((s, i) => ({ ...s, hilo: [{ t: local(-9 + i * 0.3), ft: 0.3, type: 'L' }, { t: local(-3 + i * 0.3), ft: 1.2 + i * 0.25, type: 'H' }, { t: local(3 + i * 0.3), ft: 0.2, type: 'L' }, { t: local(9 + i * 0.3), ft: 1.4 + i * 0.25, type: 'H' }, { t: local(15 + i * 0.3), ft: 0.1, type: 'L' }], observed: i % 2 ? null : { t: local(0), ft: 0.5 + i * 0.1 }, mean: { high: 1.3 + i * 0.25, low: 0.25 } })) };
  if (name === 'lake') { const level = [], rain = []; let v = 6.43; for (let h = -168; h <= 0; h += 3) { if (h > -110 && h < -80) v += 0.028; v -= 0.002; level.push({ t: iso(h), ft: +v.toFixed(2) }); } [0, 0.02, 1.31, 0.55, 0, 0.26, 0, 0].forEach((x, i) => rain.push({ date: iso((i - 7) * 24).slice(0, 10), inches: x })); return { time: iso(0), name: CFG.lake.name, units: 'ft', level, rain, rainSource: 'Sample data', ranges: { d30: { lo: 6.38, hi: 6.94, avg: 6.61 }, d180: { lo: 6.21, hi: 6.94, avg: 6.45 }, d365: { lo: 5.92, hi: 7.31, avg: 6.52 }, avg: 6.52, historyDays: 365 } }; }
  if (name === 'sports') return null; // sample mode reads the real calendar feed, or SPORTS_FEED_FILE
  if (name === 'wxhist') { let sd = 5; const rn = () => (sd = (sd * 16807) % 2147483647) / 2147483647; const days = []; for (let i = 29; i >= 0; i--) { const d = new Date(Date.now() - i * 86400000), wet = rn() < 0.25, hi = Math.round(58 + 14 * Math.sin(i / 4) + rn() * 6); days.push({ date: localDay(d), tHi: hi, tLo: hi - 14 - Math.round(rn() * 8), rain: wet ? +(rn() * 1.4).toFixed(2) : 0, gust: Math.round(8 + rn() * 18), windAvg: Math.round(3 + rn() * 7), bar: +(30.05 + 0.2 * Math.sin(i / 3)).toFixed(2), barHi: +(30.12 + 0.2 * Math.sin(i / 3)).toFixed(2), barLo: +(29.97 + 0.2 * Math.sin(i / 3)).toFixed(2), solarPeak: wet ? 240 : Math.round(520 + rn() * 90), solarKwh: wet ? 1.1 : +(3.1 + rn()).toFixed(2), et: wet ? 0.03 : +(0.07 + rn() * 0.05).toFixed(3), rate: wet ? +(0.3 + rn() * 2.4).toFixed(2) : 0, dewHi: hi - 12 + Math.round(rn() * 6), dewLo: hi - 26 + Math.round(rn() * 6), dirs: Array.from({ length: 16 }, (_, k) => Math.round((k > 0 && k < 4 ? 60 : k > 8 && k < 12 ? 35 : 8) * (0.5 + rn()))) }); } const pts = [], nowD = new Date(), mid = new Date(nowD); mid.setHours(0, 0, 0, 0); let rr = 0; for (let t = mid.getTime(); t <= nowD.getTime(); t += 900000) { const hr = (t - mid.getTime()) / 3600000, sun = Math.max(0, Math.sin((hr - 7) / 10.5 * Math.PI)); if (hr > 3 && hr < 4.5) rr += 0.04; pts.push({ t, temp: Math.round(47 + 19 * Math.max(0, Math.sin((hr - 8) / 14 * Math.PI))), dew: 44 + Math.round(hr / 6), wind: Math.round(3 + 5 * sun + rn() * 2), gust: Math.round(7 + 9 * sun + rn() * 4), solar: Math.round(560 * sun), rain: +rr.toFixed(2), bar: +(30.1 + 0.03 * Math.sin(hr / 4)).toFixed(2) }); } return { configured: true, time: iso(0), source: 'sample', have: 30, days, today: { date: localDay(nowD), pts, src: 'sample' }, yesterday: { date: 'sample', src: 'sample', pts: (() => { const y = [], m0 = mid.getTime() - 86400000; let r2 = 0; for (let t = m0; t < mid.getTime(); t += 900000) { const hr = (t - m0) / 3600000, sun = Math.max(0, Math.sin((hr - 7) / 10.5 * Math.PI)); if (hr > 15 && hr < 17) r2 += 0.03; y.push({ t, temp: Math.round(43 + 17 * Math.max(0, Math.sin((hr - 8) / 14 * Math.PI))), dew: 40 + Math.round(hr / 5), wind: Math.round(2 + 4 * sun + rn() * 2), gust: Math.round(5 + 8 * sun + rn() * 4), solar: Math.round(420 * sun), rain: +r2.toFixed(2) }); } return y; })() } }; }
  if (name === 'planes') { const mk = (f, mi, b, alt, sp, tr, vr, t) => { const R = Math.PI / 180, lat = CFG.home.lat + mi * Math.cos(b * R) / 69.05, lon = CFG.home.lon + mi * Math.sin(b * R) / (69.05 * Math.cos(CFG.home.lat * R)); return { hex: f, flight: f, lat, lon, miles: mi, bearing: b, alt, speed: sp, track: tr, vrate: vr, type: t, typeName: TYPE_NAME[t] || null, watch: watchOf({ hex: f, flight: f, t, dbFlags: t === 'C17' ? 1 : 0 }, watchCfg()) }; }; return { configured: true, demo: true, time: iso(0), ringMiles: CFG.adsb.ringMiles, planes: [mk('N512RK', 5.1, 135, 2100, 95, 300, 0, 'C172'), mk('SKW3907', 6.4, 200, 6800, 250, 40, 1800, 'CRJ7'), mk('DAL1432', 7.2, 315, 4300, 210, 135, -900, 'B739'), mk('AAL2210', 21, 60, 36000, 470, 250, 0, 'A321'), mk('N44TX', 9.5, 92, 3500, 120, 270, 0, 'PA32'), mk('UAL1188', 10.9, 86, 34000, 455, 200, 0, 'B738'), mk('RCH412', 13.5, 340, 12000, 310, 160, -800, 'C17')], noPosition: [{ hex: 'ae04d2', flight: null, rssi: -6.2 }] }; }
  return null;
}

// ---------- web server ----------
const SPACE = require('./space.js')({ dataDir: DATA, getJson, home: () => CFG.home, hourly, sites: () => launchSites() });
const SNOW = require('./snow.js')({ dataDir: DATA, getJson: (u) => getJson(u, {}, 90000), /* USDA can take 40 seconds over every station */ getText: async (u) => (await getBuf(u)).buf.toString('utf8'), cached, milesAndBearing, picked: () => CFG.snowTrips || [], watched: () => CFG.snowWatch || [], localDay });
// The Snow page is up from November through April, and before a dated trip outside those months, once a place is picked.
const snowSeason = () => { const T = CFG.snowTrips || [], m = new Date().getMonth(), today = localDay(new Date()), soon = localDay(new Date(Date.now() + 30 * 86400000)); return (T.length > 0 || (CFG.snowWatch || []).length > 0) && (m >= 10 || m <= 3 || T.some((t) => t.from && t.from <= soon && (t.to || t.from) >= today)); };
const rev = () => REV + (snowSeason() ? 1 : 0) + (SNOW.second() ? 2 : 0); // a board left on reloads itself at the start or end of the season, and when a trip's end changes the pages
const launchSites = () => (Array.isArray(CFG.launchSites) ? CFG.launchSites : ['cape', 'starbase']);
const FEEDS = { delays, radarloop: loopSource, launches: () => SPACE.launches(), sky: () => SPACE.sky(), imginfo: async () => IMG_INFO, games, flow, climate, wxhist: weatherHistory, weather: () => weather(), metars, tides, lake, lakeyear: lakeYear, sports, planes, moon: async () => moon(), elsewhere, snow: () => SNOW.snow(), trips: tripWeather, overview, season, live: liveNow, game: () => gameDeep(), alerts, hourly, wxyear: weatherYear, ...Object.fromEntries(Object.keys(LEAGUES).map((k) => ['scores-' + k, () => scores(k)])) };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };

// ---------- working out what was left blank ----------
// Runs at start (and again within seconds, then every minute, until it succeeds): home location from Home Assistant, the nearest
// weather station from the Weather Service, the climate-records station from that, tide station details from NOAA,
// and the frame of the tide map from where the stations are.
// When it can't finish, SETUP.error says why in a sentence and SETUP.kind says whose job it is: 'setting' (something for
// the owner to add or correct), 'wait' (SETUP.who didn't answer, so nothing to do but try again) or 'other'.
const SETUP = { done: false, notes: [], error: null, kind: null, who: null };
const needs = (msg) => Object.assign(new Error(msg), { kind: 'setting' });
// One lookup during setup. Any failure is put down to the service that was asked, except a 404 where missing says what that means.
async function ask(who, fn, missing) {
  try { return await fn(); }
  catch (e) {
    if (missing && e.status === 404) throw needs(missing);
    throw Object.assign(new Error(`${who} isn't answering yet`), { kind: 'wait', who, why: [e.message, e.cause && (e.cause.code || e.cause.message)].filter(Boolean).join(', ') });
  }
}
if (DEMO && (CFG.home.lat == null || CFG.home.lon == null)) Object.assign(CFG.home, { lat: 30.3965, lon: -84.3503, station: CFG.home.station || 'KTLH' }); // sample data sits at Tallahassee's airport
// NOAA's station names are long and often in capitals ("ST. MARKS LHTSE., APALACHEE BAY"): keep the part before the
// first comma, drop lighthouse/pier style suffixes, and fix the capitals.
const shortTide = (n) => {
  let t = n.split(',')[0].replace(/\s+\(.*\)$/, '').replace(/\s+(Lhtse\.?|Lighthouse|Light|Pier|Dock|Bridge|Ch\.|Channel|Entrance|Ent\.?)$/i, '').trim();
  if (t === t.toUpperCase()) t = t.toLowerCase().replace(/(^|[\s.\-/])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  return t;
};
async function resolveSetup() {
  const notes = [];
  CFG.home = CFG.home || {};
  if ((CFG.home.lat == null || CFG.home.lon == null) && process.env.SUPERVISOR_TOKEN) {
    const c = await ask('Home Assistant', () => getJson('http://supervisor/core/api/config', { Authorization: 'Bearer ' + process.env.SUPERVISOR_TOKEN }));
    if (isFinite(c.latitude) && isFinite(c.longitude)) { CFG.home.lat = +c.latitude.toFixed(4); CFG.home.lon = +c.longitude.toFixed(4); notes.push('home location from Home Assistant'); }
    if (!CFG.home.name && c.location_name) CFG.home.name = c.location_name;
  }
  if (CFG.home.lat == null || CFG.home.lon == null) throw needs('the home location is missing its latitude and longitude');
  CFG.home.name = CFG.home.name || 'Home';
  let state = null;
  if (!CFG.home.station || (CFG.lake && !CFG.lake.rainNetwork)) {
    const NWS = 'the National Weather Service', pt = await ask(NWS, () => getJson(`https://api.weather.gov/points/${CFG.home.lat},${CFG.home.lon}`), 'the National Weather Service does not cover the home latitude and longitude');
    state = pt.properties.relativeLocation && pt.properties.relativeLocation.properties.state;
    if (!CFG.home.station) {
      const st = await ask(NWS, () => getJson(pt.properties.observationStations));
      const first = (st.features || []).map((f) => f.properties.stationIdentifier).find((id) => /^K[A-Z0-9]{3}$/.test(id)) || (st.features[0] && st.features[0].properties.stationIdentifier);
      if (first) { CFG.home.station = first; notes.push(`nearest airport ${first}`); }
    }
  }
  if (!CFG.climateStation && CFG.home.station) CFG.climateStation = CFG.home.station.replace(/^K(?=[A-Z0-9]{3}$)/, '');
  if (CFG.lake && CFG.lake.gauge) {
    CFG.lake.rainStation = CFG.lake.rainStation || CFG.climateStation;
    CFG.lake.rainNetwork = CFG.lake.rainNetwork || (state ? state + '_ASOS' : null);
  }
  // tide stations may be given as bare NOAA ids; fill in name and position
  const metaFile = path.join(DATA, 'tide-stations.json');
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')); } catch (e) { /* first run */ }
  const list = [];
  for (const t of CFG.tideStations || []) {
    // a station is an id, "id Name" to name it yourself, or an object from config.json
    const s = typeof t === 'string' ? (([id, ...nm]) => (nm.length ? { id, name: nm.join(' ') } : { id }))(t.trim().split(/\s+/)) : { ...t };
    if (s.name == null || s.lat == null) {
      if (meta[s.id] && meta[s.id].v !== 2) delete meta[s.id];
      if (!meta[s.id]) { const none = 'NOAA has no tide station ' + s.id, j = await ask("NOAA's tide service", () => getJson(`https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/${s.id}.json`), none); const m = j.stations && j.stations[0]; if (!m) throw needs(none); meta[s.id] = { v: 2, name: shortTide(m.name), lat: m.lat, lon: m.lng }; }
      Object.assign(s, { name: s.name || meta[s.id].name, lat: s.lat ?? meta[s.id].lat, lon: s.lon ?? meta[s.id].lon });
    }
    list.push(s);
  }
  try { fs.writeFileSync(metaFile, JSON.stringify(meta)); } catch (e) { /* optional */ }
  CFG.tideStations = list;
  if (list.length && !CFG.homeTideStation) CFG.homeTideStation = list.slice().sort((a, b) => milesAndBearing(CFG.home.lat, CFG.home.lon, a.lat, a.lon).miles - milesAndBearing(CFG.home.lat, CFG.home.lon, b.lat, b.lon).miles)[0].id;
  CFG.tideBox = list.length ? tideFrame(list) : null;
  SETUP.done = true; SETUP.notes = notes;
  if (notes.length) console.log('Worked out: ' + notes.join(', '));
}
// The tide map's frame: every station and home, with a margin, at the map's shape (1480 x 880, corrected for latitude).
function tideFrame(list) {
  const pts = list.concat([{ lat: CFG.home.lat, lon: CFG.home.lon }]);
  let w = Math.min(...pts.map((p) => p.lon)), e = Math.max(...pts.map((p) => p.lon)), s = Math.min(...pts.map((p) => p.lat)), n = Math.max(...pts.map((p) => p.lat));
  const padX = Math.max(0.25, (e - w) * 0.1), padY = Math.max(0.2, (n - s) * 0.12);
  w -= padX; e += padX; s -= padY; n += padY;
  const k = Math.cos(((s + n) / 2) * Math.PI / 180), want = (1480 / 880) / k; // degrees of longitude per degree of latitude
  if ((e - w) / (n - s) < want) { const add = ((n - s) * want - (e - w)) / 2; w -= add; e += add; } else { const add = ((e - w) / want - (n - s)) / 2; s -= add; n += add; }
  return { w: +w.toFixed(3), e: +e.toFixed(3), s: +s.toFixed(3), n: +n.toFixed(3) };
}
const hasTeams = () => !!(Array.isArray(CFG.follows) ? CFG.follows.length : (CFG.sportsTeamId && (CFG.sportsFollow || []).length));
// Which screens have what they need. Home, METARs and Radar always show.
function screensOn() {
  const on = ['home'];
  if (planeSources().length || DEMO) on.push('planes');
  on.push('cats', 'delays', 'space', 'radar');
  if ((CFG.tideStations || []).length) on.push('tides');
  if (wlOn() || DEMO) on.push('today', 'wx', 'wx2');
  if (snowSeason()) on.push('snow', ...(SNOW.second() ? ['snow2'] : []));
  if ((CFG.lake && CFG.lake.gauge) || wlOn() || DEMO) on.push('lake'); // Water: the lake, the station's water balance, or both
  if (hasTeams()) on.push('splive', 'spover', 'spgame', 'spwatch');
  if (hasTeams() && CFG.sportsTeamId) on.push('spteam');
  if (CFG.sportsFeed || process.env.SPORTS_FEED_FILE) on.push('sports');
  const ss = CFG.screenSeconds || {};
  return on.filter((id) => id === 'home' || ss[id] !== 0);
}

// ---------- the settings page ----------
// It can change settings and shows which keys are saved, so it only answers people Home Assistant has already signed in:
// requests that come through the add-on's sidebar panel, which reach us from the Supervisor's own address. The plain
// port the TV uses has no sign-in, so it never gets settings. Run outside Home Assistant, only this same computer does.
let REV = Date.now();
function trusted(req) {
  const from = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (ADDON) return from === '172.30.32.2';
  return (from === '127.0.0.1' || from === '::1') && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '');
}
const maskCal = (c) => (/^https?:|^webcal:/.test(c) ? { saved: crypto.createHash('sha256').update(c).digest('hex').slice(0, 16), label: 'Private calendar link (' + (c.match(/^\w+:\/\/([^/]+)/) || [])[1] + ')' } : { id: c, label: c });
// What each calendar gave, in a sentence, keyed the way the settings page knows it. null while the first reading is under way.
async function calStatus() {
  const all = CFG.calendars || []; if (!all.length) return {};
  if (CFG.home.lat == null) return null;
  const done = await Promise.race([trips().then(() => true, () => true), new Promise((r) => setTimeout(r, 6000, false))]);
  if (!done) return null;
  const day = (d) => new Date(d + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return Object.fromEntries(all.map((c) => {
    const n = CALS.get(c), m = maskCal(c), key = m.saved || m.id; if (!n) return [key, null];
    if (n.error) return [key, { ok: false, text: n.error.replace(/\.?$/, '.') }];
    const seen = [...new Set(n.trips.map((t) => `${t.name}, ${t.from === t.to ? day(t.from) : `${day(t.from)} to ${day(t.to)}`}`))], say = [];
    say.push(seen.length ? `On the board: ${seen.slice(0, 4).join('; ')}${seen.length > 4 ? `; and ${seen.length - 4} more` : ''}.` : 'No trips in the next 30 days. An event needs a location more than 50 miles away.');
    if (n.missed.length) say.push(`Couldn't find ${n.missed.slice(0, 3).map((x) => `"${x.slice(0, 60)}"`).join(', ')}${n.missed.length > 3 ? ` and ${n.missed.length - 3} more` : ''}. A town and state in the event's location works best.`);
    if (n.unanswered) say.push('The place lookup is not answering, so some events are missing. The board will try again.');
    return [key, { ok: !n.unanswered, text: say.join(' ') }];
  }));
}
// What became of the second lake, in a sentence. Waits a moment for the readings; ok is null when they are still on the way.
async function nearStatus() {
  const l = CFG.lake; if (!l || !l.gauge || (!l.nearGauge && !l.nearName)) return null;
  if (!l.nearGauge) return { ok: false, text: 'Not on the board yet: it has a name but no gauge. Search above and pick one from the list.' };
  const d = await Promise.race([lake().catch((e) => ({ failed: e.message })), new Promise((r) => setTimeout(r, 6000, null))]);
  if (!d) return { ok: null, text: 'Still waiting for its first readings.' };
  if (d.near) return { ok: true, text: 'On the board, on the Water page.' };
  return { ok: false, text: `Not on the board: ${d.failed || nearError || 'no readings yet'}.` };
}
async function settingsNow() {
  const cur = (CFG.currentStations || []).map(String), known = cur.length ? await allCurrentStations().catch(() => []) : [];
  const W = CFG.weatherlink || {};
  return { theme: themeCfg(), themes: Object.entries(THEMES), startChannel: startChannel(), channels: Object.entries(CHANNELS), currentStations: cur.map((id) => ({ id, name: shortCurrent((known.find((x) => x.id === id) || { name: id }).name) })), home: CFG.home, rotateSeconds: CFG.rotateSeconds, metarMap: CFG.metarMap === 'satellite' ? 'satellite' : 'chart', screenSeconds: CFG.screenSeconds || {}, screens: Object.entries({ home: 'Home', planes: 'Planes', cats: 'METARs', delays: 'Delays', space: 'Space', radar: 'Radar', tides: 'Tides', today: 'Today', wx: 'Month', wx2: 'Wind', lake: 'Water', snow: 'Snow (November to April)', snow2: 'Snow places you watch', splive: 'Sports live now', spover: CFG.sportsTeamId ? `${CFG.sportsShortName || 'Top team'} overview` : 'Sports overview', spteam: `${CFG.sportsShortName || 'Main team'} sports in season`, spgame: CFG.sportsTeamId ? `${CFG.sportsShortName || 'Top team'} game stats` : 'Game stats', spwatch: 'Watch list', sports: CFG.sportsShortName || 'Sports' }),
    weatherlink: { stationId: W.stationId || '', hasKey: !!W.apiKey, hasSecret: !!W.apiSecret }, climateStation: CFG.climateStation || '',
    adsb: { url: CFG.adsb.url || '', ringMiles: CFG.adsb.ringMiles, planesMiles: planesMiles(), alertSeconds: CFG.adsb.alertSeconds ?? 20, network: [].concat(CFG.adsb.networks || []).length > 0, requests: planeRequests() }, launchSites: launchSites(), launchSiteNames: Object.entries(SPACE.SITES).map(([k, v]) => [k, v[0]]), watch: { ...watchCfg(), rareTypes: listTypes(watchCfg(), 'rare'), jetsTypes: listTypes(watchCfg(), 'jets') }, builtIn: { rare: [...RARE], jets: [...JETS] }, typeNames: Object.fromEntries([...new Set([...watchCfg().list, ...RARE, ...JETS, ...listTypes(watchCfg(), 'rare'), ...listTypes(watchCfg(), 'jets')])].map((x) => [x, typeName(x)]).filter((x) => x[1])),
    tideStations: (CFG.tideStations || []).map((t) => (typeof t === 'string' ? { id: t.trim().split(/\s+/)[0], name: t.trim().split(/\s+/).slice(1).join(' ') || undefined } : { id: t.id, name: t.name, lat: t.lat, lon: t.lon })), homeTideStation: CFG.homeTideStation || '', lake: CFG.lake && CFG.lake.gauge ? { name: CFG.lake.name, gauge: CFG.lake.gauge, nearName: CFG.lake.nearName || '', nearGauge: CFG.lake.nearGauge || '' } : null,
    snowTrips: (CFG.snowTrips || []).filter((t) => SNOW.has(t.id)), snowWatch: (CFG.snowWatch || []).filter((w) => w.lat != null || SNOW.has(w.id)), snowAreas: SNOW.list(), elsewhere: CFG.elsewhere || [], worldClock: CFG.worldClock || [], calendars: (CFG.calendars || []).map(maskCal), boards: BOARDS(), leagues: Object.entries(LEAGUES).map(([k, v]) => [k, v.name]),
    sportsFeed: CFG.sportsFeed || '', sportsShortName: CFG.sportsShortName || '', sportsColor: CFG.sportsColor || '', sportsHomeCity: CFG.sportsHomeCity || '', sportsTeamName: CFG.sportsTeamName || '', sportsTeamId: CFG.sportsTeamId || '', sportsFollow: (CFG.sportsFollow || []).map((f) => f.name),
    addon: ADDON, changed: Object.keys(readMine()), setupError: SETUP.error, setupKind: SETUP.kind };
}
// Checks what the page sent and keeps only what is understood. Throws a plain sentence when something is wrong.
function cleanSettings(o) {
  const out = {}, bad = (m) => { throw new Error(m); };
  const S = (v, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : bad('Unexpected value')), N = (v, lo, hi, what) => (typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : bad(`${what} must be between ${lo} and ${hi}`));
  const U = (v, what) => { v = S(v, 600); if (v && !/^https?:\/\/[^\s]+$/i.test(v)) bad(what + ' must start with http:// or https://'); return v; }, A = (v, max = 60) => (Array.isArray(v) && v.length <= max ? v : bad('Too many entries'));
  if (o.theme) out.theme = { name: o.theme.name == null ? null : Object.hasOwn(THEMES, o.theme.name) ? o.theme.name : bad('That is not a theme'), lights: o.theme.lights !== false, snow: o.theme.snow !== false };
  if ('startChannel' in o) out.startChannel = Object.hasOwn(CHANNELS, o.startChannel) ? o.startChannel : bad('That is not a channel');
  if (o.currentStations) out.currentStations = A(o.currentStations, 12).map((x) => (/^[A-Z0-9_]{4,12}$/i.test(x.id) ? String(x.id) : bad('That is not a current station')));
  const auto = o.home && o.home.lat == null && o.home.lon == null; // both blank: Home Assistant's own location
  if (o.home) out.home = { name: S(o.home.name || ''), lat: auto ? null : N(o.home.lat, -90, 90, 'Latitude'), lon: auto ? null : N(o.home.lon, -180, 180, 'Longitude'), station: S(o.home.station || '', 5).toUpperCase() };
  if ('rotateSeconds' in o) out.rotateSeconds = N(o.rotateSeconds, 5, 900, 'Seconds per page');
  if ('metarMap' in o) out.metarMap = o.metarMap === 'satellite' ? 'satellite' : 'chart';
  if (o.screenSeconds) { out.screenSeconds = {}; for (const [k, v] of Object.entries(o.screenSeconds)) if (Object.values(SCREEN_KEY).includes(k)) out.screenSeconds[k] = N(v, 0, 900, 'Seconds for a page'); }
  if (o.weatherlink) { const w = o.weatherlink; out.weatherlink = { stationId: S(w.stationId || '') }; if (w.apiKey) out.weatherlink.apiKey = S(w.apiKey); if (w.apiSecret) out.weatherlink.apiSecret = S(w.apiSecret); if (w.forget) Object.assign(out.weatherlink, { apiKey: '', apiSecret: '' }); }
  if ('climateStation' in o) out.climateStation = S(o.climateStation, 8).toUpperCase();
  if (Array.isArray(o.launchSites)) out.launchSites = o.launchSites.filter((k) => SPACE.SITES[k]);
  if (o.adsb) { out.adsb = { url: U(o.adsb.url || '', 'The receiver address'), ringMiles: N(o.adsb.ringMiles, 2, 50, 'The alert ring'), alertSeconds: N(o.adsb.alertSeconds, 0, 300, 'Alert seconds'), ...(o.adsb.planesMiles == null ? {} : { planesMiles: N(o.adsb.planesMiles, 16, 150, 'The Planes map distance') }) }; if (o.adsb.network === false) out.adsb.networks = []; else out.adsb.networks = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8')).adsb.networks; }
  if (o.watch) { const w = o.watch; out.watch = { miles: N(w.miles, 2, 100, 'Miles for special planes'), seconds: N(w.seconds, 0, 300, 'Seconds for special planes'), list: A(w.list || [], 60).map((x) => S(x, 12).toUpperCase()).filter(Boolean) }; for (const k of ['emergency', 'military', 'rare', 'jets', 'heavy', 'helicopter']) out.watch[k] = !!w[k]; for (const [k, own] of Object.entries(TYPE_LISTS)) if (Array.isArray(w[k + 'Types'])) { const r = A(w[k + 'Types'], 300).map((x) => S(x, 4).toUpperCase()); if (r.some((x) => !/^[A-Z0-9]{2,4}$/.test(x))) bad('An aircraft type is a code like B17'); out.watch[k + 'Add'] = r.filter((x) => !own.has(x)); out.watch[k + 'Drop'] = [...own].filter((x) => !r.includes(x)); } if (out.watch.list.some((x) => !/^[A-Z0-9-]{2,12}$/.test(x))) bad('A plane on your list looks like N628TS, NASA or B52'); }
  if (o.tideStations) out.tideStations = A(o.tideStations).map((t) => (/^[A-Z0-9]{5,9}$/i.test(t.id) ? { id: String(t.id), ...(t.name ? { name: S(t.name, 40) } : {}), ...(isFinite(t.lat) && isFinite(t.lon) && t.lat != null ? { lat: +t.lat, lon: +t.lon } : {}) } : bad('That is not a tide station')));
  if ('homeTideStation' in o) out.homeTideStation = S(o.homeTideStation || '', 10);
  if (o.lake && o.lake.gauge && !o.lake.nearGauge && o.lake.nearName) { // a name alone draws nothing; clearing a saved gauge removes the lake, name and all
    if (CFG.lake && CFG.lake.nearGauge) o.lake.nearName = ''; else bad('The second lake needs a gauge. Search for it and pick one from the list');
  }
  if ('lake' in o) out.lake = o.lake && o.lake.gauge ? { name: S(o.lake.name || '') || S(o.lake.gauge).toUpperCase(), gauge: /^[A-Z0-9]{4,8}$/i.test(o.lake.gauge) ? o.lake.gauge.toUpperCase() : bad('A lake gauge looks like PTTP1'), nearName: S(o.lake.nearName || ''), nearGauge: !o.lake.nearGauge ? '' : /^[A-Z0-9]{4,8}$/i.test(o.lake.nearGauge) ? o.lake.nearGauge.toUpperCase() : bad('A lake gauge looks like PTTP1') } : null;
  if (o.elsewhere) out.elsewhere = A(o.elsewhere, 12).map((p) => ({ name: S(p.name) || bad('A place needs a name'), lat: N(p.lat, -90, 90, 'Latitude'), lon: N(p.lon, -180, 180, 'Longitude') }));
  if (o.snowTrips) out.snowTrips = A(o.snowTrips, 12).map((t) => {
    if (!SNOW.has(t.id)) bad('That ski area is not in the list');
    const day = (v) => (!v ? null : /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) ? v : bad('That is not a date')), from = day(t.from), to = day(t.to), n = SNOW.name(t.id);
    if (to && !from) bad(`${n} needs a first day`); if (to && to < from) bad(`${n}: the last day is before the first`);
    return { id: t.id, from, to: to || from };
  });
  if (o.snowWatch) out.snowWatch = A(o.snowWatch, 8).map((w) => (w.id ? (SNOW.has(w.id) ? { id: w.id } : bad('That ski area is not in the list')) : { name: S(w.name, 40) || bad('A place needs a name'), region: S(w.region || '', 30), lat: N(w.lat, -90, 90, 'Latitude'), lon: N(w.lon, -180, 180, 'Longitude'), ft: Math.round(N(w.ft, -1500, 30000, 'Height')) }));
  if (o.worldClock) out.worldClock = A(o.worldClock, 6).map((z) => { try { new Date().toLocaleString('en-US', { timeZone: z.tz }); } catch (e) { bad(`${z.tz} is not a time zone`); } return { name: S(z.name, 30) || bad('A clock needs a name'), tz: S(z.tz, 60) }; });
  if (o.calendars) { const old = new Map((CFG.calendars || []).map((c) => [maskCal(c).saved, c])); out.calendars = A(o.calendars, 20).map((c) => (c.saved ? old.get(c.saved) || bad('That calendar link is no longer saved') : /^calendar\.[a-z0-9_]+$/.test(c.id || '') ? c.id : calPage(c.id || '') ? bad(CAL_PAGE) : /^(https?|webcal):\/\/\S+$/i.test(c.id || '') ? S(c.id, 600) : bad('A calendar is either calendar.something or a link'))); }
  if (o.follows) out.follows = A(o.follows, 30).map((f) => (LEAGUES[f.league] && /^\d+$/.test(f.id) ? { league: f.league, id: String(f.id), name: S(f.name), short: S(f.short || f.name), abbr: S(f.abbr || '', 8), color: /^#[0-9a-f]{6}$/i.test(f.color || '') ? f.color : null } : bad('That team is not in the list')));
  if (o.boards) out.boards = A(o.boards, 20).filter((k) => LEAGUES[k]);
  if ('sportsFeed' in o) out.sportsFeed = U(o.sportsFeed, 'The calendar address');
  for (const k of ['sportsShortName', 'sportsHomeCity', 'sportsTeamName']) if (k in o) out[k] = S(o[k], 60);
  if ('sportsTeamId' in o) out.sportsTeamId = /^\d*$/.test(o.sportsTeamId) ? o.sportsTeamId : bad('The team id is a number');
  if ('sportsColor' in o) out.sportsColor = !o.sportsColor || /^#[0-9a-f]{6}$/i.test(o.sportsColor) ? o.sportsColor : bad('A color looks like #782f40');
  if (o.sportsFollow) out.sportsFollow = A(o.sportsFollow, 20).map((n) => ({ name: S(n, 40) })).filter((x) => x.name);
  return out;
}
async function applySettings(mine) {
  const before = { clim: CFG.climateStation, st: (CFG.weatherlink || {}).stationId };
  fs.writeFileSync(MINE + '.tmp', JSON.stringify(mine, null, 2), { mode: 0o600 }); fs.renameSync(MINE + '.tmp', MINE);
  await setupRun; // a try still under way would fill in the old settings
  loadSettings(); nearError = null; nearYearMissing = false; cache.clear(); asking.clear(); lastPlanes = null; SETUP.done = false; SETUP.error = SETUP.kind = SETUP.who = null; setupTries = 0;
  await setupLoop();
  if (CFG.climateStation !== before.clim) { try { fs.unlinkSync(CLIM); } catch (e) { /* not built yet */ } cache.delete('climate'); }
  if (before.st && (CFG.weatherlink || {}).stationId !== before.st) { try { fs.renameSync(WXH, WXH.replace('.json', `-${before.st}.json`)); } catch (e) { /* none kept */ } }
  REV = Date.now(); // every open board notices and reloads itself
}
// Places as they are typed, for the search boxes. Towns, parks and lakes come from Open-Meteo, street addresses from the Census
// Bureau. The Census needs the town, so a half-typed one ("1060 w addison, chic") is finished with Open-Meteo first.
// Neither needs a key, and only what was typed is sent, never the home location.
// name is what goes on the board: the town for a street address, so the address itself isn't on show.
async function findTowns(q) {
  const [city, st] = q.split(',').map((x) => x.trim()), abbr = (s) => ST[s] || s || ''; if (city.length < 2) return [];
  const j = await cached('towns:' + city, 3600, () => getJson(`https://geocoding-api.open-meteo.com/v1/search?count=30&countryCode=US&name=${encodeURIComponent(city)}`));
  return (j.results || []).filter((p) => /^PPL|^PRK|^LK|^MT|^AIRP/.test(p.feature_code || '')).map((p) => ({ name: `${p.name}, ${abbr(p.admin1)}`, title: `${p.name}, ${abbr(p.admin1)}`, detail: p.admin2 || '', lat: +p.latitude.toFixed(4), lon: +p.longitude.toFixed(4), town: /^PPL/.test(p.feature_code) }))
    .filter((p) => !st || p.name.toLowerCase().includes(', ' + st) || Object.entries(ST).some(([n, a]) => n.toLowerCase().startsWith(st) && p.name.endsWith(a)));
}
// Towns and mountains anywhere, with their height, for the snow forecast.
async function findSnow(q) {
  const [city, where = ''] = q.split(',').map((x) => x.trim()), j = await cached('snowtowns:' + city, 3600, () => getJson(`https://geocoding-api.open-meteo.com/v1/search?count=30&name=${encodeURIComponent(city)}`));
  return (j.results || []).filter((p) => p.elevation != null && p.elevation < 9000 && /^PPL|^PRK|^MT|^PK|^PASS|^SKI|^RESV|^RSRT/.test(p.feature_code || '')).map((p) => ({ name: p.name, region: p.country_code === 'US' ? ST[p.admin1] || p.admin1 || '' : p.country || '', state: p.admin1 || '', detail: [p.admin2 !== p.name && p.admin2, p.admin1, p.country_code !== 'US' && p.country].filter(Boolean).join(', '), lat: +p.latitude.toFixed(4), lon: +p.longitude.toFixed(4), ft: Math.round(p.elevation / 0.3048) }))
    .filter((p) => !where || [p.region, p.state, p.detail].some((x) => x.toLowerCase().startsWith(where))).slice(0, 10);
}
async function findPlaces(q) {
  if (!/^\d+[a-z]?\s+\S/.test(q)) return (await findTowns(q)).slice(0, 10);
  const words = q.replace(/,/g, ' , ').split(/\s+/).filter(Boolean); if (words.length < 3) return [];
  const cap = (t) => t.toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const census = async (text) => {
    const j = await cached('census:' + text.toLowerCase(), 3600, () => getJson(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(text)}`));
    return ((j.result && j.result.addressMatches) || []).map((m) => { const [street, city, st, zip] = m.matchedAddress.split(',').map((x) => x.trim()), where = `${cap(city || '')}, ${st || ''}`; return { name: where, title: cap(street), detail: [where, zip].filter(Boolean).join(' '), lat: +m.coordinates.y.toFixed(4), lon: +m.coordinates.x.toFixed(4) }; });
  };
  let failed = null; const oops = (e) => { failed = e; return []; };
  let got = await census(q).catch(oops);
  if (!got.length) { // finish the town: what follows the comma, or else the last word or two
    const cut = q.indexOf(','), splits = cut > 0 ? [[q.slice(0, cut), q.slice(cut + 1).trim()]] : [1, 2].filter((n) => words.length - n >= 3).map((n) => [words.slice(0, -n).join(' '), words.slice(-n).join(' ')]);
    const tries = (await Promise.all(splits.map(async ([street, town]) => (town.length < 3 ? [] : (await findTowns(town).catch(oops)).filter((t) => t.town).slice(0, 4 / splits.length).map((t) => `${street}, ${t.name}`))))).flat();
    got = (await Promise.all(tries.map((t) => census(t).catch(oops)))).flat();
  }
  if (!got.length && failed) throw new Error('The address search is not answering. Try again in a minute');
  return got.filter((p, i) => got.findIndex((x) => x.title === p.title && x.detail === p.detail) === i).slice(0, 10);
}
// Every lake and river gauge the Weather Service publishes, from Iowa State's station lists (one a state), kept for a month.
let GAUGES = null, gaugesBusy = null;
function allGauges() {
  const file = path.join(DATA, 'gauges.json'), fresh = (g) => g && Date.now() - g.t < (g.missing ? 600000 : 30 * 86400000);
  if (!GAUGES) try { GAUGES = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first time */ }
  if (fresh(GAUGES)) return Promise.resolve(GAUGES.list);
  return gaugesBusy = gaugesBusy || (async () => {
    const todo = Object.values(ST).filter((s) => !/^(DC|PR)$/.test(s)), list = [], again = new Set(); let missing = 0;
    await Promise.all([1, 2, 3, 4].map(async () => { for (let s; (s = todo.pop());) try {
      for (const f of JSON.parse((await getBuf(`https://mesonet.agron.iastate.edu/geojson/network/${s}_DCP.geojson`, 45000)).buf).features) {
        const p = f.properties; if (!p.attributes || p.attributes.HAS_HML !== '1' || !f.geometry) continue;
        list.push({ id: p.sid, name: p.sname.replace(/\s*\(in \w*\)?$/i, '').replace(/\s+/g, ' ').trim(), county: p.county || '', state: s, lat: +f.geometry.coordinates[1].toFixed(4), lon: +f.geometry.coordinates[0].toFixed(4), ...(p.online ? {} : { off: true }) });
      }
    } catch (e) { if (again.has(s)) missing++; else { again.add(s); todo.unshift(s); } } }));
    if (!list.length) { if (GAUGES) return GAUGES.list; throw new Error('The list of gauges is not answering. Try again in a minute'); }
    if (missing && GAUGES && GAUGES.list.length > list.length) return GAUGES.list;
    GAUGES = { t: Date.now(), missing, list };
    try { fs.writeFileSync(file, JSON.stringify(GAUGES)); } catch (e) { /* optional */ }
    return list;
  })().finally(() => { gaugesBusy = null; });
}
// "Leech Lake near Walker (in NAVD88)" is Leech Lake on the board
const shortGauge = (n) => { let t = n.replace(/\s*\(.*$/, '').replace(/^at\s+/i, ''); t = t.split(/\s+(?:at|near|nr|above|below|abv|blw)\s+/i)[0].trim() || n; return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : t; };
async function settingsApi(name, url, req, send) {
  if (!trusted(req)) return send(403, JSON.stringify({ error: 'Open settings from Big Board in the Home Assistant sidebar.' }));
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 60);
  try {
    if (name === 'settings/teams') { // every league at once; the best matches first
      if (q.length < 2) return send(200, '[]');
      const words = q.split(/\s+/), only = url.searchParams.get('league'), sets = await Promise.all(Object.keys(LEAGUES).filter((k) => !only || k === only).map(async (k) => { try { return (await teamsOf(k)).map((t) => ({ league: k, leagueName: LEAGUES[k].name, ...t })); } catch (e) { return []; } }));
      const score = (t) => { const n = t.name.toLowerCase(), l = t.loc.toLowerCase(), a = t.abbr.toLowerCase(); if (!words.every((w) => (' ' + n + ' ' + a).includes(' ' + w) || (' ' + t.leagueName.toLowerCase()).includes(' ' + w))) return null; return (l === q || n === q ? 100 : 0) + (a === q ? 60 : 0) + (n.startsWith(q) ? 40 : 0) + (/^(nfl|nba|mlb|nhl)$/.test(t.league) ? 20 : /^c(fb|bb)$/.test(t.league) ? 5 : 0) - n.length / 10; };
      return send(200, JSON.stringify(sets.flat().map((t) => [score(t), t]).filter((x) => x[0] !== null).sort((a, b) => b[0] - a[0]).slice(0, 40).map((x) => x[1])));
    }
    if (name === 'settings/planetypes') return send(200, JSON.stringify(q.length < 2 ? [] : await findTypes(q)));
    if (name === 'settings/places') return send(200, JSON.stringify(q.length < 2 ? [] : await findPlaces(q)));
    if (name === 'settings/snow') return send(200, JSON.stringify(q.length < 3 ? [] : await findSnow(q)));
    if (name === 'settings/gauges') { // by name or code, nearest first; near= lists the ones around a place instead
      const by = (url.searchParams.get('from') || '').toUpperCase(), near = (url.searchParams.get('near') || '').split(',').map(Number), at = near.length === 2 && near.every(isFinite), all = await allGauges(), lakeish = /\b(lake|pond|reservoir|lk)\b/i;
      const own = all.find((g) => g.id === by), words = q.split(/[\s,]+/).filter(Boolean), P = at ? { lat: near[0], lon: near[1] } : own || CFG.home;
      const rank = (g) => (at ? (lakeish.test(g.short) && g.miles <= 30 ? 0 : 1) : words.every((w) => (' ' + g.name.toLowerCase()).includes(' ' + w)) ? 0 : 1); // around a place, lakes before rivers and ditches; by name, a match in the name itself
      const r = all.filter((g) => at || (words.length && words.every((w) => (' ' + g.name + ' ' + g.id + ' ' + g.county + ' ' + g.state).toLowerCase().includes(' ' + w))))
        .map((g) => ({ ...g, short: shortGauge(g.name), miles: P.lat == null ? null : Math.round(milesAndBearing(P.lat, P.lon, g.lat, g.lon).miles) })).filter((g) => !at || g.miles <= 75)
        .sort((a, b) => rank(a) - rank(b) || a.miles - b.miles).slice(0, 25);
      const places = at || q.length < 3 ? [] : (await findPlaces(q).catch(() => [])).slice(0, 6).map((p) => ({ ...p, place: true }));
      return send(200, JSON.stringify([...(places.length && /^\d/.test(q) ? places : []), ...r, ...(/^\d/.test(q) ? [] : places)]));
    }
    if (name === 'settings/tides') {
      const all = await cached('tidelist', 86400, async () => (await getJson('https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions')).stations.map((x) => ({ id: x.id, name: x.name, state: x.state, lat: x.lat, lon: x.lng })));
      const H = CFG.home, r = all.filter((x) => !q || q.split(/[\s,]+/).every((w) => (' ' + x.name + ' ' + x.state + ' ' + x.id).toLowerCase().includes(w))).map((x) => ({ ...x, miles: H.lat == null ? null : Math.round(milesAndBearing(H.lat, H.lon, x.lat, x.lon).miles) })).sort((a, b) => a.miles - b.miles);
      return send(200, JSON.stringify(r.slice(0, 25).map((x) => ({ ...x, name: shortTide(x.name), full: x.name }))));
    }
    if (name === 'settings/currents') {
      const H = CFG.home, all = await allCurrentStations(), r = all.filter((x) => q.split(/[\s,]+/).every((w) => (x.name + ' ' + x.id).toLowerCase().includes(w))).map((x) => ({ id: x.id, name: shortCurrent(x.name), full: x.name, miles: H.lat == null ? null : Math.round(milesAndBearing(H.lat, H.lon, x.lat, x.lon).miles) })).sort((a, b) => a.miles - b.miles);
      return send(200, JSON.stringify(r.slice(0, 25)));
    }
    if (name === 'settings/calstatus') return send(200, JSON.stringify(await calStatus()));
    if (name === 'settings/calendars') {
      if (!process.env.SUPERVISOR_TOKEN) return send(200, '[]');
      const j = await getJson('http://supervisor/core/api/calendars', { Authorization: 'Bearer ' + process.env.SUPERVISOR_TOKEN });
      return send(200, JSON.stringify(j.map((c) => ({ id: c.entity_id, label: c.name }))));
    }
    if (name === 'settings' && req.method === 'GET') return send(200, JSON.stringify({ ...(await settingsNow()), follows: await follows().catch(() => []) }));
    // these two can wait on other sites, so the page asks for them after it has drawn
    if (name === 'settings/near') return send(200, JSON.stringify(await nearStatus()));
    if (name === 'settings/top') return send(200, JSON.stringify([...(await topKeys(COLLEGE))]));
    if (name === 'settings' && (req.method === 'POST' || req.method === 'DELETE')) {
      // the header below can't be sent by another website without permission, which is what stops one from changing settings
      if (req.headers['x-big-board'] !== '1') return send(403, JSON.stringify({ error: 'Not allowed' }));
      if (req.method === 'DELETE') { await applySettings({}); return send(200, JSON.stringify({ ok: true, setupError: SETUP.error, setupKind: SETUP.kind })); }
      let body = ''; for await (const ch of req) { body += ch; if (body.length > 200000) return send(413, JSON.stringify({ error: 'Too much at once' })); }
      const clean = cleanSettings(JSON.parse(body)), mine = readMine();
      for (const [k, v] of Object.entries(clean)) mine[k] = k === 'weatherlink' ? { ...(mine.weatherlink || {}), ...v } : v;
      await applySettings(mine);
      return send(200, JSON.stringify({ ok: true, setupError: SETUP.error, setupKind: SETUP.kind }));
    }
    return send(404, JSON.stringify({ error: 'no such setting' }));
  } catch (e) { return send(400, JSON.stringify({ error: String(e.message || e) })); }
}
const ST = Object.fromEntries('Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,District of Columbia DC,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Puerto Rico PR,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY'.split(',').map((x) => [x.slice(0, -3), x.slice(-2)]));

// One line in the log when a feed stops answering and one when it is back, not one for every try.
const feedDown = new Set();
function feedLog(name, err) {
  if (err && !feedDown.has(name)) { feedDown.add(name); console.log(`${name}: not answering (${err})`); }
  else if (!err && feedDown.delete(name)) console.log(`${name}: answering again`);
}
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, type) => { res.writeHead(code, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store' }); res.end(body); };
  try {
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5);
      if (name === 'route') { const q = new URL(req.url, 'http://x').searchParams; return send(200, JSON.stringify(await route(q.get('cs'), q.get('list') === '2'))); }
      if (name === 'rev') return send(200, JSON.stringify({ rev: rev() }));
      if (name === 'game' && LEAGUES[url.searchParams.get('league')]) { try { return send(200, JSON.stringify(await gameDeep(url.searchParams.get('league')))); } catch (e) { return send(200, JSON.stringify({ error: String(e.message || e) })); } }
      if (name.startsWith('settings')) return settingsApi(name, url, req, send);
      if (name === 'config') return send(200, JSON.stringify({ theme: themeCfg(), startChannel: startChannel(), watch: { miles: watchCfg().miles, seconds: watchCfg().seconds }, home: CFG.home, adsb: { ringMiles: CFG.adsb.ringMiles, mapMiles: CFG.adsb.mapMiles, planesMiles: planesMiles(), alertSeconds: CFG.adsb.alertSeconds ?? 20, configured: planeSources().length > 0 || DEMO, poll: DEMO ? 2 : CFG.adsb.url ? 1 : NET_GAP() }, rotateSeconds: CFG.rotateSeconds, worldClock: CFG.worldClock || [], homeTide: CFG.homeTideStation, demo: DEMO, us: US, metarMap: CFG.metarMap === 'satellite' ? 'satellite' : 'chart', screens: screensOn(), screenSeconds: CFG.screenSeconds || {}, tideBox: CFG.tideBox, elsewhereCount: (CFG.elsewhere || []).length, hasCalendars: (CFG.calendars || []).length > 0, lakeName: CFG.lake ? CFG.lake.name : null, hasLake: !!(CFG.lake && CFG.lake.gauge), region: regionBox(), hasYear: !!CFG.climateStation, hasStation: !!(CFG.weatherlink && CFG.weatherlink.apiKey && CFG.weatherlink.apiSecret), rev: rev(), canEdit: trusted(req), boards: BOARDS().map((k) => [k, LEAGUES[k].name]), hasTeams: hasTeams(), sports: { short: CFG.sportsShortName || 'Sports', color: CFG.sportsColor || '#2f4a6d' }, setup: { done: SETUP.done || DEMO, error: SETUP.error, kind: SETUP.kind, who: SETUP.who } }));
      if (!FEEDS[name]) return send(404, JSON.stringify({ error: 'no such feed' }));
      if (!SETUP.done && !DEMO) return send(200, JSON.stringify({ error: SETUP.error ? 'Setup: ' + SETUP.error : 'Starting up…' }));
      if (DEMO && name !== 'moon') { const d = name === 'lake' && !CFG.lake ? null : demo(name); if (d) return send(200, JSON.stringify(d)); if (name === 'elsewhere') return send(200, JSON.stringify((CFG.elsewhere || []).map((p) => ({ ...demo('weather'), name: p.name })))); }
      if (name === 'games' && /^live2?$/.test(url.searchParams.get('mock') || '')) return send(200, JSON.stringify(await gamesMock(url.searchParams.get('mock'))));
      try { const v = await FEEDS[name](); feedLog(name, v && v.partial ? 'part of it' : null); return send(200, JSON.stringify(v)); }
      catch (e) { feedLog(name, String(e.message || e)); return send(200, JSON.stringify({ error: String(e.message || e) })); }
    }
    if (url.pathname.startsWith('/img/')) {
      if (url.pathname === '/img/radar-loop') { // one frame of the close-up radar loop, by its time (UTC, on a 5-minute mark)
        const t = url.searchParams.get('t') || '', at = Date.parse(t + ':00Z');
        if (!/^\d{4}-\d\d-\d\dT\d\d:\d[05]$/.test(t) || !(Date.now() - at < 3 * 3600000 && at <= Date.now())) return send(404, 'no such frame', 'text/plain');
        const src = LOOP_SOURCES.find((x) => x.id === (url.searchParams.get('s') || 'iem')); if (!src) return send(404, 'no such source', 'text/plain');
        for (const k of cache.keys()) if (k.startsWith('loop:') && Date.now() - Date.parse(k.slice(5, 21) + ':00Z') > 3 * 3600000) cache.delete(k);
        try {
          const v = await loopFrame(src, at);
          res.writeHead(200, { 'Content-Type': v.type, 'Cache-Control': 'max-age=7200' }); return res.end(v.buf);
        } catch (e) { return send(502, String(e.message || e), 'text/plain'); }
      }
      const im = IMAGES[url.pathname.slice(5)];
      if (!im) return send(404, 'no such image', 'text/plain');
      if (!SETUP.done && !DEMO) return send(503, 'starting up', 'text/plain');
      try {
        const v = await cached('img:' + url.pathname, im.ttl, () => (im.sources ? imageFrom(url.pathname.slice(5), im.sources) : baseMap(im.url())));
        if (!/^image\//.test(v.type)) throw new Error('map server did not return a picture');
        res.writeHead(200, { 'Content-Type': v.type, 'Cache-Control': 'max-age=120' });
        return res.end(v.buf);
      } catch (e) { return send(502, String(e.message || e), 'text/plain'); }
    }
    let file = path.normalize(path.join(PUB, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(PUB)) return send(403, 'no', 'text/plain');
    fs.readFile(file, (err, data) => err ? send(404, 'not found', 'text/plain') : send(200, data, TYPES[path.extname(file)] || 'application/octet-stream'));
  } catch (e) { send(500, JSON.stringify({ error: String(e.message || e) })); }
}).listen(+process.env.PORT || CFG.port, () => console.log(`Big Board running at http://localhost:${+process.env.PORT || CFG.port}${DEMO ? '  (sample data)' : ''}`));
// Tries again after 5 seconds, then 10, 20 and 40, then once a minute.
let setupTimer = null, setupTries = 0, setupRun = null;
function setupLoop() { clearTimeout(setupTimer); return setupRun = trySetup(); }
async function trySetup() {
  try { await resolveSetup(); SETUP.error = SETUP.kind = SETUP.who = null; if (setupTries) console.log('Setup finished'); setupTries = 0; }
  catch (e) {
    const secs = Math.min(60, 5 * 2 ** setupTries++);
    SETUP.error = String(e.message || e); SETUP.kind = e.kind || 'other'; SETUP.who = e.who || null;
    console.log(`Setup not finished, trying again in ${secs} seconds: ${SETUP.error}${e.why ? ` (${e.why})` : ''}`);
    setupTimer = setTimeout(setupLoop, secs * 1000);
  }
}
setupLoop();
planeTypes().catch(() => {}); // names for the plane alerts; without it they show the type code
