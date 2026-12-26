// Bowl season: after both fantasy seasons end, each league plays a points race through the NFL playoffs. Every player on a
// team's final roster (starters and bench, from its last fantasy week) scores in every playoff game he plays, it all adds
// up, and the most points after the Super Bowl wins. There are no matchups: once a team's players are out, its total stands.
//   Byes     A player whose NFL team has the first-round bye gets his season average for that week, once he plays in the
//            Divisional round. (Someone hurt, or who never gets on the field, doesn't.)
//   Nights   Every NFL playoff game is a night at one of our stadiums. The two teams with the most riding on it are its
//            featured teams, both visitors (close calls go to whoever has been featured least). Nobody wins or loses a night.
//   Sites    The stadiums are handed out before it all starts, by where each team finished: the league champion's gets the
//            Super Bowl, 2nd and 3rd the Conference round, 4th to 7th the Divisional, the rest a Wild Card game, and a draw
//            among 4th to 7th fills what's left. Set by the season and the league, so it's the same everywhere and never changes. Hosting is
//            worth nothing in points. A team can land in its own stadium (a home bowl).
//   Awards   The best score in each of the first three rounds wins that round's bowl. (Bye points don't count for these.)
//   Odds     The rest of the playoffs, played out a few thousand times from each player's season average.
// The poller is off by then, so everything is scored here in the browser from ESPN's public box scores, by each league's own
// rules (RULES: worked out from the points both leagues gave in weeks 13-15 of 2026. Family's are ESPN's standard PPR.
// Branford's players match to the tenth; its team defenses get extras we can only estimate, within about a point).
// Finished games are read once and kept.
// Test with ?bowl=2025 (last season's playoffs, with every league treated as over), and &bowlat=2026-01-11T21:00Z to see
// them as they stood at that moment (a game being played counts in full).
(function () {
  const SB = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard', SUM = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary';
  const FIX = { WAS: 'WSH', JAC: 'JAX' }, key = (a) => { const k = String(a || '').toUpperCase(); return FIX[k] || k; };
  const qp = new URLSearchParams(location.search), TEST = qp.get('bowl') ? Number(qp.get('bowl')) : null, AT = TEST && Date.parse(qp.get('bowlat') || '') || null;
  const ROUND = { 1: 'Wild Card', 2: 'Divisional', 3: 'Conference', 5: 'Super Bowl' }, ROUNDS = [1, 2, 3, 5], NFL_GAMES = { 1: 6, 2: 4, 3: 2, 5: 1 }, OVER = 3.4 * 3600000;
  const AFC = new Set('BAL BUF CIN CLE DEN HOU IND JAX KC LAC LV MIA NE NYJ PIT TEN'.split(' ')), real = (ab) => !!ab && !/^(AFC|NFC|TBD)$/.test(ab);
  const st = { year: null, games: [], teams: new Map(), byes: new Set(), scores: new Map(), at: 0, busy: null, v: 0 };
  const store = (y) => { try { return JSON.parse(localStorage.getItem('deskBowl2:' + y) || '{}'); } catch (e) { return {}; } };
  const save = (y, o) => { try { localStorage.removeItem('deskBowl:' + y); localStorage.setItem('deskBowl2:' + y, JSON.stringify(o)); } catch (e) { /* (fine: it's read again next time) */ } };
  const r1 = (v) => Math.round(v * 10) / 10;

  // ---- one game's stats from its box score: { p: { athleteId: {...} }, d: { ABBR: {...} } }
  function readGame(sum) {
    const P = {}, D = {}, names = {}, box = (sum.boxscore && sum.boxscore.players) || [], tm = box.map((t) => key(t.team && t.team.abbreviation)), opp = (ab) => tm.find((x) => x !== ab);
    const comp = (sum.header && sum.header.competitions && sum.header.competitions[0]) || {}, score = {}; for (const c of comp.competitors || []) score[key(c.team && c.team.abbreviation)] = Number(c.score || 0);
    for (const ab of tm) D[ab] = { sk: 0, int: 0, fr: 0, td: 0, sf: 0, blk: 0, pd: 0, tk: 0, ff: 0, pa: score[opp(ab)] || 0, ya: 0 };
    for (const t of (sum.boxscore && sum.boxscore.teams) || []) { const o = opp(key(t.team && t.team.abbreviation)), y = (t.statistics || []).find((s) => s.name === 'totalYards'); if (y && D[o]) D[o].ya = Number(y.displayValue) || 0; }
    box.forEach((t, ti) => { const ab = tm[ti], d = D[ab], nm = (names[ab] = names[ab] || {});
      for (const s of t.statistics || []) { const ks = s.keys || [], at = (a, k) => { const i = ks.indexOf(k); return i < 0 ? '' : String(a.stats[i]); }, v = (a, k) => parseFloat(at(a, k)) || 0, two = (a, k) => at(a, k).split('/').map((x) => Number(x) || 0);
        for (const a of s.athletes || []) { if (!a.athlete || !a.athlete.id) continue; const o = P[a.athlete.id] || (P[a.athlete.id] = {}), add = (k, n) => { if (n) o[k] = (o[k] || 0) + n; }; nm[String(a.athlete.displayName || '')] = String(a.athlete.id);
          if (s.name === 'passing') { add('py', v(a, 'passingYards')); add('ptd', v(a, 'passingTouchdowns')); add('pi', v(a, 'interceptions')); }
          else if (s.name === 'rushing') { add('ry', v(a, 'rushingYards')); add('rtd', v(a, 'rushingTouchdowns')); }
          else if (s.name === 'receiving') { add('rec', v(a, 'receptions')); add('cy', v(a, 'receivingYards')); add('ctd', v(a, 'receivingTouchdowns')); }
          else if (s.name === 'fumbles') { const n = v(a, 'fumblesLost'); add('fl', n); if (D[opp(ab)]) D[opp(ab)].fr += n; }
          else if (s.name === 'defensive') { d.sk += v(a, 'sacks'); d.pd += v(a, 'passesDefended'); d.tk += v(a, 'totalTackles'); }
          else if (s.name === 'interceptions') d.int += v(a, 'interceptions');
          else if (s.name === 'kickReturns') add('ktd', v(a, 'kickReturnTouchdowns'));
          else if (s.name === 'puntReturns') add('ktd', v(a, 'puntReturnTouchdowns'));
          else if (s.name === 'kicking') { const [fm, fa] = two(a, 'fieldGoalsMade/fieldGoalAttempts'), [xm, xa] = two(a, 'extraPointsMade/extraPointAttempts'); add('fm', fm); add('fa', fa); add('xm', xm); add('xx', xa - xm); o.fg = []; } } } });
    const who = (n) => { for (const ab in names) if (names[ab][n]) return names[ab][n]; return null; }, bare = (s) => s.replace(/ (Jr\.?|Sr\.?|II|III|IV|V)$/, '').toLowerCase();
    const short = (ab, s) => { const m = /^([A-Z])[A-Za-z']*\.\s?(.+)$/.exec(s), l = m ? Object.keys(names[ab] || {}).filter((n) => n[0] === m[1] && bare(n.slice(n.indexOf(' ') + 1)) === bare(m[2])) : []; return l.length ? names[ab][l.find((n) => P[names[ab][n]].rec) || l[0]] : null; };
    // the plays: catches that made a first down, forced fumbles, blocked kicks
    const seen = new Set(), dr = sum.drives || {}; for (const dv of (dr.previous || []).concat(dr.current ? [dr.current] : [])) { const ab = key(dv.team && dv.team.abbreviation), o = D[opp(ab)];
      for (const p of dv.plays || []) { const tx = String(p.text || ''), ty = (p.type && p.type.text) || ''; if (seen.has(p.id) || /no play/i.test(tx)) continue; seen.add(p.id); if (o && /block/i.test(ty)) o.blk++; if (o && /FUMBLES/.test(tx)) o.ff++;
        if (/Pass Reception|Passing Touchdown/i.test(ty) && p.start && (p.statYardage >= p.start.distance || /touchdown/i.test(ty))) { const m = / pass [^.]*?\bto ([A-Z][A-Za-z']*\.\s?(?:St\. )?[A-Z][A-Za-z'-]*(?: (?:Jr\.|Sr\.|II|III|IV))?)/.exec(tx), id = m && short(ab, m[1]); if (id) P[id].fd = (P[id].fd || 0) + 1; } } }
    for (const p of sum.scoringPlays || []) { const t = String(p.text || ''), ty = (p.type && p.type.text) || '', put = (n, k, val) => { const id = n && who(n); if (id) (P[id][k] = P[id][k] || []).push(val); }, ab = key(p.team && p.team.abbreviation); let m;
      if ((m = /^(.+?) (\d+) Yd Field Goal/i.exec(t))) { const id = who(m[1]); if (id && P[id].fg) P[id].fg.push(+m[2]); }
      else if ((m = /^(.+?) (\d+) Yd pass from (.+?)(?: \(|$)/i.exec(t))) { put(m[1], 'far', +m[2]); put(m[3], 'far', +m[2]); } else if ((m = /^(.+?) (\d+) Yd (?:Rush|Run)/i.exec(t))) put(m[1], 'far', +m[2]);
      if ((m = /\((.+?) Pass to (.+?) for Two-Point Conversion/i.exec(t)) || (m = /\((.+?) (?:Run|Rush) for Two-Point Conversion/i.exec(t))) for (const n of m.slice(1)) put(n, 'two', 1);
      if (/safety/i.test(t + ty)) { if (D[ab]) D[ab].sf++; } else if (D[ab] && (/interception|fumble|blocked|(kickoff|punt) return/i.test(ty) || /return of blocked/i.test(t))) D[ab].td++; }
    return { p: P, d: D };
  }
  // ---- each league's scoring
  const PPR = { far: () => 0, extra: () => 0, xmiss: 0, miss: -1, dst: () => 0 };
  const RULES = { league1: { xmiss: -1, miss: 0, far: (y) => (y >= 50 ? 3 : y >= 40 ? 1 : 0),
    extra: (o) => 0.25 * (o.fd || 0) + (o.py >= 400 ? 4 : o.py >= 300 ? 2 : 0) + (o.ry >= 200 ? 5 : o.ry >= 100 ? 2 : 0) + (o.cy >= 200 ? 5 : o.cy >= 100 ? 2 : 0),
    dst: (d) => d.sk + d.ff + d.fr + 0.5 * d.pd + 0.5 * Math.floor(d.tk / 10) } }, rules = (L) => RULES[L.slug] || PPR;
  function score(o, R) { const n = (k) => o[k] || 0;
    return n('py') * 0.04 + n('ptd') * 4 - n('pi') * 2 + (n('ry') + n('cy')) * 0.1 + (n('rtd') + n('ctd') + n('ktd')) * 6 + n('rec') - n('fl') * 2 + 2 * (o.two || []).length + R.extra(o) + (o.far || []).reduce((t, y) => t + R.far(y), 0)
      + (o.fg || []).reduce((t, y) => t + (y >= 50 ? 5 : y >= 40 ? 4 : 3), 0) + n('xm') + n('xx') * R.xmiss + (n('fa') - n('fm')) * R.miss; }
  function scoreD(d, R) { const a = d.pa, y = d.ya; return d.sk + 2 * (d.int + d.fr + d.sf + d.blk) + 6 * d.td + (a === 0 ? 5 : a <= 6 ? 4 : a <= 13 ? 3 : a <= 17 ? 1 : a <= 27 ? 0 : a <= 34 ? -1 : a <= 45 ? -3 : -5)
      + (y < 100 ? 5 : y < 200 ? 3 : y < 300 ? 2 : y < 350 ? 0 : y < 400 ? -1 : y < 450 ? -3 : y < 500 ? -5 : y < 550 ? -6 : -7) + R.dst(d); }
  const pl = (n, w) => `${n} ${w}`;
  const lineOf = (o) => [o.py ? `${o.py} pass yds${o.ptd ? `, ${o.ptd} TD` : ''}${o.pi ? `, ${o.pi} INT` : ''}` : '', o.ry || o.rtd ? `${o.ry || 0} rush yds${o.rtd ? `, ${o.rtd} TD` : ''}` : '', o.rec ? `${pl(o.rec, o.rec === 1 ? 'catch' : 'catches')}, ${o.cy || 0} yds${o.ctd ? `, ${o.ctd} TD` : ''}` : '', o.fa ? `${o.fm || 0}/${o.fa} FG` : '', o.fl ? `${o.fl} fumble${o.fl > 1 ? 's' : ''} lost` : ''].filter(Boolean).join(' · ');

  async function load(year) {
    const out = [], teams = new Map(), second = new Set();
    for (const w of ROUNDS) { try { const j = await (await fetch(`${SB}?dates=${year}&seasontype=3&week=${w}`)).json();
      for (const e of j.events || []) { const c = (e.competitions && e.competitions[0]) || {}, side = (ha) => { const t = (c.competitors || []).find((x) => x.homeAway === ha) || {}; const tm = t.team || {};
          return { abbr: key(tm.abbreviation), name: tm.shortDisplayName || tm.displayName || '', color: tm.color ? '#' + tm.color : '#666', logo: tm.logo || '', score: Number(t.score || 0), winner: !!t.winner }; };
        const es = e.status || {}, state = es.type && es.type.state, g = { id: String(e.id), week: w, round: ROUND[w], date: Date.parse(e.date), state, detail: es.type && es.type.shortDetail, home: side('home'), away: side('away'), rem: state === 'post' ? 0 : state === 'in' ? Math.max(0.03, Math.min(1, ((4 - Math.min(4, es.period || 1)) * 900 + (Number(es.clock) || 0)) / 3600)) : 1 };
        for (const t of [g.home, g.away]) if (real(t.abbr)) { if (!teams.has(t.abbr)) teams.set(t.abbr, t); if (w === 2) second.add(t.abbr); } out.push(g); } } catch (e) { /* (a week not out yet) */ } }
    // (which game of its round it is, by kickoff, counting the ones whose teams aren't known yet: that's what a stadium is given)
    for (const w of ROUNDS) out.filter((g) => g.week === w).sort((a, b) => a.date - b.date || Number(a.id) - Number(b.id)).forEach((g, i) => { g.slot = i; });
    const ok = out.filter((g) => real(g.home.abbr) && real(g.away.abbr)), first = new Set(ok.filter((g) => g.week === 1).flatMap((g) => [g.home.abbr, g.away.abbr]));
    // (the byes: in the second round without a game in the first. ESPN lists them there as soon as they're known)
    const byes = new Set(first.size >= 12 ? [...second].filter((ab) => !first.has(ab)) : []); let games = ok;
    if (AT) { for (const g of ok) if (g.date + 3.3 * 3600000 > AT) { g.state = g.date > AT ? 'pre' : 'in'; g.rem = g.state === 'pre' ? 1 : 0.5; g.home.winner = g.away.winner = false; if (g.state === 'pre') g.home.score = g.away.score = 0; }
      games = ok.filter((g) => !ok.some((x) => x.week < g.week && x.state !== 'post')); } // (nobody's in the next round yet)
    return { games: games.sort((a, b) => a.date - b.date), teams, byes };
  }

  // refresh: the schedule, then each finished or live game's box score (finished ones once, from storage after that)
  async function refresh(year) {
    if (st.busy) return st.busy;
    st.busy = (async () => {
      if (st.year !== year) { st.year = year; st.scores = new Map(); }
      const r = await load(year); if (r.games.length || !st.games.length) { st.games = r.games; st.teams = r.teams; st.byes = r.byes; }
      const kept = store(year), todo = []; for (const g of st.games) { if (g.state === 'pre') continue; if (g.state === 'post' && kept[g.id]) st.scores.set(g.id, kept[g.id]); else todo.push(g); }
      await Promise.all(todo.map(async (g) => { try { const s = readGame(await (await fetch(`${SUM}?event=${g.id}`)).json()); st.scores.set(g.id, s); if (g.state === 'post') kept[g.id] = s; } catch (e) { /* (next time) */ } }));
      if (todo.some((g) => g.state === 'post' && kept[g.id])) save(year, kept);
      st.at = Date.now(); st.v++;
    })().finally(() => { st.busy = null; });
    return st.busy;
  }

  // ---- the final rosters: every player on each team's last fantasy week (bench too)
  const rosterOf = (L, tid) => (L.lineups.get(tid) || L.lineups.get(String(tid)) || []), teamIds = (L) => [...L.lineups.keys()].filter((id) => !L.teams || L.teams[id]);
  const plays = (p, g) => { const k = key(p.tm); return k === g.home.abbr || k === g.away.abbr; }, isD = (p) => p.pos === 'D/ST', seeds = (L) => ((API.seeds && API.seeds(L)) || []).map(String);
  const statOf = (p, g) => { const s = g.state === 'pre' ? null : st.scores.get(g.id); return !s ? null : isD(p) ? s.d[key(p.tm)] || null : s.p[String(p.id)] || null; }, ptsIn = (L, p, g) => { const o = statOf(p, g); return !o ? 0 : isD(p) ? scoreD(o, rules(L)) : score(o, rules(L)); };
  // what a player usually scores (his season average in this league; a guess by position without one), and what to expect from him
  const GUESS = { QB: 14, RB: 7, WR: 7, TE: 5, K: 7, 'D/ST': 6 }, hurt = (p) => !TEST && /^(OUT|INJURY_RESERVE|SUSPENSION)$/.test(p.inj || ''), avgOf = (L, p) => { const a = API.avgs && API.avgs(L); return a && a.has(String(p.id)) ? a.get(String(p.id)) : (GUESS[p.pos] || 5) * 0.6; }, expect = (L, p) => avgOf(L, p) * (hurt(p) ? 0.1 : 1);
  // memory: worked out again only when a score, a roster or the averages have changed
  const kept = new Map(); function memo(L, name, fn) { const a = API.avgs && API.avgs(L), k = [st.v, teamIds(L).map((id) => rosterOf(L, id).length).join(), seeds(L).join(), a ? a.size : 0].join('|'), id = L.id + '|' + name, was = kept.get(id); if (was && was.k === k) return was.r; const r = fn(); kept.set(id, { k, r }); return r; }

  // The playoffs as they stood at a moment (nothing after it has happened): how the daily moves are worked out
  function asOf(t) { if (t == null) return st.games; const gs = st.games.map((g) => (g.date < t ? g : { ...g, state: 'pre', rem: 1, home: { ...g.home, score: 0, winner: false }, away: { ...g.away, score: 0, winner: false } })); return gs.filter((g) => !gs.some((x) => x.week < g.week && x.state !== 'post')); }
  const beaten = (gs) => new Set(gs.filter((g) => g.state === 'post').map((g) => (g.home.winner ? g.away.abbr : g.away.winner ? g.home.abbr : '')));
  // a player's bye: null, or { pts, state: 'waiting' | 'in' | 'lost' }
  function byeOf(L, p, gs) { const ab = key(p.tm); if (!st.byes.has(ab)) return null; const g = gs.find((x) => x.week === 2 && plays(p, x)), pts = avgOf(L, p); return !g || g.state === 'pre' ? { pts, state: 'waiting' } : statOf(p, g) ? { pts, state: 'in', g } : { pts, state: g.state === 'post' && st.scores.has(g.id) ? 'lost' : 'waiting' }; }
  function table(L, gs) {
    const gone = beaten(gs), sd = seeds(L), at = (id) => { const i = sd.indexOf(String(id)); return i < 0 ? 99 : i; };
    const rows = teamIds(L).map((tid) => { let pts = 0, best = null, alive = 0, bye = 0, wait = 0, byes = 0; const by = { 1: 0, 2: 0, 3: 0, 5: 0 }, star = {};
      for (const p of rosterOf(L, tid)) { const ab = key(p.tm); let own = 0; for (const g of gs) if (plays(p, g)) { const v = ptsIn(L, p, g); own += v; by[g.week] += v; if (!star[g.week] || v > star[g.week].pts) star[g.week] = { p, pts: r1(v), line: isD(p) ? '' : lineOf(statOf(p, g) || {}) }; }
        const b = byeOf(L, p, gs); if (b && b.state === 'in') { own += b.pts; bye += b.pts; } else if (b && b.state === 'waiting' && !hurt(p)) { wait += b.pts; byes++; }
        pts += own; if (!best || own > best.pts) best = { p, pts: r1(own) }; if (st.teams.has(ab) && !gone.has(ab)) alive++; }
      for (const w of ROUNDS) by[w] = r1(by[w]); return { tid, pts: r1(pts), best: best && best.pts > 0 ? best : null, alive, bye: r1(bye), wait: r1(wait), byes, by, star }; }).sort((a, b) => b.pts - a.pts || at(a.tid) - at(b.tid)); // (level: the better season)
    rows.forEach((r, i) => { r.rank = i + 1; }); return rows;
  }
  const board = (L) => memo(L, 'board', () => table(L, st.games)), done = () => { const sb = st.games.find((g) => g.week === 5); return !!(sb && sb.state === 'post' && st.scores.has(sb.id)); }, sbDate = () => { const sb = st.games.find((g) => g.week === 5); return sb ? sb.date : null; };

  // our players in one game, per fantasy team, with their points in it
  function inGame(L, g) { const rows = []; for (const tid of teamIds(L)) for (const p of rosterOf(L, tid)) if (plays(p, g)) rows.push({ tid, p, pts: r1(ptsIn(L, p, g)), line: isD(p) ? '' : lineOf(statOf(p, g) || {}) }); return rows.sort((a, b) => b.pts - a.pts); }

  // ---- the stadiums: [{ week, slot (which game of the round), tid, place (where they finished), draw, nth (their second?) }], Wild Card first
  const finish = (L) => { const l = ((API.finish && API.finish(L)) || []).map(String), ids = teamIds(L); return ids.slice().sort((a, b) => { const x = l.indexOf(String(a)), y = l.indexOf(String(b)); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); }); };
  function sites(L) { return memo(L, 'sites:' + finish(L).join(), () => { const order = finish(L), N = order.length; if (N < 7) return [];
    let s = 7; for (const c of `${st.year}|${L.id}`) s = (s * 31 + c.charCodeAt(0)) % 2147483647; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, mix = (l) => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }; for (let i = 0; i < 5; i++) rnd();
    const at = (i, week, slot) => ({ week, slot, tid: order[i], place: i + 1, draw: false, nth: 1 }), rest = order.slice(7, 13).map((_, i) => i + 7), extra = mix([3, 4, 5, 6]).slice(0, 6 - rest.length).map((i) => ({ i, draw: true }));
    const wild = mix(rest.map((i) => ({ i })).concat(extra)).slice(0, 6).map((q, slot) => ({ ...at(q.i, 1, slot), draw: !!q.draw })), out = wild.concat([3, 4, 5, 6].map((i, k) => at(i, 2, k)), [1, 2].map((i, k) => at(i, 3, k)), at(0, 5, 0));
    const n = new Map(); for (const x of out) { n.set(x.tid, (n.get(x.tid) || 0) + 1); x.nth = n.get(x.tid); } return out; }); }

  // ---- the nights: one for each NFL game, at the stadium it was given
  function nights(L) { return memo(L, 'nights', () => { const where = sites(L), seen = new Map(), bd = new Map(board(L).map((r) => [r.tid, r])), n = (m, id) => m.get(id) || 0;
    return st.games.map((g) => { const c = teamIds(L).map((tid) => { const ps = rosterOf(L, tid).filter((p) => plays(p, g)); return { tid, ps, ex: ps.reduce((t, p) => t + expect(L, p), 0) }; }).sort((a, b) => b.ex - a.ex || bd.get(a.tid).rank - bd.get(b.tid).rank);
      const pick = (l, m) => { const top = l[0], near = l.filter((x) => x.ex > 0 && x.ex >= top.ex * 0.7); return (near.length ? near : l.slice(0, 1)).slice().sort((x, y) => n(m, x.tid) - n(m, y.tid) || y.ex - x.ex)[0]; };
      const site = where.find((x) => x.week === g.week && x.slot === g.slot) || null; let a = pick(c, seen); seen.set(a.tid, n(seen, a.tid) + 1); let b = pick(c.filter((x) => x !== a), seen); seen.set(b.tid, n(seen, b.tid) + 1); if (site && b.tid === site.tid) [a, b] = [b, a]; /* (in their own stadium: the home side) */
      const side = (x) => { const r = bd.get(x.tid), l = x.ps.map((p) => ({ p, pts: r1(ptsIn(L, p, g)), line: isD(p) ? '' : lineOf(statOf(p, g) || {}) })).sort((q, z) => z.pts - q.pts); return { tid: x.tid, n: x.ps.length, ex: x.ex, left: g.state === 'post' ? 0 : x.ps.length, pts: r1(x.ps.reduce((t, p) => t + ptsIn(L, p, g), 0)), tot: r.pts, rank: r.rank, best: g.state !== 'pre' && l[0] && l[0].pts > 0 ? l[0] : null }; }, A = side(a), B = side(b), ea = Math.max(0, A.pts) + A.ex * g.rem, eb = Math.max(0, B.pts) + B.ex * g.rem;
      // (who's in the stands: every team with a player in this game, the two featured teams first)
      const house = c.filter((x) => x.ps.length).sort((x, y) => (y === a) - (x === a) || (y === b) - (x === b) || y.ps.length - x.ps.length).map((x) => { const r = bd.get(x.tid); return { tid: x.tid, n: x.ps.length, pts: r1(x.ps.reduce((t, p) => t + ptsIn(L, p, g), 0)), tot: r.pts, rank: r.rank }; });
      return { id: `bowl:${g.id}`, show: true, site, homeBowl: !!site && a.tid === site.tid, house, week: g.week, round: g.round, g, a: A, b: B, fin: g.state === 'post' && st.scores.has(g.id), started: g.state !== 'pre', live: g.state === 'in', left: A.left + B.left, share: Math.max(20, Math.min(80, 100 * (ea + 4) / (ea + eb + 8))), end: g.date + OVER }; }); }); }
  const nightOf = (L, g) => nights(L).find((b) => b.g.id === String(g.id)) || null;
  // the nights that count right now: this round's (the last one played, between rounds)
  const now = (L) => { const l = nights(L), w = l.length ? Math.max(...l.map((b) => b.week)) : 0; return l.filter((b) => b.week === w); };

  // ---- each round's bowl (best score in it), and the season's champion
  function awards(L) { return memo(L, 'awards', () => [1, 2, 3].flatMap((w) => { const gs = st.games.filter((g) => g.week === w); if (gs.length < NFL_GAMES[w] || !gs.every((g) => g.state === 'post' && st.scores.has(g.id))) return [];
    const rows = board(L).slice().sort((a, b) => b.by[w] - a.by[w]), s = (r) => ({ tid: r.tid, pts: r.by[w], tot: r.pts, best: r.star[w] && r.star[w].pts > 0 ? r.star[w] : null, left: 0, n: 0 }), a = s(rows[0]), b = s(rows[1]);
    return [{ id: `bowl:award${w}`, award: true, week: w, round: ROUND[w], a, b, win: a, lose: b, top: rows.slice(0, 3).map(s), fin: true, started: true, live: false, left: 0, end: Math.max(...gs.map((g) => g.date)) + OVER }]; })); }
  function champion(L) { if (!done()) return null; return memo(L, 'champ', () => { const rows = board(L), s = (r) => ({ tid: r.tid, pts: r.pts, tot: r.pts, best: r.best && { ...r.best, line: '' }, left: 0, n: 0 }), a = s(rows[0]), b = s(rows[1]); return { id: 'bowl:champ', champ: true, week: 5, round: 'Super Bowl', a, b, win: a, lose: b, row: rows[0], fin: true, started: true, live: false, left: 0, end: sbDate() + OVER }; }); }
  const find = (L, id) => nights(L).concat(awards(L), champion(L) || []).find((b) => b.id === id) || null;

  // ---- who can still win: the rest of the playoffs, played out a few thousand times. NFL games not started are even money, live
  // ones lean to the team ahead; everybody still playing scores around his season average, night to night. The same score always gives the
  // same answer. root: for each game still to finish, each team's chance if the home team wins it, and if it doesn't.
  const SIMS = 2400, NORM = (() => { let s = 9; const u = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; return Array.from({ length: 4096 }, () => Math.sqrt(-2 * Math.log(u())) * Math.cos(6.283185 * u())); })();
  function simulate(L, gs) {
    const wk1 = gs.filter((g) => g.week === 1); if (wk1.length < NFL_GAMES[1]) return null; const rows = table(L, gs), ids = rows.map((r) => r.tid), N = ids.length, base = rows.map((r) => r.pts), gone = beaten(gs), form = new Map();
    const all = [...new Set(wk1.flatMap((g) => [g.home.abbr, g.away.abbr]).concat([...st.byes]))];
    for (const ab of all) form.set(ab, ids.map((id, i) => { let m = 0, v = 0, b = 0; for (const p of rosterOf(L, id)) if (key(p.tm) === ab) { const e = expect(L, p); m += e; v += (e * 0.5 + 1.5) ** 2; const y = byeOf(L, p, gs); if (y && y.state === 'waiting' && !hurt(p)) b += y.pts; } return { i, m, sd: Math.sqrt(v), b, any: m > 0 }; }).filter((x) => x.any));
    let s = 77, k = 0; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, norm = () => NORM[(k = (k + 1 + (s & 7)) & 4095)], wins = new Float64Array(N), open = gs.filter((g) => g.state !== 'post'), root = new Map(open.map((g) => [g.id, { h: new Float64Array(N), a: new Float64Array(N), nh: 0, na: 0 }])), T = new Float64Array(N), playedBye = (ab) => gs.some((g) => g.week === 2 && g.state !== 'pre' && (g.home.abbr === ab || g.away.abbr === ab));
    const turn = (ab, rem, w) => { for (const f of form.get(ab) || []) { T[f.i] += Math.max(-3, f.m * rem + f.sd * Math.sqrt(rem) * norm()); if (w === 2 && f.b && !playedBye(ab)) T[f.i] += f.b; } };
    for (let n = 0; n < SIMS; n++) { for (let i = 0; i < N; i++) T[i] = base[i]; const took = []; let alive = new Set(all);
      for (const w of ROUNDS) { const set = gs.filter((g) => g.week === w), out = new Set();
        if (set.length === NFL_GAMES[w]) for (const g of set) { if (g.state === 'post') { out.add(g.home.winner ? g.away.abbr : g.home.abbr); continue; } turn(g.home.abbr, g.rem, w); turn(g.away.abbr, g.rem, w);
          const lead = g.home.score - g.away.score, p = 1 / (1 + Math.exp(-lead / (1.2 + 7.5 * Math.sqrt(g.rem)))), h = rnd() < p; out.add(h ? g.away.abbr : g.home.abbr); took.push([g.id, h]); }
        else { const mix = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }, field = [...alive], sides = w === 5 ? [field] : [mix(field.filter((x) => AFC.has(x))), mix(field.filter((x) => !AFC.has(x)))];
          for (const l of sides) for (let i = 0; i + 1 < l.length; i += 2) { turn(l[i], 1, w); turn(l[i + 1], 1, w); out.add(rnd() < 0.5 ? l[i] : l[i + 1]); } }
        for (const x of out) alive.delete(x); }
      let top = 0; for (let i = 1; i < N; i++) if (T[i] > T[top]) top = i; wins[top]++;
      for (const [id, h] of took) { const r = root.get(id); if (h) { r.nh++; r.h[top]++; } else { r.na++; r.a[top]++; } } }
    const pct = (v, n) => (n ? 100 * v / n : 0); return { by: new Map(ids.map((id, i) => [id, pct(wins[i], SIMS)])), root: new Map([...root].map(([id, r]) => [id, new Map(ids.map((t, i) => [t, { h: pct(r.h[i], r.nh), a: pct(r.a[i], r.na) }]))])), gone };
  }
  const etDay = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  // the last day of games with one finished (all of it, so far), and where everybody stood before it
  function lastDay() { const fin = st.games.filter((g) => g.state === 'post' && st.scores.has(g.id)); if (!fin.length) return null; const d = etDay(Math.max(...fin.map((g) => g.date))), gs = st.games.filter((g) => etDay(g.date) === d); return { from: Math.min(...gs.map((g) => g.date)), games: gs, over: gs.every((g) => g.state === 'post'), round: gs[0].round }; }
  const simNow = (L) => memo(L, 'sim', () => (done() ? null : simulate(L, st.games)));
  // everyone's chance to finish first: [{ tid, pct, was, pts, alive, wait }], best first (was: before the last day of games)
  function odds(L) { return memo(L, 'odds', () => { const s = simNow(L); if (!s) return null; const d = lastDay(), b = d ? simulate(L, asOf(d.from)) : null; return board(L).map((r) => ({ tid: r.tid, pct: s.by.get(r.tid), was: b ? b.by.get(r.tid) : null, pts: r.pts, alive: r.alive, wait: r.wait, rank: r.rank })).sort((a, b2) => b2.pct - a.pct || a.rank - b2.rank); }); }
  // which side of an NFL game each team wants: [{ tid, for, n, vs, win, lose }], the most at stake first (teams with nothing in it left out)
  function rooting(L, g) { const s = simNow(L), r = s && s.root.get(g.id); if (!r) return []; const cnt = (id, ab) => rosterOf(L, id).filter((p) => key(p.tm) === ab).length;
    return board(L).map((x) => { const q = r.get(x.tid), nh = cnt(x.tid, g.home.abbr), na = cnt(x.tid, g.away.abbr), d = q.h - q.a, h = Math.abs(d) >= 1.5 ? d > 0 : nh !== na ? nh > na : d >= 0; return { tid: x.tid, for: h ? g.home : g.away, n: h ? nh : na, vs: h ? na : nh, win: h ? q.h : q.a, lose: h ? q.a : q.h, d: Math.abs(d) }; }).filter((x) => x.n + x.vs > 0 || x.d >= 3).sort((a, b) => b.d - a.d || b.n - a.n); }
  // the last day's moves: [{ tid, got, pts, rank, was, lost (players knocked out), bye, best }], most points first
  function recap(L) { return memo(L, 'recap', () => { const d = lastDay(); if (!d) return null; const old = new Map(table(L, asOf(d.from)).map((r) => [r.tid, r])), outs = beaten(d.games);
    const rows = board(L).map((r) => { const w = old.get(r.tid); let best = null; for (const p of rosterOf(L, r.tid)) for (const g of d.games) if (plays(p, g)) { const v = ptsIn(L, p, g); if (!best || v > best.pts) best = { p, pts: r1(v), line: isD(p) ? '' : lineOf(statOf(p, g) || {}) }; }
      return { tid: r.tid, got: r1(r.pts - w.pts), pts: r.pts, rank: r.rank, was: w.pts > 0 || [...old.values()].some((x) => x.pts > 0) ? w.rank : null, lost: rosterOf(L, r.tid).filter((p) => outs.has(key(p.tm))).length, bye: r1(r.bye - w.bye), best: best && best.pts > 0 ? best : null }; }).sort((a, b) => b.got - a.got || a.rank - b.rank); return { ...d, rows }; }); }

  // each team's players still in it, by NFL team ({ tid, alive: [{ abbr, n, logo, bye }], n, dead })
  function alive(L) { const gone = beaten(st.games);
    return teamIds(L).map((tid) => { const by = new Map(); let dead = 0; for (const p of rosterOf(L, tid)) { const ab = key(p.tm); if (!st.teams.has(ab)) continue; if (gone.has(ab)) { dead++; continue; } by.set(ab, (by.get(ab) || 0) + 1); }
      return { tid, alive: [...by].map(([abbr, n]) => ({ abbr, n, logo: st.teams.get(abbr).logo, color: st.teams.get(abbr).color })).sort((a, b) => b.n - a.n), n: [...by.values()].reduce((t, x) => t + x, 0), dead }; }).sort((a, b) => b.n - a.n); }
  // headlines for the rundown and ticker: the bowls won, big games, totals locked in (newest first). name(tid) a team, name(null, b) an award or night
  function news(L, name) { return memo(L, 'news', () => {
    const c = champion(L), outN = awards(L).concat(c || []).map((b) => ({ ts: b.end, priority: 3, head: c === b ? `${name(b.win.tid)} win bowl season` : `${name(b.win.tid)} win ${name(null, b)}`, body: c === b ? `${b.win.pts.toFixed(1)} points, ${r1(b.win.pts - b.lose.pts).toFixed(1)} more than ${name(b.lose.tid)}.` : `Their ${b.win.pts.toFixed(1)} was the round’s best score.`, tid: b.win.tid }));
    for (const g of st.games) { if (g.state === 'pre') continue; const ts = g.state === 'post' ? g.date + OVER : Date.now() - 60000, top = inGame(L, g)[0]; if (top && top.pts >= 15) outN.push({ ts: ts - 1000, priority: top.pts >= 25 ? 3 : 2, head: `${top.p.n}: ${top.pts}`, body: `${g.state === 'in' ? 'So far in' : 'In'} ${g.away.abbr} at ${g.home.abbr}, for ${name(top.tid)}${top.line ? ` (${top.line})` : ''}.`, tid: top.tid });
      if (g.state !== 'post' || g.week === 5) continue; const gone = beaten(st.games.filter((x) => x.date <= g.date)), before = beaten(st.games.filter((x) => x.date < g.date)); for (const r of board(L)) { const ps = rosterOf(L, r.tid).map((p) => key(p.tm)).filter((ab) => st.teams.has(ab)); if (ps.length && ps.every((ab) => gone.has(ab)) && !ps.every((ab) => before.has(ab))) outN.push({ ts: ts - 2000, priority: 2, head: `${name(r.tid)} are locked in at ${r.pts.toFixed(1)}`, body: 'Their last player is out of the playoffs.', tid: r.tid }); } }
    return outN.sort((a, b) => b.ts - a.ts); }); }

  const API = {
    test: TEST, get games() { return st.games; }, get ready() { return st.at > 0; }, get byes() { return st.byes; }, yearFor: (L) => TEST || (L && L.year), refresh, readGame, score, scoreD, rules,
    board, sites, nights, now, nightOf, awards, champion, find, inGame, odds, rooting, recap, alive, news, done, avgOf,
    // bowl season runs from the end of both fantasy seasons until a week after the Super Bowl
    window: () => { const d = sbDate(); return TEST ? true : !d || Date.now() < d + 7 * 86400000; },
  };
  window.DeskBowl = API;
})();
