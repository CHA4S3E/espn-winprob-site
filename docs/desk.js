// desk.js -- runs the News Desk broadcast (desk.html).
//
// Two studios share one channel: Branford ("pro": polished network look) and
// the Family League ("casual": laid-back), each with a day and a night look.
// Each studio runs a rotation of segments (spotlight game, scoreboard,
// players, standings impact, NFL, rundown) and then throws it over to the
// other studio. Breaking news (lead changes, upsets, finals, touchdowns...)
// cuts in from either studio -- if it's the other league's story, the show
// hands off first. Data: desk-data.js. Words: desk-lines.js. Music: desk-music.js.
(function () {
  'use strict';
  const D = window.DeskData, Lines = window.DeskLines, M = window.DeskMusic;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const params = new URLSearchParams(location.search);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const REFRESH_MS = 30000;

  let leagues = [], cur = null, lock = 'auto';
  let segPlan = [], segIdx = 0, segTimer = null, segStarted = 0, segDur = 0, currentSeg = null, spotlightTurn = 0;
  const focusTurn = new Map();
  let busy = false, lastBreakingAt = 0, mode = 'studio', whipTurn = 0, cdTimer = 0; let gcTurn = 0; const gcSeenPlay = new Map(), ptsSeen = new Map(), ptsDelta = new Map(); // (fantasy points seen per player, and each one's latest change)
  const breakingQ = [], alertQ = [];
  const rundown = new Map(); // league id -> [{head, body, ts, priority}]
  const tickerHeads = [];

  // ------------------------------------------------------------------ helpers
  const shortName = (L) => (L ? L.name.replace(/\s*league\s*$/i, '').trim() : '');
  // Phones (not tablets or TVs): lighter on memory -- iPhone Safari closes a tab that uses too much
  const PHONE = (() => { try { return /iPhone|iPod|Android.+Mobile/i.test(navigator.userAgent || '') || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600); } catch (e) { return false; } })();
  const night = () => (params.get('look') === 'night' ? true : params.get('look') === 'day' ? false : D.isNight()); // ?look=day|night to preview
  // the stadium's sky follows the real one (?look=dawn|day|gold|dusk|night to preview it)
  const SKIES = ['dawn', 'day', 'gold', 'dusk', 'night'], skyNow = (L, id) => { const k = params.get('look'), n = D.skyNow(undefined, L && window.DeskWeather ? DeskWeather.at(T(L, id).design || T(L, id).name) : undefined); return SKIES.includes(k) ? { sky: k, am: k === 'dawn' } : n; }; // (the sky over that team's stadium, by its own town's sun)
  const voice = (L) => (L ? L.studio : (cur ? cur.studio : 'pro'));
  // Team colors, adjusted so they stay readable on the current look: very dark
  // colors are lifted on the night sets, very light ones deepened on the day sets.
  // Dark = the studio's actual background is dark (night looks, and any
  // holiday/championship look that darkens it), read from the page itself.
  const isDark = () => {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    const m = /^#?([0-9a-f]{6})$/i.exec(bg);
    if (!m) return document.documentElement.dataset.daypart === 'night';
    const n = parseInt(m[1], 16), lum = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    return lum < 0.45;
  };
  const vis = (hex) => legible(WPChart.teamColor(hex, isDark()), isDark());
  // Team colors exactly as the main site shows them: near-black colors lifted
  // on dark backgrounds, then any that end up looking alike pulled apart,
  // across the whole league (WPChart.leaguePalette mirrors app.js).
  const palettes = new Map();
  const palette = (L, dark) => {
    const key = L.id + '|' + dark + '|' + Object.keys(L.teams).length;
    if (!palettes.has(key)) palettes.set(key, WPChart.leaguePalette(Object.values(L.teams), dark));
    return palettes.get(key);
  };
  // The site's rule only lifts colors under 20% HSL lightness, but HSL isn't how
  // bright a color looks: a navy at 28% (Stony Creek's) still disappears on the
  // dark studio. On the desk every team color also has to clear a real contrast
  // ratio against its background -- lifted (dark) or deepened (light) keeping
  // its hue until it does.
  const relLum = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0); };
  const ratio = (a, b) => { const x = relLum(a), y = relLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hslHex = (h, s, l) => { const f = (p, q, t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return '#' + (s ? [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)] : [l, l, l]).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join(''); };
  const inkCache = new Map();
  function legible(hex, dark) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return hex;
    const k = hex + dark; if (inkCache.has(k)) return inkCache.get(k);
    // Team colors stay as vivid as the teams chose them; only the ones that nearly vanish get
    // moved. Black, charcoal and gray teams (Stony Creek, Megatron's Army) read as "no color"
    // on the night sets even when they clear the ratio, so those go all the way to a bright silver.
    const n0 = parseInt(hex.slice(1), 16), ch = [n0 >> 16, (n0 >> 8) & 255, n0 & 255];
    const neutral = Math.max(...ch) - Math.min(...ch) < 40;
    const bgs = dark ? ['#0b0f19', '#16285a'] : ['#ffffff'], need = dark ? (neutral ? 7 : 3.6) : 2.6;
    const worst = (x) => Math.min(...bgs.map((b) => ratio(x, b)));
    let c = hex.toLowerCase();
    if (worst(c) < need) {
      const n = parseInt(c.slice(1), 16); let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, sat = 0, l = (mx + mn) / 2;
      if (mx !== mn) { const d = mx - mn; sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6; }
      for (let i = 0; i < 40 && worst(c) < need; i++) { l = Math.max(0, Math.min(1, l + (dark ? 0.025 : -0.025))); c = hslHex(h, sat, l); }
    }
    inkCache.set(k, c); return c;
  }
  const teamColorIn = (L, id, dark) => { dark = dark == null ? isDark() : dark; return legible(palette(L, dark)[id] || WPChart.teamColor(D.team(L, id).color, dark), dark); };
  const T3 = (L, id) => Object.assign({}, D.team(L, id), { color: teamColorIn(L, id, true) }); // the 3D stage is always dark
  const T = (L, id) => { const t = D.team(L, id); return Object.assign({}, t, { color: L ? teamColorIn(L, id) : vis(t.color) }); };
  const fmt = (x) => Number(x || 0).toFixed(1);
  // Any team the record book knows: a current one, or one no longer in the league, with the colors and
  // logo saved for it on the Settings page (made readable on this look like everyone else's)
  // (with a year: under the name, colors and logo it had that season, desk-looks.js)
  const anyTeam = (L, key, year) => { const b = nowTeam(L, key), w = window.DeskLooks ? DeskLooks.was(key, year, L.year) : null; return w ? Object.assign({}, b, { name: w.name || b.name, color: w.color ? vis(w.color) : b.color, logoUrl: w.logo || b.logoUrl, design: w.design, then: true }) : b; };
  const nowTeam = (L, key) => { if (L.teams[key]) return T(L, key); const b = window.DeskRecords && DeskRecords.book(L), x = b && b.legacy && b.legacy[key];
    return { id: key, name: (x && x.name) || (window.DeskStats ? DeskStats.nameOf(L, key) : 'A former team'), color: x && x.color ? vis(x.color) : 'var(--muted)', logoUrl: x && x.logoUrl, emoji: x && x.emoji, former: true }; };
  const nameSize = (s) => (String(s).length > 22 ? 34 : String(s).length > 16 ? 40 : 50);
  // (a team with no logo or emoji: its initials on a disc in its color, drawn so they fill whatever size the spot is)
  const iniOf = (n) => (String(n || '').split(/\s+/).map((w) => (w.match(/[\p{L}\p{N}]/u) || [''])[0]).join('').slice(0, 2) || '?').toUpperCase();
  const iniSvg = (ini, c) => `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="${esc(c)}" stroke="rgba(128,140,165,.7)" stroke-width="2"/><text x="50" y="${ini.length > 1 ? 64 : 67}" text-anchor="middle" font-size="${ini.length > 1 ? 40 : 50}" fill="${/^#[0-9a-f]{6}$/i.test(c || '') && relLum(c) > 0.35 ? '#111' : '#fff'}">${esc(ini)}</text></svg>`;
  // (its metal badge, when there's one of this very logo: an old season's logo stays as it was)
  const cutOf = (t) => (window.Cine && Cine.ready && t.logoUrl ? Cine.clipOf(t, 'cutout') : null);
  function icon(t) {
    if (t.logoUrl) { const cut = cutOf(t); return `<span class="ic" data-t="${esc(String(t.id))}" data-ini="${esc(iniOf(t.name))}" data-c="${esc(t.color)}"><img${cut ? ' class="cut"' : ''} src="${esc(cut || t.logoUrl)}" alt=""></span>`; }
    if (t.emoji) return `<span class="ic">${esc(t.emoji)}</span>`;
    return `<span class="ic ini">${iniSvg(iniOf(t.name), t.color)}</span>`;
  }
  // (a logo that won't load: the initials instead, and never a broken picture)
  document.addEventListener('error', (e) => { const el = e.target; if (!el || el.tagName !== 'IMG') return; const p = el.closest('.ic[data-ini]'); if (p) { p.classList.add('ini'); p.innerHTML = iniSvg(p.dataset.ini, p.dataset.c); } else el.style.visibility = 'hidden'; }, true);
  // ESPN headshots by player id (D/ST ids are negative: use the NFL team logo instead).
  const pstarLast = new Map(); // league -> last spotlighted player (no back-to-back repeats)
  const fmt0 = (v) => String(Math.round(Number(v) || 0));
  function headshot(id, tm, cls) {
    if (id == null && !tm) return '';
    const src = Number(id) < 0 || id == null ? (tm ? `https://a.espncdn.com/i/teamlogos/nfl/500/${String(tm).toLowerCase()}.png` : '') : `https://a.espncdn.com/i/headshots/nfl/players/full/${id}.png`;
    const logo = Number(id) < 0 || id == null; /* (a D/ST: the team logo, fitted whole rather than cropped like a headshot) */
    return src ? `<img class="${cls || 'hs'}${logo ? ' hs-logo' : ''}" src="${src}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '';
  }
  // A player as the whole story: the picture, the points and the team's color.
  const statBits = (st) => { st = st || {}; const o = []; if (st.passYds) o.push(`${fmt0(st.passYds)} passing yards`); if (st.passTd) o.push(`${st.passTd} passing TD`); if (st.rec) o.push(`${st.rec} catches`); if (st.recYds) o.push(`${fmt0(st.recYds)} yards`); if (st.rushYds && !st.recYds) o.push(`${fmt0(st.rushYds)} rushing yards`); if (st.recTd || st.rushTd) o.push(`${(st.recTd || 0) + (st.rushTd || 0)} TD`); return o.slice(0, st.passYds ? 2 : 3); };
  function playerCard(p, team, bits, roll) {
    const pre = p.g === 'pre' && !(p.pts > 0); return `<div class="kp-card" style="--c:${esc(team.color)}">${icon(team).replace('class="ic', 'class="ic kp-wm')}${headshot(p.id, p.tm, Number(p.id) < 0 ? 'kp-logo' : 'kp-hs')}
      <div class="kp-pts"><b${roll ? ` data-roll="ps${esc(String(p.id))}"` : ''}>${fmt(pre ? p.proj || 0 : p.pts)}</b><span>${pre ? 'projected points' : p.g === 'in' ? 'points so far' : 'points'}</span></div><div class="kp-ft"><b>${esc(p.n)}</b><p>${icon(team)}${esc(team.name)}${bits.map((x) => `<em>${esc(x)}</em>`).join('')}</p></div></div>`;
  }
  // The playoff field is set: the regular season's over, or every team has clinched or been knocked out. From then on
  // there are no playoff odds to talk about -- no stakes, clinch watch, odds movers or odds columns; the bracket instead.
  const fieldSet = (L) => !!L && (!L.inSeason || !!(L.odds && L.odds.size && [...L.odds.values()].every((o) => o.status === 'clinched' || o.status === 'eliminated')));
  // Playoff odds as text: only a mathematical clinch/elimination shows as 100% / 0%.
  const oddsText = (o) => o.status === 'clinched' ? '100%' : o.status === 'eliminated' ? '0%' : o.now >= 0.995 ? '>99%' : o.now < 0.005 ? '<1%' : Math.round(o.now * 100) + '%';
  // Every win chance on the desk is written this way, and is the matchup's current one (m.wp; m.pre is only ever "started
  // at"). A finished game is exactly 0 or 100.
  const pctText = (v) => (v <= 0 ? '0%' : v >= 100 ? '100%' : v < 1 ? '<1%' : v > 99 ? '>99%' : Math.round(v) + '%');
  // The margin between two scores as they're shown (each to one decimal), so it always adds up on screen
  // (a final decided by hundredths shows them: 101.32 to 101.28, not 101.3 to 101.3)
  const fmtIn = (m, v) => (m.done && m.hs !== m.as && fmt(m.hs) === fmt(m.as) ? Number(v).toFixed(2) : fmt(v));
  const gapOf = (a, b) => Math.abs(Number(Number(a || 0).toFixed(1)) - Number(Number(b || 0).toFixed(1)));
  // Recent: "12m ago" / "5h ago". Older (a game week runs Thursday to Monday): the day and time, e.g. "Thu 8:20 PM".
  // (making one of these is slow, and the same few are asked for over and over: each is made once)
  const fmts = new Map(), DTF = (loc, o) => { const k = loc + JSON.stringify(o); let f = fmts.get(k); if (!f) fmts.set(k, f = new Intl.DateTimeFormat(loc, o)); return f; };
  const ago = (ts) => { const s = Math.max(0, (Date.now() - ts) / 1000); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + 'm ago' : s < 12 * 3600 ? Math.round(s / 3600) + 'h ago' : new Date(ts).toLocaleString([], s < 6 * 86400 ? { weekday: 'short', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' }); };
  // A matchup is live only once it has actually started: points on the board, or a starter whose game has kicked off.
  // Before kickoff every matchup is undecided at ~50%, which isn't the same as being in progress.
  // (in the second week of a two-week round the first week's points are on the board before it starts: only the players say)
  const begun = (L, m) => !m.ahead && ((m.bowl ? m.bowl.started : !(m.leg && m.leg.n > 1) && (m.hs || 0) + (m.as || 0) > 0) || (!m.bowl && [m.home, m.away].some((id) => (L.lineups.get(id) || []).some((p) => !p.bench && p.g && p.g !== 'pre'))));
  // The first week of a two-week round (m.leg.left weeks still to come): the matchup goes on, but once this week's
  // starters are all through it's at half time -- not live, not final. And nothing in that week decides it, so the
  // segments about what decides a game (what they need, the last players standing) wait for its last week.
  // (and until the second week's first starter kicks off, it still is)
  const halfway = (L, m) => { if (m.done || !m.leg) return false; if (m.leg.n > 1) return !begun(L, m); if (!m.leg.left || !begun(L, m)) return false; const st = [m.home, m.away].flatMap((id) => (L.lineups.get(id) || []).filter((p) => !p.bench)); return st.length > 0 && !st.some((p) => p.g !== 'post' && (p.g === 'in' || D.pointsLeft(p) > 0.05)); };
  const settled = (L, m) => m.done || (halfway(L, m) && !!m.leg.left);
  const inPlay = (L, m) => !m.done && begun(L, m) && !halfway(L, m);
  // (LIVE only while one of its starters is on the field: a matchup sits half played overnight and between games)
  const onAir = (L, m) => inPlay(L, m) && [m.home, m.away].some((id) => (L.lineups.get(id) || []).some((p) => !p.bench && p.g === 'in'));
  const decides = (L, m) => inPlay(L, m) && !(m.leg && m.leg.left);
  const recTxt = (r) => `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`, possOf = (s) => s + (/s$/i.test(s) ? '\u2019' : '\u2019s');
  // How far into the week a league is: the share of its starters whose games have started or finished.
  // "What they need" and scenarios only mean something once a real share of the week is decided.
  const playedShare = (L) => { let n = 0, k = 0; for (const ps of L.lineups.values()) for (const p of ps) if (!p.bench) { n++; if (p.g && p.g !== 'pre') k++; } return n ? k / n : 0; };
  const NEED_SHARE = 0.4;
  // a fresh week: matchups loaded, none started, none final (the hours between the awards show and the first kickoff)
  const freshWeek = (L) => L.matchups.length > 0 && L.matchups.every((m) => !m.done && !begun(L, m));
  const leftToPlay = (L, teamId) => { const p = L.lineups.get(teamId); return p ? p.filter((x) => !x.bench && (x.g === 'pre' || x.g === 'in')).length : null; };

  // ------------------------------------------------------------------ scaling
  // The layout is 1920x1080; it's scaled to fit the window, and the TV itself
  // grows to fill whatever is left over (wider or taller screens), so there are
  // never bars at the edges.
  function fit() {
    const s = Math.min(innerWidth / 1920, innerHeight / 1080);
    const w = innerWidth / s, h = innerHeight / s;
    const tv = $('tv'), fr = $('frame');
    tv.style.width = w + 'px'; tv.style.height = h + 'px';
    // Phones shrink the show with zoom, not a transform: under a transform Safari draws every animated layer
    // at its full 1920-wide size times the screen's 3x density (hundreds of MB -- the tab gets closed);
    // with zoom the whole layout really is phone-sized
    if (PHONE) { tv.style.transform = 'none'; tv.style.zoom = String(s); } else tv.style.transform = `scale(${s})`;
    fr.style.left = (w - 1920) / 2 + 'px'; fr.style.top = (h - 1080) / 2 + 'px';
    const bf = $('bigFx'); if (bf) { bf.style.left = fr.style.left; bf.style.top = fr.style.top; } // big moments lay out on the same 1920x1080 grid
    if (window.DeskFx && DeskFx.resize) DeskFx.resize(w, h);
  }

  // ------------------------------------------------------------------ studio
  function showName(L) {
    const n = night();
    return L.studio === 'pro' ? (n ? 'Primetime' : 'Live') : (n ? 'Couch Crew' : 'Front Porch');
  }
  // Playoff phase of a league: projected | playoffs | championship | champion | between | offseason.
  const bracketOf = (L) => (window.DeskPlayoffs && L && L.year ? DeskPlayoffs.bracket(L) : null);
  const phaseOf = (L) => { const b = bracketOf(L); return b ? b.phase : 'regular'; };
  const isChamp = (L) => ['championship', 'champion'].includes(phaseOf(L));
  // A league whose season is over (champion crowned, every game final) while another is still playing: the desk
  // stays with the live one -- no throw-overs to it, no champion finale on start, not across the hall -- unless
  // it's picked in the studio menu. (Branford plays a week past the Family League.)
  // During a playoff round: which of the week's matchups are this round's playoff games (the rest are consolation).
  // Outside the playoffs every matchup counts as a 'playoff' one, so nothing changes.
  function playoffPairs(L) {
    if (!L || !['playoffs', 'championship', 'champion'].includes(phaseOf(L))) return null; const r = bracketOf(L).curRound; // (the night the title's won it's still this week: consolation stays consolation) if (!r) return null;
    const set = new Set(); for (const g of r.games) if (g.a != null && g.b != null) set.add([g.a, g.b].map(String).sort().join('|')); return set.size ? set : null;
  }
  const isPlayoffM = (L, m) => { if (m.bowl) return true; const s = playoffPairs(L); return !s || s.has([m.home, m.away].map(String).sort().join('|')); };
  const isConsolation = (L, m) => !!m && !!playoffPairs(L) && !isPlayoffM(L, m);
  // (the two who lost the semifinals play for third; the rest are consolation games)
  function consName(L, m) {
    const br = bracketOf(L), i = br ? br.rounds.indexOf(br.curRound) : -1, pv = i > 0 && i === br.rounds.length - 1 ? br.rounds[i - 1].games.filter((g) => !g.bye && g.winner != null).map((g) => String(g.winner === g.a ? g.b : g.a)) : [];
    return m && pv.length === 2 && pv.includes(String(m.home)) && pv.includes(String(m.away)) ? '3rd place game' : 'Consolation';
  }
  // the teams still alive in the playoffs (this round's games and anyone on a bye into the next): null outside the playoffs
  function poTeams(L) {
    if (!playoffPairs(L)) return null; const br = bracketOf(L), set = new Set(), from = br.rounds.indexOf(br.curRound);
    for (const r of br.rounds.slice(Math.max(0, from))) for (const g of r.games) for (const id of [g.a, g.b]) if (id != null) set.add(String(id));
    return set;
  }
  const isConsTeam = (L, id) => { const s = poTeams(L); return !!s && !s.has(String(id)); };
  const poFirst = (L, ms) => ms.slice().sort((a, b) => isConsolation(L, a) - isConsolation(L, b));
  const seasonOver = (L) => !!L && ['champion', 'offseason'].includes(phaseOf(L)) && L.matchups.every((m) => m.done);
  const sidelined = (L) => seasonOver(L) && leagues.some((o) => o !== L && !seasonOver(o));
  // bowl season (desk-bowl.js): both fantasy seasons over, the NFL playoffs on -- the field follows every team's final
  // roster and the show goes lite (bowl segments and history: no poller, no new weeks)
  const bowlOn = () => !!(window.DeskBowl && leagues.length && (DeskBowl.test || leagues.every((L) => seasonOver(L)) && !titleGlow()) && DeskBowl.window());
  // (the champions have the desk to themselves first: bowl season waits for the Wednesday after the final)
  function titleGlow() { const at = Math.max(0, ...leagues.flatMap((L) => L.matchups.map((m) => m.updated || 0))), d = etParts(Date.now()), h = Number(d.hour) % 24; return Date.now() - at < 60 * 3600000 && (/^(Mon|Tue)/.test(d.weekday) || (/^Wed/.test(d.weekday) && h < 9)); }
  const SITES = window.DeskSites ? DeskSites.make({ T: (L, id) => T(L, id), icon: (t) => icon(t), esc, voice, shortName: (L) => shortName(L), setTeam: (L, id) => setTeam(L, id), wxAt: (L, id) => wxAt(L, id), skyNow: (L, id) => skyNow(L, id), filmOk: () => filmOk(), scene: (el, run) => siteScene(el, run), sting: (k) => M.sting(k), when: (t) => bowlWhen({ g: { date: t } }), bowlOn: () => bowlOn() }) : null;
  // What each stadium night is called: after the stadium it was given (desk-sites.js). A night belongs to an NFL game (nobody wins or loses one); a round's bowl goes to its
  // best score; the Super Bowl is the league's own.
  const bowlName = (L, b) => (b.champ ? 'Bowl season' : b.award ? `The ${b.round} Bowl` : b.site && SITES ? SITES.name(L, b.site) : b.week === 5 ? `The ${shortName(L)} Super Bowl` : `${b.round} Night`);
  const siteText = (L, b) => (b.site ? (b.homeBowl ? `a home bowl for ${T(L, b.site.tid).name}` : `at ${SITES.own(T(L, b.site.tid))} stadium`) : '');
  // the night on an NFL game ('' when it isn't one of the playoffs')
  const bowlOwnerName = (L, g) => { if (!bowlOn() || !L || !DeskBowl.ready) return ''; const b = DeskBowl.nightOf(L, g); return b ? bowlName(L, b) : ''; };
  const BW_CUP = '<svg class="bw-cup" viewBox="0 0 64 72"><defs><linearGradient id="bwtg" x1="0" x2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset=".5" stop-color="#e0b23d"/><stop offset="1" stop-color="#a8791a"/></linearGradient></defs><path d="M16 10H6c0 12 5 18 12 19M48 10h10c0 12-5 18-12 19" fill="none" stroke="#e0b23d" stroke-width="4"/><path d="M16 6h32v14c0 12-7 21-16 21S16 32 16 20z" fill="url(#bwtg)"/><rect x="28" y="40" width="8" height="12" fill="#c9971f"/><rect x="18" y="52" width="28" height="8" rx="2" fill="#e0b23d"/><rect x="14" y="60" width="36" height="8" rx="2" fill="#a8791a"/></svg>';
  const bowlNamer = (L) => (tid, b) => (b ? bowlName(L, b) : T(L, tid).name);
  // the latest bowl won (a round's best score, or the season), for its screen
  const bowlJustWon = (L) => { if (!bowlOn() || !DeskBowl.ready) return null; const c = DeskBowl.champion(L), l = c ? [c] : DeskBowl.awards(L).filter((b) => DeskBowl.test || Date.now() - b.end < 60 * 3600000); return l[l.length - 1] || null; };
  // a night (or a bowl won) as a matchup, the way the stadium and its screens know one; and the games that count right now: this round's nights in bowl season, the week's matchups otherwise
  const bowlM = (b) => ({ id: b.id, bowl: b, home: b.a.tid, away: b.b.tid, venue: b.site ? b.site.tid : b.a.tid, hs: b.a.pts, as: b.b.pts, wp: b.show ? b.share : 100, pre: 50, done: b.fin, series: [] });
  const homeOf = (m) => (m.venue != null ? m.venue : m.home);
  const gamesOf = (L) => (bowlOn() && DeskBowl.ready ? DeskBowl.now(L).map(bowlM) : L.matchups), findGame = (L, id) => { if (!/^bowl:/.test(id)) return L.matchups.find((x) => x.id === id); const b = window.DeskBowl && DeskBowl.find(L, id); return b ? bowlM(b) : undefined; };
  function applyStudio(L) {
    cur = L;
    const root = document.documentElement;
    root.dataset.studio = L.studio; root.dataset.daypart = night() ? 'night' : 'day';
    const ph = phaseOf(L), br = bracketOf(L);
    root.dataset.champ = ph === 'championship' || ph === 'champion' ? 'on' : '';
    $('brandMark').textContent = shortName(L);
    const tag = window.DeskFx ? DeskFx.holidayTag(L.studio) : '';
    const pro = L.studio === 'pro';
    const champName = ph === 'championship' ? (pro ? 'Championship Week' : 'The Big Game')
      : ph === 'champion' && br && br.champion ? `${L.year} Champions: ${T(L, br.champion).name}`
      : ph === 'playoffs' && br.curRound ? (pro ? `Playoffs \u00b7 ${br.curRound.name}` : `Playoff Time! \u00b7 ${br.curRound.name}`) : '';
    const mn = champName || modeName(L.studio);
    $('brandShow').textContent = bowlOn() ? 'Bowl season' : champName || (tag ? tag + ' \u00b7 ' : '') + (L.week ? `Week ${L.week}` : mn || showName(L));
    $('tickerLabel').textContent = L.studio === 'pro' ? 'SCORES' : 'THE SCOOP';
    $('anchorTag').innerHTML = L.studio === 'pro' ? 'The<br>Desk' : 'Couch<br>Talk';
    holidayMusic(); musicStyle(); musicMood();
    renderTop(); renderSide();
  }
  // On a big screen the line over the matchup shares the top of the picture with the name, the countdown and the clock. It's in the
  // middle when there's room for it there, and between them on two lines when there isn't.
  const tagNote = (s) => String(s).split(' · ').map((x) => `<i>${esc(x)}</i>`).join('<u> · </u>'); // (it breaks between one thing and the next)
  function fitTag() {
    const el = document.querySelector('body.hero #segBody .gm > .sit-tag'); if (!el) return; el.classList.remove('fit', 'one'); el.style.height = ''; const box = el.getBoundingClientRect(), k = box.width / Math.max(1, el.offsetWidth), a = el.firstElementChild.getBoundingClientRect(), z = el.lastElementChild.getBoundingClientRect();
    const on = ['brandMark', 'brandShow', 'np', 'kickCd', 'live', 'clock'].map((id) => $(id)).filter((q) => q && getComputedStyle(q).visibility !== 'hidden').map((q) => q.getBoundingClientRect()).filter((r) => r.width > 4 && r.top < box.bottom && r.bottom > box.top), mid = (box.left + box.right) / 2, gap = 26 * k, L = Math.max(box.left, ...on.filter((r) => r.right < mid).map((r) => r.right + gap)), R = Math.min(box.right, ...on.filter((r) => r.right >= mid).map((r) => r.left - gap));
    if (a.left >= L && z.right <= R) return; const h = el.offsetHeight; el.style.height = h + 'px'; el.style.setProperty('--fl', (L - box.left) / k + 'px'); el.style.setProperty('--fr', (box.right - R) / k + 'px'); el.classList.add('fit'); if (el.lastElementChild.getBoundingClientRect().right > R + 1 || el.firstElementChild.getBoundingClientRect().left < L - 1) el.classList.add('one'); // (tighter still: only the first)
  }
  let fitT = 0; const fitSoon = () => { cancelAnimationFrame(fitT); fitT = requestAnimationFrame(fitTag); };
  function renderTop() {
    if (!cur) return;
    const live = cur.matchups.filter((m) => onAir(cur, m)).length, going = cur.matchups.filter((m) => inPlay(cur, m)).length, waiting = cur.matchups.filter((m) => !m.done && !begun(cur, m)).length, half = cur.matchups.some((m) => halfway(cur, m));
    if (bowlOn()) { const nx = DeskBowl.games.filter((g) => g.state !== 'post').sort((a, b) => a.date - b.date)[0]; $('brandSub').textContent = `Bowl season · ${nx ? nx.round + (nx.week === 5 ? '' : ' round') : DeskBowl.done() ? 'complete' : cur.year || ''}`; }
    else $('brandSub').textContent = `Week ${cur.week || '–'} · ${cur.year || ''}` + (live ? ` · ${live} matchup${live === 1 ? '' : 's'} live` : going ? ` · ${going} matchup${going === 1 ? '' : 's'} in progress` : waiting && !half ? ' · games not started yet' : half ? ` · halfway, Week ${cur.matchups.find((m) => m.leg).leg.last} to play` : ' · all games final');
    $('live').classList.toggle('off', !D.anyLive());
    // TONIGHT only in the evening (it's dark at 6 AM in December too): from 4 PM to 4 AM Eastern
    const etH = Number(DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(new Date())) % 24;
    $('live').querySelector('span').textContent = D.anyLive() ? 'LIVE' : (night() && (etH >= 16 || etH < 4) ? 'TONIGHT' : 'STUDIO');
  }
  function tickClock() {
    tickKickoff();
    $('clock').textContent = new Date().toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
    const dp = night() ? 'night' : 'day';
    if (cur && document.documentElement.dataset.daypart !== dp) applyStudio(cur);
  }

  // ------------------------------------------------------------------ side column
  // ------------------------------------------------------------------ the live football layer
  // Our players on the field right now (the drive watch), red-zone trips and how they ended (a field goal,
  // empty, a touchdown taken off the board), and the weather where a game that matters is being played.
  const PRO_FIX = { WAS: 'WSH', JAC: 'JAX' };
  const proKey = (a) => { const k = String(a || '').toUpperCase(); return PRO_FIX[k] || k; };
  function ourPlayers() { // NFL team -> our starters still to finish, in fantasy games not yet decided
    const map = new Map();
    if (bowlOn()) { // bowl season: every player on each team's final roster, bench too, while his team's playoff game is on or ahead
      const ids = new Set(DeskBowl.games.map((g) => g.id)), on = new Set(); for (const g of D.nfl.games) if ((ids.has(String(g.id)) || DeskBowl.test) && g.state !== 'post') { on.add(proKey(g.home.abbr)); on.add(proKey(g.away.abbr)); }
      for (const L of leagues) for (const [id, ps] of L.lineups) for (const p of ps) { const k = proKey(p.tm); if (!k || !on.has(k)) continue;
        if (!map.has(k)) map.set(k, []); map.get(k).push({ L, teamId: id, m: { id: 'bowl', home: id, away: id, wp: 50, done: false }, p, close: false, alum: true }); }
      return map; }
    for (const L of leagues) for (const m of L.matchups) { if (m.done) continue;
      for (const id of [m.home, m.away]) for (const p of L.lineups.get(id) || []) {
        if (p.bench || p.g === 'post') continue; const k = proKey(p.tm); if (!k) continue;
        if (!map.has(k)) map.set(k, []);
        map.get(k).push({ L, teamId: id, m, p, close: m.wp > 10 && m.wp < 90 }); } }
    return map;
  }
  // every live drive that involves our players: who has the ball, where, and which of ours are in it
  // The last play ended the drive -- a kick, a turnover, a score -- even while the scoreboard still shows the old
  // down and distance (it lags a play behind after a field goal)
  function driveOver(text, offAbbr) {
    if (!text) return false; const P = readPlay(text);
    if (/^(FIELD GOAL|FG MISSED|EXTRA POINT|PUNT|INTERCEPTED|TOUCHDOWN)$/.test(P.kind)) return true;
    if (/turnover on downs|safety|two-point|2 point/i.test(text)) return true;
    const rec = /fumbles?.*recovered by ([A-Z]{2,3})/i.exec(String(text)); return !!(rec && offAbbr && proKey(rec[1]) !== proKey(offAbbr));
  }
  function liveDrives() {
    const ours = ourPlayers(), out = [], leftCache = new Map();
    for (const g of D.nfl.games) { const s = g.situation; if (g.state !== 'in' || !s || !s.poss) continue;
      const off = s.poss === 'home' ? g.home : g.away, def = s.poss === 'home' ? g.away : g.home;
      if (driveOver(s.last, off.abbr)) continue; // (the feed's down & distance lags the kick: no drive until the next one starts)
      const offP = (ours.get(proKey(off.abbr)) || []).filter((x) => x.p.pos !== 'D/ST'), defP = (ours.get(proKey(def.abbr)) || []).filter((x) => x.p.pos === 'D/ST');
      // (the other team's drives too, in a game ours are in: the field is a view of the game, both ways -- the
      // Chargers' drives left it frozen when ours were all 49ers. Those count for less when picking the game)
      const sideP = (ours.get(proKey(def.abbr)) || []).filter((x) => x.p.pos !== 'D/ST').concat((ours.get(proKey(off.abbr)) || []).filter((x) => x.p.pos === 'D/ST'));
      if (!offP.length && !defP.length && !sideP.length) continue;
      // yards to the end zone: from the spot text, else the scoreboard's yard line (measured from the home goal
      // line), else the game summary's drive (merged in by liveTick)
      const sp = /([A-Z]{2,3})\s+(\d+)/.exec(s.spot || ''), det = s.detail;
      let toGo = sp ? (proKey(sp[1]) === proKey(off.abbr) ? 100 - Number(sp[2]) : Number(sp[2])) : /\b50\b/.test(s.spot || '') ? 50 : null;
      if (toGo == null && det && det.toGo != null && proKey(det.team) === proKey(off.abbr)) toGo = det.toGo;
      if (toGo == null && s.yl != null && s.yl >= 0 && s.yl <= 100) toGo = s.poss === 'home' ? 100 - s.yl : s.yl;
      // where the ball is, in words, always (never "at the ."): the spot text, the summary's, or built from yards to go
      const spot = s.spot || (det && proKey(det.team) === proKey(off.abbr) && det.spot) || (toGo == null ? '' : toGo === 50 ? 'the 50' : toGo < 50 ? `${def.abbr} ${toGo}` : `${off.abbr} ${100 - toGo}`);
      const dd = s.dd || (det && proKey(det.team) === proKey(off.abbr) ? det.short : '');
      if (toGo != null && toGo <= 0) continue; // (the ball in the end zone: they just scored -- the try, not a drive; never "at the 0")
      const imp = offP.length || defP.length ? driveImpact(offP, defP, toGo, leftCache) : driveImpact(sideP, [], null, leftCache);
      if (!offP.length && !defP.length) { imp.impact *= 0.3; imp.onLine = false; imp.poLine = false; }
      out.push({ g, s, off, def, offP, defP, sideP, toGo, spot, dd, red: toGo != null ? toGo <= 20 : !!s.red, weight: offP.filter((x) => x.close).length * 2 + offP.length + defP.filter((x) => x.close).length, impact: imp.impact, onLine: imp.onLine, poLine: imp.poLine });
    }
    return out.sort((a, b) => b.impact - a.impact || (b.red - a.red) || (b.weight - a.weight));
  }
  // How much a drive can swing our fantasy matchups. Per matchup it touches: how close it is (most at 50/50,
  // nothing at 0 or 100), more late in the week (few players left in it), a little more for each extra player of
  // ours in it in this drive; all of it scaled up as the drive gets closer to scoring (x1 at its own goal line, x2 at
  // the other). 'On the line': a 30-70% matchup with two or fewer players left -- that drive may cut in anywhere.
  function driveImpact(offP, defP, toGo, cache) {
    const byM = new Map();
    for (const x of offP.concat(defP)) { const k = x.L.id + '|' + (x.alum ? x.teamId : x.m.id); if (!byM.has(k)) byM.set(k, { x, n: 0 }); byM.get(k).n++; }
    let impact = 0, onLine = false, poLine = false;
    for (const [k, { x, n }] of byM) {
      if (x.alum) { impact += 0.5 * n; continue; } // (bowl season: no matchup to swing -- more of ours in it, more weight)
      const m = x.m, wp = Number(m.wp), w = Number.isFinite(wp) ? wp : 50, close = Math.max(0, 1 - Math.abs(w - 50) / 50);
      let left = cache.get(k); if (left == null) { left = [m.home, m.away].reduce((t, id) => t + (x.L.lineups.get(id) || []).filter((p) => !p.bench && D.pointsLeft(p) > 0.05).length, 0); cache.set(k, left); }
      const po = playoffPairs(x.L) && isPlayoffM(x.L, m) ? 2.5 : 1; // (in a playoff round, a playoff game counts 2.5x)
      impact += close * (left <= 2 ? 1.6 : left <= 4 ? 1.25 : 1) * (1 + 0.25 * (n - 1)) * po;
      if (w >= 30 && w <= 70 && left <= 2) { onLine = true; if (po > 1) poLine = true; }
    }
    return { impact: impact * (toGo == null ? 1 : 1 + (100 - toGo) / 100), onLine, poLine };
  }
  // "Josh Allen, James Cook" / "Aces, Raiderz (Family)"
  const whoNames = (list) => [...new Set(list.map((x) => x.p.n))];
  const whoTeams = (list) => [...new Map(list.map((x) => [x.L.id + '|' + x.teamId, x])).values()].map((x) => T(x.L, x.teamId).name + (x.L !== cur ? ` (${shortName(x.L)})` : '')); // (plain text: escape where it goes into HTML)
  const listTxt = (a, max = 99) => { if (a.length > max) a = a.slice(0, max - 1).concat([`${a.length - max + 1} more`]); return a.length <= 2 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };
  function liveAlert(kind, head, body, list, color, team) {
    const Ls = [...new Set(list.map((x) => x.L))];
    const item = { head, body, line: body, ts: Date.now(), priority: 1, fresh: true, color, mk: 'live|' + kind + '|' + head };
    for (const LL of Ls) { let arr = (rundown.get(LL.id) || []).filter((x) => x.mk !== item.mk); arr.unshift(Object.assign({}, item)); rundown.set(LL.id, arr.slice(0, 30)); }
    tickerHeads.unshift({ lg: 'NFL', text: head, color, kind: 'live_' + kind, team, t: Date.now() });
    const p0 = list.find((x) => x.p.pos !== 'D/ST') || list[0];
    if (lock === 'auto' || Ls.some((x) => x.id === lock)) alertQ.push({ ev: { league: Ls.length === 1 ? Ls[0] : null, kind: 'live_' + kind, pid: p0 && p0.p.id, pro: p0 && p0.p.tm, developing: true, ts: Date.now() }, w: { head, body, line: body } });
    renderSide();
  }
  const wxLast = new Map(); // (league -> when it last had a weather screen of any kind)
  const wxShown = new Map(); // (league -> the town its last weather screen was from)
  const liveSeen = new Map(); // NFL game id -> where its drive stood at the last refresh
  function wxKind(w) {
    if (!w) return null; const t = (w.text + ' ' + w.cond).toLowerCase(), n = Number(w.cond);
    if (/snow|flurr|sleet|ice|wintry/.test(t) || (n >= 19 && n <= 26) || n === 29) return 'snow';
    if (/rain|shower|storm|drizzle/.test(t) || (n >= 12 && n <= 18)) return 'rain';
    return null;
  }
  let liveWx = [];
  // an NFL game's weather, put the way our own stadiums' is, so it gets the same drawn icon (dark: it's night there, near enough)
  function nflSky(g) {
    const t = `${g.weather.text} ${g.weather.cond}`.toLowerCase(), h = Number(DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(g.state === 'in' ? Date.now() : g.date)));
    return { kind: wxKind(g.weather), thunder: /thunder|t-storm/.test(t), fog: /fog|haze|mist/.test(t) ? 1 : 0, cloud: /partly|intermittent|mostly (sunny|clear)|some clouds/.test(t) ? 0.45 : /cloud|overcast|dreary/.test(t) ? 0.85 : 0.1, dark: h >= 18 || h < 6 };
  }
  async function liveTick() {
    if (!D.nfl.games.length) return;
    // the scoreboard sometimes leaves the spot out: for our drives that need it (no spot, or near the red zone),
    // pull the current drive from the game summary first (a few games at most)
    const need = liveDrives().filter((d) => !d.s.spot || !d.s.dd || (d.toGo != null && d.toGo <= 30)).slice(0, 4);
    if (need.length && D.driveDetail) await Promise.all(need.map(async (d) => { const v = await D.driveDetail(d.g.id); if (v) d.g.situation.detail = v; }));
    // ...and every other game with our players on the field, in the background: when the field view moves to one,
    // its drive (where it started, each play's strips, the points) is already there instead of popping in
    if (D.driveDetail) { const seenG = new Set(need.map((d) => String(d.g.id)));
      await Promise.all(liveDrives().filter((d) => !seenG.has(String(d.g.id))).slice(0, 6).map(async (d) => { const v = await D.driveDetail(d.g.id); if (v) { lastDet.set(String(d.g.id), v); d.g.situation.detail = v; drivePoints(d.g, d); /* (notes the official points now, so its plays read as awaiting) */ } }));
      for (const d of need) if (d.g.situation.detail) lastDet.set(String(d.g.id), d.g.situation.detail); }
    const drives = liveDrives(), byGame = new Map(drives.map((d) => [d.g.id, d]));
    for (const g of D.nfl.games) {
      if (g.state !== 'in') { liveSeen.delete(g.id); continue; }
      const s = g.situation, d = byGame.get(g.id), prev = liveSeen.get(g.id);
      const offAbbr = s && s.poss ? proKey((s.poss === 'home' ? g.home : g.away).abbr) : prev ? prev.off : null;
      const now = { off: offAbbr, red: d ? d.red : !!(s && s.red), hs: g.home.score, as: g.away.score, playId: s ? s.playId : prev && prev.playId, list: d ? d.offP : [], redzone: false, door: false, toGo: d && d.toGo != null ? d.toGo : null };
      if (prev && prev.off === now.off) { now.redzone = prev.redzone; now.door = prev.door; now.startX = prev.startX; if (!now.list.length) now.list = prev.list; if (now.toGo == null) now.toGo = prev.toGo; }
      if (d && now.startX == null) now.startX = fvX(d); // (where this drive started, for the field view's arrow)
      // a touchdown on the scoreboard (a jump of 6 to 9): our players on that team get a "points pending" row in
      // On the field until the poller's points for them arrive -- the poller itself runs as always
      if (prev) for (const [team, before, after] of [[g.home, prev.hs, g.home.score], [g.away, prev.as, g.away.score]]) {
        const jump = after - before; if (jump < 6 || jump > 9) continue;
        // only when one of OUR players scored on it: the runner, the receiver, the passer -- or our D/ST on a
        // defensive or return touchdown (it scores for the defense whoever crossed). Any other touchdown: nothing pending.
        const ours = ourPlayers().get(proKey(team.abbr)) || [];
        const dst = ours.filter((x) => x.p.pos === 'D/ST'), skill = ours.filter((x) => x.p.pos !== 'D/ST' && x.p.pos !== 'K');
        const nameIn = (text) => skill.filter((x) => { const last = String(x.p.n || '').split(' ').filter((w) => !/^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(w)).slice(-1)[0] || ''; return last.length > 2 && new RegExp('\\b' + last.replace(/[^A-Za-z'-]/g, '') + '\\b', 'i').test(text); });
        let text = String((s && s.last) || ''), named = /touchdown/i.test(text) ? nameIn(text) : [], scType = '';
        if (!named.length && D.driveDetail) { // (the scoreboard's last play is often already the extra point or the kickoff: ask for the scoring play)
          const v = await D.driveDetail(g.id, true), sc = v && v.scoring;
          if (sc && /touchdown/i.test(sc.text + ' ' + (sc.type || '')) && (!sc.team || proKey(sc.team) === proKey(team.abbr))) { text = sc.text; scType = String(sc.type || ''); named = nameIn(text); }
        }
        const defensive = /interception|fumble|punt return|kickoff return|blocked|defensive/i.test(text + ' ' + scType) || (prev.off && prev.off !== proKey(team.abbr) && !named.length);
        const who = named.length ? named : defensive ? dst : [];
        if (!who.length) continue; // (not one of ours: it doesn't matter to anyone here)
        pendingTd.set(g.id + '|' + team.abbr, { g, team, at: Date.now(), named: true, who: who.map((x) => ({ L: x.L, teamId: x.teamId, p: x.p, pts0: Number(x.p.pts) || 0 })) });
        rxQ.push(pendingTd.get(g.id + '|' + team.abbr)); // (the show stops for it: reactNow)
      }
      // a field goal on the scoreboard (a jump of exactly 3) in a game with any of ours: it takes the field for a few
      // seconds -- the kick at the uprights and a banner. The drive it ends drops out of the live drives at once, and
      // by the next refresh the feed's last play is often the kickoff, so it's caught here from the score instead
      if (prev && ourPlayers().has(proKey(g.home.abbr)) + ourPlayers().has(proKey(g.away.abbr))) for (const [team, before, after] of [[g.home, prev.hs, g.home.score], [g.away, prev.as, g.away.score]]) {
        if (after - before !== 3) continue;
        let text = String((s && s.last) || '');
        if (!/field goal/i.test(text) && D.driveDetail) { const v = await D.driveDetail(g.id, true), sc = v && v.scoring; if (sc && /field goal/i.test(sc.text + ' ' + (sc.type || ''))) text = sc.text; }
        // (the distance: from the play, else from where the drive last had the ball -- the kick is 17 yards behind the goal line)
        const P = /field goal/i.test(text) ? readPlay(text) : null, home = team === g.home, yds = P && P.fg ? Number(P.fg) : prev.off === proKey(team.abbr) && prev.toGo != null ? prev.toGo + 17 : null;
        const ks = (ourPlayers().get(proKey(team.abbr)) || []).filter((x) => x.p.pos === 'K'), last = (n) => String(n || '').split(' ').slice(-1)[0];
        const kicker = (P && P.a) || (ks[0] && ks[0].p.n) || '';
        pendingFg.set(String(g.id), { g, team, at: Date.now(), yds, kicker, who: ks.filter((x) => !kicker || last(x.p.n) && kicker.includes(last(x.p.n))),
          text: P ? text : `${kicker ? kicker.split(' ')[0][0] + '.' + kicker.split(' ').slice(-1)[0] : 'K.Kicker'} ${yds || 30} yard field goal is GOOD`, // (the feed's own style, 'C.Little', so it reads as a kick)
           x0: yds ? (home ? yds - 17 : 117 - yds) : (home ? 15 : 85) }); // (the snap: 17 yards behind the kick's distance)
      }
      // how a red-zone trip by our players ended: a field goal instead of a touchdown, or nothing at all
      if (prev && prev.red && prev.off && prev.list.length && (now.off !== prev.off || !now.red)) {
        const home = proKey(g.home.abbr) === prev.off, team = home ? g.home : g.away, before = home ? prev.hs : prev.as, after = home ? g.home.score : g.away.score;
        // (the kicker is the one who scored on a field goal: he isn't in the "came up short" list, and his teams gain)
        const miss = prev.list.filter((x) => x.p.pos !== 'K'), kick = prev.list.filter((x) => x.p.pos === 'K');
        if (after - before === 3 && miss.length) liveAlert('fg', `${team.name.toUpperCase()} SETTLE FOR THREE`, `A field goal, not a touchdown: ${listTxt(whoNames(miss), 3)} come up short for ${listTxt(whoTeams(miss), 4)}.${kick.length ? ` At least ${kick[0].p.n} gets the three.` : ''}`, miss, team.color);
        else if (after === before && now.off !== prev.off && miss.length) liveAlert('empty', `EMPTY TRIP FOR THE ${team.name.toUpperCase()}`, `Inside the 20 and nothing to show for it: ${listTxt(whoNames(miss), 3)} come up empty for ${listTxt(whoTeams(miss), 4)}.`, miss, team.color);
      }
      if (d && d.offP.length) {
        const close = d.offP.filter((x) => x.close), who = close.length ? close : d.offP; now.list = close.length ? close : now.list; // (a trip's outcome is told for the games it can still swing)
        // a touchdown taken off the board
        if (s.playId && (!prev || s.playId !== prev.playId) && /reversed|overturned/i.test(s.last || '') && /touchdown/i.test(s.last || ''))
          liveAlert('overturned', 'TOUCHDOWN OVERTURNED', `${d.off.name} had it, and then they didn't: the touchdown comes off the board. ${listTxt(whoTeams(who), 4)} were celebrating too soon.`, who, d.off.color);
        // into the red zone (once a drive), and right at the goal line
        // (no red-zone or goal-line alerts for a team whose touchdown is still pending: it's their try, or their next
        // possession hasn't started -- that was "Jaguars at the 0")
        const justScored = [...pendingTd.values()].some((t) => t.g.id === g.id && proKey(t.team.abbr) === proKey(d.off.abbr) && Date.now() - t.at < 3 * 60000);
        if (justScored) { now.redzone = true; now.door = true; }
        if (d.red && close.length && !now.redzone) { now.redzone = true;
          liveAlert('redzone', `RED ZONE: ${d.off.name.toUpperCase()}`, `${d.off.name} ${d.spot ? 'at the ' + d.spot : 'inside the 20'}${d.dd ? ', ' + d.dd : ''}. In on it: ${listTxt(whoNames(close), 4)}, for ${listTxt(whoTeams(close), 4)}.`, close, d.off.color, d.off.abbr); }
        if (d.red && d.toGo != null && d.toGo >= 1 && d.toGo <= 2 && close.length && !now.door) { now.door = true;
          liveAlert('door', `${d.off.name.toUpperCase()} AT THE ${d.toGo}`, `Knocking on the door: ${d.dd || 'goal to go'}. ${listTxt(whoTeams(close), 4)} are watching this one.`, close, d.off.color, d.off.abbr); }
      }
      liveSeen.set(g.id, now);
    }
    // the weather where our players are (or are about to be) playing: on the set, and in the ticker
    const ours = ourPlayers();
    liveWx = D.nfl.games.filter((g) => g.weather && (g.state === 'in' || (g.state === 'pre' && g.date - Date.now() < 90 * 60000)))
      .map((g) => ({ g, kind: wxKind(g.weather), n: (ours.get(proKey(g.home.abbr)) || []).length + (ours.get(proKey(g.away.abbr)) || []).length }))
      .filter((x) => x.n && (x.kind || (x.g.weather.temp != null && x.g.weather.temp <= 25))).sort((a, b) => b.n - a.n);
  }
  // ---- the field view: the side card while our players are on the field. One game at a time -- the one that
  // matters most right now (a touchdown just scored, then a red-zone drive in a close game, then the drive with the
  // most of our players in games still in doubt), held at least a minute unless a red-zone drive comes up elsewhere.
  // Tilted turf, team end zones, the ball's pin gliding play to play, the drive's arrow, the first-down line, the
  // red zone, the yards on each play, touchdowns, and the game's weather falling on it.
  const fvX = (d) => { const s2 = d.s; if (s2.yl != null && s2.yl >= 0 && s2.yl <= 100) return 100 - s2.yl; if (d.toGo != null) return s2.poss === 'home' ? d.toGo : 100 - d.toGo; return 50; }; // (0 = the away goal line, left; 100 = home)
  const fvL = (x) => (8.333 + Math.max(0, Math.min(100, x)) * 0.8333).toFixed(2) + '%'; // (yards -> across the 120-yard field)
  let fvPick = null;
  // a game at halftime with our players in it (the most of them): the field stays up with a halftime card
  // (and between drives -- a kickoff after a score, a timeout, a review -- when the feed briefly has no ball:
  // the field stays on the game it was showing, still live, rather than flipping away)
  const finalSeen = new Map(); // game id -> when we first saw it final
  const otSeen = new Set(); // game id|period: overtime banners already shown
  const ptsBase = new Map(); // drive|league|player -> his official points before this drive's plays
  const provPlays = new Map(); // game id -> plays seen on the scoreboard that the drive feed doesn't have yet
  // the current drive's plays: the drive feed's, plus any newer the scoreboard already showed
  const drivePlays = (g, det) => { const ids = new Set(det.plays.map((p) => String(p.id))); return det.plays.concat((provPlays.get(String(g.id)) || []).filter((p) => !ids.has(p.id) && proKey(p.team) === proKey(det.team))); };
  const lastDet = new Map(); // game id -> the last drive feed we had for it
  const driveStart = new Map(); // game id|offense -> where the drive started (field x)
  function halfGame() {
    const ours = ourPlayers(), n = (g) => (ours.get(proKey(g.home.abbr)) || []).length + (ours.get(proKey(g.away.abbr)) || []).length;
    const live = D.nfl.games.filter((g) => g.state === 'in' && n(g) > 0), was = fvPick && live.find((g) => String(g.id) === String(fvPick.id));
    // (the game we were showing, just gone final: hold its final card for 3 minutes)
    const fin = fvPick && D.nfl.games.find((g) => String(g.id) === String(fvPick.id) && g.state === 'post');
    if (fin && !finalSeen.has(fin.id)) finalSeen.set(fin.id, Date.now());
    if (!was && fin && Date.now() - finalSeen.get(fin.id) < 180000) return fin;
    return was || live.filter((g) => /half/i.test(g.detail || '')).sort((a, b) => n(b) - n(a))[0] || live.sort((a, b) => n(b) - n(a))[0] || null;
  }
  function pickField(drives, tds) {
    // (a pending touchdown keeps the game as it was when it was caught: show the game as it is now)
    tds = tds.map((t) => { const g = D.nfl.games.find((x) => String(x.id) === String(t.g.id)); return g && g !== t.g ? Object.assign({}, t, { g }) : t; });
    // (full screen for one matchup: only the drives its players are in, while there are any)
    if (fvPin) { const mine = (x) => x.L.id === fvPin.L && x.m.id === fvPin.m, own = drives.filter((d) => d.offP.some(mine)).concat(drives.filter((d) => !d.offP.some(mine) && d.defP.some(mine))); if (own.length) drives = own; }
    const now = Date.now(), poTd = (t) => t.who.some((w) => !isConsTeam(w.L, w.teamId)), recent = tds.filter((t) => now - t.at < 25000);
    const onPO = fvPick && drives.some((x) => x.g.id === fvPick.id && x.offP.concat(x.defP).some((y) => playoffPairs(y.L) && isPlayoffM(y.L, y.m)));
    // (any of ours scoring pulls the field over -- a playoff team's first; a consolation team's only when no playoff drive is on)
    const fresh = recent.find(poTd) || recent.find((t) => !onPO || String(t.g.id) === String(fvPick && fvPick.id));
    // 1. a touchdown by one of ours takes the field for its 25 seconds; after it, the best drive is picked afresh
    if (fresh) { fvPick = { id: fresh.g.id, at: 0 }; return { g: fresh.g, d: drives.find((x) => x.g.id === fresh.g.id) || null, td: fresh }; }
    // 1b. a field goal in a game with ours: its few seconds (the kick, the banner), then back to the drives
    const fg = recentFgs()[0]; if (fg) { const g = D.nfl.games.find((x) => String(x.id) === String(fg.g.id)) || fg.g; fvPick = { id: g.id, at: 0 }; return { g, d: null, td: null, fg }; }
    if (!drives.length) { if (tds[0]) return { g: tds[0].g, d: null, td: tds[0] }; const h = halfGame(); return h ? { g: h, d: null, td: null, half: h.state === 'post' ? 'final' : /half/i.test(h.detail || '') ? 'half' : false } : null; }
    // 2. the drive with the most impact; the one on screen keeps the field unless another clearly beats it (1.4x)
    // once it's had 20 seconds -- or right away when another's matchup is on the line and this one's isn't
    // (a matchup on the line outranks any drive that isn't: the top one of those is 'best')
    // (a playoff matchup on the line first, then any on the line; a consolation one never cuts into a playoff drive)
    const keep = fvPick && drives.find((x) => x.g.id === fvPick.id), best = drives.find((x) => x.poLine) || drives.find((x) => x.onLine) || drives[0];
    const keepPO = keep && (keep.poLine || keep.offP.concat(keep.defP).some((y) => playoffPairs(y.L) && isPlayoffM(y.L, y.m)));
    let d = best;
    if (keep && keep !== best) { const held = now - fvPick.at < 20000, cut = (best.poLine && !keep.poLine) || (best.onLine && !keep.onLine && !(keepPO && !best.poLine)), bestPO = best.poLine || best.offP.concat(best.defP).some((y) => playoffPairs(y.L) && isPlayoffM(y.L, y.m)), clearly = best.impact >= keep.impact * (keepPO && !bestPO ? 2 : 1.4) + 0.1; // (a consolation drive needs 2x to take the field from a playoff one)
      d = cut || (!held && clearly) ? best : keep; }
    if (!fvPick || fvPick.id !== d.g.id) fvPick = { id: d.g.id, at: now };
    return { g: d.g, d, td: tds.find((t) => t.g.id === d.g.id) || null };
  }
  // "(Shotgun) T.Lawrence pass short right to B.Thomas to PIT 12 for 14 yards (J.Smith)." -> PASS · Lawrence -> B.Thomas · +14,
  // with a chip for each fantasy team that has one of the players in it
  // A replay review in the play text: under review, or how it came out ("...the play was Upheld." / "REVERSED.")
  function reviewOf(text) { const t = String(text || ''); if (!/replay|challenge|review/i.test(t)) return null;
    const chal = /\bchallenged\b/i.test(t);
    if (/\b(?:reversed|overturned)\b/i.test(t)) return { st: 'OVERTURNED', ok: false, chal };
    if (/\bupheld\b|\bconfirmed\b/i.test(t)) return { st: 'CALL UPHELD', ok: true, chal };
    if (/\bstands\b/i.test(t)) return { st: 'CALL STANDS', ok: true, chal };
    return /under review|being reviewed|is reviewing|review(?:ing)? the|challenged|replay assistant/i.test(t) ? { st: 'UNDER REVIEW', live: true, chal } : null; }
  // the play as it finally stands: after a reversal the text reads old play, review, new play -- keep the new one
  const reviewed = (text) => String(text || '').replace(/^[\s\S]*?\b(?:REVERSED|OVERTURNED)\.\s*/i, '')
    .replace(/\s*(?:[A-Z]{2,3} challenged|The Replay (?:Official|Assistant)|Replay (?:Official|Assistant))[^.]*?(?:Upheld|Reversed|Overturned|stands|confirmed)?\.\s*/gi, ' ').trim();
  function readPlay(text) {
    text = reviewed(text);
    const full = String(text || '').trim().replace(/^(?:\s*\([^)]*\))+\s*/, ''), t = full.split(/PENALTY/i)[0].trim(), /* (live text can start with a space) */ nm = "(?<![A-Za-z.])([A-Z][a-z]?\\.\\s?[A-Z][A-Za-z'.-]+)";
    const yd = /for (-?\d+) yards?/i.exec(t), no = /no gain/i.test(t), yards = yd ? Number(yd[1]) : no ? 0 : null;
    let kind = 'PLAY', a = null, b = null, m;
    if (/timeout/i.test(t) && !/ pass | left | right | middle /i.test(t)) return { kind: 'TIMEOUT', a: null, b: null, yards: null };
    if (/^\s*end (?:of )?(?:quarter|half|game)|^\s*end quarter/i.test(t)) return { kind: 'END OF QUARTER', a: null, b: null, yards: null };
    if (/two-minute warning/i.test(t)) return { kind: 'TWO-MINUTE WARNING', a: null, b: null, yards: null };
    // kickoffs: 'C.Little kicks 60 yards from JAX 35 to PIT 5. M.Hurleman to PIT 27 for 22 yards' (the kicker isn't running it)
    if ((m = new RegExp(nm + ' kicks (?:onside )?(-?\\d+) yards? from').exec(t))) {
      const rr = new RegExp('\\.\\s+' + nm + '(?: to| pushed| ran| for)').exec(t.slice(m.index + m[0].length)), rt = rr && /for (-?\d+) yards?/.exec(t.slice(m.index + m[0].length + rr.index));
      return { kind: /touchdown/i.test(t) ? 'TOUCHDOWN' : /onside/i.test(t) ? 'ONSIDE KICK' : 'KICKOFF', a: rr ? rr[1].replace(/\.+$/, '') : null, b: null, yards: /touchback/i.test(t) ? null : rt ? Number(rt[1]) : null, kicker: m[1], touchback: /touchback/i.test(t) };
    }
    // a two-point try: 'TWO-POINT CONVERSION ATTEMPT. B.Tuten rushes up the middle. ATTEMPT SUCCEEDS.'
    if (/two-point conversion|2 point conversion/i.test(t)) {
      const body = t.replace(/^.*?ATTEMPT\.\s*/i, ''), pa = new RegExp(nm + ' pass.*?to ' + nm).exec(body), ru = new RegExp(nm).exec(body);
      return { kind: 'TWO-POINT', a: pa ? pa[1] : ru ? ru[1] : null, b: pa ? pa[2] : null, yards: null, ok: /succeeds|is good/i.test(t) && !/fails/i.test(t), pass: !!pa };
    }
    if ((m = new RegExp(nm + ' kneels').exec(t))) return { kind: 'KNEEL', a: m[1], b: null, yards: yards };
    if ((m = new RegExp(nm + ' spiked').exec(t))) return { kind: 'SPIKE', a: m[1], b: null, yards: null };
    if (/touchdown/i.test(t) && !/reversed|overturned/i.test(t)) kind = 'TOUCHDOWN';
    if ((m = new RegExp(nm + ' pass (?:incomplete)?.*?(?:to ' + nm + ')?').exec(t))) { a = m[1]; b = (new RegExp('to ' + nm).exec(t.slice(m.index)) || [])[1] || null; if (kind !== 'TOUCHDOWN') kind = /incomplete/i.test(t) ? 'INCOMPLETE' : /intercepted/i.test(t) ? 'INTERCEPTED' : 'PASS'; }
    else if ((m = new RegExp(nm + ' sacked').exec(t))) { a = m[1]; kind = 'SACK'; }
    else if ((m = new RegExp(nm + ' \\d+ yard field goal').exec(t))) { a = m[1]; kind = /no good|missed|blocked/i.test(t) ? 'FG MISSED' : 'FIELD GOAL'; }
    else if (kind !== 'TOUCHDOWN' && (m = new RegExp(nm + ' extra point').exec(t))) { a = m[1]; kind = 'EXTRA POINT'; }
    else if ((m = new RegExp(nm + ' punts').exec(t))) { a = m[1]; kind = 'PUNT'; }
    else if ((m = new RegExp('^' + nm).exec(t))) { a = m[1]; if (kind !== 'TOUCHDOWN') kind = /scrambles/i.test(t) ? 'SCRAMBLE' : 'RUN'; }
    if (/fumble/i.test(t) && /recovered by/i.test(t)) kind = kind === 'TOUCHDOWN' ? kind : 'FUMBLE';
    if (/\bSAFETY\b/.test(t) && kind !== 'TOUCHDOWN') kind = 'SAFETY';
    const yd2 = yards == null && /(\d+) yard (?:rush|run|pass|reception)/i.exec(t), clean = (x) => (x ? x.replace(/\.+$/, '') : x);
    // a flag: 'PENALTY on PIT-J.Porter, Defensive Pass Interference, 25 yards, enforced at ...' (a 'No Play' wipes the play out)
    const pm = /PENALTY on ([A-Z]{2,3})(?:-[^,]*)?,\s*([^,(]+?)\s*,\s*(\d+) yards?/i.exec(full), noPlay = /no play/i.test(full);
    const pen = pm ? { team: pm[1], name: pm[2].trim(), yds: Number(pm[3]) } : /PENALTY/i.test(full) ? { team: '', name: 'Penalty', yds: null } : null;
    // (a pass with no yards and no 'no gain' wasn't a catch: interference, a flag on the play)
    const caught = kind === 'PASS' && !(yards != null || yd2) ? false : true;
    if (pen && (noPlay || !caught || kind === 'PLAY' || !a)) return { kind: 'PENALTY', a: null, b: null, yards: null, pen, noPlay };
    const fgd = /(\d+) yard field goal/.exec(t);
    return { kind, a: clean(a), b: clean(b), yards: yd2 ? Number(yd2[1]) : yards, pen, noPlay, fg: fgd ? Number(fgd[1]) : null };
  }
  // "B.Thomas" -> our rostered player on that NFL team (first initial + last name)
  function ourFromAbbr(abbr, pro) {
    if (!abbr) return []; const m = /^([A-Z])[a-z]?\.\s?(.+)$/.exec(abbr.trim()); if (!m) return [];
    const last = m[2].replace(/[^A-Za-z'-]/g, '').toLowerCase();
    return (ourPlayers().get(proKey(pro)) || []).filter((x) => { const parts = String(x.p.n || '').split(' ').filter((w) => !/^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(w)); return parts.length > 1 && parts[0][0] === m[1] && parts[parts.length - 1].replace(/[^A-Za-z'-]/g, '').toLowerCase() === last; });
  }
  function playLine(g, d) {
    const s2 = g.situation || {}, det = s2.detail, text = s2.last || (det && det.text) || '';
    if (!text) return '<em>Waiting for the next snap</em>';
    const P = readPlay(text), short = (x) => (x ? x.replace(/^([A-Z])[a-z]?\.\s?/, '$1. ') : '');
    const raw = P.kind === 'PLAY' && !P.a ? String(text).replace(/^(?:\s*\([^)]*\))+\s*/, '').slice(0, 70) : ''; // (a play we can't read: say what the feed says)
    const who = raw ? raw : P.kind === 'PENALTY' && P.pen ? [P.pen.team, P.pen.name].filter(Boolean).join(' · ') + (P.noPlay ? ' (no play)' : '') : P.a && P.b ? `${short(P.a)} → ${short(P.b)}` : short(P.a) || '';
    const yards = P.yards == null || /PUNT|FIELD GOAL|EXTRA|PENALTY|FG|INTERCEPTED|TWO-POINT|SPIKE/.test(P.kind) ? '' : P.yards > 0 ? `+${P.yards}` : P.yards < 0 ? `−${Math.abs(P.yards)}` : '0';
    // and the drive so far ("6 plays, 48 yards, 3:12")
    const dv = det && det.drive && d && proKey(det.team) === proKey(d.off.abbr) ? `<em class="fv-dsum">Drive: ${esc(String(det.drive).replace(/,\s*/g, ' · '))}</em>` : '';
    const rv = reviewOf(text), rvTag = rv ? `<span class="fv-rev${rv.ok ? ' ok' : ''}${rv.live ? ' live' : ''}">${rv.st}</span>` : '';
    return rvTag + `<span class="fv-kind k-${P.kind.toLowerCase().replace(/\s+/g, '-')}">${P.kind}</span>${who ? `<b class="fv-pw">${esc(who)}</b>` : ''}${yards ? `<span class="fv-yd ${P.yards < 0 ? 'neg' : ''}">${yards}</span>` : ''}${P.kind === 'PENALTY' && P.pen && P.pen.yds ? `<span class="fv-yd pen">${P.pen.yds} yds</span>` : ''}${P.kind !== 'PENALTY' && P.pen ? '<span class="fv-flag">FLAG</span>' : ''}${dv}`;
  }
  // Fantasy points our players have picked up on the current drive, read play by play from its text (instant,
  // ahead of the poller): passing 0.04/yd and 4 a TD, -2 a pick; rushing and receiving 0.1/yd, 1 a catch, 6 a TD.
  // Returns one row per fantasy team: { t, pts, who: [last names] }, most points first.
  // [[player abbr | '#DST', fantasy pts], ...] for one play ('#DST' = the defense's D/ST). Standard scoring:
  // passing 0.04/yd, 4 a TD, -2 a pick; rushing/receiving 0.1/yd, 1 a catch, 6 a TD; 2 for a two-point try;
  // kicks 3/4/5 a field goal by distance (-1 a miss), 1 an extra point (-1 a miss); defense 1 a sack, 2 a
  // takeaway or safety, 6 a defensive touchdown; -2 a lost fumble.
  function playGains(text, pro) {
    if (/no play|nullified|reversed|overturned/i.test(text)) return [];
    const P = readPlay(text), y = P.yards || 0, td = P.kind === 'TOUCHDOWN', out = []; text = String(text).split(/PENALTY/i)[0];
    if (P.kind === 'PENALTY' || P.kind === 'SPIKE' || P.kind === 'KICKOFF' || P.kind === 'ONSIDE KICK' || P.kind === 'PUNT') return out;
    const rec = /fumbles/i.test(text) && /recovered by ([A-Z]{2,3})-/i.exec(text), lost = !!(rec && proKey(rec[1]) !== proKey(pro)); // (a fumble the offense kept costs nothing)
    const picked = /intercepted/i.test(text);
    if (P.kind === 'TWO-POINT') { if (P.ok) { if (P.a) out.push([P.a, 2]); if (P.b) out.push([P.b, 2]); } return out; }
    if (P.kind === 'FIELD GOAL') { out.push([P.a, P.fg >= 50 ? 5 : P.fg >= 40 ? 4 : 3]); return out; }
    if (P.kind === 'FG MISSED') { out.push([P.a, -1]); if (/blocked/i.test(text)) out.push(['#DST', 2]); return out; }
    if (P.kind === 'EXTRA POINT') { out.push([P.a, /no good|missed|blocked/i.test(text) ? -1 : 1]); return out; }
    if (P.b && /pass/i.test(text) && !/incomplete/i.test(text) && !picked) out.push([P.a, y * 0.04 + (td ? 4 : 0)], [P.b, 1 + y * 0.1 + (td ? 6 : 0)]);
    else if (picked) { out.push([P.a, -2], ['#DST', 2 + (td ? 6 : 0)]); }
    else if (P.kind === 'RUN' || P.kind === 'SCRAMBLE' || P.kind === 'KNEEL' || (P.kind === 'FUMBLE' && P.a && !/pass/i.test(text)) || (td && P.a && !P.b && !lost)) out.push([P.a, y * 0.1 + (td && !lost ? 6 : 0)]);
    if (P.kind === 'SACK') out.push(['#DST', 1]);
    if (lost) out.push([P.a, -2], ['#DST', 2 + (td ? 6 : 0)]);
    if (P.kind === 'SAFETY') out.push(['#DST', 2]);
    // (the extra point written onto the touchdown play)
    const xp = /(?<![A-Za-z.])([A-Z][a-z]?\.\s?[A-Z][A-Za-z'.-]+) extra point is (GOOD|Good|No Good|NO GOOD|BLOCKED|Blocked)/.exec(text); if (xp && P.kind !== 'EXTRA POINT') out.push([xp[1], /good/i.test(xp[2]) && !/no good/i.test(xp[2]) ? 1 : -1]);
    return out;
  }
  // who of ours a play's name stands for: a player on the offense, or (for '#DST') the defense's D/ST
  function ourIn(abbr, pro, def) { return abbr === '#DST' ? (ourPlayers().get(proKey(def)) || []).filter((x) => x.p.pos === 'D/ST') : ourFromAbbr(abbr, pro); }
  const lastName = (n) => String(n).split(' ').filter((w) => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).slice(-1)[0];
  const whoOf = (x) => (x.p.pos === 'D/ST' ? `${String(x.p.tm || '').toUpperCase()} D/ST` : lastName(x.p.n));
  // Along the current drive's arrow: thin strips in the colors of the fantasy teams each play scored for --
  // Branford League's teams above the arrow, Family League's below. Back-to-back plays for the same teams join
  // into one strip with their logos once; a play that scored for several teams splits its strip between them.
  const isTopLeague = (L) => (/branford/i.test(L.name || '') ? true : /family/i.test(L.name || '') ? false : leagues.indexOf(L) === 0);
  function driveSegs(fv, g, d) {
    const box = fv.querySelector('.fv-dvs'), det = g.situation && g.situation.detail; if (!box) return;
    // (the same drive keeps its strips while the feed catches up; a new drive or no drive clears them)
    const key = d ? g.id + '|' + proKey(d.off.abbr) + '|' + (det && proKey(det.team) === proKey(d.off.abbr) && det.driveId || box.dataset.drive || '') : '';
    if (d && !(det && det.plays && proKey(det.team) === proKey(d.off.abbr))) { if (box.dataset.key && box.dataset.key.startsWith(g.id + '|' + proKey(d.off.abbr) + '|')) return; }
    box.dataset.key = key; if (det && det.driveId) box.dataset.drive = det.driveId;
    let html = '', lg = '';
    if (d && det && det.plays && proKey(det.team) === proKey(d.off.abbr)) {
      // one lane per fantasy team: Branford's stacked up from the arrow, Family's down from it; a pass lights both the
      // passer's team's lane and the receiver's over the same yards; touching plays join into one run
      const pro = d.off.abbr, dir = (g.situation && g.situation.poss) === 'home' ? -1 : 1, lanes = { top: [], bot: [] };
      for (const pl of drivePlays(g, det)) {
        if (pl.y0 == null || pl.y1 == null || pl.y0 === pl.y1 || /kicks|punts|extra point|field goal|timeout|two-minute|end of/i.test(pl.text)) continue;
        const lo = Math.min(100 - pl.y0, 100 - pl.y1), hi = Math.max(100 - pl.y0, 100 - pl.y1), got = new Set();
        for (const [abbr, pts] of playGains(pl.text, pro)) if (pts > 0) for (const x of ourIn(abbr, pro, d.def.abbr)) {
          const t = T(x.L, x.teamId), k = isTopLeague(x.L) ? 'top' : 'bot'; if (got.has(k + t.name)) continue; got.add(k + t.name);
          let lane = lanes[k].find((u) => u.t.name === t.name); if (!lane) { if (lanes[k].length >= 3) continue; lane = { t, runs: [] }; lanes[k].push(lane); }
          const r = lane.runs.find((u) => lo <= u.hi + 1.5 && hi >= u.lo - 1.5); if (r) { r.lo = Math.min(r.lo, lo); r.hi = Math.max(r.hi, hi); } else lane.runs.push({ lo, hi });
        }
      }
      // packed: each strip in the row nearest the arrow where it doesn't overlap another (a pass's passer and
      // catcher strips cover the same yards, so one goes a row out); each team's logo once, on its latest strip
      for (const k of ['top', 'bot']) {
        const runs = []; lanes[k].forEach((lane) => lane.runs.forEach((r, ri) => runs.push({ t: lane.t, lo: r.lo, hi: r.hi, last: ri === lane.runs.length - 1 })));
        runs.sort((a, b) => (dir > 0 ? a.lo - b.lo : b.hi - a.hi));
        const rows = [];
        for (const r of runs) { let ri = rows.findIndex((row) => !row.some((u) => r.lo < u.hi - 0.3 && r.hi > u.lo + 0.3)); if (ri < 0) { if (rows.length >= 3) continue; rows.push([]); ri = rows.length - 1; } rows[ri].push(r); r.row = ri; }
        for (const r of runs) { if (r.row == null) continue; const top = k === 'top' ? 46.2 - (r.row + 1) * 3.4 : 54.4 + r.row * 3.4, tail = dir > 0 ? r.lo : r.hi;
          html += `<div class="fv-sg" style="top:${top.toFixed(1)}%;left:${fvL(r.lo)};width:${((r.hi - r.lo) * 0.8333).toFixed(2)}%;--fc:${esc(r.t.color)}"><i></i></div>`
          if (r.last) lg += (`<span class="fv-lg ${dir > 0 ? 'r' : 'l'} ${k}" style="top:${(top + 1.4).toFixed(1)}%;left:${fvL(tail)}" title="${esc(r.t.name)}">${icon(r.t)}</span>`); }
      }
    }
    if (box.dataset.h !== html) { box.dataset.h = html; box.innerHTML = html; }
    // (the logos on their own layer above the arrow and the lines, so nothing covers them)
    const lb = fv.querySelector('.fv-lgs'); if (lb && lb.dataset.h !== lg) { lb.dataset.h = lg; lb.innerHTML = lg; }
  }
  function drivePoints(g, d) {
    const det = g.situation && g.situation.detail; if (!d || !det || !det.plays || proKey(det.team) !== proKey(d.off.abbr)) return [];
    const pro = d.off.abbr, rows = new Map(), add = (abbr, pts) => { if (!pts) return; for (const x of ourIn(abbr, pro, d.def.abbr)) { const k = x.L.id + '|' + x.teamId;
      if (!rows.has(k)) rows.set(k, { t: T(x.L, x.teamId), L: x.L, pts: 0, who: new Set(), ps: new Map() }); const r = rows.get(k); r.pts += pts; r.who.add(whoOf(x));
      const pid = String(x.p.id); if (!r.ps.has(pid)) r.ps.set(pid, { p: x.p, est: 0 }); r.ps.get(pid).est += pts; } };
    for (const pl of drivePlays(g, det)) for (const [abbr, pts] of playGains(pl.text, pro)) add(abbr, pts);
    // awaiting: how much of the estimate the official scores haven't caught up to yet. Each player's official
    // points are noted when we first see the drive (less what the drive had already given him, if we came in
    // partway: those plays count as in), and what's come in since is checked against the estimate
    const dk = g.id + '|' + proKey(pro) + '|' + (det.driveId || '');
    if (!bowlOn()) for (const r of rows.values()) { r.pend = 0; for (const [pid, v] of r.ps) { const bk = dk + '|' + r.L.id + '|' + pid, now = Number(v.p.pts) || 0;
      if (!ptsBase.has(bk)) ptsBase.set(bk, now - v.est); const got = now - ptsBase.get(bk); if (v.est - got > 0.15) r.pend += v.est - got; } }
    if (ptsBase.size > 400) for (const k of [...ptsBase.keys()].slice(0, 200)) ptsBase.delete(k);
    return [...rows.values()].filter((r) => Math.abs(r.pts) >= 0.05).sort((a, b) => b.pts - a.pts);
  }
  const ptsPill = (ts, who, pts, pend) => `<span class="fv-chip${ts.length > 1 ? ' multi' : ''}${pend ? ' pend' : ''}" style="--cc:${esc(ts[0].t.color)}">${ts.map((x) => `<span title="${esc(x.t.name)}">${icon(x.t)}</span>`).join('')}<em class="fvpn">${esc(who)}</em><b class="${pts < 0 ? 'neg' : ''}">${pts < 0 ? '−' : '+'}${Math.abs(pts).toFixed(1)}</b>${pend ? '<i class="aw">awaiting</i>' : ''}</span>`;
  const ptsPills = (rows, max) => { const g = new Map(); for (const r of rows) { const k = r.who + '|' + r.pts.toFixed(1); if (!g.has(k)) g.set(k, { ts: [], who: r.who, pts: r.pts, pend: 0 }); g.get(k).ts.push({ t: r.t, L: r.L }); g.get(k).pend = Math.max(g.get(k).pend, r.pend || 0); }
    const list = [...g.values()]; return list.slice(0, max).map((x) => ptsPill(x.ts, x.who, x.pts, x.pend > 0.15)).join('') + (list.length > max ? `<em>+${list.length - max}</em>` : ''); };
  // Between drives, the play that ended the last one: what happened on the field (the throw and the pick, the
  // fumble and the recovery, the spot where a try came up short), a banner, and what it did to our fantasy teams.
  // Interceptions, lost fumbles, turnovers on downs, missed and made field goals, safeties, extra points.
  function driveEnd(g, text, offAbbr, losX) {
    const t = String(text || '').replace(/^(?:\s*\([^)]*\))+\s*/, ''), P = readPlay(t);
    const off = offAbbr || ((w) => (w === 'home' ? g.home : w === 'away' ? g.away : {}).abbr)(g.situation && g.situation.lastTeam); if (!off) return null;
    const offT = proKey(off) === proKey(g.home.abbr) ? g.home : g.away, def = offT === g.home ? g.away : g.home;
    const side = (ab, n) => (proKey(ab) === proKey(g.away.abbr) ? Number(n) : 100 - Number(n)), los = losX != null && losX !== '' ? Number(losX) : null;
    const seg = (a, b, cls, sty) => `<div class="${cls}${b < a ? ' back' : ''}" style="left:${fvL(Math.min(a, b))};width:${(Math.abs(b - a) * 0.8333).toFixed(2)}%;${sty || ''}"></div>`;
    const mark = (x, sym, cls) => (x == null ? '' : `<span class="fv-ix ${cls || ''}" style="left:${fvL(x)}">${sym}</span>`);
    const short = (x) => (x ? x.replace(/^([A-Z])[a-z]?\.\s?/, '$1. ').replace(/\.+$/, '') : '');
    const logo = (tm) => (tm.logo ? `<img src="${esc(tm.logo)}" alt="">` : '');
    const ret = (from, rest, tm) => { const rm = /to ([A-Z]{2,3}) (\d+) for (-?\d+) yards?/.exec(rest), tb = /touchback/i.test(rest), end = rm ? side(rm[1], rm[2]) : tb ? side(tm.abbr, 20) : from;
      return { end, yds: rm ? Number(rm[3]) : 0, tb, html: Math.abs(end - from) >= 1 ? seg(from, end, 'fv-iret', `--dc:${esc(tm.color || '#888')}`) : '' }; };
    let field = '', banner = '', label = '';
    if (P.kind === 'INTERCEPTED' || (P.kind === 'TOUCHDOWN' && /intercepted/i.test(t))) {
      const m = /INTERCEPTED by ([A-Z][a-z]?\.\s?[A-Za-z'.-]+?)\s+at\s+([A-Z]{2,3})\s+(\d+)/.exec(t); if (!m) return null;
      const pick = side(m[2], m[3]), r = ret(pick, t.slice(m.index + m[0].length), def);
      field = (los != null && Math.abs(pick - los) >= 1 ? seg(los, pick, 'fv-ith') : '') + r.html + mark(pick, '✕');
      banner = `<b class="int">${P.kind === 'TOUCHDOWN' ? 'PICK SIX' : 'INTERCEPTED'}</b><span>${logo(def)}${esc(short(m[1]))} · ${esc(def.abbr)}${r.yds > 0 ? `<i>·</i>${r.yds} yd return` : r.tb ? '<i>·</i>touchback' : ''}</span>`; label = 'PICK';
    } else if (/fumbles/i.test(t) && /recovered by ([A-Z]{2,3})-/i.test(t) && proKey(/recovered by ([A-Z]{2,3})-/i.exec(t)[1]) !== proKey(off)) {
      const m = /RECOVERED by ([A-Z]{2,3})-([A-Z][a-z]?\.\s?[A-Za-z'.-]+?)\s+at\s+([A-Z]{2,3})\s+(\d+)/i.exec(t);
      const spot = m ? side(m[3], m[4]) : los, r = m ? ret(spot, t.slice(m.index + m[0].length), def) : { html: '', yds: 0 };
      field = (los != null && spot != null && Math.abs(spot - los) >= 1 ? seg(los, spot, 'fv-ith') : '') + r.html + mark(spot, '✕');
      banner = `<b class="int">FUMBLE</b><span>${logo(def)}${m ? `recovered by ${esc(short(m[2]))} · ${esc(def.abbr)}` : `${esc(def.abbr)} ball`}${r.yds > 0 ? `<i>·</i>${r.yds} yd return` : ''}</span>`; label = 'TURNOVER';
    } else if (/turnover on downs/i.test(t)) {
      field = mark(los, '✕'); banner = `<b class="int">TURNOVER ON DOWNS</b><span>${logo(def)}${esc(def.abbr)} ball</span>`;
    } else if (P.kind === 'FG MISSED') {
      field = mark(los, '✕'); banner = `<b class="int">${/blocked/i.test(t) ? 'BLOCKED' : 'NO GOOD'}</b><span>${logo(offT)}${esc(short(P.a))}${P.fg ? ` · ${P.fg} yds` : ''}</span>`; label = 'KICK';
    } else if (P.kind === 'FIELD GOAL') {
      field = mark(los, '●', 'good'); banner = `<b class="good">FIELD GOAL</b><span>${logo(offT)}${esc(short(P.a))}${P.fg ? ` · ${P.fg} yds` : ''}</span>`; label = 'KICK';
    } else if (P.kind === 'SAFETY') {
      field = mark(los, '✕'); banner = `<b class="int">SAFETY</b><span>${logo(def)}${esc(def.abbr)} +2</span>`; label = 'SAFETY';
    } else if (P.kind === 'EXTRA POINT' || P.kind === 'TWO-POINT') { label = P.kind === 'TWO-POINT' ? '2-PT TRY' : 'KICK'; }
    else return null;
    // fantasy: every one of our players in the play, both sides of the ball
    const rows = [];
    const byK = new Map(); // (one total per player per team: a run's yards and its fumble together)
    for (const [abbr, pts] of playGains(t, off)) for (const x of ourIn(abbr, off, def.abbr)) { const k = x.L.id + '|' + x.teamId + '|' + whoOf(x);
      if (!byK.has(k)) { byK.set(k, { t: T(x.L, x.teamId), L: x.L, who: whoOf(x), pts: 0 }); rows.push(byK.get(k)); } byK.get(k).pts += pts; }
    const kcls = /PICK|TURNOVER|SAFETY/.test(label) ? 'k-intercepted' : 'k-field-goal';
    const pts = rows.length ? `<span class="fv-kind ${kcls}">${label || 'PLAY'}</span>${ptsPills(rows, 3)}` : banner ? `<span class="fv-kind ${kcls}">${label || 'PLAY'}</span><em class="fv-none">no fantasy points for our teams</em>` : '';
    if (!banner && !rows.length) return null;
    return { field, banner, pts };
  }
  // A play acted out on the field, from its text: passes arc, runs streak, punts and kickoffs sail and come back, field
  // goals fly at the uprights (GOOD / NO GOOD), sacks hit, big plays burst, first downs flash on the chains.
  // x is field position, 0 = the away team's goal line (left); the home team attacks to the left.
  function playFx(fv, g, s2, x0, x1, offAbbr, firstDown) {
    const lay = fv.querySelector('.fv-fly'); if (!lay) return;
    const raw0 = String(s2.last || ''), rv = reviewOf(raw0), t = reviewed(raw0).replace(/^(?:\s*\([^)]*\))+\s*/, ''), P = readPlay(t); if (!t && !rv) return;
    const side = (ab, n) => (proKey(ab) === proKey(g.away.abbr) ? Number(n) : 100 - Number(n));
    const offT = offAbbr && proKey(offAbbr) === proKey(g.home.abbr) ? g.home : offAbbr ? g.away : null, defT = offT === g.home ? g.away : g.home;
    const dir = offT === g.home ? -1 : 1, W = (a, b) => (Math.abs(b - a) * 0.8333).toFixed(2) + '%', L0 = (a, b) => fvL(Math.min(a, b));
    const arc = (a, b, h, dur, cls, label, color, delay = 0) => `<div class="fy ${cls || ''} ${b < a ? 'back' : ''}" style="left:${L0(a, b)};width:${W(a, b)};--h:${h}px;--d:${dur}s;--dl:${delay}s${color ? ';--c:' + esc(color) : ''}"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path pathLength="100" d="M0,100 Q50,-100 100,100"/></svg><i class="fy-ball"><b></b></i>${label ? `<em class="fy-lbl">${esc(label)}</em>` : ''}</div>`;
    const streak = (a, b, dur, color, delay = 0) => (Math.abs(b - a) < 0.5 ? '' : `<div class="fy-run ${b < a ? 'back' : ''}" style="left:${L0(a, b)};width:${W(a, b)};--d:${dur}s;--dl:${delay}s;--c:${esc(color || '#fff')}"></div>`);
    const burst = (x, text, cls, delay = 0) => `<div class="fy-burst ${cls || ''}" style="left:${fvL(x)};--dl:${delay}s"><b>${esc(text)}</b></div>`;
    const ends = (team) => (team === g.home ? 100 : 0); // a team's own goal line
    let html = '';
    // a flag on the play: thrown at the line of scrimmage, the foul and its yards (held until the next play); a
    // no-play penalty is only the flag, anything else is the play as run with the flag beside it
    const flagX = x0 != null ? x0 : x1, flag = P.pen && flagX != null ? `<div class="fy-flag" style="left:${fvL(flagX)}"><i></i><em>${esc(P.pen.name || "Penalty")}${P.pen.yds != null ? ` · ${P.pen.yds} yds` : ''}${P.pen.team ? ` · ${esc(P.pen.team)}` : ''}</em></div>` : '';
    if (P.noPlay) html = flag;
    else if (/ kicks /.test(t) && /yards? from/.test(t)) { // kickoff: from the tee, into the air, then the return
      const fm = /from ([A-Z]{2,3}) (\d+)/.exec(t), lm = /yards? from [A-Z]{2,3} \d+ to ([A-Z]{2,3}) (-?\d+)/.exec(t), kickT = fm && proKey(fm[1]) === proKey(g.home.abbr) ? g.home : g.away, recT = kickT === g.home ? g.away : g.home;
      const from = fm ? side(fm[1], fm[2]) : 50, land = lm ? side(lm[1], lm[2]) : ends(recT) + (recT === g.home ? 5 : -5);
      const rm = /\.\s+[A-Z][a-z]?\.\s?[A-Za-z'.-]+ (?:to|pushed ob at|ran ob at) ([A-Z]{2,3}) (\d+) for (-?\d+) yards?/.exec(t);
      html = arc(from, land, 64, 1.5, 'kick', P.touchback ? 'KICKOFF · touchback' : 'KICKOFF', kickT.color) + (rm ? streak(land, side(rm[1], rm[2]), 1.1, recT.color, 1.5) : '');
    } else if (P.kind === 'PUNT' && x0 != null) { // punt: a high arc downfield, then the return (or a fair catch, a touchback)
      const pm = /punts (\d+) yards? to ([A-Z]{2,3}) (-?\d+)/.exec(t), land = pm ? side(pm[2], pm[3]) : x0 + dir * 42, recT = defT;
      const rm = /\.\s+[A-Z][a-z]?\.\s?[A-Za-z'.-]+ (?:to|pushed ob at|ran ob at) ([A-Z]{2,3}) (\d+) for (-?\d+) yards?/.exec(t.slice(pm ? pm.index + pm[0].length : 0));
      html = arc(x0, land, 70, 1.6, 'kick', `PUNT · ${pm ? pm[1] : '?'} yds${/touchback/i.test(t) ? ' · touchback' : /fair catch/i.test(t) ? ' · fair catch' : ''}`, offT && offT.color) + (rm ? streak(land, side(rm[1], rm[2]), 1.1, recT.color, 1.6) : '');
    } else if ((P.kind === 'FIELD GOAL' || P.kind === 'FG MISSED') && x0 != null) { // at the uprights
      const from = x0 - dir * 7, post = dir > 0 ? 110 : -10, good = P.kind === 'FIELD GOAL';
      html = arc(from, post, 58, 1.4, 'kick fg', `${P.fg || ''} yds`, offT && offT.color) + burst(post, good ? 'GOOD' : /blocked/i.test(t) ? 'BLOCKED' : 'NO GOOD', good ? 'gold big' : 'red big', 1.35)
        + `<i class="fy-upr ${dir > 0 ? 'h' : 'a'} ${good ? 'good' : 'miss'}"></i>`; // (the uprights light up, or shudder)
    } else if (P.kind === 'EXTRA POINT') {
      const post = dir > 0 ? 110 : -10, from = (dir > 0 ? 100 : 0) - dir * 15, good = !/no good|missed|blocked/i.test(t);
      html = arc(from, post, 40, 1.1, 'kick fg', '', offT && offT.color) + burst(post, good ? 'PAT GOOD' : 'PAT NO GOOD', good ? 'gold' : 'red', 1.05) + `<i class="fy-upr pat ${dir > 0 ? 'h' : 'a'} ${good ? 'good' : 'miss'}"></i>`;
    } else if (x0 != null && x1 != null && offT) {
      const big = P.yards != null && P.yards >= 20;
      let fxDelay = 0.8;
      if (P.kind === 'PASS' || (P.kind === 'TOUCHDOWN' && P.b)) {
        // a catch and run: the throw arcs to where it was caught, then the run streaks on from there. ESPN doesn't say
        // where the catch was, so it's read from the play: short ~5 yards downfield, deep at least 18, else ~8 --
        // never past where the play ended; a pass that lost yards is a short toss with no run
        const gain = (x1 - x0) * dir, deep = /\bdeep\b/i.test(t), air = gain <= 0 ? gain : Math.min(gain, deep ? Math.max(18, gain * 0.7) : /\bshort\b/i.test(t) ? 5 : 8);
        const cx = x0 + dir * (Math.abs(air) < 1 ? (gain <= 0 ? -1 : 1) : air), fly = deep ? 1.0 : 0.6, run = (gain - air);
        html = arc(x0, cx, deep ? 36 : 22, fly, 'pass', '', '#fff') + `<div class="fy-catch" style="left:${fvL(cx)};--dl:${fly}s"></div>`
          + (run >= 1 ? streak(cx, x1, Math.min(1.3, 0.35 + run * 0.035), offT.color, fly) : '');
        fxDelay = fly + (run >= 1 ? Math.min(1.3, 0.35 + run * 0.035) : 0);
      } else if (P.kind === 'INCOMPLETE') html = arc(x0, x0 + dir * (/deep/i.test(t) ? 22 : 9), 24, 0.8, 'pass inc', '', '#fff');
      else if (P.kind === 'SACK') html = burst(x1, `SACK ${P.yards != null ? '−' + Math.abs(P.yards) : ''}`, 'red ring');
      else if (/RUN|SCRAMBLE|TOUCHDOWN|KNEEL/.test(P.kind)) html = streak(x0, x1, 0.7, offT.color);
      if (big) html += burst(x1, `BIG PLAY +${P.yards}`, 'gold', fxDelay);
      if (firstDown && !big && P.kind !== 'TOUCHDOWN') html += burst(x1, 'FIRST DOWN', 'chain', fxDelay);
    }
    if (!P.noPlay) html += flag;
    // a replay review: a red flag where the play ended, with how it came out (a challenge's flag is the coach's)
    const rvX = x1 != null ? x1 : x0;
    if (rv && rvX != null) html += `<div class="fy-flag rev${rv.ok ? ' ok' : ''}" style="left:${fvL(rvX)}"><i></i><em>${rv.chal ? 'CHALLENGE · ' : 'REVIEW · '}${rv.st}</em></div>`;
    if (!html) return;
    // (the play's path stays on the field until the next play replaces it)
    lay.querySelectorAll('.fy-w').forEach((x) => x.remove());
    const w = document.createElement('div'); w.className = 'fy-w'; w.innerHTML = html; lay.appendChild(w);
    // (a drive-ending card -- FIELD GOAL, a pick -- waits until the kick or the play has been seen)
    fv.classList.add('fxhold'); clearTimeout(fv._fxh); fv._fxh = setTimeout(() => fv.classList.remove('fxhold'), 2600);
  }
  // Each team's real team-name end zone (from pictures of each stadium): the end zone ('turf' = unpainted grass), the
  // letters, their outline, the lettering style (serif / sans / cond / italic), a pattern, the word as painted, logos.
  // how wide each lettering runs, per letter (in em), to fit the word down the end zone
  // marks painted in some end zones that ESPN has no image for
  const EZ_SVG = {
    helmet: `<svg viewBox="0 0 40 32"><path d="M4 20C4 8 14 2 24 2c9 0 14 7 14 15v5H28l-2 5H12c-5 0-8-3-8-7z" fill="#c9cdd3" stroke="#0b2a66" stroke-width="1.6"/><path d="M17 8l1.6 3.4 3.7.4-2.8 2.5.8 3.7-3.3-1.9-3.3 1.9.8-3.7-2.8-2.5 3.7-.4z" fill="#0b2a66"/><path d="M28 17h10M28 21h9M31 15v9" stroke="#7d848c" stroke-width="1.6" fill="none"/></svg>`,
    hstar: `<svg viewBox="0 0 36 36"><path d="M6 6h7v24H6zM23 6h7v24h-7zM13 15h10v6H13z" fill="#c8102e" stroke="#fff" stroke-width="1.4"/><path d="M18 1l1.4 3 3.3.3-2.5 2.2.8 3.2L18 8l-3 1.7.8-3.2-2.5-2.2 3.3-.3z" fill="#fff"/></svg>`,
    ramhorn: `<svg viewBox="0 0 36 36"><path d="M9 31C2 22 5 7 17 5c10-1 16 6 13 14-2 6-10 7-12 2-2-4 2-7 5-5" fill="none" stroke="#ffd100" stroke-width="4.5" stroke-linecap="round"/><path d="M9 31C2 22 5 7 17 5" fill="none" stroke="#fff" stroke-width="1.2" opacity=".6"/></svg>`,
  };
  const TIGER = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 220' preserveAspectRatio='none'><rect width='100' height='220' fill='%23fb4f14'/><g fill='%23121212'><path d='M-5 18 C30 6 62 2 105 -14 L105 4 C70 16 40 24 -5 30 Z'/><path d='M-5 52 C22 44 55 30 105 22 L105 34 C60 40 30 54 -5 62 Z'/><path d='M8 92 C38 78 70 64 105 58 L105 72 C74 76 44 88 8 92 Z'/><path d='M-5 118 C28 108 60 96 105 92 L105 102 C64 108 32 122 -5 130 Z'/><path d='M-5 158 C34 146 66 132 105 128 L105 142 C70 146 38 156 -5 166 Z'/><path d='M20 190 C48 178 76 168 105 164 L105 176 C78 180 50 188 20 190 Z'/><path d='M-5 206 C30 198 62 190 105 188 L105 200 C66 202 32 210 -5 218 Z'/></g></svg>";
  const FONT_W = { slab: 0.86, roman: 0.86, black: 0.9, wide: 1.1, cond: 0.52, rslab: 0.66, russo: 0.82, kanit: 0.72, exo: 0.74, mont: 0.82, saira: 0.72, barlowi: 0.52 };
  const END_ZONES = {
    ARI: { bg: 'turf', fg: '#2b1a1f', st: '#97233f', font: 'black', img: true, imgBg: 'turf' },
    BAL: { bg: '#2f2564', fg: '#f4efe2', st: '#c9a227', font: 'roman', img: true, imgBg: '#322864' },
    BUF: { bg: '#c8243f', fg: '#ffffff', font: 'slab', marks: ['afc', 'nfl'], img: true, imgBg: '#c12b3d' },
    CAR: { bg: '#101810', fg: '#0085ca', font: 'barlowi', img: true, imgBg: '#131d0c' },
    CHI: { bg: '#24364a', fg: '#c83803', st: '#ffffff', font: 'slab', marks: ['nfl', 'nfc'], img: true, imgBg: '#293a47' },
    CIN: { pat: 'tiger', fg: '#111111', st: '#ffffff', font: 'slab', img: true, imgBg: '#1d2226' },
    CLE: { bg: 'turf', fg: '#ffffff', st: '#ff3c00', font: 'cond', img: true, imgBg: 'turf' },
    DAL: { bg: '#00297a', fg: '#b9bec4', st: '#ffffff', font: 'slab', marks: ['helmet', 'helmet'], img: true, imgBg: '#002776' },
    DEN: { bg: '#e8483a', fg: '#0b2a5b', st: '#ffffff', font: 'slab', img: true, imgBg: '#e64632' },
    DET: { bg: '#0076b6', fg: '#0076b6', st: '#ffffff', font: 'saira', img: true, imgBg: '#0069b9' },
    GB: { bg: 'turf', fg: '#ffcb05', st: '#9a7a10', font: 'rslab', img: true, imgBg: 'turf' },
    HOU: { bg: '#2e3038', fg: '#c8102e', st: '#ffffff', font: 'russo', marks: ['team', 'hstar'], img: true, imgBg: '#333337' },
    IND: { bg: '#003b8f', fg: '#ffffff', font: 'cond', marks: ['nfl', 'afc'], img: true, imgBg: '#033381' },
    JAX: { bg: 'turf', fg: '#ffffff', font: 'cond', sub: 'JACKSONVILLE', img: true, imgBg: 'turf' },
    KC: { bg: 'turf', fg: '#e31837', st: '#ffffff', font: 'kanit', img: true, imgBg: 'turf' },
    LAC: { bg: '#0080c6', fg: '#ffffff', font: 'exo', marks: ['team', 'team'], img: true, imgBg: '#0780c4' },
    LAR: { bg: '#003594', fg: '#ffd100', font: 'mont', marks: ['ramhorn', 'nfl'], img: true, imgBg: '#163d91' },
    LV: { bg: '#232323', fg: '#a5acaf', font: 'wide', img: true, imgBg: '#282828' },
    MIA: { bg: '#008e97', fg: '#ffffff', st: '#fc4c02', font: 'mont', word: 'Dolphins', marks: ['team', 'team'], img: true, imgBg: '#188e93' },
    MIN: { bg: '#4f2683', fg: '#ffffff', font: 'roman', img: true, imgBg: '#553278' },
    ATL: { bg: '#a20d2c', fg: '#ffffff', font: 'sans', img: true, imgBg: '#a20d2c' },
    NE: { bg: 'turf', fg: '#ffffff', font: 'sans', img: true, imgBg: 'turf' },
    NO: { bg: 'turf', fg: '#ffffff', font: 'sans', img: true, imgBg: 'turf' },
    NYG: { bg: '#0f4178', fg: '#ffffff', font: 'sans', img: true, imgBg: '#0f4178' },
    NYJ: { bg: '#1d5b40', fg: '#ffffff', font: 'sans', img: true, imgBg: '#1d5b40' },
    PHI: { bg: '#0d5551', fg: '#ffffff', font: 'sans', img: true, imgBg: '#0d5551' },
    PIT: { bg: '#0f0f0f', fg: '#ffffff', font: 'sans', img: true, imgBg: '#0f0f0f' },
    SF: { bg: 'turf', fg: '#ffffff', font: 'sans', img: true, imgBg: 'turf' },
    SEA: { bg: '#0f284b', fg: '#ffffff', font: 'sans', img: true, imgBg: '#0f284b' },
    TB: { bg: 'turf', fg: '#ffffff', font: 'sans', img: true, imgBg: 'turf' },
    TEN: { bg: '#4794cc', fg: '#ffffff', font: 'sans', img: true, imgBg: '#4794cc' },
    WSH: { bg: 'turf', fg: '#ffffff', font: 'sans', img: true, imgBg: 'turf' },
  };
  function fieldHTML(g) {
    const H = g.home, A = g.away, nums = [10, 20, 30, 40, 50, 40, 30, 20, 10];
    return `<div class="fv" style="--hc:${esc(H.color)};--ac:${esc(A.color)}">
      <div class="fv-sb">${[['a', A], ['h', H]].map(([k, T2]) => `<div class="fv-sbt ${k}" style="--c:${esc(T2.color)}"><img src="${esc(T2.logo || '')}" alt=""><b>${esc(T2.abbr)}</b><span class="fv-sc"></span><span class="fv-to"><i></i><i></i><i></i></span></div>`).join('<div class="fv-sbm"><em class="fv-q"></em><div class="fv-wp"><i></i></div><small class="fv-wpt"></small></div>')}</div>
      <div class="fv-top"><img class="fv-logo" alt=""><b class="fv-ball"></b><span class="fv-dd"></span><span class="fv-spot"></span><i class="fv-rz">RED ZONE</i><em class="fv-clock"></em></div>
      <div class="fv-stage"><div class="fv-turf">
          ${(() => { // each team's end zone in its own look -- its real one where we have it (END_ZONES, from pictures of
            // each stadium's team-name end zone), else solid team color with the name outlined in its second color
            const lum = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return 0.5; const n = parseInt(m[1], 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
            const ez = (T2, cls) => {
              const z = END_ZONES[proKey(T2.abbr)], alt = T2.alt && Math.abs(lum(T2.alt) - lum(T2.color)) > 0.18 ? T2.alt : lum(T2.color) > 0.6 ? '#111111' : '#ffffff';
              // the real end zone, cut from a picture of the stadium (docs/endzones), scaled to fit with its own color
              // filling the edges; the drawn version below for teams without one
              if (z && z.img) return `<div class="fv-ez ${cls} pic${z.imgFit === 'fill' ? ' fill' : ''}" style="--ezbg:${z.imgBg === 'turf' ? 'transparent' : z.imgBg}"><img class="fv-ezimg" src="endzones/${esc(proKey(T2.abbr))}.png" alt="${esc(T2.name || T2.abbr)}"></div>`;
              const w = z && z.word || String(T2.name || T2.abbr || '').toUpperCase();
              // the marks at each end, as painted: the team logo, the NFL shield, the conference logo
              const mark = (k, pos) => { const h = k === 'team' ? (T2.logo ? `<img src="${esc(T2.logo)}" alt="">` : '') : k === 'nfl' ? '<img src="https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png" alt="">'
                : k === 'afc' ? '<i class="fv-conf afc">A</i>' : k === 'nfc' ? '<i class="fv-conf nfc">N</i>' : EZ_SVG[k] || ''; return h ? `<b class="fv-ezm ${pos}">${h}</b>` : ''; };
              const mk = z ? z.marks || [] : ['team', 'team'], top = mark(mk[0], 'top'), bot = mark(mk[1], 'bot');
              const bg = !z ? T2.color : z.bg === 'turf' ? 'transparent' : z.bg, sty = z ? `--ezbg:${z.pat === 'tiger' ? `url(&quot;data:image/svg+xml,${TIGER}&quot;) center / 100% 100% no-repeat` : bg};--ezfg:${z.fg};--ezst:${z.st || 'transparent'};--ezsw:${z.st ? (/^(slab|roman|black|rslab)$/.test(z.font) ? '0.8px' : '1.3px') : '0'}` : `--ezbg:${T2.color};--ezfg:#fff;--ezst:${alt};--ezsw:1.2px`;
              return `<div class="fv-ez ${cls} ${z ? 'real f-' + (z.font || 'sans') : ''} ${z && z.bg === 'turf' ? 'turf' : ''}" style="--ez:${esc(T2.color)};--ez2:${esc(alt)};${sty}">${top}<em class="fv-ezw"><span style="font-size:${Math.max(T2.fit ? 6 : 10, Math.min(22, (mk.length ? 100 : 124) / (Math.max(3, w.length) * (FONT_W[z ? z.font : ''] || 0.62))))}px">${esc(w)}</span>${z && z.sub ? `<span class="sub">${esc(z.sub)}</span>` : ''}</em>${bot}</div>`; };
            return ez(A, 'a') + ez(H, 'h') + (g.crest || H.logo ? `<img class="fv-mid" src="${esc(g.crest || H.logo)}" alt="">` : ''); // (and the home team's logo at midfield: whose stadium it is)
          })()}
          ${[10, 20, 30, 40, 50, 40, 30, 20, 10].map((n, i) => `<i class="fv-fnum near" style="left:${fvL((i + 1) * 10)}">${n}</i><i class="fv-fnum far" style="left:${fvL((i + 1) * 10)}">${n}</i>`).join('')}
          <div class="fv-play"><div class="fv-dvs"></div><div class="fv-evt"></div><div class="fv-hash"></div><div class="fv-red"></div><div class="fv-drive"><i></i></div><div class="fv-fd"></div><div class="fv-los"></div><div class="fv-lgs"></div>${GOALPOST("a")}${GOALPOST("h")}<div class="fv-fly"></div>
            <div class="fv-pin"><span class="fv-ring"></span><span class="fv-head"><img alt=""></span><span class="fv-pop"></span></div></div>
          </div>
        <div class="fv-wx"></div>
        <div class="fv-ht"></div>
        <div class="fv-td"><b>TOUCHDOWN</b><span class="fv-td-who"></span><i>POINTS PENDING</i></div></div>
      <div class="fv-nums">${nums.map((n, i) => `<span style="left:${fvL((i + 1) * 10)}">${n}</span>`).join('')}</div>
      <div class="fv-who"></div><div class="fv-pts"></div></div>`;
  }
  function fieldCard(drives, tds = []) {
    const pk = pickField(drives, tds), body = $('otherBody'); if (!pk) return;
    const { g, d, td, half, fg } = pk, s2 = g.situation || {}, off = d ? d.off : td ? td.team : fg ? fg.team : g.home;
    // (a scoreboard refresh brings a fresh game without the drive feed: put the last one back until the next arrives)
    if (g.situation && !g.situation.detail && lastDet.has(String(g.id))) g.situation.detail = lastDet.get(String(g.id));
    let fv = body.querySelector('.fv');
    if (!fv || fv.dataset.g !== String(g.id)) { body.innerHTML = fieldHTML(g); fv = body.querySelector('.fv'); fv.dataset.g = String(g.id);
      fv.addEventListener('error', (e) => { if (e.target && e.target.tagName === 'IMG') e.target.setAttribute('data-bad', ''); }, true); /* (no broken-image boxes) */ fv.dataset.play = s2.playId || ''; fv.dataset.fxp = s2.playId || ''; requestAnimationFrame(() => fv.classList.add('in'));
      // one-shot animations play once: when one ends it's switched off, so hiding and showing the card
      // (a full-screen segment, a bumper) doesn't replay the pop, the logos or the touchdown sweep
      fv.addEventListener('animationend', (e) => { if (e.animationName === 'fvPop') e.target.classList.remove('go');  else if (e.animationName === 'fvTd') fv.classList.add('tdseen'); }); }
    const setHTML = (el, h) => { if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } }; // (rewritten only when it changes: no logo reloads)
    const more = drives.filter((x) => x.g.id !== g.id).length;
    const bn = bowlOwnerName(cur, g); fv.classList.toggle('bowl', !!bn);
    $('otherTitle').innerHTML = `${bn ? esc(bn) : 'On the field'} <small>${esc(g.away.abbr)} at ${esc(g.home.abbr)}${more ? ` · ${more} more live` : ''}</small>`;
    const q = (c) => fv.querySelector(c);
    // the header: who has it, down & distance, the spot, the clock
    const setImg = (el, src) => { if (el.getAttribute('src') !== (src || '')) { el.removeAttribute('data-bad'); el.src = src || ''; } };
    setImg(q('.fv-logo'), off.logo); q('.fv-logo').style.visibility = off.logo ? '' : 'hidden';
    q('.fv-ball').textContent = d ? `${off.abbr} ball` : `${off.abbr}`; q('.fv-dd').textContent = d && d.dd ? d.dd : '';
    q('.fv-spot').textContent = d && d.spot ? `Ball on ${d.spot}` : ''; q('.fv-clock').textContent = g.detail || '';
    // the score bar: both teams, their scores and timeouts left, the quarter and clock, and ESPN's win probability
    for (const [k, T2, to] of [['a', g.away, s2.ato], ['h', g.home, s2.hto]]) { const el = q('.fv-sbt.' + k); el.querySelector('.fv-sc').textContent = String(T2.score);
      el.classList.toggle('pos', !!(d && proKey(off.abbr) === proKey(T2.abbr))); el.querySelectorAll('.fv-to i').forEach((x, i) => x.classList.toggle('on', to != null && i < to)); el.querySelector('.fv-to').style.visibility = to == null ? 'hidden' : ''; }
    q('.fv-q').textContent = g.detail || ''; q('.fv-clock').textContent = '';
    // overtime: the clock goes gold, and the first time we see each overtime period an OVERTIME banner sweeps the field
    fv.classList.toggle('ot', (g.period || 0) >= 5);
    if (g.state === 'in' && (g.period || 0) >= 5 && !otSeen.has(g.id + '|' + g.period)) { otSeen.add(g.id + '|' + g.period);
      const o = document.createElement('div'); o.innerHTML = `<div class="fy-burst gold big" style="left:50%;--dl:.3s"><b>${g.period === 5 ? 'OVERTIME' : (g.period - 4) + 'OT'}</b></div>`; q('.fv-fly').appendChild(o); setTimeout(() => o.remove(), 3500); }
    const hw = s2.homeWp != null ? Math.round(s2.homeWp * (s2.homeWp <= 1 ? 100 : 1)) : null; fv.classList.toggle('nowp', hw == null);
    if (hw != null) { q('.fv-wp i').style.width = (100 - hw) + '%'; const lead = hw >= 50 ? g.home : g.away; q('.fv-wpt').textContent = `${lead.abbr} ${Math.max(hw, 100 - hw)}% to win`; }
    fv.classList.toggle('rz', !!(d && d.red)); fv.style.setProperty('--oc', off.color || '#e11d2e');
    // (text in the team's color only when it reads on the card: the Steelers' black didn't)
    const lum = (hex) => { const m2 = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m2) return 0.5; const n = parseInt(m2[1], 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const dark = isDark(), L0 = lum(off.color); fv.style.setProperty('--ot', (dark ? L0 < 0.08 : L0 > 0.6) ? 'var(--fg)' : off.color || 'var(--fg)');
    const fxPrevX = fv.dataset.los !== undefined && fv.dataset.los !== '' ? Number(fv.dataset.los) : null, fxPrevOff = fv.dataset.off, fxPrevDd = fv.dataset.dd || '';
    // the ball, the line of scrimmage, the first down, the drive so far, the red zone the offense is attacking
    if (d) {
      const x = fvX(d), dir = s2.poss === 'home' ? -1 : 1, seen = liveSeen.get(g.id);
      // where the drive started: its first snap in the drive feed (else the first spot we saw it at)
      const det0 = s2.detail, first = det0 && det0.plays && proKey(det0.team) === proKey(off.abbr) ? det0.plays.find((p) => p.y0 != null && !/kicks|kickoff|punts/i.test(p.text)) : null;
      // (remembered for the drive: the scoreboard refresh drops the drive feed, and the arrow must not jump with it)
      const dk = g.id + '|' + proKey(off.abbr), known = driveStart.get(dk);
      const start = first ? 100 - first.y0 : known != null ? known : seen && seen.startX != null ? seen.startX : x;
      if (first || known == null) driveStart.set(dk, start); for (const k of driveStart.keys()) if (k.startsWith(g.id + '|') && k !== dk) driveStart.delete(k);
      const goal = /goal/i.test(d.dd || ''), fd = !goal && s2.dist ? Math.max(0, Math.min(100, x + dir * s2.dist)) : null;
      fv.classList.remove('nod');
      const prevOff = fv.dataset.off, prevX = fv.dataset.los !== undefined && fv.dataset.los !== '' ? Number(fv.dataset.los) : null;
      // the scoreboard has the new play before the drive feed does: draw it now, from the last spot to this one
      if (s2.playId && fv.dataset.play !== s2.playId && prevOff === off.abbr && prevX != null && Math.abs(prevX - x) >= 0.5) {
        const lst = provPlays.get(String(g.id)) || []; if (!lst.some((p) => p.id === s2.playId)) lst.push({ id: String(s2.playId), text: s2.last || '', y0: 100 - prevX, y1: 100 - x, team: off.abbr, at: Date.now() });
        provPlays.set(String(g.id), lst.filter((p) => Date.now() - p.at < 180000).slice(-6)); }
      fv.dataset.off = off.abbr; fv.dataset.los = String(x); q('.fv-pin').style.left = fvL(x); q('.fv-los').style.left = fvL(x);
      setImg(q('.fv-head img'), off.logo); q('.fv-head').style.setProperty('--oc', off.color || '#e11d2e');
      q('.fv-fd').style.left = fd == null ? '-10%' : fvL(fd); q('.fv-fd').style.opacity = fd == null ? '0' : '1';
      const a = Math.min(start, x), b2 = Math.max(start, x), dr = q('.fv-drive');
      dr.style.left = fvL(a); dr.style.width = ((b2 - a) * 0.8333).toFixed(2) + '%'; dr.classList.toggle('back', dir < 0); dr.style.opacity = '1'; if (b2 - a < 3) { const m = dir < 0 ? x : x - 3; dr.style.left = fvL(Math.max(0, m)); dr.style.width = (3 * 0.8333).toFixed(2) + '%'; } /* (always there: a stub on the first snap) */
      const red = q('.fv-red'); red.style.left = dir < 0 ? fvL(0) : fvL(80); red.style.width = (20 * 0.8333).toFixed(2) + '%';
      // each new play: its yards pop off the ball
      if (s2.playId && fv.dataset.play !== s2.playId) { fv.dataset.play = s2.playId;
        if (s2.gain != null && s2.lastTeam === s2.poss && !/timeout|end of|penalty/i.test(s2.last || '')) { const pop = q('.fv-pop'); pop.textContent = (s2.gain > 0 ? '+' : s2.gain < 0 ? '−' : '') + Math.abs(s2.gain); pop.classList.toggle('neg', s2.gain < 0); pop.classList.remove('go'); void pop.offsetWidth; pop.classList.add('go'); }
      }
    } else fv.classList.add('nod');
    // a touchdown: the banner sweeps across (then stays as a smaller tag until the points come through)
    const sc = td || fg; // (a field goal gets the same banner, gold, without the points-pending tag)
    fv.classList.toggle('td', !!sc); fv.classList.toggle('fg', !!fg && !td); fv.classList.toggle('tdbig', !!(sc && Date.now() - sc.at < (td ? 25000 : FG_HOLD)));
    if (!sc || fv.dataset.td !== String(sc.at)) { fv.dataset.td = sc ? String(sc.at) : ''; fv.classList.remove('tdseen'); }
    if (q('.fv-td b').textContent !== (fg && !td ? 'FIELD GOAL' : 'TOUCHDOWN')) q('.fv-td b').textContent = fg && !td ? 'FIELD GOAL' : 'TOUCHDOWN';
    if (fg && !td) { fv.style.setProperty('--tc', fg.team.color || '#b8860b'); fv.classList.toggle('tdh', proKey(fg.team.abbr) === proKey(g.home.abbr));
      const fw = `${fg.team.abbr}${fg.kicker ? ' · ' + fg.kicker : ''}${fg.yds ? ' · ' + fg.yds + ' yds' : ''}${fg.who.length ? ' → ' + listTxt(whoTeams(fg.who), 2) : ''}`; if (q('.fv-td-who').textContent !== fw) q('.fv-td-who').textContent = fw;
      if (s2.playId) fv.dataset.fxp = s2.playId; /* (the feed's own play for it -- or the kickoff after -- isn't acted out over the kick) */ if (fv.dataset.fgx !== String(fg.at)) { fv.dataset.fgx = String(fg.at); try { playFx(fv, g, { last: fg.text, playId: 'fg' + fg.at }, fg.x0, null, fg.team.abbr, false); } catch (e) { /* (a kick we can't draw isn't drawn) */ } } }
    if (td) { fv.style.setProperty('--tc', td.team.color || '#e11d2e'); fv.classList.toggle('tdh', proKey(td.team.abbr) === proKey(g.home.abbr));
      const tw = `${td.team.abbr}${td.named ? ' · ' + listTxt([...new Set(td.who.map((w) => w.p.n))], 2) : ''} → ${listTxt(whoTeams(td.who), 2)}`; if (q('.fv-td-who').textContent !== tw) q('.fv-td-who').textContent = tw; }
    // each new play, acted out on the field: the ball's flight, the punt, the kick at the uprights, the big play
    if (s2.playId && fv.dataset.fxp !== s2.playId) { fv.dataset.fxp = s2.playId;
      try { playFx(fv, g, s2, fxPrevX, d ? fvX(d) : null, fxPrevOff || (d && d.off.abbr), d && fxPrevOff === d.off.abbr && /^1st/i.test(d.dd || '') && fxPrevDd && !/^1st/i.test(fxPrevDd)); } catch (e) { /* (a play we can't draw just isn't drawn) */ } }
    fv.dataset.dd = d ? d.dd || '' : '';
    // between drives (no ball in the feed): say what's next instead of naming a team with the ball
    if (!d && !td && !half) { const lk = readPlay(s2.last || '').kind; q('.fv-logo').style.visibility = 'hidden'; q('.fv-dd').textContent = ''; q('.fv-spot').textContent = `${g.away.abbr} ${g.away.score} · ${g.home.score} ${g.home.abbr}`;
      q('.fv-ball').textContent = fg ? 'Kickoff next' : /INTERCEPTED|FUMBLE|FG MISSED/.test(lk) || /turnover on downs/i.test(s2.last || '') ? 'Turnover' : /FIELD GOAL|EXTRA POINT|TOUCHDOWN|TWO-POINT/.test(lk) ? 'Kickoff next' : lk === 'PUNT' ? 'Punt return' : lk === 'SAFETY' ? 'Free kick next' : 'Between plays'; }
    // halftime: the score in the middle of the field, and who of ours is in this game for the second half
    // an interception: the throw, the pick, the return -- and what it cost (and paid) our fantasy teams
    const intP = !d && !td && !half ? driveEnd(g, s2.last, fv.dataset.off, fv.dataset.los) : null;
    fv.classList.toggle('intc', !!(intP && intP.banner));
    setHTML(q('.fv-evt'), intP ? intP.field : '');
    if (intP && intP.banner) setHTML(q('.fv-ht'), intP.banner);
    fv.classList.toggle('half', !!half);
    if (half) {
      const fin = half === 'final'; driveSegs(fv, g, null); // (no drive now: its strips and logos go)
      q('.fv-logo').style.visibility = 'hidden'; q('.fv-ball').textContent = fin ? ((g.period || 0) >= 5 ? 'Final in overtime' : 'Final') : 'Second half up next'; q('.fv-dd').textContent = ''; q('.fv-spot').textContent = '';
      const bwm = fin && bowlOn() && DeskBowl.ready ? DeskBowl.nightOf(cur, g) : null, bwt = bwm && (bwm.b.pts > bwm.a.pts ? bwm.b : bwm.a);
      setHTML(q('.fv-ht'), (bwt && bwt.pts > 0 ? `<em class="fv-bw" style="--c:${esc(T(cur, bwt.tid).color)}">${esc(T(cur, bwt.tid).name)} got ${fmt(bwt.pts)} from this one</em>` : '') + `<b>${fin ? ((g.period || 0) >= 5 ? 'FINAL / OT' : 'FINAL') : 'HALFTIME'}</b><span><img src="${esc(g.away.logo || '')}" alt="">${esc(g.away.abbr)} ${g.away.score}<i>·</i>${g.home.score} ${esc(g.home.abbr)}<img src="${esc(g.home.logo || '')}" alt=""></span>`);
      const dl = (fv._drives || []), tally = (ab) => { const r = dl.filter((x) => proKey(x.abbr) === proKey(ab)), c = (re) => r.filter((x) => re.test(x.res)).length, td = c(/touchdown/i), fg = c(/^field goal$|^fg$/i);
        return `<b class="fv-pw">${esc(ab)}</b><em>${r.length} drives${td ? ` · ${td} TD` : ''}${fg ? ` · ${fg} FG` : ''}</em>`; };
      setHTML(q('.fv-who'), `<span class="fv-kind">${fin ? 'GAME' : '1ST HALF'}</span>${dl.length ? tally(g.away.abbr) + tally(g.home.abbr) : ''}`);
      // who scored for us in this game: points so far, per fantasy team (straight from the lineups: finished players count too)
      const tms = [proKey(g.away.abbr), proKey(g.home.abbr)], rows = new Map();
      for (const L of leagues) for (const m of L.matchups) for (const id of [m.home, m.away]) for (const p of L.lineups.get(id) || []) {
        if (p.bench || !tms.includes(proKey(p.tm))) continue; const k = L.id + '|' + id; if (!rows.has(k)) rows.set(k, { t: T(L, id), L, pts: 0, who: [] });
        const r = rows.get(k), v = Number(p.pts) || 0; r.pts += v; r.who.push([v, p.pos === 'D/ST' ? `${String(p.tm).toUpperCase()} D/ST` : lastName(p.n)]); }
      const hr = [...rows.values()].sort((a, b) => b.pts - a.pts);
      setHTML(q('.fv-pts'), hr.length ? `<span class="fv-kind">FANTASY</span>${ptsPills(hr.map((r) => ({ t: r.t, L: r.L, who: r.who.sort((a, b) => b[0] - a[0])[0][1], pts: r.pts })), 3)}` : '');
    }
    // the last play, read from its text: what it was, who was in it, the yards -- and which fantasy teams it touched
    else {
      setHTML(q('.fv-who'), playLine(g, d));
      // and the point: which fantasy teams this drive is scoring for, and by whom (also painted on the drive arrow)
      driveSegs(fv, g, d);
      const dp = drivePoints(g, d);
      setHTML(q('.fv-pts'), d ? `<span class="fv-kind k-drive">THIS DRIVE</span>${dp.length ? ptsPills(dp.map((r) => ({ t: r.t, L: r.L, who: [...r.who].join(', '), pts: r.pts, pend: r.pend })), 3) : '<em class="fv-none">no fantasy points for our teams yet</em>'}` : intP ? intP.pts : '');
    }
    // the game's drives so far, drawn on the field: a bar from where each started to where it ended, in the team's
    // color, with its logo and how it ended at the far end (the latest at the bottom, older ones fading up the field)
    if (D.driveDetail) D.driveDetail(g.id, false, 5000).then((v) => { if (!fv.isConnected || fv.dataset.g !== String(g.id) || !v || !v.drives) return; const first = !fv._drives; fv._drives = v.drives;
      lastDet.set(String(g.id), v);
      if (v.plays && g.situation && (!g.situation.detail || g.situation.detail !== v)) { const had = g.situation.detail; g.situation.detail = v; if (!half) driveSegs(fv, g, d); if (!half && d && (!had || had.playId !== v.playId)) { const dp = drivePoints(g, d); setHTML(q('.fv-pts'), `<span class="fv-kind k-drive">THIS DRIVE</span>${dp.length ? ptsPills(dp.map((r) => ({ t: r.t, L: r.L, who: [...r.who].join(', '), pts: r.pts, pend: r.pend })), 3) : '<em class="fv-none">no fantasy points for our teams yet</em>'}`); } } if (half && first) fieldCard(drives, tds); /* (once, for the halftime tally: not again, or it would loop) */ }).catch(() => {});
    // the game's weather, falling on the field
    fv.classList.toggle('snow', wxKind(g.weather) === 'snow'); // (a snow game: the field under snow, lines and numbers cleared)
    if (window.DeskFx && DeskFx.weather) DeskFx.weather(wxKind(g.weather), q('.fv-wx'));
  }
  // Between games: the next game with our players, kicking off within the hour (none live meanwhile)
  function nextUpGame() {
    const ours = ourPlayers(), n = (g) => (ours.get(proKey(g.home.abbr)) || []).length + (ours.get(proKey(g.away.abbr)) || []).length, now = Date.now();
    return D.nfl.games.filter((g) => g.state === 'pre' && g.date && g.date - now < CREW_FIELD_MS && g.date - now > -1800000 && n(g) > 0).sort((a, b) => a.date - b.date || n(b) - n(a))[0] || null;
  }
  // ...and its field before kickoff: the grounds crew at work. The end zones are painted in as kickoff nears (empty
  // an hour out, done at kickoff), a painter rolling at the edge of the paint; a mower crossing the field, a worker
  // walking a measuring wheel, cones and a wet-paint sign by each end zone
  const WORKER = (tool) => `<svg viewBox="0 0 20 26"><rect class="lg1" x="6" y="16" width="2.8" height="9" rx="1.2" fill="#2b3a55"/><rect class="lg2" x="10" y="16" width="2.8" height="9" rx="1.2" fill="#2b3a55"/>
    <rect x="5" y="8.5" width="9" height="8.5" rx="2.2" fill="#ff7a00"/><rect x="5" y="12" width="9" height="1.4" fill="#e8f0ff"/><circle cx="9.5" cy="5.6" r="3" fill="#d9a87e"/>
    <path d="M5.8 5.2 Q9.5 0.2 13.2 5.2 Z" fill="#ffd400"/><rect x="5.2" y="4.6" width="8.6" height="1.2" rx=".6" fill="#ffd400"/>${tool}</svg>`;
  const ROLLER = '<path d="M13 12 L18 22" stroke="#9aa4b2" stroke-width="1.1"/><rect x="15" y="21.4" width="5" height="2.6" rx="1.1" fill="#fff"/>';
  const MWHEEL = '<path d="M13 12 L17.5 22" stroke="#9aa4b2" stroke-width="1"/><circle class="whl" cx="17.5" cy="23" r="2.6" fill="none" stroke="#ffd400" stroke-width="1.2" stroke-dasharray="2 1.2"/>';
  // a general hand: carries crates and paint cans, rakes behind the mower, sweeps, sets cones, rolls the logo (class t-* picks the tool)
  const HAND = WORKER('<g class="t-carry"><rect x="3.6" y="10" width="12.2" height="8.6" rx=".6" fill="#c8935a" stroke="#6e4f27" stroke-width=".8"/><path d="M3.6 14.3h12.2M9.7 10v8.6" stroke="#6e4f27" stroke-width=".6"/></g>'
    + '<g class="t-rake"><path d="M13 12 L18 23" stroke="#8a6a3a" stroke-width="1"/><path d="M15.5 23h5M16.3 23v1.4M18 23v1.4M19.7 23v1.4" stroke="#666" stroke-width=".9"/></g>'
    + '<g class="t-broom"><path d="M13 12 L17 22" stroke="#8a6a3a" stroke-width="1"/><path d="M14.8 21.6l4.4-1.2 1.2 3.4-4.4 1.2z" fill="#d8b45a"/></g>'
    + '<g class="t-cone"><path d="M15 15 L17.5 22 H12.5 Z" fill="#ff6a00"/><rect x="13.6" y="18" width="2.8" height="1" fill="#fff"/></g>'
    + '<g class="t-roll"><path d="M13 12 L18 22" stroke="#9aa4b2" stroke-width="1.1"/><rect x="15" y="21.4" width="5" height="2.6" rx="1.1" fill="#fff"/></g>'
    + '<g class="t-can"><rect x="5.6" y="12.5" width="5" height="6" rx=".8" fill="#e8f0ff" stroke="#9aa4b2" stroke-width=".5"/><path d="M6.2 12.5 Q8.1 10.4 10 12.5" fill="none" stroke="#555" stroke-width=".5"/></g>');
  const MOWER = `<svg viewBox="0 0 32 24"><rect x="3" y="13" width="22" height="6" rx="2.5" fill="#d63a3a"/><rect x="18" y="9" width="8" height="5" rx="1.5" fill="#d63a3a"/><rect x="5" y="10" width="5" height="4" rx="1" fill="#333"/>
    <circle cx="7" cy="20" r="3.2" fill="#222"/><circle cx="22" cy="20.5" r="2.6" fill="#222"/><circle cx="7" cy="20" r="1.2" fill="#ffd400"/><circle cx="22" cy="20.5" r="1" fill="#ffd400"/>
    <rect x="10" y="5.5" width="6" height="7" rx="1.8" fill="#ff7a00"/><circle cx="13" cy="3.4" r="2.4" fill="#d9a87e"/><path d="M10.2 3 Q13 -1 15.8 3 Z" fill="#ffd400"/><path d="M15 8 L20 10" stroke="#555" stroke-width="1.2"/>
    <g fill="#9be37a" opacity=".85"><circle cx="1" cy="17" r="1"/><circle cx="-1.5" cy="15" r=".8"/><circle cx="-3" cy="18" r=".7"/></g></svg>`;
  const CONE = '<svg viewBox="0 0 8 10"><path d="M4 0 L7 9 H1 Z" fill="#ff6a00"/><rect x="2.2" y="4" width="3.6" height="1.4" fill="#fff"/><rect x="0" y="9" width="8" height="1" rx=".5" fill="#ff6a00"/></svg>';
  const SIGN = '<svg viewBox="0 0 24 18"><path d="M5 9 L3 18 M19 9 L21 18" stroke="#c9a46a" stroke-width="1.2"/><rect x="0.5" y="0.5" width="23" height="10" rx="1.5" fill="#ffd400" stroke="#111" stroke-width=".8"/><text x="12" y="7.6" text-anchor="middle" font-size="5.6" font-weight="800" font-family="Barlow Condensed, sans-serif" fill="#111">WET PAINT</text></svg>';
  const CREW_STAGES = [{ k: 'unload', to: 75, label: 'Unloading the truck' }, { k: 'mow', to: 60, label: 'Mowing' }, { k: 'lines', to: 35, label: 'Lines and numbers' },
    { k: 'ez', to: 10, label: 'Painting end zones' }, { k: 'final', to: -1, label: 'Logo, pylons, goalposts' }];
  const STRIPER = '<svg viewBox="0 0 30 24"><rect x="2" y="10" width="16" height="8" rx="2" fill="#f4f6fb" stroke="#1b2433" stroke-width=".8"/><circle cx="6" cy="19.5" r="2.4" fill="#222"/><circle cx="15" cy="19.5" r="2.4" fill="#222"/><path d="M18 12l8-6" stroke="#555" stroke-width="1.4"/><rect x="5" y="4" width="7" height="7" rx="1.6" fill="#ff7a00"/><circle cx="8.5" cy="2.6" r="2.2" fill="#d9a87e"/><path d="M6.3 2.4Q8.5-.8 10.7 2.4Z" fill="#ffd400"/><path d="M4 21h10" stroke="#fff" stroke-width="1.6"/></svg>';
  const PYLON = '<svg viewBox="0 0 8 12"><rect x="1" y="0" width="6" height="12" rx="1" fill="#ff6a00"/><rect x="1" y="4" width="6" height="1.4" fill="#fff"/></svg>';
  // a goalpost as the sideline camera sees it: the padded base outside the end line, the gooseneck curving up into
  // the crossbar, which runs away across the field -- so the far upright stands higher and further in than the near
  // one (drawn for the home end; the away end is its mirror image)
  const GOALPOST = (k) => `<div class="fv-gp ${k}"><b><svg viewBox="0 0 17 58"><g stroke="#ffd400" stroke-width="2.3" stroke-linecap="round" fill="none">
    <path d="M2.6 1.5 V31.2"/><path d="M2.6 31.2 L8.8 48.6"/><path d="M5.9 40.2 Q6.6 46.4 11.3 48.4 Q13.3 49.2 13.3 50.6"/><path d="M8.8 10.6 V48.6"/></g>
    <rect x="11" y="49.4" width="4.6" height="8.4" rx="1.3" fill="#6b7280"/><rect x="11" y="49.4" width="1.4" height="8.4" rx=".7" fill="#8b93a1"/></svg></b></div>`;
  const CREW_FIELD_MS = 90 * 60000; // (the crew's field shows 90 minutes out: 30 of prep, an hour of work)
  const TRUCK = '<svg viewBox="0 0 40 20"><rect x="1" y="3" width="24" height="12" rx="1.5" fill="#f4f6fb"/><rect x="1" y="3" width="24" height="3" fill="#ff7a00"/><path d="M25 7h8l5 5v3H25z" fill="#d63a3a"/><rect x="28" y="8" width="5" height="3.4" rx=".6" fill="#9fd3ff"/><circle cx="8" cy="16" r="2.8" fill="#222"/><circle cx="31" cy="16" r="2.8" fill="#222"/><text x="13" y="12.6" text-anchor="middle" font-size="4.6" font-weight="800" font-family="Barlow Condensed, sans-serif" fill="#1b2433">GROUNDS</text></svg>';
  const CRATE = '<svg viewBox="0 0 18 16"><g stroke="#6e4f27" stroke-width=".7"><rect x=".5" y="7.5" width="8.5" height="8" fill="#c8935a"/><rect x="9" y="7.5" width="8.5" height="8" fill="#b98a4e"/><rect x="4.6" y=".5" width="8.5" height="7" fill="#d29d63"/></g><path d="M.5 11.5h17M4.75 7.5v8M13.25 7.5v8M8.85 .5v7" stroke="#6e4f27" stroke-width=".45"/></svg>'; // (a little stack: three crates)
  // ---- the crew's flight: between game windows with real downtime, the grounds crew flies from their last
  // stadium (or home base in Branford, at the start of a week) to the next one with our players. Off 12 hours
  // before kickoff, landing 90 minutes before (then 30 minutes of prep, an hour of work). No flight when the
  // windows run back to back -- a 1 PM game and the 4:25s -- there's no downtime to fly in.
  const STADIUMS = { ARI: [33.528, -112.263, 'Glendale'], ATL: [33.755, -84.401, 'Atlanta'], BAL: [39.278, -76.623, 'Baltimore'], BUF: [42.774, -78.787, 'Orchard Park'],
    CAR: [35.226, -80.853, 'Charlotte'], CHI: [41.862, -87.617, 'Chicago'], CIN: [39.096, -84.516, 'Cincinnati'], CLE: [41.506, -81.7, 'Cleveland'], DAL: [32.747, -97.095, 'Arlington'],
    DEN: [39.744, -105.02, 'Denver'], DET: [42.34, -83.046, 'Detroit'], GB: [44.501, -88.062, 'Green Bay'], HOU: [29.685, -95.411, 'Houston'], IND: [39.76, -86.164, 'Indianapolis'],
    JAX: [30.324, -81.637, 'Jacksonville'], KC: [39.049, -94.484, 'Kansas City'], LV: [36.091, -115.183, 'Las Vegas'], LAC: [33.954, -118.339, 'Inglewood'], LAR: [33.954, -118.339, 'Inglewood'],
    MIA: [25.958, -80.239, 'Miami Gardens'], MIN: [44.974, -93.258, 'Minneapolis'], NE: [42.091, -71.264, 'Foxborough'], NO: [29.951, -90.081, 'New Orleans'], NYG: [40.814, -74.074, 'East Rutherford'],
    NYJ: [40.814, -74.074, 'East Rutherford'], PHI: [39.901, -75.168, 'Philadelphia'], PIT: [40.447, -80.016, 'Pittsburgh'], SF: [37.403, -121.97, 'Santa Clara'], SEA: [47.595, -122.332, 'Seattle'],
    TB: [27.976, -82.503, 'Tampa'], TEN: [36.166, -86.771, 'Nashville'], WSH: [38.908, -76.865, 'Landover'] };
  const CREW_HQ = [41.279, -72.815, 'Branford, CT'];
  // international games (ESPN marks them neutral-site, with the city and country): where the crew really flies
  const ABROAD = { london: [51.56, -0.17, 'London'], munich: [48.219, 11.625, 'Munich'], frankfurt: [50.069, 8.645, 'Frankfurt'], berlin: [52.515, 13.239, 'Berlin'],
    madrid: [40.453, -3.688, 'Madrid'], barcelona: [41.381, 2.123, 'Barcelona'], dublin: [53.335, -6.228, 'Dublin'], paris: [48.924, 2.36, 'Paris'], 'mexico city': [19.303, -99.15, 'Mexico City'],
    'sao paulo': [-23.545, -46.474, 'São Paulo'], 'rio de janeiro': [-22.912, -43.23, 'Rio de Janeiro'], melbourne: [-37.82, 144.983, 'Melbourne'], sydney: [-33.847, 151.063, 'Sydney'],
    toronto: [43.641, -79.389, 'Toronto'], tokyo: [35.705, 139.752, 'Tokyo'], rome: [41.934, 12.455, 'Rome'] };
  const venueOf = (g) => { const v = g.venue || {}, ab = v.country && !/^(usa|united states)$/i.test(v.country);
    if (!ab) return { spot: STADIUMS[proKey(g.home.abbr)], abroad: false };
    const k = String(v.city || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), hit = ABROAD[k];
    return { spot: hit ? [hit[0], hit[1], hit[2] + ', ' + v.country] : null, abroad: true, city: v.city, country: v.country }; };
  let US_MAP = null; const usMap = () => { if (US_MAP === null) { US_MAP = false; fetch('us-map.json').then((r) => r.json()).then((j) => { US_MAP = j; }).catch(() => { US_MAP = null; }); } return US_MAP || null; };
  // the same conic projection the map was drawn with (scripts: Albers, parallels 29.5/45.5, centered on the lower 48)
  function usXY(lat, lon) { const m = US_MAP && US_MAP.proj; if (!m) return [0, 0]; const R = Math.PI / 180, p1 = m.p1 * R, p2 = m.p2 * R, n = (Math.sin(p1) + Math.sin(p2)) / 2, C = Math.cos(p1) ** 2 + 2 * n * Math.sin(p1);
    const raw = (lo, la) => { const r = Math.sqrt(C - 2 * n * Math.sin(la * R)) / n, t = n * (lo + m.rot) * R; return [r * Math.sin(t), -r * Math.cos(t)]; };
    const [x, y] = raw(lon, lat), [xc, yc] = raw(m.center[0], m.center[1]); return [m.tx + m.scale * (x - xc), m.ty - m.scale * (y - yc)]; }
  // when each game we saw live went final (the feed has no end time; unseen ones are estimated at 3.4 hours)
  // (kept in this browser so a reload still knows; overtime adds a quarter hour to the estimate)
  const seenLive = new Set(), endSeen = new Map((() => { try { return Object.entries(JSON.parse(localStorage.getItem('deskGameEnds') || '{}')); } catch (e) { return []; } })());
  const crewEnd = (g) => endSeen.get(String(g.id)) || Math.min(Date.now(), g.date + (3.4 + (g.period > 4 ? 0.25 : 0)) * 3600000); // (a final game never ends in the future)
  function noteFinals() { const now = Date.now(); let ch = false;
    for (const g of D.nfl.games) { const id = String(g.id); if (g.state === 'in') seenLive.add(id); else if (g.state === 'post' && seenLive.has(id) && !endSeen.has(id)) { endSeen.set(id, now); ch = true; } }
    if (ch) try { for (const [k, t] of endSeen) if (now - t > 14 * 86400000) endSeen.delete(k); localStorage.setItem('deskGameEnds', JSON.stringify(Object.fromEntries(endSeen))); } catch (e) { /* (no storage: estimates it is) */ } }
  const crewCount = () => { const ours = ourPlayers(); return (g) => (ours.get(proKey(g.home.abbr)) || []).length + (ours.get(proKey(g.away.abbr)) || []).length; };
  // the crew's last job before this game: of the finished games with any of our starters in it, the one that ended
  // last (when several kick off together, the one that ran longest)
  function lastCrewGame(next) {
    return D.nfl.games.filter((g) => g.state === 'post' && g.date < next.date).filter((g) => {
      for (const L of leagues) for (const ps of L.lineups.values()) for (const p of ps) if (!p.bench && [proKey(g.home.abbr), proKey(g.away.abbr)].includes(proKey(p.tm))) return true; return false; }).sort((a, b) => crewEnd(b) - crewEnd(a) || b.date - a.date)[0] || null;
  }
  const CREW_PACK_MS = 10 * 60000; // (a quick pack-up after a game, then wheels up)
  function crewFlight() {
    const now = Date.now(), n = crewCount();
    if (D.nfl.games.some((g) => g.state === 'in' && n(g) > 0)) return null; // (they're working a game)
    const next = D.nfl.games.filter((g) => g.state === 'pre' && g.date > now && n(g) > 0).sort((a, b) => a.date - b.date || n(b) - n(a))[0]; if (!next) return null;
    const nv = venueOf(next), prev = lastCrewGame(next), land = next.date - CREW_FIELD_MS;
    // off 12 hours before kickoff (a day, overseas) -- or, after a game the same day, ten minutes after it ends
    const depart = Math.max(next.date - (nv.abroad ? 24 : 12) * 3600000, prev ? crewEnd(prev) + CREW_PACK_MS : 0);
    if (land - depart < 45 * 60000 || now >= land) return null; // (too short a hop to fly: they drive, and the field shows)
    if (now < depart && !(prev && now >= crewEnd(prev) && now < crewEnd(prev) + CREW_PACK_MS)) return null; // (the map shows them packing only in the few minutes after a game, not for days before a far-off one)
    const pv = prev ? venueOf(prev) : null, to = nv.spot, from = pv ? pv.spot : CREW_HQ; if (!to || !from) return null;
    if (from[0] === to[0] && from[1] === to[1]) return null; // (same stadium: they stay put)
    return { next, prev, from, to, abroad: nv.abroad, fromAbroad: !!(pv && pv.abroad), fromAbbr: prev ? (pv.abroad ? from[2].split(',')[0] : proKey(prev.home.abbr)) : 'HQ', toAbbr: nv.abroad ? to[2].split(',')[0] : proKey(next.home.abbr), depart, land, packing: now < depart, p: Math.max(0, (now - depart) / (land - depart)) };
  }
  // after a game ends with another of ours later the same day and no flight to make (same stadium, or too short a
  // hop): the crew is already at the next field, so that's what this card shows
  function crewStandby() {
    const now = Date.now(), n = crewCount();
    if (D.nfl.games.some((g) => g.state === 'in' && n(g) > 0)) return null;
    const next = D.nfl.games.filter((g) => g.state === 'pre' && g.date > now && g.date - now < 12 * 3600000 && n(g) > 0).sort((a, b) => a.date - b.date || n(b) - n(a))[0]; if (!next) return null;
    const prev = lastCrewGame(next); return prev && now - crewEnd(prev) < 14 * 3600000 ? next : null;
  }
  // the side card while they're in the air: the route map, small
  function flightCard(seg, f) {
    const t = DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(f.land));
    const up = DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(f.depart));
    $('otherTitle').innerHTML = f.packing ? `Grounds crew packing up <small>${esc(f.fromAbbr)} to ${esc(f.toAbbr)} · wheels up ${esc(up)}</small>`
      : `Crew in the air <small>${esc(f.fromAbbr === 'HQ' ? 'Branford' : f.fromAbbr)} to ${esc(f.toAbbr)} · lands ${esc(t)}</small>`;
    const body = $('otherBody'), h = seg.html.replace('class="cf"', 'class="cf mini"');
    if (body.dataset.h !== h) { body.dataset.h = h; body.innerHTML = h; }
  }
  // the crew's work follows the field's pattern: the mower runs up one 5-yard stripe and down the next, the striper
  // paints each yard line sideline to sideline, the painters roll the end zones in rows -- and the cut grass, the
  // lines and the paint appear exactly where they've been. Each is a CSS animation over its stage, started at the
  // right point for the clock, so it's smooth between refreshes and never drifts.
  const KF = {
    pt: (x, y) => `translate(calc(${x.toFixed(2)} * var(--cwW, 500px) / 100), calc(${y.toFixed(2)} * var(--cwH, 176px) / 100))`,
    path: (name, pts) => `@keyframes ${name} { ${pts.map(([p, x, y]) => `${p.toFixed(3)}% { transform: ${KF.pt(x, y)}; }`).join(' ')} }`,
    clip: (name, polys) => `@keyframes ${name} { ${polys.map(([p, poly]) => `${p.toFixed(3)}% { clip-path: polygon(${poly.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(', ')}); }`).join(' ')} }`,
    // (the trip workers are drawn flat on the turf, stretched to stand tall -- a moving sprite stood up in 3D was drawn cut in half)
    flatFace: (name, steps) => `@keyframes ${name} { ${steps.map(([p, f]) => `${p.toFixed(3)}% { transform: scaleY(1.27) scaleX(${f}); }`).join(' ')} }`,
    face: (name, steps) => `@keyframes ${name} { ${steps.map(([p, f]) => `${p.toFixed(3)}% { transform: rotateX(-38deg) scaleX(${f}); }`).join(' ')} }`, // (on the sprite's box: mirroring the drawing itself cut it in half in Chrome)
    // passes across bands [x0, x1] (or rows), alternating direction; each band's share revealed as the tool goes
    bands(n, lo, hi) { const out = []; for (let i = 0; i < n; i++) out.push({ i, a: lo + (hi - lo) * i / n, b: lo + (hi - lo) * (i + 1) / n, p0: i / n * 100, p1: (i + 1) / n * 100 - 0.02, fwd: i % 2 === 0 }); return out; },
    // a column sweep that keeps pace with the tool: it travels y0 -> y1 down the band (back up on the next), and a layer
    // spanning field y Y0..Y1 (the hash marks sit in the middle; the lines and the grass run sideline to sideline)
    // shows exactly as far as the tool has got
    sweep(name, bands, y0, y1, Y0 = 0, Y1 = 100) { const loc = (Y) => Math.max(0, Math.min(100, (Y - Y0) / (Y1 - Y0) * 100)), keys = [];
      for (const b of bands) { const [s, e] = b.fwd ? [y0, y1] : [y1, y0], ys = [s, Y0, Y1, e].filter((Y) => (Y - s) * (Y - e) <= 0).sort((u, v) => (u - s) / (e - s || 1) - (v - s) / (e - s || 1));
        for (const Y of ys) keys.push([b.p0 + (Y - s) / (e - s) * (b.p1 - b.p0), KF.colPoly(b.a, b.b, b.fwd, loc(Y))]); }
      keys.push([100, [[0, 0], [100, 0], [100, 100], [100, 100], [100, 100], [0, 100]]]); return KF.clip(name, keys); },
    // a column sweep (down then up): everything left of the band, plus the band from the top (or bottom) to y
    colPoly: (a, b, fwd, y) => fwd ? [[0, 0], [b, 0], [b, y], [a, y], [a, 100], [0, 100]] : [[0, 0], [a, 0], [a, y], [b, y], [b, 100], [0, 100]],
    // a row sweep (left to right, then back): everything above the row, plus the row from one side to x
    rowPoly: (a, b, fwd, x) => fwd ? [[0, 0], [100, 0], [100, a], [x, a], [x, b], [0, b]] : [[0, 0], [100, 0], [100, b], [x, b], [x, a], [0, a]],
  };
  function crewKeyframes(K, lw = 4.4, lh = 13) { // (lw, lh: the midfield logo's half-size, in % of the field)
    const css = [], M = KF.bands(24, 0, 100), Ln = Array.from({ length: 21 }, (_, j) => j * 5), R = KF.bands(8, 0, 100);
    // mowing: 24 stripes of 5 yards, end line to end line
    css.push(KF.path(K + 'M', M.flatMap((m) => [[m.p0, (m.a + m.b) / 2, m.fwd ? 7 : 97], [m.p1, (m.a + m.b) / 2, m.fwd ? 97 : 7]]).concat([[100, 97.9, 97]]))); // (7%, not 0: a sprite at the far edge stands up over it)
    css.push(KF.sweep(K + 'MC', M, 7, 97)); // (the cut grass ends right at the mower)
    // lines: the goal line and every 5-yard line, sideline to sideline (the fresh-paint layer spans goal line to goal line)
    const LP = Ln.map((x, j) => ({ x, p0: j / 21 * 100, p1: (j + 1) / 21 * 100 - 0.02, fwd: j % 2 === 0 }));
    css.push(KF.path(K + 'L', LP.flatMap((l) => [[l.p0, 8.333 + l.x * 0.8333, l.fwd ? 8 : 96], [l.p1, 8.333 + l.x * 0.8333, l.fwd ? 96 : 8]])));
    css.push(KF.path(K + 'W', LP.flatMap((l) => [[l.p0, 9.9 + l.x * 0.8333, l.fwd ? 14 : 92], [l.p1, 9.9 + l.x * 0.8333, l.fwd ? 97 : 9]])));
    const LB = LP.map((l) => ({ a: Math.max(0, l.x - 2.5), b: Math.min(100, l.x + 2.5), p0: l.p0, p1: l.p1, fwd: l.fwd }));
    css.push(KF.sweep(K + 'LC', LB, 8, 96)); css.push(KF.sweep(K + 'HC', LB, 8, 96, 38, 62)); // (each line, and its hash marks in the middle of the field, exactly as far as the cart has got)
    // end zones: eight rows each, the painters rolling across and back
    for (const [k, x0, x1] of [['A', 0.9, 7.4], ['H', 92.6, 99.1]]) css.push(KF.path(K + 'E' + k, R.flatMap((r) => [[r.p0, r.fwd ? x0 : x1, Math.max(8, (r.a + r.b) / 2)], [r.p1, r.fwd ? x1 : x0, Math.max(8, (r.a + r.b) / 2)]])));
    css.push(KF.face(K + 'EF', R.flatMap((r) => [[r.p0, r.fwd ? 1 : -1], [r.p1, r.fwd ? 1 : -1]])));
    css.push(KF.clip(K + 'EC', R.flatMap((r) => [[r.p0, KF.rowPoly(r.a, r.b, r.fwd, r.fwd ? 0 : 100)], [r.p1, KF.rowPoly(r.a, r.b, r.fwd, r.fwd ? 100 : 0)]]).concat([[100, [[0, 0], [100, 0], [100, 100], [0, 100], [0, 100], [0, 100]]]])));
    // the midfield logo: six rows inside the stencil, rolled back and forth, the paint following the roller
    const LGR = KF.bands(6, 0, 100);
    css.push(KF.path(K + 'LP', LGR.flatMap((r) => { const y = 50 - lh + (r.a + r.b) / 200 * 2 * lh; return [[r.p0, r.fwd ? 50 - lw : 50 + lw, y], [r.p1, r.fwd ? 50 + lw : 50 - lw, y]]; })));
    css.push(KF.face(K + 'LF', LGR.flatMap((r) => [[r.p0, r.fwd ? 1 : -1], [r.p1, r.fwd ? 1 : -1]])));
    css.push(KF.clip(K + 'LG', LGR.flatMap((r) => [[r.p0, KF.rowPoly(r.a, r.b, r.fwd, r.fwd ? 0 : 100)], [r.p1, KF.rowPoly(r.a, r.b, r.fwd, r.fwd ? 100 : 0)]]).concat([[100, [[0, 0], [100, 0], [100, 100], [0, 100], [0, 100], [0, 100]]]])));
    // the back-and-forth trips: out and back with a pause at each end, turning to face the way they walk
    for (const [id, x0, x1, y] of CREW_TRIPS) { css.push(KF.path(K + 'S' + id, [[0, x0, y], [45, x1, y], [50, x1, y], [95, x0, y], [100, x0, y]]));
      css.push(KF.flatFace(K + 'SF' + id, [[0, x1 < x0 ? -1 : 1], [47, x1 < x0 ? -1 : 1], [47.5, x1 < x0 ? 1 : -1], [97, x1 < x0 ? 1 : -1], [97.5, x1 < x0 ? -1 : 1], [100, x1 < x0 ? -1 : 1]])); }
    return css.join('\n');
  }
  // [id, from, to, y]: crates off the truck (unload), raking the sidelines (mow), sweeping and fetching paint (end zones)
  // (the carriers keep a lane of their own nearest the camera: a sprite passing another at the same depth got cut in half)
  const CREW_TRIPS = [['u1', 47, 30, 99], ['u2', 53, 70, 99.4], ['u3', 46, 14, 98.6], ['m2', 14, 86, 22], ['m3', 86, 14, 99.2], ['e1', 32, 68, 50], ['e2', 47, 13, 99], ['e3', 53, 87, 99.4]];
  // the gear and who handles it: [x, y where they stand, from, to (minutes before kickoff), who]. Each piece goes down
  // (or comes up) only once its worker has been at it a moment -- nothing just appears
  const GEAR = {
    cone: [ // (cones, in their order on the field: far left, near left, far right, near right)
      { set: [9.5, 11, 84, 82.5, 'pa'], pick: [9.5, 11, 3.0, 2.4, 'pa'] }, { set: [9.5, 91, 85.5, 84, 'pa'], pick: [9.5, 91, 3.6, 3.0, 'pa'] },
      { set: [90.5, 11, 84, 82.5, 'ph'], pick: [90.5, 11, 3.0, 2.4, 'ph'] }, { set: [90.5, 91, 85.5, 84, 'ph'], pick: [90.5, 91, 3.6, 3.0, 'ph'] }],
    sign: [{ set: [12.5, 55, 81.5, 80, 'wheel'], pick: [12.5, 55, 3.6, 2.9, 'wheel'] }, { set: [87.5, 55, 80, 78.5, 'wheel'], pick: [87.5, 55, 2.9, 2.2, 'wheel'] }],
    crate: [{ pick: [30, 97, 3.0, 2.4, 'k3'] }, { pick: [70, 97, 2.4, 1.8, 'k3'] }, { pick: [14, 97, 1.8, 1.2, 'k3'] }] };
  // (o: a field of our own -- { body, W: the whole job in minutes, lapse: true } -- the title game's, built in a time-lapse)
  function crewCard(g, o = {}) {
    const body = o.body || $('otherBody'), dwell = o.lapse ? 160 : 14000; let fv = body.querySelector('.fv');
    if (!fv || fv.dataset.g !== 'n' + g.id) { body.innerHTML = fieldHTML(g); fv = body.querySelector('.fv'); fv.dataset.g = 'n' + g.id; fv.classList.add('nextup', 'nod');
      fv.addEventListener('error', (e) => { if (e.target && e.target.tagName === 'IMG') e.target.setAttribute('data-bad', ''); }, true); requestAnimationFrame(() => fv.classList.add('in'));
      const cw = (cls, x, y, svg) => `<div class="cw ${cls}" style="${x != null ? `left:${x}%;` : ''}${y != null ? `top:${y}%` : ''}"><b>${svg}</b></div>`;
      fv.querySelector('.fv-turf').insertAdjacentHTML('afterbegin', '<div class="cw-mowed"></div>'); // (the mown stripes, revealed behind the mower)
      const mid = fv.querySelector('.fv-mid'), pl = fv.querySelector('.fv-play'), lw = mid && pl.offsetWidth ? 23 / pl.offsetWidth * 100 : 4.4, lh = mid && pl.offsetHeight ? 23 / pl.offsetHeight * 100 : 13;
      if (mid) { const c = mid.cloneNode(); c.classList.add('cw-logo'); mid.after(c); } // (the stencil stays faint underneath; this copy is the paint)
      fv.insertAdjacentHTML('afterbegin', `<style>${crewKeyframes('cw' + String(g.id).replace(/\W/g, ''), lw, lh)}</style>`); fv.dataset.lw = lw; fv.dataset.lh = lh;
      fv.querySelector('.fv-play').insertAdjacentHTML('afterbegin', `<div class="fv-crew"><div class="cw-fresh"></div><div class="cw-ghost a"></div><div class="cw-ghost h"></div>
        ${cw('paint pa', 42, 93, WORKER(ROLLER))}${cw('paint ph', 58, 93, WORKER(ROLLER))}${cw('mow', 40, 92, MOWER)}${cw('wheel', 60, 93, WORKER(MWHEEL))}
        ${cw('truck', 50, 97, TRUCK)}${cw('crate c1', 30, 95, CRATE)}${cw('crate c2', 70, 95, CRATE)}${cw('crate c3', 14, 95, CRATE)}${[[9.5, 4], [9.5, 96], [90.5, 4], [90.5, 96]].map(([x, y]) => cw('cone ' + (x < 50 ? 'gL' : 'gR'), x, y, CONE)).join('')}
        ${cw('striper', 8.33, 50, STRIPER)}${[[8.33, 1], [8.33, 99], [91.67, 1], [91.67, 99]].map(([x, y], i) => cw('pylon py' + i, x, y, PYLON)).join('')}${cw('sign gL', 12.5, 50, SIGN)}${cw('sign gR', 87.5, 50, SIGN)}${['k1', 'k2', 'k3'].map((k, i) => cw('hand ' + k, 47 + i * 3, 93, HAND)).join('')}</div>`); }
    // the crew's 90 minutes, in stages (minutes before kickoff): arrive and unload 90-75, mow 75-60, freshen the lines
    // and numbers 60-35, paint the end zones 35-10, then the midfield logo, pylons and goalposts; the truck leaves at kickoff
    // a short gap after the last game squeezes the hour and a half into whatever time there is (at least 15 minutes);
    // before the work starts they're on site, the truck parked and the crew standing by
    const prvG = o.W ? null : lastCrewGame(g), W = o.W || (prvG ? Math.max(15, Math.min(90, (g.date - crewEnd(prvG) - 5 * 60000) / 60000)) : 90);
    const left = Math.max(0, g.date - Date.now()), Lm = left / 60000 * 90 / W, standby = Lm > 90, clamp1 = (v) => Math.max(0, Math.min(1, v)), sp = (a, b) => clamp1((a - Lm) / (a - b));
    const st = CREW_STAGES.find((x) => Lm > x.to) || CREW_STAGES[CREW_STAGES.length - 1], si = CREW_STAGES.indexOf(st);
    const pu = sp(90, 75), pm = sp(75, 60), pl = sp(60, 35), pe = sp(35, 10), pq = sp(10, 4), pf = sp(5, 1), off = sp(2, 0);
    const prep = st.k === 'unload', pct = Math.round(pe * 100);
    for (const x of CREW_STAGES) fv.classList.toggle('st-' + x.k, x === st); fv.classList.toggle('prep', prep);
    fv.style.setProperty('--pm', (pm * 100).toFixed(2) + '%'); /* (mown end line to end line, so both end zones carry the stripes until they're painted) */ fv.style.setProperty('--pl', (8.333 + pl * 83.33).toFixed(2) + '%'); fv.style.setProperty('--pf', pf.toFixed(3));
    // everyone moves on the 15-second refresh and glides there at walking pace (legs only move while they're moving);
    // anyone without a job waits by the truck, and at kickoff they all walk back to it and the truck pulls away
    const truckX = off > 0 ? 50 + clamp1((off - 0.72) / 0.28) * 65 : standby ? 50 : -12 + 62 * clamp1(pu / 0.25), f2 = (v) => (+v).toFixed(2);
    // (positions go in --x/--y and the browser glides them with a GPU translate, so the refresh's main-thread work
    // never makes them hitch; a worker who started a walk keeps their legs going until they get there)
    const crew = fv.querySelector('.fv-crew'); crew.style.setProperty('--cwW', crew.offsetWidth + 'px'); crew.style.setProperty('--cwH', crew.offsetHeight + 'px');
    const place = (sel, x, y, o = {}) => { const e = fv.querySelector(sel); if (!e) return null; const now = Date.now();
      const nx = f2(x), ny = f2(y), moved = e.dataset.x != null && (Math.abs(nx - e.dataset.x) > 0.15 || Math.abs(ny - e.dataset.y) > 0.15);
      if (moved && !o.still) { if (Math.abs(nx - e.dataset.x) > 0.15) e.classList.toggle('face', nx < +e.dataset.x); e.dataset.mt = now; } // (turn to face the way they're walking)
      e.classList.add('mv'); e.dataset.x = nx; e.dataset.y = ny; e.style.setProperty('--x', nx); e.style.setProperty('--y', ny); e.style.left = ''; e.style.top = '';
      e.classList.toggle('walk', !o.still && !!(o.walk || now - (+e.dataset.mt || 0) < dwell + 500)); e.classList.remove('shuttle'); e.classList.toggle('work', !!o.work);
      if (o.shuttle) { e.style.setProperty('--fo', +o.shuttle[1] < +o.shuttle[0] ? -1 : 1); e.style.setProperty('--x0', o.shuttle[0]); e.style.setProperty('--x1', o.shuttle[1]); e.style.setProperty('--sd', (o.sd || 9) + 's'); e.style.setProperty('--sdl', (o.dl || 0) + 's'); }
      for (const t of ['carry', 'rake', 'broom', 'cone', 'roll', 'can']) e.classList.toggle('t-' + t, o.tool === t);
      e.style.opacity = o.hide ? '0' : ''; return e; };
    const HOME = [[-8, 87], [-4, 95], [5, 88], [9, 95], [13, 89], [-12, 94]], home = (i) => [truckX + HOME[i % 6][0], HOME[i % 6][1]], // (a loose group by the truck, not a line-up)
      going = off > 0.02, gone = off > 0.7;
    const idle = (sel, i, tool) => place(sel, ...home(i), { tool, hide: gone || (pu < 0.2 && !off && !standby) });
    place('.cw.truck', truckX, 97);
    // the patterned work: (re)started only when it changes, with the delay that puts it where the clock says
    const K = 'cw' + String(g.id).replace(/\W/g, ''), Tm = (m) => g.date - m * W / 90 * 60000, live = new Set();
    const runA = (el, kf, a, b, lag = 0, sub) => { if (!el) return; const tgt = sub ? el.querySelector(sub) : el; if (!tgt) return; live.add(tgt);
      const key = kf + '|' + Math.round(a / 1000) + '|' + Math.round(b / 1000) + '|' + lag; if (tgt.dataset.ak === key) return; tgt.dataset.ak = key;
      tgt.style.animation = `${kf} ${((b - a) / 1000).toFixed(1)}s linear ${((a - Date.now()) / 1000 + lag).toFixed(2)}s 1 both`; };
    const working = !going && !standby, Q = (c) => fv.querySelector(c), now = Date.now(), D = o.lapse ? 0.3 : 0.25 * 90 / W; // (D: 15 seconds on this clock; a moment, in a time-lapse)
    // the gear jobs: where a worker is due now, and whether a piece is down (set out and not yet picked up)
    const jobFor = (who) => { for (const k of Object.keys(GEAR)) for (const it of GEAR[k]) for (const j of [it.set, it.pick]) if (j && j[4] === who && Lm <= j[2] && Lm > j[3]) return j; return null; };
    const isDown = (it) => !standby && (!it.set || Lm <= it.set[2] - D) && !(it.pick && Lm <= it.pick[2] - D);
    const gearJob = (sel, who, i, tool) => { const j = jobFor(who); if (j) place(sel, j[0], j[1], { walk: true, tool }); else idle(sel, i, tool); };
    // the yard numbers: a hand per row walks behind the line cart, stops at each number and rolls it in
    const paintRow = (sel, row, wy, cartX) => { const e = Q(sel), nums = [...fv.querySelectorAll('.fv-fnum.' + row)], nx = (n) => parseFloat(n.style.left);
      const todo = nums.find((n) => !n.classList.contains('fresh') && nx(n) < cartX - 1.5); if (!todo) return false;
      if (e.dataset.num !== todo.style.left) { e.dataset.num = todo.style.left; e.dataset.nt = now; }
      place(sel, nx(todo) + 1.4, wy, { tool: 'roll', work: true }); if (now - +e.dataset.nt >= dwell) { todo.classList.add('fresh'); e.dataset.num = ''; } return true; };
    if (!fv.dataset.init) { fv.dataset.init = '1'; const cx = si > 2 ? 200 : st.k === 'lines' ? 8.333 + pl * 83.33 - 8 : -1; fv.querySelectorAll('.fv-fnum').forEach((n) => n.classList.toggle('fresh', parseFloat(n.style.left) < cx)); } // (a card opened mid-job starts with what's done)
    // a trip: the worker's base spot is its start, the walk is a looping animation (with its face-turns and the load)
    const trip = (sel, id, sd, dl = 0, tool = null) => { const t = CREW_TRIPS.find((x) => x[0] === id), e = place(sel, t[1], t[3], { tool, walk: true }); if (!e) return;
      e.classList.add('shuttle'); e.style.setProperty('--sd', sd + 's'); e.style.setProperty('--sdl', dl + 's'); live.add(e); const sv = e.querySelector('b'); live.add(sv);
      const key = 'S' + id; if (e.dataset.ak !== key) { e.dataset.ak = key; e.style.animation = `${K}S${id} ${sd}s ease-in-out ${dl}s infinite`; sv.dataset.ak = key; sv.style.animation = `${K}SF${id} ${sd}s linear ${dl}s infinite`; } };
    if (working && st.k === 'mow') { runA(Q('.cw.mow'), K + 'M', Tm(75), Tm(60)); runA(Q('.cw-mowed'), K + 'MC', Tm(75), Tm(60)); runA(Q('.cw.hand.k1'), K + 'M', Tm(75), Tm(60), 3.5); }
    if (working && st.k === 'lines') { runA(Q('.cw.striper'), K + 'L', Tm(60), Tm(35)); runA(Q('.cw.wheel'), K + 'W', Tm(60), Tm(35), -2.5); runA(Q('.cw-fresh'), K + 'LC', Tm(60), Tm(35)); runA(Q('.fv-hash'), K + 'HC', Tm(60), Tm(35)); } // (the hash marks go down with each line)
    if (working && st.k === 'final' && Lm > 4) { const k1 = Q('.cw.hand.k1'); runA(k1, K + 'LP', Tm(10), Tm(4)); runA(k1, K + 'LF', Tm(10), Tm(4), 0, 'b'); runA(Q('.cw-logo'), K + 'LG', Tm(10), Tm(4)); }
    if (working && st.k === 'ez') for (const [k, e] of [['A', 'a'], ['H', 'h']]) { const p = Q('.cw.paint.p' + e); runA(p, K + 'E' + k, Tm(35), Tm(10)); runA(p, K + 'EF', Tm(35), Tm(10), 0, 'b'); runA(Q('.fv-ez.' + e), K + 'EC', Tm(35), Tm(10)); }
    // the mower: rows across the field while mowing, parked by the truck before and after
    if (st.k === 'mow' && !going) place('.cw.mow', 97.9, 98); else place('.cw.mow', truckX - 19, 91, { hide: gone || (pu < 0.15 && !standby) });
    // the striper and the measuring wheel walk the lines together
    place('.cw.striper', 91.67, 97);
    if (st.k === 'lines' && !going) place('.cw.wheel', 91.6, 99, { walk: pl < 1 }); else gearJob('.cw.wheel', 'wheel', 4); // (between the lines: the wet-paint signs out and back)
    const PY = 0.12; fv.querySelectorAll('.cw.pylon').forEach((e, i) => { e.style.transform = `scale(${pf >= i * PY + PY / 2 ? 1 : 0})`; }); // (each in once the setter's there)
    const rise = clamp1(pf * 1.6 - 0.4).toFixed(3); fv.style.setProperty('--rise-a', rise); fv.style.setProperty('--rise-h', rise); // (both ends' goalposts go up together)
    fv.style.setProperty('--pp', pct + '%'); fv.style.setProperty('--pq', String(pq));
    // the end-zone painters walk down their end zones rolling paint
    for (const [k, x, i] of [['pa', 4.17, 0], ['ph', 95.83, 5]]) {
      if (st.k === 'ez' && !going && pe < 1) place('.cw.paint.' + k, k === 'pa' ? 0.9 : 92.6, 94, { walk: true, work: true }); else gearJob('.cw.paint.' + k, k, i, null); } // (and their end's cones, out and back)
    // the hands: crates off the truck, raking behind the mower, cones and the numbers, sweeping and fetching paint,
    // the midfield logo, holding the goalposts up and setting the pylons
    const mx = Math.max(3, Math.min(97, pm * 100)), sx = 8.333 + pl * 83.33, P = [[8.33, 4], [8.33, 96], [91.67, 4], [91.67, 96]];
    if (standby) { idle('.cw.hand.k1', 1); idle('.cw.hand.k2', 2); idle('.cw.hand.k3', 3); }
    else if (st.k === 'unload') {
      if (pu < 0.25) { idle('.cw.hand.k1', 1); idle('.cw.hand.k2', 2); idle('.cw.hand.k3', 3); } else { // (once the truck's parked)
        trip('.cw.hand.k1', 'u1', 9, 0, 'carry');
      trip('.cw.hand.k2', 'u2', 9, -4.5, 'carry');
      trip('.cw.hand.k3', 'u3', 14, -3, 'carry'); } }
    else if (st.k === 'mow') {
      place('.cw.hand.k1', 97.9, 98, { walk: pm < 1, tool: 'rake', work: true }); // (on the mower's path, a few seconds behind it)
      trip('.cw.hand.k2', 'm2', 40, 0, 'rake');
      trip('.cw.hand.k3', 'm3', 46, -11, 'rake'); }
    else if (st.k === 'lines') {
      place('.cw.hand.k1', Math.min(92, sx + 9), 22, { walk: pl < 1, tool: 'cone' });
      if (!paintRow('.cw.hand.k2', 'near', 82, sx)) place('.cw.hand.k2', Math.max(9, sx - 3), 82, { walk: pl < 1, tool: 'roll' });
      if (!paintRow('.cw.hand.k3', 'far', 18, sx)) place('.cw.hand.k3', Math.max(9, sx - 3), 18, { walk: pl < 1, tool: 'roll' }); }
    else if (st.k === 'ez') {
      trip('.cw.hand.k1', 'e1', 16, 0, 'broom');
      if (!paintRow('.cw.hand.k2', 'near', 82, 200)) trip('.cw.hand.k2', 'e2', 12, 0, 'can'); // (any numbers left first)
      if (!paintRow('.cw.hand.k3', 'far', 18, 200)) trip('.cw.hand.k3', 'e3', 12, -6, 'can'); }
    else { // logo first, then the posts go up (two hands steadying them) and the pylons go in one by one
      const up = pf > 0.15; // (the posts start up at about a quarter of the way: the holders get there just as they do)
      const lw = +fv.dataset.lw || 4.4, lh = +fv.dataset.lh || 13; // (the logo's half-size: the roller works inside it, the stencil's held at its corner)
      if (Lm <= 1) { idle('.cw.hand.k1', 1); idle('.cw.hand.k2', 2); } else { // (the logo, then one holder at each end's posts)
        if (!up) place('.cw.hand.k1', 50 - lw, 50 + lh, { tool: 'roll', work: true, walk: true }); else place('.cw.hand.k1', 2.5, 42, { still: true, work: true });
        place('.cw.hand.k2', up ? 97.5 : 50 + lw + 1.5, up ? 42 : 50 + lh + 2, { tool: null, still: true }); }
      // the pylons one by one, then the crate stacks back to the truck
      if (pf > 0 && pf < 4 * PY) { const pi = Math.min(3, Math.floor(pf / PY)); place('.cw.hand.k3', P[pi][0] + (pi < 2 ? 2.5 : -2.5), P[pi][1] < 50 ? 22 : 90, { tool: 'cone', walk: true }); }
      else gearJob('.cw.hand.k3', 'k3', 3, pf > 0 ? 'carry' : 'cone'); }
    fv.classList.toggle('going', going);
    for (const e of fv.querySelectorAll('[data-ak]')) if (!live.has(e)) { e.dataset.ak = ''; e.style.animation = ''; } // (a stage over: back to the glide)
    for (const e of fv.querySelectorAll('.cw.shuttle')) if (!live.has(e)) e.classList.remove('shuttle');
    fv.querySelectorAll('.cw.cone').forEach((e, i) => { e.style.opacity = isDown(GEAR.cone[i]) ? '' : '0'; });
    fv.querySelectorAll('.cw.sign').forEach((e, i) => { e.style.opacity = isDown(GEAR.sign[i]) ? '' : '0'; });
    fv.classList.toggle('stencil', st.k === 'final' && Lm <= 10 - D); // (the logo stencil, once its holder's there)
    fv.querySelectorAll('.cw-ghost').forEach((e) => { e.style.opacity = pe >= 1 ? '0' : ''; });
    fv.querySelectorAll('.cw.crate').forEach((e, i) => { e.style.transform = `scale(${st.k === 'unload' ? clamp1((pu - 0.3) * 1.8 - i * 0.1).toFixed(2) : 1})`; e.style.opacity = isDown(GEAR.crate[i]) ? '' : '0'; }); // (each stack goes back once it's been picked up)
    const q = (c) => fv.querySelector(c), when = new Date(g.date).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }), mins = Math.ceil(left / 60000);
    if (o.lapse) return left <= 0 ? '' : st.label; // (our own field: nothing else on the card)
    const bn = bowlOwnerName(cur, g); $('otherTitle').innerHTML = `${bn ? 'Next up: ' + esc(bn) : 'Next up'} <small>${esc(g.away.abbr)} at ${esc(g.home.abbr)} · ${esc(when)}</small>`;
    for (const k of ['a', 'h']) { const el = q('.fv-sbt.' + k); el.querySelector('.fv-sc').textContent = ''; el.querySelector('.fv-to').style.visibility = 'hidden'; }
    q('.fv-q').textContent = `KICKOFF ${when}`; fv.classList.add('nowp'); q('.fv-logo').style.visibility = 'hidden';
    q('.fv-ball').textContent = mins > 0 ? `Kickoff in ${mins} min` : 'Kickoff any minute'; q('.fv-dd').textContent = ''; q('.fv-spot').textContent = g.broadcast || '';
    const stp = st.k === 'unload' ? pu : st.k === 'mow' ? pm : st.k === 'lines' ? pl : st.k === 'ez' ? pe : Math.max(pq, pf);
    const job = left <= 0 ? 'Field ready' : standby ? `On site · work starts ${new Date(g.date - W * 60000).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })}` : `${si + 1}/${CREW_STAGES.length} · ${st.label} · ${Math.round(stp * 100)}%`;
    const setHTML = (el, h) => { if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } };
    setHTML(q('.fv-who'), `<span class="fv-kind">GROUNDS CREW</span><em>${esc(job)}</em>`);
    // who of ours plays in it
    const ours = ourPlayers(), rows = [];
    for (const ab of [g.away.abbr, g.home.abbr]) for (const x of ours.get(proKey(ab)) || []) rows.push({ t: T(x.L, x.teamId), L: x.L, who: whoOf(x), pts: Number(x.p.proj) || 0 });
    // one pill per player, biggest projection first; a player on more than one of our teams (in either league) gets
    // one pill with each team's logo, like the drive pills -- not the same name twice
    const byP = new Map(); for (const r of rows) { if (!byP.has(r.who)) byP.set(r.who, { who: r.who, pts: r.pts, ts: new Map() }); const e = byP.get(r.who); e.pts = Math.max(e.pts, r.pts); e.ts.set(r.L.id + '|' + r.t.name, r.t); }
    const suit = [...byP.values()].sort((a, b) => b.ts.size - a.ts.size || b.pts - a.pts);
    setHTML(q('.fv-pts'), suit.length ? `<span class="fv-kind">SUITING UP</span>${suit.slice(0, 4).map((x) => { const ts = [...x.ts.values()];
      return `<span class="fv-chip${ts.length > 1 ? ' multi' : ''}" style="--cc:${esc(ts[0].color)}">${ts.map((t) => `<span title="${esc(t.name)}">${icon(t)}</span>`).join('')}<em class="fvpn">${esc(x.who)}</em></span>`; }).join('')}${suit.length > 4 ? `<em>+${suit.length - 4}</em>` : ''}` : '');
    fv.classList.toggle('snow', wxKind(g.weather) === 'snow'); // (a snow game: the field under snow, lines and numbers cleared)
    if (window.DeskFx && DeskFx.weather) DeskFx.weather(wxKind(g.weather), q('.fv-wx'));
  }
  let lastDrives = null, lastDrivesAt = 0;
  // touchdowns seen on the live scoreboard whose fantasy points haven't come through yet
  const pendingTd = new Map(), pendingFg = new Map(); const FG_HOLD = 14000;
  const recentFgs = () => { const now = Date.now(); for (const [k, f] of pendingFg) if (now - f.at > FG_HOLD) pendingFg.delete(k); return [...pendingFg.values()].sort((a, b) => b.at - a.at); };
  function pendingTds() {
    for (const [k, t] of pendingTd) {
      // done once one of its players' points has moved (the poller caught up), or after 5 minutes
      const moved = t.who.some((w) => { const p = (w.L.lineups.get(w.teamId) || []).find((x) => String(x.id) === String(w.p.id)); return p && (Number(p.pts) || 0) >= w.pts0 + 3; });
      if (moved || Date.now() - t.at > (bowlOn() ? 60000 : 5 * 60000)) pendingTd.delete(k); // (bowl season: no poller to catch up, a minute's banner)
    }
    return [...pendingTd.values()].sort((a, b) => b.at - a.at);
  }
  // The champions of a league whose season is over: logo and name, the title game, their season
  function champCard(L) {
    const br = bracketOf(L); if (!br || !br.champion) return null;
    const t = T(L, br.champion), f = br.final, ru = f ? (f.winner === f.a ? f.b : f.a) : null, rt = ru != null ? T(L, ru) : null;
    const ws = f ? (f.winner === f.a ? f.sa : f.sb) : null, ls = f ? (f.winner === f.a ? f.sb : f.sa) : null;
    const row = (L.standings || []).find((r) => String(r.id) === String(br.champion)), seed = br.seedOf && br.seedOf.get(br.champion);
    const html = `<div class="cc" style="--c:${esc(t.color)}"><div class="cc-ic">${icon(t)}</div><div class="cc-t"><small>${esc(String(L.year))} CHAMPIONS</small><b>${esc(t.name)}</b>`
      + `${rt && ws != null ? `<span>beat ${esc(rt.name)} <em>${fmt(ws)}–${fmt(ls)}</em> in the final</span>` : ''}`
      + `${row ? `<span>${row.w}–${row.l}${row.t ? '–' + row.t : ''} in the regular season${seed ? ` · #${seed} seed` : ''}</span>` : ''}</div><i class="cc-star">★</i></div>`;
    return { title: `${esc(shortName(L))} League <small>season complete</small>`, html };
  }
  // The side card, with no field to show: it backs up what's on screen. A game on the main screen gets its two best
  // scorers a side; otherwise, once the other league's games are all final, what's next in both (not the same finals again).
  function sideStory(other) {
    const draw = (t, h) => { const b = $('otherBody'); $('otherTitle').innerHTML = t; if (b.dataset.h !== h || !b.querySelector('.ss')) { b.dataset.h = h; b.innerHTML = h; } return true; };
    const c = currentSeg, m = c && c.matchup && c.leagueId === cur.id ? cur.matchups.find((x) => x.id === c.matchup.id) : null;
    if (m && c.key !== 'leadwho' && begun(cur, m)) { const top = (id) => (cur.lineups.get(id) || []).filter((p) => !p.bench && Number(p.pts) > 0).sort((a, b) => b.pts - a.pts).slice(0, 3), H = top(m.home), A = top(m.away);
      if (H.length && A.length) { const col = (id, ps) => { const t = T(cur, id); return `<div class="ss-c" style="--c:${esc(t.color)}"><b>${esc(t.name)}</b>${ps.map((p) => `<span>${headshot(p.id, p.tm, 'ss-hs')}<em>${esc(p.n)}</em><strong>${fmt(p.pts)}</strong></span>`).join('')}</div>`; };
        return draw(`Top scorers <small>${!settled(cur, m) ? 'Right now' : ((bracketOf(cur) || {}).curRound || { weeks: [] }).weeks.some((w) => w > cur.week) && isPlayoffM(cur, m) ? `Week ${cur.week}` : 'Final'}</small>`, `<div class="ss two">${col(m.home, H)}${col(m.away, A)}</div>`); } }
    if (!other || !other.matchups.every((x) => settled(other, x))) return false;
    const rows = []; for (const L of [cur, other]) { const br = bracketOf(L), nr = br && br.curRound ? br.rounds[br.curRound.index + 1] : null; if (!nr || !L.matchups.every((x) => x.done)) continue;
      for (const g of nr.games) if (g.a && g.b) { const a = T(L, g.a), b = T(L, g.b); rows.push(`<div class="ss-n"><small>${esc(shortName(L))} · ${esc(nr.name)} · ${nr.weeks.length > 1 ? 'Weeks ' + nr.weeks.join('–') : 'Week ' + nr.weeks[0]}</small><span><b style="color:${esc(a.color)}">${esc(a.name)}</b><i>vs</i><b style="color:${esc(b.color)}">${esc(b.name)}</b></span></div>`); } }
    return rows.length ? draw('Coming up <small>Playoffs</small>', `<div class="ss">${rows.slice(0, 3).join('')}</div>`) : false;
  }
  function renderSide() {
    if (!cur) return;
    // Selective: the five items that matter most right now -- importance minus age
    // (an hour costs about one priority level), one per headline, then newest first.
    const now = Date.now(), seenHead = new Set();
    const list = (bowlOn() && DeskBowl.ready ? DeskBowl.news(cur, bowlNamer(cur)).map((n) => Object.assign({}, n, { color: T(cur, n.tid).color })) : rundown.get(cur.id) || []).filter((r) => { const k = r.head; if (seenHead.has(k)) return false; seenHead.add(k); return true; })
      .map((r) => ({ r, score: (r.priority || 0) - (now - r.ts) / 3600000 }))
      .sort((x, y) => y.score - x.score).slice(0, setOn() ? ($('otherStudio').hidden ? 6 : 4) : 5).map((x) => x.r).sort((x, y) => y.ts - x.ts);
    $('rundownSub').textContent = shortName(cur);
    const rdHtml = list.length ? list.map((r, i) => `<div class="rd p${r.priority}${r.fresh && i === 0 ? ' new' : ''}"><i class="dot"${r.color ? ` style="background:${esc(r.color)}"` : ''}></i><div><b>${esc(r.head)}</b><span>${esc(r.body)}</span></div><time>${ago(r.ts)}</time></div>`).join('')
      : `<div class="rd"><i class="dot"></i><div><b>${voice(cur) === 'pro' ? 'QUIET ON THE WIRE' : 'NOTHING YET'}</b><span>${voice(cur) === 'pro' ? 'Headlines appear here as games move.' : 'We’ll holler when something happens.'}</span></div><time></time></div>`, rdKey = rdHtml + $('otherStudio').offsetHeight + document.body.classList.contains('rdoff'), rdSame = $('rundownList').shown === rdKey; if (!rdSame) { $('rundownList').innerHTML = rdHtml; $('rundownList').shown = rdKey; }
    list.forEach((r) => { r.fresh = false; });
    // only whole items: drop the last ones that would be cut off at the bottom of the card
    const box = $('rundown').getBoundingClientRect(), items = [...$('rundownList').children];
    if (!rdSame && box.height > 0) {
      const el = $('rundownList'), over = (x) => x.getBoundingClientRect().bottom > box.bottom - 8, cut = []; let n = items.length; el.style.removeProperty('--rx');
      while (n > 1 && over(items[n - 1])) { n--; items[n].remove(); cut.unshift(items[n]); }
      const long = list[0] && list[0].brief; if (n === 1 && cut.length && long) items[0].querySelector('span').textContent = long; // (a long story keeps to what it means for the teams, so others fit too)
      if (n === 1 && cut.length) while (cut.length) { el.appendChild(cut[0]); if (over(cut[0])) { cut[0].remove(); break; } cut.shift(); n++; }
      // room left under them: the next ones go in as headlines alone, then what's still spare is shared out between the lines
      for (const x of cut) { x.classList.add('hl'); el.appendChild(x); if (over(x)) { x.remove(); break; } n++; }
      const spare = box.bottom - 14 - items[n - 1].getBoundingClientRect().bottom; if (n > 1 && spare > 0) el.style.setProperty('--rx', Math.min(12, Math.floor(spare / n / 2)) + 'px');
    }
    const other = leagues.find((L) => L !== cur && L.matchups.length && !(lock === 'auto' && sidelined(L)));
    // while our players are on the field, their drives take this card over (the other studio comes back once
    // they're off it); it holds the last drive for 90 s, so a timeout or a change of possession -- when the feed
    // briefly has no drive -- doesn't flip it back and forth
    let drives = liveDrives();
    if (drives.length) { lastDrives = drives; lastDrivesAt = Date.now(); } else if (lastDrives && Date.now() - lastDrivesAt < 90000 && lastDrives.some((d) => d.g.state === 'in')) {
      // (but never one from a game that has scored since: that's the play before the touchdown)
      const pend = new Set(pendingTds().map((t) => String(t.g.id))), cur = (d) => D.nfl.games.find((x) => String(x.id) === String(d.g.id));
      drives = lastDrives.filter((d) => { const g = cur(d); return !pend.has(String(d.g.id)) && (!g || g.state === 'in') && (!g || g.home.score + g.away.score === d.g.home.score + d.g.away.score)
        && (!g || !g.situation || !driveOver(g.situation.last, d.off.abbr)); }); }
    const tds = pendingTds(), field = drives.length > 0 || tds.length > 0 || recentFgs().length > 0 || !!halfGame();
    // a league whose season is over while this one still plays: its champions take this card whenever no game is live
    const doneL = lock === 'auto' ? leagues.find((L) => L !== cur && sidelined(L)) : null;
    // between games: the next one with our players, kicking off within the hour, its field being got ready
    // ...or, after a game, the crew flying to the next one, or already at its field when there's no flight to make
    noteFinals();
    const fl = !field && !nextUpGame() ? crewFlight() : null, flSeg = fl ? SEGMENTS.crewflight(cur) : null;
    const nx = !field && !flSeg ? (nextUpGame() || crewStandby()) : null;
    $('otherStudio').hidden = !other && !field && !nx && !flSeg && !doneL;
    $('otherStudio').classList.toggle('field', !!(field || nx));
    $('otherStudio').classList.toggle('flight', !!flSeg);
    $('otherStudio').classList.toggle('champ', !field && !nx && !flSeg && !!doneL);
    if (document.body.classList.contains('bigf') && !field) { document.body.classList.remove('bigf'); if (currentSeg && currentSeg.key === 'bigfield' && !busy) { clearTimeout(segTimer); segTimer = setTimeout(nextSegment, 200); } } // (no field left to show: on with the show)
    if (field) fieldCard(drives, tds);
    else if (nx) crewCard(nx);
    else if (flSeg) flightCard(flSeg, fl);
    else if (window.DeskFx && DeskFx.weather) DeskFx.weather(null);
    const cc = !field && !nx && !flSeg && doneL ? champCard(doneL) : null;
    if (cc) { $('otherTitle').innerHTML = cc.title; if ($('otherBody').dataset.h !== cc.html || !$('otherBody').querySelector('.cc')) { $('otherBody').dataset.h = cc.html; $('otherBody').innerHTML = cc.html; } }
    else if (!field && !nx && !flSeg && !bowlOn() && sideStory(other)) { /* (drawn) */ }
    else if (!field && !nx && !flSeg && other) { $('otherBody').dataset.h = '';
      $('otherTitle').innerHTML = `Across the hall <small>${esc(other.name)}</small>`;
      const og = gamesOf(other), po = og.filter((m) => isPlayoffM(other, m)), ms = (po.length ? po : og).slice().sort((a, b) => Math.abs(a.wp - 50) - Math.abs(b.wp - 50)).slice(0, 3); // (its playoff games, in a playoff week)
      $('otherBody').innerHTML = ms.map((m) => {
        const h = T(other, m.home), a = T(other, m.away);
        return `<div class="oh"><b style="color:${esc(h.color)}">${esc(h.name)}</b><b style="color:${esc(a.color)}">${esc(a.name)}</b></div>
          <div class="oh-s"><span>${fmt(m.hs)}</span><span class="oh-mid">${m.series.length >= 3 ? wpSpark(thin(m.series.slice(-60).map((p) => p.wp), 30), m.wp >= 50 ? h.color : a.color, 54, 20) : ''}<em>${m.bowl && m.bowl.g ? `${esc(m.bowl.g.away.abbr)} at ${esc(m.bowl.g.home.abbr)}` : m.done ? 'FINAL' : pctText(m.wp)}</em></span><span>${fmt(m.as)}</span></div>
          <div class="wpbar" style="height:8px"><i style="width:${m.wp}%;background:${esc(h.color)}"></i><i style="width:${100 - m.wp}%;background:${esc(a.color)}"></i></div>`;
      }).join('');
    }
  }

  // ------------------------------------------------------------------ anchor line
  let typeTimer = null;
  function say(text) {
    clearInterval(typeTimer);
    const el = $('anchorText'); let i = 0;
    const full = String(text || '');
    el.classList.toggle('long', full.length > 125 && full.length <= 185); el.classList.toggle('xlong', full.length > 185); // (long lines shrink: three lines spilled over the bar)
    el.innerHTML = '<span></span>';
    const span = el.firstChild;
    typeTimer = setInterval(() => {
      i += Math.max(1, Math.round(full.length / 70));
      span.textContent = full.slice(0, i);
      if (i >= full.length) { clearInterval(typeTimer); }
    }, 28);
  }

  // ------------------------------------------------------------------ segments
  // How interesting a game is right now: close, swinging, scoring, an upset brewing.
  // Games shown in the last few minutes count less, so the spotlight moves around.
  // Pregame odds are context from before kickoff, not the truth all week: once any points are
  // on the board (or the game is over), every "% to win" on the desk is the live number.
  const started = (m) => m.leg && m.leg.n > 1 ? m.done || leagues.some((L) => L.matchups.includes(m) && begun(L, m)) : m.done || m.hs > 0 || m.as > 0 || (m.series && m.series.length > 1);
  const liveOdds = (m) => m.wp; // home side's win %, as of now (before kickoff too: injuries and lineups move it)
  // The normal curve, and its inverse (Acklam), for the model charts.
  const ncdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  const ninv = (p) => { p = Math.min(0.9999, Math.max(0.0001, p)); const a = [-39.69683, 220.9461, -275.9285, 138.3578, -30.66480, 2.506628], b = [-54.47610, 161.5859, -155.6990, 66.80131, -13.28068], c = [-0.007784894, -0.3223964, -2.400758, -2.549732, 4.374664, 2.938164], d = [0.007784696, 0.3224671, 2.445134, 3.754409];
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - 0.02425) return -ninv(1 - p);
    const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); };
  // A matchup's spread, consistent with its live win %: the projected margin over the z-score of the
  // win % gives the standard deviation of the margin; it's split between the two sides by how much
  // each still has to play.
  function spreadOf(L, m) {
    const left = (id) => (L.lineups.get(id) || []).filter((p) => !p.bench).reduce((t, p) => t + D.pointsLeft(p), 0);
    const rh = Math.max(0, left(m.home)), ra = Math.max(0, left(m.away)), z = ninv(m.wp / 100), gap = m.hx - m.ax;
    let sd = Math.abs(z) > 0.06 && Math.sign(z) === Math.sign(gap) ? Math.abs(gap / z) : 0.55 * Math.sqrt((rh + ra) * 14);
    sd = Math.max(2, Math.min(60, sd || 10));
    const k = rh + ra > 0 ? rh / (rh + ra) : 0.5;
    return { sd, sh: Math.max(0.6, sd * Math.sqrt(k)), sa: Math.max(0.6, sd * Math.sqrt(1 - k)), rh, ra };
  }
  // ---- change over time: each matchup's history, read back at any moment
  const atT = (m, t) => { const s = m.series; let p = s[0]; for (const q of s) { if (q.t <= t) p = q; else break; } return p; };
  const wpOf = (m, id, p) => (id === m.home ? p.wp : 100 - p.wp);
  const etClock = (ms) => !isFinite(ms) ? '' : DTF('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
  const agoText = (ms) => { const mn = Math.max(1, Math.round(ms / 60000)); return mn < 60 ? `${mn} minutes` : mn < 90 ? 'an hour' : `${Math.round(mn / 60)} hours`; };
  const mentions = new Map(); // league:matchup -> { t, wp } the last time the desk featured that game (for "an hour ago we had...")
  // the outcome spread at a past moment, from what each team had left to score then (its projection minus its points)
  function spreadAt(p) {
    const rh = Math.max(0, (p.hx || 0) - p.hs), ra = Math.max(0, (p.ax || 0) - p.as), z = ninv(Math.min(99.5, Math.max(0.5, p.wp)) / 100), gap = p.hx - p.ax;
    let sd = Math.abs(z) > 0.06 && Math.sign(z) === Math.sign(gap) ? Math.abs(gap / z) : 0.55 * Math.sqrt((rh + ra) * 14);
    sd = Math.max(2, Math.min(60, sd || 10)); const k = rh + ra > 0 ? rh / (rh + ra) : 0.5;
    return { sh: Math.max(0.6, sd * Math.sqrt(k)), sa: Math.max(0.6, sd * Math.sqrt(1 - k)), rh, ra };
  }
  // a frame loop that stops on its own once its element leaves the screen (the segment changed)
  function animate(el, ms, frame, done) { const t0 = performance.now(); const step = (now) => { if (!el || !el.isConnected) return; const u = Math.max(0, Math.min(1, (now - t0) / ms)); frame(u); if (u < 1) requestAnimationFrame(step); else if (done) done(); }; requestAnimationFrame(step); }
  const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
  // a small win-% line (team's view), with the 50% line
  function wpSpark(pts, col, W = 120, Hh = 34) {
    if (!pts || pts.length < 2) return '';
    const X = (i) => 2 + i * (W - 4) / (pts.length - 1), Y = (v) => 2 + (1 - v / 100) * (Hh - 4);
    return `<svg class="mv-spark" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${Y(50)}" y2="${Y(50)}" class="mv-50"/><polyline points="${pts.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${esc(col)}" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><circle cx="${X(pts.length - 1)}" cy="${Y(pts[pts.length - 1])}" r="3" fill="${esc(col)}"/></svg>`;
  }
  const thin = (arr, n) => (arr.length <= n ? arr : Array.from({ length: n }, (_, i) => arr[Math.round(i * (arr.length - 1) / (n - 1))]));
  const TD_KIND = { pass_td: 'TD pass', rush_td: 'rushing TD', rec_td: 'TD catch' };
  // Old tapes: every moment from the seasons before this one worth pulling out again. This week in those years, the last
  // times this week's opponents met (or next week's, once this one's done), title games, and the league's biggest nights.
  // The one that's gone longest without being shown comes out next (kept in the browser, so a reload doesn't start over).
  const tapeLog = (() => { let m = {}; try { m = JSON.parse(localStorage.getItem('deskTapes') || '{}') || {}; } catch (e) { m = {}; } return { at: (k) => m[k] || 0, put: (k) => { m[k] = Date.now(); const ks = Object.keys(m); if (ks.length > 400) for (const o of ks.sort((a, b) => m[a] - m[b]).slice(0, 100)) delete m[o]; try { localStorage.setItem('deskTapes', JSON.stringify(m)); } catch (e) { /* (private window) */ } } }; })();
  let tapeAt = Date.now() - 8 * 60000; const TAPE_GAP = 15 * 60000; // (the first a few minutes in, then about every quarter of an hour)
  const tapeMemo = new WeakMap();
  function tapes(L) {
    const bk = window.DeskRecords && DeskRecords.book(L); if (!bk) return []; const wk = L.week, ms = nextMs(L) || L.matchups, key = `${L.year}|${wk}|${ms.map((m) => m.id).join()}|${bk.games.length}`, c = tapeMemo.get(L); if (c && c.k === key) return c.v;
    const one = new Set(bk.single || bk.games), out = new Map(), pw = Math.max(1, (L.regEnd || 14) + 1), add = (g, w, kind, eye, score) => { const id = `${g.year}|${g.week}|${g.a}`, x = out.get(id); if (!x || x.score < score) out.set(id, { id, kind, eye, score, g, two: !one.has(g) }); };
    const old = bk.games.filter((g) => g.year < L.year && g.a && g.b && g.sa !== g.sb), by = (l, f) => l.slice().sort((a, b) => f(b) - f(a))[0], gap = (g) => Math.abs(g.sa - g.sb), top = (g) => Math.max(g.sa, g.sb), ago = (y) => (L.year - y === 1 ? 'ONE YEAR AGO' : L.year - y === 2 ? 'TWO YEARS AGO' : `${L.year - y} YEARS AGO`);
    const hl = window.DeskStats && DeskStats.hall ? DeskStats.hall(L) : null; for (const y of new Set(old.map((g) => g.year))) {
      const all = old.filter((g) => g.year === y), now = all.filter((g) => g.week === wk), single = all.filter((g) => one.has(g)), end = Math.max(...all.map((g) => g.week));
      if (now.length) { const e = `${ago(y)} THIS WEEK`; add(by(now, top), 0, 'high', e, 5); add(by(now, (g) => -gap(g)), 0, 'close', e, 5); add(by(now, gap), 0, 'blow', e, 4); }
      if (single.length > 6) { const e = `${y} · WEEK `; for (const [f, k, v] of [[top, 'high', 3], [(g) => -gap(g), 'close', 3], [gap, 'blow', 2], [(g) => g.sa + g.sb, 'shoot', 3]]) for (const g of single.slice().sort((a, b) => f(b) - f(a)).slice(0, 3)) add(g, 0, k, e + g.week, v); }
      const ch = hl ? hl.years.find((x) => x.year === y) : null, pod = ch && ch.podium; if (pod && pod[0] && pod[1]) { const g = all.find((x) => x.week >= Math.min(end, pw) && [x.a, x.b].includes(pod[0]) && [x.a, x.b].includes(pod[1])); if (g) add(g, 0, 'title', `THE ${y} CHAMPIONSHIP`, 6); }
    }
    for (const m of ms) for (const g of old.filter((x) => (x.a === m.home && x.b === m.away) || (x.a === m.away && x.b === m.home)).slice(-3)) add(g, 0, 'met', `${bk.games.some((x) => (x.year > g.year || (x.year === g.year && x.week > g.week)) && [x.a, x.b].includes(m.home) && [x.a, x.b].includes(m.away)) ? 'THESE TWO BEFORE' : 'LAST TIME THEY MET'} · ${g.year}`, 7);
    const v = [...out.values()]; tapeMemo.set(L, { k: key, v }); return v;
  }
  // time for a tape: nothing on in the NFL and none of our games moving, and it's been a while
  const tapeDue = (L) => setOn() && !bowlOn() && quietNow(L) && Date.now() - tapeAt > TAPE_GAP && !!SEGMENTS.flashback(L);
  const lastShown = new Map(), lastSpot = new Map(); // lastSpot: the game the previous spotlight featured, per league
  function heat(m) {
    if (m.done) return -100;
    const s = m.series, now = Date.now(), ago = (min) => { for (let i = s.length - 1; i >= 0; i--) if (now - s[i].t > min * 60000) return s[i]; return s[0] || { wp: m.wp, hs: m.hs, as: m.as }; };
    const then = ago(15), swing = Math.abs(m.wp - then.wp), scored = (m.hs - (then.hs || 0)) + (m.as - (then.as || 0));
    const homeLow = s.length ? Math.min(...s.map((p) => p.wp)) : m.wp, awayLow = s.length ? Math.min(...s.map((p) => 100 - p.wp)) : 100 - m.wp;
    const us = D.upsetState && D.upsetState(m);
    const upset = (us && us.watch) || (m.wp > 55 && homeLow <= 30) || (m.wp < 45 && awayLow <= 30) ? 15 : 0; // the site's Upset Watch, or a comeback
    const fresh = now - m.updated < 6 * 60000 ? 8 : 0;
    // just shown: step aside for a couple of minutes; then the longer a game waits, the more it's owed a turn
    const rest = owed(m);
    // playoff stakes: either team's odds still in play (not a lock, not dead)
    const L = leagues.find((x) => x.matchups.includes(m)), odds = L && L.odds;
    const stake = (id) => { const o = odds && odds.get(id); return o && o.status !== 'clinched' && o.status !== 'eliminated' ? (0.5 - Math.abs(o.now - 0.5)) * 30 : 0; };
    return (50 - Math.abs(m.wp - 50)) * 0.8 + Math.min(40, swing * 1.5) + Math.min(20, scored * 0.4) + upset + fresh + rest + stake(m.home) + stake(m.away);
  }
  // minutes since this game was last on screen in any segment (30+ if never): segments use it so one
  // close game doesn't take every turn while another heats up unseen
  const waited = (m) => { const t = lastShown.get(m.id); return t ? (Date.now() - t) / 60000 : 30; };
  const owed = (m) => (waited(m) < 3 ? -40 : Math.min(45, (waited(m) - 3) * 2.2));
  function drama(m) { return (50 - Math.abs(m.wp - 50)) + (m.done ? -40 : 0) + Math.min(30, (m.series.length > 2 ? Math.abs(m.series[m.series.length - 1].wp - m.series[Math.max(0, m.series.length - 6)].wp) : 0)); }

  // What kind of game this is right now, so a comeback doesn't get covered like a blowout:
  // comeback, upset brewing, momentum swing, nail-biter, blowout or rematch.
  function gameSituation(L, m, h, a) {
    if (!m || m.done) return null;
    const pro = voice(L) === 'pro', lead = m.wp >= 50 ? m.home : m.away, ldr = lead === m.home ? h : a, trl = lead === m.home ? a : h;
    const P = Math.round(Math.max(m.wp, 100 - m.wp)), gap = gapOf(m.hs, m.as), mine = (p) => (lead === m.home ? p.wp : 100 - p.wp);
    const pts = m.series || [], tEnd = pts.length ? pts[pts.length - 1].t : 0;
    const low = Math.round(Math.min(100, ...pts.map(mine)));
    let ago = null; for (let i = pts.length - 1; i >= 0; i--) if (tEnd - pts[i].t >= 30 * 60 * 1000) { ago = Math.round(pts[i].wp); break; }
    const swing = ago == null ? 0 : Math.round(m.wp - ago), swingTeam = swing > 0 ? h : a;
    const dogPct = Math.round(Math.min(m.pre, 100 - m.pre));
    const left = Math.max(m.hx - m.hs, 0) + Math.max(m.ax - m.as, 0);
    if (low <= 30 && P >= 60) return { cls: 'comeback', tag: 'COMEBACK', note: `${ldr.name}: ${low}% → ${pctText(Math.max(m.wp, 100 - m.wp))}`,
      line: pro ? `${ldr.name} were down to ${low}% in this one. They have fought all the way back to ${pctText(Math.max(m.wp, 100 - m.wp))}.` : `${ldr.name} were at ${low}%! Now they’re at ${pctText(Math.max(m.wp, 100 - m.wp))}. What a turnaround.` };
    const us = D.upsetState && D.upsetState(m), ep = us && us.eps[us.eps.length - 1];
    if (us && us.watch) { const up = us.upsetId === m.home ? h : a, fav = us.favId === m.home ? h : a, pUp = Math.round(us.upsetId === m.home ? m.wp : 100 - m.wp);
      return { cls: 'upset', tag: 'UPSET WATCH', note: `${fav.name} were up to ${ep.peak}% · ${up.name} now ${pUp}%`,
        line: pro ? `Upset watch: ${fav.name} had this at ${ep.peak}%, and ${up.name} have fought back to ${pUp}%.` : `Upset watch! ${fav.name} were at ${ep.peak}% and now ${up.name} are at ${pUp}%!` }; }
    if (ep && ep.upsetId === lead && P >= 70) return { cls: 'upset', tag: 'UPSET IN PROGRESS', note: `${trl.name} were up to ${ep.peak}% · now ${ldr.name} ${pctText(Math.max(m.wp, 100 - m.wp))}`,
      line: pro ? `${ldr.name} have taken this one over: ${trl.name} were up to ${ep.peak}%, now it’s ${ldr.name} at ${pctText(Math.max(m.wp, 100 - m.wp))}.` : `${ldr.name} flipped it! ${trl.name} had ${ep.peak}%, now ${ldr.name} are at ${pctText(Math.max(m.wp, 100 - m.wp))}.` };
    if (false) return { cls: 'upset', tag: 'UPSET BREWING', note: `${dogPct}% before kickoff → ${pctText(Math.max(m.wp, 100 - m.wp))} now`,
      line: pro ? `The underdog has it: ${ldr.name} came in at ${dogPct}% and now lead ${trl.name}, ${pctText(Math.max(m.wp, 100 - m.wp))} to win.` : `Nobody picked ${ldr.name}. ${dogPct}% before the games, ${pctText(Math.max(m.wp, 100 - m.wp))} now!` };
    if (Math.abs(swing) >= 15) return { cls: 'momentum', tag: 'MOMENTUM', note: `${swingTeam.name} +${Math.abs(swing)} pts of win % in 30 min`,
      line: pro ? `All the momentum is with ${swingTeam.name}: a ${Math.abs(swing)}-point swing in win probability over the last half hour.` : `${swingTeam.name} are on a heater: up ${Math.abs(swing)} points of win chance in half an hour!` };
    if (P <= 60 && gap < 12) return { cls: 'close', tag: 'NAIL-BITER', note: `${fmt(gap)} points apart, ${fmt(left)} projected still to come`,
      line: pro ? `Too close to call: ${fmt(gap)} points between them with about ${fmt(left)} projected points left to play.` : `Only ${fmt(gap)} points apart and lots of football left. Bite those nails.` };
    if (P >= 92 && gap >= 30) return { cls: 'blowout', tag: 'BLOWOUT', note: `${ldr.name} up ${fmt(gap)}`,
      line: pro ? `${ldr.name} have this well in hand, up ${fmt(gap)}. ${trl.name} would need nearly everything left to break their way.` : `${ldr.name} are up by ${fmt(gap)}. ${trl.name}... there’s always next week.` };
    const hh = h2h(L, m.home, m.away);
    if (hh) return { cls: 'rematch', tag: 'REMATCH', note: hh, line: pro ? `These two have history: ${hh}` : `Round two! ${hh}` };
    return null;
  }
  // A crest for the league (they have no logo of their own): its name round a gold cup, for the middle of the title field
  function leagueCrest(L) {
    const n = shortName(L).toUpperCase(), c = L.studio === 'pro' ? ['#0b2a6b', '#2f7bff'] : ['#6b2d0b', '#f0a63a'];
    return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="96" fill="#fff"/><circle cx="100" cy="100" r="90" fill="${c[0]}"/><circle cx="100" cy="100" r="78" fill="none" stroke="${c[1]}" stroke-width="5"/><g fill="#ffd400"><path d="M72 42h56v26c0 20-11 32-28 34-17-2-28-14-28-34z"/><path d="M72 48H56c0 20 6 32 20 34M128 48h16c0 20-6 32-20 34" fill="none" stroke="#ffd400" stroke-width="7"/><path d="M95 100h10v14h13v9H82v-9h13z"/></g><text x="100" y="156" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, Arial, sans-serif" font-weight="800" font-size="${Math.min(25, Math.round(134 / Math.max(5, n.length)))}" fill="#fff">${esc(n)}</text></svg>`);
  }
  // ---- the story desk: what leads, and when that changes
  const storyLock = new Map(), storyTurn = new Map(), storyAired = new Map(); let fvPin = null, bigFieldAt = 0;
  // A finished game is news the night it ends. After that it fades, by the day and by how often it's been told, and when
  // it does come back it's with something else about it: who won it for them, then what it means next.
  const endMemo = new WeakMap();
  function endedAt(m) {
    const s = m.series || [], z = s[s.length - 1], c = endMemo.get(m); if (!z) return null; if (c && c.n === s.length) return c.v;
    let i = s.length - 1; while (i > 0 && Math.abs(s[i - 1].hs - z.hs) < 0.005 && Math.abs(s[i - 1].as - z.as) < 0.005 && Math.abs(s[i - 1].wp - z.wp) < 0.05) i--; const v = s[i].t; endMemo.set(m, { n: s.length, v }); return v;
  }
  const toldKey = (L, m) => `deskTold|${L.id}|${L.year}|${L.week}|${m.id}`, toldOf = (L, m) => { try { return Number(localStorage.getItem(toldKey(L, m))) || 0; } catch (e) { return 0; } };
  const hoursOld = (m) => { const t = endedAt(m); return t ? Math.max(0, (Date.now() - t) / 3600000) : 0; };
  const fade = (h, n) => (h < 14 ? 1 : Math.max(0.1, Math.pow(0.5, 0.4 + (h - 14) / 24))) * Math.max(0.4, Math.pow(0.86, Math.max(0, n - 2)));
  function aged(L, st) {
    if (st.state !== 'done' || st.half || !st.angles) return st; const h = hoursOld(st.m), n = toldOf(L, st.m); st.old = h; st.score *= fade(h, n); if (n < 2) return st;
    const w = st.side, N = T(L, w).name, ang = st.angles.slice(), sc = w === st.m.home ? st.m.hs : st.m.as, star = (L.lineups.get(w) || []).filter((p) => !p.bench && Number(p.pts) > 0).sort((a, b) => b.pts - a.pts)[0];
    if (star && sc > 0) ang.push({ kind: 'star', h: `${star.n}: ${fmt(star.pts)} for the winners`, sub: `${Math.round(star.pts / sc * 100)}% of ${N}’s ${fmt(sc)} · beat ${T(L, st.loser).name}, ${fmt(sc)}–${fmt(w === st.m.home ? st.m.as : st.m.hs)}` });
    const nx = (nextMs(L) || []).find((x) => String(x.home) === String(w) || String(x.away) === String(w)); if (nx) { const o = T(L, String(nx.home) === String(w) ? nx.away : nx.home).name; ang.push({ kind: 'next', h: `${N} get ${o} next`, sub: `After beating ${T(L, st.loser).name}, ${fmt(sc)}–${fmt(w === st.m.home ? st.m.as : st.m.hs)}` }); }
    const a = ang[Math.floor((n - 1) / 2) % ang.length]; if (!a || a.h === st.headline) return st; return Object.assign(st, { headline: a.h, sub: a.sub || st.sub, key: `${st.key}|${a.kind}`, told: n });
  }
  const storyRank = (L) => { if (!window.DeskStory || !L || !L.matchups.length) return [];
    const br = bracketOf(L), pairs = playoffPairs(L), nr = br && br.curRound ? br.rounds[br.curRound.index + 1] : null;
    try { return DeskStory.rank(L, { inPlay: (m) => inPlay(L, m), resting: (m) => halfway(L, m), playoff: (m) => (pairs ? isPlayoffM(L, m) : null), seedOf: (id) => br && br.seedOf.get(id), next: nr ? nr.name.toLowerCase() : '', toPlay: br && br.curRound && br.curRound.weeks.some((w) => w > L.week) ? `Week ${Math.max(...br.curRound.weeks)}` : '',
      left: (id) => (L.lineups.get(id) || []).filter((p) => !p.bench && p.g !== 'post' && D.pointsLeft(p) > 0.05), scored: (id) => (L.lineups.get(id) || []).filter((p) => !p.bench && Number(p.pts) > 0).map((p) => ({ n: p.n, pts: Number(p.pts), live: p.g === 'in' })).sort((a, b) => b.pts - a.pts), name: (id) => T(L, id).name, games: D.nfl.games, pro: proKey, now: Date.now() }).map((st) => aged(L, st)).sort((a, b) => b.score - a.score); } catch (e) { console.warn('stories skipped', e); return []; } };
  // The nth story of the block. The lead is settled when it airs and its follow-ups stay on that game (with fresh numbers).
  // When the biggest story isn't a live game, each visit leads with the next of the top three, so the desk doesn't open the same way all day.
  function storyFor(L, n, fresh) {
    let list = storyRank(L); if (!list.length) return null;
    if (list[0].state !== 'live') { const k = Math.min(3, list.filter((x) => x.score >= 12).length); if (k > 1) { const t = (storyTurn.get(L.id) || 0) % k; list = list.slice(t, k).concat(list.slice(0, t), list.slice(k)); } }
    const lock = storyLock.get(L.id); if (!fresh && lock && Date.now() - lock.at < 4 * 60000) { const i = list.findIndex((x) => x.m.id === lock.id); if (i > 0) list = [list[i]].concat(list.slice(0, i), list.slice(i + 1)); }
    return list[n] || null;
  }
  const roundName = (L, st) => { const br = bracketOf(L); return st.po && br && br.curRound ? br.curRound.name : st.po === false ? consName(L, st.m) : `Week ${L.week}`; };
  function storyCard(L, st, key, back) { // (back: the matchup the desk said it would return to, and who's just kicked off)
    if (!st) return null; const m = st.m, h = T(L, m.home), a = T(L, m.away), live = st.state === 'live', done = st.state === 'done' && !st.half, wp = m.wp, hw = done ? m.hs > m.as : null;
    const team = (t, sc, won, cls) => `<div class="lede-t ${cls}${done && !won ? ' lost' : ''}" style="--c:${esc(t.color)}">${icon(t)}<b>${esc(t.name)}</b><strong data-roll="st${m.id}${cls}">${st.state === 'ahead' ? fmt(cls === 'l' ? m.hx : m.ax) : fmt(sc)}</strong></div>`;
    const arc = live ? arcOf(L, m) : null, up = live ? nextUp(L, m) : null, quiet = ['tight', 'lead', 'chase', 'early', 'lock'].includes(st.kind); // (a comeback is the headline unless something sharper is going on)
    const headline = back ? (back.on.length === 1 ? `${shortName1(back.on[0].n)} is on now` : back.on.length === 2 ? `${back.on.map((p) => shortName1(p.n)).join(' and ')} are on now` : `${back.on.length} players just kicked off`) : arc && quiet ? arc.headline : st.headline, side = arc && quiet && !back ? arc.side : st.side;
    const dayRow = !live ? '' : [arc && (back || !quiet) ? `<span style="--c:${esc(T(L, arc.side).color)}"><em>At ${esc(shortClock(arc.t))}</em>${esc(T(L, arc.side).name)} were down ${fmt(Math.abs(arc.was))}</span>` : '', up && !back ? `<span><em>Next</em>${esc(nextTxt(up))}</span>` : ''].filter(Boolean).join('');
    const tag = st.half ? 'Halfway' : live ? (onAir(L, m) ? '<i class="lede-live">LIVE</i>' : 'In progress') : done ? 'Final' : 'Coming up · projected';
    const html = `<div class="lede lede-hook k-${esc(st.kind)}"><div class="lede-hd" style="--c:${esc(T(L, side).color)}"><div class="lede-eye">${esc(roundName(L, st))} · ${tag}</div><h2>${headline.split(' ').map((w, i) => `<span style="--k:${i}">${esc(w)}</span>`).join(' ')}</h2></div>
      <div class="lede-teams">${team(h, m.hs, hw, 'l')}${team(a, m.as, hw === false, 'r')}</div>${done || st.half ? '' : `<div class="lede-bar"><i style="width:${wp}%;background:${esc(h.color)}"><b>${pctText(wp)}</b></i><i style="width:${100 - wp}%;background:${esc(a.color)}"><b>${pctText(100 - wp)}</b></i></div>`}${dayRow ? `<div class="lede-day">${dayRow}</div>` : ''}</div>`;
    return { key, matchup: m, back, rim: [h.color, a.color], title: back ? 'Back to this one' : key === 'lead' ? (live ? 'The big story now' : 'The big story') : live ? 'Also happening' : 'Also this week', html, dur: key === 'lead' ? 12000 : 10500, line: arc && quiet && !back ? `${arc.line} ${st.sub}.` : `${st.sub}.`, story: st,
      after(first) { const h2 = document.querySelector('#segBody .lede h2'); if (h2) for (let f = 96; f > 56 && h2.scrollHeight > f * 0.98 * 2 + 40; f -= 6) h2.style.fontSize = f - 6 + 'px'; // (a long one gets smaller, never a third line)
        if (first && live) dayTell(L, m);
        if (first && done) { try { localStorage.setItem(toldKey(L, m), String(toldOf(L, m) + 1)); } catch (e) { /* (private window) */ } }
        if (key === 'lead' && first) { storyLock.set(L.id, { id: m.id, at: Date.now() }); storyAired.set(L.id, { key: st.key, id: m.id, score: st.score, at: Date.now() }); } } };
  }
  // The story moved (another game took over, or the same one turned): bring the new lead in next. Only while games are
  // on, and never twice in two minutes.
  function storyCheck() {
    if (!cur || busy || !currentSeg || currentSeg.cutin || currentSeg.hold || !L_live(cur) || isChamp(cur)) return; const was = storyAired.get(cur.id), all = storyRank(cur), top = all[0]; if (!top || top.state !== 'live' || ['lock', 'early'].includes(top.kind)) return;
    // (against how the story on air stands NOW, not when it aired: another game has to be clearly bigger, and the same
    // game has to have got bigger, not just be described another way)
    const on = was && all.find((x) => x.m.id === was.id);
    if (was && (Date.now() - was.at < 120000 || top.key === was.key || top.score < (top.m.id === was.id ? was.score * 1.15 : Math.max(on ? on.score : 0, 1) * 1.25))) return;
    if (segPlan[segIdx] === 'lead') return; storyLock.delete(cur.id); storyAired.set(cur.id, { key: top.key, id: top.m.id, score: top.score, at: Date.now() });
    segPlan.splice(segIdx, 0, ...['lead', 'leadwp'].filter((k) => k === 'lead' || top.kind !== 'finish'), ...(top.kind === 'finish' ? ['leadwho'] : []));
  }
  const L_live = (L) => L.matchups.some((m) => inPlay(L, m));

  // ================================================================== the live show
  // One show across the day, not a loop: what the desk has told you (and what it said it'd come back to) is remembered,
  // a touchdown interrupts whatever's on, and the cutting speeds up or stays put with the games. (The facts behind it
  // are in desk-day.js.)
  const dayStart = () => { const n = Date.now(), p = etParts(n), h = Number(p.hour) % 24; return n - (((h + 24 - 5) % 24) * 60 + Number(p.minute)) * 60000; }; // (the desk's day turns over at 5 AM Eastern)
  const dayKey = () => new Date(dayStart() + 3600000).toISOString().slice(0, 10);
  const shortClock = (ms) => DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(ms)).replace(/\s?[AP]M$/, '');
  const shortName1 = (n) => String(n || '').replace(/\s+(jr\.?|sr\.?|ii|iii|iv|v)$/i, '').split(' ').slice(1).join(' ') || String(n || '');
  // (kept on this device, so a reload doesn't forget the day: { day, told: { 'league|week|matchup': [times] }, next: { same: { at, who, kept } } })
  const dayLog = (() => { try { const v = JSON.parse(localStorage.getItem('deskDay') || 'null'); if (v && v.told && v.next) return v; } catch (e) { /* none yet */ } return { day: '', told: {}, next: {} }; })();
  const dayUse = () => { const k = dayKey(); if (dayLog.day !== k) { dayLog.day = k; dayLog.told = {}; dayLog.next = {}; } return dayLog; };
  const daySave = () => { try { localStorage.setItem('deskDay', JSON.stringify(dayLog)); } catch (e) { /* private mode */ } };
  const dKey = (L, m) => `${L.id}|${L.week}|${m.id}`;
  const starters = (L, m) => [m.home, m.away].flatMap((id) => (L.lineups.get(id) || []).filter((p) => !p.bench));
  const gameFor = (p) => D.nfl.games.find((g) => proKey(g.home.abbr) === proKey(p.tm) || proKey(g.away.abbr) === proKey(p.tm));
  // this matchup's comeback today, and who it's waiting on
  const arcOf = (L, m) => (window.DeskDay && !m.done && inPlay(L, m) ? DeskDay.arc(m, { now: Date.now(), since: dayStart(), told: dayUse().told[dKey(L, m)] || [], name: (id) => T(L, id).name, clock: shortClock }) : null);
  const nextUp = (L, m) => (window.DeskDay && !m.done ? DeskDay.upcoming(starters(L, m).filter((p) => p.g === 'pre').map((p) => ({ n: p.n, at: (gameFor(p) || {}).date })).filter((x) => x.at), Date.now()) : null);
  const nextTxt = (u) => { const far = u.at - Date.now() > 16 * 3600000, when = far ? etClock(u.at) : shortClock(u.at), n = u.who.length; return n === 1 ? `${u.who[0]} at ${when}` : n === 2 ? `${u.who.map(shortName1).join(' and ')} at ${when}` : `${n} players at ${when}`; };
  // featured on air: remembered, along with what it's waiting for if that's still to come today
  function dayTell(L, m) {
    const d = dayUse(), k = dKey(L, m), u = nextUp(L, m); (d.told[k] = (d.told[k] || []).slice(-11)).push(Date.now());
    if (u && u.at - Date.now() < 9 * 3600000 && inPlay(L, m)) d.next[k] = { at: u.at, who: u.who.slice(0, 6), kept: false };
    daySave();
  }
  // What the desk said it was waiting for has kicked off: back to that matchup, once
  function dayReturn(L) {
    if (!L || isChamp(L) || bowlOn()) return null; const d = dayUse(), now = Date.now();
    for (const m of L.matchups) { const n = d.next[dKey(L, m)]; if (!n || n.kept || now < n.at || now - n.at > 15 * 60000 || !inPlay(L, m) || m.wp < 5 || m.wp > 95) continue;
      const on = starters(L, m).filter((p) => n.who.includes(p.n) && p.g === 'in'); if (on.length) return { m, on, n }; }
    return null;
  }
  // The matchup that's down to its final minutes, if there is one: a playoff game's before a consolation one's, closest first
  function endgameOf(L) {
    if (!window.DeskDay || !L || bowlOn()) return null;
    return L.matchups.filter((m) => decides(L, m) && DeskDay.endgame(m, starters(L, m).filter((p) => p.g !== 'post' && D.pointsLeft(p) > 0.01).map((p) => ({ frac: p.g === 'in' && p.proj ? D.pointsLeft(p) / p.proj : 1 }))))
      .sort((a, b) => isConsolation(L, a) - isConsolation(L, b) || Math.abs(a.wp - 50) - Math.abs(b.wp - 50))[0] || null;
  }
  const paceNow = () => (window.DeskDay && cur ? DeskDay.pace({ close: cur.matchups.filter((m) => inPlay(cur, m) && m.wp >= 20 && m.wp <= 80).length, nfl: D.nfl.games.filter((g) => g.state === 'in').length, live: L_live(cur) }) : 1);
  // Final minutes: stay on that matchup, going between the field, who's left and the win chance, until it's settled
  let holdTurn = 0;
  function holdSegment() {
    const m = endgameOf(cur); if (!m) { holdTurn = 0; return null; }
    const st = storyRank(cur).find((x) => x.m.id === m.id); if (!st) return null;
    const tries = [() => SEGMENTS.bigfield(cur, m), () => SEGMENTS.leadwho(cur, st), () => SEGMENTS.bigfield(cur, m), () => SEGMENTS.leadwp(cur, st)];
    for (let i = 0; i < tries.length; i++) { const seg = tries[holdTurn++ % tries.length](); if (!seg || (seg.key === 'bigfield' && !fieldFor(cur, [m]))) continue;
      seg.title = 'Final minutes'; seg.hold = true; seg.dur = seg.key === 'bigfield' ? 38000 : 11000; return seg; }
    return null;
  }
  // ---- a touchdown by one of ours: the show stops for it. First the field, the moment it's on the scoreboard; when the
  // fantasy points land (a minute or two later), the banner, what it did to the matchup, and back to what was on.
  const rxQ = []; let rxAt = 0, cutBack = null;
  // the wipe into the action and back out of it: two bands in the team's colours and the league's crest across the whole
  // set, the picture changing while it's covered
  async function stinger(color, swap) {
    const el = $('stgr'); if (!el || reduceMotion()) return swap();
    // (with the stadium up, the picture itself is about to change: a wipe on top of that was two cuts at once)
    if (setOn()) { busy = true; document.body.classList.add('away'); M.sting('bump'); await sleep(330); busy = false; try { swap(); } finally { setTimeout(() => { if (!busy) document.body.classList.remove('away'); }, 400); } return; }
    busy = true; el.style.setProperty('--c', color); el.querySelector('img').src = leagueCrest(cur); el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); M.sting('bump');
    await sleep(430); busy = false; swap(); setTimeout(() => el.classList.remove('go'), 700);
  }
  function cutTo(seg, ms, next) { // show this now; what it interrupted is kept for backToShow
    if (!(currentSeg && currentSeg.cutin)) cutBack = currentSeg && !currentSeg.hold ? { L: cur, seg: currentSeg, left: segDur - (Date.now() - segStarted) } : null;
    seg.cutin = true; clearTimeout(segTimer); showSegment(seg, true); segStarted = Date.now(); segDur = ms; segTimer = setTimeout(next || backToShow, ms);
  }
  function backToShow() {
    clearTimeout(segTimer); if (busy) { segTimer = setTimeout(backToShow, 1000); return; }
    const b = cutBack; cutBack = null;
    if (!b || b.L !== cur || !b.seg.key || b.left < 4000 || !SEGMENTS[b.seg.key] || b.seg.key === 'bigfield') return nextSegment();
    if (REPLAYS.has(b.seg.key)) { segPlan.splice(segIdx, 0, b.seg.key); lastPick = null; return nextSegment(); } // (a time-lapse starts over)
    let seg = NO_REFRESH.has(b.seg.key) ? Object.assign({}, b.seg) : null; if (!seg) { try { seg = rebuildSegment(b.seg); } catch (e) { seg = null; } } if (!seg) return nextSegment();
    seg.title = b.seg.title; seg.line = b.seg.line;
    stinger('var(--accent)', () => { showSegment(seg, true); segStarted = Date.now(); segDur = Math.max(7000, b.left); segTimer = setTimeout(nextSegment, segDur); });
  }
  // which of this league's matchups a play matters to most: still in doubt, a playoff game first
  // How much a matchup matters, across both leagues: the title game, then a playoff game, then the regular season, and a
  // consolation game last; a close one a little more, a decided one less. A touchdown goes to the one that matters most.
  const gameWeight = (L, m) => (!m ? 0 : (m.bowl ? 50 : titleOf(L, m.home, m.away) ? 100 : isConsolation(L, m) ? 10 : playoffPairs(L) ? 60 : 40) + Math.max(0, 20 - Math.abs(m.wp - 50) * 0.4) - (m.done ? 30 : 0));
  const tdGame = (L, ids) => L.matchups.filter((m) => m.away != null && (ids.includes(m.home) || ids.includes(m.away))).sort((a, b) => gameWeight(L, b) - gameWeight(L, a))[0] || null;
  const rxGame = (L, ids) => L.matchups.filter((m) => inPlay(L, m) && m.wp >= 4 && m.wp <= 96 && (ids.includes(m.home) || ids.includes(m.away))).sort((a, b) => gameWeight(L, b) - gameWeight(L, a))[0] || null;
  const payoffOn = () => !!(currentSeg && (currentSeg.key === 'payoff' || currentSeg.key === 'tdround') && currentSeg.cutin && Date.now() - segStarted < segDur - 400); // (what a touchdown did gets its full time: whatever's next waits)
  function reactNow() {
    const now = Date.now(); while (rxQ.length && now - rxQ[0].at > 25000) rxQ.shift();
    if (!rxQ.length || busy || payoffOn() || bowlOn() || reduceMotion() || now - rxAt < 45000) return false;
    const gm = (t) => rxGame(cur, t.who.filter((w) => w.L === cur).map((w) => w.teamId)), can = rxQ.filter(gm).sort((a, b) => gameWeight(cur, gm(b)) - gameWeight(cur, gm(a))); if (!can.length) return false; // (two on the scoreboard together: the one that matters most is shown, the rest are named)
    const t = can[0], also = can.slice(1); for (const x of can) rxQ.splice(rxQ.indexOf(x), 1); const mine = t.who.filter((w) => w.L === cur), m = rxGame(cur, mine.map((w) => w.teamId)), seg = SEGMENTS.bigfield(cur, m); if (!seg) return false;
    const names = [...new Set(mine.map((w) => w.p.n))], fans = [...new Set(mine.map((w) => T(cur, w.teamId).name))];
    rxAt = now; seg.title = 'Touchdown'; seg.line = `Touchdown ${t.team.name}: ${listTxt(names, 3)}, for ${listTxt(fans, 3)}. The points are on their way.${also.length ? ` There’s another for ${listTxt([...new Set(also.map((x) => x.team.name))], 3)} too.` : ''}`;
    M.sting('dev'); if (M.pulse) M.pulse(0.2); tintSet(T(cur, mine[0].teamId).color, false); clearTimeout(segTimer); stinger(T(cur, mine[0].teamId).color, () => cutTo(seg, 15000)); return true;
  }
  // ---- several touchdowns at once: the one that matters most gets the stadium, then one board has all of them, a row for
  // each matchup they moved. Every one of them is on it, so none waits its turn and turns up minutes late.
  const isTd = (x) => (x.story ? x.type === 'score' && x.impacts.length > 0 : !!(x.ev && TD_FX_KINDS.has(x.ev.kind) && x.ev.team && x.ev.league && x.ev.matchup));
  const tdList = (x) => (x.story ? x.impacts.map((im) => ({ L: im.L, m: im.m, teamId: im.teamId, players: im.players.map((p) => ({ name: p.name, pid: p.pid, pro: p.pro, pos: p.pos })), pts: Number(im.delta) || 0, was: im.wpPrev })) : [{ L: x.ev.league, m: x.ev.matchup, teamId: x.ev.team.id, players: [{ name: x.ev.player, pid: x.ev.pid, pro: x.ev.pro, pos: x.ev.pos }], pts: Number(x.ev.delta) || 0, was: null }]).filter((t) => t.m && t.L.teams[t.teamId]).map((t) => ({ ...t, m: t.L.matchups.find((m) => m.id === t.m.id) || t.m, play: x, at: tsOf(x.story ? x : x.ev) }));
  // ---- touchdowns a league hasn't had its celebration for yet: they counted over there while the show was over here (or the
  // same play mattered more in the other league). They're kept, and going over there starts with them.
  const missedTds = [], OWED_MS = 20 * 60000;
  const owe = (tds) => { for (const t of tds) if (!missedTds.some((o) => o.L === t.L && o.teamId === t.teamId && o.play === t.play)) missedTds.push(t); };
  const owedFor = (L) => { for (let i = missedTds.length - 1; i >= 0; i--) if (Date.now() - missedTds[i].at > OWED_MS) missedTds.splice(i, 1); if (reduceMotion()) return []; return missedTds.map((t) => ({ ...t, late: true, m: t.L.matchups.find((m) => m.id === t.m.id) })).filter((t) => t.L === L && t.m && !t.m.done); };
  const paid = (L) => { for (let i = missedTds.length - 1; i >= 0; i--) if (missedTds[i].L === L) missedTds.splice(i, 1); };
  const agoTxt = (at) => { const n = Math.round((Date.now() - at) / 60000); return n < 2 ? 'Moments ago' : `${n} minutes ago`; };
  // (one that only counts in the other league, in a game with little riding on it: no trip over there just for that)
  function setAsideTds() { if (lock !== 'auto') return; for (const Q of [storyQ, breakingQ]) for (let i = Q.length - 1; i >= 0; i--) if (isTd(Q[i])) { const t = tdList(Q[i]); if (t.length && !t.some((x) => x.L === cur) && Math.max(...t.map((x) => gameWeight(x.L, x.m))) < 45) { owe(t); Q.splice(i, 1); } } }
  function waitingTds() { const out = []; for (const Q of [storyQ, breakingQ]) for (let i = Q.length - 1; i >= 0; i--) if (isTd(Q[i]) && !deferred(Q[i])) out.push(Q.splice(i, 1)[0]); return out; }
  function tdRows(tds) {
    const rows = new Map(); for (const t of tds) { const k = t.L.id + '|' + t.m.id; if (!rows.has(k)) rows.set(k, { L: t.L, m: t.m, tds: [] }); rows.get(k).tds.push(t); }
    for (const w of rows.values()) { const m = w.m, s = m.series || [], got = (id) => w.tds.filter((t) => t.teamId === id).reduce((n, t) => n + t.pts, 0), gh = got(m.home), ga = got(m.away); let i = s.length - 1; // (from the last point before any of these landed)
      const late = w.tds.some((t) => t.late) ? Math.min(...w.tds.map((t) => t.at)) - 30000 : 0; if (late) while (i >= 0 && s[i].t > late) i--; else while (i >= 0 && ((gh > 0 && s[i].hs > m.hs - gh * 0.8) || (ga > 0 && s[i].as > m.as - ga * 0.8))) i--;
      const p = i >= 0 && (late || Date.now() - (s[i + 1] || s[i]).t < 12 * 60000) ? s[i] : null, one = w.tds.find((t) => t.was != null); w.was = p ? p.wp : one ? (one.teamId === m.home ? one.was : 100 - one.was) : m.wp;
      w.took = p && (p.hs - p.as) * (m.hs - m.as) < 0 ? (m.hs > m.as ? m.home : m.away) : null; w.d = m.wp - w.was; }
    const rank = (w) => gameWeight(w.L, w.m) + (w.took ? 15 : 0) + Math.min(12, Math.abs(w.d)) + (w.L === cur ? 18 : 0);
    return [...rows.values()].sort((a, b) => rank(b) - rank(a));
  }
  function tdRoundSegment(rows) {
    const shown = rows.slice(0, 4), rest = rows.slice(4), both = new Set(rows.map((w) => w.L)).size > 1, n = new Set(rows.flatMap((w) => w.tds.map((t) => t.play))).size;
    const chip = (L, t) => { const p = t.players[0] || {}; return `<div class="tr-p" style="--c:${esc(T(L, t.teamId).color)}">${p.pid != null || p.pro ? headshot(p.pid, p.pro, 'tr-hs') : ''}<b>${esc(t.players.slice(0, 2).map((x) => (t.players.length > 1 ? lastName(x.name) : x.name)).join(' + '))}</b>${t.pts > 0 ? `<em>+${fmt(t.pts)}</em>` : ''}</div>`; };
    const side = (w, id, sc, cls) => { const t = T(w.L, id), mine = w.tds.filter((x) => x.teamId === id); return `<div class="tr-t ${cls}" style="--c:${esc(t.color)}">${icon(t)}<div><b>${esc(t.name)}</b><div class="tr-ps">${mine.slice(0, 2).map((x) => chip(w.L, x)).join('')}${mine.length > 2 ? `<div class="tr-p"><b>+${mine.length - 2} more</b></div>` : ''}</div></div><strong>${fmt(sc)}</strong></div>`; };
    const html = `<div class="tr n${shown.length}">${shown.map((w, i) => { const m = w.m, h = T(w.L, m.home), a = T(w.L, m.away), up = m.wp >= w.was; return `<div class="tr-r" style="--k:${i}"><div class="tr-top">${side(w, m.home, m.hs, 'l')}<div class="tr-mid"><small>${esc(w.took != null ? 'New leader' : both ? shortName(w.L) : 'To win')}</small><b>${esc(w.took != null ? T(w.L, w.took).name : Math.abs(w.d) < 1 ? pctText(Math.max(m.wp, 100 - m.wp)) : `${Math.round(up ? w.was : 100 - w.was)}% → ${pctText(up ? m.wp : 100 - m.wp)}`)}</b></div>${side(w, m.away, m.as, 'r')}</div>
      <div class="lede-bar tr-bar" data-wp="${m.wp}"><i style="width:${w.was}%;background:${esc(h.color)}"><b>${pctText(m.wp)}</b></i><i style="width:${100 - w.was}%;background:${esc(a.color)}"><b>${pctText(100 - m.wp)}</b></i></div></div>`; }).join('')}${rest.length ? `<div class="tr-more">Also: ${esc(listTxt(rest.flatMap((w) => w.tds.map((t) => `${lastName((t.players[0] || {}).name || '')} for ${T(w.L, t.teamId).name}`)), 4))}</div>` : ''}</div>`;
    const lead = rows[0], nm = [...new Set(rows.flatMap((w) => w.tds.map((t) => (t.players[0] || {}).name)).filter(Boolean))];
    return { key: 'tdround', rim: [T(lead.L, lead.m.home).color, T(lead.L, lead.m.away).color], title: `${n} touchdowns`, html, dur: 12000 + 2500 * shown.length, line: `${listTxt(nm, 4)} ${nm.length > 2 ? 'all ' : nm.length > 1 ? 'both ' : ''}scored.${lead.took != null ? ` ${T(lead.L, lead.took).name} take the lead.` : ''}`,
      after() { setTimeout(() => document.querySelectorAll('.tr-bar').forEach((b) => { const w = Number(b.dataset.wp), x = b.querySelectorAll('i'); if (x.length === 2) { x[0].style.width = w + '%'; x[1].style.width = 100 - w + '%'; } }), 1200); } };
  }
  async function playTds(items, late) { // (late: ones this league is owed, kept from while the show was in the other one)
    busy = true; stopRecap(); let tds = items.flatMap(tdList).concat(late || []); if (!tds.length) { busy = false; return; }
    if (lock === 'auto') { const to = tdRows(tds)[0].L; if (to !== cur) { busy = false; await handoff(to, { held: true }); busy = true; } } // (to the league with the game that matters most)
    try {
      const rows = tdRows(tds), top = rows.find((w) => w.L === cur) || rows[0], main = top.tds.slice().sort((a, b) => b.pts - a.pts)[0], more = tds.filter((t) => t.play !== main.play), nm = (t) => `${lastName((t.players[0] || {}).name || '')}${t.pts > 0 ? ' +' + fmt(t.pts) : ''} (${T(t.L, t.teamId).name})`;
      const scorers = tds.filter((t) => t.play === main.play && t.L === main.L).sort((a, b) => (b === main) - (a === main)), all = tds.every((t) => t.late), who = (main.players[0] || {}).name || 'A touchdown', alone = rows.length === 1 && !more.length;
      paid(main.L); if (lock === 'auto') owe(tds.filter((t) => t.L !== main.L)); // (the other league's get their own when the show's over there)
      if (all) lastTdFx = 0;
      await tdTakeover({ L: main.L, m: main.m, ago: main.late ? agoTxt(main.at) : '', scorers: scorers.map((t) => ({ teamId: t.teamId, pts: t.pts })), players: main.players, also: more.slice(0, 3).map(nm), quick: true, line: all ? `While we were away: ${who} scored for ${T(main.L, main.teamId).name}${alone ? '.' : ', and that’s not the only one.'}` : `${who} scores for ${T(main.L, main.teamId).name}${alone ? '.' : ', and that’s not the only one.'}` });
      for (const w of rows) tdJust.set(w.L.id + '|' + w.m.id, Date.now());
      // (a lead change these caused is on the board itself)
      for (let i = breakingQ.length - 1; i >= 0; i--) { const e = breakingQ[i].ev; if (e && e.kind === 'lead_change' && e.matchup && rows.slice(0, 4).some((w) => w.L === e.league && w.m.id === e.matchup.id && w.took != null)) breakingQ.splice(i, 1); }
      lastBreakingAt = Date.now(); busy = false;
      if (alone) { payoff(main.L, scorers.flatMap((t) => t.players.slice(0, 2).map((p, i) => ({ teamId: t.teamId, name: p.name, pid: p.pid, pro: p.pro, pts: i ? 0 : t.pts, since: t.at }))), main.m); return; }
      const seg = tdRoundSegment(rows); if (all) seg.title = 'While we were away'; cutTo(seg, seg.dur);
    } catch (e) { console.warn('touchdowns', e); } finally { busy = false; }
  }
  // What it did: the points that just landed, and the win chance moving from where it was
  function payoffSegment(L, m, who) {
    // (measured from the last point before these points were in the scorer's total; if the total hasn't got them yet, not at all)
    const s = m.series || [], tid = who[0].teamId, tot = (p) => (tid === m.home ? p.hs : p.as), got = who.filter((w) => w.teamId === tid).reduce((t, w) => t + (w.pts || 0), 0); let i = s.length - 1; while (i >= 0 && (who[0].since ? s[i].t > who[0].since - 30000 : tot(s[i]) > tot(m) - Math.max(1, got * 0.8))) i--;
    const was = i >= 0 && (who[0].since || Date.now() - (s[i + 1] || s[i]).t < 12 * 60000) ? s[i] : null, h = T(L, m.home), a = T(L, m.away); if (!was || (was.hs === m.hs && was.as === m.as)) return null;
    const d = tid === m.home ? m.wp - was.wp : was.wp - m.wp, up = tid, U = T(L, up), pct = (p) => (up === m.home ? p : 100 - p), gap = gapOf(m.hs, m.as), ld = m.hs > m.as ? m.home : m.away, me = who[0].teamId;
    const state = gap < 0.05 ? 'Dead level' : `${ld === me ? 'Up' : 'Still down'} ${fmt(gap)}`, before = gapOf(was.hs, was.as), wasLd = was.hs > was.as ? m.home : m.away, took = gap >= 0.05 && ld === me && (before < 0.05 || wasLd !== me), head = took ? `In front by ${fmt(gap)}` : state;
    const side = (t, sc, w0, cls) => `<div class="bf-t ${cls}" style="--c:${esc(t.color)}">${icon(t)}<span><b>${esc(t.name)}</b><em>was ${fmt(w0)}</em></span><strong>${fmt(sc)}</strong></div>`;
    const html = `<div class="pay"><div class="bf-top">${side(h, m.hs, was.hs, 'l')}${side(a, m.as, was.as, 'r')}</div>
      <div class="pay-mid"><div class="pay-who">${who.slice(0, 3).map((w) => `<div style="--c:${esc(T(L, w.teamId).color)}">${w.pid != null ? headshot(w.pid, w.pro, 'pay-hs') : ''}<span><b>${esc(w.name)}</b><em>${esc(T(L, w.teamId).name)}</em></span>${w.pts > 0 ? `<strong>+${fmt(w.pts)}</strong>` : ''}</div>`).join('')}</div>
      <div class="pay-hd" style="--c:${esc(T(L, me).color)}"><small style="--c:${esc(T(L, me).color)}">${esc(T(L, me).name)}</small><h2>${esc(head)}</h2><p>${d >= 0.5 ? `${pctText(pct(was.wp))} <i>→</i> <b>${pctText(pct(m.wp))}</b> to win` : `<b>${pctText(pct(m.wp))}</b> to win`}</p></div></div>
      <div class="lede-bar pay-bar"><i style="width:${was.wp}%;background:${esc(h.color)}"><b>${pctText(m.wp)}</b></i><i style="width:${100 - was.wp}%;background:${esc(a.color)}"><b>${pctText(100 - m.wp)}</b></i></div></div>`;
    return { key: 'payoff', matchup: m, rim: [h.color, a.color], title: 'What it did', html, dur: 15000, line: `${who.map((w) => w.name).slice(0, 2).join(' and ')}: ${T(L, me).name} ${gap < 0.05 ? 'draw level' : ld === me ? `lead by ${fmt(gap)}` : `are down ${fmt(gap)}`}, ${pctText(me === m.home ? m.wp : 100 - m.wp)} to win.`,
      after() { setTimeout(() => { const x = document.querySelectorAll('.pay-bar i'); if (x.length === 2) { x[0].style.width = m.wp + '%'; x[1].style.width = 100 - m.wp + '%'; } }, 900); } };
  }
  function payoff(L, who, at) { // (at: the matchup the celebration was for)
    if (L !== cur || !who.length) return false; const m = at ? L.matchups.find((x) => x.id === at.id && inPlay(L, x) && x.wp >= 1 && x.wp <= 99) : rxGame(L, who.map((w) => w.teamId)); if (!m) return false; const mine = who.filter((w) => w.teamId === m.home || w.teamId === m.away), seg = payoffSegment(L, m, mine); if (!seg) return false;
    cutTo(seg, 15000 + 1500 * Math.min(2, mine.length - 1)); return true;
  }
  // ---- sign-off: once the day's last game has been over a few minutes, how it came out, the play of the day, what's next
  let lastLiveNfl = 0;
  function signOffCards() {
    const since = dayStart(), res = [], po = [], cards = [];
    for (const L of leagues) { if (!L.matchups.length || (lock !== 'auto' && lock !== L.id)) continue;
      const pairs = playoffPairs(L), ms = L.matchups.filter((m) => begun(L, m) && (!pairs || isPlayoffM(L, m) || !L.matchups.some((x) => begun(L, x) && isPlayoffM(L, x)))), br = bracketOf(L), nr = br && br.curRound ? br.rounds[br.curRound.index + 1] : null, two = br && br.curRound && br.curRound.weeks.some((w) => w > L.week);
      for (const m of ms) po.push({ L, m, w: pairs ? 1.5 : 1, events: L.events || [] });
      const done = ms.filter((m) => settled(L, m)).sort((a, b) => gapOf(a.hs, a.as) - gapOf(b.hs, b.as)), open = ms.filter((m) => !settled(L, m)).sort((a, b) => Math.abs(a.wp - 50) - Math.abs(b.wp - 50));
      for (const m of done.slice(0, 3)) { const w = m.hs >= m.as ? m.home : m.away, l = w === m.home ? m.away : m.home; res.push({ L, id: w, t: `${T(L, w).name}`, s: `${Math.abs(m.hs - m.as) < 0.005 ? 'level with' : two ? 'lead' : 'beat'} ${T(L, l).name}, ${fmt(Math.max(m.hs, m.as))}–${fmt(Math.min(m.hs, m.as))}${pairs && !isPlayoffM(L, m) ? '' : two ? ', one week to go' : pairs && nr ? `. On to the ${nr.name.toLowerCase()}` : pairs && br && br.curRound && !nr ? '. Champions' : ''}` }); }
      for (const m of open.slice(0, Math.max(0, 3 - done.length))) { const w = m.hs >= m.as ? m.home : m.away, l = w === m.home ? m.away : m.home, u = nextUp(L, m), g = gapOf(m.hs, m.as); res.push({ L, id: w, t: T(L, w).name, s: `${g < 0.05 ? 'level with' : `up ${fmt(g)} on`} ${T(L, l).name}${u ? `. Next: ${nextTxt(u)}` : ''}` }); } }
    if (!res.length) return null;
    const b = window.DeskDay ? DeskDay.playOfDay(po, { since, moments: DeskStory.moments, kinds: TD_KIND }) : null, nx = nextSlate();
    cards.push({ k: 'How it stands', rows: res.slice(0, 4).map((x) => ({ L: x.L, id: x.id, b: x.t, s: x.s })) });
    if (b) cards.push({ k: 'Play of the day', rows: [{ L: b.L, id: b.id, pid: b.e.player_id, pro: b.e.pro_team, b: b.e.player_name, s: `${TD_KIND[b.e.kind]}${b.e.delta > 0 ? `, +${fmt(b.e.delta)}` : ''}. ${T(b.L, b.id).name} went from ${pctText(b.was)} to ${pctText(b.was + b.d)}.` }] });
    if (nx) { const wait = leagues.flatMap((L) => L.matchups.filter((m) => !m.done && (!playoffPairs(L) || isPlayoffM(L, m))).flatMap((m) => starters(L, m))).filter((p) => { const g = gameFor(p); return g && Math.abs(g.date - nx.at) < 20 * 60000; }).length; cards.push({ k: 'What’s next', rows: [{ b: etClock(nx.at), s: wait ? `${wait} of our starters in ${nx.at - Date.now() < 7 * 86400000 ? 'that window' : 'it'}` : 'The next kickoff' }] }); }
    return cards;
  }
  async function signOff(test) {
    const cards = signOffCards(), el = $('coldOpen'); if (!el || !cards || busy || reduceMotion()) return false;
    if (!test) { try { localStorage.setItem('deskSignOff', dayKey()); } catch (e) { /* private mode */ } }
    const pro = voice(cur) === 'pro'; busy = true; stopRecap();
    el.querySelector('.co-day').textContent = `${etParts(dayStart() + 3600000).weekday.toUpperCase()} · WEEK ${cur.week}`; el.querySelector('.co-title').textContent = pro ? 'THAT’S THE DAY' : 'THAT’S A WRAP';
    el.querySelector('.co-lines').innerHTML = `<div class="sgn">${cards.map((c, i) => `<section style="animation-delay:${2.2 + i * 2.6}s"><h3>${esc(c.k)}</h3>${c.rows.map((x) => `<p${x.L ? ` style="--c:${esc(T(x.L, x.id).color)}"` : ''}>${x.pid != null ? headshot(x.pid, x.pro, 'sgn-hs') : x.L ? icon(T(x.L, x.id)) : ''}<span><b>${esc(x.b)}</b>${esc(x.s)}</span></p>`).join('')}</section>`).join('')}</div>`;
    el.classList.remove('out'); el.classList.add('show', 'bye'); M.sting('open'); if (setOn()) { DeskSet.quiet(0); DeskSet.shot('blimp'); }; say(pro ? 'That’s the day. Here’s how it came out.' : 'That’s a wrap on today. Here’s how it went.');
    await sleep(19000 + 2500 * Math.max(0, cards.length - 2)); el.classList.add('out'); await sleep(700); el.classList.remove('show', 'out', 'bye'); el.querySelector('.co-lines').innerHTML = ''; busy = false; if (setOn() && currentSeg) setScene(currentSeg, true); return true;
  }
  // Every second: a touchdown waiting to be shown, the open before the day's first kickoff, the sign-off after its last game
  function liveShow() {
    const now = Date.now(), g = D.nfl.games; if (g.some((x) => x.state === 'in')) lastLiveNfl = now; if (!cur || busy || kickRunning || bowlOn()) return;
    if (reactNow()) return;
    if (currentSeg && !currentSeg.cutin && now - segStarted > 8000) { const im = introNext(cur); if (im) { const L = cur; clearTimeout(segTimer); introShow(L, im.m, im.w).finally(() => { if (cur === L) nextSegment(); }); return; } }
    const r2 = currentSeg && !currentSeg.cutin && now - segStarted > 6000 && !REPLAYS.has(currentSeg.key) && !/^lead/.test(currentSeg.key) ? dayReturn(cur) : null;
    if (r2) { dayUse().next[dKey(cur, r2.m)].kept = true; daySave(); const st = storyRank(cur).find((x) => x.m.id === r2.m.id), seg = st && storyCard(cur, st, 'lead', r2); if (seg) { clearTimeout(segTimer); stinger(T(cur, r2.m.home).color, () => cutTo(seg, 12000)); return; } }
    const at = Math.min(...g.map((x) => x.date).filter((x) => x > dayStart() && x < dayStart() + 86400000)), seen = (k) => { try { return localStorage.getItem(k) === dayKey(); } catch (e) { return true; } };
    if (isFinite(at) && now > at - 20 * 60000 && now < at - 2 * 60000 && now - deskStart > 60000 && !seen('deskOpenShow')) { try { localStorage.setItem('deskOpenShow', dayKey()); } catch (e) { return; } coldOpen(true); return; }
    if (lastLiveNfl && now - lastLiveNfl > 4 * 60000 && now - lastLiveNfl < 40 * 60000 && !g.some((x) => x.state === 'in' || (x.state === 'pre' && x.date - now < 4 * 3600000)) && !storyQ.length && !breakingQ.length && !seen('deskSignOff')) { if (!signOffCards()) lastLiveNfl = 0; else signOff(); }
  }
  // The drive (of any on now) with a starter from one of these matchups in it: the one on offense first
  function fieldFor(L, ms) {
    const ids = new Set(ms.map((m) => m.id)), mine = (x) => x.L.id === L.id && ids.has(x.m.id), ds = liveDrives();
    return ds.find((d) => d.offP.some(mine)) || ds.find((d) => d.defP.some(mine)) || null;
  }
  // Which matchup gets the full-screen field: the lead story's if one of its players is out there, else the closest one with one
  function fieldPick(L) {
    const open = L.matchups.filter((m) => inPlay(L, m) && m.wp >= 8 && m.wp <= 92); if (!open.length || !D.nfl.games.some((g) => g.state === 'in')) return null;
    const ld = storyFor(L, 0), order = open.sort((a, b) => (ld && b.id === ld.m.id) - (ld && a.id === ld.m.id) || isConsolation(L, a) - isConsolation(L, b) || Math.abs(a.wp - 50) - Math.abs(b.wp - 50));
    for (const m of order) { const d = fieldFor(L, [m]); if (d) return { m, d }; } return null;
  }
  // What just moved this matchup: the points that came in over the last few minutes, and how far the win % went with them
  function fieldCredit(L, m) {
    const now = Date.now(), got = []; for (const id of [m.home, m.away]) for (const p of L.lineups.get(id) || []) { if (p.bench) continue; const x = ptsDelta.get(L.id + ':' + p.id); if (x && now - x.t < 4 * 60000) got.push({ id, p, d: x.d }); }
    got.sort((x, y) => Math.abs(y.d) - Math.abs(x.d)); const s = m.series, was = s.length ? s.filter((p) => p.t < now - 5 * 60000).pop() : null, d = was ? m.wp - was.wp : 0, up = T(L, d >= 0 ? m.home : m.away);
    const pts = got.slice(0, 2).map((x) => `<span style="--c:${esc(T(L, x.id).color)}"><b>${esc(x.p.n)}</b> ${x.d > 0 ? '+' : '−'}${fmt(Math.abs(x.d))}</span>`).join('');
    const mv = Math.abs(d) >= 1 ? `<span style="--c:${esc(up.color)}"><b>${esc(up.name)}</b> +${Math.round(Math.abs(d))}% in 5 minutes</span>` : '';
    return pts + mv || '<span class="q">Points land here as they come in</span>';
  }
  // The field lives in the corner all game. It takes the main screen only when a drive could decide a matchup, right
  // when that happens (never over a headline, and at most every four minutes), then goes back to the corner
  function fieldCheck() {
    if (!cur || busy || !currentSeg || currentSeg.key === 'bigfield' || /^(lead|champ.*)$/.test(currentSeg.key) || REPLAYS.has(currentSeg.key) || Date.now() - segStarted < 8000 || Date.now() - bigFieldAt < 4 * 60000 || currentSeg.cutin || currentSeg.hold) return;
    const f = fieldPick(cur); if (!f || !(f.d.poLine || f.d.onLine || (f.d.red && f.m.wp >= 25 && f.m.wp <= 75))) return;
    const st = storyRank(cur).find((x) => x.m.id === f.m.id); if (!st || !(st.played >= 0.5) || !decides(cur, f.m)) return; // (with half the points still to come, no one drive decides it)
    clearTimeout(segTimer); segPlan.splice(segIdx, 0, 'bigfield'); nextSegment();
  }
  // The calmer look (soft stadium behind anything to read, the new spotlight): on; ?calm=off shows the one before it.
  const CALM = !/[?&]calm=off/.test(location.search); if (CALM) document.documentElement.dataset.calm = 'on';
  const spotlightOld = (L, forced) => {
      const live = L.matchups.some((x) => inPlay(L, x));
      const ms = L.matchups.slice().sort((a, b) => (live ? heat(b) - heat(a) : drama(b) - drama(a)));
      if (!ms.length) return null;
      // never the same game twice in a row (unless it's the only one)
      const pickable = ms.filter((x) => x.id !== lastSpot.get(L.id));
      const pool = pickable.length ? pickable : ms;
      const m = forced || (live ? pool[0] : pool[spotlightTurn++ % Math.min(pool.length, 2)]);
      if (!forced) { lastShown.set(m.id, Date.now()); lastSpot.set(L.id, m.id); }
      const h = T(L, m.home), a = T(L, m.away);
      const leadH = m.wp >= 50, P = Math.round(Math.max(m.wp, 100 - m.wp)), notYet = !m.done && !begun(L, m);
      // Each side's key players right now: anyone on the field first, then
      // who's up next (with their kickoff), then the best finished scores --
      // so the panel is never empty between game windows.
      const kickOf = (tm) => { const g = D.nfl.games.find((x) => x.home.abbr === tm || x.away.abbr === tm); return g ? new Date(g.date).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }) : ''; };
      const playersOn = (id) => {
        const p = L.lineups.get(id); if (!p) return '';
        const st = p.filter((x) => !x.bench);
        const on = st.filter((x) => x.g === 'in').sort((x, y) => y.pts - x.pts);
        const next = st.filter((x) => x.g === 'pre').sort((x, y) => y.proj - x.proj);
        const done = st.filter((x) => x.g === 'post').sort((x, y) => y.pts - x.pts);
        const rows = on.slice(0, 3).map((x) => ({ x, tag: '<span class="live">LIVE</span>', val: fmt(x.pts) }));
        for (const x of next) { if (rows.length >= 3) break; const k = kickOf(x.tm); rows.push({ x, tag: '<span class="up">NEXT</span>', val: `<small>${k ? esc(k) + ' · ' : ''}proj</small> ${fmt(x.proj)}` }); }
        for (const x of done) { if (rows.length >= 3) break; rows.push({ x, tag: '<span class="fin">FINAL</span>', val: fmt(x.pts) }); }
        return rows.map(({ x, tag, val }) => `<div class="pl"><span>${headshot(x.id, x.tm, 'hs-sm')}${tag}${esc(x.n)}<em>${esc(x.pos)} · ${esc(x.tm || '')}</em></span><b>${val}</b></div>`).join('') +
          `<div class="pl" style="background:transparent;color:var(--muted)"><span>${next.length} still to play</span><span>${on.length} on the field</span></div>`;
      };
      const hasPlayers = L.lineups.size > 0;
      const sit = gameSituation(L, m, h, a);
      const html = `
        ${sit ? `<div class="sit-tag ${sit.cls}"><b>${esc(sit.tag)}</b><span>${tagNote(sit.note)}</span></div>` : ''}
        <div class="big-vs">
          <div class="tm-big" style="--c:${esc(h.color)}">${icon(h)}<div style="min-width:0"><div class="nm" style="font-size:${nameSize(h.name)}px">${esc(h.name)}</div><div class="sc" data-roll="${esc(m.id)}h">${fmt(m.hs)}</div><div class="px">Projected ${fmt(m.hx)}${m.leg && m.leg.left ? ' this week' : ''}</div></div></div>
          <div class="mid-wp"><div class="p" style="color:${esc(leadH ? h.color : a.color)}">${pctText(Math.max(m.wp, 100 - m.wp))}</div><div class="l">${m.done ? 'Final' : notYet ? 'Pregame odds' : 'Win probability'}</div></div>
          <div class="tm-big r" style="--c:${esc(a.color)}">${icon(a)}<div style="min-width:0"><div class="nm" style="font-size:${nameSize(a.name)}px">${esc(a.name)}</div><div class="sc" data-roll="${esc(m.id)}a">${fmt(m.as)}</div><div class="px">Projected ${fmt(m.ax)}${m.leg && m.leg.left ? ' this week' : ''}</div></div></div>
        </div>
        ${(() => { const hh = sit && sit.cls === 'rematch' ? '' : h2h(L, m.home, m.away); return hh ? `<div class="h2h">${esc(hh)}</div>` : ''; })()}
        <canvas class="chart" id="spotChart" style="height:${hasPlayers ? 168 : 310}px;margin-top:10px"></canvas>
        ${hasPlayers ? `<div class="onfield"><div><h4>${esc(h.name)}</h4>${playersOn(m.home)}</div><div><h4 style="text-align:right">${esc(a.name)}</h4>${playersOn(m.away)}</div></div>` : ''}`;
      const ldr = leadH ? h : a, trl = leadH ? a : h;
      const gap = gapOf(m.hs, m.as).toFixed(1);
      const lines = notYet ? (voice(L) === 'pro' ? [
        `${h.name} and ${a.name} haven’t kicked off yet. The model has ${ldr.name} at ${pctText(Math.max(m.wp, 100 - m.wp))} going in.`,
        `Projections for this one: ${h.name} ${fmt(m.hx)}, ${a.name} ${fmt(m.ax)}. ${ldr.name} are the pregame favorite.`,
      ] : [
        `${h.name} vs ${a.name} hasn’t started yet. ${ldr.name} are ${pctText(Math.max(m.wp, 100 - m.wp))} favorites on paper.`,
        `No points yet! Projections say ${h.name} ${fmt(m.hx)}, ${a.name} ${fmt(m.ax)}. We’ll see.`,
      ]) : voice(L) === 'pro' ? [
        aheadLine(m, ldr, trl, true),
        `Our featured game: ${h.name} ${fmt(m.hs)}, ${a.name} ${fmt(m.as)}. The model likes ${ldr.name} at ${pctText(Math.max(m.wp, 100 - m.wp))}.`,
        `Started at ${Math.round(m.pre >= 50 ? m.pre : 100 - m.pre)}% for ${m.pre >= 50 ? h.name : a.name}. Right now it’s ${ldr.name}, ${pctText(Math.max(m.wp, 100 - m.wp))}.`,
        `${gap} points separate ${h.name} and ${a.name}. Projections: ${fmt(m.hx)} to ${fmt(m.ax)}.`,
      ] : [
        aheadLine(m, ldr, trl, false),
        `${h.name} ${fmt(m.hs)}, ${a.name} ${fmt(m.as)}. ${m.done ? 'All done!' : 'Still anybody’s game? Kinda.'}`,
        `This one started ${Math.round(m.pre >= 50 ? m.pre : 100 - m.pre)}% ${m.pre >= 50 ? h.name : a.name}. Now it’s ${ldr.name} at ${pctText(Math.max(m.wp, 100 - m.wp))}. Drama!`,
        `Only ${gap} points between ${h.name} and ${a.name}. Somebody pass the chips.`,
      ];
      return { key: 'spotlight', matchup: m, rim: [h.color, a.color], title: Lines.segmentTitle('spotlight', voice(L)), html, dur: 20000, line: sit && !notYet && Math.random() < 0.75 ? sit.line : lines[Math.floor(Math.random() * lines.length)],
        after() { drawChart($('spotChart'), m, h, a); } };
    };
  // ---- the weather at our own stadiums (desk-weather.js): what it's like there now, what's coming for the week's games, and
  // the day it snows. Towns only, and each town once however many teams play there.
  const homeWx = (L, id) => wxAt(L, id), townOf = (w) => w.town.split(',')[0], mph = (w) => (w.wind >= 12 ? `wind ${Math.round(w.wind)} mph` : '');
  // a small drawn sky: sun or moon, cloud, and whatever's coming out of it
  function wxIcon(w, night) {
    const c = w.cloud || 0, wet = w.kind, fogy = !wet && w.fog > 0.4, cloud = wet || c > 0.6 || fogy, part = !cloud && c > 0.3, drop = (x, k = 0) => `<path class="r" d="M${x} ${48 + k}l-4 10"/>`, flake = (x, y) => `<path class="s" d="M${x - 4} ${y}h8M${x - 2} ${y - 3.5}l4 7M${x + 2} ${y - 3.5}l-4 7"/>`;
    const disc = (x, y, r) => (night ? `<path class="m" d="M${x + r * 0.35} ${y - r}a${r} ${r} 0 1 0 ${r * 0.65} ${r * 1.35}a${r * 0.82} ${r * 0.82} 0 0 1 -${r * 0.65} -${r * 1.35}z"/>` : `<circle class="o" cx="${x}" cy="${y}" r="${r}"/>`), puff = (y) => `<path class="c${w.thunder ? ' d' : ''}" d="M18 ${y}a10 10 0 0 1 1-20a14 14 0 0 1 27-3a11.500 11.500 0 0 1 2 23z"/>`;
    return `<svg class="wxi" viewBox="0 0 64 64" aria-hidden="true">${cloud ? '' : part ? disc(24, 24, 13) : disc(32, 32, 16)}${cloud ? puff(wet ? 42 : 46) : part ? puff(50) : ''}${w.thunder ? '<path class="b" d="M34 40l-8 11h7l-4 10l12-14h-7l4-7z"/>' + drop(20) + drop(48) : wet === 'rain' ? drop(24) + drop(35, 2) + drop(46) : wet === 'snow' ? flake(21, 51) + flake(34, 56) + flake(46, 51) : fogy ? '<path class="f" d="M14 53h36M20 59h24"/>' : ''}</svg>`;
  }
  const darkAt = (L, id) => skyNow(L, id).sky === 'night';
  // this week's stadiums by town: who's at home there, and the weather there now
  // Once every game of a week is final, the games that count are the next ones: the bracket's in the playoffs, the
  // schedule's before that. (Pairs the league hasn't settled yet aren't guessed at.) null while the week's still going.
  const nextMemo = new WeakMap();
  function nextMs(L) {
    if (!L || !L.year || bowlOn() || !L.matchups.length || !L.matchups.every((m) => m.done || halfway(L, m))) return null;
    const br = bracketOf(L), wk = L.week + 1, k = [L.year, L.week, L.schedule && L.schedule.length, br && br.phase, L.matchups.map((m) => m.hs + '-' + m.as).join()].join('|'), c = nextMemo.get(L); if (c && c.k === k) return c.v;
    const made = (a, b, po) => ({ id: `next:${wk}:${a}:${b}`, week: wk, ahead: true, po, home: a, away: b, hs: null, as: null, hx: null, ax: null, wp: 50, pre: 50, done: false, series: [] });
    let v = null; const rd = br && br.rounds.find((r) => r.weeks.includes(wk)), known = rd ? rd.games.filter((g) => !g.bye && g.a != null && g.b != null) : [];
    if (known.length && L.week >= L.regEnd) v = known.map((g) => { const m = L.matchups.find((x) => halfway(L, x) && [x.home, x.away].includes(g.a) && [x.home, x.away].includes(g.b)); if (m) return m; const hi = (br.seedOf.get(g.a) || 99) <= (br.seedOf.get(g.b) || 99); return made(hi ? g.a : g.b, hi ? g.b : g.a, true); });
    else if (wk <= L.regEnd && !(L.reseedWeeks || []).includes(wk)) { const s = (L.schedule || []).filter((x) => x.week === wk && L.teams[x.home_team_id] && L.teams[x.away_team_id]); if (s.length) v = s.map((x) => made(x.home_team_id, x.away_team_id, false)); }
    nextMemo.set(L, { k, v }); return v;
  }
  function wxTowns(L) {
    const by = new Map(), ms = (nextMs(L) || L.matchups).filter((m) => m.home != null && m.away != null && L.teams[m.home] && L.teams[m.away]), title = finalOf(L);
    for (const m of (title ? ms.filter((x) => x.id === title.id) : []).concat(poFirst(L, ms))) { const id = homeOf(m), w = homeWx(L, id), k = window.DeskWeather ? DeskWeather.town(T(L, id).design || T(L, id).name) : null; if (!k) continue; if (!by.has(k)) by.set(k, { k, id, w, ms: [] }); const q = by.get(k); if (!q.ms.includes(m)) q.ms.push(m); }
    return [...by.values()];
  }
  // how much there is to say about it: a storm or snow, then rain, fog, real cold or heat, a big wind, snow lying
  const wxLoud = (w) => (!w ? -1 : (w.thunder ? 6 : 0) + (w.kind === 'snow' ? 5 : w.kind === 'rain' ? 3 : 0) + (w.kind ? w.hard : 0) + (w.fog > 0.4 ? 2 : 0) + (w.ground > 0.3 ? 1.5 : 0) + (w.temp != null && w.temp <= 20 ? 1.5 : 0) + (w.temp != null && w.temp >= 92 ? 1.5 : 0) + (w.wind >= 22 ? 1.5 : 0));
  // Snow at one of our stadiums is rare, so it's news, and the show goes there: when it starts, and again every so often for as
  // long as it keeps falling (50 minutes apart in each town, and never two towns inside a quarter of an hour).
  const snowQ = [], snowTold = new Map(); let snowAt = 0;
  function snowCheck() {
    if (!window.DeskWeather || bowlOn()) return; for (const L of leagues) { if (seasonOver(L)) continue; for (const q of wxTowns(L)) {
      const k = `deskSnow${params.get('wx') ? 'Try' : ''}|${L.id}|${q.k}`; if (!q.w || q.w.kind !== 'snow') continue; let was = 0, seen = 0; const now = Date.now(); try { was = Number(localStorage.getItem(k + '|told')) || 0; seen = Number(localStorage.getItem(k)) || 0; localStorage.setItem(k, String(now)); } catch (e) { continue; }
      const last = snowTold.get(L.id) || 0; if (now - was < 50 * 60000 || (now - last < 15 * 60000)) continue; snowTold.set(L.id, now); try { localStorage.setItem(k + '|told', String(now)); } catch (e) { /* (private window) */ }
      const still = was && now - seen < 3 * 3600000 && now - was < 6 * 3600000;
      const H = q.ms.map((m) => T(L, homeOf(m)).name), head = `${still ? 'Still snowing' : 'Snow'} in ${townOf(q.w)}`, body = `${q.w.say[0].toUpperCase() + q.w.say.slice(1)}${q.w.temp != null ? ` and ${q.w.temp}\u00b0` : ''} at the home of ${listTxt(H, 3)}.`, it = { head, body, line: body, ts: Date.now(), priority: 1, fresh: true, color: T(L, q.id).color, mk: 'wx|' + k };
      rundown.set(L.id, [it].concat((rundown.get(L.id) || []).filter((x) => x.mk !== it.mk)).slice(0, 30)); for (let i = tickerHeads.length - 1; i >= 0; i--) if (tickerHeads[i].key === it.mk) tickerHeads.splice(i, 1); tickerHeads.unshift({ lg: shortName(L).toUpperCase(), text: `${head}: ${q.w.words}`, color: teamColorIn(L, q.id, true), kind: 'wx_snow', key: it.mk, t: Date.now() }); snowQ.push({ L, k: q.k, at: Date.now() }); renderSide(); } }
  }
  function snowNow() {
    if (!snowQ.length || !currentSeg || currentSeg.cutin || currentSeg.hold || REPLAYS.has(currentSeg.key) || /^(lead|second|third|champ|bigfield|payoff)/.test(currentSeg.key) || Date.now() - segStarted < 6000 || Date.now() - snowAt < 3 * 60000 || endgameOf(cur)) return false;
    for (let i = snowQ.length - 1; i >= 0; i--) if (Date.now() - snowQ[i].at > 45 * 60000) snowQ.splice(i, 1); const i = snowQ.findIndex((x) => x.L === cur); if (i < 0) return false; const seg = SEGMENTS.snowfall(cur, snowQ.splice(i, 1)[0].k); if (!seg) return false;
    snowAt = Date.now(); clearTimeout(segTimer); stinger('#dfe9f7', () => { cutTo(seg, seg.dur); M.sting('dev'); }); return true;
  }
  // The days with games still to come: the NFL's own kickoffs when the new week's schedule is in, else the usual three nights
  function gameDays() {
    const now = Date.now(), day = (t) => DTF('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'numeric', day: 'numeric' }).format(new Date(t)), by = new Map();
    for (const g of D.nfl.games) if (g.state === 'pre' && g.date > now && g.date - now < 7.5 * 86400000) { const k = day(g.date); if (!by.has(k)) by.set(k, new Map()); const q = by.get(k); q.set(g.date, (q.get(g.date) || 0) + 1); }
    let out = [...by.values()].map((q) => [...q].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]).sort((a, b) => a - b);
    if (!out.length) { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })), off = now - d.getTime(), at = (wd, h, m) => { const x = new Date(d); x.setHours(h, m, 0, 0); x.setDate(x.getDate() + ((wd - x.getDay() + 7) % 7)); return x.getTime() + off; }; const thu = at(4, 20, 15); if ([2, 3, 4].includes(d.getDay()) && thu > now) out = [thu, at(0, 13, 0), at(1, 20, 15)]; }
    if (out.length > 4) out = out.slice(0, 3).concat(out[out.length - 1]); return out;
  }
  const etF = (t, o) => DTF('en-US', Object.assign({ timeZone: 'America/New_York' }, o)).format(new Date(t));
  const SEGMENTS = {
    // the stadium with the most going on overhead, with the picture to itself, and how it is at the others
    weather(L) {
      if (!setOn()) return null; const all = wxTowns(L).filter((q) => q.w && q.w.temp != null); if (!all.length) return null; const last = wxShown.get(L.id), q = all.slice().sort((a, b) => wxLoud(b.w) - (b.k === last && wxLoud(b.w) < 3 ? 2 : 0) - (wxLoud(a.w) - (a.k === last && wxLoud(a.w) < 3 ? 2 : 0)))[0], w = q.w, pro = voice(L) === 'pro', m = q.ms[0], t = T(L, homeOf(m));
      const more = [w.ground > 0.3 && w.kind !== 'snow' ? 'snow on the ground' : '', mph(w)].filter(Boolean).join(', '), Say = (w.say || 'clear')[0].toUpperCase() + (w.say || 'clear').slice(1);
      const tile = (x) => `<div class="wx-t">${wxIcon(x.w, darkAt(L, x.id))}<b>${x.w.temp}\u00b0</b><span><strong>${esc(townOf(x.w))}</strong><em>${esc(x.w.say || '')}</em></span></div>`, rest = all.filter((x) => x !== q).slice(0, 4);
      const html = `<div class="wxs"><div class="wx-main" style="--c:${esc(t.color)}">${wxIcon(w, darkAt(L, q.id))}<b>${w.temp}\u00b0</b><div><strong>${esc(Say)}</strong><em>${esc(w.town)} · home of ${esc(t.name)}</em>${more ? `<em>${esc(more[0].toUpperCase() + more.slice(1))}</em>` : ''}</div></div>${rest.map(tile).join('')}</div>`;
      const line = w.thunder ? (pro ? `There’s a thunderstorm over ${townOf(w)}, home of ${t.name}.` : `Thunder and lightning at the home of ${t.name}!`) : w.kind === 'snow' ? (pro ? `Snow falling at the home of ${t.name}. ${w.temp} degrees in ${townOf(w)}.` : `It’s snowing at the home of ${t.name}!`) : pro ? `A look at the weather around the league: ${w.temp} degrees in ${townOf(w)}, ${w.say || 'clear'}.` : `How’s it look outside? ${w.temp} degrees in ${townOf(w)}, ${w.say || 'clear'}.`;
      return { key: 'weather', matchup: m, shot: w.thunder ? 'filmGate' : 'filmHigh', title: pro ? 'Around the stadiums' : 'What’s it like out there?', html, dur: w.thunder ? 20000 : 13000, line, rim: null, after(first) { if (first) { wxShown.set(L.id, q.k); wxLast.set(L.id, Date.now()); } } };
    },
    // it's snowing at one of our stadiums
    snowfall(L, town) {
      const all = wxTowns(L), q = all.find((x) => x.k === town && x.w && x.w.kind === 'snow') || (town ? null : all.find((x) => x.w && x.w.kind === 'snow')); if (!q || !setOn()) return null; const w = q.w, m = q.ms[0], h = T(L, homeOf(m)), live = inPlay(L, m), pro = voice(L) === 'pro', where = townOf(w);
      const head = pro ? (w.hard > 0.8 ? `Heavy snow in ${where}` : `Snow is falling in ${where}`) : `It’s snowing in ${where}!`, sub = `${w.temp != null ? `${w.temp}\u00b0, ` : ''}${w.say}${mph(w) ? `, ${mph(w)}` : ''}`;
      const also = all.filter((x) => x !== q && x.w && x.w.kind === 'snow').map((x) => townOf(x.w));
      const html = `<div class="wxs snow"><div class="wx-snow"><i style="--c:${esc(T(L, m.home).color)}">${icon(T(L, m.home))}</i><div><small>${live ? 'Snow game' : 'Snow at the stadium'} · ${esc(sub)}</small><h2>${esc(head)}</h2>${also.length ? `<em>Also snowing in ${esc(listTxt(also))}</em>` : `<em>${esc(T(L, m.home).name)} vs ${esc(T(L, m.away).name)}</em>`}</div><i style="--c:${esc(T(L, m.away).color)}">${icon(T(L, m.away))}</i></div></div>`;
      return { key: 'snowfall', matchup: m, shot: 'filmHigh', title: 'Snow', html, dur: 15000, rim: null, line: pro ? `Snow is falling in ${where}, where ${h.name} play at home. It doesn’t happen often.` : `Look at this, it’s snowing at the home of ${h.name}!`, after(first) { if (first) { wxShown.set(L.id, q.k); wxLast.set(L.id, Date.now()); } } };
    },
    // the forecast for the week's games: every town with a home game, each day there's football
    forecast(L) {
      if (!window.DeskWeather || !DeskWeather.ahead) return null; const days = gameDays(); if (!days.length) return null; const pro = voice(L) === 'pro', nm = (id) => T(L, id).design || T(L, id).name, now = D.nfl.games.some((g) => g.state === 'in'); if (now) return null;
      const rows = wxTowns(L).map((q) => ({ q, d: days.map((t) => DeskWeather.ahead(nm(q.id), t)) })).filter((r) => r.d.some(Boolean)).slice(0, 5); if (!rows.length) return null; const cols = days.map((t, i) => ({ t, i })).filter((c) => rows.some((r) => r.d[c.i]));
      const nightT = (q, t) => D.skyNow(new Date(t), DeskWeather.at(nm(q.id))).sky === 'night', say = (f) => f.say[0].toUpperCase() + f.say.slice(1);
      const best = rows.flatMap((r) => cols.map((c) => ({ r, c, f: r.d[c.i] }))).filter((x) => x.f && x.f.kind).sort((a, b) => b.f.rank * (0.3 + b.f.pop / 100) - a.f.rank * (0.3 + a.f.pop / 100))[0], dayN = (t) => etF(t, { weekday: 'long' }), cold = rows.flatMap((r) => cols.map((c) => ({ r, c, f: r.d[c.i] }))).filter((x) => x.f).sort((a, b) => a.f.temp - b.f.temp)[0];
      const host = (x) => T(L, x.r.q.id).name, sure = (p) => (p >= 65 ? 'likely' : 'possible'), what = (f) => (f.thunder ? 'Thunderstorms' : f.kind === 'snow' ? 'Snow' : 'Rain'), top = best && best.f.pop >= 30 ? `${what(best.f)} ${sure(best.f.pop)} ${dayN(best.c.t)} in ${best.f.town.split(',')[0]}${best.r.q.ms.length > 1 ? (rows.length === 1 ? ', where every game is' : `, where ${best.r.q.ms.length} of the games are`) : `, home of ${host(best)}`}` : `Dry all week. Coldest: ${cold.f.temp}\u00b0 ${dayN(cold.c.t)} in ${cold.f.town.split(',')[0]}`;
      const games = (q) => q.ms.slice(0, 6).map((m) => `<i class="wf-m">${icon(T(L, m.home))}${icon(T(L, m.away))}</i>`).join('');
      const grid = `<div class="wf r${Math.min(3, rows.length)}" style="--n:${cols.length};--rows:${rows.length}"><div class="wf-r wf-top"><span></span>${cols.map((c) => `<span><b>${etF(c.t, { weekday: 'long' })}</b><small>${etF(c.t, { hour: 'numeric', minute: '2-digit' })}</small></span>`).join('')}</div>${rows.map((r, k) => `<div class="wf-r" style="--k:${k}"><div class="wf-t"><b>${esc((r.d.find(Boolean)).town)}</b><div>${games(r.q)}</div></div>${cols.map((c) => { const f = r.d[c.i]; return f ? `<div class="wf-c${f.kind && f.pop >= 30 ? ' on ' + f.kind : ''}">${wxIcon(f, nightT(r.q, c.t))}<b>${f.temp}\u00b0</b><span>${esc(say(f))}${f.kind && f.pop ? `<em>${f.pop}% chance</em>` : f.wind >= 15 ? `<em>Wind ${f.wind} mph</em>` : ''}${rows.length === 1 && f.kind && f.pop && f.wind >= 10 ? `<em>Wind ${f.wind} mph</em>` : ''}</span></div>` : '<div class="wf-c none">Too far off</div>'; }).join('')}</div>`).join('')}</div>`;
      // the NFL's own games with weather worth knowing about, and how many of this league's starters are in them
      const ours = (g) => { let n = 0; for (const [, l] of L.lineups) for (const p of l) if (!p.bench && [proKey(g.home.abbr), proKey(g.away.abbr)].includes(proKey(p.tm))) n++; return n; }, nx = (g) => { const k = wxKind(g.weather), t = g.weather.temp; return (k === 'snow' ? 40 : k === 'rain' ? 25 : 0) + (t == null ? 0 : t <= 32 ? 12 + (32 - t) : t >= 85 ? 8 : 0); };
      const nfl = D.nfl.games.filter((g) => g.state === 'pre' && g.weather && (g.weather.text || g.weather.temp != null)).map((g) => ({ g, s: nx(g), n: ours(g) })).filter((x) => x.s > 0 || x.n).sort((a, b) => b.s - a.s || b.n - a.n).slice(0, 3);
      const strip = nfl.length ? `<div class="wf-nfl"><b>NFL games to watch</b>${nfl.map(({ g, n }) => `<span><strong>${esc(g.away.abbr)} at ${esc(g.home.abbr)}</strong> ${g.weather.temp != null ? `${g.weather.temp}\u00b0` : ''} ${esc(g.weather.text.toLowerCase())}${n ? `<em>${n} of our starters</em>` : ''}</span>`).join('')}</div>` : '';
      const html = `<div class="wf-w"><div class="wf-h">${esc(top)}</div>${grid}${strip}</div>`;
      return { key: 'forecast', title: pro ? 'Game day forecast' : 'Pack a coat? The forecast', html, dur: 18000, line: pro ? `The forecast for this week’s games. ${top}.` : `Here’s the weather for this week! ${top}.`, after(first) { if (first) wxLast.set(L.id, Date.now()); } };
    },
    // the grounds crew in the air, on a flight tracker: where they left from, where they're going, when they land
    crewflight(L) {
      const f = crewFlight(), M = usMap(); if (!f || !M) return null; const pro = voice(L) === 'pro';
      // an end overseas sits off the map: the route runs to the map's edge toward it (east for Europe, south for
      // Mexico and Brazil, west across the Pacific), with a callout saying where
      // (the map's conic projection bends places far outside the US -- London lands just above Maine -- so each
      // region leaves by a fixed side: Europe and Africa east over the Atlantic, South America off the bottom right,
      // Mexico below Texas, Asia and Australia west over the Pacific)
      const offMap = (ll) => { const W = M.w, H = M.h, pad = 26, [lat, lon] = ll, us = lat > 24 && lat < 50 && lon > -126 && lon < -66;
        if (us) return { P: usXY(lat, lon), edge: false };
        if (lon > 100 || lon < -140) return { P: [pad, usXY(36, -124)[1]], edge: true };
        if (lon > -35) return { P: [W - pad, usXY(42, -70)[1]], edge: true };
        if (lat < 12) return { P: [usXY(26, -78)[0] + 40, H - pad], edge: true };
        return { P: [usXY(26, -101)[0], H - pad], edge: true }; };
      const eA = offMap(f.from), eB = offMap(f.to), A = eA.P, B = eB.P, lbl2 = (c) => (String(c).split(', ')[1] || c), dx = B[0] - A[0], dy = B[1] - A[1], dist = Math.hypot(dx, dy) || 1;
      let nx = dy / dist, ny = -dx / dist; if (ny > 0) { nx = -nx; ny = -ny; } // (the side of the line that's "up" on the map)
      const C = [(A[0] + B[0]) / 2 + nx * dist * 0.22, (A[1] + B[1]) / 2 + ny * dist * 0.22]; // (a route bowed upward, like a flight path)
      const path = `M${A[0].toFixed(1)},${A[1].toFixed(1)} Q${C[0].toFixed(1)},${C[1].toFixed(1)} ${B[0].toFixed(1)},${B[1].toFixed(1)}`, pct = Math.max(0, Math.min(1, f.p));
      const t = (ms) => DTF('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
      const tl = (ms) => { const o = (q) => DTF('en-US', Object.assign({ timeZone: 'America/New_York' }, q)).format(new Date(ms)); return `${o({ weekday: 'long' })} at ${o({ hour: 'numeric', minute: '2-digit' })}`; };
      const leftMs = f.land - Date.now(), hh = Math.floor(leftMs / 3600000), mm = Math.round((leftMs % 3600000) / 60000);
      const miles = Math.round(3959 * 2 * Math.asin(Math.sqrt(Math.sin(((f.to[0] - f.from[0]) * Math.PI) / 360) ** 2 + Math.cos((f.from[0] * Math.PI) / 180) * Math.cos((f.to[0] * Math.PI) / 180) * Math.sin(((f.to[1] - f.from[1]) * Math.PI) / 360) ** 2)));
      const dots = Object.entries(STADIUMS).filter(([k]) => k !== 'LAR' && k !== 'NYJ').map(([, v]) => { const [x, y] = usXY(v[0], v[1]); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" class="cf-dot"/>`; }).join('');
      const bn = bowlOwnerName(L, f.next), gameTxt = `${f.next.away.abbr} at ${f.next.home.abbr}`;
      const end = (P, lbl, city, logo, cls, edge) => edge
        ? `<g class="cf-end ${cls} far" transform="translate(${P[0].toFixed(1)},${P[1].toFixed(1)})"><circle r="9" class="cf-ring"/><circle r="4.5" class="cf-pin"/><g transform="translate(${P[0] > M.w / 2 ? -14 : 14},${P[1] > M.h / 2 ? -30 : 30})"><rect x="${P[0] > M.w / 2 ? -150 : 0}" y="-16" width="150" height="34" rx="8" class="cf-callout"/><text x="${P[0] > M.w / 2 ? -75 : 75}" y="-1" class="cf-lbl">${esc(lbl)}</text><text x="${P[0] > M.w / 2 ? -75 : 75}" y="13" class="cf-city">${esc(city)}</text></g></g>`
        : `<g class="cf-end ${cls}" transform="translate(${P[0].toFixed(1)},${P[1].toFixed(1)})"><circle r="9" class="cf-ring"/><circle r="4.5" class="cf-pin"/>${logo ? `<image href="${esc(logo)}" x="-15" y="-44" width="30" height="30" onerror="this.remove()"/>` : ''}<text y="26" class="cf-lbl">${esc(lbl)}</text><text y="40" class="cf-city">${esc(city)}</text></g>`;
      const html = `<div class="cf"><svg class="cf-map" viewBox="0 0 ${M.w} ${M.h}" preserveAspectRatio="xMidYMid meet"><path d="${M.land}" class="cf-land"/><path d="${M.borders}" class="cf-borders"/>${dots}
          <path d="${path}" class="cf-route"/><path d="${path}" class="cf-flown" pathLength="1" style="stroke-dasharray:${pct} 1"/>
          ${end(A, f.fromAbbr === 'HQ' ? 'CREW HQ' : f.fromAbbr, eA.edge ? lbl2(f.from[2]) : f.from[2], f.prev && f.prev.home.logo, 'from', eA.edge)}${end(B, f.toAbbr, eB.edge ? lbl2(f.to[2]) : f.to[2], f.next.home.logo, 'to', eB.edge)}
          <g class="cf-plane"><animateMotion dur="2.4s" fill="freeze" calcMode="spline" keySplines=".2 .6 .3 1" keyPoints="${Math.max(0, pct - 0.03).toFixed(3)};${pct.toFixed(3)}" keyTimes="0;1" rotate="auto" path="${path}"/>
            <g transform="translate(-18,-18) scale(.9)"><path d="M38 20c0-1.6-1.6-2.4-3.6-2.4H25L15 3h-4l5 14.6H7L4 13H1l2 7-2 7h3l3-4.6h9L11 37h4l10-14.6h9.4c2 0 3.6-.8 3.6-2.4z" fill="#f4f6fb" stroke="#1b2433" stroke-width="1.2"/></g></g></svg>
        <div class="cf-info"><small>GROUNDS CREW · ${f.packing ? 'PACKING UP' : 'IN THE AIR'}${f.abroad ? ' · INTERNATIONAL GAME' : ''}</small><b>${esc(f.fromAbbr === 'HQ' ? 'Branford' : f.from[2].split(',')[0])} <i>to</i> ${esc(f.to[2])}</b>
          <div class="cf-row"><span><em>${f.packing ? 'Wheels up' : 'Departed'}</em>${esc(t(f.depart))}</span><span><em>Lands</em>${esc(t(f.land))}</span><span><em>Time left</em>${hh ? hh + 'h ' : ''}${mm}m</span><span><em>Distance</em>${miles.toLocaleString()} mi</span></div>
          <div class="cf-next"><em>Then</em>30 minutes unloading, an hour getting the field ready, and kickoff: ${esc(bn || gameTxt)}${bn ? ` <span>${esc(gameTxt)}</span>` : ''} at ${esc(t(f.next.date))}</div></div></div>`;
      return { key: 'crewflight', title: f.packing ? (pro ? 'Grounds crew packing up' : 'The crew is packing up!') : pro ? 'Grounds crew en route' : 'The crew is flying in!', html, dur: 14000,
        line: f.packing ? (pro ? `The grounds crew is packing up in ${f.from[2].split(',')[0]}; wheels up ${tl(f.depart)}, ${miles.toLocaleString()} miles to ${f.to[2]} for ${bn || gameTxt}.` : `Our crew is packing up! Wheels up ${tl(f.depart)}, off to ${f.to[2]} for ${bn || gameTxt}.`) : f.abroad ? (pro ? `The grounds crew is crossing the ocean: ${miles.toLocaleString()} miles to ${f.to[2]} for ${bn || gameTxt}, landing ${tl(f.land)}.` : `Passports ready! Our crew is flying ${miles.toLocaleString()} miles to ${f.to[2]} for ${bn || gameTxt}!`)
          : pro ? `The grounds crew is in the air to ${f.to[2]}, ${miles.toLocaleString()} miles, landing ${tl(f.land)} for ${bn || gameTxt}.` : `Our crew is flying to ${f.to[2]}! They land ${tl(f.land)} and get to work on ${bn || gameTxt}.` };
    },
    // ---- bowl season (desk-bowl.js): every roster's points through the NFL playoffs, and a stadium night for each game
    bowlslate(L) {
      if (!bowlOn() || !DeskBowl.ready) return null; const pro = voice(L) === 'pro', bs = DeskBowl.now(L).filter((b) => !b.fin).sort((a, b) => b.live - a.live || a.g.date - b.g.date); if (!bs.length) return null;
      const nfl = (t, g) => `<img src="${esc(t.logo)}" alt="" onerror="this.remove()">${esc(t.abbr)}${g.state === 'pre' ? '' : ` ${t.score}`}`;
      const sd = (b, x, w) => `<div class="bt-s" style="--c:${esc(T(L, x.tid).color)}">${icon(T(L, x.tid))}<div><b>${esc(T(L, x.tid).name)}</b><span>${w} · ${x.n} player${x.n === 1 ? '' : 's'} in it</span></div><em>${b.started ? '+' + fmt(x.pts) : `#${x.rank}`}</em></div>`;
      const html = `<div class="bt-list n${bs.length}">${bs.map((b) => `<div class="bt-game" style="--c:${esc(T(L, b.a.tid).color)};--d:${esc(T(L, b.b.tid).color)}"><div class="bt-h"><b class="bt-nfl">${nfl(b.g.away, b.g)}<i>at</i>${nfl(b.g.home, b.g)}</b><span>${b.live ? '<b class="bw-live">LIVE</b>' : esc(bowlWhen(b))}</span></div><div class="bt-at"><b>${esc(bowlName(L, b))}</b>${b.site ? `<span>at ${esc(SITES.own(T(L, b.site.tid)))} stadium</span>` : ''}</div>${sd(b, b.a, b.homeBowl ? 'Home bowl' : 'Visitor')}${sd(b, b.b, 'Visitor')}</div>`).join('')}</div>`;
      const b = bs[0], h = T(L, b.a.tid).name, a = T(L, b.b.tid).name;
      return { key: 'bowlslate', title: b.week === 5 ? (pro ? 'The Super Bowl' : 'The Super Bowl!') : pro ? `${b.round} nights` : `The ${b.round} nights!`, html, dur: 12000 + bs.length * 1500,
        line: b.live ? `${b.g.away.name} at ${b.g.home.name} is on now, and it’s worth ${fmt(b.a.pts)} to ${h} so far.` : `${b.g.away.name} at ${b.g.home.name} is ${bowlName(L, b).replace(/^The /, 'the ')}${b.site ? `, ${siteText(L, b)}` : ''}. ${h} have ${b.a.n} player${b.a.n === 1 ? '' : 's'} in it, and ${a} have ${b.b.n}.` };
    },
    // the race: every team's total, how it moved on the last day, and who still has players going
    bowlboard(L) {
      if (!bowlOn() || !DeskBowl.ready) return null; const pro = voice(L) === 'pro', rows = DeskBowl.board(L), done = DeskBowl.done(); if (!rows.length) return null; const rc = DeskBowl.recap(L), mv = new Map((rc ? rc.rows : []).map((r) => [r.tid, r.was ? r.was - r.rank : 0])), any = rows[0].pts > 0;
      const html = `<div class="bw-board">${rows.map((r) => { const t = T(L, r.tid), m = mv.get(r.tid) || 0;
        return `<div class="bw-row" style="--c:${esc(t.color)}"><span class="rk">${r.rank}${m ? `<i class="bw-mv ${m > 0 ? 'up' : 'dn'}">${Math.abs(m)}</i>` : ''}</span>${icon(t)}<div><b>${esc(t.name)}</b><span>${r.best ? `${esc(r.best.p.n)} ${fmt(r.best.pts)}` : 'no points yet'}</span></div><em>${done ? '' : r.alive ? `<s><b>${r.alive}</b> left</s>${r.wait > 0 ? `<u>+${fmt(r.wait)} bye</u>` : ''}` : '<b class="bw-lock">Locked in</b>'}</em><b class="pts">${fmt(r.pts)}</b></div>`; }).join('')}</div>`;
      const a = rows[0], b = rows[1], ta = T(L, a.tid).name, lock = rows.filter((r) => !r.alive && any)[0], wait = rows.filter((r) => r.wait > 0).sort((x, y) => y.wait - x.wait)[0];
      return { key: 'bowlboard', title: pro ? 'Bowl season points race' : 'The bowl points race', html, dur: 17000,
        line: !any ? (pro ? 'Every player on every final roster counts from here. The most points after the Super Bowl wins.' : 'Everybody on your roster counts now! Most points after the Super Bowl wins.')
          : done ? `${ta} finish on top with ${fmt(a.pts)}, ${fmt(a.pts - b.pts)} more than ${T(L, b.tid).name}.`
          : lock === a ? `${ta} are done at ${fmt(a.pts)}. Can anybody catch them?`
          : wait && rows[0].tid !== wait.tid && Math.random() < 0.4 ? `${T(L, wait.tid).name} have ${fmt(wait.wait)} bye points waiting. Their ${wait.byes === 1 ? 'player has' : 'players have'} to play next round to get them.`
          : `${ta} lead bowl season with ${fmt(a.pts)}, ${fmt(a.pts - b.pts)} ahead of ${T(L, b.tid).name}. ${a.alive === 1 ? '1 of their players is' : `${a.alive} of their players are`} still going.` };
    },
    // who can still win it, and how that moved on the last day
    bowlodds(L) {
      if (!bowlOn() || !DeskBowl.ready) return null; const o = DeskBowl.odds(L); if (!o) return null; const pro = voice(L) === 'pro', top = Math.max(...o.map((r) => r.pct), 1), d = (r) => (r.was == null ? 0 : Math.round(r.pct) - Math.round(r.was));
      const html = `<div class="bo-list" style="--n:${o.length}">${o.map((r) => { const t = T(L, r.tid), x = d(r); return `<div class="bo-row${r.pct <= 0 ? ' out' : ''}" style="--c:${esc(t.color)}">${icon(t)}<b>${esc(t.name)}</b><span class="bo-bar"><i style="width:${Math.max(r.pct > 0 ? 1 : 0, r.pct / top * 100).toFixed(1)}%"></i></span><em>${x ? `<i class="bw-mv ${x > 0 ? 'up' : 'dn'}">${Math.abs(x)}</i>` : ''}</em><strong>${pctText(r.pct)}</strong><small>${r.alive ? `${r.alive} left` : 'locked in'}</small></div>`; }).join('')}</div>`;
      const a = o[0], up = o.slice().sort((x, y) => d(y) - d(x))[0], ta = T(L, a.tid).name, can = o.filter((r) => r.pct >= 0.5).length;
      return { key: 'bowlodds', title: pro ? 'Who can still win' : 'Who can still win it?', html, dur: 17000,
        line: d(up) >= 5 && up !== a ? `${T(L, up.tid).name} jumped from ${pctText(up.was)} to ${pctText(up.pct)} on the last day of games.` : a.rank > 1 ? `${ta} aren’t in first, but they have the best chance to win it: ${pctText(a.pct)}, with ${a.alive} players left.` : can <= 1 ? `${ta} have it all but won.` : `${ta} have the best chance at ${pctText(a.pct)}. ${can} teams can still win it.` };
    },
    // what to root for: which side of the next (or live) NFL game each team wants, and what it's worth
    bowlroot(L) {
      if (!bowlOn() || !DeskBowl.ready) return null; const pro = voice(L) === 'pro', g = DeskBowl.games.filter((x) => x.state !== 'post').sort((a, b) => (b.state === 'in') - (a.state === 'in') || a.date - b.date), pick = g.length ? g[(bowlRootN++) % Math.min(g.length, 1 + (g[0].state === 'in' || g.length < 3 ? g.filter((x) => x.state === 'in').length : 1))] || g[0] : null; if (!pick) return null;
      const rows = DeskBowl.rooting(L, pick).slice(0, 8); if (!rows.length) return null; const sb = pick.week === 5, tm = (t) => `<span class="br-nfl" style="--c:${esc(t.color)}"><img src="${esc(t.logo)}" alt="" onerror="this.remove()"><b>${esc(t.name)}</b></span>`, sum = (x) => (x.d < 1.5 ? '<i>either way</i>' : `<b>${pctText(x.win)}</b> if they win<i>${pctText(x.lose)} if not</i>`);
      const html = `<div class="br-head">${tm(pick.away)}<i>at</i>${tm(pick.home)}<em>${pick.state === 'in' ? 'On now' : esc(bowlWhen({ g: pick }))}</em></div><div class="br-list">${rows.map((x) => { const t = T(L, x.tid); return `<div class="br-row" style="--c:${esc(t.color)}">${icon(t)}<div><b>${esc(t.name)}</b><span>${x.n ? `${x.n} player${x.n === 1 ? '' : 's'}${sb ? '' : ' to keep going'}` : x.vs ? `${x.vs} on the other side` : 'nobody in it'}</span></div><span class="br-for" style="--c:${esc(x.for.color)}"><img src="${esc(x.for.logo)}" alt="" onerror="this.remove()">${esc(x.for.name)}</span><em>${sum(x)}</em></div>`; }).join('')}</div>`;
      const x = rows[0], t = T(L, x.tid).name; return { key: 'bowlroot', title: pro ? 'What to root for' : 'Who are you rooting for?', html, dur: 17000, game: pick.id,
        line: x.n && !sb ? `${t} need a ${x.for.name} win to keep ${x.n === 1 ? 'a player' : `${x.n} players`} going.` : `${t} want the ${x.for.name}: ${pctText(x.win)} to win bowl season if they get it, ${pctText(x.lose)} if they don’t.` };
    },
    // the last day of games: who gained, who got passed, who lost players
    bowlrecap(L) {
      const rc = bowlOn() && DeskBowl.ready ? DeskBowl.recap(L) : null; if (!rc) return null; const pro = voice(L) === 'pro', rows = rc.rows, day = DTF('en-US', { timeZone: 'America/New_York', weekday: 'long' }).format(new Date(rc.from));
      const html = `<div class="bc-sub">${esc(day)} · ${esc(rc.round)} · ${rc.games.map((g) => `${esc(g.away.abbr)} ${g.away.score}, ${esc(g.home.abbr)} ${g.home.score}`).join(' · ')}</div><div class="bc-list">${rows.map((r) => { const t = T(L, r.tid), m = r.was ? r.was - r.rank : 0; return `<div class="bc-row" style="--c:${esc(t.color)}">${icon(t)}<div><b>${esc(t.name)}</b><span>${r.best ? `${esc(r.best.p.n)} ${fmt(r.best.pts)}` : 'nobody played'}${r.bye > 0 ? ` · ${fmt(r.bye)} bye` : ''}</span></div><em>${r.lost ? `lost ${r.lost}` : ''}</em><span class="bc-rk">${m ? `<i class="bw-mv ${m > 0 ? 'up' : 'dn'}">${Math.abs(m)}</i>` : ''}#${r.rank}</span><strong>${r.got > 0 ? '+' : ''}${fmt(r.got)}</strong></div>`; }).join('')}</div>`;
      const a = rows[0], climb = rows.filter((r) => r.was).sort((x, y) => (y.was - y.rank) - (x.was - x.rank))[0], hit = rows.slice().sort((x, y) => y.lost - x.lost)[0], ta = T(L, a.tid).name;
      return { key: 'bowlrecap', title: pro ? `${day}’s damage` : `How ${day} went`, html, dur: 17000, line: `${ta} got the most on ${day}: ${fmt(a.got)}.${climb && climb.was - climb.rank >= 2 && climb !== a ? ` ${T(L, climb.tid).name} moved up ${climb.was - climb.rank} spots.` : hit.lost >= 3 ? ` ${T(L, hit.tid).name} lost ${hit.lost} players.` : ''}` };
    },
    // each round's bowl: the best score in it
    bowlresults(L) {
      if (!bowlOn() || !DeskBowl.ready) return null; const pro = voice(L) === 'pro', bs = DeskBowl.awards(L).slice().reverse(); if (!bs.length) return null;
      const html = `<div class="bw-slate">${bs.map((b) => { const w = T(L, b.win.tid); return `<div class="bw-game" style="--c:${esc(w.color)}"><div class="bw-ic">${icon(w)}</div><div class="bw-gt"><small>${esc(bowlName(L, b))}</small><b>${esc(w.name)}</b><span>${b.top.slice(1).map((x) => `${esc(T(L, x.tid).name)} ${fmt(x.pts)}`).join(' · ')}</span></div><div class="bw-stars">${b.win.best ? `<span style="--c:${esc(w.color)}"><b>${esc(b.win.best.p.pos === 'D/ST' ? b.win.best.p.n : lastName(b.win.best.p.n))}</b><em>${fmt(b.win.best.pts)}</em></span>` : ''}<strong class="bw-rp">${fmt(b.win.pts)}</strong></div></div>`; }).join('')}</div>`;
      const b = bs[0], w = T(L, b.win.tid).name; return { key: 'bowlresults', title: pro ? 'The round bowls' : 'Who won each round', html, dur: 15000, line: `${w} won ${bowlName(L, b).replace(/^The /, 'the ')} with ${fmt(b.win.pts)}, the round’s best score.` };
    },
    bowlwin(L) {
      const b = bowlJustWon(L); if (!b || b.champ) return null; const pro = voice(L) === 'pro', w = T(L, b.win.tid), l = T(L, b.lose.tid), name = bowlName(L, b).replace(/^The /, 'the '), star = b.win.best;
      const html = `<div class="bw-win" style="--c:${esc(w.color)}">${BW_CUP}<div class="bw-wt"><small>Best score of the round</small>
        <span class="bw-wn">WINNERS OF ${esc(name.toUpperCase())}</span><div class="bw-wteam">${icon(w)}<b>${esc(w.name)}</b></div>
        <div class="bw-wsc"><em>${fmt(b.win.pts)}</em> points, ${fmt(b.win.pts - b.lose.pts)} more than ${esc(l.name)}</div>${star ? `<div class="bw-wstar">Bowl MVP: <b>${esc(star.p.n)}</b> ${fmt(star.pts)}${star.line ? ` · ${esc(star.line)}` : ''}</div>` : ''}</div></div>`;
      return { key: 'bowlwin', matchup: bowlM(b), rim: null, title: pro ? 'Bowl trophy' : 'We have a bowl winner!', html, dur: 14000,
        line: pro ? `${w.name} win ${name} with the round’s best score, ${fmt(b.win.pts)}.` : `${w.name} take home ${name}! Nobody topped their ${fmt(b.win.pts)}.` };
    },
    bowlalive(L) {
      if (!bowlOn() || !DeskBowl.ready || DeskBowl.done() || !DeskBowl.games.some((g) => g.state === 'post')) return null; const pro = voice(L) === 'pro', rows = DeskBowl.alive(L);
      const html = `<div class="bw-alive">${rows.map((r) => { const t = T(L, r.tid);
        return `<div class="bw-arow${r.n ? '' : ' out'}" style="--c:${esc(t.color)}">${icon(t)}<b>${esc(t.name)}</b><div class="bw-anfl">${r.alive.map((x) => `<span style="--c:${esc(x.color)}"><img src="${esc(x.logo)}" alt="" onerror="this.remove()">${esc(x.abbr)}<em>${x.n}</em></span>`).join('') || '<i>locked in</i>'}</div><em class="bw-an">${r.n}</em></div>`; }).join('')}</div>`;
      const a = rows[0], ta = T(L, a.tid), big = a.alive[0];
      return { key: 'bowlalive', title: pro ? 'Still alive' : 'Who’s still in it', html, dur: 15000,
        line: a.n ? (pro ? `${ta.name} have the most left: ${a.n} player${a.n === 1 ? '' : 's'} still alive${big && a.n > 1 ? `, ${big.n} of them on ${big.abbr}` : ''}.` : `${ta.name} still have ${a.n} guy${a.n === 1 ? '' : 's'} alive${big && a.n > 1 ? `, ${big.n} on ${big.abbr}` : ''}!`) : 'Everybody is out of players.' };
    },
    bowlchamp(L) {
      const f = bowlOn() && DeskBowl.ready ? DeskBowl.champion(L) : null; if (!f) return null; const pro = voice(L) === 'pro', t = T(L, f.win.tid), r = f.row, mvp = r.best, l = T(L, f.lose.tid), won = new Set(DeskBowl.awards(L).filter((b) => b.win.tid === r.tid).map((b) => b.week));
      const line = [[1, 'Wild Card'], [2, 'Divisional'], [3, 'Conference'], [5, 'Super Bowl']].map(([w, n]) => ({ n, pts: r.by[w], star: r.star[w], won: won.has(w) })).concat(r.bye > 0 ? [{ n: 'Byes', pts: r.bye }] : []);
      const html = `<div class="cc bw-champ" style="--c:${esc(t.color)}"><div class="cc-ic">${icon(t)}</div><div class="cc-t"><small>${esc(String(DeskBowl.yearFor(L)))} BOWL SEASON CHAMPIONS</small><b>${esc(t.name)}</b>
        <span><em>${fmt(f.win.pts)}</em> points, ${fmt(f.win.pts - f.lose.pts)} more than ${esc(l.name)}</span>${mvp ? `<span>Bowl season MVP: <em>${esc(mvp.p.n)}</em> ${fmt(mvp.pts)}</span>` : ''}</div><i class="cc-star">&#9733;</i></div>
        <div class="bw-route" style="--c:${esc(t.color)};--n:${line.length}">${line.map((x) => `<div><small>${x.n}</small><b>${fmt(x.pts)}</b><span>${x.won ? 'Won the round' : x.star && x.star.pts > 0 ? `${esc(x.star.p.pos === 'D/ST' ? x.star.p.n : lastName(x.star.p.n))} ${fmt(x.star.pts)}` : '&nbsp;'}</span></div>`).join('')}</div>`;
      return { key: 'bowlchamp', matchup: bowlM(f), rim: null, title: pro ? 'Bowl season champions' : 'Bowl season champs!', html, dur: 16000,
        line: pro ? `${t.name} are bowl season champions${mvp ? `, led by ${mvp.p.n}` : ''}.` : `${t.name} win bowl season${mvp ? `, and ${mvp.p.n} was the star` : ''}!` };
    },
    spotlight(L, forced, extra) {
      if (!CALM) return spotlightOld(L, forced);
      const live = L.matchups.some((x) => inPlay(L, x));
      const ms = L.matchups.slice().sort((a, b) => (live ? heat(b) - heat(a) : drama(b) - drama(a)));
      if (!ms.length) return null;
      // never the same game twice in a row (unless it's the only one)
      const pickable = ms.filter((x) => x.id !== lastSpot.get(L.id));
      const pool = pickable.length ? pickable : ms;
      const m = forced || (live ? pool[0] : pool[spotlightTurn++ % Math.min(pool.length, 2)]);
      if (!forced) { lastShown.set(m.id, Date.now()); lastSpot.set(L.id, m.id); }
      const h = T(L, m.home), a = T(L, m.away);
      const leadH = m.wp >= 50, P = Math.round(Math.max(m.wp, 100 - m.wp)), notYet = !m.done && !begun(L, m);
      // Each side's key players right now: anyone on the field first, then
      // who's up next (with their kickoff), then the best finished scores --
      // so the panel is never empty between game windows.
      const kickOf = (tm) => { const g = D.nfl.games.find((x) => x.home.abbr === tm || x.away.abbr === tm); return g ? new Date(g.date).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }) : ''; };
      const playersOn = (id) => {
        const p = L.lineups.get(id); if (!p) return '';
        const st = p.filter((x) => !x.bench);
        const on = st.filter((x) => x.g === 'in').sort((x, y) => y.pts - x.pts);
        const next = st.filter((x) => x.g === 'pre').sort((x, y) => y.proj - x.proj);
        const done = st.filter((x) => x.g === 'post').sort((x, y) => y.pts - x.pts);
        const rows = on.slice(0, 2).map((x) => ({ x, tag: '<span class="live">LIVE</span>', val: fmt(x.pts) }));
        for (const x of next) { if (rows.length >= 2) break; const k = kickOf(x.tm); rows.push({ x, tag: '<span class="up">NEXT</span>', val: `<small>${k ? esc(k) + ' · ' : ''}proj</small> ${fmt(x.proj)}` }); }
        for (const x of done) { if (rows.length >= 2) break; rows.push({ x, tag: '<span class="fin">FINAL</span>', val: fmt(x.pts) }); }
        return rows.map(({ x, tag, val }) => `<div class="pl"><span>${headshot(x.id, x.tm, 'hs-sm')}${tag}${esc(x.n)}<em>${esc(x.pos)} · ${esc(x.tm || '')}</em></span><b>${val}</b></div>`).join('');
      };
      const leftOf = (id) => { const st = (L.lineups.get(id) || []).filter((x) => !x.bench), on = st.filter((x) => x.g === 'in').length, n = st.filter((x) => x.g === 'pre').length; return [on ? `${on} on the field` : '', n ? `${n} still to play` : on ? '' : 'all done'].filter(Boolean).join(', '); };
      const hasPlayers = L.lineups.size > 0;
      const sit = gameSituation(L, m, h, a);
      const half = !!m.leg && m.leg.left > 0 && !m.done && L.lineups.size > 0 && starters(L, m).every((p) => p.g === 'post'); // (a two-week game between its weeks: nothing left to project in this one)
      const side = (t, sc, px, k, up) => `<div class="gm-t ${k}${up || notYet ? '' : ' dn'}" style="--c:${esc(t.color)}">${icon(t)}<div class="gm-n"><b>${esc(t.name)}</b><span>${m.done ? '' : half || Math.abs(px - sc) < 0.05 ? '' : `Projected ${fmt(px)}${m.leg && m.leg.left ? ' this week' : ''}`}</span></div><div class="gm-s" data-roll="${esc(m.id)}${k}">${fmt(sc)}</div></div>`;
      const html = `
        <div class="gm">
          ${sit ? `<div class="sit-tag ${sit.cls}"><b>${esc(sit.tag)}</b><span>${tagNote(sit.note)}</span></div>` : ''}
          <div class="gm-top">${side(h, m.hs, m.hx, 'h', m.hs >= m.as)}
            <div class="gm-mid"><b>${m.done ? 'Final' : half ? 'Half' : 'VS'}</b>${m.done ? '' : half ? `<span>Week ${L.week + 1} next</span>` : notYet ? '' : live ? '<span>Live</span>' : ''}</div>
            ${side(a, m.as, m.ax, 'a', m.as >= m.hs)}</div>
          <div class="wpbar gm-bar${m.done ? '' : ' on'}"><i style="width:${m.wp}%;--c:${esc(h.color)}"></i><i style="width:${100 - m.wp}%;--c:${esc(a.color)}"></i>${m.done ? '' : `<b>${pctText(m.wp)} <small>to win</small></b><b class="r">${pctText(100 - m.wp)} <small>to win</small></b>`}</div>
          <div class="gm-low"><canvas class="chart" id="spotChart" style="height:${hasPlayers ? 138 : 280}px"></canvas>
            ${hasPlayers ? `<div class="onfield"><div><h4><b style="color:${esc(h.color)}">${esc(h.name)}</b><small>${esc(leftOf(m.home))}</small></h4>${playersOn(m.home)}</div><div><h4><b style="color:${esc(a.color)}">${esc(a.name)}</b><small>${esc(leftOf(m.away))}</small></h4>${playersOn(m.away)}</div></div>` : ''}
            <div class="h2h">${esc([extra, sit && sit.cls === 'rematch' ? '' : h2h(L, m.home, m.away)].filter(Boolean).join(' · '))}</div></div>
        </div>`;
      const ldr = leadH ? h : a, trl = leadH ? a : h;
      const gap = gapOf(m.hs, m.as).toFixed(1);
      const lines = notYet ? (voice(L) === 'pro' ? [
        `${h.name} and ${a.name} haven’t kicked off yet. The model has ${ldr.name} at ${pctText(Math.max(m.wp, 100 - m.wp))} going in.`,
        `Projections for this one: ${h.name} ${fmt(m.hx)}, ${a.name} ${fmt(m.ax)}. ${ldr.name} are the pregame favorite.`,
      ] : [
        `${h.name} vs ${a.name} hasn’t started yet. ${ldr.name} are ${pctText(Math.max(m.wp, 100 - m.wp))} favorites on paper.`,
        `No points yet! Projections say ${h.name} ${fmt(m.hx)}, ${a.name} ${fmt(m.ax)}. We’ll see.`,
      ]) : voice(L) === 'pro' ? [
        aheadLine(m, ldr, trl, true),
        `Our featured game: ${h.name} ${fmt(m.hs)}, ${a.name} ${fmt(m.as)}. The model likes ${ldr.name} at ${pctText(Math.max(m.wp, 100 - m.wp))}.`,
        `Started at ${Math.round(m.pre >= 50 ? m.pre : 100 - m.pre)}% for ${m.pre >= 50 ? h.name : a.name}. Right now it’s ${ldr.name}, ${pctText(Math.max(m.wp, 100 - m.wp))}.`,
        `${gap} points separate ${h.name} and ${a.name}. Projections: ${fmt(m.hx)} to ${fmt(m.ax)}.`,
      ] : [
        aheadLine(m, ldr, trl, false),
        `${h.name} ${fmt(m.hs)}, ${a.name} ${fmt(m.as)}. ${m.done ? 'All done!' : 'Still anybody’s game? Kinda.'}`,
        `This one started ${Math.round(m.pre >= 50 ? m.pre : 100 - m.pre)}% ${m.pre >= 50 ? h.name : a.name}. Now it’s ${ldr.name} at ${pctText(Math.max(m.wp, 100 - m.wp))}. Drama!`,
        `Only ${gap} points between ${h.name} and ${a.name}. Somebody pass the chips.`,
      ];
      return { key: 'spotlight', matchup: m, rim: [h.color, a.color], title: Lines.segmentTitle('spotlight', voice(L)), html, dur: 20000, line: sit && !notYet && Math.random() < 0.75 ? sit.line : lines[Math.floor(Math.random() * lines.length)],
        after() { drawChart($('spotChart'), m, h, a); } };
    },
    scoreboard(L) {
      if (!L.matchups.length) return null;
      const html = `<div class="grid-sb">${poFirst(L, L.matchups).map((m) => {
        const h = T(L, m.home), a = T(L, m.away), hl = leftToPlay(L, m.home), al = leftToPlay(L, m.away);
        const st = m.done ? '<span class="st-final">FINAL</span>' : halfway(L, m) ? '<span class="st-final">HALFWAY</span>' : onAir(L, m) ? '<span class="st-live">LIVE</span>' : begun(L, m) ? '<span class="st-final">IN PROGRESS</span>' : '<span class="st-final">UPCOMING</span>';
        const left = halfway(L, m) ? `Week ${m.leg.last} next · ${pctText(Math.max(m.wp, 100 - m.wp))} ${m.wp >= 50 ? esc(h.name) : esc(a.name)}` : hl != null ? `${hl + al} player${hl + al === 1 ? '' : 's'} left` : `${pctText(Math.max(m.wp, 100 - m.wp))} ${m.wp >= 50 ? esc(h.name) : esc(a.name)}`;
        return `<div class="sb${isConsolation(L, m) ? ' cons' : ''}">${isConsolation(L, m) ? `<i class="sb-cons">${consName(L, m).toUpperCase()}</i>` : ''}
          <div class="row ${m.hs >= m.as ? 'lead' : ''}" style="--c:${esc(h.color)}">${icon(h)}<span class="n">${esc(h.name)}</span><span class="s" data-roll="${esc(m.id)}h">${fmtIn(m, m.hs)}</span></div>
          <div class="row ${m.as > m.hs ? 'lead' : ''}" style="--c:${esc(a.color)}">${icon(a)}<span class="n">${esc(a.name)}</span><span class="s" data-roll="${esc(m.id)}a">${fmtIn(m, m.as)}</span></div>
          <div class="wpbar" style="height:10px;margin-top:10px"><i style="width:${m.wp}%;background:${esc(h.color)}"></i><i style="width:${100 - m.wp}%;background:${esc(a.color)}"></i></div>
          <div class="meta">${st}<span>${left}</span></div></div>`;
      }).join('')}</div>`;
      const live = L.matchups.filter((m) => inPlay(L, m)), air = live.filter((m) => onAir(L, m)).length, hw = L.matchups.some((m) => halfway(L, m));
      const top = L.matchups.reduce((b, m) => Math.max(b, m.hs, m.as), 0);
      const topTeam = L.matchups.map((m) => (m.hs >= m.as ? [m.home, m.hs] : [m.away, m.as])).sort((x, y) => y[1] - x[1])[0];
      const fin = L.matchups.filter((m) => m.done).length, wait = L.matchups.filter((m) => !m.done && !begun(L, m)).length, tally = [live.length ? `${live.length} in progress` : '', fin ? `${fin} final` : '', wait ? `${wait} yet to start` : ''].filter(Boolean).join(', ') || `${L.matchups.length} matchups`; // (one that hasn't kicked off isn't over)
      const lines = top === 0 ? (voice(L) === 'pro' ? [`No points on the board yet in ${L.name} — here’s the slate before kickoff.`, `${L.matchups.length} matchups this week in ${L.name}. Nothing has started yet.`] : [`Everybody’s at zero! Here’s the lineup of games once things kick off.`, `Nobody has scored yet — here’s who’s playing who.`])
        : hw && !live.length ? [`Halfway in ${L.name}: Week ${L.matchups[0].leg.last} still to play, scores added together. ${T(L, topTeam[0]).name} have the most so far, ${fmt(top)}.`]
        : voice(L) === 'pro'
        ? [`${air ? `${air === 1 ? 'One matchup' : air + ' matchups'} live` : `${live.length === 1 ? 'One matchup' : live.length ? live.length + ' matchups' : 'Nothing'} still to finish`} in ${L.name}. Top score so far: ${T(L, topTeam[0]).name}, ${fmt(top)}.`, `Around ${L.name}: ${tally}.`, `The high-water mark this week belongs to ${T(L, topTeam[0]).name} at ${fmt(top)}.`]
        : [`Here’s everybody! ${T(L, topTeam[0]).name} have the high score with ${fmt(top)}.`, `The count: ${tally}.`, `Check the board — who’s gonna be texting the group chat about this one?`];
      return { key: 'scoreboard', title: Lines.segmentTitle('scoreboard', voice(L), { L: L.name }), html, dur: 16000, line: lines[Math.floor(Math.random() * lines.length)] };
    },
    standings(L) {
      if (!L.standings.length) return null;
      const rows = L.standings.slice(0, 12);
      const odds = L.odds, oc = L.inSeason && !fieldSet(L), anyMv = rows.some((r) => r.was !== r.rank); // (odds columns only while there's a race; moves only when somebody has)
      const html = `<table class="st"><thead><tr><th>#</th><th>Team</th><th class="num">Record</th>${anyMv ? '<th class="num">Move</th>' : ''}<th class="num">Points</th>${oc ? '<th class="num">Odds</th><th class="num">This week</th>' : ''}</tr></thead><tbody>${rows.map((r, i) => {
        const t = T(L, r.id), mv = r.was - r.rank, o = odds.get(r.id);
        const dd = o ? Math.round((o.now - o.pre) * 100) : 0;
        return `<tr class="${i === L.playoffSpots ? 'cut' : ''}"><td>${r.rank}</td><td><span style="color:${esc(t.color)};font-weight:800">${icon(t)} ${esc(t.name)}</span></td><td class="num">${r.w}-${r.l}${r.t ? '-' + r.t : ''}</td>
          ${anyMv ? `<td class="num ${mv > 0 ? 'mv-up' : mv < 0 ? 'mv-dn' : ''}">${mv > 0 ? '▲' + mv : mv < 0 ? '▼' + -mv : '–'}</td>` : ''}<td class="num">${Math.round(r.pf).toLocaleString('en-US')}</td>
          ${oc ? `<td class="num">${o ? oddsText(o) : '–'}</td><td class="num ${dd > 0 ? 'mv-up' : dd < 0 ? 'mv-dn' : ''}">${dd > 0 ? '+' + dd : dd < 0 ? dd : '–'}</td>` : ''}</tr>`;
      }).join('')}</tbody></table>`;
      const movers = oc ? [...odds.entries()].map(([id, o]) => [id, o.now - o.pre]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])) : [];
      const mv = movers[0], inNames = L.standings.slice(0, L.playoffSpots).map((r) => T(L, r.id).name);
      const line = fieldSet(L) ? (voice(L) === 'pro' ? `The playoff field is set: ${listTxt(inNames, 8)}.` : `Playoff teams are locked in: ${listTxt(inNames, 8)}!`)
        : mv && Math.abs(mv[1]) >= 0.03
        ? (voice(L) === 'pro' ? `Biggest mover this week: ${T(L, mv[0]).name}, playoff odds ${mv[1] > 0 ? 'up' : 'down'} ${Math.round(Math.abs(mv[1]) * 100)} points since kickoff.` : `${T(L, mv[0]).name}’s playoff chances went ${mv[1] > 0 ? 'UP' : 'down'} ${Math.round(Math.abs(mv[1]) * 100)}% this week. ${mv[1] > 0 ? 'Woo!' : 'Yikes.'}`)
        : (voice(L) === 'pro' ? `If the season ended right now, the top ${L.playoffSpots} make the dance. The dashed line is the cut.` : `Top ${L.playoffSpots} make the playoffs. Everybody below the dashed line: hustle!`);
      return { key: 'standings', title: fieldSet(L) || !L.inSeason ? (voice(L) === 'pro' ? 'Final regular season standings' : 'How the regular season ended') : Lines.segmentTitle('standings', voice(L)), html, dur: 18000, line };
    },
    // ---- Player spotlight: the one player swinging this week the most -- beating his projection
    // by the most (live or finished), his stat line, who rosters him in both leagues, and what
    // he means to his team's matchup.
    pstar(L, pinPid) {
      if (!L.lineups.size) return null;
      const cand = [];
      // a refresh of the segment on screen stays on the same player (it used to re-pick and hop to someone else)
      if (pinPid != null) for (const [tid, ps] of L.lineups) for (const p of ps) if (p.id === pinPid && !p.bench) cand.push({ p, tid, score: Infinity });
      for (const [tid, ps] of L.lineups) for (const p of ps) if (!p.bench && p.g !== 'pre' && p.pts >= 14) cand.push({ p, tid, score: (p.pts - (p.proj || 0)) + (p.g === 'in' ? 4 : 0) + p.pts * 0.15 });
      if (!cand.length) return null;
      cand.sort((a, b) => b.score - a.score);
      const pick = cand[0].score === Infinity ? cand[0] : cand.find((c) => c.p.id !== pstarLast.get(L.id)) || cand[0]; pstarLast.set(L.id, pick.p.id);
      const { p, tid } = pick, team = T(L, tid), m = L.matchups.find((x) => x.home === tid || x.away === tid);
      const opp = m ? T(L, m.home === tid ? m.away : m.home) : null, wp = m ? Math.round(m.home === tid ? m.wp : 100 - m.wp) : null;
      const teamPts = m ? (m.home === tid ? m.hs : m.as) : 0, share = teamPts > 0 ? Math.round((p.pts / teamPts) * 100) : null;
      const st = p.st || {}, line = [];
      if (st.passYds) line.push([fmt0(st.passYds), 'pass yds']); if (st.passTd) line.push([st.passTd, 'pass TD']); if (st.passInt) line.push([st.passInt, 'INT']);
      if (st.rushYds) line.push([fmt0(st.rushYds), 'rush yds']); if (st.rushTd) line.push([st.rushTd, 'rush TD']);
      if (st.rec) line.push([st.rec, 'catches']); if (st.recYds) line.push([fmt0(st.recYds), 'rec yds']); if (st.recTd) line.push([st.recTd, 'rec TD']);
      // the same player on other rosters (either league)
      const also = [];
      for (const LL of leagues) for (const [t2, ps] of LL.lineups) if (!(LL === L && t2 === tid) && ps.some((x) => x.id === p.id)) also.push(`${T(LL, t2).name}${LL !== L ? ` (${shortName(LL)})` : ''}${ps.find((x) => x.id === p.id).bench ? ' — bench' : ''}`);
      const pctOf = p.proj ? Math.min(250, Math.round((p.pts / p.proj) * 100)) : null, pro = voice(L) === 'pro';
      const html = `<div class="pstar" style="--c:${esc(team.color)}">
        ${playerCard(p, team, [p.pos, p.tm].filter(Boolean), true)}
        <div class="ps-info">
          ${line.length ? `<div class="ps-line">${line.slice(0, 5).map(([v, k]) => `<span><b>${esc(String(v))}</b>${esc(k)}</span>`).join('')}</div>` : ''}
          ${p.proj ? `<div class="ps-proj"><div class="ps-bar"><i style="width:${Math.min(100, pctOf / 2.5)}%"></i><em style="left:${100 / 2.5}%"></em></div><span>${pctOf}% of the ${fmt(p.proj)}-point projection</span></div>` : ''}
          <div class="ps-team">${icon(team)}<div><b>${esc(team.name)}</b><span>${share != null ? `${share}% of their ${fmt(teamPts)} points` : ''}${opp && wp != null ? ` · ${wp}% to beat ${esc(opp.name)}` : ''}</span></div></div>
          ${also.length ? `<div class="ps-also">Also rostered by ${esc(teamList(also))}</div>` : ''}
        </div></div>`;
      const lineTxt = pro ? `${p.n} has ${fmt(p.pts)} points${p.proj ? ` against a ${fmt(p.proj)} projection` : ''}, carrying ${team.name}${share != null ? ` — ${share}% of their total` : ''}.`
        : `${p.n} is cooking: ${fmt(p.pts)} points for ${team.name}${p.proj ? `, way past the ${fmt(p.proj)} projection` : ''}!`;
      return { key: 'pstar', title: Lines.segmentTitle('pstar', voice(L)), html, dur: 16000, line: lineTxt, teamId: tid, pid: p.id };
    },
    // ---- The swing: the matchup whose win probability moved the most in the last hour, as one
    // big before -> after graphic, its chart, and the plays that did it.
    swing(L, pinM) {
      const now = Date.now(); let best = null;
      for (const m of (pinM ? L.matchups.filter((x) => x.id === pinM.id && x.home === pinM.home) : L.matchups)) {
        if (m.done || !m.series || m.series.length < 3) continue;
        const end = m.series[m.series.length - 1];
        if (now - end.t > 75 * 60 * 1000) continue; // nothing new lately
        let from = m.series[0]; for (const pt of m.series) if (end.t - pt.t <= 60 * 60 * 1000) { from = pt; break; }
        const d = end.wp - from.wp; if (!pinM && Math.abs(d) < 15) continue; const sc = Math.abs(d) + (pinM ? 0 : owed(m) * 0.6); if (!best || sc > best.sc) best = { m, d, from: from.wp, to: end.wp, t0: from.t, sc };
      }
      if (!best || (!pinM && Math.abs(best.d) < 15)) return null;
      const { m } = best; lastShown.set(m.id, Date.now()); const h = T(L, m.home), a = T(L, m.away), up = best.d > 0 ? h : a, dn = best.d > 0 ? a : h;
      const fromUp = Math.round(best.d > 0 ? best.from : 100 - best.from), toUp = Math.round(best.d > 0 ? best.to : 100 - best.to);
      // what drove it: player events for either team since the swing began
      const plays = (L.events || []).filter((e) => (e.team_id === m.home || e.team_id === m.away) && Date.parse(e.ts) >= best.t0 && !/stat_correction|injury/.test(e.kind))
        .sort((x, y) => Math.abs(Number(y.delta) || 0) - Math.abs(Number(x.delta) || 0)).slice(0, 3);
      const KIND = { pass_td: 'TD pass', rush_td: 'rushing TD', rec_td: 'TD catch', dst_score: 'defensive score', big_play: 'big play', interception: 'interception', fumble: 'fumble', fg_50: '50+ yd FG', big_day: 'big day', pass_milestone: 'yardage milestone', rush_milestone: 'yardage milestone', rec_milestone: 'yardage milestone' };
      const pro = voice(L) === 'pro';
      const html = `<div class="swing" style="--up:${esc(up.color)};--dn:${esc(dn.color)}">
        <div class="sw-head"><span class="sw-t">${icon(up)}<b>${esc(up.name)}</b></span><span class="sw-vs">vs</span><span class="sw-t">${icon(dn)}<b>${esc(dn.name)}</b></span></div>
        <div class="sw-big"><span class="sw-from">${fromUp}%</span><span class="sw-arrow">➜</span><span class="sw-to">${toUp}%</span><span class="sw-d">+${Math.abs(Math.round(best.d))} in the last hour</span></div>
        <canvas class="chart" id="swingChart" style="height:200px"></canvas>
        ${plays.length ? `<div class="sw-plays">${plays.map((e) => `<div>${headshot(e.player_id, e.pro_team, 'hs-sm')}<b>${esc(e.player_name || '')}</b><span>${esc(KIND[e.kind] || String(e.kind).replace(/_/g, ' '))} · ${esc(T(L, e.team_id).name)}</span><em>+${fmt(Math.abs(Number(e.delta) || 0))}</em></div>`).join('')}</div>` : ''}
      </div>`;
      const lineTxt = pro ? `The biggest swing of the hour: ${up.name} have gone from ${fromUp}% to ${toUp}% against ${dn.name}${plays[0] ? `, led by ${plays[0].player_name}` : ''}.`
        : `Whoa, ${up.name} went from ${fromUp}% to ${toUp}% in an hour${plays[0] ? ` thanks to ${plays[0].player_name}` : ''}!`;
      return { key: 'swing', matchup: m, rim: [h.color, a.color], title: Lines.segmentTitle('swing', voice(L)), html, dur: 16000, line: lineTxt, after() { drawChart($('swingChart'), m, h, a); } };
    },
    players(L) {
      if (!L.lineups.size) return null;
      const all = [];
      for (const [tid, ps] of L.lineups) for (const p of ps) all.push({ ...p, team: T(L, tid) });
      const starters = all.filter((p) => !p.bench);
      // who has played (points, most first); the rest of the five are the biggest projections still to play, with
      // their kickoff -- never a list of zeros before the games
      const played = starters.filter((p) => p.g !== 'pre' || p.pts > 0).sort((a, b) => b.pts - a.pts);
      const upcoming = starters.filter((p) => p.g === 'pre' && !(p.pts > 0)).sort((a, b) => (b.proj || 0) - (a.proj || 0));
      const top = played.slice(0, 5).concat(upcoming.slice(0, Math.max(0, 5 - Math.min(5, played.length))));
      const kick = (p) => { const g = D.nfl && (D.nfl.games || []).find((x) => [x.home.abbr, x.away.abbr].some((ab) => proKey(ab) === proKey(p.tm))); if (!g || !g.date) return '';
        return DTF('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(g.date)).replace(':00', ''); };
      const dud = starters.filter((p) => p.g === 'post' && p.proj >= 8 && p.pts < p.proj * 0.6).sort((a, b) => a.pts / a.proj - b.pts / b.proj)[0];
      const bench = all.filter((p) => p.bench).sort((a, b) => b.pts - a.pts)[0];
      const onField = starters.filter((p) => p.g === 'in').length, toPlay = starters.filter((p) => p.g === 'pre').length;
      const row = (p, i) => `<div class="prow"><div class="rk">${i + 1}</div>${headshot(p.id, p.tm, 'hs-md')}<div><b>${esc(p.n)}</b><span>${esc(p.pos)} · ${esc(p.tm || '')} · <span style="color:${esc(p.team.color)}">${esc(p.team.name)}</span>${p.g === 'in' ? ' · <b style="display:inline;color:var(--hot);font-size:14px">LIVE</b>' : ''}${p.g === 'pre' && !(p.pts > 0) && kick(p) ? ` · ${esc(kick(p))}` : ''}</span></div>${p.g === 'pre' && !(p.pts > 0) ? `<div class="pts proj">${fmt(p.proj || 0)}<small>PROJ</small></div>` : `<div class="pts">${fmt(p.pts)}</div>`}</div>${i + 1 === played.length && i < top.length - 1 ? `<div class="prow-sep">${voice(L) === 'pro' ? 'Still to play' : 'Still coming'}</div>` : ''}`;
      const html = `<div class="players-top">${top[0] ? playerCard(top[0], top[0].team, statBits(top[0].st)) : '<div></div>'}<div class="kp-ls">${top.slice(1).map((p, i) => row(p, i + 1)).join('')}<div class="kp-ft2">${onField || toPlay ? `${onField} on the field, ${toPlay} still to play` : dud ? `Biggest letdown: ${esc(dud.n)}, ${fmt(dud.pts)} of a projected ${fmt(dud.proj)}` : ''}</div></div></div>`;
      const p = top[0];
      const line = p && p.g === 'pre' && !(p.pts > 0) ? (voice(L) === 'pro' ? `Nobody has played yet. ${p.n} carries the biggest projection: ${fmt(p.proj || 0)} for ${p.team.name}.` : `Nobody's played yet, but ${p.n} is projected for ${fmt(p.proj || 0)} for ${p.team.name}!`)
        : p ? (voice(L) === 'pro' ? `${p.n} leads all of ${L.name} with ${fmt(p.pts)} points for ${p.team.name}.` : `${p.n} is the star of the week so far: ${fmt(p.pts)} points for ${p.team.name}!`) : '';
      return { key: 'players', title: Lines.segmentTitle('players', voice(L)), html, dur: 17000, line };
    },
    nfl(L) {
      const g = D.nfl.games; if (!g.length) return null;
      const poss = (x, side) => x.situation && x.situation.poss === side ? `<i class="poss${x.situation.red ? ' red' : ''}" title="ball">●</i>` : '';
      const starters = new Map();
      for (const LL of leagues) for (const ps of LL.lineups.values()) for (const p of ps) if (!p.bench && p.tm) starters.set(p.tm, (starters.get(p.tm) || 0) + 1);
      const order = { in: 0, pre: 1, post: 2 };
      const show = g.slice().sort((a, b) => order[a.state] - order[b.state] || a.date - b.date).slice(0, 9);
      const html = `<div class="nflg">${show.map((x) => {
        const n = (starters.get(x.home.abbr) || 0) + (starters.get(x.away.abbr) || 0);
        return `<div class="ng ${x.state === 'in' ? 'live' : ''}">
          <div class="r">${x.away.logo ? `<img src="${esc(x.away.logo)}" alt="">` : ''}<span class="n">${esc(x.away.abbr)}${poss(x, 'away')}</span><span class="s">${x.state === 'pre' ? '' : x.away.score}</span></div>
          <div class="r">${x.home.logo ? `<img src="${esc(x.home.logo)}" alt="">` : ''}<span class="n">${esc(x.home.abbr)}${poss(x, 'home')}</span><span class="s">${x.state === 'pre' ? '' : x.home.score}</span></div>
          ${x.situation && x.situation.dd ? `<div class="sit${x.situation.red ? ' red' : ''}">${x.situation.red ? '<em>RED ZONE</em>' : ''}${esc(x.situation.dd)}</div>` : ''}
          <div class="d"><b>${esc(x.state === 'pre' ? new Date(x.date).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }) : x.detail)}</b><span>${n ? n + ' fantasy starter' + (n === 1 ? '' : 's') : esc(x.broadcast)}</span></div></div>`;
      }).join('')}</div>`;
      const live = g.filter((x) => x.state === 'in').length;
      const line = live ? (voice(L) === 'pro' ? `${live} NFL game${live === 1 ? '' : 's'} in progress. Every snap moves the numbers.` : `${live} real game${live === 1 ? '' : 's'} on right now. Go team(s)!`)
        : (voice(L) === 'pro' ? 'No NFL games live at the moment. Here’s the slate.' : 'No real football on right now. Here’s what’s coming up!');
      return { key: 'nfl', title: Lines.segmentTitle('nfl', voice(L)), html, dur: 15000, line };
    },
    // Gamecast: one live NFL game on a field, told through this studio's league -- down & distance, the ball's
    // spot, the first-down line, the last play drawn (and animated) as an arrow, and every fantasy starter in
    // the game with whose team he's on, his live points and what the last play just did for him.
    // Away team's end zone on the left, home's on the right.
    gamecast(L, keepId) {
      // only a game with a play to draw: someone has the ball at a known spot (not at halftime / a quarter break)
      const atBreak = (x) => /half|end of|end \d|delayed|^end/i.test(String(x.detail || '')) || /^end (quarter|half|game)/i.test(String(x.situation.last || ''));
      const live = D.nfl.games.filter((x) => x.state === 'in' && x.situation && x.situation.poss && x.situation.spot && !atBreak(x));
      if (!live.length) return null;
      // every fantasy starter in a game, from this studio's league only (the other league has its own studio)
      const inGame = (x) => { const out = []; for (const LL of [L]) for (const [tid, ps] of LL.lineups) for (const p of ps) if (!p.bench && p.tm && (p.tm === x.home.abbr || p.tm === x.away.abbr)) out.push({ p, L: LL, tid }); return out; };
      // refreshing in place keeps the same game; otherwise red zone first, then the most fantasy starters, rotating
      const kept = keepId && live.find((x) => x.id === keepId);
      const ranked = live.slice().sort((a, b) => (b.situation.red - a.situation.red) || inGame(b).length - inGame(a).length);
      const g = kept || ranked[gcTurn++ % ranked.length], s = g.situation, H = g.home, A = g.away;
      const fan = inGame(g);
      // the ball's spot on a 0..100 field (0 = the away goal line on the left, 100 = the home goal line on the right)
      const m = /^([A-Z]{2,4})\s+(\d{1,2})$/.exec(String(s.spot || '').trim());
      let x = 50; if (m) { const yd = Number(m[2]); x = m[1] === H.abbr ? 100 - yd : m[1] === A.abbr ? yd : 50; }
      const dir = s.poss === 'home' ? -1 : s.poss === 'away' ? 1 : 0; // the offense attacks the other team's end zone
      const goalTo = dir < 0 ? 0 : 100, toGo = /goal/i.test(s.dd || '') ? Math.abs(goalTo - x) : s.dist;
      const fd = dir && toGo ? Math.max(0, Math.min(100, x + dir * toGo)) : null;
      const from = dir && s.gain != null && s.lastTeam === s.poss ? Math.max(0, Math.min(100, x - dir * s.gain)) : null;
      const offense = s.poss === 'home' ? H : A;
      // the last play's fantasy players: ESPN writes "P.Mahomes" -- match first initial + last name
      const SUF = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
      const tag = (n) => { const w = String(n || '').split(/\s+/).filter((t) => t && !SUF.test(t)); return w.length > 1 ? w[0][0] + '.' + w[w.length - 1] : null; };
      const inLast = (p) => { const t = tag(p.n); return !!(t && s.last && s.last.toLowerCase().includes(t.toLowerCase())); };
      // a new play animates; the same play on a 30-second refresh just redraws in place
      const animate = gcSeenPlay.get(g.id) !== s.last; gcSeenPlay.set(g.id, s.last);
      // field drawing: 1200 x 150; end zones 100 wide, 10 px a yard
      const X = (yd) => 100 + yd * 10, FH = 150;
      let lines = '';
      for (let yd = 5; yd < 100; yd += 5) lines += `<line x1="${X(yd)}" y1="0" x2="${X(yd)}" y2="${FH}" stroke="rgba(255,255,255,${yd % 10 ? 0.25 : 0.55})" stroke-width="${yd % 10 ? 1.5 : 2.5}"/>`;
      let nums = ''; for (let yd = 10; yd < 100; yd += 10) nums += `<text x="${X(yd)}" y="${FH - 12}" text-anchor="middle" class="gc-num">${yd <= 50 ? yd : 100 - yd}</text>`;
      let stripes = ''; for (let k = 0; k < 10; k++) stripes += `<rect x="${X(k * 10)}" y="0" width="100" height="${FH}" fill="${k % 2 ? '#2f8a3a' : '#35963f'}"/>`;
      const ez = (t, x0, flip) => `<rect x="${x0}" y="0" width="100" height="${FH}" fill="${esc(t.color)}"/><text x="${x0 + 50}" y="${FH / 2}" text-anchor="middle" dominant-baseline="middle" class="gc-ez" transform="rotate(${flip ? 90 : -90} ${x0 + 50} ${FH / 2})">${esc(t.abbr)}</text>`;
      const ay = FH * 0.55, len = from != null ? Math.abs(X(x) - X(from)) : 0;
      const arrow = from != null && len > 6 ? `<g class="gc-play${animate ? ' anim' : ''}"><line x1="${X(from)}" y1="${ay}" x2="${X(x) - dir * 14}" y2="${ay}" stroke="#111" stroke-width="5" style="--len:${len}"/><polygon class="gc-head" points="${X(x)},${ay} ${X(x) - dir * 18},${ay - 10} ${X(x) - dir * 18},${ay + 10}" fill="#111"/><circle cx="${X(from)}" cy="${ay}" r="8" fill="#111"/></g>` : '';
      const svg = `<svg class="gc-field" viewBox="0 0 1200 ${FH}" preserveAspectRatio="none">${stripes}${lines}${nums}${ez(A, 0, false)}${ez(H, 1100, true)}
        <line class="gc-los" x1="${X(x)}" y1="0" x2="${X(x)}" y2="${FH}" stroke="#3b82f6" stroke-width="5"/>
        ${fd != null && fd > 0 && fd < 100 ? `<line class="gc-fd${animate ? ' anim' : ''}" x1="${X(fd)}" y1="0" x2="${X(fd)}" y2="${FH}" stroke="#facc15" stroke-width="5"/>` : ''}${arrow}</svg>`;
      const pct = (yd) => (X(yd) / 1200 * 100).toFixed(2) + '%';
      const pinStart = animate && from != null ? from : x;
      const pin = `<div class="gc-pin${animate && from != null ? ' anim' : ''}" id="gcPin" data-to="${pct(x)}" style="left:${pct(pinStart)}">${offense.logo ? `<img src="${esc(offense.logo)}" alt="">` : `<b>${esc(offense.abbr)}</b>`}</div>`;
      const downTxt = s.dd || (s.down ? `${['', '1st', '2nd', '3rd', '4th'][s.down] || s.down + 'th'} & ${s.dist}` : '');
      const drive = s.drive ? s.drive.split(',').slice(0, 2).join(',') : '';
      const hwp = s.homeWp != null ? Math.round(s.homeWp * (s.homeWp <= 1 ? 100 : 1)) : null;
      const team = (t, side) => `<div class="gc-tm ${side}">${t.logo ? `<img src="${esc(t.logo)}" alt="">` : ''}<span class="gc-ab">${esc(t.abbr)}${offense === t ? ' <i class="poss">●</i>' : ''}</span><span class="gc-sc">${t.score}</span></div>`;
      // the fantasy side: each NFL team's fantasy starters, the ones in the last play first, then by points
      const now = Date.now(), recent = (f) => { const d = ptsDelta.get(f.L.id + ':' + f.p.id); return d && now - d.t < 4 * 60 * 1000 && Math.abs(d.d) >= 0.05 ? d.d : 0; };
      const col = (t) => fan.filter((f) => f.p.tm === t.abbr).sort((a, b) => (inLast(b.p) - inLast(a.p)) || b.p.pts - a.p.pts).slice(0, 4);
      const chip = (f) => { const ft = T(f.L, f.tid), d = recent(f), hit = inLast(f.p);
        return `<div class="gc-fp${hit ? ' hit' : ''}">${headshot(f.p.id, f.p.tm, 'hs-sm')}<span class="gc-fn"><b>${esc(f.p.n)}</b><em>${esc(f.p.pos)} · <span style="color:${esc(ft.color)}">${esc(ft.name)}</span></em></span>${d ? `<span class="gc-d ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : ''}${fmt(d)}</span>` : ''}<b class="gc-pts">${fmt(f.p.pts)}</b></div>`; };
      const colHtml = (t) => { const c = col(t); return `<div class="gc-fc"><h5>${esc(t.abbr)}${offense === t ? ' <span>on offense</span>' : ''}</h5>${c.length ? c.map(chip).join('') : '<div class="gc-none">No fantasy starters</div>'}</div>`; };
      const hits = fan.filter((f) => inLast(f.p));
      const html = `<div class="gc">
        <div class="gc-top">${team(A, 'a')}<div class="gc-clock"><b>${esc(g.detail || '')}</b>${s.red ? '<em>RED ZONE</em>' : ''}${fan.length ? `<span>${fan.length} fantasy starter${fan.length === 1 ? '' : 's'} in this game</span>` : ''}</div>${team(H, 'h')}</div>
        <div class="gc-stats"><div><small>Down</small><b>${esc(downTxt || '—')}</b></div><div><small>Ball on</small><b>${esc(s.spot)}</b></div><div><small>Drive</small><b>${esc(drive || '—')}</b></div></div>
        <div class="gc-wrap">${pin}${svg}</div>
        ${s.last ? `<div class="gc-last${animate ? ' anim' : ''}"><small>Last play</small><span>${esc(s.last)}</span></div>` : ''}
        ${fan.length ? `<div class="gc-fan">${colHtml(A)}${colHtml(H)}</div>` : ''}
        ${hwp != null ? `<div class="gc-wp"><span style="width:${100 - hwp}%;background:${esc(A.color)}">${A.abbr} ${100 - hwp}%</span><span style="width:${hwp}%;background:${esc(H.color)}">${hwp}% ${H.abbr}</span></div>` : ''}
      </div>`;
      // the anchor talks fantasy first: who the last play just paid (or cost), then the red zone, then the situation
      const pro = voice(L) === 'pro', who = offense.name, last = (n) => String(n).split(/\s+/).filter((t) => !SUF.test(t)).pop();
      const hit = hits.map((f) => ({ f, d: recent(f) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
      const owners = (f) => [...new Set(fan.filter((o) => o.p.id === f.p.id).map((o) => T(o.L, o.tid).name))].join(' and ');
      const line = hit && hit.d >= 0.1
        ? (pro ? `${last(hit.f.p.n)} just added ${fmt(hit.d)} for ${owners(hit.f)}. ${downTxt} at the ${s.spot}.` : `Cha-ching! ${last(hit.f.p.n)} just put up ${fmt(hit.d)} for ${owners(hit.f)}!`)
        : hit && hit.d <= -0.1
        ? (pro ? `That one hurt: ${last(hit.f.p.n)} loses ${fmt(-hit.d)} for ${owners(hit.f)}.` : `Ouch! ${last(hit.f.p.n)} just cost ${owners(hit.f)} ${fmt(-hit.d)}.`)
        : s.red ? (pro ? `${who} are in the red zone, ${downTxt} at the ${s.spot}${fan.some((f) => f.p.tm === offense.abbr) ? ` -- ${fan.filter((f) => f.p.tm === offense.abbr).length} fantasy starters on this offense` : ''}.` : `Red zone alert! ${who} are knocking on the door.`)
        : (pro ? `${A.name} ${A.score}, ${H.name} ${H.score}. ${who} with the ball, ${downTxt} at the ${s.spot}.` : `${who} have the ball — ${downTxt} at the ${s.spot}. Let’s go!`);
      return { key: 'gamecast', gameId: g.id, title: Lines.segmentTitle('gamecast', voice(L)), html, dur: 16000, line,
        after() { const pinEl = $('gcPin'); if (pinEl && pinEl.classList.contains('anim')) setTimeout(() => { pinEl.style.left = pinEl.dataset.to; }, 450); } };
    },
    // ---- season analysis (desk-analytics.js) ----
    drama(L) {
      const A = window.DeskAnalytics && DeskAnalytics.drama(L); if (!A) return null;
      const pro = voice(L) === 'pro';
      const gameRow = (g, i) => { const h = T(L, g.h), a = T(L, g.a); return `<div class="an-row"><span class="an-rk">${i + 1}</span><span>${icon(h)} <b style="color:${esc(h.color)}">${esc(h.name)}</b> ${fmt(g.hs)} – ${fmt(g.as)} <b style="color:${esc(a.color)}">${esc(a.name)}</b> ${icon(a)}<em>Wk ${g.week} · ${g.lc} lead change${g.lc === 1 ? '' : 's'}</em></span><b class="an-big">${g.ex}</b></div>`; };
      const teamRow = (t) => { const x = T(L, t.id); return `<div class="pl"><span>${icon(x)} <b style="color:${esc(x.color)}">${esc(x.name)}</b></span><b>${Math.round(t.avg)}</b></div>`; };
      const html = `<div class="an-2"><div><h4>${pro ? 'Most exciting games of the season' : 'The wildest games so far'}</h4>${A.top.map(gameRow).join('')}<div class="an-foot">Excitement = total win-probability movement during the game</div></div>
        <div><h4>${pro ? 'Drama rating' : 'Who brings the drama'}</h4>${A.teams.slice(0, 5).map(teamRow).join('')}<h4 style="margin-top:14px">${pro ? 'Steadiest games' : 'Snooze-fest teams'}</h4>${A.teams.slice(-2).reverse().map(teamRow).join('')}</div></div>`;
      const g = A.top[0], wt = A.weekTop;
      const line = pro ? `Game of the year so far: ${T(L, g.h).name} vs ${T(L, g.a).name} in week ${g.week} — ${g.ex} points of win-probability swing.${wt && wt.week !== g.week ? ` Last week’s thriller: ${T(L, wt.h).name} vs ${T(L, wt.a).name}.` : ''}` : `The craziest game this year? ${T(L, g.h).name} vs ${T(L, g.a).name}, week ${g.week}. ${A.teams[0] ? `${T(L, A.teams[0].id).name} games are pure chaos.` : ''}`;
      return { key: 'drama', title: pro ? 'Excitement index' : 'Drama meter', html, dur: 17000, line };
    },
    comebacks(L) {
      const A = window.DeskAnalytics && DeskAnalytics.comebacks(L); if (!A || !A.comebacks.length) return null;
      const pro = voice(L) === 'pro';
      const row = (x, i, kind) => { const w = T(L, x.w), l = T(L, x.l), g = x.g; const ws = g.h === x.w ? g.hs : g.as, ls = g.h === x.w ? g.as : g.hs;
        return `<div class="an-row"><span class="an-rk">${i + 1}</span><span>${icon(kind === 'cb' ? w : l)} <b style="color:${esc((kind === 'cb' ? w : l).color)}">${esc((kind === 'cb' ? w : l).name)}</b> <em>${kind === 'cb' ? `beat ${esc(l.name)}` : `lost to ${esc(w.name)}`} ${fmt(ws)}–${fmt(ls)} · Wk ${g.week}</em></span><b class="an-big">${pctText(kind === 'cb' ? x.low : x.high)}</b></div>`; };
      const html = `<div class="an-2"><div><h4>${pro ? 'Biggest comebacks' : 'Never say die'} <small>lowest win % before winning</small></h4>${A.comebacks.map((x, i) => row(x, i, 'cb')).join('')}</div>
        <div><h4>${pro ? 'Biggest collapses' : 'Oof, those hurt'} <small>highest win % before losing</small></h4>${A.collapses.map((x, i) => row(x, i, 'co')).join('') || '<div class="pl">No big collapses yet</div>'}
        ${A.clutch ? `<div class="callout" style="margin-top:12px"><small>${pro ? 'Comeback kings' : 'Never out of it'}</small><b>${esc(T(L, A.clutch.id).name)}</b><span>won ${A.clutch.trailedWon} of ${A.clutch.trailed} games after falling to 25% or lower</span></div>` : ''}</div></div>`;
      const c = A.comebacks[0];
      const line = pro ? `The comeback of the year: ${T(L, c.w).name} were down to ${pctText(c.low)} against ${T(L, c.l).name} in week ${c.g.week} — and won.` : `${T(L, c.w).name} were at ${pctText(c.low)} and STILL won! Week ${c.g.week}. Never give up!`;
      return { key: 'comebacks', title: pro ? 'Comebacks & collapses' : 'Comebacks & heartbreaks', html, dur: 17000, line };
    },
    timing(L) {
      const A = window.DeskAnalytics && DeskAnalytics.timing(L); if (!A || !A.teams.length) return null;
      const pro = voice(L) === 'pro', W = A.windows.filter((w) => A.leagueShare[w] > 0.02);
      const head = `<div class="tm-row tm-head"><span></span>${W.map((w) => `<span>${esc(A.windowName[w].replace(' night', '').replace('Sunday ', 'Sun '))}</span>`).join('')}<span>${pro ? 'Identity' : 'Their thing'}</span></div>`;
      const rows = A.teams.slice(0, 10).map((t) => { const x = T(L, t.id); return `<div class="tm-row"><span>${icon(x)} <b style="color:${esc(x.color)}">${esc(x.name)}</b></span>${W.map((w) => { const v = t.share[w], lv = A.leagueShare[w]; return `<span class="tm-cell ${v > lv * 1.25 ? 'hi' : v < lv * 0.75 ? 'lo' : ''}">${Math.round(v * 100)}%</span>`; }).join('')}<span class="tm-id">${t.ident ? esc(A.windowName[t.ident]) + ' team' : ''}</span></div>`; }).join('');
      const html = `<div class="tm" style="--cols:${W.length}">${head}${rows}<div class="tm-row tm-lg"><span>${pro ? 'League average' : 'Everybody'}</span>${W.map((w) => `<span>${Math.round(A.leagueShare[w] * 100)}%</span>`).join('')}<span></span></div></div>
        ${A.mondayMagic && A.mondayMagic.monGain > 0 ? `<div class="an-foot">${pro ? 'Monday Night magic' : 'Monday night heroes'}: ${esc(T(L, A.mondayMagic.id).name)} +${Math.round(A.mondayMagic.monGain)} win-% points gained from Monday on this season</div>` : ''}`;
      const t0 = A.teams.find((t) => t.ident); if (!t0) return null;
      const line = pro ? `${T(L, t0.id).name} are a true ${A.windowName[t0.ident]} team: ${Math.round(t0.share[t0.ident] * 100)}% of their points, versus ${Math.round(A.leagueShare[t0.ident] * 100)}% league-wide.` : `${T(L, t0.id).name} come alive on ${A.windowName[t0.ident]}! ${Math.round(t0.share[t0.ident] * 100)}% of their points.`;
      return { key: 'timing', title: pro ? 'When they score' : 'Prime time players', html, dur: 17000, line };
    },
    lineupiq(L) {
      const A = window.DeskAnalytics && DeskAnalytics.lineupIQ(L); if (!A) return null;
      const pro = voice(L) === 'pro';
      const html = `<div class="an-2"><div><h4>${pro ? 'Lineup IQ' : 'Who sets the best lineup'} <small>points scored vs best possible</small></h4>${A.teams.map((t) => { const x = T(L, t.id); return `<div class="iq"><span>${icon(x)} <b style="color:${esc(x.color)}">${esc(x.name)}</b></span><span class="iq-bar"><i style="width:${Math.max(0, (t.eff - 0.7) / 0.3 * 100)}%;background:${esc(x.color)}"></i></span><b>${Math.round(t.eff * 100)}%</b></div>`; }).join('')}</div>
        <div><h4>${pro ? 'Points left on the bench' : 'Bench regret'}</h4>${A.teams.slice().sort((a, b) => b.lost - a.lost).slice(0, 5).map((t) => { const x = T(L, t.id); return `<div class="pl"><span>${icon(x)} ${esc(x.name)}${t.costly ? `<em>${t.costly} loss${t.costly === 1 ? '' : 'es'} from it</em>` : ''}</span><b>${fmt(t.lost)}</b></div>`; }).join('')}
        <div class="an-foot">${A.weeks.length === 1 ? `Week ${A.weeks[0]}` : `Weeks ${A.weeks[0]}–${A.weeks[A.weeks.length - 1]}`} · best lineup with the same positions</div></div></div>`;
      const best = A.teams[0], worst = A.worstWeek;
      const line = pro ? `${T(L, best.id).name} have the sharpest lineups, getting ${Math.round(best.eff * 100)}% of their best possible score. ${worst && worst.lost >= 10 ? `${T(L, worst.id).name} left ${fmt(worst.lost)} on the bench in week ${worst.week}${worst.costly ? ' — and it cost them the game' : ''}.` : ''}` : `${T(L, best.id).name} are lineup geniuses! ${worst && worst.lost >= 10 ? `${T(L, worst.id).name}… left ${fmt(worst.lost)} on the bench. Yikes.` : ''}`;
      return { key: 'lineupiq', title: pro ? 'Lineup IQ' : 'Lineup smarts', html, dur: 17000, line };
    },
    projections(L) {
      const A = window.DeskAnalytics && DeskAnalytics.projections(L); if (!A) return null;
      const pro = voice(L) === 'pro';
      const teamRow = (t) => { const x = T(L, t.id); return `<div class="pl"><span>${icon(x)} <b style="color:${esc(x.color)}">${esc(x.name)}</b><em>beat it ${t.beat} of ${t.n} weeks</em></span><b class="${t.avg >= 0 ? 'mv-up' : 'mv-dn'}">${t.avg >= 0 ? '+' : ''}${fmt(t.avg)}</b></div>`; };
      const plRow = (p) => `<div class="pl">${headshot(p.id, p.tm, 'hs-sm')}<span>${esc(p.n)}<em>${esc(p.pos)} · ${esc(T(L, p.team).name)}</em></span><b class="${p.avg >= 0 ? 'mv-up' : 'mv-dn'}">${p.avg >= 0 ? '+' : ''}${fmt(p.avg)}</b></div>`;
      const html = `<div class="an-2"><div><h4>${pro ? 'Teams vs their projections' : 'Who beats the experts'} <small>avg points over/under per week</small></h4>${A.teams.slice(0, 4).map(teamRow).join('')}<div style="height:8px"></div>${A.teams.slice(-3).map(teamRow).join('')}</div>
        <div>${A.overs.length ? `<h4>${pro ? 'Players beating projections' : 'Overachievers'}</h4>${A.overs.slice(0, 4).map(plRow).join('')}<h4 style="margin-top:12px">${pro ? 'Players missing projections' : 'Underachievers'}</h4>${A.unders.slice(0, 3).map(plRow).join('')}` : '<h4>Players</h4><div class="pl">Player stats start once lineups are saved for a full week</div>'}</div></div>`;
      const top = A.teams[0], bot = A.teams[A.teams.length - 1];
      const line = top ? (pro ? `ESPN keeps underrating ${T(L, top.id).name}: ${fmt(top.avg)} points a week over projection. ${bot ? `${T(L, bot.id).name} keep falling short.` : ''}` : `${T(L, top.id).name} keep proving the experts wrong — +${fmt(top.avg)} a week!`) : '';
      return { key: 'projections', title: pro ? 'Beating the projections' : 'Experts vs reality', html, dur: 16000, line };
    },
    moves(L) {
      const A = window.DeskAnalytics && DeskAnalytics.moves(L); if (!A || (!A.pickups.length && !A.trades.length)) return null;
      const pro = voice(L) === 'pro';
      const pick = (x) => { const tm = T(L, x.team); return `<div class="pl">${headshot(x.it.player_id, x.it.pro, 'hs-sm')}<span>${esc(x.it.name || 'Player')}<em>${esc(x.it.pos || '')} · <span style="color:${esc(tm.color)}">${esc(tm.name)}</span> · ${x.t.kind === 'waiver' ? 'waivers' : 'free agent'}, wk ${x.t.week}</em></span><b>${x.weeks ? fmt(x.started) : '—'}</b></div>`; };
      const trade = (x) => `<div class="trd">${x.sides.map((sd, i) => { const tm = T(L, sd.team); return `<div class="trd-s ${i === 0 && x.sides[0].pts > x.sides[1].pts ? 'win' : ''}"><b style="color:${esc(tm.color)}">${icon(tm)} ${esc(tm.name)}</b><span>got ${esc(sd.got.map((g) => g.name || 'a player').join(', '))}</span><em>${fmt(sd.pts)} pts started since</em></div>`; }).join('<span class="trd-vs">⇄</span>')}<small>Week ${x.t.week} trade</small></div>`;
      const html = `<div class="an-2"><div><h4>${pro ? 'Best pickups' : 'Best grabs'} <small>points scored as a starter since</small></h4>${A.pickups.map(pick).join('') || '<div class="pl">No pickups yet</div>'}</div><div><h4>${pro ? 'Trade scorecard' : 'Who won the trade?'}</h4>${A.trades.map(trade).join('') || '<div class="pl">No trades yet</div>'}</div></div>
        <div class="an-foot">Points since the move count weeks with saved lineups (week 12 on)</div>`;
      const p = A.pickups[0];
      const line = p && p.weeks ? (pro ? `Best pickup so far: ${p.it.name} — ${fmt(p.started)} points as a starter for ${T(L, p.team).name}.` : `${T(L, p.team).name} struck gold with ${p.it.name}: ${fmt(p.started)} points!`) : (pro ? 'Grading the league’s moves.' : 'Who’s winning the waiver wire?');
      return { key: 'moves', title: pro ? 'Waiver & trade grades' : 'Who won the moves', html, dur: 16000, line };
    },
    reportcards(L) {
      const A = window.DeskAnalytics && DeskAnalytics.reportCards(L); if (!A) return null;
      const pro = voice(L) === 'pro';
      const html = `<div class="rc-grid">${A.cards.map((c) => { const x = T(L, c.id); return `<div class="rc" style="--c:${esc(x.color)}"><div class="rc-g rc-${esc(c.letter[0])}">${esc(c.letter)}</div><div><b>${icon(x)} ${esc(x.name)}</b><span>${fmt(c.pts)} · ${c.won ? 'W' : 'L'}${c.notes.length ? ' · ' + esc(c.notes.slice(0, 2).join(', ')) : ''}</span></div></div>`; }).join('')}</div>`;
      const top = A.cards[0], bot = A.cards[A.cards.length - 1];
      const line = pro ? `Week ${A.week} report cards: ${T(L, top.id).name} earn an ${top.letter}. ${T(L, bot.id).name}: ${bot.letter}.` : `Report cards are in! ${T(L, top.id).name} get an ${top.letter}. ${T(L, bot.id).name}… ${bot.letter}. See me after class.`;
      return { key: 'reportcards', title: pro ? `Week ${A.week} report cards` : `Week ${A.week} grades`, html, dur: 18000, line };
    },
    bracket(L) {
      const br = bracketOf(L); if (!br) return null;
      const show = br.phase !== 'projected' || L.regEnd - L.week <= 2;
      if (!show || br.phase === 'offseason') return null;
      const pro = voice(L) === 'pro';
      const slot = (id, sc, win, lose, g) => {
        if (!id) return `<div class="bk-slot empty"><span class="bk-seed"></span><span class="bk-nm">TBD</span><span class="bk-sc"></span></div>`;
        const t = T(L, id);
        return `<div class="bk-slot ${win ? 'win' : ''} ${lose ? 'lose' : ''}" style="--c:${esc(t.color)}"><span class="bk-seed">${br.seedOf.get(id) || ''}</span>${icon(t)}<span class="bk-nm">${esc(t.name)}</span><span class="bk-sc">${sc != null && (g && g.started) ? fmt(sc) : ''}</span></div>`;
      };
      const cols = br.rounds.map((rd, ri) => `<div class="bk-col"><div class="bk-rd">${esc(rd.name)}<small>${rd.weeks.length > 1 ? `Weeks ${rd.weeks.join(' + ')}` : `Week ${rd.weeks[0]}`}</small></div>${rd.games.map((g, gi) => {
        if (g.bye) return `<div class="bk-game bye" data-r="${ri}" data-g="${gi}">${slot(g.a, null, false, false)}<div class="bk-bye">${pro ? 'First-round bye' : 'Bye week!'}</div></div>`;
        const gm = L.matchups.find((x) => x.id === g.matchupId), hw = g.live && gm && halfway(L, gm), on = g.live && !(gm && !begun(L, gm)), live = hw ? '<span class="bk-live">HALFWAY</span>' : on ? `<span class="bk-live${gm && !onAir(L, gm) ? ' idle' : ''}">${gm && !onAir(L, gm) ? 'IN PROGRESS' : 'LIVE'}${g.weeks.length > 1 && g.leg ? ` · WEEK ${g.leg} OF ${g.weeks.length}` : ''}</span>` : '';
        return `<div class="bk-game ${on && !hw ? 'live' : ''}" data-r="${ri}" data-g="${gi}">${live}${slot(g.a, g.sa, g.done && g.winner === g.a, g.done && g.winner !== g.a, g)}${slot(g.b, g.sb, g.done && g.winner === g.b, g.done && g.winner !== g.b, g)}</div>`;
      }).join('')}</div>`).join('');
      const ch = br.champion ? T(L, br.champion) : null;
      const html = `<div class="bk ${br.phase === 'projected' ? 'proj' : ''}">${cols}<div class="bk-col bk-champ"><div class="bk-rd">${pro ? 'Champion' : 'Champ!'}<small>${L.year}</small></div><div class="bk-trophy">${ch ? `${icon(ch)}<b style="color:${esc(ch.color)}">${esc(ch.name)}</b>` : '<span class="bk-cup">★</span><b>?</b>'}</div></div><svg class="bk-lines"></svg></div>
        ${br.phase === 'projected' ? `<div class="bk-note">${pro ? `Projected — if the playoffs started today. ${br.byes ? `Top ${br.byes} seeds get a bye.` : ''}` : `If the playoffs started today… ${br.byes ? `top ${br.byes} get a bye!` : ''}`}</div>` : ''}`;
      const cr = br.curRound;
      const line = br.phase === 'projected' ? (pro ? `If the season ended today, ${T(L, br.seeds[0].id).name} would be the top seed.` : `Right now ${T(L, br.seeds[0].id).name} would be the #1 seed!`)
        : ch ? (pro ? `${ch.name}: your ${L.year} ${L.name} champions.` : `${ch.name} won it all!`)
        : cr && cr.games.every((g) => g.bye || g.done) ? `The ${cr.name.toLowerCase()} round is done: ${listTxt(cr.games.filter((g) => !g.bye).map((g) => T(L, g.winner).name))} ${cr.games.filter((g) => !g.bye).length === 1 ? 'is' : 'are'} through.`
        : cr ? (pro ? `${cr.name} ${cr.weeks.length > 1 ? 'weeks' : 'week'} in ${L.name}. ${cr.games.filter((g) => !g.bye).length} game${cr.games.filter((g) => !g.bye).length === 1 ? '' : 's'} on the board.` : `It’s ${cr.name.toLowerCase()} time! Win or go home.`)
        : (pro ? 'The road to the title.' : 'Here’s the bracket!');
      return { key: 'bracket', title: br.phase === 'projected' ? (pro ? 'Projected bracket' : 'Playoff picture') : (pro ? 'Playoff bracket' : 'The bracket'), html, dur: 18000, line, after() { drawBracketLines(); } };
    },
    tale(L) {
      const br = bracketOf(L); if (!br || !br.final || !br.final.a || !br.final.b) return null;
      const a = br.final.a, b = br.final.b, pro = voice(L) === 'pro';
      const stats = (id) => {
        const rows = new Map();
        for (const r of L.summary) { if (r.team_id !== id || !r.all_starters_done) continue; const ex = rows.get(r.week); if (!ex || r.ts > ex.ts) rows.set(r.week, r); }
        const sc = [...rows.values()].filter((r) => r.week <= L.regEnd).map((r) => Number(r.actual_score));
        const rec = (L.actualRec && L.actualRec.get(id)) || { w: 0, l: 0, t: 0 };
        const path = br.rounds.slice(0, -1).map((rd) => rd.games.find((g) => g.a === id || g.b === id)).filter(Boolean).map((g) => g.bye ? 'Bye' : `W ${fmt(g.a === id ? g.sa : g.sb)}–${fmt(g.a === id ? g.sb : g.sa)} vs ${T(L, g.a === id ? g.b : g.a).name}`);
        return { seed: br.seedOf.get(id), rec: `${rec.w}-${rec.l}${rec.t ? '-' + rec.t : ''}`, avg: sc.length ? sc.reduce((x, y) => x + y, 0) / sc.length : 0, high: sc.length ? Math.max(...sc) : 0, path };
      };
      const A = stats(a), B = stats(b), tA = T(L, a), tB = T(L, b);
      const row = (k, va, vb, better) => `<div class="tt-row"><span class="${better === 1 ? 'tt-w' : ''}">${esc(va)}</span><small>${esc(k)}</small><span class="${better === 2 ? 'tt-w' : ''}">${esc(vb)}</span></div>`;
      const cmp = (x, y, hi = true) => (x === y ? 0 : (x > y) === hi ? 1 : 2);
      const hh = h2h(L, a, b);
      const html = `<div class="tt"><div class="tt-head"><div style="--c:${esc(tA.color)}">${icon(tA)}<b>${esc(tA.name)}</b></div><span class="tt-vs">VS</span><div style="--c:${esc(tB.color)}">${icon(tB)}<b>${esc(tB.name)}</b></div></div>
        ${row(pro ? 'Seed' : 'Seed', '#' + A.seed, '#' + B.seed, cmp(A.seed, B.seed, false))}
        ${row(pro ? 'Regular-season record' : 'Record', A.rec, B.rec, 0)}
        ${row(pro ? 'Points per game' : 'Avg points', fmt(A.avg), fmt(B.avg), cmp(A.avg, B.avg))}
        ${row(pro ? 'Season high' : 'Best week', fmt(A.high), fmt(B.high), cmp(A.high, B.high))}
        ${row(pro ? 'Road to the final' : 'How they got here', A.path.join(' · ') || '—', B.path.join(' · ') || '—', 0)}
        ${hh ? `<div class="tt-h2h">${esc(hh)}</div>` : ''}</div>`;
      const fav = br.final.wp != null ? (br.final.wp >= 50 ? tA : tB) : (A.avg >= B.avg ? tA : tB);
      const line = pro ? `Tale of the tape: the ${A.seed}-seed ${tA.name} against the ${B.seed}-seed ${tB.name}. ${hh || ''}` : `It’s ${tA.name} vs ${tB.name} for all the marbles! Our gut says ${fav.name}.`;
      return { key: 'tale', title: pro ? 'Tale of the tape' : 'The matchup', html, dur: 18000, line };
    },
    champLive(L) {
      const br = bracketOf(L); if (!br || !br.final || !br.final.a) return null;
      const m = L.matchups.find((x) => (x.home === br.final.a && x.away === br.final.b) || (x.home === br.final.b && x.away === br.final.a));
      if (!m) return null;
      const seg = SEGMENTS.spotlight(L, m, br.final.weeks.length > 1 ? (voice(L) === 'pro' ? `Two-week final: weeks ${br.final.weeks.join(' + ')} combined` : 'Two weeks, scores added together!') : '');
      seg.key = 'champLive'; seg.title = voice(L) === 'pro' ? `The Championship${br.final.weeks.length > 1 ? ` · Week ${br.final.leg || 1} of ${br.final.weeks.length}` : ''}` : `The Big Game${br.final.weeks.length > 1 ? ` (week ${br.final.leg || 1} of ${br.final.weeks.length})` : ''}`;
      if (!CALM && br.final.weeks.length > 1) seg.html += `<div class="h2h">${voice(L) === 'pro' ? `Two-week final: weeks ${br.final.weeks.join(' + ')} combined` : `Two weeks, scores added together!`}</div>`;
      seg.dur = 20000;
      return seg;
    },
    champion(L) {
      const br = bracketOf(L); if (!br || !br.champion) return null;
      const t = T(L, br.champion), f = br.final, opp = T(L, f.winner === f.a ? f.b : f.a), pro = voice(L) === 'pro';
      const rec = (L.actualRec && L.actualRec.get(br.champion)) || { w: 0, l: 0 };
      const path = br.rounds.map((rd) => { const g = rd.games.find((x) => x.a === br.champion || x.b === br.champion); if (!g) return ''; if (g.bye) return `<li><b>${esc(rd.name)}</b> Bye</li>`; const me = g.a === br.champion; const lv = g.sa === g.sb; /* (level: the better seed goes through) */ return `<li><b>${esc(rd.name)}</b> ${lv ? 'level with' : 'beat'} ${esc(T(L, me ? g.b : g.a).name)} ${fmt(me ? g.sa : g.sb)}–${fmt(me ? g.sb : g.sa)}${lv ? ', on the better seed' : ''}</li>`; }).join('');
      const html = `<div class="ch-card" style="--c:${esc(t.color)}"><div class="ch-cup">★</div><div class="ch-logo">${icon(t)}</div><div class="ch-name">${esc(t.name)}</div><div class="ch-sub">${L.year} ${esc(L.name)} ${pro ? 'Champions' : 'Champs!'}</div><ul class="ch-path">${path}</ul><div class="ch-foot">#${br.seedOf.get(br.champion)} seed · ${recTxt(rec)} regular season</div></div>`;
      const line = pro ? `${t.name} are the ${L.year} ${L.name} champions, ${f.sa === f.sb ? `level with ${opp.name} and through on the better seed` : `beating ${opp.name} in the final`}.` : `All hail ${t.name}, ${L.year} champs! Sorry, ${opp.name}.`;
      return { key: 'champion', title: pro ? 'Your champions' : 'The champs', html, dur: 18000, line };
    },
    seasonfilm(L) { const pro = voice(L) === 'pro'; return filmSeg(L, 'season', 'The season in review', pro ? `The ${L.year} ${L.name} season, start to finish.` : `Let’s look back at the whole ${L.year} season!`); },
    awardsnight(L) { return filmSeg(L, 'awards', 'Awards night', voice(L) === 'pro' ? `It’s ${L.name} awards night.` : 'It’s awards night! Who’s taking one home?'); },
    whip(L) {
      const live = L.matchups.filter((m) => inPlay(L, m)).sort((a, b) => drama(b) - drama(a));
      if (!live.length) return null;
      const seg = SEGMENTS.spotlight(L, live[whipTurn++ % live.length]);
      seg.key = 'whip'; seg.title = Lines.segmentTitle('whip', voice(L)); seg.dur = 11000;
      return seg;
    },
    countdown(L) {
      const next = D.nfl.games.filter((g) => g.state === 'pre').sort((a, b) => a.date - b.date)[0];
      if (!next) return null;
      const slate = D.nfl.games.filter((g) => g.state === 'pre' && g.date - next.date < 60 * 60 * 1000);
      const starters = new Map();
      for (const ps of L.lineups.values()) for (const p of ps) if (!p.bench && p.tm) starters.set(p.tm, (starters.get(p.tm) || 0) + 1);
      const inWindow = slate.reduce((n, g) => n + (starters.get(g.home.abbr) || 0) + (starters.get(g.away.abbr) || 0), 0);
      const html = `<div class="cd-wrap"><div class="cd-k">${voice(L) === 'pro' ? 'Next kickoff' : 'Kickoff in'}</div><div class="cd-big" id="cdBig">--:--:--</div>
        <div class="cd-sub">${esc(new Date(next.date).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'long', hour: 'numeric', minute: '2-digit' }))} · ${slate.length} game${slate.length === 1 ? '' : 's'}${inWindow ? ` · ${inWindow} ${esc(L.name)} starter${inWindow === 1 ? '' : 's'} playing` : ''}</div>
        <div class="cd-games">${slate.slice(0, 8).map((g) => `<span>${g.away.logo ? `<img src="${esc(g.away.logo)}" alt="">` : ''}${esc(g.away.abbr)} @ ${esc(g.home.abbr)}${g.home.logo ? `<img src="${esc(g.home.logo)}" alt="">` : ''}</span>`).join('')}</div></div>`;
      const line = voice(L) === 'pro' ? `We’re counting down to kickoff. ${slate.length} games in the first window.` : `Almost game time! Grab your snacks — ${slate.length} games coming up.`;
      return { key: 'countdown', title: Lines.segmentTitle('countdown', voice(L)), html, dur: 14000, line,
        after() { const tick = () => { const el = $('cdBig'); if (!el) return clearInterval(cdTimer); const ms = Math.max(0, next.date - Date.now()), h = Math.floor(ms / 3600000), mm = Math.floor(ms / 60000) % 60, ss = Math.floor(ms / 1000) % 60; el.textContent = (h ? h + ':' : '') + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0'); }; clearInterval(cdTimer); cdTimer = setInterval(tick, 1000); tick(); } };
    },
    preview(L) {
      // (a look ahead: only the games still to be decided -- a finished one here read as if it were still on)
      const ms = L.matchups.filter((m) => !settled(L, m)); if (!ms.length) return null;
      const html = `<div class="grid-sb">${poFirst(L, ms).map((m) => {
        const h = T(L, m.home), a = T(L, m.away), o = liveOdds(m), favH = o >= 50, live = started(m);
        return `<div class="sb${isConsolation(L, m) ? ' cons' : ''}">${isConsolation(L, m) ? `<i class="sb-cons">${consName(L, m).toUpperCase()}</i>` : ''}
          <div class="row ${favH ? 'lead' : ''}" style="--c:${esc(h.color)}">${icon(h)}<span class="n">${esc(h.name)}</span><span class="s">${fmt(m.hx)}</span></div>
          <div class="row ${!favH ? 'lead' : ''}" style="--c:${esc(a.color)}">${icon(a)}<span class="n">${esc(a.name)}</span><span class="s">${fmt(m.ax)}</span></div>
          <div class="wpbar" style="height:10px;margin-top:10px"><i style="width:${o}%;background:${esc(h.color)}"></i><i style="width:${100 - o}%;background:${esc(a.color)}"></i></div>
          <div class="meta"><span>${onAir(L, m) ? 'Live' : live ? 'In progress' : 'Projected'}</span><span>${pctText(Math.max(o, 100 - o))} ${esc(favH ? h.name : a.name)}</span></div></div>`;
      }).join('')}</div>`;
      const tight = ms.slice().sort((x, y) => Math.abs(liveOdds(x) - 50) - Math.abs(liveOdds(y) - 50))[0];
      const line = voice(L) === 'pro' ? `The closest matchup on paper: ${T(L, tight.home).name} and ${T(L, tight.away).name}, nearly a coin flip.` : `Keep an eye on ${T(L, tight.home).name} vs ${T(L, tight.away).name}. That one’s a toss-up!`;
      return { key: 'preview', title: Lines.segmentTitle('preview', voice(L)), html, dur: 16000, line };
    },
    // Team Focus: one team's season so far, where they stand and what this week means.
    focus(L, pinned) {
      const st = L.standings || []; if (st.length < 2 || !L.week) return null;
      // the week-by-week story from the saved results (latest row per team per week)
      const last = new Map();
      for (const r of L.summary) { if (r.week >= L.week) continue; const k = r.week + '|' + r.team_id; const ex = last.get(k); if (!ex || r.ts > ex.ts) last.set(k, r); }
      const byWeekMatch = new Map();
      for (const r of last.values()) { const k = r.week + '|' + r.matchup_id; if (!byWeekMatch.has(k)) byWeekMatch.set(k, []); byWeekMatch.get(k).push(r); }
      // past games through the site's Upset Watch: who won as the upset side, who lost after being the armed favorite
      const hist = new Map();
      if (window.UpsetWatch) {
        const rows = new Map(); for (const r of L.summary) { if (r.week >= L.week) continue; const k = r.week + '|' + r.matchup_id; if (!rows.has(k)) rows.set(k, []); rows.get(k).push(r); }
        for (const [k, rs] of rows) {
          rs.sort((a, b) => (a.ts < b.ts ? -1 : 1)); let hs = 0, as = 0; const wp = [], rz = [], homeId = (rs.find((x) => x.is_home) || {}).team_id, awayId = (rs.find((x) => !x.is_home) || {}).team_id;
          for (const r of rs) { if (r.is_home) hs = Number(r.actual_score); else as = Number(r.actual_score); if (r.is_home) { wp.push(Number(r.win_prob)); rz.push(hs >= 0.5 || as >= 0.5 ? false : 'skip'); } }
          const st = UpsetWatch.walk(wp, undefined, rz); hist.set(k, st.episodes.map((e) => ({ up: e.upsetSide === 'home' ? homeId : awayId, fav: e.favoriteSide === 'home' ? homeId : awayId, peak: Math.round(e.peakFavoritePct) })));
        }
      }
      const story = (id) => {
        const out = [];
        for (const g of byWeekMatch.values()) {
          if (g.length !== 2 || !g[0].all_starters_done || !g[1].all_starters_done) continue;
          const me = g.find((x) => x.team_id === id), op = g.find((x) => x.team_id !== id); if (!me) continue;
          const sc = Number(me.actual_score), os = Number(op.actual_score), pre = me.pregame_win_prob != null ? Number(me.pregame_win_prob) : null;
          const eps = hist.get(me.week + '|' + me.matchup_id) || [], won = sc > os;
          out.push({ week: me.week, opp: op.team_id, sc, os, res: sc > os ? 'W' : sc < os ? 'L' : 'T', pre: pre == null ? null : (me.is_home ? pre : 100 - pre),
            upsetWin: won ? (eps.filter((e) => e.up === id).pop() || null) : null, blown: !won ? (eps.filter((e) => e.fav === id).pop() || null) : null, proj: me.pregame_expected_score != null ? Number(me.pregame_expected_score) : null });
        }
        return out.sort((a, b) => a.week - b.week);
      };
      // who: rotate through the teams, bubble teams (real stakes) first
      const odds = L.odds || new Map();
      const stakes = (id) => { const o = odds.get(id); return o && o.status !== 'clinched' && o.status !== 'eliminated' ? 0.5 - Math.abs((o.pre != null ? o.pre : o.now) - 0.5) : -1; };
      const order = st.map((r) => r.id).filter((id) => !isConsTeam(L, id)).sort((a, b) => stakes(b) - stakes(a)); // (playoff teams only, in a playoff week)
      if (!order.length) return null;
      // a refresh of the segment on screen keeps the same team (pinned); a new segment moves to the next one
      const id = pinned && order.includes(pinned) ? pinned : order[(focusTurn.get(L.id) || 0) % order.length];
      if (!pinned) focusTurn.set(L.id, (focusTurn.get(L.id) || 0) + 1);
      const t = T(L, id), row = st.find((r) => r.id === id), games = story(id); if (!row || games.length < 2) return null;
      const pro = voice(L) === 'pro', n = games.length;
      const rs = games.filter((g) => g.week <= L.regEnd), w = rs.filter((g) => g.res === 'W').length, l = rs.filter((g) => g.res === 'L').length; // (the record is the regular season's; the playoffs are in the week-by-week)
      const ppg = games.reduce((a, g) => a + g.sc, 0) / n, papg = games.reduce((a, g) => a + g.os, 0) / n;
      const leagueAvg = (() => { let s2 = 0, c = 0; for (const g of byWeekMatch.values()) for (const x of g) { s2 += Number(x.actual_score); c++; } return c ? s2 / c : ppg; })();
      const pfRank = [...st].sort((a, b) => b.pf - a.pf).findIndex((r) => r.id === id) + 1;
      let streak = 0; for (let i = n - 1; i >= 0 && games[i].res === games[n - 1].res; i--) streak++;
      const best = games.reduce((a, g) => (g.sc > a.sc ? g : a)), worst = games.reduce((a, g) => (g.sc < a.sc ? g : a));
      const bigWin = games.filter((g) => g.res === 'W').sort((a, b) => (b.sc - b.os) - (a.sc - a.os))[0];
      const upsets = games.filter((g) => g.upsetWin), heartbreaks = games.filter((g) => g.blown); // the site's Upset Watch, game by game
      const projDiff = games.filter((g) => g.proj).reduce((a, g) => a + (g.sc - g.proj), 0) / Math.max(1, games.filter((g) => g.proj).length);
      const firstHalf = games.slice(0, Math.ceil(n / 2)), secondHalf = games.slice(Math.ceil(n / 2));
      const fw = firstHalf.filter((g) => g.res === 'W').length, sw = secondHalf.filter((g) => g.res === 'W').length;
      const o = odds.get(id), oddsNow = o && !fieldSet(L) ? oddsText(o) : null;
      const m = L.matchups.find((x) => x.home === id || x.away === id), opp = m ? T(L, m.home === id ? m.away : m.home) : null;
      // this week, as it stands NOW: final score, live win % and score, or (before kickoff) the projection
      const myNow = m ? Math.round(m.home === id ? liveOdds(m) : 100 - liveOdds(m)) : null, myPct = m ? pctText(m.home === id ? liveOdds(m) : 100 - liveOdds(m)) : '', mySc = m ? (m.home === id ? m.hs : m.as) : 0, opSc = m ? (m.home === id ? m.as : m.hs) : 0;
      const weekTxt = !m ? '' : m.done ? `${mySc > opSc ? 'Won' : mySc < opSc ? 'Lost' : 'Tied'} ${fmt(mySc)}-${fmt(opSc)}` : started(m) ? `${mySc >= opSc ? 'Up' : 'Down'} ${fmt(mySc)}-${fmt(opSc)} · ${myPct} to win` : `${myPct} to win (projected)`;
      const cut = L.playoffSpots || 0, rank = row.rank, lineTeam = cut ? st[cut - 1] : null, nextOut = cut ? st[cut] : null;
      const gb = (a, b) => ((a.w - b.w) + (b.l - a.l)) / 2;
      const where = !cut ? '' : fieldSet(L) ? (rank <= cut ? `Playoff-bound, No. ${rank} seed` : 'Out of the playoffs') : rank <= cut ? (nextOut ? `${gb(row, nextOut) > 0 ? gb(row, nextOut) + ' game' + (gb(row, nextOut) === 1 ? '' : 's') + ' clear of' : 'Level with'} the first team out` : '') : `${gb(lineTeam, row)} game${gb(lineTeam, row) === 1 ? '' : 's'} back of the last playoff spot`;
      // talking points, most interesting first
      const pts = [];
      if (streak >= 3) pts.push(games[n - 1].res === 'W' ? (pro ? `Riding a ${streak}-game win streak` : `${streak} wins in a row!`) : (pro ? `Have dropped ${streak} straight` : `Lost ${streak} in a row… yikes`));
      if (sw - fw >= 2) pts.push(pro ? `Surging: ${sw}-${secondHalf.length - sw} since Week ${secondHalf[0].week}, after a ${fw}-${firstHalf.length - fw} start` : `Way better lately: ${sw}-${secondHalf.length - sw} since Week ${secondHalf[0].week}`);
      else if (fw - sw >= 2) pts.push(pro ? `Cooling off: ${sw}-${secondHalf.length - sw} since Week ${secondHalf[0].week} after a ${fw}-${firstHalf.length - fw} start` : `Started hot (${fw}-${firstHalf.length - fw}), slower since`);
      if (upsets.length) pts.push(pro ? `${upsets.length} upset win${upsets.length > 1 ? 's' : ''} as the underdog${upsets.length === 1 ? ` (Week ${upsets[0].week}, after ${T(L, upsets[0].opp).name} had been up to ${upsets[0].upsetWin.peak}%)` : ''}` : `Beat the odds ${upsets.length} time${upsets.length > 1 ? 's' : ''}!`);
      if (heartbreaks.length) pts.push(pro ? `${heartbreaks.length} loss${heartbreaks.length > 1 ? 'es' : ''} after being up big (${heartbreaks.map((g) => `${g.blown.peak}% in Week ${g.week}`).slice(0, 2).join(', ')})` : `Blew a big lead ${heartbreaks.length}x`);
      pts.push(pro ? `${ppg.toFixed(1)} points a week (${pfRank}${['th', 'st', 'nd', 'rd'][pfRank % 10 > 3 || [11, 12, 13].includes(pfRank % 100) ? 0 : pfRank % 10]} in the league), ${ppg >= leagueAvg ? '+' : ''}${(ppg - leagueAvg).toFixed(1)} vs average` : `Scores ${ppg.toFixed(1)} a week, ${ppg >= leagueAvg ? 'above' : 'below'} the league average`);
      if (Math.abs(projDiff) >= 4) pts.push(projDiff > 0 ? (pro ? `Beating their projections by ${projDiff.toFixed(1)} a week` : `Keep beating their projections!`) : (pro ? `Falling ${(-projDiff).toFixed(1)} short of projections each week` : `Keep missing their projections`));
      if (bigWin) pts.push(pro ? `Best win: Week ${bigWin.week}, ${fmt(bigWin.sc)}-${fmt(bigWin.os)} over ${T(L, bigWin.opp).name}` : `Biggest W: by ${(bigWin.sc - bigWin.os).toFixed(1)} over ${T(L, bigWin.opp).name}`);
      const chips = games.map((g) => `<div class="tf-wk ${g.res === 'W' ? 'w' : g.res === 'L' ? 'l' : 't'}"><small>W${g.week}</small><b>${g.res}</b><i>${Math.round(g.sc)}-${Math.round(g.os)}</i></div>`).join('');
      // points per week vs the league average, as a small line chart
      const maxS = Math.max(...games.map((g) => Math.max(g.sc, g.os)), leagueAvg) * 1.08, minS = Math.min(...games.map((g) => g.sc), leagueAvg) * 0.85;
      const X = (i) => 20 + (i / Math.max(1, n - 1)) * 470, Y = (v) => 130 - ((v - minS) / (maxS - minS)) * 115;
      const spark = `<svg class="tf-spark" viewBox="0 0 600 140" preserveAspectRatio="none"><line x1="20" x2="500" y1="${Y(leagueAvg)}" y2="${Y(leagueAvg)}" class="avg"/><text x="508" y="${Y(leagueAvg) + 5}" class="avgt">league avg</text>
        <polyline points="${games.map((g, i) => `${X(i)},${Y(g.sc)}`).join(' ')}" style="stroke:${esc(t.color)}"/>${games.map((g, i) => `<circle cx="${X(i)}" cy="${Y(g.sc)}" r="7" class="${g.res === 'W' ? 'w' : 'l'}" style="stroke:${esc(t.color)}"/>`).join('')}</svg>`;
      const html = `<div class="tf"><div class="tf-left" style="--c:${esc(t.color)}">
          <div class="tf-ic">${icon(t)}</div><div class="tf-name" style="color:${esc(t.color)}">${esc(t.name)}</div>
          <div class="tf-rec">${w}-${l}${row.t ? '-' + row.t : ''}</div><div class="tf-rank">${rank}${['th', 'st', 'nd', 'rd'][rank % 10 > 3 || [11, 12, 13].includes(rank % 100) ? 0 : rank % 10]} in ${esc(L.name)}</div>
          ${oddsNow ? `<div class="tf-odds"><b>${oddsNow}</b><small>playoff odds</small></div>` : ''}
          ${where ? `<div class="tf-where">${esc(where)}</div>` : ''}
          ${opp ? `<div class="tf-next"><small>${m.done ? (pro ? 'This week' : 'This week') : started(m) ? 'Right now' : (pro ? 'This week' : 'Up next')}</small>vs <b style="color:${esc(opp.color)}">${esc(opp.name)}</b> · ${esc(weekTxt)}</div>` : ''}
        </div><div class="tf-right">
          <h4>${pro ? 'The road here' : 'How they got here'}</h4><div class="tf-wks">${chips}</div>${spark}
          <h4>${pro ? 'Storylines' : 'The tea'}</h4><ul class="tf-pts">${pts.slice(0, 4).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        </div></div>`;
      const stakesLine = o && o.status === 'clinched' ? (fieldSet(L) ? (pro ? `In the playoffs as the No. ${rank} seed.` : `Playoff-bound as the No. ${rank} seed!`) : pro ? 'They’ve already clinched a playoff spot.' : 'Already in the playoffs!') : o && o.status === 'eliminated' ? (pro ? 'Playing for pride now.' : 'Just playing for fun now.') : oddsNow ? (pro ? `Playoff odds sit at ${oddsNow}.` : `Playoff chances: ${oddsNow}.`) : '';
      const ord = (k) => k + ['th', 'st', 'nd', 'rd'][k % 10 > 3 || [11, 12, 13].includes(k % 100) ? 0 : k % 10];
      const line = pro ? `${t.name}: ${w}-${l}${row.t ? '-' + row.t : ''}, ${ord(rank)} in the league${oddsNow && !(o && (o.status === 'clinched' || o.status === 'eliminated')) ? `, ${oddsNow} to make the playoffs` : ''}.${opp ? (m.done ? ` This week: ${weekTxt.toLowerCase()} against ${opp.name}.` : started(m) ? ` Right now against ${opp.name}: ${weekTxt.toLowerCase()}.` : ` Next: ${opp.name}, ${myPct} to win.`) : ''}`
        : `Let’s talk ${t.name}! ${w}-${l}${row.t ? '-' + row.t : ''} so far${oddsNow ? `, ${oddsNow} playoff odds` : ''}.${opp ? ` Next up: ${opp.name}.` : ''}`;
      return { key: 'focus', teamId: id, title: Lines.segmentTitle('focus', voice(L), { T: t.name }), html, dur: 22000, line };
    },
    picks(L) {
      if (!L.matchups.length) return null;
      const pk = L.matchups.filter((m) => !m.done).map((m) => { const o = liveOdds(m); return { m, fav: o >= 50 ? m.home : m.away, dog: o >= 50 ? m.away : m.home, p: Math.max(o, 100 - o) }; });
      if (!pk.length) return null;
      // The top pick's label matches how sure the model really is: only 80%+ is a
      // "lock". The upset is a genuine underdog with a real shot (25-42%), not a coin flip.
      const lock = pk.slice().sort((a, b) => b.p - a.p)[0];
      const upset = pk.filter((x) => x !== lock && 100 - x.p >= 25 && 100 - x.p <= 42).sort((a, b) => Math.abs(100 - a.p - 35) - Math.abs(100 - b.p - 35))[0];
      const pro = voice(L) === 'pro';
      const lockLabel = lock.p >= 80 ? (pro ? 'Lock of the week' : 'Sure thing') : lock.p >= 68 ? (pro ? 'Best bet' : 'Feeling good about') : (pro ? 'Slight lean' : 'Gut feeling');
      const lockWord = lock.p >= 80 ? (pro ? 'Our lock' : 'We’re riding with') : lock.p >= 68 ? (pro ? 'Best bet' : 'We like') : (pro ? 'A slight lean toward' : 'Kinda leaning');
      const card = (k, x, dogPick) => { const t = T(L, dogPick ? x.dog : x.fav), o = T(L, dogPick ? x.fav : x.dog); return `<div class="pick-big" style="--c:${esc(t.color)}"><small>${esc(k)}</small><div class="pb-row">${icon(t)}<b>${esc(t.name)}</b></div><span>over ${esc(o.name)} · ${pctText(dogPick ? 100 - x.p : x.p)} per the model</span></div>`; };
      const second = upset ? card(voice(L) === 'pro' ? 'Upset special' : 'Feeling spicy', upset, true) : pk.length === 1 ? card('The other side', lock, true) : '';
      const html = `<div class="picks"><div class="picks-top${second ? '' : ' one'}">${card(lockLabel, lock)}${second}</div>
        <div class="picks-list${pk.length === 1 ? ' none' : ''}">${pk.map((x) => { const t = T(L, x.fav); return `<div class="pl"><span>${icon(t)} <b style="color:${esc(t.color)}">${esc(t.name)}</b><em>over ${esc(T(L, x.dog).name)}</em></span><b>${pctText(x.p)}</b></div>`; }).join('')}</div></div>`;
      const line = pro ? `${lockWord}: ${T(L, lock.fav).name}, ${pctText(lock.p)}. ${upset ? `Upset special: ${T(L, upset.dog).name} at ${pctText(100 - upset.p)}.` : ''}` : `${lockWord} ${T(L, lock.fav).name}. ${upset ? `And don’t sleep on ${T(L, upset.dog).name}!` : ''}`;
      return { key: 'picks', title: Lines.segmentTitle('picks', voice(L)), html, dur: 16000, line };
    },
    scenarios(L) {
      if (playedShare(L) < NEED_SHARE) return null; // too early in the week to talk scenarios
      const open = L.matchups.filter((m) => decides(L, m) && m.wp > 2 && m.wp < 98).sort((a, b) => Math.abs(a.wp - 50) - Math.abs(b.wp - 50)).slice(0, 2);
      if (!open.length) return null;
      const left = (id) => (L.lineups.get(id) || []).filter((p) => !p.bench && (p.g === 'pre' || p.g === 'in')).map((p) => ({ ...p, rem: D.pointsLeft(p) })); // his projected rate for the time left
      const bar = (p) => `<div class="sc-p">${headshot(p.id, p.tm, 'hs-sm')}<span class="sc-n">${p.g === 'in' ? '<span class="live">LIVE</span>' : ''}${esc(p.n)} <em>${esc(p.pos)} · ${esc(p.tm || '')}</em></span><span class="sc-bar"><i style="width:${Math.min(100, p.proj ? p.pts / p.proj * 100 : 0)}%"></i></span><b>${fmt(p.pts)} <em>/ ${fmt(p.proj)}</em></b></div>`;
      let line = '';
      const html = open.map((m, k) => {
        const trailH = m.hs < m.as, tr = trailH ? m.home : m.away, ld = trailH ? m.away : m.home;
        const tT = T(L, tr), lT = T(L, ld), trS = trailH ? m.hs : m.as, ldS = trailH ? m.as : m.hs;
        const tl = left(tr), ll = left(ld), lHave = ll.reduce((s2, p) => s2 + p.rem, 0), tHave = tl.reduce((s2, p) => s2 + p.rem, 0);
        const need = Math.max(0, ldS + lHave - trS);
        if (!k) line = !tl.length
          ? ldS - trS < 0.05 ? `${tT.name} and ${lT.name} are level at ${fmt(ldS)}.` : `${tT.name} are done, ${fmt(ldS - trS)} behind. ${lT.name} still have ${ll.map((p) => p.n).join(' and ') || 'nobody'}: only negative plays can flip it.`
          : tl.length === 1
          ? `${tT.name} need ${fmt(need)} from ${tl[0].n}${ll.length ? `, and ${lT.name} still have ${ll.map((p) => p.n).join(' and ')}` : ''}. He’s projected for ${fmt(tl[0].rem)} more.`
          : `${tT.name} trail by ${fmt(ldS - trS)} with ${tl.length} player${tl.length === 1 ? '' : 's'} left; ${lT.name} have ${ll.length}. Projected: ${fmt(tHave)} to ${fmt(lHave)}.`;
        return `<div class="scn"><div class="scn-h"><span style="color:${esc(tT.color)}">${icon(tT)} ${esc(tT.name)} <b>${fmt(trS)}</b></span>${(() => { // the pill follows the gap: how much is needed against what the players left are projected for
          if (!tl.length) return `<span class="scn-need far">${ldS - trS < 0.05 ? 'all level' : `done, ${fmt(ldS - trS)} back`}</span>`;
          const r = need / Math.max(0.1, tHave), cls = need <= 0.05 ? 'ok' : r <= 0.9 ? 'ok' : r <= 1.4 ? 'mid' : 'far';
          const sub = need <= 0.05 ? 'ahead on projection' : tHave >= need ? `on pace · ${fmt(tHave)} projected` : `${fmt(need - tHave)} short of pace`;
          return `<span class="scn-need ${cls}">needs <b data-roll="${esc(m.id + 'need')}">${fmt(need)}</b><small>${esc(sub)}</small></span>`; })()}<span style="color:${esc(lT.color)}"><b>${fmt(ldS)}</b> ${esc(lT.name)} ${icon(lT)}</span></div>
          <div class="scn-cols"><div>${tl.map(bar).join('') || '<div class="pl">Nobody left to play</div>'}</div><div>${ll.map(bar).join('') || '<div class="pl">Nobody left to play</div>'}</div></div></div>`;
      }).join('');
      if (!L.lineups.size) return null;
      return { key: 'scenarios', title: Lines.segmentTitle('scenarios', voice(L)), html, dur: 18000, line };
    },
    clinch(L) {
      if (fieldSet(L)) return null;
      const rows = L.standings.filter((r) => L.odds.get(r.id) && L.odds.get(r.id).status);
      if (!rows.length) return null;
      const LABEL = { clinched: ['Clinched', 'ok'], clinch_with_win: ['Win and in', 'go'], win_or_out: ['Must win', 'warn'], alive: ['Alive', 'mid'], eliminated: ['Eliminated', 'out'] };
      const html = `<div class="cl-grid">${rows.map((r) => {
        const o = L.odds.get(r.id), t = T(L, r.id), [lab, cls] = LABEL[o.status] || ['', 'mid'];
        const ar = (L.actualRec && L.actualRec.get(r.id)) || r; // real record from finished games, not "if it ended now"
        return `<div class="cl ${cls}"><span class="cl-t">${icon(t)} <b style="color:${esc(t.color)}">${esc(t.name)}</b> <em>${ar.w}-${ar.l}${ar.t ? '-' + ar.t : ''}</em></span><span class="cl-s">${esc(lab)}</span><span class="cl-o">${o.status === 'alive' || o.status === 'clinch_with_win' || o.status === 'win_or_out' ? oddsText(o) : ''}</span></div>`;
      }).join('')}</div>`;
      const cw = rows.filter((r) => L.odds.get(r.id).status === 'clinch_with_win').map((r) => T(L, r.id).name);
      const mw = rows.filter((r) => L.odds.get(r.id).status === 'win_or_out').map((r) => T(L, r.id).name);
      const line = cw.length ? `${cw.join(' and ')} clinch${cw.length === 1 ? 'es' : ''} a playoff spot with a win.` : mw.length ? `${mw.join(' and ')}: win or go home.` : (voice(L) === 'pro' ? 'Here’s the playoff picture.' : 'Who’s in and who’s out!');
      return { key: 'clinch', title: Lines.segmentTitle('clinch', voice(L)), html, dur: 16000, line };
    },
    news(L) {
      const inj = [];
      // only players still to play: once his game starts (or he's on bye), the injury tag no longer matters
      for (const [tid, ps] of L.lineups) for (const p of ps) if (!p.bench && p.inj && p.g === 'pre') inj.push({ ...p, team: T(L, tid) });
      const items = (D.news.items || []).filter((it) => it.hits.some((h) => h.L === L)).slice(0, 4);
      if (!inj.length && !items.length) return null;
      const SEV = { OUT: 3, INJURY_RESERVE: 3, SUSPENSION: 3, DOUBTFUL: 2, QUESTIONABLE: 1 };
      inj.sort((a, b) => (SEV[b.inj] || 0) - (SEV[a.inj] || 0));
      const html = `<div class="news-cols"><div><h4>${voice(L) === 'pro' ? 'Injury report · starters' : 'Who’s hurt (starters)'}</h4>${inj.slice(0, 8).map((p) => `<div class="pl">${headshot(p.id, p.tm, 'hs-sm')}<span>${esc(p.n)}<em>${esc(p.pos)} · <span style="color:${esc(p.team.color)}">${esc(p.team.name)}</span></em></span><b class="inj inj-${esc(String(p.inj).toLowerCase())}">${esc(String(p.inj).replace('_', ' '))}</b></div>`).join('') || '<div class="pl">All starters healthy</div>'}</div>
        <div><h4>${voice(L) === 'pro' ? 'Latest news' : 'The latest'}</h4>${items.map((it) => `<div class="news-it">${headshot(it.pid, it.pro, 'hs-sm')}<div><b>${esc(it.head)}</b><span>${esc(it.hits.filter((h) => h.L === L).map((h) => T(L, h.teamId).name + (h.starter ? '' : ' (bench)')).join(', '))} · ${ago(it.ts)}</span></div></div>`).join('') || '<div class="pl">No news on your players</div>'}</div></div>`;
      const top = inj[0];
      const line = top ? (voice(L) === 'pro' ? `${top.n} is listed ${String(top.inj).toLowerCase().replace('_', ' ')} for ${top.team.name}.` : `Heads up, ${top.team.name}: ${top.n} is ${String(top.inj).toLowerCase().replace('_', ' ')}.`) : items[0].head;
      return { key: 'news', title: Lines.segmentTitle('news', voice(L)), html, dur: 16000, line };
    },
    transactions(L) {
      const tx = (L.txns || []).slice(0, 7);
      if (!tx.length) return null;
      const html = `<div class="tx-list">${tx.map((t) => { const d = txnText(L, t); return `<div class="tx"><span class="tx-k tx-${esc(t.kind)}${t.kind !== 'trade' && !(d.adds || []).length ? ' tx-drop' : ''}">${t.kind === 'trade' ? '⇄' : (d.adds || []).length ? '+' : '−'}</span>${d.hs}<div><b>${esc(d.text)}</b><span>${esc(t.kind === 'trade' ? 'Trade' : t.kind === 'waiver' ? 'Waiver claim' : 'Free agent')} · ${ago(Date.parse(t.ts))}</span></div></div>`; }).join('')}</div>`;
      return { key: 'transactions', title: Lines.segmentTitle('transactions', voice(L)), html, dur: 15000, line: txnText(L, tx[0]).text };
    },
    // ---- live analysis: model-based charts for the matchups still in play ----
    // Range of outcomes: each side's final score as a bell curve around its projection, spread so the
    // two curves reproduce the live win % (the part of the trailing side's curve past the leader's is
    // its way back). Points already banked are a solid line, the projection dashed.
    outcomes(L, keep) {
      const live = L.matchups.filter((m) => decides(L, m) && m.wp > 3 && m.wp < 97);
      const kept = keep ? keep.map((id) => live.find((m) => m.id === id)).filter(Boolean) : [];
      const open = kept.length ? kept : live.sort((a, b) => Math.abs(a.wp - 50) - Math.abs(b.wp - 50)).slice(0, 2); // (a refresh keeps the same games)
      if (!open.length) return null;
      const pro = voice(L) === 'pro', f1 = (x) => Number(x).toFixed(1);
      const block = (m) => {
        const h = T(L, m.home), a = T(L, m.away), mo = spreadOf(L, m);
        // a team with nobody left has no curve at all: its score is final (just its solid line)
        const hDone = mo.rh < 0.05, aDone = mo.ra < 0.05;
        // lopsided: above the projection the full spread, below it only down to about what's already banked
        // (points almost never come off a score), so no curve runs far past its own solid line
        const sLo = (mu, sd, banked) => Math.max(0.6, Math.min(Math.max(0.6, sd), (mu - banked) / 1.6));
        // the axis frames the curves (early on, with nothing banked yet, it starts near the low end of the
        // curves, not at 0, so they aren't squeezed into one corner); a final score always stays on it
        const ext = [hDone ? m.hs : m.hx - 2.6 * sLo(m.hx, mo.sh, m.hs), aDone ? m.as : m.ax - 2.6 * sLo(m.ax, mo.sa, m.as)];
        const lo = Math.floor((Math.max(Math.min(m.hs, m.as), Math.min(...ext)) - 4) / 5) * 5, hi = Math.max(m.hx + 3 * mo.sh, m.ax + 3 * mo.sa, m.hs + 5, m.as + 5);
        const W = 1060, H = 190, X = (v) => 20 + (Math.max(lo, v) - lo) / (hi - lo) * (W - 40);
        const curve = (mu, sd, banked) => { const pts = [], sR = Math.max(0.6, sd), sL = sLo(mu, sd, banked), peak = 2 / (sL + sR);
          for (let i = 0; i <= 160; i++) { const v = lo + (hi - lo) * i / 160, sd2 = v < mu ? sL : sR; pts.push([X(v), v < banked ? 0 : Math.exp(-0.5 * ((v - mu) / sd2) ** 2) * peak]); } return pts; }; // (nothing below what's banked)
        const ch = curve(m.hx, mo.sh, m.hs), ca = curve(m.ax, mo.sa, m.as), top = Math.max(1e-9, ...(hDone ? [] : ch.map((p) => p[1])), ...(aDone ? [] : ca.map((p) => p[1])));
        const path = (c) => 'M' + c.map(([x, y]) => `${x.toFixed(1)},${(H - 30 - y / top * (H - 50)).toFixed(1)}`).join('L') + `L${X(hi)},${H - 30}L${X(lo)},${H - 30}Z`;
        const tick = (v, col, dash, lab, up) => `<line x1="${X(v)}" x2="${X(v)}" y1="8" y2="${H - 30}" stroke="${col}" stroke-width="3"${dash ? ' stroke-dasharray="7 6"' : ''}/><text x="${X(v)}" y="${up || H - 10}" text-anchor="middle" class="oc-lab" fill="${col}" stroke="var(--panel-2)" stroke-width="5" paint-order="stroke">${lab}</text>`;
        // banked lines: below the axis (still early) they'd all pile up on the left edge, so instead they
        // become one small "banked" note in the corner; with nothing banked at all, there's no note
        const offH = m.hs < lo || m.hs <= 0, offA = m.as < lo || m.as <= 0, near = !offH && !offA && Math.abs(X(m.hs) - X(m.as)) < 80; // (close scores: the second label sits lower)
        const offs = [offH && m.hs > 0 ? `<tspan fill="${esc(h.color)}">${f1(m.hs)}</tspan>` : '', offA && m.as > 0 ? `<tspan fill="${esc(a.color)}">${f1(m.as)}</tspan>` : ''].filter(Boolean);
        const offNote = offs.length ? `<text x="${X(lo) + 4}" y="22" class="oc-lab oc-off" stroke="var(--panel-2)" stroke-width="5" paint-order="stroke">◂ banked ${offs.join(' · ')}</text>` : '';
        const banked = (offH ? '' : tick(m.hs, h.color, false, f1(m.hs), 20)) + (offA ? '' : tick(m.as, a.color, false, f1(m.as), near ? 44 : 20)) + offNote;
        let axis = ''; for (let v = Math.ceil(lo / 20) * 20; v <= hi; v += 20) axis += `<text x="${X(v)}" y="${H - 10}" text-anchor="middle" class="oc-ax">${v}</text>`;
        const r80 = (mu, sd, banked) => `${f1(Math.max(banked, mu - 1.28 * Math.min(sd, Math.max(0.6, (mu - banked) / 1.6))))}–${f1(mu + 1.28 * sd)}`;
        return `<div class="oc"><div class="oc-h"><span style="color:${esc(h.color)}">${icon(h)} ${esc(h.name)} <b>${pctText(m.wp)}</b></span><span class="oc-mid">${m.hs > 0 || m.as > 0 ? 'banked ── · ' : ''}projected - - -</span><span style="color:${esc(a.color)}"><b>${pctText(100 - m.wp)}</b> ${esc(a.name)} ${icon(a)}</span></div>
          <svg class="oc-svg" viewBox="0 0 ${W} ${H}">${axis}${hDone ? '' : `<path d="${path(ch)}" fill="${esc(h.color)}" opacity=".32"/>`}${aDone ? '' : `<path d="${path(ca)}" fill="${esc(a.color)}" opacity=".32"/>`}
          ${banked}${hDone ? '' : tick(m.hx, h.color, true, '')}${aDone ? '' : tick(m.ax, a.color, true, '')}</svg>
          <div class="oc-f"><span>${hDone ? `final: <b>${f1(m.hs)}</b> (nobody left)` : `80% range: <b>${r80(m.hx, mo.sh, m.hs)}</b>`}</span><span>projected ${f1(m.hx)} – ${f1(m.ax)}</span><span>${aDone ? `final: <b>${f1(m.as)}</b> (nobody left)` : `80% range: <b>${r80(m.ax, mo.sa, m.as)}</b>`}</span></div></div>`;
      };
      const m0 = open[0], tr = m0.wp < 50 ? m0.home : m0.away, ld = tr === m0.home ? m0.away : m0.home, gap = gapOf(m0.hx, m0.ax);
      const html = `<div class="oc-sub">Where each team's final score could land, from the players it has left · the overlap is the trailing team's way back</div>${open.map(block).join('')}`;
      const line = pro ? `${T(L, ld).name} project to win by ${fmt(gap)}, but there's real overlap: ${T(L, tr).name} still win this ${pctText(Math.min(m0.wp, 100 - m0.wp))} of the time.`
        : `${T(L, tr).name} are behind, but look at that overlap: ${pctText(Math.min(m0.wp, 100 - m0.wp))} is very much alive!`;
      return { key: 'outcomes', pinIds: open.map((m) => m.id), title: Lines.segmentTitle('outcomes', voice(L)), html, dur: 18000, line };
    },
    // Who decides it: every player still to play in the closest games, by how far his day moves his
    // team's win %: a good day (projection + about one standard deviation) vs a bad one.
    leverage(L, keep, order) {
      const live = L.matchups.filter((m) => decides(L, m) && m.wp > 3 && m.wp < 97);
      const kept = keep ? live.filter((m) => keep.includes(m.id)) : [];
      const open = kept.length ? kept : live;
      if (!open.length) return null;
      const rows = [];
      for (const m of open) {
        const mo = spreadOf(L, m), sd = mo.sd || 10, d = m.hx - m.ax;
        for (const [id, sign] of [[m.home, 1], [m.away, -1]]) for (const p of (L.lineups.get(id) || [])) {
          if (p.bench || !(p.g === 'pre' || p.g === 'in')) continue; const rem = D.pointsLeft(p); if (rem < 1) continue;
          const swing = Math.max(2.5, 0.6 * rem), wpH = (x) => 100 * ncdf(x / sd), mine = (x) => (sign > 0 ? wpH(x) : 100 - wpH(x));
          rows.push({ p, id, m, boom: mine(d + sign * swing), bust: mine(d - sign * swing), now: sign > 0 ? m.wp : 100 - m.wp, rem });
        }
      }
      if (rows.length < 3) return null;
      rows.sort((a, b) => (b.boom - b.bust) - (a.boom - a.bust));
      if (order) { const at = (r) => { const i = order.indexOf(r.p.id); return i < 0 ? 99 : i; }; rows.sort((a, b) => at(a) - at(b)); } // (a refresh keeps the rows where they were)
      const top = rows.slice(0, 8), pro = voice(L) === 'pro', X = (v) => (v / 100 * 100).toFixed(2) + '%';
      const row = (r) => { const t = T(L, r.id);
        return `<div class="lv-row"><span class="lv-p">${headshot(r.p.id, r.p.tm, 'hs-sm')}<span><b>${r.p.g === 'in' ? '<i class="live">LIVE</i>' : ''}${esc(r.p.n)}</b><em>${esc(r.p.pos)} · ${esc(r.p.tm || '')} · <span style="color:${esc(t.color)}">${esc(t.name)}</span> · ${fmt(r.rem)} left</em></span></span>
          <span class="lv-bar"><i class="lv-50"></i><i class="lv-rng" style="left:${X(r.bust)};width:${X(r.boom - r.bust)};background:${esc(t.color)}"></i><i class="lv-now" style="left:${X(r.now)}"></i><small class="lv-b" style="left:${X(r.bust)}">${Math.round(r.bust)}%</small><small class="lv-g" style="left:${X(r.boom)}">${Math.round(r.boom)}%</small></span></div>`; };
      const html = `<div class="lv-sub">Each player's team's win % if he has a bad day (left) or a good one (right) · the white mark is now · the line in the middle is 50%</div>${top.map(row).join('')}`;
      const k = top[0];
      const line = pro ? `The player who matters most right now: ${k.p.n}. A big day puts ${T(L, k.id).name} at ${Math.round(k.boom)}%, a quiet one drops them to ${Math.round(k.bust)}%.`
        : `It's all on ${k.p.n}! Big game: ${T(L, k.id).name} go to ${Math.round(k.boom)}%. Dud: ${Math.round(k.bust)}%.`;
      return { key: 'leverage', pinIds: open.map((m) => m.id), pinPids: top.map((r) => r.p.id), title: Lines.segmentTitle('leverage', voice(L)), html, dur: 18000, line };
    },
    // Playoff stakes: for every team still playing this week, its playoff odds if it wins vs if it loses.
    stakes(L) {
      const odds = L.odds; if (!odds || !odds.size || fieldSet(L)) return null;
      const rows = []; for (const [id, o] of odds) if (o.ifWin != null && o.ifLose != null && o.ifWin - o.ifLose >= 0.04) rows.push({ id, o, d: o.ifWin - o.ifLose });
      if (rows.length < 2) return null;
      rows.sort((a, b) => b.d - a.d);
      const pro = voice(L) === 'pro', pc = (x) => Math.round(x * 100), X = (v) => (v * 100).toFixed(2) + '%';
      const row = (r) => { const t = T(L, r.id), m = L.matchups.find((x) => x.home === r.id || x.away === r.id), opp = m ? T(L, m.home === r.id ? m.away : m.home) : null;
        return `<div class="st-row"><span class="st-t">${icon(t)}<span><b style="color:${esc(t.color)}">${esc(t.name)}</b><em>${opp ? 'vs ' + esc(opp.name) : ''}</em></span></span>
          <span class="st-bar"><i class="st-line" style="left:${X(r.o.ifLose)};width:${X(r.o.ifWin - r.o.ifLose)}"></i><i class="st-dot l" style="left:${X(r.o.ifLose)}"></i><i class="st-dot w" style="left:${X(r.o.ifWin)};background:${esc(t.color)}"></i><i class="st-now" style="left:${X(r.o.now)}"></i>
          <small style="left:${X(r.o.ifLose)}">${pc(r.o.ifLose)}%</small><small style="left:${X(r.o.ifWin)}">${pc(r.o.ifWin)}%</small></span><b class="st-d">${pc(r.d)}</b></div>`; };
      const html = `<div class="st-sub">Playoff odds if they lose <span class="st-k l"></span> vs if they win <span class="st-k w"></span> this week · the tick is now · right: how much the game is worth</div><div class="st-axis"><span>0%</span><span>50%</span><span>100%</span></div>${rows.slice(0, 9).map(row).join('')}`;
      const k = rows[0];
      const line = pro ? `No game matters more than ${T(L, k.id).name}'s: a win puts their playoff odds at ${pc(k.o.ifWin)}%, a loss drops them to ${pc(k.o.ifLose)}%.` : `Biggest game of the week? ${T(L, k.id).name}: win and it's ${pc(k.o.ifWin)}%, lose and it's ${pc(k.o.ifLose)}%. Yikes.`;
      return { key: 'stakes', title: Lines.segmentTitle('stakes', voice(L)), html, dur: 18000, line };
    },
    // Every game's win-% chart this week, side by side (small multiples), with its drama numbers.
    wpall(L) {
      const ms = L.matchups.filter((m) => m.series && m.series.length >= 3);
      if (ms.length < 2) return null;
      const pro = voice(L) === 'pro';
      // lead changes the way the desk's alerts count them: a flip only once the new leader clears 55% (wobbles around 50 don't count)
      const lc = (m) => { let n = 0, side = 0; for (const p of m.series) { const k = p.wp >= 55 ? 1 : p.wp <= 45 ? -1 : 0; if (k && side && k !== side) n++; if (k) side = k; } return n; };
      // drawn with WPChart, exactly like the Matchups page and the featured-matchup chart (one step per update)
      const card = (m, i) => { const h = T(L, m.home), a = T(L, m.away);
        const lead = m.wp >= 50 ? h : a;
        return `<div class="wa-c"><div class="wa-h"><span style="color:${esc(h.color)}">${esc(h.name)}</span><b>${fmt(m.hs)}</b><span style="color:${esc(a.color)}">${esc(a.name)}</span><b>${fmt(m.as)}</b></div>
          <canvas class="wa-cv" data-i="${i}"></canvas>
          <div class="wa-f"><span>${m.done ? 'Final' : `${esc(lead.name)} ${pctText(Math.max(m.wp, 100 - m.wp))}`}</span><span>${lc(m)} lead change${lc(m) === 1 ? '' : 's'}</span></div></div>`; };
      const shown = ms.slice(0, 6);
      const html = `<div class="wa-sub">Win probability through the week for every matchup · top half: the first team leads, bottom half: the second</div><div class="wa-grid n${shown.length}">${shown.map(card).join('')}</div>`;
      const wild = ms.slice().sort((a, b) => lc(b) - lc(a))[0];
      const line = pro ? `Every game on one screen. The wildest: ${T(L, wild.home).name} and ${T(L, wild.away).name}, with ${lc(wild)} lead change${lc(wild) === 1 ? '' : 's'}.` : `All the games at once! ${T(L, wild.home).name} vs ${T(L, wild.away).name} has been the rollercoaster.`;
      return { key: 'wpall', title: Lines.segmentTitle('wpall', voice(L)), html, dur: 16000, line,
        after(first) { document.querySelectorAll('#segBody .wa-cv').forEach((cv) => { const m = shown[Number(cv.dataset.i)]; if (!m) return; const go = (u) => drawChart(cv, m, T(L, m.home), T(L, m.away), { font: 12, lineWidth: 2.5, progress: u });
          if (first) { go(0); setTimeout(() => animate(cv, 3500, (u) => go(ease(u))), 600); } else go(1); }); } }; // (on the first cut the lines draw themselves in)
    },
    // Matchup breakdown (before games): position by position, whose starters project for more.
    breakdown(L) {
      const ms = L.matchups.filter((m) => !m.done && !begun(L, m) && (L.lineups.get(m.home) || []).length && (L.lineups.get(m.away) || []).length);
      if (!ms.length) return null;
      const m = ms.slice().sort((a, b) => Math.abs(a.wp - 50) - Math.abs(b.wp - 50))[0];
      const h = T(L, m.home), a = T(L, m.away), POS = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'K', 'D/ST'];
      const by = (id) => { const o = Object.fromEntries(POS.map((k) => [k, 0])); for (const p of L.lineups.get(id) || []) { if (p.bench) continue; const k = POS.includes(p.pos) ? p.pos : 'FLEX'; o[k] += Number(p.proj) || 0; } return o; };
      const ph = by(m.home), pa = by(m.away), max = Math.max(...POS.map((k) => Math.max(ph[k], pa[k])), 1);
      const rows = POS.filter((k) => ph[k] || pa[k]).map((k) => { const d = ph[k] - pa[k];
        return `<div class="bd-row"><span class="bd-v">${fmt(ph[k])}</span><span class="bd-l"><i style="width:${(ph[k] / max * 100).toFixed(1)}%;background:${esc(h.color)};opacity:${d >= 0 ? 1 : 0.45}"></i></span><b class="bd-k">${k}</b><span class="bd-r"><i style="width:${(pa[k] / max * 100).toFixed(1)}%;background:${esc(a.color)};opacity:${d <= 0 ? 1 : 0.45}"></i></span><span class="bd-v">${fmt(pa[k])}</span></div>`; }).join('');
      const edges = POS.filter((k) => ph[k] || pa[k]), hw = edges.filter((k) => ph[k] > pa[k]).length, aw = edges.filter((k) => pa[k] > ph[k]).length;
      const big = edges.slice().sort((x, y) => Math.abs(ph[y] - pa[y]) - Math.abs(ph[x] - pa[x]))[0];
      const html = `<div class="bd-top"><span style="color:${esc(h.color)}">${icon(h)}<b>${esc(h.name)}</b><em>${fmt(m.hx)} projected · ${hw} edges</em></span><span class="bd-pct">${pctText(m.wp)} – ${pctText(100 - m.wp)}<small>to win</small></span><span style="color:${esc(a.color)}"><em>${aw} edges · ${fmt(m.ax)} projected</em><b>${esc(a.name)}</b>${icon(a)}</span></div>${rows}<div class="bd-sub">Projected points from each team's starters, by position</div>`;
      const bw = ph[big] > pa[big] ? h : a;
      const line = voice(L) === 'pro' ? `Breaking down ${h.name} and ${a.name}: the biggest edge is at ${big}, where ${bw.name} project ${fmt(Math.abs(ph[big] - pa[big]))} more.` : `${h.name} vs ${a.name}, spot by spot! ${bw.name} have the big edge at ${big}.`;
      return { key: 'breakdown', matchup: m, rim: [h.color, a.color], title: Lines.segmentTitle('breakdown', voice(L)), html, dur: 17000, line };
    },
    // Bench watch: points each team has on its bench this week, and what its best possible lineup would have scored.
    benchwatch(L) {
      const POSN = { QB: 1, RB: 2, WR: 2, TE: 1, K: 1, 'D/ST': 1 }, FLEX = ['RB', 'WR', 'TE'];
      const rows = [];
      for (const [id, ps] of L.lineups) { if (!L.teams[id]) continue; const on = (p) => p.g === 'post' || p.g === 'in'; if (!ps.some((p) => !p.bench && on(p))) continue;
        // (a starter still to play counts for what he's projected, and only a bench player who has played can have been left out)
        const val = (p) => (p.g === 'post' ? Number(p.pts) || 0 : (Number(p.pts) || 0) + D.pointsLeft(p)), startPts = ps.filter((p) => !p.bench).reduce((t, p) => t + (Number(p.pts) || 0), 0), startVal = ps.filter((p) => !p.bench).reduce((t, p) => t + val(p), 0);
        const pool = ps.filter((p) => !p.bench || on(p)).sort((x, y) => val(y) - val(x)), used = new Set(); let best = 0;
        for (const [k, n] of Object.entries(POSN)) { let c = 0; for (const p of pool) { if (c >= n) break; if (p.pos === k && !used.has(p)) { used.add(p); best += val(p); c++; } } }
        const fx = pool.find((p) => FLEX.includes(p.pos) && !used.has(p)); if (fx) { used.add(fx); best += val(fx); }
        const bench = ps.filter((p) => p.bench && on(p) && used.has(p)).sort((x, y) => (Number(y.pts) || 0) - (Number(x.pts) || 0)), lost = Math.max(0, best - startVal);
        rows.push({ id, startPts, best: startPts + lost, lost, top: bench[0] });
      }
      if (rows.length < 3) return null;
      rows.sort((a, b) => b.lost - a.lost);
      const pro = voice(L) === 'pro', max = Math.max(...rows.map((r) => r.best), 1);
      const row = (r) => { const t = T(L, r.id);
        return `<div class="bn-row"><span class="bn-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="bn-bar"><i class="bn-s" style="width:${(r.startPts / max * 100).toFixed(1)}%;background:${esc(t.color)}"></i><i class="bn-x" style="width:${(r.lost / max * 100).toFixed(1)}%"></i></span><b class="bn-l">${r.lost >= 0.1 ? '−' + fmt(r.lost) : '✓'}</b><em>${r.top && Number(r.top.pts) > 0 ? `${esc(r.top.n)} ${fmt(r.top.pts)} on bench` : ''}</em></div>`; };
      const html = `<div class="bn-sub">This week: points scored by the starters <span class="bn-k s"></span> and points left on the bench so far, against the best possible lineup <span class="bn-k x"></span></div>${rows.slice(0, 12).map(row).join('')}`;
      const k = rows[0];
      const line = pro ? `${T(L, k.id).name} have left ${fmt(k.lost)} points on their bench this week${k.top ? `, ${k.top.n} (${fmt(k.top.pts)}) the costliest` : ''}.` : `Ouch! ${T(L, k.id).name} have ${fmt(k.lost)} points sitting on the bench${k.top ? `, thanks to ${k.top.n}` : ''}.`;
      return { key: 'benchwatch', title: Lines.segmentTitle('benchwatch', voice(L)), html, dur: 16000, line };
    },
    // ---- change over time
    // Since we last checked: what moved in each game over the last hour (win %, points, lead changes).
    since(L) {
      const now = Date.now(), t0 = now - 60 * 60000, pro = voice(L) === 'pro';
      const rows = L.matchups.filter((m) => m.series.length >= 2 && m.updated > t0).map((m) => {
        const p = atT(m, t0), dwp = m.wp - p.wp, pts = (m.hs - p.hs) + (m.as - p.as), flip = (p.wp - 50) * (m.wp - 50) < 0 && Math.abs(m.wp - 50) > 5;
        return { m, p, dwp, pts, flip, score: Math.abs(dwp) + (flip ? 30 : 0) + pts * 0.15 };
      }).filter((r) => Math.abs(r.dwp) >= 4 || r.pts >= 6 || r.flip).sort((a, b) => b.score - a.score).slice(0, 5);
      if (!rows.length) return null;
      const span = now - Math.max(t0, Math.min(...rows.map((r) => r.p.t)));
      const row = (r) => { const { m, p } = r, h = T(L, m.home), a = T(L, m.away), up = r.dwp >= 0 ? h : a, wHome = Math.round(m.wp), wThen = Math.round(p.wp);
        const tag = r.flip ? `<i class="sc-tag flip">Lead change</i>` : m.done ? `<i class="sc-tag">Final</i>` : Math.abs(r.dwp) >= 15 ? `<i class="sc-tag big">Big swing</i>` : '';
        return `<div class="sc-row"><span class="sc-t" style="color:${esc(h.color)}">${icon(h)}<b>${esc(h.name)}</b><em>${fmt(p.hs)} → <b>${fmt(m.hs)}</b></em></span>
          <span class="sc-mid"><span class="sc-bars"><span class="wpbar sc-then"><i style="width:${wThen}%;background:${esc(h.color)}"></i><i style="width:${100 - wThen}%;background:${esc(a.color)}"></i></span><span class="wpbar"><i style="width:${wHome}%;background:${esc(h.color)}"></i><i style="width:${100 - wHome}%;background:${esc(a.color)}"></i></span></span>
          <span class="sc-d">${pctText(p.wp)} → <b>${pctText(m.wp)}</b> <em style="color:${esc(up.color)}">${Math.abs(r.dwp) >= 1 ? `${r.dwp >= 0 ? '◂' : ''}${Math.round(Math.abs(r.dwp))} pts${r.dwp < 0 ? '▸' : ''}` : 'steady'}</em>${tag}</span></span>
          <span class="sc-t r" style="color:${esc(a.color)}"><em><b>${fmt(m.as)}</b> ← ${fmt(p.as)}</em><b>${esc(a.name)}</b>${icon(a)}</span></div>`; };
      const html = `<div class="sc-sub">The last ${span >= 50 * 60000 ? 'hour' : `${Math.max(5, Math.round(span / 60000))} minutes`} in every game that moved · the faded bar is where it stood then, the solid bar is now</div>${rows.map(row).join('')}`;
      const r0 = rows[0], gainer = r0.dwp >= 0 ? r0.m.home : r0.m.away, gw = Math.round(wpOf(r0.m, gainer, r0.m)), was = Math.round(wpOf(r0.m, gainer, r0.p));
      const said = mentions.get(L.id + ':' + r0.m.id), sw = said && now - said.t > 20 * 60000 ? Math.round(gainer === r0.m.home ? said.wp : 100 - said.wp) : null;
      const line = sw != null && Math.abs(gw - sw) >= 6 ? (pro ? `${agoText(now - said.t)} ago we had ${T(L, gainer).name} at ${sw}%. They're at ${pctText(wpOf(r0.m, gainer, r0.m))} now.` : `Remember ${agoText(now - said.t)} ago, when ${T(L, gainer).name} were at ${sw}%? Look at them now: ${pctText(wpOf(r0.m, gainer, r0.m))}!`)
        : r0.flip ? (pro ? `A lead change since we last checked: ${T(L, gainer).name} have gone from ${pctText(wpOf(r0.m, gainer, r0.p))} to ${pctText(wpOf(r0.m, gainer, r0.m))}.` : `Whoa, new leader! ${T(L, gainer).name} went from ${pctText(wpOf(r0.m, gainer, r0.p))} to ${pctText(wpOf(r0.m, gainer, r0.m))}.`)
        : (pro ? `Since we last checked, ${T(L, gainer).name} moved from ${pctText(wpOf(r0.m, gainer, r0.p))} to ${pctText(wpOf(r0.m, gainer, r0.m))}.` : `Catching up: ${T(L, gainer).name} went from ${pctText(wpOf(r0.m, gainer, r0.p))} to ${pctText(wpOf(r0.m, gainer, r0.m))}!`);
      return { key: 'since', pinIds: rows.map((r) => r.m.id), title: Lines.segmentTitle('since', voice(L)), html, dur: 17000, line };
    },
    // Movers: every team's win % now vs an hour ago, risers and fallers, each with its line through the day.
    movers(L) {
      const now = Date.now(), t0 = now - 60 * 60000, pro = voice(L) === 'pro', list = [];
      for (const m of L.matchups) { if (m.series.length < 3 || m.updated < t0) continue; const p = atT(m, t0);
        const day = m.series.filter((q) => q.t >= now - 6 * 3600000);
        for (const id of [m.home, m.away]) list.push({ id, m, d: wpOf(m, id, m) - wpOf(m, id, p), now: wpOf(m, id, m), line: thin((day.length >= 2 ? day : m.series).map((q) => wpOf(m, id, q)), 40) }); }
      const up = list.filter((x) => x.d >= 3).sort((a, b) => b.d - a.d).slice(0, 4), dn = list.filter((x) => x.d <= -3).sort((a, b) => a.d - b.d).slice(0, 4);
      if (up.length + dn.length < 2) return null;
      const row = (x) => { const t = T(L, x.id);
        return `<div class="mv-row"><span class="mv-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="mv-l">${wpSpark(x.line, t.color)}</span><b class="mv-now">${pctText(x.now)}</b><i class="mv-d ${x.d >= 0 ? 'up' : 'dn'}">${x.d >= 0 ? '▲' : '▼'}${Math.round(Math.abs(x.d))}</i></div>`; };
      const col = (title, xs, cls) => `<div class="mv-col"><div class="mv-h ${cls}">${title}</div>${xs.length ? xs.map(row).join('') : `<div class="mv-none">${pro ? 'None in the last hour' : 'Nobody!'}</div>`}</div>`;
      const html = `<div class="mv-sub">Win % change over the last hour</div><div class="mv-cols">${col('▲ Rising', up, 'up')}${col('▼ Falling', dn, 'dn')}</div>`;
      const a = up[0], b = dn[0];
      const line = pro ? `${a ? `Biggest riser in the last hour: ${T(L, a.id).name}, up ${Math.round(a.d)} points to ${pctText(a.now)}.` : ''}${b ? ` ${T(L, b.id).name} have dropped ${Math.round(-b.d)}.` : ''}`.trim()
        : `${a ? `${T(L, a.id).name} are surging, up ${Math.round(a.d)}!` : ''}${b ? ` ${T(L, b.id).name}... not so much.` : ''}`.trim();
      return { key: 'movers', title: Lines.segmentTitle('movers', voice(L)), html, dur: 16000, line };
    },
    // Momentum: points scored in the last 30 minutes by every team, and the biggest run in a single game.
    momentum(L) {
      const now = Date.now(), t0 = now - 30 * 60000, pro = voice(L) === 'pro', list = [];
      for (const m of L.matchups) { if (m.series.length < 2 || m.updated < t0) continue; const p = atT(m, t0);
        list.push({ id: m.home, m, pts: m.hs - p.hs, opp: m.as - p.as }); list.push({ id: m.away, m, pts: m.as - p.as, opp: m.hs - p.hs }); }
      list.sort((a, b) => b.pts - a.pts);
      if (!list.length || list[0].pts < 8) return null;
      const max = Math.max(list[0].pts, 1), shown = list.slice(0, 12);
      const row = (x) => { const t = T(L, x.id);
        return `<div class="mo-row"><span class="mo-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="mo-bar"><i style="width:${(Math.max(0, x.pts) / max * 100).toFixed(1)}%;background:${esc(t.color)}"></i></span><b class="mo-v">${x.pts >= 0.05 ? '+' + fmt(x.pts) : '—'}</b></div>`; };
      const run = list.slice().sort((a, b) => (b.pts - b.opp) - (a.pts - a.opp))[0], ro = T(L, run.id === run.m.home ? run.m.away : run.m.home);
      const html = `<div class="mo-sub">Points scored in the last 30 minutes</div>${run.pts - run.opp >= 8 ? `<div class="mo-run">${icon(T(L, run.id))}<b style="color:${esc(T(L, run.id).color)}">${esc(T(L, run.id).name)}</b> on a <b>${fmt(run.pts)}–${fmt(run.opp)}</b> run against ${esc(ro.name)}</div>` : ''}<div class="mo-list">${shown.map(row).join('')}</div>`;
      const top = list[0];
      const line = run.pts - run.opp >= 8 ? (pro ? `${T(L, run.id).name} are on a ${fmt(run.pts)}–${fmt(run.opp)} run over the last half hour against ${ro.name}.` : `${T(L, run.id).name} are cooking: a ${fmt(run.pts)}–${fmt(run.opp)} run in the last 30 minutes!`)
        : (pro ? `${T(L, top.id).name} have the most in the last half hour: ${fmt(top.pts)}.` : `${T(L, top.id).name} put up ${fmt(top.pts)} in the last 30 minutes!`);
      return { key: 'momentum', title: Lines.segmentTitle('momentum', voice(L)), html, dur: 15000, line };
    },
    // Projection drift: each team's projected total when the week started vs now, and why it moved.
    drift(L) {
      const pro = voice(L) === 'pro', list = [];
      for (const m of L.matchups) { const s = m.series.filter((q) => q.hx != null && q.ax != null); if (s.length < 3) continue;
        for (const id of [m.home, m.away]) { const home = id === m.home, v = s.map((q) => (home ? q.hx : q.ax)); list.push({ id, from: v[0], to: v[v.length - 1], line: thin(v, 40) }); } }
      const moved = list.filter((x) => Math.abs(x.to - x.from) >= 3).sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from));
      if (moved.length < 2) return null;
      // why: the starter whose finished game missed (or beat) his projection by the most
      const why = (id, down) => { const ps = (L.lineups.get(id) || []).filter((p) => !p.bench && p.g === 'post' && Number(p.proj) > 0).map((p) => ({ p, d: (Number(p.pts) || 0) - Number(p.proj) })).sort((a, b) => (down ? a.d - b.d : b.d - a.d));
        const x = ps[0]; return x && (down ? x.d <= -4 : x.d >= 4) ? `${down ? 'Letdown' : 'Boom'}: ${esc(x.p.n)} ${fmt(x.p.pts)} (proj ${fmt(x.p.proj)})` : ''; };
      const row = (x) => { const t = T(L, x.id), d = x.to - x.from, lo = Math.min(...x.line), hi = Math.max(...x.line), W = 120, Hh = 34, X = (i) => 2 + i * (W - 4) / (x.line.length - 1), Y = (v) => 2 + (hi > lo ? (hi - v) / (hi - lo) : 0.5) * (Hh - 4);
        const sp = `<svg class="mv-spark" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none"><polyline points="${x.line.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${esc(t.color)}" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
        return `<div class="dr-row"><span class="mv-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><em class="dr-w">${why(x.id, d < 0)}</em><span class="mv-l">${sp}</span><span class="dr-v">${fmt(x.from)} → <b>${fmt(x.to)}</b></span><i class="mv-d ${d >= 0 ? 'up' : 'dn'}">${d >= 0 ? '▲' : '▼'}${fmt(Math.abs(d))}</i></div>`; };
      const html = `<div class="mv-sub">Each team's projected final: when the week started → now · the line is how it moved</div>${moved.slice(0, 12).map(row).join('')}`;
      const dn = moved.filter((x) => x.to < x.from)[0], up = moved.filter((x) => x.to > x.from)[0];
      const line = pro ? `${dn ? `${T(L, dn.id).name} started the week projected for ${fmt(dn.from)}; they're down to ${fmt(dn.to)}.` : ''}${up ? ` ${T(L, up.id).name} are up to ${fmt(up.to)}.` : ''}`.trim()
        : `${up ? `${T(L, up.id).name} are blowing past their projection!` : ''}${dn ? ` ${T(L, dn.id).name}'s projection is sinking.` : ''}`.trim();
      return { key: 'drift', title: Lines.segmentTitle('drift', voice(L)), html, dur: 17000, line };
    },
    // Story of the day: the week's wildest game, replayed as a time-lapse. The win-% line draws itself
    // with a clock running, and each big moment pops up as the line reaches it.
    story(L) {
      const lc = (m) => { let n = 0, side = 0; for (const p of m.series) { const k = p.wp >= 55 ? 1 : p.wp <= 45 ? -1 : 0; if (k && side && k !== side) n++; if (k) side = k; } return n; };
      const swing = (m) => m.series.reduce((s, p, k) => (k ? s + Math.abs(p.wp - m.series[k - 1].wp) : 0), 0);
      const ms = L.matchups.filter((m) => m.series.length >= 8 && swing(m) >= 40);
      if (!ms.length) return null;
      const m = ms.sort((a, b) => (lc(b) * 40 + swing(b)) - (lc(a) * 40 + swing(a)))[0], h = T(L, m.home), a = T(L, m.away), s = m.series, pro = voice(L) === 'pro';
      // the big moments: the largest single jumps, at least a few updates apart, with the touchdown behind each if there was one
      const jumps = s.map((p, i) => ({ i, d: i ? p.wp - s[i - 1].wp : 0 })).filter((j) => Math.abs(j.d) >= 8).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
      const keys = []; for (const j of jumps) { if (keys.every((k) => Math.abs(k.i - j.i) >= 3)) keys.push(j); if (keys.length >= 5) break; }
      keys.sort((x, y) => x.i - y.i);
      const play = (j) => { const p = s[j.i], id = j.d >= 0 ? m.home : m.away; const e = (L.events || []).filter((x) => x.team_id === id && TD_KIND[x.kind] && Math.abs(Date.parse(x.ts) - p.t) < 8 * 60000).sort((x, y) => Math.abs(Date.parse(x.ts) - p.t) - Math.abs(Date.parse(y.ts) - p.t))[0]; return e ? `${esc(e.player_name)} ${TD_KIND[e.kind]}` : ''; };
      const chips = keys.map((j, k) => { const p = s[j.i], t = j.d >= 0 ? h : a;
        return `<div class="sy-chip" data-k="${k}" style="--c:${esc(t.color)}"><small>${esc(etClock(p.t))}</small><b>${j.d >= 0 ? '▲' : '▼'} ${Math.round(Math.abs(j.d))} pts ${esc(t.name)}</b><em>${play(j) || `${fmt(p.hs)}–${fmt(p.as)}`}</em></div>`; }).join('');
      const html = `<div class="sy-top"><span style="color:${esc(h.color)}">${icon(h)}<b>${esc(h.name)}</b></span><span class="sy-clock"><b id="syClock">${esc(etClock(s[0].t))}</b><em id="syScore">${fmt(s[0].hs)} – ${fmt(s[0].as)}</em></span><span style="color:${esc(a.color)}"><b>${esc(a.name)}</b>${icon(a)}</span></div>
        <canvas class="sy-cv" id="syCv"></canvas><div class="sy-chips">${chips}</div>`;
      const line = pro ? `The story of the week so far: ${h.name} and ${a.name}, in fast-forward. ${lc(m)} lead change${lc(m) === 1 ? '' : 's'}.` : `Let's rewind the wildest game: ${h.name} vs ${a.name}, ${lc(m)} lead change${lc(m) === 1 ? '' : 's'}!`;
      return { key: 'story', matchup: m, rim: [h.color, a.color], title: Lines.segmentTitle('story', voice(L)), html, dur: 19000, line,
        after() { const cv = $('syCv'); if (!cv) return; const W = cv.clientWidth, H = cv.clientHeight; cv.width = W * 2; cv.height = H * 2; const x = cv.getContext('2d'); x.scale(2, 2);
          const vals = s.map((p) => p.wp), n = vals.length - 1, shownK = new Set();
          setTimeout(() => animate(cv, 12000, (u0) => { const u = ease(u0), i = Math.min(n, Math.floor(u * n)), p = s[i];
            x.clearRect(0, 0, W, H); WPChart.draw(x, { x: 0, y: 0, w: W, h: H }, vals, h.color, a.color, { dark: isDark(), lineWidth: 4, font: 15, progress: u });
            const ck = $('syClock'), sc = $('syScore'); if (ck) ck.textContent = etClock(p.t); if (sc) sc.textContent = `${fmt(p.hs)} – ${fmt(p.as)}`;
            keys.forEach((j, k) => { if (i >= j.i && !shownK.has(k)) { shownK.add(k); const el = document.querySelector(`.sy-chip[data-k="${k}"]`); if (el) el.classList.add('in'); } }); }), 700); } };
    },
    // The week in fast-forward: every team's score as a bar, racing from the first kickoff to now.
    lapse(L) {
      const ms = L.matchups.filter((m) => m.series.length >= 2); if (ms.length < 2) return null;
      // the frames: only the moments some score changed (the quiet hours are skipped)
      const ts = [...new Set(ms.flatMap((m) => m.series.filter((p, i) => !i || p.hs !== m.series[i - 1].hs || p.as !== m.series[i - 1].as).map((p) => p.t)))].sort((x, y) => x - y);
      const top = Math.max(...ms.map((m) => Math.max(m.hs, m.as)));
      if (ts.length < 6 || top < 30) return null;
      const ids = ms.flatMap((m) => [m.home, m.away]), pro = voice(L) === 'pro', RH = 44;
      const at = (t) => { const o = new Map(); for (const m of ms) { const p = atT(m, t); o.set(m.home, t < m.series[0].t ? 0 : p.hs); o.set(m.away, t < m.series[0].t ? 0 : p.as); } return o; };
      const rows = ids.map((id) => { const t = T(L, id); return `<div class="lp-row" data-id="${esc(id)}"><span class="lp-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="lp-bar"><i style="background:${esc(t.color)}"></i></span><b class="lp-v">0.0</b></div>`; }).join('');
      const html = `<div class="lp-top"><span class="lp-sub">Every team's score through the week, in fast-forward</span><span class="sy-clock"><b id="lpClock">${esc(etClock(ts[0]))}</b></span></div><div class="lp-list lp-live" style="height:${ids.length * RH}px">${rows}</div>`;
      const fin = at(Date.now()), lead = [...fin.entries()].sort((x, y) => y[1] - x[1])[0];
      const line = pro ? `The whole week in twenty seconds. ${T(L, lead[0]).name} sit on top with ${fmt(lead[1])}.` : `Fast-forward! Watch the scores race: ${T(L, lead[0]).name} end up on top.`;
      return { key: 'lapse', title: Lines.segmentTitle('lapse', voice(L)), html, dur: 20000, line,
        after() { const list = document.querySelector('#segBody .lp-list'); if (!list) return; const els = new Map([...list.children].map((el) => [el.dataset.id, el])), mx = top * 1.05;
          // the rows glide toward their new places every frame (CSS transitions kept restarting as scores changed, and bunched up)
          const tgt = new Map(), ypos = new Map();
          const paint = (sc) => { const ord = [...sc.entries()].sort((x, y) => y[1] - x[1]); ord.forEach(([id, v], r) => { const el = els.get(id); if (!el) return; tgt.set(id, r * RH); el.querySelector('i').style.width = (v / mx * 100).toFixed(2) + '%'; el.querySelector('.lp-v').textContent = fmt(v); }); };
          const move = (snap) => { for (const [id, el] of els) { const t = tgt.get(id) || 0, y = snap || !ypos.has(id) ? t : ypos.get(id) + (t - ypos.get(id)) * 0.16; ypos.set(id, y); el.style.transform = `translateY(${y.toFixed(1)}px)`; } };
          paint(at(ts[0] - 1)); move(true);
          setTimeout(() => animate(list, 16500, (u0) => { const u = Math.min(1, u0 * 16500 / 15000), k = Math.min(ts.length - 1, Math.floor(u * (ts.length - 1))); paint(at(ts[k])); move(); const c = $('lpClock'); if (c) c.textContent = etClock(ts[k]); }), 800); } };
    },
    // The outcome curves in time-lapse: each team's range of final scores from the start of the week to now,
    // narrowing and sliding as points come in and players finish.
    curvelapse(L) {
      const ok = (m) => m.series.filter((q) => q.hx != null && q.ax != null).length >= 8;
      const ms = L.matchups.filter((m) => ok(m) && (m.hs + m.as) > 20);
      if (!ms.length) return null;
      const m = ms.slice().sort((x, y) => Math.abs(x.wp - 50) - Math.abs(y.wp - 50) + (y.done ? 0 : 0))[0], h = T(L, m.home), a = T(L, m.away), pro = voice(L) === 'pro';
      const s = thin(m.series.filter((q) => q.hx != null && q.ax != null), 160), sp = s.map(spreadAt);
      // one fixed axis for the whole replay
      let lo = Infinity, hi = -Infinity; s.forEach((p, i) => { lo = Math.min(lo, p.hs, p.as, p.hx - 2.4 * sp[i].sh, p.ax - 2.4 * sp[i].sa); hi = Math.max(hi, p.hx + 2.6 * sp[i].sh, p.ax + 2.6 * sp[i].sa, p.hs + 5, p.as + 5); });
      lo = Math.max(0, Math.floor(lo / 10) * 10); hi = Math.ceil(hi / 10) * 10;
      const W = 1060, H = 300, X = (v) => 20 + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (W - 40), B = H - 34;
      let axis = ''; for (let v = Math.ceil(lo / 20) * 20; v <= hi; v += 20) axis += `<text x="${X(v)}" y="${H - 10}" text-anchor="middle" class="oc-ax">${v}</text>`;
      const html = `<div class="sy-top"><span style="color:${esc(h.color)}">${icon(h)}<b>${esc(h.name)}</b> <b id="clH" class="cl-pct"></b></span><span class="sy-clock"><b id="clClock">${esc(etClock(s[0].t))}</b><em id="clScore"></em></span><span style="color:${esc(a.color)}"><b id="clA" class="cl-pct"></b> <b>${esc(a.name)}</b>${icon(a)}</span></div>
        <svg class="cl-svg" viewBox="0 0 ${W} ${H}">${axis}<path id="clPH" fill="${esc(h.color)}" opacity=".32"/><path id="clPA" fill="${esc(a.color)}" opacity=".32"/>
          <line id="clBH" y1="10" y2="${B}" stroke="${esc(h.color)}" stroke-width="3"/><line id="clBA" y1="10" y2="${B}" stroke="${esc(a.color)}" stroke-width="3"/>
          <line id="clXH" y1="10" y2="${B}" stroke="${esc(h.color)}" stroke-width="3" stroke-dasharray="7 6"/><line id="clXA" y1="10" y2="${B}" stroke="${esc(a.color)}" stroke-width="3" stroke-dasharray="7 6"/></svg>
        <div class="cl-f">Each team's range of final scores, from the start of the week to now · solid line: banked · dashed: projected</div>`;
      const line = pro ? `Watch the range of outcomes for ${h.name} and ${a.name} tighten up as the week plays out.` : `Time-lapse! Watch ${h.name} and ${a.name}'s curves squeeze in as the points come in.`;
      return { key: 'curvelapse', matchup: m, rim: [h.color, a.color], title: Lines.segmentTitle('curvelapse', voice(L)), html, dur: 19000, line,
        after() { const svg = document.querySelector('#segBody .cl-svg'); if (!svg) return;
          const curve = (mu, sd, banked, sL0) => { const sR = Math.max(0.6, sd), sL = Math.max(0.6, Math.min(sR, sL0)), pk = 2 / (sL + sR), pts = []; for (let i = 0; i <= 140; i++) { const v = lo + (hi - lo) * i / 140; pts.push([X(v), v < banked ? 0 : Math.exp(-0.5 * ((v - mu) / (v < mu ? sL : sR)) ** 2) * pk]); } return pts; };
          const frame = (k) => { const p = s[k], q = sp[k]; if (!p || !q) return; const hd = q.rh < 0.3, ad = q.ra < 0.3; // (a frame past the data: keep the last one up)
            const ch = hd ? null : curve(p.hx, q.sh, p.hs, (p.hx - p.hs) / 1.6), ca = ad ? null : curve(p.ax, q.sa, p.as, (p.ax - p.as) / 1.6), top = Math.max(1e-9, ...(ch ? ch.map((z) => z[1]) : []), ...(ca ? ca.map((z) => z[1]) : []));
            const path = (c) => (c ? 'M' + c.map(([x0, y]) => `${x0.toFixed(1)},${(B - y / top * (B - 16)).toFixed(1)}`).join('L') + `L${X(hi)},${B}L${X(lo)},${B}Z` : '');
            const set = (id, attr) => { const el = document.getElementById(id); if (el) for (const [k2, v] of Object.entries(attr)) el.setAttribute(k2, v); };
            set('clPH', { d: path(ch) }); set('clPA', { d: path(ca) });
            set('clBH', { x1: X(p.hs), x2: X(p.hs), opacity: p.hs > 0 ? 1 : 0 }); set('clBA', { x1: X(p.as), x2: X(p.as), opacity: p.as > 0 ? 1 : 0 });
            set('clXH', { x1: X(p.hx), x2: X(p.hx), opacity: hd ? 0 : 1 }); set('clXA', { x1: X(p.ax), x2: X(p.ax), opacity: ad ? 0 : 1 });
            const c = $('clClock'), sc = $('clScore'), ph = $('clH'), pa = $('clA'); if (c) c.textContent = etClock(p.t); if (sc) sc.textContent = `${fmt(p.hs)} – ${fmt(p.as)}`; if (ph) ph.textContent = Math.round(p.wp) + '%'; if (pa) pa.textContent = Math.round(100 - p.wp) + '%'; };
          frame(0); setTimeout(() => animate(svg, 13000, (u) => frame(Math.min(s.length - 1, Math.floor(u * (s.length - 1))))), 800); } };
    },
    // Playoff odds today: where every team's chances stood at kickoff this week vs now.
    oddsday(L) {
      if (!L.odds || !L.odds.size || fieldSet(L)) return null;
      const list = [...L.odds.entries()].filter(([id, o]) => L.teams[id] && o.pre != null && o.now != null && o.status !== 'clinched' && o.status !== 'eliminated').map(([id, o]) => ({ id, pre: o.pre * 100, now: o.now * 100, d: (o.now - o.pre) * 100 }));
      const moved = list.filter((x) => Math.abs(x.d) >= 3).sort((a, b) => b.d - a.d);
      if (moved.length < 2) return null;
      const pro = voice(L) === 'pro';
      const row = (x) => { const t = T(L, x.id);
        return `<div class="od-row"><span class="mv-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="od-bar"><i class="od-pre" style="width:${x.pre.toFixed(1)}%"></i><i class="od-now" style="width:${x.now.toFixed(1)}%;background:${esc(t.color)}"></i></span><span class="dr-v">${pctText(x.pre)} → <b>${pctText(x.now)}</b></span><i class="mv-d ${x.d >= 0 ? 'up' : 'dn'}">${x.d >= 0 ? '▲' : '▼'}${Math.round(Math.abs(x.d))}</i></div>`; };
      const html = `<div class="mv-sub">Chances of making the playoffs: at kickoff this week (faded) → now (solid)</div>${moved.slice(0, 10).map(row).join('')}`;
      const up = moved[0], dn = moved[moved.length - 1];
      const line = pro ? `${up.d > 0 ? `${T(L, up.id).name}'s playoff odds have gone from ${pctText(up.pre)} to ${pctText(up.now)} this week.` : ''}${dn.d < 0 ? ` ${T(L, dn.id).name} have slipped to ${pctText(dn.now)}.` : ''}`.trim()
        : `${up.d > 0 ? `${T(L, up.id).name}'s playoff hopes just jumped to ${pctText(up.now)}!` : ''}${dn.d < 0 ? ` Rough week for ${T(L, dn.id).name}.` : ''}`.trim();
      return { key: 'oddsday', title: Lines.segmentTitle('oddsday', voice(L)), html, dur: 16000, line };
    },
    // History says: the rest of a close game replayed thousands of times, each player still to play drawing one
    // of his own real past games (this season counts double; nudged halfway toward this week's projection, since
    // matchups and roles change). A player in the middle of his game plays out the rest of it in the same shape.
    // The chart: how the trailing team's final margin falls across all the replays.
    pastodds(L, keep) {
      const PG = window.DeskStats && DeskStats.playerGames ? DeskStats.playerGames(L) : null; if (!PG) return null;
      const left = (id) => (L.lineups.get(id) || []).filter((p) => !p.bench && p.g !== 'post' && D.pointsLeft(p) > 0.05);
      const live = L.matchups.filter((m) => decides(L, m) && m.wp > 3 && m.wp < 97 && left(m.wp < 50 ? m.home : m.away).length);
      const kept = keep ? live.filter((m) => keep.includes(m.id)) : [];
      const m = kept[0] || live.slice().sort((a, b) => Math.abs(a.wp - 50) - Math.abs(b.wp - 50))[0]; if (!m) return null;
      const tr = m.wp < 50 ? m.home : m.away, ld = tr === m.home ? m.away : m.home, pro = voice(L) === 'pro';
      const gauss = () => Math.sqrt(-2 * Math.log(Math.random() || 1e-9)) * Math.cos(2 * Math.PI * Math.random());
      let fallback = 0;
      const player = (p) => {
        const g = PG.get(String(p.id)), pool = g ? g.cur.concat(g.cur, g.past) : [], real = g ? g.cur.concat(g.past) : [], proj = Number(p.proj) || 0;
        const mean = pool.length ? pool.reduce((a, b) => a + b, 0) / pool.length : proj, now = Number(p.pts) || 0, rem = D.pointsLeft(p);
        const k = pool.length >= 4 && mean > 0.5 && proj > 0 ? Math.max(0.6, Math.min(1.5, 0.5 + 0.5 * proj / mean)) : 1;
        if (pool.length < 4) fallback++;
        const game = pool.length >= 4 ? () => pool[Math.floor(Math.random() * pool.length)] * k : () => Math.max(0, proj + gauss() * Math.max(3, proj * 0.45));
        // what he adds from here: a whole game, or (mid-game) the rest of one, scaled by how his games tend to go
        const add = p.g === 'in' ? () => rem * (game() / Math.max(1, pool.length >= 4 ? mean * k : proj)) : game;
        return { p, add, real, now, proj };
      };
      const T1 = left(tr).map(player), T2 = left(ld).map(player);
      const bt = tr === m.home ? m.hs : m.as, bl = tr === m.home ? m.as : m.hs, N = 8000, margins = new Float64Array(N);
      for (let n = 0; n < N; n++) { let a = bt, b = bl; for (const x of T1) a += x.add(); for (const x of T2) b += x.add(); margins[n] = a - b; }
      // (one set of odds on the desk: the replays show how the rest could go, lined up so they come out where the live model has it)
      const pct = tr === m.home ? m.wp : 100 - m.wp, t = T(L, tr), l = T(L, ld); { const s0 = Array.from(margins).sort((a, b) => a - b), off = s0[Math.max(0, Math.min(N - 1, Math.round((1 - pct / 100) * N)))]; for (let n = 0; n < N; n++) margins[n] -= off; }
      // the chart: a histogram of the trailing team's final margin (their color: they win; the leader's: they don't)
      const sorted = Array.from(margins).sort((a, b) => a - b), q = (f) => sorted[Math.min(N - 1, Math.floor(f * N))];
      let lo = Math.floor(Math.min(q(0.01), -5) / 5) * 5, hi = Math.ceil(Math.max(q(0.99), 5) / 5) * 5;
      const bw = Math.max(1, Math.round((hi - lo) / 44)), nb = Math.ceil((hi - lo) / bw), bins = new Array(nb).fill(0);
      for (const v of margins) { const i = Math.floor((v - lo) / bw); if (i >= 0 && i < nb) bins[i]++; }
      const W = 1060, H = 230, B = H - 34, X = (v) => 20 + (v - lo) / (hi - lo) * (W - 40), top = Math.max(...bins, 1);
      const bars = bins.map((c, i) => { const v0 = lo + i * bw, x = X(v0), w = Math.max(1, X(v0 + bw) - x - 1.5), h = c / top * (B - 16); return `<rect x="${x.toFixed(1)}" y="${(B - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${esc(v0 + bw / 2 > 0 ? t.color : l.color)}" opacity="${v0 + bw / 2 > 0 ? 0.9 : 0.5}"/>`; }).join('');
      const step = (hi - lo) > 120 ? 40 : (hi - lo) > 60 ? 20 : 10;
      let axis = ''; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) axis += `<text x="${X(v)}" y="${H - 10}" text-anchor="middle" class="oc-ax">${v > 0 ? '+' + v : v}</text>`;
      const svg = `<svg class="po-svg" viewBox="0 0 ${W} ${H}">${bars}<line x1="${X(0)}" x2="${X(0)}" y1="6" y2="${B}" class="po-zero"/><text x="${W - 4}" y="22" text-anchor="end" class="oc-lab" fill="${esc(t.color)}">${esc(t.name)} win ▸</text><text x="4" y="22" class="oc-lab" fill="${esc(l.color)}">◂ ${esc(l.name)} hold on</text>${axis}</svg>`;
      // the players still to play, with their real games as dots (and this week's projection as a tick)
      const strip = (x, col) => { const v = x.real.slice(-40), S = 150, mx = 45, Xs = (a) => 3 + Math.min(mx, a) / mx * (S - 6);
        return `<svg class="po-strip" viewBox="0 0 ${S} 20">${v.map((a) => `<circle cx="${Xs(a).toFixed(1)}" cy="10" r="3.2" fill="${esc(col)}" opacity=".45"/>`).join('')}${x.proj ? `<line x1="${Xs(x.proj)}" x2="${Xs(x.proj)}" y1="2" y2="18" class="po-proj"/>` : ''}</svg>`; };
      const med = (a) => { if (!a.length) return null; const s2 = a.slice().sort((x, y) => x - y); return s2[Math.floor(s2.length / 2)]; };
      const chip = (x, col) => `<div class="po-p"><span><b>${esc(x.p.n)}</b><em>${esc(x.p.pos || '')}${x.p.g === 'in' ? ` · playing, ${fmt(x.now)} so far` : ''}</em></span>${x.real.length >= 4 ? strip(x, col) : '<i class="po-few">few games on record</i>'}<small>${x.real.length >= 4 ? `${x.real.length} games · typical ${fmt(med(x.real))}` : `proj ${fmt(x.proj)}`}</small></div>`;
      const col = (xs, tm, label) => `<div class="po-col"><div class="po-ch" style="color:${esc(tm.color)}">${icon(tm)} ${esc(tm.name)} <em>${label}</em></div>${xs.slice(0, 5).map((x) => chip(x, tm.color)).join('')}${xs.length > 5 ? `<div class="po-more">+${xs.length - 5} more</div>` : ''}${!xs.length ? '<div class="po-more">Nobody left to play</div>' : ''}</div>`;
      const gap = Math.sign(bl - bt) * gapOf(bl, bt);
      const html = `<div class="po-top"><span class="po-big" style="color:${esc(t.color)}">${icon(t)} <b>${esc(t.name)}</b> win <strong>${pctText(pct)}</strong> of ${N.toLocaleString()} replays</span><span class="po-vs">${gap > 0 ? `down ${fmt(gap)}` : `up ${fmt(-gap)}`}, ${T1.length} left vs ${T2.length}</span></div>
        ${svg}<div class="po-sub">The rest of the game played out ${N.toLocaleString()} times, every player still to play drawing one of his own real games: this season and the last two, in both leagues${PG.rescored ? ', older ones rescored to this year\'s scoring' : ''}${fallback ? ' (a player with few games on record uses his projection)' : ''} · lined up with our live win chance · dots: those games, tick: this week's projection</div>
        <div class="po-cols">${col(T1, t, gap > 0 ? 'need a big finish' : 'ahead, but fewer left to play')}${col(T2, l, gap > 0 ? 'protecting the lead' : 'chasing, with more to play')}</div>`;
      const line = pro ? `We replayed the rest of ${t.name} and ${l.name} ${N.toLocaleString()} times using every remaining player's real games. ${t.name} ${gap > 0 ? 'come back' : 'hang on'} in ${pctText(pct)} of them.`
        : `Can ${t.name} do it? Run the rest ${N.toLocaleString()} times with their guys' real games: they win ${pctText(pct)}!`;
      return { key: 'pastodds', matchup: m, rim: [t.color, l.color], pinIds: [m.id], title: Lines.segmentTitle('pastodds', voice(L)), html, dur: 19000, line };
    },
    // ---- stories the desk writes itself
    // Points that mattered: every point this week sorted by the moment it came -- while the game was close
    // (clutch), in between, or after it was decided (garbage time).
    garbage(L) {
      const rows = new Map();
      for (const m of L.matchups) { const s = m.series; if (s.length < 3) continue;
        for (let i = 1; i < s.length; i++) { const p = s[i - 1], q = s[i], lead = Math.max(p.wp, 100 - p.wp), k = lead >= 97 ? 'g' : lead <= 75 ? 'c' : 'm';
          for (const [id, d] of [[m.home, q.hs - p.hs], [m.away, q.as - p.as]]) { if (d <= 0.05) continue; const r = rows.get(id) || { c: 0, m: 0, g: 0 }; r[k] += d; rows.set(id, r); } } }
      const list = [...rows.entries()].map(([id, r]) => ({ id, ...r, tot: r.c + r.m + r.g })).filter((x) => x.tot > 20 && L.teams[x.id]);
      if (list.length < 4 || !list.some((x) => x.g >= 8)) return null;
      list.sort((a, b) => b.c / b.tot - a.c / a.tot);
      const max = Math.max(...list.map((x) => x.tot)), pro = voice(L) === 'pro';
      const row = (x) => { const t = T(L, x.id), w = (v) => (v / max * 100).toFixed(1);
        return `<div class="gb-row"><span class="mv-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="gb-bar"><i class="c" style="width:${w(x.c)}%;background:${esc(t.color)}"></i><i class="m" style="width:${w(x.m)}%;background:${esc(t.color)}"></i><i class="g" style="width:${w(x.g)}%"></i></span><span class="gb-v"><b>${fmt(x.c)}</b> clutch${x.g >= 1 ? ` · ${fmt(x.g)} garbage` : ''}</span></div>`; };
      const html = `<div class="mv-sub">This week's points, by when they came: <span class="gb-k c"></span> while the game was close (within 75%) · <span class="gb-k m"></span> in between · <span class="gb-k g"></span> after it was decided (97%+)</div>${list.slice(0, 12).map(row).join('')}`;
      const cl = list[0], gb = list.slice().sort((a, b) => b.g - a.g)[0];
      const line = pro ? `${T(L, cl.id).name} scored when it counted: ${Math.round(cl.c / cl.tot * 100)}% of their points came in a close game. ${T(L, gb.id).name} piled up ${fmt(gb.g)} in garbage time.` : `Clutch award: ${T(L, cl.id).name}. Garbage-time king: ${T(L, gb.id).name}, ${fmt(gb.g)} points that didn't matter!`;
      return { key: 'garbage', title: Lines.segmentTitle('garbage', voice(L)), html, dur: 16000, line };
    },
    // Chasing history: teams (and players) on pace for a record -- the league's best week ever, this season's
    // best, their own best -- with how far there is to go.
    chase(L) {
      const book = window.DeskRecords && DeskRecords.book(L), S = window.DeskStats && DeskStats.season(L); if (!book) return null;
      const hi = (book.records || []).find((r) => r.key === 'high');
      let sHi = 0, sWho = null; if (S) for (const [id, t] of S.teams) for (const v of t.score.values()) if (v > sHi) { sHi = v; sWho = id; }
      const rows = [];
      for (const m of L.matchups) { if (!begun(L, m) || (m.leg && m.leg.n > 1)) continue; // (a two-week running total isn't a week's score)
        for (const [id, s, x] of [[m.home, m.hs, m.hx], [m.away, m.as, m.ax]]) { if (!L.teams[id]) continue; const pace = m.done ? s : x, own = S && S.teams.get(id) ? Math.max(0, ...S.teams.get(id).score.values()) : 0;
          const marks = [hi && { k: 'League record', say: 'league record', v: hi.value, sub: `${hi.who}, ${hi.when}` }, sHi && { k: 'Best this season', say: 'best score this season', v: sHi, sub: sWho ? T(L, sWho).name : '' }, own && { k: 'Their best this year', say: '', v: own, sub: '' }].filter(Boolean);
          const mk = marks.filter((x2) => pace >= x2.v * 0.93).sort((a, b) => b.v - a.v)[0]; if (mk) rows.push({ t: T(L, id), s, pace, mk, done: m.done }); } }
      // a player's best single game in league history
      const AT = window.DeskStats && DeskStats.allTime(L), best = AT && AT.topGames && AT.topGames[0];
      if (best) for (const [id, ps] of L.lineups) for (const p of ps) { if (p.bench || !L.teams[id]) continue; const fin = (Number(p.pts) || 0) + D.pointsLeft(p);
        if (fin >= best.v * 0.85 && p.g !== 'pre') rows.push({ t: T(L, id), pl: p, s: Number(p.pts) || 0, pace: fin, mk: { k: 'Best game by a player, ever', say: 'best game by a player in league history', v: best.v, sub: `${best.p.n}, ${best.year} Wk ${best.week}` }, done: p.g === 'post' }); }
      if (!rows.length) return null;
      rows.sort((a, b) => b.pace / b.mk.v - a.pace / a.mk.v);
      const pro = voice(L) === 'pro';
      const row = (r) => { const top = Math.max(r.mk.v, r.pace) * 1.04, X = (v) => (v / top * 100).toFixed(1);
        return `<div class="ch-row${rows.length <= 4 ? ' big' : ''}" style="--c:${esc(r.t.color)}"><span class="mv-t">${icon(r.t)}<span><b>${esc(r.pl ? r.pl.n : r.t.name)}</b><em>${r.pl ? esc(r.t.name) + ' · ' : ''}${esc(r.mk.k)}: ${fmt(r.mk.v)}${r.mk.sub ? ' (' + esc(r.mk.sub) + ')' : ''}</em></span></span>
          <span class="ch-bar"><i class="now" style="width:${X(r.s)}%"></i>${r.done ? '' : `<i class="pace" style="left:${X(r.pace)}%"></i>`}<i class="mark" style="left:${X(r.mk.v)}%"></i></span>
          <span class="ch-v"><b>${fmt(r.s)}</b>${r.done ? (r.s >= r.mk.v ? ' <em class="ch-new">NEW MARK</em>' : ' final') : ` on pace for <b>${fmt(r.pace)}</b>`}</span></div>`; };
      const html = `<div class="mv-sub">Who's chasing a record this week: the bar is their score, the dot where they're on pace to finish, the line the mark to beat</div>${rows.slice(0, 7).map(row).join('')}`;
      const r0 = rows[0], who = r0.pl ? r0.pl.n : r0.t.name;
      const line = pro ? `${who} ${r0.done ? 'finished at' : r0.pl ? 'is on pace for' : 'are on pace for'} ${fmt(r0.done ? r0.s : r0.pace)}. ${r0.mk.say ? `The ${r0.mk.say} is` : 'Their best this year is'} ${fmt(r0.mk.v)}.` : `${who} ${r0.pl ? 'is' : 'are'} chasing ${r0.mk.say ? 'history' : 'their season best'}! ${fmt(r0.mk.v)} is the number to beat.`;
      return { key: 'chase', title: Lines.segmentTitle('chase', voice(L)), html, dur: 16000, line };
    },
    // Manager tendencies (by team): who sets the best lineup, who leaves the most on the bench, who streams
    // defenses, who never changes a thing, who can't stop tinkering.
    tendencies(L) {
      const rows = (window.DeskAnalytics && DeskAnalytics.lineups ? DeskAnalytics.lineups(L) : []).filter((r) => r.week < L.week && L.teams[r.team_id]);
      if (rows.length < 24) return null;
      const POSN = { QB: 1, RB: 2, WR: 2, TE: 1, K: 1, 'D/ST': 1 }, FLEX = ['RB', 'WR', 'TE'];
      const best = (ps) => { const pool = ps.slice().sort((x, y) => (Number(y.pts) || 0) - (Number(x.pts) || 0)), used = new Set(); let b = 0;
        for (const [k, n] of Object.entries(POSN)) { let c = 0; for (const p of pool) { if (c >= n) break; if (p.pos === k && !used.has(p)) { used.add(p); b += Number(p.pts) || 0; c++; } } }
        const fx = pool.find((p) => FLEX.includes(p.pos) && !used.has(p)); if (fx) b += Number(fx.pts) || 0; return b; };
      const T2 = new Map();
      for (const r of rows.slice().sort((a, b) => a.week - b.week)) { const ps = r.players || [], st = ps.filter((p) => !p.bench); if (st.length < 6) continue;
        const t = T2.get(r.team_id) || { id: r.team_id, eff: [], lost: 0, dst: new Set(), starters: new Set(), changes: [], prev: null }; T2.set(r.team_id, t);
        const sp = st.reduce((a, p) => a + (Number(p.pts) || 0), 0), bp = Math.max(sp, best(ps)); t.eff.push(bp > 0 ? sp / bp : 1); t.lost += bp - sp;
        for (const p of st) { t.starters.add(p.id); if (p.pos === 'D/ST') t.dst.add(p.id); }
        const ids = new Set(st.map((p) => p.id)); if (t.prev) t.changes.push([...ids].filter((x) => !t.prev.has(x)).length); t.prev = ids; }
      const ts = [...T2.values()].filter((t) => t.eff.length >= 4).map((t) => ({ ...t, effA: t.eff.reduce((a, b) => a + b, 0) / t.eff.length, chg: t.changes.length ? t.changes.reduce((a, b) => a + b, 0) / t.changes.length : 0 }));
      if (ts.length < 4) return null;
      const top = (f, asc) => ts.slice().sort((a, b) => (asc ? f(a) - f(b) : f(b) - f(a)))[0], pro = voice(L) === 'pro';
      const cards = [
        { k: pro ? 'LINEUP SAVANT' : 'BIG BRAIN', t: top((x) => x.effA), v: (x) => `${Math.round(x.effA * 100)}% of their best possible lineup, on average` },
        { k: pro ? 'BENCH REGRETS' : 'SHOULD’VE STARTED HIM', t: top((x) => x.lost), v: (x) => `${fmt(x.lost)} points left on the bench this season` },
        { k: pro ? 'THE STREAMER' : 'D/ST OF THE WEEK CLUB', t: top((x) => x.dst.size), v: (x) => `${x.dst.size} different defenses started` },
        { k: pro ? 'SET IT AND FORGET IT' : 'NEVER CHANGES A THING', t: top((x) => x.chg, true), v: (x) => `${x.chg.toFixed(1)} lineup changes a week` },
        { k: pro ? 'THE TINKERER' : 'CAN’T STOP TOUCHING IT', t: top((x) => x.chg), v: (x) => `${x.chg.toFixed(1)} lineup changes a week` },
        { k: pro ? 'DEEPEST ROSTER' : 'EVERYBODY GETS A TURN', t: top((x) => x.starters.size), v: (x) => `${x.starters.size} different starters this season` },
      ];
      const html = `<div class="mv-sub">How each team has run its lineup this season (through Week ${L.week - 1})</div><div class="td-grid">${cards.map((c, i) => { const t = T(L, c.t.id); return `<div class="td-c" style="--c:${esc(t.color)};--k:${i}"><small>${c.k}</small><span class="td-t">${icon(t)}<b>${esc(t.name)}</b></span><em>${esc(c.v(c.t))}</em></div>`; }).join('')}</div>`;
      const a = cards[0], b = cards[1];
      const line = pro ? `${T(L, a.t.id).name} set the best lineups in the league. ${T(L, b.t.id).name} have left ${fmt(b.t.lost)} points on the bench.` : `Big brain award: ${T(L, a.t.id).name}. And ${T(L, b.t.id).name}... ${fmt(b.t.lost)} bench points. Yikes.`;
      return { key: 'tendencies', title: Lines.segmentTitle('tendencies', voice(L)), html, dur: 18000, line };
    },
    // On this day: one moment from this same week in a past season, told big, and two more alongside.
    flashback(L) {
      const pool = tapes(L); if (!pool.length) return null; const rank = (x) => { const a = tapeLog.at(L.id + x.id); return a ? a : -x.score * 1e6 - (x.r = x.r || Math.random()) * 2.5e6; }, main = pool.slice().sort((a, b) => rank(a) - rank(b))[0], g = main.g;
      const hw = g.sa > g.sb, w = hw ? g.a : g.b, l = hw ? g.b : g.a, ws = Math.max(g.sa, g.sb), ls = Math.min(g.sa, g.sb), d = ws - ls, dT = d.toFixed(d < 1 ? 2 : 1), over = main.two ? ' over two weeks' : '';
      const nmH = (k) => { const t = anyTeam(L, k, g.year); return `<span style="color:${esc(t.color)}">${esc(t.name)}</span>`; }, nmT = (k) => anyTeam(L, k, g.year).name;
      const say = (A, B, b1, b2) => (main.kind === 'title' ? `${A} beat ${B} for the title, ${b1}${fmt(ws)}–${fmt(ls)}${b2}` : main.kind === 'high' ? `${A} dropped ${b1}${fmt(ws)}${b2} on ${B}${over}` : main.kind === 'blow' ? `${A} crushed ${B} by ${b1}${dT}${b2}${over}` : main.kind === 'shoot' ? `${A} outlasted ${B}, ${b1}${fmt(ws)}–${fmt(ls)}${b2}` : `${A} ${d < 5 ? 'edged' : 'beat'} ${B} by ${b1}${dT}${b2}${over}`);
      const past = { year: g.year, week: g.week, home: g.a, away: g.b, hs: g.sa, as: g.sb }, renamed = [w, l].map((k) => (L.teams[k] && nmT(k) !== T(L, k).name ? T(L, k) : null)).find(Boolean), home0 = anyTeam(L, g.a, g.year), wx = window.DeskWeather && DeskWeather.week ? DeskWeather.week(home0.design || home0.name, g.year, g.week) : null; past.when = wx ? wx.when : undefined;
      const side = pool.filter((x) => x !== main && x.g.week === g.week).slice(0, 2).map((x) => { const q = x.g, a = q.sa > q.sb; return `<div class="fb-s"><small>${q.year} · Week ${q.week}</small><div>${esc(anyTeam(L, a ? q.a : q.b, q.year).name)} beat ${esc(anyTeam(L, a ? q.b : q.a, q.year).name)}, ${fmt(Math.max(q.sa, q.sb))}–${fmt(Math.min(q.sa, q.sb))}</div></div>`; }).join('');
      const eye = /WEEK/.test(main.eye) && !/THIS WEEK/.test(main.eye) ? main.eye : `${main.eye} · WEEK ${g.week}`;
      const [W, X] = [w, l].map((k) => anyTeam(L, k, g.year)), was = renamed && [w, l].find((k) => L.teams[k] && nmT(k) !== T(L, k).name), note = renamed ? `${esc(nmT(was))} are ${esc(renamed.name)} today` : wx ? `${esc(wx.town)}, that ${wx.when === undefined ? 'Sunday' : wx.when || 'week'}: ${esc(wx.words)}${wx.ground > 0.3 && wx.kind !== 'snow' ? ', snow on the ground' : ''}` : '';
      // (over the picture: a strip along the bottom, who and by how much, and the stadium has the rest)
      const html = lookBack({ past }) && setOn() ? `<div class="fb-strip" style="--c:${esc(W.color)}"><small>${esc(eye)}</small><div>${icon(W)}<b>${esc(W.name)}</b><strong>${fmt(ws)}</strong><i>${d < 0.005 ? 'tied' : 'beat'}</i><strong>${fmt(ls)}</strong><b>${esc(X.name)}</b>${icon(X)}</div>${note ? `<em>${note}</em>` : ''}</div>` : `<div class="fb-main" style="--c:${esc(anyTeam(L, w, g.year).color)}"><small>${esc(eye)}</small><div class="fb-who">${[w, l].map((k, i) => `${i ? '<i>vs</i>' : ''}${icon(anyTeam(L, k, g.year))}`).join('')}<span class="yr">${g.year}</span></div><div class="fb-t">${say(nmH(w), nmH(l), '<b>', '</b>')}</div>${renamed ? `<div class="fb-now">${icon(renamed)}<span>Known today as <b>${esc(renamed.name)}</b></span></div>` : ''}${wx ? `<div class="fb-wx">${esc(wx.town)}, that ${wx.when === undefined ? 'Sunday' : wx.when || 'week'}: <b>${esc(wx.words)}</b>${wx.ground > 0.3 && wx.kind !== 'snow' ? ', snow on the ground' : ''}</div>` : ''}</div>
        <div class="fb-side">${side}</div>`;
      const n = L.year - g.year, when = main.kind === 'met' ? (/^LAST/.test(main.eye) ? `The last time these two met, in ${g.year}` : `These two, back in ${g.year}`) : main.kind === 'title' ? `The ${g.year} championship` : /THIS WEEK/.test(main.eye) ? `${n === 1 ? 'One year' : n + ' years'} ago this week` : `Week ${g.week}, ${g.year}`, t0 = say(nmT(w), nmT(l), '', '');
      const line = voice(L) === 'pro' ? `${when}: ${t0}.` : `Flashback! ${when}: ${t0}.`;
      return { key: 'flashback', title: /THIS WEEK/.test(main.eye) ? Lines.segmentTitle('flashback', voice(L)) : voice(L) === 'pro' ? 'From the archives' : 'Old tapes', html, dur: setOn() ? 19000 : 15000, line, past, after(first) { if (first) { tapeLog.put(L.id + main.id); tapeAt = Date.now(); } } };
    },
    // Season arcs: the stretches that turned a season around -- "6-1 since Week 8" -- with each week as a dot.
    arcs(L) {
      const S = window.DeskStats && DeskStats.season(L); if (!S || S.weeks.length < 6) return null;
      const out = [];
      for (const [id, t] of S.teams) { if (!L.teams[id]) continue; const res = S.weeks.map((w) => t.res.get(w) || null);
        let best = null;
        for (let k = 3; k <= res.length - 4; k++) { const b = res.slice(0, k).filter(Boolean), a = res.slice(k).filter(Boolean); if (b.length < 3 || a.length < 4) continue;
          const pct = (arr) => arr.filter((x) => x === 'W').length / arr.length + arr.filter((x) => x === 'T').length / arr.length / 2, d = pct(a) - pct(b);
          if (Math.abs(d) >= 0.35 && (!best || Math.abs(d) > Math.abs(best.d) || (Math.abs(d) === Math.abs(best.d) && a.length > best.a.length))) best = { k, d, a, b }; }
        if (best) out.push({ id, res, ...best }); }
      if (out.length < 2) return null;
      out.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
      const rec = (arr) => `${arr.filter((x) => x === 'W').length}-${arr.filter((x) => x === 'L').length}${arr.some((x) => x === 'T') ? '-' + arr.filter((x) => x === 'T').length : ''}`;
      const row = (x) => { const t = T(L, x.id), up = x.d > 0;
        return `<div class="ar-row" style="--c:${esc(t.color)}"><span class="mv-t">${icon(t)}<span><b style="color:${esc(t.color)}">${esc(t.name)}</b><em>${up ? '▲' : '▼'} ${rec(x.a)} since Week ${S.weeks[x.k]} · ${rec(x.b)} before</em></span></span>
          <span class="ar-dots">${x.res.map((r, i) => `<i class="${r === 'W' ? 'w' : r === 'L' ? 'l' : 't'}${i >= x.k ? ' in' : ''}" title="Wk ${S.weeks[i]}"></i>`).join('')}</span></div>`; };
      const html = `<div class="mv-sub">The stretches that turned seasons around · each dot is a week (filled: a win), the bright ones the stretch</div>${out.slice(0, 6).map(row).join('')}`;
      const o = out[0], t0 = T(L, o.id);
      const line = voice(L) === 'pro' ? `${t0.name} are ${rec(o.a)} since Week ${S.weeks[o.k]}, after starting ${rec(o.b)}.` : `${t0.name} ${o.d > 0 ? 'turned it all around' : 'fell off a cliff'}: ${rec(o.a)} since Week ${S.weeks[o.k]}!`;
      return { key: 'arcs', title: Lines.segmentTitle('arcs', voice(L)), html, dur: 17000, line };
    },
    // Pickups: the recent waiver adds, and how they've paid off since (and a drop that came back to bite).
    pickups(L) {
      const tx = (L.txns || []).filter((t) => Date.now() - Date.parse(t.ts) < 35 * 86400000); if (!tx.length) return null;
      const rows = (window.DeskAnalytics && DeskAnalytics.lineups ? DeskAnalytics.lineups(L) : []);
      const since = (pid, team, ts) => { const wk0 = L.week - Math.floor((Date.now() - Date.parse(ts)) / (7 * 86400000)); let st = 0, bn = 0, n = 0;
        for (const r of rows) if (r.team_id === team && r.week >= wk0 && r.week < L.week) for (const p of r.players || []) if (String(p.id) === String(pid)) { n++; if (p.bench) bn += Number(p.pts) || 0; else st += Number(p.pts) || 0; }
        const now = (L.lineups.get(team) || []).find((p) => String(p.id) === String(pid)); const tw = now ? Number(now.pts) || 0 : 0; if (now) { if (now.bench) bn += tw; else st += tw; }
        return { st, bn, n, tw, now }; };
      const adds = [], drops = [];
      for (const t of tx) for (const it of t.items || []) {
        if (it.type === 'ADD' && it.to_team_id && L.teams[it.to_team_id]) { const s2 = since(it.player_id, it.to_team_id, t.ts); adds.push({ it, t, team: it.to_team_id, ...s2 }); }
        if (it.type === 'DROP' && it.from_team_id && L.teams[it.from_team_id]) { for (const [tid, ps] of L.lineups) { if (tid === it.from_team_id) continue; const p = ps.find((x) => String(x.id) === String(it.player_id)); if (p && !p.bench && Number(p.pts) >= 15) drops.push({ it, from: it.from_team_id, to: tid, p }); } } }
      const good = adds.filter((a) => a.st + a.bn > 0).sort((a, b) => b.st - a.st).slice(0, 5);
      if (!good.length && !drops.length) return null;
      const pro = voice(L) === 'pro';
      const row = (a) => { const t = T(L, a.team);
        return `<div class="pk-row" style="--c:${esc(t.color)}"><span class="mv-t">${icon(t)}<span><b>${esc(a.it.name)}</b><em>${esc(a.it.pos || '')} · ${esc(a.it.pro || '')} · picked up by ${esc(t.name)} ${esc(DTF('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }).format(new Date(a.t.ts)))}</em></span></span>
          <span class="pk-v"><b>${fmt(a.st)}</b><small>started pts since</small></span><span class="pk-v"><b>${fmt(a.bn)}</b><small>on the bench</small></span><span class="pk-v"><b>${a.now ? fmt(a.tw) : '—'}</b><small>this week</small></span></div>`; };
      const dr = drops.sort((a, b) => Number(b.p.pts) - Number(a.p.pts))[0];
      const html = `<div class="mv-sub">Recent waiver pickups, and what they've done for their new teams</div>${good.map(row).join('')}${dr ? `<div class="pk-drop">${pro ? 'The one that got away' : 'Ouch'}: ${esc(T(L, dr.from).name)} dropped <b>${esc(dr.p.n)}</b>, who has <b>${fmt(dr.p.pts)}</b> this week for ${esc(T(L, dr.to).name)}.</div>` : ''}`;
      const g0 = good[0];
      const line = g0 ? (pro ? `Waiver wire watch: ${g0.it.name} has given ${T(L, g0.team).name} ${fmt(g0.st)} points as a starter since they picked him up.` : `Best pickup? ${g0.it.name}! ${fmt(g0.st)} points for ${T(L, g0.team).name} since they grabbed him.`) : `${T(L, dr.from).name} let ${dr.p.n} go. He has ${fmt(dr.p.pts)} this week for ${T(L, dr.to).name}.`;
      return { key: 'pickups', title: Lines.segmentTitle('pickups', voice(L)), html, dur: 16000, line };
    },
    // What if: the bench player who would have flipped a game -- "if the Crabs had started Darnold, they'd be winning".
    whatif(L) {
      const out = [], FL = ['RB', 'WR', 'TE'];
      for (const m of L.matchups) { if (!begun(L, m)) continue;
        for (const [id, s, os] of [[m.home, m.hs, m.as], [m.away, m.as, m.hs]]) { const def = os - s; if (def <= 0 || !L.teams[id]) continue;
          const ps = L.lineups.get(id) || [], bench = ps.filter((p) => p.bench && (p.g === 'post' || p.g === 'in')), st = ps.filter((p) => !p.bench && (p.g === 'post' || p.g === 'in'));
          let best = null;
          for (const b of bench) for (const x of st) { if (!(b.pos === x.pos || (FL.includes(b.pos) && FL.includes(x.pos)))) continue; const gain = (Number(b.pts) || 0) - (Number(x.pts) || 0); if (gain > def && (!best || gain > best.gain)) best = { b, x, gain }; }
          if (best) out.push({ m, id, def, ...best }); } }
      if (!out.length) return null;
      out.sort((a, b) => (b.gain - b.def) - (a.gain - a.def));
      const pro = voice(L) === 'pro';
      const row = (r) => { const t = T(L, r.id), o = T(L, r.id === r.m.home ? r.m.away : r.m.home), live = !r.m.done;
        return `<div class="wi-row${out.length <= 3 ? ' big' : ''}" style="--c:${esc(t.color)}"><span class="mv-t">${icon(t)}<span><b>${esc(t.name)}</b><em>${live ? 'trail' : 'lost to'} ${esc(o.name)} by ${fmt(r.def)}</em></span></span>
          <span class="wi-swap"><span><b>${esc(r.b.n)}</b><em>${fmt(r.b.pts)} on the bench</em></span><i>⇄</i><span><b>${esc(r.x.n)}</b><em>${fmt(r.x.pts)} started</em></span></span>
          <span class="wi-v">${live ? 'would lead' : 'would have won'} by <b>${fmt(r.gain - r.def)}</b></span></div>`; };
      const html = `<div class="mv-sub">One lineup decision that would have flipped the game: a bench player who outscored a starter by more than the margin</div>${out.slice(0, 6).map(row).join('')}`;
      const r0 = out[0], t0 = T(L, r0.id);
      const line = pro ? `If ${t0.name} had started ${r0.b.n} over ${r0.x.n}, they'd ${r0.m.done ? 'have won' : 'be winning'} by ${fmt(r0.gain - r0.def)}.` : `Oof. ${t0.name} benched ${r0.b.n}. Start him and they ${r0.m.done ? 'win' : 'lead'} by ${fmt(r0.gain - r0.def)}!`;
      return { key: 'whatif', title: Lines.segmentTitle('whatif', voice(L)), html, dur: 16000, line };
    },
    // ---- game moments
    // Last player standing: a game that comes down to one or two players. Everything about them, live: his game,
    // whether he's on the field, his line, his points, what he needs, and how often his real games got there.
    laststand(L, keep) {
      const left = (id) => (L.lineups.get(id) || []).filter((p) => !p.bench && p.g !== 'post' && D.pointsLeft(p) > 0.05);
      const cands = L.matchups.filter((m) => decides(L, m) && m.wp > 4 && m.wp < 96).map((m) => ({ m, hl: left(m.home), al: left(m.away) })).filter((x) => x.hl.length + x.al.length >= 1 && x.hl.length + x.al.length <= 2);
      const pick = (keep && cands.find((x) => keep.includes(x.m.id))) || cands.sort((a, b) => (a.hl.length + a.al.length) - (b.hl.length + b.al.length) || Math.abs(a.m.wp - 50) - Math.abs(b.m.wp - 50))[0];
      if (!pick) return null;
      const { m } = pick, h = T(L, m.home), a = T(L, m.away), pro = voice(L) === 'pro', PG = window.DeskStats && DeskStats.playerGames ? DeskStats.playerGames(L) : null;
      const expLeft = (ps) => ps.reduce((t, p) => t + D.pointsLeft(p), 0);
      const panel = (p, tid) => {
        const mine = tid === m.home, team = T(L, tid), myB = mine ? m.hs : m.as, opB = mine ? m.as : m.hs, mates = (mine ? pick.hl : pick.al).filter((x) => x !== p), opLeft = mine ? pick.al : pick.hl;
        const need = opB + expLeft(opLeft) - myB - expLeft(mates), target = (Number(p.pts) || 0) + Math.max(0, need), behind = need > 0;
        const g = D.nfl.games.find((x) => proKey(x.home.abbr) === proKey(p.tm) || proKey(x.away.abbr) === proKey(p.tm));
        const onField = g && g.situation && g.situation.poss && proKey((g.situation.poss === 'home' ? g.home : g.away).abbr) === proKey(p.tm);
        const gameTxt = !g ? '' : g.state === 'in' ? `${esc(g.away.abbr)} ${g.away.score} – ${g.home.score} ${esc(g.home.abbr)} · ${esc(g.detail || '')}` : g.state === 'pre' ? `Kicks off ${esc(DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(g.date)))}` : 'Final';
        const games = PG && PG.get(String(p.id)), real = games ? games.cur.concat(games.past) : [], hit = real.filter((v) => v >= target).length;
        const st = p.st || {}, line = [];
        if (st.passYds) line.push(`${fmt0(st.passYds)} pass yds`); if (st.passTd) line.push(`${st.passTd} pass TD`); if (st.rushYds) line.push(`${fmt0(st.rushYds)} rush yds`); if (st.rec) line.push(`${st.rec} rec`); if (st.recYds) line.push(`${fmt0(st.recYds)} rec yds`); if (st.rushTd || st.recTd) line.push(`${(st.rushTd || 0) + (st.recTd || 0)} TD`);
        const pct = behind ? Math.max(2, Math.min(100, (Number(p.pts) || 0) / Math.max(1, target) * 100)) : 100;
        return `<div class="ls-p" style="--c:${esc(team.color)}"><div class="ls-hd">${headshot(p.id, p.tm, 'ls-hs')}${onField ? '<i class="ls-on">ON THE FIELD</i>' : ''}</div>
          <div class="ls-info"><small>${icon(team)} ${esc(team.name)}</small><b>${esc(p.n)}</b><em>${esc(p.pos || '')} · ${esc(p.tm || '')}${gameTxt ? ' · ' + gameTxt : ''}</em>
          <div class="ls-pts"><strong data-roll="ls${esc(String(p.id))}">${fmt(p.pts)}</strong><span>${behind ? `needs <b>${fmt(need)}</b> more → ${fmt(target)}` : `the lead is safe unless the other side finds ${fmt(-need)}+`}</span></div>
          <div class="ls-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
          <div class="ls-f">${line.length ? esc(line.join(' · ')) : (p.g === 'pre' ? 'Yet to play' : 'No stats yet')}${behind && real.length >= 4 ? ` · <b>${hit} of ${real.length}</b> of his real games reached ${fmt(target)}` : ''}</div></div></div>`;
      };
      const ps = pick.hl.map((p) => [p, m.home]).concat(pick.al.map((p) => [p, m.away]));
      const html = `<div class="ls-top"><span style="color:${esc(h.color)}">${icon(h)} <b>${esc(h.name)}</b> <strong data-roll="${esc(m.id + 'h')}">${fmt(m.hs)}</strong></span><span class="ls-wp">${pctText(m.wp)} – ${pctText(100 - m.wp)}<small>${ps.length === 1 ? 'it comes down to one player' : 'it comes down to two players'}</small></span><span style="color:${esc(a.color)}"><strong data-roll="${esc(m.id + 'a')}">${fmt(m.as)}</strong> <b>${esc(a.name)}</b> ${icon(a)}</span></div><div class="ls-ps n${ps.length}">${ps.map(([p, t]) => panel(p, t)).join('')}</div>`;
      const [p0, t0] = ps[0], other = T(L, t0 === m.home ? m.away : m.home);
      const line = pro ? `It's down to ${ps.map(([p]) => p.n).join(' and ')}. ${T(L, t0).name} ${(t0 === m.home ? m.wp : 100 - m.wp) >= 50 ? 'are favored' : 'need a big finish'} against ${other.name}.` : `It all comes down to ${ps.map(([p]) => p.n).join(' and ')}! Nobody blink.`;
      return { key: 'laststand', pinIds: [m.id], rim: [h.color, a.color], title: Lines.segmentTitle('laststand', voice(L)), html, dur: 20000, line };
    },
    // Comeback math: every trailing team with one to three players left, what they need, and how often those
    // players' real games (combined) have produced it.
    cbmath(L) {
      const PG = window.DeskStats && DeskStats.playerGames ? DeskStats.playerGames(L) : null; if (!PG) return null;
      const left = (id) => (L.lineups.get(id) || []).filter((p) => !p.bench && p.g !== 'post' && D.pointsLeft(p) > 0.05);
      const rows = [];
      for (const m of L.matchups) { if (!decides(L, m) || m.wp <= 3 || m.wp >= 97) continue;
        const tr = m.wp < 50 ? m.home : m.away, ld = tr === m.home ? m.away : m.home, tl = left(tr); if (!tl.length || tl.length > 3) continue;
        const need = (ld === m.home ? m.hs : m.as) + left(ld).reduce((t, p) => t + D.pointsLeft(p), 0) - (tr === m.home ? m.hs : m.as);
        if (need <= 0) continue;
        // each remaining player's real games (minus what he has so far, if he's mid-game: "how much more")
        const pools = tl.map((p) => { const g = PG.get(String(p.id)); const pool = g ? g.cur.concat(g.cur, g.past) : []; return { p, pool, now: Number(p.pts) || 0 }; });
        let ok = 0; const N = 4000;
        for (let n = 0; n < N; n++) { let more = 0; for (const x of pools) { const v = x.pool.length >= 4 ? x.pool[Math.floor(Math.random() * x.pool.length)] : Math.max(0, (Number(x.p.proj) || 0) * (0.55 + Math.random() * 0.9)); more += x.p.g === 'in' ? Math.max(0, v - x.now) : v; } if (more >= need) ok++; }
        rows.push({ m, tr, ld, tl, pools, need, pct: ok / N * 100 });
      }
      if (!rows.length) return null;
      rows.sort((a, b) => b.pct - a.pct);
      const pro = voice(L) === 'pro';
      const row = (r) => { const t = T(L, r.tr), l = T(L, r.ld), single = r.pools.length === 1 ? r.pools[0] : null;
        const hist = single && single.pool.length >= 4 ? (() => { const real = (PG.get(String(single.p.id)) || { cur: [], past: [] }); const all = real.cur.concat(real.past); const tgt = single.p.g === 'in' ? single.now + r.need : r.need; return `${all.filter((v) => v >= tgt).length} of ${all.length} of his games reached ${fmt(tgt)}`; })() : '';
        return `<div class="cm-row" style="--c:${esc(t.color)}"><span class="cm-t">${icon(t)}<span><b>${esc(t.name)}</b><em>${r.m.hs === r.m.as ? 'level with' : 'trail'} ${esc(l.name)}</em></span></span>
          <span class="cm-need"><small>need</small><b>${fmt(r.need)}</b><small>more</small></span>
          <span class="cm-from"><small>from</small>${r.tl.map((p) => `<b>${esc(p.n)}</b>${p.g === 'in' ? ` <em>(${fmt(p.pts)} so far)</em>` : ''}`).join(', ')}${hist ? `<em class="cm-h">${hist}</em>` : ''}</span>
          <span class="cm-pct"><b>${Math.round(r.pct)}%</b><small>of their real games get there</small></span></div>`; };
      const html = `<div class="mv-sub">What each trailing team needs from the players it has left, and how often those players' own past games produce it (combined, this season and the last two)</div>${rows.slice(0, 5).map(row).join('')}`;
      const r0 = rows[0], t0 = T(L, r0.tr);
      const line = pro ? `${t0.name} need ${fmt(r0.need)} more from ${r0.tl.map((p) => p.n).join(' and ')}. Their real games get there ${Math.round(r0.pct)}% of the time.` : `${t0.name} need ${fmt(r0.need)} from ${r0.tl.map((p) => p.n).join(' and ')}. Doable? ${Math.round(r0.pct)}% of the time!`;
      return { key: 'cbmath', title: Lines.segmentTitle('cbmath', voice(L)), html, dur: 17000, line };
    },
    // What we're watching: before each NFL window kicks off, three storylines for it.
    watching(L) {
      const W = nextWindow(); if (!W) return null;
      const inW = (p) => W.teams.has(proKey(p.tm));
      const ms = L.matchups.filter((m) => !m.done).map((m) => { const hp = (L.lineups.get(m.home) || []).filter((p) => !p.bench && p.g === 'pre' && inW(p)), ap = (L.lineups.get(m.away) || []).filter((p) => !p.bench && p.g === 'pre' && inW(p));
        const proj = [...hp, ...ap].reduce((t, p) => t + (Number(p.proj) || 0), 0); return { m, hp, ap, proj, p: m.wp }; }).filter((x) => x.hp.length + x.ap.length);
      if (!ms.length) return null;
      const pro = voice(L) === 'pro', cards = [];
      // 1: the game this window decides (most of its projected points still to come, and close)
      const big = ms.slice().sort((a, b) => (b.proj - Math.abs(b.p - 50) * 1.5) - (a.proj - Math.abs(a.p - 50) * 1.5))[0];
      if (big) { const h = T(L, big.m.home), a = T(L, big.m.away); cards.push({ k: pro ? 'THE GAME TO WATCH' : 'MUST-SEE', c: h.color, b: `${esc(h.name)} vs ${esc(a.name)}`, s: `${big.hp.length + big.ap.length === 1 ? 'One starter plays in this window, ' + fmt(big.proj) + ' projected points' : big.hp.length + big.ap.length + ' starters play in this window, ' + fmt(big.proj) + ' projected points between them'} · ${Math.round(Math.max(big.p, 100 - big.p))}% for ${esc(big.p >= 50 ? h.name : a.name)}` }); }
      // 2: the player to watch (the biggest projection in a game still in doubt)
      const pl = ms.filter((x) => Math.abs(x.p - 50) < 35).flatMap((x) => x.hp.map((p) => ({ p, id: x.m.home, x })).concat(x.ap.map((p) => ({ p, id: x.m.away, x })))).sort((a, b) => (Number(b.p.proj) || 0) - (Number(a.p.proj) || 0))[0];
      if (pl) { const t = T(L, pl.id); cards.push({ k: pro ? 'PLAYER TO WATCH' : 'WATCH THIS GUY', c: t.color, b: esc(pl.p.n), s: `${esc(pl.p.pos || '')} · ${esc(pl.p.tm || '')} · projected ${fmt(pl.p.proj)} for ${esc(t.name)}` }); }
      // 3: an upset chance: the underdog with the most of its points still to come in this window
      const dog = ms.filter((x) => Math.abs(x.p - 50) >= 12 && Math.abs(x.p - 50) < 35).map((x) => { const dogHome = x.p < 50, dp = dogHome ? x.hp : x.ap; return { x, id: dogHome ? x.m.home : x.m.away, dp, proj: dp.reduce((t, p) => t + (Number(p.proj) || 0), 0), pct: dogHome ? x.p : 100 - x.p }; }).filter((d) => d.dp.length).sort((a, b) => b.proj - a.proj)[0];
      if (dog) { const t = T(L, dog.id); cards.push({ k: pro ? 'UPSET WATCH' : 'UNDERDOG ALERT', c: t.color, b: esc(t.name), s: `${Math.round(dog.pct)}% to win, with ${dog.dp.map((p) => esc(p.n)).slice(0, 3).join(', ')} still to play in this window` }); }
      if (cards.length < 2) return null;
      const when = DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(W.at));
      const html = `<div class="ww-sub">The ${esc(when)} window · ${W.games.length} NFL game${W.games.length === 1 ? '' : 's'} · ${W.games.map((g) => `${esc(g.away.abbr)} at ${esc(g.home.abbr)}`).slice(0, 6).join(', ')}</div><div class="ww-cards">${cards.map((c, i) => `<div class="ww-c" style="--c:${esc(c.c)};--k:${i}"><small>${c.k}</small><b>${c.b}</b><span>${c.s}</span></div>`).join('')}</div>`;
      const line = pro ? `Here's what we're watching in the ${when} window. Start with ${cards[0].b.replace(/&amp;/g, '&').replace(/&#39;/g, "'")}.` : `${when} games are coming! Here's what we've got our eyes on.`;
      return { key: 'watching', title: Lines.segmentTitle('watching', voice(L), { T: when }), html, dur: 17000, line };
    },
    // Halftime: between the early and late windows, the early window in its biggest moments, and how the
    // games moved through it.
    halftime(L) {
      const H = halftimeNow(); if (!H) return null;
      const items = (rundown.get(L.id) || []).filter((r) => r.ts >= H.from && (r.priority || 0) >= 2 && !/^live\|/.test(r.mk || '')).sort((a, b) => (b.priority || 0) - (a.priority || 0) || b.ts - a.ts).slice(0, 5).sort((a, b) => a.ts - b.ts);
      const moves = L.matchups.filter((m) => m.series.length > 2).map((m) => { const p = atT(m, H.from); return { m, d: m.wp - p.wp, then: p.wp }; }).filter((x) => Math.abs(x.d) >= 8).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 4);
      if (items.length < 2 && !moves.length) return null;
      const clock = (t) => DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(t));
      const mv = (x) => { const h = T(L, x.m.home), a = T(L, x.m.away), up = x.d > 0 ? h : a;
        return `<div class="ht-m"><span style="color:${esc(h.color)}">${esc(h.name)}</span><span class="ht-w">${Math.round(x.then)}% → <b>${pctText(x.m.wp)}</b></span><span style="color:${esc(a.color)}">${esc(a.name)}</span><em style="color:${esc(up.color)}">${esc(up.name)} +${Math.round(Math.abs(x.d))}</em></div>`; };
      const html = `<div class="ht-wrap"><div class="ht-col"><div class="ht-h">${voice(L) === 'pro' ? 'The early window in its biggest moments' : 'What you missed'}</div>${items.map((r) => `<div class="ht-i" style="--c:${esc(r.color || 'var(--accent)')}"><small>${esc(clock(r.ts))}</small><b>${esc(r.head)}</b><span>${esc(r.body)}</span></div>`).join('') || '<div class="ht-i"><span>A quiet window.</span></div>'}</div>
        <div class="ht-col"><div class="ht-h">${voice(L) === 'pro' ? 'How the games moved' : 'Who moved'}</div>${moves.map(mv).join('') || '<div class="ht-i"><span>No big moves yet.</span></div>'}<div class="ht-next">Next up: the ${esc(clock(H.next))} window · ${H.nextGames} game${H.nextGames === 1 ? '' : 's'}</div></div></div>`;
      const line = voice(L) === 'pro' ? `It's halftime on the day. Here's how the early window went, before the ${clock(H.next)} games.` : `Halftime! Grab a snack, here's what happened in the early games.`;
      return { key: 'halftime', title: Lines.segmentTitle('halftime', voice(L)), html, dur: 22000, line };
    },
    // The season in fast-forward: the standings race, week by week, as bars that re-sort as teams pass each other.
    race(L) {
      if (fieldSet(L)) return null; // (the race is run)
      const S = window.DeskStats && DeskStats.season(L); if (!S || S.weeks.length < 3) return null;
      const ids = [...S.teams.keys()].filter((id) => L.teams[id]); if (ids.length < 4) return null;
      const pro = voice(L) === 'pro', RH = 44, G = S.weeks.length;
      const at = (k) => { const ws = S.weeks.slice(0, k); return new Map(ids.map((id) => { const t = S.teams.get(id); let w = 0, l = 0, ti = 0, pf = 0; for (const wk of ws) { const r = t.res.get(wk); if (r === 'W') w++; else if (r === 'L') l++; else if (r === 'T') ti++; pf += t.score.get(wk) || 0; } return [id, { w, l, ti, pf, v: w + ti / 2 }]; })); };
      const rows = ids.map((id) => { const t = T(L, id); return `<div class="lp-row" data-id="${esc(id)}"><span class="lp-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="lp-bar"><i style="background:${esc(t.color)}"></i></span><b class="lp-v">0-0</b></div>`; }).join('');
      const html = `<div class="lp-top"><span class="lp-sub">The standings, week by week · bars are wins, ties broken by points for</span><span class="sy-clock"><b id="rcWeek">Week ${S.weeks[0]}</b></span></div><div class="lp-list" style="height:${ids.length * RH}px">${rows}</div>`;
      const fin = [...at(G).entries()].sort((x, y) => y[1].v - x[1].v || y[1].pf - x[1].pf);
      const line = pro ? `The season in fast-forward. ${T(L, fin[0][0]).name} have the top spot at ${recTxt(fin[0][1])}.` : `Rewind the whole season! Watch ${T(L, fin[0][0]).name} climb to the top.`;
      return { key: 'race', title: Lines.segmentTitle('race', voice(L)), html, dur: G * 1100 + 6000, line,
        after() { const list = document.querySelector('#segBody .lp-list'); if (!list) return; const els = new Map([...list.children].map((el) => [el.dataset.id, el])), mx = Math.max(1, fin[0][1].v) * 1.08;
          const paint = (k) => { const sc = at(k), ord = [...sc.entries()].sort((x, y) => y[1].v - x[1].v || y[1].pf - x[1].pf); ord.forEach(([id, r], n) => { const el = els.get(id); if (!el) return; el.style.transform = `translateY(${n * RH}px)`; el.querySelector('i').style.width = (r.v / mx * 100).toFixed(2) + '%'; el.querySelector('.lp-v').textContent = `${r.w}-${r.l}${r.ti ? '-' + r.ti : ''}`; }); const c = $('rcWeek'); if (c) c.textContent = k ? `Week ${S.weeks[k - 1]}` : 'Week 0'; };
          paint(0); let k = 0; const tick = () => { if (!list.isConnected || k >= G) return; k++; paint(k); setTimeout(tick, 1100); }; setTimeout(tick, 1000); } };
    },
    // ---- season stats and league history (desk-stats.js)
    power(L) {
      const P = window.DeskStats && DeskStats.power(L); if (!P) return null;
      const pro = voice(L) === 'pro', f1 = (x) => Number(x).toFixed(1);
      const take = (x) => { const g = x.w + x.l + x.t, luck = x.w - g * (x.apw / Math.max(1, x.apw + x.apl));
        if (x.streak && x.streak.n >= 3) return x.streak.kind === 'W' ? `Won ${x.streak.n} straight` : x.streak.kind === 'L' ? `Lost ${x.streak.n} straight` : 'Tied up';
        if (x.move >= 2) return `Up ${x.move} after a ${f1(x.lastScore)} week`;
        if (x.move <= -2) return `Down ${-x.move} after a ${f1(x.lastScore)} week`;
        if (x.last3 - x.avg >= 12) return `Heating up: ${f1(x.last3)} the last 3`;
        if (x.last3 - x.avg <= -12) return `Cooling off: ${f1(x.last3)} the last 3`;
        if (luck >= 1.5) return pro ? 'Record is ahead of the scoring' : 'Living a little lucky';
        if (luck <= -1.5) return pro ? 'Better than the record says' : 'Deserves a better record';
        return `${f1(x.avg)} a week`; };
      const spark = (h) => { if (!h || h.length < 2) return ''; const n = P.list.length, W = 96, Hh = 34, X = (i) => 3 + i * (W - 6) / (h.length - 1), Y = (r) => 3 + (r - 1) * (Hh - 6) / Math.max(1, n - 1);
        return `<svg class="pr-spark" viewBox="0 0 ${W} ${Hh}"><polyline points="${h.map((r, i) => `${X(i).toFixed(1)},${Y(r).toFixed(1)}`).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${X(h.length - 1)}" cy="${Y(h[h.length - 1])}" r="3.5" fill="currentColor"/></svg>`; };
      const row = (x) => { const t = T(L, x.id), mv = x.move > 0 ? `<i class="pr-mv up">▲${x.move}</i>` : x.move < 0 ? `<i class="pr-mv dn">▼${-x.move}</i>` : '<i class="pr-mv">–</i>';
        return `<div class="pr-row"><b class="pr-rk">${x.rank}</b>${mv}<span class="pr-t">${icon(t)}<span><b style="color:${esc(t.color)}">${esc(t.name)}</b><em>${x.w}-${x.l}${x.t ? '-' + x.t : ''} · ${esc(take(x))}</em></span></span><span class="pr-h" style="color:${esc(t.color)}">${spark(x.hist)}</span></div>`; };
      const half = Math.ceil(P.list.length / 2);
      const html = `<div class="pr-sub">Through Week ${P.week} · regular-season record, all-play, scoring and the last three weeks · <span class="pr-key">rank, last ${Math.min(6, P.list[0].hist.length)} weeks</span></div><div class="pr-cols"><div>${P.list.slice(0, half).map(row).join('')}</div><div>${P.list.slice(half).map(row).join('')}</div></div>`;
      const top = P.list[0], up = P.list.slice().sort((a, b) => b.move - a.move)[0], dn = P.list.slice().sort((a, b) => a.move - b.move)[0];
      const line = pro ? `${T(L, top.id).name} hold the top spot in our power rankings.${up.move >= 2 ? ` Biggest riser: ${T(L, up.id).name}, up ${up.move}.` : ''}${dn.move <= -2 ? ` ${T(L, dn.id).name} slide ${-dn.move}.` : ''}`
        : `Power rankings! ${T(L, top.id).name} are No. 1.${up.move >= 2 ? ` ${T(L, up.id).name} shot up ${up.move} spots!` : ''}${dn.move <= -2 ? ` ${T(L, dn.id).name}, not so much.` : ''}`;
      return { key: 'power', title: Lines.segmentTitle('power', voice(L)), html, dur: 22000, line };
    },
    swap(L) {
      const X = window.DeskStats && DeskStats.swap(L); if (!X || X.ids.length > 14) return null;
      const pro = voice(L) === 'pro', ids = X.ids.slice().sort((a, b) => X.grid[b][b].w - X.grid[a][a].w);
      const cell = (a, b) => { const g = X.grid[a][b], real = X.grid[a][a], d = g.w - real.w, me = a === b;
        const bg = me ? 'transparent' : d > 0 ? `rgba(22,163,74,${Math.min(0.85, 0.18 + d * 0.16)})` : d < 0 ? `rgba(225,29,46,${Math.min(0.85, 0.18 - d * 0.16)})` : 'var(--panel-2)';
        return `<td class="${me ? 'me' : ''}" style="background:${bg}">${recTxt(g)}</td>`; };
      const head = ids.map((b) => `<th title="${esc(T(L, b).name)}">${icon(T(L, b))}</th>`).join('');
      const rows = ids.map((a) => { const t = T(L, a); return `<tr><th class="sw-rh">${icon(t)}<span style="color:${esc(t.color)}">${esc(t.name)}</span></th>${ids.map((b) => cell(a, b)).join('')}</tr>`; }).join('');
      const html = `<div class="sw-sub">Each row: that team's regular season if it had played the schedule of the team in each column · <b class="sw-me">outlined</b> = real record · <span class="lgd-g">green</span> better, <span class="lgd-r">red</span> worse</div><table class="sw"><thead><tr><th class="sw-rh"></th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
      const B = X.best, W2 = X.worst, n = (id) => T(L, id).name;
      const line = pro ? `With ${possOf(n(B.b))} schedule, ${n(B.a)} would be ${recTxt(B.rec)} instead of ${recTxt(B.real)}. ${n(X.hardest.id)} have had the toughest slate of all.`
        : `${n(B.a)} would be ${recTxt(B.rec)} with ${possOf(n(B.b))} schedule! And ${n(W2.a)} would drop to ${recTxt(W2.rec)} with ${possOf(n(W2.b))}. Schedules matter!`;
      return { key: 'swap', title: Lines.segmentTitle('swap', voice(L)), html, dur: 22000, line };
    },
    form(L) {
      const F = window.DeskStats && DeskStats.form(L); if (!F) return null;
      const pro = voice(L) === 'pro', f1 = (x) => Number(x).toFixed(1);
      const all = F.hot.concat(F.cold).flatMap((x) => x.line.map((p) => p.s)), hi = Math.max(...all), lo = Math.min(...all, F.lgAvg) * 0.85;
      const chart = (x) => { const W = 360, H = 86, n = x.line.length, bw = Math.max(6, (W - 4) / n - 4), Y = (v) => H - 4 - (v - lo) / (hi - lo) * (H - 10);
        return `<svg class="fm-chart" viewBox="0 0 ${W} ${H}">${x.line.map((p, i) => { const xx = 2 + i * (W - 4) / n, y = Y(p.s); return `<rect x="${xx.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - 4 - y).toFixed(1)}" rx="2" fill="${p.r === 'W' ? 'var(--good)' : p.r === 'L' ? 'var(--hot)' : 'var(--muted)'}" opacity="${i >= n - 3 ? 1 : 0.45}"/>`; }).join('')}
          <line x1="0" x2="${W}" y1="${Y(x.avg).toFixed(1)}" y2="${Y(x.avg).toFixed(1)}" stroke="currentColor" stroke-width="2" stroke-dasharray="6 5" opacity=".7"/></svg>`; };
      const card = (x, hot) => { const t = T(L, x.id), st = x.streak && x.streak.n >= 2 ? `<i class="fm-st ${x.streak.kind}">${x.streak.kind}${x.streak.n}</i>` : '';
        return `<div class="fm-card" style="--c:${esc(t.color)}"><div class="fm-top">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b>${st}<span class="fm-d ${hot ? 'up' : 'dn'}">${x.delta >= 0 ? '+' : ''}${f1(x.delta)}</span></div><div class="fm-k">last 3: <b>${f1(x.last3)}</b> · season: ${f1(x.avg)}</div>${chart(x)}</div>`; };
      const html = `<div class="fm-cols"><div><h4>${pro ? 'Heating up' : 'On fire ▲'}</h4>${F.hot.map((x) => card(x, true)).join('')}</div><div><h4>${pro ? 'Cooling off' : 'Ice cold ▼'}</h4>${F.cold.map((x) => card(x, false)).join('')}</div></div><div class="fm-key">Weekly scores (last three solid) · dashed: season average</div>`;
      const h = F.hot[0], c = F.cold[0];
      const line = pro ? `${T(L, h.id).name} are the hottest team going: ${f1(h.last3)} a week over the last three, ${f1(h.delta)} above their season pace. ${T(L, c.id).name} have cooled the most.`
        : `${T(L, h.id).name} are cooking: ${f1(h.last3)} a week lately! ${T(L, c.id).name}... somebody check on them.`;
      return { key: 'form', title: Lines.segmentTitle('form', voice(L)), html, dur: 19000, line };
    },
    mvps(L) {
      const AT = window.DeskStats && DeskStats.allTime(L), all = !!AT && Math.random() < 0.5;
      const M2 = all ? AT : window.DeskStats && DeskStats.mvps(L); if (!M2) return null;
      const pro = voice(L) === 'pro', f1 = (x) => Number(x).toFixed(1), max = Math.max(...M2.list.map((x) => x.share));
      const rows = M2.list.map((x) => { const t = T(L, x.id), p = x.mvp;
        return `<div class="mvp-row"><span class="mv-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="mv-p">${headshot(p.id, p.tm, 'hs-sm')}<b>${esc(p.n)}</b><em>${esc(p.pos || '')} · ${esc(p.tm || '')}</em></span><span class="mv-bar"><i style="width:${(x.share / max * 100).toFixed(1)}%;background:${esc(t.color)}"></i></span><b class="mv-pct">${Math.round(x.share * 100)}%</b><span class="mv-pts">${f1(p.pts)}</span></div>`; }).join('');
      const wk = all ? `All-time, ${AT.years[0]}–${AT.years[AT.years.length - 1]}` : M2.weeks.length > 1 ? `Weeks ${M2.weeks[0]}–${M2.weeks[M2.weeks.length - 1]}` : `Week ${M2.weeks[0]}`;
      const html = `<div class="mv-sub">Each team's top scorer ${all ? 'ever' : ''} in its starting lineup and his share of the team's points · ${wk}</div><div class="mvp-head"><span>Team</span><span>MVP</span><span>Share of team points</span><span></span><span>Pts</span></div>${rows}`;
      const top = M2.list[0];
      if (all) { const b = M2.list.slice().sort((a, c) => c.mvp.pts - a.mvp.pts)[0];
        return { key: 'mvps', title: pro ? 'All-time team MVPs' : 'Franchise legends', html, dur: 18000, line: pro ? `${b.mvp.n} has scored ${Math.round(b.mvp.pts)} points for ${T(L, b.id).name} since ${AT.years[0]}, more than any other player for any team.` : `${b.mvp.n} is a ${T(L, b.id).name} legend: ${Math.round(b.mvp.pts)} points since ${AT.years[0]}!` }; }
      const line = pro ? `${top.mvp.n} accounts for ${Math.round(top.share * 100)}% of ${T(L, top.id).name}'s points. No team leans on one player more.` : `${T(L, top.id).name} are basically the ${top.mvp.n} show: ${Math.round(top.share * 100)}% of their points!`;
      return { key: 'mvps', title: Lines.segmentTitle('mvps', voice(L)), html, dur: 18000, line };
    },
    positions(L) {
      const P = window.DeskStats && DeskStats.positions(L); if (!P) return null;
      const pro = voice(L) === 'pro', f1 = (x) => Number(x).toFixed(1), PC = { QB: '#e4572e', RB: '#2a9d8f', WR: '#3a86ff', TE: '#f4a261', K: '#8d99ae', 'D/ST': '#6d597a' };
      const max = Math.max(...P.list.map((x) => x.total));
      const bars = P.list.map((x) => { const t = T(L, x.id); return `<div class="ps-row"><span class="ps-t">${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="ps-bar">${P.POS.map((k) => (x.pos[k] > 0 ? `<i style="width:${(x.pos[k] / max * 100).toFixed(2)}%;background:${PC[k]}" title="${k} ${f1(x.pos[k])}"></i>` : '')).join('')}</span><b>${Math.round(x.total)}</b></div>`; }).join('');
      const legend = P.POS.map((k) => `<span><i style="background:${PC[k]}"></i>${k}</span>`).join('');
      const lead = P.leaders.map((x) => { const t = T(L, x.id); return `<div class="ps-ld"><i style="background:${PC[x.pos]};color:${x.pos === 'TE' || x.pos === 'K' ? '#111' : '#fff'}">${x.pos}</i>${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b><span>${f1(x.pts)}</span></div>`; }).join('');
      const wk = P.weeks.length > 1 ? `Weeks ${P.weeks[0]}–${P.weeks[P.weeks.length - 1]}` : `Week ${P.weeks[0]}`;
      const html = `<div class="ps-sub">Starting-lineup points by position · ${wk}</div><div class="ps-grid"><div><div class="ps-legend">${legend}</div>${bars}</div><div><h4>${pro ? 'Best at each spot' : 'Who owns each spot'}</h4>${lead}</div></div>`;
      const q = P.leaders[0], r = P.leaders[1];
      const line = pro ? `${T(L, q.id).name} get the most from the quarterback spot, ${T(L, r.id).name} the most from their running backs.` : `Best QB room: ${T(L, q.id).name}. Best running backs: ${T(L, r.id).name}.`;
      return { key: 'positions', title: Lines.segmentTitle('positions', voice(L)), html, dur: 18000, line };
    },
    history(L) {
      const H = window.DeskStats && DeskStats.thisWeek(L); if (!H) return null;
      const pro = voice(L) === 'pro', n = (k, y) => DeskStats.nameOf(L, k, y), f1 = (x) => Number(x).toFixed(1);
      const tn = (k, y, big) => { const t = anyTeam(L, k, y); return big ? `<b style="color:${esc(t.color)}">${icon(t)} ${esc(t.name)}</b>` : `<span style="color:${esc(t.color)}">${esc(t.name)}</span>`; }; // (former teams in their saved colors too)
      const card = (y) => `<div class="hi-card"><div class="hi-yr">${y.year}<small>Week ${H.week}</small></div>
        ${y.high ? `<div class="hi-it"><small>${y.two ? 'Top two-week total' : 'Top score'}</small>${tn(y.high.k, y.year, true)}<span>${f1(y.high.s)}</span></div>` : ''}
        ${y.blow ? `<div class="hi-it"><small>Biggest blowout</small>${tn(y.blow.k, y.year, true)}<span>by ${f1(y.blow.s - y.blow.os)} over ${tn(y.blow.o, y.year)}</span></div>` : ''}
        ${y.close ? `<div class="hi-it"><small>Closest game</small>${tn(y.close.k, y.year, true)}<span>${f1(y.close.s)}–${f1(y.close.os)} over ${tn(y.close.o, y.year)}</span></div>` : ''}
        ${y.low ? `<div class="hi-it"><small>${y.two ? 'Lowest two-week total' : pro ? 'Lowest score' : 'Rough day'}</small>${tn(y.low.k, y.year, true)}<span>${f1(y.low.s)}</span></div>` : ''}
        ${y.champ ? `<div class="hi-ch">★ Went on to win it all: ${tn(y.champ, y.year, true)}</div>` : ''}</div>`;
      const html = `<div class="hi-grid" style="--n:${H.years.length}">${H.years.map(card).join('')}</div>`;
      const y0 = H.years[0];
      const line = pro ? `Week ${H.week}, ${y0.year}: ${n(y0.high.k, y0.year)} put up ${f1(y0.high.s)}, the best ${y0.two ? 'two-week total' : 'score of the week'}${y0.champ ? `, and ${n(y0.champ, y0.year)} went on to win the title` : ''}.`
        : `Flashback! Week ${H.week} of ${y0.year}: ${n(y0.high.k, y0.year)} dropped ${f1(y0.high.s)}${y0.two ? ' over two weeks' : ''}${y0.champ ? `, and ${n(y0.champ, y0.year)} ended up champs` : ''}.`;
      return { key: 'history', title: Lines.segmentTitle('history', voice(L), { W: H.week }), html, dur: 18000, line };
    },
    hall(L) {
      const H = window.DeskStats && DeskStats.hall(L); if (!H) return null;
      const pro = voice(L) === 'pro', n = (k) => DeskStats.nameOf(L, k);
      const medal = ['●', '●', '●']; // (gold, silver, bronze by color: shapes, not emoji)
      const yr = (y) => `<div class="ha-yr"><b>${y.year}</b>${y.podium.map((k, i) => { const t = anyTeam(L, k, y.year); return `<div class="ha-p p${i + 1}"><i>${medal[i]}</i>${icon(t)}<span style="color:${esc(t.color)}">${esc(t.name)}</span>${i === 0 && H.titles.get(k) > 1 ? `<em>${H.titles.get(k)}× champ</em>` : ''}</div>`; }).join('')}</div>`;
      const maxPl = Math.max(...H.years.map((y) => y.places.length));
      const fin = H.finishes.slice(0, 12).map((x) => { const t = T(L, x.id); return `<div class="ha-f"><span>${icon(t)}<b style="color:${esc(t.color)}">${esc(t.name)}</b></span><span class="ha-dots">${x.f.map((f) => `<i class="${f.place === 1 ? 'g' : f.place <= 3 ? 's' : ''}" style="left:${((f.place - 1) / Math.max(1, maxPl - 1) * 100).toFixed(1)}%" title="${f.year}: ${f.place}">${f.place}</i>`).join('')}</span><b>${x.avg.toFixed(1)}</b></div>`; }).join('');
      const html = `<div class="ha-grid"><div><h4>${pro ? 'Champions' : 'The winners'}</h4>${H.years.slice().reverse().map(yr).join('')}${H.never.length ? `<div class="ha-never"><small>${pro ? 'Still chasing a first title' : 'Never won it (yet)'}</small>${H.never.filter((id) => L.teams[id]).map((id) => esc(T(L, id).name)).join(' · ')}</div>` : ''}</div>
        <div><h4>${pro ? 'Finishes' : 'Where everyone ended up'} <small>1st ← → last · average</small></h4>${fin}</div></div>`;
      const last = H.years[H.years.length - 1];
      const line = pro ? `${n(last.podium[0])} are the defending ${L.name} champions. ${H.never.filter((id) => L.teams[id]).length} current teams are still chasing their first title.` : `Reigning champs: ${n(last.podium[0])}! Everybody else wants that trophy.`;
      return { key: 'hall', title: Lines.segmentTitle('hall', voice(L)), html, dur: 18000, line };
    },
    dyk(L) {
      const all = window.DeskStats ? DeskStats.facts(L) : []; if (all.length < 3) return null;
      const fresh = all.filter((f) => !dykSeen.has(f.text)), pool = fresh.length >= 3 ? fresh : (dykSeen.clear(), all);
      const pick = []; const bag = pool.slice(); while (pick.length < 3 && bag.length) pick.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);
      const col = (f) => { const id = (f.ids || [])[0]; return id ? anyTeam(L, id, f.year).color : 'var(--accent)'; };
      const ico = (f) => { const id = (f.ids || [])[0]; return id ? icon(anyTeam(L, id, f.year)) : ''; };
      const [a, b, c] = pick;
      const html = `<div class="dk-main" style="--c:${esc(col(a))}"><div class="dk-big">${esc(a.big)}</div><div class="dk-txt">${ico(a)}<span>${esc(a.text)}</span></div></div>
        <div class="dk-more">${[b, c].filter(Boolean).map((f) => `<div class="dk-s" style="--c:${esc(col(f))}"><b>${esc(f.big)}</b><span>${esc(f.text)}</span></div>`).join('')}</div>`;
      return { key: 'dyk', title: Lines.segmentTitle('dyk', voice(L)), html, dur: 15000, line: (voice(L) === 'pro' ? 'Did you know? ' : 'Fun fact! ') + a.text, after() { pick.forEach((f) => dykSeen.add(f.text)); } }; // (marked seen once on air: planFor also builds segments just to test them)
    },
    leaders(L) {
      const st = leadersFor(L); if (!st) return null;
      const card = (k, id, big, sub) => { if (!id) return ''; const t = T(L, id); return `<div class="ld" style="--c:${esc(t.color)}"><small>${esc(k)}</small><div class="pb-row">${icon(t)}<b>${esc(t.name)}</b></div><div class="ld-big">${esc(big)}</div><span>${esc(sub)}</span></div>`; };
      const pro = voice(L) === 'pro';
      const html = `<div class="ld-grid">
        ${card(pro ? 'Luckiest team' : 'Horseshoe award', st.lucky.id, '+' + st.lucky.luck.toFixed(1) + ' W', `${recTxt(st.lucky)} record, ${st.lucky.apw}-${st.lucky.apl} all-play`)}
        ${card(pro ? 'Unluckiest team' : 'Snakebit', st.unlucky.id, st.unlucky.luck.toFixed(1) + ' W', `${recTxt(st.unlucky)} record, ${st.unlucky.apw}-${st.unlucky.apl} all-play`)}
        ${card(pro ? 'Best all-play record' : 'Would beat everybody', st.allPlay.id, `${st.allPlay.apw}-${st.allPlay.apl}`, 'vs every team, every week')}
        ${card(pro ? 'Most points against' : 'Everyone shows up vs them', st.pa.id, Math.round(st.pa.pa) + ' PA', 'toughest schedule so far')}
        ${card(pro ? 'Most consistent' : 'Steady Eddie', st.steady.id, '±' + st.steady.sd.toFixed(1), `averaging ${st.steady.avg.toFixed(1)}`)}
        ${card(pro ? 'Boom or bust' : 'Rollercoaster', st.boom.id, '±' + st.boom.sd.toFixed(1), `from ${st.boom.min.toFixed(1)} to ${st.boom.max.toFixed(1)}`)}
      </div>`;
      const line = pro ? `${T(L, st.lucky.id).name} have won ${st.lucky.luck.toFixed(1)} more games than their scoring suggests. ${T(L, st.unlucky.id).name}: the unluckiest team in ${L.name}.` : `${T(L, st.lucky.id).name} are the luckiest team around. ${T(L, st.unlucky.id).name}? Not so much.`;
      return { key: 'leaders', title: Lines.segmentTitle('leaders', voice(L)), html, dur: 17000, line };
    },
    need(L, keep) {
      if (playedShare(L) < NEED_SHARE) return null; // too early in the week: nearly everyone still to play
      const open = L.matchups.filter((m) => decides(L, m) && m.wp > 4 && m.wp < 96);
      // refreshing in place keeps the same matchups on screen, so the numbers move instead of the subject changing
      const kept = keep ? keep.map((id) => open.find((m) => m.id === id)).filter(Boolean) : [];
      const live = kept.length ? kept : open.sort((a, b) => ((50 - Math.abs(b.wp - 50)) + owed(b) * 0.5) - ((50 - Math.abs(a.wp - 50)) + owed(a) * 0.5)).slice(0, 2);
      if (!live.length) return null; if (!kept.length) for (const m of live) lastShown.set(m.id, Date.now());
      const block = (m) => {
        const trailHome = m.wp < 50, tr = trailHome ? m.home : m.away, ld = trailHome ? m.away : m.home;
        const tT = T(L, tr), lT = T(L, ld);
        const trS = trailHome ? m.hs : m.as, trX = trailHome ? m.hx : m.ax, ldX = trailHome ? m.ax : m.hx, ldS = trailHome ? m.as : m.hs;
        // live: each side's points still to come, from its starters and how much of their NFL games is left (the game
        // clock), so both numbers move with every score and every minute played; the stored projections if no lineups
        const leftOf = (id) => { const ps = L.lineups.get(id); return ps ? ps.filter((p) => !p.bench).reduce((t, p) => t + D.pointsLeft(p), 0) : null; };
        const ldLeft = leftOf(ld), trLeft = leftOf(tr);
        const need = Math.max(0, (ldLeft != null ? ldS + ldLeft : ldX) - trS), have = trLeft != null ? trLeft : Math.max(0, trX - trS), pct = Math.round(Math.min(m.wp, 100 - m.wp));
        const ps = (L.lineups.get(tr) || []).filter((p) => !p.bench && (p.g === 'pre' || p.g === 'in')).map((p) => ({ ...p, left: D.pointsLeft(p) })).sort((a, b) => b.left - a.left).slice(0, 4);
        return { tr, tT, lT, need, have, pct, ldS, trS, html: `<div class="need">
          <div class="need-head"><span style="color:${esc(tT.color)}">${icon(tT)} ${esc(tT.name)}</span><span class="need-pct">${pct}%</span></div>
          ${have < 0.05 ? `<div class="need-nums"><div><b data-roll="nd${esc(m.id)}">${fmt(Math.max(0, ldS - trS))}</b><small>behind, nobody left to play</small></div><div><b data-roll="lf${esc(m.id)}">${fmt(Math.max(0, need - Math.max(0, ldS - trS)))}</b><small>still to come for ${esc(lT.name)}: they win unless that goes negative</small></div></div>`
          : `<div class="need-nums"><div><b data-roll="nd${esc(m.id)}">${fmt(need)}</b><small>points needed to ${ldS - trS < 0.005 ? 'beat' : 'catch'} ${esc(lT.name)}</small></div><div><b data-roll="hv${esc(m.id)}">${fmt(have)}</b><small>projected from who\u2019s left</small></div></div>
          <div class="wpbar" style="height:12px"><i style="width:${Math.min(100, have / Math.max(need, 0.1) * 100)}%;background:${esc(tT.color)}"></i></div>`}
          ${ps.length ? `<div class="need-left">${ps.map((p) => `<div class="pl"><span>${headshot(p.id, p.tm, 'hs-sm')}${p.g === 'in' ? '<span class="live">LIVE</span>' : ''}${esc(p.n)}<em>${esc(p.pos)} \u00b7 ${esc(p.tm || '')}</em></span><b>~<span data-roll="pl${esc(String(p.id))}">${fmt(p.left)}</span></b></div>`).join('')}</div>` : ''}
        </div>` };
      };
      const bs = live.map(block);
      const b = bs[0];
      const pro0 = voice(L) === 'pro', done0 = b.have < 0.5, gap0 = Math.max(0, b.ldS - b.trS);
      const line = done0
        ? (pro0 ? `${b.tT.name} have nobody left to play, ${fmt(gap0)} points behind. Their only hope is ${b.lT.name}'s remaining players coming up short.`
                : `${b.tT.name} are out of players and down ${fmt(gap0)}. Now they just have to root against ${b.lT.name}!`)
        : pro0
        ? `${b.tT.name} need ${fmt(b.need)} more points to catch ${b.lT.name}. The projections say ${fmt(b.have)} \u2014 ${b.have >= b.need ? 'it\u2019s doable' : 'they\u2019ll need someone to outplay their projection'}.`
        : `${b.tT.name} need ${fmt(b.need)} points. They\u2019re projected for ${fmt(b.have)}. ${b.have >= b.need ? 'Ooh, it could happen!' : 'Somebody\u2019s gotta show up big!'}`;
      return { key: 'need', needIds: live.map((m) => m.id), title: Lines.segmentTitle('need', voice(L)), html: `<div class="need-grid">${bs.map((x) => x.html).join('')}</div>`, dur: 17000, line };
    },
    records(L) {
      const book = window.DeskRecords && DeskRecords.book(L);
      if (!book || !book.records.length) return null;
      const html = `<table class="st rec"><thead><tr><th>Record</th><th class="num">Mark</th><th>Holder</th><th>When</th></tr></thead><tbody>${book.records.map((r) => {
        const t = L.teams[r.team]; const col = t ? teamColorIn(L, r.team) : 'var(--fg)';
        return `<tr><td><b>${esc(r.label)}</b></td><td class="num"><b>${esc(r.text)}</b></td><td><span style="color:${esc(col)};font-weight:800">${esc(r.who)}</span><br><small style="color:var(--muted)">${esc(r.note)}</small></td><td><small>${esc(r.when)}</small></td></tr>`;
      }).join('')}</tbody></table><div class="rec-foot">${book.games.length} games on record since ${book.games[0].year}</div>`;
      const r = book.records[Math.floor(Math.random() * book.records.length)];
      const line = voice(L) === 'pro' ? `From the ${L.name} record book: ${r.label.toLowerCase()}, ${r.text}, ${r.who}, ${r.when}.` : `Fun fact! ${r.label}: ${r.who}, ${r.text}. That was ${r.when}.`;
      return { key: 'records', title: Lines.segmentTitle('records', voice(L)), html, dur: 16000, line };
    },
    recap(L) {
      if (!window.RecapVideo || !L.recapWeek || (L.recapWeek.week < L.week && L.matchups.some((m) => halfway(L, m)))) return null;
      return { key: 'recap', title: Lines.segmentTitle('recap', voice(L)), html: `<div class="recap-wait" id="recapWait"><b>Week ${L.recapWeek.week}</b><span>in review</span></div>`,
        dur: 1000 * 110, line: voice(L) === 'pro' ? `Let\u2019s look back at week ${L.recapWeek.week} in ${L.name}.` : `Previously, on the ${L.name}\u2026 week ${L.recapWeek.week}!`,
        after() { playRecap(L); } };
    },
    // ---- the lead story (desk-story.js picks it), told in a few full screens: the headline, the field if one of its
    // players has the ball, the swing, who did it (or who's left), and what it means next
    lead(L, keep) { return storyCard(L, keep || storyFor(L, 0, true), 'lead'); },
    second(L, keep) { const st = keep || storyFor(L, 1); return st && st.score >= 8 ? storyCard(L, st, 'second') : null; },
    third(L, keep) { const st = keep || storyFor(L, 2); return st && st.score >= 12 ? storyCard(L, st, 'third') : null; },
    leadwp(L, keep) {
      const st = keep || storyFor(L, 0); if (!st || st.state === 'ahead' || st.m.series.length < 8) return null;
      const m = st.m, h = T(L, m.home), a = T(L, m.away), s = m.series, w = T(L, st.side);
      const play = (j) => { const id = j.d >= 0 ? m.home : m.away; const e = (L.events || []).filter((x) => x.team_id === id && TD_KIND[x.kind] && Math.abs(Date.parse(x.ts) - j.t) < 8 * 60000).sort((x, y) => Math.abs(Date.parse(x.ts) - j.t) - Math.abs(Date.parse(y.ts) - j.t))[0]; return e ? `${e.player_name} ${TD_KIND[e.kind]}` : `${fmt(s[j.i].hs)}–${fmt(s[j.i].as)}`; };
      const keys = DeskStory.moments(m, 3), chip = (j, k) => { const t = T(L, j.d >= 0 ? m.home : m.away); return `<div class="lede-chip" data-k="${k}" style="--c:${esc(t.color)}"><b>+${Math.round(Math.abs(j.d))}%</b><span><em>${esc(play(j))}</em><small>${esc(t.name)} · ${esc(etClock(j.t))}</small></span></div>`; };
      const html = `<div class="lede lede-swing"><div class="lede-row"><span class="lede-tm" style="--c:${esc(h.color)}">${icon(h)}<b>${esc(h.name)}</b></span><span class="lede-mid"><b id="stScore">${fmt(m.hs)} – ${fmt(m.as)}</b><em id="stClock">${esc(etClock(s[s.length - 1].t))}</em></span><span class="lede-tm r" style="--c:${esc(a.color)}"><b>${esc(a.name)}</b>${icon(a)}</span></div>
        <canvas class="lede-cv" id="stCv"></canvas><div class="lede-chips">${keys.map(chip).join('')}</div></div>`;
      const line = st.state === 'done' && !st.half ? `How ${w.name} got there${st.low && st.low.v < 45 ? `, from ${pctText(st.low.v)}` : ''}.` : `${h.name} vs ${a.name} so far: ${pctText(m.wp)} to ${pctText(100 - m.wp)}.`;
      return { key: 'leadwp', matchup: m, rim: [h.color, a.color], title: st.state === 'done' && !st.half ? 'How it happened' : 'How it’s going', html, dur: 17000, line, story: st,
        after(first) { const cv = $('stCv'); if (!cv) return; const W = cv.clientWidth, H = cv.clientHeight; cv.width = W * 2; cv.height = H * 2; const x = cv.getContext('2d'); x.scale(2, 2);
          // (hours with nothing on squeeze to nothing: the line moves by what happened, not by the clock)
          const vals = s.map((p) => p.wp), n = vals.length - 1, L0 = Math.round(16 * 2.6), mark = st.state === 'done' && st.low && st.low.v < 45 ? st.low : null;
          const draw = (u) => { const i = Math.min(n, Math.floor(u * n)), p = s[i]; x.clearRect(0, 0, W, H); WPChart.draw(x, { x: 0, y: 0, w: W, h: H }, vals, h.color, a.color, { dark: isDark(), lineWidth: 5, font: 16, progress: u });
            if (mark && i >= mark.i) { const px = L0 + (mark.i / n) * (W - 10 - L0), py = 8 + (1 - vals[mark.i] / 100) * (H - 16), t = `Lowest: ${pctText(mark.v)}`; x.beginPath(); x.arc(px, py, 9, 0, 7); x.fillStyle = isDark() ? '#fff' : '#111'; x.fill(); x.lineWidth = 4; x.strokeStyle = w.color; x.stroke();
              x.font = '800 22px Inter, system-ui, sans-serif'; const tw = x.measureText(t).width, rt = px + 20 + tw > W; x.textAlign = rt ? 'right' : 'left'; x.textBaseline = 'middle'; x.fillText(t, px + (rt ? -20 : 20), Math.max(20, Math.min(H - 20, py + (py < H / 2 ? 24 : -24)))); }
            const ck = $('stClock'), sc = $('stScore'); if (ck) ck.textContent = u >= 1 && st.state === 'live' ? 'Now' : etClock(p.t); if (sc) sc.textContent = u >= 1 ? `${fmt(m.hs)} – ${fmt(m.as)}` : `${fmt(p.hs)} – ${fmt(p.as)}`;
            keys.forEach((j, k) => { if (i >= j.i) { const el = document.querySelector(`.lede-chip[data-k="${k}"]`); if (el) el.classList.add('in'); } }); };
          if (!first) return draw(1); draw(0); setTimeout(() => animate(cv, 8500, (u) => draw(ease(u))), 500); } };
    },
    leadwho(L, keep) {
      const st = keep || storyFor(L, 0); if (!st || st.state === 'ahead' || st.half) return null; const m = st.m, live = st.state === 'live', side = (id) => (L.lineups.get(id) || []).filter((p) => !p.bench);
      let groups, title, line;
      if (live) { const left = (id) => side(id).filter((p) => p.g !== 'post' && D.pointsLeft(p) > 0.05).sort((x, y) => D.pointsLeft(y) - D.pointsLeft(x)).slice(0, 3), H = left(m.home), A = left(m.away); if (!H.length && !A.length) return null;
        const when = (p) => { const g = D.nfl.games.find((x) => proKey(x.home.abbr) === proKey(p.tm) || proKey(x.away.abbr) === proKey(p.tm)); return p.g === 'in' ? (g && g.detail ? g.detail : 'Playing now') : g && g.date ? etClock(g.date) : 'Yet to play'; };
        groups = [[m.home, H], [m.away, A]].map(([id, ps]) => ({ id, head: ps.length ? `${side(id).filter((p) => p.g !== 'post' && D.pointsLeft(p) > 0.05).length} left` : 'All done', ps: ps.map((p) => ({ p, big: p.g === 'pre' ? fmt(p.proj) : fmt(p.pts), small: p.g === 'pre' ? 'projected' : 'so far', note: when(p), on: p.g === 'in' })) }));
        title = 'Who’s left'; line = `${T(L, m.home).name} ${H.length ? `still have ${listTxt(H.map((p) => p.n))}` : 'are done'}. ${T(L, m.away).name} ${A.length ? `have ${listTxt(A.map((p) => p.n))}` : 'are done'}.`;
      } else { if (st.kind === 'tie') return null; const over = (p) => (Number(p.pts) || 0) - (Number(p.proj) || 0), up = side(st.side).sort((x, y) => over(y) - over(x)).slice(0, 3), dn = side(st.loser).sort((x, y) => over(x) - over(y)).slice(0, 3); if (up.length < 3 || dn.length < 3) return null;
        const row = (p) => ({ p, big: fmt(p.pts), small: 'points', note: `${over(p) >= 0 ? '+' : '−'}${fmt(Math.abs(over(p)))} vs projection` });
        groups = [{ id: st.side, head: 'Came through', ps: up.map(row) }, { id: st.loser, head: 'Came up short', ps: dn.map(row) }];
        title = 'The difference'; line = `${up[0].n} gave ${T(L, st.side).name} ${fmt(up[0].pts)}, against a projection of ${fmt(up[0].proj)}.`; }
      const html = `<div class="lede lede-who">${groups.map((g) => { const t = T(L, g.id); return `<div class="lede-col" style="--c:${esc(t.color)}"><div class="lede-ch">${icon(t)}<b>${esc(t.name)}</b><em>${esc(g.head)}</em></div>${g.ps.map((x, i) => `<div class="lede-pl${x.on ? ' on' : ''}" style="--k:${i}">${headshot(x.p.id, x.p.tm, 'lede-hs')}<span><b>${esc(x.p.n)}</b><em>${esc(x.p.pos || '')} · ${esc(x.p.tm || '')} · ${esc(x.note)}</em></span><strong><i>${x.big}</i><small>${x.small}</small></strong></div>`).join('') || '<div class="lede-none">Nobody left to play</div>'}</div>`; }).join('')}</div>`;
      return { key: 'leadwho', matchup: m, rim: groups.map((g) => T(L, g.id).color), title, html, dur: 13000, line, story: st };
    },
    // The house: nothing but the stadium, the two names, and the stands split at their chance to win
    // ---- the stadium itself, with something standing on the field (desk-ar.js). A turn each: a screen for each team; the win
    // chance over the whole field, while there's one; the table as columns; the week's best three players
    house(L, keep, as) {
      if (!setOn()) return null; let m = keep || houseGame(L); if (!m) { /* (every game a rout, and over: the table, in the best one's stadium) */ m = bowlOn() ? null : L.matchups.find((x) => isPlayoffM(L, x)) || L.matchups[0]; if (as === undefined) { as = m && stands.race(L, m) ? 'race' : ''; if (!as) return null; } } if (!m) return null; if (m.bowl && m.bowl.show) return bowlHouse(L, m, keep); const on = as !== undefined ? as : standNext(L, m), set = on ? stands[on](L, m) : null; const h = T(L, m.home), a = T(L, m.away), beg = m.done || begun(L, m), up = m.wp >= 50 ? h : a, p = Math.max(m.wp, 100 - m.wp);
      const side = (t, sc, wp, cls) => `<div class="hse-t ${cls}" style="--c:${esc(t.color)}">${icon(t)}<div><b>${esc(t.name)}</b><em>${m.done ? (wp > 50 ? 'Winner' : 'Final') : `${pctText(wp)} to win`}</em></div>${beg ? `<strong data-roll="hs${m.id}${cls}">${fmt(sc)}</strong>` : `<strong>${pctText(wp)}</strong>`}</div>`;
      const html = `<div class="hse">${set ? `<div class="hse-top"><b>${esc(set.head)}</b><small>${esc(set.sub)}</small></div>` : ''}<div class="hse-row">${side(h, m.hs, m.wp, 'l')}${side(a, m.as, 100 - m.wp, 'r')}</div><div class="lede-bar hse-bar"><i style="width:${m.wp}%;background:${esc(h.color)}"></i><i style="width:${100 - m.wp}%;background:${esc(a.color)}"></i></div></div>`;
      return { key: 'house', matchup: m, on: set ? on : '', put: set && set.put, rim: null, title: 'In the house', html, dur: set ? 14500 : 13000, line: set ? set.line : m.done && Math.abs(m.hs - m.as) < 0.005 && Math.abs(m.wp - 50) < 20 ? `It finished level, ${fmt(m.hs)} each.` : m.done ? `${T(L, m.hs >= m.as ? m.home : m.away).name} take it, ${fmt(Math.max(m.hs, m.as))}–${fmt(Math.min(m.hs, m.as))}.` : p < 52 ? 'The house is split right down the middle.' : `${up.name} have ${pctText(p)} of the house. That’s their chance to win.`, after(first) { if (!first) return; houseSeen.set(L.id + m.id, Date.now()); const k = standTurn.get(L.id) || 0, n = STANDS.length; for (let i = 0; i < n; i++) if (STANDS[(k + i) % n] === (set ? on : '')) { standTurn.set(L.id, (k + i + 1) % n); break; } } };
    },
    leadnext(L, keep) {
      const st = keep || storyFor(L, 0), br = bracketOf(L); if (!st || !st.po || !br || !br.curRound) return null; const ri = br.curRound.index, nr = br.rounds[ri + 1]; if (!nr) return null;
      const m = st.m, done = st.state === 'done', ids = done ? [st.side] : [m.home, m.away];
      // the next round's game this one feeds: from the bracket, by its place in this round
      const gi = br.curRound.games.findIndex((g) => ids.every((id) => String(g.a) === String(id) || String(g.b) === String(id))); if (gi < 0) return null;
      const ng = nr.games[gi >> 1], me = done ? st.side : null, opp = ng ? (gi % 2 ? ng.a : ng.b) : null, feed = br.curRound.games[gi ^ 1];
      const wk = nr.weeks.length > 1 ? `Weeks ${nr.weeks.join(' and ')}` : `Week ${nr.weeks[0]}`, row = (id) => (L.standings || []).find((x) => String(x.id) === String(id)), avg = (id) => { const x = row(id); return x && x.games && x.games.length ? x.games.reduce((t, v) => t + v, 0) / x.games.length : null; };
      const card = (id, note) => { const t = T(L, id), x = row(id), sd = br.seedOf.get(id); return `<div class="lede-nx" style="--c:${esc(t.color)}">${icon(t)}<b>${esc(t.name)}</b><em>${sd ? `${sd} seed` : ''}${x ? ` · ${x.w}-${x.l}${x.t ? '-' + x.t : ''}` : ''}${avg(id) ? ` · ${fmt(avg(id))} a week` : ''}</em>${note ? `<small>${esc(note)}</small>` : ''}</div>`; };
      // a game still to be played: both teams it could be, each in its colour with its logo
      const either = (a, b) => { const A = T(L, a), B = T(L, b), one = (t) => `<div class="nx-t" style="--t:${esc(t.color)}">${icon(t)}<b>${esc(t.name)}</b></div>`; return `<div class="lede-nx tbd two" style="--a:${esc(A.color)};--b:${esc(B.color)}">${one(A)}<em>or</em>${one(B)}</div>`; };
      const tbd = feed && feed.a && feed.b && !feed.winner ? either(feed.a, feed.b) : '<div class="lede-nx tbd"><b>To be decided</b></div>';
      const left = done ? card(me) : either(m.home, m.away);
      const html = `<div class="lede lede-next"><div class="lede-eye">${esc(nr.name)} · ${wk}</div><div class="lede-vs">${left}<i>vs</i>${opp ? card(opp) : tbd}</div></div>`;
      const line = done ? `${T(L, me).name} ${opp ? `get ${T(L, opp).name} next` : 'wait to see who’s next'}: ${nr.name}, ${wk}.` : `The winner ${opp ? `gets ${T(L, opp).name}` : 'moves on'}: ${nr.name}, ${wk}.`;
      return { key: 'leadnext', matchup: m, rim: opp ? [T(L, ids[0]).color, T(L, opp).color] : null, title: done ? 'What’s next' : 'What it’s for', html, dur: 11000, line, story: st };
    },
    // what's coming: next week's games, once this week's are all final
    nextup(L) {
      const ms = nextMs(L); if (!ms || !ms.length) return null; const br = bracketOf(L), po = ms[0].po, rd = po && br ? br.rounds.find((r) => r.weeks.includes(L.week + 1)) : null, pro = voice(L) === 'pro', row = (id) => (L.standings || []).find((x) => String(x.id) === String(id)), avg = (id) => { const x = row(id), g = x && x.games; return g && g.length ? g.reduce((t, v) => t + v, 0) / g.length : null; };
      const last3 = (id) => { const x = row(id), g = x && x.games; return g && g.length >= 3 ? g.slice(-3).reduce((t, v) => t + v, 0) / 3 : null; }, bits = (id) => { const x = row(id), sd = po && br.seedOf.get(id); return [sd ? `${sd} seed` : '', x ? `${x.w}-${x.l}${x.t ? '-' + x.t : ''}` : ''].filter(Boolean).join(' · '); };
      const eye = rd ? `${rd.name} · Week ${L.week + 1}` : `Week ${L.week + 1}`, close = ms.map((m) => ({ m, d: Math.abs((avg(m.home) || 0) - (avg(m.away) || 0)) })).sort((a, b) => a.d - b.d)[0].m;
      const card = (id) => { const t = T(L, id), a = avg(id), l = last3(id); return `<div class="lede-nx" style="--c:${esc(t.color)}">${icon(t)}<b>${esc(t.name)}</b><em>${esc(bits(id))}</em>${a ? `<small>${fmt(a)} a week${l ? `, ${fmt(l)} over the last three` : ''}</small>` : ''}</div>`; };
      const cell = (m) => `<div class="sb">${[m.home, m.away].map((id) => { const t = T(L, id); return `<div class="row" style="--c:${esc(t.color)}">${icon(t)}<span class="n">${esc(t.name)}</span><span class="s">${avg(id) ? fmt(avg(id)) : ''}</span></div>`; }).join('')}<div class="meta"><span>${esc(bits(m.home))}</span><span>${esc(bits(m.away))}</span></div></div>`;
      const html = ms.length === 1 ? `<div class="lede lede-next"><div class="lede-eye">${esc(eye)}</div><div class="lede-vs">${card(ms[0].home)}<i>vs</i>${card(ms[0].away)}</div></div>` : `<div class="nx-up"><div class="nx-h">${esc(eye)}<span>average points a week</span></div><div class="grid-sb">${ms.slice(0, 6).map(cell).join('')}</div></div>`;
      const nm = (m) => `${T(L, m.home).name} and ${T(L, m.away).name}`, line = ms.length === 1 ? `Next: ${nm(ms[0])}${rd ? `, in the ${rd.name.toLowerCase()}` : ''}.` : ms.length === 2 ? `Next: ${nm(ms[0])}, then ${nm(ms[1])}.` : pro ? `Next week’s matchups. The closest on paper: ${nm(close)}.` : `Here’s who’s playing next week! Keep an eye on ${nm(close)}.`;
      return { key: 'nextup', matchup: ms.length === 1 ? ms[0] : null, title: pro ? 'Looking ahead' : 'Coming up next week', html, dur: ms.length > 2 ? 16000 : 13000, line };
    },
    // ---- the field, full screen: the live drive with the matchup it matters to across the top
    bigfield(L, keep) {
      const f = keep ? { m: keep, d: fieldFor(L, [keep]) } : fieldPick(L); if (!f || (!f.d && !keep)) return null; const m = f.m, h = T(L, m.home), a = T(L, m.away), left = (id) => (L.lineups.get(id) || []).filter((p) => !p.bench && p.g !== 'post' && D.pointsLeft(p) > 0.05).length, cr = fieldCredit(L, m);
      const side = (t, sc, wp, id, cls) => `<div class="bf-t ${cls}" style="--c:${esc(t.color)}">${icon(t)}<span><b>${esc(t.name)}</b><em>${left(id)} left to play</em></span><strong data-roll="bf${m.id}${cls}">${fmt(sc)}</strong></div>`;
      const html = `<div class="bf"><div class="bf-top">${side(h, m.hs, m.wp, m.home, 'l')}${side(a, m.as, 100 - m.wp, m.away, 'r')}</div>
        <div class="bf-wp"><i style="width:${m.wp}%;background:${esc(h.color)}"><b>${pctText(m.wp)}</b></i><i style="width:${100 - m.wp}%;background:${esc(a.color)}"><b>${pctText(100 - m.wp)}</b></i></div><div class="bf-cr">${cr}</div></div>`;
      const who = f.d ? f.d.offP.concat(f.d.defP).filter((x) => x.L.id === L.id && x.m.id === m.id).map((x) => x.p.n) : [];
      return { key: 'bigfield', matchup: m, rim: [h.color, a.color], title: 'On the field', html, dur: 32000, line: who.length ? `${listTxt(who, 3)} ${who.length > 1 ? 'are' : 'is'} on the field. ${h.name} ${pctText(m.wp)}, ${a.name} ${pctText(100 - m.wp)}.` : `${h.name} ${pctText(m.wp)}, ${a.name} ${pctText(100 - m.wp)}.` };
    },
    rundown(L) {
      const list = (rundown.get(L.id) || []).slice(0, 5);
      if (list.length < 2) return null;
      const html = list.map((r) => `<div class="callout rdn"><small>${ago(r.ts)}</small><b>${esc(r.head)}</b><span>${esc(r.body)}</span></div>`).join('');
      return { key: 'rundown', title: Lines.segmentTitle('rundown', voice(L)), html, dur: 16000, line: list[0].line || list[0].body };
    },
  };
  // In a playoff round the matchup segments are about the playoff games: anything that picks matchups only sees this
  // round's, while the league-wide ones (scoreboards, report cards, records, leaders...) still cover everyone.
  // The week of the title game (desk-champ.js): the build-up to it, while nothing's being played
  const CHAMP = window.DeskChamp ? DeskChamp.make({ T, icon, esc, fmt, headshot, bracketOf, begun, halfway, proKey, voice, book: (L) => window.DeskRecords && DeskRecords.book(L), lineupsPast: (L) => (window.DeskAnalytics && DeskAnalytics.lineups ? DeskAnalytics.lineups(L) : []), seated: (L) => storyTurn.get(L.id) || 0, stadium: (work) => { if (!setOn()) return false; if (work && DeskSet.titleWork) DeskSet.titleWork(); return true; }, changed: (L) => { if (L === cur) replanRest(); } }) : null;
  const finalOf = (L) => (CHAMP && !bowlOn() ? CHAMP.title(L) : null); if (CHAMP) Object.assign(SEGMENTS, CHAMP.segments); if (SITES) Object.assign(SEGMENTS, SITES.segments);
  const ALL_GAMES = new Set(['weather', 'snowfall', 'forecast', 'bowlsites', 'twclock', 'twset', 'twroad', 'twmet', 'twkeys', 'bowlodds', 'bowlroot', 'bowlrecap', 'seasonfilm', 'awardsnight', 'lead', 'second', 'third', 'leadwp', 'leadwho', 'leadnext', 'bigfield', 'crewflight', 'bowlslate', 'bowlboard', 'bowlresults', 'bowlchamp', 'bowlwin', 'bowlalive', 'scoreboard', 'preview', 'reportcards', 'recap', 'records', 'leaders', 'benchwatch', 'lineupiq', 'drama', 'comebacks', 'moves', 'power',
    'standings', 'bracket', 'tale', 'champLive', 'champion', 'mvps', 'positions', 'form', 'swap', 'history', 'hall', 'dyk', 'transactions', 'news', 'nfl', 'countdown',
    'timing', 'rundown', 'projections', 'benchwatch', 'tendencies', 'flashback', 'arcs', 'pickups', 'since', 'race',
    // (the whole-week views show every game -- consolation included; only the spotlights narrow to the playoffs)
    'wpall', 'movers', 'momentum', 'drift', 'lapse', 'curvelapse', 'whip', 'garbage', 'chase', 'halftime']);
  for (const k of Object.keys(SEGMENTS)) {
    if (ALL_GAMES.has(k)) continue; const f = SEGMENTS[k];
    SEGMENTS[k] = function (L, ...a) {
      if (bowlOn() || !playoffPairs(L)) return f.call(SEGMENTS, L, ...a); // (in bowl season everybody plays)
      const all = L.matchups, only = all.filter((m) => isPlayoffM(L, m)); if (!only.length || (a[0] && a[0].home != null && isConsolation(L, a[0]))) /* (asked for one of the others: it needs its own lineups) */ return f.call(SEGMENTS, L, ...a);
      // (and only the playoff teams' lineups: player spotlights, team focus, projections, bench watch)
      const lu = L.lineups, keep = poTeams(L), lu2 = keep ? new Map([...lu].filter(([id]) => keep.has(String(id)))) : lu;
      L.matchups = only; L.lineups = lu2; try { return f.call(SEGMENTS, L, ...a); } finally { L.matchups = all; L.lineups = lu; }
    };
  }

  // (one segment failing on odd data never takes the desk down: it's skipped, and said so in the console)
  for (const k of Object.keys(SEGMENTS)) { const f = SEGMENTS[k]; SEGMENTS[k] = function (...a) { try { return f.apply(SEGMENTS, a); } catch (e) { console.warn('segment ' + k + ' skipped', e); return null; } }; }

  function drawBracketLines() {
    const bk = document.querySelector('#segBody .bk'); if (!bk) return;
    const svg = bk.querySelector('.bk-lines'), box = bk.getBoundingClientRect(), sc = box.width / bk.offsetWidth || 1;
    const rect = (el) => { const r = el.getBoundingClientRect(); return { l: (r.left - box.left) / sc, r: (r.right - box.left) / sc, cy: (r.top + r.height / 2 - box.top) / sc }; };
    const cols = [...bk.querySelectorAll('.bk-col:not(.bk-champ)')];
    let d = '';
    cols.forEach((col, ci) => {
      const games = [...col.querySelectorAll('.bk-game')], next = cols[ci + 1] ? [...cols[ci + 1].querySelectorAll('.bk-game')] : [bk.querySelector('.bk-trophy')];
      games.forEach((g, gi) => {
        const tgt = next[Math.floor(gi / 2)] || next[0]; if (!tgt) return;
        const a = rect(g), b = rect(tgt), mx = (a.r + b.l) / 2;
        d += `M${a.r},${a.cy} H${mx} V${b.cy} H${b.l} `;
      });
    });
    svg.setAttribute('viewBox', `0 0 ${bk.offsetWidth} ${bk.offsetHeight}`);
    svg.innerHTML = `<path d="${d}" />`;
  }

  function drawChart(cv, m, h, a, o) {
    if (!cv) return;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = 2;
    cv.width = W * dpr; cv.height = H * dpr;
    const x = cv.getContext('2d'); x.scale(dpr, dpr);
    const vals = m.series.length > 1 ? m.series.map((p) => p.wp) : [m.pre, m.wp];
    WPChart.draw(x, { x: 0, y: 0, w: W, h: H }, vals, h.color, a.color, { dark: isDark(), lineWidth: (o && o.lineWidth) || 3.5, font: (o && o.font) || 15, progress: o && o.progress });
  }

  // The favorite isn't always the one ahead: say which is which
  function aheadLine(m, fav, dog, pro) {
    const gap = gapOf(m.hs, m.as).toFixed(1), p = pctText(Math.max(m.wp, 100 - m.wp)), up = Number(gap) > 0 && (m.wp >= 50) === (m.hs > m.as), even = Number(gap) === 0;
    if (m.done) return pro ? `${fav.name} won it against ${dog.name} by ${gap}.` : `${fav.name} beat ${dog.name} by ${gap}!`;
    if (even) return pro ? `All square between ${fav.name} and ${dog.name}. The model leans to ${fav.name}, ${p}.` : `Tied up! ${fav.name} have the better odds against ${dog.name}, ${p}.`;
    return up ? (pro ? `${fav.name} lead ${dog.name} by ${gap} and are ${p} to win.` : `${fav.name} are up ${gap} on ${dog.name}! ${p} and feeling good.`)
      : pro ? `${fav.name} trail ${dog.name} by ${gap}, but with more left to play they\u2019re still ${p} to win.` : `${fav.name} are down ${gap} to ${dog.name}, but the odds still like them: ${p}!`;
  }
  // All-time head-to-head from the record book's game list (past seasons + this one).
  function h2h(L, a, b) {
    const book = window.DeskRecords && DeskRecords.book(L); if (!book) return '';
    const gs = book.games.filter((g) => (g.a === a && g.b === b) || (g.a === b && g.b === a)).filter((g) => !(g.year === L.year && g.week === L.week)); // (this week's own game isn't one of their meetings yet)
    if (!gs.length) return voice(L) === 'pro' ? 'First meeting on record' : 'First time these two have met!';
    let wa = 0, wb = 0; for (const g of gs) { const sa = g.a === a ? g.sa : g.sb, sb2 = g.a === a ? g.sb : g.sa; if (sa > sb2) wa++; else if (sb2 > sa) wb++; }
    const last = gs[gs.length - 1], la = last.a === a ? last.sa : last.sb, lb = last.a === a ? last.sb : last.sa;
    const nA = T(L, a).name, nB = T(L, b).name;
    const lead = wa === wb ? `All-time series tied ${wa}-${wb}` : `All-time: ${wa > wb ? nA : nB} lead ${Math.max(wa, wb)}-${Math.min(wa, wb)}`;
    return `${lead} · Last met Wk ${last.week}, ${last.year}: ${la >= lb ? nA : nB} by ${Math.abs(la - lb).toFixed(1)}`;
  }
  function txnText(L, t) {
    const nm = (it) => it.name || 'a player';
    const team = t.team_id ? T(L, t.team_id).name : 'A team';
    if (t.kind === 'trade') {
      const out = t.items.filter((i) => i.from_team_id === t.team_id), inn = t.items.filter((i) => i.to_team_id === t.team_id);
      const other = (t.items.find((i) => i.from_team_id && i.from_team_id !== t.team_id) || t.items.find((i) => i.to_team_id && i.to_team_id !== t.team_id) || {});
      const partner = T(L, other.from_team_id !== t.team_id ? other.from_team_id : other.to_team_id).name;
      return { text: `${team} trade ${out.map(nm).join(', ') || '—'} to ${partner} for ${inn.map(nm).join(', ') || '—'}`, partner, out, inn, team, hs: headshot((inn[0] || out[0] || {}).player_id, (inn[0] || out[0] || {}).pro, 'hs-md') };
    }
    const adds = t.items.filter((i) => i.type === 'ADD'), drops = t.items.filter((i) => i.type === 'DROP');
    const a0 = adds[0] || drops[0] || {};
    const text = adds.length ? `${team} add ${adds.map((i) => `${nm(i)}${i.pos ? ` (${i.pos}${i.pro ? ', ' + i.pro : ''})` : ''}`).join(', ')}${drops.length ? `, drop ${drops.map(nm).join(', ')}` : ''}` : `${team} drop ${drops.map(nm).join(', ')}`;
    return { text, adds, drops, team, hs: headshot(a0.player_id, a0.pro, 'hs-md') };
  }
  // Luck (wins vs all-play), all-play record, points against, consistency -- from finished weeks.
  function leadersFor(L) {
    const latest = new Map();
    for (const r of L.summary) { if (!r.all_starters_done) continue; const k = r.week + '|' + r.matchup_id + '|' + r.team_id; const ex = latest.get(k); if (!ex || r.ts > ex.ts) latest.set(k, r); }
    const byWeek = new Map(), pairs = new Map();
    for (const r of latest.values()) {
      if (!byWeek.has(r.week)) byWeek.set(r.week, []); byWeek.get(r.week).push(r);
      const k = r.week + '|' + r.matchup_id; if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(r);
    }
    const S2 = new Map(Object.keys(L.teams).map((id) => [id, { id, w: 0, l: 0, t: 0, apw: 0, apl: 0, pa: 0, scores: [] }]));
    for (const g of pairs.values()) { if (g.length !== 2) continue; const [a, b] = g; const A = S2.get(a.team_id), B = S2.get(b.team_id); if (!A || !B) continue;
      const sa = Number(a.actual_score), sb2 = Number(b.actual_score); A.pa += sb2; B.pa += sa; if (a.week > L.regEnd) continue; /* (records are the regular season's, everywhere) */ if (sa > sb2) { A.w++; B.l++; } else if (sb2 > sa) { B.w++; A.l++; } else { A.t++; B.t++; } }
    for (const rows of byWeek.values()) for (const r of rows) { const X = S2.get(r.team_id); if (!X) continue; const s3 = Number(r.actual_score); X.scores.push(s3); if (r.week <= L.regEnd) for (const o of rows) if (o !== r) { if (s3 > Number(o.actual_score)) X.apw++; else if (s3 < Number(o.actual_score)) X.apl++; } }
    const list = [...S2.values()].filter((x) => x.scores.length >= 3);
    if (list.length < 3) return null;
    for (const x of list) {
      const n = x.scores.length, games = x.w + x.l + x.t; x.avg = x.scores.reduce((a2, b2) => a2 + b2, 0) / n;
      x.sd = Math.sqrt(x.scores.reduce((a2, v) => a2 + (v - x.avg) ** 2, 0) / n); x.min = Math.min(...x.scores); x.max = Math.max(...x.scores);
      x.luck = x.w - games * (x.apw / Math.max(1, x.apw + x.apl));
    }
    const by = (f) => list.slice().sort((a2, b2) => f(b2) - f(a2))[0];
    return { lucky: by((x) => x.luck), unlucky: by((x) => -x.luck), allPlay: by((x) => x.apw / Math.max(1, x.apw + x.apl)), pa: by((x) => x.pa), steady: by((x) => -x.sd), boom: by((x) => x.sd) };
  }

  // ---- show modes: the channel changes format through the NFL week
  function computeMode() {
    const forced = params.get('mode'); if (forced) return forced;
    const g = D.nfl.games, live = g.filter((x) => x.state === 'in').length, pre = g.filter((x) => x.state === 'pre'), post = g.filter((x) => x.state === 'post').length;
    const undecided = leagues.some((L) => L.matchups.some((m) => decides(L, m) && m.wp > 2 && m.wp < 98));
    const allFinal = leagues.length && leagues.every((L) => L.matchups.length && L.matchups.every((m) => settled(L, m)));
    const next = pre.map((x) => x.date).sort((a, b) => a - b)[0], soon = next && next - Date.now() < 3 * 3600 * 1000;
    const fantasyLive = leagues.some((L) => L.matchups.some((m) => inPlay(L, m)));
    // Sunday afternoon windows: three or more NFL games at once
    if (live >= 3) return 'whip';
    // the last game or two of the week (SNF / MNF) with fantasy matchups still on the line
    if (undecided && post >= 4 && live + pre.length <= 2 && (live > 0 || soon)) return 'showdown';
    // a single prime-time game (TNF, or SNF before the week's last games): live, spotlight-first
    if (live > 0) return 'prime';
    // everything final: the awards show (recaps, report cards, records)
    if (allFinal) return 'awards';
    // the hours before the next kickoff -- or from the moment the new week's matchups are in (the poller saves
    // them a day before its first kickoff: Wednesday night for a Thursday game) until it starts
    const newWeek = leagues.some((L) => L.matchups.length && L.matchups.every((m) => !m.done && !begun(L, m)));
    if (next && (next - Date.now() < 8 * 3600 * 1000 || newWeek)) return 'pregame';
    // fantasy games still going but no NFL game on or coming up soon (Fri-Sat, late Sunday, Monday daytime)
    if (fantasyLive) return 'between';
    return 'studio';
  }
  function modeName(studio) {
    const pro = studio !== 'casual', mon = new Date().getDay() === 1;
    return { pregame: pro ? 'Pregame Show' : 'Pregame Hangout', whip: pro ? 'Whip-Around' : 'Speed Round', showdown: pro ? (mon ? 'Monday Night Showdown' : 'Primetime Showdown') : (mon ? 'Monday Night Nail-Biter' : 'Nail-Biter Night'), awards: pro ? 'Awards Show' : 'Awards Night', prime: pro ? 'Prime Time' : 'Prime Time Hangout', between: pro ? 'Around the League' : 'Couch Break' }[mode] || '';
  }
  function checkMode(announce) {
    const m = computeMode();
    if (m === mode) return;
    mode = m;
    if (cur) applyStudio(cur);
    segPlan = planFor(cur); segIdx = 0;
    if (announce && modeName(cur.studio)) { M.sting('handoff'); say((cur.studio === 'pro' ? 'Welcome to the ' : 'It’s time for the ') + modeName(cur.studio) + '!'); }
  }

  const LIVE_ONLY = new Set(['since', 'movers', 'momentum', 'pastodds', 'gamecast', 'leverage', 'outcomes', 'need', 'whip', 'swing']);
  const QUIET_EXTRA = ['history', 'hall', 'race', 'records', 'power', 'dyk', 'arcs', 'tendencies', 'flashback', 'chase', 'pickups', 'whatif', 'garbage'];
  const quietNow = (L) => !D.nfl.games.some((g) => g.state === 'in') && !L.matchups.some((m) => inPlay(L, m));
  // The weather is a small thing here: the forecast once in a while before the week's games, and a look at the stadiums only when
  // there's really something going on out there (a storm, snow, real cold), at most every hour and a half, and late in the block.
  function planFor(L) {
    const plan = planBase(L); if (bowlOn() || phaseOf(L) === 'champion' || plan.length < 4) return plan; const has = (k) => { try { return SEGMENTS[k](L) !== null; } catch (e) { return false; } }, put = (at, k) => { let i = Math.min(at, plan.length); while (i < plan.length && STORY_NEXT.has(plan[i])) i++; plan.splice(i, 0, k); };
    const live = D.nfl.games.some((g) => g.state === 'in'), loud = Math.max(-1, ...wxTowns(L).map((q) => wxLoud(q.w)));
    const due = Date.now() - (wxLast.get(L.id) || 0) > 90 * 60000; if (!due) return plan;
    if (!live && has('forecast')) put(8, 'forecast'); else if (loud >= 4 && has('weather')) put(9, 'weather'); return plan;
  }
  function planBase(L) {
    const live = L.matchups.some((m) => inPlay(L, m));
    const PLANS = {
      pregame: ['countdown', 'preview', 'breakdown', 'stakes', 'nfl', 'picks', 'focus', 'news', 'breakdown', 'clinch', 'standings', 'focus', 'transactions', 'timing', 'leaders'],
      prime: ['spotlight', 'gamecast', 'leverage', 'scoreboard', 'swing', 'outcomes', 'need', 'spotlight', 'pstar', 'gamecast', 'wpall', 'players', 'benchwatch', 'nfl', 'news'],
      between: ['scoreboard', 'need', 'outcomes', 'leverage', 'pstar', 'focus', 'scenarios', 'stakes', 'wpall', 'benchwatch', 'projections', 'news', 'standings', 'spotlight', 'transactions', 'records', 'leaders', 'comebacks'],
      whip: ['spotlight', 'whip', 'swing', 'gamecast', 'scoreboard', 'leverage', 'spotlight', 'pstar', 'need', 'whip', 'wpall', 'gamecast', 'outcomes', 'spotlight', 'nfl', 'players', 'whip', 'benchwatch', 'news'],
      showdown: ['scenarios', 'outcomes', 'leverage', 'spotlight', 'stakes', 'need', 'gamecast', 'wpall', 'scenarios', 'leverage', 'benchwatch', 'clinch', 'outcomes', 'scoreboard', 'gamecast'],
      awards: ['reportcards', 'recap', 'nextup', 'wpall', 'benchwatch', 'standings', 'clinch', 'drama', 'lineupiq', 'comebacks', 'leaders', 'moves', 'records', 'projections', 'transactions', 'rundown', 'news'],
    };
    // Fri-Sat (and any 'between' stretch early in the week): half look-back at what's been banked, half look-ahead
    if (mode === 'between' && playedShare(L) < NEED_SHARE) PLANS.between = ['scoreboard', 'players', 'pstar', 'nfl', 'preview', 'picks', 'news', 'focus', 'projections', 'spotlight', 'standings', 'transactions', 'records', 'leaders'];
    // a new week loaded but nothing started yet: look ahead, with only a little of last week mixed in
    if (mode === 'studio' && freshWeek(L)) PLANS.studio = ['preview', 'projections', 'picks', 'news', 'focus', 'nfl', 'standings', 'clinch', 'spotlight', 'recap', 'transactions', 'records', 'focus', 'leaders'];
    let plan = PLANS[mode] || (live ? ['spotlight', 'scoreboard', 'need', 'leverage', 'spotlight', 'players', 'outcomes', 'whip', 'wpall', 'spotlight', 'benchwatch', 'news', 'scoreboard', 'spotlight', 'nfl'] : ['recap', 'reportcards', 'wpall', 'benchwatch', 'scoreboard', 'standings', 'clinch', 'drama', 'comebacks', 'leaders', 'lineupiq', 'records', 'moves', 'timing', 'projections', 'transactions', 'news', 'players', 'spotlight', 'rundown', 'nfl']);
    const ph = phaseOf(L);
    if (ph === 'championship') plan = live ? ['champLive', 'tale', 'scenarios', 'champLive', 'bracket', 'need', 'records', 'champLive', 'news'] : ['tale', 'bracket', 'countdown', 'tale', 'records', 'news'];
    else if (ph === 'champion') plan = ['champion', 'lead', 'leadwp', 'bracket', 'seasonfilm', 'leaders', 'records', 'recap', 'standings'];
    else if (fieldSet(L) && L.inSeason) plan = ['bracket'].concat(plan, ['bracket']); // (the field's set before the playoffs start: the matchups ahead)
    else if (ph === 'playoffs' || ph === 'between') plan = live ? plan.filter((k) => !['clinch', 'standings'].includes(k)).concat(['bracket']) : ['bracket'].concat(plan.filter((k) => !['clinch', 'standings'].includes(k)), ['bracket']);
    else if (ph === 'projected' && L.regEnd - L.week <= 2 && !live) { const i = plan.indexOf('standings'); plan.splice(i >= 0 ? i + 1 : 2, 0, 'bracket'); }
    // the newer stat and history segments, mixed into every show (a couple during live games)
    const EXTRA = { pregame: ['power', 'form', 'history', 'dyk', 'positions'], between: ['power', 'swap', 'form', 'mvps', 'positions', 'dyk', 'history', 'hall'],
      awards: ['power', 'swap', 'form', 'mvps', 'positions', 'dyk', 'hall', 'story', 'lapse', 'curvelapse', 'race', 'oddsday', 'drift'], prime: ['dyk', 'stakes', 'since', 'movers', 'momentum', 'story', 'pastodds'], whip: ['stakes', 'dyk', 'since', 'momentum', 'lapse', 'movers', 'pastodds'],
      showdown: ['power', 'since', 'curvelapse', 'story', 'drift', 'oddsday', 'pastodds', 'pastodds'] };
    // (change over time: in the live shows, and the time-lapses and the season race in the others)
    if (mode === 'between') EXTRA.between = EXTRA.between.concat(['race', 'lapse', 'story', 'drift', 'oddsday', 'since', 'curvelapse', 'pastodds']);
    if (mode === 'pregame') EXTRA.pregame = EXTRA.pregame.concat(['race']);
    // bowl season: a lite show -- the bowls, the race, the champions, history (no poller, no new weeks)
    if (bowlOn()) plan = ['bowlchamp', 'bowlboard', 'house', 'bowlsites', 'bowlrecap', 'bowlodds', 'bowlslate', 'seasonfilm', 'bowlwin', 'bowlroot', 'awardsnight', 'house', 'bowlalive', 'bowlresults', 'champion', 'hall', 'records', 'history', 'dyk', 'flashback', 'arcs', 'leaders'];
    else plan = plan.concat(EXTRA[mode] || ['power', 'swap', 'form', 'mvps', 'positions', 'dyk', 'history', 'hall', 'dyk', 'race', 'since', 'movers', 'story', 'pastodds']);
    // the moments of the day: halftime between windows, what we're watching before one, and when a game
    // comes down to one or two players, that player (every few segments, live)
    if (SEGMENTS.halftime(L)) plan.unshift('halftime');
    if (SEGMENTS.watching(L)) plan.splice(plan[0] === 'halftime' ? 1 : 0, 0, 'watching');
    if (SEGMENTS.laststand(L)) { plan.unshift('laststand'); for (let i = 5, n = 1; i < plan.length && n < 4; i += 5, n++) plan.splice(i, 0, 'laststand'); } // (every fifth segment, four times a block at most)
    if (L.matchups.some((m) => inPlay(L, m))) plan.push('cbmath', 'cbmath', 'chase', 'whatif');
    else plan.push(...(mode === 'pregame' ? ['arcs', 'tendencies', 'flashback', 'pickups'] : ['garbage', 'whatif', 'chase', 'arcs', 'tendencies', 'flashback', 'pickups']));
    // quiet times (nothing on in the NFL, no fantasy game in play): the live charts that wouldn't move step
    // aside, and the show leans on its longer stories -- history, records, the season's arcs
    plan = plan.filter((k) => k !== 'gamecast'); // (the field view on the side does this now)
    if (SEGMENTS.crewflight(L)) plan.splice(Math.min(2, plan.length), 0, 'crewflight'); // (the crew in the air: early in each block)
    if (quietNow(L)) plan = plan.filter((k) => !LIVE_ONLY.has(k)).concat(QUIET_EXTRA);
    if (bowlOn()) { const keep = new Set(['bowlsites', 'seasonfilm', 'awardsnight', 'crewflight', 'house', 'bowlwin', 'bowlodds', 'bowlroot', 'bowlrecap', 'bowlalive', 'bowlslate', 'bowlboard', 'bowlresults', 'bowlchamp', 'champion', 'hall', 'records', 'history', 'dyk', 'flashback', 'arcs', 'leaders']); plan = plan.filter((k) => keep.has(k)); }
    plan = plan.filter((k) => (k === 'recap' ? !!(window.RecapVideo && L.recapWeek && !(L.recapWeek.week < L.week && L.matchups.some((m) => halfway(L, m)))) : SEGMENTS[k] && SEGMENTS[k](L) !== null));
    // A block is ~14 segments (4-5 minutes) before the other studio gets its turn -- it ran 30+ (9 minutes), padded
    // with repeats. Each segment once (a few live staples twice while games are on); the first 8 -- what matters
    // most right now -- always air, and the rest rotate: each visit takes the next 6, so nothing drops for good.
    const seen = new Map(), liveNow = L.matchups.some((m) => inPlay(L, m));
    plan = plan.filter((k) => { const n = (seen.get(k) || 0) + 1; seen.set(k, n); return n === 1 || (liveNow && n === 2 && TWICE_LIVE.has(k)); });
    // the stories open the block, in order; everything else supports them. While games are on, the season-long and
    // history segments go to the back of the line (they still come round, a few a block).
    // the title game's coming (or between its days): the show builds up to it, after the stories of the week that decided who's in it
    if (finalOf(L) && !bowlOn() && !D.nfl.games.some((g) => g.state === 'in')) { const own = CHAMP.plan(L, plan, (k) => !!(SEGMENTS[k] && SEGMENTS[k](L))); if (own) return isChamp(L) ? own : storyChain(L).filter((k) => k !== 'nextup').slice(0, 2).concat(own); }
    const chain = storyChain(L), CORE = chain.length ? 5 : BLOCK_CORE, TAIL = chain.length ? 4 : BLOCK_TAIL;
    if (chain.length) { plan = plan.filter((k) => !chain.includes(k) && k !== 'story'); if (liveNow) plan = plan.filter((k) => !SLOW.has(k)).concat(plan.filter((k) => SLOW.has(k))); }
    if (plan.length > CORE + TAIL) {
      const core = plan.slice(0, CORE), tail = plan.slice(CORE), off = (tailOff.get(L.id) || 0) % tail.length;
      tailOff.set(L.id, off + TAIL);
      plan = core.concat(tail.slice(off).concat(tail.slice(0, off)).slice(0, TAIL));
    }
    if (!chain.length) return varied(plan);
    if (isChamp(L)) { const v = varied(plan); return [v[0]].concat(chain.filter((k) => k !== 'lead' || !['champLive', 'tale'].includes(v[0])), v.slice(1)); } // (championship week opens with the title game itself)
    return chain.concat(varied(plan));
  }
  const SLOW = new Set(['seasonfilm', 'awardsnight', 'hall', 'mvps', 'positions', 'swap', 'history', 'dyk', 'flashback', 'arcs', 'tendencies', 'pickups', 'garbage', 'lineupiq', 'timing', 'power', 'form', 'records', 'leaders', 'moves', 'race', 'projections', 'reportcards', 'drama', 'comebacks', 'transactions', 'recap']);
  let replanning = false;
  function storyChain(L) {
    if (bowlOn() || phaseOf(L) === 'champion') return []; let top = storyFor(L, 0, !replanning); if (!top) return [];
    // (a new block doesn't open on the game the last one led with, when there's another worth leading with)
    const was = storyAired.get(L.id); if (!replanning && !isChamp(L) && was && was.id === top.m.id && Date.now() - was.at < 15 * 60000) { const o = storyRank(L).find((x) => x.m.id !== was.id && x.kind !== 'lock'); if (o && o.score >= top.score * 0.5) top = o; }
    storyLock.set(L.id, { id: top.m.id, at: Date.now() }); // (the whole chain is planned around one game)
    const has = (k) => SEGMENTS[k](L) !== null;
    // (a day on from the last final, the show looks ahead: last week's story opens one block in three, and on its own)
    if (top.state === 'done' && !top.half && top.old > 26) return (storyTurn.get(L.id) || 0) % 3 === 2 ? ['lead'] : has('nextup') ? ['nextup'] : [];
    return ['lead'].concat(['leadwp', 'leadwho', 'leadnext'].filter(has), ['second', 'third'].filter(has));
  }
  const BLOCK_CORE = 8, BLOCK_TAIL = 6, tailOff = new Map();
  const TWICE_LIVE = new Set(['spotlight', 'laststand', 'scoreboard', 'need', 'outcomes', 'leverage', 'champLive', 'cbmath']);
  // Same segments, never the same order twice: the first stays (it sets up the show), the rest are
  // shuffled so the same segment never comes back within three of itself, and the block doesn't open
  // on what the last one ended with.
  // Plan the rest of the current block again (what's already been on stays as it was).
  function replanRest() {
    if (!cur || !segPlan) return;
    const shown = segPlan.slice(0, segIdx), again = new Set(['spotlight', 'whip', 'focus', 'breakdown', 'scenarios', 'need', 'leverage', 'outcomes', 'gamecast', 'scoreboard']); // (live ones can come back; the lead story doesn't, unless storyCheck brings a new one)
    replanning = true; let rest; try { rest = planFor(cur).filter((k) => !shown.includes(k) || again.has(k)); } finally { replanning = false; }
    if (rest.length > 1 && rest[0] === shown[shown.length - 1]) rest.push(rest.shift()); // (not the one just on, twice in a row)
    if (rest.length) segPlan = shown.concat(rest);
  }
  let lastPlanTail = [];
  function varied(plan) {
    if (plan.length < 3) return plan;
    const head = plan[0], bag = plan.slice(1), out = [head];
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    while (bag.length) {
      const recent = out.slice(-3).concat(out.length < 3 ? lastPlanTail : []);
      let k = bag.findIndex((x) => !recent.includes(x)); if (k < 0) k = 0;
      out.push(bag.splice(k, 1)[0]);
    }
    lastPlanTail = out.slice(-3);
    return out;
  }

  function stopRecap() { if (!recapPlayer) return; recapPlayer.stop(); recapPlayer = null; filming = false; filmEnd = 0; setAir = null; if (M && M.play) M.play(null); /* (the desk's own music again) */ const el = $('recapFilm'); if (el) { el.id = ''; el.className = 'recap-out'; setTimeout(() => el.remove(), 600); } if (setOn()) { DeskSet.energy(0.3); if (window.DeskFx && DeskFx.party) DeskSet.festive(partyNow(), { soon: true }); } } // (the stadium goes back to the show; the next screen says where)
  // Scores that changed since the last draw roll up to the new number (with a
  // quick flash in the team's color) instead of just swapping.
  const dykSeen = new Set(); // "did you know?" facts already on air this session
  const shownScores = new Map(); // 'leagueId:matchup side' -> last score on screen
  function rollScores(body, prev) {
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    body.querySelectorAll('[data-roll]').forEach((el) => {
      const from = prev[el.dataset.roll], to = parseFloat(el.textContent);
      if (from == null || !isFinite(from) || !isFinite(to) || Math.abs(to - from) < 0.05) return;
      el.classList.remove('rolled'); void el.offsetWidth; el.classList.add('rolled');
      if (reduce) return;
      const t0 = performance.now(), dur = 900, dec = (el.textContent.split('.')[1] || '').length;
      el.textContent = from.toFixed(dec);
      const step = (t) => { const k = Math.max(0, Math.min(1, (t - t0) / dur)), e = 1 - Math.pow(1 - k, 3); el.textContent = (from + (to - from) * e).toFixed(dec); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }
  // Team-color rim around the stage while a matchup is on it (left team | right team).
  function setRim(seg) {
    const st = $('stage');
    if (seg && seg.rim) { st.style.setProperty('--rimA', seg.rim[0]); st.style.setProperty('--rimB', seg.rim[1]); st.classList.add('rim'); }
    else st.classList.remove('rim');
  }
  // Segment change: the label slides in.
  function sweep() {
    const lb = $('segLabel'); lb.classList.remove('lbl-in'); void lb.offsetWidth; lb.classList.add('lbl-in');
  }
  // ================================================================== the set: each matchup's home stadium, live behind
  // everything (desk-set.js). The show is laid out in it: stories sit right in the picture, data on glass, and the camera
  // moves on every cut. Without WebGL (or on a phone) none of this happens and the desk looks as it did.
  let setBack = false; // (the stadium on its way back up: the show stays laid out for it)
  let setComing = false; // (the stadium's on its way: nothing from before there was one goes on in the meantime)
  const setOn = () => !!(window.DeskSet && (DeskSet.on() || setBack));
  const HERO = new Set(['weather', 'snowfall', 'twclock', 'twset', 'lead', 'second', 'third', 'leadnext', 'bowlwin', 'bowlchamp', 'payoff', 'tdround', ...(CALM ? ['spotlight', 'champLive', 'whip'] : [])]), INSIDE = CALM ? ['upper', 'crowd', 'goal', 'sky', 'field', 'upperR', 'crowdN', 'goalR', 'bowl'] : ['upper', 'crowd', 'ez', 'goal', 'sky', 'boardL', 'field', 'ezL', 'upperR', 'crowdN', 'goalR', 'board', 'bowl'], HOUSE = CALM ? ['ezL', 'bowl', 'ez', 'crowd', 'upper'] : ['bowl', 'crowd', 'upper'];
  const SHOT_FOR = { bigfield: 'sky', bowlwin: 'trophy', bowlchamp: 'trophy', leadwp: 'crowdN', leadwho: 'field', payoff: 'crowd', tdround: 'crowd', scoreboard: 'bowl', standings: 'high', bracket: 'high', nfl: 'high', champion: 'field' };
  let shotTurn = 0, houseTurn = 0, stillFor = 0, setAir = null, houseAt = 0, sinceHouse = 0; const houseSeen = new Map();
  // How each half of the house feels, from the matchup itself: still filling up before it starts; on its feet when it's close
  // and late, or when one of its players is near the goal line; heading for the exits when it's as good as over.
  function crowdOf(L, m) {
    const done = !!m.done, all = [m.home, m.away].flatMap((id) => (L.lineups.get(id) || []).filter((p) => !p.bench)), late = m.bowl ? (m.bowl.g ? 1 - (m.bowl.g.rem || 0) : 1) : all.length ? all.filter((p) => p.g === 'post').length / all.length : 0, left = m.bowl ? m.bowl.left : all.filter((p) => p.g && p.g !== 'post').length, close = 1 - Math.abs(m.wp - 50) / 50, big = isPlayoffM(L, m), out = { stand: [], clap: [], gone: [] };
    if (!m.bowl && (titleAt(L, homeOf(m)) || (done && backIn(L)))) return { stand: [0.12, 0.12], clap: [0.06, 0.06], gone: [0.02, 0.02] }; // (the final's stadium, the week of it: a full house in its seats the whole week, whichever game or team is being talked about there. It never empties and fills back up between two screens)
    const drives = !done && begun(L, m) ? liveDrives().filter((d) => d.toGo != null && d.toGo <= 50) : [];
    const near2 = (id) => { const n = drives.filter((d) => d.offP.some((x) => x.L === L && x.teamId === id)).map((d) => d.toGo); return n.length ? Math.min(...n) : null; }; /* bowl season: each team's own block, up when its players are doing well or near the goal line */
    if (m.bowl && m.bowl.house && m.bowl.house.length) { const top = Math.max(12, ...m.bowl.house.map((q) => q.pts)); out.house = {}; for (const q of m.bowl.house) { const go = near2(q.tid), k = Math.max(0, q.pts) / top; out.house[`${L.id}:${q.tid}`] = done ? { stand: 0.1 + 0.5 * k, clap: 0.45 * k, gone: 0.12 + 0.45 * (1 - k) } : !m.bowl.started ? { stand: 0.14, clap: 0.05, gone: 0.03 } : { stand: Math.min(1, 0.06 + 0.4 * k * (0.5 + 0.5 * late) + (go != null ? (go <= 20 ? 0.5 : 0.14) : 0)), clap: Math.min(0.9, 0.03 + 0.3 * k + (go != null && go <= 20 ? 0.35 : 0)), gone: 0.02 + 0.06 * late * (1 - k) }; } }
    [m.home, m.away].forEach((id, i) => { const wp = i ? 100 - m.wp : m.wp, go = near2(id); let st, cl, gone;
      if (done && m.bowl && m.bowl.show) [st, cl, gone] = [0.3, 0.3, 0.04];
      else if (done && Math.abs(wp - 50) < 1) [st, cl, gone] = [0.3, 0.25, 0.3]; // (a tie)
      else if (done) [st, cl, gone] = wp >= 50 ? [0.6, 0.5, 0.22] : [0.08, 0, 0.7]; // (most of the losers head home, and some of the winners once they've seen it)
      else if (!begun(L, m)) [st, cl, gone] = [0.14, 0.05, 0.03];
      else { st = 0.1 + 0.5 * close * late + (left <= 3 && close > 0.3 ? 0.4 : 0); cl = 0.05 + 0.3 * late * wp / 100; gone = 0.02 + (wp < 25 ? (25 - wp) / 25 * late * 0.65 : wp > 85 ? (wp - 85) / 15 * late * 0.12 : 0); /* (a blowout: the losing side gives up, more of them the later it gets) */ if (go != null) { st += go <= 20 ? 0.55 : 0.15; cl += go <= 20 ? 0.45 : 0.12; } if (big) st += 0.1; }
      out.stand.push(Math.min(1, st)); out.clap.push(Math.min(0.9, cl)); out.gone.push(big && !done ? gone * 0.7 : gone); });
    return out;
  }
  // A stadium is one place, whatever the screen in front of it is about. In the week of the final, the final's own stadium is
  // as full all week long, whichever game or team is being talked about there (see crowdOf), and dressed for it whenever it's
  // about the final or just the team. Otherwise a screen about a team has the house as it was left after the last game there.
  const titleAt = (L, id) => { const f = id != null && !bowlOn() ? finalOf(L) : null; return f && f.m && !begun(L, f.m) && String(homeOf(f.m)) === String(id) ? f.m : null; };
  // (the losers' half files out when a game ends, and stays out that night. Once the week's over it's a full house again, everywhere, until the next one)
  const backIn = (L) => L.matchups.every((m) => m.done) && !D.nfl.games.some((g) => g.date && g.date <= Date.now() && g.date > Date.now() - 10 * 3600000);
  const crowdAt = (L, id) => { const g = gamesOf(L).find((m) => !m.ahead && String(homeOf(m)) === String(id)); if (!g || g.bowl) return null; const c = crowdOf(L, g), i = String(g.home) === String(id) ? 0 : 1, both = (k) => [c[k][i], c[k][i]]; return { stand: both('stand'), clap: both('clap'), gone: both('gone') }; };
  const alone = (L, id) => { const t = titleAt(L, id); return t ? { ...dressOf(L, t), home: setTeam(L, t.home), away: setTeam(L, t.away), wp: t.wp, crowd: crowdOf(L, t), hs: null, as: null } : { title: '', home: setTeam(L, id), away: null, wp: 100, crowd: crowdAt(L, id), hs: null, as: null }; };
  const setTeam = (L, id) => { const t = T(L, id), t3 = T3(L, id), cut = window.Cine && Cine.ready && Cine.clipOf ? Cine.clipOf(t3, 'cutout') : null; return { id: `${L.id}:${id}`, name: t.name, design: t.design, color: t.color, alt: t.alt, logo: t.logoUrl || '', cut: cut || '' }; }, wxAt = (L, id) => (window.DeskWeather ? DeskWeather.of(T(L, id).design || T(L, id).name) : null); // (the real weather in the town that team's stadium stands in)
  // The spotlight film: the visitors' stadium, the home team's stadium, then down inside it with the stands split between
  // them. It's the live stadium, so it's their own building, their colors and tonight's sky, and it ends where the matchup
  // screen begins. (Without the stadium, the clips made earlier.)
  // (the game the league's title is decided in: its stadium is dressed for it)
  const titleOf = (L, h, a) => { if (h == null || a == null) return ''; const t = !isChamp(L) && finalOf(L); if (t) return [t.a, t.b].map(String).sort().join() === [h, a].map(String).sort().join() ? 'Championship' : ''; if (!isChamp(L)) return ''; const f = (bracketOf(L) || {}).final; return f && f.a != null && f.b != null && [f.a, f.b].map(String).sort().join() === [h, a].map(String).sort().join() ? 'Championship' : ''; };
  // How a stadium is dressed for a matchup. A night has its own mark at midfield, its name on the boards and each side's season
  // total under its score; the last four and the Super Bowl get the lights too, and the season's champion gets the trophy.
  // What else the screens in there show (desk-boards.js): what the game is, each side's best player so far, the other games.
  const boardInfo = (L, m) => {
    if (m && m.bowl) return null; const one = (id) => ({ name: T(L, id).name, color: T(L, id).color }), top = (id) => { const p = (L.lineups.get(id) || []).filter((x) => !x.bench && Number(x.pts) > 0).sort((a, b) => b.pts - a.pts)[0]; if (!p) return null; const dst = Number(p.id) < 0 || p.id == null; return { n: dst ? p.n : lastName(p.n), pts: Number(p.pts), logo: dst, img: dst ? (p.tm ? `https://a.espncdn.com/i/teamlogos/nfl/500/${String(p.tm).toLowerCase()}.png` : '') : `https://a.espncdn.com/i/headshots/nfl/players/full/${p.id}.png` }; };
    const beg = m && m.away != null && (m.done || begun(L, m)); return { tag: m && m.away != null ? titleOf(L, m.home, m.away) || roundName(L, { po: isPlayoffM(L, m) }) : '', stars: beg ? [top(m.home), top(m.away)] : [],
      others: L.matchups.filter((x) => (!m || x.id !== m.id) && x.home != null && x.away != null && (x.done || begun(L, x))).map((x) => ({ a: { ...one(x.home), s: x.hs }, b: { ...one(x.away), s: x.as }, done: !!x.done })) };
  };
  // (bowl season: the crowd is every team with a player in the game, as big as the number of players it has there)
  const fan = (L, id) => { const t = T(L, id); return { id: `${L.id}:${id}`, name: t.name, design: t.design, color: t.color, logo: t.logoUrl || '' }; }, inHouse = (L, m) => (m.bowl.house || []).map((q) => ({ ...fan(L, q.tid), n: q.n, pts: q.pts, tot: q.tot })).sort((x, y) => (y.id === `${L.id}:${m.home}`) - (x.id === `${L.id}:${m.home}`));
  const dressOf = (L, m) => { const b = m && m.bowl; if (!b) { const title = m ? titleOf(L, m.home, m.away) : '', f = title && finalOf(L); return { title, stage: f ? f.stage : title ? 5 : 0, info: boardInfo(L, m) }; } const tot = (x) => `${fmt(x.tot)} total`;
    return { title: b.champ ? 'Bowl champions' : b.award ? '' : b.week === 5 ? 'Super Bowl' : b.week === 3 ? 'Final four' : '', bowl: { name: b.champ ? `${shortName(L)} bowl season` : bowlName(L, b), round: b.g ? `${b.g.away.abbr} at ${b.g.home.abbr}` : 'Best score', level: { 1: 1, 2: 2, 3: 3, 5: 4 }[b.week], neutral: !!b.site, show: !!b.show, big: b.show ? [b.a, b.b].map((x) => (x.n === 1 ? '1 player' : `${x.n} players`)) : null, sub: b.show ? [tot(b.a), tot(b.b)] : null, started: !!b.started,
      house: b.show ? inHouse(L, m) : null, race: b.show ? DeskBowl.board(L).slice(0, 5).map((r) => ({ ...fan(L, r.tid), tot: r.pts })) : null } }; };
  // (which part of the stands a team's fans are in: 1 home, 0 visitors, its own block in bowl season, null if it isn't there)
  const seatOf = (L, m, id) => (!m ? null : id === m.home ? 1 : id === m.away ? 0 : m.bowl && (m.bowl.house || []).some((q) => q.tid === id) ? `${L.id}:${id}` : null);
  let filming = false, filmEnd = 0, bowlRootN = 0;
  const filmOk = () => setOn() && DeskSet.on() && !DeskSet.calm() && !reduceMotion();
  async function film(L, g, words) {
    if (!filmOk() || filming) return false; const el = $('logo3d'), root = document.body, q = (c) => el.querySelector(c), H = T(L, g.home), A = T(L, g.away), m = g.m, beg = m && (m.done || begun(L, m));
    const sub = (id) => { const st = (L.standings || []).find((r) => r.id === id), bs = m && m.bowl ? [m.bowl.a, m.bowl.b].find((x) => x.tid === id) : null, n = bs ? bs.left : m ? leftToPlay(L, id) : null, pts = m ? (id === m.home ? m.hs : m.as) : 0; return [bs ? `${bs.n} player${bs.n === 1 ? '' : 's'} in it · ${fmt(bs.tot)} total, #${bs.rank}` : st && st.rank ? `#${st.rank} seed` : '', beg ? `${fmt(pts)} points` : '', beg && !m.done && n && !bs ? `${n} still to play` : ''].filter(Boolean).join(' · '); };
    const wxLine = (id) => { const w = wxAt(L, id); return w ? w.town : ''; }; // (where it is. The weather's there to be seen)
    const say3 = (id, small, k = words.k) => { const t = q('.l3-t'), box = q('.l3-text'), pair = Array.isArray(id); box.classList.toggle('pair', pair); q('.l3-i').innerHTML = pair ? '' : icon(T(L, id)); box.style.setProperty('--c', pair ? '#1b2a4d' : T(L, id).color); t.innerHTML = pair ? id.map((x, i) => `<span class="${i ? 'r' : 'l'}" style="--c:${esc(T(L, x).color)}">${icon(T(L, x))}<b>${esc(T(L, x).name)}</b></span>`).join('') : esc(T(L, id).name); q('.l3-k').textContent = pair ? [k, small].filter(Boolean).join(' · ') : k; q('.l3-s').textContent = pair ? '' : small || ''; box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap'); };
    const at = m ? homeOf(m) : g.home, neutral = at !== g.home, S0 = T(L, at), venue = (h, a, sky = skyNow(L, a ? at : h)) => DeskSet.game(!a ? { ...alone(L, h), sky: sky.sky, am: sky.am, wx: wxAt(L, h), warm: L.studio !== 'pro', arrive: 'filmGate' } : { ...(m ? dressOf(L, m) : { title: titleOf(L, h, a), info: null }), home: setTeam(L, h), away: a ? setTeam(L, a) : null, wp: a && m ? m.wp : a ? 50 : 100, crowd: a && m ? crowdOf(L, m) : null, hs: a && beg ? m.hs : null, as: a && beg ? m.as : null, sky: sky.sky, am: sky.am, venue: a && at !== h ? setTeam(L, at) : undefined, wx: wxAt(L, a ? at : h), warm: L.studio !== 'pro', arrive: a ? 'filmStar' : 'filmGate' });
    const go = async (h, a, want) => { await venue(h, a); if (DeskSet.at() !== want) DeskSet.shot(want, { cut: true }); };
    filming = true; sceneSeg = null; DeskSet.graphics(null); root.classList.add('film'); q('.l3-text').classList.add('gone'); el.classList.add('show', 'live'); q('.l3-k').textContent = words.k; q('.l3-t').textContent = ''; q('.l3-s').textContent = ''; DeskSet.quiet(0); DeskSet.emblems(false); DeskSet.tense(false);
    try {
      if (neutral) { await go(at, null, 'filmGate'); await sleep(350); q('.l3-text').classList.remove('gone'); say3(at, ['Tonight’s neutral site', wxLine(at)].filter(Boolean).join(' · ')); } else { await go(g.away, null, 'filmGate'); await sleep(350); q('.l3-text').classList.remove('gone'); say3(g.away, [wxLine(g.away), sub(g.away)].filter(Boolean).join(' · ')); } await sleep(4300);
      q('.l3-text').classList.add('gone'); await sleep(200); await go(g.home, g.away, 'filmStar'); q('.l3-t').textContent = q('.l3-s').textContent = ''; await sleep(350); q('.l3-text').classList.remove('gone'); if (neutral) { say3(g.home, sub(g.home)); await sleep(3400); DeskSet.shot('filmHigh', { mix: true }); say3(g.away, sub(g.away)); await sleep(3600); } else { say3(g.home, [m && m.bowl && m.bowl.homeBowl ? 'Home bowl' : '', wxLine(g.home), sub(g.home)].filter(Boolean).join(' · ')); await sleep(3400); DeskSet.shot('filmHigh', { mix: true }); await sleep(3800); }
      DeskSet.shot('filmBowl', { mix: true }); DeskSet.hype(H.color, null); say3([g.home, g.away], words.end || ''); await sleep(3600);
      if (m && await DeskSet.graphics(notesFor(L, m))) { q('.l3-text').classList.add('gone'); await sleep(220); q('.l3-t').textContent = q('.l3-s').textContent = q('.l3-k').textContent = ''; DeskSet.shot(m.wp >= 50 ? 'arL' : 'arR', { mix: true }); await sleep(5600); DeskSet.graphics(null); await sleep(600); } else await sleep(1200);
      setAir = { L: L.id, m: m ? m.id : null, t: m ? null : g.home };
    } finally { filming = false; filmEnd = Date.now(); DeskSet.emblems(false); el.classList.remove('show', 'live'); q('.l3-text').classList.remove('swap', 'gone', 'pair'); q('.l3-t').textContent = q('.l3-i').textContent = ''; q('.l3-s').textContent = ''; root.classList.remove('film'); if (currentSeg) setLayout(currentSeg); }
    return true;
  }
  // The selection show has the whole picture, like a film: the panels step aside for it, and come back whatever happens.
  async function siteScene(el, run) {
    if (busy || filming || !filmOk()) return; busy = true; filming = true; sceneSeg = null; const root = document.body; DeskSet.graphics(null); DeskSet.quiet(0); DeskSet.emblems(false); DeskSet.tense(false); root.classList.add('film'); $('logo3d').after(el);
    try { await run(() => !filmOk()); } catch (e) { console.warn('selection show', e); } finally { el.remove(); root.classList.remove('film'); filming = false; busy = false; filmEnd = Date.now(); setAir = null; waitNext(true); restCamera('crowd'); if (currentSeg) setLayout(currentSeg); }
  }
  // A team as it was in a past season, for the set: its own id for that year, so today's stadium is left alone
  const pastTeam = (L, key, year) => { const t = anyTeam(L, key, year), w = window.DeskLooks ? DeskLooks.was(key, year, L.year) : null; return { id: `${L.id}:${key}@${year}`, name: t.name, design: t.design, color: /^#/.test(t.color) ? t.color : '#7b8699', logo: t.logoUrl || '', cut: '' }; };
  function pastScene(L, seg, animate) {
    const P = seg.past, id = `past:${P.year}:${P.home}:${P.away}`, moved = !setAir || setAir.m !== id; if (moved) setAir = { L: L.id, m: id, t: null, was: setAir && setAir.was !== undefined ? setAir.was : setAir };
    const h = pastTeam(L, P.home, P.year), a = pastTeam(L, P.away, P.year), wx = window.DeskWeather && DeskWeather.week ? DeskWeather.week(h.design || h.name, P.year, P.week) : null; // (the weather there was: at 1 that Sunday, or in the snowiest hour of that week's games)
    sceneSeg = seg; DeskSet.graphics(null); DeskSet.emblems(false); DeskSet.tense(false);
    sceneReady = DeskSet.game({ title: '', past: P.year, home: h, away: a, final: true, wp: P.hs >= P.as ? 100 : 0, crowd: null, hs: P.hs, as: P.as, sky: tapeWhen(P).night ? 'night' : 'day', am: false, day: wx ? wx.day : null, warm: L.studio !== 'pro', arrive: 'gate', wx, prep: () => DeskSet.celeAhead(P.hs >= P.as ? h : a, P.hs >= P.as) });
    if (animate && moved) { const r = endRest(); Promise.resolve(sceneReady).then(() => { if (r && r.after) r.after(); const still = () => setOn() && (currentSeg === seg || scenePlaced === seg) && setAir && setAir.m === id, won = P.hs >= P.as;
      /* (in through the gate, the winners' own celebration, and up into the stands; tape cuts from one to the next, no flying about) */ setTimeout(() => { if (!still()) return; DeskSet.shot(won ? 'tdL' : 'tdR', { cut: true }); DeskSet.celebrate(won ? h : a, won); }, 4600); setTimeout(() => { if (still()) DeskSet.shot('upper', { cut: true }); }, 14900); }); }
  }
  let sceneSeg = null; // (the segment the picture was last set for: anything slow to load checks it's still wanted)
  const notesFor = (L, m) => (m.done && !(m.bowl && m.bowl.show) ? ['Final', 'Final'] : m.bowl ? [m.bowl.a, m.bowl.b].map((x) => `${fmt(x.tot)} total · #${x.rank || ''}`) : [m.home, m.away].map((id) => { const n = leftToPlay(L, id); return n == null ? '' : n ? `${n} left to play` : 'All done'; }));
  // The stadiums the show's likely to go to next, for desk-set.js to get ready ahead of time: this league's games, the biggest
  // first, the other league's top ones in among them, and then where the visitors play (the film before a game goes there).
  function readySoon() {
    if (!setOn() || !cur || !DeskSet.prep) return; const of = (L) => gamesOf(L).filter((m) => m.home != null && m.away != null && L.teams[m.home] && L.teams[m.away]).sort((a, b) => gameWeight(L, b) - gameWeight(L, a)).map((m) => ({ host: setTeam(L, homeOf(m)), home: setTeam(L, m.home), away: setTeam(L, m.away), L, m }));
    const a = of(cur), b = leagues.filter((L) => L !== cur && L.year && L.teams).flatMap(of), out = []; while (a.length || b.length) out.push(...a.splice(0, 2), ...b.splice(0, 1)); const seen = new Set();
    let tape = null; if (!bowlOn() && quietNow(cur)) try { tape = SEGMENTS.flashback(cur); } catch (e) { /* (none to show) */ } if (tape && tape.past) out.splice(1, 0, { host: pastTeam(cur, tape.past.home, tape.past.year), past: true, L: cur, m: null }); // (the next look back's stadium too)
    DeskSet.prep([...out, ...out.filter((w) => w.m).slice(0, 6).map(({ L, m }) => ({ host: setTeam(L, m.away) }))].filter((w) => !seen.has(w.host.id) && seen.add(w.host.id)));
  }
  function setScene(seg, animate) {
    if (!setOn() || !cur || filming) return; const L = cur, all = gamesOf(L), live = all.filter((m) => inPlay(L, m));
    // a look back: that season's stadium behind it, then home again with whatever's next (never while games are on)
    const back = setAir && setAir.was !== undefined; if (lookBack(seg)) return pastScene(L, seg, animate); if (back) setAir = setAir.was;
    // the venue: the matchup on air's; a screen about one team, at theirs; anything else stays where it is
    let m = seg.matchup && seg.matchup.home != null && L.teams[seg.matchup.home] ? findGame(L, seg.matchup.id) || (seg.matchup.away != null ? seg.matchup : null) : null, tid = !m && seg.teamId != null && L.teams[seg.teamId] ? seg.teamId : null;
    if (!m && !tid) { if (setAir && setAir.L === L.id) { if (setAir.m) m = all.find((x) => x.id === setAir.m) || (/^title:/.test(setAir.m) && (finalOf(L) || {}).m) || null; else tid = setAir.t; } if (!m && !tid) m = live[0] || all.find((x) => isPlayoffM(L, x)) || all[0] || null; }
    if (!m && titleAt(L, tid)) { m = titleAt(L, tid); tid = null; } /* (at the final's stadium: see titleAt) */
    if (!m && !tid) return; const moved = back || !setAir || setAir.L !== L.id || (m ? setAir.m !== m.id : setAir.t !== tid); setAir = { L: L.id, m: m ? m.id : null, t: tid };
    const beg = m && (m.done || begun(L, m)); sceneReady = DeskSet.game(!m ? { ...alone(L, tid), ...(({ sky, am }) => ({ sky, am }))(skyNow(L, tid)), wx: wxAt(L, tid), warm: L.studio !== 'pro', arrive: seg.key === 'twset' ? seg.shot : undefined } : { ...dressOf(L, m), final: !!(m && m.done && !(m.bowl && m.bowl.show)), home: setTeam(L, m ? m.home : tid), away: m ? setTeam(L, m.away) : null, wp: m ? m.wp : 100, crowd: m ? crowdOf(L, m) : null, hs: beg ? m.hs : null, as: beg ? m.as : null, ...(({ sky, am }) => ({ sky, am }))(skyNow(L, m ? homeOf(m) : tid)), venue: m && homeOf(m) !== m.home ? setTeam(L, homeOf(m)) : undefined, wx: wxAt(L, m ? homeOf(m) : tid), warm: L.studio !== 'pro', arrive: seg.key === 'twset' ? seg.shot : seg.key === 'house' && m && !DeskSet.calm() ? arView(seg)[0] : undefined });
    DeskSet.tense(!!seg.hold); sceneSeg = seg; if (seg.key === 'house' && m) { const at = seg; document.body.classList.toggle('ar', !!DeskSet.graphics && !DeskSet.calm()); DeskSet.emblems(false); Promise.resolve(sceneReady).then(() => (sceneSeg === at && !filming ? DeskSet.graphics(notesFor(L, m), seg.put || {}) : null)).then((ok) => { if (ok === false && sceneSeg === at) { document.body.classList.remove('ar'); DeskSet.emblems(true); } }); } else { DeskSet.graphics(null); DeskSet.emblems(false); }
    if (moved) { const r = endRest(); if (r && r.after) Promise.resolve(sceneReady).then(r.after, r.after); }
    if (!animate || (!moved && Date.now() - filmEnd < 3000)) return; // (straight out of the film, the camera's already where it should be)
    const rest = endRest();
    // The camera is mostly still. It goes somewhere for a story or a look at the house, and otherwise only every third
    // screen, so what you're reading isn't competing with it.
    // (the painted end zones and the scoreboard only when nothing's in front of them: half a name behind a card is clutter)
    const inn = () => (seg.key === 'house' ? (document.body.classList.contains('ar') ? arView(seg)[houseTurn++ % 2] : HOUSE[houseTurn++ % HOUSE.length]) : seg.shot || SHOT_FOR[seg.key] || INSIDE[shotTurn++ % INSIDE.length]);
    if (moved || DeskSet.isOut(DeskSet.at())) Promise.resolve(moved ? sceneReady : 0).then(() => setTimeout(() => { if (moved && currentSeg === seg && segDur - (Date.now() - segStarted) < 3500) return; /* (nearly over: the next screen goes in instead) */ if (setOn() && (currentSeg === seg || scenePlaced === seg) && DeskSet.isOut(DeskSet.at()) && !/^(standings|bracket|nfl)$/.test(seg.key)) DeskSet.shot(inn(), { mix: seg.key === 'house' }); }, moved ? (seg.key === 'house' ? 2500 : 5500) : 0)); // (a new venue: a few seconds of it from outside, counted from when it's up, then in)
    else if (seg.key === 'house') DeskSet.shot(inn(), { mix: true });
    else if (rest || seg.shot || SHOT_FOR[seg.key] || HERO.has(seg.key) || ++stillFor >= 3) { stillFor = 0; DeskSet.shot(inn(), { mix: !!(rest && rest.after) }); }
    if (rest && rest.after) rest.after();
  }
  // How much the stadium shows: all of it when it's the picture (the house, the open, a break), a little soft behind a
  // story's big cards, and right out of focus behind anything with numbers to read.
  // (a look back is a full picture too: that season's stadium is the point of it)
  const lookBack = (seg) => !!seg.past && !D.nfl.games.some((g) => g.state === 'in'), big = (seg) => HERO.has(seg.key) || lookBack(seg);
  // When a look back is set: 1 PM that Sunday, unless its weather is another day's (P.when: see DeskWeather.week). Monday's and
  // Thursday's games are at night; on a holiday or a Saturday they were on all day, so it's only the date
  function tapeWhen(P) {
    const sun = window.DeskWeather && DeskWeather.sunday ? DeskWeather.sunday(P.year, P.week) : null; if (!sun) return { date: null, time: '', night: false }; if (P.when === undefined) return { date: sun, time: 'PM 1:00', night: false };
    const off = { Wednesday: -4, Thursday: -3, Friday: -2, Saturday: -1, Sunday: 0, Monday: 1, Tuesday: 2 }[P.when]; if (off == null) return { date: sun, time: '', night: false };
    const date = new Date(+sun + off * 86400000), xmas = date.getUTCMonth() === 11 && date.getUTCDate() === 25, turkey = P.when === 'Thursday' && date.getUTCMonth() === 10 && date.getUTCDate() >= 22 && date.getUTCDate() <= 28, night = (P.when === 'Monday' || P.when === 'Thursday') && !xmas && !turkey; return { date, time: night ? 'PM 8:15' : '', night };
  }
  // ...off an old tape, with that game's date on it the way a camcorder put it there, up under the name plate: the card comes up from the bottom
  const camcorder = (() => { let of = null; return (P) => { const id = P ? `${P.year}|${P.week}|${P.home}` : null; if (id === of || !window.DeskSet || !DeskSet.tape) return; of = id; if (!P) return DeskSet.tape(null);
    const k = tapeWhen(P), d = k.date; DeskSet.tape(d ? [...(k.time ? [[k.time, 30, 60]] : []), [`${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getUTCMonth()]}. ${String(d.getUTCDate()).padStart(2, ' ')} ${d.getUTCFullYear()}`, 30, k.time ? 86 : 60]] : [[String(P.year), 30, 60]]); }; })();
  const quietFor = (seg) => (seg.key === 'house' || seg.key === 'twset' || seg.key === 'champion' || seg.key === 'weather' || seg.key === 'snowfall' || lookBack(seg) ? 0 : HERO.has(seg.key) ? (/^(lead|second|third)$/.test(seg.key) ? 0.2 : 0.42) : 1);
  // The room it takes: a story or the house has the whole picture; everything else is a pane of glass on the left with the
  // rundown beside it, every time, so a panel only ever comes or goes with the kind of screen it belongs to.
  // Screens that were drawn for a wide picture (two teams side by side, a lot at once) are laid out bigger than the panel and
  // brought down to fit it; the rest are at their own size
  const WIDE = new Set(['story', 'leadwp', 'leadwho', 'curvelapse', 'twroad', 'twmet', 'twkeys', 'nextup', 'tale', 'bracket', 'wpall', 'outcomes', 'nfl', 'gamecast', 'swing', 'players', 'pstar', 'scoreboard', 'preview', 'hall', 'history', 'news', 'reportcards', 'need', 'scenarios', 'seasonfilm', 'awardsnight', 'recap', 'champion', 'moves', 'breakdown', 'countdown', 'forecast', 'crewflight', 'bowlslate', 'bowlresults', 'bowlsites', 'cbmath', 'halftime', 'drama', 'comebacks', 'timing', 'lineupiq', 'projections', 'positions', 'leverage', 'laststand', 'pastodds', 'watching', 'tendencies']);
  const zoomOf = () => (document.body.classList.contains('wide') ? 0.74 : document.body.classList.contains('hero') || document.body.classList.contains('house') || document.body.classList.contains('bigf') ? 1 : 0.94);
  const namedIn = (t) => { let best = null; for (const id of Object.keys(cur.teams)) { const at = t.indexOf(T(cur, id).name); if (at >= 0 && (!best || at < best.at)) best = { id, at }; } return best && best.id; }; // (the first of this league's teams it mentions)
  // Every row or card about a team goes on a plate in its color, and the pieces of a screen come on one after another.
  const PLATE = '.prow, .pr-row, .pk-row, .ps-ld, .mvp-row > .mv-t, .bn-t, .dr-row > .mv-t, .gb-row > .mv-t, .ar-row > .mv-t, .lp-t, .od-row > .mv-t, .mv-row > .mv-t, .st-t, .mo-t, .cl, .bw-row, .ch-row, .ld, .pick-big, .fm-card, .dk-main, .dk-s, .wi-row, .tf-left, .ps-team, .ps-t, .td-c, .ww-c, .rc, .cm-row, .iq > span:first-child, .tm-row:not(.tm-head):not(.tm-lg) > span:first-child, .lede-nx, .lede-ch, .tt-head > div, table.st:not(.rec) tbody td:nth-child(2), .bk-slot:not(.empty)',
    GROUND = '.iq, .tm-row:not(.tm-head):not(.tm-lg), .an-row, .mvp-row, .dr-row, .gb-row, .ar-row, .od-row, .mv-row, .tx, .mo-row, .st-row, .bn-row', ROWS = '.an-row, .iq, .tm-row, .rc, .cm-row, .pl, .ht-i, .prow, .pr-row, .pk-row, .mvp-row, .bn-row, .dr-row, .gb-row, .ar-row, .od-row, .mv-row, .tx, .mo-row, .st-row, .cl, .bw-row, .ch-row, .ha-f, .callout, .lede-pl, .tt-row, .ps-ld, tbody tr', CARDS = '.ld, .pick-big, .fm-card, .dk-main, .dk-s, .sb, .wa-c, .oc, .scn, .ng, .need, .hi-card, .ha-yr, .lede-nx, .lede-ch, .td-c, .ww-c, .wi-row, .kp-card, .tf-left, .bk-game';
  function dress(body, animate) {
    for (const e of body.querySelectorAll('.tx, .callout.rdn')) { const id = namedIn(e.textContent); if (id) { e.style.setProperty('--c', T(cur, id).color); e.classList.add('k-p'); } }
    for (const e of body.querySelectorAll(PLATE)) { if (!e.style.getPropertyValue('--c')) { const i = e.querySelector('.ic[data-c]'), k = i ? i.dataset.c : ((e.querySelector('[style*="color:#"]') || { style: {} }).style.color || ''); if (k) e.style.setProperty('--c', k); } e.classList.add('k-p'); }
    for (const e of body.querySelectorAll(GROUND)) e.classList.add('k-g');
    if (animate && !reduceMotion()) for (const [q, c] of [[ROWS, 'k-n'], [CARDS, 'k-u']]) { const n = new Map(); for (const e of body.querySelectorAll(q)) { const p = e.closest('tbody') || e.parentElement, i = n.get(p) || 0; n.set(p, i + 1); e.style.setProperty('--n', Math.min(i, 14)); e.classList.add(c); } }
  }
  // Numbers count up to where they are, once, as they come on.
  let rollT = 0;
  function countUp(body) {
    cancelAnimationFrame(rollT); if (reduceMotion()) return; const L = [];
    for (const e of body.querySelectorAll('.pts, .mv-pts, .mv-now, .ld-big, .pk-v b, .lede-pl strong i, .dk-big, .dk-s b, .kp-pts b, .bn-l, .gb-v b, .wi-v b, .mv-pct, table.st:not(.rec) td.num, .tt-row > span')) { if (e.childElementCount || e.id || e.dataset.roll) continue; const t = e.textContent, m = /^([^\d]{0,2})(\d[\d,]*(?:\.\d+)?)([^\d]*)$/.exec(t); if (!m) continue; const to = parseFloat(m[2].replace(/,/g, '')); if (!(to > 1)) continue; L.push({ e, t, m, to, d: (m[2].split('.')[1] || '').length, c: /,/.test(m[2]), last: t }); }
    if (!L.length) return; const t0 = performance.now() + 250, put = (x, v) => { const s = x.m[1] + (x.c ? v.toLocaleString('en-US', { minimumFractionDigits: x.d, maximumFractionDigits: x.d }) : v.toFixed(x.d)) + x.m[3]; if (x.e.textContent !== x.last) return void (x.off = true); x.e.textContent = x.last = s; };
    for (const x of L) { x.e.style.minWidth = x.e.offsetWidth + 'px'; put(x, 0); }
    const step = (now) => { const u = Math.min(1, Math.max(0, (now - t0) / 900)), k = 1 - Math.pow(1 - u, 3); for (const x of L) if (!x.off) { if (u < 1) put(x, x.to * k); else if (x.e.textContent === x.last) x.e.textContent = x.t; } if (u < 1) rollT = requestAnimationFrame(step); }; rollT = requestAnimationFrame(step);
  }
  function setLayout(seg) {
    const b = document.body, on = setOn(), h = big(seg), wide = !h && WIDE.has(seg.key); b.classList.toggle('hero', h); b.classList.toggle('wide', wide); b.classList.toggle('back', on && lookBack(seg)); camcorder(on && lookBack(seg) ? seg.past : null); b.classList.toggle('house', on && seg.key === 'house'); b.classList.toggle('rdoff', on && (big(seg) || seg.key === 'house'));
    if (seg.key !== 'house') b.classList.remove('ar'); if (on) DeskSet.quiet(CALM ? quietFor(seg) : 0);
  }
  // From one screen to the next: what's on lifts away, the camera's already moving, and the next one lands
  // (the new screen goes in as it comes into view, so its entrance and its charts play once, where they can be seen)
  async function flyCut(seg, swap) {
    if (busy) return swap(); busy = true; document.body.classList.add('away'); M.sting('bump');
    try { await sleep(330); stopRecap(); /* (out of a film: until it's put away the stadium's still its, and wouldn't go anywhere) */ setScene(seg, true); await sleep(seg.key === 'house' ? 450 : 600); scenePlaced = seg; swap(); } finally { scenePlaced = null; document.body.classList.remove('away'); busy = false; }
  }
  let scenePlaced = null;
  // After a moment that had the whole picture, the camera goes back to a resting view -- but only if the show stays where it
  // is: the next screen is usually a second away, and it moves the camera itself. (Both was two cuts in a second.)
  // (after: what to clear away once the camera has left it.)
  let resting = null; const restCamera = (name, after) => { endRest(); const r = resting = { after }; r.t = setTimeout(() => { if (resting !== r) return; resting = null; if (setOn() && !filming) DeskSet.shot(name, { mix: !!after }); if (after) after(); }, 2200); };
  function endRest() { const r = resting; resting = null; if (r) clearTimeout(r.t); return r; } // (the show's moving the camera itself)
  // What stands on the field, and what there has to be for it to
  const stands = {
    field: (L, m) => (m.done || m.bowl || !m.away ? null : { put: { kind: 'field' }, head: 'The win chance', sub: `${T(L, m.home).name} vs ${T(L, m.away).name}`, line: `${T(L, m.wp >= 50 ? m.home : m.away).name} have ${pctText(Math.max(m.wp, 100 - m.wp))} of the field.` }),
    race: (L) => { const st = (L.standings || []).slice(0, 12); if (st.length < 4 || !st.some((r) => r.w) || bowlOn()) return null; const w = st.map((r) => r.w + (r.t || 0) / 2), lo = Math.min(...w), hi = Math.max(...w), n = st.length, top = T(L, st[0].id).name;
      return { put: { kind: 'race', rows: st.map((r, i) => { const s = setTeam(L, r.id); return { color: s.color, img: s.cut || s.logo, rec: `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`, v: hi > lo ? 0.92 * (w[i] - lo) / (hi - lo) + 0.08 * (1 - i / n) : 1 - i / n }; }) }, head: L.inSeason ? 'The standings' : 'How the season ended', sub: `${L.name} · the taller, the more wins`, line: L.inSeason ? `${top} lead the way.` : `${top} finished on top.` }; },
  };
  const standTurn = new Map(); // league -> whose turn it is
  const arView = (seg) => ({ race: ['arWL', 'arWR'], field: ['arFL', 'arFR'] })[seg.on] || ['arL', 'arR'];
  // (the win chance across the field is every other one)
  const STANDS = ['field', 'race', 'field', '']; function standNext(L, m) { if (DeskSet.calm && DeskSet.calm()) return ''; const k = standTurn.get(L.id) || 0; for (let i = 0; i < STANDS.length; i++) { const o = STANDS[(k + i) % STANDS.length]; if (!o || stands[o](L, m)) return o; } return ''; } // (its turn is only used up once it's been on: the show asks ahead)
  const houseGame = (L) => { const last = lastPick && lastPick.league === L.id && lastPick.seg.matchup ? lastPick.seg.matchup.id : currentSeg && currentSeg.matchup ? currentSeg.matchup.id : null, ok = gamesOf(L).filter((m) => m.id !== last && !(m.wp <= 2 || m.wp >= 98 && !m.done)); const br = (m) => (!m.bowl || m.bowl.live ? 0 : m.bowl.started ? 2 : 1); return ok.sort((a, b) => (isPlayoffM(L, b) - isPlayoffM(L, a)) || br(a) - br(b) || (a.bowl && !a.bowl.started && !b.bowl.started ? a.bowl.g.date - b.bowl.g.date : 0) || (houseSeen.get(L.id + a.id) || 0) - (houseSeen.get(L.id + b.id) || 0) || Math.abs(a.wp - 50) - Math.abs(b.wp - 50))[0] || (isChamp(L) && L.matchups.find((m) => isPlayoffM(L, m))) || null; };
  // If the page froze while the stadium was going up last time (it never said it was all right, and the tab was closed or loaded
  // again), this time the desk goes on without it, and for the next two hours. ?set=on tries it again.
  const setGuard = (() => {
    const KEY = 'deskSetTry', read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }, write = (v) => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch (e) { /* (private window) */ } };
    return { off() { const q = read(); if (!q) return false; if (q.off) { if (Date.now() < q.off) return true; write(null); return false; } if (Date.now() - q.at < 20 * 60000) { write({ off: Date.now() + 2 * 3600000 }); return true; } return false; }, clear: () => write(null),
      watch() { write({ at: Date.now() }); let last = performance.now(), worst = 0, ok = 0; const t = setInterval(() => { const n = performance.now(), gap = document.hidden ? 0 : n - last; last = n; worst = Math.max(worst, gap); if (gap < 2000) ok++; else ok = 0; if (ok >= 40) { clearInterval(t); removeEventListener('pagehide', bye); write(null); } }, 500), bye = () => { if (worst < 6000) write(null); }; addEventListener('pagehide', bye); } };
  })();
  async function startSet() {
    if (!window.DeskSet || params.get('set') === 'off' || PHONE) return; const forced = params.get('set') === 'on'; if (document.documentElement.dataset.lite && !forced) { const n = navigator.hardwareConcurrency || 8; if (n < 4 || /Mobile|iPhone|iPod/i.test(navigator.userAgent || '')) return; }
    if (forced) setGuard.clear(); else if (setGuard.off()) { console.warn('the stadium is left out: the page froze on it last time (?set=on to try again)'); return; } setGuard.watch();
    const h = document.createElement('div'); h.id = 'setHost'; h.setAttribute('aria-hidden', 'true'); $('tv').prepend(h); const off = () => { delete document.documentElement.dataset.set; document.body.classList.remove('hero', 'house', 'rdoff', 'away'); h.remove(); if (cur) applyStudio(cur); if (currentSeg) refreshSegment(); };
    if (window.DeskWeather) DeskWeather.start();
    if (window.DeskFx && DeskFx.party) DeskSet.festive(partyNow());
    setComing = true; const go = (tier) => DeskSet.start(h, { force: forced, still: reduceMotion(), tier }), lost = [];
    // The browser can take a page's 3D canvas away (too many open, the graphics card resetting, a laptop waking up). The
    // stadium goes straight back up, dark for a moment, with the show laid out as it was; only a browser that keeps losing
    // it gets the flat look.
    DeskSet.onstop = async (why) => {
      const now = Date.now(); while (lost.length && now - lost[0] > 10 * 60000) lost.shift(); if (why !== 'lost' || lost.push(now) > 5) return off(); setBack = true;
      for (const wait of [700, 3000, 10000]) { await sleep(wait); let ok = false; try { ok = await go(lost.length > 1 ? 3 : undefined); } catch (e) { /* (not yet) */ } if (ok) { setBack = false; setScene(currentSeg || { key: 'open' }, !!currentSeg); return; } }
      setBack = false; off();
    };
    let ok = false; try { ok = await go(document.documentElement.dataset.lite ? 2 : undefined); } finally { setComing = false; } if (!ok) { h.remove(); return; }
    document.documentElement.dataset.set = 'on'; setMood(0.4); if (cur) applyStudio(cur); refreshSegment(); if (currentSeg) { setLayout(currentSeg); setScene(currentSeg, true); } else setScene({ key: 'open' }, false); // (still in the open: the first matchup's stadium is behind it)
    const wx = () => { const n = window.DeskWeather && DeskSet.where && DeskSet.where(); if (n) DeskSet.weather(DeskWeather.of(n)); }; setInterval(snowCheck, 60000); setTimeout(snowCheck, 20000); if (M.weather) setInterval(() => { M.weather(document.hidden || !DeskSet.sound ? {} : DeskSet.sound()); }, 1500); /* (rain and wind, quietly, while the stadium's in the picture) */ wx(); // (it can change while we're there)
    readySoon(); setInterval(readySoon, 20000);
    setInterval(() => { if (setOn()) { if (!recapPlayer) wx(); DeskSet.hold(!!document.querySelector('#champFx.on, #kickFx.on, #kickFx.show, #champFx.show')); } }, 5000);
  }
  function showSegment(seg, animate) {
    if (animate) waitNext(false); if (!FILMS.has(seg.key) || animate) stopRecap();
    seg.leagueId = seg.leagueId || cur.id;
    const body = $('segBody');
    // Every score that has been on screen is remembered (per league), so cutting back to a
    // matchup later rolls up from the number viewers last saw, not just in-place refreshes.
    const pre = (seg.leagueId || '') + ':';
    body.querySelectorAll('[data-roll]').forEach((el) => { const v = parseFloat(el.textContent); if (isFinite(v)) shownScores.set((el.dataset.lg || currentSeg && currentSeg.leagueId || '') + ':' + el.dataset.roll, v); });
    currentSeg = seg; musicScene(); setTimeout(fitSoon, 60); setTimeout(fitSoon, 900);
    const big = seg.key === 'bigfield'; fvPin = big ? { L: seg.leagueId, m: seg.matchup.id } : null; if (big) bigFieldAt = Date.now();
    document.body.classList.toggle('bigf', big); if (animate) { setTimeout(renderSide, 60); setTimeout(renderSide, 750); } /* (and once the card has finished changing size, so the rundown holds only what fits) */ // (the side card goes with what's on)
    if (scenePlaced !== seg) setScene(seg, animate); setLayout(seg); // (before the content goes in: it's measured to fit)
    $('segLabel').textContent = seg.title;
    // A refresh with nothing new leaves the picture alone; one with news changes it in place: pictures already loaded are
    // carried over (they blinked), and nothing plays its entrance again.
    if (!animate && body.shown === seg.html && !/<canvas/.test(seg.html)) { setRim(seg); return; }
    const had = new Map(); if (!animate) body.querySelectorAll('img').forEach((im) => { if (im.complete && im.naturalWidth) had.set(im.getAttribute('src'), (had.get(im.getAttribute('src')) || []).concat(im)); });
    body.innerHTML = seg.html; body.shown = seg.html; dress(body, animate);
    if (!animate) {
      body.querySelectorAll('img').forEach((im) => { const o = (had.get(im.getAttribute('src')) || []).shift(); if (o) { for (const a of [...o.attributes]) if (a.name !== 'src') o.removeAttribute(a.name); for (const a of im.attributes) if (a.name !== 'src') o.setAttribute(a.name, a.value); im.replaceWith(o); } });
      settle(body);
    }
    setRim(seg);
    const prev = {};
    body.querySelectorAll('[data-roll]').forEach((el) => { el.dataset.lg = seg.leagueId; const v = shownScores.get(pre + el.dataset.roll); if (v != null) prev[el.dataset.roll] = v; });
    if (!animate) rollScores(body, prev);
    else if (Object.keys(prev).length) { // a fresh cut: hold the old numbers through the entrance, then roll
      body.querySelectorAll('[data-roll]').forEach((el) => { const v = prev[el.dataset.roll], to = parseFloat(el.textContent); if (v != null && isFinite(to) && Math.abs(to - v) >= 0.05) { el.dataset.to = el.textContent; el.textContent = v.toFixed((el.textContent.split('.')[1] || '').length); } });
      setTimeout(() => { body.querySelectorAll('[data-to]').forEach((el) => { el.textContent = el.dataset.to; delete el.dataset.to; }); rollScores(body, prev); }, 1100);
    }
    if (animate) { document.body.classList.remove('held'); body.classList.remove('seg-in', 'wait'); void body.offsetWidth; body.classList.add('seg-in'); sweep(); say(seg.line); }
    // On a refresh, draw charts right away so the old one never blinks out for a frame.
    body.classList.add('fit'); fitSegment(body); body.classList.remove('fit'); if (animate) countUp(body); // (measured where everything ends up, not on its way in)
    if (seg.after) { if (animate) requestAnimationFrame(() => seg.after(true)); else seg.after(false); }
    // remember where each game stood when the desk featured it (for "an hour ago we had them at...")
    if (animate && cur) { const ids = seg.matchup ? [seg.matchup.id] : seg.pinIds || []; for (const id of ids) { const m = cur.matchups.find((x) => x.id === id); if (m && !m.done) mentions.set(cur.id + ':' + m.id, { t: Date.now(), wp: m.wp }); } }
  }

  // one-time entrances under an element go straight to their end (the ones that loop carry on)
  function settle(el) { if (!el.getAnimations) return; for (const a of el.getAnimations({ subtree: true })) { if (a.effect && a.effect.target !== el && a.effect.getTiming().iterations !== Infinity) try { a.finish(); } catch (e) { /* (endless) */ } } }

  // Nothing on the stage gets cut off at the bottom: when a segment's content is taller than
  // the stage (a long team name wrapping, an extra situation tag, a big league), first shrink
  // its chart, then drop the last rows of its longest list, and only then scale it down a bit.
  const zoomTo = (body, z) => { body.style.zoom = z === 1 ? '' : z.toFixed(3); body.style.setProperty('--z', z.toFixed(3)); }; // (--z: its own edges stay where they are)
  function fitSegment(body) {
    const Z = zoomOf(); zoomTo(body, Z); body.style.paddingTop = '';
    // names that would end in "..." get a little smaller first (down to 78%), so a long
    // team name reads in full wherever it can
    for (const el of body.querySelectorAll('*')) {
      if (el.children.length > 3 || !el.textContent.trim() || el.scrollWidth <= el.clientWidth + 1) continue;
      const cs = getComputedStyle(el); if (cs.textOverflow !== 'ellipsis') continue;
      const fs0 = parseFloat(cs.fontSize);
      for (let f = fs0 - 1; f >= fs0 * 0.78 && el.scrollWidth > el.clientWidth + 1; f--) el.style.fontSize = f + 'px';
    }
    const over = () => body.scrollHeight - body.clientHeight;
    if (over() <= 1) return fillSegment(body);
    for (const c of body.querySelectorAll('canvas.chart')) {
      if (over() <= 1) break;
      const h = c.offsetHeight, nh = Math.max(110, h - over() - 2);
      if (nh < h) c.style.height = nh + 'px';
    }
    // a little smaller before anything's left out
    for (let k = 0.97; over() > 1 && k >= 0.8; k -= 0.03) zoomTo(body, Z * k);
    const ROW = '.pl, .prow, .an-row, .cl, .iq, .tm-row, .rec-row, tbody > tr, .scn, .gc-fp';
    for (let guard = 0; guard < 40 && over() > 1; guard++) {
      const lists = new Map();
      body.querySelectorAll(ROW).forEach((r) => { const p = r.parentElement; lists.set(p, (lists.get(p) || 0) + 1); });
      let best = null, n = 2; // never empty a list below two rows
      for (const [p, k] of lists) if (k > n) { best = p; n = k; }
      if (!best) break;
      const rows = [...best.children].filter((r) => r.matches(ROW)); rows[rows.length - 1].remove();
    }
    if (over() > 1) zoomTo(body, Z * 0.8 * Math.max(0.85, (body.clientHeight - 2) / body.scrollHeight));
  }

  // ...and nothing sits small at the top of an empty screen: content that leaves a fifth of the stage blank is scaled up
  // as far as it fits (no name cut short, nothing past the edge), and what's left over is shared above and below
  const NO_FILL = new Set(['weather', 'snowfall', 'twclock', 'twset', 'twroad', 'twmet', 'twkeys', 'seasonfilm', 'awardsnight', 'house', 'payoff', 'tdround', 'lead', 'second', 'third', 'leadwp', 'leadwho', 'leadnext', 'bigfield', 'recap', 'crewflight', 'bracket', 'champion', 'champLive']);
  function fillSegment(body) {
    const Z = zoomOf(); body.style.paddingTop = ''; if (!currentSeg || NO_FILL.has(currentSeg.key) || !body.children.length) return;
    const pad = 0, used = () => Math.max(...[...body.children].map((c) => c.offsetTop + c.offsetHeight)) - pad, room = () => body.clientHeight - 4;
    if (used() <= 0 || used() / room() > 0.8) return;
    const cut = () => [...body.querySelectorAll('*')].filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible').length, cut0 = cut(), wide = () => body.scrollWidth > body.clientWidth + 1;
    // (and no bar squeezed to a stub by the fixed-width columns around it)
    const bars = [...body.querySelectorAll('[class*="bar"]')].map((el) => ({ el, w: el.offsetWidth })).filter((b) => b.w > 80), thin = (z) => bars.some((b) => b.el.offsetWidth * z < b.w * 0.8);
    for (let z = Math.min(1.5, Math.floor(room() / used() * 20) / 20); z >= 1.1; z -= 0.05) { zoomTo(body, Z * z); if (over2() || wide() || thin(z) || cut() > cut0) { zoomTo(body, Z); continue; } break; }
    const gap = room() - used(); if (gap > 40) body.style.paddingTop = Math.round(Math.min(48, gap * 0.25)) + 'px';
    function over2() { return body.scrollHeight > body.clientHeight + 1 || used() > room(); }
  }

  // ---- the cold open: the day's first load starts with ten seconds of "here's what's at stake"
  // (and again 20 minutes before a game day's first kickoff, if the desk's been on: opening)
  async function coldOpen(opening) {
    const el = $('coldOpen'); if (!el || !cur || reduceMotion() || params.get('kickoff')) return;
    const day = DTF('en-US', { timeZone: 'America/New_York', weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    try { if (!opening && localStorage.getItem('deskColdOpen') === day) return; localStorage.setItem('deskColdOpen', day); } catch (e) { return; }
    const Ls = leagues.filter((L) => L.matchups.length); if (!Ls.length) return;
    const lines = [], liveNow = D.nfl.games.filter((g) => g.state === 'in').length;
    // in the playoffs, what each round is for comes first
    for (const L of Ls) { const br = bracketOf(L), rd = br && br.curRound; if (!playoffPairs(L) || !rd) continue; const ms = L.matchups.filter((m) => isPlayoffM(L, m) && !m.done); if (!ms.length) continue; const nr = br.rounds[rd.index + 1], leg = rd.weeks.length > 1 ? ` (week ${rd.weeks.indexOf(L.week) + 1} of ${rd.weeks.length})` : '';
      lines.push(ms.length === 1 ? `<b>${esc(shortName(L))} ${esc(rd.name.toLowerCase())}</b>${leg}: ${esc(T(L, ms[0].home).name)} vs ${esc(T(L, ms[0].away).name)}` : `<b>${esc(shortName(L))} ${esc(rd.name.toLowerCase())}</b>: ${ms.length} games${nr ? `, winners to the ${esc(nr.name.toLowerCase())}` : ''}`); }
    // the closest game on the board (live: by win %, before kickoff: by the pregame line)
    const all = Ls.flatMap((L) => L.matchups.filter((m) => !m.done && (!playoffPairs(L) || isPlayoffM(L, m))).map((m) => ({ L, m, p: m.wp })));
    const close = all.sort((a, b) => Math.abs(a.p - 50) - Math.abs(b.p - 50))[0];
    if (close) lines.push(`<b>${esc(T(close.L, close.m.home).name)}</b> vs <b>${esc(T(close.L, close.m.away).name)}</b>: ${Math.abs(close.p - 50) < 4 ? 'a coin flip' : `${Math.round(Math.max(close.p, 100 - close.p))}–${Math.round(Math.min(close.p, 100 - close.p))}`}`);
    // the biggest playoff stakes this week
    let st = null; for (const L of Ls) if (!fieldSet(L)) for (const [id, o] of L.odds || []) if (o.ifWin != null && o.ifLose != null && L.teams[id] && (!st || o.ifWin - o.ifLose > st.d)) st = { L, id, o, d: o.ifWin - o.ifLose };
    if (st && st.d >= 0.15) lines.push(`<b>${esc(T(st.L, st.id).name)}</b>: ${pctText(st.o.ifWin * 100)} to make the playoffs with a win, ${pctText(st.o.ifLose * 100)} with a loss`);
    // the NFL slate
    const today = D.nfl.games.filter((g) => g.state !== 'post' && g.date - Date.now() < 14 * 3600000);
    if (liveNow) lines.push(`<b>${liveNow} NFL game${liveNow === 1 ? '' : 's'}</b> on right now`);
    else if (today.length) { const k = DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(today[0].date)); lines.push(`<b>${today.length} NFL game${today.length === 1 ? '' : 's'}</b> today, starting at ${esc(k)}`); }
    if (!lines.length) return;
    const pro = voice(cur) === 'pro';
    el.querySelector('.co-day').textContent = `${day.split(',')[0].toUpperCase()} · WEEK ${cur.week}`;
    el.querySelector('.co-title').textContent = liveNow ? (pro ? 'WE\u2019RE LIVE' : 'GAME ON') : (pro ? 'HERE\u2019S WHAT\u2019S AT STAKE' : 'HERE\u2019S THE DEAL');
    el.querySelector('.co-lines').innerHTML = lines.slice(0, 4).map((x, i) => `<div style="animation-delay:${2.3 + i * 0.8}s">${x}</div>`).join('');
    busy = true; el.classList.remove('out'); el.classList.add('show'); M.sting('open'); if (setOn()) { DeskSet.quiet(0); DeskSet.shot('blimp'); };
    say(pro ? `Good ${(() => { const h = Number(DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date())); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'; })()}, and welcome in. Here's what's at stake.` : 'Hey hey! Pull up a chair, here\u2019s what\u2019s going on.');
    await sleep(10000);
    el.classList.add('out'); await sleep(700); el.classList.remove('show', 'out'); busy = false; if (setOn() && currentSeg) setScene(currentSeg, true);
  }
  // ---- the bumper between segments
  async function bumper(seg, swap) {
    const b = $('bump'); if (!b || reduceMotion()) return swap();
    b.querySelector('b').textContent = seg.title || ''; b.querySelector('small').textContent = cur ? shortName(cur) + ' ' + (modeName(cur.studio) || showName(cur)) : '';
    b.classList.remove('out'); void b.offsetWidth; b.classList.add('in'); M.sting('bump');
    await sleep(520); swap(); await sleep(480);
    b.classList.add('out'); await sleep(460); b.classList.remove('in', 'out');
  }
  const STORY_NEXT = new Set(['leadwp', 'leadwho', 'leadnext']), TITLE_SEGS = new Set(['tale', 'champLive']); let swaps = 0, lastPick = null; // (swaps: capped for one slot, so it can never go round in circles)
  async function nextSegment() {
    clearTimeout(segTimer);
    if (busy) { segTimer = setTimeout(nextSegment, 1500); return; }
    cutBack = null;
    { const other = lock === 'auto' && !endgameOf(cur) ? leagues.find((L) => L !== cur && L.year && !sidelined(L) && endgameOf(L)) : null; // (the other league's down to its final minutes and this one isn't: over there)
      if (other && Date.now() - lastHandoffAt > 120000) { const late = owedFor(other); if (await handoff(other, late.length ? { held: true } : undefined)) { if (late.length) playTds([], late); return; } }
      const h = holdSegment(); if (h) { lastPick = { league: cur.id, seg: h }; showSegment(h, !(currentSeg && currentSeg.hold && currentSeg.key === h.key)); /* (the same screen again just updates) */ segStarted = Date.now(); segDur = h.dur; segTimer = setTimeout(nextSegment, h.dur); return; } }
    if (segIdx >= segPlan.length) {
      // Block finished: a commercial break now and then, then throw it over to the other studio.
      const hadAd = Math.random() < 0.6 && await commercialBreak();
      const other = lock === 'auto' ? leagues.find((L) => L !== cur && L.year && !sidelined(L)) : null;
      const late = other ? owedFor(other) : []; // (touchdowns it had while the show was over here: those first)
      if (other && await handoff(other, late.length ? { fromAd: hadAd, held: true } : { fromAd: hadAd, intro: true })) {
        if (late.length) return void playTds([], late);
        // The new studio's first segment is already on screen and timed.
        if (phaseOf(cur) === 'championship') { clearTimeout(segTimer); await champIntro(cur); segStarted = Date.now(); segTimer = setTimeout(nextSegment, segDur); }
        return;
      }
      storyTurn.set(cur.id, (storyTurn.get(cur.id) || 0) + 1); segPlan = planFor(cur); segIdx = 0;
      if (!segPlan.length) { showSegment({ title: 'Studio', html: `<div class="empty-seg">No games this week yet.</div>`, line: 'Stand by.' }, true); segTimer = setTimeout(nextSegment, 20000); return; }
    }
    if (segIdx === 0 && phaseOf(cur) === 'championship') await champIntro(cur);
    if (bowlOn() && DeskBowl.ready && SITES && SITES.due(cur)) { const L = cur; await SITES.show(L); clearTimeout(segTimer); if (L !== cur) return void (segTimer = setTimeout(nextSegment, 500)); segPlan = segPlan.filter((k, i) => i < segIdx || k !== 'bowlsites'); segPlan.splice(segIdx, 0, 'bowlsites'); }
    if (setOn() && ++sinceHouse > 6 && !STORY_NEXT.has(segPlan[segIdx]) && Date.now() - houseAt > 110000) { sinceHouse = 0; houseAt = Date.now(); segPlan.splice(segIdx, 0, 'house'); }
    // (between games and between weeks: an old tape every so often, a couple of moments off it back to back)
    if (!STORY_NEXT.has(segPlan[segIdx]) && segPlan[segIdx] !== 'flashback' && tapeDue(cur)) { segPlan = segPlan.filter((k, i) => i < segIdx || k !== 'flashback'); segPlan.splice(segIdx, 0, ...Array(Math.min(2, tapes(cur).length)).fill('flashback')); }
    const key = segPlan[segIdx++];
    const seg = SEGMENTS[key](cur), prevSeg = lastPick && lastPick.league === cur.id ? lastPick.seg : currentSeg; // (the last one picked: what's on screen lags while a transition plays)
    if (!seg) return nextSegment();
    // the same matchup never comes up twice running (the lead story's own follow-up screens aside): something else
    // from the block goes first, or if nothing's left to go between, it sits this one out
    const gameOf = (x) => (x && x.matchup ? x.leagueId === undefined || x.leagueId === cur.id ? x.matchup.id : null : x && TITLE_SEGS.has(x.key) ? 'title' : null), titleId = isChamp(cur) ? (SEGMENTS.champLive(cur) || {}).matchup : null;
    const same = (a, b) => { const f = (v) => (v === 'title' && titleId ? titleId.id : v), x = f(gameOf(a)), y = f(gameOf(b)); return x != null && x === y; };
    if (!STORY_NEXT.has(key) && key !== 'bigfield' && !(key === 'house' && isChamp(cur)) && prevSeg && swaps < 16 && same(prevSeg, seg)) {
      swaps++;
      const j = segPlan.findIndex((k, i) => i >= segIdx && !STORY_NEXT.has(k) && k !== key && k !== 'spotlight' && k !== 'whip' && /* (those pick a game each time they're built) */ (() => { const x = SEGMENTS[k](cur); return x && !same(prevSeg, x); })());
      if (j > 0) { const [k] = segPlan.splice(j, 1); segPlan.splice(segIdx - 1, 0, k); segIdx--; } // (that one now, this one after it)
      return nextSegment(); // (nothing left to go between: it's skipped, and the block ends if that was the last)
    }
    swaps = 0; lastPick = { league: cur.id, seg };
    if (quietNow(cur) && QUIET_EXTRA.includes(key) && !seg._quiet) { seg._quiet = true; seg.dur = Math.round(seg.dur * 1.15); } // (quiet times: a little longer with the stories)
    let bumped = false;
    if ((key === 'spotlight' || key === 'champLive') && seg.matchup && Date.now() - lastBumper > 4 * 60 * 1000) { lastBumper = Date.now(); bumped = true; await logoBumper(cur, seg.matchup, key === 'champLive'); }
    const pc = REPLAYS.has(key) || /^champ/.test(key) ? 1 : paceNow(), quickCut = pc < 0.8; if (pc !== 1) seg.dur = Math.max(8000, Math.round(seg.dur * pc)); // (quicker with a lot going on, straight cuts too; longer looks when it's quiet)
    // the doors: always into a featured game (unless the cinematic just played), now and then elsewhere
    const pair = seg.matchup ? [seg.matchup.home, seg.matchup.away] : seg.teamId ? [seg.teamId] : null;
    if (quickCut || key === 'bigfield' || (seg.story && !['lead', 'second', 'third'].includes(key))) showSegment(seg, true); // (one story, one flow: its next screen cuts straight in)
    else if (!bumped && !busy && !REPLAYS.has(key) && !['second', 'third'].includes(key) && !setOn() && (seg.matchup || Math.random() < 0.3)) await doors(cur, pair, () => showSegment(seg, true)); // (a time-lapse cuts straight in: behind the doors its first seconds were hidden)
    else if (!bumped && currentSeg && setOn() && !REPLAYS.has(key)) await flyCut(seg, () => showSegment(seg, true));
    else if (!bumped && currentSeg && !REPLAYS.has(key)) await bumper(seg, () => showSegment(seg, true)); // (between segments: a quick bumper with its title)
    else showSegment(seg, true);
    prepareUpcoming3D();
    segStarted = Date.now(); segDur = seg.dur;
    segTimer = setTimeout(nextSegment, seg.dur);
  }

  // ------------------------------------------------------------------ commercial break
  // Something real to build an ad around: a rematch, the week's biggest game, a comeback,
  // an injured starter, points left on a bench, the top or bottom of the table, or a rout.
  // Most breaks use one (in random order); the rest fall back to the generic gags.
  const adsUsed = new Map();
  function adStory(L) {
    if (Math.random() < 0.25) return null;
    const out = [], nm = (id) => T(L, id).name, st = L.standings || [];
    const prior = new Map(); // earlier meetings this season: "a|b" -> {winner, ws, ls}
    {
      const latest = new Map(); // week|matchup|team -> newest row
      for (const r of L.summary || []) { if (r.week >= L.week) continue; const k = r.week + '|' + r.matchup_id + '|' + r.team_id, e = latest.get(k); if (!e || r.ts > e.ts) latest.set(k, r); }
      const games = new Map(); for (const r of latest.values()) { const k = r.week + '|' + r.matchup_id; games.set(k, (games.get(k) || []).concat([r])); }
      for (const g of games.values()) if (g.length === 2 && g[0].all_starters_done && g[1].all_starters_done) {
        const [a, b] = g, sa = Number(a.actual_score), sb2 = Number(b.actual_score);
        prior.set([a.team_id, b.team_id].sort().join('|'), { w: sa >= sb2 ? a.team_id : b.team_id, ws: Math.max(sa, sb2), ls: Math.min(sa, sb2) });
      }
    }
    for (const m of L.matchups) {
      const pr = prior.get([m.home, m.away].sort().join('|'));
      if (pr) out.push({ kind: 'rematch', vars: { A: nm(m.home), B: nm(m.away), WAS: `${nm(pr.w)} won ${fmt(pr.ws)}-${fmt(pr.ls)}` } });
      if (!m.done) { const lead = m.wp >= 50 ? m.home : m.away, low = Math.min(...(m.series || []).map((p) => (lead === m.home ? p.wp : 100 - p.wp)), 100); if (low <= 30 && Math.max(m.wp, 100 - m.wp) >= 60) out.push({ kind: 'comeback', vars: { A: nm(lead), B: nm(lead === m.home ? m.away : m.home), LOW: Math.round(low) } }); }
      if (Math.abs(m.hs - m.as) >= 40) out.push({ kind: 'rout', vars: { A: nm(m.hs > m.as ? m.home : m.away), B: nm(m.hs > m.as ? m.away : m.home), M: fmt(gapOf(m.hs, m.as)) } });
    }
    if (st.length >= 4) { const rank = new Map(st.map((r) => [r.id, r.rank])); const big = L.matchups.slice().sort((a, b) => (rank.get(a.home) + rank.get(a.away)) - (rank.get(b.home) + rank.get(b.away)))[0]; if (big) out.push({ kind: 'bigGame', vars: { A: nm(big.home), B: nm(big.away) } }); out.push({ kind: 'top', vars: { A: nm(st[0].id) } }, { kind: 'cellar', vars: { A: nm(st[st.length - 1].id) } }); }
    for (const [tid, ps] of L.lineups) for (const p of ps) {
      if (!p.bench && p.inj && /OUT|INJURY_RESERVE|DOUBTFUL/.test(p.inj)) out.push({ kind: 'injury', vars: { A: nm(tid), P: p.n } });
      if (p.bench && p.pts >= 18) out.push({ kind: 'bench', vars: { A: nm(tid), P: p.n, PTS: fmt(p.pts) } });
    }
    if (!out.length) return null;
    // least-used kind first, so the breaks rotate through the storylines
    out.sort((a, b) => (adsUsed.get(a.kind) || 0) - (adsUsed.get(b.kind) || 0) || Math.random() - 0.5);
    adsUsed.set(out[0].kind, (adsUsed.get(out[0].kind) || 0) + 1);
    return out[0];
  }
  // The commercial, filmed in the stadium of the team it's about: the product comes up on a stage at midfield, the
  // boards all round change to its name, and it ends on the joke in small print.
  // Between a film and whatever's next, the stadium has the picture: the screen that was up before doesn't come back for a moment.
  let waitT = 0; const waitNext = (on) => { clearTimeout(waitT); document.body.classList.toggle('waitnext', on); if (on) waitT = setTimeout(() => waitNext(false), 12000); };
  async function adFilm(L, ad, tid) {
    if (!filmOk() || filming || tid == null || !L.teams[tid]) return false; const el = $('logo3d'), root = document.body, q = (c) => el.querySelector(c), box = q('.l3-text'), sky = skyNow(L, tid), t0 = q('.l3-t');
    const put = (k, t, s2) => { box.style.setProperty('--c', T(L, tid).color); q('.l3-i').textContent = ''; q('.l3-k').textContent = k; t0.textContent = t; q('.l3-s').textContent = s2 || ''; box.classList.remove('swap', 'gone'); void box.offsetWidth; box.classList.add('swap'); };
    const next = async (shotName, o, k, t, s2) => { box.classList.add('gone'); await sleep(220); DeskSet.shot(shotName, o); put(k, t, s2); };
    filming = true; sceneSeg = null; DeskSet.graphics(null); root.classList.add('film', 'adfilm'); el.classList.add('show', 'live'); box.classList.add('gone'); DeskSet.quiet(0); DeskSet.emblems(false); DeskSet.tense(false); let up = false, played = false;
    try {
      await DeskSet.game({ ...alone(L, tid), sky: sky.sky, am: sky.am, wx: wxAt(L, tid), warm: L.studio !== 'pro', arrive: 'adIn', prep: async () => { up = await DeskSet.advert({ brand: ad.brand, tag: ad.tag }); } });
      if (!up) { if (!await DeskSet.advert({ brand: ad.brand, tag: ad.tag })) return false; DeskSet.shot('adIn', { cut: true }); } /* (already there: it went up before the stadium was shown) */ M.sting('jingle'); const k = L.studio === 'pro' ? 'Paid programming' : 'And now a word from';
      if (D.nfl.games.some((g) => g.state === 'in')) { await sleep(400); put(k, ad.brand, ad.tag); await sleep(3000); await next('adEnd', { mix: true }, ad.brand, ad.tag, ad.fine); await sleep(4200); setAir = { L: L.id, m: null, t: tid }; return (played = true); } /* (games on: the short cut, so a touchdown never waits long) */ await sleep(900); put(k, ad.brand, ''); await sleep(3600); await next('adTurn', { mix: true }, ad.brand, ad.tag, ''); await sleep(4200); box.classList.add('gone'); await sleep(200); box.classList.add('adbody'); await next('adNear', { mix: true }, ad.brand, '', ad.body); await sleep(Math.max(5200, ad.body.length * 52)); box.classList.add('gone'); await sleep(200); box.classList.remove('adbody'); await next('adEnd', { mix: true }, ad.tag, ad.brand, ad.fine); await sleep(4400); setAir = { L: L.id, m: null, t: tid };
      return (played = true);
    } catch (e) { console.warn('ad film', e); return false; } finally { filming = false; filmEnd = Date.now(); if (played) waitNext(true); restCamera('upper', () => DeskSet.advert(null)); el.classList.remove('show', 'live'); box.classList.remove('swap', 'gone', 'adbody'); t0.textContent = q('.l3-s').textContent = q('.l3-k').textContent = ''; root.classList.remove('film', 'adfilm'); if (!played && currentSeg) setLayout(currentSeg); }
  }
  async function commercialBreak() {
    if (busy) return false;
    busy = true;
    const L = cur, st = L.standings || [];
    const worst = st.length ? st[st.length - 1].id : null, best = st.length ? st[0].id : null;
    const ids = Object.keys(L.teams);
    const pick = () => ids[Math.floor(Math.random() * ids.length)];
    let star = 'Josh Allen';
    for (const ps of L.lineups.values()) for (const p of ps) if (!p.bench && p.pts > 15 && Math.random() < 0.3) star = p.n;
    const hol = window.DeskFx && DeskFx.party ? DeskFx.party() : null, holiday = hol && hol.big && Math.random() < 0.45 ? hol.kind : '', story = holiday ? null : adStory(L), about = worst || pick(), other = best || pick();
    const ad = story ? Lines.commercial(L.studio, Object.assign({ L: L.name }, story.vars), story.kind)
      : Lines.commercial(L.studio, { A: T(L, about).name, B: T(L, other).name, L: L.name, P: star, holiday });
    const prevSeg = currentSeg;
    stopRecap();
    if (filmOk() && !filming) { const named = story && ids.find((id) => T(L, id).name === story.vars.A); let ok = false; try { ok = await adFilm(L, ad, named || about); } finally { busy = false; } if (ok) return true; busy = true; }
    $('segLabel').textContent = L.studio === 'pro' ? 'A word from our sponsors' : 'Commercial break!';
    const body = $('segBody'); body.shown = null;
    setRim(null); sweep(); document.body.classList.remove('hero', 'house', 'back'); document.body.classList.add('wide');
    body.innerHTML = `<div class="ad"><div class="ad-k">${L.studio === 'pro' ? 'Paid programming' : 'And now a word from\u2026'}</div><div class="ad-brand">${esc(ad.brand)}</div><div class="ad-tag">${esc(ad.tag)}</div><div class="ad-body">${esc(ad.body)}</div><div class="ad-fine">${esc(ad.fine)}</div></div>`;
    body.classList.remove('seg-in'); void body.offsetWidth; body.classList.add('seg-in');
    M.sting('jingle');
    say(ad.brand + ' \u2014 ' + ad.tag);
    await sleep(12000);
    currentSeg = prevSeg;
    busy = false;
    return true;
  }

  // Lite 3D (phones): build just the emblems the next cinematic could use --
  // the two games the spotlight rotates between, or the two finalists.
  function prepareUpcoming3D() {
    const L = cur; if (!L) return;
    const br = phaseOf(L) === 'championship' ? bracketOf(L) : null;
    const ids = br && br.final && br.final.a ? [br.final.a, br.final.b]
      : L.matchups.slice().sort((a, b) => drama(b) - drama(a)).slice(0, 2).flatMap((m) => [m.home, m.away]);
    const ts = ids.filter(Boolean).map((id) => T3(L, id));
    if (window.Cine && Cine.ready && !PHONE && !filmOk()) Cine.preload(ts); // set cinematics: start fetching the clips (phones: fetched when played)
    const missing = ts.filter((t) => !(window.Cine && Cine.has('versus', [t])));
    if (missing.length && window.Logo3D && Logo3D.supported() && !Logo3D.preloadAll()) Logo3D.prepare(missing).catch(() => {});
  }

  // ------------------------------------------------------------------ 3D logo bumper
  // A few seconds of the two teams' logos as 3D chrome emblems before a spotlight game.
  // ------------------------------------------------------------------ the doors
  // A FOX-style wipe: two panels in the teams' colors, each carrying the team's 3D
  // emblem, slam shut from both sides, hold a beat, and open on the next segment.
  async function doors(L, ids, swap) {
    const el = $('doors'); if (!el || busy) { swap(); return; }
    const all = Object.keys(L.teams), pick = () => all[Math.floor(Math.random() * all.length)];
    let [a, b] = ids || []; if (!a) a = pick(); if (!b) { b = pick(); for (let k = 0; k < 6 && b === a; k++) b = pick(); }
    const side = (id, cls) => {
      const t = T(L, id), t3 = T3(L, id), cut = window.Cine && Cine.ready && Cine.clipOf ? (cls === 'l' && Cine.clipOf(t3, 'cutoutL')) || Cine.clipOf(t3, 'cutout') : null; // left door: the emblem turned the other way, so the pair faces in /\
      return `<div class="dr ${cls}" style="--c:${esc(t.color)}"><div class="dr-stripes"></div><div class="dr-glow"></div>${cut ? `<div class="dr-halo"></div><img class="dr-cut" src="${esc(cut)}" alt="" decoding="sync">` : `<div class="dr-emb">${icon(t)}</div>`}</div>`;
    };
    busy = true;
    el.innerHTML = side(a, 'l') + side(b, 'r') + `<div class="dr-flash"></div><div class="dr-seam"></div><div class="dr-badge">${esc(L.studio === 'pro' ? shortName(L).toUpperCase() : shortName(L))}</div>`;
    el.className = 'on'; void el.offsetWidth;
    // the 3D emblem cut-outs load before the doors move (they're small, and cached after the first time)
    await Promise.all([...el.querySelectorAll('img.dr-cut')].map((im) => Promise.race([im.decode ? im.decode().catch(() => {}) : null, sleep(900)]))); // decoded, not just loaded: nothing pops in mid-slide
    M.sting('handoff');
    el.classList.add('close'); await sleep(520);
    el.classList.add('hit'); swap(); await sleep(620);
    el.classList.remove('close', 'hit'); el.classList.add('open'); await sleep(560);
    el.className = ''; el.innerHTML = '';
    busy = false;
  }
  let lastBumper = 0;
  // a bowl's kickoff, and its own opening: the stadium it was given (or both teams' own, for a home bowl), then down into it. Once a day for each.
  const bowlWhen = (b) => DTF('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(b.g.date)).replace(':00', '') + ' ET';
  const bowlFilmed = new Map(), bowlFilmDue = (L, m) => filmOk() && !m.done && Date.now() - (bowlFilmed.get(L.id + m.id) || 0) > 20 * 3600000;
  async function bowlFilm(L, m) {
    if (busy || !filmOk() || filming || L !== cur) return; busy = true; bowlFilmed.set(L.id + m.id, Date.now()); M.sting('champIntro');
    try { await film(L, { home: m.home, away: m.away, m }, { k: `${bowlName(L, m.bowl)} · ${m.bowl.g.away.name} at ${m.bowl.g.home.name}`, end: begun(L, m) ? 'On now' : bowlWhen(m.bowl) }); } finally { busy = false; clearTimeout(segTimer); segTimer = setTimeout(nextSegment, 11000); }
  }
  // the season's trophy, handed over in the champion's stadium after the Super Bowl (once on this device; a round's bowl gets its own screen)
  const bowlQ = [], bowlSeen = () => { try { return new Set(JSON.parse(localStorage.getItem('deskBowlWon') || '[]')); } catch (e) { return new Set(); } };
  function bowlCheck() {
    if (!bowlOn() || !DeskBowl.ready) return; const seen = bowlSeen(), n = seen.size;
    for (const L of leagues) { const b = DeskBowl.champion(L), k = [DeskBowl.yearFor(L), L.id, 'champ'].join('|'); if (!b || seen.has(k)) continue; seen.add(k); if (Math.abs(Date.now() - b.end) < 12 * 3600000) bowlQ.push({ L, id: b.id, at: Date.now() }); }
    if (seen.size !== n) try { localStorage.setItem('deskBowlWon', JSON.stringify([...seen].slice(-80))); } catch (e) { /* (it may show again next time) */ }
  }
  async function bowlTrophy(L, m) {
    busy = true; try { M.sting('champion'); await finalStamp(L, m, m.bowl.win.tid); } catch (e) { console.warn('bowl trophy', e); } finally { busy = false; }
    const s = SEGMENTS.bowlchamp(L); if (s && L === cur) { showSegment(s, true); clearTimeout(segTimer); segTimer = setTimeout(nextSegment, s.dur); }
  }
  // a night's own screen: the stadium, the two featured teams, and what the game is worth to them
  function bowlHouse(L, m, keep) {
    const b = m.bowl, h = T(L, m.home), a = T(L, m.away), pro = voice(L) === 'pro', beg = b.started, side = (t, x, cls) => `<div class="hse-t ${cls}" style="--c:${esc(t.color)}">${icon(t)}<div><b>${esc(t.name)}</b><em>${x.n} player${x.n === 1 ? '' : 's'} in it · ${fmt(x.tot)} total</em></div><strong${beg ? ` data-roll="hs${m.id}${cls}"` : ''}>${beg ? fmt(x.pts) : x.n}</strong></div>`;
    const html = `<div class="hse"><div class="hse-top"><small>${esc(`${b.fin ? 'Final' : b.live ? 'Live' : bowlWhen(b)} · ${b.g.away.abbr}${beg ? ' ' + b.g.away.score : ''} at ${b.g.home.abbr}${beg ? ' ' + b.g.home.score : ''}${b.site ? ` · ${b.homeBowl ? 'Home bowl' : siteText(L, b)}` : ''}`)}</small><b>${esc(bowlName(L, b))}</b></div><div class="hse-row">${side(h, b.a, 'l')}${side(a, b.b, 'r')}</div></div>`;
    const open = !keep && bowlFilmDue(L, m), up = b.b.pts > b.a.pts ? [a, b.b] : [h, b.a], st = up[1].best;
    return { key: 'house', matchup: m, rim: null, title: pro ? 'Bowl night' : 'It’s bowl night!', html, dur: open ? 40000 : 13000, line: beg && up[1].pts > 0 ? `${up[0].name} ${b.fin ? 'got' : 'have'} ${fmt(up[1].pts)} from this one${st ? `, ${fmt(st.pts)} of it from ${st.p.n}` : ''}.` : `${b.g.away.name} at ${b.g.home.name}, ${b.site ? siteText(L, b) : `in ${h.name}${/s$/.test(h.name) ? '’' : '’s'} house`}.`, after(first) { if (!first) return; houseSeen.set(L.id + m.id, Date.now()); if (open) bowlFilm(L, m); } };
  }
  // a touchdown for one of ours, in bowl season: seen on the live scoreboard, and celebrated at that team's own stadium
  let bowlTdAt = 0;
  function bowlTd() {
    if (!bowlOn() || !rxQ.length) return false; const now = Date.now(); for (let i = rxQ.length - 1; i >= 0; i--) if (now - rxQ[i].at > 90000) rxQ.splice(i, 1);
    if (now - bowlTdAt < 45000 || reduceMotion()) return false; const i = rxQ.findIndex((x) => x.who.some((w) => w.L === cur)); if (i < 0) return false; const x = rxQ.splice(i, 1)[0], ws = x.who.filter((w) => w.L === cur), first = ws.find((w) => w.p.pos !== 'QB') || ws[0]; bowlTdAt = now;
    (async () => { busy = true; try { await tdTakeover({ L: cur, scorers: [{ teamId: first.teamId }], players: [{ name: first.p.n, id: first.p.id, pid: first.p.id, pos: first.p.pos, pro: first.p.tm }], line: `${first.p.n} scores for ${T(cur, first.teamId).name}.` }); } catch (e) { console.warn('bowl touchdown', e); } finally { busy = false; } })(); return true;
  }
  async function logoBumper(L, m, title) {
    if (!busy && filmOk()) { busy = true; M.sting('handoff'); const pro = L.studio === 'pro', up = m.wp >= 50 ? m.home : m.away; try { return void await film(L, { home: m.home, away: m.away, m }, { k: title ? (pro ? 'The Championship' : 'The Big Game') : (pro ? 'Spotlight game' : 'The big one'), end: m.done ? 'Final' : `${T(L, up).name} ${pctText(Math.max(m.wp, 100 - m.wp))} to win` }); } finally { busy = false; } }
    if (setOn() || setComing) return; // (the films made before there were stadiums are only for where there aren't any)
    const pairT = [T3(L, m.home), T3(L, m.away)];
    const cine = window.Cine && Cine.has('versus', pairT); // the pre-rendered set cinematics
    if (busy || (!cine && !(window.Logo3D && Logo3D.supported()))) return;
    busy = true;
    const h = T(L, m.home), a = T(L, m.away), el = $('logo3d'), pro = L.studio === 'pro';
    el.querySelector('.l3-k').textContent = title ? (pro ? 'The Championship' : 'The Big Game') : (pro ? 'Spotlight game' : 'The big one');
    el.querySelector('.l3-t').textContent = `${h.name}  vs  ${a.name}`;
    el.classList.add('show');
    M.sting('handoff');
    // The caption follows the shots: each team's name on its close-up, then the matchup on the wide.
    const captions = [h.name, a.name, `${h.name}  vs  ${a.name}`], tEl = el.querySelector('.l3-t'), box = el.querySelector('.l3-text');
    const onShot = (i, c) => { const txt = captions[c] || captions[2]; if (tEl.textContent === txt) return; tEl.textContent = txt; tEl.style.color = c === 0 ? h.color : c === 1 ? a.color : ''; box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap'); };
    try { if (!(cine && await Cine.play(el, { mode: 'versus', teams: pairT, onShot })) && window.Logo3D && Logo3D.supported()) await Logo3D.play(el, { mode: 'versus', teams: pairT, ms: 9000, onShot }); } catch (e) { /* flat look */ }
    tEl.style.color = ''; box.classList.remove('swap');
    el.classList.remove('show');
    busy = false;
  }

  // ------------------------------------------------------------------ championship takeovers
  const champIntroAt = new Map();
  async function champIntro(L) {
    const br = bracketOf(L); if (!br || !br.final || !br.final.a || !br.final.b) return;
    if (Date.now() - (champIntroAt.get(L.id) || 0) < 25 * 60 * 1000) return; // at most every 25 minutes per studio
    champIntroAt.set(L.id, Date.now());
    busy = true; stopRecap();
    const a = T(L, br.final.a), b = T(L, br.final.b), pro = L.studio === 'pro';
    if (filmOk()) { // (the title game gets the film too, with its own words)
      const m = L.matchups.find((x) => (x.home === br.final.a && x.away === br.final.b) || (x.home === br.final.b && x.away === br.final.a)) || null, wks = br.final.weeks;
      M.sting('champIntro'); say(pro ? `This is it. ${a.name} and ${b.name}, for the ${L.year} ${L.name} championship.` : `It all comes down to this: ${a.name} vs ${b.name} for the title!`);
      try { lastBumper = Date.now(); if (await film(L, { home: m ? m.home : br.final.a, away: m ? m.away : br.final.b, m }, { k: `${L.name} ${L.year} · ${pro ? 'The Championship' : 'The Big Game'}`, end: wks.length > 1 ? `Weeks ${wks.join(' + ')}, scores added together` : 'One game for the title' })) return; } finally { busy = false; } busy = true;
    }
    const fx = $('champFx');
    fx.innerHTML = `<div class="cf-beams"></div><div class="cf-k">${esc(L.name.toUpperCase())} · ${L.year}</div><div class="cf-title">${pro ? 'CHAMPIONSHIP' : 'THE BIG GAME'}</div>
      <div class="cf-teams"><div class="cf-t l" style="--c:${esc(a.color)}">${icon(a)}<b>${esc(a.name)}</b><small>#${br.seedOf.get(br.final.a)} seed</small></div><div class="cf-vs">VS</div><div class="cf-t r" style="--c:${esc(b.color)}">${icon(b)}<b>${esc(b.name)}</b><small>#${br.seedOf.get(br.final.b)} seed</small></div></div>
      <div class="cf-sub">${br.final.weeks.length > 1 ? `Weeks ${br.final.weeks.join(' + ')} · scores combined` : `Week ${br.final.weeks[0]}`} · ${pro ? 'one trophy' : 'winner takes all'}</div>`;
    fx.className = 'show intro';
    { const ft = [T3(L, br.final.a), T3(L, br.final.b)];
      if (setOn() || setComing) { /* (the stadium's there: no old film over it) */ } else if (window.Cine && Cine.has('versus', ft)) { fx.classList.add('has3d'); Cine.play(fx, { mode: 'versus', teams: ft }).then((ok) => { if (!ok) fx.classList.remove('has3d'); }); }
      else if (window.Logo3D && Logo3D.supported()) { fx.classList.add('has3d'); Logo3D.play(fx, { mode: 'versus', teams: ft, ms: 10200 }).then((ok) => { if (!ok) fx.classList.remove('has3d'); }); } }
    M.sting('champIntro');
    say(pro ? `This is it. ${a.name} and ${b.name}, for the ${L.year} ${L.name} championship.` : `It all comes down to this: ${a.name} vs ${b.name} for the title!`);
    await sleep(10500);
    fx.classList.add('out'); await sleep(800); fx.className = ''; fx.innerHTML = '';
    busy = false;
  }
  // ------------------------------------------------------------------ kickoff
  // A countdown chip in the top bar to the next NFL kickoff, the last ten
  // seconds full screen, then a kickoff cinematic: a tilted wall of (nearly)
  // every team's logo from both leagues, then the title with the games in the
  // window. Prime-time windows (8pm ET and later) get their own look and music:
  // dark, gold, searchlights. Each window plays once, even across reloads.
  const etParts = (ms) => Object.fromEntries(DTF('en-US', { timeZone: 'America/New_York', weekday: 'long', hour: 'numeric', minute: '2-digit', hour12: false }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  const isPrime = (ms) => { const h = Number(etParts(ms).hour) % 24; return h >= 19; };
  function nextSlate() {
    const pre = D.nfl.games.filter((g) => g.state === 'pre' && g.date > Date.now() - 4 * 60 * 1000).sort((a, b) => a.date - b.date);
    if (!pre.length) return null;
    const t0 = pre[0].date;
    return { at: t0, games: pre.filter((g) => g.date - t0 < 30 * 60 * 1000), prime: isPrime(t0) };
  }
  // The window with a game live right now: when the desk is opened while any NFL game is being played (or
  // was busy through the start of it), the roll call plays -- once per window on this device. The window is
  // the latest kickoff among the live games, with everything that kicked off within 30 minutes of it.
  function lastSlate() {
    const now = Date.now(), live = D.nfl.games.filter((g) => g.state === 'in' && g.date <= now);
    if (!live.length) return null;
    const latest = Math.max(...live.map((g) => g.date));
    const win = D.nfl.games.filter((g) => (g.state === 'in' || g.state === 'post') && Math.abs(latest - g.date) < 30 * 60 * 1000);
    const at = Math.min(...win.map((g) => g.date));
    return { at, games: win, prime: isPrime(at), late: true };
  }
  let deskStart = 0; // when the desk finished loading (the catch-up roll call waits a few seconds after it)
  const shownKey = 'deskKickoffShown';
  const wasShown = (at) => { try { return (JSON.parse(localStorage.getItem(shownKey) || '[]')).some((x) => Math.abs(x - at) < 40 * 60 * 1000); } catch (e) { return false; } }; // (the same window, however its start was worked out)
  const markShown = (at) => { try { const l = JSON.parse(localStorage.getItem(shownKey) || '[]').filter((x) => Date.now() - x < 7 * 86400000); l.push(at); localStorage.setItem(shownKey, JSON.stringify(l)); } catch (e) { /* private mode */ } };
  let kickRunning = false;
  function tickKickoff() {
    const el = $('kickCd'); if (!el) return;
    if (!kickRunning && !busy && deskStart && Date.now() - deskStart > 12000) { const ls = lastSlate(); if (ls && !wasShown(ls.at)) { kickoffShow(ls, false); return; } }
    const s = nextSlate(), now = Date.now();
    if (!s || s.at - now > 48 * 3600000) { el.hidden = true; return; }
    const ms = Math.max(0, s.at - now), h = Math.floor(ms / 3600000), mm = Math.floor(ms / 60000) % 60, ss = Math.floor(ms / 1000) % 60;
    if (el.hidden) fitSoon(); el.hidden = false; el.classList.toggle('prime', s.prime);
    el.querySelector('small').textContent = s.prime ? 'Prime time' : D.anyLive() ? 'Next window' : 'Next kickoff';
    el.querySelector('b').textContent = ms > 24 * 3600000 ? (() => { const p = etParts(s.at); return `${p.weekday.slice(0, 3).toUpperCase()} ${Number(p.hour) % 12 || 12}:${p.minute} ${Number(p.hour) >= 12 ? 'PM' : 'AM'}`; })()
      : ms === 0 ? 'NOW' : (h ? h + ':' : '') + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
    // The show: from 10 seconds out (with the countdown), or right after kickoff if the desk was busy.
    if (kickRunning || wasShown(s.at)) return;
    if (ms <= 10500 && ms > 0 && !busy) kickoffShow(s, true);
    else if (ms === 0 && now - s.at < 4 * 60 * 1000 && !busy) kickoffShow(s, false);
  }
  async function kickoffShow(s, withCount) {
    kickRunning = true; markShown(s.at);
    busy = true; stopRecap();
    if (M.hold) M.hold(); // the channel music fades out for the whole cinematic (back in at the end)
    const fx = $('kickFx'), prime = s.prime, p = etParts(s.at);
    // (bowl season: each league's card names the round -- "Wild Card bowls", "Super Bowl" -- not the last fantasy week)
    const bowlLbl = bowlOn() ? (() => { const bg = DeskBowl.games.find((x) => s.games.some((g) => String(g.id) === x.id)); return bg ? (bg.week === 5 ? 'Super Bowl' : bg.round + ' round') : 'Bowl season'; })() : null;
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    fx.className = 'show' + (prime ? ' prime' : '');
    // Every team, per league, with its 3D clip and still (fetched now, during the countdown) -- the clips
    // only when there's no roll-call film (they're its fallback, and 22 videos at once is a lot for a phone)
    const rcAvail = !reduce && window.Cine && Cine.ready && Cine.rollcall ? !!Cine.rollcall(leagues.flatMap((L) => Object.keys(L.teams).map((id) => T3(L, id))), prime) : false;
    const roster = leagues.map((L) => {
      const ids = Object.keys(L.teams); for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      return { L, teams: ids.map((id) => { const t3 = T3(L, id), t = T(L, id); t.tile = window.Cine && Cine.ready ? Cine.tile(t3) : null; t.roll = window.Cine && Cine.ready ? Cine.clipOf(t3, 'roll') : null; return t; }) };
    });
    const vids = new Map();
    for (const g of roster) for (const t of g.teams) {
      if (t.tile) new Image().src = t.tile;
      if (t.roll && !reduce && !rcAvail) { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = t.roll; v.className = 'kc-vid'; v.load(); vids.set(t.id, v); }
    }
    // The one-shot roll call clip (every team gliding through the set), when it matches these teams.
    const rc = !reduce && window.Cine && Cine.ready && Cine.rollcall ? Cine.rollcall(leagues.flatMap((L) => Object.keys(L.teams).map((id) => T3(L, id))), prime) : null;
    let rcVid = null;
    if (rc) { rcVid = document.createElement('video'); rcVid.muted = true; rcVid.playsInline = true; rcVid.setAttribute('playsinline', ''); rcVid.preload = 'auto'; rcVid.src = (PHONE && rc.fileSmall) || rc.file; /* (phones: the 720p cut, a third the size) */ rcVid.className = 'kc-vid'; rcVid.load(); }
    if (withCount) {
      fx.innerHTML = `<div class="kf-beams"></div><div class="kf-k">${prime ? 'Prime time' : 'Kickoff'} in</div><div class="kf-count" id="kfCount"></div>`;
      for (;;) {
        const left = Math.ceil((s.at - Date.now()) / 1000);
        if (left <= 0) break;
        const c = $('kfCount'); c.textContent = left; c.classList.remove('beat'); void c.offsetWidth; c.classList.add('beat');
        M.sting('tick');
        await sleep(Math.max(50, s.at - Date.now() - (left - 1) * 1000));
      }
    }
    const day = String(p.weekday || '').toUpperCase(), time = `${Number(p.hour) % 12 || 12}:${p.minute} ${Number(p.hour) >= 12 ? 'PM' : 'AM'} ET`;
    if (rcVid && rcVid.readyState < 3) await new Promise((res) => { const done = () => { clearTimeout(tm); res(); }, tm = setTimeout(done, 4000); rcVid.addEventListener('canplaythrough', done, { once: true }); });
    if (rc && rcVid && rcVid.readyState >= 2) { await rollcallShow(s, rc, rcVid, { prime, day, time }); return; }
    if (rcVid) { rcVid.removeAttribute('src'); rcVid.load(); }
    const starters = leagues.reduce((n, L) => { const on = new Set(s.games.flatMap((g) => [g.home.abbr, g.away.abbr])); for (const ps of L.lineups.values()) for (const x of ps) if (!x.bench && on.has(x.tm)) n++; return n; }, 0);
    // The beat: every cut lands on it. Unhurried -- real kickoffs run a few
    // minutes late anyway: a league card holds 4 beats and each team 2 (the
    // whole spin-in plays), with only the last two of a league picking up.
    const bpm = prime ? 92 : 112, beatMs = 60000 / bpm;
    const plan = [];
    for (const g of roster) {
      plan.push({ kind: 'card', g, beats: 4 });
      g.teams.forEach((t, i) => plan.push({ kind: 'team', g, t, beats: i >= g.teams.length - 2 ? 1 : 2 }));
    }
    const rollBeats = reduce ? 0 : plan.reduce((n, x) => n + x.beats, 0), FIN = 8;
    const rise = []; { let at = 0; for (const x of plan) { if (x.kind === 'card') rise.push(Math.round(at)); at += x.beats; } rise.push(Math.round(at)); }
    if (M.bed) M.bed({ bpm, beats: Math.ceil(rollBeats) + FIN, prime, rise });
    const t0 = performance.now(), until = (beat) => sleep(Math.max(0, t0 + beat * beatMs - performance.now()));
    // Roll call.
    if (!reduce) {
      fx.innerHTML = `<div class="kf-roll" id="kfRoll"></div><div class="kc-streak" id="kfStreak"></div>`;
      const roll = $('kfRoll'), streak = $('kfStreak');
      let at = 0;
      for (const x of plan) {
        const color = x.kind === 'card' ? (prime ? '#f2c14e' : '#3d8bff') : x.t.color;
        streak.style.setProperty('--c', color); streak.classList.remove('go'); void streak.offsetWidth; streak.classList.add('go');
        roll.style.setProperty('--c', color);
        if (x.kind === 'card') roll.innerHTML = `<div class="kf-lg"><small>${bowlLbl || (prime ? 'Tonight' : 'Week ' + (x.g.L.week || ''))}</small><b>${esc(x.g.L.name)}</b><em>${x.g.teams.length} teams</em></div>`;
        else {
          const t = x.t, v = vids.get(t.id), ok = v && v.readyState >= 2;
          roll.innerHTML = `${ok ? '' : `<div class="kc-wash"></div><div class="kc-emb${t.tile ? ' has3d' : ''}">${t.tile ? `<img src="${esc(t.tile)}" alt="">` : icon(t)}</div>`}
            <div class="kc-bar"><b>${esc(t.name)}</b><small>${esc(x.g.L.name)}</small></div>`;
          if (ok) { roll.insertBefore(v, roll.firstChild); try { v.currentTime = 0; } catch (e) { /* not seekable yet */ } v.play().catch(() => {}); }
        }
        at += x.beats; await until(at);
      }
    }
    // Everyone at once: every emblem flies in from somewhere off in space and
    // locks into formation (a row per league), then the title hits.
    const rows = roster.map((g) => `<div class="kf-row">${g.teams.map((t) => {
      const fx2 = (Math.random() - 0.5) * 2600, fy = (Math.random() - 0.5) * 1600, rz = (Math.random() - 0.5) * 120, d = Math.random() * 0.9;
      return `<div class="kf-slot${t.tile ? ' has3d' : ''}" style="--c:${esc(t.color)};--fx:${fx2.toFixed(0)}px;--fy:${fy.toFixed(0)}px;--rz:${rz.toFixed(0)}deg;--d:${d.toFixed(2)}s">${t.tile ? `<img src="${esc(t.tile)}" alt="">` : icon(t)}</div>`;
    }).join('')}</div>`).join('');
    const top = s.games[0];
    const nflPair = (g, big) => `<span class="kf-g${big ? ' big' : ''}">${g.away.logo ? `<img src="${esc(g.away.logo)}" alt="">` : ''}<b>${esc(g.away.abbr)}</b><i>@</i><b>${esc(g.home.abbr)}</b>${g.home.logo ? `<img src="${esc(g.home.logo)}" alt="">` : ''}</span>`;
    fx.innerHTML = `<div class="kf-beams"></div>${prime ? '<div class="kf-search l"></div><div class="kf-search r"></div>' : ''}
      <div class="kf-final" style="--beat:${(beatMs / 1000).toFixed(3)}s">
        <div class="kf-k">${prime ? `${esc(day)} NIGHT` : `${esc(day)} · ${esc(time)}`} · Week ${cur.week || ''}</div>
        <div class="kf-title">${prime ? 'PRIME TIME' : 'KICKOFF'}</div>
        <div class="kf-formation">${rows}</div>
        <div class="kf-games">${prime ? nflPair(top, true) : s.games.slice(0, 9).map((g) => nflPair(g)).join('')}</div>
        <div class="kf-sub">${starters ? `${starters} starter${starters === 1 ? '' : 's'} across both leagues take the field` : `${s.games.length} game${s.games.length === 1 ? '' : 's'} in this window`}</div>
      </div>`;
    void fx.offsetWidth; fx.classList.add('go');
    M.sting(prime ? 'primetime' : 'kickoff'); // its big hit lands with the title (CSS: 1.95s, prime 4.9s)
    say(prime ? `Under the lights: ${top.away.name || top.away.abbr} at ${top.home.name || top.home.abbr}. ${starters ? `${starters} starters from both leagues in this one.` : ''}`
      : s.late ? `We’re live! ${s.games.length} game${s.games.length === 1 ? '' : 's'} underway${starters ? `, ${starters} of our starters on the field` : ''}.` : `And we’re underway! ${s.games.length} games kicking off${starters ? `, ${starters} of our starters on the field` : ''}.`);
    await sleep(prime ? 13000 : 11000); // hold on everyone, the title and the games
    fx.classList.add('out'); await sleep(800); fx.className = ''; fx.innerHTML = '';
    for (const v of vids.values()) { v.removeAttribute('src'); v.load(); }
    if (M.release) M.release();
    busy = false; kickRunning = false;
  }
  // The flowing version: one continuous 3D shot (rendered ahead of time) with
  // the names, league cards and title laid over it in sync with its timeline,
  // and the music bed on the same beat.
  async function rollcallShow(s, rc, v, { prime, day, time }) {
    const fx = $('kickFx'), byLeague = new Map(leagues.map((L) => [L.id, L]));
    const starters = leagues.reduce((n, L) => { const on = new Set(s.games.flatMap((g) => [g.home.abbr, g.away.abbr])); for (const ps of L.lineups.values()) for (const x of ps) if (!x.bench && on.has(x.tm)) n++; return n; }, 0);
    const top = s.games[0];
    const nflPair = (g, big) => `<span class="kf-g${big ? ' big' : ''}">${g.away.logo ? `<img src="${esc(g.away.logo)}" alt="">` : ''}<b>${esc(g.away.abbr)}</b><i>@</i><b>${esc(g.home.abbr)}</b>${g.home.logo ? `<img src="${esc(g.home.logo)}" alt="">` : ''}</span>`;
    fx.innerHTML = `${prime && !rc.night ? '<div class="kf-grade"></div>' : ''}<div class="kf-ov" id="kfOv"></div><div class="kf-final kf-rc" id="kfFinal" hidden>
        <div class="kf-k">${prime ? `${esc(day)} NIGHT` : `${esc(day)} · ${esc(time)}`} · Week ${cur.week || ''}</div>
        <div class="kf-title">${prime ? 'PRIME TIME' : 'KICKOFF'}</div>
        <div class="kf-bottom"><div class="kf-games">${prime ? nflPair(top, true) : s.games.slice(0, 9).map((g) => nflPair(g)).join('')}</div>
        <div class="kf-sub">${starters ? `${starters} starter${starters === 1 ? '' : 's'} across both leagues take the field` : `${s.games.length} game${s.games.length === 1 ? '' : 's'} in this window`}</div></div>
      </div>`;
    fx.insertBefore(v, fx.firstChild);
    const ov = $('kfOv'), beat = 60 / (rc.bpm || 104);
    try { v.currentTime = 0; } catch (e) { /* fine */ }
    // a roll call with its own song plays it (through the desk's volume); otherwise the generated beat runs under it
    let unhook = rc.music && M.media ? M.media(v, rc.musicGain || 0.38) : null;
    if (unhook) { v.muted = false; M.hold(0.8); }
    await v.play().catch(async () => { if (unhook) { unhook(); unhook = null; } v.muted = true; await v.play().catch(() => {}); });
    const beats = Math.ceil(rc.total / beat), rise = rc.slots.filter((x) => x.kind === 'gap').map((x) => Math.round(x.at / beat)).concat([Math.round(rc.trackEnd / beat)]);
    if (!unhook && M.bed) M.bed({ bpm: rc.bpm || 104, beats: Math.round(rc.trackEnd / beat) + 8, prime, rise });
    let shown = null, finale = false, stung = !!unhook; // (the song carries its own ending: no sting over it)
    const stingAt = rc.trackEnd + (prime ? -2.3 : 0.6); // so its big hit lands with the title
    await new Promise((resolve) => {
      const tick = () => {
        const t = v.currentTime;
        // whichever slot is centered right now: the league title cards show over the film (the searchlights and
        // a name bar for every team read as clutter over the world, so they're gone)
        let act = null;
        for (const x of rc.slots) { const half = x.half || (x.kind === 'gap' ? beat * 2 : beat * 0.9); if (Math.abs(t - x.at) < half) { act = x; break; } }
        const key = act ? act.kind + (act.id || act.league) : null;
        if (key !== shown && t < rc.trackEnd) {
          shown = key;
          const L = act && byLeague.get(act.league);
          if (!act || !L) ov.innerHTML = '';
          else if (act.kind === 'gap') ov.innerHTML = `<div class="kf-lg glide"><small>${prime ? 'Tonight' : 'Week ' + (L.week || '')}</small><b>${esc(L.name)}</b><em>${Object.keys(L.teams).length} teams</em></div>`;
          else ov.innerHTML = ''; // (no name bars over the film: the emblems carry it)
        }
        if (!stung && t >= stingAt) { stung = true; M.sting(prime ? 'primetime' : 'kickoff'); }
        if (!finale && t >= rc.trackEnd) { finale = true; ov.innerHTML = ''; $('kfFinal').hidden = false; fx.classList.add('go');
          say(prime ? `Under the lights: ${top.away.name || top.away.abbr} at ${top.home.name || top.home.abbr}.${starters ? ` ${starters} starters from both leagues in this one.` : ''}`
            : s.late ? `We’re live! ${s.games.length} game${s.games.length === 1 ? '' : 's'} underway${starters ? `, ${starters} of our starters on the field` : ''}.` : `And we’re underway! ${s.games.length} games kicking off${starters ? `, ${starters} of our starters on the field` : ''}.`); }
        if (v.ended || t >= rc.total - 0.05) return resolve();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await sleep(6000); // hold on the formation, the title and the games
    fx.classList.add('out'); await sleep(800); fx.className = ''; fx.innerHTML = '';
    if (unhook) unhook(); v.removeAttribute('src'); v.load();
    if (M.release) M.release();
    busy = false; kickRunning = false;
  }
  function kickoffPreview(prime) { // ?kickoff=day|prime, or __deskDebug.kickoff(true) -- uses this week's real games
    const g = D.nfl.games.slice().sort((a, b) => (prime ? b.date - a.date : a.date - b.date));
    const games = g.length ? (prime ? [g[0]] : g.slice(0, 8)) : [{ home: { abbr: 'KC' }, away: { abbr: 'BUF' } }];
    kickoffShow({ at: Date.now() + 10200, games, prime: !!prime }, true);
  }

  let confettiRaf = 0;
  // A champion: their film, in the building it was won in (season-film.js). Two leagues can finish on the same play, so they take
  // turns. The numbers can be a few seconds behind the live score; if the film can't be made, the card below stands in.
  let crowning = Promise.resolve();
  function champFinale(L, championId, quiet) { return (crowning = crowning.then(() => crown(L, championId, quiet)).catch((e) => { console.warn('finale', e); busy = false; })); }
  const champReel = (L) => ({ leagueId: L.id, name: L.name, studio: L.studio, year: L.year, film: 'champion' });
  async function champMake(L, championId) {
    if (reduceMotion() || !window.SeasonFilm || !window.RecapVideo) return null; const o = champReel(L); let show = null;
    for (let i = 0; i < 3 && !show; i++) { if (i) await sleep(8000); show = await SeasonFilm.build(D.sb, { ...o, teams: L.teams }).catch(() => null); if (show && show.champion !== championId) show = null; } return show;
  }
  async function champFilm(L, show) {
    if (!show) return false; const o = champReel(L); busy = true; stopRecap();
    if (L !== cur && lock === 'auto') { busy = false; await handoff(L, { held: true }); busy = true; }
    clearTimeout(segTimer); let ended = false; const mine = rollFilm(o, show, () => { ended = true; }), lim = Date.now() + 12 * 60000; let until = 0; while (!ended && recapPlayer === mine && Date.now() < (until || lim)) { if (!until && !mine.making) until = Date.now() + show.duration * 1.5 + 15000; await sleep(250); }
    if (recapPlayer === mine) stopRecap(); busy = false; lastBreakingAt = Date.now(); document.body.classList.remove('held'); applyStudio(cur); segPlan = planFor(cur); segIdx = 0; clearTimeout(segTimer); segTimer = setTimeout(nextSegment, 250); return true;
  }
  const titleGame = (L) => { const f = (bracketOf(L) || {}).final; return f ? L.matchups.find((x) => (x.home === f.a && x.away === f.b) || (x.home === f.b && x.away === f.a)) : null; };
  async function crown(L, championId, quiet) {
    const br = bracketOf(L); if (!br) return;
    if (lock !== 'auto' && L !== cur) return; // (the desk's been set to the other league: this one's news is in the rundown)
    // (the whistle first: FINAL on the winner, and then their film, which is made while the stamp's up. Everything else waits for both)
    const making = champMake(L, championId), m = quiet ? null : titleGame(L);
    for (let i = 0; i < 400 && (busy || kickRunning); i++) await sleep(500); busy = true; // (the roll call's a minute and a half: never over the top of it)
    if (L !== cur && lock === 'auto') { busy = false; await handoff(L, { held: true }); busy = true; }
    if (m) { stopRecap(); await finalStamp(L, m, championId); const card = L === cur && SEGMENTS.champion(L); if (card) { clearTimeout(segTimer); showSegment(card, true); segStarted = Date.now(); segDur = card.dur; segTimer = setTimeout(nextSegment, card.dur); } } // (what's behind the stamp when it lifts: not the last play any more)
    if (await champFilm(L, await making)) return;
    busy = true; stopRecap();
    if (L !== cur && lock === 'auto') { busy = false; await handoff(L, { held: true }); busy = true; }
    const t = T(L, championId), f = br.final, pro = L.studio === 'pro';
    const opp = f ? T(L, f.winner === f.a ? f.b : f.a) : null;
    const ws = f ? (f.winner === f.a ? f.sa : f.sb) : null, ls = f ? (f.winner === f.a ? f.sb : f.sa) : null;
    const fx = $('champFx');
    fx.innerHTML = `<canvas class="cf-confetti"></canvas><div class="cf-beams gold"></div><div class="cf-cup">★</div><div class="cf-logo" style="--c:${esc(t.color)}">${icon(t)}</div>
      <div class="cf-champ" style="color:${esc(t.color)}">${esc(t.name)}</div><div class="cf-title small">${L.year} ${esc(L.name.toUpperCase())} ${pro ? 'CHAMPIONS' : 'CHAMPS!'}</div>
      ${opp && ws != null ? `<div class="cf-sub">${fmt(ws)} – ${fmt(ls)} ${ws === ls ? 'level with' : 'over'} ${esc(opp.name)}${ws === ls ? ', on the better seed' : ''}</div>` : ''}`;
    fx.className = 'show finale';
    { const ct = [T3(L, championId)], cms = quiet ? 8800 : 14800;
      if (window.Cine && Cine.has('champion', ct)) { fx.classList.add('has3d'); Cine.play(fx, { mode: 'champion', teams: ct, ms: cms }).then((ok) => { if (!ok) fx.classList.remove('has3d'); }); }
      else if (window.Logo3D && Logo3D.supported()) { fx.classList.add('has3d'); Logo3D.play(fx, { mode: 'champion', teams: ct, ms: cms }).then((ok) => { if (!ok) fx.classList.remove('has3d'); }); } }
    if (!quiet) M.sting('champion');
    say(pro ? `${t.name} are your ${L.year} ${L.name} champions!` : `${t.name} won the whole thing! Champs!`);
    const cv = fx.querySelector('canvas'), W = cv.width = 1920, H = cv.height = 1080, x = cv.getContext('2d');
    const cols = [t.color, '#f2c14e', '#ffffff', '#e0b23d', '#ffd98a'];
    const parts = Array.from({ length: 260 }, () => ({ x: Math.random() * W, y: -Math.random() * H, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 4, r: 5 + Math.random() * 8, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3, c: cols[Math.floor(Math.random() * cols.length)] }));
    cancelAnimationFrame(confettiRaf);
    const frame = () => { confettiRaf = requestAnimationFrame(frame); x.clearRect(0, 0, W, H); for (const p of parts) { p.x += p.vx; p.y += p.vy; p.a += p.va; if (p.y > H + 20) { p.y = -20; p.x = Math.random() * W; } x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.r, -p.r / 2.5, p.r * 2, p.r / 1.25); x.restore(); } };
    frame();
    await sleep(quiet ? 9000 : 15000);
    fx.classList.add('out'); await sleep(800); cancelAnimationFrame(confettiRaf); fx.className = ''; fx.innerHTML = '';
    busy = false;
    applyStudio(cur); segPlan = planFor(cur); segIdx = 0;
  }

  // ------------------------------------------------------------------ instant replay
  // Slow-motion replay of the win-% chart for the stretch that just mattered.
  async function playReplay(L, m) {
    if (!m || !m.series || m.series.length < 3) return;
    const h = T(L, m.home), a = T(L, m.away), all = m.series.filter((p) => Number.isFinite(p.wp)); if (all.length < 3) return;
    const end = all[all.length - 1].t; let pts = all.filter((p) => p.t >= end - 3 * 3600 * 1000);
    if (pts.length < 3) pts = all.slice(-Math.min(all.length, 40));
    const old = $('replay'); if (old) old.remove(); const wrap = document.createElement('div'); wrap.id = 'replay';
    const side = (t, k) => `<div class="rp-side ${k}" style="--c:${esc(t.color)}">${icon(t)}<span>${esc(t.name)}</span><b data-rp="${k}">0.0</b></div>`;
    wrap.innerHTML = `<div class="rp-bug"><b>Replay</b><span>${esc(etClock(pts[0].t))} to ${esc(etClock(end))}</span></div><div class="rp-teams">${side(h, 'h')}<div class="rp-pct"><b></b><span></span></div>${side(a, 'a')}</div><div class="rp-ch"><canvas></canvas></div>`;
    $('stage').appendChild(wrap); document.body.classList.add('replaying'); M.sting('replay');
    const at = (k) => wrap.querySelector(k), box = at('.rp-ch'), cv = at('canvas'), dpr = 2, hs = at('[data-rp=h]'), as = at('[data-rp=a]'), pc = at('.rp-pct b'), who = at('.rp-pct span');
    const x = cv.getContext('2d'); let W = 0, H = 0; const fit = () => { const w = Math.max(300, box.clientWidth), q = Math.max(160, box.clientHeight); if (w === W && q === H) return; W = w; H = q; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; x.scale(dpr, dpr); }; // (the box can change as the names and pictures come in)
    const vals = pts.map((p) => p.wp), DUR = 7500, start = performance.now();
    // (it always ends, whatever happens in it: the show is waiting for it)
    await Promise.race([sleep(DUR + 4000), new Promise((resolve) => {
      const f = (now) => { try {
        if (!wrap.isConnected) return resolve(); const u = Math.max(0, Math.min(1, (now - start) / DUR)), e = u < 0.6 ? u / 0.6 * 0.75 : 0.75 + (u - 0.6) / 0.4 * 0.25; // the last stretch in slow motion. (A frame can be stamped a moment before it was asked for: never less than 0)
        fit(); x.clearRect(0, 0, W, H);
        WPChart.draw(x, { x: 0, y: 0, w: W, h: H }, vals, h.color, a.color, { dark: isDark(), lineWidth: 5, font: 22, progress: e });
        const p = pts[Math.min(pts.length - 1, Math.round(e * (pts.length - 1)))], up = p.wp >= 50;
        hs.textContent = fmt(p.hs); as.textContent = fmt(p.as); pc.textContent = pctText(up ? p.wp : 100 - p.wp); pc.style.color = up ? h.color : a.color; who.textContent = p.wp === 50 ? 'even' : up ? h.name : a.name;
        if (u < 1) requestAnimationFrame(f); else resolve(); } catch (err) { console.warn('replay', err); resolve(); }
      };
      requestAnimationFrame(f);
    })]);
    await sleep(1200);
    document.body.classList.remove('replaying'); wrap.classList.add('out'); await sleep(500); wrap.remove();
  }

  // ------------------------------------------------------------------ weekly recap video
  let recapPlayer = null; const FILMS = new Set(['recap', 'seasonfilm', 'awardsnight']);
  function playRecap(L) { const o = { leagueId: L.id, name: L.name, studio: L.studio, year: L.recapWeek.year, week: L.recapWeek.week }; return playFilm(o, () => RecapVideo.build(D.sb, { ...o, teams: L.teams })); }
  // the season's films (season-film.js), as segments: the season's own once there's a champion, awards night in bowl season, when both leagues are done. Each at most once in 45 minutes, and never with a game on.
  // (a film has the whole screen for two minutes: not with a game on, or about to start)
  const noGames = () => !D.nfl.games.some((g) => g.state === 'in' || (g.state === 'pre' && g.date && Math.abs(g.date - Date.now()) < 6 * 60000));
  const filmAt = new Map(), filmDue = (L, film) => !!(window.SeasonFilm && (film === 'awards' ? bowlOn() : bowlOn() || phaseOf(L) === 'champion') && noGames() && Date.now() - (filmAt.get(L.id + film) || 0) > 45 * 60000);
  function filmSeg(L, film, title, line) {
    if (!filmDue(L, film)) return null; const o = { leagueId: L.id, name: L.name, studio: L.studio, year: L.year, film };
    return { key: film === 'awards' ? 'awardsnight' : 'seasonfilm', title, html: `<div class="recap-wait" id="recapWait"><b>${L.year}</b><span>${esc(title)}</span></div>`, dur: 120000, line, after() { filmAt.set(L.id + film, Date.now()); playFilm(o, () => SeasonFilm.build(D.sb, { ...o, teams: L.teams })); } };
  }
  async function playFilm(o, make) {
    const at = $('recapWait'); if (!at || !window.RecapVideo) return;
    try {
      const show = await make(); if ($('recapWait') !== at || filming) return; if (!show) { clearTimeout(segTimer); segTimer = setTimeout(nextSegment, 250); return; }
      const last = (ms) => { clearTimeout(segTimer); segTimer = setTimeout(nextSegment, ms); }; last(12 * 60000); // (only if it never says it's done)
      rollFilm(o, show, () => last(250), () => last(show.duration * 1.5 + 10000));
    } catch (e) { console.warn('film unavailable', e); if ($('recapWait') === at) { clearTimeout(segTimer); segTimer = setTimeout(nextSegment, 250); } }
  }
  // the whole screen is the film, with the stadium to itself until it's done
  function rollFilm(o, show, onEnd, ready) {
    stopRecap(); const el = document.createElement('div'); el.id = 'recapFilm'; el.innerHTML = '<div class="rf-pic"></div><button type="button">Save the video</button>'; $('frame').append(el);
    el.lastChild.onclick = () => window.open(RecapVideo.url(o), '_blank', 'noopener'); // (made on its own page, so the show goes on)
    if (setOn()) { DeskSet.graphics(null); DeskSet.tense(false); } filming = true; sceneSeg = null;
    // (made first, with a screen and music for the wait, and then it's a video: see watch() in recap-video.js)
    return (recapPlayer = RecapVideo.watch(el.firstChild, show, { desk: true, patience: 240, volume: () => Number($('vol').value) / 100, onWait: () => el.classList.add('show'), onStart: () => { el.classList.add('show'); if (ready) ready(); }, onLive: () => { if (M.play) M.play(RecapVideo.songFor(show)); }, onLine: (t) => say(t), onCue: (c) => M.sting(c), onEnd }));
  }

  // ------------------------------------------------------------------ handoff
  // Throw it over to the other studio. The wipe slides shut, everything changes behind it (the studio, the stadium, the
  // first screen), and it only opens again once all of that is up, however long it takes -- so nothing half-changed, and
  // no screen that's about to be replaced, is ever seen. opts.intro: the title game's intro goes first when it's due.
  // opts.held: a story is about to play here, so the first screen waits for it to finish.
  // Returns true when it put a segment up (the caller then just times it; see nextSegment).
  let sceneReady = null; // (the stadium change under way, if there is one)
  function reveal() { const body = $('segBody'); document.body.classList.remove('held'); body.classList.remove('wait', 'seg-in'); void body.offsetWidth; body.classList.add('seg-in'); sweep(); }
  const introDue = (L) => { const br = phaseOf(L) === 'championship' ? bracketOf(L) : null; return !!(br && br.final && br.final.a && br.final.b) && Date.now() - (champIntroAt.get(L.id) || 0) >= 25 * 60 * 1000; };
  async function handoff(toL, opts) {
    if (!toL || toL === cur) return false;
    if (lock === 'auto' && sidelined(toL)) return false; // (its season's over and the other league is still playing)
    busy = true; lastHandoffAt = Date.now();
    const fromAd = opts && opts.fromAd;
    const line = Lines.handoff(cur.studio, { L2: toL.name });
    // Coming out of a commercial there's nothing to talk over: go straight to
    // the wipe and say the throw-over line as it plays.
    if (!fromAd) { say(line); await sleep(1400); }
    const wipe = $('wipe');
    wipe.style.setProperty('--wipe-bg', toL.studio === 'pro' ? 'linear-gradient(90deg,#0a2a6b,#0a4bd6)' : 'linear-gradient(90deg,#3f8f4e,#f2b544)');
    wipe.querySelector('.w1').textContent = shortName(toL) + ' ' + showName(toL);
    wipe.querySelector('.w2').textContent = toL.studio === 'pro' ? 'Live from the studio' : 'Pull up a chair';
    wipe.classList.remove('go', 'off'); void wipe.offsetWidth; wipe.classList.add('go');
    M.sting('handoff');
    if (fromAd) say(line);
    await sleep(830); const shut = Date.now(), body = $('segBody'); // (covered from here on)
    let first = null; const lift = async () => { await sleep(Math.max(0, 1000 - (Date.now() - shut))); wipe.classList.add('off'); wipe.classList.remove('go'); setTimeout(() => { if (!wipe.classList.contains('go')) wipe.classList.remove('off'); }, 900); };
    const soon = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), sleep(ms)]);
    try {
      stopRecap(); body.classList.add('wait'); body.classList.remove('seg-in');
      applyStudio(toL);
      if (storyAired.has(toL.id)) storyTurn.set(toL.id, (storyTurn.get(toL.id) || 0) + 1); // (a return visit opens on the next story)
      segPlan = planFor(toL); segIdx = 0; clearTimeout(segTimer);
      if (opts && opts.intro && introDue(toL)) {
        document.body.classList.add('held'); const intro = champIntro(toL).catch((e) => console.warn('intro', e)), t0 = Date.now(); busy = true;
        while (filming && !$('logo3d').querySelector('.l3-t').textContent && Date.now() - t0 < 4000) await sleep(60); // (its first stadium is up)
        await lift(); await intro; busy = true;
      }
      while (!first && segIdx < segPlan.length) first = SEGMENTS[segPlan[segIdx++]](toL);
      if (!first) first = { key: 'empty', title: 'Studio', html: `<div class="empty-seg">No games this week yet.</div>`, line: 'Stand by.', dur: 20000 };
      sceneReady = null; setScene(first, true); scenePlaced = first; const ready = sceneReady;
      waitNext(false); showSegment(first, false); scenePlaced = null; renderSide(); // (charts draw in the same frame)
      if (wipe.classList.contains('go')) {
        await soon(ready, 5000); await sleep(ready ? 450 : 60); // (the stadium is built and its picture is back up)
        await soon(new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), 400);
        await lift();
      }
      if (opts && opts.held) { document.body.classList.add('held'); body.classList.remove('wait'); const t0 = Date.now(), iv = setInterval(() => { if (!document.body.classList.contains('held')) return clearInterval(iv); if (busy && Date.now() - t0 < 60000 || Date.now() - t0 < 1500) return; clearInterval(iv); reveal(); }, 120); }
      else { await sleep(120); reveal(); }
    } finally { if (wipe.classList.contains('go')) { wipe.classList.remove('go'); wipe.classList.add('off'); } if (!(opts && opts.held)) { document.body.classList.remove('held'); body.classList.remove('wait'); } }
    await sleep(700); // the wipe finishes sliding off
    if (!(opts && opts.held)) say(first.line);
    segStarted = Date.now(); segDur = first.dur || 15000;
    segTimer = setTimeout(nextSegment, segDur);
    busy = false;
    return true;
  }

  // ------------------------------------------------------------------ events
  function varsFor(ev) {
    const L = ev.league;
    const v = { L: L ? L.name : '', T: ev.team && ev.team.name, O: ev.opp && ev.opp.name, P: ev.pct != null ? ev.pct : ev.wp, S: ev.score, OS: ev.oppScore, M: ev.margin,
      PRE: ev.prePct, SW: ev.swing, MARK: ev.mark || (ev.detail && ev.detail.mark), PL: ev.player, POS: ev.pos, PRO: ev.pro, PTS: ev.pts, D: ev.delta, GAP: ev.gap,
      Y: ev.detail && ev.detail.yards, PROJ: ev.detail && ev.detail.proj != null ? Number(ev.detail.proj).toFixed(1) : '' };
    if (v.P != null) { v.OPCT = 100 - Number(v.P); // near-certain games read "under 1%" / "over 99%", not "0%" / "100%"
      if (Number(v.P) >= 99.5) { v.P = '99+'; v.OPCT = 'under 1'; } else if (Number(v.P) <= 0.5) { v.P = 'under 1'; v.OPCT = '99+'; } }
    if (ev.low != null) v.LOW = ev.low; if (ev.rise != null) v.RISE = ev.rise; if (ev.peak != null) v.PEAK = ev.peak;
    if (ev.kind === 'big_swing') { v.T = ev.up.name; v.O = ev.down.name; }
    if (ev.round) { v.RD = ev.round; v.NX = ev.next || ''; }
    if (ev.kind === 'player_stat_correction') {
      // the last value we recorded (from the poller, or the new score minus the change for older events)
      // (ev.delta is the size of the change; a correction always takes points away)
      const was = ev.detail && ev.detail.old != null ? Number(ev.detail.old) : Number(ev.pts) + Math.abs(Number(ev.delta));
      v.WAS = isFinite(was) ? was.toFixed(1) : '?'; v.PTS = isFinite(Number(ev.pts)) ? Number(ev.pts).toFixed(1) : ev.pts;
      const diff = isFinite(was) ? Number(ev.pts) - was : -Math.abs(Number(ev.delta));
      v.D = isFinite(diff) ? (diff > 0 ? '+' : '−') + Math.abs(diff).toFixed(1) : '';
      const NAMES = { passYds: 'passing yards', passTd: 'passing TDs', passInt: 'interceptions', rushYds: 'rushing yards', rushTd: 'rushing TDs', recYds: 'receiving yards', recTd: 'receiving TDs', rec: 'catches', fumLost: 'fumbles lost', fgMade: 'field goals', fg50: '50+ yard field goals' };
      const ch = (ev.detail && ev.detail.changed) || [];
      v.WHAT = ch.length ? ' — ' + ch.slice(0, 2).map((c) => `${NAMES[c.stat] || c.stat} ${c.from} → ${c.to}`).join(', ') : '';
    }
    if (ev.kind === 'player_injury') v.S2 = String((ev.detail && ev.detail.status) || 'questionable').replace('_', ' ').toLowerCase();
    if (ev.txn) {
      const d = txnText(L, ev.txn), nm = (i) => i.name || 'a player';
      v.T = d.team;
      if (ev.txn.kind === 'trade') { v.T2 = d.partner; v.A = d.out.map(nm).join(' and ') || 'a player'; v.GET = d.inn.map(nm).join(' and ') || 'a player'; }
      else { v.A = (d.adds || []).map(nm).join(' and ') || 'a player'; v.DROPTXT = (d.drops || []).length ? (voice(L) === 'pro' ? ', releasing ' : ' and dropped ') + d.drops.map(nm).join(' and ') : ''; }
      const i0 = (ev.txn.items || [])[0] || {}; ev.pid = i0.player_id; ev.pro = i0.pro;
    }
    if (ev.record) { const r = ev.record; v.REC = r.label.toLowerCase(); v.OLD = r.text; v.WHO = r.who; v.WHEN = r.when; v.V = r.key === 'streak' ? ev.value : Number(ev.value).toFixed(1); }
    if (ev.game) { const g = ev.game; v.G = g.state === 'post' || g.state === 'in' ? `${g.away.abbr} ${g.away.score}, ${g.home.abbr} ${g.home.score}` : `${g.away.name} at ${g.home.name}`; }
    return v;
  }
  function stingFor(kind) {
    if (/upset|comeback/.test(kind)) return 'upset';
    if (/^final/.test(kind)) return 'final';
    if (kind === 'clinched' || kind === 'advance') return 'record';
    if (kind === 'eliminated' || kind === 'player_injury') return 'bad';
    if (/^txn/.test(kind)) return 'alert';
    if (/^record/.test(kind)) return 'record';
    if (/_td$|dst_score|big_day|boom_final|big_play/.test(kind)) return 'td';
    if (/interception|fumble|dud|bench_boom|scare/.test(kind)) return 'bad';
    if (kind === 'lead_change' || kind === 'big_swing') return 'lead';
    return 'breaking';
  }

  // News, told with its tier and who it matters to: "TEAM NEWS · Puka Nacua questionable"
  // plus "Starting for Raiderz (61% to win)." Lighthearted stories say so.
  const TIER_LABEL = { breaking: ['BREAKING', 'BREAKING'], team: ['TEAM NEWS', 'TEAM NEWS'], league: ['AROUND THE LEAGUE', 'LEAGUE BUZZ'], light: ['OFF THE FIELD', 'JUST FOR FUN'] };
  function newsWords(it, L, onlyLeague) {
    const pro = voice(L) === 'pro', tier = it.tier || 'league';
    const hits = (it.hits || []).filter((h) => !onlyLeague || h.L === onlyLeague);
    const wpOf = (h) => { const m = h.L.matchups.find((x) => x.home === h.teamId || x.away === h.teamId); return m && m.wp != null && h.starter && tier !== 'light' ? ` (${pctText(m.home === h.teamId ? m.wp : 100 - m.wp)} to win)` : ''; };
    // each player by name, with their own teams: "Mike Evans is on the bench for Raiderz, and Deebo Samuel is starting for ..."
    const shown = hits.slice(0, 3), names = [...new Set(shown.map((h) => h.p.n))];
    const ctx = names.map((n) => `${n} ${[true, false].map((st) => { const of = shown.filter((h) => h.p.n === n && !!h.starter === st); return of.length ? `${st ? (pro ? 'is starting for ' : 'starts for ') : 'is on the bench for '}${teamList(of.map((h) => T(h.L, h.teamId).name + wpOf(h)))}` : ''; }).filter(Boolean).join(' and ')}`);
    const who = ctx.length ? ` ${ctx.length > 1 ? ctx.slice(0, -1).join(', ') + ', and ' + ctx[ctx.length - 1] : ctx[0]}.${hits.length > 3 ? ` ${hits.length - 3} more roster spot${hits.length === 4 ? ' is' : 's are'} affected.` : ''}` : '';
    const full = `${TIER_LABEL[tier][pro ? 0 : 1]}: ${it.head}`.toUpperCase(), head = full.length > 78 ? full.slice(0, 77).replace(/[\s,;:.\-]+\S*$/, '') + '…' : full;
    const desc = (it.desc || it.head).replace(/\s+$/, '');
    return { head, brief: who.trim(), body: desc + who, line: (tier === 'light' ? (pro ? 'On a lighter note: ' : 'Fun one: ') : '') + desc + who, tier };
  }
  function publishEvent(ev) {
    const L = ev.league;
    const w = ev.kind === 'news' ? newsWords(ev.newsItem, L) : Lines.write(ev.kind, voice(L), varsFor(ev));
    if (ev.kind === 'news') { ev.pid = ev.newsItem.pid; ev.pro = ev.newsItem.pro; }
    if (!w) return;
    const tc = L && ev.team && ev.team.id != null && L.teams[ev.team.id] ? teamColorIn(L, ev.team.id) : ev.team && ev.team.color ? vis(ev.team.color) : null; // the story's team color (dots, ticker)
    // Game-state stories (upset, lock, lead change, swing, nail-biter, final...) are one per
    // matchup in the rundown: the newest replaces the last, so a game never reads as both
    // "upset brewing" and "all but locked" at once. Player plays and news stay separate.
    // ...and one per player: a later play by the same player replaces the earlier note about him
    const mk = L && ev.matchup && !/^player_|^news|^txn/.test(ev.kind) ? L.id + '|' + ev.matchup.id : L && /^player_/.test(ev.kind) && ev.pid != null ? L.id + '|p|' + ev.pid : null;
    const item = { head: w.head, body: w.body, line: w.line, ts: ev.ts || Date.now(), priority: ev.priority, fresh: !ev.old, color: tc, mk };
    const targets = L ? [L] : leagues;
    item.td = TD_KINDS.has(ev.kind);
    for (const t of targets) { let arr = rundown.get(t.id) || []; if (mk && !item.td && arr.some((x) => x.mk === mk && x.td && tsOf(item) - tsOf(x) < 10 * 60000)) continue; if (mk) arr = arr.filter((x) => x.mk !== mk); arr.unshift(item); rundown.set(t.id, arr.slice(0, 30)); }
    if (!ev.old) { tickerHeads.unshift({ kind: ev.kind, t: Date.now(), lg: L ? shortName(L).toUpperCase() : '', text: w.head, color: L && ev.team && ev.team.id != null ? teamColorIn(L, ev.team.id, true) : ev.team && ev.team.color ? WPChart.teamColor(ev.team.color, true) : null }); tickerHeads.length = Math.min(tickerHeads.length, 12); }
    if (ev.old) { renderSide(); return; }
    if (lock !== 'auto' && L && L.id !== lock) return;
    // three tiers: the full takeover for the moments that change a game (lead changes, comebacks, upsets, finals,
    // touchdowns), a big DEVELOPING lower third for the ones worth knowing now (swings, nail-biters, big days),
    // and the small alert strip for the rest
    if (ev.priority >= 2 && DEV_KINDS.has(ev.kind)) alertQ.push({ ev: Object.assign(ev, { developing: true }), w });
    else if (ev.priority >= 2) breakingQ.push({ ev, w }); else if (ev.priority === 1) alertQ.push({ ev, w });
    renderSide();
  }

  // ------------------------------------------------------------------ story desk
  // One real-world moment can hit several fantasy teams at once: a player on
  // rosters in both leagues scores, a QB and his receiver are owned by
  // different teams, or a news item is about a player half the room owns.
  // Live events are held for a couple of seconds (the poller writes a whole
  // round at once) and grouped by what actually happened. When a group
  // touches two or more teams it becomes ONE story with an impact board
  // listing every affected team in both leagues, instead of several cut-ins
  // in a row. Lead changes caused by that same moment ride along on the
  // board rather than interrupting again.
  const GATHER_MS = 2500, GATHER_MAX_MS = 6000;
  let gather = [], gatherTimer = 0, gatherFirst = 0;
  const storyQ = [];
  function onEvent(ev) {
    if (ev.old) return publishEvent(ev);
    if (!gather.length) gatherFirst = Date.now();
    gather.push(ev);
    clearTimeout(gatherTimer);
    gatherTimer = setTimeout(flushStories, Date.now() - gatherFirst > GATHER_MAX_MS ? 0 : GATHER_MS);
  }
  const TD_KINDS = new Set(['player_pass_td', 'player_rush_td', 'player_rec_td']);
  // game-state events, most important first (what leads when several fire for one game at once)
  const DEV_KINDS = new Set(['big_swing', 'nail_biter', 'player_big_day', 'player_boom_final', 'score_mark']);
  const GS_RANK = ['final_comeback', 'final_upset', 'final_tie', 'final_close', 'final_blowout', 'final', 'comeback', 'upset_done', 'upset_watch', 'lead_change', 'big_swing', 'nail_biter', 'score_mark', 'lock'];
  const tsOf = (x) => (typeof x.ts === 'number' ? x.ts : Date.parse(x.ts) || Date.now());
  function storyKey(ev) {
    if (ev.kind === 'news' && ev.newsItem) return 'news:' + ev.newsItem.id;
    if (ev.kind === 'player_injury' && ev.pid != null) return 'inj:' + ev.pid;
    if (TD_KINDS.has(ev.kind)) return 'td:' + (ev.pro || ev.pid) + ':' + Math.floor(tsOf(ev) / 120000); // one play: the passer and his receiver (keyed by team AND moment -- by team alone, a second TD from the same NFL team within 20 min was treated as a repeat)
    if (/^player_/.test(ev.kind) && ev.pid != null) return 'p:' + ev.pid + ':' + ev.kind;
    return null;
  }
  // The team's win % just before the latest update, from the matchup's history.
  function wpBefore(m, teamId) {
    if (!m || !m.series || m.series.length < 2) return null;
    const p = m.series[m.series.length - 2].wp;
    return Math.round(m.home === teamId ? p : 100 - p);
  }
  function impactsOf(group) {
    const byTeam = new Map();
    const add = (L, teamId, pl, extra) => {
      const k = L.id + '|' + teamId;
      let im = byTeam.get(k);
      if (!im) {
        const m = L.matchups.find((x) => x.home === teamId || x.away === teamId) || null;
        im = { L, teamId, team: T(L, teamId), opp: m ? T(L, m.home === teamId ? m.away : m.home) : null, m, players: [], delta: 0,
          wpNow: m ? Math.round(m.home === teamId ? m.wp : 100 - m.wp) : null, wpPrev: wpBefore(m, teamId) };
        byTeam.set(k, im);
      }
      if (pl && !im.players.some((x) => x.pid === pl.pid)) im.players.push(pl);
      if (extra && extra.delta) im.delta += extra.delta;
    };
    for (const ev of group) {
      if (ev.kind === 'news') { for (const h of ev.newsItem.hits || []) add(h.L, h.teamId, { name: h.p.n, pid: h.p.id, pos: h.p.pos, pro: h.p.tm, starter: h.starter }); continue; }
      if (!ev.league || !ev.team) continue;
      const teamId = ev.team.id;
      if (teamId == null || !ev.league.teams[teamId]) continue;
      add(ev.league, teamId, { name: ev.player, pid: ev.pid, pos: ev.pos, pro: ev.pro, starter: ev.kind !== 'player_bench_boom', kind: ev.kind, pts: ev.pts }, { delta: Number(ev.delta) || 0 });
    }
    return [...byTeam.values()];
  }
  function teamList(names) {
    if (names.length <= 1) return names[0] || '';
    if (names.length <= 3) return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    return names.slice(0, 2).join(', ') + ` and ${names.length - 2} more`;
  }
  // Moments already on air (storyKey -> time): if the same play or news item shows up again
  // later -- usually the other league's poll landing a minute behind -- it goes to the
  // rundown only instead of airing a second time.
  const aired = new Map(), AIRED_MS = 20 * 60 * 1000;
  function flushStories() {
    clearTimeout(gatherTimer);
    const batch = gather; gather = [];
    const groups = new Map(), singles = [];
    const now = Date.now();
    for (const [k, t] of aired) if (now - t > AIRED_MS) aired.delete(k);
    const tdPids = new Set(batch.filter((e) => TD_KINDS.has(e.kind) && e.pid != null).map((e) => e.pid));
    // (the title game's final has its own finale, and beside it nobody stops the show for a consolation game: rundown only)
    for (const ev of batch) if (/^final/.test(ev.kind) && ev.league && ev.matchup && phaseOf(ev.league) === 'champion' && !ev.matchup.bowl) ev.old = true;
    for (const ev of batch) {
      if (!TD_KINDS.has(ev.kind) && /^player_/.test(ev.kind) && tdPids.has(ev.pid) && ev.kind !== 'player_injury') continue; // folded into the touchdown
      const k = storyKey(ev);
      if (k && aired.has(k)) { publishEvent(Object.assign({}, ev, { old: true })); continue; }
      if (k) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(ev); } else singles.push(ev);
    }
    for (const k of groups.keys()) aired.set(k, now);
    const absorbed = new Map(); // league id|matchup id -> story (lead changes caused by the story)
    for (const group of groups.values()) {
      const impacts = impactsOf(group);
      // (a QB and his receiver on the same fantasy team is still one play: one story, not two cut-ins)
      if (impacts.length < 2 && !(impacts.length === 1 && group.filter((e) => TD_KINDS.has(e.kind)).length > 1)) { group.forEach(publishEvent); continue; }
      const story = makeStory(group, impacts);
      for (const im of impacts) if (im.m) absorbed.set(im.L.id + '|' + im.m.id, story);
      publishStory(story);
    }
    // One cut-in per game per update: a lead change, a comeback, an upset watch and a nail-biter can all fire
    // for the same game in the same refresh -- that was four cards about one game. The most important leads;
    // the rest go to the rundown only, and a lead change rides along as the leader's flip.
    const lead = new Map(), gk = (ev) => (ev.league && ev.matchup && GS_RANK.includes(ev.kind) ? ev.league.id + '|' + ev.matchup.id : null);
    for (const ev of singles) { const k = gk(ev); if (k && (!lead.has(k) || GS_RANK.indexOf(ev.kind) < GS_RANK.indexOf(lead.get(k).kind))) lead.set(k, ev); }
    for (const ev of singles) { const k = gk(ev), top = k && lead.get(k); if (!top || top === ev) continue;
      if (ev.kind === 'lead_change' && ev.team && top.priority >= 2) top.flip = { teamId: ev.team.id, from: ev.from };
      ev.old = true; }
    singles.sort((x, y) => (x.old ? 0 : 1) - (y.old ? 0 : 1)); // (the rundown keeps the newest per game: the folded ones go in first)
    for (const ev of singles) {
      const st = ev.matchup && ev.league && absorbed.get(ev.league.id + '|' + ev.matchup.id);
      if (st && /lead_change|big_swing/.test(ev.kind)) {
        const im = st.impacts.find((x) => x.L === ev.league && x.m && x.m.id === ev.matchup.id && ev.team && x.teamId === ev.team.id);
        if (im) { im.flipped = ev.kind === 'lead_change'; if (im.flipped) im.flipFrom = ev.from; }
        publishEvent(Object.assign({}, ev, { old: true })); // rundown only; the story already covers it on air
        continue;
      }
      publishEvent(ev);
    }
  }
  function makeStory(group, impacts) {
    const lead = group.slice().sort((a, b) => b.priority - a.priority)[0];
    // (bad plays get their own type: lumped in with 'play' they were written up as big plays -- "DJ Moore delivers" for a fumble)
    const negCorr = lead.kind === 'player_stat_correction' && lead.detail && lead.detail.old != null && Number(lead.pts) < Number(lead.detail.old);
    const type = lead.kind === 'news' ? 'news' : lead.kind === 'player_injury' ? 'injury' : TD_KINDS.has(lead.kind) ? 'score'
      : /^player_(interception|fumble|dud)$/.test(lead.kind) || negCorr ? 'bad' : lead.kind === 'player_stat_correction' ? 'correction' : 'play';
    const WHAT = { player_interception: 'interception', player_fumble: 'fumble', player_dud: 'quiet game', player_stat_correction: 'stat correction' }[lead.kind] || 'play';
    const leaguesHit = [...new Set(impacts.map((x) => x.L))];
    // Players: "Allen to Cook" for a passing touchdown caught by a different player.
    const pass = group.find((e) => e.kind === 'player_pass_td'), rec = group.find((e) => e.kind === 'player_rec_td');
    let PL = pass && rec && pass.player !== rec.player ? `${pass.player} to ${rec.player}` : (lead.player || (lead.newsItem && (lead.newsItem.hits[0] || {}).p && lead.newsItem.hits[0].p.n) || 'A player');
    const pids = [...new Set(impacts.flatMap((x) => x.players.map((p) => p.pid)))];
    const anyStarter = impacts.some((x) => x.players.some((p) => p.starter));
    let pri = Math.max(...group.map((e) => e.priority || 0));
    if (type === 'news') { const tier = (lead.newsItem && lead.newsItem.tier) || 'league'; pri = tier === 'breaking' ? (anyStarter ? 2 : 1) : tier === 'team' && anyStarter ? 1 : 0; }
    else if (leaguesHit.length > 1 || impacts.length >= 3) pri = Math.min(3, Math.max(2, pri + 1));
    // a touchdown for a starting player always gets a cut-in: in the other league's studio that means
    // cutting over there (playStory hands off); in both leagues it stays here, with the other league's
    // win-% change in one line
    if (type === 'score' && anyStarter) pri = Math.max(pri, 2);
    // Two teams in the same game both helped by one play (QB on one side, receiver on the other).
    const same = [];
    for (let i = 0; i < impacts.length; i++) for (let j = i + 1; j < impacts.length; j++) { const a = impacts[i], b = impacts[j]; if (a.m && b.m && a.L === b.L && a.m.id === b.m.id) same.push([a, b]); }
    return { story: true, ts: Math.max(...group.map((e) => tsOf(e))), type, kind: lead.kind, WHAT, priority: pri, impacts, leagues: leaguesHit, PL, pids, pro: lead.pro || (lead.newsItem && lead.newsItem.pro), pid: pids.length === 1 ? pids[0] : null,
      S2: lead.detail && lead.detail.status ? String(lead.detail.status).replace('_', ' ').toLowerCase() : 'questionable', head: lead.newsItem ? lead.newsItem.head : '', newsItem: lead.newsItem || null, same, ts: Date.now() };
  }
  // What it means for each team, in a few words: "Raiderz (starting, 48% → 61%)".
  function impactNote(im, type) {
    const p = im.players[0] || {}, d = im.wpNow != null && im.wpPrev != null ? im.wpNow - im.wpPrev : null;
    const role = p.starter === false ? 'bench' : type === 'news' || type === 'injury' ? 'starter' : '';
    const wp = d != null && Math.abs(d) >= 2 ? `${im.wpPrev}% → ${im.wpNow}%` : im.wpNow != null && type !== 'news' ? `${im.wpNow}% to win` : '';
    const bits = [role, wp].filter(Boolean).join(', ');
    return im.team.name + (bits ? ` (${bits})` : '');
  }
  function singleStory(st, im, v) {
    const pro = v === 'pro', who = impactNote(im, st.type), t = im.team.name, PL = st.PL;
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const H = { score: pro ? [`${PL.toUpperCase()} SCORES FOR ${t.toUpperCase()}`, `TOUCHDOWN ${PL.toUpperCase()}`] : [`${PL.toUpperCase()} TD!`, `SIX FOR ${t.toUpperCase()}`],
      play: pro ? [`${PL.toUpperCase()} BIG PLAY`, `${PL.toUpperCase()} DELIVERS`] : [`${PL.toUpperCase()} WENT OFF`, `BIG PLAY, ${PL.toUpperCase()}`],
      injury: pro ? [`${PL.toUpperCase()} ${st.S2.toUpperCase()}`] : [`UH OH: ${PL.toUpperCase()}`],
      bad: st.kind === 'player_fumble' ? (pro ? [`${PL.toUpperCase()} FUMBLES`, `COSTLY FUMBLE: ${PL.toUpperCase()}`] : [`BUTTERFINGERS, ${PL.toUpperCase()}`, `${PL.toUpperCase()} COUGHS IT UP`])
        : st.kind === 'player_interception' ? (pro ? [`${PL.toUpperCase()} PICKED OFF`, `INTERCEPTED: ${PL.toUpperCase()}`] : [`OOF, ${PL.toUpperCase()} PICK`, `${PL.toUpperCase()} THREW IT AWAY`])
        : st.kind === 'player_stat_correction' ? (pro ? [`STAT CORRECTION: ${PL.toUpperCase()}`] : [`POINTS TAKEN BACK: ${PL.toUpperCase()}`])
        : (pro ? [`${PL.toUpperCase()} STRUGGLES`, `QUIET DAY FOR ${PL.toUpperCase()}`] : [`${PL.toUpperCase()} NO-SHOW`, `WHERE WAS ${PL.toUpperCase()}?`]),
      correction: pro ? [`STAT CORRECTION: ${PL.toUpperCase()}`] : [`BONUS POINTS: ${PL.toUpperCase()}`] };
    const B = { score: pro ? [`${PL} finds the end zone for ${who}.`, `A ${st.pro || ''} touchdown from ${PL}, and ${who} cash in.`.replace('A  touchdown', 'A touchdown')] : [`${PL} scored! Good news for ${who}.`, `${PL} just found the end zone for ${who}!`],
      play: pro ? [`A big play from ${PL} moves ${who}.`, `${PL} breaks one, and ${who} benefit.`] : [`${PL} just made a big play for ${who}!`, `${PL} came through for ${who}.`],
      injury: pro ? [`${PL} is ${st.S2}, a concern for ${who}.`] : [`${PL} is ${st.S2}. Not great for ${who}.`],
      bad: st.kind === 'player_fumble' ? (pro ? [`${PL} puts it on the ground. That hurts ${who}.`, `A lost fumble from ${PL}, and it costs ${who}.`] : [`${PL} fumbled. Not ideal for ${who}.`, `${PL} lost the ball. Sorry, ${who}.`])
        : st.kind === 'player_interception' ? (pro ? [`${PL} throws an interception, a setback for ${who}.`, `Picked off: ${PL}, and ${who} lose ground.`] : [`${PL} threw a pick. Rough for ${who}.`, `Interception, ${PL}. ${who} groan.`])
        : st.kind === 'player_stat_correction' ? (pro ? [`A stat correction takes points away from ${PL}. That affects ${who}.`] : [`The stat folks took points back from ${PL}. Bad news for ${who}.`])
        : (pro ? [`${PL} hasn't delivered, and it's costing ${who}.`, `A quiet day from ${PL} leaves ${who} short.`] : [`${PL} isn't showing up today. Rough for ${who}.`, `${PL} is having a day to forget. Sorry, ${who}.`]),
      correction: pro ? [`A stat correction adds points for ${PL}, good news for ${who}.`] : [`${PL} just got some bonus points from a stat correction. Nice for ${who}!`] };
    const k = H[st.type] ? st.type : 'play', b = pick(B[k]);
    return { head: pick(H[k]), body: b, line: b };
  }
  function storyWords(st, L, onlyLeague) {
    // On air in one league's studio: talk about that league's teams, mention the other in one clause.
    const home = onlyLeague || (st.leagues.includes(L) ? L : null);
    const ims = home ? st.impacts.filter((x) => x.L === home) : st.impacts;
    const others = home ? st.impacts.filter((x) => x.L !== home) : [];
    const v = voice(L);
    if (st.type === 'news' && st.newsItem) {
      const w = newsWords(st.newsItem, L, home);
      if (others.length) { const many = new Set((st.newsItem.hits || []).map((h) => h.p.n)).size > 1, o = ` ${many ? 'It also affects' : 'Also on'} ${others.length} ${others.length === 1 ? 'team' : 'teams'} in the ${others[0].L.name}.`; w.body += o; w.line += o; if (w.brief) w.brief += o; }
      return w;
    }
    const WHERE = ims.length && new Set(ims.map((x) => x.L)).size > 1 ? 'both leagues' : `the ${(ims[0] || st.impacts[0]).L.name}`;
    // one team here: a plain single-team story ("1 teams" read badly); several: the multi-team lines
    const w = ims.length === 1 ? singleStory(st, ims[0], v) : Lines.write('multi_' + st.type, v, { WHAT: st.WHAT, PL: st.PL, N: ims.length, WHERE, WHO: teamList(ims.map((x) => impactNote(x, st.type))), PRO: st.pro || '', S2: st.S2, HEAD: st.head.replace(/\.$/, '') });
    if (w && others.length) { const names = teamList(others.map((x) => impactNote(x, st.type))), o = v === 'pro' ? ` In the ${others[0].L.name}, it also matters for ${names}.` : ` Over in the ${others[0].L.name}, ${names} feel${others.length === 1 ? 's' : ''} it too.`; w.body += o; w.line += o; }
    if (w && st.same.length) {
      const [a, b] = st.same[0];
      const extra = v === 'pro' ? ` ${a.team.name} and ${b.team.name} play each other, so this one partly cancels out.` : ` Funny thing: ${a.team.name} and ${b.team.name} are playing each other. Wash!`;
      w.body += extra; w.line += extra;
    }
    return w;
  }
  function publishStory(st) {
    // Rundown: every affected league gets the story, told from its own teams' side.
    for (const L of st.leagues) {
      const w = storyWords(st, L, L); if (!w) continue;
      const arr = rundown.get(L.id) || [], key = (st.pids || []).slice().sort().join(',');
      // the same player again within 15 minutes (a big play, then the touchdown): update that entry, don't stack three
      const dup = key ? arr.findIndex((x) => x.key === key && st.ts - x.ts < 15 * 60000) : -1; if (dup >= 0) arr.splice(dup, 1);
      arr.unshift({ key, head: w.head, brief: w.brief, body: w.body, line: w.line, ts: st.ts, priority: st.priority, fresh: true, color: st.impacts.find((x) => x.L === L).team.color });
      rundown.set(L.id, arr.slice(0, 30));
    }
    const w0 = storyWords(st, st.leagues.includes(cur) ? cur : st.leagues[0]);
    if (w0) { const k0 = (st.pids || []).slice().sort().join(','); if (k0) { const i0 = tickerHeads.findIndex((x) => x.key === k0); if (i0 >= 0) tickerHeads.splice(i0, 1); } tickerHeads.unshift({ key: k0, lg: st.leagues.length > 1 ? 'BOTH' : shortName(st.leagues[0]).toUpperCase(), text: w0.head, t: st.ts, color: teamColorIn(st.impacts[0].L, st.impacts[0].teamId, true) }); tickerHeads.length = Math.min(tickerHeads.length, 12); }
    renderSide();
    if (lock !== 'auto' && !st.leagues.some((L) => L.id === lock)) return;
    if (st.priority >= 2) storyQ.push(st);
    else if (st.priority >= 1 && w0) alertQ.push({ ev: { league: st.leagues.length > 1 ? null : st.leagues[0], kind: st.type === 'news' ? 'news' : st.kind || 'player_' + st.type, pid: st.pid, pro: st.pro }, w: w0 });
  }
  function impactBoard(st, L) {
    // Only the presenting studio's teams (the same moment isn't shown twice, once per league);
    // the other league gets a single line at the bottom.
    const mine = st.leagues.includes(L) ? st.impacts.filter((x) => x.L === L) : st.impacts, rest = st.impacts.filter((x) => !mine.includes(x));
    const multi = !st.leagues.includes(L) && st.leagues.length > 1;
    const ims = mine.slice().sort((a, b) => Math.abs((b.wpNow || 0) - (b.wpPrev || 0)) - Math.abs((a.wpNow || 0) - (a.wpPrev || 0)));
    const shown = ims.slice(0, 6);
    const rows = shown.map((im) => {
      const p = im.players[0] || {};
      const role = st.type === 'news' || st.type === 'injury' ? (im.players.some((x) => x.starter) ? (voice(L) === 'pro' ? 'Starter' : 'Starting') : 'Bench') : (p.starter === false ? 'Bench' : '');
      const d = im.wpNow != null && im.wpPrev != null ? im.wpNow - im.wpPrev : null;
      const wp = im.wpNow == null ? '' : `<div class="im-wp"><div class="im-bar"><i style="width:${im.wpNow}%;background:${esc(im.team.color)}"></i></div><span>${d != null && Math.abs(d) >= 1 ? `${im.wpPrev}% <b class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'}</b> ` : ''}${im.wpNow}%</span></div>`;
      return `<div class="im-row" style="--c:${esc(im.team.color)}">
        ${multi ? `<span class="im-lg">${esc(shortName(im.L).toUpperCase())}</span>` : ''}
        <span class="im-tm">${icon(im.team)}<b>${esc(im.team.name)}</b>${im.flipped ? `<em class="im-flip">${voice(L) === 'pro' ? 'TAKES LEAD' : 'NOW WINNING'}</em>` : ''}</span>
        <span class="im-pl">${esc(im.players.map((x) => x.name).join(' + '))}${role ? ` · ${role}` : ''}${im.delta ? ` · <b>+${im.delta.toFixed(1)}</b>` : ''}</span>
        ${wp}</div>`;
    }).join('');
    const more = (ims.length > shown.length ? `<div class="im-more">+${ims.length - shown.length} more ${ims.length - shown.length === 1 ? 'team' : 'teams'}</div>` : '')
      + (rest.length ? `<div class="im-more">Also affects ${esc(teamList(rest.map((x) => x.team.name)))} in the ${esc(rest[0].L.name)}</div>` : '');
    return `<div class="impact">${rows}${more}</div>`;
  }
  async function playStory(st) {
    busy = true;
    stopRecap();
    // One league: go to that studio. Both leagues: stay put; the board covers both.
    if (st.leagues.length === 1 && st.leagues[0] !== cur && lock === 'auto') { busy = false; await handoff(st.leagues[0], { held: true }); busy = true; }
    // A touchdown that counts in both leagues goes to the matchup it matters most to, wherever that is
    if (st.type === 'score' && st.leagues.length > 1 && lock === 'auto' && !reduceMotion()) {
      const t = tdList(st), best = (l) => Math.max(0, ...t.filter((x) => x.L === l).map((x) => gameWeight(l, x.m))), to = st.leagues.slice().sort((a, b) => best(b) - best(a))[0];
      if (to !== cur && best(to) - best(cur) > 18 && (best(to) >= 100 || Date.now() - lastHandoffAt > 45000)) { busy = false; await handoff(to, { held: true }); busy = true; }
      owe(t.filter((x) => x.L !== cur)); // (the other league has its own celebration when the show gets there)
    }
    const L = st.leagues.includes(cur) ? cur : st.leagues[0];
    const w = storyWords(st, L);
    if (!w) { busy = false; return; }
    const im0 = st.impacts.find((x) => x.L === L) || st.impacts[0];
    const weigh = (x) => gameWeight(L, x.m && L.matchups.find((m) => m.id === x.m.id)), byW = (a, b) => weigh(b) - weigh(a);
    // the play's players, passer first; each team in this league with what it gained; the other league as text
    const plays = []; for (const im of st.impacts) for (const p of im.players) if (!plays.some((q) => q.pid === p.pid)) plays.push(p);
    plays.sort((a, b) => (a.kind === 'player_pass_td' ? -1 : 0) - (b.kind === 'player_pass_td' ? -1 : 0));
    const here = st.impacts.filter((x) => x.L === L).sort(byW), there = st.impacts.filter((x) => x.L !== L);
    if (st.type === 'score' && im0 && await tdTakeover({ L, m: here[0] && here[0].m, scorers: here.map((x) => ({ teamId: x.teamId, pts: x.delta })), players: plays, line: w.line, quick: L === cur && !!rxGame(L, here.map((x) => x.teamId)),
      also: there.slice(0, 3).map((x) => `${x.team.name}${x.delta > 0 ? ' +' + fmt(x.delta) : ''} (${x.L.name})`) })) {
      lastBreakingAt = Date.now();
      for (const x of here) if (x.m) tdJust.set(L.id + '|' + x.m.id, Date.now());
      const flip = st.impacts.find((x) => x.flipped && x.L === cur && x.m);
      if (flip) { const fm = cur.matchups.find((x) => x.id === flip.m.id) || flip.m; if (!(await leadFlip(cur, fm, flip.teamId, flip.flipFrom))) await playReplay(cur, fm); } // (the touchdown, then the lead flip it caused)
      else if (!(await followFlip(L, here.map((x) => x.m).filter(Boolean)))) { busy = false; payoff(L, here.flatMap((x) => x.players.slice(0, 2).map((p, i) => ({ teamId: x.teamId, name: p.name, pid: p.pid, pro: p.pro, pts: i ? 0 : Number(x.delta) || 0 }))), here[0] && here[0].m); return; }
      busy = false; return;
    }
    const fx = false;
    const el = $('breaking'), pro = voice(L) === 'pro';
    el.style.setProperty('--bt', st.impacts[0].team.color || '#e11d2e');
    const what = { score: pro ? 'SCORING PLAY' : 'TOUCHDOWN', play: pro ? 'BREAKING' : 'BIG NEWS', injury: 'INJURY UPDATE', news: pro ? 'NEWS ALERT' : 'BIG NEWS', bad: pro ? 'SETBACK' : 'UH OH', correction: 'STAT CORRECTION' }[st.type] || 'BREAKING';
    const nHere = st.leagues.includes(L) ? st.impacts.filter((x) => x.L === L).length : st.impacts.length;
    el.querySelector('.kick').textContent = st.type === 'news' && st.newsItem ? `${TIER_LABEL[st.newsItem.tier || 'league'][pro ? 0 : 1]} · ${nHere} ${nHere === 1 ? 'TEAM' : 'TEAMS'}` : `${what} · ${nHere} ${nHere === 1 ? 'TEAM' : 'TEAMS'}`;
    el.querySelector('.hd').textContent = w.head;
    el.querySelector('.bd').textContent = w.body;
    const old = el.querySelector('.bk-hs'); if (old) old.remove();
    if (st.pid != null) { const hs = headshot(st.pid, st.pro, 'bk-hs'); if (hs) el.querySelector('.kick').insertAdjacentHTML('afterend', hs); }
    el.querySelector('.teams').innerHTML = impactBoard(st, L);
    el.querySelector('.meter').hidden = true;
    el.classList.add('board');
    el.classList.remove('out'); el.classList.add('show');
    if (st.type === 'news' && M.lift) M.lift(30);
    if (!fx) M.sting(st.type === 'injury' || st.type === 'bad' ? 'bad' : st.type === 'news' || st.type === 'correction' ? 'alert' : stingFor(st.kind || 'player_rush_td'));
    say(w.line);
    await sleep(9000 + 1300 * Math.min(4, st.impacts.length - 1));
    el.classList.add('out');
    await sleep(650);
    el.classList.remove('show', 'out', 'board');
    lastBreakingAt = Date.now();
    // If it flipped a game in this studio: the lead-change flip (or, if one just played, that game's replay).
    const flip = st.impacts.find((x) => x.flipped && x.L === cur && x.m);
    if (flip) { const fm = cur.matchups.find((x) => x.id === flip.m.id) || flip.m; if (!(await leadFlip(cur, fm, flip.teamId, flip.flipFrom))) await playReplay(cur, fm); }
    busy = false;
  }

  async function playBreaking({ ev, w }) {
    busy = true;
    stopRecap();
    const L = ev.league;
    if (L && L !== cur && lock === 'auto') { busy = false; await handoff(L, { held: true }); busy = true; }
    if (TD_FX_KINDS.has(ev.kind) && ev.team && await tdTakeover({ L, scorers: [{ teamId: ev.team.id, pts: ev.delta }], players: [{ name: ev.player, pid: ev.pid, pro: ev.pro, pos: ev.pos }], line: w.line, quick: L === cur && !!rxGame(L, [ev.team.id]), label: ev.kind === 'player_dst_score' ? (voice(L) === 'pro' ? 'DEFENSIVE SCORE' : 'PICK SIX!') : null })) {
      lastBreakingAt = Date.now(); if (L && ev.matchup) tdJust.set(L.id + '|' + ev.matchup.id, Date.now());
      const fl = await followFlip(L, ev.matchup ? [ev.matchup] : []); // (and the lead change it caused, right after)
      busy = false; if (!fl) payoff(L, [{ teamId: ev.team.id, name: ev.player, pid: ev.pid, pro: ev.pro, pts: Number(ev.delta) || 0 }]); // (or what it did to the matchup)
      return; // (the touchdown banner is the whole story: no breaking card after it)
    }
    if (/^final/.test(ev.kind) && ev.kind !== 'final_tie' && ev.matchup && ev.team && L) await finalStamp(L, L.matchups.find((x) => x.id === ev.matchup.id) || ev.matchup, ev.team.id);
    const fl = ev.kind === 'lead_change' && ev.team ? { teamId: ev.team.id, from: ev.from } : ev.flip; // (a comeback/upset card that also flipped the game shows the flip first)
    const fx = fl && ev.matchup ? await leadFlip(L, L.matchups.find((x) => x.id === ev.matchup.id) || ev.matchup, fl.teamId, fl.from) : false;
    const el = $('breaking'), m = ev.matchup;
    const tCol = (ev.team && ev.team.color) || '#e11d2e';
    el.style.setProperty('--bt', tCol);
    el.querySelector('.kick').textContent = /^final/.test(ev.kind) ? (voice(L) === 'pro' ? 'FINAL' : 'IT’S OVER') : ev.kind === 'comeback' ? (voice(L) === 'pro' ? 'COMEBACK' : 'COMEBACK ALERT') : /upset/.test(ev.kind) ? 'UPSET ALERT' : ev.kind === 'record_broken' ? (voice(L) === 'pro' ? 'HISTORY' : 'NEW RECORD') : ev.kind === 'advance' ? (voice(L) === 'pro' ? 'ADVANCES' : 'MOVING ON') : ev.kind === 'clinched' ? 'CLINCHED' : ev.kind === 'eliminated' ? 'ELIMINATED' : ev.kind === 'txn_trade' ? 'TRADE ALERT' : ev.kind === 'player_injury' ? 'INJURY UPDATE' : ev.kind === 'record_watch' ? 'RECORD WATCH' : /^player_/.test(ev.kind) ? (voice(L) === 'pro' ? 'SCORING PLAY' : 'BIG PLAY') : (voice(L) === 'pro' ? 'BREAKING' : 'BIG NEWS');
    el.querySelector('.hd').textContent = w.head;
    el.querySelector('.bd').textContent = w.body;
    const old = el.querySelector('.bk-hs'); if (old) old.remove();
    if (ev.pid != null || /^player_/.test(ev.kind)) { const hs = headshot(ev.pid, ev.pro, 'bk-hs'); if (hs) el.querySelector('.kick').insertAdjacentHTML('afterend', hs); }
    const teams = el.querySelector('.teams'), meter = el.querySelector('.meter');
    if (m && L) {
      const h = T(L, m.home), a = T(L, m.away);
      teams.innerHTML = `<span style="color:${esc(h.color)}">${icon(h)} ${esc(h.name)} ${fmt(m.hs)}</span><span style="opacity:.6">vs</span><span style="color:${esc(a.color)}">${fmt(m.as)} ${esc(a.name)} ${icon(a)}</span>`;
      meter.innerHTML = `<i style="width:50%;background:${esc(h.color)}"></i><i style="width:50%;background:${esc(a.color)}"></i>`;
      meter.hidden = false;
      setTimeout(() => { const [i1, i2] = meter.children; i1.style.width = m.wp + '%'; i2.style.width = (100 - m.wp) + '%'; }, 700);
    } else { teams.innerHTML = ''; meter.hidden = true; }
    el.classList.remove('out'); el.classList.add('show');
    if (/^txn/.test(ev.kind) && M.lift) M.lift(30); // (a trade: the music lifts for as long as it's told)
    if (!fx) M.sting(stingFor(ev.kind));
    say(w.line);
    await sleep(fx ? 7000 : 9000);
    el.classList.add('out');
    await sleep(650);
    el.classList.remove('show', 'out');
    if (m && L && /lead_change|big_swing|upset|comeback|final_close|nail_biter|record_broken/.test(ev.kind) && !storyQ.length && !breakingQ.some((x) => !deferred(x))) await playReplay(L, L.matchups.find((x) => x.id === m.id) || m); // (the replay chart only when nothing else is waiting)
    if (ev.kind === 'advance' && L) { const seg = SEGMENTS.bracket(L); if (seg) { showSegment(seg, true); segTimer && clearTimeout(segTimer); segTimer = setTimeout(nextSegment, 12000); } }
    lastBreakingAt = Date.now();
    busy = false;
    if (currentSeg && SEGMENTS[currentSeg.key] && currentSeg.leagueId === cur.id) { const again = NO_REFRESH.has(currentSeg.key) ? Object.assign({}, currentSeg) : rebuildSegment(currentSeg); /* (a still segment comes back exactly as it was) */ if (again) { again.title = currentSeg.title; again.line = currentSeg.line; again.dur = currentSeg.dur; showSegment(again, true);
      /* a time-lapse starts its replay over when it comes back, so it gets its full time again (otherwise the next segment would cut in halfway through the replay) */
      if (REPLAYS.has(again.key)) { clearTimeout(segTimer); segStarted = Date.now(); segDur = again.dur; segTimer = setTimeout(nextSegment, again.dur); } } }
  }
  // ------------------------------------------------------------------ big moments
  // Two full-screen beats that run right before the regular breaking card:
  //  * the touchdown takeover -- the scoring team's color slams across the set, TOUCHDOWN
  //    drops in letter by letter, the screen shakes, sparks fly, the player's headshot rises;
  //  * the lead-change flip -- a big stadium-board card with the old leader flips over to
  //    the new one, whose color floods it while their 3D metal emblem spins in.
  // Each runs at most once every ~20s so a flurry of scores doesn't turn into a light show.
  const reduceMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastTdFx = 0, lastFlipFx = 0;
  // FINAL: when a matchup ends, the winner's badge drops in and FINAL is stamped across it (before the final's card)
  async function finalStamp(L, m, wid) {
    if (!L || !m || wid == null || reduceMotion()) return false;
    const host = $('bigFx'), t = T3(L, wid), l = T(L, wid === m.home ? m.away : m.home), pro = voice(L) === 'pro';
    const side = wid === m.home ? 1 : 0, back = await sceneAt(L, m, m.bowl ? 'trophy' : side ? 'finL' : 'finR', ['tdf']), there = !!back && DeskSet.finale(t.color, side); // (at the stadium: the winner's half celebrates, the other half heads for the exits)
    host.className = there ? 'fs st' : 'fs';
    host.innerHTML = `<div class="fs-stage" style="--c:${esc(t.color)}"><div class="fs-glow"></div><div class="fs-badge">${emblemArt(L, wid, 'fs-emb')}</div><div class="fs-stamp">${pro ? 'FINAL' : 'WINNER'}</div></div>
      <div class="fs-plate" style="--c:${esc(t.color)}"><b>${esc(t.name)}</b><span>${fmtIn(m, wid === m.home ? m.hs : m.as)} – ${fmtIn(m, wid === m.home ? m.as : m.hs)} ${m.hs === m.as ? 'level with' : 'over'} ${esc(l.name)}${m.hs === m.as && !m.bowl ? ', on the better seed' : ''}${m.bowl ? ' · Bowl season champions' : ''}</span></div>`;
    host.style.display = 'block'; requestAnimationFrame(() => { void host.offsetWidth; host.classList.add('go'); });
    await sleep(950); M.sting('stamp'); tintSet(t.color, false); if (!there) { if (setOn()) DeskSet.hype(t.color, null, 'win'); shake(); }
    if (there) { const big = !!titleGame(L) && titleGame(L).id === m.id; await sleep(3400); DeskSet.shot(m.bowl ? (side ? 'finL' : 'finR') : big ? 'works' : 'worksIn', { mix: true }); DeskSet.hype(t.color, side); await sleep(big ? 10200 : 4800); /* (up to the sky for the fireworks: from outside for the title) */ } else await sleep(2900); host.classList.add('out'); await sleep(450);
    host.style.display = 'none'; host.className = ''; host.innerHTML = '';
    if (back) back();
    return true;
  }
  // the next NFL window (games kicking off together within the next 100 minutes)
  function nextWindow() {
    const now = Date.now(), pre = D.nfl.games.filter((g) => g.state === 'pre' && g.date > now - 5 * 60000 && g.date - now < 100 * 60000);
    if (!pre.length) return null;
    const at = Math.min(...pre.map((g) => g.date)), games = pre.filter((g) => Math.abs(g.date - at) < 20 * 60000);
    return { at, games, teams: new Set(games.flatMap((g) => [proKey(g.home.abbr), proKey(g.away.abbr)])) };
  }
  // halftime on the day: nothing on, some games already final today, and another window still to come
  function halftimeNow() {
    const g = D.nfl.games, now = Date.now(); if (!g.length || g.some((x) => x.state === 'in')) return null;
    const done = g.filter((x) => x.state === 'post' && now - x.date < 8 * 3600000), next = g.filter((x) => x.state === 'pre' && x.date > now && x.date - now < 3 * 3600000);
    if (!done.length || !next.length) return null;
    const at = Math.min(...next.map((x) => x.date));
    return { from: Math.min(...done.map((x) => x.date)), next: at, nextGames: next.filter((x) => Math.abs(x.date - at) < 20 * 60000).length };
  }
  // A lead change caused by a touchdown plays right after the touchdown banner, not 15 s later in the queue
  // (or demoted to the alert strip on a busy day): tdJust remembers which games just had a touchdown on air.
  const tdJust = new Map(); // league id|matchup id -> when its touchdown aired
  const isFollow = (ev) => ev && GS_RANK.includes(ev.kind) && ev.league && ev.matchup && Date.now() - (tdJust.get(ev.league.id + '|' + ev.matchup.id) || 0) < 4 * 60000;
  // After a touchdown banner: the game-state card it caused for that game (lead change, comeback, upset watch...)
  // plays right away -- cause, then effect -- instead of 15 s later behind other cut-ins.
  async function followFlip(L, ms) {
    if (!L) return false;
    const ids = new Set(ms.map((m) => m.id));
    const i = breakingQ.findIndex((x) => x.ev && GS_RANK.includes(x.ev.kind) && x.ev.league === L && x.ev.matchup && ids.has(x.ev.matchup.id));
    if (i < 0) return false;
    const item = breakingQ.splice(i, 1)[0];
    busy = false; await playBreaking(item); busy = true;
    return true;
  }
  const shade = (hex, k) => { if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return hex; const n = parseInt(hex.slice(1), 16); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0')).join(''); };
  // (right: the cut-out turned to face right -- for an emblem on the left end of something, looking in at it)
  const emblemArt = (L, id, cls, right) => { const t3 = T3(L, id), cut = window.Cine && Cine.ready && Cine.clipOf ? (right && Cine.clipOf(t3, 'cutoutL')) || Cine.clipOf(t3, 'cutout') : null; return cut ? `<img class="${cls}" src="${esc(cut)}" alt="">` : `<span class="${cls} flat">${icon(T(L, id))}</span>`; };
  function sparks(cv, x, y, colors, n, w = 1920, h = 1080) {
    const ctx = cv.getContext('2d'); cv.width = w; cv.height = h;
    const ps = Array.from({ length: n }, () => { const a = Math.random() * Math.PI * 2, v = 6 + Math.random() * 22; return { x: x + (Math.random() - 0.5) * 900, y: y + (Math.random() - 0.5) * 120, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 8, life: 0.8 + Math.random() * 0.9, c: colors[Math.floor(Math.random() * colors.length)], w: 2 + Math.random() * 4 }; });
    let t0 = 0;
    const step = (ts) => {
      if (!cv.isConnected) return; if (!t0) t0 = ts; const dt = 1 / 60, age = (ts - t0) / 1000;
      ctx.clearRect(0, 0, cv.width, cv.height); ctx.globalCompositeOperation = 'lighter'; let alive = 0;
      for (const p of ps) { if (age > p.life) continue; alive++; p.vy += 0.6; p.vx *= 0.985; const ox = p.x, oy = p.y; p.x += p.vx; p.y += p.vy;
        ctx.globalAlpha = Math.max(0, 1 - age / p.life); ctx.strokeStyle = p.c; ctx.lineWidth = p.w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(ox - p.vx * 1.5, oy - p.vy * 1.5); ctx.lineTo(p.x, p.y); ctx.stroke(); }
      if (alive) requestAnimationFrame(step); else ctx.clearRect(0, 0, cv.width, cv.height);
      void dt;
    };
    requestAnimationFrame(step);
  }
  function shake() { const f = $('frame'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); setTimeout(() => f.classList.remove('shake'), 700); }
  // A touchdown banner across the bottom of the set, in place of the breaking card -- one per play.
  // Every fantasy team the play scored for gets its 3D emblem (the transparent cut-out, facing in)
  // standing up out of the left end with what it gained; TOUCHDOWN and the play ("Allen → Cook") in
  // the first team's color; the players' headshots standing up out of the right end (the scorer in
  // front, the passer behind). The anchor reads the line meanwhile.
  //   scorers: [{ teamId, pts }] in this league, players: [{ name, pid, pro, pos }] passer first,
  //   also: ['Team +6.0 (Family League)'] -- the same play in the other league, as text
  async function tdTakeover({ L, m, scorers, players, also, label, line, quick, ago }) { // (quick: what it did to the matchup comes right after, so it's shorter)
    scorers = (scorers || []).filter((x) => x && x.teamId != null && L && L.teams[x.teamId]).slice(0, 3);
    if (!L || !scorers.length || reduceMotion() || Date.now() - lastTdFx < 20000) return false;
    lastTdFx = Date.now();
    players = (players || []).filter((p) => p && p.name).slice(0, 2);
    const back = await tdScene(L, scorers, m);
    if (!back && setOn()) { const am = setAir && setAir.m != null && findGame(L, setAir.m); DeskSet.hype(T(L, scorers[0].teamId).color, seatOf(L, am, scorers[0].teamId), true); }
    const t = T3(L, scorers[0].teamId), c = t.color || '#e11d2e', host = $('bigFx'), pro2 = voice(L) === 'pro';
    const word = label || 'TOUCHDOWN', n = scorers.length, one = n === 1 && players.length <= 1;
    const ptsTxt = (v) => (Number(v) > 0 ? '+' + fmt(v) : '');
    host.style.setProperty('--c', c); host.style.setProperty('--c2', shade(c, -0.6)); host.style.setProperty('--c3', shade(c, 0.5));
    host.style.setProperty('--gw', (n > 1 || players.length > 1 ? 540 : 440) + 'px'); // (the same room at both ends, so the words sit in the middle)
    const p0 = players[0] || {};
    const sub = one
      ? `${esc([p0.pos, p0.pro].filter(Boolean).join(' · '))}${p0.pos || p0.pro ? ' · ' : ''}${pro2 ? 'for' : 'scores for'} <i>${esc(T(L, scorers[0].teamId).name)}</i>${ptsTxt(scorers[0].pts) ? ` <em>${ptsTxt(scorers[0].pts)}</em>` : ''}`
      : scorers.map((x) => `<i>${esc(T(L, x.teamId).name)}</i>${n === 1 && ptsTxt(x.pts) ? ` <em>${ptsTxt(x.pts)}</em>` : ''}`).join(' &nbsp;·&nbsp; ');
    host.className = 'tdb' + (one ? '' : ' multi') + ((also || []).length || ago ? ' also' : '');
    // a play for more than one team: the bar is the first team's color, with an accent stripe along
    // its top edge in the other team's color (split between them if there are two others)
    const others = scorers.slice(1).map((x) => T3(L, x.teamId).color || c);
    const accent = others.length ? `<i class="tdb-accent" style="background:${others.length > 1 ? `linear-gradient(90deg, ${esc(others[0])} 0 50%, ${esc(others[1])} 50% 100%)` : esc(others[0])}"></i>` : '';
    host.innerHTML = `<div class="tdb-glow"></div><div class="tdb-bar">${accent}
        <div class="tdb-media"></div>
        <div class="tdb-body"><div class="tdb-word">${[...word].map((ch, i) => (ch === ' ' ? '<span class="sp"></span>' : `<span style="--i:${i}">${esc(ch)}</span>`)).join('')}</div>
          <div class="tdb-info"><b>${players.map((p) => esc(p.name)).join(' <s>→</s> ')}</b><span>${sub}</span>${(also || []).length || ago ? `<small>${[ago ? esc(ago) : '', (also || []).length ? `Also: ${also.map(esc).join(' · ')}` : ''].filter(Boolean).join(' · ')}</small>` : ''}</div></div>
        <canvas class="tdb-spark"></canvas>
      </div>${scorers.map((x, i) => `<div class="tdb-e" style="--k:${i};--n:${n}">${emblemArt(L, x.teamId, 'tdb-emb', true)}${n > 1 && ptsTxt(x.pts) ? `<b class="tdb-pts" style="--tc:${esc(T3(L, x.teamId).color || c)}">${ptsTxt(x.pts)}</b>` : ''}</div>`).join('')}
      ${players.slice().reverse().map((p, i, arr) => (p.pid != null || p.pro ? headshot(p.pid, p.pro, 'tdb-hs' + (arr.length > 1 && i === 0 ? ' back' : '')) : '')).join('')}`;
    host.style.display = 'block';
    for (const e of host.querySelectorAll('.tdb-info > *')) for (let f = parseFloat(getComputedStyle(e).fontSize), lo = f * 0.68; f > lo && e.scrollWidth > e.clientWidth; f -= 1) e.style.fontSize = f - 1 + 'px'; // (long names get smaller before they're cut off)
    requestAnimationFrame(() => { void host.offsetWidth; host.classList.add('go'); }); // (layout first, so the transitions have a start)
    M.sting('td'); if (M.pulse) M.pulse(0.2); tintSet(c, false); // (a touchdown lifts the music for a while, and tints the set)
    if (line) say(line);
    await sleep(250 + 900 + 120 * (n - 1) + 60 * word.length);
    sparks(host.querySelector('.tdb-spark'), 760, 90, [c, shade(c, 0.5), '#ffffff', '#ffd166'], 70, 1824, 230);
    await sleep(back ? 6200 : quick ? 5000 : 9000); // (up about 11 s in all, or 7; with the celebration, as long as that takes)
    host.classList.add('out'); await sleep(550);
    host.style.display = 'none'; host.className = ''; host.innerHTML = ''; if (back) back();
    return true;
  }
  // A touchdown goes to where it was scored: that matchup's stadium, the end zone of the team it counts for, and that team's
  // own celebration (desk-cele.js), with the panels out of the way and the banner under it. Returns what puts the show back,
  // or null when the stadium can't (off, or too slow): then it's the banner on its own.
  // A moment at the stadium it happened in: the screens step aside, the show cuts there, and back() brings everything
  // back. Null when the stadium isn't up, or something else has the picture.
  async function sceneAt(L, m, want, cls) {
    if (L !== cur || !filmOk() || filming) return null; const sky = skyNow(L, homeOf(m)), beg = m.done || begun(L, m), root = document.body, put = ['film'].concat(cls || []); let done = false;
    const back = () => { if (done) return; done = true; filming = false; filmEnd = Date.now(); root.classList.remove(...put); restCamera('crowd'); if (currentSeg) setLayout(currentSeg); };
    filming = true; sceneSeg = null; DeskSet.graphics(null); root.classList.add(...put); DeskSet.quiet(0); DeskSet.emblems(false); DeskSet.tense(false);
    try {
      await DeskSet.game({ ...dressOf(L, m), final: !!m.done && !(m.bowl && m.bowl.show), home: setTeam(L, m.home), away: m.away != null ? setTeam(L, m.away) : null, wp: m.wp, crowd: crowdOf(L, m), hs: beg ? m.hs : null, as: beg ? m.as : null, sky: sky.sky, am: sky.am, venue: homeOf(m) !== m.home ? setTeam(L, homeOf(m)) : undefined, wx: wxAt(L, homeOf(m)), warm: L.studio !== 'pro', arrive: want });
      if (DeskSet.at() !== want) DeskSet.shot(want, { mix: true }); setAir = { L: L.id, m: m.id, t: null };
    } catch (e) { console.warn('stadium', e); back(); return null; }
    return back;
  }
  // (bowl season: at the bowl he's playing in, his team on the home side for it, unless it's one of the featured two)
  function bowlTdHome(L, id) { if (!DeskBowl.ready) return null; const l = DeskBowl.now(L), b = l.find((x) => x.live && (x.a.tid === id || x.b.tid === id)); if (b) return bowlM(b); const in2 = (x) => x.live && x.house.some((q) => q.tid === id), on = l.find(in2) || l.find((x) => x.live) || l[0]; if (!on) return null; const r = DeskBowl.board(L).find((x) => x.tid === id); if (!r) return null; const me = { tid: id, n: 1, pts: r.by[on.week], tot: r.pts, rank: r.rank, left: 1 }; return bowlM({ ...on, id: 'bowl:td' + id, a: me, b: on.a, share: 60, house: on.house.slice().sort((x, y) => (y.tid === id) - (x.tid === id)) }); /* (the crowd from the game he's in) */ }
  async function tdScene(L, scorers, at) {
    const ids = scorers.map((x) => x.teamId), m = bowlOn() ? bowlTdHome(L, ids[0]) : (at && L.matchups.find((x) => x.id === at.id)) || tdGame(L, ids); if (!m) return null; // (the same matchup "What it did" is about)
    const id = ids.find((x) => x === m.home || x === m.away), side = id === m.home ? 1 : 0, back = await sceneAt(L, m, side ? 'tdL' : 'tdR', ['tdf']); if (!back) return null;
    try { if (!(await DeskSet.celebrate(T(L, id), side))) DeskSet.hype(T(L, id).color, side, true); for (const o of ids) { const s = o === id ? null : seatOf(L, m, o); if (s != null && m.bowl) DeskSet.react(s, 0.8); } /* (it can count for more than one team in there) */ } catch (e) { console.warn('touchdown', e); back(); return null; }
    return back;
  }
  // ---- who's on: before a window kicks off, a short film for a matchup -- the stadium, then everyone each side has playing
  // at that time, the visitors first: their real photos, one at a time in front of the lit-up tunnel, then all together
  const introKey = 'deskIntros', introDone = () => { try { return JSON.parse(localStorage.getItem(introKey) || '[]'); } catch (e) { return []; } }; let introAt = 0;
  const introId = (L, m, w) => [L.id, L.week, m.id, Math.round(w.at / 3600000)].join(':');
  const ON_LAST = ['D/ST', 'K', 'TE', 'WR', 'RB', 'QB'];
  const playingIn = (L, id, w) => (L.lineups.get(id) || []).filter((p) => !p.bench && p.n && w.teams.has(proKey(p.tm)) && !/^(OUT|INJURY_RESERVE|SUSPENSION)$/.test(p.inj || '')).sort((a, b) => ON_LAST.indexOf(a.pos) - ON_LAST.indexOf(b.pos) || (Number(a.proj) || 0) - (Number(b.proj) || 0)).slice(-9); // (the quarterback comes last)
  // Which matchup is next: in the 50 minutes before a window, nothing on yet, each matchup once a window
  function introNext(L) {
    if (!filmOk() || filming || Date.now() - introAt < 6 * 60000 || D.nfl.games.some((g) => g.state === 'in')) return null; const w = nextWindow(), now = Date.now(); if (!w || w.at - now > 50 * 60000 || w.at - now < 2.5 * 60000) return null;
    const had = new Set(introDone()), n = (m) => [m.home, m.away].map((id) => playingIn(L, id, w).length), rank = (m) => (titleOf(L, m.home, m.away) ? 200 : 0) + (isPlayoffM(L, m) ? 100 : 0) - Math.abs(m.wp - 50) + 4 * (n(m)[0] + n(m)[1]);
    const m = L.matchups.filter((x) => !x.done && x.away != null && !isConsolation(L, x) && !had.has(introId(L, x, w)) && Math.min(...n(x)) >= 1 && n(x)[0] + n(x)[1] >= 4).sort((a, b) => rank(b) - rank(a))[0]; return m ? { m, w } : null;
  }
  async function introShow(L, m, w) {
    if (busy) return false; busy = true; introAt = Date.now(); const host = $('bigFx'), pro = voice(L) === 'pro', champ = titleOf(L, m.home, m.away), p0 = etParts(w.at), when = `${p0.weekday} ${Number(p0.hour) % 12 || 12}:${p0.minute} ${Number(p0.hour) >= 12 ? 'PM' : 'AM'}`; let back = null;
    const on = new Map([m.away, m.home].map((id) => [id, playingIn(L, id, w)])), many = (n) => `${n} ${n === 1 ? 'player' : 'players'}`, col = (t) => `--c:${t.color};--c2:${shade(t.color, -0.5)};--c3:${shade(t.color, 0.45)}`, big = (p) => headshot(p.id, p.tm, 'in-hs').replace('loading="lazy"', '');
    const game = (p) => { const g = w.games.find((x) => [x.home.abbr, x.away.abbr].some((a) => proKey(a) === proKey(p.tm))); return g ? (proKey(g.home.abbr) === proKey(p.tm) ? `vs ${g.away.abbr}` : `at ${g.home.abbr}`) : ''; };
    try {
      back = await sceneAt(L, m, 'filmHigh', ['tdf']); if (!back) return false;
      try { localStorage.setItem(introKey, JSON.stringify(introDone().slice(-40).concat(introId(L, m, w)))); } catch (e) { /* private mode */ }
      for (const ps of on.values()) ps.forEach((p) => { const m1 = /src="([^"]+)"/.exec(big(p)); if (m1) new Image().src = m1[1]; }); // (the photos ready before they're needed)
      const H = T(L, m.home), A = T(L, m.away); host.className = 'inb'; host.innerHTML = '<div class="in-stage"></div><div class="in-bar"><div class="in-l"></div><div class="in-tx"><small></small><b></b><span></span></div><div class="in-r"></div></div>'; host.style.cssText = col(H); host.style.display = 'block';
      const bar = host.querySelector('.in-bar'), stage = host.querySelector('.in-stage'), q = (c) => bar.querySelector(c), show = (k, name, sub, l, r) => { q('small').textContent = k; const b = q('b'); b.textContent = name; q('span').textContent = sub; if (l != null) q('.in-l').innerHTML = l; if (r != null) q('.in-r').innerHTML = r; b.style.fontSize = ''; for (let f = 100; f > 46 && b.scrollWidth > b.clientWidth; f -= 6) b.style.fontSize = f - 6 + 'px'; bar.classList.remove('sw'); void bar.offsetWidth; bar.classList.add('sw'); };
      const put = (html, cls) => { [...stage.children].forEach((x) => { x.classList.add('bye'); setTimeout(() => x.remove(), 500); }); if (!html) return; const d = document.createElement('div'); d.className = cls; d.innerHTML = html; stage.appendChild(d); };
      M.sting('handoff'); show(champ ? `${pro ? 'The Championship' : 'The Big Game'} · ${when}` : `${pro ? 'Playing' : 'Who’s on'} ${when}`, `${A.name} vs ${H.name}`, `${many(on.get(m.away).length)} against ${many(on.get(m.home).length)}`, emblemArt(L, m.away, 'in-emb'), emblemArt(L, m.home, 'in-emb')); requestAnimationFrame(() => bar.classList.add('go')); say(pro ? `Here's who's playing ${when} in ${A.name} against ${H.name}.` : `Here's who's on at ${when}: ${A.name} and ${H.name}!`);
      await sleep(4600);
      for (const id of [m.away, m.home]) {
        const side = id === m.home ? 1 : 0, t = T(L, id), ps = on.get(id); bar.classList.remove('go'); await sleep(260); put(''); if (!ps.length) continue;
        DeskSet.shot(side ? 'inL' : 'inR', { mix: true }); const run = await DeskSet.introduce(t, side, ps.length); if (!run) break; host.style.cssText = `${col(t)};display:block`;
        show(when, t.name, `${many(ps.length)} up`, emblemArt(L, id, 'in-emb'), emblemArt(L, id, 'in-emb')); bar.classList.add('go');
        // (kept in step with the stadium's own clock, so the sparks go up with the name)
        let k0 = -1; for (;;) { const s = DeskSet.eventT(); if (s == null || s > run.dur - 0.7) break; let k = -1; while (k + 1 < run.at.length && s >= run.at[k + 1]) k++; if (s > run.at[run.at.length - 1] + 2.2) k = ps.length;
          if (k !== k0 && k >= 0) { k0 = k; const p = ps[k]; DeskSet.quiet(0.3);
            if (p) { put(`<i></i>${big(p)}`, 'in-one' + (k % 2 ? ' odd' : '')); show([p.pos, p.tm, game(p)].filter(Boolean).join(' · '), p.n, `${fmt(p.proj)} projected`, `<img class="in-pro" src="https://a.espncdn.com/i/teamlogos/nfl/500/${esc(String(p.tm).toLowerCase())}.png" alt="" onerror="this.style.visibility='hidden'">`, null); M.sting('cut'); }
            else { put(ps.map((x) => `<figure>${big(x)}<figcaption>${esc(/D\/ST/.test(x.n) ? x.n.replace(/\s*D\/ST/, '') : lastName(x.n))}</figcaption></figure>`).join(''), 'in-all'); stage.lastChild.style.setProperty('--n', ps.length); show(`${when} · ${many(ps.length)}`, t.name, `${fmt(ps.reduce((n, x) => n + (Number(x.proj) || 0), 0))} points projected from this group`, emblemArt(L, id, 'in-emb'), null); M.sting('lead'); DeskSet.hype(t.color, side, true); } }
          await sleep(60); }
      }
      bar.classList.remove('go'); put(''); await sleep(450); DeskSet.quiet(0);
      if (champ && setOn()) { DeskSet.shot('trophy', { mix: true }); await sleep(6500); }
      return true;
    } finally { host.style.cssText = 'display: none'; host.className = ''; host.innerHTML = ''; if (back) back(); busy = false; }
  }
  async function leadFlip(L, m, newId, fromPct) {
    if (!L || !m || newId == null || reduceMotion() || Date.now() - lastFlipFx < 20000) return false;
    lastFlipFx = Date.now(); const back = await sceneAt(L, m, 'flip', ['tdf']); // (at the stadium, where the whole house turns over its cards)
    const oldId = newId === m.home ? m.away : m.home, nT = T3(L, newId), oT = T3(L, oldId), host = $('bigFx'), pro = voice(L) === 'pro';
    const sc = (id) => fmt(id === m.home ? m.hs : m.as);
    // just the two badges: the old leader's emblem flips like a coin and lands on the new leader's
    const other = (id) => (id === m.home ? m.away : m.home), plate = (id, t, cls, label, sub) => `<div class="lf-plate ${cls}" style="--c:${esc(t.color)}"><small>${label}</small><b>${esc(t.name)} ${sc(id)}</b><span>${sub} · ${esc(T(L, other(id)).name)} ${sc(other(id))}</span></div>`; // (the other team's score on the plate's last line)
    host.className = back ? 'lf st' : 'lf';
    host.innerHTML = `<div class="lf-k">${pro ? 'LEAD CHANGE' : 'THE LEAD FLIPS!'}</div>
      <div class="lf-stage" style="--co:${esc(oT.color)};--cn:${esc(nT.color)}"><div class="lf-glow old"></div><div class="lf-glow new"></div><div class="lf-shadow"></div>
        <div class="lf-coin"><div class="lf-face front">${emblemArt(L, oldId, 'lf-emb')}</div><div class="lf-face back">${emblemArt(L, newId, 'lf-emb')}</div></div></div>
      ${plate(oldId, oT, 'old', pro ? 'LED THIS ONE' : 'WAS WINNING', `was ${fromPct ? fromPct + '% ' : ''}to win`)}${plate(newId, nT, 'new', pro ? 'NEW LEADER' : 'TAKES OVER', `now <em>${pctText(newId === m.home ? m.wp : 100 - m.wp)}</em> to win`)}`;
    host.style.display = 'block';
    requestAnimationFrame(() => { void host.offsetWidth; host.classList.add('go'); }); // (layout first, so the transitions have a start)
    if (back) DeskSet.flip(oT.color, nT.color, newId === m.home ? 1 : 0);
    await sleep(1500);
    host.classList.add('flip'); M.sting('lead'); if (M.pulse) M.pulse(0.3); tintSet(nT.color, true);
    await sleep(950); if (back) DeskSet.hype(nT.color, newId === m.home ? 1 : 0, true); else shake(); // (as the badge lands)
    if (!back) sparks(host.querySelector('.lf-spark') || host.appendChild(Object.assign(document.createElement('canvas'), { className: 'lf-spark' })), 960, 470, [nT.color, shade(nT.color, 0.5), '#ffffff'], 90);
    await sleep(back ? 6500 : 5000);
    host.classList.add('out'); await sleep(480);
    host.style.display = 'none'; host.className = ''; host.innerHTML = ''; if (back) back();
    // and the matchup's own card on the board (if it's showing) flips to match
    const card = $('segBody').querySelector(`[data-roll="${CSS.escape(m.id + 'h')}"]`); const sb = card && card.closest('.sb');
    if (sb) { sb.classList.remove('lc-flip'); void sb.offsetWidth; sb.classList.add('lc-flip'); }
    return true;
  }
  const TD_FX_KINDS = new Set(['player_pass_td', 'player_rush_td', 'player_rec_td', 'player_dst_score']);

  async function playAlert({ ev, w }) {
    busy = true;
    const el = $('alert'), L = ev.league;
    el.querySelector('.tag').textContent = L ? shortName(L).toUpperCase() : 'NFL';
    el.querySelector('.txt b').textContent = w.head;
    el.querySelector('.txt span').textContent = w.body;
    const ic = el.querySelector('.ic'); if (ic) ic.remove();
    if (ev.pid != null || /^player_/.test(ev.kind)) el.insertAdjacentHTML('beforeend', `<span class="ic">${headshot(ev.pid, ev.pro, 'hs-al')}</span>`);
    // (the developing tier: bigger, a pulsing DEVELOPING tag, the team's color down the side, a bit longer)
    const dev = !!ev.developing; el.classList.toggle('dev', dev);
    el.style.setProperty('--dc', (ev.team && L && ev.team.id != null && L.teams[ev.team.id] ? teamColorIn(L, ev.team.id) : '') || '#e11d2e');
    el.classList.add('show');
    M.sting(dev ? 'dev' : /^player_/.test(ev.kind) ? stingFor(ev.kind) : 'alert');
    await sleep(dev ? 8000 : 6500);
    el.classList.remove('show');
    await sleep(500);
    busy = false;
  }
  // ---- what airs next
  // Cut-ins wait in two queues (stories: one play, several teams; cards: everything else). Each turn:
  //  * stale ones are dropped (they're already in the rundown): anything older than 8 minutes, a lead change
  //    whose team no longer leads, a swing or nail-biter older than 5, and an older card about a game that
  //    has a newer one waiting;
  //  * the most important goes first (finals that are upsets or comebacks before everything), then this
  //    studio's before the other's, then oldest first -- stories and single plays in one order;
  //  * the other studio's cut-ins wait while we just switched over (90 s), so busy afternoons don't ping-pong,
  //    unless they're the biggest kind or have waited 2.5 minutes.
  let lastHandoffAt = 0;
  const ageOf = (x) => Date.now() - tsOf(x.story ? x : x.ev);
  const leagueOf = (x) => (x.story ? (x.leagues.includes(cur) ? cur : x.leagues[0]) : x.ev.league);
  const priOf = (x) => (x.story ? x.priority : x.ev.priority) || 0;
  const deferred = (x) => { const L = leagueOf(x); return lock === 'auto' && L && L !== cur && priOf(x) < 3 && Date.now() - lastHandoffAt < 90000 && ageOf(x) < 150000; };
  function prune() {
    const keep = (x) => {
      if (ageOf(x) > 8 * 60000) { if (lock === 'auto' && isTd(x)) owe(tdList(x).filter((t) => t.L !== cur)); return false; }
      if (x.story) return true;
      const ev = x.ev, m = ev.matchup && ev.league && ev.league.matchups.find((y) => y.id === ev.matchup.id);
      if (ev.kind === 'lead_change' && m && ev.team && (ev.team.id === m.home ? m.wp : 100 - m.wp) < 50) return false; // (the lead flipped back)
      if (/big_swing|nail_biter/.test(ev.kind) && ageOf(x) > 5 * 60000) return false;
      if (GS_RANK.includes(ev.kind) && breakingQ.some((y) => y !== x && y.ev.league === ev.league && y.ev.matchup && ev.matchup && y.ev.matchup.id === ev.matchup.id && GS_RANK.includes(y.ev.kind) && tsOf(y.ev) > tsOf(ev) && !/^final/.test(ev.kind))) return false; // (a newer card about the same game)
      return true;
    };
    for (const Q of [storyQ, breakingQ]) for (let i = Q.length - 1; i >= 0; i--) if (!keep(Q[i])) Q.splice(i, 1);
  }
  function nextCut() {
    const all = storyQ.map((x) => ({ x, story: true })).concat(breakingQ.map((x) => ({ x, story: false }))).filter((c) => !deferred(c.x));
    all.sort((a, b) => (priOf(b.x) >= 3) - (priOf(a.x) >= 3) || (leagueOf(b.x) === cur) - (leagueOf(a.x) === cur) || ageOf(b.x) - ageOf(a.x));
    const c = all[0]; if (!c) return null;
    const Q = c.story ? storyQ : breakingQ; Q.splice(Q.indexOf(c.x), 1);
    return c;
  }
  async function pump() {
    if (busy) return; liveShow(); if (!busy && !storyQ.length && !breakingQ.length && snowNow()) return; if (busy || payoffOn() || (currentSeg && currentSeg.cutin && Date.now() - segStarted < 7000)) return; // (a cut-in gets a few seconds before anything else)
    prune();
    // a time-lapse plays to the end: full-screen interruptions (and a switch to the other studio) wait until it's
    // over -- at most ~25 s -- then play right after (a breaking card used to cut it off or restart it)
    if (currentSeg && REPLAYS.has(currentSeg.key) && Date.now() - segStarted < Math.min(segDur, 25000) - 500 && (storyQ.length || breakingQ.length)) {
      if (alertQ.length) { if (alertQ.length > 6) alertQ.splice(0, alertQ.length - 6); return playAlert(alertQ.shift()); }
      return;
    }
    if (breakingQ.length > 3) { for (let i = 0; breakingQ.length > 2 && i < breakingQ.length;) { if (breakingQ[i].ev && (GS_RANK.includes(breakingQ[i].ev.kind) || priOf(breakingQ[i]) >= 3 || TD_FX_KINDS.has(breakingQ[i].ev.kind))) i++; else alertQ.unshift(breakingQ.splice(i, 1)[0]); } } // too much at once: older plain plays become alerts (game moments and touchdowns keep their cut-in; stale ones were pruned above)
    { const f = breakingQ.findIndex((x) => isFollow(x.ev)); if (f >= 0 && !(storyQ.concat(breakingQ).filter((x) => isTd(x) && !deferred(x)).length > 1) && !(currentSeg && REPLAYS.has(currentSeg.key) && Date.now() - segStarted < Math.min(segDur, 25000) - 500)) return playBreaking(breakingQ.splice(f, 1)[0]); } // (a touchdown's lead change: right away)
    setAsideTds();
    if ((storyQ.length || breakingQ.length) && Date.now() - lastBreakingAt > 15000) { const c = nextCut(); if (c && isTd(c.x)) { const more = waitingTds(), to = leagueOf(c.x), late = to === cur || lock === 'auto' ? owedFor(to) : []; if (more.length || late.length) return playTds([c.x, ...more], late); } if (c) return c.story ? playStory(c.x) : playBreaking(c.x); }
    if (Date.now() - lastBreakingAt > 15000) { const late = owedFor(cur); if (late.length) return playTds([], late); }
    if (bowlTd()) return;
    { const i = bowlQ.findIndex((x) => x.L === cur); if (i >= 0) { const x = bowlQ.splice(i, 1)[0], m = Date.now() - x.at < 40 * 60000 && findGame(x.L, x.id); if (m && m.done) return bowlTrophy(x.L, m); } }
    if (alertQ.length) { if (alertQ.length > 6) alertQ.splice(0, alertQ.length - 6); return playAlert(alertQ.shift()); }
  }

  // ------------------------------------------------------------------ ticker
  let tickX = 0, tickLook = 0, lastFrame = 0;
  // bowl season's ticker: the nights on now or just over, each league's race, who can still win, who's still alive
  function bowlTicker() {
    const out = [], tm = (L, x, w) => { const t = Object.assign({}, T(L, x.tid), { color: teamColorIn(L, x.tid, true) }); return `<span class="tm${w ? ' w' : ''}" style="--c:${esc(t.color)}"><i></i>${esc(t.name)} ${fmt(x.pts)}</span>`; };
    for (const L of leagues) { const lg = esc(shortName(L).toUpperCase());
      for (const b of DeskBowl.now(L)) if (b.live || (b.fin && Date.now() - b.end < 20 * 3600000) || (DeskBowl.test && b.started)) out.push(`<span class="tk"><span class="lg">${lg} · ${esc(b.g.away.abbr)} AT ${esc(b.g.home.abbr)}</span>${tm(L, b.a, b.a.pts >= b.b.pts)} · ${tm(L, b.b, b.b.pts > b.a.pts)}<span class="pct">${b.fin ? 'FINAL' : 'LIVE'}</span></span>`);
      const rows = DeskBowl.board(L).slice(0, 3);
      if (rows.length && rows[0].pts > 0) out.push(`<span class="tk"><span class="lg">${lg} · BOWL POINTS</span>${rows.map((r, i) => `<span class="tm${i ? '' : ' w'}" style="--c:${esc(teamColorIn(L, r.tid, true))}"><i></i>${i + 1}. ${esc(T(L, r.tid).name)} ${fmt(r.pts)}</span>`).join(' · ')}</span>`);
      const al = DeskBowl.alive(L)[0]; if (al && al.n && !DeskBowl.done() && DeskBowl.games.some((g) => g.state === 'post')) out.push(`<span class="tk"><span class="lg">${lg} · ALIVE</span><span class="hl">${esc(T(L, al.tid).name)} have ${al.n} players left</span></span>`);
      const od = DeskBowl.odds(L); if (od && od[0].pct < 100) out.push(`<span class="tk"><span class="lg">${lg} · CAN STILL WIN</span>${od.filter((r) => r.pct >= 0.5).slice(0, 3).map((r) => `<span class="tm" style="--c:${esc(teamColorIn(L, r.tid, true))}"><i></i>${esc(T(L, r.tid).name)} ${pctText(r.pct)}</span>`).join(' · ')}</span>`);
      for (const n of DeskBowl.news(L, bowlNamer(L)).slice(0, 2)) out.push(`<span class="tk"><span class="lg">${lg}</span><span class="hl" style="--c:${esc(teamColorIn(L, n.tid, true))}">${esc(n.head)}</span></span>`); }
    return out;
  }
  // A headline runs only while it's news. "In the red zone" is true only as long as that team is there.
  const HEAD_FOR = [[/^live_(redzone|door)$/, 8], [/^live_/, 20], [/lead_change|big_swing|comeback|upset|nail_biter|lock/, 45]]; // (minutes; anything else three hours)
  function headLive(h, drives) {
    const age = (Date.now() - (h.t || 0)) / 60000, w = HEAD_FOR.find(([re]) => re.test(h.kind || '')); if (age > (w ? w[1] : 180)) return false;
    return !/^live_(redzone|door)$/.test(h.kind || '') || drives.some((d) => d.off.abbr === h.team && (h.kind === 'live_redzone' || d.toGo == null || d.toGo <= 10));
  }
  function tickerItems() {
    if (bowlOn() && DeskBowl.ready) { const bo = bowlTicker(); if (bo.length) return bo.map((h, n) => ({ k: 'bowl' + n, h })); }
    const out = [], put = (k, h) => out.push({ k, h }), rz = new Set(); // (fantasy teams with a player in the red zone right now)
    const drives = Date.now() - D.nfl.at < 150000 ? liveDrives().filter((d) => d.red) : []; // (scores that have stopped updating say nothing about right now)
    for (const d of drives) for (const x of d.offP) rz.add(x.L.id + '|' + x.teamId);
    for (const L of leagues) {
      if (lock === 'auto' && sidelined(L)) { const br = bracketOf(L), f = br && br.final; if (br && br.champion) { const dk0 = (id) => Object.assign({}, D.team(L, id), { color: teamColorIn(L, id, true) }), t = dk0(br.champion), ru = f ? (f.winner === f.a ? f.b : f.a) : null;
        put('champ' + L.id, `<span class="tk"><span class="lg">${esc(shortName(L).toUpperCase())}</span><span class="tk-ic">★</span><span class="tm w" style="--c:${esc(t.color)}"><i></i>${esc(t.name)}</span><span class="hl">are your ${esc(String(L.year))} champions${ru != null && f ? ` · beat ${esc(D.team(L, ru).name)} ${fmt(f.winner === f.a ? f.sa : f.sb)} to ${fmt(f.winner === f.a ? f.sb : f.sa)}` : ''}</span></span>`); }
        continue; }
      for (const m of poFirst(L, L.matchups)) {
        const dk = (id) => Object.assign({}, D.team(L, id), { color: teamColorIn(L, id, true) }); // the ticker bar is always dark
        const h = dk(m.home), a = dk(m.away), lead = m.wp >= 50 ? h : a;
        // Each team in its own color (the leader bold), the odds in the leader's color.
        const rzTag = (id) => (rz.has(L.id + '|' + id) ? '<b class="tk-rz">RZ</b>' : '');
        const side = (t, s, up, right) => `<span class="tm${up ? ' w' : ''}" style="--c:${esc(t.color)}">${right ? '' : '<i></i>'}${right ? rzTag(t.id) + fmtIn(m, s) + ' ' + esc(t.name) : esc(t.name) + ' ' + fmtIn(m, s) + rzTag(t.id)}${right ? '<i></i>' : ''}</span>`;
        // (which way it's moving: the leader's win % now vs 15 minutes ago)
        const p15 = !m.done && m.series.length > 2 ? atT(m, Date.now() - 15 * 60000) : null, mv = p15 ? Math.round((m.wp >= 50 ? m.wp - p15.wp : p15.wp - m.wp)) : 0;
        const arrow = Math.abs(mv) >= 5 ? `<span class="tk-mv ${mv > 0 ? 'up' : 'dn'}">${mv > 0 ? '▲' : '▼'}${Math.abs(mv)}</span>` : '';
        put('m' + L.id + '|' + m.id, `<span class="tk${isConsolation(L, m) ? ' cons' : ''}"><span class="lg">${esc(shortName(L).toUpperCase())}${isConsolation(L, m) ? (consName(L, m) === 'Consolation' ? ' · CONS' : ' · 3RD PLACE') : ''}</span>${side(h, m.hs, m.hs >= m.as)}–${side(a, m.as, m.as > m.hs, true)}${m.done ? '<span class="pct">FINAL</span>' : `${halfway(L, m) ? '<span class="pct">HALFWAY</span>' : ''}<span class="pct" style="color:${esc(lead.color)}">${esc(lead.name)} ${pctText(Math.max(m.wp, 100 - m.wp))}</span>${arrow}`}</span>`);
      }
    }
    // the latest headlines, each with what kind of play it was and, while it's fresh, how long ago
    const ICON = (k) => (/_td$|dst_score/.test(k || '') ? '◆' : /interception|fumble|live_empty|live_overturned/.test(k || '') ? '✕' : /injury/.test(k || '') ? '✚' : /lead_change|big_swing|comeback|upset/.test(k || '') ? '⇄' : /^final/.test(k || '') ? '■' : /live_redzone|live_door/.test(k || '') ? '<b class="tk-red">●</b>' : /live_fg/.test(k || '') ? '◇' : /big_day|boom|big_play|milestone/.test(k || '') ? '▲' : ''); // (shapes, not emoji)
    const ago = (t) => { const mn = Math.round((Date.now() - t) / 60000); return !t || mn > 15 ? '' : mn < 1 ? 'just now' : mn + 'm ago'; };
    for (const h of tickerHeads.filter((x) => headLive(x, drives)).slice(0, 6)) put('h' + (h.key || '') + h.text, `<span class="tk">${h.lg ? `<span class="lg">${esc(h.lg)}</span>` : ''}${ICON(h.kind) ? `<span class="tk-ic">${ICON(h.kind)}</span>` : ''}<span class="hl"${h.color ? ` style="--c:${esc(h.color)}"` : ''}>${esc(h.text)}</span>${ago(h.t) ? `<span class="tk-ago">${ago(h.t)}</span>` : ''}</span>`);
    // the weather at our stadiums, each town once
    if (window.DeskWeather && leagues.length) { const seen = new Set(), bits = []; for (const L of leagues) if (!sidelined(L)) for (const q of wxTowns(L)) if (q.w && q.w.temp != null && !seen.has(q.k)) { seen.add(q.k); bits.push(`<span class="tk-wx">${wxIcon(q.w, darkAt(L, q.id))}${esc(townOf(q.w))} ${esc(q.w.words)}</span>`); } if (bits.length) put('home-wx', `<span class="tk"><span class="lg">STADIUM WEATHER</span>${bits.join(' · ')}</span>`); }
    // the weather where our players are playing
    for (const x of liveWx.slice(0, 1)) { const w = x.g.weather, ic = wxIcon(nflSky(x.g), !!nflSky(x.g).dark);
      put('wx' + x.g.id, `<span class="tk"><span class="lg nfl">NFL</span><span class="tk-wx">${ic}</span><span class="hl">${esc(x.kind === 'snow' ? 'Snow' : x.kind === 'rain' ? 'Rain' : 'Bitter cold')} in ${esc(w.city || x.g.home.name)}${w.temp != null ? ` · ${w.temp}°` : ''} · ${esc(x.g.away.abbr)} at ${esc(x.g.home.abbr)}</span></span>`); }
    // NFL: games in progress, then today's finals (last 12 hours)
    const nflG = D.nfl.games.filter((x) => x.state === 'in' || (x.state === 'post' && Date.now() - x.date < 12 * 3600000)).sort((a, b) => (a.state === 'in' ? 0 : 1) - (b.state === 'in' ? 0 : 1));
    for (const g of nflG) { const w = g.state === 'post' ? (g.home.score > g.away.score ? 'h' : g.away.score > g.home.score ? 'a' : '') : ''; put('g' + g.id, `<span class="tk"><span class="lg nfl">NFL</span>${g.away.logo ? `<img class="nfl-ic" src="${esc(g.away.logo)}" alt="">` : ''}<span class="${w === 'a' ? 'nflw' : ''}">${esc(g.away.abbr)} ${g.away.score}</span> – <span class="${w === 'h' ? 'nflw' : ''}">${g.home.score} ${esc(g.home.abbr)}</span>${g.home.logo ? `<img class="nfl-ic" src="${esc(g.home.logo)}" alt="">` : ''} <span class="pct">${esc(g.state === 'post' ? 'FINAL' : g.detail)}</span>${g.situation && g.situation.dd && Date.now() - D.nfl.at < 150000 ? ` <span class="pct${g.situation.red ? ' rz' : ''}">${g.situation.poss ? '● ' + esc((g.situation.poss === 'home' ? g.home : g.away).abbr) + ' · ' : ''}${esc(g.situation.dd)}${g.situation.red ? ' · RED ZONE' : ''}</span>` : ''}</span>`); }
    return out.length ? out : [{ k: 'none', h: '<span class="tk">Stand by for scores</span>' }];
  }
  // The ticker is a conveyor: each item is written as it comes on at the right, so nothing on it is older than its trip
  // across the screen, and it's thrown away once it's off at the left.
  let tickAt = -1, tickKey = null, tickEnd = 0;
  function tickerFeed() {
    const items = tickerItems(), i = tickKey == null ? -1 : items.findIndex((x) => x.k === tickKey); // (carry on after the last one; if it's gone, from where it was)
    tickAt = i >= 0 ? (i + 1) % items.length : tickKey == null ? 0 : Math.max(0, tickAt) % items.length;
    const it = items[tickAt], run = $('tickerRun'); tickKey = it.k; run.insertAdjacentHTML('beforeend', it.h); const el = run.lastElementChild; tickEnd = el.offsetLeft + el.offsetWidth;
  }
  function rebuildTicker() { $('tickerRun').innerHTML = ''; tickKey = null; tickAt = -1; tickEnd = 0; tickX = 0; fillTicker(); }
  function fillTicker() { const w = $('tickerTrack').clientWidth + 60; for (let n = 0; n < 40 && tickEnd + tickX < w; n++) tickerFeed(); }
  function tickerFrame(ts) {
    const dt = lastFrame ? Math.min(0.1, (ts - lastFrame) / 1000) : 0; lastFrame = ts;
    tickX -= dt * 120; const run = $('tickerRun');
    if (ts - tickLook > 400) { tickLook = ts; // (the layout is read a couple of times a second, not every frame)
      while (run.children.length > 1 && run.children[1].offsetLeft + tickX < -20) { const w = run.children[1].offsetLeft; run.firstElementChild.remove(); tickX += w; }
      const el = run.lastElementChild; tickEnd = el ? el.offsetLeft + el.offsetWidth : 0; fillTicker(); }
    run.style.transform = `translateX(${tickX}px)`;
    requestAnimationFrame(tickerFrame);
  }

  // ------------------------------------------------------------------ demo
  const DEMO_KINDS = ['lead_change', 'player_rush_td', 'record_watch', 'upset_watch', 'player_rec_td', 'big_swing', 'player_dud', 'nail_biter', 'final_upset', 'player_big_day', 'final_close', 'player_interception', 'player_bench_boom'];
  let demoI = 0;
  function demoEvent() {
    if (demoI % 5 === 4) { demoI++; return storyDemo(); } // every so often, a multi-team story
    const L = leagues.filter((x) => x.matchups.length)[demoI % Math.max(1, leagues.filter((x) => x.matchups.length).length)] || cur;
    const kind = DEMO_KINDS[demoI++ % DEMO_KINDS.length];
    const m = L.matchups[Math.floor(Math.random() * L.matchups.length)];
    if (!m) return;
    const tm = T(L, m.home), op = T(L, m.away);
    const names = [['Josh Allen', 3918298, 'BUF'], ['Bijan Robinson', 4430807, 'ATL'], ['Ja\u2019Marr Chase', 4362628, 'CIN'], ['CeeDee Lamb', 4241389, 'DAL'], ['Saquon Barkley', 3929630, 'PHI'], ['Travis Kelce', 15847, 'KC'], ['Amon-Ra St. Brown', 4374302, 'DET'], ['Puka Nacua', 4426515, 'LAR']];
    const pl = names[demoI % names.length];
    D.__emit({ league: L, kind, priority: /^player_(dud|interception|bench)/.test(kind) ? 1 : 2, matchup: m, team: tm, opp: op, up: tm, down: op, pct: 68, wp: 68, score: fmt(m.hs), oppScore: fmt(m.as), margin: Math.abs(m.hs - m.as).toFixed(1),
      record: kind === 'record_watch' ? { key: 'high', label: 'Highest score', text: '187.4', who: 'The Oscar Dynasty', when: 'Wk 9, 2025' } : undefined, value: 191.2,
      prePct: 27, swing: 24, gap: '2.4', player: pl[0], pid: pl[1], pos: 'RB', pro: pl[2], pts: '24.6', delta: '6.0', detail: { proj: 16.5, yards: 112, mark: 100 }, ts: Date.now() });
  }

  // A made-up multi-team story (Demo button / DeskShow.story) for testing the story desk.
  function storyDemo(type) {
    const Ls = leagues.filter((x) => x.matchups.length);
    if (!Ls.length) return;
    const A = Ls.includes(cur) ? cur : Ls[0], B = Ls.find((x) => x !== A);
    const m1 = A.matchups[0], m2 = A.matchups[1] || A.matchups[0], m3 = B && B.matchups[0];
    const base = (L, id, m, extra) => Object.assign({ league: L, team: T(L, id), opp: T(L, m.home === id ? m.away : m.home), matchup: m, pid: 3918298, player: 'Josh Allen', pos: 'QB', pro: 'BUF', pts: '24.6', delta: '6.0', detail: {}, ts: Date.now(), wp: 60 }, extra);
    type = type || ['score', 'pass', 'news', 'injury'][demoI % 4];
    const evs = [];
    if (type === 'pass') { // QB and receiver on opposite sides of one game, plus the receiver in the other league
      evs.push(base(A, m1.home, m1, { kind: 'player_pass_td', priority: 2, delta: '4.0' }));
      evs.push(base(A, m1.away, m1, { kind: 'player_rec_td', priority: 2, pid: 4379399, player: 'James Cook', pos: 'RB' }));
      if (m3) evs.push(base(B, m3.home, m3, { kind: 'player_rec_td', priority: 2, pid: 4379399, player: 'James Cook', pos: 'RB' }));
    } else if (type === 'news' || type === 'injury') {
      const hits = [{ L: A, teamId: m1.home, starter: true }, { L: A, teamId: m2.away, starter: false }].concat(m3 ? [{ L: B, teamId: m3.away, starter: true }] : [])
        .map((h) => Object.assign(h, { p: { n: 'Josh Allen', id: 3918298, pos: 'QB', tm: 'BUF' } }));
      if (type === 'news') evs.push({ league: A, kind: 'news', priority: 1, newsItem: { id: 'demo' + Date.now(), head: 'Bills say Josh Allen will start Sunday despite ankle soreness', desc: '', hits, pid: 3918298, pro: 'BUF' }, ts: Date.now() });
      else for (const h of hits) evs.push(base(h.L, h.teamId, h.L.matchups.find((x) => x.home === h.teamId || x.away === h.teamId), { kind: 'player_injury', priority: 2, detail: { status: 'QUESTIONABLE', proj: 21.4 } }));
    } else if (type === 'fumble' || type === 'interception' || type === 'dud') { // a bad play for a player on several rosters
      const k = 'player_' + type; evs.push(base(A, m1.home, m1, { kind: k, priority: 1, player: 'DJ Moore', pid: 3915416, pos: 'WR', pro: 'CHI' })); evs.push(base(A, m2.away, m2, { kind: k, priority: 1, player: 'DJ Moore', pid: 3915416, pos: 'WR', pro: 'CHI' }));
      if (m3) evs.push(base(B, m3.home, m3, { kind: k, priority: 1, player: 'DJ Moore', pid: 3915416, pos: 'WR', pro: 'CHI' }));
    } else {
      evs.push(base(A, m1.home, m1, { kind: 'player_rush_td', priority: 2 }));
      evs.push(base(A, m2.away, m2, { kind: 'player_rush_td', priority: 2 }));
      if (m3) evs.push(base(B, m3.home, m3, { kind: 'player_rush_td', priority: 2 }));
    }
    evs.forEach(onEvent);
  }

  // ------------------------------------------------------------------ boot
  let recordsReady = false;
  function checkRecords(quiet) {
    if (!window.DeskRecords) return;
    for (const L of leagues) for (const r of DeskRecords.check(L)) {
      onEvent({ league: L, kind: r.kind, priority: r.priority, matchup: r.matchup, team: D.team(L, r.teamId), opp: D.team(L, r.oppId), record: r.record, value: r.value, ts: Date.now(), old: !!quiet });
    }
  }
  let playoffsReady = false;
  function checkPlayoffs(quiet) {
    if (!window.DeskPlayoffs) return;
    for (const L of leagues) for (const e of DeskPlayoffs.check(L, quiet)) {
      if (e.kind === 'champion') { try { localStorage.setItem(`deskCrowned:${L.id}:${L.year}`, String(e.teamId)); } catch (x) { /* private mode */ } champFinale(L, e.teamId); onEvent({ league: L, kind: 'champion', priority: 0, team: D.team(L, e.teamId), opp: D.team(L, e.oppId), score: fmt(e.sa), oppScore: fmt(e.sb), ts: Date.now() }); }
      else onEvent({ league: L, kind: 'advance', priority: 3, team: D.team(L, e.teamId), opp: D.team(L, e.oppId), score: fmt(e.sa), oppScore: fmt(e.sb), round: e.round, next: e.next, ts: Date.now(), old: !!quiet });
    }
    playoffsReady = true;
  }
  // Reactive music: the soundtrack's energy follows the show -- calm with nothing on, building with close
  // live games and a run of scoring plays, a little lift for the big live shows, softer for the wrap-up.
  // the set breathes with the same energy: its light sweep speeds up and brightens, and it dims after midnight
  function setMood(e) {
    if (setOn()) { DeskSet.energy(e); const m = cur && setAir && setAir.L === cur.id && setAir.m != null && findGame(cur, setAir.m); if (m) DeskSet.mood(crowdOf(cur, m)); }
    const r = document.documentElement, h = Number(DTF('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    r.style.setProperty('--energy', Math.max(0, Math.min(1, e + (M && M.energy != null ? (M.energy - e) : 0))).toFixed(2));
    if (h >= 0 && h < 6) r.dataset.late = '1'; else delete r.dataset.late;
  }
  // a big play: the set glows in the team's color for a moment, and the side panels flash
  function tintSet(color, flashPanels) {
    if (setOn()) { const m = cur && setAir && setAir.L === cur.id && setAir.m != null && findGame(cur, setAir.m), who = m && [m.home, m.away, ...((m.bowl && m.bowl.house) || []).map((q) => q.tid)].find((id) => T(cur, id).color === color), s = who != null ? seatOf(cur, m, who) : null; if (s != null) DeskSet.hype(color, s, false); else DeskSet.react(-1, 0.25); }
    const t = $('tintFx'); if (!t || reduceMotion()) return;
    t.style.setProperty('--tc', color || '#e11d2e'); t.classList.remove('go'); void t.offsetWidth; t.classList.add('go');
    if (flashPanels) for (const id of ['rundown', 'otherStudio', 'stage']) { const el = $(id); if (!el) continue; el.style.setProperty('--fc', color || '#e11d2e'); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  }
  // a holiday's own songs, in its own week (and Auld Lang Syne around New Year's; Christmas's now and then from Thanksgiving on)
  function holidayMusic() { if (!M.setHoliday) return; const [mo, d] = DTF('en-US', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric' }).format(new Date()).split('/').map(Number), p = window.DeskFx && DeskFx.party ? DeskFx.party() : null; if (p && /^(winter|coldsnap)$/.test(p.kind)) return M.setHoliday('christmas', true); /* (from the week after Thanksgiving) */ M.setHoliday(mo === 12 && d >= 30 || mo === 1 && d <= 2 ? 'newyear' : p && p.big ? p.kind : null); }
  // The longer moments that keep the music's livelier layer in: the last quarter of an hour before a kickoff, a matchup going down to the
  // wire, and a few screens (the week's winners, who can still come back, Sunday morning's late news)
  function musicKeeps() {
    const now = Date.now(), s = nextSlate(), playing = D.nfl.games.some((g) => g.state === 'in'), key = currentSeg && currentSeg.key; if (bowlOn()) return cur.matchups.some((m) => m.bowl && m.bowl.live);
    if (!playing && s && s.at > now && s.at - now < 15 * 60000) return true;
    const starters = (m) => [m.home, m.away].flatMap((id) => (cur.lineups.get(id) || []).filter((p) => !p.bench));
    if (cur.matchups.some((m) => { if (!onAir(cur, m) || !(m.wp > 20 && m.wp < 80)) return false; const ps = starters(m); return !ps.some((p) => p.g === 'pre') && ps.reduce((t, p) => t + D.pointsLeft(p), 0) < 10; })) return true;
    if (mode === 'awards') return ['mvps', 'champion', 'recap'].includes(key);
    const p = etParts(now), h = Number(p.hour) % 24 + Number(p.minute) / 60; if (mode === 'between' && p.weekday === 'Monday') return ['need', 'scenarios', 'outcomes'].includes(key);
    return p.weekday === 'Sunday' && h >= 11.5 && h < 13 && !playing && key === 'news';
  }
  // What's playing: its name comes out beside the name plate for a few seconds when a new piece starts (not again for a while if the
  // show's just going back and forth between the leagues, and not while something has the whole picture)
  const npSeen = new Map(); let npOn = '', npT = 0;
  function npCheck() {
    const el = $('np'), np = M && M.playing && M.nowPlaying(), t = np ? np.title : ''; if (!el) return;
    if (npOn && t !== npOn) { npOn = ''; clearTimeout(npT); el.classList.remove('on'); return; }
    if (!t || npOn || busy || filming || /(^| )(hero|house|bigf|back|away)( |$)/.test(document.body.className) /* (a big screen has its own line up there) */ || Date.now() - (npSeen.get(t) || 0) < 25 * 60000) return;
    npSeen.set(t, Date.now()); el.querySelector('b').textContent = t; el.style.setProperty('--np', (120 / np.tempo).toFixed(2) + 's');
    const a = $('brandShow').getBoundingClientRect(), z = Math.min(...['kickCd', 'live', 'clock'].map((id) => $(id).getBoundingClientRect()).filter((r) => r.width).map((r) => r.left)), k = a.height / Math.max(1, $('brandShow').offsetHeight); if (z - a.right < (el.firstChild.scrollWidth + 30) * k) return; // (no room beside a long name)
    npOn = t; el.classList.add('on'); npT = setTimeout(() => { el.classList.remove('on'); setTimeout(() => { if (npOn === t) npOn = ''; }, 800); }, 9000);
  }
  // which league's music, day or night, or the championship's (once the title's been celebrated the ambient set goes back to its everyday pieces)
  function musicStyle() { if (!M || !cur) return; const ph = phaseOf(cur); M.setStyle(cur.studio, night() ? 'night' : 'day', (ph === 'championship' || ph === 'champion') && !(M.ambient && ph === 'champion' && !titleGlow())); }
  function musicScene() { if (!M || !M.ambient || !cur) return; M.setScene(bowlOn() ? (cur.matchups.some((m) => m.bowl && m.bowl.live) ? 'bowl live' : 'bowl') : mode); let k = false; try { k = musicKeeps(); } catch (e) { console.warn('music', e); } M.keepLift(k); }
  function musicMood() {
    musicScene();
    if (!M || !M.setEnergy || !cur) { setMood(0.4); return; }
    const L = cur, now = Date.now(), live = L.matchups.filter((m) => inPlay(L, m));
    const close = live.filter((m) => m.wp > 25 && m.wp < 75).length;
    const plays = (L.events || []).filter((e) => now - Date.parse(e.ts) < 15 * 60000 && /_td$|^dst_score$|^big_play$/.test(e.kind)).length;
    let e = live.length ? 0.42 + Math.min(0.22, close * 0.06) + Math.min(0.2, plays * 0.04) : 0.3;
    if (['prime', 'whip', 'showdown'].includes(mode)) e += 0.08; else if (['awards', 'studio'].includes(mode)) e -= 0.08;
    M.setEnergy(e); setMood(e);
  }
  let bowlTk = false;
  // (bowl season: the games and their box scores, as the desk opens and at every refresh)
  // (a league's teams in the order they finished: the champion, the runner-up, then the standings)
  // (where every team finished: the final's two, then who went out latest in the playoffs, then the standings)
  if (window.DeskBowl) DeskBowl.finish = (L) => { const l = DeskBowl.seeds(L), br = bracketOf(L), out = new Map(); if (br && br.champion) br.rounds.slice(0, -1).forEach((r, i) => r.games.forEach((g) => { if (!g.bye && g.winner != null) out.set(String(String(g.winner) === String(g.a) ? g.b : g.a), i + 1); })); return l.slice(0, br && br.champion ? 2 : 0).concat(l.slice(br && br.champion ? 2 : 0).map((id, i) => [id, out.get(id) || 0, i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((x) => x[0])); };
  if (window.DeskBowl) DeskBowl.seeds = (L) => { const br = bracketOf(L), c = br && br.champion, f = br && br.final, top = c ? [c, String(f.a) === String(c) ? f.b : f.a] : []; return [...new Set(top.concat((L.standings || []).slice().sort((a, b) => (a.rank || 99) - (b.rank || 99)).map((x) => x.id)).map(String))]; };
  // (what each player usually scores: his average over the season's weeks he played, from the saved lineups, in that league's scoring)
  const bowlAvg = new Map(); if (window.DeskBowl) DeskBowl.avgs = (L) => { const lu = bowlLu.get(L.id); if (!lu || !lu.length) return null; const was = bowlAvg.get(L.id); if (was && was.n === lu.length) return was.m; const sum = new Map(), seen = new Set(); for (const r of lu) for (const p of r.players || []) { const k = r.week + '|' + p.id; if (p.g !== 'post' || seen.has(k) || !(Number(p.pts) || Number(p.proj) > 0)) continue; seen.add(k); const o = sum.get(String(p.id)) || [0, 0]; o[0] += Number(p.pts) || 0; o[1]++; sum.set(String(p.id), o); } const m = new Map([...sum].map(([id, [t, n]]) => [id, t / n])); bowlAvg.set(L.id, { n: lu.length, m }); return m; };
  // what the stadiums are dressed for: bowl season's own decor while it's on, the time of year otherwise
  // The week the place is dressed for: the one being played, or the next as soon as every game in every league is final
  function dressWeek() {
    if (!window.DeskFx || !DeskFx.week) return; const on = leagues.filter((L) => L.year && L.week && L.matchups.length); if (!on.length) return; const y = Math.max(...on.map((L) => L.year)), l = on.filter((L) => L.year === y), w = Math.max(...l.map((L) => L.week));
    const done = l.filter((L) => L.week === w).every((L) => L.matchups.every((m) => m.done || halfway(L, m))) && !D.nfl.games.some((g) => g.state === 'in'); DeskFx.week(y, w + (done ? 1 : 0));
  }
  const partyNow = () => (bowlOn() ? { kind: 'bowl', level: { 2: 2, 3: 3, 5: 4 }[DeskBowl.games.length ? Math.max(...DeskBowl.games.map((g) => g.week)) : 1] || 1 } : DeskFx.party());
  // (the season's lineups first: who hosts what, and the points for byes, come from them. Nothing is scored without them; a failed read is tried again with the next refresh)
  const bowlLu = new Map(), bowlAvgs = () => Promise.all(leagues.map(async (L) => { if (bowlLu.has(L.id)) return; const r = await D.sb.from('lineups').select('team_id, week, players').eq('league_id', L.id).eq('year', L.year); if (r.error || !(r.data || []).length) throw new Error('season lineups'); bowlLu.set(L.id, r.data); }));
  const bowlLoad = () => { if (bowlOn() || (window.DeskBowl && leagues.length && leagues.every((L) => seasonOver(L)))) bowlAvgs().then(() => DeskBowl.refresh(DeskBowl.yearFor(leagues[0]))).then(() => { if (!bowlTk && bowlOn()) { bowlTk = true; rebuildTicker(); renderSide(); replanRest(); } if (bowlOn() && window.DeskSet && DeskSet.festive && !recapPlayer) DeskSet.festive(partyNow()); bowlCheck(); }).catch(() => {}); }; // (the ticker, the rundown and what's coming up switch over as soon as the bowls load)
  async function refreshAll() {
    let ok = true;
    await Promise.all([D.refreshNfl(), ...leagues.map((L) => D.refreshLeague(L).catch((e) => { ok = false; console.warn('refresh failed', L.slug, e); }))]);
    try { await liveTick(); } catch (e) { console.warn('live layer', e); }
    if (window.DeskFx) DeskFx.refreshResult(ok); dressWeek();
    D.refreshNews().catch(() => {});
    bowlLoad();
    for (const LL of leagues) for (const ps of LL.lineups.values()) for (const p of ps) { const k = LL.id + ':' + p.id, v = Number(p.pts) || 0, was = ptsSeen.get(k); if (was != null && Math.abs(v - was) >= 0.05) ptsDelta.set(k, { d: v - was, t: Date.now() }); ptsSeen.set(k, v); }
    checkMode(true);
    if (recordsReady) checkRecords(false);
    if (playoffsReady) checkPlayoffs(false);
    renderTop(); renderSide(); fitSoon();
    refreshSegment(); musicMood(); storyCheck(); fieldCheck();
  }

  // Refresh the segment on screen with new numbers, keeping exactly what it's
  // showing: the same game for game segments (re-running the segment would
  // pick the next game in its rotation and flip to another chart), and
  // leaving segments that pick something at random alone.
  // The segment on screen, rebuilt with fresh numbers but the SAME subject (team, player, game).
  function rebuildSegment(c) {
    let s = null;
    if (c.key === 'bowlroot') bowlRootN = Math.max(0, bowlRootN - 1); // (the same game)
    if (/^bowl/.test(c.key)) return SEGMENTS[c.key](cur);
    if (c.key === 'house') { const m = findGame(cur, c.matchup.id); return m ? SEGMENTS.house(cur, m, c.on || '') : null; }
    if (c.key === 'payoff') return null; // (it plays once, as it happened)
    if (c.key === 'bigfield') { const m = cur.matchups.find((x) => x.id === c.matchup.id); return m ? SEGMENTS.bigfield(cur, m) : null; }
    if (c.story) { const st = storyRank(cur).find((x) => x.m.id === c.story.m.id); if (st && st.state === 'done' && c.story.headline) Object.assign(st, { headline: c.story.headline, sub: c.story.sub }); /* (told one way while it's up) */ return !st ? null : c.back ? storyCard(cur, st, c.key, c.back) : SEGMENTS[c.key](cur, st); }
    if (c.matchup) {
      const m = cur.matchups.find((x) => x.id === c.matchup.id && x.home === c.matchup.home);
      if (!m) return null;
      if (c.key === 'champLive') s = SEGMENTS.champLive(cur);
      else if (c.key === 'swing') s = SEGMENTS.swing(cur, m); // same game, fresh numbers (it used to turn into a plain spotlight)
      else { s = SEGMENTS.spotlight(cur, m); if (s) s.key = c.key; }
    } else s = c.key === 'outcomes' || c.key === 'leverage' ? SEGMENTS[c.key](cur, c.pinIds, c.pinPids) : c.key === 'need' ? SEGMENTS.need(cur, c.needIds) : c.key === 'gamecast' ? SEGMENTS.gamecast(cur, c.gameId) : c.key === 'focus' ? SEGMENTS.focus(cur, c.teamId) : c.key === 'pstar' ? SEGMENTS.pstar(cur, c.pid) : c.key === 'laststand' ? SEGMENTS.laststand(cur, c.pinIds) : SEGMENTS[c.key](cur);
    return s;
  }
  // Segments that don't change while they're up (season stats, history, facts, pregame breakdowns): never
  // rebuilt mid-segment -- some pick their content at random, and one is tied to a matchup, so a rebuild
  // would swap what's on screen halfway through.
  const REPLAYS = new Set(['story', 'lapse', 'curvelapse', 'race']); // (animated from the start every time they're shown)
  const NO_REFRESH = new Set(['nextup', 'weather', 'snowfall', 'forecast', 'twclock', 'twset', 'twroad', 'twmet', 'twkeys', 'seasonfilm', 'awardsnight', 'garbage', 'chase', 'tendencies', 'flashback', 'arcs', 'pickups', 'whatif', 'cbmath', 'watching', 'halftime', 'pastodds', 'since', 'movers', 'momentum', 'drift', 'story', 'lapse', 'curvelapse', 'oddsday', 'race', 'recap', 'records', 'power', 'swap', 'form', 'mvps', 'positions', 'history', 'hall', 'dyk', 'breakdown', 'stakes', 'leaders', 'drama', 'comebacks', 'timing', 'lineupiq', 'projections', 'moves', 'reportcards', 'transactions', 'news']);
  function refreshSegment() {
    const c = currentSeg;
    if (!c || busy || c.leagueId !== cur.id || NO_REFRESH.has(c.key) || !SEGMENTS[c.key]) return;
    const s = rebuildSegment(c);
    if (!s) return;
    if (!c.story || c.hold) s.title = c.title; s.line = c.line; s.dur = c.dur; s.cutin = c.cutin; s.hold = c.hold;
    showSegment(s, false);
  }

  // The most recent week where every game is final -> the recap show's week.
  async function findRecapWeek(L) {
    const done = new Map();
    for (const r of L.summary) { const k = r.week; if (!done.has(k)) done.set(k, true); if (!r.all_starters_done) done.set(k, false); }
    const weeks = [...done.entries()].filter(([, ok]) => ok).map(([w]) => w).sort((a, b) => b - a);
    if (weeks.length && weeks[0] >= L.week - 1) L.recapWeek = { year: L.year, week: weeks[0] }; // (not two weeks back: a league in the second week of a two-week round has no newer one)
  }

  async function boot() {
    if (window.DeskSet && DeskSet.preload && params.get('set') !== 'off' && !PHONE && !document.documentElement.dataset.lite) DeskSet.preload(); // (the stadiums' own files come down while the scores do)
    fit(); addEventListener('resize', fit);
    let hideUi = 0;
    const showUi = (ms) => { document.body.classList.add('ui'); clearTimeout(hideUi); hideUi = setTimeout(() => document.body.classList.remove('ui'), ms); };
    usMap(); // (the crew flight's map, loaded ahead)
    addEventListener('mousemove', () => showUi(2500));
    // the controls box: put away for good with Hide (remembered on this device); H or a double-click brings it back.
    // A click on any of its buttons lets go of focus, so the box fades on its own afterwards.
    const setNoCtl = (on) => { document.body.classList.toggle('noctl', on); try { localStorage.setItem('deskHideControls', on ? '1' : ''); } catch (e) { /* private mode */ } if (!on) showUi(4000); };
    try { if (localStorage.getItem('deskHideControls') === '1') document.body.classList.add('noctl'); } catch (e) { /* private mode */ }
    $('btnHideUi').addEventListener('click', () => setNoCtl(true));
    addEventListener('keydown', (e) => { if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey && !/input|select|textarea/i.test((e.target && e.target.tagName) || '')) setNoCtl(!document.body.classList.contains('noctl')); });
    addEventListener('dblclick', () => { if (document.body.classList.contains('noctl')) setNoCtl(false); });
    { let lastTap = 0; addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; const t = Date.now(); if (t - lastTap < 350 && document.body.classList.contains('noctl')) setNoCtl(false); lastTap = t; }, { passive: true }); } // (a double-tap, on phones and tablets)
    $('controls').addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button'); if (b && e.detail > 0) b.blur(); });
    addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') showUi(5000); }, { passive: true }); // (phones and tablets: a tap shows them)
    D.on(onEvent);
    D.__emit = onEvent;
    // (for testing: each league's plan for the current show, and which segments it can't show right now)
    window.__deskNow = () => ({ league: cur && cur.name, idx: segIdx, plan: segPlan });
    window.__deskPlans = () => leagues.map((L) => ({ league: L.name, mode, plan: planFor(L), empty: Object.keys(SEGMENTS).filter((k) => { try { return k !== 'recap' && !SEGMENTS[k](L); } catch (e) { return true; } }) }));
    window.__deskDebug = { owed: () => missedTds.map((t) => [t.L.name, T(t.L, t.teamId).name]), weights: () => leagues.map((L) => L.matchups.map((m) => [T(L, m.home).name, T(L, m.away).name, Math.round(gameWeight(L, m)), m.wp])), push: (l, tid, pid, name, pro, delta, ts) => { const L = leagues.find((x) => x.id === l || x.name === l), m = L.matchups.find((x) => x.home === tid || x.away === tid); onEvent({ league: L, kind: 'player_rush_td', team: { id: tid, ...T(L, tid) }, matchup: m, player: name, pid, pro, pos: 'RB', delta, pts: 14, priority: 2, ts: ts || Date.now() }); }, now: () => ({ cur: cur.name, seg: currentSeg && currentSeg.key, title: currentSeg && currentSeg.title, busy, air: setAir && setAir.m }), replay: (id) => playReplay(cur, cur.matchups.find((m) => m.id === id) || cur.matchups[0]), plan: () => segPlan.map((k) => { let sg = null; try { sg = SEGMENTS[k](cur); } catch (e) {} return [k, sg ? sg.dur : 0]; }), mode: () => mode, hold: () => { clearTimeout(segTimer); segTimer = setTimeout(nextSegment, 1e9); }, doors: () => { const m = cur.matchups[0]; return doors(cur, m ? [m.home, m.away] : null, () => { const sg = SEGMENTS.scoreboard(cur); if (sg) showSegment(sg, true); }); }, show: (k) => { const sg = SEGMENTS[k](cur); if (sg) showSegment(sg, true); return !!sg; }, refreshSegment, nextSegment, replan: () => { segPlan = planFor(cur); segIdx = 0; }, storyAge: () => { const x = storyAired.get(cur.id); if (x) x.at -= 200000; }, stories: () => storyRank(cur).map((x) => [x.score.toFixed(0), x.kind, x.headline, x.sub]), storyCheck, fieldCheck, setAir: () => setAir, flyCut, house: () => { sinceHouse = 9; houseAt = 0; }, signOff: () => signOff(true), signOffCards, coldOpen: () => coldOpen(true), liveShow, liveTick, pace: () => paceNow(), endgame: () => { const m = endgameOf(cur); return m && m.id; }, dayLog, seg: () => currentSeg, left: () => segDur - (Date.now() - segStarted), rxReset: () => { rxAt = 0; lastTdFx = 0; }, keys: () => Object.keys(SEGMENTS), line: () => (currentSeg && currentSeg.line) || '', cur: () => { const x = currentSeg; return x && x.matchup ? x.matchup.id : x && TITLE_SEGS.has(x.key) ? (cur.matchups.find((m) => isPlayoffM(cur, m)) || {}).id : null; }, state: () => ({ busy, segIdx, key: currentSeg && currentSeg.key, plan: segPlan.length, ran: Math.round((Date.now() - segStarted) / 1000), q: [breakingQ.length, storyQ.length, alertQ.length] }), kickoff: kickoffPreview };
    if (params.get('kickoff')) setTimeout(() => kickoffPreview(params.get('kickoff') === 'prime'), 6000); // for testing from the console
    window.DeskShow = { endBlock: () => { segIdx = segPlan.length; busy = false; cutBack = null; clearTimeout(segTimer); return nextSegment(); }, tdTargets: () => [cur, leagues.find((l) => l !== cur)].map((L) => ({ id: L.id, ms: L.matchups.slice().sort((a, b) => gameWeight(L, b) - gameWeight(L, a)) })), wx: (k) => { const g = SEGMENTS[k](cur); if (!g) return null; clearTimeout(segTimer); busy = false; cutTo(g, 1e8); return g.line; }, plan: () => planFor(cur), snow: snowCheck, ad: commercialBreak, tds: (n = 3) => { for (let i = 0; i < n; i++) { const m = cur.matchups[(i >> 1) % cur.matchups.length], id = i % 2 ? m.away : m.home, p = (cur.lineups.get(id) || []).filter((x) => !x.bench)[i % 4] || {}; breakingQ.push({ ts: Date.now(), ev: { league: cur, kind: 'player_rush_td', team: { id, ...T(cur, id) }, matchup: m, player: p.n, pid: p.id, pro: p.tm, pos: p.pos, delta: 6 + i, priority: 2 }, w: { head: 'x', body: 'x', line: 'x' } }); } lastBreakingAt = 0; pump(); }, house: () => { const s = SEGMENTS.house(cur); if (s) { busy = true; setTimeout(() => { busy = false; }, 14000); showSegment(s, true); setLayout(s); setScene(s, true); } return !!s; }, film: async (i = 0) => { const m = cur.matchups[i]; busy = true; try { return await film(cur, { home: m.home, away: m.away, m }, { k: 'Spotlight', end: '' }); } finally { busy = false; } }, intro: (i = 0) => { const pre = D.nfl.games.filter((g) => g.state === 'pre'), n = new Map(); for (const g of pre) n.set(g.date, (n.get(g.date) || []).concat(g)); const gs = [...n.values()].sort((a, b) => b.length - a.length)[0]; return gs ? introShow(cur, cur.matchups[i], { at: gs[0].date, games: gs, teams: new Set(gs.flatMap((g) => [proKey(g.home.abbr), proKey(g.away.abbr)])) }) : false; }, flip: (i = 0, up) => { const m = cur.matchups[i]; lastFlipFx = 0; return leadFlip(cur, m, up || m.home, 46); }, final: (i = 0, up) => finalStamp(cur, cur.matchups[i], up || cur.matchups[i].home), segment: (k) => { const seg = SEGMENTS[k] && SEGMENTS[k](cur); if (seg) showSegment(seg, true); return !!seg; }, demo: () => demoEvent(), story: (t) => storyDemo(t), flush: () => flushStories(), commercial: () => commercialBreak(), handoff: (fromAd) => handoff(leagues.find((L) => L !== cur && L.year), { fromAd }), bumper: (i) => logoBumper(cur, cur.matchups[i || 0]), logo3d: (mode, i) => { const m = cur.matchups[i || 0]; const el = $('logo3d'); el.classList.add('show'); return Logo3D.play(el, { mode, teams: [D.team(cur, m.home), D.team(cur, m.away)], ms: 6000 }).then((ok) => { el.classList.remove('show'); return ok; }); }, champIntro: () => { champIntroAt.clear(); return champIntro(cur); }, champFinale: (id) => champFinale(cur, id || (bracketOf(cur) || {}).champion), bracket: () => bracketOf(cur), restudio: () => applyStudio(cur), checkPlayoffs: (q) => checkPlayoffs(q), replay: (i) => playReplay(cur, cur.matchups[i || 0]), td: (i, two) => { lastTdFx = 0; const m = cur.matchups[i || 0], ps = (id) => (cur.lineups.get(id) || []).filter((x) => !x.bench && x.id > 0); const a = ps(m.home)[0] || {}, b = ps(m.away)[0] || {}; return tdTakeover({ L: cur, scorers: two ? [{ teamId: m.home, pts: 4.6 }, { teamId: m.away, pts: 7.2 }] : [{ teamId: m.home, pts: 6.8 }], players: two ? [{ name: a.n, pid: a.id, pro: a.tm, pos: a.pos }, { name: b.n, pid: b.id, pro: b.tm, pos: b.pos }] : [{ name: a.n || 'Test Player', pid: a.id, pro: a.tm, pos: a.pos }] }); }, flip: (i) => { lastFlipFx = 0; const m = cur.matchups[i || 0]; return leadFlip(cur, m, m.wp >= 50 ? m.home : m.away, 62); }, get cur() { return cur; } }; // for testing
    try {
      D.early(); leagues = (await D.init()).filter((L) => L.year);
      await D.refreshNfl();
    } catch (e) {
      $('loading').textContent = 'Couldn’t reach the data. Retrying in 30 seconds…';
      setTimeout(() => location.reload(), 30000);
      return;
    }
    if (!leagues.length) { $('loading').textContent = 'No league data yet.'; return; }
    for (const L of leagues) $('studioLock').insertAdjacentHTML('beforeend', `<option value="${esc(L.id)}">${esc(L.name)} only</option>`);
    const want = params.get('studio');
    const pinned = want && leagues.find((L) => L.slug === want || L.id === want);
    if (pinned) { lock = pinned.id; $('studioLock').value = pinned.id; }
    // Start in the studio with the most going on.
    const busiest = pinned || leagues.slice().sort((a, b) => b.matchups.filter((m) => !m.done).length - a.matchups.filter((m) => !m.done).length)[0];
    dressWeek(); mode = computeMode();
    D.refreshNews().catch(() => {});
    applyStudio(busiest);
    $('loading').remove();
    deskStart = Date.now(); for (const L of leagues) champIntroAt.set(L.id, Date.now() - 21 * 60000); /* (straight on air: the title game's film waits till the desk's been up a few minutes) */
    // Record book + last finished week (for the recap show), in the background.
    // The first block is planned the moment the desk opens, before the season analysis, record book and past
    // seasons have loaded -- so its segments that need them were dropped (the other studio, planned minutes
    // later, got them all). Each time one of those arrives, the rest of the block is planned again.
    if (window.DeskRecords) Promise.all(leagues.map((L) => DeskRecords.load(D.sb, L).catch(() => null))).then(() => { checkRecords(true); recordsReady = true; replanRest(); });
    if (window.DeskStats) Promise.all(leagues.flatMap((L) => [DeskStats.loadHistory(D.sb, L), DeskStats.loadPastLineups(D.sb, L)])).then(replanRest, replanRest); // (past podiums for the hall of champions; past lineups for all-time player stats)
    for (const L of leagues) findRecapWeek(L);
    let analyticsFirst = true;
    const loadAnalytics = async () => { if (!window.DeskAnalytics) return; for (const L of leagues) { try { await DeskAnalytics.load(D.sb, L); } catch (e) { console.warn('analysis unavailable', L.slug, e); } if (analyticsFirst && L === cur) replanRest(); } analyticsFirst = false; };
    setTimeout(loadAnalytics, 6000); setInterval(loadAnalytics, 30 * 60 * 1000);
    checkPlayoffs(true);
    // 3D logos: build the renderer and every team's emblem ahead of time, a
    // piece at a time while the page is idle, so a cinematic never stalls the show.
    // On phones (Logo3D's lite tier) only the next few are built, to save memory.
    const cineReady = window.Cine ? Cine.load() : Promise.resolve(false);
    // (their pictures, a few at a time and out of the way of the first screens)
    cineReady.then(async () => { await sleep(5000); if (window.Cine && Cine.clipOf) for (const L of leagues) for (const id of Object.keys(L.teams)) await Promise.all(['cutout', 'cutoutL'].map((k) => { const u = Cine.clipOf(T3(L, id), k); if (!u) return null; const im = new Image(); im.decoding = 'async'; im.fetchPriority = 'low'; im.src = u; return im.decode().catch(() => {}); })); });
    if (window.Logo3D && Logo3D.supported()) setTimeout(async () => {
      // Every team has its set cinematics: no need to build live 3D at all.
      await cineReady;
      const everyone = leagues.flatMap((L) => Object.keys(L.teams).map((id) => T3(L, id)));
      if (window.Cine && Cine.has('versus', everyone)) return;
      if (!(await Logo3D.warm())) return;
      if (!Logo3D.preloadAll()) return prepareUpcoming3D();
      for (const L of leagues) await Logo3D.prepare(Object.keys(L.teams).map((id) => T3(L, id)));
      for (const L of leagues) { const b = bracketOf(L); if (b && b.champion) await Logo3D.prepare([T3(L, b.champion)], true); }
    }, 9000);
    // A crowned champion gets the film when the channel starts, the first time on this device.
    setTimeout(() => { for (const L of leagues) { const b = bracketOf(L); if (b && b.phase === 'champion' && (lock === L.id || (lock === 'auto' && !sidelined(L)))) { const k = `deskCrowned:${L.id}:${L.year}`; try { if (localStorage.getItem(k) === String(b.champion)) continue; localStorage.setItem(k, String(b.champion)); } catch (e) { /* private mode: every time */ } champFinale(L, b.champion, true); break; } } }, 4000);
    if (window.DeskFx) { DeskFx.onOnline = refreshAll; DeskFx.onHoliday = () => { if (cur) applyStudio(cur); if (window.DeskSet && DeskSet.festive && !recapPlayer) DeskSet.festive(partyNow()); }; } // (a film's dressed for its own week)
    rebuildTicker(); requestAnimationFrame(tickerFrame);
    segPlan = planFor(cur); segIdx = 0; coldOpen().then(nextSegment); // (the day's first load opens cold, then the show)
    setInterval(tickClock, 1000); tickClock();
    setInterval(pump, 1000);
    bowlLoad();
    setInterval(refreshAll, REFRESH_MS);
    // while our players are on the field, the NFL side (ball, field position, red zone, how drives end) is checked
    // every 5 s straight from ESPN's live scoreboard -- the fantasy points still come with the regular refresh
    // (ESPN's scoreboard beat Sleeper's feed by 6-8 s on every change in a live test; the lag was our own timer)
    setInterval(async () => { if (document.hidden || !D.nfl.games.some((g) => g.state === 'in') || (!liveDrives().length && !fvPick)) return; // (between drives too: a field goal ends one, and its play is gone from the feed within seconds)
      try { await D.refreshNfl(); await liveTick(); renderSide(); fieldCheck(); } catch (e) { /* the regular refresh catches up */ } }, 5000);
    setInterval(() => { renderTop(); renderSide(); }, 15000); setInterval(npCheck, 1000);

    startSet(); // (the stadium loads behind the show; the desk is already on air)

    // Sound: browsers need one click first.
    const gate = $('soundGate');
    if (params.get('sound') !== 'off') gate.hidden = false;
    const startSound = () => { musicStyle(); M.start(); musicMood(); gate.hidden = true; $('btnSound').textContent = '◉ Sound'; if (window.DeskFx) DeskFx.wake(); renderTop(); };
    gate.onclick = startSound;
    $('btnSound').onclick = () => { if (M.running) { M.stop(); $('btnSound').textContent = '○ Sound'; } else startSound(); };
    $('vol').oninput = (e) => M.setVolume(e.target.value / 100);
    $('studioLock').onchange = async (e) => { lock = e.target.value; if (lock !== 'auto') { const L = leagues.find((x) => x.id === lock); if (L && L !== cur) await handoff(L); } };
    $('btnDemo').onclick = demoEvent;
    // Full screen where the browser allows a page to (not iPhone Safari: there the button is hidden), and on
    // phones that can, locked sideways
    const canFull = !!(document.documentElement.requestFullscreen && document.fullscreenEnabled !== false);
    const goFull = async () => { try { if (document.fullscreenElement) return void await document.exitFullscreen(); await document.documentElement.requestFullscreen(); if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* not allowed here */ } };
    $('btnFull').hidden = !canFull; $('btnFull').onclick = goFull;
    // Held upright on a phone: a card asking to turn it sideways (full screen from it where possible), or watch small
    $('rhFull').hidden = !canFull; $('rhFull').onclick = goFull;
    try { if (sessionStorage.getItem('deskRotateOff') === '1') document.body.classList.add('rh-off'); } catch (e) { /* fine */ }
    $('rhDismiss').onclick = () => { document.body.classList.add('rh-off'); try { sessionStorage.setItem('deskRotateOff', '1'); } catch (e) { /* fine */ } };
    if (params.get('demo')) setInterval(demoEvent, Number(params.get('demo')) * 1000 || 45000);
    addEventListener('keydown', (e) => { if (e.key === 'd') demoEvent(); if (e.key === 'f') $('btnFull').click(); if (e.key === 'm') $('btnSound').click(); });
  }
  boot();
})();
