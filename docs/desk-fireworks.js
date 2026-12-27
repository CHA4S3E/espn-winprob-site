// desk-fireworks.js -- the fireworks over the stadium. Every spark is worked out on the graphics card from where it burst,
// so a whole show is two draws: the sparks (a glowing streak each, not dots) and the soft light and smoke round each burst.
// Shells go up into the piece of sky the camera's looking at, so they're in the picture from inside the bowl too.
//
//   DeskFireworks.make(THREE, { slots, sparks })  -> { g, shell(o), show(o), tick(now, cam, px, wind), glow, free() }
//     shell({ t, kind, at: Vector3, from: Vector3, rad, a, b, face })   one shell, bursting at t
//     show({ now, big, colors: [Color], cam, floor })                   a whole show, aimed as it goes
(function () {
  'use strict';
  const TAU = Math.PI * 2, GOLDEN = Math.PI * (3 - Math.sqrt(5));
  // k: how fast the air stops a spark; g: how much it falls; life, trail: seconds; w: width; gl: glitter; two: changes colour
  const KINDS = {
    peony: { n: 120, k: 2.5, g: 7, life: 2.1, trail: 0.26, w: 0.62, two: 1 },
    chrys: { n: 126, k: 2.0, g: 7, life: 2.7, trail: 0.62, w: 0.5, two: 1 },
    pistil: { n: 126, k: 2.3, g: 7, life: 2.3, trail: 0.3, w: 0.6, core: 0.3 },
    willow: { n: 96, k: 1.45, g: 15, life: 4.1, trail: 1.25, w: 0.5, gl: 1, gold: 1 },
    palm: { n: 16, k: 1.3, g: 15, life: 2.9, trail: 0.95, w: 1.7, gl: 0.6, gold: 1 },
    ring: { n: 110, k: 2.2, g: 6, life: 2.3, trail: 0.3, w: 0.62, core: 0.42 },
    star: { n: 110, k: 2.3, g: 4, life: 2.6, trail: 0.2, w: 0.72 },
    crackle: { n: 120, k: 2.4, g: 9, life: 2.8, trail: 0.34, w: 0.5, gl: 1.6, two: 1 },
    mine: { n: 13, k: 0.95, g: 20, life: 2.1, trail: 0.5, w: 0.95, gl: 0.5 },
  };

  function make(THREE, o = {}) {
    const SL = o.slots || 26, PER = o.sparks || 128, N = SL * PER, SEG = 9; let seed = o.seed || 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, g = new THREE.Group(), GOLD = new THREE.Color(1, 0.52, 0.13), WHITE = new THREE.Color(1, 0.96, 0.88);
    // ---- the sparks: a strip each, laid along where the spark has just been and turned to face the camera
    const geo = new THREE.InstancedBufferGeometry(), v = [], ix = []; for (let j = 0; j <= SEG; j++) { v.push(j / SEG, -1, 0, j / SEG, 1, 0); if (j < SEG) { const q = j * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setIndex(ix); geo.instanceCount = N;
    const A = {}; for (const k of ['O', 'V', 'P', 'A', 'B']) { A[k] = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); A[k].setUsage(THREE.DynamicDrawUsage); geo.setAttribute('i' + k, A[k]); }
    const U = { uT: { value: 0 }, uPx: { value: 500 }, uW: { value: new THREE.Vector2() }, uDay: { value: o.day ? 1 : 0 } };
    const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: `
      attribute vec4 iO, iV, iP, iA, iB; uniform float uT, uPx, uDay; uniform vec2 uW; varying vec3 vC; varying float vS, vL, vD;
      vec3 at(float a) { float k = iP.x, e = (1. - exp(-k * a)) / k; vec3 p = iO.xyz + iV.xyz * e; p.y -= iP.y * (a - e) / k; p.xz += uW * a * a * .35; return p; }
      float hs(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      void main() { float age = uT - iO.w, life = iV.w; vC = vec3(0.); vS = position.y; vL = position.x; vD = 0.;
        if (life <= 0. || age <= 0. || age > life + iP.z) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float back = position.x * min(iP.z, age), a = max(0., age - back), u = min(1., age / life), own = a / life; // (own: how old the streak is just here)
        vec4 p = modelViewMatrix * vec4(at(a), 1.), q = modelViewMatrix * vec4(at(a + .03), 1.); vec2 d = q.xy / -q.z - p.xy / -p.z; float dl = length(d); d = dl > 1e-6 ? d / dl : vec2(0., 1.);
        float w = iP.w * (1.25 + .6 * uDay) * mix(1., .28, position.x) * (1. - .45 * u), px = w * uPx / max(1., -p.z), k = min(1., px / 1.15); w *= max(1., 1.15 / max(px, .001));
        p.xy += vec2(-d.y, d.x) * position.y * w * .5; if (position.x < .001) p.xy += d * w * .5; gl_Position = projectionMatrix * p;
        float fade = (1. - smoothstep(.58, 1., own + iB.w * .22 * (1. - own))) * smoothstep(0., .07, own + .012), tail = pow(1. - position.x, 1.5); if (age > life) fade *= 1. - (age - life) / iP.z;
        // (glitter: every little stretch of the streak twinkles on its own slow count, so the shell shimmers and nothing flashes)
        float gl = iA.w, s = hs(floor(a * 26.) + iB.w * 91.), tw = .5 + .5 * sin(uT * (7. + 5. * s) + s * 40.); float sp = mix(1., .22 + 1.9 * tw * tw, clamp(gl * smoothstep(.22, .5, own), 0., 1.));
        vec3 c = mix(iA.rgb, iB.rgb, smoothstep(.3, .52, own)); float hot = (1. - smoothstep(0., .3, own)) * tail; c = mix(c, vec3(1., .93, .8), hot * .55 * (1. - uDay * .7));
        vC = c * fade * sp * k * mix(.6 + 3.6 * tail, .5 + .75 * tail, uDay) * (iP.z > .9 ? .62 : 1.); vD = fade * k * tail; }`,
      fragmentShader: 'uniform float uDay; varying vec3 vC; varying float vS, vL, vD; void main() { float s = 1. - vS * vS; s *= s; gl_FragColor = vec4(vC * s, clamp(vD * s * mix(.12, .95, uDay), 0., 1.)); }' });
    const sparks = new THREE.Mesh(geo, mat); sparks.frustumCulled = false; sparks.renderOrder = 6;
    // ---- the light in the air round a burst, and the smoke it leaves hanging
    const pg = new THREE.InstancedBufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); pg.setIndex([0, 1, 2, 0, 2, 3]); pg.instanceCount = SL;
    const pO = new THREE.InstancedBufferAttribute(new Float32Array(SL * 4).fill(-99), 4), pC = new THREE.InstancedBufferAttribute(new Float32Array(SL * 4), 4); pg.setAttribute('iO', pO); pg.setAttribute('iC', pC);
    const pm = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'attribute vec4 iO, iC; uniform float uT; uniform vec2 uW; varying vec2 v; varying vec3 c; varying float t, sd; void main() { v = position.xy; t = uT - iO.w; c = iC.rgb; sd = fract(iO.x * .37 + iO.w); if (iC.w <= 0. || t < 0. || t > 6.5) { gl_Position = vec4(2., 2., 2., 1.); return; } vec3 o = iO.xyz; o.xz += uW * t * 1.6; o.y -= t * 1.2; vec4 p = modelViewMatrix * vec4(o, 1.); p.xy += v * iC.w * (1.05 + .5 * (1. - exp(-t * 1.2))); gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float uDay; varying vec2 v; varying vec3 c; varying float t, sd; float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
        void main() { float r = length(v); if (r > 1.) discard; float e = 1. - r * r; vec2 q = v * 2.1 + sd * 30. + vec2(t * .06, -t * .04); float m = n(q) * .6 + n(q * 2.3) * .3 + n(q * 4.9) * .1; m = smoothstep(.34, .85, m) * e * e;
          float gl = smoothstep(0., .16, t) * exp(-t * 1.5), sm = smoothstep(.15, 1.3, t) * (1. - smoothstep(3., 6.5, t)) * m * mix(.2, .3, uDay); vec3 lit = mix(vec3(.05, .055, .075) + c * .55 * exp(-t * .8), vec3(.72, .74, .78) * .9 + c * .14, uDay);
          gl_FragColor = vec4(c * pow(e, 3.) * gl * mix(.2, .05, uDay) + lit * sm, sm); }` });
    const air = new THREE.Mesh(pg, pm); air.frustumCulled = false; air.renderOrder = 5; g.add(air, sparks); g.visible = false;

    let next = 0, list = [], until = -1; const glow = { k: 0, c: new THREE.Color() }, bursts = [], d = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), F = new THREE.Vector3();
    // one shell. t: when it bursts; its comet climbs for the second before that
    function shell(s) {
      const K = KINDS[s.kind] || KINDS.peony, S = next; next = (next + 1) % SL; const b0 = S * PER, rad = s.rad || 34, n = Math.min(PER - 1, K.n), a = s.a, b = s.b || a, P = s.at, sz = rad / 34; let i = b0;
      const put = (o3, t, vx, vy, vz, life, k, gr, tr, w, ca, cb, gl) => { const q = i++ * 4, L = Math.max(...ca.toArray()) || 1; A.O.array.set([o3.x, o3.y, o3.z, t], q); A.V.array.set([vx, vy, vz, life], q); A.P.array.set([k, gr, tr, w], q); A.A.array.set([ca.r / L, ca.g / L, ca.b / L, gl], q); A.B.array.set([cb.r, cb.g, cb.b, rnd()], q); };
      if (s.from) { const T = s.rise || 1.15, k = 1.5, f = k / (1 - Math.exp(-k * T)); put(s.from, s.t - T, (P.x - s.from.x) * f, (P.y - s.from.y) * f, (P.z - s.from.z) * f, T, k, 0, 0.42, 0.85 * sz, GOLD, WHITE, 0.4); }
      F.copy(s.face || d.set(0, 0, 1)).normalize(); e1.set(0, 1, 0).cross(F).normalize(); e2.copy(F).cross(e1).normalize();
      if (s.kind === 'ring') { const t = (rnd() - 0.5) * 1.6, u = 0.5 + rnd() * 0.5; e2.multiplyScalar(Math.cos(u)).addScaledVector(F, Math.sin(u)).normalize(); d.copy(e1); e1.multiplyScalar(Math.cos(t)).addScaledVector(e2, Math.sin(t)); e2.multiplyScalar(Math.cos(t)).addScaledVector(d, -Math.sin(t)); }
      const core = K.core ? Math.round(n * K.core) : 0, out = n - core, gold = K.gold ? GOLD : null, turn = rnd() * TAU;
      for (let j = 0; j < n; j++) { const inn = j >= out, m = inn ? core : out, q = inn ? j - out : j; let sp = rad * K.k * (inn ? 0.46 : 1);
        if (s.kind === 'mine') { const u = (q / (m - 1) - 0.5) * 2; d.copy(e1).multiplyScalar(Math.sin(u * 0.62)).addScaledVector(F, (rnd() - 0.5) * 0.12); d.y += Math.cos(u * 0.62); sp = rad * 1.75 * (0.9 + 0.16 * rnd() - 0.12 * Math.abs(u)); }
        else if (s.kind === 'ring' && !inn) { const an = q / m * TAU; d.copy(e1).multiplyScalar(Math.cos(an)).addScaledVector(e2, Math.sin(an)); }
        else if (s.kind === 'star') { const f = q / m * 10, c0 = Math.floor(f), fr = f - c0, pt = (c) => { const an = Math.PI / 2 + c * Math.PI / 5, r = c % 2 ? 0.42 : 1; return [Math.cos(an) * r, Math.sin(an) * r]; }, [x0, y0] = pt(c0), [x1, y1] = pt(c0 + 1); d.copy(e1).multiplyScalar(x0 + (x1 - x0) * fr).addScaledVector(e2, y0 + (y1 - y0) * fr); }
        else { const y = 1 - 2 * (q + 0.5) / m, r = Math.sqrt(1 - y * y), an = q * GOLDEN + turn; d.set(Math.cos(an) * r, y, Math.sin(an) * r); if (s.kind === 'palm') { d.y = Math.abs(d.y) * 0.8 + 0.12; d.normalize(); } sp *= 0.93 + rnd() * 0.12; }
        const life = K.life * (0.86 + rnd() * 0.2) * (inn ? 0.85 : 1), ca = inn ? (s.c || WHITE) : gold || a, cb = inn ? ca : gold && !s.tip ? GOLD : b; put(P, s.t, d.x * sp, d.y * sp, d.z * sp, life, K.k, K.g * sz, K.trail, K.w * sz, ca, K.two ? cb : inn ? ca : gold ? cb : a, K.gl || 0); }
      for (; i < b0 + PER; i++) A.V.array[i * 4 + 3] = 0;
      for (const k of Object.keys(A)) { const at = A[k]; if (at.addUpdateRange) at.addUpdateRange(b0 * 4, PER * 4); at.needsUpdate = true; }
      const ac = gold || a, mine = s.kind === 'mine'; pO.array.set([P.x, P.y, P.z, s.t], S * 4); pC.array.set([ac.r, ac.g, ac.b, mine ? 0 : rad * 1.25], S * 4); pO.needsUpdate = pC.needsUpdate = true;
      if (!mine) { bursts.push({ t: s.t, c: ac.clone(), k: rad / 46 }); if (bursts.length > 40) bursts.shift(); } until = Math.max(until, s.t + 6.6); g.visible = true;
    }

    // a show: when each shell bursts, where in the picture (x: -1..1, h: 0 low..1 high), which kind and how big
    function show(s) {
      const [A1, B1] = [s.colors[0], s.colors[1] || WHITE], G = GOLD, w = WHITE, q = [], add = (t, kind, x, h, k, a, b, c) => q.push({ t, kind, x, h, k, a, b, c }), mines = (t, dir) => { for (let i = 0; i < 7; i++) add(t + (dir ? Math.abs(i - 3) : i) * 0.13, 'mine', -0.9 + i * 0.3, 0, 1, i % 2 ? G : A1); };
      mines(0, 1);
      if (!s.big) { [['peony', -0.42, 0.55, 1, A1, w], ['pistil', 0.45, 0.75, 1.05, A1, null, B1], ['ring', 0.02, 0.6, 0.95, B1, null, A1], ['chrys', -0.68, 0.8, 1, G, A1], ['crackle', 0.66, 0.5, 0.95, A1, G], ['palm', -0.2, 0.85, 1.1, G], ['peony', 0.3, 0.55, 0.95, B1, A1]].forEach((x, i) => add(1.15 + i * 0.5, ...x)); add(4.7, 'chrys', -0.5, 0.6, 1, B1, G); add(5.15, 'peony', 0.55, 0.75, 1, A1, w);
        mines(5.7, 0); [['willow', -0.5, 0.8, 1.2, G], ['willow', 0.5, 0.85, 1.2, G], ['chrys', 0, 0.6, 1.25, A1, w]].forEach((x, i) => add(6.3 + i * 0.26, ...x)); }
      else { [['peony', -0.5, 0.5, 1, A1, w], ['peony', 0.5, 0.5, 1, A1, w], ['star', 0, 0.72, 1.15, G], ['pistil', -0.72, 0.82, 1.05, B1, null, A1], ['pistil', 0.72, 0.82, 1.05, B1, null, A1], ['ring', -0.25, 0.55, 1, A1, null, w], ['ring', 0.3, 0.7, 1.05, G, null, A1], ['crackle', -0.62, 0.6, 1.1, A1, G], ['palm', 0.62, 0.8, 1.15, G], ['chrys', 0, 0.65, 1.2, G, A1], ['star', -0.45, 0.8, 1, A1], ['star', 0.45, 0.8, 1, A1]].forEach((x, i) => add(1.15 + i * 0.44, ...x)); [['peony', -0.75, 0.55, 1, G, A1], ['chrys', 0.2, 0.85, 1.1, A1, G], ['peony', 0.78, 0.5, 1, B1, w], ['crackle', -0.2, 0.75, 1.1, G, w]].forEach((x, i) => add(6.5 + i * 0.36, ...x));
        mines(7.9, 0); mines(9.7, 1);
        for (let i = 0; i < 9; i++) add(9.3 + i * 0.24, ['peony', 'chrys', 'crackle', 'pistil', 'peony'][i % 5], -0.8 + ((i * 0.618) % 1) * 1.6, 0.4 + ((i * 0.38) % 1) * 0.5, 1, [A1, G, B1][i % 3], [w, A1, G][i % 3], w);
        [[-0.62, 0.85], [0, 0.95], [0.62, 0.85]].forEach(([x, h], i) => add(11.9 + i * 0.18, 'willow', x, h, 1.45, G)); }
      U.uDay.value = s.day ? 1 : 0; list = q.map((x) => ({ ...x, at: s.now + x.t })).sort((a, b) => a.at - b.at); show.floor = s.floor || 85; show.R = s.R || 108; return Math.max(...q.map((x) => x.t)) + 4.5;
    }
    // where a point in the picture is, out over the stadium: far enough off to clear the roof, high enough to clear the lamps
    const ray = new THREE.Vector3(), eye = new THREE.Vector3(), P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), up = new THREE.Vector3(), rt = new THREE.Vector3(), fw = new THREE.Vector3();
    function aim(cam, x, h, mine) {
      const e = cam.matrixWorld.elements, ty = Math.tan(cam.fov * Math.PI / 360), tx = ty * cam.aspect; eye.set(e[12], e[13], e[14]); rt.set(e[0], e[1], e[2]); up.set(e[4], e[5], e[6]); fw.set(-e[8], -e[9], -e[10]); const D = Math.max(215, eye.length() + (eye.length() > 160 ? 0 : 130)), fl = show.floor;
      ray.copy(fw).addScaledVector(rt, x * tx * 0.86).addScaledVector(up, (0.16 + h * 0.52) * ty); const tilt = fw.y / Math.hypot(fw.x, fw.z);
      if (mine) { const m = Math.hypot(fw.x, fw.z) || 1, a = x * (eye.length() > 160 ? 1.45 : 0.85), q = show.R * 0.96, fx = fw.x / m, fz = fw.z / m; return P0.set((fx * Math.cos(a) - fz * Math.sin(a)) * q, fl * 0.5, (fz * Math.cos(a) + fx * Math.sin(a)) * q * 0.76); } // (off the far rim of the roof, one end to the other)
      if (tilt < -0.35) { ray.copy(fw).addScaledVector(rt, x * tx * 0.86).addScaledVector(up, (0.05 + h * 0.75) * ty); const L = Math.min(330, Math.max(120, (eye.y - fl - 25 - h * 30) / Math.max(0.12, -ray.y))); return P0.copy(eye).addScaledVector(ray, L); } // (looking down on the place: over the bowl)
      P0.copy(eye).addScaledVector(ray, D); P0.y = Math.max(P0.y, fl + 12 + h * 20); return P0;
    }
    function tick(now, cam, px, wind) {
      U.uT.value = now; if (px) U.uPx.value = px; if (wind) U.uW.value.copy(wind).multiplyScalar(0.25).clampLength(0, 3);
      while (list.length && cam && list[0].at - (list[0].kind === 'mine' ? 0 : 1.15) <= now) { const s = list.shift(), mine = s.kind === 'mine', at = aim(cam, s.x, s.h, mine).clone(), near = Math.min(1.35, Math.max(0.75, at.distanceTo(eye) / 230)) * Math.min(1.25, Math.max(0.8, cam.fov / 55)); F.copy(eye).sub(at); if (mine) F.y = 0; const face = F.clone(), from = mine ? null : P1.set(at.x + (rnd() - 0.5) * 16, Math.min(38, at.y - 40), at.z + (rnd() - 0.5) * 16).clone();
        if (now - s.at > 1.5) continue; shell({ t: Math.max(s.at, now + (mine ? 0 : 0.9)), rise: mine ? 0 : 1.15, kind: s.kind, at, from, rad: (mine ? 38 : 46) * s.k * near, a: s.a, b: s.b, c: s.c, face }); }
      let k = 0; glow.c.setRGB(0, 0, 0); for (const b of bursts) { const t = now - b.t; if (t <= 0 || t > 3) continue; const e = Math.min(1, t / 0.18) * Math.exp(-t * 1.7) * b.k; k += e; glow.c.r += b.c.r * e; glow.c.g += b.c.g * e; glow.c.b += b.c.b * e; } if (k > 0) glow.c.multiplyScalar(1 / k); glow.k = Math.min(1, k * 0.6);
      if (now > until && !list.length) g.visible = false;
    }
    return { g, shell, show, tick, glow, on: () => list.length > 0, end() { list = []; bursts.length = 0; until = -1; g.visible = false; A.V.array.fill(0); A.V.needsUpdate = true; pC.array.fill(0); pC.needsUpdate = true; }, busy: () => g.visible || list.length > 0, free() { geo.dispose(); mat.dispose(); pg.dispose(); pm.dispose(); } };
  }
  window.DeskFireworks = { make, kinds: Object.keys(KINDS) };
})();
