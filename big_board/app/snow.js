// The snow page: the ski areas picked in settings, each with its snow now and the snowfall forecast, and where in the
// world the most snow lies, fell and is on the way. Three sources, none needing a key:
//   USDA's SNOTEL stations   snow depth measured in the mountains of the western US and Alaska
//   the resort's own report  for the few that publish one for other sites to read
//   Open-Meteo               the snowfall forecast anywhere, from the European Centre's (ECMWF) 9 km model. Against 59 SNOTEL
//                            stations in a stormy week it came closest of the six models tried, so it is asked for by name.
// Ski areas: id | name | region | latitude | longitude | a height partway up the mountain, in feet. The forecast is for that height.
const AREAS = `northstar|Northstar|CA|39.256|-120.123|7600
palisades|Palisades Tahoe|CA|39.191|-120.258|8000
heavenly|Heavenly|CA|38.923|-119.905|8800
kirkwood|Kirkwood|CA|38.671|-120.066|8800
sugarbowl|Sugar Bowl|CA|39.293|-120.342|7600
sierra|Sierra-at-Tahoe|CA|38.792|-120.082|7800
mtrose|Mt. Rose|NV|39.320|-119.893|8900
mammoth|Mammoth Mountain|CA|37.640|-119.030|9800
bigbear|Big Bear|CA|34.225|-116.880|8000
shasta|Mt. Shasta|CA|41.325|-122.203|6000
bachelor|Mt. Bachelor|OR|43.991|-121.676|7500
hood|Mt. Hood Meadows|OR|45.334|-121.662|6000
timberline|Timberline|OR|45.338|-121.708|6500
baker|Mt. Baker|WA|48.857|-121.678|4400
crystal|Crystal Mountain|WA|46.931|-121.489|5700
stevens|Stevens Pass|WA|47.741|-121.091|4900
snoqualmie|Snoqualmie|WA|47.420|-121.420|3900
alyeska|Alyeska|AK|60.966|-149.080|1800
schweitzer|Schweitzer|ID|48.373|-116.625|5400
sunvalley|Sun Valley|ID|43.678|-114.365|7700
brundage|Brundage|ID|45.005|-116.140|6900
bogus|Bogus Basin|ID|43.768|-116.094|6800
whitefish|Whitefish|MT|48.490|-114.352|5800
bigsky|Big Sky|MT|45.279|-111.430|8700
bridger|Bridger Bowl|MT|45.815|-110.915|7300
jackson|Jackson Hole|WY|43.592|-110.862|8400
targhee|Grand Targhee|WY|43.785|-110.932|8700
alta|Alta|UT|40.576|-111.633|9600
snowbird|Snowbird|UT|40.567|-111.655|9700
parkcity|Park City|UT|40.635|-111.522|8400
deervalley|Deer Valley|UT|40.615|-111.488|8300
brighton|Brighton|UT|40.595|-111.578|9500
snowbasin|Snowbasin|UT|41.205|-111.873|7800
powdermtn|Powder Mountain|UT|41.379|-111.772|8200
brianhead|Brian Head|UT|37.693|-112.838|10000
vail|Vail|CO|39.606|-106.362|10300
beavercreek|Beaver Creek|CO|39.580|-106.520|10000
breckenridge|Breckenridge|CO|39.476|-106.080|11000
keystone|Keystone|CO|39.575|-105.940|10800
copper|Copper Mountain|CO|39.485|-106.160|10900
abasin|Arapahoe Basin|CO|39.632|-105.872|11600
winterpark|Winter Park|CO|39.868|-105.775|10500
steamboat|Steamboat|CO|40.460|-106.760|8900
aspen|Aspen Snowmass|CO|39.185|-106.955|10200
crestedbutte|Crested Butte|CO|38.888|-106.945|10500
telluride|Telluride|CO|37.920|-107.830|10700
purgatory|Purgatory|CO|37.625|-107.830|9700
wolfcreek|Wolf Creek|CO|37.468|-106.795|11000
taos|Taos|NM|36.575|-105.452|10500
snowbowl|Arizona Snowbowl|AZ|35.330|-111.700|10200
stowe|Stowe|VT|44.535|-72.790|2800
jaypeak|Jay Peak|VT|44.930|-72.515|2900
killington|Killington|VT|43.615|-72.805|2900
sugarbush|Sugarbush|VT|44.135|-72.895|2800
stratton|Stratton|VT|43.110|-72.920|2900
whiteface|Whiteface|NY|44.370|-73.890|2700
cannon|Cannon|NH|44.165|-71.705|2900
sugarloaf|Sugarloaf|ME|45.040|-70.315|2800
sundayriver|Sunday River|ME|44.465|-70.875|2000
snowshoe|Snowshoe|WV|38.405|-79.995|4500
beechmtn|Beech Mountain|NC|36.187|-81.878|5200
sunshine|Banff Sunshine|AB|51.085|-115.780|7550
lakelouise|Lake Louise|AB|51.455|-116.130|7000
norquay|Mt. Norquay|AB|51.203|-115.605|6000
nakiska|Nakiska|AB|50.943|-115.165|6200
marmot|Marmot Basin|AB|52.800|-118.085|6900
castle|Castle Mountain|AB|49.318|-114.420|5900
whistler|Whistler Blackcomb|BC|50.085|-122.935|5400
revelstoke|Revelstoke|BC|50.955|-118.135|5200
kickinghorse|Kicking Horse|BC|51.295|-117.075|6000
fernie|Fernie|BC|49.500|-115.095|5000
redmtn|Red Mountain|BC|49.105|-117.845|5200
whitewater|Whitewater|BC|49.440|-117.145|6000
bigwhite|Big White|BC|49.725|-118.930|6400
sunpeaks|Sun Peaks|BC|50.905|-119.905|5800
panorama|Panorama|BC|50.460|-116.260|5700
tremblant|Mont-Tremblant|QC|46.215|-74.580|2000
niseko|Niseko|Japan|42.865|140.690|2600
rusutsu|Rusutsu|Japan|42.745|140.900|2200
furano|Furano|Japan|43.320|142.345|2200
hakuba|Hakuba|Japan|36.700|137.825|4500
nozawa|Nozawa Onsen|Japan|36.920|138.460|3900
myoko|Myoko|Japan|36.880|138.150|4000
chamonix|Chamonix|France|45.960|6.880|6900
valdisere|Val d'Isère|France|45.445|6.960|7900
courchevel|Courchevel|France|45.400|6.635|7000
zermatt|Zermatt|Switzerland|46.000|7.735|8500
verbier|Verbier|Switzerland|46.085|7.240|7500
andermatt|Andermatt|Switzerland|46.640|8.615|7200
stanton|St. Anton|Austria|47.140|10.250|6900
kitzbuhel|Kitzbühel|Austria|47.425|12.370|5200
cortina|Cortina|Italy|46.530|12.130|6300
are|Åre|Sweden|63.410|13.070|2300`.split('\n').map((l) => { const [id, name, region, lat, lon, ft] = l.split('|'); return { id, name, region, lat: +lat, lon: +lon, ft: +ft }; });
const BY = new Map(AREAS.map((a) => [a.id, a]));
// The resorts whose snow report other sites may read, all in one format, in centimeters. Listed at skibig3.com/api.
const REPORTS = { sunshine: 'https://xml.skibanff.com/', lakelouise: 'https://wp.skibig3.com/xml-ll', norquay: 'https://xml.banffnorquay.com/' };
const fs = require('fs'), path = require('path');
const USDA = 'https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/';

