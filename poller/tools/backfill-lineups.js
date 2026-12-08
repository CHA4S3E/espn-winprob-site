// Backfill the News Desk's saved lineups (the `lineups` table) for past weeks and seasons, from
// ESPN's box scores, so its season and all-time player stats (team MVPs, positions...) cover
// everything, not just the weeks since the poller started saving lineups.
//
//   node tools/backfill-lineups.js                  dry run: fetches and reports, writes nothing
//   node tools/backfill-lineups.js --apply          writes the lineups
//   node tools/backfill-lineups.js --from=2024      first season (default 2024)
//
// Needs SUPABASE_URL and SUPABASE_SERVICE_KEY (the poller's own secrets); each league's ESPN
// cookies come from the leagues table, exactly as the poller reads them. The GitHub Actions
// workflow "Backfill News Desk lineups" runs it.
//
// Which of our teams an ESPN team was in a past season: ESPN's team numbers are slots, and a
// slot can change hands between seasons, so they're matched by score instead -- each past week's
// ESPN matchups against that week's games entered on the Settings page (legacy_matchups), the
// side with the same score being the same team. A team that has since left the league (a
// legacy-only team) is skipped: lineups belong to current teams. The current season maps by ESPN
// team number, as the poller does. Weeks already saved are never overwritten (the poller's own
// saves have more detail); only finished weeks of the current season are filled.
const { createClient } = require('@supabase/supabase-js');
const PRO_TEAM_MAP = require('../lib/proTeamMap');
const { buildPlayers } = require('../lib/lineups');

const APPLY = process.argv.includes('--apply');
const FROM = Number((process.argv.find((a) => a.startsWith('--from=')) || '--from=2024').slice(7));
const FANTASY_BASE = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons';
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r1 = (x) => Math.round((Number(x) || 0) * 10) / 10;

