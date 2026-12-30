// desk-songs.js -- the News Desk's songbook: 23 written pieces, five for each studio's day and night and
// three for championship week, and the holiday songs at the end (carols and folk tunes out of copyright, and our own),
// which come on in that holiday's week. Each has the hours of the day it belongs to (WHEN, near the end). desk-music.js arranges and plays them; the instruments are in desk-synth.js.
//
// How a piece is written
//   chords   bars split by |, one to four chords a bar ("G D/F#" = half a bar each)
//   tune     the melody, bar by bar: note:length in 16ths (a length carries on until the next one; r = rest)
//   comp...  one character per 16th: x X chord, b its bass note, t the upper notes, 1-6 single chord tones
//            going up, p the NEXT bar's chord (a push), - hold, . rest. Several bars split by |
//   bass     R root, 3 5 7 that chord tone, 8 the octave, a a step into the next root, p the next root
//   drums    1-9 how hard (3 and under are ghost notes, left out when the desk is calm)
//   trim     evens out the loudness between pieces (measured)
//   forms    section + how it's played: i intro, m tune, f full (tune, answers, countermelody), u under
//            the talking (no tune), d breakdown, t the big last chorus, e ending. A number sets the bars.
// Signature: every piece can end on the channel's four notes (5 1 2 5), the same ones the stings use.
(function () {
  'use strict';
  // ---- grooves
  const G = {
    drive: { A: { k: '9.....7.9.......', s: '....8.......8..2', h: '7.4.7.4.7.4.7.4.' }, B: { k: '9.....7.9..6....', s: '....9.......9...', h: '7353735373537353', o: '..............5.', tamb: '....5.......5...' } },
    four: { A: { k: '9...8...9...8...', clap: '....7.......7...', h: '..6...6...6...6.' }, B: { k: '9...8...9...8..5', s: '....7.......7...', clap: '....6.......6...', h: '3464346434643464', o: '..5...5...5...5.' } },
    funk: { A: { k: '9..5..7...6.....', s: '....8..2.2..8..2', h: '7353735373537353' }, B: { k: '9..5..7...6..5..', s: '....9..2.2..9.2.', h: '7353735373537343', o: '......4.......5.', tamb: '..4...4...4...4.' } },
    march: { A: { k: '9.......8.......', s: '6.226.226.226262', h: '................' }, B: { k: '9...6...9...6...', s: '6.2262227.226272', crash: '................', tamb: '....5.......5...', toml: '..............5.' } },
    big: { A: { k: '9.........7.....', s: '........8.......', h: '6...4...6...4...' }, B: { k: '9.....6...7.....', s: '........9.......', h: '6.3.5.3.6.3.5.3.', toml: '..............67', ride: '5...3...5...3...' } },
    late: { A: { k: '8.........6.....', rim: '....6.......6...', h: '5.3.5.35.35.5.3.' }, B: { k: '8......5..6.....', rim: '....6.......6..3', h: '5.3.5.35.35.5.3.', shaker: '4.3.4.3.4.3.4.3.', ride: '4...4...4...4...' } },
    pulse: { A: { k: '8.......7.......', rim: '....5.......5...', h: '4333433343334333' }, B: { k: '8.....5.8.....5.', s: '....7.......7...', h: '5343534353435343', taiko: '6...............' } },
    neon: { A: { k: '9...7...9...7...', s: '....8.......8...', h: '..5...5...5...5.' }, B: { k: '9...7...9...7...', s: '....9.......9...', clap: '....5.......5...', h: '4353435343534353', tomm: '.............5.6' } },
    porch: { A: { kicks: '8.......7.......', snap: '....6.......6...', shaker: '5.3.5.3.5.3.5.3.' }, B: { kicks: '8.....5.8.......', clap: '....6.......6...', shaker: '5343534353435343', tamb: '....5.......5...' } },
    rag: { A: { kicks: '8.......7.......', brush: '....7.......7...', h: '..3...3...3...3.' }, B: { kicks: '8.......8.......', brush: '..4.7.4...4.7.4.', tamb: '....4.......4...', h: '..4...4...4...4.' } },
    waltz: { A: { kicks: '8...........', brush: '....6...6...', shaker: '..3...3...3.' }, B: { kicks: '8...........', brush: '....7..37...', tamb: '....4...4...', ride: '4...3...3...' } },
    lofi: { A: { kicks: '9......5..6.....', snarel: '....7.......7...', h: '5.3.5.3.5.3.5.3.' }, B: { kicks: '9......5..6..4..', snarel: '....7..2....7...', h: '5.325.3.5.325.3.', shaker: '..3...3...3...3.' } },
    bossa: { A: { kicks: '7.....567.....5.', rim: '5..5..5...5..5..', shaker: '4343434343434343' }, B: { kicks: '7.....567.....5.', rim: '5..5..5...5..5..', shaker: '5343534353435343', brush: '....4.......4...' } },
    hop: { A: { kicks: '9.....4..76.....', snarel: '....7.......7..2', ride: '5...4.3.5...4.3.' }, B: { kicks: '9.....4..76.....', snarel: '....8..2....8..2', ride: '5...4.3.5...4.3.', h: '....4.......4...' } },
    church: { A: { kicks: '8.....5.7.......', rim: '....5.......5...', h: '5.3.4.3.5.3.4.3.' }, B: { kicks: '8.....5.7.....4.', snarel: '....6.......6...', h: '5.3.4.3.5.3.4.3.', tamb: '....4.......4...' } },
    drip: { A: { kicks: '6...............', shaker: '3...2...3...2...' }, B: { kicks: '6.........4.....', rim: '............4...', shaker: '3.2.3.2.3.2.3.2.' } },
    epic: { A: { taiko: '8.......5.5.....', h: '................' }, B: { taiko: '9.....5.7.5.....', k: '9.......8.......', s: '....7.......7.22', h: '5.3.5.3.5.3.5.3.', tamb: '....4.......4...' } },
  };
  Object.assign(G, {
    sleigh: { A: { kicks: '8.......7.......', sleigh: '7.4.7.4.7.4.7.4.', snap: '....5.......5...' }, B: { k: '9.......8.......', s: '....7.......7...', sleigh: '8.5.8.5.8.5.8.5.', h: '..3...3...3...3.' } },
    // (for tunes written with two beats to the bar: half the hits, so it trots along instead of rattling)
    sleighcut: { A: { kicks: '8...............', snap: '........5.......', sleigh: '7...4...6...4...' }, B: { k: '9...............', s: '........7.......', sleigh: '8...5...7...5...', h: '....3.......3...' } },
    swingsleigh: { A: { kicks: '8.......7.......', brush: '....6.......6...', sleigh: '6...6...6...6...' }, B: { kicks: '8.......8.......', brush: '..3.7.3...3.7.3.', sleigh: '7..47...7..47...', ride: '4...4.3.4...4.3.' } },
    sleighwaltz: { A: { kicks: '7...........', sleigh: '6...4...4...', brush: '....4...4...' }, B: { kicks: '8...........', sleigh: '7...5...5...', brush: '....6...6...', ride: '4...3...3...' } },
    hush: { A: { sleigh: '4...........' }, B: { kicks: '5...........', sleigh: '4...2...2...', brush: '....3...3...' } },
    creep: { A: { kicks: '7.......6.......', rim: '....5.......5..3', shaker: '3...3...3...3...' }, B: { k: '9.......8.......', s: '....7.......7...', taiko: '7.....4.6.......', h: '4.3.4.3.4.3.4.3.' } },
    bells: { A: { sleigh: '5...3...3...' }, B: { taiko: '8.......4...', k: '8...........', s: '........6...', sleigh: '6.3.5.3.5.3.' } },
  });
  const FORM = {
    day: ['Ai4 Am Bf Au Am Bf Bd At Bt Ae', 'Bi4 Au Am Bf Au4 Ad Bf Am Bt Ae', 'Ai4 Am Au Bf Ad Bm At Bt Ae'],
    night: ['Ai Am Bu Bf Ad Au Bf At Ae', 'Bi4 Am Au Bf Bd Am Bt Ae', 'Ai4 Au Am Bf Au Bd At Ae'],
    slow: ['Ai4 Am Bf Au Bd At Ae', 'Bi4 Au Am Bf Ad Bt Ae', 'Ai4 Am Bu Am Bf Ad4 At Ae'],
    champ: ['Ai Am Bf Au Bd At Bt Ae', 'Bd Am Bf Au Ad4 Bt Bt Ae'],
  };

  const SONGS = [
    // ======================================================== the pro studio by day
    { id: 'sunday-kickoff', trim: 0.84, title: 'Sunday Kickoff', style: 'pro-day', energy: 0.75, bpm: 120, tonic: 'D', shifts: [0, -2, 1], groove: 'drive', form: 'day',
      chords: { A: 'D | A/C# | Bm7 | G | D/F# | G | Em7 | A7sus A7', B: 'Bm | G | D | A | Bm | G | Em7 | A7sus A7' },
      tune: { A: 'A4:2 D5 E5:4 A5:6 F#5:2 | E5:6 C#5:2 A4:4 C#5 | D5:2 F#5 A5:4 B5:6 A5:2 | G5:4 D5 G5 F#5:2 E5 | A4:2 D5 E5:4 A5:6 D6:2 | B5:6 A5:2 G5:4 B5 | G5:4 F#5:2 G5 B5:4 G5 | A5:8 C#5:4 E5',
        B: 'F#5:6 D5:2 F#5:4 B5 | A5:4 G5:8 D5:4 | F#5:6 D5:2 A4:4 D5 | E5:12 r:4 | F#5:6 D5:2 F#5:4 B5 | D6:4 B5:8 G5:4 | B5:4 A5 G5 F#5 | E5:8 C#5:4 E5' },
      band: { mel: ['trumpet', 'brass', 'horn'], comp: ['steel', 'x..x..x.x..x..x.'], comp2: ['brass', 'X.......X..X....|X.....X.........'], pad: 'strings', bass: ['pbass', 'R.R.R.R.R.R.5.a.|R.R.R.R.R.8.5.a.'], fill: 'glock', ctr: 'horn' } },
    { id: 'front-page', title: 'Front Page', style: 'pro-day', energy: 0.6, bpm: 116, tonic: 'G', shifts: [0, -2, 2], groove: 'drive', form: 'day',
      chords: { A: 'G | Em7 | Cadd9 | D | G | Bm7 | C | Dsus D', B: 'C | D | Bm7 | Em | C | D | G G/F# | Em7 D' },
      tune: { A: 'r:2 B4 D5 G5 F#5:4 D5 | E5:6 D5:2 B4:8 | r:2 E5 G5 B5 A5:4 G5 | A5:6 F#5:2 D5:8 | r:2 B4 D5 G5 F#5:4 G5 | A5:6 F#5:2 D5:8 | E5:4 G5 C6 B5 | A5:12 r:4',
        B: 'E5:2 G5 E5 G5 C6:4 B5 | A5:6 G5:2 F#5:8 | D5:2 F#5 D5 F#5 B5:4 A5 | G5:6 F#5:2 E5:8 | E5:2 G5 E5 G5 C6:4 D6 | D6:6 C6:2 A5:8 | B5:4 G5 D5 G5 | G5:8 F#5' },
      band: { mel: ['piano', 'lead', 'clean'], comp: ['piano', 'x..t..x.t..t..t.|x..t..x.t..t.t..'], comp2: ['muted', '1.2.3.2.4.3.2.3.'], pad: 'strings', bass: ['fbass', 'R.....R.8.....a.|R.....R.R...5.a.'], fill: 'glock', ctr: 'strings' } },
    { id: 'blue-chip', trim: 0.97, title: 'Blue Chip', style: 'pro-day', energy: 0.8, bpm: 104, swing: 0.1, tonic: 'Em7', shifts: [0, -2, 2], groove: 'funk', form: 'day',
      chords: { A: 'Em7 | A7 | Em7 | A7 | Em7 | A7 | Cmaj7 | B7sus B7', B: 'G | D/F# | C | G/B | Am7 | G/B | C | D' },
      tune: { A: 'r:4 E5:2 G5 A5:3 G5:1 E5:2 D5 | E5:6 r:10 | r:4 E5:2 G5 B5:3 A5:1 G5:2 A5 | A5:2 G5 E5:4 r:8 | r:4 E5:2 G5 A5:3 G5:1 E5:2 D5 | E5:4 C#5 A4 r | B4:4 C5:2 E5 G5:4 E5 | F#5:8 D#5:4 B4',
        B: 'D5:4 G5:6 A5:2 B5:4 | A5:4 F#5:8 r:4 | E5:4 G5:6 A5:2 G5:4 | D5:12 r:4 | C5:4 E5 A5 G5 | G5:4 D5:8 B4:4 | E5:4 G5 C6 B5 | A5:12 r:4' },
      band: { mel: ['trumpet', 'brass', 'epiano'], comp: ['clav', 'x..t.x...t.x..t.|.t.x..t..x.t.x..'], comp2: ['brass', '......X.X.......|..............X.'], pad: 'organ', bass: ['fbass', 'R..R..8..R.7.8.a|R..R..5..R.7..a.'], fill: 'clav', ctr: 'horn' } },
    { id: 'two-minute-drill', trim: 1.03, title: 'Two-Minute Drill', style: 'pro-day', energy: 0.92, bpm: 126, tonic: 'A', shifts: [0, -2, 1], groove: 'four', form: 'day',
      chords: { A: 'F#m | D | A | E | F#m | D | A/C# | E', B: 'D | E | F#m | C#m | D | E | A | E' },
      tune: { A: 'C#5:3 C#5 E5:2 F#5:8 | F#5:3 E5 D5:2 A5:8 | A5:3 E5 C#5:2 E5:8 | B4:3 C#5 E5:2 G#5:8 | C#5:3 C#5 E5:2 F#5:4 A5 | F#5:3 E5 D5:2 D6:8 | C#6:3 B5 A5:2 E5:8 | G#5:6 F#5:2 E5:8',
        B: 'A5:6 F#5:2 A5:4 D6 | B5:6 G#5:2 E5:8 | A5:6 F#5:2 C#5:4 F#5 | G#5:12 r:4 | A5:6 F#5:2 A5:4 D6 | E6:6 D6:2 B5:8 | C#6:4 B5 A5 E5 | B5:8 G#5:4 E5' },
      band: { mel: ['lead', 'clean', 'synp'], comp: ['synp', '1.3.2.4.3.5.4.3.|1.3.2.4.3.5.6.4.'], comp2: ['muted', '1.111.111.111.11'], pad: 'warm', bass: ['synb', '..R...R...R...R.|..R...R...R.8.R.'], fill: 'synp', ctr: 'strings', dly: 1 } },
    { id: 'gameday-parade', trim: 0.94, title: 'Gameday Parade', style: 'pro-day', energy: 0.7, bpm: 112, swing: 0.08, tonic: 'Bb', shifts: [0, 2, -1], groove: 'march', form: 'day',
      chords: { A: 'Bb | Eb | Bb | F | Bb/D | Eb | Cm7 F7 | Bb', B: 'Gm | D7/F# | Gm/F | C7/E | Eb | Bb/D | Cm7 | F7' },
      tune: { A: 'F4:2 Bb4 C5:4 F5:6 D5:2 | Eb5:3 D5:1 C5:4 Bb4 G4 | F4:2 Bb4 D5:4 F5:6 D5:2 | C5:12 r:4 | F5:2 F5 F5:4 Bb5:6 F5:2 | G5:3 F5:1 Eb5:4 G5 Bb5 | G5:4 Eb5 F5:2 Eb5 C5 A4 | Bb4:12 r:4',
        B: 'G4:4 Bb4 D5 G5 | F#5:6 D5:2 C5:4 A4 | Bb4:4 D5 G5 F5 | E5:12 r:4 | Eb5:4 G5 Bb5 G5 | F5:6 D5:2 Bb4:8 | C5:4 Eb5 G5 Bb5 | A5:8 F5:4 Eb5' },
      band: { mel: ['trumpet', 'brass', 'horn'], comp: ['horn', '....x.......x...|....x.......x.x.'], comp2: ['brass', 'X..X....X.......|X..X..X.........'], pad: null, bass: ['pbass', 'R...5...R...5...|R...5...R.3.5.a.'], fill: 'glock', ctr: 'clar' } },

    // ======================================================== the pro studio at night
    { id: 'under-the-lights', trim: 0.9, title: 'Under the Lights', style: 'pro-night', energy: 0.7, bpm: 92, tonic: 'Dm', shifts: [0, 2, -2], groove: 'big', form: 'night',
      chords: { A: 'Dm | Bb | F | C | Dm | Bb | Gm7 | A7sus A7', B: 'Bb | C | Am7 | Dm | Bb | C | F | A7' },
      tune: { A: 'A4:2 D5 E5:4 A5:8 | G5:4 F5 D5:8 | A4:2 C5 F5:4 A5:8 | G5:6 F5:2 E5:8 | A4:2 D5 E5:4 A5:8 | Bb5:4 A5 F5 D5 | G5:6 F5:2 D5:4 Bb4 | D5:8 C#5',
        B: 'D5:4 F5 Bb5:8 | G5:4 E5 G5:8 | C5:4 E5 A5:8 | F5:12 r:4 | D5:4 F5 Bb5 D6 | C6:6 Bb5:2 G5:8 | A5:8 C6:4 A5 | G5:8 E5:4 C#5' },
      band: { mel: ['horn', 'trumpet', 'piano'], comp: ['spic', '1131213111312131'], comp2: ['brass', 'X-------X-------'], pad: 'strings', bass: ['sub', 'R-----R-R-----5-'], fill: 'celesta', ctr: 'strings' } },
    { id: 'red-eye', trim: 1.13, title: 'Red Eye', style: 'pro-night', energy: 0.25, bpm: 84, swing: 0.16, tonic: 'Gm9', shifts: [0, -2, 2], groove: 'late', form: 'night', soft: 1,
      chords: { A: 'Gm9 | C9 | Gm9 | C9 | Ebmaj7 | Dm7 | Cm7 | D7sus D7', B: 'Ebmaj7 | F | Dm7 | Gm7 | Cm7 | F7 | Bbmaj7 | D7' },
      tune: { A: 'r:4 D5:3 F5 G5:6 | E5:12 r:4 | r:4 D5:3 F5 A5:6 | G5:4 E5 D5 C5 | r:4 G5:3 F5 D5:6 | F5:6 D5:2 A4:8 | G4:4 Bb4 D5 Eb5 | D5:8 C5:4 F#4',
        B: 'Bb5:6 G5:2 F5:8 | A5:6 F5:2 C5:8 | F5:6 D5:2 C5:8 | D5:12 r:4 | Eb5:6 G5:2 Bb5:8 | A5:4 G5 F5 Eb5 | D5:8 F5 | F#5:12 r:4' },
      band: { mel: ['vibes', 'flute', 'clean'], comp: ['epiano', 'x-----..x-----..|x--..x----..t-..'], comp2: ['muted', '....1.2.....3.2.'], pad: 'warm', bass: ['upright', 'R-----5-8-----a-|R-----5-7---5-a-'], fill: 'vibes', ctr: 'horn' } },
    { id: 'chess-match', trim: 0.98, title: 'Chess Match', style: 'pro-night', energy: 0.5, bpm: 100, tonic: 'Cm', shifts: [0, 2, -1], groove: 'pulse', form: 'night',
      chords: { A: 'Cm | Cm/Bb | Abmaj7 | G7 | Cm | Cm/Bb | Fm7 | G7', B: 'Ab | Bb | Gm7 | Cm | Fm | Bb | Eb | G7' },
      tune: { A: 'r:4 G4 C5 D5 | Eb5:12 D5:4 | C5:8 Eb5:4 C5 | B4:12 r:4 | r:4 G4 C5 D5 | Eb5:8 G5 | Ab5:6 G5:2 F5:4 Eb5 | D5:8 B4',
        B: 'C5:4 Eb5 Ab5:8 | G5:4 F5 D5:8 | Bb4:4 D5 G5:8 | Eb5:12 r:4 | Ab5:6 G5:2 F5:8 | F5:6 Eb5:2 D5:8 | Eb5:4 G5 Bb5:8 | B5:8 G5:4 D5' },
      band: { mel: ['clar', 'strings', 'celesta'], comp: ['pizz', '1.3.2.3.1.3.2.4.'], comp2: ['spic', 'x..x..x...x..x..'], pad: 'warm', bass: ['upright', 'R...R...R...R.a.'], fill: 'celesta', ctr: 'horn' } },
    { id: 'city-grid', trim: 0.99, title: 'City Grid', style: 'pro-night', energy: 0.62, bpm: 102, tonic: 'Am', shifts: [0, 2, -2], groove: 'neon', form: 'night',
      chords: { A: 'Am | F | C | G | Am | F | Dm7 | E7', B: 'F | G | Em7 | Am | F | G | C | E7' },
      tune: { A: 'E5:6 D5:2 C5:4 A4 | C5:12 A4:4 | G4:4 C5 E5 G5 | D5:12 r:4 | E5:6 D5:2 C5:4 E5 | A5:12 G5:4 | F5:6 E5:2 D5:4 C5 | B4:8 G#4:4 B4',
        B: 'A5:3 G5 F5:2 C5:8 | B5:3 A5 G5:2 D5:8 | G5:3 E5 D5:2 B4:8 | C5:12 r:4 | A5:3 G5 F5:2 C6:8 | B5:3 A5 G5:2 D6:8 | C6:4 G5 E5 G5 | G#5:12 r:4' },
      band: { mel: ['lead', 'clean', 'glass'], comp: ['synp', '1.2.3.4.5.4.3.2.'], comp2: ['clean', 'x-----..........|t-----..t---....'], pad: 'warm', bass: ['synb', 'R.R.R.R.R.R.R.8.'], fill: 'synp', ctr: 'choir', dly: 1 } },
    { id: 'long-road-home', trim: 1.01, title: 'Long Road Home', style: 'pro-night', energy: 0.4, bpm: 84, tonic: 'Em', shifts: [0, -2, 1], groove: 'big', form: 'slow',
      chords: { A: 'Em | C | G | D | Em | C | Am7 | Bsus B', B: 'C | D | G/B | Em | C | D | G | B7' },
      tune: { A: 'B4:4 E5 F#5:8 | G5:6 F#5:2 E5:8 | D5:4 G5 B5:8 | A5:12 r:4 | B5:4 G5 E5:8 | C5:4 E5 G5:8 | A5:6 G5:2 E5:4 C5 | E5:8 D#5',
        B: 'E5:6 G5:2 C6:8 | A5:6 F#5:2 D5:8 | G5:6 D5:2 B4:8 | E5:12 r:4 | E5:6 G5:2 C6:8 | D6:6 C6:2 A5:8 | B5:12 G5:4 | F#5:8 D#5' },
      band: { mel: ['clean', 'horn', 'piano'], comp: ['steel', 'b...2.3.4...3.2.|b...2.3.4.3.2.3.'], comp2: ['piano', 'x-------t-------'], pad: 'strings', bass: ['fbass', 'R-------R-----5-'], fill: 'glock', ctr: 'strings' } },

    // ======================================================== the casual studio by day
    { id: 'front-porch', trim: 1.15, title: 'Front Porch', style: 'casual-day', energy: 0.6, bpm: 104, swing: 0.12, tonic: 'G', shifts: [0, -2, 2], groove: 'porch', form: 'day',
      chords: { A: 'G | C | G | D | G | C | D | G', B: 'Em | C | G | D | Em | C | D | D7' },
      tune: { A: 'D5:4 B4:2 D5 G5:4 D5 | E5:4 C5:2 E5 G5:8 | D5:4 B4:2 D5 G5:4 B5 | A5:12 r:4 | B5:4 G5:2 D5 G5:4 D5 | E5:2 G5 E5 D5 C5:8 | D5:2 E5 F#5 A5 C6:4 A5 | G5:12 r:4',
        B: 'E5:2 G5 B5:4 G5:8 | E5:2 G5 C6:4 G5:8 | D5:2 G5 B5:4 D6 B5 | A5:12 r:4 | G5:2 B5 E6:4 B5:8 | C6:4 B5:2 A5 G5:8 | F#5:4 A5 D6 C6 | A5:8 r' },
      band: { mel: ['whistle', 'steel', 'marimba'], comp: ['uke', 'X..x.xx.X..x.xx.|X..x.xx.X.xx.xx.'], comp2: ['steel', 'b.t.b.t.b.t.b.t.'], pad: null, bass: ['upright', 'R...5...R...5...|R...5...R.3.5.a.'], fill: 'marimba', ctr: 'clar' } },
    { id: 'lemonade-stand', trim: 1.2, title: 'Lemonade Stand', style: 'casual-day', energy: 0.7, bpm: 112, swing: 0.16, tonic: 'C', shifts: [0, 2, -2], groove: 'rag', form: 'day',
      chords: { A: 'C | A7 | Dm7 | G7 | C | A7 | Dm7 G7 | C', B: 'F | Fm | C/E | A7 | Dm7 | G7 | C | G7' },
      tune: { A: 'G4:2 C5 E5 G5 E5:4 C5 | C#5:2 E5 G5 A5 G5:4 E5 | F5:2 E5 D5 F5 A5:4 F5 | D5:6 B4:2 G4:8 | G4:2 C5 E5 G5 C6:4 G5 | A5:2 G5 E5 C#5 A4:8 | D5:2 F5 A5 F5 G5 F5 D5 B4 | C5:8 r',
        B: 'A5:4 F5:2 A5 C6:4 A5 | Ab5:4 F5:2 Ab5 C6:4 Ab5 | G5:4 E5:2 G5 C6:8 | C#6:4 A5 G5 E5 | F5:2 D5 F5 A5 D6:4 A5 | B5:4 G5:2 F5 D5:8 | E5:2 G5 C6 G5 E5:8 | D5:4 F5 B5 D6' },
      band: { mel: ['clar', 'marimba', 'whistle'], comp: ['piano', 'b...t...b...t...|b...t...b...t.t.'], comp2: ['uke', '..x...x...x...x.'], pad: null, bass: ['upright', 'R.......5.......|R.......5...a...'], fill: 'glock', ctr: 'horn' } },
    { id: 'cornhole-champs', trim: 1.01, title: 'Cornhole Champs', style: 'casual-day', energy: 0.82, bpm: 100, swing: 0.12, tonic: 'D7', shifts: [0, -2, 2], groove: 'funk', form: 'day',
      chords: { A: 'D7 | G7 | D7 | G7 | D7 | G7 | A7 | G7 A7', B: 'Bm7 | E7 | Bm7 | E7 | G | D/F# | Em7 | A7' },
      tune: { A: 'r:2 A4 C5 D5:4 F#5:2 D5:4 | B4:4 D5:2 F5 D5:4 r | r:2 A4 C5 D5:4 F#5:2 A5:4 | G5:4 F5:2 D5 B4:4 r | r:2 A5 A5 F#5:4 D5:2 C5:4 | D5:4 B4:2 D5 G5:4 r | E5:2 G5 A5:4 G5:2 E5 C#5:4 | D5:2 B4 G4:4 A4:2 C#5 E5:4',
        B: 'F#5:6 D5:2 B4:8 | E5:4 G#5 B5:8 | A5:6 F#5:2 D5:8 | E5:12 r:4 | B5:4 D6:2 B5 G5:8 | A5:4 F#5:2 A5 D5:8 | G5:4 E5:2 G5 B5:4 G5 | A5:8 C#6:4 r' },
      band: { mel: ['organ', 'clean', 'marimba'], comp: ['clean', 'x..t..x...t.x...|x..t..x...t...t.'], comp2: ['clav', '..1.3..1..1.3.2.'], pad: null, bass: ['fbass', 'R..R..8.R..7..a.|R..R..5.R..7..a.'], fill: 'marimba', ctr: 'horn' } },
    { id: 'whistle-past', trim: 1.05, title: 'Whistle Past the Goal Line', style: 'casual-day', energy: 0.5, bpm: 108, swing: 0.08, tonic: 'F', shifts: [0, 2, -2], groove: 'porch', form: 'day',
      chords: { A: 'F | Dm | Bb | C | F | Dm | Bb C | F', B: 'Bb | F/A | Gm7 | F | Bb | F/A | G7 | C7' },
      tune: { A: 'C5:3 F5 A5:2 G5:4 F5 | A5:3 F5 D5:2 F5:8 | D5:3 F5 Bb5:2 A5:4 G5 | G5:3 E5 C5:2 E5:8 | C5:3 F5 A5:2 C6:4 A5 | D6:3 C6 A5:2 F5:8 | Bb5:4 G5:2 F5 G5:4 E5 | F5:12 r:4',
        B: 'D6:6 Bb5:2 F5:8 | C6:6 A5:2 F5:8 | Bb5:4 A5:2 G5 D5:4 G5 | A5:12 r:4 | D6:6 Bb5:2 F5:4 Bb5 | C6:6 A5:2 F5:4 C6 | B5:4 D6 B5 G5 | Bb5:8 G5:4 E5' },
      band: { mel: ['whistle', 'piano', 'flute'], comp: ['pizz', '1..3..4.3..2..3.|1..3..4.5.4.3.2.'], comp2: ['steel', 'x..x..x.x..x..x.'], pad: null, bass: ['upright', 'R.....5.8.....a.|R.....5.R...5.a.'], fill: 'glock', ctr: 'strings' } },
    { id: 'porch-swing-waltz', trim: 1.01, title: 'Porch Swing Waltz', style: 'casual-day', energy: 0.35, bpm: 128, meter: 12, tonic: 'D', shifts: [0, -2, 3], groove: 'waltz', forms: ['Ai8 Am Bf Au Bm Ad At Ae', 'Bi Am Bf Bu Am Bd At Ae'], soft: 1,
      chords: { A: 'D | D/F# | G | D | Bm | Em | A7 | A7 | D | D7 | G | Gm | D/A | A7 | D | D', B: 'G | D/F# | Em7 | D | G | D/F# | E7 | A7' },
      tune: { A: 'F#5:4 A5 F#5 | D5:8 A4:4 | B4:4 D5 G5 | F#5:12 | F#5:4 B5 F#5 | G5:8 E5:4 | E5:4 G5 E5 | C#5:12 | F#5:4 A5 F#5 | D5:8 C5:4 | B4:4 D5 G5 | Bb5:8 G5:4 | F#5:4 A5 D6 | C#6:4 B5 A5 | D6:12 | r:12',
        B: 'B5:4 G5 B5 | A5:8 F#5:4 | G5:4 E5 G5 | F#5:12 | B5:4 D6 B5 | A5:8 F#5:4 | G#5:4 B5 E6 | C#6:8 A5:4' },
      band: { mel: ['clar', 'flute', 'celesta'], comp: ['nylon', 'b...t...t...|b...t...t.3.'], comp2: ['piano', '....t...t...'], pad: 'strings', bass: ['upright', 'R-------....|5-------..a.'], fill: 'celesta', ctr: 'horn' } },

    // ======================================================== the casual studio at night
    { id: 'couch-cushions', trim: 1.12, title: 'Couch Cushions', style: 'casual-night', energy: 0.3, bpm: 76, swing: 0.24, tonic: 'Ebmaj7', shifts: [0, -2, 2], groove: 'lofi', form: 'slow', soft: 1, tone: 5200,
      chords: { A: 'Abmaj7 | Gm7 | Fm9 | Ebmaj7 | Abmaj7 | G7 | Cm7 | Bb7sus', B: 'Fm7 | Bb7 | Ebmaj7 | Cm7 | Fm7 | Bb7 | Ebmaj7 | Gm7' },
      tune: { A: 'r:4 G5 Eb5 C5 | D5:12 Bb4:4 | r:4 Ab4 C5 Eb5 | G5:12 r:4 | r:4 G5 Ab5 G5 | F5:8 D5:4 B4 | Eb5:12 G5:4 | F5:8 Eb5',
        B: 'C5:4 Eb5 Ab5:8 | G5:6 F5:2 D5:8 | Bb4:4 D5 G5:8 | Eb5:12 r:4 | C5:4 Eb5 Ab5 C6 | Bb5:6 Ab5:2 F5:8 | G5:12 D5:4 | F5:8 D5' },
      band: { mel: ['flute', 'clean', 'vibes'], comp: ['felt', 'x------.t----...|x-----..t--.t-..'], comp2: ['nylon', '....3.4.....5.4.'], pad: 'warm', bass: ['sub', 'R------.R-..5-..'], fill: 'vibes', ctr: 'horn' } },
    { id: 'porchlight-bossa', trim: 1.05, title: 'Porchlight Bossa', style: 'casual-night', energy: 0.45, bpm: 88, tonic: 'Cmaj7', shifts: [0, 2, -2], groove: 'bossa', form: 'slow', soft: 1,
      chords: { A: 'Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7', B: 'Fmaj7 | Fm6 | Em7 | A7 | Dm7 | G7 | C6 | A7' },
      tune: { A: 'F5:6 E5:2 D5:4 A4 | B4:12 D5:4 | E5:6 D5:2 B4:4 G4 | C#5:12 r:4 | F5:6 E5:2 D5:4 F5 | A5:6 G5:2 F5:4 D5 | E5:12 r:4 | r:4 G4 B4 D5',
        B: 'A5:6 G5:2 E5:8 | Ab5:6 G5:2 D5:8 | G5:6 D5:2 B4:8 | C#5:4 E5 G5:8 | F5:4 A5 C6 A5 | B5:6 A5:2 F5:8 | G5:12 E5:4 | C#5:12 r:4' },
      band: { mel: ['flute', 'nylon', 'vibes'], comp: ['nylon', 'x-.x-.x--.x-.x-.|x-.x-.x--.x-..p-'], comp2: ['epiano', '....x---....t---'], pad: null, bass: ['upright', 'R-----5-5-----8-|R-----5-5-----a-'], fill: 'vibes', ctr: 'strings' } },
    { id: 'midnight-snack', trim: 1.12, title: 'Midnight Snack', style: 'casual-night', energy: 0.55, bpm: 82, swing: 0.26, tonic: 'Bbmaj7', shifts: [0, -2, 1], groove: 'hop', form: 'slow', soft: 1, tone: 6500,
      chords: { A: 'Cm7 | F7 | Bbmaj7 | G7 | Cm7 | F7 | Dm7 G7 | Cm7 F7', B: 'Ebmaj7 | Edim7 | Bb/F | G7 | Cm7 | F7 | Bb6 | Bb6' },
      tune: { A: 'r:4 G5:2 F5 Eb5:4 C5 | A4:4 C5 Eb5 D5 | D5:6 F5:2 A5:8 | F5:4 D5 B4:8 | r:4 G5:2 Bb5 G5:4 Eb5 | F5:4 Eb5 C5 A4 | F5:4 D5 B4 D5 | Eb5:6 C5:2 A4:8',
        B: 'G5:6 Eb5:2 D5:8 | G5:4 E5:2 Db5 Bb4:8 | D5:4 F5 Bb5:8 | B5:4 G5 F5 D5 | Eb5:2 G5 Bb5:4 G5 Eb5 | F5:4 C6:2 A5 F5:8 | D5:4 F5 G5:8 | F5:12 r:4' },
      band: { mel: ['vibes', 'clean', 'flute'], comp: ['epiano', 'x---..x-....t-..|..x---..x-....t.'], comp2: ['felt', '......t-......t-'], pad: null, bass: ['upright', 'R---5---8---a---|R---3---5---a---'], fill: 'epiano', ctr: 'horn' } },
    { id: 'blanket-fort', trim: 0.79, title: 'Blanket Fort', style: 'casual-night', energy: 0.25, bpm: 72, swing: 0.2, tonic: 'F', shifts: [0, 2, -2], groove: 'church', form: 'slow', soft: 1,
      chords: { A: 'F | A7/E | Dm | F7/C | Bb | Bbm6 | F/C | C7sus C7', B: 'Bb | C/Bb | Am7 | Dm7 | Gm7 | C7 | F | C7' },
      tune: { A: 'A4:4 C5 F5:8 | E5:6 C#5:2 A4:8 | D5:4 F5 A5:8 | G5:4 F5 Eb5:8 | D5:4 F5 Bb5:8 | Db5:4 F5 G5:8 | A5:6 F5:2 C5:8 | F5:8 E5',
        B: 'D5:6 F5:2 Bb5:8 | G5:6 E5:2 C5:8 | E5:6 G5:2 C6:8 | A5:12 F5:4 | Bb5:6 A5:2 G5:8 | G5:6 F5:2 E5:8 | F5:12 C5:4 | E5:8 G5' },
      band: { mel: ['clean', 'organ', 'piano'], comp: ['organ', 'x-------x-------'], comp2: ['piano', 'b...t.t.b...t.3.'], pad: null, bass: ['fbass', 'R-----5-R---5-a-'], fill: 'piano', ctr: 'choir' } },
    { id: 'slow-drip', trim: 1.1, title: 'Slow Drip', style: 'casual-night', energy: 0.12, bpm: 70, tonic: 'Emaj7', shifts: [0, -2, 1], groove: 'drip', form: 'slow', soft: 1, tone: 6000,
      chords: { A: 'Emaj7 | C#m7 | Amaj7 | B7sus | Emaj7 | G#m7 | Amaj7 | B7sus', B: 'C#m7 | G#m7 | Amaj7 | E/G# | F#m7 | G#m7 | Amaj7 | B7sus' },
      tune: { A: 'B4:4 E5 G#5:8 | F#5:4 E5 C#5:8 | C#5:4 E5 G#5:8 | F#5:12 r:4 | B5:4 G#5 E5:8 | F#5:4 D#5 B4:8 | C#5:4 E5 A5 G#5 | F#5:12 r:4',
        B: 'E5:8 G#5:4 B5 | D#5:8 F#5:4 B5 | C#5:8 E5:4 G#5 | B4:12 r:4 | A5:6 G#5:2 E5:8 | B5:6 G#5:2 D#5:8 | C#6:6 B5:2 G#5:8 | F#5:12 r:4' },
      band: { mel: ['celesta', 'felt', 'flute'], comp: ['nylon', '1.2.3.4.5.4.3.2.|1.2.3.4.3.5.4.2.'], comp2: ['epiano', 'x-------........'], pad: 'glass', bass: ['sub', 'R-----------5---'], fill: 'harp', ctr: 'warm', dly: 1 } },

    // ======================================================== championship week
    { id: 'one-trophy', trim: 0.91, title: 'One Trophy', style: 'champ', energy: 0.7, bpm: 88, tonic: 'D', shifts: [0, -2, 1], groove: 'epic', form: 'champ',
      chords: { A: 'Dm | C | Bb | A7sus A7 | Dm | F | Gm7 | A7sus A7', B: 'D | A/C# | Bm7 | G | D/F# | G | A7sus | A7' },
      tune: { A: 'A4:4 D5 E5 A5 | G5:12 E5:4 | F5:6 E5:2 D5:8 | E5:8 C#5 | A4:4 D5 E5 A5 | C6:12 A5:4 | Bb5:6 A5:2 G5:4 D5 | E5:8 C#5',
        B: 'A5:6 F#5:2 D5:4 A5 | E5:12 C#5:4 | D5:4 F#5 B5:8 | A5:4 G5 B5 D6 | A5:6 F#5:2 D5:4 A5 | B5:4 G5 D6:8 | E5:4 A5 D6:8 | C#6:12 r:4' },
      band: { mel: ['horn', 'trumpet', 'piano'], comp: ['spic', '1.312.311.312.31'], comp2: ['brass', 'X-------X---X---'], pad: 'strings', bass: ['synb', 'R-------R-----5-'], fill: 'harp', ctr: 'choir', timp: 1 } },
    { id: 'confetti', trim: 0.83, title: 'Confetti', style: 'champ', energy: 0.88, bpm: 96, tonic: 'G', shifts: [0, -2, 2], groove: 'drive', form: 'champ',
      chords: { A: 'G | D/F# | Em7 | C | G/B | C | Am7 | D7sus D7', B: 'Em | C | G | D | Em | C | D | D7' },
      tune: { A: 'D5:2 G5 A5:4 D6:8 | A5:6 G5:2 F#5:8 | G5:4 B5 E6:8 | D6:6 C6:2 G5:8 | D5:2 G5 A5:4 D6:8 | E6:6 D6:2 C6:8 | C6:4 B5 A5 E5 | G5:8 F#5',
        B: 'B5:6 G5:2 E5:8 | C6:6 G5:2 E5:8 | B5:4 D6 B5 G5 | A5:12 r:4 | E6:6 D6:2 B5:8 | C6:4 D6 E6:8 | D6:6 A5:2 F#5:8 | A5:8 C6' },
      band: { mel: ['trumpet', 'strings', 'piano'], comp: ['piano', 'x.t.x.t.x.t.x.t.'], comp2: ['brass', 'X-----..X-X-....'], pad: 'strings', bass: ['pbass', 'R.R.R.R.R.R.5.a.'], fill: 'glock', ctr: 'horn', timp: 1 } },
    { id: 'walk-to-midfield', trim: 1.04, title: 'Walk to Midfield', style: 'champ', energy: 0.45, bpm: 80, tonic: 'Am', shifts: [0, 2, -2], groove: 'epic', form: 'champ',
      chords: { A: 'Am | F | C/E | G | Am | F | Dm7 | E7sus E7', B: 'F | G | C | Am | F | G | Am | Am' },
      tune: { A: 'A4:8 E5 | F5:6 E5:2 C5:8 | G5:8 E5:4 C5 | D5:12 r:4 | A4:8 E5 | A5:6 G5:2 F5:8 | D5:4 F5 A5:8 | A5:8 G#5',
        B: 'C5:4 F5 A5:8 | G5:4 B5 D6:8 | C6:6 G5:2 E5:8 | E5:12 r:4 | C5:4 F5 A5:8 | B5:6 A5:2 G5:8 | A5:16 | r:16' },
      band: { mel: ['choir', 'horn', 'celesta'], comp: ['harp', '1.2.3.4.5.4.3.2.'], comp2: ['spic', '1.112.111.112.11'], pad: 'strings', bass: ['sub', 'R-------R-------'], fill: 'celesta', ctr: 'horn', timp: 1 } },

    // ======================================================== the holidays: `holiday` is the week, `styles` the shows
    { id: 'jingle-bells', trim: 1.09, holiday: 'christmas', styles: ['casual-day', 'casual-night', 'pro-day'], title: 'Jingle Bells', style: 'holiday', energy: 0.72, bpm: 192, tonic: 'D', shifts: [0, -2, 1], groove: 'sleighcut', forms: ['Bi4 Am Bf Bu Am Bf At8 Bt Ae', 'Ai4 Bm Am Bf Bd Am Bt Ae'],
      chords: { A: 'D | D | D | G | Em | A7 | A7 | D | D | D | D | G | Em | A7 | A7 | D', B: 'D | D | D | D | G | D | E7 | A7 | D | D | D | D | G | D | A7 | D' },
      tune: { A: 'A4:4 F#5 E5 D5 | A4:12 r:4 | A4:4 F#5 E5 D5 | B4:12 r:4 | B4:4 G5 F#5 E5 | C#5:12 r:4 | A5:4 A5 G5 E5 | F#5:12 r:4 | A4:4 F#5 E5 D5 | A4:12 r:4 | A4:4 F#5 E5 D5 | B4:12 r:4 | B4:4 G5 F#5 E5 | A5:4 A5 A5 A5 | B5:4 A5 G5 E5 | D5:8 A5',
        B: 'F#5:4 F#5 F#5:8 | F#5:4 F#5 F#5:8 | F#5:4 A5 D5:6 E5:2 | F#5:12 r:4 | G5:4 G5 G5:6 G5:2 | G5:4 F#5 F#5 F#5:2 F#5 | F#5:4 E5 E5 F#5 | E5:8 A5 | F#5:4 F#5 F#5:8 | F#5:4 F#5 F#5:8 | F#5:4 A5 D5:6 E5:2 | F#5:12 r:4 | G5:4 G5 G5:6 G5:2 | G5:4 F#5 F#5 F#5:2 F#5 | A5:4 A5 G5 E5 | D5:12 r:4' },
      band: { mel: ['clar', 'whistle', 'celesta'], comp: ['piano', 'b...t...b...t...|b...t...b...t.t.'], comp2: ['uke', '....x.......x...'], pad: null, bass: ['upright', 'R.......5.......|R.......5...a...'], fill: 'glock', ctr: 'horn' } },
    { id: 'deck-the-halls', trim: 0.84, holiday: 'christmas', styles: ['pro-day', 'pro-night', 'casual-day', 'champ'], title: 'Deck the Halls', style: 'holiday', energy: 0.8, bpm: 160, tonic: 'F', shifts: [0, -2, 2], groove: 'sleighcut', forms: ['Ai4 Am Bf Am Bd Am Bf At Bt Ae', 'Bi4 Am Bf Au Bm Ad Bf At Bt Ae'],
      chords: { A: 'F | F | C7 F | C7 F | F | F | C7 F | C7 F', B: 'C7 | F C | F G7 | G7 C | F | F | Bb F | C7 F' },
      tune: { A: 'C6:6 Bb5:2 A5:4 G5 | F5:4 G5 A5 F5 | G5:2 A5 Bb5 G5 A5:6 G5:2 | F5:4 E5 F5:8 | C6:6 Bb5:2 A5:4 G5 | F5:4 G5 A5 F5 | G5:2 A5 Bb5 G5 A5:6 G5:2 | F5:4 E5 F5:8',
        B: 'G5:6 A5:2 Bb5:4 G5 | A5:6 Bb5:2 C6:4 G5 | A5:2 B5 C6:4 D6:2 E6 F6:4 | E6:4 D6 C6:8 | C6:6 Bb5:2 A5:4 G5 | F5:4 G5 A5 F5 | D6:2 D6 D6 D6 C6:6 Bb5:2 | A5:4 G5 F5:8' },
      band: { mel: ['trumpet', 'brass', 'celesta'], comp: ['steel', 'x...x.x.x...x.x.'], comp2: ['brass', 'X.......X.......|X.....X.X.......'], pad: 'strings', bass: ['pbass', 'R...5...R...5...|R...5...R.3.5.a.'], fill: 'glock', ctr: 'horn' } },
    { id: 'merry-christmas', trim: 1.04, holiday: 'christmas', styles: ['casual-day', 'casual-night', 'pro-day', 'champ'], title: 'We Wish You a Merry Christmas', style: 'holiday', energy: 0.62, bpm: 168, meter: 12, tonic: 'G', shifts: [0, -2, 2], groove: 'sleighwaltz', forms: ['Ai4 Am Bf Am Bm Ad Bd Am Bf At Bt At Ae', 'Bi4 Am Bf Au Bd Am Bm Ad Bf At Bt At Ae'],
      chords: { A: 'G | C | A7 | D | B7 | Em | Am7 D7 | G', B: 'G | D | A7 | D | G | D7 | Am7 D7 | G' },
      tune: { A: 'G5:4 G5:2 A5 G5 F#5 | E5:4 E5 E5 | A5:4 A5:2 B5 A5 G5 | F#5:4 D5 D5 | B5:4 B5:2 C6 B5 A5 | G5:4 E5 D5:2 D5 | E5:4 A5 F#5 | G5:8 D5:4',
        B: 'G5:4 G5 G5 | F#5:8 F#5:4 | G5:4 F#5 E5 | D5:8 A5:4 | B5:4 A5 G5 | D6:4 D5 D5:2 D5 | E5:4 A5 F#5 | G5:8 D5:4' },
      band: { mel: ['clar', 'trumpet', 'celesta'], comp: ['piano', 'b...t...t...|b...t...t.t.'], comp2: ['nylon', '....x...x...'], pad: 'strings', bass: ['upright', 'R-------....|5-------..a.'], fill: 'glock', ctr: 'horn' } },
    { id: 'god-rest-ye', trim: 0.85, holiday: 'christmas', styles: ['pro-night', 'casual-night', 'champ'], title: 'God Rest Ye Merry, Gentlemen', style: 'holiday', energy: 0.55, bpm: 138, tonic: 'Em', shifts: [0, -2, 1], groove: 'big', forms: ['Ai4 Am Bf Au Bd At Bt Ae', 'Ai4 Au Am Bf Ad Bt Ae'],
      chords: { A: 'Em | Em Bm | C Am | B7 | Em | Em Bm | C Am | B7', B: 'Am | G Em | Em | D | G | Em B7 | Em | D | G Em | Em B7 | Em | Em B7' },
      tune: { A: 'E5:4 B5 B5 A5 | G5:4 F#5 E5 D5 | E5:4 F#5 G5 A5 | B5:12 E5:4 | E5:4 B5 B5 A5 | G5:4 F#5 E5 D5 | E5:4 F#5 G5 A5 | B5:12 B5:4',
        B: 'C6:4 A5 B5 C6 | D6:4 E6 B5 A5 | G5:4 E5 F#5 G5 | A5:8 G5:4 A5 | B5:8 C6:4 B5 | B5:4 A5 G5 F#5 | E5:8 G5:2 F#5 E5:4 | A5:8 G5:4 A5 | B5:4 C6 D6 E6 | B5:4 A5 G5 F#5 | E5:12 r:4 | r:16' },
      band: { mel: ['horn', 'strings', 'piano'], comp: ['spic', '1.2.3.2.4.2.3.2.'], comp2: ['harp', '1...3...5...3...'], pad: 'strings', bass: ['pbass', 'R-------R-----5-'], fill: 'celesta', ctr: 'choir', timp: 1 } },
    { id: 'carol-of-the-bells', trim: 0.92, holiday: 'christmas', styles: ['pro-night', 'pro-day', 'champ'], title: 'Carol of the Bells', style: 'holiday', energy: 0.82, bpm: 160, meter: 12, tonic: 'Em', shifts: [0, -2, 1], groove: 'bells', forms: ['Ai8 Am Bf Au Bm Ad Am Bf At Bt Ae', 'Ai8 Am Au Bf Ad Bm Am Bf At Bt Ae'],
      chords: { A: 'Em | Em/D | C | Em/B | Em | Em/D | C | Em/B', B: 'C | Em | Am | Em | B7 | B7 | Em | Em' },
      tune: { A: 'G5:4 F#5:2 G5 E5:4 | G5:4 F#5:2 G5 E5:4 | G5:4 F#5:2 G5 E5:4 | G5:4 F#5:2 G5 E5:4 | B5:4 A5:2 B5 G5:4 | B5:4 A5:2 B5 G5:4 | B5:4 A5:2 B5 G5:4 | B5:4 A5:2 B5 G5:4',
        B: 'E6:4 E6:2 E6 D6 C6 | B5:4 B5:2 B5 A5 G5 | A5:4 A5:2 A5 B5 A5 | E5:4 E5:2 E5 E5:4 | B4:2 C#5 D#5 E5 F#5 G5 | A5:4 G5:2 A5 F#5:4 | G5:4 F#5:2 G5 E5:4 | G5:4 F#5:2 G5 E5:4' },
      band: { mel: ['celesta', 'strings', 'piano'], comp: ['spic', '1.2.3.2.3.2.'], comp2: ['brass', 'X-------....'], pad: 'strings', bass: ['synb', 'R-------....|R-------..5.'], fill: 'glock', ctr: 'choir', timp: 1 } },
    { id: 'silent-night', trim: 1.45, holiday: 'christmas', styles: ['casual-night', 'pro-night'], title: 'Silent Night', style: 'holiday', energy: 0.12, bpm: 96, meter: 12, tonic: 'Bb', shifts: [0, -2, 2], groove: 'hush', forms: ['Ai4 Am Bm Au Bd Ae', 'Bi4 Am Bf Ad8 Bm Ae'], soft: 1,
      chords: { A: 'Bb | Bb | Bb | Bb | F7 | F7 | Bb | Bb | Eb | Eb | Bb | Bb | Eb | Eb | Bb | Bb', B: 'F7 | F7 | Bb | Bb | Bb | F7 | Bb | Bb' },
      tune: { A: 'F5:6 G5:2 F5:4 | D5:12 | F5:6 G5:2 F5:4 | D5:12 | C6:8 C6:4 | A5:12 | Bb5:8 Bb5:4 | F5:12 | G5:8 G5:4 | Bb5:6 A5:2 G5:4 | F5:6 G5:2 F5:4 | D5:12 | G5:8 G5:4 | Bb5:6 A5:2 G5:4 | F5:6 G5:2 F5:4 | D5:12',
        B: 'C6:8 C6:4 | Eb6:6 C6:2 A5:4 | Bb5:12 | D6:12 | Bb5:4 F5 D5 | F5:6 Eb5:2 C5:4 | Bb4:12 | r:12' },
      band: { mel: ['felt', 'flute', 'celesta'], comp: ['nylon', '1.2.3.4.3.2.'], comp2: ['harp', '1...3...5...'], pad: 'warm', bass: ['upright', 'R-------....'], fill: 'celesta', ctr: 'strings' } },
    { id: 'sleigh-to-the-stadium', trim: 1.07, holiday: 'christmas', styles: ['pro-day', 'pro-night', 'casual-day', 'casual-night'], title: 'Sleigh to the Stadium', style: 'holiday', energy: 0.7, bpm: 108, swing: 0.16, tonic: 'C', shifts: [0, 2, -2], groove: 'swingsleigh', form: 'day',
      chords: { A: 'Cmaj7 | Am7 | Dm7 | G7 | Em7 | A7 | Dm7 G7 | C', B: 'F | Fm | Em7 | A7 | D7 | D7 | Dm7 | G7' },
      tune: { A: 'G5:2 A5 G5 E5 C5:4 E5 | G5:6 E5:2 C5:8 | D5:2 E5 F5 A5 C6:4 A5 | B5:12 r:4 | B5:2 C6 B5 G5 E5:4 G5 | C#6:6 A5:2 G5:8 | F5:4 A5 G5:2 F5 D5 B4 | C5:12 r:4',
        B: 'A5:4 C6:2 A5 F5:8 | Ab5:4 C6:2 Ab5 F5:8 | G5:4 B5 D6 B5 | C#6:12 r:4 | F#5:2 A5 C6 A5 D6:4 C6 | A5:12 r:4 | F5:4 A5 C6 A5 | B5:8 G5' },
      band: { mel: ['clar', 'vibes', 'celesta'], comp: ['piano', 'x..t..x...t.x...|..x...t.x...t...'], comp2: ['muted', '1.3.2.3.1.3.2.3.'], pad: 'strings', bass: ['upright', 'R...3...5...a...|R...5...8...a...'], fill: 'glock', ctr: 'horn' } },

    { id: 'mountain-king', trim: 1.11, holiday: 'halloween', styles: ['pro-day', 'pro-night', 'casual-day', 'champ'], title: 'In the Hall of the Mountain King', style: 'holiday', energy: 0.75, bpm: 138, tonic: 'Am', shifts: [0, 2, -1], groove: 'creep', forms: ['Ai4 Am Bm Au Bf Ad At Bt Ae', 'Ai4 Am Bf Ad Bm At Bt Ae'],
      chords: { A: 'Am | B7 Bb | Am | C | Am | B7 Bb | Am | C', B: 'Em | F#7 F | Em | G | Em | F#7 F | Em | G E7' },
      tune: { A: 'A4:2 B4 C5 D5 E5 C5 E5:4 | D#5:2 B4 D#5:4 D5:2 Bb4 D5:4 | A4:2 B4 C5 D5 E5 C5 E5 A5 | G5:2 E5 C5 E5 G5:8 | A4:2 B4 C5 D5 E5 C5 E5:4 | D#5:2 B4 D#5:4 D5:2 Bb4 D5:4 | A4:2 B4 C5 D5 E5 C5 E5 A5 | G5:2 E5 C5 E5 G5:8',
        B: 'E5:2 F#5 G5 A5 B5 G5 B5:4 | A#5:2 F#5 A#5:4 A5:2 F5 A5:4 | E5:2 F#5 G5 A5 B5 G5 B5 E6 | D6:2 B5 G5 B5 D6:8 | E5:2 F#5 G5 A5 B5 G5 B5:4 | A#5:2 F#5 A#5:4 A5:2 F5 A5:4 | E5:2 F#5 G5 A5 B5 G5 B5 E6 | D6:2 B5 G5 B5 D6:8' },
      band: { mel: ['pizz', 'clar', 'celesta'], comp: ['pizz', 'b...t...b...t...'], comp2: ['brass', 'X.......X.......'], pad: null, bass: ['upright', 'R...5...R...5...'], fill: 'marimba', ctr: 'horn', timp: 1 } },
    { id: 'cobweb-waltz', trim: 1.23, holiday: 'halloween', styles: ['casual-day', 'casual-night', 'pro-night', 'pro-day'], title: 'Cobweb Waltz', style: 'holiday', energy: 0.4, bpm: 132, meter: 12, tonic: 'Dm', shifts: [0, -2, 2], groove: 'waltz', forms: ['Ai8 Am Bf Au Bm Ad At Ae', 'Bi4 Am Bf Bu Am Bd At Ae'],
      chords: { A: 'Dm | Dm | A7 | A7 | A7 | A7 | Dm | Dm | Gm | Gm | Dm | Dm | E7 | A7 | Dm | Dm', B: 'F | C7 | F | Dm | Gm | Dm | E7 | A7' },
      tune: { A: 'D5:4 F5 A5 | Bb5:8 A5:4 | C#5:4 E5 G5 | A5:12 | C#5:4 E5 G5 | Bb5:8 G5:4 | F5:4 E5 F5 | D5:12 | G5:4 Bb5 D6 | Eb6:8 D6:4 | F5:4 A5 D6 | A5:12 | G#5:4 B5 D6 | C#6:8 A5:4 | D6:12 | r:12',
        B: 'C6:4 A5 F5 | E5:8 G5:4 | A5:4 C6 A5 | F5:12 | Bb5:4 G5 D5 | F5:8 A5:4 | G#5:4 F5 D5 | C#5:12' },
      band: { mel: ['celesta', 'clar', 'vibes'], comp: ['pizz', 'b...t...t...'], comp2: ['organ', '....t...t...'], pad: null, bass: ['upright', 'R-------....|5-------..a.'], fill: 'marimba', ctr: 'strings' } },
    { id: 'midnight-graveyard-shift', holiday: 'halloween', styles: ['pro-night', 'casual-night', 'pro-day'], title: 'Graveyard Shift', style: 'holiday', energy: 0.55, bpm: 100, tonic: 'Cm', shifts: [0, 2, -2], groove: 'creep', form: 'night',
      chords: { A: 'Cm | Ab | Fm | G7 | Cm | Ab | Fm G7 | Cm', B: 'Fm | Cm | Fm | Cm | Ab | Eb | D7 | G7' },
      tune: { A: 'G4:4 C5 Eb5 D5 | C5:6 Eb5:2 Ab5:8 | G5:4 F5 Eb5 C5 | B4:12 r:4 | G4:4 C5 Eb5 G5 | Ab5:6 G5:2 Eb5:8 | F5:4 Ab5 G5 B4 | C5:12 r:4',
        B: 'Ab5:6 G5:2 F5:4 C5 | Eb5:12 r:4 | Ab5:6 G5:2 F5:4 Ab5 | G5:12 r:4 | C6:6 Bb5:2 Ab5:4 Eb5 | G5:8 Bb5 | A5:4 F#5 D5 F#5 | G5:8 B4' },
      band: { mel: ['organ', 'strings', 'celesta'], comp: ['harp', '1.2.3.4.3.2.3.2.'], comp2: ['pizz', '....t.......t...'], pad: 'choir', bass: ['synb', 'R-----5-R-----5-'], fill: 'celesta', ctr: 'horn', timp: 1 } },

    { id: 'simple-gifts', trim: 0.93, holiday: 'thanksgiving', styles: ['pro-day', 'casual-day', 'casual-night', 'pro-night', 'champ'], title: 'Simple Gifts', style: 'holiday', energy: 0.5, bpm: 116, tonic: 'G', shifts: [0, -2, 1], groove: 'porch', forms: ['Ai4 Am Bf Au Bd At Bt Ae', 'Bi4 Am Bf Ad Bm At Ae'],
      chords: { A: 'G | G | D | D | G | G | D7 | G', B: 'G | G | G | D | G | G | D7 | G' },
      tune: { A: 'G5:4 G5:2 A5 B5 G5 B5 C6 | D6:4 D6:2 C6 B5:4 A5:2 G5 | A5:4 A5 A5 G5 | A5:4 B5:2 A5 F#5:4 D5 | G5:4 G5:2 A5 B5 G5 B5 C6 | D6:4 C6 B5 A5:2 G5 | A5:4 A5 B5 A5:2 G5 | G5:12 r:4',
        B: 'D6:8 B5:6 A5:2 | B5:2 C6 B5 A5 G5:6 A5:2 | B5:4 B5:2 C6 D6:4 B5 | A5:4 A5:2 B5 A5:4 D5 | G5:8 G5:6 A5:2 | B5:4 B5:2 C6 D6:4 C6:2 B5 | A5:4 A5 B5 A5:2 G5 | G5:12 r:4' },
      band: { mel: ['clar', 'strings', 'flute'], comp: ['steel', 'b.t.b.t.b.t.b.t.'], comp2: ['nylon', '1.3.2.3.4.3.2.3.'], pad: 'strings', bass: ['upright', 'R.......5.......|R.......5...a...'], fill: 'harp', ctr: 'horn' } },
    { id: 'long-table', trim: 1.14, holiday: 'thanksgiving', styles: ['pro-day', 'pro-night', 'casual-day', 'casual-night'], title: 'The Long Table', style: 'holiday', energy: 0.6, bpm: 104, swing: 0.1, tonic: 'D', shifts: [0, -2, 2], groove: 'porch', form: 'day',
      chords: { A: 'D | G | D | A | Bm | G | Em7 A7 | D', B: 'G | D/F# | Em7 | D | G | D/F# | E7 | A7' },
      tune: { A: 'A4:2 D5 F#5:4 E5 D5 | G5:6 F#5:2 D5:8 | F#5:2 A5 A5:4 F#5 D5 | E5:12 r:4 | D5:2 F#5 B5:4 A5 F#5 | G5:6 A5:2 B5:8 | G5:4 E5 C#5 E5 | D5:12 r:4',
        B: 'B5:6 G5:2 D5:8 | A5:6 F#5:2 D5:8 | G5:4 B5 E5 G5 | F#5:12 r:4 | B5:6 G5:2 D6:8 | A5:6 F#5:2 A5:8 | G#5:4 B5 E6 D6 | C#6:8 A5' },
      band: { mel: ['steel', 'flute', 'piano'], comp: ['nylon', 'b.t.t.b.t.t.b.t.'], comp2: ['steel', 'x..x..x.x..x..x.'], pad: 'strings', bass: ['upright', 'R...5...R...5...|R...5...R.3.5.a.'], fill: 'glock', ctr: 'horn' } },

    { id: 'auld-lang-syne', trim: 0.76, holiday: 'newyear', styles: ['pro-day', 'pro-night', 'casual-day', 'casual-night', 'champ'], title: 'Auld Lang Syne', style: 'holiday', energy: 0.5, bpm: 92, tonic: 'F', shifts: [0, -2, 2], groove: 'big', forms: ['Ai4 Am Bf Au Bd At Bt Ae', 'Bi4 Am Bf Ad Bm At Ae'],
      chords: { A: 'F | C7 | F F7 | Bb | F | C7 | Dm Bb C7 C7 | F', B: 'F | C7 | F F7 | Bb | F | C7 | Dm Bb C7 C7 | F' },
      tune: { A: 'F5:6 F5:2 F5:4 A5 | G5:6 F5:2 G5:4 A5 | F5:6 F5:2 A5:4 C6 | D6:12 D6:4 | C6:6 A5:2 A5:4 F5 | G5:6 F5:2 G5:4 A5 | F5:6 D5:2 D5:4 C5 | F5:12 D6:4',
        B: 'C6:6 A5:2 A5:4 F5 | G5:6 F5:2 G5:4 D6 | C6:6 A5:2 A5:4 C6 | D6:12 D6:4 | C6:6 A5:2 A5:4 F5 | G5:6 F5:2 G5:4 A5 | F5:6 D5:2 D5:4 C5 | F5:12 C5:4' },
      band: { mel: ['horn', 'trumpet', 'piano'], comp: ['piano', 'x.t.x.t.x.t.x.t.'], comp2: ['strings', 'X-------X-------'], pad: 'strings', bass: ['pbass', 'R-----5-R-----a-'], fill: 'glock', ctr: 'choir', timp: 1 } },
  ];
  // ---- what's on when (Eastern hours, 24 means midnight; one that ends before it starts runs past midnight)
  // on: the hours a piece belongs to. best: when it's the one to hear, [from, to, how much likelier, days (0 = Sunday)].
  const WHEN = {
    'front-page': { on: [[5, 12], [16, 21]], best: [5, 9, 2.5] }, 'gameday-parade': { on: [[7, 13]], best: [8, 12, 2.5, [0, 4, 6]] }, 'blue-chip': { on: [[5, 21]] },
    'sunday-kickoff': { on: [[11, 21]], best: [11, 13.5, 4, [0]] }, 'two-minute-drill': { on: [[12, 21]] },
    'under-the-lights': { on: [[16, 24]], best: [19, 21.5, 4, [0, 1, 4]] }, 'city-grid': { on: [[16, 8]] }, 'chess-match': { on: [[16, 1]] }, 'red-eye': { on: [[22, 8]], best: [0, 5, 2.5] }, 'long-road-home': { on: [[22, 8]], best: [23, 1, 2, [0, 1, 4]] },
    'front-porch': { on: [[5, 21]] }, 'whistle-past': { on: [[6, 14]] }, 'porch-swing-waltz': { on: [[5, 11], [15, 21]] }, 'lemonade-stand': { on: [[10, 18]], best: [12, 16, 1.5] }, 'cornhole-champs': { on: [[11, 21]], best: [12, 16, 2, [0, 6]] },
    'porchlight-bossa': { on: [[16, 23]], best: [17, 20, 2] }, 'couch-cushions': { on: [[16, 1], [5, 8]] }, 'blanket-fort': { on: [[17, 8]] }, 'midnight-snack': { on: [[21, 3]], best: [23, 2, 3] }, 'slow-drip': { on: [[22, 8]], best: [4, 8, 2] },
    'one-trophy': { on: [[10, 24]], best: [19, 24, 2] }, confetti: { on: [[11, 24]] }, 'walk-to-midfield': { on: [[22, 14], [18, 20.5]] },
    'jingle-bells': { on: [[7, 20]] }, 'deck-the-halls': { on: [[8, 21]] }, 'merry-christmas': { on: [[8, 22]] }, 'god-rest-ye': { on: [[16, 3]] }, 'carol-of-the-bells': { on: [[7, 10], [16, 24]] }, 'silent-night': { on: [[20, 7]], best: [22, 2, 2] }, 'sleigh-to-the-stadium': { on: [[9, 23]] },
    'mountain-king': { on: [[10, 23]] }, 'cobweb-waltz': { on: [[6, 1]] }, 'midnight-graveyard-shift': { on: [[20, 6]], best: [23, 3, 2] }, 'simple-gifts': { on: [[5, 14], [19, 3]] }, 'long-table': { on: [[11, 23]] },
  };
  // how much a piece suits a moment: 1 in its hours (more at its best), then less the further off it is
  const within = (h, a, b) => (a < b ? h >= a && h < b : h >= a || h < b), off = (h, a, b) => Math.min((a - h + 24) % 24, (h - b + 48) % 24);
  function suits(id, date) {
    const w = WHEN[id]; if (!w) return 1; const q = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(date || new Date()).map((x) => [x.type, x.value])), h = Number(q.hour) + Number(q.minute) / 60, day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(q.weekday);
    if (!w.on.some(([a, b]) => within(h, a, b))) return Math.min(...w.on.map(([a, b]) => off(h, a, b))) < 1 ? 0.2 : 0.03;
    const b = w.best, d = b && b[0] > b[1] && h < b[1] ? (day + 6) % 7 : day; return b && within(h, b[0], b[1]) && (!b[3] || b[3].includes(d)) ? b[2] : 1; // (after midnight is still last night)
  }
  // Pieces recorded on real instruments, in docs/songs: seconds before the first bar, bars, version (written by scripts/music/publish.py)
  const RECORDED = {
    'auld-lang-syne': [0.25, 46, 1],
    'blue-chip': [0.827, 46, 1],
    'chess-match': [0.25, 46, 1],
    'city-grid': [0.838, 46, 1],
    'confetti': [0.875, 46, 1],
    'front-page': [0.767, 47, 1],
    'front-porch': [0.25, 46, 1],
    'gameday-parade': [0.786, 47, 1],
    'long-road-home': [0.25, 46, 1],
    'one-trophy': [0.932, 46, 1],
    'red-eye': [0.25, 46, 1],
    'sunday-kickoff': [0.75, 47, 1],
    'two-minute-drill': [0.726, 47, 1],
    'under-the-lights': [0.902, 46, 1],
    'walk-to-midfield': [0.25, 46, 1],
  };

  const api = { SONGS, GROOVES: G, FORM, WHEN, suits, RECORDED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.DeskSongs = api;
})();