module.exports = ({ dataDir, getJson, getText, cached, milesAndBearing, picked, watched, localDay }) => {
  const inches = (cm) => (cm == null ? null : Math.round(cm / 2.54 * 10) / 10);
  const addDays = (d, n) => localDay(new Date(new Date(d + 'T12:00').getTime() + n * 86400000));

  // ---------- forecast ----------
  // Many places in one request; Open-Meteo counts each as a call and allows 10,000 a day.
  async function forecast(list, past = 0) {
    const j = await getJson(`https://api.open-meteo.com/v1/forecast?models=ecmwf_ifs&daily=snowfall_sum,temperature_2m_max,temperature_2m_min&forecast_days=${past ? 1 : 15}&past_days=${past}&timezone=auto&temperature_unit=fahrenheit&precipitation_unit=inch&latitude=${list.map((a) => a.lat)}&longitude=${list.map((a) => a.lon)}&elevation=${list.map((a) => Math.round(a.ft * 0.3048))}`);
    const all = Array.isArray(j) ? j : [j]; if (all.length !== list.length) throw new Error('The snow forecast came back incomplete');
    return new Map(list.map((a, i) => { const d = all[i].daily; const days = d.time.map((date, k) => ({ date, snow: d.snowfall_sum[k], hi: d.temperature_2m_max[k], lo: d.temperature_2m_min[k] })).filter((x) => x.snow != null); days.tz = all[i].timezone; return [a.id, days]; }));
  }
  const world = () => cached('snow:world', 3 * 3600, () => forecast(AREAS));

  // ---------- measured depth ----------
  const stations = () => cached('snow:stations', 7 * 86400, async () => (await getJson(USDA + 'stations?stationTriplets=*:*:SNTL&activeOnly=true')).map((s) => ({ id: s.stationTriplet, name: s.name, state: s.stateCode, ft: s.elevation, lat: s.latitude, lon: s.longitude })));
  const series = (r) => new Map(r.map((s) => [s.stationTriplet, ((s.data || [])[0] || { values: [] }).values]));
  // Every station's depth and the water in it for the last 8 days: a request holds 1,000 station readings, so one for each.
  const measured = () => cached('snow:measured', 3 * 3600, async () => {
    const [all, depth, water] = await Promise.all([stations(), ...['SNWD', 'WTEQ'].map(async (e) => series(await getJson(`${USDA}data?stationTriplets=*:*:SNTL&elements=${e}&duration=DAILY&beginDate=-8&endDate=0`)))]);
    const fresh = localDay(new Date(Date.now() - 3 * 86400000)), out = [];
    for (const s of all) {
      const d = (depth.get(s.id) || []).filter((x) => x.value != null), w = new Map((water.get(s.id) || []).map((x) => [x.date, x.value])), last = d[d.length - 1];
      if (!last || last.date < fresh) continue;
      const swe = w.get(last.date), density = swe / last.value;
      // the depth sensors now and then echo off something else: snow holds roughly 5 to 60% water, so a depth that doesn't fit its weight is left out
      if (last.value > 0 && !(density > 0.05 && density < 0.6)) continue;
      const gains = {}; for (let i = 1; i < d.length; i++) { const up = d[i].value - d[i - 1].value, wet = w.get(d[i].date) - w.get(d[i - 1].date); if (addDays(d[i - 1].date, 1) === d[i].date) gains[d[i].date] = up > 0 && wet >= up * 0.03 ? up : 0; } // a day's reading is the one at its end
      out.push({ ...s, depth: last.value, week: Object.values(gains).reduce((n, x) => n + x, 0), gains, date: last.date });
    }
    if (!out.length) throw new Error('No snow station has a recent reading');
    return out;
  });
  // The station that best stands in for a ski area: close by and at a similar height, 300 feet counting as much as a mile.
  async function stationFor(a) {
    if (!/^[A-Z]{2}$/.test(a.region)) return null;
    const near = (await measured()).map((s) => ({ ...s, miles: milesAndBearing(a.lat, a.lon, s.lat, s.lon).miles })).filter((s) => s.miles < 15 && Math.abs(s.ft - a.ft) < 2000).sort((x, y) => x.miles + Math.abs(x.ft - a.ft) / 300 - y.miles - Math.abs(y.ft - a.ft) / 300)[0];
    if (!near) return null;
    const out = { kind: 'station', name: near.name, miles: Math.round(near.miles), ft: near.ft, depth: near.depth, week: near.week, gains: near.gains, day: null, normal: null, date: near.date };
    // the last hours, and how the snowpack compares with the middle year for the date; the page can do without either
    await Promise.all([
      cached('snow:hours:' + near.id, 1800, async () => series(await getJson(`${USDA}data?stationTriplets=${near.id}&elements=SNWD&duration=HOURLY&beginDate=-30&endDate=0`)).get(near.id)).then((h) => {
        const v = (h || []).filter((x) => x.value != null), last = v[v.length - 1]; if (!last) return;
        const at = (x) => Date.parse(x.date.replace(' ', 'T') + 'Z'), was = v.find((x) => at(last) - at(x) <= 25 * 3600000 && at(last) - at(x) >= 23 * 3600000);
        if (Math.abs(last.value - near.depth) > 48) return; // a stray echo
        out.depth = last.value; out.date = last.date.slice(0, 10); if (was) out.day = Math.max(0, last.value - was.value);
      }).catch(() => {}),
      cached('snow:normal:' + near.id, 6 * 3600, async () => series(await getJson(`${USDA}data?stationTriplets=${near.id}&elements=WTEQ&duration=DAILY&beginDate=-3&endDate=0&centralTendencyType=MEDIAN`)).get(near.id)).then((v) => {
        const x = (v || []).filter((y) => y.value != null && y.median > 0).pop(); if (x) out.normal = Math.round(x.value / x.median * 100);
      }).catch(() => {})]);
    return out;
  }
  // ---------- the resort's own report ----------
  function readReport(xml) {
    const val = (k) => { const m = xml.match(new RegExp(`<${k}>\\s*(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?\\s*</${k}>`)); return m && m[1].trim() !== '' ? m[1].trim() : null; }, n = (k) => { const v = val(k); return v != null && isFinite(v) ? +v : null; };
    const both = (k) => n(k + '-upper') ?? n(k + '-lower'); // some report two heights; the upper one is where the skiing is
    const date = (val('last_updated') || '').slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(date) || both('base') == null) throw new Error('The snow report could not be read');
    return { kind: 'report', depth: inches(both('base')), day: inches(both('snowfall-24-hours')), week: inches(both('snowfall-7-days')), season: inches(both('snowfall-total')), lifts: n('lifts-open'), liftsAll: n('lifts-total'), runs: n('runs-open'), runsAll: n('runs-total'), date };
  }
  // A report has the last 24 hours and the last 7 days, not each day. The 24 hours are kept as they come in, so that days fill in one by one.
  const KEPT = path.join(dataDir, 'snow-reports.json');
  const kept = () => { try { return JSON.parse(fs.readFileSync(KEPT, 'utf8')); } catch (e) { return {}; } };
  const reportFor = (a) => cached('snow:report:' + a.id, 1800, async () => {
    const r = readReport(await getText(REPORTS[a.id])), all = kept(), mine = all[a.id] || {}, eve = addDays(r.date, -1); // a morning's 24 hours are mostly the day before
    if (r.day != null && mine[eve] !== r.day) { mine[eve] = r.day; all[a.id] = Object.fromEntries(Object.entries(mine).sort().slice(-30)); try { fs.writeFileSync(KEPT, JSON.stringify(all)); } catch (e) { /* the page does without */ } }
    return { ...r, gains: mine };
  });
  // The 7 days before today, each { date, snow }: measured where there is a station or report, otherwise the model's own estimate.
  // What a resort's 7-day total holds beyond the days known one by one is lump: { from, to, days, snow }.
  async function before(a, now, today) {
    const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 7));
    if (!now) { const m = (await cached('snow:past:' + a.id, 3 * 3600, () => forecast([a], 7))).get(a.id); return { estimated: true, past: days.map((date) => ({ date, snow: (m.find((x) => x.date === date) || {}).snow ?? null })) }; }
    const past = days.map((date) => ({ date, snow: now.gains[date] ?? null }));
    if (now.kind !== 'report' || now.week == null) return { past };
    const span = Array.from({ length: 7 }, (_, i) => addDays(now.date, i - 7)), open = span.filter((x) => now.gains[x] == null), left = Math.max(0, now.week - span.reduce((n, x) => n + (now.gains[x] || 0), 0));
    return { past, lump: open.length ? { from: open[0], to: open[open.length - 1], days: open.length, snow: left } : null };
  }

  // ---------- the pages ----------
  const coming = (t) => !(t.to && t.to < localDay(new Date()));
  // A watched place is a listed ski area, or anywhere else with its own name, position and height. One with a trip coming up is already on the page.
  const area = (w) => BY.get(w.id) || (w.name && isFinite(w.lat) ? { region: '', ft: 0, ...w, id: `${w.lat},${w.lon}` } : null);
  const watching = () => { const going = new Set(picked().filter(coming).map((t) => t.id)); return watched().map(area).filter((a) => a && !going.has(a.id)); };
  // The first page has room for four. Watched places fill what the trips leave if they all fit there, and otherwise have a second page.
  function pages() {
    const n = picked().filter((t) => BY.has(t.id) && coming(t)).length, W = watching(), free = Math.max(0, 4 - n), here = W.length <= free ? W.length : n ? 0 : free;
    return { first: W.slice(0, here), second: W.slice(here) };
  }

  async function snow() {
    const today = localDay(new Date()), trips = picked().map((t) => ({ ...t, area: BY.get(t.id) })).filter((t) => t.area && coming(t)).sort((a, b) => (a.from || '9') < (b.from || '9') ? -1 : (a.from || '9') > (b.from || '9') ? 1 : 0);
    const { first, second } = pages(), own = [...first, ...second].filter((a) => !BY.has(a.id));
    const [ahead, ground, extra] = await Promise.all([world().catch((e) => ({ error: e.message })), measured().catch((e) => ({ error: e.message })), own.length ? cached('snow:own:' + own.map((a) => a.id + '/' + a.ft).join(), 3 * 3600, () => forecast(own)).catch(() => new Map()) : new Map()]);
    if (ahead.error && ground.error) throw new Error('The snow sources are not answering');
    const row = async ({ area: a, from, to }) => {
      let now = null; for (const get of [REPORTS[a.id] && reportFor, stationFor]) { if (!get || now) continue; try { now = await get(a); if (now && now.date < addDays(today, -4)) now = null; } catch (e) { /* the next source, or none */ } }
      const days = (BY.has(a.id) ? !ahead.error && ahead.get(a.id) : extra.get(a.id)) || null, there = days ? new Date().toLocaleDateString('en-CA', { timeZone: days.tz }) : today; // the date at the mountain
      const was = await before(a, now, there).catch(() => ({ past: [] })); if (now) { now = { ...now }; delete now.gains; }
      return { id: a.id, name: a.name, region: a.region, ft: a.ft, from: from || null, to: to || null, now, today: there, ...was, days };
    };
    const [list, one, two] = await Promise.all([trips, first.map((a) => ({ area: a })), second.map((a) => ({ area: a }))].map((l) => Promise.all(l.map(row))));
    const plain = (t) => t.toLowerCase().replace(/[^a-z ]/g, '');
    const place = (s) => { const n = AREAS.map((a) => [a, milesAndBearing(a.lat, a.lon, s.lat, s.lon).miles]).sort((x, y) => x[1] - y[1])[0]; return { name: s.name.replace(/\s*#\d+$/, ''), region: s.state, ft: s.ft, near: n[1] < 10 && !plain(s.name).includes(plain(n[0].name)) ? n[0].name : null }; };
    const top = (k) => (ground.error ? null : ground.filter((s) => s[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 8).map((s) => ({ ...place(s), v: s[k] })));
    return { time: new Date().toISOString(), trips: list, watch: one, watch2: two, deep: top('depth'), fresh: top('week'),
      coming: ahead.error ? null : AREAS.map((a) => ({ id: a.id, name: a.name, region: a.region, v: ahead.get(a.id).slice(0, 7).reduce((n, x) => n + x.snow, 0) })).filter((x) => x.v >= 1).sort((a, b) => b.v - a.v).slice(0, 12) };
  }
  return { snow, second: () => pages().second.length > 0, has: (id) => BY.has(id), name: (id) => (BY.get(id) || {}).name, list: () => AREAS.map(({ id, name, region }) => ({ id, name, region })) };
};
