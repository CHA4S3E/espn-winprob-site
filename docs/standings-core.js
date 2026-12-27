// standings-core.js -- the one standings calculation the site's pages share (Matchups, Standings, Outlook),
// plus a reader for the real playoff bracket. Loaded before each page's own script.
//
// rows: snapshot_summary rows ({ year, week, matchup_id, team_id, actual_score, expected_score, win_prob,
// all_starters_done, ts }). Every row of a matchup-team is reduced to its latest, a game counts once both
// sides are final, and teams are ranked by record (ties half a win), then points scored -- ESPN's most common
// default tiebreaker. (The leagues' real tiebreaker setting isn't read; a league that breaks ties by
// head-to-head could order two tied teams differently.)

// throughWeek: only weeks up to it (null = all). includeProjected: the newest week's unfinished games count
// as projected results (the side the model favors wins, expected scores stand in for points).
function computeStandings(rows, teamInfoMap, throughWeek, includeProjected = false) {
  teamInfoMap = teamInfoMap || {};
  const latestByKey = new Map();
  for (const r of rows) {
    if (throughWeek != null && r.week > throughWeek) continue;
    const key = `${r.year}|${r.week}|${r.matchup_id}|${r.team_id}`;
    const existing = latestByKey.get(key);
    if (!existing || new Date(r.ts) > new Date(existing.ts)) latestByKey.set(key, r);
  }
  const matchupGroups = new Map();
  for (const r of latestByKey.values()) {
    const mKey = `${r.year}|${r.week}|${r.matchup_id}`;
    if (!matchupGroups.has(mKey)) matchupGroups.set(mKey, []);
    matchupGroups.get(mKey).push(r);
  }
  const records = new Map();
  const getRecord = (teamId) => {
    if (!records.has(teamId)) records.set(teamId, { wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0, projGames: 0, resultsByWeek: [] });
    return records.get(teamId);
  };
  // projection only ever applies to the newest week in view: an older week still marked unfinished is stale data
  let newestWeek = 0;
  for (const r of latestByKey.values()) if (r.week > newestWeek) newestWeek = r.week;

  for (const sides of matchupGroups.values()) {
    if (sides.length !== 2) continue;
    const [a, b] = sides;
    if (!a.all_starters_done || !b.all_starters_done) {
      if (!includeProjected || a.week !== newestWeek) continue;
      const projA = a.expected_score != null ? a.expected_score : a.actual_score;
      const projB = b.expected_score != null ? b.expected_score : b.actual_score;
      const recA = getRecord(a.team_id), recB = getRecord(b.team_id);
      recA.pointsFor += projA; recA.pointsAgainst += projB;
      recB.pointsFor += projB; recB.pointsAgainst += projA;
      recA.projGames++; recB.projGames++;
      const edge = a.win_prob !== b.win_prob ? a.win_prob - b.win_prob : projA - projB;
      if (edge > 0) { recA.wins++; recB.losses++; }
      else if (edge < 0) { recB.wins++; recA.losses++; }
      else { recA.ties++; recB.ties++; }
      continue;
    }
    const recA = getRecord(a.team_id), recB = getRecord(b.team_id);
    recA.pointsFor += a.actual_score; recA.pointsAgainst += b.actual_score;
    recB.pointsFor += b.actual_score; recB.pointsAgainst += a.actual_score;
    let resultA, resultB;
    if (a.actual_score > b.actual_score) { recA.wins++; recB.losses++; resultA = 'W'; resultB = 'L'; }
    else if (b.actual_score > a.actual_score) { recB.wins++; recA.losses++; resultA = 'L'; resultB = 'W'; }
    else { recA.ties++; recB.ties++; resultA = 'T'; resultB = 'T'; }
    recA.resultsByWeek.push({ week: a.week, result: resultA });
    recB.resultsByWeek.push({ week: b.week, result: resultB });
  }

  const standings = [];
  for (const [teamId, rec] of records) {
    const gamesPlayed = rec.wins + rec.losses + rec.ties;
    const winPct = gamesPlayed ? (rec.wins + rec.ties * 0.5) / gamesPlayed : 0;
    rec.resultsByWeek.sort((x, y) => x.week - y.week);
    let streak = '';
    if (rec.resultsByWeek.length) {
      const last = rec.resultsByWeek[rec.resultsByWeek.length - 1].result;
      let count = 0;
      for (let i = rec.resultsByWeek.length - 1; i >= 0 && rec.resultsByWeek[i].result === last; i--) count++;
      streak = `${last}${count}`;
    }
    standings.push({
      teamId, team: teamInfoMap[teamId] || { name: 'Unknown', color: '#888' },
      wins: rec.wins, losses: rec.losses, ties: rec.ties, winPct,
      pointsFor: rec.pointsFor, pointsAgainst: rec.pointsAgainst, streak, projGames: rec.projGames,
    });
  }
  standings.sort((x, y) => y.winPct - x.winPct || y.pointsFor - x.pointsFor);
  return standings;
}

