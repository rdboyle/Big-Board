// Big Board page. Talks only to its own server (api/... and img/..., relative so it also works inside Home Assistant).
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = {};            // latest data per feed
let CFG = null;
// The chance of rain has its own column, so the wording that repeats it is dropped to keep the text short.
const shortSky = (t) => (t || '').replace(/\b(Slight Chance|Chance|Likely|Isolated|Scattered)\b ?/g, '').replace(/Thunderstorms/g, 'T-storms').replace(/ And /g, ' and ').replace(/ then /g, ', then ').replace(/\s+/g, ' ').trim();
const ALL_SCREENS = [['home', 'Home'], ['planes', 'Planes'], ['cats', 'METARs'], ['delays', 'Delays'], ['space', 'Space'], ['radar', 'Radar'], ['today', 'Today'], ['wx', 'Month'], ['wx2', 'Wind'], ['lake', 'Water'], ['tides', 'Tides'], ['snow', 'Snow'], ['snow2', 'Snow watch'], ['splive', 'Live'], ['spover', 'Overview'], ['spteam', 'In season'], ['spgame', 'Game'], ['spwatch', 'Watch list'], ['sports', 'Sports']];
let SCREENS = ALL_SCREENS, SCREENS_MAIN = ALL_SCREENS; // SCREENS is the channel on now; see channels.js
const THEMES = ['dark', 'sectional', 'almanac', 'eink', 'splitflap', 'christmas'];
let current = 0, paused = false, alertUntil = 0;
// The rotation timer counts down only while its screen is actually showing, so a plane alert or a pause holds it.
let ALERT_MS = 20000; // how long a new-plane alert stays up: alertSeconds in settings, 0 for no takeover
let remaining = 0, flipTotal = 1, lastTick = Date.now(), bumped = false;

const time = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayName = (d) => new Date(d).toLocaleDateString([], { weekday: 'short' });
const dash = (v, unit = '') => (v == null || Number.isNaN(v) ? '–' : v + unit);
const compass = (deg) => (deg == null ? '' : ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(deg / 22.5) % 16]);
const ICONS = [
  [/football/i, '<ellipse cx="12" cy="12" rx="9.5" ry="5.5" transform="rotate(-35 12 12)"/><path d="M9.5 14.5l5-5M10.6 11.2l2.2 2.2M12.4 9.9l1.7 1.7"/>'],
  [/basketball/i, '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5v19M5.3 5.3c3.2 3.6 3.2 9.8 0 13.4M18.7 5.3c-3.2 3.6-3.2 9.8 0 13.4"/>'],
  [/baseball|softball/i, '<circle cx="12" cy="12" r="9.5"/><path d="M6.2 4.4c2.8 4.6 2.8 10.6 0 15.2M17.8 4.4c-2.8 4.6-2.8 10.6 0 15.2"/>'],
  [/soccer/i, '<circle cx="12" cy="12" r="9.5"/><path d="M12 7.6l4.2 3-1.6 4.9H9.4l-1.6-4.9zM12 7.6V2.5M16.2 10.6l4.8-1.6M14.6 15.5l3 4.1M9.4 15.5l-3 4.1M7.8 10.6L3 9"/>'],
  [/volleyball/i, '<circle cx="12" cy="12" r="9.5"/><path d="M12 12c0-4 1.6-7.4 4.6-8.4M12 12c3.5 2 5.6 5.1 5 8.3M12 12c-3.5 2-7.2 1.7-9.3-.6M12 2.5c-3 2.6-4.2 6-3.6 9.8M21.3 13.5c-3.7 1.3-7.3.6-9.9-2.1M6.6 19.8c.8-3.8 3.2-6.6 6.9-7.8"/>'],
  [/hockey/i, '<path d="M5 3l6.5 13.5H19a2.2 2.2 0 0 1 0 4.5h-9.2L2.5 4.5M15.5 11.5h5V14h-5z"/>'],
  [/tennis/i, '<ellipse cx="14.5" cy="9" rx="6" ry="7" transform="rotate(35 14.5 9)"/><path d="M10 15.2L3.5 21.5M10.2 5.6l8.4 6.2M8.6 9.6l8.2 5.6"/>'],
  [/golf/i, '<path d="M9 21V3l9 3.8L9 10.6M4.5 21h11"/>'],
  [/swim|div/i, '<path d="M2.5 10c2.4-2 4-2 6.4 0s4 2 6.3 0 4-2 6.3 0M2.5 15.5c2.4-2 4-2 6.4 0s4 2 6.3 0 4-2 6.3 0"/>'],
  [/track|cross/i, '<rect x="2.5" y="6" width="19" height="12" rx="6"/><rect x="6.5" y="9.5" width="11" height="5" rx="2.5"/>'],
];
const sportIcon = (name, size = 30) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none">${(ICONS.find((i) => i[0].test(name)) || [0, '<path d="M5 21V3l14 5-14 5"/>'])[1]}</svg>`;
const gameLine = (g) => (g.event ? esc(g.opponent) : `${g.away ? 'at' : 'vs'} ${esc(g.opponent)}`); // meets have no opponent, just a name
const gameWhen = (g) => { const d = new Date(g.when), soon = g.when - Date.now() < 6 * 86400000; return (soon ? dayName(d) : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '')) + (g.allDay ? '' : ' ' + time(d)); };
// Shorter, for the sports screen's list: "Tue 6 PM" this week, "Tue 12/29 6 PM" further out.
const gameWhenShort = (g) => { const d = new Date(g.when), soon = g.when - Date.now() < 6 * 86400000; const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', ''); return (soon ? dayName(d) : `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getMonth() + 1}/${d.getDate()}`) + (g.allDay ? '' : ' ' + t); };
const failed = (d, what) => (!d ? `<div class="err">Loading ${what}…</div>` : d.error ? `<div class="err">No ${what} right now (${esc(d.error)})</div>` : '');

// ---------- loading ----------
// A read that failed, or came back with parts missing, is tried again after 5 seconds, then 10, 20 and so on up to 5 minutes,
// so a page doesn't sit empty until its next turn, which can be 10 minutes away.
const again = {}, tries = {};
function retry(name) {
  clearTimeout(again[name]); const d = S[name]; if (!d || !(d.error || d.partial)) { tries[name] = 0; return; }
  tries[name] = tries[name] || 0; again[name] = setTimeout(() => load(name), Math.min(300, 5 * 2 ** tries[name]) * 1000); tries[name]++;
}
const loading = {};
async function load(name) {
  // planes are asked for every second, so one slow answer isn't asked for again on top (it would hold up every other read)
  if (name === 'planes') { if (Date.now() - (loading.planes || 0) < 40000) return; loading.planes = Date.now(); }
  const mock = name === 'games' && new URLSearchParams(location.search).get('mock');
  try { S[name] = await (await fetch('api/' + name + (mock ? '?mock=' + encodeURIComponent(mock) : ''))).json(); } catch (e) { S[name] = { error: 'server not reachable' }; }
  if (name === 'planes') { loading.planes = 0; S.planesAt = Date.now() - (S.planes.age || 0) * 1000; }
  retry(name); render(name);
}
function every(name, seconds) { load(name); setInterval(() => load(name), seconds * 1000); }

// ---------- climate: where a reading falls among every year on record ----------
const climDay = (dateKey) => S.climate && S.climate.days && S.climate.days[dateKey.slice(5)];
function pctOf(q, v) { // q holds 21 evenly spaced quantiles, 0% to 100%
  if (v <= q[0]) return 0; if (v >= q[20]) return 100;
  for (let i = 0; i < 20; i++) if (v <= q[i + 1]) return Math.round((i + (q[i + 1] === q[i] ? 0.5 : (v - q[i]) / (q[i + 1] - q[i]))) * 5);
  return 100;
}
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------- tides ----------
const parseLocal = (s) => { const m = s.match(/(\d+)-(\d+)-(\d+) (\d+):(\d+)/); return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime(); };
function tideAt(hilo, t) {
  for (let i = 0; i < hilo.length - 1; i++) {
    const a = hilo[i], b = hilo[i + 1], ta = parseLocal(a.t), tb = parseLocal(b.t);
    if (t >= ta && t <= tb) return { ft: a.ft + (b.ft - a.ft) * (1 - Math.cos(Math.PI * (t - ta) / (tb - ta))) / 2, rising: b.ft > a.ft, next: b };
  }
  return null;
}
// How fast the water is rising or falling right now, in feet per hour: the slope of the same curve tideAt draws.
function tideRate(hilo, t) {
  for (let i = 0; i < hilo.length - 1; i++) {
    const a = hilo[i], b = hilo[i + 1], ta = parseLocal(a.t), tb = parseLocal(b.t);
    if (t >= ta && t <= tb) return (b.ft - a.ft) * Math.PI / 2 * Math.sin(Math.PI * (t - ta) / (tb - ta)) / ((tb - ta) / 3600000);
  }
  return null;
}
// The tidal current at a pass right now, in knots: + is flood (coming in), − is ebb (going out). Stations that publish only
// the turning points (slack, strongest flood, strongest ebb) are joined with the same smooth curve as the tides.
function currentAt(pts, t) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], ta = parseLocal(a.t), tb = parseLocal(b.t);
    if (t >= ta && t <= tb) return a.v + (b.v - a.v) * (1 - Math.cos(Math.PI * (t - ta) / (tb - ta))) / 2;
  }
  return null;
}

// ---------- the big picture of tidal flow ----------
// Where the water is heading across the whole map, worked out from the tide predictions alone: where the coast is rising,
// water must be flowing toward it; where it is falling, away. Each point of open water is pulled toward (or pushed from)
// every station, the nearest counting most, in proportion to how fast that station is rising or falling. Drifting particles
// trace the result. It is an illustration from the predictions, not a measured current.
const FLOW = { field: null, mask: null, at: 0, parts: [], running: false, gen: 0, W: 1480, H: 880, cell: 20 };
function flowMask(img) {
  const c = document.createElement('canvas'); c.width = FLOW.W; c.height = FLOW.H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, FLOW.W, FLOW.H);
  const d = x.getImageData(0, 0, FLOW.W, FLOW.H).data, m = new Uint8Array(FLOW.W * FLOW.H);
  for (let i = 0; i < m.length; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; m[i] = b > r + 35 && b > g + 15 ? 1 : 0; }
  FLOW.mask = m;
}
function flowField() {
  const t = S.tides, G = CFG.tideBox; if (!t || !t.stations || !G) return;
  const now = Date.now(), st = t.stations.filter((q) => q.hilo && q.hilo.length).map((q) => ({ x: (q.lon - G.w) / (G.e - G.w) * FLOW.W, y: (G.n - q.lat) / (G.n - G.s) * FLOW.H, r: tideRate(q.hilo, now) || 0 }));
  if (!st.length) return;
  const C = FLOW.cell, nx = Math.ceil(FLOW.W / C) + 1, ny = Math.ceil(FLOW.H / C) + 1, f = new Float32Array(nx * ny * 3);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const px = i * C, py = j * C; let vx = 0, vy = 0, sw = 0, sr = 0;
    for (const q of st) {
      const dx = q.x - px, dy = q.y - py, d = Math.hypot(dx, dy) + 30, w = 1 / (d * d);
      vx += w * q.r * dx / d; vy += w * q.r * dy / d; sw += w; sr += w * q.r;
    }
    const k = (j * nx + i) * 3; f[k] = vx / sw; f[k + 1] = vy / sw; f[k + 2] = sr / sw; // +: heading for a rising coast
  }
  FLOW.field = { f, nx, ny }; FLOW.at = now;
}
function flowAt(x, y) {
  const F = FLOW.field, C = FLOW.cell, i = Math.max(0, Math.min(F.nx - 2, Math.floor(x / C))), j = Math.max(0, Math.min(F.ny - 2, Math.floor(y / C)));
  const fx = x / C - i, fy = y / C - j, g = (a, b, n) => F.f[((j + b) * F.nx + i + a) * 3 + n];
  const v = (n) => (g(0, 0, n) * (1 - fx) + g(1, 0, n) * fx) * (1 - fy) + (g(0, 1, n) * (1 - fx) + g(1, 1, n) * fx) * fy;
  return [v(0), v(1), v(2)];
}
function flowSpawn(p) {
  for (let n = 0; n < 40; n++) { const x = Math.random() * FLOW.W, y = Math.random() * FLOW.H; if (FLOW.mask[(y | 0) * FLOW.W + (x | 0)]) { p.x = x; p.y = y; p.age = Math.random() * 120 | 0; return; } }
  p.x = -1; p.age = 0;
}
function flowLoop(gen) {
  if (gen !== FLOW.gen) return; // a newer loop has taken over
  const cv = document.getElementById('flowcv');
  if (!cv || !cv.offsetParent || !FLOW.mask) { FLOW.running = false; return; } // the tides screen is not showing: stop until it is
  if (!FLOW.field || Date.now() - FLOW.at > 60000) flowField();
  if (!FLOW.field) { FLOW.running = false; return; }
  const x = cv.getContext('2d');
  if (!FLOW.parts.length) for (let n = 0; n < 1100; n++) { const p = {}; flowSpawn(p); FLOW.parts.push(p); }
  // fade the trails, then move every particle along the field
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, 0, FLOW.W, FLOW.H);
  x.globalCompositeOperation = 'source-over'; x.lineWidth = 1.6;
  const SPEED = 9; // pixels a frame for a coast rising or falling one foot an hour
  for (const p of FLOW.parts) {
    if (p.x < 0 || --p.age < 0) { flowSpawn(p); p.age = 60 + (Math.random() * 90 | 0); continue; }
    const [vx, vy, sgn] = flowAt(p.x, p.y), nx = p.x + vx * SPEED, ny = p.y + vy * SPEED;
    if (nx < 0 || ny < 0 || nx >= FLOW.W || ny >= FLOW.H || !FLOW.mask[(ny | 0) * FLOW.W + (nx | 0)]) { p.x = -1; continue; }
    x.strokeStyle = sgn >= 0 ? 'rgba(79,209,197,.85)' : 'rgba(245,166,91,.85)';
    x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(nx, ny); x.stroke(); p.x = nx; p.y = ny;
  }
  requestAnimationFrame(() => setTimeout(() => flowLoop(gen), 16));
}
function flowStart(restart) {
  if (FLOW.running && !restart) return;
  if (!FLOW.mask) { if (!FLOW.loading) { FLOW.loading = true; const im = new Image(); im.onload = () => { flowMask(im); flowStart(true); }; im.src = 'img/base-tides'; } return; }
  FLOW.running = true; const g = ++FLOW.gen; requestAnimationFrame(() => flowLoop(g));
}

