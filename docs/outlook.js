// outlook.js -- Season Outlook page (replaces Playoff Race).
//
// The first block below (config, paging, Power Ratings, standings, color
// helpers, lastCompletedWeek) is duplicated from playoff-race.js / standings.js,
// the same cross-file-duplication convention every standalone page on this
// site follows. Everything after it is new.

if (!window.SUPABASE_CONFIG) {
  document.getElementById('loadingState').textContent =
    'Could not find Supabase configuration (config.js). Check that config.js is deployed alongside this page.';
  throw new Error('window.SUPABASE_CONFIG is missing -- config.js did not load or ran after this script');
}
const { url, anonKey } = window.SUPABASE_CONFIG;
const sb = window.supabase.createClient(url, anonKey);

const PAGE_SIZE = 1000;
async function fetchAllRows(buildQuery) {
  // First page alone, then further pages in parallel batches.
  const first = await buildQuery(0, PAGE_SIZE - 1);
  if (first.error) throw first.error;
  let all = first.data || [];
  if (all.length < PAGE_SIZE) return all;
  const BATCH = 4;
  let page = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const results = await Promise.all(
      Array.from({ length: BATCH }, (_, i) => {
        const from = (page + i) * PAGE_SIZE;
        return buildQuery(from, from + PAGE_SIZE - 1);
      })
    );
    let done = false;
    for (const { data, error } of results) {
      if (error) throw error;
      all = all.concat(data || []);
      if (!data || data.length < PAGE_SIZE) { done = true; break; }
    }
    if (done) break;
    page += BATCH;
  }
  return all;
}

function showError(headline, detail) {
  console.error(headline, detail);
  const loadingEl = document.getElementById('loadingState');
  loadingEl.style.display = 'block';
  if (window.PageState) PageState.errorBox(loadingEl, headline, detail, leagueSelect.value ? () => loadLeagueData(leagueSelect.value) : () => location.reload());
  else loadingEl.textContent = `${headline} -- check the browser console for details.`;
  document.getElementById('content').style.display = 'none';
  document.getElementById('emptyState').style.display = 'none';
}

const leagueSelect = document.getElementById('leagueSelect');
const loadingState = document.getElementById('loadingState');
const emptyState = document.getElementById('emptyState');
const contentEl = document.getElementById('content');

let allRows = [];
let teamInfo = {};
let leaguesById = {};
let currentLeague = null; // { id, name, playoff_spots, reseed_weeks }

// ============================================================
// Duplicated verbatim from standings.js -- same cross-file-duplication
// convention every other standalone page on this site already follows
// (see standings.js's own comment on themedColor for the reasoning).
// ============================================================
function normalCdf(z) {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  const erf = sign * y;
  return 0.5 * (1 + erf);
}

function extractPregameWinProb(rows) {
  const result = new Map();
  for (const r of rows) {
    if (r.pregame_win_prob == null) continue;
    const key = `${r.year}|${r.week}|${r.matchup_id}|${r.team_id}`;
    result.set(key, r.pregame_win_prob);
  }
  return result;
}

function computeStandings(rows, teamInfoMap, throughWeek) {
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
  function getRecord(teamId) {
    if (!records.has(teamId)) records.set(teamId, { wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 });
    return records.get(teamId);
  }

  for (const sides of matchupGroups.values()) {
    if (sides.length !== 2) continue;
    const [a, b] = sides;
    if (!a.all_starters_done || !b.all_starters_done) continue;
    const recA = getRecord(a.team_id), recB = getRecord(b.team_id);
    recA.pointsFor += a.actual_score; recA.pointsAgainst += b.actual_score;
    recB.pointsFor += b.actual_score; recB.pointsAgainst += a.actual_score;
    if (a.actual_score > b.actual_score) { recA.wins++; recB.losses++; }
    else if (b.actual_score > a.actual_score) { recB.wins++; recA.losses++; }
    else { recA.ties++; recB.ties++; }
  }

  const standings = [];
  for (const [teamId, rec] of records) {
    const gamesPlayed = rec.wins + rec.losses + rec.ties;
    const winPct = gamesPlayed ? (rec.wins + rec.ties * 0.5) / gamesPlayed : 0;
    standings.push({
      teamId, team: teamInfoMap[teamId] || { name: 'Unknown', color: '#888' },
      wins: rec.wins, losses: rec.losses, ties: rec.ties, winPct,
      pointsFor: rec.pointsFor, pointsAgainst: rec.pointsAgainst,
    });
  }

  // Points-for tiebreaker: ESPN's most common default -- same caveat as
  // standings.js: a league with a different real tiebreaker rule could
  // misorder two teams tied on record.
  standings.sort((x, y) => y.winPct - x.winPct || y.pointsFor - x.pointsFor);
  return standings;
}

// computeStandings only ever returns a row for a team that has at least
// one FINISHED matchup -- fine for the main Standings page (nothing to
// show for a team with zero games), but wrong here: the Playoff Picture,
// Next Reseed Matchups, and the simulation all need every real team in
// the league, including one that joined late or simply hasn't finished a
// game yet this season, starting from a 0-0 record rather than being
// silently left off entirely (which is exactly what made the Playoff
// Picture look "incomplete" -- a missing team isn't just missing from the
// picture, it also throws off reseed pairing counts and the simulation's
// own field size).
function fillMissingTeams(standings, teamIds, teamInfoMap) {
  const present = new Set(standings.map((s) => s.teamId));
  const missing = teamIds.filter((id) => !present.has(id));
  const combined = standings.concat(missing.map((id) => ({
    teamId: id, team: teamInfoMap[id] || { name: 'Unknown', color: '#888' },
    wins: 0, losses: 0, ties: 0, winPct: 0, pointsFor: 0, pointsAgainst: 0,
  })));
  combined.sort((x, y) => y.winPct - x.winPct || y.pointsFor - x.pointsFor);
  return combined;
}

function computePowerRatings(rows, teamIds, pregameWinProbByKey, throughWeek, opts) {
  // ----------------------------------------------------------------------
  // Power Rating v2. Replaces the old opponent-adjusted margin (SRS) +
  // z-score version, which swung ~12 points a week on average. Tested
  // against thousands of simulated seasons where each team's true strength
  // was known: this version moves ~2-3 points a week and ranks teams
  // measurably more accurately. Why the old one was jumpy:
  //   1. Margins include the OPPONENT's score. In fantasy your score doesn't
  //      depend on who you face, so adjusting for opponents only imported
  //      their noise -- roughly doubling the noise per game.
  //   2. The 0-100 score was a z-score against the league's CURRENT spread.
  //      Early in a season ratings are tightly bunched, so dividing by that
  //      tiny spread blew small gaps up into 1-vs-99 scores, and one team's
  //      week re-scaled everyone. It also silently cancelled the shrinkage
  //      toward average (shrinking every team equally is undone by
  //      re-standardizing), so the "prior" never actually calmed anything.
  // What this does instead:
  //   * Performance per game blends the ACTUAL score with the team's
  //     PREGAME PROJECTION (calibrated league-wide to the actual-score
  //     scale). A projection reflects roster strength and injuries without
  //     one week's luck, so it's far less noisy than a single score.
  //   * Each team's rating = recency-weighted average performance minus the
  //     league average, shrunk toward 0 by n/(n+priorK) -- now meaningful,
  //     because the score below is on a fixed scale.
  //   * ~85% of the rating is that predictive strength; ~15% is a
  //     "resume" term from actual win% (also shrunk), so winning counts a
  //     little even where the underlying numbers say it shouldn't.
  //   * Power Score = 100 * normalCdf(rating / scale), a FIXED scale (+12
  //     points of rating = ~84), so a team's score only moves when ITS
  //     numbers move, not because the rest of the league shifted.
  // Same return shape as before: Map teamId -> { score, rating, stdErr, gamesPlayed }.
  // ----------------------------------------------------------------------
  const o = opts || {};
  const decay = o.decay ?? 0.93;        // per-week memory; gentle recency
  const priorK = o.priorK ?? 5;         // effective games of "prior" pulling toward average
  const projWeight = o.projWeight ?? 0.6; // share of a game's signal taken from the pregame projection
  const resumeShare = o.resumeShare ?? 0.15;
  const resumeK = o.resumeK ?? 4;
  const resumePts = o.resumePts ?? 30;  // rating points a 100% vs 0% win rate would span
  const scale = o.scale ?? 12;
  const SD = 21;                        // per-team weekly score stddev, same as winProb.js

  // Latest row per matchup-team (final state) AND earliest row (the
  // pregame projection), unless the summary view already supplies it.
  const byKey = new Map();
  for (const r of rows) {
    if (throughWeek != null && r.week > throughWeek) continue;
    const key = `${r.year}|${r.week}|${r.matchup_id}|${r.team_id}`;
    const e = byKey.get(key);
    if (!e) { byKey.set(key, { latest: r, earliest: r }); continue; }
    if (new Date(r.ts) > new Date(e.latest.ts)) e.latest = r;
    if (new Date(r.ts) < new Date(e.earliest.ts)) e.earliest = r;
  }
  const matchupGroups = new Map();
  for (const e of byKey.values()) {
    const mKey = `${e.latest.year}|${e.latest.week}|${e.latest.matchup_id}`;
    if (!matchupGroups.has(mKey)) matchupGroups.set(mKey, []);
    matchupGroups.get(mKey).push(e);
  }

  const maxSeenWeek = throughWeek != null ? throughWeek : rows.reduce((m, r) => Math.max(m, r.week), 0);
  const sidesList = []; // one entry per finished team-game
  for (const group of matchupGroups.values()) {
    if (group.length !== 2) continue;
    const [a, b] = group;
    if (!a.latest.all_starters_done || !b.latest.all_starters_done) continue;
    const weight = Math.pow(decay, Math.max(0, maxSeenWeek - a.latest.week));
    for (const [me, opp] of [[a, b], [b, a]]) {
      const proj = me.latest.pregame_expected_score != null ? me.latest.pregame_expected_score : me.earliest.expected_score;
      const actual = me.latest.actual_score;
      const diff = actual - opp.latest.actual_score;
      sidesList.push({ team: me.latest.team_id, weight, actual, proj: proj != null ? Number(proj) : null, result: diff > 0 ? 1 : diff < 0 ? 0 : 0.5 });
    }
  }

  const result = new Map();
  if (!sidesList.length) {
    for (const id of teamIds) result.set(id, { score: 50, rating: 0, stdErr: SD, gamesPlayed: 0 });
    return result;
  }

  // Calibrate projections to the actual-score scale (a league-wide offset).
  let biasSum = 0, biasN = 0;
  for (const s of sidesList) if (s.proj != null) { biasSum += s.actual - s.proj; biasN++; }
  const bias = biasN ? biasSum / biasN : 0;

  const acc = new Map(teamIds.map((id) => [id, { n: 0, x: 0, w: 0 }]));
  let totN = 0, totX = 0;
  for (const s of sidesList) {
    const x = s.proj != null ? projWeight * (s.proj + bias) + (1 - projWeight) * s.actual : s.actual;
    totN += s.weight; totX += s.weight * x;
    const e = acc.get(s.team);
    if (!e) continue;
    e.n += s.weight; e.x += s.weight * x; e.w += s.weight * s.result;
  }
  const leagueMean = totX / totN;

  for (const id of teamIds) {
    const e = acc.get(id);
    const n = e.n;
    const predictive = n ? (n / (n + priorK)) * (e.x / n - leagueMean) : 0;
    const resume = n ? (n / (n + resumeK)) * (e.w / n - 0.5) * resumePts : 0;
    const rating = (1 - resumeShare) * predictive + resumeShare * resume;
    result.set(id, { score: 100 * normalCdf(rating / scale), rating, stdErr: SD / Math.sqrt(n + priorK), gamesPlayed: n });
  }
  return result;
}

