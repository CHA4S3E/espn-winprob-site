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
  const FALL = ['#d9822b', '#c4512a', '#e3a32f', '#b8462a', '#e8bf4a', '#a8682e', '#d96f2b', '#9c3b26'];
  const STILL_GREEN = ['#4f8a3a', '#5d9840', '#6aa04a', '#7a9a45'];
  const PINES = ['#2f5f33', '#376b39', '#28512d'];
  const leafColor = (r) => (r() < 0.68 ? FALL[Math.floor(r() * FALL.length)] : STILL_GREEN[Math.floor(r() * STILL_GREEN.length)]);

  // ------------------------------------------------------------------ helpers
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  const easeOut = (u) => 1 - Math.pow(1 - u, 3);
  const easeIn = (u) => u * u * u;
  const backOut = (u) => { const c = 1.7; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
  // speed ramp: quick -> slow through the middle -> quick (0..1 -> 0..1)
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
  function waterNormal(THREE, seed) {
    const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const x = cv.getContext('2d'), img = x.createImageData(n, n), r = rng(seed);
    const waves = Array.from({ length: 9 }, () => ({ kx: Math.round((r() * 3 + 1)) * (r() < 0.5 ? -1 : 1), ky: Math.round(r() * 3 + 1), ph: r() * 6.28, a: 0.2 + r() * 0.4 }));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let dx = 0, dy = 0; for (const w of waves) { const p = (w.kx * i + w.ky * j) / n * 6.283 + w.ph; const c = Math.cos(p) * w.a; dx += c * w.kx; dy += c * w.ky; }
      const k = (j * n + i) * 4; img.data[k] = 128 + dx * 10; img.data[k + 1] = 128 + dy * 10; img.data[k + 2] = 255; img.data[k + 3] = 255;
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
    function extrude(polys, depth, mats, y0 = 0, bevel) {
      const g = new THREE.ExtrudeGeometry(shapes(polys), bevel ? { depth, bevelEnabled: true, bevelThickness: bevel.t, bevelSize: bevel.s, bevelOffset: -bevel.s, bevelSegments: 2, curveSegments: 1 } : { depth, bevelEnabled: false, curveSegments: 1 });
      const m = new THREE.Mesh(g, mats); m.rotation.x = -Math.PI / 2; m.position.y = y0; m.receiveShadow = true; return m;
    }
    function ribbon(lines, y, width, mat, closed) {
      const pos = [];
      for (const line of lines) {
        const r = ringXY(line);
        for (let i = 0; i < r.length - 1; i++) {
          const [x1, n1] = r[i], [x2, n2] = r[i + 1], dx = x2 - x1, dz = -(n2 - n1), L = Math.hypot(dx, dz) || 1, px = (-dz / L) * width / 2, pz = (dx / L) * width / 2;
          const a = [x1 - px, y, -n1 - pz], b = [x1 + px, y, -n1 + pz], c = [x2 + px, y, -n2 + pz], d = [x2 - px, y, -n2 - pz];
          pos.push(...a, ...c, ...b, ...a, ...d, ...c);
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
  function scatter(THREE, parent, geo, mat, list, castShadow) {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length), q = new THREE.Object3D(), c = new THREE.Color();
    list.forEach((it, i) => { q.position.set(it.x, it.y, it.z); q.rotation.set(it.rx || 0, it.ry || 0, 0); q.scale.set(it.sx || it.s, it.sy || it.s, it.sz || it.s); q.updateMatrix(); m.setMatrixAt(i, q.matrix); c.set(it.c); m.setColorAt(i, c); });
    m.castShadow = !!castShadow; m.receiveShadow = true; parent.add(m); return m;
  }

  // ------------------------------------------------------------------ team stadium
  // A small bowl in the team's colors with a striped field, light towers and
  // two flags; the emblem floats above it.
  function stadium(THREE, team, R, night) {
    // An oval venue: concrete plinth, an arched outer wall with a team-color band,
    // three tiers of seats in team colors, a striped field, a white cantilevered
    // roof ring, four light towers and two flags. Everything sits inside 1.12 R.
    const g = new THREE.Group(), col = new THREE.Color(team.color || '#2f6bff');
    const hsl = {}; col.getHSL(hsl);
    const seat = col.clone(), seat2 = col.clone().offsetHSL(0, 0, hsl.l > 0.5 ? -0.12 : 0.1), dark = col.clone().lerp(new THREE.Color('#151a26'), 0.6);
    const OV = 0.74; // oval squash (z)
    const lathe = (pts, mat, seg = 72) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x * R, y * R)), seg), mat); m.scale.z = OV; m.castShadow = m.receiveShadow = true; return m; };
    const concrete = new THREE.MeshStandardMaterial({ color: night ? 0x8a8f99 : 0xd9d6cf, roughness: 0.85 });
    // plinth (the ground the venue sits on)
    g.add(lathe([[0, 0], [1.1, 0], [1.12, 0.03], [1.1, 0.05], [0, 0.05]], concrete));
    // outer wall with arches
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 64; const x = cv.getContext('2d');
    x.fillStyle = '#e9e5dc'; x.fillRect(0, 0, 512, 64); x.fillStyle = '#' + dark.getHexString();
    for (let i = 0; i < 32; i++) { x.beginPath(); x.moveTo(i * 16 + 4, 64); x.lineTo(i * 16 + 4, 30); x.arc(i * 16 + 8, 30, 4, Math.PI, 0); x.lineTo(i * 16 + 12, 64); x.fill(); }
    x.fillStyle = '#' + col.getHexString(); x.fillRect(0, 6, 512, 8);
    const wt = new THREE.CanvasTexture(cv); wt.wrapS = THREE.RepeatWrapping; wt.repeat.x = 2; wt.colorSpace = THREE.SRGBColorSpace;
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.02, R * 1.05, R * 0.3, 72, 1, true), new THREE.MeshStandardMaterial({ map: wt, roughness: 0.7, emissive: night ? 0x403020 : 0, side: THREE.DoubleSide }));
    wall.scale.z = OV; wall.position.y = R * 0.2; wall.castShadow = true; g.add(wall);
    // seating tiers (inside of the bowl), lower tier lighter
    g.add(lathe([[0.64, 0.06], [0.78, 0.15], [0.8, 0.15]], new THREE.MeshStandardMaterial({ color: seat2, roughness: 0.65, side: THREE.DoubleSide })));
    g.add(lathe([[0.8, 0.15], [0.84, 0.17], [0.96, 0.3], [1.0, 0.33]], new THREE.MeshStandardMaterial({ color: seat, roughness: 0.6, side: THREE.DoubleSide })));
    // roof ring: white, cantilevered inward, with a lit edge at night
    g.add(lathe([[0.86, 0.39], [1.04, 0.36], [1.05, 0.38], [0.86, 0.41]], new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.35, metalness: 0.3, emissive: night ? 0x6b7a90 : 0, side: THREE.DoubleSide })));
    const edge = new THREE.Mesh(new THREE.TorusGeometry(R * 0.86, R * 0.012, 6, 72), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: night ? 2.2 : 0.5 }));
    edge.rotation.x = Math.PI / 2; edge.scale.y = OV; edge.position.y = R * 0.4; g.add(edge);
    // field
    const field = new THREE.Mesh(new THREE.CircleGeometry(R * 0.66, 64), new THREE.MeshStandardMaterial({ map: fieldTex(THREE, '#' + col.getHexString()), roughness: 0.9, emissive: night ? 0x234a1c : 0 }));
    field.rotation.x = -Math.PI / 2; field.scale.y = OV; field.position.y = R * 0.055; field.receiveShadow = true; g.add(field);
    // light towers (inside the footprint) and flags on the roof
    const towers = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = sx * R * 0.78, pz = sz * R * 0.78 * OV;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.012, R * 0.018, R * 0.5, 6), new THREE.MeshStandardMaterial({ color: 0xb8bec6, metalness: 0.6, roughness: 0.35 }));
      pole.position.set(px, R * 0.62, pz); pole.castShadow = true;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(R * 0.14, R * 0.07, R * 0.03), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3cf, emissiveIntensity: 0.3 }));
      lamp.position.set(px, R * 0.88, pz); lamp.lookAt(0, 0, 0);
      g.add(pole, lamp); towers.push(lamp);
    }
    const flags = [];
    for (const sx of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.007, R * 0.007, R * 0.24, 5), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.5 }));
      pole.position.set(sx * R * 0.3, R * 0.52, -R * 0.95 * OV); g.add(pole);
      const geo = new THREE.PlaneGeometry(R * 0.22, R * 0.12, 10, 4); geo.translate(R * 0.11, 0, 0);
      const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: 0.7, emissive: col, emissiveIntensity: night ? 0.5 : 0 }));
      cloth.position.set(sx * R * 0.3, R * 0.58, -R * 0.95 * OV); cloth.castShadow = true; g.add(cloth);
      flags.push({ cloth, base: geo.attributes.position.array.slice(), ph: sx * 1.7 });
    }
    let light = null;
    if (night) { light = new THREE.PointLight(0xfff1d0, 0, R * 5, 1.4); light.position.set(0, R * 1.1, 0); g.add(light); }
    const wave = (s) => {
      for (const f of flags) {
        const p = f.cloth.geometry.attributes.position, b = f.base;
        for (let i = 0; i < p.count; i++) { const xx = b[i * 3]; p.array[i * 3 + 2] = b[i * 3 + 2] + Math.sin(xx / R * 26 - s * 7 + f.ph) * (xx / (R * 0.22)) * R * 0.035; }
        p.needsUpdate = true; f.cloth.geometry.computeVertexNormals();
      }
    };
    return { g, wave, light, towers, radius: R * 1.12 };
  }
  // Lay out each spot's stadiums so none overlap (each other or another spot's)
  // and every one sits fully on land: a row around the spot, nudged as needed.
  function layoutSpots(spots, P, onLand, R) {
    const out = [], GAP = R * 2.55, fits = (x, z) => out.every((p) => Math.hypot(p.x - x, p.z - z) >= GAP) && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => onLand(x + Math.cos(k * 0.785) * R * 1.15, z + Math.sin(k * 0.785) * R * 0.9));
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
    scene.background = night ? skyTex(THREE, [[0, '#050a1c'], [0.4, '#0c1a3a'], [0.5, '#1d2c52'], [1, '#1d2c52']]) : skyTex(THREE, [[0, '#3f6fb0'], [0.38, '#9dbfe0'], [0.5, '#f2d3a6'], [1, '#f2d3a6']]);
    scene.fog = night ? new THREE.Fog(0x1d2c52, 8, 22) : new THREE.Fog(0xf2d3a6, 8, 22);
    const map = makeMap(THREE, { lat: 41.278, lon: -72.795, k: 1 }); // 1 unit = 1 km
    // water
    const waterN = waterNormal(THREE, 3); waterN.repeat.set(36, 36);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: night ? 0x0a1f3a : 0x1f5f8c, roughness: 0.08, metalness: 0.1, normalMap: waterN, normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: night ? 0.4 : 1.2 }));
    const WY = 0.04; // water level: the land rises only ~12 m above it, through a gentle sandy slope
    water.rotation.x = -Math.PI / 2; water.position.y = WY; water.receiveShadow = true; root.add(water);
    const insetHide = [water];
    // the lighter water near shore: three stacked bands, so it fades out from the beach
    (Array.isArray(B.shallows[0][0][0]) && Array.isArray(B.shallows[0][0][0][0]) ? B.shallows : [B.shallows]).forEach((band, i) =>
      root.add(map.extrude(band, 0.0004, new THREE.MeshStandardMaterial({ color: night ? 0x2a5f80 : 0x63c6d8, transparent: true, opacity: night ? 0.12 : 0.2, roughness: 0.15, depthWrite: false }), WY + 0.0012 + i * 0.0002)));
    // land: the town brighter than its neighbors; sandy edges
    const grass = noiseTex(THREE, night ? '#1d2a16' : '#7a9a45', 0.12, 512, 11); grass.repeat.set(2, 2);
    const grass2 = noiseTex(THREE, night ? '#1b2416' : '#8c9c5c', 0.1, 512, 12); grass2.repeat.set(2, 2);
    const sand = new THREE.MeshStandardMaterial({ color: night ? 0x3c3a30 : 0xd6c79e, roughness: 0.95 });
    const envI = night ? 0.25 : 1;
    // one piece of land with a gently sloped sandy edge (a beach, not a cliff), the town as a flat tint on top
    root.add(map.extrude(B.land || [...B.town, ...B.neighbors], 0.004, [new THREE.MeshStandardMaterial({ map: grass2, roughness: 0.95, envMapIntensity: envI }), sand], 0.003, { t: 0.045, s: 0.085 }));
    root.add(map.extrude(B.town, 0.002, new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95, envMapIntensity: envI }), 0.052));
    const townXY = B.town.map((p) => p.map(map.ringXY)), landXY = [...townXY, ...B.neighbors.map((p) => p.map(map.ringXY))];
    const inTown = (x, z) => map.inPolys(townXY, x, z), onLand = (x, z) => map.inPolys(landXY, x, z);
    const top = (x, z) => (inTown(x, z) ? 0.054 : 0.052);
    // the town line glows faintly
    root.add(map.ribbon(B.town.map((p) => p[0]).filter((ring) => ring.length > 60), 0.0555, 0.016, new THREE.MeshBasicMaterial({ color: night ? 0x7fd8ff : 0xfff2c0, transparent: true, opacity: 0.6 })));
    // roads: I-95 and Route 1, with traffic
    const asph = new THREE.MeshStandardMaterial({ color: night ? 0x232833 : 0x4b4f57, roughness: 0.8, emissive: night ? 0x3a2408 : 0, emissiveIntensity: 1 });
    const i95 = (B.roads && B.roads.i95) || [], us1 = (B.roads && B.roads.us1) || [];
    root.add(map.ribbon(i95, 0.0565, 0.06, asph)); root.add(map.ribbon(us1, 0.056, 0.03, asph));
    const lanes = i95.map((l) => map.path(l));
    const carGeo = new THREE.BoxGeometry(0.018, 0.009, 0.009), cars = [];
    const carMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3, emissive: night ? 0xffe2a0 : 0x000000, emissiveIntensity: night ? 1.2 : 0 });
    for (const ln of lanes) for (let i = 0; i < Math.floor(ln.len * 22); i++) cars.push({ ln, d0: r() * ln.len, dir: r() < 0.5 ? 1 : -1, v: 0.7 + r() * 0.35, c: ['#e8e8e8', '#202020', '#9a2a2a', '#2a4a8a', '#8a8a8a', '#d0c0a0'][Math.floor(r() * 6)] });
    const carMesh = cars.length ? new THREE.InstancedMesh(carGeo, carMat, cars.length) : null;
    if (carMesh) { cars.forEach((c, i) => carMesh.setColorAt(i, new THREE.Color(night ? '#ffd27a' : c.c))); root.add(carMesh); }
    // trees, houses; kept clear of the stadiums and roads
    const STAD_R = 0.11;
    const spotPts = layoutSpots(opts.branford.spots, map.P, onLand, STAD_R);
    const nearSpot = (x, z, d) => spotPts.some((p) => Math.hypot(p.x - x, p.z - z) < d);
    const nearRoad = (x, z) => lanes.some((ln) => { for (let d = 0; d < ln.len; d += 0.08) { const p = ln.at(d); if (Math.abs(p.x - x) < 0.05 && Math.abs(p.z - z) < 0.05) return true; } return false; });
    const [lon0, lat0, lon1, lat1] = B.box, pa = map.P(lat0, lon0), pb = map.P(lat1, lon1);
    const trees = [], houses = [], roofs = [], windows = [];
    // woods: tree cover follows a soft noise field, so there are dense stands and open clearings
    const wood = (x, z) => 0.5 + 0.25 * Math.sin(x * 2.3 + Math.sin(z * 1.7)) + 0.25 * Math.sin(z * 2.9 + Math.cos(x * 1.3) * 1.5);
    for (let i = 0; i < 160000 && trees.length < 26000; i++) {
      const x = lerp(pa.x, pb.x, r()), z = lerp(pb.z, pa.z, r());
      if (!onLand(x, z) || nearSpot(x, z, STAD_R * 1.6)) continue;
      const shore = !onLand(x, z + 0.25) || !onLand(x, z - 0.25) || !onLand(x + 0.25, z) || !onLand(x - 0.25, z);
      const dense = inTown(x, z);
      if ((shore && r() < 0.2) || (dense && r() < 0.035)) {
        if (houses.length < 2200 && !nearRoad(x, z)) {
          const s = 0.012 + r() * 0.012, w = s * (0.8 + r() * 0.8), ry = r() * 6.28, y = top(x, z);
          const hc = ['#f4f1ea', '#e8e2d4', '#c9d3dc', '#f0e6cf', '#b6c3c9', '#d9c7a6', '#8fa3b5', '#a8b89a', '#c98f6a', '#7b8a9a'][Math.floor(r() * 10)];
          houses.push({ x, y: y + s * 0.4, z, s: w, sy: s * 0.8, sz: s, ry, c: night ? new THREE.Color(hc).multiplyScalar(0.45).getStyle() : hc });
          roofs.push({ x, y: y + s * 1.1, z, s: Math.max(w, s) * 0.82, sy: s * 0.6, ry: ry + Math.PI / 4, c: ['#5b4a42', '#3e4a5a', '#7a3b2e', '#4b4b4b', '#2f3e2f'][Math.floor(r() * 5)] });
          if (night && r() < 0.75) windows.push({ x, y: y + s * 0.45, z, s: w * 1.04, sy: s * 0.28, sz: s * 1.04, ry, c: r() < 0.8 ? '#ffc46b' : '#ffe8b0' });
        }
        continue;
      }
      if (r() > wood(x, z) * 0.9) continue;
      const pine = r() < 0.28, s = 0.009 + r() * 0.011;
      trees.push({ x, y: top(x, z) + (pine ? s * 0.95 : s * 0.7), z, s, sy: pine ? s * 2.1 : s * 0.95, ry: r() * 6, c: pine ? PINES[Math.floor(r() * 3)] : leafColor(r), pine });
    }
    const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true, envMapIntensity: envI });
    if (night) for (const t of trees) t.c = new THREE.Color(t.c).multiplyScalar(0.55).getStyle();
    scatter(THREE, root, new THREE.ConeGeometry(0.5, 1, 7), leafMat, trees.filter((t) => t.pine), true);
    scatter(THREE, root, new THREE.DodecahedronGeometry(0.62, 0), leafMat, trees.filter((t) => !t.pine), true);
    scatter(THREE, root, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7 }), houses, true);
    scatter(THREE, root, new THREE.ConeGeometry(0.75, 1, 4), new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }), roofs, true);
    if (windows.length) scatter(THREE, root, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb860, emissiveIntensity: 2.4, roughness: 1 }), windows, false);
    // landmarks
    const white = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.6, emissive: night ? 0x2a2a30 : 0 });
    if (LM.green) { // the green, its three white churches and the town hall
      const c = map.P(LM.green.lat, LM.green.lon);
      const lawn = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.004, 0.16), new THREE.MeshStandardMaterial({ color: night ? 0x2f5a26 : 0x8fca5a, roughness: 0.9 })); lawn.position.set(c.x, 0.062, c.z); lawn.receiveShadow = true; root.add(lawn);
      for (const [dx, dz, big] of [[-0.12, -0.1, 0], [0.13, -0.1, 0], [0.0, 0.11, 1]]) {
        const ch = new THREE.Group(), w = big ? 1.3 : 1;
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.035 * w, 0.03 * w, 0.06 * w), white); body.position.y = 0.015 * w;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.03 * w, 0.02 * w, 4), new THREE.MeshStandardMaterial({ color: 0x5a5a5a })); roof.position.y = 0.04 * w; roof.rotation.y = Math.PI / 4; roof.scale.z = 1.6;
        const tower = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.045, 0.016), white); tower.position.set(0, 0.045, 0.026);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.045, 6), white); spire.position.set(0, 0.09, 0.026);
        ch.add(body, roof, tower, spire); ch.traverse((m) => { m.castShadow = true; }); ch.position.set(c.x + dx, 0.062, c.z + dz); root.add(ch);
      }
    }
    if (LM.station) { // the station and a Shore Line train on the platform
      const c = map.P(LM.station.lat, LM.station.lon);
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.025), new THREE.MeshStandardMaterial({ color: 0x8a3b2e, roughness: 0.7 })); st.position.set(c.x, 0.07, c.z); st.castShadow = true; root.add(st);
      const train = new THREE.Group();
      for (let i = 0; i < 5; i++) { const car = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.014, 0.013), new THREE.MeshStandardMaterial({ color: i ? 0xb8c0c8 : 0xd23c2c, metalness: 0.4, roughness: 0.4, emissive: night ? 0x6a5a30 : 0 })); car.position.x = i * 0.054; car.castShadow = true; train.add(car); }
      train.position.set(c.x - 0.1, 0.07, c.z + 0.03); train.rotation.y = -0.18; root.add(train);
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
    const boatHull = new THREE.BoxGeometry(0.03, 0.01, 0.011);
    scatter(THREE, root, boatHull, new THREE.MeshStandardMaterial({ roughness: 0.4 }), docks.map((d) => ({ ...d, y: WY + 0.007, s: 1, c: r() < 0.7 ? '#ffffff' : '#c9d6e3' })), true);
    if (LM.quarry) { // the Stony Creek quarry: a stepped granite pit
      const c = map.P(LM.quarry.lat, LM.quarry.lon);
      for (let k = 0; k < 4; k++) { const step = new THREE.Mesh(new THREE.CylinderGeometry(0.16 - k * 0.03, 0.16 - k * 0.03, 0.012, 9), new THREE.MeshStandardMaterial({ color: k % 2 ? 0xb9a7a0 : 0xa8958c, roughness: 0.95, flatShading: true })); step.position.set(c.x, 0.064 - k * 0.006 + 0.002, c.z); step.scale.z = 0.7; root.add(step); }
    }
    // the Thimble Islands ferries: out from the Stony Creek dock, around the islands, and back
    const boats = [];
    if (LM.stonyCreekDock) {
      const d = map.P(LM.stonyCreekDock.lat, LM.stonyCreekDock.lon);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Group();
        const hull = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.014, 0.018), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.012, 0.014), new THREE.MeshStandardMaterial({ color: i === 1 ? 0x2b5c8a : 0x8a2b2b, emissive: night ? 0x7a6030 : 0 })); cabin.position.y = 0.012;
        const wake = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.026), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: night ? 0.15 : 0.4, depthWrite: false })); wake.rotation.x = -Math.PI / 2; wake.position.set(-0.1, -0.006, 0);
        hull.castShadow = cabin.castShadow = true; b.add(hull, cabin, wake); root.add(b);
        boats.push({ b, kind: 'ferry', cx: d.x + 0.05 + i * 0.04, cz: d.z + 0.55 + i * 0.05, rx: 0.32 + i * 0.08, rz: 0.22, ph: i * 2.1, v: 0.16 });
      }
    }
    for (let i = 0; i < 14; i++) { // sailboats out on the Sound
      let x, z; do { x = lerp(-8, 8, r()); z = lerp(1.2, 5, r()); } while (onLand(x, z));
      const b = new THREE.Group(), hull = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, 0.014), new THREE.MeshStandardMaterial({ color: 0xffffff }));
      const sail = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.05, 3), new THREE.MeshStandardMaterial({ color: 0xfafafa, emissive: night ? 0x202020 : 0 })); sail.position.y = 0.03;
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.016), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: night ? 0.12 : 0.3, depthWrite: false })); wake.rotation.x = -Math.PI / 2; wake.position.set(-0.07, -0.005, 0);
      hull.castShadow = sail.castShadow = true; b.add(hull, sail, wake); root.add(b);
      boats.push({ b, kind: 'sail', x0: x, z0: z, a: r() * 6.28, v: 0.04 + r() * 0.04 });
    }
    // gulls along the shore
    const gulls = [], gullGeo = new THREE.BufferGeometry();
    gullGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.02, 0, 0, 0, 0, 0.004, 0, 0.004, -0.004, 0.02, 0, 0, 0, 0, 0.004, 0, 0.004, -0.004], 3)); gullGeo.computeVertexNormals();
    if (!night) for (let i = 0; i < 16; i++) {
      const gm = new THREE.Mesh(gullGeo, new THREE.MeshStandardMaterial({ color: 0xf4f4f4, side: THREE.DoubleSide })); root.add(gm);
      const near = i % 2 && LM.stonyCreekDock ? map.P(LM.stonyCreekDock.lat, LM.stonyCreekDock.lon) : LM.branfordPoint ? map.P(LM.branfordPoint.lat, LM.branfordPoint.lon) : { x: 0, z: 0 };
      gulls.push({ m: gm, cx: near.x + (r() - 0.5) * 0.8, cz: near.z + 0.2 + r() * 0.4, R: 0.12 + r() * 0.18, h: 0.18 + r() * 0.25, v: 0.5 + r() * 0.4, ph: r() * 6.28 });
    }
    // stars at night
    if (night) {
      const pos = []; for (let i = 0; i < 1500; i++) { const th = r() * Math.PI * 2, ph = r() * 0.45 + 0.08; pos.push(Math.cos(th) * Math.cos(ph) * 60, Math.sin(ph) * 60, Math.sin(th) * Math.cos(ph) * 60); }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, fog: false })));
    }
    // light
    if (night) {
      scene.add(new THREE.HemisphereLight(0x4a62a0, 0x0c0e14, 0.22));
      const moon = new THREE.DirectionalLight(0x9fb8ff, 0.55); moon.position.set(6, 9, -4); moon.castShadow = true; moon.shadow.mapSize.set(4096, 4096); Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 0.5, far: 30 }); moon.shadow.bias = -0.0004; scene.add(moon);
    } else {
      scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x6a6040, 0.6));
      const sun = new THREE.DirectionalLight(0xffcf8f, 3.0); sun.position.set(-9, 4.2, 4); sun.target.position.set(0, 0, -1);
      sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 0.5, far: 30 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.008;
      scene.add(sun, sun.target);
    }
    // stadiums + emblems
    const rigs = new Map(), SIZE = 0.16, R = STAD_R;
    for (const p of spotPts) {
      const g = emblems.get(p.id); if (!g) continue;
      const st = stadium(THREE, g.userData.team, R, night); st.g.position.set(p.x, top(p.x, p.z), p.z); root.add(st.g);
      rigs.set(p.id, { g, st, at: { x: p.x, y: top(p.x, p.z), z: p.z }, size: SIZE, hover: R * 1.25, water: !onLand(p.x, p.z + 0.3) });
    }
    const tick = (s) => {
      waterN.offset.set(s * 0.012, s * 0.007);
      if (carMesh) { const q = new THREE.Object3D(); cars.forEach((c, i) => { const p = c.ln.at(c.d0 + c.dir * c.v * s * 0.5); q.position.set(p.x + Math.cos(p.a) * 0.012 * c.dir, 0.061, p.z - Math.sin(p.a) * 0.012 * c.dir); q.rotation.set(0, p.a + Math.PI / 2, 0); q.updateMatrix(); carMesh.setMatrixAt(i, q.matrix); }); carMesh.instanceMatrix.needsUpdate = true; }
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
    return { scene, root, map, rigs, tick, P: map.P, size: SIZE, night, onLand, insetHide, base };
  }

  // ------------------------------------------------------------------ Northeast
  function buildNortheast(THREE, opts, env, emblems) {
    const N = opts.geo.northeast, night = opts.night, r = rng(19);
    const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
    scene.environment = env;
    scene.background = night ? skyTex(THREE, [[0, '#040918'], [0.4, '#0b1736'], [0.5, '#1c2a4e'], [1, '#1c2a4e']]) : skyTex(THREE, [[0, '#3a68aa'], [0.38, '#98bbe0'], [0.5, '#f2d3a6'], [1, '#f2d3a6']]);
    scene.fog = night ? new THREE.Fog(0x1c2a4e, 24, 70) : new THREE.Fog(0xf2d3a6, 24, 70);
    const map = makeMap(THREE, { lat: 42.3, lon: -73.6, k: 25 }); // 1 unit = 25 km
    const waterN = waterNormal(THREE, 5); waterN.repeat.set(48, 48);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: night ? 0x08192f : 0x1c5788, roughness: 0.1, metalness: 0.1, normalMap: waterN, normalScale: new THREE.Vector2(0.3, 0.3), envMapIntensity: night ? 0.4 : 1.1 }));
    water.rotation.x = -Math.PI / 2; water.receiveShadow = true; root.add(water);
    const sand = new THREE.MeshStandardMaterial({ color: night ? 0x5d5644 : 0xcdb586, roughness: 0.9 });
    const far = noiseTex(THREE, night ? '#25311f' : '#7f8a58', 0.1, 512, 21); far.repeat.set(0.25, 0.25);
    const envI = night ? 0.25 : 1;
    (N.shallows || []).forEach((band, i) => root.add(map.extrude(band, 0.002, new THREE.MeshStandardMaterial({ color: night ? 0x2a5f80 : 0x63c6d8, transparent: true, opacity: night ? 0.12 : 0.2, roughness: 0.15, depthWrite: false }), 0.004 + i * 0.002)));
    root.add(map.extrude(N.coast || N.land, 0.02, [new THREE.MeshStandardMaterial({ map: far, roughness: 0.95, envMapIntensity: envI }), sand], 0.03, { t: 0.06, s: 0.3 }));
    const tones = { CT: '#8fae55', RI: '#a3b965', MA: '#86a853', VT: '#7c9a4c', NH: '#869f52', ME: '#73964d', NY: '#94b060', PA: '#8aa758', NJ: '#9cb562' };
    const stXY = [];
    for (const [k, polys] of Object.entries(N.states)) {
      const t = noiseTex(THREE, night ? new THREE.Color(tones[k] || '#8fae55').multiplyScalar(0.4).getStyle() : tones[k] || '#8fae55', 0.09, 256, k.charCodeAt(0) * 7 + k.charCodeAt(1)); t.repeat.set(0.3, 0.3);
      root.add(map.extrude(polys, 0.004, new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, envMapIntensity: envI }), 0.108));
      root.add(map.ribbon(polys.map((p) => p[0]), 0.114, 0.05, new THREE.MeshBasicMaterial({ color: night ? 0x9fd8ff : 0xffffff, transparent: true, opacity: night ? 0.55 : 0.8 })));
      stXY.push(...polys.map((p) => p.map(map.ringXY)));
    }
    const landXY = N.land.map((p) => p.map(map.ringXY));
    const top = (x, z) => (map.inPolys(stXY, x, z) ? 0.112 : map.inPolys(landXY, x, z) ? 0.11 : 0);
    const STAD_R = 0.32;
    const spotPts = layoutSpots(opts.northeast.spots, map.P, (x, z) => top(x, z) >= 0.112, STAD_R);
    const nearSpot = (x, z, d) => spotPts.some((p) => Math.hypot(p.x - x, p.z - z) < d);
    const peaks = [], trees = [], towers = [], lights = [];
    const ranges = [[44.2, -71.4, 0.9, 0.6], [44.0, -72.85, 0.4, 1.2], [44.1, -74.2, 1.0, 0.8], [42.15, -74.3, 0.5, 0.35], [41.2, -76.8, 1.6, 0.6], [40.8, -78.3, 1.3, 0.5], [45.2, -69.6, 1.2, 0.8], [42.7, -73.1, 0.4, 0.5]];
    for (const [lat, lon, sx, sy] of ranges) for (let i = 0; i < 80; i++) {
      const p = map.P(lat + (r() - 0.5) * sy, lon + (r() - 0.5) * sx); const t0 = top(p.x, p.z); if (t0 < 0.112 || nearSpot(p.x, p.z, 1.2)) continue;
      const s = 0.25 + r() * 0.45; peaks.push({ x: p.x, y: t0 + s * 0.45, z: p.z, s, sy: s * (0.7 + r() * 0.6), ry: r() * 6, c: r() < 0.22 ? '#8b8f7a' : r() < 0.6 ? ['#b07a3a', '#a85a2e', '#c08a3c', '#9c6a32'][Math.floor(r() * 4)] : ['#4f7a45', '#5a8650', '#466e3e'][Math.floor(r() * 3)] });
    }
    for (let i = 0; i < 20000 && trees.length < 6000; i++) {
      const x = lerp(-30, 26, r()), z = lerp(-24, 18, r()), t0 = top(x, z); if (t0 < 0.112 || nearSpot(x, z, 0.75)) continue;
      const s = 0.08 + r() * 0.07, pine = r() < 0.38; trees.push({ x, y: t0 + (pine ? s * 0.9 : s * 0.7), z, s, sy: pine ? s * 1.8 : s * 1.05, pine, c: pine ? PINES[Math.floor(r() * 3)] : leafColor(r) });
    }
    const city = (lat, lon, n, h, spread) => { const c = map.P(lat, lon); for (let i = 0; i < n; i++) { const x = c.x + (r() - 0.5) * spread, z = c.z + (r() - 0.5) * spread, hh = h * 0.6 * (0.3 + r() * r()); if (nearSpot(x, z, 1.0)) continue; towers.push({ x, y: 0.112 + hh / 2, z, s: 0.09 + r() * 0.06, sy: hh, c: ['#c9d3dc', '#9fb0c0', '#e6e9ec', '#7f93a6'][Math.floor(r() * 4)] }); if (night) for (let k = 0; k < 3; k++) lights.push({ x: x + (r() - 0.5) * 0.4, y: 0.12, z: z + (r() - 0.5) * 0.4, s: 0.03, c: '#ffc46b' }); } };
    city(42.357, -71.06, 34, 1.3, 0.55); city(40.75, -73.99, 70, 2.2, 0.8); city(42.1, -72.59, 10, 0.5, 0.35); city(41.82, -71.41, 12, 0.6, 0.35); city(42.65, -73.75, 8, 0.4, 0.3); city(43.07, -70.76, 6, 0.3, 0.25); city(41.31, -72.92, 10, 0.35, 0.3); city(40.79, -77.86, 6, 0.25, 0.25);
    if (night) for (let i = 0; i < 6000; i++) { const x = lerp(-30, 26, r()), z = lerp(-24, 18, r()); if (top(x, z) >= 0.112 && r() < 0.35) lights.push({ x, y: 0.116, z, s: 0.02 + r() * 0.02, c: r() < 0.8 ? '#ffb85c' : '#ffe2a6' }); }
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true, envMapIntensity: envI });
    if (night) for (const t of [...peaks, ...trees]) t.c = new THREE.Color(t.c).multiplyScalar(0.5).getStyle();
    scatter(THREE, root, new THREE.ConeGeometry(0.6, 1, 6), mat, peaks, true);
    scatter(THREE, root, new THREE.ConeGeometry(0.5, 1, 6), mat, trees.filter((t) => t.pine), true);
    scatter(THREE, root, new THREE.IcosahedronGeometry(0.6, 1), mat, trees.filter((t) => !t.pine), true);
    scatter(THREE, root, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.5, emissive: night ? 0x3a3020 : 0 }), towers, true);
    if (lights.length) scatter(THREE, root, new THREE.SphereGeometry(0.5, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), lights, false);
    const clouds = [];
    if (!night) for (let i = 0; i < 10; i++) {
      const c = new THREE.Group(), cm = new THREE.MeshStandardMaterial({ color: 0xfff1e0, roughness: 1, transparent: true, opacity: 0.85 });
      for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.6 + r() * 0.7, 10, 8), cm); b.position.set((r() - 0.5) * 2.4, r() * 0.4, (r() - 0.5) * 1.2); b.scale.y = 0.55; c.add(b); }
      c.position.set(lerp(-26, 24, r()), 12.5 + r() * 2, lerp(-24, 8, r())); root.add(c); clouds.push({ c, x0: c.position.x });
    }
    if (night) {
      const pos = []; for (let i = 0; i < 2000; i++) { const th = r() * Math.PI * 2, ph = r() * 0.45 + 0.08; pos.push(Math.cos(th) * Math.cos(ph) * 150, Math.sin(ph) * 150, Math.sin(th) * Math.cos(ph) * 150); }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.4, fog: false })));
      scene.add(new THREE.HemisphereLight(0x4a62a0, 0x0c0e14, 0.22));
      const moon = new THREE.DirectionalLight(0x9fb8ff, 0.55); moon.position.set(18, 22, -12); moon.castShadow = true; moon.shadow.mapSize.set(4096, 4096); Object.assign(moon.shadow.camera, { left: -32, right: 32, top: 28, bottom: -28, near: 1, far: 90 }); scene.add(moon);
    } else {
      scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x5e5a3a, 0.65));
      const sun = new THREE.DirectionalLight(0xffcf8f, 2.9); sun.position.set(-24, 11, 12); sun.target.position.set(0, 0, 0);
      sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 28, bottom: -28, near: 1, far: 90 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
      scene.add(sun, sun.target);
    }
    const rigs = new Map(), SIZE = 0.44, R = STAD_R;
    for (const p of spotPts) {
      const g = emblems.get(p.id); if (!g) continue;
      const st = stadium(THREE, g.userData.team, R, night); st.g.position.set(p.x, 0.112, p.z); root.add(st.g);
      rigs.set(p.id, { g, st, at: { x: p.x, y: 0.112, z: p.z }, size: SIZE, hover: R * 1.25 });
    }
    const tick = (s) => { waterN.offset.set(s * 0.008, s * 0.005); clouds.forEach((c, i) => { c.c.position.x = c.x0 + s * 0.1 * (1 + (i % 3)); }); for (const [, rg] of rigs) rg.st.wave(s); };
    return { scene, root, map, rigs, tick, P: map.P, size: SIZE, night };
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
    const camera = new THREE.PerspectiveCamera(36, W / H, 0.01, 500);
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
    const shots = [];
    // framing helpers: the height emblems float at, and how far a group of stadiums spreads
    const fy = (S) => { const rg = [...S.rigs.values()][0]; return rg ? rg.at.y + rg.hover + rg.size * 0.5 : 0.3; };
    const spread = (S, ids) => { const c = center(S, ids); return Math.max(0, ...ids.map((id) => { const p = at(S, id); return Math.hypot(p.x - c.x, p.z - c.z); })); };
    // ---- Branford League (about 31 s)
    { const S = BR, Y = fy(S), Ld = BC('leetes'), C = BC('conifer'), Hh = BC('hotchkiss'), M = BC('milo'), NW = BC('northwest'), dock = lp(S, 'stonyCreekDock'), green = lp(S, 'green'), q = lp(S, 'quarry'), pt = lp(S, 'branfordPoint');
      const dist = (ids, k) => 0.55 + spread(S, ids) * k;
      // 1. establishing: high over the Sound, drifting in toward the Thimble Islands
      shots.push({ S, d: 4.2, card: { league: opts.branford.league, at: 1.8 }, cam: (u) => { const e = ease(u); return { pos: V(lerp(dock.x - 3.0, dock.x - 1.1, e), lerp(3.2, 1.7, e), lerp(dock.z + 6.5, dock.z + 3.7, e)), look: V(lerp(dock.x - 1.2, dock.x - 0.25, e), 0, lerp(dock.z + 0.8, dock.z + 0.1, e)) }; } });
      // 2. low over the water, past the islands and ferries, rising into Stony Creek as its three arrive
      { const D = dist(bs('leetes'), 1.9); shots.push({ S, d: 4.8, rise: rise(bs('leetes'), 2.3, 0.55), cam: (u) => { const e = ramp(u); return { pos: V(lerp(dock.x - 0.6, Ld.x - 0.1, e), lerp(0.1, Y + 0.32, easeIn(u)), lerp(dock.z + 1.7, Ld.z + D, e)), look: V(lerp(dock.x + 0.05, Ld.x, e), lerp(0.03, Y, u), lerp(dock.z + 0.2, Ld.z, e)) }; } }); }
      // 3. whip pan west, then a low crane-up as Conifer's slams down
      { const D = 0.75; shots.push({ S, d: 2.8, rise: rise(bs('conifer'), 0.6, 0), shake: [0.62 + 0.45], cam: (u) => { const wp = easeOut(clamp01(u / 0.25)), cu = ease(clamp01((u - 0.2) / 0.8)); return { pos: V(lerp(Ld.x - 0.1, C.x + 0.28, wp), lerp(Y + 0.32, Y - 0.08, wp) + cu * 0.22, lerp(Ld.z + 1.2, C.z + D, wp)), look: V(lerp(Ld.x, C.x, wp), Y + cu * 0.02, lerp(Ld.z, C.z, wp)) }; } }); }
      // 4. over the quarry and down the coast (the town itself)
      shots.push({ S, d: 2.4, cam: (u) => { const e = ease(u); return { pos: V(lerp(q.x + 0.5, Hh.x + 1.0, e), lerp(0.9, 1.0, e), lerp(q.z + 0.9, Hh.z + 1.9, e)), look: V(lerp(q.x, Hh.x, e), 0.06, lerp(q.z, Hh.z, e)) }; } });
      // 5. a slow orbit around Hotchkiss Grove's four
      { const D = dist(bs('hotchkiss'), 2.1); shots.push({ S, d: 5.2, rise: rise(bs('hotchkiss'), 0.3, 0.75), cam: (u) => { const a = lerp(0.6, -0.8, ease(u)), Rr = lerp(D * 1.1, D, u); return { pos: V(Hh.x + Math.sin(a) * Rr, Y + lerp(0.34, 0.22, u), Hh.z + Math.cos(a) * Rr), look: V(Hh.x, Y - 0.02, Hh.z) }; } }); }
      // 6. punch-in on Milo's three
      { const D = dist(bs('milo'), 2.0); shots.push({ S, d: 3.4, rise: rise(bs('milo'), 0.4, 0.6), cam: (u) => { const e = easeOut(u); return { pos: V(M.x + lerp(0.35, 0.05, e), Y + lerp(0.06, 0.12, e), M.z + lerp(D * 1.7, D, e)), look: V(M.x, Y, M.z) }; } }); }
      // 7. up the Branford River past the station and over the green
      shots.push({ S, d: 3.4, cam: (u) => { const e = ease(u); return { pos: V(lerp(pt.x + 0.25, green.x + 0.3, e), lerp(0.32, 0.45, e), lerp(pt.z + 0.8, green.z + 0.45, e)), look: V(lerp(pt.x + 0.05, green.x - 0.2, e), 0.06, lerp(pt.z - 0.1, green.z - 0.45, e)) }; } });
      // 8. northwest: Bababooey lands, then pull up and away over the whole town
      shots.push({ S, d: 2.8, rise: rise(bs('northwest'), 0.5, 0), shake: [0.5 + 0.45], cam: (u) => { const e = ease(u); return { pos: V(lerp(green.x + 0.1, NW.x + 0.25, e), lerp(0.45, Y + 0.08, e), lerp(green.z + 0.1, NW.z + 0.72, e)), look: V(lerp(green.x - 0.2, NW.x, e), Y, lerp(green.z - 0.3, NW.z, e)) }; } });
      shots.push({ S, d: 3.6, cam: (u) => { const e = ease(u); return { pos: V(lerp(NW.x + 0.25, -0.1, e), lerp(Y + 0.08, 4.4, e), lerp(NW.z + 0.72, 5.6, e)), look: V(lerp(NW.x, 0.15, e), lerp(Y, 0, e), lerp(NW.z, -0.6, e)) }; } });
      shots.push({ S, d: 0.9, flashOut: true, cam: (u) => ({ pos: V(-0.1, lerp(4.4, 6.8, u * u), lerp(5.6, 6.2, u)), look: V(0.15, 0, -0.6) }) });
    }
    // ---- Family League (about 31 s)
    { const S = NE, Y = fy(S), Bc = NC('branford'), SM = NC('smithfield'), BO = NC('boston'), DO = NC('dover'), SP = NC('springfield'), SC = NC('statecollege');
      const dist = (ids, k) => 1.6 + spread(S, ids) * k;
      shots.push({ S, d: 3.6, flashIn: true, card: { league: opts.northeast.league, at: 1.7 }, cam: (u) => { const e = ease(u); return { pos: V(lerp(Bc.x + 3, Bc.x + 1.3, e), lerp(9, 4.4, e), lerp(Bc.z + 13, Bc.z + 7.3, e)), look: V(lerp(Bc.x + 1.5, Bc.x, e), 0, Bc.z) }; } });
      { const D = dist(ns('branford'), 2.0); shots.push({ S, d: 4.6, rise: rise(ns('branford'), 0.4, 0.62), cam: (u) => { const a = lerp(-0.6, 0.55, ease(u)); return { pos: V(Bc.x + Math.sin(a) * D, Y + lerp(0.9, 0.6, u), Bc.z + Math.cos(a) * D), look: V(Bc.x, Y - 0.05, Bc.z) }; } }); }
      shots.push({ S, d: 3.8, rise: [...rise(ns('smithfield'), 0.5, 0), ...rise(ns('boston'), 2.3, 0.6)], shake: [0.5 + 0.45], cam: (u) => { const e = ramp(u); return { pos: V(lerp(SM.x - 0.9, BO.x - 0.5, e), Y + lerp(1.0, 1.1, e), lerp(SM.z + 3.2, BO.z + 3.0, e)), look: V(lerp(SM.x, BO.x, e), Y - 0.05, lerp(SM.z, BO.z, e)) }; } });
      { const D = dist(ns('dover'), 2.0); shots.push({ S, d: 3.0, rise: rise(ns('dover'), 0.5, 0.6), cam: (u) => { const e = easeOut(u); return { pos: V(DO.x + lerp(1.8, 0.4, e), Y + lerp(0.15, 0.35, e), DO.z + lerp(D * 1.6, D, e)), look: V(DO.x, Y, DO.z) }; } }); }
      shots.push({ S, d: 2.4, rise: rise(ns('springfield'), 1.2, 0), cam: (u) => { const e = Math.pow(ease(u), 1.3); return { pos: V(lerp(DO.x + 0.5, SP.x + 1.2, e), lerp(2.6, Y + 0.6, e), lerp(DO.z + 4.2, SP.z + 2.2, e)), look: V(lerp(DO.x, SP.x, e), Y, lerp(DO.z, SP.z, e)) }; } });
      shots.push({ S, d: 3.8, rise: rise(ns('statecollege'), 2.7, 0), shake: [2.7 + 0.45], cam: (u) => { const e = ease(u); return { pos: V(lerp(SP.x + 1.2, SC.x + 1.6, e), lerp(Y + 0.6, Y + 0.6, e) + Math.sin(u * Math.PI) * 2.4, lerp(SP.z + 2.2, SC.z + 2.2, e)), look: V(lerp(SP.x, SC.x, e), Y, lerp(SP.z, SC.z, e)) }; } });
      // finale: everyone comes together. Branford League sweeps in over Long Island Sound,
      // Family League lifts off its stadiums, and all of them meet in the sky over New England.
      const FC = formation.center, CAM = V(FC.x + 0.2, FC.y + 0.9, FC.z + formation.dist);
      shots.push({ S, d: 7.2, finale: true, cam: (u) => { const e = ease(u); return { pos: V(lerp(SC.x + 1.6, CAM.x, e), lerp(Y + 0.6, CAM.y, e) + Math.sin(u * Math.PI) * 2.5, lerp(SC.z + 2.2, CAM.z, e)), look: V(lerp(SC.x, FC.x, e), lerp(Y, FC.y - 0.45, e), lerp(SC.z, FC.z, e)) }; } });
      shots.push({ S, d: 4.4, hold: true, cam: (u) => ({ pos: V(CAM.x - u * 0.5, CAM.y - u * 0.1, CAM.z - u * 0.9), look: V(FC.x, FC.y - 0.45, FC.z) }) });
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
    // beam meshes reused per arrival
    const beamMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const S of [BR, NE]) for (const [, rg] of S.rigs) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(rg.size * 0.35, rg.size * 0.5, rg.size * 12, 24, 1, true), beamMat()); b.position.set(rg.at.x, rg.at.y + rg.size * 6, rg.at.z); S.root.add(b); rg.beam = b;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(rg.g.userData.team.color || '#fff'), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(rg.at.x, rg.at.y + 0.004, rg.at.z); S.root.add(ring); rg.ring = ring;
    }
    // ---- frame
    cv.style.opacity = 1; host.appendChild(cv);
    let curScene = null;
    const place = (S, rg, sTime, style, since) => {
      const g = rg.g, base = rg.at.y + rg.hover + rg.size * 0.5, bob = Math.sin(sTime * 1.6 + rg.at.x * 3) * rg.size * 0.03;
      const k = clamp01(since / 0.8), yawTo = Math.atan2(camera.position.x - rg.at.x, camera.position.z - rg.at.z) * 0.85;
      let y = base, sc = 1, spin = 0;
      if (style === 'rise') { y = base + lerp(-rg.size * 2.2, 0, backOut(k)); sc = lerp(0.5, 1, easeOut(k)); spin = (1 - easeOut(k)) * 2.2; }
      else if (style === 'drop') { const kd = clamp01(since / 0.45); y = base + rg.size * 14 * (1 - kd * kd) - (since > 0.45 && since < 0.7 ? Math.sin((since - 0.45) / 0.25 * Math.PI) * rg.size * 0.25 : 0); spin = (1 - kd) * 0.6; }
      else if (style === 'beam') { sc = easeOut(clamp01((since - 0.25) / 0.6)); spin = (1 - sc) * 3; }
      else if (style === 'spin') { y = base + lerp(-rg.size * 1.2, 0, easeOut(k)); spin = (1 - easeOut(clamp01(since / 1.1))) * Math.PI * 6; sc = lerp(0.3, 1, easeOut(k)); }
      g.position.set(rg.at.x, y + bob, rg.at.z); g.scale.setScalar(rg.size * Math.max(0.001, sc)); g.rotation.set(0, yawTo + spin, 0);
      // burst ring on landing, light beam for the beam entrance
      const land = style === 'drop' ? since - 0.45 : since - 0.15, bk = clamp01(land / 1.0);
      rg.ring.material.opacity = land > 0 ? (1 - bk) * 0.8 : 0; rg.ring.scale.setScalar(rg.size * lerp(0.5, 4, easeOut(bk)));
      rg.beam.material.opacity = style === 'beam' ? Math.max(0, Math.sin(clamp01(since / 1.2) * Math.PI)) * 0.5 : 0;
      if (rg.st.light) rg.st.light.intensity = (S.night ? 2.2 : 0) * clamp01(since / 0.6);
      for (const tw of rg.st.towers) tw.material.emissiveIntensity = (S.night ? 4 : 0.3) * clamp01(since / 0.5);
    };
    const step = (el) => {
      const sTime = el / 1000;
      let si = 0; while (si < shots.length - 1 && sTime >= shots[si + 1].t0) si++;
      const sh = shots[si], u = clamp01((sTime - sh.t0) / sh.d), S = sh.S;
      if (curScene !== S) { curScene = S; for (const [, g] of emblems) if (g.parent) g.parent.remove(g); }
      const c = sh.cam(u); camera.position.copy(c.pos); camera.lookAt(c.look);
      // camera shake on hard landings
      for (const k of shakes) { const dt = sTime - k; if (dt > 0 && dt < 0.5) { const a = (1 - dt / 0.5) * 0.012 * (S === NE ? 8 : 1); camera.position.x += Math.sin(dt * 90) * a; camera.position.y += Math.cos(dt * 77) * a; } }
      for (const [id, rg] of S.rigs) {
        const r2 = rises.get(id), since = r2 ? sTime - r2.t : -1;
        rg.st.g.visible = true;
        if (since < 0) { if (rg.g.parent) rg.g.parent.remove(rg.g); rg.beam.material.opacity = 0; rg.ring.material.opacity = 0; if (rg.st.light) rg.st.light.intensity = 0; for (const tw of rg.st.towers) tw.material.emissiveIntensity = 0.05; continue; }
        if (rg.g.parent !== S.scene) S.scene.add(rg.g);
        place(S, rg, sTime, r2.style, since);
      }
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
      BR.tick(sTime); NE.tick(sTime);
      let ex = night ? 1.15 : 1;
      if (sh.flashOut) ex *= 1 + 5 * Math.pow(u, 3);
      if (sh.flashIn) ex *= 1 + 5 * Math.pow(clamp01(1 - u / 0.18), 2);
      renderer.toneMappingExposure = ex;
      renderer.render(S.scene, camera);
    };
    if (opts.keyframes) { for (let i = 0; i < opts.keyframes.times.length; i++) { curScene = null; step(opts.keyframes.times[i] * 1000); await opts.keyframes.onFrame(cv, i); } }
    else if (opts.record) { const n = Math.round(total * opts.record.fps); for (let i = 0; i < n; i++) { step((i * 1000) / opts.record.fps); await opts.record.onFrame(cv, i); } }
    else await new Promise((res) => { const t0 = performance.now(); const f = (now) => { const el = now - t0; step(el); if (el < total * 1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    cv.remove();
    for (const [, g] of emblems) { if (g.parent) g.parent.remove(g); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1); }
    renderer.shadowMap.enabled = prevShadow; renderer.toneMappingExposure = prevExp;
    return { slots, trackEnd, total, shots: shots.map((s) => ({ t0: s.t0, d: s.d })) };
  }

  window.DeskWorld = { render };
})();
