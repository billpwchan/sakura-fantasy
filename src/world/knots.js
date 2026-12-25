// The musubi-dokoro under the sacred tree: cords strung between posts, where poem slips are tied. (Shrines ask for the
// cords, since slips tied to the branches harm the tree.) Each slip is one ribbon folded lengthwise, run round its cord
// and turned down over itself, its two ends hanging free.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { rng } from '../lib/math.js';
import { terrainHeight, LANDING } from './layout.js';
import { merged } from '../lib/merge.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const CORD = 0.0055, WIDTH = 3.4, ROWS = [1.62, 1.3, 0.98], GAP = 0.046; // m
const PER_RACK = ROWS.length * Math.floor((WIDTH - 0.3) / GAP);
const W = 0.0165, L = 0.088; // a folded slip's width and the length of a free end

// one slip about p on a cord along a; f is the way its knot faces. Up in front of the cord, over it, down behind, once
// round itself as a band, and out: the keys are places (forward, along, up, in widths) and the way the paper's width lies
function ribbon(out, R, { p, a, f, w, len, steps }) {
  const pts = [], sides = [], c = CORD / w + 0.1, k = -(c + 1.0); // k: the height of the band
  const put = (kf, ka, ku, sf, sa, su) => {
    pts.push(p.clone().addScaledVector(f, kf * w).addScaledVector(a, ka * w).addScaledVector(UP, ku * w));
    sides.push(V().addScaledVector(f, sf).addScaledVector(a, sa).addScaledVector(UP, su).normalize());
  };
  const tail = (dir) => {
    const n = len / w * R.range(0.86, 1.1), sp = R.range(0.22, 0.5), curl = R.range(-0.5, 0.9), tw = R.range(-0.45, 0.45);
    return [0.3, 0.62, 1].map((u) => [0.34 + 0.5 * u + curl * u * u, dir * (0.25 + sp * n * u * (1 - 0.18 * u)), k - 0.35 - n * u * (0.8 + 0.12 * u), tw * u * dir, 1, dir * sp * (0.9 - 0.3 * u)]);
  };
  const A = tail(-1), B = tail(1);
  for (const q of A.reverse()) put(...q);
  put(0.3, -0.12, k, 0, 1, -0.2);
  put(c + 0.12, -0.04, k * 0.42, 0, 1, 0);
  put(c * 0.86, 0, c * 0.6, 0, 1, 0);
  put(0, 0.02, c + 0.05, 0, 1, 0);
  put(-c * 0.9, 0.04, c * 0.4, 0, 1, 0);
  put(-c * 0.8, 0.06, k * 0.5, 0, 1, 0);
  put(-0.12, 0.2, k * 0.98, 0, 0.75, 0.65);
  put(0.2, 0.72, k + 0.04, 0.1, 0.1, 1);
  put(0.66, 0.1, k + 0.02, 0, 0.12, 1);
  put(0.62, -0.32, k - 0.02, 0, 0.12, 1);
  put(0.14, -0.7, k - 0.05, -0.1, 0.1, 1);
  put(0.02, -0.1, k - 0.12, 0, 0.6, 0.8);
  for (const q of B) put(...q);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const t = V(), q = V(), n = V(), side = V(), base = out.pos.length / 3;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, g = u * (sides.length - 1), j = Math.min(sides.length - 2, Math.floor(g)), e = g - j;
    curve.getPoint(u, q); curve.getTangent(u, t);
    side.copy(sides[j]).lerp(sides[j + 1], e * e * (3 - 2 * e));
    side.addScaledVector(t, -side.dot(t)).normalize();
    n.crossVectors(side, t).normalize();
    // several layers of a folded sheet: flat, its edges a little rounded
    for (let s = -1; s <= 1; s++) {
      const v = q.clone().addScaledVector(side, s * w * 0.5).addScaledVector(n, s === 0 ? w * 0.035 : 0);
      out.pos.push(v.x, v.y, v.z);
      const m = n.clone().addScaledVector(side, s * 0.16).normalize();
      out.nrm.push(m.x, m.y, m.z);
      out.t.push(u, s);
    }
    if (i) for (let s = 0; s < 2; s++) {
      const x = base + (i - 1) * 3 + s;
      out.idx.push(x, x + 1, x + 3, x + 1, x + 4, x + 3);
    }
  }
}

