// desk-music.js -- the News Desk's soundtrack, composed live in the browser.
//
// No audio files: every song is generated from a style (one per studio and
// time of day) by picking a key, tempo, chord progressions, drum and bass
// patterns, instrument tones and a melody motif at random, then arranging
// them into sections (intro, verse, chorus, breakdown...). A new song starts
// every couple of minutes, so it doesn't loop. Stings (breaking news, upset,
// final, touchdown, lead change, handoff) are short phrases in the same
// studio's sound, and the music ducks under them.
//
//   DeskMusic.start()                 call from a click (browsers require it)
//   DeskMusic.setStyle('pro', 'night') studio: pro|casual, daypart: day|night
//   DeskMusic.sting('breaking')       breaking|upset|final|td|bad|lead|handoff|alert|kickoff|primetime|tick
//   DeskMusic.setVolume(0..1), DeskMusic.stop(), DeskMusic.nowPlaying()
(function () {
  'use strict';
  let ctx = null, master, comp, musicBus, duckGain, sfxBus, reverb, revSend, noiseBuf;
  let running = false, timer = null;
  let style = null, styleKey = 'pro-day', pendingStyle = null;
  let song = null, nextStepTime = 0, step = 0, songStart = 0;
  let volume = 0.55;

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // ---------------------------------------------------------------- scales & harmony
  const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
    mixolydian: [0, 2, 4, 5, 7, 9, 10], harmonicMinor: [0, 2, 3, 5, 7, 8, 11], lydian: [0, 2, 4, 6, 7, 9, 11],
  };
  // Degree (0-based) -> chord tones in the scale, with optional 7th.
  function chordNotes(root, scale, degree, seventh) {
    const s = SCALES[scale], notes = [];
    for (const k of seventh ? [0, 2, 4, 6] : [0, 2, 4]) {
      const idx = degree + k, oct = Math.floor(idx / 7);
      notes.push(root + s[idx % 7] + 12 * oct);
    }
    return notes;
  }

  // ---------------------------------------------------------------- styles
  // Drum patterns: 16 steps per bar. k kick, s snare, h hat, o open hat, c clap, t tom, x shaker.
  const STYLES = {
    'pro-day': {
      name: 'Studio Daylight', tempo: [112, 128], swing: 0, scales: ['major', 'major', 'mixolydian'], roots: [55, 57, 58, 60, 62],
      progs: [[0, 4, 5, 3], [0, 5, 3, 4], [5, 3, 0, 4], [0, 3, 4, 4], [0, 2, 3, 4], [3, 4, 0, 0], [0, 4, 3, 4], [5, 4, 3, 4], [0, 6, 3, 4], [3, 0, 4, 5]],
      drums: [
        { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', o: '..............x.' },
        { k: 'x.....x.x.......', s: '....x.......x..x', h: 'xxxxxxxxxxxxxxxx', o: '' },
        { k: 'x..x..x...x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', o: '......x.......x.' },
        { k: 'x...x...x...x.x.', s: '....x..x....x...', h: '..x...x...x...x.', c: '....x.......x...' },
      ],
      bass: ['x.x.x.x.x.x.x.x.', 'x..x..x.x..x..x.', 'x...x.x.x...x.x.', 'x.xx..x.x.xx..x.'],
      comp: { inst: 'brass', rhythms: ['x.....x.....x...', 'x..x..x.........', '....x.......x...', 'x.......x..x....'] },
      lead: { inst: 'lead', density: 0.5, octave: 12 }, pad: 'strings', seventh: false, bassInst: 'pickBass',
    },
    'pro-night': {
      name: 'Primetime', tempo: [88, 104], swing: 0, scales: ['minor', 'dorian', 'minor'], roots: [50, 52, 53, 55, 57],
      progs: [[0, 5, 3, 4], [0, 3, 5, 4], [0, 6, 5, 4], [0, 5, 6, 4], [3, 4, 0, 0], [0, 3, 0, 4], [5, 6, 0, 0], [0, 2, 3, 4], [0, 6, 3, 4]],
      drums: [
        { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', t: '..............xx' },
        { k: 'x..x....x.......', s: '....x.......x...', h: 'x.xxx.x.x.xxx.x.', o: '' },
        { k: 'x.....x...x.....', s: '....x.......x...', h: '..x...x...x...x.', t: '............x.x.' },
        { k: 'x.......x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', c: '............x...' },
      ],
      bass: ['x.......x.......', 'x..x....x..x....', 'x.....x.x.......', 'x...x...x...x...'],
      comp: { inst: 'arp', rhythms: ['xxxxxxxxxxxxxxxx', 'x.x.x.x.x.x.x.x.', 'x.xxx.xxx.xxx.xx'] },
      lead: { inst: 'softKeys', density: 0.3, octave: 12 }, pad: 'darkPad', seventh: true, bassInst: 'subBass',
    },
    'casual-day': {
      name: 'Front Porch', tempo: [96, 116], swing: 0.12, scales: ['major'], roots: [55, 57, 60, 62, 64],
      progs: [[0, 3, 4, 3], [0, 4, 5, 3], [0, 3, 0, 4], [3, 4, 0, 5], [0, 1, 4, 0], [0, 5, 1, 4], [0, 3, 1, 4], [0, 4, 3, 0], [5, 3, 0, 4]],
      drums: [
        { k: 'x.......x.......', s: '....x.......x...', x: 'x.x.x.x.x.x.x.x.', c: '' },
        { k: 'x.....x.x.......', c: '....x.......x...', x: 'xxxxxxxxxxxxxxxx' },
        { k: 'x.......x..x....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
        { k: 'x...x...x...x...', c: '....x.......x...', x: '..x...x...x...x.' },
      ],
      bass: ['x...x...x...x...', 'x.....x.x.......', 'x...x.x.x...x...', 'x..x..x.x...x...'],
      comp: { inst: 'uke', rhythms: ['x.x.x.xxx.x.x.xx', 'x..x..x.x..x..x.', '..x...x...x...x.', 'x.xx.xx.x.xx.xx.'] },
      lead: { inst: 'marimba', density: 0.55, octave: 12 }, pad: null, seventh: false, bassInst: 'upright',
    },
    'champ': {
      name: 'Championship Anthem', tempo: [84, 94], swing: 0, scales: ['minor', 'major'], roots: [50, 52, 53, 55],
      progs: [[0, 5, 3, 4], [0, 3, 4, 4], [5, 3, 0, 4], [0, 5, 2, 4], [3, 4, 0, 0]],
      drums: [
        { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', t: '............x.x.' },
        { k: 'x.....x.x.......', s: '....x.......x...', c: '....x.......x...', h: 'x...x...x...x...', t: '..............xx' },
      ],
      bass: ['x.......x.......', 'x.....x.x.......'],
      comp: { inst: 'brass', rhythms: ['x...............', 'x.......x.......', 'x.....x.........'] },
      lead: { inst: 'softKeys', density: 0.35, octave: 12 }, pad: 'strings', seventh: false, bassInst: 'subBass',
    },
    'casual-night': {
      name: 'Couch Lo-Fi', tempo: [70, 86], swing: 0.22, scales: ['dorian', 'major'], roots: [50, 52, 53, 55, 57],
      progs: [[1, 4, 0, 0], [0, 5, 1, 4], [3, 2, 1, 0], [1, 4, 0, 5], [0, 3, 1, 4], [5, 1, 4, 0], [3, 4, 2, 5]],
      drums: [
        { k: 'x.........x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
        { k: 'x......x..x.....', s: '....x.......x...', h: 'x.xxx.x.x.xxx.x.' },
        { k: 'x.....x...x..x..', s: '....x.......x...', h: '..x...x...x...x.' },
      ],
      bass: ['x.......x.......', 'x.....x...x.....', 'x..x......x.....'],
      comp: { inst: 'rhodes', rhythms: ['x.......x.......', 'x.....x...x.....', '..x.......x.....'] },
      lead: { inst: 'flute', density: 0.25, octave: 12 }, pad: 'warmPad', seventh: true, bassInst: 'subBass', // (no vinyl crackle layer: it read as audio crackling)
    },
  };

  // Arrangements: each studio's other sounds. A song picks one (never the same one twice in a row), so the
  // channel keeps its character -- same tempo range and mood -- but the instruments, groove and feel change.
  // Anything not listed comes from the studio's base style above (its first arrangement).
  // (each arrangement's energy, 0 calm .. 1 driving: the desk's mood picks between them)
  Object.assign(STYLES['pro-day'], { energy: 0.7 }); Object.assign(STYLES['pro-night'], { energy: 0.45 }); Object.assign(STYLES['casual-day'], { energy: 0.6 });
  Object.assign(STYLES['casual-night'], { energy: 0.3 }); Object.assign(STYLES['champ'], { energy: 0.6 });
  STYLES['pro-day'].variants = [
    { label: 'Piano drive', energy: 0.6, tempo: [114, 124], comp: { inst: 'piano', len: 2, rhythms: ['x.x.x.x.x.x.x.x.', 'x..x..x...x..x..', 'x...x.x...x.x...'] }, lead: { inst: 'glock', density: 0.45, octave: 12 }, pad: 'strings', bassInst: 'pickBass' },
    { label: 'Funk clav', energy: 0.75, tempo: [100, 112], swing: 0.06, scales: ['mixolydian', 'dorian'], comp: { inst: 'clav', len: 1.5, rhythms: ['x..x.x...x.x..x.', '.x.x..x..x.x.x..', 'x.x..x.x..x..x..'] }, lead: { inst: 'vibes', density: 0.45, octave: 12 }, pad: null, bassInst: 'fingerBass',
      bass: ['x..x..x.x..x.x..', 'x.x...x.x..x..x.', 'x...x.x..xx.x...'],
      drums: [{ k: 'x..x..x...x.....', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx', o: '' }, { k: 'x.....x..x......', s: '....x..x....x...', h: 'x.x.x.x.x.x.x.x.', o: '..............x.' }] },
    { label: 'Synth pop', energy: 0.85, tempo: [118, 128], comp: { inst: 'pluck', mode: 'arp', rhythms: ['x.x.x.x.x.x.x.x.', 'x.xxx.x.x.xxx.x.'] }, lead: { inst: 'pluckLead', density: 0.5, octave: 12 }, pad: 'synthPad', bassInst: 'pickBass',
      drums: [{ k: 'x...x...x...x...', c: '....x.......x...', h: '..x...x...x...x.', o: '' }, { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', o: '......x.......x.' }] },
  ];
  STYLES['pro-night'].variants = [
    { label: 'Late show piano', energy: 0.25, tempo: [84, 96], comp: { inst: 'piano', len: 6, rhythms: ['x.......x.......', 'x.....x...x.....', 'x.......x..x....'] }, lead: { inst: 'vibes', density: 0.3, octave: 12 }, pad: 'warmPad', bassInst: 'subBass',
      drums: [{ k: 'x.......x.......', r: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' }, { k: 'x.....x...x.....', r: '....x.......x...', h: 'x.xxx.x.x.xxx.x.' }] },
    { label: 'Cinematic', energy: 0.7, tempo: [88, 100], scales: ['harmonicMinor'], seventh: false, progs: [[0, 5, 3, 4], [0, 3, 4, 4], [0, 5, 1, 4], [5, 3, 4, 4], [0, 3, 5, 4]], comp: { inst: 'pluck', mode: 'arp', rhythms: ['xxxxxxxxxxxxxxxx', 'x.x.x.x.x.x.x.x.'] }, lead: { inst: 'softKeys', density: 0.3, octave: 12 }, pad: 'strings', bassInst: 'subBass' },
    { label: 'Dark groove', energy: 0.6, tempo: [92, 102], comp: { inst: 'organ', len: 6, rhythms: ['x.......x.......', 'x.....x.........'] }, lead: { inst: 'pluckLead', density: 0.3, octave: 12 }, pad: null, bassInst: 'fingerBass',
      bass: ['x..x....x..x....', 'x.....x.x...x...', 'x.......x.x.....'] },
  ];
  STYLES['casual-day'].variants = [
    { label: 'Sunny keys', energy: 0.45, comp: { inst: 'piano', len: 2, rhythms: ['x..x..x.x..x..x.', 'x.x..x.x..x..x..', '..x...x...x...x.'] }, lead: { inst: 'glock', density: 0.5, octave: 12 }, bassInst: 'upright' },
    { label: 'Backyard funk', energy: 0.8, scales: ['mixolydian', 'major'], swing: 0.1, comp: { inst: 'clav', len: 1.5, rhythms: ['x..x.x...x.x..x.', '.x.x..x..x.x.x..'] }, lead: { inst: 'marimba', density: 0.5, octave: 12 }, bassInst: 'fingerBass',
      bass: ['x..x..x.x..x.x..', 'x.x...x.x..x..x.'] },
    { label: 'Whistle pop', energy: 0.55, comp: { inst: 'pluck', len: 2, rhythms: ['x.x.x.x.x.x.x.x.', 'x..x..x.x..x..x.'] }, lead: { inst: 'flute', density: 0.5, octave: 12 }, bassInst: 'upright' },
  ];
  STYLES['casual-night'].variants = [
    { label: 'Lo-fi piano', energy: 0.2, comp: { inst: 'piano', len: 6, rhythms: ['x.......x.......', 'x.....x...x.....', '..x.......x.....'] }, lead: { inst: 'vibes', density: 0.25, octave: 12 },
      drums: [{ k: 'x.........x.....', r: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' }, { k: 'x......x..x.....', r: '....x.......x...', h: '..x...x...x...x.' }] },
    { label: 'Jazz hop', energy: 0.55, swing: 0.25, comp: { inst: 'rhodes', mode: 'broken', len: 3, rhythms: ['x...x...x...x...', 'x.....x...x...x.'] }, lead: { inst: 'softKeys', density: 0.25, octave: 12 }, bassInst: 'fingerBass' },
    { label: 'Late organ', energy: 0.15, comp: { inst: 'organ', len: 10, rhythms: ['x...............', 'x.......x.......'] }, lead: { inst: 'flute', density: 0.25, octave: 12 }, pad: null },
  ];
  STYLES['champ'].variants = [
    { label: 'Orchestral', energy: 0.4, comp: { inst: 'piano', len: 6, rhythms: ['x.......x.......', 'x.....x.x.......'] }, lead: { inst: 'glock', density: 0.35, octave: 12 }, pad: 'strings' },
  ];

  // ---------------------------------------------------------------- audio plumbing
  let limiter = null;
  function ensureCtx() {
    if (ctx) return;
    buildGraph(new (window.AudioContext || window.webkitAudioContext)());
  }
  function buildGraph(c) {
    ctx = c;
    master = ctx.createGain(); master.gain.value = volume;
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    // A fast limiter at the very end, so stacked notes and stings can never
    // push the output past full scale (which distorts and crackles).
    limiter = ctx.createDynamicsCompressor(); limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.12;
    master.connect(comp); comp.connect(limiter); limiter.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.8;
    duckGain = ctx.createGain(); duckGain.gain.value = 1;
    musicBus.connect(duckGain); duckGain.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.55; // stings sit under the music, not on top of it
    sfxBus.connect(master);
    // Reverb from a generated impulse response.
    reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    reverb.buffer = ir;
    revSend = ctx.createGain(); revSend.gain.value = 0.22;
    revSend.connect(reverb); reverb.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }
  function out(node, bus, wet) {
    node.connect(bus || musicBus);
    if (wet) { const g = ctx.createGain(); g.gain.value = wet; node.connect(g); g.connect(revSend); }
  }
  function env(g, t, a, peak, d, sustain, r, end) {
    end = Math.max(end, t + a + d); // (a release scheduled before the decay ends made the level jump: a click)
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * sustain), t + a + d);
    g.gain.setValueAtTime(Math.max(0.0001, peak * sustain), end);
    g.gain.exponentialRampToValueAtTime(0.0001, end + r);
  }
  function noise(t, dur) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t, Math.random() * 2.5); s.stop(t + dur); return s; }

  // ---------------------------------------------------------------- instruments
  const tone = { bright: 1, detune: 6, mood: 1 }; // per-song timbre tweaks (mood: the reactive brightness)
  const INST = {
    kick(t, v = 1, bus) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); env(g, t, 0.002, 0.9 * v, 0.18, 0.001, 0.05, t + 0.2); o.connect(g); out(g, bus); o.start(t); o.stop(t + 0.35); },
    snare(t, v = 1, bus) { const n = noise(t, 0.25), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.7; env(g, t, 0.001, 0.45 * v, 0.12, 0.001, 0.05, t + 0.14); n.connect(f); f.connect(g); out(g, bus, 0.3); const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = 190; env(og, t, 0.001, 0.25 * v, 0.07, 0.001, 0.02, t + 0.08); o.connect(og); out(og, bus); o.start(t); o.stop(t + 0.15); },
    clap(t, v = 1, bus) { for (let i = 0; i < 3; i++) { const tt = t + i * 0.012, n = noise(tt, 0.2), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 1.2; env(g, tt, 0.001, 0.32 * v, i === 2 ? 0.15 : 0.02, 0.001, 0.03, tt + (i === 2 ? 0.16 : 0.025)); n.connect(f); f.connect(g); out(g, bus, 0.35); } },
    hat(t, v = 1, bus, open) { const n = noise(t, open ? 0.35 : 0.06), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'highpass'; f.frequency.value = 7500; env(g, t, 0.001, 0.16 * v, open ? 0.25 : 0.04, 0.001, 0.02, t + (open ? 0.27 : 0.05)); n.connect(f); f.connect(g); out(g, bus); },
    shaker(t, v = 1, bus) { const n = noise(t, 0.08), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = 6000; f.Q.value = 2; env(g, t, 0.015, 0.09 * v, 0.04, 0.001, 0.02, t + 0.06); n.connect(f); f.connect(g); out(g, bus); },
    tom(t, v = 1, bus, pitch = 110) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(pitch * 1.6, t); o.frequency.exponentialRampToValueAtTime(pitch, t + 0.15); env(g, t, 0.002, 0.6 * v, 0.3, 0.001, 0.1, t + 0.32); o.connect(g); out(g, bus, 0.3); o.start(t); o.stop(t + 0.5); },
    boom(t, v = 1, bus) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.8); env(g, t, 0.003, 1.0 * v, 0.9, 0.001, 0.2, t + 0.9); o.connect(g); out(g, bus, 0.5); o.start(t); o.stop(t + 1.3); const n = noise(t, 0.6), f = ctx.createBiquadFilter(), ng = ctx.createGain(); f.type = 'lowpass'; f.frequency.value = 900; env(ng, t, 0.001, 0.3 * v, 0.5, 0.001, 0.1, t + 0.5); n.connect(f); f.connect(ng); out(ng, bus, 0.6); },
    whoosh(t, dur = 0.8, v = 1, bus, up = true) { const n = noise(t, dur + 0.1), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(up ? 300 : 5000, t); f.frequency.exponentialRampToValueAtTime(up ? 6000 : 300, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35 * v, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(f); f.connect(g); out(g, bus, 0.6); },
    vinyl(t, dur, bus) { const n = noise(t, dur), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = 3000; f.Q.value = 0.4; g.gain.value = 0.012; n.connect(f); f.connect(g); out(g, bus); },

    pickBass(t, m, d, v = 1, bus) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); f.type = 'lowpass'; f.frequency.setValueAtTime(1400 * tone.bright * tone.mood, t); f.frequency.exponentialRampToValueAtTime(260, t + 0.15); env(g, t, 0.004, 0.36 * v, 0.12, 0.5, 0.06, t + d); o.connect(f); f.connect(g); out(g, bus); o.start(t); o.stop(t + d + 0.1); },
    subBass(t, m, d, v = 1, bus) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = mtof(m); env(g, t, 0.01, 0.5 * v, 0.2, 0.7, 0.12, t + d); o.connect(g); out(g, bus); o.start(t); o.stop(t + d + 0.2); },
    upright(t, m, d, v = 1, bus) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = mtof(m); f.type = 'lowpass'; f.frequency.value = 900; env(g, t, 0.006, 0.5 * v, 0.25, 0.2, 0.08, t + Math.min(d, 0.4)); o.connect(f); f.connect(g); out(g, bus); o.start(t); o.stop(t + d + 0.2); },

    brass(t, notes, d, v = 1, bus) { for (const m of notes) for (const det of [-tone.detune, tone.detune]) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det; f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.linearRampToValueAtTime(2600 * tone.bright * tone.mood, t + 0.05); f.frequency.exponentialRampToValueAtTime(900, t + d); env(g, t, 0.02, 0.07 * v, 0.1, 0.6, 0.12, t + d); o.connect(f); f.connect(g); out(g, bus, 0.25); o.start(t); o.stop(t + d + 0.2); } },
    strings(t, notes, d, v = 1, bus) { for (const m of notes) for (const det of [-9, 0, 9]) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det; f.type = 'lowpass'; f.frequency.value = 1400; env(g, t, 0.4, 0.022 * v, 0.3, 0.8, 0.6, t + d); o.connect(f); f.connect(g); out(g, bus, 0.5); o.start(t); o.stop(t + d + 0.8); } },
    darkPad(t, notes, d, v = 1, bus) { for (const m of notes) for (const det of [-12, 12]) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m - 12); o.detune.value = det; f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(900, t + d / 2); f.frequency.linearRampToValueAtTime(350, t + d); env(g, t, 0.8, 0.03 * v, 0.4, 0.8, 0.8, t + d); o.connect(f); f.connect(g); out(g, bus, 0.6); o.start(t); o.stop(t + d + 1); } },
    warmPad(t, notes, d, v = 1, bus) { for (const m of notes) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = mtof(m); env(g, t, 0.6, 0.035 * v, 0.4, 0.8, 0.7, t + d); o.connect(g); out(g, bus, 0.6); o.start(t); o.stop(t + d + 1); } },
    arp(t, m, d, v = 1, bus) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = mtof(m); f.type = 'lowpass'; f.frequency.value = 1800 * tone.bright * tone.mood; env(g, t, 0.003, 0.05 * v, 0.12, 0.001, 0.05, t + 0.13); o.connect(f); f.connect(g); out(g, bus, 0.4); o.start(t); o.stop(t + 0.3); },
    uke(t, notes, d, v = 1, bus) { notes.forEach((m, i) => { const tt = t + i * 0.012, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = mtof(m + 12); f.type = 'lowpass'; f.frequency.value = 3000; env(g, tt, 0.002, 0.06 * v, 0.25, 0.001, 0.05, tt + 0.28); o.connect(f); f.connect(g); out(g, bus, 0.2); o.start(tt); o.stop(tt + 0.45); }); },
    rhodes(t, notes, d, v = 1, bus) { for (const m of notes) { const c = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(); c.type = 'sine'; c.frequency.value = mtof(m); mod.frequency.value = mtof(m) * 2; mg.gain.setValueAtTime(mtof(m) * 1.2, t); mg.gain.exponentialRampToValueAtTime(5, t + 0.6); mod.connect(mg); mg.connect(c.frequency); env(g, t, 0.005, 0.07 * v, 0.9, 0.3, 0.4, t + d); c.connect(g); out(g, bus, 0.45); c.start(t); mod.start(t); c.stop(t + d + 0.6); mod.stop(t + d + 0.6); } },
    marimba(t, m, d, v = 1, bus) { for (const [mult, amp, dec] of [[1, 0.22, 0.5], [4, 0.05, 0.08], [10, 0.015, 0.03]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = mtof(m) * mult; env(g, t, 0.002, amp * v, dec, 0.001, 0.02, t + dec); o.connect(g); out(g, bus, 0.25); o.start(t); o.stop(t + dec + 0.1); } },
    softKeys(t, m, d, v = 1, bus) { const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = mtof(m); o2.frequency.value = mtof(m); o2.detune.value = 4; f.type = 'lowpass'; f.frequency.setValueAtTime(1600, t); f.frequency.exponentialRampToValueAtTime(700, t + Math.max(0.2, d)); env(g, t, 0.015, 0.045 * v, 0.35, 0.45, 0.25, t + d); o.connect(f); o2.connect(f); f.connect(g); out(g, bus, 0.35); o.start(t); o2.start(t); o.stop(t + d + 0.4); o2.stop(t + d + 0.4); },
    bell(t, m, d, v = 1, bus) { for (const [mult, amp] of [[1, 0.045], [2.76, 0.012], [5.4, 0.005]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = mtof(m) * mult; env(g, t, 0.002, amp * v, 1.2 / mult, 0.001, 0.1, t + 1.2 / mult); o.connect(g); out(g, bus, 0.6); o.start(t); o.stop(t + 1.6); } },
    lead(t, m, d, v = 1, bus) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(); o.type = 'square'; o.frequency.value = mtof(m); lfo.frequency.value = 5.5; lg.gain.value = 6; lfo.connect(lg); lg.connect(o.detune); f.type = 'lowpass'; f.frequency.value = 1700 * tone.bright * tone.mood; env(g, t, 0.02, 0.04 * v, 0.1, 0.7, 0.1, t + d); o.connect(f); f.connect(g); out(g, bus, 0.3); o.start(t); lfo.start(t); o.stop(t + d + 0.2); lfo.stop(t + d + 0.2); },
    // ---- more voices, each at a level matched to the ones above (a chord of these peaks about where brass/rhodes do)
    rim(t, v = 1, bus) { const n = noise(t, 0.06), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 3; env(g, t, 0.001, 0.22 * v, 0.03, 0.001, 0.02, t + 0.035); n.connect(f); f.connect(g); out(g, bus, 0.25); const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = 820; env(og, t, 0.001, 0.08 * v, 0.025, 0.001, 0.01, t + 0.03); o.connect(og); out(og, bus); o.start(t); o.stop(t + 0.08); },
    piano(t, notes, d, v = 1, bus) { for (const m of [].concat(notes)) { const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(Math.min(9000, mtof(m) * 8), t); f.frequency.exponentialRampToValueAtTime(Math.min(4000, mtof(m) * 3), t + 0.4); env(g, t, 0.003, 0.06 * v, 0.55, 0.28, 0.3, t + Math.max(0.2, d)); for (const [mult, amp] of [[1, 1], [2, 0.38], [3, 0.14], [4, 0.06]]) { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = mtof(m) * mult; o.detune.value = mult > 1 ? 2 : 0; og.gain.value = amp; o.connect(og); og.connect(f); o.start(t); o.stop(t + Math.max(0.2, d) + 0.5); } f.connect(g); out(g, bus, 0.35); } },
    clav(t, notes, d, v = 1, bus) { for (const m of [].concat(notes)) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = mtof(m); f.type = 'bandpass'; f.frequency.value = Math.min(3500, mtof(m) * 4); f.Q.value = 1.2; hp.type = 'highpass'; hp.frequency.value = 220; env(g, t, 0.002, 0.05 * v, 0.1, 0.18, 0.04, t + Math.min(d, 0.16)); o.connect(f); f.connect(hp); hp.connect(g); out(g, bus, 0.15); o.start(t); o.stop(t + Math.min(d, 0.16) + 0.1); } },
    pluck(t, notes, d, v = 1, bus) { for (const m of [].concat(notes)) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); f.type = 'lowpass'; f.Q.value = 2; f.frequency.setValueAtTime(3200 * tone.bright * tone.mood, t); f.frequency.exponentialRampToValueAtTime(380, t + 0.22); env(g, t, 0.003, 0.042 * v, 0.2, 0.08, 0.08, t + Math.min(d, 0.3)); o.connect(f); f.connect(g); out(g, bus, 0.35); o.start(t); o.stop(t + Math.min(d, 0.3) + 0.15); } },
    organ(t, notes, d, v = 1, bus) { for (const m of [].concat(notes)) { const g = ctx.createGain(); env(g, t, 0.03, 0.017 * v, 0.1, 0.85, 0.15, t + d); for (const [mult, amp] of [[0.5, 0.5], [1, 1], [2, 0.55], [3, 0.25]]) { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = mtof(m) * mult; og.gain.value = amp; o.connect(og); og.connect(g); o.start(t); o.stop(t + d + 0.3); } out(g, bus, 0.3); } },
    synthPad(t, notes, d, v = 1, bus) { for (const m of [].concat(notes)) for (const det of [-7, 7]) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det; f.type = 'lowpass'; f.frequency.value = 1000; env(g, t, 0.6, 0.016 * v, 0.4, 0.8, 0.7, t + d); o.connect(f); f.connect(g); out(g, bus, 0.5); o.start(t); o.stop(t + d + 0.9); } },
    fingerBass(t, m, d, v = 1, bus) { const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = mtof(m); o2.frequency.value = mtof(m); f.type = 'lowpass'; f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.2); env(g, t, 0.005, 0.25 * v, 0.25, 0.35, 0.07, t + Math.min(d, 0.45)); o.connect(f); o2.connect(f); /* (two oscillators: 0.25 each peaks with the other basses) */ f.connect(g); out(g, bus); o.start(t); o2.start(t); o.stop(t + d + 0.2); o2.stop(t + d + 0.2); },
    vibes(t, m, d, v = 1, bus) { for (const [mult, amp, dec] of [[1, 0.075, 1.3], [4, 0.01, 0.25]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = mtof(m) * mult; env(g, t, 0.003, amp * v, dec, 0.001, 0.1, t + dec); o.connect(g); out(g, bus, 0.45); o.start(t); o.stop(t + dec + 0.2); } },
    glock(t, m, d, v = 1, bus) { INST.bell(t, m + 12, d, 0.85 * v, bus); },
    pluckLead(t, m, d, v = 1, bus) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); f.type = 'lowpass'; f.frequency.setValueAtTime(2800 * tone.bright * tone.mood, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.3); env(g, t, 0.004, 0.05 * v, 0.25, 0.25, 0.1, t + Math.max(0.12, d)); o.connect(f); f.connect(g); out(g, bus, 0.35); o.start(t); o.stop(t + d + 0.3); },
    flute(t, m, d, v = 1, bus) { const o = ctx.createOscillator(), g = ctx.createGain(), n = noise(t, d + 0.35), nf = ctx.createBiquadFilter(), ng = ctx.createGain(); o.type = 'sine'; o.frequency.value = mtof(m); env(g, t, 0.06, 0.08 * v, 0.1, 0.8, 0.15, t + d); nf.type = 'bandpass'; nf.frequency.value = mtof(m) * 2; env(ng, t, 0.06, 0.008 * v, 0.1, 0.8, 0.12, t + d); o.connect(g); out(g, bus, 0.5); n.connect(nf); nf.connect(ng); out(ng, bus); o.start(t); o.stop(t + d + 0.3); },
  };

  // ---------------------------------------------------------------- song generator
  // Melody rhythms (2 bars of 16ths). Simple, repeatable and on the beat.
  const MEL_RHYTHMS = {
    pro: ['x...x...x.x.....x...x...x...x...', 'x..x..x.....x...x..x..x...x.....', '..x...x...x.x...x...x...x.......', 'x.....x...x.....x.....x.x.x.....',
      'x.x.x...x.......x.x.x...x...x...', 'x...x.x.....x...x...x.x...x.....', '....x.x.x...x...x.......x.x.....', 'x..x..x.x.......x..x..x.x.x.....'],
    calm: ['x.......x...x...x.......x.......', 'x.....x.....x...x...........x...', '....x.......x.......x...x.......', 'x...........x...x.......x.......',
      'x.......x.......x...x...x.......', '....x...x...x...........x.......', 'x.....x.........x.....x...x.....', 'x...x.......x...x...............'],
  };
  // Voice a chord near the previous one (smooth movement, no octave jumps).
  function voice(pcs, prev, lo, hi) {
    const cands = [];
    for (let inv = 0; inv < pcs.length; inv++) {
      for (let base = Math.floor((lo - 12) / 12) * 12; base <= hi; base += 12) { // (octaves counted from C: base + pitch class must be that pitch class -- starting at lo put every chord a fifth off)
        const notes = []; let last = -Infinity;
        for (let k = 0; k < pcs.length; k++) { let n = base + pcs[(inv + k) % pcs.length]; while (n <= last) n += 12; notes.push(n); last = n; }
        if (notes[0] >= lo && notes[notes.length - 1] <= hi + 4) cands.push(notes);
      }
    }
    if (!cands.length) return pcs.map((pc) => lo + ((pc - lo) % 12 + 12) % 12);
    if (!prev) return cands.sort((x, y) => Math.abs(x[0] - (lo + 5)) - Math.abs(y[0] - (lo + 5)))[0];
    const cost = (c) => c.reduce((sum, n, k) => sum + Math.abs(n - (prev[k] != null ? prev[k] : prev[prev.length - 1])), 0);
    return cands.sort((x, y) => cost(x) - cost(y))[0];
  }
  function scaleDegreeNote(root, scale, deg) { const sc = SCALES[scale]; const o = Math.floor(deg / 7); return root + sc[((deg % 7) + 7) % 7] + 12 * o; }

  // Song shapes: sections of [bars, which progression, what's playing]. Picked per song, so songs don't all
  // follow the same road map. 'up' sections lift the key a whole step for the last chorus (a classic pop move).
  const PARTS = {
    intro: { drums: 'light', bass: 0, comp: 1, lead: 0, pad: 1 }, verse: { drums: 'A', bass: 1, comp: 1, lead: 1, pad: 0 },
    verseLow: { drums: 'A', bass: 1, comp: 1, lead: 0, pad: 1 }, chorus: { drums: 'B', bass: 1, comp: 1, lead: 1, pad: 1, alt: 1 },
    lift: { drums: 'A', bass: 1, comp: 1, lead: 1, pad: 1 }, breakdown: { drums: 'light', bass: 1, comp: 1, lead: 0, pad: 1 },
    bridge: { drums: 'light', bass: 1, comp: 0, lead: 1, pad: 1 }, half: { drums: 'half', bass: 1, comp: 1, lead: 1, pad: 1, alt: 1 },
    end: { drums: 'end', bass: 1, comp: 0, lead: 0, pad: 1 },
  };
  const FORMS = [
    [[4, 'A', 'intro'], [8, 'A', 'verse'], [8, 'B', 'chorus'], [8, 'A', 'lift'], [4, 'B', 'breakdown'], [8, 'B', 'chorus'], [8, 'A', 'lift'], [2, 'A', 'end']],
    [[4, 'A', 'intro'], [8, 'A', 'verseLow'], [8, 'B', 'chorus'], [8, 'A', 'verse'], [8, 'B', 'chorus'], [4, 'C', 'bridge'], [8, 'B', 'chorus', 2], [2, 'B', 'end', 2]],
    [[2, 'A', 'intro'], [8, 'A', 'verse'], [8, 'B', 'chorus'], [8, 'C', 'half'], [8, 'B', 'chorus'], [8, 'A', 'lift'], [2, 'A', 'end']],
    [[4, 'C', 'intro'], [8, 'A', 'verse'], [8, 'A', 'lift'], [8, 'B', 'chorus'], [4, 'C', 'breakdown'], [8, 'B', 'chorus', 2], [2, 'B', 'end', 2]],
  ];
  const lastPick = {}; // style -> last arrangement / form / progression, so the next song differs
  // Reactive mood: the desk sets an energy level (0 calm .. 1 intense) from what's happening -- close games,
  // how many are live, recent big plays -- and big moments add a lift that fades over a couple of minutes.
  // It never cuts the song: it shapes the groove bar by bar (sparser drums when calm, ghost notes and a bit
  // more brightness when intense) and leans the next song's arrangement and tempo toward the mood.
  let energy = 0.5, lift = 0, liftAt = 0;
  const nowSec = () => (ctx ? ctx.currentTime : Date.now() / 1000);
  function mood() { const l = lift * Math.exp(-Math.max(0, nowSec() - liftAt) / 90); return Math.max(0, Math.min(1, energy + l)); }
  function setEnergy(e) { energy = Math.max(0, Math.min(1, Number(e) || 0)); }
  function pulse(amount = 0.25) { lift = Math.min(0.45, lift * Math.exp(-Math.max(0, nowSec() - liftAt) / 90) + amount); liftAt = nowSec(); }
  // pick an arrangement near the mood (and not the last one): a weighted draw, so it still varies
  function pickVariant(vars, not) {
    const e = mood(), c = vars.filter((x) => x !== not), pool = c.length ? c : vars;
    const w = pool.map((x) => Math.exp(-((((x.energy != null ? x.energy : 0.5) - e) / 0.3) ** 2)) + 0.08);
    let r = Math.random() * w.reduce((a2, b2) => a2 + b2, 0); for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; } return pool[pool.length - 1];
  }
  const pickNot = (arr, not) => { const c = arr.filter((x) => x !== not); return pick(c.length ? c : arr); };
  function makeSong(base, force) {
    const vars = [base].concat(base.variants || []), mem = lastPick[base.name] || (lastPick[base.name] = {});
    const v = force != null ? vars[force] : pickVariant(vars, mem.v); mem.v = v; // (force: tests pick one)
    const st = v === base ? base : Object.assign({}, base, v);
    const scale = pick(st.scales), root = pick(st.roots) % 12;
    const e0 = mood(), tspan = st.tempo[1] - st.tempo[0], tempo = Math.round(st.tempo[0] + tspan * Math.min(1, Math.max(0, rand(-0.25, 0.25) + 0.25 + e0 * 0.5))); // (livelier mood: the faster end of the range)
    const progA = pickNot(st.progs, mem.prog), progB = pickNot(st.progs.filter((p) => p !== progA), mem.prog) || progA;
    const progC = pick(st.progs.filter((p) => p !== progA && p !== progB)) || progB; mem.prog = progA;
    const drums = pick(st.drums), drumsB = Math.random() < 0.5 ? drums : pick(st.drums);
    const bass = pick(st.bass), comp = pick(st.comp.rhythms), compB = Math.random() < 0.5 ? comp : pick(st.comp.rhythms);
    const calm = st.lead.density < 0.4;
    // Melody: a 2-bar rhythm, and a contour of small steps (scale degrees
    // relative to the chord root). Bars 1-2 state it, bars 3-4 repeat it and
    // land on the root. Same idea all song long, so it's singable, not random.
    const rhythm = pick(MEL_RHYTHMS[calm ? 'calm' : 'pro']);
    const onsets = [...rhythm].map((c, i) => (c === 'x' ? i : -1)).filter((i) => i >= 0);
    let d = pick([0, 2, 4]); const contour = [];
    for (let k = 0; k < onsets.length; k++) {
      if (onsets[k] % 8 === 0) d = [0, 2, 4].reduce((b, x) => (Math.abs(x - d) < Math.abs(b - d) ? x : b), 0); // strong beats: a chord tone
      contour.push(d);
      d += pick([-1, -1, 1, 1, 0, 2, -2]); d = Math.max(-2, Math.min(6, d));
    }
    const answer = contour.slice(); answer[answer.length - 1] = 0; if (answer.length > 1) answer[answer.length - 2] = Math.min(answer[answer.length - 2], 2);
    const form = pickNot(FORMS, mem.form); mem.form = form;
    const P = { A: progA, B: progB, C: progC }, plan = [];
    for (const [n, pk, part, shift] of form) for (let i = 0; i < n; i++) plan.push({ prog: P[pk], parts: PARTS[part], bar: i, shift: shift || 0 });
    tone.bright = rand(0.92, 1.08); tone.detune = rand(5, 8);
    const melBase = (st.lead.octave >= 12 ? 72 : 60) - (calm ? 5 : 0);
    return { scale, root, tempo, progA, progB, drums, drumsB, bass, comp, compB, rhythm, contour, answer, plan, st, prevVoicing: null, curBar: -1, voicing: null, bassNote: 40, melBase,
      variant: v === base ? (base.label || base.name) : v.label,
      keyName: ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][root] + ' ' + scale };
  }

  // Groove velocities: accents on the beat, softer off-beats (feels human, stays steady).
  const HAT_VEL = [1, 0.45, 0.7, 0.45, 0.9, 0.45, 0.7, 0.5, 1, 0.45, 0.7, 0.45, 0.9, 0.45, 0.75, 0.55];

  function scheduleStep(t) {
    const s = song, st = s.st, barIdx = Math.floor(step / 16), i = step % 16;
    if (barIdx >= s.plan.length) { // song over: next one (and any pending style switch)
      if (pendingStyle) { styleKey = pendingStyle; style = STYLES[styleKey]; pendingStyle = null; }
      song = makeSong(style); step = 0; songStart = t; return scheduleStep(t);
    }
    const bar = s.plan[barIdx], parts = bar.parts, deg = bar.prog[bar.bar % 4], root = s.root + bar.shift;
    if (s.curBar !== barIdx) {
      s.curBar = barIdx; s.e = mood(); tone.mood = 0.94 + s.e * 0.12; // (the mood, read once a bar: brightness follows it)
      const pcs = chordNotes(root, s.scale, deg, st.seventh).map((n) => ((n % 12) + 12) % 12);
      s.voicing = voice(pcs, s.prevVoicing, 55, 67); s.prevVoicing = s.voicing;
      const rootPc = pcs[0]; s.bassNote = 36 + ((rootPc - 36) % 12 + 12) % 12; if (s.bassNote < 38) s.bassNote += 12; // E2..D#3
    }
    const chord = s.voicing;
    const sixteenth = 60 / s.tempo / 4;
    const tt = t + (i % 2 === 1 ? sixteenth * st.swing : 0);
    // Drums: the pattern, steady accents, and a short fill only at the end of each 8-bar phrase.
    const kit = parts.drums === 'B' ? s.drumsB : s.drums;
    const phraseEnd = bar.bar % 8 === 7 && i >= 12;
    if (parts.drums === 'light') { if (i === 0 || i === 8) INST.kick(tt, 0.55); if (i % 4 === 2) (kit.x ? INST.shaker : INST.hat)(tt, 0.5); }
    else if (parts.drums === 'half') { // half time: the same groove at half speed, sparser
      if (i === 0 || (i === 10 && kit.k && kit.k[10] === 'x')) INST.kick(tt, 0.95);
      if (i === 8) (kit.r ? INST.rim : INST.snare)(tt, 0.8);
      if (i % 4 === 0) (kit.x ? INST.shaker : INST.hat)(tt, HAT_VEL[i] * 0.7);
    }
    else if (parts.drums === 'end') { if (i === 0 && bar.bar === 1) { INST.kick(tt, 1); INST.boom(tt, 0.3); } if (bar.bar === 0 && i >= 12) INST.snare(tt, 0.25 + (i - 12) * 0.08); }
    else if (parts.drums) {
      const e = s.e != null ? s.e : 0.5, hit0 = (p) => p && p[i] === 'x';
      // calm: drop the off-beat hats and the extra kicks; intense: soft ghost hats fill the gaps
      const hit = (p) => hit0(p) && !(e < 0.3 && ((p === kit.h && i % 2 === 1) || (p === kit.k && i % 4 !== 0) || p === kit.o));
      if (e > 0.72 && kit.h && kit.h[i] !== 'x' && i % 2 === 1) INST.hat(tt, 0.22 + (e - 0.72) * 0.5);
      if (hit(kit.k)) INST.kick(tt, 1);
      if (phraseEnd && st.lead.density >= 0.4) INST.snare(tt, 0.3 + (i - 12) * 0.12);
      else { if (hit(kit.s)) INST.snare(tt, 0.85); if (hit(kit.c)) INST.clap(tt, 0.8); if (hit(kit.r)) INST.rim(tt, 0.8); }
      if (hit(kit.h)) INST.hat(tt, HAT_VEL[i] * 0.85);
      if (hit(kit.o)) INST.hat(tt, 0.55, null, true);
      if (hit(kit.x)) INST.shaker(tt, HAT_VEL[i]);
      if (hit(kit.t)) INST.tom(tt, 0.55, null, i % 4 === 2 ? 98 : 130);
    }
    // Bass: the chord root, locked to its pattern (octave pop on the last 8th of the bar).
    if (parts.bass && s.bass[i] === 'x') INST[st.bassInst](tt, s.bassNote + (i === 14 && st.lead.density >= 0.4 ? 12 : 0), sixteenth * 1.8, i % 4 === 0 ? 1 : 0.8);
    // Comping: steady rhythm on the smoothly-voiced chord.
    const crh = parts.alt ? s.compB : s.comp;
    if (parts.comp && crh[i] === 'x') {
      const mode = st.comp.mode || (st.comp.inst === 'arp' ? 'arp' : 'chord'), len = sixteenth * (st.comp.len || (st.comp.inst === 'rhodes' ? 6 : 2.5));
      if (mode === 'arp') INST[st.comp.inst](tt, chord[(i >> 1) % chord.length] + 12, sixteenth * 1.5, i % 4 === 0 ? 1 : 0.7); // (one chord tone at a time)
      else if (mode === 'broken') INST[st.comp.inst](tt, i % 8 === 0 ? chord.slice(0, 1) : chord.slice(1), len, i % 8 === 0 ? 0.9 : 0.75); // (the low note, then the rest)
      else INST[st.comp.inst](tt, chord, len, 1);
    }
    // Pad: once per bar
    if (st.pad && parts.pad && i === 0) INST[st.pad](tt, chord, sixteenth * 16, 1);
    // Lead: the motif over the current chord (degrees relative to the chord root), answered every other 2 bars.
    if (parts.lead) {
      const pos = (bar.bar % 2) * 16 + i;
      if (s.rhythm[pos] === 'x') {
        const k = [...s.rhythm.slice(0, pos)].filter((c) => c === 'x').length;
        const shape = bar.bar % 4 >= 2 ? s.answer : s.contour;
        let note = scaleDegreeNote(root, s.scale, deg + shape[k]);
        // Octave closest to the previous melody note, kept inside the melody's range.
        const ref = s.lastMel != null ? s.lastMel : s.melBase + 5;
        note += 12 * Math.round((ref - note) / 12);
        while (note < s.melBase - 2) note += 12; while (note > s.melBase + 16) note -= 12;
        s.lastMel = note;
        let len = 1; while (len < 6 && pos + len < 32 && s.rhythm[pos + len] !== 'x') len++;
        INST[st.lead.inst](tt, note, sixteenth * len * 0.85, pos % 8 === 0 ? 1 : 0.8);
      }
    }
    if (st.vinyl && i === 0 && bar.bar % 2 === 0) INST.vinyl(tt, sixteenth * 32);
  }

  const LOOKAHEAD = 1.0; let late = 0;
  function tick() {
    if (!running || !ctx) return;
    // Notes are planned a full second ahead, so the page being busy for a
    // moment (charts, data loading) never makes a note start late -- a late
    // note begins mid-fade and pops. If it fell behind anyway (tab asleep),
    // skip ahead instead of firing a burst of overdue notes.
    if (nextStepTime < ctx.currentTime + 0.02) { late++; const st = 60 / song.tempo / 4; while (nextStepTime < ctx.currentTime + 0.05) { nextStepTime += st; step++; } }
    while (nextStepTime < ctx.currentTime + LOOKAHEAD) {
      scheduleStep(nextStepTime);
      nextStepTime += 60 / song.tempo / 4;
      step++;
    }
  }

  // ---------------------------------------------------------------- stings
  function duck(seconds) {
    if (held) return; // already silent for a cinematic -- don't let a sting bring it back
    const t = ctx.currentTime;
    duckGain.gain.cancelScheduledValues(t);
    duckGain.gain.setTargetAtTime(0.5, t, 0.08);
    duckGain.gain.setTargetAtTime(1, t + seconds, 0.6);
  }
  function sting(kind) {
    if (!running || !ctx) return;
    const t = ctx.currentTime + 0.03, pro = styleKey.startsWith('pro'), night = styleKey.endsWith('night');
    const root = song ? 60 + song.root : 60, B = sfxBus;
    const chordHit = (notes, at, d) => (pro ? INST.brass : INST.rhodes)(at, notes, d, 0.9, B);
    const notePlay = (m, at, d) => (pro ? INST.softKeys : INST.marimba)(at, m, d * 1.4, pro ? 1.1 : 0.8, B);
    duck({ cut: 0.3, card: 1, kickoff: 6, primetime: 7.5, tick: 0.4, champIntro: 4, champion: 4.5, jingle: 1.6, replay: 1.4, record: 3.4, breaking: 3.2, upset: 3, final: 3.2, td: 1.6, bad: 1.8, lead: 2, handoff: 2.4, alert: 1.2, bump: 0.5, dev: 1.0, stamp: 1.6, open: 6 }[kind] || 1.5);
    switch (kind) {
      case 'breaking':
        INST.whoosh(t, 0.6, 1, B);
        [0, 0.09, 0.18].forEach((d, i) => chordHit([root + i * 2, root + 4 + i * 2, root + 7 + i * 2], t + 0.55 + d, 0.08));
        chordHit([root + 5, root + 9, root + 12, root + 17], t + 0.85, 1.0);
        INST.boom(t + 0.85, 0.9, B); for (let i = 0; i < 6; i++) INST.snare(t + 0.4 + i * 0.07, 0.25 + i * 0.08, B);
        break;
      case 'upset':
        INST.boom(t, 1, B); chordHit([root - 12, root + 3 - 12, root + 6 - 12], t, 0.5); chordHit([root, root + 3, root + 6, root + 10], t + 0.35, 1.2); INST.tom(t + 0.2, 0.9, B, 80); INST.tom(t + 0.3, 0.9, B, 70);
        break;
      case 'final':
        [0, 4, 7, 12].forEach((iv, i) => notePlay(root + iv, t + i * 0.12, 0.2));
        chordHit([root, root + 4, root + 7, root + 12], t + 0.5, 1.4); INST.kick(t + 0.5, 1, B); INST.hat(t + 0.5, 1, B, true);
        break;
      case 'td':
        [0, 4, 7].forEach((iv, i) => notePlay(root + 12 + iv, t + i * 0.08, 0.12)); INST.clap(t + 0.24, 1, B); chordHit([root + 7, root + 11, root + 14], t + 0.26, 0.4);
        break;
      case 'bad':
        notePlay(root + 7, t, 0.25); notePlay(root + 6, t + 0.28, 0.25); notePlay(root + 5, t + 0.56, 0.6); INST.tom(t + 0.56, 0.6, B, 70);
        break;
      case 'lead':
        INST.whoosh(t, 0.45, 0.8, B); notePlay(root + 7, t + 0.42, 0.15); notePlay(root + 12, t + 0.56, 0.4); INST.kick(t + 0.56, 0.8, B);
        break;
      case 'handoff':
        INST.whoosh(t, 0.7, 0.6, B, false); notePlay(root + 12, t + 0.6, 0.5); notePlay(root + 19, t + 0.75, 0.6);
        break;
      case 'jingle': // commercial break: a little 5-note ditty
        [0, 4, 7, 9, 12].forEach((iv, i) => INST.marimba(t + i * 0.13, root + 12 + iv, 0.2, 1.5, B)); INST.clap(t + 0.65, 0.6, B);
        break;
      case 'replay':
        INST.whoosh(t, 0.5, 0.9, B, false); notePlay(root + 7, t + 0.45, 0.2); notePlay(root, t + 0.62, 0.5);
        break;
      case 'cut': // roll call: one beat per team
        INST.kick(t, 0.6, B); INST.hat(t, 0.5, B); INST.tom(t + 0.01, 0.25, B, 220);
        break;
      case 'card': // roll call: a league's title card
        INST.whoosh(t, 0.5, 0.8, B); INST.boom(t + 0.45, 0.6, B); chordHit([root, root + 7, root + 12], t + 0.45, 0.4);
        break;
      case 'bump': // between segments: a soft whoosh and one bright note (quiet: it's a transition, not news)
        INST.whoosh(t, 0.45, 0.45, B); INST.bell(t + 0.32, root + 19, 0.6, 0.7, B);
        break;
      case 'dev': // a developing story: two quick ticks and a rising pair
        INST.rim(t, 0.6, B); INST.rim(t + 0.12, 0.5, B); notePlay(root + 7, t + 0.24, 0.14); notePlay(root + 12, t + 0.38, 0.3);
        break;
      case 'stamp': // FINAL stamped on the winner's badge: a thud and a chord
        INST.boom(t, 0.6, B); INST.clap(t, 0.6, B); chordHit([root, root + 4, root + 7, root + 12], t + 0.05, 0.9);
        break;
      case 'open': // the cold open: a held chord rising under the title, a hit as it lands
        INST.whoosh(t, 1.4, 0.6, B); chordHit([root - 12, root - 5, root], t + 0.2, 2.4); chordHit([root + 5, root + 9, root + 12, root + 17], t + 1.4, 2.6); INST.boom(t + 1.4, 0.8, B);
        break;
      case 'tick': // final-countdown second
        INST.tom(t, 0.5, B, 150); INST.hat(t, 0.6, B);
        break;
      case 'kickoff': // game day: drum roll into bright brass stabs, a big hit on the logo wall
        for (let i = 0; i < 16; i++) INST.snare(t + i * 0.06, 0.15 + i * 0.05, B);
        INST.whoosh(t, 1, 1, B); INST.boom(t + 1, 1, B); INST.kick(t + 1, 1, B);
        chordHit([root, root + 4, root + 7], t + 1, 0.22); chordHit([root + 2, root + 5, root + 9], t + 1.3, 0.22); chordHit([root + 4, root + 7, root + 11], t + 1.6, 0.22);
        chordHit([root + 5, root + 9, root + 12, root + 17], t + 1.95, 1.8); INST.hat(t + 1.95, 1, B, true); INST.clap(t + 1.95, 0.8, B);
        INST.boom(t + 4.4, 0.9, B); chordHit([root - 12, root - 5, root, root + 7], t + 4.4, 2.2);
        break;
      case 'primetime': // under the lights: dark low swell, searchlight whooshes, slow heroic brass
        INST.boom(t, 0.9, B); INST.strings(t, [root - 24, root - 17, root - 12, root - 9], 3.2, 1.4, B);
        INST.whoosh(t + 0.9, 1.1, 0.8, B); INST.whoosh(t + 2.1, 1.1, 0.7, B, false);
        [0, 0.5, 1, 1.25, 1.5].forEach((d, i) => INST.tom(t + 1.6 + d, 0.5 + i * 0.1, B, 75 + i * 8));
        chordHit([root - 12, root - 9, root - 5], t + 3.2, 0.9); chordHit([root - 10, root - 7, root - 3], t + 4.1, 0.9);
        chordHit([root - 12, root - 5, root, root + 3, root + 7], t + 4.9, 2.6); INST.boom(t + 4.9, 1, B); INST.hat(t + 4.9, 0.7, B, true);
        break;
      case 'champIntro': // big, slow build: boom, toms, rising brass
        INST.boom(t, 0.9, B); [0, 0.25, 0.5, 0.75].forEach((d, i) => INST.tom(t + 0.4 + d, 0.5 + i * 0.1, B, 90 + i * 12));
        chordHit([root - 12, root - 5, root], t + 1.3, 1.6); chordHit([root - 7, root, root + 4], t + 2.1, 2.2); INST.boom(t + 2.1, 0.8, B);
        break;
      case 'champion': // fanfare for the winner
        INST.boom(t, 1, B);
        [0, 4, 7, 12].forEach((iv, i) => chordHit([root + iv - 12, root + iv - 5, root + iv], t + i * 0.22, 0.25));
        chordHit([root - 12, root - 8, root - 5, root, root + 4], t + 0.95, 2.8); INST.boom(t + 0.95, 0.9, B);
        for (let i = 0; i < 10; i++) INST.snare(t + 0.4 + i * 0.055, 0.2 + i * 0.05, B);
        INST.hat(t + 0.95, 0.8, B, true); INST.hat(t + 1.4, 0.6, B, true);
        break;
      case 'record':
        [0, 4, 7, 12, 16].forEach((iv, i) => notePlay(root + iv, t + i * 0.1, 0.2)); chordHit([root + 12, root + 16, root + 19, root + 24], t + 0.55, 1.6); INST.boom(t + 0.55, 0.8, B); INST.hat(t + 0.55, 1, B, true);
        break;
      default:
        notePlay(root + 12, t, 0.12); notePlay(root + 19, t + 0.1, 0.3);
    }
  }

  // ---------------------------------------------------------------- public
  function start() {
    ensureCtx();
    if (ctx.state === 'suspended') ctx.resume();
    if (running) return;
    running = true;
    style = STYLES[styleKey];
    song = makeSong(style); step = 0;
    nextStepTime = ctx.currentTime + 0.25; songStart = nextStepTime;
    master.gain.setTargetAtTime(volume, ctx.currentTime, 0.3);
    timer = setInterval(tick, 100); tick(); // plan the first second right away
  }
  function stop() {
    running = false; clearInterval(timer);
    if (ctx) master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
  }
  function setStyle(studio, daypart, champ) {
    const key = champ ? 'champ' : (studio === 'casual' ? 'casual' : 'pro') + '-' + (daypart === 'night' ? 'night' : 'day');
    if (key === styleKey && !pendingStyle) return;
    if (!running) { styleKey = key; style = STYLES[key]; return; }
    // Switch at the next bar: wrap the current song up quickly, then start fresh in the new style.
    pendingStyle = key;
    if (song) { const bar = Math.floor(step / 16); song.plan = song.plan.slice(0, bar + 1); }
  }
  function setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (ctx && running) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.1); }
  // A driving bed for the kickoff roll call: the channel music drops out and a
  // beat runs for `beats` beats at `bpm` -- four-on-the-floor kick, backbeat
  // snare, eighth-note hats and bass, a chord stab every bar, and a riser into
  // each `rise` beat (where a league card or the finale lands). Prime time is
  // slower, minor, with a string pad underneath.
  function bed({ bpm, beats, prime, rise = [] }) {
    if (!running || !ctx) return;
    const t0 = ctx.currentTime + 0.05, b = 60 / bpm, B = sfxBus, root = (song ? 60 + song.root : 60) - 12;
    // The channel music goes fully silent under the bed (at 8% it was still audible, in another key and
    // tempo, and it came back on a timer that could beat the end of the video). hold() keeps it out until
    // the show calls release().
    duckGain.gain.cancelScheduledValues(t0); duckGain.gain.setTargetAtTime(0, t0, 0.15); held = true;
    const prog = prime ? [[0, 3, 7], [-4, 0, 3], [-7, -4, 0], [-2, 2, 5]] : [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]];
    for (let i = 0; i < beats; i++) {
      const t = t0 + i * b, bar = Math.floor(i / 4), ch = prog[bar % 4], fill = rise.includes(i + 1) || rise.includes(i + 2);
      INST.kick(t, prime ? 0.95 : 0.85, B);
      if (i % 2 === 1) INST.snare(t, prime ? 0.7 : 0.6, B);
      INST.hat(t, 0.35, B); INST.hat(t + b / 2, 0.5, B, i % 4 === 3);
      INST.upright(t, root - 12 + ch[0], b * 0.45, 1, B); INST.upright(t + b / 2, root + ch[0], b * 0.4, 0.8, B);
      if (i % 4 === 0) (prime ? INST.strings : INST.brass)(t, ch.map((n) => root + 12 + n), prime ? b * 4 : b * 0.35, prime ? 1.6 : 0.8, B);
      if (fill) for (let k = 0; k < 4; k++) INST.snare(t + k * b / 4, 0.25 + k * 0.12, B);
      if (rise.includes(i + 2)) INST.whoosh(t, b * 2, 0.7, B);
      if (rise.includes(i)) { INST.boom(t, 0.7, B); INST.clap(t, 0.7, B); }
    }
  }
  // Fade the channel music fully out (a kickoff cinematic is starting) and keep it out until release().
  let held = false;
  function hold(fade = 1.2) { held = true; if (!ctx || !running) return; const t = ctx.currentTime; duckGain.gain.cancelScheduledValues(t); duckGain.gain.setValueAtTime(duckGain.gain.value, t); duckGain.gain.linearRampToValueAtTime(0, t + fade); }
  function release(fade = 3) { held = false; if (!ctx || !running) return; const t = ctx.currentTime; duckGain.gain.cancelScheduledValues(t); duckGain.gain.setValueAtTime(duckGain.gain.value, t); duckGain.gain.linearRampToValueAtTime(1, t + fade); }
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
  function nowPlaying() { return song ? { style: STYLES[styleKey].name, sound: song.variant, key: song.keyName, tempo: song.tempo } : null; }

  // Recording hook (used to make listening samples): a MediaStream of the final mix.
  function tap() { ensureCtx(); const d = ctx.createMediaStreamDestination(); comp.connect(d); return d.stream; }
  // Test hook: compose a song silently and return its notes (no audio).
  function _dump(key, bars, force) {
    const saved = {}, log = [];
    for (const k of Object.keys(INST)) { saved[k] = INST[k]; INST[k] = (t, a, d) => log.push({ k, step, n: a }); }
    const keepSong = song, keepStep = step;
    song = makeSong(STYLES[key], force); step = 0;
    try { for (let n = 0; n < Math.min(bars, song.plan.length) * 16; n++) { scheduleStep(0); step++; } } finally { Object.assign(INST, saved); }
    const info = { key: song.keyName, scale: song.scale, root: song.root, tempo: song.tempo, variant: song.variant, shifts: song.plan.map((b) => b.shift), log };
    song = keepSong; step = keepStep;
    return info;
  }
  // Test hook: render `seconds` of a style offline and measure it -- peak level,
  // clipped samples, and clicks (sudden sample-to-sample jumps far beyond the
  // signal's normal motion). Used to check the mix is clean.
  // Test hook: render one instrument alone (a few chords or notes) and measure it the same way.
  async function _renderInst(name, seconds = 6) {
    const keep = { ctx, master, comp, musicBus, duckGain, sfxBus, reverb, revSend, noiseBuf, limiter };
    const sr = 44100, oc = new OfflineAudioContext(2, Math.round(sr * seconds), sr);
    ctx = null; buildGraph(oc); master.gain.value = 0.8;
    const chords = [[57, 60, 64], [55, 59, 62], [53, 57, 60], [55, 59, 62]];
    for (let k = 0; k < 16; k++) { const t = 0.1 + k * 0.3, ch = chords[(k >> 2) % 4]; try { if (['kick', 'snare', 'clap', 'hat', 'shaker', 'rim', 'tom'].includes(name)) { INST[name](t, 1); continue; } INST[name](t, /Bass|upright/.test(name) ? ch[0] - 12 : ['kick', 'snare', 'clap', 'hat', 'shaker', 'rim', 'tom'].includes(name) ? 1 : ['brass', 'strings', 'darkPad', 'warmPad', 'uke', 'rhodes', 'piano', 'clav', 'pluck', 'organ', 'synthPad'].includes(name) ? ch : ch[2] + 12, 0.25, 1); } catch (e) { /* (drums take (t, v)) */ } }
    const buf = await oc.startRendering();
    ({ ctx, master, comp, musicBus, duckGain, sfxBus, reverb, revSend, noiseBuf, limiter } = keep);
    let peak = 0, clicks = 0; const d = buf.getChannelData(0);
    for (let i = 2; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; const dd = Math.abs(d[i] - 2 * d[i - 1] + d[i - 2]); if (dd > 0.08 && dd > 6 * (Math.abs(d[i - 1] - d[i - 2]) + 0.004)) clicks++; }
    return { name, peak: +peak.toFixed(3), clicks };
  }
  async function _render(key, seconds, force) {
    const keep = { ctx, master, comp, musicBus, duckGain, sfxBus, reverb, revSend, noiseBuf, limiter, song, step, style };
    const sr = 44100, oc = new OfflineAudioContext(2, Math.round(sr * seconds), sr);
    ctx = null; buildGraph(oc); master.gain.value = 0.8;
    style = STYLES[key]; song = makeSong(style, force); step = 0; const variant = song.variant;
    let t = 0.05;
    while (t < seconds - 0.5) { scheduleStep(t); t += 60 / song.tempo / 4; step++; }
    const buf = await oc.startRendering();
    ({ ctx, master, comp, musicBus, duckGain, sfxBus, reverb, revSend, noiseBuf, limiter, song, step, style } = keep);
    let peak = 0, clipped = 0, clicks = 0, sq = 0, nS = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 2; i < d.length; i++) {
        const v = Math.abs(d[i]); if (v > peak) peak = v; if (v >= 0.999) clipped++; sq += d[i] * d[i]; nS++;
        // a click: the second difference spikes far above what smooth audio at this level produces
        const dd = Math.abs(d[i] - 2 * d[i - 1] + d[i - 2]);
        if (dd > 0.08 && dd > 6 * (Math.abs(d[i - 1] - d[i - 2]) + 0.004)) clicks++;
      }
    }
    return { key, variant, seconds, peak: +peak.toFixed(3), rmsDb: +(10 * Math.log10(sq / Math.max(1, nS))).toFixed(1), clipped, clicks };
  }
  window.DeskMusic = { setEnergy, pulse, get energy() { return +mood().toFixed(2); }, start, stop, setStyle, sting, bed, hold, release, media, setVolume, nowPlaying, tap, _dump, _render, _renderInst, _inst: INST, get _late() { return late; }, get running() { return running; }, _styles: STYLES };
})();