// Same dark-mode color nudge as standings.js, duplicated for the same
// reason (standalone page, no shared module between them).
const pageTheme = document.documentElement.getAttribute('data-theme') || 'light';
function prHexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}
function prRgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}
function prRgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s, l = (max + min) / 2;
  if (max === min) { h = s = 0; }
  else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h, s, l };
}
function prHslToRgb(h, s, l) {
  let r, g, b;
  if (s === 0) { r = g = b = l; }
  else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return { r: r * 255, g: g * 255, b: b * 255 };
}
const PR_MIN_LIGHTNESS = 0.20;
const PR_TARGET_LIGHTNESS = 0.50;
function prIsTooCloseToBlack(hex) {
  try {
    const { r, g, b } = prHexToRgb(hex);
    return prRgbToHsl(r, g, b).l < PR_MIN_LIGHTNESS;
  } catch { return false; }
}
function themedColor(hex) {
  if (pageTheme !== 'dark' || !prIsTooCloseToBlack(hex)) return hex;
  try {
    const { r, g, b } = prHexToRgb(hex);
    const { h, s } = prRgbToHsl(r, g, b);
    const { r: nr, g: ng, b: nb } = prHslToRgb(h, s, PR_TARGET_LIGHTNESS);
    return prRgbToHex(nr, ng, nb);
  } catch { return hex; }
}
function renderTeamIcon(team) {
  if (team.logoUrl) return `<img class="team-icon-img" src="${team.logoUrl}" alt="">`;
  if (team.emoji) return `<span>${team.emoji}</span>`;
  return '';
}
function getCssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// ============================================================
function lastCompletedWeek(rows) {
  const latestByKey = new Map();
  for (const r of rows) {
    const key = `${r.year}|${r.week}|${r.matchup_id}|${r.team_id}`;
    const existing = latestByKey.get(key);
    if (!existing || new Date(r.ts) > new Date(existing.ts)) latestByKey.set(key, r);
  }
  const byWeekMatchup = new Map();
  for (const r of latestByKey.values()) {
    const wKey = r.week;
    if (!byWeekMatchup.has(wKey)) byWeekMatchup.set(wKey, new Map());
    const groups = byWeekMatchup.get(wKey);
    const mKey = `${r.year}|${r.matchup_id}`;
    if (!groups.has(mKey)) groups.set(mKey, []);
    groups.get(mKey).push(r);
  }
  let last = 0;
  for (const [week, groups] of byWeekMatchup) {
    const allDone = [...groups.values()].every((sides) => sides.length === 2 && sides.every((s) => s.all_starters_done));
    if (allDone && week > last) last = week;
  }
  return last;
}
const simCountSelect = document.getElementById('simCountSelect');

// ============================================================
// Season Outlook -- everything below is new to this page.
//
// What it answers, per team, as of any chosen week: how likely is each
// playoff outcome (make it, bye, semis, final, title), what record is it
// projected to finish with, and how does each remaining game look.
//
// How the odds are built (see simulateOutlook):
//   * Team strength = the SAME Power Rating Standings shows
//     (computePowerRatings, solved using only games through the chosen
//     week), blended with each team's last three scores so a team that's
//     heating up or cooling off moves the odds more than a season-long
//     average alone would.
//   * Remaining games use the REAL schedule when we have it (saved by the
//     poller into the `schedule` table -- migration 020). Standings-based
//     reseed weeks are re-paired inside every simulated season, exactly as
//     the old Playoff Race page did. Anything we still can't pair falls
//     back to a random opponent and is flagged on the page.
//   * Thousands of simulated seasons, then the playoff bracket itself is
//     simulated (byes for the top seeds, reseeding each round).
//   * "As of week X" recomputes all of that using only what was known after
//     week X -- nothing is stored, so improving the method later also
//     improves the old weeks.
// ============================================================
const REG_SEASON_END_DEFAULT_BASE = 17; // last fantasy week; the bracket's rounds count back from it
const SCORE_SD = 21;
const COLS_ALL = [
  ['playoffs', 'Make<br>Playoffs'], ['bye', '1st-Round<br>Bye'], ['semis', 'Make<br>Semis'],
  ['final', 'Make<br>Final'], ['title', 'Win<br>Title'],
];

const asOfSlider = document.getElementById('asOfSlider');
const asOfLabel = document.getElementById('asOfLabel');
const playBtn = document.getElementById('playBtn');
const regEndInput = document.getElementById('regEndInput');
const boardEl = document.getElementById('board');
const subtextEl = document.getElementById('subtext');
const noteEl = document.getElementById('note');

let scheduleRows = [];   // [{week, home_team_id, away_team_id}] for the current year
let state = {            // everything that doesn't change with the week slider
  teamIds: [], cw: 0, playoffSpots: 6, reseedWeeks: [], regEnd: 14, bracket: null,
  pregameMap: new Map(), pairingsByWeek: new Map(), scheduleWeeks: new Set(),
};
let asOfWeek = 1, sortKey = 'power';
const openTeams = new Set();
const outlookCache = new Map(); // `${week}|${sims}` -> results

function nextPow2(n) { let p = 1; while (p < n) p *= 2; return p; }
function seededMean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }

// ---------- data ----------
async function loadLeagues() {
  const { data, error } = await sb.from('leagues').select('id, slug, name, playoff_spots, reseed_weeks').order('name');
  if (error) { showError('Could not load leagues', error); return; }
  if (!data.length) { showError('No leagues found', 'The leagues table returned zero rows for this Supabase project.'); return; }
  leaguesById = Object.fromEntries(data.map((l) => [l.id, l]));
  leagueSelect.innerHTML = data.map((l) => `<option value="${l.id}">${l.name}</option>`).join('');
  if (window.PageState) PageState.pickLeague(leagueSelect, data);
  await loadLeagueData(data[0].id);
}

