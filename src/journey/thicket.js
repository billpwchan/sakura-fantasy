// What stands between a camera and the river. The crowns are known by their real shape, not by a ball round them: each
// variant of each tree near the water is kept as a coarse grid of the cells its wood and its leaves go through, and a
// look from any point is a handful of rays through the grids of the trees around it.
import * as THREE from 'three';
import { waterSd } from '../world/layout.js';

const KINDS = ['sakura', 'maple', 'broad', 'pine', 'cedar', 'bamboo'], EVERGREEN = new Set(['pine', 'cedar', 'bamboo']);
const CELL = 0.6, W = 40, H = 32, REACH = 11; // a tree of scale 1 is within 12 m of its foot and under 19 m
const WOOD = 1, LEAF = 2, STRIDE = 8;
const NEAR = 9; // metres: a twig further off than this is part of the view
const COLS = 9, ROWS = 5;

function grid({ wood, leaf }) {
  const g = new Uint8Array(W * W * H);
  const mark = (x, y, z, bit) => {
    const i = Math.floor(x / CELL) + W / 2, j = Math.floor(y / CELL), k = Math.floor(z / CELL) + W / 2;
    if (i >= 0 && i < W && k >= 0 && k < W && j >= 0 && j < H) g[(j * W + k) * W + i] |= bit;
  };
  for (const [geo, bit] of [[wood, WOOD], [leaf, LEAF]]) {
    if (!geo) continue;
    const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, at = (i) => (ix ? ix.getX(i) : i);
    for (let i = 0; i + 2 < n; i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2);
      for (const [u, v, w] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
        mark(p.getX(a) * u + p.getX(b) * v + p.getX(c) * w, p.getY(a) * u + p.getY(b) * v + p.getY(c) * w, p.getZ(a) * u + p.getZ(b) * v + p.getZ(c) * w, bit);
      }
    }
  }
  return g;
}

export class Thicket {
  // species: { sakura: { variants: [{ wood, leaf }] } }; placed: { sakura: [x, y, z, turn, scale, tilt x, tilt z, variant, …] }
  constructor(species, placed) {
    const e = new THREE.Euler(), q = new THREE.Quaternion(), lean = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    this.trees = [];
    for (const k of KINDS) {
      const grids = species[k].variants.map(grid), d = placed[k];
      for (let o = 0; o < d.length; o += STRIDE) {
        if (waterSd(d[o], d[o + 2]) > 34) continue;
        q.setFromAxisAngle(up, d[o + 3]).premultiply(lean.setFromEuler(e.set(d[o + 6], 0, -d[o + 5])));
        const pos = new THREE.Vector3(d[o], d[o + 1], d[o + 2]), s = d[o + 4];
        this.trees.push({ x: pos.x, z: pos.z, r: REACH * s, g: grids[d[o + 7]], bare: !EVERGREEN.has(k), inv: new THREE.Matrix4().compose(pos, q.clone(), new THREE.Vector3(s, s, s)).invert() });
      }
    }
    this.trees.sort((a, b) => b.z - a.z);
    this.o = new THREE.Vector3(); this.d = new THREE.Vector3();
    this.f = new THREE.Vector3(); this.u = new THREE.Vector3(); this.r = new THREE.Vector3();
  }

  // the trees within `far` metres of a point
  round(x, z, far) {
    const T = this.trees, out = [];
    let a = 0, b = T.length;
    while (a < b) { const m = (a + b) >> 1; if (T[m].z > z + far + 20) a = m + 1; else b = m; }
    for (; a < T.length && T[a].z > z - far - 20; a++) if (Math.hypot(T[a].x - x, T[a].z - z) < far + T[a].r) out.push(T[a]);
    return out;
  }

  // does a ray meet wood or leaves within `far` metres
  hit(trees, eye, dir, far, winter) {
    for (const t of trees) {
      const o = this.o.copy(eye).applyMatrix4(t.inv), d = this.d.copy(dir).transformDirection(t.inv), s = t.inv.getMaxScaleOnAxis();
      const bits = winter && t.bare ? WOOD : WOOD | LEAF;
      for (let l = 0.2; l < far * s; l += CELL * 0.7) {
        const i = Math.floor((o.x + d.x * l) / CELL) + W / 2, j = Math.floor((o.y + d.y * l) / CELL), k = Math.floor((o.z + d.z * l) / CELL) + W / 2;
        if (i >= 0 && i < W && k >= 0 && k < W && j >= 0 && j < H && t.g[(j * W + k) * W + i] & bits) return true;
      }
    }
    return false;
  }

  // how much of the picture is lost to branches close to the lens: 0 none, 1 all of it; and one more if they hide `it`
  lost(eye, look, it, { fov = 50, aspect = 16 / 9, winter = false } = {}) {
    const { f, u, r } = this, dir = new THREE.Vector3(), th = Math.tan((fov * Math.PI) / 360);
    f.subVectors(look, eye).normalize(); r.set(-f.z, 0, f.x).normalize(); u.crossVectors(r, f);
    const near = this.round(eye.x, eye.z, NEAR);
    let n = 0;
    if (near.length) for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) {
      const x = ((i + 0.5) / COLS) * 2 - 1, y = ((j + 0.5) / ROWS) * 2 - 1;
      dir.copy(f).addScaledVector(r, x * th * aspect).addScaledVector(u, y * th).normalize();
      if (this.hit(near, eye, dir, NEAR, winter)) n++;
    }
    const far = dir.subVectors(it, eye).length() - 3;
    return n / (COLS * ROWS) + (this.hit(this.round(eye.x, eye.z, far), eye, dir.normalize(), far, winter) ? 1 : 0);
  }
}
