// One voyage, one year. The hours follow the opening of The Pillow Book (Sei Shōnagon, c. 1000), which gives each
// season its time of day: in spring the dawn, in summer the night, in autumn the evening, in winter the early morning.
// The seasons turn where the river passes a threshold: the drum bridge, the gorge, the thousand gates. Everything
// here is written along the river, by z, and read by the distance run.
import { clamp, smoothstep } from '../lib/math.js';

export const YEAR_START = -196;

// a curve through keys that never overshoots them (monotone cubic); the columns after the first are the values
function curve(rows) {
  const x = rows.map((r) => r[0]), n = x.length, cols = rows[0].length - 1;
  const m = Array.from({ length: cols }, (_, c) => {
    const y = rows.map((r) => r[c + 1]), d = [];
    for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
    return y.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  });
  return (s, out = []) => {
    const v = clamp(s, x[0], x[n - 1]);
    let i = 0;
    while (i < n - 2 && x[i + 1] < v) i++;
    const h = x[i + 1] - x[i], t = (v - x[i]) / h, t2 = t * t, t3 = t2 * t;
    for (let c = 0; c < cols; c++) {
      out[c] = (2 * t3 - 3 * t2 + 1) * rows[i][c + 1] + (t3 - 2 * t2 + t) * h * m[c][i] + (3 * t2 - 2 * t3) * rows[i + 1][c + 1] + (t3 - t2) * h * m[c][i + 1];
    }
    return out;
  };
}

// z, hours since the first midnight. The rest of a day goes by at each threshold: under the bridge the sun crosses
// the sky, in the gorge a night and a morning, between the gates the long night
const HOURS = [
  [YEAR_START, 5.72], [-262, 6.2], [-330, 6.75], [-430, 7.25], [-520, 7.8], [-590, 8.9], [-650, 12.4], [-715, 17.0], [-770, 18.2], [-850, 18.62], [-940, 19.3], [-1080, 21.4],
  [-1140, 25.0], [-1215, 29.7], [-1290, 31.6], [-1400, 36.6], [-1500, 40.5], [-1600, 41.45], [-1700, 41.95], [-1780, 42.7], [-1870, 49.8], [-1955, 52.85], [-2060, 53.05], [-2303, 53.12],
];
// z, metres a second: slow where there is something to stay with
const SPEED = [
  [YEAR_START, 4.4], [-300, 5.2], [-480, 6.2], [-640, 7.2], [-780, 6.4], [-840, 4.8], [-1040, 5.2], [-1110, 7.8], [-1360, 7.4], [-1410, 6.2], [-1520, 7.2],
  [-1680, 6.2], [-1880, 6.0], [-1990, 6.6], [-2080, 5.0], [-2150, 6.6], [-2303, 6.0],
];
// where one season gives way to the next: z from, z to
const TURNS = [[-505, -640], [-1175, -1400], [-1765, -1900]];
// the camera, seen from the boat: z, yaw and pitch about it (rad), distance, height of the point looked at, field
const CAMERA = [
  [YEAR_START, 0.62, 0.035, 8.6, 2.5, 50],
  [-290, 0.42, 0.10, 11.5, 2.6, 50],
  [-430, -0.25, 0.13, 13, 2.8, 50],
  [-540, -0.75, 0.10, 12, 3.2, 52],
  [-640, -0.3, 0.05, 11, 2.8, 50],
  [-740, 0.16, 0.03, 11, 2.7, 48],
  [-815, -0.35, 0.09, 13, 3.4, 48],
  [-885, -0.62, 0.05, 13.5, 4.6, 50],
  [-955, 0.35, 0.10, 12, 2.6, 48],
  [-1030, 0.95, 0.12, 13, 2.2, 46],
  [-1130, 0.45, 0.05, 9.5, 2.8, 50],
  [-1300, 0.1, -0.005, 8.5, 3.6, 55],
  [-1385, 0.66, 0.02, 11, 5.0, 55],
  [-1480, 0.25, 0.16, 15, 2.8, 50],
  [-1590, -0.42, 0.10, 14, 3.6, 46],
  [-1690, -0.06, 0.09, 12, 2.3, 48],
  [-1830, 0.0, 0.09, 11, 2.3, 50],
  [-1920, 0.02, 0.30, 21, 1.6, 46],
  [-2025, -0.2, 0.10, 14, 2.5, 48],
  [-2078, -0.5, 0.07, 13, 2.4, 50],
  [-2130, -0.1, 0.13, 15, 2.8, 46],
  [-2185, 0.0, 0.10, 14, 3.4, 44],
  [-2250, -0.1, 0.10, 14, 3.4, 44],
];
// the four passages, and where on the river each is read
export const PASSAGES = [
  { z: YEAR_START, season: 0 }, { z: -842, season: 1 }, { z: -1535, season: 2 }, { z: -1945, season: 3 },
];

