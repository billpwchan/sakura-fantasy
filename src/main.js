import * as THREE from 'three';
import { U } from './core/shared.js';
import { Pipeline, LAYER_NOREFL, LAYER_FX, LAYER_FXREFL } from './core/pipeline.js';
import { loadTextures } from './core/assets.js';
import { Environment } from './env/environment.js';
import { createSky } from './world/sky.js';
import { createTerrain } from './world/terrain.js';
import { generateWorld } from './world/generate.js';
import { createGrass } from './world/grass.js';
import { createWater, LAYER_WATER } from './world/water.js';
import './world/sites.js';
import { createFoliageTextures } from './world/foliage-tex.js';
import { createTrees, createSacredTree } from './world/trees.js';
import { loadProps, loadPropsHi, createProps } from './world/props.js';
import { createWaterfall } from './world/waterfall.js';
import { createArchitecture } from './world/architecture.js';
import { terrainHeight, ISLAND, PLACES } from './world/layout.js';
import { SITES } from './world/sites.js';
import { createBoat, loadBoat, loadBoatHi } from './world/boat.js';
import { loadFigures } from './world/figures.js';
import { Journey } from './journey/journey.js';
import { Director, HELD } from './journey/camera.js';
import { smoothstep } from './lib/math.js';
import { createFX } from './fx/fx.js';
import { UI } from './ui/ui.js';
import { Sound } from './audio/sound.js';
import { sorry } from './core/sorry.js';
import { Joya, lastStroke } from './journey/joya.js';
import { Wallpaper } from './journey/wallpaper.js';

const params = new URLSearchParams(location.search);
const dbg = params.get('dbg') || '';
// any scene set in the URL goes straight in, without the loader and the opening; a campaign tag (ref, utm_*) is not a
// scene, and a visitor arriving through one should get the opening and its sound like anyone else
const direct = !params.has('intro') && [...params.keys()].some((k) => k !== 'ref' && k !== 'joya' && !k.startsWith('utm_'));
// the last night of the year opens on the temple bell, unless the address asks for another scene
const joya = !direct && (params.has('joya') || lastStroke()) ? new Joya(params.get('joya')) : null;

// Linking ~100 programs inside the first frame froze the loader for seconds (15 s and more on Windows/ANGLE in the
// field). compileAsync links them in parallel off the main thread instead. Programs are keyed by light count, and
// the sun and sky light sit on layer 0 only, so the passes that see layer 0 and the water/effects pass each get
// their own variants; every pass draws into a render target, which also picks the variant.
async function warmShaders(pipe, scene, camera) {
  const renderer = pipe.renderer;
  const passes = [(1 << 0) | (1 << LAYER_NOREFL) | (1 << LAYER_FXREFL), (1 << LAYER_WATER) | (1 << LAYER_FX)];
  const mask = camera.layers.mask;
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(pipe.rtOpaque);
  const jobs = passes.map((m) => {
    const list = [];
    scene.traverse((o) => { if (o.material && (o.layers.mask & m)) list.push(o); });
    // compile() walks its first argument for materials and takes lights and fog from the target scene
    const subset = new THREE.Object3D();
    subset.traverse = (cb) => list.forEach(cb);
    camera.layers.mask = m;
    return renderer.compileAsync(subset, camera, scene);
  });
  camera.layers.mask = mask;
  renderer.setRenderTarget(prev);
  const t = performance.now();
  await Promise.all(jobs);
  console.log(`[sf] shaders ${renderer.info.programs.length} programs ready in ${(performance.now() - t).toFixed(0)}ms`);

  // A texture uploads the first time it is drawn, so the first mirror pass also spent about a second uploading.
  // One texture per task instead keeps the loader answering clicks between uploads. Render-target textures are
  // allocated by their targets and stay out of this.
  const textures = new Set();
  const add = (v) => { if (v?.isTexture && !v.isRenderTargetTexture && v.image) textures.add(v); };
  scene.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) add(v);
      // the compiled uniforms, which include what onBeforeCompile injected (the shared world uniforms among them)
      const uniforms = renderer.properties.get(m).uniforms || m.uniforms;
      if (uniforms) for (const u of Object.values(uniforms)) Array.isArray(u.value) ? u.value.forEach(add) : add(u.value);
    }
  });
  const t2 = performance.now();
  let worst = 0;
  for (const tex of textures) {
    const s = performance.now();
    renderer.initTexture(tex);
    worst = Math.max(worst, performance.now() - s);
    await new Promise((r) => setTimeout(r));
  }
  console.log(`[sf] ${textures.size} textures uploaded in ${(performance.now() - t2).toFixed(0)}ms, longest ${worst.toFixed(0)}ms`);

  // The first draw of each object still pays for its buffers and the GPU pipeline state of each pass (and the shadow
  // pass links its depth programs then), which left a second-long first frame. Drawing the world a slice at a time
  // through the frame's own passes spreads that over several tasks; culling is off so nothing waits for its first
  // time in view. The shadow map is left due, so the first real frame redraws it whole.
  const objs = [];
  scene.traverse((o) => { if (o.material && o.visible) objs.push(o); });
  const culled = objs.map((o) => o.frustumCulled);
  const slices = 8;
  const t3 = performance.now();
  worst = 0;
  for (let k = 0; k < slices; k++) {
    const s = performance.now();
    objs.forEach((o, i) => { o.visible = i % slices === k; o.frustumCulled = false; });
    renderer.shadowMap.needsUpdate = true;
    pipe.reflection.primed = false;
    pipe.reflection.render(renderer, scene, camera, passes[0] & ~(1 << LAYER_NOREFL));
    renderer.setRenderTarget(pipe.rtOpaque);
    camera.layers.mask = (1 << 0) | (1 << LAYER_NOREFL);
    renderer.render(scene, camera);
    renderer.setRenderTarget(pipe.rtMain);
    camera.layers.mask = passes[1];
    renderer.render(scene, camera);
    worst = Math.max(worst, performance.now() - s);
    await new Promise((r) => setTimeout(r));
  }
  objs.forEach((o, i) => { o.visible = true; o.frustumCulled = culled[i]; });
  camera.layers.mask = mask;
  renderer.setRenderTarget(prev);
  pipe.reflection.primed = false;
  renderer.shadowMap.needsUpdate = true;
  console.log(`[sf] world drawn once in ${slices} slices, ${(performance.now() - t3).toFixed(0)}ms, longest ${worst.toFixed(0)}ms`);
}

