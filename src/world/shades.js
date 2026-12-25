// Kagee: somebody at home. On summer and winter nights the lit shoji of the riverside houses show the shadow of
// whoever sits behind them: the passenger's own figure, seen once from three sides and thrown on the paper.
import * as THREE from 'three';
import { U, UNIFORMS_GLSL, NOISE, ATMOS } from '../core/shared.js';
import { rng } from '../lib/math.js';

const POSES = 4, CELL = 256;

// the figure drawn as a black shape in each pose, side by side
function silhouettes(renderer, fig) {
  const rt = new THREE.WebGLRenderTarget(CELL * POSES, CELL, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.name = 'shades';
  const scene = new THREE.Scene(), parent = fig.root.parent;
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const turn = new THREE.Group();
  scene.add(turn);
  turn.add(fig.root);
  const cam = new THREE.OrthographicCamera(-0.62, 0.62, 1.04, -0.2, 0.1, 10);
  cam.position.set(0, 0, 4);
  const was = { t: renderer.getRenderTarget(), c: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha(), auto: renderer.autoClear, sh: renderer.shadowMap.autoUpdate, q: fig.head.quaternion.clone() };
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  renderer.shadowMap.autoUpdate = false;
  renderer.clear();
  const layers = [];
  fig.root.traverse((o) => { layers.push([o, o.frustumCulled]); o.frustumCulled = false; });
  // side on, head level and bowed over some work; three quarters; from behind
  [[1.45, 0], [1.45, 0.3], [0.75, 0.12], [2.7, 0.05]].forEach(([ry, bow], i) => {
    turn.rotation.y = ry;
    fig.head.quaternion.copy(was.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), bow));
    rt.viewport.set(i * CELL, 0, CELL, CELL);
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
  });
  rt.viewport.set(0, 0, CELL * POSES, CELL);
  fig.head.quaternion.copy(was.q);
  for (const [o, c] of layers) o.frustumCulled = c;
  if (parent) parent.add(fig.root); else turn.remove(fig.root);
  renderer.setRenderTarget(was.t);
  renderer.setClearColor(was.c, was.a);
  renderer.autoClear = was.auto;
  renderer.shadowMap.autoUpdate = was.sh;
  return rt.texture;
}

// panels: the lit shoji (x, y, z, rot, w, h, lit)
export function createShades(renderer, fig, panels) {
  const R = rng(58);
  const homes = panels.filter(() => R.next() < 0.42);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new Float32Array(homes.length * 4), B = new Float32Array(homes.length * 4), C = new Float32Array(homes.length * 2);
  homes.forEach((p, i) => { A.set([p.x, p.y, p.z, p.rot], i * 4); B.set([p.w, p.h, R.next(), R.next()], i * 4); C.set([p.lit, R.next()], i * 2); });
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4));
  g.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 2));
  g.instanceCount = homes.length;
  const HEAD = `precision highp float; ${UNIFORMS_GLSL} ${NOISE} ${ATMOS}`;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, tShade: { value: silhouettes(renderer, fig) } },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `${HEAD}
      attribute vec4 aA, aB; attribute vec2 aC;
      varying vec2 vP; varying vec4 vB; varying vec2 vC; varying vec3 vWP;
      void main(){
        float c = cos(aA.w), s = sin(aA.w);
        vec3 l = vec3(position.x * aB.x, position.y * aB.y, 0.0);
        vWP = aA.xyz + vec3(c * l.x + s * l.z, l.y, -s * l.x + c * l.z);
        vP = l.xy; vB = aB; vC = aC;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.0);
      }`,
    fragmentShader: `${HEAD}
      uniform sampler2D tShade;
      varying vec2 vP; varying vec4 vB; varying vec2 vC; varying vec3 vWP;
      float pose(vec2 q, float k, float blur){
        if (q.x < 0.01 || q.x > 0.99 || q.y < 0.0 || q.y > 0.99) return 0.0;
        return texture2D(tShade, vec2((k + q.x) / ${POSES}.0, q.y), blur).r;
      }
      void main(){
        float t = uTime * 0.06 + vC.y * 50.0;
        // they come and go: a shadow swells and softens as somebody moves back from the paper toward the lamp
        float here = smoothstep(0.24, 0.42, sfNoise(vec2(t * 0.7, vC.y * 9.0)));
        float far = smoothstep(0.35, 0.8, sfNoise(vec2(t * 0.5 + 7.0, vC.y * 5.0)));
        float size = 1.12 * (1.0 + far * 0.28);
        float x0 = (vB.z - 0.5) * (vB.x - 0.7) + (sfNoise(vec2(t * 1.3, 3.0)) - 0.5) * 0.25;
        vec2 q = vec2((vP.x - x0) / size * (vB.w < 0.5 ? 1.0 : -1.0) + 0.5, (vP.y + vB.y * 0.5) / size + 0.1);
        q.x += (sfNoise(vec2(uTime * 0.35 + vC.y * 20.0, 1.0)) - 0.5) * 0.02 * q.y;
        float blur = 1.2 + far * 2.2;
        float k = floor(vB.z * 7.0);
        float base = k < 4.0 ? 0.0 : k < 6.0 ? 2.0 : 3.0;
        float bow = smoothstep(0.4, 0.6, sfNoise(vec2(uTime * 0.17 + vC.y * 11.0, 5.0)));
        float a = base < 0.5 ? mix(pose(q, 0.0, blur), pose(q, 1.0, blur), bow) : pose(q, base, blur);
        a *= here * uLampOn * vC.x * (0.74 - far * 0.3);
        // the paper's edge light eats into the shadow
        a *= smoothstep(0.0, 0.06, vB.x * 0.5 - abs(vP.x)) * smoothstep(0.0, 0.05, vB.y * 0.5 - abs(vP.y));
        if (a < 0.01) discard;
        vec3 v = vWP - cameraPosition; float d = length(v);
        gl_FragColor = vec4(vec3(0.05, 0.018, 0.006), a * exp(-sfOptical(cameraPosition, v / d, d)));
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'shades';
  mesh.frustumCulled = false;
  return mesh;
}