// ---------- planes ----------
const altColor = (a) => (a == null ? '#c9d3dd' : a < 5000 ? '#3ecf6e' : a < 30000 ? '#f5b942' : '#7fd4ff');
const altText = (a) => (a == null ? '' : a >= 18000 ? 'FL' + Math.round(a / 100) : a.toLocaleString());
const trend = (v) => (v == null ? '' : v > 300 ? '↑' : v < -300 ? '↓' : '');
// Where a plane is right now: its last reported position carried along its track at its speed for the seconds since
// the plane sent it (up to a minute), so the arrows glide between updates instead of jumping.
function livePos(p) {
  const dt = Math.min(60, Math.max(0, (Date.now() - (S.planesAt || Date.now())) / 1000 + (p.posAge || 0))), K = Math.PI / 180;
  let e = (p.lon - CFG.home.lon) * 69.05 * Math.cos(CFG.home.lat * K), n = (p.lat - CFG.home.lat) * 69.05;
  if (p.speed && p.track != null) { const mi = p.speed * 1.15078 * dt / 3600; e += mi * Math.sin(p.track * K); n += mi * Math.cos(p.track * K); }
  return { e, n, miles: Math.hypot(e, n) };
}
// Puts new content in a tile but keeps the map pictures already there, so a tile redrawn every second doesn't load them again.
// One that failed to load is tried again after 30 seconds.
function redraw(el, html) {
  const t = document.createElement('template'), now = Date.now(), had = [...el.querySelectorAll('img')].filter((i) => !i.complete || i.naturalWidth || now - i.since < 30000), back = []; t.innerHTML = html;
  for (const i of t.content.querySelectorAll('img')) {
    const o = had.find((x) => x.getAttribute('src') === i.getAttribute('src') && x.getAttribute('style') === i.getAttribute('style'));
    if (o) { const hold = document.createElement('i'); i.replaceWith(hold); back.push([hold, o]); } else i.since = now; // the old picture goes back once the rest is on the page: inside the template it would load again
  }
  el.replaceChildren(t.content); for (const [hold, o] of back) hold.replaceWith(o);
}
const LABEL_SPOT = new Map(); // which spot around its arrow each plane's label last used, per map size
// mode '' = home tile and alert map with range rings; 'p' = Planes screen: a wider map, where only planes inside the ring and the
// ones you watch for are labelled; the rest are just arrows, and the list beside the map names the nearest.
// hi = hex of a plane to call out (the new plane on the alert screen).
// Heavy jets and helicopters are circled too, but airliners overhead are often heavy, so those wait for the ring.
const labelWorthy = (w) => !!w && !/heavy|helicopter/.test(w.kind);
function planeSvg(w, h, big, mode = '', hi = null) {
  const d = S.planes || {}, ppm = (h / 2) / (mode === 'p' ? CFG.adsb.planesMiles : CFG.adsb.mapMiles), cx = w / 2, cy = h / 2, ring = d.ringMiles || CFG.adsb.ringMiles;
  const wide = mode === 'p', fs = wide ? 21 : big ? 28 : 19, r = (mi) => mi * ppm, rings = !wide, labelAll = false;
  let g = rings ? `<g fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"><circle cx="${cx}" cy="${cy}" r="${r(5)}"/><circle cx="${cx}" cy="${cy}" r="${r(10)}"/><circle cx="${cx}" cy="${cy}" r="${r(15)}" stroke-dasharray="4 8"/></g>` + `<g fill="#fff" font-size="${fs - 2}" stroke="#000" stroke-width="4" paint-order="stroke"><text x="${cx + 6}" y="${cy - r(5) - 4}">5</text><text x="${cx + 6}" y="${cy - r(10) - 4}">10 mi</text></g>` : `<g fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2"><circle cx="${cx}" cy="${cy}" r="${r(ring)}"/><circle cx="${cx}" cy="${cy}" r="${r(50)}" stroke-dasharray="4 9"/></g><text x="${cx + 6}" y="${cy - r(50) - 5}" fill="#fff" opacity=".8" font-size="18" stroke="#000" stroke-width="4" paint-order="stroke">50 mi</text>`;
  g += `<circle cx="${cx}" cy="${cy}" r="${wide ? 5 : big ? 10 : 6}" fill="#fff" stroke="#000" stroke-width="2"/>`;
  const s = wide ? 1.05 : big ? 1.7 : 1, R = 12 * s;
  const items = (d.planes || []).map((p) => { const q = livePos(p); return { p, x: cx + q.e * ppm, y: cy - q.n * ppm, inside: q.miles <= ring, miles: q.miles }; }).filter((o) => o.x > 8 && o.x < w - 8 && o.y > 8 && o.y < h - 8);
  // Labels are placed one at a time, nearest plane first, each taking the first spot around its arrow that is clear of
  // other arrows, labels already placed, the ring numbers and the corner chips. A far plane with no clear spot goes unlabelled.
  const taken = rings ? [{ x0: cx, x1: cx + 70 * s, y0: cy - r(10) - 26 * s, y1: cy - r(10) }, { x0: cx, x1: cx + 30 * s, y0: cy - r(5) - 26 * s, y1: cy - r(5) }] : [];
  const edge = (o) => o.x < 60 || o.x > w - 60 || o.y < 90 || o.y > h - 60; // too near the edge to ring: the arrow below points to it instead
  for (let i = items.length - 1; i >= 0; i--) if (items[i].p.hex === hi && edge(items[i])) items.splice(i, 1);
  const hot = items.find((o) => o.p.hex === hi);
  const HR = 30 * s; // the called-out plane's ring: other labels keep clear of it and of its NEW tag above
  if (hot) taken.push({ x0: hot.x - 36 * s, x1: hot.x + 36 * s, y0: hot.y - HR - fs - 12, y1: hot.y - HR + 4 });
  const top = big ? 4 : 52, foot = big ? h - 4 : h - 62; // the home tile has captions along its top and bottom
  if (!big) taken.push({ x0: 0, x1: w, y0: 0, y1: top }, { x0: 0, x1: w, y0: foot, y1: h });
  const clash = (b, me) => b.x0 < 4 || b.x1 > w - 4 || b.y0 < 4 || b.y1 > h - 4 || taken.some((t) => b.x0 < t.x1 && b.x1 > t.x0 && b.y0 < t.y1 && b.y1 > t.y0) || items.some((o) => { const rr = o === hot ? HR : o.p.watch ? R * 1.5 : R; return o !== me && o.x + rr > b.x0 && o.x - rr < b.x1 && o.y + rr > b.y0 && o.y - rr < b.y1; });
  for (const o of items.slice().sort((a, b) => (b.p.hex === hi) - (a.p.hex === hi) || (b.inside - a.inside) || (a.miles - b.miles))) {
    if (wide && !o.inside && !labelWorthy(o.p.watch)) { LABEL_SPOT.delete(`${w}:${o.p.hex}`); continue; }
    const p = o.p, f2 = o.inside || labelAll ? fs : fs - 3, l1 = (p.flight || p.hex) + (p.type ? ' ' + p.type : ''), l2 = (p.watch ? p.watch.word + ' · ' : '') + (p.alt == null ? (p.speed == null ? '' : `${p.speed} kt`) : `${altText(p.alt)}${p.speed == null ? ' ' + trend(p.vrate) : ` ${trend(p.vrate) || '–'} ${p.speed} kt`}`);
    const bw = Math.max(l1.length, l2.length) * f2 * 0.5 + 6, bh = f2 * 2 + 6, gap = o === hot ? HR + 8 : (p.watch ? 21 : 14) * s;
    const spots = [['start', o.x + gap, o.y - bh / 2], ['end', o.x - gap, o.y - bh / 2], ['start', o.x + gap, o.y + 4], ['start', o.x + gap, o.y - bh - 4], ['end', o.x - gap, o.y + 4], ['end', o.x - gap, o.y - bh - 4], ['middle', o.x, o.y + R + 2], ['middle', o.x, o.y - R - bh - 2]];
    const boxOf = ([a, x, y]) => ({ a, x, y, x0: a === 'start' ? x : a === 'end' ? x - bw : x - bw / 2, x1: a === 'start' ? x + bw : a === 'end' ? x : x + bw / 2, y0: y, y1: y + bh });
    // a label keeps the spot it had last time for as long as that spot stays clear, so labels don't hop as planes move
    const key = `${w}:${p.hex}`, prev = LABEL_SPOT.get(key), order = prev != null ? [prev, ...spots.keys()].filter((k, i, a) => a.indexOf(k) === i) : [...spots.keys()];
    const pick = order.find((k) => !clash(boxOf(spots[k]), o)), k = pick ?? (o.inside || labelAll || p.watch || o === hot ? (prev ?? Math.max(0, spots.findIndex((q) => { const b = boxOf(q); return b.x0 >= 4 && b.x1 <= w - 4 && b.y0 >= top && b.y1 <= foot; }))) : null);
    if (k == null) { LABEL_SPOT.delete(key); continue; }
    LABEL_SPOT.set(key, k); const b = boxOf(spots[k]);
    taken.push(b);
    o.label = `<g font-size="${f2}" font-weight="600" stroke="#000" stroke-width="4" paint-order="stroke" text-anchor="${b.a}"${o.inside || labelAll ? '' : ' opacity=".8"'}><text x="${b.x.toFixed(1)}" y="${(b.y + f2 * 0.92).toFixed(1)}" fill="#fff">${esc(p.flight || p.hex)}${p.type ? `<tspan font-weight="500" fill="#c8d2de" font-size="${Math.round(f2 * 0.8)}"> ${esc(p.type)}</tspan>` : ''}</text><text x="${b.x.toFixed(1)}" y="${(b.y + f2 * 1.95).toFixed(1)}" fill="${p.watch ? watchColor(p.watch) : altColor(p.alt)}">${esc(l2)}</text></g>`;
  }
  // far planes are drawn first so anything inside the ring always sits on top
  for (const o of items.slice().sort((a, b) => (a.p.hex === hi) - (b.p.hex === hi) || (a.inside - b.inside) || (b.miles - a.miles))) g += (o === hot ? `<g fill="none" stroke="#fff" stroke-width="${3 * s}"><circle cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="${HR - 6}"/><circle cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="${HR - 6}"><animate attributeName="r" from="${HR - 6}" to="${HR + 14}" dur="1s" repeatCount="indefinite"/><animate attributeName="opacity" from="1" to="0" dur="1s" repeatCount="indefinite"/></circle></g><g font-size="${fs - 4}" font-weight="700" letter-spacing="2" text-anchor="middle"><rect x="${(o.x - 34 * s).toFixed(1)}" y="${(o.y - HR - fs - 8).toFixed(1)}" width="${68 * s}" height="${fs + 4}" rx="4" fill="#fff"/><text x="${o.x.toFixed(1)}" y="${(o.y - HR - 11).toFixed(1)}" fill="#000">NEW</text></g>` : o.p.watch ? `<circle cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="${(17 * s).toFixed(1)}" fill="none" stroke="${watchColor(o.p.watch)}" stroke-width="${2.5 * s}"/>` : '') + `<path d="M0 ${-12 * s}L${9 * s} ${10 * s}L0 ${5 * s}L${-9 * s} ${10 * s}Z" fill="${altColor(o.p.alt)}" stroke="#000" stroke-width="1.5" transform="translate(${o.x.toFixed(1)} ${o.y.toFixed(1)}) rotate(${o.p.track ?? 0})"/>` + (o.label || '');
  // the plane being called out is beyond the edge of this map: an arrow at the edge points to it
  const away = hi && !hot && (d.planes || []).find((p) => p.hex === hi);
  if (away) { const q = livePos(away), ang = Math.atan2(q.e, q.n), k = Math.min((w / 2 - 90) / (Math.abs(Math.sin(ang)) || 1e-9), (h / 2 - 90) / (Math.abs(Math.cos(ang)) || 1e-9)), x = cx + Math.sin(ang) * k, y = cy - Math.cos(ang) * k, c = away.watch ? watchColor(away.watch) : '#fff';
    g += `<path d="M0 -44L26 6H10V36H-10V6H-26Z" fill="${c}" stroke="#000" stroke-width="2" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(ang * 180 / Math.PI).toFixed(1)})"/><text x="${(cx + Math.sin(ang) * (k - 90)).toFixed(1)}" y="${(cy - Math.cos(ang) * (k - 90) + 12).toFixed(1)}" text-anchor="middle" font-size="36" font-weight="700" fill="#fff" stroke="#000" stroke-width="6" paint-order="stroke">${Math.round(q.miles)} mi</text>`; }
  return `<svg class="fill" viewBox="0 0 ${w} ${h}" role="img" aria-label="Aircraft around home">${g}</svg>`;
}
const seen = new Set(); let firstPlanes = true;
// Special planes (military, emergencies, your list and so on; the server decides) get their own alert: once when they come
// within the wider watch distance, and again when they reach the ring. Favorite jets, heavy jets and helicopters wait for the ring.
const watched = new Map(), WATCH_RANK = ['emergency', 'list', 'military', 'rare', 'jets', 'heavy', 'helicopter'];
const watchColor = (w) => (w.kind === 'emergency' ? '#ff5147' : '#ff7ad9');
function checkWatched(d) {
  const W = CFG.watch || {}, now = Date.now(); if (!W.seconds) return;
  for (const [hex, q] of watched) if (now - q.at > 600000) watched.delete(hex); // gone ten minutes: may alert again
  const due = [];
  for (const p of d.planes) {
    if (!p.watch) continue;
    const stage = p.miles <= d.ringMiles ? 2 : p.miles <= W.miles && !/jets|heavy|helicopter/.test(p.watch.kind) ? 1 : 0, q = watched.get(p.hex);
    if (q) q.at = now;
    if (stage > (q ? q.stage : 0)) { if (firstPlanes) watched.set(p.hex, { stage, at: now }); else due.push([p, stage]); }
  }
  if (!due.length || chanId() !== 'main' || (S.alertWatch && now < alertUntil)) return; // one at a time; the rest wait their turn
  due.sort((a, b) => WATCH_RANK.indexOf(a[0].watch.kind) - WATCH_RANK.indexOf(b[0].watch.kind) || a[0].miles - b[0].miles);
  const [p, stage] = due[0]; watched.set(p.hex, { stage, at: now }); seen.add(p.hex); showAlert(p, W.seconds * 1000);
}
function checkNewPlanes() {
  const d = S.planes; if (!d || !d.planes) return;
  checkWatched(d);
  const inside = d.planes.filter((p) => p.miles <= d.ringMiles);
  const fresh = inside.filter((p) => !seen.has(p.hex));
  inside.forEach((p) => seen.add(p.hex));
  for (const hex of [...seen]) if (!d.planes.some((p) => p.hex === hex)) seen.delete(hex); // gone from the map: may alert again later
  if (!firstPlanes && fresh.length && ALERT_MS > 0 && chanId() === 'main' && Date.now() > alertUntil) showAlert(fresh[0]);
  firstPlanes = false;
}
// Which leg of a route a plane is on, or null when it can't be flying any of them. Many flight numbers go out and back
// (Atlanta, Savannah, Atlanta), so it takes the plane's direction, and climbing or descending near an airport, to tell.
function milesBetween(a, b) {
  const K = Math.PI / 180, h = Math.sin((b.lat - a.lat) * K / 2) ** 2 + Math.cos(a.lat * K) * Math.cos(b.lat * K) * Math.sin((b.lon - a.lon) * K / 2) ** 2;
  return 7917.6 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function legOf(stops, p, was) {
  const K = Math.PI / 180, fits = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const a = stops[i], b = stops[i + 1], out = milesBetween(a, p), left = milesBetween(p, b), nearA = out < 60 && out <= left, nearB = left < 60 && left < out;
    if (out + left > milesBetween(a, b) * 1.12 + 50) continue; // too far off the way
    if (p.alt > 28000 && Math.min(out, left) < 40) continue; // cruising over an airport it would be leaving or landing at
    if (nearA && p.vrate < -500 || nearB && p.vrate > 500) continue; // landing where it should be leaving, or the reverse
    const y = Math.sin((b.lon - p.lon) * K) * Math.cos(b.lat * K), x = Math.cos(p.lat * K) * Math.sin(b.lat * K) - Math.sin(p.lat * K) * Math.cos(b.lat * K) * Math.cos((b.lon - p.lon) * K);
    const off = p.track == null ? 90 : Math.abs((Math.atan2(y, x) / K - p.track + 540) % 360 - 180); // how far it points from the destination
    if (p.track != null && !nearA && !nearB && off > 75) continue;
    fits.push({ i, off: off - (i === was ? 60 : 0) }); // a turn on the way in doesn't switch legs
  }
  return fits.length ? fits.sort((q, r) => q.off - r.off)[0].i : null;
}
// A flight's route: the server's first list, then its second when nothing in the first fits. Each is asked once per callsign.
function routeOf(p) {
  S.routes = S.routes || {}; const cs = (p.flight || '').trim(); if (!cs) return null;
  let r = S.routes[cs];
  if (!r || Date.now() > r.until) {
    for (const k in S.routes) if (Date.now() > S.routes[k].until) delete S.routes[k];
    r = S.routes[cs] = { until: Date.now() + 6 * 3600000, lists: [], next: 0 }; }
  for (let n = 0; n < r.lists.length; n++) {
    const L = r.lists[n], i = legOf(L.stops, p, L.leg); if (i == null) continue;
    L.leg = i; return { airline: L.airline, from: L.stops[i], to: L.stops[i + 1] };
  }
  if (r.lists.length < 2 && Date.now() >= r.next) {
    r.next = Date.now() + 300000; // a lookup that fails is tried again in five minutes
    fetch(`api/route?cs=${encodeURIComponent(cs)}&list=${r.lists.length + 1}`).then((x) => x.json()).then((j) => { if (!j.stops) return; r.lists.push(j); r.next = 0; try { R.planeScreen(); if (S.alertHex) renderAlert(); } catch (e) { /* redrawn on the next update */ } }).catch(() => {}); }
  return null;
}
let alertLen = 20000;
function showAlert(p, ms) {
  alertLen = ms || ALERT_MS; S.alertWatch = !!ms; alertUntil = Date.now() + alertLen; S.alertHex = p.hex; chime(); show(); renderAlert(); drawGlass();
}
function renderAlert() {
  const p = (S.planes && S.planes.planes || []).find((x) => x.hex === S.alertHex); if (!p) return;
  const rt = routeOf(p);
  const routeLine = rt ? `<div class="num code" style="font-size:58px;line-height:1.05">${esc(rt.from.code)} <span class="acc">→</span> ${esc(rt.to.code)}</div><div style="font-size:30px">${esc(rt.from.city)} to ${esc(rt.to.city)}</div>` : '';
  redraw($('s-alert'), `<div class="tile flush" style="width:1000px;flex:none"><img class="fill" src="img/base-home" alt=""><div class="fill" data-psvg="1000,1000,1,,${esc(p.hex)}">${planeSvg(1000, 1000, true, '', p.hex)}</div></div>
  <div class="grow" style="display:flex;flex-direction:column;gap:22px">${p.watch ? `<div class="row" style="gap:18px"><span class="num" style="font-size:44px;line-height:1;padding:8px 18px 10px;border-radius:10px;background:${watchColor(p.watch)};color:#1b0a16">${esc(p.watch.word)}</span><span class="lab">${p.miles <= S.planes.ringMiles ? `inside ${S.planes.ringMiles} miles` : 'in the area'}</span></div>` : `<div class="lab acc">New inside ${S.planes.ringMiles} miles</div>`}
  <div class="num code" style="font-size:120px">${esc(p.flight || p.hex.toUpperCase())}</div><div class="mut" style="font-size:36px">${esc([rt ? rt.airline : null, p.typeName || p.type || 'Type not reported', p.watch && p.reg && p.reg !== p.flight ? p.reg : null].filter(Boolean).join(' · '))}</div>${routeLine}
  <div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 24px">
  <div><div class="lab">Altitude</div><div class="num code" style="font-size:76px">${esc(altText(p.alt) || '–')} ${trend(p.vrate)}</div></div>
  <div><div class="lab">Speed</div><div class="num" style="font-size:76px">${dash(p.speed)} <small>kt</small></div></div>
  <div><div class="lab">Distance</div><div class="num" style="font-size:76px">${p.miles} <small>mi ${compass(p.bearing)}</small></div></div>
  <div><div class="lab">Look</div><div class="num" style="font-size:76px">${lookUp(p)}° <small>up, ${compass(p.bearing)}</small></div></div></div></div>`);
}
// The temperature now at a place away from home, and the note for one that isn't read right there.
const nowTemp = (p) => `<div class="num el-t">${dash(p.now && p.now.temp, '°')}${p.now && p.now.mark ? '<small class="mut">*</small>' : ''}<small class="lab">Now</small></div>`;
const starred = (list) => { const m = list.filter((p) => p.now && p.now.mark); return m.length ? `<div class="mut cut push" style="font-size:18px;white-space:nowrap">* ${m.map((p) => (m.length > 1 || list.length > 1 ? esc(p.name.split(',')[0]) + ' ' : '') + esc(p.now.mark)).join(' · ')}</div>` : ''; };
const noWx = (p) => (/^404/.test(p.forecastError || p.error || '') ? 'No US forecast for this spot' : 'The forecast is not answering');
// Your airport's latest report, decoded into plain lines, with the raw report underneath.
const COVER = { FEW: 'Few', SCT: 'Scattered', BKN: 'Broken', OVC: 'Overcast', OVX: 'Sky obscured', CLR: 'Clear', SKC: 'Clear', CAVOK: 'Clear' };
function metarBlock(m) {
  if (!m) return '<div class="mut" style="font-size:20px">No current report</div>';
  const F = (c) => (c == null ? '–' : Math.round(c * 9 / 5 + 32) + '°'), ft = (x) => (x == null ? '' : x.toLocaleString() + ' ft');
  const wind = !m.wind ? 'Calm' : `${m.dir === 'VRB' ? 'Variable' : String(m.dir).padStart(3, '0') + '°'} at ${m.wind} kt${m.gust ? `, gusts ${m.gust}` : ''}`;
  const sky = m.layers.length ? m.layers.map((l) => `${COVER[l.cover] || l.cover}${l.base != null ? ' ' + ft(l.base) : ''}`).join('<br>') : 'Clear';
  const age = m.time ? Math.round((Date.now() - new Date(m.time)) / 60000) : null;
  const line = (k, val) => `<div class="row between" style="gap:10px;align-items:flex-start"><span class="mut">${k}</span><span style="text-align:right">${val}</span></div>`;
  return `<div style="display:flex;flex-direction:column;gap:3px;font-size:20px">
    ${line('Wind', wind)}${line('Visibility', m.vis ? esc(m.vis) + ' mi' : '–')}${m.wx ? line('Weather', esc(m.wx)) : ''}${line('Clouds', sky)}${line('Ceiling', m.ceiling != null ? ft(m.ceiling) : 'None')}
    ${line('Temp / dew', `${F(m.tempC)} / ${F(m.dewC)}`)}${line('Altimeter', m.alt != null ? m.alt.toFixed(2) : '–')}${line('Observed', m.time ? `${time(m.time)}${age != null ? ` (${age} min)` : ''}` : '–')}</div>
    <div style="font-family:ui-monospace,Menlo,monospace;font-size:15px;line-height:20px;padding:8px 10px;border-radius:6px;background:var(--bar);word-break:break-word">${esc(m.raw)}</div>`;
}
// Sunrise and sunset for a date and place, to the minute (NOAA's solar equations, worked out for the moment of each).
// With another height for the sun, when it passes that: -12 degrees is nautical dawn and dusk, -18 astronomical.
function sunTimes(date, lat, lon, height = -0.833) {
  const rad = Math.PI / 180, sin = (x) => Math.sin(x * rad), cos = (x) => Math.cos(x * rad), d = new Date(date), day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const event = (side) => {
    let t = day + (720 - 4 * lon) * 60000;
    for (let i = 0; i < 4; i++) { // the sun moves a little between noon and the event, so each pass uses its place at the time found so far
      const T = (t / 86400000 + 2440587.5 - 2451545) / 36525, L0 = 280.46646 + T * (36000.76983 + T * 0.0003032), M = 357.52911 + T * (35999.05029 - 0.0001537 * T), e = 0.016708634 - T * 0.000042037;
      const C = sin(M) * (1.914602 - T * 0.004817) + sin(2 * M) * (0.019993 - 0.000101 * T) + sin(3 * M) * 0.000289, om = 125.04 - 1934.136 * T;
      const L = L0 + C - 0.00569 - 0.00478 * sin(om), tilt = 23.439291 - 0.0130042 * T + 0.00256 * cos(om), dec = Math.asin(sin(tilt) * sin(L)), y = Math.tan(tilt / 2 * rad) ** 2;
      const eqt = 4 / rad * (y * sin(2 * L0) - 2 * e * sin(M) + 4 * e * y * sin(M) * cos(2 * L0) - y * y / 2 * sin(4 * L0) - 1.25 * e * e * sin(2 * M)); // minutes the sun runs ahead of the clock
      const cosH = (sin(height) - sin(lat) * Math.sin(dec)) / (cos(lat) * Math.cos(dec));
      if (!(cosH >= -1 && cosH <= 1)) return null; // it never passes that height: polar day or night
      t = day + (720 - 4 * lon - eqt + side * 4 * Math.acos(cosH) / rad) * 60000;
    }
    return new Date(t);
  };
  const rise = event(-1), set = event(1);
  return rise && set ? { rise, set } : null;
}
// Every day of a year at a place, with how long it is: { days: [{ date, ms }], longest, shortest }. Kept, since it takes a pass over the whole year.
const YEAR_SUN = {};
function sunYear(year, lat, lon) {
  const key = [year, lat, lon].join();
  if (!YEAR_SUN[key]) {
    const days = [];
    for (let i = 1; new Date(year, 0, i).getFullYear() === year; i++) {
      const date = new Date(year, 0, i, 12), s = sunTimes(date, lat, lon);
      days.push({ date, ms: s ? s.set - s.rise : lat * Math.cos((i - 172) / 58.13) > 0 ? 86400000 : 0 }); // no sunrise: the polar summer's endless day, or the winter's night
    }
    YEAR_SUN[key] = { days, longest: days.reduce((m, d) => (d.ms > m.ms ? d : m)), shortest: days.reduce((m, d) => (d.ms < m.ms ? d : m)) };
  }
  return YEAR_SUN[key];
}
const monthDay = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const hm = (ms) => { const m = Math.round(ms / 60000); return (m >= 60 ? Math.floor(m / 60) + ' h ' : '') + (m % 60) + ' m'; };
// The sun's part of the Home tile: today's times, the day's length against the year's longest, and the day as a strip of sky.
function sunBlock() {
  const { lat, lon } = CFG.home, now = Date.now(), at = (h, day = 0) => { const d = new Date(); d.setDate(d.getDate() + day); return sunTimes(d, lat, lon, h); };
  const sn = at(), head = (a, b) => `<div class="row between"><b class="sun-next">${a}</b><span class="mut">${b}</span></div>`;
  if (!sn) return '<div class="lab">Sun</div><div class="num" style="font-size:38px">No sunrise or sunset today</div>'; // polar day or night
  const next = at(undefined, 1), naut = at(-12), astro = at(-18), civil = at(-6), len = sn.set - sn.rise, top = sunYear(new Date().getFullYear(), lat, lon).longest;
  const soon = now < sn.rise ? ['Sunrise', sn.rise] : now < sn.set ? ['Sunset', sn.set] : next ? ['Sunrise', next.rise] : null;
  const ds = next ? Math.round((next.set - next.rise - len) / 1000) : 0, ad = Math.abs(ds), under = top.ms - len;
  const tomorrow = !next ? '' : ad < 1 ? 'Tomorrow the same' : `Tomorrow ${ad >= 60 ? Math.floor(ad / 60) + ' m ' : ''}${ad % 60} s ${ds > 0 ? 'longer' : 'shorter'}`;
  const near = (d) => time(+d + 30000); // to the nearest minute, as almanacs give it
  const t = (s, k) => (s ? near(s[k]).replace(/ [AP]M$/, '') : 'none'); // far north the sky never gets that dark in summer
  const side = (k, arrow, word) => `<div class="sun-${k}"><div class="lab">Sun${k}</div><div class="num">${arrow} ${near(sn[k])}</div><div><span class="mut">Nautical ${word}</span> ${t(naut, k)}</div><div><span class="mut">Astro ${word}</span> ${t(astro, k)}</div></div>`;
  // the strip runs midnight to midnight, its colours changing at each stage of dawn and dusk
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
  const pos = (ms) => Math.max(0, Math.min(100, (ms - d0) / (d1 - d0) * 100));
  const stages = [[astro, '#0a1030'], [naut, '#1f2a63'], [civil, '#7d4a86'], [sn, '#ff8a3c']], day = Math.min(2 * 3600000, len / 3);
  const stop = (ms, c) => `${c} ${pos(ms).toFixed(2)}%`;
  const sky = [...stages.filter((x) => x[0]).map(([x, c]) => stop(x.rise, c)), stop(+sn.rise + day / 2, '#ffd27a'), stop(+sn.rise + day, '#5fb0ea'), stop(sn.set - day, '#5fb0ea'), stop(sn.set - day / 2, '#ffd27a'), ...stages.filter((x) => x[0]).reverse().map(([x, c]) => stop(x.set, c))];
  return head(soon ? `${soon[0]} in ${hm(soon[1] - now)}` : '', tomorrow)
    + `<div class="sun-now">${side('rise', '↑', 'dawn')}<div class="sun-len"><div class="lab">Daylight</div><div class="num">${hm(len)}</div><div>${under < 60000 ? 'the longest day<br>of the year' : `<b>${Math.round(len / top.ms * 100)}%</b> of the longest day<br><span class="mut">${hm(under)} less than ${monthDay(top.date)}</span>`}</div></div>${side('set', '↓', 'dusk')}</div>
    <div class="sun-sky" role="img" aria-label="Today's daylight" style="background:linear-gradient(90deg,${sky.join(',')})"><i style="left:${pos(now).toFixed(2)}%"></i></div>`;
}
// The length of every day this year as a curve, with its longest and shortest day named and a dot on today.
function sunYearChart() {
  const now = new Date(), { days, longest, shortest } = sunYear(now.getFullYear(), CFG.home.lat, CFG.home.lon), span = longest.ms - shortest.ms || 1, north = CFG.home.lat >= 0;
  // the curve is a hill in the north and a valley in the south: one label goes past its tip, the other inside it
  const x = (i) => i / (days.length - 1) * 100, y = (ms) => (north ? 24 : 4) + (longest.ms - ms) / span * 72;
  const i = days.findIndex((d) => d.date.toDateString() === now.toDateString()), line = days.map((d, k) => `${x(k).toFixed(2)} ${y(d.ms).toFixed(2)}`).join('L');
  const label = (d, at) => `<span style="${at}">${hm(d.ms)} <span class="mut">${monthDay(d.date)}</span></span>`;
  return `<div class="lab">Day length</div><div class="sun-year" role="img" aria-label="Day length through the year"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 100L${line}L100 100Z" fill="var(--acc)" opacity=".16"/><path d="M${line}" fill="none" stroke="var(--acc)" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>${label(longest, 'top:0')}${label(shortest, 'bottom:0')}<i style="left:${x(i).toFixed(2)}%;top:${y(days[i].ms).toFixed(2)}%"></i></div>`;
}
// Short names for stat categories on the ticker and in the box.
const statShort = (c) => ({ Points: 'PTS', Rebounds: 'REB', Assists: 'AST', Steals: 'STL', Blocks: 'BLK', 'Passing Yards': 'pass', 'Rushing Yards': 'rush', 'Receiving Yards': 'rec', Hits: 'H', 'Home Runs': 'HR', RBIs: 'RBI', 'Batting Average': 'AVG', Goals: 'G', Saves: 'SV', Kills: 'K', Digs: 'D' }[c] || c);
// A team stat drawn as two bars that grow from the outside toward the middle. Percentages (and makes of attempts, like
// 27-32) fill that share of their half. For counts the team with more fills its half and the other shows its share of that.
// Stats where less is better are drawn in red, and the number in bold is always the better one.
const BAD_STAT = /turnover|foul|^penalties|total penalties|penalty minutes|interceptions thrown|fumbles lost|sack|yellow card|red card|offside|giveaway|conceded|^errors/i;
const isBadStat = (l) => (BAD_STAT.test(l) && !/off turnovers|penalty (goals|kicks)/i.test(l)) || /conceded/i.test(l);
const badLast = (list) => [...list.filter((q) => !isBadStat(q.label)), ...list.filter((q) => isBadStat(q.label))]; // the red ones sit together at the bottom
function statParts(label, us, them) {
  const num = (t) => { t = String(t ?? '').replace(/,/g, ''); return /^-?\d*\.?\d+%?$/.test(t) ? parseFloat(t) : null; };
  const pair = (t) => { const m = String(t ?? '').match(/^(\d+)[-\/](\d+)$/); return m ? [+m[1], +m[2]] : null; };
  const clock = (t) => { const m = String(t ?? '').match(/^(\d+):(\d\d)$/); return m ? +m[1] * 60 + +m[2] : null; };
  const bad = isBadStat(label);
  let a, b, pct = false; const p = pair(us), q = pair(them);
  if (p && q) {
    if (/^penalties/i.test(label)) { a = p[1]; b = q[1]; } // flags-yards: compare the yards
    else if (/sack/i.test(label)) { a = p[0]; b = q[0]; }
    else { pct = true; a = p[1] ? p[0] / p[1] * 100 : 0; b = q[1] ? q[0] / q[1] * 100 : 0; }
  } else if (clock(us) != null && clock(them) != null) { a = clock(us); b = clock(them); const t = a + b || 1; pct = true; a = a / t * 100; b = b / t * 100; }
  else { a = num(us); b = num(them); if (a == null || b == null) return null; if (/%|percent|^possession$/i.test(label)) { pct = true; if (Math.max(a, b) <= 1) { a *= 100; b *= 100; } } }
  const top = pct ? 100 : Math.max(a, b), w = (v) => (top > 0 ? Math.max(0, Math.min(100, v / top * 100)) : 0);
  return { a: w(a), b: w(b), bad, best: a === b ? 0 : (a > b) !== bad ? 1 : 2 };
}
// the other team's own colour, unless it would vanish against the panel
function barColor(them, panel) {
  const rgb = (h) => (/^#[0-9a-f]{6}$/i.test(h || '') ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : null), t = rgb(them), p = rgb(panel) || [120, 47, 64];
  return t && Math.hypot(...t.map((v, i) => v - p[i])) > 110 && Math.max(...t) > 90 ? them : '#8fb4dd';
}
// Rows worked out on the server bring the numbers to compare (v) and can have a second, smaller figure beside each main one.
function rowParts({ v: [a, b], of, low }) {
  if (a == null || b == null) return null; const top = of || Math.max(a, b), w = (v) => (top > 0 ? Math.max(0, Math.min(100, v / top * 100)) : 0);
  return { a: w(a), b: w(b), bad: !!low, best: Math.abs(a - b) < 1e-9 ? 0 : (a > b) !== !!low ? 1 : 2 };
}
function statBar(st, x, size, lab) {
  const more = (t, right) => (t === '' || t == null ? '' : `<span style="font-size:${lab}px;font-weight:500;opacity:.85;margin-${right ? 'right' : 'left'}:9px">${esc(t)}</span>`);
  const q = st.v ? rowParts(st) : statParts(st.label, st.us, st.them), n = (v, best, right) => `<span class="num" style="position:relative;font-size:${size}px;${q && q.best && !best ? 'font-weight:500;opacity:.8;' : ''}${right ? 'text-align:right' : ''};white-space:nowrap">${right ? more(st.them2, true) : ''}${esc(v)}${right ? '' : more(st.us2)}</span>`;
  const half = (w, right, c) => `<i style="position:absolute;top:0;bottom:0;${right ? 'right:0' : 'left:0'};width:calc(${(w / 2).toFixed(1)}% - 1.5px);background:${c};border-radius:${right ? '0 5px 5px 0' : '5px 0 0 5px'}"></i>`;
  const bars = q ? half(100, false, 'rgba(0,0,0,.18)') + half(100, true, 'rgba(0,0,0,.18)') + half(q.a, false, q.bad ? 'rgba(255,92,72,.55)' : 'rgba(230,211,163,.42)') + half(q.b, true, q.bad ? 'rgba(255,92,72,.55)' : barColor(x.them.color, CFG.sports && CFG.sports.color) + 'a6') : '';
  return `<div class="sbar" style="position:relative;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:0 9px;line-height:${size < 30 ? 1 : 1.1};text-shadow:0 1px 3px rgba(0,0,0,.65)">${bars}${n(st.us, q && q.best === 1)}<span style="position:relative;text-align:center;font-size:${lab}px;white-space:nowrap">${esc(st.label)}</span>${n(st.them, q && q.best === 2, true)}</div>`;
}
// Win probability through the game, like ESPN's chart: above the middle line our side is favoured (cream), below theirs
// (their colour). Dashed lines mark the periods. During a game the line stops at the current play.
let wpCount = 0;
function wpChart(x, live, H = 120) {
  const S2 = x.wpSeries; if (!S2 || S2.length < 2) return '';
  const W = 640, X = (f) => (f * W).toFixed(1), Y = (p) => (H - p / 100 * H).toFixed(1);
  const line = S2.map((q, i) => `${i ? 'L' : 'M'}${X(q[0])} ${Y(q[1])}`).join(''), lastX = X(S2[S2.length - 1][0]);
  const area = `${line}L${lastX} ${H / 2}L${X(S2[0][0])} ${H / 2}Z`, them = esc(x.them.color || '#8aa'), id = 'wp' + x.id + 'n' + (++wpCount); // the same game can be on two pages, and a shared id would borrow the hidden page's clipping
  const end = S2[S2.length - 1][1];
  return `<div style="display:flex;justify-content:space-between;font-size:22px;opacity:.9"><span>${esc(x.us.abbr)} ${Math.round(end)}%</span><span style="opacity:.8">Win probability</span><span>${Math.round(100 - end)}% ${esc(x.them.abbr)}</span></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:${H}px;flex:none;display:block;background:rgba(0,0,0,.22);border-radius:8px">
      <defs><clipPath id="${id}a"><rect x="0" y="0" width="${W}" height="${H / 2}"/></clipPath><clipPath id="${id}b"><rect x="0" y="${H / 2}" width="${W}" height="${H / 2}"/></clipPath></defs>
      ${(x.wpPeriods || []).map((f) => `<line x1="${X(f)}" x2="${X(f)}" y1="0" y2="${H}" stroke="#fff" stroke-opacity=".3" stroke-dasharray="4 5"/>`).join('')}
      <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#fff" stroke-opacity=".45"/>
      <path d="${area}" fill="#e6d3a3" fill-opacity=".55" clip-path="url(#${id}a)"/><path d="${area}" fill="${them}" fill-opacity=".8" clip-path="url(#${id}b)"/>
      <path d="${line}" fill="none" stroke="#fff" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
      ${live ? `<circle cx="${lastX}" cy="${Y(end)}" r="6" fill="#ffd27a" stroke="#000" stroke-width="2"/>` : ''}
    </svg>`;
}
// A game's box: score by period, status, win probability when live, each side's leaders and a few team stats.
function gameBox(x, live, compact = false) {
  const per = Math.max(x.us.periods.length, x.them.periods.length), won = !live && x.us.score != null && x.them.score != null ? +x.us.score > +x.them.score : null;
  // on the team-coloured panel, our own colour bar would vanish, so ours is drawn in the panel's cream
  const row = (t, mine) => `<div class="row" style="gap:12px;align-items:center"><i style="width:9px;height:46px;border-radius:3px;background:${mine ? '#e6d3a3' : esc(t.color || '#556')};flex:none"></i><div class="grow" style="min-width:0"><span class="num" style="font-size:46px">${esc(t.abbr)}</span> <span style="font-size:23px;opacity:.75">${esc(t.record || '')}</span></div>
    ${per <= 4 ? Array.from({ length: per }, (_, i) => `<span class="num" style="width:44px;text-align:right;font-size:26px;opacity:.75">${esc(t.periods[i] ?? '')}</span>`).join('') : ''}<span class="num" style="width:96px;text-align:right;font-size:66px;${won === false && mine ? 'opacity:.75' : ''}">${esc(t.score ?? '–')}</span></div>`;
  const status = live ? `<span class="acc" style="color:#ffd27a">● ${esc(x.detail || 'Live')}</span>${x.situation ? ' · ' + esc(x.situation) : ''}` : `${esc(x.detail || 'Final')}${won != null ? ` · ${won ? 'Win' : 'Loss'}` : ''} · ${new Date(x.date).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}`;
  const wp = wpChart(x, live, compact ? 84 : 120) || (live && x.winPct != null ? `<div style="font-size:19px;display:flex;justify-content:space-between;opacity:.85"><span>${esc(x.us.abbr)} ${x.winPct}%</span><span>Win probability</span><span>${100 - x.winPct}% ${esc(x.them.abbr)}</span></div><div style="height:10px;border-radius:5px;background:${esc(x.them.color || '#556')};overflow:hidden"><div style="height:100%;width:${x.winPct}%;background:#e6d3a3"></div></div>` : '');
  const leadCol = (t, L) => `<div style="min-width:0"><div class="lab" style="margin-bottom:4px">${esc(t.abbr)} leaders</div>${L.map((l) => `<div style="font-size:25px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span style="opacity:.7">${esc(statShort(l.cat))}</span> ${esc(l.name)} <b>${esc(l.value)}</b></div>`).join('')}</div>`;
  const stats = badLast(x.stats.slice(0, compact ? 3 : 6)).map((st) => statBar(st, x, 30, 25)).join('');
  return `<div class="lab">${live ? 'Live' : 'Last game'} · ${esc(x.sport)}${x.mock ? ' · sample' : ''}</div>
    <div style="background:rgba(0,0,0,.22);border-radius:12px;padding:14px 18px;display:flex;flex-direction:column;gap:6px">${row(x.us, true)}${row(x.them, false)}</div>
    <div style="font-size:26px">${status}</div>${wp}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:4px">${leadCol(x.us, x.leaders.us)}${leadCol(x.them, x.leaders.them)}</div>
    ${stats ? `<div style="margin-top:4px"><div class="lab" style="display:flex;justify-content:space-between"><span>${esc(x.us.abbr)}</span><span>Team stats</span><span>${esc(x.them.abbr)}</span></div><div style="display:flex;flex-direction:column;gap:4px">${stats}</div></div>` : ''}`;
}
const lookUp = (p) => (p.alt == null ? '–' : Math.round(Math.atan2(p.alt, p.miles * 5280) * 180 / Math.PI));
function chime() { try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(0.15, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 1.2); o.start(); o.stop(a.currentTime + 1.2); } catch (e) { /* sound blocked until the browser allows it */ } }

