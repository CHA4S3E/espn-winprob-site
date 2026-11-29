// Records the News Desk's set cinematics: for every team, three short H.264
// clips rendered once from the 3D emblem scene, saved in docs/cinematics/
// (served by GitHub Pages with the rest of the site -- nothing is uploaded
// to Supabase), plus docs/cinematics/manifest.json. The desk plays these
// instead of rendering 3D live, so every device (phones included) gets the
// same full-quality look.
//
//   closeup   -- a glide across the team's emblem (used for each team's shot
//                in a matchup bumper)
//   wide      -- the stage with the team's emblem on BOTH sides; the desk
//                shows team A's left half next to team B's right half (the
//                camera moves straight down the middle, so the halves meet
//                cleanly where the two walls join)
//   champion  -- gold rim: macro sweep, low hero angle, wide
//   roll      -- the emblem spinning in to face the camera (one cut of the kickoff roll call)
//   tile      -- a square still of the emblem, straight on and centered, for the kickoff roll call and logo wall
//
// Usage (needs Playwright's Chromium and ffmpeg):
//   node scripts/render-cinematics.js            only teams whose logo changed
//   node scripts/render-cinematics.js --all      everything
//   node scripts/render-cinematics.js --team=aebd2919
//   node scripts/render-cinematics.js --tiles           just the emblem stills
//   node scripts/render-cinematics.js --roll            just the roll-call clips
//   node scripts/render-cinematics.js --rollcall        just the one-shot kickoff roll call
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const DOCS = path.join(ROOT, 'docs');
const OUT = path.join(DOCS, 'cinematics');
const SIZE = [1280, 720], RENDER = [1920, 1080], FPS = Number(process.env.CINE_FPS) || 24; // rendered at 1080p and scaled down: every edge smoothed twice
const CLIPS = { closeup: 2600, wide: 3800, champion: 6000, roll: 1400 };
const ALL = process.argv.includes('--all');
const ONLY = (process.argv.find((a) => a.startsWith('--team=')) || '').slice(7);
const TILES = process.argv.includes('--tiles'); // only re-make the emblem stills, keep the clips
const ROLL = process.argv.includes('--roll'); // only (re)make the roll-call spin-in clips
const ROLLCALL = process.argv.includes('--rollcall');
const KEYFRAMES = (process.argv.find((a) => a.startsWith('--keyframes=')) || '').slice(12); // e.g. --keyframes=2,9,20 --out=/tmp/k : stills only
const KF_OUT = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6);
const NIGHT = process.argv.includes('--night'); // only (re)make the one-shot kickoff roll call

