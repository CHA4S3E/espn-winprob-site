// Bowl season: after both fantasy seasons end, each league plays a tournament alongside the NFL playoffs. Every bowl is
// two of its teams against each other, and a team's score is everything its whole final roster (starters and bench, from
// its last fantasy week) does in that round's NFL games. Everyone plays the Wild Card round; then eight teams, four and
// two, to match the NFL's four, two and one games. Winners go through, then the best scores among the rest. A team with
// nobody left in the NFL playoffs can't play on, and the next best score takes its place. Best season plays worst.
// Each bowl is staged with one of the round's NFL games, the one with the most of its players in it. The points race
// (every roster's total through the Super Bowl) runs beside it.
// The poller is off by then, so everything is scored here in the browser from ESPN's public box scores
// (PPR: passing 0.04/yd, 4 a TD, -2 a pick; rushing and receiving 0.1/yd, 6 a TD, 1 a catch; -2 a lost fumble;
// kickers 3/4/5 a field goal by distance, 1 an extra point, -1 a miss; D/ST sacks, takeaways, scores and points
// allowed, ESPN standard). Two-point conversions aren't counted. Finished games are scored once and kept.
// Test with ?bowl=2025 (last season's playoffs, with every league treated as over), and &bowlat=2026-01-11T21:00Z to see
// them as they stood at that moment (a game being played counts in full).
(function () {
  const SB = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard', SUM = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary';
  const FIX = { WAS: 'WSH', JAC: 'JAX' }, key = (a) => { const k = String(a || '').toUpperCase(); return FIX[k] || k; };
  const qp = new URLSearchParams(location.search), TEST = qp.get('bowl') ? Number(qp.get('bowl')) : null, AT = TEST && Date.parse(qp.get('bowlat') || '') || null;
  const ROUND = { 1: 'Wild Card', 2: 'Divisional', 3: 'Conference', 5: 'Super Bowl' };
  const st = { year: null, games: [], scores: new Map(), at: 0, busy: null, v: 0 };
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
    const ok = out.filter((g) => g.home.abbr && g.away.abbr && !/^(AFC|NFC|TBD)$/.test(g.home.abbr) && !/^(AFC|NFC|TBD)$/.test(g.away.abbr)); if (!AT) return ok;
    for (const g of ok) if (g.date + 3.3 * 3600000 > AT) { g.state = g.date > AT ? 'pre' : 'in'; g.home.winner = g.away.winner = false; if (g.state === 'pre') g.home.score = g.away.score = 0; }
    return ok.filter((g) => !ok.some((x) => x.week < g.week && x.state !== 'post')); // (nobody's in the next round yet)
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
      st.at = Date.now(); st.v++;
    })().finally(() => { st.busy = null; });
    return st.busy;
  }

  // the final rosters: every player on each team's last fantasy week (bench too)
  const rosterOf = (L, tid) => (L.lineups.get(tid) || L.lineups.get(String(tid)) || []);
  const teamIds = (L) => [...L.lineups.keys()].filter((id) => !L.teams || L.teams[id]);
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
  // our players in one game, per fantasy team, with their points in it
  function inGame(L, g) {
    const s = st.scores.get(g.id), rows = [];
    for (const tid of teamIds(L)) for (const p of rosterOf(L, tid)) { if (![g.home.abbr, g.away.abbr].includes(key(p.tm))) continue;
      const v = !s ? 0 : p.pos === 'D/ST' ? s.dst[key(p.tm)] || 0 : s.pts[String(p.id)] || 0; rows.push({ tid, p, pts: Math.round(v * 10) / 10, line: s && p.pos !== 'D/ST' ? s.lines[String(p.id)] || '' : '' }); }
    return rows.sort((a, b) => b.pts - a.pts);
  }
  // ---- the tournament
  const ROUNDS = [1, 2, 3, 5], NFL_GAMES = { 1: 1, 2: 4, 3: 2, 5: 1 }, FIELD = { 2: 8, 3: 4, 5: 2 }; // (the next round is drawn once all its NFL games are set)
  const EXP = { QB: 17, RB: 10, WR: 10, TE: 7, K: 8, 'D/ST': 7 }; // (a night's points from a starter, for the odds; a bench player's is less)
  const plays = (p, g) => { const k = key(p.tm); return k === g.home.abbr || k === g.away.abbr; };
  const ptsIn = (p, g) => { const s2 = st.scores.get(g.id); return !s2 ? 0 : (p.pos === 'D/ST' ? s2.dst[key(p.tm)] : s2.pts[String(p.id)]) || 0; };
  const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - d : d; };
  function draw(L) {
    const sd = ((API.seeds && API.seeds(L)) || []).map(String), at = (id) => { const i = sd.indexOf(String(id)); return i < 0 ? 99 : i; }, ids = teamIds(L).sort((a, b) => at(a) - at(b)), seed = new Map(ids.map((id, i) => [id, i + 1])), all = [], total = new Map(); let prev = null;
    for (const w of ROUNDS) {
      const gs = st.games.filter((g) => g.week === w).sort((a, b) => a.date - b.date); if (gs.length < NFL_GAMES[w] || (prev && !prev.every((b) => b.fin))) break;
      const has = (id) => rosterOf(L, id).some((p) => gs.some((g) => plays(p, g))); let field = ids.slice(), through = null;
      if (prev) {
        const won = prev.filter((b) => has(b.win.tid)).map((b) => b.win.tid), last = new Map(prev.flatMap((b) => [[b.a.tid, b.a.pts], [b.b.tid, b.b.pts]]));
        const next = ids.filter((id) => !won.includes(id) && has(id)).sort((a, b) => (last.has(b) - last.has(a)) || (last.get(b) || 0) - (last.get(a) || 0) || (total.get(b) || 0) - (total.get(a) || 0) || seed.get(a) - seed.get(b));
        field = won.concat(next).slice(0, FIELD[w]); through = new Set(won);
      }
      if (field.length % 2) field.pop(); if (field.length < 2) break; field.sort((a, b) => seed.get(a) - seed.get(b));
      const side = (id) => { const ps = rosterOf(L, id).filter((p) => gs.some((g) => plays(p, g))); let pts = 0, left = 0, ex = 0, va = 0, best = null;
        for (const p of ps) { const g = gs.find((x) => plays(p, x)), v = g.state === 'pre' ? 0 : ptsIn(p, g), e = (EXP[p.pos] || 5) * (p.bench ? 0.55 : 1), k = g.state === 'post' ? 0 : g.state === 'in' ? 0.5 : 1; pts += v; if (k) left++; ex += e * k; va += ((e * 0.75 + 2.5) ** 2) * k; if (g.state !== 'pre' && (!best || v > best.pts)) best = { p, pts: Math.round(v * 10) / 10, line: p.pos === 'D/ST' ? '' : ((st.scores.get(g.id) || { lines: {} }).lines[String(p.id)] || '') }; }
        return { tid: id, seed: seed.get(id), n: ps.length, left, pts: Math.round(pts * 10) / 10, best, ex, va, games: gs.filter((g) => ps.some((p) => plays(p, g))), wild: !!through && !through.has(id) }; };
      const bs = []; for (let i = 0; i < field.length / 2; i++) { const a = side(field[i]), b = side(field[field.length - 1 - i]), own = [...new Set(a.games.concat(b.games))];
        const fin = gs.every((g) => own.includes(g) ? g.state === 'post' && st.scores.has(g.id) : true) && (own.length > 0 || gs.every((g) => g.state === 'post')), win = !fin ? null : b.pts > a.pts ? b : a; // (level: the better season goes through)
        bs.push({ id: `bowl:${w}:${i}`, week: w, round: ROUND[w], a, b, fin, win, lose: win ? (win === a ? b : a) : null, started: own.some((g) => g.state !== 'pre'), live: own.some((g) => g.state === 'in'), left: a.left + b.left,
          wp: win ? (win === a ? 100 : 0) : Math.max(1, Math.min(99, 100 * cdf((a.pts + a.ex - b.pts - b.ex) / Math.sqrt(a.va + b.va + 1)))), end: own.length ? Math.max(...own.map((g) => g.date)) + 3.4 * 3600000 : 0 }); }
      // (each with an NFL game of its own, as far as they go: the one with the most of its players)
      const fit = bs.flatMap((b) => gs.map((g) => ({ b, g, n: [b.a, b.b].reduce((t, x) => t + rosterOf(L, x.tid).filter((p) => plays(p, g)).length, 0) }))).sort((x, y) => y.n - x.n || x.g.date - y.g.date), used = new Set();
      for (const f of fit) if (!f.b.g && !used.has(f.g.id)) { f.b.g = f.g; used.add(f.g.id); } for (const b of bs) if (!b.g) { b.g = gs[0]; b.shared = true; }
      for (const b of bs) for (const x of [b.a, b.b]) total.set(x.tid, (total.get(x.tid) || 0) + x.pts);
      all.push(bs); prev = bs;
    }
    return all;
  }
  const drawn = new Map(); // (worked out again only when a score or a roster has changed)
  function rounds(L) { const k = [st.v, teamIds(L).length, ((API.seeds && API.seeds(L)) || []).join()].join('|'), was = drawn.get(L.id); if (was && was.k === k) return was.r; const r2 = draw(L); drawn.set(L.id, { k, r: r2 }); return r2; }
  const bowls = (L) => { const r2 = rounds(L); return r2[r2.length - 1] || []; }, everyBowl = (L) => rounds(L).flat();
  const matchup = (L, g) => everyBowl(L).find((b) => b.g.id === g.id && !b.shared) || null; // (the bowl staged with an NFL game, if it has one)
  const champion = (L) => { const b = everyBowl(L).find((x) => x.week === 5); return b && b.fin ? b : null; };
  // each team's bowl record (wins and losses in finished bowls)
  function records(L) { const r = new Map(), get = (tid) => { if (!r.has(tid)) r.set(tid, { w: 0, l: 0 }); return r.get(tid); };
    for (const b of everyBowl(L)) if (b.fin) { get(b.win.tid).w++; get(b.lose.tid).l++; } return r; }
  // each team's players still in it, by NFL team ({ tid, alive: [{ abbr, n, logo }], out: n })
  function alive(L) {
    const gone = out(), teams = new Map(); for (const g of st.games) for (const s2 of [g.home, g.away]) teams.set(s2.abbr, s2);
    return teamIds(L).map((tid) => { const by = new Map(); let dead = 0;
      for (const p of rosterOf(L, tid)) { const ab = key(p.tm); if (!teams.has(ab)) continue; if (gone.has(ab)) { dead++; continue; } by.set(ab, (by.get(ab) || 0) + 1); }
      return { tid, alive: [...by].map(([abbr, n]) => ({ abbr, n, logo: teams.get(abbr).logo, color: teams.get(abbr).color })).sort((a, b) => b.n - a.n), n: [...by.values()].reduce((t, x) => t + x, 0), dead }; })
      .sort((a, b) => b.n - a.n);
  }
  // bowl headlines for the rundown and ticker: winners, big games, last players standing (newest first)
  function news(L, name) {
    const outN = everyBowl(L).filter((b) => b.fin).map((b) => ({ ts: b.end, priority: 3, head: `${name(b.win.tid)} win ${name(null, null, b)}`, body: `${b.win.pts.toFixed(1)}–${b.lose.pts.toFixed(1)} over ${name(b.lose.tid)}.`, tid: b.win.tid })), fin = st.games.filter((g) => g.state !== 'pre').sort((a, b) => a.date - b.date), seen = new Set();
    for (const g of fin) { const ts = g.state === 'post' ? g.date + 3.4 * 3600000 : Date.now() - 60000, top = inGame(L, g)[0];
      if (top && top.pts >= 15) outN.push({ ts: ts - 1000, priority: top.pts >= 25 ? 3 : 2, head: `${top.p.n}: ${top.pts}`, body: `${g.state === 'in' ? 'So far in' : 'In'} ${name(null, g)} for ${name(top.tid)}${top.line ? ` (${top.line})` : ''}.`, tid: top.tid });
      if (g.state === 'post' && g.week < 5) { const lost = g.home.winner ? g.away.abbr : g.home.abbr, gone = new Set(fin.filter((x) => x.state === 'post' && x.date <= g.date).map((x) => (x.home.winner ? x.away.abbr : x.home.abbr)));
        for (const tid of teamIds(L)) { if (seen.has(tid)) continue; const nfl = rosterOf(L, tid).map((p) => key(p.tm)).filter((ab) => st.games.some((x) => x.home.abbr === ab || x.away.abbr === ab));
          if (nfl.includes(lost) && nfl.every((ab) => gone.has(ab))) { seen.add(tid); outN.push({ ts: ts - 2000, priority: 2, head: `${name(tid)} are out of players`, body: `Their last player standing went out with ${lost}.`, tid }); } } } }
    return outN.sort((a, b) => b.ts - a.ts);
  }
  const done = () => { const sb = st.games.find((g) => g.week === 5); return !!(sb && sb.state === 'post'); };
  const sbDate = () => { const sb = st.games.find((g) => g.week === 5); return sb ? sb.date : null; };

  const API = {
    test: TEST, get games() { return st.games; }, get ready() { return st.at > 0; },
    yearFor: (L) => TEST || (L && L.year), refresh, board, bowls, rounds, champion, inGame, ptsFor, done, scoreGame, matchup, records, alive, news,
    // bowl season runs from the end of both fantasy seasons until a week after the Super Bowl
    window: () => { const d = sbDate(); return TEST ? true : !d || Date.now() < d + 7 * 86400000; },
  };
  window.DeskBowl = API;
})();
