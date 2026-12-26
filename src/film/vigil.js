// The last night of the year, for whoever is here before the river is: a phone, a machine that can't draw it, or anybody
// in the seconds and minutes the valley takes to come down. The picture is the site's own (pipeline/film/bell.mjs), one
// held shot of thirty seconds, from a stroke of the bell to the next, and it goes round by the same clock that counts the
// strokes. The river takes over inside that shot, unseen, when it is ready; where it is not coming at all, the night goes
// on as a film to the first sun of the year.
import './film.css';
import { UI } from '../ui/ui.js';
import { Joya, STROKES } from '../journey/joya.js';

const OURS = /\.billpwchan\.art$/.test(location.hostname);
const BASE = OURS ? 'https://sakura-jp.billpwchan.art/film/' : '/film/';
const EVERY = 30, GREETING = 10, PAD = 1, wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

// `alone`: no river is on its way
export function vigil(ask, alone) {
  const joya = new Joya(ask), ui = new UI(joya), portrait = matchMedia('(orientation: portrait)');
  ui.bare();
  ui.root.classList.add('standin');
  const box = document.createElement('div');
  box.id = 'film';
  document.body.prepend(box);
  const shape = () => (portrait.matches ? 'tall' : 'wide');
  const reel = (loop) => {
    const v = document.createElement('video');
    Object.assign(v, { playsInline: true, muted: true, loop, preload: 'auto', disablePictureInPicture: true });
    for (const [k, w] of [['webkit-playsinline', ''], ['x5-playsinline', ''], ['x5-video-player-type', 'h5-page']]) v.setAttribute(k, w);
    v.addEventListener('playing', () => { if (begun && !gone) v.classList.add('on'); });
    box.append(v);
    return v;
  };
  // the smaller files where they play; every browser plays the plain one
  const src = (v, name) => {
    const plain = () => { v.onerror = null; v.src = name(''); if (begun) v.play().catch(() => {}); };
    if (v.canPlayType('video/mp4; codecs="av01.0.08M.08"') !== 'probably') return plain();
    v.onerror = plain;
    v.src = name('.av1');
  };

  let cut = null, ctx = null, on = true, begun = false, gone = false, greeted = false, last = false, ended = false, bed = null, next = 0, was = 0;
  const bell = reel(true), dawn = reel(false), sounds = {};
  dawn.classList.add('melt');
  // seconds since the last stroke; whoever comes later that night has the greeting and the sunrise from their beginning
  let late = 0;
  const after = () => joya.after() - late;
  const phase = () => (((Date.now() - joya.last) / 1000) % EVERY + EVERY) % EVERY;
  const loop = () => {
    box.style.backgroundImage = `url(/still-bell-${shape()}.webp)`; // whatever the video does, the night is there
    bell.addEventListener('loadedmetadata', () => { bell.currentTime = joya.last ? phase() : EVERY - 9; }, { once: true });
    if (cut) src(bell, (kind) => `${BASE}${shape()}-bell.${cut.v}${kind}.mp4`);
  };
  loop();
  // where the film's files were not put (a copy of the site on another host), the still holds until the river comes
  const film = fetch(`/film/bell.json?${Math.floor(Date.now() / 6e5)}`).then((r) => (r.ok ? r.json() : null)).then((c) => { cut = c; if (c) loop(); }).catch(() => {});
  const file = (f) => fetch(f).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  const files = ['night', 'stroke'].map((k) => film.then(() => cut && file(`${BASE}bell-${k}.${cut.v}.m4a`)));
  const decode = (b) => b && new Promise((ok, no) => { const p = ctx.decodeAudioData(b, ok, no); p?.catch?.(no); }).catch(() => null); // (an old Safari gives no promise)

  // the bed goes round every thirty seconds, and gives way to the morning, which doesn't
  function sound(fade = 0.6) {
    if (!ctx || gone) return;
    const t = ctx.currentTime, since = after(), dawned = since >= 0 && sounds.dawn, buf = dawned ? sounds.dawn : sounds.night;
    if (bed) { bed.g.gain.setTargetAtTime(0, t, fade / 3); bed.s.stop(t + fade * 2); bed = null; }
    if (!buf || !on || document.hidden || (dawned && since > buf.duration)) return;
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf;
    // the file is longer than its thirty seconds at both ends, so that no decoder's padding falls inside the ring
    if (!dawned) Object.assign(s, { loop: true, loopStart: PAD, loopEnd: PAD + EVERY });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + fade);
    s.connect(g).connect(ctx.destination);
    s.start(t, dawned ? since : PAD + phase());
    bed = { s, g };
  }
  // seconds to the next stroke, or Infinity when none is to come
  const toStroke = () => { const a = after(); return a >= 0 || a < -EVERY * STROKES ? Infinity : EVERY - phase(); };
  function strokes() {
    const to = toStroke();
    if (to > 0.8 || performance.now() < next || !ctx || !sounds.stroke || !on) return;
    next = performance.now() + 5000;
    const s = ctx.createBufferSource();
    s.buffer = sounds.stroke;
    s.connect(ctx.destination);
    s.start(ctx.currentTime + to);
  }
  // the picture may fall behind the clock after a stall or a sleep: it is put right only when somebody would see it
  function align(force) {
    if (gone) return;
    const v = last ? dawn : bell, want = last ? after() : phase(), off = Math.abs(v.currentTime - want);
    if (v.readyState && (force || (off > 0.6 && off < EVERY - 0.6))) v.currentTime = want;
    if (v.paused && !v.ended && !document.hidden) v.play().catch(() => {});
  }

  function fetchDawn() {
    if (dawn.src || !cut) return;
    src(dawn, (kind) => `${BASE}${shape()}-dawn.${cut.v}${kind}.mp4`);
    file(`${BASE}dawn.${cut.v}.m4a`).then((b) => ctx && decode(b)).then((b) => { sounds.dawn = b; if (after() >= 0) sound(1.5); });
  }
  function morning() {
    if (last || !cut || gone) return;
    const go = () => { if (gone || last) return; last = true; align(true); setTimeout(() => bell.pause(), 1500); };
    if (dawn.readyState > 2) go(); else { dawn.addEventListener('canplay', go, { once: true }); dawn.load(); }
    sound(1);
  }
  joya.onStroke = (n) => { ui.stroke(n); };

  function end() {
    ended = true;
    if (!alone) return;
    const e = document.createElement('div');
    e.className = 'film-end';
    e.innerHTML = '<a href="?joya=106"><b>もう一度</b><i>Once more</i></a><a href="?film"><b>四季の川へ</b><i>Sail the four seasons</i></a>';
    e.append(ui.friend('joya=106&'));
    ui.root.append(e);
    requestAnimationFrame(() => e.classList.add('in'));
  }

  function tick() {
    if (gone) return;
    const t = after(); // before the count goes up, or the stroke would be counted and not heard
    strokes();
    joya.update();
    if (t > -45) fetchDawn();
    if (t >= 0 && !last && dawn.src && !morning.asked) { morning.asked = true; morning(); }
    if (t > GREETING && !greeted) { greeted = true; ui.newYear(); }
    if (last && !ended && dawn.ended) end();
    if (performance.now() - was > 1000) { was = performance.now(); align(); }
    requestAnimationFrame(tick);
  }

  const button = document.createElement('button');
  button.className = 'film-sound';
  button.textContent = '音';
  button.setAttribute('aria-label', 'Sound');
  button.addEventListener('click', () => { on = !on; button.classList.toggle('off', !on); button.setAttribute('aria-pressed', String(on)); if (on) ctx?.resume(); sound(); });
  document.addEventListener('visibilitychange', () => { if (!gone && begun) { if (!document.hidden) ctx?.resume?.(); sound(); align(true); } });
  portrait.addEventListener('change', () => { if (gone) return; loop(); if (dawn.src) { dawn.removeAttribute('src'); fetchDawn(); morning.asked = last = false; } if (begun) bell.play().catch(() => {}); });
  if (alone) {
    const live = document.createElement('a');
    live.href = `?joya=${encodeURIComponent(ask ?? '')}&live`;
    live.innerHTML = '<b>3D で乗る</b> Sail it live, 46 MB';
    ui.loader.querySelector('.src').prepend(live);
  }

  // in the hand's own click, or a phone would refuse the sound
  ui.go.addEventListener('click', () => unlock(), { once: true });
  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (ctx || !AC) return;
    try { navigator.audioSession.type = 'playback'; } catch { /* only an iPhone has it: there the ringer's switch would silence the bell */ }
    try { ctx = new AC({ latencyHint: 'playback', sampleRate: 44100 }); } catch { ctx = new AC(); }
    ctx.resume?.();
    bell.play().catch(() => {});
    Promise.all(files.map((f) => f.then(decode))).then(([night, stroke]) => { Object.assign(sounds, { night, stroke }); if (begun) sound(1.5); });
  }
  const entered = (async () => {
    ui.progress(1);
    const still = document.querySelector('#load img');
    if (still && !still.complete) await Promise.race([new Promise((r) => { still.onload = () => { still.className = 'on'; r(); }; }), wait(4)]);
    performance.mark('ready');
    await ui.ready();
    unlock();
    joya.begin();
    late = Math.max(0, joya.after());
    begun = true;
    performance.mark('in');
    sound(1.5);
    align(true);
    if (after() >= 0) film.then(fetchDawn); // somebody late has the greeting and the sunrise too
    if (alone) ui.root.append(button);
    tick();
    ui.open();
  })();

  return {
    joya, ui, entered,
    head: Promise.race([wait(3), film.then(() => cut ? new Promise(() => {}) : null), new Promise((r) => { for (const e of ['canplay', 'error']) bell.addEventListener(e, r, { once: true }); })]),
    get ctx() { return ctx; },
    get sound() { return on; },
    get gone() { return gone; },
    // the river isn't coming after all
    stay() { if (alone || gone) return; alone = true; if (begun) ui.root.append(button); else entered.then(() => ui.root.append(button)); if (ended) end(); },
    // the river is ready: it comes up inside the same shot, clear of a stroke, or after the sunrise has been seen to its end
    async handOver(river) {
      await entered;
      while (after() < 0 && (toStroke() < 4 || phase() < 0.5)) await wait(0.2);
      const night = after() < 0;
      if (!night) while (cut && !ended) await wait(0.25);
      const dark = () => {
        gone = true;
        button.remove();
        river(night);
        ui.root.classList.remove('standin');
        if (bed) { const t = ctx.currentTime; bed.g.gain.setTargetAtTime(0, t, 1); bed.s.stop(t + 6); }
      };
      if (night) { dark(); box.classList.add('gone'); await wait(2.4); box.remove(); } else await ui.cut(() => { dark(); box.remove(); });
      return true; // taken: nobody has to be let in again
    },
  };
}