export function slips(list) {
  const g = new THREE.BufferGeometry(), o = { pos: [], nrm: [], t: [], idx: [] };
  for (const [R, k] of list) ribbon(o, R, k);
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nrm, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(o.t, 2));
  g.setIndex(o.idx);
  g.computeBoundingSphere();
  return g;
}

function paper() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, side: THREE.DoubleSide });
  const uniforms = { uTied: { value: 1 } };
  patch(m, {
    key: 'omikuji', snow: 0.1, wet: 0.2, uniforms,
    vertexHead: 'attribute vec2 aT; varying vec2 vT;',
    fragHead: 'varying vec2 vT; uniform float uTied;',
    hooks: {
      vertex: /* glsl */ `
        vT = aT;
        {
          // the free ends stir
          float tail = max(0.0, abs(aT.x - 0.5) * 2.0 - 0.45) / 0.55;
          float ph = dot(position.xz, vec2(31.0, 17.0));
          transformed += vec3(sin(uTime * 2.1 + ph), 0.0, cos(uTime * 1.6 + ph * 1.3)) * 0.007 * tail * tail * (0.35 + uWind.z);
        }`,
      map: /* glsl */ `
        if (vT.x > uTied) discard;
        {
          // washi: warm white with long fibres; the folded layers show as lines along one edge, the poem's ink through
          // the outer one
          float fib = sfNoise(vec2(vT.x * 90.0, vT.y * 3.0)) * 0.5 + sfNoise(vec2(vT.x * 22.0, vT.y * 7.0 + 3.0)) * 0.5;
          vec3 c = vec3(0.86, 0.835, 0.78) * (0.94 + 0.09 * fib);
          float px = fwidth(vT.y) + 0.02;
          c *= 1.0 - 0.3 * smoothstep(px, 0.0, abs(vT.y - 0.72)) - 0.18 * smoothstep(px, 0.0, abs(vT.y - 0.86));
          float line = abs(vT.y + 0.12);
          float ink = smoothstep(0.26, 0.14, line + 0.16 * sfNoise(vec2(vT.x * 420.0, 3.0))) * smoothstep(0.34, 0.5, sfNoise(vec2(vT.x * 210.0, 7.0))) * smoothstep(0.02, 0.06, vT.x) * smoothstep(0.98, 0.94, vT.x);
          c *= 1.0 - 0.42 * ink;
          c *= 1.0 - 0.12 * smoothstep(0.9, 1.0, abs(vT.y));
          diffuseColor.rgb = c;
        }`,
      light: 'reflectedLight.indirectDiffuse += diffuseColor.rgb * uAmbUp * 0.3;',
    },
  });
  return { m, uniforms };
}

const sag = (x) => 0.035 * (1 - (x / (WIDTH / 2)) ** 2);

// posts, a beam and three straw cords; x runs along the rack
function rack(wood, straw) {
  const g = new THREE.Group();
  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); };
  const H = WIDTH / 2 + 0.08;
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.045, 0.052, 2.5, 14).translate(s * H, 0.65, 0), wood);
    add(new THREE.CylinderGeometry(0.056, 0.05, 0.03, 14).translate(s * H, 1.915, 0), wood);
  }
  for (const y of ROWS) {
    const pts = Array.from({ length: 25 }, (_, i) => { const x = (i / 24 - 0.5) * H * 2; return V(x, y - sag(x), 0); });
    const c = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, CORD, 8);
    const uv = c.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * 110);
    add(c, straw);
    for (const s of [-1, 1]) for (let k = -1; k <= 1; k++) add(new THREE.TorusGeometry(0.054, CORD, 7, 20).rotateX(Math.PI / 2).translate(s * H, y + k * 0.014, 0), straw);
  }
  return merged(g);
}

