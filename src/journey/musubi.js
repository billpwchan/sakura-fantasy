// The end of the year's voyage, in one shot. Before dawn, in the snow, the boat comes to rest off the island where the
// sacred tree stands bare; in the water under it the tree is in full flower. A poem slip is drawn and the eye goes ashore
// with it; the visitor ties it to the cord under the tree. Then back out over the water, until the tree and its image
// stand one above the other: and the blossom comes up out of the river and returns to the branch, while the eye goes
// round to where the first sun of spring comes up behind it. Left alone, the slip ties itself.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../lib/math.js';
import { ISLAND } from '../world/layout.js';
import { WAY } from '../world/knots.js';
import { MIKUJI, drawSlip } from './mikuji.js';
import { RETURN } from './haiku.js';

const NIGHT = 5.2, DAWN = 6.12, RISEN = 7.26; // the hour the boat arrives, the hour the tree is in flower, and the hour the sun clears the ridge
// seconds from the moment the slip is at the cord: tied; back over the water; the blossom lets go of the water; the tree
// in flower; the camera round in the light; words; the boat goes on; the voyage has its own camera again
const T = { knot: 1.6, tied: 5.0, back: 5.6, out: 16.2, lift: 16.6, bloom: 18.2, full: 33, burst: 37, round: 46, words: 41, sail: 45, away: 63 };
const GLOW = 0.8; // of the tree in the water, so that it is the brightest thing in the snow
const WAIT = 30; // how long the slip waits for a hand
const ASHORE = 8.5; // seconds from the water to the cord
const DEEP = 400; // the front of the bloom is a sphere from far below: all but level
const ROUND = 2.45; // where round the island the sun stands behind the tree (rad, from the way the boat came)

const smoother = (u) => { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };
const V = () => new THREE.Vector3();

export class Musubi {
  constructor(app) {
    Object.assign(this, app); // journey, director, env, ctl, tree, boat, sound, ui, fx, mirror, reel
    this.open = this.tree.userData.open;
    this.knots = this.tree.userData.knots;
    this.state = 0; // 0 on the way, 1 arriving, 2 the slip is drawn, 3 tied, 4 spring
    this.before = 0;
    this.guide = { yaw: 0, pitch: 0, dist: 13, y: 3, fov: 50 };
    this.a0 = Math.atan2(WAY.x, WAY.z);
    this.r0 = Math.hypot(WAY.x, WAY.z);
    this._p = V(); this._l = V();
    this.reset();
  }

  // how many slips earlier visitors have left on the tree
  count(n) { this.before = n; this.knots.show(this.ctl.year ? n : 0); }

  reset() {
    if (this.sound.score) this.sound.score.still = false;
    this.state = 0;
    this.t = 0;
    this.clock = 0;
    this.ashore = 0;
    this.env.gate = 1; this.env.gold = 0; this.mirror.calm = 0; this.mirror.glow = 0;
    this.journey.berth = this.ctl.year ? this.journey.landS : Infinity;
    this.open.set(0, 0, 0, this.ctl.year ? 0 : 1e4);
    this.knots.tied.value = 0;
    this.knots.hero.visible = false;
    this.knots.show(this.ctl.year ? this.before : 0);
    this.ui.slip?.(null);
    this.ui.spring?.(null);
    this.ui.rite?.(false);
    if (this.director.mode === 'shot' && !this.director.scripted?.reel) { this.director.setMode('follow'); this.director.first = true; }
    this.afterPhoto('follow');
  }

  // somebody taking a photograph keeps the camera; what goes on meanwhile is where they come back to
  afterPhoto(mode) { if (this.director.mode === 'photo') this.ui.prevMode = mode; }

  // where the camera has come to round the island, t seconds after the knot
  angle(t, up = false) { return this.a0 + (ROUND + (up ? 0.12 : 0) - this.a0) * lerp(smoothstep(T.lift, T.round + 6, t), smoother((t - T.lift) / (T.round - T.lift + 6)), 0.5); }

