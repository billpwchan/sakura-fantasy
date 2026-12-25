// The gorge waterfall: down a stepped cliff on the left wall in three drops, one strong strand and a few thin ones, with
// spray off the ledges and the pool. The water is drawn with the effects, after the river.
import * as THREE from 'three';
import { U, UNIFORMS_GLSL, NOISE, ATMOS } from '../core/shared.js';
import { LAYER_FX, LAYER_FXREFL } from '../core/pipeline.js';
import { patch } from '../core/shared.js';
import { clamp, lerp, smoothstep, fbm, vnoise } from '../lib/math.js';
import { riverAt, terrainHeight, waterSd } from './layout.js';
import { SITES } from './sites.js';

const HEAD = /* glsl */ `
  ${UNIFORMS_GLSL}
  ${NOISE}
  ${ATMOS}
`;

// The cliff it comes down, in metres in from the shore and up: three drops and the ledges between them, standing out of
// the gorge wall and folding back into it at either side
const FACE = [[-0.5, -1.8], [0.1, 8.4], [2.5, 9.0], [3.1, 17.4], [5.6, 18.1], [6.4, 27.6], [9.2, 28.8], [13.4, 29.6]];
const DROPS = [[27.7, 18.2], [17.5, 9.1], [8.5, 0.0]]; // each from its lip down to its foot
const faceD = (y) => { let i = 0; while (i < FACE.length - 2 && FACE[i + 1][1] < y) i++; const [d0, y0] = FACE[i], [d1, y1] = FACE[i + 1]; return lerp(d0, d1, clamp((y - y0) / (y1 - y0), 0, 1)); };

// how far the rock stands out toward the river, about w metres along the wall and y up: beds, joints and broken blocks
function relief(w, y) {
  const n = fbm(w * 0.16 + 4.1, y * 0.13, 4), j = w * 0.42 + 0.9 * fbm(w * 0.1, y * 0.2 + 7, 2), k = y * 0.3 + 0.6 * fbm(w * 0.2 + 3, y * 0.1, 2);
  const block = vnoise(Math.floor(j) * 7.3 + 0.5, Math.floor(k + 0.37 * Math.floor(j)) * 5.1 + 0.5), crack = Math.min(1, Math.min(Math.abs(j - Math.round(j)), Math.abs(k - Math.round(k)) * 1.6) * 9);
  return 1.5 * n + 0.95 * (block - 0.5) - 0.3 * (1 - crack) + 0.3 * fbm(w * 0.8, y * 0.7, 3);
}

const shoreAt = ({ z, side }) => {
  const r = riverAt(z);
  let x = r.x + side * r.w * 0.6; // from mid-river out to where the pool's back wall rises out of the water
  while (waterSd(x, z) < 0 || terrainHeight(x, z) < 0.05) x += side * 0.25;
  return x;
};

// the foot of the cliff follows the shore: how far in from the pool's back wall it is, w metres along
let foot = null;
function lead(w) {
  if (!foot) {
    const W = SITES.waterfall, x0 = shoreAt(W), raw = [];
    for (let k = -32; k <= 32; k++) raw.push((shoreAt({ z: W.z + k, side: W.side }) - x0) * W.side);
    foot = raw.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 3); j <= Math.min(64, i + 3); j++) { s += raw[j]; n++; } return s / n; });
  }
  const f = clamp(w + 32, 0, 63.99), i = Math.floor(f);
  return lerp(foot[i], foot[i + 1], f - i) * smoothstep(2.5, 8, Math.abs(w));
}

// where ferns find a hold on it: along the ledges, clear of the water, and in cracks between
export function footholds(R) {
  const W = SITES.waterfall, x0 = shoreAt(W), out = [];
  for (const [i, n] of [[1, 34], [3, 34], [5, 30], [0, 20], [2, 20], [4, 16]]) for (let k = 0; k < n; k++) {
    const w = (3.6 + 15 * R.next() ** 1.2) * (R.next() < 0.5 ? -1 : 1), u = i % 2 ? R.range(0.1, 0.9) : R.range(0.25, 0.9);
    const y = lerp(FACE[i][1], FACE[i + 1][1], u), d = lead(w) + lerp(FACE[i][0], FACE[i + 1][0], u) - relief(w, y);
    if (y < 0.6) continue;
    out.push({ x: x0 + W.side * d, y: y - 0.05, z: W.z + w, tip: i % 2 ? 0 : 0.7, s: i % 2 ? R.range(1.3, 2.6) : R.range(0.9, 1.6) });
  }
  return out;
}

