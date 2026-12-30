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
  // The first page alone (most fit in it), then the rest four at a time. many: there'll be several, so four from the start.
  async function fetchAll(build, many) {
    const page = async (n) => { for (let t = 0; ; t++) { const { data, error } = await build(n * 1000, n * 1000 + 999); if (!error) return data || []; if (t) throw error; await new Promise((r) => setTimeout(r, 900)); } }; // (a busy moment: once more)
    const out = []; for (let n = 0, k = many ? 4 : 1; ; n += k, k = 4) { const got = await Promise.all(Array.from({ length: k }, (_, i) => page(n + i))); for (const g of got) { for (const r of g) out.push(r); if (g.length < 1000) return out; } }
  }
  function loadImage(src) {
    return new Promise((res) => {
      if (!src) return res(null);
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => res(img); img.onerror = () => res(null); img.src = src;
      setTimeout(() => res(null), 6000);
    });
  }
  // a team's metal badge, when there's one of the very logo it has; otherwise the logo
  let badges = null; const badgeList = () => (badges = badges || fetch('cinematics/manifest.json').then((q) => q.json()).then((m) => m.teams || {}).catch(() => ({})));
  async function emblem(t) { const e = (await badgeList())[t.id], s = (/[?&]t=(\d+)/.exec(t.logoUrl || '') || [])[1] || t.logoUrl; if (e && e.cutout && e.stamp === s) { const im = await loadImage(e.cutout); if (im) { im.cut = true; return im; } } return loadImage(t.logoUrl); }
  const optional = async (q) => { try { const { data, error } = await q; return error ? [] : data || []; } catch (e) { return []; } };
  const TD = { pass_td: 'TD pass', rush_td: 'TD run', rec_td: 'TD catch', dst_score: 'defensive TD' };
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
    // players: the best of the week, and the lineup call that cost the most (one straight swap at the same position)
    const all = lineups.flatMap((r) => (r.players || []).map((p) => ({ ...p, team: r.team_id, pts: Number(p.pts) || 0 }))), started = all.filter((p) => !p.bench).sort((a, b) => b.pts - a.pts), seen = new Set(), top = started.filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 5);
    let swap = null;
    for (const m of finals) for (const id of [m.home, m.away]) {
      const mine = all.filter((p) => p.team === id), lost = !m.half && loser(m) === id && margin(m) > 0;
      for (const b of mine.filter((p) => p.bench)) for (const s of mine.filter((p) => !p.bench && p.pos === b.pos)) { const gain = Math.round(b.pts * 10) / 10 - Math.round(s.pts * 10) / 10, flips = (lost && gain > margin(m)) || (m.tie && !m.half && gain > 0); if (gain < 8 && !flips) continue; const v = gain + (flips ? 40 : lost ? 6 : 0); if (!swap || v > swap.v) swap = { v, gain, flips, lost, team: id, sat: b, started: s, m }; }
    }

    const order = (arr, w, l, pf) => arr.slice().sort((x, y) => (y[w] - y[l]) - (x[w] - x[l]) || y[pf] - x[pf]), prevRank = new Map(order([...record.values()], 'prevW', 'prevL', 'prevPf').map((r, i) => [r.id, i + 1]));
    const standings = order([...record.values()], 'w', 'l', 'pf').map((r, i) => ({ ...r, rank: i + 1, was: o.week > 1 ? prevRank.get(r.id) : i + 1 }));
    // What each game meant, for whoever won it and whoever didn't: a title, a playoff round, a place in the playoffs won or
    // lost, first place. Then how good a game it was: an upset, a comeback, a close one. The most it meant is the game of the week.
    const cut = L.playoffSpots, togo = Math.max(0, L.regEnd - o.week), inBy = (id, now) => { const T0 = standings.map((r) => ({ id: r.id, w: now ? r.w + r.t / 2 : r.prevW + r.prevT / 2 })).sort((a, b) => b.w - a.w), n = togo + (now ? 0 : 1), me = T0.find((r) => r.id === id), rest = T0.filter((r) => r.id !== id); if (!me || rest.length < cut) return 0;
      return togo === 0 && now ? (standings.find((r) => r.id === id).rank <= cut ? 1 : -1) : rest.filter((r) => r.w + n >= me.w).length < cut ? 1 : rest.filter((r) => r.w > me.w + n).length >= cut ? -1 : 0; }; // (1: in for sure; -1: out for sure)
    for (const m of finals) {
      const w = winner(m), l = loser(m), S0 = { v: 0, win: '', lose: '', big: false }, wr = standings.find((r) => r.id === w) || {}, lr = standings.find((r) => r.id === l) || {}, nr = br && round ? br.rounds[round.index + 1] : null;
      const put = (v, win, lose) => { S0.v += v; if (win && !S0.win) S0.win = win; if (lose && !S0.lose) S0.lose = lose; if (v >= 60) S0.big = true; };
      if (m.title) put(1000, m.half ? 'Halfway to a title' : 'Champions', m.half ? '' : 'Runners-up'); else if (m.playoff) put(400, m.half ? 'Ahead at the half' : nr ? `Into the ${nr.name.toLowerCase()}` : 'Through', m.half ? '' : 'Season over');
      else if (br) S0.v -= 60; else if (!m.tie && o.week > 1) {
        const late = o.week / L.regEnd, was = (id) => inBy(id, false), now = (id) => inBy(id, true);
        if (now(w) > 0 && was(w) <= 0) put(130, togo ? 'Clinched a playoff spot' : `In the playoffs as the ${wr.rank} seed`); if (now(l) < 0 && was(l) >= 0) put(110, '', 'Out of the playoffs');
        if (wr.rank <= cut && wr.was > cut) put(70 * late, 'Into a playoff spot'); if (lr.rank > cut && lr.was <= cut) put(65 * late, '', 'Out of the playoff places');
        if (wr.rank === 1 && wr.was !== 1) put(60 * late, 'Up to first place'); if (lr.was === 1 && lr.rank !== 1) put(45 * late, '', 'Loses first place');
        if (now(w) === 0 && Math.min(Math.abs(wr.rank - cut), Math.abs(wr.was - cut)) <= 1) put(25 * late, wr.rank <= cut ? 'Holds on to a playoff spot' : 'Still in the race');
      }
      if (!m.half) put(Math.max(0, 40 - m.pick) * 1.1 + Math.max(0, 50 - m.low) * 0.55); put(Math.max(0, 30 - margin(m)) + Math.min(6, m.flips) * 3); m.stake = S0;
    }
    const gotw = by(finals, (m) => m.stake.v), behind = (m) => Math.min(m.low, m.pick), upset = finals.filter((m) => m !== gotw && !m.half && (m.low <= 35 || m.pick <= 40) && margin(m) > 0).sort((a, b) => behind(a) - behind(b))[0] || null;
    // the game each player's moment belongs in, and the best starter the winners had in the others
    const starOf = new Map(); for (const m of finals) { const p = top[0] && [m.home, m.away].includes(top[0].team) ? top[0] : started.find((q) => q.team === winner(m)); if (p) starOf.set(m.id, p); }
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

    const imgs = {}, faces = {}; await Promise.all([...Object.values(teams).map(async (t) => { imgs[t.id] = await emblem(t); }), ...[...new Map([...top, ...starOf.values(), ...(swap ? [swap.sat, swap.started] : [])].map((p) => [p.id, p])).values()].map(async (p) => { faces[p.id] = await loadImage(photoOf(p)); })]);
    const champion = br && br.champion && last.weeks.includes(o.week) ? br.champion : null; if (champion) await Promise.all(started.filter((p) => p.team === champion).slice(0, 5).map(async (p) => { if (!faces[p.id]) faces[p.id] = await loadImage(photoOf(p)); }));
    // the season it was, going by that week's Sunday (a day and a half before the last game's last play): the same dressing the stadiums had
    const sunday = new Date(Math.max(...finals.map((m) => Date.parse(m.line[m.line.length - 1].ts))) - 36 * 3600000), et = (d, k) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', [k]: 'numeric' }).format(d)), mon = et(sunday, 'month'), day = et(sunday, 'day');
    const holiday = o.holiday !== undefined ? o.holiday : window.WeekPlan ? WeekPlan(o.year, o.week) : mon === 12 ? { kind: 'christmas', big: day >= 22 && day <= 29 } : mon === 11 && day >= 23 && day <= 30 ? { kind: 'thanksgiving', big: true } : mon === 11 && day <= 4 || mon === 10 && day >= 26 ? { kind: 'halloween', big: true } : mon === 10 || mon === 11 ? { kind: 'autumn', big: false } : null;
    await air(o.year, o.week);
    const show = { o: { ...o, name: L.name, studio: o.studio || (/family/i.test(L.name) ? 'casual' : 'pro') }, L, teams, finals, gotw, upset, starOf, sup, top, started, swap, standings, br, round, leg, next, champion, holiday, imgs, faces, winner, loser, margin };
    show.scenes = scenes(show); show.duration = show.scenes.reduce((s, x) => s + x.dur, 0);
    return show;
  }
  const m0 = (finals, leg) => !!(leg && leg.n > 1); // (the second week of a two-week round is a running total: nothing to measure a projection against)

  // ================================================================ the look
  // (the same package as the desk's: desk-look.css. a, b: the metal, light to dark; g: a line that matters; bg: the ground)
  const LOOK = {
    pro: { head: "italic 800 {S}px 'Barlow Condensed', 'Arial Narrow', sans-serif", body: "600 {S}px 'Barlow Condensed', 'Arial Narrow', sans-serif", bk: 1.18, a: '#f7f9fc', b: '#a5b0bf', g: '#ffc53d', ink: '#0b1220', bg: ['#1d2942', '#0a1122'], dark: '5,9,20', plate: '#0c1426', skew: 34, r: 0, sky: 'night', sky2: 'dusk' },
    casual: { head: "800 {S}px 'Baloo 2', 'Nunito', system-ui, sans-serif", body: "700 {S}px 'Nunito', system-ui, sans-serif", bk: 1, a: '#ffd98c', b: '#f0a233', g: '#ffd27a', ink: '#3a1d05', bg: ['#8a4a18', '#4a230d'], dark: '30,15,7', plate: '#3a1e0e', skew: 0, r: 26, sky: 'night', sky2: 'dusk' },
  };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, out = (u) => 1 - Math.pow(1 - clamp(u), 3), inOut = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
  const fmt = (x) => Number(x || 0).toFixed(1), pct = (v) => `${v < 1 ? '<1' : v > 99 && v < 100 ? '>99' : Math.round(v)}%`;
  const rgba = (hex, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return `rgba(120,140,170,${a})`; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  const lastName = (n) => String(n || '').split(' ').filter((w) => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).slice(-1)[0];
  const clock = (ts) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(Date.parse(ts)));

  // the drawing kit: everything in the film is made of these
  function kit(S) {
    const K = LOOK[S.o.studio] || LOOK.pro, pro = S.o.studio !== 'casual', pal = window.WPChart && WPChart.leaguePalette ? WPChart.leaguePalette(Object.values(S.teams), true) : {};
    const N = (id) => (S.teams[id] || {}).name || 'Unknown', C = (id) => pal[id] || (window.WPChart ? WPChart.teamColor((S.teams[id] || {}).color, true) : (S.teams[id] || {}).color) || '#8fb4ff', own = (id) => (S.teams[id] || {}).color || '#3d6bd0', raw = (id) => { const c = own(id), n = parseInt(String(c).slice(1), 16) || 0; return Math.max(n >> 16, (n >> 8) & 255, n & 255) < 52 ? '#5b626e' : c; }; // (own: its true color, for its stadium. raw: for a plate, where black would be a hole)
    // the same color for lettering: lightened until it can be read on a dark picture
    const inks = new Map(), Ct = (id) => { if (inks.has(id)) return inks.get(id); const n = parseInt(String(C(id)).replace('#', ''), 16), c = [n >> 16, (n >> 8) & 255, n & 255], lum = (v) => (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255; let k = 0; while (k < 0.9 && lum(c.map((v) => v + (255 - v) * k)) < 0.62) k += 0.05; const out2 = `rgb(${c.map((v) => Math.round(v + (255 - v) * k)).join(',')})`; inks.set(id, out2); return out2; };
    const font = (k, s) => K[k].replace('{S}', Math.round(k === 'body' ? s * K.bk : s)), mix = (hex, to, k) => { const p = (h) => { const n = parseInt(String(h).replace('#', ''), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; }, a = p(hex), b = p(to); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; };
    // the metal: Branford's brushed steel, Family's gold
    const metal = (x, Y, h) => { const g = x.createLinearGradient(0, Y, 0, Y + h); if (pro) { g.addColorStop(0, '#f7f9fc'); g.addColorStop(0.38, '#c9d1dc'); g.addColorStop(0.52, '#8e99a8'); g.addColorStop(0.7, '#d5dce6'); g.addColorStop(1, '#a5b0bf'); } else { g.addColorStop(0, K.a); g.addColorStop(1, K.b); } return g; };
    const slant = (x, X, Y, w, h) => { const k = pro ? h * 0.21 : 0; x.beginPath(); if (pro) { x.moveTo(X + k, Y); x.lineTo(X + w, Y); x.lineTo(X + w - k, Y + h); x.lineTo(X, Y + h); x.closePath(); } else x.roundRect(X, Y, w, h, Math.min(K.r, h / 2.6)); };
    // words: fitted to a width, softly shadowed so they hold on any picture. Returns how wide they came out.
    function text(x, s, X, Y, size, q = {}) {
      s = String(s); let z = size; x.save(); if (q.a != null) x.globalAlpha *= clamp(q.a); x.font = font(q.f || 'head', z); if (q.max) while (x.measureText(s).width > q.max && z > 16) { z -= 2; x.font = font(q.f || 'head', z); }
      x.textAlign = q.al || 'left'; x.textBaseline = q.base || 'alphabetic'; if (!q.flat) { x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = Math.min(26, z * 0.2); x.shadowOffsetY = Math.max(1, z * 0.025); } if (q.metal) { const g = x.createLinearGradient(0, Y - z * 0.74, 0, Y + z * 0.04), c = q.metal === 'gold' ? ['#fff3c9', '#ffd76a', '#c98f1f', '#ffe39a'] : pro ? ['#ffffff', '#e4e9f1', '#98a4b5', '#eef2f7'] : ['#fffaf0', '#ffeccb', '#ffd690', '#ffdfa6']; [0.15, 0.48, 0.6, 0.88].forEach((o2, i) => g.addColorStop(o2, c[i])); x.fillStyle = g; } else x.fillStyle = q.c || '#fff'; x.fillText(s, X, Y); const w = x.measureText(s).width; x.restore(); return w;
    }
    // words that rise out of a line, as if from behind it
    function rise(x, s, X, Y, size, u, q = {}) { if (u <= 0) return 0; x.save(); x.beginPath(); x.rect(-W, Y - size * 1.05, W * 3, size * 1.36); x.clip(); const w = text(x, s, X, Y + (1 - out(u)) * size * 1.25, size, q); x.restore(); return w; }
    function logo(x, id, cx, cy, r, a = 1) {
      const t = S.teams[id] || {}, im = S.imgs[id]; x.save(); x.globalAlpha *= clamp(a); x.textAlign = 'center'; x.textBaseline = 'middle';
      if (im) { const k = (im.cut ? 1.16 : 1) * Math.min((r * 2) / im.width, (r * 2) / im.height), w = im.width * k, h = im.height * k; x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = r * 0.18; x.drawImage(im, cx - w / 2, cy - h / 2, w, h); }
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
    // a plate: in a team's color, or the dark ground. (right: lit from that side; over: the other team's color, laid over the far end of a plate)
    const panel = (x, X, Y, w, h, q = {}) => {
      x.save(); x.globalAlpha *= q.a == null ? 1 : clamp(q.a); const rr = Math.min(q.r != null && pro ? 0 : K.r, h / 2.4), over = q.c === 'rgba(0,0,0,0)'; x.beginPath(); x.roundRect(X, Y, w, h, rr);
      if (!q.tint) { x.fillStyle = `rgba(${K.dark},.86)`; x.fill(); x.fillStyle = pro ? 'rgba(120,150,205,.1)' : 'rgba(255,214,160,.1)'; x.fill(); x.restore(); return; }
      const g = x.createLinearGradient(q.right ? X + w : X, 0, q.right ? X : X + w, 0), hi = mix(q.tint, '#06090f', 0.3), lo = mix(q.tint, '#06090f', 0.68);
      if (over) { const n = (c, a) => c.replace('rgb', 'rgba').replace(')', `,${a})`); g.addColorStop(0, hi); g.addColorStop(0.42, n(mix(q.tint, '#06090f', 0.45), 0.96)); g.addColorStop(0.56, n(lo, 0)); } else { g.addColorStop(0, hi); g.addColorStop(1, lo); }
      x.fillStyle = g; x.fill(); x.clip(); x.fillStyle = 'rgba(255,255,255,.2)'; x.fillRect(X, Y, w, 2); if (pro) { x.fillStyle = mix(q.tint, '#ffffff', 0.45); x.fillRect(q.right ? X + w - 8 : X, Y, 8, h); } x.restore();
    };
    const scrim = (x, from, k = 0.8) => { const g = from === 'left' ? x.createLinearGradient(0, 0, W * 0.72, 0) : from === 'top' ? x.createLinearGradient(0, 0, 0, H * 0.34) : x.createLinearGradient(0, H, 0, H * 0.34); g.addColorStop(0, `rgba(${K.dark},${k})`); g.addColorStop(1, `rgba(${K.dark},0)`); x.fillStyle = g; x.fillRect(0, 0, W, H); };
    const dim = (x, k) => { x.fillStyle = `rgba(${K.dark},${k})`; x.fillRect(0, 0, W, H); };
    // the word between two teams
    const versus = (x, cx, cy, s, a = 1, word = 'vs') => { if (a <= 0) return; x.save(); x.globalAlpha *= a; x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 30; if (pro) slant(x, cx - s * 0.62, cy - s / 2, s * 1.24, s); else { x.beginPath(); x.arc(cx, cy, s * 0.56, 0, 7); } x.fillStyle = metal(x, cy - s / 2, s); x.fill(); x.shadowBlur = 0; text(x, pro ? word.toUpperCase() : word, cx - (pro ? s * 0.03 : 0), cy + s * 0.04, s * 0.5, { al: 'center', base: 'middle', flat: true, c: K.ink }); x.restore(); };
    // a team's slab across the picture, to a slanted edge
    const slab = (x, id, X0, X1, Y, h, right) => { const c = raw(id), k = pro ? h * 0.21 : 0, g = x.createLinearGradient(X0, 0, X1, 0), hi = mix(c, '#04070d', 0.26), lo = mix(c, '#04070d', 0.62); g.addColorStop(right ? 1 : 0, lo); g.addColorStop(right ? 0 : 1, hi); x.save(); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 40; x.beginPath(); if (pro) { x.moveTo(X0 + (right ? k : 0), Y); x.lineTo(X1 + (right ? 0 : k), Y); x.lineTo(X1, Y + h); x.lineTo(X0, Y + h); x.closePath(); } else x.roundRect(X0, Y, X1 - X0, h, 40); x.fillStyle = g; x.fill(); x.shadowBlur = 0; x.clip(); x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(X0 - 60, Y, X1 - X0 + 160, h / 2); x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(X0 - 60, Y, X1 - X0 + 160, 3); x.restore(); };
    // the slanted tag that names a chapter, top left, with the league and week beside it
    function tag(x, label, ms) {
      const u = out((ms - 120) / 520); if (u <= 0) return; label = pro ? label.toUpperCase() : label; const side = S.sub || 'Week ' + S.o.week, lg = String(S.o.name).replace(/ League$/i, '');
      x.save(); x.font = font('head', 54); const w = x.measureText(label).width + 84; x.font = font('body', 34); const s2 = `${lg}  ·  ${side}`, w2 = x.measureText(s2).width + 84; x.beginPath(); x.rect(0, 0, 70 + (w + w2 + 60) * u, 200); x.clip();
      if (pro) { slant(x, 70 + w - 20, 58, w2, 78); x.fillStyle = K.plate; x.fill(); } slant(x, 70, 58, w, 78); x.fillStyle = metal(x, 58, 78); x.fill(); text(x, label, 70 + 38, 99, 54, { base: 'middle', c: K.ink, flat: true }); text(x, s2, 70 + w + (pro ? 26 : 26), 99, 34, { f: 'body', base: 'middle' }); x.restore();
    }
    return { K, pro, N, C, Ct, raw, font, text, rise, logo, face, panel, scrim, dim, tag, metal, slant, versus, slab, mix, own };
  }

  // ================================================================ the film
  // A scene: dur (ms), set(stage) puts the stadium and the camera where it wants them, draw(x, ms) goes on top of the picture.
  // dur: everything's in by about 2 seconds, and then there's time to read all of it (the wipes hide half a second at each end).
  // wipe: how it arrives (a wipe hides the change of stadium; without one it's a straight cut). cue: a sting. at: [[ms, fn]].
  function scenes(S) {
    const Q = kit(S), { K, pro, N, C, Ct, raw, text, rise, logo, face, panel, scrim, dim, tag, metal, versus, slab, own } = Q, o = S.o, list = [], add = (s) => list.push(Object.assign({ wipe: true, line: '' }, s));
    const g = S.gotw, gw = S.winner(g), wk = `Week ${o.week}`, roundName = S.round ? S.round.name : '', up = (s) => (pro ? s.toUpperCase() : s), T = (id) => ({ id: `${S.L.id}:${id}`, name: N(id), design: window.DeskLooks ? DeskLooks.design(id) : '', color: own(id), alt: (S.teams[id] || {}).alt, logo: (S.teams[id] || {}).logoUrl || '', cut: (S.teams[id] || {}).cut || (S.teams[id] || {}).logoUrl || '' });
    const at = (m, q = {}) => ({ home: T(m.home), away: T(m.away), wp: m.tie ? 50 : S.winner(m) === m.home ? 88 : 12, hs: m.hs, as: m.as, final: !m.half, title: m.title ? 'Championship' : '', ...q });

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
    const HK = 2300, hk = hooks.slice(0, 3);
    add({ dur: HK * hk.length, wipe: false, cue: 'cut', line: `${wk}, in ${hk.length} numbers.`, set: (st) => st.go(at(g), 'crowd', { quiet: 0.62, energy: 0.7 }), at: hk.slice(1).map((_, i) => [HK * (i + 1), (st) => { st.shot(i % 2 ? 'field' : 'crowdN'); st.cue('tick'); }]),
      draw(x, ms) { dim(x, 0.72); const i = Math.min(hk.length - 1, Math.floor(ms / HK)), t = ms - i * HK, [big, a, b, id] = hk[i], e = 1 - inOut((t - (HK - 220)) / 220) * (i < hk.length - 1 ? 1 : 0);
        x.save(); x.globalAlpha = e; const dr = t * 0.012; x.fillStyle = C(id); x.fillRect(150, 372, 12 , 400 * out(t / 420)); rise(x, big, 210 + dr, 610, 370, t / 420, { max: 1240, metal: 1 }); rise(x, up(a), 214 + dr, 708, 78, (t - 130) / 420, { c: Ct(id), max: 1500 }); rise(x, b, 216 + dr, 772, 40, (t - 240) / 420, { f: 'body', max: 1500 }); logo(x, id, 1560 - dr, 560, 270, out((t - 160) / 420)); x.restore(); } });

    // ---- 2. The title, over the building from the air
    add({ dur: 3900, wipe: false, cue: 'open', line: pro ? `${o.name}, ${wk}: the recap.` : `${wk} of the ${o.name}. Here’s how it went!`, set: (st) => st.go(at(g), 'filmHigh', { quiet: 0, energy: 0.6 }),
      draw(x, ms) { scrim(x, 'bottom', 0.95); const u = out((ms - 200) / 700), z = 1.06 - 0.06 * out(ms / 2600), lab = up(S.champion ? 'The championship' : roundName || 'The recap'); // (low, so the building has the rest of the picture)
        x.save(); x.translate(W / 2, 850); x.scale(z, z); rise(x, up(wk), 0, 0, 290, (ms - 200) / 650, { al: 'center', metal: 1 }); x.restore();
        const g2 = x.createLinearGradient(W / 2 - 420, 0, W / 2 + 420, 0); g2.addColorStop(0, K.a); g2.addColorStop(1, K.b); x.fillStyle = g2; x.fillRect(W / 2 - 420 * u, 884, 840 * u, 9); rise(x, lab, W / 2, 970, 76, (ms - 550) / 600, { al: 'center', max: 1500 }); text(x, `${o.name}  ·  ${o.year}`, W / 2, 1026, 32, { f: 'body', al: 'center', a: out((ms - 800) / 600) }); } });

    // ---- 3. The games, each in its own stadium, from the least on the line to the most
    const chapter = g.title ? 'The championship' : g.playoff ? roundName : pro ? 'Game of the week' : 'The big one', byStake = S.finals.slice().sort((a, b) => a.stake.v - b.stake.v), extra = S.br ? byStake.filter((m) => !m.playoff && m !== g && !(S.top[0] && [m.home, m.away].includes(S.top[0].team))) : [], feature = byStake.filter((m) => m !== g && !extra.includes(m));
    const sit = S.swap && (S.swap.flips || S.swap.lost) ? S.swap : null, badge = (m) => { const w = S.winner(m), sp = S.sup; return [sp.high && sp.high.m === m && [`Highest score of the week`, sp.high.id], sp.blowout === m && S.margin(m) > 20 && [pro ? 'Biggest win of the week' : 'Biggest beatdown', w], sp.closest === m && S.margin(m) < 12 && !m.tie && ['Closest game of the week', w]].filter(Boolean)[0] || null; };
    // (the rest of a playoff week, all together: they're over in one screen)
    if (extra.length) add({ dur: 3000 + extra.length * 650, cue: 'card', line: pro ? 'Elsewhere this week.' : 'And everybody else!', set: (st) => st.go(at(extra[0]), 'high', { quiet: 0.75, energy: 0.35 }),
      draw(x, ms) { dim(x, 0.84); tag(x, pro ? 'Elsewhere this week' : 'Everybody else', ms); const cols = extra.length > 3 ? 2 : 1, rows = Math.ceil(extra.length / cols), cw = cols === 2 ? 866 : 1300, ch = Math.min(200, (850 - 24 * (rows - 1)) / rows), top = 176 + (850 - rows * ch - 24 * (rows - 1)) / 2;
        extra.forEach((m, i) => { const u = out((ms - 240 - i * 120) / 440); if (u <= 0) return; const c = i % cols, X = cols === 2 && i === extra.length - 1 && !c ? (W - cw) / 2 : (W - cols * cw - (cols - 1) * 48) / 2 + c * (cw + 48), Y = top + Math.floor(i / cols) * (ch + 24), win = S.winner(m), los = S.loser(m); x.save(); x.globalAlpha = u; x.translate(0, (1 - u) * 46); panel(x, X, Y, cw, ch, { tint: m.tie ? '#5a6478' : raw(win), k: 0.75, reach: 0.8 });
          [[win, Math.max(m.hs, m.as), 0.3], [los, Math.min(m.hs, m.as), 0.71]].forEach(([id, sc, f], k) => { const y = Y + ch * f, a = k && !m.half && !m.tie ? 0.62 : 1; logo(x, id, X + 74, y, ch * 0.17, a); text(x, N(id), X + 136, y, ch * 0.27, { base: 'middle', max: cw - 380, a }); text(x, pts(m, sc), X + cw - 34, y, ch * (k ? 0.29 : 0.34), { al: 'right', base: 'middle', a }); }); x.restore(); }); } });
    // one game: the line it took, who did it, the score, and what it meant. (big: the game of the week, after its own chart)
    const VIEW = ['fin', 'upper', 'filmBowl', 'crowdN'], pill = (x, X, Y, s, id, u, al = 'left', gone) => { if (u <= 0 || !s) return 0; x.save(); x.globalAlpha *= u; x.font = Q.font('head', 40); const lab = up(s), w = x.measureText(lab).width + 92, X0 = al === 'right' ? X - w : X; x.translate(0, (1 - u) * 26); panel(x, X0, Y, w, 62, { c: gone ? 'rgba(20,24,34,.9)' : 'rgba(5,10,22,.9)', tint: gone ? null : raw(id), k: 0.95, reach: 1, r: pro ? 6 : 31 }); x.fillStyle = gone ? 'rgba(255,255,255,.5)' : '#fff'; x.beginPath(); const cx = X0 + 36, cy = Y + 31; if (gone) { x.moveTo(cx - 11, cy - 7); x.lineTo(cx + 11, cy - 7); x.lineTo(cx, cy + 10); } else { x.moveTo(cx - 11, cy + 8); x.lineTo(cx + 11, cy + 8); x.lineTo(cx, cy - 10); } x.fill(); text(x, lab, X0 + 62, Y + 33, 40, { base: 'middle', a: gone ? 0.8 : 1 }); x.restore(); return w; };
    function moment(m, k, big) {
      const w = S.winner(m), l = S.loser(m), side = w === m.home ? 1 : 0, p = S.starOf.get(m.id), best = S.top[0] && p && p.id === S.top[0].id, bench = sit && sit.m === m && !best ? sit : null, b = badge(m), st0 = m.stake, note = st0.win || (b && b[1] === w ? b[0] : ''), note2 = st0.lose || (b && b[1] === l ? b[0] : ''), own = m.line.map((q) => (side ? q.v : 100 - q.v)), dur = big ? (m.half || m.tie ? 8600 : 10600) : best ? 8200 : bench ? 7800 : st0.v >= 150 ? 7400 : st0.v >= 60 ? 6400 : 5400;
      const tale = m.tie ? 'Half a win apiece' : m.through ? 'All level. The better seed goes through.' : m.half ? 'The rest is next week.' : m.pick <= 40 ? `${pct(m.pick)} to win at kickoff` : m.low <= 35 ? `Down to ${pct(m.low)} on ${clock(m.lowAt.ts)}` : m.flips > 1 ? `The favorite changed ${m.flips} times` : `By ${gap(m)}`, verb2 = m.tie ? 'level with' : m.half ? 'lead' : m.through ? 'level with' : 'beat';
      const say = m.tie ? `${N(m.home)} and ${N(m.away)} finish level, ${fmt(m.hs)} each.` : m.half ? `${N(w)} lead ${N(l)} by ${gap(m)} at the half.` : m.through ? `${N(w)} go through as the better seed, level at ${fmt(m.hs)}.` : `${N(w)} beat ${N(l)}, ${pts(m, Math.max(m.hs, m.as))} to ${pts(m, Math.min(m.hs, m.as))}${st0.win && !m.title ? `. ${st0.win}` : ''}.${best ? ` ${p.n} had ${fmt(p.pts)}, the most of anybody.` : bench && bench.flips ? ` ${N(l)} had the points to win it on the bench.` : ''}`;
      const view = best ? (m.home === p.team ? 'tdL' : 'tdR') : big ? (side ? 'finL' : 'finR') : VIEW[k % VIEW.length] === 'fin' ? (side ? 'finL' : 'finR') : VIEW[k % VIEW.length], loud = big || m.playoff;
      add({ dur, wipe: !big, cue: big ? (m.half || m.tie ? 'lead' : 'final') : best ? 'td' : m.pick <= 40 || m.low <= 25 ? 'upset' : 'card', line: say, at: big && !m.half && !m.tie ? [[3400, (st) => st.shot('worksIn')]] : null,
        set: async (st) => { if (big) { st.quiet(0); st.score(at(m)); st.shot(view); } else await st.go(at(m), view, { quiet: best ? 0 : 0.18, energy: loud ? 0.85 : 0.6 }); if (best) await st.celebrate(T(p.team), m.home === p.team ? 1 : 0); else if (loud && !m.half && !m.tie) st.finale(T(w), side); },
        draw(x, ms) {
          scrim(x, 'bottom', 0.95); scrim(x, 'top', 0.72); tag(x, big ? (m.half ? 'At the half' : m.tie ? (pro ? 'Final' : 'It’s a tie!') : 'Final') : best ? 'Player of the week' : m.playoff ? roundName : m.pick <= 40 ? (pro ? 'Upset' : 'Upset!') : m.low <= 25 ? 'Comeback' : 'Final', ms);
          // the score, along the bottom
          const u = out((ms - 220) / 560), hi = Math.max(m.hs, m.as), lo = Math.min(m.hs, m.as); x.save(); x.globalAlpha = u; x.translate(0, (1 - u) * 60); x.font = Q.font('head', 112); const w2 = x.measureText(pts(m, lo)).width, ex = W - 90 - w2 - 66; slab(x, l, ex + 20, pro ? W + 60 : W - 40, 690, 206, true); slab(x, w, pro ? -60 : 40, ex, 690, 206); if (pro) { x.fillStyle = '#e8edf4'; x.beginPath(); x.moveTo(ex + 43, 690); x.lineTo(ex + 53, 690); x.lineTo(ex + 10, 896); x.lineTo(ex, 896); x.fill(); } logo(x, w, 212, 790, 142); text(x, pts(m, lo), W - 90, 838, 112, { al: 'right', a: m.half || m.tie ? 1 : 0.78 }); x.font = Q.font('head', 172); const room = ex - 10 - x.measureText(pts(m, hi)).width - 36 - 388; text(x, up(N(w)), 388, 794, 100, { max: room }); text(x, `${verb2} ${N(l)}`, 392, 856, 42, { f: 'body', max: room }); text(x, pts(m, hi * out((ms - 260) / 900)), ex - 6, 854, 172, { al: 'right' }); x.restore();
          // what it meant
          const u2 = out((ms - 1250) / 420), a = pill(x, 388, 924, note, w, u2); if (note2) pill(x, W - 90, 924, note2, l, out((ms - 1550) / 420), 'right', !!st0.lose); if (!note || a < 620) text(x, tale, note ? 388 + a + 34 : 392, 968, 34, { f: 'body', a: u2, c: Ct(w), max: note2 ? 520 : 900 });
          // the line it took to get there
          const cu = out((ms - 420) / 480); if (!big && own.length > 2 && cu > 0) { const X = W - 90 - 720, Y = 190, cw = 720, ch = 236, f = inOut((ms - 600) / (dur * 0.42)), n = Math.max(1, Math.floor(f * (own.length - 1))); x.save(); x.globalAlpha = cu; panel(x, X, Y, cw, ch, { c: 'rgba(5,10,22,.74)' }); text(x, `${N(w)} to win`, X + 26, Y + 40, 26, { f: 'body', max: 470, c: 'rgba(255,255,255,.85)' }); text(x, pct(own[n]), X + cw - 26, Y + 48, 46, { al: 'right', c: Ct(w) }); const gx = (i) => X + 26 + i / (own.length - 1) * (cw - 52), gy = (v) => Y + 66 + (1 - v / 100) * (ch - 88);
            x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 2; x.setLineDash([6, 8]); x.beginPath(); x.moveTo(X + 26, gy(50)); x.lineTo(X + cw - 26, gy(50)); x.stroke(); x.setLineDash([]); x.beginPath(); for (let i = 0; i <= n; i++) x[i ? 'lineTo' : 'moveTo'](gx(i), gy(own[i])); x.strokeStyle = C(w); x.lineWidth = 6; x.lineJoin = 'round'; x.stroke(); x.lineTo(gx(n), gy(0)); x.lineTo(gx(0), gy(0)); x.closePath(); const fg = x.createLinearGradient(0, Y, 0, Y + ch); fg.addColorStop(0, rgba(raw(w), 0.5)); fg.addColorStop(1, rgba(raw(w), 0.03)); x.fillStyle = fg; x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(gx(n), gy(own[n]), 8, 0, 7); x.fill(); x.restore(); }
          // and who did it: the player of the week as large as life, the winners' best, or the one the losers left on the bench
          if (best) { const v = out((ms - 700) / 620), s = p.st || {}, bits = [[s.passYds, 'pass yds'], [s.passTd, 'pass TD'], [s.rushYds, 'rush yds'], [s.rushTd, 'rush TD'], [s.rec, 'catches'], [s.recYds, 'rec yds'], [s.recTd, 'rec TD']].filter(([q]) => Number(q) > 0).slice(0, 3); x.save(); x.globalAlpha = v; x.translate((1 - v) * -110, 0); panel(x, 90, 190, 900, 330, { tint: raw(p.team), k: 0.85, reach: 0.9 }); x.save(); x.beginPath(); x.rect(90, 150, 900, 370); x.clip(); face(x, p, 66, 520, 470, 1); x.restore(); text(x, p.n, 520, 278, 62, { max: 440 }); text(x, `${p.pos}, ${p.tm || ''}  ·  ${N(p.team)}`, 522, 318, 26, { f: 'body', max: 440, c: 'rgba(255,255,255,.88)' }); text(x, fmt(p.pts * out((ms - 900) / 1200)), 516, 442, 134); let X = 522; bits.forEach(([q, k2], i) => { const z = out((ms - 1700 - i * 160) / 400); if (z > 0) { x.save(); x.globalAlpha *= z; const a2 = text(x, q, X, 492, 38), b2 = text(x, k2, X + a2 + 8, 492, 22, { f: 'body' }); x.restore(); X += a2 + b2 + 30; } }); x.restore(); }
          else if (bench) { const v = out((ms - 1900) / 560), q = bench, cell = (y, pl, lab, X, a2) => { x.save(); x.beginPath(); x.rect(X, 190, 450, 300); x.clip(); x.globalAlpha *= a2; face(x, pl, X - 34, 490, 330, 1); x.restore(); text(x, lab, X + 430, 232, 24, { f: 'body', al: 'right', c: 'rgba(255,255,255,.85)' }); text(x, lastName(pl.n), X + 430, 392, 40, { al: 'right', max: 210 }); text(x, fmt(pl.pts), X + 430, 468, 78, { al: 'right' }); }; if (v > 0) { x.save(); x.globalAlpha = v; x.translate((1 - v) * -110, 0); panel(x, 90, 190, 450, 300, { c: 'rgba(5,10,22,.84)' }); panel(x, 556, 190, 450, 300, { tint: '#1f9d58', k: 0.6 }); cell(0, q.started, 'Started', 90, 0.8); cell(0, q.sat, 'On the bench', 556, 1); text(x, q.flips ? `${N(q.team)} had it on the bench` : `${N(q.team)} left ${fmt(q.gain)} on the bench`, 94, 532, 34, { max: 900 }); x.restore(); } }
          else if (p) { const v = out((ms - 900) / 520); x.save(); x.globalAlpha = v; x.translate((1 - v) * -90, 0); panel(x, 90, 190, 640, 236, { tint: raw(p.team), k: 0.8, reach: 0.9 }); x.save(); x.beginPath(); x.rect(90, 160, 640, 266); x.clip(); face(x, p, 74, 426, 320, 1); x.restore(); text(x, p.n, 400, 268, 46, { max: 310 }); text(x, `${p.pos}, ${p.tm || ''}`, 402, 302, 24, { f: 'body', c: 'rgba(255,255,255,.88)' }); text(x, fmt(p.pts * out((ms - 1000) / 900)), 398, 398, 92); x.restore(); }
        } });
    }
    feature.forEach((m, k) => moment(m, k));
    // ---- 4. The one with the most on it, last: how it went, then how it ended
    const ln = g.line, vals = ln.map((p) => p.v), CH = 9200, D0 = 450, D1 = 6700, prog = (ms) => { const u = clamp((ms - D0) / (D1 - D0)); return lerp(u, inOut(u), 0.5); };
    const when = (f) => { let a = D0, b = D1; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (prog(c) < f) a = c; else b = c; } return a; }, turns = g.turns.map((q) => ({ ...q, ms: when(q.i / (ln.length - 1)) }));
    add({ dur: CH, cue: 'replay', line: turns.length ? `${N(g.home)} and ${N(g.away)}, and how it happened. ${turns.filter((q) => q.who).slice(0, 2).map((q) => `${q.who} for ${N(q.team)}`).join(', then ') || 'Watch the line move'}.` : `${N(g.home)} and ${N(g.away)}.`, set: (st) => st.go(at(g, { hs: null, as: null, wp: g.pre, final: false }), 'crowd', { quiet: 0.92, energy: 0.6 }), at: turns.map((q) => [q.ms, (st) => st.cue('tick')]),
      draw(x, ms) { dim(x, 0.84); tag(x, chapter, ms); const p = prog(ms), at2 = p * (ln.length - 1), i0 = Math.floor(at2), pt = ln[i0], B = { x: 96, y: 330, w: W - 192, h: 520 }, v = lerp(ln[i0].v, ln[Math.min(ln.length - 1, i0 + 1)].v, at2 - i0), a0 = out((ms - 100) / 500);
        x.save(); x.globalAlpha = a0; [[g.home, pt.hs, v, 1], [g.away, pt.as, 100 - v, -1]].forEach(([id, sc, w, d]) => { const X = d > 0 ? 96 : W - 96, al = d > 0 ? 'left' : 'right'; logo(x, id, X + d * 54, 238, 54); text(x, N(id), X + d * 128, 224, 48, { al, max: 520 }); text(x, `${pct(w)} to win`, X + d * 128, 272, 32, { f: 'body', al, c: Ct(id) }); text(x, fmt(sc), W / 2 - d * 52, 270, 104, { al: d > 0 ? 'right' : 'left' }); }); text(x, '–', W / 2, 256, 70, { al: 'center', c: 'rgba(255,255,255,.7)' }); if (ln.length > 2) text(x, clock(pt.ts), W / 2, 316, 26, { f: 'body', al: 'center', c: 'rgba(255,255,255,.85)' });
        panel(x, B.x - 18, B.y - 2, B.w + 36, B.h + 16, { c: 'rgba(5,10,22,.72)' }); WPChart.draw(x, B, vals, C(g.home), C(g.away), { dark: true, lineWidth: 7, font: 26, progress: p }); x.restore();
        const L0 = B.x + Math.round(26 * 2.6), R0 = B.x + B.w - 10, cw = (W - 192 - 48) / 3; turns.forEach((q, k) => { const u = out((ms - q.ms) / 420); if (u <= 0) return; const px = L0 + q.i / (ln.length - 1) * (R0 - L0), py = B.y + 8 + (1 - ln[q.i].v / 100) * (B.h - 16), X = 96 + (W - 192 - turns.length * cw - (turns.length - 1) * 24) / 2 + k * (cw + 24), Y = 884;
          x.save(); x.globalAlpha = u; x.strokeStyle = '#fff'; x.lineWidth = 4; x.fillStyle = raw(q.team); x.beginPath(); x.arc(px, py, 13, 0, 7); x.fill(); x.stroke(); { const r = clamp((ms - q.ms) / 900); x.globalAlpha = u * (1 - r) * 0.8; x.beginPath(); x.arc(px, py, 13 + r * 46, 0, 7); x.stroke(); x.globalAlpha = u; } x.setLineDash([5, 9]); x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,.5)'; x.beginPath(); x.moveTo(px, py + 16); x.lineTo(px, B.y + B.h + 8); x.stroke(); x.setLineDash([]);
          x.translate(0, (1 - u) * 34); panel(x, X, Y, cw, 122, { tint: raw(q.team), k: 0.75 }); logo(x, q.team, X + cw - 62, Y + 61, 40); const n = text(x, `+${Math.round(q.d)}%`, X + 26, Y + 62, 66, { base: 'middle' }), tx = X + 50 + n; text(x, q.who || N(q.team), tx, Y + 56, 40, { max: cw - n - 170 }); text(x, q.who ? `${q.what}  ·  ${clock(q.ts)}` : `${fmt(q.hs)}–${fmt(q.as)}  ·  ${clock(q.ts)}`, tx, Y + 92, 24, { f: 'body', max: cw - n - 170, c: 'rgba(255,255,255,.88)' }); x.restore(); }); } });
    moment(g, 0, true);

    // (where the show goes next: the building the next big one is in)
    const nextAt = (st, shot, q) => { const G = S.next && S.next.games[0]; if (!G) return st.go(at(g), shot, { quiet: q, energy: 0.35 }); return st.go({ home: T(G[0]), away: T(G[1]), wp: 50, hs: null, as: null, final: false, title: S.next.title ? 'Championship' : '', week: o.week }, shot, { quiet: q, energy: 0.35 }); };
    // ---- 9. The table, sliding from last week's order into this week's; in the playoffs, the bracket
    if (!S.br) { const st = S.standings, n = st.length, cut = S.L.playoffSpots, h = Math.min(72, 830 / n), Y = 176 + (850 - n * h) / 2, slide = (ms, i) => inOut((ms - 2300 - i * 60) / 1300), mover = by(st, (r) => r.was - r.rank);
      add({ dur: 8600, cue: 'dev', line: mover && mover.was > mover.rank ? `${N(mover.id)} are up ${mover.was - mover.rank === 1 ? 'a spot' : mover.was - mover.rank + ' spots'} to number ${mover.rank}.` : `The standings after ${wk.toLowerCase()}.`, set: (sg) => { const a = S.standings[0], m = S.finals.find((q) => q !== g && [q.home, q.away].includes(a.id)) || feature[0] || g; return sg.go(at(m), 'high', { quiet: 0.85, energy: 0.3 }); }, at: [[2300, (sg) => sg.cue('replay')]],
        draw(x, ms) { dim(x, 0.84); tag(x, pro ? 'Standings' : 'The standings', ms); const X = 230, w = W - 460; if (cut < n) { const a = out((ms - 900) / 500); x.save(); x.globalAlpha = a; x.fillStyle = K.g; x.fillRect(X - 40, Y + cut * h - 2, w + 80, 4); x.restore(); }
          st.slice().sort((a, b) => Math.abs(a.was - a.rank) - Math.abs(b.was - b.rank)).forEach((r) => { const u = out((ms - 260 - (r.was - 1) * 55) / 420); if (u <= 0) return; const k = slide(ms, r.rank - 1), pos = lerp(r.was - 1, r.rank - 1, k), y = Y + pos * h, mv = r.was - r.rank, live = k > 0 && k < 1 && mv; x.save(); x.globalAlpha = u; panel(x, X, y + 3, w, h - 6, { tint: raw(r.id), a: r.rank > cut && !live ? 0.72 : 1 }); const cy = y + h / 2 + 1, z = h * 0.6; text(x, Math.round(pos + 1), X + 62, cy, z, { al: 'center', base: 'middle' }); logo(x, r.id, X + 146, cy, h * 0.5); text(x, N(r.id), X + 204, cy, z, { base: 'middle', max: 700 }); const pw = k > 0.5; text(x, pw ? `${r.w}-${r.l}${r.t ? '-' + r.t : ''}` : `${r.prevW}-${r.prevL}${r.prevT ? '-' + r.prevT : ''}`, X + 1050, cy, z, { al: 'center', base: 'middle' }); text(x, `${Math.round(pw ? r.pf : r.prevPf).toLocaleString('en-US')} pts`, X + 1270, cy, h * 0.38, { f: 'body', al: 'center', base: 'middle', c: 'rgba(255,255,255,.85)' });
            if (k > 0.8 && mv) { const a = clamp((k - 0.8) * 5), c = mv > 0 ? '#35d07f' : '#ff6b74', cx = X + 1384; x.globalAlpha = u * a; x.fillStyle = c; x.beginPath(); if (mv > 0) { x.moveTo(cx - 12, cy + 9); x.lineTo(cx + 12, cy + 9); x.lineTo(cx, cy - 11); } else { x.moveTo(cx - 12, cy - 9); x.lineTo(cx + 12, cy - 9); x.lineTo(cx, cy + 11); } x.fill(); text(x, Math.abs(mv), cx + 22, cy, z * 0.85, { base: 'middle', c }); } x.restore(); }); if (cut < n) text(x, 'Playoff line', X + w + 20 - 24, Y + cut * h - 8, 20, { f: 'body', al: 'right', c: K.g, a: out((ms - 900) / 500) * (1 - inOut((ms - 2200) / 300)) + inOut((ms - 4300) / 400) * 0 }); } }); }
    else { const R = S.br.rounds, cw = R.length < 3 ? 720 : 500, gapX = (W - 192 - R.length * cw) / Math.max(1, R.length - 1), seed = S.br.seedOf, bh = 168, YY = (ri, k, n) => 210 + 760 * (k + 0.5) / n, won = S.round ? S.round.games.filter((q) => q.winner && !q.bye).map((q) => q.winner) : [];
      add({ dur: 7600, cue: 'dev', line: S.champion ? 'The road to the title.' : won.length ? `Moving on: ${won.map(N).join(' and ')}.` : 'The bracket.', set: (sg) => (S.champion ? sg.go(at(g), 'high', { quiet: 0.85, energy: 0.35 }) : nextAt(sg, 'high', 0.85)),
        draw(x, ms) { dim(x, 0.84); tag(x, S.champion ? 'The road to the title' : pro ? 'The bracket' : 'Who’s still in it', ms); R.forEach((rd, ri) => { const X = 96 + ri * (cw + gapX), n = rd.games.length, u0 = out((ms - 300 - ri * 420) / 520); if (u0 <= 0) return; text(x, up(rd.name), X + cw / 2, 206, 36, { f: 'body', al: 'center', a: u0, c: rd === S.round ? '#fff' : 'rgba(255,255,255,.75)' });
            rd.games.forEach((q, k) => { const cy = YY(ri, k, n) + 20, now = rd === S.round, u = out((ms - 300 - ri * 420 - k * 90) / 480); if (u <= 0) return; if (ri < R.length - 1) { const X2 = 96 + (ri + 1) * (cw + gapX), y2 = YY(ri + 1, k >> 1, R[ri + 1].games.length) + 20, mx = X + cw + gapX / 2; x.save(); x.globalAlpha = u * 0.7; x.strokeStyle = q.winner ? C(q.winner) : 'rgba(200,215,240,.4)'; x.lineWidth = q.winner ? 5 : 2; x.beginPath(); x.moveTo(X + cw, cy); x.lineTo(mx, cy); x.lineTo(mx, y2); x.lineTo(X2, y2); x.stroke(); x.restore(); }
              x.save(); x.globalAlpha = u * (now || !q.done || S.champion ? 1 : 0.8); const h = q.bye ? 88 : bh; panel(x, X, cy - h / 2, cw, h, { tint: q.winner ? raw(q.winner) : null, k: 0.6, c: 'rgba(5,10,22,.86)' }); if (now) { x.strokeStyle = K.g; x.lineWidth = 3; x.beginPath(); x.roundRect(X, cy - h / 2, cw, h, pro ? 0 : 24); x.stroke(); }
              (q.bye ? [[q.a, null]] : [[q.a, q.sa], [q.b, q.sb]]).forEach(([id, sc], j) => { const y = q.bye ? cy : cy - bh / 4 + j * bh / 2; if (!id) { text(x, 'To be decided', X + 30, y, 30, { f: 'body', base: 'middle', c: 'rgba(255,255,255,.6)' }); return; } const out2 = q.winner && q.winner !== id && !q.bye, a = out2 ? 0.5 : 1; logo(x, id, X + 48, y, 30, a); const s = text(x, seed.get(id) || '', X + 94, y, 28, { f: 'body', base: 'middle', a, c: 'rgba(255,255,255,.8)' }); text(x, N(id), X + 128, y, 42, { base: 'middle', max: cw - (pro ? 260 : 285), a }); text(x, q.bye ? 'Bye' : sc != null ? fmt(sc) : '', X + cw - 24, y, q.bye ? 28 : 46, { f: q.bye ? 'body' : 'head', al: 'right', base: 'middle', a }); }); x.restore(); }); }); } }); }

    // ---- 10. A champion, or what's next
    if (S.champion) { const c = S.champion, side = S.gotw.home === c ? 1 : 0, ps = S.started.filter((p) => p.team === c).slice(0, 5);
      add({ dur: 15500, cue: 'champion', line: `${N(c)} are your ${o.year} champions!`, set: async (st) => { await st.go(at(g, { title: 'Championship' }), 'trophy', { quiet: 0, energy: 1 }); st.finale(T(c), side); }, at: [[4600, (st) => { st.shot(side ? 'finL' : 'finR'); st.hype(T(c), side); }], [8000, (st) => st.shot('works')]],
        draw(x, ms) { scrim(x, 'bottom', 0.94); const u = out((ms - 700) / 900); x.save(); x.globalAlpha = u; text(x, up(`${o.year} champions`), W / 2, 756, 62, { al: 'center', c: '#ffd76a' }); x.restore(); rise(x, up(N(c)), W / 2, 896, 166, (ms - 900) / 800, { al: 'center', max: 1760, metal: 'gold' }); logo(x, c, W / 2, 330, 190 * (0.9 + 0.1 * out(ms / 3000)), out((ms - 5300) / 500) * (1 - out((ms - 7700) / 500))); ps.forEach((p, i) => { const q = out((ms - 2300 - i * 180) / 480); if (q > 0) { const X = W / 2 + (i - (ps.length - 1) / 2) * 340; text(x, `${lastName(p.n)}  ${fmt(p.pts)}`, X, 972 + (1 - q) * 30, 34, { f: 'body', al: 'center', a: q }); } }); } }); }
    else if (S.next) { const G = S.next.games.slice(0, 6), one = G.length === 1;
      add({ dur: one ? 5200 : 2800 + G.length * 750, wipe: !S.br, cue: 'lead', line: S.next.title ? `Next, for the championship: ${N(G[0][0])} and ${N(G[0][1])}.` : `${S.next.name}: ${G.slice(0, 2).map(([a, b]) => `${N(a)} against ${N(b)}`).join(', ')}.`, set: async (st) => { if (!S.br) await nextAt(st, 'crowdN', 0.9); else { st.shot(one ? 'bowl' : 'crowdN'); st.quiet(one ? 0.5 : 0.9); } },
        draw(x, ms) { dim(x, 0.84); tag(x, S.next.title ? (pro ? 'For the championship' : 'It’s for all of it') : S.br || S.next.name === 'The playoffs' ? `Up next: ${S.next.name}` : 'Up next', ms); if (one) { const [a, b] = G[0]; [[a, 1], [b, -1]].forEach(([id, d], i) => { const u = out((ms - 300 - i * 180) / 620), cx = W / 2 - d * 480; x.save(); x.globalAlpha = u; x.translate(-d * (1 - u) * 200, 0); panel(x, cx - 400, 210, 800, 660, { tint: raw(id), right: d < 0 }); logo(x, id, cx, 480, 220); text(x, up(N(id)), cx, 806, 84, { al: 'center', max: 740 }); x.restore(); }); versus(x, W / 2, 540, 170, out((ms - 700) / 500)); text(x, S.next.name, W / 2, 960, 46, { f: 'body', al: 'center', a: out((ms - 900) / 500) }); return; }
          const h = Math.min(150, 800 / G.length - 20), Y0 = 190 + (820 - G.length * (h + 20)) / 2; G.forEach(([a, b], i) => { const u = out((ms - 260 - i * 130) / 480); if (u <= 0) return; const Y = Y0 + i * (h + 20), X = 210, w = W - 420; x.save(); x.globalAlpha = u; x.translate((1 - u) * 80, 0); panel(x, X, Y, w, h, { tint: raw(a), k: 0.7, reach: 0.5 }); panel(x, X, Y, w, h, { c: 'rgba(0,0,0,0)', tint: raw(b), k: 0.7, reach: 0.5, right: true }); logo(x, a, X + 90, Y + h / 2, h * 0.52); text(x, N(a), X + 160, Y + h / 2, h * 0.4, { base: 'middle', max: 520 }); logo(x, b, X + w - 90, Y + h / 2, h * 0.52); text(x, N(b), X + w - 160, Y + h / 2, h * 0.4, { base: 'middle', al: 'right', max: 520 }); versus(x, W / 2, Y + h / 2, h * 0.62); x.restore(); }); } }); }

    // ---- 11. Out, over the roof
    const quiet = g.half || g.tie; add({ dur: quiet ? 3600 : 10400, cue: 'handoff', last: true, /* (long enough for the last of the fireworks: the picture only goes once they have) */ line: S.champion ? 'That’s the season.' : pro ? 'That’s the week.' : 'That’s the week, everybody!', set: async (st) => { await st.go(at(g), quiet ? 'orbit' : 'works', { quiet: 0, energy: 0.6 }); if (!quiet) st.finale(T(gw), gw === g.home ? 1 : 0); },
      draw(x, ms) { scrim(x, 'bottom', 0.95); rise(x, up(S.champion ? 'That’s the season' : 'That’s the week'), W / 2, 880, 190, (ms - 250) / 650, { al: 'center', max: 1700, metal: 1 }); const u = out((ms - 600) / 600), g2 = x.createLinearGradient(W / 2 - 380, 0, W / 2 + 380, 0); g2.addColorStop(0, K.a); g2.addColorStop(1, K.b); x.fillStyle = g2; x.fillRect(W / 2 - 380 * u, 914, 760 * u, 8); text(x, `${o.name}  ·  ${wk}  ·  ${fmt(S.sup.total)} points scored`, W / 2, 980, 36, { f: 'body', al: 'center', a: u }); dim(x, inOut((ms - (quiet ? 2800 : 9500)) / 860)); } });
    list.kit = Q; return list;
  }

  // ================================================================ the stage: the stadiums, or a drawn backdrop without them
  function stageOf(show, o = {}) {
    const D = window.DeskSet, K = LOOK[show.o.studio] || LOOK.pro; let shot = 'crowd', q = 0, pic = null, t = 0, tint = [K.bg[0], K.bg[0]], live = !!(D && D.on && D.on() && D.drive && !D.calm());
    // (the season it was, and the weather there was over that stadium at 1 on the week's Sunday, or in the snowiest hour of its games; ?wx=snow or ?season=fall to try one)
    const X = window.DeskWeather, ask = new URLSearchParams(location.search), sky = show.finals && !show.champion ? ['gold', 'day', 'dusk'][(show.o.week + (show.o.studio === 'casual' ? 1 : 0)) % 3] : K.sky, last = show.o.week || (show.L && show.L.week);
    const air = (m) => { const w = m.week || last, nm = m.home.design || m.home.name; return !X || !X.recall ? { wx: null } : { wx: ask.get('wx') ? X.of(nm) : X.week(nm, show.o.year, w), day: ask.get('season') ? null : X.dayOf(show.o.year, w) }; };
    const st = { get live() { return live; }, cues: [], dead: false,
      cue(n) { st.cues.push(n); },
      async go(m, name, x = {}) { tint = [m.home.color, (m.away || m.home).color]; shot = name; q = x.quiet || 0; if (!live || st.dead) return; if (D.advert) D.advert(null); D.emblems(false); D.tense(false); await D.game({ ...m, sky, am: false, ...air(m), warm: show.o.studio === 'casual', arrive: name, cut: true }); for (let i = 0, n = st.been ? 30 : 60; i < n && !st.dead; i++) { await new Promise((r) => setTimeout(r, 90)); if (!D.dressed || D.dressed()) break; } /* (the season's lights and the title dressing go up just after) */ st.been = true; if (st.dead) return; D.shot(name, { cut: true }); D.quiet(q); D.energy(x.energy == null ? 0.4 : x.energy); D.advance(0.5); },
      score(m) { if (live && !st.dead) D.game({ ...m, sky, am: false, ...air(m), warm: show.o.studio === 'casual' }); }, shot(n) { shot = n; if (live && !st.dead) D.shot(n, { cut: true }); }, quiet(k) { q = k; if (live && !st.dead) D.quiet(k); }, finale(tm, side) { if (live && !st.dead) D.finale(tm.color, side); }, hype(tm, side) { if (live && !st.dead) D.hype(tm.color, side, true); }, async celebrate(tm, side) { if (live && !st.dead) await D.celebrate(tm, side); },
      // the next picture: d seconds on
      draw(x, d, ms) { t += d; if (live && !D.on()) { live = false; pic = null; } if (live) { try { pic = D.advance(d, ms); } catch (e) { pic = null; } } if (pic && pic.width > 8) { const k = Math.max(W / pic.width, H / pic.height), w = pic.width * k, h = pic.height * k; x.drawImage(pic, (W - w) / 2, (H - h) / 2, w, h); return; }
        x.fillStyle = K.bg[1]; x.fillRect(0, 0, W, H); [[tint[0], 0.18 + 0.05 * Math.sin(t * 0.16), 0.2], [tint[1], 0.82 - 0.05 * Math.sin(t * 0.13), 0.3], [K.bg[0], 0.5, 1.1]].forEach(([c, X, Y]) => { const g = x.createRadialGradient(W * X, H * Y, 20, W * X, H * Y, 1050); g.addColorStop(0, rgba(c, 0.75)); g.addColorStop(1, rgba(c, 0)); x.fillStyle = g; x.fillRect(0, 0, W, H); });
        x.save(); x.globalAlpha = 0.06; x.strokeStyle = '#fff'; x.lineWidth = 2; for (let i = -4; i < 22; i++) { const X = ((i * 120 + t * 14) % (W + 480)) - 240; x.beginPath(); x.moveTo(X, 0); x.lineTo(X - 300, H); x.stroke(); } x.restore(); },
      start() { if (live) { D.drive(o.w ? { w: o.w, h: o.h } : {}); if (o.dress && D.festive) D.festive(show.holiday, { soon: true }); /* (that week's decorations, whatever today's are) */ } }, end() { if (st.dead) return; st.dead = true; if (live) { D.finale && D.quiet(0); D.drive(null); } } };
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
    async function enter(k) { i = k; t = 0; fired = 0; const s = S[k]; try { await Promise.race([s.set(st), new Promise((r) => setTimeout(r, h.limit || 12000))]); /* (whatever it's waiting for, the film goes on) */ } catch (e) { console.warn('recap scene', e); } if (s.cue) st.cue(s.cue); if (h.onScene) h.onScene(k, s); }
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
      const ms = last ? now - last : 33; let on = false; try { on = await r.step(Math.min(0.25, ms / 1000), last ? ms : 0); } catch (e) { console.warn('recap', e); } /* (if it can't go on it's over, and the show does: never a stopped picture) */ last = performance.now() - now > 200 ? 0 : now; if (stopped) return;
      for (const c of st.cues.splice(0)) if (o.onCue) o.onCue(c); if (o.onTime) o.onTime(r.at, show.duration); if (on) requestAnimationFrame(loop); else { end(); if (o.onEnd) o.onEnd(); }
    };
    requestAnimationFrame(loop); return { stop: end, pause(b) { paused = b == null ? !paused : !!b; return paused; }, get at() { return r.at; }, get live() { return st.live; } };
  }

  // ================================================================ the file
  const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('could not load ' + src)); document.head.appendChild(s); });
  // Every week's recap has a song of its own: a different carol each week of December (and never the same one in both leagues
  // that week), the holiday's own songs in theirs, and a turn through the studio's songs the rest of the year.
  // All of them are recordings of a real band (docs/songs): the live desk has its synths, and the recap has these.
  const TUNES = {
    christmas: { pro: ['sleigh-to-the-stadium', 'jingle-bells', 'deck-the-halls', 'god-rest-ye'], casual: ['god-rest-ye', 'deck-the-halls', 'jingle-bells', 'sleigh-to-the-stadium'] },
    thanksgiving: { pro: ['long-table'], casual: ['simple-gifts'] }, halloween: { pro: ['mountain-king'], casual: ['midnight-graveyard-shift'] },
    any: { pro: ['sunday-kickoff', 'front-page', 'two-minute-drill', 'gameday-parade', 'blue-chip', 'city-grid', 'under-the-lights', 'chess-match', 'long-road-home'],
      casual: ['good-company', 'long-weekend', 'gameday-parade', 'blue-chip', 'front-page', 'good-company', 'sunday-kickoff', 'long-weekend', 'two-minute-drill'] },
  };
  const SEASON = { winter: 'christmas', coldsnap: 'christmas' }; // (from the week after Thanksgiving, it's Christmas)
  const songFor = (show) => { if (show.song) return show.song; if (show.champion) return 'confetti'; const kind = (show.holiday || {}).kind, set = TUNES[SEASON[kind] || kind] || TUNES.any, L = set[show.o.studio === 'casual' ? 'casual' : 'pro']; return L[show.o.week % L.length]; };
  // the sound, mixed ahead of time: a song from the desk's songbook, dipped under each sting
  async function mix(show, cues, sec) {
    if (!window.DeskMusic || !DeskMusic._render) return null; if (!window.DeskSynth) await script('desk-synth.js?v=2'); const song = await DeskMusic._render({ song: songFor(show), seconds: Math.ceil(sec), energy: 0.7 }), names = [...new Set(cues.map((c) => c.n))], fx = {};
    for (const n of names) { try { fx[n] = await DeskMusic._render({ sting: n, style: show.o.studio === 'casual' ? 'casual-day' : 'pro-night', seconds: 5 }); } catch (e) { /* that one's left out */ } await new Promise((r) => setTimeout(r)); }
    const oc = new OfflineAudioContext(2, Math.ceil(48000 * sec), 48000), g = oc.createGain(); g.connect(oc.destination); const s = oc.createBufferSource(); s.buffer = song; s.connect(g); s.start(0); g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(0.85, 0.4);
    for (const c of cues) { const b = fx[c.n]; if (!b) continue; const q = oc.createBufferSource(), k = oc.createGain(); q.buffer = b; k.gain.value = 0.8; q.connect(k); k.connect(oc.destination); q.start(c.t); if (c.n !== 'tick') { g.gain.setTargetAtTime(0.4, Math.max(0.45, c.t), 0.06); g.gain.setTargetAtTime(0.85, Math.max(0.45, c.t) + 1.5, 0.5); } } g.gain.setTargetAtTime(0.0001, sec - 1.6, 0.45); return oc.startRendering();
  }
  // Every frame is drawn and encoded in turn, so a slow computer takes longer and the film is still smooth.
  async function save(show, o = {}) {
    const say = (p, t) => o.onProgress && o.onProgress(p, t), w = o.w || 1920, h = o.h || 1080, fps = o.fps || 30, cant = () => { if (o.only) throw new Error('no encoder'); return record(show, o); }; if (!window.VideoEncoder) return cant();
    const vids = [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['hvc1.1.6.L120.B0', 'hevc'], ['vp09.00.40.08', 'vp9']], base = { width: w, height: h, bitrate: o.bitrate || 12e6, framerate: fps }; let vid = null; for (const [codec, kind] of vids) { try { if ((await VideoEncoder.isConfigSupported({ ...base, codec })).supported) { vid = { codec, kind }; break; } } catch (e) { /* next */ } } if (!vid) return cant();
    let aud = null; if (window.AudioEncoder) for (const [codec, kind] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) { try { if ((await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 })).supported) { aud = { codec, kind }; break; } } catch (e) { /* next */ } }
    if (!window.Mp4Muxer) await script('https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.1/build/mp4-muxer.min.js'); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const st = stageOf(show, { ...o, w, h }), cues = []; let bad = null; const M = Mp4Muxer, target = new M.ArrayBufferTarget(), mux = new M.Muxer({ target, fastStart: 'in-memory', video: { codec: vid.kind, width: w, height: h, frameRate: fps }, audio: aud ? { codec: aud.kind, sampleRate: 48000, numberOfChannels: 2 } : undefined });
    const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: (e) => { bad = e; } }); enc.configure({ ...base, codec: vid.codec }); const total = Math.min(o.limit || Infinity, Math.ceil(show.duration / 1000 * fps)); let n = 0, t0 = performance.now(); if (o.onStage) o.onStage(st); st.start();
    try { const r = reel(cv, show, st, { limit: 60000 }); for (; n < total; n++) { if (o.stopped && o.stopped()) throw new Error('stopped'); if (bad) throw bad; if (!(await r.step(1 / fps))) break; for (const c of st.cues.splice(0)) cues.push({ n: c, t: n / fps }); const f = new VideoFrame(cv, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: n % (fps * 2) === 0 }); f.close(); while (enc.encodeQueueSize > 6) await new Promise((q) => setTimeout(q, 4)); if (n % 10 === 0) { const left = (performance.now() - t0) / (n + 1) * (total - n) / 1000; if (o.patience && n >= 240 && left > o.patience) throw new Error('slow'); say(n / total * 0.94, n > 40 ? `About ${left < 60 ? Math.max(5, Math.round(left / 5) * 5) + ' seconds' : Math.round(left / 60) + ' min'} left` : 'Making the video'); await new Promise((q) => setTimeout(q)); } } await enc.flush(); } finally { st.end(); try { enc.close(); } catch (e) { /* already */ } }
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

  // ================================================================ watching it: made first, then played
  // The whole film is made before any of it's shown, so there's nothing left to load in the middle and it can't stop. It's kept in
  // this browser, so it's only made once. The wait has a screen of its own and its own music ("Green Room", or a song of the
  // viewer's, picked once on each device and never sent anywhere). A browser that can't make video, or would take far too
  // long, gets the film drawn as it plays.
  const db = () => new Promise((ok, no) => { const r = indexedDB.open('desk-films', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const kv = async (how, fn) => { try { const d = await db(); return await new Promise((ok, no) => { const t = d.transaction('kv', how), q = fn(t.objectStore('kv')); t.oncomplete = () => { ok(q && q.result); d.close(); }; t.onerror = t.onabort = () => { no(t.error); d.close(); }; }); } catch (e) { return null; } };
  const keyOf = (show) => ['film', 1, show.o.leagueId, show.o.year, show.o.film || show.file || show.o.week, songFor(show), Math.round(show.duration), show.sup ? Math.round(show.sup.total * 10) : ''].join('|');
  async function stash(key, blob) { const list = ((await kv('readonly', (s) => s.get('films'))) || []).filter((k) => k !== key).concat(key), drop = list.splice(0, Math.max(0, list.length - 4)); await kv('readwrite', (s) => { drop.forEach((k) => s.delete(k)); s.put(blob, key); return s.put(list, 'films'); }); } // (the last four)
  function watch(host, show, o = {}) {
    const M = window.DeskMusic, K = LOOK[show.o.studio] || LOOK.pro, key = keyOf(show), cv = document.createElement('canvas'), wait = document.createElement('div'); cv.width = W; cv.height = H; let dead = false, skip = false, stage = null, live = null, vid = null, url = '', own = null, ownUrl = '', unhook = null, paused = false, muted = !!o.muted, blob = null;
    const me = { making: true, get blob() { return blob; }, get at() { return live ? live.at : vid ? vid.currentTime * 1000 : 0; }, stop() { if (dead) return; dead = true; me.making = false; if (stage) stage.end(); if (live) live.stop(); quietWait(); if (vid) { vid.pause(); vid.removeAttribute('src'); vid.load(); vid.remove(); } if (unhook) unhook(); if (o.desk && M && M.release) M.release(1.2); if (url) URL.revokeObjectURL(url); wait.remove(); cv.remove(); },
      pause(b) { paused = b == null ? !paused : !!b; if (live) live.pause(paused); else if (vid) paused ? vid.pause() : vid.play().catch(() => {}); return paused; }, mute(b) { muted = !!b; if (vid) vid.muted = muted || !!(o.desk && !unhook); if (own) own.muted = muted; if (me.making && !own) waitMusic(); } };
    wait.className = 'rv-wait' + (show.o.studio === 'casual' ? ' cs' : ''); wait.innerHTML = '<b></b><span></span><div><i></i></div><p></p><nav><button type="button">Watch now without waiting</button><button type="button">Use your own song</button><input type="file" accept="audio/*" hidden></nav>';
    const [h, sub, bar, note] = ['b', 'span', 'i', 'p'].map((q) => wait.querySelector(q)), [now, pick, file] = wait.querySelectorAll('nav > *'); wait.style.cssText = `--a:${K.a};--b:${K.b};--g:${K.bg[0]};--h:${K.bg[1]}`; h.textContent = show.title || `Week ${show.o.week} recap`; sub.textContent = show.o.name; note.textContent = 'Getting it ready';
    if (!document.getElementById('rvCss')) { const s = document.createElement('style'); s.id = 'rvCss'; s.textContent = `.rv-wait { position: absolute; inset: 0; z-index: 2; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 1.6em; font: 600 clamp(15px, 1.5vw, 26px)/1.25 'Barlow Condensed', 'Inter', sans-serif; color: #fff; background: radial-gradient(90% 90% at 50% 20%, var(--g), var(--h)); }
      .rv-wait b { font: italic 800 3.9em/1 'Barlow Condensed', sans-serif; text-transform: uppercase; } .rv-wait span { font-size: 1.45em; opacity: .85; margin-top: -1em; } .rv-wait div { width: min(32em, 74%); height: .5em; background: rgba(255,255,255,.16); overflow: hidden; } .rv-wait i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, var(--a), var(--b)); transition: width .4s linear; } .rv-wait p { margin: 0; min-height: 1.3em; font-size: 1.15em; opacity: .9; }
      .rv-wait nav { display: flex; gap: .8em; flex-wrap: wrap; justify-content: center; } .rv-wait nav button { position: static !important; opacity: 1 !important; font: 600 1em 'Barlow Condensed', 'Inter', sans-serif !important; color: #fff; background: rgba(255,255,255,.12) !important; border: 1px solid rgba(255,255,255,.25); border-radius: 999px; padding: .55em 1.3em !important; min-height: 44px; cursor: pointer; } #recapFilm .rv-wait { font-size: 40px; } .rv-wait.cs { font-family: 'Nunito', sans-serif; font-weight: 700; } .rv-wait.cs b { font: 800 3.4em/1 'Baloo 2', sans-serif; text-transform: none; } .rv-wait.cs div { border-radius: 9px; } #recapFilm .rv-wait nav { opacity: 0; transition: opacity .3s; } body.ui #recapFilm .rv-wait nav, #recapFilm .rv-wait nav:focus-within { opacity: 1; }
      .rv-film { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 1; background: #04070f; display: block; }`; document.head.appendChild(s); }
    // the wait's music
    function quietWait() { if (own) { own.pause(); own = null; } if (ownUrl) { URL.revokeObjectURL(ownUrl); ownUrl = ''; } }
    async function waitMusic(fresh) {
      if (dead || !me.making) return; const mine = fresh || await kv('readonly', (s) => s.get('own')); if (dead || !me.making) return; pick.textContent = mine ? 'Change your song' : 'Use your own song'; if (o.desk && !(M && M.running)) return; // (the desk's sound is off)
      if (mine) { quietWait(); ownUrl = URL.createObjectURL(mine); own = new Audio(ownUrl); own.loop = true; own.muted = muted; own.volume = Math.max(0, Math.min(1, 0.5 * (o.desk ? o.volume() / 0.55 : 1))); if (M && M.running) M.hold(0.8); own.play().catch(() => {}); return; }
      if (!M || muted && !M.running) return; if (!M.running) { M.play('green-room'); M.start(); } else if (muted) M.stop(); else M.play('green-room');
    }
    pick.onclick = () => file.click(); file.onchange = async () => { const f = file.files[0]; if (!f) return; await kv('readwrite', (s) => s.put(f, 'own')); waitMusic(f); };
    now.onclick = () => { skip = true; if (stage) stage.end(); };
    const starts = []; { let t = 0; for (const s of show.scenes) { starts.push(t); t += s.dur; } }
    const finish = () => { if (dead) return; if (o.onEnd) o.onEnd(); };
    function asItPlays() { if (dead) return; me.making = false; quietWait(); cv.className = 'rv-film'; host.appendChild(cv); if (M && M.running && o.desk) M.release(0.6); if (o.onLive) o.onLive(); live = play(cv, show, { dress: true, onLine: o.onLine, onScene: (k) => { if (!k) wait.remove(); }, onCue: o.onCue, onTime: o.onTime, onEnd: finish }); if (o.onStart) o.onStart(me); }
    function asAFilm() {
      vid = document.createElement('video'); vid.className = 'rv-film'; vid.playsInline = true; url = URL.createObjectURL(blob); vid.src = url; vid.muted = muted; let said = -1; host.appendChild(vid);
      vid.onerror = () => { if (dead || !vid || live) return; console.warn('recap film', vid.error); kv('readwrite', (s) => s.delete(key)); vid.remove(); vid = null; asItPlays(); };
      vid.ontimeupdate = () => { if (dead || !vid) return; const t = vid.currentTime * 1000; let k = starts.length - 1; while (k > 0 && starts[k] > t + 40) k--; if (k !== said) { said = k; if (o.onLine) o.onLine(show.scenes[k].line); } if (o.onTime) o.onTime(t, show.duration); }; vid.onended = finish;
      vid.oncanplay = () => { vid.oncanplay = null; if (dead) return; me.making = false; quietWait(); if (o.desk) { if (M && M.running) { M.hold(0.6); unhook = M.media ? M.media(vid, 0.95) : null; } vid.muted = !unhook; } else if (M && M.running) M.stop(); vid.play().then(() => wait.remove()).catch(() => { vid.muted = true; vid.play().catch(() => {}); wait.remove(); }); if (o.onStart) o.onStart(me); };
    }
    (async () => {
      blob = await kv('readonly', (s) => s.get(key)); if (dead) return; if (blob && blob.size > 1e5) return asAFilm(); blob = null; host.appendChild(wait); waitMusic(); if (o.onWait) o.onWait();
      try { const r = await save(show, { dress: true, only: true, keep: true, bitrate: 8e6, patience: o.patience || 300, stopped: () => dead || skip, onStage: (s) => { stage = s; }, onProgress: (p, t) => { bar.style.width = (p * 100).toFixed(1) + '%'; note.textContent = t === 'Making the video' ? 'Getting it ready' : t; } }); stage = null; if (dead) return; blob = r.blob; stash(key, blob); asAFilm(); }
      catch (e) { stage = null; if (dead) return; if (!skip) console.warn('recap: played as it\u2019s drawn', e.message); asItPlays(); }
    })();
    return me;
  }

  // ================================================================ from other pages: the player page, over this one
  const url = (o) => `recap.html?league=${encodeURIComponent(o.leagueId)}&year=${o.year}${o.film ? `&show=${o.film}` : `&week=${o.week}`}`;
  function openModal(sb, o) {
    const old = document.getElementById('rvModal'); if (old) old.remove(); const el = document.createElement('div'); el.id = 'rvModal'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', o.film ? 'Season film' : 'Weekly recap'); el.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000'; const f = document.createElement('iframe'); f.src = url(o) + '&in=1'; f.title = o.film ? 'Season film' : 'Weekly recap'; f.allow = 'autoplay; fullscreen'; f.style.cssText = 'width:100%;height:100%;border:0;display:block'; el.appendChild(f); document.body.appendChild(el); const was = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const shut = () => { removeEventListener('message', msg); removeEventListener('keydown', key); el.remove(); document.body.style.overflow = was; }, msg = (e) => { if (e.source === f.contentWindow && e.data === 'recap-close') shut(); }, key = (e) => { if (e.key === 'Escape') shut(); }; addEventListener('message', msg); addEventListener('keydown', key); f.onload = () => f.focus();
  }

  // (season-film.js makes its films with the same kit)
  const lib = { W, H, LOOK, TD, kit, fetchAll, optional, loadImage, photoOf, by, lineOf, turnsOf, clamp, lerp, out, inOut, fmt, pct, rgba, lastName, clock };
  window.RecapVideo = { emblem, air, lib, songFor, build, play, watch, give, save, openModal, url, _reel: reel, _stage: stageOf, _mix: mix };
})();