// ---------- renderers ----------
// Shrinks a line marked "fit" until all of its text shows, down to its data-min size; lines of one data-group end up the same size.
function fitText(box) {
  const size = (el) => parseFloat(el.style.fontSize), wide = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width > e.getBoundingClientRect().width + 0.05; }; // scrollWidth is rounded, and a fraction too wide already cuts a word
  const over = (el) => [el, ...el.querySelectorAll('.cut')].some(wide), groups = {};
  for (const el of box.querySelectorAll('.fit')) {
    let px = +(el.dataset.base ||= size(el)); el.style.fontSize = px + 'px'; while (px > +el.dataset.min && over(el)) el.style.fontSize = (px -= 0.5) + 'px';
    if (el.dataset.group) (groups[el.dataset.group] ||= []).push(el);
  }
  for (const g of Object.values(groups)) { const px = Math.min(...g.map(size)); for (const el of g) el.style.fontSize = px + 'px'; }
}
if (document.fonts) document.fonts.addEventListener('loadingdone', () => { if ($('a-delays')) fitText($('a-delays')); }); // a theme's own font can arrive after the text
// Where the labels go on the Delays map. All of them are placed together, so in a tight cluster each label stays on its airport's
// own side and no line crosses another line, another airport's light or a label. items: { px, py, out: how far the light reaches, w: label width }.
function placeLabels(items, lights, W = 1480, H = 880) {
  const h = 54, turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const cross = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
  const near = (a, b, x, y) => { const vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(x - a[0] - t * vx, y - a[1] - t * vy); };
  const through = (s, b) => { const [p, q] = s, c = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]; return (q[0] > b.x0 && q[0] < b.x1 && q[1] > b.y0 && q[1] < b.y1) || c.some((k, i) => cross(p, q, k, c[(i + 1) % 4])); };
  const spots = items.map((o) => {
    const pack = items.filter((q) => Math.hypot(q.px - o.px, q.py - o.py) < 150), mx = o.px - pack.reduce((n, q) => n + q.px, 0) / pack.length, my = o.py - pack.reduce((n, q) => n + q.py, 0) / pack.length;
    const L = [];
    for (let dy = -198; dy <= 198; dy += 22) for (const more of [0, 35, 70]) for (const side of [1, -1]) {
      const tx = o.px + side * (o.out + 12 + Math.abs(dy) * 0.45 + more), cy = o.py + dy, left = side < 0, b = { left, tx, cy, line: !!(dy || more), x0: left ? tx - o.w : tx, x1: left ? tx : tx + o.w, y0: cy - h / 2, y1: cy + h / 2 };
      if (b.x0 < 6 || b.x1 > W - 6 || b.y0 < 6 || b.y1 > H - 6) continue;
      b.ex = tx - side * 5; const far = Math.hypot(b.ex - o.px, dy); b.sx = o.px + (b.ex - o.px) / far * o.out; b.sy = o.py + dy / far * o.out; b.seg = b.line ? [[b.sx, b.sy], [b.ex, cy]] : null;
      // shorter is better, and so is the side of the cluster that the airport is on
      b.cost = (b.line ? 25 + far : 0) + (left ? 0.5 : 0) + 2.5 * Math.max(0, -side * mx) + 1.5 * Math.max(0, -Math.sign(dy) * my);
      for (const q of items) if (q !== o) {
        if (b.x0 < q.px + q.out + 4 && b.x1 > q.px - q.out - 4 && b.y0 < q.py + q.out + 4 && b.y1 > q.py - q.out - 4) b.cost += 2000;
        if (b.seg && near(...b.seg, q.px, q.py) < q.out + 2) b.cost += Math.hypot(q.px - o.px, q.py - o.py) < q.out + o.out ? 150 : 600; // lights that overlap can leave no clear way out
      }
      for (const [x, y] of lights) if (x > b.x0 - 4 && x < b.x1 + 4 && y > b.y0 - 4 && y < b.y1 + 4) b.cost += 30;
      L.push(b);
    }
    return L.sort((a, b) => a.cost - b.cost);
  });
  const clash = (a, b) => (a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0 ? 3000 : 0) + (a.seg && b.seg && cross(...a.seg, ...b.seg) ? 1500 : 0) + (a.seg && through(a.seg, b) ? 1000 : 0) + (b.seg && through(b.seg, a) ? 1000 : 0);
  const n = items.length, by = (f) => items.map((o, i) => i).sort((a, b) => f(items[a]) - f(items[b]));
  let best = null, least = Infinity;
  // start from a few orders, then move one label, or two that clash, for as long as that helps
  for (const order of [by((o) => -o.out), by((o) => o.py), by((o) => -o.py), by((o) => o.px)]) {
    const at = Array(n).fill(null), cost = (i, b, skip) => { let c = b.cost; for (let j = 0; j < n; j++) if (j !== i && j !== skip && at[j]) c += clash(b, at[j]); return c; };
    const pick = (i, skip) => { let top = null, low = Infinity; for (const b of spots[i]) { if (b.cost >= low) break; const c = cost(i, b, skip); if (c < low) { low = c; top = b; } } return [top, low]; };
    for (const i of order) at[i] = pick(i)[0];
    for (let round = 0, moved = true; moved && round < 6; round++) {
      moved = false;
      for (const i of order) { const [b, c] = pick(i); if (c < cost(i, at[i]) - 0.01) { at[i] = b; moved = true; } }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        if (i === j || Math.hypot(items[i].px - items[j].px, items[i].py - items[j].py) > 150) continue;
        const now = cost(i, at[i]) + cost(j, at[j], i), was = [at[i], at[j]]; let low = now - 0.01, top = null;
        for (const b of spots[i].slice(0, 24)) { if (b.cost >= low) break; const c = cost(i, b, j); if (c >= low) continue; at[i] = b; const [k, e] = pick(j); if (c + e < low) { low = c + e; top = [b, k]; } }
        [at[i], at[j]] = top || was; if (top) moved = true;
      }
    }
    let sum = 0; for (let i = 0; i < n; i++) { sum += at[i].cost; for (let j = 0; j < i; j++) sum += clash(at[i], at[j]); }
    if (sum < least) { least = sum; best = at; }
  }
  return best || [];
}
const R = {
  weather() {
    const d = S.weather, bad = failed(d, 'weather');
    if (bad) { $('t-now').innerHTML = `<div class="lab">Right now</div>${bad}`; $('t-week').innerHTML = `<div class="lab">Next 7 days</div>${bad}`; return; }
    const n = d.now || {}, t = d.days[0] || {}, cd = climDay(todayKey()), stDay = S.wxhist && S.wxhist.days && S.wxhist.days[S.wxhist.days.length - 1] || {}, stHi = stDay.tHi, stLo = stDay.tLo;
    if (t.hiPast && stHi != null) t.hi = Math.round(stHi); // in the evening the station knows what today's high was
    const hiNow = t.hi ?? (stHi != null ? Math.round(stHi) : null); let strip = '';
    // Today's high and the next low, each against every year on record. The low comes near sunrise, so it is compared with that morning's date.
    const nt = d.night || (t.lo != null ? { lo: t.lo, date: d.days[1] ? d.days[1].date : todayKey() } : null);
    const loNow = nt && nt.lo != null ? (nt.date === todayKey() && stLo != null ? Math.min(nt.lo, Math.round(stLo)) : nt.lo) : (stLo != null ? Math.round(stLo) : null), cl = nt && nt.lo != null ? climDay(nt.date) : cd;
    // The bar runs from the coldest to the warmest that date has been, stretched if today beats either, and each end carries its temperature.
    const rank = (word, v, q, min, max, rec, yr, color) => { const a = Math.min(min, v), b = Math.max(max, v), X = (x) => Math.max(0, Math.min(100, (x - a) / ((b - a) || 1) * 100)), p = pctOf(q, v), below = p < 50;
      const end = (x, side) => `<div class="mut" style="flex:none;min-width:38px;font-size:22px;line-height:12px;text-align:${side}">${x}°</div>`;
      return `<div style="display:flex;flex-direction:column;gap:7px"><div class="row" style="gap:16px;align-items:center">${end(a, 'left')}<div class="grow" style="position:relative;height:12px;border-radius:6px;background:var(--bar)"><div style="position:absolute;top:0;bottom:0;left:${X(q[2])}%;width:${X(q[18]) - X(q[2])}%;background:var(--mut);opacity:.45"></div><div style="position:absolute;top:-4px;bottom:-4px;left:${X(q[10])}%;width:2px;background:var(--ink)"></div><div style="position:absolute;top:-5px;left:${X(v)}%;width:22px;height:22px;margin-left:-11px;border-radius:50%;background:var(--${color});border:3px solid var(--tile)"></div></div>${end(b, 'right')}</div>
        <div style="font-size:21px;line-height:25px;white-space:nowrap">${word} ${v}° ${below ? 'colder' : 'warmer'} than ${below ? 100 - p : p}% of years · <span class="mut">record ${rec}° in ${yr}</span></div></div>`; };
    const rows = (cd && hiNow != null ? rank('High', hiNow, cd.hq, cd.hMin ?? cd.hq[0], cd.rh, cd.rh, cd.rhY, 'acc') : '') + (cl && loNow != null ? rank('Low', loNow, cl.lq, cl.rl, cl.lMax ?? cl.lq[20], cl.rl, cl.rlY, 'acc2') : '');
    if (rows) strip = `<div style="display:flex;flex-direction:column;gap:12px;margin-top:4px">${rows}</div>`;
    $('t-now').innerHTML = `<div class="lab">Right now · ${esc(n.station || d.source)}</div>
      <div class="row" style="align-items:flex-end;gap:24px${strip ? ';margin:-6px 0' : ''}"><div class="num" style="font-size:${strip ? 86 : 120}px;line-height:.95">${dash(n.temp, '°')}</div>
      <div style="padding-bottom:12px;font-size:28px;line-height:36px">${esc(n.sky || '')}<br><span class="mut">High ${dash(t.hi ?? (stHi != null ? Math.round(stHi) : null), '°')} · Low ${dash(loNow, '°')}</span></div></div>
      ${strip}
      <div class="stats push">
      <div><div class="lab">Wind</div><div class="num">${n.windMph === 0 ? 'Calm' : `${compass(n.windDir)} ${dash(n.windMph)} <small>mph</small>`}</div></div>
      <div><div class="lab">Gust</div><div class="num">${dash(n.gustMph)} <small>mph</small></div></div>
      <div><div class="lab">Humidity</div><div class="num">${dash(n.humidity)}<small>%</small></div></div>
      <div><div class="lab">Pressure</div><div class="num">${dash(n.pressureIn)} <small class="${n.barTrend > 0.02 ? 'good' : n.barTrend < -0.02 ? 'bad' : ''}">${n.barTrend == null ? '' : n.barTrend > 0.02 ? '↑' : n.barTrend < -0.02 ? '↓' : '→'}</small></div></div>
      <div><div class="lab">Feels like</div><div class="num">${dash(n.feels, '°')}</div></div>
      ${n.rainToday != null ? `<div><div class="lab">Rain today</div><div class="num">${n.rainToday.toFixed(2)} <small>in</small></div></div>` : `<div><div class="lab">Dew point</div><div class="num">${dash(n.dew, '°')}</div></div>`}</div>
      ${n.stationError ? `<div class="err">Your station is not answering (${esc(n.stationError)}); showing the airport</div>` : ''}`;
    const all = d.days.flatMap((x) => [x.hi, x.lo]).filter((x) => x != null), lo = Math.min(...all) - 3, span = Math.max(...all) + 3 - lo;
    $('t-week').innerHTML = `<div class="lab">Next 7 days</div>` + d.days.map((x) => {
      return `<div class="row" style="height:42px;font-size:25px"><div style="width:64px;font-weight:600">${dayName(x.date + 'T12:00')}</div>
      <div class="num mut" style="width:48px;font-size:30px;text-align:right">${dash(x.lo, '°')}</div>
      <div class="bar" style="flex:none;width:130px">${x.lo == null || x.hi == null ? '' : `<i style="left:${(x.lo - lo) / span * 100}%;width:${Math.max(2, (x.hi - x.lo) / span * 100)}%"></i>`}</div>
      <div class="num" style="width:48px;font-size:30px">${dash(x.hi, '°')}</div>
      <div class="num" style="width:62px;font-size:26px;text-align:right;color:${x.pop >= 30 ? 'var(--acc2)' : 'inherit'};opacity:${x.pop ? 1 : .35}">${x.pop == null ? '' : x.pop + '%'}</div>
      <div class="mut" style="flex:1;min-width:0;font-size:22px;line-height:23px;max-height:46px;overflow:hidden">${esc(shortSky(x.sky))}</div></div>`;
    }).join('');
  },
  // Full-screen plane map with a list of everything on it, nearest first.
  planeScreen() {
    const d = S.planes || {}, el = $('s-planes');
    if (!CFG.adsb.configured) { el.innerHTML = '<div class="tile grow"><div class="lab">Planes</div><div class="err">No plane feed set in config.json</div></div>'; return; }
    // the map takes three quarters of the width; everything on it is listed, nearest first
    const MW = 1180, MH = 904, halfN = CFG.adsb.planesMiles, halfE = halfN * MW / MH;
    const on = (d.planes || []).filter((p) => { const r = p.bearing * Math.PI / 180; return Math.abs(p.miles * Math.sin(r)) < halfE && Math.abs(p.miles * Math.cos(r)) < halfN; });
    const inside = on.filter((p) => p.miles <= d.ringMiles).length, max = 10;
    // special planes head the list, even when they are just off the map
    const list = [...(d.planes || []).filter((p) => p.watch && (on.includes(p) || p.miles <= (CFG.watch || {}).miles)), ...on.filter((p) => !p.watch)];
    const rows = list.slice(0, max).map((p) => `<div class="row" style="gap:12px;padding:7px ${p.watch ? '10px' : '0'};${p.watch ? `margin:0 -10px;border-radius:8px;background:${watchColor(p.watch)}26;` : ''}border-bottom:1px solid var(--line)"><div style="width:8px;height:40px;border-radius:3px;background:${altColor(p.alt)};flex:none"></div>
      <div class="grow" style="min-width:0"><div class="row between" style="gap:8px"><span class="num code" style="font-size:28px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.flight || p.hex.toUpperCase())} <small class="mut pl-type">${esc([p.type, p.typeName].filter(Boolean).join(' · '))}</small></span><span class="num code" style="flex:none;font-size:28px;white-space:nowrap;color:${altColor(p.alt)}">${esc(altText(p.alt) || '–')} ${trend(p.vrate)}</span></div>
      <div class="row between mut" style="font-size:21px;gap:10px"><span style="white-space:nowrap">${p.miles} mi ${compass(p.bearing)}</span>${p.watch ? `<span style="color:${watchColor(p.watch)};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.watch.word)}</span>` : (() => { const r = routeOf(p); return r ? `<span style="color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.from.code)} → ${esc(r.to.code)} <span class="mut">${esc(r.to.city)}</span></span>` : '<span></span>'; })()}<span style="white-space:nowrap">${p.speed == null ? '' : p.speed + ' kt'}</span></div></div></div>`).join('');
    redraw(el, `<div class="tile flush" style="width:${MW}px;flex:none"><img class="fill" src="img/base-area" alt="" style="filter:brightness(.62) saturate(.8)"><img class="fill" src="img/lines-area" alt="" style="filter:brightness(2.1) contrast(1.1);opacity:.9"><div class="fill" data-psvg="${MW},${MH},1,p">${planeSvg(MW, MH, true, 'p')}</div></div>
      <div class="tile grow" style="gap:2px;min-width:0;padding:22px 24px"><div class="lab acc">Overhead${d.demo ? ' · sample' : d.network ? ' · ' + esc(d.network) : ''}</div><div class="lab" style="padding-bottom:6px">${d.error ? 'Plane feed not answering' : `${on.length} on the map · ${inside} inside ${d.ringMiles} mi${d.age >= 60 ? ` · ${Math.round(d.age / 60)} min old` : ''}`}</div>
      ${d.error ? `<div class="err" style="font-size:20px;padding-top:12px">Tried ${esc(d.network)} and none answered: ${esc(d.error)}</div>` : rows || '<div class="mut" style="font-size:24px;padding-top:12px">Nothing in the air nearby right now</div>'}${list.length > max ? `<div class="mut" style="font-size:19px;padding-top:8px">and ${list.length - max} more</div>` : ''}${d.fellBack ? `<div class="mut push" style="font-size:18px">${esc(d.fellBack.join(', '))} did not answer, so this is from ${esc(d.network || 'your receiver')}</div>` : ''}
      ${(d.noPosition || []).length ? `<div class="mut push" style="font-size:19px">Heard, no position: ${d.noPosition.map((q) => esc(q.flight || q.hex.toUpperCase()) + ' ' + q.rssi + ' dB').join(' · ')}</div>` : ''}</div>`);
  },
  planeTile() {
    const d = S.planes || {};
    if (!CFG.adsb.configured) { $('t-planes').innerHTML = `<img class="fill" src="img/base-home-wide" alt=""><div class="chip lab" style="left:16px;top:14px;color:var(--ink)">Overhead · no plane feed set in config.json</div>`; return; }
    const inside = (d.planes || []).filter((p) => p.miles <= d.ringMiles).length, np = (d.noPosition || [])[0];
    redraw($('t-planes'), `<img class="fill" src="img/base-home-wide" alt=""><div class="fill" data-psvg="472,400,0">${planeSvg(472, 400)}</div>
      <div class="chip lab" style="left:16px;top:14px;color:var(--ink)">Overhead${d.error ? '' : d.demo ? ' · sample' : d.network ? ' · ' + esc(d.network) : ''}</div>
      <div class="chip lab acc" style="right:16px;top:14px">${d.error ? 'Plane feed not answering' : inside + ' inside ' + d.ringMiles + ' mi'}</div>
      ${np ? `<div class="chip row" style="left:16px;right:16px;bottom:14px;font-size:22px"><span class="lab" style="color:#e05cff">Heard, no position</span><span>${esc((np.flight || np.hex || '').toUpperCase())} · signal ${dash(np.rssi)} dB</span></div>` : ''}`);
  },
  // The one on screen is redrawn with every answer, the hidden ones every 5 seconds
  planes() {
    const slow = Date.now() - (S.planesDrawn || 0) >= 5000; if (slow) S.planesDrawn = Date.now();
    for (const [id, draw] of [['s-planes', R.planeScreen], ['t-planes', R.planeTile]]) if (slow || $(id).offsetParent) try { draw(); } catch (e) { console.error(e); }
    S.planesTick = Date.now(); checkNewPlanes(); if (Date.now() < alertUntil) renderAlert();
  },
  moon() { R.moonTide(); }, tides() { R.moonTide(); R.tideScreen(); }, flow() { if (S.tides) R.tideScreen(); },
  moonTide() {
    const m = S.moon, t = S.tides; let h = '<div class="sm-moon"><div class="lab">Moon</div>';
    if (m && !m.error) {
      const k = Math.cos(2 * Math.PI * m.age / 29.530588853), rx = Math.abs(k) * 50; // terminator ellipse
      const lit = m.waxing ? `M60 10A50 50 0 0 1 60 110A${rx} 50 0 0 ${k > 0 ? 0 : 1} 60 10Z` : `M60 10A50 50 0 0 0 60 110A${rx} 50 0 0 ${k > 0 ? 1 : 0} 60 10Z`;
      h += `<svg viewBox="8 8 104 104" role="img" aria-label="${esc(m.name)}"><circle cx="60" cy="60" r="50" fill="#1c2531" stroke="var(--mut)"/><path d="${lit}" fill="#e9e4d4"/></svg>
        <div class="num sm-name">${esc(m.name)}</div><div class="mut">${m.lit}% · full in ${Math.round(m.daysToFull)} d</div>`;
    }
    h += '</div>';
    const st = t && t.stations && (t.stations.find((s) => s.id === (CFG.homeTide || '')) || t.stations[0]);
    if (st && st.hilo.length) {
      const d0 = new Date(); d0.setHours(0, 0, 0, 0); const t0 = d0.getTime(), max = Math.max(...st.hilo.map((x) => x.ft), 1), min = Math.min(...st.hilo.map((x) => x.ft), 0);
      const y = (ft) => 88 - (ft - min) / (max - min) * 80; let path = '';
      for (let i = 0; i <= 96; i++) { const v = tideAt(st.hilo, t0 + i * 900000); if (v) path += (path ? 'L' : 'M') + (i / 96 * 386).toFixed(1) + ' ' + y(v.ft).toFixed(1); }
      const now = tideAt(st.hilo, Date.now()), nx = (Date.now() - t0) / 86400000 * 386;
      const today = st.hilo.filter((x) => parseLocal(x.t) >= t0 && parseLocal(x.t) < t0 + 86400000), range = today.length > 1 ? Math.max(...today.map((x) => x.ft)) - Math.min(...today.map((x) => x.ft)) : null;
      const mean = st.mean ? `<path d="M0 ${y(st.mean.high)}h386M0 ${y(st.mean.low)}h386" stroke="var(--mut)" stroke-width="2" stroke-dasharray="2 8"/>` : '';
      h += `<div class="sm-tide"><div class="lab cut">Tide · ${esc(st.name)}</div><svg viewBox="0 0 386 96" preserveAspectRatio="none" class="sm-curve" role="img" aria-label="Tide curve for today">${mean}<path d="${path}" fill="none" stroke="var(--acc2)" stroke-width="4"/>${now ? `<path d="M${nx} 0v96" stroke="var(--ink)" stroke-width="2" stroke-dasharray="4 6"/><circle cx="${nx}" cy="${y(now.ft)}" r="7" fill="var(--acc)"/>` : ''}</svg>
        ${now ? `<div>${now.rising ? 'Rising' : 'Falling'} · ${now.ft.toFixed(1)} ft</div><div class="mut">${now.next.type === 'H' ? 'High ' : 'Low '}${time(parseLocal(now.next.t))}</div>` : ''}
        ${range != null ? `<div class="mut">Range ${range.toFixed(1)} ft${st.mean ? ' · usual ' + (st.mean.high - st.mean.low).toFixed(1) : ''}</div>` : ''}</div>`;
    } else if (CFG.screens.includes('tides')) h += `<div class="sm-tide"><div class="lab">Tide</div>${failed(t, 'tide data') || '<div class="err">No tide predictions for that station</div>'}</div>`;
    $('t-moon').innerHTML = `<div class="sun">${sunBlock()}</div><div class="sm"><div class="sm-year">${sunYearChart()}</div>${h}</div>`;
  },
  tideScreen() {
    const t = S.tides, G = CFG.tideBox || { w: -88.3, e: -80.77, s: 27.3, n: 31.2 }, bad = failed(t, 'tide data');
    if (bad) { $('a-tides').innerHTML = `<div class="card grow">${bad}</div>`; return; }
    let pins = '<img class="base dim" src="img/base-tides" alt="">', rows = '';
    let leaders = '';
    const placed = []; // label boxes already on the map, so a close neighbour can go on the other side of its dot
    const dots = t.stations.map((q) => ({ id: q.id, x: (q.lon - G.w) / (G.e - G.w) * 1480, y: (G.n - q.lat) / (G.n - G.s) * 880 }));
    // Home goes on first, on whichever side of its pin is clear of the stations, and the station labels then keep clear of it.
    const hx = (CFG.home.lon - G.w) / (G.e - G.w) * 1480, hy = (G.n - CFG.home.lat) / (G.n - G.s) * 880;
    const hBox = (left) => ({ x0: left ? hx - 84 : hx + 10, x1: left ? hx - 10 : hx + 84, y0: hy - 16, y1: hy + 16 });
    const hLeft = dots.some((q) => { const b = hBox(false); return q.x + 9 > b.x0 && q.x - 9 < b.x1 && q.y + 9 > b.y0 && q.y - 9 < b.y1; });
    placed.push(hBox(hLeft)); dots.push({ id: '_home', x: hx, y: hy });
    // Tidal currents at the passes: an arrow pointing the way the water is moving, longer and faster-flowing the stronger it runs,
    // teal coming in (flood), orange going out (ebb). The station labels keep clear of them.
    let flows = '';
    for (const f of ((S.flow || {}).passes || [])) {
      const v = currentAt(f.pts, Date.now()); if (v == null) continue;
      const x = (f.lon - G.w) / (G.e - G.w) * 1480, y = (G.n - f.lat) / (G.n - G.s) * 880;
      if (x < 20 || x > 1460 || y < 20 || y > 860) continue;
      const kt = Math.abs(v), slack = kt < 0.2, dir = (v >= 0 ? f.floodDir : f.ebbDir) * Math.PI / 180;
      const col = slack ? '#c9d3dd' : v >= 0 ? '#4fd1c5' : '#f5a65b', L = slack ? 0 : 26 + Math.min(kt, 4) * 16;
      const dx = Math.sin(dir), dy = -Math.cos(dir), x0 = x - dx * L / 2, y0 = y - dy * L / 2, x1 = x + dx * L / 2, y1 = y + dy * L / 2;
      const word = slack ? 'slack' : `${kt.toFixed(1)} kt ${v >= 0 ? 'in' : 'out'}`;
      if (slack) flows += `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="${col}" stroke-width="3"/>`;
      else flows += `<path d="M${x0} ${y0}L${x1} ${y1}" stroke="#000" stroke-opacity=".55" stroke-width="11" stroke-linecap="round"/>`
        + `<path class="flowline" d="M${x0} ${y0}L${x1} ${y1}" stroke="${col}" stroke-width="6" stroke-linecap="round" style="animation-duration:${(1.6 / Math.max(kt, 0.4)).toFixed(2)}s"/>`
        + `<path d="M${x1 + dx * 14} ${y1 + dy * 14}L${x1 - dy * 10} ${y1 + dx * 10}L${x1 + dy * 10} ${y1 - dx * 10}Z" fill="${col}" stroke="#000" stroke-opacity=".55" stroke-width="2"/>`;
      const right = dx < 0; // the words go on the tail side
      flows += `<text x="${right ? x + 16 : x - 16}" y="${y + 34}" text-anchor="${right ? 'start' : 'end'}" font-size="21" font-weight="600" fill="${col}" stroke="#000" stroke-width="4" paint-order="stroke">${word}</text>`;
      placed.push({ x0: Math.min(x0, x1) - 16, x1: Math.max(x0, x1) + 16, y0: Math.min(y0, y1) - 16, y1: Math.max(y0, y1, y + 40) });
    }
    for (const s of t.stations) {
      const now = s.hilo.length ? tideAt(s.hilo, Date.now()) : null, x = (s.lon - G.w) / (G.e - G.w) * 1480, y = (G.n - s.lat) / (G.n - G.s) * 880;
      const diff = now && s.observed ? s.observed.ft - now.ft : null, rate = now ? tideRate(s.hilo, Date.now()) : null;
      const wLab = Math.max(105, s.name.length * 10.5), box = (o) => ({ x0: o.left ? x - 14 - wLab : x + 14, x1: o.left ? x - 14 : x + 14 + wLab, y0: y - 22 + o.dy, y1: y + 40 + o.dy });
      const hits = (b) => placed.filter((p) => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0).length + dots.filter((q) => q.id !== s.id && q.x + 9 > b.x0 && q.x - 9 < b.x1 && q.y + 9 > b.y0 && q.y - 9 < b.y1).length;
      // the first clear spot around the dot; where stations are packed tight, the spot that overlaps the least
      const spots = [0, 36, -36, 72, -72].flatMap((dy) => [{ left: false, dy }, { left: true, dy }]);
      const spot = spots.find((o) => !hits(box(o))) || spots.reduce((a, o) => (hits(box(o)) < hits(box(a)) ? o : a), spots[0]);
      placed.push(box(spot));
      if (Math.abs(spot.dy) > 36) leaders += `<path d="M${x} ${y}L${spot.left ? x - 12 : x + 12} ${y - 2 + spot.dy + (spot.dy > 0 ? -8 : 40)}" stroke="#fff" stroke-width="1.5" opacity=".7"/>`; // a label pushed far from its dot gets a line to it
      pins += `<div class="pin" style="left:${x}px;top:${y}px;background:#fff"></div><div class="tag" style="left:${spot.left ? x - 14 : x + 14}px;top:${y - 22 + spot.dy}px;${spot.left ? 'transform:translateX(-100%);text-align:right' : ''}">${esc(s.name)}<b>${now ? now.ft.toFixed(1) + ' ft ' + (now.rising ? '↑' : '↓') : '–'}</b></div>`;
      rows += `<div class="row" style="height:74px"><div class="grow"><div style="font-size:23px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.name)}</div><div class="mut" style="font-size:21px">${now ? (now.next.type === 'H' ? 'High ' : 'Low ') + time(parseLocal(now.next.t)) : esc(s.error || 'no data')}</div></div>
        <div style="text-align:right"><div class="num" style="font-size:36px;line-height:1">${now ? now.ft.toFixed(1) : '–'}</div>${now ? `<div class="mut" style="font-size:18px;white-space:nowrap">${Math.abs(rate) < 0.05 ? 'turning' : (rate > 0 ? '↑ ' : '↓ ') + Math.abs(rate).toFixed(1) + '/hr'}</div>` : ''}</div><div class="num acc" style="width:70px;font-size:28px;text-align:right">${diff == null ? '' : (diff >= 0 ? '+' : '−') + Math.abs(diff).toFixed(1)}</div></div>`;
    }
    pins = pins.replace('alt="">', 'alt=""><canvas id="flowcv" width="1480" height="880" style="position:absolute;left:0;top:0;width:1480px;height:880px;pointer-events:none"></canvas>');
    FLOW.parts = []; FLOW.field = null;
    $('m-tides').innerHTML = pins + `<svg viewBox="0 0 1480 880" style="position:absolute;left:0;top:0;width:1480px;height:880px;pointer-events:none">${leaders}${flows}</svg>` + `<div class="pin" style="left:${hx}px;top:${hy}px"></div><div class="tag" style="left:${hLeft ? hx - 14 : hx + 14}px;top:${hy - 12}px;color:var(--acc);${hLeft ? 'transform:translateX(-100%)' : ''}">Home</div>`;
    $('a-tides').innerHTML = `<div class="card grow"><div class="row between"><div class="lab">Feet above low water</div><div class="lab acc">vs predicted</div></div>${rows}<div class="mut push" style="font-size:21px">The amber number is the live gauge minus the predicted tide: wind, pressure and river flow.${((S.flow || {}).passes || []).length ? ' Arrows: predicted current at the passes.' : ''} Drifting water: heading <span style="color:#4fd1c5">toward a rising coast</span> or <span style="color:#f5a65b">away from a falling one</span>.</div></div>`;
    flowStart(true);
  },
  // Space: the next launch with its countdown, what else is coming up, and what can be seen in the sky from home.
  launches() { R.space(); }, sky() { R.space(); },
  space() {
    const d = S.launches, v = S.sky, now = Date.now(), day = (t) => new Date(t).toDateString(), dn = (t) => (day(t) === day(now) ? 'Today' : day(t) === day(now + 86400000) ? 'Tomorrow' : new Date(t).toLocaleDateString('en-US', t - now < 6 * 86400000 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' }));
    // a launch without a firm time: the day, the month or the quarter, whichever is known
    const part = (x) => { const m = !x.day && /Month/.test(x.pr) && x.note && x.note.text.match(/\b(early|mid|late)[ -]([A-Z][a-z]+)/i); return m && new Date(x.t).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }).startsWith(m[2].slice(0, 3)) ? m[1].toLowerCase() : null; }; // "NET late January"
    const rough = (x) => { const q = new Date(x.t), z = { timeZone: 'UTC' }; return x.day ? dn(x.t) + (/Hour|Morning|Afternoon/.test(x.pr) ? ' ~' + time(x.t) : '') : /Month/.test(x.pr) ? (part(x) ? part(x)[0].toUpperCase() + part(x).slice(1) + ' ' : '') + q.toLocaleDateString('en-US', { month: 'long', ...z }) : /Quarter/.test(x.pr) ? ['Jan–Mar', 'Apr–Jun', 'Jul–Sep', 'Oct–Dec'][+x.pr.slice(-1) - 1] || 'Later' : q.getUTCFullYear() + ''; };
    const DONE = { Success: ['Launched', '#5fe08a'], Failure: ['Failed', '#ff7b70'], 'Partial Failure': ['Partly failed', '#ff9a3c'] };
    let left = failed(d, 'launches'), right = failed(v, 'sky passes'), list = '';
    if (left) left = `<div class="tile" style="display:flex;flex-direction:column;flex:1">${left}</div>`; else {
      const M = d.mine, W = d.world, ago = (x) => now - x.t, open = (x) => x.exact && !DONE[x.status] && ago(x) < 3 * 3600000;
      // the card belongs to the next one from your own launch sites, or the one that just went
      const top = M.find((x) => open(x) && x.t - now < 3600000) || M.find((x) => DONE[x.status] && ago(x) < 3 * 3600000) || M.find((x) => !DONE[x.status] && ago(x) < 3 * 3600000) || W.find((x) => open(x) && x.us) || W.find(open) || W[0], own = M.includes(top);
      if (top) {
        const x = top, done = DONE[x.status], hold = /hold/i.test(x.status), wide = x.close - x.open > 60000, m = x.t - now;
        const st = done || (x.status === 'In Flight' ? ['In flight', '#5fe08a'] : hold ? ['On hold', '#ff9a3c'] : m < 0 ? ['Waiting for word', '#ffd24a'] : x.status === 'Go' ? ['Go', '#5fe08a'] : ['Time not firm', '#ffd24a']);
        const localize = (t) => t.replace(/(?:([A-Z][a-z]{2}) (\d{1,2}) )?at (\d\d):(\d\d)(?::\d\d)? UTC/, (_, mo, da, h, mi) => { const q = new Date(x.t); if (mo) q.setUTCMonth('JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(mo) / 3, +da); q.setUTCHours(+h, +mi, 0, 0); return (day(q) === day(x.t) ? '' : q.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' at ') + time(q); });
        left = `<div class="tile" style="display:flex;flex-direction:column;flex:none;height:452px;position:relative;overflow:hidden;gap:10px;justify-content:flex-start">${x.photo ? `<img src="${esc(x.photo.url)}" alt="" onerror="this.remove()" style="position:absolute;right:0;top:0;width:52%;height:100%;object-fit:cover;opacity:.55;-webkit-mask-image:linear-gradient(90deg,transparent,#000 70%);mask-image:linear-gradient(90deg,transparent,#000 70%)"><div style="position:absolute;right:14px;bottom:8px;font-size:14px;color:#fff;opacity:.7">${esc(x.photo.credit)}</div>` : ''}
          <div style="position:relative;display:flex;flex-direction:column;gap:8px;height:100%"><div class="lab acc">${done ? 'Just launched' : own ? 'Next from ' + (/Starbase/.test(x.where) ? 'Starbase' : /FL$/.test(x.where) ? 'the Cape' : esc(x.where)) : 'Next launch'}</div>
          <div class="num" style="font-size:54px">${esc(x.mission || x.rocket)}</div><div style="font-size:27px">${esc(x.rocket)} <span class="mut">· ${esc(x.who)} · ${esc(x.where)}</span></div>
          <div class="num" id="sp-clock" data-t="${x.t}" data-hold="${done || hold || m < -60000 ? 1 : ''}" style="font-size:112px;line-height:1.04;font-variant-numeric:tabular-nums">${done ? time(x.t) : x.exact ? countdown(m) : rough(x)}</div>
          <div class="row" style="gap:14px;font-size:27px"><span style="background:${st[1]};color:#08120b;font-weight:700;border-radius:8px;padding:3px 14px">${st[0]}</span><span>${x.exact ? dn(x.t) + ' ' + time(x.t) : ''}${!done && x.exact && (wide || x.status === 'Go') ? `<span class="mut"> · ${wide ? 'window until ' + time(x.close) : 'one exact moment'}</span>` : ''}</span></div>
          <div class="push" style="font-size:22px;line-height:29px">${!done && (x.moved || x.odds != null) ? `<div>${[x.moved ? `<span style="color:#ffd24a">Moved from ${day(x.moved.from) === day(x.t) ? '' : dn(x.moved.from) + ' '}${time(x.moved.from)}</span>` : '', x.odds != null ? `Weather ${x.odds}% good` : ''].filter(Boolean).join('<span class="mut"> · </span>')}</div>` : ''}${x.booster ? `<div>Booster ${esc(x.booster.id)}, flight ${x.booster.flight}${x.booster.land ? `<span class="mut"> · landing at ${esc(x.booster.land)}</span>` : ''}</div>` : ''}${x.note ? `<div class="mut" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:900px">Latest, ${day(x.note.at) === day(now) ? time(x.note.at) : new Date(x.note.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}: ${esc(localize(x.note.text).replace(/\s*\(see http.*$/, ''))}</div>` : ''}</div></div></div>`;
      }
      const place = (x) => { const w = x.where.split(', '); return w.length > 1 ? w[w.length - 1].replace(/^FL$/, 'Florida').replace(/^CA$/, 'California').replace(/^TX$/, 'Starbase').replace(/^VA$/, 'Virginia') : x.where; };
      // days to go: counted by the calendar; without a set date, from the earliest it could be, so "8+"
      const netIcon = '<svg viewBox="0 0 20 20" width="19" height="19" style="vertical-align:-2px;margin-right:6px" fill="none" stroke="#ffd24a" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="10" r="8" stroke-dasharray="3.2 3.1"/><path d="M10 6v4.4l2.6 1.6"/></svg>';
      const togo = (x) => { const q = new Date(x.t); let t = x.t; if (!x.day) { const mo = /Quarter/.test(x.pr) ? Math.floor(q.getUTCMonth() / 3) * 3 : /Month/.test(x.pr) ? q.getUTCMonth() : 0; t = new Date(q.getUTCFullYear(), mo, { mid: 11, late: 21 }[part(x)] || 1).getTime(); } const n = Math.max(0, Math.round((new Date(t).setHours(12, 0, 0, 0) - new Date(now).setHours(12, 0, 0, 0)) / 86400000)); return x.day ? (n === 0 ? 'Today' : n + (n === 1 ? ' day' : ' days')) : n + '+ days'; };
      const row = (x) => { const q = DONE[x.status]; return `<div style="border-top:1px solid var(--line);padding:5px 0 6px;white-space:nowrap"><div class="row between" style="gap:14px"><span style="font-size:24px;line-height:30px;font-weight:600;overflow:hidden;text-overflow:ellipsis">${esc(x.mission || x.rocket)}</span><span class="num" style="font-size:28px;line-height:30px;${q ? 'color:' + q[1] : ''}">${q ? q[0] : togo(x)}</span></div><div class="row between mut" style="gap:14px;font-size:20px;line-height:25px"><span style="overflow:hidden;text-overflow:ellipsis">${esc(x.rocket)} · ${esc(place(x))}</span><span>${x.day ? '' : netIcon}${x.exact ? new Date(x.t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + time(x.t) : x.day ? new Date(x.t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : rough(x)}</span></div></div>`; };
      const mine = M.filter((x) => x !== top && ago(x) < 6 * 3600000).slice(0, 8), rest = W.filter((x) => x !== top && x.day && ago(x) < 3 * 3600000 && !DONE[x.status]).slice(0, 11 - mine.length), shown = [...mine, ...rest];
      list = `<div class="tile" style="flex:1;min-height:0;overflow:hidden;gap:0;padding:22px 26px 16px">${mine.length ? `<div class="lab acc" style="margin-bottom:6px">After that</div>${mine.map(row).join('')}` : ''}${rest.length ? `<div class="lab" style="margin:${mine.length ? 12 : 0}px 0 6px">Everywhere else</div>${rest.map(row).join('')}` : ''}${shown.some((x) => !x.day) ? `<div class="mut push" style="font-size:19px;padding-top:8px">${netIcon}No earlier than this. The day isn't set yet.</div>` : ''}</div>`;
    }
    if (right) right = `<div class="tile" style="display:flex;flex-direction:column;flex:1">${right}</div>`; else {
      const P = v.list.filter((p) => p.end > now), p = P[0], C = 236, RR = 196, pt = (az, el) => { const r = RR * (90 - el) / 90, a = az * Math.PI / 180; return [C - r * Math.sin(a), C - r * Math.cos(a)]; }; // looking up, so east is on the left
      const W = (az) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(az / 45) % 8], col = (q) => (q.kind === 'iss' ? 'var(--acc)' : '#6cc5ff');
      let dome = `<circle cx="${C}" cy="${C}" r="${RR}" fill="#0a1626" stroke="var(--line)" stroke-width="2"/>${[30, 60].map((e) => `<circle cx="${C}" cy="${C}" r="${RR * (90 - e) / 90}" fill="none" stroke="#fff" opacity=".14" stroke-dasharray="3 7"/>`).join('')}${[['N', C, 26], ['S', C, 2 * C - 10], ['E', 18, C + 8], ['W', 2 * C - 18, C + 8]].map(([t, x, y]) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="23" font-weight="600" fill="var(--mut)">${t}</text>`).join('')}`;
      if (p) { const q = p.track.map(([a, e]) => pt(a, e)), k = q.length, b = q[k - 1], a = q[Math.max(0, k - 4)], g = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
        dome += `<path d="M${q.map((z) => z.map((n) => n.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="${col(p)}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${q[0][0]}" cy="${q[0][1]}" r="7" fill="${col(p)}"/><path d="M14 0L-8 -11L-8 11Z" transform="translate(${b[0]} ${b[1]}) rotate(${g})" fill="${col(p)}"/>`;
        if (now >= p.start && now <= p.end) { const z = q[Math.min(k - 1, Math.floor((now - p.start) / 10000))]; dome += `<circle cx="${z[0]}" cy="${z[1]}" r="10" fill="#fff"><animate attributeName="r" values="8;14;8" dur="1.2s" repeatCount="indefinite"/></circle>`; } }
      const peakAt = (q) => q.start + 10000 * q.track.reduce((m, x, i, l) => (x[1] > l[m][1] ? i : m), 0), mi = (q) => Math.max(1, Math.round((q.end - q.start) / 60000)), when = (q) => `${dn(q.start)} ${time(q.start)}`, until = (q) => `<span class="sky-in" style="font-variant-numeric:tabular-nums" data-t="${q.start}">${timeTo(q.start - now)}</span>`;
      const unseen = v.trains.filter((t) => !P.some((q) => q.kind === 'train' && q.name.startsWith(t.name)));
      right = `<div class="tile" style="flex:1;min-height:0;overflow:hidden;flex-direction:row;gap:26px;padding:22px 28px"><div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:8px"><div class="lab acc">In your sky</div>${p ? `<div class="num row between" style="font-size:40px;gap:16px;white-space:nowrap"><span style="color:${col(p)}">${esc(p.name)}</span>${until(p)}</div><div style="font-size:25px;line-height:32px">${now >= p.start ? '<b>Overhead now</b>' : 'Starts ' + when(p).replace(/^To/, 'to')}<span class="mut"> · highest ${time(peakAt(p))} · gone by ${time(p.end + 10000)}</span></div><div class="mut" style="font-size:22px;line-height:28px">Look ${W(p.track[0][0])}. It ${p.max >= 65 ? 'goes nearly overhead' : p.max >= 35 ? 'climbs high' : 'stays low'} and ${p.fades ? 'fades out' : 'sets'} in the ${W(p.track[p.track.length - 1][0])}.${p.sky ? ' Forecast: ' + esc(p.sky.toLowerCase()) + '.' : ''}</div>` : '<div style="font-size:26px">Nothing to see in the next 10 days</div>'}
        <div style="font-size:21px;line-height:34px;margin-top:4px">${P.slice(1, 5).map((q) => `<div style="display:grid;grid-template-columns:216px 1fr auto 6.2em;column-gap:16px;border-top:1px solid var(--line);white-space:nowrap"><span>${when(q)}</span><span style="color:${col(q)}">${esc(q.name)}</span><span class="mut">${q.max}° up · ${mi(q)} min</span><b style="text-align:right">${until(q)}</b></div>`).join('')}</div>
        <div class="mut push" style="font-size:18px">${unseen.length ? unseen.map((t) => `${esc(t.name)} train of ${t.count} is up, but not visible here this week`).join('<br>') : v.trains.length ? '' : 'No satellite trains up right now. They show for a few days after a Starlink launch.'}</div></div>
        <svg viewBox="0 0 ${2 * C} ${2 * C}" style="width:372px;height:372px;align-self:center;flex:none" role="img" aria-label="Path across the sky, looking up">${dome}</svg></div>`;
    }
    $('s-space').innerHTML = `<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:24px">${left}${right}</div><div style="width:620px;flex:none;display:flex;flex-direction:column">${list}</div>`;
  },
  // Airport delays: every big airport is a light that grows and turns from green to red with its delay; ground stops pulse.
  delays() {
    const d = S.delays, bad = failed(d, 'airport delays'); if (bad) { $('a-delays').innerHTML = `<div class="card grow">${bad}</div>`; return; }
    const U = CFG.us, X = (lon) => (lon - U.w) / (U.e - U.w) * 1480, Y = (lat) => 40 + (U.n - lat) / (U.n - U.s) * 800, on = new Map(d.list.map((x) => [x.id, x]));
    const col = (x) => (x.kind === 'closed' ? '#c9d3dd' : x.kind === 'stop' ? '#ff3b30' : x.avg >= 90 ? '#ff5a4f' : x.avg >= 45 ? '#ff9a3c' : '#ffd24a'), hm = (m) => { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''}` : m + ' min'; };
    const amount = (x) => (x.kind === 'closed' ? 'Closed' : x.kind === 'stop' ? 'Ground stop' : x.lo != null && x.hi != null ? `${x.lo}–${x.hi} min` : x.avg == null ? 'Delays' : hm(x.avg));
    const led = (x, y, c, r, pulse) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${pulse ? `<circle r="${r}" fill="none" stroke="${c}" stroke-width="3"><animate attributeName="r" from="${r}" to="${r * 3.2}" dur="1.4s" repeatCount="indefinite"/><animate attributeName="opacity" from=".9" to="0" dur="1.4s" repeatCount="indefinite"/></circle>` : ''}<circle r="${r * 2.4}" fill="${c}" opacity=".16"/><circle r="${r * 1.6}" fill="${c}" opacity=".22"/><circle r="${r}" fill="${c}"/><circle r="${r * 0.4}" fill="#fff" opacity=".85"/></g>`;
    let g = ''; const size = (x) => (x.kind === 'stop' || x.kind === 'closed' ? 13 : 8 + Math.min(12, (x.avg || 15) / 12));
    for (const [id, lat, lon] of d.hubs) if (!on.has(id)) g += led(X(lon), Y(lat), '#3ecf6e', 4);
    const shown = d.list.filter((x) => x.lon > U.w && x.lon < U.e && x.lat > U.s && x.lat < U.n).map((x) => ({ x, px: X(x.lon), py: Y(x.lat), r: size(x) }));
    // airports that could be next are watch items: a hollow dashed ring around the light, so they never look like a delay under way
    const ring = (x, y, r) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" fill="none"><circle r="${r}" stroke="#05080c" stroke-width="7" opacity=".7"/><circle r="${r}" stroke="#ffc44d" stroke-width="3.5" pathLength="16" stroke-dasharray="1.2 .8"/></g>`;
    const watched = new Set(d.next.map((n) => n.id)), watch = d.hubs.filter(([id, lat, lon]) => watched.has(id) && !on.has(id) && lon > U.w && lon < U.e && lat > U.s && lat < U.n).map(([id, lat, lon]) => ({ id, px: X(lon), py: Y(lat), r: 12 }));
    for (const o of [...shown, ...watch]) o.out = !o.x || !watched.has(o.x.id) ? o.r : o.r * 2.4 + 3; // how far out its mark reaches
    for (const o of shown.slice().sort((a, b) => b.r - a.r)) g += `<circle cx="${o.px}" cy="${o.py}" r="${o.r + 2.5}" fill="#05080c" opacity=".75"/>` + led(o.px, o.py, col(o.x), o.r, o.x.kind === 'stop');
    for (const o of [...shown.filter((o) => watched.has(o.x.id)), ...watch]) g += ring(o.px, o.py, o.out);
    // each delayed airport gets its code and delay beside it; packed ones get a line to theirs
    const spot = placeLabels([...shown.map((o) => ({ ...o, w: Math.max(amount(o.x).length * 12.5, 52) })), ...watch.map((o) => ({ ...o, w: 62 }))], d.hubs.filter(([id]) => !on.has(id) && !watched.has(id)).map(([, lat, lon]) => [X(lon), Y(lat)]));
    const lead = (b, c, more) => (b.line ? `<path d="M${b.sx.toFixed(1)} ${b.sy.toFixed(1)}L${b.ex.toFixed(1)} ${b.cy.toFixed(1)}" stroke="${c}" stroke-width="1.5" ${more}/>` : '');
    for (const [i, o] of shown.entries()) {
      const a = amount(o.x), b = spot[i], { left, tx, cy } = b;
      g += lead(b, col(o.x), 'opacity=".8"');
      g += `<g text-anchor="${left ? 'end' : 'start'}" stroke="#05080c" stroke-width="6" paint-order="stroke" font-weight="700"><text x="${tx}" y="${cy - 3}" font-size="27" fill="#fff">${esc(o.x.id)}${o.x.trend === 'worse' ? '<tspan fill="#ff7b70"> ▲</tspan>' : o.x.trend === 'better' ? '<tspan fill="#5fe08a"> ▼</tspan>' : ''}</text><text x="${tx}" y="${cy + 22}" font-size="24" fill="${col(o.x)}">${a}</text></g>`;
    }
    for (const [i, o] of watch.entries()) {
      const b = spot[shown.length + i], { left, tx, cy } = b;
      g += lead(b, '#ffc44d', 'stroke-dasharray="5 4" opacity=".8"');
      g += `<g text-anchor="${left ? 'end' : 'start'}" stroke="#05080c" stroke-width="6" paint-order="stroke" font-weight="700"><text x="${tx}" y="${cy - 3}" font-size="25" fill="#fff">${esc(o.id)}</text><text x="${tx}" y="${cy + 19}" font-size="21" fill="#ffc44d">Watch</text></g>`;
    }
    $('dl-pins').innerHTML = `<svg viewBox="0 0 1480 880" style="position:absolute;left:0;top:0;width:1480px;height:880px" role="img" aria-label="Airport delays across the United States">${g}</svg>`;
    const clock = (t) => time(t).replace(':00', ''); // 11 AM, 11:30 AM
    const T = { worse: ['Worse', '#ff7b70', '▲'], better: ['Better', '#5fe08a', '▼'], steady: ['Steady', 'var(--mut)', '●'] };
    const max = Math.max(1, Math.min(d.list.length, d.next.length ? 5 : 7)), line = (x) => { const t = T[x.trend], end = x.until && Date.parse(x.until) - Date.now() < 36 * 3600000 ? clock(x.until) : null;
      return `<div style="border-left:6px solid ${col(x)};padding:1px 0 1px 13px"><div class="row between fit" data-min="22" data-group="now" style="gap:10px;font-size:31px;white-space:nowrap"><span class="num code cut" style="font-size:1em;line-height:34px">${esc(x.id)} <small class="mut" style="font-size:.61em">${esc(x.name.length > 15 ? x.name.split(' ')[0] : x.name)}</small></span><span class="num code keep" style="font-size:${x.kind === 'stop' ? 0.8 : 1}em;line-height:34px;color:${col(x)}">${x.kind === 'program' && x.avg != null ? '<small class="mut" style="font-size:.58em">avg</small> ' : ''}${amount(x)}</span></div>
        <div class="fit" data-min="14" style="display:flex;font-size:20px;line-height:25px;white-space:nowrap"><span class="cut">${esc((x.why || x.way || '').replace(/thunderstorms/i, (m) => (m[0] === 'T' ? 'Storms' : 'storms')).replace(/^disabled aircraft.*/i, 'Stuck plane'))}</span>${x.max ? `<span class="mut keep">&nbsp;· max ${hm(x.max)}</span>` : x.why && x.way ? `<span class="mut keep">&nbsp;· ${x.way.toLowerCase()}</span>` : ''}</div>
        <div class="fit" data-min="15" style="font-size:19px;line-height:24px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${t ? `<span style="color:${t[1]}">${t[2]} ${t[0]}${x.change ? `, ${x.change.min > 0 ? '+' : '−'}${hm(Math.abs(x.change.min))}` : ''}</span>` : ''}${end ? `<span class="mut">${t ? ' · until' : 'Until'} ${end}</span>` : ''}</div></div>`; };
    // two lines for each potential delay when they fit under the delays, one when they don't
    const nw = d.next.slice(0, 4), roomy = 74 + (max * 98) + (d.list.length > max ? 38 : 0) + 74 + nw.length * 62 <= 818, cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    const mark = '<svg width="24" height="24" viewBox="-12 -12 24 24" style="flex:none" aria-hidden="true"><circle r="9.5" fill="none" stroke="var(--watch)" stroke-width="3" pathLength="16" stroke-dasharray="1.2 .8"/></svg>';
    const nx = nw.map((n) => { const at = n.when && n.at ? `${n.when} ${clock(n.at)}` : '', cut = 'min-width:0;overflow:hidden;text-overflow:ellipsis';
      return `<div class="row" style="gap:11px;white-space:nowrap">${roomy ? mark : ''}<div class="grow" style="min-width:0">${roomy
        ? `<div class="row between" style="gap:10px"><span class="num code" style="${cut};font-size:27px;line-height:29px">${esc(n.id)} <small class="mut" style="font-size:19px">${esc(n.name === n.id ? '' : n.name)}</small></span><span style="flex:none;font-size:20px;font-weight:600;color:var(--watch)">${esc(cap(n.odds))}</span></div><div class="fit" data-min="15" style="${cut};font-size:20px;line-height:25px">${esc(cap(n.what))}${at ? ` <span class="mut">· ${at}</span>` : ''}</div>`
        : `<div class="row between fit" data-min="15" data-group="next" style="gap:10px;font-size:20px;line-height:26px"><span class="cut"><b>${esc(n.id)}</b> <span class="mut">${esc(cap(n.what.replace(/^ground stop$/i, 'stop')))}</span></span><span class="keep" style="color:var(--watch)">${at || esc(cap(n.odds))}</span></div>`}</div></div>`; }).join('');
    $('a-delays').innerHTML = `<div class="card grow" style="gap:13px;min-height:0;overflow:hidden"><div class="lab acc">Right now</div>${d.list.length ? d.list.slice(0, max).map(line).join('') : '<div style="font-size:30px;font-weight:600">No delays at the big airports</div><div class="mut" style="font-size:21px">Every light is green</div>'}${d.list.length > max ? `<div class="mut" style="font-size:19px">and ${d.list.length - max} more</div>` : ''}</div>
      ${nx ? `<div class="card" style="gap:${roomy ? 8 : 5}px;border:2px dashed var(--watch)"><div class="row between fit" data-min="14" style="gap:6px;font-size:21px;white-space:nowrap"><span class="lab cut" style="font-size:1em;letter-spacing:.03em">Potential Delays</span><span class="row keep" style="gap:7px">${roomy ? '' : mark}<span class="lab" style="font-size:1em;letter-spacing:.03em;color:var(--watch)">Watch</span></span></div>${nx}</div>` : ''}<div class="mut" style="font-size:17px;padding:0 6px">${d.ice.length ? `De-icing: ${d.ice.slice(0, 7).map(esc).join(', ')} · ` : ''}FAA · ${time(d.time)}</div>`;
    fitText($('a-delays'));
  },
  metars() {
    if (!CFG.hasCalendars) R.airportTile();
    const d = S.metars, bad = failed(d, 'airport reports'); if (bad) { $('a-cats').innerHTML = `<div class="card grow">${bad}</div>`; return; }
    const COL = { VFR: '#3ecf6e', MVFR: '#4a9dff', IFR: '#ff5a4f', LIFR: '#e05cff' }, cv = $('cv-cats'), c = cv.getContext('2d'), U = CFG.us;
    c.clearRect(0, 0, 1480, 800);
    for (const order of ['VFR', 'MVFR', 'IFR', 'LIFR']) for (const s of d.stations) {
      if (s[3] !== order) continue;
      const x = (s[2] - U.w) / (U.e - U.w) * 1480, y = (U.n - s[1]) / (U.n - U.s) * 800;
      // an LED: soft coloured halo added onto the map, a bright lens, and a near-white hot centre
      const g = c.createRadialGradient(x, y, 0, x, y, 7); g.addColorStop(0, COL[order] + 'aa'); g.addColorStop(.45, COL[order] + '33'); g.addColorStop(1, COL[order] + '00');
      c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill();
      c.globalCompositeOperation = 'source-over'; c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fillStyle = COL[order]; c.fill();
      c.beginPath(); c.arc(x, y, 1.1, 0, 7); c.fillStyle = 'rgba(255,255,255,.85)'; c.fill();
    }
    const rule = { VFR: 'Above 3,000 ft', MVFR: '1,000 to 3,000 ft', IFR: '500 to 1,000 ft', LIFR: 'Below 500 ft' }, mine = d.stations.find((s) => s[0] === CFG.home.station);
    // share of all the airports on the map; a few airports never read as 0%, nor nearly all of them as 100%
    const share = (n) => { const p = d.stations.length ? n / d.stations.length * 100 : 0; return p > 0 && p < 1 ? '<1%' : p > 99 && p < 100 ? '>99%' : Math.round(p) + '%'; };
    $('a-cats').innerHTML = `<div class="card"><div class="lab">Right now</div>${Object.keys(COL).map((k) => `<div class="row"><div style="width:22px;height:22px;border-radius:50%;background:${COL[k]};flex:none"></div><div class="grow"><div style="font-size:24px;font-weight:600;line-height:28px">${k}</div><div class="mut" style="font-size:18px">${rule[k]}</div></div><div style="text-align:right"><div class="num" style="font-size:36px;line-height:36px">${d.counts[k]}</div><div class="mut" style="font-size:22px;line-height:26px">${esc(share(d.counts[k]))}</div></div></div>`).join('')}</div>
      <div class="card grow" style="gap:8px"><div class="lab">Your airport</div><div class="row between" style="font-size:30px;font-weight:600"><span>${esc(CFG.home.station)}</span><span style="color:${mine ? COL[mine[3]] : 'inherit'}">${mine ? mine[3] : '–'}</span></div>${metarBlock(d.home)}<div class="mut push" style="font-size:17px">${d.stations.length} airports · updated ${time(d.time)}</div></div>`;
  },
  radar() {
    if (!CFG.elsewhereCount) R.localTile();
    $('radar-img').src = 'img/radar-us?t=' + Math.floor(Date.now() / 300000);
    const U = CFG.us, p = $('radar-home'); p.style.left = (CFG.home.lon - U.w) / (U.e - U.w) * 1480 + 'px'; p.style.top = 40 + (U.n - CFG.home.lat) / (U.n - U.s) * 800 + 'px';
    $('radar-img').onload = $('radar-img').onerror = async () => { try { const i = (await (await fetch('api/imginfo')).json())['radar-us']; const el = $('radar-src'); if (el && i) el.textContent = i.source ? `From ${i.source}${i.skipped.length ? ` (${i.skipped.join(', ')} not answering)` : ''}` : `No radar source answering (${i.skipped.join(', ')})`; } catch (e) { /* the note is optional */ } };
    $('a-radar').innerHTML = `<div class="card"><div class="lab">National radar</div><div style="font-size:26px">Every radar site in one picture, refreshed every 5 minutes.</div><div class="mut" id="radar-src" style="font-size:20px"></div></div><div class="card grow"><div class="lab">Coming to this screen</div><div class="mut" style="font-size:24px;line-height:34px">Fronts and pressure<br>Temperatures<br>Satellite<br>Watches and warnings</div><div class="mut push" style="font-size:21px">Updated ${time(Date.now())}</div></div>`;
  },
  // The Water screen for a station with no lake: the water balance and the hardest rain
  waterOnly() {
    $('m-lake').innerHTML = `<div style="position:absolute;inset:0;padding:28px;display:flex;flex-direction:column;gap:10px"><div class="row between"><div class="lab">Water balance · last 30 days</div><div class="lab">${R._wbHead || ''}</div></div>${R._wb || '<div class="err">No station history yet</div>'}</div>`;
    $('a-lake').innerHTML = R._hard || '<div class="card grow"></div>';
  },
  lakeyear() { if (S.wxhist && S.wxhist.have) R.wx2(); else if (S.lake) R.lake(); },
  lake() {
    if (!CFG.hasLake) return R.waterOnly();
    const d = S.lake, bad = failed(d, 'lake data');
    if (bad || !d.level.length) { $('a-lake').innerHTML = `<div class="card grow">${bad || '<div class="err">Gauge has no readings this week</div>'}</div>`; return; }
    // The gauge reads every 6 minutes and catches wind chop; the lake itself moves over days, so everything here uses
    // a 6-hour average around each reading (the latest readings average the 6 hours before them).
    const HW = 3 * 3600000, smooth = (level) => { const raw = level.map((p) => ({ t: p.t, ms: Date.parse(p.t), ft: p.ft })), endT = raw.length ? raw[raw.length - 1].ms : 0;
      return raw.map((p) => { const a = Math.min(p.ms - HW, endT - 2 * HW), b = a + 2 * HW; let sum = 0, k = 0; for (const q of raw) if (q.ms >= a && q.ms <= b) { sum += q.ft; k++; } return { t: p.t, ft: sum / k }; }); };
    const L = smooth(d.level);
    const last = L[L.length - 1], first = L.find((p) => Date.parse(p.t) >= Date.now() - 7 * 86400000) || L[0], rg = d.ranges || {}, base = rg.avg ?? first.ft;
    const inch = (ft) => (ft - base) * 12, sign = (v, dp = 1) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(dp);
    const chg = (last.ft - first.ft) * 12, rainTot = d.rain.filter((r) => r.date >= new Date(Date.now() - 6 * 86400000).toLocaleDateString('en-CA')).reduce((a, b) => a + b.inches, 0), baseName = rg.avg != null ? '12-month average' : 'a week ago';
    const d0 = new Date(); d0.setHours(0, 0, 0, 0); const t0 = d0.getTime() - 6 * 86400000, W7 = L.filter((p) => Date.parse(p.t) >= t0);
    // A second lake nearby, shifted by the gap the two usually keep. When this gauge goes quiet (6 hours without a reading) the page
    // says so, and the second lake carries on from where this one stopped, to show what has happened since.
    const quiet = Date.now() - Date.parse(last.t) > 6 * 3600000, days = (Date.now() - Date.parse(last.t)) / 86400000;
    // To the tenth of a foot, so the second lake's own scale, on the right of the charts, reads in tidy numbers on the same grid lines.
    const nOff = d.near ? (quiet || d.near.usual == null ? d.near.off : Math.round(d.near.usual * 10) / 10) : 0, nDp = Math.abs(nOff * 10 - Math.round(nOff * 10)) < 1e-6 ? 1 : 2;
    const N = d.near ? smooth(d.near.level).map((p) => ({ t: p.t, ft: p.ft + nOff })) : [], N7 = N.filter((p) => Date.parse(p.t) >= t0), nLast = N[N.length - 1];
    const when = days < 6 ? `${dayName(last.t)} ${time(last.t)}` : new Date(last.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const nSince = quiet && nLast && Date.parse(nLast.t) > Date.parse(last.t) ? (nLast.ft - last.ft) * 12 : null, nName = d.near ? esc(d.near.name) : '';
    const apart = nLast && !quiet ? last.ft - (nLast.ft - nOff) : null; // how much higher this lake stands than the second one now, in feet
    // A hole in this lake's readings, sketched from the second lake's: its rise and fall over the hole, stretched to meet the readings
    // on both sides. Only when the second lake read all the way through and moved the same way by a comparable amount.
    const est = [];
    for (let i = 1; i < L.length; i++) {
      const A = L[i - 1], B = L[i], a = Date.parse(A.t), b = Date.parse(B.t); if (b - a < 3 * 3600000) continue;
      const m = N.filter((p) => Date.parse(p.t) >= a - 3600000 && Date.parse(p.t) <= b + 3600000), ts = [a, ...m.map((p) => Date.parse(p.t)), b];
      if (m.length < 3 || ts.some((t, j) => j && t - ts[j - 1] > 4 * 3600000)) continue;
      const rise = B.ft - A.ft, other = m[m.length - 1].ft - m[0].ft, k = rise / other, still = Math.abs(rise) < 0.03 && Math.abs(other) < 0.03;
      if (!still && !(k > 0.25 && k < 4)) continue;
      const fill = m.filter((p) => Date.parse(p.t) > a && Date.parse(p.t) < b).map((p) => ({ t: p.t, ft: still ? A.ft + rise * (Date.parse(p.t) - a) / (b - a) : A.ft + (p.ft - m[0].ft) * k }));
      est.push([{ t: A.t, ft: A.ft }, ...fill, { t: B.t, ft: B.ft }]);
    }
    const LE = est.length ? L.concat(...est).sort((x, y) => Date.parse(x.t) - Date.parse(y.t)) : L; // the readings with the sketched parts put in
    const extent = (pts) => { const v = pts.map((x) => inch(x.ft)); if (!v.length) v.push(inch(last.ft)); const lo = Math.min(...v), hi = Math.max(...v), pad = Math.max((hi - lo) * 0.08, (1.5 - (hi - lo)) / 2); return [lo - pad, hi + pad]; }; // never less than 1.5 inches from bottom to top, so a calm week looks calm
    // On the week's chart both lakes start from the same point, to the same scale, so what shows is how far each has moved since. A lake that
    // has gone quiet keeps the gap of its last reading instead, for the second one to carry on from there.
    const LE7 = LE.filter((p) => Date.parse(p.t) >= t0), meet = quiet ? null : N7.map((p) => [p, LE7.find((q) => Math.abs(Date.parse(q.t) - Date.parse(p.t)) <= 3600000)]).find((x) => x[1]);
    const wOff = meet ? Math.round((meet[1].ft - meet[0].ft + nOff) * 100) / 100 : nOff, M7 = N7.map((p) => ({ t: p.t, ft: p.ft - nOff + wOff }));
    // One column per calendar day: that day's rain hangs from the top of its column, and the
    // lake line runs through the same columns underneath, so rain and rise line up by day.
    const chart = (W, H, pad) => {
      const [lo, hi] = extent(LE7.concat(M7)), colW = (W - pad * 2) / 7, X = (t) => pad + (t - t0) / (7 * 86400000) * (W - pad * 2), Y = (v) => H - pad - (v - lo) / (hi - lo) * (H * 0.39);
      const rainBy = {}; d.rain.forEach((r) => { rainBy[r.date] = r.inches; });
      // how far the lake moved within each day, midnight to midnight (today: midnight to now)
      const at = (ms, src) => { if (!src.length) return null; const q = src.reduce((a, b) => (Math.abs(Date.parse(b.t) - ms) < Math.abs(Date.parse(a.t) - ms) ? b : a)); return Math.abs(Date.parse(q.t) - ms) < 3 * 3600000 ? q.ft : null; };
      const moved = (i, src) => { const s = new Date(t0 + i * 86400000 + 43200000), e = new Date(s); s.setHours(0, 0, 0, 0); e.setHours(24, 0, 0, 0); const a = at(s.getTime(), src), b = e.getTime() > Date.now() ? (src.length ? src[src.length - 1].ft : null) : at(e.getTime(), src); return a == null || b == null ? null : (b - a) * 12; };
      const mv = [0, 1, 2, 3, 4, 5, 6].map((i) => moved(i, L)), ev = mv.map((v, i) => (v == null && est.length ? moved(i, LE) : null)), nv = mv.map((v, i) => (v == null && ev[i] == null ? moved(i, N) : null)); // ev: worked out from the sketched part; // nv: the second lake, for days this one missed
      const maxR = Math.max(0.5, ...d.rain.map((r) => r.inches), ...mv.concat(nv, ev).map((v) => v || 0)) * 1.25, maxD = Math.max(0, ...mv.concat(nv, ev).map((v) => -(v || 0))), rainH = H * 0.25 * maxR / (maxR + maxD); // rises and falls share the height, so a falling week's bars stay clear of the lines below
      let cols = '';
      for (let i = 0; i < 7; i++) {
        const day = new Date(t0 + i * 86400000 + 43200000), key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`, x = pad + colW * i, r = rainBy[key];
        cols += `${i % 2 ? `<rect x="${x}" y="${pad}" width="${colW}" height="${H - pad * 2}" fill="var(--ink)" opacity=".035"/>` : ''}<text x="${x + colW / 2}" y="${H - 14}" text-anchor="middle" font-size="24" fill="var(--mut)">${dayName(day)}</text>`;
        const bh = r > 0 ? Math.max(3, r / maxR * rainH) : 0, base = pad + rainH; // rain bars stand on a zero line and grow upward
        // rain on the left, the lake's rise or fall on the right, to the same scale
        const own = mv[i] != null || ev[i] != null, m = mv[i] ?? ev[i] ?? nv[i], mc = own ? 'var(--acc)' : 'var(--near)', w = colW * 0.36, xr = x + colW * 0.27, xl = x + colW * 0.73, mh = m == null ? 0 : Math.max(2, Math.abs(m) / maxR * rainH), shown = m == null ? null : Math.abs(m) < 0.05 ? '0' : sign(m);
        if (r > 0) cols += `<rect x="${xr - w / 2}" y="${base - bh}" width="${w}" height="${bh}" fill="var(--acc2)"/>`;
        if (m != null) cols += `<rect x="${xl - w / 2}" y="${m >= 0 ? base - mh : base}" width="${w}" height="${mh}" fill="${mc}"${ev[i] == null ? '' : ' fill-opacity=".25" stroke="var(--acc)" stroke-width="2" stroke-dasharray="5 4"'}/><text x="${xl}" y="${(m >= 0 ? base - mh : base) - 9}" text-anchor="middle" font-size="22" fill="${mc}">${ev[i] == null ? shown : '~' + shown.replace('+', '')}</text>`;
        if (r != null) cols += `<text x="${xr}" y="${base - bh - 9}" text-anchor="middle" font-size="22" fill="${r > 0 ? 'var(--acc2)' : 'var(--mut)'}">${r > 0 ? r.toFixed(r < 1 ? 2 : 1) : '0'}</text>`;
      }
      cols += `<path d="M${pad} ${pad + rainH}H${W - pad}" stroke="var(--mut)" stroke-width="2"/>`;
      let grid = ''; { const a = base + lo / 12, b = base + hi / 12, stp = [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5].find((x) => (b - a) / x <= 4) || 10; for (let k = Math.ceil(a / stp); k * stp <= b; k++) { const y = Y(inch(k * stp)); grid += `<path d="M${pad} ${y}H${W - pad}" stroke="var(--line)"/><text x="${pad - 8}" y="${y + 8}" text-anchor="end" font-size="21" fill="var(--acc)">${(k * stp).toFixed(stp < 0.1 ? 2 : 1)}</text>${N7.length ? `<text x="${W - pad + 8}" y="${y + 8}" font-size="21" fill="var(--near)">${(k * stp - wOff).toFixed(meet || stp < 0.1 ? 2 : nDp)}</text>` : ''}`; } }
      const path = (src) => src.map((p, i) => (i && Date.parse(p.t) - Date.parse(src[i - 1].t) < 12 * 3600000 ? 'L' : 'M') + X(Date.parse(p.t)).toFixed(1) + ' ' + Y(inch(p.ft)).toFixed(1)).join('');
      const line = path(W7), nLine = M7.length ? `<path d="${path(M7)}" fill="none" stroke="var(--near)" stroke-width="4" stroke-linejoin="round"/>${M7.map((p, i) => (i && Date.parse(p.t) - Date.parse(M7[i - 1].t) >= 12 * 3600000 ? `<path d="M${X(Date.parse(M7[i - 1].t)).toFixed(1)} ${Y(inch(M7[i - 1].ft)).toFixed(1)}L${X(Date.parse(p.t)).toFixed(1)} ${Y(inch(p.ft)).toFixed(1)}" stroke="var(--near)" stroke-width="4" stroke-dasharray="4 9"/>` : '')).join('')}` : '';
      // how far each has moved since they met, at the end of its line: the higher one's above it, the lower one's below
      let ends = ''; if (meet && W7.length) { const a = W7[W7.length - 1], b = M7[M7.length - 1], up = a.ft >= b.ft, tag = (q, above, col) => `<text x="${Math.min(W - pad - 4, X(Date.parse(q.t)) + 4)}" y="${Y(inch(q.ft)) + (above ? -12 : 27)}" text-anchor="end" font-size="22" font-weight="600" fill="${col}">${sign((q.ft - meet[1].ft) * 12)} in</text>`; ends = tag(a, up, 'var(--acc)') + tag(b, !up, 'var(--near)'); }
      return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%" role="img" aria-label="Rain for each of the last seven days above the lake level for the same days, both in inches">${cols}${grid}${nLine}${est.map((q) => q.filter((p) => Date.parse(p.t) >= t0)).filter((q) => q.length > 1).map((q) => `<path d="${path(q)}" fill="none" stroke="var(--acc)" stroke-width="4" stroke-dasharray="4 9"/>`).join('')}<path d="${line}" fill="none" stroke="var(--acc)" stroke-width="5" stroke-linejoin="round"/>${ends}</svg>`;
    };
    // Where the lake is now (the line across) against its average for the last year, 6 months and 30 days. The 12-month average
    // runs all the way across, each period has its own average marked on its range, and the number is now against that average.
    const gauge = (W, H) => {
      const spans = [['1yr', rg.d365], ['6mo', rg.d180], ['30d', rg.d30]].filter((s) => s[1] && s[1].avg != null).map(([name, s]) => ({ name, ...s, v: (last.ft - s.avg) * 12 })); // oldest on the left, like a timeline
      if (!spans.length) return '';
      const fs = 27, top = fs + 12, bot = H - 34, gLo = Math.min(last.ft, ...spans.map((s) => s.lo)), gHi = Math.max(last.ft, ...spans.map((s) => s.hi));
      const Y = (ft) => bot - (ft - gLo) / (gHi - gLo || 0.1) * (bot - top), x0 = 48, colW = (W - x0) / spans.length, w = 34, yn = Y(last.ft), ya = Y(base);
      let g = '';
      spans.forEach((s, i) => { const x = x0 + colW * (i + 0.5);
        g += `<rect x="${x - w / 2}" y="${Y(s.hi)}" width="${w}" height="${Math.max(2, Y(s.lo) - Y(s.hi))}" fill="var(--bar)"/>`; });
      if (rg.avg != null) g += `<path d="M${x0} ${ya}H${W}" stroke="var(--mut)" stroke-width="2" stroke-dasharray="3 6"/>`;
      spans.forEach((s, i) => { const x = x0 + colW * (i + 0.5), y = Y(s.avg);
        g += `<rect x="${x - w / 6}" y="${Math.min(y, yn)}" width="${w / 3}" height="${Math.abs(y - yn)}" fill="var(--acc)"/><path d="M${x - w * 0.8} ${y}h${w * 1.6}" stroke="var(--ink)" stroke-width="5"/>
          <text x="${x}" y="${fs - 3}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="var(--ink)">${sign(s.v)}</text><text x="${x}" y="${H - 6}" text-anchor="middle" font-size="24" fill="var(--mut)">${s.name}</text>`; });
      g += `<path d="M${x0} ${yn}H${W}" stroke="var(--acc)" stroke-width="5"/>`;
      { // name the two lines in the gutter, kept apart when the lake is close to its average
        const mid = (yn + ya) / 2, gap = Math.max(24, Math.abs(yn - ya)) / 2, d = yn <= ya ? -1 : 1, tag = (y, txt, col) => `<text x="0" y="${Math.max(top + 6, Math.min(bot, y)) + 7}" font-size="21" fill="${col}">${txt}</text>`;
        g += tag(mid + d * gap, quiet ? 'last' : 'now', 'var(--acc)') + (rg.avg != null ? tag(mid - d * gap, 'avg', 'var(--mut)') : ''); }
      return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%" role="img" aria-label="Inches above or below the average: ${spans.map((s) => `${s.name} ${sign(s.v)}`).join(', ')}">${g}</svg>`;
    };
    const rel = `${sign(inch(last.ft))} in vs ${baseName}`, note = rg.historyDays && rg.historyDays < 330 ? `1yr covers ${rg.historyDays} days so far` : '';
    // The year: each day's low to high as a band, its average as a line, inches against the 12-month average
    const Yr = (S.lakeyear && S.lakeyear.days) || [];
    // How much higher this lake stands than the second one, day by day over the year, for the days both reported
    const nearBy = new Map(((d.near && S.lakeyear && S.lakeyear.near) || []).map((x) => [x.date, x.avg])), both = Yr.filter((x) => nearBy.has(x.date)).map((x) => ({ date: x.date, t: Date.parse(x.date + 'T12:00'), v: x.avg - nearBy.get(x.date) }));
    const diff = (W, H) => {
      const L = 44, R1 = 16, T = 34, B = 34, end = both[both.length - 1], vs = both.map((x) => x.v), lo = Math.min(...vs, apart ?? end.v), hi = Math.max(...vs, apart ?? end.v), pad = Math.max(0.05, (hi - lo) * 0.08), a = lo - pad, b = hi + pad;
      const X = (t) => L + (t - both[0].t) / (end.t - both[0].t) * (W - L - R1), Y = (v) => T + (b - v) / (b - a) * (H - T - B), num = (v, dp = 1) => v.toFixed(dp).replace('-', '−');
      const stp = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10].find((x) => (b - a) / x <= 6) || 20, dp = stp === 0.25 || stp === 0.05 ? 2 : 1, every = W < 500 ? 3 : 1;
      let g = '';
      for (let k = Math.ceil(a / stp); k * stp <= b; k++) g += `<path d="M${L} ${Y(k * stp)}H${W - R1}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(k * stp) + 7}" text-anchor="end" font-size="20" fill="var(--ink)">${num(k * stp, dp)}</text>`;
      for (let m = 0; m < 13; m += every) { const dt = new Date(); dt.setDate(1); dt.setHours(12, 0, 0, 0); dt.setMonth(dt.getMonth() - m); const x = X(dt.getTime()); if (x < L) continue; g += `<path d="M${x} ${T}V${H - B}" stroke="var(--line)"/>${x > W - 44 ? '' : `<text x="${x + 5}" y="${H - 9}" font-size="20" fill="var(--mut)">${dt.toLocaleDateString('en-US', { month: 'short' })}</text>`}`; }
      const seg = (p, q) => `M${X(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}L${X(q.t).toFixed(1)} ${Y(q.v).toFixed(1)}`;
      for (let i = 1; i < both.length; i++) { const n = (both[i].t - both[i - 1].t) / 86400000; if (n >= 2.5 && n <= 14.5) g += `<path d="${seg(both[i - 1], both[i])}" stroke="var(--ink)" stroke-width="3" stroke-dasharray="3 7"/>`; }
      g += `<path d="${both.map((x, i) => (i && x.t - both[i - 1].t < 2.5 * 86400000 ? 'L' : 'M') + X(x.t).toFixed(1) + ' ' + Y(x.v).toFixed(1)).join('')}" fill="none" stroke="var(--ink)" stroke-width="3.5" stroke-linejoin="round"/>`;
      const v = apart ?? end.v; g += `<circle cx="${X(end.t)}" cy="${Y(v)}" r="7" fill="var(--ink)" stroke="#000" stroke-width="2"/><text x="${W - 4}" y="${Y(v) + (v >= both[Math.max(0, both.length - 6)].v ? -14 : 32)}" text-anchor="end" font-size="24" font-weight="600" fill="var(--ink)">${num(v)}</text>`;
      return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;flex:1;min-height:0" role="img" aria-label="How many feet higher the lake stood than the second lake, over the last year">${g}</svg>
        <div style="font-size:21px">${esc(d.name)} ${apart == null ? 'was' : 'is'} ${Math.abs(v).toFixed(1)} ft ${v >= 0 ? 'higher' : 'lower'}${apart == null ? ' on ' + new Date(end.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ' now'}</div>`;
    };
    const two = both.length > 30;
    let year = `<div class="err">${S.lakeyear ? 'No year of readings in the gauge archive' : 'Loading the year…'}</div>`;
    if (Yr.length > 30) {
      const s0 = Date.now() - 365 * 86400000, Ny = d.near && S.lakeyear.near ? S.lakeyear.near.filter((x) => Date.parse(x.date + 'T12:00') >= s0).map((x) => ({ date: x.date, ft: x.avg + nOff })) : [];
      // a second lake adds its own scale on the right
      const W = 1420, H = 380, L0 = 64, nW = Ny.length ? 62 : 0, R0 = 86 + nW, T0 = 46, B0 = 40, X = (dt) => L0 + (Date.parse(dt + 'T12:00') - s0) / (365 * 86400000) * (W - L0 - R0);
      const vs = Yr.flatMap((x) => [inch(x.lo), inch(x.hi)]).concat(Ny.map((x) => inch(x.ft))), lo2 = Math.min(...vs) - 1, hi2 = Math.max(...vs) + 1, Y = (v) => T0 + (hi2 - v) / (hi2 - lo2) * (H - T0 - B0);
      let g = '';
// the left axis is the gauge's own level; the average is a dashed line wherever it falls
      const ftLo = base + lo2 / 12, ftHi = base + hi2 / 12, stp = [0.1, 0.25, 0.5, 1, 2, 5, 10].find((x) => (ftHi - ftLo) / x <= 6) || 20, fdp = stp < 0.5 && stp !== 0.1 ? 2 : 1;
      for (let k = Math.ceil(ftLo / stp); k * stp <= ftHi; k++) { const v = inch(k * stp); g += `<path d="M${L0} ${Y(v)}H${W - R0}" stroke="var(--line)"/><text x="${L0 - 10}" y="${Y(v) + 7}" text-anchor="end" font-size="22" fill="var(--acc)">${(k * stp).toFixed(fdp)}</text>${nW ? `<text x="${W - R0 + 16}" y="${Y(v) + 7}" font-size="22" fill="var(--near)">${(k * stp - nOff).toFixed(Math.max(fdp, nDp))}</text>` : ''}`; }
      const avgLine = rg.avg == null ? '' : `<path d="M${L0} ${Y(0)}H${W - R0}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="8 7" opacity=".6"/><text x="${L0 + 8}" y="${Y(0) - 9}" font-size="21" fill="var(--ink)" stroke="#121923" stroke-width="6" paint-order="stroke">average ${rg.avg.toFixed(2)}</text>`;
      for (let m = 0; m < 13; m++) { const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() - m); const key = dt.toLocaleDateString('en-CA'), x = X(key); if (x < L0) continue; g += `<path d="M${x} ${T0}V${H - B0}" stroke="var(--line)"/><text x="${x + 6}" y="${H - 12}" font-size="20" fill="var(--mut)">${dt.toLocaleDateString('en-US', { month: 'short' })}</text>`; }
      // rain, a bar for each week, against the right-hand axis, behind the lake line
      const wk = []; for (const x of Yr.concat(S.lakeyear.rainAfter || [])) { const t = Date.parse(x.date + 'T12:00'), k = Math.floor((t - s0) / (7 * 86400000)); if (!wk[k]) wk[k] = { k, in: 0 }; wk[k].in += x.rain || 0; }
      const pxIn = (H - T0 - B0) / (hi2 - lo2), rTop = Math.max(2, ...wk.filter(Boolean).map((w) => w.in)), Yrn = (v) => H - B0 - v * pxIn /* an inch of rain is as tall as an inch of lake */, bwk = 7 / 365 * (W - L0 - R0);
      g += wk.filter(Boolean).map((w) => (w.in > 0 ? `<rect x="${(L0 + w.k * bwk + bwk * 0.15).toFixed(1)}" y="${Yrn(w.in).toFixed(1)}" width="${Math.max(3, Math.min(bwk * 0.7, W - R0 - (L0 + w.k * bwk + bwk * 0.15))).toFixed(1)}" height="${(H - B0 - Yrn(w.in)).toFixed(1)}" fill="var(--acc2)" opacity=".75"/>` : '')).join('');
      const rainMarks = (pxIn < 10 ? [0, 4, 8] : [0, 2, 4, 6]).filter((v) => v <= rTop + (pxIn < 10 ? 2 : 1));
      g += rainMarks.map((v) => `<text x="${W - R0 + nW + 10}" y="${Yrn(v) + 7}" font-size="20" fill="var(--acc2)">${v} in</text>`).join('');
      g += avgLine;
      g += `<polygon points="${Yr.map((x) => `${X(x.date).toFixed(1)},${Y(inch(x.hi)).toFixed(1)}`).join(' ')} ${Yr.slice().reverse().map((x) => `${X(x.date).toFixed(1)},${Y(inch(x.lo)).toFixed(1)}`).join(' ')}" fill="var(--acc)" opacity=".22"/>`;
      if (Ny.length) g += `<path d="${Ny.map((x, i) => (i && Date.parse(x.date) - Date.parse(Ny[i - 1].date) < 3 * 86400000 ? 'L' : 'M') + X(x.date).toFixed(1) + ' ' + Y(inch(x.ft)).toFixed(1)).join('')}" fill="none" stroke="var(--near)" stroke-width="3" stroke-linejoin="round"/>`;
      // days it missed, up to two weeks, are bridged with dots, so a hole doesn't read as a break in the lake
      for (let i = 1; i < Ny.length; i++) { const n = (Date.parse(Ny[i].date) - Date.parse(Ny[i - 1].date)) / 86400000; if (n >= 3 && n <= 14) g += `<path d="${[Ny[i - 1], Ny[i]].map((x, j) => (j ? 'L' : 'M') + X(x.date).toFixed(1) + ' ' + Y(inch(x.ft)).toFixed(1)).join('')}" fill="none" stroke="var(--near)" stroke-width="3" stroke-dasharray="3 7"/>`; }
      g += `<path d="${Yr.map((x, i) => (i ? 'L' : 'M') + X(x.date).toFixed(1) + ' ' + Y(inch(x.avg)).toFixed(1)).join('')}" fill="none" stroke="var(--acc)" stroke-width="3.5" stroke-linejoin="round"/>`;
      const hiD = Yr.reduce((a, b) => (b.hi > a.hi ? b : a)), loD = Yr.reduce((a, b) => (b.lo < a.lo ? b : a)), md2 = (s) => new Date(s + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
// the high and low are named along the top, clear of the rain, each with a thin line down to its day
      const tags = [[loD.date, inch(loD.lo), `Low ${loD.lo.toFixed(2)} · ${md2(loD.date)}`], [hiD.date, inch(hiD.hi), `High ${hiD.hi.toFixed(2)} · ${md2(hiD.date)}`]].map(([dt, v, txt]) => ({ x: X(dt), y: Y(v), txt, w: txt.length * 8.4 })).sort((a, b) => a.x - b.x);
      for (const t of tags) t.c = Math.max(L0 + t.w / 2, Math.min(W - R0 - t.w / 2, t.x));
      { const [a, b] = tags, gap = (a.w + b.w) / 2 + 24; if (b.c - a.c < gap) { a.c = b.c - gap; if (a.c < L0 + a.w / 2) { a.c = L0 + a.w / 2; b.c = a.c + gap; } } }
      g += tags.map((t) => `<path d="M${Math.max(t.c - t.w / 2 + 6, Math.min(t.c + t.w / 2 - 6, t.x))} 30L${t.x} ${T0 - 4}V${t.y}" fill="none" stroke="var(--ink)" stroke-width="1.5" opacity=".6"/><circle cx="${t.x}" cy="${t.y}" r="7" fill="var(--ink)" stroke="#000" stroke-width="2"/><text x="${t.c}" y="22" text-anchor="middle" font-size="21" font-weight="600" fill="var(--ink)">${t.txt}</text>`).join('');
      const nx = X(Yr[Yr.length - 1].date), ny = Y(inch(last.ft)), low = ny > Yrn(rTop) - 40, tx = nx + 14 + nW; // the level now, beside its dot; above it when the rain scale is in the way
      const two = Ny.length && nLast, say = (x, y, anchor, head, v, col) => `<text x="${x}" y="${y - 2}" text-anchor="${anchor}" font-size="18" fill="${col}">${head}<tspan x="${x}" dy="23" font-size="25" font-weight="600">${v.toFixed(2)}</tspan></text>`, head = quiet ? md2(Yr[Yr.length - 1].date) : 'now';
      if (two) { // both lakes' levels now, each beside its own line, with how far apart they are between them; moved apart when the lines end close together
        const y2 = Y(inch(nLast.ft)), up = ny <= y2, sep = apart == null ? 50 : 92, floor = Yrn(rainMarks[rainMarks.length - 1]) - 42; let a = Math.min(ny, y2), b = Math.max(ny, y2);
        if (b - a < sep) { a = (a + b - sep) / 2; b = a + sep; }
        if (b > floor) { b = floor; a = Math.min(a, b - sep); } if (a < 20) { a = 20; b = Math.max(b, a + sep); }
        const nHead = Date.now() - Date.parse(nLast.t) < 6 * 3600000 ? 'now' : md2(new Date(nLast.t).toLocaleDateString('en-CA')), mid = (a + b) / 2;
        g += `<circle cx="${X(Ny[Ny.length - 1].date)}" cy="${y2}" r="8" fill="var(--near)" stroke="#000" stroke-width="2"/>` + say(tx, up ? a : b, 'start', head, last.ft, 'var(--acc)') + say(tx, up ? b : a, 'start', nHead, nLast.ft - nOff, 'var(--near)');
        if (apart != null) g += `<text x="${tx}" y="${mid + 1}" font-size="21" font-weight="600" fill="var(--ink)">${Math.abs(apart).toFixed(1)} ft<tspan x="${tx}" dy="19" font-size="17" font-weight="400">apart</tspan></text>`;
      }
      g += `<circle cx="${nx}" cy="${ny}" r="9" fill="var(--acc)" stroke="#000" stroke-width="2"/>${two ? '' : say(low ? nx : tx, low ? ny - 38 : ny, low ? 'middle' : 'start', head, last.ft, 'var(--acc)')}`;
      year = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%" role="img" aria-label="Lake level over the last year">${g}</svg>`;
    }
    const since = S.lakeyear && S.lakeyear.since ? ` · since ${new Date(S.lakeyear.since + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : '';
    const rs = S.lakeyear && S.lakeyear.rainSource;
    $('m-lake').innerHTML = `<div style="position:absolute;inset:0;padding:22px 28px;display:grid;grid-template-rows:auto 400px auto 1fr;grid-template-columns:1fr 1fr;column-gap:36px;row-gap:6px">
      <div class="row between" style="grid-column:span 2"><div class="lab acc">Lake level · ${esc(d.units || 'ft')} · the last year${since}${S.lakeyear && S.lakeyear.near && d.near ? ` · <span style="color:var(--near)">${nName}, scale on the right</span>` : ''}</div>${rs ? `<div class="lab" style="color:var(--acc2)">Rain · inches per week · from ${esc(rs === 'your station' ? rs : airportName(rs))}</div>` : ''}</div>
      <div style="grid-column:span 2;min-height:0">${year}</div>
      <div class="lab" style="margin-top:14px">This week · inches · <span style="color:var(--acc2)">rain${d.rainSource && !N7.length ? ' (' + (d.rainSource === 'Your gauge' ? 'your station' : 'airport') + ')' : ''}</span> · <span class="acc">lake${N7.length ? '' : ' change'}</span>${N7.length ? ` · <span style="color:var(--near)">${nName}</span>` : ''}</div>
      ${two ? `<div class="row" style="margin-top:14px;gap:32px">${R._wb ? '<div class="lab" style="flex:1 1 0">Water balance · 30 days</div>' : ''}<div class="lab" style="flex:1 1 0;color:var(--ink)">Feet apart · the last year</div></div>` : `<div class="row between" style="margin-top:14px"><div class="lab">Water balance · last 30 days</div><div class="lab">${R._wbHead || ''}</div></div>`}
      <div style="min-height:0">${chart(680, 400, 56)}</div>
      ${two ? `<div style="min-height:0;display:flex;gap:32px">${R._wb ? `<div style="flex:1 1 0;min-width:0;display:flex;flex-direction:column">${R._wbHead ? `<div class="lab">${R._wbHead}</div>` : ''}${R._wbSlim}</div>` : ''}<div style="flex:1 1 0;min-width:0;display:flex;flex-direction:column">${R._wb ? diff(340, 320) : diff(712, 340)}</div></div></div>` : `<div style="min-height:0;display:flex;flex-direction:column">${R._wb || '<div class="mut" style="font-size:22px">Shows when a weather station is set up</div>'}</div></div>`}`;
    $('a-lake').innerHTML = `<div class="card"><div class="lab">${quiet ? 'Last read ' + when : 'Lake now'}</div><div class="num" style="font-size:72px">${last.ft.toFixed(2)} <small class="mut" style="font-size:32px">${esc(d.units)}</small></div><div class="acc">${rel}</div><div style="font-size:21px;white-space:nowrap">${quiet ? `${rainTot.toFixed(2)} in rain this week` : `${chg >= 0 ? 'Up' : 'Down'} ${Math.abs(chg).toFixed(1)} in this week · ${rainTot.toFixed(2)} in rain`}</div>${nLast ? `<div style="font-size:21px;line-height:1.25;color:var(--near)">${nSince == null ? `${nName} ${(nLast.ft - nOff).toFixed(2)} ${esc(d.units)}<br>${Math.abs(apart).toFixed(1)} ft ${apart >= 0 ? 'lower' : 'higher'} than ${esc(d.name)}` : `${nName} ${sign(nSince)} in since`}</div>` : ''}</div>
      <div class="card"><div class="lab">Inches vs average</div><div style="height:${nLast ? (nSince == null ? 168 : 195) : 230}px">${gauge(288, nLast ? (nSince == null ? 168 : 195) : 230) || '<div class="err">Range history is still building</div>'}</div><div class="mut" style="font-size:20px">${esc(note)}</div></div>${R._hard || ''}`;
  },
  // Water balance, wind rose, dew point and rain intensity for the same 30 days.
  wx2() {
    const d = S.wxhist; if (!d || !d.have) { $('s-wx2').innerHTML = '<div class="tile" style="grid-column:span 2;grid-row:span 2"><div class="lab">Water and wind</div><div class="err">No station history yet</div></div>'; return; }
    const D = d.days, n = D.length, md = (s) => { const t = new Date(s + 'T12:00'); return `${t.getMonth() + 1}/${t.getDate()}`; };
    const frame = (W, H, L, body, ticks) => `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%;flex:1;min-height:0" role="img">${ticks}${body}${D.map((x, i) => (i % 5 === 4 || i === n - 1 ? `<text x="${L + (W - L - 16) / n * (i + 0.5)}" y="${H - 6}" text-anchor="middle" font-size="18" fill="var(--mut)">${md(x.date)}</text>` : '')).join('')}</svg>`;
    // 1. water balance: rain builds upward from zero, evaporation pulls downward, and the white line is what is left
    let cr = 0, ce = 0; const hasEt = D.some((x) => x.et != null), run = D.map((x) => { cr += x.rain || 0; ce += x.et || 0; return [cr, -ce, cr - ce]; });
    const W1 = 1040, H1 = 330, L1 = 64, top = Math.max(cr, 0.5) * 1.08, bot = hasEt ? -Math.max(ce, 0.2) * 1.15 : 0, X1 = (i) => L1 + (W1 - L1 - 16) / n * (i + 0.5), Y1 = (v) => 16 + (top - v) / (top - bot) * (H1 - 50);
    const pathOf = (k) => run.map((r, i) => (i ? 'L' : 'M') + X1(i).toFixed(1) + ' ' + Y1(r[k]).toFixed(1)).join('');
    const fillOf = (k, c) => `<path d="${pathOf(k)}L${X1(n - 1).toFixed(1)} ${Y1(0)}L${X1(0).toFixed(1)} ${Y1(0)}Z" fill="${c}" opacity=".14"/>`;
    const between = fillOf(0, 'var(--acc2)') + (hasEt ? fillOf(1, 'var(--acc)') : '');
    const t1 = (hasEt ? [bot, 0, top / 2, top] : [0, top / 2, top]).map((v) => `<path d="M${L1} ${Y1(v)}H${W1 - 16}" stroke="${v === 0 && hasEt ? 'var(--mut)' : 'var(--line)'}"/><text x="${L1 - 8}" y="${Y1(v) + 6}" text-anchor="end" font-size="18" fill="var(--mut)">${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}</text>`).join('');
    const net = cr - ce, water = `<div class="tile"><div class="row between"><div class="lab">Water balance · inches, running total</div><div class="num ${net >= 0 ? 'good' : 'bad'}" style="font-size:34px">${hasEt ? `Net ${net >= 0 ? '+' : '−'}${Math.abs(net).toFixed(1)} in` : ''}</div></div>
      ${frame(W1, H1, L1, `${between}<path d="${pathOf(0)}" fill="none" stroke="var(--acc2)" stroke-width="4"/>${hasEt ? `<path d="${pathOf(1)}" fill="none" stroke="var(--acc)" stroke-width="4"/><path d="${pathOf(2)}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-dasharray="7 6"/>` : ''}`, t1)}
      <div class="row" style="font-size:21px;gap:24px"><span style="color:var(--acc2)">Rain in ${cr.toFixed(2)}</span>${hasEt ? `<span class="acc">Evaporation out −${ce.toFixed(2)}</span><span>Dashed line is the net</span>` : '<span class="mut">This station is not reporting evaporation, which needs the solar sensor</span>'}</div></div>`;
    // 2. wind rose
    const bins = new Array(16).fill(0); D.forEach((x) => (x.dirs || []).forEach((v, k) => { bins[k] += v || 0; }));
    const bMax = Math.max(1, ...bins), names = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'], lead = bins.indexOf(Math.max(...bins));
    const wedge = (k, r) => { const a0 = (k * 22.5 - 9) * Math.PI / 180, a1 = (k * 22.5 + 9) * Math.PI / 180, p = (a, rr) => `${(190 + rr * Math.sin(a)).toFixed(1)} ${(190 - rr * Math.cos(a)).toFixed(1)}`; return `M${p(a0, 12)}L${p(a0, r)}A${r} ${r} 0 0 1 ${p(a1, r)}L${p(a1, 12)}Z`; };
    const rose = `<div class="tile"><div class="row between"><div class="lab">Where the wind came from</div><div class="num" style="font-size:34px">${bMax > 1 ? 'Mostly ' + names[lead] : ''}</div></div><svg viewBox="0 0 380 380" style="flex:1;min-height:0;width:100%" role="img" aria-label="Wind rose for the last 30 days"><g fill="none" stroke="var(--line)"><circle cx="190" cy="190" r="50"/><circle cx="190" cy="190" r="100"/><circle cx="190" cy="190" r="150"/></g>${bins.map((v, k) => (v > 0 ? `<path d="${wedge(k, 12 + v / bMax * 138)}" fill="var(--acc)" opacity="${k === lead ? 1 : 0.6}"/>` : '')).join('')}<g font-size="22" fill="var(--mut)" text-anchor="middle"><text x="190" y="24">N</text><text x="368" y="198">E</text><text x="190" y="374">S</text><text x="12" y="198">W</text></g></svg></div>`;
    // 3. dew point
    const dv = D.flatMap((x) => [x.dewHi, x.dewLo]).filter((v) => v != null), dLo = Math.min(...dv, 40) - 3, dHi = Math.max(...dv, 60) + 3, Yd = (v) => H1 - 34 - (v - dLo) / (dHi - dLo) * (H1 - 50);
    const lines = [[60, 'sticky above 60'], [70, 'oppressive above 70']].filter((l) => l[0] < dHi && l[0] > dLo).map((l) => `<path d="M${L1} ${Yd(l[0])}H${W1 - 16}" stroke="var(--bad)" stroke-dasharray="3 7"/><text x="${W1 - 20}" y="${Yd(l[0]) - 6}" text-anchor="end" font-size="18" fill="var(--bad)">${l[1]}</text>`).join('');
    const td = [dLo, dHi].map((v) => `<text x="${L1 - 8}" y="${Yd(v) + 6}" text-anchor="end" font-size="18" fill="var(--mut)">${Math.round(v)}°</text>`).join('');
    const dew = `<div class="tile"><div class="lab">Dew point · how muggy it felt · daily range</div>${dv.length ? frame(W1, H1, L1, lines + D.map((x, i) => (x.dewHi == null ? '' : `<rect x="${X1(i) - 9}" y="${Yd(x.dewHi)}" width="18" height="${Math.max(3, Yd(x.dewLo) - Yd(x.dewHi))}" rx="5" fill="var(--acc2)"/>`)).join(''), td) : '<div class="err">No dew point history yet</div>'}</div>`;
    // 4. rain intensity
    const W4 = 690, rv = D.map((x) => x.rate || 0), rMax = Math.max(0.5, ...rv), X4 = (i) => 56 + (W4 - 72) / n * (i + 0.5), Y4 = (v) => H1 - 34 - v / rMax * (H1 - 60), hardest = D[rv.indexOf(Math.max(...rv))];
    const t4 = [0, rMax].map((v) => `<path d="M56 ${Y4(v)}H${W4 - 16}" stroke="var(--line)"/><text x="48" y="${Y4(v) + 6}" text-anchor="end" font-size="18" fill="var(--mut)">${v.toFixed(1)}</text>`).join('');
    const inten = `<div class="tile"><div class="row between"><div class="lab">Hardest rain · peak inches per hour</div><div class="num" style="font-size:34px">${Math.max(...rv) > 0 ? Math.max(...rv).toFixed(2) + ' on ' + md(hardest.date) : 'No rain'}</div></div>${frame(W4, H1, 56, rv.map((v, i) => (v > 0 ? `<rect x="${X4(i) - 7}" y="${Y4(v)}" width="14" height="${Math.max(2, Y4(0) - Y4(v))}" fill="var(--acc2)"/>` : '')).join(''), t4)}</div>`;
    // Water balance and hardest rain now live on the Water page
    R._wbHead = hasEt ? `<span class="${net >= 0 ? 'good' : 'bad'}">Net ${net >= 0 ? '+' : '−'}${Math.abs(net).toFixed(1)} in</span>` : '';
    // the lake's own change over the same days, in inches, from its daily averages
    const LY = new Map(((S.lakeyear && S.lakeyear.days) || []).map((x) => [x.date, x.avg])), prev = (dt) => new Date(Date.parse(dt + 'T12:00') - 86400000).toLocaleDateString('en-CA');
    const lk0 = LY.get(prev(D[0].date)) ?? LY.get(D[0].date), lakeRun = lk0 == null ? null : D.map((x) => (LY.has(x.date) ? (LY.get(x.date) - lk0) * 12 : null));
    const lkVals = (lakeRun || []).filter((v) => v != null), lkNet = lkVals.length ? lkVals[lkVals.length - 1] : null;
    const lkAt = lkNet == null ? n - 1 : lakeRun.lastIndexOf(lkNet), netAt = run[lkAt][2], thru = lkAt < n - 2 ? ` by ${md(D[lkAt].date)}` : ''; // a gauge that stopped is compared with the rain up to then
    R._wbHead = lkNet != null && hasEt ? `<span style="color:#4fd1c5">Lake ${lkNet >= 0 ? '+' : '−'}${Math.abs(lkNet).toFixed(1)} in</span> · <span class="${net >= 0 ? 'good' : 'bad'}">Net ${net >= 0 ? '+' : '−'}${Math.abs(net).toFixed(1)} in</span>` : R._wbHead;
    { const top = Math.max(cr, ...lkVals, 0.5) * 1.08, bot = Math.min(hasEt ? -Math.max(ce, 0.2) * 1.15 : 0, ...lkVals.map((v) => v * 1.08));
      const balance = (W, H) => { const L = 56, X = (i) => L + (W - L - 12) / n * (i + 0.5), Yb = (v) => 16 + (top - v) / (top - bot) * (H - 56);
      const p = (k) => run.map((r, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Yb(r[k]).toFixed(1)).join(''), f = (k, c) => `<path d="${p(k)}L${X(n - 1)} ${Yb(0)}L${X(0)} ${Yb(0)}Z" fill="${c}" opacity=".14"/>`;
      const tk = (hasEt ? [bot, 0, top] : [0, top]).map((v) => `<path d="M${L} ${Yb(v)}H${W - 12}" stroke="${v === 0 ? 'var(--mut)' : 'var(--line)'}"/><text x="${L - 8}" y="${Yb(v) + 7}" text-anchor="end" font-size="20" fill="var(--mut)">${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}</text>`).join('');
      const lab = D.map((x, i) => (i % (W < 500 ? 14 : 7) === 6 ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" font-size="20" fill="var(--mut)">${md(x.date)}</text>` : '')).join('');
      const wk = D.slice(-7).reduce((a, x) => a + (x.rain || 0), 0);
      return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;flex:1;min-height:0">${tk}${f(0, 'var(--acc2)')}${hasEt ? f(1, 'var(--acc)') : ''}<path d="${p(0)}" fill="none" stroke="var(--acc2)" stroke-width="4"/>${hasEt ? `<path d="${p(1)}" fill="none" stroke="var(--acc)" stroke-width="4"/><path d="${p(2)}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-dasharray="7 6"/>` : ''}${lakeRun ? `<path d="${lakeRun.map((v, i) => (v == null ? '' : (i && lakeRun[i - 1] != null ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Yb(v).toFixed(1))).join('')}" fill="none" stroke="#4fd1c5" stroke-width="5"/>` : ''}${lab}</svg>
        <div class="row" style="font-size:21px;gap:20px"><span style="color:var(--acc2)">Rain in ${cr.toFixed(2)}</span>${hasEt ? `<span class="acc">Evaporation −${ce.toFixed(2)}</span>` : ''}<span>Last 7 days ${wk.toFixed(2)} in</span></div>${lkNet != null && hasEt ? `<div style="font-size:21px"><span style="color:#4fd1c5">Lake ${lkNet >= 0 ? 'rose' : 'fell'} ${Math.abs(lkNet).toFixed(1)} in${thru}</span> · ${Math.abs(lkNet - netAt) < 0.5 ? 'about what rain minus evaporation explains' : `${Math.abs(lkNet - netAt).toFixed(1)} in ${lkNet > netAt ? 'more than rain minus evaporation (runoff in)' : 'less than rain minus evaporation (outflow, seepage)'}`}</div>` : ''}`; };
      R._wb = balance(680, 400); R._wbSlim = balance(340, 210); } // the slim one shares its place with a second lake
    { const W = 288, H = 70, X = (i) => (W / n) * (i + 0.5), Y = (v) => H - 4 - v / rMax * (H - 12);
      R._hard = `<div class="card"><div class="lab">Hardest rain · 30 days</div><div class="num" style="font-size:40px">${Math.max(...rv) > 0 ? Math.max(...rv).toFixed(2) + ' <small class="mut" style="font-size:22px">in/hr on ' + md(hardest.date) + '</small>' : 'No rain'}</div><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:${H}px">${rv.map((v, i) => (v > 0 ? `<rect x="${X(i) - 3.5}" y="${Y(v)}" width="7" height="${Math.max(2, Y(0) - Y(v))}" fill="var(--acc2)"/>` : '')).join('')}<path d="M0 ${H - 4}H${W}" stroke="var(--line)"/></svg></div>`; }
    // 1. today's wind, hour by hour, with yesterday ghosted ahead of now (like the Today page)
    const P = (d.today && d.today.pts) || [], m0 = new Date(); m0.setHours(0, 0, 0, 0);
    const t0 = m0.getTime(), nowT = Date.now(), Yp = ((d.yesterday && d.yesterday.pts) || []).map((q) => ({ ...q, t: q.t + 86400000 })).filter((q) => q.t > nowT && q.t <= t0 + 86400000);
    const WT = 1040, HT = 330, LT = 56, XT = (t) => LT + (t - t0) / 86400000 * (WT - LT - 16), all = P.concat(Yp), wMax = Math.max(10, ...all.map((q) => q.gust || 0)) * 1.1, YT = (v) => 16 + (wMax - v) / wMax * (HT - 50);
    const ln = (src) => { let s = '', pen = false; for (const q of src) { if (q.wind == null) { pen = false; continue; } s += (pen ? 'L' : 'M') + XT(q.t).toFixed(1) + ' ' + YT(q.wind).toFixed(1); pen = true; } return s; };
    const dots = (src) => src.map((q) => (q.gust == null ? '' : `<circle cx="${XT(q.t).toFixed(1)}" cy="${YT(q.gust).toFixed(1)}" r="3.5" fill="var(--acc)" opacity=".75"/>`)).join('');
    let gT = [0, Math.round(wMax / 2), Math.round(wMax)].map((v) => `<path d="M${LT} ${YT(v)}H${WT - 16}" stroke="var(--line)"/><text x="${LT - 8}" y="${YT(v) + 7}" text-anchor="end" font-size="18" fill="var(--mut)">${v}</text>`).join('');
    for (let h = 0; h <= 24; h += 3) gT += `<text x="${XT(t0 + h * 3600000)}" y="${HT - 6}" text-anchor="middle" font-size="18" fill="var(--mut)">${h === 0 || h === 24 ? '12a' : h === 12 ? 'noon' : h < 12 ? h + 'a' : h - 12 + 'p'}</text>`;
    gT += `<path d="${ln(P)}" fill="none" stroke="var(--acc)" stroke-width="4"/>${dots(P)}<g opacity=".35"><path d="${ln(Yp)}" fill="none" stroke="var(--acc)" stroke-width="4"/>${dots(Yp)}</g><path d="M${XT(nowT)} 10V${HT - 30}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="4 6"/>`;
    const gToday = P.map((q) => q.gust).filter((v) => v != null), wNow = P.length ? P[P.length - 1] : null;
    const todayT = `<div class="tile"><div class="row between"><div><div class="num" style="font-size:40px;line-height:1">Today</div><div class="mut" style="font-size:21px">mph · line is average, dots are gusts</div></div><div class="num" style="font-size:34px">${gToday.length ? 'Gust ' + Math.round(Math.max(...gToday)) + ' mph' : ''}</div></div>${frame(WT, HT, LT, gT, '').replace(/<text[^>]*>\d+\/\d+<\/text>/g, '')}</div>`;
    // 2. the month of wind, moved here from the Month page
    const gm = Math.max(10, ...D.map((x) => x.gust || 0), ...D.map((x) => x.windAvg || 0)) * 1.1, Ym = (v) => 16 + (gm - v) / gm * (H1 - 50);
    const tm = [0, Math.round(gm / 2), Math.round(gm)].map((v) => `<path d="M${L1} ${Ym(v)}H${W1 - 16}" stroke="var(--line)"/><text x="${L1 - 8}" y="${Ym(v) + 7}" text-anchor="end" font-size="18" fill="var(--mut)">${v}</text>`).join('');
    const bw = (W1 - L1 - 16) / n;
    const monthT = `<div class="tile"><div class="row between"><div><div class="num" style="font-size:40px;line-height:1">Last 30 days</div><div class="mut" style="font-size:21px">mph · bar is peak average, mark is peak gust</div></div><div class="num" style="font-size:34px">${(() => { const g2 = D.filter((x) => x.gust != null).sort((a, b) => b.gust - a.gust)[0]; return g2 ? 'Gust ' + Math.round(g2.gust) + ' mph on ' + md(g2.date) : ''; })()}</div></div>${frame(W1, H1, L1, D.map((x, i) => (x.windAvg == null ? '' : `<rect x="${X1(i) - bw * 0.3}" y="${Ym(x.windAvg)}" width="${bw * 0.6}" height="${Math.max(2, Ym(0) - Ym(x.windAvg))}" fill="var(--acc)" opacity=".55"/>`) + (x.gust == null ? '' : `<path d="M${X1(i) - bw * 0.36} ${Ym(x.gust)}h${bw * 0.72}" stroke="var(--acc)" stroke-width="4"/>`)).join(''), tm)}</div>`;
    $('s-wx2').innerHTML = todayT + rose.replace('<div class="tile">', '<div class="tile" style="grid-row:span 2">').replace('Where the wind came from', 'Where the wind came from · last 30 days') + monthT;
    if (S.lake || !CFG.hasLake) R.lake();
  },
  // Today, hour by hour.
  today() {
    const d = S.wxhist, P = d && d.today && d.today.pts || [];
    if (P.length < 2) { $('s-today').innerHTML = `<div class="tile grow"><div class="lab">Today at your station</div><div class="err">${!d || d.error ? 'Loading…' : 'Collecting readings. This fills in as the day goes on.'}</div></div>`; return; }
    const W = 1780, L = 90, Rm = 30, m0 = new Date(); m0.setHours(0, 0, 0, 0); const t0 = m0.getTime(), X = (t) => L + (t - t0) / 86400000 * (W - L - Rm), last = P[P.length - 1];
    // Yesterday's readings fill the part of the day that has not happened yet, slid forward 24 hours, so the chart always holds the trailing 24 hours and today wipes over it from the left.
    const nowT = Date.now(), Yp = ((d.yesterday && d.yesterday.pts) || []).map((p) => ({ ...p, t: p.t + 86400000 })).filter((p) => p.t > Math.max(nowT, last.t) && p.t <= t0 + 86400000);
    const col = (k, src = P.concat(Yp)) => src.map((p) => p[k]).filter((v) => v != null);
    const row = (y0, hgt, keys, title, color, draw, zero) => { const v = keys.flatMap((k) => col(k)); if (!v.length) return `<text x="${L}" y="${y0 - 10}" font-size="20" letter-spacing="2" fill="var(--mut)">${title} · NO DATA</text>`; const lo = zero ? 0 : Math.min(...v) - 2, hi = Math.max(...v, lo + 1) * (zero ? 1.1 : 1) + (zero ? 0 : 2), Y = (x) => y0 + hgt - (x - lo) / (hi - lo) * hgt; return `<text x="${L}" y="${y0 - 10}" font-size="20" letter-spacing="2" fill="${color}">${title}</text><path d="M${L} ${y0}H${W - Rm}M${L} ${y0 + hgt}H${W - Rm}" stroke="var(--line)"/><text x="${L - 10}" y="${y0 + 7}" text-anchor="end" font-size="20" fill="var(--mut)">${hi < 10 ? hi.toFixed(1) : Math.round(hi)}</text><text x="${L - 10}" y="${y0 + hgt + 7}" text-anchor="end" font-size="20" fill="var(--mut)">${lo < 10 && lo > 0 ? lo.toFixed(1) : Math.round(lo)}</text>${draw(Y)}`; };
    const line = (k, Y, src = P) => { let dd = '', pen = false; for (const p of src) { if (p[k] == null) { pen = false; continue; } dd += (pen ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p[k]).toFixed(1); pen = true; } return dd; };
    let g = ''; for (let hgrid = 0; hgrid <= 24; hgrid += 3) { const x = X(t0 + hgrid * 3600000); g += `<path d="M${x} 30V770" stroke="var(--line)"/><text x="${x}" y="800" text-anchor="middle" font-size="20" fill="var(--mut)">${hgrid === 0 || hgrid === 24 ? '12a' : hgrid === 12 ? 'noon' : hgrid < 12 ? hgrid + 'a' : hgrid - 12 + 'p'}</text>`; }
    // the temperature now against yesterday at the same time of day (the nearest of yesterday's readings within 20 minutes)
    const yAll = (d.yesterday && d.yesterday.pts) || [], tNow = P[P.length - 1].temp, yNear = yAll.reduce((best, p) => (p.temp != null && Math.abs(p.t + 86400000 - P[P.length - 1].t) < (best ? Math.abs(best.t + 86400000 - P[P.length - 1].t) : 1200000) ? p : best), null);
    const dT = tNow != null && yNear ? tNow - yNear.temp : null;
    // on the line between today and yesterday: a bracket from yesterday's temperature at this time to today's, and the difference
    const vsMark = (Y) => { if (dT == null) return ''; const left = X(nowT) > W - Rm - 120, xb = X(nowT) + (left ? -10 : 10), sx = left ? -1 : 1, y1 = Y(tNow), y0 = Y(yNear.temp), ym = (y1 + y0) / 2, col = Math.abs(dT) < 0.5 ? 'var(--ink)' : dT > 0 ? 'var(--bad)' : 'var(--acc2)';
      return `<path d="M${xb} ${y1}h${8 * sx}V${y0}h${-8 * sx}" fill="none" stroke="${col}" stroke-width="3"/><text x="${xb + 16 * sx}" y="${ym + 4}" text-anchor="${left ? 'end' : 'start'}" font-size="34" font-weight="700" fill="${col}" stroke="#0b1220" stroke-width="6" paint-order="stroke">${Math.abs(dT) < 0.5 ? 'same' : (dT > 0 ? '+' : '−') + Math.abs(dT).toFixed(0) + '°'}</text><text x="${xb + 16 * sx}" y="${ym + 28}" text-anchor="${left ? 'end' : 'start'}" font-size="18" fill="var(--mut)" stroke="#0b1220" stroke-width="5" paint-order="stroke">vs yesterday</text>`; };
    g += row(46, 190, ['temp', 'dew'], 'TEMPERATURE AND DEW POINT · °F', 'var(--acc)', (Y) => vsMark(Y) + `<path d="${line('dew', Y)}" fill="none" stroke="var(--acc2)" stroke-width="3" stroke-dasharray="6 6"/><path d="${line('temp', Y)}" fill="none" stroke="var(--acc)" stroke-width="5"/><g opacity=".38"><path d="${line('dew', Y, Yp)}" fill="none" stroke="var(--acc2)" stroke-width="3" stroke-dasharray="6 6"/><path d="${line('temp', Y, Yp)}" fill="none" stroke="var(--acc)" stroke-width="5"/></g>`);
    g += row(284, 130, ['wind', 'gust'], 'WIND · MPH · LINE IS AVERAGE, DOTS ARE GUSTS', 'var(--acc)', (Y) => `<path d="${line('wind', Y)}" fill="none" stroke="var(--acc)" stroke-width="4"/>${P.map((p) => (p.gust == null ? '' : `<circle cx="${X(p.t)}" cy="${Y(p.gust)}" r="3.5" fill="var(--acc)" opacity=".7"/>`)).join('')}<g opacity=".38"><path d="${line('wind', Y, Yp)}" fill="none" stroke="var(--acc)" stroke-width="4"/>${Yp.map((p) => (p.gust == null ? '' : `<circle cx="${X(p.t)}" cy="${Y(p.gust)}" r="3.5" fill="var(--acc)" opacity=".7"/>`)).join('')}</g>`, true);
    g += row(462, 130, ['solar'], 'SUN · WATTS PER SQUARE METER', 'var(--acc)', (Y) => { const dd = line('solar', Y), yy = line('solar', Y, Yp); return (dd ? `<path d="${dd}L${X(last.t)} ${Y(0)}L${X(P[0].t)} ${Y(0)}Z" fill="var(--acc)" opacity=".25"/><path d="${dd}" fill="none" stroke="var(--acc)" stroke-width="3"/>` : '') + (yy ? `<g opacity=".38"><path d="${yy}L${X(Yp[Yp.length - 1].t)} ${Y(0)}L${X(Yp[0].t)} ${Y(0)}Z" fill="var(--acc)" opacity=".25"/><path d="${yy}" fill="none" stroke="var(--acc)" stroke-width="3"/></g>` : ''); }, true);
    g += row(640, 130, ['rain'], 'RAIN SINCE MIDNIGHT · INCHES', 'var(--acc2)', (Y) => `<path d="${line('rain', Y)}" fill="none" stroke="var(--acc2)" stroke-width="5"/><path d="${line('rain', Y, Yp)}" fill="none" stroke="var(--acc2)" stroke-width="5" opacity=".38"/>`, true);
    const xn = X(nowT);
    g += `<path d="M${xn} 30V770" stroke="var(--ink)" stroke-width="2" stroke-dasharray="4 6"/>`;
    if (Yp.length) g += (xn > L + 130 ? `<text x="${xn - 12}" y="24" text-anchor="end" font-size="20" letter-spacing="2" fill="var(--ink)">TODAY</text>` : '') + (xn < W - Rm - 170 ? `<text x="${xn + 12}" y="24" font-size="20" letter-spacing="2" fill="var(--mut)">YESTERDAY →</text>` : '');
    const t = col('temp', P), gu = col('gust', P);
    $('s-today').innerHTML = `<div class="tile grow" style="gap:6px"><div class="row between"><div class="row" style="gap:36px;align-items:baseline"><div class="lab acc">Today at your station</div></div><div class="mut" style="font-size:22px">${t.length ? `High ${Math.round(Math.max(...t))}° · Low ${Math.round(Math.min(...t))}°` : ''}${gu.length ? ` · Peak gust ${Math.round(Math.max(...gu))} mph` : ''}${last.rain != null ? ` · Rain ${(+last.rain).toFixed(2)} in` : ''}</div></div><svg viewBox="0 0 ${W} 810" style="width:100%;flex:1;min-height:0" role="img" aria-label="Today's readings hour by hour">${g}</svg></div>`;
  },
  // A month from your own station: five small charts stacked on one shared row of days.
  wxhist() {
    try { R.wx2(); R.today(); if (S.weather) R.weather(); } catch (e) { console.error(e); }

    const d = S.wxhist;
    if (!d || d.error || !d.configured || !d.have) { $('m-wx').innerHTML = ''; $('a-wx').innerHTML = `<div class="card grow"><div class="lab">Station history</div>${!d ? '<div class="err">Loading…</div>' : d.error ? `<div class="err">${esc(d.error)}</div>` : !d.configured ? '<div class="err">Add your WeatherLink key in config.json</div>' : `<div class="err">No history yet${d.note ? ' (' + esc(d.note) + ')' : ''}. It builds from today.</div>`}</div>`; return; }
    const D = d.days, n = D.length, L = 84, Rm = 76, W = 1480, colW = (W - L - Rm) / n, cx = (i) => L + colW * (i + 0.5);
    const vals = (k) => D.map((x) => x[k]).filter((v) => v != null), ext = (ks, pad) => { const v = ks.flatMap(vals); if (!v.length) return null; const lo = Math.min(...v), hi = Math.max(...v), p = (hi - lo || 1) * pad; return [lo - p, hi + p]; };
    const row = (y0, hgt, range, title, color, body, fmt = (v) => Math.round(v)) => {
      if (!range) return `<text x="${L}" y="${y0 - 10}" font-size="20" letter-spacing="2" fill="var(--mut)">${title} · NO DATA</text>`;
      const Y = (v) => y0 + hgt - (v - range[0]) / (range[1] - range[0]) * hgt;
      return `<text x="${L}" y="${y0 - 10}" font-size="20" letter-spacing="2" fill="${color}">${title}</text><path d="M${L} ${y0}H${W - Rm}M${L} ${y0 + hgt}H${W - Rm}" stroke="var(--line)"/><text x="${L - 10}" y="${y0 + 7}" text-anchor="end" font-size="20" fill="var(--mut)">${fmt(range[1])}</text><text x="${L - 10}" y="${y0 + hgt + 7}" text-anchor="end" font-size="20" fill="var(--mut)">${fmt(range[0])}</text>${body(Y)}`;
    };
    const each = (fn) => D.map((x, i) => fn(x, i) || '').join('');
    let g = '';
    for (let i = 0; i < n; i++) { const dt = new Date(D[i].date + 'T12:00'); if (dt.getDay() === 0) g += `<rect x="${L + colW * i}" y="24" width="${colW}" height="790" fill="var(--ink)" opacity=".04"/>`; if (i % 3 === 2 || i === n - 1) g += `<text x="${cx(i)}" y="846" text-anchor="middle" font-size="20" fill="var(--mut)">${dt.getMonth() + 1}/${dt.getDate()}</text>`; }
    const cl = D.map((x) => climDay(x.date)), haveCl = cl.every(Boolean), tR = ext(['tHi', 'tLo'], 0.06);
    if (haveCl && tR) { tR[0] = Math.min(tR[0], ...cl.map((c) => c.rl - 4)); tR[1] = Math.max(tR[1], ...cl.map((c) => c.rh + 3)); }
    if (haveCl && tR) { const px = (tR[1] - tR[0]) / 180; D.forEach((x, i) => { if (x.tHi == null) return; if (x.tHi >= cl[i].rh) tR[1] = Math.max(tR[1], x.tHi + 40 * px); if (x.tLo <= cl[i].rl) tR[0] = Math.min(tR[0], x.tLo - 38 * px); }); } // room for the record labels
    const tNow = S.weather && S.weather.now ? S.weather.now.temp : null; if (tR && tNow != null) { tR[0] = Math.min(tR[0], tNow - 2); tR[1] = Math.max(tR[1], tNow + 2); }
    g += row(40, 180, tR, haveCl ? 'HIGH AND LOW · °F · SHADED BAND IS NORMAL · DASHES ARE RECORDS FOR THE DATE · LINE IS NOW' : 'HIGH AND LOW · °F · LINE IS NOW', 'var(--acc)', (Y) => (tR[0] <= 32 && tR[1] >= 32 ? `<path d="M${cx(0) - colW / 2} ${Y(32)}H${cx(D.length - 1) + colW / 2}" stroke="var(--acc2)" stroke-width="2" stroke-dasharray="8 6"/><text x="${cx(0) - colW / 2 + 4}" y="${Y(32) - 6}" font-size="16" fill="var(--acc2)">32° freezing</text>` : '') + (haveCl ? `<polygon points="${cl.map((c, i) => `${cx(i)},${Y(c.hq[10])}`).join(' ')} ${cl.map((c, i) => `${cx(i)},${Y(c.lq[10])}`).reverse().join(' ')}" fill="var(--ink)" opacity=".1"/>` + each((x, i) => `<path d="M${cx(i) - colW * 0.36} ${Y(cl[i].rh)}h${colW * 0.72}" stroke="var(--bad)" stroke-width="3"/><path d="M${cx(i) - colW * 0.36} ${Y(cl[i].rl)}h${colW * 0.72}" stroke="var(--acc2)" stroke-width="3"/>`)
      + `<text x="${W - Rm + 5}" y="${Y(cl[n - 1].rh) - 3}" font-size="15" fill="var(--bad)">rec ${cl[n - 1].rh}°</text><text x="${W - Rm + 5}" y="${Y(cl[n - 1].rl) + 5}" font-size="15" fill="var(--acc2)">rec ${cl[n - 1].rl}°</text>` : '') + each((x, i) => { if (!haveCl || x.tHi == null) return ''; const tag = (y, w) => `<text x="${cx(i)}" y="${y}" text-anchor="middle" font-size="15" fill="var(--bad)">record<tspan x="${cx(i)}" dy="15">${w}</tspan></text>`; return (x.tHi >= cl[i].rh ? tag(Y(x.tHi) - 22, 'high') : '') + (x.tLo <= cl[i].rl ? tag(Y(x.tLo) + 17, 'low') : ''); }) + each((x, i) => x.tHi == null ? '' : `<rect x="${cx(i) - colW * 0.28}" y="${Y(x.tHi)}" width="${colW * 0.56}" height="${Math.max(3, Y(x.tLo) - Y(x.tHi))}" rx="5" fill="var(--acc)"/>`) + (tNow != null ? `<path d="M${cx(0) - colW / 2} ${Y(tNow)}H${cx(D.length - 1) + colW / 2}" stroke="var(--ink)" stroke-width="2.5" opacity=".9"/><text x="${W - Rm + 12}" y="${Y(tNow) + 38}" font-size="16" fill="var(--ink)" opacity=".85">now</text><text x="${W - Rm + 12}" y="${Y(tNow) + 22}" font-size="26" font-weight="600" fill="var(--ink)">${Math.round(tNow)}°</text>` : ''));
    g += row(262, 110, ext(['dewHi', 'dewLo'], 0.08), 'DEW POINT · °F · HOW MUGGY IT FELT · DAILY RANGE', 'var(--acc2)', (Y) => each((x, i) => (x.dewHi == null ? '' : `<rect x="${cx(i) - colW * 0.28}" y="${Y(x.dewHi)}" width="${colW * 0.56}" height="${Math.max(3, Y(x.dewLo) - Y(x.dewHi))}" rx="5" fill="var(--acc2)" opacity=".6"/>`)) + [60, 70].map((v) => { const yy = Y(v); return yy > 262 && yy < 372 ? `<path d="M${L} ${yy}H${W - Rm}" stroke="var(--bad)" stroke-width="2" stroke-dasharray="6 6"/><text x="${W - Rm + 5}" y="${yy + 5}" font-size="15" fill="var(--bad)">${v === 60 ? 'sticky' : 'oppressive'}</text>` : ''; }).join(''));
    g += row(414, 100, ext(['barHi', 'barLo', 'bar'], 0.1), 'PRESSURE · INCHES OF MERCURY', 'var(--ink)', (Y) => { const P = D.map((x, i) => ({ x, i })).filter((p) => p.x.bar != null); if (!P.length) return ''; const band = P.map((p) => `${cx(p.i)},${Y(p.x.barHi ?? p.x.bar)}`).join(' ') + ' ' + P.slice().reverse().map((p) => `${cx(p.i)},${Y(p.x.barLo ?? p.x.bar)}`).join(' '); return `<polygon points="${band}" fill="var(--ink)" opacity=".14"/><path d="${P.map((p, k) => (k ? 'L' : 'M') + cx(p.i) + ' ' + Y(p.x.bar)).join('')}" fill="none" stroke="var(--ink)" stroke-width="3"/>`; }, (v) => v.toFixed(2));
    const rMax = Math.max(0.5, ...vals('rain'));
    g += row(556, 100, [0, rMax], 'RAIN · INCHES', 'var(--acc2)', (Y) => each((x, i) => !(x.rain > 0) ? '' : `<rect x="${cx(i) - colW * 0.3}" y="${Y(x.rain)}" width="${colW * 0.6}" height="${Math.max(2, Y(0) - Y(x.rain))}" fill="var(--acc2)"/>${x.rain >= rMax * 0.25 ? `<text x="${cx(i)}" y="${Y(x.rain) - 5}" text-anchor="middle" font-size="16" fill="var(--acc2)">${x.rain.toFixed(2)}</text>` : ''}`), (v) => v.toFixed(1));
    const sMax = Math.max(1, ...vals('solarKwh')) * 1.08, pMax = Math.max(100, ...vals('solarPeak')) * 1.08;
    g += row(698, 110, vals('solarKwh').length ? [0, sMax] : null, 'SUN · BAR IS DAILY TOTAL kWh/m² · DOT IS PEAK', 'var(--acc)', (Y) => each((x, i) => (x.solarKwh == null ? '' : `<rect x="${cx(i) - colW * 0.3}" y="${Y(x.solarKwh)}" width="${colW * 0.6}" height="${Math.max(2, Y(0) - Y(x.solarKwh))}" fill="var(--acc)" opacity=".6"/>`) + (x.solarPeak == null ? '' : `<circle cx="${cx(i)}" cy="${698 + 110 - x.solarPeak / pMax * 110}" r="5" fill="var(--ink)"/>`)), (v) => v.toFixed(1));
    $('m-wx').innerHTML = `<svg viewBox="0 0 ${W} 880" style="width:100%;height:100%" role="img" aria-label="Thirty days of readings from your weather station">${g}</svg>`;
    const has = D.filter((x) => x.tHi != null), md = (s) => { const t = new Date(s + 'T12:00'); return `${t.getMonth() + 1}/${t.getDate()}`; }, top = (k, dir = 1) => has.filter((x) => x[k] != null).sort((a, b) => dir * (b[k] - a[k]))[0];
    const rainTot = has.reduce((a, x) => a + (x.rain || 0), 0), wet = has.filter((x) => x.rain >= 0.01).length, lastWet = [...D].reverse().findIndex((x) => x.rain >= 0.01);
    const hot = top('tHi'), cold = top('tLo', -1), gust = top('dewHi'), sun = top('solarKwh');
    const stat = (lab, big, small) => `<div><div class="lab">${lab}</div><div class="num" style="font-size:44px">${big}</div><div class="mut" style="font-size:21px">${small}</div></div>`;
    $('a-wx').innerHTML = `<div class="card grow" style="gap:16px"><div class="lab acc">Your station · last ${has.length} days</div>
      ${stat('Rain', rainTot.toFixed(2) + ' in', `${wet} wet days · ${lastWet < 0 ? 'none this month' : lastWet === 0 ? 'rain today' : lastWet + ' days since rain'}`)}
      ${haveCl && has.length ? (() => { const dv = has.map((x) => x.tHi - climDay(x.date).hq[10]), av = dv.reduce((a, b) => a + b, 0) / dv.length; return stat('Highs versus normal', (av >= 0 ? '+' : '−') + Math.abs(av).toFixed(1) + '°', `${dv.filter((v) => v > 0).length} of ${dv.length} days above normal`); })() : ''}
      ${hot ? stat('Warmest', Math.round(hot.tHi) + '°', md(hot.date)) : ''}${cold ? stat('Coldest', Math.round(cold.tLo) + '°', md(cold.date)) : ''}
      ${gust ? stat('Muggiest', 'Dew ' + Math.round(gust.dewHi) + '°', md(gust.date)) : ''}${sun ? stat('Sunniest', sun.solarKwh.toFixed(1) + ' kWh/m²', md(sun.date)) : ''}
      <div class="mut push" style="font-size:20px">${d.source === 'archive' ? 'From the WeatherLink archive' : d.source === 'sample' ? 'Sample data' : 'Collected by this board since it started' + (d.note ? '. Archive not available: ' + esc(d.note) : '')}</div></div>`;
  },
  climate() { R.weather(); if (S.wxhist) R.wxhist(); },
  sports() { R.fsuScreen(); },
  // Stand-ins for home tiles whose feature isn't set up: local radar where the lake would be, your airport's report where Elsewhere would be.
  localTile() {
    $('t-else').classList.add('flush');
    $('t-else').innerHTML = `<img class="fill" src="img/base-local" alt=""><img class="fill" src="img/radar-local?t=${Math.floor(Date.now() / 300000)}" alt=""><div class="pin" style="left:50%;top:50%"></div><div class="chip lab" style="left:16px;top:14px">Local radar</div>`;
  },
  airportTile() {
    const d = S.metars; $('t-trips').innerHTML = `<div class="lab">Airport · ${esc(CFG.home.station || '')}</div>${failed(d, 'airport report') || metarBlock(d.home)}`;
  },
  // Home, bottom right: the weather now and today at the places picked under Elsewhere.
  elsewhere() {
    if (!CFG.elsewhereCount) return;
    const d = S.elsewhere, el = $('t-else'), all = Array.isArray(d) ? d : [];
    if (!all.length) { el.innerHTML = `<div class="lab">Elsewhere</div>${failed(d, 'weather')}`; return; }
    // up to three places get the bigger size and a line for the sky; past five there is no room
    const n = all.length, big = n < 4, list = all.slice(0, 5);
    el.innerHTML = `<div class="lab">Elsewhere</div><div class="el-list${big ? ' big' : ''}">${list.map((p) => {
      const t = (p.days || [])[0];
      if (p.error || (!p.now && !t)) return `<div><div class="num el-t">–</div><div class="el-p"><b>${esc(p.name)}</b><span class="mut">${noWx(p)}</span></div></div>`;
      const sky = (p.now && p.now.sky) || (t && t.sky);
      return `<div>${nowTemp(p)}<div class="el-p"><b>${esc(p.name)}</b>${big && sky ? `<span>${esc(shortSky(sky))}</span>` : ''}<span class="mut">${t ? `${big ? `High ${dash(t.hi, '°')} · Low ${dash(t.lo, '°')}` : `${dash(t.hi, '°')} / ${dash(t.lo, '°')}${sky ? ' · ' + esc(shortSky(sky)) : ''}`}${t.pop >= 10 ? ` · <span class="tr-pop">${t.pop}%</span>` : ''}` : 'No forecast right now'}</span></div></div>`; }).join('')}</div>${starred(list)}`;
  },
  // Home, bottom middle: the places on your calendars in the next 30 days, with the weather there now and for each day of the
  // stay. One trip is a list like the 7 days beside it; two are a column a day, and later ones are named at the bottom.
  trips() {
    if (!CFG.hasCalendars) return;
    const d = S.trips, el = $('t-trips'), head = '<div class="lab">Where you\'re headed</div>', bad = failed(d, 'trips');
    if (bad) { el.innerHTML = head + bad; return; }
    const at = (x) => new Date(x + 'T12:00'), md = (x) => at(x).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), today = todayKey();
    const span = (t) => (t.from === t.to ? md(t.from) : `${md(t.from)}–${t.from.slice(0, 7) === t.to.slice(0, 7) ? +t.to.slice(8) : md(t.to)}`);
    const list = d.trips.filter((t) => t.to >= today), full = list.slice(0, 2), later = list.slice(2), one = full.length === 1;
    const wait = (t) => { const k = Math.round((at(t.from) - at(today)) / 86400000); return k <= 0 ? 'there now' : k === 1 ? 'tomorrow' : `in ${k} days`; };
    const trouble = d.trouble ? `<div class="err">${esc(d.trouble)} See Calendars in Settings.</div>` : '';
    if (!list.length) { el.innerHTML = head + `${trouble ? '' : '<div class="mut" style="font-size:24px">No trips on your calendars in the next 30 days</div>'}${trouble}`; return; }
    const day = (x, i) => `${dayName(x.date + 'T12:00')} ${+x.date.slice(8)}`;
    el.innerHTML = head + full.map((t) => {
      const days = t.stay.filter((x) => x.date >= today).slice(0, 7), v = days.flatMap((x) => [x.hi, x.lo]).filter((x) => x != null), lo = Math.min(...v) - 3, wide = Math.max(...v) + 3 - lo, usual = days.some((x) => x.usual);
      const top = `<div class="tr-top">${nowTemp(t)}<div class="el-p"><b>${esc(t.name)}</b><span><span class="acc">${span(t)}</span> · ${wait(t)}</span></div>${t.sky ? `<div class="tr-sky">${esc(shortSky(t.sky))}</div>` : ''}</div>`;
      if (t.error || !v.length) return `<div class="tr">${top}<div class="mut" style="font-size:22px">${t.error || t.forecastError ? noWx(t) : 'No forecast yet for those days'}</div></div>`;
      if (one) return `<div class="tr one">${top}<div class="tr-rows">${days.map((x) => `<div class="${x.usual ? 'usual' : ''}"><b>${day(x)}</b><span class="num mut">${dash(x.lo, '°')}</span><span class="bar">${x.lo == null || x.hi == null ? '' : `<i style="left:${(x.lo - lo) / wide * 100}%;width:${Math.max(2, (x.hi - x.lo) / wide * 100)}%"></i>`}</span><span class="num">${dash(x.hi, '°')}</span><span class="num tr-pop">${x.pop ? x.pop + '%' : ''}</span><span class="mut cut">${x.usual ? 'usual for the date' : esc(shortSky(x.sky))}</span></div>`).join('')}</div></div>`;
      return `<div class="tr">${top}<div class="tr-cols">${days.map((x) => `<div class="${x.usual ? 'usual' : ''}"><span>${day(x)}</span><span class="num">${dash(x.hi, '°')} <small class="mut">${dash(x.lo, '°')}</small></span><span class="${x.usual ? 'mut' : 'tr-pop'}">${x.usual ? 'usual' : x.pop ? x.pop + '%' : ''}</span></div>`).join('')}</div></div>`;
    }).join('') + (later.length ? `<div class="mut cut push" style="font-size:20px;white-space:nowrap">Then ${later.map((t) => `${esc(t.name)} ${span(t)}`).join(' · ')}</div>` : one || !trouble ? starred(full) : '') + (one ? trouble : '');
  },
  // Snow: a row for each ski area picked in settings, with what is on the ground and 15 days of forecast, and lists of where the most snow is.
  // Watched places take the rows that trips leave free, or a page of their own.
  snow() {
    const d = S.snow, el = $('s-snow'), el2 = $('s-snow2'), bad = failed(d, 'snow report'); if (bad) { el.innerHTML = el2.innerHTML = `<div class="tile grow">${bad}</div>`; return; }
    const at = (x) => new Date(x + 'T12:00'), md = (x) => at(x).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), today = todayKey();
    const amt = (v) => (v == null ? '–' : v > 0 && v < 1 ? '<1' : Math.round(v)), inch = (v) => `${amt(v)}<small>in</small>`;
    const T = d.trips.filter((t) => !t.to || t.to >= today), rows = [...T.slice(0, 4), ...d.watch], later = T.slice(4);
    const wait = (t) => { const k = Math.round((at(t.from) - at(today)) / 86400000); return k <= 0 ? 'there now' : k === 1 ? 'tomorrow' : `in ${k} days`; };
    const top = (l) => Math.max(6, ...l.flatMap((t) => [...(t.days || []), ...(t.past || [])].map((x) => x.snow || 0))), sum = (l) => l.reduce((n, x) => n + x.snow, 0);
    // what fell in those 7 days: a resort's own total, or the days added up; ≈ where they are the model's estimate
    const fell = (t) => { const P = t.past || []; return !P.length ? null : t.now && t.now.kind === 'report' && t.now.week != null ? t.now.week : sum(P.map((x) => ({ snow: x.snow || 0 }))); }, about = (t) => (t.estimated ? '≈' : '');
    // the 7 days before today, then a line, then today and the 14 days after it
    const plot = (t, most, W, H) => {
      const D = (t.days || []).filter((x) => x.date >= t.today).slice(0, 15), P = t.past || []; if (!D.length) return null;
      const base = H - 46, room = base - 26, cw = W / 22, X0 = 7 * cw, on = (x) => t.from && x.date >= t.from && x.date <= t.to, mine = D.filter(on), whole = mine.length && mine[mine.length - 1].date === t.to;
      const tall = (v) => (v < 0.1 ? 0 : Math.max(3, v / most * room)), num = (x, y, v) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="21" font-weight="600" fill="var(--ink)">${v}</text>`;
      const col = (x, X, kind) => { const h = tall(x.snow || 0), y = base - h; return `${on(x) ? `<rect x="${X}" y="0" width="${cw + 0.5}" height="${H}" fill="var(--acc)" opacity=".16"/>` : ''}${h ? `<rect class="sn-${kind}" x="${X + 4}" y="${y}" width="${cw - 8}" height="${h}" rx="3"/>` : ''}${x.snow >= 0.5 ? num(X + cw / 2, y - 6, amt(x.snow)) : ''}<text x="${X + cw / 2}" y="${H - 26}" text-anchor="middle" font-size="17" fill="var(--mut)">${dayName(x.date + 'T12:00').slice(0, 2)}</text><text x="${X + cw / 2}" y="${H - 6}" text-anchor="middle" font-size="19" ${on(x) ? 'font-weight="600" fill="var(--acc)"' : 'fill="var(--mut)"'}>${+x.date.slice(8)}</text>`; };
      // a resort's total for days it didn't give one by one is a single block as wide as those days
      let lump = ''; if (t.lump) { const i = P.map((x, k) => (x.snow == null && x.date >= t.lump.from && x.date <= t.lump.to ? k : -1)).filter((k) => k >= 0); if (i.length) { const h = tall(t.lump.snow / t.lump.days), L = i[0] * cw + 4, w = (i[i.length - 1] + 1) * cw - 4 - L; lump = `${h ? `<rect class="sn-past" x="${L}" y="${base - h}" width="${w}" height="${h}" rx="3"/>` : ''}<text x="${L + w / 2}" y="${base - 6 - h}" text-anchor="middle" font-size="21" fill="var(--ink)"><tspan font-weight="600">${amt(t.lump.snow)}</tspan> in ${t.lump.days} days</text>`; } }
      return { D, mine, whole, X0, svg: `<svg viewBox="0 0 ${W} ${H}"><path d="M0 ${base + 0.5}H${W}" stroke="var(--line)"/>${P.map((x, i) => col(x, i * cw, t.estimated ? 'guess' : 'past')).join('')}${lump}${D.map((x, i) => col(x, X0 + i * cw, 'next')).join('')}<path d="M${X0} 0V${H}" stroke="var(--ink)" stroke-width="3"/></svg>` };
    };
    const most = top(rows), chart = (t) => {
      const c = plot(t, most, 704, 150); if (!c) return '<div class="err">The snow forecast is not answering</div>'; const { D, mine, whole } = c;
      return `<div class="sn-sum"><span class="mut" style="width:${7 / 22 * 100}%">Past 7 days${fell(t) == null ? '' : ` <b class="num">${about(t)}${amt(fell(t))} in</b>`}</span><span>Next 7 days <b class="num">${amt(sum(D.slice(0, 7)))} in</b></span>${mine.length ? `<span class="acc">${whole ? 'Your days' : `Your first ${mine.length > 1 ? mine.length + ' days' : 'day'}`} <b class="num">${amt(sum(mine))} in</b></span>` : ''}</div>${c.svg}`;
    };
    const ground = (n) => {
      if (!n) return '<div class="sn-now"><div class="mut" style="font-size:22px">No snow depth to read here, only the forecast</div></div>';
      const facts = n.kind === 'report' ? [n.lifts != null ? `${n.lifts} of ${n.liftsAll} lifts` : '', n.runs != null ? `${n.runs} of ${n.runsAll} runs` : ''] : [n.normal != null ? `Snowpack ${n.normal}% of normal` : ''];
      return `<div class="sn-now"><div class="sn-nums"><div><b class="num big">${inch(n.depth)}</b><span class="mut">on the ground</span></div><div><b class="num">${inch(n.day)}</b><span class="mut">24 hours</span></div></div><div class="cut">${facts.filter(Boolean).join(' · ')}</div><div class="mut" style="white-space:normal;line-height:1.15">${n.kind === 'report' ? 'Resort report' : `At ${esc(n.name)}, ${n.miles < 1 ? '' : n.miles + ' mi, '}${n.ft.toLocaleString()} ft`}${n.date === today ? '' : ' · ' + md(n.date)}</div></div>`;
    };
    const trip = (t) => `<div class="tile sn-trip"><div class="sn-who"><div class="num">${esc(t.name)}</div><div class="mut">${esc(t.region)} · ${t.ft.toLocaleString()} ft</div>${t.from ? `<div><span class="acc">${t.from === t.to ? md(t.from) : `${md(t.from)}–${t.from.slice(0, 7) === t.to.slice(0, 7) ? +t.to.slice(8) : md(t.to)}`}</span></div><div>${wait(t)}</div>` : d.watch.includes(t) && T.length ? '<div>Watching</div>' : ''}</div>${ground(t.now)}<div class="sn-fc">${chart(t)}</div></div>`;
    const ids = new Set([...T, ...d.watch, ...d.watch2].map((t) => t.id)), list = (title, L, n, none) => `<div class="card"><div class="lab">${title}</div>${!L ? '<div class="err">Not answering right now</div>' : L.length ? L.slice(0, n).map((x) => `<div class="sn-row"><span class="cut ${ids.has(x.id) ? 'acc' : ''}">${esc(x.name)} <small class="mut">${esc(x.region)}${x.near ? ' · near ' + esc(x.near) : ''}</small></span><b class="num">${Math.round(x.v)} in</b></div>`).join('') : `<div class="err">${none}</div>`}</div>`;
    el.innerHTML = `<div class="sn-main">${rows.map(trip).join('') || '<div class="tile grow"><div class="mut">No trips ahead. Pick places under Snow in Settings.</div></div>'}${later.length ? `<div class="mut cut" style="font-size:22px;white-space:nowrap">Then ${later.map((t) => esc(t.name) + (t.from ? ' ' + md(t.from) : '')).join(' · ')}</div>` : ''}</div>
      <aside>${list('Most on the way · 7 days', d.coming, 6, 'No ski area has an inch coming')}${list('Most new snow · past 7 days', d.fresh, 5, 'No new snow measured')}${list('Deepest in the US now', d.deep, 5, 'No snow measured')}<div class="mut sn-src">Forecast: Open-Meteo, for ski areas worldwide. Measured: USDA mountain stations. ≈ and dashes: estimated.</div></aside>`;
    // the second page: a card for each watched place, two across once there are more than three, with its numbers over its chart
    const W2 = d.watch2, across = W2.length > 3 ? 2 : 1, lines = Math.max(across, Math.ceil(W2.length / across)), most2 = top(W2), tall2 = across > 1 ? { 2: 340, 3: 224 }[lines] || 142 : lines > 2 ? 134 : 220;
    const card = (t) => {
      const c = plot(t, most2, across > 1 ? 870 : 1210, tall2), n = t.now, fig = (v, l) => `<div><b class="num">${v}</b><span class="mut">${l}</span></div>`;
      const from = !n ? '' : n.kind === 'report' ? 'resort report' : `at ${esc(n.name)}${n.miles < 1 ? '' : `, ${n.miles} mi`}`;
      return `<div class="tile sn-card"><div class="sn-top"><div class="sn-id"><div class="num cut">${esc(t.name)}</div><div class="mut cut">${[esc(t.region), `${t.ft.toLocaleString()} ft`, from].filter(Boolean).join(' · ')}</div></div>${n ? fig(inch(n.depth), 'on the ground') : ''}${fig(about(t) + inch(fell(t)), 'past 7 days')}${c ? fig(inch(sum(c.D.slice(0, 7))), 'next 7 days') : ''}</div>${c ? c.svg : '<div class="err">The snow forecast is not answering</div>'}</div>`;
    };
    el2.classList.toggle('wide', across < 2); el2.style.gridTemplate = `repeat(${lines},minmax(0,1fr)) / repeat(${across},minmax(0,1fr))`; el2.innerHTML = W2.map(card).join('');
  },
  games() { R.ticker(); R.fsuScreen(); },
  // The bottom line: a bar across every screen while a followed game is live. One game scrolls its extras; two sit side by side.
  ticker() {
    const live = (S.games && S.games.live) || [], el = $('bottomline');
    document.body.classList.toggle('ticker-on', live.length > 0);
    if (!live.length) { el.innerHTML = ''; return; }
    const chip = (t) => `<span class="tk-team" style="background:${esc(t.color || '#445')}">${esc(t.abbr)}</span><span class="tk-pts">${esc(t.score ?? '')}</span>`;
    const head = (x) => `<span class="tk-icon">${sportIcon(x.sport, 30)}</span>${chip(x.us)}${chip(x.them)}<span class="tk-det">${esc(x.detail || '')}</span>`;
    if (live.length > 1) { el.innerHTML = live.slice(0, 2).map((x) => `<div class="tk-half">${head(x)}${x.situation ? `<span class="tk-sit">${esc(x.situation)}</span>` : x.winPct != null ? `<span class="tk-sit">Win ${x.winPct}%</span>` : ''}</div>`).join(''); return; }
    const x = live[0], bits = [];
    if (x.situation) bits.push(esc(x.situation));
    if (x.winPct != null) bits.push(`${esc(x.us.abbr)} win probability <b>${x.winPct}%</b>`);
    for (const [who, L] of [[x.us.abbr, x.leaders.us], [x.them.abbr, x.leaders.them]]) if (L.length) bits.push(`<b>${esc(who)}</b> ${L.map((l) => `${esc(l.name)} <b>${esc(l.value)}</b> ${esc(statShort(l.cat))}`).join(' · ')}`);
    for (const st of x.stats.slice(0, 4)) bits.push(`${esc(st.label)} ${esc(st.us)}–${esc(st.them)}`);
    const roll = bits.join('<span class="tk-dot">◆</span>');
    el.innerHTML = `<div class="tk-fixed">${head(x)}</div><div class="tk-roll"><div class="tk-track" style="animation-duration:${Math.max(25, roll.length / 14)}s">${roll}<span class="tk-dot">◆</span>${roll}<span class="tk-dot">◆</span></div></div>`;
  },
  fsuScreen() {
    const d = S.sports, bad = failed(d, 'schedules'); if (bad) { $('s-sports').innerHTML = `<div class="tile grow">${bad}</div>`; return; }
    const mine = d.sports.filter((s) => s.followed && s.next).sort((a, b) => a.next.when - b.next.when)[0], g = mine && mine.next;
    const mins = g ? Math.round((g.when - Date.now()) / 60000) : 0, wait = mins < 0 ? 'Underway' : mins < 60 ? mins + ' min' : mins < 2880 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${Math.floor(mins / 1440)} days ${Math.floor((mins % 1440) / 60)} h`;
    const hero = g ? `<div class="lab">Next up · ${esc(mine.name)}</div><div class="num" style="font-size:96px">${gameLine(g)}</div><div style="font-size:32px">${new Date(g.when).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}${g.allDay ? '' : ' · ' + time(g.when)}</div><div style="font-size:26px;color:#f3e6ea">${esc(g.location)}${g.promo ? '<br>' + esc(g.promo) : ''}</div>
      <div class="push">${mine.live ? `<div class="lab">Live · ${esc(mine.live.detail)}</div><div class="num" style="font-size:110px;color:#e6d3a3">${esc(mine.live.us)}–${esc(mine.live.them)}</div>` : `<div class="lab">${mins < 0 ? 'Status' : 'Starts in'}</div><div class="num" style="font-size:96px;color:#e6d3a3">${wait}</div>`}</div>` : '<div class="lab">Nothing on the schedule for your five right now</div>';
    // every upcoming event from every sport on one timeline, soonest first, as far out as the two columns hold
    const PER = 8, ev = d.sports.flatMap((s) => { const up = s.upcoming && s.upcoming.length ? s.upcoming : s.next ? [s.next] : []; return (s.today || []).filter((g) => !up.some((u) => u.when === g.when && u.opponent === g.opponent)).map((g) => ({ ...g, over: true })).concat(up).map((g) => ({ g, s })); }).sort((a, b) => a.g.when - b.g.when).slice(0, PER * 2);
    const rows = ev.map(({ g, s }) => `<div class="row" style="gap:16px;padding:11px 10px 11px 12px;border-bottom:1px solid var(--line);border-left:5px solid ${g.home ? 'rgb(var(--team-rgb))' : 'transparent'};min-width:0;align-items:flex-start${g.home ? ';background:rgba(var(--team-rgb),.25)' : ''}"><span class="${s.followed ? 'acc' : 'mut'}" style="padding-top:6px">${sportIcon(s.name, 38)}</span><div class="grow" style="min-width:0"><div class="num ${s.followed ? 'acc' : ''}" style="font-size:36px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.name)}</div>
      <div class="row between" style="font-size:27px;gap:12px"><span class="${g.home ? '' : 'mut'}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0">${g.home ? '<span class="homechip">HOME</span>' : ''}${gameLine(g).replace(/University of /, '')}</span><span class="${s.followed ? 'acc' : 'mut'}" style="white-space:nowrap;flex:none">${g.over ? (g.result ? 'Final · ' + esc(g.result.wl + ' ' + g.result.score) : 'Played today') : gameWhenShort(g)}</span></div></div></div>`).join('') || '<div class="mut">Nothing on the calendar</div>';
    // Left panel: a live game's box score; otherwise the next game (compact, with its countdown) over the last game's final.
    const GM = S.games || {}, liveG = (GM.live || [])[0], lastG = GM.last;
    const nextCompact = g ? `<div class="row" style="gap:18px;align-items:flex-start"><div style="color:#e6d3a3;padding-top:4px">${sportIcon(mine.name, 46)}</div><div class="grow" style="min-width:0"><div class="lab">Next up · ${esc(mine.name)}</div><div class="num" style="font-size:46px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${gameLine(g)}</div><div style="font-size:27px">${new Date(g.when).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}${g.allDay ? '' : ' · ' + time(g.when)}${g.home ? ' · home' : ''}</div></div><div style="text-align:right;flex:none"><div class="lab">${mins < 0 ? 'Status' : 'Starts in'}</div><div class="num" style="font-size:44px;color:#e6d3a3">${wait}</div></div></div>` : '';
    const heroHtml = liveG ? gameBox(liveG, true) : lastG ? nextCompact + (nextCompact ? '<div style="height:1px;background:rgba(255,255,255,.25);margin:6px 0"></div>' : '') + gameBox(lastG, false, !!nextCompact)
      : hero.replace('<div class="lab">Next up', `<div style="color:#e6d3a3">${mine ? sportIcon(mine.name, 64) : ''}</div><div class="lab">Next up`);
    $('s-sports').innerHTML = `<div class="hero" style="width:700px;gap:12px">${heroHtml}</div><div class="tile grow" style="display:grid;grid-auto-flow:column;grid-template-rows:repeat(${PER},auto);grid-template-columns:repeat(2,minmax(0,1fr));gap:0 32px;align-content:start;padding:18px 28px">${rows}</div>`;
  },
};
function render(name) { if (!CFG) return; try { R[name] && R[name](); if (name === 'weather' && S.wxhist) R.wxhist(); } catch (e) { console.error(name, e); } } // the Month chart's "now" line follows the current temperature

// ---------- clock, rotation, keys ----------
function show() {
  const alerting = Date.now() < alertUntil;
  setTimeout(() => flowStart(), 50); // the tides map's drifting water runs only while it is on screen
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('on'));
  $(alerting ? 's-alert' : 's-' + SCREENS[current][0]).classList.add('on'); if ($('s-delays').classList.contains('on')) fitText($('a-delays')); // a hidden page has no widths to measure
  drawNav(alerting); touchBarMark();
}
// How long a screen stays: its own time if one is set, otherwise the default (twice the default for Home).
const screenMs = (id) => 1000 * ((CFG.screenSeconds || {})[id.replace(/^spteam-.*/, 'spteam')] || CFG.rotateSeconds * (id === 'home' || id === 'wradar' ? 2 : 1));
// Top right: the categories, and under them the pages of the one that is on. The board goes through a category's pages, then on to the next.
const groupOf = (s) => (CHANS[chan].groups || {})[s[0]] || s[1];
const navPages = (g, on) => { const l = SCREENS.map((s, i) => [s, i]).filter(([s]) => groupOf(s) === g); return l.length < 2 ? '' : l.map(([s, i]) => `<span data-i="${i}" class="${i === on ? 'on' : ''}">${esc(s[1])}</span>`).join(''); };
function drawNav(alerting) {
  const names = [...new Set(SCREENS.map(groupOf))], g = groupOf(SCREENS[current]);
  $('nav').innerHTML = `<div class="cats">${chanId() === 'main' ? '' : `<span class="chan">${CHANS[chan].name}</span>`}${names.map((n) => `<span data-i="${SCREENS.findIndex((s) => groupOf(s) === n)}" class="${!alerting && n === g ? 'on' : ''}">${esc(n)}</span>`).join('')}</div><div class="pages">${navPages(g, alerting ? -1 : current)}</div>`;
}
// how much of the lower line the widest category needs, so the clocks can keep one size whichever is on
function navRoom() {
  const m = document.createElement('div'); m.className = 'pages'; m.style.cssText = 'position:absolute;visibility:hidden;right:0;top:0'; $('nav').appendChild(m); let w = 0;
  for (const g of new Set(SCREENS.map(groupOf))) { m.innerHTML = navPages(g, -1); w = Math.max(w, m.offsetWidth); } m.remove(); return w;
}
function go(n) { current = (n + SCREENS.length) % SCREENS.length; flipTotal = remaining = screenMs(SCREENS[current][0]); bumped = false; glassMode = ''; if (SCREENS[current][0] === 'splive') liveArrive(); show(); drawGlass(); }
// The hourglass bar in the bottom right: full when a screen arrives, empty when it is about to leave.
// During a plane alert the bar counts down the alert itself, in its own colour; afterwards it goes back to the screen's time.
let glassMode = '';
function drawGlass() {
  const el = $('glass'), bar = el.firstElementChild, alerting = Date.now() < alertUntil;
  const mode = alerting ? 'alert' : paused ? 'held' : 'run';
  const frac = alerting ? (alertUntil - Date.now()) / alertLen : remaining / flipTotal;
  if (mode !== glassMode) { bar.style.transition = 'none'; bar.style.width = Math.max(0, Math.min(1, frac)) * 100 + '%'; void bar.offsetWidth; bar.style.transition = ''; glassMode = mode; }
  else bar.style.width = Math.max(0, Math.min(1, frac)) * 100 + '%';
  el.className = mode; $('held').hidden = mode !== 'held';
}
// Run fn just after each whole second, so the clock's seconds never skip or stall.
const countdown = (ms) => { const s = Math.max(0, Math.floor(Math.abs(ms) / 1000)), d = Math.floor(s / 86400), p = (n) => String(n).padStart(2, '0'); return (ms < 0 ? 'T+' : 'T−') + (d ? `${d}d ` : '') + `${d ? p(Math.floor(s / 3600) % 24) : Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
// Time left until a pass over home: days, hours and minutes, then hours, minutes and seconds in the last 24 hours.
const timeTo = (ms) => { const s = Math.ceil(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; return s <= 0 ? 'Now' : d ? `${d}d ${h}h ${m}m` : `${h ? h + 'h ' : ''}${h || m ? m + 'm ' : ''}${s % 60}s`; };
function skyClock() {
  let began = false;
  for (const el of document.querySelectorAll('.sky-in')) { const was = el.textContent, is = timeTo(+el.dataset.t - Date.now()); if (is !== was) { el.textContent = is; began = began || is === 'Now'; } }
  if (began) render('sky'); // a pass has just started: say so, and put the moving dot on its path
}
function launchClock() { const el = $('sp-clock'); if (el && !el.dataset.hold && /^T/.test(el.textContent)) el.textContent = countdown(+el.dataset.t - Date.now()); }
function onTheSecond(fn) { setTimeout(() => { fn(); onTheSecond(fn); }, 1010 - (Date.now() % 1000)); }
// The world clock shares its line with the current category's pages; it only gets smaller when it would run into them.
let fitKey = ''; if (document.fonts) document.fonts.ready.then(() => { fitKey = ''; });
function fitWorld() {
  const w = $('world'), box = document.querySelector('header'), k = w.textContent.length + '|' + (CHANS[chan] ? chanId() + SCREENS.length : ''); if (k === fitKey) return; fitKey = k;
  const room = CHANS[chan] ? navRoom() : 0, edge = box.clientWidth - (room ? room + 30 : 0);
  let px = 21; w.style.fontSize = '';
  while (px > 12 && w.scrollWidth && w.offsetLeft + w.scrollWidth > edge) w.style.fontSize = --px + 'px';
}
// The extra clocks go by three letters: the usual code for a big city, otherwise the start of the name. A name of three letters or fewer stays as typed.
const CITY3 = { tokyo: 'TYO', 'new york': 'NYC', 'los angeles': 'LAX', 'san francisco': 'SFO', 'hong kong': 'HKG', honolulu: 'HNL', phoenix: 'PHX', dubai: 'DXB', shanghai: 'SHA', beijing: 'BJS', mumbai: 'BOM', kolkata: 'CCU', 'sao paulo': 'SAO', 'buenos aires': 'BUE', 'mexico city': 'MEX', moscow: 'MOW', rome: 'ROM', reykjavik: 'KEF', 'cape town': 'CPT', mountain: 'MTN' };
const clock3 = (name) => {
  const n = String(name).trim(), k = n.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), w = k.split(/[^\p{L}\p{N}]+/u).filter(Boolean); if (n.length <= 3 || !w.length) return n;
  return CITY3[w.join(' ').toLowerCase()] || (w.length > 2 ? w[0][0] + w[1][0] + w[2][0] : w.length === 2 ? w[0][0] + (w[1] + w[0].slice(1)).slice(0, 2) : w[0].slice(0, 3)).toUpperCase();
};
function tick() {
  const now = new Date();
  const hm = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).split(' ');
  $('clock').innerHTML = `${hm[0]}<span class="sec">${String(now.getSeconds()).padStart(2, '0')}</span><small>${hm[1] || ''}</small>`;
  $('date').textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  // World clock: UTC in 24-hour form, the rest in 12-hour, with the weekday when it is not today's here.
  const here = now.toLocaleDateString('en-US', { weekday: 'short' });
  $('world').innerHTML = (CFG.worldClock || []).map((z) => {
    const utc = z.tz === 'UTC', t = now.toLocaleTimeString('en-US', utc ? { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : { timeZone: z.tz, hour: 'numeric', minute: '2-digit' });
    const day = now.toLocaleDateString('en-US', { timeZone: z.tz, weekday: 'short' });
    return `<span>${esc(clock3(z.name))} <b>${utc ? t + 'Z' : t}</b>${day !== here ? ' ' + day : ''}</span>`;
  }).join('');
  fitWorld();
  if (!CFG.setup.done) return; // the setup message has no screens to rotate
  const dt = Math.min(5000, Date.now() - lastTick); lastTick = Date.now();
  if (alertUntil && Date.now() >= alertUntil) {
    alertUntil = 0;
    // Back from a plane alert: the screen gets the time it had left. With under 5 seconds left it is topped up to 5,
    // once; if that happens to the same screen a second time, the board just moves on.
    if (!paused && remaining < 5000) { if (bumped) return go(current + 1); remaining = 5000; bumped = true; }
    show();
  } else if (!paused && !alertUntil && !menuAt) { remaining -= dt; if (remaining <= 0) return go(current + 1); }
  drawGlass();
}
// With the touch bar showing, the board fits in the room above it.
function fit() { const bar = $('chanbar') ? $('chanbar').offsetHeight : 0, s = Math.min(innerWidth / 1920, (innerHeight - bar) / 1080); $('stage').style.transform = `translate(-50%,-50%) translateY(${-bar / 2}px) scale(${s})`; }
// The Christmas theme's string of lights along the top edge and the snow falling over the page. Nothing is on the page in other themes.
function festive({ lights: wantLights, snow: wantSnow }) {
  for (const id of ['lights', 'snow']) if ($(id)) $(id).remove();
  if (!wantLights && !wantSnow) return;
  const COLORS = ['#ff4d42', '#ffc83d', '#3fd46b', '#4aa8ff', '#fff1cf'], SWAG = 240, STEP = 48;
  let wire = 'M0 1', caps = ''; const lit = COLORS.map(() => '');
  for (let x = 0; x < 1920; x += SWAG) wire += `q${SWAG / 2} 16 ${SWAG} 0`;
  for (let x = STEP / 2, i = 0; x < 1920; x += STEP, i++) {
    const t = (x % SWAG) / SWAG, y = 1 + 32 * t * (1 - t), k = i % COLORS.length, at = `transform="translate(${x} ${y.toFixed(1)}) rotate(${(t - 0.5) * -22})"`, bulb = '<path d="M-4.5 5C-9 10 -7 17 0 21C7 17 9 10 4.5 5Z"';
    caps += `<g ${at}><rect x="-4" y="-1" width="8" height="7" rx="1.5" fill="#4f6b4a"/>${bulb} fill="${COLORS[k]}" opacity=".3"/></g>`;
    lit[k] += `<g ${at}><circle cy="12" r="22" fill="url(#lt${k})"/>${bulb} fill="${COLORS[k]}"/><ellipse cx="-2" cy="11" rx="1.6" ry="3.4" fill="#fff" opacity=".75"/></g>`;
  }
  const svg = (cls, style, inner) => `<svg class="${cls}" style="${style}" viewBox="0 0 1920 60" aria-hidden="true">${inner}</svg>`;
  const glow = (k) => `<radialGradient id="lt${k}"><stop stop-color="${COLORS[k]}" stop-opacity=".55"/><stop offset="1" stop-color="${COLORS[k]}" stop-opacity="0"/></radialGradient>`;
  // one layer per colour, so the colours fade in turn
  const lights = svg('', '', `<path d="${wire}" fill="none" stroke="#3c5a3f" stroke-width="2.5"/>${caps}`) + lit.map((g, k) => svg('lit', `animation-delay:${-k}s`, glow(k) + g)).join('');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const snow = Array.from({ length: 90 }, () => { // near flakes are bigger, brighter and quicker
    const near = Math.random() ** 1.6, size = 7 + near * 12, secs = rnd(17, 23) - near * 7, sway = () => rnd(-45, 45).toFixed(0) + 'px';
    return `<i style="left:${rnd(0, 1920).toFixed(0)}px;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;opacity:${(0.4 + near * 0.45).toFixed(2)};animation-duration:${secs.toFixed(1)}s;animation-delay:${rnd(-secs, 0).toFixed(1)}s;--a:${sway()};--b:${sway()};--c:${sway()}"></i>`;
  }).join('');
  $('stage').insertAdjacentHTML('beforeend', (wantLights ? `<div id="lights">${lights}</div>` : '') + (wantSnow ? `<div id="snow">${snow}</div>` : ''));
}
// A theme saved in settings is for every screen, so it isn't also remembered here; T then only tries one until the page reloads.
function setTheme(t) { if (!THEMES.includes(t)) t = 'dark'; document.body.className = t === 'dark' ? '' : 't-' + t; if (!CFG.theme.name) try { localStorage.setItem('theme', t); } catch (e) { /* private window */ } festive(t === 'christmas' ? CFG.theme : {}); }
// Hold the page that is up, or carry on. The remote's select and play-pause do this, and so does the touch bar's button.
function togglePause() { paused = !paused; show(); drawGlass(); }
addEventListener('resize', fit);
addEventListener('keydown', (e) => {
  if (!CFG || !CFG.setup.done) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const back = ['Escape', 'Backspace', 'GoBack', 'BrowserBack'].includes(e.key), ok = e.key === ' ' || e.key === 'Enter' || e.key === 'MediaPlayPause';
  if (/^Arrow/.test(e.key) || e.key === ' ' || (back && (chan || menuAt))) e.preventDefault();
  if (menuAt) { // the menu is up: the arrows move its highlight, select goes there, Back puts it away
    if (/^Arrow/.test(e.key)) menuMove(e.key.slice(5)); else if (back) menuClose(); else if (ok && !e.repeat) menuPick();
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { alertUntil = 0; go(current + (e.key === 'ArrowRight' ? 1 : -1)); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') menuOpen();
  else if (back) { if (chan) setChannel(0); }
  else if (ok && !e.repeat) togglePause();
  else if (e.key === 't') { const cur = document.body.className.replace('t-', '') || 'dark'; setTheme(THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length]); }
});

// Tapping or clicking a screen's name in the top bar goes straight to it (ends a plane alert too). Rotation carries on from there.
document.addEventListener('click', (e) => { const el = e.target.closest && e.target.closest('#nav [data-i]'); if (!el || !CFG) return; alertUntil = 0; go(+el.dataset.i); });
// Shown instead of the pages until setup finishes: starting up, waiting on a service that didn't answer, or a setting to fix.
function setupScreen({ error, kind, who }) {
  const cap = (t) => esc(t[0].toUpperCase() + t.slice(1));
  const [head, text] = !error ? ['Getting set up…', '']
    : kind === 'setting' ? ['Check a setting', cap(error) + '.<br>' + (CFG.canEdit ? 'Choose Settings at the bottom left to fix it.' : 'To fix it, open Big Board from the Home Assistant sidebar and choose Settings.')]
    : kind === 'wait' ? ['Waiting for ' + esc(who), 'It isn\'t answering yet. Your settings don\'t need changing.<br>Big Board keeps trying and will start by itself. If this lasts more than a few minutes, check the internet connection.']
    : ['Setup hit a problem', cap(error) + '.<br>Big Board keeps trying. The add-on\'s log has more.'];
  $('screens').innerHTML = `<div class="tile" style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:22px"><div class="num" style="font-size:96px">Big Board</div><div style="font-size:48px">${head}</div><div class="mut" style="font-size:34px;line-height:1.4;max-width:1200px">${text}</div></div>`;
}
function gear() { if (CFG.canEdit) $('stage').insertAdjacentHTML('beforeend', '<a id="gear" href="settings.html" title="Settings" aria-label="Settings"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg> Settings</a>'); }
(async function start() {
  fit();
  while (!CFG) { try { CFG = await (await fetch('api/config')).json(); } catch (e) { await new Promise((r) => setTimeout(r, 5000)); } } // the server may be restarting
  if (CFG.adsb && CFG.adsb.alertSeconds != null) ALERT_MS = CFG.adsb.alertSeconds * 1000;
  // first run: the server is still working out location, airport and so on (or something needs setting)
  if (!CFG.setup.done) {
    $('nav').innerHTML = ''; $('glass').style.display = 'none'; gear();
    setupScreen(CFG.setup); tick(); onTheSecond(tick);
    // keep the message current, and open the board as soon as setup finishes
    setInterval(async () => { try { const c = await (await fetch('api/config')).json(); if (c.setup.done || c.rev !== CFG.rev) location.reload(); else setupScreen(c.setup); } catch (e) { /* the server is restarting */ } }, 5000);
    return;
  }
  SCREENS = ALL_SCREENS.filter((x) => CFG.screens.includes(x[0])).map((x) => (x[0] === 'sports' ? [x[0], CFG.sports.short] : x[0] === 'lake' ? [x[0], 'Water'] : x[0] === 'spgame' ? [x[0], gameName()] : x));
  SCREENS_MAIN = SCREENS; buildChannels();
  // the METARs map's base: satellite (dark), or a light chart-style or sectional map
  if (CFG.metarMap !== 'satellite') { for (const id of ['m-cats', 'm-delays']) { const m = $(id); m.classList.add('light', 'm-' + CFG.metarMap); m.querySelector('img.dim').src = 'img/base-us-' + CFG.metarMap; m.insertAdjacentHTML('beforeend', '<div class="credit">Map: Esri, US National Park Service</div>'); } }
  document.documentElement.style.setProperty('--team', CFG.sports.color);
  const rgb = (h) => { const m = h.replace('#', '').match(/^(..)(..)(..)$/); return m ? m.slice(1).map((x) => parseInt(x, 16)).join(',') : '47,74,109'; };
  document.documentElement.style.setProperty('--team-rgb', rgb(CFG.sports.color));
  const q = new URLSearchParams(location.search); let saved = null; try { saved = localStorage.getItem('theme'); } catch (e) { /* ignore */ }
  setTheme(q.get('theme') || CFG.theme.name || saved || 'dark');
  const wantCh = CHANS.findIndex((c) => c.id === (q.get('channel') || (q.has('screen') ? 'main' : CFG.startChannel))); if (wantCh > 0) { chan = wantCh; SCREENS = CHANS[chan].list; }
  if (q.has('screen')) { const want = q.get('screen') === 'fsu' ? 'sports' : q.get('screen'); current = Math.max(0, SCREENS.findIndex((s) => s[0] === want)); paused = true; }
  else resumeAt();
  gear();
  flipTotal = remaining = screenMs(SCREENS[current][0]); show(); tick(); onTheSecond(tick);
  startChannels(); startTouchBar();
  every('weather', CFG.hasStation ? 30 : 300); // your own station has a new reading every minute
  if (CFG.elsewhereCount) every('elsewhere', 600); if (CFG.hasCalendars) every('trips', 600); if (CFG.screens.some((x) => /^snow/.test(x))) every('snow', 1800); every('moon', 3600); every('tides', 300); if (CFG.screens.includes('tides')) every('flow', 1800); every('metars', 300); if (CFG.screens.includes('delays')) every('delays', 120); if (CFG.screens.includes('space')) { every('launches', 60); every('sky', 600); onTheSecond(launchClock); onTheSecond(skyClock); } every('climate', 43200); every('lake', 900); every('lakeyear', 1800); every('wxhist', 900); every('sports', 600); if (CFG.screens.includes('sports')) every('games', 30);
  R.radar(); setInterval(R.radar, 300000);
  setInterval(() => render('moon'), 30000); // keeps the sunset countdown and the sun's place in the sky current
  setInterval(() => render('sports'), 30000); // keeps the next-game countdown current
  every('planes', CFG.adsb.configured ? (CFG.adsb.poll || 2) : 3600);
  if (CFG.adsb.configured) setInterval(() => { if (S.planes && S.planes.planes && Date.now() - (S.planesTick || 0) > 900) document.querySelectorAll('[data-psvg]').forEach((el) => { if (!el.offsetParent) return; const [w, h, b, m, hx] = el.dataset.psvg.split(','); el.innerHTML = planeSvg(+w, +h, b === '1', m || '', hx || null); }); }, 1000); // redraw each second so the arrows move between updates, unless an update just did
})();