async function espnWeek(league, year, week) {
  const url = `${FANTASY_BASE}/${year}/segments/0/leagues/${league.espn_league_id}?view=mBoxscore&view=mMatchupScore&view=mTeam&scoringPeriodId=${week}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { Cookie: `espn_s2=${league.espn_s2}; SWID=${league.swid}`, Accept: 'application/json' } });
    if (res.ok) return res.json();
    if (attempt >= 3 || res.status === 404) throw new Error(`ESPN ${res.status} for ${league.slug} ${year} week ${week}`);
    await sleep(2000 * attempt);
  }
}
// One scoring period's matchups, each side with its points and its box-score roster.
function sidesOf(json, week) {
  const out = [];
  for (const m of json.schedule || []) {
    for (const key of ['home', 'away']) {
      const s = m[key]; if (!s || !s.rosterForCurrentScoringPeriod) continue;
      const entries = (s.rosterForCurrentScoringPeriod.entries || []).map((e) => {
        const p = e.playerPoolEntry && e.playerPoolEntry.player; if (!p) return e;
        p.proTeamAbbrev = PRO_TEAM_MAP[p.proTeamId] || null;
        p.stats = (p.stats || []).filter((st) => st.scoringPeriodId === week); // (this week's lines, not season totals)
        return e;
      });
      out.push({ espnTeamId: s.teamId, matchupId: m.id, points: r1(s.totalPointsLive != null ? s.totalPointsLive : s.totalPoints), entries, oneWeek: m.matchupPeriodId === week || !m.matchupPeriodId });
    }
  }
  return out;
}

async function main() {
  const { data: leagues, error } = await supabase.from('leagues').select('*');
  if (error) throw error;
  const thisYear = new Date().getMonth() < 2 ? new Date().getFullYear() - 1 : new Date().getFullYear(); // (Jan-Feb belong to last season)
  let totalSaved = 0, totalSkipped = 0;
  for (const league of leagues) {
    if (!league.espn_league_id || !league.espn_s2 || !league.swid) { console.log(`[${league.slug}] no ESPN credentials, skipped`); continue; }
    const { data: teams } = await supabase.from('teams').select('id, espn_team_id').eq('league_id', league.id);
    const bySlot = new Map((teams || []).map((t) => [Number(t.espn_team_id), t.id]));
    const live = new Set((teams || []).map((t) => t.id));
    for (let year = FROM; year <= thisYear; year++) {
      // what's already saved (never overwritten)
      const { data: have } = await supabase.from('lineups').select('week, team_id').eq('league_id', league.id).eq('year', year);
      const saved = new Set((have || []).map((r) => r.week + '|' + r.team_id));
      // the season's weeks: the current season up to its last finished week, past seasons through 17
      let lastWeek = 17;
      if (year === thisYear) {
        const { data: sum } = await supabase.from('snapshot_summary').select('week, all_starters_done').eq('league_id', league.id).eq('year', year).order('week', { ascending: false }).limit(400);
        const done = new Map(); for (const r of sum || []) { const d = done.get(r.week); done.set(r.week, (d == null ? true : d) && r.all_starters_done); }
        lastWeek = Math.max(0, ...[...done.entries()].filter(([, d]) => d).map(([w]) => w));
      }
      // past seasons: legacy games, for matching ESPN slots to our teams by score
      let legacy = [];
      if (year < thisYear) {
        const { data } = await supabase.from('legacy_matchups').select('week, home_live_team_id, away_live_team_id, home_legacy_team_id, away_legacy_team_id, home_score, away_score').eq('league_id', league.id).eq('year', year);
        legacy = data || [];
        if (!legacy.length) { console.log(`[${league.slug}] ${year}: no past games entered on the Settings page, so its teams can't be matched -- skipped`); continue; }
      }
      const weeks = new Map(); const votes = new Map(); // espn slot -> Map(our id or 'legacy' -> count)
      for (let w = 1; w <= lastWeek; w++) {
        let json; try { json = await espnWeek(league, year, w); } catch (e) { console.log(`  ${e.message}`); continue; }
        const sides = sidesOf(json, w); if (!sides.length) continue;
        weeks.set(w, sides);
        if (year < thisYear) {
          const games = legacy.filter((g) => g.week === w);
          const byMatchup = new Map(); for (const s of sides) { if (!byMatchup.has(s.matchupId)) byMatchup.set(s.matchupId, []); byMatchup.get(s.matchupId).push(s); }
          for (const pair of byMatchup.values()) {
            if (pair.length !== 2 || !pair[0].oneWeek) continue;
            const g = games.find((x) => { const a = r1(x.home_score), b = r1(x.away_score); return (a === pair[0].points && b === pair[1].points) || (a === pair[1].points && b === pair[0].points); });
            if (!g) continue;
            const homeFirst = r1(g.home_score) === pair[0].points && r1(g.away_score) === pair[1].points;
            const idFor = (home) => (home ? g.home_live_team_id : g.away_live_team_id) || 'legacy';
            for (const [s, home] of [[pair[0], homeFirst], [pair[1], !homeFirst]]) { const v = votes.get(s.espnTeamId) || new Map(); const k = idFor(home); v.set(k, (v.get(k) || 0) + 1); votes.set(s.espnTeamId, v); }
          }
        }
        await sleep(400); // (gentle on ESPN)
      }
      const slotTo = new Map();
      if (year === thisYear) for (const [slot, id] of bySlot) slotTo.set(slot, id);
      else for (const [slot, v] of votes) { const best = [...v.entries()].sort((a, b) => b[1] - a[1])[0]; if (best && best[0] !== 'legacy' && live.has(best[0])) slotTo.set(slot, best[0]); }
      const rows = [];
      for (const [w, sides] of weeks) for (const s of sides) {
        const teamId = slotTo.get(s.espnTeamId); if (!teamId) continue;
        if (saved.has(w + '|' + teamId)) { totalSkipped++; continue; }
        const players = buildPlayers(s.entries, null).map((p) => Object.assign(p, { g: 'post' }));
        if (players.length) rows.push({ league_id: league.id, year, week: w, team_id: teamId, players, updated_at: new Date().toISOString() });
      }
      const unmatched = [...new Set([...weeks.values()].flat().map((s) => s.espnTeamId))].filter((slot) => !slotTo.has(slot)).length;
      console.log(`[${league.slug}] ${year}: ${weeks.size} weeks fetched, ${slotTo.size} teams matched${unmatched ? `, ${unmatched} not (left the league)` : ''}, ${rows.length} lineups to ${APPLY ? 'save' : 'save (dry run)'}`);
      if (APPLY) for (let i = 0; i < rows.length; i += 100) {
        const { error: e2 } = await supabase.from('lineups').upsert(rows.slice(i, i + 100), { onConflict: 'league_id,year,week,team_id', ignoreDuplicates: true });
        if (e2) throw e2;
      }
      totalSaved += rows.length;
    }
  }
  console.log(`${APPLY ? 'Saved' : 'Would save'} ${totalSaved} lineups (${totalSkipped} already saved, left as they were).${APPLY ? '' : ' Run again with apply checked to write them.'}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
