// desk-shots.js -- every stadium's own camera paths, for the News Desk's shots from outside.
//
//   DeskShots.of(decor, kit) -> { filmHigh, blimp, orbit, high, filmGate, gate, filmStar, star }, in the form desk-set.js
//   keeps its shots in. Three paths each, picked for the building: hi (over it, ending on its best side), gate (up to the
//   way in) and star (low, round the thing out front it's known for). The film flies them in about five seconds; an arrival
//   and a goodbye take the same ones slower.
//
// A place is [angle, distance, height]: 0 is out past the right-hand end, 90 straight out from the front doors, 180 the left
// end; yards from the middle of the field, and yards up. The camera goes round in a curve between two of them, so the building
// stays put in the picture.
(function () {
  // hi: from, to, height looked at (from, to), lens. gate: the same, looking at the front doors.
  // star: where the thing stands (angle, distance), from, to, height looked at (from, to), lens.
  const P = {
    // The Howling Hurricanes: in on a long curl, the way the storm turns
    storm: { hi: [[128, 300, 66], [66, 264, 126], 26, 16, 42], gate: [[90, 262, 58], [90, 192, 19], 34, 41, 46], star: [141, 128, [110, 214, 9], [143, 204, 21], 24, 25, 46] },
    // the same building buried in snow
    blizzard: { hi: [[-24, 270, 52], [44, 276, 122], 26, 16, 42], gate: [[72, 212, 12], [93, 190, 24], 40, 41, 46], star: [40, 126, [14, 210, 10], [52, 202, 20], 24, 24, 46] },
    // Raiderz: in low like the ship, then up over the gables
    viking: { hi: [[28, 252, 40], [66, 284, 124], 34, 20, 42], gate: [[112, 214, 12], [88, 194, 24], 42, 45, 48], star: [180, 146, [207, 236, 11], [171, 232, 24], 27, 26, 46] },
    // Branford Crabs: from over the water side, down to the boardwalk
    crab: { hi: [[8, 300, 128], [62, 256, 92], 16, 22, 42], gate: [[90, 214, 9], [90, 198, 40], 38, 34, 50], star: [0, 134, [-27, 226, 12], [12, 216, 24], 26, 24, 46] },
    // Stony Creek Gunners: past the ship's side, up over the guns
    fortress: { hi: [[118, 280, 132], [56, 268, 88], 18, 26, 42], gate: [[70, 208, 13], [94, 196, 24], 44, 44, 48], star: [0, 147, [30, 240, 12], [-8, 234, 22], 28, 28, 47] },
    // Lady and the Champs: a slow, polite turn round the square
    trophy: { hi: [[36, 284, 96], [82, 270, 112], 24, 22, 42], gate: [[106, 216, 16], [90, 200, 30], 43, 45, 48], star: [0, 134, [-30, 236, 13], [6, 240, 28], 32, 32, 48] },
    // Bababooey: down from the ON AIR sign
    radio: { hi: [[134, 276, 80], [70, 266, 118], 24, 18, 42], gate: [[90, 206, 74], [90, 208, 20], 48, 42, 48], star: [141, 128, [164, 212, 10], [131, 206, 20], 22, 24, 46] },
    // Joe Buck Yourself: a crane shot, naturally
    broadcast: { hi: [[24, 286, 118], [72, 270, 96], 16, 24, 42], gate: [[84, 200, 10], [92, 216, 44], 42, 34, 50], star: [141, 128, [110, 202, 11], [136, 206, 20], 19, 18, 46] },
    // Just End The Season: a landing approach, over the bow and down the deck
    jets: { hi: [[-6, 334, 58], [24, 274, 116], 30, 16, 42], gate: [[108, 206, 13], [84, 188, 25], 42, 42, 46], star: [0, 120, [22, 238, 14], [-14, 232, 26], 30, 28, 47] },
    // Gary and the Conquerors: up the walls to the fires, and the sword in its stone
    castle: { hi: [[80, 246, 34], [48, 282, 126], 42, 22, 42], gate: [[90, 254, 14], [90, 200, 22], 44, 46, 48], star: [0, 150, [16, 246, 11], [-7, 240, 24], 33, 33, 48] },
    // Jamie's Finest Team: along the front to the clock, with room over the tower
    dome: { hi: [[24, 276, 110], [72, 280, 104], 26, 28, 42], gate: [[70, 222, 18], [93, 206, 28], 46, 47, 50], star: [0, 134, [28, 222, 10], [-10, 216, 22], 26, 25, 46] },
    // The Oscar Dynasty: over the roofs, row by row
    dog: { hi: [[128, 286, 112], [62, 262, 84], 18, 26, 42], gate: [[90, 246, 44], [90, 196, 14], 36, 42, 46], star: [0, 134, [-24, 218, 9], [16, 212, 19], 25, 24, 45] },
    // Chase's Crusaders: between the towers
    crusade: { hi: [[10, 274, 72], [58, 288, 126], 34, 24, 42], gate: [[110, 212, 14], [92, 196, 26], 44, 46, 48], star: [0, 151, [26, 236, 10], [-14, 232, 22], 26, 26, 46] },
    // Brittany's Ball Stealers: creeping round the corner
    heist: { hi: [[98, 300, 130], [46, 262, 92], 14, 20, 42], gate: [[62, 204, 11], [88, 190, 19], 36, 38, 45], star: [0, 134, [-32, 214, 13], [6, 208, 17], 22, 23, 45] },
    // Branford Blast: straight at it, and back as it goes off
    fireworks: { hi: [[88, 246, 60], [56, 290, 118], 30, 20, 42], gate: [[90, 206, 13], [90, 236, 30], 42, 40, 46], star: [0, 134, [46, 224, 13], [13, 216, 22], 25, 25, 46] },
    // Tina's Touchdown: a lap on the ferris wheel
    goalposts: { hi: [[2, 268, 54], [60, 276, 116], 28, 16, 42], gate: [[74, 214, 34], [92, 198, 20], 36, 38, 47], star: [39, 132, [12, 224, 14], [54, 214, 34], 26, 25, 47] },
    // Little Jommy and the Jackasses: over the pond and the windmill
    barn: { hi: [[-22, 296, 76], [42, 280, 120], 28, 20, 42], gate: [[90, 270, 24], [90, 206, 18], 40, 45, 48], star: [141, 128, [164, 204, 10], [133, 204, 17], 18, 17, 45] },
    // Megatron's Army: from the ground up
    mech: { hi: [[56, 244, 28], [76, 292, 122], 48, 26, 42], gate: [[80, 196, 8], [94, 206, 32], 46, 40, 49], star: [18, 152, [40, 232, 8], [2, 236, 26], 34, 30, 47] },
    // Eff's Ball Saxs: a swing round the front, from sax to sax
    sax: { hi: [[122, 268, 66], [58, 272, 112], 26, 18, 42], gate: [[116, 216, 15], [90, 204, 24], 40, 42, 48], star: [39, 128, [68, 214, 10], [34, 206, 20], 24, 25, 46] },
    // Abby's Aqua Army: along the glass
    fountains: { hi: [[-10, 262, 44], [54, 278, 108], 28, 16, 42], gate: [[104, 208, 26], [88, 188, 16], 36, 39, 45], star: [39, 130, [4, 220, 11], [50, 226, 25], 33, 33, 48] },
    // Sasa's Stormtroopers: a landing ship's approach
    scifi: { hi: [[106, 330, 52], [62, 272, 104], 44, 30, 45], gate: [[90, 280, 40], [90, 204, 17], 40, 44, 47], star: [39, 130, [66, 214, 8], [28, 208, 22], 27, 26, 46] },
    // Jason's Scary Team: round the mask, from the trees
    spooky: { hi: [[16, 284, 58], [70, 290, 116], 38, 28, 43], gate: [[66, 206, 10], [87, 200, 22], 44, 46, 49], star: [37, 140, [12, 226, 10], [49, 222, 20], 25, 27, 47] },
    // The All-Star Aces: a baseline rally, side to side
    tennis: { hi: [[120, 276, 104], [58, 276, 104], 18, 18, 42], gate: [[74, 206, 20], [104, 206, 20], 36, 36, 46], star: [39, 128, [8, 210, 10], [56, 206, 24], 26, 25, 46] },
    // -- the ones only in flashbacks --
    // Erika's Valkyrie Vanguard: down out of the sky on wings
    valkyrie: { hi: [[30, 286, 140], [78, 254, 84], 16, 28, 42], gate: [[90, 236, 84], [90, 200, 22], 38, 45, 48], star: [39, 130, [16, 214, 10], [54, 208, 24], 28, 28, 47] },
    // The Hotchkiss Hoplites: along the arches
    hoplite: { hi: [[4, 274, 88], [58, 268, 110], 24, 20, 42], gate: [[112, 210, 13], [90, 204, 28], 43, 45, 49], star: [0, 134, [-30, 220, 9], [10, 214, 20], 26, 24, 46] },
    // Kenny GollaGoats: up the mountain
    goat: { hi: [[62, 250, 30], [46, 292, 134], 44, 26, 43], gate: [[82, 208, 12], [92, 200, 32], 42, 41, 49], star: [0, 134, [26, 220, 9], [-12, 214, 22], 28, 27, 46] },
    // The Team: the camera
    leather: { hi: [[60, 276, 100], [90, 276, 100], 20, 20, 42], gate: [[98, 214, 20], [90, 206, 20], 40, 40, 47], star: [141, 128, [150, 208, 14], [132, 208, 14], 22, 22, 46] },
    // Erika's Elite Enforcers: with the helicopter
    enforcer: { hi: [[-14, 300, 124], [54, 258, 98], 18, 26, 42], gate: [[88, 240, 62], [94, 202, 18], 38, 43, 47], star: [0, 134, [-26, 214, 9], [14, 208, 19], 23, 25, 46] },
  };

  const D = Math.PI / 180, at = ([a, r, y]) => [Math.cos(a * D) * r, y, Math.sin(a * D) * r];
  // a path, as a shot: the two ends, the curve between, what's looked at (from l to m), and how long it takes
  const path = (from, to, l, m, fov, sec, wide = 1) => { const f = [from[0], from[1] * wide, from[2] * wide], t = [to[0], to[1] * wide, to[2] * wide]; return { p: at(f), q: at(t), arc: [f, t], l, m, fov, out: 1, ...(sec ? { sec } : {}) }; };
  function of(decor, kit) {
    const s = P[decor] || P[kit]; if (!s) return null; const [h0, h1, hl, hm, hf] = s.hi, [g0, g1, gl, gm, gf] = s.gate, [sa, sr, s0, s1, sl, sm, sf] = s.star, look = (y) => { const [x, , z] = at([sa, sr * 0.86, 0]); return [x, y, z]; }, side = h1[0] > h0[0] ? 1 : -1, y0 = [0, hl, 0], y1 = [0, hm, 0];
    return {
      filmHigh: path(h0, h1, y0, y1, hf, 6), blimp: path(h0, h1, y0, y1, hf, 11, 1.03),
      // (behind numbers, and for as long as it takes: from where the flight ended, hardly moving)
      orbit: path([h1[0] - side * 4, 292, 118], [h1[0] + side * 14, 288, 112], [0, 24, 0], [0, 24, 0], 41), high: path([h1[0] - 8, 202, 196], [h1[0] + 12, 206, 186], [0, 8, 6], [0, 8, 6], 42),
      filmGate: path(g0, g1, [0, gl, 40], [0, gm, 40], gf, 5.6), gate: path(g0, g1, [0, gl, 40], [0, gm, 40], gf, 8.5),
      filmStar: path(s0, s1, look(sl), look(sm), sf, 5.6), star: path(s0, s1, look(sl), look(sm), sf, 9),
    };
  }
  window.DeskShots = { of, paths: P };
})();
