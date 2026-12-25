// The end of the year's voyage. Before dawn, in the snow, the boat comes to rest off the island where the sacred
// tree stands bare. A poem slip is drawn; the visitor ties it to the cord under the tree; and from that knot the tree
// comes into flower, twig by twig, while the first sun of spring comes up. Left alone, the slip ties itself.
import * as THREE from 'three';
import { U } from '../core/shared.js';
import { clamp, lerp, smoothstep } from '../lib/math.js';
import { ISLAND } from '../world/layout.js';
import { MIKUJI, drawSlip } from './mikuji.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const NIGHT = 5.12, RISEN = 6.32; // the hour the boat arrives, and the hour the sun stands on the ridge
// seconds from the moment the slip is tied
const T = { near: 0, knot: 2.6, tied: 6.2, bud: 6.6, wide: 13.2, full: 31, sail: 30, away: 54 };
const WAIT = 45; // how long the slip waits for a hand

export class Musubi {
  constructor(app) {
    Object.assign(this, app); // journey, director, env, ctl, tree, boat, sound, ui, fx
    this.open = this.tree.userData.open;
    this.knots = this.tree.userData.knots;
    this.state = 0; // 0 on the way, 1 arriving, 2 the slip is drawn, 3 tied, 4 spring
    this.before = 0;
    this.guide = { yaw: 0, pitch: 0, dist: 13, y: 3, fov: 50 };
    this.reset();
  }

  // how many slips earlier visitors have left on the tree
  count(n) { this.before = n; this.knots.show(this.ctl.year ? n : 0); }

  reset() {
    this.state = 0;
    this.t = 0;
    this.journey.berth = this.ctl.year ? this.journey.landS : Infinity;
    this.open.set(0, 0, 0, this.ctl.year ? 0 : 1e4);
    this.knots.tied.value = 0;
    this.knots.hero.visible = false;
    this.knots.show(this.ctl.year ? this.before : 0);
    this.ui.slip?.(null);
    this.ui.rite?.(false);
    if (this.director.mode === 'shot') { this.director.setMode('follow'); this.director.first = true; }
    this.afterPhoto('follow');
  }

  // somebody taking a photograph keeps the camera; what goes on meanwhile is where they come back to
  afterPhoto(mode) { if (this.director.mode === 'photo') this.ui.prevMode = mode; }
  shoot(o) { this.director.play(o); this.afterPhoto('shot'); }

  // the lake from the water, at night: the boat broadside, the bare tree over it
  wide(ease) {
    this.ui.rite(true);
    this.shoot({
      ease, fov: 38,
      frame: (s, pos, look) => {
        const d = Math.sin(s.t * 0.05);
        pos.set(ISLAND.x - 15 + d * 1.2, 2.1, ISLAND.z + 77);
        look.set(ISLAND.x + 8, 6.3, ISLAND.z); // the slip hangs on the right
      },
      tall: (s, pos, look) => { pos.z += 34; pos.x += 6; look.x -= 9.5; look.y += 2; },
    });
  }

  // and from the far side, into the light: the sun comes up behind the tree as it flowers, and when the camera has come
  // round far enough to have the bright water beside the island, the boat crosses it
  sunrise() {
    const at = (s, from, to, r) => { const u = smoothstep(0, T.away - T.wide + 4, s.t), a = lerp(from, to, u * 0.6 + 0.4 * (s.t / (T.away - T.wide))); return [Math.sin(a) * r, -Math.cos(a) * r, clamp(u, 0, 1)]; };
    this.shoot({
      ease: 0, fov: 42, fovTall: 58,
      frame: (s, pos, look) => {
        const [x, z, u] = at(s, 0.6, 0.06, 71);
        pos.set(ISLAND.x + x, 1.7 + u * 0.9, ISLAND.z + z);
        look.set(ISLAND.x - 3 - u * 17, 9.2, ISLAND.z + 4 + u * 3);
      },
      tall: (s, pos, look) => {
        const [x, z, u] = at(s, 0.66, 0.5, 76);
        pos.set(ISLAND.x + x, 1.9 + u * 0.9, ISLAND.z + z);
        look.set(ISLAND.x - 1, 11.5, ISLAND.z);
      },
    });
  }

