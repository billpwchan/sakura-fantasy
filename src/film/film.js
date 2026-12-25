// The year as a film, for a phone or a machine that can't sail the river live. The picture and the sound were shot from
// the site itself (pipeline/film); the title, the season cards and the poem slip are the site's own, and a slip tied
// here is a slip tied. Two reels: the voyage, whose last seconds are the snow falling while the slip waits, and what
// follows the knot. /film/cut.json has the times.
import './film.css';
import { UI } from '../ui/ui.js';
import { MIKUJI, drawSlip } from '../journey/mikuji.js';
import { RETURN } from '../journey/haiku.js';

const OURS = /\.billpwchan\.art$/.test(location.hostname);
// films go by the straight line: the edge in front of the site is for pages and pictures
const BASE = OURS ? 'https://sakura-jp.billpwchan.art/film/' : '/film/';

export function film(cut) {
  window.__line = 'film';
  const ui = new UI();
  ui.bare();
  document.getElementById('c').remove();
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
    src(a);
    if (b.v.src) src(b);
  });

  // someone who would rather have the river
  const live = document.createElement('a');
  live.href = '?live';
  live.innerHTML = '<b>3D で乗る</b> Sail it live, 46 MB';
  ui.loader.querySelector('.src').prepend(live);

  const sound = document.createElement('button');
  sound.className = 'film-sound';
  sound.textContent = '音';
  sound.setAttribute('aria-label', 'Sound');
  const mute = (m) => { a.v.muted = b.v.muted = m; sound.classList.toggle('off', m); sound.setAttribute('aria-pressed', String(!m)); };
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
    ui.root.append(e);
    requestAnimationFrame(() => e.classList.add('in'));
  }

  function tick() {
    const t = showing.v.currentTime;
    if (t) showing.at = t; // where it had got to, should the source change before it is there again
    if (showing === a) {
      if (card < cut.cards.length && t >= cut.cards[card]) ui.passage(card++);
      if (b.v.preload !== 'auto' && t > cut.slip - 45) { if (!b.v.src) src(b); b.v.preload = 'auto'; }
      if (!drawn && t >= cut.slip) { drawn = true; const n = drawSlip(); ui.slip(MIKUJI[n], n, () => tie(true)); }
      if (drawn && !tied && a.v.ended) tie(false);
    } else if (!b.said && cut.verse && t >= cut.verse) { b.said = true; ui.aside(RETURN, 12.5); }
    else if (!b.sprung && t >= cut.spring) { b.sprung = true; ui.spring(b.byHand && before ? before + 1 : 0); }
    still = halted() ? still + 1 : 0;
    held.classList.toggle('in', still > 40);
    requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { showing.held = !showing.v.paused; showing.v.pause(); } else if (showing.held) play(showing.v);
  });

  // the click itself starts the reel, so that it may have its sound
  // (and lets the second reel have it later, without fetching it yet)
  ui.go.addEventListener('click', () => { play(a.v); if (!b.v.src) { src(b); b.v.load(); } });
  ui.progress(1);
  performance.mark('ready'); // an iPhone fetches nothing before the tap: the title and its button are all there is to wait for
  const start = async () => {
    await ui.ready();
    performance.mark('in');
    if (a.v.paused) play(a.v);
    show(a);
    started = true;
    ui.root.append(held, sound);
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
  a.v.addEventListener('error', () => { if (!failed(a)) return; if (!started) location.replace('?live'); else if (!tied) end(); });
  b.v.addEventListener('error', () => { if (failed(b) && tied) end(); });
  window.__film = { a: a.v, b: b.v, ui, cut };
}