async function loadLeagueData(leagueId) {
  loadingState.style.display = 'block';
  contentEl.style.display = 'none';
  emptyState.style.display = 'none';
  currentLeague = leaguesById[leagueId];
  outlookCache.clear();

  // Outlook only changes when a week FINISHES, so the heavy download (the
  // whole season's game summary + schedule) is cached in this browser and
  // only repeated once the next week is completely final. Between those
  // moments a visit costs one tiny check (a dozen rows) plus the team list.
  const CACHE_KEY = `winProbOutlookCache:v1:${leagueId}`;
  const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // self-heal: never trust a cache older than a week
  const SUMMARY_COLS = 'year, week, matchup_id, team_id, is_home, actual_score, all_starters_done, ts, pregame_win_prob, pregame_expected_score';
  let cache = null;
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { cache = null; }
  if (cache && !(cache.rows && cache.rows.length && cache.year && cache.cw != null && Date.now() - cache.savedAt < CACHE_MAX_AGE_MS)) cache = null;
  // No saved schedule yet (migration pending / poller hasn't filled it) --
  // keep re-checking rather than freezing the "approximated" state.
  if (cache && !(cache.schedule && cache.schedule.length)) cache = null;

  const teamsPromise = sb.from('teams').select('id, espn_team_name, team_settings(color, display_name, emoji, logo_url)').eq('league_id', leagueId).then(({ data, error }) => { if (error) throw error; return data; });

  let teams, snapshots, schedule;
  let usedCache = false;
  try {
    if (cache) {
      // Has the NEXT week finished since we cached? Only that week's rows (~12) are looked at.
      const { data: nextRows, error: nextErr } = await sb.from('snapshot_summary')
        .select('matchup_id, team_id, all_starters_done, ts')
        .eq('league_id', leagueId).eq('year', cache.year).eq('week', cache.cw + 1);
      if (!nextErr) {
        const latest = new Map();
        for (const r of nextRows || []) {
          const k = `${r.matchup_id}|${r.team_id}`;
          if (!latest.has(k) || r.ts > latest.get(k).ts) latest.set(k, r);
        }
        const nextWeekFinal = latest.size > 0 && [...latest.values()].every((r) => r.all_starters_done);
        // Also catches a brand-new season (cache.year no longer the newest).
        const { data: newest } = await sb.from('snapshot_summary').select('year').eq('league_id', leagueId).order('year', { ascending: false }).limit(1);
        const newerYear = newest && newest[0] && newest[0].year > cache.year;
        if (!nextWeekFinal && !newerYear) {
          teams = await teamsPromise;
          snapshots = cache.rows;
          schedule = cache.schedule;
          usedCache = true;
        }
      }
    }
    if (!usedCache) {
      // Newest season only: older seasons are never used on this page.
      const { data: yr, error: yrErr } = await sb.from('snapshot_summary').select('year').eq('league_id', leagueId).order('year', { ascending: false }).limit(1);
      if (yrErr) throw yrErr;
      const newestYear = yr && yr[0] ? yr[0].year : null;
      [teams, snapshots, schedule] = await Promise.all([
        teamsPromise,
        newestYear == null ? Promise.resolve([]) : fetchAllRows((from, to) =>
          sb.from('snapshot_summary').select(SUMMARY_COLS)
            .eq('league_id', leagueId).eq('year', newestYear).order('ts').range(from, to)
        ),
        // Missing table (migration not run yet) or no rows yet is fine -- the
        // page falls back to approximating, and says so.
        fetchAllRows((from, to) => sb.from('schedule').select('year, week, home_team_id, away_team_id').eq('league_id', leagueId).eq('year', newestYear ?? 0).range(from, to))
          .catch((err) => { console.warn('schedule table not available yet:', err.message || err); return []; }),
      ]);
    }
  } catch (err) { showError('Could not load outlook data', err); return; }

  teamInfo = {};
  for (const t of teams) {
    const s = t.team_settings || {};
    teamInfo[t.id] = { name: s.display_name || t.espn_team_name, color: themedColor(s.color || '#888888'), emoji: s.emoji || '', logoUrl: s.logo_url || '' };
  }

  // Everything below is scoped to the NEWEST season in the data -- the
  // other pages key by week number only, which merges seasons together;
  // an outlook for THIS season has to ignore last year's weeks.
  const latestYear = snapshots.reduce((m, r) => Math.max(m, r.year), 0);
  allRows = snapshots.filter((r) => r.year === latestYear);
  scheduleRows = schedule.filter((r) => r.year === latestYear);

  const teamIds = Object.keys(teamInfo);
  const cw = lastCompletedWeek(allRows);
  if (!cw || !teamIds.length) { loadingState.style.display = 'none'; emptyState.style.display = 'block'; return; }
  if (!usedCache && allRows.length) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ year: latestYear, cw, savedAt: Date.now(), rows: allRows, schedule: scheduleRows }));
    } catch { /* storage full/unavailable -- just means no caching */ }
  }

  const rawSpots = currentLeague && currentLeague.playoff_spots;
  const playoffSpots = rawSpots == null ? Math.max(1, Math.floor(teamIds.length / 2)) : rawSpots;
  const size = nextPow2(Math.max(2, playoffSpots));
  const rounds = Math.round(Math.log2(size));
  let reseedWeeks = (currentLeague && currentLeague.reseed_weeks) || [];
  // Branford: weeks 12-14 are Swiss-style -- every week the standings re-pair neighbors (1v2, 3v4, ...), skipping any pair that
  // already met in these weeks (1v3 / 2v4 instead). Handled in simulateOutlook via state.swissWeeks.
  const swissWeeks = currentLeague && /branford/i.test(currentLeague.name || '') ? [12, 13, 14] : [];
  if (swissWeeks.length) reseedWeeks = [...new Set([...reseedWeeks, ...swissWeeks])].sort((a, b) => a - b);

  // Real pairings per week, preferring what actually happened/was posted:
  // matchups already in snapshots, then the saved schedule.
  const pairingsByWeek = new Map();
  const groups = new Map();
  for (const r of allRows) {
    const k = `${r.week}|${r.matchup_id}`;
    if (!groups.has(k)) groups.set(k, new Map());
    groups.get(k).set(r.team_id, r);
  }
  for (const [k, sides] of groups) {
    if (sides.size !== 2) continue;
    const wk = Number(k.split('|')[0]);
    if (!pairingsByWeek.has(wk)) pairingsByWeek.set(wk, []);
    pairingsByWeek.get(wk).push([...sides.keys()]);
  }
  const scheduleWeeks = new Set();
  for (const r of scheduleRows) {
    if (pairingsByWeek.has(r.week) && !scheduleWeeks.has(r.week)) continue; // snapshots win
    if (!pairingsByWeek.has(r.week)) pairingsByWeek.set(r.week, []);
    pairingsByWeek.get(r.week).push([r.home_team_id, r.away_team_id]);
    scheduleWeeks.add(r.week);
  }

  state = {
    teamIds, cw, playoffSpots, rawSpotsMissing: rawSpots == null, reseedWeeks, swissWeeks, size, byes: size - playoffSpots,
    // The regular season ends at the last scheduled week (or the last re-seed
    // week, if later -- the same rule the News Desk uses). The old
    // 17-minus-rounds guess put the Family League's end at week 15, but its
    // final takes two weeks (16 + 17), so its regular season ends at week 14.
    regEnd: (() => { const lastSched = scheduleRows.reduce((m, r) => Math.max(m, r.week), 0); const lastReseed = Math.max(0, ...reseedWeeks); return lastSched ? Math.max(lastSched, lastReseed) : REG_SEASON_END_DEFAULT_BASE - rounds; })(), // playoff weeks (cw beyond this) are handled by the bracket
    pregameMap: extractPregameWinProb(allRows), pairingsByWeek, scheduleWeeks,
    usedRealSchedule: scheduleRows.length > 0,
    year: latestYear, leagueId,
  };
  regEndInput.value = state.regEnd;
  regEndInput.min = 1;
  asOfSlider.min = 1; asOfSlider.max = cw;
  asOfWeek = cw; asOfSlider.value = cw;
  openTeams.clear();
  loadingState.style.display = 'none';
  emptyState.style.display = 'none';
  contentEl.style.display = 'block';
  render(true);
  if (window.siteEnter) window.siteEnter(boardEl, '.item'); // staggered entrance, same as Matchups cards
}

