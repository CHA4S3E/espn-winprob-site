// desk-story.js -- which game matters most right now, and why.
//
// Every matchup is read the way a producer would: is it over, still being played, or yet to start; how close; who was
// in trouble; what just changed. Each gets one headline built only from its real numbers, and a score to rank it by.
// The desk leads with the top one and re-reads them all as the scores move, so the lead changes when the story does.
//
//   DeskStory.rank(L, ctx) -> [{ m, state, kind, key, side, headline, sub, score, low, ... }] (best first)
//   ctx: { inPlay(m), playoff(m) (true/false in a playoff round, null outside one), seedOf(id), next (the next round's name), toPlay ('Week 17' while a two-week round has a week to go), left(id) (starters
//          with points still to come), name(id), games (NFL games), pro(abbr), now }
(function () {
  'use strict';
  const f1 = (v) => Math.abs(Number(v) || 0).toFixed(1), pc = (v) => (v < 1 ? '<1%' : v > 99 ? '>99%' : Math.round(v) + '%');
  const last = (n) => String(n || '').replace(/\s+(jr\.?|sr\.?|ii|iii|iv|v)$/i, '').split(' ').slice(1).join(' ') || String(n || '');
  // (a margin too small for one decimal keeps two: "0.0 apart" says nothing)
  const gapTxt = (v) => { const a = Math.abs(v); return a > 0 && a < 0.95 ? a.toFixed(2) : f1(a); };

  // times the lead changed hands on the win-% line: with a dead band, so hovering at 50 doesn't count, and only when it
  // held for five minutes (a projection blinking out for one update isn't a lead change)
  function flips(s) { let n = 0, side = 0, cand = 0, from = 0;
    for (const p of s) { const k = p.wp >= 55 ? 1 : p.wp <= 45 ? -1 : 0; if (!k || k === side) { if (k) cand = 0; continue; } if (k !== cand) { cand = k; from = p.t; } if (p.t - from >= 5 * 60000) { if (side) n++; side = k; cand = 0; } } return n; }

  // How things stood when the week's last NFL window with these teams' players kicked off: the score then, and who
  // was still to play. Only when every starter's game is known -- otherwise it isn't said at all.
  function lastWindow(L, m, ctx) {
    if (!ctx.games || !ctx.games.length || !m.series.length) return null;
    const when = (p) => { const g = ctx.games.find((x) => ctx.pro(x.home.abbr) === ctx.pro(p.tm) || ctx.pro(x.away.abbr) === ctx.pro(p.tm)); return g ? g.date : null; };
    const st = (id) => (L.lineups.get(id) || []).filter((p) => !p.bench), hs = st(m.home), as = st(m.away), all = hs.concat(as);
    if (all.length < 8) return null; const ds = all.map(when); if (ds.some((d) => d == null)) return null;
    const t = Math.max(...ds), i = m.series.findIndex((p) => p.t > t) - 1; if (i < 1) return null;
    const p = m.series[i], late = (ps) => ps.filter((x) => when(x) >= t - 90 * 60000);
    // (anyone whose own game was still going then makes "still to play" untrue)
    if (all.some((x) => { const d = when(x); return d < t - 90 * 60000 && d > t - 3.6 * 3600000; })) return null;
    return { t, hs: p.hs, as: p.as, wp: p.wp, home: late(hs), away: late(as) };
  }

  function readGame(L, m, ctx) {
    const s = m.series || [], po = ctx.playoff(m), weight = po === true ? 1.5 : po === false ? 0.7 : 1, now = ctx.now || Date.now();
    const base = { m, po, state: m.done ? 'done' : ctx.inPlay(m) ? 'live' : 'ahead' };
    const other = (id) => (id === m.home ? m.away : m.home), scoreOf = (id) => (id === m.home ? m.hs : m.as), wpOf = (id, p) => (id === m.home ? p.wp : 100 - p.wp);
    const seed = (id) => (po && ctx.seedOf ? ctx.seedOf(id) : null), N = ctx.name;

    if (base.state === 'ahead') {
      const fav = m.pre >= 50 ? m.home : m.away, p = Math.max(m.pre, 100 - m.pre), tight = 1 - (p - 50) / 50, gap = Math.abs((m.hx || 0) - (m.ax || 0));
      return Object.assign(base, { kind: 'ahead', side: fav, headline: p < 55 ? 'Too close to call' : p < 65 ? 'This could go either way' : `${pc(100 - p)} chance of an upset`,
        sub: `${N(fav)} favored, ${pc(p)} to win${gap > 0 ? ` · projected ${gapTxt(gap)} apart` : ''}`, score: (8 + 14 * tight) * weight });
    }

    if (base.state === 'done') {
      if (Math.abs(m.hs - m.as) < 0.005) return Object.assign(base, { kind: 'tie', side: m.home, headline: 'It finished level', sub: `${N(m.home)} and ${N(m.away)}, ${f1(m.hs)} each`, score: 60 * weight });
      const w = m.hs > m.as ? m.home : m.away, l = other(w), margin = Math.abs(m.hs - m.as);
      // (the first week of a two-week round: nobody has won anything yet)
      if (po && ctx.toPlay) return Object.assign(base, { kind: 'half', side: w, loser: l, margin, half: true, headline: margin < 15 ? `Halfway, and ${gapTxt(margin)} apart` : `Halfway, and up ${f1(margin)}`, sub: `${N(w)} lead ${N(l)}, ${f1(scoreOf(w))}–${f1(scoreOf(l))}, with ${ctx.toPlay} to play`, score: 40 * weight });
      let low = { v: 100, t: 0, i: 0 }; s.forEach((p, i) => { const v = wpOf(w, p); if (v < low.v) low = { v, t: p.t, i }; });
      const nf = flips(s), sw = seed(w), sl = seed(l), upset = sw && sl && sw > sl ? sw - sl : 0, win = lastWindow(L, m, ctx);
      const mine = win ? (w === m.home ? win.home : win.away) : [], behind = win ? (w === m.home ? win.as - win.hs : win.hs - win.as) : 0;
      const parts = [ // (every angle that's true, strongest first)
        behind > 0 && mine.length && mine.length <= 3 && { kind: 'rescue', v: 34 + (behind < 25 ? 8 : 14) - 4 * mine.length, h: mine.length === 1 ? `Down ${gapTxt(behind)} with only ${last(mine[0].n)} left` : `Down ${gapTxt(behind)} with ${mine.length} players left` },
        upset > 0 && { kind: 'upset', v: 14 + upset * 7, h: `The ${sw} seed knocks out the ${sl} seed` },
        low.v <= 25 && { kind: 'comeback', v: (50 - low.v) * 0.9, h: `Back from ${pc(low.v)} to win` },
        margin < 5 && { kind: 'photo', v: 30 - margin * 4, h: `Decided by ${gapTxt(margin)}` },
        nf >= 5 && { kind: 'seesaw', v: 10 + nf * 2, h: `The lead changed hands ${nf} times` },
        margin >= 40 && { kind: 'rout', v: margin * 0.3, h: `Won by ${f1(margin)}` },
      ].filter(Boolean).sort((a, b) => b.v - a.v);
      const top = parts[0] || { kind: 'final', v: 6, h: po ? (ctx.next ? `Through to the ${ctx.next}` : 'Champions') : `Won by ${f1(margin)}` };
      const extra = parts.slice(1).reduce((t, p) => t + p.v * 0.35, 0);
      const more = [top.kind !== 'comeback' && low.v < 45 ? `win chance was once ${pc(low.v)}` : '', top.kind !== 'photo' && margin < 10 ? `won by ${gapTxt(margin)}` : ''].filter(Boolean)[0];
      return Object.assign(base, { kind: top.kind, side: w, loser: l, margin, low, flips: nf, window: win, headline: top.h, sub: `${N(w)} beat ${N(l)}, ${f1(scoreOf(w))}–${f1(scoreOf(l))}${more ? ` · ${more}` : ''}`, score: (top.v + extra) * weight });
    }

    // still being played
    const lead = m.hs >= m.as ? m.home : m.away, fav = m.wp >= 50 ? m.home : m.away, gap = Math.abs(m.hs - m.as), close = 1 - Math.abs(m.wp - 50) / 50;
    const lh = ctx.left(m.home), la = ctx.left(m.away), n = lh.length + la.length;
    const t0 = now - 20 * 60000, was = s.length ? (s.filter((p) => p.t <= t0).pop() || s[0]) : null, d = was ? m.wp - was.wp : 0, up = d >= 0 ? m.home : m.away, mins = was ? Math.max(1, Math.round((now - Math.max(was.t, t0)) / 60000)) : 0;
    const pf = m.pre >= 50 ? m.home : m.away, preFav = fav === m.home ? m.pre : 100 - m.pre, wpFav = Math.max(m.wp, 100 - m.wp), open = m.wp > 3 && m.wp < 97;
    let low = { v: 100, t: 0, i: 0 }; s.forEach((p, i) => { const v = wpOf(fav, p); if (v < low.v) low = { v, t: p.t, i }; });
    const who = lh.concat(la), parts = [
      open && n <= 3 && n > 0 && close >= 0.2 && gap <= 30 && { kind: 'finish', v: 45 + close * 35, side: fav, h: `${gapTxt(gap)} apart, ${n === 1 ? `only ${last(who[0].n)} left` : `${n} players left`}` },
      open && Math.abs(d) >= 12 && was.hs + was.as !== m.hs + m.as && { kind: 'swing', v: 14 + Math.abs(d) * 1.3, side: up, h: `+${Math.round(Math.abs(d))}% for ${N(up)} in ${mins} minute${mins === 1 ? '' : 's'}` },
      open && fav !== pf && preFav <= 42 && wpFav >= 58 && { kind: 'upset', v: 16 + (wpFav - preFav) * 0.4, side: fav, h: `Started at ${pc(preFav)}. Now ${pc(wpFav)}.` },
      open && low.v <= 20 && wpFav >= 50 && { kind: 'rally', v: 20 + (wpFav - low.v) * 0.35, side: fav, h: `From ${pc(low.v)} to ${pc(wpFav)}` },
      open && close >= 0.6 && { kind: 'tight', v: 12 + close * 24 * (n <= 6 ? 1.3 : 1), side: fav, h: gap < 0.005 ? 'Dead level' : gap <= 8 ? `Only ${gapTxt(gap)} points in it` : 'Still anyone’s game' },
    ].filter(Boolean).sort((a, b) => b.v - a.v);
    const top = parts[0] || (open && fav !== lead && gap > 0 ? { kind: 'chase', v: 10 + close * 16, side: fav, h: `Down ${gapTxt(gap)}, but favored` } : open ? { kind: 'lead', v: 6 + close * 14, side: lead, h: `${N(lead)} lead by ${gapTxt(gap)}` } : { kind: 'lock', v: 3, side: fav, h: `${N(fav)} in control` });
    return Object.assign(base, { kind: top.kind, side: top.side, headline: top.h, low, n, delta: d, sub: `${N(fav)} ${pc(wpFav)} to win · ${N(m.home)} ${lh.length} left, ${N(m.away)} ${la.length} left`,
      score: (top.v + parts.slice(1).reduce((t, p) => t + p.v * 0.3, 0)) * weight });
  }

  function rank(L, ctx) {
    const all = (L.matchups || []).map((m) => { const r = readGame(L, m, ctx); r.key = `${m.id}|${r.state}|${r.kind}|${r.side}`; return r; });
    // while a game is still in doubt, what's finished steps back, and so does what hasn't started
    if (all.some((r) => r.state === 'live' && r.kind !== 'lock')) for (const r of all) if (r.state !== 'live') r.score *= 0.45;
    return all.filter((r) => r.state !== 'ahead' || r.m.pre != null).sort((a, b) => b.score - a.score);
  }

  // The moments that moved a game most: the biggest single jumps on its win-% line, well apart, in time order.
  function moments(m, max = 3, min = 6) {
    const s = m.series || [], out = [];
    const jumps = s.map((p, i) => { const q = s[Math.max(0, i - 1)]; return { i, t: p.t, d: p.wp - q.wp, was: q.wp }; })
      // (points came in around it, and most of the move was still there ten minutes later: not a projection blinking)
      .filter((j) => { if (Math.abs(j.d) < min) return false; const a = s[Math.max(0, j.i - 2)], b = s[Math.min(s.length - 1, j.i + 1)], e = s.find((p) => p.t >= j.t + 10 * 60000) || s[s.length - 1]; return a.hs + a.as !== b.hs + b.as && (e.wp - j.was) / j.d > 0.5; }).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    for (const j of jumps) { if (out.every((k) => Math.abs(k.t - j.t) > 10 * 60000)) out.push(j); if (out.length >= max) break; }
    return out.sort((a, b) => a.i - b.i);
  }

  const API = { rank, moments, flips, gapTxt };
  if (typeof window !== 'undefined') window.DeskStory = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
