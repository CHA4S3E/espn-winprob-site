// desk-songs.js -- the News Desk's songbook: 23 written pieces, five for each studio's day and night and
// three for championship week. desk-music.js arranges and plays them; the instruments are in desk-synth.js.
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
  ];
  const api = { SONGS, GROOVES: G, FORM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.DeskSongs = api;
})();