// ---------- odds engine ----------
// Seeded RNG (mulberry32): the same league / year / week / sim-count always gives the SAME odds, so a reload never moves them.
let _rngState = 1;
function seedRng(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  _rngState = h >>> 0 || 1;
}
function rand() {
  _rngState = (_rngState + 0x6D2B79F5) | 0;
  let t = Math.imul(_rngState ^ (_rngState >>> 15), 1 | _rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function sampleNormalFast(mu, sd) {
  const u1 = rand() || 1e-9, u2 = rand();
  return mu + sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}
const winProbFromMu = (mi, mj) => normalCdf((mi - mj) / (SCORE_SD * Math.SQRT2));

// Per-team expected score as of week W: league average, offset by the
// Power Rating (point-margin scale, zero-centered) blended with recent form.
function strengthAsOf(W) {
  const teamIds = state.teamIds;
  const ratings = computePowerRatings(allRows, teamIds, state.pregameMap, W);
  const standings = fillMissingTeams(computeStandings(allRows, teamInfo, W), teamIds, teamInfo);
  const totalGames = standings.reduce((s, t) => s + t.wins + t.losses + t.ties, 0);
  const lg = totalGames ? standings.reduce((s, t) => s + t.pointsFor, 0) / totalGames : 110;

  // Last-three-finished-scores per team (newest weighted most).
  const scoresByTeam = new Map(teamIds.map((id) => [id, []]));
  const latest = new Map();
  for (const r of allRows) {
    if (r.week > W || !r.all_starters_done) continue;
    const key = `${r.week}|${r.matchup_id}|${r.team_id}`;
    const ex = latest.get(key);
    if (!ex || new Date(r.ts) > new Date(ex.ts)) latest.set(key, r);
  }
  [...latest.values()].sort((a, b) => a.week - b.week).forEach((r) => { if (scoresByTeam.has(r.team_id)) scoresByTeam.get(r.team_id).push(r.actual_score); });
  const mix = Math.min(0.4, 0.15 + W * 0.03); // share given to recent form grows as there's more of it
  const mu = new Map();
  for (const id of teamIds) {
    const last = scoresByTeam.get(id).slice(-3);
    let recentDev = 0;
    if (last.length) { let ws = 0, s = 0; last.forEach((v, j) => { ws += j + 1; s += (j + 1) * v; }); recentDev = s / ws - lg; }
    const power = ratings.get(id)?.rating || 0;
    mu.set(id, lg + (1 - mix) * power + mix * recentDev);
  }
  return { ratings, standings, mu, lg };
}

// ---------- bracket geometry helpers (shared by the sim and bracket.js) ----------
// seedOrder(n): the bracket-position order of game "ranks" for n games in a
// round, e.g. 4 -> [1,4,2,3]. The first half of the positions is the LEFT
// side of the drawn bracket, the second half the RIGHT side.
function seedOrder(n) {
  let o = [1];
  while (o.length < n) { const m = o.length * 2; o = o.flatMap((s) => [s, m + 1 - s]); }
  return o;
}
// Places one round's games into bracket positions. `games` = [[teamX, teamY]];
// seedIdx(team) -> 0-based seed. Round 1 ranks a game by its best seed number
// (so byes leave gaps); later rounds rank by order of best seed. Within a game,
// `a` is the better seed.
function placeGames(games, seedIdx, r, size) {
  const nFull = Math.max(1, size / Math.pow(2, r));
  const order = seedOrder(nFull);
  const oriented = games.map(([x, y]) => (seedIdx(x) <= seedIdx(y) ? { a: x, b: y } : { a: y, b: x } ));
  oriented.sort((g, h) => seedIdx(g.a) - seedIdx(h.a));
  return oriented.map((g, i) => {
    const rank = r === 1 ? seedIdx(g.a) + 1 : i + 1;
    return { a: g.a, b: g.b, pos: Math.max(0, order.indexOf(rank)) };
  });
}

const pairKey = (a, b) => (String(a) < String(b) ? a + '|' + b : b + '|' + a);
// scen (optional, used by the playoff tools): { games: Map(pairKey -> winnerId) forces NEXT week's results,
//   teamWins: { id, wins } forces a team to win exactly `wins` of its remaining regular-season games (random which ones) }.
// The random seed ignores scen, so scenarios share the same dice and differences between them are signal, not noise.
// Certain-only clinch / elimination, from win counts alone (so it can never be wrong, but it only lights up once the math is airtight --
// it ignores who plays whom, which the Swiss weeks make unknowable). 'x' = clinched a playoff spot, 'e' = eliminated.
// Clinched: even if the team loses every remaining game, the other teams don't have enough wins to go around for `spots` of them to
// reach its win total (ties are assumed to go against it). Eliminated: even winning out, `spots` teams are already strictly ahead.
function clinchStatus(start, teamIds, g, spots) {
  const out = new Map(); if (g <= 0) return out;
  const cap = g * Math.floor(teamIds.length / 2);
  const wp = (id) => start.get(id).w + start.get(id).t / 2;
  for (const id of teamIds) {
    const w = wp(id), need = [];
    for (const o of teamIds) if (o !== id) { const n = Math.max(0, Math.ceil(w - wp(o))); if (n <= g) need.push(n); }
    need.sort((a, b) => a - b);
    let passers = 0, sum = 0;
    for (const n of need) { if (sum + n > cap) break; sum += n; passers++; }
    let ahead = 0; for (const o of teamIds) if (o !== id && wp(o) > w + g) ahead++;
    if (passers < spots) out.set(id, 'x'); else if (ahead >= spots) out.set(id, 'e');
  }
  return out;
}
function simulateOutlook(W, numSims, scen) {
  const scenKey = scen ? JSON.stringify([scen.games ? [...scen.games.entries()].sort() : null, scen.teamWins || null]) : '';
  const key = `${W}|${numSims}|${scenKey}`;
  if (outlookCache.has(key)) return outlookCache.get(key);
  const { teamIds, regEnd, playoffSpots, reseedWeeks, size, byes, pairingsByWeek } = state;
  seedRng(`${state.leagueId}|${state.year}|${W}|${numSims}`);
  const reseedSet = new Set(reseedWeeks);
  const swissSet = new Set(state.swissWeeks || []);
  const { ratings, mu } = strengthAsOf(W);
  // Records as of the end of the REGULAR season at most -- playoff games don't count toward seeding.
  const standings = fillMissingTeams(computeStandings(allRows, teamInfo, Math.min(W, regEnd)), teamIds, teamInfo);
  const start = new Map(standings.map((s) => [s.teamId, { w: s.wins, l: s.losses, t: s.ties, pf: s.pointsFor, pa: s.pointsAgainst || 0 }]));
  const stats = new Map(teamIds.map((id) => [id, { playoffs: 0, bye: 0, semis: 0, final: 0, title: 0, winSum: 0, wins: new Map(), gamesLeft: 0 }]));
  const approxWeeks = new Set();
  const oppCounts = new Map(); // `${week}|${team}` -> Map(opponent -> sims) for standings-matched weeks
  const seedCounts = new Map(); // seed index -> Map(team -> sims)
  const slotCounts = new Map(); // `${round}|${pos}|${a|b}` -> Map(team -> sims)

  // Rating uncertainty. A team's rating is an estimate from a handful of
  // games, not its true strength, so each simulated season first draws every
  // team's "true" expected score from a normal curve centered on the model's
  // estimate, with the rating's own standard error (21 / sqrt(games + 5),
  // from computePowerRatings). Early in a season that's wide, so a hot start
  // no longer reads as near-certain; late it's narrow and changes little.
  // The draw is shared by every game inside that simulated season, so a team
  // that is secretly better (or worse) is so for ALL of its remaining games
  // and the playoffs -- which is exactly what makes the odds less extreme.
  const strengthSE = new Map(teamIds.map((id) => [id, ratings.get(id)?.stdErr ?? 0]));
  let muSim = mu;

  function sortRec(rec) {
    return teamIds.slice().sort((x, y) => {
      const a = rec.get(x), b = rec.get(y);
      const ga = a.w + a.l + a.t, gb = b.w + b.l + b.t;
      const pa = ga ? (a.w + a.t / 2) / ga : 0, pb = gb ? (b.w + b.t / 2) / gb : 0;
      return pb - pa || b.pf - a.pf;
    });
  }
  const game = (a, b, rec, fw) => {
    let sa = sampleNormalFast(muSim.get(a), SCORE_SD), sb2 = sampleNormalFast(muSim.get(b), SCORE_SD);
    if (fw && ((fw === a && sa < sb2) || (fw === b && sb2 < sa))) { const t = sa; sa = sb2; sb2 = t; } // forced result: keep realistic scores, flip who won
    const ra = rec.get(a), rb = rec.get(b);
    ra.pf += sa; rb.pf += sb2; ra.pa += sb2; rb.pa += sa;
    if (sa > sb2) { ra.w++; rb.l++; } else if (sb2 > sa) { rb.w++; ra.l++; } else { ra.t++; rb.t++; }
  };
  const knockout = (a, b) => (sampleNormalFast(muSim.get(a), SCORE_SD) >= sampleNormalFast(muSim.get(b), SCORE_SD) ? a : b);

  // Branford Swiss weeks (the league's posted rules): standings by record then PF; split into CONTENDERS (can still mathematically
  // finish in the top `playoffSpots`) and ELIMINATED; neighbors play within each group (1v2, 3v4...); no repeats within these weeks
  // (the next team down swaps in); an odd contender group sends its lowest team against the top eliminated team; when two
  // non-repeat arrangements are equally valid, the team with the lower points-against gets the tougher (higher-ranked) opponent.
  function swissPairs(order, rec, wk, met) {
    const pk2 = (a, b) => (String(a) < String(b) ? a + '|' + b : b + '|' + a);
    const wpts = (id) => rec.get(id).w + rec.get(id).t / 2;
    const gamesLeft = regEnd - wk + 1; // includes this week
    // Eliminated = at least `playoffSpots` teams are already guaranteed to finish ahead (their current wins beat this team's best case)
    const contenders = [], eliminated = [];
    for (const id of order) {
      const best = wpts(id) + gamesLeft;
      let ahead = 0;
      for (const o of order) if (o !== id && wpts(o) > best) ahead++;
      (ahead >= playoffSpots ? eliminated : contenders).push(id);
    }
    const out = [];
    // Within a group: among all pairings that are valid (no repeats, partners within `maxGap` places of each other in the standings --
    // so neighbors, or the next team down swapping in), pick the one that best fits the schedule-luck adjustment: low points-against
    // (easier schedule so far) -> tougher (higher-ranked) opponent. PA only chooses between valid options; ties keep the plain
    // neighbor pairing (smallest total gap).
    const pairGroup = (list) => {
      const n = list.length; if (n < 2) return;
      const paOf = list.map((id) => rec.get(id).pa);
      const solve = (maxGap) => {
        let best = null;
        const used = new Array(n).fill(false), cur = [];
        const rec2 = (score, gapSum) => {
          let a = 0; while (a < n && used[a]) a++;
          if (a >= n) { if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && gapSum < best.gap)) best = { score, gap: gapSum, pairs: cur.slice() }; return; }
          used[a] = true;
          for (let b = a + 1; b < n && b - a <= maxGap; b++) {
            if (used[b] || met.has(pk2(list[a], list[b]))) continue;
            used[b] = true; cur.push([a, b]);
            // maximize sum(PA * opponent rank number): low PA paired with a small rank number (tougher), high PA with a large one (easier)
            rec2(score + paOf[a] * (b + 1) + paOf[b] * (a + 1), gapSum + (b - a));
            cur.pop(); used[b] = false;
          }
          used[a] = false;
        };
        if (n % 2 === 0) rec2(0, 0);
        return best;
      };
      let sol = null;
      for (let g = 2; g <= n && !sol; g++) sol = solve(g);
      if (!sol) { // no repeat-free arrangement at all: fall back to plain neighbors
        for (let k = 0; k + 1 < n; k += 2) { out.push([list[k], list[k + 1]]); met.add(pk2(list[k], list[k + 1])); }
        return;
      }
      for (const [a, b] of sol.pairs) { out.push([list[a], list[b]]); met.add(pk2(list[a], list[b])); }
    };
    if (contenders.length % 2 === 1 && eliminated.length) {
      const low = contenders.pop(), top = eliminated.shift();
      out.push([low, top]); met.add(pk2(low, top));
    }
    pairGroup(contenders); pairGroup(eliminated);
    return out;
  }

  for (let sim = 0; sim < numSims; sim++) {
    const rec = new Map();
    for (const [id, r] of start) rec.set(id, { ...r });
    muSim = new Map();
    for (const id of teamIds) muSim.set(id, mu.get(id) + sampleNormalFast(0, strengthSE.get(id)));
    // Swiss weeks: pairs that have already met in a Swiss week (real ones through week W, plus any paired earlier in this sim)
    const met = new Set();
    const pk = pairKey;
    let tw = null; // scenario: this team wins exactly N of its remaining games (which ones is random per simulated season)
    if (scen && scen.teamWins) {
      const wks = []; for (let w = W + 1; w <= regEnd; w++) wks.push(w);
      for (let i = wks.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [wks[i], wks[j]] = [wks[j], wks[i]]; }
      tw = { id: scen.teamWins.id, set: new Set(wks.slice(0, scen.teamWins.wins)) };
    }
    if (swissSet.size) for (const sw of swissSet) if (sw <= W && pairingsByWeek.has(sw)) for (const [a, b] of pairingsByWeek.get(sw)) met.add(pk(a, b));
    for (let wk = W + 1; wk <= regEnd; wk++) {
      let pairs;
      if (reseedSet.has(wk)) {
        const order = sortRec(rec); pairs = [];
        if (swissSet.has(wk)) {
          pairs = swissPairs(order, rec, wk, met);
        } else for (let i = 0; i + 1 < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
        for (const [a, b] of pairs) for (const [x, y] of [[a, b], [b, a]]) {
          const k = wk + '|' + x; let m = oppCounts.get(k); if (!m) { m = new Map(); oppCounts.set(k, m); }
          m.set(y, (m.get(y) || 0) + 1);
        }
      } else if (pairingsByWeek.has(wk)) {
        pairs = pairingsByWeek.get(wk);
      } else {
        approxWeeks.add(wk);
        const order = teamIds.slice();
        for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        pairs = [];
        for (let i = 0; i + 1 < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
      }
      for (const [a, b] of pairs) {
        let fw = null;
        if (wk === W + 1 && scen && scen.games) fw = scen.games.get(pairKey(a, b)) || null;
        if (!fw && tw && (a === tw.id || b === tw.id)) fw = tw.set.has(wk) ? tw.id : (a === tw.id ? b : a);
        game(a, b, rec, fw);
        if (sim === 0) { stats.get(a).gamesLeft++; stats.get(b).gamesLeft++; } }
    }
    const order = sortRec(rec);
    order.forEach((id) => { const s = stats.get(id); s.winSum += rec.get(id).w; const wm = s.wins; wm.set(rec.get(id).w, (wm.get(rec.get(id).w) || 0) + 1); });

    // ---- bracket ----
    const seeds = order.slice(0, playoffSpots);
    seeds.forEach((id, i) => { stats.get(id).playoffs++; let m = seedCounts.get(i); if (!m) { m = new Map(); seedCounts.set(i, m); } m.set(id, (m.get(id) || 0) + 1); });
    seeds.slice(0, byes).forEach((id) => stats.get(id).bye++);
    const seedOf = new Map(seeds.map((id, i) => [id, i]));
    let alive = seeds.slice();
    let semisMarked = false;
    let firstRound = true;
    const nRounds = Math.round(Math.log2(size));
    let roundNo = 1;
    let prevPos = new Map(); // team -> bracket position it held the previous round
    const n1 = size / 2, ord1 = seedOrder(n1);
    seeds.slice(0, byes).forEach((id, i) => prevPos.set(id, ord1.indexOf(i + 1)));
    const seedIdxFn = (t) => seedOf.get(t);
    while (alive.length > 1) {
      if (!semisMarked && alive.length <= 4) { alive.forEach((id) => stats.get(id).semis++); semisMarked = true; }
      if (alive.length <= 2) alive.forEach((id) => stats.get(id).final++);
      const byeTeams = firstRound ? alive.slice(0, byes) : [];
      const playing = firstRound ? alive.slice(byes) : alive;
      const winners = [];
      const games = [];
      for (let i = 0, j = playing.length - 1; i < j; i++, j--) { games.push([playing[i], playing[j]]); winners.push(knockout(playing[i], playing[j])); }
      if (playing.length % 2 === 1) winners.push(playing[Math.floor(playing.length / 2)]); // odd field: middle seed advances
      // Remember who sat where, so the page can show the most likely team per slot.
      const placed = placeGames(games, seedIdxFn, roundNo, size);
      const half = Math.max(1, size / Math.pow(2, roundNo)) / 2;
      const nextPrev = new Map();
      for (const g of placed) {
        let a = g.a, b = g.b;
        if (roundNo === nRounds && nRounds > 1) { // final: left-side finalist on top
          const left = (t) => (prevPos.has(t) ? prevPos.get(t) : 0) < size / Math.pow(2, roundNo - 1) / 2;
          if (!left(a) && left(b)) { const t = a; a = b; b = t; }
        }
        for (const [t, side] of [[a, 'a'], [b, 'b']]) {
          const k = roundNo + '|' + g.pos + '|' + side;
          let m = slotCounts.get(k); if (!m) { m = new Map(); slotCounts.set(k, m); }
          m.set(t, (m.get(t) || 0) + 1);
          nextPrev.set(t, g.pos);
        }
      }
      for (const t of byeTeams) if (!nextPrev.has(t)) nextPrev.set(t, prevPos.get(t));
      prevPos = nextPrev;
      alive = byeTeams.concat(winners).sort((x, y) => seedOf.get(x) - seedOf.get(y));
      firstRound = false;
      roundNo++;
    }
    stats.get(alive[0]).title++;
  }

  const certain = clinchStatus(start, teamIds, regEnd - Math.min(W, regEnd), playoffSpots);
  const result = new Map();
  const power = new Map(teamIds.map((id) => [id, ratings.get(id)?.score ?? 50]));
  for (const id of teamIds) {
    const s = stats.get(id), cur = start.get(id);
    result.set(id, {
      id, mu: mu.get(id), power: power.get(id), cur,
      status: certain.get(id) || '', playoffs: certain.get(id) === 'x' ? 1 : certain.get(id) === 'e' ? 0 : s.playoffs / numSims, bye: s.bye / numSims, semis: s.semis / numSims, final: s.final / numSims, title: s.title / numSims,
      exp: s.winSum / numSims, gamesLeft: s.gamesLeft,
      dist: s.wins, numSims,
    });
  }
  result.approxWeeks = [...approxWeeks].sort((a, b) => a - b);
  result.slotCounts = slotCounts;
  result.seedCounts = seedCounts;
  result.oppCounts = oppCounts;
  result.numSims = numSims;
  outlookCache.set(key, result);
  return result;
}

// ---------- rendering ----------
const pct = (p) => (p < 0.005 ? '<1%' : p > 0.995 ? '>99%' : Math.round(p * 100) + '%');
function activeCols() {
  const { byes, size, playoffSpots } = state;
  return COLS_ALL.filter(([k]) => (k !== 'bye' || byes > 0) && (k !== 'semis' || size > 4 || playoffSpots > 4));
}
function numSims() { return Number(simCountSelect.value) || 3000; }

function render(animate) {
  const sims = numSims();
  const W = asOfWeek;
  const cur = simulateOutlook(W, sims);
  const prev = W > 1 ? simulateOutlook(W - 1, sims) : null;
  const cols = activeCols();
  const gridCols = `34px 74px minmax(170px,1fr) 62px 62px repeat(${cols.length}, 74px)`;
  const rows = state.teamIds.map((id) => cur.get(id)).sort((a, b) => b[sortKey] - a[sortKey]);

  const head = `<div class="head" style="grid-template-columns:${gridCols}"><div class="gap"></div>
    <div data-k="power" class="${sortKey === 'power' ? 'sorted' : ''}">Power<br>Score ${sortKey === 'power' ? '↓' : ''}</div>
    <div class="teamh gap">Team</div><div class="gap">Current<br>Record</div><div class="gap">Projected<br>Record</div>
    ${cols.map(([k, l]) => `<div class="cellh ${sortKey === k ? 'sorted' : ''}" data-k="${k}">${l} ${sortKey === k ? '↓' : ''}</div>`).join('')}</div>`;
  const body = rows.map((x) => {
    const team = teamInfo[x.id] || { name: 'Unknown', color: '#888', emoji: '', logoUrl: '' };
    const p = prev ? prev.get(x.id) : null;
    const dPow = p ? x.power - p.power : 0;
    const gamesPlayed = x.cur.w + x.cur.l + x.cur.t;
    const projW = Math.round(x.exp), totalG = gamesPlayed + x.gamesLeft;
    const cells = cols.map(([k]) => {
      const d = p ? Math.round((x[k] - p[k]) * 100) : 0;
      const heat = Math.min(0.95, 0.04 + x[k] * 0.9).toFixed(2);
      return `<div class="cell ${k === 'title' ? 'title' : ''} ${x[k] > 0.7 ? 'hot' : ''}" style="--heat:${heat}"><span data-v="${x[k]}">${pct(x[k])}</span>${Math.abs(d) >= 3 ? `<em class="d">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</em>` : ''}</div>`;
    }).join('');
    return `<div class="item ${openTeams.has(x.id) ? 'open' : ''}" data-id="${x.id}" style="--tc:${team.color}">
      <div class="row" style="grid-template-columns:${gridCols}"><div class="chev">▶</div>
        <div class="rating">${x.power.toFixed(1)}${Math.abs(dPow) >= 0.05 ? `<small class="${dPow > 0 ? 'up' : 'down'}">${dPow > 0 ? '▲' : '▼'}${Math.abs(dPow).toFixed(1)}</small>` : ''}</div>
        <div class="team"><div class="logo">${team.logoUrl ? `<img src="${team.logoUrl}" alt="">` : (team.emoji || '')}</div><div class="tn"><b>${team.name}</b>${x.status ? `<span class="clinch ${x.status}" title="${x.status === 'x' ? 'Clinched a playoff spot' : 'Eliminated from playoff contention'}">${x.status}</span>` : ''}</div></div>
        <div class="rec">${x.cur.w}-${x.cur.l}${x.cur.t ? '-' + x.cur.t : ''}</div><div class="rec proj">${projW}-${Math.max(0, totalG - projW)}</div>${cells}</div>
      <div class="panel" data-panel></div></div>`;
  }).join('');
  boardEl.innerHTML = head + body;

  asOfLabel.textContent = `As of week ${W}`;
  asOfSlider.value = W;
  const left = state.regEnd - W;
  subtextEl.textContent = left > 0
    ? `Odds for the ${left} remaining regular-season ${left === 1 ? 'week' : 'weeks'} and the playoff bracket, using only what was known after week ${W}`
    : 'Final regular-season picture';

  const approx = cur.approxWeeks;
  const bits = [];
  bits.push(`Top ${state.playoffSpots} make the playoffs${state.byes ? `, top ${state.byes} get a first-round bye` : ''}${state.rawSpotsMissing ? ' (playoff spots not set for this league -- assuming half the league)' : ''}. Team strength is the Power Rating from Standings, blended with each team's last three scores; ${sims.toLocaleString()} simulated seasons per week.`);
  if (state.swissWeeks && state.swissWeeks.length) bits.push(`Weeks ${state.swissWeeks.join(', ')} are set fresh each week by the posted rules: teams still mathematically alive for the top ${state.playoffSpots} play each other (1v2, 3v4, …), eliminated teams play each other, no repeats within those weeks, an odd group sends its lowest contender against the top eliminated team, and a lower points-against gets the tougher opponent when options are otherwise equal.`);
  { const rs = state.reseedWeeks.filter((w) => !(state.swissWeeks || []).includes(w)); if (rs.length) bits.push(`Week${rs.length > 1 ? 's' : ''} ${rs.join(', ')} ${rs.length > 1 ? 'are' : 'is'} re-paired by standings inside every simulated season.`); }
  if (approx.length) bits.push(`<b>Week${approx.length > 1 ? 's' : ''} ${approx.join(', ')} use${approx.length > 1 ? '' : 's'} a random-opponent approximation</b> -- the real schedule for ${approx.length > 1 ? 'those weeks hasn’t' : 'that week hasn’t'} been saved yet${state.usedRealSchedule ? '' : ' (the poller saves it on its next run once migration 020 is applied)'}.`);
  bits.push('Odds are a simulation, not a guarantee.');
  noteEl.innerHTML = bits.join(' ');

  boardEl.querySelectorAll('.head [data-k]').forEach((h) => { h.onclick = () => { sortKey = h.dataset.k === 'rating' ? 'power' : h.dataset.k; render(); }; });
  boardEl.querySelectorAll('.item .row').forEach((r) => {
    r.onclick = () => {
      const item = r.parentNode, id = item.dataset.id;
      if (openTeams.has(id)) { openTeams.delete(id); item.classList.remove('open'); return; }
      openTeams.add(id); item.classList.add('open'); fillPanel(item);
    };
  });
  boardEl.querySelectorAll('.item.open').forEach(fillPanel);
  if (animate) countUp();
  window.__lastRender = [cur, W, !!animate];
  if (window.renderBracket) window.renderBracket(cur, W, !!animate);
}

function countUp() {
  boardEl.querySelectorAll('.cell span[data-v]').forEach((el) => {
    const to = Number(el.dataset.v), t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 450), e = 1 - Math.pow(1 - k, 3); el.textContent = pct(to * e); if (k < 1) requestAnimationFrame(step); else el.textContent = pct(to); };
    requestAnimationFrame(step);
  });
  renderTools();
}

