// Channels: the Main rotation, plus Weather and Sports channels that stay up until you leave them.
// Remote or keyboard: left/right change page, up/down open the menu, play-pause (or Space, or select) holds the page,
// Back (Escape or Backspace) returns to Main. In the menu, left/right pick the channel, up/down the page, select goes there. Loaded after app.js and shares its helpers.
const EXTRA = [['wradar', 'Radar'], ['whour', 'Forecast'], ['walert', 'Alerts'], ['wyear', 'Year'], ['splive', 'Live'], ['spover', 'Overview'], ['spwatch', 'Watch list'], ['spgame', 'Game']];
function addScreen(id) { if ($('s-' + id)) return; const el = document.createElement('section'); el.id = 's-' + id; el.className = 'screen' + (id === 'wradar' ? ' split' : ''); $('screens').appendChild(el); }
EXTRA.forEach(([id]) => addScreen(id));
$('stage').insertAdjacentHTML('beforeend', '<div id="toast" aria-live="polite"></div>');
let LG = []; // the league scoreboards chosen in settings
let CHANS = [], chan = 0, toastT = 0;
const chanId = () => (CHANS[chan] || { id: 'main' }).id;
const gameName = () => (CFG.sports.short === 'Sports' ? '' : CFG.sports.short + ' ') + 'Game';
function buildChannels() {
  if (!LG.length && CFG.boards.length) { LG = CFG.boards.map((b) => b[0]); for (const b of CFG.boards) { EXTRA.push(b); addScreen(b[0]); R['scores-' + b[0]] = () => { board(b[0]); refreshSports(); }; } EXTRA.find((x) => x[0] === 'spgame')[1] = gameName(); }
  const has = (id) => SCREENS_MAIN.find((s) => s[0] === id), pick = (...ids) => ids.map((id) => has(id) || EXTRA.find((x) => x[0] === id)).filter(Boolean);
  const own = ['today', 'snow', 'snow2', 'wx', 'wx2', 'lake'].filter(has);
  // which category each page sits under; pages of one category stay together
  const G = (o) => Object.fromEntries(Object.entries(o).flatMap(([n, ids]) => ids.map((id) => [id, n]))), together = (c) => { const order = Object.values(c.groups).filter((g, i, a) => a.indexOf(g) === i), at = (s) => order.indexOf(c.groups[s[0]]); return { ...c, list: c.list.map((s, i) => [s, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map((x) => x[0]) }; };
  CHANS = [{ id: 'main', name: 'Main', list: SCREENS_MAIN.filter((s) => (s[0] !== 'splive' || liveShows()) && (s[0] !== 'spwatch' || watching) && (s[0] !== 'spgame' || gameFresh)).flatMap((s) => (s[0] === 'spteam' ? teamPages() : s[0] === 'spover' ? [overPage()] : [s])), groups: G({ Home: ['home'], Aviation: ['planes', 'cats', 'delays'], Space: ['space'], Weather: ['radar', 'today', 'wx', 'wx2', 'lake', 'tides', 'snow', 'snow2'], Sports: ['splive', 'spover', ...teamPages().map((s) => s[0]), 'spgame', 'spwatch', 'sports'] }) },
    { id: 'weather', name: 'Weather', list: [...pick('wradar', 'whour', 'walert'), ...pick(...own), ...(CFG.hasYear ? pick('wyear') : [])], groups: G({ Now: ['wradar', 'whour', 'walert', 'today', 'snow', 'snow2'], History: ['wx', 'wx2', 'lake', 'wyear'] }) },
    { id: 'sports', name: 'Sports', list: sportsList(pick), groups: G({ 'On now': ['splive'], 'My teams': ['spover', ...teamPages().map((s) => s[0]), 'spwatch', 'spgame', 'sports'], Scores: LG }) }].map(together);
}
// The Live page is in the list while games are on or about to start. It is not pulled out from under anyone looking at it: it goes once the board moves on.
const liveShows = () => !S.live || S.live.count + S.live.soonCount > 0 || (!!SCREENS[current] && SCREENS[current][0] === 'splive');
// Main has the game page while a game is on and for ten days after, as long as a season's page stays. The Sports channel always has it.
let gameFresh = false; // waits for the first answer
const GAME_DAYS = 10;
// a page for each sport the main team has in season; before the first answer there are none
const TEAM_TAB = { cfb: 'Football', cbb: 'M', wcbb: 'W', cbase: 'Baseball', csoft: 'Softball', wsoc: 'W', msoc: 'M', vball: 'Volleyball' };
let inSeason = [];
const teamPages = () => { const T = inSeason; return T.map((t) => ['spteam-' + t.league, t.kind === 'basketball' || t.kind === 'soccer' ? (T.filter((x) => x.kind === t.kind).length > 1 ? TEAM_TAB[t.league] + ' ' : '') + t.kind[0].toUpperCase() + t.kind.slice(1) : TEAM_TAB[t.league]]); };
// The top team has the overview to itself and everyone else followed is on the watch list. With only one of the two, one page has them all.
let topOver = false, watching = false; // both wait for the first answer
const overPage = () => ['spover', topOver && CFG.sports.short !== 'Sports' ? CFG.sports.short + ' overview' : 'Overview'];
// leagues with nothing on now, coming up or just finished are left out
function sportsList(pick) {
  const l = [...pick(...(liveShows() ? ['splive'] : [])), ...(CFG.hasTeams ? [overPage()] : []), ...teamPages(), ...pick(...(CFG.hasTeams ? [...(watching ? ['spwatch'] : []), 'spgame'] : []), ...LG.filter((k) => !S['scores-' + k] || (S['scores-' + k].games || []).length), 'sports')];
  return l.length ? l : [['spover', 'Overview']];
}
function setChannel(n, screen) {
  chan = (n + CHANS.length) % CHANS.length; SCREENS = CHANS[chan].list; alertUntil = 0; paused = false;
  if (chanId() === 'weather') ['alerts', 'hourly', 'wxyear'].forEach((k) => !S[k] && load(k));
  if (chanId() === 'sports') loadScores(true);
  go(Math.max(0, screen ? SCREENS.findIndex((s) => s[0] === screen) : 0));
}
// The big menu: every channel with its pages, and a highlight that the arrows move. Left alone, it goes to the highlighted page.
let menuAt = null; // { c: channel, p: page } while the menu is up
const MENU_MS = 7000;
const CH_ICON = { main: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>', weather: '<path d="M7 15a4 4 0 0 1 .6-8 5.5 5.5 0 0 1 10.6 1.6A3.3 3.3 0 0 1 17.6 15zM8 18l-1 3M12.5 18l-1 3M17 18l-1 3"/>', sports: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5H4c0 3 1 5 3.4 5.4M17 5h3c0 3-1 5-3.4 5.4M12 14v4M8 21h8M9.5 18h5"/>' };
function menuOpen() { menuAt = { c: chan, p: current, moved: false }; menuDraw(); }
function menuMove(dir) {
  const m = menuAt; m.moved = true;
  if (dir === 'Left' || dir === 'Right') { m.c = (m.c + (dir === 'Right' ? 1 : -1) + CHANS.length) % CHANS.length; m.p = m.c === chan ? current : 0; }
  else { const n = CHANS[m.c].list.length; m.p = (m.p + (dir === 'Down' ? 1 : -1) + n) % n; }
  menuDraw();
}
function menuClose() { menuAt = null; clearTimeout(toastT); $('toast').classList.remove('on'); }
function menuPick() {
  const { c, p } = menuAt, s = CHANS[c].list[Math.min(p, CHANS[c].list.length - 1)][0]; menuClose(); paused = false; // picking from the menu always leaves the pages turning
  if (c !== chan) setChannel(c, s); else { alertUntil = 0; go(Math.max(0, SCREENS.findIndex((x) => x[0] === s))); }
}
function menuDraw() {
  const t = $('toast');
  t.innerHTML = `<div class="mn-row">${CHANS.map((c, i) => `<div class="mn-ch ${i === menuAt.c ? 'on' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${CH_ICON[c.id]}</svg><div class="mn-name">${c.name}</div><div class="mn-pages" style="grid-template-rows:repeat(${Math.ceil(c.list.length / 2)},auto)">${c.list.map((p, k) => `<span class="${i === menuAt.c && k === menuAt.p ? 'on' : i === chan && k === current ? 'here' : ''}">${esc(p[1])}</span>`).join('')}</div></div>`).join('')}</div><div class="mn-help"><span>◀ ▶ channel</span><span>▲ ▼ page</span><span>● go</span></div>`;
  t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => { if (menuAt && menuAt.moved) menuPick(); else menuClose(); }, MENU_MS);
}
// Touch screens have no arrow keys for the menu, so they get a bar under the board with a button for each channel and one to pause. It is there from the
// start when a tablet or phone opens the board through Home Assistant; anywhere else it waits for the first touch, so a TV never shows it.
function startTouchBar() {
  if (CFG.canEdit && matchMedia('(any-pointer: coarse)').matches) touchBar();
  else addEventListener('touchstart', touchBar, { once: true, passive: true });
}
function touchBar() {
  if ($('chanbar')) return;
  document.body.insertAdjacentHTML('beforeend', `<div id="chanbar" role="group" aria-label="Channels and pause">${CHANS.map((c, i) => `<button type="button" data-c="${i}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CH_ICON[c.id]}</svg>${c.name}</button>`).join('')}<button type="button" id="holdbtn"></button></div>`);
  $('chanbar').addEventListener('click', (e) => { if (e.target.closest('#holdbtn')) return togglePause(); const b = e.target.closest('[data-c]'); if (!b) return; if (menuAt) menuClose(); setChannel(+b.dataset.c); });
  touchBarMark(); fit();
}
function touchBarMark() {
  const h = $('holdbtn'); if (!h) return;
  document.querySelectorAll('#chanbar [data-c]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.c === chan));
  if (h.dataset.held === String(paused)) return; h.dataset.held = paused; // says what a tap will do
  const does = paused ? 'Resume' : 'Pause'; h.setAttribute('aria-label', does);
  h.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${paused ? '<path d="M7 4.5v15l12-7.5z"/>' : '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'}</svg><span>${does}</span>`;
}
// a followed team is playing, by whichever read has it: the game page's own, the overview's or the season pages'
const gameOn = () => ((S.game && S.game.games) || []).some((g) => g.state === 'in') || ((S.overview && S.overview.teams) || []).some((t) => t.live) || inSeason.some((t) => t.live);
let scoresAt = 0;
function loadScores(now) { if (!now && Date.now() - scoresAt < 25000) return; scoresAt = Date.now(); load('live'); LG.forEach((k) => load('scores-' + k)); if (CFG.hasTeams) { load('overview'); load('game'); load('season'); } }
// a league that empties or fills changes the page list, and so does the Live page, on Main too; the page on screen stays put
function refreshSports() {
  const c = CHANS.find((x) => x.id === 'sports'); if (!c) return;
  const at = chanId() !== 'weather' && SCREENS[current] ? SCREENS[current][0] : null, was = SCREENS.map((s) => s[0]).join();
  buildChannels(); if (at === null) return;
  SCREENS = CHANS[chan].list; if (SCREENS.map((s) => s[0]).join() === was) return;
  const i = SCREENS.findIndex((s) => s[0] === at);
  if (i < 0) go(0); else { current = i; if (!alertUntil) show(); }
}
function startChannels() {
  const r = CFG.region, m = $('s-wradar');
  m.innerHTML = `<div class="map" id="m-wradar"><img class="full" src="img/base-region" alt=""><div id="loop"></div><img class="full lines" src="img/lines-region" alt=""><svg class="full" id="wr-over" viewBox="0 0 1480 880"></svg><div id="wr-time" class="num"></div><div id="wr-note"></div></div><aside id="a-wradar"></aside>`;
  every('alerts', 60); every('hourly', 900); if (CFG.hasYear) every('wxyear', 21600);
  loadScores(true); setInterval(() => { if (chanId() === 'sports') loadScores(); else { if (CFG.screens.includes('spover') || CFG.screens.includes('spwatch')) load('overview'); if (CFG.screens.includes('spteam') && (SCREENS[current][0].startsWith('spteam') || inSeason.some((t) => t.live))) load('season'); if (CFG.screens.includes('spgame') && (SCREENS[current][0] === 'spgame' || gameOn())) load('game'); if (CFG.screens.includes('splive') && (onLive() || ++liveSkips % 4 === 0)) load('live'); } }, 30000); setInterval(() => { if (chanId() !== 'sports') loadScores(); }, 600000);
  loadLoop(); setInterval(loadLoop, 60000); setInterval(stepLoop, 450);
}

// ---------- close-up radar loop: the last hour, a picture every 5 minutes ----------
// Every picture in a loop comes from one source (the server says which). When that changes, or a new picture is due, the old
// loop keeps playing until the new one has loaded.
let frames = [], fi = 0, hold = 0, loopKey = '', loopBusy = false, loopDown = false;
async function loadLoop() {
  if (chanId() !== 'weather' || loopBusy) return; loopBusy = true;
  try {
    const s = await (await fetch('api/radarloop')).json(); if (s.error) return; // still starting up
    loopDown = !s.id; const note = $('wr-note');
    if (note) { note.textContent = loopDown ? 'No radar source is answering' : s.skipped.length ? `From ${s.source} (${s.skipped.join(', ')} not answering)` : ''; note.className = loopDown ? 'bad' : ''; }
    if (loopDown) { if (frames.length && Date.now() - frames[frames.length - 1].t > 3600000) showFrames([]); loopKey = ''; return; } // an hour-old loop is worse than none
    const end = Math.floor((Date.now() - 6 * 60000) / 300000) * 300000, key = s.id + end; if (key === loopKey && frames.some((f) => f.ok)) return; loopKey = key;
    const old = new Map(frames.filter((f) => f.ok && f.src === s.id).map((f) => [f.t, f])), waits = [];
    const next = Array.from({ length: 13 }, (_, i) => end - (12 - i) * 300000).map((t) => {
      if (old.has(t)) return old.get(t);
      const im = new Image(), f = { t, im, src: s.id, ok: false }; im.className = 'full'; im.alt = '';
      waits.push(new Promise((done) => { im.onload = () => { f.ok = true; done(); }; im.onerror = done; }));
      im.src = `img/radar-loop?s=${s.id}&t=` + new Date(t).toISOString().slice(0, 16); return f;
    });
    if (frames.some((f) => f.ok)) { await Promise.all(waits); if (!next.some((f) => f.ok)) { loopKey = ''; return; } }
    showFrames(next);
  } catch (e) { /* the board's own server is away; try again in a minute */ } finally { loopBusy = false; }
}
function showFrames(list) { frames = list; const box = $('loop'); if (box) box.replaceChildren(...frames.map((f) => f.im)); fi = 0; hold = 0; }
function stepLoop() {
  if (!$('s-wradar').classList.contains('on')) return;
  if (!frames.length && !loopDown) loadLoop();
  const ok = frames.filter((f) => f.ok); $('wr-time').hidden = !ok.length && loopDown; if (!ok.length) { $('wr-time').textContent = 'Loading radar…'; return; }
  if (hold > 0) { hold--; return; }
  fi = (fi + 1) % ok.length; ok.forEach((f, i) => { f.im.style.opacity = i === fi ? 1 : 0; });
  $('wr-time').textContent = time(ok[fi].t) + (fi === ok.length - 1 ? ' · latest' : ''); if (fi === ok.length - 1) hold = 4;
}
const wWhere = (w) => (w.miles === 0 ? 'here' : `${w.miles} mi ${compass(w.bearing)}`);
// a watch means it could happen; it never gets the red kept for a tornado warning
const WATCH = { 'Tornado Watch': 'Tornadoes are possible. Know where you will shelter, and be ready to go if a warning is issued.', 'Severe Thunderstorm Watch': 'Severe storms are possible. Be ready to go inside if a warning is issued.', 'Flash Flood Watch': 'Flash flooding is possible.' };
const wColor = (e) => (/Tornado Watch/.test(e) ? '#ffa726' : /Tornado/.test(e) ? '#ff3b3b' : /Thunder/.test(e) ? '#ffd400' : /Flood/.test(e) ? '#41e06a' : '#ff9f43');
const until = (t) => { const d = new Date(t); return (d.toDateString() === new Date().toDateString() ? '' : dayName(d) + ' ') + time(d); };
const CITIES = 'Albany,31.58,-84.16|Albany,42.65,-73.75|Albuquerque,35.08,-106.65|Apalachicola,29.73,-84.98|Asheville,35.60,-82.55|Atlanta,33.75,-84.39|Augusta,33.47,-81.97|Austin,30.27,-97.74|Baltimore,39.29,-76.61|Baton Rouge,30.45,-91.19|Billings,45.78,-108.50|Birmingham,33.52,-86.80|Bismarck,46.81,-100.78|Boise,43.62,-116.20|Boston,42.36,-71.06|Brunswick,31.15,-81.49|Buffalo,42.89,-78.88|Burlington,44.48,-73.21|Cedar Key,29.14,-83.04|Charleston,32.78,-79.93|Charlotte,35.23,-80.84|Chattanooga,35.05,-85.31|Cheyenne,41.14,-104.82|Chicago,41.88,-87.63|Cincinnati,39.10,-84.51|Cleveland,41.50,-81.69|Colorado Springs,38.83,-104.82|Columbia,34.00,-81.03|Columbus,32.46,-84.99|Columbus,39.96,-83.00|Dallas,32.78,-96.80|Daytona Beach,29.21,-81.02|Denver,39.74,-104.99|Des Moines,41.59,-93.62|Destin,30.39,-86.50|Detroit,42.33,-83.05|Dothan,31.22,-85.39|El Paso,31.76,-106.49|Eugene,44.05,-123.09|Fargo,46.88,-96.79|Flagstaff,35.20,-111.65|Fort Collins,40.59,-105.08|Fort Myers,26.64,-81.87|Fresno,36.74,-119.79|Gainesville,29.65,-82.32|Greenville,34.85,-82.39|Hartford,41.77,-72.67|Houston,29.76,-95.37|Indianapolis,39.77,-86.16|Jackson,32.30,-90.18|Jacksonville,30.33,-81.66|Kansas City,39.10,-94.58|Knoxville,35.96,-83.92|Lake City,30.19,-82.64|Las Vegas,36.17,-115.14|Little Rock,34.75,-92.29|Los Angeles,34.05,-118.24|Louisville,38.25,-85.76|Lubbock,33.58,-101.86|Macon,32.84,-83.63|Marianna,30.77,-85.23|Memphis,35.15,-90.05|Miami,25.76,-80.19|Milwaukee,43.04,-87.91|Minneapolis,44.98,-93.27|Mobile,30.69,-88.04|Montgomery,32.37,-86.30|Nashville,36.16,-86.78|New Orleans,29.95,-90.07|New York,40.71,-74.01|Norfolk,36.85,-76.29|Ocala,29.19,-82.14|Oklahoma City,35.47,-97.52|Omaha,41.26,-95.94|Orlando,28.54,-81.38|Panama City,30.16,-85.66|Pensacola,30.42,-87.22|Perry,30.12,-83.58|Philadelphia,39.95,-75.17|Phoenix,33.45,-112.07|Pittsburgh,40.44,-80.00|Portland,43.66,-70.26|Portland,45.52,-122.68|Pueblo,38.25,-104.61|Raleigh,35.78,-78.64|Rapid City,44.08,-103.23|Reno,39.53,-119.81|Richmond,37.54,-77.44|Sacramento,38.58,-121.49|Salt Lake City,40.76,-111.89|San Antonio,29.42,-98.49|San Diego,32.72,-117.16|San Francisco,37.77,-122.42|San Jose,37.34,-121.89|Savannah,32.08,-81.09|Seattle,47.61,-122.33|Shreveport,32.53,-93.75|Sioux Falls,43.55,-96.73|Spokane,47.66,-117.43|St. Louis,38.63,-90.20|Tallahassee,30.44,-84.28|Tampa,27.95,-82.46|Thomasville,30.84,-83.98|Tucson,32.22,-110.97|Tulsa,36.15,-95.99|Valdosta,30.83,-83.28|Washington,38.91,-77.04|West Palm Beach,26.71,-80.06|Wichita,37.69,-97.34'.split('|').map((x) => { const p = x.split(','); return [p[0], +p[1], +p[2]]; });

R.wradar = () => {
  const b = CFG.region, X = (lon) => (lon - b.w) / (b.e - b.w) * 1480, Y = (lat) => (b.n - lat) / (b.n - b.s) * 880, A = S.alerts || {}, near = A.near || [];
  const halo = 'stroke="#000" stroke-width="5" stroke-opacity=".8" paint-order="stroke"';
  const cities = CITIES.filter((c) => c[2] > b.w && c[2] < b.e && c[1] > b.s && c[1] < b.n).map((c) => { const x = X(c[2]), y = Y(c[1]), r = x > 1300; return `<circle cx="${x}" cy="${y}" r="4" fill="#fff" stroke="#000" stroke-width="2"/><text x="${x + (r ? -10 : 10)}" y="${y + 7}" text-anchor="${r ? 'end' : 'start'}" font-size="22" font-weight="600" fill="#fff" ${halo}>${c[0]}</text>`; }).join('');
  const poly = near.slice().reverse().map((w) => `<polygon points="${w.ring.map(([lo, la]) => X(lo).toFixed(1) + ',' + Y(la).toFixed(1)).join(' ')}" fill="${wColor(w.event)}" fill-opacity=".12" stroke="#000" stroke-width="7"/><polygon points="${w.ring.map(([lo, la]) => X(lo).toFixed(1) + ',' + Y(la).toFixed(1)).join(' ')}" fill="none" stroke="${wColor(w.event)}" stroke-width="4"/>`).join('');
  $('wr-over').innerHTML = poly + cities + `<circle cx="${X(CFG.home.lon)}" cy="${Y(CFG.home.lat)}" r="9" fill="var(--acc)" stroke="#000" stroke-width="3"/>`;
  const mine = A.home || [];
  $('a-wradar').innerHTML = `<div class="card"><div class="lab">At home</div>${A.error ? '<div class="err">Alerts not answering. Check another source.</div>' : !S.alerts ? '<div class="mut">Checking…</div>' : mine.length ? mine.slice(0, 3).map((a) => `<div><div class="num" style="font-size:32px;color:${wColor(a.event)}">${esc(a.event)}</div><div class="mut" style="font-size:22px">until ${until(a.ends)}</div></div>`).join('') : '<div style="font-size:26px">No alerts</div>'}</div>
    <div class="card grow" style="overflow:hidden"><div class="lab">Warnings on the map</div>${A.error || (S.alerts && !A.warningsKnown) ? '<div class="err">Not available right now</div>' : near.length ? near.slice(0, 7).map((w) => `<div><div style="font-size:24px;font-weight:600;color:${wColor(w.event)}">${esc(w.event.replace('Severe Thunderstorm', 'Severe storm').replace(' Warning', ''))}</div><div class="mut" style="font-size:20px">${wWhere(w)} · until ${until(w.ends)}</div></div>`).join('') : '<div style="font-size:24px">None</div>'}</div>`;
};
R.hourly = () => {
  const el = $('s-whour'), bad = failed(S.hourly, 'hourly forecast'); if (bad) { el.innerHTML = `<div class="tile grow">${bad}</div>`; return; }
  const H = S.hourly.hours.filter((h) => Date.parse(h.t) > Date.now() - 3600000).slice(0, 36), n = H.length; if (n < 2) return;
  const W = 1784, L = 70, cw = (W - L - 10) / n, X = (i) => L + cw * (i + 0.5), hr = (h) => { const d = new Date(h.t).getHours(); return d === 0 ? '12a' : d === 12 ? 'noon' : d < 12 ? d + 'a' : d - 12 + 'p'; };
  const temps = H.flatMap((h) => [h.temp, h.dew ?? h.temp]), lo = Math.min(...temps) - 3, hi = Math.max(...temps) + 3, Yt = (v) => 120 + (hi - v) / (hi - lo) * 210, Yr = (v) => 590 - v / 100 * 170, wm = Math.max(12, ...H.map((h) => h.wind)) * 1.15, Yw = (v) => 770 - v / wm * 110;
  const path = (k, Y) => H.map((h, i) => (h[k] == null ? '' : (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(h[k]).toFixed(1))).join('');
  let g = '';
  H.forEach((h, i) => { const d = new Date(h.t); if (d.getHours() === 0 || i === 0) g += `<path d="M${X(i) - cw / 2} 40V800" stroke="var(--mut)" stroke-opacity=".5"/><text x="${X(i) - cw / 2 + 8}" y="56" font-size="26" font-weight="600" fill="var(--ink)">${i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'long' })}</text>`; });
  // the sky in words, one entry for each run of the same forecast
  for (let i = 0; i < n;) { let j = i; while (j < n && H[j].sky === H[i].sky) j++; const wide = (j - i) * cw, t = shortSky(H[i].sky); if (wide > t.length * 9.5) g += `<text x="${X(i) - cw / 2 + 8}" y="90" font-size="21" fill="var(--mut)">${esc(t)}</text>`; i = j; }
  const lab = (y, t, c) => `<text x="0" y="${y}" font-size="20" font-weight="600" letter-spacing="2" fill="${c}">${t}</text>`;
  g += lab(120, 'TEMP', 'var(--acc)') + `<path d="${path('dew', Yt)}" fill="none" stroke="var(--acc2)" stroke-width="3" stroke-dasharray="7 6"/><path d="${path('temp', Yt)}" fill="none" stroke="var(--acc)" stroke-width="5"/>`;
  g += lab(420, 'RAIN', 'var(--acc2)') + lab(444, 'ODDS', 'var(--acc2)') + `<path d="M${L} 590H${W}" stroke="var(--line)"/>` + H.map((h, i) => `<rect x="${X(i) - cw * 0.4}" y="${Yr(h.pop)}" width="${cw * 0.8}" height="${590 - Yr(h.pop)}" rx="3" fill="var(--acc2)" opacity="${0.35 + h.pop / 160}"/>`).join('');
  g += lab(660, 'WIND', 'var(--acc)') + `<path d="M${L} 770H${W}" stroke="var(--line)"/><path d="${path('wind', Yw)}" fill="none" stroke="var(--acc)" stroke-width="4"/>`;
  H.forEach((h, i) => { if (h.pop) g += `<text class="pop${h.pop > 99 ? ' full' : ''}" x="${X(i)}" y="${Yr(h.pop) - 8}" text-anchor="middle" font-size="21" fill="var(--ink)">${h.pop}%</text>`; });
  H.forEach((h, i) => { if (i % 2 === 0) g += `<text x="${X(i)}" y="${Yt(h.temp) - 14}" text-anchor="middle" font-size="26" font-weight="600" fill="var(--ink)">${h.temp}°</text><text x="${X(i)}" y="${Yw(h.wind) - 12}" text-anchor="middle" font-size="20" fill="var(--mut)">${h.wind} ${h.dir}</text><text x="${X(i)}" y="800" text-anchor="middle" font-size="22" ${i ? 'fill="var(--mut)"' : 'font-weight="600" fill="var(--acc)"'}>${i ? hr(h) : 'Now'}</text>`; });
  const end = new Date(Date.parse(H[n - 1].t) + 3600000), span = `now through ${end.toLocaleDateString('en-US', { weekday: 'long' })} ${end.toLocaleTimeString('en-US', { hour: 'numeric' })}`;
  el.innerHTML = `<div class="tile grow"><div class="row between"><div class="row" style="gap:20px;align-items:baseline"><div class="num acc" style="font-size:44px;line-height:1.1">Hourly forecast</div><div style="font-size:28px">${span}</div></div><div class="mut" style="font-size:22px">National Weather Service · dashed line is dew point · wind in mph</div></div><svg viewBox="0 0 ${W} 806" style="width:100%;flex:1;min-height:0">${g}</svg></div>`;
};
R.alerts = () => {
  R.wradar();
  const el = $('s-walert'), A = S.alerts || {}; if (A.error) { el.innerHTML = '<div class="tile grow"><div class="lab">Alerts</div><div class="num" style="font-size:44px">The alert feed is not answering</div><div class="mut" style="font-size:28px">This does not mean there are none. Check weather.gov or your phone.</div></div>'; return; }
  const mine = A.home || [], many = mine.length > 1, clip = (t, k) => { t = t.replace(/\s*\n\s*/g, ' ').trim(); return t.length > k ? t.slice(0, t.lastIndexOf(' ', k)) + '…' : t; };
  // the useful part of the bulletin: its WHAT and WHEN lines when it has them, or its hazard and impact lines for a warning
  const body = (a) => { const part = (k) => (a.text.match(new RegExp(`\\*?\\s*${k}\\.\\.\\.([\\s\\S]*?)(?=\\n\\s*\\n|\\n\\*|$)`)) || [])[1]; const p = ['HAZARD', 'WHAT', 'IMPACTS?', 'WHEN'].map(part).filter(Boolean).join(' '); return clip(p || WATCH[a.event] || a.headline || '', many ? 240 : 600); };
  const cards = mine.slice(0, 3).map((a) => `<div class="tile" style="border-left:12px solid ${wColor(a.event)};gap:8px;flex:1;min-height:0"><div class="row between"><div class="num" style="font-size:${many ? 50 : 72}px;color:${wColor(a.event)}">${esc(a.event)}</div><div class="num" style="font-size:34px">until ${until(a.ends)}</div></div><div style="font-size:${many ? 26 : 32}px">${esc(body(a))}</div>${a.what ? `<div class="mut" style="font-size:${many ? 24 : 28}px">${esc(clip(a.what, many ? 230 : 500))}</div>` : ''}</div>`).join('');
  el.innerHTML = `<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:20px"><div class="lab acc">In effect at home${mine.length > 3 ? ` · ${mine.length - 3} more not shown` : ''}</div>${cards || '<div class="tile grow" style="justify-content:center;align-items:center"><div class="num" style="font-size:64px">No alerts at home</div></div>'}</div>
    <div class="tile" style="width:560px;flex:none"><div class="lab">Warnings within about 200 miles</div>${!A.warningsKnown ? '<div class="err">Not available right now</div>' : (A.near || []).slice(0, 8).map((w) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row between"><span style="font-size:27px;font-weight:600;color:${wColor(w.event)}">${esc(w.event.replace(' Warning', ''))}</span><span class="num" style="font-size:27px">${wWhere(w)}</span></div><div class="mut" style="font-size:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">until ${until(w.ends)} · ${esc(w.area)}</div></div>`).join('') || '<div style="font-size:26px">None</div>'}</div>`;
};
const airportName = (s) => (/^[A-Z]{3}$/.test(s || '') ? 'K' + s : s || 'the airport');
R.wxyear = () => {
  const el = $('s-wyear'), bad = failed(S.wxyear, 'year of weather'); if (bad) { el.innerHTML = `<div class="tile grow">${bad}</div>`; return; }
  const D = S.wxyear.days, n = D.length; if (n < 30) return;
  const W = 1420, L = 60, X = (i) => L + (W - L) * (i + 0.5) / n, ok = (k) => D.filter((x) => x[k] != null), hiMax = Math.max(...ok('hi').map((x) => x.hi)) + 3, loMin = Math.min(...ok('lo').map((x) => x.lo)) - 3, Y = (v) => 40 + (hiMax - v) / (hiMax - loMin) * 440;
  let a = 0, b = 0; const cum = D.map((x) => { a += x.rain || 0; b += x.nRain || 0; return [a, b]; }), rm = Math.max(a, b) * 1.05, Yr = (v) => 810 - v / rm * 230, line = (k) => cum.map((c, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Yr(c[k]).toFixed(1)).join('');
  let g = ''; for (let v = Math.ceil(loMin / 20) * 20; v < hiMax; v += 20) g += `<path d="M${L} ${Y(v)}H${W}" stroke="var(--line)"/><text x="${L - 10}" y="${Y(v) + 7}" text-anchor="end" font-size="21" fill="var(--mut)">${v}°</text>`;
  D.forEach((x, i) => { if (x.date.endsWith('-01')) g += `<path d="M${X(i)} 40V812" stroke="var(--line)"/><text x="${X(i) + 6}" y="838" font-size="21" fill="var(--mut)">${new Date(x.date + 'T12:00').toLocaleDateString('en-US', { month: 'short' })}</text>`; });
  g += `<polygon points="${D.map((x, i) => X(i).toFixed(1) + ',' + Y(x.nHi).toFixed(1)).join(' ')} ${D.map((x, i) => X(i).toFixed(1) + ',' + Y(x.nLo).toFixed(1)).reverse().join(' ')}" fill="var(--mut)" opacity=".26"/><g opacity=".6">`;
  g += D.map((x, i) => (x.hi == null || x.lo == null ? '' : `<path d="M${X(i).toFixed(1)} ${Y(x.hi).toFixed(1)}V${Y(x.lo).toFixed(1)}" stroke="${x.hi > x.nHi + 8 ? '#ff7a5c' : x.lo < x.nLo - 8 ? '#6db3ff' : 'var(--acc)'}" stroke-width="2.6"/>`)).join('') + '</g>';
  // the normal range is outlined on top of the see-through bars, faint enough to see a bar's end through it
  const src = S.wxyear.source === 'your station' ? 'your station' : airportName(S.wxyear.source), nsrc = airportName(S.wxyear.normals || S.wxyear.source);
  g += ['nHi', 'nLo'].map((k) => { const q = D.map((x, i) => (x[k] == null ? '' : X(i).toFixed(1) + ' ' + Y(x[k]).toFixed(1))).filter(Boolean).join('L'); return `<path d="M${q}" fill="none" stroke="#fff" stroke-width="2" opacity=".5"/>`; }).join('');
  if (loMin < 32) g += `<path d="M${L} ${Y(32)}H${W}" stroke="#6db3ff" stroke-dasharray="6 6"/><text x="${L - 10}" y="${Y(32) + 7}" text-anchor="end" font-size="21" fill="#6db3ff">32°</text>`;
  g += `<path d="${line(1)}" fill="none" stroke="var(--mut)" stroke-width="3" stroke-dasharray="8 6"/><path d="${line(0)}" fill="none" stroke="var(--acc2)" stroke-width="5"/><text x="${L}" y="566" font-size="21" font-weight="600" letter-spacing="2" fill="var(--acc2)">RAIN FROM ${esc(src.toUpperCase())}, RUNNING TOTAL · DASHED IS NORMAL AT ${esc(nsrc.toUpperCase())}</text><text x="${L - 10}" y="${Yr(0) + 4}" text-anchor="end" font-size="21" fill="var(--mut)">0</text><text x="${L - 10}" y="${Yr(Math.floor(rm / 20) * 20) + 7}" text-anchor="end" font-size="21" fill="var(--mut)">${Math.floor(rm / 20) * 20}</text>`;
  const best = (k, s = 1) => ok(k).reduce((p, x) => (x[k] * s > p[k] * s ? x : p)), dt = (x) => new Date(x.date + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), stat = (l, v, s) => `<div><div class="lab" style="font-size:19px">${l}</div><div class="num" style="font-size:44px">${v} <small class="mut" style="font-size:23px">${s}</small></div></div>`;
  const h = best('hi'), c = best('lo', -1), w = best('rain'), d = a - b;
  el.innerHTML = `<div class="tile" style="width:1480px;flex:none"><div class="row between"><div class="lab acc">Highs and lows · last 365 days · normal is between the white lines</div><div class="lab">From ${esc(src)} · normals from ${esc(nsrc)}</div></div><svg viewBox="0 0 ${W} 844" style="width:100%;flex:1;min-height:0">${g}</svg></div>
    <div class="tile grow" style="justify-content:space-between">${stat('Hottest', h.hi + '°', dt(h))}${stat('Coldest', c.lo + '°', dt(c))}${stat('Days 90 or hotter', D.filter((x) => x.hi >= 90).length, '')}${stat('Freezing nights', D.filter((x) => x.lo != null && x.lo <= 32).length, '')}${stat('Wettest day', w.rain.toFixed(2), 'in · ' + dt(w))}<div>${stat('Rain · last 365 days', a.toFixed(1), 'in')}<div style="font-size:25px;margin-top:4px;color:${d >= 0 ? 'var(--acc2)' : 'var(--acc)'}">${Math.abs(d).toFixed(1)} in ${d >= 0 ? 'above' : 'below'} normal</div><div class="mut" style="font-size:21px;margin-top:4px">from ${esc(src)}</div></div></div>`;
};

// ---------- scoreboards ----------
let deck = 0; setInterval(() => { const k = SCREENS[current][0]; if ((chanId() === 'sports' || k === 'spgame') && !paused) { deck++; if (k === 'spgame' && S.game && (S.game.games || []).length > 1) drawGame(); if (LG.includes(k) && S['scores-' + k] && (S['scores-' + k].games || []).length > 16) board(k); } }, 15000);
function board(k) {
  const el = $('s-' + k), d = S['scores-' + k], name = EXTRA.find((x) => x[0] === k)[1], bad = failed(d, 'scores'); if (bad) { el.innerHTML = `<div class="tile grow"><div class="lab">${name}</div>${bad}</div>`; return; }
  const G = d.games, live = G.filter((g) => g.state === 'in').length, pages = Math.max(1, Math.ceil(G.length / 16)), pg = deck % pages;
  const team = (t, g, o) => { const lose = g.state === 'post' && !t.won && o.won, has = g.ball && g.ball === t.id; return `<div class="row" style="gap:10px;opacity:${lose ? 0.55 : 1}"><i style="width:7px;height:38px;border-radius:3px;background:${esc(t.color || '#667')};flex:none;box-shadow:0 0 0 1px rgba(255,255,255,.25)"></i><span class="num grow" style="font-size:calc(36px * var(--name));white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${t.rank ? `<small class="acc" style="font-size:23px">${t.rank}</small> ` : ''}${esc(t.name)}${has ? ' <span style="color:#ffd27a;font-size:22px">●</span>' : ''}</span>${g.state === 'pre' ? `<span class="mut" style="font-size:22px">${esc(t.record)}</span>` : `<span class="num" style="font-size:42px">${esc(t.score)}</span>`}</div>`; };
  const when = (g) => { const x = new Date(g.t), today = x.toDateString() === new Date().toDateString(); return (today ? 'Today ' : x.toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' }) + ' ') + time(x); };
  el.innerHTML = `<div style="flex:1;display:flex;flex-direction:column;gap:14px;min-width:0"><div class="row between"><div class="lab acc">${name}${/^w?cbb$/.test(k) ? ' · Top 25' : ''}${live ? ` · <span style="color:#ff6b5e">${live} live</span>` : ''}${G.some((g) => g.playoff) ? ' · <i style="display:inline-block;width:20px;height:20px;border-radius:5px;background:#1d3461;border:1px solid #5b7fc4;vertical-align:-2px"></i> <span style="color:#c4d6ff">playoff</span>' : ''}</div><div class="lab">${pages > 1 ? `${pg + 1} of ${pages}` : ''}</div></div>
    <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(4,minmax(0,1fr));gap:14px">${G.slice(pg * 16, pg * 16 + 16).map((g) => { const mine = g.mine; return `<div class="tile" style="padding:12px 16px;gap:5px;justify-content:center;${g.state === 'in' ? 'border-color:' + (g.redZone ? '#ff6b5e' : '#ffd27a') : ''}${g.playoff && mine ? ';background:linear-gradient(100deg,rgba(var(--team-rgb),.6) 25%,#1d3461 75%)' : g.playoff ? ';background:#1d3461' : mine ? ';background:rgba(var(--team-rgb),.45)' : ''}"><div class="row between" style="font-size:21px;gap:8px"><span style="white-space:nowrap;color:${g.state === 'in' ? '#ffd27a' : 'var(--mut)'}">${g.state === 'pre' ? when(g) : esc(g.detail)}</span><span class="mut" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(g.state === 'in' && g.down ? g.down : g.tv)}</span></div>${team(g.away, g, g.home)}${team(g.home, g, g.away)}${g.note ? `<div class="mut" style="${g.playoff ? 'color:#c4d6ff;' : ''}font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(gameNote(g.note))}</div>` : ''}</div>`; }).join('') || '<div class="mut" style="font-size:30px">No games coming up</div>'}</div></div>`;
}

// How long until a game: days and hours, then hours and minutes inside two days, then minutes. No set time yet: whole days only.
function untilGame(t, tba) {
  if (tba) { const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000); return d > 1 ? d + ' days' : d === 1 ? '1 day' : ''; }
  const m = Math.ceil((t - Date.now()) / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return m <= 0 ? 'Starting' : m < 60 ? m + ' min' : h < 48 ? `${h} h ${m % 60} min` : `${d} days ${h % 24} h`;
}
setInterval(() => document.querySelectorAll('#s-spover [data-until],.spteam [data-until]').forEach((e) => { e.textContent = untilGame(+e.dataset.until, e.dataset.tba === '1'); }), 5000);
// "College Football Playoff Quarterfinal at the Rose Bowl" is too long for a box: the round, then the bowl
const gameNote = (n) => n.replace(/^College Football Playoff (.*?)(?: Game)?(?: at the (.*))?$/, (_, a, b) => 'Playoff ' + a + (b ? ' · ' + b : '')).replace(/^NCAA (?:Men's|Women's) Basketball Championship - /, 'NCAA · ').replace(/ Presented by .*/, '');
// ---------- everything being played now, by sport ----------
// A band for each sport. The fewer games there are, the bigger their cards; past what the smallest size holds, the page turns.
// cols, then the least and most height of a card, its text sizes, and whether the clock goes beside the teams instead of above them
const LIVE_SIZES = [{ c: 2, min: 230, max: 270, name: 58, pts: 72, sub: 30 }, { c: 3, min: 160, max: 200, name: 42, pts: 52, sub: 25 }, { c: 4, min: 124, max: 150, name: 33, pts: 40, sub: 22 }, { c: 5, min: 92, max: 122, name: 27, pts: 29, sub: 19 }, { c: 6, min: 70, max: 82, name: 27, pts: 31, sub: 20, side: true }];
const LIVE_H = 860, LIVE_GAP = 10, BAND_GAP = 24;
let livePage = 0, liveSecs = 0, livePages = 1, liveSkips = 0;
const onLive = () => !!SCREENS[current] && SCREENS[current][0] === 'splive' && !alertUntil;
function liveArrive() { livePage = liveSecs = 0; if (S.live) R.live(); load('live'); }
setInterval(() => { if (!onLive() || paused || menuAt || livePages < 2) return; if (++liveSecs % 15 === 0) { livePage++; drawLive(); } }, 1000);
R.live = () => { drawLive(); refreshSports(); };
// the bands of each page: the largest size where everything fits on one, or else the smallest over several
function liveLayout(sports) {
  const rowsOf = (n, z) => Math.ceil(n / z.c), tall = (rows, bands, h) => rows * h + (rows - bands) * LIVE_GAP + (bands - 1) * BAND_GAP;
  const all = (z) => sports.reduce((n, s) => n + rowsOf(s.games.length, z), 0), z = LIVE_SIZES.find((x) => tall(all(x), sports.length, x.min) <= LIVE_H) || LIVE_SIZES[LIVE_SIZES.length - 1];
  const pages = [[]]; let rows = 0;
  for (const s of sports) for (let i = 0; i < s.games.length; i += z.c) {
    let pg = pages[pages.length - 1], b = pg[pg.length - 1]; const same = b && b.sport === s.sport;
    if (pg.length && tall(rows + 1, pg.length + (same ? 0 : 1), z.min) > LIVE_H) { pages.push(pg = []); rows = 0; b = null; }
    if (!b || b.sport !== s.sport) pg.push(b = { ...s, total: s.games.length, games: [] });
    b.games.push(...s.games.slice(i, i + z.c)); rows++;
  }
  const fit = (pg) => { const r = pg.reduce((n, b) => n + rowsOf(b.games.length, z), 0); return Math.min(z.max, Math.floor((LIVE_H - tall(r, pg.length, 0)) / r)); };
  return { z, pages, h: Math.min(...pages.map(fit)) }; // one height for every page, so cards don't change size as they turn
}
// Games starting within the hour go under a line, when the live ones leave room. Live games give up some size to make it, though never
// below four across, and the games to come are always a size smaller. What doesn't fit is only counted.
const SOON_HEAD = 82, SOON_MAX = 3;
function soonLayout(d) {
  const tall = (rows, bands, h) => rows * h + (rows - bands) * LIVE_GAP + (bands - 1) * BAND_GAP, rows = (list, z) => list.reduce((n, s) => n + Math.ceil(s.games.length / z.c), 0);
  const min = d.count ? LIVE_SIZES.findIndex((z) => tall(rows(d.sports, z), d.sports.length, z.min) <= LIVE_H) : -1, none = d.count ? liveLayout(d.sports) : { z: LIVE_SIZES[0], pages: [[]], h: 0 };
  if (!d.soonCount || (d.count && min < 0)) return none;
  const used = (z) => (d.count ? tall(rows(d.sports, z), d.sports.length, z.min) : 0) + SOON_HEAD, last = Math.max(min, 2);
  let at = last, s = SOON_MAX, list = null;
  for (let i = Math.max(min, 0); i <= (d.count ? last : 0) && !list; i++) for (let k = Math.min(i + 1, SOON_MAX); k <= SOON_MAX && !list; k++) if (used(LIVE_SIZES[i]) + tall(rows(d.soon, LIVE_SIZES[k]), d.soon.length, LIVE_SIZES[k].min) <= LIVE_H) { at = i; s = k; list = d.soon; }
  const z = LIVE_SIZES[at], sz = LIVE_SIZES[s];
  if (!list) { // too many to show them all: a row for each sport in turn, those with a followed team first
    const n = new Map(), order = d.soon.slice().sort((a, b) => b.games.some((g) => g.mine) - a.games.some((g) => g.mine)); let r = 0, more = true;
    while (more) { more = false; for (const b of order) { const k = n.get(b) || 0; if (k * sz.c >= b.games.length || used(z) + tall(r + 1, n.size + (k ? 0 : 1), sz.min) > LIVE_H) continue; n.set(b, k + 1); r++; more = true; } }
    if (!r) return none;
    list = d.soon.filter((b) => n.has(b)).map((b) => ({ ...b, games: b.games.slice(0, n.get(b) * sz.c) }));
  }
  const share = (room, r, bands, q) => Math.min(q.max, Math.floor((room - tall(r, bands, 0)) / r)), sr = rows(list, sz), lr = rows(d.sports, z);
  const h = d.count ? share(LIVE_H - SOON_HEAD - tall(sr, list.length, sz.min), lr, d.sports.length, z) : 0;
  return { z, pages: [d.sports.map((b) => ({ ...b, total: b.games.length }))], h, soon: { z: sz, list, shown: rows(list, { c: 1 }), h: share(LIVE_H - SOON_HEAD - (d.count ? tall(lr, d.sports.length, h) : 0), sr, list.length, sz) } };
}
function drawLive() {
  const el = $('s-splive'), bad = failed(S.live, 'live games'); if (bad) { el.innerHTML = `<div class="tile grow">${bad}</div>`; return; }
  const d = S.live, gone = d.missing.length ? `<span class="lab" style="text-transform:none">Not answering: ${esc(d.missing.slice(0, 3).join(', '))}${d.missing.length > 3 ? ` and ${d.missing.length - 3} more` : ''}</span>` : '';
  if (!d.count && !d.soonCount) { livePages = 1; el.innerHTML = `<div class="tile grow" style="justify-content:center;align-items:center"><div style="font-size:36px">No games on right now</div>${gone}</div>`; return; }
  const { z, pages, h, soon } = soonLayout(d); livePages = pages.length; const pg = livePage % livePages;
  const team = (t, o, g, z) => `<div class="lv-team"><i style="background:${esc(t.color || '#667')}"></i><span class="num lv-name">${t.rank ? `<small class="acc">${t.rank}</small> ` : ''}${esc(z.side ? t.abbr || t.name : t.name)}</span>${g.ball && g.ball === t.id ? '<b class="acc">●</b>' : ''}${g.state === 'pre' ? `<span class="mut lv-rec">${esc(t.record)}</span>` : `<span class="num lv-pts ${+t.score < +o.score ? 'mut' : ''}">${esc(t.score ?? '')}</span>`}</div>`;
  const card = (g, z) => { const pre = g.state === 'pre', head = pre ? `<span>${g.t > Date.now() ? time(g.t) : 'Starting'}</span>` : `<span class="${g.redZone ? 'bad' : 'acc'}">${esc(g.detail)}</span>`; return `<div class="tile lv ${g.mine ? 'mine' : ''}" style="--lc:${g.leagueColor}"><div class="lv-top"><b class="lv-tag">${esc(g.league)}</b>${head}${z.side ? '' : `<span class="mut">${esc(g.down || g.tv.split(', ')[0])}</span>`}</div><div class="lv-teams">${team(g.away, g.home, g, z)}${team(g.home, g.away, g, z)}</div></div>`; };
  const bands = (list, z, h, say) => `<div class="lv-bands ${z.side ? 'side' : z.c > 3 ? 'small' : ''}" style="gap:${BAND_GAP}px;--lv-n:${z.name}px;--lv-p:${z.pts}px;--lv-s:${z.sub}px">${list.map((b) => `<div class="lv-band"><div class="lv-sport"><span class="acc">${sportIcon(b.sport, 40)}</span><div><div class="num">${esc(b.name)}</div>${say ? `<div class="mut">${b.total} on</div>` : ''}</div></div><div class="lv-grid" style="gap:${LIVE_GAP}px;grid-template-columns:repeat(${z.c},minmax(0,1fr));grid-auto-rows:${h}px">${b.games.map((g) => card(g, z)).join('')}</div></div>`).join('')}</div>`;
  const left = soon ? d.soonCount - soon.shown : 0;
  el.innerHTML = `<div class="row between"><div class="lab ${d.count ? 'acc' : ''}">${d.count ? `Live now · ${d.count} game${d.count === 1 ? '' : 's'}` : 'No games on right now'}</div>${gone}<div class="lab">${livePages > 1 ? `${pg + 1} of ${livePages}` : ''}</div></div>
    ${d.count ? bands(pages[pg], z, h, true) : ''}${soon ? `<div class="lv-soon ${d.count ? '' : 'top'}"><span class="lab">Starting in the next hour · ${d.soonCount} game${d.soonCount === 1 ? '' : 's'}</span><span class="lab">${left ? `${left} more not shown` : ''}</span></div>${bands(soon.list, soon.z, soon.h, false)}` : ''}`;
}

// ---------- a sport the main team has in season, all of it: schedule, season stats, leaders, conference table ----------
R.season = () => {
  if (S.season.error) return; // the pages already up stay as they were
  inSeason = S.season.teams;
  for (const t of inSeason) { const id = 'spteam-' + t.league; addScreen(id); $('s-' + id).classList.add('spteam'); $('s-' + id).innerHTML = teamPage(t); }
  refreshSports();
};
const SEASON_ROWS = 16;
const SHORT_SPORT = { cbb: 'M Basketball', wcbb: 'W Basketball', msoc: 'M Soccer', wsoc: 'W Soccer' };
const sportName = (t) => SHORT_SPORT[t.league] || t.leagueName.replace(/^College (.)/, (m, c) => c.toUpperCase());
const TEAM_SPORT = { cbb: "Men's basketball", wcbb: "Women's basketball", msoc: "Men's soccer", wsoc: "Women's soccer" };
const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
function teamPage(t) {
  const L = t.live, N = t.next, C = t.conf, vs = (g) => (g.home || g.neutral ? 'vs ' : 'at ') + (g.rank ? '#' + g.rank + ' ' : '') + g.opp, res = (g) => (g.won ? 'W' : g.won === false ? 'L' : 'T');
  const day = (g) => { const d = new Date(g.t); return `${d.toLocaleDateString('en-US', { month: 'short' })} ${d.getDate()}`; }, hour = (g) => new Date(g.t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  const now = L ? `<div class="st-next"><div class="lab">● ${esc(L.detail)}</div><div class="st-opp">${esc(vs(L))}</div></div><div class="num st-big">${esc(L.us ?? 0)}–${esc(L.them ?? 0)}</div>`
    : N ? `<div class="st-next"><div class="lab">Next · ${gameDay(N)}${N.tba ? '' : ', ' + time(N.t)}${N.tv ? ' · ' + esc(N.tv) : ''}</div><div class="st-opp">${esc(vs(N))}</div></div><div class="num st-big" data-until="${N.t}" data-tba="${N.tba ? 1 : 0}">${untilGame(N.t, N.tba)}</div>` : '';
  const top = `<div class="hero st-top"><span style="color:#e6d3a3;display:flex">${sportIcon(t.leagueName, 76)}</span><div class="st-name"><div class="lab">${esc(TEAM_SPORT[t.league] || TEAM_TAB[t.league])}</div><div class="num">${esc(t.name)}</div></div>
    <div class="st-rec"><div class="num">${esc(t.record || '–')}</div><div>Overall</div></div>${C && C.record ? `<div class="st-rec"><div class="num">${esc(C.record)}</div><div>${esc(C.name || 'Conference')}</div></div>` : ''}${C && C.place ? `<div class="st-rec"><div class="num">${C.tied ? 'T-' : ''}${nth(C.place)}</div><div>in ${esc(C.name || 'conference')}</div></div>` : ''}<div class="st-now">${now}</div></div>`;
  // the schedule: two columns, or a third for a long season with no stats beside it. A season too long for that shows from a few games back
  const G = t.games, cols = t.stats || G.length <= 2 * SEASON_ROWS ? 2 : 3, max = cols * SEASON_ROWS, at = G.findIndex((g) => g.state !== 'post'), from = G.length <= max ? 0 : Math.max(0, Math.min(G.length - max, (at < 0 ? G.length : at) - Math.floor(max / 3))), show = G.slice(from, from + max), done = G.filter((g) => g.state === 'post').length;
  const game = (g) => `<div class="st-g ${g.state === 'post' ? '' : 'up'} ${(L || N) && g.id === (L || N).id ? 'on' : ''}"><span class="mut">${day(g)}</span><span class="st-o ${g.rankNow == null ? '' : 'both'}">${esc(vs(g))}</span>${g.rankNow == null ? '' : `<span class="st-was">(${g.rankNow ? '#' + g.rankNow : 'NR'})</span>`}${g.conf ? '<i class="st-dot"></i>' : ''}<span class="num">${g.state === 'post' ? `<b class="${g.won ? 'good' : g.won === false ? 'bad' : ''}">${res(g)}</b> ${esc(g.us ?? '')}–${esc(g.them ?? '')}` : g.state === 'in' ? '<b class="acc">Live</b>' : g.tba ? 'TBA' : hour(g)}</span></div>`;
  const sched = `<div class="tile st-t" style="flex:${t.stats ? 885 : 1340}"><div class="row between"><span class="lab">Schedule</span><span class="lab st-key">${C && C.name && G.some((g) => g.conf) ? `<i class="st-dot"></i> ${esc(C.name)} game · ` : ''}${done} of ${G.length} played</span></div><div class="st-games" style="grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${SEASON_ROWS},minmax(0,1fr))">${show.map(game).join('')}</div>${show.some((g) => g.rankNow != null) ? `<div class="st-note">( ) = current rank${show.some((g) => g.rankNow === 0) ? ', NR = not ranked now' : ''}</div>` : ''}</div>`;
  const X = t.stats, stats = X ? `<div class="tile st-t" style="flex:350"><div class="row between"><span class="lab">Season stats</span>${X.team.some((s) => s.rank) ? '<span class="lab">US rank</span>' : ''}</div><div class="st-l">${X.team.map((s) => `<div><span class="st-o">${esc(s.label)}</span><span class="num">${esc(s.v)}</span>${X.team.some((q) => q.rank) ? `<span class="mut st-rk">${esc(s.rank.replace(/^Tied-/, 'T-'))}</span>` : ''}</div>`).join('')}</div></div>
    ${X.leaders.length ? `<div class="tile st-t" style="flex:285"><span class="lab">Leaders</span><div class="st-l st-lead">${X.leaders.map((l) => `<div><span class="st-o"><small class="mut">${esc(l.label)}</small><b>${esc(l.top[0].n)}</b>${l.top[1] ? `<small class="mut">${esc(l.top[1].n)} ${esc(l.top[1].v)}</small>` : ''}</span><span class="num">${esc(l.top[0].v)}</span></div>`).join('')}</div></div>` : ''}` : '';
  // the table is cut to fit around the team when a conference is bigger than the column
  const R0 = C ? C.rows : [], me = R0.findIndex((r) => r.id === t.id), a = Math.max(0, Math.min(R0.length - 18, me - 9)), rows = R0.slice(a, a + 18);
  const table = rows.length ? `<div class="tile st-t" style="flex:365"><div class="st-row lab ${C.place ? '' : 'level'}"><span></span><span class="st-o">${esc(C.name || 'Conference')}</span><span>Conf</span><span>All</span></div><div class="st-l st-conf ${C.place ? '' : 'level'}">${rows.map((r) => `<div class="st-row ${r.id === t.id ? 'me' : ''}"><span class="mut">${r.place || ''}</span><span class="st-o">${esc(r.name)}</span><span class="num">${esc(r.conf || '–')}</span><span class="num">${esc(r.all)}</span></div>`).join('')}</div></div>` : '';
  return `${top}<div class="st-body">${sched}${stats}${table}</div>`;
}

// ---------- the teams you follow, one card each ----------
const gameDay = (g) => { const x = new Date(g.t), n = new Date(), days = Math.round((new Date(x).setHours(0, 0, 0, 0) - new Date(n).setHours(0, 0, 0, 0)) / 86400000); return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : days > 0 && days < 7 ? x.toLocaleDateString('en-US', { weekday: 'long' }) : x.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
R.overview = () => {
  const bad = failed(S.overview, 'teams'); if (bad) { for (const id of ['spover', 'spwatch']) $('s-' + id).innerHTML = `<div class="tile grow">${bad}</div>`; return; }
  const all = S.overview.teams, top = all.filter((t) => t.top), rest = all.filter((t) => !t.top);
  topOver = top.length > 0; watching = topOver && rest.length > 0;
  teamCards($('s-spover'), topOver ? top : all, topOver); teamCards($('s-spwatch'), rest); refreshSports();
};
// bySport: every card is the same team, so the sport is the large name
function teamCards(el, list, bySport) {
  const T = list.slice().sort((a, b) => !!b.live - !!a.live || (a.next ? a.next.t : 9e15) - (b.next ? b.next.t : 9e15) || (b.last ? b.last.t : 0) - (a.last ? a.last.t : 0));
  const n = Math.min(T.length, 12), cols = n <= 4 ? 2 : 3, rows = Math.max(2, Math.ceil(n / cols)), big = rows <= 2, tight = rows > 3;
  const card = (t) => {
    const L = t.live, P = t.last, N = t.next, vs = (g) => (g.home || g.neutral ? 'vs ' : 'at ') + (g.rank ? '#' + g.rank + ' ' : '') + g.opp;
    const res = P ? `<div class="row" style="gap:14px;font-size:${big ? 30 : 25}px;white-space:nowrap"><span class="num" style="font-size:${big ? 46 : 34}px;color:${P.won ? 'var(--good)' : P.won === false ? 'var(--bad)' : 'var(--ink)'}">${P.won ? 'W' : P.won === false ? 'L' : 'T'} ${esc(P.us ?? '')}–${esc(P.them ?? '')}</span><span style="overflow:hidden;text-overflow:ellipsis">${esc(vs(P))}</span><span class="mut" style="margin-left:auto">${gameDay(P)}</span></div>` : '';
    const nx = N ? `<div class="row between" style="font-size:${big ? 30 : 25}px;white-space:nowrap;gap:14px"><span style="overflow:hidden;text-overflow:ellipsis"><span class="mut">Next</span> ${esc(vs(N))}</span></div>${tight ? '' : `<div class="mut" style="font-size:${big ? 26 : 22}px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${gameDay(N)}${N.tba ? '' : ', ' + time(N.t)}${N.tv ? ' · ' + esc(N.tv) : ''}</div>`}` : '<div class="mut" style="font-size:24px">No games scheduled</div>';
    const now = L ? `<div class="row" style="gap:18px;white-space:nowrap"><span class="num" style="font-size:${big ? 76 : 54}px">${esc(L.us ?? 0)}–${esc(L.them ?? 0)}</span><div style="min-width:0"><div class="acc" style="font-size:27px">● ${esc(L.detail)}</div><div style="font-size:26px;overflow:hidden;text-overflow:ellipsis">${esc(vs(L))}</div></div></div>` : '';
    return `<div class="tile" style="padding:${tight ? '12px 20px' : '22px 26px'};gap:${tight ? 4 : 10}px;border-left:10px solid ${esc(t.color || '#556')};${L ? 'border-color:var(--acc)' : ''}"><div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${tight ? 4 : 10}px"><div class="row between"><span class="row" style="gap:12px;min-width:0"><span class="acc">${sportIcon(t.sport + ' ' + t.leagueName, big ? 40 : 30)}</span><span class="lab" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(bySport ? t.name : t.leagueName)}</span></span><span style="font-size:${big ? 26 : 22}px;white-space:nowrap">${esc(t.record)}${t.group ? ` <span class="mut">· ${esc(t.group.record)} ${esc(t.group.name)}</span>` : ''}</span></div>
      <div class="num" style="font-size:calc(${big ? 60 : tight ? 36 : 46}px * var(--name));white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(bySport ? sportName(t) : t.name)}${t.standing && !tight ? ` <small class="mut" style="font-size:24px;font-weight:500">${esc(t.standing)}</small>` : ''}</div>${t.error ? '<div class="err">Not answering right now</div>' : now || (tight && N ? '' : res)}${L || t.error ? '' : nx}</div>${L || t.error || !N ? '' : `<div class="num acc" style="flex:none;align-self:flex-end;white-space:nowrap;font-size:${big ? 72 : tight ? 38 : 54}px;line-height:1" data-until="${N.t}" data-tba="${N.tba ? 1 : 0}">${untilGame(N.t, N.tba)}</div>`}</div>`;
  };
  el.innerHTML = n ? `<div style="flex:1;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr));gap:20px">${T.slice(0, n).map(card).join('')}</div>` : '<div class="tile grow" style="justify-content:center;align-items:center"><div style="font-size:36px">Pick your teams in settings</div></div>';
}

// ---------- one game, all of it ----------
const CATS = { football: [['passing', 'Passing', 2], ['rushing', 'Rushing', 4], ['receiving', 'Receiving', 5], ['defensive', 'Defense', 5], ['interceptions', 'Interceptions', 2], ['kicking', 'Kicking', 1]] };
const DROP = /OREB|DREB|^PF$|QB HUR|#P|^\+\/-$/;
R.game = () => {
  drawGame();
  if (S.game.error || (S.game.partial && !S.game.games.some((g) => !g.error))) return; // a read that failed doesn't take the page off Main
  gameFresh = S.game.games.some((g) => g.state === 'in' || Date.parse(g.date) > Date.now() - GAME_DAYS * 86400000); refreshSports();
};
function drawGame() {
  const el = $('s-spgame'), bad = failed(S.game, 'game stats'); if (bad) { el.innerHTML = `<div class="tile grow">${bad}</div>`; return; }
  const G = (S.game.games || []).filter((g) => !g.error), x = G[deck % (G.length || 1)]; if (!x) { el.innerHTML = '<div class="tile grow" style="justify-content:center;align-items:center"><div style="font-size:36px">No game stats yet</div></div>'; return; }
  const live = x.state === 'in', won = !live && +x.us.score !== +x.them.score ? +x.us.score > +x.them.score : null, per = Math.max(x.us.periods.length, x.them.periods.length), cell = per > 6 ? 26 : 44;
  const row = (t, mine) => `<div class="row" style="gap:12px"><i style="width:9px;height:54px;border-radius:3px;background:${mine ? '#e6d3a3' : esc(t.color || '#556')};flex:none"></i><div class="grow" style="min-width:0;white-space:nowrap"><span class="num" style="font-size:50px">${esc(t.abbr)}</span> <span style="font-size:22px;opacity:.75">${esc(t.record || '')}</span></div>${per < 11 ? Array.from({ length: per }, (_, i) => `<span class="num" style="width:${cell}px;text-align:right;font-size:${per > 6 ? 22 : 26}px;opacity:.75">${esc(t.periods[i] ?? '')}</span>`).join('') : ''}<span class="num" style="min-width:86px;text-align:right;font-size:72px">${esc(t.score ?? '–')}</span></div>`;
  const chart = wpChart(x, live, x.hoops ? 84 : 110), stats = x.all.filter((q) => !/Technical|Flagrant|Team Turnovers|Total Turnovers|Percent Led|Lead Change/i.test(q.label)).slice(0, chart ? 15 : 20);
  const H = x.hoops, bars = (L) => L.map((q) => statBar(q, x, 26, 21)).join('');
  const rows = H ? `<div class="lab row between" style="font-size:20px;line-height:1.1"><span>Four factors</span><span>${H.possessions} possession${H.possessions === 1 ? '' : 's'}</span></div>${bars(H.factors)}<div style="height:1px;background:rgba(255,255,255,.35);margin:3px 0"></div>${bars(H.rest)}` : bars(badLast(stats));
  const left = `<div class="hero" style="width:600px;padding:26px 30px;gap:10px"><div class="lab">${live ? 'Live' : 'Last game'} · ${esc(x.sport)}${G.length > 1 ? ` · ${deck % G.length + 1} of ${G.length}` : ''}</div><div style="background:rgba(0,0,0,.22);border-radius:12px;padding:10px 16px">${row(x.us, true)}${row(x.them, false)}</div>
    <div style="font-size:25px">${live ? `<span style="color:#ffd27a">● ${esc(x.detail)}</span>${x.situation ? ' · ' + esc(x.situation) : ''}` : `${esc(x.detail || 'Final')}${won === null ? '' : won ? ' · Win' : ' · Loss'} · ${new Date(x.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`}</div>${chart}
    <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:space-evenly">${rows || '<div style="font-size:24px;opacity:.8">ESPN has no team stats for this game</div>'}</div></div>`;
  const want = CATS[x.kind], rowsMax = 26, wide = x.kind === 'basketball'; // basketball is one table a team, so the teams stack and get the full width
  const table = (c, title, max) => { const keep = c.labels.map((l, i) => [l, i]).filter(([l]) => wide || !DROP.test(l)).slice(0, wide ? 13 : 10), w = wide ? 70 : want ? 62 : 46; return `<table class="bx" ${wide ? `style="font-size:${Math.min(29, Math.floor(330 / (c.rows.length + 1) / 1.3))}px"` : ''}><tr><th>${esc(title)}</th>${keep.map(([l]) => `<th style="width:${w}px">${esc(l)}</th>`).join('')}</tr>${c.rows.slice(0, max).map((r) => `<tr class="${r.st ? 'st' : ''}"><td>${esc(r.n)}</td>${keep.map(([, i]) => `<td>${esc(r.s[i] ?? '')}</td>`).join('')}</tr>`).join('')}</table>`; };
  const col = (t, P) => { let h = '', used = 0; const list = want ? want.map(([k, title, m]) => [P.find((c) => c.name === k), title, m]).filter((q) => q[0]) : P.map((c) => [c, c.name ? c.name[0].toUpperCase() + c.name.slice(1) : 'Player', 14]);
    if (wide) for (const q of list) { const at = q[0].labels.indexOf('MIN'), min = (r) => { const [m, s] = String(r.s[at] ?? '').split(':'); return (+m || 0) + (+s || 0) / 60; }; if (at >= 0) q[0] = { ...q[0], rows: [...q[0].rows].sort((a, b) => min(b) - min(a)) }; } // most minutes first
    for (const [c, title, m] of list) { const k = Math.min(m, c.rows.length, rowsMax - used - 1); if (k < 1) break; h += table(c, title, k); used += k + 1.4; }
    return `<div class="tile" style="flex:1;padding:18px 20px;gap:8px"><div class="row" style="gap:12px"><i style="width:9px;height:34px;border-radius:3px;background:${esc(t.color || '#556')}"></i><span class="num" style="font-size:calc(36px * var(--name));white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t.name)}</span></div>${h || '<div class="mut" style="font-size:24px">ESPN has no player stats for this game</div>'}</div>`; };
  el.innerHTML = left + (wide ? `<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:20px">${col(x.us, x.players.us)}${col(x.them, x.players.them)}</div>` : col(x.us, x.players.us) + col(x.them, x.players.them));
}

// ---------- settings changed somewhere: every open board reloads itself, on the page it was showing ----------
setInterval(async () => { if (!CFG || !CFG.rev) return; try { const r = await (await fetch('api/rev')).json(); if (r.rev && r.rev !== CFG.rev) { try { sessionStorage.setItem('at', JSON.stringify([chanId(), SCREENS[current][0]])); } catch (e) { /* starts at Home */ } location.reload(); } } catch (e) { /* server restarting */ } }, 5000);
function resumeAt() { try { const a = JSON.parse(sessionStorage.getItem('at')); sessionStorage.removeItem('at'); if (!a) return; const c = CHANS.findIndex((x) => x.id === a[0]); if (c < 0) return; chan = c; SCREENS = CHANS[c].list; current = Math.max(0, SCREENS.findIndex((s) => s[0] === a[1])); } catch (e) { /* starts at Home */ } }
