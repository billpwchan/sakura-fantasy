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
import { door } from './door.js';
import { HERE, ROOT } from './joya/here.js';
import { Year } from './journey/year.js';
import { Tides, YEAR_START } from './journey/tides.js';
import { Mirror } from './journey/mirror.js';
import { Reel } from './journey/reel.js';
import { SHOTS } from './journey/shots.js';
import { Musubi } from './journey/musubi.js';
import { Touch } from './journey/touch.js';
import { createToro } from './world/toro.js';
import { createShades } from './world/shades.js';
import { createAngler } from './world/angler.js';
import { Wallpaper } from './journey/wallpaper.js';

const params = new URLSearchParams(window.SCENE ?? location.search); // the packaged wallpaper has no address of its own
const dbg = params.get('dbg') || '';
// any scene set in the URL goes straight in, without the loader and the opening; a campaign tag (ref, utm_*) is not a
// scene, and a visitor arriving through one should get the opening and its sound like anyone else
const named = [...params.keys()].some((k) => !['ref', 'intro', 'joya', 'year', 'live', 'film'].includes(k) && !k.startsWith('utm_'));
const direct = named && !params.has('intro');
// the last night of the year opens on the temple bell, unless the address asks for another scene
const first = door.first; // already let in, on the film of that night
const joya = first ? first.joya : !direct && (params.has('joya') || lastStroke()) ? new Joya(params.get('joya')) : null;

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
    pipe.reflection.render(renderer, scene, camera, passes[0] & ~(1 << LAYER_NOREFL), pipe.reflection.other);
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
  const canvas = document.getElementById('c');
  const pipe = new Pipeline(canvas);
  const renderer = pipe.renderer;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.2, 6000);

  const ui = first?.ui ?? new UI(joya);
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
  pipe.reflection.skip.push(...trees.userData.reflSkip);
  const grass = createGrass(world.grass, ftex);
  scene.add(grass);
  const arch = createArchitecture(tex);
  scene.add(arch);
  const props = createProps(propSrc, tex);
  scene.add(props);
  pipe.reflection.skip.push(...props.userData.reflSkip);
  const waterfall = createWaterfall(tex);
  scene.add(waterfall);
  const lamps = arch.userData.lamps;
  const sacredTree = createSacredTree(tex, ftex, ISLAND.x, terrainHeight(ISLAND.x, ISLAND.z), ISLAND.z);
  scene.add(sacredTree);
  lamps.push(sacredTree.userData.knots.lamp);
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

  scene.add(createShades(renderer, { root: figSrc.passenger, head: figSrc.passenger.getObjectByName('head') }, arch.userData.shoji));
  const angler = createAngler(tex, figSrc.boatman, lamps);
  scene.add(angler.root);
  const boat = createBoat(tex, boatSrc, figSrc);
  scene.add(boat.root);
  lamps.push(boat.lamp);
  const toro = createToro(lamps);
  scene.add(toro.mesh);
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
    // the first voyage runs through a whole year; the ones after it, and any address that names a season, keep to one
    year: params.has('year') || (!named && !joya),
    seasonHeld: false,
  };
  const year = new Year(journey);
  env.setSeason(ctl.season);
  if (params.has('h')) env.setHours(parseFloat(params.get('h')), true);
  if (params.has('w')) env.setWeather(params.get('w'));
  if (params.has('z')) journey.s = journey.sAtZ(parseFloat(params.get('z')));
  if (params.has('mode')) director.setMode(params.get('mode'));
  if (journey.s > journey.landS) ctl.year = false; // beyond the landing the year is over
  if (ctl.year) {
    if (!params.has('z')) journey.jump(year.s0);
    if (params.has('s')) ctl.seasonHeld = true;
    year.begin(params.has('z') ? parseFloat(params.get('z')) : YEAR_START);
  }
  const strike = (n) => {
    sound.event('bell', { dist: 60, which: 1 });
    ui.stroke(n);
  };
  if (joya) {
    // moored off the temple, late on a night of light snow
    ctl.season = 3; ctl.autoTime = false; ctl.autoWeather = false;
    env.setSeason(3); env.setHours(23.4, true); env.setWeather('snow');
    journey.jump(journey.sAtZ(SITES.belfry.z));
    journey.placeIdx = journey.placeAt(SITES.belfry.z);
    director.bell = SITES.belfry;
    director.setMode('bell');
    if (!first) joya.onStroke = strike;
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
    if (at(SAIL + 5)) ui.farewell(false);
    if (at(FOLLOW)) {
      ctl.autoWeather = true;
      if (director.mode === 'dawn') { director.setMode('follow'); director.first = true; }
    }
  }
  // for somebody who has seen the night and the sunrise on film: the boat has just set off
  function setOff() {
    greeted = true; rise = FOLLOW - 1e-3;
    env.setWeather('clear'); env.setHours(RISEN, true); env.update(0, true);
    journey.target = journey.speed = journey.cruise;
    journey.jump(journey.s + (FOLLOW - SAIL) * 3);
    ui.farewell(false);
  }
  // the hour, season and weather of wherever the boat is
  const hourHere = () => (ctl.year ? year.hours(journey.s) : journey.hourAt());
  const weatherHere = (z) => (ctl.year && !ctl.seasonHeld ? year.weather(z) : journey.weatherAt(z, ctl.season));
  function follow(z, snap = false) {
    if (ctl.year && !ctl.seasonHeld) { if (snap) tides.begin(z); ctl.season = env.season; }
    if (ctl.autoTime) env.setHours(hourHere(), snap);
    if (ctl.autoWeather) env.setWeather(weatherHere(z));
  }
  const mirror = new Mirror({ env, sky: sky.uniforms, sun, hemi, water: water.uniforms, open: sacredTree.userData.open });
  const tides = new Tides({ env, mirror, boat, sound });
  const musubi = new Musubi({ journey, director, env, ctl, tree: sacredTree, boat, sound, ui, fx, mirror, tides });
  // the slips other people have tied hang there too. A tie is counted as a visit is: a line that says one was tied
  if (/\.billpwchan\.art$/.test(location.hostname)) {
    fetch(`/ties.json?${Math.floor(Date.now() / 3e5)}`).then((r) => (r.ok ? r.json() : { n: 0 })).then(({ n }) => musubi.count(n)).catch(() => {});
    if (!navigator.webdriver) musubi.onTie = () => navigator.sendBeacon?.('/visit?e=tie');
  }
  const reel = new Reel({
    journey, director, camera, pace: 1,
    hold: () => pipe.hold(),
    arrive: (z) => { follow(z, true); env.update(0, true); },
  });
  reel.busy = () => musubi.state > 0;
  musubi.reel = reel;
  // the year opens on blossom and nothing else, as if the eye were turned up into a tree; then a drop falls, and it was
  // the river all along
  const still = water.uniforms.uStill.value, DROP = 3;
  const opening = (dt) => {
    const t = reel.shot?.id === 'mirror' ? reel.t : 99;
    still.w = Math.max(1 - smoothstep(6.5, 10, t), still.w - dt); // (a hand may take the camera away in the middle of it)
    if (t < DROP || still.w <= 0) { still.z = 0; return; }
    if (!still.z) {
      const e = camera.matrixWorld.elements, k = camera.position.y / Math.max(0.05, e[9]); // where the middle of the picture meets the water
      still.x = camera.position.x - e[8] * k; still.y = camera.position.z - e[10] * k;
      sound.event('drop', { dist: 3, pan: 0, n: koto++ });
    }
    still.z = 0.02 + 1.35 * (t - DROP) ** 1.3;
  };
  musubi.hold = () => pipe.hold();
  // the last shot of the river goes over to the island, with the boat on its last few lengths
  reel.last = () => { reel.stop(); pipe.hold(); journey.jump(journey.landS - 20); journey.speed = 3; journey.update(0); year.begin(journey.pose.z); follow(journey.pose.z, true); if (ctl.autoTime) env.setHours(5.2, true); env.update(0, true); musubi.arrive(); };
  if (!ctl.year || ctl.seasonHeld) tides.end(ctl.season);
  if (ctl.year) {
    if (params.has('z') || params.has('mode') || params.has('cam')) follow(journey.sample(journey.s, {}).z, true);
    else reel.begin(YEAR_START);
  }
  else if (ctl.autoTime) env.setHours(journey.hourAt(), true);
  const wall = params.has('wallpaper') ? new Wallpaper(params, { journey, env, director, pipe, ctl, sound, trees, placed: world.trees }) : null;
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
    film: () => ctl.year && reel.live,
    setSeason(i) { ctl.season = ((i % 4) + 4) % 4; ctl.seasonHeld = true; tides.end(ctl.season); env.setSeason(ctl.season); musubi.water(); },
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
      for (const k of ['z', 's', 'h', 'w', 'mode', 'intro', 'joya', 'year']) q.delete(k);
      // while the bell is being counted, the moment is the bell
      // (and on the page of that night the address stays the letter it is until the note and the ways out have gone)
      if (HERE && ui.bye?.isConnected !== false) return `${location.origin}${location.pathname}${location.hash}`;
      if (HELD.includes(director.mode)) { q.set('joya', ''); return `${location.origin}${location.pathname}?${q}`; }
      q.set('z', String(Math.round(ctl.z)));
      const over = musubi.state >= 3; // once the slip is tied it is spring, and an ordinary voyage
      if (ctl.year && !over) q.set('year', '1');
      if (!ctl.year || over || ctl.seasonHeld) q.set('s', String(musubi.state === 3 ? 0 : ctl.season));
      if (!ctl.autoTime) q.set('h', env.hours.toFixed(1));
      if (!ctl.autoWeather) q.set('w', env.weather);
      if (director.mode === 'seat' || director.mode === 'cinema') q.set('mode', director.mode);
      return `${location.origin}${HERE ? '/' : location.pathname}?${q}`; // (the page of the last night is only that)
    },
    toggleSound() {
      if (!sound.ctx) sound.start(); else sound.setOn(!sound.on);
      ctl.sound = sound.on;
    },
    async jumpTo(i) {
      if (ctl.turning) return;
      await ui.veil(true);
      journey.jump(journey.sAtZ(PLACES[i].z + 30));
      musubi.reset();
      if (ctl.year) {
        year.begin(PLACES[i].z + 30);
        journey.target = journey.cruise;
        reel.begin(PLACES[i].z + 30);
      } else {
        follow(PLACES[i].z, true);
        env.update(0, true);
        director.first = true;
      }
      await ui.veil(false);
    },
  };
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    keys.add(e.code);
    if (e.code === 'Space') { e.preventDefault(); app.togglePause(); }
    if (e.code === 'KeyM') app.toggleSound();
    if (e.code === 'KeyC') director.setMode({ follow: 'seat', seat: 'cinema', cinema: 'follow', photo: 'follow', shot: reel.on ? 'follow' : 'shot' }[director.mode] || director.mode);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  let touched = 0;
  let koto = 0; // the strings answer the hand one after another
  const seasonOf = () => { const w = env.seasonW; return [w.x, w.y, w.z, w.w].indexOf(Math.max(w.x, w.y, w.z, w.w)); };
  const touch = new Touch({
    camera, canvas, trees: world.trees,
    onWater(x, z, d) {
      U.uTouch.value[touched].set(x, z, clock.t, Math.min(1.4, 0.8 + d * 0.012));
      touched = (touched + 1) % U.uTouch.value.length;
      sound.event('drop', { dist: d, pan: Math.max(-0.8, Math.min(0.8, (x - camera.position.x) / 30)), n: koto++ });
      tides.touch(x, z);
    },
    onTree(tree, at, d) {
      const s = seasonOf(), leafy = tree.k === 'sakura' || tree.k === 'maple' || tree.k === 'broad';
      const kind = env.snowGround > 0.4 ? 2 : s === 0 && tree.k === 'sakura' ? 0 : s === 2 && leafy ? 1 : 3;
      U.uJolt.value.set(tree.x, tree.z, clock.t, 1);
      fx.shake(clock.t, at, tree.r * 0.55, kind, kind === 0 ? 1 : kind === 3 ? 0.16 : kind === 1 ? 0.6 : 1);
      sound.event('shake', { dist: d, snow: kind === 2 });
    },
    onBell(d) { if (!joya || joya.done) sound.event('bell', { dist: d, which: 0 }); }, // on the last night only the hour strikes it, or the 108 would not come out
  });

  // spring lets go of its blossom and autumn of its leaves, from the very trees the next season reaches
  tides.onRise = (season, x, z, dur) => { if (season === 0 || season === 2) fx.shed(touch.trees, season === 0 ? 'sakura' : 'maple', x, z, dur); };

  const lampOrder = lamps.map((l, i) => i);
  const lampD = new Float32Array(lamps.length);
  function updateLamps(list, cam, on, Cc = U.uLampCol.value) {
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      lampD[i] = (l.x - cam.x) ** 2 + (l.z - cam.z) ** 2;
    }
    lampOrder.sort((a, b) => lampD[a] - lampD[b]);
    const P = U.uLampPos.value;
    for (let i = 0; i < P.length; i++) {
      const l = list[lampOrder[i]];
      if (!l) P[i].set(0, -999, 0, 1);
      if (!l || on < 0.01) { Cc[i].set(0, 0, 0); continue; }
      const flick = 0.92 + 0.08 * Math.sin(clock.t * 9 + i * 1.7) * Math.sin(clock.t * 5.3 + i);
      P[i].set(l.x, l.y, l.z, l.r);
      Cc[i].set(l.c[0] * on * flick, l.c[1] * on * flick, l.c[2] * on * flick);
    }
  }

  // The sun (or the moon) lays a path on the water only where it has cleared the hills and the woods on them. Judged a
  // little way down that path, some of it each frame; the river's other season has a sun of its own
  const eye = new THREE.Vector3(), paths = [{ of: U, out: water.uniforms.uGlare }, { of: mirror.u, out: water.uniforms.uGlareB }];
  for (const p of paths) Object.assign(p, { k: 0, m: -1, want: 1, at: 1, first: true });
  function glare(dt) {
    for (const p of paths) {
      const L = p.of.uSunDir.value, flat = Math.hypot(L.x, L.z) || 1, dx = L.x / flat, dz = L.z / flat;
      if (p.k === 0) { eye.copy(camera.position); p.m = -1; }
      for (let i = 0; i < (p.first ? 48 : 6) && p.k < 48; i++, p.k++) {
        const d = 14 + 9 * p.k + 0.35 * p.k * p.k, x = eye.x + dx * d, z = eye.z + dz * d, h = terrainHeight(x, z);
        p.m = Math.max(p.m, (h + (h > 1.5 ? 6 : 0)) / (d - 10));
      }
      if (p.k >= 48) { p.k = 0; p.want = smoothstep(-0.012, 0.02, L.y / flat - p.m); if (p.first) p.at = p.want; p.first = false; }
      p.at += (p.want - p.at) * (1 - Math.exp(-dt * 2.2));
      p.out.value.set(L.x, L.y, L.z, p.at * (1 - 0.62 * env.gold)); // (a sun held golden for the end is that much too strong)
    }
    water.uniforms.uGlareCol.value.copy(mirror.u.uSunCol.value);
  }

  // ------------------------------------------------------------ the voyage loops through the seasons
  // the scroll's page turns: paper fills the view, the next season's character inks in, and the boat sets off again at dawn
  journey.onLoopEnd = async () => {
    if (ctl.turning) return;
    ctl.turning = true;
    const next = ctl.year ? 0 : (ctl.season + 1) % 4; // after the year, a slow voyage for each season
    if (joya) { ctl.autoTime = true; sound.vigil = sound.hush = false; }
    await ui.paperIn(next);
    app.setSeason(next);
    ctl.year = ctl.seasonHeld = false;
    tides.end(next);
    musubi.reset();
    journey.reset(journey.loop + 1);
    if (ctl.autoTime) env.setHours(journey.hourAt(0), true);
    env.update(0, true);
    director.first = true;
    await ui.paperOut();
    ctl.turning = false;
  };
  year.onPassage = (season) => { if (!ctl.seasonHeld) ui.passage(season); };
  let tolled = -1e6;
  journey.onPlace = (place, idx) => {
    if (!ctl.year || ctl.seasonHeld) ui.chapter(place, idx, ctl.season);
    // the temple bell tolls three times as the boat passes the village
    if (place.id === 'village' && performance.now() - tolled > 6e4) { // (two shots of the film are set there)
      tolled = performance.now();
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
  const soundState = { seasonW: env.seasonW, season: 0, hours: 12, z: 0, night: 0, daylight: 1, rain: 0, snow: 0, wind: 0, mist: 0, speed: 0, oarPhase: 0, lake: false, fall: 1e4, fallPan: 0 };
  const fallAt = waterfall.userData.base, right = new THREE.Vector3();

  let last = performance.now(), over = false, rest = false;
  let next = 0; // one loop, whoever asks for its next turn
  const again = () => { cancelAnimationFrame(next); next = requestAnimationFrame(frame); };
  const wake = () => { if (!rest) return; rest = false; last = performance.now(); again(); };
  const clock = { t: 0 };
  function frame(now) {
    if (over) return;
    // behind a film a frame now and then is enough: what has come down goes to the graphics card, and the film runs smoothly
    if (rest && now - last < 600) { setTimeout(() => { if (rest) again(); }, 100); return; }
    // a wallpaper takes every second frame of a 60 Hz screen, unless it was asked for more
    if (wall && now - last < wall.gap) { again(); return; }
    // a frame's timestamp is when it began, which can be before the clock read at the end of a long boot: never
    // let time run backwards (eased values would overshoot their bounds)
    const dtMs = Math.max(0, Math.min(100, now - last));
    last = now;
    const dt = dtMs / 1000;
    clock.t += dt;
    U.uTime.value = clock.t;

    // steering and speed from the keyboard
    const free = !ui.root.classList.contains('pre'); // not from behind the loader
    journey.steer = !free ? 0 : (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    journey.thrust = !free ? 0 : (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    if (ctl.year) {
      // whoever steers has the camera too, and keeps it until some time after the last stroke
      if (journey.steer || journey.thrust) { director.idle = 0; if (reel.on && director.mode === 'shot') director.release(); }
      journey.cruise = reel.on ? reel.pace : year.speed(journey.s);
      if (journey.target > 0 && musubi.state < 3) journey.target = journey.cruise;
    } else journey.cruise = 4.6;
    const pose = journey.update(dt);
    ctl.z = pose.z;
    boat.update(dt, clock.t, pose, director.mode === 'seat' ? null : camera.position);
    boat.seatView(director.mode === 'seat');
    water.uniforms.uBoatInv.value.copy(boat.inv);
    water.uniforms.uOar.value.copy(boat.oarW);
    for (let i = 0; i < boat.eddies.length; i++) water.uniforms.uEddy.value[i].copy(boat.eddies[i]);
    for (let i = 0; i < boat.wake.length; i++) water.uniforms.uWake.value[i].copy(boat.wake[i]);

    // the journey sets the hour and the weather unless the viewer has taken them
    striker.userData.swing(joya ? joya.update() : 0.34);
    if (joya?.done && (!first || first.gone)) newYear(dt);
    if ((director.mode === 'bell' && journey.target > 0) || (HELD.includes(director.mode) && journey.thrust > 0)) director.setMode('follow');
    if (!musubi.update(dt, pose)) follow(pose.z);
    if (ctl.year && !ctl.seasonHeld && musubi.state < 3) tides.update(dt, pose);
    if (ctl.year) {
      const was = reel.on;
      reel.update(dt);
      opening(dt);
      if (was && !reel.on && director.mode !== 'shot' && musubi.state === 0) ui.keys();
    }
    ui.invite(ctl.year && reel.on && !wall && journey.target > 0 && director.mode === 'shot' && tides.asks(pose.z));
    glare(dt);
    wall?.update(dt);
    if (ctl.year && !ctl.turning && journey.target > 0) year.read(pose.z);
    director.guide = wall ? null : ctl.year && musubi.state < 4 ? year.camera(journey.s, camera.aspect < 1) : journey.s > journey.landS - 40 ? musubi.orbit(journey.s) : null;
    env.update(dt);
    const lakeK = smoothstep(-1900, -2150, pose.z);
    U.uSpirit.value = env.night * (0.35 + 0.65 * lakeK);

    if (!ctl.staticCam) director.update(dt, pose);
    props.userData.update(camera);
    trees.userData.update(camera, pipe.detail);
    sacredTree.userData.knots.group.visible = camera.position.distanceToSquared(sacredTree.userData.knots.at) < 360000;
    grass.userData.update(camera);
    angler.update(clock.t, pose);
    // lanterns on the water: down the river on summer nights; round the island, whenever a single season is sailed
    toro.update(dt, clock.t, camera, pose, smoothstep(0.55, 0.85, env.seasonW.y) * smoothstep(0.3, 0.7, env.night) * (pose.z < -560 && pose.z > -1300 ? 1 : 0),
      ctl.year ? 0 : smoothstep(0.45, 0.8, U.uSpirit.value), env.lampOn);
    fx.update(dt, clock.t, { env, camera, boat: pose, year: ctl.year, turning: tides.turning, onBurst: (b) => app.onBurst && app.onBurst(b) });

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
    mirror.spare = !pipe.lockScale;
    mirror.update(dt, (on, colours) => updateLamps(lamps, camera.position, on, colours));

    const cu = pipe.post.composite.uniforms;
    cu.uExposure.value = env.exposure;
    cu.uTime.value = clock.t;
    cu.uNightK.value = env.night;
    cu.uShaftCol.value.copy(U.uFogSun.value);
    cu.uSunVeil.value = dbg.includes('noveil') ? 0 : env.sunVis * env.gate * (1 - env.night) * 0.8;
    cu.uBloom.value = 0.045 + env.night * 0.05;

    camera.getWorldPosition(U.uViewPos.value);
    pipe.render(scene, camera, { water, mirror, dt, sunDir: U.uTrueSun.value, shaftK: dbg.includes('noshaft') ? 0 : env.sunVis * env.gate * (1 - env.night) * 0.55 });
    if (ctl.capture) {
      const res = ctl.capture;
      ctl.capture = null;
      // copied out in the frame it was drawn, before the drawing buffer is cleared
      ui.stamp(canvas).toBlob((b) => res(b), 'image/png');
    }
    if (!rest) pipe.govern(dtMs);

    if (sound.on) {
      const S = soundState;
      S.night = env.night; S.daylight = env.daylight;
      S.rain = env.w.rain; S.snow = env.w.snow; S.wind = env.w.wind;
      S.mist = Math.min(1, Math.max(0, (env.w.mist - 0.55) / 1.25));
      S.speed = pose.speed; S.oarPhase = boat.phase; S.lake = lakeK > 0.5;
      S.fall = camera.position.distanceTo(fallAt);
      S.fallPan = right.setFromMatrixColumn(camera.matrixWorld, 0).dot(fallAt) - right.dot(camera.position);
      S.fallPan /= S.fall + 1;
      S.season = env.season; S.hours = env.hours; S.z = pose.z;
      sound.update(dt, S);
    }
    ui.update(now);
    again();
  }

  window.__sf = { SHOTS, year, tides, mirror, reel, musubi, env, camera, pipe, scene, U, journey, director, boat, app, fx, ui, sound, terrainHeight, wall, THREE };
  performance.mark('down');
  await warmShaders(pipe, scene, camera);
  performance.mark('built');
  if (!first) ui.attach(app);
  if (direct) {
    ui.skip();
  } else {
    // the world renders behind the loader so every shader is warm before the reveal; the boat waits at its mooring
    journey.target = 0;
    journey.speed = 0;
  }
  again();
  if (!document.hidden) {
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
    const relist = () => { for (let i = 0; i < 6; i++) trees.userData.update(camera, pipe.detail); };
    pipe.gauge(relist);
    if (first && !params.has('live')) for (let k = 0; k < 2 && pipe.slow; k++) { rest = true; await new Promise((r) => setTimeout(r, 2500)); pipe.stillSlow(relist); }
  }
  if (first) {
    if (pipe.slow && !params.has('live')) { // the film runs smoothly anywhere: here it is the better river, to its end
      over = true;
      const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
      window.__gpu = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '';
      performance.mark('slow');
      canvas.remove();
      renderer.dispose();
      renderer.forceContextLoss();
      first.stay();
      return;
    }
    ui.attach(app);
    rest = true;
  }
  // the scans at full detail stream in behind the opening and take over near the camera when they land; a phone's
  // screen gains nothing from them, so touch devices keep the quick tier (?tier=hi|lo overrides)
  const tier = params.get('tier') || (matchMedia('(pointer: coarse)').matches ? 'lo' : 'hi');
  if (tier === 'hi' && pipe.thrift === 1) {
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
  if (direct) { performance.mark('in'); performance.mark('live'); }
  else if (first) {
    if (joya) await fetch(`${ROOT}assets/audio/bonsho_1.mp3`).then((r) => r.arrayBuffer()).catch(() => {}); // the next stroke is the river's own
    const taken = await first.handOver((at) => {
      wake();
      performance.mark('live');
      sound.start(first.ctx);
      ctl.sound = first.sound;
      if (!first.sound) sound.setOn(false);
      if (!joya) { // the film is at a cut, and shot `at` comes next
        year.begin(SHOTS[at].z);
        still.w = 0;
        journey.target = journey.cruise;
        reel.play(at, false);
      } else if (at) { // it is still night
        joya.onStroke = strike;
        sound.vigil = sound.hush = true;
        sound.bank.load('bonsho_1.mp3');
      } else setOff();
    });
    if (taken) ui.keys(); else await setSail();
  } else await setSail();

  async function setSail() {
    await ui.ready();
    wake();
    performance.mark('in');
    performance.mark('live');
    sound.start(first?.ctx);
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
  if (first) { console.error(e); performance.mark('failed', { detail: e.message }); first.stay(); return; }
  const l = document.getElementById('load');
  if (l) l.insertAdjacentHTML('beforeend', '<div style="position:absolute;bottom:12vh;width:100%;text-align:center;padding:0 8vw;box-sizing:border-box;font:15px/1.9 serif;letter-spacing:.06em;color:#c8a">' + sorry(e) + '</div>');
});
