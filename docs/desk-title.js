// desk-title.js -- the championship: whichever stadium it's in, dressed for the night.
//
//   DeskTitle.build(THREE, { night, sky, label, home, away, R, OV, FY, LOW, UP, AISLES }) -> { g, tick(t, inside, quiet), free() }
//
// Searchlights round the roof, spotlights crossing on the grass, the trophy on its stand at midfield inside a gold ring,
// banners down the face of the upper deck and gold along the rails. Everything moves slowly and nothing strobes.
(function () {
  const TAU = Math.PI * 2, H = Math.PI / 2, GOLD = 0xffcf5c;
  const face = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
  function build(THREE, o) {
    const { R, OV, FY, UP } = o, X = window.DeskProps.tools(THREE, 'title', { col: o.home, night: o.night }), { K, turned, lathe, ring, box, limb, sph } = X, g = new THREE.Group(), own = [], keep = (x) => own[own.push(x) - 1], night = o.night ? 1 : /gold|dusk|sunset/.test(o.sky) ? 0.5 : 0.2;
    const ringXZ = (a, r) => [Math.cos(a) * r * R, Math.sin(a) * r * R * OV], tex = (c) => { const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    // a shaft of light, narrow end at its own origin, running along +y
    const shaft = (len, a, b, col) => { const s = new THREE.CylinderGeometry(b, a, len, 36, 1, true); s.translate(0, len / 2, 0); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(col) }, k: { value: 0 } }, vertexShader: 'varying float y, e; void main() { y = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); e = abs(dot(n, normalize(p.xyz))); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform vec3 c; uniform float k; varying float y, e; void main() { gl_FragColor = vec4(c, k * pow(clamp(1. - y, 0., 1.), 1.4) * e * e); }' /* (clamped: a pixel on the rim can land a hair past the end, and a power of less than nothing comes out black) */ + '' }), q = new THREE.Mesh(s, m); q.frustumCulled = false; q.renderOrder = 4; g.add(q); return q; };

    // ---- the searchlights: in a ring on the roof, all leaning together, slowly in and out
    const white = new THREE.Color(0xfff4dc), gold = new THREE.Color(GOLD), up = [], N = 16;
    for (let i = 0; i < N; i++) { const a = (i + 0.5) / N * TAU, [x, z] = ringXZ(a, 1.02), q = shaft(300, 1.3, 15, i % 4 === 0 ? o.home.clone().lerp(white, 0.35) : i % 4 === 2 ? o.away.clone().lerp(white, 0.35) : i % 2 ? white : gold); q.position.set(x, UP.y1 * R + 3, z); up.push([q, a, i]); }
    // ---- the spotlights: from the light banks to the grass, each with its pool, crossing slowly; one stays on the trophy
    const spot = [], soft = tex(face(128, 128, (x) => { const q = x.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, '#fff'); q.addColorStop(0.62, 'rgba(255,255,255,.82)'); q.addColorStop(0.8, 'rgba(255,255,255,.22)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 128, 128); }));
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU, [x, z] = ringXZ(a, 0.93), c = i % 3 === 0 ? white : i % 3 === 1 ? o.home.clone().lerp(white, 0.45) : o.away.clone().lerp(white, 0.45), q = shaft(1, 0.7, 6.5, c); q.position.set(x, UP.y1 * R + 5, z);
      const pg = new THREE.PlaneGeometry(2, 2); pg.rotateX(-H); const pm = keep(new THREE.MeshBasicMaterial({ map: soft, color: c, transparent: true, opacity: (i ? 0.62 : 0.3) * night, depthWrite: false, blending: THREE.AdditiveBlending })), p = new THREE.Mesh(pg, pm); p.renderOrder = 2; g.add(p); spot.push([q, p, i]); }

    // ---- the trophy: a gold football on a fluted gold stand, on three black steps
    const T = X.part(), blk = K.M(0x15141a, { r: 0.22, m: 0.25 }), au = K.M(GOLD, { m: 0.8, r: 0.2 }); T.g.position.set(0, FY, 0);
    [[6.4, 0], [5.2, 0.7], [4, 1.4]].forEach(([w, y]) => { T.add(turned([[0, y], [w, y], [w, y + 0.55], [w - 0.15, y + 0.7], [0, y + 0.7]], 72), blk); T.add(ring(w - 0.06, 0.07, TAU, 90), au, 0, y + 0.66, 0, H); });
    const C = T.part(0, 2.1, 0); C.add(turned([[0, 0], [2.5, 0], [2.5, 0.35], [2.2, 0.6], [0, 0.6]], 64), au);
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; C.add(limb([[Math.cos(a) * 2, 0.5, Math.sin(a) * 2, 0.5], [Math.cos(a) * 1.15, 3, Math.sin(a) * 1.15, 0.44], [Math.cos(a) * 0.62, 6, Math.sin(a) * 0.62, 0.36], [Math.cos(a) * 0.95, 8.3, Math.sin(a) * 0.95, 0.3]], { s: 20, n: 40 }), au); }
    C.add(lathe([[0, 0.6], [0.9, 0.7], [0.55, 3], [0.36, 6], [0.5, 8], [0, 8.1]], 40, 60), au);
    { const F = C.part(0, 10, 0); F.g.rotation.z = 0.42; const pr = []; for (let i = 0; i <= 28; i++) { const u = i / 28 * 2 - 1; pr.push([1.95 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.1)), 0.72), u * 3.25]); } F.add(turned(pr, 60), au, 0, 0, 0, 0, 0, H); for (const s of [-1, 1]) F.add(ring(1.32, 0.07, TAU, 60), K.white, s * 1.95, 0, 0, 0, H, 0); F.add(box(2.1, 0.12, 0.16, 0.04), K.white, 0, 1.96, 0); for (let i = 0; i < 5; i++) F.add(box(0.12, 0.14, 0.7, 0.04), K.white, -0.8 + i * 0.4, 1.97, 0); }
    g.add(T.done()); g.traverse((m) => { if (m.isMesh && m.material.isMeshStandardMaterial) m.castShadow = false; });

    // ---- the gold ring round midfield
    const word = String(o.label || 'CHAMPIONSHIP').toUpperCase(), rc = face(2048, 2048, (x, w) => { x.translate(w / 2, w / 2); const r1 = w * 0.49, r0 = w * 0.375; x.strokeStyle = '#e9b949'; x.lineWidth = 26; for (const q of [r1 - 10, r0 + 10]) { x.beginPath(); x.arc(0, 0, q, 0, TAU); x.stroke(); }
      x.font = 'italic 900 204px "Barlow Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd772'; const rm = (r0 + r1) / 2, put = (s, mid) => { const ws = [...s].map((c) => x.measureText(c).width + 9), tot = ws.reduce((a, b) => a + b, 0); let at = -tot / 2; [...s].forEach((c, i) => { x.save(); x.rotate(mid + (at + ws[i] / 2) / rm); x.translate(0, -rm); x.fillText(c, 0, 6); x.restore(); at += ws[i]; }); }; put(word, 0); put(word, Math.PI);
      for (const a of [H, -H]) { x.save(); x.rotate(a); x.translate(0, -rm); x.beginPath(); for (let i = 0; i < 10; i++) { const b = i / 10 * TAU - H, e = i % 2 ? 34 : 80; x[i ? 'lineTo' : 'moveTo'](Math.cos(b) * e, Math.sin(b) * e); } x.fill(); x.restore(); } });
    { const q = new THREE.PlaneGeometry(27, 27); q.rotateX(-H); const m = keep(new THREE.MeshStandardMaterial({ map: tex(rc), transparent: true, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = o.night ? 0.3 : 0; const p = new THREE.Mesh(q, m); p.position.y = FY + 0.06; p.renderOrder = 1; g.add(p); }

    // ---- banners down the face of the upper deck: the two teams' colors and gold, turn about
    const flag = (c) => tex(face(256, 512, (x, w, h) => { x.fillStyle = c; x.fillRect(0, 0, w, h); const q = x.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(255,255,255,.12)'); q.addColorStop(1, 'rgba(0,0,0,.42)'); x.fillStyle = q; x.fillRect(0, 0, w, h); x.strokeStyle = '#ffd772'; x.lineWidth = 12; x.strokeRect(14, 14, w - 28, h - 28); x.fillStyle = '#ffd772'; x.save(); x.translate(w / 2, 190); x.rotate(-0.5); x.beginPath(); x.ellipse(0, 0, 74, 44, 0, 0, TAU); x.fill(); x.restore(); x.beginPath(); x.moveTo(w / 2 - 12, 226); x.lineTo(w / 2 + 12, 226); x.lineTo(w / 2 + 44, 366); x.lineTo(w / 2 - 44, 366); x.fill(); x.fillRect(w / 2 - 66, 374, 132, 26); }));
    const cs = [o.home, new THREE.Color(0x14131a), o.away, new THREE.Color(0x14131a)].map((c) => '#' + c.getHexString()), nB = 20, bg = new THREE.PlaneGeometry(3.6, 6.4, 6, 1); { const p = bg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 1.7) * 0.12); bg.computeVertexNormals(); }
    cs.forEach((c, k) => { const m = keep(new THREE.MeshStandardMaterial({ map: flag(c), roughness: 0.8, side: THREE.DoubleSide })); m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = o.night ? 0.42 : 0.1; const q = new THREE.InstancedMesh(bg, m, nB / 4), e = new THREE.Object3D(); for (let j = 0; j < nB / 4; j++) { const a = (j * 4 + k + 0.5) / nB * TAU, [x, z] = ringXZ(a, 0.836); e.position.set(x, 0.158 * R, z); e.lookAt(0, 0.158 * R, 0); e.updateMatrix(); q.setMatrixAt(j, e.matrix); } q.frustumCulled = false; g.add(q); });
    // ---- gold along the rails
    const tr = keep(new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.55, roughness: 0.3, emissive: GOLD, emissiveIntensity: o.night ? 0.9 : 0.2 })); for (const [r, y, w] of [[0.669, 0.09, 0.2], [0.848, 0.2185, 0.3], [0.99, UP.y1 + 0.012, 0.42]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(R * r, w, 6, 220), tr); t.rotation.x = H; t.scale.y = OV; t.position.y = R * y; g.add(t); }
    // ---- gold dust, coming down round the trophy
    const nD = 260, dp = new Float32Array(nD * 3), dd = new Float32Array(nD), rr = X.rng(71); for (let i = 0; i < nD; i++) { const a = rr() * TAU, q = 2 + Math.sqrt(rr()) * 13; dp.set([Math.cos(a) * q, rr() * 26, Math.sin(a) * q], i * 3); dd[i] = rr(); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('s', new THREE.BufferAttribute(dd, 1)); const du = { t: { value: 0 }, k: { value: 0.35 + night * 0.55 } }, dust = new THREE.Points(dg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: du, vertexShader: 'attribute float s; uniform float t; varying float a; void main() { vec3 p = position; float y = mod(p.y - t * (.5 + s * .7), 26.); p.y = y; p.x += sin(t * .6 + s * 40.) * .6; a = smoothstep(0., 3., y) * smoothstep(26., 18., y) * (.6 + .4 * sin(t * 1.3 + s * 50.)); vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = clamp(150. * (.6 + s) / -mv.z, 1., 7.); gl_Position = projectionMatrix * mv; }', fragmentShader: 'uniform float k; varying float a; void main() { float l = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(1., .82, .42, a * k * smoothstep(1., .1, l)); }' })); dust.position.y = FY; dust.frustumCulled = false; g.add(dust);
    X.mats.forEach((m) => { if (!m.isMeshStandardMaterial || m.emissive.getHex()) return; m.envMapIntensity = m.metalness > 0.5 && o.night ? 1.8 : 1; m.emissive.copy(m.color); m.emissiveIntensity = (m.metalness > 0.5 ? 0.24 : 0.08) * (o.night ? 1 : 0.4); });

    const v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    return { g,
      tick(t, inside, quiet) {
        for (const [q, a, i] of up) { const lean = 0.2 + 0.2 * Math.sin(t * 0.22) + 0.07 * Math.sin(t * 0.31 + i * 0.8), tw = a + 0.5 * Math.sin(t * 0.13 + (i % 2) * Math.PI); v.set(Math.cos(tw) * Math.sin(lean), Math.cos(lean), Math.sin(tw) * Math.sin(lean) * OV).normalize(); q.quaternion.setFromUnitVectors(Y, v); q.material.uniforms.k.value = night * (0.5 - 0.14 * inside); }
        for (const [q, p, i] of spot) { const x = i ? Math.sin(t * (0.16 + i * 0.013) + i * 1.9) * 40 : 0, z = i ? Math.sin(t * (0.23 + i * 0.017) + i * 2.7) * 19 : 0; v.set(x, FY, z).sub(q.position); const l = v.length(); q.scale.set(1, l, 1); q.quaternion.setFromUnitVectors(Y, v.divideScalar(l)); q.material.uniforms.k.value = night * (0.3 - 0.1 * inside); p.position.set(x, FY + 0.07 + i * 0.004, z); p.scale.setScalar(i ? 8 : 15); }
        du.t.value = t; C.g.rotation.y = t * 0.16; dust.visible = quiet < 0.9;
      },
      free() { g.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); if (m.material) m.material.dispose(); }); X.mats.forEach((m) => m.dispose()); own.forEach((x) => x.dispose()); } };
  }
  window.DeskTitle = { build };
})();
