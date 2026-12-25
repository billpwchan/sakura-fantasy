// Everything that drifts, falls or glows: petals and maple leaves, snow, rain, fireflies, and after dark the
// spirit layer: foxfire wisps, lanterns set floating on the lake, sky lanterns rising from the sacred island,
// and summer fireworks. All motion runs in the vertex shaders; the CPU only sets a few weights per frame.
import * as THREE from 'three';
import { U, UNIFORMS_GLSL, NOISE, ATMOS } from '../core/shared.js';
import { LAYER_FX, LAYER_FXREFL } from '../core/pipeline.js';
import { riverAt, terrainHeight, waterSd, ISLAND, LAKE } from '../world/layout.js';
import { SITES } from '../world/sites.js';
import { rng, smoothstep, clamp } from '../lib/math.js';

const HEAD = /* glsl */ `
  precision highp float;
  ${UNIFORMS_GLSL}
  ${NOISE}
  ${ATMOS}
  float sfTrans(vec3 wp){ vec3 v = wp - cameraPosition; float d = length(v); return exp(-sfOptical(cameraPosition, v / max(d, 1e-4), d)); }
  // a momiji leaf: seven slender fingers on a small palm, and its stalk
  float sfMomiji(vec2 q){
    q = vec2(abs(q.x), q.y + 0.3); float m = smoothstep(0.27, 0.22, length(q));
    vec4 an = vec4(0.0, 0.8, 1.5, 2.2), le = vec4(1.24, 1.1, 0.84, 0.5);
    for (int i = 0; i < 4; i++) {
      vec2 d = vec2(sin(an[i]), cos(an[i])); float u = dot(q, d) / le[i], w = abs(q.x * d.y - q.y * d.x);
      m = max(m, step(0.0, u) * smoothstep(0.03, -0.03, w - 0.2 * le[i] * pow(max(4.0 * u * (1.0 - u), 0.0), 0.8)));
    }
    return max(m, smoothstep(0.045, 0.02, q.x) * step(q.y, 0.0) * step(-0.62, q.y));
  }
`;

function quadGeo(count, attrs) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, size, fn] of attrs) {
    const a = new Float32Array(count * size);
    for (let i = 0; i < count; i++) fn(a, i * size, i);
    g.setAttribute(name, new THREE.InstancedBufferAttribute(a, size));
  }
  g.instanceCount = count;
  return g;
}

// refl: it glows, so the river shows it: drawn again in the mirror pass, where the water's ripples break it up
function fxMesh(geo, mat, name, refl = false) {
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.layers.set(LAYER_FX);
  if (refl) m.layers.enable(LAYER_FXREFL);
  m.name = name;
  m.renderOrder = 10;
  return m;
}

// ------------------------------------------------------------------ falling things around the camera

function fallers() {
  const N = 7000;
  const R = rng(5);
  const geo = quadGeo(N, [['aSeed', 4, (a, o) => { a[o] = R.next(); a[o + 1] = R.next(); a[o + 2] = R.next(); a[o + 3] = R.next(); }]]);
  const uniforms = {
    ...U,
    uCam: { value: new THREE.Vector3() },
    uPetal: { value: 0 }, uLeaf: { value: 0 }, uSnowFall: { value: 0 }, uRainFall: { value: 0 }, uGlow: { value: 0 }, uStorm: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec4 aSeed;
      uniform vec3 uCam; uniform float uPetal, uLeaf, uSnowFall, uRainFall, uStorm;
      varying vec2 vUv; varying vec3 vWP; varying float vKind, vAlpha, vShade; varying vec3 vN;
      mat3 rotAxis(vec3 a, float t){ float c = cos(t), s = sin(t), C = 1.0 - c;
        return mat3(c + a.x*a.x*C, a.y*a.x*C + a.z*s, a.z*a.x*C - a.y*s, a.x*a.y*C - a.z*s, c + a.y*a.y*C, a.z*a.y*C + a.x*s, a.x*a.z*C + a.y*s, a.y*a.z*C - a.x*s, c + a.z*a.z*C); }
      void main(){
        float id = float(gl_InstanceID) / 7000.0;
        // budget split by kind: petals/leaves 0..0.3, snow 0.3..0.62, rain 0.62..1
        float kind = id < 0.3 ? (uPetal >= uLeaf ? 0.0 : 1.0) : id < 0.62 ? 2.0 : 3.0;
        float k = kind < 1.5 ? max(uPetal, uLeaf) : kind < 2.5 ? uSnowFall : uRainFall;
        float slot = kind < 1.5 ? id / 0.3 : kind < 2.5 ? (id - 0.3) / 0.32 : (id - 0.62) / 0.38;
        // hanafubuki: the avenue lets go of everything, and what the snow and the rain leave idle falls as petals too
        bool storm = kind > 1.5 && uSnowFall < 0.01 && uRainFall < 0.01 && (id - 0.3) / 0.7 < uStorm;
        if (storm) { kind = 0.0; slot = 0.0; k = 1.0; }
        vKind = kind;
        if (slot > k) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 box = kind < 1.5 ? vec3(70.0, 26.0, 70.0) : kind < 2.5 ? vec3(60.0, 30.0, 60.0) : vec3(40.0, 22.0, 40.0);
        // (close about the boat, which is ahead of the camera)
        vec3 ahead = storm ? -vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]) * 13.0 : vec3(0.0);
        if (storm) box = vec3(36.0, 15.0, 36.0);
        vec3 wind = vec3(uWind.x, 0.0, uWind.y) * (0.4 + uWind.z * 2.4);
        if (storm) wind *= 1.9 + aSeed.w;
        float fall = kind < 1.5 ? 0.75 + aSeed.w * 0.5 : kind < 2.5 ? 1.0 + aSeed.w * 0.6 : 9.0 + aSeed.w * 3.0;
        vec3 vel = wind * (kind > 2.5 ? 0.35 : 1.0) + vec3(0.0, -fall, 0.0);
        vec3 p = aSeed.xyz * box + vel * uTime;
        // flutter
        if (kind < 2.5) p += vec3(sin(uTime * 1.3 + aSeed.x * 40.0), sin(uTime * 0.9 + aSeed.y * 30.0) * 0.4, cos(uTime * 1.1 + aSeed.z * 50.0)) * (kind < 1.5 ? 0.9 : 0.35);
        vec3 c0 = uCam + ahead + vec3(0.0, box.y * 0.3, 0.0);
        p = mod(p - c0 + box * 0.5, box) - box * 0.5 + c0;
        vec3 rel = (p - c0) / (box * 0.5);
        float edge = 1.0 - smoothstep(0.75, 1.0, max(abs(rel.x), max(abs(rel.y), abs(rel.z))));
        // nothing may brush the lens: very near flakes and petals would fill the frame as flat blobs
        vAlpha = edge * smoothstep(kind < 1.5 ? 1.6 : 0.6, kind < 1.5 ? 4.0 : 1.8, distance(p, cameraPosition));
        vec3 corner = position;
        vec3 wp;
        if (kind < 1.5) {
          // tumbling petal or leaf
          vec3 axis = normalize(aSeed.zxy - 0.5 + 0.001);
          mat3 r = rotAxis(axis, uTime * (1.2 + aSeed.w * 2.0) + aSeed.x * 20.0);
          float s = storm ? 0.05 + 0.025 * aSeed.w : kind < 0.5 ? 0.075 : 0.13;
          wp = p + r * vec3(corner.x * s, corner.y * s * (kind < 0.5 ? 0.8 : 1.0), 0.0);
          vN = r * vec3(0.0, 0.0, 1.0);
        } else if (kind < 2.5) {
          // snowflake: a small camera-facing sprite
          vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float s = 0.045 + aSeed.w * 0.05;
          wp = p + (cr * corner.x + cu * corner.y) * s;
          vN = vec3(0.0, 1.0, 0.0);
        } else {
          // rain: a thin streak along its fall, turned to face the camera
          vec3 v = normalize(vel);
          vec3 side = normalize(cross(v, normalize(p - cameraPosition)));
          // about what a 1/50 s exposure would smear a falling drop into, not a ruled line
          wp = p + v * corner.y * (0.36 + aSeed.w * 0.26) + side * corner.x * 0.017;
          vN = vec3(0.0, 1.0, 0.0);
        }
        vUv = corner.xy + 0.5;
        vWP = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      uniform float uGlow;
      varying vec2 vUv; varying vec3 vWP; varying float vKind, vAlpha; varying vec3 vN;
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        vec3 col; float a;
        vec3 lit = uAmbUp * 1.1 + uSunCol * 0.22 * (0.45 + 0.55 * abs(dot(normalize(vN), uSunDir)));
        if (vKind < 0.5) {
          // a sakura petal: an oval with a notch at the tip
          float d = length(q * vec2(1.55, 1.0));
          float notch = smoothstep(0.18, 0.0, length(q - vec2(0.0, 0.95)));
          a = smoothstep(1.0, 0.85, d) * (1.0 - notch);
          col = mix(vec3(0.92, 0.66, 0.72), vec3(0.84, 0.42, 0.53), smoothstep(0.2, -0.9, q.y)) * lit;
          // shed by the sacred tree at night, they carry its glow
          col = mix(col, vec3(1.0, 0.5, 0.72) * (0.55 + 0.45 * smoothstep(-0.9, 0.6, q.y)), uGlow);
        } else if (vKind < 1.5) {
          a = sfMomiji(q);
          col = mix(vec3(0.7, 0.07, 0.02), vec3(0.85, 0.42, 0.04), step(0.6, fract(vWP.x * 3.1 + vWP.z * 1.7))) * lit * 0.9;
        } else if (vKind < 2.5) {
          float d = length(q);
          a = smoothstep(1.0, 0.2, d) * 0.9;
          col = vec3(0.92, 0.95, 1.0) * (uAmbUp * 1.5 + uSunCol * 0.12 + 0.03);
        } else {
          // brighter at the head, thinning into the trail; the nearest drops are only a blur
          a = smoothstep(1.0, 0.0, abs(q.x)) * smoothstep(1.0, 0.5, abs(q.y)) * mix(0.35, 1.0, smoothstep(-1.0, 0.8, -q.y)) * 0.75;
          a *= smoothstep(1.2, 4.0, distance(vWP, cameraPosition));
          col = (uAmbUp * 1.4 + uSunCol * 0.04 + uFlash * 1.5 + 0.015);
        }
        a *= vAlpha;
        if (a < 0.02) discard;
        col = sfAtmos(col, vWP);
        gl_FragColor = vec4(col, a);
      }`,
  });
  return { mesh: fxMesh(geo, mat, 'fallers'), uniforms };
}

// ------------------------------------------------------------------ glowing things at fixed places

function glowMat(uniforms, vertexBody, colourExpr, opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec4 aA; attribute vec4 aB;
      varying vec2 vUv; varying vec3 vWP; varying float vI; varying vec4 vB;
      ${opts.vertexHead || ''}
      void main(){
        vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 p; float size; float I; float sy = 1.0; vec3 fogP = vec3(1e9);
        ${vertexBody}
        vI = I; vB = aB;
        if (I < 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 wp = p + (cr * position.x + cu * position.y * sy) * size;
        vUv = position.xy + 0.5;
        vWP = fogP.x > 1e8 ? p : fogP;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec2 vUv; varying vec3 vWP; varying float vI; varying vec4 vB;
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        vec3 col;
        ${colourExpr}
        gl_FragColor = vec4(col * vI * sfTrans(vWP), 1.0);
      }`,
  });
}