// a paper floor lantern in a square wooden frame, 0.67 m tall
export function andon(wood) {
  const glow = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.8, 0.72, 0.58), roughness: 0.9 });
  patch(glow, { key: 'andon', snow: 0.1, wet: 0.2, vertexHead: 'varying float vAy;', fragHead: 'varying float vAy;', hooks: {
    vertex: 'vAy = position.y;',
    preLight: 'totalEmissiveRadiance += uLampOn * (0.92 + 0.08 * sin(uTime * 9.1) * sin(uTime * 5.7)) * (vec3(1.0, 0.45, 0.14) * 0.3 + vec3(1.0, 0.62, 0.27) * exp(-pow((vAy - 0.36) / 0.13, 2.0)) * 0.9);',
  } });
  const g = new THREE.Group();
  const put = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = mat === wood; m.receiveShadow = true; g.add(m); };
  put(new THREE.BoxGeometry(0.24, 0.4, 0.24).translate(0, 0.4, 0), glow);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(new THREE.BoxGeometry(0.022, 0.66, 0.022).translate(sx * 0.128, 0.31, sz * 0.128), wood);
  for (const h of [0.19, 0.61]) for (const s of [-1, 1]) {
    put(new THREE.BoxGeometry(0.27, 0.022, 0.022).translate(0, h, s * 0.128), wood);
    put(new THREE.BoxGeometry(0.022, 0.022, 0.27).translate(s * 0.128, h, 0), wood);
  }
  put(new THREE.BoxGeometry(0.34, 0.03, 0.34).translate(0, 0.66, 0), wood);
  return merged(g);
}

// Where the rack stands: under the boughs, to the right of the island's shrine as one comes ashore, its knots toward the
// lake. Whoever comes up from the water walks in under the curtains to it, and tying a slip has the tree before them; so
// the tree is grown round this place: it hangs a few twigs beyond the cord, and leaves a way in to it from the shore
export const WAY = { x: 13.6, z: 69 }; // from the tree to where it is seen from on the water, along that way in
export function rackPlace(x, z) {
  const mid = V(x + 7.6, 0, z + 8.4), a = Math.atan2(WAY.x - 7.6, WAY.z - 8.4);
  const face = V(Math.sin(a), 0, Math.cos(a)), along = V(-face.z, 0, face.x);
  mid.y = terrainHeight(mid.x, mid.z);
  const knot = mid.clone().add(V(0, ROWS[0], 0));
  // twig ends, in metres: beyond the cord, along it, above it
  const twigs = [[0.34, -0.3, 0.1], [0.6, 0.42, 0.02], [0.8, -0.66, 0.16], [1.05, 0.12, 0.3], [1.3, 0.86, 0.1], [1.7, -0.3, 0.42], [2.1, -1.15, 0.12], [2.5, 0.55, 0.5]]
    .map(([d, u, h]) => knot.clone().addScaledVector(face, -d).addScaledVector(along, u).add(V(0, h, 0)));
  // whether a point is where the rest of the tree's twigs would hang in the way
  const clear = (q) => {
    const dx = q.x - knot.x, dz = q.z - knot.z, d = -(dx * face.x + dz * face.z), u = Math.abs(dx * along.x + dz * along.z);
    if (d < -2.2) return u > 2.1 || q.y > knot.y + 1.5; // the way in
    return d > 2.8 || u > 2.4 || q.y > knot.y + 0.75 + Math.max(0, d) * 0.3;
  };
  return { mid, along, face, twigs, clear };
}

