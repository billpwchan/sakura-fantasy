// Fishing alone in the snow: an old man in a straw cape, in a skiff on the winter river. The subject is Liu Zongyuan's
// poem (孤舟蓑笠翁　独釣寒江雪, c. 807), painted in Japan ever since Ma Yuan's scroll of it came there.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { U, patch } from '../core/shared.js';
import { createBoatman } from './figures.js';
import { mino } from './boat.js';
import { archMaterials } from './architecture.js';
import { andon } from './knots.js';
import { riverAt } from './layout.js';
import { merged } from '../lib/merge.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Z = -2094, SIDE = -9.4; // where on the river, and how far off the boat's line

// a flat-bottomed river punt, 4.4 m: planks bent up to a square stem at either end
function punt(wood) {
  const g = new THREE.Group(), N = 28, L = 2.2;
  const prof = (t) => { const k = Math.abs(t) ** 2.6; return { b: 0.38 * (1 - 0.42 * k), w: 0.55 * (1 - 0.4 * k), y0: -0.14 + 0.3 * k, y1: 0.24 + 0.17 * k, z: t * L }; };
  const strip = (at) => {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const p = prof(i / N * 2 - 1), [a, b] = at(p);
      pos.push(...a, ...b);
      uv.push(p.z * 0.4, 0, p.z * 0.4, 0.3);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, wood));
  };
  for (const s of [-1, 1]) {
    strip((p) => [[s * p.b, p.y0, p.z], [s * p.w, p.y1, p.z]]);
    strip((p) => [[s * (p.w - 0.035), p.y1, p.z], [s * (p.b - 0.03), p.y0 + 0.03, p.z]]);
    strip((p) => [[s * (p.w + 0.012), p.y1 + 0.012, p.z], [s * (p.w - 0.045), p.y1 + 0.012, p.z]]);
    const e = prof(s);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(e.w * 2 + 0.02, e.y1 - e.y0 + 0.02, 0.05).translate(0, (e.y0 + e.y1) / 2, e.z), wood));
  }
  strip((p) => [[-p.b, p.y0 + 0.035, p.z], [p.b, p.y0 + 0.035, p.z]]);
  for (const z of [-1.1, 0.95]) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.035, 0.2).translate(0, 0.16, z), wood));
  return merged(g);
}

export function createAngler(tex, src, lamps) {
  const root = new THREE.Group();
  root.name = 'angler';
  const wood = new THREE.MeshStandardMaterial({ map: tex.weathered_planks_c, normalMap: tex.weathered_planks_n, roughness: 0.85, color: new THREE.Color(0.5, 0.42, 0.34), side: THREE.DoubleSide });
  patch(wood, { key: 'rack-wood', snow: 1, wet: 0.8 });
  root.add(punt(wood));

  const figure = SkeletonUtils.clone(src);
  figure.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); });
  const man = createBoatman(figure), stand = new THREE.Group();
  stand.add(man.root);
  stand.position.set(0, -0.09, 0.25);
  stand.rotation.y = Math.PI / 2;
  root.add(stand);
  const mats = archMaterials(tex);
  mats.thatch.side = THREE.DoubleSide;
  man.attach(mino(mats, 11), 'spine_03', V(0, 0.84, 0));

  // the rod lies through both hands; the line falls straight from its tip
  const RIGHT = V(-0.1, 1.0, 0.44), LEFT = V(0.05, 0.9, 0.26);
  const dir = RIGHT.clone().sub(LEFT).normalize();
  const hold = new THREE.Quaternion().setFromUnitVectors(V(-0.23, 0.1, 0.08).normalize(), dir);
  const cane = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.32, 0.25, 0.13), roughness: 0.6 });
  patch(cane, { key: 'cane', snow: 0.4, wet: 0.5 });
  const butt = LEFT.clone().addScaledVector(dir, -0.35), tip = RIGHT.clone().addScaledVector(dir, 2.9).add(V(0, -0.34, 0));
  const bend = new THREE.QuadraticBezierCurve3(butt, RIGHT.clone().addScaledVector(dir, 1.5).add(V(0, 0.05, 0)), tip);
  const rod = new THREE.TubeGeometry(bend, 24, 1, 6), P = rod.attributes.position, c = V();
  for (let i = 0; i < P.count; i++) {
    const t = Math.floor(i / 7) / 24, r = 0.013 * (1 - t * 0.8);
    bend.getPointAt(t, c);
    P.setXYZ(i, c.x + (P.getX(i) - c.x) * r, c.y + (P.getY(i) - c.y) * r, c.z + (P.getZ(i) - c.z) * r);
  }
  stand.add(new THREE.Mesh(rod, cane));
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, tip.y + 0.12, 4).translate(tip.x, (tip.y - 0.12) / 2, tip.z), new THREE.MeshBasicMaterial({ color: 0x6b7280 }));
  stand.add(line);

  const light = andon(wood);
  light.scale.setScalar(0.62);
  light.position.set(0, -0.1, -1.35);
  root.add(light);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = !o.isSkinnedMesh; } });

  const r = riverAt(Z), at = V(r.x + SIDE, 0.02, Z);
  const lamp = { x: at.x, y: -999, z: at.z, r: 5.5, k: 1, c: [1.7, 0.85, 0.32] };
  lamps.push(lamp);
  const a = V(), b = V(), q = new THREE.Quaternion(), hands = new THREE.Quaternion();
  root.position.copy(at);
  root.rotation.y = 0.35;

  function update(t, boat) {
    // he keeps to the winter, and is only drawn while the boat is on his reach
    root.visible = U.uSeason.value.w > 0.5 && Math.abs(boat.z - Z) < 190;
    lamp.y = root.visible ? 0.55 : -999;
    if (!root.visible) return;
    lamp.x = at.x + Math.sin(root.rotation.y) * -1.3; lamp.z = at.z + Math.cos(root.rotation.y) * -1.3;
    root.position.y = at.y + Math.sin(t * 1.1) * 0.014;
    root.rotation.z = Math.sin(t * 0.8) * 0.012;
    root.updateMatrixWorld(true);
    stand.getWorldQuaternion(q);
    hands.copy(q).multiply(hold).multiply(q.invert());
    // his hat follows the boat as it goes by, slowly, and turns back to the water
    const dx = boat.x - at.x, dz = boat.z - at.z, near = Math.exp(-(((dz - 2) / 13) ** 2));
    const yaw = Math.atan2(dx, dz) - root.rotation.y - stand.rotation.y;
    man.pose({ shift: 0, dip: 0.05, lean: 0.2, turn: 0, grips: [stand.localToWorld(a.copy(RIGHT)), stand.localToWorld(b.copy(LEFT))], hands, look: [0.24 - near * 0.2, THREE.MathUtils.clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -1, 1) * near, 0] });
  }
  return { root, update };
}
