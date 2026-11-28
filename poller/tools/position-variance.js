// Refit POSITION_CV in lib/winProb.js from saved lineups: for every starter
// in a finished week, how far his score landed from his projection, by
// position. Prints each position's spread as a share of the projection
// (the coefficient of variation the model uses) next to the current value.
//
//   node tools/position-variance.js
//
// Uses the site's public read key (docs/config.js). Only weeks where every
// starter's game is over count. A few weeks of data give a rough number;
// a season gives a solid one.
const fs = require('fs');
const path = require('path');
const { POSITION_CV } = require('../lib/winProb');

const src = fs.readFileSync(path.join(__dirname, '../../docs/config.js'), 'utf8');
const url = /url:\s*'([^']+)'/.exec(src)[1], key = /anonKey:\s*'([^']+)'/.exec(src)[1];

(async () => {
  const res = await fetch(`${url}/rest/v1/lineups?select=year,week,players`, { headers: { apikey: key, Authorization: 'Bearer ' + key } });
  const rows = await res.json();
  const by = {}; let weeks = new Set();
  for (const r of rows) {
    const starters = (r.players || []).filter((p) => !p.bench);
    if (!starters.length || starters.some((p) => p.g !== 'post' && p.g !== 'bye')) continue; // week not finished for this team
    weeks.add(r.year + '-' + r.week);
    for (const p of starters) {
      if (!(p.proj > 0.5) || p.g === 'bye') continue;
      (by[p.pos] = by[p.pos] || []).push({ proj: p.proj, pts: p.pts });
    }
  }
  console.log(`finished team-weeks from ${weeks.size} week(s): ${[...weeks].join(', ') || 'none yet'}`);
  for (const [pos, list] of Object.entries(by).sort()) {
    const n = list.length, meanProj = list.reduce((a, x) => a + x.proj, 0) / n;
    const bias = list.reduce((a, x) => a + (x.pts - x.proj), 0) / n;
    const sd = Math.sqrt(list.reduce((a, x) => a + (x.pts - x.proj - bias) ** 2, 0) / Math.max(1, n - 1));
    console.log(`${pos.padEnd(4)} n=${String(n).padStart(4)}  avg projection ${meanProj.toFixed(1)}  avg miss ${bias >= 0 ? '+' : ''}${bias.toFixed(1)}  spread ${sd.toFixed(1)}  -> CV ${(sd / meanProj).toFixed(2)}  (model uses ${POSITION_CV[pos === 'D/ST' ? 'DST' : pos] ?? '-'})`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
