// The valley as a live wallpaper (?wallpaper): no interface and no sound. The hour is the one on the wall, the season
// is the one outside, and the boat is on the stretch of river that belongs to that hour: misty shallows at dawn, the
// avenue in the morning, the gates towards dusk, the lake of lanterns at night. One long shot after another, thirty
// frames a second. ?wallpaper&south turns the seasons round; &s= &h= &w= hold a season, an hour or the weather. Packed
// for Wallpaper Engine and Lively (wallpaper/build.mjs) it has the same choices as options, and sound if asked for.
import * as THREE from 'three';
import { smoothstep } from '../lib/math.js';
import { terrainHeight } from '../world/layout.js';
import { Thicket } from './thicket.js';

const SHOT = 90, DIP = 1.8; // seconds
const SPEED = 1.3; // m/s, about a quarter of the voyage's
// round the boat: [yaw from, yaw to, pitch, distance]. Far enough back that the valley is the picture and the boat is in
// it; yaw 0 looks downstream from astern, and on the lake -PI/2 has the island and its tree behind the boat
const RIVER = [[0.42, 0.24, 0.17, 17], [-0.5, -0.3, 0.3, 27], [2.62, 2.8, 0.13, 21], [0.75, 0.5, 0.46, 44]];
// the gorge is narrow: the camera keeps to the channel, or it stands in the bamboo
const GORGE = [[0.2, 0.05, 0.16, 17], [2.95, 3.12, 0.12, 20], [-0.12, 0.04, 0.34, 28]];
const LAKE = [[-1.3, -1.62, 0.13, 23], [-1.95, -1.7, 0.24, 34], [0.3, 0.1, 0.16, 18]];
const eye = new THREE.Vector3(), look = new THREE.Vector3(), boat = new THREE.Vector3();
const PIXELS = 3.4e6; // sharp enough on a Retina screen, and at thirty frames the fans stay quiet

export class Wallpaper {
  constructor(params, { journey, env, director, pipe, ctl, sound, trees, placed }) {
    Object.assign(this, { params, journey, env, director, pipe, ctl, sound });
    this.thicket = new Thicket(trees.userData.species, placed);
    this.t = 0;
    this.gap = 30; // ms between frames
    this.pixels = PIXELS;
    journey.cruise = journey.target = SPEED;
    ctl.autoTime = false;
    if (!params.has('s')) { ctl.season = this.season(); env.setSeason(ctl.season); }
    env.setHours(this.hours(), true);
    this.shot = Math.floor(Math.random() * 12);
    pipe.lockScale = true;
    this.fit();
    addEventListener('resize', () => this.fit());
    // the voyage's keys do nothing here: one press of C would leave every later shot on the boat's boards
    addEventListener('keydown', (e) => e.stopImmediatePropagation(), true);
    this.place();
    // whoever holds the options hands them over now, and again whenever one is moved
    window.wallpaperReady?.((o) => this.set(o));
  }

  // { season: 0-3, hour: 0-24, weather, south } with null for "as it is outside"; { sound: 0-1, smooth, sharp }
  set(o) {
    const P = this.params, hold = (k, v) => { if (v == null || v === false) P.delete(k); else P.set(k, v === true ? '' : v); };
    if ('season' in o) hold('s', o.season);
    if ('hour' in o) hold('h', o.hour);
    if ('weather' in o) hold('w', o.weather);
    if ('south' in o) hold('south', o.south);
    if ('smooth' in o) this.gap = o.smooth ? 0 : 30;
    if ('sharp' in o) { this.pixels = o.sharp ? 9e6 : PIXELS; this.fit(); }
    if ('sound' in o) this.volume(o.sound);
    if (!['season', 'hour', 'weather', 'south'].some((k) => k in o)) return;
    this.ctl.season = P.has('s') ? +P.get('s') : this.season();
    this.env.setSeason(this.ctl.season);
    this.ctl.autoWeather = !P.has('w');
    if (P.has('w')) this.env.setWeather(P.get('w'));
    this.env.setHours(this.hours(), true);
    this.t = 0;
    this.place();
  }

  volume(v) {
    const S = this.sound;
    if (v > 0 && !S.on) S.start();
    else if (!v && S.on) S.setOn(false);
    this.ctl.sound = v > 0;
    if (!S.output) return;
    this.full ??= S.output.gain.value;
    S.output.gain.setTargetAtTime(this.full * v * v, S.ctx.currentTime, 0.2);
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

  fit() { this.pipe.setScale(Math.min(1, Math.sqrt(this.pixels / (innerWidth * innerHeight * this.pipe.dpr ** 2)))); }

  // the stretch of river whose hour this is, somewhere along it so that a morning is not one view repeated, and a view
  // of it that no branch gets in the way of: nobody can step aside from a wallpaper
  place() {
    const J = this.journey;
    let best = null;
    for (let i = 0; i < 14 && !(best?.lost <= 1); i++) {
      const s = this.stretch() * J.total, { z } = J.sample(s, {});
      let view = this.next(s > J.orbitS - 40 ? LAKE : (z < -1120 && z > -1760) || i > 7 ? GORGE : RIVER); // (which is clear wherever the trees close in)
      if (i % 2) view = [-view[0], -view[1], view[2], view[3]]; // from over the other shoulder
      const lost = this.lost(s, view);
      if (!best || lost < best.lost) best = { s, z, view, lost };
    }
    J.jump(best.s);
    J.speed = SPEED;
    if (this.ctl.autoWeather) this.env.setWeather(J.weatherAt(best.z, this.ctl.season));
    this.env.update(0, true);
    this.view = best.view;
    this.frame();
    this.director.first = true;
  }

  stretch() {
    const J = this.journey, h = this.hours();
    if (h <= 5.75 || h >= 20.5) return 0.9 + Math.random() * 0.05; // after nightfall, among the lanterns
    let a = 0, b = 0.92;
    for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (J.hourAt(m) < h) a = m; else b = m; }
    return Math.max(0.004, a + (Math.random() - 0.5) * 0.05);
  }

  // how much a shot from here suffers from the trees along the way; more than 1 is too much: a fifth of the picture
  // behind a branch at the lens, or the boat out of sight for a tenth of the time
  lost(s, [a, b, pitch, dist]) {
    const aspect = innerWidth / innerHeight, winter = this.ctl.season === 3, far = dist * (aspect < 1 ? 0.8 : 1), N = 30;
    let near = 0, hidden = 0;
    for (let i = 0; i <= N; i++) {
      const { x, z, tx, tz } = this.journey.sample(s + (SPEED * SHOT * i) / N, {});
      const yaw = Math.atan2(tx, tz) + Math.PI + a + ((b - a) * i) / N, flat = far * Math.cos(pitch);
      eye.set(x + Math.sin(yaw) * flat, 0, z + Math.cos(yaw) * flat);
      eye.y = Math.max(1.4 + far * Math.sin(pitch), Math.max(terrainHeight(eye.x, eye.z), 0) + 0.45);
      const l = this.thicket.lost(eye, look.set(x + tx * 3.5, 1.6 + far * 0.04, z + tz * 3.5), boat.set(x, 1.6, z), { aspect, winter });
      near = Math.max(near, l % 1); hidden += l >= 1 ? 1 : 0;
    }
    return Math.max(near / 0.2, hidden / (N + 1) / 0.1);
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
