// The composed shots of the year, kept apart from what plays them: the film that stands in for the river goes by the same
// list, and has no use for a renderer.
import { clamp, lerp } from '../lib/math.js';
import { SITES } from '../world/sites.js';
import { riverAt } from '../world/layout.js';

const ease = (a, b, t) => { const u = clamp((t - a) / (b - a), 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };
const slow = (a, b, t) => { const u = clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

// a view from the boat: metres to its right, above the water, ahead of it. from, to: [[eye], [look], field]
const pan = (from, to, a, b, e = slow) => Object.assign((t, o) => {
  const k = e(a, b, t);
  o.boat(lerp(from[0][0], to[0][0], k), lerp(from[0][1], to[0][1], k), lerp(from[0][2], to[0][2], k), o.pos);
  o.boat(lerp(from[1][0], to[1][0], k), lerp(from[1][1], to[1][1], k), lerp(from[1][2], to[1][2], k), o.look);
  o.fov = lerp(from[2], to[2], k);
}, { rides: true });
// a view that stands still in the valley while the boat goes by: x, y, z
const stand = (from, to, a, b, e = slow) => (t, o) => {
  const k = e(a, b, t);
  o.pos.set(...from[0].map((v, i) => lerp(v, to[0][i], k)));
  o.look.set(...from[1].map((v, i) => lerp(v, to[1][i], k)));
  o.fov = lerp(from[2], to[2], k);
};

const FALL = { x: riverAt(SITES.waterfall.z).x - riverAt(SITES.waterfall.z).w, z: SITES.waterfall.z };

// z: where the boat is when the shot begins; sec: how long it is held; speed in m/s; tallZ: where it begins
// in an upright picture
export const SHOTS = [
  { id: 'mirror', z: -318, sec: 24, speed: 1.05,
    wide: pan([[3.5, 1.9, -8], [14, -2.7, -1], 23], [[-7, 1.8, -15], [3.5, 0.5, 12], 42], 3.4, 11.2, ease),
    tall: pan([[5.5, 1.7, -6], [14, -3.8, 3], 28], [[-3.4, 1.7, -15], [5.2, 3.6, 12], 50], 3.4, 11.2, ease) },
  { id: 'avenue', z: -430, sec: 12, speed: 3.2,
    wide: pan([[5.6, 1.1, 13], [-1.2, 2.2, -4], 40], [[4.6, 1.5, 8], [-1.6, 2.3, -8], 40], 0, 12),
    tall: pan([[7.4, 1.3, 12], [-2.4, 3.4, -4], 48], [[6.9, 1.5, 10.6], [-2.9, 3.5, -5.4], 48], 0, 12) },
  // the blossom goes: the river turns to summer, and then the trees let go of everything at once
  { id: 'fubuki', z: -544, sec: 23, speed: 2.5,
    wide: pan([[4.6, 2.7, -9.5], [-3.2, 0.6, 8], 46], [[-5.2, 1.7, -12.5], [2.4, 3.4, 10], 48], 7, 15, ease),
    tall: pan([[4.6, 2.6, -11], [-4.2, 2.6, 8], 52], [[-4.4, 1.8, -13.5], [4.4, 4.2, 10], 52], 7, 15, ease) },
  { id: 'bridge', z: -657, sec: 14, speed: 4.8,
    wide: pan([[0, 1.5, -13], [0, 2.4, 20], 46], [[0, 1.7, -16], [0, 3.2, 20], 46], 0, 14),
    tall: pan([[0, 1.6, -14], [0, 2.6, 20], 62], [[0, 1.9, -17], [0, 3.6, 20], 62], 0, 14) },
  { id: 'fires', z: -846, sec: 19, speed: 3.4,
    wide: pan([[-6, 2.6, -15], [5, 6.5, 14], 48], [[-8, 2.4, -16], [6, 6, 12], 48], 0, 19),
    tall: pan([[-2.6, 2.8, -17], [2, 7, 14], 64], [[-3.4, 2.4, -18], [2.4, 6.6, 12], 64], 0, 19) },
  { id: 'fireflies', z: -1008, sec: 18, speed: 2.4,
    wide: pan([[6, 3.0, -11], [-4, -0.4, 7], 44], [[7, 2.2, -13], [-4, 0.9, 8], 44], 4, 16),
    tall: pan([[2.8, 3.4, -14], [-1.2, 0, 7], 60], [[3.4, 2.5, -16], [-1.4, 1.2, 8], 60], 4, 16) },
  { id: 'rain', z: -1236, sec: 10, speed: 4.4,
    wide: pan([[4.6, 5.6, 8.0], [-1.6, 0.0, -3.0], 42], [[4.0, 5.0, 6.4], [-1.8, 0.2, -3.6], 42], 0, 10),
    tall: pan([[2.6, 6.6, 9.4], [-0.6, 0.2, -4], 56], [[2.3, 5.9, 7.8], [-0.8, 0.5, -4], 56], 0, 10) },
  { id: 'fall', z: -1382, sec: 13, speed: 2.7,
    wide: stand([[FALL.x + 18.5, 1.3, FALL.z + 27], [FALL.x + 2, 8.6, FALL.z + 0.5], 52], [[FALL.x + 17, 1.3, FALL.z + 23], [FALL.x + 1.4, 10.2, FALL.z + 0.5], 52], 0, 13),
    tall: stand([[FALL.x + 18, 1.4, FALL.z + 27], [FALL.x + 1.5, 11.6, FALL.z + 0.5], 64], [[FALL.x + 17, 1.3, FALL.z + 23.5], [FALL.x + 1, 12.8, FALL.z + 0.5], 64], 0, 13) },
  // the gorge's maples take the colour the river has had since the summer
  { id: 'maples', z: -1540, sec: 17, speed: 2.6,
    wide: pan([[-5.5, 1.5, -12], [2.5, 2.0, 10], 44], [[-6.5, 1.9, -13], [2.5, 3.6, 10], 46], 2, 15),
    tall: pan([[4.2, 1.7, -14], [-5.2, 3.4, 10], 50], [[4.8, 1.9, -15], [-5.6, 4.4, 10], 50], 2, 15) },
  { id: 'frost', z: -1636, sec: 17, speed: 2.2,
    wide: pan([[5, 3.0, -13], [-2.6, 0.2, 9], 44], [[6, 3.6, -14], [-2.6, 0.0, 9], 44], 0, 17),
    tall: pan([[3.4, 3.2, -14], [-3.2, 1.2, 9], 54], [[4.0, 3.8, -15], [-3.2, 1.0, 9], 54], 0, 17) },
  { id: 'gates', z: -1768, sec: 20, speed: 4.4,
    wide: pan([[0, 1.6, -11], [0, 1.9, 14], 46], [[0, 2.2, -14], [0, 2.1, 14], 48], 0, 20),
    tall: pan([[0, 1.7, -13], [0, 2.4, 14], 62], [[0, 2.3, -16], [0, 2.8, 14], 64], 0, 20) },
  { id: 'angler', z: -2076, tallZ: -2090, sec: 14, speed: 1.9,
    wide: pan([[-3.6, 1.5, -9], [-6.4, 1.2, 14], 42], [[-3.2, 1.6, -13], [-8.0, 1.0, 8], 42], 0, 14),
    tall: stand([[-8.6, 1.5, -2074], [-5.6, 4.2, -2120], 46], [[-8.2, 1.3, -2077], [-5.8, 4.4, -2120], 46], 0, 14) },
  { id: 'mouth', z: -2124, sec: 17, speed: 3.4,
    wide: pan([[-3.5, 1.7, -16], [1.2, 2.6, 20], 40], [[-1.5, 2.4, -16], [0.6, 1.4, 20], 40], 2, 15),
    tall: pan([[-1.8, 1.8, -18], [0.6, 3.2, 20], 56], [[-0.8, 2.6, -18], [0.4, 1.8, 20], 56], 2, 15) },
];
