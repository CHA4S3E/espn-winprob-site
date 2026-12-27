// Multi-week matchups (e.g. a championship played over NFL weeks 16 and 17,
// scores added together). ESPN files such a matchup under its first matchup
// period (matchupPeriodId 16), so a poll in week 17 finds no matchup with
// matchupPeriodId === 17. These helpers find the matchup period that contains
// the current week and the points each side already banked in earlier weeks
// of it, so the poller can keep writing the combined score. Pure functions:
// see multiweek.test.js.

// matchupPeriods: ESPN settings.scheduleSettings.matchupPeriods, e.g.
// { "15": [15], "16": [16, 17] }. Returns { periodId, weeks } or null.
function periodForWeek(matchupPeriods, week) {
  for (const [pid, weeks] of Object.entries(matchupPeriods || {})) {
    const ws = (weeks || []).map(Number);
    if (ws.includes(Number(week))) return { periodId: Number(pid), weeks: ws.sort((a, b) => a - b) };
  }
  return null;
}

// Points this side scored in earlier weeks of the period. ESPN's
// pointsByScoringPeriod ({ "16": 121.4 }) when present, else `fallback`
// (the poller passes the last saved final score from the earlier week(s)).
function carryIn(side, weeks, week, fallback) {
  const earlier = (weeks || []).filter((w) => w < week);
  if (!earlier.length) return 0;
  const by = side && side.pointsByScoringPeriod;
  if (by && earlier.every((w) => by[w] != null || by[String(w)] != null)) {
    return earlier.reduce((s, w) => s + Number(by[w] != null ? by[w] : by[String(w)]), 0);
  }
  return Number(fallback) || 0;
}

// True if every side of these matchups has a roster for the current scoring
// period -- without it the poller would compute 0 points and must not write.
function rostersPresent(matchups) {
  return (matchups || []).every((m) => [m.home, m.away].every((s) => s && s.rosterForCurrentScoringPeriod && (s.rosterForCurrentScoringPeriod.entries || []).length));
}

// (The same as docs/standings-core.js's.)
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

module.exports = { periodForWeek, carryIn, rostersPresent, singleWeeks };
