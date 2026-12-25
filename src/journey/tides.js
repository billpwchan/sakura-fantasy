// How the seasons turn on the year's voyage. The river turns first: for a while it mirrors the season on its banks, then
// a ring runs out over it (from the visitor's hand, or from the oar) and it shows the one that is on its way; and
// further down, at the threshold, that season climbs out of the water into the trees, and river and land agree again.
export const YEAR_START = -318;

// season: on the banks; next: what the river turns to at `turn` and the land at `land` (z). The other season keeps its
// own hour: `lag` hours from the land's, or a fixed `hour`. In the first the river has already turned
export const TIDES = [
  { season: 3, next: 0, turn: 1e9, land: -329.5, lag: 2 },
  { season: 0, next: 1, turn: -546, land: -567, lag: 0 },
  { season: 1, next: 2, turn: -1010, land: -1546, hour: 17.8 },
  { season: 2, next: 3, turn: -1637.5, land: -1800, hour: 7.4 },
  { season: 3, next: 0, turn: -2146, land: -1e9, lag: 1.1 },
];
const WAIT = 3.2, FIRST = 5; // seconds the river waits for a hand before the oar turns it; longer while nobody has touched it yet
const RISE = [9, 10, 11, 13];

export class Tides {
  constructor({ env, mirror, boat, sound }) {
    Object.assign(this, { env, mirror, boat, sound });
    this.i = 0;
    this.on = false;
    this.wait = 0;
    this.known = false; // a hand has been in the water
  }

  at(z) { let i = TIDES.length - 1; while (i > 0 && z > TIDES[i - 1].land) i--; return i; }

  // as if the boat had always been at z
  begin(z) {
    const i = this.at(z), T = TIDES[i], turned = z < T.turn - 1;
    if (this.on && i === this.i && !this.env.rise && turned === (this.mirror.turned || !!this.mirror.ring?.turn)) return;
    this.on = true;
    this.i = i; this.wait = 0; this.rising = false;
    this.env.settle();
    this.env.setSeason(T.season);
    this.mirror.season(T.next, T);
    this.mirror.all(turned);
  }

  // the voyage of a single season, or a season taken by hand: the river tells the truth, and a touch shows what is next
  end(season) {
    this.on = false;
    this.env.settle();
    this.mirror.all(false);
    this.mirror.season((season + 1) % 4);
  }

  get T() { return TIDES[this.i]; }
  // the river is ready to turn and waits for a hand
  get due() { return this.on && this.wait > 0 && !this.mirror.turned && !this.mirror.ring?.turn; }
  // and is near enough to it for the visitor to be told
  asks(z) { return this.on && !this.known && z <= this.T.turn + 4 && !this.mirror.turned && !this.mirror.ring?.turn && !this.env.rise; }
  // how far the land is into the change: 0 none, 1 the middle of it
  get turning() { const r = this.env.rise; return r ? Math.sin(Math.PI * Math.min(1, r.t / r.dur)) : 0; }

  touch(x, z) {
    this.known = true;
    if (this.due) { this.turn(x, z); return; }
    if (!this.on && !this.mirror.open_) this.mirror.season((this.env.season + 1) % 4); // whoever chose the season on the banks
    this.mirror.look(x, z);
  }

  turn(x, z) { this.mirror.turn(x, z); this.wait = 0; this.sound.event('turn', { season: this.T.next }); }

  rise(x, z, dur) {
    const T = this.T, { env, mirror } = this;
    if (!mirror.turned) mirror.all();
    env.riseTo(T.next, x, z, dur);
    // the river's hour and weather come round to the land's while it climbs, so that afterwards the two agree
    let d = mirror.env.hours - env.hours;
    if (d > 12) d -= 24; else if (d < -12) d += 24;
    mirror.hour = null; mirror.weather = null; mirror.lag = d;
    this.sound.event('rise', { season: T.next });
    this.onRise?.(T.season, x, z, dur);
  }

  update(dt, pose) {
    if (!this.on) return;
    const T = this.T, { env, mirror } = this;
    if (env.rise) mirror.lag *= Math.exp(-dt * 0.55);
    if (this.rising && !env.rise) { // it has climbed: the river tells the truth again
      this.rising = false;
      if (this.i < TIDES.length - 1) {
        this.i++;
        mirror.all(false);
        mirror.season(this.T.next, this.T);
      }
      return;
    }
    if (env.rise) { this.rising = true; return; }
    if (pose.z <= T.land) { this.rise(pose.x + Math.sin(pose.heading) * 9, pose.z + Math.cos(pose.heading) * 9, RISE[this.i]); return; }
    if (pose.z <= T.turn && !mirror.turned && !mirror.ring?.turn) {
      this.wait += dt;
      if (this.wait > (this.known ? WAIT : FIRST)) this.turn(this.boat.oarW.x, this.boat.oarW.y);
    }
  }
}
