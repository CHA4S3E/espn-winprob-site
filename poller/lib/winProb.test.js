// Minimal self-test, no framework needed. Run: node lib/winProb.test.js
const assert = require('assert');
const { normalCdf, winProbability, computeDynamicStddev, calibratedWinProbability, studentTCdf, matchupWinProbability, DEFAULT_STDDEV } = require('./winProb');

assert(Math.abs(normalCdf(-3) - 0.0013) < 0.001, 'z=-3 should be near 0');
assert(Math.abs(normalCdf(3) - 0.9987) < 0.001, 'z=3 should be near 1');
assert(Math.abs(normalCdf(0) - 0.5) < 1e-9, 'z=0 should be exactly 0.5');

assert(winProbability(120, 100, 10) > 90, 'big lead should be a heavy favorite');
assert(Math.abs(winProbability(100, 100, 10) - 50) < 1e-4, 'tied scores should be 50/50');

assert(computeDynamicStddev(200, 200) === DEFAULT_STDDEV, 'full remaining variance should equal base stddev');
assert(computeDynamicStddev(200, 2) < 5, 'little remaining variance should shrink stddev a lot');

// Student-t CDF against table values (10 degrees of freedom).
assert(Math.abs(studentTCdf(1.812, 10) - 0.95) < 0.001, 't10 95th percentile');
assert(Math.abs(studentTCdf(2.764, 10) - 0.99) < 0.001, 't10 99th percentile');
assert(Math.abs(studentTCdf(-2.764, 10) - 0.01) < 0.001, 't10 symmetry');
assert(Math.abs(studentTCdf(0, 10) - 0.5) < 1e-9, 't10 median');

// Calibrated model: symmetric, monotonic, and humbler than the raw one.
const cal = (hE, aE, hA, aA, sd) => calibratedWinProbability({ homeExpected: hE, awayExpected: aE, homeActual: hA, awayActual: aA, stddev: sd });
assert(Math.abs(cal(110, 110, 0, 0, 21) - 50) < 1e-6, 'even matchup is 50/50');
assert(Math.abs(cal(120, 100, 0, 0, 21) + cal(100, 120, 0, 0, 21) - 100) < 1e-6, 'symmetric');
assert(cal(130, 100, 0, 0, 21) > cal(120, 100, 0, 0, 21), 'bigger gap -> more likely');
assert(cal(120, 100, 0, 0, 21) < winProbability(120, 100, 21), 'start of week: less sure than the raw model');
assert(cal(120, 100, 0, 0, 21) < 70 && cal(120, 100, 0, 0, 21) > 55, 'a 20-point projected edge pregame is a modest favorite');
// Late with a big lead: very likely, but no longer "certain".
const late = cal(115, 100, 110, 96, 3);
assert(late > 95 && late < 99.9, `late 15-point lead should be ~95-99.x%, got ${late}`);
// Points already scored count fully: same projected gap, but earned already -> more confident.
assert(cal(120, 100, 60, 40, 15) > cal(120, 100, 0, 0, 15), 'real points count more than projected ones');
// Locked-in cases unchanged.
assert(matchupWinProbability({ homeExpected: 90, awayExpected: 100, homeActual: 90, awayActual: 100, allDone: true, stddev: 2 }) === 0, 'final is final');

// One side finished and behind: tiny lead is NOT 99% (week 5 2026), a big one still is.
const tiny = matchupWinProbability({ homeExpected: 133, awayExpected: 130, homeActual: 130.04, awayActual: 130.0, allDone: false, homeAllDone: false, awayAllDone: true, stddev: 1.5 });
assert(tiny > 50 && tiny < 95, `tiny lead over a finished team should be uncertain, got ${tiny}`);
const big = matchupWinProbability({ homeExpected: 133, awayExpected: 110, homeActual: 130, awayActual: 110, allDone: false, homeAllDone: false, awayAllDone: true, stddev: 1.5 });
assert(big > 99, `20-point lead over a finished team should be near-certain, got ${big}`);
const behind = matchupWinProbability({ homeExpected: 100, awayExpected: 125, homeActual: 100, awayActual: 120, allDone: false, homeAllDone: true, awayAllDone: false, stddev: 3 });
assert(behind < 1, `finished and 20 behind should be near zero, got ${behind}`);

