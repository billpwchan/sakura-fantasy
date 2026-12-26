// The year as a film, for a phone or a machine that can't sail the river live. The picture and the sound were shot from
// the site itself (pipeline/film); the title, the season cards and the poem slip are the site's own, and a slip tied
// here is a slip tied. Two reels: the voyage, whose last seconds are the snow falling while the slip waits, and what
// follows the knot. /film/cut.json has the times.
// It also stands in for the river while that is on its way: whoever sets sail before the valley is down is in the film at
// once, and at one of its cuts the river, which knows the same shots, takes the next one over.
import './film.css';
import { UI } from '../ui/ui.js';
import { MIKUJI, drawSlip } from '../journey/mikuji.js';
import { SHOTS } from '../journey/shots.js';
import { RETURN } from '../journey/haiku.js';

const OURS = /\.billpwchan\.art$/.test(location.hostname);
// films go by the straight line: the edge in front of the site is for pages and pictures
const BASE = OURS ? 'https://sakura-jp.billpwchan.art/film/' : '/film/';

const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
// the first seconds of a film are here: the river's 46 MB leave the line to them, or whoever sets sail would wait for both
export const head = (v) => Promise.race([wait(3), new Promise((r) => { if (v.readyState > 2) r(); v.addEventListener('canplay', r, { once: true }); v.addEventListener('error', r, { once: true }); })]);