function anchorsAlongRiver(R, n, zFrom, zTo, near, far) {
  const out = [];
  let guard = 0;
  while (out.length < n && guard++ < n * 40) {
    const z = R.range(zTo, zFrom);
    const r = riverAt(z);
    const side = R.next() < 0.5 ? -1 : 1;
    const x = r.x + side * (r.w + R.range(-near, far));
    if (waterSd(x, z) < -3) continue;
    out.push([x, Math.max(terrainHeight(x, z), 0), z]);
  }
  return out;
}

function fireflies() {
  const R = rng(77);
  const pts = anchorsAlongRiver(R, 5200, 0, -2100, 1, 22);
  const geo = quadGeo(pts.length, [
    ['aA', 4, (a, o, i) => { a[o] = pts[i][0]; a[o + 1] = pts[i][1] + R.range(0.3, 2.2); a[o + 2] = pts[i][2]; a[o + 3] = R.next(); }],
    ['aB', 4, (a, o) => { a[o] = R.next(); a[o + 1] = R.next(); a[o + 2] = 0; a[o + 3] = 0; }],
  ]);
  const uniforms = { uK: { value: 0 } };
  const body = /* glsl */ `
      float t = uTime * (0.25 + aA.w * 0.3);
      p = aA.xyz + vec3(sin(t + aB.x * 30.0) * 1.4, sin(t * 1.3 + aB.y * 20.0) * 0.6, cos(t * 0.8 + aA.w * 40.0) * 1.4);
      float blink = 0.12 + 0.88 * pow(max(sin(uTime * (1.2 + aB.x) + aB.y * 60.0), 0.0), 4.0);
      float d = distance(p, cameraPosition);
      I = uK * blink * smoothstep(180.0, 50.0, d) * smoothstep(1.5, 4.0, d) * step(aB.x, uK * 1.2);
      size = 0.55;
      // a hand near them: those around it light together and lift away
      for (int i = 0; i < 6; i++) {
        float age = uTime - uTouch[i].z;
        if (age < 0.0 || age > 6.0) continue;
        vec2 q = p.xz - uTouch[i].xy;
        float w = exp(-dot(q, q) / 40.0) * smoothstep(0.0, 0.35, age) * smoothstep(6.0, 2.0, age);
        I = max(I, uK * w * smoothstep(1.5, 4.0, d) * (0.7 + 0.3 * sin(uTime * 5.0 + aB.y * 40.0)));
        p.y += w * age * 0.5;
      }
  `;
  const colour = /* glsl */ `
        float r = length(q);
        col = vec3(0.65, 1.0, 0.32) * (exp(-r * r * 60.0) * 6.0 + exp(-r * r * 6.0) * 0.5);
  `;
  const head = { vertexHead: 'uniform float uK; uniform vec4 uTouch[6];' };
  const mat = glowMat(uniforms, body, colour, head);
  return { mesh: fxMesh(geo, mat, 'fireflies', true), uniforms: mat.uniforms };
}