function serve(dir) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
  const server = http.createServer((req, res) => {
    const p = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
    if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}

const PAGE = `<!doctype html><meta charset="utf-8">
<script type="importmap">{ "imports": { "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js", "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/" } }</script>
<style>html,body{margin:0;background:#000} #host{position:relative;width:${RENDER[0]}px;height:${RENDER[1]}px} .logo3d-canvas{position:absolute;inset:0;width:100%!important;height:100%!important}</style>
<div id="host"></div>
<script src="config.js"></script><script src="wp-chart.js"></script><script src="desk-logo3d.js"></script><script src="desk-world.js"></script>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const manifestPath = path.join(OUT, 'manifest.json');
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { teams: {} };
  const pagePath = path.join(DOCS, '.cine-render.html');
  fs.writeFileSync(pagePath, PAGE);
  const server = await serve(DOCS);
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'cine-'));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: RENDER[0], height: RENDER[1] } });
    page.on('pageerror', (e) => console.warn('page error:', e.message));
    await page.goto(`http://localhost:${server.address().port}/.cine-render.html?3d=full&3dsize=${RENDER[0]}x${RENDER[1]}`);
    await page.waitForFunction(() => window.Logo3D && window.WPChart);
    // Teams from the public read-only API, with the same dark-background team colors the desk uses.
    const teams = await page.evaluate(async () => {
      const { url, anonKey } = window.SUPABASE_CONFIG, H = { apikey: anonKey, Authorization: 'Bearer ' + anonKey };
      const rows = await (await fetch(`${url}/rest/v1/teams?select=id,league_id,espn_team_name,team_settings(display_name,color,emoji,logo_url)`, { headers: H })).json();
      const byLeague = {};
      for (const t of rows) { const s = Array.isArray(t.team_settings) ? t.team_settings[0] || {} : t.team_settings || {}; (byLeague[t.league_id] = byLeague[t.league_id] || []).push({ id: t.id, name: s.display_name || t.espn_team_name, color: s.color || '#1a3fa0', emoji: s.emoji || '', logoUrl: s.logo_url || '' }); }
      const out = [];
      for (const [lid, list] of Object.entries(byLeague)) { const pal = WPChart.leaguePalette(list, true); for (const t of list) out.push(Object.assign({}, t, { color: pal[t.id] || t.color, league: lid })); }
      return out;
    });
    await page.exposeFunction('saveFrame', (dir, i, dataUrl) => fs.writeFileSync(path.join(dir, String(i).padStart(4, '0') + '.jpg'), Buffer.from(dataUrl.split(',')[1], 'base64')));
    await page.evaluate(() => Logo3D.warm());
    // tile: one straight-on frame of the emblem, the camera fitted around it, cut to a centered square.
    const renderTile = async (t, id8) => {
      const url = await page.evaluate(async ({ t }) => {
        const host = document.getElementById('host'); let out = null;
        await Logo3D.play(host, { mode: 'tile', teams: [t], ms: 1000, record: { fps: 1, onFrame: (cv) => {
          const s = Math.min(cv.width, cv.height), o = document.createElement('canvas'); o.width = o.height = 512;
          const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cv, (cv.width - s) / 2, (cv.height - s) / 2, s, s, 0, 0, 512, 512); out = o.toDataURL('image/jpeg', 0.88);
        } } });
        return out;
      }, { t });
      if (!url) return undefined;
      const file = `cinematics/${id8}-tile.jpg`; fs.writeFileSync(path.join(DOCS, file), Buffer.from(url.split(',')[1], 'base64'));
      return file;
    };
    for (const t of (ROLLCALL ? [] : teams)) {
      const id8 = t.id.slice(0, 8), stamp = (/[?&]t=(\d+)/.exec(t.logoUrl) || [])[1] || t.logoUrl || t.emoji;
      const have = manifest.teams[t.id];
      if (ONLY && id8 !== ONLY) continue;
      const kinds = ROLL ? ['roll'] : Object.keys(CLIPS);
      if (ROLL && (!have || have.stamp !== stamp)) continue;
      if (TILES) { if (!have || have.stamp !== stamp) continue; have.tile = await renderTile(t, id8); console.log(`tile: ${t.name}`); fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1)); continue; }
      if (!ROLL && !ALL && !ONLY && have && have.stamp === stamp && have.color === t.color && Object.keys(CLIPS).every((k) => have[k] && fs.existsSync(path.join(DOCS, have[k])))) continue;
      console.log(`rendering ${t.name} (${id8})`);
      const entry = ROLL ? have : { name: t.name, stamp, color: t.color };
      for (const kind of kinds) {
        const ms = CLIPS[kind];
        const dir = fs.mkdtempSync(path.join(tmp, kind + '-'));
        const t0 = Date.now();
        await page.evaluate(async ({ t, kind, ms, fps, dir }) => {
          const host = document.getElementById('host');
          await Logo3D.play(host, { mode: kind, teams: [t], ms, record: { fps, onFrame: (cv, i) => window.saveFrame(dir, i, cv.toDataURL('image/jpeg', 0.95)) } });
        }, { t, kind, ms, fps: FPS, dir });
        const file = `cinematics/${id8}-${kind}.mp4`;
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg'), '-vf', `scale=${SIZE[0]}:${SIZE[1]}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(DOCS, file)]);
        fs.rmSync(dir, { recursive: true, force: true });
        entry[kind] = file;
        console.log(`  ${kind}: ${((Date.now() - t0) / 1000).toFixed(0)}s, ${(fs.statSync(path.join(DOCS, file)).size / 1e6).toFixed(2)} MB`);
      }
      if (!ROLL) entry.tile = await renderTile(t, id8);
      manifest.teams[t.id] = entry;
      manifest.size = SIZE; manifest.fps = FPS; manifest.ms = CLIPS;
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
    }
    // The kickoff roll call: one continuous shot with every team (see Logo3D's
    // rollcall mode), re-made whenever a team or logo changes. Its timeline (when
    // each emblem is centered, when each league card shows) goes in the manifest
    // so the desk can put names on screen in sync with it.
    const stampOf = (t) => (/[?&]t=(\d+)/.exec(t.logoUrl) || [])[1] || t.logoUrl || t.emoji;
    const rcStamp = teams.slice().sort((a, b) => (a.id < b.id ? -1 : 1)).map((t) => t.id.slice(0, 8) + ':' + stampOf(t) + ':' + t.color).join('|');
    // The diorama version (docs/desk-world.js) when every team has a spot in
    // scripts/world-spots.json; otherwise the studio carousel below.
    const spotsPath = path.join(ROOT, 'scripts', 'world-spots.json');
    const spotsCfg = !process.argv.includes('--studio') && fs.existsSync(spotsPath) ? JSON.parse(fs.readFileSync(spotsPath, 'utf8')) : null;
    let world = null;
    if (spotsCfg) {
      const byName = new Map(teams.map((t) => [t.name, t]));
      const build = (list) => {
        const spots = list.map((s) => ({ key: s.key, lat: s.lat, lon: s.lon, ids: s.teams.map((n) => (byName.get(n) || {}).id).filter(Boolean) }));
        const ids = spots.flatMap((s) => s.ids), ts = ids.map((id) => teams.find((t) => t.id === id));
        const league = ts[0] && ts[0].league;
        return { league, spots, teams: ts, complete: !!league && ts.every((t) => t.league === league) && teams.filter((t) => t.league === league).every((t) => ids.includes(t.id)) };
      };
      const b = build(spotsCfg.branford), n = build(spotsCfg.northeast);
      if (b.complete && n.complete && b.league !== n.league) world = { branford: b, northeast: n };
      else console.log('world roll call: not every team has a spot in scripts/world-spots.json -- using the studio version');
    }
    const cfgHash = spotsCfg ? require('crypto').createHash('md5').update(JSON.stringify(spotsCfg)).digest('hex').slice(0, 8) : 'studio';
    const rcStampAll = rcStamp + '|' + (world ? 'world:' + cfgHash : 'studio');
    if (world && KEYFRAMES) {
      const times = KEYFRAMES.split(',').map(Number), out = KF_OUT || path.join(require('os').tmpdir(), 'keyframes');
      fs.mkdirSync(out, { recursive: true });
      await page.exposeFunction('saveKey', (i, dataUrl) => fs.writeFileSync(path.join(out, `${NIGHT ? 'night' : 'day'}-${String(times[i]).padStart(5, '0')}.jpg`), Buffer.from(dataUrl.split(',')[1], 'base64')));
      const res = await page.evaluate(async ({ world, landmarks, night, times }) => {
        const geo = await (await fetch('cinematics/world-geo.json')).json();
        return DeskWorld.render(document.getElementById('host'), { geo, branford: world.branford, northeast: world.northeast, landmarks, night, keyframes: { times, onFrame: (cv, i) => window.saveKey(i, cv.toDataURL('image/jpeg', 0.92)) } });
      }, { world, landmarks: spotsCfg.landmarks || {}, night: NIGHT, times });
      console.log('keyframes saved to', out, '| total', res.total.toFixed(1) + 's', '| shots', JSON.stringify(res.shots.map((s) => +s.t0.toFixed(1))));
    } else if (world && !ONLY && !TILES && !ROLL && (ROLLCALL || ALL || !manifest.rollcall || manifest.rollcall.stamp !== rcStampAll)) {
      console.log('rendering the world roll call');
      const dir = fs.mkdtempSync(path.join(tmp, 'world-')), t0 = Date.now();
      const res = await page.evaluate(async ({ world, fps, dir, landmarks, night }) => {
        const geo = await (await fetch('cinematics/world-geo.json')).json();
        const host = document.getElementById('host');
        return DeskWorld.render(host, { geo, branford: world.branford, northeast: world.northeast, landmarks, night, record: { fps, onFrame: (cv, i) => window.saveFrame(dir, i, cv.toDataURL('image/jpeg', 0.92)) } });
      }, { world, fps: FPS, dir, landmarks: spotsCfg.landmarks || {}, night: NIGHT });
      const file = 'cinematics/rollcall.mp4';
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg'), '-vf', `scale=${SIZE[0]}:${SIZE[1]}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(DOCS, file)]);
      fs.rmSync(dir, { recursive: true, force: true });
      manifest.rollcall = { file, kind: 'world', stamp: rcStampAll, bpm: 104, trackEnd: res.trackEnd, total: res.total, slots: res.slots };
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
      console.log(`  world roll call: ${((Date.now() - t0) / 1000).toFixed(0)}s, ${(fs.statSync(path.join(DOCS, file)).size / 1e6).toFixed(2)} MB`);
    } else if (!world && !ONLY && !TILES && !ROLL && (ROLLCALL || ALL || !manifest.rollcall || manifest.rollcall.stamp !== rcStampAll)) {
      const BPM = 104, beat = 60000 / BPM, leaguesOrder = [...new Set(teams.map((t) => t.league))].sort();
      const slots = [];
      leaguesOrder.forEach((lid, row) => {
        slots.push({ kind: 'gap', league: lid, color: '#1f4fd6', d: beat * 4 });
        teams.filter((t) => t.league === lid).sort((a, b) => a.name.localeCompare(b.name)).forEach((t) => slots.push({ kind: 'team', team: t, row, d: beat * 2 }));
      });
      console.log(`rendering the roll call (${slots.length} slots)`);
      const dir = fs.mkdtempSync(path.join(tmp, 'rollcall-')), t0 = Date.now();
      const res = await page.evaluate(async ({ slots, fps, dir, finaleMs }) => {
        const host = document.getElementById('host');
        return Logo3D.play(host, { mode: 'rollcall', slots, finaleMs, holdMs: 3000, record: { fps, onFrame: (cv, i) => window.saveFrame(dir, i, cv.toDataURL('image/jpeg', 0.93)) } });
      }, { slots, fps: FPS, dir, finaleMs: beat * 8 });
      const file = 'cinematics/rollcall.mp4';
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg'), '-vf', `scale=${SIZE[0]}:${SIZE[1]}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(DOCS, file)]);
      fs.rmSync(dir, { recursive: true, force: true });
      let at = 0;
      manifest.rollcall = { file, stamp: rcStampAll, bpm: BPM, trackEnd: res.trackEnd / 1000, total: res.total / 1000,
        slots: slots.map((s) => { at += s.d; return s.kind === 'gap' ? { kind: 'gap', league: s.league, at: at / 1000 } : { kind: 'team', id: s.team.id, league: s.team.league, at: at / 1000 }; }) };
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
      console.log(`  roll call: ${((Date.now() - t0) / 1000).toFixed(0)}s, ${(fs.statSync(path.join(DOCS, file)).size / 1e6).toFixed(2)} MB`);
    }
  } finally {
    await browser.close(); server.close(); fs.rmSync(pagePath, { force: true }); fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log('done:', Object.keys(manifest.teams).length, 'teams in the manifest');
})().catch((e) => { console.error(e); process.exit(1); });
