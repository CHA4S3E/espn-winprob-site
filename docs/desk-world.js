// desk-world.js -- the kickoff roll call as a diorama: every team's 3D emblem
// arriving at its own little stadium on a miniature map. Branford League on a
// model of Branford, CT (Census shoreline, the Thimble Islands, Branford River,
// Lake Saltonstall, I-95); Family League across the Northeast. Mid-fall
// foliage. Two looks: golden hour (day kickoffs) and night (prime time).
//
// Rendered offline by scripts/render-cinematics.js (--rollcall) into a video;
// the desk plays the video and lays the names over it from the timeline this
// returns. Not loaded by the desk itself.
//
//   await DeskWorld.render(host, { geo, branford, northeast, landmarks, night, record | keyframes })
//     geo:        docs/cinematics/world-geo.json (scripts/build-world-geo.py)
//     branford:   { league, teams: [...], spots: [{ key, lat, lon, ids: [teamId...] }] }
//     northeast:  same, for the Family League
//     landmarks:  scripts/world-spots.json "landmarks" (public places)
//     record:     { fps, onFrame(canvas, i) }   whole video, frame by frame
//     keyframes:  { times: [s...], onFrame(canvas, i) }   just those moments
//   -> { slots: [{ kind: 'gap' | 'team', league, id, at, half }], trackEnd, total }   (seconds)
//
// Team spots are neighborhood-level only (rounded and offset before they ever
// reach this file): an emblem marks a part of town, not a house.
(function () {
  'use strict';
  const D2R = Math.PI / 180;
  // Early-to-mid fall: about two thirds of the broadleaf trees have turned.
  const FALL = ['#e8913a', '#d6623a', '#f0b23e', '#c4384a', '#f2cc58', '#cf5a36', '#ea8038', '#b0323e', '#dcae42']; // (brighter: the woods read too dark)
  const STILL_GREEN = ['#5a9a46', '#69a84c', '#78b452', '#86ba5a', '#54903f', '#71a84a'];
  // at night the ground is painted in dark night tones, so the woods get the same treatment -- darker and a
  // little less saturated -- or bright daytime crowns sit on a black floor
  const nightLeaf = (THREE, col, k = 0.58, desat = 0.35) => { const c = new THREE.Color(col), L = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
    c.setRGB((c.r + (L - c.r) * desat) * k, (c.g + (L - c.g) * desat) * k, (c.b + (L - c.b) * desat) * k); return '#' + c.getHexString(); };
  const PINES = ['#346832', '#3d7438', '#2e602d']; // (they rendered nearly black in the woods)
  const FALLN = noise2(4711);
  // mostly green, with fall in patches (whole stands of red and gold together, like the reference) rather than sprinkled
  const leafColor = (r, x, z, f = 0.55) => { const pch = x == null ? 0.3 : clamp01((FALLN.fbm(x * f, z * f, 3) - 0.47) / 0.12); return r() < 0.1 + pch * 0.8 ? FALL[Math.floor(r() * FALL.length)] : STILL_GREEN[Math.floor(r() * STILL_GREEN.length)]; };

  // ------------------------------------------------------------------ helpers
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  // The camera's near plane grows with altitude, and it used to be what cleared the clouds out of a
  // descent -- as a hard cut, so a big puff could vanish in one frame. Now each puff dissolves over a band
  // around where that cut was (fade), and visible puffs report their depth (see) so the near plane is
  // pulled in under them and never clips one.
  const camNear = { root: null, base: 0.02, min: Infinity, fx: 0, fy: 0, fz: -1,
    depth(p, cam) { return (p.x - cam.x) * this.fx + (p.y - cam.y) * this.fy + (p.z - cam.z) * this.fz; },
    fade(p, cam) { const t = clamp01((this.depth(p, cam) - this.base * 0.9) / Math.max(this.base * 0.3, 1e-3)); return t * t * (3 - 2 * t); },
    see(p, cam) { const z = this.depth(p, cam); if (z > 0 && z < this.min) this.min = z; } };
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  const easeOut = (u) => 1 - Math.pow(1 - u, 3);
  const easeIn = (u) => u * u * u;
  const backOut = (u) => { const c = 1.7; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
  // speed ramp: quick -> slow through the middle -> quick (0..1 -> 0..1)
  // cubic Hermite: from a (velocity va) to b (velocity vb) over u in [0, 1]; velocities are per unit u
  const herm = (a, va, b, vb, u) => { const u2 = u * u, u3 = u2 * u; return a.clone().multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(va, u3 - 2 * u2 + u).addScaledVector(b, -2 * u3 + 3 * u2).addScaledVector(vb, u3 - u2); };
  const ramp = (u) => { const s = 0.62; return u + (s / (2 * Math.PI)) * -Math.sin(2 * Math.PI * u) * 0.9; };
  function pointIn(rings, x, y) {
    let inside = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function noiseTex(THREE, base, spread, size, seed) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d'), r = rng(seed);
    const c = new THREE.Color(base); x.fillStyle = '#' + c.getHexString(); x.fillRect(0, 0, size, size);
    for (let i = 0; i < size * size / 5; i++) {
      const cc = c.clone().offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.1, (r() - 0.5) * spread);
      x.fillStyle = '#' + cc.getHexString(); const s = 1 + r() * 3; x.fillRect(r() * size, r() * size, s, s);
    }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  function waterNormal(THREE, seed, k0 = 1, kN = 3, nW = 9) { // kN: how fine the ripples get (cycles per tile)
    const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const x = cv.getContext('2d'), img = x.createImageData(n, n), r = rng(seed);
    const waves = Array.from({ length: nW }, () => ({ kx: Math.round((r() * kN + k0)) * (r() < 0.5 ? -1 : 1), ky: Math.round(r() * kN + k0), ph: r() * 6.28, a: 0.2 + r() * 0.4 }));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let dx = 0, dy = 0; for (const w of waves) { const p = (w.kx * i + w.ky * j) / n * 6.283 + w.ph; const c = Math.cos(p) * w.a; dx += c * w.kx; dy += c * w.ky; }
      const k = (j * n + i) * 4, g2 = 10 * 3 / (kN + k0 - 1); img.data[k] = 128 + dx * g2; img.data[k + 1] = 128 + dy * g2; img.data[k + 2] = 255; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function skyTex(THREE, stops) {
    const cv = document.createElement('canvas'); cv.width = 2; cv.height = 512; const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
    stops.forEach(([o, c]) => g.addColorStop(o, c)); x.fillStyle = g; x.fillRect(0, 0, 2, 512);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function fieldTex(THREE, color) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const x = cv.getContext('2d');
    for (let i = 0; i < 10; i++) { x.fillStyle = i % 2 ? '#3f8a35' : '#4a9a3d'; x.fillRect(i * 25.6, 0, 25.6, 128); }
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 2; x.strokeRect(10, 8, 236, 112);
    for (let i = 1; i < 10; i++) { x.beginPath(); x.moveTo(10 + i * 23.6, 8); x.lineTo(10 + i * 23.6, 120); x.stroke(); }
    x.fillStyle = color; x.fillRect(10, 8, 24, 112); x.fillRect(222, 8, 24, 112);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }

  // A map in its own units: projection, extruded land, ribbons along lines, scatter tests.
  function makeMap(THREE, o) {
    const kx = Math.cos(o.lat * D2R) * 111.32 / o.k, kz = 110.57 / o.k;
    const P = (lat, lon) => ({ x: (lon - o.lon) * kx, z: -(lat - o.lat) * kz });
    const ringXY = (ring) => ring.map(([lon, lat]) => [(lon - o.lon) * kx, (lat - o.lat) * kz]);
    function shapes(polys) {
      return polys.map((poly) => {
        const [outer, ...holes] = poly.map(ringXY);
        const sh = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
        for (const h of holes) sh.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
        return sh;
      });
    }
    // corner-cutting (Chaikin): a beveled coastline spikes out at every sharp corner of its outline
    // (the bevel's offset overshoots), so beveled outlines get their corners rounded first
    const chaikin = (ring, n) => { let r = ring; for (let k = 0; k < n; k++) { const out = []; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } r = out; } return r; };
    function extrude(polys, depth, mats, y0 = 0, bevel) {
      if (bevel) polys = polys.map((poly) => poly.map((ring) => (ring.length > 6 ? chaikin(ring, 2) : ring))); // each polygon is a list of rings
      const g = new THREE.ExtrudeGeometry(shapes(polys), bevel ? { depth, bevelEnabled: true, bevelThickness: bevel.t, bevelSize: bevel.s, bevelOffset: -bevel.s, bevelSegments: 2, curveSegments: 1 } : { depth, bevelEnabled: false, curveSegments: 1 });
      const m = new THREE.Mesh(g, mats); m.rotation.x = -Math.PI / 2; m.position.y = y0; m.receiveShadow = true; return m;
    }
    function ribbon(lines, y, width, mat, closed) {
      const pos = [], drape = typeof y === 'function', Y = drape ? y : () => y;
      for (const line of lines) {
        let r = ringXY(line);
        if (drape) { const out = [r[0]]; for (let i = 1; i < r.length; i++) { const [ax, an] = r[i - 1], [bx, bn] = r[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bn - an) / 0.025)); for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, an + (bn - an) * k / n]); } r = out; } // (draped finely, so hills between samples can't rise over it)
        // corners shared between neighbouring pieces (a mitred join), so a bend is one smooth strip -- each piece
        // squared off on its own left notches and overlaps at every turn; each edge draped at its own ground height
        const side = r.map((pt, i) => { const p0 = r[Math.max(0, i - 1)], p1 = r[Math.min(r.length - 1, i + 1)]; let dx = p1[0] - p0[0], dz = -(p1[1] - p0[1]); const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
          let k = 1; if (i > 0 && i < r.length - 1) { const ax = r[i][0] - r[i - 1][0], az = -(r[i][1] - r[i - 1][1]), al = Math.hypot(ax, az) || 1; k = 1; }
          const px = -dz * width / 2 * k, pz = dx * width / 2 * k, x = pt[0], z = -pt[1]; return { l: [x - px, Y(x - px, z - pz), z - pz], r: [x + px, Y(x + px, z + pz), z + pz] }; });
        // (a triangle that flips over -- where the joined corners cross on a hairpin -- is dropped: it showed as shards)
        const down = (p, q, w) => (q[2] - p[2]) * (w[0] - p[0]) - (q[0] - p[0]) * (w[2] - p[2]) < 0;
        for (let i = 0; i < r.length - 1; i++) { const a = side[i].l, b = side[i].r, c = side[i + 1].r, d = side[i + 1].l;
          if (down(a, c, b)) pos.push(...a, ...c, ...b); if (down(a, d, c)) pos.push(...a, ...d, ...c); // (NB: these face down -- a ribbon meant to be seen needs side: DoubleSide)
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
    }
    // a polyline as a path you can sample by distance (cars, trains)
    function path(line) {
      const pts = ringXY(line).map(([x, n]) => ({ x, z: -n })), acc = [0];
      for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
      const len = acc[acc.length - 1];
      const at = (d) => { d = ((d % len) + len) % len; let i = 1; while (i < acc.length - 1 && acc[i] < d) i++; const t = (d - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1); return { x: lerp(pts[i - 1].x, pts[i].x, t), z: lerp(pts[i - 1].z, pts[i].z, t), a: Math.atan2(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z) }; };
      return { len, at };
    }
    const inPolys = (polysXY, x, z) => polysXY.some((rings) => pointIn(rings, x, -z));
    return { P, ringXY, extrude, ribbon, path, inPolys, kx, kz };
  }
  // Layers that lie flat on top of each other (town over land, fields and streets over the
  // town, roads over those; states over land and borders/highways over states) are only a
  // millimeter or two apart in the model -- far from the camera the depth buffer can't tell
  // them apart and they flicker through each other (z-fighting). Each layer is pushed
  // toward the camera in depth by its place in the stack instead.
  const layer = (m, n) => { m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -n * 4; return m; };
  function scatter(THREE, parent, geo, mat, list, castShadow) {
    if (!list.length) return null;
    // big lists (the forests: 100k+ instances) are split into a grid of blocks, each its own instanced mesh
    // with a tight bounding sphere, so whatever is behind the camera or off-screen (and outside the
    // shadow camera) is skipped instead of drawing every tree in the world every sub-frame
    if (list.length > 3000) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const it of list) { x0 = Math.min(x0, it.x); x1 = Math.max(x1, it.x); z0 = Math.min(z0, it.z); z1 = Math.max(z1, it.z); }
      const N = Math.min(24, Math.max(2, Math.round(Math.sqrt(list.length / 800)))), cw = (x1 - x0) / N + 1e-6, ch = (z1 - z0) / N + 1e-6, cells = new Map();
      for (const it of list) { const k = Math.min(N - 1, Math.floor((it.x - x0) / cw)) * N + Math.min(N - 1, Math.floor((it.z - z0) / ch)); (cells.get(k) || cells.set(k, []).get(k)).push(it); }
      const grp = new THREE.Group(); parent.add(grp);
      for (const part of cells.values()) { const m = scatter(THREE, grp, geo, mat, part.length > 3000 ? part : part, castShadow); if (m) m.userData.block = true; }
      return grp;
    }
    const m = new THREE.InstancedMesh(geo, mat, list.length), q = new THREE.Object3D(), c = new THREE.Color();
    list.forEach((it, i) => { q.position.set(it.x, it.y, it.z); q.rotation.set(it.rx || 0, it.ry || 0, 0); q.scale.set(it.sx || it.s, it.sy || it.s, it.sz || it.s); q.updateMatrix(); m.setMatrixAt(i, q.matrix); c.set(it.c); m.setColorAt(i, c); });
    m.castShadow = !!castShadow; m.receiveShadow = true; m.computeBoundingSphere(); m.userData.sMax = list.reduce((a, it) => Math.max(a, it.s || 0, it.sx || 0, it.sy || 0, it.sz || 0), 0); parent.add(m); return m;
  }


  // The tops of the woods, on a coarse grid: the camera treats the canopy as ground, so it skims
  // over treetops instead of flying through them (or parking behind a wall of them)
  function canopy(trees, cell) {
    const m = new Map(), key = (i, j) => i * 100003 + j;
    for (const t of trees) { const top2 = t.y + (t.sy || t.s) * 0.55, rr = Math.ceil((t.s * 0.6) / cell); const i0 = Math.floor(t.x / cell), j0 = Math.floor(t.z / cell);
      for (let di = -rr; di <= rr; di++) for (let dj = -rr; dj <= rr; dj++) { const k = key(i0 + di, j0 + dj); if (!(m.get(k) >= top2)) m.set(k, top2); } }
    return (x, z) => { const fx = x / cell - 0.5, fz = z / cell - 0.5, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, g2 = (a, b) => m.get(key(a, b)) || -1e9;
      const a = g2(i, j), b = g2(i + 1, j), c = g2(i, j + 1), d = g2(i + 1, j + 1); if (Math.max(a, b, c, d) < -1e8) return -1e9; const f = (q) => (q < -1e8 ? Math.max(a, b, c, d) - 0.02 : q);
      return (f(a) * (1 - u) + f(b) * u) * (1 - v) + (f(c) * (1 - u) + f(d) * u) * v; };
  }
  // ------------------------------------------------------------------ nothing clips
  // Footprints of everything solid (houses, roads, landmarks, stadiums) in a spatial hash, so
  // trees never grow through them.
  function keepOut(cell) {
    const m = new Map(), key = (i, j) => i * 100003 + j;
    return {
      add(x, z, rr) { for (let i = Math.floor((x - rr) / cell); i <= Math.floor((x + rr) / cell); i++) for (let j = Math.floor((z - rr) / cell); j <= Math.floor((z + rr) / cell); j++) { const k = key(i, j); if (!m.has(k)) m.set(k, []); m.get(k).push([x, z, rr]); } },
      line(pts, rr, step) { for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step)); for (let k = 0; k <= n; k++) this.add(ax + (bx - ax) * k / n, az + (bz - az) * k / n, rr); } },
      hit(x, z, rr) { const l = m.get(key(Math.floor(x / cell), Math.floor(z / cell))); if (l) for (const [a, b, q] of l) if (Math.hypot(a - x, b - z) < q + rr) return true;
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { if (!di && !dj) continue; const l2 = m.get(key(Math.floor(x / cell) + di, Math.floor(z / cell) + dj)); if (l2) for (const [a, b, q] of l2) if (Math.hypot(a - x, b - z) < q + rr) return true; }
        return false; },
    };
  }
  // A straight course for a boat that stays in open water (with `clear` room on every side) for
  // the whole video: tries headings from the spot, then other spots. null if nothing fits.
  function waterCourse(r, wet, pick, v, clear, secs = 72) {
    const ok = (x, z) => wet(x, z) && wet(x + clear, z) && wet(x - clear, z) && wet(x, z + clear) && wet(x, z - clear);
    for (let tries = 0; tries < 60; tries++) {
      const [x0, z0] = pick(); if (!ok(x0, z0)) continue;
      for (let h = 0; h < 12; h++) {
        const a = r() * 6.283; let good = true;
        for (let t = 0; t <= secs && good; t += 1.5) { const d = t * v; good = ok(x0 + Math.cos(a) * d, z0 - Math.sin(a) * d); }
        if (good) return { x0, z0, a };
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ noise (terrain)
  function noise2(seed) {
    const h = (ix, iz) => { const v = Math.sin(ix * 127.1 + iz * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };
    const sm = (t) => t * t * (3 - 2 * t);
    const n = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z), fx = sm(x - ix), fz = sm(z - iz);
      const a = h(ix, iz), b = h(ix + 1, iz), c = h(ix, iz + 1), d = h(ix + 1, iz + 1); return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz; };
    const fbm = (x, z, o = 5) => { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < o; i++) { s += a * n(x * f + i * 17.3, z * f - i * 9.1); t += a; a *= 0.5; f *= 2.03; } return s / t; };
    const ridged = (x, z, o = 5) => { let s = 0, a = 0.5, f = 1, t = 0, w = 1; for (let i = 0; i < o; i++) { let v = 1 - Math.abs(n(x * f + i * 31.7, z * f + i * 11.3) * 2 - 1); v *= v; s += a * v * w; w = Math.min(1, v * 1.6); t += a; a *= 0.5; f *= 2.1; } return s / t; };
    return { n, fbm, ridged };
  }
  // A polygon set drawn into a canvas, sampled at any (x, z): fast point-in-land tests and a
  // blurred version that fades to 0 toward the coast.
  function rasterMask(polysXY, box, px, blur) {
    const W = Math.round((box.x1 - box.x0) / px), H = Math.round((box.z1 - box.z0) / px), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    // the union of the polygons (each filled on its own, its holes kept -- one even-odd path made overlapping
    // outlines cancel into fake lakes), drawn sharp, then blurred as a whole (no seams along shared borders)
    const sh = document.createElement('canvas'); sh.width = W; sh.height = H; const sg = sh.getContext('2d'); sg.fillStyle = '#000'; sg.fillRect(0, 0, W, H); sg.fillStyle = '#fff';
    for (const rings of polysXY) { sg.beginPath(); for (const ring of rings) ring.forEach(([x, n], i) => { const X = (x - box.x0) / px, Y = (-n - box.z0) / px; if (i) sg.lineTo(X, Y); else sg.moveTo(X, Y); }); sg.fill('evenodd'); }
    const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); if (blur) g.filter = `blur(${blur}px)`; g.drawImage(sh, 0, 0);
    const d = g.getImageData(0, 0, W, H).data;
    return (x, z) => { const X = (x - box.x0) / px - 0.5, Y = (z - box.z0) / px - 0.5, i = Math.floor(X), j = Math.floor(Y);
      if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return 0; const fx = X - i, fy = Y - j, v = (a, b) => d[((j + b) * W + (i + a)) * 4] / 255;
      return v(0, 0) * (1 - fx) * (1 - fy) + v(1, 0) * fx * (1 - fy) + v(0, 1) * (1 - fx) * fy + v(1, 1) * fx * fy; };
  }

  // A patchwork of farm fields (golden stubble, plowed brown, green pasture, pale hay) in tilted
  // blocks with dark hedgerows between them. Returns how much of a field covers (x, z) and its color.
  const FIELDS = ['#80a04a', '#86a64e', '#7a9a46', '#8ea852', '#8a9c55', '#93a05a', '#7c9848', '#958f62', '#84a04c']; // late-fall fields as bright as the grass around them: hay, fading green, harvested stubble
  function fieldAt(NZ, x, z, cell, out) {
    const ang = NZ.n(x * 0.08, z * 0.08) * 1.4, ca = Math.cos(ang), sa = Math.sin(ang), u = (x * ca - z * sa) / cell, v = (x * sa + z * ca) / (cell * 0.7);
    const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
    const hsh = Math.sin(iu * 91.7 + iv * 47.3) * 43758.5453, k = hsh - Math.floor(hsh);
    const edge = Math.min(fu, 1 - fu, fv, 1 - fv); // 0 at the hedgerow
    out.setStyle(FIELDS[Math.floor(k * FIELDS.length)]).convertSRGBToLinear();
    // stripes of plowing / mowing inside each field
    out.multiplyScalar(0.93 + 0.07 * Math.sin((k > 0.5 ? fu : fv) * 40));
    return edge < 0.05 ? -1 : 1; // -1: hedgerow
  }

  // The ground's look painted into one big texture (fields, hedgerows, canopy, town/country,
  // rock) -- per pixel, so edges are crisp; per-vertex color was ~1.6 km apart and smeared.
  // colorAt(x, z, h, out) fills a linear THREE.Color; h comes from the terrain grid.
  function paintGround(THREE, box, TW, grid, colorAt) {
    const TH = Math.round(TW * (box.z1 - box.z0) / (box.x1 - box.x0)), cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
    const g = cv.getContext('2d'), img = g.createImageData(TW, TH), d = img.data, c = new THREE.Color();
    const fcv = document.createElement('canvas'); fcv.width = TW; fcv.height = TH; const fg = fcv.getContext('2d'), fimg = fg.createImageData(TW, TH), fd = fimg.data;
    const hAt = (x, z) => { const fi = (x - box.x0) / (box.x1 - box.x0) * grid.NX, fj = (z - box.z0) / (box.z1 - box.z0) * grid.NZ, i = Math.min(grid.NX - 1, Math.max(0, Math.floor(fi))), j = Math.min(grid.NZ - 1, Math.max(0, Math.floor(fj))), u = fi - i, v = fj - j, at = (a, b) => grid.h[(j + b) * (grid.NX + 1) + i + a];
      return at(0, 0) * (1 - u) * (1 - v) + at(1, 0) * u * (1 - v) + at(0, 1) * (1 - u) * v + at(1, 1) * u * v; };
    for (let py = 0; py < TH; py++) for (let px = 0; px < TW; px++) {
      const x = box.x0 + (px + 0.5) / TW * (box.x1 - box.x0), z = box.z0 + (py + 0.5) / TH * (box.z1 - box.z0);
      c.farm = 0; colorAt(x, z, hAt(x, z), c); const fw = c.farm || 0; c.convertLinearToSRGB(); const o = (py * TW + px) * 4;
      d[o] = Math.min(255, c.r * 255); d[o + 1] = Math.min(255, c.g * 255); d[o + 2] = Math.min(255, c.b * 255); d[o + 3] = 255;
      fd[o] = fd[o + 1] = fd[o + 2] = Math.round(clamp01(fw) * 255); fd[o + 3] = 255;
    }
    g.putImageData(img, 0, 0); fg.putImageData(fimg, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    const ft = new THREE.CanvasTexture(fcv); ft.flipY = false; ft.colorSpace = THREE.NoColorSpace; ft.minFilter = THREE.LinearMipmapLinearFilter;
    t.userData.farm = ft; return t;
  }

  // Farm fields drawn by the terrain's shader, per pixel on screen: crisp field edges, hedgerows and
  // plow lines at any distance (painted into the ground texture they were ~10 px each: blocky). The
  // painted texture's farm mask says where fields go; the pattern itself is computed here.
  function fieldShader(THREE, mat, farmTex, cell, night) {
    const cols = FIELDS.map((h) => { const c = new THREE.Color(h).convertSRGBToLinear(); if (night) { const L = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; c.setRGB(c.r + (L - c.r) * 0.6, c.g + (L - c.g) * 0.6, c.b + (L - c.b) * 0.6).multiplyScalar(0.3); } return c; }); // (at night as muted as the woods, or the fields glow green)
    // (field edges as dark hedgerows / tree lines: the pale lines read as a map grid)
    const U = { uFarm: { value: farmTex }, uCell: { value: cell }, uFields: { value: cols }, uHedge: { value: new THREE.Color('#3f5a2a').convertSRGBToLinear().multiplyScalar(night ? 0.5 : 1) } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = `varying vec3 vWPos; uniform sampler2D uFarm; uniform float uCell; uniform vec3 uFields[${cols.length}]; uniform vec3 uHedge;
        float fh21(vec2 p) { return fract(sin(dot(p, vec2(91.7, 47.3))) * 43758.5453); }
        float fvn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fh21(i), fh21(i + vec2(1, 0)), f.x), mix(fh21(i + vec2(0, 1)), fh21(i + vec2(1, 1)), f.x), f.y); }
        ` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        { float farm = texture2D(uFarm, vMapUv).r;
          if (farm > 0.01) {
            vec2 xz = vWPos.xz; float ang = fvn(xz * 0.08) * 1.4, ca = cos(ang), sa = sin(ang);
            vec2 q = vec2((xz.x * ca - xz.y * sa) / uCell, (xz.x * sa + xz.y * ca) / (uCell * 0.7)), id = floor(q), f = fract(q);
            float k = fh21(id + 17.0); int ix = int(min(${cols.length - 1}.0, floor(k * ${cols.length}.0)));
            vec3 fc = uFields[0]; for (int i = 0; i < ${cols.length}; i++) if (i == ix) fc = uFields[i];
            float sx = k > 0.5 ? f.x : f.y, fade = 1.0 - clamp(fwidth(sx) * 18.0, 0.0, 1.0); // plow lines fade out before they'd shimmer
            fc *= 1.0 + 0.07 * sin(sx * 40.0) * fade;
            float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), aa = fwidth(edge) * 1.2;
            float hedge = (1.0 - smoothstep(0.012, 0.012 + aa + 0.003, edge)) * 0.25;
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(fc, uHedge, hedge * 0.9), farm * 0.88);
          }
          // grass texture, per pixel in world space: broad mottling (lusher and drier patches), clumps of
          // tufts, and a fine grain -- each layer fading out before it gets small enough to shimmer
          { vec2 xz = vWPos.xz / uCell;
            float m1 = fvn(xz * 0.9) * 0.6 + fvn(xz * 2.3 + 7.1) * 0.4;
            float g2 = fvn(xz * 9.0 + 3.3), fd2 = 1.0 - clamp(length(fwidth(xz * 9.0)) * 1.2, 0.0, 1.0);
            float g3 = fvn(xz * 31.0 + 9.7), fd3 = 1.0 - clamp(length(fwidth(xz * 31.0)) * 1.2, 0.0, 1.0);
            float grassy = (1.0 - farm * 0.6) * smoothstep(0.02, 0.12, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.8); // green ground only (not sand, roads, fields)
            vec3 lush = diffuseColor.rgb * vec3(0.78, 0.95, 0.76), dry = diffuseColor.rgb * vec3(1.18, 1.08, 0.8);
            vec3 c = mix(lush, dry, smoothstep(0.35, 0.7, m1));
            c *= 1.0 + (g2 - 0.5) * 0.3 * fd2 + (g3 - 0.5) * 0.2 * fd3;
            diffuseColor.rgb = mix(diffuseColor.rgb, c, grassy); } }`);
    };
    mat.customProgramCacheKey = () => 'fields' + cols.length;
  }

  // ------------------------------------------------------------------ the sea
  // The water knows how close it is to land (a blurred raster of the coast): deep blue out at sea
  // fading smoothly to turquoise in the shallows, foam lines rolling in toward the beach, and a soft
  // white surf edge -- instead of three flat stepped bands. uTime animates the swells.
  // The coastline as a signed distance field (exact Euclidean distance transform of the land raster):
  // sd(x, z) is the distance to the shore, + on land, - at sea. Shapes the beaches (thin land like Long
  // Island's forks keeps its full shape -- a blur would shrink it away) and the waves, whose contours
  // then run parallel to the visible shore. nearTex(dFar): 1 at the shore fading to 0 at dFar offshore.
  function sdfField(THREE, polysXY, box, px, closeR = 3) {
    const W = Math.round((box.x1 - box.x0) / px), H = Math.round((box.z1 - box.z0) / px), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff';
    // round off stair-stepped corners in the shoreline data (corner cutting keeps thin land intact, unlike a blur);
    // small islands keep their shape (cutting would shrink them away)
    const cut = (ring) => { let rr = ring; for (let k = 0; k < 3; k++) { const o2 = []; for (let i = 0; i < rr.length; i++) { const a2 = rr[i], b2 = rr[(i + 1) % rr.length]; o2.push([a2[0] * 0.75 + b2[0] * 0.25, a2[1] * 0.75 + b2[1] * 0.25], [a2[0] * 0.25 + b2[0] * 0.75, a2[1] * 0.25 + b2[1] * 0.75]); } rr = o2; } return rr; };
    const big = (ring) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return ring.length > 6 && Math.hypot(x1 - x0, y1 - y0) > 30 * px; };
    // each polygon filled on its own (with its holes): overlapping outlines (states over the land) union, instead of cancelling into fake lakes
    for (const rings of polysXY) { g.beginPath(); for (const ring0 of rings) (big(ring0) ? cut(ring0) : ring0).forEach(([x, n], i) => { const X = (x - box.x0) / px, Y = (-n - box.z0) / px; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.fill('evenodd'); }
    const img = g.getImageData(0, 0, W, H).data, N = W * H, land = new Uint8Array(N); for (let i = 0; i < N; i++) land[i] = img[i * 4] > 127 ? 1 : 0;
    const INF = 1e20, edt = (src) => { // squared distance (in pixels) to the nearest src cell (Felzenszwalb & Huttenlocher)
      const D = new Float64Array(N), n = Math.max(W, H), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
      const pass = (len) => { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let q = 1; q < len; q++) { let s2 = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); while (s2 <= z[k]) { k--; s2 = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); } k++; v[k] = q; z[k] = s2; z[k + 1] = INF; }
        k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; } };
      for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = src(x + y * W) ? 0 : INF; pass(H); for (let y = 0; y < H; y++) D[x + y * W] = d[y]; }
      for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = D[x + y * W]; pass(W); for (let x = 0; x < W; x++) D[x + y * W] = d[x]; }
      return D; };
    // close hairline gaps: neighboring outlines (a town and the next town over, two states) don't quite
    // meet, and the slivers between them read as winding sandy "rivers". Grow the land by closeR pixels,
    // then shrink it back: slivers fill in, real rivers and bays (wider than ~2 closeR) stay open
    if (closeR > 0) { const r2 = closeR * closeR, grown = edt((i) => land[i]), back = edt((i) => grown[i] > r2); for (let i = 0; i < N; i++) land[i] = back[i] > r2 ? 1 : 0; }
    const toLand = edt((i) => land[i]), toSea = edt((i) => !land[i]), sdv = new Float32Array(N);
    for (let i = 0; i < N; i++) sdv[i] = (land[i] ? Math.sqrt(toSea[i]) - 0.5 : 0.5 - Math.sqrt(toLand[i])) * px;
    for (let pass = 0; pass < 4; pass++) { const t2 = new Float32Array(N); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0, c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) { a += sdv[xx + yy * W]; c++; } } t2[x + y * W] = a / c; } sdv.set(t2); } // four soft passes: the pixel corners of the raster round off into a smooth shoreline
    const sd = (x, z) => { const X = (x - box.x0) / px - 0.5, Y = (z - box.z0) / px - 0.5, i = Math.max(0, Math.min(W - 2, Math.floor(X))), j = Math.max(0, Math.min(H - 2, Math.floor(Y))), fx = clamp01(X - i), fy = clamp01(Y - j);
      const a = sdv[i + j * W], b = sdv[i + 1 + j * W], c = sdv[i + (j + 1) * W], e = sdv[i + 1 + (j + 1) * W]; return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy; };
    // (downsampled to fit the GPU's texture size limit: Branford's wide sea box at full resolution is ~9600
    // pixels across, over the limit, so the texture never uploaded and the whole sea read as deep water --
    // no shallows, no surf)
    const nearTex = (dFar, maxPx = 6000, shift = 0) => { const k = Math.max(1, Math.ceil(Math.max(W, H) / maxPx)), W2 = Math.ceil(W / k), H2 = Math.ceil(H / k), d8 = new Uint8Array(W2 * H2);
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) d8[x + y * W2] = Math.round(255 * clamp01(1 + (sd(box.x0 + (x + 0.5) * (box.x1 - box.x0) / W2, box.z0 + (y + 0.5) * (box.z1 - box.z0) / H2) - shift) / dFar));
      const t = new THREE.DataTexture(d8, W2, H2, THREE.RedFormat, THREE.UnsignedByteType); t.unpackAlignment = 1; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    return { sd, nearTex };
  }
  function shoreWater(THREE, mat, polysXY, box, px, o) {
    const W = Math.round((box.x1 - box.x0) / px), H = Math.round((box.z1 - box.z0) / px), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), draw = (blur, alpha) => { g.save(); g.filter = `blur(${blur}px)`; g.globalAlpha = alpha; g.fillStyle = '#fff'; g.beginPath(); for (const rings of polysXY) for (const ring of rings) ring.forEach(([x, n], i) => { const X = (x - box.x0) / px, Y = (-n - box.z0) / px; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.fill('evenodd'); g.restore(); };
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
    let tex; if (o.field) tex = o.field.nearTex(o.dFar, 6000, o.shift || 0); // distance to the true shore: wave crests run parallel to it
    else { draw(o.near, 0.55); draw(o.far, 0.45); tex = new THREE.CanvasTexture(cv); tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; }
    const U = { uShore: { value: tex }, uBox: { value: new THREE.Vector4(box.x0, box.z0, box.x1, box.z1) }, uTime: { value: 0 }, uDeep: { value: new THREE.Color(o.deep).convertSRGBToLinear() }, uShallow: { value: new THREE.Color(o.shallow).convertSRGBToLinear() }, uFoamK: { value: o.foam }, uRip: { value: o.ripple }, uSurfIn: { value: o.surfIn || 0.95 } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vWPos; uniform sampler2D uShore; uniform vec4 uBox; uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform float uFoamK; uniform float uRip; uniform float uSurfIn;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 suv = (vWPos.xz - uBox.xy) / (uBox.zw - uBox.xy);
          float near = (suv.x > 0.0 && suv.y > 0.0 && suv.x < 1.0 && suv.y < 1.0) ? clamp(texture2D(uShore, suv).r * ${o.field ? '1.0' : '1.9'}, 0.0, 1.0) : 0.0;
          diffuseColor.rgb = mix(uDeep, uShallow, smoothstep(0.03, 0.85, near));
          // broad, slowly drifting patches of slightly lighter and darker water (wind slicks), so open sea isn't one flat color
          float slick = sin(vWPos.x * 3.1 * uRip + vWPos.z * 1.9 * uRip + uTime * 0.07) * sin(vWPos.z * 4.3 * uRip - vWPos.x * 1.2 * uRip - uTime * 0.05) + 0.5 * sin(vWPos.x * 9.7 * uRip - vWPos.z * 7.9 * uRip);
          diffuseColor.rgb *= 1.0 + 0.06 * slick;
          // swells rolling in toward the beach, wobbling along the coast, foaming as they get close
          float wob = sin(vWPos.x * 2.3 * uRip + vWPos.z * 1.7 * uRip) * 0.5 + sin(vWPos.x * 5.1 * uRip - vWPos.z * 3.3 * uRip + uTime * 0.4) * 0.25;
          float swell = sin(near * 30.0 - uTime * 1.4 + wob * 1.6);
          // only in a band along the open coast: narrow rivers, harbors and lakes are "near shore"
          // all the way across, and foaming them looked like white/grey water
          float band = smoothstep(0.55, 0.8, near) * (1.0 - smoothstep(0.93, 0.99, near));
          float foam = band * smoothstep(0.78, 1.0, swell) * 0.32 + smoothstep(0.84, 0.92, near) * (1.0 - smoothstep(uSurfIn, 1.0, near)) * (0.45 + 0.2 * sin(uTime * 2.0 + wob * 3.0));
          foam *= uFoamK;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), clamp(foam, 0.0, 1.0));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.85, clamp(foam, 0.0, 1.0));');
    };
    mat.customProgramCacheKey = () => 'shoreWater';
    return (t) => { U.uTime.value = t; };
  }

  // A boat's wake: churned white water right behind the stern, then the two arms of a V spreading
  // out at the classic ~20 degree angle and fading away -- one shared texture, gently scrolled.
  let wakeTexCache = null;
  function wakeTex(THREE) {
    if (wakeTexCache) return wakeTexCache;
    const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), r = rng(42);
    g.clearRect(0, 0, W, H);
    // x = 0 is the stern (right side of the canvas is far behind); the V opens toward the left edge
    const arm = (sign) => { for (let i = 0; i < 260; i++) { const t = r(), x = W * t, y = H / 2 + sign * t * H * 0.46 + (r() - 0.5) * 6 * (0.3 + t), a = (1 - t) * 0.55 * (0.5 + r() * 0.5), rad = 2 + t * 5 + r() * 3;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill(); } };
    arm(1); arm(-1);
    // the propwash: a churning white trail down the middle, brightest at the stern
    for (let i = 0; i < 420; i++) { const t = Math.pow(r(), 1.6), x = W * t * 0.75, y = H / 2 + (r() - 0.5) * (10 + t * 60), a = (1 - t) * 0.5 * r(), rad = 3 + t * 10 + r() * 4;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.ClampToEdgeWrapping; wakeTexCache = t; return t;
  }
  // a wake mesh for a boat of length `hullL`, trailing `L` behind it (x negative is astern)
  function wakeMesh(THREE, hullL, L, night) {
    const g = new THREE.PlaneGeometry(L, L * 0.75); g.rotateX(-Math.PI / 2); g.rotateY(Math.PI); // texture's stern at the boat
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: wakeTex(THREE), transparent: true, opacity: night ? 0.35 : 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
    m.position.set(-hullL * 0.45 - L / 2, -0.002, 0); return m;
  }

  // ------------------------------------------------------------------ smooth models
  // Three's sphere-ish shapes store every triangle separately, so computeVertexNormals gives each
  // triangle its own flat normal: faceted, gem-like trees. Welding the shared corners into one
  // vertex (by position) makes the normals average across neighbors: smooth shading.
  function weld(THREE, g) {
    const p = g.attributes.position, map = new Map(), idx = [], pos = [], col = [], hasC = !!g.attributes.color, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const k = Math.round(p.getX(i) * 1e4) + ',' + Math.round(p.getY(i) * 1e4) + ',' + Math.round(p.getZ(i) * 1e4);
      let j = map.get(k); if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); if (hasC) col.push(c.getX(i), c.getY(i), c.getZ(i)); }
      idx.push(j);
    }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (hasC) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    out.setIndex(idx); out.computeVertexNormals(); return out;
  }
  // A unit box with softly rounded edges and smooth normals on the rounds (radius `rr` of the
  // unit): houses, cars, train cars, towers read as painted wooden models, not razor-edged boxes.
  function roundBox(THREE, rr = 0.12, seg = 4) {
    const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), lim = 0.5 - rr;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); c.set(Math.max(-lim, Math.min(lim, v.x)), Math.max(-lim, Math.min(lim, v.y)), Math.max(-lim, Math.min(lim, v.z))); d.subVectors(v, c);
      if (d.lengthSq() > 1e-10) { d.normalize(); v.copy(c).addScaledVector(d, rr); p.setXYZ(i, v.x, v.y, v.z); n.setXYZ(i, d.x, d.y, d.z); }
    }
    return g;
  }
  // A gabled roof (a ridge, two slopes, a little overhang), pre-turned so the old instance
  // rotation (ry + 45 degrees, made for a 4-sided pyramid) lines it up with the house again.
  function gableRoof(THREE) {
    const W = 0.62, D = 0.62, H = 0.5, o = 0.06, P = [[-W - o, -H, -D - o], [W + o, -H, -D - o], [W + o, -H, D + o], [-W - o, -H, D + o], [-W - o, H, 0], [W + o, H, 0]];
    const T = [[0, 4, 5], [0, 5, 1], [3, 2, 5], [3, 5, 4], [0, 3, 4], [1, 5, 2], [0, 1, 2], [0, 2, 3]], pos = [];
    for (const t of T) for (const k of t) pos.push(...P[k]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; // axis-aligned (ridge along x): a pre-rotated roof sheared into a rhombus under any non-uniform scale
  }
  // A boat hull: a flattened pill (rounded bow and stern, curved sides) instead of a box.
  function hullGeo(THREE, L, H, W) { const g = new THREE.CapsuleGeometry(W / 2, Math.max(0.001, L - W), 6, 16); g.rotateZ(Math.PI / 2); g.scale(1, H / W, 1); return g; }
  // A sail: a thin curved triangle (a little belly in it), double-sided.
  function sailGeo(THREE, w, h) {
    const pos = [], N = 6;
    const P = (u, v) => [u * w * (1 - v), v * h, Math.sin(u * Math.PI) * (1 - v) * w * 0.18];
    for (let j = 0; j < N; j++) { const v0 = j / N, v1 = (j + 1) / N; const a = P(0, v0), b = P(1, v0), c = P(0, v1), d = P(1, v1); pos.push(...a, ...b, ...c, ...b, ...d, ...c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); g.translate(-w * 0.15, 0, 0); return g;
  }

  // ------------------------------------------------------------------ life
  // Geese in V formations crossing the sky, wings flapping. `span` = wingspan in map units.
  function geese(THREE, root, r, n, box, span, night) {
    const wing = new THREE.BufferGeometry(), pts = [];
    for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) { const x0 = sd * k / 3 * span / 2, x1 = sd * (k + 1) / 3 * span / 2, y0 = Math.sin(k / 3 * 1.4) * span * 0.08, y1 = Math.sin((k + 1) / 3 * 1.4) * span * 0.08; pts.push(x0, y0, span * 0.08, x1, y1, span * 0.03, x0, y0, -span * 0.06, x1, y1, span * 0.03, x1, y1, -span * 0.02, x0, y0, -span * 0.06); }
    wing.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); wing.computeVertexNormals();
    const body = new THREE.CapsuleGeometry(span * 0.05, span * 0.22, 4, 10); body.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: night ? 0x2a2e36 : 0x4a4640, side: THREE.DoubleSide, roughness: 0.8 }), flocks = [];
    for (let f = 0; f < n; f++) {
      const fl = new THREE.Group(), birds = [], cnt = 7 + Math.floor(r() * 6);
      for (let i = 0; i < cnt; i++) { const b = new THREE.Group(), w = new THREE.Mesh(wing, mat), bd = new THREE.Mesh(body, mat); b.add(w, bd); const row = Math.ceil(i / 2), sd = i % 2 ? 1 : -1; b.position.set(sd * row * span * 0.9, 0, row * span * 1.3); fl.add(b); birds.push({ w, ph: r() * 6 }); }
      const a = r() * 6.283; fl.rotation.y = a; fl.position.set(lerp(box.x[0], box.x[1], r()), lerp(box.y[0], box.y[1], r()), lerp(box.z[0], box.z[1], r())); root.add(fl);
      flocks.push({ fl, birds, x0: fl.position.x, z0: fl.position.z, a, v: span * (6 + r() * 3) });
    }
    return (s) => { for (const f of flocks) { const d = s * f.v; f.fl.position.x = f.x0 - Math.sin(f.a) * d; f.fl.position.z = f.z0 - Math.cos(f.a) * d; for (const b of f.birds) b.w.scale.y = 0.4 + 0.9 * Math.abs(Math.sin(s * 5 + b.ph)); } };
  }
  // Wisps of chimney smoke: soft puffs rising, spreading and fading, over a few houses.
  function chimneySmoke(THREE, root, spots, size, night) {
    const tex = cloudTex(THREE, 501), puffs = [];
    for (const c of spots) for (let k = 0; k < 5; k++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, color: night ? 0x8890a0 : 0xf2f2f2, opacity: 0 })); root.add(sp); puffs.push({ sp, c, ph: k / 5 }); }
    return (s) => { for (const p of puffs) { const t = (s * 0.18 + p.ph + p.c.seed) % 1; p.sp.position.set(p.c.x + t * size * 1.4, p.c.y + t * size * 3.2, p.c.z - t * size * 0.5); p.sp.scale.set(size * (0.35 + t * 1.4), size * (0.25 + t), 1); p.sp.material.opacity = (night ? 0.25 : 0.5) * Math.sin(t * Math.PI); } };
  }

  // ------------------------------------------------------------------ softer shapes
  // Trees as round, lumpy clumps (not gems): a dense sphere pushed out by a few
  // big bumps, smooth-shaded, with vertex colors that darken toward the bottom
  // and into the creases -- a cheap stand-in for ambient occlusion.
  function leafClump(THREE, seed, detail = 3) {
    // A broadleaf crown like the reference's: a cluster of smooth leaf clumps (spheres) packed into a
    // rounded crown -- the seams between them, darker inside and underneath, sunlit on top. detail sets
    // how many clumps (3: 14 near the camera, 2: 9, 1: 6 far away). About 0.6 across, like before.
    const r = rng(seed), n = detail >= 3 ? 14 : detail === 2 ? 9 : 6, pos = [], col = [], idx = [];
    const centers = [[0, 0.02, 0, 0.34]];
    for (let k = 1; k < n; k++) { const a = k * 2.39996 + r() * 0.5, yy = lerp(-0.25, 0.75, (k + r() * 0.5) / n), rr = Math.sqrt(1 - yy * yy) * 0.36;
      centers.push([Math.cos(a) * rr, yy * 0.34 + 0.02, Math.sin(a) * rr, 0.17 + r() * 0.09 + (yy < 0.3 ? 0.04 : 0)]); }
    const base = weld(THREE, new THREE.IcosahedronGeometry(1, detail >= 3 ? 2 : 1)), bp = base.attributes.position, bi = base.index.array;
    for (const [cx, cy, cz, cr] of centers) { const o = pos.length / 3, tint = 0.9 + r() * 0.2;
      for (let i = 0; i < bp.count; i++) { const nx = bp.getX(i), ny = bp.getY(i), nz = bp.getZ(i), x = cx + nx * cr, y = cy + ny * cr * 0.92, z = cz + nz * cr;
        pos.push(x, y, z);
        const outer = Math.min(1, Math.hypot(x, z * 1.0, y - 0.02) / 0.55), top = Math.max(0, ny) * Math.max(0, (y + 0.1) / 0.6);
        const ao = (0.48 + 0.52 * outer) * (0.62 + 0.38 * Math.min(1, (y + 0.32) / 0.6)) * tint;
        col.push(Math.min(1.3, ao + top * 0.22), Math.min(1.3, ao + top * 0.18), Math.min(1.3, ao + top * 0.05)); }
      for (let i = 0; i < bi.length; i++) idx.push(bi[i] + o); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  // Buildings, in the shader: every wall gets real windows (rows by floor, framed, glass catching the
  // sky), a front door with its step, clapboard siding and corner trim, a darker foundation; at night a
  // random few rooms are lit, warm, per window. Works out each instance's size from its matrix, so
  // windows stay window-sized on a cottage or a town hall.
  function facade(THREE, mat, night, size) { // size: [x, y, z] for a single (non-instanced) mesh whose geometry is already that big
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vFacP; varying vec3 vFacN; varying vec3 vFacS; varying float vFacId;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vFacS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vFacId = fract(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719)) * 43.7585);
          vFacP = position;
        #else
          vec3 fGeo = vec3(${size ? size.map((v) => v.toFixed(5)).join(', ') : '1.0, 1.0, 1.0'}); vFacS = fGeo * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)); vFacId = 0.37; vFacP = position / fGeo;
        #endif
        vFacN = normal;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vFacP; varying vec3 vFacN; varying vec3 vFacS; varying float vFacId; float facH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }')
        .replace('#include <color_fragment>', `#include <color_fragment>
        float facLit = 0.0;
        if (abs(vFacN.y) < 0.6) {
          vec3 an = abs(vFacN); bool xFace = an.x > an.z; float W = xFace ? vFacS.z : vFacS.x, Hh = vFacS.y;
          float floors = clamp(floor(Hh / (0.62 * min(vFacS.x, vFacS.z)) + 0.5), 1.0, 5.0), fh = 1.0 / floors;
          float cols = max(1.0, floor(W / (Hh * fh * 0.95) + 0.5));
          float u = (xFace ? vFacP.z : vFacP.x) + 0.5, v = vFacP.y + 0.5;
          vec2 cell = vec2(u * cols, v / fh), f = fract(cell), id = floor(cell);
          float fw = length(fwidth(cell)) * 0.7, aa = clamp(1.4 - fw * 2.0, 0.0, 1.0);
          float found = 1.0 - smoothstep(0.05, 0.07, v);
          bool front = vFacN.z > 0.6, door = front && id.y < 0.5 && abs(id.x - floor(cols * 0.5)) < 0.5;
          vec2 lo = door ? vec2(0.33, 0.0) : vec2(0.28, 0.3), hi = door ? vec2(0.67, 0.68) : vec2(0.72, 0.76);
          float inW = smoothstep(lo.x, lo.x + fw, f.x) * (1.0 - smoothstep(hi.x - fw, hi.x, f.x)) * smoothstep(lo.y, lo.y + fw, f.y) * (1.0 - smoothstep(hi.y - fw, hi.y, f.y));
          float frame = smoothstep(lo.x - 0.07, lo.x - 0.07 + fw, f.x) * (1.0 - smoothstep(hi.x + 0.07 - fw, hi.x + 0.07, f.x)) * smoothstep(lo.y - 0.06, lo.y - 0.06 + fw, f.y) * (1.0 - smoothstep(hi.y + 0.05 - fw, hi.y + 0.05, f.y)) - inW;
          float sid = 1.0 - 0.07 * smoothstep(0.75, 0.95, fract(v * floors * 7.0)) * aa;
          float trim = smoothstep(0.455, 0.47, abs((xFace ? vFacP.z : vFacP.x)));
          vec3 wall = diffuseColor.rgb * sid; wall = mix(wall, vec3(0.93, 0.92, 0.88), trim * 0.8); wall = mix(wall, wall * 0.55, found);
          vec3 glass = door ? diffuseColor.rgb * 0.35 + vec3(0.06, 0.04, 0.03) : mix(vec3(0.13, 0.17, 0.22), vec3(0.42, 0.52, 0.62), smoothstep(0.3, 0.76, f.y) * 0.6);
          float wy = (f.y - lo.y) / (hi.y - lo.y); glass *= mix(1.0, 0.45, smoothstep(0.72, 1.0, wy)); // recessed: the lintel shades the top of the glass
          float band = smoothstep(lo.x - 0.1, lo.x - 0.1 + fw, f.x) * (1.0 - smoothstep(hi.x + 0.1 - fw, hi.x + 0.1, f.x));
          float sill = door ? 0.0 : band * smoothstep(lo.y - 0.11, lo.y - 0.11 + fw, f.y) * (1.0 - smoothstep(lo.y - 0.065 - fw, lo.y - 0.065, f.y));
          float shut = 0.0; if (!door && floors < 2.5 && vFacId > 0.3) { float inY = smoothstep(lo.y, lo.y + fw, f.y) * (1.0 - smoothstep(hi.y - fw, hi.y, f.y));
            shut = inY * (smoothstep(lo.x - 0.2, lo.x - 0.2 + fw, f.x) * (1.0 - smoothstep(lo.x - 0.09 - fw, lo.x - 0.09, f.x)) + smoothstep(hi.x + 0.09, hi.x + 0.09 + fw, f.x) * (1.0 - smoothstep(hi.x + 0.2 - fw, hi.x + 0.2, f.x))); }
          vec3 shutC = vFacId > 0.75 ? vec3(0.05, 0.06, 0.07) : vFacId > 0.55 ? vec3(0.08, 0.2, 0.12) : vFacId > 0.42 ? vec3(0.08, 0.11, 0.22) : vec3(0.32, 0.07, 0.06);
          vec3 c = mix(wall, shutC * (0.85 + 0.15 * step(0.5, fract(f.y * 14.0))), clamp(shut, 0.0, 1.0) * aa);
          c = mix(c, vec3(0.95, 0.94, 0.9), clamp(frame + sill, 0.0, 1.0) * aa); c = mix(c, glass, inW * aa);
          diffuseColor.rgb = c;
          ${night ? 'facLit = mix(0.15, (door ? 0.0 : step(0.55, facH(vec3(id, vFacId * 91.0 + (xFace ? 3.0 : 7.0) + sign(xFace ? vFacN.x : vFacN.z))))) * inW, aa);' : ''}
        }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.68, 0.32) * facLit * 2.2;`);
    };
    mat.customProgramCacheKey = () => 'facade' + (night ? 'N' : 'D') + (size ? size.join(',') : '');
    return mat;
  }
  // Roofs, in the shader: courses of shingles, each course offset, a few weathered ones
  function shingles(THREE, mat) {
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vShP; varying float vShS;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vShS = length(instanceMatrix[1].xyz) / max(1e-5, length(instanceMatrix[0].xyz));
        #else
          vShS = 0.5;
        #endif
        vShP = position;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vShP; varying float vShS;')
        .replace('#include <color_fragment>', `#include <color_fragment>
        { float rows = 9.0; vec2 c = vec2(vShP.x * rows * 1.6 / max(0.2, vShS), (vShP.y + 0.5) * rows); float off = mod(floor(c.y), 2.0) * 0.5; vec2 f = vec2(fract(c.x + off), fract(c.y));
          float fw = length(fwidth(c)), aa = clamp(1.3 - fw * 2.0, 0.0, 1.0);
          float course = 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.12 + fw, f.y)) * aa, joint = 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.05 + fw, min(f.x, 1.0 - f.x))) * aa;
          float wx = fract(sin(dot(floor(vec2(c.x + off, c.y)), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb *= course * joint * (0.9 + 0.2 * wx * aa); }`);
    };
    mat.customProgramCacheKey = () => 'shingles';
    return mat;
  }
  // Foliage: the trees' leaves, in the shader (60k+ trees can't each carry thousands of vertices).
  // Per tree: the crown's outline breaks into lumpy lobes (seeded by where it stands, so no two match);
  // over the surface, leaf clusters bump the lighting, gaps between them go dark, outer clumps catch
  // the sun, and the edges glow a little where light comes through. Detail fades with distance.
  function foliage(THREE, mat, pine) {
    const NOISE = `
      float fhash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      vec3 fhash3(vec3 p) { return vec3(fhash(p), fhash(p + 19.19), fhash(p + 47.77)); }
      float fnoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(fhash(i), fhash(i + vec3(1, 0, 0)), f.x), mix(fhash(i + vec3(0, 1, 0)), fhash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(fhash(i + vec3(0, 0, 1)), fhash(i + vec3(1, 0, 1)), f.x), mix(fhash(i + vec3(0, 1, 1)), fhash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
      // cellular noise: x = distance to the nearest leaf-clump center, y = to the second, z = that clump's id
      vec3 fcell(vec3 p) { vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0, id = 0.0;
        for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 o = vec3(x, y, z), c = o + fhash3(i + o) * 0.85 + 0.075; float d = length(c - f);
          if (d < d1) { d2 = d1; d1 = d; id = fhash(i + o + 3.3); } else if (d < d2) d2 = d; }
        return vec3(d1, d2, id); }
      varying vec3 vFolP;`;
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + NOISE).replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 fSeed = instanceMatrix[3].xyz * 13.7;
        #else
          vec3 fSeed = vec3(0.0);
        #endif
        vec3 fO = fract(fSeed * 0.071) * 10.0;
        ${pine ? `vec3 fDir = normalize(vec3(position.x, 0.0, position.z) + 1e-4);
          transformed += fDir * (fnoise(position * vec3(9.0, 4.0, 9.0) + fSeed) - 0.5) * 0.06;
          vFolP = position * vec3(1.0, 2.6, 1.0) + fO;`
        : `transformed += normalize(position + 1e-4) * (fnoise(position * 7.0 + fSeed) - 0.5) * 0.035; // a leafy fringe on the clumps
          vFolP = position + fO;`}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + NOISE).replace('#include <color_fragment>', `#include <color_fragment>
        ${pine ? `const float FF = 24.0;
        float fFade = clamp(1.6 - length(fwidth(vFolP)) * FF * 0.9, 0.0, 1.0);
        float fH = fnoise(vFolP * FF) * 0.55 + fnoise(vFolP * FF * 2.2 + 3.1) * 0.3 + fnoise(vFolP * FF * 4.7 + 7.7) * 0.15;
        diffuseColor.rgb *= mix(1.0, 0.92 + 0.16 * smoothstep(0.2, 0.8, fH), fFade);`
        : `// fine leaves over each clump (the clumps themselves are geometry now)
        float fFade = clamp(1.6 - length(fwidth(vFolP)) * 22.0 * 0.9, 0.0, 1.0);
        float leaf = fnoise(vFolP * 22.0) * 0.6 + fnoise(vFolP * 47.0 + 3.1) * 0.4;
        float fH = leaf * fFade;
        diffuseColor.rgb *= mix(1.0, 0.95 + 0.1 * leaf, fFade);`}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition); vec3 R1 = cross(sY, normal), R2 = cross(normal, sX); float det = dot(sX, R1);
          vec3 gH = sign(det) * (dFdx(fH) * R1 + dFdy(fH) * R2); vec3 nb = abs(det) * normal - gH * ${pine ? '0.5 * fFade' : '0.3'}; normal = dot(nb, nb) > 1e-12 ? normalize(nb) : normal; }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0) * 0.14 * (0.4 + 0.6 * fH);`);
    };
    mat.customProgramCacheKey = () => 'foliage3' + (pine ? 'P' : 'B');
    return mat;
  }
  // A broadleaf tree built like a hand-modeled stylized one: hundreds of leaf-shaped cards layered
  // like shingles over a domed crown, each hanging tip-down, lighter at the tip and shaded where the
  // row above overlaps it; a solid dome behind them so nothing shows through. Returns geometries for
  // the cards (alpha-cut with leafCardTex) and the inner dome. About 0.6 across, crown centered at 0.
  let LEAF_TEX = null;
  function leafCardTex(THREE) {
    if (LEAF_TEX) return LEAF_TEX;
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 192; const x = cv.getContext('2d');
    // a pointed leaf: tip down (v=0 at the tip), a soft midrib, lighter toward the tip
    const gr = x.createLinearGradient(0, 0, 0, 192); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#f2f2f2'); gr.addColorStop(1, '#d4d4d4'); x.fillStyle = gr;
    x.beginPath(); x.moveTo(64, 190); x.bezierCurveTo(4, 150, 2, 60, 64, 4); x.bezierCurveTo(126, 60, 124, 150, 64, 190); x.fill();
    x.strokeStyle = 'rgba(120,120,120,0.55)'; x.lineWidth = 3; x.beginPath(); x.moveTo(64, 186); x.lineTo(64, 20); x.stroke();
    x.lineWidth = 1.5; for (let k = 0; k < 5; k++) { const y = 160 - k * 28; x.beginPath(); x.moveTo(64, y); x.lineTo(30, y - 22); x.moveTo(64, y); x.lineTo(98, y - 22); x.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false; LEAF_TEX = t; return t;
  }
  function cardTree(THREE, seed, nCards = 340) {
    const r = rng(seed), pos = [], uv = [], col = [], idx = [], cn = [], v = new THREE.Vector3(), nrm = new THREE.Vector3(), down = new THREE.Vector3(), side = new THREE.Vector3();
    const RX = 0.56, RY = 0.46, CY = 0.04;
    for (let k = 0; k < nCards; k++) {
      // spread over the dome (golden-angle spiral), denser at the edges where the silhouette is
      const t = (k + 0.5) / nCards, yy = lerp(0.99, -0.62, Math.pow(t, 1.25)), ring = Math.sqrt(Math.max(0, 1 - yy * yy)), a = k * 2.39996 + r() * 0.4;
      v.set(Math.cos(a) * ring * RX, yy * RY + CY, Math.sin(a) * ring * RX); nrm.set(v.x / (RX * RX), (v.y - CY) / (RY * RY), v.z / (RX * RX)).normalize();
      // the card hangs tip-down along the surface, tilted out like a shingle
      // near the top there's no "down" along the surface: those leaves lie flat, pointing any way round
      down.set(0, -1, 0).addScaledVector(nrm, nrm.y); if (down.lengthSq() < 0.04) { const ra = r() * 6.283; down.set(Math.cos(ra), 0, Math.sin(ra)).addScaledVector(nrm, -nrm.dot(down)); } down.normalize();
      side.crossVectors(nrm, down).normalize();
      const L = 0.18 + r() * 0.07, Wd = L * (0.62 + r() * 0.12), tilt = (0.12 + r() * 0.18) * Math.min(1, ring * 1.6), rot = (r() - 0.5) * 0.6; // shingled close to the crown; flatter still near the top
      const d2 = down.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(nrm, Math.sin(tilt)).applyAxisAngle(nrm, rot), s2 = side.clone().applyAxisAngle(nrm, rot);
      const base = v.clone().addScaledVector(nrm, 0.012).addScaledVector(d2, -L * 0.3); // the stem end sits up under the row above
      const o = pos.length / 3, corners = [[-0.5, 1], [0.5, 1], [0.5, 0], [-0.5, 0]], cN = new THREE.Vector3().crossVectors(d2, s2).normalize(); if (cN.dot(nrm) < 0) cN.negate();
      const shade = (0.74 + 0.3 * Math.min(1, (v.y + 0.3) / 0.75)) * (0.82 + r() * 0.34), sun = Math.max(0, nrm.y) * 0.2;
      for (const [cu, cl] of corners) { const p2 = base.clone().addScaledVector(s2, cu * Wd).addScaledVector(d2, (1 - cl) * L); pos.push(p2.x, p2.y, p2.z); uv.push(cu + 0.5, cl); cn.push(cN.x, cN.y, cN.z); const tip = 1 - cl;
        col.push(Math.min(1.3, shade * (0.92 + 0.1 * tip) + sun), Math.min(1.3, shade * (0.92 + 0.1 * tip) + sun * 0.85), Math.min(1.3, shade * (0.92 + 0.08 * tip) + sun * 0.3)); }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const cards = new THREE.BufferGeometry(); cards.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cards.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); cards.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); cards.setIndex(idx); cards.computeVertexNormals();
    // normals from the dome, not the cards (so leaves light like the crown, not like flat paper)
    { const np = cards.attributes.position, nn = cards.attributes.normal; for (let i = 0; i < np.count; i++) { nrm.set(np.getX(i) / (RX * RX), (np.getY(i) - CY) / (RY * RY), np.getZ(i) / (RX * RX)).normalize().multiplyScalar(0.6).add(new THREE.Vector3(cn[i * 3], cn[i * 3 + 1], cn[i * 3 + 2]).multiplyScalar(0.4)).normalize(); nn.setXYZ(i, nrm.x, nrm.y, nrm.z); } } // mostly the crown's light, part each leaf's own tilt: leaves catch the sun one by one
    const dome = new THREE.SphereGeometry(1, 28, 18); dome.scale(RX * 0.93, RY * 0.93, RX * 0.93); dome.translate(0, CY, 0);
    { const dp = dome.attributes.position, dc = []; for (let i = 0; i < dp.count; i++) { const k2 = 0.3 + 0.22 * Math.min(1, (dp.getY(i) + 0.3) / 0.75); dc.push(k2, k2, k2); } dome.setAttribute('color', new THREE.Float32BufferAttribute(dc, 3)); }
    return { cards, dome };
  }
  // a trunk like the reference's: thick, tapering, flaring into roots at the ground (unit height)
  function trunkGeo(THREE) { const pr = [[0.16, 0], [0.11, 0.04], [0.085, 0.12], [0.07, 0.5], [0.06, 1]].map(([a, b2]) => new THREE.Vector2(a, b2)); const g = new THREE.LatheGeometry(pr, 10); g.translate(0, -0.5, 0); return g; }
  // ---- trees, take three: modeled like a stylized game tree, with distance-based detail ----
  // The crown's lobes (shared by the detailed and the simple version, so the silhouette never changes
  // when one hands off to the other): a big lower mass, side lobes, a smaller top. ~0.6 wide, crown at 0.
  const LOBES = (seed) => { const r = rng(seed * 7 + 1); const L = [[0, -0.02, 0, 0.3], [(r() - 0.5) * 0.12 - 0.17, 0.08, (r() - 0.5) * 0.2, 0.23], [0.18 + (r() - 0.5) * 0.08, 0.1, (r() - 0.5) * 0.2, 0.22], [(r() - 0.5) * 0.12, 0.3, (r() - 0.5) * 0.12, 0.2], [(r() - 0.5) * 0.2, 0.04, 0.17, 0.19], [(r() - 0.5) * 0.2, 0.06, -0.17, 0.19]]; return L.map(([x, y, z, rr]) => [x * 1.35, y * 1.35 - 0.08, z * 1.35, rr * 1.35]); }; // the old trees' size: same footprint and height in the woods
  // simple version: the lobes as smooth spheres (far away, and the shadow caster everywhere)
  function lobeCrown(THREE, seed, seg = 1) {
    const base = weld(THREE, new THREE.IcosahedronGeometry(1, seg)), bp = base.attributes.position, bi = base.index.array, pos = [], col = [], idx = [];
    for (const [cx, cy, cz, cr] of LOBES(seed)) { const o = pos.length / 3; for (let i = 0; i < bp.count; i++) { const nx = bp.getX(i), ny = bp.getY(i), nz = bp.getZ(i), x = cx + nx * cr, y = cy + ny * cr, z = cz + nz * cr; pos.push(x, y, z);
        const k = (0.9 + 0.25 * Math.min(1, (y + 0.4) / 0.9)) * (0.88 + 0.14 * Math.min(1, Math.hypot(x, y - 0.05, z) / 0.65)); col.push(k + Math.max(0, ny) * 0.12, k + Math.max(0, ny) * 0.1, k); }
      for (let i = 0; i < bi.length; i++) idx.push(bi[i] + o); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  // detailed version: each lobe a dense fluff of small leaves at all angles over a dark core, with the
  // branches reaching up into the lobes (seen through the gaps). Returns { leaves, cores, branches }.
  function lobeTree(THREE, seed, nLeaves = 1400) {
    const r = rng(seed), lobes = LOBES(seed), pos = [], uv = [], col = [], nn = [], idx = [], v = new THREE.Vector3(), n = new THREE.Vector3(), a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), cN = new THREE.Vector3();
    const area = lobes.reduce((a, l) => a + l[3] * l[3], 0);
    for (const [cx, cy, cz, cr] of lobes) { const cnt = Math.round(nLeaves * cr * cr / area);
      for (let k = 0; k < cnt; k++) {
        const u = r() * 2 - 1, th = r() * 6.283, q = Math.sqrt(1 - u * u); n.set(q * Math.cos(th), u, q * Math.sin(th)); if (n.y < -0.5 && r() < 0.6) n.y *= 0.4, n.normalize();
        const depth = 0.82 + r() * 0.24; v.set(cx + n.x * cr * depth, cy + n.y * cr * depth, cz + n.z * cr * depth);
        // a leaf at a random angle, roughly facing out
        a1.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(n).normalize(); a2.crossVectors(n, a1).normalize(); const tw = (r() - 0.5) * 1.6, tl = (r() - 0.5) * 1.2;
        const L = 0.1 + r() * 0.045, Wd = L * 0.66, d1 = a1.clone().multiplyScalar(Math.cos(tw)).addScaledVector(a2, Math.sin(tw)), d2 = new THREE.Vector3().crossVectors(n, d1).normalize().applyAxisAngle(d1, tl);
        cN.crossVectors(d1, d2).normalize(); if (cN.dot(n) < 0) cN.negate();
        const o = pos.length / 3, outer = Math.min(1, Math.hypot(v.x, v.y - 0.05, v.z) / 0.65);
        const k2 = (0.9 + 0.25 * Math.min(1, (v.y + 0.4) / 0.9)) * (0.88 + 0.14 * outer) * (0.97 + r() * 0.06), sun = Math.max(0, n.y) * 0.12; // the simple crowns' shading, so near and far match
        for (const [cu, cl] of [[-0.5, 1], [0.5, 1], [0.5, 0], [-0.5, 0]]) { const p2 = v.clone().addScaledVector(d1, cu * Wd).addScaledVector(d2, (cl - 0.5) * L); pos.push(p2.x, p2.y, p2.z); uv.push(cu + 0.5, cl);
          const bn = new THREE.Vector3(v.x - cx, v.y - cy, v.z - cz).normalize().multiplyScalar(0.5).add(new THREE.Vector3(0, 0.5, 0)).normalize(); nn.push(bn.x, bn.y, bn.z); col.push(k2 + sun, k2 + sun * 0.83, k2); } // (the lobe's normal: card-angled normals put one side of every tree in deep shade)
        idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      } }
    const leaves = new THREE.BufferGeometry(); leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); leaves.setIndex(idx);
    // the dark inside of each lobe (what shows between the leaves)
    const cores = lobeCrown(THREE, seed, 1); { const cp = cores.attributes.position, cc = cores.attributes.color; for (let i = 0; i < cp.count; i++) { cp.setXYZ(i, cp.getX(i) * 0.82, cp.getY(i) * 0.82 + 0.01, cp.getZ(i) * 0.82); const k = 0.92 + 0.12 * Math.min(1, (cp.getY(i) + 0.3) / 0.75); cc.setXYZ(i, k, k, k); } cores.computeVertexNormals(); }
    // branches: from the top of the trunk up into each lobe, forking once
    const parts = []; const limb = (ax, ay, az, bx, by, bz, ra, rb) => { const A = new THREE.Vector3(ax, ay, az), B = new THREE.Vector3(bx, by, bz), d = B.clone().sub(A), c = new THREE.CylinderGeometry(rb, ra, d.length(), 6, 1, true); c.translate(0, d.length() / 2, 0); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); c.translate(ax, ay, az); parts.push(c); };
    for (const [cx, cy, cz, cr] of lobes) { const mx = cx * 0.45, my = -0.18 + (cy + 0.2) * 0.4, mz = cz * 0.45; limb(0, -0.5, 0, mx, my, mz, 0.04, 0.026); limb(mx, my, mz, cx * 0.85, cy - cr * 0.2, cz * 0.85, 0.024, 0.01); limb(mx, my, mz, cx * 0.6 + (r() - 0.5) * 0.15, cy + cr * 0.3, cz * 0.6 + (r() - 0.5) * 0.15, 0.018, 0.008); }
    const bpos = []; for (const pg of parts) { const q = pg.toNonIndexed().attributes.position; for (let i = 0; i < q.count; i++) bpos.push(q.getX(i), q.getY(i), q.getZ(i)); }
    const branches = new THREE.BufferGeometry(); branches.setAttribute('position', new THREE.Float32BufferAttribute(bpos, 3)); branches.computeVertexNormals();
    return { leaves, cores, branches };
  }
  // a small rounded leaf, bright (the old one started too dark)
  // A cut-out card texture without dark fringes: a canvas keeps no color where it's transparent (it's black
  // there), so filtering at every leaf's edge blended in black -- a dark outline round each leaf, the
  // "speckles" all over the crowns. Rebuild it as raw data, with the transparent texels carrying the
  // leaf's own color.
  function cardTexture(THREE, cv, fill) {
    const W = cv.width, H = cv.height, d = cv.getContext('2d').getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) { const a = d[i * 4 + 3]; if (a > 250) { out[i * 4] = d[i * 4]; out[i * 4 + 1] = d[i * 4 + 1]; out[i * 4 + 2] = d[i * 4 + 2]; } else { out[i * 4] = fill[0]; out[i * 4 + 1] = fill[1]; out[i * 4 + 2] = fill[2]; } out[i * 4 + 3] = a; }
    const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.anisotropy = 8; t.flipY = false; t.needsUpdate = true; return t;
  }
  let LEAF2 = null;
  function leafTex2(THREE) {
    if (LEAF2) return LEAF2; const cv = document.createElement('canvas'); cv.width = 96; cv.height = 128; const x = cv.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#f2f2f2'); x.fillStyle = gr;
    x.beginPath(); x.moveTo(48, 126); x.bezierCurveTo(2, 96, 4, 30, 48, 2); x.bezierCurveTo(92, 30, 94, 96, 48, 126); x.fill();
        LEAF2 = cardTexture(THREE, cv, [245, 245, 245]); return LEAF2;
  }
  // a needle frond: a reddish branch down the middle, needles angled off it, tapering to the tip
  let FROND = null;
  function frondTex(THREE) {
    if (FROND) return FROND; const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const x = cv.getContext('2d');
    const half = (v) => (1 - Math.pow(v, 1.3)) * 56 + 4;
    x.fillStyle = '#e6f4de'; x.beginPath(); x.moveTo(64, 2); for (let k = 0; k <= 40; k++) { const v = k / 40; x.lineTo(64 + half(v) * (k % 2 ? 0.78 : 1), 4 + v * 248); } for (let k = 40; k >= 0; k--) { const v = k / 40; x.lineTo(64 - half(v) * (k % 2 ? 0.78 : 1), 4 + v * 248); } x.closePath(); x.fill();
    for (let k = 0; k < 140; k++) { const v = k / 140, y = 4 + v * 244, w = half(v), g = 170 + Math.round((Math.sin(k * 7.3) * 0.5 + 0.5) * 70); x.strokeStyle = `rgb(${Math.round(g * 0.75)},${g},${Math.round(g * 0.66)})`; x.lineWidth = 2;
      for (const sd of [-1, 1]) { x.beginPath(); x.moveTo(64, y); x.lineTo(64 + sd * w * 0.95, y + 10 + w * 0.2); x.stroke(); } }
    x.strokeStyle = '#c07a55'; x.lineWidth = 4; x.beginPath(); x.moveTo(64, 2); x.lineTo(64, 250); x.stroke();
    FROND = cardTexture(THREE, cv, [200, 226, 190]); return FROND;
  }
  // detailed pine: whorls of drooping fronds (each bent down toward its tip) around a dark core, unit height
  function frondPine(THREE, seed) {
    const r = rng(seed), pos = [], uv = [], col = [], nn = [], idx = [];
    const W = 16; for (let w = 0; w < W; w++) { const t = w / (W - 1), y = -0.4 + t * 0.86, cnt = Math.max(6, Math.round(13 - t * 6)), L = 0.44 * (1 - t * 0.8) + 0.05;
      for (let k = 0; k < cnt; k++) { const a = (k + (w % 2) * 0.5) / cnt * 6.283 + (r() - 0.5) * 0.3, dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), wd = L * 0.95, droop = 0.14 + r() * 0.12;
        const shade = (1.25 + 0.3 * t) * (0.9 + r() * 0.2), o = pos.length / 3, SEG = 4;
        for (let j = 0; j <= SEG; j++) { const u = j / SEG, cx = dir.x * L * u, cy = y + 0.02 - droop * L * u * u * 1.6, cz = dir.z * L * u, ww = wd * (1 - u * 0.65);
          for (const sd of [-1, 1]) { pos.push(cx + side.x * sd * ww * 0.5, cy + 0.01 * (1 - u), cz + side.z * sd * ww * 0.5); uv.push(sd < 0 ? 0 : 1, u); const nv = new THREE.Vector3(dir.x * 0.75, 0.66, dir.z * 0.75).normalize(); nn.push(nv.x, nv.y, nv.z); const k2 = Math.min(1.7, shade * (0.88 + 0.22 * u)); col.push(k2, k2, k2); } }
        for (let j = 0; j < SEG; j++) { const b = o + j * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); } } }
    const fronds = new THREE.BufferGeometry(); fronds.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fronds.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); fronds.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fronds.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); fronds.setIndex(idx);
    const core = new THREE.ConeGeometry(0.13, 0.95, 10, 1); core.translate(0, 0.02, 0); { const cp = core.attributes.position, cc = []; for (let i = 0; i < cp.count; i++) cc.push(0.95, 0.95, 0.95); core.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); }
    return { fronds, core };
  }
  // Level of detail without a visible switch: across a band of distance the detailed and the simple
  // tree dissolve into each other per pixel (screen-space dither, reseeded every sub-frame, so the
  // motion-blur average turns it into a smooth crossfade).
  // Two-sided leaf/frond cards carry normals of the whole crown (out and up): the renderer flips them on
  // a card's back face, so every card turned away from the camera lit as if facing the ground -- black
  // pines, dark patches in the broadleafs. Keep the crown's normal on both faces.
  // Something the camera's allowed to pass through: it thins out, dot by dot, as it comes up to the lens (all of it from `far`
  // yards on, none of it nearer than `near`), so a wall of glass or a rib is never seen being cut open.
  function nearFade(mat, near = 7, far = 24) {
    if (mat.userData.nearFade) return; mat.userData.nearFade = 1; const prev = mat.onBeforeCompile, had = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile'), key = mat.customProgramCacheKey.bind(mat), F = (x) => x.toFixed(1);
    mat.onBeforeCompile = (sh, rr) => { if (had) prev.call(mat, sh, rr); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float nk = smoothstep(${F(near)}, ${F(far)}, length(vViewPosition)); ${mat.transparent ? 'diffuseColor.a *= nk;' : 'if (nk < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= nk) discard;'} }`); };
    mat.customProgramCacheKey = () => key() + '|near' + near + ',' + far + mat.transparent;
  }
  function noFlip(THREE, mat) { const prev = mat.onBeforeCompile; mat.onBeforeCompile = (sh, rr) => { if (prev) prev(sh, rr); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;')); }; const k0 = mat.customProgramCacheKey && mat.customProgramCacheKey.bind(mat); mat.customProgramCacheKey = () => (k0 ? k0() : '') + '|noflip'; return mat; }
  // the detailed trees read darker than the simple ones they hand off to (gaps onto the dark core, leaf cards
  // at angles): measured in the tree studio and evened out with these gains, so the switch can't be seen
  const LEAF_GAIN = 0.8, FROND_GAIN = 0.9;
  let METER_DAY = 0.06, METER_NIGHT = 0.0071, METER_K = 0; // auto-exposure off: one fixed exposure for the whole film, so the lighting never pumps (was 0.45); // day target = the film's median shot (measured) // auto-exposure targets (geometric-mean luminance) and strength; see makePost.finish
  const LOD_SEED = { value: 0 };
  // Each tree hands off at its own distance inside [d0, d1] (a hash of where it stands) and dissolves
  // over a short stretch, so the switch is a scatter of single trees, not a band of pixel noise; near and
  // far use the same per-pixel draw, so every pixel shows exactly one of the two.
  function lodFade(mat, d0, d1, near) {
    const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey && mat.customProgramCacheKey.bind(mat);
    mat.onBeforeCompile = (sh, rr) => { if (prev) prev(sh, rr); sh.uniforms.uLodSeed = LOD_SEED;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying float vLodK; varying float vLodH;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 lodW = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          vec4 lodW = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        float lodD = distance(lodW.xyz, cameraPosition); vLodK = smoothstep(${d0.toFixed(4)}, ${d1.toFixed(4)}, lodD); vLodH = fract(sin(dot(fract(lodW.xz * vec2(7.31, 5.17)) * 61.7, vec2(12.9898, 78.233))) * 43758.5453);`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uLodSeed; varying float vLodK; varying float vLodH; float lodH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\nvoid main() {\n  float lodF = clamp((vLodK - vLodH * 0.8) / 0.2, 0.0, 1.0);\n  if (lodH(gl_FragCoord.xy + uLodSeed) ' + (near ? '<' : '>=') + ' lodF) discard;');
    };
    mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|lod' + d0 + ',' + d1 + (near ? 'N' : 'F');
    return mat;
  }
  // A forest with distance detail: the detailed meshes in spatial chunks (a chunk is only drawn when
  // the camera is near it), the simple mesh everywhere (it also casts all the shadows, so they never
  // flicker at the hand-off). parts: { near: [{ geo, mat }], far: [{ geo, mat }] } (mats get lodFade).
  // (detailed meshes don't receive shadows: each sits inside its simple stand-in, which casts them, and they darkened its own leaves)
  function lodForest(THREE, root, list, parts, cell, d0, d1) {
    // a third tier for the far stand-ins: a block of woods so far off that its biggest crown is under
    // ~2.5 px in radius (1080p, the film's ~36-degree lens) swaps to a low-poly crown -- same shape and
    // colors at a size where the facets can't show, a quarter of the triangles (these are most of the frame's cost)
    // (threshold: a lobe is ~0.4 s across; an icosahedron's flat faces sit at most 0.15 of its radius inside the
    // sphere, so beyond 128 s a facet is under ~0.8 px -- per block, by that block's biggest tree)
    const far = [];
    for (const f of parts.far) { lodFade(f.mat, d0, d1, false); const m = scatter(THREE, root, f.geo, f.mat, list, true);
      if (f.lo && m) (m.isInstancedMesh ? [m] : m.children).forEach((c) => {
        far.push({ m: c, hi: f.geo, lo: f.lo, c: c.boundingSphere.center, r: c.boundingSphere.radius, dLo: 128 * c.userData.sMax });
        // and they cast their shadows low-poly (see shadowPass): a lobe is ~3 shadow texels across and
        // soft-filtered, so its facets never show in a shadow
        c.userData.shadowLo = f.lo; }); }
    for (const nPart of parts.near) lodFade(nPart.mat, d0, d1, true);
    const chunks = new Map(); for (const t of list) { const k = Math.floor(t.x / cell) + ':' + Math.floor(t.z / cell); (chunks.get(k) || chunks.set(k, []).get(k)).push(t); }
    const live = []; for (const [, ts] of chunks) { let cx = 0, cz = 0; for (const t of ts) { cx += t.x; cz += t.z; } cx /= ts.length; cz /= ts.length; let rad = 0; for (const t of ts) rad = Math.max(rad, Math.hypot(t.x - cx, t.z - cz) + t.s);
      const meshes = parts.near.map((nPart) => { const m = scatter(THREE, root, nPart.geo, nPart.mat, nPart.plain ? ts.map((t) => Object.assign({}, t, { c: '#ffffff' })) : ts, false); m.visible = false; m.receiveShadow = false; return m; }); live.push({ cx, cy: ts[0].y, cz, rad, meshes }); }
    return (cam) => { if (!cam) return; for (const f of far) f.m.geometry = cam.distanceTo(f.c) - f.r > f.dLo ? f.lo : f.hi;
      for (const c of live) { const on = Math.hypot(cam.x - c.cx, cam.y - c.cy, cam.z - c.cz) - c.rad < d1; for (const m of c.meshes) m.visible = on; } };
  }
  // The film's woods: detailed trees near the camera, simple ones beyond, dissolving into each other
  // across [d0, d1] (see lodFade). Returns a tick(cam) that switches the detailed chunks on and off.
  function plantForest(THREE, root, trees, envI, night, d0, d1, cell, nLeaves, g) {
    const M = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, vertexColors: true, envMapIntensity: envI }, o));
    const bark = () => new THREE.MeshStandardMaterial({ color: night ? 0x2e2016 : 0x6a4630, roughness: 0.9, envMapIntensity: envI });
    if (night) for (const t of trees) if (typeof t.c === 'string') t.c = nightLeaf(THREE, t.c);
    const ticks = [], broad = trees.filter((t) => !t.pine), pines = trees.filter((t) => t.pine);
    [broad.filter((t, i) => i % 2 === 0), broad.filter((t, i) => i % 2)].forEach((lst, k) => { const sd = k ? 23 : 11, lt = lobeTree(THREE, sd, nLeaves);
      ticks.push(lodForest(THREE, root, lst, { far: [{ geo: lobeCrown(THREE, sd, 1), lo: lobeCrown(THREE, sd, 0), mat: foliage(THREE, M(), false) }],
        near: [{ geo: lt.leaves, mat: noFlip(THREE, M({ map: leafTex2(THREE), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.35, color: new THREE.Color(LEAF_GAIN, LEAF_GAIN, LEAF_GAIN) })) }, { geo: lt.cores, mat: M({ roughness: 0.9, color: new THREE.Color(LEAF_GAIN, LEAF_GAIN, LEAF_GAIN) }) }, { geo: lt.branches, mat: bark(), plain: true }] }, cell, d0, d1)); });
    { const fp = frondPine(THREE, 5); ticks.push(lodForest(THREE, root, pines, { far: [{ geo: pineGeo(THREE), lo: pineGeo(THREE, 8), mat: foliage(THREE, M(), true) }],
        near: [{ geo: fp.fronds, mat: noFlip(THREE, M({ map: frondTex(THREE), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.35, color: new THREE.Color(FROND_GAIN, FROND_GAIN, FROND_GAIN) })) }, { geo: fp.core, mat: M({ roughness: 0.9, color: new THREE.Color(FROND_GAIN, FROND_GAIN, FROND_GAIN) }) }] }, cell, d0, d1)); }
    // trunks on every broadleaf (slim, flaring at the ground)
    scatter(THREE, root, trunkGeo(THREE), bark(), broad.map((t) => ({ x: t.x, y: t.y - t.sy * (g + 0.3) / 2, z: t.z, s: t.s * 0.7, sy: t.sy * (g - 0.3), sz: t.s * 0.7, c: '#ffffff' })), true);
    return (cam) => { for (const f of ticks) f(cam); };
  }
  // A pine: three stacked cones, smooth, darker underneath each tier.
  function pineGeo(THREE, sides = 16) {
    // a conifer like the reference's: tall and narrow, eight drooping tiers, each darker underneath
    const parts = []; for (let k = 0; k < 8; k++) { const t = k / 7, c = new THREE.ConeGeometry(0.4 * (1 - t * 0.8), 0.24 * (1 - t * 0.3), sides, 1).toNonIndexed(); c.translate(0, -0.5 + 0.14 + t * 0.72, 0); parts.push(c); }
    const pos = [], col = [];
    for (const c of parts) { const a = c.attributes.position; let lo = 1e9, hi = -1e9; for (let i = 0; i < a.count; i++) { lo = Math.min(lo, a.getY(i)); hi = Math.max(hi, a.getY(i)); }
      for (let i = 0; i < a.count; i++) { pos.push(a.getX(i), a.getY(i), a.getZ(i)); const t = 0.7 + 0.3 * (a.getY(i) - lo) / Math.max(1e-4, hi - lo), h = 0.88 + 0.16 * (a.getY(i) + 0.5); col.push(t * h, t * h, t * h); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return weld(THREE, g);
  }
  // A smooth mountain: a many-sided cone roughened with low-frequency noise.
  function mountainGeo(THREE, seed) {
    const g = new THREE.ConeGeometry(0.6, 1, 28, 8), p = g.attributes.position, r = rng(seed), ph = [r() * 6, r() * 6, r() * 6], col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), h = y + 0.5;
      const n = 1 + 0.16 * Math.sin(a * 3 + ph[0]) + 0.09 * Math.sin(a * 7 + ph[1] + h * 4) + 0.05 * Math.sin(a * 13 + ph[2]);
      const k = Math.pow(1 - h, 0.85) / Math.max(1e-3, 1 - h); p.setXYZ(i, x * n * (h < 0.999 ? k : 1), y, z * n * (h < 0.999 ? k : 1));
      const t = 0.62 + 0.38 * h; col.push(t, t, t);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return weld(THREE, g.toNonIndexed());
  }
  // Soft clouds: sprites drawn from a few overlapping puffs, at camera height so shots fly through them.
  function cloudTex(THREE, seed) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160; const x = cv.getContext('2d'), r = rng(seed);
    for (let i = 0; i < 14; i++) {
      // puffs along a band, taller in the middle, never hanging below the base line (no "stem")
      const cx = 46 + r() * 164, mid = 1 - Math.abs(cx - 128) / 90, rad = 22 + r() * 26 + mid * 14, cy = Math.min(112 - rad * 0.55, 86 - mid * 22 + r() * 10);
      const gr = x.createRadialGradient(cx, cy, 0, cx, cy, rad); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.55, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill();
    }
    // a slightly shaded underside
    const sh = x.createLinearGradient(0, 60, 0, 150); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(40,60,90,.35)');
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = sh; x.fillRect(0, 0, 256, 160);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  // A single soft cloud made of a few overlapping puff sprites (the same look as every other cloud);
  // `tint` darkens it for rain and storm clouds.
  const cloudTexCache = [];
  function puffCloud(THREE, size, tint, night, seed) {
    if (!cloudTexCache.length) for (let k = 0; k < 4; k++) cloudTexCache.push(cloudTex(THREE, 700 + k * 13));
    const g = new THREE.Group(), r = rng(seed), c = new THREE.Color(tint); if (night) c.multiplyScalar(0.55);
    for (let i = 0; i < 6; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTexCache[i % 4], transparent: true, depthWrite: false, color: c, opacity: night ? 0.75 : 0.95 }));
      const sz = size * (0.7 + r() * 0.5); sp.scale.set(sz, sz * 0.6, 1); sp.position.set((r() - 0.5) * size * 0.9, (r() - 0.3) * size * 0.18, (r() - 0.5) * size * 0.5); g.add(sp); }
    return g;
  }
  function cloudLayer(THREE, root, r, n, box, night) {
    const texs = [1, 2, 3, 4].map((k) => cloudTex(THREE, k * 31));
    const list = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.SpriteMaterial({ map: texs[i % 4], transparent: true, depthWrite: false, opacity: night ? 0.22 : 0.92, color: night ? 0x8090b8 : 0xffffff, fog: true });
      const sp = new THREE.Sprite(m), sz = lerp(box.s[0], box.s[1], r());
      sp.scale.set(sz, sz * 0.6, 1); sp.position.set(lerp(box.x[0], box.x[1], r()), lerp(box.y[0], box.y[1], r()), lerp(box.z[0], box.z[1], r()));
      root.add(sp); list.push({ sp, x0: sp.position.x, v: 0.02 + r() * 0.03 });
    }
    const base = night ? 0.22 : 0.92;
    return (s, cam) => { for (const c of list) {
      c.sp.position.x = c.x0 + s * c.v * (box.s[1] / 2);
      if (cam) { const d = c.sp.position.distanceTo(cam), sz = c.sp.scale.x; c.sp.material.opacity = base * Math.max(0, Math.min(1, (d - sz * 0.6) / (sz * 1.2))) * (root === camNear.root ? camNear.fade(c.sp.position, cam) : 1); if (root === camNear.root && c.sp.material.opacity > 0.004) camNear.see(c.sp.position, cam); }
    } };
  }


  // A soft shaft of light (lighthouse sweeps, the beam-in entrance): brightest at its source,
  // fading along its length and toward its silhouette, added onto the scene -- no hard cone
  // edges. `from` is which end the light comes from (uv.y 1 = cone tip / cylinder top, 0 = base).
  // .opacity works like a normal material's.
  function softBeam(THREE, color, from, fall) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uOp: { value: 0 }, uFrom: { value: from }, uFall: { value: fall || 1.6 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform vec3 uColor; uniform float uOp; uniform float uFrom; uniform float uFall; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() { float t = mix(1.0 - vUv.y, vUv.y, uFrom); float along = pow(clamp(t, 0.0, 1.0), uFall);
          float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.8);
          gl_FragColor = vec4(uColor * along * edge * uOp, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    Object.defineProperty(m, 'opacity', { get: () => m.uniforms.uOp.value, set: (v) => { m.uniforms.uOp.value = v; }, configurable: true });
    return m;
  }

  // A firework, made to read like the real thing: a rocket climbs on a short glowing trail, a flash as it
  // pops, then sparks fly out each drawing a fading streak behind it, drooping as they fall and guttering
  // out -- and at night the burst throws its color onto the land below (a point light that flares with the
  // pop and dies with the sparks). o: { x, y, z (burst point), y0 (launch height), rad, N, size, color,
  // period, phase, seed, light (peak irradiance on the ground, 0 = none), ground (ground height) }.
  // Returns tick(t): t is that firework's clock (seconds; < 0 = not yet).
  let FW_DOT = null;
  // a soft round dot (for glints, sparkles and sparks: plain points draw as hard little squares)
  function softDot(THREE) { if (!FW_DOT) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); FW_DOT = new THREE.CanvasTexture(c); } return FW_DOT; }
  function makeFirework(THREE, parent, o) {
    softDot(THREE);
    const r = rng(o.seed || 1), N = o.N, col = new THREE.Color(o.color), hot = col.clone().lerp(new THREE.Color(0xffffff), 0.55), dirs = [];
    for (let i = 0; i < N; i++) { const u = r() * 2 - 1, t = r() * 6.283, q = Math.sqrt(1 - u * u); dirs.push([q * Math.cos(t), u, q * Math.sin(t), 0.75 + r() * 0.45, r()]); }
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
    // sparks: a head (soft dot) and a streak (a line fading from the spark's color to nothing)
    // each streak is a chain of K glowing dots, white-hot at the head and burning down into the color --
    // pushed past 1.0 (not tone-mapped) so the bloom catches them: fireworks are the brightest thing on screen
    const K = 9, BOOST = 2.2, hp = new Float32Array(N * K * 3), hc = new Float32Array(N * K * 3), hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(hp, 3)); hg.setAttribute('color', new THREE.BufferAttribute(hc, 3));
    for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { const f = Math.pow(1 - j / K, 1.3) * BOOST, c = j === 0 ? hot : col; hc.set([c.r * f, c.g * f, c.b * f], (i * K + j) * 3); }
    const heads = new THREE.Points(hg, new THREE.PointsMaterial(Object.assign({ map: FW_DOT, size: o.size, vertexColors: true }, add)));
    const lp = new Float32Array(N * 6), lc = new Float32Array(N * 6), lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    for (let i = 0; i < N; i++) { lc.set([hot.r * BOOST, hot.g * BOOST, hot.b * BOOST, col.r * 0.4, col.g * 0.4, col.b * 0.4], i * 6); }
    const trails = new THREE.LineSegments(lg, new THREE.LineBasicMaterial(Object.assign({ vertexColors: true }, add)));
    // the rocket going up, and the flash of the pop
    const rk = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)), new THREE.PointsMaterial(Object.assign({ map: FW_DOT, size: o.size * 1.3, color: 0xffe2b0 }, add)));
    const rkTrail = new THREE.Mesh(new THREE.CylinderGeometry(o.rad * 0.012, o.rad * 0.004, 1, 6, 1, true), new THREE.MeshBasicMaterial(Object.assign({ color: 0xffb060 }, add)));
    const flash = new THREE.Sprite(new THREE.SpriteMaterial(Object.assign({ map: FW_DOT, color: hot }, add)));
    for (const m of [heads, trails, rk, rkTrail, flash]) { m.frustumCulled = false; parent.add(m); }
    let light = null; if (o.light) { light = new THREE.PointLight(col, 0, 0, 2); light.position.set(o.x, o.y, o.z); parent.add(light); }
    const peakI = o.light ? o.light * Math.pow(o.y - (o.ground || 0), 2) : 0, RISE = 0.22;
    const hide = () => { heads.material.opacity = trails.material.opacity = rk.material.opacity = rkTrail.material.opacity = flash.material.opacity = 0; if (light) light.intensity = 0; };
    return (t) => {
      if (t < 0) { hide(); return; }
      const ph = ((t / o.period) + (o.phase || 0)) % 1;
      if (ph < RISE) { // the climb
        const k = ph / RISE, e = 1 - (1 - k) * (1 - k), y = o.y0 + (o.y - o.y0) * e, tl = (o.y - o.y0) * 0.18;
        rk.geometry.attributes.position.array.set([o.x, y, o.z]); rk.geometry.attributes.position.needsUpdate = true; rk.material.opacity = 1;
        rkTrail.position.set(o.x, y - tl / 2, o.z); rkTrail.scale.set(1, tl, 1); rkTrail.material.opacity = 0.7 * (1 - k * 0.5);
        heads.material.opacity = trails.material.opacity = flash.material.opacity = 0; if (light) light.intensity = 0; return; }
      rk.material.opacity = rkTrail.material.opacity = 0;
      const b = (ph - RISE) / (1 - RISE), ex = (u) => 1 - Math.pow(1 - Math.min(1, u), 3), drop = (u) => u * u * o.rad * 0.45;
      const TL = 0.2; // (streak length, as a share of the burst's life)
      for (let i = 0; i < N; i++) { const [dx, dy, dz, sp] = dirs[i];
        for (let j = 0; j < K; j++) { const bj = Math.max(0, b - TL * j / (K - 1)), ej = ex(bj) * o.rad * sp, q = (i * K + j) * 3; hp[q] = o.x + dx * ej; hp[q + 1] = o.y + dy * ej - drop(bj); hp[q + 2] = o.z + dz * ej; }
        const b0 = Math.max(0, b - TL), e1 = ex(b) * o.rad * sp, e0 = ex(b0) * o.rad * sp;
        lp.set([o.x + dx * e1, o.y + dy * e1 - drop(b), o.z + dz * e1, o.x + dx * e0, o.y + dy * e0 - drop(b0), o.z + dz * e0], i * 6); }
      hg.attributes.position.needsUpdate = true; lg.attributes.position.needsUpdate = true;
      const fade = Math.min(1, 1.6 * Math.pow(1 - b, 1.1)), flick = b > 0.6 ? 0.75 + 0.25 * Math.sin(t * 40) : 1;
      heads.material.opacity = fade * flick; trails.material.opacity = fade * 0.9;
      const fl = Math.max(0, 1 - b / 0.12); flash.position.set(o.x, o.y, o.z); flash.scale.setScalar(o.rad * (0.6 + 1.2 * (1 - fl))); flash.material.opacity = fl * 0.9;
      if (light) light.intensity = peakI * (fl * 0.6 + Math.pow(1 - b, 2) * 0.7);
    };
  }

  // Searchlights over a city at night: a small fan of plain white beams that only sway a little side to
  // side, slowly, each at its own pace (never in sync). pts: [{ x, y, z }]; L: beam length; rad: its width up high. Returns tick(s).
  function citySearchlights(THREE, root, pts, L, rad) {
    const beams = [];
    pts.forEach((p, ci) => { (p.fan === 1 ? [p.tilt || 0] : [-0.3, 0.02, 0.32]).forEach((tilt, k) => { const m = softBeam(THREE, 0xf4f0e6, 1, 0.7); m.opacity = 0.09;
      const cg = new THREE.ConeGeometry(rad, L, 24, 1, true); cg.rotateX(Math.PI); cg.translate(0, L / 2, 0); const b = new THREE.Mesh(cg, m), piv = new THREE.Group();
      piv.position.set(p.x + (k - 1) * rad * 0.5, p.y, p.z); piv.add(b); root.add(piv); const h = (v) => { const q = Math.sin(v * 91.7 + 13.3) * 43758.5; return q - Math.floor(q); }, j = ci * 3 + k;
      beams.push({ piv, tilt, lean: -0.12 + 0.08 * k, ph: h(j) * 6.283, sp: 0.3 + 0.3 * h(j + 50), amp: 0.07 + 0.05 * h(j + 90) }); }); }); // (each its own pace and reach: never in step)
    return (s) => { for (const b of beams) { b.piv.rotation.z = b.tilt + Math.sin(s * b.sp + b.ph) * b.amp; b.piv.rotation.x = b.lean; } };
  }

  // ------------------------------------------------------------------ team stadium
  // A small bowl in the team's colors with a striped field, light towers and
  // two flags; the emblem floats above it.
  function stadium(THREE, team, R, night) {
    // A big-league venue in miniature: a concrete plinth and entrance plaza, an arched facade
    // under a dark glass band and a glowing LED ribbon in team colors, two tiers of seating in
    // rows, packed with fans, a cantilevered roof on steel trusses, two video boards, four
    // floodlight banks and a crisp field. Then the team's theme on top (stadiumVibe).
    // Everything sits inside 1.12 R (the theme's props go out to ~1.45 R).
    const g = new THREE.Group(), col = new THREE.Color(team.color || '#2f6bff');
    const hsl = {}; col.getHSL(hsl);
    const seat = col.clone(), seat2 = col.clone().offsetHSL(0, 0, hsl.l > 0.5 ? -0.12 : 0.1), dark = col.clone().lerp(new THREE.Color('#151a26'), 0.6);
    const OV = 0.74; // oval squash (z)
    const hex = '#' + col.getHexString(), name = String(team.name || ''), abbr = (team.abbrev || name.split(/\s+/).filter((w) => !/^(the|and|of)$/i.test(w)).map((w) => w[0]).join('').slice(0, 4) || name.slice(0, 3)).toUpperCase(); // (the team's own league abbreviation when it has one)
    const lathe = (pts, mat, seg = 160) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x * R, y * R)), seg), mat); m.scale.z = OV; m.castShadow = m.receiveShadow = true; return m; };
    const concrete = new THREE.MeshStandardMaterial({ color: night ? 0x8a8f99 : 0xd9d6cf, roughness: 0.85 });
    const canvasTex = (w, h, draw, rep = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping; t.repeat.x = rep; return t; };
    // plinth + paved plaza ring
    const paving = canvasTex(512, 32, (x, w, h) => { x.fillStyle = night ? '#6f737c' : '#cfcbc2'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < w; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } }, 12);
    g.add(lathe([[0, 0], [1.1, 0], [1.12, 0.03], [1.1, 0.05], [0, 0.05]], new THREE.MeshStandardMaterial({ map: paving, roughness: 0.85 })));
    // facade: arches below, a dark glass band, then the LED ribbon
    const wt = canvasTex(1024, 96, (x, w, h) => { x.fillStyle = '#ece8df'; x.fillRect(0, 0, w, h); x.fillStyle = '#' + dark.getHexString();
      for (let i = 0; i < 48; i++) { const cx = i * w / 48 + w / 96; x.beginPath(); x.moveTo(cx - 6, h); x.lineTo(cx - 6, 46); x.arc(cx, 46, 6, Math.PI, 0); x.lineTo(cx + 6, h); x.fill(); }
      x.fillStyle = 'rgba(0,0,0,.08)'; for (let i = 0; i < 48; i++) x.fillRect(i * w / 48, 20, 2, h - 20); }, 2);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.02, R * 1.05, R * 0.22, 160, 1, true), new THREE.MeshStandardMaterial({ map: wt, roughness: 0.7, emissive: night ? 0x403020 : 0, emissiveMap: night ? wt : null, emissiveIntensity: night ? 0.25 : 0, side: THREE.DoubleSide }));
    wall.scale.z = OV; wall.position.y = R * 0.16; wall.castShadow = true; g.add(wall);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.0, R * 1.02, R * 0.08, 160, 1, true), new THREE.MeshStandardMaterial({ color: night ? 0x1a2230 : 0x24303e, metalness: 0.9, roughness: 0.12, emissive: night ? 0xffc477 : 0, emissiveIntensity: night ? 0.35 : 0, side: THREE.DoubleSide }));
    glass.scale.z = OV; glass.position.y = R * 0.31; g.add(glass);
    const led = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.005, R * 1.005, R * 0.025, 160, 1, true), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: night ? 2.2 : 0.7, roughness: 0.3, side: THREE.DoubleSide }));
    led.scale.z = OV; led.position.y = R * 0.36; g.add(led);
    // the bowl: two tiers of seats in rows (stripes run around the bowl), aisles every so often
    const rows = (c1, c2) => canvasTex(1024, 64, (x, w, h) => { for (let r2 = 0; r2 < 16; r2++) { x.fillStyle = r2 % 2 ? '#' + c1.getHexString() : '#' + c2.getHexString(); x.fillRect(0, r2 * 4, w, 4); } x.fillStyle = 'rgba(230,230,230,.85)'; for (let k = 0; k < 24; k++) x.fillRect(k * w / 24, 0, 3, h); }, 6);
    g.add(lathe([[0.64, 0.06], [0.78, 0.15], [0.8, 0.15]], new THREE.MeshStandardMaterial({ map: rows(seat2, seat2.clone().multiplyScalar(0.82)), roughness: 0.65, side: THREE.DoubleSide })));
    g.add(lathe([[0.8, 0.15], [0.84, 0.17], [0.96, 0.3], [1.0, 0.33]], new THREE.MeshStandardMaterial({ map: rows(seat, seat.clone().multiplyScalar(0.8)), roughness: 0.6, side: THREE.DoubleSide })));
    // a packed house: fans in the stands, mostly in team colors
    { const fans = [], rr = rng(name.length * 131 + 7), palette = [col, col, col, new THREE.Color(0xffffff), new THREE.Color(0x222428), col.clone().offsetHSL(0, 0, 0.15), new THREE.Color(0xd8c8a8)];
      const tier = (r0, r1, y0, y1, n) => { for (let i = 0; i < n; i++) { const a = rr() * Math.PI * 2, t = rr(), r2 = r0 + (r1 - r0) * t; fans.push({ x: Math.cos(a) * r2 * R, y: (y0 + (y1 - y0) * t) * R + R * 0.012, z: Math.sin(a) * r2 * R * OV, c: palette[Math.floor(rr() * palette.length)] }); } };
      tier(0.67, 0.78, 0.075, 0.15, 520); tier(0.86, 0.97, 0.19, 0.31, 760);
      const fm = new THREE.InstancedMesh(new THREE.SphereGeometry(R * 0.011, 6, 4), new THREE.MeshStandardMaterial({ roughness: 0.8, emissive: night ? 0x222222 : 0 }), fans.length), q = new THREE.Object3D();
      fans.forEach((f, i) => { q.position.set(f.x, f.y, f.z); q.scale.set(1, 1.4, 1); q.updateMatrix(); fm.setMatrixAt(i, q.matrix); fm.setColorAt(i, f.c); }); fm.castShadow = false; fm.receiveShadow = true; g.add(fm); }
    // the roof: a translucent membrane on radial steel trusses, a glowing team-color edge
    g.add(lathe([[0.84, 0.4], [1.04, 0.37], [1.05, 0.39], [0.84, 0.42]], new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.3, metalness: 0.2, transparent: true, opacity: 0.88, emissive: night ? 0x2c3440 : 0, side: THREE.DoubleSide })));
    { const steelM = new THREE.MeshStandardMaterial({ color: 0xb8c0ca, metalness: 0.8, roughness: 0.3 });
      for (let k = 0; k < 32; k++) { const a = k / 32 * Math.PI * 2, rr2 = 0.95 * R, tr = new THREE.Mesh(roundBox(THREE, 0.2).scale(R * 0.2, R * 0.012, R * 0.012), steelM); tr.position.set(Math.cos(a) * rr2, R * 0.425, Math.sin(a) * rr2 * OV); tr.rotation.y = -Math.atan2(Math.sin(a) * OV, Math.cos(a)); tr.rotation.z = 0.12; tr.castShadow = true; g.add(tr); } }
    const edge = new THREE.Mesh(new THREE.TorusGeometry(R * 0.84, R * 0.012, 16, 160), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: night ? 1.6 : 0.6 }));
    edge.rotation.x = Math.PI / 2; edge.scale.y = OV; edge.position.y = R * 0.41; g.add(edge);
    // two video boards at the ends of the bowl, glowing with the team's name
    { const board = canvasTex(512, 220, (x, w, h) => { const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, hex); gr.addColorStop(1, '#' + dark.getHexString()); x.fillStyle = gr; x.fillRect(0, 0, w, h);
        x.fillStyle = 'rgba(255,255,255,.08)'; for (let k = 0; k < h; k += 4) x.fillRect(0, k, w, 1);
        x.fillStyle = '#fff'; x.font = `900 ${abbr.length > 3 ? 104 : 128}px Arial Black, Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 12; x.fillText(abbr, w / 2, h * 0.46);
        x.font = '700 26px Arial, sans-serif'; x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.85)'; x.fillText('KICKOFF', w / 2, h * 0.86); });
      for (const sd of [-1, 1]) { const scr = new THREE.Mesh(new THREE.PlaneGeometry(R * 0.36, R * 0.155), new THREE.MeshStandardMaterial({ map: board, emissive: 0xffffff, emissiveMap: board, emissiveIntensity: night ? 1.3 : 0.55, roughness: 0.4 }));
        scr.position.set(sd * R * 0.9, R * 0.52, 0); scr.rotation.y = -sd * Math.PI / 2; g.add(scr);
        const frame = new THREE.Mesh(roundBox(THREE, 0.1).scale(R * 0.02, R * 0.18, R * 0.39), new THREE.MeshStandardMaterial({ color: 0x1a1c22, metalness: 0.6, roughness: 0.4 })); frame.position.set(sd * R * 0.912, R * 0.52, 0); frame.castShadow = true; g.add(frame);
        for (const u of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.008, R * 0.008, R * 0.12, 10), frame.material); leg.position.set(sd * R * 0.92, R * 0.42, u * R * 0.12); g.add(leg); } } }
    // field: yard lines and numbers, hash marks, team-color end zones with the name, a midfield logo circle
    const fieldMap = canvasTex(1024, 512, (x, w, h) => {
      for (let i = 0; i < 20; i++) { x.fillStyle = i % 2 ? '#3f8a35' : '#4a9a3d'; x.fillRect(i * w / 20, 0, w / 20, h); }
      const L = 80, Rr = w - 80, T = 60, B = h - 60, yd = (Rr - L) / 12; x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 4; x.strokeRect(L - yd, T, Rr - L + 2 * yd, B - T);
      x.fillStyle = hex; x.fillRect(L - yd, T, yd, B - T); x.fillRect(Rr, T, yd, B - T);
      x.save(); x.fillStyle = 'rgba(255,255,255,.92)'; x.font = '900 40px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const [ex, rot] of [[L - yd / 2, -Math.PI / 2], [Rr + yd / 2, Math.PI / 2]]) { x.save(); x.translate(ex, h / 2); x.rotate(rot); x.fillText(abbr, 0, 0); x.restore(); } x.restore();
      for (let k = 0; k <= 12; k++) { const lx = L + k * yd; x.lineWidth = k === 6 ? 5 : 3; x.beginPath(); x.moveTo(lx, T); x.lineTo(lx, B); x.stroke(); for (let m = 1; m < 5; m++) { const hx = lx + m * yd / 5; if (k < 12) { x.beginPath(); x.moveTo(hx, h / 2 - 40); x.lineTo(hx, h / 2 - 30); x.moveTo(hx, h / 2 + 30); x.lineTo(hx, h / 2 + 40); x.stroke(); } } }
      x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '700 22px Arial, sans-serif'; x.textAlign = 'center'; for (let k = 1; k < 12; k++) if (k % 2 === 0) { const n = 10 * (k <= 6 ? k / 2 : 6 - (k - 6) / 2) * 2 / 2; x.fillText(String(Math.min(50, (k <= 6 ? k : 12 - k) * 10)), L + k * yd, T + 30); x.fillText(String(Math.min(50, (k <= 6 ? k : 12 - k) * 10)), L + k * yd, B - 30); }
      x.beginPath(); x.arc(w / 2, h / 2, 46, 0, 6.283); x.fillStyle = hex; x.fill(); x.lineWidth = 5; x.strokeStyle = '#fff'; x.stroke(); x.fillStyle = '#fff'; x.font = '900 34px Arial, sans-serif'; x.textBaseline = 'middle'; x.fillText(abbr.slice(0, 3), w / 2, h / 2 + 2);
    });
    fieldMap.wrapS = THREE.ClampToEdgeWrapping; fieldMap.repeat.x = 1;
    const field = new THREE.Mesh(new THREE.CircleGeometry(R * 0.66, 96), new THREE.MeshStandardMaterial({ map: fieldMap, roughness: 0.9, emissive: night ? 0x1a3a14 : 0, emissiveMap: night ? fieldMap : null, emissiveIntensity: night ? 0.5 : 0 }));
    field.rotation.x = -Math.PI / 2; field.scale.y = OV; field.position.y = R * 0.055; field.receiveShadow = true; g.add(field);
    // four floodlight banks: a mast, a head full of lamps, and a glow
    const towers = [], lampTex = canvasTex(64, 32, (x, w, h) => { x.fillStyle = '#2a2d33'; x.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { x.fillStyle = '#fffbe8'; x.beginPath(); x.arc(4 + i * 8, 4 + j * 8, 3, 0, 6.283); x.fill(); } });
    const glowTex = canvasTex(256, 256, (x, w, h) => { const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(255,248,220,1)'); gr.addColorStop(0.3, 'rgba(255,240,200,.45)'); gr.addColorStop(1, 'rgba(255,240,200,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = sx * R * 0.8, pz = sz * R * 0.8 * OV;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.012, R * 0.02, R * 0.56, 16), new THREE.MeshStandardMaterial({ color: 0xb8bec6, metalness: 0.6, roughness: 0.35 }));
      pole.position.set(px, R * 0.65, pz); pole.castShadow = true;
      const lamp = new THREE.Mesh(roundBox(THREE, 0.15).scale(R * 0.16, R * 0.08, R * 0.025), new THREE.MeshStandardMaterial({ color: 0xffffff, map: lampTex, emissive: 0xfff3cf, emissiveMap: lampTex, emissiveIntensity: 0.3 }));
      lamp.position.set(px, R * 0.95, pz); lamp.lookAt(0, 0, 0); lamp.rotateX(-0.35);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: night ? 0.9 : 0.15 })); glow.scale.set(R * 0.6, R * 0.6, 1); glow.position.copy(lamp.position); lamp.userData.glow = glow;
      g.add(pole, lamp, glow); towers.push(lamp);
    }
    // the entrance: two pylons with banners in team colors, and an arch with the name
    { const pyl = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.5, roughness: 0.4 });
      for (const sd of [-1, 1]) { const p2 = new THREE.Mesh(roundBox(THREE, 0.15).scale(R * 0.05, R * 0.3, R * 0.05), pyl); p2.position.set(sd * R * 0.2, R * 0.15, R * 1.08 * OV); p2.castShadow = true; g.add(p2);
        const ban = new THREE.Mesh(new THREE.PlaneGeometry(R * 0.04, R * 0.2), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: night ? 0.6 : 0, side: THREE.DoubleSide })); ban.position.set(sd * R * 0.2, R * 0.15, R * 1.08 * OV + R * 0.027); g.add(ban); }
      const sign = canvasTex(512, 64, (x, w, h) => { x.fillStyle = '#16181d'; x.fillRect(0, 0, w, h); x.fillStyle = hex; x.fillRect(0, h - 8, w, 8); x.fillStyle = '#fff'; x.font = '800 34px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name.toUpperCase().slice(0, 26), w / 2, h / 2 - 3); });
      const arch = new THREE.Mesh(roundBox(THREE, 0.2).scale(R * 0.46, R * 0.06, R * 0.03), new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: night ? 0.9 : 0.15 })); arch.position.set(0, R * 0.31, R * 1.08 * OV); arch.castShadow = true; g.add(arch); }
    // flags on the roof
    const flags = [];
    for (const sx of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.007, R * 0.007, R * 0.24, 12), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.5 }));
      pole.position.set(sx * R * 0.3, R * 0.54, -R * 0.95 * OV); g.add(pole);
      const geo = new THREE.PlaneGeometry(R * 0.22, R * 0.12, 10, 4); geo.translate(R * 0.11, 0, 0);
      const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: 0.7, emissive: col, emissiveIntensity: night ? 0.5 : 0 }));
      cloth.position.set(sx * R * 0.3, R * 0.6, -R * 0.95 * OV); cloth.castShadow = true; g.add(cloth);
      flags.push({ cloth, base: geo.attributes.position.array.slice(), ph: sx * 1.7 });
    }
    let light = null;
    if (night) { light = new THREE.PointLight(0xffd9a0, 0, R * 8, 2); light.position.set(0, R * 2.2, 0); light.userData.full = 1.9 * (R * 2.2) * (R * 2.2); g.add(light);
      // and a warm pool of light on the ground all round it, fading out over ~2.5 stadium widths (the floodlights'
      // spill): without it the bowl sat bright on unlit grass
      const pc = document.createElement('canvas'); pc.width = pc.height = 256; const px = pc.getContext('2d'), gr = px.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, 'rgba(255,214,150,1)'); gr.addColorStop(0.35, 'rgba(255,200,130,0.6)'); gr.addColorStop(0.7, 'rgba(255,190,120,0.18)'); gr.addColorStop(1, 'rgba(255,190,120,0)'); px.fillStyle = gr; px.fillRect(0, 0, 256, 256);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(R * 2.6, 64), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(pc), transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 }));
      pool.rotation.x = -Math.PI / 2; pool.position.y = R * 0.01; pool.renderOrder = 1; g.add(pool); } // (scaled to the bowl -- a fixed intensity this close blew the field out to white -- and hung high, so a warm pool spills onto the ground and trees around)
    // PRIMETIME (night only): hazy shafts down from the light banks, camera flashes popping in the stands
    // (a burst as the team lands, then a sparkle)
    const nticks = []; let flashSince = -1;
    if (night) {
      for (const tw of towers) { const L = R * 1.05, m = softBeam(THREE, 0xffefc8, 1, 1.3); m.opacity = 0.26;
        const cg = new THREE.ConeGeometry(R * 0.3, L, 20, 1, true); cg.translate(0, -L / 2, 0); const b = new THREE.Mesh(cg, m);
        const dir = new THREE.Vector3(-tw.position.x * 0.6, R * 0.1 - tw.position.y, -tw.position.z * 0.6).normalize(); b.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir); b.position.copy(tw.position); b.renderOrder = 2; g.add(b); }
      { const N = 40, fp = new Float32Array(N * 3), fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
        const fl = new THREE.Points(fg, new THREE.PointsMaterial({ map: towers[0].userData.glow.material.map, size: R * 0.14, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); fl.frustumCulled = false; g.add(fl);
        const hh = (x) => { const v = Math.sin(x * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
        nticks.push((sT) => { const rate = flashSince < 0 ? 0 : 0.05 + 0.6 * Math.exp(-flashSince / 1.0), fr = Math.floor(sT * 14);
          for (let i = 0; i < N; i++) { const k = i * 7.13 + fr * 1.37; if (hh(k) < rate) { const a = hh(k + 1) * 6.283, rr = R * (0.7 + 0.13 * hh(k + 2)); fp[i * 3] = Math.cos(a) * rr; fp[i * 3 + 1] = R * (0.14 + 0.22 * hh(k + 3)); fp[i * 3 + 2] = Math.sin(a) * rr * OV; } else fp[i * 3 + 1] = -1e3; }
          fg.attributes.position.needsUpdate = true; }); }
    }
    const wave = (s) => {
      for (const f of flags) {
        const p = f.cloth.geometry.attributes.position, b = f.base;
        for (let i = 0; i < p.count; i++) { const xx = b[i * 3]; p.array[i * 3 + 2] = b[i * 3 + 2] + Math.sin(xx / R * 26 - s * 7 + f.ph) * (xx / (R * 0.22)) * R * 0.035; }
        p.needsUpdate = true; f.cloth.geometry.computeVertexNormals();
      }
      led.material.emissiveIntensity = (night ? 2.2 : 0.7) * (0.85 + 0.15 * Math.sin(s * 2.2)); // the ribbon breathes
      for (const t of nticks) t(s);
    };
    // The reveal (like the Big Ten map): nothing here until the team arrives, then the venue rises out
    // of the ground with a springy overshoot and the theme's props pop up one after another around it.
    const base = new THREE.Group(); while (g.children.length) base.add(g.children[0]); g.add(base);
    const vb = stadiumVibe(THREE, team, R, night, OV, col);
    if (vb.wall != null) wall.material.color.set(vb.wall).lerp(new THREE.Color(0xffffff), 0.25); // the theme's material on the walls (tints the arch texture)
    const pops = []; while (vb.g.children.length) { const w = new THREE.Group(); w.add(vb.g.children[0]); g.add(w); pops.push(w); }
    const spring = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2)); // overshoot, settle
    const pop = (since) => {
      const k0 = clamp01((since + 0.3) / 0.45); base.scale.set(Math.max(0.001, spring(clamp01(k0 * 1.3))), Math.max(0.001, spring(k0)), Math.max(0.001, spring(clamp01(k0 * 1.3)))); base.visible = k0 > 0;
      pops.forEach((w, i) => { const k = clamp01((since - 0.12 - Math.min(i * 0.03, 0.4)) / 0.32), sc = Math.max(0.001, spring(k) * 1.18); w.scale.setScalar(sc); w.visible = k > 0; }); // props 18% bigger than modeled
    };
    pop(-1);
    return { g, wave: (s) => { wave(s); vb.tick(s); }, light, towers, radius: R * 1.12, kit: vb.kit, pop, flash: (since) => { flashSince = since; } };
  }
  // ------------------------------------------------------------------ each team's own stadium
  // One shared venue, themed for the team: its walls take the theme's material, and a signature
  // set of props (with a little magic: sparkles, glows, floating things) goes around it, picked
  // from the team's name. Everything stays within ~1.45 R so it never touches a neighbor, and
  // clear of the emblem floating over the middle (|x| < ~0.8 R, ~0.7 R to 2.3 R up).
  // Returns { g, kit, wall, tick(s) }.
  // (big: the desk's live stadium, seen at full size and up close. Things stand on the ground, keep clear of the gate, and
  // nothing strobes. The films don't pass it, and get exactly what they always did.)
  function stadiumVibe(THREE, team, R, night, OV, col, big) {
    const g = new THREE.Group(), ticks = [], name = String(team.name || ''), rnd = rng(name.length * 977 + name.charCodeAt(0));
    const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.6 }, o));
    const glowM = (c, k = 1.6) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: night ? k : k * 0.4, roughness: 0.4 });
    const add = (m, x, y, z, parent = g) => { m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    const ring = (n, rad, fn) => { const a0 = big && n % 4 === 0 && rad > R * 1.05 && rad < R * 1.4 ? Math.PI / 8 : big && n === 5 ? -0.3 : 0; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + a0; fn(Math.cos(a) * rad, Math.sin(a) * rad * OV, a, i); } };
    const corners = (rad, fn) => [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([sx, sz], i) => fn(sx * rad * 0.72, sz * rad * 0.72 * OV, i));
    const stone = M(big && night ? 0xa39d92 : night ? 0x6a6a70 : 0xb9b3a6, { roughness: 0.9 }), wood = M(big && night ? 0x6a4a30 : night ? 0x3a2a1c : 0x7a5434, { roughness: 0.85 }), gold = M(0xe6b43c, { metalness: 0.9, roughness: 0.22 }), white = M(0xf2f2f2, { roughness: 0.35 });
    const teamM = M(col);
    const side = R * 1.3; // the "front yard" beside the bowl (+x), where the big signature piece stands
    // a little magic: sparkles drifting up around the stadium
    const sparkles = (c, n = 70, size = 0.035) => { const pos = new Float32Array(n * 3), seed = []; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, rr = R * (0.95 + rnd() * 0.45); seed.push([Math.cos(a) * rr, rnd(), Math.sin(a) * rr * OV, rnd() * 6]); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: softDot(THREE), color: c, size: R * size * 1.7, transparent: true, opacity: night ? 0.95 : 0.7, depthWrite: false, blending: THREE.AdditiveBlending })); g.add(pts);
      ticks.push((s) => { seed.forEach(([x, p0, z, ph], i) => { const y = ((p0 + s * 0.12) % 1); pos[i * 3] = x + Math.sin(s + ph) * R * 0.04; pos[i * 3 + 1] = y * R * 1.6; pos[i * 3 + 2] = z; }); geo.attributes.position.needsUpdate = true; }); };
    // a tube that tapers from r0 to r1 along a smooth line (horns, claws)
    const taper = (pts, r0, r1, m, o = {}) => { const cv = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q).multiplyScalar(R))), N = 40, ge = new THREE.TubeGeometry(cv, N, 1, 18, false), P = ge.attributes.position, v2 = new THREE.Vector3(); for (let i = 0; i <= N; i++) { const c0 = cv.getPointAt(i / N), k = R * (r0 + (r1 - r0) * Math.pow(i / N, o.pow || 1)); for (let j = 0; j <= 18; j++) { const q = i * 19 + j; v2.fromBufferAttribute(P, q).sub(c0).multiplyScalar(k).add(c0); P.setXYZ(q, v2.x, v2.y, v2.z); } } ge.computeVertexNormals(); const me = new THREE.Mesh(ge, m); me.castShadow = true; return me; };
    const torch = (x, z) => { if (PX) return; add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.01, R * 0.014, R * 0.32, 10), wood), x, R * 0.16, z); const f = add(new THREE.Mesh(new THREE.ConeGeometry(R * 0.03, R * 0.09, 16), glowM(0xff9a2a, 3)), x, R * 0.36, z); f.castShadow = false; ticks.push((s) => { f.scale.set(1, 0.8 + 0.3 * Math.sin(s * 11 + x * 40), 1); }); };
    const tower = (x, z, h, rad, roofM) => { add(new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.08, h, 28), stone), x, h / 2, z); if (!PX) add(new THREE.Mesh(new THREE.ConeGeometry(rad * 1.3, h * 0.55, 28), roofM), x, h + h * 0.27, z); };
    const pennant = (x, z, y) => { if (PX) return; add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.006, R * 0.006, R * 0.25, 8), white), x, y + R * 0.12, z); const f = add(new THREE.Mesh(new THREE.ConeGeometry(R * 0.045, R * 0.16, 3), teamM), x + R * 0.07, y + R * 0.2, z); f.rotation.z = Math.PI / 2; ticks.push((s) => { f.rotation.y = Math.sin(s * 3 + x) * 0.4; }); };
    const crenels = () => big && window.DeskArch ? 0 /* (its own walls have them) */ : big ? ring(110, R * 1.045, (x, z, a, i) => { if (i % 2) return; const b = add(new THREE.Mesh(new THREE.BoxGeometry(R * 0.035, R * 0.05, R * 0.045), stone), x, R * 0.418, z); b.rotation.y = -Math.atan2(Math.sin(a) / OV, Math.cos(a)); }) : ring(36, R * 1.04, (x, z, a, i) => { if (i % 2) return; const b = add(new THREE.Mesh(roundBox(THREE, 0.15), stone), x, R * 0.38, z); b.scale.set(R * 0.09, R * 0.08, R * 0.05); b.rotation.y = -a; });
    const fireworks = (n, hue0 = 0.05) => {
      if (big) return; // (there, fireworks mean somebody won)
      for (let k = 0; k < n; k++) { const cc = new THREE.Color().setHSL((k * 0.27 + hue0) % 1, 0.95, 0.62);
        const fw = makeFirework(THREE, g, { x: (k - (n - 1) / 2) * R * 0.9, y: R * (2.9 + k * 0.3), z: 0, y0: R * 0.35, rad: R * 0.6, N: 110, size: R * 0.06, color: cc, period: 2.6, phase: k * 0.37, seed: 31 + k * 7 + name.length, light: night ? 2.2 : 0, ground: 0 });
        ticks.push((s) => fw(s)); }
    };
    const searchlight = (x, z, ph, c = 0xfff2d0) => { const m = softBeam(THREE, c, 0, 1.1); m.opacity = (night ? 0.5 : 0.16) * (big ? 0.3 : 1); const b = new THREE.Mesh(new THREE.ConeGeometry(R * (big ? 0.09 : 0.13), R * 3.4, 24, 1, true), m); b.geometry.translate(0, R * 1.7, 0); const piv = new THREE.Group(); piv.position.set(x, R * 0.1, z); piv.add(b); g.add(piv); ticks.push((s) => { b.rotation.z = Math.sin(s * 0.7 + ph) * 0.45; piv.rotation.y = s * 0.3 + ph; }); };
    const cloud = (y, rad, c, parent) => { const cg = new THREE.Group(); const cm = M(c, { roughness: 1 }); for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(rad * (0.8 + (i % 3) * 0.2), 24, 16), cm); m.position.set((i % 3 - 1) * rad * 1.3, (i % 2) * rad * 0.3, (Math.floor(i / 3) - 1) * rad * 0.8); m.scale.y = 0.62; cg.add(m); } cg.position.y = y; (parent || g).add(cg); return cg; };
    const dn = String(team.design || name), v = (re) => re.test(dn); // (by the team's own design, so a new name changes nothing)
    let kit = 'classic', wall = null;
    if (v(/gunner/i)) kit = 'fortress'; else if (v(/conquer/i)) kit = 'castle'; else if (v(/crusader/i)) kit = 'crusade'; else if (v(/raider/i)) kit = 'viking'; else if (v(/crab/i)) kit = 'crab'; else if (v(/aqua/i)) kit = 'fountains';
    else if (v(/hurricane|blizzard/i)) kit = 'storm'; else if (v(/champ/i)) kit = 'trophy'; else if (v(/oscar/i)) kit = 'dog'; else if (v(/aces/i)) kit = 'tennis';
    else if (v(/joe buck/i)) kit = 'broadcast'; else if (v(/bababooey/i)) kit = 'radio'; else if (v(/end the season/i)) kit = 'jets'; else if (v(/finest/i)) kit = 'dome'; else if (v(/blast/i)) kit = 'fireworks';
    else if (v(/touchdown/i)) kit = 'goalposts'; else if (v(/sax/i)) kit = 'sax'; else if (v(/megatron/i)) kit = 'mech'; else if (v(/stormtrooper/i)) kit = 'scifi'; else if (v(/scary|jason/i)) kit = 'spooky';
    else if (v(/steal/i)) kit = 'heist'; else if (v(/jackass|jommy/i)) kit = 'barn';
    let decor = kit; { const past = window.DeskPast && DeskPast.of(dn); if (past && big) { kit = past.kit; decor = past.decor; } }
    // close up, the desk has its own models for everything outside (desk-props.js); what's below is for the films, and for when that didn't load
    let PX = null; if (big && window.DeskProps) { try { PX = DeskProps.build(THREE, decor, { R, col: new THREE.Color(col), night }); } catch (e) { console.warn('props', e); } }
    // (where a corner tower leaves no room, or the piece is wide: out to the sides, where the plaza is widest. Nothing may cross the curb: 178 out across, 131.7 deep)
    const PLACE = { fortress: { fl: [-147, 0, -Math.PI / 2] }, castle: { fl: [-150, 0, -Math.PI / 2], frr: [142, 45, 0], br: [142, -46, 0], bl: [-142, -46, 0] }, viking: { fl: [-149.5, 0, -Math.PI / 2], frr: [147, 38, 0.8], br: [147, -36, 0] }, crusade: { fl: [-151, 0, -Math.PI / 2], frr: [151, 0, Math.PI / 2] }, mech: { fl: [-143, 42, -0.7], frr: [147, 46, 0.7] }, jets: { bl: [-97.5, -79.5, 0] }, crab: { fl: [-122, -70, 0], bl: [-118, -72, 0], br: [120, -72, 0] } };
    if (PX) { for (const [k, x, z] of [['fl', -0.95, 1.05], ['bl', -0.95, -1.05], ['br', 0.95, -1.05], ['frr', 0.95, 1.05], ['all', 0, 0]]) if (PX[k]) { const out = k !== 'all' && /^(fortress|castle|crusade|mech)$/.test(kit) ? 1.07 : 0.97; /* (clear of the corner towers) */ const at = PLACE[kit] && PLACE[kit][k]; if (at) { PX[k].position.set(at[0], 0, at[1]); PX[k].rotation.y = at[2] || 0; } else PX[k].position.set(x * R * out, 0, z * R * OV * out); g.add(PX[k]); } PX.ticks.forEach((f) => ticks.push(f)); }
    switch (kit) {
      case 'fortress': wall = 0xc9c2b2; if (PX) { wall = 0x5d5a56; break; } crenels(); corners(R * 1.14, (x, z) => { tower(x, z, R * 0.65, R * 0.11, teamM); pennant(x, z, R * 1.0); });
        if (!PX) ring(4, R * 1.24, (x, z, a, i) => { const cy = big ? 0.075 : 0.44, c = add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.03, R * 0.045, R * 0.26, 20), M(big ? 0x4a4e56 : 0x2a2a2e, { metalness: 0.8, roughness: 0.3 })), x, R * cy, z); if (big) { const cr = new THREE.Group(); cr.position.set(x, 0, z); cr.rotation.y = -a; for (const sd of [-1, 1]) { const w = new THREE.Mesh(new THREE.TorusGeometry(R * 0.05, R * 0.009, 10, 28), wood); w.position.set(0, R * 0.058, sd * R * 0.06); w.castShadow = true; cr.add(w); for (let q = 0; q < 4; q++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(R * 0.1, R * 0.007, R * 0.007), wood); sp.position.copy(w.position); sp.rotation.z = q * Math.PI / 4; cr.add(sp); } } const bed = new THREE.Mesh(new THREE.BoxGeometry(R * 0.2, R * 0.02, R * 0.09), wood); bed.position.set(-R * 0.03, R * 0.035, 0); bed.castShadow = true; cr.add(bed); g.add(cr); } c.rotation.order = 'YZX'; c.rotation.y = -a; c.rotation.z = Math.PI / 2 - 0.25;
          const puff = add(big ? new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(THREE), color: 0xb8bcc4, transparent: true, depthWrite: false })) : new THREE.Mesh(new THREE.SphereGeometry(R * 0.06, 16, 12), new THREE.MeshStandardMaterial({ color: 0xeeeeee, transparent: true, opacity: 0, roughness: 1, depthWrite: false })), x * 1.25, R * 0.5, z * 1.25); puff.castShadow = false;
          ticks.push((s) => { const ph = (s * 0.35 + i * 0.25) % 1; puff.scale.setScalar((0.4 + ph * 2.2) * (big ? R * 0.16 : 1)); puff.material.opacity = ph < 0.6 ? (0.6 - ph) * (big ? 0.7 : 1.2) : 0; puff.position.set(x * ((big ? 1.12 : 1.22) + ph * 0.25), R * ((big ? 0.12 : 0.5) + ph * 0.3), z * ((big ? 1.12 : 1.22) + ph * 0.25)); }); }); break;
      case 'castle': case 'crusade': wall = 0xbdb6a6; if (kit === 'castle' && PX) { wall = 0x565755; break; } if (PX) { wall = 0xb9a985; break; } if (kit === 'castle') crenels(); corners(R * 1.14, (x, z) => { tower(x, z, R * 0.75, R * 0.11, teamM); pennant(x, z, R * 1.12); });
        if (!PX) ring(10, R * (big ? 1.1 : 1.08), (x, z, a, i) => { const sh = add(new THREE.Mesh(new THREE.CircleGeometry(R * 0.055, 28), M(i % 2 ? col : 0xf0e6c8, { side: THREE.DoubleSide, metalness: 0.4 })), x, R * 0.22, z); sh.lookAt(x * 3, R * 0.22, z * 3); });
        if (kit === 'castle' && !PX) { // the sword in the stone
          add(new THREE.Mesh(new THREE.DodecahedronGeometry(R * 0.12, 2), stone), side, R * 0.08, 0).scale.y = 0.6;
          { const blade = add(new THREE.Mesh(roundBox(THREE, 0.2).scale(R * 0.02, R * 0.4, R * 0.06), new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.95, roughness: 0.15, emissive: 0x8fd0ff, emissiveIntensity: 0 })), side, R * 0.33, 0); ticks.push((s) => { blade.material.emissiveIntensity = (night ? 1.5 : 0.6) * (0.5 + 0.5 * Math.sin(s * 2.4)); }); }
          add(new THREE.Mesh(roundBox(THREE, 0.3).scale(R * 0.03, R * 0.03, R * 0.2), gold), side, R * 0.54, 0); add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.025, 16, 12), gold), side, R * 0.63, 0);
          sparkles(0xfff0b0, 40, 0.03);
        } else { ring(6, R * 1.32, (x, z) => torch(x, z)); }
        break;
      case 'viking': wall = 0x8a6440; if (PX) break; ring(8, R * 1.12, (x, z, a, i) => { add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.028, R * 0.034, R * 0.6, 14), wood), x, R * 0.3, z);
          if (big) { const hh = new THREE.Group(); hh.position.set(x, R * 0.6, z); hh.rotation.y = -a + Math.PI / 2; g.add(hh); const cp = new THREE.Mesh(new THREE.SphereGeometry(R * 0.04, 24, 16), M(0x9aa0a8, { metalness: 0.8, roughness: 0.3 })); cp.castShadow = true; hh.add(cp); for (const sd of [-1, 1]) hh.add(taper([[sd * 0.02, 0.01, 0], [sd * 0.075, 0.015, 0], [sd * 0.115, 0.06, 0], [sd * 0.105, 0.125, 0]], 0.02, 0.002, M(0xefe6d2, { roughness: 0.45 }))); }
          else for (const sd of [-1, 1]) { const h = add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.07, R * 0.014, 10, 28, Math.PI * 0.6), white), x, R * 0.66, z); h.rotation.set(0, -a + Math.PI / 2, sd > 0 ? -0.2 : Math.PI + 0.2); } });
        if (!PX) ring(14, R * (big ? 1.1 : 1.07), (x, z, a, i) => { const sh = add(new THREE.Mesh(new THREE.CircleGeometry(R * 0.05, 28), M(i % 2 ? col : 0xd9c7a0, { side: THREE.DoubleSide })), x, R * 0.2, z); sh.lookAt(x * 3, R * 0.2, z * 3); });
        ring(4, R * 1.35, (x, z) => torch(x, z)); break;
      case 'crab': case 'fountains': { wall = kit === 'crab' ? 0xe8d8b8 : 0xbfe6f2; if (kit === 'crab' && PX) break; // (its own shore: desk-props.js)
        const moat = add(new THREE.Mesh(new THREE.RingGeometry(R * 1.13, R * 1.34, 120), M(big ? (night ? 0x1a6f94 : 0x2f9cc4) : 0x3fb0dc, { metalness: 0.2, roughness: 0.08, side: THREE.DoubleSide })), 0, big ? 0.35 : R * 0.03, 0); if (big) { for (const q of [1.14, 1.34]) { const k = add(new THREE.Mesh(new THREE.TorusGeometry(R * q, 1, 10, 200), stone), 0, 0.28, 0); k.rotation.x = Math.PI / 2; k.scale.y = OV; } for (const sz of [-1, 1]) { const w = R * 0.27 * OV, b = add(new THREE.Mesh(new THREE.BoxGeometry(74, 1.2, w), stone), 0, 0.75, sz * R * 1.245 * OV); b.receiveShadow = true; for (const sx of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.2, w), stone), sx * 37, 1.8, sz * R * 1.245 * OV); } } moat.rotation.x = -Math.PI / 2; moat.scale.y = OV; moat.receiveShadow = true;
        if (kit === 'crab') { // two giant claws arching up over the front of the stadium
          const red = M(0xd8432a, { roughness: 0.4, metalness: 0.1 });
          if (PX) { /* theirs */ } else if (big) { for (const sd of [-1, 1]) { const cl = new THREE.Group(); cl.position.set(sd * side * 1.12, 0, 0); cl.rotation.y = Math.PI / 2; g.add(cl); /* (one either side of the building, open towards the front) */ cl.add(taper([[0, 0, 0], [0.03, 0.16, sd * 0.05], [0, 0.32, sd * 0.03], [-0.03, 0.42, 0]], 0.06, 0.045, red)); const hand = new THREE.Group(); hand.position.set(-R * 0.03, R * 0.44, 0); cl.add(hand); const pl = new THREE.Mesh(new THREE.SphereGeometry(R * 0.1, 32, 20), red); pl.scale.set(0.7, 1, 1.15); pl.position.y = R * 0.05; pl.castShadow = true; hand.add(pl); hand.add(taper([[0, 0.1, -sd * 0.05], [0, 0.22, -sd * 0.11], [0, 0.33, -sd * 0.07], [0, 0.39, sd * 0.01]], 0.068, 0.006, red)); const jaw = new THREE.Group(); jaw.position.set(0, R * 0.08, sd * R * 0.06); jaw.add(taper([[0, 0, 0], [0, 0.1, sd * 0.055], [0, 0.2, sd * 0.045], [0, 0.27, -sd * 0.01]], 0.05, 0.005, red)); hand.add(jaw); ticks.push((s) => { jaw.rotation.x = sd * (0.12 + 0.12 * Math.sin(s * 0.9 + sd)); }); } }
          else for (const sd of [-1, 1]) { const arm = add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.36, R * 0.05, 16, 40, Math.PI * 0.75), red), side * 0.95, R * 0.05, sd * R * 0.42); arm.rotation.set(0, Math.PI / 2, sd > 0 ? 0.15 : Math.PI - 0.15);
            const pin = add(new THREE.Mesh(new THREE.ConeGeometry(R * 0.07, R * 0.22, 20), red), side * 0.95, R * 0.62, sd * R * 0.12); pin.rotation.x = sd * 2.2; ticks.push((s) => { pin.rotation.x = sd * (2.2 + Math.sin(s * 2.4) * 0.25); }); }
          ring(10, R * 1.24, (x, z, a, i) => { if (big && Math.abs(x) < 52) { x = Math.sign(x) * 54; z = Math.sign(z) * R * 1.24 * OV * Math.sqrt(1 - Math.pow(x / (R * 1.24), 2)); } /* (clear of the bridges) */ const y = big ? 2.1 : R * 0.05, b = add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.028, big ? 36 : 16, big ? 24 : 12), M(i % 2 ? 0xd23c2c : 0xffffff)), x, y, z); ticks.push((s) => { b.position.y = y + Math.sin((big ? 1.1 : 2) * s + i) * (big ? 0.35 : R * 0.012); }); });
        } else if (!PX) { ring(8, R * 1.24, (x, z, a, i) => { const m = softBeam(THREE, 0xdff6ff, 0, 1.3); m.opacity = 0.95; const j = add(new THREE.Mesh(new THREE.ConeGeometry(R * 0.035, R * 0.55, 18, 1, true), m), x, R * 0.3, z); j.rotation.x = Math.PI; j.castShadow = false; ticks.push((s) => { j.scale.y = 0.7 + 0.3 * Math.sin(s * 3 + i); }); }); }
        sparkles(kit === 'crab' ? 0xcff4ff : 0x9fe8ff, 60, 0.03); break; }
      case 'storm': { wall = 0x9aa3b4; const vort = new THREE.Group(); vort.position.y = R * 2.6; g.add(vort);
        for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, rr = R * (0.8 + 0.2 * (i % 2)); const c = puffCloud(THREE, R * 0.55, i % 3 ? 0xdde2ea : 0xbcc4d2, night, i * 7 + 3); c.position.set(Math.cos(a) * rr, (i % 3) * R * 0.08, Math.sin(a) * rr); vort.add(c); }
        const bolt = add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.012, R * 0.004, R * 1.0, 6), glowM(0xcfe6ff, 4)), R * 1.0, R * 2.05, 0); bolt.castShadow = false;
        ticks.push((s) => { vort.rotation.y = s * (big ? 0.3 : 1.6); if (big) { bolt.visible = false; return; } bolt.visible = Math.sin(s * 7.3) > 0.93 || Math.sin(s * 3.1 + 1) > 0.97; bolt.rotation.z = Math.sin(s * 13) * 0.3; }); break; }
      case 'trophy': { wall = 0xf2e2b0; if (PX) break; add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.11, R * 0.13, R * 0.14, 32), M(0x2a2a2e)), side, R * 0.07, 0);
        const cup = add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.07, 0], [0.03, 0.06], [0.03, 0.16], [0.13, 0.27], [0.15, 0.44], [0, 0.41]].map(([a, b2]) => new THREE.Vector2(a * R, b2 * R)), 64), gold), side, R * 0.14, 0);
        for (const sd of [-1, 1]) { const h = add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.06, R * 0.012, 12, 32, Math.PI), gold), side, R * 0.46, sd * R * 0.15); h.rotation.set(0, 0, sd > 0 ? -Math.PI / 2 : Math.PI / 2); h.rotation.y = Math.PI / 2; }
        ticks.push((s) => { cup.rotation.y = s * 0.8; }); sparkles(0xffd84a, 90, 0.04); break; }
      case 'dog': { wall = 0x6a3fa0; if (PX) break; const purple = M(0x6a3fa0), roof = M(0x4a2a78);
        // the royal doghouse, with a crown on top
        const dh = new THREE.Group(); const body = new THREE.Mesh(roundBox(THREE, 0.06), purple); body.scale.set(R * 0.3, R * 0.24, R * 0.3); body.position.y = R * 0.12;
        const rf = new THREE.Mesh(gableRoof(THREE), roof); rf.scale.set(R * 0.247, R * 0.14, R * 0.247); rf.position.y = R * 0.31;
        const door = new THREE.Mesh(new THREE.CircleGeometry(R * 0.07, 24), M(0x1a1020)); door.position.set(-R * 0.151, R * 0.1, 0); door.rotation.y = -Math.PI / 2;
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.07, R * 0.06, R * 0.06, 10, 1, true), M(0xe6b43c, { metalness: 0.9, roughness: 0.2, side: THREE.DoubleSide })); crown.position.y = R * 0.5;
        dh.add(body, rf, door, crown); for (let k = 0; k < 5; k++) { const pt = new THREE.Mesh(new THREE.ConeGeometry(R * 0.014, R * 0.04, 10), gold); const a = k / 5 * 6.283; pt.position.set(Math.cos(a) * R * 0.065, R * 0.545, Math.sin(a) * R * 0.065); dh.add(pt); }
        dh.position.set(side, 0, 0); dh.traverse((m) => { m.castShadow = true; }); g.add(dh); ticks.push((s) => { crown.rotation.y = s * 0.8; crown.position.y = R * (0.5 + 0.012 * Math.sin(s * 2)); });
        // a fire hydrant, a big food bowl, and golden bones -- two crossed in front, more floating around (the magic)
        const hy = add(new THREE.Mesh(new THREE.CapsuleGeometry(R * 0.025, R * 0.06, 6, 16), M(0xd23c2c)), side - R * 0.05, R * 0.05, R * 0.3);
        const bowl = add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.07, 0], [0.09, 0.04], [0.08, 0.04], [0, 0.02]].map(([a, b2]) => new THREE.Vector2(a * R, b2 * R)), 40), M(0xc0c6d0, { metalness: 0.8, roughness: 0.25 })), side - R * 0.02, 0, -R * 0.3);
        const boneGeo = () => { const bg = new THREE.Group(); const shaft = new THREE.Mesh(new THREE.CapsuleGeometry(R * 0.02, R * 0.16, 6, 16), gold); shaft.rotation.z = Math.PI / 2; bg.add(shaft); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(R * 0.03, 16, 12), gold); k.position.set(sx * R * 0.1, 0, sz * R * 0.022); bg.add(k); } return bg; };
        for (let k = 0; k < 6; k++) { const b = boneGeo(); g.add(b); ticks.push((s) => { const a = k / 6 * 6.283 + s * 0.6; b.position.set(Math.cos(a) * R * 1.1, R * (0.55 + 0.12 * Math.sin(s * 2 + k)), Math.sin(a) * R * 1.1 * OV); b.rotation.set(s + k, a, 0.4); }); }
        ring(14, R * 1.2, (x, z, a, i) => { const paw = add(new THREE.Mesh(new THREE.CircleGeometry(R * 0.018, 16), M(0x3a2a20)), x, R * 0.012, z); paw.rotation.x = -Math.PI / 2; for (let t = 0; t < 4; t++) { const toe = new THREE.Mesh(new THREE.CircleGeometry(R * 0.008, 12), paw.material); toe.position.set((t - 1.5) * R * 0.012, R * 0.02, 0.0005); paw.add(toe); } });
        sparkles(0xffe080, 50, 0.03); break; }
      case 'tennis': { wall = 0x2f8a4a; if (PX) { break; } // the All-Star Aces: tennis
        // a tennis ball: fuzzy yellow-green with the curving white seam
        const ballTex = (() => { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const x = cv.getContext('2d'); x.fillStyle = '#d7e84a'; x.fillRect(0, 0, 256, 128);
          for (let k = 0; k < 900; k++) { x.fillStyle = `rgba(${200 + rnd() * 40},${220 + rnd() * 30},${60 + rnd() * 40},.5)`; x.fillRect(rnd() * 256, rnd() * 128, 2, 2); }
          x.strokeStyle = '#ffffff'; x.lineWidth = 7; x.beginPath(); for (let k = 0; k <= 256; k += 4) { const yy = 64 + Math.sin(k / 256 * Math.PI * 2) * 34; if (k) x.lineTo(k, yy); else x.moveTo(k, yy); } x.stroke();
          const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
        const ballM = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.95 });
        // the giant racket leaning beside the stadium
        const rk = new THREE.Group();
        const frame = new THREE.Mesh(new THREE.TorusGeometry(R * 0.2, R * 0.02, 16, 64), M(col, { metalness: 0.4, roughness: 0.3 })); frame.scale.set(0.78, 1, 1); frame.position.y = R * 0.46;
        const sm = new THREE.MeshBasicMaterial({ color: 0xf4f4f4 });
        for (let k = -5; k <= 5; k++) { const v1 = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.0025, R * 0.0025, Math.sqrt(Math.max(0, 1 - (k / 6.2) ** 2)) * R * 0.39, 4), sm); v1.position.set(k * R * 0.026, R * 0.46, 0); rk.add(v1);
          const h1 = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.0025, R * 0.0025, Math.sqrt(Math.max(0, 1 - (k / 6.2) ** 2)) * R * 0.3, 4), sm); h1.rotation.z = Math.PI / 2; h1.position.set(0, R * 0.46 + k * R * 0.033, 0); rk.add(h1); }
        const throat = new THREE.Mesh(new THREE.ConeGeometry(R * 0.06, R * 0.1, 3, 1, true), M(col, { metalness: 0.4, roughness: 0.3, side: THREE.DoubleSide })); throat.position.y = R * 0.22; throat.rotation.y = Math.PI;
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.022, R * 0.025, R * 0.2, 20), M(0x1e1e22, { roughness: 0.7 })); grip.position.y = R * 0.1;
        rk.add(frame, throat, grip); rk.position.set(side, 0, R * 0.1); rk.rotation.set(0, -0.6, -0.28); rk.traverse((m) => { m.castShadow = true; }); g.add(rk);
        // a net, and a ball bouncing back and forth over it
        for (const sz of [-1, 1]) add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.006, R * 0.006, R * 0.1, 10), white), -side, R * 0.05, sz * R * 0.16);
        { const net = add(new THREE.Mesh(new THREE.PlaneGeometry(R * 0.32, R * 0.07), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide })), -side, R * 0.06, 0); net.rotation.y = Math.PI / 2; }
        { const b = add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.035, 24, 16), ballM), -side, R * 0.1, 0); ticks.push((s) => { const ph = (s * 0.7) % 2, d = ph < 1 ? ph : 2 - ph; b.position.set(-side, R * (0.04 + 0.3 * Math.sin(((s * 0.7) % 1) * Math.PI)), (d - 0.5) * R * 0.5); b.rotation.set(s * 4, s * 3, 0); }); }
        // giant tennis balls orbiting (the magic)
        for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(R * 0.06, 28, 18), ballM); b.castShadow = true; g.add(b);
          ticks.push((s) => { const a = k / 4 * 6.283 + s * 0.45; b.position.set(Math.cos(a) * R * 1.15, R * (0.55 + 0.1 * Math.sin(s * 1.8 + k)), Math.sin(a) * R * 1.15 * OV); b.rotation.set(s + k, s * 1.3, 0); }); }
        // white court lines around the plinth
        { const ln = add(new THREE.Mesh(new THREE.RingGeometry(R * 1.14, R * 1.165, 120), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })), 0, R * 0.012, 0); ln.rotation.x = -Math.PI / 2; ln.scale.y = OV; ln.castShadow = false; }
        break; }
      case 'broadcast': case 'radio': { const h = R * (kit === 'radio' ? 1.9 : 1.4), tx = side, tz = -R * 0.35;
        if (!PX) { // (the ones up close are in desk-props.js)
        add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.01, R * 0.055, h, 4), M(0xd23c2c, { metalness: 0.5 })), tx, h / 2, tz);
        for (let k = 1; k < 7; k++) add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.055 * (1 - k / 7), R * 0.004, 6, 20), M(0xf2f2f2)), tx, h * k / 7, tz).rotation.x = Math.PI / 2;
        const bl = add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.028, 16, 12), glowM(0xff2a2a, 3)), tx, h, tz); ticks.push((s) => { bl.visible = Math.sin(s * 5) > -0.2; }); }
        if (kit === 'radio') { // sound waves pulsing out from the tower top
          for (let k = 0; k < (PX ? 0 : 3); k++) { const w = add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.2, R * 0.008, 8, 64), new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.8, depthWrite: false })), tx, h, tz); w.castShadow = false;
            ticks.push((s) => { const ph = (s * 0.6 + k / 3) % 1; w.scale.setScalar(0.3 + ph * 2.6); w.material.opacity = (1 - ph) * 0.8; w.rotation.x = Math.PI / 2; }); }
        } else { if (!PX) { const dish = add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.14, 40, 20, 0, 6.283, 0, 0.9), M(0xf0f0f0, { side: THREE.DoubleSide, metalness: 0.3 })), -side, R * 0.22, R * 0.3); dish.rotation.x = -0.9; }
          // a blimp circling high above (well over the emblem)
          // the blimp: a real airship hull (round nose, long taper to the tail), four tail fins in team colors, a
          // gondola with windows slung under the front, a team stripe and a lit sign panel on each side
          const bp = new THREE.Group(), L = R * 1.0, prof = [];
          // (the outline runs tail to nose along +x, rising: listed the other way the hull was inside out -- lit dark where the sun hit it)
          for (let k = 0; k <= 24; k++) { const t = k / 24, x = -L / 2 + t * L, u = 1 - t; const rr = R * 0.14 * (u < 0.25 ? Math.sqrt(1 - Math.pow(1 - u / 0.25, 2)) : Math.pow(Math.max(0, 1 - Math.pow((u - 0.25) / 0.75, 2.2)), 0.6)); prof.push(new THREE.Vector2(Math.max(rr, 0.0001), x)); }
          const hull = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), M(0xf4f4f6, { roughness: 0.35 })); hull.rotation.z = -Math.PI / 2; bp.add(hull);
          for (let k = 0; k < 4; k++) { const fin = new THREE.Mesh(new THREE.BoxGeometry(R * 0.15, R * 0.1, R * 0.01), teamM); fin.geometry.translate(0, R * 0.075, 0); fin.position.set(-L * 0.42, 0, 0); fin.rotation.x = k * Math.PI / 2 + Math.PI / 4; bp.add(fin); }
          const stripe = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.152, R * 0.15, R * 0.06, 40, 1, true), teamM); stripe.rotation.z = Math.PI / 2; stripe.position.x = L * 0.22; bp.add(stripe);
          const gond = new THREE.Mesh(roundBox(THREE, 0.3).scale(R * 0.16, R * 0.05, R * 0.06), M(0x2a2d33, { roughness: 0.5 })); gond.position.set(L * 0.12, -R * 0.165, 0); bp.add(gond);
          for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(R * 0.022, R * 0.018), M(0xbfe3ff, { emissive: 0xbfe3ff, emissiveIntensity: night ? 1.2 : 0.2 })); w.position.set(L * 0.12 - R * 0.05 + k * R * 0.033, -R * 0.165, sd * R * 0.031); w.rotation.y = sd > 0 ? 0 : Math.PI; bp.add(w); }
          for (const sd of [-1, 1]) { const sign = new THREE.Mesh(new THREE.PlaneGeometry(R * 0.24, R * 0.06), M(0x15171c, { emissive: teamM.color, emissiveIntensity: night ? 0.9 : 0.15, side: THREE.DoubleSide })); sign.position.set(-L * 0.04, R * 0.01, sd * R * 0.142); sign.rotation.y = sd > 0 ? 0 : Math.PI; bp.add(sign); }
          bp.traverse((m) => { m.castShadow = true; }); g.add(bp); ticks.push((s) => { const a = s * 0.35; bp.position.set(Math.cos(a) * R * 1.1, R * 3.0, Math.sin(a) * R * 1.1); bp.rotation.y = -a - Math.PI / 2; }); }
        break; }
      case 'jets': { wall = 0xe8eeea; // an airfield: the control tower standing over the roof, its radar going round
        if (!PX) { const gT = M(0x0f5a3c, { roughness: 0.4 }), tw = new THREE.Group(); tw.position.set(side * 0.98, 0, 0); g.add(tw); const pc = (geo, m, y) => { const q = new THREE.Mesh(geo, m); q.position.y = R * y; q.castShadow = true; tw.add(q); return q; }; pc(new THREE.CylinderGeometry(R * 0.036, R * 0.05, R * 0.5, 24), white, 0.25); pc(new THREE.CylinderGeometry(R * 0.085, R * 0.068, R * 0.08, 12), M(0xbfe6d6, { roughness: 0.15, emissive: 0xbfe6d6, emissiveIntensity: night ? 0.6 : 0.05 }), 0.54); pc(new THREE.CylinderGeometry(R * 0.094, R * 0.094, R * 0.018, 24), gT, 0.588); const rd = pc(new THREE.BoxGeometry(R * 0.12, R * 0.03, R * 0.012), white, 0.63); ticks.push((s) => { rd.rotation.y = s * 0.6; }); }
        break; }
      case 'dome': { wall = 0xe6ecf4; const G0 = g.children.length, d = add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.02, 72, 28, 0, 6.283, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xd6ecff, metalness: 0.1, roughness: big ? 0.5 : 0.04, transparent: true, opacity: big ? 0.13 : 0.32, depthWrite: !big, side: THREE.DoubleSide })), 0, R * (big ? 0.43 : 0.25), 0); d.scale.set(big ? 0.84 : 1, 0.34, OV * (big ? 0.84 : 1)); d.castShadow = false; // (props grow 18%: top stays under the emblem)
        if (big) { // close up: slim brass ribs, hoops tying them together, a small lantern at the crown. (None come down in front of the video boards at the two ends)
          const rb = M(0xd9a548, { metalness: 0.75, roughness: 0.28 }), a = R * 1.02 * 0.84, b = R * 1.02 * 0.34, y0 = R * 0.43, P = (t, u) => new THREE.Vector3(Math.cos(t) * Math.cos(u) * a, y0 + Math.sin(u) * b, Math.sin(t) * Math.cos(u) * a * OV), line = (n, f, w, shut) => { const m = add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...Array(n)].map((_, i) => f(shut ? i / n : i / (n - 1))), !!shut), n * 3, w, 8, !!shut), rb), 0, 0, 0); return m; };
          for (let k = 0; k < 36; k++) { const t = (k + 0.5) / 36 * Math.PI * 2, end = Math.abs(Math.sin(t)) < 0.62, main = k % 3 === 1; line(30, (u) => P(t, (end ? 1.02 : 0) + u * ((main ? 1.47 : 1.24) - (end ? 1.02 : 0))), main ? 0.36 : 0.17); }
          for (const u of [0.42, 0.78]) for (const s of [0, Math.PI]) { const t0 = Math.PI / 4; line(40, (v) => P(s + t0 + v * (Math.PI - 2 * t0), u), 0.2); } line(48, (v) => P(v * Math.PI * 2, 1.02), 0.3, 1); line(48, (v) => P(v * Math.PI * 2, 1.24), 0.24, 1); line(40, (v) => P(v * Math.PI * 2, 1.46), 0.5, 1);
          const T0 = y0 + b, lt = M(0xffe3b0, { emissive: 0xffc878, emissiveIntensity: night ? 1.2 : 0.15 }); for (const [r0, r1, h, y, m] of [[7.2, 7.8, 1.2, -0.2, rb], [5.6, 5.6, 5, 2.8, lt], [6.6, 7, 0.8, 5.6, rb]]) add(new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 12), m), 0, T0 + y, 0); for (let k = 0; k < 12; k++) { const t = k / 12 * Math.PI * 2; add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 5.2, 8), rb), Math.cos(t) * 5.7, T0 + 2.9, Math.sin(t) * 5.7); } const cp = add(new THREE.Mesh(new THREE.SphereGeometry(6, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), rb), 0, T0 + 6, 0); cp.scale.y = 0.62; add(new THREE.Mesh(new THREE.ConeGeometry(0.7, 5, 16), rb), 0, T0 + 12, 0);
        } else { const ribs = new THREE.Group(); ribs.position.y = R * (big ? 0.43 : 0.25); ribs.scale.set(big ? 0.84 : 1, 0.34, OV * (big ? 0.84 : 1)); g.add(ribs); /* (close up, none come down in front of the video boards at the two ends) */ for (let k = 0; k < (big ? 6 : 8); k++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(R * 1.02, R * 0.009, 10, 80, Math.PI), gold); rib.rotation.y = big ? (40 + k * 20) / 180 * Math.PI : k / 8 * Math.PI; rib.castShadow = true; ribs.add(rib); } if (!big) ticks.push((s) => { ribs.rotation.y = s * 0.25; }); }
        if (big) g.children.slice(G0).forEach((o) => o.traverse((m) => m.isMesh && nearFade(m.material))); /* (the camera flies in and out through it) */
        if (!PX) sparkles(0xffffff, 60, 0.03); break; }
      case 'fireworks': fireworks(3); break;
      case 'goalposts': if (PX) break; for (const sd of [-1, 1]) { const gx = sd * R * 1.24, gm = glowM(0xf2d43a, 0.6); add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.014, R * 0.014, R * 0.38, 14), gm), gx, R * 0.19, 0);
          add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.012, R * 0.012, R * 0.4, 14), gm), gx, R * 0.38, 0).rotation.x = Math.PI / 2;
          for (const u of [-1, 1]) add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.01, R * 0.01, R * 0.55, 14), gm), gx, R * 0.65, u * R * 0.2); }
        { const fb = add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.035, 24, 16), M(0x7a3f1e, { roughness: 0.55 })), 0, 0, 0); fb.scale.set(1.6, 1, 1);
          ticks.push((s) => { const ph = (s * 0.32) % 1, sd = Math.floor(s * 0.32) % 2 ? 1 : -1; fb.position.set(sd * R * (0.3 + 1.0 * ph), R * (0.15 + 0.9 * Math.sin(ph * Math.PI)), 0); fb.rotation.set(0, 0, -sd * ph * 12); fb.visible = ph < 0.97; }); }
        fireworks(2, 0.55); break;
      case 'sax': { wall = 0x1e1e26; if (PX) break; // a giant golden saxophone standing beside the stadium, notes floating out of the bell
        // one continuous instrument: a curved neck, the body widening down to the bow, and the bell flaring up
        const sx = new THREE.Group(), brass = M(0xf2c14a, { metalness: 0.65, roughness: 0.28 }), P = (x, y) => new THREE.Vector3(R * x, R * y, 0);
        const tubeAlong = (pts, r) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, R * r, 20, false), brass);
        const neck = tubeAlong([P(-0.11, 0.8), P(-0.07, 0.84), P(-0.02, 0.82), P(0, 0.76), P(0, 0.7)], 0.02);
        const body = tubeAlong([P(0, 0.72), P(0, 0.55), P(0, 0.38), P(0, 0.24)], 0.038);
        const bow = tubeAlong([P(0, 0.26), P(0.005, 0.18), P(0.04, 0.135), P(0.1, 0.135), P(0.14, 0.18), P(0.15, 0.26)], 0.05);
        const lp = []; for (let k = 0; k <= 16; k++) { const u = k / 16; lp.push(new THREE.Vector2(R * (0.05 + 0.07 * Math.pow(u, 2.2)), R * 0.2 * u)); }
        const bell = new THREE.Mesh(new THREE.LatheGeometry(lp, 40), M(0xf2c14a, { metalness: 0.65, roughness: 0.28, side: THREE.DoubleSide })); bell.position.set(R * 0.15, R * 0.25, 0);
        const mouth = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.012, R * 0.016, R * 0.05, 14), M(0x16161a, { roughness: 0.4 })); mouth.position.set(R * -0.125, R * 0.79, 0); mouth.rotation.z = Math.PI / 2 - 0.5;
        sx.add(neck, body, bow, bell, mouth);
        for (let k = 0; k < 6; k++) { const key = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.014, R * 0.014, R * 0.008, 16), M(0xf4ecd8, { metalness: 0.3, roughness: 0.3 })); key.position.set(0, R * (0.32 + k * 0.065), R * 0.038); key.rotation.x = Math.PI / 2; sx.add(key); }
        sx.position.set(side, 0, R * 0.45); sx.rotation.y = -0.4; sx.traverse((m) => { m.castShadow = true; }); g.add(sx); // (forward of the bass drum, which stands behind it)
        for (let k = 0; k < 7; k++) { const n = new THREE.Group(); const head = new THREE.Mesh(new THREE.SphereGeometry(R * 0.04, 16, 12), glowM(0xffd24a, 1.2)); head.scale.set(1.3, 1, 1); const stem = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.007, R * 0.007, R * 0.16, 8), head.material); stem.position.set(R * 0.045, R * 0.08, 0); n.add(head, stem); g.add(n);
          ticks.push((s) => { const ph = (s * 0.22 + k / 7) % 1; n.position.set(side + R * 0.15 + ph * R * 0.2, R * (0.45 + ph * 1.4), R * 0.45 + Math.sin(ph * 6 + k) * R * 0.2); n.scale.setScalar(Math.sin(ph * Math.PI) * 1.3); }); }
        break; }
      case 'mech': wall = 0x6a7078; if (PX) break; corners(R * 1.16, (x, z, i) => { const b = add(new THREE.Mesh(roundBox(THREE, 0.12), M(big ? 0x8b95a2 : 0x5a6068, { metalness: big ? 0.6 : 0.85, roughness: big ? 0.36 : 0.3 })), x, R * 0.36, z); b.scale.set(R * 0.15, R * 0.72, R * 0.15);
          const eye = add(new THREE.Mesh(roundBox(THREE, 0.3), glowM(0xff2020, 3)), x * 1.03, R * 0.62, z * 1.03); eye.scale.set(R * 0.11, R * 0.026, R * 0.11); ticks.push((s) => { eye.material.emissiveIntensity = (night ? 3 : 1.2) * (0.6 + 0.4 * Math.sin(s * 4 + i)); }); });
        { const cube = add(new THREE.Mesh(roundBox(THREE, 0.18), glowM(0x6ad0ff, 2)), side, R * 0.4, 0); cube.scale.setScalar(R * 0.14); ticks.push((s) => { cube.rotation.set(s * 0.8, s * 1.1, 0); cube.position.y = R * (0.4 + Math.sin(s * 1.6) * 0.04); }); }
        break;
      case 'scifi': { wall = 0xf4f6f8; if (PX) break; /* (its station is in desk-props.js) */ const hr = add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.96, R * 0.045, 24, 140), M(0xf4f6f8, { metalness: 0.3, roughness: 0.12 })), 0, R * (big ? 1.1 : 0.85), 0); hr.rotation.x = Math.PI / 2; hr.scale.y = OV;
        for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, L = new THREE.Mesh(new THREE.SphereGeometry(R * 0.02, 12, 8), glowM(0x4ab0ff, 3)); L.position.set(Math.cos(a) * R * 0.96, Math.sin(a) * R * 0.96 * OV, -R * 0.045); hr.add(L); }
        ticks.push((s) => { hr.rotation.z = s * 0.5; hr.position.y = R * (big ? 1.1 : 0.85) + Math.sin(s * 1.5) * R * 0.04; }); sparkles(0x8fd0ff, 50, 0.03); break; }
      case 'spooky': wall = 0x3a3446; if (!PX) ring(5, R * 1.24, (x, z, a, i) => { const t = new THREE.Group(), bark = M(0x2e2620, { roughness: 1 }); const tr = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.013, R * 0.024, R * 0.42, 10), bark); tr.position.y = R * 0.21; t.add(tr);
          for (let k = 0; k < 4; k++) { const br = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.004, R * 0.01, R * 0.2, 8), bark); br.position.set(0, R * (0.26 + k * 0.04), 0); br.rotation.set(0, k * 1.7, 0.9); br.translateY(R * 0.09); t.add(br); }
          t.position.set(x, 0, z); t.traverse((m) => { m.castShadow = true; }); g.add(t);
          const jack = add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.04, 20, 14), glowM(0xff8a1a, 2.5)), x * 0.92, R * 0.035, z * 0.92); jack.scale.y = 0.8; });
        { const fog = new THREE.Mesh(new THREE.RingGeometry(R * 0.9, R * 1.48, 72), new THREE.MeshBasicMaterial({ color: 0x8a5ad0, transparent: true, opacity: night ? 0.35 : 0.2, depthWrite: false, side: THREE.DoubleSide })); if (big) { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d'); for (let k = 0; k < 190; k++) { const a = rnd() * 6.283, q = 175 + rnd() * 55, px = 256 + Math.cos(a) * q, py = 256 + Math.sin(a) * q, rr = 14 + rnd() * 26, gr = x.createRadialGradient(px, py, 0, px, py, rr); gr.addColorStop(0, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(px - rr, py - rr, rr * 2, rr * 2); } fog.material.map = new THREE.CanvasTexture(cv); fog.material.opacity *= 1.5; } fog.rotation.x = -Math.PI / 2; fog.position.y = R * (big ? 0.035 : 0.05); fog.scale.y = OV; g.add(fog); ticks.push((s) => { fog.rotation.z = s * (big ? 0.05 : 0.2); }); }
        if (!PX) for (let k = 0; k < 4; k++) { const gh = new THREE.Mesh(new THREE.CapsuleGeometry(R * 0.06, R * 0.1, 8, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xc8d8ff, emissiveIntensity: night ? 0.8 : 0.2, transparent: true, opacity: 0.7, roughness: 0.6 })); g.add(gh);
          ticks.push((s) => { const a = k / 4 * 6.283 + s * 0.5; gh.position.set(Math.cos(a) * R * 1.15, R * (0.45 + 0.1 * Math.sin(s * 2.2 + k)), Math.sin(a) * R * 1.15 * OV); gh.rotation.z = Math.sin(s * 3 + k) * 0.25; }); }
        break;
      case 'heist': wall = 0x2b2b30; searchlight(R * 1.12, R * 0.55 * OV, 0.5); searchlight(-R * 1.12, R * 0.55 * OV, 3.1); if (PX) break;
        { // the prize: a giant football on a pedestal, behind red security lasers
          add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.08, R * 0.1, R * 0.16, 28), M(0xe8e8ec)), side, R * 0.08, 0);
          const ball = add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.1, 32, 20), M(0x7a3f1e, { roughness: 0.55 })), side, R * 0.25, 0); ball.scale.set(1.6, 1, 1); ticks.push((s) => { ball.rotation.y = s * 0.7; });
          for (let k = 0; k < 5; k++) { const lz = add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.003, R * 0.003, R * 0.5, 6), new THREE.MeshBasicMaterial({ color: 0xff2030 })), side, R * (0.12 + k * 0.06), 0); lz.castShadow = false; lz.rotation.x = Math.PI / 2; lz.rotation.z = (k - 2) * 0.35; ticks.push((s) => { lz.rotation.z = (k - 2) * 0.35 + Math.sin(s * 1.3 + k) * 0.15; }); }
          for (let k = 0; k < 22; k++) { const c = add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.03, R * 0.03, R * 0.008, 22), gold), -side + (rnd() - 0.5) * R * 0.14, R * 0.006 + (k % 7) * R * 0.009, (rnd() - 0.5) * R * 0.14); c.rotation.set((rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4); } }
        break;
      case 'barn': { wall = 0xa8322a; if (PX) break; const barn = new THREE.Group(), red = M(0xa8322a, { roughness: 0.8 }); const body = new THREE.Mesh(roundBox(THREE, 0.06), red); body.scale.set(R * 0.3, R * 0.2, R * 0.22); body.position.y = R * 0.1;
        const roof = new THREE.Mesh(gableRoof(THREE), M(0x4a3a30)); roof.scale.set(R * 0.247, R * 0.12, R * 0.181); roof.position.y = R * 0.26; const trim = new THREE.Mesh(roundBox(THREE, 0.2).scale(R * 0.005, R * 0.12, R * 0.12), white); trim.position.set(-R * 0.152, R * 0.08, 0); barn.add(body, roof, trim);
        barn.position.set(side, 0, -R * 0.15); barn.traverse((m) => { m.castShadow = true; }); g.add(barn);
        for (let k = 0; k < 5; k++) { const hay = add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.045, R * 0.045, R * 0.07, 24), M(0xd8b45a, { roughness: 1 })), -R * 1.24 + (k % 3) * R * 0.05, R * 0.045, (k - 2) * R * 0.1); hay.rotation.z = Math.PI / 2; }
        { const wm = new THREE.Group(); const twr = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.012, R * 0.03, R * 0.5, 12), M(0xe8e4dc)); twr.position.y = R * 0.25; wm.add(twr);
          const hub = new THREE.Group(); hub.position.set(0, R * 0.5, R * 0.03); wm.add(hub); for (let k = 0; k < 4; k++) { const bl = new THREE.Mesh(roundBox(THREE, 0.2).scale(R * 0.03, R * 0.2, R * 0.006), M(0xf4f0e6)); bl.position.y = R * 0.1; const arm = new THREE.Group(); arm.rotation.z = k * Math.PI / 2; arm.add(bl); hub.add(arm); }
          wm.position.set(side + R * 0.05, 0, -R * 0.42); wm.traverse((m) => { m.castShadow = true; }); g.add(wm); ticks.push((s) => { hub.rotation.z = -s * 2.2; });
          const vane = add(new THREE.Mesh(new THREE.ConeGeometry(R * 0.012, R * 0.07, 8), M(0x2a2a2a, { metalness: 0.6 })), side, R * 0.36, -R * 0.15); vane.rotation.z = Math.PI / 2; ticks.push((s) => { vane.rotation.y = Math.sin(s * 0.7) * 1.2; }); }
        // two donkeys (the Jackasses), grazing and flicking their ears
        for (const [dx, dz, ry] of [[side - R * 0.05, R * 0.3, 0.5], [side + R * 0.1, R * 0.36, -2.2]]) { const dk = new THREE.Group(), grey = M(0x8a8580, { roughness: 0.9 });
          const bdy = new THREE.Mesh(new THREE.CapsuleGeometry(R * 0.04, R * 0.09, 6, 16), grey); bdy.rotation.z = Math.PI / 2; bdy.position.y = R * 0.1; dk.add(bdy);
          for (const [lx, lz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.009, R * 0.008, R * 0.07, 8), grey); lg.position.set(lx * R * 0.05, R * 0.035, lz * R * 0.022); dk.add(lg); }
          const hd = new THREE.Mesh(new THREE.CapsuleGeometry(R * 0.022, R * 0.04, 6, 12), grey); hd.position.set(R * 0.1, R * 0.12, 0); hd.rotation.z = -0.9; dk.add(hd);
          const ears = []; for (const ez of [-1, 1]) { const ear = new THREE.Mesh(new THREE.CapsuleGeometry(R * 0.007, R * 0.045, 4, 8), grey); ear.position.set(R * 0.1, R * 0.17, ez * R * 0.012); ear.rotation.x = ez * 0.3; dk.add(ear); ears.push(ear); }
          dk.position.set(dx, 0, dz); dk.rotation.y = ry; dk.traverse((m) => { m.castShadow = true; }); g.add(dk); ticks.push((s) => { ears.forEach((e, k) => { e.rotation.z = Math.sin(s * 4 + k + dx * 30) * 0.3; }); hd.rotation.z = -0.9 - 0.25 * (0.5 + 0.5 * Math.sin(s * 0.9 + dz * 20)); }); }
        break; }
      case 'valkyrie': wall = 0xd9dbe2; break; case 'hoplite': wall = 0xe0d6c1; break; case 'goat': wall = 0xa8a49a; break; case 'leather': wall = 0x91492a; break; case 'enforcer': wall = 0x34373f; break;
      default: ring(12, R * 1.07, (x, z, a, i) => { const b = add(new THREE.Mesh(new THREE.PlaneGeometry(R * 0.06, R * 0.15), M(i % 2 ? col : 0xffffff, { side: THREE.DoubleSide })), x, R * 0.25, z); b.lookAt(x * 3, R * 0.25, z * 3); });
    }
    // ---- more of the Big Ten treatment: every venue gets a crowd of props, and they all move.
    // Free slots out past the theme's ring (each its own pop-in): front (+z), and four diagonals.
    const SL = { fr: [0, 1.42], fl: [-0.95, 1.05], bl: [-0.95, -1.05], br: [0.95, -1.05], frr: [0.95, 1.05] };
    const at = (k, y = 0) => { const q = new THREE.Group(), s2 = SL[k]; q.position.set(s2[0] * R, y, s2[1] * R * OV); q.scale.setScalar(k === 'fr' ? 1.35 : big ? 1.3 : 1.6); if (big) q.position.multiplyScalar(0.97); g.add(q); return q; }; // props read at stadium scale (like the reference's)
    const cyl = (rt, rb, h, m, seg = 16) => new THREE.Mesh(new THREE.CylinderGeometry(R * rt, R * rb, R * h, seg), m);
    const sph = (r, m, w = 20) => new THREE.Mesh(new THREE.SphereGeometry(R * r, w, Math.max(8, w * 0.7 | 0)), m);
    const cap = (r, l, m) => new THREE.Mesh(new THREE.CapsuleGeometry(R * r, R * l, 6, 14), m);
    const bx = (x, y, z, m, rr = 0.2) => new THREE.Mesh(roundBox(THREE, rr).scale(R * x, R * y, R * z), m);
    const put = (m, x, y, z, parent) => { m.position.set(R * x, R * y, R * z); m.castShadow = true; parent.add(m); return m; };
    const fig = (c, parent, x, z, hat) => { const f = new THREE.Group(); put(cap(0.018, 0.045, M(c)), 0, 0.045, 0, f); put(sph(0.016, M(0xf0c8a0), 14), 0, 0.1, 0, f); if (hat) put(cyl(0.014, 0.016, 0.03, M(hat), 12), 0, 0.125, 0, f); f.position.set(R * x, 0, R * z); parent.add(f); return f; };
    // a balloon release in team colors: rising from behind, swaying, drifting off and starting again
    // (off: a release from every stadium read as odd clutter in the flyovers)
    if (false) { const q = at('bl'), bm = [M(col, { roughness: 0.25 }), M(0xffffff, { roughness: 0.25 })];
      for (let k = 0; k < 14; k++) { const b = sph(0.04, bm[k % 2], 18); b.scale.y = 1.18; b.castShadow = false; q.add(b); const ph = rnd(), dx = (rnd() - 0.5) * 0.3, dz = (rnd() - 0.5) * 0.3;
        ticks.push((s) => { const u = (s * 0.16 + ph) % 1; b.position.set(R * (dx + Math.sin(s * 1.3 + k) * 0.05 - u * 0.25), R * (0.08 + u * 2.4), R * (dz + Math.cos(s + k) * 0.04)); b.scale.setScalar(u < 0.06 ? u / 0.06 : u > 0.85 ? (1 - u) / 0.15 : 1); b.scale.y *= 1.18; }); } }
    // a marching band in team colors out front: two ranks stepping across and back, a drum major's baton spinning
    if (!big) { const q = at('fr'), band = new THREE.Group(); q.add(band); const legs = [];
      for (let i = 0; i < 8; i++) { const f = fig(col, band, (i % 4 - 1.5) * 0.085, (i < 4 ? -0.045 : 0.045), 0x1a1a1e); put(cap(0.0185, 0.012, M(0xffffff)), 0, 0.075, 0, f); f.scale.setScalar(1.3); legs.push(f); if (i === 5) put(cyl(0.022, 0.022, 0.03, M(0xe8e8e8), 16), 0, 0.06, 0.03, f).rotation.x = Math.PI / 2; if (i === 2) put(new THREE.Mesh(new THREE.TorusGeometry(R * 0.02, R * 0.006, 8, 20), gold), 0.02, 0.08, 0, f); }
      const dm = fig(0xf2f2f2, band, 0.2, 0, col), baton = put(cyl(0.003, 0.003, 0.08, white, 6), 0.02, 0.13, 0, dm);
      // (no snap at the turnaround: each marcher turns in place as the band slows, and the drum major walks
      // back between the two ranks to lead the other way)
      ticks.push((s) => { const t2 = Math.sin(s * 0.5), dir = Math.tanh(Math.cos(s * 0.5) * 4), yaw = (1 - dir) / 2 * Math.PI; band.position.x = R * t2 * 0.18;
        legs.forEach((f, i) => { f.position.y = Math.abs(Math.sin(s * 6 + i * 0.5)) * R * 0.012; f.rotation.y = yaw; }); dm.rotation.y = yaw; dm.position.x = R * 0.2 * dir; baton.rotation.z = s * 9; }); }
    const extras = {
      fortress: () => { // the Gunners' pirate mast with a parrot circling it, and a pyramid of shot
        const q = at('br'), mast = put(cyl(0.008, 0.012, 0.75, wood), 0, 0.375, 0, q), flag = put(bx(0.16, 0.1, 0.006, M(0x141414)), 0.085, 0.66, 0, q), skull = put(sph(0.02, white, 14), 0.085, 0.67, 0.006, q);
        const parrot = new THREE.Group(); put(cap(0.012, 0.03, M(0x2ab04a)), 0, 0, 0, parrot).rotation.z = Math.PI / 2; put(sph(0.011, M(0xd8302a), 12), 0.028, 0.008, 0, parrot); const wing = put(bx(0.03, 0.004, 0.05, M(0x2a7ad8)), 0, 0.01, 0, parrot); q.add(parrot);
        ticks.push((s) => { flag.rotation.y = Math.sin(s * 3) * 0.25; skull.rotation.y = flag.rotation.y; const a = s * 1.4; parrot.position.set(Math.cos(a) * R * 0.16, R * (0.6 + 0.05 * Math.sin(s * 3)), Math.sin(a) * R * 0.16); parrot.rotation.y = -a - Math.PI / 2; wing.rotation.x = Math.sin(s * 18) * 0.7; });
        const q2 = at('fl'), shot = M(0x26262a, { metalness: 0.7, roughness: 0.35 }); for (let l = 0; l < 3; l++) for (let i = 0; i <= 2 - l; i++) for (let j = 0; j <= 2 - l; j++) put(sph(0.025, shot, 14), (i - (2 - l) / 2) * 0.05, 0.025 + l * 0.04, (j - (2 - l) / 2) * 0.05, q2); },
      castle: () => { // a dragon circling the towers, a catapult lobbing, a treasure chest that won't stay shut
        const dr = new THREE.Group(), dm2 = M(0x2e8a3a, { roughness: 0.45 }); put(cap(0.04, 0.16, dm2), 0, 0, 0, dr).rotation.z = Math.PI / 2; const hd = put(sph(0.04, dm2), 0.15, 0.03, 0, dr); hd.scale.set(1.4, 0.9, 0.9); put(new THREE.Mesh(new THREE.ConeGeometry(R * 0.02, R * 0.12, 10), dm2), -0.17, 0, 0, dr).rotation.z = Math.PI / 2;
        const wings = [-1, 1].map((sd) => { const w = new THREE.Group(); put(bx(0.12, 0.006, 0.18, M(0x8a2a2a, { side: THREE.DoubleSide })), 0, 0, sd * 0.09, w); dr.add(w); return w; });
        const fire = put(new THREE.Mesh(new THREE.ConeGeometry(R * 0.035, R * 0.14, 14), glowM(0xff7a1a, 3)), 0.25, 0.02, 0, dr); fire.rotation.z = -Math.PI / 2; fire.castShadow = false; g.add(dr); dr.scale.setScalar(1.5);
        ticks.push((s) => { const a = s * 0.55; dr.position.set(Math.cos(a) * R * 1.45, R * (1.3 + 0.12 * Math.sin(s * 1.7)), Math.sin(a) * R * 1.45 * OV); dr.rotation.y = -a - Math.PI / 2; wings.forEach((w, i) => { w.rotation.x = (i ? 1 : -1) * Math.sin(s * 6) * 0.6; }); fire.visible = Math.sin(s * 1.1) > 0.6; fire.scale.y = 0.8 + 0.4 * Math.sin(s * 25); });
        const q = at('bl'); put(bx(0.16, 0.03, 0.09, wood), 0, 0.03, 0, q); const arm = new THREE.Group(); arm.position.set(0, R * 0.07, 0); q.add(arm); put(bx(0.2, 0.012, 0.012, wood), 0.08, 0, 0, arm); const rock = put(sph(0.025, stone, 14), 0.18, 0.02, 0, arm);
        const shotB = put(sph(0.025, stone, 14), 0, 0, 0, g); ticks.push((s) => { const ph = (s * 0.4) % 1; arm.rotation.z = ph < 0.15 ? -0.6 + ph / 0.15 * 1.8 : 1.2 - Math.min(1, (ph - 0.15) / 0.8) * 1.8; rock.visible = ph > 0.5; shotB.visible = ph < 0.6 && ph > 0.15; const e = (ph - 0.15) / 0.45; shotB.position.set(SL.bl[0] * R + e * R * 0.8, R * (0.2 + Math.sin(e * Math.PI) * 0.9), SL.bl[1] * R * OV - e * R * 0.3); });
        const q2 = at('fl'), chest = put(bx(0.1, 0.06, 0.07, wood), 0, 0.03, 0, q2), lid = new THREE.Group(); lid.position.set(0, R * 0.06, -R * 0.035); q2.add(lid); put(bx(0.1, 0.02, 0.07, M(0x6a4428)), 0, 0.01, 0.035, lid); const glow = put(sph(0.035, glowM(0xffd24a, 3)), 0, 0.06, 0, q2); glow.castShadow = false;
        ticks.push((s) => { const o = Math.max(0, Math.sin(s * 1.3)); lid.rotation.x = -o * 1.1; glow.scale.setScalar(0.3 + o); }); },
      crusade: () => { // a shield wall of knights, lances bobbing; a jousting dummy that spins when hit
        const q = at('fl'); for (let i = 0; i < 5; i++) { const k = fig(0xc8ccd4, q, (i - 2) * 0.06, 0, 0xc8ccd4); const lance = put(cyl(0.004, 0.006, 0.28, M(col), 8), 0.02, 0.15, 0, k); lance.rotation.z = -0.3; put(new THREE.Mesh(new THREE.CircleGeometry(R * 0.025, 20), M(col, { side: THREE.DoubleSide })), 0, 0.06, 0.02, k); ticks.push((s) => { lance.rotation.z = -0.3 + Math.sin(s * 2 + i) * 0.15; k.position.y = Math.abs(Math.sin(s * 4 + i)) * R * 0.008; }); }
        const q2 = at('bl'); put(cyl(0.008, 0.01, 0.2, wood), 0, 0.1, 0, q2); const dummy = new THREE.Group(); dummy.position.y = R * 0.17; q2.add(dummy); put(bx(0.16, 0.014, 0.014, wood), 0, 0, 0, dummy); put(new THREE.Mesh(new THREE.CircleGeometry(R * 0.035, 20), M(col, { side: THREE.DoubleSide })), 0.08, 0, 0.01, dummy); ticks.push((s) => { dummy.rotation.y = s * 2.5 + Math.sin(s * 5) * 0.4; });
        const q3 = at('br'); put(cyl(0.01, 0.012, 0.4, wood), 0, 0.2, 0, q3); const bnr = put(bx(0.008, 0.2, 0.1, M(col)), 0, 0.28, 0.055, q3); ticks.push((s) => { bnr.rotation.y = Math.sin(s * 2.2) * 0.3; }); },
      viking: () => { // a longship rowing in place on its own little fjord, a glowing runestone, a horned-helmet monument
        const q = at('fl'), pond = put(new THREE.Mesh(new THREE.CircleGeometry(R * 0.2, 40), M(0x2f78a8, { roughness: 0.1 })), 0, 0.004, 0, q); pond.rotation.x = -Math.PI / 2; pond.scale.set(big ? 0.88 : 1.3, 0.7, 1);
        const ship = new THREE.Group(); q.add(ship); const hull = put(new THREE.Mesh(hullGeo(THREE, R * 0.26, R * 0.05, R * 0.07), M(0x6a4428)), 0, 0.02, 0, ship); put(cyl(0.004, 0.005, 0.2, wood), 0, 0.12, 0, ship); put(bx(0.004, 0.11, 0.12, M(0xd8302a)), 0, 0.14, 0, ship);
        const neck = put(cap(0.01, 0.06, M(0x6a4428)), 0.13, 0.07, 0, ship); neck.rotation.z = -0.3; const oars = []; for (let i = 0; i < 6; i++) { const o = put(cyl(0.003, 0.003, 0.12, wood, 6), (i % 3 - 1) * 0.05, 0.04, (i < 3 ? 1 : -1) * 0.06, ship); oars.push(o); }
        ticks.push((s) => { ship.rotation.z = Math.sin(s * 1.5) * 0.06; ship.position.y = Math.sin(s * 2) * R * 0.006; oars.forEach((o, i) => { const sd = i < 3 ? 1 : -1; o.rotation.set(sd * (1.1 + Math.sin(s * 3) * 0.25), 0, Math.cos(s * 3) * 0.5); }); });
        const q2 = at('br'), rs = put(bx(0.07, 0.2, 0.04, stone, 0.3), 0, 0.1, 0, q2), runes = put(bx(0.045, 0.14, 0.005, glowM(0x4ad0ff, 2)), 0, 0.11, 0.021, q2); runes.castShadow = false; ticks.push((s) => { runes.material.emissiveIntensity = (night ? 2.5 : 1) * (0.4 + 0.6 * Math.abs(Math.sin(s * 1.2))); });
        const q3 = at('bl'), helm = put(sph(0.08, M(0x9aa0a8, { metalness: 0.85, roughness: 0.3 }), 28), 0, 0.02, 0, q3); helm.scale.y = 0.8; for (const sd of [-1, 1]) { const h = put(new THREE.Mesh(new THREE.ConeGeometry(R * 0.022, R * 0.12, 14), M(0xf0e6d0)), sd * 0.09, 0.1, 0, q3); h.rotation.z = -sd * 0.6; } ticks.push((s) => { q3.rotation.y = Math.sin(s * 0.6) * 0.5; }); },
      crab: () => { // crabs scuttling sideways, a beach umbrella, and a little lighthouse with its beam turning
        for (const [k, n] of [['fl', 3], ['br', 2]]) { const q = at(k); for (let i = 0; i < n; i++) { const c = new THREE.Group(), red = M(0xd8432a); put(sph(0.03, red, 16), 0, 0.02, 0, c).scale.set(1.3, 0.6, 1); for (const sd of [-1, 1]) put(sph(0.014, red, 10), sd * 0.04, 0.03, 0.02, c); q.add(c); ticks.push((s) => { c.position.set(R * Math.sin(s * 1.2 + i * 2) * 0.12, Math.abs(Math.sin(s * 10 + i)) * R * 0.006, R * (i - (n - 1) / 2) * 0.07); c.rotation.y = 0.2 * Math.sin(s * 5 + i); }); } }
        const q2 = at('frr'), pole = put(cyl(0.004, 0.004, 0.2, white, 8), 0, 0.1, 0, q2); pole.rotation.z = 0.15; const um = put(new THREE.Mesh(new THREE.ConeGeometry(R * 0.11, R * 0.05, 16, 1, true), M(col, { side: THREE.DoubleSide })), -0.015, 0.21, 0, q2); ticks.push((s) => { um.rotation.y = s * 0.3; });
        const q3 = at('bl'); put(cyl(0.03, 0.045, 0.32, white, 20), 0, 0.16, 0, q3); put(cyl(0.032, 0.032, 0.05, M(0xd8302a), 20), 0, 0.12, 0, q3); put(cyl(0.032, 0.032, 0.05, M(0xd8302a), 20), 0, 0.24, 0, q3); const lamp = put(sph(0.028, glowM(0xfff0b0, 3)), 0, 0.35, 0, q3);
        const bm = softBeam(THREE, 0xfff2c8, 0, 1.2); bm.opacity = night ? 0.45 : 0.12; const beam = new THREE.Mesh(new THREE.ConeGeometry(R * 0.06, R * 0.7, 18, 1, true), bm); beam.geometry.translate(0, R * 0.35, 0); beam.rotation.z = -Math.PI / 2; const piv = new THREE.Group(); piv.position.y = R * 0.35; piv.add(beam); q3.add(piv); ticks.push((s) => { piv.rotation.y = s * 1.2; }); },
      fountains: () => { // dolphins leaping in arcs, a giant rubber duck bobbing, a water tower
        for (const [k, ph] of [['fl', 0], ['br', 0.5]]) { const q = at(k), dl = new THREE.Group(), dmm = M(0x6a8aa8, { roughness: 0.3 }); put(cap(0.022, 0.1, dmm), 0, 0, 0, dl).rotation.z = Math.PI / 2; put(new THREE.Mesh(new THREE.ConeGeometry(R * 0.02, R * 0.04, 8), dmm), 0, 0.03, 0, dl); q.add(dl);
          const splash = put(new THREE.Mesh(new THREE.RingGeometry(R * 0.02, R * 0.06, 24), new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, side: THREE.DoubleSide })), 0, 0.006, 0, q); splash.rotation.x = -Math.PI / 2; splash.castShadow = false;
          ticks.push((s) => { const u = (s * 0.45 + ph) % 1, x = (u - 0.5) * 0.3; dl.position.set(R * x, R * Math.sin(u * Math.PI) * 0.28, 0); dl.rotation.z = -Math.cos(u * Math.PI) * 1.1; dl.visible = u > 0.03 && u < 0.97; splash.scale.setScalar(1 + ((u + 0.1) % 1) * 2); splash.material.opacity = (1 - ((u + 0.1) % 1)) * 0.8; }); }
        const q2 = at('bl'), duck = new THREE.Group(), yel = M(0xffd21a, { roughness: 0.3 }); put(sph(0.07, yel, 24), 0, 0.06, 0, duck).scale.set(1.3, 0.85, 1); put(sph(0.045, yel, 20), 0.06, 0.14, 0, duck); put(bx(0.04, 0.012, 0.03, M(0xff7a1a)), 0.11, 0.135, 0, duck); q2.add(duck); ticks.push((s) => { duck.rotation.z = Math.sin(s * 1.8) * 0.12; duck.rotation.y = Math.sin(s * 0.5) * 0.6; });
        const q3 = at('frr'); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(cyl(0.005, 0.005, 0.25, M(0x8a8a90), 8), x * 0.04, 0.125, z * 0.04, q3); put(cyl(0.065, 0.065, 0.09, M(0x9fd8f0, { metalness: 0.4, roughness: 0.3 }), 24), 0, 0.29, 0, q3); put(new THREE.Mesh(new THREE.ConeGeometry(R * 0.07, R * 0.05, 24), M(0x9fd8f0)), 0, 0.36, 0, q3); },
      storm: () => { // palms bent double in the wind, a cow tumbling round the vortex, a windsock straining
        for (const k of ['fl', 'br']) { const q = at(k); for (let i = 0; i < 2; i++) { const p = new THREE.Group(); p.position.x = R * (i - 0.5) * 0.1; q.add(p); put(cyl(0.008, 0.012, 0.3, M(0x8a6a44), 10), 0, 0.15, 0, p); const top2 = new THREE.Group(); top2.position.y = R * 0.3; p.add(top2); for (let f = 0; f < 5; f++) { const fr = put(bx(0.12, 0.005, 0.03, M(0x2f8a3a)), 0.05, 0, 0, top2); fr.parent.remove(fr); const fg = new THREE.Group(); fg.rotation.y = f * 1.25; fg.add(fr); top2.add(fg); }
          ticks.push((s) => { p.rotation.z = -0.25 - Math.sin(s * 2.4 + i) * 0.12; top2.rotation.z = -0.3 - Math.sin(s * 3 + i) * 0.2; }); } }
        const cow = new THREE.Group(), wht = M(0xf4f4f0); put(cap(0.03, 0.06, wht), 0, 0, 0, cow).rotation.z = Math.PI / 2; put(sph(0.022, M(0x1a1a1a), 12), 0.01, 0.025, 0.012, cow); put(sph(0.02, wht, 14), 0.07, 0.015, 0, cow); for (const [lx, lz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) put(cyl(0.006, 0.006, 0.04, wht, 6), lx * 0.03, -0.035, lz * 0.015, cow); g.add(cow); cow.scale.setScalar(1.6);
        ticks.push((s) => { const a = -s * 1.6 + 1; cow.position.set(Math.cos(a) * R * 1.3, R * (1.9 + 0.2 * Math.sin(s * 1.3)), Math.sin(a) * R * 1.3 * OV); cow.rotation.set(s * 2.1, s * 1.3, s * 1.7); });
        const q3 = at('bl'); put(cyl(0.005, 0.006, 0.3, white, 8), 0, 0.15, 0, q3); const sock = put(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.02, R * 0.03, R * 0.12, 16, 1, true), M(0xff6a1a, { side: THREE.DoubleSide })), 0.06, 0.29, 0, q3); sock.rotation.z = Math.PI / 2; ticks.push((s) => { sock.rotation.y = Math.sin(s * 4) * 0.2; sock.rotation.x = Math.sin(s * 7) * 0.08; }); },
      trophy: () => { // Lady and the Tramp's spaghetti, a champagne bottle that keeps popping, a 1-2-3 podium
        const q = at('fl'); put(cyl(0.12, 0.08, 0.025, white, 32), 0, 0.013, 0, q); const sp = put(sph(0.08, M(0xf2d08a, { roughness: 0.8 }), 24), 0, 0.03, 0, q); sp.scale.y = 0.35; const mb = put(sph(0.025, M(0x7a3a24), 14), 0.02, 0.06, 0, q); const strand = put(cyl(0.003, 0.003, 0.18, M(0xf2d08a), 6), 0, 0.12, 0, q); ticks.push((s) => { strand.scale.y = 0.6 + 0.4 * Math.sin(s * 1.5); strand.position.y = R * (0.06 + 0.06 * strand.scale.y); mb.position.y = R * (0.06 + 0.01 * Math.sin(s * 3)); });
        const q2 = at('br'), bot = new THREE.Group(); q2.add(bot); put(cyl(0.03, 0.03, 0.16, M(0x1e4a2a, { roughness: 0.2, metalness: 0.3 }), 20), 0, 0.08, 0, bot); put(cyl(0.012, 0.03, 0.06, M(0x1e4a2a), 20), 0, 0.19, 0, bot); put(cyl(0.013, 0.013, 0.03, gold, 14), 0, 0.23, 0, bot); bot.rotation.z = 0.3;
        const cork = put(cyl(0.01, 0.012, 0.025, M(0xc8a070), 10), 0, 0, 0, q2), N = 40, cpos = new Float32Array(N * 3), cdir = []; for (let i = 0; i < N; i++) cdir.push([(rnd() - 0.5) * 0.6, 0.6 + rnd() * 0.8, (rnd() - 0.5) * 0.6]);
        const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cpos, 3)); const conf = new THREE.Points(cg, new THREE.PointsMaterial({ color: 0xffd84a, size: R * 0.03, transparent: true, depthWrite: false })); q2.add(conf);
        ticks.push((s) => { const u = (s * 0.35) % 1; cork.position.set(-R * (0.07 + u * 0.4), R * (0.25 + Math.sin(u * Math.PI) * 0.6 - u * 0.2), 0); cork.rotation.z = u * 20; for (let i = 0; i < N; i++) { cpos[i * 3] = -R * (0.07 + cdir[i][0] * u * 0.5 + u * 0.1); cpos[i * 3 + 1] = R * (0.25 + cdir[i][1] * u * 0.5 - u * u * 0.4); cpos[i * 3 + 2] = R * cdir[i][2] * u * 0.5; } cg.attributes.position.needsUpdate = true; conf.material.opacity = 1 - u; });
        const q3 = at('bl'); for (const [x, h, c] of [[0, 0.1, gold], [-0.08, 0.07, M(0xc0c6d0, { metalness: 0.8, roughness: 0.25 })], [0.08, 0.05, M(0xb87333, { metalness: 0.8, roughness: 0.3 })]]) { put(bx(0.075, h, 0.07, white), x, h / 2, 0, q3); const st = put(sph(0.022, c, 16), x, h + 0.025, 0, q3); ticks.push((s) => { st.position.y = R * (h + 0.025 + 0.008 * Math.sin(s * 3 + x * 40)); }); } },
      dog: () => { // a pup chasing its own tail, the hydrant letting loose, a bronze statue of Oscar himself
        const pup = (m) => { const d = new THREE.Group(); put(cap(0.03, 0.07, m), 0, 0.06, 0, d).rotation.z = Math.PI / 2; const hd = put(sph(0.032, m, 18), 0.07, 0.1, 0, d); put(bx(0.03, 0.02, 0.025, m), 0.1, 0.09, 0, d); for (const ez of [-1, 1]) put(cap(0.008, 0.03, m), 0.06, 0.12, ez * 0.025, d).rotation.x = ez * 0.5; for (const [lx, lz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) put(cyl(0.008, 0.007, 0.05, m, 8), lx * 0.04, 0.025, lz * 0.018, d); const tail = put(cap(0.006, 0.04, m), -0.07, 0.09, 0, d); tail.rotation.z = 0.8; return { d, tail }; };
        const q = at('fl'), p1 = pup(M(0xb07a3a)); p1.d.position.x = R * 0.06; const spin = new THREE.Group(); spin.add(p1.d); q.add(spin); ticks.push((s) => { spin.rotation.y = s * 3; p1.tail.rotation.x = Math.sin(s * 20) * 0.6; p1.d.position.y = Math.abs(Math.sin(s * 9)) * R * 0.01; });
        const q2 = at('br'), p2 = pup(M(0xb87333, { metalness: 0.75, roughness: 0.3 })); put(cyl(0.09, 0.1, 0.08, stone, 28), 0, 0.04, 0, q2); p2.d.position.y = R * 0.08; p2.d.scale.setScalar(1.6); q2.add(p2.d); ticks.push((s) => { q2.rotation.y = Math.sin(s * 0.4) * 0.4; });
        const q3 = at('frr'); put(new THREE.Mesh(new THREE.CapsuleGeometry(R * 0.022, R * 0.05, 6, 14), M(0xd23c2c)), 0, 0.045, 0, q3); const N = 50, wp = new Float32Array(N * 3), wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); q3.add(new THREE.Points(wg, new THREE.PointsMaterial({ map: softDot(THREE), color: 0xbfe8ff, size: R * 0.035, transparent: true, opacity: 0.85, depthWrite: false })));
        ticks.push((s) => { for (let i = 0; i < N; i++) { const u = ((i / N) + s * 0.8) % 1; wp[i * 3] = R * (0.03 + u * 0.3); wp[i * 3 + 1] = R * (0.06 + Math.sin(u * Math.PI) * 0.12 - u * 0.06); wp[i * 3 + 2] = R * Math.sin(i * 7.1) * 0.012; } wg.attributes.position.needsUpdate = true; }); },
      tennis: () => { // the umpire's chair, a ball machine firing, and the scoreboard: 40-LOVE
        const q = at('fl'); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(cyl(0.004, 0.004, 0.2, white, 8), x * 0.03, 0.1, z * 0.03, q); put(bx(0.08, 0.012, 0.08, M(0x2f8a4a)), 0, 0.2, 0, q); const ump = fig(0x1e3a6a, q, 0, 0, 0xffffff); ump.position.y = R * 0.205; ticks.push((s) => { ump.rotation.y = Math.sin(s * 1.4) * 0.8; });
        const q2 = at('br'), mach = put(bx(0.08, 0.07, 0.07, M(0x3a3a40)), 0, 0.035, 0, q2), barrel = put(cyl(0.015, 0.015, 0.06, M(0x1a1a1e), 12), 0.05, 0.07, 0, q2); barrel.rotation.z = -1.0; const ball = put(sph(0.022, M(0xd7e84a, { roughness: 0.9 }), 16), 0, 0, 0, q2);
        ticks.push((s) => { const u = (s * 0.8) % 1; ball.position.set(R * (0.07 + u * 0.5), R * (0.08 + Math.sin(u * Math.PI) * 0.25), R * u * 0.15); ball.visible = u < 0.95; });
        const q3 = at('bl'); put(cyl(0.006, 0.006, 0.18, M(0x2a2a2a), 8), -0.05, 0.09, 0, q3); put(cyl(0.006, 0.006, 0.18, M(0x2a2a2a), 8), 0.05, 0.09, 0, q3); put(bx(0.16, 0.08, 0.012, M(0x14261a)), 0, 0.2, 0, q3);
        const digits = []; for (let i = 0; i < 4; i++) { const d = put(bx(0.022, 0.035, 0.004, glowM(0xffd24a, 2)), (i - 1.5) * 0.034, 0.2, 0.008, q3); d.castShadow = false; digits.push(d); } ticks.push((s) => { digits.forEach((d, i) => { d.visible = Math.sin(s * 2 + i * 0.9) > -0.6; }); }); },
      broadcast: () => { // a camera crane sweeping, a giant mic, an ON AIR sign
        const q = at('fl'), base = put(cyl(0.04, 0.05, 0.04, M(0x2a2a2e), 18), 0, 0.02, 0, q), boom = new THREE.Group(); boom.position.y = R * 0.06; q.add(boom); put(bx(0.32, 0.014, 0.014, M(0x3a3a40, { metalness: 0.7, roughness: 0.3 })), 0.1, 0.0, 0, boom); const cam = put(bx(0.05, 0.035, 0.03, M(0x141414)), 0.26, -0.02, 0, boom); put(cyl(0.012, 0.014, 0.025, M(0x1a1a1a), 12), 0.29, -0.02, 0, boom).rotation.z = Math.PI / 2;
        ticks.push((s) => { boom.rotation.y = Math.sin(s * 0.6) * 1.2; boom.rotation.z = 0.35 + Math.sin(s * 0.9) * 0.2; cam.rotation.z = -boom.rotation.z; });
        const q2 = at('br'); put(cyl(0.006, 0.02, 0.22, M(0x2a2a2e), 10), 0, 0.11, 0, q2); const mic = put(sph(0.045, M(0xb8bec8, { metalness: 0.9, roughness: 0.35 }), 24), 0, 0.26, 0, q2); mic.scale.y = 1.25; ticks.push((s) => { mic.rotation.y = s; });
        const q3 = at('bl'); put(bx(0.16, 0.06, 0.02, M(0x1a1a1a)), 0, 0.17, 0, q3); put(cyl(0.005, 0.005, 0.15, M(0x2a2a2a), 8), 0, 0.07, 0, q3); const on = put(bx(0.14, 0.045, 0.006, glowM(0xff2a2a, 2.5)), 0, 0.17, 0.012, q3); on.castShadow = false; ticks.push((s) => { on.material.emissiveIntensity = Math.sin(s * 3) > -0.3 ? (night ? 3 : 1.4) : 0.05; }); },
      radio: () => { // a giant studio mic on its arm, ON AIR sign, a boombox thumping
        const q = at('fl'), arm = new THREE.Group(); q.add(arm); put(cyl(0.04, 0.05, 0.02, M(0x2a2a2e), 18), 0, 0.01, 0, q); put(cyl(0.006, 0.006, 0.25, M(0x3a3a40, { metalness: 0.7 }), 8), 0, 0.12, 0, arm).rotation.z = 0.4; const mic = put(cap(0.03, 0.07, M(0x2a2a30, { metalness: 0.6, roughness: 0.35 })), -0.07, 0.27, 0, arm); ticks.push((s) => { arm.rotation.y = Math.sin(s * 0.7) * 0.5; mic.rotation.z = Math.sin(s * 1.3) * 0.15; });
        const q3 = at('bl'); put(bx(0.16, 0.06, 0.02, M(0x1a1a1a)), 0, 0.17, 0, q3); put(cyl(0.005, 0.005, 0.15, M(0x2a2a2a), 8), 0, 0.07, 0, q3); const on = put(bx(0.14, 0.045, 0.006, glowM(0xff2a2a, 2.5)), 0, 0.17, 0.012, q3); on.castShadow = false; ticks.push((s) => { on.material.emissiveIntensity = Math.sin(s * 3) > -0.3 ? (night ? 3 : 1.4) : 0.05; });
        const q2 = at('br'); put(bx(0.2, 0.1, 0.06, M(0x2a2a30)), 0, 0.05, 0, q2); const cones = [-1, 1].map((sd) => { const c = put(cyl(0.035, 0.035, 0.01, M(0x101012), 20), sd * 0.055, 0.05, 0.031, q2); c.rotation.x = Math.PI / 2; return c; }); put(cyl(0.004, 0.004, 0.18, white, 6), 0, 0.12, 0, q2).rotation.z = Math.PI / 2;
        ticks.push((s) => { const b = 1 + 0.25 * Math.max(0, Math.sin(s * 9)); cones.forEach((c) => c.scale.set(b, 1, b)); }); },
      jets: () => { // a hangar with its doors open, a windsock, the letters, and a pair of jets streaking over
        const gT = M(0x0f5a3c, { roughness: 0.4 }), q = at('fl'); [[-0.13, 'J'], [-0.045, 'E'], [0.045, 'T'], [0.13, 'S']].forEach(([x, c]) => { const l = (w, h, a, b) => put(bx(w, h, 0.025, gT), x + a, 0.03 + b, 0, q); put(bx(0.08, 0.03, 0.05, white), x, 0.015, 0, q); if (c === 'T') { l(0.018, 0.12, 0, 0.06); l(0.062, 0.02, 0, 0.11); } else if (c === 'J') { l(0.018, 0.12, 0.02, 0.06); l(0.05, 0.02, 0, 0.01); l(0.018, 0.04, -0.02, 0.02); } else { for (const y of [0.01, 0.06, 0.11]) l(0.06, 0.02, 0, y); if (c === 'E') l(0.018, 0.12, -0.021, 0.06); else { l(0.018, 0.05, -0.021, 0.085); l(0.018, 0.05, 0.021, 0.035); } } });
        const q2 = at('bl'), hg = put(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.11, R * 0.11, R * 0.2, 32, 1, true, -Math.PI / 2, Math.PI), M(0xe6ebe8, { side: THREE.DoubleSide, roughness: 0.5 })), 0, 0, 0, q2); hg.rotation.x = -Math.PI / 2;
        const q3 = at('br'); put(cyl(0.005, 0.006, 0.24, white, 10), 0, 0.12, 0, q3); const sk = new THREE.Group(); sk.position.y = R * 0.235; q3.add(sk); for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(R * (0.021 - i * 0.003), R * (0.024 - i * 0.003), R * 0.032, 16, 1, true), i % 2 ? white : gT); c.rotation.z = -Math.PI / 2; c.position.x = R * (0.02 + i * 0.032); sk.add(c); } ticks.push((s) => { sk.rotation.y = 0.3 * Math.sin(s * 0.9); });
        // JETS: a pair of fighter jets in green and white streaking low across the stadium, contrails behind
        const jetG = M(0x1f5a3a, { metalness: 0.35, roughness: 0.4 }), jetW = M(0xf2f4f6, { metalness: 0.2, roughness: 0.4 }), trailM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
        for (let k = 0; k < 2; k++) { const j = new THREE.Group();
          put(cap(0.014, 0.12, jetG), 0, 0, 0, j).rotation.z = Math.PI / 2; put(new THREE.Mesh(new THREE.ConeGeometry(R * 0.014, R * 0.04, 12), jetW), 0.085, 0, 0, j).rotation.z = -Math.PI / 2;
          const wing = put(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.03 * R, 0, 0), new THREE.Vector3(-0.04 * R, 0, 0.075 * R), new THREE.Vector3(-0.04 * R, 0, -0.075 * R)]), jetW.clone()), 0, 0, 0, j); wing.geometry.computeVertexNormals(); wing.material.side = THREE.DoubleSide;
          put(bx(0.035, 0.03, 0.003, jetG), -0.05, 0.016, 0, j);
          for (const sd of [-1, 1]) { const tr = put(bx(0.5, 0.004, 0.004, trailM), -0.31, 0, sd * 0.05, j); tr.castShadow = false; }
          j.scale.setScalar(1.6); g.add(j);
          // a pass every few seconds, wingtip to wingtip, banking a little as they cross
          ticks.push((s) => { const u = ((s * 0.32 + 0.2) % 1), x = (u * 2 - 1) * R * 3.2; j.position.set(x - k * R * 0.12, R * (2.4 + 0.02 * Math.sin(s * 3)), -R * 0.5 + k * R * 0.22); j.rotation.set(0.25 * Math.sin(u * Math.PI), 0, 0); j.visible = u > 0.02 && u < 0.98; }); } },
      dome: () => { // the red carpet: searchlights sweeping, a champagne tower, a golden statuette
        const q = at('fl'), cp = put(bx(0.32, 0.004, 0.07, M(0xb01e2a, { roughness: 0.9 })), 0, 0.003, 0, q); cp.rotation.y = 0.6; for (const sd of [-1, 1]) { const piv = new THREE.Group(); piv.position.set(sd * R * 0.15, R * 0.02, 0); q.add(piv); const m = softBeam(THREE, 0xfff6e0, 0, 1.1); m.opacity = night ? 0.5 : 0.14; const b = new THREE.Mesh(new THREE.ConeGeometry(R * 0.07, R * 2.2, 18, 1, true), m); b.geometry.translate(0, R * 1.1, 0); piv.add(b); ticks.push((s) => { b.rotation.z = Math.sin(s * 0.8 + sd) * 0.35; piv.rotation.y = s * 0.4 * sd; }); }
        const q2 = at('br'), glassM = new THREE.MeshPhysicalMaterial({ color: 0xfff2c0, roughness: 0.05, transmission: 0.5, transparent: true, opacity: 0.7 }); let n = 0; for (let l = 0; l < 4; l++) for (let i = 0; i <= 3 - l; i++) { const gl = put(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.018, R * 0.006, R * 0.035, 14), glassM), (i - (3 - l) / 2) * 0.04, 0.02 + l * 0.04, 0, q2); const k = n++; ticks.push((s) => { gl.scale.y = 1 + 0.06 * Math.sin(s * 4 + k); }); }
        const q3 = at('bl'); put(cyl(0.035, 0.04, 0.05, M(0x1a1a1a), 20), 0, 0.025, 0, q3); const stat = new THREE.Group(); stat.position.y = R * 0.05; q3.add(stat); put(cap(0.018, 0.12, gold), 0, 0.08, 0, stat); put(sph(0.017, gold, 14), 0, 0.17, 0, stat); ticks.push((s) => { stat.rotation.y = s * 0.9; }); },
      fireworks: () => { // launch tubes with rockets streaking up, a stack of TNT with a fizzing fuse, the plunger
        const q = at('fl'); for (let i = 0; i < 3; i++) { const t3 = put(cyl(0.018, 0.02, 0.08, M(0x2a2a2e), 14), (i - 1) * 0.06, 0.04, 0, q); t3.rotation.z = (i - 1) * 0.15; const rk = put(cap(0.01, 0.04, M(i % 2 ? col : 0xffd21a)), (i - 1) * 0.06, 0.1, 0, q), trail = put(cyl(0.004, 0.012, 0.25, glowM(0xffb04a, 3), 8), 0, 0, 0, q); trail.castShadow = false;
          ticks.push((s) => { const u = (s * 0.5 + i / 3) % 1; rk.position.set(R * ((i - 1) * 0.06 + (i - 1) * u * 0.4), R * (0.1 + u * u * 2.6), 0); rk.visible = u < 0.8; trail.position.set(rk.position.x, rk.position.y - R * 0.14, 0); trail.visible = rk.visible && u > 0.05; }); }
        const q2 = at('br'), tnt = M(0xc8281e); for (let i = 0; i < 3; i++) put(cyl(0.022, 0.022, 0.12, tnt, 14), (i - 1) * 0.045, 0.06, 0, q2); put(bx(0.15, 0.02, 0.05, M(0xf2f2f2)), 0, 0.07, 0.022, q2); const spark = put(sph(0.014, glowM(0xffd24a, 4), 10), 0, 0.14, 0, q2); spark.castShadow = false; ticks.push((s) => { spark.scale.setScalar(0.6 + Math.abs(Math.sin(s * 23)) * 0.9); spark.position.x = Math.sin(s * 13) * R * 0.006; });
        const q3 = at('bl'); put(bx(0.07, 0.06, 0.07, wood), 0, 0.03, 0, q3); const plg = new THREE.Group(); q3.add(plg); put(cyl(0.004, 0.004, 0.08, M(0x2a2a2a), 6), 0, 0.1, 0, plg); put(bx(0.07, 0.012, 0.012, M(0x2a2a2a)), 0, 0.14, 0, plg); ticks.push((s) => { plg.position.y = -R * 0.04 * Math.max(0, Math.sin(s * 0.5 * Math.PI * 2)); }); },
      goalposts: () => { // Tina: a giant burger (from the family restaurant), a carousel horse, and a tiny dance floor
        const q = at('fl'), bg = new THREE.Group(); bg.position.y = R * 0.06; q.add(bg); const bun = M(0xd89a4a, { roughness: 0.6 }); put(sph(0.09, bun, 24), 0, 0.03, 0, bg).scale.set(1, 0.5, 1); put(cyl(0.09, 0.09, 0.025, M(0x5a2e1a), 28), 0, -0.01, 0, bg); put(cyl(0.095, 0.095, 0.008, M(0xffc21a), 28), 0, 0.005, 0, bg); put(cyl(0.097, 0.097, 0.008, M(0x3aa83a), 28), 0, -0.025, 0, bg); put(cyl(0.085, 0.09, 0.03, bun, 28), 0, -0.045, 0, bg); ticks.push((s) => { bg.rotation.y = s * 0.7; bg.position.y = R * (0.07 + 0.015 * Math.sin(s * 2)); });
        const q2 = at('br'); put(cyl(0.005, 0.005, 0.32, gold, 10), 0, 0.16, 0, q2); const hs = new THREE.Group(); q2.add(hs); const hm = M(0xf4f0f8, { roughness: 0.35 }); put(cap(0.03, 0.08, hm), 0, 0, 0, hs).rotation.z = Math.PI / 2; const hh = put(cap(0.018, 0.05, hm), 0.065, 0.04, 0, hs); hh.rotation.z = -0.7; put(bx(0.02, 0.05, 0.005, M(0xff7ad0)), 0.04, 0.06, 0, hs); for (const lx of [-1, 1]) put(cyl(0.007, 0.007, 0.06, hm, 8), lx * 0.035, -0.035, 0, hs).rotation.z = lx * 0.5;
        ticks.push((s) => { hs.position.y = R * (0.14 + 0.04 * Math.sin(s * 2.5)); q2.rotation.y = s * 0.5; });
        const q3 = at('bl'), tiles = []; for (let i = 0; i < 9; i++) { const tl = put(bx(0.045, 0.006, 0.045, glowM([0xff3a8a, 0x3ad0ff, 0xffd21a][i % 3], 1.5), 0.1), (i % 3 - 1) * 0.05, 0.003, (Math.floor(i / 3) - 1) * 0.05, q3); tl.castShadow = false; tiles.push(tl); } ticks.push((s) => { tiles.forEach((tl, i) => { tl.visible = Math.sin(s * 5 + i * 1.7) > -0.2; }); }); },
      sax: () => { // a jukebox cycling its lights, a bass drum thumping, a giant record spinning
        const q = at('fl'); put(bx(0.1, 0.16, 0.06, M(0x6a2a1a, { roughness: 0.4 })), 0, 0.08, 0, q); const arch = put(sph(0.05, glowM(0xff6a2a, 1.5), 24), 0, 0.16, 0, q); arch.scale.set(1, 0.7, 0.62); ticks.push((s) => { arch.material.color.setHSL((s * 0.2) % 1, 0.9, 0.55); arch.material.emissive.copy(arch.material.color); });
        const q2 = at('br'), drum = put(cyl(0.07, 0.07, 0.05, M(0xf4f0e6), 28), 0, 0.075, 0, q2); drum.rotation.x = Math.PI / 2; put(cyl(0.072, 0.072, 0.012, M(col), 28), 0, 0.075, 0.03, q2).rotation.x = Math.PI / 2; const stick = put(cyl(0.004, 0.004, 0.1, wood, 6), 0.05, 0.13, 0.05, q2); ticks.push((s) => { const h = Math.max(0, Math.sin(s * 6)); drum.scale.set(1 + h * 0.06, 1, 1 + h * 0.06); stick.rotation.z = 0.8 - h * 0.6; });
        const q3 = at('bl'), rec = put(cyl(0.11, 0.11, 0.008, M(0x101012, { roughness: 0.2 }), 40), 0, 0.12, 0, q3); rec.rotation.x = 1.2; put(cyl(0.035, 0.035, 0.01, M(col), 24), 0, 0, 0, rec); put(cyl(0.004, 0.004, 0.1, M(0x3a3a40), 6), 0, 0.05, -0.02, q3); ticks.push((s) => { rec.rotation.y = s * 3; }); },
      mech: () => { // mini robots on patrol, a radar dish sweeping, a welding spark shower
        const q = at('fl'), patrol = new THREE.Group(); q.add(patrol); const rbts = []; for (let i = 0; i < 3; i++) { const rb = new THREE.Group(), mm = M(0x7a8088, { metalness: 0.85, roughness: 0.3 }); put(bx(0.05, 0.06, 0.035, mm), 0, 0.07, 0, rb); put(bx(0.035, 0.03, 0.03, mm), 0, 0.12, 0, rb); put(bx(0.03, 0.006, 0.006, glowM(0xff2020, 3)), 0, 0.125, 0.016, rb); const ls = [-1, 1].map((sd) => put(bx(0.015, 0.045, 0.015, mm), sd * 0.015, 0.022, 0, rb)); rb.position.x = R * (i - 1) * 0.08; patrol.add(rb); rbts.push(ls); }
        ticks.push((s) => { patrol.position.z = R * Math.sin(s * 0.6) * 0.1; patrol.rotation.y = Math.cos(s * 0.6) > 0 ? 0 : Math.PI; rbts.forEach((ls, i) => ls.forEach((l, j) => { l.rotation.x = Math.sin(s * 6 + i + j * Math.PI) * 0.4; })); });
        const q2 = at('br'); put(cyl(0.01, 0.02, 0.18, M(0x5a6068), 10), 0, 0.09, 0, q2); const dish = put(new THREE.Mesh(new THREE.SphereGeometry(R * 0.08, 28, 12, 0, 6.283, 0, 1.0), M(0xd8dce4, { side: THREE.DoubleSide, metalness: 0.5 })), 0, 0.2, 0, q2); ticks.push((s) => { dish.rotation.set(-1.1, s * 1.2, 0, 'YXZ'); });
        const q3 = at('bl'), N = 40, sp2 = new Float32Array(N * 3), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp2, 3)); q3.add(new THREE.Points(sg, new THREE.PointsMaterial({ map: softDot(THREE), color: 0xffc04a, size: R * 0.03, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))); put(bx(0.12, 0.1, 0.1, M(0x4a5058, { metalness: 0.8, roughness: 0.4 })), 0, 0.05, 0, q3);
        ticks.push((s) => { for (let i = 0; i < N; i++) { const u = ((i / N) * 3 + s * 1.5) % 1, a = i * 2.4; sp2[i * 3] = R * Math.cos(a) * u * 0.15; sp2[i * 3 + 1] = R * (0.11 + Math.sin(u * 2.5) * 0.08 - u * u * 0.12); sp2[i * 3 + 2] = R * Math.sin(a) * u * 0.15; } sg.attributes.position.needsUpdate = true; }); },
      scifi: () => { // two starfighters strafing round, a little droid trundling, a hologram flickering
        for (let k = 0; k < 2; k++) { const f = new THREE.Group(), fm = M(0xd8dce4, { metalness: 0.4, roughness: 0.35 }); put(cap(0.018, 0.12, fm), 0, 0, 0, f).rotation.z = Math.PI / 2; for (const sd of [-1, 1]) { const w = put(bx(0.06, 0.004, 0.14, fm), -0.03, sd * 0.02, 0, f); w.rotation.x = sd * 0.35; } const eng = put(sph(0.014, glowM(0xff4a2a, 3), 10), -0.09, 0, 0, f); eng.castShadow = false; g.add(f); f.scale.setScalar(1.5);
          ticks.push((s) => { const a = s * 0.9 + k * Math.PI; f.position.set(Math.cos(a) * R * 1.5, R * (1.4 + k * 0.25 + 0.08 * Math.sin(s * 2 + k)), Math.sin(a) * R * 1.5 * OV); f.rotation.set(0, -a - Math.PI / 2, 0.5); }); }
        const q = at('fl'), dr = new THREE.Group(); q.add(dr); put(cyl(0.03, 0.03, 0.06, white, 20), 0, 0.04, 0, dr); const dh2 = put(sph(0.03, M(0x2a5ad8, { metalness: 0.5, roughness: 0.3 }), 20), 0, 0.07, 0, dr); ticks.push((s) => { dr.position.x = R * Math.sin(s * 0.7) * 0.12; dh2.rotation.y = s * 2; dr.rotation.z = Math.sin(s * 5) * 0.04; });
        const q2 = at('br'); put(cyl(0.04, 0.05, 0.02, M(0x3a3a40), 20), 0, 0.01, 0, q2); const hm2 = softBeam(THREE, 0x6ad0ff, 0, 1); hm2.opacity = night ? 0.6 : 0.3; const holo = put(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.02, R * 0.04, R * 0.18, 18, 1, true), hm2), 0, 0.11, 0, q2); holo.castShadow = false; const fig2 = fig(0x6ad0ff, q2, 0, 0); fig2.position.y = R * 0.12; fig2.traverse((m) => { if (m.material) { m.material = new THREE.MeshBasicMaterial({ color: 0x8fe0ff, transparent: true, opacity: 0.6 }); m.castShadow = false; } });
        ticks.push((s) => { const fl = Math.sin(s * 30) > 0.8 ? 0.2 : 0.6; fig2.traverse((m) => { if (m.material) m.material.opacity = fl; }); fig2.rotation.y = s; }); },
      spooky: () => { // the cabin by the lake with its canoe, leaning gravestones, hockey masks drifting
        const q = at('fl'), lake = put(new THREE.Mesh(new THREE.CircleGeometry(R * 0.16, 32), M(0x1a2a3a, { roughness: 0.05 })), 0.05, 0.004, 0, q); lake.rotation.x = -Math.PI / 2; const cabin = put(bx(0.1, 0.07, 0.08, M(0x4a3424)), -0.13, 0.035, 0.02, q); const crf = put(new THREE.Mesh(gableRoof(THREE), M(0x2a2420)), -0.13, 0.095, 0.02, q); crf.scale.set(R * 0.08, R * 0.05, R * 0.065); const win = put(bx(0.03, 0.025, 0.004, glowM(0xffb04a, 2)), -0.13, 0.04, 0.062, q); win.castShadow = false;
        const canoe = put(new THREE.Mesh(hullGeo(THREE, R * 0.12, R * 0.025, R * 0.03), M(0x8a3a24)), 0.05, 0.012, 0, q); ticks.push((s) => { canoe.rotation.y = Math.sin(s * 0.4) * 0.8; canoe.rotation.z = Math.sin(s * 1.3) * 0.06; win.visible = Math.sin(s * 7) > -0.85; });
        const q2 = at('br'); for (let i = 0; i < 4; i++) { const gs = put(bx(0.04, 0.06, 0.012, stone, 0.35), (i % 2 - 0.5) * 0.08, 0.03, (Math.floor(i / 2) - 0.5) * 0.08, q2); gs.rotation.z = (i - 1.5) * 0.12; }
        for (let k = 0; k < 3; k++) { const mk = new THREE.Group(); put(sph(0.035, white, 18), 0, 0, 0, mk).scale.set(0.8, 1, 0.35); for (const [ex, ey] of [[-0.012, 0.008], [0.012, 0.008]]) put(sph(0.007, M(0x141414), 8), ex, ey, 0.012, mk); g.add(mk); mk.scale.setScalar(1.5);
          ticks.push((s) => { const a = s * 0.4 + k * 2.1; mk.position.set(Math.cos(a) * R * 1.45, R * (0.9 + 0.15 * Math.sin(s * 1.5 + k)), Math.sin(a) * R * 1.45 * OV); mk.rotation.y = -a + Math.PI / 2; }); } },
      heist: () => { // the getaway van and the cop car chasing it round, sirens going; money bags; the vault door swinging
        const car = (c, top) => { const v = new THREE.Group(); put(bx(0.12, 0.045, 0.06, M(c, { roughness: 0.35 })), 0, 0.035, 0, v); put(bx(0.07, 0.035, 0.055, M(c)), -0.01, 0.07, 0, v); for (const [wx, wz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) put(cyl(0.014, 0.014, 0.01, M(0x141414), 12), wx * 0.04, 0.014, wz * 0.03, v).rotation.x = Math.PI / 2; if (top) { const l1 = put(sph(0.01, glowM(0xff2020, 3), 8), -0.01, 0.095, -0.015, v), l2 = put(sph(0.01, glowM(0x2a6aff, 3), 8), -0.01, 0.095, 0.015, v); ticks.push((s) => { const on = Math.sin(s * 14) > 0; l1.visible = on; l2.visible = !on; }); } g.add(v); v.scale.setScalar(1.5); return v; };
        const van = car(0x2a2a30, false), cop = car(0xf4f4f4, true); ticks.push((s) => { [[van, 0], [cop, -0.7]].forEach(([v, off]) => { const a = s * 0.9 + off; v.position.set(Math.cos(a) * R * 1.55, 0, Math.sin(a) * R * 1.55 * OV); v.rotation.y = -a; }); });
        const q = at('fl'), bagM = M(0xc8b48a, { roughness: 0.9 }); for (let i = 0; i < 3; i++) { const b = put(sph(0.035, bagM, 16), (i - 1) * 0.06, 0.03, 0, q); b.scale.y = 1.2; put(cyl(0.012, 0.016, 0.02, bagM, 10), (i - 1) * 0.06, 0.075, 0, q); }
        const q2 = at('br'); put(cyl(0.09, 0.09, 0.02, M(0x6a6e76, { metalness: 0.85, roughness: 0.3 }), 32), 0, 0.09, 0, q2).rotation.x = Math.PI / 2; const door = new THREE.Group(); door.position.set(-R * 0.08, 0, R * 0.012); q2.add(door); const dd = put(cyl(0.08, 0.08, 0.02, M(0x9aa0a8, { metalness: 0.9, roughness: 0.25 }), 32), 0.08, 0.09, 0, door); dd.rotation.x = Math.PI / 2; const wheel = put(new THREE.Mesh(new THREE.TorusGeometry(R * 0.03, R * 0.005, 8, 20), gold), 0.08, 0.09, 0.013, door);
        ticks.push((s) => { door.rotation.y = -Math.max(0, Math.sin(s * 0.7)) * 1.4; wheel.rotation.z = s * 2; }); },
      barn: () => { // chickens pecking, a tractor puttering round, a pig in the mud
        const q = at('fl'); for (let i = 0; i < 4; i++) { const ch = new THREE.Group(); put(sph(0.022, white, 14), 0, 0.03, 0, ch).scale.set(1.2, 1, 0.9); const hd = put(sph(0.012, white, 10), 0.022, 0.05, 0, ch); put(sph(0.005, M(0xd8302a), 6), 0.024, 0.064, 0, ch); ch.position.set(R * (i % 2 - 0.5) * 0.1, 0, R * (Math.floor(i / 2) - 0.5) * 0.08); ch.rotation.y = i * 1.7; q.add(ch); ticks.push((s) => { const p = Math.max(0, Math.sin(s * 4 + i * 1.3)); hd.position.y = R * (0.05 - p * 0.03); hd.position.x = R * (0.022 + p * 0.01); }); }
        const tr = new THREE.Group(); put(bx(0.08, 0.04, 0.05, M(0x2a8a3a)), 0, 0.04, 0, tr); put(bx(0.035, 0.045, 0.045, M(0x2a8a3a)), -0.02, 0.08, 0, tr); for (const sd of [-1, 1]) { put(cyl(0.028, 0.028, 0.015, M(0x1a1a1a), 16), -0.025, 0.028, sd * 0.032, tr).rotation.x = Math.PI / 2; put(cyl(0.016, 0.016, 0.012, M(0x1a1a1a), 12), 0.035, 0.016, sd * 0.03, tr).rotation.x = Math.PI / 2; } g.add(tr); tr.scale.setScalar(1.5);
        ticks.push((s) => { const a = -s * 0.5 + 2; tr.position.set(Math.cos(a) * R * 1.55, Math.abs(Math.sin(s * 9)) * R * 0.004, Math.sin(a) * R * 1.55 * OV); tr.rotation.y = -a + Math.PI; });
        const q2 = at('bl'), mud = put(new THREE.Mesh(new THREE.CircleGeometry(R * 0.11, 28), M(0x5a3a22, { roughness: 0.2 })), 0, 0.004, 0, q2); mud.rotation.x = -Math.PI / 2; const pig = new THREE.Group(), pk = M(0xf2a6b0); put(sph(0.04, pk, 18), 0, 0.03, 0, pig).scale.set(1.4, 0.9, 1); put(sph(0.022, pk, 14), 0.05, 0.04, 0, pig); put(cyl(0.01, 0.01, 0.01, pk, 10), 0.072, 0.04, 0, pig).rotation.z = Math.PI / 2; q2.add(pig); ticks.push((s) => { pig.rotation.x = Math.sin(s * 1.6) * 0.35; pig.position.y = -R * 0.008 * Math.abs(Math.sin(s * 1.6)); }); },
    };
    // (no theme: nothing extra -- the team-colored hot-air balloon circling each stadium read as odd)
    if (!PX) (extras[kit] || (() => {}))();
    if (false) (extras[kit] || (() => {
      const hb = new THREE.Group(); put(sph(0.15, M(col, { roughness: 0.4 }), 28), 0, 0.2, 0, hb).scale.y = 1.15; put(bx(0.05, 0.04, 0.05, wood), 0, 0, 0, hb); g.add(hb); ticks.push((s) => { const a = s * 0.25; hb.position.set(Math.cos(a) * R * 1.4, R * (1.5 + 0.1 * Math.sin(s)), Math.sin(a) * R * 1.4 * OV); }); }))();
    return { g, kit, decor, wall, tick: (s) => { for (const t of ticks) t(s); } };
  }

  // Lay out each spot's stadiums so none overlap (each other or another spot's)
  // and every one sits fully on land: a row around the spot, nudged as needed.
  function layoutSpots(spots, P, onLand, R, reach = 0) { // reach: also keep solid land out to this many R all round (where the props stand)
    const out = [], GAP = R * 4.3, // room for each venue's prop crowd (out to ~2.2 R at final size) between neighbors
      _g = 0, fits = (x, z) => out.every((p) => Math.hypot(p.x - x, p.z - z) >= GAP) && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => onLand(x + Math.cos(k * 0.785) * R * 1.15, z + Math.sin(k * 0.785) * R * 0.9))
        && (!reach || [...Array(16).keys()].every((k) => onLand(x + Math.cos(k * 0.3927) * R * reach, z + Math.sin(k * 0.3927) * R * reach)));
    for (const s of spots) {
      const c = P(s.lat, s.lon), n = s.ids.length;
      s.ids.forEach((id, i) => {
        const want = { x: c.x + (i - (n - 1) / 2) * GAP, z: c.z + (n > 2 && (i === 0 || i === n - 1) ? -GAP * 0.25 : 0) };
        let best = null;
        for (let ring = 0; ring < 40 && !best; ring++) for (let k = 0; k < 16 && !best; k++) {
          const a = (k / 16) * Math.PI * 2 + Math.PI / 2, d = ring * R * 0.35, x = want.x + Math.cos(a) * d, z = want.z - Math.abs(Math.sin(a)) * d; // search outward, biased inland (north)
          if (fits(x, z)) best = { x, z };
        }
        out.push({ id, ...(best || want) });
      });
    }
    return out;
  }

  // ------------------------------------------------------------------ Branford
  function buildBranford(THREE, opts, env, emblems) {
    const B = opts.geo.branford, LM = opts.landmarks || {}, night = opts.night, r = rng(7);
    const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
    scene.environment = env;
    scene.background = night ? skyTex(THREE, [[0, '#02050f'], [0.28, '#071230'], [0.42, '#13245a'], [0.475, '#2c3870'], [0.5, '#1d2c52'], [1, '#1d2c52']]) : skyTex(THREE, [[0, '#6aa3e6'], [0.22, '#8cbcee'], [0.4, '#bcd9f2'], [0.5, '#d6e6f3'], [1, '#dce9f4']]);
    scene.fog = night ? new THREE.Fog(0x1d2c52, 10, 30) : new THREE.Fog(0xcfe0f0, 14, 46);
    const map = makeMap(THREE, { lat: 41.278, lon: -72.795, k: 1 }); // 1 unit = 1 km
    // water
    // fine wind ripples ~60-250 m across (one tile per km; the old 17 km tiles left the sea glassy, like plastic)
    const waterN = waterNormal(THREE, 3, 3, 15, 14); waterN.repeat.set(600, 600); waterN.anisotropy = 8;
    // (tiled, not two giant triangles: clipping those gave the sea a wobbly depth, so it lost to the
    // terrain sunk 12 m under it -- the waterline jumped up and down the beach from frame to frame)
    const water = new THREE.Mesh(new THREE.PlaneGeometry(600, 600, 600, 600), new THREE.MeshStandardMaterial({ color: night ? 0x0a1f3a : 0x2f6a94, roughness: night ? 0.42 : 0.07, metalness: 0.0, normalMap: waterN, normalScale: night ? new THREE.Vector2(0.05, 0.05) : new THREE.Vector2(0.6, 0.6), envMapIntensity: night ? 0.3 : 0.55 })); // low: the reflection environment's light panels streaked across glassy water
    const WY = 0.04; // water level: the land rises only ~12 m above it, through a gentle sandy slope
    water.rotation.x = -Math.PI / 2; water.position.y = WY; water.receiveShadow = true; root.add(water);
    const insetHide = [water];
    // (the shallows are in the water itself now: shoreWater, set up once the land outlines are known)
    if (false) (Array.isArray(B.shallows[0][0][0]) && Array.isArray(B.shallows[0][0][0][0]) ? B.shallows : [B.shallows]).forEach((band, i) =>
      root.add(map.extrude(band, 0.0004, layer(new THREE.MeshStandardMaterial({ color: night ? 0x2a5f80 : 0x63c6d8, transparent: true, opacity: night ? 0.12 : 0.2, roughness: 0.15, depthWrite: false }), 1 + i), WY + 0.0012 + i * 0.0002)));
    // land: the town brighter than its neighbors; sandy edges
    const grass = noiseTex(THREE, night ? '#1d2a16' : '#7a9a45', 0.12, 512, 11); grass.repeat.set(2, 2);
    const grass2 = noiseTex(THREE, night ? '#1b2416' : '#8c9c5c', 0.1, 512, 12); grass2.repeat.set(2, 2);
    const sand = new THREE.MeshStandardMaterial({ color: night ? 0x3c3a30 : 0xd6c79e, roughness: 0.95 });
    const envI = night ? 0.25 : 1;
    // one piece of land with a gently sloped sandy edge (a beach, not a cliff), the town as a flat tint on top
    // (the beveled land plate is gone: its cliff and sand slabs were the coast's odd geometry; the terrain makes the shore)
    // white surf along every shoreline, just above the water
    const seaTick = (() => { const [wx0, wz0, wx1, wz1] = B.wide, a = map.P(wz0, wx0), b2 = map.P(wz1, wx1);
      const wbox = { x0: a.x, x1: b2.x, z0: b2.z, z1: a.z }, wpolys = (B.land || [...B.town, ...B.neighbors]).map((p) => p.map(map.ringXY));
      return shoreWater(THREE, water.material, wpolys, wbox, 0.04, { field: sdfField(THREE, wpolys, wbox, 0.02), dFar: 0.35, shift: 0.02, surfIn: 0.985, near: 7, far: 26, deep: night ? '#0e2a4c' : '#2f6f9e', shallow: night ? '#1d4f6e' : '#5fb0bf', foam: night ? 0.2 : 0.6, ripple: 1 }); })();

    const townXY = B.town.map((p) => p.map(map.ringXY)), landXY = [...townXY, ...B.neighbors.map((p) => p.map(map.ringXY))];
    const inTown = (x, z) => map.inPolys(townXY, x, z), onLand = (x, z) => map.inPolys(landXY, x, z);
    // ---- terrain: Branford rises gently from the shore -- low knolls by the water, wooded ridges
    // inland toward North Branford and the Saltonstall ridge -- exaggerated like a model. Flat
    // at the beach and under each stadium. One mesh, colored town/country, painted with the
    // fall canopy wherever the woods are; everything sits on it.
    const STAD_R = 0.11;
    const spotPts = layoutSpots(opts.branford.spots, map.P, onLand, STAD_R);
    const [blon0, blat0, blon1, blat1] = B.box, bpa = map.P(blat0, blon0), bpb = map.P(blat1, blon1);
    const TB = { x0: bpa.x, x1: bpb.x, z0: bpb.z, z1: bpa.z };
    const landRawB = rasterMask(landXY, TB, 0.02, 0), landSoftB = rasterMask(landXY, TB, 0.02, 16), landFarB = rasterMask(landXY, TB, 0.02, 70), townRaw = rasterMask(townXY, TB, 0.02, 3);
    const NB = noise2(7);
    const rawB = (x, z) => { const ms = landSoftB(x, z); if (ms <= 0.001) return 0; const far = landFarB(x, z);
      return ms * ms * (0.018 * NB.fbm(x * 2.2, z * 2.2, 4) + far * far * (0.02 + 0.16 * Math.pow(NB.ridged(x * 0.95, z * 0.95, 5), 1.5))); };
    // Level ground for the stadiums, blended in gently (no flat discs with edges): each stadium's pad is the
    // average height of the land around its whole group (neighbors share one height, so the ground can't
    // jump between them), and the land eases toward that height over ~1 km. A broad lane south of each one --
    // the side the camera comes from -- eases down to the same height, so no hill hides a stadium.
    const ring0 = spotPts.map((p) => { let a = 0; for (let k = 0; k < 24; k++) a += rawB(p.x + Math.cos(k / 24 * 6.283) * 0.45, p.z + Math.sin(k / 24 * 6.283) * 0.45); return a / 24 * 0.9; });
    const padB = spotPts.map((p) => { let a = 0, n = 0; spotPts.forEach((q, k) => { if (Math.hypot(q.x - p.x, q.z - p.z) < 1.6) { a += ring0[k]; n++; } }); return a / n; });
    const sst = (e0, e1, x) => { const u = clamp01((x - e0) / (e1 - e0)); return u * u * (3 - 2 * u); };
    const Hb = (x, z) => { const r = rawB(x, z); let W = 0, sw = 0, sh = 0;
      spotPts.forEach((p, k) => { const d = Math.hypot(p.x - x, p.z - z); let wk = 1 - sst(STAD_R * 1.8, STAD_R * 1.8 + 0.9, d);
        const dz = z - p.z; if (dz > 0 && dz < 3.4) wk = Math.max(wk, (1 - sst(0.35 + dz * 0.2, 0.9 + dz * 0.3, Math.abs(x - p.x))) * (1 - sst(2.4, 3.4, dz)));
        if (wk > 0) { W = Math.max(W, wk); sw += wk; sh += wk * padB[k]; } });
      return W <= 0 ? r : lerp(r, sh / sw, W); };
    const TYB = 0.0556; // just above the town tint
    // the shore is the terrain itself: it slopes smoothly down past the coastline and under the water,
    // so its (grid-stepped) outer edge is hidden beneath the sea and land meets water as a sandy beach
    const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const fieldB = sdfField(THREE, landXY, TB, 0.006, 8), sdB = fieldB.sd;
    const shoreB = (x, z) => lerp(WY - 0.012, TYB, sstep(-0.02, 0.07, sdB(x, z))); // a ~120 m beach, at the true coastline
    // (as in the Northeast: the little coastal rises fade out at the waterline, so the land's grid-cut edge stays under the water)
    const top = (x, z) => (sdB(x, z) > -0.08 ? shoreB(x, z) + Hb(x, z) * sstep(0.0, 0.08, sdB(x, z)) : WY);
    root.add(map.ribbon((B.land || [...B.town, ...B.neighbors]).map((p) => p[0]), (x, z) => top(x, z) + 0.0015, 0.006, layer(new THREE.MeshStandardMaterial({ color: 0x2fd0c4, emissive: 0x2fd0c4, emissiveIntensity: night ? 1.6 : 0.55, roughness: 0.4, transparent: true, opacity: 0.8 }), 6))); // the reference's glowing teal coastline
    const wood = (x, z) => 0.5 + 0.25 * Math.sin(x * 2.3 + Math.sin(z * 1.7)) + 0.25 * Math.sin(z * 2.9 + Math.cos(x * 1.3) * 1.5);
    {
      const W = TB.x1 - TB.x0, D = TB.z1 - TB.z0, NX = Math.round(W / 0.022), NZc = Math.round(D / 0.022), nv = (NX + 1) * (NZc + 1);
      const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), on = new Uint8Array(nv), hgrid = new Float32Array(nv);
      const tTown = new THREE.Color(night ? '#3c4a30' : '#7fa647').convertSRGBToLinear(), tCountry = new THREE.Color(night ? '#3f4c33' : '#86a64e').convertSRGBToLinear();
      const CANOPY = ['#6a9a3a', '#c8862e', '#d0652c', '#e0a03a', '#e8c14a', '#b84a2a', '#7fa83f', '#d98a32'].map((h) => new THREE.Color(h).convertSRGBToLinear());
      const fc = new THREE.Color(), HEDGE = new THREE.Color('#3f5a2a').convertSRGBToLinear(), BEACH = new THREE.Color(night ? '#a89f84' : '#e0d5b0').convertSRGBToLinear();
      const c = new THREE.Color();
      let v = 0;
      for (let j = 0; j <= NZc; j++) for (let i = 0; i <= NX; i++, v++) {
        const x = TB.x0 + W * i / NX, z = TB.z0 + D * j / NZc, h = Hb(x, z);
        pos[v * 3] = x; pos[v * 3 + 1] = shoreB(x, z) + h * sstep(0.0, 0.08, sdB(x, z)); pos[v * 3 + 2] = z; uv[v * 2] = i / NX; uv[v * 2 + 1] = j / NZc; on[v] = sdB(x, z) > -0.08 ? 1 : 0;
        hgrid[v] = h; col[v * 3] = col[v * 3 + 1] = col[v * 3 + 2] = 1;
      }
      const colorAt = (x, z, h, c) => {
        c.copy(tCountry).lerp(tTown, townRaw(x, z));
        const fm = clamp01((wood(x, z) - 0.55) / 0.2) * clamp01((NB.fbm(x * 1.6, z * 1.6, 3) - 0.38) / 0.12);
        if (fm > 0.02) { const q = NB.fbm(x * 14, z * 14, 3); c.lerp(CANOPY[Math.min(CANOPY.length - 1, Math.floor(q * q * CANOPY.length * 1.6))], fm * 0.12); }
        // (the fields thin out toward the edges of the detailed terrain, so it meets the plainer land beyond
        // without a line -- it used to show as a band of brighter grass, e.g. at Lake Gaillard)
        const edge = sstep(0.4, 1.6, Math.min(x - TB.x0, TB.x1 - x, z - TB.z0, TB.z1 - z));
        const farm = (1 - fm) * (1 - townRaw(x, z)) * clamp01((NB.fbm(x * 1.1 + 20, z * 1.1, 3) - 0.47) / 0.08) * edge;
        c.farm = farm; // fields: drawn by the terrain shader (fieldShader)
        { const bs = 1 - sstep(0.015, 0.045, sdB(x, z)); if (bs > 0) { c.lerp(BEACH, bs); c.farm = (c.farm || 0) * (1 - bs); } } // sand where the land runs down into the water
        c.multiplyScalar((0.93 + 0.18 * NB.fbm(x * 9, z * 9, 2) + 0.04 * (NB.n(x * 30, z * 30) - 0.5)) * (night ? 0.8 : 1.0));
      };
      const paint = paintGround(THREE, TB, 4096, { NX, NZ: NZc, h: hgrid }, colorAt);
      const idx = [];
      for (let j = 0; j < NZc; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, cc = a + NX + 1, d = cc + 1; if (on[a] && on[b] && on[cc]) idx.push(a, cc, b); if (on[b] && on[cc] && on[d]) idx.push(b, cc, d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const terrMat = new THREE.MeshStandardMaterial({ map: paint, roughness: 0.95, envMapIntensity: envI }); fieldShader(THREE, terrMat, paint.userData.farm, 0.11, night);
      const terr = new THREE.Mesh(g, terrMat); terr.receiveShadow = true; terr.castShadow = true; root.add(terr);
      let mx = 0; for (let k = 1; k < pos.length; k += 3) mx = Math.max(mx, pos[k] - TYB); console.log(`[world] branford terrain: ${NX}x${NZc}, ${idx.length / 3} triangles, max height ${mx.toFixed(3)} km`);
    }
    // the town line glows faintly
    root.add(map.ribbon(B.town.map((p) => p[0]).filter((ring) => ring.length > 60), (x, z) => top(x, z) + 0.0012, 0.016, layer(new THREE.MeshBasicMaterial({ color: night ? 0x7fd8ff : 0xfff2c0, transparent: true, opacity: 0.6 }), 4)));
    // roads: I-95 and Route 1, with traffic
    const asph = layer(new THREE.MeshStandardMaterial({ color: night ? 0x4a4c52 : 0x4b4f57, roughness: 0.8, emissive: night ? 0x3a2a12 : 0, emissiveIntensity: 1, side: THREE.DoubleSide }), 4); // (double-sided: the ribbon faces down, and single-sided it was never seen) // (at night a lit asphalt gray, so the road reads under its traffic)
    // corners rounded off (Chaikin): the survey's straight pieces met at hard angles, and the cars turned on a dime there
    const chaikin = (l, n) => { let p = l; for (let k = 0; k < n; k++) { const q = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const [ax, ay] = p[i], [bx, by] = p[i + 1]; q.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]); } q.push(p[p.length - 1]); p = q; } return p; };
    const i95 = ((B.roads && B.roads.i95) || []).map((l) => chaikin(l, 3)), us1 = ((B.roads && B.roads.us1) || []).map((l) => chaikin(l, 3));
    root.add(map.ribbon(i95, (x, z) => top(x, z) + 0.004, 0.08, asph)); root.add(map.ribbon(us1, (x, z) => top(x, z) + 0.0035, 0.04, asph)); // (a touch wider than life, so they read from the air)
    if (opts.keyframes && opts.keyframes.pathLog) console.log('[world] routesBR ' + JSON.stringify({ roads: [...i95, ...us1].map((l) => l.map(([lo, la]) => { const c = map.P(la, lo); return [+c.x.toFixed(3), +c.z.toFixed(3)]; })), spots: spotPts.map((p) => [+p.x.toFixed(3), +p.z.toFixed(3)]) }));
    const lanes = i95.map((l) => map.path(l)), lanes1 = us1.filter((l) => l.length > 4).map((l) => map.path(l));
    const carGeo = roundBox(THREE, 0.22).scale(0.022, 0.011, 0.011), cars = [];
    const carMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3, emissive: night ? 0xffe2a0 : 0x000000, emissiveIntensity: night ? 1.2 : 0 });
    for (const ln of lanes1) for (let i = 0; i < Math.floor(ln.len * 10); i++) cars.push({ ln, d0: r() * ln.len, dir: r() < 0.5 ? 1 : -1, v: 0.35 + r() * 0.2, c: ['#e8e8e8', '#202020', '#9a2a2a', '#2a4a8a', '#8a8a8a', '#d0c0a0', '#e0b030'][Math.floor(r() * 7)] });
    for (const ln of lanes) for (let i = 0; i < Math.floor(ln.len * 30); i++) cars.push({ ln, d0: r() * ln.len, dir: r() < 0.5 ? 1 : -1, v: 0.7 + r() * 0.35, c: ['#e8e8e8', '#202020', '#9a2a2a', '#2a4a8a', '#8a8a8a', '#d0c0a0'][Math.floor(r() * 6)] });
    const carMesh = cars.length ? new THREE.InstancedMesh(carGeo, carMat, cars.length) : null;
    if (carMesh) { cars.forEach((c, i) => carMesh.setColorAt(i, new THREE.Color(night ? '#ffd27a' : c.c))); carMesh.frustumCulled = false; root.add(carMesh); } // (its bounds were measured once and went stale as the cars drove: they vanished and came back)
    // trees, houses; kept clear of the stadiums and roads
    const nearSpot = (x, z, d) => spotPts.some((p) => Math.hypot(p.x - x, p.z - z) < d);
    const roadPtsB = []; for (const [ls, w] of [[lanes, 0.045], [lanes1, 0.025]]) for (const ln of ls) for (let d = 0; d < ln.len; d += 0.02) { const p = ln.at(d); roadPtsB.push([p.x, p.z, w]); }
    const onRoadB = (x, z, rr) => roadPtsB.some(([px, pz, w]) => Math.abs(px - x) < w + rr && Math.abs(pz - z) < w + rr && Math.hypot(px - x, pz - z) < w + rr);
    const nearRoad = (x, z) => lanes.some((ln) => { for (let d = 0; d < ln.len; d += 0.08) { const p = ln.at(d); if (Math.abs(p.x - x) < 0.05 && Math.abs(p.z - z) < 0.05) return true; } return false; });
    const [lon0, lat0, lon1, lat1] = B.box, pa = map.P(lat0, lon0), pb = map.P(lat1, lon1);
    const trees = [], houses = [], roofs = [], windows = [], chimneys = [];
    // woods: tree cover follows a soft noise field, so there are dense stands and open clearings
    const HC = ['#f4f1ea', '#e8e2d4', '#c9d3dc', '#f0e6cf', '#b6c3c9', '#d9c7a6', '#8fa3b5', '#a8b89a', '#c98f6a', '#7b8a9a', '#e6d3b0', '#a8c4d8'];
    const RC = ['#5b4a42', '#3e4a5a', '#7a3b2e', '#4b4b4b', '#2f3e2f', '#6b5a4a'];
    const occupied = []; // (x, z, r) footprints, so neighborhoods, marshes and fields don't pile up
    const free = (x, z, rr) => !nearSpot(x, z, STAD_R * 1.7 + rr) && occupied.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + rr);
    // (ghost: draw the same random numbers but place nothing -- keeps the rest of the town's layout fixed)
    const house = (x, z, s, ry, big, ghost) => {
      if (sdB(x, z) < 0.03) return; // not on the beach, not in the surf
      if (onRoadB(x, z, s * 0.7)) return; // not on I-95 or Route 1 (cars drove through them)
      for (const [k, rr] of [['green', 0.19], ['station', 0.1], ['quarry', 0.2], ['stonyCreekDock', 0.07]]) if (LM[k]) { const c = map.P(LM[k].lat, LM[k].lon); if (Math.hypot(c.x - x, c.z - z) < rr) return; } // not inside a landmark (one sat in the quarry pool)
      const w = s * (0.9 + r() * 0.6), y = top(x, z), hc = HC[Math.floor(r() * HC.length)], hgt = s * (big ? 1.6 : 0.85);
      if (!ghost) houses.push({ x, y: y + hgt / 2, z, s: w, sy: hgt, sz: s, ry, c: night ? new THREE.Color(hc).multiplyScalar(0.72).getStyle() : hc });
      if (r() < 0.55) { const ox = (r() < 0.5 ? -1 : 1) * w * 0.28, ch = ({ x: x + Math.cos(ry) * ox, y: y + hgt + s * 0.3, z: z - Math.sin(ry) * ox, s: s * 0.14, sy: s * 0.5, sz: s * 0.14, ry, c: night ? '#3a2420' : ['#8a4a3a', '#7a3e30', '#9a6a5a'][Math.floor(r() * 3)] }); if (!ghost) chimneys.push(ch); }
      const rf = ({ x, y: y + hgt + s * 0.21, z, s: w * 0.81, sx: w * 0.81, sz: s * 0.82, sy: s * 0.42, ry, c: RC[Math.floor(r() * RC.length)] }); if (!ghost) roofs.push(rf); // roof geometry is 1.36 across: fits width w and depth s separately (a square roof was up to 1.6x too deep)
      if (night && r() < 0.8 && !ghost) windows.push({ x, y: y + hgt * 0.5, z, s: w * 1.04, sy: hgt * 0.3, sz: s * 1.04, ry, c: '#ffc46b' });
    };
    // neighborhoods: little grids of streets with houses on both sides, most of them near the shore and the center
    const streets = [], piers = [];
    const greenP = LM.green ? map.P(LM.green.lat, LM.green.lon) : { x: 0, z: 0 };
    for (let n = 0, tries = 0; n < 70 && tries < 6000; tries++) {
      const x = lerp(pa.x, pb.x, r()), z = lerp(pb.z, pa.z, r());
      if (!onLand(x, z)) continue;
      const nearShore = !onLand(x, z + 0.6) || !onLand(x + 0.6, z) || !onLand(x - 0.6, z);
      const nearCenter = Math.hypot(x - greenP.x, z - greenP.z) < 1.6;
      if (!(nearShore || nearCenter || r() < (inTown(x, z) ? 0.25 : 0.06))) continue;
      const R0 = 0.16 + r() * 0.14; if (!free(x, z, R0)) continue;
      occupied.push({ x, z, r: R0 }); n++; let pier = false;
      const ang = r() * Math.PI, ca = Math.cos(ang), sa = Math.sin(ang), rows = 2 + Math.floor(r() * 2), len = R0 * 1.8;
      for (let k = 0; k < rows; k++) {
        const off = (k - (rows - 1) / 2) * 0.09, sx = x - sa * off, sz = z + ca * off;
        if (sdB(sx, sz) < 0.05) continue; // (streets are flat strips: not on the beach slope)
        // trimmed to the stretch that stays on solid ground: a street near the coast used to run on
        // straight across the beach and out into the water like a pier
        const ok = (d) => sdB(sx + ca * d, sz + sa * d) > 0.05; let a0 = 0, a1 = 0;
        while (a0 > -len / 2 && ok(a0 - 0.01)) a0 -= 0.01; while (a1 < len / 2 && ok(a1 + 0.01)) a1 += 0.01;
        // (no early exits below: the house loop must draw the same random numbers as before, so the rest of the
        // town keeps its layout -- trimming only decides what gets placed)
        const keep = a1 - a0 >= 0.12, mid = (a0 + a1) / 2;
        // ...and where it runs down to the sea, a wooden pier carries on: planks over the sand and out
        // over the water on posts (one per neighborhood, from the street that reaches the water)
        for (const sg of [1, -1]) { if (!keep || pier || sdB(sx + ca * sg * len / 2, sz + sa * sg * len / 2) > -0.01) continue; pier = true;
          for (let d = sg > 0 ? a1 : -a0; d < Math.abs(sg > 0 ? a1 : a0) + 0.6; d += 0.01) { const px = sx + ca * sg * d, pz = sz + sa * sg * d, sd0 = sdB(px, pz);
            if (sd0 < -0.075) break; const gy = Math.max(top(px, pz), top(px + ca * sg * 0.007, pz + sa * sg * 0.007), top(px - ca * sg * 0.007, pz - sa * sg * 0.007)), dy = Math.max(gy, WY) + 0.006; // (over the slope: clears the sand along each plank's whole length)
            piers.push({ x: px, y: dy, z: pz, s: 1, sx: 0.0135, sy: 0.0016, sz: 0.009, ry: -ang, c: night ? '#3a2e22' : '#8a6a48' });
            if (gy < WY + 0.002 && Math.round(d * 100) % 2 === 0) for (const sd of [-1, 1]) piers.push({ x: px - sa * sd * 0.004, y: (dy + WY - 0.004) / 2, z: pz + ca * sd * 0.004, s: 1, sx: 0.0016, sy: dy - WY + 0.004, sz: 0.0016, ry: -ang, c: night ? '#2a2018' : '#5a4530' }); } }
        if (keep) streets.push({ x: sx + ca * mid, y: top(sx + ca * mid, sz + sa * mid) + 0.0012, z: sz + sa * mid, s: 1, sx: a1 - a0, sy: 0.0015, sz: 0.012, ry: -ang, c: night ? '#2a2520' : '#9a948a' });
        for (let d = -len / 2 + 0.02; d < len / 2; d += 0.034 + r() * 0.012) for (const sd of [-1, 1]) {
          if (r() < 0.12) continue;
          const hx = sx + ca * d - sa * sd * 0.03, hz = sz + sa * d + ca * sd * 0.03;
          if (onLand(hx, hz) && !nearSpot(hx, hz, STAD_R * 1.4)) house(hx, hz, 0.014 + r() * 0.006, -ang + (sd < 0 ? Math.PI : 0), false, !(keep && d >= a0 && d <= a1 && sdB(hx, hz) > 0.045));
        }
      }
    }
    // the town center: bigger brick and white buildings around the green
    for (let i = 0; i < 40; i++) { const a = r() * 6.28, d = 0.22 + r() * 0.35, x = greenP.x + Math.cos(a) * d, z = greenP.z + Math.sin(a) * d * 0.7; if (onLand(x, z) && !nearSpot(x, z, STAD_R * 1.4)) house(x, z, 0.022 + r() * 0.01, Math.round(r() * 4) * Math.PI / 2, true); }
    // salt marshes along the shore and the river, farm fields inland
    const patches = [];
    for (let n = 0, tries = 0; tries < 5000 && n < 45; tries++) {
      const x = lerp(pa.x, pb.x, r()), z = lerp(pb.z, pa.z, r()); if (!onLand(x, z)) continue;
      const shore = !onLand(x, z + 0.18) || !onLand(x + 0.18, z) || !onLand(x - 0.18, z) || !onLand(x, z - 0.18);
      const rr = 0.08 + r() * 0.12; if (!free(x, z, rr)) continue;
      // a flat patch only where the ground is flat enough to hold it, and off the beach (else it floats or clips)
      if (sdB(x, z) < rr + 0.05) continue; { let lo = 1e9, hi = -1e9; for (const [dx, dz] of [[0, 0], [rr, 0], [-rr, 0], [0, rr], [0, -rr]]) { const h2 = top(x + dx, z + dz); lo = Math.min(lo, h2); hi = Math.max(hi, h2); } if (hi - lo > 0.003) continue; }
      if (shore) { patches.push({ x, y: top(x, z) + 0.001, z, s: rr, sy: 0.002, sz: rr * (0.5 + r() * 0.5), ry: r() * 6, c: night ? '#3a3a22' : ['#b8a868', '#a6a25c', '#c2b070'][Math.floor(r() * 3)] }); occupied.push({ x, z, r: rr * 0.8 }); n++; }
      else if (!inTown(x, z) || r() < 0.35) { const fc = night ? '#2c2a18' : ['#d9c26a', '#c7a94a', '#9caf55', '#b89a5a', '#cfb25c'][Math.floor(r() * 5)]; patches.push({ x, y: top(x, z) + 0.001, z, s: rr * 1.4, sy: 0.002, sz: rr * 0.9, ry: r() * 3.14, c: fc, field: true }); occupied.push({ x, z, r: rr }); n++; }
    }
    scatter(THREE, root, new THREE.BoxGeometry(1, 1, 1), layer(new THREE.MeshStandardMaterial({ roughness: 1 }), 3), streets, false);
    scatter(THREE, root, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), piers, true); // (the piers: decks and posts)
    // (the marsh and field slabs aren't drawn: flat plates a hair above the ground, they read as random rectangles
    // and flickered where the ground rose through them -- the ground's own shader paints the farm fields)
    // everything solid, so no tree grows through it: houses, streets, I-95 and Route 1, landmarks
    const solid = keepOut(0.06);
    for (const h of houses) solid.add(h.x, h.z, Math.max(h.s, h.sz || h.s) * 0.75);
    for (const st of streets) { const ca = Math.cos(-st.ry), sa = Math.sin(-st.ry), hl = st.sx / 2; solid.line([[st.x - ca * hl, st.z - sa * hl], [st.x + ca * hl, st.z + sa * hl]], 0.008, 0.02); }
    for (const ln of lanes) for (let d = 0; d < ln.len; d += 0.03) { const p = ln.at(d); solid.add(p.x, p.z, 0.05); }
    for (const ln of lanes1) for (let d = 0; d < ln.len; d += 0.03) { const p = ln.at(d); solid.add(p.x, p.z, 0.03); }
    for (const [k, rr] of [['green', 0.2], ['station', 0.09], ['quarry', 0.17], ['stonyCreekDock', 0.06], ['branfordPoint', 0.05]]) if (LM[k]) { const c = map.P(LM[k].lat, LM[k].lon); solid.add(c.x, c.z, rr); }
    for (const p of spotPts) solid.add(p.x, p.z, STAD_R * 2.35);
    // woods: bigger trees in dense stands, out of the neighborhoods, marshes and fields
    for (let i = 0; i < 700000 && trees.length < 100000; i++) { // dense woods: the reference's forests are a nearly continuous canopy
      const x = lerp(pa.x, pb.x, r()), z = lerp(pb.z, pa.z, r());
      if (!onLand(x, z) || sdB(x, z) < 0.035 || nearSpot(x, z, STAD_R * 1.95)) continue; // on the grass, back from the waterline (the islands keep their trees)
      if (r() > wood(x, z)) continue;
      { const fm = clamp01((wood(x, z) - 0.55) / 0.2) * clamp01((NB.fbm(x * 1.6, z * 1.6, 3) - 0.38) / 0.12), farm = (1 - fm) * (1 - townRaw(x, z)) * clamp01((NB.fbm(x * 1.1 + 20, z * 1.1, 3) - 0.47) / 0.08);
        if (farm > 0.4 && r() < 0.9) continue; } // open fields stay open
      if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < o.r * 0.85)) { if (r() > 0.08) continue; } // a few trees among the houses
      const pine = r() < 0.3, s = 0.02 + r() * 0.024;
      if (solid.hit(x, z, s * 0.55)) continue; // ...but never through a house, a street or a road
      trees.push({ x, y: top(x, z) + (pine ? s * 0.95 : s * 0.7), z, s, sy: pine ? s * 2.1 : s * 0.95, ry: r() * 6, c: pine ? PINES[Math.floor(r() * 3)] : leafColor(r, x, z), pine });
    }
    // the woods keep going to the horizon: beyond the town area, all the land the camera can see
    // (out to ~34 km, where the haze takes over) gets forest too, so the map never just stops
    const farTrees = [];
    { const [wx0, wz0, wx1, wz1] = B.wide, a = map.P(wz0, wx0), b2 = map.P(wz1, wx1), WB = { x0: Math.max(a.x, -34), x1: Math.min(b2.x, 34), z0: Math.max(b2.z, -34), z1: Math.min(a.z, 34) };
      const landW = rasterMask(landXY, WB, 0.05, 0), FN = noise2(17), sdW = sdfField(THREE, landXY, WB, 0.03, 3).sd;
      // the ground beyond the town map (the detailed terrain covers the middle, a hair higher): the same
      // distance-field beach all round, grass inland, so the far woods stand on land and nothing is a cliff
      const farY = (x, z) => lerp(WY - 0.012, TYB - 0.003, sstep(-0.03, 0.12, sdW(x, z)));
      { const st = 0.08, GX = Math.round((WB.x1 - WB.x0) / st), GZ = Math.round((WB.z1 - WB.z0) / st), P = [], C = [], I = [], idxOf = new Int32Array((GX + 1) * (GZ + 1)).fill(-1);
        const grassC = new THREE.Color(night ? '#3f4c33' : '#86a64e').convertSRGBToLinear(), sandC = new THREE.Color(night ? '#a89f84' : '#e0d5b0').convertSRGBToLinear(), cc = new THREE.Color();
        for (let j = 0; j <= GZ; j++) for (let i = 0; i <= GX; i++) { const x = WB.x0 + i * st, z = WB.z0 + j * st, d = sdW(x, z); if (d < -0.12) continue;
          idxOf[i + j * (GX + 1)] = P.length / 3; P.push(x, farY(x, z), z); cc.copy(grassC).lerp(sandC, 1 - sstep(0.04, 0.12, d)).multiplyScalar(0.94 + 0.12 * FN.fbm(x * 0.8, z * 0.8, 2)); C.push(cc.r, cc.g, cc.b); }
        const inT = (x, z) => x > TB.x0 + 0.1 && x < TB.x1 - 0.1 && z > TB.z0 + 0.1 && z < TB.z1 - 0.1;
        for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) { const a2 = idxOf[i + j * (GX + 1)], b3 = idxOf[i + 1 + j * (GX + 1)], c3 = idxOf[i + (j + 1) * (GX + 1)], d3 = idxOf[i + 1 + (j + 1) * (GX + 1)];
          if (inT(WB.x0 + (i + 0.5) * st, WB.z0 + (j + 0.5) * st)) continue; if (a2 >= 0 && b3 >= 0 && c3 >= 0) I.push(a2, c3, b3); if (b3 >= 0 && c3 >= 0 && d3 >= 0) I.push(b3, c3, d3); }
        const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); fg.setIndex(I); fg.computeVertexNormals();
        const fm = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: envI })); fm.receiveShadow = true; root.add(fm); }
      for (let i = 0; i < 900000 && farTrees.length < 90000; i++) {
        const x = lerp(WB.x0, WB.x1, r()), z = lerp(WB.z0, WB.z1, r());
        if (x > TB.x0 - 0.2 && x < TB.x1 + 0.2 && z > TB.z0 - 0.2 && z < TB.z1 + 0.2) continue; // the town area has its own trees
        if (landW(x, z) < 0.5 || sdW(x, z) < 0.15 || r() > 0.25 + 0.75 * clamp01((FN.fbm(x * 0.5, z * 0.5, 3) - 0.35) / 0.25)) continue; // on the grass, back from the beach
        const pine = r() < 0.3, sc = 0.03 + r() * 0.03;
        farTrees.push({ x, y: farY(x, z) + (pine ? sc * 0.95 : sc * 0.6), z, s: sc, sy: pine ? sc * 2.1 : sc * 0.95, ry: r() * 6.28, c: pine ? PINES[Math.floor(r() * 3)] : leafColor(r, x, z), pine });
      } }
    const leafMat = foliage(THREE, new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true, envMapIntensity: envI }), false), pineMat = foliage(THREE, new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true, envMapIntensity: envI }), true);
    // Branford's woods toned like the Northeast's (seen from higher up, through more air, its fall colors
    // read deeper and softer): the same rich color, just deeper, the bright yellows and reds most of all
    { const hsl = {}; for (const t of [...trees, ...farTrees]) { const c = new THREE.Color(t.c); c.getHSL(hsl); const warm = !t.pine && (hsl.h < 0.2 || hsl.h > 0.9);
      c.setHSL(hsl.h, Math.min(1, hsl.s * 1.05), hsl.l * (t.pine ? 0.62 : warm ? 0.82 : 0.8)); t.c = c.getStyle(); } } // pines too: they read much lighter here than in the Northeast
    if (night) for (const t of farTrees) t.c = nightLeaf(THREE, t.c); // (the near woods get the same in plantForest)
    scatter(THREE, root, lobeCrown(THREE, 31, 1), leafMat, farTrees.filter((t) => !t.pine), false); // far away: the simple crowns, no shadow casting
    scatter(THREE, root, pineGeo(THREE), pineMat, farTrees.filter((t) => t.pine), false);
    const LODK = opts.lodScale || 1; const forestTick = plantForest(THREE, root, trees, envI, night, 3.4 * LODK, 5.0 * LODK, 0.5, 1000, 0.737); // detailed trees out to ~3.4-5 km from the camera
    scatter(THREE, root, roundBox(THREE, 0.035), facade(THREE, new THREE.MeshStandardMaterial({ roughness: 0.7 }), night), houses, true);
    scatter(THREE, root, roundBox(THREE, 0.15), new THREE.MeshStandardMaterial({ roughness: 0.85 }), chimneys, true);
    scatter(THREE, root, gableRoof(THREE), shingles(THREE, new THREE.MeshStandardMaterial({ roughness: 0.8 })), roofs, true);
    // (lit windows are drawn by the facade shader now)
    // landmarks
    const white = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.6, emissive: night ? 0x2a2a30 : 0 });
    const whiteFac = facade(THREE, white.clone(), night), roofSh = shingles(THREE, new THREE.MeshStandardMaterial({ color: 0x5a5a5a }));
    if (LM.green) { // the green, its three white churches and the town hall
      const c = map.P(LM.green.lat, LM.green.lon);
      const lawn = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.004, 0.16), new THREE.MeshStandardMaterial({ color: night ? 0x2f5a26 : 0x8fca5a, roughness: 0.9 })); lawn.position.set(c.x, top(c.x, c.z) + 0.002, c.z); lawn.receiveShadow = true; root.add(lawn);
      for (const [dx, dz, big] of [[-0.12, -0.1, 0], [0.13, -0.1, 0], [0.0, 0.11, 1]]) {
        const ch = new THREE.Group(), w = big ? 1.3 : 1;
        const body = new THREE.Mesh(roundBox(THREE, 0.06), whiteFac); body.scale.set(0.035 * w, 0.03 * w, 0.06 * w); body.position.y = 0.015 * w;
        const roof = new THREE.Mesh(gableRoof(THREE), roofSh); roof.position.y = 0.04 * w; roof.rotation.y = Math.PI / 2; roof.scale.set(0.0485 * w, 0.02 * w, 0.0285 * w); // ridge along the nave, overhang ~10%
        const tower = new THREE.Mesh(roundBox(THREE, 0.1), whiteFac); tower.scale.set(0.016, 0.045, 0.016); tower.position.set(0, 0.045, 0.026);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.045, 20), white); spire.position.set(0, 0.09, 0.026);
        ch.add(body, roof, tower, spire); ch.traverse((m) => { m.castShadow = true; }); ch.position.set(c.x + dx, top(c.x + dx, c.z + dz) + 0.004, c.z + dz); root.add(ch);
      }
    }
    if (LM.station) { // the station and a Shore Line train on the platform
      const c = map.P(LM.station.lat, LM.station.lon);
      const st = new THREE.Mesh(roundBox(THREE, 0.08), facade(THREE, new THREE.MeshStandardMaterial({ color: 0x8a3b2e, roughness: 0.7 }), night)); st.scale.set(0.06, 0.02, 0.025); st.position.set(c.x, top(c.x, c.z) + 0.01, c.z); st.castShadow = true; root.add(st);
      const sr = new THREE.Mesh(gableRoof(THREE), roofSh); sr.scale.set(0.048, 0.012, 0.022); sr.position.set(c.x, top(c.x, c.z) + 0.026, c.z); sr.castShadow = true; root.add(sr);
      const can = new THREE.Mesh(roundBox(THREE, 0.2), new THREE.MeshStandardMaterial({ color: 0x3a4a3a, roughness: 0.6 })); can.scale.set(0.16, 0.0025, 0.014); can.position.set(c.x - 0.04, top(c.x, c.z) + 0.018, c.z + 0.02); can.rotation.y = -0.18; can.castShadow = true; root.add(can);
      for (let k = 0; k < 5; k++) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.016, 6), white); pl.position.set(c.x - 0.11 + k * 0.035, top(c.x, c.z) + 0.009, c.z + 0.02 + Math.sin(0.18) * (k * 0.035 - 0.07)); root.add(pl); }
      const train = new THREE.Group();
      for (let i = 0; i < 5; i++) { const car = new THREE.Mesh(roundBox(THREE, 0.2).scale(0.05, 0.014, 0.013), facade(THREE, new THREE.MeshStandardMaterial({ color: i ? 0xb8c0c8 : 0xd23c2c, metalness: 0.4, roughness: 0.4 }), night, [0.05, 0.014, 0.013])); car.position.x = i * 0.054; car.castShadow = true; train.add(car); }
      train.position.set(c.x - 0.1, top(c.x - 0.1, c.z + 0.03) + 0.008, c.z + 0.03); train.rotation.y = -0.18; root.add(train);
    }
    const marinas = (LM.marinas || []).concat(LM.branfordPoint ? [] : []);
    const docks = [];
    for (const m of marinas) { // docks with boats tied up
      const c = map.P(m.lat, m.lon);
      for (let k = 0; k < 4; k++) {
        const dock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.004, 0.008), new THREE.MeshStandardMaterial({ color: 0x9a7d58 })); dock.position.set(c.x + (k - 1.5) * 0.004, WY + 0.006, c.z + (k - 1.5) * 0.035); dock.rotation.y = 0.4; root.add(dock);
        for (let b = 0; b < 5; b++) docks.push({ x: c.x - 0.06 + b * 0.03 + (k - 1.5) * 0.004, z: c.z + (k - 1.5) * 0.035 + (b % 2 ? 0.012 : -0.012), ry: 0.4 + Math.PI / 2 });
      }
    }
    const boatHull = hullGeo(THREE, 0.03, 0.01, 0.011);
    scatter(THREE, root, boatHull, new THREE.MeshStandardMaterial({ roughness: 0.4 }), docks.map((d) => ({ ...d, y: WY + 0.007, s: 1, c: r() < 0.7 ? '#ffffff' : '#c9d6e3' })), true);
    if (LM.quarry) { // the Stony Creek quarry: a stepped granite pit
      const c = map.P(LM.quarry.lat, LM.quarry.lon);
      // stepped granite benches ringing a dark green pool, a few cut blocks, and the old derrick
      const y0 = top(c.x, c.z), g = new THREE.Group(), gran = new THREE.MeshStandardMaterial({ color: night ? 0x5a5250 : 0xb3a39c, roughness: 0.92 });
      const prof = [[0.2, 0], [0.188, 0.022], [0.176, 0.03], [0.15, 0.03], [0.142, 0.022], [0.118, 0.022], [0.11, 0.014], [0.088, 0.014], [0.08, 0.007], [0.001, 0.007]].map(([x, y]) => new THREE.Vector2(x, y));
      const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), Object.assign(gran.clone(), { side: THREE.DoubleSide })); bowl.castShadow = bowl.receiveShadow = true;
      const pool = new THREE.Mesh(new THREE.CircleGeometry(0.082, 48), new THREE.MeshStandardMaterial({ color: night ? 0x0d2a2a : 0x2f6b5e, roughness: 0.08 })); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.0095;
      g.add(bowl, pool); const rq = rng(4242);
      for (let k = 0; k < 9; k++) { const a = rq() * Math.PI * 2, rd = k < 5 ? 0.16 : 0.1, b = new THREE.Mesh(roundBox(THREE, 0.15), gran); b.scale.set(0.016 + rq() * 0.01, 0.01, 0.012); b.position.set(Math.cos(a) * rd, k < 5 ? 0.035 : 0.027, Math.sin(a) * rd); b.rotation.y = rq() * 3; b.castShadow = true; g.add(b); }
      const wood = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.8 }), mast = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.13, 8), wood); mast.position.set(0.17, 0.095, -0.02);
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0028, 0.12, 8), wood); boom.position.set(0.12, 0.07, -0.02); boom.rotation.z = -1.05; g.add(mast, boom);
      g.scale.z = 0.72; g.position.set(c.x, y0, c.z); root.add(g);
    }
    // the Thimble Islands ferries: out from the Stony Creek dock, around the islands, and back
    const boats = [];
    if (LM.stonyCreekDock) {
      const d = map.P(LM.stonyCreekDock.lat, LM.stonyCreekDock.lon);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Group();
        const hull = new THREE.Mesh(hullGeo(THREE, 0.05, 0.014, 0.018), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
        const cabin = new THREE.Mesh(roundBox(THREE, 0.25).scale(0.024, 0.012, 0.014), new THREE.MeshStandardMaterial({ color: i === 1 ? 0x2b5c8a : 0x8a2b2b, emissive: night ? 0x7a6030 : 0 })); cabin.position.y = 0.012;
        const wake = wakeMesh(THREE, 0.05, 0.26, night); wake.position.y = -0.006;
        hull.castShadow = cabin.castShadow = true; b.add(hull, cabin, wake); root.add(b);
        // the loop around the islands, tightened (and nudged out to sea) until every point of it is open water
        let cx = d.x + 0.05 + i * 0.04, cz = d.z + 0.55 + i * 0.05, rx = 0.32 + i * 0.08, rz = 0.22;
        const loopOk = () => { for (let k = 0; k < 48; k++) { const a = k / 48 * 6.283, x = cx + Math.cos(a) * rx, z = cz + Math.sin(a) * rz; if (onLand(x, z) || onLand(x + 0.03, z) || onLand(x - 0.03, z) || onLand(x, z + 0.03) || onLand(x, z - 0.03)) return false; } return true; };
        for (let k = 0; k < 14 && !loopOk(); k++) { if (k % 2) { rx *= 0.86; rz *= 0.86; } else cz += 0.12; }
        if (!loopOk()) { root.remove(b); continue; }
        boats.push({ b, kind: 'ferry', cx, cz, rx, rz, ph: i * 2.1, v: 0.16 });
      }
    }
    const wetB = (x, z) => landRawB(x, z) < 0.2 && !onLand(x, z);
    for (let i = 0; i < 44; i++) { // sailboats and motorboats out on the Sound, each on a course that never touches land
      const willSail = r() >= 0.35, v0 = willSail ? 0.04 + r() * 0.04 : 0.1 + r() * 0.08;
      const course = waterCourse(r, wetB, () => { let x, z, k = 0; do { x = lerp(-7, 7, r()); z = lerp(0.4, 4, r()); k++; } while (k < 30 && (onLand(x, z) || (!onLand(x, z - 1.2) && r() < 0.6))); return [x, z]; }, v0, 0.05);
      if (!course) continue;
      const x = course.x0, z = course.z0;
      const b = new THREE.Group(), hull = new THREE.Mesh(hullGeo(THREE, 0.05, 0.012, 0.017), new THREE.MeshStandardMaterial({ color: r() < 0.8 ? 0xffffff : 0x2a4a7a }));
      const sail = new THREE.Mesh(sailGeo(THREE, 0.03, 0.065), new THREE.MeshStandardMaterial({ color: 0xfafafa, emissive: night ? 0x202020 : 0, side: THREE.DoubleSide })); sail.position.y = 0.004;
      const wake = wakeMesh(THREE, 0.05, willSail ? 0.12 : 0.22, night); wake.position.y = -0.005; // motorboats leave a longer wake
      hull.castShadow = sail.castShadow = true; b.add(hull, sail, wake); root.add(b);
      if (!willSail) b.remove(sail);
      boats.push({ b, kind: 'sail', x0: x, z0: z, a: course.a, v: v0 });
    }
    console.log(`[world] branford: ${boats.length} boats on clear courses, ${trees.length} trees so far`);
    // gulls along the shore
    const gulls = [], gullGeo = new THREE.BufferGeometry();
    { const pts = []; for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) { const x0 = sd * k * 0.0022, x1 = sd * (k + 1) * 0.0022, y0 = Math.sin(k / 4 * 1.6) * 0.0016, y1 = Math.sin((k + 1) / 4 * 1.6) * 0.0016; pts.push(x0, y0, 0.0012, x1, y1, 0.0005, x0, y0, -0.0012, x1, y1, 0.0005, x1, y1, -0.0005, x0, y0, -0.0012); }
      gullGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); gullGeo.computeVertexNormals(); } // ~9 m wingspan, gently bent wings (was 40 m, a paper V)
    if (!night) for (let i = 0; i < 40; i++) {
      const gm = new THREE.Mesh(gullGeo, new THREE.MeshStandardMaterial({ color: 0xf4f4f4, side: THREE.DoubleSide })); root.add(gm);
      const near = i % 2 && LM.stonyCreekDock ? map.P(LM.stonyCreekDock.lat, LM.stonyCreekDock.lon) : LM.branfordPoint ? map.P(LM.branfordPoint.lat, LM.branfordPoint.lon) : { x: 0, z: 0 };
      gulls.push({ m: gm, cx: near.x + (r() - 0.5) * 0.8, cz: near.z + 0.2 + r() * 0.4, R: 0.12 + r() * 0.18, h: 0.18 + r() * 0.25, v: 0.5 + r() * 0.4, ph: r() * 6.28 });
    }
    // stars at night
    if (night) {
      const pos = []; for (let i = 0; i < 1500; i++) { const th = r() * Math.PI * 2, ph = r() * 0.45 + 0.08; pos.push(Math.cos(th) * Math.cos(ph) * 60, Math.sin(ph) * 60, Math.sin(th) * Math.cos(ph) * 60); }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ map: softDot(THREE), color: new THREE.Color(2.2, 2.2, 2.3), size: 0.2, transparent: true, depthWrite: false, fog: false, toneMapped: false })));
    }
    // light
    if (night) {
      scene.add(new THREE.HemisphereLight(0x6680c4, 0x161b28, 0.6));
      const moon = new THREE.DirectionalLight(0xaec6ff, 1.05); moon.position.set(6, 9, -4); moon.castShadow = true; moon.shadow.mapSize.set(4096, 4096);  Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 0.5, far: 30 }); moon.shadow.bias = -0.0004; scene.add(moon);
    } else {
      scene.add(new THREE.HemisphereLight(0xbcd6ff, 0x5a6238, 1.0));
      const sun = new THREE.DirectionalLight(0xfff0da, 2.5); sun.position.set(-7, 8.5, 5); sun.target.position.set(0, 0, -1);
      sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 0.5, far: 30 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.008;
      scene.add(sun, sun.target);
    }
    // stadiums + emblems
    const rigs = new Map(), SIZE = 0.16, R = STAD_R;
    for (const p of spotPts) {
      const g = emblems.get(p.id); if (!g) continue;
      const st = stadium(THREE, g.userData.team, R, night); st.g.position.set(p.x, top(p.x, p.z), p.z); root.add(st.g);
      rigs.set(p.id, { g, st, at: { x: p.x, y: top(p.x, p.z), z: p.z }, size: SIZE, hover: R * 0.75, water: !onLand(p.x, p.z + 0.3) });
    }
    // searchlights out round the edges (night only)
    const brSl = night ? citySearchlights(THREE, root, [[41.457, -72.823, 0.2], [41.39, -72.86, -0.15], [41.289, -72.682, 0.25], [41.28, -72.6, -0.2], [41.43, -72.7, 0.1]].map(([la, lo, tl]) => { const c = map.P(la, lo); return { x: c.x, y: top(c.x, c.z) + 0.02, z: c.z, fan: 1, tilt: tl }; }), 2.6, 0.24) : () => {}; // (a few single beams out round the edges)
    const tick = (s) => {
      brSl(s); waterN.offset.set(s * 0.012, s * 0.007); seaTick(s);
      if (carMesh) { const q = new THREE.Object3D(); cars.forEach((c, i) => { const p = c.ln.at(c.d0 + c.dir * c.v * s * 0.5); { const cx = p.x + Math.cos(p.a) * 0.012 * c.dir, cz = p.z - Math.sin(p.a) * 0.012 * c.dir; q.position.set(cx, top(cx, cz) + 0.0068, cz); } q.rotation.set(0, p.a + Math.PI / 2, 0); q.updateMatrix(); carMesh.setMatrixAt(i, q.matrix); }); carMesh.instanceMatrix.needsUpdate = true; }
      for (const bt of boats) {
        if (bt.kind === 'ferry') { const a = bt.ph + s * bt.v; bt.b.position.set(bt.cx + Math.cos(a) * bt.rx, WY + 0.01, bt.cz + Math.sin(a) * bt.rz); bt.b.rotation.y = -a - Math.PI; }
        else { const d = s * bt.v; bt.b.position.set(bt.x0 + Math.cos(bt.a) * d, WY + 0.008, bt.z0 - Math.sin(bt.a) * d); bt.b.rotation.y = bt.a; }
      }
      for (const gl of gulls) { const a = gl.ph + s * gl.v; gl.m.position.set(gl.cx + Math.cos(a) * gl.R, gl.h + Math.sin(s * 2 + gl.ph) * 0.01, gl.cz + Math.sin(a) * gl.R * 0.6); gl.m.rotation.set(0, -a, Math.sin(s * 9 + gl.ph) * 0.4); }
      for (const [, rg] of rigs) rg.st.wave(s);
    };
    // a diorama base for the finale, when this whole model rises out of the Sound
    const base = new THREE.Mesh(new THREE.BoxGeometry(17, 0.4, 10), [sand, sand, new THREE.MeshStandardMaterial({ color: night ? 0x0a1f3a : 0x2a6e9c, roughness: 0.15, metalness: 0.1 }), sand, sand, sand]);
    base.position.set(0.3, -0.2, -0.6); base.visible = false; root.add(base);
    const flyB = geese(THREE, root, rng(55), 5, { x: [-4, 4], y: [0.5, 1.1], z: [-3, 3] }, 0.012, night);
    const smoke = chimneySmoke(THREE, root, houses.filter((h, i) => i % 23 === 0).slice(0, 14).map((h, i) => ({ x: h.x, y: h.y + h.sy * 0.7, z: h.z, seed: i * 0.137 })), 0.012, night);
    const clouds = cloudLayer(THREE, root, rng(77), 16, { x: [-6, 6], y: [2.3, 4.2], z: [-5, 7], s: [0.8, 1.8] }, night);
    const canB = canopy(trees, 0.06); return { water, terrainAt: top, groundAt: (x, z) => Math.max(top(x, z), canB(x, z)), clearance: 0.075, scene, root, map, rigs, tick: (s, cam) => { tick(s); clouds(s, cam); flyB(s); smoke(s); forestTick(cam); if (cam) for (const gl of gulls) gl.m.visible = gl.m.position.distanceTo(cam) > 0.18; }, P: map.P, size: SIZE, night, onLand, insetHide, base };
  }

  // ------------------------------------------------------------------ Northeast
  function buildNortheast(THREE, opts, env, emblems) {
    const N = opts.geo.northeast, night = opts.night, r = rng(19);
    const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
    scene.environment = env;
    scene.background = night ? skyTex(THREE, [[0, '#02050f'], [0.28, '#071230'], [0.42, '#13245a'], [0.475, '#2c3870'], [0.5, '#1c2a4e'], [1, '#1c2a4e']]) : skyTex(THREE, [[0, '#6aa3e6'], [0.22, '#8cbcee'], [0.4, '#bcd9f2'], [0.5, '#d6e6f3'], [1, '#dce9f4']]);
    scene.fog = night ? new THREE.Fog(0x1c2a4e, 24, 75) : new THREE.Fog(0xcfe0f0, 28, 95);
    const map = makeMap(THREE, { lat: 42.3, lon: -73.6, k: 25 }); // 1 unit = 25 km
    const waterN = waterNormal(THREE, 5); waterN.repeat.set(48, 48);
    // (tiled for exact depth: see the Branford sea)
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600, 800, 800), new THREE.MeshStandardMaterial({ color: night ? 0x08192f : 0x2672a8, roughness: night ? 0.42 : 0.08, metalness: 0.0, normalMap: waterN, normalScale: night ? new THREE.Vector2(0.05, 0.05) : new THREE.Vector2(0.5, 0.5), envMapIntensity: night ? 0.3 : 0.35 }));
    water.rotation.x = -Math.PI / 2; water.receiveShadow = true; root.add(water);
    const sand = new THREE.MeshStandardMaterial({ color: night ? 0x5d5644 : 0xcdb586, roughness: 0.9 });
    const far = noiseTex(THREE, night ? '#25311f' : '#7f8a58', 0.1, 512, 21); far.repeat.set(0.25, 0.25);
    const envI = night ? 0.25 : 1;
    if (false) (N.shallows || []).forEach((band, i) => root.add(map.extrude(band, 0.002, layer(new THREE.MeshStandardMaterial({ color: night ? 0x2a5f80 : 0x63c6d8, transparent: true, opacity: night ? 0.12 : 0.2, roughness: 0.15, depthWrite: false }), 1 + i), 0.004 + i * 0.002)));
    // The beach slope is a narrow bevel (~1.7 km). It was 7.5 km: the bevel first shrinks the shape
    // by that much, so thin land (Long Island, Cape Cod, the CT peninsulas) collapsed into broken
    // slabs floating on the water, with the state plates left hanging over the sea. Same top height.
    // (no beveled land plate: its cliff, sand rim and the terrain's stepped edge on top were the coast's odd geometry)
    const seaTick = shoreWater(THREE, water.material, (N.coast || N.land).map((p) => p.map(map.ringXY)), { x0: -34, x1: 30, z0: -28, z1: 22 }, 0.016, { field: sdfField(THREE, (N.coast || N.land).map((p) => p.map(map.ringXY)), { x0: -34, x1: 30, z0: -28, z1: 22 }, 0.025), dFar: 0.42, near: 5, far: 22, deep: night ? '#0c2646' : '#2d6c9a', shallow: night ? '#1a4a68' : '#5cadbc', foam: night ? 0.2 : 0.75, ripple: 0.25 });
    const tones = { CT: '#86a64e', RI: '#90aa55', MA: '#80a44d', VT: '#749647', NH: '#7e9c4d', ME: '#6c9048', NY: '#8ca955', PA: '#82a250', NJ: '#8eac56' }; // CT = Branford's own grass
    const stXY = [], borderLines = [];
    for (const [k, polys] of Object.entries(N.states)) {
      const t = noiseTex(THREE, night ? new THREE.Color(tones[k] || '#8fae55').multiplyScalar(0.4).getStyle() : tones[k] || '#8fae55', 0.09, 256, k.charCodeAt(0) * 7 + k.charCodeAt(1)); t.repeat.set(0.3, 0.3);
      // (state colors come from the terrain's paint now -- the old flat state plates hung over the new beaches)
      borderLines.push(polys.map((p) => p[0])); if (false) root.add(map.ribbon(polys.map((p) => p[0]), 0.114, 0.05, layer(new THREE.MeshBasicMaterial({ color: night ? 0x9fd8ff : 0xffffff, transparent: true, opacity: night ? 0.55 : 0.8 }), 4)));
      stXY.push(...polys.map((p) => p.map(map.ringXY)));
    }
    const landXY = N.land.map((p) => p.map(map.ringXY));
    const top = (x, z) => (map.inPolys(stXY, x, z) ? 0.112 : map.inPolys(landXY, x, z) ? 0.11 : 0);
    const STAD_R = 0.32;
    const spotPts = layoutSpots(opts.northeast.spots, map.P, (x, z) => top(x, z) >= 0.112, STAD_R, 2.5); // (props stand on land too, not down the beach)
    const nearSpot = (x, z, d) => spotPts.some((p) => Math.hypot(p.x - x, p.z - z) < d);
    // ---- terrain: rolling hills everywhere inland and real ranges (White Mountains, Greens,
    // Adirondacks, Catskills, the Appalachian ridges, Berkshires, Maine's highlands) rising out
    // of them -- exaggerated like a tabletop model. Flat at the coast and under each stadium.
    // One mesh, vertex-colored by state, height and slope; everything else sits on it.
    const BOX = { x0: -32, x1: 28, z0: -26, z1: 20 };
    const landRaw = rasterMask([...stXY, ...landXY, ...(N.coast || []).map((p) => p.map(map.ringXY))], BOX, 0.05, 0);
    const landSoft = rasterMask([...stXY, ...landXY, ...(N.coast || []).map((p) => p.map(map.ringXY))], BOX, 0.05, 14);
    const NZ = noise2(3);
    const RANGES = [[44.2, -71.4, 0.9, 0.6, 1], [44.0, -72.85, 0.35, 1.3, 0.75], [44.1, -74.2, 1.0, 0.8, 0.85], [42.15, -74.3, 0.5, 0.35, 0.6], [41.2, -76.8, 1.8, 0.7, 0.55], [40.8, -78.3, 1.4, 0.6, 0.6], [45.2, -69.6, 1.3, 0.9, 0.6], [42.5, -73.2, 0.35, 0.7, 0.45]]
      .map(([la, lo, sx, sy, k]) => { const c = map.P(la, lo); return { x: c.x, z: c.z, rx: sx * map.kx / 2, rz: sy * map.kz / 2, k }; });
    const Hraw = (x, z) => {
      let m = 0; for (const R of RANGES) { const e = Math.exp(-(((x - R.x) / R.rx) ** 2 + ((z - R.z) / R.rz) ** 2) * 1.4); if (e > 0.01) m += e * R.k; }
      const roll = 0.2 * Math.pow(NZ.fbm(x * 0.55, z * 0.55, 5), 1.4);
      // the reference's eastern mountains: broad, rounded, forested ridges with folds down their sides --
      // not spikes (ridged noise to a power made alien pinnacles). Ridge lines follow a noise contour,
      // rounded over the crest; finer folds and gullies on top
      const n1 = NZ.fbm(x * 0.62 + 5, z * 0.62, 5), rr = 1 - Math.abs(2 * n1 - 1), ridge = rr * rr * (3 - 2 * rr);
      const folds = NZ.fbm(x * 2.4 + 11, z * 2.4, 4), gully = 1 - Math.abs(2 * NZ.n(x * 3.1, z * 3.1) - 1);
      return roll + Math.min(1.2, m) * (0.08 + 0.42 * Math.pow(ridge, 1.3) + 0.09 * folds + 0.04 * gully);
    };
    const rawN = (x, z) => { const ms = landSoft(x, z); return ms <= 0.001 ? 0 : Hraw(x, z) * ms * ms; };
    const ringN = spotPts.map((p) => { let a = 0; for (let k = 0; k < 24; k++) a += rawN(p.x + Math.cos(k / 24 * 6.283) * 1.3, p.z + Math.sin(k / 24 * 6.283) * 1.3); return a / 24 * 0.9; });
    const padN = spotPts.map((p) => { let a = 0, n = 0; spotPts.forEach((q, k) => { if (Math.hypot(q.x - p.x, q.z - p.z) < 4.5) { a += ringN[k]; n++; } }); return a / n; });
    // (stadiums on level ground at the height of the land around their group, blended in over ~2 km)
    const Hgt0 = (x, z) => { const r = rawN(x, z); let W = 0, sw = 0, sh = 0;
      spotPts.forEach((p, k) => { const u = clamp01((Math.hypot(p.x - x, p.z - z) - 0.6) / 1.6), wk = 1 - u * u * (3 - 2 * u); if (wk > 0) { W = Math.max(W, wk); sw += wk; sh += wk * padN[k]; } });
      return W <= 0 ? r : lerp(r, sh / sw, W); };
    const forest = (x, z) => 0.55 + 0.25 * Math.sin(x * 0.7 + Math.sin(z * 0.5)) + 0.2 * Math.sin(z * 0.9 + Math.cos(x * 0.4));
    const TY = 0.114; // the terrain's base: just above the state plates
    { let mx = 0, sum = 0, n = 0, on = 0; for (let x = -30; x < 26; x += 0.5) for (let z = -24; z < 18; z += 0.5) { const h = Hgt0(x, z); if (landRaw(x, z) > 0.5) { on++; sum += h; mx = Math.max(mx, h); } n++; }
      console.log(`[world] terrain: land ${on}/${n} samples, mean height ${(sum / Math.max(1, on)).toFixed(3)}, max ${mx.toFixed(3)}, soft@Albany ${landSoft(map.P(42.65, -73.75).x, map.P(42.65, -73.75).z).toFixed(2)}`); }
    // the shore is the terrain itself, sloping smoothly under the sea (see Branford's shoreB)
    const sstepN = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const coastXY = (N.coast || []).map((p) => p.map(map.ringXY)), fieldN = sdfField(THREE, [...stXY, ...landXY, ...coastXY], BOX, 0.02), sdN = fieldN.sd; // (the coast outline covers a few bits the state and land outlines miss)
    // the cities (lat, lon, towers, height, spread) -- listed up here: the highways route round their skylines
    const CITIES = [[42.357, -71.06, 60, 1.3, 0.6], [40.75, -73.99, 110, 2.2, 0.9], [41.76, -72.68, 18, 0.6, 0.35], [39.95, -75.16, 50, 1.4, 0.6], [43.66, -70.26, 12, 0.4, 0.3], [42.1, -72.59, 10, 0.5, 0.35], [41.82, -71.41, 12, 0.6, 0.35], [42.65, -73.75, 8, 0.4, 0.3], [43.07, -70.76, 6, 0.3, 0.25], [41.31, -72.92, 10, 0.35, 0.3], [40.79, -77.86, 6, 0.25, 0.25]];
    const cityRings = CITIES.map(([la, lo, , , sp]) => { const c = map.P(la, lo); return { x: c.x, z: c.z, r: sp * 0.71 + 0.2 }; });
    for (const p of spotPts) cityRings.push({ x: p.x, z: p.z, r: STAD_R * 2.0 }); // (and round each stadium with its props and band, ~1.5 R, and a margin)
    // highways with traffic: I-95 along the coast, I-90 across Massachusetts and New York, I-91 up the Connecticut River, I-80 across PA
    const HWY = [[[40.73, -74.17], [40.95, -73.86], [41.05, -73.54], [41.18, -73.19], [41.31, -72.92], [41.32, -72.08], [41.42, -71.9], [41.8, -71.41], [42.23, -71.17], [42.53, -70.95], [42.87, -70.87], [43.08, -70.76], [43.66, -70.27], [44.08, -69.97], [44.8, -68.78]],
      [[42.36, -71.06], [42.27, -71.8], [42.14, -72.55], [42.29, -73.25], [42.65, -73.75], [43.05, -76.15], [43.15, -77.61], [42.89, -78.88]],
      [[41.31, -72.92], [41.76, -72.68], [42.1, -72.59], [42.6, -72.55], [43.12, -72.45], [43.64, -72.32], [44.43, -72.0]],
      [[40.92, -74.17], [40.98, -75.2], [41.13, -76.13], [41.05, -77.6], [41.0, -78.6], [41.0, -80.4]],
      [[40.73, -74.17], [40.22, -74.76], [39.95, -75.16]]];
    // ...and the highways bend round the cities instead of running through the towers: densified, any
    // stretch inside a skyline pushed out to its edge, then eased so the detour is a smooth curve
    { const toLL = (x, z) => [42.3 - z / map.kz, x / map.kx - 73.6]; // (the map's projection, inverted: [lat, lon])
      for (let li = 0; li < HWY.length; li++) {
        let pts = []; const ll = HWY[li].map(([la, lo]) => map.P(la, lo));
        for (let k = 0; k < ll.length - 1; k++) { const A = ll[k], B = ll[k + 1], n = Math.max(1, Math.ceil(Math.hypot(B.x - A.x, B.z - A.z) / 0.05)); for (let j = 0; j < n; j++) pts.push({ x: A.x + (B.x - A.x) * j / n, z: A.z + (B.z - A.z) * j / n }); }
        pts.push(ll[ll.length - 1]);
        const INL = 0.27; // (how far inland of the beach a highway stays: ~7 km, clear of the whole shore slope -- nearer, it dipped toward the sand)
        // round a city or stadium the road doesn't circle it: it shifts sideways -- across its own line, to the side it
        // already passes on (or inland, if it runs straight at it) -- just far enough to clear it; the smoothing then
        // blends neighbouring shifts into one gentle bypass that keeps running parallel to the coast
        const push = () => { for (let k = 0; k < pts.length; k++) { const p = pts[k];
          for (const c of cityRings) { const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz >= c.r * c.r) continue;
            const A = pts[Math.max(0, k - 1)], B = pts[Math.min(pts.length - 1, k + 1)]; let tx = B.x - A.x, tz = B.z - A.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
            const nx = -tz, nz = tx, along = dx * tx + dz * tz, side = dx * nx + dz * nz, half = Math.sqrt(Math.max(0, c.r * c.r - along * along));
            let sg = Math.sign(side); if (Math.abs(side) < c.r * 0.15) sg = sdN(p.x + nx * 0.3, p.z + nz * 0.3) >= sdN(p.x - nx * 0.3, p.z - nz * 0.3) ? 1 : -1;
            const shift = sg * half - side; p.x += nx * shift; p.z += nz * shift; }
          // never down onto the beach or into the water: step up the shore's slope until well inland
          for (let t = 0; t < 30 && sdN(p.x, p.z) < INL; t++) { const e = 0.02, gx = sdN(p.x + e, p.z) - sdN(p.x - e, p.z), gz = sdN(p.x, p.z + e) - sdN(p.x, p.z - e), gl = Math.hypot(gx, gz) || 1; p.x += gx / gl * 0.04; p.z += gz / gl * 0.04; } } };
        push(); for (let it = 0; it < 90; it++) { const q = pts.map((p) => ({ x: p.x, z: p.z })); for (let k = 1; k < pts.length - 1; k++) { pts[k].x = (q[k - 1].x + 2 * q[k].x + q[k + 1].x) / 4; pts[k].z = (q[k - 1].z + 2 * q[k].z + q[k + 1].z) / 4; } push(); }
        // knots out: where the inland push and the smoothing fought, the line could double back on itself for a
        // moment -- drawn as a road, a widened striped patch with the cars off its edge. Drop any point the line
        // turns sharply at, then ease it once more.
        for (let it = 0; it < 10; it++) { const q = pts.map((p) => ({ x: p.x, z: p.z })); for (let k = 1; k < pts.length - 1; k++) { pts[k].x = (q[k - 1].x + 2 * q[k].x + q[k + 1].x) / 4; pts[k].z = (q[k - 1].z + 2 * q[k].z + q[k + 1].z) / 4; } push(); } // (ending on the rules: off the shore slope, round the cities)
        for (let pass = 0; pass < 6; pass++) { const keep = [pts[0]]; for (let k = 1; k < pts.length - 1; k++) { const a = keep[keep.length - 1], b = pts[k], c = pts[k + 1];
            const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z, cs = (ux * vx + uz * vz) / ((Math.hypot(ux, uz) * Math.hypot(vx, vz)) || 1);
            if (cs > 0.6 && Math.hypot(ux, uz) > 0.01) keep.push(b); } keep.push(pts[pts.length - 1]); pts = keep; }
        HWY[li] = pts.map((p) => toLL(p.x, p.z)); }
      // junctions: a highway that set off from another (I-91 from I-95 at New Haven, I-90 at Boston, the Turnpike and
      // I-80 near New York) was rerouted on its own, so its end no longer met the other road -- a stub jutting off.
      // Each such end is pinned onto the other highway's new line, and the last stretch eased into it.
      const XY = HWY.map((l) => l.map(([la, lo]) => map.P(la, lo)));
      for (let li = 0; li < HWY.length; li++) for (const end of [0, 1]) {
        let pts = XY[li]; const P = end ? pts[pts.length - 1] : pts[0], others = XY.filter((_, lj) => lj !== li).flat();
        const near = (p, d) => others.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < d);
        if (!near(P, 0.9)) continue; // (a true end, not a junction)
        // drop the stretch that lies on top of the other road (it ran alongside as one wide double road), then join
        // straight onto the nearest point of the other road from where the branch leaves it
        if (end) pts.reverse(); let k = 0; while (k < pts.length - 2 && near(pts[k], 0.09)) k++;
        pts = pts.slice(k); const F = pts[0]; let best = null, bd = 1e9; for (const q of others) { const d = Math.hypot(q.x - F.x, q.z - F.z); if (d < bd) { bd = d; best = q; } }
        if (best && bd < 0.9) pts.unshift({ x: best.x, z: best.z }); if (end) pts.reverse(); XY[li] = pts; }
      for (let li = 0; li < HWY.length; li++) HWY[li] = XY[li].map((p) => toLL(p.x, p.z)); }
    // the road bed: each highway gets an easy grade -- its ground height smoothed along it -- and the land is cut
    // and filled to that level along the way, so the road runs flat instead of bucking over every rise. Where a
    // ridge stands well above the grade, the highway goes through it in a tunnel instead.
    const ROADP = [], RH = new Map(), RC = 0.25, TUN = 0.07;
    for (const l of HWY) { const pts = l.map(([la, lo]) => { const c = map.P(la, lo); return { x: c.x, z: c.z, h0: Hgt0(c.x, c.z) }; });
      let hs = pts.map((p) => p.h0); for (let it = 0; it < 120; it++) { const q = hs.slice(); for (let k = 1; k < hs.length - 1; k++) hs[k] = (q[k - 1] + 2 * q[k] + q[k + 1]) / 4; }
      const tun = pts.map((p, k) => p.h0 - hs[k] > TUN); const t2 = tun.slice(); for (let k = 0; k < tun.length; k++) if (tun[k]) for (let j = -2; j <= 2; j++) if (k + j >= 0 && k + j < tun.length) t2[k + j] = true; // (portals a little way out)
      pts.forEach((p, k) => { p.hs = hs[k]; p.tun = t2[k]; ROADP.push(p); const key = Math.floor(p.x / RC) + ':' + Math.floor(p.z / RC); (RH.get(key) || RH.set(key, []).get(key)).push(p); });
      l.bed = pts; }
    { let tn = 0, cut = 0; for (const l of HWY) l.bed.forEach((p, k) => { if (p.tun && (k === 0 || !l.bed[k - 1].tun)) tn++; if (!p.tun) cut = Math.max(cut, Math.abs(p.h0 - p.hs)); }); console.log(`[world] highways: ${tn} tunnels, deepest cut/fill ${cut.toFixed(3)}`); }
    const nearRoad = (x, z, maxd) => { const cx = Math.floor(x / RC), cz = Math.floor(z / RC); let best = null, bd = maxd; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = RH.get((cx + i) + ':' + (cz + j)); if (a) for (const p of a) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } } return best ? { p: best, d: bd } : null; };
    const Hgt = (x, z) => { const b = Hgt0(x, z), q = nearRoad(x, z, 0.3); if (!q || q.p.tun) return b; const w = 1 - sstepN(0.06, 0.3, q.d); return b + (q.p.hs - b) * w; };
    const shoreN = (x, z) => lerp(-0.03, TY, sstepN(-0.04, 0.16, sdN(x, z))); // ~4 km of beach at the true coastline
    // the hills fade out before the beach: the land's cut edge (on the terrain grid, stair-stepped) must stay under the
    // water, or it pokes up through the sea as a row of sawtooth teeth
    const hillAt = (x, z) => Hgt(x, z) * sstepN(0.02, 0.2, sdN(x, z));
    const ground = (x, z) => (sdN(x, z) > -0.1 ? shoreN(x, z) + hillAt(x, z) : 0);
    {
      const NX = 860, NZc = 660, hgrid = new Float32Array((NX + 1) * (NZc + 1)), W = BOX.x1 - BOX.x0, D = BOX.z1 - BOX.z0, pos = new Float32Array((NX + 1) * (NZc + 1) * 3), col = new Float32Array((NX + 1) * (NZc + 1) * 3), uv = new Float32Array((NX + 1) * (NZc + 1) * 2), on = new Uint8Array((NX + 1) * (NZc + 1));
      // state colors (and the land beyond the states), from a raster of the state shapes
      const tcv = document.createElement('canvas'); tcv.width = 1200; tcv.height = 920; const tg = tcv.getContext('2d');
      tg.fillStyle = night ? '#25311f' : '#7f8a58'; tg.fillRect(0, 0, 1200, 920);
      for (const [k, polys] of Object.entries(N.states)) { tg.fillStyle = tones[k] || '#8fae55'; tg.beginPath(); for (const poly of polys) for (const ring of poly.map(map.ringXY)) ring.forEach(([x, n], i) => { const X = (x - BOX.x0) / 0.05, Y = (-n - BOX.z0) / 0.05; if (i) tg.lineTo(X, Y); else tg.moveTo(X, Y); }); tg.fill('evenodd'); }
      tg.filter = 'blur(3px)'; tg.drawImage(tcv, 0, 0); const td = tg.getImageData(0, 0, 1200, 920).data;
      const tone = (x, z) => { const i = Math.max(0, Math.min(1199, Math.floor((x - BOX.x0) / 0.05))), j = Math.max(0, Math.min(919, Math.floor((z - BOX.z0) / 0.05))), o = (j * 1200 + i) * 4; return [td[o] / 255, td[o + 1] / 255, td[o + 2] / 255]; };
      const CANOPY = ['#6a9a3a', '#c8862e', '#d0652c', '#e0a03a', '#e8c14a', '#b84a2a', '#7fa83f', '#d98a32'].map((h) => new THREE.Color(h).convertSRGBToLinear());
      const fc = new THREE.Color(), HEDGE = new THREE.Color('#3f5a2a').convertSRGBToLinear();
      const BEACH = new THREE.Color(night ? '#a89f84' : '#e0d5b0').convertSRGBToLinear(), russet = new THREE.Color('#a8682e'), gold = new THREE.Color('#c9a043'), rock = new THREE.Color('#8b8a7a'), deep = new THREE.Color('#4f6e3a'); if (!night) for (const k of [russet, gold, rock, deep]) k.convertSRGBToLinear(); const _dl = 0, c = new THREE.Color(), t = new THREE.Color();
      let v = 0;
      for (let j = 0; j <= NZc; j++) for (let i = 0; i <= NX; i++, v++) {
        const x = BOX.x0 + W * i / NX, z = BOX.z0 + D * j / NZc, h = Hgt(x, z);
        pos[v * 3] = x; pos[v * 3 + 1] = shoreN(x, z) + h * sstepN(0.02, 0.2, sdN(x, z)); pos[v * 3 + 2] = z; uv[v * 2] = i / NX; uv[v * 2 + 1] = j / NZc; on[v] = sdN(x, z) > -0.1 ? 1 : 0;
        hgrid[v] = h; col[v * 3] = col[v * 3 + 1] = col[v * 3 + 2] = 1;
      }
      const colorAt = (x, z, h, c) => {
        const [r0, g0, b0] = tone(x, z); c.setRGB(r0, g0, b0).convertSRGBToLinear(); if (!night) c.convertSRGBToLinear(); // (by day, converted the same way as Branford's ground colors, so the same green renders the same)
        // fall on the hillsides: russet and gold woods mid-slope, darker evergreen low, rock up top
        const hk = clamp01(h / 0.55), patch = NZ.fbm(x * 1.7, z * 1.7, 3);
        c.lerp(deep, clamp01(hk * 1.6) * 0.45).lerp(patch > 0.62 ? russet : deep, clamp01(hk * 1.2) * 0.12).lerp(rock, clamp01((hk - 0.85) * 4) * 0.35); // green and wooded up the ridges; only the very tops go a little bare
        // the woods themselves, painted on the ground under the 3D trees: a mottled fall canopy
        // (russet, gold, orange, the last greens) wherever the forest stands are
        const fm = clamp01((NZ.fbm(x * 0.9, z * 0.9, 3) - 0.4) / 0.12) * clamp01(forest(x, z)) * (1 - clamp01((h - 0.9) / 0.3));
        if (fm > 0.02) { const q = NZ.fbm(x * 9, z * 9, 3), cc = CANOPY[Math.min(CANOPY.length - 1, Math.floor(q * q * CANOPY.length * 1.6))]; c.lerp(cc, fm * 0.12); }
        // farm country between the woods: low, open land in a patchwork of fields
        const farm = (1 - fm) * (1 - clamp01((h - 0.18) / 0.15)) * clamp01((NZ.fbm(x * 0.6 + 40, z * 0.6, 3) - 0.53) / 0.08); // (farm country in the valleys only: New England is mostly woods)
        c.farm = farm; // fields: drawn by the terrain shader (fieldShader)
        if (night) { const L = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; c.setRGB(c.r + (L - c.r) * 0.35, c.g + (L - c.g) * 0.35, c.b + (L - c.b) * 0.35).multiplyScalar(0.55); } // (night: the ground as muted as the woods)
        { const bs = 1 - sstepN(0.04, 0.12, sdN(x, z)); if (bs > 0) { c.lerp(BEACH, bs); c.farm = (c.farm || 0) * (1 - bs); } } // sand where the land meets the sea
        c.multiplyScalar(0.93 + 0.18 * NZ.fbm(x * 5, z * 5, 2) + 0.04 * (NZ.n(x * 10, z * 10) - 0.5)); if (night) c.multiplyScalar(0.72); // (same variation as Branford's ground)
      };
      const paint = paintGround(THREE, BOX, 4096, { NX, NZ: NZc, h: hgrid }, colorAt);
      const idx = [];
      for (let j = 0; j < NZc; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, cc = a + NX + 1, d = cc + 1; if (on[a] && on[b] && on[cc]) idx.push(a, cc, b); if (on[b] && on[cc] && on[d]) idx.push(b, cc, d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const terrMat = new THREE.MeshStandardMaterial({ map: paint, roughness: 0.95, envMapIntensity: envI }); fieldShader(THREE, terrMat, paint.userData.farm, 0.2, night);
      const terr = new THREE.Mesh(g, terrMat); terr.receiveShadow = true; terr.castShadow = true; root.add(terr);
      // land past the edge of the modeled map, out to the horizon wherever there really is land (Quebec,
      // Ontario, the Midwest...), so the far distance isn't open sea: plain grass with simple low-poly woods
      // on it (the main forest's own far-off crowns and pines, its colors and material), thinning and
      // growing with distance so it still reads as forest from afar. The real Atlantic stays water.
      { const lonAt = (x) => x / map.kx + (-73.6), latAt = (z) => 42.3 - z / map.kz; // (inverse of the map's projection)
        const a = map.P(56, -95), b = map.P(30, -55), EB = { x0: a.x, x1: b.x, z0: a.z, z1: b.z };
        const farLand = rasterMask([...stXY, ...landXY, ...coastXY], EB, 0.25, 2);
        const isLand = (x, z) => { if (x > EB.x0 + 1 && x < EB.x1 - 1 && z > EB.z0 + 1 && z < EB.z1 - 1) return farLand(x, z); const lo = lonAt(x), la = latAt(z); return (lo > -80 && la < 40) || lo > -60 ? 0 : 1; };
        const inBox = (x, z) => x > BOX.x0 + 0.5 && x < BOX.x1 - 0.5 && z > BOX.z0 + 0.5 && z < BOX.z1 - 0.5;
        const g0 = new THREE.Color(night ? '#2a3a22' : '#86a64e').convertSRGBToLinear(), cc = new THREE.Color();
        const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: envI });
        const build = (X0, X1, Z0, Z1, ST, skip) => { const nx = Math.ceil((X1 - X0) / ST), nz = Math.ceil((Z1 - Z0) / ST), vid = new Int32Array((nx + 1) * (nz + 1)).fill(-1), fp = [], fc = [], fi = [];
          const vtx = (i, j) => { const k = j * (nx + 1) + i; if (vid[k] >= 0) return vid[k]; const x = X0 + i * ST, z = Z0 + j * ST, m = clamp01((isLand(x, z) - 0.35) / 0.3);
            fp.push(x, TY - 0.006 - (1 - m) * 0.08, z); const t = NZ.fbm(x * 0.3 + 7, z * 0.3, 3); cc.copy(g0).multiplyScalar(0.85 + 0.3 * t); fc.push(cc.r, cc.g, cc.b);
            return (vid[k] = fp.length / 3 - 1); };
          for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = X0 + (i + 0.5) * ST, z = Z0 + (j + 0.5) * ST; if (skip(x, z) || isLand(x, z) < 0.25) continue;
            const v00 = vtx(i, j), v10 = vtx(i + 1, j), v01 = vtx(i, j + 1), v11 = vtx(i + 1, j + 1); fi.push(v00, v01, v10, v10, v01, v11); }
          const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3)); fg.setIndex(fi); fg.computeVertexNormals();
          const m = new THREE.Mesh(fg, farMat); m.receiveShadow = true; root.add(m); return fi.length / 3; };
        const t1 = build(EB.x0, EB.x1, EB.z0, EB.z1, 0.6, inBox), t2 = build(-300, 300, -300, 300, 4, (x, z) => x > EB.x0 && x < EB.x1 && z > EB.z0 && z < EB.z1);
        // the woods: as thick as the real forest at the seam, then sparser and bigger trees with distance (k)
        const fr = rng(4242), farTrees = [], DMAX = 80;
        for (let cz = BOX.z0 - DMAX; cz < BOX.z1 + DMAX; cz += 1) for (let cx = BOX.x0 - DMAX; cx < BOX.x1 + DMAX; cx += 1) {
          const d = Math.max(BOX.x0 - (cx + 0.5), cx + 0.5 - BOX.x1, BOX.z0 - (cz + 0.5), cz + 0.5 - BOX.z1); if (d < -0.5) continue;
          const k = 1 + Math.max(0, d) / 6, n = 80 / (k * k), cnt = Math.floor(n + fr());
          for (let q = 0; q < cnt; q++) { const x = cx + fr(), z = cz + fr(); if (inBox(x, z) || isLand(x, z) < 0.6) continue;
            if (fr() > forest(x, z) * (NZ.fbm(x * 0.9, z * 0.9, 3) > 0.42 ? 1 : 0.3)) continue; // in stands, like the real woods
            const s = (0.06 + fr() * 0.06) * Math.min(k, 3), pine = fr() < 0.4 / k, y0 = TY - 0.006; // (no giants on the skyline; far off they're round crowns, not spikes)
            farTrees.push({ x, y: y0 + (pine ? s * 0.9 : s * 0.6), z, s, sy: pine ? s * 1.8 : s, ry: fr() * 6.28, pine, c: pine ? PINES[Math.floor(fr() * 3)] : leafColor(fr, x, z, 1.1) }); } }
        const FM = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, vertexColors: true, envMapIntensity: envI }, o));
        // (the barest shapes -- one 20-face ball for a crown, a 5-sided cone stack for a pine -- they're only ever specks)
        const shade = (g, lo, hi) => { const a = g.attributes.position, c = []; for (let i = 0; i < a.count; i++) { const t = lo + (hi - lo) * clamp01((a.getY(i) + 0.5)); c.push(t, t, t); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
        const ball = shade(new THREE.IcosahedronGeometry(0.55, 0).translate(0, 0.05, 0), 0.85, 1.1);
        const cone = shade(((gs) => { const P = [], N = []; for (const g of gs) { P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); } const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return m; })([new THREE.ConeGeometry(0.4, 0.55, 5, 1).translate(0, -0.15, 0), new THREE.ConeGeometry(0.28, 0.45, 5, 1).translate(0, 0.2, 0)].map((g) => g.toNonIndexed())), 0.75, 1.05);
        if (night) for (const t of farTrees) t.c = nightLeaf(THREE, t.c);
        scatter(THREE, root, ball, foliage(THREE, FM(), false), farTrees.filter((t) => !t.pine), false);
        scatter(THREE, root, cone, foliage(THREE, FM(), true), farTrees.filter((t) => t.pine), false);
        console.log(`[world] far land: ${t1 + t2} triangles, ${farTrees.length} low-poly trees beyond the map`); }
    }
    // state borders, draped over the hills
    root.add(map.ribbon(borderLines.flat(), (x, z) => ground(x, z) + 0.006, 0.05, layer(new THREE.MeshBasicMaterial({ color: night ? 0x9fd8ff : 0xffffff, transparent: true, opacity: night ? 0.55 : 0.8 }), 6)));
    const peaks = [], trees = [], towers = [], lights = [], roofUnits = [];
    let neTick = () => {};
    const HC2 = ['#f4f1ea', '#e8e2d4', '#c9d3dc', '#f0e6cf', '#b6c3c9', '#d9c7a6', '#8fa3b5', '#c98f6a'];
    const ranges = [[44.2, -71.4, 0.9, 0.6], [44.0, -72.85, 0.4, 1.2], [44.1, -74.2, 1.0, 0.8], [42.15, -74.3, 0.5, 0.35], [41.2, -76.8, 1.6, 0.6], [40.8, -78.3, 1.3, 0.5], [45.2, -69.6, 1.2, 0.8], [42.7, -73.1, 0.4, 0.5]];
    if (false) for (const [lat, lon, sx, sy] of ranges) for (let i = 0; i < 80; i++) {
      const p = map.P(lat + (r() - 0.5) * sy, lon + (r() - 0.5) * sx); const t0 = top(p.x, p.z); if (t0 < 0.112 || nearSpot(p.x, p.z, 1.2)) continue;
      const s = 0.25 + r() * 0.45; peaks.push({ x: p.x, y: t0 + s * 0.45, z: p.z, s, sy: s * (0.7 + r() * 0.6), ry: r() * 6, c: r() < 0.22 ? '#8b8f7a' : r() < 0.6 ? ['#b07a3a', '#a85a2e', '#c08a3c', '#9c6a32'][Math.floor(r() * 4)] : ['#4f7a45', '#5a8650', '#466e3e'][Math.floor(r() * 3)] });
    }
    for (let i = 0; i < 1200000 && trees.length < 150000; i++) {
      const x = lerp(-30, 26, r()), z = lerp(-24, 18, r()); if (landRaw(x, z) < 0.5 || sdN(x, z) < 0.14 || nearSpot(x, z, 0.75)) continue; // on the grass, back from the beach
      const h = Hgt(x, z), dens = forest(x, z) * (0.55 + clamp01(h / 0.4)) * (NZ.fbm(x * 0.9, z * 0.9, 3) > 0.42 ? 1 : 0.25); // woods in stands, thickest on the hills
      if (r() > dens || h > 0.6) continue; // the very tops stay a little bare
      { const fm = clamp01((NZ.fbm(x * 0.9, z * 0.9, 3) - 0.4) / 0.12) * clamp01(forest(x, z)), farm = (1 - fm) * (1 - clamp01((h - 0.18) / 0.15)) * clamp01((NZ.fbm(x * 0.6 + 40, z * 0.6, 3) - 0.53) / 0.08);
        if (farm > 0.4 && r() < 0.9) continue; } // farm country stays open
      const s = 0.06 + r() * 0.06, pine = r() < 0.3 + clamp01(h / 0.8) * 0.4, y0 = TY + h;
      trees.push({ x, y: y0 + (pine ? s * 0.9 : s * 0.6), z, s, sy: pine ? s * 1.8 : s * 1.0, ry: r() * 6.28, pine, c: pine ? PINES[Math.floor(r() * 3)] : leafColor(r, x, z, 1.1) });
    }
    const city = (lat, lon, n, h, spread) => { const c = map.P(lat, lon); for (let i = 0; i < n; i++) { const x = c.x + (r() - 0.5) * spread, z = c.z + (r() - 0.5) * spread, hh = h * 0.6 * (0.3 + r() * r()); if (nearSpot(x, z, 1.0)) continue; const tw0 = 0.09 + r() * 0.06, tc = ['#c9d3dc', '#9fb0c0', '#e6e9ec', '#7f93a6', '#b8a58e', '#a8b8a8'][Math.floor(r() * 6)], gy = ground(x, z); towers.push({ x, y: gy + hh / 2, z, s: tw0, sy: hh, c: tc });
        // a skyline, not boxes: setbacks stepping up the taller towers, mechanical units and a mast on the roofs
        let topY = gy + hh, w = tw0; if (hh > 0.12) for (let k = 0; k < 1 + (hh > 0.22 ? 1 : 0); k++) { const sh = hh * (0.22 - k * 0.06); w *= 0.72; towers.push({ x, y: topY + sh / 2, z, s: w, sy: sh, c: tc }); topY += sh; }
        roofUnits.push({ x: x + (r() - 0.5) * w * 0.3, y: topY + 0.006, z: z + (r() - 0.5) * w * 0.3, s: w * 0.35, sy: 0.012, sz: w * 0.28, c: '#8a8e94' }); if (hh > 0.25) roofUnits.push({ x, y: topY + 0.04, z, s: 0.006, sy: 0.08, c: '#c8ccd2' }); if (night) for (let k = 0; k < 3; k++) { const lx = x + (r() - 0.5) * 0.4, lz = z + (r() - 0.5) * 0.4; lights.push({ x: lx, y: ground(lx, lz) + 0.006, z: lz, s: 0.03, c: '#ffc46b' }); } } };
    let slTick = () => {};
    if (night) slTick = citySearchlights(THREE, root, [[44.48, -73.21, 0.2], [43.05, -76.15, -0.15], [42.89, -78.87, 0.25], [41.41, -75.66, -0.2], [40.27, -76.88, 0.1], [44.31, -69.78, -0.25], [43.2, -71.54, 0.15], [42.1, -75.9, 0.3], [44.8, -74.9, -0.1]].map(([la, lo, tl]) => { const c = map.P(la, lo); return { x: c.x, y: ground(c.x, c.z) + 0.05, z: c.z, fan: 1, tilt: tl }; }), 6, 0.45); // single beams out round the edges -- a background touch, not a feature
    for (const c of CITIES) city(...c);
    const hwyPts = []; for (const l of HWY) for (const [la, lo] of l) { const c = map.P(la, lo); hwyPts.push(c); }
    const nearHwy = (x, z, d) => hwyPts.some((p) => Math.abs(p.x - x) < d + 0.06 && Math.abs(p.z - z) < d + 0.06 && Math.hypot(p.x - x, p.z - z) < d + 0.06); // (the road is ~0.07 wide; points every ~0.05)
    if (night) for (let i = 0; i < 6000; i++) { const x = lerp(-30, 26, r()), z = lerp(-24, 18, r()); if (top(x, z) >= 0.112 && r() < 0.35) lights.push({ x, y: ground(x, z) + 0.004, z, s: 0.02 + r() * 0.02, c: r() < 0.8 ? '#ffb85c' : '#ffe2a6' }); }
    // towns: little clusters of houses and a white steeple across New England and New York
    const tHouses = [], tRoofs = [], tWin = [], tChim = [], steeples = [], lighthousesAt = [];
    const TOWNS = [[41.31, -72.92], [41.76, -72.68], [41.56, -72.65], [41.35, -72.1], [41.52, -71.31], [41.49, -71.71], [41.82, -71.41], [42.27, -71.8], [42.63, -71.32], [42.52, -70.9], [41.7, -70.3], [41.64, -70.93], [41.28, -70.1], [43.66, -70.26], [44.1, -69.1], [44.8, -68.78], [43.2, -71.54], [42.93, -72.28], [43.63, -72.32], [44.48, -73.21], [44.26, -72.58], [43.31, -73.64], [42.65, -73.75], [42.45, -73.25], [42.1, -75.91], [43.05, -76.15], [41.5, -74.01], [40.96, -73.87], [41.03, -72.3], [40.88, -72.4], [41.97, -72.6], [42.37, -72.52], [43.1, -73.8], [42.25, -74.0], [41.25, -75.88], [40.27, -76.88], [40.6, -75.47], [41.41, -75.66], [42.9, -78.88], [43.15, -77.61]];
    for (const [la, lo] of TOWNS) {
      const c = map.P(la, lo); if (top(c.x, c.z) < 0.112 || nearSpot(c.x, c.z, 1.2)) continue;
      for (let i = 0; i < 26; i++) {
        let a = r() * 6.28, d = Math.sqrt(r()) * 0.42, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if (top(x, z) < 0.112 || sdN(x, z) < 0.12) continue; // not on the beach
        for (let t = 0; t < 8 && nearHwy(x, z, 0.06); t++) { a += 0.9; d = Math.min(0.5, d + 0.06); x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d; } if (nearHwy(x, z, 0.06) || top(x, z) < 0.112) continue; // (moved off the highway, or left out)
        const sz = 0.035 + r() * 0.025, ry = r() * 6.28, hc = HC2[Math.floor(r() * HC2.length)];
        const gy = ground(x, z);
        tHouses.push({ x, y: gy + sz * 0.4, z, s: sz, sy: sz * 0.8, ry, c: night ? new THREE.Color(hc).multiplyScalar(0.72).getStyle() : hc });
        tRoofs.push({ x, y: gy + sz * 1.0, z, s: sz * 0.81, sy: sz * 0.4, ry, c: ['#5b4a42', '#3e4a5a', '#7a3b2e', '#4b4b4b'][Math.floor(r() * 4)] });
        if (r() < 0.55) tChim.push({ x: x + Math.cos(ry) * sz * 0.22, y: gy + sz * 1.0, z: z - Math.sin(ry) * sz * 0.22, s: sz * 0.12, sy: sz * 0.45, sz: sz * 0.12, ry, c: night ? '#3a2420' : '#8a4a3a' });
      }
      const st = new THREE.Group(), wm = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, emissive: night ? 0x2a2a30 : 0 });
      const body = new THREE.Mesh(roundBox(THREE, 0.08).scale(0.07, 0.07, 0.12), wm); body.position.y = 0.035; const spire = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.14, 20), wm); spire.position.set(0, 0.14, 0.05);
      { let k = 0; while (nearHwy(c.x, c.z, 0.08) && k++ < 12) { c.x += 0.05; c.z += 0.03; } } // (the steeple steps off the highway)
      st.add(body, spire); st.position.set(c.x, ground(c.x, c.z), c.z); steeples.push(c); st.traverse((m) => { m.castShadow = true; }); root.add(st);
    }
    scatter(THREE, root, roundBox(THREE, 0.035), facade(THREE, new THREE.MeshStandardMaterial({ roughness: 0.7, envMapIntensity: envI }), night), tHouses, true);
    scatter(THREE, root, gableRoof(THREE), shingles(THREE, new THREE.MeshStandardMaterial({ roughness: 0.8 })), tRoofs, true);
    scatter(THREE, root, roundBox(THREE, 0.15), new THREE.MeshStandardMaterial({ roughness: 0.85 }), tChim, true);
    if (tWin.length) scatter(THREE, root, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb860, emissiveIntensity: 2.2 }), tWin, false);
    // ---- landmarks beside each Family League town (like the Big Ten map's), on the land side of the spot
    const landmarksAt = [], lmPops = [];
    {
      const spotC = (key) => { const sp = (opts.northeast.spots || []).find((x) => x.key === key); if (!sp) return null; const ps = spotPts.filter((p) => sp.ids.includes(p.id)); if (!ps.length) return null; return { x: ps.reduce((a, p) => a + p.x, 0) / ps.length, z: ps.reduce((a, p) => a + p.z, 0) / ps.length, n: ps.length }; };
      // a clear spot near the town: on land, off the stadiums, a little inland (north first)
      const near = (c, want = 1.15) => { for (let d = want; d < 2.6; d += 0.15) for (let k = 0; k < 16; k++) { const a = -Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39, x = c.x + Math.cos(a) * d * (1 + c.n * 0.25), z = c.z + Math.sin(a) * d; if (landRaw(x, z) > 0.5 && landRaw(x + 0.3, z) > 0.5 && landRaw(x - 0.3, z) > 0.5 && !spotPts.some((p) => Math.hypot(p.x - x, p.z - z) < STAD_R * 2.2) && !tHouses.some((h) => Math.hypot(h.x - x, h.z - z) < 0.42) && !steeples.some((h) => Math.hypot(h.x - x, h.z - z) < 0.45) && !nearHwy(x, z, 0.34)) return { x, z }; } return { x: c.x, z: c.z - want }; }; // (and well off the highways)
      const Mt = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.6, envMapIntensity: envI }, o));
      let lmKey = null; const place = (grp, p, rad) => { lmPops.push({ grp, key: lmKey }); grp.position.set(p.x, ground(p.x, p.z), p.z); grp.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); root.add(grp); landmarksAt.push({ x: p.x, z: p.z, r: rad }); };
      const brick = Mt(night ? 0x5a2a20 : 0xa4523a, { roughness: 0.85 }), whiteM = Mt(0xf4f2ec), goldM = Mt(0xe6b43c, { metalness: 0.9, roughness: 0.2 }), steel = Mt(0xd8dde4, { metalness: 0.7, roughness: 0.25 });
      const fac = (m, size) => facade(THREE, m.clone(), night, size); // a landmark's walls with real windows and doors
      const portico = (w, h, n, mat) => { const pg = new THREE.Group(); for (let i = 0; i < n; i++) { const cl = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0075, h, 16), mat); cl.position.set((i / (n - 1) - 0.5) * w, h / 2 + 0.008, 0); pg.add(cl); }
        const ent = new THREE.Mesh(roundBox(THREE, 0.1).scale(w * 1.1, 0.012, 0.03), mat); ent.position.y = h + 0.014;
        const ped2 = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-w * 0.58, 0, 0.015), new THREE.Vector3(w * 0.58, 0, 0.015), new THREE.Vector3(0, 0.045, 0.015), new THREE.Vector3(-w * 0.58, 0, -0.015), new THREE.Vector3(w * 0.58, 0, -0.015), new THREE.Vector3(0, 0.045, -0.015)]), mat);
        ped2.geometry.setIndex([0, 1, 2, 5, 4, 3, 0, 2, 5, 0, 5, 3, 1, 4, 5, 1, 5, 2]); ped2.geometry.computeVertexNormals(); ped2.position.y = h + 0.02;
        for (let k = 0; k < 3; k++) { const st = new THREE.Mesh(roundBox(THREE, 0.1).scale(w * 1.05, 0.004, 0.03 + k * 0.012), mat); st.position.set(0, 0.002 + (2 - k) * 0.004, 0.01 + k * 0.006); pg.add(st); }
        pg.add(ent, ped2); return pg; };
      // Boston: the gold-domed State House, and a cable-stayed bridge
      { lmKey = 'boston'; const c = spotC('boston'); if (c) { const p = near(c), g2 = new THREE.Group();
        const hall = new THREE.Mesh(roundBox(THREE, 0.06).scale(0.36, 0.14, 0.2), fac(brick, [0.36, 0.14, 0.2])); hall.position.y = 0.07;
        const cols = portico(0.2, 0.1, 8, whiteM); cols.position.set(0, 0, 0.12);
        const corn = new THREE.Mesh(roundBox(THREE, 0.2).scale(0.37, 0.012, 0.21), whiteM); corn.position.y = 0.142; g2.add(corn);
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.05, 32), whiteM); drum.position.y = 0.165;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.065, 40, 20, 0, 6.283, 0, Math.PI / 2), goldM); dome.position.y = 0.19;
        const lant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.04, 16), whiteM); lant.position.y = 0.27;
        g2.add(hall, cols, drum, dome, lant); place(g2, p, 0.3);
        const bp = { x: p.x + 0.9, z: p.z + 0.25 }, br = new THREE.Group();
        // a cable-stayed bridge: two towers, each fanning stays down to the deck on both sides, in two planes
        const stay = (A, B) => { const d = B.clone().sub(A), cb = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, d.length(), 5), whiteM); cb.position.copy(A).addScaledVector(d, 0.5); cb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); br.add(cb); };
        for (const sd of [-1, 1]) { const tx = sd * 0.25, tw = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.02, 0.42, 14), steel); tw.position.set(tx, 0.21, 0); br.add(tw);
          for (let k = 0; k < 6; k++) for (const dir of [-1, 1]) for (const zz of [-0.022, 0.022]) stay(new THREE.Vector3(tx, 0.4 - k * 0.026, zz * 0.4), new THREE.Vector3(tx + dir * (0.045 + k * 0.034), 0.058, zz)); }
        const deck = new THREE.Mesh(roundBox(THREE, 0.2).scale(0.9, 0.012, 0.05), steel); deck.position.y = 0.05; br.add(deck); br.rotation.y = 0.5; place(br, bp, 0.45); } }
      // Springfield: the Basketball Hall of Fame -- a silver sphere over a glass base
      { lmKey = 'springfield'; const c = spotC('springfield'); if (c) { const p = near(c), g2 = new THREE.Group();
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.07, 48), Mt(0x9fc4dc, { metalness: 0.4, roughness: 0.1 })); base.position.y = 0.035;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.13, 48, 32), steel); ball.position.y = 0.2;
        const seam = new THREE.Mesh(new THREE.TorusGeometry(0.131, 0.004, 8, 64), Mt(0x3a3a40)); seam.position.y = 0.2; const seam2 = seam.clone(); seam2.rotation.y = Math.PI / 2; seam2.rotation.x = Math.PI / 2;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.12, 12), steel); spire.position.y = 0.39; g2.add(base, ball, seam, seam2, spire); place(g2, p, 0.25); } }
      // State College: Old Main's bell tower on its lawn
      { lmKey = 'statecollege'; const c = spotC('statecollege'); if (c) { const p = near(c), g2 = new THREE.Group(), stoneM = Mt(night ? 0x6a6458 : 0xcfc4a8, { roughness: 0.9 });
        const hall = new THREE.Mesh(roundBox(THREE, 0.05).scale(0.42, 0.12, 0.16), fac(stoneM, [0.42, 0.12, 0.16])); hall.position.y = 0.06;
        { const pc = portico(0.12, 0.095, 6, whiteM); pc.position.set(0, 0, 0.09); g2.add(pc); }
        for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, ck = new THREE.Mesh(new THREE.CircleGeometry(0.018, 32), Mt(0xf8f4e8, { emissive: night ? 0xffe0a0 : 0, emissiveIntensity: night ? 1.2 : 0 })); ck.position.set(Math.sin(a) * 0.0362, 0.29, Math.cos(a) * 0.0362); ck.rotation.y = a; g2.add(ck);
          const hd = new THREE.Mesh(roundBox(THREE, 0.2).scale(0.002, 0.014, 0.001), Mt(0x1a1a1a)); hd.position.set(Math.sin(a) * 0.0372, 0.294, Math.cos(a) * 0.0372); hd.rotation.y = a; hd.rotation.z = 0.6; g2.add(hd); }
        const roofM = new THREE.Mesh(gableRoof(THREE), Mt(0x4a4e58)); roofM.scale.set(0.333, 0.06, 0.129); roofM.position.y = 0.15;
        const tw = new THREE.Mesh(roundBox(THREE, 0.08).scale(0.07, 0.24, 0.07), fac(stoneM, [0.07, 0.24, 0.07])); tw.position.y = 0.2;
        const belfry = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.06, 8), whiteM); belfry.position.y = 0.35; const cupola = new THREE.Mesh(new THREE.SphereGeometry(0.03, 24, 12, 0, 6.283, 0, Math.PI / 2), whiteM); cupola.position.y = 0.38;
        const lawn = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.004, 48), Mt(night ? 0x2f5a26 : 0x7fbf4a)); lawn.scale.z = 0.6; lawn.position.y = 0.002; g2.add(lawn, hall, roofM, tw, belfry, cupola); place(g2, p, 0.32); } }
      // Dover: a red-brick mill with a clock tower
      { lmKey = 'dover'; const c = spotC('dover'); if (c) { const p = near(c), g2 = new THREE.Group();
        const mill = new THREE.Mesh(roundBox(THREE, 0.04).scale(0.46, 0.13, 0.12), fac(brick, [0.46, 0.13, 0.12])); mill.position.y = 0.065;
        const win = new THREE.Group(); for (let k = 0; k < 2; k++) { const ln = new THREE.Mesh(roundBox(THREE, 0.2).scale(0.465, 0.005, 0.125), whiteM); ln.position.y = 0.045 + k * 0.045; win.add(ln); }
        const tw = new THREE.Mesh(roundBox(THREE, 0.08).scale(0.07, 0.26, 0.07), fac(brick, [0.07, 0.26, 0.07])); tw.position.set(0.12, 0.13, 0.03);
        const clk = new THREE.Mesh(new THREE.CircleGeometry(0.022, 32), whiteM); clk.position.set(0.12, 0.22, 0.067);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.08, 4), Mt(0x3a4a3a)); cap.position.set(0.12, 0.3, 0.03); cap.rotation.y = Math.PI / 4;
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.3, 24), brick); stack.position.set(-0.16, 0.15, -0.02);
        g2.add(mill, win, tw, clk, cap, stack); place(g2, p, 0.3); } }
      // Smithfield: an apple orchard in neat rows (red-dotted trees)
      { lmKey = 'smithfield'; const c = spotC('smithfield'); if (c) { const p = near(c), g2 = new THREE.Group(), ro = rng(91);
        // an orchard drawn like the rest of the woods (same crowns and leaf shading), just tidier: rows of
        // round little trees, a few small apples peeking out of each crown, windfalls in the grass
        const leafO = foliage(THREE, Mt(night ? 0x4c6c38 : 0x6fa44a, { roughness: 0.85, vertexColors: true }), false), apple = Mt(0xc8282a, { roughness: 0.45 }), trunkM = Mt(0x6a4630, { roughness: 0.9 });
        const crown = lobeCrown(THREE, 7, 2), appleG = new THREE.SphereGeometry(0.0042, 10, 8), trunkO = trunkGeo(THREE);
        for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const t = new THREE.Group(), sc = 0.042 + ro() * 0.01;
          const tr = new THREE.Mesh(trunkO, trunkM); tr.scale.set(sc * 0.55, 0.045, sc * 0.55); tr.position.y = 0.0225; const cr = new THREE.Mesh(crown, leafO); cr.scale.setScalar(sc); cr.position.y = 0.045 + sc * 0.45; cr.rotation.y = ro() * 6.28; t.add(tr, cr);
          for (let k = 0; k < 9; k++) { const u = ro() * 2 - 1, th = ro() * 6.283, q = Math.sqrt(1 - u * u), ap = new THREE.Mesh(appleG, apple); ap.position.set(q * Math.cos(th) * sc * 0.52, cr.position.y + Math.max(-0.4, u) * sc * 0.42, q * Math.sin(th) * sc * 0.52); t.add(ap); }
          for (let k = 0; k < 2; k++) { const ap = new THREE.Mesh(appleG, apple); ap.position.set((ro() - 0.5) * 0.04, 0.003, (ro() - 0.5) * 0.04); t.add(ap); }
          t.position.set((i - 2.5) * 0.075 + (ro() - 0.5) * 0.008, 0, (j - 1.5) * 0.075 + (ro() - 0.5) * 0.008); g2.add(t); }
        g2.rotation.y = 0.3; place(g2, p, 0.3); } }
    }
    { const bad = []; for (const l of HWY) { const b = l.bed; for (let k = 1; k < b.length - 1; k++) { const p = b[k], dx = b[k + 1].x - b[k - 1].x, dz = b[k + 1].z - b[k - 1].z, L = Math.hypot(dx, dz) || 1, px = -dz / L * 0.035, pz = dx / L * 0.035;
        const d = Math.abs(ground(p.x + px, p.z + pz) - ground(p.x - px, p.z - pz)); if (d > 0.004) bad.push([d, p.x, p.z, sdN(p.x, p.z), p.tun]); } }
      bad.sort((a, b) => b[0] - a[0]); console.log('[world] road tilt: ' + bad.length + ' spots; worst ' + bad.slice(0, 6).map((q) => q.map((v) => typeof v === 'number' ? v.toFixed(3) : v).join('/')).join('  ')); }
    if (opts.keyframes && opts.keyframes.pathLog) console.log('[world] routesNE ' + JSON.stringify({ hwy: HWY.map((l) => l.map(([la, lo]) => { const c = map.P(la, lo); return [+c.x.toFixed(3), +c.z.toFixed(3)]; })), spots: spotPts.map((p) => [+p.x.toFixed(3), +p.z.toFixed(3)]), rings: cityRings.map((c) => [+c.x.toFixed(3), +c.z.toFixed(3), +c.r.toFixed(3)]) }));
    const hwMat = layer(new THREE.MeshStandardMaterial({ color: night ? 0x4a4a4e : 0x6a6a6a, roughness: 0.8, emissive: night ? 0x3a2a12 : 0, side: THREE.DoubleSide }), 5);
    // drawn in its open stretches (the tunnels are inside the hills), with a portal at each tunnel mouth
    { const runs = []; const portalM = new THREE.MeshStandardMaterial({ color: night ? 0x5a5650 : 0x9a958c, roughness: 0.9 }), holeM = new THREE.MeshBasicMaterial({ color: 0x050505 });
      for (const l of HWY) { const bed = l.bed; let cur = [];
        for (let k = 0; k < bed.length; k++) { const p = bed[k];
          if (!p.tun) { cur.push(l[k]); continue; }
          if (cur.length > 1) { cur.hi = HWY.indexOf(l); runs.push(cur); } cur = [];
          // a mouth where the road meets the hill (either end of a tunnel)
          const edge = (k > 0 && !bed[k - 1].tun) ? k - 1 : (k < bed.length - 1 && !bed[k + 1].tun) ? k + 1 : -1;
          if (edge >= 0) { const e = bed[edge], a = Math.atan2(p.x - e.x, p.z - e.z), g = new THREE.Group(), y = ground(e.x, e.z);
            const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 20, 1, false, -Math.PI / 2, Math.PI), portalM); arch.rotation.x = Math.PI / 2; arch.scale.set(1, 1, 1); g.add(arch);
            const hole = new THREE.Mesh(new THREE.CircleGeometry(0.038, 20, 0, Math.PI), holeM); hole.position.z = 0.026; g.add(hole);
            g.position.set(e.x, y, e.z); g.rotation.y = a; root.add(g); } }
        if (cur.length > 1) { cur.hi = HWY.indexOf(l); runs.push(cur); } }
      runs.forEach((l, k) => root.add(map.ribbon([l.map(([la, lo]) => [lo, la])], (x, z) => ground(x, z) + 0.005 + l.hi * 0.0012, 0.07, hwMat))); }
    { // the reference's signature: thin glowing teal lines tracing the state borders and the coast
      const tealM = (o) => layer(new THREE.MeshStandardMaterial({ color: 0x2fd0c4, emissive: 0x2fd0c4, emissiveIntensity: night ? 1.6 : 0.55, roughness: 0.4, transparent: true, opacity: o }), 6);
      root.add(map.ribbon(borderLines.flat(), (x, z) => ground(x, z) + 0.006, 0.022, tealM(0.75)));
      root.add(map.ribbon((N.coast || N.land).map((p) => p[0]), (x, z) => ground(x, z) + 0.004, 0.03, tealM(0.85))); }
    const hPaths = HWY.map((l) => map.path(l.map(([la, lo]) => [lo, la]))), hCars = [];
    for (const pth of hPaths) for (let i = 0; i < Math.floor(pth.len * 3); i++) hCars.push({ pth, d0: r() * pth.len, dir: r() < 0.5 ? 1 : -1, v: 0.5 + r() * 0.3, c: night ? '#ffd27a' : ['#e8e8e8', '#202020', '#9a2a2a', '#2a4a8a', '#8a8a8a', '#d0c0a0'][Math.floor(r() * 6)] });
    const hCarMesh = hCars.length ? new THREE.InstancedMesh(roundBox(THREE, 0.18).scale(0.034, 0.014, 0.016), new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3, emissive: night ? 0xffe2a0 : 0, emissiveIntensity: night ? 1.2 : 0 }), hCars.length) : null;
    if (hCarMesh) { hCars.forEach((c, i) => hCarMesh.setColorAt(i, new THREE.Color(c.c))); hCarMesh.frustumCulled = false; root.add(hCarMesh); } // (see the Branford cars)
    // lighthouses on the coast (beam sweeps at night)
    const beams = [];
    // four well-known lights (Portland Head, Cape Cod, Point Judith, New London), each sweeping at its own
    // pace from its own starting angle -- eight in lockstep looked like a light show
    for (const [la, lo, spd, ph] of [[43.623, -70.208, 0.3, 0.4], [42.04, -70.06, 0.45, 2.6], [41.361, -71.481, 0.36, 4.1], [41.316, -72.09, 0.5, 5.5]]) {
      // real lighthouse spots, several of them on rocks offshore: at this scale that's a tower in open
      // water, so each one moves to the nearest shoreline point that's on land
      let c = map.P(la, lo);
      if (landRaw(c.x, c.z) < 0.5) { let best = null; for (let rr = 0.05; rr <= 1.5 && !best; rr += 0.05) for (let a = 0; a < 24; a++) { const x = c.x + Math.cos(a / 24 * 6.283) * rr, z = c.z + Math.sin(a / 24 * 6.283) * rr; if (landRaw(x, z) > 0.5) { best = { x, z }; break; } } if (best) c = best; }
      const lh = new THREE.Group(); lighthousesAt.push(c);
      // a proper light: a tapered tower in red and white bands, a gallery with a railing, a glass lantern room
      // with the light inside, a dark domed cap, and the keeper's house at its foot
      { const white = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.6 }), red = new THREE.MeshStandardMaterial({ color: 0xb8302a, roughness: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.5, metalness: 0.4 });
        for (let k = 0; k < 5; k++) { const y0 = k * 0.056, r0 = 0.052 - k * 0.0034, r1 = 0.052 - (k + 1) * 0.0034, seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 0.056, 32), k % 2 ? red : white); seg.position.y = y0 + 0.028; lh.add(seg); }
        const gal = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.008, 32), dark); gal.position.y = 0.284; lh.add(gal);
        const rail = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.0022, 6, 40), dark); rail.rotation.x = Math.PI / 2; rail.position.y = 0.302; lh.add(rail);
        for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283, po = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.018, 4), dark); po.position.set(Math.cos(a) * 0.044, 0.294, Math.sin(a) * 0.044); lh.add(po); }
        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.04, 20), new THREE.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.2 })); glass.position.y = 0.308; lh.add(glass);
        for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283, mu = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.04, 0.003), dark); mu.position.set(Math.cos(a) * 0.026, 0.308, Math.sin(a) * 0.026); lh.add(mu); }
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshStandardMaterial({ color: 0xfff3c0, emissive: 0xfff3c0, emissiveIntensity: night ? 3 : 0.8 })); lamp.position.y = 0.308; lh.add(lamp);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 10, 0, 6.283, 0, Math.PI / 2), dark); dome.position.y = 0.328; lh.add(dome);
        const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.014, 10), dark); vent.position.y = 0.364; lh.add(vent);
        const house = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.05), white); house.position.set(0.07, 0.02, 0.0); lh.add(house);
        const roofH = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.03, 4), red); roofH.rotation.y = Math.PI / 4; roofH.scale.set(1, 1, 0.75); roofH.position.set(0.07, 0.055, 0); lh.add(roofH); }
      lh.traverse((m) => { m.castShadow = true; }); lh.position.set(c.x, ground(c.x, c.z), c.z); root.add(lh);
      if (night) { const bmMat = softBeam(THREE, 0xfff3c0, 1, 1.3); bmMat.opacity = 0.55; const bm = new THREE.Mesh(new THREE.ConeGeometry(0.25, 2.4, 32, 1, true), bmMat); bm.rotation.z = Math.PI / 2; bm.position.x = 1.2; const piv = new THREE.Group(); piv.add(bm); piv.position.set(c.x, ground(c.x, c.z) + 0.33, c.z); piv.userData = { spd, ph }; root.add(piv); beams.push(piv); }
    }
    // ships and sailboats on the Sound and the Atlantic
    const ships = [];
    for (let i = 0; i < 34; i++) {
      const big = r() < 0.3, wet = (x, z) => landRaw(x, z) < 0.1 && sdN(x, z) < -0.32; // (well offshore: a course along the beach dragged its wake up the sand and over the road)
      const course = waterCourse(r, wet, () => { let x, z, k = 0; do { x = lerp(-14, 22, r()); z = lerp(-6, 16, r()); k++; } while (k < 40 && (landRaw(x, z) > 0.1 || (landRaw(x, z - 1) < 0.1 && landRaw(x + 1, z) < 0.1 && landRaw(x - 1, z) < 0.1 && r() < 0.8))); return [x, z]; }, big ? 0.05 : 0.09, big ? 0.28 : 0.12);
      if (!course) continue;
      const x = course.x0, z = course.z0, b = new THREE.Group();
      const hull = new THREE.Mesh(hullGeo(THREE, big ? 0.4 : 0.12, big ? 0.05 : 0.03, big ? 0.1 : 0.04), new THREE.MeshStandardMaterial({ color: big ? 0x8a2a2a : 0xffffff, roughness: 0.5 }));
      b.add(hull);
      if (big) for (let j = 0; j < 4; j++) { const ct = new THREE.Mesh(roundBox(THREE, 0.08).scale(0.06, 0.04, 0.08), new THREE.MeshStandardMaterial({ color: ['#2a5a9a', '#d08030', '#3a8a4a', '#c0c0c0'][j] })); ct.position.set(-0.12 + j * 0.07, 0.045, 0); b.add(ct); }
      else { const sail = new THREE.Mesh(sailGeo(THREE, 0.08, 0.16), new THREE.MeshStandardMaterial({ color: 0xfafafa, side: THREE.DoubleSide })); sail.position.y = 0.01; b.add(sail); }
      const wake = wakeMesh(THREE, big ? 0.4 : 0.12, big ? 1.1 : 0.45, night); wake.position.y = -0.02; b.add(wake);
      b.traverse((m) => { m.castShadow = true; }); b.position.set(x, 0.025, z); root.add(b); ships.push({ b, x0: x, z0: z, a: course.a, v: big ? 0.05 : 0.09 });
    }
    // planes with contrails, and hot air balloons for the fall
    const planes = [];
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Group(), pm = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, metalness: 0.4, roughness: 0.3, emissive: night ? 0x404040 : 0 });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.34, 6, 20), pm); body.rotation.z = Math.PI / 2;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.01, 0.42), pm); const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.01), pm); tail.position.set(-0.18, 0.05, 0);
      const trail = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: night ? 0 : 0.5, depthWrite: false, side: THREE.DoubleSide })); trail.position.x = -2.2; trail.rotation.x = Math.PI / 2;
      p.add(body, wing, tail, trail); if (night) { const blink = new THREE.PointLight(0xff3030, 0.6, 1); p.add(blink); }
      root.add(p); planes.push({ p, x0: lerp(-20, 15, r()), z0: lerp(-15, 8, r()), a: r() * 6.28, h: 13 + r() * 3, v: 1.1 }); // above every camera path
    }
    const balloons = [];
    if (!night) for (let i = 0; i < 7; i++) {
      const b = new THREE.Group(), col = ['#d9482b', '#e8b02a', '#3a7ad9', '#6ab04c', '#c33c9a', '#f07a2a', '#2ab0b0'][i];
      const env = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 18), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, transparent: true })); env.scale.y = 1.15;
      const basket = new THREE.Mesh(roundBox(THREE, 0.15).scale(0.05, 0.04, 0.05), new THREE.MeshStandardMaterial({ color: 0x6a4a2a })); basket.position.y = -0.24;
      b.add(env, basket); b.traverse((m) => { m.castShadow = true; });
      const p = map.P(lerp(41.3, 43.6, r()), lerp(-74.5, -70.8, r())); b.position.set(p.x, 1.6 + r() * 1.6, p.z); root.add(b); balloons.push({ b, x0: b.position.x, y0: b.position.y, ph: r() * 6 });
    }
    neTick = (s) => {
      slTick(s);
      if (hCarMesh) { const q = new THREE.Object3D(); hCars.forEach((c, i) => { const p = c.pth.at(c.d0 + c.dir * c.v * s); const cx = p.x + Math.cos(p.a) * 0.014 * c.dir, cz = p.z - Math.sin(p.a) * 0.014 * c.dir; const rq = nearRoad(cx, cz, 0.12); q.position.set(cx, rq && rq.p.tun ? -10 : ground(cx, cz) + 0.02, cz); q.rotation.set(0, p.a + Math.PI / 2, 0); q.updateMatrix(); hCarMesh.setMatrixAt(i, q.matrix); }); hCarMesh.instanceMatrix.needsUpdate = true; } // (cars drop out of sight in the tunnels)
      for (const sh of ships) { const d = s * sh.v; sh.b.position.set(sh.x0 + Math.cos(sh.a) * d, 0.025, sh.z0 - Math.sin(sh.a) * d); sh.b.rotation.y = sh.a; }
      for (const pl of planes) { const d = s * pl.v; pl.p.position.set(pl.x0 + Math.cos(pl.a) * d, pl.h, pl.z0 - Math.sin(pl.a) * d); pl.p.rotation.y = pl.a; }
      for (const bl of balloons) { bl.b.position.y = bl.y0 + Math.sin(s * 0.5 + bl.ph) * 0.12; bl.b.position.x = bl.x0 + s * 0.045; }
      for (const bm of beams) bm.rotation.y = bm.userData.ph + s * bm.userData.spd;
    };
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true, envMapIntensity: envI });
    if (night) for (const t of [...peaks, ...trees]) t.c = new THREE.Color(t.c).multiplyScalar(0.78).getStyle();
    { const half = peaks.length >> 1; scatter(THREE, root, mountainGeo(THREE, 5), mat, peaks.slice(0, half), true); scatter(THREE, root, mountainGeo(THREE, 9), mat, peaks.slice(half), true); }
    // nothing grows through anything: trees cleared off the highways, town houses and steeples,
    // city towers, lighthouses and stadiums
    { const solid = keepOut(0.15);
      for (const pth of hPaths) for (let d = 0; d < pth.len; d += 0.06) { const p = pth.at(d); solid.add(p.x, p.z, 0.06); }
      for (const h of tHouses) solid.add(h.x, h.z, h.s * 0.8);
      for (const t of towers) solid.add(t.x, t.z, t.s * 0.8);
      for (const c of steeples) solid.add(c.x, c.z, 0.1);
      for (const c of lighthousesAt) solid.add(c.x, c.z, 0.08);
      for (const c of landmarksAt) solid.add(c.x, c.z, c.r);
      for (const p of spotPts) solid.add(p.x, p.z, STAD_R * 2.35);
      for (let k = trees.length - 1; k >= 0; k--) { const t = trees[k]; if (solid.hit(t.x, t.z, t.s * 0.5)) trees.splice(k, 1); } }
    const LODK = opts.lodScale || 1; const forestTick = plantForest(THREE, root, trees, envI, night, 7.0 * LODK, 10.0 * LODK, 1.2, 1000, 0.6); // detailed trees out to ~7-10 units from the camera
    scatter(THREE, root, roundBox(THREE, 0.03), facade(THREE, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.25 }), night), towers, true);
    scatter(THREE, root, roundBox(THREE, 0.1), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.3 }), roofUnits, true); // city blocks: window grids floor by floor, lit at night
    if (lights.length) scatter(THREE, root, new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), lights, false);
    const clouds = [];
    if (false) for (let i = 0; i < 10; i++) { // (old 3D-ball clouds: replaced by the soft sprite clouds, so every cloud matches)
      const c = new THREE.Group(), cm = new THREE.MeshStandardMaterial({ color: 0xfff1e0, roughness: 1, transparent: true, opacity: 0.85 });
      for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.6 + r() * 0.7, 28, 18), cm); b.position.set((r() - 0.5) * 2.4, r() * 0.4, (r() - 0.5) * 1.2); b.scale.y = 0.55; c.add(b); }
      c.position.set(lerp(-26, 24, r()), 12.5 + r() * 2, lerp(-24, 8, r())); root.add(c); clouds.push({ c, x0: c.position.x });
    }
    if (night) {
      const pos = []; for (let i = 0; i < 2000; i++) { const th = r() * Math.PI * 2, ph = r() * 0.45 + 0.08; pos.push(Math.cos(th) * Math.cos(ph) * 150, Math.sin(ph) * 150, Math.sin(th) * Math.cos(ph) * 150); }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ map: softDot(THREE), color: new THREE.Color(2.2, 2.2, 2.3), size: 0.5, transparent: true, depthWrite: false, fog: false, toneMapped: false })));
      scene.add(new THREE.HemisphereLight(0x6680c4, 0x161b28, 0.6));
      const moon = new THREE.DirectionalLight(0xaec6ff, 1.05); moon.position.set(18, 22, -12); moon.castShadow = true; moon.shadow.mapSize.set(4096, 4096);  Object.assign(moon.shadow.camera, { left: -32, right: 32, top: 28, bottom: -28, near: 1, far: 90 }); scene.add(moon);
    } else {
      scene.add(new THREE.HemisphereLight(0xbcd6ff, 0x5a6238, 1.0));
      const sun = new THREE.DirectionalLight(0xfff0da, 2.5); sun.position.set(-20, 24, 14); sun.target.position.set(0, 0, 0);
      sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 28, bottom: -28, near: 1, far: 90 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
      scene.add(sun, sun.target);
    }
    const rigs = new Map(), SIZE = 0.44, R = STAD_R;
    for (const p of spotPts) {
      const g = emblems.get(p.id); if (!g) continue;
      const st = stadium(THREE, g.userData.team, R, night); st.g.position.set(p.x, ground(p.x, p.z) - 0.002, p.z); root.add(st.g); // (on its pad -- a fixed height sank the inland ones)
      rigs.set(p.id, { g, st, at: { x: p.x, y: ground(p.x, p.z) - 0.002, z: p.z }, size: SIZE, hover: R * 0.75 });
    }
    const tick = (s) => { neTick(s); waterN.offset.set(s * 0.008, s * 0.005); seaTick(s); clouds.forEach((c, i) => { c.c.position.x = c.x0 + s * 0.1 * (1 + (i % 3)); }); for (const [, rg] of rigs) rg.st.wave(s); };
    const flyN = geese(THREE, root, rng(66), 7, { x: [-16, 12], y: [1.4, 2.6], z: [-10, 8] }, 0.05, night);
    const lowClouds = cloudLayer(THREE, root, rng(91), 46, { x: [-30, 26], y: [9.8, 12.5], z: [-24, 18], s: [3, 7] }, night); // above the opening descent (a near cloud smeared into a 'stem')
    console.log(`[world] northeast: ${ships.length} ships on clear courses, ${trees.length} trees`);
    const fadeNear = (s, cam) => { if (!cam) return; for (const bl of balloons) { const d = bl.b.position.distanceTo(cam), k = clamp01((d - 1.2) / 2.2); bl.b.visible = k > 0.01; bl.b.traverse((m) => { if (m.material) { m.material.transparent = true; m.material.opacity = k; } }); } };
    const canN = canopy(trees, 0.5); return { lighthouses: lighthousesAt, water, terrainAt: ground, groundAt: (x, z) => Math.max(ground(x, z), canN(x, z)), clearance: 0.32, scene, root, map, rigs, tick: (s, cam) => { tick(s); lowClouds(s, cam); fadeNear(s, cam); flyN(s); forestTick(cam); }, P: map.P, size: SIZE, night, lmPops };
  }

  // ------------------------------------------------------------------ the camera "lens"
  // What turns the model into a miniature on film, like the Big Ten map spot:
  //   - motion blur + antialiasing: each video frame averages several sub-frames
  //     spread across a 180-degree shutter, each nudged by a sub-pixel (so even a
  //     still frame is supersampled),
  //   - tilt-shift depth of field: a thin-lens blur from the depth buffer, strong,
  //     so the map reads as a tabletop model with the team in focus,
  //   - aerial haze, a soft bloom on bright things, a warm grade and a vignette.
  function makePost(THREE, renderer, W, H, night) {
    const HF = THREE.HalfFloatType, rt = (w, h, depth) => {
      const t = new THREE.WebGLRenderTarget(w, h, { type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: !!depth });
      if (depth) { t.depthTexture = new THREE.DepthTexture(w, h); t.depthTexture.type = THREE.FloatType; }
      return t;
    };
    const scene = rt(W, H, true), accA = rt(W, H, false), accB = rt(W, H, false), q = Math.max(2, Math.round(W / 2)), qh = Math.max(2, Math.round(H / 2)); // (bloom at half size: at a quarter, small bright things -- sparkles, glints -- went blocky)
    const bA = rt(q, qh, false), bB = rt(q, qh, false);
    const meterRT = new THREE.WebGLRenderTarget(32, 18, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }), meterBuf = new Uint8Array(32 * 18 * 4);
    const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; quadScene.add(quad);
    const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const mk = (fs, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false }, extra || {}));
    // accumulate one sub-frame (additively, 1/K of it)
    // ACC_GAIN keeps the film's approved brightness: every look so far was tuned on frames that were effectively one
    // sub-frame at half strength (two sub-frames, the second overwriting the first), so the true average is halved
    let accN = 0, accum = accA; const ACC_GAIN = 0.5;
    const add = mk('uniform sampler2D tSrc; uniform sampler2D tAcc; uniform float uW; uniform float uFirst; varying vec2 vUv; void main() { vec3 c = texture2D(tSrc, vUv).rgb; if (!(c.r >= 0.0 && c.g >= 0.0 && c.b >= 0.0 && c.r < 6e4 && c.g < 6e4 && c.b < 6e4)) c = vec3(0.0); vec3 a = uFirst > 0.5 ? vec3(0.0) : texture2D(tAcc, vUv).rgb; gl_FragColor = vec4(a + c * uW, 1.0); }', // (a stray NaN pixel spread into black blocks)
      { tSrc: { value: null }, tAcc: { value: null }, uW: { value: 1 }, uFirst: { value: 1 } }); // (summed in the shader, ping-ponging two targets: additive blending into a half-float target silently did nothing here -- each sub-frame overwrote the last at 1/K strength, so frames got darker the more sub-frames the camera's speed called for, and there was no motion blur)
    // the exposure meter: each output texel averages a 6x6 grid of the frame's luminance (log2, packed into 0..1)
    const meter = mk(`uniform sampler2D tSrc; varying vec2 vUv;
      void main() { float s = 0.0; for (int j = 0; j < 6; j++) for (int i = 0; i < 6; i++) { vec2 o = (vec2(float(i), float(j)) + 0.5) / 6.0 - 0.5; vec3 c = texture2D(tSrc, vUv + o * vec2(1.0 / 32.0, 1.0 / 18.0)).rgb;
        s += log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4)); } gl_FragColor = vec4(clamp((s / 36.0 + 12.0) / 16.0, 0.0, 1.0), 0.0, 0.0, 1.0); }`, { tSrc: { value: null } });
    // bloom: bright parts, then a separable blur at quarter size
    const bright = mk('uniform sampler2D tSrc; uniform float uTh; uniform vec2 uPx; varying vec2 vUv; void main() { vec3 c = 0.25 * (texture2D(tSrc, vUv + uPx * vec2(-0.5, -0.5)).rgb + texture2D(tSrc, vUv + uPx * vec2(0.5, -0.5)).rgb + texture2D(tSrc, vUv + uPx * vec2(-0.5, 0.5)).rgb + texture2D(tSrc, vUv + uPx * vec2(0.5, 0.5)).rgb); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(c * smoothstep(uTh, uTh * 1.8, l), 1.0); }',
      { tSrc: { value: null }, uTh: { value: night ? 0.9 : 1.6 }, uPx: { value: new THREE.Vector2(1 / W, 1 / H) } });
    const blur = mk(`uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
      void main() { vec3 c = texture2D(tSrc, vUv).rgb * 0.2270;
        c += (texture2D(tSrc, vUv + uDir * 1.3846).rgb + texture2D(tSrc, vUv - uDir * 1.3846).rgb) * 0.3162;
        c += (texture2D(tSrc, vUv + uDir * 3.2308).rgb + texture2D(tSrc, vUv - uDir * 3.2308).rgb) * 0.0703;
        gl_FragColor = vec4(c, 1.0); }`, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    // the lens: depth of field (golden-angle disc, 48 taps, depth-aware so sharp things in front
    // don't smear backgrounds into them), haze, bloom, tone map, grade
    const lens = mk(`#include <common>
      uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tBloom;
      uniform float uNear; uniform float uFar; uniform float uFocus; uniform float uAperture; uniform float uMaxCoc; uniform vec2 uPx;
      uniform float uWhite; uniform vec3 uWhiteC; uniform vec3 uHaze; uniform float uHazeK; uniform float uBloom; uniform float uExposure; uniform float uNight; uniform float uVig; uniform float uCurve; uniform float uAspect; uniform float uAoR; uniform float uAoK; uniform float uFocal; uniform float uSat; uniform vec2 uTaps[48]; uniform float uTapS[48]; uniform vec2 uAoTaps[16];
      varying vec2 vUv;
      float lin(float d) { float z = d * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }
      float coc(float d) { return clamp(uAperture * abs(1.0 - uFocus / max(d, 1e-4)), 0.0, uMaxCoc); }
      vec3 aces(vec3 x) { x *= uExposure / 0.6; const float a = 2.51; const float b = 0.03; const float c = 2.43; const float d = 0.59; const float e = 0.14; return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0); }
      void main() {
        // curved earth: a gentle barrel warp (corners stay put, the middle is magnified), so the
        // horizon arches like a little planet -- in screen space, so nothing in the model distorts
        vec2 dd = (vUv - 0.5) * vec2(uAspect, 1.0); float rr = dot(dd, dd), rmax = 0.25 * (uAspect * uAspect + 1.0);
        vec2 uv = 0.5 + (vUv - 0.5) * (1.0 + uCurve * rr / rmax) / (1.0 + uCurve);
        float raw = texture2D(tDepth, uv).r, d0 = lin(raw), c0 = coc(d0);
        vec3 acc = texture2D(tColor, uv).rgb; float wsum = 1.0;
        if (c0 > 0.6) {
          // tap count follows the blur size (a 2 px blur doesn't need 48 samples); offsets precomputed
          int nT = int(clamp(c0 * c0 * 1.2 + 8.0, 8.0, 48.0));
          for (int i = 1; i < 48; i++) {
            if (i >= nT) break;
            vec2 tp = uTaps[i]; float r = tp.x * sqrt(48.0 / float(nT)) * c0; if (r > c0) break;
            vec2 o = vec2(tp.y, uTapS[i]) * r * uPx;
            float ds = lin(texture2D(tDepth, uv + o).r), cs = coc(ds);
            // a sample counts if it's blurry enough to reach here, or behind the center pixel
            float w = smoothstep(r - 1.0, r + 0.5, ds > d0 ? c0 : cs);
            acc += texture2D(tColor, uv + o).rgb * w; wsum += w;
          }
        }
        vec3 col = acc / wsum;
        // contact shadows (ambient occlusion from the depth buffer): darkening under trees, houses and
        // stadiums and in every crease -- what makes a model look like it's really sitting there
        if (raw < 0.99999 && uAoK > 0.0) {
          float rpx = clamp(uAoR * uFocal / d0, 2.0, 60.0), occ = 0.0;
          float rot = fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831, cr = cos(rot), sr = sin(rot);
          for (int i = 0; i < 16; i++) {
            vec2 a = uAoTaps[i], dir = vec2(a.x * cr - a.y * sr, a.x * sr + a.y * cr); // precomputed taps, one rotation per pixel
            float ds = lin(texture2D(tDepth, uv + dir * rpx * uPx).r), diff = d0 - ds;
            occ += smoothstep(0.0, uAoR * 0.35, diff) * (1.0 - smoothstep(uAoR * 1.5, uAoR * 4.0, diff));
          }
          col *= 1.0 - uAoK * occ / 16.0;
        }
        // aerial perspective: distant things fade toward the sky
        if (raw < 0.99999) col = mix(col, uHaze, (1.0 - exp(-d0 * uHazeK)) * 0.26); // scenery only, not the sky
        col += texture2D(tBloom, uv).rgb * uBloom;
        col = aces(col);
        col = pow(col, vec3(1.0 / 2.2));
        // grade: a touch more color and contrast, warm highlights (cool, moonlit blacks at night)
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(l), col, uSat);
        // natural greens (the reference's look): pull neon yellow-greens deeper and a little bluer
        float gr = clamp((col.g - max(col.r, col.b)) * 3.0, 0.0, 1.0) * (1.0 - uNight);
        col = mix(col, vec3(l) * vec3(0.86, 1.0, 0.9), gr * 0.22); col *= 1.0 - gr * 0.07;
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.15);
        col *= mix(vec3(1.02, 1.0, 0.97), vec3(0.95, 0.98, 1.06), uNight);
        // inside a cloud: everything goes to soft grey (a touch brighter up top), for the climb out of Branford
        col = mix(col, uWhiteC * (0.95 + 0.07 * vUv.y), uWhite);
        vec2 v = vUv - 0.5; col *= 1.0 - uVig * dot(v, v) * 1.6;
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }`, {
      tColor: { value: accA.texture }, tDepth: { value: scene.depthTexture }, tBloom: { value: bB.texture },
      uNear: { value: 0.01 }, uFar: { value: 500 }, uFocus: { value: 1 }, uAperture: { value: 6 }, uMaxCoc: { value: 14 }, uPx: { value: new THREE.Vector2(1 / W, 1 / H) },
      uWhite: { value: 0 }, uWhiteC: { value: night ? new THREE.Vector3(0.17, 0.2, 0.29) : new THREE.Vector3(0.88, 0.9, 0.93) }, uHaze: { value: new THREE.Color(night ? 0x1a2748 : 0xd8e6f0) }, uHazeK: { value: 0.02 }, uBloom: { value: night ? 0.9 : 0.35 }, uExposure: { value: 1 }, uNight: { value: night ? 1 : 0 }, uVig: { value: 0.35 }, uCurve: { value: 0 }, uAspect: { value: W / H }, uAoR: { value: 0.05 }, uAoK: { value: 0.55 }, uSat: { value: 1.2 },
      // golden-angle disc taps: x = radius fraction (sqrt(i/48)), y = cos; uTapS = sin. AO: 16 taps with their radii baked in
      uTaps: { value: Array.from({ length: 48 }, (_, i) => new THREE.Vector2(Math.sqrt(i / 48), Math.cos(i * 2.39996323))) }, uTapS: { value: Array.from({ length: 48 }, (_, i) => Math.sin(i * 2.39996323)) },
      uAoTaps: { value: Array.from({ length: 16 }, (_, i) => { const rr = 0.25 + 0.75 * ((i * 0.618 + 0.11) % 1), th = i * 2.39996; return new THREE.Vector2(Math.cos(th) * rr, Math.sin(th) * rr); }) }, uFocal: { value: H / (2 * Math.tan(18 * Math.PI / 180)) },
    });
    const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); };
    return {
      // one sub-frame of the scene into the running average
      sub(scn, cam, first, wgt) {
        renderer.setRenderTarget(scene); renderer.render(scn, cam);
        // ping-pong: read the running total from one target, write total + this sub-frame into the other
        if (first) accN = 0;
        const src = accN % 2 ? accB : accA, dst = accN % 2 ? accA : accB; accN++;
        add.uniforms.tSrc.value = scene.texture; add.uniforms.tAcc.value = src.texture; add.uniforms.uFirst.value = first ? 1 : 0; add.uniforms.uW.value = wgt * ACC_GAIN; pass(add, dst); accum = dst;
      },
      // the finished frame to the canvas
      finish(cam, o) {
        // auto-exposure: the frame's average brightness (geometric mean of luminance, from a 32x18 meter of
        // the linear image) nudges the exposure part-way toward a common level -- like a camera operator
        // riding the iris, so a forest shot and an open-field shot don't jump in brightness
        let k = 1;
        if (o.meter) { meter.uniforms.tSrc.value = accum.texture; pass(meter, meterRT); renderer.readRenderTargetPixels(meterRT, 0, 0, 32, 18, meterBuf);
          let sum = 0; for (let i = 0; i < 32 * 18; i++) sum += (meterBuf[i * 4] / 255) * 16 - 12; const lum = Math.pow(2, sum / (32 * 18)); this.lastLum = lum;
          k = Math.max(0.72, Math.min(1.45, Math.pow(o.meter.target / Math.max(1e-4, lum), o.meter.strength))); }
        o = Object.assign({}, o, { exposure: o.exposure * k });
        bright.uniforms.tSrc.value = accum.texture; pass(bright, bA); lens.uniforms.tColor.value = accum.texture;
        for (let i = 0; i < 6; i++) { // (six passes at half size reach about as far as two did at a quarter, smoothly)
          blur.uniforms.tSrc.value = bA.texture; blur.uniforms.uDir.value.set(1 / q, 0); pass(blur, bB);
          blur.uniforms.tSrc.value = bB.texture; blur.uniforms.uDir.value.set(0, 1 / qh); pass(blur, bA);
        }
        lens.uniforms.tBloom.value = bA.texture;
        const u = lens.uniforms; u.uWhite.value = o.white || 0; u.uNear.value = cam.near; u.uFar.value = cam.far; u.uFocus.value = o.focus; u.uAperture.value = o.aperture; u.uExposure.value = o.exposure; u.uHazeK.value = o.haze; u.uCurve.value = o.curve || 0; u.uAoR.value = o.aoR || 0.05; u.uSat.value = o.sat || 1.2; u.uAoK.value = (o.aoK != null ? o.aoK : 0.55) * 0.45; u.uFocal.value = H / (2 * Math.tan(cam.fov * Math.PI / 360));
        pass(lens, null);
      },
      dispose() { for (const t of [scene, accA, accB, bA, bB, meterRT]) t.dispose(); },
    };
  }

  // ------------------------------------------------------------------ render
  async function render(host, opts) {
    const w = await Logo3D._world(); if (!w) return null;
    const { THREE } = w.L3, renderer = w.renderer, night = !!opts.night;
    const cv = renderer.domElement, W = cv.width, H = cv.height;
    const prevShadow = renderer.shadowMap.enabled, prevExp = renderer.toneMappingExposure;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMappingExposure = night ? 1.15 : 1.0;
    const emblems = new Map();
    for (const t of [...opts.branford.teams, ...opts.northeast.teams]) {
      const g = await w.emblem(t); g.userData.team = t; g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; } }); emblems.set(t.id, g);
    }
    const BR = buildBranford(THREE, opts, w.env, emblems), NE = buildNortheast(THREE, opts, w.env, emblems);
    // a soft fill light from the camera: stadiums and emblems seen from their shady side still read bright
    for (const W0 of [BR, NE]) { const f = new THREE.DirectionalLight(0xfff6ea, night ? 0.3 : 0.75); W0.scene.add(f, f.target); W0.fill = f; }
    { const cv2 = document.createElement('canvas'); cv2.width = 1024; cv2.height = 512; const x = cv2.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 512);
      if (night) { gr.addColorStop(0, '#050a1c'); gr.addColorStop(0.45, '#13244a'); gr.addColorStop(0.5, '#2a3c66'); gr.addColorStop(0.55, '#101624'); gr.addColorStop(1, '#05070c'); }
      else { gr.addColorStop(0, '#3d86d8'); gr.addColorStop(0.35, '#7fb6ea'); gr.addColorStop(0.49, '#e4eef5'); gr.addColorStop(0.52, '#8aa070'); gr.addColorStop(1, '#4a5a38'); }
      x.fillStyle = gr; x.fillRect(0, 0, 1024, 512);
      if (!night) { const sx = 1024 * 0.62, sy = 512 * 0.36, sg = x.createRadialGradient(sx, sy, 0, sx, sy, 60); sg.addColorStop(0, 'rgba(255,248,225,1)'); sg.addColorStop(1, 'rgba(255,248,225,0)'); x.fillStyle = sg; x.fillRect(0, 0, 1024, 512); }
      const et = new THREE.CanvasTexture(cv2); et.mapping = THREE.EquirectangularReflectionMapping; et.colorSpace = THREE.SRGBColorSpace;
      const pm = new THREE.PMREMGenerator(renderer), skyEnv = pm.fromEquirectangular(et).texture; pm.dispose();
      for (const W2 of [BR.water, NE.water]) { W2.material.envMap = skyEnv; W2.material.envMapIntensity = night ? 0.7 : 1.0; W2.material.roughness = night ? 0.1 : 0.16; W2.material.needsUpdate = true; } }
    const camera = new THREE.PerspectiveCamera(36, W / H, 0.02, 300);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const at = (S, id) => { const rg = S.rigs.get(id); return rg ? rg.at : { x: 0, y: 0, z: 0 }; };
    const center = (S, ids) => { const ps = ids.map((id) => at(S, id)); if (!ps.length) return { x: 0, y: 0, z: 0 }; return { x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps[0].y, z: ps.reduce((a, p) => a + p.z, 0) / ps.length }; };
    const bs = (k) => (opts.branford.spots.find((s) => s.key === k) || { ids: [] }).ids, ns = (k) => (opts.northeast.spots.find((s) => s.key === k) || { ids: [] }).ids;
    const BC = (k) => center(BR, bs(k)), NC = (k) => center(NE, ns(k));
    // entrances rotate through four styles, so no two neighbors arrive the same way
    const STYLES = ['rise', 'drop', 'beam', 'spin'];
    let styleN = 0;
    const rise = (ids, t0, step) => ids.map((id, i) => ({ id, t: t0 + i * step, style: STYLES[styleN++ % STYLES.length] }));
    const LM = opts.landmarks || {};
    const lp = (S, k) => (LM[k] ? S.P(LM[k].lat, LM[k].lon) : { x: 0, z: 0 });
    // the finale formation: two arched rows in the sky over Connecticut and Massachusetts,
    // Branford League on top, Family League below, all facing the camera
    const formation = (() => {
      const c = NE.P(42.05, -72.4), center = { x: c.x, y: 2.6, z: c.z + 1.0 }, GAP = 0.92, slots = new Map();
      const rowOf = (teams, y) => teams.forEach((t, i) => { const off = (i - (teams.length - 1) / 2) * GAP; slots.set(t.id, { x: center.x + off, y: center.y + y - off * off * 0.012, z: center.z - off * off * 0.03 }); });
      rowOf(opts.branford.teams, 0.55); rowOf(opts.northeast.teams, -0.55);
      const wide = Math.max(opts.branford.teams.length, opts.northeast.teams.length) * GAP;
      return { center, slots, scale: 0.78, dist: (wide * 0.56) / Math.tan((camera.fov * Math.PI) / 360) / camera.aspect + 0.6 };
    })();
    const shots = [], bank = [];
    // Branford -> Northeast: the camera keeps climbing off Branford up into a cloud layer; the clouds
    // close in until the picture is all grey (WHITE), the maps swap inside it, and it clears onto a much
    // bigger view of the Northeast, still drifting upward as that map's own deck parts below it
    const NE_IN = { pos: null, look: null }; // where the Northeast's first shot starts (set with its shots)
    // the hand-off is between two copies of the same cloud carpet, laid out identically under each
    // camera -- so the dissolve happens behind clouds that don't change. Then the Northeast's parts.
    const CARPET_V = V(0.05, -9.4, -6.0), carpet = (S, at, ne, dv = V(0, -3.7, -2.4), n = 130, rad = 6.5) => {
      const tx = [0, 1, 2, 3].map((k) => cloudTex(THREE, 950 + k * 13)), rr = rng(717), c0 = at.clone().add(dv);
      for (let i = 0; i < n; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx[i % 4], transparent: true, depthWrite: false, fog: false, color: night ? 0xa4b0cc : 0xffffff, opacity: night ? 0.5 : 0.96 })), sz = 1.5 + rr() * 2.3, a = rr() * Math.PI * 2, rd = Math.sqrt(rr()) * rad;
        const off = V(Math.cos(a) * rd, (rr() - 0.5) * 1.3, Math.sin(a) * rd * 0.75); sp.scale.set(sz, sz * 0.55, 1); sp.position.copy(c0).add(off); S.root.add(sp);
        bank.push({ sp, sz, op: night ? 0.92 : 0.96, ne, home: sp.position.clone(), out: V(off.x, 0, off.z).normalize(), dl: rd / rad * 0.7 + rr() * 0.3 }); } };
    // framing helpers: the height emblems float at, and how far a group of stadiums spreads
    const fy = (S) => { const rg = [...S.rigs.values()][0]; return rg ? rg.at.y + rg.hover + rg.size * 0.5 : 0.3; };
    // never a dead stop: eased moves keep most of their speed at the ends (the smoothing carries them across)
    const flow = (u) => lerp(u, ease(u), 0.35);
    // A fly-by pass: the camera trucks along a straight line beside a group of stadiums at a steady speed,
    // its aim leading a little the way it travels, so they slide by with real parallax; each one arrives
    // just as the camera comes up on it (in order along the path). o: { yaw (travel heading), D (how far
    // to the side), len (extra run beyond the group), h0/h1 (heights), t0/step (earliest arrival, spacing) }
    const pass = (S, ids, d, o) => {
      const c = center(S, ids), dir = V(Math.cos(o.yaw), 0, Math.sin(o.yaw)), n = V(-dir.z, 0, dir.x).multiplyScalar(o.side || 1);
      const proj = ids.map((id) => { const p = at(S, id); return { id, k: (p.x - c.x) * dir.x + (p.z - c.z) * dir.z }; }).sort((a, b) => a.k - b.k);
      const half = Math.max(0.2, ...proj.map((q) => Math.abs(q.k))) + (o.len || 0.6), L = half * 2;
      let tl = -1; const rs = proj.map((q, i) => { const tt = Math.max(o.t0 != null ? o.t0 : 0.3, tl + (o.step || 0.55), ((q.k + half) / L) * d - 0.9); tl = tt; return { id: q.id, t: Math.min(tt, d - 0.9), style: STYLES[styleN++ % STYLES.length] }; });
      const line = (u) => { const x = (u - 0.5) * L; return V(c.x + dir.x * x + n.x * o.D * lerp(1, o.in || 0.9, u), lerp(o.h0, o.h1, u), c.z + dir.z * x + n.z * o.D * lerp(1, o.in || 0.9, u)); };
      // (o.from: start from where the last shot ended -- then it runs straight from there to the end of its line)
      const P1 = line(1), P0 = o.from || line(0);
      return { S, d, rise: rs, cam: (u) => { const e = lerp(u, ease(u), 0.15), x = (e - 0.5) * L;
        return { pos: P0.clone().lerp(P1, e).add(V(0, Math.sin(Math.PI * e) * (o.arc || 0), 0)), look: V(c.x + dir.x * x * 0.35, o.ly, c.z + dir.z * x * 0.35) }; } };
    };
    const spread = (S, ids) => { const c = center(S, ids); return Math.max(0, ...ids.map((id) => { const p = at(S, id); return Math.hypot(p.x - c.x, p.z - c.z); })); };
    // ---- Branford League (about 31 s)
    { const S = BR, Y = fy(S), Ld = BC('leetes'), C = BC('conifer'), Hh = BC('hotchkiss'), M = BC('milo'), NW = BC('northwest'), dock = lp(S, 'stonyCreekDock'), green = lp(S, 'green'), q = lp(S, 'quarry'), pt = lp(S, 'branfordPoint');
      const dist = (ids, k) => 0.55 + spread(S, ids) * k; let HK, MI, BA;
      // 1. establishing: high over the Sound, drifting in toward the Thimble Islands
      //    -- it opens ABOVE a bank of clouds and dives straight through them: the reveal
      shots.push({ S, d: 3.4, card: { league: opts.branford.league, at: 1.8 }, cam: (u) => { const e = flow(u), dv = easeOut(clamp01(u * 1.35)); return { pos: V(lerp(dock.x - 3.4, dock.x - 1.1, e), lerp(8.5, 1.7, dv), lerp(dock.z + 7.2, dock.z + 3.7, e)), look: V(lerp(dock.x - 1.6, lerp(dock.x, Ld.x, 0.6), e), lerp(2.0, 0, dv), lerp(dock.z + 2.5, lerp(dock.z, Ld.z, 0.6), e)) }; } }); // (past the islands -- aimed at Stony Creek's stadiums, not the dock)
      { // the cloud bank the opening dives through: thick, soft, sunlit on top; it only thins right at the lens
        const tx = [0, 1, 2, 3].map((k) => cloudTex(THREE, 900 + k * 17)), rr = rng(313);
        for (let i = 0; i < 70; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx[i % 4], transparent: true, depthWrite: false, fog: false, color: night ? 0x8a96b4 : 0xffffff, opacity: night ? 0.5 : 0.96 })), sz = 1.2 + rr() * 1.8;
          sp.scale.set(sz, sz * 0.55, 1); sp.position.set(dock.x - 3.2 + (rr() - 0.5) * 6, 3.6 + rr() * 1.8, dock.z + 6.6 + (rr() - 0.5) * 4); S.root.add(sp); bank.push({ sp, sz }); } }
      // 2. a high glide in over the islands and ferries to Stony Creek as its three arrive
      { const D = dist(bs('leetes'), 1.9); shots.push({ S, d: 4.6, rise: rise(bs('leetes'), 1.7, 0.55), cam: (u) => { const e = ramp(u); return { pos: V(lerp(dock.x - 0.6, Ld.x - 0.1, e), lerp(0.75, Y + 0.48, ease(u)), lerp(dock.z + 1.9, Ld.z + D * 1.25, e)), look: V(lerp(lerp(dock.x, Ld.x, 0.6), Ld.x, e), lerp(0.02, Y - 0.04, u), lerp(lerp(dock.z, Ld.z, 0.6), Ld.z, e)) }; } }); }
      // 3. whip pan west, settling high over Conifer as its stadium slams down
      { const D = 0.75; shots.push({ S, d: 3.4, rise: rise(bs('conifer'), 0.6, 0), shake: [0.62 + 0.45], cam: (u) => { const wp = easeOut(clamp01(u / 0.25)), cu = clamp01((u - 0.2) / 0.8), wd = V(C.x - Ld.x, 0, C.z - Ld.z).normalize().multiplyScalar(0.75 * cu); return { pos: V(lerp(Ld.x - 0.1, C.x + 0.3, wp) + wd.x, lerp(Y + 0.48, Y + 0.34, wp) + cu * 0.08, lerp(Ld.z + 1.2, C.z + D * 1.2, wp) + wd.z), look: V(lerp(Ld.x, C.x, wp) + wd.x * 0.5, Y - 0.01, lerp(Ld.z, C.z, wp) + wd.z * 0.5) }; } }); } // (after the whip it keeps drifting on the way it was going)
      // (the route runs east to west and back once: Conifer -> along Milo's three -> on to Bababooey in the
      // northwest -> back over the town to Hotchkiss Grove -> up into the clouds; each leg leaves at the
      // speed and heading the last one arrived with, so nothing brakes at a corner)
      const vEnd = (sh) => sh.cam(1).pos.clone().sub(sh.cam(0.99).pos).multiplyScalar(100 / sh.d), vStart = (sh) => sh.cam(0.01).pos.clone().sub(sh.cam(0).pos).multiplyScalar(100 / sh.d), CF = shots[shots.length - 1];
      // 4. west along Milo's three, between them and Hotchkiss Grove, each landing as the camera comes up on it
      { const D = dist(bs('milo'), 1.0); shots.push(MI = pass(S, bs('milo'), 5.4, { yaw: Math.PI, side: -1, D, len: 0.35, h0: Y + 0.5, h1: Y + 0.4, ly: Y - 0.02, t0: 0.9, step: 0.8, in: 0.9, from: CF.cam(1).pos })); }
      // 5. on northwest to Bababooey, arriving slow as it lands
      const B1 = V(NW.x + 0.2, Y + 0.3, NW.z + 0.6);
      { const M0 = MI.cam(1).pos, vM = vEnd(MI); shots.push(BA = { S, d: 5.0, rise: rise(bs('northwest'), 1.8, 0), shake: [1.8 + 0.45], cam: (u) => ({ pos: herm(M0, vM.clone().multiplyScalar(5.0), B1, B1.clone().sub(M0).multiplyScalar(0.15), u).add(V(0, Math.sin(Math.PI * u) * 0.25, 0)), look: V(lerp(M.x, NW.x, ease(clamp01(u * 1.6))), Y - 0.03, lerp(M.z, NW.z, ease(clamp01(u * 1.6)))) }) }); }
      // 6. back southeast, up over the town, to the start of the Hotchkiss pass; 7. east along Hotchkiss Grove's four
      { const D = dist(bs('hotchkiss'), 1.45) * 0.95; HK = pass(S, bs('hotchkiss'), 5.8, { yaw: 0, side: 1, D, len: 0.55, h0: Y + 0.52, h1: Y + 0.44, ly: Y - 0.02, t0: 0.6, step: 0.6, in: 0.85 });
        const H0 = HK.cam(0).pos, vB0 = vEnd(BA), vH0 = vStart(HK), TD = 2.8;
        shots.push({ S, d: TD, cam: (u) => { const k = ease(clamp01((u - 0.15) / 0.7)); return { pos: herm(B1, vB0.clone().multiplyScalar(TD), H0, vH0.clone().multiplyScalar(TD), u).add(V(0, Math.sin(Math.PI * u) * 0.5, 0)), look: V(lerp(NW.x, Hh.x - 0.4, k), Y - 0.04, lerp(NW.z, Hh.z, k)) }; } });
        shots.push(HK); }
      // 8. pull up and away over the whole town (into the climb below)
      { const H1 = HK.cam(1).pos, vH1 = vEnd(HK), A = V(-0.1, 4.4, 5.6), vA = V(0.2, 4.2, 1.8).multiplyScalar(0.5 / 2.6), PD = 2.4;
        shots.push({ S, d: PD, cam: (u) => ({ pos: herm(H1, vH1.clone().multiplyScalar(PD), A, vA.clone().multiplyScalar(PD), u), look: V(lerp(Hh.x, 0.15, ease(u)), lerp(Y - 0.04, 0, ease(u)), lerp(Hh.z, -0.6, ease(u))) }) }); }
      // ...and keeps climbing, up into the clouds; inside them, it becomes the Northeast
      { const ce = V(0.1, 9.4, 7.4), cl = ce.clone().add(CARPET_V), l1 = V(0.15, 0, -0.6);
        // up into the layer, never stopping: it is still climbing when the picture has gone all grey
        const A = V(-0.1, 4.4, 5.6), E = V(0.1, 8.6, 7.4), lE = V(0.2, 5.6, 1.2), D = 2.6;
        shots.push({ S, d: D, cam: (u) => ({ pos: herm(A, E.clone().sub(A).multiplyScalar(0.5), E, V(0, 1.6, 0.5).multiplyScalar(D), u), look: herm(l1, V(0, 0, 0), lE, V(0, 2.0, 0.4).multiplyScalar(D), u) }) });
        // the layer it climbs up through: lying just under where it ends up, wide and thick, so as it rises
        // more and more of it comes between the lens and the town below until it is all cloud
        carpet(S, E, false, V(0, -1.3, -4.5), 280, 12); }
    }
    // ---- Family League (about 31 s)
    { const S = NE, Y = fy(S), Bc = NC('branford'), SM = NC('smithfield'), BO = NC('boston'), DO = NC('dover'), SP = NC('springfield'), SC = NC('statecollege');
      const dist = (ids, k) => 1.6 + spread(S, ids) * k; let DV, SPEND;
      { const p0 = V(Bc.x + 2.4, 10.6, Bc.z + 13.5), l0 = V(Bc.x + 1.2, 0, Bc.z - 2); NE_IN.pos = p0; NE_IN.look = l0; carpet(S, p0, true);
        // clears onto the big view: high over the whole region, still rising and backing off a little,
        // then sweeping down toward Branford's stadiums
        const up0 = V(1.1, 0.25, 0.2); // (a slow sweep across the whole region as it rises: at this height anything less reads as a freeze)
        shots.push(NE_IN.shot = { S, d: 3.2, card: { league: opts.northeast.league, at: 1.7 }, cam: (u) => { const t = u * 3.2, dn = ease(clamp01((u - 0.45) / 0.55));
          const lo = V(Bc.x + 1.0, 3.0, Bc.z + 5.2), loL = V(Bc.x, Y, Bc.z);
          return { pos: p0.clone().addScaledVector(up0, t).lerp(lo, dn), look: l0.clone().addScaledVector(up0, t * 0.55).lerp(loL, dn) }; } }); }
      { const D = dist(ns('branford'), 2.0) * 0.72; shots.push({ S, d: 4.6, rise: rise(ns('branford'), 0.4, 0.62), cam: (u) => { const a = lerp(-0.6, 0.55, flow(u)); return { pos: V(Bc.x + Math.sin(a) * D, Y + lerp(0.75, 0.45, u), Bc.z + Math.cos(a) * D), look: V(Bc.x, Y - 0.05, Bc.z) }; } }); }
      // (the route runs up the coast -- Branford -> Smithfield -> Boston -> Dover -- then back west: a circle
      // round Abby's in Springfield on the way, and a quick high hop on to State College; legs hand their
      // speed and heading on, so nothing brakes at a corner)
      const vEnd = (sh) => sh.cam(1).pos.clone().sub(sh.cam(0.99).pos).multiplyScalar(100 / sh.d);
      const yawTo = (p, q) => Math.atan2(q.x - p.x, q.z - p.z), look = (p, yw, r, y) => V(p.x + Math.sin(yw) * r, y, p.z + Math.cos(yw) * r);
      const turn = (pos, from, to, k, y0, y1) => { const yb = yawTo(pos, from), yf = yawTo(pos, to); let dy = yf - yb; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        return look(pos, yb + dy * k, lerp(Math.hypot(from.x - pos.x, from.z - pos.z), Math.hypot(to.x - pos.x, to.z - pos.z), k), lerp(y0, y1, k)); };
      const BOE = V(BO.x - 0.5, Y + 0.85, BO.z + 3.0), SMV = V(SM.x - 0.4, Y + 0.9, SM.z + 2.4);
      // Dover from the south, looking north at its two; then the camera keeps that same northward gaze as it
      // slides west toward Springfield
      const DVE = V(DO.x - 0.4, Y + 0.8, DO.z + 2.6), oR = 2.6, oH = Y + 0.9, OD = 3.4, TAU = Math.PI * 2, aA = 0;
      // Springfield: no loop -- the camera eases in on Abby's from the south-east, gazing at it, drifts slowly
      // west past it while it lands, then hops on to State College
      const HD = 3.0, LD = 1.8, P1 = V(SP.x + 1.0, oH, SP.z + 2.8), vS = V(-0.55, 0, -0.08), P2 = P1.clone().add(vS.clone().multiplyScalar(LD));
      const vDV = P1.clone().sub(DVE).multiplyScalar(0.35 / HD); // (already easing west as it leaves Dover)
      // on from Branford past Smithfield (from its south side) and up to Boston
      { const BRS = shots[shots.length - 1], X0 = BRS.cam(1).pos, vX = vEnd(BRS), vM = BOE.clone().sub(X0).multiplyScalar(1 / 6.6), vBO = DVE.clone().sub(BOE).multiplyScalar(1 / 5.0);
        shots.push({ S, d: 3.5, rise: rise(ns('smithfield'), 1.0, 0), shake: [1.0 + 0.45], cam: (u) => { const pos = herm(X0, vX.clone().multiplyScalar(3.5), SMV, vM.clone().multiplyScalar(3.5), u); return { pos, look: turn(pos, Bc, SM, ease(clamp01(u * 1.8)), Y - 0.05, Y - 0.05) }; } });
        shots.push({ S, d: 3.1, rise: rise(ns('boston'), 1.0, 0.6), cam: (u) => { const pos = herm(SMV, vM.clone().multiplyScalar(3.1), BOE, vBO.clone().multiplyScalar(3.1), u); return { pos, look: V(lerp(SM.x, BO.x, ease(u)), Y - 0.05, lerp(SM.z, BO.z, ease(u))) }; } });
        // north up to Dover, eyes on its two as they land
        shots.push(DV = { S, d: 5.0, rise: rise(ns('dover'), 1.2, 0.9), cam: (u) => { const pos = herm(BOE, vBO.clone().multiplyScalar(5.0), DVE, vDV.clone().multiplyScalar(5.0), u), k = ease(clamp01(u * 1.5));
          return { pos, look: V(lerp(BO.x, DO.x - 0.4, k), Y - 0.05, lerp(BO.z, DO.z, k)) }; } }); }
      // west to Springfield, still gazing north (Abby's comes in from the side and lands), then once round it
      { shots.push({ S, d: HD, rise: rise(ns('springfield'), 2.4, 0), cam: (u) => { const pos = herm(DVE, vDV.clone().multiplyScalar(HD), P1, vS.clone().multiplyScalar(HD), u).add(V(0, Math.sin(Math.PI * u) * 0.4, 0));
          return { pos, look: turn(pos, V(DO.x - 0.4, 0, DO.z), SP, ease(clamp01(u * 1.3)), Y - 0.05, Y - 0.05) }; } });
        shots.push({ S, d: LD, cam: (u) => ({ pos: P1.clone().add(vS.clone().multiplyScalar(LD * u)), look: V(SP.x, Y - 0.05, SP.z) }) });
        // ...then a quick, high hop on to State College, and a short drift round Chase's
        const X0 = P2, vX = vS, r0 = Math.hypot(1.6, 2.2), b0 = Math.atan2(1.6, 2.2), scP = (b) => V(SC.x + Math.sin(b) * r0, Y + 0.45, SC.z + Math.cos(b) * r0), SB = 2.8, bS = 0.45, FD = 3.4;
        const vB = V(Math.cos(b0), 0, -Math.sin(b0)).multiplyScalar(r0 * bS / SB);
        shots.push({ S, d: FD, rise: rise(ns('statecollege'), 2.2, 0), shake: [2.2 + 0.45], cam: (u) => { const pos = herm(X0, vX.clone().multiplyScalar(FD), scP(b0), vB.clone().multiplyScalar(FD), u).add(V(0, Math.sin(Math.PI * Math.pow(u, 0.7)) * 2.4, 0)); // (climbs early, so leaving Springfield the ground doesn't race by)
          return { pos, look: turn(pos, SP, SC, ease(clamp01(u * 2.2)), Y - 0.05, Y) }; } });
        shots.push({ S, d: SB, cam: (u) => ({ pos: scP(b0 + bS * u), look: V(SC.x, Y - 0.03, SC.z) }) }); SPEND = scP(b0 + bS); }
      // finale: everyone comes together. Branford League sweeps in over Long Island Sound,
      // Family League lifts off its stadiums, and all of them meet in the sky over New England.
      const FC = formation.center, CAM = V(FC.x + 0.2, FC.y + 0.9, FC.z + formation.dist);
      shots.push({ S, d: 6.4, finale: true, cam: (u) => { const e = lerp(u, ease(u), 0.6); return { pos: V(lerp(SPEND.x, CAM.x, e), lerp(SPEND.y, CAM.y, e) + Math.sin(u * Math.PI) * 1.4, lerp(SPEND.z, CAM.z, e)), look: V(lerp(SC.x, FC.x, e), lerp(Y, FC.y - 0.45, e), lerp(SC.z, FC.z, e)) }; } });
      shots.push({ S, d: 2.6, hold: true, cam: (u) => { const a = u * 0.5, dx = CAM.x - FC.x, dz = CAM.z - FC.z, k = 1 - 0.12 * u; // a slow arc round them, easing in
        return { pos: V(FC.x + (dx * Math.cos(a) - dz * Math.sin(a)) * k, CAM.y - u * 0.15, FC.z + (dx * Math.sin(a) + dz * Math.cos(a)) * k), look: V(FC.x, FC.y - 0.45, FC.z) }; } });
    }
    let t = 0; for (const s of shots) { s.t0 = t; t += s.d; }
    const total = t, finaleShot = shots.find((s) => s.finale), trackEnd = finaleShot.t0 + 3.6;
    const rises = new Map(); for (const s of shots) for (const r2 of s.rise || []) rises.set(r2.id, { t: s.t0 + r2.t, S: s.S, style: r2.style });
    const shakes = []; for (const [, r2] of rises) if (r2.style === 'drop') shakes.push(r2.t + 0.45); // every hard landing shakes the camera
    // overlay slots for the desk (names, league cards)
    const slots = [];
    for (const s of shots) if (s.card) slots.push({ kind: 'gap', league: s.card.league, at: s.t0 + s.card.at, half: 1.1 });
    const order = [...rises.entries()].sort((a, b) => a[1].t - b[1].t);
    order.forEach(([id, r2], i) => { const next = order[i + 1] ? order[i + 1][1].t : r2.t + 1.2; const tm = emblems.get(id).userData.team; slots.push({ kind: 'team', id, league: tm.league, at: r2.t + 0.4, half: Math.max(0.3, Math.min(0.75, (next - r2.t) / 2)) }); });
    slots.sort((a, b) => a.at - b.at);
    // the finale's fireworks: big bursts behind the formation once everyone has arrived
    const finaleFw = [];
    { const FC = formation.center, rr = rng(777);
      for (let k = 0; k < (night ? 9 : 0); k++) { // night only: by day, behind the depth of field, they read as blurred pastel smudges
        const cc = new THREE.Color().setHSL(rr(), 0.95, 0.62), cx = FC.x + (rr() - 0.5) * 9, cy = FC.y + 0.6 + rr() * 2.2, cz = FC.z - 2.5 - rr() * 2.5, rad = 0.8 + rr() * 0.7, start = 3.2 + k * 0.42 + rr() * 0.3, per = 2.4 + rr() * 0.8;
        const fw = makeFirework(THREE, NE.scene, { x: cx, y: cy, z: cz, y0: cy - 2.2, rad, N: 220, size: 0.1, color: cc, period: per, phase: 0, seed: 900 + k, light: k % 2 === 0 ? 1.6 : 0, ground: 0.12 }); // (a light on every other one: plenty of color on the land)
        finaleFw.push({ tick: (ft) => fw(ft - start), start, per });
      } }
    // beam meshes reused per arrival
    const beamMat = () => softBeam(THREE, 0xffffff, 0, 1.4); // a column of light up from the stadium, fading as it rises
    for (const S of [BR, NE]) for (const [, rg] of S.rigs) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(rg.size * 0.35, rg.size * 0.5, rg.size * 12, 24, 1, true), beamMat()); b.position.set(rg.at.x, rg.at.y + rg.size * 6, rg.at.z); S.root.add(b); rg.beam = b;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(rg.g.userData.team.color || '#fff'), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(rg.at.x, rg.at.y + 0.004, rg.at.z); S.root.add(ring); rg.ring = ring;
    }
    // One flowing camera: each shot glides out of where the last one ended (over its first
    // ~0.9 s, eased, so a far jump becomes a fast swoop the motion blur smears) instead of
    // cutting. Only the flash between the two maps is a real cut.
    const GLIDE = 0.9;
    let camRaw = (sTime) => {
      let si = 0; while (si < shots.length - 1 && sTime >= shots[si + 1].t0) si++;
      const sh = shots[si], c = sh.cam(clamp01((sTime - sh.t0) / sh.d)), prev = shots[si - 1], dt = sTime - sh.t0;
      if (!prev || prev.S !== sh.S || dt >= GLIDE) return Object.assign(c, { S: sh.S });
      const p = prev.cam(1), k = ease(clamp01(dt / Math.min(GLIDE, sh.d * 0.5)));
      return { pos: p.pos.clone().lerp(c.pos, k), look: p.look.clone().lerp(c.look, k), S: sh.S };
    };
    // ...and smoothed in time (a Gaussian over about +-0.9 s): every shot eases in and out, so the raw
    // path slows to a near-stop at each hand-off; averaged, it keeps flowing through them instead, with
    // the same framing. Not across the cut between the maps, and not around the climb into the Northeast,
    // which is continuous by design and has to stay exactly registered with its cloud deck.
    const SMK = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((k) => [k * 0.15, Math.exp(-Math.pow(k * 0.15, 2) / (2 * 0.42 * 0.42))]);
    const camRaw0 = camRaw;
    camRaw = (sTime) => {
      const c0 = camRaw0(sTime), tH = NE_IN.shot ? NE_IN.shot.t0 : -99, blend = clamp01((Math.abs(sTime - tH) - 1.0) / 0.8);
      if (blend <= 0) return c0;
      const P = V(0, 0, 0), L = V(0, 0, 0); let w = 0;
      for (const [dt, wk] of SMK) { const tt = Math.max(0, Math.min(total, sTime + dt)); const c = camRaw0(tt); // (held at the ends, not dropped: dropping taps as they crossed 0 made the opening judder)
        if (c.S !== c0.S) continue; P.addScaledVector(c.pos, wk); L.addScaledVector(c.look, wk); w += wk; }
      return { pos: c0.pos.clone().lerp(P.multiplyScalar(1 / w), blend), look: c0.look.clone().lerp(L.multiplyScalar(1 / w), blend), S: c0.S };
    };
    // never into the treetops (or a hillside): the camera keeps a minimum height over the ground,
    // easing up over it rather than snapping
    const camFor = (sTime) => {
      const c = camRaw(sTime), S2 = c.S; if (!S2 || !S2.groundAt) return c;
      let gmax = -1e9; for (const [dx, dz] of [[0, 0], [0.04, 0], [-0.04, 0], [0, 0.04], [0, -0.04]]) gmax = Math.max(gmax, S2.groundAt(c.pos.x + dx * (S2 === NE ? 8 : 1), c.pos.z + dz * (S2 === NE ? 8 : 1)));
      const floor = gmax + S2.clearance; if (c.pos.y < floor + S2.clearance) { const need = floor + S2.clearance; c.pos.y = c.pos.y < floor ? floor + (need - floor) * 0.5 : c.pos.y + (need - c.pos.y) * 0.5 * clamp01((need - c.pos.y) / S2.clearance); }
      return c;
    };
    // ---- frame
    cv.style.opacity = 1; host.appendChild(cv);
    let curScene = null;
    const place = (S, rg, sTime, style, since) => {
      const g = rg.g, base = rg.at.y + rg.hover + rg.size * 0.5, bob = Math.sin(sTime * 1.6 + rg.at.x * 3) * rg.size * 0.03;
      const k = clamp01(since / 0.8), yawTo = Math.atan2(camera.position.x - rg.at.x, camera.position.z - rg.at.z); // (always facing the camera, from any side)
      let y = base, sc = 1, spin = 0;
      if (style === 'rise') { const kr = clamp01(since / 0.55); y = base + lerp(-rg.size * 2.2, 0, backOut(kr)); sc = lerp(0.5, 1, easeOut(kr)); spin = (1 - easeOut(kr)) * 2.2; }
      else if (style === 'drop') { const kd = clamp01(since / 0.45); y = base + rg.size * 14 * (1 - kd * kd) - (since > 0.45 && since < 0.7 ? Math.sin((since - 0.45) / 0.25 * Math.PI) * rg.size * 0.25 : 0); spin = (1 - kd) * 0.6; }
      else if (style === 'beam') { sc = easeOut(clamp01((since - 0.15) / 0.45)); spin = (1 - sc) * 3; }
      else if (style === 'spin') { const ks = clamp01(since / 0.55); y = base + lerp(-rg.size * 1.2, 0, easeOut(ks)); spin = (1 - easeOut(clamp01(since / 0.75))) * Math.PI * 6; sc = lerp(0.3, 1, easeOut(ks)); }
      g.position.set(rg.at.x, y + bob, rg.at.z); g.scale.setScalar(rg.size * Math.max(0.001, sc)); g.rotation.set(0, yawTo + spin, 0); // (upright: a lean-back toward a high camera read as a tilt)
      // burst ring on landing, light beam for the beam entrance
      const land = style === 'drop' ? since - 0.45 : since - 0.15, bk = clamp01(land / 0.7);
      rg.ring.material.opacity = land > 0 ? Math.pow(1 - bk, 2) * 0.5 : 0; rg.ring.scale.setScalar(rg.size * lerp(0.5, 2.2, easeOut(bk)));
      rg.beam.material.opacity = style === 'beam' ? Math.max(0, Math.sin(clamp01(since / 1.2) * Math.PI)) * 0.5 : 0;
      if (rg.st.light) rg.st.light.intensity = (S.night ? rg.st.light.userData.full : 0) * clamp01(since / 0.6); if (rg.st.flash) rg.st.flash(since);
      for (const tw of rg.st.towers) { const k = clamp01(since / 0.5); tw.material.emissiveIntensity = (S.night ? 1.2 : 0.4) * k; if (tw.userData.glow) tw.userData.glow.material.opacity = (S.night ? 0.5 : 0.18) * k; }
    };
    let galleryView = null; // review mode: a fixed close-up camera on one model (opts.gallery)
    const step = (el) => {
      const sTime = el / 1000; LOD_SEED.value = (LOD_SEED.value + 37.13) % 997;
      let si = 0; while (si < shots.length - 1 && sTime >= shots[si + 1].t0) si++;
      const sh = shots[si], u = clamp01((sTime - sh.t0) / sh.d), S = sh.S;
      if (curScene !== S) { curScene = S; for (const [, g] of emblems) if (g.parent) g.parent.remove(g); }
      const c = galleryView || camFor(sTime); camera.position.copy(c.pos); camera.lookAt(c.look);
      if (!galleryView) { // like a drone pilot: bank into turns (from how fast the heading swings), plus the faintest airborne drift
        const qa = camFor(Math.max(0, sTime - 0.12)), qb = camFor(sTime + 0.12), yaw = (q2) => Math.atan2(q2.look.x - q2.pos.x, q2.look.z - q2.pos.z);
        let dy = qa.S === qb.S ? yaw(qb) - yaw(qa) : 0; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const roll = Math.max(-0.13, Math.min(0.13, dy / 0.24 * 0.075)) + Math.sin(sTime * 0.53) * 0.004 + Math.sin(sTime * 0.91 + 1) * 0.003;
        camera.rotateZ(roll); }
      if (S.fill) { S.fill.position.copy(c.pos); S.fill.target.position.copy(c.look); S.fill.target.updateMatrixWorld(); }
      const focus = c.pos.distanceTo(c.look);
      // Depth precision follows the shot: the near plane sits as far out as the closest thing
      // could be (a fraction of the camera's height and of the distance to what it looks at),
      // instead of a fixed 0.01 that spent the whole depth buffer on the first centimeter.
      const camH0 = c.pos.y; let curve0 = S === NE ? lerp(0.08, 0.3, clamp01((camH0 - 1) / 7)) : lerp(0.07, 0.26, clamp01((camH0 - 0.6) / 4));
      // the lens's barrel warp magnifies the middle by (1 + curve): widen the lens to match, so framing stays the same
      camera.fov = 2 * Math.atan(Math.tan(18 * D2R) * (1 + curve0) ) / D2R;
      camera.near = Math.max(0.02, Math.min(c.pos.y * 0.35, focus * 0.25)); { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); camNear.fx = f.x; camNear.fy = f.y; camNear.fz = f.z; camNear.min = Infinity; camNear.base = camera.near; camNear.root = S.root; } camera.far = 260; camera.updateProjectionMatrix();
      // camera shake on hard landings
      for (const k of shakes) { const dt = sTime - k; if (dt > 0 && dt < 0.5) { const a = (1 - dt / 0.5) * 0.012 * (S === NE ? 8 : 1); camera.position.x += Math.sin(dt * 29) * a; camera.position.y += Math.cos(dt * 23) * a; } } // (a slow ~4 Hz rattle: a fast one aliased against 30 fps and strobed)
      for (const [id, rg] of S.rigs) {
        const r2 = rises.get(id), since = r2 ? sTime - r2.t : -1;
        rg.st.g.visible = true; if (rg.st.pop) rg.st.pop(since); // the venue and its props spring up with the arrival
        if (since < 0) { if (rg.g.parent) rg.g.parent.remove(rg.g); rg.beam.material.opacity = 0; rg.ring.material.opacity = 0; if (rg.st.light) rg.st.light.intensity = 0; for (const tw of rg.st.towers) { tw.material.emissiveIntensity = 0.05; if (tw.userData.glow) tw.userData.glow.material.opacity = 0.05; } continue; }
        if (rg.g.parent !== S.scene) S.scene.add(rg.g);
        place(S, rg, sTime, r2.style, since);
      }
      // Family League landmarks spring up with their town's first arrival (like the venues)
      if (S === NE) for (const lp of NE.lmPops || []) { const sp = (opts.northeast.spots || []).find((x) => x.key === lp.key); const ts = sp ? sp.ids.map((id) => rises.get(id)).filter(Boolean).map((r2) => r2.t) : []; const since = ts.length ? sTime - Math.min(...ts) : 99;
        const k = clamp01((since - 0.5) / 0.6), sc = k <= 0 ? 0.001 : k >= 1 ? 1 : 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2); lp.grp.scale.setScalar(Math.max(0.001, sc)); lp.grp.visible = k > 0; }
      // finale: everyone comes together in the sky
      if (S === NE) {
        const ft = sTime - finaleShot.t0;
        const brOrigin = NE.P(41.0, -72.8); // over Long Island Sound, off Branford
        const cnt = { b: 0 };
        for (const t of opts.branford.teams) {
          const g = emblems.get(t.id), slot = formation.slots.get(t.id); if (!g || !slot) continue;
          const i = cnt.b++, k = clamp01((ft - 0.2 - i * 0.12) / 2.6);
          if (ft <= 0 || k <= 0) { if (g.parent === NE.scene && !NE.rigs.has(t.id)) NE.scene.remove(g); continue; }
          if (g.parent !== NE.scene) NE.scene.add(g);
          const e = ease(k), sx = brOrigin.x + (i - 5.5) * 0.7, sz = brOrigin.z + 7, sy = 0.6;
          // sweep in low over the water, then arc up into the top row
          g.position.set(lerp(sx, slot.x, e), lerp(sy, slot.y, e) + Math.sin(k * Math.PI) * 1.2, lerp(sz, slot.z, e));
          g.scale.setScalar(formation.scale * (0.5 + 0.5 * e));
          g.rotation.set(0, Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z) * 0.9 + (1 - e) * Math.PI * 2, 0);
        }
        let fi = 0;
        for (const t of opts.northeast.teams) {
          const rg = NE.rigs.get(t.id), slot = formation.slots.get(t.id); if (!rg || !slot || ft <= 0) continue;
          const k = clamp01((ft - 1.0 - fi++ * 0.1) / 2.4); if (k <= 0) continue;
          const g = rg.g, e = ease(k), from = { x: rg.at.x, y: rg.at.y + rg.hover + rg.size * 0.5, z: rg.at.z };
          g.position.set(lerp(from.x, slot.x, e), lerp(from.y, slot.y, e) + Math.sin(k * Math.PI) * 0.8, lerp(from.z, slot.z, e));
          g.scale.setScalar(lerp(rg.size, formation.scale, e));
          g.rotation.set(0, Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z) * 0.9, 0);
          rg.beam.material.opacity = Math.max(rg.beam.material.opacity, Math.sin(k * Math.PI) * 0.35); // a trail of light up from each stadium
        }
        // once together, the whole formation breathes gently
        if (ft > 3.6) for (const [id, slot] of formation.slots) { const g = emblems.get(id); if (g && g.parent === NE.scene) g.position.y = slot.y + Math.sin(sTime * 1.4 + slot.x) * 0.05; }
      }
      BR.tick(sTime, camera.position); NE.tick(sTime, camera.position);
      // quick previews only (opts.cull): blocks of trees, houses and the like far from the camera aren't drawn
      if (opts.cull) for (const [S2, R2] of [[BR, 5], [NE, 10]]) { if (!S2._blocks) { S2._blocks = []; S2.root.traverse((o2) => { if (o2.userData.block && o2.boundingSphere) S2._blocks.push(o2); }); }
        for (const b of S2._blocks) b.visible = camera.position.distanceTo(b.boundingSphere.center) - b.boundingSphere.radius < R2; }
      for (const b of bank) { // thins right at the lens; the Northeast's deck is measured from where its camera will be, and goes once the camera has left it
        // the Northeast's carpet parts from the middle out, each puff drifting away as it thins
        const pt = b.ne ? clamp01((sTime - NE_IN.shot.t0 - 0.25 - b.dl * 1.0) / 0.85) : 0; if (b.home) b.sp.position.copy(b.home).addScaledVector(b.out, pt * pt * 2.2);
        const d = b.sp.position.distanceTo(b.ne && S !== NE ? NE_IN.pos : camera.position), gone = 1 - pt * pt * (3 - 2 * pt);
        b.sp.material.opacity = (b.op || (night ? 0.5 : 0.96)) * clamp01((d - b.sz * 0.15) / (b.sz * 0.5)) * gone * (b.ne ? 1 : camNear.fade(b.sp.position, camera.position)); b.sp.visible = gone > 0;
        if (b.sp.material.opacity > 0.004 && !(b.ne && S !== NE)) camNear.see(b.sp.position, camera.position); }
      if (camNear.min < camera.near * 1.25) { camera.near = Math.max(0.02, camNear.min * 0.8); camera.updateProjectionMatrix(); }
      // the finale's fireworks, bursting behind the gathered emblems
      if (S === NE) { const ft = sTime - finaleShot.t0; for (const fw of finaleFw) fw.tick(ft); }
      let ex = (night ? 1.55 : 1.12)
      // the dissolve into the Northeast: how far into it this moment is (0..1)
      const xk = sh.xfade ? clamp01((sTime - (sh.t0 + sh.d - sh.xfade)) / sh.xfade) : 0;
      // Branford's fog scales with the climb, so 30 km up it isn't all haze
      // the Northeast's haze thickens as the camera climbs, so the far edges of the map (where the sea runs
      // out) are always lost in it, never seen as an edge
      if (S === NE && NE.scene.fog) { const k = clamp01((camera.position.y - 2) / 8); const kh = Math.max(1, camera.position.y / 2.5); NE.scene.fog.near = (night ? 10 : 14) * kh; NE.scene.fog.far = (night ? 30 : 46) * kh; } // (like Branford's: haze building steadily with distance, scaled with the climb -- land runs on to the horizon now)
      if (S === BR && BR.scene.fog) { const k = Math.max(1, camera.position.y / 2.5); BR.scene.fog.near = (night ? 10 : 14) * k; BR.scene.fog.far = (night ? 30 : 46) * k; }
      // curved earth (a lens effect in post): a little everywhere, more when the camera is high
      // the climb's whiteout: builds over the last second in the clouds, all grey across the swap, then clears
      const tH = NE_IN.shot.t0, wUp = clamp01((sTime - (tH - 0.7)) / 0.6), wDn = clamp01((sTime - (tH + 0.2)) / 1.3);
      const white = Math.min(wUp * wUp * (3 - 2 * wUp), 1 - wDn * wDn * (3 - 2 * wDn));
      return { S, white, ex, focus, ap: sh.xfade ? 4 : sh.ap, curve: curve0, xk: xk * xk * (3 - 2 * xk), look: c.look.clone(), aoK: S === NE ? 0.55 * clamp01((sTime - NE_IN.shot.t0 - 1.0) / 1.4) : 0.55 }; // (no AO through the cloud carpet: the trees under it would speckle it)
    };
    // A finished video frame: K sub-frames across a 180-degree shutter (motion blur), each with a
    // sub-pixel jitter (antialiasing), averaged, then through the lens. K follows how fast the
    // picture is moving, so slow drifts stay cheap and whip pans get a proper smear.
    const post = makePost(THREE, renderer, W, H, night);
    const camAt = camFor;
    // The shadow maps, once per frame, drawn here rather than inside the first render so the forests can
    // cast with their low-poly crowns (userData.shadowLo) -- the shadow pass was half the frame's cost
    const casters = new Map(), lightsOf = new Map(), shadowRT = new THREE.WebGLRenderTarget(1, 1), voidCam = new THREE.PerspectiveCamera(1, 1, 1, 2); voidCam.position.set(0, -1e6, 0); voidCam.lookAt(0, -2e6, 0); voidCam.updateMatrixWorld();
    const shadowPass = (scn) => {
      if (!casters.has(scn)) { const cs = [], ls = []; scn.traverse((o) => { if (o.userData.shadowLo) cs.push(o); if (o.isLight && o.castShadow) ls.push(o); }); casters.set(scn, cs); lightsOf.set(scn, ls); }
      const cs = casters.get(scn), ls = lightsOf.get(scn).filter((l) => l.visible), keep = cs.map((o) => o.geometry);
      cs.forEach((o) => { o.geometry = o.userData.shadowLo; });
      // (a render into a 1x1 target through a camera aimed at nothing: its main pass culls everything, while the
      // shadow pass culls by each light's own frustum and so draws exactly what a normal render would)
      const prevRT = renderer.getRenderTarget(); renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(shadowRT); renderer.render(scn, voidCam); renderer.setRenderTarget(prevRT); renderer.shadowMap.needsUpdate = false;
      cs.forEach((o, i) => { o.geometry = keep[i]; });
    };
    const JIT = [[0.25, -0.375], [-0.375, 0.125], [0.125, 0.375], [-0.125, -0.125], [0.375, 0.25], [-0.25, -0.375], [0, 0.0625], [0.4375, -0.1875]];
    const frame = (el, frameMs, kMax) => {
      const a = camAt(el / 1000), b = camAt((el + frameMs) / 1000);
      const da = a.look.clone().sub(a.pos).normalize().angleTo(b.look.clone().sub(b.pos).normalize()), dp = a.pos.distanceTo(b.pos) / Math.max(0.05, a.pos.distanceTo(a.look));
      const px = (da + dp) * H / (36 * D2R);
      const K = Math.max(2, Math.min(kMax, Math.ceil(px / 5)));
      const order = [...Array(K).keys()].filter((k) => k !== (K >> 1)).concat([K >> 1]); // the middle sub-frame last: its depth drives the lens
      let st = null;
      order.forEach((k, n) => {
        // shadows once per frame: sub-frames are milliseconds apart and the shadow pass is the costly one
        renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
        st = step(el + ((k + 0.5) / K - 0.5) * frameMs * 0.5);
        const j = JIT[k % JIT.length]; camera.setViewOffset(W, H, j[0], j[1], W, H);
        if (st.xk > 0) { // Branford dissolving into the Northeast: same view, both maps, cross-faded
          const bp = camera.position.clone(), bq = camera.quaternion.clone(), bn = camera.near, bf = camera.far, bfov = camera.fov;
          const draw = (which) => { if (which === NE) { camera.position.copy(NE_IN.pos); camera.lookAt(NE_IN.look); camera.near = 0.3; camera.far = 260; } else { camera.position.copy(bp); camera.quaternion.copy(bq); camera.fov = bfov; camera.near = bn; camera.far = bf; } camera.updateProjectionMatrix(); };
          const order = st.xk < 0.5 ? [[NE, st.xk], [BR, 1 - st.xk]] : [[BR, 1 - st.xk], [NE, st.xk]]; // the dominant one last: its depth drives the lens
          order.forEach(([which, wgt], m) => { draw(which); if (n === 0) shadowPass(which.scene); post.sub(which.scene, camera, n === 0 && m === 0, wgt / K); });
          if (order[1][0] === NE) { st.focus = NE_IN.pos.distanceTo(NE_IN.look); st.S = NE; } // the lens (depth, haze, AO) follows the dominant map
        } else { if (n === 0) shadowPass(st.S.scene); post.sub(st.S.scene, camera, n === 0, 1 / K); }
      });
      camera.clearViewOffset(); renderer.shadowMap.autoUpdate = true;
      // (haze thins with altitude: high up, the air between us and the ground shouldn't wash the whole map out)
      post.finish(camera, { white: st.white || 0, focus: st.focus, aperture: st.ap != null ? st.ap * 0.7 : 7.5, exposure: st.ex, haze: 0.012 / (1 + Math.max(0, camera.position.y - 1) / 3), curve: st.curve, aoR: st.S === NE ? 0.09 : 0.025, sat: 1.2, meter: { target: night ? METER_NIGHT : METER_DAY, strength: night && METER_NIGHT === 1 ? 0 : METER_K }, aoK: st.xk ? 0 : st.aoK }); if (opts.keyframes) console.log('[world] lum', (el / 1000).toFixed(1), post.lastLum && post.lastLum.toFixed(4));
      return K;
    };
    const kMax = Number(opts.subframes) || 6;
    if (opts.gallery) { // every venue and landmark, one close-up each, for review
      const brShots = shots.filter((x) => x.S === BR), brT = (brShots[brShots.length - 1].t0 + 0.2) * 1000, neT = (finaleShot.t0 - 0.4) * 1000, list = [];
      for (const [id, rg] of BR.rigs) { const a = rg.at; list.push({ name: 'br-' + rg.g.userData.team.name, t: brT, v: { pos: V(a.x + 0.3, a.y + 0.24, a.z + 0.36), look: V(a.x, a.y + 0.06, a.z) } }, { name: 'br-' + rg.g.userData.team.name + '-back', t: brT, v: { pos: V(a.x - 0.28, a.y + 0.14, a.z - 0.34), look: V(a.x, a.y + 0.04, a.z) } }); } // (and from behind, low: where ground could poke through)
      for (const [id, rg] of NE.rigs) { const a = rg.at; list.push({ name: 'ne-' + rg.g.userData.team.name, t: neT, v: { pos: V(a.x + 0.85, a.y + 0.7, a.z + 1.05), look: V(a.x, a.y + 0.15, a.z) } }, { name: 'ne-' + rg.g.userData.team.name + '-back', t: neT, v: { pos: V(a.x - 0.8, a.y + 0.4, a.z - 0.95), look: V(a.x, a.y + 0.1, a.z) } }); }
      for (const lp of NE.lmPops || []) { const a = lp.grp.position; list.push({ name: 'lm-' + lp.key, t: neT, v: { pos: V(a.x + 0.55, a.y + 0.4, a.z + 0.7), look: V(a.x, a.y + 0.1, a.z) } }); }
      for (const k of ['green', 'station', 'quarry', 'stonyCreekDock', 'branfordPoint']) if (LM[k]) { const a = BR.P(LM[k].lat, LM[k].lon), y = BR.groundAt(a.x, a.z); list.push({ name: 'bl-' + k, t: brT, v: { pos: V(a.x + 0.3, y + 0.22, a.z + 0.38), look: V(a.x, y + 0.02, a.z) } }); }
      for (const [id, rg] of BR.rigs) if (/joe buck/i.test(rg.g.userData.team.name)) { const a = rg.at; const an = brT / 1000 * 0.35, R0 = 0.11, bpos = V(a.x + Math.cos(an) * R0 * 1.1, a.y + R0 * 3.0, a.z + Math.sin(an) * R0 * 1.1); list.push({ name: 'zz-blimp', t: brT, v: { pos: V(bpos.x + 0.16, bpos.y + 0.02, bpos.z + 0.2), look: bpos } }); }
      (NE.lighthouses || []).forEach((c, k) => { const y = NE.groundAt(c.x, c.z); list.push({ name: 'zz-lighthouse-' + k, t: neT, v: { pos: V(c.x + 0.45, y + 0.2, c.z + 0.6), look: V(c.x + 0.02, y + 0.17, c.z) } }); });
      const only = opts.gallery.only ? new RegExp(opts.gallery.only, 'i') : null, sel = only ? list.filter((x) => only.test(x.name)) : list;
      for (let i = 0; i < sel.length; i++) { galleryView = sel[i].v; curScene = null; frame(sel[i].t, 1000 / 30, 4); await opts.gallery.onFrame(cv, i, sel[i].name); }
      galleryView = null;
    } else if (opts.keyframes) {
      // (review aid: how fast the camera moves along the whole film -- distance per second over its height
      // above the ground, which is how fast the picture slides -- so any spot where it nearly stops shows up)
      if (opts.keyframes.pathLog) for (let tt = 0.05; tt < total - 0.05; tt += 0.1) { const a2 = camFor(tt - 0.05), b2 = camFor(tt + 0.05); if (a2.S !== b2.S) continue; const S2 = a2.S, h = Math.max(0.05, a2.pos.y - (S2.groundAt ? S2.groundAt(a2.pos.x, a2.pos.z) : 0));
        const yaw = (q2) => Math.atan2(q2.look.x - q2.pos.x, q2.look.z - q2.pos.z); let dy = yaw(b2) - yaw(a2); dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        console.log('[world] path', tt.toFixed(2), (a2.pos.distanceTo(b2.pos) / 0.1 / h).toFixed(3), (Math.abs(dy) / 0.1).toFixed(3), S2 === NE ? 'NE' : 'BR', a2.pos.x.toFixed(2), a2.pos.y.toFixed(2), a2.pos.z.toFixed(2), a2.look.x.toFixed(2), a2.look.z.toFixed(2)); }
      // (for the soundtrack: the moment each emblem hits its mark, by its entrance style)
      if (opts.keyframes.pathLog) { for (const fw of finaleFw) console.log('[world] fwpop', (finaleShot.t0 + fw.start + 0.22 * fw.per).toFixed(3), fw.per.toFixed(3)); } // (the finale's bursts: first pop, then every per s)
      if (opts.keyframes.pathLog) { const HIT = { drop: 0.45, rise: 0.35, beam: 0.3, spin: 0.5 }; for (const [id, r2] of rises) { const tm = emblems.get(id).userData.team; console.log('[world] land', JSON.stringify(tm.name), (r2.t + (HIT[r2.style] || 0.4)).toFixed(3), r2.style); } }
      // (review aid: does the ground stay level under each stadium and its props? the terrain's height
      // around each one, out past its props, against the height the stadium stands at)
      if (opts.keyframes.pathLog) for (const [S3, tag, RR] of [[BR, 'BR', 0.11], [NE, 'NE', 0.32]]) for (const [id, rg] of S3.rigs) { let lo = 1e9, hi = -1e9, worst = 0;
        for (let rr = 0; rr <= RR * 2.2; rr += RR * 0.1) for (let k = 0; k < 36; k++) { const h = S3.terrainAt(rg.at.x + Math.cos(k / 36 * 6.283) * rr, rg.at.z + Math.sin(k / 36 * 6.283) * rr) - rg.at.y; lo = Math.min(lo, h); hi = Math.max(hi, h); if (rr <= RR * 1.75) worst = Math.max(worst, Math.abs(h)); }
        console.log('[world] pad', tag, JSON.stringify(rg.g.userData.team.name), 'within props', (worst / RR * 100).toFixed(1) + '% of R', 'out to 2.2R', (lo / RR * 100).toFixed(1), (hi / RR * 100).toFixed(1)); }
      // (review aid: where every stadium sits on screen through the film, and how big)
      if (opts.keyframes.pathLog) { const pc = new THREE.PerspectiveCamera(36, W / H, 0.01, 500), q3 = new THREE.Vector3();
        for (const [S3, tag] of [[BR, 'BR'], [NE, 'NE']]) for (const [id, rg] of S3.rigs) console.log('[world] rig', tag, id, rg.at.x.toFixed(3), rg.at.z.toFixed(3), JSON.stringify(rg.g.userData.team.name));
        for (let tt = 0.05; tt < total; tt += 0.1) { const c3 = camFor(tt), S3 = c3.S; if (!S3.rigs) continue; pc.position.copy(c3.pos); pc.lookAt(c3.look); pc.updateMatrixWorld(); const out = [];
          for (const [id, rg] of S3.rigs) { q3.set(rg.at.x, rg.at.y + rg.size * 0.3, rg.at.z); const d = q3.distanceTo(c3.pos); q3.project(pc); if (q3.z > 1 || Math.abs(q3.x) > 1 || Math.abs(q3.y) > 1) continue;
            out.push(id + ':' + q3.x.toFixed(2) + ':' + q3.y.toFixed(2) + ':' + (rg.size / (d * Math.tan(18 * D2R))).toFixed(3)); }
          console.log('[world] vis', tt.toFixed(2), S3 === NE ? 'NE' : 'BR', out.join(' ')); } }
      for (let i = 0; i < opts.keyframes.times.length; i++) { curScene = null; frame(opts.keyframes.times[i] * 1000, 1000 / 30, kMax); await opts.keyframes.onFrame(cv, i); } }
    else if (opts.record) { // (record.shard = [i, n]: only frames i, i+n, i+2n..., so several renderers can share it; each frame depends only on its time)
      const n = Math.round(total * opts.record.fps), fm = 1000 / opts.record.fps, sh = opts.record.shard || [0, 1], skip = new Set(opts.record.skip || []);
      // (every n-th frame, so each renderer gets an even share of the heavy and light shots; frames already on disk are skipped)
      for (let i = sh[0]; i < n; i += sh[1]) { if (skip.has(i)) continue; curScene = null; frame(i * fm, fm, kMax); await opts.record.onFrame(cv, i); } }
    else await new Promise((res) => { const t0 = performance.now(); const f = (now) => { const el = now - t0; frame(el, 1000 / 30, 2); if (el < total * 1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    post.dispose(); shadowRT.dispose(); renderer.setRenderTarget(null);
    cv.remove();
    for (const [, g] of emblems) { if (g.parent) g.parent.remove(g); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1); }
    renderer.shadowMap.enabled = prevShadow; renderer.toneMappingExposure = prevExp;
    return { slots, trackEnd, total, shots: shots.map((s) => ({ t0: s.t0, d: s.d })) };
  }

  // Review tool: every tree type on its own, under the film's daylight, materials and grade.
  // Two stills (onFrame(canvas, i, name)): a close-up and an aerial at the film's angle.
  async function treeStudio(host, opts) {
    const w = await Logo3D._world(); if (!w) return null;
    const { THREE } = w.L3, renderer = w.renderer, cv = renderer.domElement, W = cv.width, H = cv.height;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9cc6ee);
    { const c2 = document.createElement('canvas'); c2.width = 512; c2.height = 256; const x = c2.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#3d86d8'); gr.addColorStop(0.35, '#7fb6ea'); gr.addColorStop(0.49, '#e4eef5'); gr.addColorStop(0.52, '#8aa070'); gr.addColorStop(1, '#4a5a38'); x.fillStyle = gr; x.fillRect(0, 0, 512, 256);
      const et = new THREE.CanvasTexture(c2); et.mapping = THREE.EquirectangularReflectionMapping; et.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(et).texture; pm.dispose(); } // the film's sky light
    scene.add(new THREE.HemisphereLight(0xbcd6ff, 0x5a6238, 1.0));
    const sun = new THREE.DirectionalLight(0xfff0da, 2.6); sun.position.set(-7, 8.5, 5); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, near: 0.5, far: 40 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; scene.add(sun, sun.target);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 96), new THREE.MeshStandardMaterial({ map: noiseTex(THREE, '#7fa647', 0.12, 512, 11), roughness: 0.95 })); ground.material.map.repeat.set(8, 8); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    // front row: the detailed trees; back row: the simple ones the far woods use (they should read as the same trees)
    const COLS = ['#3f7a34', '#5d9840', '#6a9e46', '#e8bf4a', '#e3a32f', '#d9822b', '#c4512a', '#a8243a'], det = [], sim = [], pinesD = [], pinesS = [];
    COLS.forEach((c, i) => { det.push({ x: (i - 3.5) * 1.5, y: 0.9, z: 1.2, s: 1, sy: 1, ry: i * 1.3, c }); sim.push({ x: (i - 3.5) * 1.5 + 0.4, y: 0.9, z: -1.6, s: 1, sy: 1, ry: i * 1.3, c }); });
    for (let i = 0; i < 4; i++) { pinesD.push({ x: (i - 1.5) * 2.6 - 0.6, y: 1.05, z: 0, s: 1.1, sy: 2.1, ry: i, c: PINES[i % 3] }); pinesS.push({ x: (i - 1.5) * 2.6 + 0.9, y: 1.05, z: -3.4, s: 1.1, sy: 2.1, ry: i, c: PINES[i % 3] }); }
    const lt = lobeTree(THREE, 11, 1000), fp = frondPine(THREE, 5);
    // size check: one of the old trees (same scale) at the right end of the front row
    scatter(THREE, scene, leafClump(THREE, 11, 3), foliage(THREE, new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true }), false), [{ x: 7.2, y: 0.9, z: 1.2, s: 1, sy: 1, ry: 0, c: '#5d9840' }], true);
    scatter(THREE, scene, lt.leaves, noFlip(THREE, new THREE.MeshStandardMaterial({ map: leafTex2(THREE), alphaTest: 0.5, vertexColors: true, side: THREE.DoubleSide, roughness: 0.65, color: new THREE.Color(LEAF_GAIN, LEAF_GAIN, LEAF_GAIN) })), det, true).receiveShadow = false;
    scatter(THREE, scene, lt.cores, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: new THREE.Color(LEAF_GAIN, LEAF_GAIN, LEAF_GAIN) }), det, true);
    scatter(THREE, scene, lt.branches, new THREE.MeshStandardMaterial({ color: 0x6a4630, roughness: 0.9 }), det.map((t) => Object.assign({}, t, { c: '#ffffff' })), true);
    scatter(THREE, scene, lobeCrown(THREE, 11, 2), foliage(THREE, new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true }), false), sim, true);
    scatter(THREE, scene, fp.fronds, noFlip(THREE, new THREE.MeshStandardMaterial({ map: frondTex(THREE), alphaTest: 0.45, vertexColors: true, side: THREE.DoubleSide, roughness: 0.75, color: new THREE.Color(FROND_GAIN, FROND_GAIN, FROND_GAIN) })), pinesD, true).receiveShadow = false;
    scatter(THREE, scene, fp.core, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: new THREE.Color(FROND_GAIN, FROND_GAIN, FROND_GAIN) }), pinesD, true);
    scatter(THREE, scene, pineGeo(THREE), foliage(THREE, new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true }), true), pinesS, true);
    const tr = (t, k) => ({ x: t.x, y: t.y - t.sy * 0.5 - (k ? 0.1 : 0), z: t.z, s: t.s * 0.7, sy: t.sy * (k ? 0.45 : 0.62), sz: t.s * 0.7, c: '#ffffff' });
    scatter(THREE, scene, trunkGeo(THREE), new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.9 }), [...det, ...sim].map((t) => tr(t, 0)).concat([...pinesD, ...pinesS].map((t) => tr(t, 1))), true);
    const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 200), post = makePost(THREE, renderer, W, H, false);
    const JIT = [[0.25, -0.375], [-0.375, 0.125], [0.125, 0.375], [-0.125, -0.125], [0.375, 0.25], [-0.25, -0.375], [0, 0.0625], [0.4375, -0.1875]];
    const views = [['closeup', [0, 1.8, 11], [0, 1.0, -0.6]], ['aerial', [0, 10, 12], [0, 0.4, -0.8]]];
    for (let v = 0; v < views.length; v++) { const [name, p, l] = views[v]; camera.position.set(...p); camera.lookAt(...l); camera.updateProjectionMatrix();
      for (let k = 0; k < 8; k++) { camera.setViewOffset(W, H, JIT[k][0], JIT[k][1], W, H); renderer.shadowMap.needsUpdate = true; post.sub(scene, camera, k === 0, 1 / 8); }
      camera.clearViewOffset(); post.finish(camera, { focus: camera.position.distanceTo(new THREE.Vector3(...l)), aperture: 1.5, exposure: 1.12, haze: 0.002, curve: 0, aoR: 0.06, aoK: 0.55 });
      await opts.onFrame(cv, v, name); }
    post.dispose(); renderer.setRenderTarget(null); return true;
  }

  // (parts: the pieces the News Desk's live set builds its full-size stadiums from -- desk-set.js)
  window.DeskWorld = { render, treeStudio, parts: { stadiumVibe, softBeam, makeFirework, roundBox } };
})();
