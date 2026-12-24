'use strict';
// The Space page: rocket launches (The Space Devs' Launch Library), and when the space station or a fresh
// string of internet satellites can be seen from home (orbits from CelesTrak, worked out here with satellite.js).
const fs = require('fs'), path = require('path'), sat = require('./vendor/satellite.min.js');
const RAD = Math.PI / 180, DONE = /^(Success|Failure|Partial Failure)$/;

const SITES = { cape: ['Cape Canaveral', [12, 27]], starbase: ['Starbase, Texas', [143]], vandenberg: ['Vandenberg, California', [11]], wallops: ['Wallops, Virginia', [21]] };

module.exports = ({ dataDir, getJson, home, hourly, sites }) => {
  // ---- launches ----
  const file = path.join(dataDir, 'launches.json');
  let L = null, busy = null, failedAt = 0; try { L = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first run */ }
  // Launches from the sites picked in settings are read on their own, so they never get crowded out; the rest of the world is read hourly.
  // The feed allows 15 reads an hour. Once an hour is plenty until one of yours is within the hour; then every few minutes,
  // to follow holds, new liftoff times and scrubs, and for a while after it until the result is in.
  function nextRead(list, now) {
    let wait = 3600;
    for (const x of list) {
      if (!x.exact || DONE.test(x.status)) continue;
      const m = (x.t - now) / 60000;
      wait = Math.min(wait, m > 60 ? Math.max(60, (m - 60) * 60) : m > 15 ? 420 : m > -20 ? 300 : m > -180 ? 900 : 3600);
    }
    return wait;
  }
  const slim = (r, was) => {
    const t = Date.parse(r.net), pr = (r.net_precision || {}).name || '', loc = r.pad.location.name, img = r.image, st = ((r.rocket || {}).launcher_stage || [])[0], ups = r.updates || [];
    const [rocket, mission] = r.name.split(' | '), old = was && was.id === r.id ? was : null, land = st && st.landing && st.landing.landing_location;
    const o = { id: r.id, t, exact: /^(Second|Minute)$/.test(pr), day: /^(Second|Minute|Hour|Morning|Afternoon|Day)$/.test(pr), open: Date.parse(r.window_start), close: Date.parse(r.window_end), status: r.status.abbrev, rocket: rocket.replace(/ Block 5$/, ''), mission: mission || '', who: (r.launch_service_provider || {}).name || '', about: ((r.mission || {}).description || '').split('\n')[0],
      where: loc.replace(/, USA$/, '').replace(/^Rocket Lab Launch Complex.*, /, '').replace("People's Republic of ", '').replace(' SFS', '').replace(' SFB', ''), pad: r.pad.name, us: /USA$/.test(loc), pr, odds: r.probability, booster: st && st.launcher && st.launcher.serial_number ? { id: st.launcher.serial_number, flight: st.launcher_flight_number, land: land ? land.name : null } : null,
      note: ups[0] ? { text: ups[0].comment, at: ups[0].created_on } : null, live: !!r.webcast_live,
      photo: img && img.credit && /^CC/.test((img.license || {}).name || '') ? { url: img.image_url, credit: img.credit } : null };
    if (old) { if (old.exact && o.exact && Math.abs(old.t - t) >= 60000) o.moved = { from: old.t, at: Date.now() }; else if (old.moved && Date.now() - old.moved.at < 6 * 3600000) o.moved = old.moved; }
    return o;
  };
  async function launches() {
    const now = Date.now();
    const ids = sites().flatMap((k) => (SITES[k] || [0, []])[1]).join(','); if (L && L.ids !== ids) L = null;
    if (L && (now - L.at < nextRead(L.mine, L.at) * 1000 || now - failedAt < 300000)) return L;
    if (!busy) busy = (async () => {
      try {
        const read = async (q) => { const j = await getJson('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?mode=detailed&' + q); if (!Array.isArray(j.results)) throw new Error('the launch feed changed'); return j.results; };
        const P = L || { mine: [], world: [], worldAt: 0 }, old = new Map([...P.world, ...P.mine].map((x) => [x.id, x])), keep = (rs) => rs.map((r) => slim(r, old.get(r.id)));
        const list = ids ? keep(await read('limit=16&location__ids=' + ids)) : []; let world = P.world, worldAt = P.worldAt;
        if (now - worldAt > 3500000) try { world = keep(await read('limit=20')); worldAt = now; } catch (e) { if (!ids) throw e; }
        // one that has just flown drops off the feed's list after a while; keep its result up for six hours
        for (const x of P.mine) if (DONE.test(x.status) && now - x.t < 6 * 3600000 && !list.some((y) => y.id === x.id)) list.unshift(x);
        L = { at: now, ids, mine: list, world: world.filter((x) => !list.some((y) => y.id === x.id)), worldAt }; try { fs.writeFileSync(file, JSON.stringify(L)); } catch (e) { /* optional */ }
      } catch (e) { failedAt = now; if (!L) throw e; } finally { busy = null; }
      return L;
    })();
    return busy;
  }

  // ---- what can be seen from home ----
  const orbFile = path.join(dataDir, 'orbits.json');
  let O = null; try { O = JSON.parse(fs.readFileSync(orbFile, 'utf8')); } catch (e) { /* first run */ }
  async function orbits() { // CelesTrak asks for no more than one read of each list every two hours
    if (O && Date.now() - O.at < 6 * 3600000) return O;
    try {
      const get = (q) => getJson('https://celestrak.org/NORAD/elements/gp.php?' + q + '&FORMAT=json');
      const [iss, recent] = [await get('CATNR=25544'), await get('GROUP=last-30-days').catch(() => (O ? O.recent : []))];
      O = { at: Date.now(), iss: iss[0], recent: recent.filter((x) => /^(STARLINK|KUIPER)/.test(x.OBJECT_NAME)) }; try { fs.writeFileSync(orbFile, JSON.stringify(O)); } catch (e) { /* optional */ }
    } catch (e) { if (!O) throw e; O.at = Date.now() - 5.5 * 3600000; }
    return O;
  }
  function sunDir(d) { // unit vector to the sun, good to a hundredth of a degree
    const n = d.getTime() / 86400000 + 2440587.5 - 2451545, g = (357.528 + 0.9856003 * n) * RAD, l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD;
    return [Math.cos(l), Math.cos(e) * Math.sin(l), Math.sin(e) * Math.sin(l)];
  }
  function look(rec, d, obs) {
    const pv = sat.propagate(rec, d); if (!pv || !pv.position) return null;
    const g = sat.gstime(d), p = pv.position, a = sat.ecfToLookAngles(obs, sat.eciToEcf(p, g)), s = sunDir(d);
    const along = p.x * s[0] + p.y * s[1] + p.z * s[2], off = Math.sqrt(Math.max(0, p.x * p.x + p.y * p.y + p.z * p.z - along * along));
    const lst = g + obs.longitude, up = [Math.cos(obs.latitude) * Math.cos(lst), Math.cos(obs.latitude) * Math.sin(lst), Math.sin(obs.latitude)], sunUp = Math.asin(up[0] * s[0] + up[1] * s[1] + up[2] * s[2]) / RAD;
    return { el: a.elevation / RAD, az: (a.azimuth / RAD + 360) % 360, lit: along > 0 || off > 6378, dark: sunUp < -6 };
  }
  // passes that can really be seen: up at least 15 degrees, in sunlight, with the sky here dark enough
  function passes(rec, obs, days, from) {
    const out = [], end = from + days * 86400000; let cur = null;
    for (let t = from; t < end; t += cur ? 10000 : 30000) {
      const q = look(rec, new Date(t), obs); if (!q) return out;
      if (q.el > 10 && q.lit && q.dark) { if (!cur) cur = { start: t, track: [] }; cur.track.push([Math.round(q.az * 10) / 10, Math.round(q.el * 10) / 10]); cur.end = t; }
      else if (cur) {
        const peak = cur.track.reduce((m, x) => (x[1] > m[1] ? x : m)); if (peak[1] >= 15 && cur.end - cur.start >= 60000) out.push({ ...cur, max: Math.round(peak[1]), dir: Math.round(peak[0]), fades: q.el > 10 && !q.lit });
        cur = null; t += 60000;
      }
      if (!cur && q.el < -25) t += 240000; // well below the horizon: skip ahead
    }
    return out;
  }
  let V = null;
  async function sky() {
    if (V && Date.now() - V.at < 1800000 && !(V.list[0] && V.list[0].end < Date.now())) return V;
    const o = await orbits(), h = home(), obs = { latitude: h.lat * RAD, longitude: h.lon * RAD, height: 0.03 }, now = Date.now(), list = [], trains = [];
    for (const p of passes(sat.json2satrec(o.iss), obs, 10, now)) list.push({ kind: 'iss', name: 'Space Station', ...p });
    const groups = {}; for (const x of o.recent) (groups[x.OBJECT_ID.slice(0, 8)] = groups[x.OBJECT_ID.slice(0, 8)] || []).push(x);
    for (const [id, g] of Object.entries(groups)) {
      if (g.length < 8) continue;
      // how strung out they are along their shared orbit, in minutes from first to last
      const at = g.map((x) => { const r = sat.json2satrec(x), pv = sat.propagate(r, new Date(now)); if (!pv || !pv.position) return null; const p = pv.position, i = x.INCLINATION * RAD, R = Math.hypot(p.x, p.y, p.z), u = Math.asin(Math.max(-1, Math.min(1, p.z / R / Math.sin(i)))); return { r, u: ((pv.velocity.z >= 0 ? u : Math.PI - u) / RAD + 360) % 360, alt: R - 6371 }; }).filter(Boolean).sort((a, b) => a.u - b.u);
      if (at.length < 8) continue;
      let gap = 0, lead = at.length - 1; at.forEach((x, i) => { const n = at[(i + 1) % at.length], w = (n.u - x.u + 360) % 360; if (w > gap) { gap = w; lead = i; } });
      const span = (360 - gap) / 360 * 92, name = /^KUIPER/.test(g[0].OBJECT_NAME) ? 'Amazon Leo' : 'Starlink';
      if (span > 12) continue; // spread too far apart to look like a train
      trains.push({ id, name, count: at.length, minutes: Math.round(span * 10) / 10, alt: Math.round(at[lead].alt) });
      for (const p of passes(at[lead].r, obs, 5, now)) list.push({ kind: 'train', name: name + ' train', count: at.length, spread: Math.round(span * 10) / 10, ...p });
    }
    list.sort((a, b) => a.start - b.start);
    try { const f = await hourly(); for (const p of list) { const w = f.hours.find((x) => { const t = Date.parse(x.t); return p.start >= t && p.start < t + 3600000; }); if (w) p.sky = w.sky; } } catch (e) { /* no forecast: the passes still show */ }
    return (V = { at: now, orbitsAt: o.at, list: list.slice(0, 12), trains });
  }
  return { SITES, launches, sky, nextRead, slim, passes, orbits };
};
