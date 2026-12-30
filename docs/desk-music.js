// desk-music.js -- the News Desk's band: arranges and plays the songbook (desk-songs.js) with the
// instruments from desk-synth.js, plus the stings that punctuate the show.
//
// Pieces that have been recorded on real instruments (BOOK.RECORDED, made by scripts/music) are played from docs/songs.
// The rest are played here from their notes: every time one comes round the band plays it differently
// (another road map, key and lead instrument). The desk's mood shapes it as it goes: ghost notes drop out
// when things are calm, percussion fills in when games are close. All the stings are built on one signature,
// four notes (5 1 2 5) that also end every song, in the key of whatever is playing.
//
//   DeskMusic.start()                  call from a click (browsers require it)
//   DeskMusic.setStyle('pro', 'night') studio: pro|casual, daypart: day|night, third argument: championship
//   DeskMusic.sting('breaking')        breaking|upset|final|td|bad|lead|handoff|alert|kickoff|primetime|tick...
//   DeskMusic.setScene('whip')         the show that's on, which decides the piece when the ambient set is on (BOOK.SET)
//   DeskMusic.lift(20)                 its livelier layer, for so many seconds; keepLift(true|false) for as long as something lasts
//   DeskMusic.setVolume(0..1), DeskMusic.stop(), DeskMusic.nowPlaying()
(function () {
  'use strict';
  const BOOK = window.DeskSongs, HERE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, ''), SYNTH = HERE + 'desk-synth.js?v=2';
  const STYLES = { 'pro-day': 'Studio Daylight', 'pro-night': 'Primetime', 'casual-day': 'Family Room', 'casual-night': 'After Hours', champ: 'Championship Anthem', 'champ-pro': 'Championship Anthem', 'champ-casual': 'Championship Anthem' };
  let ctx = null, master, comp, limiter, toneLP, musicBus, recBus, duckGain, sfxBus, revSend, dlySend, dlyNode, strips = {};
  const REC_GAIN = 0.62; // (measured: brings a recording, -16 LUFS, level with the band)
  const Q = (/[?&]music=(new|old)\b/.exec(window.location ? window.location.search : '') || [])[1], PAD = 0.5; const setDue = () => !!(BOOK.SET && (Q ? Q === 'new' : Date.now() >= BOOK.SET.from)); let AMBIENT = setDue(); // (the ambient set; how far into its files the loop starts)
  let running = false, timer = null, waiting = false, waitFrom = 0, volume = 0.55;
  let styleKey = 'pro-day', pending = null, song = null, next = null, step = 0, nextStepTime = 0, late = 0;
  const rand = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.floor(Math.random() * a.length)], clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------------------------------------------------------------- reading the score
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const pcOf = (s) => (PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12) % 12;
  const noteOf = (s) => { const m = /^([A-G][#b]?)(\d)$/.exec(s); return m ? pcOf(m[1]) + (m[1] === 'Cb' ? -12 : 0) + 12 * (Number(m[2]) + 1) : null; };
  const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m9: [3, 7, 10, 14], 9: [4, 7, 10, 14], sus: [0, 5, 7], '7sus': [0, 5, 7, 10], m6: [0, 3, 7, 9], 6: [0, 4, 7, 9], dim7: [0, 3, 6, 9], add9: [0, 2, 4, 7] };
  function chordOf(sym) {
    const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(sym), root = pcOf(m[1]), q = QUAL[m[2]];
    const third = m[2].startsWith('m') && !m[2].startsWith('maj') || m[2] === 'dim7' ? 3 : /sus/.test(m[2]) ? 5 : 4, sev = m[2].startsWith('maj') ? 11 : m[2] === 'dim7' ? 9 : /6/.test(m[2]) ? 9 : 10;
    return { sym, root, bass: m[3] ? pcOf(m[3]) : root, pcs: q.map((x) => (root + x) % 12), third: (root + third) % 12, seventh: (root + sev) % 12, minor: third === 3 };
  }
  // the tune: 'A4:2 D5 E5:4 ...' -> [{ at, len, m }] with at counted from the start of the section
  function tuneOf(text, meter) {
    const out = []; text.split('|').forEach((bar, b) => { let at = 0, len = 4; for (const tok of bar.trim().split(/\s+/)) { const [n, l] = tok.split(':'); if (l) len = Number(l); if (n !== 'r') out.push({ at: b * meter + at, len, m: noteOf(n) }); at += len; } });
    return out;
  }
  // Voice a chord near the last one, so the parts move by small steps like real players
  function voice(pcs, prev, lo, hi) {
    const cands = []; for (let inv = 0; inv < pcs.length; inv++) for (let base = 0; base <= hi; base += 12) { const notes = []; let last = -99; for (let k = 0; k < pcs.length; k++) { let n = base + pcs[(inv + k) % pcs.length]; while (n <= last) n += 12; notes.push(n); last = n; } if (notes[0] >= lo && last <= hi) cands.push(notes); }
    if (!cands.length) return pcs.map((p) => lo + ((p - lo) % 12 + 12) % 12).sort((a, b) => a - b);
    const mid = (lo + hi) / 2, cost = (c) => { let s = 0; for (let k = 0; k < c.length; k++) s += prev ? Math.abs(c[k] - prev[Math.min(k, prev.length - 1)]) : 0; return s + 0.35 * Math.abs((c[0] + c[c.length - 1]) / 2 - mid); };
    return cands.sort((a, b) => cost(a) - cost(b))[0];
  }
  const near = (pc, ref, lo, hi) => { let best = null; for (let n = lo; n <= hi; n++) if (((n - pc) % 12 + 12) % 12 === 0 && (best == null || Math.abs(n - ref) < Math.abs(best - ref))) best = n; return best == null ? ref : best; };

  // ---------------------------------------------------------------- the players
  // [gain, reverb, release sec, how it behaves: h held (loops), r rings out on its own, else damped when let go]
  const INST = {
    piano: [1, 0.22, 0.22], felt: [1.15, 0.26, 0.3], epiano: [0.85, 0.28, 0.2], nylon: [1, 0.24, 0.25], steel: [0.72, 0.16, 0.14], clean: [0.8, 0.26, 0.16], muted: [0.62, 0.12, 0.06], clav: [0.55, 0.1, 0.05], uke: [0.72, 0.16, 0.12], harp: [0.95, 0.34, 0, 'r'], pizz: [0.9, 0.28, 0, 'r'],
    marimba: [0.95, 0.24, 0, 'r'], vibes: [0.85, 0.34, 0.6], glock: [0.5, 0.4, 0, 'r'], celesta: [0.72, 0.36, 0, 'r'], timp: [1.1, 0.35, 0, 'r'],
    strings: [0.78, 0.38, 0.4, 'h'], spic: [0.78, 0.3, 0.09, 'h', 'strings', 0.13], brass: [0.72, 0.26, 0.12, 'h'], trumpet: [0.62, 0.26, 0.1, 'h'], horn: [0.95, 0.36, 0.2, 'h'], choir: [0.85, 0.45, 0.6, 'h'], warm: [1, 0.3, 0.7, 'h'], glass: [0.7, 0.4, 0.9, 'h'],
    lead: [0.5, 0.26, 0.12, 'h'], flute: [0.72, 0.34, 0.12, 'h'], clar: [0.72, 0.26, 0.09, 'h'], whistle: [0.58, 0.32, 0.1, 'h'], organ: [0.6, 0.2, 0.07, 'h'], synp: [0.6, 0.26, 0.12],
    upright: [1.05, 0.06, 0.09], fbass: [1, 0.04, 0.07], pbass: [0.92, 0.04, 0.05], synb: [0.95, 0.03, 0.06], sub: [1.1, 0.02, 0.1],
    kick: [0.36, 0.02], kicks: [0.34, 0.05], snare: [0.27, 0.14], snarel: [0.24, 0.14], brush: [0.24, 0.14], rim: [0.24, 0.2], clap: [0.26, 0.22], snap: [0.24, 0.24], hat: [0.17, 0.03, 0.2], hato: [0.15, 0.05, 0.2], ride: [0.14, 0.1, -0.3], crash: [0.22, 0.2, -0.2], shaker: [0.17, 0.05, -0.35], tamb: [0.14, 0.12, 0.35], sleigh: [0.15, 0.16, 0.3],
    tomh: [0.3, 0.2, 0.25], tomm: [0.3, 0.2, 0], toml: [0.32, 0.2, -0.3], taiko: [0.36, 0.32, 0], boom: [0.5, 0.35, 0], swell: [0.2, 0.25, 0], whoosh: [0.24, 0.25, 0], whooshd: [0.24, 0.25, 0], roll: [0.26, 0.18, 0],
  };
  const DRUMS = new Set(['kick', 'kicks', 'snare', 'snarel', 'brush', 'rim', 'clap', 'snap', 'hat', 'hato', 'ride', 'crash', 'shaker', 'tamb', 'sleigh', 'tomh', 'tomm', 'toml', 'taiko', 'boom', 'swell', 'whoosh', 'whooshd', 'roll']);
  const TAKES = { hat: 3, shaker: 3, snare: 3, snarel: 2, brush: 2, kick: 2, kicks: 2, rim: 2, clap: 2, snap: 2, ride: 2, tamb: 2, sleigh: 3 }; // (a few takes of each hit, so a pattern never machine-guns)
  const OCT = { horn: -12, glock: 12, nylon: 0, brass: 0 }; // where an instrument sits when it has the tune
  const ROLE = { mel: [0.6, 0], mel2: [0.34, 0.12], comp: [0.26, -0.28], comp2: [0.19, 0.32], pad: [0.15, 0], bass: [0.4, 0], ctr: [0.17, -0.18], fill: [0.21, 0.38], timp: [0.34, 0.1], drums: [1, 0] };

  const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], unplayable = new Set(); // (unplayable: recordings that wouldn't load, so they're played from their notes)
  // ---------------------------------------------------------------- arranging: a song + a road map -> every note of it
  function arrange(def, o = {}) {
    const rec = !o.notes && BOOK.RECORDED && BOOK.RECORDED[def.id]; // [seconds before its first bar, how many bars, version]
    if (rec && !unplayable.has(def.id)) { const ton = chordOf(def.tonic); return { def, rec: { lead: rec[0], key: 'rec|' + def.id + '|' + rec[2] }, bars: Array.from({ length: rec[1] }, () => ({ sec: { mode: 'm' }, ev: [] })), meter: def.meter || 16, tempo: def.bpm, swing: 0, root: ton.root, minor: ton.minor, keyName: NAMES[ton.root] + (ton.minor ? ' minor' : ' major'), form: 'recorded' }; }
    if (def.pair) { const P = def.pair, ton = chordOf(P.tonic); return { def, pair: P, pass: 0, rec: { lead: PAD, key: `rec|${def.id}|${P.v[0]}`, layer: P.layer ? `rec|${P.layer}|${P.v[1]}` : null }, bars: Array.from({ length: P.bars }, () => ({ sec: { mode: 'm' }, ev: [] })), meter: 16, tempo: P.bpm, swing: 0, root: ton.root, minor: ton.minor, keyName: NAMES[ton.root] + (ton.minor ? ' minor' : ' major'), form: 'loop' }; }
    const M = def.meter || 16, sh = o.shift != null ? o.shift : pick(def.shifts), map = (o.form || pick(def.forms || BOOK.FORM[def.form])).split(/\s+/), band = def.band, bars = [], G = BOOK.GROOVES[def.groove];
    const ch = {}, tune = {}; for (const s in def.chords) { ch[s] = def.chords[s].split('|').map((b) => b.trim().split(/\s+/).map(chordOf)); tune[s] = tuneOf(def.tune[s], M); }
    const chordAt = (s, b, i) => { const c = ch[s][b % ch[s].length]; return c[Math.min(c.length - 1, Math.floor(i / M * c.length))]; };
    const secs = map.map((t) => { const m = /^([A-C])([imfudte])(\d*)$/.exec(t); return { s: m[1], mode: m[2], n: m[2] === 'e' ? (def.bpm > 108 ? 3 : 2) : Number(m[3]) || ch[m[1]].length }; });
    // give each verse its own lead, so the tune is handed round the band
    let lead = 0; for (const x of secs) { if (x.mode === 'm') x.mel = band.mel[(lead++) % 2]; else if (x.mode === 'f' || x.mode === 't') x.mel = band.mel[x.mode === 't' ? 0 : 1]; else if (x.mode === 'd') x.mel = band.mel[2]; else if (x.mode === 'e') x.mel = band.mel[0]; }
    let vPrev = null, pPrev = null, cPrev = 62; const ton = chordOf(def.tonic), tonic = ton.root;
    secs.forEach((x, si) => {
      const nx = secs[si + 1], base = bars.length;
      for (let b = 0; b < x.n; b++) bars.push({ sec: x, b, ev: [] });
      const put = (at, inst, m, len, v, role, tag) => { const bar = bars[base + Math.floor(at / M)]; if (bar) bar.ev.push({ i: at % M, inst, m: m == null ? null : m + (DRUMS.has(inst) ? 0 : sh), len, v, role, tag }); };
      const mode = x.mode, big = mode === 'f' || mode === 't', T = x.n * M;
      if (mode === 'e') { // the last chord, with the channel's four notes over it
        const v = voice(ton.pcs, vPrev, 55, 70), b0 = near(tonic, 43, 36, 47), L = T - 4;
        for (const n of v) put(0, band.comp[0], n, L, 0.9, 'comp'); if (band.pad) for (const n of v) put(0, band.pad, n, L, 0.9, 'pad'); put(0, band.bass[0], b0, L, 1, 'bass');
        const t0 = near(tonic, 72, 66, 78) + (OCT[x.mel] || 0); [[4, -5, 2], [6, 0, 2], [8, 2, 4], [12, 7, M]].forEach(([at, iv, len]) => put(at, x.mel, t0 + iv, len, 0.85, 'mel'));
        put(12, band.fill, near(tonic, 84, 78, 90), 8, 0.6, 'fill');
        if (!def.soft) { put(0, 'crash', null, 1, 0.8, 'drums'); put(0, 'kick', null, 1, 1, 'drums'); put(12, 'kick', null, 1, 0.7, 'drums'); } if (band.timp) put(12, 'timp', near(tonic, 43, 38, 49), 8, 0.9, 'timp'); return;
      }
      // chords as they pass, with the voicings the players use
      const slots = []; for (let b = 0; b < x.n; b++) { const c = ch[x.s][b % ch[x.s].length], w = M / c.length; c.forEach((k, j) => { const v = voice(k.pcs, vPrev, 54, 71), p = voice(k.pcs.length > 3 ? [k.third, k.seventh, k.pcs[2]] : k.pcs, pPrev, 55, 72); vPrev = v; pPrev = p; slots.push({ at: b * M + j * w, len: w, c: k, v, p }); }); }
      const slotAt = (at) => { let r = slots[0]; for (const q of slots) if (q.at <= at) r = q; return r; };
      const nextC = () => (nx ? (nx.mode === 'e' ? ton : chordAt(nx.s, 0, 0)) : ton);
      // comping: read the pattern character by character
      const play = (part, role, vel, from) => {
        const pats = part[1].split('|'), inst = part[0]; let ring = null;
        for (let at = from; at < T; at++) {
          const q = pats[Math.floor(at / M) % pats.length], c = q[at % M % q.length]; if (c === '.') { ring = null; continue; }
          let k = c, slot = slotAt(at); if (c === '-') { if (!ring || slot.at !== at) continue; k = ring; } // (the chord changes under a held note: play the new one)
          let len = 1; while (len < 16 && at + len < T && pats[Math.floor((at + len) / M) % pats.length][(at + len) % M] === '-') len++; if (len === 1 && (INST[inst][3] !== 'h' || inst === 'organ')) len = 1.8;
          if (k === 'p') { const n = slots.find((z) => z.at > at); if (n) slot = n; }
          const ex = slot.v.concat(slot.v.map((n) => n + 12)), acc = (k === 'X' ? 1.12 : at % 4 === 0 ? 1 : 0.8) * vel; ring = k;
          if (/\d/.test(k)) put(at, inst, ex[Number(k) - 1], Math.max(len, 1.8), acc * 1.15, role);
          else if (k === 'b') put(at, inst, near(slot.c.bass, 48, 43, 54), Math.max(len, 3.6), acc * 1.05, role);
          else (k === 't' ? slot.v.slice(-2) : slot.v).forEach((n, j) => put(at + 0, inst, n, len, acc * (j ? 0.92 : 1), role, inst === 'steel' || inst === 'uke' || inst === 'nylon' ? 'strum' + j : null));
        }
      };
      const half = mode === 'i' ? (x.n / 2) * M : 0;
      play(band.comp, 'comp', mode === 'd' ? 0.72 : mode === 't' ? 1.05 : 0.95, 0);
      if (band.comp2 && (big || mode === 'u')) play(band.comp2, 'comp2', mode === 'u' ? 0.85 : 1, 0);
      if (band.pad && mode !== 'm') for (const z of slots) for (const n of z.p) put(z.at, band.pad, n, z.len, mode === 'd' ? 1.15 : 0.9, 'pad');
      // bass: locked to its pattern, walking into the next chord
      { const pats = band.bass[1].split('|'), low = (pc, ref) => near(pc, ref || 41, 34, 47); let ref = 41;
        if (mode === 'd') for (const z of slots) { ref = low(z.c.bass, ref); put(z.at, band.bass[0], ref, z.len, 0.8, 'bass'); }
        else for (let at = half; at < T; at++) {
          const q = pats[Math.floor(at / M) % pats.length], c = q[at % M]; if (c === '.' || c === '-' && slotAt(at).at !== at) continue; const z = slotAt(at), r = low(z.c.bass, 40); let n = r, k = c;
          if (z.at === at) k = 'R'; const n2 = slots.find((y) => y.at > at), pc2 = (n2 ? n2.c : nextC()).bass;
          if (k === '8') n = r + 12; else if (k === '5') { n = r + (((z.c.pcs[z.c.pcs.length > 3 && z.c.pcs[0] !== z.c.root ? 1 : 2] - r) % 12) + 12) % 12; } else if (k === '3') n = r + (((z.c.third - r) % 12) + 12) % 12; else if (k === '7') n = r + (((z.c.seventh - r) % 12) + 12) % 12;
          else if (k === 'a') { const to = low(pc2, 40); n = to === r ? r + 12 : to > r ? to - 1 : to + 1; } else if (k === 'p') n = low(pc2, 40);
          if (n > 50) n -= 12;
          let len = 1; while (at + len < T && q[(at + len) % M] === '-' && (at + len) % M && slotAt(at + len).at !== at + len) len++; if (len === 1) len = q[(at + 1) % M] !== '.' ? 0.92 : 1.75;
          put(at, band.bass[0], n, len, at % M === 0 ? 1 : 0.86, 'bass');
        } }
      // the tune, whoever has it
      const mel = tune[x.s].filter((n) => n.at < T);
      if (x.mel) {
        const vel = mode === 'd' ? 0.72 : mode === 't' ? 1.05 : 0.92, oct = OCT[x.mel] || 0;
        mel.forEach((n, k) => {
          const hi = Math.min(1.1, 0.86 + (n.m - 66) * 0.012), v = vel * hi * (n.at % 8 === 0 ? 1.04 : 0.96), c = slotAt(n.at).c; put(n.at, x.mel, n.m + oct, n.len, v, 'mel');
          if (x.mel === 'piano' && big) put(n.at, 'piano', n.m - 12, n.len, v * 0.6, 'mel2');
          if (x.mel === 'brass' || mode === 't' && band.mel[1] === 'brass') { let h = null; for (let d = 3; d <= 9; d++) if (c.pcs.includes(((n.m - d) % 12 + 12) % 12)) { h = n.m - d; break; } if (h) put(n.at, 'brass', h, n.len, v * 0.75, 'mel2'); } // (a second player under the tune)
          else if (mode === 't') put(n.at, band.mel[1], n.m + (OCT[band.mel[1]] || 0), n.len, v * 0.85, 'mel2');
          // where the tune holds a long note, someone answers it
          if (big && n.len >= 8 && band.fill !== x.mel && Math.floor(n.at / M) % 2 === 1) { const z = slotAt(n.at + 4), up = z.v.concat(z.v.map((q) => q + 12)).map((q) => q + 12).filter((q) => q > 67); const dn = (Math.floor(n.at / M) >> 1) % 2; for (let j = 0; j < Math.min(4, (n.len - 4) / 2 | 0) && n.at + 4 + j * 2 < T; j++) { const zz = slotAt(n.at + 4 + j * 2); if (zz !== z) break; put(n.at + 4 + j * 2, band.fill, up[dn ? 3 - j : j], 2, 0.7, 'fill'); } }
        });
      }
      // countermelody: long notes on the chord's colour tones (kept under the tune)
      if (band.ctr && (big || mode === 'u') && band.ctr !== x.mel) for (const z of slots) { const opts = [z.c.third, z.c.seventh].filter((p) => z.c.pcs.includes(p)); let bst = null; for (const p of opts.length ? opts : z.c.pcs) { const n = near(p, cPrev, 57, 69); if (bst == null || Math.abs(n - cPrev) + (n === cPrev ? 1.5 : 0) < Math.abs(bst - cPrev) + (bst === cPrev ? 1.5 : 0)) bst = n; } cPrev = bst; put(z.at, band.ctr, bst, z.len * 0.97, mode === 'u' ? 1.25 : 0.95, 'ctr'); }
      if (mode === 'u') for (let b = 3; b < x.n; b += 4) { const z = slotAt(b * M + M / 2), up = z.v.map((q) => q + 12); for (let j = 0; j < 3; j++) put(b * M + M / 2 + j * 2, band.fill, up[j], 2, 0.6, 'fill'); }
      // drums
      const g = big ? G.B : G.A, light = mode === 'd' || mode === 'i', KEYS = { k: 'kick', s: 'snare', h: 'hat', o: 'hato' };
      for (const part in g) { const inst = KEYS[part] || part, small = /^(h|shaker|ride|tamb|sleigh)$/.test(part); if (light && !small) { if (!(mode === 'i' && /^kicks?$|^k$/.test(part))) continue; }
        for (let at = mode === 'd' ? T / 2 : half; at < T; at++) {
          const c = g[part][at % M]; if (!(c > '0')) continue; const b = Math.floor(at / M), i = at % M, last = b === x.n - 1 && nx && nx.mode !== 'd' && !def.soft;
          if (last && i >= M - 4 && !/^k/.test(part) && !small) continue; // (room for the fill)
          put(at, inst, null, 1, Number(c) / 9 * (light ? 0.75 : 1), 'drums', c <= '3' ? 'ghost' : small ? 'small' : null);
        } }
      if (mode === 't') for (let at = 2; at < T; at += 4) put(at, 'tamb', null, 1, 0.5, 'drums', 'extra');
      const end = T - M;
      if (nx && nx.mode !== 'd' && nx.mode !== 'e' && !def.soft && mode !== 'i') { // into the next section
        const f = [[['snare', 0, 0.45], ['snare', 1, 0.5], ['snare', 2, 0.7], ['tomh', 2, 0.6], ['snare', 3, 0.85]], [['tomh', 0, 0.8], ['tomh', 1, 0.6], ['tomm', 2, 0.8], ['toml', 3, 0.9]], [['snare', 0, 0.8], ['tomm', 2, 0.8], ['toml', 3, 0.85]], [['snare', 0, 0.7], ['tomh', 1, 0.7], ['snare', 2, 0.8], ['toml', 3, 0.9]]][(si * 7 + map.length) % 4];
        for (const [d, i, v] of f) put(end + M - 4 + i, d, null, 1, v, 'drums');
      } else if (nx && def.soft && nx.mode !== 'd') { put(end + M - 2, 'brush', null, 1, 0.6, 'drums'); }
      if (nx && (nx.mode === 'f' || nx.mode === 't') && !def.soft) put(Math.max(0, T - Math.round(2 / (15 / def.bpm))), 'swell', null, 16, 0.8, 'drums');
      if (big && !def.soft) put(0, 'crash', null, 1, mode === 't' ? 1 : 0.8, 'drums'); if (big && def.soft) put(0, 'ride', null, 1, 1.2, 'drums');
      if (band.timp && big) { for (const z of slots) if (z.at % M === 0) put(z.at, 'timp', near(z.c.bass, 43, 38, 49), 6, 0.8, 'timp'); for (let j = 0; j < 4; j++) put(end + M - 4 + j, 'timp', near(slotAt(end + M - 1).c.bass, 43, 38, 49), 1, 0.35 + j * 0.15, 'timp'); }
    });
    for (const b of bars) b.ev.sort((a, c) => a.i - c.i);
    const root = ((tonic + sh) % 12 + 12) % 12;
    return { def, bars, meter: M, tempo: def.bpm, swing: def.swing || 0, root, minor: ton.minor, keyName: NAMES[root] + (ton.minor ? ' minor' : ' major'), form: map.join(' ') };
  }

  // ---------------------------------------------------------------- the instrument room: notes are built in a background worker as songs need them
  const store = new Map(), asked = new Map(); let worker = null, nId = 0, localQ = null;
  const grid = (m) => Math.round(m / 3) * 3;
  const srcOf = (inst) => (INST[inst] && INST[inst][4]) || inst;
  const keyOf = (inst, m, rr) => (DRUMS.has(inst) ? inst + '||' + (rr || 0) : srcOf(inst) + '|' + grid(m) + '|0');
  function keep(key, r) { asked.delete(key); if (!r || !r.ch) { store.set(key, null); return; } const C = ctx || new OfflineAudioContext(1, 1, 44100), b = C.createBuffer(r.ch.length, r.ch[0].length, r.sr); r.ch.forEach((c, i) => b.copyToChannel(c, i)); store.set(key, { b, loop: r.loop }); }
  function local() { // no worker: build one note at a time between frames
    if (!window.DeskSynth) { const s = document.createElement('script'); s.src = SYNTH; s.onload = local; document.head.appendChild(s); return; }
    const go = () => { const k = localQ.shift(); if (k) { const [n, m, r] = k.split('|'); let v = null; try { v = window.DeskSynth.make(n, m ? Number(m) : null, Number(r)); } catch (e) { /* left out */ } keep(k, v); } setTimeout(go, localQ.length ? 12 : 300); }; go();
  }
  // A recording: fetched and unpacked off to the side. If it can't be had, the piece is played from its notes instead
  function fetchRec(key) {
    const [, id, ver] = key.split('|'); return fetch(HERE + 'songs/' + id + '.mp3?v=' + ver).then((q) => { if (!q.ok) throw new Error(q.status); return q.arrayBuffer(); }).then((b) => (ctx || new OfflineAudioContext(2, 1, 44100)).decodeAudioData(b)).then((b) => { asked.delete(key); store.set(key, { b }); })
      .catch((e) => { console.warn('song', id, e); asked.delete(key); if (BOOK.PAIRS && Object.values(BOOK.PAIRS).some((P) => P.layer === id)) { store.set(key, { b: null }); return; } /* (a layer that can't be had: the piece goes on without it) */ unplayable.add(id); const again = (q) => { if (q.pair) { const z = choose(q.style); ask(needs(z)); return z; } const z = arrange(q.def, { shift: 0 }); z.style = q.style; ask(needs(z)); return z; }; if (next && next.rec && next.def.id === id) next = again(next); if (song && song.rec && song.def.id === id && !song.on) { song = again(song); step = 0; } });
  }
  function ask(keys) {
    for (const key of keys) {
      if (store.has(key) || asked.has(key)) continue; asked.set(key, 1); if (key.startsWith('rec|')) { fetchRec(key); continue; } const [name, m, rr] = key.split('|');
      if (!worker && !localQ) {
        const fall = () => { worker = null; localQ = [...asked.keys()]; local(); };
        try { const ids = new Map(); worker = new Worker(SYNTH); worker.ids = ids; worker.onmessage = (e) => { keep(ids.get(e.data.id), e.data); ids.delete(e.data.id); }; worker.onerror = () => { if (worker) { worker.terminate(); fall(); } }; } catch (e) { fall(); continue; }
      }
      if (worker) { const id = ++nId; worker.ids.set(id, key); worker.postMessage({ id, name, midi: m ? Number(m) : null, rr: Number(rr) }); } else localQ.push(key);
    }
  }
  function needs(s) { if (s.needs) return s.needs; if (s.rec) return (s.needs = [s.rec.key].concat(s.rec.layer || [])); const k = new Set(); for (const b of s.bars) for (const e of b.ev) { if (DRUMS.has(e.inst)) for (let r = 0; r < (TAKES[e.inst] || 1); r++) k.add(keyOf(e.inst, 0, r)); else k.add(keyOf(e.inst, e.m)); } return (s.needs = [...k]); }
  const ready = (s) => needs(s).every((k) => store.has(k));
  // what the stings use, always at hand
  const CORE = []; { const add = (n, a, b) => { for (let m = a; m <= b; m += 6) CORE.push(keyOf(n, m)); }; for (const d of ['whoosh', 'whooshd', 'boom', 'crash', 'swell', 'kick', 'snare', 'hat', 'clap', 'rim', 'tomh', 'tomm', 'toml', 'taiko', 'roll', 'snap', 'tamb', 'hato']) CORE.push(keyOf(d, 0, 0)); add('brass', 42, 78); add('trumpet', 60, 84); add('strings', 42, 78); add('horn', 42, 66); add('celesta', 66, 90); add('marimba', 54, 90); add('uke', 54, 78); add('timp', 36, 48); add('pbass', 30, 48); add('piano', 42, 78); add('synp', 48, 78); add('lead', 48, 84); }
  const coreSet = new Set(CORE);
  function tidy() { const want = new Set([...(song ? needs(song) : []), ...(next ? needs(next) : [])]); for (const k of store.keys()) if (!want.has(k) && !coreSet.has(k)) store.delete(k); }
  function find(inst, m) { const s = store.get(keyOf(inst, m)); if (s) return [s, m - grid(m)]; for (let d = 3; d <= 9; d += 3) for (const q of [d, -d]) { const r = store.get(srcOf(inst) + '|' + (grid(m) + q) + '|0'); if (r) return [r, m - grid(m) - q]; } return null; }

  // ---------------------------------------------------------------- the desk's mixing board
  function ensureCtx() { if (!ctx) buildGraph(new (window.AudioContext || window.webkitAudioContext)()); }
  function buildGraph(c) {
    ctx = c; strips = {};
    master = c.createGain(); master.gain.value = volume;
    comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 2.5; comp.knee.value = 12; comp.attack.value = 0.012; comp.release.value = 0.22;
    limiter = c.createDynamicsCompressor(); limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.12; // (nothing can push past full scale)
    master.connect(comp); comp.connect(limiter); limiter.connect(c.destination);
    musicBus = c.createGain(); musicBus.gain.value = 0.62; toneLP = c.createBiquadFilter(); toneLP.type = 'lowpass'; toneLP.frequency.value = 15000; toneLP.Q.value = 0.5; duckGain = c.createGain(); duckGain.gain.value = 1;
    const air = c.createBiquadFilter(), low = c.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 2600; air.gain.value = 4.5; low.type = 'lowshelf'; low.frequency.value = 95; low.gain.value = -2; musicBus.connect(low); low.connect(air); air.connect(toneLP); toneLP.connect(duckGain); duckGain.connect(master);
    recBus = c.createGain(); recBus.gain.value = REC_GAIN; recBus.connect(duckGain); // (recordings are mixed already: straight past the tone controls)
    sfxBus = c.createGain(); sfxBus.gain.value = 0.55; sfxBus.connect(master);
    // the room: a few early reflections, then a tail that gets darker as it fades
    const sr = c.sampleRate, len = Math.round(sr * 2.4), ir = c.createBuffer(2, len, sr);
    for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let y = 0; for (let i = Math.round(0.018 * sr); i < len; i++) { const t = i / sr, a = 0.06 + 0.7 * Math.exp(-t / 0.55); y += ((Math.random() * 2 - 1) - y) * a; d[i] = y * Math.exp(-t / 0.42) * Math.min(1, (t - 0.018) / 0.03); } for (const [ms, g] of k ? [[13, 0.7], [27, 0.5], [43, 0.35]] : [[17, 0.7], [23, 0.5], [51, 0.35]]) d[Math.round(ms / 1000 * sr)] += g; }
    revSend = {}; for (const [n, bus] of [['music', musicBus], ['sfx', sfxBus]]) { const g = c.createGain(), hp = c.createBiquadFilter(), v = c.createConvolver(), r = c.createGain(); hp.type = 'highpass'; hp.frequency.value = 180; v.buffer = ir; r.gain.value = 0.9; g.connect(hp); hp.connect(v); v.connect(r); r.connect(bus); revSend[n] = g; }
    dlySend = c.createGain(); dlyNode = c.createDelay(1.5); const fb = c.createGain(), lp = c.createBiquadFilter(); fb.gain.value = 0.36; lp.type = 'lowpass'; lp.frequency.value = 2600; dlySend.connect(dlyNode); dlyNode.connect(lp); lp.connect(fb); fb.connect(dlyNode); lp.connect(musicBus);
  }
  function strip(role, inst, sfx) { // one channel per player, made once
    const id = (sfx ? 's' : 'm') + role + inst; if (strips[id]) return strips[id];
    const g = ctx.createGain(), p = ctx.createStereoPanner(), I = INST[inst] || [1, 0.2], R = ROLE[role] || [0.4, 0], w = ctx.createGain(); g.gain.value = I[0] * R[0]; p.pan.value = DRUMS.has(inst) ? I[2] || 0 : R[1]; w.gain.value = I[1];
    g.connect(p); p.connect(sfx ? sfxBus : musicBus); p.connect(w); w.connect(revSend[sfx ? 'sfx' : 'music']);
    if (!sfx && (role === 'mel' || role === 'fill' || inst === 'synp')) { const d = ctx.createGain(); d.gain.value = 0; p.connect(d); d.connect(dlySend); g.dly = d; }
    return (strips[id] = g);
  }
  function sound(t, inst, m, sec, v, role, sfx, rr) {
    let s, semis = 0; if (DRUMS.has(inst)) { s = store.get(keyOf(inst, 0, rr)) || store.get(keyOf(inst, 0, 0)); } else { const r = find(inst, m); if (r) [s, semis] = r; } if (!s) return;
    const src = ctx.createBufferSource(), g = ctx.createGain(), I = INST[inst]; src.buffer = s.b; if (semis) src.playbackRate.value = Math.pow(2, semis / 12);
    if (DRUMS.has(inst)) { g.gain.value = v * v * 0.55 + v * 0.45; if (sec && /^(whoosh|swell|roll)/.test(inst)) src.playbackRate.value = s.b.duration / sec; }
    else {
      if (s.loop && I[3] === 'h') { src.loop = true; src.loopStart = s.loop[0]; src.loopEnd = s.loop[1]; }
      if (I[5]) { sec = Math.min(sec, I[5]); } // (short bows)
      g.gain.value = 0; g.gain.setValueAtTime(v, t); let off = 0;
      if (inst === 'spic') { off = 0.14; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 1.25, t + 0.012); }
      src.connect(g); g.connect(strip(role, inst, sfx)); src.start(t, off);
      if (I[3] !== 'r') { const e = t + Math.max(0.05, sec), rel = I[2]; g.gain.setTargetAtTime(0, e, rel / 3); src.stop(e + rel * 2.2); }
      return;
    }
    src.connect(g); g.connect(strip(role, inst, sfx)); src.start(t);
  }

  // ---------------------------------------------------------------- the mood, set by the desk: 0 calm .. 1 intense, plus a lift after big plays that fades over a couple of minutes
  let energy = 0.5, lift = 0, liftAt = 0;
  const nowSec = () => (ctx ? ctx.currentTime : Date.now() / 1000);
  const liftNow = () => lift * Math.exp(-Math.max(0, nowSec() - liftAt) / 90);
  const mood = () => clamp(energy + liftNow(), 0, 1);
  function setEnergy(e) { energy = clamp(Number(e) || 0, 0, 1); }
  function pulse(amount = 0.25) { lift = Math.min(0.45, liftNow() + amount); liftAt = nowSec(); }

  // the next piece: one that suits the time of day (BOOK.suits: what's on when) and the mood, and hasn't been on lately
  const recent = {};
  // In a holiday's own week its songs come on two times in three (one in three in championship week), and the channel's own fill the rest.
  // (soon: the weeks that lead up to it. The ambient set brings one in now and then, and nothing else changes yet)
  let holiday = null, soonOnly = false, turn = 0;
  function setHoliday(kind, soon) { kind = kind && !(soon && !AMBIENT) ? kind : null; soon = !!(kind && soon); if (kind === holiday && soon === soonOnly) return; holiday = kind; soonOnly = soon; turn = 0; if (running && !waiting) next = null; }
  // The ambient set. What's on when: a few turns of the piece the hour and the show call for, then one of something near it
  let scene = '', turnAt = 0; const etNow = (at) => { const q = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(at || new Date()).map((x) => [x.type, x.value])); return { h: Number(q.hour) + Number(q.minute) / 60, day: q.weekday }; };
  function fits(key, at) {
    const { h, day } = etNow(at), games = /^(prime|whip|showdown)$/.test(scene) || scene === 'bowl live'; let r;
    const fam = /casual/.test(key), base = fam ? 'porch-light' : 'stand-by'; // (the two leagues never have the same list: going from one to the other always changes the music)
    if (!games && (h >= 23.75 || h < 6)) r = [fam ? 'small-hours' : 'night-shift']; else if (key.startsWith('champ')) r = fam ? ['front-row', 'front-row', 'string-lights'] : ['one-night', 'one-night', 'floodlights'];
    else if (scene.startsWith('bowl')) r = ['neutral-site', 'neutral-site', base]; else if (scene === 'awards') r = ['red-carpet', base];
    else if (key.startsWith('casual')) r = scene === 'whip' || day === 'Sun' && h >= 8 && h < 19 && !games ? ['backyard', 'backyard', 'backyard', 'porch-light'] : games || h >= 18 ? ['string-lights', 'string-lights', 'string-lights', 'porch-light'] : ['porch-light', 'porch-light', 'string-lights'];
    else if (scene === 'whip' || day === 'Sun' && h >= 8 && h < 19 && !games) r = ['early-window', 'early-window', 'early-window', 'stand-by'];
    else if (games || scene === 'pregame' && h >= 19) r = ['floodlights', 'floodlights', 'floodlights', 'stand-by'];
    else r = ['stand-by', 'stand-by', h >= 18 ? 'floodlights' : 'early-window'];
    const hol = holiday && !/^(night-shift|small-hours)$/.test(r[0]) && !(key.startsWith('champ') && games) ? Object.keys(BOOK.PAIRS).filter((id) => BOOK.PAIRS[id].holiday === holiday) : []; if (hol.length) r = soonOnly ? r.concat(hol[0], r, hol[hol.length - 1]) : key.startsWith('champ') ? [r[0], hol[0], r[0]] : games ? [r[0], hol[0], r[0], r[0], hol[hol.length - 1], r[0]] : [hol[0], r[0], hol[hol.length - 1]]; // (in a holiday's week: its own two times in three, one in three during games or championship week, and never over a title game. In the weeks before it, one in four or so)
    return r.filter((id) => !unplayable.has(id));
  }
  function choosePair(key, at) { const f = fits(key, at); if (!f.length) return null; const was = running && song && song.pair && key !== styleKey ? song.def.id : ''; if (f.some((q) => q !== was)) while (f[turnAt % f.length] === was) turnAt++; /* (a change of league is a change of music, even when both have a holiday's) */ const id = f[turnAt++ % f.length], P = BOOK.PAIRS[id], s = arrange({ id, pair: P, title: P.title, bpm: P.bpm, band: { mel: ['synp'] } }); s.style = key; return s; }
  // The desk says which show is on (and calls again as time passes): if what's playing isn't for this, the right one comes in on a bar line
  function setScene(name) {
    scene = name || ''; if (!AMBIENT || !running || waiting || pending || !song || !song.pair) return; const f = fits(styleKey); if (!f.length || f.includes(song.def.id)) { if (next && next.now) next = null; return; }
    if (next && next.now && f.includes(next.def.id)) return; turnAt = 0; next = choosePair(styleKey); next.now = true; ask(needs(next));
  }
  // Its livelier layer: always playing along, heard when it's wanted. It comes in on the first beat of a bar and leaves over a whole one.
  const up = { on: false, at: 0, until: 0, off: -999, keep: false, log: [], ramp: [0, 0, 0, 0] };
  const upAt = (t) => { const [t0, a, t1, b] = up.ramp; return t <= t0 ? a : t >= t1 ? b : a + (b - a) * (t - t0) / (t1 - t0); };
  const barAfter = (t) => { const b = 240 / song.tempo; return playing.t0 + Math.max(0, Math.ceil((t - playing.t0) / b)) * b; };
  function slide(to, t0, t1) { const g = playing.up.gain, a = upAt(t0), n = ctx.currentTime, v = upAt(n); g.cancelScheduledValues(n); g.setValueAtTime(v, n); /* (whatever it was in the middle of, it stays there till then) */ g.linearRampToValueAtTime(a, Math.max(n + 0.005, t0)); g.linearRampToValueAtTime(to, t1); up.ramp = [t0, a, t1, to]; }
  const hasUp = () => running && !waiting && !!(song && song.pair && playing && playing.up);
  function rise(hit) { const b = 240 / song.tempo, t = barAfter(ctx.currentTime + 0.08); if (hit) slide(1, t - 0.04, t); else slide(1, t, t + b); up.on = true; up.at = t; }
  function fall() { const b = 240 / song.tempo, t = barAfter(ctx.currentTime + 0.05); slide(0, t, t + b); up.on = false; up.off = t + b; if (!up.kept) up.log.push([up.at, t + b]); up.kept = false; }
  // small: one of the many (a touchdown on a Sunday). It waits its turn: a rest between them, a third of the time at most, and never on and on.
  function bring(sec = 20, small) {
    if (!hasUp()) return false; const n = ctx.currentTime;
    if (small && !up.on) { up.log = up.log.filter((q) => n - q[1] < 600); if (n - up.off < 75 || up.log.reduce((s, q) => s + q[1] - Math.max(q[0], n - 600), 0) > 200) return false; }
    const was = up.on; if (!was) { rise(true); up.until = 0; } up.until = Math.max(up.until, small && was ? Math.min(n + sec, up.at + 45) : Math.max(n, up.at) + sec); return true;
  }
  function keepLift(v) { up.keep = !!v; }
  function upTick() { if (!hasUp()) return; if (up.keep) { up.kept = true; if (!up.on) rise(false); } else if (up.on && ctx.currentTime >= up.until) fall(); }
  const LIFTS = { td: [20, 1], lead: [20, 1], record: [16, 1], upset: [30], breaking: [30] }; // (what brings it in, along with the sting)

  function choose(key, at) {
    if (!AMBIENT) AMBIENT = setDue(); /* (a desk left on through the change picks it up at its next song) */ if (AMBIENT) { const p = choosePair(key, at); if (p) return p; }
    const as = key; if (key.startsWith('champ')) key = 'champ';
    const hs = holiday ? BOOK.SONGS.filter((s) => s.holiday === holiday && s.styles.includes(key)) : [], k = turn++ % 3, hol = hs.length > 0 && (key === 'champ' || hs.length < 2 ? k === 1 : k < 2) /* (never the same one twice running) */;
    const own = BOOK.SONGS.filter((s) => s.style === key && (!key.startsWith('casual') || BOOK.RECORDED[s.id])), all = hol ? hs : own.length < 4 && key.startsWith('casual') ? own.concat(BOOK.SONGS.filter((s) => s.style === key.replace('casual', 'pro'))) : own /* (the Family League's own songs are being rewritten: the Branford League's fill in until there are enough) */, mk = hol ? holiday : key, mem = recent[mk] || (recent[mk] = []), hrs = new Map(all.map((s) => [s.id, BOOK.suits ? BOOK.suits(s.id, at) : 1])), now = all.filter((s) => hrs.get(s.id) >= 1).length, fresh = all.filter((s) => !mem.includes(s.id)), pool = fresh.length ? fresh : all, e = mood();
    const w = pool.map((s) => (Math.exp(-(((s.energy - e) / 0.4) ** 2)) + 0.15) * hrs.get(s.id)); let r = Math.random() * w.reduce((a, b) => a + b, 0), got = pool[pool.length - 1]; for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) { got = pool[i]; break; } }
    mem.push(got.id); while (mem.length > Math.max(1, Math.min(all.length - 2, now - 2))) mem.shift(); // (never twice running, and the hour's own songs come round again before one from the wrong end of the day does)
    const s = arrange(got); s.style = as; return s;
  }
  // Start a recording so that its first bar falls where the count says (it has a drum fill or a breath before it)
  let playing = null;
  function startRec(t) {
    const s = store.get(song.rec.key), six = 15 / song.tempo, lv = AMBIENT && !(ctx instanceof OfflineAudioContext) ? 0.75 : 1; /* (nearer the ambient set's level when it comes in among them) */ song.on = true; if (!s) return; const src = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = lv; src.buffer = s.b; src.connect(g); g.connect(recBus);
    if (step) { const at = song.rec.lead + step * six; if (at >= s.b.duration) return; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lv, t + 0.4); src.start(t, at); } else { src.start(t); nextStepTime = t + song.rec.lead; }
    const me = (playing = { src, g }); src.onended = () => { src.disconnect(); g.disconnect(); if (playing === me) playing = null; };
  }
  // A piece of the ambient set: it and its layer start on the same instant and go round together
  function startPair(t) {
    const s = store.get(song.rec.key), l = song.rec.layer && store.get(song.rec.layer), six = 15 / song.tempo, len = song.bars.length * 16 * six; song.on = true; if (!s || !s.b) return;
    const g = ctx.createGain(), me = { g, srcs: [], up: null, t0: t - step * six }; g.connect(recBus); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(BOOK.SET.gain, t + 1.6);
    const add = (b, to) => { const q = ctx.createBufferSource(); q.buffer = b; q.loop = true; q.loopStart = PAD; q.loopEnd = PAD + len; q.connect(to); q.start(t, PAD + step * six); me.srcs.push(q); }; add(s.b, g);
    if (l && l.b) { me.up = ctx.createGain(); me.up.gain.value = 0; me.up.connect(g); add(l.b, me.up); }
    me.src = { stop: (at) => me.srcs.forEach((q) => q.stop(at)) }; me.srcs[0].onended = () => { me.srcs.forEach((q) => q.disconnect()); if (me.up) me.up.disconnect(); g.disconnect(); if (playing === me) playing = null; }; playing = me; up.on = false; up.ramp = [0, 0, 0, 0];
  }
  function endRec(t, sec) { if (!playing) return; const { src, g } = playing; if (playing.up && up.on) { up.log.push([up.at, t]); up.on = false; up.off = t; } playing = null; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, sec / 3); src.stop(t + sec * 1.5); }
  function begin(s, t) { if (playing && song && song.pair) endRec(Math.max(ctx.currentTime, t - 0.9), 0.9); /* (a looping piece never ends by itself, and it's all but gone before the next one's first beat) */ else if (playing && song && step < song.bars.length * song.meter) endRec(t, 0.9); /* (cut short: the studio changed. At its end it rings out by itself) */ song = s; next = null; step = 0; song.e = mood(); tune(); tidy(); }
  function tune() { // set the board for this song
    const six = 15 / song.tempo, d = song.def.band.dly; dlyNode.delayTime.value = Math.min(1.4, six * 3); sfxBus.gain.setTargetAtTime(song.pair ? 0.36 : 0.55, ctx.currentTime, 0.3); /* (the set is quieter, so what's played over it is too) */ for (const k in strips) if (strips[k].dly) strips[k].dly.gain.value = d ? 0.2 : 0;
  }

  function scheduleStep(t) {
    const M = song.meter; let bi = Math.floor(step / M), i = step % M;
    if (i === 0 && pending && next && next.style === pending && ready(next)) { styleKey = pending; pending = null; begin(next, t); return scheduleStep(t); } // (the studio changed: the new band comes in on the bar line)
    if (song.pair && i === 0) { // round again, until it's had its turn (four times through)
      if (pending && !next) { next = choose(pending); ask(needs(next)); }
      if (!pending && next && ready(next) && (next.now || bi >= song.bars.length)) { begin(next, t); return scheduleStep(t); }
      if (bi >= song.bars.length) { step = 0; bi = 0; song.pass++; }
      if (!pending && !next && song.pass >= 3 && bi === song.bars.length - 16) { const n = choose(styleKey); if (n.def.id === song.def.id) song.pass = -1; else { next = n; ask(needs(n)); } }
    }
    if (bi >= song.bars.length) { if (next && ready(next) && !pending) { begin(next, t); return scheduleStep(t); } if (!next) { next = choose(pending || styleKey); ask(needs(next)); } return; }
    if (i === 0) { song.e = mood(); toneLP.frequency.setTargetAtTime(Math.min(17000, (song.def.tone || 14500) * (0.86 + song.e * 0.3)), t, 0.4); if (!next && !song.pair && bi >= song.bars.length - 16) { next = choose(styleKey); ask(needs(next)); } }
    if (song.pair) { if (!song.on) startPair(t); return; }
    if (song.rec) { if (!song.on) startRec(t); return; }
    const six = 15 / song.tempo, e = song.e, tt = t + (i % 2 ? six * song.swing * 2 : 0), tr = song.def.trim || 1;
    for (const n of song.bars[bi].ev) {
      if (n.i !== i) continue; let v = n.v; const dr = n.role === 'drums';
      if (n.tag === 'ghost' && e < 0.4 || n.tag === 'extra' && e < 0.5) continue; if (n.tag === 'small' && e < 0.24 && i % 4) continue; // calm: fewer small notes
      if (dr) v *= 0.86 + e * 0.24; let at = tt + Math.random() * (dr ? 0.003 : n.role === 'pad' ? 0.02 : 0.009); v *= rand(0.94, 1.04);
      if (n.tag && n.tag.startsWith('strum')) at += Number(n.tag[5]) * 0.011;
      sound(at, n.inst, n.m, n.len * six * (n.role === 'mel' || n.role === 'mel2' ? 0.95 : 0.98), v * tr, n.role, false, Math.floor(Math.random() * (TAKES[n.inst] || 1)));
    }
    if (e > 0.74 && i % 2 && song.bars[bi].sec.mode === 'f' && !song.def.soft) sound(tt, 'shaker', null, 0, 0.35 * tr, 'drums', false, i % 3);
  }

  const LOOKAHEAD = 1.0;
  function tick() {
    if (!running || !ctx) return;
    if (waiting) { const n = needs(song), have = n.filter((k) => store.has(k)).length; if (have < n.length && !(ctx.currentTime - waitFrom > 8 && have > n.length * 0.7)) return; waiting = false; nextStepTime = ctx.currentTime + 0.12; tune(); ask(CORE); }
    upTick(); const six = 15 / song.tempo;
    // Notes are planned a full second ahead, so a busy page never makes one late. If it fell behind anyway (tab asleep), skip ahead instead of firing a burst.
    if (nextStepTime < ctx.currentTime + 0.02) { late++; while (nextStepTime < ctx.currentTime + 0.05) { nextStepTime += six; step++; } }
    while (nextStepTime < ctx.currentTime + LOOKAHEAD) { scheduleStep(nextStepTime); nextStepTime += 15 / song.tempo; step++; if (step > song.bars.length * song.meter && !(next && ready(next))) step = song.bars.length * song.meter; }
  }

  // ---------------------------------------------------------------- stings: the channel's four notes, in many moods
  let held = false;
  function duck(seconds, to) {
    if (held) return; // already silent for a cinematic -- don't let a sting bring it back
    const t = ctx.currentTime; duckGain.gain.cancelScheduledValues(t); duckGain.gain.setTargetAtTime(to, t, 0.08); duckGain.gain.setTargetAtTime(1, t + seconds, 0.6);
  }
  // [how long the music makes way, how far down it goes] -- tuned phrases need it nearly out, a tick doesn't
  const DUCK = { cut: [0.3, 0.6], card: [1, 0.3], kickoff: [6, 0.05], primetime: [7.5, 0.05], tick: [0.4, 0.7], champIntro: [4.4, 0.06], champion: [5, 0.05], jingle: [1.8, 0.12], replay: [1.4, 0.3], record: [3.4, 0.1], breaking: [3.4, 0.08], upset: [3.4, 0.08], final: [3.2, 0.12], td: [1.9, 0.22], bad: [1.8, 0.25], lead: [2, 0.2], handoff: [2.4, 0.3], alert: [1.2, 0.4], bump: [0.6, 0.6], dev: [1, 0.4], stamp: [1.6, 0.25], open: [6, 0.08] };
  function sting(kind) {
    if (!running || !ctx || waiting) return;
    const t = ctx.currentTime + 0.03, pro = styleKey.startsWith('pro') || /^champ(-pro)?$/.test(styleKey), casual = !pro && !(song && song.rec && !song.pair) /* (over a band's recording, both studios have the brass) */, pc = song ? song.root : 0, R = pc <= 5 ? 60 + pc : 48 + pc, third = song && song.minor ? 3 : 4;
    const [len, to] = DUCK[kind] || [1.5, 0.4]; duck(len, to); if (AMBIENT) { if (LIFTS[kind]) bring(...LIFTS[kind]); else if (kind === 'final') up.until = 0; } const syn = casual && !!(song && song.pair); // (the Family League's piece is all synths, and so are its stings)
    const up = { alert: 2.6, bad: 1.7, bump: 1.8, dev: 2.4, handoff: 2.1, jingle: 1.6, replay: 2.1, lead: 1.3, tick: 1.6, cut: 1.25 }[kind] || 1; // (the small ones are a note or two: lifted, so they carry over the music)
    const N = (inst, at, m, d, v = 1) => sound(t + at, inst, m, d, v * up, 'sting', true), D = (inst, at, v = 1, sec) => sound(t + at, inst, null, sec, v * Math.sqrt(up), 'drums', true, 0);
    const lead = syn ? 'lead' : casual ? 'marimba' : 'trumpet', body = syn ? 'synp' : casual ? 'uke' : 'brass', low = casual ? 'piano' : 'horn';
    const ch = (at, notes, d, v = 0.55, inst = body) => notes.forEach((n, j) => N(inst, at + (inst === 'uke' ? j * 0.014 : 0), R + n, d, v)), bass = (at, d, v = 0.9) => { N(casual ? 'piano' : 'pbass', at, R - (R > 60 ? 24 : 12), d, v); };
    // the signature: 5 1 2 5, on whatever instrument, with its last note held
    const sig = (at, beat, inst, v = 0.95, up = 0, last = 1) => { [[0, -5, 1], [1, 0, 1], [2, 2, 2], [4, 7, 0]].forEach(([b, iv, l]) => N(inst, at + b * beat, R + iv + up, l ? l * beat * 0.92 : last, v)); return at + 4 * beat; };
    const KEY = [0, third, 7, 12];
    switch (kind) {
      case 'breaking': { // urgent: racing low notes, the signature in brass, a big open chord
        D('whoosh', 0, 0.9, 0.55); D('roll', 0, 0.7, 0.55); for (let i = 0; i < 8; i++) N(casual ? 'piano' : 'strings', 0.05 + i * 0.0625, R - 12, 0.06, 0.4 + i * 0.05);
        const e = sig(0.55, 0.11, pro ? 'brass' : 'trumpet', 0.9, 0, 1.5); sig(0.55, 0.11, lead, 0.7, casual ? 12 : 0, 1.5); D('boom', 0.55, 0.8); D('kick', 0.55, 1); D('crash', e, 1); D('boom', e, 0.9); ch(e, [-12, -5, 2, 5], 0.55, 0.5, 'brass'); ch(e + 0.6, KEY.map((n) => n - (n === 12 ? 0 : 0)), 1.2, 0.5, 'brass'); bass(e, 1.6); D('kick', e + 0.6, 0.9); break; }
      case 'upset': // the floor drops out: a wrong-footed chord, then the signature turned minor
        D('boom', 0, 1); D('taiko', 0, 0.9); ch(0, [-12, -6, 0, 3], 0.55, 0.6, 'brass'); D('tomm', 0.24, 0.8); D('toml', 0.36, 0.9); N('strings', 0.5, R - 9 + 0, 1.9, 0.5); N('strings', 0.5, R - 12, 1.9, 0.5);
        [[0, 7], [1, 8], [2, 7], [3, 3]].forEach(([b, iv]) => N(low === 'piano' ? 'piano' : 'trumpet', 0.55 + b * 0.16, R + iv, b === 3 ? 1.1 : 0.15, 0.85)); D('taiko', 1.03, 1); D('crash', 1.03, 0.8); ch(1.03, [-12, -5, 0, 3], 1.3, 0.5, 'horn'); break;
      case 'final': { const e = sig(0, 0.13, lead, 0.85, 0, 1.3); ch(e, [-12, -5, 0, 4], 1.4, 0.5); if (pro) ch(e, [-12, -5, 4], 1.4, 0.35, 'horn'); bass(e, 1.4); D('crash', e, 0.8); D('kick', e, 1); N('celesta', e + 0.12, R + 19, 1, 0.5); N('celesta', e + 0.24, R + 24, 1, 0.5); break; }
      case 'td': { // touchdown: up in a flash, two punches
        [0, 4, 7, 12].forEach((iv, i) => N(lead, i * 0.065, R + iv, i === 3 ? 0.12 : 0.06, 0.8)); D('snare', 0.13, 0.5); D('snare', 0.195, 0.7);
        ch(0.33, [-5, 0, 4, 9], 0.16, 0.6, body); ch(0.52, [-5, 2, 7, 11], 0.75, 0.6, body); N(lead, 0.52, R + 14, 0.7, 0.8); D('kick', 0.33, 0.9); D('clap', 0.33, 0.8); D('kick', 0.52, 1); D('crash', 0.52, 0.8); bass(0.52, 0.7); break; }
      case 'bad': N(low, 0, R, 0.24, 0.8); N(low, 0.26, R - 1, 0.24, 0.75); N(low, 0.52, R - 2, 0.9, 0.75); N('strings', 0.52, R - 7, 0.9, 0.45); N('timp', 0.52, 43 + ((pc - 10 - 43) % 12 + 12) % 12 - 6, 1, 0.7); break;
      case 'lead': D('whoosh', 0, 0.8, 0.42); N(lead, 0.4, R + 2, 0.1, 0.8); N(lead, 0.52, R + 7, 0.7, 0.95); ch(0.52, [-5, 0, 4], 0.6, 0.45); D('kick', 0.52, 0.9); D('snare', 0.52, 0.5); D('crash', 0.52, 0.45); break;
      case 'handoff': { D('whooshd', 0, 0.75, 0.7); const e = sig(0.45, 0.12, casual ? body : 'celesta', 0.8, casual ? 0 : 12, 0.9); ch(e, [-12, 0, 4], 0.9, 0.35, casual ? body : 'strings'); break; }
      case 'jingle': { const e = sig(0, 0.14, 'marimba', 0.9, 0, 0.4); sig(0, 0.14, 'uke', 0.5, 0, 0.4); D('snap', 0.28, 0.8); D('snap', e, 0.9); N('marimba', e + 0.14, R + 9, 0.2, 0.8); N('marimba', e + 0.28, R + 7, 0.2, 0.8); N('marimba', e + 0.42, R + 12, 0.4, 1); ch(e + 0.42, [0, 4, 7], 0.4, 0.5, 'uke'); D('clap', e + 0.42, 0.7); break; } // commercial break: the signature, with a tail
      case 'replay': D('whooshd', 0, 0.9, 0.5); N(lead, 0.42, R + 7, 0.14, 0.75); N(lead, 0.57, R + 2, 0.14, 0.7); N(lead, 0.72, R, 0.5, 0.8); D('rim', 0.42, 0.7); break; // (the signature running backwards)
      case 'cut': D('kick', 0, 0.75); D('hat', 0, 0.8); D('rim', 0.01, 0.45); break;
      case 'card': D('whoosh', 0, 0.8, 0.46); D('boom', 0.45, 0.6); D('snare', 0.45, 0.5); ch(0.45, [-12, -5, 2, 7], 0.5, 0.55, 'brass'); break;
      case 'bump': D('whoosh', 0, 0.4, 0.42); N('celesta', 0.26, R + 14, 0.3, 0.5); N('celesta', 0.36, R + 19, 0.5, 0.55); break; // between segments: a breath and the signature's last two notes
      case 'dev': D('rim', 0, 0.7); D('rim', 0.12, 0.55); N(lead, 0.24, R + 2, 0.12, 0.65); N(lead, 0.38, R + 7, 0.4, 0.75); break;
      case 'stamp': D('boom', 0, 0.6); D('clap', 0, 0.6); D('snare', 0, 0.6); ch(0.04, [-12, -5, 0, 4], 0.9, 0.5); N(lead, 0.04, R + 7, 0.8, 0.6); break;
      case 'open': { // the cold open: strings gather under the title, the signature lands on it
        D('swell', 0, 0.9, 1.4); ch(0.05, [-12, -5, 2], 1.45, 0.4, 'strings'); ch(0.3, [-24, -12], 1.2, 0.45, 'horn'); const e = sig(0.92, 0.12, lead, 0.95, 0, 2.2); D('boom', e, 0.9); D('crash', e, 0.9); D('kick', e, 1); ch(e, [-12, -5, 0, 4], 2.4, 0.5, 'brass'); ch(e, [0, 4, 7], 2.6, 0.45, 'strings'); bass(e, 2); [0.25, 0.4, 0.55, 0.8].forEach((d, i) => N('celesta', e + d, R + [12, 16, 19, 24][i], 0.8, 0.5)); break; }
      case 'tick': D('rim', 0, 0.9); D('tomh', 0, 0.45); break;
      case 'kickoff': { // game day: drumroll, the signature wide open, a run of stabs, and a last hit on the logo wall
        D('roll', 0, 1, 1); D('whoosh', 0, 0.9, 1); let e = sig(1, 0.15, 'trumpet', 1, 0, 0.55); D('boom', 1, 0.9); D('kick', 1, 1); [0, 0.15, 0.3].forEach((d) => D('snare', 1 + d, 0.6)); ch(1, [-12, -5, 0], 0.5, 0.45, 'brass'); ch(e, [-12, -5, 0, 4], 0.32, 0.6, 'brass'); D('crash', e, 1); D('kick', e, 1);
        ch(1.98, [-7, 0, 5, 9], 0.24, 0.6, 'brass'); D('kick', 1.98, 1); D('snare', 1.98, 0.7); ch(2.28, [-5, 2, 7, 11], 0.24, 0.6, 'brass'); D('snare', 2.28, 0.8); ch(2.58, [-12, 0, 7, 12], 1.2, 0.6, 'brass'); N('trumpet', 2.58, R + 16, 1.1, 0.85); ch(2.58, [0, 4, 7], 1.7, 0.45, 'strings'); D('crash', 2.58, 1); D('kick', 2.58, 1); bass(2.58, 1.4);
        for (let i = 0; i < 6; i++) N('timp', 3.7 + i * 0.115, 43 + ((pc - 43) % 12 + 12) % 12 - (((pc - 43) % 12 + 12) % 12 > 6 ? 12 : 0), 0.3, 0.4 + i * 0.09); D('boom', 4.4, 0.9); D('crash', 4.4, 0.9); ch(4.4, [-24, -12, -5, 4, 7], 2.2, 0.55, 'brass'); N('trumpet', 4.4, R + 12, 2, 0.85); break; }
      case 'primetime': { // under the lights: low strings and drums in the dark, then the signature, slow, in the horns
        D('boom', 0, 0.9); ch(0, [-24, -17, -12, -9], 3.2, 0.55, 'strings'); D('whoosh', 0.9, 0.7, 1.1); D('whooshd', 2.1, 0.6, 1.1); [0, 0.5, 1, 1.25, 1.5].forEach((d, i) => D('taiko', 1.6 + d, 0.5 + i * 0.1));
        [[3.2, -5, 0.28], [3.5, 0, 0.28], [3.8, 2, 1]].forEach(([a, iv, d]) => { N('horn', a, R + iv, d, 1); N('trumpet', a, R + iv, d, 0.55); }); ch(3.8, [-14, -7, -2], 1, 0.45, 'brass'); D('swell', 3.6, 0.9, 1.3);
        N('trumpet', 4.9, R + 7, 2.4, 0.9); N('horn', 4.9, R + 7 - 12, 2.4, 0.8); ch(4.9, [-24, -12, -5, 0, 3], 2.5, 0.5, 'brass'); ch(4.9, [0, 3, 7], 2.8, 0.45, 'strings'); D('boom', 4.9, 1); D('crash', 4.9, 0.8); break; }
      case 'champIntro': { D('boom', 0, 0.8); ch(0, [-12, -5], 2, 0.45, 'strings'); [0.3, 0.6, 0.9, 1.05, 1.2].forEach((d, i) => D('taiko', d, 0.5 + i * 0.1)); D('swell', 0.7, 0.8, 1.4); const e = sig(1.3, 0.2, 'horn', 1, 0, 1.9); sig(1.3, 0.2, 'trumpet', 0.6, 0, 1.9); D('boom', e, 0.9); D('crash', e, 0.9); ch(e, [-12, -5, 0, 4], 2, 0.5, 'brass'); ch(e, [0, 4, 7], 2.3, 0.45, 'strings'); break; }
      case 'champion': { // the winner's fanfare: the signature three times over, climbing
        D('boom', 0, 1); D('roll', 0, 0.9, 1.1); sig(0, 0.11, 'trumpet', 0.9, 0, 0.16); let e = sig(0.55, 0.11, 'trumpet', 1, 5, 0.5); ch(0, [-12, -5, 0], 0.5, 0.45, 'brass'); ch(0.55, [-7, 0, 5], 0.45, 0.5, 'brass'); D('crash', e, 1); D('boom', e, 1); D('kick', e, 1); ch(e, [-7, 0, 5, 9], 0.5, 0.55, 'brass'); ch(e + 0.55, [-5, 2, 7, 11], 0.4, 0.55, 'brass'); N('trumpet', e + 0.55, R + 14, 0.4, 0.9); D('snare', e + 0.55, 0.8); D('swell', e + 0.2, 0.7, 0.8);
        ch(e + 1, [-24, -12, -5, 0, 4], 2.7, 0.55, 'brass'); ch(e + 1, [0, 4, 7, 12], 2.9, 0.45, 'strings'); N('trumpet', e + 1, R + 16, 2.5, 0.95); D('crash', e + 1, 1); D('boom', e + 1, 1); D('kick', e + 1, 1); [0.2, 0.35, 0.5, 0.65, 0.8, 1.1].forEach((d, i) => N('celesta', e + 1 + d, R + [12, 16, 19, 24, 28, 24][i], 0.8, 0.55)); break; }
      case 'record': [0, 4, 7, 12, 16].forEach((iv, i) => { N('marimba', i * 0.09, R + iv, 0.2, 0.7); N('celesta', i * 0.09, R + iv + 12, 0.4, 0.5); }); D('swell', 0, 0.6, 0.55); ch(0.55, [-12, -5, 0, 4], 1.7, 0.5); N(lead, 0.55, R + 19 - 12, 1.5, 0.85); D('boom', 0.55, 0.7); D('crash', 0.55, 0.9); bass(0.55, 1.5); break;
      default: N(lead, 0, R + 2, 0.1, 0.6); N(lead, 0.11, R + 7, 0.35, 0.7);
    }
  }

  // ---------------------------------------------------------------- public
  // One song by name (the recap's): it's what start() begins with, or it comes in on the next bar line if the band's already
  // playing. The usual rotation carries on after it.
  let wish = null;
  function play(id) { // (no name: the recap's over, so back to the desk's own)
    if (!id) { if (!AMBIENT || !running || !song) return false; if (song.pair && song.def.id !== 'green-room') { if (next && (!next.pair || next.def.id === 'green-room')) { next = null; pending = null; } return true; } if (waiting) return false; pending = styleKey; next = choose(styleKey); ask(needs(next)); return true; }
    const P = BOOK.PAIRS && BOOK.PAIRS[id], def = P ? { id, pair: P, title: P.title, bpm: P.bpm, band: { mel: ['synp'] } } : BOOK.SONGS.find((s) => s.id === id); if (!def || unplayable.has(id) && P) return false; const s = arrange(def, { shift: 0 }); s.style = pending || styleKey;
    if (!running) { wish = s; return true; }
    if (waiting) { song = s; waitFrom = ctx.currentTime; } else { next = s; pending = s.style; } ask(needs(s)); return true;
  }
  function start() {
    ensureCtx(); if (ctx.state === 'suspended') ctx.resume(); if (running) return;
    running = true; pending = null; next = null; song = wish || choose(styleKey); wish = null; song.style = styleKey; step = 0; waiting = true; waitFrom = ctx.currentTime; ask(needs(song)); ask(CORE); if (!held) { duckGain.gain.cancelScheduledValues(ctx.currentTime); duckGain.gain.setValueAtTime(1, ctx.currentTime); }
    master.gain.setTargetAtTime(volume, ctx.currentTime, 0.3); timer = setInterval(tick, 100); tick();
  }
  function stop() { running = false; clearInterval(timer); if (ctx) endRec(ctx.currentTime + 0.6, 0.3); if (ctx) master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2); }
  function setStyle(studio, daypart, champ) {
    const key = champ ? (AMBIENT ? (studio === 'casual' ? 'champ-casual' : 'champ-pro') : 'champ') : (studio === 'casual' ? 'casual' : 'pro') + '-' + (daypart === 'night' ? 'night' : 'day');
    if (!running) { styleKey = key; return; }
    if (key === (pending || styleKey)) return;
    if (key === styleKey) { pending = null; next = null; return; } // (switched back before the change happened)
    if (waiting) { styleKey = key; song = choose(key); ask(needs(song)); return; }
    pending = key; next = choose(key); ask(needs(next)); // it starts at the first bar line once its players are ready
  }
  function setVolume(v) { volume = clamp(Number(v) || 0, 0, 1); if (ctx && running) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.1); }
  // The driving beat under the kickoff roll call: the channel music drops out and this runs for `beats` beats
  // at `bpm`, building into each `rise` beat (where a league card or the finale lands). hold() semantics: the
  // music stays out until release(). Prime time is minor, with strings and big drums.
  function bed({ bpm, beats, prime, rise = [] }) {
    if (!running || !ctx) return;
    const t0 = ctx.currentTime + 0.05, b = 60 / bpm, pc = song ? song.root : 0, R = pc <= 5 ? 60 + pc : 48 + pc, N = (inst, t, m, d, v) => sound(t, inst, m, d, v, 'sting', true), D = (inst, t, v, sec) => sound(t, inst, null, sec, v, 'drums', true, 0);
    duckGain.gain.cancelScheduledValues(t0); duckGain.gain.setTargetAtTime(0, t0, 0.15); held = true;
    const prog = prime ? [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]] : [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [-5, -1, 2]], roots = prime ? [0, -4, 3, -2] : [0, -3, 5, -5];
    const hook = [[-5, 0], [0, 0.5], [2, 1], [7, 2]]; // the signature again, once every four bars
    for (let i = 0; i < beats; i++) {
      const t = t0 + i * b, bar = Math.floor(i / 4), q = bar % 4, ch2 = prog[q], fill = rise.includes(i + 1) || rise.includes(i + 2), bs = R + roots[q] - (R + roots[q] > 60 ? 24 : 12) - (R + roots[q] - (R + roots[q] > 60 ? 24 : 12) > 47 ? 12 : 0);
      D('kick', t, 0.95); if (i % 2) { D('snare', t, prime ? 0.75 : 0.65); if (!prime) D('clap', t, 0.4); } D('hat', t, 0.45); D(i % 4 === 3 ? 'hato' : 'hat', t + b / 2, 0.6); D('hat', t + b / 4, 0.25); D('hat', t + b * 0.75, 0.25); if (prime && i % 4 === 0) D('taiko', t, 0.7);
      N('pbass', t, bs, b * 0.42, 0.85); N('pbass', t + b / 2, bs + (i % 4 === 3 ? 12 : 0), b * 0.4, 0.7);
      if (i % 4 === 0) { ch2.forEach((n) => N('strings', t, R + n, b * 3.9, prime ? 0.55 : 0.35)); ch2.forEach((n) => N('brass', t, R + n - 12 * (n > 7 ? 1 : 0), b * 0.35, 0.5)); if (!prime) ch2.forEach((n) => N('brass', t + b * 1.5, R + n - 12 * (n > 7 ? 1 : 0), b * 0.3, 0.42)); }
      if (i % 16 === 12) for (const [iv, at] of hook) N('trumpet', t + at * b, R + iv, (iv === 7 ? 1.9 : iv === 2 ? 0.95 : 0.45) * b, 0.7);
      if (fill) for (let k = 0; k < 4; k++) D('snare', t + k * b / 4, 0.35 + k * 0.14);
      if (rise.includes(i + 2)) D('whoosh', t, 0.7, b * 2); if (rise.includes(i)) { D('boom', t, 0.7); D('crash', t, 0.8); }
    }
  }
  // Fade the channel music fully out (a cinematic is starting) and keep it out until release().
  function fadeTo(v, sec) { if (!ctx || !running) return; const t = ctx.currentTime; duckGain.gain.cancelScheduledValues(t); duckGain.gain.setValueAtTime(duckGain.gain.value, t); duckGain.gain.linearRampToValueAtTime(v, t + sec); }
  function hold(fade = 1.2) { held = true; fadeTo(0, fade); }
  function release(fade = 3) { held = false; fadeTo(1, fade); }
  // A video's own soundtrack (the roll call's song, muxed into its video) played through the master gain,
  // so the desk's volume slider sets it like everything else -- at a level matched to the channel music
  // (gain ~0.38 brings a mastered song, ~-11 dB RMS, to the channel music's ~-20 dB). Only while the desk's
  // sound is on: returns null otherwise (the video then stays muted). Call the returned function to unhook.
  const mediaSrc = new WeakMap(); let mediaGain = null;
  function media(el, gain = 0.38) {
    if (!running || !ctx) return null;
    let src = mediaSrc.get(el); if (!src) { src = ctx.createMediaElementSource(el); mediaSrc.set(el, src); }
    if (!mediaGain) { mediaGain = ctx.createGain(); mediaGain.connect(master); }
    mediaGain.gain.setValueAtTime(gain, ctx.currentTime); src.connect(mediaGain);
    return () => { try { src.disconnect(); } catch (e) { /* already */ } };
  }
  function nowPlaying() { return song ? { title: song.def.title, style: STYLES[song.style], sound: song.def.band.mel[0], key: song.keyName, tempo: song.tempo, form: song.form } : null; }
  function tap() { ensureCtx(); const d = ctx.createMediaStreamDestination(); comp.connect(d); return d.stream; } // (recording: a stream of the final mix)

  // ---- test hooks: play something into a file-like buffer, faster than real time (needs desk-synth.js on the page)
  async function _render(o) { // { song, seconds, from (bar), form, energy } or { sting, style, root } or { bed }
    { const d = BOOK.SONGS.find((q) => q.id === o.song), k = d && !o.notes && needs(arrange(d, { shift: 0 }))[0]; if (k && k.startsWith('rec|') && !store.get(k)) await fetchRec(k); }
    const keepAll = { ctx, master, comp, limiter, toneLP, musicBus, recBus, duckGain, sfxBus, revSend, dlySend, dlyNode, strips, song, next, step, nextStepTime, running, waiting, styleKey, energy, held, playing };
    const make = (keys) => { for (const k of keys) if (!store.get(k)) { const [n, m, r] = k.split('|'); keep(k, window.DeskSynth.make(n, m ? Number(m) : null, Number(r))); } };
    try {
      const sr = 44100, oc = new OfflineAudioContext(2, Math.round(sr * o.seconds), sr); ctx = null; buildGraph(oc); master.gain.value = 0.8; energy = o.energy != null ? o.energy : 0.55; held = false;
      const def = BOOK.SONGS.find((s) => s.id === o.song) || BOOK.SONGS.find((s) => s.style === (o.style || 'pro-day')) || BOOK.SONGS[0]; song = arrange(def, { shift: o.shift != null ? o.shift : 0, form: o.form, notes: o.notes }); song.style = def.style; styleKey = (o.sting || o.bed) && o.style || def.style; step = 0; if (o.only) for (const b of song.bars) b.ev = b.ev.filter((e) => e.role === o.only); next = song; running = true; waiting = false;
      if (o.sting || o.bed) { make(CORE); if (o.sting === 'thunder') thunder(1); else if (o.sting) sting(o.sting); else bed(o.bed); }
      else if (song.rec) { // (round again if it's wanted for longer than it lasts, each time as the last one rings out)
        const every = song.rec.lead + song.bars.length * song.meter * 15 / song.tempo; for (let t = 0.05; t < o.seconds; t += every) { song.on = false; step = 0; startRec(t); } playing = null; }
      else { make(needs(song)); song.e = energy; for (const b of song.bars) for (const e of b.ev) strip(e.role, e.inst); tune(); next = null; step = (o.from || 0) * song.meter; next = { style: 'x', needs: ['none'] }; let t = 0.05; while (t < o.seconds && step < song.bars.length * song.meter) { scheduleStep(t); t += 15 / song.tempo; step++; } }
      return oc.startRendering(); // (not waited for here: the live band has its things back before its next beat)
    } finally { ({ ctx, master, comp, limiter, toneLP, musicBus, recBus, duckGain, sfxBus, revSend, dlySend, dlyNode, strips, song, next, step, nextStepTime, running, waiting, styleKey, energy, held, playing } = keepAll); }
  }
  // The weather outside, very quietly under the music: rain as it falls, wind that comes and goes. Two loops of noise, made once.
  // Thunder a long way off: a low roll that swells and tumbles away over five or six seconds. Never a crack.
  let heard = 0;
  function thunder(k = 1) {
    const sr = ctx.sampleRate, n = Math.round(sr * 6.5), b = ctx.createBuffer(2, n, sr), bumps = Array.from({ length: 6 }, (_, i) => ({ t: 0.5 + i * 0.75 + Math.random() * 0.5, w: 0.35 + Math.random() * 0.5, a: (1 - i * 0.13) * (0.5 + Math.random() * 0.5) }));
    const env = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; let e = 0; for (const q of bumps) { const x = (t - q.t) / q.w; if (x > -4 && x < 6) e += q.a * Math.exp(-x * x * (x < 0 ? 1.4 : 0.35)); } env[i] = e * Math.min(1, t / 0.4) * Math.min(1, (6.5 - t) / 1.8); }
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let y = 0, z = 0; for (let i = 0; i < n; i++) { y += ((Math.random() * 2 - 1) - y) * 0.028; z += (y - z) * 0.05; d[i] = z * 9 * env[i]; } }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = 170; g.gain.value = 0.2 * (0.5 + 0.5 * k); s.connect(f); f.connect(g); g.connect(sfxBus); s.onended = () => { s.disconnect(); f.disconnect(); g.disconnect(); }; s.start();
  }
  let airG = null; const airWas = { rain: -1, wind: -1 };
  function weather({ rain = 0, wind = 0, booms = 0, boom = 0 } = {}) {
    if (!running || !ctx) return; if (booms > heard && boom) thunder(boom); heard = booms; if (!airG) { if (!rain && !wind) return; const sr = ctx.sampleRate, loop = (sec, fn) => { const n = Math.round(sr * sec), b = ctx.createBuffer(2, n, sr), x = Math.round(sr * 0.5); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c), a = fn(n + x); for (let i = 0; i < n; i++) d[i] = i < x ? a[i] * Math.sqrt(i / x) + a[n + i] * Math.sqrt(1 - i / x) : a[i]; } const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; return s; };
      const nz = () => Math.random() * 2 - 1, node = (s, type, f, q) => { const e = ctx.createBiquadFilter(), g = ctx.createGain(); e.type = type; e.frequency.value = f; e.Q.value = q; g.gain.value = 0; s.connect(e); e.connect(g); g.connect(sfxBus); s.start(); return { e, g }; };
      const r = loop(7, (n) => { const a = new Float32Array(n); let y = 0, z = 0; for (let i = 0; i < n; i++) { y += (nz() - y) * 0.42; if (Math.random() < 0.0009) z = 0.5 + Math.random() * 0.5; z *= 0.985; a[i] = y * 0.34 + nz() * z * 0.3; } return a; }), wd = loop(11, (n) => { const a = new Float32Array(n); let y = 0; for (let i = 0; i < n; i++) { y += (nz() - y) * 0.05; a[i] = y * 2.2; } return a; });
      airG = { rain: node(r, 'lowpass', 5200, 0.3), wind: node(wd, 'bandpass', 380, 0.7) }; const lf = ctx.createOscillator(), dp = ctx.createGain(); lf.frequency.value = 0.09; dp.gain.value = 130; lf.connect(dp); dp.connect(airG.wind.e.frequency); lf.start(); }
    for (const [k, v] of [['rain', rain * 0.2], ['wind', wind * 0.3]]) if (Math.abs(v - airWas[k]) > 0.002) { airWas[k] = v; airG[k].g.gain.setTargetAtTime(v, ctx.currentTime, 1.4); }
  }
  window.DeskMusic = { weather, setScene, lift: bring, keepLift, get ambient() { return AMBIENT; }, _set: () => ({ id: song && song.def.id, up: up.on, level: ctx ? +upAt(ctx.currentTime).toFixed(2) : 0, pass: song && song.pass, step, t0: playing && playing.t0, now: ctx && ctx.currentTime, bar: song && 240 / song.tempo, next: next && next.def.id }), _fits: (key, sc, at) => { const w = scene; scene = sc; const r = fits(key, at); scene = w; return r; }, _thunder: () => { ensureCtx(); thunder(1); }, play, setEnergy, pulse, get energy() { return +mood().toFixed(2); }, start, stop, setStyle, setHoliday, sting, bed, hold, release, media, setVolume, nowPlaying, tap, _choose: choose, _arrange: arrange, _tuneOf: tuneOf, _chordOf: chordOf, _render, _drums: DRUMS, _pending: () => ({ asked: asked.size, stored: store.size, waiting, pending, missing: song ? needs(song).filter((k) => !store.has(k)).length : null }), get _late() { return late; }, get running() { return running; }, get playing() { return running && !waiting; } };
})();