function fillPanel(item) {
  const id = item.dataset.id, W = asOfWeek, sims = numSims();
  const x = simulateOutlook(W, sims).get(id);
  const team = teamInfo[id];

  // Remaining schedule with per-game win odds
  const games = [];
  const swissShown = new Set(); // opponents already shown for this team in earlier Swiss weeks (the sim never repeats them either)
  for (let wk = W + 1; wk <= state.regEnd; wk++) {
    if (state.reseedWeeks.includes(wk)) {
      // Matched by standings inside every simulated season: show the opponent
      // this team most often draws, as a tentative matchup.
      const cnt = simulateOutlook(W, sims).oppCounts.get(wk + '|' + id);
      let best = null, bestN = 0;
      const isSwiss = (state.swissWeeks || []).includes(wk);
      if (cnt) for (const [o, n] of cnt) if (n > bestN && !(isSwiss && swissShown.has(o))) { best = o; bestN = n; }
      if (best && isSwiss) swissShown.add(best);
      if (best) { const o = simulateOutlook(W, sims).get(best); games.push({ wk, opp: best, p: winProbFromMu(x.mu, o.mu), tent: bestN / sims }); }
      else games.push({ wk, label: 'Matched by standings (reseed week)' });
      continue;
    }
    const pairs = state.pairingsByWeek.get(wk);
    const pair = pairs && pairs.find(([a, b]) => a === id || b === id);
    if (!pair) { games.push({ wk, label: pairs ? 'Bye' : 'Opponent not saved yet' }); continue; }
    const opp = pair[0] === id ? pair[1] : pair[0];
    const o = simulateOutlook(W, sims).get(opp);
    games.push({ wk, opp, p: winProbFromMu(x.mu, o.mu) });
  }
  const sched = games.length ? games.map((g) => g.opp
    ? `<div class="g"><span class="w">Wk ${g.wk}</span><span class="opp" ${g.tent != null ? `title="Reseed week: matched by standings. ${Math.round(g.tent * 100)}% of simulated seasons pair these two."` : ''}>${teamInfo[g.opp].emoji ? teamInfo[g.opp].emoji + ' ' : ''}${teamInfo[g.opp].name}${g.tent != null ? ` <span class="muted">(likely · ${Math.round(g.tent * 100)}%)</span>` : ''}</span><div class="bar"><i style="width:${g.p * 100}%"></i></div><span class="p">${Math.round(g.p * 100)}%</span></div>`
    : `<div class="g"><span class="w">Wk ${g.wk}</span><span class="opp muted">${g.label}</span><span></span><span></span></div>`).join('')
    : '<div class="g"><span class="opp muted">No regular-season games left.</span></div>';

  // Odds history across every as-of week (all cached after the first open)
  const weeks = []; for (let w = 1; w <= state.cw; w++) weeks.push(w);
  const po = weeks.map((w) => simulateOutlook(w, sims).get(id).playoffs);
  const ti = weeks.map((w) => simulateOutlook(w, sims).get(id).title);
  const Wd = 360, Hd = 110, n = Math.max(1, weeks.length - 1);
  const px = (i) => 10 + (i / n) * (Wd - 20), py = (v) => Hd - 8 - v * (Hd - 18);
  const line = (vals, upto) => vals.slice(0, upto).map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
  const mk = W - 1;
  const svg = `<svg viewBox="0 0 ${Wd} ${Hd}" preserveAspectRatio="none">
    ${[0, .5, 1].map((v) => `<line x1="10" x2="${Wd - 10}" y1="${py(v)}" y2="${py(v)}" stroke="var(--border)" stroke-dasharray="2 4"/>`).join('')}
    <path d="${line(po, weeks.length)}" fill="none" stroke="${team.color}" stroke-width="1" opacity=".3" stroke-dasharray="3 4"/>
    <path d="${line(po, W)}" fill="none" stroke="${team.color}" stroke-width="2.4" stroke-linecap="round"/>
    <path d="${line(ti, W)}" fill="none" stroke="#f4c430" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="${px(mk)}" x2="${px(mk)}" y1="4" y2="${Hd - 4}" stroke="var(--fg)" opacity=".35"/>
    <circle cx="${px(mk)}" cy="${py(po[mk])}" r="4" fill="${team.color}"/><circle cx="${px(mk)}" cy="${py(ti[mk])}" r="4" fill="#f4c430"/></svg>`;

  // Final regular-season wins distribution
  const centre = Math.round(x.exp), lo = Math.max(0, centre - 4), hi = lo + 8;
  const vals = []; for (let w = lo; w <= hi; w++) vals.push((x.dist.get(w) || 0) / x.numSims);
  const mx = Math.max(...vals, 0.001);
  const dist = vals.map((v, i) => `<div class="${lo + i === centre ? 'cur' : ''}" style="height:${(v / mx) * 100}%" title="${Math.round(v * 100)}% finish with ${lo + i} wins"><em>${lo + i}</em></div>`).join('');

  item.querySelector('[data-panel]').innerHTML = `<div class="trend"><h4>How the odds have moved</h4>${svg}
      <div class="legend2"><span><i style="background:${team.color}"></i>Make playoffs</span><span><i style="background:#f4c430"></i>Win title</span><span>marker = week ${W}</span></div>
      <h4 style="margin-top:16px">Final regular-season wins</h4><div class="distwrap"><div class="dist">${dist}</div></div></div>
    <div><h4>Remaining schedule &middot; win odds</h4><div class="sched">${sched}</div></div>`;
}


