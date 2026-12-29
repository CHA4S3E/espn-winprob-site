// week-plan.js -- what the News Desk's stadiums are dressed for, week by week.
//
//   WeekPlan(year, week) -> { kind, big } or null      kind: autumn | halloween | thanksgiving | winter | coldsnap | christmas
//
// The decorations go by football weeks, not dates: a week's go up as the last game of the week before goes final, and
// come down as its own does. Halloween, Thanksgiving and Christmas have the weeks they fall in (Christmas goes a week
// early when that's the championship's), a cold snap comes just before Christmas, a little fall before Halloween and a
// little winter after Thanksgiving. Everything else is just football.
window.WeekPlan = (() => {
  const DAY = 86400000, memo = new Map(), first = (y) => { const d = new Date(Date.UTC(y, 8, 1)); d.setUTCDate(1 + (8 - d.getUTCDay()) % 7 + 6); return d.getTime(); }; // (the Sunday after Labor Day)
  const of = (y, m, d) => Math.floor((Date.UTC(y, m, d) - (first(y) - 5 * DAY)) / (7 * DAY)) + 1; // (a week runs from its Tuesday to its Monday)
  function year(y) { if (memo.has(y)) return memo.get(y); let t = 1, n = 0; for (; ; t++) if (new Date(Date.UTC(y, 10, t)).getUTCDay() === 4 && ++n === 4) break; const v = { hal: of(y, 9, 31), tur: of(y, 10, t), xmas: Math.min(16, of(y, 11, 25)) }; memo.set(y, v); return v; }
  return (y, w) => { const p = year(y); return w === p.hal ? { kind: 'halloween', big: true } : w === p.tur ? { kind: 'thanksgiving', big: true } : w === p.xmas ? { kind: 'christmas', big: true } : w === p.xmas - 1 ? { kind: 'coldsnap', big: true } : w < p.hal && w >= p.hal - 3 ? { kind: 'autumn', big: false } : w > p.tur && w < p.xmas - 1 ? { kind: 'winter', big: false } : null; };
})();
