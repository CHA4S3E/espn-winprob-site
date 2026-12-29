// desk-synth.js -- the instruments of the News Desk's band, built from math (no audio files).
//
// Every voice is worked out once per pitch and handed to desk-music.js as a short recording, which it then
// just plays back: far richer than live oscillators, and much lighter while the show is running.
// It normally runs in a background worker, so building an instrument never makes the picture stutter:
//   postMessage({ id, name, midi, rr })  ->  { id, sr, ch: [Float32Array..], loop: [from, to] | null }
// In a page it's window.DeskSynth.make(name, midi, rr).
(function (G) {
  'use strict';
  const TAU = Math.PI * 2, hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let seed = 1; const srand = (s) => { seed = (s >>> 0) || 1; }, rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; }, nz = () => rnd() * 2 - 1;
  const buf = (sec, sr) => new Float32Array(Math.round(sec * sr));

  // ---- building blocks
  function biquad(x, sr, type, f, q = 0.707, db = 0) {
    const w = TAU * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), a = Math.sin(w) / (2 * q); let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
    else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
    else if (type === 'bp') { b0 = a; b1 = 0; b2 = -a; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
    else { const A = Math.pow(10, db / 40); b0 = 1 + a * A; b1 = -2 * c; b2 = 1 - a * A; a0 = 1 + a / A; a1 = -2 * c; a2 = 1 - a / A; }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
    return x;
  }
  // a ringing partial: freq, level, time to fall 60 dB
  function ring(out, sr, f, amp, t60, phase = 0, at = 0) {
    if (f > sr * 0.45 || amp < 1e-5) return;
    const r = Math.pow(10, -3 / (t60 * sr)), c = Math.cos(TAU * f / sr) * r, s = Math.sin(TAU * f / sr) * r;
    let re = Math.cos(phase) * amp, im = Math.sin(phase) * amp;
    for (let i = at | 0; i < out.length; i++) { out[i] += im; const n = re * c - im * s; im = re * s + im * c; re = n; }
  }
  const blep = (t, dt) => (t < dt ? (t /= dt, t + t - t * t - 1) : t > 1 - dt ? (t = (t - 1) / dt, t * t + t + t + 1) : 0);
  // a smooth sawtooth (or pulse) whose pitch can move: cents(time) bends it
  function saw(out, sr, f, amp, cents, pulse) {
    let p = rnd(), dt = f / sr;
    for (let i = 0; i < out.length; i++) {
      if (cents && i % 32 === 0) dt = f * (1 + cents(i / sr) * 0.00057779) / sr;
      let y = 2 * p - 1 - blep(p, dt);
      if (pulse) { let q = p + pulse; if (q >= 1) q -= 1; y -= 2 * q - 1 - blep(q, dt); }
      out[i] += y * amp; p += dt; if (p >= 1) p -= 1;
    }
  }
  function env(x, sr, f) { for (let i = 0; i < x.length; i++) x[i] *= f(i / sr); return x; }
  function fade(x, sr, sec) { const n = Math.min(x.length, Math.round(sec * sr)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; }
  const drive = (x, k) => { const n = Math.tanh(k); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k) / n; return x; };
  function peak(chs) { let p = 0; for (const c of chs) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > p) p = v; } return p || 1; }
  // same loudness for every note of every instrument (its loudest eighth of a second), so the mixer decides the balance
  function level(chs, sr, target) {
    const w = Math.max(1, Math.round(sr * 0.12)); let best = 0;
    for (let s = 0; s < chs[0].length; s += w >> 1) { let e = 0, n = 0; for (const c of chs) for (let i = s; i < Math.min(c.length, s + w); i++) { e += c[i] * c[i]; n++; } if (n >= w * chs.length * 0.5 && e / n > best) best = e / n; }
    const g = Math.min(target / Math.sqrt(best || 1), 0.95 / peak(chs)); for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= g; return chs;
  }
  // make the held part of a note repeat without a seam: its end is blended into what comes before its start
  function loopIt(chs, sr, from, to, x = 0.35) {
    const a = Math.round(from * sr), b = Math.round(to * sr), n = Math.round(x * sr);
    for (const c of chs) for (let i = 0; i < n; i++) { const k = i / n; c[b - n + i] = c[b - n + i] * Math.cos(k * Math.PI / 2) + c[a - n + i] * Math.sin(k * Math.PI / 2); }
    return { ch: chs.map((c) => c.slice(0, b + 2)), loop: [a / sr, b / sr] };
  }

  // ---- struck and plucked
  function piano(m, sr, soft) {
    const f = hz(m), out = buf(soft ? 2.6 : 3.4, sr), B = 0.00035 * Math.pow(2, (m - 60) / 14), T = Math.min(14, 9 * Math.pow(2, -(m - 48) / 15)), cut = soft ? 900 + f : 2600 + f * 2.2;
    for (let n = 1; n <= 30; n++) {
      const fn = n * f * Math.sqrt(1 + B * n * n); if (fn > sr * 0.43) break;
      const a = Math.pow(n, -0.75) * Math.exp(-fn / cut) * (0.25 + Math.abs(Math.sin(Math.PI * n / 7.5))), t = T / (1 + 0.32 * (n - 1));
      ring(out, sr, fn * 0.99985, a * 0.62, t * 0.35, rnd()); ring(out, sr, fn * 1.0002, a * 0.38, t, rnd() + 0.4);
    }
    const k = buf(0.05, sr); for (let i = 0; i < k.length; i++) k[i] = nz() * Math.exp(-i / sr / 0.007); biquad(k, sr, 'lp', soft ? 500 : 1400); const pk = peak([out]); for (let i = 0; i < k.length; i++) out[i] += k[i] * pk * (soft ? 0.35 : 0.3);
    return fade(env(out, sr, (t) => Math.min(1, t / (soft ? 0.006 : 0.0015))), sr, 0.5);
  }
  function epiano(m, sr) {
    const f = hz(m), out = buf(3, sr), w = TAU * f / sr, dk = 1.1 * Math.pow(2, -(m - 60) / 24);
    for (let i = 0; i < out.length; i++) { const t = i / sr, I = (0.35 + 1.15 * Math.exp(-t / 0.22)) * Math.exp(-t / 1.4) * Math.min(1, 300 / f + 0.25); const y = Math.sin(w * i + I * Math.sin(w * i)) + 0.25 * Math.sin(w * 2 * i) * Math.exp(-t / 0.5); out[i] = Math.min(1, t / 0.002) * Math.exp(-t / dk) * (y + 0.18 * y * y); }
    ring(out, sr, f * 7.1, 0.16, 0.35); return fade(biquad(biquad(out, sr, 'hp', 40), sr, 'lp', 5200), sr, 0.4);
  }
  // a plucked string: a burst of noise travelling round a loop the length of the note
  function pluck(m, sr, o) {
    const f = hz(m), out = buf(o.sec, sr), b = o.damp, N = sr / f - b, L = Math.floor(N - 0.3), fr = N - L, ap = (1 - fr) / (1 + fr), g = Math.pow(10, -3 / (f * o.t60)), line = new Float32Array(L);
    for (let i = 0; i < L; i++) line[i] = nz(); const lp = 1 - Math.exp(-TAU * o.bright / sr); let y = 0;
    for (let r = 0; r < 2; r++) for (let i = 0; i < L; i++) { y += (line[i] - y) * lp; line[i] = y; }
    let mean = 0; for (const v of line) mean += v; mean /= L; for (let i = 0; i < L; i++) line[i] -= mean;
    const pp = Math.max(1, Math.round(L * o.pick)), ex = line.slice(); for (let i = 0; i < L; i++) line[i] = ex[i] - 0.9 * ex[(i - pp + L) % L]; // (where along the string it's picked)
    let p = 0, last = 0, x1 = 0, y1 = 0;
    for (let i = 0; i < out.length; i++) { const v = line[p]; out[i] = v; const fl = ((1 - b) * v + b * last) * g; last = v; const a = ap * fl + x1 - ap * y1; x1 = fl; y1 = a; line[p] = a; if (++p === L) p = 0; }
    for (const [bf, q, db] of o.body || []) biquad(out, sr, 'pk', bf, q, db);
    if (o.drive) { const k = 0.8 / peak([out]); for (let i = 0; i < out.length; i++) out[i] *= k; drive(out, o.drive); }
    if (o.lp) biquad(out, sr, 'lp', o.lp);
    biquad(out, sr, 'hp', Math.max(30, f * 0.6));
    return fade(env(out, sr, (t) => Math.min(1, t / 0.0012)), sr, Math.min(0.4, o.sec * 0.3));
  }
  function modal(m, sr, sec, modes, click, trem) {
    const f = hz(m), out = buf(sec, sr); for (const [r, a, t] of modes) ring(out, sr, f * r, a, t * Math.pow(2, -(m - 72) / 30));
    if (click) for (let i = 0; i < sr * 0.02; i++) out[i] += nz() * click * Math.exp(-i / sr / 0.003);
    return fade(env(out, sr, (t) => Math.min(1, t / 0.0012) * (trem ? 1 - trem * (0.5 - 0.5 * Math.cos(TAU * 5.2 * t)) : 1)), sr, sec * 0.3);
  }

  // ---- held: several players slightly apart in tune, time and place
  function section(m, sr, o) {
    const f = hz(m), sec = 3.6, L = buf(sec, sr), R = buf(sec, sr), n = o.n;
    for (let v = 0; v < n; v++) {
      const one = buf(sec, sr), off = n > 1 ? (v / (n - 1) * 2 - 1) * o.spread : 0, rate = (o.rate || 5.4) + nz() * 0.5, ph = rnd() * TAU, dr = 0.6 + rnd(), late = o.late ? rnd() * o.late : 0, from = o.vibAt || 0;
      saw(one, sr, f, 1 / Math.sqrt(n), (t) => off + nz() * 0.6 + 3 * Math.sin(dr * t + ph) * (n > 1 ? 1 : 0.4) + o.vib * Math.min(1, Math.max(0, (t - from) / 0.5)) * Math.sin(TAU * rate * t + ph) + (o.scoop || 0) * Math.exp(-t / 0.035), o.pulse);
      const pan = n > 1 ? ((v * 0.618) % 1) * 2 - 1 : 0, w = o.wide == null ? 0.75 : o.wide, gl = Math.cos((pan * w + 1) * Math.PI / 4), gr = Math.sin((pan * w + 1) * Math.PI / 4);
      for (let i = 0; i < one.length; i++) { const e = Math.min(1, Math.max(0, (i / sr - late) / o.atk)), y = one[i] * e * (2 - e); L[i] += y * gl; R[i] += y * gr; }
    }
    for (const x of [L, R]) {
      if (o.open) { // brass: the sound opens up as the note speaks
        let a = 0, b = 0, c = 0; const hi = Math.min(sr * 0.4, o.cut + f * 1.6); for (let i = 0; i < x.length; i++) { const t = i / sr, k = 1 - Math.exp(-TAU * (hi * (0.18 + 0.82 * Math.min(1, t / o.open)) * (0.72 + 0.28 * Math.exp(-t / 0.35))) / sr); a += (x[i] - a) * k; b += (a - b) * k; c += (b - c) * k; x[i] = c * 0.7 + b * 0.3; }
      } else biquad(x, sr, 'lp', Math.min(sr * 0.42, o.cut + f * (o.track == null ? 1.2 : o.track)), 0.6);
      for (const [bf, q, db] of o.body || []) biquad(x, sr, 'pk', bf, q, db);
      if (o.formants) { const src = x.slice(); x.fill(0); for (const [bf, q, a] of o.formants) { const y = biquad(src.slice(), sr, 'bp', bf, q); for (let i = 0; i < x.length; i++) x[i] += y[i] * a; } }
      biquad(x, sr, 'hp', Math.max(50, f * 0.7));
      if (o.air) { const y = buf(sec, sr); for (let i = 0; i < y.length; i++) y[i] = nz(); biquad(y, sr, 'bp', o.airAt || 3000, 0.8); const p = peak([x]); for (let i = 0; i < x.length; i++) x[i] += y[i] * p * o.air * Math.min(1, i / sr / o.atk); }
    }
    return loopIt([L, R], sr, 1.5, 3.4, 0.5);
  }
  function pipe(m, sr, o) { // flute, clarinet, whistle: a few clean harmonics, breath, and vibrato that arrives late
    const f = hz(m), sec = 3.4, x = buf(sec, sr), h = o.h.filter((_, k) => f * (k + 1) < sr * 0.42); let p = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / sr, v = Math.min(1, Math.max(0, (t - 0.25) / 0.5)), vib = v * Math.sin(TAU * o.rate * t); p += f * (1 + (vib * o.vib - o.scoop * Math.exp(-t / 0.03)) * 0.00057779) / sr;
      let y = 0; for (let k = 0; k < h.length; k++) if (h[k]) y += h[k] * Math.sin(TAU * p * (k + 1)) * (k ? Math.min(1, t / 0.09) : 1);
      const e = Math.min(1, t / o.atk); x[i] = y * e * (2 - e) * (1 + vib * o.trem);
    }
    const b = buf(sec, sr); for (let i = 0; i < b.length; i++) b[i] = nz(); biquad(b, sr, 'bp', Math.min(f * 2, 6000), 1.2);
    for (let i = 0; i < x.length; i++) x[i] += b[i] * (o.breath + 3 * o.breath * Math.exp(-i / sr / 0.04)) * Math.min(1, i / sr / 0.01);
    // (loop a whole number of vibrato turns, or the wobble would jump)
    const to = 1.4 + Math.round(1.8 * o.rate) / o.rate; return loopIt([x], sr, 1.4, to, 0.12);
  }
  function organ(m, sr) {
    const f = hz(m), sec = 3.2, L = buf(sec, sr), R = buf(sec, sr), bars = [[0.5, 0.7], [1, 1], [1.5, 0.35], [2, 0.6], [3, 0.3], [4, 0.22], [6, 0.08]].filter(([r]) => f * r < sr * 0.42), rate = 1.25;
    for (const [r, a] of bars) { const ph = rnd() * TAU; for (let i = 0; i < L.length; i++) { const t = i / sr, s = Math.sin(TAU * rate * t), y = a * Math.sin(TAU * f * r * t + ph + s * 0.35 * Math.sqrt(r)); L[i] += y * (1 + 0.16 * s); R[i] += y * (1 - 0.16 * s); } }
    for (const x of [L, R]) { const k = 0.5 / peak([x]); for (let i = 0; i < x.length; i++) x[i] *= k * Math.min(1, i / sr / 0.012); drive(x, 1.3); biquad(x, sr, 'lp', 4200); }
    return loopIt([L, R], sr, 1.0, 1.0 + 2 / rate, 0.08);
  }
  function glass(m, sr) {
    const f = hz(m), sec = 3.6, L = buf(sec, sr), R = buf(sec, sr);
    for (const [x, d] of [[L, -4], [R, 4]]) for (const [r, a] of [[1, 1], [2, 0.32], [3, 0.12], [4, 0.07]]) for (const dd of [-3, 3]) { const ph = rnd() * TAU, fr = f * r * (1 + (d + dd) * 0.00057779), rt = 0.3 + rnd() * 0.4; if (fr < sr * 0.42) for (let i = 0; i < x.length; i++) x[i] += a * Math.sin(TAU * fr * i / sr + ph) * (0.8 + 0.2 * Math.sin(TAU * rt * i / sr + ph)); }
    for (const x of [L, R]) env(x, sr, (t) => Math.min(1, t / 0.5)); return loopIt([L, R], sr, 1.5, 3.4, 0.6);
  }
  function synth(m, sr, o) { // filter-swept synth plucks and basses
    const f = hz(m), x = buf(o.sec, sr); for (const d of o.det) saw(x, sr, f * (1 + d * 0.00057779), 1 / o.det.length); if (o.sq) saw(x, sr, f * (o.sub || 1), o.sq, null, 0.5);
    let a = 0, b = 0, c = 0, d = 0; for (let i = 0; i < x.length; i++) { const t = i / sr, k = 1 - Math.exp(-TAU * Math.min(sr * 0.4, o.lo + f * 1.5 + o.hi * Math.exp(-t / o.fd)) / sr); a += (x[i] - a + 0.25 * (a - d)) * k; b += (a - b) * k; c += (b - c) * k; d = c; x[i] = c; }
    if (o.sine) ring(x, sr, f, o.sine, 6); if (o.drive) { const k = 0.7 / peak([x]); for (let i = 0; i < x.length; i++) x[i] *= k; drive(x, o.drive); }
    return fade(env(x, sr, (t) => Math.min(1, t / 0.003) * Math.exp(-t / o.dk)), sr, o.sec * 0.25);
  }

  // ---- drums
  const burst = (sec, sr, dk, atk = 0.0008) => { const x = buf(sec, sr); for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] = nz() * Math.exp(-t / dk) * Math.min(1, t / atk); } return x; };
  const mix = (a, b, g) => { for (let i = 0; i < Math.min(a.length, b.length); i++) a[i] += b[i] * g; return a; };
  function thump(sec, sr, f0, f1, fd, dk) { const x = buf(sec, sr); let p = 0; for (let i = 0; i < x.length; i++) { const t = i / sr; p += (f1 + (f0 - f1) * Math.exp(-t / fd)) / sr; x[i] = Math.sin(TAU * p) * Math.exp(-t / dk) * Math.min(1, t / 0.0015); } return x; }
  function metal(sec, sr, dk, base, lo) { // cymbals: a clang of unrelated tones plus hiss
    const x = buf(sec, sr); for (const r of [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523, 2.71, 3.17]) { const f = base * r * (1 + nz() * 0.01); let p = rnd(); for (let i = 0; i < x.length; i++) { p += f / sr; if (p > 1) p -= 1; x[i] += p < 0.5 ? 0.12 : -0.12; } }
    for (let i = 0; i < x.length; i++) x[i] += nz() * 0.5; biquad(x, sr, 'hp', lo); biquad(x, sr, 'hp', lo * 0.8); return env(x, sr, (t) => Math.min(1, t / 0.001) * (0.55 * Math.exp(-t / dk) + 0.45 * Math.exp(-t / (dk * 0.25))));
  }
  const DRUM = {
    kick(sr) { const x = thump(0.42, sr, 210, 48, 0.022, 0.13); mix(x, biquad(burst(0.03, sr, 0.004), sr, 'bp', 3200, 0.7), 0.5); mix(x, biquad(burst(0.09, sr, 0.02), sr, 'lp', 400), 0.5); return drive(x, 1.7); },
    kicks(sr) { const x = thump(0.4, sr, 130, 50, 0.025, 0.12); mix(x, biquad(burst(0.05, sr, 0.01), sr, 'lp', 700), 0.5); return biquad(drive(x, 1.2), sr, 'lp', 1800); },
    snare(sr) { const x = buf(0.36, sr); ring(x, sr, 188, 0.75, 0.2); ring(x, sr, 331, 0.4, 0.13); ring(x, sr, 512, 0.16, 0.09); const w = burst(0.36, sr, 0.075); biquad(w, sr, 'hp', 1100); biquad(w, sr, 'pk', 4200, 0.8, 5); mix(x, w, 0.62); mix(x, biquad(burst(0.02, sr, 0.003), sr, 'hp', 2500), 0.7); return drive(x, 1.4); },
    snarel(sr) { const x = buf(0.3, sr); ring(x, sr, 205, 0.7, 0.17); ring(x, sr, 372, 0.3, 0.1); const w = burst(0.3, sr, 0.055); biquad(w, sr, 'bp', 2600, 0.5); mix(x, w, 1.1); return biquad(drive(x, 1.5), sr, 'lp', 5200); },
    brush(sr) { const w = buf(0.3, sr); for (let i = 0; i < w.length; i++) { const t = i / sr; w[i] = nz() * Math.min(1, t / 0.018) * Math.exp(-t / 0.07); } biquad(w, sr, 'bp', 3400, 0.5); ring(w, sr, 215, 0.12, 0.1); return w; },
    rim(sr) { const x = buf(0.14, sr); ring(x, sr, 480, 0.7, 0.05); ring(x, sr, 1720, 0.6, 0.045); ring(x, sr, 2650, 0.25, 0.03); return mix(x, biquad(burst(0.03, sr, 0.004), sr, 'bp', 3000, 1), 0.6); },
    clap(sr) { const x = buf(0.34, sr); for (const [at, g, dk] of [[0, 0.7, 0.005], [0.011, 0.8, 0.005], [0.021, 0.7, 0.006], [0.031, 1, 0.07]]) { const o = Math.round((at + nz() * 0.001) * sr), b = burst(0.3, sr, dk); for (let i = 0; i < b.length && i + o < x.length; i++) if (i + o >= 0) x[i + o] += b[i] * g; } biquad(x, sr, 'bp', 1500, 0.7); return x; },
    snap(sr) { const x = biquad(burst(0.16, sr, 0.018), sr, 'bp', 2300, 2.2); return mix(x, biquad(burst(0.16, sr, 0.05), sr, 'bp', 1600, 1), 0.3); },
    hat(sr) { return metal(0.09, sr, 0.022, 540, 7200); }, hato(sr) { return fade(metal(0.55, sr, 0.17, 520, 6600), sr, 0.1); },
    ride(sr) { const x = metal(1.3, sr, 0.42, 430, 4200); for (const f of [3140, 4210, 5630]) ring(x, sr, f, 0.05, 1.1); return fade(x, sr, 0.3); },
    crash(sr) { const x = metal(2.6, sr, 0.75, 390, 2600); return fade(x, sr, 0.7); },
    shaker(sr) { const x = buf(0.1, sr); for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] = nz() * (rnd() < 0.5 ? 1 : 0.3) * Math.min(1, t / 0.014) * Math.exp(-Math.max(0, t - 0.014) / 0.02); } return biquad(biquad(x, sr, 'bp', 6800, 0.8), sr, 'hp', 3500); },
    tamb(sr) { const x = biquad(burst(0.22, sr, 0.03), sr, 'hp', 6500); for (const f of [5400, 6900, 8300, 9700]) ring(x, sr, f * (1 + nz() * 0.02), 0.09, 0.25); return x; },
    // sleigh bells: a strap of little jingles, none of them quite together
    sleigh(sr) { const x = buf(0.42, sr); for (let k = 0; k < 9; k++) { const o = Math.round((0.004 + rnd() * 0.034) * sr), y = buf(0.36, sr), f = 4300 + rnd() * 4600; ring(y, sr, f, 0.2, 0.075 + rnd() * 0.06); ring(y, sr, f * 1.53, 0.1, 0.05); for (let i = 0; i < y.length && i + o < x.length; i++) x[i + o] += y[i]; } return fade(biquad(mix(x, biquad(burst(0.42, sr, 0.03), sr, 'hp', 7000), 0.25), sr, 'hp', 3200), sr, 0.08); },
    tomh(sr) { return tom(sr, 168); }, tomm(sr) { return tom(sr, 124); }, toml(sr) { return tom(sr, 86); },
    taiko(sr) { const x = thump(1.1, sr, 120, 58, 0.04, 0.3); ring(x, sr, 148, 0.25, 0.4); mix(x, biquad(burst(0.2, sr, 0.03), sr, 'lp', 900), 0.8); return fade(drive(x, 1.5), sr, 0.3); },
    boom(sr) { const x = thump(2.2, sr, 95, 33, 0.09, 0.62); mix(x, biquad(burst(1.5, sr, 0.28), sr, 'lp', 260), 1.1); return fade(drive(x, 1.6), sr, 0.6); },
    swell(sr) { const x = metal(2, sr, 9, 400, 2400); return fade(env(x, sr, (t) => Math.pow(t / 2, 2.6)), sr, 0.03); },
    // the graphics' own sounds: Branford's is a blade of steel, Family's a little wooden pop
    shing(sr) { const x = buf(1.1, sr); for (const [f, a, t] of [[1180, 0.5, 0.14], [1865, 0.5, 0.2], [2790, 0.4, 0.24], [3920, 0.24, 0.22], [5240, 0.12, 0.16]]) { ring(x, sr, f * 0.997, a * 0.5, t); ring(x, sr, f * 1.004, a * 0.5, t * 1.15); } mix(x, biquad(burst(0.3, sr, 0.04), sr, 'bp', 3400, 0.8), 0.3); const n = Math.round(sr * 0.012); for (let i = 0; i < n; i++) x[i] *= i / n; return x; },
    pop(sr) { const n = Math.round(sr * 0.16), x = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += Math.PI * 2 * (260 + 420 * Math.min(1, t / 0.035)) / sr; x[i] = Math.sin(p) * Math.exp(-t / 0.028) * Math.min(1, t / 0.002); } return mix(x, biquad(burst(0.1, sr, 0.006), sr, 'bp', 1500, 1.4), 0.25); },
    whoosh(sr) { return sweep(sr, 260, 5200); }, whooshd(sr) { return sweep(sr, 4600, 240); },
    roll(sr) { const x = buf(2, sr); for (let k = 0; k < 44; k++) { const o = Math.round((k / 22 + nz() * 0.004) * sr), b = burst(0.16, sr, 0.045), g = 0.12 + 0.88 * Math.pow(k / 44, 1.7); for (let i = 0; i < b.length; i++) if (i + o >= 0 && i + o < x.length) x[i + o] += b[i] * g * (0.85 + rnd() * 0.3); } biquad(x, sr, 'hp', 420); biquad(x, sr, 'pk', 3200, 0.8, 4); return fade(x, sr, 0.03); },
  };
  function tom(sr, f) { const x = thump(0.7, sr, f * 1.7, f, 0.035, 0.17); ring(x, sr, f * 1.6, 0.18, 0.2); mix(x, biquad(burst(0.05, sr, 0.007), sr, 'bp', 2400, 0.6), 0.45); return fade(drive(x, 1.3), sr, 0.15); }
  function sweep(sr, a, b) { const L = 1; const x = buf(L, sr); let lo = 0, bp = 0; for (let i = 0; i < x.length; i++) { const t = i / sr / L, f = 2 * Math.sin(Math.PI * Math.min(0.16, a * Math.pow(b / a, t) / sr)); const hp = nz() - lo - 0.45 * bp; bp += f * hp; lo += f * bp; x[i] = bp * Math.pow(Math.sin(Math.PI * Math.pow(t, 1.35)), 1.6); } return x; }

  const S = 32000, LO = 24000, HI = 44100;
  const VOICES = {
    piano: [S, (m, s) => piano(m, s)], felt: [LO, (m, s) => piano(m, s, true)], epiano: [LO, epiano],
    nylon: [S, (m, s) => pluck(m, s, { sec: 2.4, t60: 2.6, damp: 0.42, bright: 2600, pick: 0.28, body: [[110, 1.2, 3], [230, 1.6, 4], [420, 2, 2]] })],
    steel: [S, (m, s) => pluck(m, s, { sec: 2.6, t60: 3.6, damp: 0.2, bright: 6000, pick: 0.17, body: [[105, 1.3, 3], [210, 1.5, 3], [2800, 0.8, 3]] })],
    clean: [S, (m, s) => pluck(m, s, { sec: 2.8, t60: 4, damp: 0.24, bright: 5200, pick: 0.13, drive: 1.1, lp: 4800 })],
    muted: [S, (m, s) => pluck(m, s, { sec: 0.5, t60: 0.32, damp: 0.45, bright: 3600, pick: 0.12, drive: 1.6, lp: 3800 })],
    clav: [S, (m, s) => pluck(m, s, { sec: 0.9, t60: 1.1, damp: 0.12, bright: 9000, pick: 0.07, drive: 1.9, lp: 5200, body: [[1500, 1, 4]] })],
    uke: [S, (m, s) => pluck(m, s, { sec: 1.2, t60: 0.95, damp: 0.34, bright: 4200, pick: 0.24, body: [[330, 1.4, 4], [560, 1.6, 3]] })],
    harp: [S, (m, s) => pluck(m, s, { sec: 2.4, t60: 2.4, damp: 0.38, bright: 3000, pick: 0.42, body: [[250, 1, 2]] })],
    pizz: [S, (m, s) => pluck(m, s, { sec: 0.7, t60: 0.5, damp: 0.48, bright: 2600, pick: 0.2, body: [[280, 1.5, 4], [450, 1.6, 3]] })],
    marimba: [S, (m, s) => modal(m, s, 1.3, [[1, 1, 0.95], [3.93, 0.2, 0.18], [9.3, 0.06, 0.06]], 0.12)], vibes: [S, (m, s) => modal(m, s, 2.8, [[1, 1, 3.6], [4, 0.14, 1.0], [10, 0.03, 0.2]], 0.03, 0.28)],
    glock: [S, (m, s) => modal(m, s, 1.9, [[1, 1, 2], [2.756, 0.28, 0.8], [5.404, 0.1, 0.3]], 0.05)], celesta: [S, (m, s) => modal(m, s, 1.8, [[1, 1, 1.7], [2, 0.16, 0.9], [4.1, 0.1, 0.35], [6.9, 0.03, 0.1]], 0.05)],
    timp: [LO, (m, s) => { const x = modal(m, s, 2, [[1, 1, 1.7], [1.504, 0.55, 1.3], [1.99, 0.3, 0.9], [2.44, 0.2, 0.6], [0.63, 0.5, 0.25]], 0); return mix(x, biquad(burst(0.2, s, 0.02), s, 'lp', 700), 0.9); }],
    strings: [S, (m, s) => section(m, s, { n: 7, spread: 9, vib: 7, atk: 0.22, late: 0.05, cut: 1700, body: [[480, 1, 2], [1100, 1.2, -2], [2600, 1.2, 2]], air: 0.012 })],
    brass: [S, (m, s) => section(m, s, { n: 4, spread: 7, vib: 3, vibAt: 0.4, atk: 0.028, late: 0.012, cut: 2300, open: 0.06, scoop: -28, body: [[1250, 1, 3]], wide: 0.6 })],
    trumpet: [S, (m, s) => section(m, s, { n: 2, spread: 3, vib: 9, vibAt: 0.3, atk: 0.022, cut: 3000, open: 0.045, scoop: -35, body: [[1300, 1.2, 4], [2800, 1.2, 3]], wide: 0.2 })],
    horn: [S, (m, s) => section(m, s, { n: 3, spread: 5, vib: 3, vibAt: 0.4, atk: 0.055, cut: 520, open: 0.1, scoop: -20, body: [[420, 1, 3]], wide: 0.45 })],
    choir: [S, (m, s) => section(m, s, { n: 7, spread: 11, vib: 13, rate: 5, atk: 0.3, late: 0.08, cut: 5000, formants: [[680, 5, 1], [1120, 7, 0.6], [2700, 8, 0.22], [350, 3, 0.35]], air: 0.02 })],
    warm: [LO, (m, s) => section(m, s, { n: 5, spread: 10, vib: 2, rate: 0.7, atk: 0.45, cut: 420, track: 0.9 })],
    lead: [S, (m, s) => section(m, s, { n: 3, spread: 7, vib: 11, vibAt: 0.3, atk: 0.012, cut: 2100, track: 1.5, scoop: -12, wide: 0.5 })],
    flute: [S, (m, s) => pipe(m, s, { h: [1, 0.3, 0.11, 0.04], atk: 0.05, vib: 11, trem: 0.1, rate: 5.2, breath: 0.018, scoop: 18 })],
    clar: [S, (m, s) => pipe(m, s, { h: [1, 0.05, 0.42, 0.05, 0.2, 0.04, 0.09, 0, 0.04], atk: 0.035, vib: 4, trem: 0.03, rate: 5, breath: 0.006, scoop: 10 })],
    whistle: [S, (m, s) => pipe(m, s, { h: [1, 0.025, 0.01], atk: 0.04, vib: 17, trem: 0.05, rate: 5.8, breath: 0.022, scoop: 45 })],
    organ: [S, organ], glass: [S, glass],
    synp: [S, (m, s) => synth(m, s, { sec: 0.8, det: [-8, 7], sq: 0.3, lo: 300, hi: 5200, fd: 0.07, dk: 0.24 })],
    upright: [LO, (m, s) => { const x = pluck(m, s, { sec: 1.5, t60: 1.5, damp: 0.5, bright: 750, pick: 0.32, body: [[95, 1, 3], [180, 1.2, 2]], lp: 2200 }); return mix(x, biquad(burst(0.04, s, 0.006), s, 'bp', 900, 0.8), peak([x]) * 0.25); }],
    fbass: [LO, (m, s) => pluck(m, s, { sec: 2, t60: 3, damp: 0.46, bright: 1100, pick: 0.2, drive: 1.3, lp: 2600 })],
    pbass: [LO, (m, s) => pluck(m, s, { sec: 1.8, t60: 2.8, damp: 0.3, bright: 3400, pick: 0.11, drive: 1.7, lp: 3400 })],
    synb: [LO, (m, s) => synth(m, s, { sec: 1.8, det: [-5, 5], sq: 0.5, sub: 0.5, lo: 90, hi: 1300, fd: 0.13, dk: 1.4, drive: 1.3 })],
    sub: [LO, (m, s) => synth(m, s, { sec: 2.2, det: [0], lo: 20, hi: 160, fd: 0.06, dk: 1.8, sine: 0.9, drive: 1.3 })],
  };

  function make(name, midi, rr) {
    let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; srand(h + (midi || 0) * 7919 + (rr || 0) * 104729 + 13); for (let i = 0; i < 6; i++) rnd();
    if (DRUM[name]) { const x = DRUM[name](HI), k = 0.9 / peak([x]); for (let i = 0; i < x.length; i++) x[i] *= k; return { sr: HI, ch: [x], loop: null }; }
    const v = VOICES[name]; if (!v) return null;
    const r = v[1](midi, v[0]), o = r.ch ? r : { ch: [r], loop: null }; level(o.ch, v[0], 0.2); return { sr: v[0], ch: o.ch, loop: o.loop };
  }
  const api = { make, DRUM, VOICES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (typeof window !== 'undefined') G.DeskSynth = api;
  else G.onmessage = (e) => { const { id, name, midi, rr } = e.data; let r = null; try { r = make(name, midi, rr); } catch (err) { /* the player leaves that note out */ } G.postMessage(Object.assign({ id }, r || { ch: null }), r ? r.ch.map((c) => c.buffer) : []); };
})(typeof self !== 'undefined' ? self : globalThis);
