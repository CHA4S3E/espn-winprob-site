// desk-roar.js -- the people in the stadium, to listen to. A few hundred voices, each made from scratch (no recordings): they
// talk among themselves, cheer when something happens for them, groan when it doesn't, clap, and go quiet when it's tense.
// Heard from where the camera is: in the open when the stadium fills the picture, through a wall when there's a screen over it.
//
//   DeskRoar.wire({ ctx, out, room })   the desk's own mixing board (desk-music.js); makes the voices, away from the page's work
//   DeskRoar.hear({ near, out, energy, tense, gone, live })   where we are and how it's going, a couple of times a second
//   DeskRoar.react(kind, share)         cheer | td | win | lead | groan; share: how much of the house it's for (0 to 1)
//   DeskRoar.bake(seconds, events)      the same, for a film being made: a buffer to lay under its music
(function () {
  const SR = 32000, R = Math.random, rr = (a, b) => a + (b - a) * R(), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  // what a mouth does to a voice: where it rings, how sharply, how loud
  const MOUTH = { ah: [[730, 5, 1], [1150, 7, 0.62], [2550, 9, 0.24], [3400, 9, 0.1]], oh: [[480, 5, 1], [840, 7, 0.5], [2450, 9, 0.1]], eh: [[560, 6, 1], [1750, 9, 0.42], [2500, 9, 0.24]], oo: [[340, 5, 1], [780, 7, 0.35], [2300, 9, 0.06]], ay: [[640, 5, 1], [1500, 8, 0.5], [2600, 9, 0.28]] };
  const offline = (sec) => new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, Math.round(SR * sec), SR);
  // a knot of people: one place in the stands, one shape of mouth, whoever's in it
  function knot(c, mouth, pan, size, far) { const i = c.createGain(), o = c.createStereoPanner(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = far; o.pan.value = pan; for (const [f, q, g] of MOUTH[mouth]) { const b = c.createBiquadFilter(), k = c.createGain(); b.type = 'bandpass'; b.frequency.value = f * size; b.Q.value = q; k.gain.value = g; i.connect(b); b.connect(k); k.connect(lp); } lp.connect(o); o.connect(c.destination); return i; }
  function hiss(c, sec, f, q, env, pan = 0) { const n = Math.round(SR * sec), b = c.createBuffer(1, n, SR), d = b.getChannelData(0); let a = 0, z = 0; for (let i = 0; i < n; i++) { const w = R() * 2 - 1; a += (w - a) * 0.12; z += (w - z) * 0.55; d[i] = a * 1.7 + z * 0.35; } const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; p.pan.value = pan; env(g.gain); s.connect(bp); bp.connect(g); g.connect(p); p.connect(c.destination); s.start(); }
  const pitch = () => (R() < 0.62 ? rr(118, 215) : rr(210, 340));

  // everybody talking at once: no word ever clear
  async function murmur(sec = 14) {
    const X = 1.5, c = offline(sec + X), K = []; for (const m of ['ah', 'eh', 'oh', 'oo', 'ay']) for (const p of [-0.8, -0.25, 0.3, 0.85]) { const k = knot(c, m, p + rr(-0.12, 0.12), rr(0.84, 1.2), rr(1700, 3200)); /* (talk comes and goes, a corner of the stand at a time) */ for (let t = 0; t < sec + X; t += rr(0.7, 2)) k.gain.setTargetAtTime(rr(0.35, 1.5), t, 0.4); K.push(k); }
    for (let v = 0; v < 90; v++) { const f = pitch() * 0.86, o = c.createOscillator(), g = c.createGain(), k = rr(0.35, 1) ** 2; o.type = 'sawtooth'; g.gain.value = 0; let t = rr(0, 1.2), kn = K[Math.floor(R() * K.length)]; o.frequency.value = f; while (t < sec + X) { const said = rr(0.8, 2.6), end = Math.min(sec + X, t + said); while (t < end) { const s = rr(0.09, 0.24); o.frequency.setTargetAtTime(f * rr(0.86, 1.22), t, 0.04); g.gain.setTargetAtTime(k * rr(0.3, 1), t, 0.02); g.gain.setTargetAtTime(k * 0.08, t + s * 0.7, 0.03); t += s; } g.gain.setTargetAtTime(0, t, 0.05); t += rr(0.4, 3); } o.connect(g); g.connect(kn); o.start(); }
    hiss(c, sec + X, 620, 0.5, (g) => { g.value = 0.16; }, -0.3); hiss(c, sec + X, 520, 0.5, (g) => { g.value = 0.16; }, 0.35); return seamless(await c.startRendering(), sec, X);
  }
  // hands: each clap its own little crack, from its own seat
  function claps(ctx, sec = 9, rate = 420) {
    const X = 1, n = Math.round(SR * (sec + X)), b = ctx.createBuffer(2, n, SR), L = b.getChannelData(0), Q = b.getChannelData(1), kinds = Array.from({ length: 28 }, () => { const m = Math.round(SR * rr(0.008, 0.02)), f = rr(850, 2300) / SR * Math.PI * 2, d = new Float32Array(m), dk = rr(5, 9) / m; let x = 0, y = 0; const r2 = 0.86; for (let i = 0; i < m; i++) { const w = (R() * 2 - 1) * Math.exp(-i * dk); const z = w + 2 * r2 * Math.cos(f) * x - r2 * r2 * y; y = x; x = z; d[i] = z * 0.22; } return d; });
    const folk = Math.round(rate / 3.6); for (let p = 0; p < folk; p++) { const k = kinds[Math.floor(R() * kinds.length)], per = SR * rr(0.22, 0.34), a = rr(0.25, 1) ** 1.6, pan = R(), l = Math.cos(pan * 1.57) * a, q = Math.sin(pan * 1.57) * a; for (let t = R() * per; t < n; t += per * rr(0.93, 1.07)) { const s = Math.floor(t); for (let i = 0; i < k.length && s + i < n; i++) { L[s + i] += k[i] * l; Q[s + i] += k[i] * q; } } } return seamless(b, sec, X);
  }
  // the roar. sec: how long it takes to die away; high: how worked up
  async function roar(sec, high, mouths, whistles) {
    const c = offline(sec), K = []; for (const m of mouths) for (const p of [-0.9, -0.45, 0, 0.45, 0.9]) K.push(knot(c, m, clamp(p + rr(-0.15, 0.15), -1, 1), rr(0.82, 1.22), rr(2600, 5600)));
    for (let v = 0; v < 240; v++) { const f = pitch() * (1.12 + high * rr(0.1, 0.75)), o = c.createOscillator(), g = c.createGain(), t0 = 0.03 + Math.abs(rr(-1, 1) * rr(0, 1)) * 0.55, hold = sec * rr(0.18, 0.72), a = rr(0.3, 1) ** 1.5; o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.76, t0); o.frequency.linearRampToValueAtTime(f, t0 + rr(0.12, 0.4)); let t = t0 + 0.4; while (t < sec) { o.frequency.setTargetAtTime(f * rr(0.9, 1.08) * (1 - 0.2 * t / sec), t, 0.1); t += rr(0.15, 0.5); } g.gain.setValueAtTime(0, 0); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(a, t0 + rr(0.08, 0.3)); g.gain.setTargetAtTime(a * rr(0.45, 0.8), t0 + 0.6, 0.6); g.gain.setTargetAtTime(0, t0 + hold, sec * 0.13); o.connect(g); g.connect(K[Math.floor(R() * K.length)]); o.start(); }
    for (const [f, p, k] of [[780, -0.5, 1], [980, 0.5, 1], [2100, 0, 0.7]]) hiss(c, sec, f, 0.55, (g) => { g.setValueAtTime(0, 0); g.linearRampToValueAtTime(1.3 * k, 0.45); g.setTargetAtTime(0.85 * k, 0.8, 1); g.setTargetAtTime(0, sec * 0.45, sec * 0.16); }, p);
    for (let i = 0; i < whistles; i++) { const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), t = rr(0.5, sec * 0.6), f = rr(1900, 2900), d = rr(0.25, 0.6); o.frequency.setValueAtTime(f * 0.8, t); o.frequency.linearRampToValueAtTime(f, t + d * 0.4); o.frequency.linearRampToValueAtTime(f * 0.72, t + d); g.gain.setValueAtTime(0, 0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.05); g.gain.setTargetAtTime(0, t + d * 0.8, 0.04); p.pan.value = rr(-0.9, 0.9); o.connect(g); g.connect(p); p.connect(c.destination); o.start(t); o.stop(t + d + 0.4); }
    return c.startRendering();
  }
  async function groan(sec = 3) {
    const c = offline(sec), K = []; for (const m of ['oh', 'oh', 'ah', 'oo']) for (const p of [-0.8, 0, 0.8]) K.push(knot(c, m, p + rr(-0.15, 0.15), rr(0.92, 1.1), rr(1500, 2600)));
    for (let v = 0; v < 150; v++) { const f = pitch() * 1.05, o = c.createOscillator(), g = c.createGain(), t = rr(0.02, 0.4), d = rr(0.7, 1.6), a = rr(0.3, 1) ** 1.5; o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * rr(0.6, 0.76), t + d); g.gain.setValueAtTime(0, 0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.14); g.gain.setTargetAtTime(0, t + d * 0.65, 0.2); o.connect(g); g.connect(K[Math.floor(R() * K.length)]); o.start(); }
    hiss(c, sec, 520, 0.6, (g) => { g.setValueAtTime(0, 0); g.linearRampToValueAtTime(0.6, 0.35); g.setTargetAtTime(0, 0.9, 0.45); }); return c.startRendering();
  }
  // a loop with no seam: its end laid over its beginning
  function seamless(b, sec, x) { const n = Math.round(SR * sec), m = Math.round(SR * x), o = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: SR }); for (let c = 0; c < 2; c++) { const s = b.getChannelData(c), d = o.getChannelData(c); for (let i = 0; i < n; i++) d[i] = i < m ? s[i] * Math.sqrt(i / m) + s[n + i] * Math.sqrt(1 - i / m) : s[i]; } return o; }
  // every one of them as loud as it should be, whatever came out. (rms: over its loudest second)
  function level(b, rms) { let top = 0, pk = 0; const n = b.length, w = Math.min(n, SR); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let e = 0; for (let i = 0; i < n; i++) { const q = d[i] * d[i]; e += q; if (i >= w) e -= d[i - w] * d[i - w]; if (i >= w - 1 && e > top) top = e; if (q > pk) pk = q; } } const k = Math.min(rms / Math.sqrt(top / w || 1), 0.95 / Math.sqrt(pk || 1)); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] *= k; } return b; }

  let made = null; const breath = () => new Promise((r) => setTimeout(r, 60));
  function voices() { return made || (made = (async () => { const o = {}; o.talk = level(await murmur(), 0.1); await breath(); o.clap = level(claps({ createBuffer: (c, n, s) => new AudioBuffer({ length: n, numberOfChannels: c, sampleRate: s }) }), 0.1); await breath(); o.cheer = [level(await roar(4.5, 0.35, ['ah', 'ay'], 1), 0.2)]; await breath(); o.cheer.push(level(await roar(4.8, 0.45, ['ah', 'eh', 'ay'], 2), 0.2)); await breath(); o.big = level(await roar(9, 0.8, ['ah', 'ah', 'ay'], 6), 0.24); await breath(); o.groan = level(await groan(), 0.2); return o; })().catch((e) => { made = null; throw e; })); }

  // how loud each thing is, beside the band (which sits near 0.1)
  const LOUD = { talk: 0.62, clap: 0.34, cheer: 0.62, td: 0.82, win: 0.95, lead: 0.8, groan: 0.5 };
  function board(c, out, room) {
    const wall = c.createBiquadFilter(), bus = c.createGain(), slap = c.createDelay(0.5), sg = c.createGain(), slp = c.createBiquadFilter(); wall.type = 'lowpass'; wall.frequency.value = 700; wall.Q.value = 0.3; bus.gain.value = 1; slap.delayTime.value = 0.17; sg.gain.value = 0.22; slp.type = 'lowpass'; slp.frequency.value = 1500;
    bus.connect(wall); wall.connect(out); bus.connect(slap); slap.connect(slp); slp.connect(sg); sg.connect(wall); if (room) { const s = c.createGain(); s.gain.value = 0.3; wall.connect(s); s.connect(room); } return { c, wall, bus };
  }
  function shout(B, V, kind, share, at, near) {
    const c = B.c, big = kind === 'td' || kind === 'win', buf = kind === 'groan' ? V.groan : big ? V.big : V.cheer[Math.floor(R() * V.cheer.length)], s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.playbackRate.value = rr(0.96, 1.05); g.gain.value = LOUD[kind] * (0.45 + 0.55 * clamp(share)) * near; s.connect(g); g.connect(B.bus); s.start(at); s.onended = () => { s.disconnect(); g.disconnect(); };
    if (kind === 'win') for (const [d, k] of [[3.6, 0.55], [7.4, 0.42]]) { const s2 = c.createBufferSource(), g2 = c.createGain(); s2.buffer = V.cheer[d > 5 ? 0 : 1]; g2.gain.value = LOUD.cheer * k * near; s2.connect(g2); g2.connect(B.bus); s2.start(at + d); s2.onended = () => { s2.disconnect(); g2.disconnect(); }; } // (it comes back in waves)
    if (kind !== 'groan' && share < 0.62 && share > 0 && kind !== 'win') { const s3 = c.createBufferSource(), g3 = c.createGain(); s3.buffer = V.groan; g3.gain.value = LOUD.groan * (1 - share) * 0.7 * near; s3.connect(g3); g3.connect(B.bus); s3.start(at + 0.15); s3.onended = () => { s3.disconnect(); g3.disconnect(); }; } // (and the ones it happened to)
  }

  let B = null, V = null, talk = null, clap = null, last = {}, at = 0, warm = 0;
  async function wire({ ctx, out, room }) {
    if (B && B.c === ctx) return; const v = await voices(); if (B && B.c === ctx) return; V = v; B = board(ctx, out, room); const loop = (b) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(B.bus); s.start(0, R() * b.duration); return g.gain; }; talk = loop(V.talk); clap = loop(V.clap);
  }
  // (near: how much of the picture is the stadium. With a screen over it the place goes on, faintly, on the other side of a wall)
  function hear(o) {
    last = o; if (!B) return; const c = B.c, t = c.currentTime, near = clamp(o.near), full = 1 - clamp(o.gone || 0), base = o.on ? (o.live ? 0.55 + 0.45 * clamp(o.energy) : 0.42) * (0.13 + 0.87 * near) * (o.out ? 0.5 : 1) * (0.35 + 0.65 * full) * (o.tense ? 0.4 : 1) : 0; warm *= 0.86;
    talk.setTargetAtTime(LOUD.talk * base * (1 + 0.6 * warm), t, o.tense ? 1.6 : 0.8); clap.setTargetAtTime(LOUD.clap * base * clamp((o.live ? o.energy - 0.45 : 0) * 1.1 + warm), t, 0.7); B.wall.frequency.setTargetAtTime(o.on ? 420 * Math.pow(o.out ? 5 : 26, near) : 400, t, 0.4);
  }
  function react(kind, share = 1) { if (!B || !last.on || !LOUD[kind]) return; const t = B.c.currentTime, near = 0.16 + 0.84 * clamp(last.near); if (t - at < 1.2 && kind !== 'win' && kind !== 'td') return; at = t; warm = Math.max(warm, kind === 'groan' ? 0 : kind === 'win' ? 1 : kind === 'td' ? 0.8 : 0.45); shout(B, V, kind, share, t + 0.12, near); }
  async function bake(sec, ev) {
    const v = await voices(), c = new OfflineAudioContext(2, Math.ceil(48000 * sec), 48000), q = board(c, c.destination, null); q.wall.frequency.value = 9000; const s = c.createBufferSource(), g = c.createGain(); s.buffer = v.talk; s.loop = true; g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(LOUD.talk * 0.4, 1); g.gain.setTargetAtTime(0, Math.max(1.1, sec - 1.6), 0.45); s.connect(g); g.connect(q.bus); s.start(); let was = -9; for (const e of ev) { if (e.k !== 'win' && e.k !== 'td' && e.t - was < 1.2 || !LOUD[e.k]) continue; was = e.t; shout(q, v, e.k, e.share, e.t, 1); } return c.startRendering();
  }
  window.DeskRoar = { wire, hear, react, bake, _voices: voices };
})();
