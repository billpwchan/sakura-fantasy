// Camera director: a follow camera you can orbit and zoom, a passenger's seat, a cinematic mode that cuts
// between composed shots, and a photo mode that orbits like the follow camera. Always kept above the ground and the water.
import * as THREE from 'three';
import { terrainHeight } from '../world/layout.js';
import { clamp } from '../lib/math.js';

const V = () => new THREE.Vector3();

export const HELD = ['bell', 'dawn']; // the two still shots of New Year's Eve

export class Director {
  constructor(camera, dom) {
    this.camera = camera;
    this.mode = 'follow';
    this.yaw = 0.35; // around the boat, relative to its heading
    this.pitch = 0.2;
    this.dist = 13;
    this.wantYaw = this.yaw; this.wantPitch = this.pitch; this.wantDist = this.dist;
    this.pos = V(); this.look = V();
    this.tPos = V(); this.tLook = V();
    this.shot = null;
    this.shotT = 0;
    this.shotIdx = 0;
    this.idle = 0;
    this.fov = 50;
    this.lookYaw = 0; this.lookPitch = 0;
    this.first = true;
    this.aside = 0; // how far across the river, in metres of x, the guide has it look past the boat
    this.guide = null; // where the voyage would have the follow camera, until a hand takes it
    this.guided = 1;
    this.lookY = null;
    this._fw = V(); this._rt = V(); this._v = V();
    this.bind(dom);
  }

