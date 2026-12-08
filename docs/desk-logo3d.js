// desk-logo3d.js -- 3D metallic team-logo cinematics for the News Desk.
//
// Each team's logo becomes a sculpted emblem, the way TV graphics packages do
// it: every color region of the logo is raised with rounded edges (a relief
// generated from the logo image itself), finished as glossy enamel, and set
// into a single polished chrome rim that follows the outline. Logos on a
// solid square background become a rounded chrome-rimmed badge.
//
// The set stays quiet so the emblem is the star: two angled walls in each
// team's color with faint facets and a softly glowing plus-sign grid, a soft
// top-left glow, and a dark glossy floor that reflects it all.
//
//   Logo3D.warm()              -> builds the renderer and stage ahead of time (call when idle)
//   Logo3D.prepare(teams)      -> traces and builds those teams' emblems ahead of time
//   await Logo3D.play(hostEl, { mode: 'single' | 'versus' | 'champion', teams: [{ id, name, color, logoUrl, emoji }], ms })
//   Logo3D.supported()         -> false where WebGL isn't available (callers keep the flat look)
//
// Everything heavy (loading Three.js, building the renderer, compiling
// shaders, tracing logos) happens once, in small pieces while the page is
// idle, and is reused. Nothing renders except during a cinematic.
(function () {
  'use strict';
  let libs = null;
  async function loadLibs() {
    if (libs) return libs;
    const [THREE, { RoomEnvironment }, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { toCreasedNormals }] = await Promise.all([
      import('three'),
      import('three/addons/environments/RoomEnvironment.js'),
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/utils/BufferGeometryUtils.js'),
    ]);
    libs = { THREE, RoomEnvironment, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, toCreasedNormals };
    return libs;
  }
  let canGL = null;
  function supported() {
    if (tierName === 'off') return false;
    if (canGL !== null) return canGL;
    try { const c = document.createElement('canvas'); canGL = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { canGL = false; }
    return canGL;
  }
  // ---------------------------------------------------------------- quality tiers
  // full: TVs and computers (unchanged look). lite: phones and low-memory
  // devices -- about a quarter of the pixels (the browser scales the canvas
  // up), no bloom buffers (the glow and plus grid are drawn as light, so
  // they still glow), lighter metal materials, half-size logo textures, and
  // only the logos about to be shown are kept (at most 4). off: flat logos.
  //
  // Crash safety: a phone browser kills a tab that uses too much graphics
  // memory and reloads it. A flag is saved while the 3D is building or
  // playing and cleared on a normal exit (pagehide); if the page starts with
  // the flag still set, the last attempt died, so it drops a tier (full ->
  // lite -> off) and remembers that on this device. A lost WebGL context or
  // a cinematic running too slowly also drop a tier.
  // ?3d=full|lite|off in the URL forces one (and isn't remembered).
  const TIERS = {
    full: { W: 1920, H: 1080, aa: true, bloom: true, physical: true, tex: 1024, bevel: 4, curve: 6, keep: Infinity, preloadAll: true },
    lite: { W: 1024, H: 576, aa: false, bloom: false, physical: false, tex: 256, bevel: 2, curve: 4, keep: 4, preloadAll: false },
  };
  const STORE = 'winProbDesk3D';
  const readStore = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { return {}; } };
  const writeStore = (o) => { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) { /* private mode */ } };
  const forced = (() => { const q = new URLSearchParams(location.search).get('3d'); return q === 'full' || q === 'lite' || q === 'off' ? q : null; })();
  const lower = (t) => (t === 'full' ? 'lite' : 'off');
  let tierName = (() => {
    if (forced) return forced;
    const st = readStore();
    if (st.busy) { st.tier = lower(st.tier || defaultTier()); st.busy = false; writeStore(st); console.warn('3D logos: the last attempt did not finish, using', st.tier); }
    return st.tier || defaultTier();
  })();
  function defaultTier() {
    const phone = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent || '');
    const lowMem = navigator.deviceMemory && navigator.deviceMemory <= 4;
    return phone || lowMem ? 'lite' : 'full';
  }
  function setBusy(on) { if (forced) return; const st = readStore(); st.tier = tierName; st.busy = on; writeStore(st); }
  function downgrade(why) {
    if (forced || tierName === 'off') return;
    tierName = lower(tierName);
    const st = readStore(); st.tier = tierName; st.busy = false; writeStore(st);
    console.warn('3D logos:', why, '-> now', tierName);
  }
  addEventListener('pagehide', () => { const st = readStore(); if (st.busy) { st.busy = false; writeStore(st); } });
  // ?3dsize=1280x720 renders at that size (used when recording the set cinematics).
  const sizeQ = (/^(\d{3,4})x(\d{3,4})$/.exec(new URLSearchParams(location.search).get('3dsize') || '') || []).slice(1).map(Number);
  const T = () => { const t = TIERS[tierName] || TIERS.lite; return sizeQ.length ? Object.assign({}, t, { W: sizeQ[0], H: sizeQ[1] }) : t; };

  // Wait for a quiet moment so building things never interrupts an animation.
  const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 1500 }) : setTimeout(r, 60)));

  // ---------------------------------------------------------------- logo -> outline
  const N = 384; // trace resolution (fine enough that outlines don't wobble)
  function loadImage(src) {
    return new Promise((res) => { if (!src) return res(null); const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); im.src = src; setTimeout(() => res(null), 7000); });
  }
  // The logo art at 1024px. Logos are stored at 200px, so it's upscaled as
  // smoothly as possible and then lightly sharpened (unsharp mask) so lettering
  // and outlines read crisp instead of soft.
  async function logoCanvas(team) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
    x.scale(2, 2); // drawn in 512 coordinates
    const img = await loadImage(team.logoUrl);
    if (img) { const k = Math.min(480 / img.width, 480 / img.height), w = img.width * k, h = img.height * k; x.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h); }
    else if (team.emoji) { x.font = '400px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(team.emoji, 256, 280); }
    else { // initials badge
      x.fillStyle = team.color || '#3355aa'; x.beginPath(); x.arc(256, 256, 230, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.font = '800 200px Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(team.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(), 256, 266);
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    cv._fromImage = !!img; // finished per look in emblem(): sharpen (bold logos only) + smooth edge
    return cv;
  }
  // The cut-out edge of a stretched 200px logo is a row of little scallops
  // (one per original pixel). Blur the transparency about half an original
  // pixel and then tighten it again: the edge becomes a smooth, crisp curve.
  function smoothEdge(x, S) {
    const im = x.getImageData(0, 0, S, S), d = im.data, a = new Float32Array(S * S), t = new Float32Array(S * S), r = 3;
    for (let i = 0; i < S * S; i++) a[i] = d[i * 4 + 3];
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < S; y++) { let acc = 0; for (let k = -r; k <= r; k++) acc += a[y * S + Math.min(S - 1, Math.max(0, k))]; for (let xx = 0; xx < S; xx++) { t[y * S + xx] = acc / (2 * r + 1); acc += a[y * S + Math.min(S - 1, xx + r + 1)] - a[y * S + Math.max(0, xx - r)]; } }
      for (let xx = 0; xx < S; xx++) { let acc = 0; for (let k = -r; k <= r; k++) acc += t[Math.min(S - 1, Math.max(0, k)) * S + xx]; for (let y = 0; y < S; y++) { a[y * S + xx] = acc / (2 * r + 1); acc += t[Math.min(S - 1, y + r + 1) * S + xx] - t[Math.max(0, y - r) * S + xx]; } }
    }
    for (let i = 0; i < S * S; i++) { const u = Math.min(1, Math.max(0, (a[i] / 255 - 0.35) / 0.3)); d[i * 4 + 3] = Math.round(255 * u * u * (3 - 2 * u)); }
    x.putImageData(im, 0, 0);
  }
  function sharpen(x, S, amount) {
    const im = x.getImageData(0, 0, S, S), d = im.data, b = new Float32Array(S * S * 3), t = new Float32Array(S * S * 3), r = 2;
    for (let y = 0; y < S; y++) for (let c = 0; c < 3; c++) { let acc = 0; for (let k = -r; k <= r; k++) acc += d[(y * S + Math.min(S - 1, Math.max(0, k))) * 4 + c]; for (let xx = 0; xx < S; xx++) { t[(y * S + xx) * 3 + c] = acc / (2 * r + 1); acc += d[(y * S + Math.min(S - 1, xx + r + 1)) * 4 + c] - d[(y * S + Math.max(0, xx - r)) * 4 + c]; } }
    for (let xx = 0; xx < S; xx++) for (let c = 0; c < 3; c++) { let acc = 0; for (let k = -r; k <= r; k++) acc += t[(Math.min(S - 1, Math.max(0, k)) * S + xx) * 3 + c]; for (let y = 0; y < S; y++) { b[(y * S + xx) * 3 + c] = acc / (2 * r + 1); acc += t[(Math.min(S - 1, y + r + 1) * S + xx) * 3 + c] - t[(Math.max(0, y - r) * S + xx) * 3 + c]; } }
    for (let i = 0; i < S * S; i++) for (let c = 0; c < 3; c++) { const v = d[i * 4 + c] + amount * (d[i * 4 + c] - b[i * 3 + c]); d[i * 4 + c] = v < 0 ? 0 : v > 255 ? 255 : v; }
    x.putImageData(im, 0, 0);
  }
  // Binary mask at N x N from alpha; if the logo has no transparent border (a square photo/badge) use a rounded square.
  function mask(cv) {
    const s = document.createElement('canvas'); s.width = s.height = N; const x = s.getContext('2d', { willReadFrequently: true });
    x.drawImage(cv, 0, 0, N, N);
    const d = x.getImageData(0, 0, N, N).data, m = new Uint8Array(N * N);
    let opaqueEdge = 0, edge = 0;
    for (let i = 0; i < N * N; i++) {
      m[i] = d[i * 4 + 3] > 60 ? 1 : 0;
      const px = i % N, py = (i / N) | 0;
      if (px < 6 || py < 6 || px > N - 7 || py > N - 7) { edge++; if (m[i]) opaqueEdge++; }
    }
    if (opaqueEdge / edge > 0.6) return { m: null, square: true };
    // Close tiny gaps so the outline is one solid piece: dilate twice.
    let cur = m;
    for (let k = 0; k < 4; k++) {
      const nx = new Uint8Array(N * N);
      for (let y = 1; y < N - 1; y++) for (let x2 = 1; x2 < N - 1; x2++) { const i = y * N + x2; nx[i] = cur[i] | cur[i - 1] | cur[i + 1] | cur[i - N] | cur[i + N]; }
      cur = nx;
    }
    return { m: cur, square: false };
  }
  function erode(m, k) {
    let cur = m;
    for (let r = 0; r < k; r++) {
      const nx = new Uint8Array(N * N);
      for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; nx[i] = cur[i] & cur[i - 1] & cur[i + 1] & cur[i - N] & cur[i + N] & cur[i - N - 1] & cur[i - N + 1] & cur[i + N - 1] & cur[i + N + 1]; }
      cur = nx;
    }
    return cur;
  }
  function dilate(m, k) {
    let cur = m;
    for (let r = 0; r < k; r++) {
      const nx = new Uint8Array(N * N);
      for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; nx[i] = cur[i] | cur[i - 1] | cur[i + 1] | cur[i - N] | cur[i + N] | cur[i - N - 1] | cur[i - N + 1] | cur[i + N - 1] | cur[i + N + 1]; }
      cur = nx;
    }
    return cur;
  }
  // ---------------------------------------------------------------- per-logo design
  // Not every logo should be sculpted the same way. Four looks:
  //   emblem -- bold flat logos (solid color blocks with clean outlines): every
  //             color area is raised with a sharp chiseled bevel, like a
  //             TV-package logo.
  //   badge  -- a strong shape with lots of fine drawing inside: simplified to
  //             fewer colors with stronger cleanup, so only the big shapes get
  //             chiseled and beards / palm leaves / fur don't make artifacts.
  //   art    -- painted cartoons: artwork untouched, a crisp chiseled edge
  //             around the outline and a flat glossy face (a hard enamel badge).
  //   photo  -- photos: a round medallion, photo flat under glass.
  const LOOKS = {
    // k: how many main colors the logo is simplified to before finding its
    // shapes; clean: stray-pixel cleanup radius; minArea: specks smaller than
    // this share of the logo never get an edge; bevel: chisel width.
    emblem: { sharpen: 0.55, colorEdges: true, k: 8, merge: 70, clean: 2, minArea: 0.0012, bevel: 0.012, faceMetal: 0.3, rough: 0.3, coat: 0.8 },
    badge: { sharpen: 0.45, colorEdges: true, k: 6, merge: 85, clean: 3, minArea: 0.004, bevel: 0.012, faceMetal: 0.22, rough: 0.3, coat: 0.85 },
    art: { soften: 2.2, colorEdges: false, bevel: 0.02, faceMetal: 0.06, rough: 0.3, coat: 1 },
    photo: { soften: 1.6, colorEdges: false, bevel: 0.01, faceMetal: 0, rough: 0.45, coat: 1, circle: true },
  };
  // Reviewed one by one (Nov 2026). Keyed by team id and the logo's upload
  // stamp, so a newly uploaded logo falls back to the automatic guess below.
  const DESIGN = {
    aebd2919: ['emblem', '1790200135794'], // Joe Buck Yourself: flat bull head
    edc07345: ['emblem', '1790200220574'], // Stony Creek Gunners: flat cannon + lettering
    '8c5ba255': ['emblem', '1790199761917'], // Just End The Season: flat helmet
    '05d9258f': ['emblem', '1790198673494'], // Gary and the Conquerors: flat helmet
    '79cf7a97': ['emblem', '1790208073170'], // Abby's Aqua Army: flat helmet
    ba590964: ['emblem', '1790208470902'], // Megatron's Army: flat player
    d1646220: ['emblem', '1790208241619'], // Jason's Scary Team: flat mask
    '073f8314': ['emblem', '1790201266056'], // Bababooey: flat snowman helmet
    '55c0d10f': ['emblem', '1790198426449'], // The All-Star Aces: bold badge
    '1795509a': ['emblem', '1790208309093', { core: 6 }], // Branford Blast: comic BOOM burst -- the outline hugs the lettering and burst, not the thin rays
    fbde0d2f: ['badge', '1790198897054'], // Raiderz: detailed viking illustration in a shield
    db198b3c: ['badge', '1790200423731'], // Branford Crabs: badge with a detailed beach scene
    dc7c7d80: ['badge', '1790198316830'], // The Howling Hurricanes: shaded football + swirl
    '2da5771f': ['badge', '1790207552672'], // Chase's Crusaders: lettering over crossed swords
    '14ea4df2': ['badge', '1790208030365'], // Eff's Ball Saxs: fuzzy footballs + lettering
    '352d6490': ['art', '1790201129464'], // Lady and the Champs: painted cartoon dog
    '5ec4a999': ['art', '1790200545904'], // Jamie's Finest Team: cartoon cat
    b1369e7b: ['art', '1790208287602'], // Brittany's Ball Stealers: cartoon burger
    '35d9e167': ['art', '1790208410581'], // Little Jommy and the Jackasses: painted bird
    '6056e782': ['art', '1790208342224', { circle: true }], // Tina's Touchdown: cartoon in a circle
    '13fb241e': ['photo', '1790198997717'], // The Oscar Dynasty: photo in a circle
    e62a85d6: ['photo', '1790208149331'], // Sasa's Stormtroopers: R2-D2 render in a circle
  };
  // A new logo nobody has reviewed: guess from its colors and shape.
  function guessLook(cv) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data, cols = new Set(); let n = 0, x0 = 64, y0 = 64, x1 = 0, y1 = 0;
    for (let i = 0; i < 64 * 64; i++) if (d[i * 4 + 3] > 128) { n++; cols.add((d[i * 4] >> 4) << 8 | (d[i * 4 + 1] >> 4) << 4 | d[i * 4 + 2] >> 4); const px = i % 64, py = (i / 64) | 0; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, fill = n / Math.max(1, w * h), round = Math.abs(w / h - 1) < 0.06 && Math.abs(fill - 0.785) < 0.04;
    if (round) return cols.size > 140 ? 'photo' : 'art';
    if (cols.size < 110 && fill < 0.72) return 'emblem';
    return 'badge';
  }
  function lookFor(team, cv) {
    const id8 = String(team.id || '').slice(0, 8), entry = DESIGN[id8];
    const name = entry && String(team.logoUrl || '').includes(entry[1]) ? entry[0] : guessLook(cv);
    return Object.assign({ name }, LOOKS[name], entry && entry[2]);
  }

  // Relief: every color region of the logo becomes a raised, rounded piece.
  // Region borders (a clear color change, or the logo's edge) are found, a
  // distance-from-border is computed (two-pass chamfer), and height rises
  // over a short bevel and flattens on top -- then turned into a normal map
  // so the lighting rolls over each shape and dips into the grooves between.
  // Exact Euclidean distance to the nearest edge pixel (Felzenszwalb &
  // Huttenlocher, two 1-D passes). The quick 8-direction approximation it
  // replaces made the bevel's angle jump in steps along curves -- on shiny
  // metal every step showed up as a little stripe ("teeth" along edges).
  function edt(dist, S) {
    const f = new Float64Array(S), dOut = new Float64Array(S), v = new Int32Array(S), z = new Float64Array(S + 1), INF = 1e20;
    const pass = (get, set) => {
      for (let q = 0; q < S; q++) f[q] = get(q);
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < S; q++) {
        let sx = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (sx <= z[k]) { k--; sx = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
        k++; v[k] = q; z[k] = sx; z[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < S; q++) { while (z[k + 1] < q) k++; dOut[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; set(q, dOut[q]); }
    };
    for (let i = 0; i < S * S; i++) dist[i] = dist[i] ? 1e12 : 0; // squared distances
    for (let x = 0; x < S; x++) pass((q) => dist[q * S + x], (q, val) => { dist[q * S + x] = val; });
    for (let y = 0; y < S; y++) pass((q) => dist[y * S + q], (q, val) => { dist[y * S + q] = val; });
    for (let i = 0; i < S * S; i++) dist[i] = Math.sqrt(dist[i]);
    return dist;
  }
  function chamfer(dist, S) {
    const D = Math.SQRT2;
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) { const i = y * S + xx; let v = dist[i]; if (!v) continue;
      if (xx > 0) v = Math.min(v, dist[i - 1] + 1); if (y > 0) { v = Math.min(v, dist[i - S] + 1); if (xx > 0) v = Math.min(v, dist[i - S - 1] + D); if (xx < S - 1) v = Math.min(v, dist[i - S + 1] + D); } dist[i] = v; }
    for (let y = S - 1; y >= 0; y--) for (let xx = S - 1; xx >= 0; xx--) { const i = y * S + xx; let v = dist[i]; if (!v) continue;
      if (xx < S - 1) v = Math.min(v, dist[i + 1] + 1); if (y < S - 1) { v = Math.min(v, dist[i + S] + 1); if (xx < S - 1) v = Math.min(v, dist[i + S + 1] + D); if (xx > 0) v = Math.min(v, dist[i + S - 1] + D); } dist[i] = v; }
    return dist;
  }
  // Sharp relief without artifacts. The logo is simplified to its k main
  // colors (k-means), stray pixels are cleaned up (a majority filter), and
  // regions smaller than minArea are ignored -- so edges only form where real
  // shapes meet. Each shape then rises on a straight chiseled bevel to a flat
  // top (no rounding, no blur beyond 1px anti-aliasing), like cut metal.
  function reliefNormal(cv, S, look) {
    const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    // The art is a 200px original stretched ~5x: split into regions as-is, every
    // boundary traces each original pixel as a little scallop (a sawtooth edge).
    // Softening by about half an original pixel first makes the boundaries
    // smooth curves. (Only for finding shapes; the visible art stays sharp.)
    if ('filter' in x) x.filter = `blur(${(S / 200 * 0.55).toFixed(2)}px)`;
    x.drawImage(cv, 0, 0, S, S);
    x.filter = 'none';
    const d = x.getImageData(0, 0, S, S).data, n = S * S, INF = 1e6;
    const opaque = (i) => d[i * 4 + 3] >= 128;
    let lab = null;
    if (look.colorEdges) {
      // k-means on a sample of opaque pixels
      const samp = []; for (let i = 0; i < n; i += 7) if (opaque(i)) samp.push(i);
      const K = Math.min(look.k, Math.max(2, samp.length));
      samp.sort((a, b) => (d[a * 4] + d[a * 4 + 1] + d[a * 4 + 2]) - (d[b * 4] + d[b * 4 + 1] + d[b * 4 + 2]));
      let cen = Array.from({ length: K }, (_, q) => { const p = samp[Math.floor((q + 0.5) / K * samp.length)]; return [d[p * 4], d[p * 4 + 1], d[p * 4 + 2]]; });
      const near = (p) => { let best = 0, bd = Infinity; for (let q = 0; q < cen.length; q++) { const a = d[p * 4] - cen[q][0], b = d[p * 4 + 1] - cen[q][1], e = d[p * 4 + 2] - cen[q][2], v = a * a + b * b + e * e; if (v < bd) { bd = v; best = q; } } return best; };
      for (let it = 0; it < 8; it++) {
        const sum = cen.map(() => [0, 0, 0, 0]);
        for (const p of samp) { const q = near(p), z = sum[q]; z[0] += d[p * 4]; z[1] += d[p * 4 + 1]; z[2] += d[p * 4 + 2]; z[3]++; }
        cen = cen.map((cc, q) => (sum[q][3] ? [sum[q][0] / sum[q][3], sum[q][1] / sum[q][3], sum[q][2] / sum[q][3]] : cc));
      }
      // Shades of one color (a gradient, light shading) are one region: merge
      // centers closer than look.merge, so no seam is drawn through them.
      const root = cen.map((_, q) => q), find = (q) => (root[q] === q ? q : (root[q] = find(root[q])));
      for (let a = 0; a < cen.length; a++) for (let b = a + 1; b < cen.length; b++) {
        const dr = cen[a][0] - cen[b][0], dg = cen[a][1] - cen[b][1], db = cen[a][2] - cen[b][2];
        if (Math.sqrt(dr * dr + dg * dg + db * db) < look.merge) root[find(b)] = find(a);
      }
      lab = new Int16Array(n); for (let i = 0; i < n; i++) lab[i] = opaque(i) ? find(near(i)) : -1;
      // majority filter: each pixel takes the most common color label around it
      const r = Math.max(1, Math.round(look.clean * S / 256)), out = new Int16Array(n), cnt = new Int32Array(K);
      const col = (xx, y0, y1, sign) => { if (xx < 0 || xx >= S) return; for (let yy = y0; yy <= y1; yy++) { const v = lab[yy * S + xx]; if (v >= 0) cnt[v] += sign; } };
      for (let y = 0; y < S; y++) {
        const y0 = Math.max(0, y - r), y1 = Math.min(S - 1, y + r);
        cnt.fill(0); for (let xx = 0; xx <= r; xx++) col(xx, y0, y1, 1); // sliding window along the row
        for (let xx = 0; xx < S; xx++) {
          const i = y * S + xx;
          if (lab[i] < 0) out[i] = -1;
          else { let best = lab[i]; for (let q = 0; q < K; q++) if (cnt[q] > cnt[best]) best = q; out[i] = best; }
          col(xx + r + 1, y0, y1, 1); col(xx - r, y0, y1, -1);
        }
      }
      lab = out;
      // connected regions; tiny ones never get an edge
      const comp = new Int32Array(n).fill(-1), size = []; const stack = [];
      for (let i = 0; i < n; i++) {
        if (lab[i] < 0 || comp[i] >= 0) continue;
        const id = size.length; let sz = 0; comp[i] = id; stack.push(i);
        while (stack.length) { const p = stack.pop(); sz++; const px = p % S;
          for (const q of [p - 1, p + 1, p - S, p + S]) { if (q < 0 || q >= n || (q === p - 1 && px === 0) || (q === p + 1 && px === S - 1)) continue; if (comp[q] < 0 && lab[q] === lab[p]) { comp[q] = id; stack.push(q); } } }
        size.push(sz);
      }
      const minPx = look.minArea * n;
      lab.big = (i) => size[comp[i]] >= minPx;
    }
    const dist = new Float32Array(n);
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
      const i = y * S + xx;
      if (!opaque(i)) { dist[i] = 0; continue; }
      let edge = xx === 0 || y === 0 || xx === S - 1 || y === S - 1;
      if (!edge) for (const j of [i - 1, i + 1, i - S, i + S]) {
        if (!opaque(j)) { edge = true; break; }
        if (lab && lab[j] !== lab[i] && lab.big(i) && lab.big(j)) { edge = true; break; }
      }
      dist[i] = edge ? 0 : INF;
    }
    edt(dist, S);
    const R = Math.max(2, S * look.bevel), h = new Float32Array(n);
    for (let i = 0; i < n; i++) h[i] = Math.min(1, dist[i] / R); // straight chisel up to a flat top
    // The edges are measured from a pixel staircase, so right next to an edge
    // the bevel's angle wobbles with every stair step (stripes on shiny metal).
    // A small near-Gaussian smoothing (three box passes of ~S/512 px) averages
    // the steps out; the chisel itself stays crisp.
    const tmp = new Float32Array(n), br = Math.max(1, Math.round(S / 512));
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < S; y++) { let acc = 0; for (let k = -br; k <= br; k++) acc += h[y * S + Math.min(S - 1, Math.max(0, k))]; for (let xx = 0; xx < S; xx++) { tmp[y * S + xx] = acc / (2 * br + 1); acc += h[y * S + Math.min(S - 1, xx + br + 1)] - h[y * S + Math.max(0, xx - br)]; } }
      for (let xx = 0; xx < S; xx++) { let acc = 0; for (let k = -br; k <= br; k++) acc += tmp[Math.min(S - 1, Math.max(0, k)) * S + xx]; for (let y = 0; y < S; y++) { h[y * S + xx] = acc / (2 * br + 1); acc += tmp[Math.min(S - 1, y + br + 1) * S + xx] - tmp[Math.max(0, y - br) * S + xx]; } }
    }
    const out = x.createImageData(S, S), o = out.data, str = R * 0.9; // ~42 degree bevel
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
      const i = y * S + xx;
      const dx = (h[xx < S - 1 ? i + 1 : i] - h[xx > 0 ? i - 1 : i]) / 2, dy = (h[y < S - 1 ? i + S : i] - h[y > 0 ? i - S : i]) / 2;
      let nx = -dx * str, ny = dy * str, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      o[i * 4] = (nx * 0.5 + 0.5) * 255; o[i * 4 + 1] = (ny * 0.5 + 0.5) * 255; o[i * 4 + 2] = (nz * 0.5 + 0.5) * 255; o[i * 4 + 3] = 255;
    }
    x.putImageData(out, 0, 0);
    return c;
  }
  // Largest outer contour (Moore-neighbour trace), simplified (Ramer-Douglas-Peucker).
  function contour(m) {
    const at = (x, y) => (x >= 0 && y >= 0 && x < N && y < N ? m[y * N + x] : 0);
    const seen = new Uint8Array(N * N); let best = null;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (!at(x, y) || at(x - 1, y)) continue; const key = y * N + x; if (seen[key]) continue;
      const pts = []; let cx = x, cy = y, dir = 0; const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
      for (let step = 0; step < N * N * 2; step++) {
        pts.push([cx, cy]); seen[cy * N + cx] = 1;
        let found = false;
        for (let k = 0; k < 8; k++) { const d = (dir + 6 + k) % 8, nx = cx + DX[d], ny = cy + DY[d]; if (at(nx, ny)) { cx = nx; cy = ny; dir = d; found = true; break; } }
        if (!found || (cx === x && cy === y && pts.length > 2)) break;
      }
      if (!best || pts.length > best.length) best = pts;
    }
    if (!best || best.length < 12) return null;
    const rdp = (pts, eps) => {
      if (pts.length < 3) return pts;
      const [a, b] = [pts[0], pts[pts.length - 1]]; let idx = 0, dmax = 0;
      for (let i = 1; i < pts.length - 1; i++) { const p = pts[i]; const num = Math.abs((b[1] - a[1]) * p[0] - (b[0] - a[0]) * p[1] + b[0] * a[1] - b[1] * a[0]); const den = Math.hypot(b[1] - a[1], b[0] - a[0]) || 1; const dd = num / den; if (dd > dmax) { dmax = dd; idx = i; } }
      if (dmax > eps) { const l = rdp(pts.slice(0, idx + 1), eps), r = rdp(pts.slice(idx), eps); return l.slice(0, -1).concat(r); }
      return [a, b];
    };
    let out = rdp(best, 2.2);
    // Round off the pixel steps (Chaikin corner cutting, three times) so edges read as smooth curves.
    for (let it = 0; it < 3; it++) {
      const sm = [];
      for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length]; sm.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      out = sm;
    }
    return out;
  }

  // ---------------------------------------------------------------- engine (built once)
  let E = null, warming = null;
  // Shared materials: brushed chrome (soft highlights, not mirror-bright), gold for the champion.
  // Lite uses the standard (no clear-coat) material: much cheaper shaders on a
  // phone, and with the studio reflections it still reads as polished metal.
  const metalMat = (THREE, o) => (T().physical ? new THREE.MeshPhysicalMaterial(Object.assign({ clearcoat: 0.35, clearcoatRoughness: 0.25 }, o)) : new THREE.MeshStandardMaterial(Object.assign({}, o, { roughness: Math.max(0.24, o.roughness - 0.06) })));
  function makeMaterials(THREE) {
    return {
      chrome: metalMat(THREE, { color: 0xe8edf5, metalness: 1, roughness: 0.3, envMapIntensity: 1.1 }),
      gold: metalMat(THREE, { color: 0xd9a843, metalness: 1, roughness: 0.3, envMapIntensity: 0.8 }),
    };
  }
  // Glossy enamel: the logo's own colors, with the relief's normal map so
  // highlights follow every raised shape (the clear coat follows it too).
  const faceMat = (THREE, tex, nrm, look) => { const L = look || LOOKS.emblem; return T().physical
    ? new THREE.MeshPhysicalMaterial({ map: tex, normalMap: nrm, metalness: L.faceMetal, roughness: L.rough, clearcoat: L.coat, clearcoatRoughness: 0.1, clearcoatNormalMap: nrm, envMapIntensity: 0.85, transparent: true, alphaTest: 0.5 })
    : new THREE.MeshStandardMaterial({ map: tex, normalMap: nrm, metalness: L.faceMetal, roughness: Math.max(0.22, L.rough - 0.06), envMapIntensity: 0.85, transparent: true, alphaTest: 0.05 }); };

  // Wall art (grayscale, tinted by the wall material): faint triangular
  // facets lit from the top left. A second texture holds a grid of small plus
  // signs that glow softly (the emissive map), fading out toward the middle.
  function wallTextures(THREE) {
    const W = 1024, H = 640;
    const a = document.createElement('canvas'); a.width = W; a.height = H; const x = a.getContext('2d');
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#d8d8d8'); g.addColorStop(0.5, '#8c8c8c'); g.addColorStop(1, '#4a4a4a'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const side = 110, hgt = side * 0.866;
    for (let row = -1; row * hgt < H + hgt; row++) for (let col = -1; col * side < W + side; col++) {
      const x0 = col * side + (row % 2 ? side / 2 : 0), y0 = row * hgt;
      for (const up of [true, false]) {
        x.beginPath();
        if (up) { x.moveTo(x0, y0 + hgt); x.lineTo(x0 + side / 2, y0); x.lineTo(x0 + side, y0 + hgt); }
        else { x.moveTo(x0 + side / 2, y0); x.lineTo(x0 + side * 1.5, y0); x.lineTo(x0 + side, y0 + hgt); }
        x.closePath();
        const v = rnd(); x.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.12})` : `rgba(0,0,0,${(0.5 - v) * 0.16})`; x.fill();
        x.strokeStyle = 'rgba(255,255,255,.045)'; x.lineWidth = 1.5; x.stroke();
      }
    }
    const b = document.createElement('canvas'); b.width = W; b.height = H; const y = b.getContext('2d');
    y.fillStyle = '#000'; y.fillRect(0, 0, W, H);
    y.lineCap = 'round'; y.shadowColor = '#fff'; y.shadowBlur = 6;
    for (let gx = 60; gx < W * 0.42; gx += 84) for (let gy = 60; gy < H - 40; gy += 84) {
      const fade = Math.pow(Math.max(0, 1 - gx / (W * 0.42)), 1.3) * (0.45 + 0.55 * (1 - gy / H));
      if (fade < 0.06) continue;
      y.strokeStyle = `rgba(255,255,255,${fade.toFixed(2)})`; y.lineWidth = 2.2;
      y.beginPath(); y.moveTo(gx - 8, gy); y.lineTo(gx + 8, gy); y.moveTo(gx, gy - 8); y.lineTo(gx, gy + 8); y.stroke();
    }
    const t1 = new THREE.CanvasTexture(a), t2 = new THREE.CanvasTexture(b);
    t1.colorSpace = THREE.SRGBColorSpace; t2.colorSpace = THREE.SRGBColorSpace; t1.anisotropy = t2.anisotropy = 4;
    return { facets: t1, pluses: t2 };
  }
  function glowTexture(THREE) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(200,220,255,.45)'); g.addColorStop(1, 'rgba(160,190,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function buildStage(L3, mats) {
    const { THREE } = L3;
    const FLOOR = -1.15;
    const stage = new THREE.Group(); // the walls (reflected in the floor)
    const tx = wallTextures(THREE);
    const walls = [];
    const wallGeo = new THREE.PlaneGeometry(7.2, 4.4);
    for (const side of [-1, 1]) {
      const th = side < 0 ? 0.62 : -0.62; // the two walls form a V, meeting at the back
      const holder = new THREE.Group(); holder.position.set(side * 2.75, FLOOR + 2.2, -2.7); holder.rotation.y = th;
      const mat = new THREE.MeshStandardMaterial({ map: tx.facets, emissiveMap: tx.pluses, color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.6, metalness: 0.1 });
      if (side > 0) { mat.map = tx.facets.clone(); mat.map.repeat.x = -1; mat.map.wrapS = THREE.RepeatWrapping; mat.emissiveMap = tx.pluses.clone(); mat.emissiveMap.repeat.x = -1; mat.emissiveMap.wrapS = THREE.RepeatWrapping; mat.map.needsUpdate = mat.emissiveMap.needsUpdate = true; } // mirrored: plus grids on the outer edges
      const wall = new THREE.Mesh(wallGeo, mat); holder.add(wall); walls.push(wall);
      stage.add(holder);
    }

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030714, 0.045);
    { const bg = document.createElement('canvas'); bg.width = 2; bg.height = 256; const bx = bg.getContext('2d'); const gr = bx.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#1a2c5c'); gr.addColorStop(0.5, '#08112a'); gr.addColorStop(1, '#02040c'); bx.fillStyle = gr; bx.fillRect(0, 0, 2, 256); const bt = new THREE.CanvasTexture(bg); bt.colorSpace = THREE.SRGBColorSpace; scene.background = bt; }
    scene.add(stage);
    const emblems = new THREE.Group(); scene.add(emblems);
    // The floor reflection: a mirrored copy of the walls under a glossy, partly see-through floor.
    const mirror = new THREE.Group(); mirror.scale.y = -1; mirror.position.y = 2 * FLOOR; scene.add(mirror);
    mirror.add(stage.clone());
    const mirrorEmblems = new THREE.Group(); mirror.add(mirrorEmblems);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x03050c, metalness: 0.5, roughness: 0.3, transparent: true, opacity: 0.86, envMapIntensity: 0.35 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR; scene.add(floor);
    const grid = new THREE.GridHelper(60, 90, 0x2b56b8, 0x14306e); grid.material.transparent = true; grid.material.opacity = 0.1; grid.material.depthWrite = false; grid.position.y = FLOOR + 0.004; scene.add(grid);
    // A soft glow up in the top left, where the key light comes from.
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(THREE), color: 0xcfe0ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    flare.scale.set(6, 6, 1); flare.position.set(-3.6, FLOOR + 4.8, -4.2); scene.add(flare);
    // Lights: a soft key from the top left that drifts a little, team-colored fills.
    const key = new THREE.SpotLight(0xffffff, 6, 30, 0.6, 0.95); key.position.set(-5, 5, 6); scene.add(key, key.target);
    const fills = [-1, 1].map((sd) => { const l = new THREE.PointLight(0xffffff, 9, 9); l.position.set(sd * 2.6, 1.0, 1.4); scene.add(l); return l; });
    // A soft wash on the walls so their color reads, from up front.
    const wash = new THREE.DirectionalLight(0xdfe8ff, 1.1); wash.position.set(0, 3, 8); scene.add(wash);
    scene.add(new THREE.HemisphereLight(0x8090c0, 0x0a0a14, 0.8));
    return { scene, stage, emblems, mirrorEmblems, walls, flare, key, fills, setPieces: [stage, mirror, floor, grid, flare] };
  }

  async function warm() {
    if (E) return E;
    if (warming) return warming;
    warming = (async () => {
      if (!supported()) return null;
      const L3 = await loadLibs();
      const { THREE, RoomEnvironment, EffectComposer, RenderPass, UnrealBloomPass, OutputPass } = L3;
      await idle();
      const Q = T(), W = Q.W, H = Q.H;
      setBusy(true);
      const renderer = new THREE.WebGLRenderer({ antialias: Q.aa, alpha: false, powerPreference: Q.bloom ? 'high-performance' : 'default' });
      renderer.setPixelRatio(1); renderer.setSize(W, H, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85; renderer.outputColorSpace = THREE.SRGBColorSpace;
      const cv = renderer.domElement; cv.className = 'logo3d-canvas';
      cv.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); E = null; warming = null; cache.clear(); downgrade('graphics context lost'); });
      await idle();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
      await idle();
      const mats = makeMaterials(THREE);
      const S = buildStage(L3, mats); S.scene.environment = env;
      const camera = new THREE.PerspectiveCamera(36, W / H, 0.1, 100); camera.position.set(0, 1, 8); camera.lookAt(0, 0.3, -0.5);
      // Full: render -> bloom -> output. Lite: straight to the screen (no
      // extra full-size buffers); a brighter flare makes up for the glow.
      let composer = null, bloom = null;
      if (Q.bloom) {
        // A multisampled buffer: without it the glow stage had no antialiasing at all (jagged edges).
        composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
        composer.addPass(new RenderPass(S.scene, camera));
        bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.2, 0.35, 0.96); composer.addPass(bloom);
        composer.addPass(new OutputPass());
      } else { S.flare.material.opacity = 0.6; }
      const draw = composer ? () => composer.render() : () => renderer.render(S.scene, camera);
      // Compile every shader now (a stand-in emblem carries the emblem materials).
      const dummyTex = new THREE.CanvasTexture(document.createElement('canvas'));
      const box = new THREE.BoxGeometry(0.01, 0.01, 0.01);
      const stand = [mats.chrome, mats.gold, faceMat(THREE, dummyTex, dummyTex)].map((m) => new THREE.Mesh(box, m));
      S.emblems.add(...stand);
      await idle();
      if (renderer.compileAsync) await renderer.compileAsync(S.scene, camera); else renderer.compile(S.scene, camera);
      await idle();
      draw(); // first frame also sets up the glow passes
      S.emblems.remove(...stand);
      E = { L3, renderer, composer, draw, camera, bloom, mats, cv, ...S };
      setBusy(false);
      return E;
    })().catch((e) => { console.warn('3D logos unavailable', e); warming = null; setBusy(false); return null; });
    return warming;
  }

  // ---------------------------------------------------------------- emblems (cached per team)
  const cache = new Map();
  const keyOf = (t, gold) => [t.id || t.name, t.logoUrl || t.emoji || '', t.color || '', gold ? 'g' : ''].join('|');
  async function emblem(team, gold) {
    const k = keyOf(team, gold);
    if (cache.has(k)) { const p = cache.get(k); cache.delete(k); cache.set(k, p); return p; }
    const p = (async () => {
      const { THREE } = E.L3;
      const cv = await logoCanvas(team);
      await idle();
      const look = lookFor(team, cv);
      // Bold logos get a light sharpen (crisp lettering); cartoons and photos
      // don't -- on a stretched 200px ink line it brings the pixel steps back.
      if (cv._fromImage) {
        const cx = cv.getContext('2d', { willReadFrequently: true });
        if (look.sharpen) sharpen(cx, 1024, look.sharpen);
        // Cartoons and photos: the original ink lines are stair-stepped (no
        // anti-aliasing); stretched 5x every step reads as a dash. Softening
        // by about half an original pixel makes them solid, smooth lines.
        if (look.soften && 'filter' in cx) { const tmp = document.createElement('canvas'); tmp.width = tmp.height = 1024; tmp.getContext('2d').drawImage(cv, 0, 0); cx.clearRect(0, 0, 1024, 1024); cx.filter = `blur(${look.soften}px)`; cx.drawImage(tmp, 0, 0); cx.filter = 'none'; }
        smoothEdge(cx, 1024);
      }
      const mk = mask(cv);
      // look.core: trace the outline around the logo's solid body only -- thin
      // strokes (rays, sparks, speed lines) are dropped from the silhouette so the
      // rim hugs the main shape instead of swallowing them into a big slab.
      if (look.core && mk.m) mk.m = dilate(erode(mk.m, look.core), look.core);
      const pts = mk.square ? null : contour(mk.m);
      const bandPts = mk.square ? null : contour(dilate(mk.m, look.bandGrow || 6)); // a team-color enamel ring around the logo
      const rimPts = mk.square ? null : contour(dilate(mk.m, look.rimGrow || 16)); // the chrome rim: the outline grown evenly
      await idle();
      const toShape = (p, grow) => {
        const sh = new THREE.Shape();
        if (p) p.forEach(([x, y], i) => { const u = x / N, v = 1 - y / N; if (i) sh.lineTo(u, v); else sh.moveTo(u, v); });
        else { const a = -grow, b = 1 + grow, r = 0.12 + grow; sh.moveTo(a + r, a); sh.lineTo(b - r, a); sh.quadraticCurveTo(b, a, b, a + r); sh.lineTo(b, b - r); sh.quadraticCurveTo(b, b, b - r, b); sh.lineTo(a + r, b); sh.quadraticCurveTo(a, b, a, b - r); sh.lineTo(a, a + r); sh.quadraticCurveTo(a, a, a + r, a); }
        return sh;
      };
      let faceShape = toShape(pts, 0), bandShape = toShape(bandPts, bandPts ? 0 : 0.016), rimShape = toShape(rimPts, rimPts ? 0 : 0.045);
      // Round logos (photos, the Tina badge): a true circle reads cleaner than a traced one.
      if (look.circle && mk.m) {
        let x0 = N, y0 = N, x1 = 0, y1 = 0; for (let i = 0; i < N * N; i++) if (mk.m[i]) { const px = i % N, py = (i / N) | 0; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
        const cx = (x0 + x1 + 1) / 2 / N, cy = 1 - (y0 + y1 + 1) / 2 / N, r = Math.max(x1 - x0 + 1, y1 - y0 + 1) / 2 / N - 0.006;
        const circ = (rr) => { const sh = new THREE.Shape(); sh.absarc(cx, cy, rr, 0, Math.PI * 2, false); return sh; };
        faceShape = circ(r); bandShape = circ(r + 0.022); rimShape = circ(r + 0.055);
      }
      const size = T().tex;
      let texCv = cv;
      if (size < cv.width) { texCv = document.createElement('canvas'); texCv.width = texCv.height = size; const tx2 = texCv.getContext('2d'); tx2.imageSmoothingQuality = 'high'; tx2.drawImage(cv, 0, 0, size, size); }
      const tex = new THREE.CanvasTexture(texCv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = T().bloom ? 4 : 1;
      // The relief comes from the simplified color regions, so it can be worked
      // out at full texture size and stay crisp.
      const nrm = new THREE.CanvasTexture(reliefNormal(cv, T().bloom ? 1024 : 256, look)); nrm.anisotropy = tex.anisotropy; // linear data, not a color
      await idle();
      const metal = gold ? E.mats.gold : E.mats.chrome;
      const seg = { bevelSegments: T().bevel, curveSegments: look.circle && mk.m ? (T().bloom ? 64 : 40) : T().curve }; // circles need many segments to stay round
      const geo = new THREE.ExtrudeGeometry(faceShape, Object.assign({ depth: 0.06, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.006 }, seg));
      const geo2 = new THREE.ExtrudeGeometry(rimShape, Object.assign({ depth: 0.12, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.024 }, seg, { bevelSegments: T().bevel + 2 }));
      const geo3 = new THREE.ExtrudeGeometry(bandShape, Object.assign({ depth: 0.06, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008 }, seg));
      // Same centering for all three (each layer grows evenly, so they share a center).
      // The outline is hundreds of tiny segments; shaded flat, each one shows as a
      // stripe on shiny metal ("ladder" edges). Smooth the shading across
      // shallow angles and keep real corners (over 35 degrees) crisp.
      // Only the sides: the flat front and back faces (group 0) keep their exact
      // flat normals -- bending them at the edges spread visible light streaks
      // across their few large triangles.
      for (const gg of [geo, geo2, geo3]) {
        const cap = gg.groups[0], nb = gg.attributes.normal, keep = nb.array.slice(cap.start * 3, (cap.start + cap.count) * 3);
        E.L3.toCreasedNormals(gg, 0.61);
        gg.attributes.normal.array.set(keep, cap.start * 3); gg.attributes.normal.needsUpdate = true;
      }
      geo2.computeBoundingBox(); const c0 = new THREE.Vector3(); geo2.boundingBox.getCenter(c0);
      // Stepped layers, front to back: enamel face (0.072) > team-color ring (0.058) > chrome rim (0.045).
      geo.translate(-c0.x, -c0.y, 0); geo3.translate(-c0.x, -c0.y, -0.012); geo2.translate(-c0.x, -c0.y, -0.11);
      // Outer rim: polished metal in the team's color (anodized look), with a
      // lighter shade of it on the inner ring. The champion's rim is gold.
      const teamCol = new THREE.Color(team.color || '#2f6bff');
      { const hsl = {}; teamCol.getHSL(hsl); if (hsl.l < 0.36) teamCol.setHSL(hsl.h, hsl.s < 0.08 ? 0 : Math.max(hsl.s, 0.35), 0.36); } // dark colors (navy, black, brown) lifted just enough to read as colored metal
      teamCol.lerp(new THREE.Color('#ffffff'), 0.12);
      const rimMat = gold ? null : (T().physical
        ? new THREE.MeshPhysicalMaterial({ color: teamCol, metalness: 0.9, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 1.1 })
        : new THREE.MeshStandardMaterial({ color: teamCol, metalness: 0.9, roughness: 0.26, envMapIntensity: 1.1 }));
      const front = new THREE.Mesh(geo, [faceMat(THREE, tex, nrm, look), E.mats.chrome]);
      // Inner ring: a lighter, brighter shade of the same team color, so the
      // two rings read as two tones of one color.
      const ringCol = new THREE.Color(team.color || '#2f6bff');
      { const hsl = {}; ringCol.getHSL(hsl); ringCol.setHSL(hsl.h, hsl.s < 0.08 ? 0 : Math.min(1, Math.max(hsl.s, 0.45) * 1.1), Math.min(0.72, Math.max(hsl.l, 0.36) + 0.16)); }
      const ringMat = T().physical
        ? new THREE.MeshPhysicalMaterial({ color: ringCol, metalness: 0.85, roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.1, envMapIntensity: 1.15 })
        : new THREE.MeshStandardMaterial({ color: ringCol, metalness: 0.85, roughness: 0.22, envMapIntensity: 1.15 });
      const band = new THREE.Mesh(geo3, ringMat);
      const rim = new THREE.Mesh(geo2, rimMat || metal);
      const g = new THREE.Group(); g.add(rim, band, front);
      g.userData.look = look.name;
      // Free this emblem's own GPU memory (the shared metal stays).
      g.userData.dispose = () => { geo.dispose(); geo2.dispose(); geo3.dispose(); tex.dispose(); nrm.dispose(); front.material[0].dispose(); if (rimMat) rimMat.dispose(); ringMat.dispose(); };
      if (E.renderer.initTexture) E.renderer.initTexture(tex); // upload now, not on the first frame
      return g;
    })();
    cache.delete(k); cache.set(k, p); // most recently used last
    p.catch(() => cache.delete(k));
    trimCache();
    return p;
  }
  // Lite keeps only the last few emblems; older ones are freed.
  function trimCache() {
    const keep = T().keep;
    if (cache.size <= keep) return;
    for (const [k, p] of cache) {
      if (cache.size <= keep) break;
      cache.delete(k);
      p.then((g) => { if (!g.parent && g.userData.dispose) g.userData.dispose(); }).catch(() => {});
    }
  }
  // Build emblems for these teams in the background (one at a time, when idle).
  async function prepare(teams, gold) {
    if (!(await warm())) return false;
    for (const t of teams || []) if (t) { try { await emblem(t, gold); } catch (e) { /* skip */ } await idle(); }
    return true;
  }

  // ---------------------------------------------------------------- play
  let playing = false;
  // ---------------------------------------------------------------- roll call
  // One continuous shot for the kickoff show: every team's emblem rides a
  // gently curved track through the set -- each glides in, eases almost to a
  // stop facing the camera, and glides on as the next arrives -- while the
  // walls and lights blend from one team's color to the next. Empty "gap"
  // slots carry the league title cards. Then every emblem lifts off the track
  // and flies into a formation (a row per league) as the camera pulls back.
  //   opts.slots: [{ kind: 'gap', color, d } | { kind: 'team', team, row, d }]   (d in ms)
  // A slot's emblem is centered at the END of its slot; the track never quite stops.
  async function playRollcall(host, opts) {
    const e = await warm(); if (!e) return false;
    const { THREE } = e.L3;
    const slots = opts.slots || [], finaleMs = opts.finaleMs || 4600, holdMs = opts.holdMs || 3000;
    const groups = [];
    for (const sl of slots) groups.push(sl.kind === 'team' ? await emblem(sl.team, false) : null);
    playing = true; setBusy(true);
    const starts = []; let acc = 0; for (const sl of slots) { starts.push(acc); acc += sl.d; }
    const trackEnd = acc, total = trackEnd + finaleMs + holdMs;
    const colorOf = (i) => new THREE.Color(i < 0 || !slots[i] ? '#1f4fd6' : slots[i].kind === 'team' ? slots[i].team.color || '#2f6bff' : slots[i].color || '#1f4fd6');
    const navy = new THREE.Color('#0b1430'), white = new THREE.Color('#ffffff');
    e.emblems.clear(); e.mirrorEmblems.clear();
    const live = groups.filter(Boolean); e.emblems.add(...live);
    // formation targets: a centered row per league
    const rows = {}; slots.forEach((sl, i) => { if (sl.kind === 'team') (rows[sl.row] = rows[sl.row] || []).push(i); });
    // formation: a block per league, side by side, up to four across
    const rowKeys = Object.keys(rows).map(Number).sort((a, b) => a - b), GX = 1.22, GY = 1.22, COLS = 4, GAP = 1.4;
    const blockW = COLS * GX, totalW = rowKeys.length * blockW + (rowKeys.length - 1) * GAP;
    const maxRows = Math.max(...rowKeys.map((r) => Math.ceil(rows[r].length / COLS)));
    const target = new Map();
    rowKeys.forEach((r, ri) => {
      const bx = -totalW / 2 + ri * (blockW + GAP) + blockW / 2, n = rows[r].length;
      rows[r].forEach((i, c) => { const rr = Math.floor(c / COLS), cc = c % COLS, nr = Math.min(COLS, n - rr * COLS);
        target.set(i, { x: bx + (cc - (nr - 1) / 2) * GX, y: 0.8 + ((maxRows - 1) / 2 - rr) * GY, order: ri * 20 + c }); });
    });
    const { camera, cv } = e;
    cv.style.opacity = 0; host.appendChild(cv);
    const SP = 3.7, V = (x, y, z) => new THREE.Vector3(x, y, z), lerp = (a, b, t) => a + (b - a) * t;
    const io = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
    const fitZ = (totalW * 1.22) / 2 / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 1.0;
    const startPos = new Map();
    // The track curves gently back from the center but always stays in front of
    // the V of walls (their faces run from x=0.18,z=-4.79 out to x=5.68,z=-0.61),
    // so an emblem never passes through them on its way on or off screen.
    const wallZ = (ax) => (ax >= 5.68 ? -0.61 : -0.61 - 0.76 * (5.68 - ax)); // z of the wall face at this |x|
    const trackZ = (x) => Math.max(1.0 - 0.07 * x * x, wallZ(Math.abs(x)) + 1.1);
    const focusAt = (el) => {
      if (el >= trackEnd) return slots.length - 1;
      let s = 0; while (s < slots.length - 1 && el >= starts[s + 1]) s++;
      const u = (el - starts[s]) / slots[s].d; // glide: quick between emblems, slow (never stopped) as each is centered
      return s - 1 + u - (0.86 * Math.sin(2 * Math.PI * u)) / (2 * Math.PI);
    };
    const t0 = performance.now(), rec = opts.record, baseExposure = e.renderer.toneMappingExposure;
    const step = (now) => {
      const el = Math.max(0, now - t0), s = el / 1000;
      const focus = focusAt(el), fu = Math.max(0, el - trackEnd);
      // set color: blend between the two nearest slots
      const f0 = Math.floor(focus), w = focus - f0, col = colorOf(f0).lerp(colorOf(f0 + 1), w);
      if (fu > 0) col.lerp(new THREE.Color('#1f4fd6'), Math.min(1, fu / 1500));
      for (const wl of e.walls) { wl.material.color.copy(col).lerp(navy, 0.2); wl.material.emissive.copy(col).lerp(white, 0.6); }
      e.fills[0].color.copy(col).lerp(white, 0.12); e.fills[1].color.copy(col).lerp(white, 0.12);
      groups.forEach((g, i) => {
        if (!g) return;
        const x = (i - focus) * SP;
        const tx = x, ty = 0.45 + 0.04 * Math.sin(s * 1.3 + i), tz = trackZ(x), ry = Math.max(-0.9, Math.min(0.9, -x * 0.22));
        if (fu <= 0) {
          g.visible = Math.abs(x) < 8; g.position.set(tx, ty, tz); g.rotation.set(-0.04, ry, 0); g.scale.setScalar(1.9);
          startPos.set(i, { x: tx, y: ty, z: tz, ry });
        } else {
          const st = startPos.get(i) || { x: tx, y: ty, z: tz, ry }, tg = target.get(i);
          const p = io(Math.max(0, Math.min(1, (fu - tg.order * 30) / 1700)));
          g.visible = true;
          g.position.set(lerp(st.x, tg.x, p), lerp(st.y, tg.y, p) + Math.sin(p * Math.PI) * 0.8, lerp(st.z, 1.0, p));
          g.rotation.set(-0.04 * (1 - p), lerp(st.ry, 0, p) + Math.sin(p * Math.PI) * 0.6, 0); g.scale.setScalar(lerp(1.9, 1.08, p));
        }
      });
      // camera: a slow sway through the track, then a pull back to frame the formation
      const pb = io(Math.min(1, fu / (finaleMs * 0.9)));
      const drift = fu > finaleMs ? (fu - finaleMs) / holdMs : 0;
      camera.position.copy(V(lerp(0.6 * Math.sin(s * 0.45), 0, pb), lerp(0.75 + 0.1 * Math.sin(s * 0.6), 0.75, pb), lerp(5.1, fitZ, pb) - drift * 0.5));
      camera.lookAt(V(0, lerp(0.5, 1.23, pb), lerp(0.6, 1.0, pb))); // formation sits in the lower part of the frame, under the title
      e.key.position.set(7 * Math.sin(s * 0.7), 5, 6);
      e.flare.material.opacity = (T().bloom ? 0.42 : 0.55) + 0.06 * Math.sin(s * 1.3);
      cv.style.opacity = rec ? 1 : Math.max(0, Math.min(1, el / 400));
      e.draw();
      return el / total;
    };
    if (rec) {
      const n = Math.round(total / 1000 * rec.fps);
      for (let i = 0; i < n; i++) { step(t0 + (i * 1000) / rec.fps); await rec.onFrame(cv, i); }
    } else await new Promise((resolve) => { const frame = (now) => { if (step(now) < 1) requestAnimationFrame(frame); else resolve(); }; requestAnimationFrame(frame); });
    cv.remove();
    e.renderer.toneMappingExposure = baseExposure;
    groups.forEach((g) => { if (g) { g.visible = true; g.scale.setScalar(1); } });
    e.emblems.clear(); e.mirrorEmblems.clear();
    playing = false; setBusy(false); trimCache();
    return { trackEnd, total };
  }
  async function play(host, opts) {
    if (!supported() || playing) return false;
    if (opts.mode === 'rollcall') return playRollcall(host, opts);
    const e = await warm(); if (!e) return false;
    const { THREE } = e.L3;
    // Modes: versus (two teams, three shots), single / champion (one team, three
    // shots), and for recording the set cinematics: closeup (one glide across
    // one emblem) and wide (one team's emblem on BOTH sides of the stage, so
    // the desk can show team A's left half beside team B's right half).
    const mode = opts.mode || 'single', teams = (opts.teams || []).filter(Boolean), ms = opts.ms || 8000;
    const gold = mode === 'champion';
    const pair = mode === 'versus' || mode === 'wide';
    const list = mode === 'versus' ? teams.slice(0, 2) : teams.slice(0, 1);
    const groups = [];
    for (const t of list) groups.push(await emblem(t, gold));
    if (mode === 'wide' && groups[0]) groups.push(groups[0].clone());
    playing = true;
    setBusy(true);
    // Team colors on the set.
    const col = (i) => new THREE.Color(gold ? '#e0a93a' : ((list[i] || list[0] || {}).color || '#2f6bff'));
    const cL = col(0), cR = mode === 'versus' ? col(1) : gold ? new THREE.Color((list[0] || {}).color || '#e0a93a') : col(0); // (wide: both sides the team's)
    // Walls: the team color deepened toward navy; the plus grid glows a light tint of it.
    const navy = new THREE.Color('#0b1430'), white = new THREE.Color('#ffffff');
    [[e.walls[0], cL], [e.walls[1], cR]].forEach(([w, c]) => { w.material.color.copy(c).lerp(navy, 0.2); w.material.emissive.copy(c).lerp(white, 0.6); });
    e.fills[0].color.copy(cL).lerp(white, 0.12); e.fills[1].color.copy(cR).lerp(white, 0.12); // the chrome picks up each team's color
    // Place the emblems (and their reflections).
    e.emblems.clear(); e.mirrorEmblems.clear();
    if (pair && groups.length === 2) {
      groups[0].position.set(-1.95, 0.3, 1.0); groups[0].scale.setScalar(2.0);
      groups[1].position.set(1.95, 0.3, 1.0); groups[1].scale.setScalar(2.0);
    } else if (mode === 'closeup' && groups[0]) { groups[0].position.set(0, 0.4, 1.0); groups[0].scale.setScalar(2.2); }
    else if (groups[0]) { groups[0].position.set(0, 0.45, 1.0); groups[0].scale.setScalar(2.5); }
    groups.forEach((g) => g.rotation.set(0, 0, 0));
    e.emblems.add(...groups); // (the set is reflected in the floor; the floating emblems aren't, which reads cleaner)

    const { camera, cv } = e;
    cv.style.opacity = 0; host.appendChild(cv);
    const t0 = performance.now();
    let frames = 0, last = 0, slow = 0; // frame-time watch: too slow -> lite next time
    const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
    const lerp = (a, b, t) => a + (b - a) * t, V = (x, y, z) => new THREE.Vector3(x, y, z);
    // A few camera shots, cut together like a broadcast open. Each shot gives
    // the camera position and aim over its own 0..1, and a light sweep runs
    // across the metal in every shot.
    const shots = [];
    if (mode === 'roll' && groups[0]) {
      // Roll call: the emblem spins in to face the camera as the camera pushes in (one quick cut in the kickoff show).
      const g = groups[0]; g.rotation.set(-0.04, 0, 0); g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      const fit = (Math.max(sz.x, sz.y * 16 / 9) * 1.0) / 2 / Math.tan((camera.fov * Math.PI) / 360) / (16 / 9) + sz.z / 2;
      shots.push({ len: 1, caption: 0, cam: (t) => { const e2 = 1 - Math.pow(1 - t, 3); return { pos: V(c.x + lerp(-0.9, 0.3, e2), c.y + lerp(0.35, 0.02, e2), c.z + fit * lerp(1.75, 1.2, e2)), at: V(c.x, c.y, c.z) }; } });
    } else if (mode === 'burst' && groups[0]) {
      // Touchdown burst: the emblem drops in from above, spinning, slams down into the upper
      // middle of the frame (a white flash and a camera jolt on impact) and settles while the
      // camera eases in. The desk lays TOUCHDOWN and the player's name over the lower part.
      const g = groups[0]; g.rotation.set(-0.04, 0, 0); g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      const fit = (Math.max(sz.x, sz.y * 16 / 9) * 1.0) / 2 / Math.tan((camera.fov * Math.PI) / 360) / (16 / 9) + sz.z / 2;
      const aimY = c.y - sz.y * 0.36, IMPACT = 0.3;
      shots.push({ len: 1, caption: 0, cam: (t) => {
        const k2 = Math.max(0, (t - IMPACT) / (1 - IMPACT)), push = 1 - Math.pow(1 - k2, 2);
        const jolt = t > IMPACT ? Math.exp(-(t - IMPACT) * 22) : 0, sh = Math.sin((t - IMPACT) * 260) * jolt;
        return { pos: V(c.x + sh * 0.12, aimY + 0.05 + sh * 0.08 - jolt * 0.1, c.z + fit * lerp(2.0, 1.78, push)), at: V(c.x, aimY, c.z) };
      } });
      opts._burst = { c, sz, IMPACT };
    } else if (mode === 'cutout' && groups[0]) {
      // The emblem alone (rendered on black and on white; the renderer turns the pair into a
      // transparent cut-out): turned a little so it reads as 3D, with room to spare.
      const g = groups[0]; g.rotation.set(-0.04, opts.turn != null ? opts.turn : -0.2, 0); g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      const dist = (Math.max(sz.x, sz.y) * 1.3) / 2 / Math.tan((camera.fov * Math.PI) / 360) + sz.z / 2;
      shots.push({ len: 1, caption: 0, cam: () => ({ pos: V(c.x, c.y, c.z + dist), at: c }) });
    } else if (mode === 'tile' && groups[0]) {
      // A still of the emblem, straight on and framed tightly around it (the
      // kickoff roll call / logo wall): the camera is fitted to its real size.
      const g = groups[0]; g.rotation.set(-0.04, -0.14, 0); g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      const dist = (Math.max(sz.x, sz.y) * 1.16) / 2 / Math.tan((camera.fov * Math.PI) / 360) + sz.z / 2;
      shots.push({ len: 1, caption: 0, cam: () => ({ pos: V(c.x, c.y, c.z + dist), at: c }) });
    } else if (mode === 'closeup' && groups[0]) {
      const p = groups[0].position;
      shots.push({ len: 1, caption: 0, cam: (t) => { const e2 = ease(t); return { pos: V(lerp(-1.4, 0.7, e2), p.y + lerp(-0.1, 0.4, e2), p.z + lerp(4.0, 3.4, e2)), at: V(lerp(-0.15, 0.15, e2), p.y + 0.05, p.z) }; } });
    } else if (mode === 'wide') {
      // Straight down the middle (no orbit), so the two halves line up at the seam where the walls meet.
      shots.push({ len: 1, caption: 2, cam: (t) => { const e2 = ease(t); return { pos: V(0, lerp(1.35, 0.8, e2), lerp(10.8, 8.6, e2)), at: V(0, 0.55, -1.2) }; } });
    } else if (mode === 'versus' && groups.length === 2) {
      const close = (g, side) => (t) => { const p = g.position, e2 = ease(t);
        return { pos: V(p.x - side * lerp(1.3, -0.5, e2), p.y + lerp(-0.15, 0.35, e2), p.z + lerp(3.9, 3.4, e2)), at: V(p.x + side * 0.15, p.y + 0.05, p.z) }; };
      shots.push({ len: 0.27, cam: close(groups[0], 1), caption: 0 }, { len: 0.27, cam: close(groups[1], -1), caption: 1 });
    } else if (groups[0]) {
      const p = groups[0].position;
      shots.push(
        { len: 0.28, cam: (t) => { const e2 = ease(t); return { pos: V(lerp(-1.4, 0.8, e2), p.y + lerp(0.75, 0.55, e2), p.z + 2.7), at: V(lerp(-0.45, 0.35, e2), p.y + 0.45, p.z) }; }, caption: 0 }, // macro sweep across the top
        { len: 0.26, cam: (t) => { const e2 = ease(t); return { pos: V(lerp(1.1, 0.5, e2), p.y + lerp(-1.25, -0.9, e2), p.z + lerp(4.4, 3.8, e2)), at: V(0, p.y + 0.4, p.z) }; }, caption: 0 }); // low hero angle
    }
    const wideLen = 1 - shots.reduce((t, x) => t + x.len, 0);
    if (wideLen > 0.01) shots.push({ len: wideLen, caption: 2, cam: (t) => { const e2 = ease(t), ang = -0.22 + e2 * 0.44, dist = mode === 'versus' ? 10.2 - e2 * 2.0 : 8.2 - e2 * 1.6; /* one emblem: a closer wide */ return { pos: V(Math.sin(ang) * dist, 0.7 + 0.7 * (1 - e2), Math.cos(ang) * dist), at: V(0, 0.55, -1.2) }; } });
    let shotIdx = -1, cutAt = 0;
    const baseExposure = e.renderer.toneMappingExposure;
    const rec = opts.record; // { fps, onFrame: async (canvas, i) } -- render frame by frame for recording
    const step = (now) => {
        const el = Math.max(0, now - t0), u = Math.min(1, el / ms), k = ease(u), s = el / 1000;
        // Which shot, and how far through it.
        let acc = 0, si = 0;
        while (si < shots.length - 1 && u >= acc + shots[si].len) { acc += shots[si].len; si++; }
        const su = Math.min(1, (u - acc) / shots[si].len);
        if (si !== shotIdx) { if (shotIdx >= 0) cutAt = now; shotIdx = si; if (opts.onShot) opts.onShot(si, shots[si].caption); }
        const c = shots[si].cam(su);
        camera.position.copy(c.pos); camera.lookAt(c.at);
        // A quick flash on each cut.
        const fl = cutAt ? Math.exp(-(now - cutAt) / 110) : 0;
        e.renderer.toneMappingExposure = baseExposure * (1 + 1.6 * fl);
        if (mode === 'roll') {
          const k2 = Math.min(1, u / 0.4), back = 1 + 2.2 * Math.pow(k2 - 1, 3) + 1.2 * Math.pow(k2 - 1, 2); // ease out with a small overshoot
          groups[0].rotation.set(-0.04, (1 - back) * 1.6 - 0.12 * u, 0);
          e.key.position.set(-8 + u * 16, 5, 6); e.flare.material.opacity = (T().bloom ? 0.42 : 0.55);
          e.draw(); if (opts.onFrame) opts.onFrame(u, cv); return u;
        }
        if (mode === 'burst') {
          const { c, sz, IMPACT } = opts._burst, g = groups[0];
          const f = Math.min(1, u / IMPACT), fall = f * f; // accelerating drop
          const land = u > IMPACT ? (u - IMPACT) / (1 - IMPACT) : 0, squash = u > IMPACT ? Math.exp(-land * 14) * Math.cos(land * 40) * 0.14 : 0;
          g.position.y = 0.45 + (1 - fall) * sz.y * 1.6;
          g.rotation.set(-0.04 + (1 - f) * 0.5, (1 - fall) * Math.PI * 4 - 0.1 + 0.08 * Math.sin(s * 1.4), (1 - f) * 0.25);
          g.scale.set(2.5 * (1 + squash), 2.5 * (1 - squash), 2.5 * (1 + squash));
          const hit = u > IMPACT ? Math.exp(-(u - IMPACT) * 30) : 0;
          e.renderer.toneMappingExposure = baseExposure * (1 + 3.2 * hit);
          e.key.position.set(-8 + u * 16, 5, 6); e.flare.material.opacity = (T().bloom ? 0.42 : 0.55) + 0.4 * hit;
          void c; e.draw(); if (opts.onFrame) opts.onFrame(u, cv); return u;
        }
        if (mode === 'cutout') {
          const hidden = e.setPieces.map((o) => [o, o.visible]), bg = e.scene.background, fog = e.scene.fog, bs = e.bloom ? e.bloom.strength : 0;
          e.setPieces.forEach((o) => { o.visible = false; }); e.scene.fog = null; if (e.bloom) e.bloom.strength = 0;
          // drawn on black, then on white: the difference gives exact transparency for any colors
          e.key.position.set(-3, 5, 6);
          for (const bgc of [0x000000, 0xffffff]) { e.scene.background = new THREE.Color(bgc); e.draw(); if (opts.record) opts.record.onFrame(cv, 0, bgc ? 'white' : 'black'); }
          hidden.forEach(([o, v]) => { o.visible = v; }); e.scene.background = bg; e.scene.fog = fog; if (e.bloom) e.bloom.strength = bs;
          return u;
        }
        if (mode === 'tile') { e.key.position.set(-3, 5, 6); e.flare.material.opacity = 0; e.draw(); if (opts.onFrame) opts.onFrame(u, cv); return u; }
        groups.forEach((g, i) => {
          const base = pair ? (i ? -0.32 : 0.32) : mode === 'closeup' ? -0.22 + k * 0.44 : -0.45 + k * 0.9;
          g.rotation.y = base + Math.sin(s * 0.7 + i * 2) * 0.06; g.rotation.x = -0.05 + Math.sin(s * 0.5 + i) * 0.03;
          g.position.y = (pair ? 0.3 : mode === 'closeup' ? 0.4 : 0.45) + 0.05 * Math.sin(s * 1.1 + i);
        });
        e.key.position.set(-7 + su * 14, 5, 6); // a light sweep across the metal in every shot
        e.flare.material.opacity = (T().bloom ? 0.42 : 0.55) + 0.06 * Math.sin(s * 1.3);
        const fade = rec ? 1 : Math.min(1, el / 500, (ms - el) / 600); cv.style.opacity = Math.max(0, fade);
        e.draw();
        if (!rec) { if (last && ++frames > 10) { if (now - last > 45) slow++; } last = now; }
        if (opts.onFrame) opts.onFrame(u, cv); // test hook (read the canvas right after rendering)
        return u;
    };
    if (rec) {
      const n = Math.round(ms / 1000 * rec.fps);
      for (let i = 0; i < n; i++) { step(t0 + (i * 1000) / rec.fps); await rec.onFrame(cv, i); }
    } else {
      await new Promise((resolve) => {
        const frame = (now) => { if (step(now) < 1) requestAnimationFrame(frame); else resolve(); };
        requestAnimationFrame(frame);
      });
    }
    cv.remove();
    e.renderer.toneMappingExposure = baseExposure;
    e.emblems.clear(); e.mirrorEmblems.clear();
    playing = false;
    setBusy(false);
    trimCache();
    // Mostly under ~22 fps on this device: use the lighter version next time.
    if (tierName === 'full' && frames > 40 && slow / frames > 0.5) downgrade('running slowly');
    return true;
  }

  // For the offline diorama renderer (desk-world.js): the shared Three.js
  // build, renderer and environment light, and the emblem builder.
  async function world() { const e = await warm(); if (!e) return null; return { L3: e.L3, renderer: e.renderer, env: e.scene.environment, emblem: (t) => emblem(t, false) }; }
  window.Logo3D = { _world: world, _debug: { logoCanvas, reliefNormal, lookFor }, play, supported, warm, prepare, tier: () => tierName, preloadAll: () => T().preloadAll };
})();
