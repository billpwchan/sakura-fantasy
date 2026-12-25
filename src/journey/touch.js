// The river answers. A tap on the water sends a ring across it and parts the petals; a tap on a tree shakes down
// whatever the season has put there; the temple bell can be rung. Nothing is asked for and nothing is counted.
import * as THREE from 'three';
import { terrainHeight, waterSd } from '../world/layout.js';
import { SITES } from '../world/sites.js';

// crown centre height and radius for a tree of scale 1
const CROWN = { sakura: [4.6, 3.6], maple: [3.9, 2.9], broad: [5.2, 3.6], pine: [6.4, 2.8], cedar: [8, 2.6], bamboo: [6, 1.9] };
const STRIDE = 8;

export class Touch {
  constructor({ camera, canvas, trees, onWater, onTree, onBell }) {
    Object.assign(this, { camera, onWater, onTree, onBell });
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    // only crowns the boat can come near, sorted down the river
    const list = [];
    for (const [k, [h, r]] of Object.entries(CROWN)) {
      const d = trees[k];
      for (let i = 0; i < d.length; i += STRIDE) {
        if (waterSd(d[i], d[i + 2]) > 34) continue;
        const s = d[i + 4];
        list.push({ x: d[i], y: d[i + 1] + h * s, z: d[i + 2], r: r * s, k });
      }
    }
    this.trees = list.sort((a, b) => b.z - a.z);
    let down = null;
    canvas.addEventListener('pointerdown', (e) => { down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now(), far: 0 } : null; });
    canvas.addEventListener('pointermove', (e) => { if (down && e.isPrimary) down.far = Math.max(down.far, Math.hypot(e.clientX - down.x, e.clientY - down.y)); });
    canvas.addEventListener('pointerup', (e) => {
      if (down && e.isPrimary && down.far < 9 && performance.now() - down.t < 450) this.tap(e.clientX, e.clientY);
      down = null;
    });
    canvas.addEventListener('pointercancel', () => { down = null; });
  }

  tap(px, py) {
    this.ndc.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2);
    this.ray.setFromCamera(this.ndc, this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    // the ground or the water, whichever comes first
    let ground = 240, onWater = false;
    for (let t = 1; t < 240; t += t < 40 ? 0.7 : 2) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y <= 0 && waterSd(x, z) < 0) { ground = -o.y / d.y; onWater = true; break; }
      if (y < terrainHeight(x, z)) { ground = t; break; }
    }
    const near = (c, r) => {
      const ax = c.x - o.x, ay = c.y - o.y, az = c.z - o.z, b = ax * d.x + ay * d.y + az * d.z;
      const q = ax * ax + ay * ay + az * az - b * b;
      return b > 0 && q < r * r ? b - Math.sqrt(r * r - q) : Infinity;
    };
    const B = SITES.belfry;
    if (near({ x: B.x, y: B.y + 3.2, z: B.z }, 3) < ground) return this.onBell(Math.hypot(B.x - o.x, B.z - o.z));
    let best = null, at = Math.min(ground, 95);
    for (const c of this.trees) {
      if (c.z > o.z + 100) continue;
      if (c.z < o.z - 100) break;
      const t = near(c, c.r);
      if (t < at) { at = t; best = c; }
    }
    if (best) return this.onTree(best, o.clone().addScaledVector(d, at + best.r * 0.12), at);
    if (onWater) this.onWater(o.x + d.x * ground, o.z + d.z * ground, ground);
  }
}
