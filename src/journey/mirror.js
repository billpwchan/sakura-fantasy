// 花の鏡. The river can mirror another season than the one on its banks: the one that is on its way. It is the same
// valley, drawn into the mirror with a second set of the world's uniforms (its own season, hour and weather). The other
// season opens as a ring, from a touch or from the oar; it closes again, or runs on until the whole river has turned.
import * as THREE from 'three';
import { U } from '../core/shared.js';
import { Environment } from '../env/environment.js';
import { smoothstep } from '../lib/math.js';

// everything a season, an hour and a weather decide
const OWN = ['uSunDir', 'uTrueSun', 'uMoonDir', 'uSunCol', 'uFogSun', 'uFogAway', 'uFogParams', 'uMist', 'uWind', 'uSeason', 'uSeasonB', 'uSnow', 'uSnowB', 'uRise',
  'uWet', 'uRain', 'uNight', 'uFlash', 'uSkyZen', 'uSkyHor', 'uAmbUp', 'uAmbDown', 'uLampOn', 'uLampCol', 'uSpirit'];
const copy = (v) => (Array.isArray(v) ? v.map(copy) : v?.clone ? v.clone() : v);
const ALL = 1e5; // a ring as wide as this is the whole river
export const SPREAD = 8.5; // seconds until the river has turned
const LOOK = 5.2; // seconds a touched ring stays

export class Mirror {
  // sky, sun, hemi: what the main program sets from the environment every frame, set here for the other season's pass
  constructor({ env, sky, sun, hemi, water, open }) {
    Object.assign(this, { land: env, sky, sun, hemi, water, open });
    this.u = Object.fromEntries(OWN.map((k) => [k, { value: copy(U[k].value) }]));
    this.env = new Environment(this.u);
    this.turned = false; // the whole river shows the other season
    this.ring = null;
    this.hour = null; // the other season's own hour; null keeps the land's
    this.lag = 0; // or so many hours from it
    this.calm = 0; // the whole river lies as still as the other season's water does
    this._p = new THREE.Vector3();
    this.season(env.season);
  }

  ms = 16; // the frame's length of late
  byTurns = 0;
  glow = 0; // light of its own that the sacred tree's blossom gives in there, whatever the hour
  spare = true; // may leave one of two mirrors for the next frame

  // which season it would show
  season(i, { hour = null, lag = 0, weather = null } = {}) {
    this.env.setSeason(i);
    this.hour = hour; this.lag = lag; this.weather = weather;
    this.sync(true).update(0, true); // at once: nobody is looking at it, or the picture has cut
  }

  sync(snap = false) {
    const { env: e, land } = this;
    e.setWeather(this.weather || (land.weather === 'snow' || land.weather === 'storm' ? 'clear' : land.weather));
    e.setHours(this.hour ?? land.hours + this.lag, snap || this.hour === null);
    return e;
  }

  // the river turns: the ring runs out from x, z
  turn(x, z) { this.ring = { x, z, t: 0, turn: true, r: 0 }; }
  // a look at it, where the water was touched
  look(x, z) { if (!this.turned && !this.ring?.turn) this.ring = { x, z, t: 0, turn: false, r: 0 }; }
  all(on = true) { this.turned = on; this.ring = null; }

  get open_() { return this.turned || !!this.ring; }

  update(dt, updateLamps) {
    this.ms += (Math.min(60, dt * 1000) - this.ms) * 0.12;
    const e = this.sync(), snap = !this.open_;
    e.update(dt, snap);
    this.u.uLampOn.value = e.lampOn;
    this.u.uSpirit.value = U.uNight.value > 0.01 ? (U.uSpirit.value / U.uNight.value) * e.night : e.night * 0.35;
    this.u.uSpirit.value = Math.max(this.u.uSpirit.value, this.glow);
    if (this.open_) updateLamps(e.lampOn, this.u.uLampCol.value);
    const g = this.ring, W = this.water.uRing.value;
    if (g) {
      g.t += dt;
      if (g.turn) {
        g.r = 0.9 * g.t + 0.95 * Math.max(0, g.t - 0.6) ** 2.55;
        if (g.t > SPREAD) this.all();
      } else {
        g.r = 5.2 * smoothstep(0, 1.7, g.t) * (1 - smoothstep(LOOK - 1.8, LOOK, g.t));
        if (g.t > LOOK) this.ring = null;
      }
    }
    if (this.turned) W.set(0, 0, ALL, 1); else if (this.ring) W.set(g.x, g.z, g.r, 1); else W.z = 0;
    // each season is seen in its own light: a day in the water under a night is as bright as a day
    W.w = Math.min(6, Math.max(0.3, (e.exposure / this.land.exposure) ** 0.8));
    this.water.uClear.value.set(0.45, 1.5, 0.12, this.calm);
  }

  swap() { for (const k of OWN) { const a = U[k].value; U[k].value = this.u[k].value; this.u[k].value = a; } }

  light(env, eye) {
    const { sky, sun, hemi } = this, c = U.uSunCol.value, m = Math.max(c.x, c.y, c.z);
    sky.uCloud.value = env.cloud; sky.uCloudDark.value = env.dark; sky.uSunVis.value = env.sunVis;
    sun.position.copy(eye).addScaledVector(U.uSunDir.value, 300);
    sun.intensity = m;
    if (m > 0) sun.color.setRGB(c.x / m, c.y / m, c.z / m);
    hemi.color.setRGB(U.uAmbUp.value.x, U.uAmbUp.value.y, U.uAmbUp.value.z);
    hemi.groundColor.setRGB(U.uAmbDown.value.x, U.uAmbDown.value.y, U.uAmbDown.value.z);
  }

  // one mirror while the whole river shows one season, two while a ring is open; a machine that has no time for both
  // draws them turn about
  render(reflection, renderer, scene, camera, layers) {
    const both = this.ring && !this.turned;
    if (!both) this.byTurns = 0; else if (this.byTurns || (this.spare && this.ms > 18)) this.byTurns = this.byTurns === 1 ? 2 : 1;
    if (!this.turned && this.byTurns !== 1) reflection.render(renderer, scene, camera, layers);
    if (!this.open_ || this.byTurns === 2) return;
    const eye = this._p.setFromMatrixPosition(camera.matrixWorld), bloom = this.open.w;
    this.swap();
    this.light(this.env, eye);
    this.open.w = 1e4; // the island's tree is in flower there, whatever it is here
    reflection.render(renderer, scene, camera, layers, reflection.other);
    this.open.w = bloom;
    this.swap();
    this.light(this.land, eye);
  }
}