  // under the tree: the cord, bare twigs beyond it, and past them the lake with the boat waiting
  near() {
    const { at, face, along } = this.knots;
    this.shoot({
      ease: 0, fov: 34, fovTall: 46,
      frame: (s, pos, look) => {
        const u = smoothstep(0, T.wide, s.t), d = 0.84 - 0.12 * u;
        pos.copy(at).addScaledVector(face, d).addScaledVector(along, 0.1 - 0.1 * u);
        pos.y += 0.03 - 0.05 * u;
        look.copy(at).addScaledVector(along, 0.02);
        look.y += 0.02 + 0.075 * u;
      },
      tall: (s, pos, look) => { pos.addScaledVector(along, -0.1); look.y += 0.04; },
    });
  }

  tie(byHand) {
    if (this.state !== 2) return;
    this.state = 3;
    this.t = 0;
    this.byHand = byHand;
    this.knots.hero.visible = true;
    this.open.set(this.knots.at.x, this.knots.at.y, this.knots.at.z, 0);
    this.ui.slip(null);
    if (byHand) this.onTie?.(this.poem);
    this.ui.cut(() => this.near());
  }

  // returns true while it holds the hour and the season itself
  update(dt, pose) {
    const { journey: j, env, ctl } = this;
    if (!ctl.year) return false;
    if (this.state === 0) {
      if (j.s > j.landS - 62 && j.s < j.landS + 5) { this.state = 1; this.t = 0; this.wide(11); }
      return false;
    }
    const was = this.t;
    this.t += dt;
    const t = this.t, at = (s) => was < s && t >= s;
    if (this.state === 1) {
      if (j.s > j.landS - 0.4 || j.speed < 0.05) {
        this.state = 2; this.t = 0; j.target = 0;
        const n = (this.poem = drawSlip());
        this.sound.event('slip');
        this.ui.slip(MIKUJI[n], n, () => this.tie(true));
      }
      return false;
    }
    if (this.state === 2) {
      if (ctl.autoTime) env.setHours(NIGHT);
      if (this.director.mode === 'photo') this.t = was;
      else if (t > WAIT) this.tie(false);
      return true;
    }
    if (this.state === 3) {
      // the season and the sun follow the flower
      const k = smoothstep(T.wide - 1, T.full, t);
      if (!ctl.seasonHeld || ctl.season !== 0) env.setSeasonMix([k, 0, 0, 1 - k]);
      if (ctl.autoTime) env.setHours(t < T.wide ? lerp(NIGHT, 5.5, smoothstep(T.bud, T.wide, t)) : lerp(5.5, RISEN, clamp((t - T.wide) / (T.away - T.wide), 0, 1)));
      if (ctl.autoWeather) env.setWeather('clear');
      this.knots.tied.value = smoothstep(T.knot, T.tied, t);
      const a = clamp((t - T.bud) / (T.wide - T.bud), 0, 1), b = clamp((t - T.wide) / (T.full - T.wide), 0, 1);
      this.open.w = 2.6 * a * a + 34 * b ** 1.5;
      if (at(T.knot)) this.sound.event('paper');
      if (at(T.bud)) this.sound.event('bloom');
      if (at(T.wide - 0.35)) this.ui.cut(() => this.sunrise());
      if (at(T.full + 2)) this.ui.spring(this.byHand && this.before ? this.before + 1 : 0);
      if (at(T.sail)) { j.berth = Infinity; j.target = j.cruise = 4.6; }
      if (at(T.away)) {
        this.state = 4;
        this.ui.rite(false);
        this.open.w = 1e4;
        ctl.season = 0; ctl.seasonHeld = false;
        env.setSeason(0);
        this.s0 = j.s;
        this.afterPhoto('follow');
        if (this.director.mode === 'shot') this.ui.cut(() => { this.director.setMode('follow'); this.director.guided = 1; this.director.first = true; });
      }
      return true;
    }
    if (ctl.autoTime) env.setHours(lerp(RISEN, 8.6, clamp((j.s - this.s0) / (j.total - this.s0), 0, 1)));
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
