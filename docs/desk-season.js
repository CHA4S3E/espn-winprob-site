// The time of year around the News Desk's stadiums (desk-set.js): the trees and the grass outside follow the calendar the
// way they do in southern New England. Green through the summer, turning a few at a time from late September, at their
// best in mid October, down by Thanksgiving, bare all winter but for the pines and a few oaks that hang on to brown
// leaves, then blossom and new green from late April. Every tree has its own days for it, so nothing changes all at once.
//
//   DeskSeason.day()          the day of the year it is (Eastern); desk.html?season=fall (winter, spring, summer) to try one
//   DeskSeason.tree(h, day, fall)   h 0..1, which tree  ->  { leaf: 0..1 how full it is, c: color } (fall: the colors that
//                             kind of woods turns; the day is the land's own, from desk-land.js)
//   DeskSeason.grass(day)     -> { t: [r, g, b] tint, leaves: 0..1 how many are lying on it }
//   DeskSeason.bare(THREE, depth, sides, far)   a tree without its leaves, sized to fill the same round crown
(() => {
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mod = (h, k) => (h * k) % 1;
  const TRY = { spring: 128, summer: 200, fall: 289, latefall: 315, winter: 15 };
  function day() { if (window.DeskSeason && DeskSeason.on) return DeskSeason.on; /* (a flashback: the day it was) */ const q = TRY[new URLSearchParams(location.search).get('season')]; if (q) return q; const [m, d] = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric' }).format(new Date()).split('/').map(Number); return [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][m - 1] + d; }
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * clamp(t)).toString(16).padStart(2, '0')).join(''); };
  const GREEN = ['#3f6b34', '#4b7a3a', '#5a8442', '#35602f', '#466f38'], FALL = ['#c4452a', '#d67a2a', '#e0a636', '#a8382c', '#cf8f34', '#b85c2c', '#dcb544'];
  function tree(h, d, fall) {
    const F = fall || FALL, g = GREEN[Math.floor(mod(h, 71.3) * GREEN.length)], f = F[Math.floor(mod(h, 37.7) * F.length)], oak = mod(h, 53.9) < 0.07, bloom = mod(h, 29.3) < 0.1;
    if (d < 152) { const up = 112 + mod(h, 13.1) * 18; if (bloom && d >= 106 && d < 130) return { leaf: clamp((d - 100) / 12, 0.5), c: mod(h, 91.7) < 0.5 ? '#efb6c8' : '#f3e9e4' }; if (d < up) return oak ? { leaf: 0.86, c: '#7d5836' } : { leaf: 0, c: g }; return { leaf: clamp(0.62 + (d - up) / 45), c: mix('#93b04c', g, (d - up) / 24) }; }
    if (d < 262) return { leaf: 1, c: g };
    const turn = 264 + mod(h, 13.1) * 22, drop = 300 + mod(h, 17.9) * 26; if (oak) return { leaf: d > drop ? 0.88 : 1, c: mix(mix(g, '#a8642e', (d - turn - 8) / 14), '#7d5836', (d - 310) / 20) };
    return { leaf: d >= drop ? 0 : clamp(1.35 - (d - drop + 14) / 40, 0.6), c: mix(g, f, (d - turn) / 13) };
  }
  const KEYS = [[1, 2.5, 1.12, 1.35, 0], [75, 2.4, 1.14, 1.25, 0], [112, 1.1, 1.14, 0.86, 0], [150, 0.95, 1.08, 0.9, 0], [235, 1.25, 1.02, 0.9, 0], [278, 1.2, 1, 0.9, 0.08], [300, 1.35, 1, 0.92, 0.75], [322, 1.8, 1.05, 1.05, 0.9], [345, 2.3, 1.1, 1.25, 0.15], [367, 2.5, 1.12, 1.35, 0]];
  function grass(d) { let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= d) i++; const a = KEYS[i], b = KEYS[i + 1], t = clamp((d - a[0]) / (b[0] - a[0])), v = a.map((x, k) => x + (b[k] - x) * t); return { t: v.slice(1, 4), leaves: v[4] }; }
  function bare(THREE, depth, sides, far) {
    const P = [], N = [], C = []; let n = 7; const r = () => { const s = Math.sin(n++ * 12.9898) * 43758.5453; return s - Math.floor(s); }, V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0), q = new THREE.Quaternion();
    const limb = (a, b, ra, rb) => { const g = new THREE.CylinderGeometry(rb, ra, 1, sides, 1, true).toNonIndexed(), d = b.clone().sub(a), l = d.length(); q.setFromUnitVectors(up, d.clone().normalize()); const p = g.attributes.position, m = g.attributes.normal, v = V(0, 0, 0); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.y = (v.y + 0.5) * l; v.applyQuaternion(q).add(a); P.push(v.x, v.y, v.z); const k = clamp(0.72 + v.y * 0.25, 0.4, 1); C.push(k, k, k); v.fromBufferAttribute(m, i).applyQuaternion(q); N.push(v.x, v.y, v.z); } g.dispose(); };
    const grow = (a, dir, len, rad, k) => { const mid = a.clone().addScaledVector(dir, len * 0.5), d2 = dir.clone().add(V((r() - 0.5) * 0.3, 0.12, (r() - 0.5) * 0.3)).normalize(), e = mid.clone().addScaledVector(d2, len * 0.5); if (e.length() > 1) e.setLength(1); if (far && k < depth) limb(a, e, rad, rad * 0.7); else { limb(a, mid, rad, rad * 0.84); limb(mid, e, rad * 0.84, rad * 0.66); } if (!k) return; const kids = k === depth ? 4 : 3, w = r() * 6.28; for (let i = 0; i < kids; i++) { const t = w + i / kids * 6.283 + (r() - 0.5) * 0.7, side = V(Math.cos(t), 0, Math.sin(t)), s = side.addScaledVector(d2, -side.dot(d2)).normalize(), nd = d2.clone().multiplyScalar(0.72).addScaledVector(s, 0.62 + r() * 0.35).normalize(); nd.y = Math.max(nd.y, -0.1); grow(i ? mid.clone().lerp(e, 0.35 + 0.65 * i / (kids - 1)) : e, nd.normalize(), len * (0.72 + r() * 0.16), Math.max(rad * 0.62, far ? 0.026 : 0.0085), k - 1); } };
    grow(V(0, -0.86, 0), V(0, 1, 0), 0.62, far ? 0.12 : 0.085, depth);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
  }
  window.DeskSeason = { day, tree, grass, bare, TRY };
})();