// ============================== PLAYOFF TOOLS ==============================
// "What I need" (win-count paths + a scenario picker for next week's games) and the rooting guide (how much each of next
// week's results moves the chosen team's playoff odds). All of it is the same simulation as the table above, just with
// chosen results forced -- so the numbers always agree with the board.
const tools = { team: null, picks: new Map(), W: null, league: null, token: 0, rootCache: new Map() };
const toolSims = () => Math.min(numSims(), 3000);
const tick = () => new Promise((r) => setTimeout(r, 0));
const tName = (id) => (teamInfo[id] ? teamInfo[id].name : '?');
const tIcon = (id) => (teamInfo[id] ? `<span class="tl-ic">${renderTeamIcon(teamInfo[id])}</span>` : '');
const tPct = (p) => (p < 0.005 ? '<1%' : p > 0.995 ? '>99%' : Math.round(p * 100) + '%');
const tDelta = (d) => { const v = Math.round(d * 100); return v === 0 ? '±0' : (v > 0 ? '+' : '') + v; };

function nextWeekGames(W) {
  const wk = W + 1;
  if (wk > state.regEnd) return [];
  const base = simulateOutlook(W, toolSims());
  const pairs = [];
  if (state.reseedWeeks.includes(wk)) {
    const seen = new Set();
    const rank = state.teamIds.slice().sort((a, b) => base.get(b).power - base.get(a).power);
    for (const id of rank) {
      if (seen.has(id)) continue;
      const cnt = base.oppCounts.get(wk + '|' + id); if (!cnt) continue;
      let best = null, bn = 0; for (const [o, n] of cnt) if (n > bn) { best = o; bn = n; }
      if (best && !seen.has(best)) { seen.add(id); seen.add(best); pairs.push([id, best]); }
    }
  } else (state.pairingsByWeek.get(wk) || []).forEach((p) => pairs.push(p));
  return pairs;
}