// Players in progress keep scoring at their projected rate.
{
  const { playerExpected } = require('./winProb');
  const pl = (actual, proj) => ({ proTeamAbbrev: 'BUF', stats: [{ statSourceId: 0, appliedTotal: actual }, { statSourceId: 1, appliedTotal: proj }] });
  const half = { BUF: { state: 'in', remainingFraction: 0.5 } };
  assert(Math.abs(playerExpected(pl(8, 16), half).expected - 16) < 1e-9, 'on pace at halftime -> finishes at his projection');
  assert(Math.abs(playerExpected(pl(20, 16), half).expected - 28) < 1e-9, 'ahead of projection still has half a game left to add');
  assert(Math.abs(playerExpected(pl(2, 16), half).expected - 10) < 1e-9, 'behind: points so far plus the rest of the game at his rate');
  assert(playerExpected(pl(0, 16), { BUF: { state: 'pre', remainingFraction: 1 } }).expected === 16, 'before kickoff: the projection');
  assert(playerExpected(pl(21, 16), { BUF: { state: 'post' } }).expected === 21, 'finished: what he scored');
}

// 1) An Out pregame starter counts as his best healthy bench replacement (win % only).
{
  const { teamExpected } = require('./winProb');
  const pl = (id, pos, proj, extra) => Object.assign({ id, defaultPositionId: pos, proTeamAbbrev: 'BUF', eligibleSlots: pos === 2 ? [2, 23, 20] : [4, 23, 20], stats: [{ statSourceId: 0, appliedTotal: 0 }, { statSourceId: 1, appliedTotal: proj }] }, extra);
  const pre = { BUF: { state: 'pre', remainingFraction: 1 } };
  const roster = [
    { lineupSlotId: 2, playerPoolEntry: { player: pl(1, 2, 0, { injuryStatus: 'OUT' }) } }, // RB starter ruled Out (ESPN projects 0)
    { lineupSlotId: 4, playerPoolEntry: { player: pl(2, 3, 14) } },
    { lineupSlotId: 20, playerPoolEntry: { player: pl(3, 2, 11) } }, // healthy bench RB
    { lineupSlotId: 20, playerPoolEntry: { player: pl(4, 2, 15, { injuryStatus: 'OUT' }) } }, // hurt bench RB: not a candidate
  ];
  const r = teamExpected(roster, pre);
  assert(r.expected === 14, 'stored expected unchanged (the Out starter counts 0)');
  assert(r.modelExpected === 25 && r.replacedOut === 1, `win % uses the healthy bench RB: got ${r.modelExpected}`);
}
// 2) A player ruled out during his game adds nothing more.
{
  const { playerExpected } = require('./winProb');
  const p = { proTeamAbbrev: 'BUF', injuryStatus: 'OUT', stats: [{ statSourceId: 0, appliedTotal: 6 }, { statSourceId: 1, appliedTotal: 16 }] };
  const r = playerExpected(p, { BUF: { state: 'in', remainingFraction: 0.6 } });
  assert(r.expected === 6 && r.remainingFraction === 0, 'left the game hurt: what he has so far');
}
// 3) A kicker left counts for much less uncertainty than a WR1 left.
{
  const { playerVariance, computeDynamicStddev } = require('./winProb');
  const wr = playerVariance({ defaultPositionId: 3, stats: [{ statSourceId: 1, appliedTotal: 18 }] });
  const k = playerVariance({ defaultPositionId: 5, stats: [{ statSourceId: 1, appliedTotal: 8 }] });
  assert(wr > 5 * k, 'WR1 swings far more than a kicker');
  const base = { totalPlayersBoth: 2, remainingPlayerEquivalentsBoth: 1, varianceTotalBoth: wr + k };
  const kLeft = computeDynamicStddev(100, 8, DEFAULT_STDDEV, Object.assign({ varianceLeftBoth: k }, base));
  const wrLeft = computeDynamicStddev(100, 18, DEFAULT_STDDEV, Object.assign({ varianceLeftBoth: wr }, base));
  assert(wrLeft > kLeft * 1.8, `more uncertainty with the WR1 left (${wrLeft.toFixed(2)} vs ${kLeft.toFixed(2)})`);
}

console.log('All winProb tests passed.');
