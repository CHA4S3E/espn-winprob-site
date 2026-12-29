// Fills in the scoring plays for weeks played before the poller kept them (player_events starts in week 12 of 2026),
// from ESPN's own play-by-play: who scored, for which of our teams, and the minute it happened. The scores and win chances
// themselves were saved all season (snapshots), so with these a week can be played back as it was.
//
//   node scripts/replay-events.mjs <year> [weeks, e.g. 1-11] [--check]      writes docs/replay/<year>.json
//   --check: builds weeks that were recorded live and says how close they come, writing nothing
//
// Reads only (the site's public key). Behind a proxy: NODE_USE_ENV_PROXY=1.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), check = args.includes('--check'), [YEAR, SPAN = '1-17'] = args.filter((a) => !a.startsWith('--'));
if (!/^\d{4}$/.test(YEAR || '')) { console.error('usage: node scripts/replay-events.mjs <year> [weeks] [--check]'); process.exit(1); }
const [w0, w1 = w0] = SPAN.split('-').map(Number), cfg = fs.readFileSync(path.join(ROOT, 'docs/config.js'), 'utf8'), URL0 = cfg.match(/url:\s*'([^']+)'/)[1], KEY = cfg.match(/anonKey:\s*'([^']+)'/)[1], ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';
async function get(url, headers) { for (let i = 0; ; i++) { try { const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${r.status} ${url.slice(0, 120)}`); return await r.json(); } catch (e) { if (i === 3) throw e; await new Promise((q) => setTimeout(q, 900 * (i + 1))); } } }
const db = (q) => get(`${URL0}/rest/v1/${q}`, { apikey: KEY, Authorization: `Bearer ${KEY}` });
const abbr = (t) => ({ WAS: 'WSH', JAC: 'JAX', LA: 'LAR' }[t] || t), plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '');

// one NFL game's touchdowns: { ts, yds, pass, rush, rec, dst } with ESPN player ids (a team's defense is -16000 - its id)
function touchdowns(g) {
  const people = new Map(), teams = new Map(); // (team id -> short name as the play-by-play writes it -> ids)
  for (const t of (g.boxscore && g.boxscore.players) || []) { const m = new Map(); people.set(String(t.team.id), m); teams.set(String(t.team.id), abbr(t.team.abbreviation)); for (const s of t.statistics || []) for (const a of s.athletes || []) { const n = a.athlete, last = plain(String(n.displayName).split(' ').slice(1).join(' ')), k = last, l = m.get(k) || m.set(k, new Set()).get(k); l.add(`${plain(String(n.displayName).split(' ')[0])}|${n.id}`); } }
  const find = (team, short) => { const m = people.get(String(team)), q = String(short || '').match(/^([A-Za-z']+)\.\s?(.+)$/); if (!m || !q) return null; const l = m.get(plain(q[2])); if (!l) return null; const ids = [...l].map((x) => x.split('|')), f = plain(q[1]), hit = ids.filter(([i]) => i.startsWith(f)) /* (Bi.Robinson and Br.Robinson) */; return Number((hit[0] || ids[0])[1]); };
  const out = [], NAME = "([A-Z][A-Za-z']*\\.\\s?[A-Z][A-Za-z.'\\- ]*?)";
  for (const d of [...((g.drives && g.drives.previous) || [])]) for (const p of d.plays || []) {
    const s = String(p.text || ''); if (!p.scoringPlay || !/TOUCHDOWN/i.test(s) || /NULLIFIED/i.test(s) || !p.wallclock) continue;
    // (a play that was reviewed and changed: only what it became)
    const cut = s.split(/REVERSED\.?/i).pop().split(/TOUCHDOWN/i)[0].replace(/^.*reported in as eligible\.\s*/, '').replace(/Direct snap to [^ ]+( [A-Z][^ ]*)?\.?\s+(?=[A-Z][A-Za-z']*\.)/, '').replace(/\([^)]*(?:Shotgun|Huddle)[^)]*\)\s*/g, '') + ' TOUCHDOWN', /* (the play itself: not who came in for it, and not the conversion after it) */ off = d.team && d.team.id, other = [...teams.keys()].find((id) => id !== String(off)), type = (p.type && p.type.text) || '', yds = Number(p.statYardage) || 0, base = { ts: new Date(p.wallclock).toISOString(), yds };
    const pass = cut.match(new RegExp(`${NAME} pass (?:short|deep)?\\s*(?:left|middle|right)?\\s*to ${NAME}(?= (?:to|for|pushed|ran|,)|(?<!\\bSt)\\.|,| TOUCHDOWN)`)), rush = cut.match(new RegExp(`${NAME} (?:up the middle|left end|left tackle|left guard|right end|right tackle|right guard|scrambles|rushed|kneels)`));
    if (/Passing Touchdown|Pass Reception/i.test(type) || (pass && !/INTERCEPT/i.test(cut))) { const m = pass; out.push({ ...base, pass: m && find(off, m[1]), rec: m && find(off, m[2]), text: s }); }
    else if (/Rushing Touchdown|Rush/i.test(type) || (rush && (!/FUMBLES/i.test(cut) || (/\(Own\)/.test(type) && /and recovers/i.test(cut))))) out.push({ ...base, rush: rush && find(off, rush[1]), text: s });
    else { const by = /Interception|Fumble Return|Blocked|Punt|Defensive/i.test(type) && !/Kickoff/i.test(type) ? other : p.start && p.start.team ? null : other; if (by) out.push({ ...base, dst: -16000 - Number(by), text: s }); }
  }
  return out;
}

const out = { year: Number(YEAR), weeks: {} }, seen = [];
for (let wk = w0; wk <= w1; wk++) {
  const [board, lineups] = await Promise.all([get(`${ESPN}/scoreboard?dates=${YEAR}&seasontype=2&week=${wk}`), db(`lineups?select=league_id,team_id,players&year=eq.${YEAR}&week=eq.${wk}`)]), games = (board.events || []).filter((e) => e.status && e.status.type && e.status.type.completed);
  if (!lineups.length) continue; const tds = []; for (let i = 0; i < games.length; i += 4) tds.push(...(await Promise.all(games.slice(i, i + 4).map((e) => get(`${ESPN}/summary?event=${e.id}`).then(touchdowns)))).flat());
  const list = []; for (const t of tds) for (const [kind, id] of [['player_pass_td', t.pass], ['player_rush_td', t.rush], ['player_rec_td', t.rec], ['player_dst_score', t.dst]]) if (id) for (const r of lineups) { const p = (r.players || []).find((q) => Number(q.id) === id && !q.bench); if (p) list.push({ l: r.league_id, team: r.team_id, ts: t.ts, id, n: p.n, tm: p.tm, pos: p.pos, k: kind.replace('player_', ''), yds: t.yds }); }
  list.sort((a, b) => a.ts.localeCompare(b.ts)); out.weeks[wk] = list; const lost = tds.filter((t) => !t.pass && !t.rush && !t.rec && !t.dst);
  // against what the lineups say those players finished with
  let want = 0, got = 0; const K = { passTd: 'pass_td', rushTd: 'rush_td', recTd: 'rec_td' }, miss = []; for (const r of lineups) for (const p of r.players || []) if (!p.bench) for (const [f, k] of Object.entries(K)) { const n = Number((p.st || {})[f]) || 0, m = list.filter((e) => e.team === r.team_id && e.id === Number(p.id) && e.k === k).length; want += n; got += Math.min(n, m); if (n !== m) miss.push(`${p.n} ${k} ${m}/${n}`); }
  console.log(`week ${wk}: ${games.length} games, ${tds.length} touchdowns (${lost.length} unread), ${list.length} for our starters; the box scores say ${want}, ${got} matched${miss.length ? ' · off: ' + miss.slice(0, 6).join(', ') : ''}`); if (lost.length) seen.push(...lost.map((t) => t.text.slice(0, 160)));
  if (check) { const live = await db(`player_events?select=ts,team_id,player_id,kind&year=eq.${YEAR}&week=eq.${wk}&kind=in.(pass_td,rush_td,rec_td)&limit=2000`), gaps = []; let hit = 0; for (const e of live) { const m = list.filter((q) => q.team === e.team_id && q.id === Number(e.player_id) && q.k === e.kind).map((q) => (Date.parse(e.ts) - Date.parse(q.ts)) / 60000).sort((a, b) => Math.abs(a) - Math.abs(b))[0]; if (m != null && Math.abs(m) < 20) { hit++; gaps.push(m); } } gaps.sort((a, b) => a - b); console.log(`   recorded live: ${live.length}, found ${hit}; seen by the poller ${gaps.length ? gaps[gaps.length >> 1].toFixed(1) : '-'} min after the play (middle one), ${gaps.length ? gaps[Math.floor(gaps.length * 0.9)].toFixed(1) : '-'} at the slow end`); }
}
if (seen.length) console.log('unread plays:\n  ' + seen.slice(0, 12).join('\n  '));
if (!check) { fs.mkdirSync(path.join(ROOT, 'docs/replay'), { recursive: true }); const f = path.join(ROOT, `docs/replay/${YEAR}.json`); let was = {}; try { was = JSON.parse(fs.readFileSync(f, 'utf8')).weeks || {}; } catch { /* (the first time) */ } fs.writeFileSync(f, JSON.stringify({ year: out.year, weeks: { ...was, ...out.weeks } })); console.log('wrote', path.relative(ROOT, f), Math.round(fs.statSync(f).size / 1024) + ' KB'); }
