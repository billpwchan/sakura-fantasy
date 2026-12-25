// The film's sound: the same shots sailed in real time, recorded at the site's own mixer. One file for each reel.
// usage: node pipeline/film/sound.mjs <url> <out>
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { YEAR, SPRING, FADE } from './shots.mjs';

const [url, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio', '--window-size=640,460'] });
const page = await (await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(`${url}?year&live`);
await page.waitForFunction(() => window.__sf && document.querySelector('.go.on') && performance.getEntriesByName('ready')[0], null, { timeout: 90000 });
await page.evaluate(() => { const { ui, pipe } = window.__sf; pipe.lockScale = true; pipe.setScale(0.5); ui.slip = ui.spring = ui.passage = ui.chapter = () => {}; });
await page.click('.go');
await page.waitForFunction(() => window.__sf.sound.ctx, null, { timeout: 10000 });
const total = YEAR.reduce((a, s) => a + s.sec, 0) - FADE * (YEAR.length - 1);
const files = await page.evaluate(async ({ YEAR, SPRING, FADE }) => {
  const { sound, journey, year, director, musubi, env, fx } = window.__sf, wait = (s) => new Promise((r) => setTimeout(r, Math.max(0, s * 1000)));
  const tap = sound.ctx.createMediaStreamDestination(); sound.output.connect(tap);
  const record = () => { const c = [], r = new MediaRecorder(tap.stream, { audioBitsPerSecond: 256000 }); r.ondataavailable = (e) => c.push(e.data); r.start(); return () => new Promise((res) => { r.onstop = async () => { const b = new Uint8Array(await new Blob(c).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); res(btoa(s)); }; r.stop(); }); };
  const go = (z, late = FADE / 2) => { musubi.reset(); journey.jump(journey.sAtZ(z)); journey.target = journey.cruise = journey.speed = year.speed(journey.s); year.begin(z); director.setMode('follow'); director.first = true; env.update(0, true); fx.hanabi(77, late); };
  go(YEAR[0].z);
  await wait(1.5);
  go(YEAR[0].z, 0);
  const stopYear = record(), t0 = performance.now();
  let at = 0;
  for (const s of YEAR) {
    if (at) { await wait(at + FADE / 2 - (performance.now() - t0) / 1000); go(s.z); }
    at += s.sec - FADE;
  }
  await wait(at + FADE - (performance.now() - t0) / 1000);
  const a = await stopYear();
  if (musubi.state !== 2) throw new Error('not at the island');
  const stop = record(); musubi.tie(false);
  await wait(SPRING.sec);
  return [a, await stop()];
}, { YEAR, SPRING, FADE });
writeFileSync(`${out}/year.webm`, Buffer.from(files[0], 'base64'));
writeFileSync(`${out}/spring.webm`, Buffer.from(files[1], 'base64'));
console.log('done', total);
await browser.close();
