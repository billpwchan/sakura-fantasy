// Shoots the last night of the year from a built copy of the site, frame by frame like shoot.mjs, for whoever is let in
// before the river itself is here, and for phones: thirty seconds from one stroke of the bell to the next, which can go
// round for as long as the bell is counted, and what follows the 108th up to the boat's setting off in the first sun.
// usage: node pipeline/film/bell.mjs <url> <out> tall|wide      then bell-sound.mjs and bell-cut.mjs
import { chromium } from 'playwright-core';
import { mkdirSync, createWriteStream } from 'node:fs';
import { BELL, FPS } from './shots.mjs';

const [url, out, shape = 'tall'] = process.argv.slice(2);
const [W, H] = shape === 'tall' ? [540, 960] : [960, 540]; // at two pixels to one
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-frame-rate-limit', '--disable-gpu-vsync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
await page.addInitScript(() => {
  const raf = requestAnimationFrame.bind(window), real = performance.now.bind(performance), day = Date.now.bind(Date);
  let queue = [], virt = null, noon = 0, from = 0;
  window.__manual = false;
  window.requestAnimationFrame = (cb) => (window.__manual ? queue.push(cb) : raf(cb));
  performance.now = () => (virt === null ? real() : virt);
  Date.now = () => (virt === null ? day() : noon + virt - from); // the bell goes by the clock on the wall
  window.__step = (ms) => { if (virt === null) { noon = day(); from = virt = real(); } virt += ms; const q = queue; queue = []; for (const cb of q) cb(virt); };
});
page.on('pageerror', (e) => console.log('pageerror', e.message));
let file = null;
await page.exposeFunction('__write', (b64) => { file.write(Buffer.from(b64, 'base64')); });
await page.goto(`${url}?joya=107&live`);
await page.waitForFunction(() => window.__sf && document.querySelector('.go.on') && performance.getEntriesByName('ready')[0], null, { timeout: 90000 });
await page.waitForTimeout(6000); // the full-detail scans
if (await page.evaluate(() => window.__sf.director.mode) !== 'bell') throw new Error('this address does not open on the bell');
await page.evaluate(() => { window.__manual = true; });
await page.waitForTimeout(300);
await page.evaluate(({ FPS, BELL }) => {
  const { pipe, ui, director } = window.__sf, dt = 1000 / FPS, canvas = document.getElementById('c');
  pipe.lockScale = true; pipe.rescue.lighten = null; pipe.reflScale = 1; pipe.setScale(1); pipe.applyScale();
  document.getElementById('ui').style.display = 'none';
  // the still shot stands quite still until the first sun: the loop has to close, and the river takes over from it unseen
  const step = () => { director.bellT = -1 / FPS; window.__step(dt); };
  let at = 0;
  window.__sail = async () => { step(); document.querySelector('.go').click(); await new Promise((r) => setTimeout(r, 300)); };
  window.__run = (to) => { while (at < to - 1e-6) { step(); at += 1 / FPS; } };
  window.__shoot = async (sec) => {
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
    for (let i = 0; i < Math.round(sec * FPS); i++) {
      step(); at += 1 / FPS;
      const f = new VideoFrame(canvas, { timestamp: (i * 1e6) / FPS });
      enc.encode(f, { keyFrame: i % 60 === 0 }); f.close();
      while (enc.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 1));
      if (size > 6e6) await flush();
      if (err) throw err;
    }
    await enc.flush(); enc.close(); await flush();
    return at;
  };
}, { FPS, BELL });
await page.evaluate(() => window.__sail());
const t = Date.now();
await page.evaluate((to) => window.__run(to), BELL.first - BELL.melt);
for (const [name, sec] of [['bell', BELL.melt + BELL.every], ['dawn', BELL.dawn]]) {
  file = createWriteStream(`${out}/${shape}-${name}.h264`);
  const at = await page.evaluate((s) => window.__shoot(s), sec);
  await new Promise((res) => file.end(res));
  console.log(shape, name, 'to', at.toFixed(2), 'after', ((Date.now() - t) / 1000).toFixed(0) + 's');
}
await browser.close();
console.log('done');