  // the one shot
  frame(s, pos, look, up = false) {
    const { at, face, along } = this.knots, t = this.state >= 3 ? this.t : 0;
    const d = Math.sin(this.clock * 0.09);
    // from the water: tree and image one above the other
    const a = this.angle(t, up) + d * 0.006 * (1 - smoothstep(T.lift, T.lift + 4, t)), w = smoothstep(T.lift + 6, T.round + 6, t), r = this.r0 * (up ? 1.16 : 1);
    pos.set(ISLAND.x + Math.sin(a) * r, 1.55 + w * 0.9, ISLAND.z + Math.cos(a) * r);
    look.set(ISLAND.x, (up ? 2.6 : 1.7) + w * (up ? 4.5 : 4.6), ISLAND.z);
    let fov = lerp(up ? 54 : 35, up ? 56 : 40, w);
    // in the end the sun has its own place in the picture, and the bright water under it
    look.x += Math.cos(a) * w * (up ? 0 : 7); look.z -= Math.sin(a) * w * (up ? 0 : 7);
    // ashore: up to the cord, and nearer still to tie
    const g = this.state === 1 ? 0 : this.state === 2 || t < T.back ? smoother(this.ashore) : 1 - smoother((t - T.back) / (T.out - T.back));
    if (g > 0) {
      const near = this.state === 3 ? smoothstep(-0.5, 2.2, t) : 0, k = 1 - g;
      const dn = lerp(up ? 1.7 : 1.5, 0.74, near), h = 0.03 + 0.03 * d;
      const p = this._p.copy(at).addScaledVector(face, dn).addScaledVector(along, up ? 0 : 0.1 * (1 - near));
      const l = this._l.copy(at).addScaledVector(along, up ? 0 : lerp(-0.34, 0.02, near));
      p.y += h; l.y += up ? lerp(-0.34, 0.03, near) : 0.05;
      const y = lerp(p.y, pos.y, smoothstep(0.02, 0.5, k));
      pos.lerpVectors(p, pos, k); pos.y = y;
      look.lerpVectors(l, look, smoothstep(0, 0.55, k));
      fov = lerp(up ? 48 : 36, fov, smoothstep(0, 0.7, k));
    }
    s.fov = fov;
  }

  // the shot begins with the boat still coming in
  shoot() {
    this.ui.rite(true);
    this.director.play({ ease: 0, fov: 41, frame: (s, pos, look) => this.frame(s, pos, look), tall: (s, pos, look) => this.frame(s, pos, look, true) });
    this.afterPhoto('shot');
  }

  arrive() {
    if (this.state) return;
    this.state = 1; this.t = 0;
    this.reel?.stop();
    if (this.ctl.seasonHeld) this.water(); else this.mirror.all(true);
    this.mirror.calm = 1; this.mirror.glow = GLOW;
    this.sound.event('ashore');
    this.shoot();
  }

  // under the island it is spring, whatever season somebody has put on the banks
  water() {
    if (!this.state || this.state > 3 || (this.state === 3 && this.t >= T.bloom)) return;
    this.mirror.season(0, { lag: 1.1 });
    this.mirror.all(true);
  }

  tie(byHand) {
    if (this.state !== 2) return;
    this.state = 3;
    this.t = -(1 - this.ashore) * ASHORE; // it is tied once the eye is there
    this.byHand = byHand;
    this.knots.hero.visible = true;
    this.ui.slip(null);
    if (byHand) this.onTie?.(this.poem);
  }