  bind(dom) {
    let drag = null;
    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, id: e.pointerId };
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      this.idle = 0;
      if (this.mode === 'seat') {
        this.lookYaw = clamp(this.lookYaw - dx * 0.004, -2.4, 2.4);
        this.lookPitch = clamp(this.lookPitch - dy * 0.003, -0.5, 0.7);
      } else {
        if (this.mode === 'shot') {
          // a finger that only touches the water may slip a little: that is not a hand on the camera (as in touch.js)
          if (!this.scripted?.reel || Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 9) return;
          this.release();
        }
        if (this.mode === 'cinema' || HELD.includes(this.mode)) this.setMode('follow');
        this.turn();
        this.wantYaw -= dx * 0.005;
        this.wantPitch = clamp(this.wantPitch + dy * 0.003, this.centre ? this.centre.low : -0.05, 1.25);
        this.guided = 0;
      }
    });
    const up = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
    dom.addEventListener('pointerup', up);
    dom.addEventListener('pointercancel', up);
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.idle = 0;
      if (this.mode === 'seat') { this.fov = clamp(this.fov + e.deltaY * 0.02, 22, 70); return; }
      if (this.mode === 'shot') { if (!this.scripted?.reel) return; this.release(); }
      if (this.mode === 'cinema' || HELD.includes(this.mode)) this.setMode('follow');
      this.turn();
      this.wantDist = clamp(this.wantDist * Math.exp(e.deltaY * 0.0012), 4.5, 90);
      this.guided = 0;
    }, { passive: false });
    // pinch zoom on touch
    const touches = new Map();
    let pinch0 = 0;
    dom.addEventListener('touchstart', (e) => { for (const t of e.changedTouches) touches.set(t.identifier, t); if (e.touches.length === 2) pinch0 = this.pinchD(e.touches); }, { passive: true });
    dom.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && pinch0) {
        const d = this.pinchD(e.touches);
        if (this.mode === 'shot') { if (!this.scripted?.reel) return; this.release(); }
        this.turn();
        this.wantDist = clamp(this.wantDist * (pinch0 / d), 4.5, 90);
        this.guided = 0;
        this.idle = 0;
        pinch0 = d;
      }
    }, { passive: true });
    dom.addEventListener('touchend', () => { pinch0 = 0; }, { passive: true });
  }

  pinchD(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1; }

  setMode(m) {
    if (this.mode === m) return;
    const here = m === 'follow' && ((this.mode === 'shot' && this.scripted?.reel) || (this.mode === 'photo' && (this.held || this.centre)));
    this.held = this.mode === 'shot' && m === 'photo'; // a photograph of a shot keeps its framing
    this.centre = null;
    this.mode = m;
    this.shot = null;
    this.shotT = 0;
    this.idle = 0;
    if (m === 'seat') { this.lookYaw = 0; this.lookPitch = 0.02; this.fov = 50; }
    if (m === 'follow' || m === 'photo') this.fov = 50;
    if (here) this.takeOver();
    this.onMode && this.onMode(m);
  }

  // frame(shot, pos, look) sets the camera each frame; ease: seconds to get there from here, 0 cuts
  play({ frame, tall, fov = 45, fovTall = fov, ease = 0, reel = false, rides = false }) {
    this.turn(); // (the voyage goes on under a photograph)
    this.scripted = { reel, rides, frame, tall, fov: this.camera.aspect < 1 ? fovTall : fov, ease, t: 0, pos0: this.pos.clone(), look0: this.look.clone(), fov0: this.camera.fov };
    if (this.mode !== 'shot' && this.mode !== 'photo') this.setMode('shot');
  }

  // out of a composed shot into the hand's own camera, from exactly where it stands
  release() { this.setMode('follow'); }

  // in a photograph of a shot: from now on the hand turns the camera, round whatever the shot was looking at
  turn() {
    if (this.mode !== 'photo' || !this.held) return;
    const p = this.pos, l = this.look, b = this.boat, rides = this.scripted.rides, h = rides ? b.heading : 0;
    const dx = p.x - l.x, dy = p.y - l.y, dz = p.z - l.z, d = clamp(Math.hypot(dx, dy, dz), 4.5, 90);
    this.held = false;
    this.centre = { x: l.x, y: l.y, z: l.z, rides, bx: b.x, bz: b.z, low: Math.min(-0.05, Math.asin(clamp(dy / d, -1, 1))) };
    this.yaw = this.wantYaw = Math.atan2(dx, dz) - h - Math.PI;
    this.pitch = this.wantPitch = Math.min(1.25, Math.asin(clamp(dy / d, -1, 1)));
    this.dist = this.wantDist = d;
    this.fov = this.camera.fov;
  }

  takeOver() {
    const b = this.boat, p = this.pos;
    if (!b) return;
    const dx = p.x - b.x, dy = p.y - 1.4, dz = p.z - b.z, far = Math.hypot(dx, dy, dz), d = clamp(far, 4.5, 90);
    if (far > 90 && this.guide) { this.guided = 1; this.first = true; return; } // the boat has long gone on: a cut to it
    this.yaw = this.wantYaw = Math.atan2(dx, dz) - b.heading - Math.PI;
    this.pitch = this.wantPitch = clamp(Math.asin(clamp(dy / d, -1, 1)), -0.05, 1.25);
    this.dist = this.wantDist = d;
    this.fov = this.camera.fov;
    this.guided = 0;
  }

  // composed shots for cinema mode, relative to the boat
  nextShot(boat) {
    const kinds = ['low', 'crane', 'bank', 'bow', 'aerial', 'beside'];
    const k = kinds[this.shotIdx++ % kinds.length];
    const side = this.shotIdx % 2 ? 1 : -1;
    this.shot = { k, side, t: 0, dur: k === 'bank' ? 11 : 9.5, anchor: null };
    if (k === 'bank') {
      // a fixed camera on the bank ahead; the boat glides past
      const ahead = 34 + boat.speed * 3;
      const a = new THREE.Vector3(boat.x + Math.sin(boat.heading) * ahead + Math.cos(boat.heading) * side * 11, 0, boat.z + Math.cos(boat.heading) * ahead - Math.sin(boat.heading) * side * 11);
      a.y = Math.max(terrainHeight(a.x, a.z), 0) + 1.6;
      this.shot.anchor = a;
    }
  }

  update(dt, boat) {
    const cam = this.camera;
    this.boat = boat;
    const h = boat.heading;
    const fx = Math.sin(h), fz = Math.cos(h);
    const k = 1 - Math.exp(-dt * 3.2);
    this.idle += dt;
    // left alone, the camera goes back to the voyage's own framing, slowly
    const gd = this.mode === 'follow' ? this.guide : null;
    if (gd) {
      if (this.idle > 14) this.guided = Math.min(1, this.guided + dt / 6);
      const kg = this.first && this.guided === 1 ? 1 : 1 - Math.exp(-dt * 1.4 * this.guided * this.guided);
      let dy = gd.yaw - this.wantYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.wantYaw += dy * kg;
      this.wantPitch += (gd.pitch - this.wantPitch) * kg;
      this.wantDist += (gd.dist - this.wantDist) * kg;
      this.fov += (gd.fov - this.fov) * kg;
      this.aside += ((gd.aside || 0) - this.aside) * kg;
      if (this.first && this.guided === 1) { this.yaw = this.wantYaw; this.pitch = this.wantPitch; this.dist = this.wantDist; cam.fov = this.fov; cam.updateProjectionMatrix(); }
    }
    const wantLook = gd ? gd.y : null;

    this.yaw += (this.wantYaw - this.yaw) * (1 - Math.exp(-dt * 6));
    this.pitch += (this.wantPitch - this.pitch) * (1 - Math.exp(-dt * 6));
    this.dist += (this.wantDist - this.dist) * (1 - Math.exp(-dt * 5));

    let snap = false;
    if (this.mode === 'photo' && this.centre) {
      const c = this.centre, a = (c.rides ? h : 0) + Math.PI + this.yaw, cd = this.dist * Math.cos(this.pitch);
      this.tLook.set(c.x + (c.rides ? boat.x - c.bx : 0), c.y, c.z + (c.rides ? boat.z - c.bz : 0));
      this.tPos.set(this.tLook.x + Math.sin(a) * cd, c.y + this.dist * Math.sin(this.pitch), this.tLook.z + Math.cos(a) * cd);
      snap = true;
    } else if (this.mode === 'follow' || (this.mode === 'photo' && !this.held)) {
      const a = h + Math.PI + this.yaw;
      // an upright picture is narrow: the more broadside the boat, the further off and the nearer the middle it is kept
      const up = cam.aspect < 1 ? Math.min(1, Math.abs(Math.sin(this.yaw)) * 1.6) : 0, ahead = 3.5 - 3 * up, dist = this.dist * (1 + 0.24 * up);
      const cd = dist * Math.cos(this.pitch);
      this.tPos.set(boat.x + Math.sin(a) * cd, 1.4 + dist * Math.sin(this.pitch), boat.z + Math.cos(a) * cd);
      const y0 = 1.6 + this.dist * 0.04;
      this.tLook.set(boat.x + fx * ahead + (gd ? this.aside * this.guided : 0), wantLook === null ? y0 : y0 + (wantLook - y0) * this.guided, boat.z + fz * ahead);
    } else if (this.mode === 'seat') {
      const a = h + this.lookYaw;
      this.tPos.set(boat.x + fx * 1.9, 0.86, boat.z + fz * 1.9);
      this.tLook.set(this.tPos.x + Math.sin(a) * 10, 0.86 + Math.tan(this.lookPitch) * 10, this.tPos.z + Math.cos(a) * 10);
      snap = true;
    } else if (this.mode === 'bell') {
      // the bell tower and the pagoda from across the river, the boat between: one held shot that barely drifts
      const b = this.bell, tall = cam.aspect < 1;
      this.bellT = (this.bellT || 0) + dt;
      const u = Math.sin(this.bellT * 0.035);
      this.tPos.set(b.x - 45 + u * 1.6, 3 + u * 0.25, b.z - 12 - u * 1.2);
      this.tLook.set(b.x + (tall ? 1 : 3), tall ? 7.5 : 8, b.z + (tall ? 5 : 18));
      this.fov = tall ? 58 : 45;
      snap = true;
    } else if (this.mode === 'dawn') {
      // the other way, from the bank under the bell: the sun comes up over the ridge and lays its light across the river
      const b = this.bell, tall = cam.aspect < 1;
      this.dawnT = (this.dawnT || 0) + dt;
      this.tPos.set(b.x - 19 - this.dawnT * 0.012, 3, b.z - 27 + this.dawnT * 0.02);
      this.tLook.set(b.x + (tall ? -70 : -77), tall ? 14 : 16, b.z + (tall ? 58 : 50));
      this.fov = tall ? 58 : 45;
      snap = true;
    } else if (this.mode === 'shot' || this.mode === 'photo') {
      // a shot somebody else composes: it eases in from wherever the camera was, or cuts
      const s = this.scripted;
      s.t += dt;
      s.frame(s, this.tPos, this.tLook);
      if (cam.aspect < 1 && s.tall) s.tall(s, this.tPos, this.tLook);
      if (s.ease > 0 && s.t < s.ease) {
        const u = s.t / s.ease, e = u * u * u * (u * (u * 6 - 15) + 10);
        this.tPos.lerpVectors(s.pos0, this.tPos, e);
        this.tLook.lerpVectors(s.look0, this.tLook, e);
        this.fov = s.fov0 + (s.fov - s.fov0) * e;
      } else this.fov = s.fov;
      if (Math.abs(cam.fov - this.fov) > 1e-3) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
      snap = true;
    } else if (this.mode === 'cinema') {
      if (!this.shot || this.shot.t > this.shot.dur) { this.nextShot(boat); snap = true; }
      const s = this.shot;
      s.t += dt;
      const u = s.t / s.dur;
      const sd = s.side;
      const rx = fz, rz = -fx; // boat's right
      switch (s.k) {
        case 'low':
          this.tPos.set(boat.x - fx * (9 - u * 4) + rx * sd * 3.2, 0.55, boat.z - fz * (9 - u * 4) + rz * sd * 3.2);
          this.tLook.set(boat.x + fx * 2, 1.5, boat.z + fz * 2);
          break;
        case 'crane': {
          const y = 4 + u * 16;
          this.tPos.set(boat.x - fx * (6 + u * 12) + rx * sd * 4, y, boat.z - fz * (6 + u * 12) + rz * sd * 4);
          this.tLook.set(boat.x + fx * (4 + u * 25), 1.2 + u * 3, boat.z + fz * (4 + u * 25));
          break;
        }
        case 'bank':
          this.tPos.copy(s.anchor);
          this.tLook.set(boat.x, 1.4, boat.z);
          break;
        case 'bow':
          this.tPos.set(boat.x + fx * 7.5 + rx * sd * 1.5, 1.7, boat.z + fz * 7.5 + rz * sd * 1.5);
          this.tLook.set(boat.x - fx * 1.5, 1.3, boat.z - fz * 1.5);
          break;
        case 'aerial': {
          const a = h + Math.PI + sd * (0.4 + u * 0.8);
          this.tPos.set(boat.x + Math.sin(a) * 34, 26 - u * 6, boat.z + Math.cos(a) * 34);
          this.tLook.set(boat.x + fx * 20, 0, boat.z + fz * 20);
          break;
        }
        case 'beside':
          this.tPos.set(boat.x + rx * sd * 6 + fx * (u * 6 - 3), 1.5, boat.z + rz * sd * 6 + fz * (u * 6 - 3));
          this.tLook.set(boat.x + fx * 1.5, 1.3, boat.z + fz * 1.5);
          break;
      }
      snap = s.t <= dt * 1.5;
    }

    // stay above ground and water
    const g = terrainHeight(this.tPos.x, this.tPos.z);
    this.tPos.y = Math.max(this.tPos.y, Math.max(g, 0) + (this.mode === 'seat' ? 0.6 : 0.45));

    if (this.first || snap) {
      this.pos.copy(this.tPos);
      this.look.copy(this.tLook);
      this.first = false;
    } else {
      const kp = this.mode === 'cinema' ? 1 - Math.exp(-dt * 6) : k;
      this.pos.lerp(this.tPos, this.mode === 'seat' ? 1 : kp);
      this.look.lerp(this.tLook, this.mode === 'seat' ? 1 : 1 - Math.exp(-dt * 5));
    }
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov += (this.fov - cam.fov) * (1 - Math.exp(-dt * 6));
      cam.updateProjectionMatrix();
    }
  }
}
