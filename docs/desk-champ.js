// desk-champ.js -- the week of a league's title game: what the News Desk shows about it while no games are on.
//
//   const C = DeskChamp.make(helpers)      (desk.js passes its own: team names, colors, brackets, the voice of each studio)
//   C.title(L)      the final still to be decided: { id, a, b, m, br, weeks, week, state, stage } or null
//                   state: 'ahead' (not started), 'on' (started, players still to go), 'half' (between the weeks of a two-week final)
//                   stage: how much of the stadium is dressed for it, 1 to 5 (all of it)
//   C.segments      twclock (the countdown), twset (the stadium going up), twroad (how each got there), twmet (their past
//                   meetings), twkeys (each side's best players)
//
// The final is known before ESPN has it as a matchup (the semifinals are over, the new week isn't up yet): then it's
// stood in for by one made here, m.ahead, with nothing played. Kickoff times come from ESPN's public schedule for that week.
// Test the stadium with ?titleday=1..5 (the five steps, Tuesday morning to Thursday: an NFL week opens on Thursday night, so it's all up by then).
(function () {
  const SB = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard', ET = 'America/New_York';
  const DAYS = [['Tuesday morning', 'Gold ring', 'painted at midfield'], ['Tuesday evening', 'Banners', 'hung between the decks'], ['Wednesday morning', 'Gold rails', 'fitted around the stands'], ['Wednesday evening', 'The lights', 'switched on and tested'], ['Thursday', 'The trophy', 'raised at midfield']];
  const TRY = Number(new URLSearchParams(location.search).get('titleday')) || 0, SHOTS = ['sky', 'decks', 'upper', 'bowl', 'prize'];
  const etHour = (t) => Number(new Intl.DateTimeFormat('en-US', { timeZone: ET, hour: 'numeric', hourCycle: 'h23' }).format(new Date(t))), etDay = (t) => new Intl.DateTimeFormat('en-US', { timeZone: ET, weekday: 'long' }).format(new Date(t)), when = (t) => new Intl.DateTimeFormat('en-US', { timeZone: ET, weekday: 'long', ...(t - Date.now() > 5.5 * 86400000 ? { month: 'short', day: 'numeric' } : {}), hour: 'numeric', minute: '2-digit' }).format(new Date(t)).replace(/ at /, ', '), short = (t) => new Intl.DateTimeFormat('en-US', { timeZone: ET, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(t));

  function make(h) {
    const { T, icon, esc, fmt, headshot, bracketOf, begun, halfway, proKey, voice, book, lineupsPast, seated, stadium, changed } = h, pro = (L) => voice(L) === 'pro';

    // ---- the NFL week the final is played in (read once every few hours)
    const weeks = new Map();
    function schedule(L, week) {
      const k = L.year + '|' + week, w = weeks.get(k); if (w && Date.now() - w.at < (w.games ? 4 : 0.1) * 3600000) return w.games; weeks.set(k, { at: Date.now(), games: w ? w.games : null });
      fetch(`${SB}?dates=${L.year}&seasontype=2&week=${week}`).then((r) => r.json()).then((j) => {
        const games = (j.events || []).map((e) => { const c = (e.competitions && e.competitions[0]) || {}, side = (ha) => { const t = ((c.competitors || []).find((x) => x.homeAway === ha) || {}).team || {}; return { abbr: proKey(t.abbreviation), name: t.shortDisplayName || t.abbreviation || '' }; }; return { date: Date.parse(e.date), home: side('home'), away: side('away') }; }).filter((g) => g.date && g.home.abbr).sort((x, y) => x.date - y.date);
        if (games.length) { weeks.set(k, { at: Date.now(), games }); changed(L); }
      }).catch(() => { /* (without it: no countdown) */ });
      return w ? w.games : null;
    }
    const BUILD = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday']), opened = (L, t) => { const gs = schedule(L, t.week); return !!gs && gs[0].date <= Date.now(); };
    const gameOf = (gs, p) => (gs || []).find((g) => g.home.abbr === proKey(p.tm) || g.away.abbr === proKey(p.tm)) || null, out = (p) => /^(OUT|INJURY_RESERVE|SUSPENSION)$/.test(p.inj || '');

    // ---- the final
    function stageOf(state, wks) { if (TRY) return Math.max(1, Math.min(5, TRY)); if (state !== 'ahead' || wks.length > 1) return 5; const d = etDay(Date.now()), late = etHour(Date.now()) >= 15; return d === 'Monday' ? 1 : d === 'Tuesday' ? (late ? 2 : 1) : d === 'Wednesday' ? (late ? 4 : 3) : 5; }
    function title(L) {
      const br = L && L.year ? bracketOf(L) : null, f = br && br.final; if (!f || f.a == null || f.b == null || f.done || !['playoffs', 'championship', 'between'].includes(br.phase)) return null;
      const wks = br.champWeeks, real = br.phase === 'championship' ? L.matchups.find((x) => (x.home === f.a && x.away === f.b) || (x.home === f.b && x.away === f.a)) : null; if (br.phase === 'championship' && !real) return null;
      const hi = br.seedOf.get(f.a) <= br.seedOf.get(f.b), m = real || { id: 'title:' + L.id, ahead: true, home: hi ? f.a : f.b, away: hi ? f.b : f.a, hs: null, as: null, wp: 50, pre: 50, done: false, series: [] };
      const second = !!(real && real.leg && real.leg.n > 1), state = !real || (!begun(L, real) && !second) ? 'ahead' : halfway(L, real) || (second && !begun(L, real)) ? 'half' : 'on';
      return { id: m.id, a: m.home, b: m.away, m, br, weeks: wks, week: state === 'half' && !second ? wks[wks.length - 1] : real ? L.week : wks[0], state, stage: stageOf(state, wks) };
    }

    // ---- what they share: the two sides, a player's season, the next kickoff that matters
    const rec = (L, id) => { const r = L.actualRec && L.actualRec.get(id); return r ? `${r.w}-${r.l}${r.t ? '-' + r.t : ''}` : ''; };
    const card = (L, t, id, r, right) => { const x = T(L, id), sc = r ? t.m.hs : t.m.as, bits = [`#${t.br.seedOf.get(id)} seed`, rec(L, id)].filter(Boolean); return `<div class="tw-t ${right ? 'r' : ''}" style="--c:${esc(x.color)}">${icon(x)}<span><b>${esc(x.name)}</b><em>${esc(bits.join(' · '))}</em></span>${t.state === 'ahead' ? '' : `<strong>${fmt(sc)}</strong>`}</div>`; };
    const cards = (L, t) => `<div class="tw-two">${card(L, t, t.a, true, false)}<i class="tw-vs">vs</i>${card(L, t, t.b, false, true)}</div>`;
    const eye = (L, t) => `<div class="lede-eye">${esc(pro(L) ? 'The Championship' : 'The Big Game')} · ${t.weeks.length > 1 ? `Weeks ${t.weeks.join(' and ')}, added together` : `Week ${t.weeks[0]}`}</div>`;
    const seg = (L, t, key, name, html, dur, line, more) => Object.assign({ key, matchup: t.m, rim: [T(L, t.a).color, T(L, t.b).color], title: name, html, dur, line }, more || {});
    function season(L) { const by = new Map(); for (const r of lineupsPast(L)) for (const p of r.players || []) { const v = Number(p.pts) || 0; if (p.id == null || (p.g && p.g !== 'post') || (!v && !(Number(p.proj) > 0))) continue; const k = String(p.id), e = by.get(k) || by.set(k, new Map()).get(k); e.set(r.week, v); } const m = new Map(); for (const [k, e] of by) { const v = [...e], top = v.slice().sort((x, y) => y[1] - x[1])[0]; m.set(k, { n: v.length, avg: v.reduce((s, x) => s + x[1], 0) / v.length, best: top[1], week: top[0] }); } return m; }
    // the week's opening kickoff if it's still to come (Thursday night, whoever's in it: that's when the week, and the final, starts); the first game still to come with a starter of either side in it, and the last
    function kicks(L, t) { const gs = schedule(L, t.week); if (!gs) return null; const own = [t.a, t.b].flatMap((id) => (L.lineups.get(id) || []).filter((p) => !p.bench && !out(p)).map((p) => ({ id, p, g: gameOf(gs, p) }))).filter((x) => x.g && x.g.date > Date.now()).sort((x, y) => x.g.date - y.g.date); if (!own.length) return null;
      const at = (g) => own.filter((x) => x.g.date === g.date); return { open: t.state !== 'on' && gs[0].date > Date.now() && gs[0].date < own[0].g.date ? gs[0] : null, first: own[0].g, who: at(own[0].g), last: own[own.length - 1].g, whoLast: at(own[own.length - 1].g) }; }
    const names = (l) => { const n = l.map((x) => x.p.n), k = n.slice(0, 2); return n.length > 2 ? `${k.join(', ')} and ${n.length - 2} more` : k.join(' and '); };

    let timer = 0;
    const segments = {
      twclock(L) {
        const t = title(L), k = t && kicks(L, t); if (!k) return null; const p = pro(L), cells = [['d', 'days'], ['h', 'hours'], ['m', 'minutes'], ['s', 'seconds']];
        const lab = t.state === 'on' ? (p ? 'The final resumes in' : 'Back on in') : t.state === 'half' ? (p ? 'The deciding week starts in' : 'Part two starts in') : opened(L, t) ? (p ? 'The first starter plays in' : 'First player up in') : p ? 'The final kicks off in' : 'The Big Game starts in', A = T(L, t.a).name, B = T(L, t.b).name;
        const row = (w, g, l) => `<div><small>${w}</small><b>${esc(when(g.date))}</b><span>${esc(names(l))}</span></div>`;
        const html = `<div class="tw tw-clock"><div class="lede-hd">${eye(L, t)}<div class="tw-lab">${lab}</div></div><div class="tw-dig" id="twDig">${cells.map(([c, n]) => `<div data-c="${c}"><b>00</b><small>${n}</small></div>`).join('')}</div>${cards(L, t)}<div class="tw-when">${k.open ? `<div><small>Week ${t.week} opens</small><b>${esc(when(k.open.date))}</b><span>${esc(k.open.away.name)} at ${esc(k.open.home.name)}</span></div>` : ''}${row(t.state === 'ahead' ? 'First to play' : 'Next to play', k.first, k.who)}${k.last.date !== k.first.date ? row('Last to play', k.last, k.whoLast) : ''}</div></div>`;
        const go = (k.open || k.first).date, gap = (t.m.hs || 0) - (t.m.as || 0), lead = gap >= 0 ? A : B, line = t.state === 'ahead' && opened(L, t) ? `Week ${t.week} is under way, and ${A} against ${B} is still to start. First up is ${names(k.who)}, ${when(go)}.` : t.state === 'ahead' ? (p ? `${A} and ${B} play for the ${L.year} ${L.name} title. It starts ${when(go)}.` : `${A} and ${B}, for all of it! First kickoff is ${when(go)}.`) : Math.abs(gap) < 0.05 ? `${A} and ${B} are level, with ${when(go)} up next.` : `${lead} lead by ${fmt(Math.abs(gap))}. The final picks up again ${when(go)}.`;
        return seg(L, t, 'twclock', t.state === 'ahead' ? (p ? 'Countdown to the final' : 'How long until the Big Game?') : p ? 'When the final resumes' : 'When it’s back on', html, 15000, line, { shot: t.stage > 4 ? 'trophy' : 'bowl', after() { const at = go, tick = () => { const el = document.getElementById('twDig'); if (!el) return clearInterval(timer); const s = Math.max(0, Math.floor((at - Date.now()) / 1000)), v = { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 }; for (const c in v) { const q = el.querySelector(`[data-c="${c}"]`); q.firstChild.textContent = c === 'd' ? v[c] : String(v[c]).padStart(2, '0'); q.lastChild.textContent = { d: 'day', h: 'hour', m: 'minute', s: 'second' }[c] + (v[c] === 1 ? '' : 's'); if (c === 'd') q.hidden = !v.d; } }; clearInterval(timer); timer = setInterval(tick, 1000); tick(); } });
      },
      // the stadium, a piece at a time: what went up today, over a look at it going up
      twset(L) {
        if (!stadium()) return null; const t = title(L); if (!t || t.weeks.length > 1 || (!TRY && (t.state !== 'ahead' || !BUILD.has(etDay(Date.now())) || opened(L, t)))) return null; /* (only while it's going up: once the week's open it's just the stadium) */ const p = pro(L), n = t.stage, d = DAYS[n - 1], home = T(L, t.a), next = DAYS[n];
        const html = `<div class="tw tw-set${n > 4 ? ' side' : ''}" style="--c:${esc(home.color)}"><div class="tw-top"><div class="lede-eye">${esc(home.name)} host the ${p ? 'championship' : 'Big Game'}</div><h2>${esc(d[1])}</h2><p>${esc(d[2])}</p></div><div class="tw-jobs">${DAYS.map(([day, what, how], i) => `<div class="${i < n - 1 ? 'done' : i === n - 1 ? 'now' : ''}"><i></i><small>${day}</small><b>${esc(what)}</b><span>${esc(how)}</span></div>`).join('')}</div></div>`;
        return seg(L, t, 'twset', p ? 'Building the championship' : 'Getting ready for the Big Game', html, 15000, next ? `${home.name}’s stadium is getting ready for the final. ${d[1]} now, ${next[1].replace(/^The /, 'the ').replace(/^G|^B/, (c) => c.toLowerCase())} next.` : `The trophy is in. ${home.name}’s stadium is ready for the final.`, { rim: null, shot: SHOTS[n - 1], after(fresh) { if (fresh) stadium('work'); } });
      },
      twroad(L) {
        const t = title(L); if (!t) return null; const past = t.br.rounds.slice(0, -1), pf = new Map(t.br.seeds.map((s) => [s.id, s]));
        const path = (id) => past.map((rd) => { const g = rd.games.find((x) => x.a === id || x.b === id); if (!g) return null; if (g.bye) return { r: rd.name, bye: true }; const me = g.a === id, s = me ? g.sa : g.sb, o = me ? g.sb : g.sa; return s == null || o == null ? null : { r: rd.name, o: T(L, me ? g.b : g.a), s, os: o }; }).filter(Boolean);
        const P = [t.a, t.b].map((id) => ({ id, w: path(id) })), col = ({ id, w }, i) => { const x = T(L, id), s = pf.get(id); let k = 0; return `<div class="lede-col" style="--c:${esc(x.color)}"><div class="lede-ch">${icon(x)}<b>${esc(x.name)}</b><em>#${t.br.seedOf.get(id)} seed</em></div><div class="tw-step" style="--k:${k++}"><small>Regular season</small><b>${esc(s ? `${s.w}-${s.l}${s.t ? '-' + s.t : ''}` : rec(L, id))}</b><span>${s && s.pf ? `${Math.round(s.pf).toLocaleString('en-US')} points scored` : ''}</span></div>${w.map((g) => `<div class="tw-step" style="--k:${k++}"><small>${esc(g.r)}</small>${g.bye ? '<b>Bye</b><span>straight to the next round</span>' : `<b>${fmt(g.s)} – ${fmt(g.os)}</b><span>beat ${esc(g.o.name)}</span>`}</div>`).join('')}<div class="tw-step last" style="--k:${k}"><small>${pro(L) ? 'Championship' : 'The Big Game'}</small><b>${t.state === 'ahead' ? 'One to go' : fmt(i ? t.m.as : t.m.hs)}</b><span>${t.state === 'ahead' ? `week${t.weeks.length > 1 ? 's' : ''} ${t.weeks.join(' and ')}` : t.state === 'half' ? 'at the halfway point' : 'so far'}</span></div></div>`; };
        const say = ({ id, w }) => { const l = w.filter((g) => !g.bye).pop(); return l ? `${T(L, id).name} got here by beating ${l.o.name} ${fmt(l.s)}–${fmt(l.os)}.` : `${T(L, id).name} are in the final.`; };
        return seg(L, t, 'twroad', pro(L) ? 'The road to the final' : 'How they got here', `<div class="lede lede-who tw-road">${P.map(col).join('')}</div>`, 16000, P.map(say).join(' '), { shot: 'field' });
      },
      twmet(L) {
        const was = (L, a, b, y) => { const n = y < L.year && window.DeskLooks ? [a, b].map((id) => { const w = DeskLooks.was(id, y, L.year); return w && w.name && w.name !== T(L, id).name ? w.name : ''; }).filter(Boolean) : []; return n.length ? `<small class="tw-as">as ${n.map(esc).join(' and ')}</small>` : ''; }; // (a team that went by another name then)
        const t = title(L), b = t && book(L); if (!b) return null; const gs = b.games.filter((g) => ((g.a === t.a && g.b === t.b) || (g.a === t.b && g.b === t.a)) && !(g.year === L.year && t.weeks.includes(g.week)) && (g.sa || g.sb)).map((g) => (g.a === t.a ? { y: g.year, w: g.week, sa: g.sa, sb: g.sb } : { y: g.year, w: g.week, sa: g.sb, sb: g.sa })).sort((x, y) => y.y - x.y || y.w - x.w), p = pro(L), A = T(L, t.a), B = T(L, t.b), here = gs.filter((g) => g.y === L.year);
        const wa = gs.filter((g) => g.sa > g.sb).length, wb = gs.filter((g) => g.sb > g.sa).length, big = (x, r) => `<div class="tw-m ${r ? 'r' : ''}" style="--c:${esc(x.color)}">${icon(x)}<b>${esc(x.name)}</b></div>`;
        const rows = gs.slice(0, 4).map((g, i) => `<div class="tw-g${g.y === L.year ? ' now' : ''}" style="--k:${i}"><b class="${g.sa > g.sb ? 'w' : ''}" style="--c:${esc(A.color)}">${fmt(g.sa)}</b><span>${g.y === L.year ? `Week ${g.w}, this season` : `Week ${g.w}, ${g.y}`}${was(L, t.a, t.b, g.y)}</span><b class="${g.sb > g.sa ? 'w' : ''}" style="--c:${esc(B.color)}">${fmt(g.sb)}</b></div>`).join('');
        const html = `<div class="tw tw-met">${eye(L, t)}<div class="tw-vsrow">${big(A)}<div class="tw-tally"><strong>${wa}<i>–</i>${wb}</strong><small>${gs.length ? 'all-time wins' : 'never met before'}</small></div>${big(B, true)}</div>${rows ? `<div class="tw-gs">${rows}</div>` : ''}</div>`;
        const g0 = here[0], line = !gs.length ? `${A.name} and ${B.name} have never played each other. The first time is for the title.` : g0 ? `They met in week ${g0.w}: ${(g0.sa >= g0.sb ? A : B).name} won ${fmt(Math.max(g0.sa, g0.sb))}–${fmt(Math.min(g0.sa, g0.sb))}.${here.length > 1 ? ` It was one of ${here.length} meetings this season.` : ''}` : `${A.name} and ${B.name} haven’t met this season. Their last one was week ${gs[0].w} of ${gs[0].y}.`;
        return seg(L, t, 'twmet', p ? 'When they’ve met' : 'These two have history', html, 14000, line, { shot: 'crowdN' });
      },
      twkeys(L) {
        const t = title(L), S = t && season(L); if (!S || !S.size) return null; const gs = schedule(L, t.week);
        const pick = (id) => (L.lineups.get(id) || []).filter((p) => p.id != null && !out(p) && (t.state === 'ahead' && t.m.ahead ? true : !p.bench)).map((p) => ({ p, s: S.get(String(p.id)) })).filter((x) => x.s && x.s.n >= 3).sort((x, y) => y.s.avg - x.s.avg).slice(0, 3), G = [t.a, t.b].map((id) => ({ id, ps: pick(id) })); if (G.some((g) => g.ps.length < 2)) return null;
        const note = (p, s) => { const g = gameOf(gs, p); return g && g.date > Date.now() ? `${g.home.abbr === proKey(p.tm) ? 'vs ' + g.away.abbr : 'at ' + g.home.abbr}, ${short(g.date)}` : `best: ${fmt(s.best)} in week ${s.week}`; };
        const html = `<div class="lede lede-who tw-keys">${G.map((g) => { const x = T(L, g.id); return `<div class="lede-col" style="--c:${esc(x.color)}"><div class="lede-ch">${icon(x)}<b>${esc(x.name)}</b><em>Best scorers</em></div>${g.ps.map(({ p, s }, i) => `<div class="lede-pl" style="--k:${i}">${headshot(p.id, p.tm, 'lede-hs')}<span><b>${esc(p.n)}</b><em>${esc([p.pos, p.tm, note(p, s)].filter(Boolean).join(' · '))}</em></span><strong><i>${fmt(s.avg)}</i><small>a game</small></strong></div>`).join('')}</div>`; }).join('')}</div>`;
        const [a, b] = G.map((g) => g.ps[0]); return seg(L, t, 'twkeys', pro(L) ? 'The players to watch' : 'Who to watch', html, 15000, `${a.p.n} averages ${fmt(a.s.avg)} for ${T(L, t.a).name}. ${b.p.n} averages ${fmt(b.s.avg)} for ${T(L, t.b).name}.`, { shot: 'field' });
      },
    };
    const KEYS = Object.keys(segments);
    // A block of the show in a quiet stretch of title week: the build-up, with something else between each one, since they're all about one game
    function plan(L, others, has) {
      const t = title(L); if (!t) return null; const own = ['twclock', 'twset', 'twroad', 'twkeys', 'twmet'].filter(has), rest = others.filter((k) => !own.includes(k) && !['tale', 'champLive', 'countdown', 'preview', 'picks', 'breakdown', 'spotlight', 'scoreboard', 'stakes', 'leverage', 'outcomes', 'need', 'scenarios'].includes(k)); if (own.length < 4 && has('tale')) own.push('tale'); /* (its road and meetings are what twroad and twmet show) */ if (!own.length) return null;
      if (t.state !== 'ahead' && has('champLive')) own.unshift('champLive'); const n = seated(L), sh = rest.map((_, i) => rest[(i + n * own.length) % rest.length]), o = []; own.slice(0, 6).forEach((k, i) => { o.push(k); if (sh[i]) o.push(sh[i]); }); return o;
    }
    return { title, segments, plan, KEYS };
  }
  window.DeskChamp = { make };
})();