function ensureToolsShell() {
  let el = document.getElementById('tools');
  if (el) return el;
  el = document.createElement('section'); el.id = 'tools'; el.className = 'tools';
  el.innerHTML = `<h2 class="tl-title">Playoff tools</h2><div class="tl-sub" id="tlSub"></div>
    <div class="tl-bar"><label>Team <select id="tlTeam"></select></label></div>
    <div class="tl-grid"><div class="tl-card" id="tlPaths"></div><div class="tl-card" id="tlScen"></div><div class="tl-card tl-wide" id="tlRoot"></div></div>`;
  contentEl.appendChild(el);
  el.querySelector('#tlTeam').addEventListener('change', (e) => { tools.team = e.target.value; try { localStorage.setItem('winProbToolsTeam:' + leagueSelect.value, tools.team); } catch (err) { /* ignore */ } tools.picks.clear(); renderTools(true); });
  return el;
}

function renderTools(force) {
  const el = ensureToolsShell();
  const W = asOfWeek, sims = toolSims();
  const games = nextWeekGames(W);
  if (W >= state.regEnd || !games.length) { el.hidden = true; return; }
  el.hidden = false;
  if (tools.league !== leagueSelect.value || tools.W !== W) { tools.picks.clear(); tools.rootCache.clear(); }
  tools.league = leagueSelect.value; tools.W = W;
  const sel = el.querySelector('#tlTeam');
  if (!tools.team || !state.teamIds.includes(tools.team) || sel.dataset.league !== leagueSelect.value) {
    let saved = null; try { saved = localStorage.getItem('winProbToolsTeam:' + leagueSelect.value); } catch (e) { /* ignore */ }
    tools.team = saved && state.teamIds.includes(saved) ? saved : state.teamIds[0];
    sel.innerHTML = state.teamIds.map((id) => `<option value="${id}">${esc2(tName(id))}</option>`).join('');
    sel.dataset.league = leagueSelect.value;
  }
  sel.value = tools.team;
  el.querySelector('#tlSub').textContent = `Week ${W + 1} games and your last ${state.regEnd - W} regular-season ${state.regEnd - W === 1 ? 'game' : 'games'} · same simulation as the table above`;
  renderPaths(W, sims); renderScenario(W, sims, games); renderRoot(W, sims, games);
}
const esc2 = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// --- What I need: odds by how many of the remaining games the team wins ---
async function renderPaths(W, sims) {
  const box = document.getElementById('tlPaths'), my = ++tools.token, id = tools.team, g = state.regEnd - W;
  box.innerHTML = `<h3>What ${esc2(tName(id))} needs</h3><div class="tl-muted">Calculating…</div>`;
  const base = simulateOutlook(W, sims).get(id);
  const rows = [];
  for (let j = g; j >= 0; j--) {
    await tick(); if (my !== tools.token || id !== tools.team) return;
    rows.push({ j, r: simulateOutlook(W, sims, { teamWins: { id, wins: j } }).get(id) });
  }
  const hasBye = state.byes > 0;
  const label = (j) => (j === g ? `Win all ${g}` : j === 0 ? `Lose all ${g}` : `Win ${j} of ${g}`);
  const fav = rows.find((x) => x.r.playoffs >= 0.5), safe = rows.find((x) => x.r.playoffs >= 0.9);
  const line = !fav ? `Even winning out leaves ${esc2(tName(id))} under 50% to make the playoffs.`
    : `<b>${fav.j === g ? 'Win out' : `${fav.j}+ wins`}</b> makes the playoffs more likely than not${safe ? `; <b>${safe.j === g ? 'winning out' : safe.j + '+ wins'}</b> makes it close to safe (90%+)` : ''}.`;
  box.innerHTML = `<h3>What ${esc2(tName(id))} needs</h3><div class="tl-line">${line}</div>
    <table class="tl-tbl"><thead><tr><th></th><th>Playoffs</th>${hasBye ? '<th>Bye</th>' : ''}<th>Title</th></tr></thead><tbody>
    <tr class="base"><td>Right now</td><td>${tPct(base.playoffs)}</td>${hasBye ? `<td>${tPct(base.bye)}</td>` : ''}<td>${tPct(base.title)}</td></tr>
    ${rows.map((x) => `<tr><td>${label(x.j)}</td><td><span class="tl-bar2" style="--p:${x.r.playoffs}"></span>${tPct(x.r.playoffs)}</td>${hasBye ? `<td>${tPct(x.r.bye)}</td>` : ''}<td>${tPct(x.r.title)}</td></tr>`).join('')}</tbody></table>
    <div class="tl-muted">Which games you win is random in each simulated season, so this shows how much the number of wins matters.</div>`;
}

