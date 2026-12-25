// Shoots the film of the year from a built copy of the site. The page's clock is taken over, so every frame is exactly
// 1/30 s after the last however long it took to draw, and Chrome's own hardware encoder writes each shot to a file.
// usage: node pipeline/film/shoot.mjs <url> <out> tall|wide [shot,shot...]      then cut.sh
import { chromium } from 'playwright-core';
import { mkdirSync, createWriteStream } from 'node:fs';
import { YEAR, SPRING, FPS } from './shots.mjs';

const [url, out, shape = 'tall', only] = process.argv.slice(2);
const [W, H] = shape === 'tall' ? [540, 960] : [960, 540]; // at two pixels to one
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-frame-rate-limit', '--disable-gpu-vsync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio', `--window-size=${Math.max(W, 520)},${H + 90}`] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => {
  const raf = requestAnimationFrame.bind(window), real = performance.now.bind(performance);
  let queue = [], virt = null;
  window.__manual = false;
  window.requestAnimationFrame = (cb) => (window.__manual ? queue.push(cb) : raf(cb));
  performance.now = () => (virt === null ? real() : virt);
  window.__step = (ms) => { if (virt === null) virt = real(); virt += ms; const q = queue; queue = []; for (const cb of q) cb(virt); };
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
let file = null;
await page.exposeFunction('__write', (b64) => { file.write(Buffer.from(b64, 'base64')); });
await page.goto(`${url}?year=1&z=-196&tier=hi&live`);
await page.waitForFunction(() => window.__sf && performance.getEntriesByName('ready')[0], null, { timeout: 90000 });
await page.waitForTimeout(6000); // the full-detail scans
await page.evaluate(() => { window.__manual = true; });
await page.waitForTimeout(400);
await page.evaluate(({ FPS }) => {
  const { pipe, ui, musubi, journey, year, director, env } = window.__sf;
  pipe.lockScale = true; pipe.setScale(1);
  document.getElementById('ui').style.display = 'none';
  ui.cut = (change) => { change(); return Promise.resolve(); };
  ui.slip = ui.spring = ui.passage = ui.chapter = () => {};
  const canvas = document.getElementById('c'), dt = 1000 / FPS;
  window.__shoot = async (shot) => {
    if (shot.name === 'spring') {
      if (musubi.state !== 2) throw new Error('the boat is not at the island');
      musubi.tie(false);
    } else {
      // set off a little upstream, so that everything that eases has settled when the shot begins
      const lead = 5, s = journey.sAtZ(shot.z) - lead * year.speed(journey.sAtZ(shot.z));
      musubi.reset();
      journey.jump(Math.max(year.s0 - 20, s)); journey.target = journey.cruise = journey.speed = year.speed(s);
      year.begin(shot.z); director.setMode('follow'); director.guided = 1; director.first = true;
      env.update(0, true);
      for (let i = 0; i < lead * FPS; i++) { window.__step(dt); if (i % 10 === 9) await new Promise((r) => setTimeout(r)); }
    }
    window.__sf.fx.hanabi(77);
    let err = null, bytes = [], size = 0;
    const flush = async () => {
      if (!size) return;
      const all = new Uint8Array(size); let o = 0; for (const b of bytes) { all.set(b, o); o += b.length; }
      bytes = []; size = 0;
      let s = ''; for (let i = 0; i < all.length; i += 32768) s += String.fromCharCode(...all.subarray(i, i + 32768));
      await window.__write(btoa(s));
    };
    const enc = new VideoEncoder({ output: (c) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); bytes.push(b); size += b.length; }, error: (e) => { err = e; } });
    enc.configure({ codec: 'avc1.640033', width: canvas.width, height: canvas.height, bitrate: 60e6, framerate: FPS, avc: { format: 'annexb' }, latencyMode: 'quality' });
    const n = Math.round(shot.sec * FPS), rest = [];
    for (let i = 0; i < n; i++) {
      window.__step(dt);
      const f = new VideoFrame(canvas, { timestamp: (i * 1e6) / FPS });
      enc.encode(f, { keyFrame: i % 60 === 0 }); f.close();
      if (musubi.state === 2 && !rest.length) rest.push(i / FPS);
      while (enc.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 1));
      if (size > 6e6) await flush();
      if (err) throw err;
    }
    await enc.flush(); enc.close(); await flush();
    return { frames: n, rest: rest[0] };
  };
}, { FPS });
const want = only?.split(',');
for (const shot of [...YEAR, SPRING]) {
  if (want && !want.includes(shot.name)) continue;
  const t = Date.now();
  file = createWriteStream(`${out}/${shape}-${shot.name}.h264`);
  const r = await page.evaluate((s) => window.__shoot(s), shot);
  await new Promise((res) => file.end(res));
  console.log(shot.name, JSON.stringify(r), ((Date.now() - t) / 1000).toFixed(0) + 's');
}
await browser.close();
console.log('done');
