// desk-weather.js -- the real weather where each team's stadium stands, for the News Desk's set.
//
//   DeskWeather.of('Team Name')  ->  null, or
//     { town, temp (F), kind: 'snow' | 'rain' | null, hard 0-1, cloud 0-1, fog 0-1, ground 0-1 (snow lying), wind (mph), from (deg), words }
//     (thunder: true when there's a thunderstorm there)
//   DeskWeather.ahead(name, when)   the forecast for the three hours from then: { town, temp, kind, hard, thunder, cloud, wind, pop (% chance), say }
//   DeskWeather.past(name, year, week)   the same for a past Sunday's kickoff, with `day`, the day of the year it was
//   DeskWeather.week(name, year, week)   for a weekly recap or a flashback: past(), or the snowiest hour of that week's games (any day, Thursday
//                                   to Monday) if that was snowier; `when` is that day then ('Monday'). Real weather either way
//   DeskWeather.recall(year, week)  a week too new for that file: fetches it, and past() has it from then on
//   DeskWeather.start()             reads it now and every 15 minutes
//
// National Weather Service airport stations (no key): what they measured, not a forecast. A station can go quiet for
// hours, or leave the sky out of a report, so each town has a few, nearest first. Snow on the ground, which stations
// don't report, comes from Open-Meteo, which also stands in for a town with no fresh report at all.
// The forecast is the Weather Service's own, hour by hour for six and a half days; Open-Meteo's covers the days after that.
// Towns only: nothing here says where in a town anyone is.
// To try a look: desk.html?wx=snow (or rain, storm, fog, cloudy, clear, flurries), and &temp=15 for any temperature.
(function () {
  'use strict';
  const TOWNS = {
    branford: { town: 'Branford, CT', at: [41.28, -72.82], st: ['KHVN', 'KMMK'], grid: 'OKX/69,74' },
    boston: { town: 'Boston, MA', at: [42.36, -71.06], st: ['KBOS', 'KBED'], grid: 'BOX/71,101' },
    springfield: { town: 'Springfield, MA', at: [42.10, -72.59], st: ['KBAF', 'KCEF'], grid: 'BOX/22,80' },
    smithfield: { town: 'Smithfield, RI', at: [41.92, -71.55], st: ['KSFZ', 'KPVD'], grid: 'BOX/58,78' },
    dover: { town: 'Dover, NH', at: [43.20, -70.87], st: ['KPSM', 'KLWM', 'KCON', 'KMHT'], grid: 'GYX/56,33' },
    statecollege: { town: 'State College, PA', at: [40.79, -77.86], st: ['KUNV', 'KAOO', 'KIPT'], grid: 'CTP/69,57' },
  };
  const HOME = { branford: ['Bababooey', 'Just End The Season', 'Lady and the Champs', 'The All-Star Aces', 'Branford Crabs', 'Gary and the Conquerors', "Jamie's Finest Team", 'The Oscar Dynasty', 'Joe Buck Yourself', 'Raiderz', 'Stony Creek Gunners', 'The Howling Hurricanes', 'The Blizzard Blitzkriegs', "Erika's Valkyrie Vanguard", 'The Hotchkiss Hoplites', 'The Team', 'Branford Blast', "Eff's Ball Saxs", "Megatron's Army", "Sasa's Stormtroopers"],
    smithfield: ["Jason's Scary Team"], boston: ["Brittany's Ball Stealers"], dover: ['Little Jommy and the Jackasses', "Tina's Touchdown"], springfield: ["Abby's Aqua Army"], statecollege: ["Chase's Crusaders"], wilmington: ['Kenny GollaGoats'], bangor: ["Erika's Elite Enforcers"] };
  const PAST = { wilmington: [34.23, -77.94], bangor: [44.80, -68.77] }; // (teams no longer in the league: nothing to go and get, only what's in desk-wxpast.js)
  const norm = (n) => String(n || '').replace(/ '\d\d$/, '').replace(/[\u2018\u2019]/g, "'").trim().toLowerCase(), where = new Map(); for (const k in HOME) for (const n of HOME[k]) where.set(norm(n), k);
  const FRESH = 2.6 * 3600000, KEY = 'deskWx1', clamp = (x) => Math.max(0, Math.min(1, x)), num = (q) => (q && typeof q.value === 'number' ? q.value : null);
  const SKYC = { CLR: 0, SKC: 0, NCD: 0, NSC: 0, FEW: 0.2, SCT: 0.42, BKN: 0.75, OVC: 1, VV: 1 };
  let now = {}, timer = null;

  // one station's report -> what the set needs. sky: false when the report left the sky out (then only the temperature is used)
  function read(p, old) {
    const t = Date.parse(p.timestamp); if (!old && !(Date.now() - t < FRESH)) return null; const c = num(p.temperature), out = { t, temp: c == null ? null : Math.round(c * 9 / 5 + 32), wind: Math.round((num(p.windSpeed) || 0) / 1.609), from: num(p.windDirection) };
    const layers = p.cloudLayers || [], pw = (p.presentWeather || []).filter((x) => x && x.weather && !/vicinity/.test(x.modifier || '')); out.sky = !!(layers.length || pw.length || p.textDescription); const vis = num(p.visibility);
    out.cloud = layers.reduce((a, l) => Math.max(a, SKYC[l.amount] || 0), 0); out.fog = 0; out.kind = null; out.hard = 0;
    const has = (re) => pw.find((x) => re.test(x.weather)), hard = (x) => (x.intensity === 'heavy' ? 1 : x.intensity === 'light' ? 0.35 : 0.65), sn = has(/snow|ice|hail|sleet/), rn = has(/rain|drizzle|thunder/);
    if (sn) { out.kind = 'snow'; out.hard = hard(sn); } else if (rn) { out.kind = 'rain'; const th = has(/thunder/), wet = pw.filter((x) => /rain|drizzle|thunder/.test(x.weather)).map((x) => (/drizzle/.test(x.weather) ? 0.2 : hard(x))); out.hard = Math.max(...wet, th ? 0.65 : 0); if (th) out.thunder = true; } if (out.kind) out.cloud = Math.max(out.cloud, 0.85);
    if (has(/fog|mist|haze|smoke/) && vis != null) out.fog = clamp(1 - vis / 9000); return out;
  }
  // Open-Meteo's weather code, when no station has anything
  function fromCode(c) {
    const n = c.weather_code, o = { t: Date.now(), sky: true, temp: Math.round(c.temperature_2m), wind: Math.round(c.wind_speed_10m || 0), from: c.wind_direction_10m, cloud: clamp((c.cloud_cover || 0) / 100), fog: n === 45 || n === 48 ? 0.8 : 0, kind: null, hard: 0 };
    if (n === 68) { o.kind = 'snow'; o.hard = 0.35; o.mix = true; } else if ((n >= 71 && n <= 77) || n === 85 || n === 86) { o.kind = 'snow'; o.hard = /^(71|77|85)$/.test(n) ? 0.35 : n === 73 ? 0.65 : 1; } else if (n >= 51) { o.kind = 'rain'; o.hard = n < 58 ? 0.2 : /^(61|66|80)$/.test(n) ? 0.35 : /^(63|81|95)$/.test(n) ? 0.65 : 1; if (n >= 95) o.thunder = true; } if (o.kind) o.cloud = Math.max(o.cloud, 0.85); return o;
  }
  const get = async (u) => { const c = new AbortController(), k = setTimeout(() => c.abort(), 12000); try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(k); } };
  async function town(k) {
    let got = null; for (const s of TOWNS[k].st) { let o = null; try { o = read((await get(`https://api.weather.gov/stations/${s}/observations/latest`)).properties); } catch (e) { /* (the next one) */ } if (!o) continue; if (!got) got = o; else Object.assign(got, { sky: o.sky, cloud: o.cloud, fog: o.fog, kind: o.kind, hard: o.hard, thunder: o.thunder }); if (got.sky) break; }
    return got;
  }
  const say = (w) => (w.thunder ? 'thunderstorm' : w.mix ? 'rain and snow' : w.kind === 'snow' ? (w.hard < 0.5 ? 'light snow' : w.hard > 0.8 ? 'heavy snow' : 'snow') : w.kind === 'rain' ? (w.hard < 0.3 ? 'drizzle' : w.hard < 0.5 ? 'light rain' : w.hard > 0.8 ? 'heavy rain' : 'rain') : w.fog > 0.4 ? 'fog' : !w.sky ? '' : w.cloud > 0.9 ? 'cloudy' : w.cloud > 0.6 ? 'mostly cloudy' : w.cloud > 0.3 ? 'partly cloudy' : 'clear');
  const words = (w) => [w.temp != null ? `${w.temp}\u00b0` : '', say(w)].filter(Boolean).join(' ');
  const done = (k, w) => Object.assign({ ground: 0 }, w, { town: TOWNS[k].town, words: words(w), say: say(w) });
  // the Weather Service's words for an hour ("Chance Light Rain", "Mostly Cloudy") as one of Open-Meteo's codes and how much cloud
  function hourOf(q) {
    const t = String(q.shortForecast || '').toLowerCase(), lt = /light|slight(?! chance)/.test(t), hv = /heavy/.test(t), wind = Math.max(0, ...(String(q.windSpeed || '').match(/\d+/g) || []).map(Number));
    const c = /thunder/.test(t) ? 95 : /snow|sleet|flurr|ice|freez|wintry/.test(t) ? (/rain|sleet|freez|wintry|ice/.test(t) ? 68 : /flurr/.test(t) ? 77 : hv ? 75 : lt ? 71 : 73) : /drizzle/.test(t) ? 51 : /rain|shower/.test(t) ? (hv ? 65 : lt ? 61 : 63) : /fog/.test(t) ? 45 : 0;
    const cloud = c ? 95 : /mostly cloudy/.test(t) ? 75 : /partly|mostly sunny|mostly clear/.test(t) ? (/mostly/.test(t) ? 20 : 45) : /cloudy|overcast/.test(t) ? 100 : 0; return [q.temperature, c, (q.probabilityOfPrecipitation || {}).value || 0, cloud, wind];
  }
  let aheadAt = 0;
  async function forecasts() {
    if (Date.now() - aheadAt < 55 * 60000) return; aheadAt = Date.now(); let n = 0;
    await Promise.all(Object.keys(TOWNS).map(async (k) => { try { const p = (await get(`https://api.weather.gov/gridpoints/${TOWNS[k].grid}/forecast/hourly`)).properties.periods; if (!p || !p.length) return; (soon[k] = soon[k] || {}).n = { t0: Date.parse(p[0].startTime), at: Date.now(), h: p.map(hourOf) }; n++; } catch (e) { /* (the last one, or Open-Meteo's) */ } }));
    if (!n) aheadAt = Date.now() - 45 * 60000; else try { localStorage.setItem(KEY2, JSON.stringify(soon)); } catch (e) { /* (private window) */ }
  }
  let busy = false, deepAt = 0, deep = {}, soon = {}; const KEY2 = 'deskWxAhead2'; // (soon: each town's days ahead by the hour: n the Weather Service's, o Open-Meteo's)
  async function load() {
    if (busy) return; busy = true; forecasts();
    try {
      const ks = Object.keys(TOWNS), got = await Promise.all(ks.map(town));
      if (Date.now() - deepAt > 50 * 60000 || got.some((g) => !g || !g.sky)) try { // (once an hour will do for snow on the ground)
        const r = await get(`https://api.open-meteo.com/v1/forecast?latitude=${ks.map((k) => TOWNS[k].at[0])}&longitude=${ks.map((k) => TOWNS[k].at[1])}&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,snow_depth&hourly=temperature_2m,weather_code,precipitation_probability,cloud_cover,wind_speed_10m&forecast_days=9&timeformat=unixtime&temperature_unit=fahrenheit&wind_speed_unit=mph`);
        (Array.isArray(r) ? r : [r]).forEach((x, i) => { if (!x || !ks[i]) return; if (x.current) deep[ks[i]] = x.current; const h = x.hourly; if (h && h.time) (soon[ks[i]] = soon[ks[i]] || {}).o = { t0: h.time[0] * 1000, at: Date.now(), h: h.time.map((_, j) => [h.temperature_2m, h.weather_code, h.precipitation_probability, h.cloud_cover, h.wind_speed_10m].map((a) => (a && a[j] != null ? Math.round(a[j]) : null))) }; }); deepAt = Date.now(); try { localStorage.setItem(KEY2, JSON.stringify(soon)); } catch (e) { /* (private window) */ }
      } catch (e) { /* (no snow on the ground, then, unless it's falling) */ }
      const next = {}; ks.forEach((k, i) => {
        const d = Date.now() - deepAt < 2 * 3600000 ? deep[k] : null, live = d && Date.now() - deepAt < 20 * 60000; let w = got[i]; if (live && (!w || !w.sky)) { const o = fromCode(d); w = w ? Object.assign(o, { temp: w.temp == null ? o.temp : w.temp, wind: w.wind }) : o; }
        if (!w) { if (now[k] && Date.now() - now[k].t < FRESH) next[k] = now[k]; return; }
        const cm = d && typeof d.snow_depth === 'number' ? d.snow_depth * 100 : 0; w.ground = Math.max(cm < 0.5 ? 0 : clamp(0.35 + cm / 12), w.kind === 'snow' && (w.temp == null || w.temp <= 33) ? 0.3 + w.hard * 0.35 : 0); next[k] = done(k, w);
      });
      now = next; try { localStorage.setItem(KEY, JSON.stringify(now)); } catch (e) { /* (private window) */ }
    } finally { busy = false; }
  }
  const TRY = { snow: { kind: 'snow', hard: 0.8, cloud: 1, ground: 0.95, temp: 27, wind: 12 }, flurries: { kind: 'snow', hard: 0.3, cloud: 0.85, ground: 0.4, temp: 31, wind: 6 }, rain: { kind: 'rain', hard: 0.6, cloud: 1, temp: 48, wind: 9 }, storm: { kind: 'rain', hard: 1, thunder: true, cloud: 1, temp: 61, wind: 28 }, fog: { fog: 0.85, cloud: 0.9, temp: 44, wind: 2 }, cloudy: { cloud: 1, temp: 41, wind: 8 }, clear: { cloud: 0, temp: 52, wind: 4 } };
  function of(name) {
    const k = where.get(norm(name)); if (!k || !TOWNS[k]) return null; const ask = new URLSearchParams(location.search), tf = ask.get('temp'), q = tf ? { cloud: 0.2, wind: 5, ...(TRY[ask.get('wx')] || {}), temp: Number(tf) } : TRY[ask.get('wx')]; if (q) return done(k, Object.assign({ t: Date.now(), sky: true, cloud: 0, fog: 0, kind: null, hard: 0, from: 270 }, q));
    const w = now[k]; return w && Date.now() - w.t < FRESH + 3600000 ? w : null;
  }
  // what's coming: the worst of the three hours from then, with the temperature as it starts (nothing past eight days, or gone stale)
  const rank = (o) => (o.thunder ? 6 : 0) + (o.kind === 'snow' ? 4 : o.kind === 'rain' ? 2 : 0) + (o.kind ? o.hard : (o.fog || 0) * 0.5);
  function ahead(name, when) {
    const k = where.get(norm(name)), both = TOWNS[k] && soon[k]; if (!both) return null; let hs = null;
    for (const q of [both.n, both.o]) { if (!q || Date.now() - q.at > 14 * 3600000) continue; const i = Math.floor((when - q.t0) / 3600000), x = i < 0 ? [] : q.h.slice(i, i + 4).filter((h) => h[0] != null && h[1] != null); if (x.length >= 3) { hs = x; break; } } if (!hs) return null;
    const o = hs.map((h) => fromCode({ temperature_2m: h[0], weather_code: h[1], cloud_cover: h[3], wind_speed_10m: h[4] })).sort((a, b) => rank(b) - rank(a))[0]; o.temp = hs[0][0]; o.wind = Math.max(...hs.map((h) => h[4] || 0)); o.pop = Math.max(...hs.map((h) => h[2] || 0)); delete o.t; delete o.from; if (o.kind && o.pop < 20) { o.kind = null; o.hard = 0; o.thunder = o.mix = false; } // (hardly any chance of it: just the sky, then)
    return Object.assign(o, { town: TOWNS[k].town, say: say(o), rank: rank(o) });
  }
  // how it was there at 1 PM that Sunday (desk-wxpast.js), and which day of the year that was
  const FIRST = { 2024: [8, 8], 2025: [8, 7], 2026: [8, 13] }, NAMES = { wilmington: 'Wilmington, NC', bangor: 'Bangor, ME' };
  const sunday = (year, week) => (FIRST[year] ? new Date(Date.UTC(year, FIRST[year][0], FIRST[year][1] + (week - 1) * 7)) : null);
  const dig = (o, ...ks) => ks.reduce((v, k) => (v == null ? v : v[k]), o);
  function week(name, year, wk) { return past(name, year, wk, dig(window.DeskWxSnow, where.get(norm(name)), year, wk)); }
  function past(name, year, week, other) {
    const k = where.get(norm(name)), q = other || window.DeskWxPast && DeskWxPast[k] && DeskWxPast[k][year] && DeskWxPast[k][year][week - 1], f = FIRST[year]; if (!q) return null;
    const w = { t: 0, sky: true, temp: q[0], cloud: q[1], kind: [null, 'rain', 'snow'][q[2]], hard: q[3], fog: q[4], wind: q[5], from: q[6], ground: q[7] ? clamp(0.35 + q[7] * 2.54 / 12) : q[2] === 2 && q[0] <= 33 ? 0.3 + q[3] * 0.35 : 0 };
    if (q[8]) w.thunder = true; if (other) w.when = q[9] || ''; return Object.assign(w, { town: TOWNS[k] ? TOWNS[k].town : NAMES[k], words: words(w), day: dayOf(year, week) });
  }
  function dayOf(year, week) { const f = FIRST[year]; if (!f) return null; const day = Math.round((Date.UTC(year, f[0], f[1] + (week - 1) * 7) - Date.UTC(year, 0, 0)) / 86400000); return day > 366 ? day - 365 : day; }
  // A week that's only just been played isn't in that file yet (a weekly recap goes up on Tuesday): get it, into the same table.
  // The airports' own reports go back about a week; Open-Meteo has the last three months, and how much snow was lying.
  const KEY3 = 'deskWxRecall3', early = new Set(), snowy = (q) => (q[2] === 2 ? 1 + q[3] : 0) + Math.min(q[7] || 0, 6) / 6; // (early: weeks looked at before their last game was over)
  // when that week's games were on: every hour of them
  async function gameHours(year, week, t0) {
    let ks = []; try { ks = ((await get(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${year}&seasontype=2&week=${week}`)).events || []).map((e) => Date.parse(e.date)).filter((t) => Math.abs(t - t0) < 6 * 86400000); } catch (e) { /* (the usual times, then) */ }
    if (!ks.length) ks = [-64.75, 0, 3.4, 7.3, 31.25].map((h) => t0 + h * 3600000); return [...new Set(ks.flatMap((t) => [1, 2, 3].map((h) => Math.floor(t / 3600000 + h) * 3600000)))].sort((a, b) => a - b);
  }
  async function recall(year, week) {
    const P = window.DeskWxPast = window.DeskWxPast || {}, N = window.DeskWxSnow = window.DeskWxSnow || {}, d = sunday(year, week); if (!d) return; const id = year + '-' + week, has = (k) => P[k] && P[k][year] && P[k][year][week - 1] && !early.has(id), put = (k, row, sn) => { ((P[k] = P[k] || {})[year] = P[k][year] || [])[week - 1] = row; const y = ((N[k] = N[k] || {})[year] = N[k][year] || {}); if (sn) y[week] = sn; else delete y[week]; };
    let kept = {}; try { kept = JSON.parse(localStorage.getItem(KEY3) || '{}') || {}; } catch (e) { /* (private window) */ } for (const k in kept[id] || {}) if (TOWNS[k] && !has(k)) put(k, ...kept[id][k]);
    const ks = Object.keys(TOWNS).filter((k) => !has(k) && !(kept[id] || {})[k]); if (!ks.length) return;
    const iso = d.toISOString().slice(0, 10), noon = new Date(iso + 'T17:00:00Z'), gap = 17 - Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(noon)), t0 = Date.parse(iso + 'T13:00:00Z') + gap * 3600000, age = Date.now() - t0; if (age < 3600000 || age > 88 * 86400000) return; // (t0: 1 PM Eastern)
    const on = (await gameHours(year, week, t0)).filter((t) => t <= Date.now()), all = Date.now() > t0 + 35 * 3600000, from = Math.min(t0, on[0] || t0) - 40 * 60000, to = Math.max(t0 + 3 * 3600000, (on[on.length - 1] || 0) + 40 * 60000), day = (t) => new Date(t).toISOString().slice(0, 10), stamp = (t) => new Date(t).toISOString().slice(0, 19) + 'Z';
    const got = {}, row = (list, lying) => { const a = list[0], sky = list.find((w) => w.sky) || a, wet = list.filter((w) => w.kind).sort((x, y) => y.hard - x.hard)[0]; return [a.temp, Math.max(sky.cloud || 0, wet ? 0.85 : 0), !wet ? 0 : wet.kind === 'snow' ? 2 : 1, wet ? wet.hard : 0, sky.fog || 0, a.wind || 0, a.from == null ? 270 : a.from, lying || 0, list.some((w) => w.thunder) ? 1 : 0]; };
    const near = (l, t, lo, hi) => l.filter((w) => w.t >= t - lo && w.t <= t + hi).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t)), deep = {}, model = {};
    const deepP = get(`https://api.open-meteo.com/v1/forecast?latitude=${ks.map((k) => TOWNS[k].at[0])}&longitude=${ks.map((k) => TOWNS[k].at[1])}&start_date=${day(from)}&end_date=${day(to)}&hourly=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,snow_depth&timezone=GMT&timeformat=unixtime&temperature_unit=fahrenheit&wind_speed_unit=mph`).then((r) => (Array.isArray(r) ? r : [r])).catch(() => []);
    if (Date.now() - from < 7 * 86400000 || age < 7 * 86400000) await Promise.all(ks.map(async (k) => { for (const s of TOWNS[k].st) { try { const mid = (from + to) / 2, /* (in two halves: it stops at 500 reports, and some airports send one every five minutes) */ r = await Promise.all([[from, mid], [mid, to]].map(([a, b]) => get(`https://api.weather.gov/stations/${s}/observations?start=${stamp(a)}&end=${stamp(b)}`))), l = r.flatMap((q) => q.features || []).map((f) => read(f.properties, true)).filter((w) => w && w.temp != null), sun = near(l, t0, 40 * 60000, 3 * 3600000); if (sun.length && sun.some((w) => w.sky)) { got[k] = l; return; } } catch (e) { /* (the next one) */ } } }));
    (await deepP).forEach((x, i) => { const h = x && x.hourly, k = ks[i]; if (!h || !k || !h.time) return; model[k] = h.time.map((t, j) => (h.temperature_2m[j] == null ? null : { ...fromCode({ temperature_2m: h.temperature_2m[j], weather_code: h.weather_code[j], cloud_cover: h.cloud_cover[j], wind_speed_10m: h.wind_speed_10m[j], wind_direction_10m: h.wind_direction_10m[j] }), t: t * 1000 })).filter(Boolean); deep[k] = new Map(h.time.map((t, j) => { const n = ((h.snow_depth || [])[j] || 0) * 39.4; return [t * 1000, n < 0.3 ? 0 : n]; })); });
    const keep = {}; for (const k of ks) { const l = got[k] || model[k]; if (!l) continue; const lying = (t) => (deep[k] && deep[k].get(Math.floor(t / 3600000) * 3600000)) || 0, sun = near(l, t0, 40 * 60000, got[k] ? 3 * 3600000 : 2 * 3600000); if (!sun.length) continue; const q = row(sun, lying(t0)); let top = null;
      for (const t of on) { const a = near(l, t, 36 * 60000, 36 * 60000), sn = a.filter((w) => w.kind === 'snow'); if (!a.length) continue; const z = row(a.filter((w) => w.kind !== (sn.length * 2 >= a.length ? 'rain' : 'snow')), lying(t)); if (!top || snowy(z) > snowy(top)) { top = z; top[9] = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long' }).format(new Date(t)); } }
      const sn = top && snowy(top) > snowy(q) + 0.05 ? top : null; keep[k] = [q, sn]; put(k, q, sn); }
    if (all) early.delete(id); else early.add(id);
    if (all && Object.keys(keep).length) try { const a = { ...kept, [id]: { ...(kept[id] || {}), ...keep } }, ids = Object.keys(a).slice(-6); localStorage.removeItem('deskWxRecall'); localStorage.setItem(KEY3, JSON.stringify(Object.fromEntries(ids.map((q) => [q, a[q]])))); } catch (e) { /* (private window) */ }
  }
  function start() { if (timer) return; try { now = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { now = {}; } try { soon = JSON.parse(localStorage.getItem(KEY2) || '{}') || {}; } catch (e) { soon = {}; } load(); timer = setInterval(() => { if (!document.hidden) load(); }, 15 * 60000); }
  // where a team's town is, for its own sunrise and sunset
  const at = (name) => { const k = where.get(norm(name)); return k ? (TOWNS[k] ? TOWNS[k].at : PAST[k]) : undefined; };
  window.DeskWeather = { of, ahead, past, week, dayOf, recall, sunday, at, town: (name) => where.get(norm(name)) || null, start, load, _read: read, _code: fromCode, _hour: hourOf, _all: () => now, TRY };
})();