// --- Scenario: pick results for next week's games ---
async function renderScenario(W, sims, games) {
  const box = document.getElementById('tlScen'), id = tools.team;
  const rowsHtml = games.map(([a, b]) => {
    const k = pairKey(a, b), pick = tools.picks.get(k) || '';
    const btn = (val, txt) => `<button type="button" class="${pick === val ? 'on' : ''}" data-k="${k}" data-v="${val}">${txt}</button>`;
    return `<div class="tl-g ${a === id || b === id ? 'mine' : ''}"><span class="tl-t r"><span class="n">${esc2(tName(a))}</span> ${tIcon(a)}</span><span class="tl-seg">${btn(a, '◀ Win')}${btn('', 'Sim')}${btn(b, 'Win ▶')}</span><span class="tl-t">${tIcon(b)} <span class="n">${esc2(tName(b))}</span></span></div>`;
  }).join('');
  box.innerHTML = `<h3>Set week ${W + 1}'s results</h3><div class="tl-muted">Pick winners and see how ${esc2(tName(id))}'s odds move. "Sim" leaves a game to the simulation.</div>
    <div class="tl-games">${rowsHtml}</div><div id="tlScenOut" class="tl-out"></div><button type="button" class="tl-reset" id="tlReset" ${tools.picks.size ? '' : 'hidden'}>Reset</button>`;
  box.querySelectorAll('.tl-seg button').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.v) tools.picks.set(b.dataset.k, b.dataset.v); else tools.picks.delete(b.dataset.k);
    renderScenario(W, sims, games);
  }));
  box.querySelector('#tlReset').addEventListener('click', () => { tools.picks.clear(); renderScenario(W, sims, games); });
  const out = box.querySelector('#tlScenOut');
  if (!tools.picks.size) { out.innerHTML = '<div class="tl-muted">No results picked yet.</div>'; return; }
  out.innerHTML = '<div class="tl-muted">Calculating…</div>'; await tick();
  const base = simulateOutlook(W, sims), sc = simulateOutlook(W, sims, { games: new Map(tools.picks) });
  if (id !== tools.team) return;
  const a = base.get(id), b = sc.get(id), hasBye = state.byes > 0;
  const cell = (lab, x, y) => `<div class="tl-m"><span>${lab}</span><b>${tPct(y)}</b><em class="${y - x > 0.004 ? 'up' : y - x < -0.004 ? 'dn' : ''}">${tDelta(y - x)}</em></div>`;
  const movers = state.teamIds.filter((t) => t !== id).map((t) => ({ t, d: sc.get(t).playoffs - base.get(t).playoffs })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 3).filter((m) => Math.abs(m.d) >= 0.005);
  out.innerHTML = `<div class="tl-ms">${cell('Playoffs', a.playoffs, b.playoffs)}${hasBye ? cell('Bye', a.bye, b.bye) : ''}${cell('Title', a.title, b.title)}</div>
    ${movers.length ? `<div class="tl-muted">Also moved: ${movers.map((m) => `${esc2(tName(m.t))} <b class="${m.d > 0 ? 'up' : 'dn'}">${tDelta(m.d)}</b>`).join(' · ')}</div>` : ''}`;
}

// --- Rooting guide: each game's swing on the chosen team's playoff odds ---
async function renderRoot(W, sims, games) {
  const box = document.getElementById('tlRoot'), id = tools.team, my = tools.token;
  box.innerHTML = `<h3>Rooting guide for ${esc2(tName(id))}</h3><div class="tl-muted">Calculating every result…</div>`;
  const out = [];
  const base = simulateOutlook(W, sims).get(id);
  for (const [a, b] of games) {
    const ck = `${W}|${sims}|${id}|${pairKey(a, b)}`;
    let v = tools.rootCache.get(ck);
    if (!v) {
      await tick(); if (my !== tools.token || id !== tools.team) return;
      const A = simulateOutlook(W, sims, { games: new Map([[pairKey(a, b), a]]) }).get(id);
      await tick(); if (my !== tools.token || id !== tools.team) return;
      const B = simulateOutlook(W, sims, { games: new Map([[pairKey(a, b), b]]) }).get(id);
      v = { A, B }; tools.rootCache.set(ck, v);
    }
    out.push({ a, b, A: v.A, B: v.B, swing: v.A.playoffs - v.B.playoffs, mine: a === id || b === id });
  }
  if (my !== tools.token || id !== tools.team) return;
  out.sort((x, y) => (y.mine - x.mine) || Math.abs(y.swing) - Math.abs(x.swing));
  const rows = out.map((g) => {
    if (g.mine) {
      const opp = g.a === id ? g.b : g.a, win = g.a === id ? g.A : g.B, lose = g.a === id ? g.B : g.A;
      return `<div class="tl-r mine"><div class="tl-rl">Your game vs ${esc2(tName(opp))}</div><div class="tl-rv">Win <b class="up">${tPct(win.playoffs)}</b> · Lose <b class="dn">${tPct(lose.playoffs)}</b></div><div class="tl-rs">${Math.round(Math.abs(g.swing) * 100)} pt swing</div></div>`;
    }
    const sw = Math.abs(g.swing), fav = g.swing >= 0 ? g.a : g.b, dog = fav === g.a ? g.b : g.a, hi = g.swing >= 0 ? g.A : g.B, lo = g.swing >= 0 ? g.B : g.A;
    if (sw < 0.005) return `<div class="tl-r flat"><div class="tl-rl">${esc2(tName(g.a))} vs ${esc2(tName(g.b))}</div><div class="tl-rv tl-muted">Doesn't matter for you</div><div class="tl-rs"></div></div>`;
    return `<div class="tl-r"><div class="tl-rl">Root for <b>${esc2(tName(fav))}</b> <span class="tl-muted">over ${esc2(tName(dog))}</span></div><div class="tl-rv"><b class="up">${tPct(hi.playoffs)}</b> if they win · <b class="dn">${tPct(lo.playoffs)}</b> if not</div><div class="tl-rs">${Math.round(sw * 100)} pt swing</div></div>`;
  }).join('');
  box.innerHTML = `<h3>Rooting guide for ${esc2(tName(id))}</h3><div class="tl-muted">Week ${W + 1}, ranked by how much each result changes ${esc2(tName(id))}'s playoff odds (now ${tPct(base.playoffs)}).</div><div class="tl-rows">${rows}</div>`;
}

// ---------- controls ----------
let playTimer = null;
asOfSlider.addEventListener('input', () => { asOfWeek = Number(asOfSlider.value); render(true); });
playBtn.addEventListener('click', () => {
  if (playTimer) { clearInterval(playTimer); playTimer = null; playBtn.textContent = '▶ Play'; return; }
  if (asOfWeek >= state.cw) asOfWeek = 1;
  playBtn.textContent = '⏸ Pause'; render(true);
  playTimer = setInterval(() => {
    if (asOfWeek >= state.cw) { clearInterval(playTimer); playTimer = null; playBtn.textContent = '▶ Play'; return; }
    asOfWeek++; render(true);
  }, 1400);
});
regEndInput.addEventListener('change', () => { state.regEnd = Math.max(1, Number(regEndInput.value) || state.regEnd); outlookCache.clear(); render(true); });
simCountSelect.addEventListener('change', () => { outlookCache.clear(); render(true); });
leagueSelect.addEventListener('change', () => loadLeagueData(leagueSelect.value));

loadLeagues();
