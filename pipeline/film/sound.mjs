// The film's sound: the same voyage sailed in real time, recorded at the site's own mixer. One file for each reel.
// usage: node pipeline/film/sound.mjs <url> <out>
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { WAITS, SPRING } from './shots.mjs';

const [url, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio', '--window-size=640,460'] });
const page = await (await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(`${url}?year&live`);
await page.waitForFunction(() => window.__sf && document.querySelector('.go.on') && performance.getEntriesByName('ready')[0], null, { timeout: 90000 });
await page.evaluate(() => { const { ui, pipe } = window.__sf; pipe.lockScale = true; pipe.setScale(0.5); ui.slip = ui.spring = ui.passage = ui.chapter = ui.aside = ui.invite = ui.keys = () => {}; });
await page.click('.go');
await page.waitForFunction(() => window.__sf.sound.ctx && window.__sf.sound.score.ready, null, { timeout: 15000 });
const files = await page.evaluate(async ({ WAITS, SPRING }) => {
  const { sound, musubi, reel, journey, fx } = window.__sf, wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const tap = sound.ctx.createMediaStreamDestination(); sound.output.connect(tap);
  const record = () => { const c = [], r = new MediaRecorder(tap.stream, { audioBitsPerSecond: 256000 }); r.ondataavailable = (e) => c.push(e.data); r.start(); return () => new Promise((res) => { r.onstop = async () => { const b = new Uint8Array(await new Blob(c).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); res(btoa(s)); }; r.stop(); }); };
  await wait(3.5); // the beds load and the master opens
  journey.target = 1; reel.begin(undefined, false); fx.hanabi(77);
  const stopYear = record(), t0 = performance.now();
  while (musubi.state !== 2) { if (performance.now() - t0 > 4e5) throw new Error('the boat never arrived'); await wait(0.02); }
  const slip = (performance.now() - t0) / 1000;
  await wait(WAITS);
  const a = await stopYear();
  const stop = record(); musubi.ashore = 1; musubi.tie(false);
  await wait(SPRING);
  return [a, await stop(), slip];
}, { WAITS, SPRING });
writeFileSync(`${out}/year.webm`, Buffer.from(files[0], 'base64'));
writeFileSync(`${out}/spring.webm`, Buffer.from(files[1], 'base64'));
console.log('done: the slip was drawn at', files[2].toFixed(2)); // beside the picture's own, in tall.json
await browser.close();
