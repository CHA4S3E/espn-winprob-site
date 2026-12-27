// recap-video.js -- the weekly recap: a short film of one finished week, shot in the teams' own stadiums.
//
// A cold open, every final, the game of the week told in its own building (the matchup, the win-chance line with the plays
// that moved it, the final), the upset, the player of the week, the lineup call that cost the most, the awards, the
// standings sliding into their new order (the bracket, in the playoffs) and what's next. A title week ends with the champion.
// The stadiums are desk-set.js; without it (no 3D here) the same film plays over a drawn backdrop.
//
//   const show = await RecapVideo.build(sb, { leagueId, name, studio, year, week, teams })
//   const p = RecapVideo.play(canvas, show, { onLine, onCue, onEnd })   // onLine(text), onCue(sting) per scene
//   p.stop()
//   await RecapVideo.save(show, { onProgress })    // makes the file a frame at a time, so it's smooth whatever the computer
//   RecapVideo.openModal(sb, opts)                 // the player page (recap.html) over the page it's called from
//   RecapVideo.url(opts)                           // that page's address, to open or share
(function () {
  'use strict';
  const W = 1920, H = 1080;

  // ================================================================ the week
  async function fetchAll(build) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      let { data, error } = await build(from, from + 999); if (error) { await new Promise((r) => setTimeout(r, 900)); ({ data, error } = await build(from, from + 999)); } // (a busy database: once more)
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < 1000) return out;
    }
  }
  function loadImage(src) {
    return new Promise((res) => {
      if (!src) return res(null);
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => res(img); img.onerror = () => res(null); img.src = src;
      setTimeout(() => res(null), 6000);
    });
  }
  const optional = async (q) => { try { const { data, error } = await q; return error ? [] : data || []; } catch (e) { return []; } };
  const TD = { pass_td: 'touchdown pass', rush_td: 'rushing touchdown', rec_td: 'touchdown catch', dst_score: 'defensive touchdown' };
  const photoOf = (p) => (Number(p.id) < 0 ? `https://a.espncdn.com/i/teamlogos/nfl/500/${String(p.tm || '').toLowerCase()}.png` : `https://a.espncdn.com/i/headshots/nfl/players/full/${p.id}.png`);
  const by = (arr, f) => arr.slice().sort((x, y) => f(y) - f(x))[0];

  const level = (m) => Math.round(m.hs * 100) === Math.round(m.as * 100); // (to the hundredth, the way ESPN decides it)
  // a game's win-% line, from its first points to its last change, thinned without losing a peak or a low
  function lineOf(pts, max = 260) {
    if (pts.length < 3) return pts;
    let a = pts.findIndex((p) => p.hs + p.as > 0), b = pts.length - 1; a = Math.max(0, a - 1); while (b > a + 2 && pts[b - 1].v === pts[b].v) b--;
    const s = pts.slice(a, b + 1); if (s.length <= max) return s;
    const n = Math.ceil(s.length / (max / 2)), out = [s[0]];
    for (let i = 1; i < s.length - 1; i += n) { const c = s.slice(i, Math.min(i + n, s.length - 1)), lo = c.reduce((x, y) => (y.v < x.v ? y : x)), hi = c.reduce((x, y) => (y.v > x.v ? y : x)); if (lo === hi) out.push(lo); else out.push(...(lo.ts < hi.ts ? [lo, hi] : [hi, lo])); }
    out.push(s[s.length - 1]); return out;
  }
  // the biggest jumps on it, well apart, with whoever scored right then
  function turnsOf(m, events, max = 3) {
    const s = m.line, J = []; for (let i = 1; i < s.length; i++) { const j = Math.max(0, i - 2); J.push({ i, d: s[i].v - s[j].v }); }
    const got = []; for (const j of J.sort((x, y) => Math.abs(y.d) - Math.abs(x.d))) { if (Math.abs(j.d) < 6 || got.length >= max) break; if (got.every((g) => Math.abs(g.i - j.i) > s.length * 0.11)) got.push(j); }
    return got.sort((x, y) => x.i - y.i).map((j) => {
      const team = j.d > 0 ? m.home : m.away, at = Date.parse(s[j.i].ts), e = events.filter((q) => q.team_id === team && TD[q.kind] && Math.abs(Date.parse(q.ts) - at) < 8 * 60000).sort((x, y) => Math.abs(Date.parse(x.ts) - at) - Math.abs(Date.parse(y.ts) - at))[0];
      return { i: j.i, d: Math.abs(j.d), team, who: e ? e.player_name : null, what: e ? TD[e.kind] : null, ts: s[j.i].ts, hs: s[j.i].hs, as: s[j.i].as };
    });
  }

  // (that week's weather, if it's too new to be on file. The film never waits long for it)
  const air = (year, week) => Promise.race([window.DeskWeather && DeskWeather.recall ? DeskWeather.recall(year, week).catch(() => null) : null, new Promise((r) => setTimeout(r, 6000))]);
  async function build(sb, o) {
    const [lg] = await optional(sb.from('leagues').select('name, slug, playoff_spots').eq('id', o.leagueId));
    const teams = {};
    if (o.teams && Object.keys(o.teams).length) Object.assign(teams, o.teams);
    else {
      const { data } = await sb.from('teams').select('id, espn_team_name, team_settings(color, display_name, emoji, logo_url)').eq('league_id', o.leagueId);
      for (const t of data || []) { const s = t.team_settings || {}; teams[t.id] = { id: t.id, design: window.DeskLooks ? DeskLooks.design(t.id) : '', name: s.display_name || t.espn_team_name, color: s.color || '#1a3fa0', emoji: s.emoji || '', logoUrl: s.logo_url || '' }; }
    }
    const summary = await fetchAll((a, b) => sb.from('snapshot_summary').select('week, matchup_id, team_id, is_home, actual_score, all_starters_done, ts, pregame_win_prob, pregame_expected_score').eq('league_id', o.leagueId).eq('year', o.year).lte('week', o.week).range(a, b));
    const latest = new Map();
    for (const r of summary) { const k = r.week + '|' + r.matchup_id + '|' + r.team_id, ex = latest.get(k); if (!ex || r.ts > ex.ts) latest.set(k, r); }

    // the playoffs, as they stood after this week (the regular season's last week is the one before they start)
    const L = { id: o.leagueId, name: (lg && lg.name) || o.name, year: o.year, week: o.week, playoffSpots: Number(lg && lg.playoff_spots) || 6, regEnd: 14, summary, matchups: [], teams, standings: [] };
    const P = window.DeskPlayoffs; let br = null, leg = null;
    if (P) { L.regEnd = P.format(L).rounds[0].weeks[0] - 1; if (o.week > L.regEnd) { try { br = P.bracket(L); leg = P.legOf(L, o.week); } catch (e) { br = null; } } }

    const games = new Map(); for (const r of latest.values()) { const k = r.week + '|' + r.matchup_id; if (!games.has(k)) games.set(k, []); games.get(k).push(r); }
    const finals = [], record = new Map(Object.keys(teams).map((id) => [id, { id, w: 0, l: 0, t: 0, pf: 0, prevW: 0, prevL: 0, prevT: 0, prevPf: 0 }]));
    for (const g of games.values()) {
      if (g.length !== 2 || !g[0].all_starters_done || !g[1].all_starters_done) continue;
      const [h, a] = g[0].is_home ? g : [g[1], g[0]], wk = h.week, hs = Number(h.actual_score), as = Number(a.actual_score);
      if (wk <= L.regEnd) for (const [x, sc, os] of [[h.team_id, hs, as], [a.team_id, as, hs]]) { // (playoff and consolation games aren't in the standings)
        const R = record.get(x); if (!R) continue; const lv = level({ hs: sc, as: os }), win = !lv && sc > os ? 1 : 0, loss = !lv && sc < os ? 1 : 0; R.w += win; R.l += loss; R.t += lv ? 1 : 0; R.pf += sc;
        if (wk < o.week) { R.prevW += win; R.prevL += loss; R.prevT += lv ? 1 : 0; R.prevPf += sc; }
      }
      if (wk === o.week) finals.push({ id: h.matchup_id, home: h.team_id, away: a.team_id, hs, as, pre: h.pregame_win_prob != null ? Number(h.pregame_win_prob) : 50, ts: h.ts, hPreX: h.pregame_expected_score != null ? Number(h.pregame_expected_score) : null, aPreX: a.pregame_expected_score != null ? Number(a.pregame_expected_score) : null });
    }
    if (!finals.length) return null;
    const round = br && br.curRound, last = br && br.rounds[br.rounds.length - 1];
    for (const m of finals) {
      const g = round && round.games.find((q) => q.a && q.b && [q.a, q.b].includes(m.home) && [q.a, q.b].includes(m.away));
      m.playoff = !!g; m.title = !!g && round === last; m.half = !!g && !!(leg && leg.left); m.tie = level(m) && (!g || m.half); m.through = level(m) && g && !m.half ? g.winner || null : null; /* (a tie's a tie, but in the playoffs somebody goes through: the better seed) */ // (half: the first week of a two-week round, so nobody has won yet)
    }

    const cols = 'matchup_id, is_home, ts, win_prob, actual_score', q = (home) => fetchAll((a, b) => sb.from('snapshots').select(cols).eq('league_id', o.leagueId).eq('year', o.year).eq('week', o.week).eq('is_home', home).order('ts').range(a, b)).catch(() => []);
    const [hr, ar, lineups, events, sched] = await Promise.all([q(true), q(false),
      optional(sb.from('lineups').select('team_id, players').eq('league_id', o.leagueId).eq('year', o.year).eq('week', o.week)),
      fetchAll((a, b) => sb.from('player_events').select('id, team_id, ts, player_name, kind').eq('league_id', o.leagueId).eq('year', o.year).eq('week', o.week).order('id').range(a, b)).catch(() => []),
      optional(sb.from('schedule').select('week, home_team_id, away_team_id').eq('league_id', o.leagueId).eq('year', o.year).eq('week', o.week + 1))]);
    const asAt = new Map(ar.map((r) => [r.matchup_id + '|' + r.ts, Number(r.actual_score)])), lines = new Map();
    for (const r of hr) { if (!lines.has(r.matchup_id)) lines.set(r.matchup_id, []); const L2 = lines.get(r.matchup_id), prev = L2[L2.length - 1], as = asAt.get(r.matchup_id + '|' + r.ts); L2.push({ ts: r.ts, v: Number(r.win_prob), hs: Number(r.actual_score) || 0, as: as != null ? as : prev ? prev.as : 0 }); }
    // (a tie has no winner: these give whoever was closer to losing it, for whose story it is, and m.tie says so)
    const winner = (m) => m.through || m.back || (m.hs >= m.as ? m.home : m.away), loser = (m) => (winner(m) === m.home ? m.away : m.home), margin = (m) => Math.abs(Math.round(m.hs * 10) - Math.round(m.as * 10)) / 10; // (from the scores as they're shown, so the sum on screen always adds up)
    for (const m of finals) {
      m.line = lineOf(lines.get(m.id) || []); if (m.line.length < 2) m.line = [{ ts: m.ts, v: m.pre, hs: 0, as: 0 }, { ts: m.ts, v: m.half ? m.pre : m.tie ? 50 : winner(m) === m.home ? 100 : 0, hs: m.hs, as: m.as }];
      if (m.tie && !m.half) m.back = Math.min(...m.line.map((p) => p.v)) <= 100 - Math.max(...m.line.map((p) => p.v)) ? m.home : m.away;
      const wh = winner(m) === m.home, own = m.line.map((p) => (wh ? p.v : 100 - p.v)); m.low = Math.min(...own); m.lowAt = m.line[own.indexOf(m.low)]; m.pick = wh ? m.pre : 100 - m.pre; m.turns = turnsOf(m, events);
      let side = 0; m.flips = 0; for (const p of m.line) { const s = p.v > 55 ? 1 : p.v < 45 ? -1 : 0; if (s && side && s !== side) m.flips++; if (s) side = s; }
    }
    // the game of the week: how close, how far back the winner was, how often it turned, and what was on the line
    const gotw = by(finals, (m) => Math.max(0, 30 - margin(m)) + (m.half ? 0 : Math.max(0, 50 - m.low) * 0.6) + Math.min(6, m.flips) * 3 + (m.playoff ? 25 : 0) + (m.title ? 100 : 0));
    const behind = (m) => Math.min(m.low, m.pick), upset = finals.filter((m) => m !== gotw && !m.half && (m.low <= 35 || m.pick <= 40) && margin(m) > 0).sort((a, b) => behind(a) - behind(b))[0] || null;

    // players: the best of the week, and the lineup call that cost the most (one straight swap at the same position)
    const all = lineups.flatMap((r) => (r.players || []).map((p) => ({ ...p, team: r.team_id, pts: Number(p.pts) || 0 }))), started = all.filter((p) => !p.bench).sort((a, b) => b.pts - a.pts), seen = new Set(), top = started.filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 5);
    let swap = null;
    for (const m of finals) for (const id of [m.home, m.away]) {
      const mine = all.filter((p) => p.team === id), lost = !m.half && loser(m) === id && margin(m) > 0;
      for (const b of mine.filter((p) => p.bench)) for (const s of mine.filter((p) => !p.bench && p.pos === b.pos)) { const gain = Math.round(b.pts * 10) / 10 - Math.round(s.pts * 10) / 10, flips = (lost && gain > margin(m)) || (m.tie && !m.half && gain > 0); if (gain < 8 && !flips) continue; const v = gain + (flips ? 40 : lost ? 6 : 0); if (!swap || v > swap.v) swap = { v, gain, flips, lost, team: id, sat: b, started: s, m }; }
    }

    const order = (arr, w, l, pf) => arr.slice().sort((x, y) => (y[w] - y[l]) - (x[w] - x[l]) || y[pf] - x[pf]), prevRank = new Map(order([...record.values()], 'prevW', 'prevL', 'prevPf').map((r, i) => [r.id, i + 1]));
    const standings = order([...record.values()], 'w', 'l', 'pf').map((r, i) => ({ ...r, rank: i + 1, was: o.week > 1 ? prevRank.get(r.id) : i + 1 }));
    let next = null;
    if (br) {
      if (leg && leg.left) next = { name: round.name + ', part two', games: round.games.filter((g) => g.a && g.b).map((g) => [g.a, g.b]) };
      else { const nr = br.rounds[(round ? round.index : -1) + 1]; if (nr && !br.champion) next = { name: nr.name, title: nr === last, games: nr.games.filter((g) => g.a && g.b).map((g) => [g.a, g.b]) }; }
    } else if (sched.length) next = { name: `Week ${o.week + 1}`, games: sched.filter((g) => teams[g.home_team_id] && teams[g.away_team_id]).map((g) => [g.home_team_id, g.away_team_id]) };
    if (!next && P && o.week === L.regEnd) { try { const b2 = P.bracket({ ...L, week: o.week + 1 }), r1 = b2.rounds[0]; next = { name: 'The playoffs', games: r1.games.filter((g) => g.a && g.b).map((g) => [g.a, g.b]) }; } catch (e) { /* no bracket yet */ } }
    if (next && !next.games.length) next = null;
    // (the second week of a two-week round is a running total, so that week's own points come from the lineups)
    const own = (id, s) => { if (!m0(finals, leg)) return s; const p = started.filter((q) => q.team === id); return p.length ? p.reduce((a, q) => a + q.pts, 0) : s; };
    const scores = finals.flatMap((m) => [{ id: m.home, s: own(m.home, m.hs), px: m.hPreX, m }, { id: m.away, s: own(m.away, m.as), px: m.aPreX, m }]), withProj = m0(finals, leg) ? [] : scores.filter((x) => x.px != null);
    const sup = { closest: by(finals.filter((m) => !m.half), (m) => -margin(m)) || null, blowout: by(finals.filter((m) => !m.half), margin) || null, high: by(scores, (x) => x.s), low: by(scores, (x) => -x.s), over: withProj.length ? by(withProj, (x) => x.s - x.px) : null, under: withProj.length ? by(withProj, (x) => x.px - x.s) : null, vs: withProj, total: scores.reduce((s, q) => s + q.s, 0) };

    const imgs = {}, faces = {}; await Promise.all([...Object.values(teams).map(async (t) => { imgs[t.id] = await loadImage(t.logoUrl); }), ...[...top, ...(swap ? [swap.sat, swap.started] : [])].map(async (p) => { faces[p.id] = await loadImage(photoOf(p)); })]);
    const champion = br && br.champion && last.weeks.includes(o.week) ? br.champion : null; if (champion) await Promise.all(started.filter((p) => p.team === champion).slice(0, 5).map(async (p) => { if (!faces[p.id]) faces[p.id] = await loadImage(photoOf(p)); }));
    // the season it was, going by that week's Sunday (a day and a half before the last game's last play): the same dressing the stadiums had
    const sunday = new Date(Math.max(...finals.map((m) => Date.parse(m.line[m.line.length - 1].ts))) - 36 * 3600000), et = (d, k) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', [k]: 'numeric' }).format(d)), mon = et(sunday, 'month'), day = et(sunday, 'day');
    const holiday = o.holiday !== undefined ? o.holiday : mon === 12 ? { kind: 'christmas', big: day >= 22 && day <= 29 } : mon === 11 && day >= 23 && day <= 30 ? { kind: 'thanksgiving', big: true } : mon === 11 && day <= 4 || mon === 10 && day >= 26 ? { kind: 'halloween', big: true } : mon === 10 || mon === 11 ? { kind: 'autumn', big: false } : null;
    await air(o.year, o.week);
    const show = { o: { ...o, name: L.name, studio: o.studio || (/family/i.test(L.name) ? 'casual' : 'pro') }, L, teams, finals, gotw, upset, sup, top, started, swap, standings, br, round, leg, next, champion, holiday, imgs, faces, winner, loser, margin };
    show.scenes = scenes(show); show.duration = show.scenes.reduce((s, x) => s + x.dur, 0);
    return show;
  }
  const m0 = (finals, leg) => !!(leg && leg.n > 1); // (the second week of a two-week round is a running total: nothing to measure a projection against)

  // ================================================================ the look
  const LOOK = {
    pro: { head: "italic 800 {S}px 'Barlow Condensed', 'Arial Narrow', sans-serif", body: "600 {S}px 'Inter', system-ui, sans-serif", a: '#2f7dff', b: '#2fd6ff', ink: '#04070f', bg: ['#10285e', '#040a1c'], skew: 34, r: 6, sky: 'night', sky2: 'dusk' },
    casual: { head: "800 {S}px 'Baloo 2', 'Nunito', system-ui, sans-serif", body: "700 {S}px 'Nunito', system-ui, sans-serif", a: '#c9742b', b: '#f4b54a', ink: '#120b06', bg: ['#6a3f22', '#170d08'], skew: 0, r: 22, sky: 'night', sky2: 'dusk' },
  };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, out = (u) => 1 - Math.pow(1 - clamp(u), 3), inOut = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
  const fmt = (x) => Number(x || 0).toFixed(1), pct = (v) => `${v < 1 ? '<1' : v > 99 && v < 100 ? '>99' : Math.round(v)}%`;
  const rgba = (hex, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return `rgba(120,140,170,${a})`; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  const lastName = (n) => String(n || '').split(' ').filter((w) => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).slice(-1)[0];
  const clock = (ts) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(Date.parse(ts)));

  // the drawing kit: everything in the film is made of these
  function kit(S) {
    const K = LOOK[S.o.studio] || LOOK.pro, pro = S.o.studio !== 'casual', pal = window.WPChart && WPChart.leaguePalette ? WPChart.leaguePalette(Object.values(S.teams), true) : {};
    const N = (id) => (S.teams[id] || {}).name || 'Unknown', C = (id) => pal[id] || (window.WPChart ? WPChart.teamColor((S.teams[id] || {}).color, true) : (S.teams[id] || {}).color) || '#8fb4ff', raw = (id) => (S.teams[id] || {}).color || '#3d6bd0';
    // the same color for lettering: lightened until it can be read on a dark picture
    const inks = new Map(), Ct = (id) => { if (inks.has(id)) return inks.get(id); const n = parseInt(String(C(id)).replace('#', ''), 16), c = [n >> 16, (n >> 8) & 255, n & 255], lum = (v) => (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255; let k = 0; while (k < 0.9 && lum(c.map((v) => v + (255 - v) * k)) < 0.62) k += 0.05; const out2 = `rgb(${c.map((v) => Math.round(v + (255 - v) * k)).join(',')})`; inks.set(id, out2); return out2; };
    const font = (k, s) => K[k].replace('{S}', Math.round(s));
    // words: fitted to a width, softly shadowed so they hold on any picture. Returns how wide they came out.
    function text(x, s, X, Y, size, q = {}) {
      s = String(s); let z = size; x.save(); if (q.a != null) x.globalAlpha *= clamp(q.a); x.font = font(q.f || 'head', z); if (q.max) while (x.measureText(s).width > q.max && z > 16) { z -= 2; x.font = font(q.f || 'head', z); }
      x.textAlign = q.al || 'left'; x.textBaseline = q.base || 'alphabetic'; if (!q.flat) { x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = Math.min(26, z * 0.2); x.shadowOffsetY = Math.max(1, z * 0.025); } x.fillStyle = q.c || '#fff'; x.fillText(s, X, Y); const w = x.measureText(s).width; x.restore(); return w;
    }
    // words that rise out of a line, as if from behind it
    function rise(x, s, X, Y, size, u, q = {}) { if (u <= 0) return 0; x.save(); x.beginPath(); x.rect(-W, Y - size * 1.05, W * 3, size * 1.36); x.clip(); const w = text(x, s, X, Y + (1 - out(u)) * size * 1.25, size, q); x.restore(); return w; }
    function logo(x, id, cx, cy, r, a = 1) {
      const t = S.teams[id] || {}, im = S.imgs[id]; x.save(); x.globalAlpha *= clamp(a); x.textAlign = 'center'; x.textBaseline = 'middle';
      if (im) { const k = Math.min((r * 2) / im.width, (r * 2) / im.height), w = im.width * k, h = im.height * k; x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = r * 0.18; x.drawImage(im, cx - w / 2, cy - h / 2, w, h); }
      else { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = raw(id); x.fill(); x.fillStyle = '#fff'; x.font = font('head', r * 0.9); x.fillText(String(t.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(), cx, cy + 2); }
      x.restore();
    }
    // a player's real photo, standing on a line: cropped to the head and shoulders, fading out at the bottom edge
    const fades = new Map();
    function face(x, p, X, base, w, a = 1) {
      const im = p && S.faces[p.id]; if (!im) { if (p) logo(x, p.team, X + w / 2, base - w * 0.36, w * 0.26, a); return; } const dst = Number(p.id) < 0, h = dst ? w * 0.62 : w * (im.height / im.width || 0.727);
      if (dst) { x.save(); x.globalAlpha *= clamp(a); x.drawImage(im, X + w * 0.19, base - h - w * 0.04, w * 0.62, h); x.restore(); return; }
      let c = fades.get(p.id); if (!c) { c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const y = c.getContext('2d'); y.drawImage(im, 0, 0); y.globalCompositeOperation = 'destination-in'; const g = y.createLinearGradient(0, im.height * 0.8, 0, im.height); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); y.fillStyle = g; y.fillRect(0, 0, im.width, im.height); fades.set(p.id, c); }
      x.save(); x.globalAlpha *= clamp(a); x.drawImage(c, X, base - h, w, h); x.restore();
    }
    const panel = (x, X, Y, w, h, q = {}) => { x.save(); x.globalAlpha *= q.a == null ? 1 : clamp(q.a); x.beginPath(); x.roundRect(X, Y, w, h, q.r == null ? (pro ? 10 : 24) : q.r); x.fillStyle = q.c || 'rgba(5,10,22,.78)'; x.fill(); if (q.tint) { const g = x.createLinearGradient(q.right ? X + w : X, 0, q.right ? X : X + w, 0); g.addColorStop(0, rgba(q.tint, q.k || 0.62)); g.addColorStop(q.reach || 0.75, rgba(q.tint, 0)); x.fillStyle = g; x.fill(); } x.lineWidth = 1.5; x.strokeStyle = 'rgba(210,226,255,.2)'; x.stroke(); x.restore(); };
    const scrim = (x, from, k = 0.8) => { const g = from === 'left' ? x.createLinearGradient(0, 0, W * 0.72, 0) : from === 'top' ? x.createLinearGradient(0, 0, 0, H * 0.4) : x.createLinearGradient(0, H, 0, H * 0.36); g.addColorStop(0, `rgba(3,6,14,${k})`); g.addColorStop(1, 'rgba(3,6,14,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); };
    const dim = (x, k) => { x.fillStyle = `rgba(3,6,14,${k})`; x.fillRect(0, 0, W, H); };
    // the slanted tag that names a chapter, top left, with the league and week beside it
    function tag(x, label, ms) {
      const u = out((ms - 120) / 520); if (u <= 0) return; label = pro ? label.toUpperCase() : label; x.save(); x.font = font('head', 50); const w = x.measureText(label).width + 84; x.beginPath(); x.rect(0, 0, 70 + (w + 60) * u, 200); x.clip(); const g = x.createLinearGradient(70, 0, 70 + w, 0); g.addColorStop(0, K.a); g.addColorStop(1, K.b); x.fillStyle = g; x.beginPath();
      if (pro) { x.moveTo(70, 58); x.lineTo(70 + w + 20, 58); x.lineTo(70 + w - 2, 136); x.lineTo(70, 136); x.closePath(); } else x.roundRect(70, 58, w, 78, 26); x.fill(); text(x, label, 70 + 36, 99, 50, { base: 'middle', c: pro ? '#fff' : '#fff' }); x.restore();
      text(x, `${S.o.name}  ·  ${S.sub || 'Week ' + S.o.week}`, W - 70, 99, 30, { f: 'body', al: 'right', base: 'middle', a: u, c: 'rgba(255,255,255,.88)' });
    }
    return { K, pro, N, C, Ct, raw, font, text, rise, logo, face, panel, scrim, dim, tag };
  }

  // ================================================================ the film
  // A scene: dur (ms), set(stage) puts the stadium and the camera where it wants them, draw(x, ms) goes on top of the picture.
  // dur: everything's in by about 2 seconds, and then there's time to read all of it (the wipes hide half a second at each end).
  // wipe: how it arrives (a wipe hides the change of stadium; without one it's a straight cut). cue: a sting. at: [[ms, fn]].
  function scenes(S) {
    const Q = kit(S), { K, pro, N, C, Ct, raw, text, rise, logo, face, panel, scrim, dim, tag } = Q, o = S.o, list = [], add = (s) => list.push(Object.assign({ wipe: true, line: '' }, s));
    const g = S.gotw, gw = S.winner(g), gl = S.loser(g), wk = `Week ${o.week}`, roundName = S.round ? S.round.name : '', up = (s) => (pro ? s.toUpperCase() : s), T = (id) => ({ id: `${S.L.id}:${id}`, name: N(id), design: window.DeskLooks ? DeskLooks.design(id) : '', color: raw(id), alt: (S.teams[id] || {}).alt, logo: (S.teams[id] || {}).logoUrl || '', cut: (S.teams[id] || {}).cut || (S.teams[id] || {}).logoUrl || '' });
    const at = (m, q = {}) => ({ home: T(m.home), away: T(m.away), wp: m.tie ? 50 : S.winner(m) === m.home ? 88 : 12, hs: m.hs, as: m.as, final: !m.half, title: m.title ? 'Championship' : '', ...q });
    const verb = g.half ? 'lead' : 'win';

    // ---- 1. Cold open: three numbers from the week, big, over the crowd
    const hooks = [];
    // (two scores that only differ in the hundredths are shown that far)
    const pts = (m, v) => (S.margin(m) === 0 && !level(m) ? v.toFixed(2) : fmt(v)), gap = (m) => (S.margin(m) === 0 && !level(m) ? Math.abs(m.hs - m.as).toFixed(2) : fmt(S.margin(m)));
    const tied = S.finals.find((m) => m.tie && !m.half); if (tied) hooks.push([fmt(tied.hs), 'points each', `${N(tied.home)} and ${N(tied.away)} tied`, S.winner(tied)]);
    else if (S.sup.closest && S.sup.closest.through) hooks.push([fmt(S.sup.closest.hs), 'points each', `${N(S.sup.closest.through)} go through as the better seed`, S.sup.closest.through]);
    else if (S.sup.closest && S.margin(S.sup.closest) < 12) hooks.push([gap(S.sup.closest), 'points decided it', `${N(S.winner(S.sup.closest))} over ${N(S.loser(S.sup.closest))}`, S.winner(S.sup.closest)]);
    { const m = [S.upset, g].filter((q) => q && !q.half && q.low <= 35).sort((a, b) => a.low - b.low)[0]; if (m) hooks.push([pct(m.low), 'was all they had', `${N(S.winner(m))} ${m.tie ? 'came back to tie' : m.through ? 'went through anyway' : 'won anyway'}`, S.winner(m)]); }
    if (S.top[0]) hooks.push([fmt(S.top[0].pts), 'from one player', `${S.top[0].n}, ${N(S.top[0].team)}`, S.top[0].team]);
    if (hooks.length < 3) hooks.push([fmt(S.sup.high.s), 'the top score', N(S.sup.high.id), S.sup.high.id]); if (hooks.length < 3) hooks.push([Math.round(S.sup.total).toLocaleString('en-US'), 'points in the league', o.name, S.sup.high.id]);
    const HK = 2900, hk = hooks.slice(0, 3);
    add({ dur: HK * hk.length, wipe: false, cue: 'cut', line: `${wk}, in ${hk.length} numbers.`, set: (st) => st.go(at(g), 'crowd', { quiet: 0.62, energy: 0.7 }), at: hk.slice(1).map((_, i) => [HK * (i + 1), (st) => { st.shot(i % 2 ? 'field' : 'crowdN'); st.cue('tick'); }]),
      draw(x, ms) { dim(x, 0.34); const i = Math.min(hk.length - 1, Math.floor(ms / HK)), t = ms - i * HK, [big, a, b, id] = hk[i], e = 1 - inOut((t - (HK - 220)) / 220) * (i < hk.length - 1 ? 1 : 0);
        x.save(); x.globalAlpha = e; const dr = t * 0.012; x.fillStyle = C(id); x.fillRect(150, 372, 12 , 400 * out(t / 420)); rise(x, big, 210 + dr, 610, 330, t / 420, { max: 1500 }); rise(x, up(a), 214 + dr, 708, 78, (t - 130) / 420, { c: Ct(id), max: 1500 }); rise(x, b, 216 + dr, 772, 40, (t - 240) / 420, { f: 'body', max: 1500 }); logo(x, id, 1610 - dr, 540, 190, out((t - 160) / 420)); x.restore(); } });

    // ---- 2. The title, over the building from the air
    add({ dur: 4600, wipe: false, cue: 'open', line: pro ? `${o.name}, ${wk}: the recap.` : `${wk} of the ${o.name}. Here’s how it went!`, set: (st) => st.go(at(g), 'filmHigh', { quiet: 0, energy: 0.6 }),
      draw(x, ms) { scrim(x, 'bottom', 0.95); const u = out((ms - 200) / 700), z = 1.06 - 0.06 * out(ms / 2600), lab = up(S.champion ? 'The championship' : roundName || 'The recap'); // (low, so the building has the rest of the picture)
        x.save(); x.translate(W / 2, 850); x.scale(z, z); rise(x, up(wk), 0, 0, 280, (ms - 200) / 650, { al: 'center' }); x.restore();
        const g2 = x.createLinearGradient(W / 2 - 420, 0, W / 2 + 420, 0); g2.addColorStop(0, K.a); g2.addColorStop(1, K.b); x.fillStyle = g2; x.fillRect(W / 2 - 420 * u, 884, 840 * u, 9); rise(x, lab, W / 2, 970, 76, (ms - 550) / 600, { al: 'center', max: 1500 }); text(x, `${o.name}  ·  ${o.year}`, W / 2, 1026, 32, { f: 'body', al: 'center', a: out((ms - 800) / 600) }); } });

    // ---- 3. Every final
    const fs = S.finals.slice().sort((a, b) => (b.title - a.title) || (b.playoff - a.playoff) || (a === g ? -1 : b === g ? 1 : 0) || S.margin(a) - S.margin(b)).slice(0, 8);
    add({ dur: 4000 + fs.length * 900, cue: 'card', line: pro ? 'The finals.' : 'Here’s how everybody did.', set: (st) => st.go(at(g), 'high', { quiet: 0.75, energy: 0.35 }),
      draw(x, ms) { dim(x, 0.3); tag(x, pro ? 'Final scores' : 'All the scores', ms); const cols = fs.length > 4 ? 2 : 1, rows = Math.ceil(fs.length / cols), cw = cols === 2 ? 866 : 1300, gapY = 22, ch = Math.min(232, (850 - gapY * (rows - 1)) / rows), top = 176 + (850 - rows * ch - gapY * (rows - 1)) / 2;
        fs.forEach((m, i) => { const u = out((ms - 260 - i * 130) / 460); if (u <= 0) return; const c = i % cols, r = Math.floor(i / cols), X = cols === 2 && i === fs.length - 1 && !c ? (W - cw) / 2 : (W - cols * cw - (cols - 1) * 48) / 2 + c * (cw + 48), Y = top + r * (ch + gapY), win = S.winner(m), los = S.loser(m), lab = m.title ? 'Championship' : m.playoff ? roundName : m.tie ? 'Tie' : '';
          x.save(); x.globalAlpha = u; x.translate(0, (1 - u) * 46); panel(x, X, Y, cw, ch, { tint: m.tie ? '#5a6478' : raw(win), k: 0.75, reach: 0.8 }); { const y0 = Y + (pro ? 0 : 20), hh = ch - (pro ? 0 : 40); x.fillStyle = C(win); x.fillRect(X, y0, 8, hh); if (m.tie) { x.fillStyle = C(los); x.fillRect(X, y0 + hh / 2, 8, hh / 2); } }
          [[win, Math.max(m.hs, m.as), 0.3], [los, Math.min(m.hs, m.as), 0.71]].forEach(([id, sc, f], k) => { const y = Y + ch * f, a = k && !m.half && !m.tie ? 0.62 : 1; logo(x, id, X + 74, y, ch * 0.17, a); text(x, N(id), X + 136, y, ch * 0.26, { base: 'middle', max: cw - (S.margin(m) === 0 && !level(m) ? 425 : 380), a }); text(x, pts(m, sc * out((ms - 300 - i * 130) / 900)), X + cw - 34, y, ch * (m.tie ? 0.32 : k ? 0.29 : 0.34), { al: 'right', base: 'middle', a }); });
          if (lab) { x.font = Q.font('body', 21); const w = x.measureText(lab).width + 28; x.fillStyle = K.a; x.beginPath(); x.roundRect(X + 24, Y - 17, w, 32, 8); x.fill(); text(x, lab, X + 24 + w / 2, Y, 21, { f: 'body', al: 'center', base: 'middle', flat: 1 }); } x.restore(); }); } });

    // ---- 4. The game of the week: who, how, and how it ended
    const chapter = g.title ? 'The championship' : g.playoff ? `Game of the week` : pro ? 'Game of the week' : 'The big one', rec = (id) => { const r = S.standings.find((q) => q.id === id); return r ? `${r.w}-${r.l}${r.t ? '-' + r.t : ''}` : ''; };
    add({ dur: 5600, cue: 'bump', line: pro ? `The game of the week: ${N(g.home)} and ${N(g.away)}.` : `Game of the week! ${N(g.home)} against ${N(g.away)}.`, set: (st) => st.go(at(g, { hs: null, as: null, wp: g.pre, final: false }), 'filmBowl', { quiet: 0.45, energy: 0.6 }),
      draw(x, ms) { dim(x, 0.18); scrim(x, 'bottom', 0.86); scrim(x, 'top', 0.5); tag(x, chapter, ms);
        [[g.home, 1, g.pre], [g.away, -1, 100 - g.pre]].forEach(([id, d, p], i) => { const u = out((ms - 350 - i * 160) / 620), cx = W / 2 - d * 500, off = (1 - u) * -d * 260; x.save(); x.globalAlpha = u; x.translate(off, 0); logo(x, id, cx, 640, 176); text(x, N(id), cx, 912, 78, { al: 'center', max: 780 }); text(x, `${rec(id)}  ·  ${pct(p)} to win at kickoff`, cx, 968, 32, { f: 'body', al: 'center', c: Ct(id), max: 780 }); x.restore(); }); text(x, up('vs'), W / 2, 690, 90, { al: 'center', a: out((ms - 700) / 500), c: 'rgba(255,255,255,.9)' }); } });
    const ln = g.line, vals = ln.map((p) => p.v), CH = 13600, D0 = 450, D1 = 10200, prog = (ms) => { const u = clamp((ms - D0) / (D1 - D0)); return lerp(u, inOut(u), 0.5); };
    const when = (f) => { let a = D0, b = D1; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (prog(c) < f) a = c; else b = c; } return a; }, turns = g.turns.map((q) => ({ ...q, ms: when(q.i / (ln.length - 1)) }));
    add({ dur: CH, wipe: false, cue: 'replay', line: turns.length ? `How it happened. ${turns.filter((q) => q.who).slice(0, 2).map((q) => `${q.who} for ${N(q.team)}`).join(', then ') || 'Watch the line move'}.` : 'How it happened.', set: (st) => { st.shot('crowd'); st.quiet(1); }, at: turns.map((q) => [q.ms, (st) => st.cue('tick')]),
      draw(x, ms) { dim(x, 0.38); tag(x, 'How it happened', ms); const p = prog(ms), at2 = p * (ln.length - 1), i0 = Math.floor(at2), pt = ln[i0], B = { x: 96, y: 330, w: W - 192, h: 520 }, v = lerp(ln[i0].v, ln[Math.min(ln.length - 1, i0 + 1)].v, at2 - i0), a0 = out((ms - 100) / 500);
        x.save(); x.globalAlpha = a0; [[g.home, pt.hs, v, 1], [g.away, pt.as, 100 - v, -1]].forEach(([id, sc, w, d]) => { const X = d > 0 ? 96 : W - 96, al = d > 0 ? 'left' : 'right'; logo(x, id, X + d * 54, 238, 54); text(x, N(id), X + d * 128, 224, 48, { al, max: 520 }); text(x, `${pct(w)} to win`, X + d * 128, 272, 32, { f: 'body', al, c: Ct(id) }); text(x, fmt(sc), W / 2 - d * 52, 270, 104, { al: d > 0 ? 'right' : 'left' }); }); text(x, '–', W / 2, 256, 70, { al: 'center', c: 'rgba(255,255,255,.7)' }); if (ln.length > 2) text(x, clock(pt.ts), W / 2, 316, 26, { f: 'body', al: 'center', c: 'rgba(255,255,255,.85)' });
        panel(x, B.x - 18, B.y - 2, B.w + 36, B.h + 16, { c: 'rgba(5,10,22,.72)' }); WPChart.draw(x, B, vals, C(g.home), C(g.away), { dark: true, lineWidth: 7, font: 26, progress: p }); x.restore();
        const L0 = B.x + Math.round(26 * 2.6), R0 = B.x + B.w - 10, cw = (W - 192 - 48) / 3; turns.forEach((q, k) => { const u = out((ms - q.ms) / 420); if (u <= 0) return; const px = L0 + q.i / (ln.length - 1) * (R0 - L0), py = B.y + 8 + (1 - ln[q.i].v / 100) * (B.h - 16), X = 96 + (W - 192 - turns.length * cw - (turns.length - 1) * 24) / 2 + k * (cw + 24), Y = 884;
          x.save(); x.globalAlpha = u; x.strokeStyle = '#fff'; x.lineWidth = 4; x.fillStyle = raw(q.team); x.beginPath(); x.arc(px, py, 13, 0, 7); x.fill(); x.stroke(); { const r = clamp((ms - q.ms) / 900); x.globalAlpha = u * (1 - r) * 0.8; x.beginPath(); x.arc(px, py, 13 + r * 46, 0, 7); x.stroke(); x.globalAlpha = u; } x.setLineDash([5, 9]); x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,.5)'; x.beginPath(); x.moveTo(px, py + 16); x.lineTo(px, B.y + B.h + 8); x.stroke(); x.setLineDash([]);
          x.translate(0, (1 - u) * 34); panel(x, X, Y, cw, 122, { tint: raw(q.team), k: 0.75 }); logo(x, q.team, X + cw - 62, Y + 61, 40); const n = text(x, `+${Math.round(q.d)}%`, X + 26, Y + 62, 66, { base: 'middle' }), tx = X + 50 + n; text(x, q.who || N(q.team), tx, Y + 56, 40, { max: cw - n - 170 }); text(x, q.who ? `${q.what}  ·  ${clock(q.ts)}` : `${fmt(q.hs)}–${fmt(q.as)}  ·  ${clock(q.ts)}`, tx, Y + 92, 24, { f: 'body', max: cw - n - 170, c: 'rgba(255,255,255,.88)' }); x.restore(); }); } });
    const home = gw === g.home, tale = g.half && g.tie ? 'All level at the half. The rest is next week.' : g.through ? 'All level. The better seed goes through.' : g.half ? 'Halfway there. The rest is next week.' : g.pick <= 40 ? `${pct(g.pick)} to win at kickoff` : g.low <= 35 ? `Down to ${pct(g.low)} on ${clock(g.lowAt.ts)}` : g.flips > 1 ? `The favorite changed ${g.flips} times` : `By ${gap(g)}`;
    if (g.tie) add({ dur: 7600, wipe: false, cue: 'final', line: g.half ? 'All level at the half.' : `It’s a tie! ${N(g.home)} and ${N(g.away)}, ${fmt(g.hs)} each.`, set: (st) => { st.quiet(0.2); st.score(at(g)); st.shot('bowl'); }, // (nobody's crowd wins it, so nobody's fireworks go up)
      draw(x, ms) { scrim(x, 'bottom', 0.94); scrim(x, 'top', 0.6); tag(x, g.half ? 'At the half' : pro ? 'Final' : 'It’s a tie!', ms);
        [[g.home, -1], [g.away, 1]].forEach(([id, d], i) => { const u = out((ms - 250 - i * 140) / 620), cx = W / 2 + d * 560; x.save(); x.globalAlpha = u; x.translate((1 - u) * d * 220, 0); logo(x, id, cx, 650, 170); text(x, N(id), cx, 906, 70, { al: 'center', max: 700 }); x.restore(); });
        const u = out((ms - 500) / 600); x.save(); x.globalAlpha = u; text(x, fmt(g.hs * out((ms - 550) / 1100)), W / 2, 716, 180, { al: 'center', max: 460 }); text(x, 'each', W / 2, 778, 44, { f: 'body', al: 'center', c: 'rgba(255,255,255,.88)' }); text(x, g.half ? 'The rest is next week.' : g.low <= 35 ? `${N(gw)} came back from ${pct(g.low)} on ${clock(g.lowAt.ts)}` : 'Half a win apiece', W / 2, 976, 38, { f: 'body', al: 'center', max: 1700, c: K.b }); x.restore(); } });
    else add({ dur: g.half ? 6600 : 8200, wipe: false, cue: g.half ? 'lead' : 'final', at: g.half ? null : [[3400, (st) => st.shot('worksIn')]], /* (and up to the sky for the fireworks) */ line: g.half ? `${N(gw)} lead by ${fmt(S.margin(g))} at the half.` : `${g.through ? `${N(gw)} go through! It finished ${fmt(g.hs)} all, and they’re the better seed` : `${N(gw)} ${verb}, ${pts(g, Math.max(g.hs, g.as))} to ${pts(g, Math.min(g.hs, g.as))}`}.`, set: (st) => { st.quiet(0); st.score(at(g)); st.shot(home ? 'finL' : 'finR'); if (!g.half) st.finale(T(gw), home ? 1 : 0); },
      draw(x, ms) { scrim(x, 'bottom', 0.92); scrim(x, 'top', 0.6); tag(x, g.half ? 'At the half' : 'Final', ms); const u = out((ms - 300) / 600); x.save(); x.globalAlpha = u; x.translate(0, (1 - u) * 60); logo(x, gw, 250, 806, 150); const s2 = pts(g, Math.min(g.hs, g.as)), w2 = text(x, s2, W - 96, 860, 120, { al: 'right', c: 'rgba(255,255,255,.75)' }); x.font = Q.font('head', 190); const room = W - 96 - w2 - 40 - x.measureText(pts(g, Math.max(g.hs, g.as))).width - 40 - 440; text(x, N(gw), 440, 800, 112, { max: room }); text(x, `${g.half ? 'lead' : g.through ? 'level with' : 'beat'} ${N(gl)}`, 444, 868, 44, { f: 'body', max: room, c: 'rgba(255,255,255,.92)' }); text(x, tale, 444, 930, 36, { f: 'body', max: room + 300, c: Ct(gw) }); text(x, pts(g, Math.max(g.hs, g.as) * out((ms - 350) / 1100)), W - 96 - w2 - 40, 860, 190, { al: 'right' }); x.restore(); } });

    // ---- 5. The upset (or the comeback), in the building it happened in
    if (S.upset) { const m = S.upset, w = S.winner(m), l = S.loser(m), pre = m.pick <= 40 && m.pick <= m.low + 12, lowV = pre ? m.pick : m.low, wh = w === m.home, own = m.line.map((p) => (wh ? p.v : 100 - p.v)), side = wh ? 1 : 0;
      add({ dur: 8400, cue: 'upset', line: pre ? `The upset: ${N(w)} were ${pct(m.pick)} at kickoff, and beat ${N(l)}.` : `The comeback: ${N(w)} were down to ${pct(m.low)}, and beat ${N(l)}.`, set: async (st) => { await st.go(at(m), side ? 'finL' : 'finR', { quiet: 0.25, energy: 0.8 }); st.finale(T(w), side); },
        draw(x, ms) { scrim(x, 'left', 0.94); scrim(x, 'bottom', 0.5); tag(x, pre ? (pro ? 'Upset of the week' : 'Upset!') : pro ? 'Comeback of the week' : 'The comeback', ms); const u = out((ms - 250) / 600), k = inOut((ms - 1100) / 3000), v = lerp(lowV, 100, k); x.save(); x.globalAlpha = u; x.translate((1 - u) * -80, 0); text(x, pct(v), 96, 520, 330, { c: k >= 1 ? '#fff' : Ct(w) }); text(x, k >= 1 ? (pro ? 'FINAL' : 'They did it!') : k > 0 ? 'to win' : pre ? 'to win at kickoff' : 'to win at their lowest', 104, 592, 46, { f: 'body' });
          const X = 104, Y = 640, ww = 900, hh = 120, a = Math.floor(k * (own.length - 1)); x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 2; x.setLineDash([6, 8]); x.beginPath(); x.moveTo(X, Y + hh / 2); x.lineTo(X + ww, Y + hh / 2); x.stroke(); x.setLineDash([]); x.strokeStyle = C(w); x.lineWidth = 6; x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i <= a; i++) { const px = X + i / (own.length - 1) * ww, py = Y + (1 - own[i] / 100) * hh; if (i) x.lineTo(px, py); else x.moveTo(px, py); } x.stroke();
          logo(x, w, 166, 880, 70); text(x, N(w), 262, 876, 74, { max: 900 }); text(x, `beat ${N(l)}, ${fmt(Math.max(m.hs, m.as))} to ${fmt(Math.min(m.hs, m.as))}`, 264, 930, 36, { f: 'body', max: 900 }); x.restore(); } }); }

    // ---- 6. The player of the week, in his team's end zone, and the rest of the top five
    if (S.top[0]) { const p = S.top[0], s = p.st || {}, bits = [[s.passYds, 'pass yds'], [s.passTd, 'pass TD'], [s.rushYds, 'rush yds'], [s.rushTd, 'rush TD'], [s.rec, 'catches'], [s.recYds, 'rec yds'], [s.recTd, 'rec TD']].filter(([v]) => Number(v) > 0).slice(0, 4), m = S.finals.find((q) => q.home === p.team || q.away === p.team) || g, side = m.home === p.team ? 1 : 0;
      add({ dur: 8200, cue: 'td', line: pro ? `Player of the week: ${p.n}, ${fmt(p.pts)} for ${N(p.team)}.` : `Player of the week! ${p.n}, with ${fmt(p.pts)} for ${N(p.team)}.`, set: async (st) => { await st.go(at(m), side ? 'tdL' : 'tdR', { quiet: 0, energy: 0.8 }); await st.celebrate(T(p.team), side); },
        draw(x, ms) { scrim(x, 'bottom', 0.94); scrim(x, 'top', 0.7); tag(x, 'Player of the week', ms); const u = out((ms - 400) / 700); x.save(); x.beginPath(); x.rect(0, 0, W, 1010); x.clip(); face(x, p, 40 - (1 - u) * 200, 1010, 760, u); x.restore(); x.save(); x.globalAlpha = u; x.translate((1 - u) * 80, 0); text(x, p.n, 780, 770, 116, { max: 590 }); const w = text(x, `${p.pos}, ${p.tm || ''}  ·  `, 784, 832, 38, { f: 'body', c: 'rgba(255,255,255,.92)' }); text(x, N(p.team), 784 + w, 832, 38, { f: 'body', c: Ct(p.team), max: 590 - w }); x.restore();
          text(x, fmt(p.pts * out((ms - 600) / 1500)), W - 90, 838, 230, { al: 'right', a: u }); text(x, 'fantasy points', W - 94, 892, 34, { f: 'body', al: 'right', a: u });
          let X = 784; bits.forEach(([v, k], i) => { const q = out((ms - 1500 - i * 170) / 420); if (q > 0) { x.save(); x.globalAlpha = q; const a = text(x, v, X, 952, 58), b = text(x, k, X + a + 12, 952, 28, { f: 'body' }); x.restore(); X += a + b + 46; } }); } });
      if (S.top.length > 3) add({ dur: 7800, wipe: false, cue: 'card', line: `Also on the list: ${S.top.slice(1, 4).map((q) => q.n).join(', ')}.`, set: (st) => { st.shot('crowdN'); st.quiet(1); }, draw(x, ms) { dim(x, 0.36); tag(x, 'Top five', ms); const n = S.top.length, w = 330, X0 = (W - n * w - (n - 1) * 26) / 2; S.top.forEach((q, i) => { const u = out((ms - 260 - i * 130) / 520); if (u <= 0) return; const X = X0 + i * (w + 26), Y = 230, h = 730; x.save(); x.globalAlpha = u; x.translate(0, (1 - u) * 90); panel(x, X, Y, w, h, { c: 'rgba(5,10,22,.82)' }); x.save(); x.beginPath(); x.roundRect(X, Y, w, h, pro ? 10 : 24); x.clip(); const gr = x.createLinearGradient(0, Y, 0, Y + 420); gr.addColorStop(0, rgba(raw(q.team), 0.85)); gr.addColorStop(1, rgba(raw(q.team), 0.12)); x.fillStyle = gr; x.fillRect(X, Y, w, 390); text(x, i + 1, X + 24, Y + 96, 96, { c: 'rgba(255,255,255,.35)', flat: 1 }); face(x, q, X - 60, Y + 390, w + 120, 1); x.restore();
          text(x, q.n, X + w / 2, Y + 462, 44, { al: 'center', max: w - 36 }); text(x, `${q.pos}, ${q.tm || ''}`, X + w / 2, Y + 502, 26, { f: 'body', al: 'center', c: 'rgba(255,255,255,.85)' }); text(x, fmt(q.pts * out((ms - 400 - i * 130) / 1000)), X + w / 2, Y + 618, 116, { al: 'center' }); logo(x, q.team, X + w / 2, Y + 676, 34); x.restore(); }); } }); }

    // ---- 7. The one they'd like back
    if (S.swap) { const q = S.swap, t = q.team, say = q.flips && q.m.tie ? 'It finished level. This would have won it.' : q.flips ? `It would have won it. They lost by ${fmt(S.margin(q.m))}.` : q.lost ? `They lost by ${fmt(S.margin(q.m))}.` : 'They got away with it.';
      add({ dur: 8400, cue: 'bad', line: `${N(t)} sat ${q.sat.n} and started ${q.started.n}. ${q.flips ? 'The swap wins it for them.' : ''}`.trim().replace(/\.\.$/, '.'), set: async (st) => { await st.go(at(q.m), 'crowd', { quiet: 0.9, energy: 0.3 }); },
        draw(x, ms) { dim(x, 0.36); tag(x, pro ? 'The one they’d like back' : 'Oops of the week', ms); const Y = 220, h = 560, w = 820; [[q.started, 'Started', 96, 0], [q.sat, 'On the bench', W - 96 - w, 1]].forEach(([p, lab, X, k]) => { const u = out((ms - 260 - k * 500) / 560); if (u <= 0) return; x.save(); x.globalAlpha = u; x.translate((k ? 1 : -1) * (1 - u) * 90, 0); panel(x, X, Y, w, h, { tint: k ? '#1f9d58' : '#5a6478', k: 0.6, right: !k }); x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip(); face(x, p, X - 30, Y + h, 520, k ? 1 : 0.75); x.restore(); text(x, up(lab), X + w - 36, Y + 74, 40, { al: 'right', f: 'body', c: 'rgba(255,255,255,.9)' }); text(x, p.n, X + w - 36, Y + 300, 58, { al: 'right', max: pro ? 400 : 380 }); text(x, fmt(p.pts * out((ms - 500 - k * 500) / 900)), X + w - 36, Y + 470, 170, { al: 'right' }); x.restore(); });
          const u = out((ms - 1700) / 520); x.save(); x.globalAlpha = u; x.translate(0, (1 - u) * 40); panel(x, 96, 812, W - 192, 168, { tint: raw(t), k: 0.7 }); logo(x, t, 200, 896, 62); const a = text(x, `${fmt(q.gain)} points left on the bench`, 296, 884, 58, { max: 1400 }); text(x, say, 298, 938, 34, { f: 'body', max: 1400 }); x.restore(); } }); }

    // ---- 8. The awards nobody's seen yet
    const cards = [], sp = S.sup; if (sp.high) cards.push(['Highest score', sp.high.id, fmt(sp.high.s), 'points']); if (sp.blowout && S.margin(sp.blowout) > 0) cards.push([pro ? 'Biggest blowout' : 'Biggest beatdown', S.winner(sp.blowout), '+' + fmt(S.margin(sp.blowout)), `over ${N(S.loser(sp.blowout))}`]);
    { const used = cards.map((c) => c[1]), pick = (f, was) => (S.sup.vs.filter((v) => !used.includes(v.id) && f(v) > 5).sort((a, b) => f(b) - f(a))[0] || was); if (sp.over) { sp.over = pick((v) => v.s - v.px, sp.over); used.push(sp.over.id); } if (sp.under) sp.under = pick((v) => v.px - v.s, sp.under); } // (four cards, four teams, when there's a choice)
    if (sp.over && sp.over.s > sp.over.px) cards.push([pro ? 'Beat the projection' : 'Overachiever', sp.over.id, '+' + fmt(sp.over.s - sp.over.px), `projected ${fmt(sp.over.px)}`]); if (sp.under && sp.under.px > sp.under.s) cards.push([pro ? 'Missed the projection' : 'Better luck next week', sp.under.id, '−' + fmt(sp.under.px - sp.under.s), `projected ${fmt(sp.under.px)}`]); if (cards.length < 4 && sp.closest && S.margin(sp.closest) > 0) cards.push(['Closest game', S.winner(sp.closest), '+' + fmt(S.margin(sp.closest)), `over ${N(S.loser(sp.closest))}`]); if (cards.length < 4 && sp.low) cards.push(['Lowest score', sp.low.id, fmt(sp.low.s), 'points']);
    add({ dur: 9200, wipe: !S.swap, cue: 'card', line: `${cards[0][0]}: ${N(cards[0][1])}, ${cards[0][2]}.`, set: (st) => { st.shot('board'); st.quiet(0.95); }, draw(x, ms) { dim(x, 0.36); tag(x, pro ? 'The awards' : 'Awards time', ms); const w = 850, h = 378; cards.slice(0, 4).forEach(([k, id, big, sub], i) => { const u = out((ms - 260 - i * 220) / 480); if (u <= 0) return; const X = W / 2 - w - 14 + (i % 2) * (w + 28), Y = 196 + Math.floor(i / 2) * (h + 28); x.save(); x.globalAlpha = u; x.translate(0, (1 - u) * 60); panel(x, X, Y, w, h, { tint: raw(id), k: 0.7, right: true }); logo(x, id, X + w - 150, Y + h / 2, 104); text(x, up(k), X + 40, Y + 66, 32, { f: 'body', c: 'rgba(255,255,255,.92)' }); text(x, N(id), X + 40, Y + 138, 62, { max: w - 330 }); text(x, big, X + 38, Y + 286, 150, { max: w - 330 }); text(x, sub, X + 42, Y + 336, 32, { f: 'body', max: w - 330 }); x.restore(); }); } });

    // ---- 9. The table, sliding from last week's order into this week's; in the playoffs, the bracket
    if (!S.br) { const st = S.standings, n = st.length, cut = S.L.playoffSpots, h = Math.min(72, 830 / n), Y = 176 + (850 - n * h) / 2, slide = (ms, i) => inOut((ms - 2300 - i * 60) / 1300), mover = by(st, (r) => r.was - r.rank);
      add({ dur: 10800, cue: 'dev', line: mover && mover.was > mover.rank ? `${N(mover.id)} are up ${mover.was - mover.rank === 1 ? 'a spot' : mover.was - mover.rank + ' spots'} to number ${mover.rank}.` : `The standings after ${wk.toLowerCase()}.`, set: (sg) => sg.go(at(g), 'high', { quiet: 0.85, energy: 0.3 }), at: [[2300, (sg) => sg.cue('replay')]],
        draw(x, ms) { dim(x, 0.34); tag(x, pro ? 'Standings' : 'The standings', ms); const X = 230, w = W - 460; panel(x, X - 24, Y - 16, w + 48, n * h + 32, { a: out(ms / 500) }); if (cut < n) { const a = out((ms - 900) / 500); x.save(); x.globalAlpha = a; x.strokeStyle = K.b; x.lineWidth = 3; x.setLineDash([14, 10]); x.beginPath(); x.moveTo(X, Y + cut * h); x.lineTo(X + w, Y + cut * h); x.stroke(); x.restore(); }
          st.slice().sort((a, b) => Math.abs(a.was - a.rank) - Math.abs(b.was - b.rank)).forEach((r) => { const u = out((ms - 260 - (r.was - 1) * 55) / 420); if (u <= 0) return; const k = slide(ms, r.rank - 1), pos = lerp(r.was - 1, r.rank - 1, k), y = Y + pos * h, mv = r.was - r.rank, live = k > 0 && k < 1 && mv; x.save(); x.globalAlpha = u; if (mv) panel(x, X, y + 3, w, h - 6, { tint: raw(r.id), k: 0.55 + (live ? 0.35 : 0), c: live ? 'rgba(12,20,40,.96)' : 'rgba(5,10,22,.55)', r: 8 }); const cy = y + h / 2 + 1, z = h * 0.6; text(x, Math.round(pos + 1), X + 62, cy, z, { al: 'center', base: 'middle' }); logo(x, r.id, X + 146, cy, h * 0.38); text(x, N(r.id), X + 204, cy, z, { base: 'middle', max: 700 }); const pw = k > 0.5; text(x, pw ? `${r.w}-${r.l}${r.t ? '-' + r.t : ''}` : `${r.prevW}-${r.prevL}${r.prevT ? '-' + r.prevT : ''}`, X + 1050, cy, z, { al: 'center', base: 'middle' }); text(x, `${Math.round(pw ? r.pf : r.prevPf).toLocaleString('en-US')} pts`, X + 1270, cy, h * 0.38, { f: 'body', al: 'center', base: 'middle', c: 'rgba(255,255,255,.85)' });
            if (k > 0.8 && mv) { const a = clamp((k - 0.8) * 5), c = mv > 0 ? '#35d07f' : '#ff6b74', cx = X + 1384; x.globalAlpha = u * a; x.fillStyle = c; x.beginPath(); if (mv > 0) { x.moveTo(cx - 12, cy + 9); x.lineTo(cx + 12, cy + 9); x.lineTo(cx, cy - 11); } else { x.moveTo(cx - 12, cy - 9); x.lineTo(cx + 12, cy - 9); x.lineTo(cx, cy + 11); } x.fill(); text(x, Math.abs(mv), cx + 22, cy, z * 0.85, { base: 'middle', c }); } x.restore(); }); if (cut < n) text(x, 'Playoff line', X + w + 20 - 24, Y + cut * h - 8, 20, { f: 'body', al: 'right', c: K.b, a: out((ms - 900) / 500) * (1 - inOut((ms - 2200) / 300)) + inOut((ms - 4300) / 400) * 0 }); } }); }
    else { const R = S.br.rounds, cw = R.length < 3 ? 720 : 500, gapX = (W - 192 - R.length * cw) / Math.max(1, R.length - 1), seed = S.br.seedOf, bh = 168, YY = (ri, k, n) => 210 + 760 * (k + 0.5) / n, won = S.round ? S.round.games.filter((q) => q.winner && !q.bye).map((q) => q.winner) : [];
      add({ dur: 9800, cue: 'dev', line: S.champion ? 'The road to the title.' : won.length ? `Moving on: ${won.map(N).join(' and ')}.` : 'The bracket.', set: (sg) => sg.go(at(g), 'high', { quiet: 0.85, energy: 0.35 }),
        draw(x, ms) { dim(x, 0.36); tag(x, S.champion ? 'The road to the title' : pro ? 'The bracket' : 'Who’s still in it', ms); R.forEach((rd, ri) => { const X = 96 + ri * (cw + gapX), n = rd.games.length, u0 = out((ms - 300 - ri * 420) / 520); if (u0 <= 0) return; text(x, up(rd.name), X + cw / 2, 206, 36, { f: 'body', al: 'center', a: u0, c: rd === S.round ? '#fff' : 'rgba(255,255,255,.75)' });
            rd.games.forEach((q, k) => { const cy = YY(ri, k, n) + 20, now = rd === S.round, u = out((ms - 300 - ri * 420 - k * 90) / 480); if (u <= 0) return; if (ri < R.length - 1) { const X2 = 96 + (ri + 1) * (cw + gapX), y2 = YY(ri + 1, k >> 1, R[ri + 1].games.length) + 20, mx = X + cw + gapX / 2; x.save(); x.globalAlpha = u * 0.7; x.strokeStyle = q.winner ? C(q.winner) : 'rgba(200,215,240,.4)'; x.lineWidth = q.winner ? 5 : 2; x.beginPath(); x.moveTo(X + cw, cy); x.lineTo(mx, cy); x.lineTo(mx, y2); x.lineTo(X2, y2); x.stroke(); x.restore(); }
              x.save(); x.globalAlpha = u * (now || !q.done || S.champion ? 1 : 0.8); const h = q.bye ? 88 : bh; panel(x, X, cy - h / 2, cw, h, { tint: q.winner ? raw(q.winner) : null, k: 0.6, c: 'rgba(5,10,22,.86)' }); if (now) { x.strokeStyle = K.b; x.lineWidth = 3; x.beginPath(); x.roundRect(X, cy - h / 2, cw, h, pro ? 10 : 24); x.stroke(); }
              (q.bye ? [[q.a, null]] : [[q.a, q.sa], [q.b, q.sb]]).forEach(([id, sc], j) => { const y = q.bye ? cy : cy - bh / 4 + j * bh / 2; if (!id) { text(x, 'To be decided', X + 30, y, 30, { f: 'body', base: 'middle', c: 'rgba(255,255,255,.6)' }); return; } const out2 = q.winner && q.winner !== id && !q.bye, a = out2 ? 0.5 : 1; logo(x, id, X + 48, y, 30, a); const s = text(x, seed.get(id) || '', X + 94, y, 28, { f: 'body', base: 'middle', a, c: 'rgba(255,255,255,.8)' }); text(x, N(id), X + 128, y, 42, { base: 'middle', max: cw - (pro ? 260 : 285), a }); text(x, q.bye ? 'Bye' : sc != null ? fmt(sc) : '', X + cw - 24, y, q.bye ? 28 : 46, { f: q.bye ? 'body' : 'head', al: 'right', base: 'middle', a }); }); x.restore(); }); }); } }); }

    // ---- 10. A champion, or what's next
    if (S.champion) { const c = S.champion, side = S.gotw.home === c ? 1 : 0, ps = S.started.filter((p) => p.team === c).slice(0, 5);
      add({ dur: 15500, cue: 'champion', line: `${N(c)} are your ${o.year} champions!`, set: async (st) => { await st.go(at(g, { title: 'Championship' }), 'trophy', { quiet: 0, energy: 1 }); st.finale(T(c), side); }, at: [[4600, (st) => { st.shot(side ? 'finL' : 'finR'); st.hype(T(c), side); }], [8000, (st) => st.shot('works')]],
        draw(x, ms) { scrim(x, 'bottom', 0.94); const u = out((ms - 700) / 900); x.save(); x.globalAlpha = u; text(x, up(`${o.year} champions`), W / 2, 756, 62, { al: 'center', c: '#ffd76a' }); x.restore(); rise(x, up(N(c)), W / 2, 896, 156, (ms - 900) / 800, { al: 'center', max: 1760 }); logo(x, c, W / 2, 330, 190 * (0.9 + 0.1 * out(ms / 3000)), out((ms - 5300) / 500) * (1 - out((ms - 7700) / 500))); ps.forEach((p, i) => { const q = out((ms - 2300 - i * 180) / 480); if (q > 0) { const X = W / 2 + (i - (ps.length - 1) / 2) * 340; text(x, `${lastName(p.n)}  ${fmt(p.pts)}`, X, 972 + (1 - q) * 30, 34, { f: 'body', al: 'center', a: q }); } }); } }); }
    else if (S.next) { const G = S.next.games.slice(0, 6), one = G.length === 1;
      add({ dur: one ? 5800 : 4000 + G.length * 900, wipe: false, cue: 'lead', line: S.next.title ? `Next, for the championship: ${N(G[0][0])} and ${N(G[0][1])}.` : `${S.next.name}: ${G.slice(0, 2).map(([a, b]) => `${N(a)} against ${N(b)}`).join(', ')}.`, set: (st) => { st.shot(one ? 'bowl' : 'crowdN'); st.quiet(0.9); },
        draw(x, ms) { dim(x, 0.34); tag(x, S.next.title ? (pro ? 'For the championship' : 'It’s for all of it') : S.br || S.next.name === 'The playoffs' ? `Up next: ${S.next.name}` : 'Up next', ms); if (one) { const [a, b] = G[0]; [[a, 1], [b, -1]].forEach(([id, d], i) => { const u = out((ms - 300 - i * 180) / 620), cx = W / 2 - d * 480; x.save(); x.globalAlpha = u; x.translate(-d * (1 - u) * 200, 0); logo(x, id, cx, 500, 220); text(x, N(id), cx, 830, 92, { al: 'center', max: 820 }); x.restore(); }); text(x, up('vs'), W / 2, 540, 110, { al: 'center', a: out((ms - 700) / 500) }); text(x, S.next.name, W / 2, 940, 44, { f: 'body', al: 'center', a: out((ms - 900) / 500) }); return; }
          const h = Math.min(150, 800 / G.length - 20), Y0 = 190 + (820 - G.length * (h + 20)) / 2; G.forEach(([a, b], i) => { const u = out((ms - 260 - i * 130) / 480); if (u <= 0) return; const Y = Y0 + i * (h + 20), X = 210, w = W - 420; x.save(); x.globalAlpha = u; x.translate((1 - u) * 80, 0); panel(x, X, Y, w, h, { tint: raw(a), k: 0.7, reach: 0.5 }); panel(x, X, Y, w, h, { c: 'rgba(0,0,0,0)', tint: raw(b), k: 0.7, reach: 0.5, right: true }); logo(x, a, X + 84, Y + h / 2, h * 0.38); text(x, N(a), X + 160, Y + h / 2, h * 0.4, { base: 'middle', max: 520 }); logo(x, b, X + w - 84, Y + h / 2, h * 0.38); text(x, N(b), X + w - 160, Y + h / 2, h * 0.4, { base: 'middle', al: 'right', max: 520 }); text(x, up('vs'), W / 2, Y + h / 2, h * 0.3, { al: 'center', base: 'middle' }); x.restore(); }); } }); }

    // ---- 11. Out, over the roof
    const quiet = g.half || g.tie; add({ dur: quiet ? 3800 : 6000, cue: 'handoff', last: true, line: S.champion ? 'That’s the season.' : pro ? 'That’s the week.' : 'That’s the week, everybody!', set: async (st) => { await st.go(at(g), quiet ? 'orbit' : 'works', { quiet: 0, energy: 0.6 }); if (!quiet) st.finale(T(gw), gw === g.home ? 1 : 0); },
      draw(x, ms) { scrim(x, 'bottom', 0.95); rise(x, up(S.champion ? 'That’s the season' : 'That’s the week'), W / 2, 880, 180, (ms - 250) / 650, { al: 'center', max: 1700 }); const u = out((ms - 600) / 600), g2 = x.createLinearGradient(W / 2 - 380, 0, W / 2 + 380, 0); g2.addColorStop(0, K.a); g2.addColorStop(1, K.b); x.fillStyle = g2; x.fillRect(W / 2 - 380 * u, 914, 760 * u, 8); text(x, `${o.name}  ·  ${wk}  ·  ${fmt(S.sup.total)} points scored`, W / 2, 980, 36, { f: 'body', al: 'center', a: u }); dim(x, inOut((ms - (quiet ? 3000 : 5200)) / 780)); } });
    list.kit = Q; return list;
  }

  // ================================================================ the stage: the stadiums, or a drawn backdrop without them
  function stageOf(show, o = {}) {
    const D = window.DeskSet, K = LOOK[show.o.studio] || LOOK.pro; let shot = 'crowd', q = 0, pic = null, t = 0, tint = [K.bg[0], K.bg[0]], live = !!(D && D.on && D.on() && D.drive && !D.calm());
    // (the season it was, and the weather there was over that stadium at kickoff on the week's Sunday; ?wx=snow or ?season=fall to try one)
    const X = window.DeskWeather, ask = new URLSearchParams(location.search), sky = show.finals && !show.champion ? ['gold', 'day', 'dusk'][(show.o.week + (show.o.studio === 'casual' ? 1 : 0)) % 3] : K.sky, last = show.o.week || (show.L && show.L.week);
    const air = (m) => { const w = m.week || last, nm = m.home.design || m.home.name; return !X || !X.recall ? { wx: null } : { wx: ask.get('wx') ? X.of(nm) : X.past(nm, show.o.year, w), day: ask.get('season') ? null : X.dayOf(show.o.year, w) }; };
    const st = { get live() { return live; }, cues: [], dead: false,
      cue(n) { st.cues.push(n); },
      async go(m, name, x = {}) { tint = [m.home.color, (m.away || m.home).color]; shot = name; q = x.quiet || 0; if (!live || st.dead) return; if (D.advert) D.advert(null); D.emblems(false); D.tense(false); await D.game({ ...m, sky, am: false, ...air(m), warm: show.o.studio === 'casual', arrive: name, cut: true }); for (let i = 0; i < 30 && !st.dead; i++) { await new Promise((r) => setTimeout(r, 90)); if (!D.dressed || D.dressed()) break; } /* (the season's lights and the title dressing go up just after) */ if (st.dead) return; D.shot(name, { cut: true }); D.quiet(q); D.energy(x.energy == null ? 0.4 : x.energy); D.advance(0.5); },
      score(m) { if (live && !st.dead) D.game({ ...m, sky, am: false, ...air(m), warm: show.o.studio === 'casual' }); }, shot(n) { shot = n; if (live && !st.dead) D.shot(n, { cut: true }); }, quiet(k) { q = k; if (live && !st.dead) D.quiet(k); }, finale(tm, side) { if (live && !st.dead) D.finale(tm.color, side); }, hype(tm, side) { if (live && !st.dead) D.hype(tm.color, side, true); }, async celebrate(tm, side) { if (live && !st.dead) await D.celebrate(tm, side); },
      // the next picture: d seconds on
      draw(x, d, ms) { t += d; if (live && !D.on()) { live = false; pic = null; } if (live) { try { pic = D.advance(d, ms); } catch (e) { pic = null; } } if (pic && pic.width > 8) { const k = Math.max(W / pic.width, H / pic.height), w = pic.width * k, h = pic.height * k; x.drawImage(pic, (W - w) / 2, (H - h) / 2, w, h); return; }
        x.fillStyle = K.bg[1]; x.fillRect(0, 0, W, H); [[tint[0], 0.18 + 0.05 * Math.sin(t * 0.16), 0.2], [tint[1], 0.82 - 0.05 * Math.sin(t * 0.13), 0.3], [K.bg[0], 0.5, 1.1]].forEach(([c, X, Y]) => { const g = x.createRadialGradient(W * X, H * Y, 20, W * X, H * Y, 1050); g.addColorStop(0, rgba(c, 0.75)); g.addColorStop(1, rgba(c, 0)); x.fillStyle = g; x.fillRect(0, 0, W, H); });
        x.save(); x.globalAlpha = 0.06; x.strokeStyle = '#fff'; x.lineWidth = 2; for (let i = -4; i < 22; i++) { const X = ((i * 120 + t * 14) % (W + 480)) - 240; x.beginPath(); x.moveTo(X, 0); x.lineTo(X - 300, H); x.stroke(); } x.restore(); },
      start() { if (live) { D.drive(o.w ? { w: o.w, h: o.h } : {}); if (o.dress && D.festive) D.festive(show.holiday); } }, end() { st.dead = true; if (live) { D.finale && D.quiet(0); D.drive(null); } } };
    return st;
  }
  // the wipe: a slab in the league's colors, edge first. It covers the picture, waits there until the next one's ready, and goes on out.
  const IN = 420, OUT = 520;
  function wipe(x, show, u) { // u 0..1 closing, 1..2 opening
    if (u <= 0 || u >= 2) return; const K = LOOK[show.o.studio] || LOOK.pro, sk = K.skew * 5, span = W + sk * 2 + 260, a = u <= 1 ? 0 : inOut(u - 1), b = u >= 1 ? 1 : inOut(u), L = -sk - 130 + a * span, R = -sk - 130 + b * span, slab = (l, r, c) => { if (r <= l) return; x.fillStyle = c; x.beginPath(); x.moveTo(l + sk, 0); x.lineTo(r + sk, 0); x.lineTo(r - sk, H); x.lineTo(l - sk, H); x.closePath(); x.fill(); };
    const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, K.a); g.addColorStop(1, K.b); slab(L - 90 * (u > 1 ? 1 : 0), R + 90 * (u < 1 ? 1 : 0), g); const g2 = x.createLinearGradient(0, 0, W, H); g2.addColorStop(0, K.bg[0]); g2.addColorStop(1, K.bg[1]); slab(L, R, g2);
    x.save(); x.beginPath(); x.moveTo(L + sk, 0); x.lineTo(R + sk, 0); x.lineTo(R - sk, H); x.lineTo(L - sk, H); x.closePath(); x.clip(); const k = show.scenes.kit; k.text(x, k.pro ? show.o.name.toUpperCase() : show.o.name, W / 2, H / 2 + 20, 110, { al: 'center', max: 1500 }); k.text(x, show.sub || `Week ${show.o.week}`, W / 2, H / 2 + 84, 40, { f: 'body', al: 'center' }); x.restore();
  }

  // The film's own clock. step(d, ms) draws the next frame, d seconds on; it waits (behind a wipe) while a stadium is made
  // ready. Playing it and making the file both go through here, so they're the same film.
  function reel(canvas, show, st, h = {}) {
    const x = canvas.getContext('2d', { alpha: false }), S = show.scenes; let i = -1, t = 0, fired = 0; const clean = () => { x.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0); x.globalAlpha = 1; };
    async function enter(k) { i = k; t = 0; fired = 0; const s = S[k]; try { await s.set(st); } catch (e) { console.warn('recap scene', e); } if (s.cue) st.cue(s.cue); if (h.onScene) h.onScene(k, s); }
    return { get at() { return S.slice(0, Math.max(0, i)).reduce((a, s) => a + s.dur, 0) + t; }, get i() { return i; },
      async step(d, ms) {
        if (i < 0) await enter(0); else { t += d * 1000; if (t >= S[i].dur) { if (i === S.length - 1) return false; const over = t - S[i].dur; await enter(i + 1); t = Math.min(over, 40); } }
        const s = S[i], nx = S[i + 1]; while (s.at && fired < s.at.length && t >= s.at[fired][0]) s.at[fired++][1](st);
        clean(); st.draw(x, d, ms); x.save(); try { s.draw(x, t); } catch (e) { if (!s.bad) { s.bad = 1; console.warn('recap draw', e); } } x.restore(); clean();
        const left = s.dur - t; if (nx && nx.wipe && left < IN) wipe(x, show, 1 - left / IN); else if (s.wipe && i && t < OUT) wipe(x, show, 1 + t / OUT); return true;
      } };
  }

  function play(canvas, show, o = {}) {
    canvas.width = W; canvas.height = H; const st = stageOf(show, o); st.start(); let stopped = false, last = 0, paused = false;
    const r = reel(canvas, show, st, { onScene: (k, s) => { if (stopped) return; if (o.onLine) o.onLine(s.line); if (o.onScene) o.onScene(k, s); } }), end = () => { if (stopped) return; stopped = true; st.end(); };
    const loop = async (now) => {
      if (stopped) return; if (paused || document.hidden) { last = 0; requestAnimationFrame(loop); return; } if (last && now - last < 30) { requestAnimationFrame(loop); return; }
      const ms = last ? now - last : 33, on = await r.step(Math.min(0.25, ms / 1000), last ? ms : 0); last = performance.now() - now > 200 ? 0 : now; if (stopped) return;
      for (const c of st.cues.splice(0)) if (o.onCue) o.onCue(c); if (o.onTime) o.onTime(r.at, show.duration); if (on) requestAnimationFrame(loop); else { end(); if (o.onEnd) o.onEnd(); }
    };
    requestAnimationFrame(loop); return { stop: end, pause(b) { paused = b == null ? !paused : !!b; return paused; }, get at() { return r.at; }, get live() { return st.live; } };
  }

  // ================================================================ the file
  const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('could not load ' + src)); document.head.appendChild(s); });
  // Every week's recap has a song of its own: a different carol each week of December (and never the same one in both leagues
  // that week), the holiday's own songs in theirs, and a turn through the studio's songs the rest of the year.
  const TUNES = {
    christmas: { pro: ['sleigh-to-the-stadium', 'jingle-bells', 'deck-the-halls', 'carol-of-the-bells', 'god-rest-ye', 'merry-christmas'], casual: ['god-rest-ye', 'deck-the-halls', 'merry-christmas', 'jingle-bells', 'sleigh-to-the-stadium', 'carol-of-the-bells'] },
    thanksgiving: { pro: ['long-table'], casual: ['simple-gifts'] }, halloween: { pro: ['mountain-king'], casual: ['cobweb-waltz'] },
    any: { pro: ['sunday-kickoff', 'front-page', 'two-minute-drill', 'gameday-parade', 'blue-chip'], casual: ['front-porch', 'cornhole-champs', 'lemonade-stand', 'whistle-past', 'porch-swing-waltz'] },
  };
  const songFor = (show) => { if (show.song) return show.song; if (show.champion) return 'confetti'; const set = TUNES[(show.holiday || {}).kind] || TUNES.any, L = set[show.o.studio === 'casual' ? 'casual' : 'pro']; return L[show.o.week % L.length]; };
  // the sound, mixed ahead of time: a song from the desk's songbook, dipped under each sting
  async function mix(show, cues, sec) {
    if (!window.DeskMusic || !DeskMusic._render) return null; if (!window.DeskSynth) await script('desk-synth.js?v=2'); const song = await DeskMusic._render({ song: songFor(show), seconds: Math.ceil(sec), energy: 0.7 }), names = [...new Set(cues.map((c) => c.n))], fx = {};
    for (const n of names) { try { fx[n] = await DeskMusic._render({ sting: n, style: show.o.studio === 'casual' ? 'casual-day' : 'pro-night', seconds: 5 }); } catch (e) { /* that one's left out */ } await new Promise((r) => setTimeout(r)); }
    const oc = new OfflineAudioContext(2, Math.ceil(48000 * sec), 48000), g = oc.createGain(); g.connect(oc.destination); const s = oc.createBufferSource(); s.buffer = song; s.connect(g); s.start(0); g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(0.85, 0.4);
    for (const c of cues) { const b = fx[c.n]; if (!b) continue; const q = oc.createBufferSource(), k = oc.createGain(); q.buffer = b; k.gain.value = 0.8; q.connect(k); k.connect(oc.destination); q.start(c.t); if (c.n !== 'tick') { g.gain.setTargetAtTime(0.4, Math.max(0.45, c.t), 0.06); g.gain.setTargetAtTime(0.85, Math.max(0.45, c.t) + 1.5, 0.5); } } g.gain.setTargetAtTime(0.0001, sec - 1.6, 0.45); return oc.startRendering();
  }
  // Every frame is drawn and encoded in turn, so a slow computer takes longer and the film is still smooth.
  async function save(show, o = {}) {
    const say = (p, t) => o.onProgress && o.onProgress(p, t), w = o.w || 1920, h = o.h || 1080, fps = o.fps || 30; if (!window.VideoEncoder) return record(show, o);
    const vids = [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['hvc1.1.6.L120.B0', 'hevc'], ['vp09.00.40.08', 'vp9']], base = { width: w, height: h, bitrate: o.bitrate || 12e6, framerate: fps }; let vid = null; for (const [codec, kind] of vids) { try { if ((await VideoEncoder.isConfigSupported({ ...base, codec })).supported) { vid = { codec, kind }; break; } } catch (e) { /* next */ } } if (!vid) return record(show, o);
    let aud = null; if (window.AudioEncoder) for (const [codec, kind] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) { try { if ((await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 })).supported) { aud = { codec, kind }; break; } } catch (e) { /* next */ } }
    if (!window.Mp4Muxer) await script('https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.1/build/mp4-muxer.min.js'); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const st = stageOf(show, { ...o, w, h }), cues = []; let bad = null; const M = Mp4Muxer, target = new M.ArrayBufferTarget(), mux = new M.Muxer({ target, fastStart: 'in-memory', video: { codec: vid.kind, width: w, height: h, frameRate: fps }, audio: aud ? { codec: aud.kind, sampleRate: 48000, numberOfChannels: 2 } : undefined });
    const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: (e) => { bad = e; } }); enc.configure({ ...base, codec: vid.codec }); const total = Math.min(o.limit || Infinity, Math.ceil(show.duration / 1000 * fps)); let n = 0, t0 = performance.now(); st.start();
    try { const r = reel(cv, show, st); for (; n < total; n++) { if (o.stopped && o.stopped()) throw new Error('stopped'); if (bad) throw bad; if (!(await r.step(1 / fps))) break; for (const c of st.cues.splice(0)) cues.push({ n: c, t: n / fps }); const f = new VideoFrame(cv, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: n % (fps * 2) === 0 }); f.close(); while (enc.encodeQueueSize > 6) await new Promise((q) => setTimeout(q, 4)); if (n % 10 === 0) { const left = (performance.now() - t0) / (n + 1) * (total - n) / 1000; say(n / total * 0.94, n > 40 ? `About ${left < 60 ? Math.max(5, Math.round(left / 5) * 5) + ' seconds' : Math.round(left / 60) + ' min'} left` : 'Making the video'); await new Promise((q) => setTimeout(q)); } } await enc.flush(); } finally { st.end(); try { enc.close(); } catch (e) { /* already */ } }
    if (aud) { say(0.95, 'Adding the music'); await new Promise((q) => setTimeout(q, 30)); const b = await mix(show, cues, n / fps).catch((e) => { console.warn('recap sound', e); return null; });
      if (b) { let err = null; const ae = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: (e) => { err = e; } }); ae.configure({ codec: aud.codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 }); const L = b.getChannelData(0), R = b.getChannelData(1), Z = 4800; for (let i = 0; i < L.length; i += Z) { const k = Math.min(Z, L.length - i), d = new Float32Array(k * 2); d.set(L.subarray(i, i + k), 0); d.set(R.subarray(i, i + k), k); const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(i / 48000 * 1e6), data: d }); ae.encode(a); a.close(); } await ae.flush(); ae.close(); if (err) console.warn('recap sound', err); } }
    mux.finalize(); say(1, 'Done'); return give(show, new Blob([target.buffer], { type: 'video/mp4' }), 'mp4', o);
  }
  // Without the frame-by-frame encoder: record it as it plays.
  async function record(show, o = {}) {
    const types = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'], mime = types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); if (!mime) throw new Error('This browser can’t make a video');
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const stream = cv.captureStream(30), M = window.DeskMusic; let mine = false; if (M) { if (!M.running) { M.setStyle(show.o.studio, 'night', !!show.champion); if (M.play) M.play(songFor(show)); M.start(); mine = true; for (let i = 0; i < 80 && !M.playing; i++) await new Promise((r) => setTimeout(r, 100)); } try { for (const tr of M.tap().getAudioTracks()) stream.addTrack(tr); } catch (e) { /* no sound, then */ } }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 9e6 }), chunks = []; rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); }; const done = new Promise((r) => { rec.onstop = r; }); rec.start(1000);
    await new Promise((r) => { play(cv, show, { ...o, onCue: (c) => { if (M && M.running) M.sting(c); }, onTime: (a, b) => o.onProgress && o.onProgress(a / b, `Recording as it plays: ${Math.round((b - a) / 1000)} seconds left`), onEnd: r }); }); await new Promise((r) => setTimeout(r, 300)); rec.stop(); await done; if (mine) M.stop(); return give(show, new Blob(chunks, { type: mime.split(';')[0] }), mime.startsWith('video/mp4') ? 'mp4' : 'webm', o);
  }
  function give(show, blob, ext, o) { const name = `${show.o.name.replace(/[^\w]+/g, '-')}-${show.file || `week-${show.o.week}-recap`}.${ext}`; if (!o.keep) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 8000); } return { blob, name }; }

  // ================================================================ from other pages: the player page, over this one
  const url = (o) => `recap.html?league=${encodeURIComponent(o.leagueId)}&year=${o.year}${o.film ? `&show=${o.film}` : `&week=${o.week}`}`;
  function openModal(sb, o) {
    const old = document.getElementById('rvModal'); if (old) old.remove(); const el = document.createElement('div'); el.id = 'rvModal'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', o.film ? 'Season film' : 'Weekly recap'); el.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000'; const f = document.createElement('iframe'); f.src = url(o) + '&in=1'; f.title = o.film ? 'Season film' : 'Weekly recap'; f.allow = 'autoplay; fullscreen'; f.style.cssText = 'width:100%;height:100%;border:0;display:block'; el.appendChild(f); document.body.appendChild(el); const was = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const shut = () => { removeEventListener('message', msg); removeEventListener('keydown', key); el.remove(); document.body.style.overflow = was; }, msg = (e) => { if (e.source === f.contentWindow && e.data === 'recap-close') shut(); }, key = (e) => { if (e.key === 'Escape') shut(); }; addEventListener('message', msg); addEventListener('keydown', key); f.onload = () => f.focus();
  }

  // (season-film.js makes its films with the same kit)
  const lib = { W, H, LOOK, TD, kit, fetchAll, optional, loadImage, photoOf, by, lineOf, turnsOf, clamp, lerp, out, inOut, fmt, pct, rgba, lastName, clock };
  window.RecapVideo = { air, lib, songFor, build, play, save, openModal, url, _reel: reel, _stage: stageOf, _mix: mix };
})();