function wisps() {
  const R = rng(91);
  const pts = [];
  // along the gate tunnel, around the lake shore and the island
  for (const p of anchorsAlongRiver(R, 70, SITES.torii.z0 + 40, SITES.torii.z1 - 40, 6, 4)) pts.push(p);
  for (let i = 0; i < 90; i++) {
    const a = R.next() * Math.PI * 2, r = LAKE.r * R.range(0.55, 1.02);
    pts.push([LAKE.x + Math.cos(a) * r, 0.0, LAKE.z + Math.sin(a) * r]);
  }
  for (let i = 0; i < 50; i++) {
    const a = R.next() * Math.PI * 2, r = ISLAND.r * R.range(0.6, 1.4);
    const x = ISLAND.x + Math.cos(a) * r, z = ISLAND.z + Math.sin(a) * r;
    pts.push([x, Math.max(terrainHeight(x, z), 0), z]);
  }
  const geo = quadGeo(pts.length, [
    ['aA', 4, (a, o, i) => { a[o] = pts[i][0]; a[o + 1] = pts[i][1] + R.range(0.8, 3.5); a[o + 2] = pts[i][2]; a[o + 3] = R.next(); }],
    ['aB', 4, (a, o) => { a[o] = R.next(); a[o + 1] = R.next(); a[o + 2] = R.next(); a[o + 3] = 0; }],
  ]);
  const mat = glowMat({}, /* glsl */ `
      float t = uTime * (0.12 + aA.w * 0.12);
      p = aA.xyz + vec3(sin(t + aB.x * 30.0) * 4.0, sin(t * 2.1 + aB.y * 20.0) * 0.8, cos(t * 0.7 + aA.w * 40.0) * 4.0);
      float pulse = 0.55 + 0.45 * sin(uTime * (0.8 + aB.z) + aB.x * 50.0);
      float d = distance(p, cameraPosition);
      I = uSpirit * pulse * smoothstep(260.0, 60.0, d) * smoothstep(5.0, 16.0, d);
      size = 1.3 + aB.z * 0.8;
  `, /* glsl */ `
        float r = length(q);
        // a pale flame: tight core, cool halo, a faint upward lick
        float core = exp(-r * r * 40.0);
        float halo = exp(-r * r * 4.5);
        float lick = exp(-q.x * q.x * 30.0) * smoothstep(0.0, 0.8, q.y) * smoothstep(1.0, 0.3, q.y);
        col = vec3(1.0, 0.95, 0.9) * core * 4.0 + vec3(0.35, 0.65, 1.0) * (halo * 0.55 + lick * 0.6);
        col *= mix(vec3(1.0), vec3(0.75, 1.0, 0.9), vB.y);
  `);
  return { mesh: fxMesh(geo, mat, 'wisps', true) };
}

function skyLanterns() {
  const N = 220;
  const R = rng(44);
  const geo = quadGeo(N, [
    ['aA', 4, (a, o) => { const ang = R.next() * Math.PI * 2, rr = R.range(0, 26); a[o] = ISLAND.x + Math.cos(ang) * rr; a[o + 1] = R.next(); a[o + 2] = ISLAND.z + Math.sin(ang) * rr; a[o + 3] = R.next(); }],
    ['aB', 4, (a, o) => { a[o] = R.next(); a[o + 1] = R.next(); a[o + 2] = 0; a[o + 3] = 0; }],
  ]);
  const mat = glowMat({ uStart: { value: 0 } }, /* glsl */ `
      // each lantern rises on its own cycle once the spirit layer is full
      float T = 160.0;
      float age = mod(uTime - uStart + aA.y * T, T);
      float rise = age * (0.9 + aA.w * 0.6);
      p = vec3(aA.x, 4.0 + rise, aA.z) + vec3(uWind.x, 0.0, uWind.y) * age * 0.6 + vec3(sin(age * 0.4 + aB.x * 9.0), 0.0, cos(age * 0.3 + aB.y * 9.0)) * 1.5;
      float d = distance(p, cameraPosition);
      float on = smoothstep(0.7, 0.95, uSpirit);
      I = on * smoothstep(0.0, 6.0, age) * smoothstep(T, T * 0.6, age) * smoothstep(900.0, 200.0, d) * (0.85 + 0.15 * sin(uTime * 7.0 + aB.x * 40.0));
      size = 0.9;
  `, /* glsl */ `
        // a tall paper lantern: rounded shoulders, the flame glowing at its open base
        vec2 a = abs(q * vec2(1.25, 1.0));
        float body = smoothstep(0.66, 0.6, a.x + max(q.y - 0.55, 0.0) * 0.8) * smoothstep(0.9, 0.84, a.y);
        float fy = (q.y + 0.65) * 4.0;
        float flame = exp(-q.x * q.x * 9.0 - fy * fy);
        float halo = exp(-dot(q, q) * 1.6);
        col = vec3(1.0, 0.5, 0.17) * (body * (1.0 + 1.8 * smoothstep(0.8, -0.8, q.y)) + flame * 4.0 + halo * 0.4);
  `, { vertexHead: 'uniform float uStart;' });
  return { mesh: fxMesh(geo, mat, 'sky-lanterns', true), uniforms: mat.uniforms };
}

// ------------------------------------------------------------------ what a touched tree lets fall