  // returns true while it holds the hour and the season itself
  update(dt, pose) {
    const { journey: j, env, ctl } = this;
    if (!ctl.year) return false;
    if (this.state === 0) {
      if (j.s > j.landS - 44 && j.s < j.landS + 5) { this.hold?.(); this.arrive(); }
      return false;
    }
    const was = this.t;
    this.t += dt;
    this.clock += dt;
    const t = this.t, at = (s) => was < s && t >= s;
    if (this.state === 1) {
      if (ctl.autoTime) env.setHours(NIGHT);
      if (j.s > j.landS - 0.4 || j.speed < 0.05) {
        this.state = 2; this.t = 0; j.target = 0;
        const n = (this.poem = drawSlip());
        this.sound.event('slip');
        this.ui.slip(MIKUJI[n], n, () => this.tie(true));
      }
      return true;
    }
    if (this.state === 2) {
      if (ctl.autoTime) env.setHours(NIGHT);
      if (this.director.mode === 'photo') { this.t = was; return true; }
      if (t > 1.6) this.ashore = Math.min(1, this.ashore + dt / ASHORE);
      if (t > WAIT) this.tie(false);
      return true;
    }
    if (this.state === 3) {
      if (t < 0) { this.ashore = Math.min(1, this.ashore + dt / ASHORE); return true; }
      if (ctl.autoTime) env.setHours(t < T.back ? NIGHT : t < T.full ? lerp(NIGHT, DAWN, smoothstep(T.back, T.full, t) * 0.5 + 0.5 * clamp((t - T.back) / (T.full - T.back), 0, 1)) : lerp(DAWN, RISEN, smoothstep(T.full, T.burst + 1.5, t)));
      env.gold = 0.8 * smoothstep(T.full, T.full + 2, t);
      env.gate = lerp(0.16, 1, smoothstep(T.burst - 1.5, T.burst + 2.5, t)); // before the sun is over the ridge there is only the sky
      if (ctl.autoWeather) env.setWeather('clear');
      this.knots.tied.value = smoothstep(T.knot, T.tied, t);
      if (at(T.knot)) this.sound.event('paper');
      if (at(T.lift)) { this.fx.rise(); this.sound.event('bloom', { until: T.burst - T.lift - 1.6 }); }
      if (at(T.burst)) { this.sound.event('sun'); if (this.sound.score) this.sound.score.still = false; } // (heard or not)
      if (at(T.bloom)) {
        this.tides.on = false; // the seasons are not the river's to turn any more, until somebody goes back up it
        const a = this.angle(t);
        env.riseTo(0, ISLAND.x + Math.sin(a) * 40, ISLAND.z + Math.cos(a) * 40, T.full - T.bloom);
      }
      if (at(T.bloom + 3)) this.ui.aside?.(RETURN, 12.5);
      if (t > T.bloom) this.mirror.lag *= Math.exp(-dt * 0.28); // the river's hour and the land's come to be one
      // the flowers climb out of the water: the lowest curtains first, the crown last
      const u = clamp((t - T.bloom) / (T.full - T.bloom), 0, 1);
      if (t > T.bloom) this.open.set(ISLAND.x, -DEEP, ISLAND.z, DEEP + 34 * (0.75 * u + 0.25 * u * u));
      if (at(T.full + 1)) this.mirror.all(false);
      if (at(T.words)) this.ui.spring(this.byHand && this.before ? this.before + 1 : 0);
      if (at(T.sail)) { j.berth = Infinity; j.target = j.cruise = 4.6; }
      if (at(T.away)) {
        this.state = 4;
        this.ui.rite(false);
        this.open.set(0, 0, 0, 1e4);
        ctl.season = 0; ctl.seasonHeld = false;
        env.setSeason(0); env.gate = 1;
        this.mirror.season(1);
        this.s0 = j.s;
        this.afterPhoto('follow');
        if (this.director.mode === 'shot') { this.hold?.(); this.director.setMode('follow'); this.director.guided = 1; this.director.first = true; }
      }
      return true;
    }
    const u = clamp((j.s - this.s0) / (j.total - this.s0), 0, 1);
    env.gold = 0.8 * (1 - smoothstep(0, 0.4, u));
    this.mirror.calm = 1 - smoothstep(0, 0.25, u);
    this.mirror.glow = GLOW * this.mirror.calm;
    if (ctl.autoTime) env.setHours(lerp(RISEN, 9.2, u));
    if (ctl.autoWeather) env.setWeather('clear');
    return true;
  }

  // round the island the camera keeps to the outside of the boat, so the tree stays in the picture
  orbit(s) {
    const g = this.guide, j = this.journey;
    const u = smoothstep(j.landS - 40, j.landS + 30, s), w = smoothstep(j.landS + 60, j.orbitS + 30, s);
    g.yaw = lerp(0.1, lerp(-0.5, -1.12, w), u); g.pitch = lerp(0.12, 0.1, u); g.dist = lerp(14, 17, u); g.y = lerp(3, 4.6, u); g.fov = 46;
    return g;
  }
}
