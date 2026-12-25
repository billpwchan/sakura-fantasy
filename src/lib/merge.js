import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// the still parts of a built thing as one mesh a material: a draw call each, whatever the number of parts
export function merged(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), by = new Map();
  root.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    if (!by.has(m.material)) by.set(m.material, { list: [], cast: false, receive: false });
    const b = by.get(m.material);
    b.list.push(g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()]));
    b.cast ||= m.castShadow; b.receive ||= m.receiveShadow;
  });
  const out = new THREE.Group();
  out.name = root.name;
  out.position.copy(root.position); out.quaternion.copy(root.quaternion); out.scale.copy(root.scale);
  for (const [mat, b] of by) {
    const m = new THREE.Mesh(mergeGeometries(b.list), mat);
    m.castShadow = b.cast; m.receiveShadow = b.receive;
    out.add(m);
  }
  return out;
}