// The real playoff bracket as of one playoff week, from results -- no guessing from records. The top `spots`
// teams through `regEnd` make the field; each finished playoff week knocks out the losers of games between
// teams still alive, until two are left (that pairing is the final, however many weeks it spans, like a
// two-week championship). Returns null before the playoffs.
//   pairs: this week's games, [{ id, a, b }] (team ids)
//   -> { labels: { id: { label, tier } }, order: [ids], champ: id | null, byes: [team ids], alive: Set }
//      tier: 0 championship, 1 third-place game, 2 semifinal, 3 earlier rounds, 9 consolation
function playoffWeekLabels(rows, { regEnd, spots, week, pairs }) {
  if (!regEnd || !spots || week <= regEnd) return null;
  const seeds = computeStandings(rows, {}, regEnd).slice(0, spots).map((s) => s.teamId);
  if (seeds.length < 2) return null;
  const alive = new Set(seeds), outAt = new Map(), sizeAt = new Map(); // team -> week knocked out; week -> field size then
  const final = (w) => { // finished games of a week: [winner, loser]
    const latest = new Map();
    for (const r of rows) { if (r.week !== w) continue; const k = r.matchup_id + '|' + r.team_id, e = latest.get(k); if (!e || new Date(r.ts) > new Date(e.ts)) latest.set(k, r); }
    const by = new Map(); for (const r of latest.values()) { if (!by.has(r.matchup_id)) by.set(r.matchup_id, []); by.get(r.matchup_id).push(r); }
    const out = []; for (const [, s] of by) { if (s.length !== 2 || !s[0].all_starters_done || !s[1].all_starters_done || s[0].actual_score === s[1].actual_score) continue;
      const [x, y] = s[0].actual_score > s[1].actual_score ? s : [s[1], s[0]]; out.push([x.team_id, y.team_id]); }
    return out;
  };
  for (let w = regEnd + 1; w < week && alive.size > 2; w++) {
    sizeAt.set(w, alive.size);
    for (const [win, lose] of final(w)) if (alive.has(win) && alive.has(lose)) { alive.delete(lose); outAt.set(lose, w); }
  }
  const n = alive.size, first = week === regEnd + 1;
  const round = n <= 2 ? ['Championship', 0] : n <= 4 ? ['Semifinal', 2] : [first ? 'Wild Card' : 'Quarterfinal', 3];
  const semiWeek = [...sizeAt].filter(([, s]) => s > 2 && s <= 4).map(([w]) => w).pop();
  const labels = {}; let champ = null; const playing = new Set();
  for (const p of pairs) {
    playing.add(p.a); playing.add(p.b);
    if (alive.has(p.a) && alive.has(p.b)) { labels[p.id] = { label: round[0], tier: round[1] }; if (round[1] === 0) champ = p.id; }
    else if (semiWeek != null && outAt.get(p.a) === semiWeek && outAt.get(p.b) === semiWeek) labels[p.id] = { label: '3rd Place Game', tier: 1 };
    else labels[p.id] = { label: 'Consolation', tier: 9 };
  }
  const order = pairs.map((p) => p.id).sort((x, y) => labels[x].tier - labels[y].tier);
  return { labels, order, champ, byes: [...alive].filter((t) => !playing.has(t)), alive };
}

