// The year as a film of the river: some dozen composed shots, each with its own stretch of water, its own framing and
// its own few seconds. A hand on the picture takes the camera over at any moment and the boat simply sails on; left
// alone, the next shot takes it back.
import { SHOTS } from './shots.js';

export class Reel {
  // hold(): keeps the picture as it is, to dissolve out of; arrive(z): sets season, hour and weather for a new place
  constructor({ journey, director, camera, hold, arrive, pace }) {
    Object.assign(this, { journey, director, camera, hold, arrive, pace });
    this.i = -1;
    this.t = 0;
    this.on = false; // a shot has the camera
    this.live = false; // the year is being shown as a film at all
    this.o = { pos: null, look: null, fov: 45, boat: (r, u, f, out) => {
      const p = journey.pose, s = Math.sin(this.h), c = Math.cos(this.h);
      return out.set(p.x + s * f - c * r, u, p.z + c * f + s * r);
    } };
    this.h = 0;
  }

  get shot() { return this.on ? SHOTS[this.i] : null; }

  begin(z = SHOTS[0].z, cut = false) {
    this.live = true;
    let i = 0;
    while (i < SHOTS.length - 1 && SHOTS[i].z > z + 4) i++;
    this.play(i, cut);
  }

  play(i, cut = true, jump = true) {
    const s = SHOTS[i], j = this.journey;
    this.i = i; this.t = 0; this.on = true;
    if (cut) this.hold();
    if (jump) { const z = this.camera.aspect < 1 && s.tallZ || s.z; j.jump(j.sAtZ(z)); j.update(0); this.arrive(z); }
    this.h = j.pose.heading;
    if (j.target > 0) j.speed = s.speed;
    this.pace = s.speed;
    const run = (f) => (state, pos, look) => { this.o.pos = pos; this.o.look = look; f(this.t, this.o); state.fov = this.o.fov; };
    this.director.play({ frame: run(s.wide), tall: run(s.tall || s.wide), ease: 0, fov: 45, reel: true, rides: !!(this.camera.aspect < 1 && s.tall || s.wide).rides });
  }

  // a hand has taken the camera: the voyage goes on under it, at its own pace
  leave() { this.on = false; }
  stop() { this.on = this.live = false; }

  // the next shot down the river from here; false when there is none
  resume() {
    const z = this.journey.pose.z, i = SHOTS.findIndex((s) => s.z < z - 6);
    if (i < 0) return false;
    this.play(i);
    return true;
  }

  update(dt) {
    if (!this.live) return;
    const d = this.director;
    if (this.on) {
      if (d.mode !== 'shot' && d.mode !== 'photo') { this.leave(); return; }
      // the shot waits with the boat: behind the loader, and whenever the voyage is stopped
      const run = this.journey.target > 0 || this.i >= SHOTS.length ? 1 : 0;
      this.go = (this.go ?? run) + (run - (this.go ?? run)) * (1 - Math.exp(-dt * 2.5));
      if (d.mode !== 'photo') this.t += dt * this.go;
      // the picture turns with the river, not with every swing of the bow
      let dh = this.journey.pose.heading - this.h;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      this.h += dh * (1 - Math.exp(-dt * 0.9));
      if (d.mode === 'photo') return;
      if (this.t >= SHOTS[this.i].sec) {
        // never back up the river: the boat may have been sailed on under a photograph
        const z = this.journey.pose.z;
        let i = this.i + 1;
        while (i < SHOTS.length && SHOTS[i].z > z + 8) i++;
        if (i < SHOTS.length) this.play(i);
        else this.last?.();
      }
    } else if (d.mode === 'follow' && d.idle > 14 && !this.busy?.() && this.journey.target > 0) { if (!this.resume()) this.live = false; }
  }
}
