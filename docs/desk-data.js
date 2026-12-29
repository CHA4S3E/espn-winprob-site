// desk-data.js -- everything the News Desk (desk.html) knows about the world.
//
// Loads every league, keeps the current week fresh (scores, win %, player
// lineups and player events written by the poller, the real NFL scoreboard),
// and turns each refresh into "events": lead changes, upsets, finals, big
// swings, touchdowns... which desk.js puts on air. Read-only, public key only.
(function () {
  'use strict';
  // Event thresholds on the calibrated win % scale (Nov 2026). The calibrated
  // numbers are less extreme, so each old threshold was moved to the value
  // that fires about as often on this season's games (old value in brackets).
  const WP = {
    upsetDog: 30,      // a real underdog: 30% or less going in (a 39% side winning isn't an upset)
    upsetLead: 62,     // ...and now leading at or above this
    upsetDone: 90,     // ...at or above this it's no longer "brewing": the upset is all but done
    finalUpsetDog: 30, // a final counts as an upset only for a real underdog
    scareFav: 70,      // a real favorite (70%+) in trouble
    scareLead: 53,     // ...now down to this (55)
    lock: 91,          // "lock" (97)
    nail: 57,          // nail-biter: leader at or below this (60)
  };
  const { url, anonKey } = window.SUPABASE_CONFIG;
  const sb = window.supabase.createClient(url, anonKey);
  const NFL_SB = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';
  const REG_SEASON_END_BASE = 17;

  // The first page alone (most fit in it), then the rest four at a time. many: there'll be several, so four from the start.
  async function fetchAll(build, many) {
    const page = async (n) => { for (let t = 0; ; t++) { const { data, error } = await build(n * 1000, n * 1000 + 999); if (!error) return data || []; if (t) throw error; await new Promise((r) => setTimeout(r, 900)); } }; // (a busy moment: once more)
    const out = []; for (let n = 0, k = many ? 4 : 1; ; n += k, k = 4) { const got = await Promise.all(Array.from({ length: k }, (_, i) => page(n + i))); for (const g of got) { for (const r of g) out.push(r); if (g.length < 1000) return out; } }
  }
  const optional = async (p) => { try { const r = await p; return r.error ? null : r.data; } catch (e) { return null; } };

  // ------------------------------------------------------------------ state
  const leagues = []; // see loadLeague()
  const listeners = [];
  const emit = (ev) => listeners.forEach((fn) => fn(ev));

  function studioFor(name) { return /family/i.test(name || '') ? 'casual' : 'pro'; }

  // Asking ahead: whatever's going to be wanted is asked for as soon as it's known what to ask, and waits here until its turn.
  // Coming back to the desk, that's all of it at once: which league is in which week is remembered from last time (and if it's
  // moved on since, what was asked for goes unused and the right thing is fetched).
  const pre = new Map(), HINT = 'deskWeek1';
  const start = (key, ask) => { if (!pre.has(key)) { const p = Promise.resolve(ask()); p.catch(() => {}); pre.set(key, { p, at: Date.now() }); } }, take = (key, ask) => { const q = pre.get(key); pre.delete(key); return q && Date.now() - q.at < 45000 ? q.p.catch(() => ask()) : ask(); };
  const ASK = {
    leagues: () => sb.from('leagues').select('id, slug, name, playoff_spots, reseed_weeks').order('name').then((r) => r),
    teams: () => sb.from('teams').select('id, league_id, espn_team_name, team_settings(color, display_name, emoji, logo_url)').then((r) => r),
    latest: (id) => sb.from('snapshot_summary').select('year, week').eq('league_id', id).order('year', { ascending: false }).order('week', { ascending: false }).limit(1).then((r) => r),
    summary: (id, y) => fetchAll((a, b) => sb.from('snapshot_summary').select('year, week, matchup_id, team_id, is_home, actual_score, expected_score, win_prob, all_starters_done, ts, pregame_win_prob, pregame_expected_score').eq('league_id', id).eq('year', y).order('week').range(a, b)),
    schedule: (id, y) => optional(sb.from('schedule').select('week, home_team_id, away_team_id').eq('league_id', id).eq('year', y)),
    scores: (id, y, w, from) => fetchAll((a, b) => { let q = sb.from('snapshots').select('id, matchup_id, team_id, is_home, ts, actual_score, expected_score, win_prob, all_starters_done').eq('league_id', id).eq('year', y).eq('week', w); if (from) q = q.gte('ts', from); return q.order('ts').order('id').range(a, b); }, !from),
    newer: (id, y, w) => sb.from('snapshot_summary').select('week').eq('league_id', id).eq('year', y).gt('week', w).limit(1).then((r) => r),
    lineups: (id, y, w) => sb.from('lineups').select('team_id, players, updated_at').eq('league_id', id).eq('year', y).eq('week', w).then((r) => r),
    events: (id, y, w, after) => sb.from('player_events').select('id, team_id, ts, player_id, player_name, position, pro_team, kind, points, delta, detail').eq('league_id', id).eq('year', y).eq('week', w).gt('id', after).order('id').limit(500).then((r) => r),
    moves: (id) => sb.from('transactions').select('espn_id, ts, kind, team_id, items').eq('league_id', id).order('ts', { ascending: false }).limit(30).then((r) => r),
  };
  const ahead = (what, ...a) => start(what + a.join(), () => ASK[what](...a)), get = (what, ...a) => take(what + a.join(), () => ASK[what](...a));
  const week1 = (id, y, w) => { ahead('summary', id, y); ahead('schedule', id, y); ahead('scores', id, y, w, null); ahead('newer', id, y, w); ahead('lineups', id, y, w); ahead('events', id, y, w, 0); ahead('moves', id); };
  function early() {
    ahead('leagues'); ahead('teams'); start('nfl', () => fetch(NFL_SB).then((r) => r.json()));
    try { for (const [id, y, w] of JSON.parse(localStorage.getItem(HINT) || '[]')) { ahead('latest', id); week1(id, y, w); } } catch (e) { /* (the first time here, or a private window) */ }
  }

  async function init() {
    ahead('teams'); const { data, error } = await get('leagues');
    if (error) throw error; const teams = get('teams'); teams.catch(() => {});
    for (const l of data || []) {
      leagues.push({
        id: l.id, slug: l.slug, name: l.name, studio: studioFor(l.name),
        playoffSpots: Number(l.playoff_spots) || 6, reseedWeeks: (l.reseed_weeks || []).map(Number),
        teams: {}, year: null, week: null, regEnd: 14,
        summary: [], schedule: [], matchups: [], series: new Map(), lastTs: null,
        lineups: new Map(), events: [], lastEventId: 0, lineupsOk: true,
        standings: [], odds: new Map(), seen: new Map(), firstLoad: true,
      });
    }
    await Promise.all(leagues.map((L) => loadLeague(L, teams)));
    try { localStorage.setItem(HINT, JSON.stringify(leagues.filter((L) => L.year).map((L) => [L.id, L.year, L.week]))); } catch (e) { /* (private window) */ } for (const k of [...pre.keys()]) if (k !== 'nfl') pre.delete(k);
    return leagues;
  }

  async function loadLeague(L, everyone) {
    const [teams, latest] = await Promise.all([everyone, get('latest', L.id).then((r) => { const q = r.data && r.data[0]; if (q) week1(L.id, q.year, q.week); return r; })]);
    if (teams.error) throw teams.error;
    for (const t of teams.data || []) {
      if (t.league_id !== L.id) continue;
      const s = t.team_settings || {};
      L.teams[t.id] = { id: t.id, design: window.DeskLooks ? DeskLooks.design(t.id) : '', name: s.display_name || t.espn_team_name, color: s.color || '#1a3fa0', emoji: s.emoji || '', logoUrl: s.logo_url || '' };
    }
    const row = latest.data && latest.data[0];
    if (!row) return;
    L.year = row.year; L.week = row.week;
    const size = Math.pow(2, Math.ceil(Math.log2(Math.max(2, L.playoffSpots))));
    L.regEnd = REG_SEASON_END_BASE - Math.round(Math.log2(size));
    const [summary, schedule] = await Promise.all([get('summary', L.id, L.year), get('schedule', L.id, L.year)]);
    L._sumAt = Date.now(); L.summary = summary; L.schedule = schedule || [];
    // ESPN's saved schedule only covers the regular season, so its last week is
    // the real cutoff (leagues differ); fall back to the bracket-size default.
    // The regular season runs through the later of the last pre-scheduled week
    // and the last reseed week (reseed weeks are paired by the standings, so
    // ESPN has no schedule for them yet -- e.g. Branford's weeks 12-14).
    const lastSched = L.schedule.reduce((mx, s) => Math.max(mx, s.week), 0);
    const lastReseed = L.reseedWeeks.reduce((mx, w) => Math.max(mx, w), 0);
    if (lastSched) L.regEnd = Math.max(lastSched, lastReseed);
    // ...but never into the playoffs: a week the bracket plays a round in isn't regular season, whatever the
    // schedule table says (playoff pairings once got saved there, and week 15 counted as a regular-season week)
    const fw = window.DeskPlayoffs && DeskPlayoffs.format ? (DeskPlayoffs.format(L).rounds[0] || { weeks: [] }).weeks[0] : null;
    if (fw && fw - 1 < L.regEnd) L.regEnd = fw - 1;
    await refreshLeague(L);
  }

  // ------------------------------------------------------------------ refresh
  async function refreshLeague(L) {
    if (!L.year) return;
    const { year, week } = L;
    // Every 10 minutes, read the last half hour again (anything saved late or changed), and every couple of hours the whole
    // week from scratch, so a long-running desk can never drift from what the site's charts show.
    const now = Date.now(); let from = L.lastTs;
    if (!L.fullAt || now - L.fullAt > 2 * 3600 * 1000) { L.series = new Map(); L.lastTs = null; from = null; L.fullAt = L.backAt = now; }
    else if (L.lastTs && now - L.backAt > 10 * 60 * 1000) { from = new Date(Date.parse(L.lastTs) - 30 * 60000).toISOString(); L.backAt = now; }
    const next = get('newer', L.id, year, week), rows = await get('scores', L.id, year, week, from);
    for (const r of rows) {
      const key = r.matchup_id + '|' + r.team_id;
      if (!L.series.has(key)) L.series.set(key, []);
      const arr = L.series.get(key);
      let i = arr.length; while (i && arr[i - 1].ts > r.ts) i--; // (in time order, from the end: that's where they go)
      let have = i; while (have && arr[have - 1].ts === r.ts && arr[have - 1].id !== r.id) have--;
      if (have && arr[have - 1].id === r.id) arr[have - 1] = r; // the same row again: keep its latest values
      else arr.splice(i, 0, r);
      if (!L.lastTs || r.ts > L.lastTs) L.lastTs = r.ts;
    }
    // A brand-new week started (the poller wrote its first rows): move to it.
    const { data: newer } = await next;
    if (newer && newer.length) { L.week = newer[0].week; L.series.clear(); L.lastTs = null; L.fullAt = 0; L.lineups.clear(); L.events = []; L.lastEventId = 0; L.seen.clear(); L.firstLoad = true; return refreshLeague(L); }

    buildMatchups(L);
    await Promise.all([refreshPlayers(L), refreshSummaryForStandings(L), refreshTransactions(L).catch(() => {})]);
    const prevStatus = new Map([...(L.odds || new Map())].map(([id, o]) => [id, o.status]));
    computeStandings(L);
    // Clinched / eliminated: announce when a team's status changes to it (never on first load).
    if (!L.firstLoad) for (const [id, o] of L.odds) {
      const was = prevStatus.get(id);
      if (o.status && was && o.status !== was && (o.status === 'clinched' || o.status === 'eliminated')) emit({ kind: o.status, priority: o.status === 'clinched' ? 3 : 2, league: L, team: L.teams[id], ts: Date.now() });
    }
    detect(L);
    L.firstLoad = false;
  }

  async function refreshSummaryForStandings(L) {
    // Earlier weeks only change on a stat correction: refresh them now and then.
    if (L._sumAt && Date.now() - L._sumAt < 10 * 60 * 1000) return;
    L._sumAt = Date.now();
    const s = await optional(sb.from('snapshot_summary').select('year, week, matchup_id, team_id, is_home, actual_score, expected_score, win_prob, all_starters_done, ts, pregame_win_prob, pregame_expected_score').eq('league_id', L.id).eq('year', L.year).lt('week', L.week).range(0, 4999));
    if (s) L.summary = s.concat(L.summary.filter((r) => r.week >= L.week));
  }

  function last(arr) { return arr && arr.length ? arr[arr.length - 1] : null; }

  const r2 = (v) => Math.round(Number(v) * 100) / 100;
  function buildMatchups(L) {
    const byMatchup = new Map();
    for (const [key, arr] of L.series) {
      const mid = Number(key.split('|')[0]);
      if (!byMatchup.has(mid)) byMatchup.set(mid, []);
      byMatchup.get(mid).push(arr);
    }
    const pre = new Map();
    for (const r of L.summary) if (r.week === L.week) pre.set(r.team_id, r);
    const out = [];
    for (const [mid, sides] of byMatchup) {
      if (sides.length !== 2) continue;
      let [h, a] = sides;
      if (!h[0].is_home) [h, a] = [a, h];
      const hl = last(h), al = last(a);
      // Joint win-% series: the home side's win % at every moment either side changed.
      const pts = [];
      let i = 0, j = 0, hp = null, ap = null;
      while (i < h.length || j < a.length) {
        const takeH = j >= a.length || (i < h.length && h[i].ts <= a[j].ts);
        if (takeH) hp = h[i++]; else ap = a[j++];
        const cur = takeH ? hp : ap;
        const wp = cur.is_home ? Number(cur.win_prob) : 100 - Number(cur.win_prob);
        pts.push({ t: Date.parse(cur.ts), wp, hs: hp ? Number(hp.actual_score) : 0, as: ap ? Number(ap.actual_score) : 0, hx: hp ? Number(hp.expected_score) : null, ax: ap ? Number(ap.expected_score) : null }); // (projections too: the desk replays how they moved)
      }
      if (pts.length) pts[pts.length - 1].wp = Number(hl.win_prob); // (a chart ends on the same number shown everywhere: the two sides are saved moments apart)
      const ph = pre.get(hl.team_id);
      out.push({
        id: mid, home: hl.team_id, away: al.team_id,
        hs: r2(hl.actual_score), as: r2(al.actual_score), // (to the hundredth: added-up decimals can differ in the 14th place, and level has to mean level)
        hx: Number(hl.expected_score), ax: Number(al.expected_score),
        wp: Number(hl.win_prob), // home win %
        pre: ph && ph.pregame_win_prob != null ? Number(ph.pregame_win_prob) : (pts[0] ? pts[0].wp : 50),
        done: !!(hl.all_starters_done && al.all_starters_done),
        updated: Math.max(Date.parse(hl.ts), Date.parse(al.ts)),
        leg: window.DeskPlayoffs && DeskPlayoffs.legOf ? DeskPlayoffs.legOf(L, L.week) : null, // (a week of a two-week round: see legOf)
        series: pts,
      });
    }
    out.sort((x, y) => x.id - y.id);
    L.matchups = out;
  }

  async function refreshPlayers(L) {
    if (!L.lineupsOk) return;
    const [lu, ev] = await Promise.all([
      get('lineups', L.id, L.year, L.week), get('events', L.id, L.year, L.week, L.lastEventId),
    ]);
    if (lu.error || ev.error) {
      const e = lu.error || ev.error;
      if (e.code === 'PGRST205' || e.code === '42P01') L.lineupsOk = false; // migration 002 not run yet
      return;
    }
    for (const r of lu.data || []) L.lineups.set(r.team_id, r.players || []);
    for (const e of ev.data || []) { L.events.push(e); L.lastEventId = Math.max(L.lastEventId, e.id); L._newPlayerEvents = (L._newPlayerEvents || []).concat(e); }
  }

  // ------------------------------------------------------------------ standings + odds
  function computeStandings(L) {
    const latest = new Map();
    for (const r of L.summary) {
      if (r.week >= L.week || r.week > L.regEnd) continue;
      const k = r.week + '|' + r.matchup_id + '|' + r.team_id;
      const ex = latest.get(k);
      if (!ex || r.ts > ex.ts) latest.set(k, r);
    }
    const rec = new Map(Object.keys(L.teams).map((id) => [id, { id, w: 0, l: 0, t: 0, pf: 0, pa: 0, games: [] }]));
    const groups = new Map();
    for (const r of latest.values()) { const k = r.week + '|' + r.matchup_id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    for (const g of groups.values()) {
      if (g.length !== 2 || !g[0].all_starters_done || !g[1].all_starters_done) continue;
      const [a, b] = g, A = rec.get(a.team_id), B = rec.get(b.team_id);
      if (!A || !B) continue;
      const sa = Number(a.actual_score), sbb = Number(b.actual_score);
      A.pf += sa; A.pa += sbb; B.pf += sbb; B.pa += sa; A.games.push(sa); B.games.push(sbb);
      if (sa > sbb) { A.w++; B.l++; } else if (sbb > sa) { B.w++; A.l++; } else { A.t++; B.t++; }
    }
    const order = (arr) => arr.sort((x, y) => (y.w + y.t / 2) - (x.w + x.t / 2) || y.pf - x.pf);
    const base = order([...rec.values()]);
    // Actual records: finished games only (before this week + this week's finals).
    L.actualRec = new Map(base.map((r) => [r.id, { w: r.w, l: r.l, t: r.t }]));
    if (L.week <= L.regEnd) for (const m of L.matchups) if (m.done) { // (a playoff game isn't part of anyone's record)
      const H = L.actualRec.get(m.home), A = L.actualRec.get(m.away); if (!H || !A) continue;
      if (m.hs > m.as) { H.w++; A.l++; } else if (m.as > m.hs) { A.w++; H.l++; } else { H.t++; A.t++; }
    }
    // "If it ended right now": this week's current leaders get the win.
    const now = [...rec.values()].map((r) => ({ ...r }));
    const byId = new Map(now.map((r) => [r.id, r]));
    const inSeason = L.week <= L.regEnd;
    if (inSeason) for (const m of L.matchups) {
      const H = byId.get(m.home), A = byId.get(m.away); if (!H || !A) continue;
      H.pf += m.hs; A.pf += m.as;
      if (m.wp >= 50) { H.w++; A.l++; } else { A.w++; H.l++; }
    }
    order(now);
    const baseRank = new Map(base.map((r, i) => [r.id, i + 1]));
    L.standings = now.map((r, i) => ({ ...r, rank: i + 1, was: baseRank.get(r.id), inPlayoffs: i < L.playoffSpots }));
    L.inSeason = inSeason;
    L.odds = inSeason ? simulateOdds(L, rec) : new Map();
  }

  // Playoff odds: this week from the live win %, the rest of the regular
  // season from each team's scoring so far. Run twice -- with the live
  // numbers, and with kickoff (pregame) numbers -- so the desk can say whose
  // odds moved today.
  function simulateOdds(L, rec) {
    const ids = Object.keys(L.teams); if (!ids.length) return new Map();
    const mean = new Map(ids.map((id) => { const r = rec.get(id); const g = r && r.games.length ? r.games : [110]; return [id, g.reduce((s, x) => s + x, 0) / g.length]; }));
    const futureWeeks = [];
    for (let wk = L.week + 1; wk <= L.regEnd; wk++) {
      const sched = L.schedule.filter((x) => x.week === wk && !L.reseedWeeks.includes(wk)).map((x) => [x.home_team_id, x.away_team_id]);
      futureWeeks.push(sched.length ? sched : null); // null = paired by the standings that week
    }
    const P = L.playoffSpots;
    const run = (usePregame, force, N = 1500) => {
      const made = new Map(ids.map((id) => [id, 0]));
      let seed = 12345 + L.week;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
      for (let n = 0; n < N; n++) {
        const w = new Map(ids.map((id) => [id, (rec.get(id) || { w: 0 }).w + (rec.get(id) || { t: 0 }).t / 2]));
        const pf = new Map(ids.map((id) => [id, (rec.get(id) || { pf: 0 }).pf]));
        for (const m of L.matchups) {
          let p = (usePregame ? m.pre : m.wp) / 100;
          if (force && (m.home === force.id || m.away === force.id)) p = (m.home === force.id) === force.win ? 1 : 0;
          const homeWins = rnd() < p;
          w.set(homeWins ? m.home : m.away, w.get(homeWins ? m.home : m.away) + 1);
          pf.set(m.home, pf.get(m.home) + m.hx); pf.set(m.away, pf.get(m.away) + m.ax);
        }
        for (const fixed of futureWeeks) {
          let pairs = fixed;
          if (!pairs) { const ord = ids.slice().sort((x, y) => w.get(y) - w.get(x) || pf.get(y) - pf.get(x)); pairs = []; for (let k = 0; k + 1 < ord.length; k += 2) pairs.push([ord[k], ord[k + 1]]); }
          for (const [h, aw] of pairs) {
            if (!w.has(h) || !w.has(aw)) continue;
            const a = mean.get(h) + gauss() * 22, b = mean.get(aw) + gauss() * 22;
            w.set(a >= b ? h : aw, w.get(a >= b ? h : aw) + 1);
            pf.set(h, pf.get(h) + a); pf.set(aw, pf.get(aw) + b);
          }
        }
        const ranked = ids.slice().sort((x, y) => w.get(y) - w.get(x) || pf.get(y) - pf.get(x));
        for (let i = 0; i < P && i < ranked.length; i++) made.set(ranked[i], made.get(ranked[i]) + 1);
      }
      return new Map(ids.map((id) => [id, made.get(id) / N]));
    };
    const live = run(false), pre = run(true);
    const odds = new Map(ids.map((id) => [id, { now: live.get(id), pre: pre.get(id) }]));
    // the stakes of this week's games: each team still playing, its odds if it wins and if it loses
    for (const m of L.matchups) { if (m.done) continue; for (const id of [m.home, m.away]) { const o = odds.get(id); if (!o) continue; o.ifWin = run(false, { id, win: true }, 600).get(id); o.ifLose = run(false, { id, win: false }, 600).get(id); } }
    // Clinch / elimination watch (last 3 weeks of the regular season), by the
    // math, not the simulation: count what every team can still reach.
    //   clinched        -- even losing out, fewer than P other teams could finish with as many wins
    //   eliminated      -- even winning out, at least P teams are already sure to finish with more
    //   clinch_with_win -- winning this week's game would clinch it
    //   win_or_out      -- losing this week's game would eliminate it
    // A possible tie in wins counts as "not settled" (tiebreakers aren't decided yet).
    if (L.regEnd - L.week <= 3) {
      const after = L.regEnd - L.week; // regular-season weeks after this one
      const cur = new Map(ids.map((id) => [id, (rec.get(id) || { w: 0 }).w + (rec.get(id) || { t: 0 }).t / 2]));
      const gm = new Map(L.matchups.map((m) => [m.home, m]).concat(L.matchups.map((m) => [m.away, m])));
      const state = (force) => { // wins so far (incl. finished games this week) and games left, optionally forcing one result
        const wNow = new Map(cur), left = new Map(ids.map((id) => [id, after]));
        for (const m of L.matchups) {
          let winner = m.done ? (m.hs > m.as ? m.home : m.as > m.hs ? m.away : null) : null;
          if (!m.done && force && (m.home === force.id || m.away === force.id)) winner = force.win ? force.id : (m.home === force.id ? m.away : m.home);
          if (winner) wNow.set(winner, wNow.get(winner) + 1);
          else if (!m.done) { left.set(m.home, left.get(m.home) + 1); left.set(m.away, left.get(m.away) + 1); }
        }
        return { wNow, left };
      };
      const clinched = (id, st) => { const worst = st.wNow.get(id); let threats = 0; for (const o of ids) if (o !== id && st.wNow.get(o) + st.left.get(o) >= worst) threats++; return threats < P; };
      const eliminated = (id, st) => { const best = st.wNow.get(id) + st.left.get(id); let ahead = 0; for (const o of ids) if (o !== id && st.wNow.get(o) > best) ahead++; return ahead >= P; };
      const base = state(null);
      for (const id of ids) {
        const o = odds.get(id), m = gm.get(id), playing = m && !m.done;
        let status = clinched(id, base) ? 'clinched' : eliminated(id, base) ? 'eliminated' : 'alive';
        if (status === 'alive' && playing) {
          if (clinched(id, state({ id, win: true }))) status = 'clinch_with_win';
          else if (eliminated(id, state({ id, win: false }))) status = 'win_or_out';
        }
        o.status = status;
      }
    }
    return odds;
  }

  // ------------------------------------------------------------------ event detection
  // Compares this refresh with what the desk had already seen. On the very
  // first load nothing is "breaking": recent things go into the rundown quietly.
  // Where a team's win % has been heading: its low over the last 90 minutes, where it
  // stood 30 minutes ago, and how long it has held the lead. Upsets and comebacks
  // weight THIS over the pregame line -- a dog that's led for hours is old news, a
  // team that just climbed from 25% to 65% is the story.
  function trend(m, teamId) {
    const pts = m.series || [], now = pts.length ? pts[pts.length - 1].t : Date.now();
    const mine = (p) => (m.home === teamId ? p.wp : 100 - p.wp);
    const cur = m.home === teamId ? m.wp : 100 - m.wp;
    let low = cur, ago30 = null, ledSince = null;
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i], w = mine(p);
      if (now - p.t <= 90 * 60 * 1000) low = Math.min(low, w);
      if (ago30 == null && now - p.t >= 30 * 60 * 1000) ago30 = w;
      if (ledSince === null && w < 50) ledSince = pts[i + 1] ? pts[i + 1].t : now;
    }
    if (ago30 == null) ago30 = pts.length ? mine(pts[0]) : cur;
    return { cur, low: Math.round(low), ago30: Math.round(ago30), rise: Math.round(cur - low), recent: Math.round(cur - ago30), ledFor: ledSince == null ? Infinity : now - ledSince };
  }
  // The site's Upset Watch (upset-watch.js), over the game so far. Nothing counts until points are
  // on the board (before that the number is pure projection), exactly like the site's cards.
  function upsetState(m) {
    const pts = m.series || []; if (!window.UpsetWatch || pts.length < 2) return null;
    const resets = pts.map((p) => (!(p.hs >= 0.5) && !(p.as >= 0.5) ? 'skip' : false));
    const st = UpsetWatch.walk(pts.map((p) => p.wp), undefined, resets);
    const side = (k) => (k === 'home' ? m.home : k === 'away' ? m.away : null);
    return Object.assign(st, { upsetId: side(st.upsetSide), favId: side(st.armed), eps: st.episodes.map((e) => ({ upsetId: side(e.upsetSide), favId: side(e.favoriteSide), peak: Math.round(e.peakFavoritePct) })) });
  }
  function detect(L) {
    const quiet = L.firstLoad;
    const out = [];
    const T = (id) => L.teams[id] || { name: 'Unknown', color: '#888' };
    for (const m of L.matchups) {
      const prev = L.seen.get(m.id);
      const lead = (m.done && m.hs !== m.as ? m.hs > m.as : m.wp >= 50) ? m.home : m.away, trail = lead === m.home ? m.away : m.home;
      const leadPct = Math.round(Math.max(m.wp, 100 - m.wp));
      const favPre = m.pre >= 50 ? m.home : m.away;
      const dogPre = favPre === m.home ? m.away : m.home;
      const dogPrePct = Math.round(Math.min(m.pre, 100 - m.pre));
      const base = { league: L, matchup: m, team: T(lead), opp: T(trail), pct: leadPct };
      const sc = (id) => (id === m.home ? m.hs : m.as), tied = m.hs === m.as, dp = !tied && m.hs.toFixed(1) === m.as.toFixed(1) ? 2 : 1; // (decided by hundredths: the score shows them)
      if (!prev) {
        // First time we see this game: whatever is already true is old news.
        // Mark it as seen (so it never "breaks" later) and put it in the rundown quietly.
        const flags = new Set();
        if (m.done) { const us = upsetState(m), ep = us && us.eps.filter((e) => e.upsetId === lead).pop(), upset = !!ep; out.push({ ...base, kind: tied ? 'final_tie' : upset ? 'final_upset' : 'final', priority: 1, score: sc(lead).toFixed(dp), oppScore: sc(trail).toFixed(dp), margin: Math.abs(m.hs - m.as).toFixed(dp), prePct: dogPrePct, peak: ep ? ep.peak : null, old: true, ts: m.updated }); }
        else {
          // Where the game already stands goes in the rundown as ONE quiet item (not a stack of
          // "alerts" for things that happened hours ago): an upset nearly done, an upset in
          // progress, or a lock -- whichever describes it best.
          const us = upsetState(m);
          if (us) { flags.add('ep' + us.eps.length); if (us.watch) flags.add('watching'); }
          if (trend(m, lead).low <= 30 && leadPct >= WP.upsetLead) flags.add('comeback');
          if (lead === favPre && Math.round(Math.max(m.pre, 100 - m.pre)) >= WP.scareFav && leadPct <= WP.scareLead) { flags.add('scare'); }
          if (leadPct >= WP.lock) flags.add('lock');
          if (us && us.watch) { const ep = us.eps[us.eps.length - 1], up = us.upsetId, pUp = Math.round(up === m.home ? m.wp : 100 - m.wp);
            out.push({ ...base, team: T(up), opp: T(us.favId), pct: pUp, peak: ep.peak, kind: 'upset_watch', priority: 1, old: true, ts: m.updated }); }
          else if (leadPct >= WP.lock) out.push({ ...base, kind: 'lock', priority: 0, old: true, ts: m.updated });
          if (leadPct <= WP.nail && !(m.leg && m.leg.left) && Math.max(m.hx - m.hs, 0) + Math.max(m.ax - m.as, 0) < 25) flags.add('nail');
          for (const [id, s] of [[m.home, m.hs], [m.away, m.as]]) for (const mark of [100, 125, 150, 175]) if (s >= mark) flags.add(id + mark);
        }
        L.seen.set(m.id, { wp: m.wp, done: m.done, hs: m.hs, as: m.as, t: Date.now(), flags });
        continue;
      }
      const flags = prev.flags;
      if (m.done && !prev.done) {
        const us = upsetState(m), upEp = us && us.eps.filter((e) => e.upsetId === lead).pop(), upset = !!upEp; // the site's rule: the winner was the upset side of a real Upset Watch
        // A win from 25% or worse at any point in the game is a comeback, whatever the pregame line said.
        const lowAll = Math.round(Math.min(...(m.series || []).map((p) => (m.home === lead ? p.wp : 100 - p.wp)), 100));
        const comeback = lowAll <= 25;
        out.push({ ...base, kind: tied ? 'final_tie' : comeback ? 'final_comeback' : upset ? 'final_upset' : (Math.abs(m.hs - m.as) < 5 ? 'final_close' : (Math.abs(m.hs - m.as) > 40 ? 'final_blowout' : 'final')), priority: !tied && (upset || comeback) ? 3 : 2, low: lowAll, peak: upEp ? upEp.peak : null,
          score: sc(lead).toFixed(dp), oppScore: sc(trail).toFixed(dp), margin: Math.abs(m.hs - m.as).toFixed(dp), prePct: dogPrePct });
      } else if (!m.done) {
        const crossed = (prev.wp < 45 && m.wp > 55) || (prev.wp > 55 && m.wp < 45);
        if (crossed) out.push({ ...base, kind: 'lead_change', priority: 2, from: Math.round(prev.wp >= 50 ? prev.wp : 100 - prev.wp) });
        const swing = Math.abs(m.wp - prev.wp);
        if (!crossed && swing >= 18) out.push({ ...base, kind: 'big_swing', priority: 2, swing: Math.round(swing), up: m.wp > prev.wp ? T(m.home) : T(m.away), down: m.wp > prev.wp ? T(m.away) : T(m.home) });
        // Comeback: climbed from 30% or worse inside 90 minutes to a real lead -- favorite or not.
        // Upset watch: the pregame underdog now leads AND got there recently (still rising, or
        // took the lead within the hour). A dog that's been ahead all day doesn't "break" again.
        const tr = trend(m, lead);
        if (leadPct >= WP.upsetLead && tr.low <= 30 && tr.rise >= 30 && !flags.has('comeback')) {
          flags.add('comeback'); if (lead === dogPre) flags.add('upset');
          out.push({ ...base, kind: 'comeback', priority: 2, low: tr.low, rise: tr.rise, prePct: lead === dogPre ? dogPrePct : Math.round(Math.max(m.pre, 100 - m.pre)) });
        }
        const us = upsetState(m);
        if (us) {
          const ep = us.eps[us.eps.length - 1];
          if (us.watch && !flags.has('ep' + us.eps.length)) { // a new Upset Watch, exactly when the site's card lights up
            flags.add('ep' + us.eps.length); flags.add('watching');
            const up = us.upsetId, pUp = Math.round(up === m.home ? m.wp : 100 - m.wp);
            out.push({ ...base, team: T(up), opp: T(us.favId), pct: pUp, peak: ep.peak, kind: 'upset_watch', priority: 2 });
          } else if (!us.watch && flags.has('watching')) {
            flags.delete('watching');
            const last = us.eps[us.eps.length - 1], up = last && last.upsetId, pUp = up ? Math.round(up === m.home ? m.wp : 100 - m.wp) : 0;
            if (last && pUp >= 70) { flags.add('lock'); out.push({ ...base, team: T(up), opp: T(last.favId), pct: pUp, peak: last.peak, kind: 'upset_done', priority: 2 }); } // the challenger took over
          }
        }
        // (the old pregame-based 'favorite scare' is covered by Upset Watch now)
        if (leadPct >= WP.lock && !flags.has('lock')) { flags.add('lock'); out.push({ ...base, kind: 'lock', priority: 1 }); }
        const close = leadPct <= WP.nail && !(m.leg && m.leg.left) && Math.max(m.hx - m.hs, 0) + Math.max(m.ax - m.as, 0) < 25;
        if (close && !flags.has('nail')) { flags.add('nail'); out.push({ ...base, kind: 'nail_biter', priority: 2, gap: Math.abs(m.hs - m.as).toFixed(1) }); }
        for (const [id, s, ps] of [[m.home, m.hs, prev.hs], [m.away, m.as, prev.as]]) {
          if (!(m.leg && m.leg.n > 1)) for (const mark of [100, 125, 150, 175]) if (ps < mark && s >= mark && !flags.has(id + mark)) { flags.add(id + mark); out.push({ ...base, kind: 'score_mark', priority: 1, team: T(id), opp: T(id === m.home ? m.away : m.home), mark, score: s.toFixed(1) }); }
        }
      }
      L.seen.set(m.id, { wp: m.wp, done: m.done, hs: m.hs, as: m.as, t: Date.now(), flags });
    }
    // Player events from the poller.
    for (const e of L._newPlayerEvents || []) {
      // (saved before the poller fix) a defense's kickoff points-allowed bonus logged as a score: its first jump, straight from 0
      if (e.position === 'D/ST' && (e.kind === 'dst_score' || e.kind === 'big_play') && Math.abs(Number(e.points) - Number(e.delta)) < 0.05) continue;
      const m = L.matchups.find((x) => x.home === e.team_id || x.away === e.team_id);
      const team = T(e.team_id), opp = m ? T(m.home === e.team_id ? m.away : m.home) : null;
      const wpNow = m ? Math.round(m.home === e.team_id ? m.wp : 100 - m.wp) : null;
      const pri = { injury: e.detail && e.detail.status === 'OUT' ? 2 : 1, pass_td: 2, rush_td: 2, rec_td: 2, dst_score: 2, interception: 1, fumble: 1, big_day: 2, boom_final: 2, dud: 1, bench_boom: 1, big_play: 1, fg_50: 1, stat_correction: 0 }[e.kind];
      out.push({ league: L, kind: 'player_' + e.kind, priority: pri == null ? 1 : pri, team, opp, matchup: m, player: e.player_name, pid: e.player_id, pos: e.position, pro: e.pro_team,
        pts: Number(e.points || 0).toFixed(1), delta: Math.abs(Number(e.delta || 0)).toFixed(1), detail: e.detail || {}, wp: wpNow, ts: Date.parse(e.ts), old: quiet || Date.now() - Date.parse(e.ts) > 20 * 60 * 1000 });
    }
    L._newPlayerEvents = [];
    out.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    for (const ev of out) { ev.ts = ev.ts || Date.now(); if (quiet) ev.old = true; emit(ev); }
  }

  // ------------------------------------------------------------------ news + transactions
  // ESPN's public NFL news, kept only when it's about a player on one of the
  // leagues' rosters. Checked every 10 minutes.
  const news = { items: [], at: 0, seen: new Set(), first: true };
  // News tiers. Only real availability/role news about a STARTER is breaking; the
  // rest is graded so a pound-cake story never airs as a wire report.
  //   breaking: out / IR / season-ending / surgery / suspended / traded / released / benched / ruled out
  //   team:     practice reports, questionable, game-time decisions, returns, role and depth-chart changes
  //   light:    off-the-field fun (food, family, fashion, celebrities, viral moments)
  //   league:   everything else (analysis, rankings, quotes)
  const NEWS_TIERS = [
    ['breaking', /\b(ruled out|won'?t play|will not play|out for (the )?(season|year|game|week)|season[- ]ending|injured reserve|placed on ir|to ir\b|torn|tears?|acl|achilles|fracture|broken|surgery|concussion|suspend|arrest|traded?|trade to|released|waived|cut by|benched|demoted|out indefinitely|carted off|will miss|expected to miss|retire)/i],
    ['light', /\b(cake|pound cake|cookie|pizza|burger|recipe|chef|baking|birthday|wedding|engaged|baby|newborn|dog|puppy|cat|outfit|fashion|cleats design|tattoo|haircut|hair|movie|film|tv show|commercial|podcast|tiktok|viral|dance|celebrity|taylor swift|concert|music video|golf|charity|donat|prank|meme|halloween|costume|thanksgiving dinner|turkey|fans? (cheer|sing)|video game|madden rating)\b/i],
    ['team', /\b(questionable|doubtful|game[- ]time|limited|did not practice|dnp|full practice|practic|injur|hamstring|ankle|knee|groin|calf|shoulder|back|illness|return|activated|designated|cleared|expected to play|will start|named starter|starting|snap|role|depth chart|workload|targets|carries|backup|replace|sign|contract|extension|holdout)\b/i],
  ];
  function newsTier(it) {
    const txt = `${it.head} ${it.desc}`;
    for (const [tier, re] of NEWS_TIERS) if (re.test(txt)) return tier;
    return 'league';
  }
  async function refreshNews() {
    if (Date.now() - news.at < 10 * 60 * 1000) return news;
    news.at = Date.now();
    try {
      const j = await (await fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?limit=50')).json();
      const rostered = new Map();
      for (const L of leagues) for (const [tid, ps] of L.lineups) for (const p of ps) { if (!rostered.has(p.id)) rostered.set(p.id, []); rostered.get(p.id).push({ L, teamId: tid, starter: !p.bench, p }); }
      const items = [];
      for (const a of j.articles || []) {
        const ath = (a.categories || []).filter((c) => c.type === 'athlete' && c.athleteId);
        const hits = ath.flatMap((c) => rostered.get(c.athleteId) || []);
        if (!hits.length) continue;
        const it = { id: String(a.id || a.headline), head: a.headline, desc: a.description || '', ts: Date.parse(a.published || a.lastModified || Date.now()), hits, pid: hits[0].p.id, pro: hits[0].p.tm };
        items.push(it);
        it.tier = newsTier(it);
        const starter = hits.some((h) => h.starter);
        // breaking + starter -> cut-in; breaking (bench) or team news for a starter -> alert; the rest -> rundown/ticker only
        const pri = it.tier === 'breaking' ? (starter ? 2 : 1) : it.tier === 'team' && starter ? 1 : 0;
        if (!news.first && !news.seen.has(it.id)) emit({ kind: 'news', priority: pri, league: hits[0].L, newsItem: it, ts: it.ts });
        news.seen.add(it.id);
      }
      news.items = items.sort((x, y) => y.ts - x.ts); news.first = false;
    } catch (e) { /* keep the last good list */ }
    return news;
  }
  async function refreshTransactions(L) {
    if (L.txnOk === false) return;
    if (L._txnAt && Date.now() - L._txnAt < 2 * 60 * 1000) return;
    L._txnAt = Date.now();
    const r = await get('moves', L.id);
    if (r.error) { if (r.error.code === 'PGRST205' || r.error.code === '42P01') L.txnOk = false; return; }
    const first = !L.txns;
    const known = new Set((L.txns || []).map((t) => t.espn_id));
    L.txns = r.data || [];
    if (!first) for (const t of L.txns.slice().reverse()) if (!known.has(t.espn_id)) emit({ kind: t.kind === 'trade' ? 'txn_trade' : 'txn_add', priority: t.kind === 'trade' ? 2 : 1, league: L, txn: t, ts: Date.parse(t.ts) });
  }

  // ------------------------------------------------------------------ NFL scoreboard
  const nfl = { games: [], at: 0, prev: new Map() };
  // In the red zone: by where the ball is (yards from the home goal line). ESPN's own flag stays on after a touchdown,
  // through the kickoff, so it's only used when the spot isn't known.
  const redZone = (sit, hs, as) => { const y = Number(sit.yardLine), p = String(sit.possession || ''), toGo = !(y > 0 && y < 100) ? null : p === String(hs.tid) ? 100 - y : p === String(as.tid) ? y : null; return toGo != null ? toGo <= 20 : !!sit.isRedZone; };
  async function refreshNfl() {
    try {
      const j = await take('nfl', () => fetch(NFL_SB).then((r) => r.json()));
      const games = (j.events || []).map((e) => {
        const c = (e.competitions && e.competitions[0]) || {};
        const side = (ha) => { const t = (c.competitors || []).find((x) => x.homeAway === ha) || {}; return { abbr: t.team && t.team.abbreviation, name: t.team && t.team.shortDisplayName, score: Number(t.score || 0), color: t.team && t.team.color ? '#' + t.team.color : '#666', alt: t.team && t.team.alternateColor ? '#' + t.team.alternateColor : '#ffffff', city: t.team && t.team.location, logo: t.team && t.team.logo, tid: t.team && t.team.id }; };
        // Live situation (only while a game is on): who has the ball, down & distance, red zone.
        const sit = c.situation || null, hs = side('home'), as = side('away');
        // (none at halftime, the end of a quarter or a delay: the feed keeps a stale down & distance with no ball then)
        const st = e.status && e.status.type, brk = st && (/HALFTIME|END_PERIOD|DELAY/.test(String(st.name || '')) || /half|end of/i.test(String(st.shortDetail || '')));
        const situation = sit && st && st.state === 'in' && !brk ? {
          poss: sit.possession ? (String(sit.possession) === String(hs.tid) ? 'home' : String(sit.possession) === String(as.tid) ? 'away' : null) : null,
          dd: sit.shortDownDistanceText || sit.downDistanceText || '', spot: sit.possessionText || '', red: redZone(sit, hs, as),
          last: sit.lastPlay && sit.lastPlay.text ? String(sit.lastPlay.text).slice(0, 400) : '',
          // for the Gamecast field: the down, the distance, the ball's spot, and the last play's gain and drive
          down: Number(sit.down) || 0, dist: Number(sit.distance) || 0, ddText: sit.downDistanceText || '',
          gain: sit.lastPlay && sit.lastPlay.statYardage != null ? Number(sit.lastPlay.statYardage) : null,
          lastTeam: sit.lastPlay && sit.lastPlay.team && sit.lastPlay.team.id != null ? (String(sit.lastPlay.team.id) === String(hs.tid) ? 'home' : String(sit.lastPlay.team.id) === String(as.tid) ? 'away' : null) : null,
          drive: sit.lastPlay && sit.lastPlay.drive && sit.lastPlay.drive.description ? String(sit.lastPlay.drive.description) : '',
          hto: sit.homeTimeouts != null ? Number(sit.homeTimeouts) : null, ato: sit.awayTimeouts != null ? Number(sit.awayTimeouts) : null,
          homeWp: sit.lastPlay && sit.lastPlay.probability && sit.lastPlay.probability.homeWinPercentage != null ? Number(sit.lastPlay.probability.homeWinPercentage) : null,
          // (for the live layer: which play this is, and its type -- touchdown overturned, field goal...)
          yl: sit.yardLine != null ? Number(sit.yardLine) : null, // (yards from the HOME team's goal line: the spot when possessionText is missing)
          playId: sit.lastPlay && sit.lastPlay.id != null ? String(sit.lastPlay.id) : '', playType: sit.lastPlay && sit.lastPlay.type ? String(sit.lastPlay.type.text || '') : '' } : null;
        // the weather where it's being played (outdoor stadiums only; ESPN gives a condition and a temperature)
        const wx = e.weather || c.weather || null, venue = c.venue || {};
        const weather = wx && !venue.indoor ? { text: String(wx.displayValue || ''), cond: String(wx.conditionId || ''), temp: wx.temperature != null ? Number(wx.temperature) : null, city: (venue.address && venue.address.city) || '' } : null;
        return { weather, id: e.id, date: Date.parse(e.date), state: e.status && e.status.type && e.status.type.state, detail: e.status && e.status.type && e.status.type.shortDetail, period: e.status && e.status.period, clock: e.status && e.status.displayClock, home: hs, away: as, situation, venue: { name: venue.fullName || '', city: (venue.address && venue.address.city) || '', country: (venue.address && venue.address.country) || '', neutral: !!c.neutralSite }, broadcast: (c.broadcasts && c.broadcasts[0] && c.broadcasts[0].names || [])[0] || '' };
      }).sort((a, b) => a.date - b.date);
      const first = !nfl.at;
      for (const g of games) {
        const p = nfl.prev.get(g.id);
        if (p && !first) {
          if (p.state === 'pre' && g.state === 'in') emit({ kind: 'nfl_kickoff', priority: 0, game: g, ts: Date.now() });
          if (p.state === 'in' && g.state === 'post') emit({ kind: 'nfl_final', priority: 1, game: g, ts: Date.now() });
          if (g.period > 4 && p.period <= 4 && g.state === 'in') emit({ kind: 'nfl_overtime', priority: 1, game: g, ts: Date.now() });
        }
        nfl.prev.set(g.id, { state: g.state, period: g.period });
      }
      nfl.games = games; nfl.at = Date.now();
    } catch (e) { /* keep the last good scoreboard */ }
    return nfl;
  }
  // The current drive, from ESPN's per-game summary: the scoreboard sometimes leaves the spot out mid-drive
  // ("at the ."), the summary's last play has it -- the spot, yards to the end zone, down & distance. Fetched only
  // for the drives the desk is watching, and cached 15 s a game (it's a big response).
  const driveCache = new Map();
  async function driveDetail(gameId, fresh, maxAge = 15000) {
    const c = driveCache.get(gameId); if (!fresh && c && Date.now() - c.at < maxAge) return c.v;
    let v = null;
    try {
      const j = await (await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${encodeURIComponent(gameId)}`)).json();
      const d = j.drives && j.drives.current, plays = (d && d.plays) || [], last = plays[plays.length - 1], end = last && (last.end || last.start);
      // (and the latest scoring play: when a touchdown shows on the scoreboard, its last play is often already the
      // extra point or the kickoff -- this names who actually scored)
      const sc = (j.scoringPlays || []).slice(-1)[0], scoring = sc ? { text: String(sc.text || ''), team: sc.team && sc.team.abbreviation, type: sc.type && sc.type.text } : null;
      // every drive so far (the summary's yard lines are measured from the home team's goal line, like the scoreboard's)
      const drives = ((j.drives && j.drives.previous) || []).filter((x) => !d || String(x.id) !== String(d.id)).map((x) => ({ id: String(x.id), abbr: x.team && x.team.abbreviation,
        logo: x.team && x.team.logos && x.team.logos[0] && x.team.logos[0].href, y0: x.start && x.start.yardLine, y1: x.end && x.end.yardLine,
        res: String(x.displayResult || x.result || ''), score: !!x.isScore, yards: x.yards, plays: x.offensivePlays, desc: x.description || '' })).filter((x) => x.y0 != null && x.y1 != null);
      if (!(d && end)) v = scoring || drives.length ? { scoring, drives } : null;
      if (d && end) v = { scoring, drives, team: d.team && d.team.abbreviation, spot: end.possessionText || '', toGo: end.yardsToEndzone != null ? Number(end.yardsToEndzone) : null, dd: end.downDistanceText || '', short: end.shortDownDistanceText || '', text: last.text || '', driveId: d.id != null ? String(d.id) : '', plays: plays.map((x) => ({ id: String(x.id), text: String(x.text || ''), y0: x.start && x.start.yardLine, y1: x.end && x.end.yardLine })), playId: last.id != null ? String(last.id) : '', drive: d.description || '' };
    } catch (e) { /* keep what the scoreboard had */ }
    driveCache.set(gameId, { at: Date.now(), v });
    return v;
  }
  // Share of a player's NFL game still to play (same estimate the poller uses).
  function remainingFor(proAbbr) {
    const g = nfl.games.find((x) => x.home.abbr === proAbbr || x.away.abbr === proAbbr);
    if (!g) return 0.5; // scoreboard not loaded yet: assume half a game left
    if (g.state === 'post') return 0;
    if (g.state === 'pre' || g.period == null) return 1;
    if (g.period > 4) return 0;
    const [mm, ss] = String(g.clock || '15:00').split(':').map(Number);
    const left = isNaN(mm) || isNaN(ss) ? 900 : mm * 60 + ss;
    return Math.max(0, Math.min(1, 1 - ((g.period - 1) * 900 + (900 - left)) / 3600));
  }
  // Points a player is still expected to add: his projection's rate for the time left.
  const pointsLeft = (p) => (p.g === 'pre' ? p.proj : p.g === 'in' ? p.proj * remainingFor(p.tm) : 0);
  const isNight = () => { const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(new Date())) % 24; return h >= 18 || h < 6; };
  // The sky over a place ([latitude, longitude]; Connecticut without one) right now, from where the sun really is: dawn, day, gold (the low sun of an early morning or a
  // late afternoon), dusk or night. In Connecticut in late December that's gold from about 3 PM, sunset near 4:30 and dark by 5:15.
  const skyNow = (t = Date.now(), at = [41.28, -72.81]) => {
    const r = Math.PI / 180, lat = at[0] * r, d = t / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * r, q = 280.459 + 0.98564736 * d, l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, e = 23.439 * r;
    const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), ha = ((18.697374558 + 24.06570982441908 * d) * 15 + at[1]) * r - ra, am = Math.sin(ha) < 0;
    const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)) / r;
    return { el, am, sky: el > 13 ? 'day' : el > -0.8 ? 'gold' : el > -8 ? (am ? 'dawn' : 'dusk') : 'night' };
  };
  const anyLive = () => nfl.games.some((g) => g.state === 'in') || leagues.some((L) => L.matchups.some((m) => !m.done && !(m.leg && m.leg.n > 1) && (m.hs || 0) + (m.as || 0) > 0 && m.series.length > 1 && Date.now() - m.updated < 30 * 60 * 1000));

  window.DeskData = {
    upsetState,
    sb, early, init, leagues, refreshLeague, refreshNfl, refreshNews, news, nfl, isNight, skyNow, anyLive,
    on: (fn) => listeners.push(fn),
    team: (L, id) => L.teams[id] || { name: 'Unknown', color: '#888' },
    pointsLeft, driveDetail,
  };
})();
