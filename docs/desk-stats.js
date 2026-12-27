// desk-stats.js -- season and history stats for the News Desk's newer segments.
//
// From this season's weekly results (snapshot_summary rows already on L.summary):
//   season(L)        every finished week's scores, opponents and results per team
//   power(L)         power rankings (record, all-play, scoring, recent form), with weekly rank history
//   swap(L)          schedule swap: each team's record had it played every other team's schedule
//   form(L)          hot and cold: last three weeks vs the season, streaks, weekly scores
// From saved lineups (DeskAnalytics.lineups -- only the weeks the poller has saved):
//   mvps(L)          each team's top player and his share of the team's points
//   positions(L)     each team's points by position, and who leads each position
// From past seasons (DeskRecords' book: legacy_matchups + tracked games) and the podium
// (season_results, entered on the Settings page):
//   loadHistory(sb, L), thisWeek(L), hall(L)
//   facts(L)         "did you know?" lines built from all of the above
(function () {
  'use strict';
  const cache = new Map();
  const memo = (L, name, key, fn) => { const k = L.id + '|' + name; const c = cache.get(k); if (c && c.key === key) return c.val; const val = fn(); cache.set(k, { key, val }); return val; };
  const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

  // ---------------------------------------------------------------- this season
  function season(L) {
    return memo(L, 'season', (L.summary || []).length + '|' + L.week, () => {
      const latest = new Map();
      for (const r of L.summary || []) { if (!r.all_starters_done || r.week >= L.week) continue; const k = r.week + '|' + r.matchup_id + '|' + r.team_id; const ex = latest.get(k); if (!ex || r.ts > ex.ts) latest.set(k, r); }
      const pairs = new Map();
      for (const r of latest.values()) { const k = r.week + '|' + r.matchup_id; if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(r); }
      const teams = new Map(Object.keys(L.teams).map((id) => [id, { id, score: new Map(), opp: new Map(), res: new Map() }]));
      const weeks = new Set();
      for (const g of pairs.values()) {
        if (g.length !== 2) continue; const [a, b] = g, A = teams.get(a.team_id), B = teams.get(b.team_id); if (!A || !B) continue;
        const sa = Number(a.actual_score), sb = Number(b.actual_score), w = a.week; weeks.add(w);
        A.score.set(w, sa); B.score.set(w, sb); A.opp.set(w, b.team_id); B.opp.set(w, a.team_id);
        A.res.set(w, sa > sb ? 'W' : sa < sb ? 'L' : 'T'); B.res.set(w, sb > sa ? 'W' : sb < sa ? 'L' : 'T');
      }
      return { teams, weeks: [...weeks].sort((x, y) => x - y), regEnd: L.regEnd || 99 };
    });
  }
  // record, all-play and scoring through week `upTo`
  function through(S, upTo) {
    const ws = S.weeks.filter((w) => w <= upTo), out = new Map();
    for (const [id, t] of S.teams) {
      let w = 0, l = 0, ti = 0, apw = 0, apl = 0; const sc = [];
      for (const wk of ws) {
        if (!t.score.has(wk)) continue; const s = t.score.get(wk); sc.push(s);
        if (wk > S.regEnd) continue; /* (records and all-play are the regular season's; scoring and form go on) */ const r = t.res.get(wk); if (r === 'W') w++; else if (r === 'L') l++; else ti++;
        for (const [oid, o] of S.teams) if (oid !== id && o.score.has(wk)) { if (s > o.score.get(wk)) apw++; else if (s < o.score.get(wk)) apl++; }
      }
      out.set(id, { id, w, l, t: ti, apw, apl, scores: sc, avg: avg(sc), last3: avg(sc.slice(-3)), pf: sc.reduce((a, v) => a + v, 0) });
    }
    return out;
  }
  function streakOf(t, ws) { let k = 0, kind = null; for (let i = ws.length - 1; i >= 0; i--) { const r = t.res.get(ws[i]); if (!r) continue; if (kind == null) kind = r; if (r !== kind) break; k++; } return kind ? { kind, n: k } : null; }

  // Power rankings: 35% win %, 30% all-play %, 20% points per game, 15% the last three weeks
  // (the two scoring parts as each team's place between the league's lowest and highest).
  function rankAt(S, upTo) {
    const st = [...through(S, upTo).values()].filter((x) => x.scores.length);
    if (st.length < 3) return null;
    const span = (f) => { const v = st.map(f), lo = Math.min(...v), hi = Math.max(...v); return (x) => (hi > lo ? (f(x) - lo) / (hi - lo) : 0.5); };
    const nAvg = span((x) => x.avg), nL3 = span((x) => x.last3);
    for (const x of st) { const g = x.w + x.l + x.t; x.power = 0.35 * (g ? (x.w + x.t / 2) / g : 0) + 0.3 * (x.apw / Math.max(1, x.apw + x.apl)) + 0.2 * nAvg(x) + 0.15 * nL3(x); }
    st.sort((a, b) => b.power - a.power || b.pf - a.pf);
    st.forEach((x, i) => { x.rank = i + 1; });
    return st;
  }
  function power(L) {
    const S = season(L); if (S.weeks.length < 3) return null;
    return memo(L, 'power', S.weeks.join(','), () => {
      const last = S.weeks[S.weeks.length - 1], now = rankAt(S, last); if (!now) return null;
      const hist = new Map(now.map((x) => [x.id, []]));
      for (const w of S.weeks.slice(-6)) { const r = rankAt(S, w); if (r) for (const x of r) if (hist.has(x.id)) hist.get(x.id).push(x.rank); }
      const prev = S.weeks.length > 3 ? new Map((rankAt(S, S.weeks[S.weeks.length - 2]) || []).map((x) => [x.id, x.rank])) : new Map();
      for (const x of now) { x.prev = prev.get(x.id) || null; x.move = x.prev ? x.prev - x.rank : 0; x.hist = hist.get(x.id); x.streak = streakOf(S.teams.get(x.id), S.weeks); x.lastScore = S.teams.get(x.id).score.get(last); }
      return { week: last, list: now, leagueAvg: avg(now.map((x) => x.avg)) };
    });
  }

  // Schedule swap: grid[a][b] = team a's record playing team b's schedule (a's own row/column = its real record).
  function swap(L) {
    const S = season(L); if (S.weeks.length < 3) return null;
    return memo(L, 'swap', S.weeks.join(','), () => {
      const ids = [...S.teams.keys()].filter((id) => S.teams.get(id).score.size);
      const grid = {};
      for (const a of ids) { grid[a] = {}; for (const b of ids) { let w = 0, l = 0, t = 0;
        for (const wk of S.weeks) { if (wk > S.regEnd) continue; const A = S.teams.get(a), B = S.teams.get(b); if (!A.score.has(wk) || !B.opp.has(wk)) continue;
          let o = B.opp.get(wk); if (o === a) o = b; const os = S.teams.get(o) && S.teams.get(o).score.get(wk); if (os == null) continue;
          const s = A.score.get(wk); if (s > os) w++; else if (s < os) l++; else t++; }
        grid[a][b] = { w, l, t }; } }
      // the biggest stories: the best record anyone could have had with another schedule, and the worst
      let best = null, worst = null;
      for (const a of ids) for (const b of ids) { if (a === b) continue; const d = grid[a][b].w - grid[a][a].w;
        if (!best || d > best.d) best = { a, b, d, rec: grid[a][b], real: grid[a][a] }; if (!worst || d < worst.d) worst = { a, b, d, rec: grid[a][b], real: grid[a][a] }; }
      // whose schedule is the hardest: fewest wins summed over everyone who'd play it
      const sched = ids.map((b) => ({ id: b, wins: ids.reduce((s, a) => s + grid[a][b].w, 0) })).sort((x, y) => x.wins - y.wins);
      return { ids, grid, best, worst, hardest: sched[0], easiest: sched[sched.length - 1], weeks: S.weeks.length };
    });
  }

  // Form: the last three weeks against the season average, streaks, the weekly line.
  function form(L) {
    const S = season(L); if (S.weeks.length < 4) return null;
    return memo(L, 'form', S.weeks.join(','), () => {
      const st = [...through(S, S.weeks[S.weeks.length - 1]).values()].filter((x) => x.scores.length >= 4);
      const lgAvg = avg(st.map((x) => x.avg));
      for (const x of st) { x.delta = x.last3 - x.avg; const T = S.teams.get(x.id); x.streak = streakOf(T, S.weeks); x.line = S.weeks.map((w) => ({ w, s: T.score.get(w), r: T.res.get(w) })).filter((p) => p.s != null); }
      const by = st.slice().sort((a, b) => b.delta - a.delta);
      const longest = st.slice().sort((a, b) => (b.streak ? b.streak.n : 0) - (a.streak ? a.streak.n : 0))[0];
      return { hot: by.slice(0, 3), cold: by.slice(-3).reverse(), lgAvg, longest, weeks: S.weeks };
    });
  }

  // ---------------------------------------------------------------- saved lineups (recent weeks)
  const lineupsOf = (L) => (window.DeskAnalytics && DeskAnalytics.lineups ? DeskAnalytics.lineups(L) : []).filter((r) => r.week < L.week || (L.matchups.length && L.matchups.every((m) => m.done)));
  const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST'];
  const posOf = (p) => { const x = String(p.pos || '').toUpperCase(); return x === 'DST' || x === 'DEF' ? 'D/ST' : POS.includes(x) ? x : null; };
  function started(L) {
    const rows = lineupsOf(L); if (!rows.length) return null;
    const weeks = [...new Set(rows.map((r) => r.week))].sort((a, b) => a - b);
    const teams = new Map();
    for (const r of rows) {
      if (!L.teams[r.team_id]) continue;
      const T = teams.get(r.team_id) || { id: r.team_id, total: 0, players: new Map(), pos: Object.fromEntries(POS.map((p) => [p, 0])) }; teams.set(r.team_id, T);
      for (const p of r.players || []) { if (p.bench) continue; const v = Number(p.pts) || 0; T.total += v; const ps = posOf(p); if (ps) T.pos[ps] += v;
        const q = T.players.get(p.id) || { id: p.id, n: p.n, pos: p.pos, tm: p.tm, pts: 0, games: 0 }; q.pts += v; q.games++; T.players.set(p.id, q); }
    }
    return { weeks, teams };
  }
  function mvps(L) {
    const s = started(L); if (!s) return null;
    const list = [...s.teams.values()].filter((t) => t.total > 0).map((t) => { const top = [...t.players.values()].sort((a, b) => b.pts - a.pts); return { id: t.id, total: t.total, mvp: top[0], second: top[1], share: top[0] ? top[0].pts / t.total : 0 }; });
    if (list.length < 3) return null;
    return { weeks: s.weeks, list: list.sort((a, b) => b.share - a.share) };
  }
  function positions(L) {
    const s = started(L); if (!s) return null;
    const list = [...s.teams.values()].filter((t) => t.total > 0);
    if (list.length < 3) return null;
    const leaders = POS.map((p) => { const by = list.slice().sort((a, b) => b.pos[p] - a.pos[p]); return { pos: p, id: by[0].id, pts: by[0].pos[p], low: by[by.length - 1] }; });
    return { weeks: s.weeks, POS, list: list.sort((a, b) => b.total - a.total), leaders };
  }

  // past seasons' saved lineups (filled in by the poller's backfill tool), for all-time player stats
  const pastLu = new Map(); // league id -> rows
  async function loadPastLineups(sb, L) {
    const out = [];
    try { for (let from = 0; ; from += 500) { const { data, error } = await sb.from('lineups').select('team_id, year, week, players').eq('league_id', L.id).lt('year', L.year).range(from, from + 499); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 500) break; } } catch (e) { /* none yet */ }
    pastLu.set(L.id, out);
  }
  // Every real game each player has had -- this season and the saved past ones, in this league and the other
  // (one game counted once) -- with the past ones RESCORED to this league's current scoring, so old seasons
  // and the other league's rules don't skew the replays:
  //  * QB/RB/WR/TE: the stat line (yards, TDs, catches, turnovers) is scored the standard way, which both
  //    leagues have used every season; anything a league scores beyond that (Branford added per-target /
  //    bonus-type points in 2026, stats that aren't saved) is learned per player and season as his average
  //    "extra" -- and that season's extras are swapped for the ones he earns under this year's rules.
  //  * K and D/ST (no stat lines): shifted by how much the position's average game changed, when it clearly
  //    did (Branford's D/ST scoring jumped in 2026); otherwise left alone.
  //  * byes are left out (no points and no projection).
  const STD = { passYds: 0.04, passTd: 4, passInt: -2, rushYds: 0.1, rushTd: 6, rec: 1, recYds: 0.1, recTd: 6, fumLost: -2 };
  const stdPts = (st) => { let v = 0; for (const k in STD) v += STD[k] * (Number(st[k]) || 0); return v; };
  const SKILL = new Set(['QB', 'RB', 'WR', 'TE']);
  function playerGames(L) {
    const others = (window.DeskData && DeskData.leagues ? DeskData.leagues : []).filter((x) => x && x !== L && x.id);
    const rowsOf = (LL) => (pastLu.get(LL.id) || []).concat(lineupsOf(LL).map((r) => Object.assign({ year: LL.year }, r))).map((r) => ({ r, lg: LL.id }));
    const all = rowsOf(L).concat(...others.map(rowsOf));
    return memo(L, 'pgames', all.length + '|' + L.week, () => {
      // per league-season: each skill player's extras, each position's average extra, and K / D/ST averages
      const S = new Map(), key = (lg, y) => lg + '|' + y;
      const bucket = (k) => S.get(k) || (S.set(k, { pl: new Map(), pos: {}, kd: {} }), S.get(k));
      for (const { r, lg } of all) { const b = bucket(key(lg, r.year));
        for (const p of r.players || []) { const v = Number(p.pts) || 0; if (!v && !(Number(p.proj) > 0)) continue; const pos = posOf(p);
          if (SKILL.has(pos) && p.st) { const e = v - stdPts(p.st), q = b.pl.get(String(p.id)) || { s: 0, n: 0 }; q.s += e; q.n++; b.pl.set(String(p.id), q); const a = b.pos[pos] || (b.pos[pos] = { s: 0, n: 0 }); a.s += e; a.n++; }
          else if (pos === 'K' || pos === 'D/ST') { const a = b.kd[pos] || (b.kd[pos] = { s: 0, n: 0 }); a.s += v; a.n++; } } }
      const cur = S.get(key(L.id, L.year)), ready = cur && Object.values(cur.pos).reduce((t, a) => t + a.n, 0) >= 60; // (enough of this season to learn from)
      const extra = (b, pid, pos) => { const a = b.pos[pos], pm = a && a.n ? a.s / a.n : 0, q = b.pl.get(pid); return q ? (q.s + 3 * pm) / (q.n + 3) : pm; }; // (a player's average, eased toward his position's)
      const kdShift = (b, pos) => { const c = cur && cur.kd[pos], o = b.kd[pos]; if (!c || !o || c.n < 30 || o.n < 30) return 0; const d = c.s / c.n - o.s / o.n; return Math.abs(d) >= 1.5 ? d : 0; };
      const m = new Map(), seen = new Set(); let rescored = 0;
      // this league's rows first, so a week a player spent in both leagues counts once (this league's score)
      for (const { r, lg } of all) { const here = lg === L.id && r.year === L.year, b = S.get(key(lg, r.year));
        for (const p of r.players || []) {
          let v = Number(p.pts) || 0; if (!v && !(Number(p.proj) > 0)) continue;
          const pid = String(p.id), wk = r.year + '|' + r.week + '|' + pid; if (seen.has(wk)) continue; seen.add(wk);
          if (!here && ready) { const pos = posOf(p);
            if (SKILL.has(pos) && p.st) { v = v - extra(b, pid, pos) + extra(cur, pid, pos); rescored++; }
            else if (pos === 'K' || pos === 'D/ST') { const d = kdShift(b, pos); if (d) { v += d; rescored++; } } }
          if (!m.has(pid)) m.set(pid, { cur: [], past: [] });
          (here ? m.get(pid).cur : m.get(pid).past).push(Math.round(v * 10) / 10);
        } }
      m.rescored = rescored; m.ready = !!ready;
      return m;
    });
  }
  // every saved week, every season: per current team, each player's started points, and the best single games
  function allTime(L) {
    const rows = (pastLu.get(L.id) || []).concat(lineupsOf(L).map((r) => Object.assign({ year: L.year }, r)));
    const years = [...new Set(rows.map((r) => r.year))].sort((a, b) => a - b);
    if (years.length < 2) return null;
    return memo(L, 'allTime', rows.length + '|' + years.join(','), () => {
      const teams = new Map(); const games = [];
      for (const r of rows) { if (!L.teams[r.team_id]) continue; const T = teams.get(r.team_id) || { id: r.team_id, total: 0, players: new Map(), weeks: 0 }; teams.set(r.team_id, T); T.weeks++;
        for (const p of r.players || []) { if (p.bench) continue; const v = Number(p.pts) || 0; T.total += v; const q = T.players.get(p.id) || { id: p.id, n: p.n, pos: p.pos, tm: p.tm, pts: 0, games: 0 }; q.pts += v; q.games++; q.n = p.n; T.players.set(p.id, q); games.push({ id: r.team_id, year: r.year, week: r.week, p, v }); } }
      const list = [...teams.values()].filter((t) => t.total > 0).map((t) => { const top = [...t.players.values()].sort((a, b) => b.pts - a.pts); return { id: t.id, total: t.total, mvp: top[0], second: top[1], share: top[0] ? top[0].pts / t.total : 0 }; });
      const bestGame = new Map(); for (const g of games) { const b = bestGame.get(g.id); if (!b || g.v > b.v) bestGame.set(g.id, g); }
      return { years, list: list.sort((a, b) => b.mvp.pts - a.mvp.pts), bestGame, topGames: games.sort((a, b) => b.v - a.v).slice(0, 10) };
    });
  }

  // ---------------------------------------------------------------- past seasons
  const podiums = new Map(); // league id -> [{ year, place, key }]
  async function loadHistory(sb, L) {
    try {
      const { data } = await sb.from('season_results').select('year, place, legacy_team_id, live_team_id').eq('league_id', L.id);
      podiums.set(L.id, (data || []).map((r) => ({ year: r.year, place: r.place, key: r.live_team_id || (r.legacy_team_id && 'legacy:' + r.legacy_team_id) })).filter((r) => r.key));
    } catch (e) { podiums.set(L.id, []); }
  }
  const book = (L) => (window.DeskRecords ? DeskRecords.book(L) : null);
  const nameOf = (L, key, year) => { const w = window.DeskLooks && year ? DeskLooks.was(key, year, L.year) : null; if (w && w.name) return w.name; /* (what it was called that season) */ if (L.teams[key]) return L.teams[key].name; const b = book(L); return (b && b.names[key]) || 'A former team'; };
  function champions(L) { const p = podiums.get(L.id) || []; const years = [...new Set(p.map((r) => r.year))].sort((a, b) => a - b); return years.map((y) => ({ year: y, podium: [1, 2, 3].map((pl) => (p.find((r) => r.year === y && r.place === pl) || {}).key).filter(Boolean), places: p.filter((r) => r.year === y) })); }
  function hall(L) {
    const ch = champions(L); if (!ch.length) return null;
    const titles = new Map(); for (const y of ch) if (y.podium[0]) titles.set(y.podium[0], (titles.get(y.podium[0]) || 0) + 1);
    // every current team's finishes in the seasons on record, and its average
    const finishes = Object.keys(L.teams).map((id) => { const f = ch.map((y) => { const r = y.places.find((x) => x.key === id); return r ? { year: y.year, place: r.place, of: y.places.length } : null; }).filter(Boolean); return { id, f, avg: f.length ? avg(f.map((x) => x.place)) : null }; });
    const never = finishes.filter((x) => !titles.has(x.id)).map((x) => x.id);
    return { years: ch, titles, finishes: finishes.filter((x) => x.f.length).sort((a, b) => a.avg - b.avg), never };
  }
  function thisWeek(L) {
    const b = book(L); if (!b) return null;
    const yrs = [...new Set(b.games.filter((g) => g.year < L.year && g.week === L.week).map((g) => g.year))].sort((a, c) => c - a);
    if (!yrs.length) return null;
    const ch = champions(L);
    const out = yrs.slice(0, 3).map((y) => {
      const wk = b.games.filter((g) => g.year === y && g.week === L.week), one = (b.single || b.games).filter((g) => g.year === y && g.week === L.week), two = !one.length, gs = two ? wk : one; // (a round played over two weeks is stored as its total: said so, or left out)
      const sides = gs.flatMap((g) => [{ k: g.a, s: g.sa, o: g.b, os: g.sb }, { k: g.b, s: g.sb, o: g.a, os: g.sa }]);
      const high = sides.slice().sort((p, q) => q.s - p.s)[0], low = sides.slice().sort((p, q) => p.s - q.s)[0];
      const blow = gs.slice().sort((p, q) => Math.abs(q.sa - q.sb) - Math.abs(p.sa - p.sb))[0], close = gs.slice().sort((p, q) => Math.abs(p.sa - p.sb) - Math.abs(q.sa - q.sb))[0];
      const win = (g) => (g.sa >= g.sb ? { k: g.a, s: g.sa, o: g.b, os: g.sb } : { k: g.b, s: g.sb, o: g.a, os: g.sa });
      const champ = (ch.find((c) => c.year === y) || {}).podium;
      return { year: y, two, games: gs.length, high, low, blow: blow && win(blow), close: close && win(close), champ: champ && champ[0] };
    });
    return { week: L.week, years: out };
  }

  // ---------------------------------------------------------------- did you know?
  function facts(L) {
    const out = [], name = (k, y) => nameOf(L, k, y), f1 = (x) => Number(x).toFixed(1);
    const b0 = book(L), S = season(L);
    // (single games only: a two-week playoff round can be stored as one combined score)
    const b = b0 && { names: b0.names, games: b0.single || b0.games };
    if (b && b.games.length) {
      // all-time series between this week's opponents
      for (const m of L.matchups || []) {
        const gs = b.games.filter((g) => (g.a === m.home && g.b === m.away) || (g.a === m.away && g.b === m.home)); if (gs.length < 2) continue;
        let hw = 0, aw = 0; for (const g of gs) { const hs = g.a === m.home ? g.sa : g.sb, as = g.a === m.home ? g.sb : g.sa; if (hs > as) hw++; else if (as > hs) aw++; }
        if (hw !== aw) { const lead = hw > aw ? m.home : m.away, tr = hw > aw ? m.away : m.home; out.push({ big: `${Math.max(hw, aw)}-${Math.min(hw, aw)}`, text: `${name(lead)} lead the all-time series with ${name(tr)} ${Math.max(hw, aw)}-${Math.min(hw, aw)}, and they meet again this week.`, ids: [lead, tr] }); }
        else out.push({ big: `${hw}-${aw}`, text: `${name(m.home)} and ${name(m.away)} are dead even all-time at ${hw}-${aw}. This week breaks the tie (for now).`, ids: [m.home, m.away] });
      }
      // all-time scoring per current team
      for (const id of Object.keys(L.teams)) {
        const sc = b.games.flatMap((g) => (g.a === id ? [[g.sa, g.sb]] : g.b === id ? [[g.sb, g.sa]] : []));
        if (sc.length < 8) continue;
        const n150 = sc.filter(([s]) => s >= 150).length, wins = sc.filter(([s, o]) => s > o).length, best = Math.max(...sc.map(([s]) => s));
        if (n150 >= 2) out.push({ big: String(n150), text: `${name(id)} have scored 150 or more ${n150} times since they joined the league.`, ids: [id] });
        out.push({ big: `${Math.round(wins / sc.length * 100)}%`, text: `${name(id)} have won ${wins} of their ${sc.length} games on record (${Math.round(wins / sc.length * 100)}%). Their best day: ${f1(best)}.`, ids: [id] });
        const lossHigh = sc.filter(([s, o]) => s < o).sort((p, q) => q[0] - p[0])[0];
        if (lossHigh && lossHigh[0] >= 140) out.push({ big: f1(lossHigh[0]), text: `Heartbreak: ${name(id)} once put up ${f1(lossHigh[0])} and still lost (${f1(lossHigh[0])}–${f1(lossHigh[1])}).`, ids: [id] });
      }
      // a week-number curse
      for (const id of Object.keys(L.teams)) { const gs = b.games.filter((g) => g.week === L.week && (g.a === id || g.b === id)); if (gs.length < 2) continue; const w = gs.filter((g) => (g.a === id ? g.sa > g.sb : g.sb > g.sa)).length;
        if (w === 0 || w === gs.length) out.push({ big: `${w}-${gs.length - w}`, text: `${name(id)} are ${w}-${gs.length - w} all-time in Week ${L.week}. ${w ? 'Week ' + L.week + ' is their week.' : 'Something about Week ' + L.week + '...'}`, ids: [id] }); }
    }
    const pw = power(L); if (pw) { const mover = pw.list.slice().sort((a, c) => c.move - a.move)[0]; if (mover && mover.move >= 2) out.push({ big: `▲${mover.move}`, text: `${name(mover.id)} jumped ${mover.move} spots in the power rankings last week, up to No. ${mover.rank}.`, ids: [mover.id] }); }
    const rec = (r) => `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`, sw = swap(L); if (sw && sw.best && sw.best.d >= 2) out.push({ big: rec(sw.best.rec), text: `With ${name(sw.best.b)}${/s$/i.test(name(sw.best.b)) ? '\u2019' : '\u2019s'} schedule, ${name(sw.best.a)} would be ${rec(sw.best.rec)} instead of ${rec(sw.best.real)}.`, ids: [sw.best.a, sw.best.b] });
    const fm = form(L); if (fm && fm.longest && fm.longest.streak && fm.longest.streak.n >= 3) out.push({ big: `${fm.longest.streak.kind}${fm.longest.streak.n}`, text: `${name(fm.longest.id)} have ${fm.longest.streak.kind === 'W' ? 'won' : 'lost'} ${fm.longest.streak.n} straight, the longest active streak in the league.`, ids: [fm.longest.id] });
    if (S && S.weeks.length >= 3) { const all = [...S.teams.values()].flatMap((t) => [...t.score.entries()].map(([w, s]) => ({ id: t.id, w, s }))); const hi = all.sort((a, c) => c.s - a.s)[0]; if (hi) out.push({ big: f1(hi.s), text: `The highest score this season is ${f1(hi.s)}, by ${name(hi.id)} in Week ${hi.w}.`, ids: [hi.id] }); }
    const mv = mvps(L); if (mv && mv.list[0] && mv.list[0].mvp) { const x = mv.list[0]; out.push({ big: `${Math.round(x.share * 100)}%`, text: `${x.mvp.n} has scored ${Math.round(x.share * 100)}% of ${name(x.id)}'s points since Week ${mv.weeks[0]}. That's a lot of eggs in one basket.`, ids: [x.id] }); }
    const at = allTime(L);
    if (at) {
      const span = `since ${at.years[0]}`;
      for (const x of at.list) { if (!x.mvp || x.mvp.games < 6) continue; out.push({ big: f1(x.mvp.pts), text: `${x.mvp.n} is ${name(x.id)}'s all-time leading scorer: ${f1(x.mvp.pts)} points in ${x.mvp.games} starts ${span}.`, ids: [x.id] }); }
      for (const [id, g] of at.bestGame) if (g.v >= 35) out.push({ big: f1(g.v), text: `The best single game in ${name(id)} history: ${g.p.n} with ${f1(g.v)} in Week ${g.week}, ${g.year}.`, ids: [id] });
      const g0 = at.topGames[0]; if (g0) out.push({ big: f1(g0.v), text: `The biggest game anyone's had ${span}: ${g0.p.n}, ${f1(g0.v)} points for ${name(g0.id, g0.year)} in Week ${g0.week}, ${g0.year}.`, ids: [g0.id], year: g0.year });
    }
    const h = hall(L); if (h && h.years.length) { const rep = [...h.titles.entries()].find(([, n]) => n >= 2); if (rep) out.push({ big: `${rep[1]}×`, text: `${name(rep[0])} have won ${rep[1]} titles. Nobody else has more than one.`, ids: [rep[0]] });
      const last = h.years[h.years.length - 1]; if (last.podium[0]) { const c = last.podium[0]; const nowRank = pw && pw.list.find((x) => x.id === c); out.push({ big: String(last.year), text: `Defending champs ${name(c)}${nowRank ? ` sit No. ${nowRank.rank} in the power rankings this year` : ` won it all in ${last.year}`}.`, ids: [c] }); } }
    return out;
  }

  window.DeskStats = { playerGames, season, power, swap, form, mvps, positions, allTime, loadPastLineups, loadHistory, thisWeek, hall, facts, nameOf, POS };
})();