export function createKnots(tex, place) {
  const group = new THREE.Group();
  group.name = 'omikuji';
  const R = rng(1088);
  const wood = new THREE.MeshStandardMaterial({ map: tex.weathered_planks_c, normalMap: tex.weathered_planks_n, roughness: 0.85, color: new THREE.Color(0.62, 0.52, 0.43) });
  patch(wood, { key: 'rack-wood', snow: 1, wet: 0.8 });
  // laid in three strands
  const straw = new THREE.MeshStandardMaterial({ map: tex.weathered_planks_c, color: new THREE.Color(0.62, 0.5, 0.3), roughness: 0.95 });
  patch(straw, { key: 'rack-cord', snow: 0.5, wet: 0.5, hooks: { map: 'diffuseColor.rgb *= 0.5 + 0.7 * smoothstep(0.0, 0.55, abs(fract(vMapUv.x * 3.0 + vMapUv.y) - 0.5) * 2.0);' } });

  const { mid, along, face } = place;
  const yaw = Math.atan2(-along.z, along.x);
  const racks = [0, 1, -1].map((k) => {
    const g = rack(wood, straw), c = mid.clone().addScaledVector(along, k * (WIDTH + 0.75));
    c.y = terrainHeight(c.x, c.z);
    g.position.copy(c);
    g.rotation.y = yaw;
    group.add(g);
    return { g, c };
  });
  const spot = (r, row, u) => racks[r].c.clone().addScaledVector(along, u).add(V(0, ROWS[row] - sag(u), 0));

  const mine = paper();
  mine.uniforms.uTied.value = 0;
  const HERO = 0.02, at = spot(0, 0, HERO);
  const hero = new THREE.Mesh(slips([[rng(12), { p: at, a: along, f: face, w: W, len: L * 1.05, steps: 220 }]]), mine.m);
  hero.castShadow = hero.receiveShadow = true;
  group.add(hero);

  // the places on the cords in the order they fill, from the middle of the first rack outward: a slip keeps its place
  const spots = [];
  for (let r = 0; r < racks.length; r++) {
    const own = [];
    for (let row = 0; row < ROWS.length; row++) {
      for (let u = -WIDTH / 2 + 0.17; u < WIDTH / 2 - 0.15; u += GAP) {
        const v = u + R.range(-0.012, 0.012);
        if (r === 0 && row === 0 && Math.abs(v - HERO) < 0.04) continue;
        own.push({ p: spot(r, row, v), k: Math.abs(v) + row * 0.35 + R.range(0, 0.7) });
      }
    }
    own.sort((a, b) => a.k - b.k);
    spots.push(...own);
  }
  const STEPS = 40;
  const others = new THREE.Mesh(slips(spots.map(({ p }) => [R, { p, a: along, f: R.next() < 0.8 ? face : face.clone().negate(), w: W * R.range(0.92, 1.08), len: L * R.range(0.85, 1.15), steps: STEPS }])), paper().m);
  others.receiveShadow = true;
  group.add(others);
  // n slips are hanging; the second and third racks go up when the one before is full
  const show = (n) => {
    others.geometry.setDrawRange(0, Math.min(n, spots.length) * STEPS * 12);
    others.visible = n > 0;
    racks.forEach(({ g }, i) => { g.visible = i === 0 || n > PER_RACK * i; });
  };
  show(0);
  // a paper andon behind whoever is tying lights the slips
  const ap = racks[0].c.clone().addScaledVector(along, -1.05).addScaledVector(face, 1.5);
  ap.y = terrainHeight(ap.x, ap.z);
  const light = andon(wood);
  light.position.copy(ap);
  light.rotation.y = yaw + 0.3;
  group.add(light);
  const lamp = { x: ap.x, y: ap.y + 0.75, z: ap.z, r: 6, k: 1, c: [1.9, 0.98, 0.4] };
  return { group, lamp, show, most: spots.length, tied: mine.uniforms.uTied, at, face, along, hero };
}
