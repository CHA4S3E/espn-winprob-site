// desk-day.js -- what makes the desk one show across a day instead of a loop: how a matchup got from there to here,
// when it's down to its final minutes, how fast to cut, and the play of the day. Facts only: no screens, no timers.
(function () {
  'use strict';
  const f1 = (v) => Math.abs(Number(v) || 0).toFixed(1), r1 = (v) => Number((Number(v) || 0).toFixed(1));
  const wpOf = (m, id, p) => (id === m.home ? p.wp : 100 - p.wp), lead = (m, id, p) => (id === m.home ? r1(p.hs) - r1(p.as) : r1(p.as) - r1(p.hs));

  // How far a matchup has come since earlier today: the side that's gained, where it stood then and where it stands now.
  // told: times the desk featured this matchup today -- one of those is used when it makes the point, since the viewer
  // saw it. Only when the win chance moved with the score: one team simply playing first isn't a story.
  //   -> { side, t, was, now, wasWp, nowWp, told, headline, line } or null
  function arc(m, { now, since, told = [], name, clock, minGain = 14, minWp = 20 }) {
    const s = (m.series || []).filter((p) => p.t >= since && p.t <= now - 25 * 60000); if (!s.length) return null;
    const cur = { hs: m.hs, as: m.as, wp: m.wp }, at = (t) => { let q = null; for (const p of s) { if (p.t > t) break; q = p; } return q; };
    const mk = (p, t, wasTold) => { if (!p) return null; const gain = lead(m, m.home, cur) - lead(m, m.home, p), side = gain >= 0 ? m.home : m.away, dw = wpOf(m, side, cur) - wpOf(m, side, p); return { side, t, was: lead(m, side, p), now: lead(m, side, cur), wasWp: wpOf(m, side, p), nowWp: wpOf(m, side, cur), gain: Math.abs(gain), dw, told: wasTold }; };
    // (a real hole and a real way out of it: ten or more behind and unlikely to win, and now close, or ahead but not away
    // and gone -- being down early because the other side played first doesn't count, and nor does 90 down to 60 down)
    const good = (a) => a && a.gain >= minGain && a.dw >= minWp && a.was <= -10 && a.wasWp <= 40 && a.nowWp >= 25 && a.now >= -20 && a.now <= 30;
    const saw = told.filter((t) => t >= since && t <= now - 25 * 60000).map((t) => mk(at(t), t, true)).filter(good).sort((a, b) => b.gain - a.gain)[0];
    const any = s.map((p) => mk(p, p.t, false)).filter(good).sort((a, b) => b.gain - a.gain)[0];
    const a = saw && (!any || saw.gain >= any.gain * 0.6) ? saw : any; if (!a) return null;
    const then = clock(a.t), from = f1(a.was), n = Math.abs(a.now) < 0.05 ? 'level' : a.now < 0 ? `down ${f1(a.now)}` : `up ${f1(a.now)}`;
    a.headline = a.now < -0.05 ? `Down ${from} at ${then}. Now it’s ${f1(a.now)}.` : `Down ${from} at ${then}. Now ${n}.`;
    a.line = `${name(a.side)} were down ${from} at ${then}${a.told ? ', when we last looked in' : ''}. They’re ${n} now.`;
    return a;
  }

  // A matchup down to its final minutes: everyone still to finish is on the field with little time left, and it can still
  // go either way. left: [{ frac }] -- the share of each remaining starter's NFL game still to play (1 = not started)
  const endgame = (m, left, frac = 0.1) => !m.done && left.length > 0 && left.every((p) => p.frac > 0 && p.frac <= frac) && m.wp >= 6 && m.wp <= 94 && Math.abs(m.hs - m.as) <= 25;

  // How fast to cut: quicker with several close matchups and several NFL games on at once, slower with nothing live
  const pace = ({ close, nfl, live }) => (close >= 3 && nfl >= 3 ? 0.7 : close >= 2 && nfl >= 2 ? 0.85 : live ? 1 : 1.12);

  // The play that moved a matchup most today: the biggest jump on any win-chance line with one of our players' scoring
  // plays right at it. list: [{ L, m, w (weight: playoff games count for more), events }]; moments: DeskStory.moments
  function playOfDay(list, { since, until = Infinity, moments, kinds }) {
    let best = null;
    for (const { L, m, w, events } of list) for (const j of moments({ series: (m.series || []).filter((p) => p.t >= since && p.t <= until) }, 6, 5)) {
      const id = j.d >= 0 ? m.home : m.away, e = events.filter((x) => String(x.team_id) === String(id) && kinds[x.kind] && Math.abs(Date.parse(x.ts) - j.t) <= 5 * 60000).sort((x, y) => (Number(y.delta) || 0) - (Number(x.delta) || 0))[0]; if (!e) continue;
      const v = Math.abs(j.d) * w; if (!best || v > best.v) best = { v, L, m, id, d: Math.abs(j.d), was: id === m.home ? j.was : 100 - j.was, t: j.t, e };
    }
    return best;
  }

  // What's still to come in a matchup: the next kickoff with a starter from it, and who. pre: [{ n, at }] -- starters
  // whose NFL game hasn't started
  function upcoming(pre, now) {
    const later = pre.filter((p) => p.at > now); if (!later.length) return null;
    const at = Math.min(...later.map((p) => p.at)), who = later.filter((p) => p.at - at < 20 * 60000).map((p) => p.n);
    return { at, who, all: who.length === later.length };
  }

  const API = { arc, endgame, pace, playOfDay, upcoming };
  if (typeof window !== 'undefined') window.DeskDay = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