const SHAKES = 4, PER_SHAKE = 260;
function shaken() {
  const R = rng(313);
  const geo = quadGeo(SHAKES * PER_SHAKE, [
    ['aA', 4, (a, o, i) => {
      const u = R.range(-1, 1), t = R.next() * Math.PI * 2, s = Math.sqrt(1 - u * u), r = Math.cbrt(R.next());
      a[o] = Math.cos(t) * s * r; a[o + 1] = u * r; a[o + 2] = Math.sin(t) * s * r; a[o + 3] = Math.floor(i / PER_SHAKE);
    }],
    ['aB', 4, (a, o) => { a[o] = R.next(); a[o + 1] = R.next(); a[o + 2] = R.next(); a[o + 3] = R.next(); }],
  ]);
  const uniforms = {
    ...U,
    uShake: { value: Array.from({ length: SHAKES }, () => new THREE.Vector4(0, -999, 0, 1)) }, // centre, radius
    uShakeK: { value: Array.from({ length: SHAKES }, () => new THREE.Vector4(-1e3, 0, 0, 0)) }, // when, what (0 petals, 1 leaves, 2 snow, 3 green leaves), how many
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec4 aA; attribute vec4 aB;
      uniform vec4 uShake[${SHAKES}]; uniform vec4 uShakeK[${SHAKES}];
      varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying float vKind, vA, vH;
      void main(){
        int i = int(aA.w + 0.5);
        vec4 S = uShake[i], K = uShakeK[i];
        float age = uTime - K.x - aB.x * (K.y > 1.5 && K.y < 2.5 ? 0.35 : 1.1);
        vKind = K.y; vH = aB.w;
        if (age < 0.0 || age > 8.0 || aB.z > K.z) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        bool snow = K.y > 1.5 && K.y < 2.5;
        float vt = snow ? 4.2 + aB.y * 1.5 : 1.1 + aB.y * 0.8;
        float fall = vt * (age - (1.0 - exp(-age * (snow ? 1.6 : 2.6))) / (snow ? 1.6 : 2.6));
        vec3 p = S.xyz + aA.xyz * S.w * (1.0 + 0.25 * age / (1.0 + age));
        p.y -= fall;
        p += vec3(uWind.x, 0.0, uWind.y) * uWind.z * age * (snow ? 0.35 : 1.1);
        if (!snow) p += vec3(sin(age * 2.6 + aB.x * 40.0), 0.35 * sin(age * 3.4 + aB.y * 30.0), cos(age * 2.2 + aB.w * 50.0)) * 0.32 * smoothstep(0.0, 1.0, age);
        // what reaches the water lies on it
        float lay = smoothstep(0.12, 0.03, p.y);
        p.y = max(p.y, 0.035);
        float a1 = uTime * (1.5 + aB.w * 2.5) * (1.0 - lay) + aB.x * 20.0, a2 = aB.y * 6.28;
        vec3 n = normalize(mix(vec3(sin(a1) * cos(a2), cos(a1), sin(a1) * sin(a2)), vec3(0.0, 1.0, 0.0), lay));
        vec3 tx = normalize(cross(n, vec3(0.31, 0.2, 0.93))), ty = cross(n, tx);
        if (snow) { tx = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); ty = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }
        float s = snow ? mix(0.05, 0.34, aB.w * aB.w * aB.w) * (1.0 + age * 0.35) : K.y < 0.5 ? 0.075 : 0.13;
        s *= clamp(distance(p, cameraPosition) / 18.0, 1.0, 2.0); // across the river they would be specks
        vA = smoothstep(8.0, 5.5, age) * smoothstep(0.0, 0.12, age) * smoothstep(0.7, 2.0, distance(p, cameraPosition)) * (snow ? mix(0.9, 0.35, aB.w) * smoothstep(3.2, 1.0, age) : 1.0);
        vN = n;
        vWP = p + (tx * position.x + ty * position.y) * s;
        vUv = position.xy + 0.5;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying float vKind, vA, vH;
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        vec3 col; float a;
        vec3 lit = uAmbUp * 1.1 + uSunCol * 0.22 * (0.45 + 0.55 * abs(dot(normalize(vN), uSunDir)));
        if (vKind < 0.5) {
          a = smoothstep(1.0, 0.85, length(q * vec2(1.25, 1.0))) * (1.0 - smoothstep(0.18, 0.0, length(q - vec2(0.0, 0.95))));
          col = mix(vec3(0.92, 0.66, 0.72), vec3(0.84, 0.42, 0.53), smoothstep(0.2, -0.9, q.y)) * lit;
        } else if (vKind > 1.5 && vKind < 2.5) {
          a = exp(-dot(q, q) * 3.2) - 0.04;
          col = vec3(0.9, 0.94, 1.0) * (uAmbUp * 1.35 + uSunCol * 0.14);
        } else {
          float r = length(q), ang = atan(q.x, q.y);
          float lobes = vKind < 1.5 ? 0.62 + 0.3 * pow(abs(cos(ang * 2.5)), 0.6) : 0.9 / (1.0 + 2.4 * abs(sin(ang)));
          a = smoothstep(lobes, lobes - 0.08, r);
          col = (vKind < 1.5 ? mix(vec3(0.7, 0.07, 0.02), vec3(0.85, 0.42, 0.04), step(0.55, vH)) : mix(vec3(0.12, 0.3, 0.05), vec3(0.24, 0.42, 0.08), vH)) * lit;
        }
        a *= vA;
        if (a < 0.02) discard;
        gl_FragColor = vec4(sfAtmos(col, vWP), a);
      }`,
  });
  let next = 0;
  const shake = (t, c, r, kind, much) => {
    uniforms.uShake.value[next].set(c.x, c.y, c.z, r);
    uniforms.uShakeK.value[next].set(t, kind, much, 0);
    next = (next + 1) % SHAKES;
  };
  return { mesh: fxMesh(geo, mat, 'shaken'), shake };
}

// ------------------------------------------------------------------ the blossom going back to the branch

// 落花枝にかへると見れば胡蝶哉 (Moritake): petals lift off the water round the island and climb to the tree; here and there
// one of them turns out to be a butterfly. Each is a pair of wings hinged down the middle
const RISING = 4600;
function rising() {
  const R = rng(1549);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0, 0.5, 0, 0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]);
  const A = new Float32Array(RISING * 4), B = new Float32Array(RISING * 4);
  // most of them keep together in streams, the way a wind takes them; the rest go singly
  const eyeAt = (te) => 0.2 + 2.1 * smoothstep(3, 30, te + 4);
  const streams = Array.from({ length: 34 }, () => { const te = 14 * R.next() ** 0.8; return { te, az: eyeAt(te) + R.range(-0.62, 0.62), r: R.range(38, 60), len: R.range(1.6, 4.2), wide: R.range(0.8, 2.2), turn: R.range(0.5, 1.5) * (R.next() < 0.72 ? 1 : -1), ph: R.next() }; });
  for (let i = 0; i < RISING; i++) {
    const S = R.next() < 0.74 ? streams[R.int(0, streams.length - 1)] : null, n = () => (R.next() + R.next() + R.next()) / 1.5 - 1;
    // when it leaves the water; the eye is on its way round the island, and they leave from the water it is passing
    const te = S ? S.te + S.len * R.next() : 15 * R.next() ** 0.85, az = S ? S.az + (n() * S.wide) / S.r : eyeAt(te) + R.range(-0.75, 0.75), r = S ? S.r + n() * S.wide : R.range(37, 64);
    A.set([ISLAND.x + Math.sin(az) * r, ISLAND.z + Math.cos(az) * r, te, S ? S.ph * 0.9 + R.next() * 0.1 : R.next()], i * 4);
    // to the crown: the curtains first, the dome last
    const h = clamp(te / 15 + R.range(-0.3, 0.3), 0, 1), b = az + (S ? S.turn + R.range(-0.3, 0.3) : R.range(-1.1, 1.1)), out = Math.sqrt(1 - (h * 0.92) ** 2) * R.range(0.7, 1) * 14;
    B.set([ISLAND.x + Math.sin(b) * out, 4 + h * 19, ISLAND.z + Math.cos(b) * out, R.next()], i * 4);
  }
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4));
  g.instanceCount = RISING;
  const uniforms = { ...U, uGo: { value: -1e4 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${HEAD}
      #define SF_TREE vec2(${ISLAND.x.toFixed(1)}, ${ISLAND.z.toFixed(1)})
      attribute vec4 aA; attribute vec4 aB;
      uniform float uGo;
      varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying float vA, vFly;
      vec3 way(float u){
        float e = smoothstep(0.0, 1.0, u);
        // round the tree as they come in to it: by angle and distance, not straight
        vec2 c = SF_TREE, a = vec2(aA.x, aA.y) - c, b = aB.xz - c;
        float ra = length(a), rb = length(b), ta = atan(a.x, a.y), d = atan(b.x, b.y) - ta;
        d -= 6.2832 * floor((d + 3.1416) / 6.2832);
        float k = pow(e, 1.25), t = ta + d * k * k, r = mix(ra, rb, k);
        vec3 p = vec3(c.x + sin(t) * r, mix(0.03, aB.y, pow(e, 0.95)), c.y + cos(t) * r);
        float s = sin(3.1416 * u), ph = aA.w * 40.0;
        // the stream itself sways, and each petal in it a little on its own
        p += vec3(sin(uTime * 0.55 + r * 0.16 + ph), 0.5 * sin(uTime * 0.7 + r * 0.2 + ph * 1.7), cos(uTime * 0.5 + r * 0.14 + ph * 1.3)) * s * 1.7;
        return p + vec3(sin(uTime * 1.9 + aB.w * 60.0), 0.6 * sin(uTime * 2.3 + aB.w * 90.0), cos(uTime * 1.6 + aB.w * 75.0)) * s * 0.35;
      }
      void main(){
        float age = uTime - uGo - aA.z, dur = 9.5 + aA.w * 3.0 + aB.w * 1.2, u = age / dur;
        if (age < 0.0 || u > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vFly = step(0.965, aB.w);
        vec3 p = way(u), v = way(min(u + 0.004, 1.0)) - p;
        float d = distance(p, cameraPosition);
        // petals tumble as they climb; a butterfly holds its body level and beats its wings
        float a1 = uTime * (1.3 + aB.w * 2.2) * smoothstep(0.0, 0.08, u) + aA.w * 20.0, a2 = aB.w * 6.28;
        vec3 n = normalize(mix(vec3(0.0, 1.0, 0.0), vec3(sin(a1) * cos(a2), cos(a1), sin(a1) * sin(a2)), smoothstep(0.0, 0.1, u)));
        vec3 f = normalize(cross(n, vec3(0.31, 0.2, 0.93)));
        float fold = 0.35;
        if (vFly > 0.5) {
          f = normalize(vec3(v.x, v.y * 0.4, v.z) + 1e-4); n = normalize(vec3(0.0, 1.0, 0.0) - f * f.y);
          fold = sin(uTime * (17.0 + 6.0 * aA.w) + aA.w * 30.0) * 1.05 + 0.25;
          p.y += 0.12 * sin(uTime * 8.0 + aA.w * 30.0);
        }
        vec3 s = cross(f, n);
        float size = (vFly > 0.5 ? 0.17 : 0.07 + 0.03 * aA.w) * clamp(d / 16.0, 1.0, vFly > 0.5 ? 2.0 : 2.8);
        float wing = abs(position.x) * 2.0;
        vN = normalize(n * cos(fold) - s * sign(position.x + 1e-4) * sin(fold));
        vWP = p + (s * position.x * cos(fold) + n * wing * 0.5 * sin(fold) + f * position.y) * size;
        vA = smoothstep(0.0, 0.05, u) * smoothstep(1.0, 0.94, u) * smoothstep(0.6, 1.6, d);
        vUv = position.xy + 0.5;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying float vA, vFly;
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        float a; vec3 col;
        if (vFly > 0.5) {
          // two wings a side: the forewing swept up and out, the hindwing rounder
          vec2 w = vec2(abs(q.x), q.y);
          float fore = length((w - vec2(0.46, 0.34)) * mat2(0.86, -0.5, 0.5, 0.86) * vec2(1.9, 2.9)), hind = length((w - vec2(0.36, -0.36)) * vec2(2.7, 2.4));
          float m = min(fore, hind);
          a = smoothstep(1.0, 0.86, m);
          col = mix(vec3(0.93, 0.88, 0.86), vec3(0.62, 0.42, 0.44), smoothstep(0.72, 1.0, m));
        } else {
          a = smoothstep(1.0, 0.85, length(q * vec2(1.3, 1.0))) * (1.0 - smoothstep(0.18, 0.0, length(q - vec2(0.0, 0.95))));
          col = mix(vec3(0.95, 0.72, 0.77), vec3(0.88, 0.46, 0.57), smoothstep(0.2, -0.9, q.y));
        }
        // lit by the sky and through by the sun; before dawn they keep a little of the light they had in the water
        float back = pow(max(dot(normalize(vWP - cameraPosition), uSunDir), 0.0), 6.0);
        vec3 lit = uAmbUp * 1.25 + uSunCol * (0.16 + 0.12 * abs(dot(normalize(vN), uSunDir)) + 0.3 * back) + vec3(0.12, 0.075, 0.09) * (1.0 - smoothstep(0.0, 0.25, uAmbUp.y));
        a *= vA;
        if (a < 0.02) discard;
        gl_FragColor = vec4(sfAtmos(col * lit, vWP), a);
      }`,
  });
  const mesh = fxMesh(g, mat, 'rising');
  mesh.visible = false;
  let until = 0;
  return {
    mesh,
    go(t) { uniforms.uGo.value = t; until = t + 32; mesh.visible = true; },
    update(t) { if (mesh.visible && t > until) mesh.visible = false; },
  };
}

