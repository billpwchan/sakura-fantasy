// 除夜の鐘. On the last night of the year a temple bell is struck 108 times, once for each worldly desire, and the
// last stroke falls in the new year. The strokes are counted by the visitor's own clock, so everybody who shares a
// midnight hears the same one: a stroke every half minute from 23:06, the 107th fifteen seconds before midnight and
// the 108th fifteen after. The address ?joya rings it on any other day, from the first stroke or from ?joya=<n>.
export const STROKES = 108;
const EVERY = 30, SWING = 2.4; // seconds between strokes; the beam is drawn back this long before one
const HOUR = 3600e3;

// when tonight's last stroke falls (ms), or null on any other night; it opens an hour and a half before midnight
// and stays open an hour after it
export function lastStroke(now = Date.now()) {
  const d = new Date(now), y = d.getFullYear() + (d.getMonth() === 11 ? 1 : 0);
  const midnight = new Date(y, 0, 1).getTime();
  return now > midnight - 1.5 * HOUR && now < midnight + HOUR ? midnight + EVERY * 500 : null;
}

// the days before, when a visitor can still be told of it: the calendar file of that year, or null. Its hour carries no
// time zone, so it falls at 23:06 wherever the visitor is
export function eve(now = new Date()) {
  return now.getMonth() === 11 && now.getDate() >= 20 ? nextNight(now) : null;
}
// the calendar file of the next such night (made by src/joya/page.js), or null while it is this one
export function nextNight(now = new Date()) {
  return lastStroke(now.getTime()) ? null : `/joya/${now.getFullYear()}.ics`;
}

const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

// how far the beam hangs from the bell (m), `t` seconds from a stroke: drawn back, let go, and swinging to rest
export function beamGap(t) {
  const rest = 0.34, drawn = 0.86;
  if (t < -0.7) return rest + (drawn - rest) * ease(clamp01((t + SWING) / (SWING - 0.7)));
  if (t < 0) return drawn * (1 - ((t + 0.7) / 0.7) ** 2);
  return rest * (1 - Math.exp(-t * 0.9) * Math.cos(t * 2.6));
}

export class Joya {
  // `ask` is the value of ?joya, or null when the night itself brought the visitor here
  constructor(ask, night = lastStroke()) {
    this.ask = ask;
    this.last = night;
    this.count = 0;
    this.onStroke = null;
  }

  // the visitor has set off: on any other day the first stroke comes a few seconds from now
  begin(now = Date.now()) {
    if (!this.last) this.last = now + 9000 + (STROKES - Math.min(STROKES, Math.max(1, parseInt(this.ask) || 1))) * EVERY * 1000;
    this.count = this.passed(now);
  }

  passed(now) { return Math.min(STROKES, Math.max(0, STROKES + Math.floor((now - this.last) / (EVERY * 1000)))); }

  get done() { return this.count >= STROKES; }

  // seconds since the last stroke of the year
  after(now = Date.now()) { return this.last ? (now - this.last) / 1000 : -Infinity; }

  // returns the beam's distance from the bell
  update(now = Date.now()) {
    if (!this.last) return beamGap(60);
    const n = this.passed(now);
    if (n > this.count) { this.count = n; this.onStroke?.(n); }
    const since = (now - (this.last - (STROKES - n) * EVERY * 1000)) / 1000; // from the latest stroke, or to the first
    const to = EVERY - since;
    return n < STROKES && to < SWING ? beamGap(-to) : n < 1 ? beamGap(60) : beamGap(since);
  }
}

// 1 → 一, 72 → 七十二, 108 → 百八, 1204 → 千二百四; from ten thousand on, in 万
export function kanji(n) {
  const D = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (n >= 10000) return kanji(Math.floor(n / 10000)) + '万' + (n % 10000 ? kanji(n % 10000) : '');
  return [[1000, '千'], [100, '百'], [10, '十']].map(([k, u]) => { const d = Math.floor(n / k) % 10; return d ? (d > 1 ? D[d] : '') + u : ''; }).join('') + D[n % 10];
}
