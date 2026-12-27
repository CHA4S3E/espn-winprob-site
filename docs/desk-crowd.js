// The crowd at the News Desk's stadiums (desk-set.js): every fan is a person with a seat. They sit, get up, clap, throw their
// arms up, put their hands on their heads and walk out, and each half of the house does it for its own team.
//
//   const C = DeskCrowd.build(THREE, { R, OV, FY, LOW, UP, AISLES, U, rng })   C.fans, C.side, C.pts, C.walk
//   C.look(cam, soft)      (soft: the picture's out of focus, so simple ones will do) nearest sections in full detail, far ones simple, and nothing drawn that's out of the picture
//   C.detail(0..1)         how close a fan has to be to be drawn in full (a slow machine). Never fewer of them: the house is always full
//   C.mood({ stand: [home, away], clap: [..], gone: [..] }, now)   how each half feels (0..1); gone: seats given up
//   C.react(side, how, [x, z])    side 1 home, 0 visitors, -1 everyone; how much 0..1. It starts where it happened and spreads.
//                          The other half takes it badly when it's big.
//   C.house(list or null)  more than two teams in the building, each in its own block of seats (DeskCrowd.seat lays them out);
//                          mood({ house: { id: { stand, clap, gone } } }) and react(id, how) are then for one block
//   C.tick(dt)
//
// Between the big moments the house keeps itself busy: everyone has something of their own to do every few seconds (get up for
// a look, talk to the next seat, point, check a phone, lean in), heads follow the play together, a few are always off to the
// concourse and back, and songs drift through the stands: one part of it up and pumping a fist, another clapping along.
// The more there is going on (uEnergy, and how that half feels), the more of them join in.
(() => {
  const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

  const HOST = 0.36; // (the middle of the host's block, as a share of the way round: between its end zone and the near sideline)

  // One person, about 1.7 tall, facing +z. Arms and legs are drawn straight: b runs 0..1 along the limb, x and z are its
  // thickness, and the shader bends them. kind: 0 body, 1 head, 2/3 arms, 4 towel, 5/6 legs, 7 hair or hat, 8 flag, 9 seat, 10 card
  function person(THREE, lod) {
    const P = [], N = [], K = [], B = [], I = []; // (corners are shared: drawn once each, not once per triangle)
    const put = (g, kind, f, b) => { const p = g.attributes.position, n = g.attributes.normal, at = K.length; for (let i = 0; i < (g.index ? g.index.count : p.count); i++) I.push(at + (g.index ? g.index.getX(i) : i)); for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], w = f ? f(v) : v; P.push(...w); N.push(n.getX(i), n.getY(i), n.getZ(i)); K.push(kind); B.push(b ? b(v) : 0); } };
    const V = (x, y) => new THREE.Vector2(x, y), S = [[10, 10, 8, 6], [6, 6, 5, 4], [5, 5, 3, 3], [4, 4, 2, 0]][lod];
    const prof = lod === 0 ? [[0.05, 0.8], [0.185, 0.82], [0.18, 0.95], [0.185, 1.08], [0.235, 1.24], [0.225, 1.33], [0.13, 1.41], [0.066, 1.43], [0.062, 1.5]] : lod === 1 ? [[0.18, 0.8], [0.18, 0.98], [0.24, 1.25], [0.17, 1.38], [0.06, 1.44]] : [[0.2, 0.36], [0.25, 1.24], [0.05, 1.43]];
    put(new THREE.LatheGeometry(prof.map((q) => V(...q)), S[0]), 0, ([x, y, z]) => [x, y, z * 0.68]);
    put(new THREE.SphereGeometry(1, S[1], S[2]), 1, ([x, y, z]) => [x * 0.108, 1.585 + y * 0.135, z * 0.12 + 0.012]);
    if (lod < 2) { // hair, or a cap: over the top and down the back
      put(new THREE.SphereGeometry(1, S[1], lod ? 3 : 5, 0, TAU, 0, Math.PI * 0.56), 7, ([x, y, z]) => [x * 0.122, 1.594 + (y * 0.91 + z * 0.41) * 0.146, (z * 0.91 - y * 0.41) * 0.144 - 0.006]); // (tipped back off the forehead)
      if (!lod) put(new THREE.CylinderGeometry(0.105, 0.105, 0.014, 10, 1, false, -Math.PI / 2, Math.PI), 7, ([x, y, z]) => [x * 0.95, 1.652 + y - z * 0.2, z * 1.25 + 0.075], () => 1);
    }
    for (const s of [0, 1]) put(lod > 2 ? new THREE.PlaneGeometry(2, 1, 1, 2) : new THREE.CylinderGeometry(1, 1, 1, S[3], [12, 3, 2][lod], lod > 0), 2 + s, ([x, y, z]) => { const t = y + 0.5, w = lod > 1 ? 0.06 : lod ? lerp(0.062, 0.042, t) : t < 0.86 ? lerp(0.064, 0.034, t / 0.86) : t < 0.95 ? 0.05 : 0.026; /* (a wrist, then a hand) */ return [x * w, 0, z * w]; }, ([, y]) => y + 0.5);
    if (lod < 2) for (const s of [0, 1]) put(new THREE.CylinderGeometry(1, 1, 1, S[3], [6, 2][lod], lod > 0), 5 + s, ([x, y, z]) => { const t = y + 0.5, w = lerp(0.092, 0.055, t); return [x * w, 0, z * w]; }, ([, y]) => y + 0.5);
    put(new THREE.PlaneGeometry(0.42, 0.5, lod ? 1 : 3, lod ? 1 : 3), 4); // (hangs from the right hand)
    if (lod < 2) put(new THREE.PlaneGeometry(1.5, 0.9, lod ? 4 : 8, 1), 8);
    if (lod < 2) put(new THREE.CylinderGeometry(0.05, 0.036, 0.15, lod ? 5 : 9), 11); // (a drink)
    if (lod < 2) put(new THREE.PlaneGeometry(0.6, 0.44), 10);
    if (lod < 2) { put(new THREE.BoxGeometry(0.5, 0.42, 0.05), 9, ([x, y, z]) => [x, y + 0.62, z - 0.27 - (y > 0 ? 0.05 : 0)]); put(new THREE.BoxGeometry(0.5, 0.06, 0.4), 9, ([x, y, z]) => [x, y + 0.4, z - 0.06]); }
    const g = { position: [P, 3], normal: [N, 3], kind: [K, 1], bt: [B, 1] }, out = {}; for (const k in g) out[k] = new THREE.Float32BufferAttribute(g[k][0], g[k][1]); return { at: out, index: new THREE.Uint16BufferAttribute(I, 1) };
  }

  const VS = `attribute float kind, bt; attribute vec3 iPos; attribute vec4 iD, iE; attribute float iY;
    uniform float uT, uWp, uWave, uTense, uEnergy, uLeave, uOut, uWipe, uCards, uFrom, uAct; uniform vec4 uEv; uniform vec2 uOrg, uStand, uClap, uGone, uWind; uniform vec3 uA, uB, uHc[12], uHm[12], uHv[12]; uniform float uHn, uHo, uHe[12];
    varying vec2 vXZ; varying vec3 vT;
    varying vec3 vN, vL; varying vec4 vI; varying float vK, vR, vB, vUp, vSh, vFar;
    float rnd(float n) { return fract(sin(dot(iD.yz, vec2(12.9898 + n * 3.17, 78.233 + n * 1.31))) * 43758.5453); }
    void main() {
      float home = step(iD.x, uWp + (iD.y - .5) * .035), a = rnd(1.), b = rnd(2.), c = rnd(3.), t = uT + a * 6.28;
      // --- whose fan: a block of seats each, when there are more than two teams in
      int si = -1; float hw = fract(iD.w - uHo), hc = 0.; if (uHn > .5) { si = 0; float was = 0.; for (int i = 0; i < 12; i++) { if (hw < uHe[i] || float(i) > uHn - 1.5) { si = i; hc = (was + uHe[i]) * .5; break; } was = uHe[i]; } } bool two = si < 0; vT = two ? mix(uB, uA, home) : uHc[si];
      // --- what they're doing
      float stand = mix(uStand.y, uStand.x, home), clap = mix(uClap.y, uClap.x, home), gone = mix(uGone.y, uGone.x, home); if (!two) { stand = uHm[si].x; clap = uHm[si].y; gone = uHm[si].z; }
      float since = uEv.x - length(iPos.xz - uOrg) / 105. - b * .55, mine = uEv.z < 0. ? 1. : two ? 1. - abs(home - uEv.z) : 0., hold = uEv.w * (.55 + .8 * c);
      float env = smoothstep(0., .45, since) * (1. - smoothstep(hold, hold + 2.6, since)), up = env * mine * smoothstep(b * .85 - .12, b * .85 + .02, uEv.y);
      if (!two) { vec3 hv = uHv[si]; float s2 = hv.x - abs(hw - hc) * 6.4 - b * .55, h2 = hv.z * (.55 + .8 * c); up = max(up, smoothstep(0., .45, s2) * (1. - smoothstep(h2, h2 + 2.6, s2)) * smoothstep(b * .85 - .12, b * .85 + .02, hv.y)); }
      float down = uEv.z < 0. || !two ? 0. : (1. - mine) * smoothstep(.55, .8, uEv.y) * smoothstep(.2, .9, since) * (1. - smoothstep(hold * .75 + 1., hold * .75 + 3., since)) * step(.22, c);
      float wv = uWave < 0. ? 0. : smoothstep(.075, 0., abs(fract(iD.w - uWave + .5) - .5)); up = max(up, wv);
      float rk = uFrom > .5 ? iD.x : 1. - iD.x; vR = rk + (iD.y - .5) * .03; float card = uCards * step(.02, uCards); float turn = card * smoothstep(.07, 0., abs(vR - uWipe));
      // --- the songs: slow patches of the stands, each fan joining in their own time. pa is a fist in the air, pb is clapping along
      vec2 gp = iPos.xz * .056; float g1 = sin(gp.x * 1.9 + uT * .26 + iD.y * .3), g2 = sin(gp.y * 2.4 - uT * .21 + iPos.y * .05), gg = g1 * g2 + .3 * sin(gp.x * 1.1 - gp.y * 1.5 + uT * .11);
      float keen = clamp((.42 + uEnergy * .85) * (.6 + stand * .7 + clap * .5) * (1. - gone * .7), 0., 1.) * (1. - uTense * .75) * (1. - uAct), sing = smoothstep(b * .6 + .04, b * .6 + .18, gg * (.6 + keen)) * step(b, .3 + keen), pa = sing * step(0., g1), pb = sing - pa, bar = uT * 3.5 + a * .5 + iD.w * 3.;
      // --- and what each one's up to on their own
      float fl = uT / (4.5 + 5.5 * c) + a * 17., fi = floor(fl), fr = fract(fl), fe = smoothstep(0., .14, fr) * smoothstep(1., .82, fr), ro = fract(sin(fi * 12.9898 + iD.y * 311.7 + iD.z * 74.7) * 43758.5453), sd = step(.5, fract(ro * 57.)) * 2. - 1.;
      float upf = fe * step(ro, .11), cla = fe * step(.11, ro) * step(ro, .25), talk = fe * step(.25, ro) * step(ro, .47), lnf = fe * step(.47, ro) * step(ro, .61), pnt = fe * step(.61, ro) * step(ro, .71), phn = fe * step(.71, ro) * step(ro, .8);
      float own = step(.965, fract(iD.y * 7.3 + floor(uT * .2 + iD.z * 9.) * .37)) * uEnergy * smoothstep(0., .15, fract(uT * .2 + iD.z * 9.)) * smoothstep(1., .85, fract(uT * .2 + iD.z * 9.)); // (someone's always up for something)
      float st = max(smoothstep(b - .05, b + .05, stand * 1.1 - .05), max(max(max(up, own), max(pa, upf)), card)); st = max(st * (1. - down * .85), uAct);
      pa *= (1. - up) * (1. - down) * (1. - card); pb *= (1. - up) * (1. - down) * (1. - card); float cl = max(max(smoothstep(c - .08, c + .08, clap * 1.16 - .08), pb), cla) * (1. - up) * (1. - down) * (1. - pa), idle = (1. - max(max(up, down), max(max(pa, cl), card))); talk *= idle; lnf *= idle; pnt *= idle; phn *= idle;
      // --- walking out: along the row, then down the steps to the doorway
      float left = max(0., gone - a * .985 - .012) * 330., wk = max(left, two && uLeave > 0. && uOut >= 0. ? (1. - abs(home - uOut)) * step(.4, fract(iD.y * 5.7)) * max(0., uLeave - iD.z * 5.) * (2.6 + 1.8 * fract(iD.z * 9.1)) : 0.) * (1. - uAct); { float sp = fract(uT / 95. + iD.z * 7.); wk = max(wk, step(.988, fract(iD.y * 23.3)) * (1. - uAct) * max(0., min(sp, 1. - sp) - .16) * 95. * 1.7); } /* (somebody's always off for a drink, and back) */
      float d1 = max(.01, abs(iE.z - iE.x) * iE.y * RR), d2 = max(.01, abs(iE.w - iE.y) * RR * 1.1), k1 = min(1., wk / d1), k2 = clamp((wk - d1) / d2, 0., 1.), go = min(1., wk * 2.); up *= 1. - go; down *= 1. - go; cl *= 1. - go; pa *= 1. - go; talk *= 1. - go; lnf *= 1. - go; pnt *= 1. - go; phn *= 1. - go; st = max(st, go);
      vec3 at = iPos; float step_ = 0.; if (wk > 0. && kind != 9.) { float aa = mix(iE.x, iE.z, k1), rr = mix(iE.y, iE.w, k2) * RR; at = vec3(cos(aa) * rr, iPos.y + iY * k2, sin(aa) * rr * OVV); step_ = (1. - step(.999, k2)) * sin(wk * 4.6); }
      // --- the body: h, how far the hips drop to sit down
      float h = (1. - st) * .4, beat = up * abs(sin(t * 5.2)), hop = beat * .2 * step(.3, c) + pa * .11 * abs(sin(bar)) * step(.25, c), lean = down * .22 + (1. - st) * (.1 * sin(t * .37) + .3 * lnf + .16 * phn) + stand * .05 + cl * .04, sway = sin(t * (.6 + a * .5)) * .05 + up * sin(t * 5.2 + 1.) * .03 + pa * sin(bar) * .06 + pb * sin(uT * 2.2 + iD.w * 40.) * .07 + talk * sd * .12;
      vec3 p = position, n = normal; vL = position; vec3 S0, E0, H0; float s;
      if ((kind > 1.5 && kind < 4.5) || kind == 11.) { // arms: where the hand wants to be, and the elbow follows
        s = kind < 2.5 ? -1. : 1.; float lead = step(.5, fract(c * 7.)) * 2. - 1.;
        vec3 rest = mix(vec3(s * .12, .98, .34), vec3(s * .29, .8, .08 + s * step_ * .16), st); if (b > .84 && kind != 2.) rest = vec3(s * .17, 1.12 + .14 * smoothstep(.93, 1., sin(t * .6)), .36); /* (a drink) */ if (b < .16) rest = vec3(-s * .13, 1.12, .2);
        vec3 pump = vec3(s * (.2 + .16 * c), 1.93 + .1 * sin(t * 10.4) - .14 * a, .1 + .08 * sin(t * 5.2 + s)); if (a < .3 && s != lead) pump = mix(rest, vec3(s * .16, 1.2, .3), .5); /* (one fist) */ if (a > .82) pump = vec3(s * (.05 + .1 * abs(sin(t * 8.))), 1.42, .3); /* (clapping it) */
        vec3 clp = vec3(s * (.02 + .13 * abs(sin(uT * 4.4 + a * .7 * (1. - pb * .7)))), 1.2 + .05 * b, .33), hd = c > .6 ? vec3(s * .1, 1.46, .13) : vec3(s * .1, 1.68, -.02);
        rest = mix(rest, vec3(s * .09, 1.18, .3), phn); if (s == lead) { rest = mix(rest, vec3(s * .16, 1.62, .5), pnt); rest = mix(rest, vec3(s * (.2 + .06 * sin(t * 2.3)), 1.2 + .1 * sin(t * 3.1), .36), talk); } else rest = mix(rest, vec3(s * .12, 1.0, .36), lnf);
        vec3 fist = s == lead || c > .72 ? vec3(s * (.24 + .06 * a), 1.42 + .5 * abs(sin(bar)), .24 - .1 * abs(sin(bar))) : vec3(s * .16, 1.12, .3); /* (up on the beat) */
        H0 = mix(mix(mix(mix(rest, clp, cl), fist, pa), pump, up), hd, down); H0 = mix(H0, vec3(s * .24, 1.86, .16), card); S0 = vec3(s * .215, 1.315, 0.);
        vec3 pole = normalize(mix(vec3(s * .55, -.7, -.35), vec3(s, .05, .25), max(max(up, pa) * .6, max(down, card * .6)))); vec3 dd = H0 - S0; float l = length(dd); if (l > .57) { H0 = S0 + dd / l * .57; l = .57; } E0 = (S0 + H0) * .5 + pole * sqrt(max(0., .0835 - l * l * .25)); }
      if (kind > 4.5 && kind < 6.5) { s = kind < 5.5 ? -1. : 1.; float w = s * step_; S0 = vec3(s * .095, .83, 0.); E0 = mix(vec3(s * .12, .85, .4), vec3(s * .1, .44 + max(0., w) * .06, .03 + w * .16), st); H0 = mix(vec3(s * .12, .43, .42), vec3(s * .11, .03 + max(0., -w) * .1, w * .22), st); }
      float hide = 0.;
      if ((kind > 1.5 && kind < 3.5) || (kind > 4.5 && kind < 6.5)) { float u = bt * 2.; vec3 ax = u < 1. ? mix(S0, E0, u) : mix(E0, H0, u - 1.), dr = normalize(mix(E0 - S0, H0 - E0, smoothstep(.8, 1.2, u)) + 1e-4), q1 = normalize(cross(dr, vec3(1., .02, .03))), q2 = cross(q1, dr); p = ax + q2 * position.x + q1 * position.z; n = normalize(q2 * normal.x + q1 * normal.z + dr * normal.y * (bt > .5 ? 1. : -1.) * .5); }
      else if (kind == 4.) { hide = step(fract(iD.y * 13.7), .6) + step(max(up, pa), .3); float w = sin(t * 11. + position.y * 5.); p = H0 + vec3(position.x * .55 + w * .16 * (.6 - position.y), position.y + .2, position.x * .6 + cos(t * 11.) * .1); n = vec3(0., .3, 1.); }
      else if (kind == 8.) { hide = step(.018, c) + step(st, .4) + uAct; float w = (position.x + .75) * (1. + .25 * min(1., length(uWind) / 20.) * sin(t * 9. - position.x * 5.) * .4); p = vec3(.25 + w * .95 * cos(sin(t * 1.7) * .8), 2.25 + position.y + sin(w * 4. - t * 6.) * .1 * w + .12 * sin(t * 1.7), .1 + w * .7 * sin(sin(t * 1.7) * .8) + sin(w * 5. - t * 7.) * .12 * w); n = normalize(vec3(cos(w * 5. - t * 7.) * .5, .4, 1.)); }
      else if (kind == 11.) { hide = step(b, .84) + step(.15, max(max(max(up, pa), down), max(card, max(max(cl, phn), max(uAct, talk))))); p = H0 + vec3(position.x, position.y + .06, position.z + .05); }
      else if (kind == 10.) { hide = step(card, .4); p = vec3(position.x, 1.98 + position.y * cos(turn * 3.), .18 + position.y * sin(turn * 3.) * .5); n = vec3(0., .35, .9); }
      if (kind == 1. || kind == 7.) { vec2 fc = normalize(-at.xz), lk = normalize(vec2(34. * sin(uT * .17 + 1.6 * sin(uT * .071)), 0.) - at.xz); /* (watching the play go up and down the field) */ float yw = (atan(dot(lk, vec2(fc.y, -fc.x)), dot(lk, fc)) * (1. - uAct) + sin(t * .21 + b * 9.) * .3 * (.4 + .6 * step(.5, c))) * (1. - up) * (1. - talk) + talk * sd * 1.05, nd = down * .5 + phn * .55 + talk * .1 * sin(t * 2.6) + (b > .62 && b < .8 ? .3 * (1. - st) : 0.); vec3 q = p - vec3(0., 1.47, 0.); q.yz = mat2(cos(nd), sin(nd), -sin(nd), cos(nd)) * q.yz; q.xz = mat2(cos(yw), -sin(yw), sin(yw), cos(yw)) * q.xz; n.xz = mat2(cos(yw), -sin(yw), sin(yw), cos(yw)) * n.xz; if (kind == 7. && bt > .5) hide = step(fract(a * 13.1), .52); p = q + vec3(0., 1.47, 0.); }
      if (kind == 9.) { hide = uAct; } else { if (kind < 4.5 || kind > 6.5) { float yy = max(0., p.y - .85); p.z += lean * yy; p.x += sway * yy * 2.; } p.y += hop; if (LOW_ > .5 && kind == 0. && p.y < .8) p.y += h; p.y -= h; p.x *= (.94 + .14 * b) * (LOW_ > .5 ? 1.3 : 1.); hide += step(.999, k2); }
      p *= (.96 + iD.y * .13) * (1. - step(.5, hide)); if (kind == 9.) p = position * 1.02;
      vec2 f = normalize(-at.xz); if (uAct > .5) f = vec2(sin(c * 6.28), cos(c * 6.28)); vec3 fw = vec3(f.x, 0., f.y), rt = vec3(f.y, 0., -f.x);
      vec3 q = at + rt * p.x + vec3(0., p.y, 0.) + fw * p.z; vN = normalize(rt * n.x + vec3(0., n.y, 0.) + fw * n.z); vXZ = q.xz; vI = vec4(home, iD.yz, a); vK = kind; vB = bt; vUp = max(max(up, card), max(pa * .7, talk * .3 * abs(sin(t * 4.)))); vSh = uAct > .5 ? 1. : mix(1., .74, smoothstep(.9, .985, iE.y)) * mix(LOW_ > .5 ? .72 : .4, LOW_ > .5 ? 1.12 : 1., smoothstep(.1, 1.15, p.y + h * .5));
      vec4 mv = viewMatrix * vec4(q, 1.); vFar = -mv.z; gl_Position = projectionMatrix * mv; }`;

  const FS = `precision highp float; uniform vec3 uA, uB, uSky, uSun, uOld, uNew; uniform vec4 uCs; uniform vec3 uFogC; uniform vec2 uFogN; varying vec2 vXZ; varying vec3 vT; uniform float uHn, uTense, uAway, uWipe, uCards, uSnowF, uHats, uAct, uRain, uCold;
    float chh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float chn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(chh(i), chh(i + vec2(1, 0)), f.x), mix(chh(i + vec2(0, 1)), chh(i + vec2(1, 1)), f.x), f.y); }
    varying vec3 vN, vL; varying vec4 vI; varying float vK, vR, vB, vUp, vSh, vFar;
    float bit(float d, vec2 q) { // a block digit, three by five
      if (q.x < 0. || q.y < 0. || q.x >= 3. || q.y >= 5.) return 0.; int m[10] = int[10](31599, 29850, 29671, 31207, 18925, 31183, 31695, 9511, 31727, 31215); int k = int(floor(q.x)) + 3 * (4 - int(floor(q.y))); return float((m[int(d)] >> k) & 1); }
    void main() {
      float a = vI.w, b = fract(vI.y * 31.7), c = fract(vI.z * 47.3), far = smoothstep(75., 150., vFar); vec3 team = vT, dk = team * .3 + .025, w = vec3(.84, .85, .87);
      // what they've got on: mostly the shirt, some in white, some in the dark one, and the ones who came as they were
      if (LOW_ > .5) w = mix(w, team, .35); vec3 plain = c < .3 ? vec3(.17, .19, .24) : c < .55 ? vec3(.42, .44, .48) : c < .75 ? vec3(.3, .22, .16) : vec3(.55, .5, .42); if (uHn > .5) b *= .78; /* (more of them in the shirt, so a small block still reads) */ float kit = b < .62 ? 0. : b < .77 ? 1. : b < .89 ? 2. : 3.; if (uAway < .5 && kit > 1.5 && c > .5) kit = 1.;
      vec3 shirt = kit < .5 ? team * (.86 + .3 * c) : kit < 1.5 ? w : kit < 2.5 ? dk : plain, trim = kit < .5 ? w : kit < 1.5 ? team : kit < 2.5 ? team : plain * .7;
      float sk = fract(vI.y * 11.3 + vI.z); vec3 skin = sk < .5 ? mix(vec3(.92, .7, .56), vec3(.8, .55, .4), sk * 2.) : mix(vec3(.62, .4, .27), vec3(.27, .16, .11), sk * 2. - 1.), hair = c < .4 ? vec3(.07, .05, .045) : c < .68 ? vec3(.22, .13, .075) : c < .84 ? vec3(.55, .38, .17) : vec3(.5, .49, .48);
      float cold = max(max(step(.05, uSnowF), step(fract(vI.z * 13.7), uCold)), step(.5, uHats) * step(uHats, 1.5)), coat = step(.45, fract(vI.y * 5.9)) * cold, wetC = uRain * step(fract(vI.z * 63.), .35 + .4 * uRain) * step(uAct, .5); vec3 col = shirt; float gloss = 0.;
      if (vK < .5) { col = mix(col, shirt * .72, coat * step(abs(vL.x), .018) * step(0., vL.z)); if (vL.y > 1.41) col = coat > .5 ? trim : skin; else if (kit < 2.5 && coat < .5 && far < 1.) { vec2 q = (vL.xy - vec2(-.115, 1.0)) / vec2(.0329, .041); float d1 = floor(a * 9.) + 1., d2 = floor(fract(a * 37.) * 10.), hit = max(bit(d1, q), bit(d2, q - vec2(4., 0.))) * step(.02, abs(vL.z)); if (vL.z < 0.) hit = 0.; col = mix(col, trim, hit * (1. - far) * .92); col = mix(col, trim, step(1.365, vL.y) * .8); } if (vL.y < .8) col = c < .6 ? vec3(.1, .13, .22) : vec3(.2, .19, .18); }
      else if (vK < 1.5) { vec3 e = normalize((vL - vec3(0., 1.585, .012)) / vec3(.108, .135, .12)); col = skin; if (LOW_ > .5) col = e.y > .3 || e.z < -.15 ? (fract(c * 9.) > .52 ? (fract(c * 23.) > .5 ? team * .85 : dk) : hair) : skin; else if (e.z > .3) { float ey = smoothstep(.13, .09, length((vec2(abs(e.x), e.y) - vec2(.36, .12)) * vec2(1., .9))), mo = smoothstep(1., .75, length((e.xy - vec2(0., -.46)) / vec2(.26, .05 + .2 * vUp))); col = mix(col, vec3(.05, .035, .03), max(ey, mo * .8) * (1. - far)); col *= 1. - .1 * smoothstep(.12, 0., abs(e.x)) * step(-.25, e.y) * step(e.y, .1); if (fract(vI.z * 91.) > .9) col = mix(col, team, smoothstep(.3, .24, abs(e.y + .12)) * step(.25, abs(e.x)) * .85); } }
      else if (vK < 3.5) { float cut = coat > .5 || (kit > 2.5 && c > .4) ? .9 : .3; col = vB < cut ? shirt : skin; if (vB > cut - .05 && vB < cut) col = trim; if (cold > .5 && vB > .9 && a > .4) col = dk; }
      else if (vK < 4.5) col = mix(w, team, step(.5, fract(vI.y * 77.)) * .9);
      else if (vK < 6.5) { col = c < .5 ? vec3(.12, .16, .27) : c < .75 ? vec3(.07, .07, .085) : vec3(.42, .36, .27); if (vB > .93) col = b < .5 ? vec3(.8) : vec3(.08); }
      else if (vK < 7.5) { col = hair; gloss = .25; float hat = max(step(.52, fract(a * 13.1)), vB); if (hat > .5) { col = fract(a * 29.) > .55 ? team * .85 : fract(a * 29.) > .25 ? dk : w; gloss = 0.; } if (cold > .5 && a < .8) { col = mix(fract(a * 7.) > .5 ? team : dk, w, step(.5, fract((vL.y - 1.6) * 15.)) * .7); } if (uHats > .5 && fract(vI.y * 41.) < .42) col = uHats < 1.5 ? (vL.y < 1.645 ? vec3(.92) : vec3(.72, .05, .08)) : (vL.y < 1.645 ? vec3(.12, .06, .16) : vec3(.95, .42, .06)); }
      else if (vK < 8.5) { col = abs(vL.y) < .13 ? w : team; }
      else if (vK < 9.5) { col = mix(team * .42 + .02, vec3(.2), .25); }
      if (vK > 10.5) col = vL.y > .055 ? w : fract(vI.y * 19.) > .5 ? vec3(.75, .08, .07) : team;
      else if (vK > 9.5) col = mix(uNew, uOld, step(uWipe, vR)) * (.9 + .2 * c);
      else if (LOW_ > .5) col = mix(col, mix(uNew, uOld, step(uWipe, vR)) * (.86 + .28 * c), step(.5, uCards) * step(1., vL.y) * .85);
      if (wetC > .2 && (vK < .5 || (vK > 1.5 && vK < 3.5) || (vK > 6.5 && vK < 7.5) || (vK > .5 && vK < 1.5 && normalize((vL - vec3(0., 1.585, .012)) / vec3(.108, .135, .12)).z < .15))) { float pk = fract(vI.y * 23.); vec3 pc = pk < .4 ? mix(w, team, .12) : pk < .75 ? team * .92 : mix(dk, team, .3); if (vK < .5 && vL.y < .8) pc = col; col = mix(col, pc * (.93 + .07 * sin(vL.x * 26. + vL.y * 7. + a * 9.)), pk < .4 ? .6 : .92); gloss = .4; } /* (ponchos) */
      if (vN.y > .45 && vK != 9.) col = mix(col, vec3(.9, .93, .97), uSnowF * step(.35, fract(vI.z * 31.)) * .8);
      vec3 N = gl_FrontFacing ? normalize(vN) : -normalize(vN); float l = .5 + .5 * N.y, sun = max(0., dot(N, normalize(vec3(.35, .8, .45))));
      if (LOW_ > .5 && uCards < .5 && vK < 3.5) col = mix(col, team * (.9 + .25 * c), .22); vec3 o = col * (uSky * (.42 + .62 * l) + uSun * (.3 + sun * .95)) * vSh * (1. - uTense * .55) + gloss * sun * sun * .06; if (uCs.z > .002 && uAct < .5) { vec2 cp = vXZ * .0105 + uCs.xy; o *= 1. - uCs.z * smoothstep(uCs.w, uCs.w + .2, chn(cp) * .68 + chn(cp * 2.7 + 5.) * .32); } o = mix(o, uFogC, smoothstep(uFogN.x, uFogN.y, vFar)); gl_FragColor = vec4(o, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;

  function build(THREE, o) {
    const { R, OV, FY, LOW, UP, AISLES, U, rng } = o, r = rng(4242), xz = (a, q) => [Math.cos(a) * q * R, Math.sin(a) * q * R * OV];
    Object.assign(U, { uEv: { value: new THREE.Vector4(99, 0, -1, 0) }, uOrg: { value: new THREE.Vector2() }, uStand: { value: new THREE.Vector2(0.12, 0.12) }, uClap: { value: new THREE.Vector2(0.05, 0.05) }, uGone: { value: new THREE.Vector2(0.02, 0.02) }, uAct: { value: 0 }, uHn: { value: 0 }, uHo: { value: 0 }, uHe: { value: new Array(12).fill(2) }, uHc: { value: Array.from({ length: 12 }, () => new THREE.Color()) }, uHm: { value: Array.from({ length: 12 }, () => new THREE.Vector3(0.12, 0.05, 0.02)) }, uHv: { value: Array.from({ length: 12 }, () => new THREE.Vector3(99, 0, 0)) } });
    const fix = (s, low) => s.replace(/RR/g, R.toFixed(1)).replace(/OVV/g, OV.toFixed(4)).replace(/LOW_/g, low ? '1.' : '0.');
    const mat = (low, x) => new THREE.ShaderMaterial({ uniforms: x ? Object.assign({}, U, x) : U, vertexShader: fix(VS, low), fragmentShader: fix(FS, low), side: THREE.DoubleSide });
    const LOD = [0, 1, 2, 3].map((k) => person(THREE, k)), M = [mat(0), null, mat(1)]; M[1] = M[0]; M[3] = M[2];
    const geo = (k, at) => { const g = new THREE.InstancedBufferGeometry(); for (const n in LOD[k].at) g.setAttribute(n, LOD[k].at[n]); g.setIndex(LOD[k].index); for (const n in at) g.setAttribute(n, at[n]); g.instanceCount = at.iPos.count; return g; };
    const ia = (a, n) => new THREE.InstancedBufferAttribute(new Float32Array(a), n);
    // --- the seats, and the way out from each: along the row to the doorway in that section
    const rows = []; for (const t of [LOW, UP]) for (let i = 0; i < t.n; i++) rows.push([lerp(t.r0, t.r1, (i + 0.45) / t.n), lerp(t.y0, t.y1, i / t.n), t]);
    const all = []; for (const [rr, y, t] of rows) { const n = Math.floor(TAU * rr * R * 0.875 / 0.8); for (let k = 0; k < n; k++) { const a = (k + 0.5 + (r() - 0.5) * 0.12) / n * TAU, u = a / TAU * AISLES, al = u % 1; if (al < 0.05 || al > 0.95) continue; const [x, z] = xz(a, rr), sec = Math.floor(u), q = t === LOW ? 0.62 : sec % 2 ? 0.3 : (rr - t.r0) / (t.r1 - t.r0) > 0.5 ? 0.72 : 0.3, dr = lerp(t.r0, t.r1, q); all.push({ p: [x, y * R, z], a, rr, sec: sec + (t === LOW ? 0 : AISLES), o: [(sec + 0.5) / AISLES * TAU, dr], dy: (dr - rr) / (t.r1 - t.r0) * (t.y1 - t.y0) * R }); } }
    const xs = all.map((e) => e.p[0]).sort((a, b) => a - b), rank = (x) => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; } return lo / xs.length; }; // (the share of the house sitting to the left: that's what makes the split honest)
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; } // (shuffled, so fewer fans on a slow machine thins the house evenly)
    const fans = new THREE.Group(), secs = [];
    for (let s = 0; s < AISLES * 2; s++) { const L = all.filter((e) => e.sec === s), pos = [], d = [], ex = [], ey = [], c = new THREE.Vector3(); for (const e of L) { pos.push(...e.p); d.push(rank(e.p[0]), r(), r(), e.a / TAU); ex.push(e.a, e.rr, e.o[0], e.o[1]); ey.push(e.dy); c.add(new THREE.Vector3(...e.p)); } c.divideScalar(L.length); c.y += 1;
      const at = { iPos: ia(pos, 3), iD: ia(d, 4), iE: ia(ex, 4), iY: ia(ey, 1) }, rad = Math.max(...L.map((e) => Math.hypot(e.p[0] - c.x, e.p[1] - c.y, e.p[2] - c.z))) + 3;
      const ms = LOD.map((_, k) => { const g = geo(k, at); g.boundingSphere = new THREE.Sphere(c, rad); const m = new THREE.Mesh(g, M[k]); m.visible = k === 2; fans.add(m); return m; }); secs.push({ ms, c, rad, n: L.length, k: 2 }); }
    // --- on their feet the whole time: the sidelines (home on the near side, visitors on the far one), the plaza, and the band out front
    const crew = (pos, d, wp) => { const n = pos.length / 3, at = { iPos: ia(pos, 3), iD: ia(d, 4), iE: ia(new Array(n * 4).fill(0.5), 4), iY: ia(new Array(n).fill(0), 1) }, still = { uWp: { value: wp }, uAct: { value: 1 }, uWave: { value: -1 }, uLeave: { value: 0 }, uCards: { value: 0 }, uGone: { value: new THREE.Vector2() } }; const m = new THREE.Mesh(geo(0, at), mat(0, still)); m.frustumCulled = false; m.userData.at = at.iPos; m.userData.g = [m.geometry, geo(1, at)]; return m; };
    const sp = [], sd = []; for (const s of [-1, 1]) for (let i = 0; i < 62; i++) { sp.push(-26 + r() * 52, FY, s * (30.5 + r() * 4)); sd.push(s < 0 ? 0 : 1, r(), r(), 0); } const side = crew(sp, sd, 0.5); side.material.uniforms.uHn = { value: 0 }; // (the two on the field)
    const zp = [], zd = []; for (let i = 0; i < 620; i++) { const f = r() < 0.55, a = f ? (r() < 0.5 ? 1 : -1) * Math.PI / 2 + (r() - 0.5) * 0.9 : r() * TAU, q = R * (1.16 + r() * 0.42); zp.push(Math.cos(a) * q, 0.05, Math.sin(a) * q * OV); zd.push(r(), r(), r(), r()); }
    for (let i = 0; i < 84; i++) { zp.push(-19.5 + (i % 14) * 3, 0.05, R * 1.4 * OV + Math.floor(i / 14) * 2.6); zd.push(0, 0.31, 0.5, HOST); } const plaza = crew(zp, zd, 0.72); plaza.material.uniforms.uEv = { value: new THREE.Vector4(99, 0, -1, 0) }; fans.add(plaza);
    // --- camera flashes, and phone lights held up when it's down to the end
    const pg = new THREE.BufferGeometry(), np = Math.min(5200, all.length), pp = new Float32Array(np * 3), ps = new Float32Array(np); for (let i = 0; i < np; i++) { pp.set([all[i].p[0], all[i].p[1] + 1.75, all[i].p[2]], i * 3); ps[i] = r(); }
    pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('s', new THREE.BufferAttribute(ps, 1));
    const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute float s; uniform float uT, uHype, uEnergy, uTense, uPx; varying float vA; void main() { float f = floor(uT * 4. + s * 13.); float h = fract(sin(f * 12.9 + s * 781.2) * 43758.5); float fl = step(1. - .0002 - uEnergy * .0004 - uHype * .003, h); float ph = uTense * step(.45, s) * (.55 + .25 * sin(uT * 2. + s * 60.)); vA = max(fl * 1.2, ph); vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = vA > 0. ? clamp(uPx * (fl > 0. ? 3.4 : 1.1) / -mv.z, 1.5, 46.) : 0.; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - .5) * 2.; float a = pow(max(0., 1. - d), 2.2) * vA; gl_FragColor = vec4(vec3(1., .98, .92) * a, a); }` })); pts.frustumCulled = false;

    const want = { stand: [0.12, 0.12], clap: [0.05, 0.05], gone: [0.02, 0.02] }, now2 = { stand: [0.12, 0.12], clap: [0.05, 0.05], gone: [0.02, 0.02] }, ev = U.uEv.value; let fineK = 1, house = null; const count = all.length; const at = (id) => (id === 1 ? 0 : house.findIndex((q) => (id === 0 ? q.away : q.id === id)));
    const put = () => { U.uStand.value.set(...now2.stand); U.uClap.value.set(...now2.clap); U.uGone.value.set(...now2.gone); };
    return { fans, side, pts, walk: { at: plaza.userData.at, was: zp.slice() }, total: all.length, count,
      detail(k) { fineK = k; },
      // (how big a person is in the picture decides how much of one is drawn; a little slack, so nobody flips back and forth)
      look(cam, soft) { const fine = soft ? 0.3 : fineK, f = Math.tan(cam.fov * Math.PI / 360), cp = cam.position, out = Math.hypot(cp.x, cp.z / OV) / R; plaza.visible = out > 1 || cp.y > R * 0.36; plaza.geometry = plaza.userData.g[out > 1 && cp.y * f < 9 ? 0 : 1]; side.geometry = side.userData.g[Math.hypot(Math.max(0, Math.abs(cp.x) - 26), cp.y, Math.max(0, Math.abs(cp.z) - 34)) * f < 9 ? 0 : 1]; for (const s of secs) { const d = Math.max(1, cam.position.distanceTo(s.c) - s.rad * 0.7) * f, e = (k, v) => v * fine * (s.k <= k ? 1.12 : 1), k = d < e(0, 8.5) ? 0 : d < e(1, 21) ? 1 : d < e(2, 58) ? 2 : 3; if (k !== s.k) { s.ms[s.k].visible = false; s.ms[k].visible = true; s.k = k; } } },
      house(l) { const was = house; house = l && l.length ? l : null; U.uHn.value = house ? house.length : 0; if (!house) return; U.uHo.value = house[0].from; let e = 0;
        house.forEach((q, i) => { e += q.w; U.uHe.value[i] = i === house.length - 1 ? 2 : e; U.uHc.value[i].copy(q.color); const o = was && was.findIndex((z) => z.id === q.id); q.ev = was && o >= 0 ? was[o].ev : new THREE.Vector3(99, 0, 0); q.now = was && o >= 0 ? was[o].now : new THREE.Vector3(0.12, 0.05, 0.02); q.want = was && o >= 0 ? was[o].want : q.now.clone(); U.uHv.value[i] = q.ev; U.uHm.value[i] = q.now; }); },
      mood(m, now) { if (house && m.house) for (const q of house) { const w = m.house[q.id]; if (w) { q.want.set(clamp(w.stand), clamp(w.clap), clamp(w.gone)); if (now) { q.now.copy(q.want); q.ev.x = 99; } } }
        for (const k in want) if (m[k]) { want[k] = m[k].map((v) => clamp(v)); if (now) now2[k] = want[k].slice(); } if (now) { ev.x = 99; put(); } },
      react(s, how, from) { if (house && s !== -1) { const q = house[at(s)]; if (q && how >= (q.ev.x < 99 ? q.ev.y * clamp(1 - (q.ev.x - q.ev.z) / 2) : 0)) q.ev.set(0, clamp(how), 1.6 + how * 5.5); return; } const left = ev.x < 99 ? ev.y * clamp(1 - (ev.x - ev.w) / 2) : 0; if (how < left) return; ev.set(0, clamp(how), s, 1.6 + how * 5.5); if (from) U.uOrg.value.set(from[0], from[1]); else U.uOrg.value.set(s === 1 ? -80 : s === 0 ? 80 : 0, 0); },
      tick(d) { ev.x = Math.min(99, ev.x + d); if (house) for (const q of house) { q.ev.x = Math.min(99, q.ev.x + d); const k = 1 - Math.exp(-d * 0.55); q.now.x += (q.want.x - q.now.x) * k; q.now.y += (q.want.y - q.now.y) * k; q.now.z += clamp(q.want.z - q.now.z, -0.03 * d, 0.0045 * d); } for (const i of [0, 1]) { for (const k of ['stand', 'clap']) now2[k][i] += (want[k][i] - now2[k][i]) * (1 - Math.exp(-d * 0.55)); const g = want.gone[i] - now2.gone[i]; now2.gone[i] += clamp(g, -0.03 * d, 0.0045 * d); } put(); } };
  }
  // Who sits where when there are more than two teams in: blocks of whole sections, as wide as the share of players each has in
  // the game (one player still gets a block you can find). The host has the near sideline and its own end zone, the
  // visitors on the field are across from it, and everybody else is between, kept away from colors like their own.
  //   l: [{ id, n, color: THREE.Color }], the host first; away: the visitors' id. Gives them back in seat order: { from, w } in turns
  function seat(l, away, AISLES) {
    l = l.filter((q) => q.n > 0).slice(0, 12); if (!l.length) return null; const sum = l.reduce((t, q) => t + q.n, 0), least = 1, n = l.map((q) => Math.max(least, Math.floor(q.n / sum * AISLES)));
    for (let d = AISLES - n.reduce((a, b) => a + b, 0); d; d -= Math.sign(d)) { let b = -1, v = -1e9; l.forEach((q, i) => { const off = (q.n / sum * AISLES - n[i]) * Math.sign(d); if ((d > 0 || n[i] > least) && off > v) { v = off; b = i; } }); if (b < 0) break; n[b] += Math.sign(d); }
    const S = l.map((q, i) => ({ ...q, k: n[i], away: q.id === away })), far = (a, b) => { const x = {}, y = {}; a.color.getHSL(x); b.color.getHSL(y); const h = Math.min(Math.abs(x.h - y.h), 1 - Math.abs(x.h - y.h)) * 2, s = Math.min(x.s, y.s); return Math.min(1, h * s * 2.4 + Math.abs(x.s - y.s) * 0.5 + Math.abs(x.l - y.l) * 1.3); };
    const host = S[0], opp = S.find((q) => q.away) || null, rest = S.filter((q) => q !== host && q !== opp); let s = 11, best = null, top = -1e9; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let t = 0; t < 500; t++) { const m = rest.slice(); for (let i = m.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [m[i], m[j]] = [m[j], m[i]]; } const c = opp ? Math.round(m.length / 2 + (rnd() - 0.5) * Math.min(2, m.length)) : m.length, L = m.slice(0, c), Rr = m.slice(c), o = [host, ...L, ...(opp ? [opp] : []), ...Rr]; let lo = 9, all = 0; o.forEach((q, i) => { if (o.length > 1) { const f = far(q, o[(i + 1) % o.length]); lo = Math.min(lo, f); all += f; } }); const off = Math.abs(L.reduce((a, q) => a + q.k, 0) - Rr.reduce((a, q) => a + q.k, 0)) / AISLES, v = Math.min(lo, 0.4) * 5 + all / o.length - (opp ? off * 2.2 : 0); if (v > top) { top = v; best = o; } }
    let a = Math.round(HOST * AISLES - host.k / 2); for (const q of best) { q.from = (((a % AISLES) + AISLES) % AISLES) / AISLES; q.w = q.k / AISLES; a += q.k; } return best;
  }
  window.DeskCrowd = { build, seat };
})();
