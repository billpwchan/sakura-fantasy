// The sound of the last night, at the site's own mixer: the night without its bell and on into the morning, and one stroke
// of the bell alone with the valley's echo. The page lays them by the clock, so they are kept apart.
// usage: node pipeline/film/bell-sound.mjs <url> <out>
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { BELL } from './shots.mjs';

const [url, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio', '--window-size=640,460'] });
const open = async () => {
  const page = await (await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 })).newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(`${url}?joya=108&live`); // its only stroke, nine seconds after setting off
  await page.waitForFunction(() => window.__sf && document.querySelector('.go.on') && performance.getEntriesByName('ready')[0], null, { timeout: 90000 });
  if (await page.evaluate(() => window.__sf.director.mode) !== 'bell') throw new Error('this address does not open on the bell');
  await page.evaluate(() => {
    const { pipe, sound } = window.__sf;
    pipe.lockScale = true; pipe.setScale(0.5);
    window.__record = (sec) => {
      const tap = sound.ctx.createMediaStreamDestination(); sound.output.connect(tap);
      const c = [], r = new MediaRecorder(tap.stream, { audioBitsPerSecond: 256000 });
      r.ondataavailable = (e) => c.push(e.data);
      return new Promise((res) => { r.onstop = async () => { const b = new Uint8Array(await new Blob(c).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); res(btoa(s)); }; r.start(); setTimeout(() => r.stop(), sec * 1000); });
    };
  });
  return page;
};
const save = (name, b64) => { writeFileSync(`${out}/${name}.webm`, Buffer.from(b64, 'base64')); console.log(name); };

async function bed() {
  const page = await open();
  // the clock on the wall stands still for a while, so that a whole ring of night comes before the stroke; nobody strikes the bell
  await page.evaluate((s) => {
    const day = Date.now.bind(Date); let from = 0, hold = 0;
    window.__sf.sound.bell = () => {};
    Date.now = () => (from ? hold + Math.max(0, performance.now() - from - s * 1000) : day());
    document.querySelector('.go').addEventListener('click', () => { hold = day(); from = performance.now(); }, { capture: true });
  }, BELL.every + 12);
  await page.click('.go');
  await page.waitForTimeout(5000);
  save('night', await page.evaluate((s) => window.__record(s), BELL.every + 6));
  // from the last stroke to the boat on its way
  await page.waitForFunction(() => document.querySelector('.chapter.vigil .place')?.textContent.startsWith('108'), null, { timeout: 60000, polling: 20 });
  save('dawn', await page.evaluate((s) => window.__record(s), BELL.dawn + 1));
}
async function stroke() {
  const page = await open();
  // the river, the wind and the music are taken off the mixer; what is left is the bell and its echo
  await page.evaluate(() => { document.querySelector('.go').addEventListener('click', () => { const w = setInterval(() => { const { sound } = window.__sf; if (!sound.ctx) return; clearInterval(w); for (const bus of [sound.amb, sound.fallPan, sound.music]) bus.disconnect(); }, 5); }); });
  await page.click('.go');
  await page.waitForTimeout(6000);
  save('stroke', await page.evaluate(() => window.__record(34)));
}
await Promise.all([bed(), stroke()]);
await browser.close();
