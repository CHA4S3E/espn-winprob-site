// desk-world.js -- the kickoff roll call as a diorama: every team's 3D emblem
// rising out of a miniature map. Branford League on a model of Branford, CT
// (its real outline along Long Island Sound, the Thimble Islands, the green);
// Family League across the Northeast. A string of different shots -- an
// establishing aerial, a low run over the water, a crane-up, an orbit, a
// push-in, a whip pan, pull-backs -- then everyone together.
//
// Rendered offline by scripts/render-cinematics.js (--rollcall) into one video;
// the desk plays the video and lays the names over it from the timeline this
// returns. Not loaded by the desk itself.
//
//   await DeskWorld.render(host, { geo, branford, northeast, record: { fps, onFrame } })
//     geo:        docs/cinematics/world-geo.json (scripts/build-world-geo.py)
//     branford:   { teams: [...], spots: [{ key, lat, lon, ids: [teamId...] }] }
//     northeast:  same, for the Family League
//   -> { slots: [{ kind: 'gap' | 'team', league, id, at, half }], trackEnd, total }   (seconds)
//
// Team locations are neighborhood-level only (rounded and offset before they
// ever reach this file) -- the emblems mark a part of town, not a house.
(function () {
  'use strict';
  const D2R = Math.PI / 180;

  // Early-to-mid fall: about two thirds of the broadleaf trees have turned
  // (orange, red, gold, rust); the evergreens and the rest stay green.
  const FALL = ['#d9822b', '#c4512a', '#e3a32f', '#b8462a', '#e8bf4a', '#a8682e', '#d96f2b', '#9c3b26'];
  const STILL_GREEN = ['#4f8a3a', '#5d9840', '#6aa04a', '#7a9a45'];
  const leafColor = (r) => (r() < 0.68 ? FALL[Math.floor(r() * FALL.length)] : STILL_GREEN[Math.floor(r() * STILL_GREEN.length)]);
  // ------------------------------------------------------------------ helpers
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  const easeOut = (u) => 1 - Math.pow(1 - u, 3);
  const backOut = (u) => { const c = 1.6; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
  function pointIn(rings, x, y) { // rings: [[x,y]...] list (outer + holes), even-odd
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
    for (let i = 0; i < size * size / 6; i++) {
      const k = (r() - 0.5) * spread, cc = c.clone().offsetHSL((r() - 0.5) * 0.02, (r() - 0.5) * 0.08, k);
      x.fillStyle = '#' + cc.getHexString(); const s = 1 + r() * 3; x.fillRect(r() * size, r() * size, s, s);
    }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  function waterNormal(THREE, seed) {
    const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const x = cv.getContext('2d'), img = x.createImageData(n, n), r = rng(seed);
    const waves = Array.from({ length: 7 }, () => ({ kx: (r() * 2 + 1) * (r() < 0.5 ? -1 : 1), ky: r() * 3 + 1, ph: r() * 6.28, a: 0.25 + r() * 0.4 }));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let dx = 0, dy = 0; for (const w of waves) { const p = (w.kx * i + w.ky * j) / n * 6.28 * 2 + w.ph; const c = Math.cos(p) * w.a; dx += c * w.kx; dy += c * w.ky; }
      const k = (j * n + i) * 4; img.data[k] = 128 + dx * 12; img.data[k + 1] = 128 + dy * 12; img.data[k + 2] = 255; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function skyTex(THREE, stops) {
    const cv = document.createElement('canvas'); cv.width = 2; cv.height = 512; const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
    stops.forEach(([o, c]) => g.addColorStop(o, c)); x.fillStyle = g; x.fillRect(0, 0, 2, 512);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // A map in its own units: projection, land shapes (extruded), a ribbon along
  // a boundary, scattered instances, and the spots where emblems stand.
  function makeMap(THREE, o) {
    const kx = Math.cos(o.lat * D2R) * 111.32 / o.k, kz = 110.57 / o.k;
    const P = (lat, lon) => ({ x: (lon - o.lon) * kx, z: -(lat - o.lat) * kz });
    const ringXY = (ring) => ring.map(([lon, lat]) => [(lon - o.lon) * kx, (lat - o.lat) * kz]); // shape space: (x, north)
    function shapes(polys) {
      return polys.map((poly) => {
        const [outer, ...holes] = poly.map(ringXY);
        const sh = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
        for (const h of holes) sh.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
        return sh;
      });
    }
    function extrude(polys, depth, mats, y0 = 0) {
      const g = new THREE.ExtrudeGeometry(shapes(polys), { depth, bevelEnabled: false, curveSegments: 1 });
      const m = new THREE.Mesh(g, mats); m.rotation.x = -Math.PI / 2; m.position.y = y0; m.receiveShadow = true; m.castShadow = false; return m;
    }
    function ribbon(polys, y, width, mat) { // a flat glowing line along each outer ring
      const pos = [];
      for (const poly of polys) {
        const r = ringXY(poly[0]);
        for (let i = 0; i < r.length - 1; i++) {
          const [x1, n1] = r[i], [x2, n2] = r[i + 1], dx = x2 - x1, dz = -(n2 - n1), L = Math.hypot(dx, dz) || 1, px = (-dz / L) * width / 2, pz = (dx / L) * width / 2;
          const a = [x1 - px, y, -n1 - pz], b = [x1 + px, y, -n1 + pz], c = [x2 + px, y, -n2 + pz], d = [x2 - px, y, -n2 - pz];
          pos.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      return new THREE.Mesh(g, mat);
    }
    const inLand = (polysXY, x, z) => polysXY.some((rings) => pointIn(rings, x, -z));
    return { P, ringXY, extrude, ribbon, inLand, kx, kz };
  }

  // Instanced scatter of simple shapes (trees, houses, mountains).
  function scatter(THREE, scene, geo, mat, list, castShadow) {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length), q = new THREE.Object3D(), c = new THREE.Color();
    list.forEach((it, i) => { q.position.set(it.x, it.y, it.z); q.rotation.set(0, it.ry || 0, 0); q.scale.set(it.sx || it.s, it.sy || it.s, it.sz || it.s); q.updateMatrix(); m.setMatrixAt(i, q.matrix); c.set(it.c); m.setColorAt(i, c); });
    m.castShadow = !!castShadow; m.receiveShadow = true; scene.add(m); return m;
  }

  // Where each emblem stands, and how it rises out of the ground.
  function spotRig(THREE, scene, at, team, size, plinthR) {
    const col = new THREE.Color(team.color || '#2f6bff');
    const base = new THREE.Mesh(new THREE.CylinderGeometry(plinthR, plinthR * 1.08, plinthR * 0.18, 40), new THREE.MeshStandardMaterial({ color: 0x1b2333, roughness: 0.5, metalness: 0.4 }));
    base.position.set(at.x, plinthR * 0.09 + at.y, at.z); base.castShadow = true; base.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(plinthR * 1.02, plinthR * 0.06, 10, 48), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.4, roughness: 0.3 }));
    ring.rotation.x = Math.PI / 2; ring.position.set(at.x, plinthR * 0.19 + at.y, at.z);
    const burst = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    burst.rotation.x = -Math.PI / 2; burst.position.set(at.x, plinthR * 0.2 + at.y, at.z);
    const glow = new THREE.PointLight(col, 0, size * 4, 2); glow.position.set(at.x, at.y + size * 0.9, at.z + size * 0.4);
    scene.add(base, ring, burst, glow);
    base.visible = ring.visible = false;
    return { base, ring, burst, glow, at, size, plinthR };
  }

  // ------------------------------------------------------------------ Branford
  function buildBranford(THREE, geo, env, spotsCfg, emblems) {
    const B = geo.branford, scene = new THREE.Scene(), r = rng(7);
    scene.background = skyTex(THREE, [[0, '#4f86c6'], [0.45, '#a9c9e6'], [0.62, '#f6d9a8'], [1, '#f3c98d']]);
    scene.fog = new THREE.Fog(0xe9d6b4, 7, 19); scene.environment = env;
    const map = makeMap(THREE, { lat: 41.278, lon: -72.80, k: 1 }); // units: km
    // sea + shallows
    const waterN = waterNormal(THREE, 3); waterN.repeat.set(30, 30);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0x1d5e8c, roughness: 0.12, metalness: 0.05, normalMap: waterN, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.1 }));
    water.rotation.x = -Math.PI / 2; water.receiveShadow = true; scene.add(water);
    const shallow = map.extrude(B.shallows, 0.004, new THREE.MeshStandardMaterial({ color: 0x4fb3cf, transparent: true, opacity: 0.55, roughness: 0.2 }), 0.001); scene.add(shallow);
    // land: Branford brighter, its neighbors a touch muted; sandy sides read as beach
    const grass = noiseTex(THREE, '#73963f', 0.12, 512, 11); grass.repeat.set(1.6, 1.6);
    const grass2 = noiseTex(THREE, '#879a5a', 0.1, 512, 12); grass2.repeat.set(1.6, 1.6);
    const sand = new THREE.MeshStandardMaterial({ color: 0xd8c18e, roughness: 0.9 });
    scene.add(map.extrude(B.town, 0.07, [new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 }), sand]));
    scene.add(map.extrude(B.neighbors, 0.055, [new THREE.MeshStandardMaterial({ map: grass2, roughness: 0.95 }), sand]));
    scene.add(map.ribbon(B.town, 0.074, 0.035, new THREE.MeshBasicMaterial({ color: 0x5fd0ff }))); // the town line
    const landXY = [...B.town, ...B.neighbors].map((poly) => poly.map(map.ringXY));
    const townXY = B.town.map((poly) => poly.map(map.ringXY));
    const topOf = (x, z) => (townXY.some((rg) => pointIn(rg, x, -z)) ? 0.07 : 0.055);
    // Thimble Islands: little granite islands off Stony Creek, a few with a cottage
    const ti = map.P(41.2545, -72.755), islands = [];
    for (let i = 0; i < 22; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()), x = ti.x + Math.cos(a) * d * 1.15, z = ti.z + Math.sin(a) * d * 0.55, s = 0.03 + r() * 0.07;
      const isl = new THREE.Mesh(new THREE.CylinderGeometry(s, s * 1.25, 0.05, 9), new THREE.MeshStandardMaterial({ color: r() < 0.5 ? 0x8a8378 : 0x9a917f, roughness: 0.95 }));
      isl.position.set(x, 0.02, z); isl.scale.set(1, 1, 0.6 + r() * 0.6); isl.receiveShadow = true; isl.castShadow = true; scene.add(isl); islands.push({ x, z, s });
    }
    // trees, houses (more along the shore), the green with its white churches
    const trees = [], houses = [], roofs = [];
    const avoid = spotsCfg.map((s) => map.P(s.lat, s.lon));
    const near = (x, z, d) => avoid.some((p) => Math.hypot(p.x - x, p.z - z) < d);
    const [bx0, by0, bx1, by1] = B.box; // lon/lat bounds
    const pmin = map.P(by0, bx0), pmax = map.P(by1, bx1);
    for (let i = 0; i < 40000 && trees.length < 8000; i++) {
      const x = lerp(pmin.x, pmax.x, r()), z = lerp(pmax.z, pmin.z, r());
      if (!map.inLand(landXY, x, z) || near(x, z, 0.32)) continue;
      const shore = !map.inLand(landXY, x, z + 0.35);
      if (shore && r() < 0.55) { // cottages along the water
        if (houses.length < 1800) { const s = 0.035 + r() * 0.02, ry = r() * 6.28, y = topOf(x, z); houses.push({ x, y: y + s * 0.4, z, s, sy: s * 0.8, ry, c: ['#f4f1ea', '#e8e2d4', '#c9d3dc', '#f0e6cf', '#b6c3c9'][Math.floor(r() * 5)] }); roofs.push({ x, y: y + s * 0.8 + s * 0.3, z, s: s * 0.82, sy: s * 0.6, ry: ry + Math.PI / 4, c: ['#5b4a42', '#3e4a5a', '#7a3b2e', '#4b4b4b'][Math.floor(r() * 4)] }); }
        continue;
      }
      if (r() < 0.12 && houses.length < 1800) { const s = 0.03 + r() * 0.018, ry = r() * 6.28, y = topOf(x, z); houses.push({ x, y: y + s * 0.4, z, s, sy: s * 0.8, ry, c: ['#f4f1ea', '#e8e2d4', '#c9d3dc', '#f0e6cf'][Math.floor(r() * 4)] }); roofs.push({ x, y: y + s * 0.8 + s * 0.3, z, s: s * 0.82, sy: s * 0.6, ry: ry + Math.PI / 4, c: ['#5b4a42', '#3e4a5a', '#7a3b2e'][Math.floor(r() * 3)] }); continue; }
      const pine = r() < 0.32, s = 0.028 + r() * 0.03;
      trees.push({ x, y: topOf(x, z) + (pine ? s * 0.9 : s * 0.75), z, s, sy: pine ? s * 1.8 : s * 1.1, c: pine ? ['#2f5f33', '#376b39', '#28512d'][Math.floor(r() * 3)] : leafColor(r), pine });
    }
    for (const isl of islands) if (r() < 0.8) for (let k = 0; k < 1 + Math.floor(r() * 3); k++) trees.push({ x: isl.x + (r() - 0.5) * isl.s, y: 0.05 + 0.05, z: isl.z + (r() - 0.5) * isl.s * 0.6, s: 0.03 + r() * 0.02, sy: 0.07, c: '#3d7a3a', pine: true });
    const pineGeo = new THREE.ConeGeometry(0.5, 1, 7), leafGeo = new THREE.IcosahedronGeometry(0.6, 0), mat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    scatter(THREE, scene, pineGeo, mat, trees.filter((t) => t.pine), true);
    scatter(THREE, scene, leafGeo, mat, trees.filter((t) => !t.pine), true);
    scatter(THREE, scene, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7 }), houses, true);
    scatter(THREE, scene, new THREE.ConeGeometry(0.75, 1, 4), new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }), roofs, true);
    const green = map.P(41.2794, -72.8153);
    const g1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.006, 0.2), new THREE.MeshStandardMaterial({ color: 0x8fca5a, roughness: 0.9 })); g1.position.set(green.x, 0.073, green.z); g1.receiveShadow = true; scene.add(g1);
    for (const [dx, dz] of [[-0.14, -0.13], [0.16, -0.12], [0.02, 0.13]]) {
      const ch = new THREE.Group(), wm = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.6 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.08), wm); body.position.y = 0.02; const tower = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.06, 0.022), wm); tower.position.set(0, 0.05, 0.035);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.05, 6), wm); spire.position.set(0, 0.105, 0.035);
      ch.add(body, tower, spire); ch.traverse((m) => { m.castShadow = true; }); ch.position.set(green.x + dx, 0.07, green.z + dz); scene.add(ch);
    }
    // boats on the Sound, each with a little wake
    const boats = [];
    for (let i = 0; i < 16; i++) {
      let x, z; do { x = lerp(-9, 9, r()); z = lerp(0.8, 4.5, r()); } while (map.inLand(landXY, x, z));
      const b = new THREE.Group(), hull = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.022), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
      const sail = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 3), new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.5 })); sail.position.y = 0.045; if (r() < 0.5) b.add(sail);
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.03), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false })); wake.rotation.x = -Math.PI / 2; wake.position.set(-0.11, -0.008, 0);
      hull.castShadow = sail.castShadow = true; b.add(hull, wake); b.position.set(x, 0.012, z); b.rotation.y = r() * 6.28; scene.add(b); boats.push({ b, v: 0.02 + r() * 0.03 });
    }
    // light: late-afternoon sun from the southwest
    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x5a7040, 0.75));
    const sun = new THREE.DirectionalLight(0xffe2b0, 2.6); sun.position.set(-8, 7, 6); sun.target.position.set(1, 0, -1);
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7, near: 0.5, far: 30 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01;
    scene.add(sun, sun.target);
    // spots: emblems in a short row around each point, facing the camera
    const rigs = new Map(), SIZE = 0.42;
    for (const s of spotsCfg) {
      const c = map.P(s.lat, s.lon), n = s.ids.length;
      s.ids.forEach((id, i) => {
        const off = (i - (n - 1) / 2) * SIZE * 1.18, at = { x: c.x + off, y: topOf(c.x + off, c.z), z: c.z + Math.abs(i - (n - 1) / 2) * 0.12 };
        const g = emblems.get(id); if (!g) return;
        const rig = spotRig(THREE, scene, at, g.userData.team, SIZE, SIZE * 0.42); rig.g = g; rigs.set(id, rig);
      });
    }
    const tick = (s) => { for (const bt of boats) { bt.b.translateX(bt.v / 24); } waterN.offset.set(s * 0.01, s * 0.006); };
    return { scene, map, rigs, tick, P: map.P, sun, size: SIZE };
  }

  // ------------------------------------------------------------------ Northeast
  function buildNortheast(THREE, geo, env, spotsCfg, emblems) {
    const N = geo.northeast, scene = new THREE.Scene(), r = rng(19);
    scene.background = skyTex(THREE, [[0, '#3f74b8'], [0.45, '#9cc2e6'], [0.62, '#f3d5a6'], [1, '#efc48a']]);
    scene.fog = new THREE.Fog(0xe2d0b0, 22, 70); scene.environment = env;
    const map = makeMap(THREE, { lat: 42.3, lon: -73.6, k: 25 }); // 1 unit = 25 km
    const waterN = waterNormal(THREE, 5); waterN.repeat.set(40, 40);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ color: 0x1a5585, roughness: 0.15, metalness: 0.05, normalMap: waterN, normalScale: new THREE.Vector2(0.3, 0.3) }));
    water.rotation.x = -Math.PI / 2; water.receiveShadow = true; scene.add(water);
    const sand = new THREE.MeshStandardMaterial({ color: 0xcdb586, roughness: 0.9 });
    const far = noiseTex(THREE, '#6e8a58', 0.1, 512, 21); far.repeat.set(0.25, 0.25);
    scene.add(map.extrude(N.land, 0.12, [new THREE.MeshStandardMaterial({ map: far, roughness: 0.95 }), sand]));
    // the states in the show, each its own soft green, raised a step, with white borders
    const tones = { CT: '#8fae55', RI: '#a3b965', MA: '#86a853', VT: '#7c9a4c', NH: '#869f52', ME: '#73964d', NY: '#94b060', PA: '#8aa758', NJ: '#9cb562' };
    const stXY = [];
    for (const [k, polys] of Object.entries(N.states)) {
      const t = noiseTex(THREE, tones[k] || '#7fb85a', 0.09, 256, k.charCodeAt(0) * 7 + k.charCodeAt(1)); t.repeat.set(0.3, 0.3);
      scene.add(map.extrude(polys, 0.2, [new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }), sand]));
      scene.add(map.ribbon(polys, 0.205, 0.07, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })));
      stXY.push(...polys.map((p) => p.map(map.ringXY)));
    }
    const landXY = N.land.map((p) => p.map(map.ringXY));
    const top = (x, z) => (stXY.some((rg) => pointIn(rg, x, -z)) ? 0.2 : map.inLand(landXY, x, z) ? 0.12 : 0);
    // mountains (White, Green, Adirondacks, Catskills, Appalachians), forests, city skylines
    const peaks = [], trees = [], towers = [];
    const ranges = [[44.2, -71.4, 0.9, 0.6], [44.0, -72.85, 0.4, 1.2], [44.1, -74.2, 1.0, 0.8], [42.15, -74.3, 0.5, 0.35], [41.2, -76.8, 1.6, 0.6], [40.8, -78.3, 1.3, 0.5], [45.2, -69.6, 1.2, 0.8]];
    for (const [lat, lon, sx, sy] of ranges) for (let i = 0; i < 70; i++) {
      const p = map.P(lat + (r() - 0.5) * sy, lon + (r() - 0.5) * sx); const t0 = top(p.x, p.z); if (!t0) continue;
      const s = 0.25 + r() * 0.45; peaks.push({ x: p.x, y: t0 + s * 0.45, z: p.z, s, sy: s * (0.7 + r() * 0.6), ry: r() * 6, c: r() < 0.25 ? '#8b8f7a' : r() < 0.5 ? ['#b07a3a', '#a85a2e', '#c08a3c'][Math.floor(r() * 3)] : ['#4f7a45', '#5a8650', '#466e3e'][Math.floor(r() * 3)] });
    }
    for (let i = 0; i < 9000 && trees.length < 2600; i++) {
      const x = lerp(-28, 24, r()), z = lerp(-22, 18, r()), t0 = top(x, z); if (t0 < 0.15) continue;
      const s = 0.09 + r() * 0.08, pine = r() < 0.4; trees.push({ x, y: t0 + (pine ? s * 0.9 : s * 0.7), z, s, sy: pine ? s * 1.8 : s * 1.1, pine, c: pine ? ['#2f5f33', '#376b39', '#3d7240'][Math.floor(r() * 3)] : leafColor(r) });
    }
    const spotPts = spotsCfg.map((s) => map.P(s.lat, s.lon));
    const city = (lat, lon, n, h, spread) => { const c = map.P(lat, lon); for (let i = 0; i < n; i++) { const x = c.x + (r() - 0.5) * spread, z = c.z + (r() - 0.5) * spread, hh = h * 0.6 * (0.3 + r() * r()); if (spotPts.some((p) => Math.hypot(p.x - x, p.z - z) < 1.9)) continue; towers.push({ x, y: 0.2 + hh / 2, z, s: 0.09 + r() * 0.06, sy: hh, c: ['#c9d3dc', '#9fb0c0', '#e6e9ec', '#7f93a6'][Math.floor(r() * 4)] }); } };
    city(42.357, -71.06, 26, 1.3, 0.55); city(40.75, -73.99, 60, 2.2, 0.8); city(42.1, -72.59, 8, 0.5, 0.35); city(41.82, -71.41, 10, 0.6, 0.35); city(42.65, -73.75, 6, 0.4, 0.3); city(43.07, -70.76, 5, 0.3, 0.25);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    scatter(THREE, scene, new THREE.ConeGeometry(0.6, 1, 6), mat, peaks, true);
    scatter(THREE, scene, new THREE.ConeGeometry(0.5, 1, 6), mat, trees.filter((t) => t.pine), true);
    scatter(THREE, scene, new THREE.IcosahedronGeometry(0.6, 0), mat, trees.filter((t) => !t.pine), true);
    scatter(THREE, scene, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.5 }), towers, true);
    // a few soft clouds drifting over everything
    const clouds = [];
    for (let i = 0; i < 10; i++) {
      const c = new THREE.Group(), cm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.85 });
      for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.6 + r() * 0.7, 10, 8), cm); b.position.set((r() - 0.5) * 2.4, r() * 0.4, (r() - 0.5) * 1.2); b.scale.y = 0.55; c.add(b); }
      c.position.set(lerp(-26, 24, r()), 12.5 + r() * 2, lerp(-24, 8, r())); scene.add(c); clouds.push(c);
    }
    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x52683c, 0.8));
    const sun = new THREE.DirectionalLight(0xffe0ae, 2.5); sun.position.set(-20, 18, 16); sun.target.position.set(0, 0, 0);
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: 1, far: 80 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    const rigs = new Map(), SIZE = 1.15;
    for (const s of spotsCfg) {
      const c = map.P(s.lat, s.lon), n = s.ids.length;
      s.ids.forEach((id, i) => {
        const off = (i - (n - 1) / 2) * SIZE * 1.15;
        const at = { x: c.x + off, y: 0.2, z: c.z + Math.abs(i - (n - 1) / 2) * SIZE * 0.25 };
        const g = emblems.get(id); if (!g) return;
        const rig = spotRig(THREE, scene, at, g.userData.team, SIZE, SIZE * 0.4); rig.g = g; rigs.set(id, rig);
      });
    }
    const tick = (s) => { clouds.forEach((c, i) => { c.position.x += 0.004 * (1 + (i % 3)); }); waterN.offset.set(s * 0.008, s * 0.005); };
    return { scene, map, rigs, tick, P: map.P, sun, size: SIZE };
  }

  // ------------------------------------------------------------------ render
  async function render(host, opts) {
    const w = await Logo3D._world(); if (!w) return null;
    const { THREE } = w.L3, renderer = w.renderer;
    const cv = renderer.domElement, W = cv.width, H = cv.height;
    const prevShadow = renderer.shadowMap.enabled, prevExp = renderer.toneMappingExposure;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMappingExposure = 1.0;
    // every team's emblem, built once
    const emblems = new Map();
    for (const t of [...opts.branford.teams, ...opts.northeast.teams]) {
      const g = await w.emblem(t); g.userData.team = t; g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; } }); emblems.set(t.id, g);
    }
    const BR = buildBranford(THREE, opts.geo, w.env, opts.branford.spots, emblems);
    const NE = buildNortheast(THREE, opts.geo, w.env, opts.northeast.spots, emblems);
    const camera = new THREE.PerspectiveCamera(38, W / H, 0.02, 400);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const at = (S, id) => { const rg = S.rigs.get(id); return rg ? rg.at : { x: 0, y: 0, z: 0 }; };
    const center = (S, ids) => { const ps = ids.map((id) => at(S, id)); return { x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps[0].y, z: ps.reduce((a, p) => a + p.z, 0) / ps.length }; };
    const spot = (S, cfg, key) => cfg.spots.find((s) => s.key === key) || { ids: [] };
    // ---- the shot list. Each shot: duration, camera(u) -> {pos, look}, and the emblems that rise in it (seconds into the shot).
    const bs = (k) => spot(BR, opts.branford, k).ids, ns = (k) => spot(NE, opts.northeast, k).ids;
    const BC = (k) => center(BR, bs(k)), NC = (k) => center(NE, ns(k));
    const rise = (ids, t0, step) => ids.map((id, i) => ({ id, t: t0 + i * step }));
    const shots = [];
    const SBR = BR.size, SNE = NE.size;
    // Branford
    { const ti = BR.P(41.2545, -72.755), L = BC('leetes'), C = BC('conifer'), Hh = BC('hotchkiss'), M = BC('milo'), NW = BC('northwest');
      shots.push({ S: BR, d: 3.4, card: { league: opts.branford.league, at: 1.5 }, cam: (u) => ({ pos: V(lerp(-4.0, -1.2, ease(u)), lerp(6.2, 4.2, u), lerp(9.0, 6.2, ease(u))), look: V(lerp(-0.4, 0.8, u), 0, lerp(-0.6, -1.2, u)) }) });
      shots.push({ S: BR, d: 3.8, rise: rise(bs('leetes'), 1.3, 0.75), cam: (u) => { const e = ease(u); return { pos: V(lerp(ti.x - 1.2, L.x + 0.35, e), lerp(0.22, 0.48, e), lerp(ti.z + 1.4, L.z + 1.55, e)), look: V(lerp(ti.x - 0.2, L.x, e), lerp(0.04, SBR * 0.6, e), lerp(ti.z - 0.2, L.z, e)) }; } });
      shots.push({ S: BR, d: 2.2, rise: rise(bs('conifer'), 0.45, 0), cam: (u) => { const e = easeOut(u); return { pos: V(C.x - 0.55 + 0.15 * e, lerp(0.12, 0.95, e), C.z + lerp(0.75, 1.25, e)), look: V(C.x, lerp(0.15, SBR * 0.55, e), C.z) }; } });
      shots.push({ S: BR, d: 4.2, rise: rise(bs('hotchkiss'), 0.5, 0.7), cam: (u) => { const a = lerp(-0.95, 0.85, ease(u)), R = 2.7; return { pos: V(Hh.x + Math.sin(a) * R, lerp(0.75, 1.05, u), Hh.z + Math.cos(a) * R), look: V(Hh.x, SBR * 0.45, Hh.z) }; } });
      shots.push({ S: BR, d: 3.0, rise: rise(bs('milo'), 0.4, 0.7), cam: (u) => { const e = ease(u); return { pos: V(M.x + lerp(0.5, 0.05, e), lerp(0.16, 0.34, e), M.z + lerp(2.0, 1.05, e)), look: V(M.x, SBR * 0.5, M.z) }; } });
      shots.push({ S: BR, d: 2.3, rise: rise(bs('northwest'), 1.25, 0), cam: (u) => { const e = Math.pow(ease(u), 1.4); const p0 = V(M.x + 0.3, 0.7, M.z + 1.6), p1 = V(NW.x + 0.9, 0.55, NW.z + 1.45); return { pos: p0.clone().lerp(p1, e), look: V(lerp(M.x, NW.x, e), SBR * 0.5, lerp(M.z, NW.z, e)) }; } });
      shots.push({ S: BR, d: 3.6, cam: (u) => { const e = ease(u); return { pos: V(lerp(NW.x + 0.9, 0.9, e), lerp(0.55, 5.4, e), lerp(NW.z + 1.45, 6.9, e)), look: V(lerp(NW.x, 0.7, e), lerp(SBR * 0.5, 0, e), lerp(NW.z, -1.4, e)) }; } });
      shots.push({ S: BR, d: 1.1, flashOut: true, cam: (u) => ({ pos: V(0.9, lerp(5.4, 9, u * u), lerp(6.9, 7.6, u)), look: V(0.7, 0, -1.4) }) });
    }
    // Northeast
    { const Bc = NC('branford'), SM = NC('smithfield'), BO = NC('boston'), DO = NC('dover'), SP = NC('springfield'), SC = NC('statecollege');
      shots.push({ S: NE, d: 3.4, flashIn: true, card: { league: opts.northeast.league, at: 1.6 }, cam: (u) => { const e = ease(u); return { pos: V(lerp(16, 10, e), lerp(11, 8, e), lerp(15, 12, e)), look: V(lerp(0, 1.5, e), 0, lerp(0, 1.5, e)) }; } });
      shots.push({ S: NE, d: 4.0, rise: rise(ns('branford'), 0.5, 0.7), cam: (u) => { const a = lerp(-0.75, 0.55, ease(u)), R = 3.6; return { pos: V(Bc.x + Math.sin(a) * R, lerp(1.7, 2.1, u), Bc.z + Math.cos(a) * R), look: V(Bc.x, SNE * 0.5, Bc.z) }; } });
      shots.push({ S: NE, d: 3.4, rise: [...rise(ns('smithfield'), 0.55, 0), ...rise(ns('boston'), 2.0, 0.7)], cam: (u) => { const e = ease(u); return { pos: V(lerp(SM.x - 1.0, BO.x - 0.6, e), lerp(1.3, 1.6, e), lerp(SM.z + 3.0, BO.z + 3.1, e)), look: V(lerp(SM.x, BO.x, e), SNE * 0.5, lerp(SM.z, BO.z, e)) }; } });
      shots.push({ S: NE, d: 2.6, rise: rise(ns('dover'), 0.4, 0.65), cam: (u) => { const e = ease(u); return { pos: V(DO.x + lerp(2.0, 0.7, e), lerp(0.75, 0.95, e), DO.z + lerp(3.6, 2.5, e)), look: V(DO.x, SNE * 0.55, DO.z) }; } });
      shots.push({ S: NE, d: 2.2, rise: rise(ns('springfield'), 1.05, 0), cam: (u) => { const e = Math.pow(ease(u), 1.3); return { pos: V(lerp(DO.x + 0.5, SP.x + 1.6, e), lerp(2.6, 1.3, e), lerp(DO.z + 4.2, SP.z + 2.8, e)), look: V(lerp(DO.x, SP.x, e), SNE * 0.5, lerp(DO.z, SP.z, e)) }; } });
      shots.push({ S: NE, d: 3.2, rise: rise(ns('statecollege'), 2.25, 0), cam: (u) => { const e = ease(u); return { pos: V(lerp(SP.x + 1.6, SC.x + 2.4, e), lerp(1.3, 1.35, e) + Math.sin(u * Math.PI) * 1.6, lerp(SP.z + 2.8, SC.z + 2.9, e)), look: V(lerp(SP.x, SC.x, e), SNE * 0.5, lerp(SP.z, SC.z, e)) }; } });
      shots.push({ S: NE, d: 4.8, finale: true, cam: (u) => { const e = ease(u); return { pos: V(lerp(SC.x + 2.4, 1.0, e), lerp(1.35, 9.5, e), lerp(SC.z + 2.9, 14.5, e)), look: V(lerp(SC.x, 1.4, e), lerp(SNE * 0.5, 1.6, e), lerp(SC.z, 0.4, e)) }; } });
      shots.push({ S: NE, d: 3.2, hold: true, cam: (u) => ({ pos: V(1.0 + u * 0.5, 9.5 - u * 0.3, 14.5 - u * 0.7), look: V(1.4, 1.6, 0.4) }) });
    }
    // Timeline: each shot's start, every rise in absolute seconds, overlay slots.
    let t = 0; for (const s of shots) { s.t0 = t; t += s.d; }
    const total = t, finaleShot = shots.find((s) => s.finale), trackEnd = finaleShot.t0;
    const rises = new Map(); for (const s of shots) for (const r2 of s.rise || []) rises.set(r2.id, { t: s.t0 + r2.t, S: s.S });
    // Finale: Branford League rises again over Long Island Sound, next to Branford, CT -- everyone on one map.
    const sky = [];
    { const Bc = NC('branford'), ids = opts.branford.teams.map((x) => x.id);
      ids.forEach((id, i) => { const a = (i / ids.length) * Math.PI * 1.1 - Math.PI * 0.55, R = 4.2; sky.push({ id, x: Bc.x + Math.sin(a) * R, y: 2.2 + Math.cos(a * 2) * 0.25, z: Bc.z + 2.6 - Math.cos(a) * 1.2 + 1.0, t: finaleShot.t0 + 0.4 + i * 0.08 }); }); }
    const slots = [];
    for (const s of shots) if (s.card) slots.push({ kind: 'gap', league: s.card.league, at: s.t0 + s.card.at, half: 1.1 });
    const order = [...rises.entries()].sort((a, b) => a[1].t - b[1].t);
    order.forEach(([id, r2], i) => { const next = order[i + 1] ? order[i + 1][1].t : r2.t + 1.2; const team = emblems.get(id).userData.team; slots.push({ kind: 'team', id, league: team.league, at: r2.t + 0.35, half: Math.max(0.3, Math.min(0.75, (next - r2.t) / 2)) }); });
    slots.sort((a, b) => a.at - b.at);
    // ---- frame
    cv.style.opacity = 1; host.appendChild(cv);
    let curScene = null;
    const step = (el) => {
      const sTime = el / 1000;
      let si = 0; while (si < shots.length - 1 && sTime >= shots[si + 1].t0) si++;
      const sh = shots[si], u = clamp01((sTime - sh.t0) / sh.d), S = sh.S;
      if (curScene !== S) { curScene = S; for (const [, g] of emblems) if (g.parent) g.parent.remove(g); }
      const c = sh.cam(u); camera.position.copy(c.pos); camera.lookAt(c.look);
      // emblems on this map: hidden until their rise, then up out of the ground with a ring of light
      for (const [id, rg] of S.rigs) {
        const r2 = rises.get(id), since = r2 ? sTime - r2.t : -1, g = rg.g;
        if (since < 0) { rg.base.visible = rg.ring.visible = false; if (g.parent === S.scene) S.scene.remove(g); rg.glow.intensity = 0; rg.burst.material.opacity = 0; continue; }
        if (g.parent !== S.scene) S.scene.add(g);
        rg.base.visible = rg.ring.visible = true;
        const k = clamp01(since / 0.7), y = rg.at.y + rg.plinthR * 0.2 + rg.size * 0.55 + lerp(-rg.size * 1.3, 0, backOut(k)) + Math.sin(sTime * 1.6 + rg.at.x) * rg.size * 0.03;
        g.position.set(rg.at.x, y, rg.at.z); g.scale.setScalar(rg.size * lerp(0.6, 1, easeOut(k)));
        const yaw = Math.atan2(camera.position.x - rg.at.x, camera.position.z - rg.at.z); g.rotation.set(0, yaw * 0.9 + (1 - easeOut(clamp01(since / 0.9))) * 2.4, 0);
        const bk = clamp01(since / 1.1); rg.burst.material.opacity = (1 - bk) * 0.7; rg.burst.scale.setScalar(rg.plinthR * lerp(1, 4, easeOut(bk)));
        rg.glow.intensity = since < 1.5 ? (1 - since / 1.5) * 3 : 0;
      }
      // finale: Branford League rises off Branford, CT into an arc over the Sound
      if (S === NE) for (const sk of sky) {
        const g = emblems.get(sk.id), since = sTime - sk.t; if (!g) continue;
        if (since < 0) { if (g.parent === S.scene && !S.rigs.has(sk.id)) S.scene.remove(g); continue; }
        if (g.parent !== S.scene) S.scene.add(g);
        const Bc = NC('branford'), k = easeOut(clamp01(since / 1.4));
        g.position.set(lerp(Bc.x, sk.x, k), lerp(0.4, sk.y, k) + Math.sin(sTime * 1.4 + sk.x) * 0.05, lerp(Bc.z, sk.z, k)); g.scale.setScalar(lerp(0.3, 0.85, k));
        g.rotation.set(0, Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z) * 0.9 + (1 - k) * 3, 0);
      }
      S.tick(sTime);
      // cut flashes between the two maps
      let ex = 1;
      if (sh.flashOut) ex = 1 + 5 * Math.pow(u, 3);
      if (sh.flashIn) ex = 1 + 5 * Math.pow(clamp01(1 - u / 0.18), 2);
      renderer.toneMappingExposure = ex;
      renderer.render(S.scene, camera);
    };
    const rec = opts.record;
    if (rec) { const n = Math.round(total * rec.fps); for (let i = 0; i < n; i++) { step((i * 1000) / rec.fps); await rec.onFrame(cv, i); } }
    else await new Promise((res) => { const t0 = performance.now(); const f = (now) => { const el = now - t0; step(el); if (el < total * 1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    cv.remove();
    for (const [, g] of emblems) { if (g.parent) g.parent.remove(g); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1); }
    renderer.shadowMap.enabled = prevShadow; renderer.toneMappingExposure = prevExp;
    return { slots, trackEnd, total };
  }

  window.DeskWorld = { render };
})();
