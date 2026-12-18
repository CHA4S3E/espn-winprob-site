// Bowl season: after both fantasy seasons end, the NFL playoffs become "bowl games". Each game is named for the
// fantasy team with the most players in it, and every team's final roster (starters and bench, from its last
// fantasy week) keeps scoring in a bowl season leaderboard per league, through the Super Bowl.
// The poller is off by then, so everything is scored here in the browser from ESPN's public box scores
// (PPR: passing 0.04/yd, 4 a TD, -2 a pick; rushing and receiving 0.1/yd, 6 a TD, 1 a catch; -2 a lost fumble;
// kickers 3/4/5 a field goal by distance, 1 an extra point, -1 a miss; D/ST sacks, takeaways, scores and points
// allowed, ESPN standard). Two-point conversions aren't counted. Finished games are scored once and kept.
// Test with ?bowl=2025 (last season's playoffs, with every league treated as over).
(function () {
  const SB = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard', SUM = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary';
  const FIX = { WAS: 'WSH', JAC: 'JAX' }, key = (a) => { const k = String(a || '').toUpperCase(); return FIX[k] || k; };
  const qp = new URLSearchParams(location.search), TEST = qp.get('bowl') ? Number(qp.get('bowl')) : null;
  const ROUND = { 1: 'Wild Card', 2: 'Divisional', 3: 'Conference', 5: 'Super Bowl' };
  const st = { year: null, games: [], scores: new Map(), at: 0, busy: null };
  const store = (y) => { try { return JSON.parse(localStorage.getItem('deskBowl:' + y) || '{}'); } catch (e) { return {}; } };
  const save = (y, o) => { try { localStorage.setItem('deskBowl:' + y, JSON.stringify(o)); } catch (e) { /* (fine: it's scored again next time) */ } };

  // one game's fantasy points from its box score: { pts: {athleteId: n}, lines: {athleteId: '...'}, dst: {ABBR: n} }
  function scoreGame(sum) {
    const pts = {}, lines = {}, dst = {}, add = (id, n, bit) => { if (!id) return; pts[id] = (pts[id] || 0) + n; if (bit) (lines[id] = lines[id] || []).push(bit); };
    const box = (sum.boxscore && sum.boxscore.players) || [], teams = box.map((t) => key(t.team && t.team.abbreviation));
    const comp = (sum.header && sum.header.competitions && sum.header.competitions[0]) || {}, score = {};
    for (const c of comp.competitors || []) score[key(c.team && c.team.abbreviation)] = Number(c.score || 0);
    const def = {}; for (const ab of teams) def[ab] = { sacks: 0, ints: 0, frec: 0, td: 0, safety: 0 };
    const kickers = {};
    box.forEach((t, ti) => { const ab = teams[ti], opp = teams[1 - ti];
      for (const s of t.statistics || []) { const keys = s.keys || []; const v = (a, k) => { const i = keys.indexOf(k); return i < 0 ? 0 : parseFloat(String(a.stats[i]).split(/[/-]/)[0]) || 0; };
        for (const a of s.athletes || []) { const id = a.athlete && String(a.athlete.id);
          if (s.name === 'passing') { const y = v(a, 'passingYards'), td = v(a, 'passingTouchdowns'), it = v(a, 'interceptions'); add(id, y * 0.04 + td * 4 - it * 2, `${y} pass yds${td ? `, ${td} TD` : ''}${it ? `, ${it} INT` : ''}`); }
          else if (s.name === 'rushing') { const y = v(a, 'rushingYards'), td = v(a, 'rushingTouchdowns'); if (y || td) add(id, y * 0.1 + td * 6, `${y} rush yds${td ? `, ${td} TD` : ''}`); }
          else if (s.name === 'receiving') { const r = v(a, 'receptions'), y = v(a, 'receivingYards'), td = v(a, 'receivingTouchdowns'); if (r || y || td) add(id, r + y * 0.1 + td * 6, `${r} catches, ${y} yds${td ? `, ${td} TD` : ''}`); }
          else if (s.name === 'fumbles') { const l = v(a, 'fumblesLost'); if (l) { add(id, -2 * l, `${l} fumble${l > 1 ? 's' : ''} lost`); if (opp) def[opp].frec += l; } }
          else if (s.name === 'defensive') { def[ab].sacks += v(a, 'sacks'); def[ab].td += v(a, 'defensiveTouchdowns'); }
          else if (s.name === 'interceptions') def[ab].ints += v(a, 'interceptions');
          else if (s.name === 'kickReturns') def[ab].td += v(a, 'kickReturnTouchdowns');
          else if (s.name === 'puntReturns') def[ab].td += v(a, 'puntReturnTouchdowns');
          else if (s.name === 'kicking') { const i = keys.indexOf('fieldGoalsMade/fieldGoalAttempts'), j = keys.indexOf('extraPointsMade/extraPointAttempts');
            const [fm, fa] = String(i < 0 ? '0/0' : a.stats[i]).split('/').map(Number), [xm] = String(j < 0 ? '0/0' : a.stats[j]).split('/').map(Number);
            kickers[String(a.athlete.displayName || '')] = id; add(id, (xm || 0) - ((fa || 0) - (fm || 0)), `${fm || 0}/${fa || 0} FG`); } } } });
    // field goals by distance, from the scoring plays ("Matt Prater 50 Yd Field Goal"); safeties for the defense
    for (const p of sum.scoringPlays || []) { const t = String(p.text || ''), fg = /^(.+?) (\d+) Yd Field Goal/i.exec(t);
      if (fg && kickers[fg[1]]) { const d = Number(fg[2]); add(kickers[fg[1]], d >= 50 ? 5 : d >= 40 ? 4 : 3); }
      if (/safety/i.test(t) || /safety/i.test((p.type && p.type.text) || '')) { const ab = key(p.team && p.team.abbreviation); if (def[ab]) def[ab].safety++; } }
    teams.forEach((ab, ti) => { const d = def[ab], pa = score[teams[1 - ti]] || 0;
      const paPts = pa === 0 ? 5 : pa <= 6 ? 4 : pa <= 13 ? 3 : pa <= 17 ? 1 : pa <= 27 ? 0 : pa <= 34 ? -1 : pa <= 45 ? -3 : -5;
      dst[ab] = d.sacks + d.ints * 2 + d.frec * 2 + d.td * 6 + d.safety * 2 + paPts; });
    for (const id in lines) lines[id] = lines[id].join(' · ');
    return { pts, lines, dst };
  }

  async function load(year) {
    const out = [];
    for (const w of [1, 2, 3, 5]) { try { const j = await (await fetch(`${SB}?dates=${year}&seasontype=3&week=${w}`)).json();
      for (const e of j.events || []) { const c = (e.competitions && e.competitions[0]) || {}, side = (ha) => { const t = (c.competitors || []).find((x) => x.homeAway === ha) || {}; const tm = t.team || {};
          return { abbr: key(tm.abbreviation), name: tm.shortDisplayName || tm.displayName || '', color: tm.color ? '#' + tm.color : '#666', logo: tm.logo || '', score: Number(t.score || 0), winner: !!t.winner }; };
        out.push({ id: String(e.id), week: w, round: ROUND[w], date: Date.parse(e.date), state: e.status && e.status.type && e.status.type.state, detail: e.status && e.status.type && e.status.type.shortDetail, home: side('home'), away: side('away') }); } } catch (e) { /* (a week not out yet) */ } }
    return out.filter((g) => g.home.abbr && g.away.abbr && !/^(AFC|NFC|TBD)$/.test(g.home.abbr));
  }

  // refresh: the schedule, then each finished or live game's box score (finished ones once, from storage after that)
  async function refresh(year) {
    if (st.busy) return st.busy;
    st.busy = (async () => {
      if (st.year !== year) { st.year = year; st.scores = new Map(); }
      const games = await load(year); if (games.length) st.games = games;
      const kept = store(year);
      for (const g of st.games) { if (g.state === 'pre') continue;
        if (g.state === 'post' && kept[g.id]) { st.scores.set(g.id, kept[g.id]); continue; }
        try { const s = scoreGame(await (await fetch(`${SUM}?event=${g.id}`)).json()); st.scores.set(g.id, s); if (g.state === 'post') { kept[g.id] = s; save(year, kept); } } catch (e) { /* (next time) */ } }
      st.at = Date.now();
    })().finally(() => { st.busy = null; });
    return st.busy;
  }

  // the final rosters: every player on each team's last fantasy week (bench too)
  const rosterOf = (L, tid) => (L.lineups.get(tid) || L.lineups.get(String(tid)) || []);
  const teamIds = (L) => [...L.lineups.keys()];
  const ptsFor = (p) => { let n = 0; const lines = []; for (const [gid, s] of st.scores) { const g = st.games.find((x) => x.id === gid); if (!g) continue;
      const v = p.pos === 'D/ST' ? (key(p.tm) === g.home.abbr || key(p.tm) === g.away.abbr ? s.dst[key(p.tm)] : undefined) : s.pts[String(p.id)];
      if (v !== undefined) { n += v; lines.push({ g, pts: v, line: p.pos === 'D/ST' ? 'D/ST' : s.lines[String(p.id)] || '' }); } } return { pts: n, games: lines }; };
  // NFL teams still in it (not beaten in a finished playoff game)
  const out = () => { const s = new Set(); for (const g of st.games) if (g.state === 'post') s.add(g.home.winner ? g.away.abbr : g.away.winner ? g.home.abbr : ''); return s; };
  function board(L) {
    const gone = out(), rows = [];
    for (const tid of teamIds(L)) { let total = 0, best = null, alive = 0;
      for (const p of rosterOf(L, tid)) { const r = ptsFor(p); total += r.pts; if (!best || r.pts > best.pts) best = { p, pts: r.pts };
        if (st.games.some((g) => [g.home.abbr, g.away.abbr].includes(key(p.tm))) && !gone.has(key(p.tm))) alive++; }
      rows.push({ tid, pts: Math.round(total * 10) / 10, best: best && best.pts > 0 ? best : null, alive }); }
    return rows.sort((a, b) => b.pts - a.pts);
  }
  // whose bowl a game is: the team in this league with the most players in it (ties: more points so far) -- and
  // one bowl per team per round, so a deep roster doesn't own the whole weekend (it can repeat only when no
  // other team of ours has anyone in the game)
  function cands(L, g) {
    const out = [];
    for (const tid of teamIds(L)) { const ps = rosterOf(L, tid).filter((p) => [g.home.abbr, g.away.abbr].includes(key(p.tm))); if (!ps.length) continue;
      out.push({ tid, n: ps.length, pts: ps.reduce((t, p) => t + ptsFor(p).pts, 0), ps }); }
    return out.sort((a, b) => b.n - a.n || b.pts - a.pts);
  }
  function owner(L, g) {
    const round = st.games.filter((x) => x.week === g.week), all = [];
    if (!round.some((x) => x.id === g.id)) return cands(L, g)[0] || null;
    for (const x of round) for (const c of cands(L, x)) all.push({ g: x, c });
    all.sort((a, b) => b.c.n - a.c.n || b.c.pts - a.c.pts || a.g.date - b.g.date);
    const got = new Map(), used = new Set();
    for (const { g: x, c } of all) if (!got.has(x.id) && !used.has(c.tid)) { got.set(x.id, c); used.add(c.tid); }
    return got.get(g.id) || cands(L, g)[0] || null;
  }
  // our players in one game, per fantasy team, with their points in it
  function inGame(L, g) {
    const s = st.scores.get(g.id), rows = [];
    for (const tid of teamIds(L)) for (const p of rosterOf(L, tid)) { if (![g.home.abbr, g.away.abbr].includes(key(p.tm))) continue;
      const v = !s ? 0 : p.pos === 'D/ST' ? s.dst[key(p.tm)] || 0 : s.pts[String(p.id)] || 0; rows.push({ tid, p, pts: Math.round(v * 10) / 10, line: s && p.pos !== 'D/ST' ? s.lines[String(p.id)] || '' : '' }); }
    return rows.sort((a, b) => b.pts - a.pts);
  }
  const done = () => { const sb = st.games.find((g) => g.week === 5); return !!(sb && sb.state === 'post'); };
  const sbDate = () => { const sb = st.games.find((g) => g.week === 5); return sb ? sb.date : null; };

  window.DeskBowl = {
    test: TEST, get games() { return st.games; }, get ready() { return st.at > 0; },
    yearFor: (L) => TEST || (L && L.year), refresh, board, owner, inGame, ptsFor, done, scoreGame,
    // bowl season runs from the end of both fantasy seasons until a week after the Super Bowl
    window: () => { const d = sbDate(); return TEST ? true : !d || Date.now() < d + 7 * 86400000; },
  };
})();
