// Minimal self-test, no framework needed. Run: node lib/multiweek.test.js
const assert = require('assert');
const { periodForWeek, carryIn, rostersPresent, singleWeeks } = require('./multiweek');

const periods = { 14: [14], 15: [15], 16: [16, 17] };
assert.deepStrictEqual(periodForWeek(periods, 15), { periodId: 15, weeks: [15] });
assert.deepStrictEqual(periodForWeek(periods, 17), { periodId: 16, weeks: [16, 17] });
assert.deepStrictEqual(periodForWeek(periods, 16), { periodId: 16, weeks: [16, 17] });
assert.strictEqual(periodForWeek(periods, 18), null);
assert.strictEqual(periodForWeek(null, 17), null);

// Week 17 of a 16-17 final: week 16's points carry in.
assert.strictEqual(carryIn({ pointsByScoringPeriod: { 16: 121.4, 17: 12 } }, [16, 17], 17, 0), 121.4);
assert.strictEqual(carryIn({ pointsByScoringPeriod: { '16': 99.5 } }, [16, 17], 17, 0), 99.5);
// Missing from ESPN: use the fallback (last saved final from week 16).
assert.strictEqual(carryIn({}, [16, 17], 17, 118.2), 118.2);
// First week of the period, or a one-week period: nothing to carry.
assert.strictEqual(carryIn({ pointsByScoringPeriod: { 16: 50 } }, [16, 17], 16, 0), 0);
assert.strictEqual(carryIn({}, [15], 15, 77), 0);

const side = (n) => ({ rosterForCurrentScoringPeriod: { entries: new Array(n).fill({}) } });
assert.strictEqual(rostersPresent([{ home: side(9), away: side(9) }]), true);
assert.strictEqual(rostersPresent([{ home: side(9), away: side(0) }]), false);
assert.strictEqual(rostersPresent([{ home: side(9), away: {} }]), false);

console.log('All multiweek tests passed.');

// Single weeks out of a two-week total: week 17 loses week 16's points, week 16 counts as finished.
{
  const row = (week, team_id, matchup_id, actual_score, all_starters_done, pre) => ({ year: 2026, week, team_id, matchup_id, actual_score, all_starters_done, expected_score: actual_score, pregame_expected_score: pre, ts: `2026-12-${week}T00:00:00Z` });
  const out = singleWeeks([row(16, 'a', 80, 118.4, false, 110), row(16, 'b', 80, 101.2, false, 105), row(17, 'a', 80, 230.4, true, 228), row(17, 'b', 80, 221.2, true, 206)]);
  assert.ok(Math.abs(out[2].actual_score - 112) < 1e-9 && Math.abs(out[2].pregame_expected_score - 109.6) < 1e-9 && out[2].banked === 118.4);
  assert.strictEqual(out[0].all_starters_done, true);
  // the same two teams in back-to-back ordinary weeks: left alone
  const plain = [row(10, 'a', 1, 100, true, 110), row(10, 'b', 1, 90, true, 105), row(11, 'a', 7, 130, true, 112), row(11, 'b', 7, 120, true, 106)];
  assert.strictEqual(singleWeeks(plain), plain);
}
console.log('multiweek single weeks: ok');