export class Year {
  constructor(journey) {
    this.j = journey;
    const byS = (rows) => curve(rows.map(([z, ...v]) => [journey.sAtZ(z), ...v]));
    this._h = byS(HOURS);
    this._v = byS(SPEED);
    this._c = byS(CAMERA);
    this.turns = TURNS.map(([a, b]) => [journey.sAtZ(a), journey.sAtZ(b)]);
    this.s0 = journey.sAtZ(YEAR_START);
    this.mix = [1, 0, 0, 0];
    this.passage = -1;
    this.onPassage = null;
    this._o = [];
    this._cam = { yaw: 0, pitch: 0, dist: 13, y: 2, fov: 50 };
  }

  hours(s) { return this._h(s, this._o)[0] % 24; }
  speed(s) { return this._v(s, this._o)[0]; }

  // season weights at s, and how far into a turn it is (0 between turns, 1 at the middle of one)
  seasons(s) {
    const [a, b, c] = this.turns.map(([p, q]) => smoothstep(p, q, s));
    const m = this.mix;
    m[0] = 1 - a; m[1] = a * (1 - b); m[2] = a * b * (1 - c); m[3] = a * b * c;
    this.turning = Math.max(...[a, b, c].map((k) => 4 * k * (1 - k)));
    return m;
  }

  weather(z) {
    if (z > -1165) return 'clear';
    if (z > -1330) return 'rain'; // the summer goes out in a night of rain
    if (z > -1440) return 'mist';
    if (z > -1770) return 'clear';
    return z > -2075 ? 'snow' : 'clear';
  }

  camera(s, tall = false) {
    const o = this._c(s, this._o), c = this._cam;
    c.yaw = o[0]; c.pitch = o[1]; c.dist = o[2]; c.y = o[3]; c.fov = o[4]; c.aside = 0;
    if (tall) {
      // an upright picture has no room at its side for the man fishing: he is met ahead, from behind the boat
      const at = (z) => this.j.sAtZ(z), near = smoothstep(at(-2040), at(-2092), s);
      const k = smoothstep(at(-1985), at(-2020), s) * (1 - smoothstep(at(-2080), at(-2106), s));
      c.yaw += (0.06 - c.yaw) * k; c.pitch += (0.07 - c.pitch) * k; c.dist += (15 - c.dist) * k; c.aside = -(2.9 + 1.4 * near) * k;
    }
    return c;
  }

  // the passage of the season is read once, as the boat reaches it
  read(z) {
    let k = -1;
    for (let i = 0; i < PASSAGES.length; i++) if (z <= PASSAGES[i].z) k = i;
    if (k > this.passage) {
      this.passage = k;
      this.onPassage?.(PASSAGES[k].season);
    }
  }

  begin(z = YEAR_START) {
    this.passage = -1;
    for (let i = 0; i < PASSAGES.length; i++) if (z < PASSAGES[i].z - 60) this.passage = i;
  }
}