// ------------------------------------------------------------------ hanabi

const SLOTS = 7, PER = 560;

function fireworks() {
  const R = rng(8);
  const geo = quadGeo(SLOTS * PER, [
    ['aA', 4, (a, o, i) => {
      // a random direction on the sphere and a speed spread
      const u = R.range(-1, 1), t = R.next() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      a[o] = Math.cos(t) * s; a[o + 1] = u; a[o + 2] = Math.sin(t) * s; a[o + 3] = Math.floor(i / PER);
    }],
    ['aB', 4, (a, o) => { a[o] = R.next(); a[o + 1] = R.next(); a[o + 2] = R.next(); a[o + 3] = 0; }],
  ]);
  const uniforms = {
    ...U,
    uBurst: { value: Array.from({ length: SLOTS }, () => new THREE.Vector4(0, -999, 0, -999)) },
    uBurstCol: { value: Array.from({ length: SLOTS }, () => new THREE.Vector4(1, 0.5, 0.2, 0)) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec4 aA; attribute vec4 aB;
      uniform vec4 uBurst[${SLOTS}]; uniform vec4 uBurstCol[${SLOTS}];
      varying vec2 vUv; varying vec3 vWP; varying float vI, vRound; varying vec3 vCol;
      void main(){
        int s = int(aA.w + 0.5);
        vec4 b = uBurst[s]; vec4 bc = uBurstCol[s];
        float t = uTime - b.w;
        float kind = bc.w; // 0 peony, 1 willow (gold, drooping), 2 ring
        vI = 0.0;
        if (t < -1.6 || t > 4.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 dir = aA.xyz;
        if (kind > 1.5) { dir = normalize(vec3(dir.x, dir.y * 0.08, dir.z)); }
        float v0 = (kind > 0.5 && kind < 1.5 ? 44.0 : 60.0) * (0.85 + aB.x * 0.3);
        float drag = kind > 0.5 && kind < 1.5 ? 0.9 : 1.45;
        float g = kind > 0.5 && kind < 1.5 ? 9.0 : 5.0;
        vec3 p, vel;
        float wk = 1.0, tail = 0.0;
        if (t < 0.0) {
          // the shell climbing: a thin wake of sparks that flicker and drop behind it
          if (aB.y > 0.035) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float u = t + 1.6;
          float lag = aB.z * aB.z * 0.45;
          p = b.xyz + vec3(0.0, t * 40.0 - lag * 40.0, 0.0) + vec3(sin(aB.x * 40.0), 0.0, cos(aB.x * 40.0)) * lag * 3.0 + vec3(0.0, -4.0 * lag * lag, 0.0);
          vel = vec3(0.0, 40.0, 0.0);
          vI = (aB.z < 0.05 ? 1.0 : 0.45 * (1.0 - aB.z)) * (0.5 + 0.5 * step(0.4, fract(uTime * 17.0 + aB.x * 9.0))) * smoothstep(0.0, 0.25, u);
          vCol = vec3(1.0, 0.72, 0.42);
          wk = 0.35;
        } else {
          float e = (1.0 - exp(-drag * t)) / drag;
          p = b.xyz + dir * v0 * e + vec3(0.0, -0.5 * g * t * t, 0.0);
          vel = dir * v0 * exp(-drag * t) + vec3(0.0, -g * t, 0.0);
          float fade = exp(-t * (kind > 0.5 && kind < 1.5 ? 0.75 : 1.3)) * smoothstep(4.5, 3.0, t);
          float sparkle = kind > 0.5 && kind < 1.5 ? 0.6 + 0.4 * step(0.5, fract(uTime * 13.0 + aB.y * 7.0)) : 1.0;
          vI = fade * sparkle * smoothstep(0.0, 0.06, t);
          // colour cools as the stars burn down
          vCol = mix(bc.rgb, vec3(1.0, 0.85, 0.6), exp(-t * 3.0) * 0.6);
          if (kind < 0.5) {
            // kiku: gold trails that take their colour toward the tips, and a heart of another colour, burst inside it
            if (aB.y < 0.24) { p = b.xyz + dir * v0 * e * 0.42 + vec3(0.0, -0.5 * g * t * t, 0.0); vel *= 0.42; vCol = mix(bc.gbr, vec3(1.0, 0.9, 0.75), 0.25); vI *= 1.25; }
            else { vCol = mix(vec3(1.0, 0.66, 0.3), bc.rgb, smoothstep(0.35, 0.95, t)); tail = 13.0 * smoothstep(0.05, 0.5, t) * exp(-max(t - 0.6, 0.0) * 0.9); }
            // toward the end they crackle out one by one
            vI *= mix(1.0, step(0.45, fract(uTime * 11.0 + aB.x * 17.0)), smoothstep(1.7, 2.6, t));
          }
          // willow stars leave long hanging trails of burning residue
          if (kind > 0.5 && kind < 1.5) tail = min(1.2 + t * 2.2, 9.0);
        }
        vec3 v = normalize(vel + 1e-4);
        vec3 side = normalize(cross(v, normalize(p - cameraPosition)));
        // stars keep a visible size at any distance; fast ones streak
        float w = (0.3 + distance(p, cameraPosition) * 0.0032) * wk;
        float len = max(max(w, min(length(vel) * 0.09, 7.0)), tail);
        vRound = smoothstep(3.5, 1.4, len / w);
        // the quad trails behind the star: its head sits at p
        vec3 wp = p + v * (position.y - 0.4) * len + side * position.x * w;
        vUv = position.xy + 0.5;
        vWP = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec2 vUv; varying vec3 vWP; varying float vI, vRound; varying vec3 vCol;
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        // bright head, a tail that thins and fades behind it
        float along = smoothstep(-1.0, 0.75, q.y);
        float a = exp(-q.x * q.x * mix(14.0, 5.0, along)) * along * along * smoothstep(1.0, 0.8, q.y);
        a = mix(a, exp(-dot(q, q) * 4.5) * smoothstep(1.0, 0.7, length(q)), vRound);
        gl_FragColor = vec4(vCol * a * vI * 12.0 * sfTrans(vWP), 1.0);
      }`,
  });
  return { mesh: fxMesh(geo, mat, 'fireworks', true), uniforms };
}

const HANABI_COLS = [[1.0, 0.3, 0.45], [1.0, 0.75, 0.3], [0.5, 0.75, 1.0], [0.85, 0.4, 1.0], [1.0, 0.95, 0.85], [0.45, 1.0, 0.6]];

// ------------------------------------------------------------------ the set

// ------------------------------------------------------------------ birds

// small flocks crossing the sky by day: dark silhouettes that flap and glide, softened by the haze
const FLOCKS = 3, PER_FLOCK = 16;
function birds() {
  const R = rng(91);
  const geo = quadGeo(FLOCKS * PER_FLOCK, [
    ['aA', 4, (a, o, i) => {
      const k = i % PER_FLOCK;
      a[o] = R.range(-7, 7); a[o + 1] = R.range(-2, 2); a[o + 2] = R.range(-6, 6) - k * 0.25; a[o + 3] = Math.floor(i / PER_FLOCK);
    }],
    ['aB', 4, (a, o, i) => { a[o] = R.next(); a[o + 1] = R.range(0.8, 1.15); a[o + 2] = R.next(); a[o + 3] = i % PER_FLOCK; }],
  ]);
  const uniforms = {
    uFlock: { value: Array.from({ length: FLOCKS }, () => new THREE.Vector4(0, -999, 0, 0)) },
    uFlockDir: { value: Array.from({ length: FLOCKS }, () => new THREE.Vector4(1, 0, 0, 0)) },
    uDusk: { value: 0 }, // autumn evenings: crows going to roost by threes and fours and twos and threes, and a line of geese
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, ...uniforms },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec4 aA; attribute vec4 aB;
      uniform vec4 uFlock[${FLOCKS}]; uniform vec4 uFlockDir[${FLOCKS}]; uniform float uDusk;
      varying vec2 vUv; varying vec3 vWP; varying float vI; varying float vFlap;
      void main(){
        int f = int(aA.w + 0.5);
        vec4 F = uFlock[f], D = uFlockDir[f];
        vec3 fwd = normalize(vec3(D.x, 0.0, D.y)), side = vec3(-fwd.z, 0.0, fwd.x);
        float t = uTime;
        vec3 sway = vec3(sin(t * 0.5 + aB.x * 30.0), sin(t * 0.8 + aB.x * 17.0) * 0.4, cos(t * 0.45 + aB.x * 23.0)) * 1.6;
        vec3 off = aA.xyz;
        float grow = 1.0;
        if (uDusk > 0.5) {
          float k = aB.w;
          if (f == 2) { off = vec3(k * 1.7 - 12.0, 9.0 + sin(k * 0.9) * 0.3, -k * 1.5); sway *= 0.12; grow = 0.9; }
          else { if (k > (f == 0 ? 3.5 : 2.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } off *= vec3(0.55, 0.8, 0.8); grow = 1.35; }
        }
        vec3 p = F.xyz + side * off.x + vec3(0.0, off.y, 0.0) + fwd * off.z + sway;
        // flap in bursts, then glide with the wings held a little up
        float glide = smoothstep(0.2, 0.7, sin(t * 0.37 + aB.x * 9.0) * 0.5 + 0.5);
        vFlap = mix(sin(t * (7.5 + aB.z * 2.0) + aB.x * 40.0), 0.25, glide);
        vI = F.w;
        vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        // a kite-sized bird, never allowed to shrink below a few pixels where it would break into specks
        float size = max(1.5 * aB.y * grow, distance(p, cameraPosition) * 0.004);
        vUv = position.xy + 0.5;
        vWP = p;
        if (vI < 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        gl_Position = projectionMatrix * viewMatrix * vec4(p + (cr * position.x + cu * position.y * 0.6) * size, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec2 vUv; varying vec3 vWP; varying float vI; varying float vFlap;
      float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        q.x = abs(q.x);
        float f = vFlap;
        vec2 sh = vec2(0.07, 0.0), el = vec2(0.45, 0.1 + 0.45 * f), tip = vec2(0.95, 0.02 + 0.85 * f);
        float w = min(seg(q, sh, el) - 0.09, seg(q, el, tip) - 0.06 * (1.0 - q.x * 0.5));
        float body = length(q / vec2(0.14, 0.12)) - 1.0;
        float d = min(w, body * 0.1);
        float fw = fwidth(d);
        float a = smoothstep(fw, -fw, d);
        float tr = sfTrans(vWP);
        gl_FragColor = vec4(vec3(0.045, 0.045, 0.05), a * vI * tr * 0.92);
      }`,
  });
  const mesh = fxMesh(geo, mat, 'birds');
  mesh.renderOrder = 9;
  const R2 = rng(4242);
  const fl = Array.from({ length: FLOCKS }, (_, i) => ({ t0: -1, end: i * 9, start: new THREE.Vector3(), dir: new THREE.Vector3(), speed: 10 }));
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3(), vel = new THREE.Vector3(), was = new THREE.Vector3(), step = new THREE.Vector3();
  let evening = false, wasT = 0;
  function update(t, camera, dayK, dusk) {
    // how the camera is travelling; a jump from place to place is not travel
    const dt = t - wasT;
    if (dt > 0) {
      step.copy(camera.position).sub(was).setY(0).divideScalar(dt);
      if (step.lengthSq() < 900) vel.lerp(step, 1 - Math.exp(-dt * 1.5)); else fl.forEach((F, i) => { F.end = Math.min(F.end, t + 1 + i * 6); });
      was.copy(camera.position); wasT = t;
    }
    uniforms.uDusk.value = dusk;
    // when the evening comes, the day's flocks are done and the crows start home, a few at a time
    if (dusk > 0.5 !== evening) { evening = !evening; if (evening) fl.forEach((F, i) => { F.end = Math.min(F.end, t + 1 + i * 5); }); }
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    for (let i = 0; i < FLOCKS; i++) {
      const F = fl[i];
      if (t > F.end) {
        // enter from one side and cross the view: the camera is sailing after them, so they keep its pace ahead and
        // meet the middle of the picture halfway through their flight
        const side = R2.next() < 0.5 ? -1 : 1;
        right.set(-fwd.z, 0, fwd.x);
        const ahead = R2.range(65, 125);
        F.speed = R2.range(9, 12);
        const meet = 110 / F.speed, pace = clamp(vel.dot(fwd) / F.speed, -0.75, 0.75);
        F.dir.copy(right).multiplyScalar(side * Math.sqrt(1 - pace * pace)).addScaledVector(fwd, pace + R2.range(-0.12, 0.12)).normalize();
        F.start.copy(camera.position).addScaledVector(vel, meet).addScaledVector(fwd, ahead).addScaledVector(right, ahead * R2.range(-0.15, 0.15)).addScaledVector(F.dir, -110);
        F.start.y = camera.position.y + ahead * (evening ? R2.range(0.15, 0.22) : R2.range(0.17, 0.33));
        F.t0 = t;
        F.end = t + 220 / F.speed + (dusk > 0.5 ? R2.range(1, 7) : R2.range(6, 30));
      }
      const k = t - F.t0;
      const run = 220 / F.speed;
      const vis = smoothstep(0, 3, k) * smoothstep(run, run - 3, k) * dayK * (i < 2 || dayK > 0.8 ? 1 : 0);
      uniforms.uFlock.value[i].set(F.start.x + F.dir.x * F.speed * k, F.start.y + Math.sin(k * 0.2 + i) * 4, F.start.z + F.dir.z * F.speed * k, vis);
      uniforms.uFlockDir.value[i].set(F.dir.x, F.dir.z, F.speed, 0);
    }
  }
  return { mesh, update };
}

// A season's end: every crown by the water lets go as the next season reaches it, gust by gust, and what it sheds is
// carried across the river in streams and comes to lie on it. Blossom at the end of spring, red leaves before the frost
const SHED = 16000;
function shedding() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(SHED * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(SHED * 4), 4);
  g.setAttribute('aA', A); g.setAttribute('aB', B);
  g.instanceCount = 0;
  const uniforms = { ...U, uGo: { value: -1e4 }, uLeafy: { value: 0 }, uBlow: { value: new THREE.Vector2() } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec4 aA; attribute vec4 aB; // where it hung and when it lets go; its gust, how high, two dice
      uniform float uGo, uLeafy; uniform vec2 uBlow;
      varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying float vA, vDie;
      void main(){
        float age = uTime - uGo - aA.w, life = 17.0;
        if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float ph = aB.x * 40.0, sink = mix(0.55, 0.85, aB.z) * mix(1.0, 1.25, uLeafy);
        // a gust lifts them off the branch, carries them out over the water and lets them down
        float down = max(aA.y - 0.03, 0.1) / sink, u = min(age, down), run = u * (0.7 + 0.5 * aB.w) + 0.9 * (1.0 - exp(-u));
        vec2 side = vec2(-uBlow.y, uBlow.x);
        vec3 p = aA.xyz + vec3(uBlow.x, 0.0, uBlow.y) * run;
        p.y -= sink * u - 1.5 * sin(min(u * 0.55, 3.1416)) * (0.4 + aB.x);
        float loose = smoothstep(0.0, 2.0, u);
        p.xz += side * (sin(run * 0.34 + ph) * 1.5 + sin(uTime * 1.7 + aB.w * 60.0) * 0.28) * loose;
        p.y += (sin(run * 0.5 + ph * 1.7) * 0.65 + sin(uTime * 2.1 + aB.z * 80.0) * 0.16) * loose;
        float ground = 0.03;
        bool lies = p.y < ground; p.y = max(p.y, ground);
        float d = distance(p, cameraPosition);
        float a1 = uTime * (1.6 + aB.w * 2.4) + aB.z * 20.0, a2 = aB.w * 6.28;
        vec3 n = lies ? vec3(0.0, 1.0, 0.0) : normalize(vec3(sin(a1) * cos(a2), cos(a1), sin(a1) * sin(a2)));
        vec3 f = normalize(cross(n, vec3(0.31 + aB.z, 0.2, 0.93 - aB.w))), s = cross(f, n);
        float size = (uLeafy > 0.5 ? 0.1 + 0.04 * aB.z : 0.06 + 0.025 * aB.z) * clamp(d / 13.0, 1.0, 2.6);
        vWP = p + (s * position.x + f * position.y) * size;
        vN = n; vUv = position.xy + 0.5; vDie = aB.z;
        vA = smoothstep(0.0, 0.4, age) * smoothstep(life, life - 3.0, age) * smoothstep(2.4, 5.0, d);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      uniform float uLeafy;
      varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying float vA, vDie;
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        float a; vec3 col;
        if (uLeafy > 0.5) {
          a = sfMomiji(q);
          col = mix(vec3(0.62, 0.05, 0.02), vec3(0.86, 0.34, 0.04), smoothstep(0.45, 0.95, vDie));
        } else {
          a = smoothstep(1.0, 0.85, length(q * vec2(1.35, 1.0))) * (1.0 - smoothstep(0.18, 0.0, length(q - vec2(0.0, 0.95))));
          // cupped, thin and paler to the rim, redder where it was joined
          col = mix(vec3(0.95, 0.68, 0.75), vec3(0.84, 0.38, 0.5), smoothstep(0.35, -0.95, q.y)) * (0.78 + 0.34 * smoothstep(-0.9, 0.9, q.x + 0.4 * (vDie - 0.5)));
        }
        float back = pow(max(dot(normalize(vWP - cameraPosition), uSunDir), 0.0), 6.0);
        a *= vA;
        if (a < 0.02) discard;
        gl_FragColor = vec4(sfAtmos(col * (uAmbUp * 0.95 + uSunCol * (0.06 + 0.17 * abs(dot(normalize(vN), uSunDir)) + 0.22 * back)), vWP), a);
      }`,
  });
  const mesh = fxMesh(g, mat, 'shedding');
  mesh.visible = false;
  const R = rng(515);
  let until = 0;
  return {
    mesh,
    // trees: crowns {x, y, z, r, k}; the change starts at x, z and takes dur seconds to have run through them all
    go(t, trees, kind, x, z, dur) {
      const from = trees.filter((c) => c.k === kind && c.z < z + 26 && c.z > z - 78 && Math.abs(c.x - x) < 60); // those the boat is coming to
      if (!from.length) return;
      // the nearer the crown the more of it is seen
      const w = from.map((c) => 1 / (18 + Math.hypot(c.x - x, c.z - z))), sum = w.reduce((a, b) => a + b, 0);
      uniforms.uBlow.value.set(Math.sign(U.uWind.value.x || 1) * 2.3, 0.95); // across the river, and up it to meet the boat
      let i = 0;
      from.forEach((c, k) => {
        const n = k === from.length - 1 ? SHED - i : Math.min(SHED - i, Math.round((w[k] / sum) * SHED));
        // when the front is there: the same course as the land's (environment.js, climb)
        const d = Math.hypot(c.x - x, c.z - z);
        let u = 0; while (u < 1 && -3 + 112 * (0.42 * u + 0.58 * u * u * u) < d) u += 0.01;
        const gusts = Array.from({ length: 4 }, (_, q) => ({ at: u * dur - 1.6 + q * 1.15 + R.range(-0.3, 0.3), a: R.next() * 6.283, h: R.range(-0.5, 0.75), ph: R.next() }));
        for (let q = 0; q < n; q++, i++) {
          const G = gusts[Math.min(3, Math.floor(R.next() * 4))], a = G.a + (R.next() + R.next() - 1) * 1.5, h = clamp(G.h + R.range(-0.35, 0.35), -0.8, 0.95), r = Math.sqrt(1 - h * h) * c.r * R.range(0.75, 1.05);
          A.setXYZW(i, c.x + Math.cos(a) * r, Math.max(0.6, c.y + h * c.r * 0.8), c.z + Math.sin(a) * r, Math.max(0, G.at + 1.1 * R.next() ** 1.6));
          B.setXYZW(i, clamp(G.ph + R.range(-0.03, 0.03), 0, 1), 0, R.next(), R.next());
        }
      });
      g.instanceCount = i;
      A.needsUpdate = B.needsUpdate = true;
      uniforms.uGo.value = t; uniforms.uLeafy.value = kind === 'maple' ? 1 : 0;
      until = t + dur + 22;
      mesh.visible = true;
    },
    update(t) { if (t > until) mesh.visible = false; },
  };
}

export function createFX(scene) {
  const fall = fallers();
  const ff = fireflies();
  const wi = wisps();
  const sl = skyLanterns();
  const fw = fireworks();
  const bd = birds();
  const sh = shaken();
  const up = rising();
  const off = shedding();
  for (const o of [fall, ff, wi, sl, fw, bd, sh, up, off]) scene.add(o.mesh);
  const R = rng(123);
  let nextBurst = 0, slot = 0, lastT = 0, H = rng(77);
  const view = new THREE.Vector3();
  const stats = { bursts: 0 };
  // each live burst as a light: where its stars are, their colour, and how they burn down (the shader's fade)
  const bursts = Array.from({ length: SLOTS }, () => ({ x: 0, y: 0, z: 0, t0: -1e9, r: 0, g: 0, b: 0, kind: 0, I: 0 }));
  const lit = [];

  function update(dt, t, ctx) {
    const { env, camera, onBurst, boat, year, turning } = ctx;
    lastT = t;
    up.update(t);
    off.update(t);
    const sw = env.seasonW; // (while a season is on its way the uniforms hold both of them)
    const cz = camera.position.z;
    // petals thickest along the cherry avenue and by the sacred tree, leaves through the autumn gorge
    const avenue = smoothstep(-160, -260, cz) * smoothstep(-700, -600, cz);
    const island = smoothstep(-2050, -2200, cz);
    fall.uniforms.uCam.value.copy(camera.position);
    // while spring gives way the avenue lets go of everything at once
    const letGo = year && sw.y > 0.02 && sw.z < 0.02 && sw.x > 0.02 ? turning : 0;
    fall.uniforms.uPetal.value = clamp(sw.x * (0.12 + avenue * 0.75 + island * 0.6) + (year ? 0 : island * 0.35 * U.uSpirit.value) + letGo * 0.9, 0, 1);
    fall.uniforms.uStorm.value = letGo * avenue;
    fall.uniforms.uLeaf.value = sw.z * (0.15 + 0.5 * smoothstep(-800, -1000, cz) * smoothstep(-1700, -1500, cz));
    fall.uniforms.uSnowFall.value = env.w.snow;
    fall.uniforms.uRainFall.value = env.w.rain;
    fall.uniforms.uGlow.value = island * U.uSpirit.value * 0.85;
    // the fires over the lake and the lanterns in the sky belong to the single-season voyages: the year's winter is quiet
    wi.mesh.visible = sl.mesh.visible = !year;
    ff.uniforms.uK.value = sw.y * smoothstep(0.35, 0.8, env.night);
    const dusk = sw.z > 0.6 && env.hours > 15.6 && env.hours < 19 ? 1 : 0;
    bd.update(t, camera, (1 - smoothstep(0.25 + dusk * 0.2, 0.6 + dusk * 0.2, env.night)) * (1 - env.w.rain * 0.9) * (1 - env.w.snow * 0.7) * (1 - sw.w * 0.5), dusk);

    // summer nights over the lake: fireworks
    // (in the year's voyage summer night falls on the village, and they go up over the hills behind it)
    const lakeView = cz < -1980, village = cz < -770 && cz > -1090;
    if (sw.y > 0.6 && env.night > 0.6 && (lakeView || village) && t > nextBurst) {
      nextBurst = t + H.range(1.6, 4.2);
      const ang = H.next() * Math.PI * 2;
      const r = H.range(40, 150);
      // an upright picture is too narrow for the place beside the river: there they go up where it is looking
      let mid = riverAt(boat.z - 200).x + 26, wide = 0.42;
      if (camera.aspect < 1) { camera.getWorldDirection(view); if (view.z < -0.5) { mid = camera.position.x + (view.x / -view.z) * (camera.position.z - boat.z + 235) - 10; wide = 0.16; } }
      const ox = village ? mid + Math.cos(ang) * r * wide : ISLAND.x + Math.cos(ang) * r;
      const oz = village ? boat.z - 235 + Math.sin(ang) * 40 : ISLAND.z - 40 + Math.sin(ang) * r * 0.7;
      const oy = village ? H.range(74, 118) : H.range(38, 72);
      const c = HANABI_COLS[H.int(0, HANABI_COLS.length - 1)];
      const kind = H.next() < 0.25 ? 1 : H.next() < 0.18 ? 2 : 0;
      fw.uniforms.uBurst.value[slot].set(ox, oy, oz, t + 1.6);
      fw.uniforms.uBurstCol.value[slot].set(kind === 1 ? 1.0 : c[0], kind === 1 ? 0.62 : c[1], kind === 1 ? 0.25 : c[2], kind);
      Object.assign(bursts[slot], { x: ox, y: oy, z: oz, t0: t + 1.6, r: kind === 1 ? 1.0 : c[0], g: kind === 1 ? 0.62 : c[1], b: kind === 1 ? 0.25 : c[2], kind });
      slot = (slot + 1) % SLOTS;
      stats.bursts++;
      onBurst && onBurst({ x: ox, y: oy, z: oz, at: t + 1.6 });
    }
    // the bursts light the lake: the brightest three as points for the water's glints, all of them summed into one
    // flash from their direction for the banks, the boat and the haze. A burst flares as it breaks, then fades as
    // its stars burn down and fall
    lit.length = 0;
    const bCol = U.uFwCol.value.set(0, 0, 0), bDir = U.uFwDir.value;
    let dx = 0, dy = 0, dz = 0;
    for (const b of bursts) {
      const age = t - b.t0;
      const willow = b.kind === 1;
      b.I = age < 0 || age > 4.5 ? 0 : Math.exp(-age * (willow ? 0.75 : 1.3)) * smoothstep(4.5, 3.0, age) * (1 + 1.8 * Math.exp(-age * 9));
      if (b.I < 0.01) continue;
      lit.push(b);
      const ex = b.x - camera.position.x, ey = b.y - 0.5 * (willow ? 9 : 5) * age * age - camera.position.y, ez = b.z - camera.position.z;
      const d = Math.hypot(ex, ey, ez);
      const k = b.I * 0.22 * clamp((150 / d) ** 2, 0.15, 1.2);
      bCol.x += b.r * k; bCol.y += b.g * k; bCol.z += b.b * k;
      dx += (ex / d) * k; dy += (ey / d) * k; dz += (ez / d) * k;
    }
    if (dx || dy || dz) bDir.set(dx, dy, dz).normalize();
    lit.sort((a, b) => b.I - a.I);
    const BL = U.uFwL.value, BC = U.uFwC.value;
    for (let i = 0; i < BL.length; i++) {
      const b = lit[i];
      if (!b) { BL[i].set(0, -999, 0, 0); BC[i].set(0, 0, 0, 0); continue; }
      const age = t - b.t0;
      BL[i].set(b.x, b.y - 0.5 * (b.kind === 1 ? 9 : 5) * age * age, b.z, b.I);
      // how far the stars have flown: the shader's v0 (1 - e^-drag t) / drag
      const willow = b.kind === 1, drag = willow ? 0.9 : 1.45;
      BC[i].set(b.r, b.g, b.b, (willow ? 44 : 60) * (1 - Math.exp(-drag * Math.max(age, 0))) / drag);
    }
  }
  // the same fires again from here on: the film is shot upright and wide, and its sound recorded, in passes of their own
  const hanabi = (seed, late = 0) => { H = rng(seed); nextBurst = lastT - late + H.range(0.8, 2); };
  return { update, stats, fw, shake: sh.shake, hanabi, rise: () => up.go(lastT), shed: (...a) => off.go(lastT, ...a) };
}