function cliff(tex, x0, z, side) {
  const NU = 150, NV = 108, W = 25, pos = [], uv = [], idx = [];
  const len = [0];
  for (let i = 1; i < FACE.length; i++) len.push(len[i - 1] + Math.hypot(FACE[i][0] - FACE[i - 1][0], FACE[i][1] - FACE[i - 1][1]));
  for (let a = 0; a <= NU; a++) {
    const w = (a / NU * 2 - 1) * W, zz = z + w;
    // the wall behind, at this place along it: how far in the slope reaches each height
    const wall = []; let hh = -9;
    for (let d = -2; d < 30; d += 0.5) { hh = Math.max(hh, terrainHeight(x0 + side * d, zz)); wall.push(hh); }
    const inAt = (y) => { let i = wall.findIndex((h) => h >= y); if (i < 0) i = wall.length - 1; return -2 + i * 0.5; };
    for (let b = 0; b <= NV; b++) {
      const s = b / NV * len[len.length - 1];
      let i = 0; while (i < len.length - 2 && len[i + 1] < s) i++;
      const u = (s - len[i]) / (len[i + 1] - len[i]), y = lerp(FACE[i][1], FACE[i + 1][1], u);
      const out = relief(w, y + b * 0.02), chute = Math.exp(-((w / 2.6) ** 2));
      let d = lead(w) + lerp(FACE[i][0], FACE[i + 1][0], u) - out * (1 - 0.75 * chute) + 0.5 * chute;
      const back = smoothstep(12, 24, Math.abs(w) + 5 * fbm(w * 0.1 + 9, y * 0.12, 3) + y * 0.12);
      d = lerp(d, inAt(y) + 1.4, back);
      if (b === NV) d += 3; // the last row runs in under the slope
      pos.push(x0 + side * d, y + 0.35 * (vnoise(w * 0.7, y * 0.9 + 5) - 0.5) * (1 - chute), zz + 0.4 * (vnoise(w * 0.6 + 8, y * 0.5) - 0.5));
      uv.push(w / 5.5, s / 5.5);
    }
  }
  for (let a = 0; a < NU; a++) for (let b = 0; b < NV; b++) {
    const p = a * (NV + 1) + b, q = p + NV + 1;
    if (side > 0) idx.push(p, q, p + 1, p + 1, q, q + 1); else idx.push(p, p + 1, q, p + 1, q + 1, q);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ map: tex.rock_face_c, normalMap: tex.rock_face_n, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.92, side: THREE.DoubleSide });
  patch(m, {
    key: 'fall-cliff', snow: 1, wet: 0.6,
    fragHead: `#define SF_FALLZ ${z.toFixed(1)}`,
    hooks: { map: /* glsl */ `
      {
        // the valley's grey andesite, dark and slick where the water keeps it wet, mossed where it is only damp
        vec3 c = diffuseColor.rgb;
        c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(0.97, 1.0, 0.98), 0.72) * 1.35;
        float n = sfNoise(vSfWP.zy * 0.35) * 0.6 + sfNoise(vSfWP.zy * vec2(1.6, 0.5)) * 0.4, off = abs(vSfWP.z - SF_FALLZ);
        c *= 0.72 + 0.5 * sfNoise(vSfWP.zy * vec2(0.9, 0.07) + 3.0); // streaks where it runs down after rain
        float wetK = smoothstep(4.6, 1.8, off + (n - 0.5) * 3.0);
        c = mix(c, vec3(0.045, 0.085, 0.025) * (0.7 + 0.8 * n), smoothstep(0.5, 0.72, n + 0.16 * smoothstep(8.0, 2.5, off)) * (1.0 - 0.5 * wetK) * 0.85 * (1.0 - uSeason.w * 0.6));
        diffuseColor.rgb = c * (1.0 - 0.5 * wetK);
      }`,
    },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function createWaterfall(tex) {
  const { z, side } = SITES.waterfall;
  const x0 = shoreAt(SITES.waterfall);
  const lipY = DROPS[0][0];

  // the water: each strand falls drop by drop, spreading and breaking as it goes; it hugs the rock at the lip, stands off
  // it on the way down, and runs over the ledge to the next
  const pos = [], uv = [], fall_ = [], idx = [];
  const strand = (at, half, from, thin) => {
    DROPS.forEach(([y1, y0], n) => {
      if (n < from) return;
      const rows = 16, cols = 8, base = pos.length / 3, wide = half * (1 + 0.28 * n), shift = at + (vnoise(n * 3.7, at) - 0.5) * 0.9;
      const ledge = n ? FACE[7 - 2 * n - 1] : FACE[7]; // where it comes from
      for (let k = -2; k <= rows; k++) for (let c = 0; c <= cols; c++) {
        const u = c / cols * 2 - 1, q = Math.max(0, k / rows), w = shift + u * wide * (0.72 + 0.4 * Math.sqrt(q)) + 0.12 * Math.sin(k * 0.9 + n);
        let y = lerp(y1, y0, q), d = faceD(y) - 0.55 - 0.6 * Math.sqrt(q) - 0.25 * (1 - u * u);
        if (k < 0) { d = lerp(faceD(y1), ledge[0], -k / 2); y = lerp(y1, ledge[1], -k / 2) + 0.12; }
        pos.push(x0 + side * d, y, z + w);
        uv.push(u, (q * (y1 - y0)) - Math.max(0, -k) * 0.8);
        fall_.push(y1 - y0, thin, at * 3.1 + n * 1.7, wide);
      }
      for (let k = 0; k < rows + 2; k++) for (let c = 0; c < cols; c++) { const a = base + k * (cols + 1) + c, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
  };
  strand(0, 1.55, 0, 0);
  strand(-3.1, 0.55, 0, 0.55);
  strand(2.7, 0.5, 1, 0.7);
  strand(4.3, 0.28, 2, 0.8);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aF', new THREE.Float32BufferAttribute(fall_, 4)); // the drop's height, how thin, a seed, half the width
  geo.setIndex(idx);

  const sheet = new THREE.ShaderMaterial({
    uniforms: { ...U },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec4 aF;
      varying vec2 vUv; varying vec3 vWP; varying vec4 vF;
      void main(){ vUv = uv; vF = aF; vec4 w = modelMatrix * vec4(position, 1.0); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec2 vUv; varying vec3 vWP; varying vec4 vF;
      void main(){
        float s = max(vUv.y, 0.0), x = vUv.x * vF.w + vF.z * 9.0, q = s / vF.x;
        // told by the time it has been falling, not by the distance: so it runs faster and draws out longer toward the foot
        float t = vUv.y < 0.0 ? vUv.y * 0.35 : sqrt((s + 0.25) / 4.9) - 0.226;
        float T = (t - uTime) * 1.0;
        x += 0.1 * sin(T * 3.0 + vF.z) * q;
        float a1 = sfNoise(vec2(x * 1.9, T * 2.6)), a2 = sfNoise(vec2(x * 5.5 + 3.0, T * 5.0)), a3 = sfNoise(vec2(x * 15.0 - 1.0, T * 9.0)), a4 = sfNoise(vec2(x * 34.0, T * 15.0));
        float body = a1 * 0.4 + a2 * 0.32 + a3 * 0.2 + a4 * 0.08;
        // a heart that keeps together, edges that fray more the further it has come
        float core = 1.0 - smoothstep(0.25, 1.0, abs(vUv.x) + (a2 - 0.5) * (0.35 + 0.6 * q));
        float need = mix(0.24, 0.5, q) + 0.2 * vF.y;
        float a = core * smoothstep(need, need + 0.26, body + 0.2 * core);
        a *= smoothstep(-1.7, -1.1, vUv.y) * smoothstep(1.0, 0.975, q);
        vec3 light = uAmbUp * 1.2 + uSunCol * (0.1 + 0.16 * max(uSunDir.y, 0.0));
        vec3 col = mix(vec3(0.46, 0.56, 0.6), vec3(0.95, 0.97, 0.98), smoothstep(0.38, 0.72, body + 0.12 * q)) * light;
        gl_FragColor = vec4(sfAtmos(col, vWP), clamp(a, 0.0, 1.0) * mix(0.94, 0.7, vF.y));
      }`,
  });
  const fall = new THREE.Mesh(geo, sheet);
  fall.layers.set(LAYER_FX);
  fall.layers.enable(LAYER_FXREFL);
  fall.renderOrder = 8;
  geo.computeBoundingSphere();

  // spray rolling off the plunge, and churned foam on the pool
  const base = new THREE.Vector3(x0 - side * 1.2, 0, z);
  const N = 13;
  const sg = new THREE.InstancedBufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  sg.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const n = i < 3 ? 0 : i < 6 ? 1 : 2, foot = DROPS[n][1]; // most of it over the pool
    a[i * 4] = x0 + side * (faceD(foot + 0.8) - 0.7 - (i % 3) * (n === 2 ? 0.6 : 0.3));
    a[i * 4 + 1] = foot + 0.6 + (i % 4) * (n === 2 ? 0.8 : 0.4);
    a[i * 4 + 2] = z + ((i * 37) % 11 - 5) * (n === 2 ? 0.8 : 0.3);
    a[i * 4 + 3] = (n === 2 ? 4 : 2.6) + (i % 3) * (n === 2 ? 1.9 : 0.8);
  }
  sg.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4));
  sg.instanceCount = N;
  const spray = new THREE.ShaderMaterial({
    uniforms: { ...U },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec4 aS; varying vec2 vUv; varying vec3 vWP; varying float vK;
      void main(){
        vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float k = float(gl_InstanceID);
        vec3 p = aS.xyz + vec3(sin(uTime * 0.4 + k) * 0.6, sin(uTime * 0.3 + k * 2.0) * 0.4, cos(uTime * 0.35 + k) * 0.6);
        vUv = position.xy + 0.5; vWP = p; vK = k;
        gl_Position = projectionMatrix * viewMatrix * vec4(p + (cr * position.x + cu * position.y) * aS.w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec2 vUv; varying vec3 vWP; varying float vK;
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        float n = sfNoise(vUv * 3.0 + vec2(vK * 3.1, -uTime * 0.25)) * 0.6 + sfNoise(vUv * 7.0 + vec2(-uTime * 0.4, vK)) * 0.4;
        float a = smoothstep(1.0, 0.1, length(q)) * smoothstep(0.35, 0.85, n) * 0.34;
        vec3 col = vec3(0.9, 0.93, 0.95) * (uAmbUp * 1.3 + uSunCol * max(uSunDir.y, 0.0) * 0.15);
        gl_FragColor = vec4(sfAtmos(col, vWP), a);
      }`,
  });
  const mist = new THREE.Mesh(sg, spray);
  mist.layers.set(LAYER_FX);
  mist.renderOrder = 9;
  mist.frustumCulled = false;

  const pg = new THREE.CircleGeometry(5.5, 32);
  pg.rotateX(-Math.PI / 2);
  pg.translate(base.x - side * 1.0, 0.04, base.z);
  const pool = new THREE.ShaderMaterial({
    uniforms: { ...U, uC: { value: new THREE.Vector2(base.x, base.z) } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      ${HEAD}
      varying vec3 vWP;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      uniform vec2 uC; varying vec3 vWP;
      void main(){
        vec2 d = vWP.xz - uC;
        float r = length(d);
        vec2 q = vec2(atan(d.y, d.x) * 3.0, r * 1.6 - uTime * 1.4);
        float n = sfNoise(q) * 0.55 + sfNoise(q * 2.7 + 1.3) * 0.3 + sfNoise(vWP.xz * 4.0 + uTime) * 0.15;
        float a = smoothstep(6.5, 1.0, r) * smoothstep(0.42, 0.75, n) * 0.8;
        vec3 col = vec3(0.92, 0.95, 0.96) * (uAmbUp * 1.1 + uSunCol * max(uSunDir.y, 0.0) * 0.12);
        gl_FragColor = vec4(sfAtmos(col, vWP), a);
      }`,
  });
  const foam = new THREE.Mesh(pg, pool);
  foam.layers.set(LAYER_FX);
  foam.renderOrder = 7;

  const group = new THREE.Group();
  group.name = 'waterfall';
  group.add(cliff(tex, x0, z, side), fall, mist, foam);
  group.userData.base = base;
  group.userData.lipY = lipY;
  return group;
}
