// Toro: paper lanterns set on the water. In summer after dark they drift down the river past the village, sent off at
// the end of Bon; on the lake the single-season voyages find them circling the island. Built things, not sprites: a
// washi box in a thin frame on a wooden float, carried by the current and nudged aside by the boat.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { rng, smoothstep, clamp } from '../lib/math.js';
import { riverAt, ISLAND } from './layout.js';

const RIVER = 120, LAKE_N = 130, Z0 = -795, Z1 = -1125, DRIFT = 0.55;

// k: 0 wood, 1 paper
function lanternGeo() {
  const pos = [], nrm = [], kind = [], idx = [];
  const box = (cx, cy, cz, sx, sy, sz, k) => {
    const g = new THREE.BoxGeometry(sx, sy, sz).translate(cx, cy, cz), base = pos.length / 3;
    pos.push(...g.attributes.position.array);
    nrm.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) kind.push(k);
    for (const i of g.index.array) idx.push(base + i);
  };
  const h = 0.3, w = 0.11;
  box(0, 0.015, 0, 0.36, 0.05, 0.36, 0);
  box(0, 0.05 + h / 2, 0, w * 2 - 0.012, h - 0.02, w * 2 - 0.012, 1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(sx * w, 0.04 + h / 2, sz * w, 0.013, h + 0.02, 0.013, 0);
  for (const y of [0.05, 0.05 + h]) for (const s of [-1, 1]) {
    box(0, y, s * w, w * 2, 0.013, 0.013, 0);
    box(s * w, y, 0, 0.013, 0.013, w * 2, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aK', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(idx);
  return g;
}

export function createToro(lamps) {
  const N = RIVER + LAKE_N, R = rng(715);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const lit = { value: 0 };
  patch(m, {
    key: 'toro', snow: 0.4, wet: 0.4, uniforms: { uToro: lit },
    vertexHead: 'attribute float aK; varying float vK, vY, vF;',
    fragHead: 'varying float vK, vY, vF; uniform float uToro;',
    hooks: {
      vertex: 'vK = aK; vY = position.y; vF = float(gl_InstanceID);',
      map: 'diffuseColor.rgb = mix(vec3(0.13, 0.085, 0.05), vec3(0.8, 0.74, 0.62), vK);',
      preLight: /* glsl */ `
        {
          // the candle stands low in the box: the paper is brightest there, and each flame has its own flicker
          float f = 0.9 + 0.07 * sin(uTime * 8.3 + vF * 2.1) + 0.05 * sin(uTime * 13.7 + vF * 5.3);
          float g = exp(-pow((vY - 0.13) / 0.15, 2.0));
          totalEmissiveRadiance += vK * uToro * f * (vec3(1.0, 0.42, 0.12) * 0.42 + vec3(1.0, 0.62, 0.27) * g * 1.25);
          diffuseColor.rgb *= 1.0 - 0.6 * uToro * vK;
        }`,
    },
  });
  const mesh = new THREE.InstancedMesh(lanternGeo(), m, N);
  mesh.name = 'toro';
  mesh.frustumCulled = false;
  mesh.count = 0;
  const seeds = Array.from({ length: N }, (_, i) => ({ u: R.next(), across: (R.next() + R.next()) - 1, sp: R.range(0.8, 1.2), yaw: R.range(0, 6.28), spin: R.range(-0.05, 0.05), ph: R.range(0, 6.28), r: R.range(48, 150), a: R.range(0, 6.28), push: 0, i }));
  // the few nearest light the water around them
  const near = Array.from({ length: 5 }, () => ({ x: 0, y: -999, z: 0, r: 1.7, c: [0, 0, 0] }));
  lamps.push(...near);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const at = new Float32Array(N * 2), order = [];
  const LEN = Z0 - Z1;
  let grow = [0, 0];

  // river, lake: how far each flotilla is out (0..1); lampOn lights them
  function update(dt, t, camera, boat, river, lake, lampOn) {
    grow = [grow[0] + (river - grow[0]) * Math.min(1, dt * 1.2), grow[1] + (lake - grow[1]) * Math.min(1, dt * 1.2)];
    lit.value = lampOn;
    let n = 0;
    order.length = 0;
    for (const k of seeds) {
      const onLake = k.i >= RIVER, g = grow[onLake ? 1 : 0];
      if (g < 0.02) continue;
      let x, z;
      if (onLake) {
        const a = k.a + (t * 0.9 * k.sp) / k.r;
        x = ISLAND.x + Math.cos(a) * k.r;
        z = ISLAND.z + Math.sin(a) * k.r;
      } else {
        z = Z0 - ((k.u * LEN + t * DRIFT * k.sp) % LEN);
        const r = riverAt(z);
        x = r.x + (k.across * 0.78 + Math.sin(t * 0.05 + k.ph) * 0.05) * r.w;
      }
      const dx = x - camera.position.x, dz = z - camera.position.z, d2 = dx * dx + dz * dz;
      if (d2 > 240 * 240) continue;
      // the hull shoulders them aside, and they come back behind it
      const bx = x - boat.x, bz = z - boat.z, fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
      const ahead = bx * fx + bz * fz, side = bx * fz - bz * fx;
      const need = 1.75 * smoothstep(9, 4.2, Math.abs(ahead));
      const want = Math.abs(side) < need ? Math.sign(side || 1) * (need - Math.abs(side)) : 0;
      k.push += (want - k.push) * Math.min(1, dt * (Math.abs(want) > Math.abs(k.push) ? 3 : 0.5));
      x += fz * k.push; z -= fx * k.push;
      p.set(x, 0.0 + Math.sin(t * 1.2 + k.ph) * 0.012, z);
      q.setFromAxisAngle(UP, k.yaw + t * k.spin).multiply(_tilt.setFromAxisAngle(_ax.set(Math.cos(k.ph), 0, Math.sin(k.ph)), Math.sin(t * 1.5 + k.ph) * 0.035));
      const out = clamp(g * 1.4 - k.u * 0.4, 0, 1);
      if (out < 0.02) continue;
      mesh.setMatrixAt(n, M.compose(p, q, s.setScalar(1.15 * out)));
      at[n * 2] = x; at[n * 2 + 1] = z;
      if (d2 < 45 * 45) order.push([d2, n]);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    order.sort((a, b) => a[0] - b[0]);
    near.forEach((l, i) => {
      const o = order[i];
      l.y = o ? 0.28 : -999;
      if (!o) return;
      l.x = at[o[1] * 2]; l.z = at[o[1] * 2 + 1];
      l.c[0] = 0.75; l.c[1] = 0.34; l.c[2] = 0.11;
    });
  }
  return { mesh, update };
}
const _tilt = new THREE.Quaternion(), _ax = new THREE.Vector3();
