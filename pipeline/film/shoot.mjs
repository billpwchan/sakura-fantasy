// Shoots the film of the year from a built copy of the site. The page's clock is taken over, so every frame is exactly
// 1/30 s after the last however long it took to draw, and Chrome's own hardware encoder writes each reel to a file.
// <shape>.json keeps the seconds at which the site would have put up its cards, the slip and the last words.
// usage: node pipeline/film/shoot.mjs <url> <out> tall|wide      then sound.mjs and cut.mjs
import { chromium } from 'playwright-core';
import { mkdirSync, createWriteStream, writeFileSync } from 'node:fs';
import { WAITS, SPRING, FPS } from './shots.mjs';

const [url, out, shape = 'tall'] = process.argv.slice(2);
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
await page.goto(`${url}?year&tier=hi&live`);
await page.waitForFunction(() => window.__sf && performance.getEntriesByName('ready')[0], null, { timeout: 90000 });
await page.waitForTimeout(6000); // the full-detail scans
await page.evaluate(() => { window.__manual = true; });
await page.waitForTimeout(400);
await page.evaluate(({ FPS, WAITS, SPRING }) => {
  const { pipe, ui, musubi, journey, reel, fx } = window.__sf;
  // no hurry here: the river's mirror is drawn at full size, and nothing is spared for a slow machine
  pipe.lockScale = true; pipe.rescue.lighten = null; pipe.reflScale = 1; pipe.setScale(1); pipe.applyScale();
  document.getElementById('ui').style.display = 'none';
  const canvas = document.getElementById('c'), dt = 1000 / FPS;
  let at = 0, log = {};
  const note = (k) => { (log[k] ??= []).push(+at.toFixed(2)); };
  ui.passage = () => note('cards'); ui.aside = () => note('verse'); ui.spring = () => note('words');
  ui.slip = (p) => { if (p) note('slip'); };
  ui.invite = ui.keys = ui.chapter = () => {};
  window.__shoot = async (name) => {
    at = 0; log = {};
    if (name === 'year') { journey.target = 1; reel.begin(undefined, false); fx.hanabi(77); } else { musubi.ashore = 1; musubi.tie(false); }
    let err = null, bytes = [], size = 0, rest = 0;
    const flush = async () => {
      if (!size) return;
      const all = new Uint8Array(size); let o = 0; for (const b of bytes) { all.set(b, o); o += b.length; }
      bytes = []; size = 0;
      let s = ''; for (let i = 0; i < all.length; i += 32768) s += String.fromCharCode(...all.subarray(i, i + 32768));
      await window.__write(btoa(s));
    };
    const enc = new VideoEncoder({ output: (c) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); bytes.push(b); size += b.length; }, error: (e) => { err = e; } });
    enc.configure({ codec: 'avc1.640033', width: canvas.width, height: canvas.height, bitrate: 60e6, framerate: FPS, avc: { format: 'annexb' }, latencyMode: 'quality' });
    let i = 0;
    for (; ; i++) {
      at = i / FPS;
      window.__step(dt);
      if (musubi.state === 2) { rest += 1 / FPS; if (rest > WAITS) break; }
      if (name === 'spring' && at >= SPRING) break;
      if (at > 420) throw new Error('the boat never arrived');
      const f = new VideoFrame(canvas, { timestamp: (i * 1e6) / FPS });
      enc.encode(f, { keyFrame: i % 60 === 0 }); f.close();
      while (enc.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 1));
      if (size > 6e6) await flush();
      if (err) throw err;
    }
    await enc.flush(); enc.close(); await flush();
    return { ...log, sec: i / FPS };
  };
}, { FPS, WAITS, SPRING });
const times = {};
for (const name of ['year', 'spring']) {
  const t = Date.now();
  file = createWriteStream(`${out}/${shape}-${name}.h264`);
  times[name] = await page.evaluate((s) => window.__shoot(s), name);
  await new Promise((res) => file.end(res));
  console.log(name, JSON.stringify(times[name]), ((Date.now() - t) / 1000).toFixed(0) + 's');
}
writeFileSync(`${out}/${shape}.json`, JSON.stringify(times));
await browser.close();
console.log('done');
