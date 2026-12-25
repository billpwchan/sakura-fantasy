// The valley as a live wallpaper (?wallpaper): no interface and no sound. The hour is the one on the wall, the season
// is the one outside, and the boat is on the stretch of river that belongs to that hour: misty shallows at dawn, the
// avenue in the morning, the gates towards dusk, the lake of lanterns at night. One long shot after another, thirty
// frames a second. ?wallpaper&south turns the seasons round; &s= &h= &w= hold a season, an hour or the weather.
import { smoothstep } from '../lib/math.js';

const SHOT = 90, DIP = 1.8; // seconds
const SPEED = 1.3; // m/s, about a quarter of the voyage's
// round the boat: [yaw from, yaw to, pitch, distance]. Far enough back that the valley is the picture and the boat is in
// it; yaw 0 looks downstream from astern, and on the lake -PI/2 has the island and its tree behind the boat
const RIVER = [[0.42, 0.24, 0.17, 17], [-0.5, -0.3, 0.3, 27], [2.62, 2.8, 0.13, 21], [0.75, 0.5, 0.46, 44]];
// the gorge is narrow: the camera keeps to the channel, or it stands in the bamboo
const GORGE = [[0.2, 0.05, 0.16, 17], [2.95, 3.12, 0.12, 20], [-0.12, 0.04, 0.34, 28]];
const LAKE = [[-1.3, -1.62, 0.13, 23], [-1.95, -1.7, 0.24, 34], [0.3, 0.1, 0.16, 18]];
const PIXELS = 3.4e6; // sharp enough on a Retina screen, and at thirty frames the fans stay quiet

export class Wallpaper {
  constructor(params, { journey, env, director, pipe, ctl }) {
    Object.assign(this, { params, journey, env, director, pipe, ctl });
    this.t = 0;
    journey.cruise = journey.target = SPEED;
    ctl.autoTime = false;
    if (!params.has('s')) { ctl.season = this.season(); env.setSeason(ctl.season); }
    env.setHours(this.hours(), true);
    this.shot = Math.floor(Math.random() * 12);
    pipe.lockScale = true;
    this.fit();
    addEventListener('resize', () => this.fit());
    this.place();
  }

  hours() {
    if (this.params.has('h')) return parseFloat(this.params.get('h'));
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  }

  season() {
    const m = new Date().getMonth(); // spring opens in March
    return (Math.floor(((m + 10) % 12) / 3) + (this.params.has('south') ? 2 : 0)) % 4;
  }

  fit() { this.pipe.setScale(Math.min(1, Math.sqrt(PIXELS / (innerWidth * innerHeight * this.pipe.dpr ** 2)))); }

  // the stretch of river whose hour this is, somewhere along it so that a morning is not one view repeated
  place() {
    const J = this.journey, h = this.hours();
    let f = 0.9 + Math.random() * 0.05; // after nightfall, among the lanterns
    if (h > 5.75 && h < 20.5) {
      let a = 0, b = 0.92;
      for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (J.hourAt(m) < h) a = m; else b = m; }
      f = Math.max(0.004, a + (Math.random() - 0.5) * 0.05);
    }
    J.jump(f * J.total);
    J.speed = SPEED;
    const { z } = J.sample(J.s, {});
    if (this.ctl.autoWeather) this.env.setWeather(J.weatherAt(z, this.ctl.season));
    this.env.update(0, true);
    this.view = this.next(J.s > J.orbitS - 40 ? LAKE : z < -1120 && z > -1760 ? GORGE : RIVER);
    this.frame();
    this.director.first = true;
  }

  next(list) { return list[this.shot++ % list.length]; }

  frame() {
    const [a, b, pitch, dist] = this.view, D = this.director;
    D.yaw = D.wantYaw = a + (b - a) * (this.t / SHOT);
    D.pitch = D.wantPitch = pitch;
    D.dist = D.wantDist = dist * (innerWidth < innerHeight ? 0.8 : 1);
  }

  update(dt) {
    this.t += dt;
    if (this.t > SHOT) {
      this.t = 0;
      if (!this.params.has('s') && this.season() !== this.ctl.season) { this.ctl.season = this.season(); this.env.setSeason(this.ctl.season); }
      this.place();
    }
    this.frame();
    this.env.setHours(this.hours());
    this.pipe.post.composite.uniforms.uFade.value = Math.max(1 - smoothstep(0, DIP, this.t), smoothstep(SHOT - DIP, SHOT - 0.1, this.t));
  }
}
