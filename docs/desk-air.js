// The air at the News Desk's stadiums (desk-set.js): what hangs in it, what the wind does with it, and how light travels
// through it. Mist that thickens and thins as it drifts, floodlights that glow wider the damper it is, low sun coming
// through in shafts, snow skimming off the ground, breath on a cold day, rain hitting the turf, ribbons on the uprights,
// and birds. All of it follows the real weather where the stadium stands. Nothing here flashes.
//
//   const A = DeskAir.build(THREE, { R, OV, FY, U, lamps, heads })   A.g goes in the scene
//      lamps: [{ at, n }] the light banks; heads: where people's heads are (a position attribute)
//   A.set(w, { night, half, sky, grey, sun, sunC, snow, over })   the weather, and the light it's seen by
//   A.tick(d, now, cam, quiet, wind)      wind: [x, z] mph
//   A.pass    the shader the picture goes through (null when the air is clear); reads depth, gives light added and light let through
//   DeskAir.moon(date)   0 new .. 0.5 full .. 1 new again
//   DeskAir.sun(date)    where the sun is over the stadium by day: { x, y, z }, or null
(() => {
  const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  // the moon's age, from a new moon in January 2000 and the length of its month
  const moon = (d = Date.now()) => { const k = ((+d - Date.UTC(2000, 0, 6, 18, 14)) / 86400000 / 29.530588853) % 1; return k < 0 ? k + 1 : k; };
  // where the sun has got to: southeast in the morning, south at midday, southwest after. Kept up high enough to light the field.
  const sun = (d = new Date()) => { const day = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000), b = TAU * (day - 81) / 364, eq = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b); const h = ((d.getUTCHours() + d.getUTCMinutes() / 60 + eq / 60 - 72 / 15) - 12) * 15 * Math.PI / 180, dc = 0.4093 * Math.sin(b), la = 0.7214, el = Math.asin(Math.sin(la) * Math.sin(dc) + Math.cos(la) * Math.cos(dc) * Math.cos(h)); if (!(el > 0)) return null; const e = clamp(el, 0.72, 1.05), q = 300 * Math.cos(e), a = clamp(h * 1.15, -1.25, 1.25); return { x: Math.sin(a) * q, y: 300 * Math.sin(e), z: Math.cos(a) * q }; };

  function build(THREE, o) {
    const { R, OV, FY, U, lamps, heads } = o, g = new THREE.Group(), v3 = (x, y, z) => new THREE.Vector3(x, y, z), seed = (n, k) => Float32Array.from({ length: n }, (_, i) => { const s = Math.sin((i + 1) * k) * 43758.5453; return s - Math.floor(s); });
    let w = null, L = { night: false }, on = false, birds = 0;
    const wd = { value: new THREE.Vector2() }, fogC = { value: new THREE.Color() };

    // ---- the pass: for every point in the picture, what the light met on its way to the camera
    const P = { dz: { value: null }, cp: { value: v3() }, fx: { value: v3() }, fy: { value: v3() }, fz: { value: v3() }, nf: { value: new THREE.Vector2(1, 4200) }, uT: { value: 0 }, dr: { value: new THREE.Vector2() }, ms: { value: new THREE.Vector4() }, mc: { value: new THREE.Color() }, sp: { value: new THREE.Vector4() }, sc: { value: new THREE.Color() }, lp: { value: lamps.map((l) => l.at.clone()) }, ln: { value: lamps.map((l) => l.n.clone()) }, lc: { value: new THREE.Color(1, 0.94, 0.84) }, lk: { value: 0 }, sn: { value: new THREE.Vector4() }, sv: { value: new THREE.Color() } };
    const pass = new THREE.ShaderMaterial({ uniforms: P, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 v; void main() { v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 v; uniform highp sampler2D dz; uniform vec3 cp, fx, fy, fz, mc, sc, lc, sv; uniform vec2 nf, dr; uniform vec4 ms, sp, sn; uniform float uT, lk; uniform vec3 lp[${lamps.length}], ln[${lamps.length}];
      float h(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float ns(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(1., 0.); return mix(mix(mix(h(i), h(i + e.xyy), f.x), mix(h(i + e.yxy), h(i + e.xxy), f.x), f.y), mix(mix(h(i + e.yyx), h(i + e.xyx), f.x), mix(h(i + e.yxx), h(i + e.xxx), f.x), f.y), f.z); }
      float far(vec2 u) { float z = texture2D(dz, u).r * 2. - 1.; return 2. * nf.x * nf.y / (nf.y + nf.x - z * (nf.y - nf.x)); }
      void main() { vec2 q = v * 2. - 1.; vec3 r = fz + fx * q.x + fy * q.y; float z = far(v), rl = length(r), D = min(z * rl, 1400.); r /= rl; vec3 add = vec3(0.); float T = 1.;
        // mist lies low: only the stretch of the way that runs through it is looked at, a few steps with the start shuffled
        float top = ms.x > .001 ? ms.y * 4. : 6.; if (ms.x + sn.x > .001) { float a = 0., b = D; if (abs(r.y) > 1e-4) { float t0 = (top - cp.y) / r.y, t1 = (-2. - cp.y) / r.y; a = max(a, min(t0, t1)); b = min(b, max(t0, t1)); } else if (cp.y > top) b = -1.;
          if (b > a) { b = min(b, a + 620.); float st = (b - a) / 7., j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); for (int i = 0; i < 7; i++) { vec3 p = cp + r * (a + (float(i) + j) * st); float y = max(p.y, 0.), n = mix(ns(vec3((p.xz - dr) * .021, uT * .035 + y * .03)) * .65 + ns(vec3((p.xz - dr * 1.4) * .062, uT * .06 + y * .08)) * .35, .54, smoothstep(110., 380., length(p - cp))), ph = exp(-y / ms.y);
            float m = ms.x * ph * smoothstep(.3, .72, n) * 1.7; float s = 0.;
            if (sn.x > .001) { vec2 u = vec2(dot(p.xz, sn.yz), dot(p.xz, vec2(-sn.z, sn.y))); s = sn.x * exp(-y / 1.7) * smoothstep(.5, .8, ns(vec3(u.x * .035 - uT * sn.w, u.y * .16, 3.)) * .6 + ns(vec3(u.x * .1 - uT * sn.w * 2.2, u.y * .5, 9.)) * .4) * smoothstep(300., 90., length(p - cp)); }
            if (cp.y > top) m *= smoothstep(.0, -.13, r.y); float k = 1. - exp(-(m + s) * st); vec3 c = mix(mc, sv, s / (m + s + .0001)); add += c * k * T; T *= 1. - k; } } }
        // the light banks: how brightly the air between here and there is lit up by each, worked out exactly
        if (lk > .001) for (int i = 0; i < ${lamps.length}; i++) { vec3 l = lp[i] - cp; float b = dot(r, l), e = sqrt(max(dot(l, l) - b * b, 16.)), k = (atan((D - b) / e) + atan(b / e)) / e * exp(-e / 34.); vec3 c = normalize(cp + r * clamp(b, 0., D) - lp[i] + 1e-3); add += lc * k * lk * mix(.03, 1., smoothstep(-.12, .7, dot(c, ln[i]))); }
        // and a low sun: brighter along the lines that lead back to it, where nothing's in the way
        if (sp.w > .001) { vec2 d = (sp.xy - v) / 16.; float a = 0., k = 1., t = 0., j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); for (int i = 0; i < 16; i++) { vec2 u = v + d * (float(i) + j); float s = step(0., u.x) * step(u.x, 1.) * step(0., u.y) * step(u.y, 1.); a += k * mix(.6, step(1750., far(clamp(u, 0., 1.))), s); t += k; k *= .94; } vec2 f = (sp.xy - v) * vec2(sp.z, 1.); add += sc * a / t * sp.w * (exp(-dot(f, f) * 2.6) + .22 * exp(-dot(f, f) * .5)); }
        gl_FragColor = vec4(add, T); }` });

    // ---- breath, on a cold day: a small cloud at a time from people near the camera, drifting off downwind
    const puffs = (() => { const n = Math.min(5200, heads.count), b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(heads.array.slice(0, n * 3), 3)); b.setAttribute('s', new THREE.BufferAttribute(seed(n, 12.9898), 1)); const u = { uT: U.uT, uPx: U.uPx, wd, k: { value: 0 }, c: { value: new THREE.Color() }, uGone: U.uGone };
      const m = new THREE.Points(b, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, vertexShader: 'attribute float s; uniform float uT, uPx, k; uniform vec2 wd, uGone; varying float o; varying float q; void main() { float t = fract(uT * (.2 + s * .07) + s * 31.7), a = min(1., t / .55); vec2 f = normalize(-position.xz); vec3 p = position + vec3(0., -.32, 0.); p.xz += f * (.2 + .55 * a) + wd * a * .035; p.y += a * .32; vec4 mv = viewMatrix * vec4(p, 1.); float z = -mv.z; o = k * smoothstep(0., .12, t) * smoothstep(.55, .22, t) * smoothstep(100., 40., z) * smoothstep(3., 7., z) * step(max(uGone.x, uGone.y), s + .1); q = s; gl_PointSize = o > .003 ? clamp(uPx * (.32 + .75 * a) / z, 1., 46.) : 0.; gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 c; varying float o, q; void main() { vec2 d = gl_PointCoord - .5; float a = smoothstep(.5, .05, length(d * vec2(1., 1.15 + .3 * sin(q * 40.)))); gl_FragColor = vec4(c, a * a * o); }' })); m.frustumCulled = false; g.add(m); return m; })();

    // ---- where the rain lands: little crowns on the turf and the paving
    const drops = (() => { const n = 3000, b = new THREE.BufferGeometry(), a = seed(n, 78.233), c = seed(n, 39.425), p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = a[i]; p[i * 3 + 2] = c[i]; } b.setAttribute('position', new THREE.BufferAttribute(p, 3)); b.setAttribute('s', new THREE.BufferAttribute(seed(n, 91.17), 1)); const u = { uT: U.uT, uPx: U.uPx, k: { value: 0 }, at: { value: new THREE.Vector2() }, c: { value: new THREE.Color() } };
      const m = new THREE.Points(b, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, vertexShader: `attribute float s; uniform float uT, uPx, k; uniform vec2 at; varying float o, q; void main() { float t0 = uT * 2.1 + s * 17., t = fract(t0), e = floor(t0); vec2 h = fract(position.xz + vec2(e * .6180, e * .7548)) - .5; vec2 p = at + h * 84.; float rr = length(vec2(p.x, p.y / ${OV.toFixed(3)})) / ${R.toFixed(1)}, y = abs(p.x) < 62. && abs(p.y) < 29. ? ${FY.toFixed(3)} : rr > 1.17 && rr < 1.6 ? .02 : -99.; vec4 mv = viewMatrix * vec4(p.x, y + .16, p.y, 1.); float z = -mv.z; q = t; o = k * smoothstep(80., 30., z) * smoothstep(2., 6., z) * (1. - t) * step(-50., y); gl_PointSize = o > .003 ? clamp(uPx * .42 / z, 1.5, 30.) : 0.; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: 'uniform vec3 c; varying float o, q; void main() { vec2 d = vec2(gl_PointCoord.x - .5, .82 - gl_PointCoord.y); float w = .1 + .3 * q, ring = smoothstep(.09, 0., abs(length(d * vec2(1., 3.2)) - w)) * .5, jet = smoothstep(.07, 0., abs(d.x)) * step(0., d.y) * smoothstep(.5 * (1. - q), .0, d.y); gl_FragColor = vec4(c, max(ring, jet * .8) * o * .55); }' })); m.frustumCulled = false; g.add(m); return m; })();

    // ---- ribbons on the uprights: limp in still air, straight out in a wind
    const rib = (() => { const b = new THREE.PlaneGeometry(1, 1, 14, 1); b.translate(0.5, 0, 0); const u = { uT: U.uT, wd, c: { value: new THREE.Color() } }, m = new THREE.InstancedMesh(b, new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: 'uniform float uT; uniform vec2 wd; varying float l; void main() { vec4 o = instanceMatrix * vec4(0., 0., 0., 1.); float s = length(wd), k = smoothstep(1., 18., s), x = position.x * 1.9, f = uT * (2.2 + s * .22) + o.x * .7 + o.z; vec2 d = s > .2 ? wd / s : vec2(1., 0.), n = vec2(-d.y, d.x); float th = mix(1.42, .08, k), a = th + sin(f - x * 3.4) * (.1 + .12 * k) * position.x; vec3 p = o.xyz + vec3(d.x, 0., d.y) * cos(a) * x + vec3(0., -sin(a) * x + position.y * .2 * cos(a), 0.) + vec3(n.x, 0., n.y) * (sin(f * 1.3 - x * 4.2) * .16 * x * (.4 + k) + position.y * .2 * sin(a)); l = .82 + .18 * sin(f * 1.3 - x * 4.2); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
        fragmentShader: 'uniform vec3 c; varying float l; void main() { gl_FragColor = vec4(c * l, 1.); }' }), 4); const q = new THREE.Matrix4(); let i = 0; for (const s of [-1, 1]) for (const z of [-3.05, 3.05]) m.setMatrixAt(i++, q.makeTranslation(s * 60, FY + 13.35, z)); m.frustumCulled = false; g.add(m); return m; })();

    // ---- birds: two loose flocks going round in their own time
    const flock = (() => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.32, 0, 0, -0.34, 0.62, 0, -0.02, 0.62, 0, 0.2, 0, 0, 0.2, 1.3, 0, -0.22, 0, 0, 0.32, -0.62, 0, -0.02, 0, 0, -0.34, -0.62, 0, 0.2, -1.3, 0, -0.22, 0, 0, 0.2, 0.62, 0, 0.2, 1.3, 0, -0.22, 0.62, 0, -0.02, -0.62, 0, 0.2, -0.62, 0, -0.02, -1.3, 0, -0.22], 3)); const n = 22, u = { uT: U.uT, c: { value: new THREE.Color() } }, m = new THREE.InstancedMesh(b, new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, transparent: true, vertexShader: `uniform float uT; varying float o; float r(float n) { return fract(sin(n * 91.7) * 43758.5); } void main() { float i = float(gl_InstanceID), f = step(11., i), a = uT * .055 * (f > .5 ? -1. : 1.) + f * 2.4 + (r(i) - .5) * .32, q = ${R.toFixed(1)} * (1.45 + f * .5 + (r(i + 40.) - .5) * .24 + .12 * sin(uT * .09 + f * 3.)); vec3 c = vec3(cos(a) * q, ${R.toFixed(1)} * (.98 + f * .2) + (r(i + 80.) - .5) * 14. + sin(uT * .4 + i) * 1.6, sin(a) * q); vec2 d = vec2(-sin(a), cos(a)) * (f > .5 ? -1. : 1.); float gd = smoothstep(-.2, .5, sin(uT * .5 + r(i) * 6.)), w = sin(uT * 8. + r(i) * 6.) * .5 * gd + .16; vec3 p = position * 1.5; float x = abs(p.x); p.y = x * w - max(0., x - .93) * w * .9; vec3 z = vec3(d.x, 0., d.y), s = vec3(d.y, 0., -d.x); vec4 mv = viewMatrix * vec4(c + s * p.x + vec3(0., p.y, 0.) + z * p.z, 1.); o = smoothstep(420., 260., -mv.z) * smoothstep(18., 36., -mv.z); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: 'uniform vec3 c; varying float o; void main() { gl_FragColor = vec4(c, o); }' }), n); m.frustumCulled = false; g.add(m); return m; })();

    const S = { shaft: 0, sun: v3(0, 1, 0) }, r = v3(), up = v3(), f = v3();
    return { g, wd, fogC, get pass() { return on ? pass : null; },
      set(q, l) {
        w = q || { kind: null, hard: 0, cloud: 0.36, fog: 0, ground: 0, wind: 3, temp: null }; L = l; const nt = l.night && !l.half, wet = w.kind === 'rain' ? 0.35 + w.hard * 0.65 : 0, sn = w.kind === 'snow' ? 0.3 + w.hard * 0.7 : 0, fog = w.fog || 0, wind = w.wind || 0, calm = clamp(1 - wind / 16), damp = w.temp != null ? 1 : 0.5;
        // mist: real fog, the damp that rain kicks up, and a little lying on the grass on a still, clear morning
        const dew = (l.sky === 'dawn' ? 1 : l.sky === 'dusk' ? 0.35 : 0) * calm * damp * (w.cloud < 0.6 && !w.kind ? 1 : 0.3); P.ms.value.set(fog * 0.017 + wet * 0.0022 + dew * 0.011, fog > 0.3 ? 15 : wet ? 9 : 5.5, 0, 0);
        P.mc.value.copy(l.grey).lerp(new THREE.Color(1, 1, 1), nt ? 0.05 : 0.18).multiplyScalar(nt ? 1.3 : l.half ? 1.15 : 1.02); if (l.sky === 'dawn' || l.sky === 'gold') P.mc.value.lerp(l.sunC, 0.22 * (1 - fog));
        P.lk.value = (nt ? 1 : l.half ? 0.62 : 0.14) * (0.085 + fog * 0.75 + wet * 0.34 + sn * 0.3); P.sc.value.copy(l.sunC); S.sun.copy(l.sun).normalize(); S.shaft = nt || l.sky === 'dusk' ? 0 : (l.sky === 'day' ? 0.14 : 0.5) * (1 - l.over) * (w.kind ? 0 : 1) * (1 + 0.5 * Math.min(fog, 0.4));
        P.sn.value.x = clamp((wind - 9) / 16) * clamp((w.ground || 0) * 1.6) * 0.3; P.sn.value.w = 0.35 + wind * 0.035; P.sv.value.copy(l.snow).multiplyScalar(nt ? 0.75 : 1.02);
        const cold = w.temp == null ? 0 : clamp((46 - w.temp) / 14); puffs.material.uniforms.k.value = cold * (nt ? 0.5 : 0.62); puffs.visible = cold > 0.02; puffs.material.uniforms.c.value.copy(l.grey).lerp(new THREE.Color(1, 1, 1), nt ? 0.45 : 0.7);
        drops.visible = wet > 0; drops.material.uniforms.k.value = wet * (nt ? 0.75 : 0.9); drops.geometry.setDrawRange(0, Math.round(3000 * wet)); drops.material.uniforms.c.value.setScalar(nt ? 0.62 : 0.95);
        rib.material.uniforms.c.value.set(0xff5a10).multiplyScalar(nt ? 0.8 : 1); birds = nt || l.sky === 'dusk' || w.kind || fog > 0.4 || wind > 24 ? 0 : 1; flock.visible = !!birds; flock.material.uniforms.c.value.set(0x23262c).lerp(l.grey, 0.15);
      },
      tick(d, now, cam, quiet, wind) {
        // (the wind breathes: never quite steady)
        const gust = 1 + 0.22 * Math.sin(now * 0.31) + 0.14 * Math.sin(now * 0.83 + 1.7); wd.value.set(wind[0] * gust, wind[1] * gust); P.uT.value = now; P.dr.value.x += wind[0] * d * 0.16 + d * 0.12; P.dr.value.y += wind[1] * d * 0.16;
        const s = Math.hypot(...wind); if (s > 0.1) { P.sn.value.y = wind[0] / s; P.sn.value.z = wind[1] / s; } else P.sn.value.y = 1;
        cam.updateMatrixWorld(); cam.matrixWorld.extractBasis(r, up, f); const t = Math.tan(cam.fov * Math.PI / 360) / (cam.zoom || 1); P.cp.value.copy(cam.position); P.fz.value.copy(f).negate(); P.fx.value.copy(r).multiplyScalar(t * cam.aspect); P.fy.value.copy(up).multiplyScalar(t); P.nf.value.set(cam.near, cam.far);
        { const z = -S.sun.dot(f), x = S.sun.dot(r) / (Math.max(z, 0.001) * t * cam.aspect) * 0.5 + 0.5, y = S.sun.dot(up) / (Math.max(z, 0.001) * t) * 0.5 + 0.5; P.sp.value.set(clamp(x, -3, 4), clamp(y, -3, 4), cam.aspect, S.shaft * clamp(z * 4 - 0.2) * clamp(1.9 - Math.hypot(x - 0.5, y - 0.5))); }
        const k = f.y > 0.02 ? Math.min(48, cam.position.y / f.y) : 40; drops.material.uniforms.at.value.set(cam.position.x - f.x * k, cam.position.z - f.z * k);
        on = quiet < 0.985 && P.ms.value.x + P.sn.value.x + P.lk.value + P.sp.value.w > 0.012; },
      // (for the ears: how much rain and wind there is to hear)
      sound: () => (w ? { rain: w.kind === 'rain' ? 0.3 + w.hard * 0.7 : 0, wind: clamp(((w.wind || 0) - 7) / 24) } : { rain: 0, wind: 0 }),
      free() { pass.dispose(); g.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); } };
  }
  window.DeskAir = { build, moon, sun };
})();