// `alone`: no river is on its way
export function film(cut, alone = true) {
  if (alone) window.__line = 'film';
  const ui = new UI();
  ui.bare();
  if (alone) document.getElementById('c').remove(); else ui.root.classList.add('standin');
  const portrait = matchMedia('(orientation: portrait)');
  const box = document.createElement('div');
  box.id = 'film';
  document.body.prepend(box);
  const reel = (name) => {
    const v = document.createElement('video');
    v.playsInline = true;
    v.preload = name === 'year' ? 'auto' : 'none';
    v.disablePictureInPicture = true;
    // the browsers inside WeChat and QQ otherwise take a video over into a player of their own
    for (const [k, w] of [['webkit-playsinline', ''], ['x5-playsinline', ''], ['x5-video-player-type', 'h5-page']]) v.setAttribute(k, w);
    box.append(v);
    return { v, name };
  };
  // the same reel from another file, taken up where it had got to
  const src = (r, at = r.v.currentTime || r.at || 0) => {
    const { v, name } = r, on = !v.paused;
    r.to = at;
    // the smaller files where they play; every browser plays the plain one
    r.ways ??= [['.av1', 'av01.0.08M.08'], ['.hevc', 'hvc1.1.6.L120.90']].filter(([, c]) => v.canPlayType(`video/mp4; codecs="${c}"`) === 'probably').map(([w]) => w);
    v.src = `${BASE}${portrait.matches ? 'tall' : 'wide'}-${name}.${cut.v}${r.ways[0] ?? ''}.mp4`;
    if (on) play(v);
  };
  const a = reel('year'), b = reel('spring');
  for (const r of [a, b]) r.v.addEventListener('loadedmetadata', () => { if (r.to) r.v.currentTime = r.to; r.to = 0; });
  src(a);
  // turned on its side the picture is the other film: the mist covers the change
  portrait.addEventListener('change', () => {
    if (showing.v.currentTime) {
      ui.mist.classList.add('on');
      const clear = () => ui.mist.classList.remove('on');
      showing.v.addEventListener('playing', clear, { once: true });
      setTimeout(clear, 5000);
    }
    if (a.v.src) src(a);
    if (b.v.src) src(b);
  });

  // someone who would rather have the river
  const live = document.createElement('a');
  live.href = '?live';
  live.innerHTML = '<b>3D で乗る</b> Sail it live, 46 MB';
  if (alone) ui.loader.querySelector('.src').prepend(live);

  const sound = document.createElement('button');
  sound.className = 'film-sound';
  sound.textContent = '音';
  sound.setAttribute('aria-label', 'Sound');
  let muted = false, ctx = null, gone = false;
  const mute = (m) => { muted = m; a.v.muted = b.v.muted = m; sound.classList.toggle('off', m); sound.setAttribute('aria-pressed', String(!m)); };
  mute(false);
  sound.addEventListener('click', () => mute(!showing.v.muted));

  // a call, an unplugged headphone or the phone itself may stop the film; a touch anywhere takes it up again
  const held = document.createElement('button');
  held.className = 'film-held';
  held.innerHTML = '<b>触れて続ける</b><i>Tap to go on</i>';
  const halted = () => started && !ended && showing.v.paused && !showing.v.ended && !document.hidden;
  const go = () => { if (halted()) play(showing.v); };
  held.addEventListener('click', go);
  box.addEventListener('click', go);

  // a hand that wants the oar before the river is here is told so
  const soon = document.createElement('div');
  soon.className = 'film-soon';
  soon.innerHTML = '<b>舵はまもなく</b><i>The oar is yours in a moment</i>';
  let told = 0;
  const wants = (e) => { if (alone || gone || !started || (e.type === 'keydown' && !/^(Arrow|Key[WASD]$)/.test(e.code))) return; soon.classList.add('in'); clearTimeout(told); told = setTimeout(() => soon.classList.remove('in'), 3500); };
  if (!alone) for (const k of ['pointerdown', 'keydown']) addEventListener(k, wants);

  let before = 0, showing = a, tied = false, drawn = false, card = 0, ended = false, started = false, still = 0;
  if (OURS) fetch(`/ties.json?${Math.floor(Date.now() / 3e5)}`).then((r) => (r.ok ? r.json() : { n: 0 })).then(({ n }) => { before = n; }).catch(() => {});

  // refused its sound, the film goes on without; any other refusal (a new source, a hidden page) is not about the sound
  function play(v) {
    return v.play().catch((e) => { if (e.name === 'NotAllowedError' && !v.muted) { mute(true); return v.play().catch(() => {}); } });
  }
  const show = (r) => { showing = r; for (const x of [a, b]) x.v.classList.toggle('on', x === r); };

  function tie(byHand) {
    if (tied) return;
    tied = true;
    ui.slip(null);
    if (byHand && OURS && !navigator.webdriver) navigator.sendBeacon?.('/visit?e=tie');
    if (!b.v.src) src(b);
    play(b.v); // in the hand's own click, or a phone would keep it silent
    b.byHand = byHand;
  }

  // the snow goes on falling until spring is ready to be seen
  b.v.addEventListener('playing', () => { if (tied && showing === a) ui.cut(() => { show(b); a.v.pause(); }); });
  b.v.addEventListener('ended', () => { if (tied) end(); });

  function end() {
    if (ended) return;
    ended = true;
    ui.slip(null);
    ui.root.querySelector('.spring')?.classList.add('out');
    const e = document.createElement('div');
    e.className = 'film-end';
    e.innerHTML = '<button><b>もう一度</b><i>Once more</i></button><a href="?live"><b>3D で乗る</b><i>Sail it live, 46 MB</i></a>';
    e.querySelector('button').addEventListener('click', () => {
      e.remove();
      tied = drawn = ended = b.sprung = b.said = false; card = 0;
      for (const r of [a, b]) {
        r.v.pause();
        r.at = r.to = 0;
        if (r.v.error) src(r, 0); else r.v.currentTime = 0;
      }
      play(a.v);
      ui.cut(() => show(a));
    });
    e.append(ui.friend(), ...ui.eve());
    ui.root.append(e);
    requestAnimationFrame(() => e.classList.add('in'));
  }

  function tick() {
    const t = showing.v.currentTime;
    if (t) showing.at = t; // where it had got to, should the source change before it is there again
    if (gone) return;
    if (showing === a) {
      if (card < cut.cards.length && t >= cut.cards[card]) ui.passage(card++);
      if (alone && b.v.preload !== 'auto' && t > cut.slip - 45) { if (!b.v.src) src(b); b.v.preload = 'auto'; }
      if (!drawn && t >= cut.slip) { drawn = true; const n = drawSlip(); ui.slip(MIKUJI[n], n, () => tie(true)); }
      if (drawn && !tied && a.v.ended) tie(false);
    } else if (!b.said && cut.verse && t >= cut.verse) { b.said = true; ui.aside(RETURN, 12.5); }
    else if (!b.sprung && t >= cut.spring) { b.sprung = true; ui.spring(b.byHand && before ? before + 1 : 0); }
    still = halted() ? still + 1 : 0;
    held.classList.toggle('in', still > 40);
    requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', () => {
    if (gone) return;
    if (document.hidden) { showing.held = !showing.v.paused; showing.v.pause(); } else if (showing.held) play(showing.v);
  });

  // the click itself starts the reel, so that it may have its sound
  // (and lets the second reel have it later, without fetching it yet)
  ui.go.addEventListener('click', () => {
    if (gone) return;
    if (!a.v.src) src(a);
    play(a.v);
    if (alone && !b.v.src) { src(b); b.v.load(); }
    // the river's own sound has to be let in by the same click
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!alone && AC) { try { ctx = new AC({ latencyHint: 'playback', sampleRate: 44100 }); } catch { ctx = new AC(); } ctx.resume?.(); }
  });
  if (alone) {
    ui.progress(1);
    performance.mark('ready'); // an iPhone fetches nothing before the tap: the title and its button are all there is to wait for
  }
  const start = async () => {
    if (gone) return;
    if (!alone) performance.mark('ready');
    await ui.ready();
    if (gone) return;
    performance.mark('in');
    if (a.v.paused) play(a.v);
    show(a);
    started = true;
    ui.root.append(held, sound, soon);
    tick();
    await ui.open();
  };
  a.v.addEventListener('canplay', start, { once: true });
  // a film that can't be had gives way to the river; one that breaks off, to the choice at its end
  const failed = (r) => {
    if (!r.ways.length) return true;
    r.ways.shift(); // it said it could play this one, and couldn't
    src(r);
    if (!ended && (r === a ? !tied && (started || ui.cast) : tied)) play(r.v);
    return false;
  };
  a.v.addEventListener('error', () => { if (gone || !failed(a)) return; if (!alone && !started) return; if (!started) location.replace('?live'); else if (!tied) end(); });
  b.v.addEventListener('error', () => { if (failed(b) && tied) end(); });
  window.__film = { a: a.v, b: b.v, ui, cut };

  // when each shot begins: the reel is the river's own, shot for shot
  const cuts = SHOTS.map((_, i) => SHOTS.slice(0, i).reduce((s, x) => s + x.sec, 0));
  return {
    ui,
    head: head(a.v),
    get ctx() { return ctx; },
    get sound() { return !muted; },
    get gone() { return gone; },
    // the river isn't coming after all: the film goes on to its end
    stay() {
      if (alone || gone) return;
      alone = true;
      window.__line = 'film';
      if (!started) { ui.progress(1); if (!a.v.src) src(a); if (ui.cast) play(a.v); }
    },
    // the river is ready. True when it has taken over from the film; false when nobody was in the film yet, and it opens by itself
    async handOver(river) {
      const leave = () => { gone = true; for (const e of [sound, held, soon]) e.remove(); for (const k of ['pointerdown', 'keydown']) removeEventListener(k, wants); ui.root.classList.remove('standin'); };
      if (!started) { leave(); box.remove(); return false; }
      let i;
      while ((i = cuts.findIndex((c) => c > a.v.currentTime)) > 0 && cuts[i] - a.v.currentTime > 0.05) await wait(Math.min(0.5, Math.max(0.02, cuts[i] - a.v.currentTime - 0.04)));
      if (i < 0) { alone = true; if (!b.v.src) src(b); return true; } // the last shot is on: it is seen to its end
      river(i);
      leave();
      box.classList.add('gone', 'quick');
      for (let k = 1; k <= 20; k++) { a.v.volume = Math.max(0, 1 - k / 20); await wait(0.1); }
      box.remove();
      return true;
    },
  };
}