// Median scoring: every finished week, the top half of the league by score gets an extra win and the bottom
// half an extra loss (12 teams: top 6 / bottom 6). Adds to a computeStandings result and re-ranks it.
function addMedianResults(standings, rows, throughWeek) {
  const latest = new Map();
  for (const r of rows) { if (throughWeek != null && r.week > throughWeek) continue; const k = `${r.year}|${r.week}|${r.team_id}`, e = latest.get(k); if (!e || new Date(r.ts) > new Date(e.ts)) latest.set(k, r); }
  const byWeek = new Map(); for (const r of latest.values()) { const k = `${r.year}|${r.week}`; if (!byWeek.has(k)) byWeek.set(k, []); byWeek.get(k).push(r); }
  const byTeam = new Map(standings.map((s) => [s.teamId, s]));
  for (const s of standings) { s.medW = 0; s.medL = 0; }
  for (const wk of byWeek.values()) {
    if (wk.length < 2 || !wk.every((r) => r.all_starters_done)) continue; // (only weeks every team has finished)
    const half = Math.floor(wk.length / 2), sorted = wk.slice().sort((a, b) => b.actual_score - a.actual_score);
    sorted.forEach((r, i) => { const s = byTeam.get(r.team_id); if (!s) return; if (i < half) { s.wins++; s.medW++; } else { s.losses++; s.medL++; } });
  }
  for (const s of standings) { const g = s.wins + s.losses + s.ties; s.winPct = g ? (s.wins + s.ties * 0.5) / g : 0; }
  standings.sort((x, y) => y.winPct - x.winPct || y.pointsFor - x.pointsFor);
  return standings;
}

// A matchup played over two weeks (the Family League's final) is saved under its second week as a running total. This
// gives back rows with one week's points in each: the second week without the first's ("banked" holds those), and the
// first week marked finished. For anything that compares single weeks; results and totals keep the original rows.
// A week carries on the one before it when the same two teams met then, that game never went final, and this week's
// projection stands well above what they already had.
function singleWeeks(rows) {
  const last = new Map(), sides = new Map();
  for (const r of rows) { const k = `${r.year}|${r.week}|${r.team_id}`, e = last.get(k); if (!e || new Date(r.ts) > new Date(e.ts)) last.set(k, r); }
  for (const r of last.values()) { const k = `${r.year}|${r.week}|${r.matchup_id}`; if (!sides.has(k)) sides.set(k, []); sides.get(k).push(r); }
  const bank = new Map(), firstLeg = new Set();
  for (const s of sides.values()) {
    if (s.length !== 2) continue;
    const was = s.map((r) => last.get(`${r.year}|${r.week - 1}|${r.team_id}`));
    if (!was[0] || !was[1] || was[0].matchup_id == null || was[0].matchup_id !== was[1].matchup_id || was.some((r) => r.all_starters_done)) continue;
    const goesOn = s.every((r, i) => { const px = r.pregame_expected_score != null ? r.pregame_expected_score : r.expected_score, b = Number(was[i].actual_score) || 0; return Number(r.actual_score) >= b - 8 && (px == null || Number(px) > b + 25); });
    if (!goesOn) continue;
    s.forEach((r, i) => { bank.set(`${r.year}|${r.week}|${r.team_id}`, Number(was[i].actual_score) || 0); firstLeg.add(`${r.year}|${r.week - 1}|${r.team_id}`); });
  }
  if (!bank.size) return rows;
  const less = (v, b) => (v == null ? v : Number(v) - b);
  return rows.map((r) => {
    const k = `${r.year}|${r.week}|${r.team_id}`, b = bank.get(k);
    if (b != null) return Object.assign({}, r, { banked: b, actual_score: less(r.actual_score, b), expected_score: less(r.expected_score, b), pregame_expected_score: less(r.pregame_expected_score, b) });
    return firstLeg.has(k) ? Object.assign({}, r, { all_starters_done: true }) : r;
  });
}

window.StandingsCore = { computeStandings, playoffWeekLabels, addMedianResults, singleWeeks };
