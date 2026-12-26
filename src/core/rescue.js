// Help for a machine that is far too slow for the scene. The governor steps the render scale a little at a time and
// counts its window in frames, so the slower the machine, the later its help: at 10 fps the way down took most of a
// minute. This one counts in time and goes straight to the scale the measured frame asks for. It also notices when
// fewer pixels do not help (a display held at 30 fps, a machine short of something else) and gives the sharpness back.
const WINDOW = 1200; // ms of frames behind each judgement
const CAPPED = 36; // up to here it may be a display held at 30 fps, which nothing left out will speed up
const SLOW = 30; // a median frame longer than this is a machine in trouble, not one a small step will settle

export class Rescue {
  // lighten(): leaves one more thing out of the scene, for a machine still in trouble at the lowest scale, and says
  // whether there is more to leave out
  constructor(gov, lighten = null) {
    this.gov = gov;
    this.lighten = lighten;
    this.dts = [];
    this.sum = 0;
    this.wait = 4000; // the first frames compile and upload, and say nothing about the machine
    this.bad = 0;
    this.floor = 0;
    this.top = null; // the sharpest scale of this slow spell and its median frame
    this.hold = 0;
    this.holdFor = 300e3;
  }

  rest(ms) { this.wait = ms; this.dts.length = 0; this.sum = 0; }

  // true while the scale is being held and the governor should leave it alone
  tick(dtMs) {
    if (this.hold > 0) { this.hold -= dtMs; return true; }
    if (this.wait > 0) { this.wait -= dtMs; return false; }
    this.dts.push(dtMs);
    this.sum += dtMs;
    if (this.sum < WINDOW || this.dts.length < 4) return false;
    const mid = this.dts.sort((a, b) => a - b)[this.dts.length >> 1];
    this.rest(0);
    const g = this.gov, from = g.scale;
    if (mid < 19.5) { this.top = null; this.bad = this.floor = 0; return false; }
    if (!this.top || from >= this.top.scale) this.top = { scale: from, mid };
    this.bad = mid > SLOW ? this.bad + 1 : 0;
    if (from <= g.minScale + 0.005) {
      if (++this.floor < 2) return false;
      this.floor = 0;
      // far fewer pixels and hardly a faster frame: they were not what it was short of
      const flat = this.top.scale > from + 0.15 && mid > this.top.mid * 0.8;
      if (!(flat && mid <= CAPPED) && this.save()) return false;
      if (flat) {
        g.setScale(g.maxScale);
        this.hold = this.holdFor;
        this.holdFor *= 2;
        this.top = null;
        return true;
      }
    } else if (this.bad >= 2) {
      this.bad = 0;
      g.setScale(from * Math.max(0.5, Math.min(0.88, Math.sqrt(16 / mid))));
      this.rest(500);
    }
    return false;
  }

  save() {
    if (!this.lighten) return false;
    if (!this.lighten()) this.lighten = null;
    this.rest(1000);
    return true;
  }
}