async function boot() {
  // pictures come through image elements, which the script in index.html cannot send down the faster line as it does fetch
  const straight = await window.__straight;
  if (straight) THREE.DefaultLoadingManager.setURLModifier((u) => (/^(data|blob):/.test(u) ? u : new URL(u, location.href).href.replace(location.origin, straight)));
  const canvas = document.getElementById('c');
  const pipe = new Pipeline(canvas);
  const renderer = pipe.renderer;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.2, 6000);

  const ui = new UI(joya);
  const sound = new Sound();
  const progress = (p) => ui.progress(p);
  const t0 = performance.now();
  let pT = 0, pG = 0, pP = 0, pB = 0, pF = 0;
  const report = () => progress(pT * 0.2 + pG * 0.46 + pP * 0.1 + pB * 0.08 + pF * 0.06);
  const [tex, world, propSrc, boatSrc, figSrc] = await Promise.all([
    loadTextures(renderer, (p) => { pT = p; report(); }),
    generateWorld((p) => { pG = p; report(); }),
    loadProps((p) => { pP = p; report(); }),
    loadBoat(renderer, (p) => { pB = p; report(); }),
    loadFigures(renderer, (p) => { pF = p; report(); }),
  ]);
  const tGen = performance.now();

  const env = new Environment();
  const sky = createSky();
  scene.add(sky.mesh);
  const terrain = createTerrain(world.terrain, tex);
  scene.add(terrain.group);
  const water = createWater(pipe.reflection);
  scene.add(water.mesh);
  const ftex = createFoliageTextures();
  ftex.blossomAtlas = tex.sakura_blossom;
  ftex.blossomAtlasN = tex.sakura_blossom_n;
  ftex.azaleaAtlas = tex.azalea_atlas;
  ftex.azaleaAtlasN = tex.azalea_atlas_n;
  ftex.coniferAtlas = tex.conifer_atlas;
  ftex.coniferAtlasN = tex.conifer_atlas_n;
  ftex.sakuraLeaf = tex.sakura_leaf;
  ftex.sakuraLeafN = tex.sakura_leaf_n;
  ftex.mapleAtlas = tex.maple_atlas;
  ftex.mapleAtlasN = tex.maple_atlas_n;
  ftex.broadAtlas = tex.broad_atlas;
  ftex.broadAtlasN = tex.broad_atlas_n;
  ftex.bambooAtlas = tex.bamboo_atlas;
  ftex.bambooAtlasN = tex.bamboo_atlas_n;
  ftex.flora = tex.ground_flora;
  ftex.floraN = tex.ground_flora_n;
  ftex.tall = tex.tall_flora;
  ftex.tallN = tex.tall_flora_n;
  const trees = createTrees(tex, ftex, world.trees);
  scene.add(trees);
  pipe.reflection.lod.push(...trees.userData.reflLod);
  const grass = createGrass(world.grass, ftex);
  scene.add(grass);
  const arch = createArchitecture(tex);
  scene.add(arch);
  const props = createProps(propSrc, tex);
  scene.add(props);
  scene.add(createWaterfall());
  const lamps = arch.userData.lamps;
  const sacredTree = createSacredTree(tex, ftex, ISLAND.x, terrainHeight(ISLAND.x, ISLAND.z), ISLAND.z);
  scene.add(sacredTree);
  console.log(`[sf] gen ${(tGen - t0).toFixed(0)}ms (${world.workers} workers) build ${(performance.now() - tGen).toFixed(0)}ms`, JSON.stringify(trees.userData.stats), JSON.stringify(grass.userData.stats), JSON.stringify(props.userData.stats));

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 600;
  sc.layers.enable(LAYER_NOREFL);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, Math.PI);
  scene.add(hemi);

  const boat = createBoat(tex, boatSrc, figSrc);
  scene.add(boat.root);
  lamps.push(boat.lamp);
  const fx = createFX(scene);
  const journey = new Journey();
  const director = new Director(camera, canvas);
  const striker = arch.userData.striker;

  // ------------------------------------------------------------ control state
  const ctl = {
    autoTime: !params.has('h'),
    autoWeather: !params.has('w'),
    season: parseInt(params.get('s') ?? '0'),
    staticCam: params.has('cam'),
    loopFade: 0,
    z: 0,
    capture: null,
    sound: false,
  };
  env.setSeason(ctl.season);
  if (params.has('h')) env.setHours(parseFloat(params.get('h')), true);
  if (params.has('w')) env.setWeather(params.get('w'));
  if (params.has('z')) journey.s = journey.sAtZ(parseFloat(params.get('z')));
  if (params.has('mode')) director.setMode(params.get('mode'));
  if (joya) {
    // moored off the temple, late on a night of light snow
    ctl.season = 3; ctl.autoTime = false; ctl.autoWeather = false;
    env.setSeason(3); env.setHours(23.4, true); env.setWeather('snow');
    journey.jump(journey.sAtZ(SITES.belfry.z));
    journey.placeIdx = journey.placeAt(SITES.belfry.z);
    director.bell = SITES.belfry;
    director.setMode('bell');
    joya.onStroke = (n) => {
      sound.event('bell', { dist: 60, which: 1 });
      ui.stroke(n);
    };
  }
  // after the last stroke the snow stops and the greeting is written. The night goes dark, and from the bank under the
  // bell the year's first sun comes up over the river; when it has cleared the ridge the boat sets off
  const DAWN = 5.4, RISEN = 7.15, DARK = 2.5, SAIL = 56, FOLLOW = 68; // hours; then seconds from the end of the night
  let greeted = false, entered = 0, rise = 0;
  function newYear(dt) {
    const fade = pipe.post.composite.uniforms.uFade;
    entered += dt; // somebody who comes after midnight has the greeting and the sunrise too
    const t = Math.min(joya.after(), entered);
    if (t > 10 && !greeted) { greeted = true; env.setWeather('clear'); ui.newYear(); sound.hush = false; }
    if (t < 24 || rise > FOLLOW) return;
    const was = rise, at = (s) => was < s && rise >= s;
    rise += dt;
    fade.value = rise < DARK ? rise / DARK : Math.max(0, 1 - (rise - DARK) / 3);
    if (at(DARK) && director.mode === 'bell') director.setMode('dawn');
    if (rise >= DARK && !ctl.autoTime) {
      env.setHours(DAWN + (RISEN - DAWN) * Math.min(1, (rise - DARK) / (SAIL - DARK)), true);
      if (at(DARK)) env.update(0, true);
    }
    if (at(SAIL) && journey.target === 0) journey.target = journey.cruise;
    if (at(FOLLOW)) {
      ctl.autoWeather = true;
      if (director.mode === 'dawn') { director.setMode('follow'); director.first = true; }
    }
  }
  if (ctl.autoTime) env.setHours(journey.hourAt(), true);
  const wall = params.has('wallpaper') ? new Wallpaper(params, { journey, env, director, pipe, ctl }) : null;
  if (wall) document.body.classList.add('wallpaper');
  env.update(0, true);

  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  function placeCamera() {
    camPos.fromArray(params.get('cam').split(',').map(Number));
    look.fromArray((params.get('look') || '0,0,-100').split(',').map(Number));
    camera.position.copy(camPos);
    camera.lookAt(look);
  }
  if (ctl.staticCam) placeCamera();

  const resize = () => {
    pipe.resize();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------ input
  const keys = new Set();
  const app = {
    env, journey, director, ctl,
    setSeason(i) { ctl.season = ((i % 4) + 4) % 4; env.setSeason(ctl.season); },
    setHours(h) { ctl.autoTime = false; env.setHours(h); },
    setAutoTime(on) { ctl.autoTime = on; },
    setWeather(w) { ctl.autoWeather = false; env.setWeather(w); },
    setAutoWeather(on) { ctl.autoWeather = on; },
    togglePause() { journey.target = journey.target > 0 ? 0 : journey.cruise; },
    capture() { return new Promise((res) => { ctl.capture = res; }); },
    // the address of this moment: place and season always; the hour and weather only when chosen by hand, since
    // otherwise they follow from the place and a frozen hour would stop the recipient's day
    shareUrl() {
      const q = new URLSearchParams(location.search);
      for (const k of ['z', 's', 'h', 'w', 'mode', 'intro', 'joya']) q.delete(k);
      // while the bell is being counted, the moment is the bell
      if (HELD.includes(director.mode)) { q.set('joya', ''); return `${location.origin}${location.pathname}?${q}`; }
      q.set('z', String(Math.round(ctl.z)));
      q.set('s', String(ctl.season));
      if (!ctl.autoTime) q.set('h', env.hours.toFixed(1));
      if (!ctl.autoWeather) q.set('w', env.weather);
      if (director.mode === 'seat' || director.mode === 'cinema') q.set('mode', director.mode);
      return `${location.origin}${location.pathname}?${q}`;
    },
    toggleSound() {
      if (!sound.ctx) sound.start(); else sound.setOn(!sound.on);
      ctl.sound = sound.on;
    },
    async jumpTo(i) {
      if (ctl.turning) return;
      await ui.veil(true);
      journey.jump(journey.sAtZ(PLACES[i].z + 30));
      if (ctl.autoTime) env.setHours(journey.hourAt(), true);
      if (ctl.autoWeather) env.setWeather(journey.weatherAt(PLACES[i].z, ctl.season));
      env.update(0, true);
      director.first = true;
      await ui.veil(false);
    },
  };
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    keys.add(e.code);
    if (e.code === 'Space') { e.preventDefault(); app.togglePause(); }
    if (e.code === 'KeyM') app.toggleSound();
    if (e.code === 'KeyC') director.setMode({ follow: 'seat', seat: 'cinema', cinema: 'follow', photo: 'follow' }[director.mode]);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  const lampOrder = lamps.map((l, i) => i);
  const lampD = new Float32Array(lamps.length);
  function updateLamps(list, cam, on) {
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      lampD[i] = (l.x - cam.x) ** 2 + (l.z - cam.z) ** 2;
    }
    lampOrder.sort((a, b) => lampD[a] - lampD[b]);
    const P = U.uLampPos.value, Cc = U.uLampCol.value;
    for (let i = 0; i < P.length; i++) {
      const l = list[lampOrder[i]];
      if (!l || on < 0.01) { P[i].set(0, -999, 0, 1); Cc[i].set(0, 0, 0); continue; }
      const flick = 0.92 + 0.08 * Math.sin(clock.t * 9 + i * 1.7) * Math.sin(clock.t * 5.3 + i);
      P[i].set(l.x, l.y, l.z, l.r);
      Cc[i].set(l.c[0] * on * flick, l.c[1] * on * flick, l.c[2] * on * flick);
    }
  }

  // ------------------------------------------------------------ the voyage loops through the seasons
  // the scroll's page turns: paper fills the view, the next season's character inks in, and the boat sets off again at dawn
  journey.onLoopEnd = async () => {
    if (ctl.turning) return;
    ctl.turning = true;
    const next = (ctl.season + 1) % 4;
    if (joya) { ctl.autoTime = true; sound.vigil = sound.hush = false; }
    await ui.paperIn(next);
    app.setSeason(next);
    journey.reset(journey.loop + 1);
    if (ctl.autoTime) env.setHours(journey.hourAt(0), true);
    env.update(0, true);
    director.first = true;
    await ui.paperOut();
    ctl.turning = false;
  };
  journey.onPlace = (place, idx) => {
    ui.chapter(place, idx, ctl.season);
    // the temple bell tolls three times as the boat passes the village
    if (place.id === 'village') {
      for (const at of [2.5, 12, 21.5]) {
        setTimeout(() => sound.event('bell', { dist: Math.hypot(camera.position.x - SITES.belfry.x, camera.position.z - SITES.belfry.z) }), at * 1000);
      }
    }
  };
  app.onBurst = (b) => {
    const d = Math.hypot(camera.position.x - b.x, camera.position.y - b.y, camera.position.z - b.z);
    sound.event('boom', { dist: d, delay: d / 343 });
  };
  env.onStrike = () => {
    const d = 300 + Math.random() * 1300;
    sound.event('thunder', { dist: d, delay: d / 343 });
  };
  document.addEventListener('visibilitychange', () => {
    if (!sound.ctx || !ctl.sound) return;
    sound.setOn(!document.hidden);
  });
  const soundState = { seasonW: env.seasonW, season: 0, hours: 12, z: 0, night: 0, daylight: 1, rain: 0, snow: 0, wind: 0, mist: 0, speed: 0, oarPhase: 0, lake: false };

  let last = performance.now();
  const clock = { t: 0 };
  function frame(now) {
    // a wallpaper takes every second frame of a 60 Hz screen
    if (wall && now - last < 30) { requestAnimationFrame(frame); return; }
    // a frame's timestamp is when it began, which can be before the clock read at the end of a long boot: never
    // let time run backwards (eased values would overshoot their bounds)
    const dtMs = Math.max(0, Math.min(100, now - last));
    last = now;
    const dt = dtMs / 1000;
    clock.t += dt;
    U.uTime.value = clock.t;

    // steering and speed from the keyboard
    journey.steer = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    journey.thrust = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const pose = journey.update(dt);
    ctl.z = pose.z;
    boat.update(dt, clock.t, pose);
    boat.seatView(director.mode === 'seat');
    water.uniforms.uBoatInv.value.copy(boat.inv);
    water.uniforms.uOar.value.copy(boat.oarW);
    for (let i = 0; i < boat.eddies.length; i++) water.uniforms.uEddy.value[i].copy(boat.eddies[i]);
    for (let i = 0; i < boat.wake.length; i++) water.uniforms.uWake.value[i].copy(boat.wake[i]);

    // the journey sets the hour and the weather unless the viewer has taken them
    striker.userData.swing(joya ? joya.update() : 0.34);
    if (joya?.done) newYear(dt);
    if ((director.mode === 'bell' && journey.target > 0) || (HELD.includes(director.mode) && journey.thrust > 0)) director.setMode('follow');
    if (ctl.autoTime) env.setHours(journey.hourAt());
    wall?.update(dt);
    if (ctl.autoWeather) env.setWeather(journey.weatherAt(pose.z, ctl.season));
    env.update(dt);
    const lakeK = smoothstep(-1900, -2150, pose.z);
    U.uSpirit.value = env.night * (0.35 + 0.65 * lakeK);

    if (!ctl.staticCam) director.update(dt, pose);
    props.userData.update(camera);
    trees.userData.update(camera);
    grass.userData.update(camera);
    fx.update(dt, clock.t, { env, camera, onBurst: (b) => app.onBurst && app.onBurst(b) });

    sky.uniforms.uCloud.value = env.cloud;
    sky.uniforms.uCloudDark.value = env.dark;
    sky.uniforms.uSunVis.value = env.sunVis;

    // key light follows the camera so the shadow map covers what we see
    const k = U.uSunDir.value;
    sun.position.copy(camera.position).addScaledVector(k, 300);
    sun.target.position.copy(camera.position);
    sun.target.position.y = 0;
    const sc = U.uSunCol.value;
    const si = Math.max(sc.x, sc.y, sc.z);
    sun.intensity = si;
    if (si > 0) sun.color.setRGB(sc.x / si, sc.y / si, sc.z / si);
    hemi.color.setRGB(U.uAmbUp.value.x, U.uAmbUp.value.y, U.uAmbUp.value.z);
    hemi.groundColor.setRGB(U.uAmbDown.value.x, U.uAmbDown.value.y, U.uAmbDown.value.z);

    // lamps come on through dusk; feed the nearest ones to every material
    U.uLampOn.value = env.lampOn;
    updateLamps(lamps, camera.position, env.lampOn);

    const cu = pipe.post.composite.uniforms;
    cu.uExposure.value = env.exposure;
    cu.uTime.value = clock.t;
    cu.uNightK.value = env.night;
    cu.uShaftCol.value.copy(U.uFogSun.value);
    cu.uSunVeil.value = dbg.includes('noveil') ? 0 : env.sunVis * (1 - env.night) * 0.8;
    cu.uBloom.value = 0.045 + env.night * 0.05;

    camera.getWorldPosition(U.uViewPos.value);
    pipe.render(scene, camera, { water, sunDir: U.uTrueSun.value, shaftK: dbg.includes('noshaft') ? 0 : env.sunVis * (1 - env.night) * 0.55 });
    if (ctl.capture) {
      const res = ctl.capture;
      ctl.capture = null;
      // copied out in the frame it was drawn, before the drawing buffer is cleared
      ui.stamp(canvas).toBlob((b) => res(b), 'image/png');
    }
    pipe.govern(dtMs);

    if (sound.on) {
      const S = soundState;
      S.night = env.night; S.daylight = env.daylight;
      S.rain = env.w.rain; S.snow = env.w.snow; S.wind = env.w.wind;
      S.mist = Math.min(1, Math.max(0, (env.w.mist - 0.55) / 1.25));
      S.speed = pose.speed; S.oarPhase = boat.phase; S.lake = lakeK > 0.5;
      S.season = env.season; S.hours = env.hours; S.z = pose.z;
      sound.update(dt, S);
    }
    ui.update(now);
    requestAnimationFrame(frame);
  }

  window.__sf = { env, camera, pipe, scene, U, journey, director, boat, app, fx, ui, sound, terrainHeight, wall, THREE };
  await warmShaders(pipe, scene, camera);
  ui.attach(app);
  if (direct) {
    ui.skip();
  } else {
    // the world renders behind the loader so every shader is warm before the reveal; the boat waits at its mooring
    journey.target = 0;
    journey.speed = 0;
  }
  requestAnimationFrame(frame);
  // the scans at full detail stream in behind the opening and take over near the camera when they land; a phone's
  // screen gains nothing from them, so touch devices keep the quick tier (?tier=hi|lo overrides)
  const tier = params.get('tier') || (matchMedia('(pointer: coarse)').matches ? 'lo' : 'hi');
  if (tier === 'hi') {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    // the boat first: it is in every frame
    loadBoatHi(renderer)
      .then((hi) => boat.upgrade(hi, aniso))
      .catch((e) => console.warn('[sf] full-detail boat unavailable', e))
      .then(() => loadPropsHi(renderer, propSrc))
      .then((hi) => props.userData.upgrade(hi, pipe.reflection, aniso))
      .catch((e) => console.warn('[sf] full-detail props unavailable', e));
  }
  performance.mark('ready');
  if (direct) performance.mark('in');
  else {
    await ui.ready();
    performance.mark('in');
    sound.start();
    ctl.sound = true;
    if (joya) {
      sound.vigil = sound.hush = true;
      sound.bank.load('bonsho_1.mp3'); // a recording is fetched on first use, which would leave the first stroke silent
      joya.begin();
    } else journey.target = journey.cruise;
    await ui.open();
  }

}

boot().catch((e) => {
  const l = document.getElementById('load');
  if (l) l.insertAdjacentHTML('beforeend', '<div style="position:absolute;bottom:12vh;width:100%;text-align:center;padding:0 8vw;box-sizing:border-box;font:15px/1.9 serif;letter-spacing:.06em;color:#c8a">' + sorry(e) + '</div>');
});
