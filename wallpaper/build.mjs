// Packs the valley as a wallpaper that needs no network: one folder that Wallpaper Engine (project.json) and Lively
// (LivelyInfo.json) both take, and the same folder zipped.
//   node wallpaper/build.mjs        -> .cache/wallpaper/sakura-fantasy/ and .cache/wallpaper/sakura-fantasy-wallpaper.zip
import { build } from 'vite';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url)), ROOT = join(HERE, '..');
const OUT = join(ROOT, '.cache/wallpaper'), DIR = join(OUT, 'sakura-fantasy'), ZIP = join(OUT, 'sakura-fantasy-wallpaper.zip');
const SITE = 'https://sakura.billpwchan.art/', REPO = 'https://github.com/billpwchan/sakura-fantasy';

rmSync(DIR, { recursive: true, force: true });
rmSync(ZIP, { force: true });
mkdirSync(DIR, { recursive: true });
await build({
  root: HERE, base: './', logLevel: 'warn', publicDir: false,
  build: { outDir: DIR, emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4000 },
  worker: { format: 'es' },
});
// what the scene reads; the films, the share picture and the interface's fonts stay behind
cpSync(join(ROOT, 'public/assets'), join(DIR, 'assets'), { recursive: true, filter: (f) => !/\/\._|\.DS_Store|\.br$/.test(f) });
cpSync(join(ROOT, 'public/still-wide.webp'), join(DIR, 'still-wide.webp'));
for (const f of ['preview.jpg', 'preview.gif', 'thumbnail.jpg']) cpSync(join(HERE, f), join(DIR, f));
cpSync(join(ROOT, 'LICENSE'), join(DIR, 'LICENSE.txt'));
cpSync(join(ROOT, 'CREDITS.md'), join(DIR, 'CREDITS.txt'));

const DESC = 'A Japanese river valley drawn live, not a video. The hour is the one on your clock and the season is the one outside: mist over the shallows at dawn, the cherry avenue in the morning, a thousand gates towards dusk, a lake of lanterns at night, snow in winter. A new shot every minute and a half.';
const SEASONS = [['The one outside', 'auto'], ['Spring', 'spring'], ['Summer', 'summer'], ['Autumn', 'autumn'], ['Winter', 'winter']];
const WEATHER = [['Changes by itself', 'auto'], ['Clear', 'clear'], ['Mist', 'mist'], ['Rain', 'rain'], ['Thunderstorm', 'storm'], ['Snow', 'snow']];
const combo = (list) => list.map(([label, value]) => ({ label, value }));
const json = (f, o) => writeFileSync(join(DIR, f), JSON.stringify(o, null, 2) + '\n');

json('project.json', {
  title: 'Sakura Fantasy 桜幻想 · live 3D, follows your clock and the seasons', type: 'web', file: 'index.html', preview: 'preview.gif', contentrating: 'Everyone', visibility: 'private',
  tags: ['Landscape'],
  description: `${DESC}\n\nThe whole voyage, with its sound and its story, is free in the browser: ${SITE}?ref=workshop\nOpen source: ${REPO}`,
  general: { properties: {
    season: { index: 0, order: 100, text: 'Season', type: 'combo', value: 'auto', options: combo(SEASONS) },
    clock: { index: 1, order: 101, text: 'Hour follows your clock', type: 'bool', value: true },
    hour: { index: 2, order: 102, text: 'Hour', type: 'slider', value: 17.5, min: 0, max: 24, step: 0.5, precision: 2, fraction: true, condition: 'clock.value == false' },
    weather: { index: 3, order: 103, text: 'Weather', type: 'combo', value: 'auto', options: combo(WEATHER) },
    sound: { index: 4, order: 104, text: 'Sound: river, birds, koto', type: 'slider', value: 0, min: 0, max: 100, step: 1, fraction: false },
    smooth: { index: 5, order: 105, text: '60 frames a second (30 when off)', type: 'bool', value: false },
    sharp: { index: 6, order: 106, text: 'Full resolution on 4K screens', type: 'bool', value: false },
    south: { index: 7, order: 107, text: 'Southern hemisphere', type: 'bool', value: false },
    voyage: { index: 8, order: 108, text: `[Sail the whole river in your browser, free](${SITE}?ref=workshop)`, type: 'text' },
  } },
});
json('LivelyInfo.json', {
  AppVersion: '2.0.6.1', Title: 'Sakura Fantasy 桜幻想', Thumbnail: 'thumbnail.jpg', Preview: 'preview.gif', Desc: DESC, Author: 'Bill Chan',
  License: 'MIT; models and recordings in CREDITS.txt', Contact: `${SITE}?ref=lively`, Type: 1, FileName: 'index.html', Arguments: '', IsAbsolutePath: false,
});
const names = (list) => list.map(([label]) => label);
json('LivelyProperties.json', {
  season: { type: 'dropdown', value: 0, text: 'Season', items: names(SEASONS) },
  clock: { type: 'checkbox', value: true, text: 'Hour follows your clock' },
  hour: { type: 'slider', value: 17.5, min: 0, max: 24, step: 0.5, text: 'Hour, when it does not', help: 'Used when the box above is off' },
  weather: { type: 'dropdown', value: 0, text: 'Weather', items: names(WEATHER) },
  sound: { type: 'slider', value: 0, min: 0, max: 100, step: 1, text: 'Sound', help: 'The river, birds and a koto' },
  smooth: { type: 'checkbox', value: false, text: '60 frames a second (30 when off)' },
  sharp: { type: 'checkbox', value: false, text: 'Full resolution on 4K screens' },
  south: { type: 'checkbox', value: false, text: 'Southern hemisphere' },
});
writeFileSync(join(DIR, 'README.txt'), `SAKURA FANTASY, a live wallpaper

${DESC}

Lively Wallpaper (free): drag this zip onto Lively's window. Right-click the wallpaper, Customise, for the options.
Wallpaper Engine: unpack it, then Wallpaper Editor > Create Wallpaper, and choose index.html in the unpacked folder.

It runs without a network. The whole voyage is free in the browser: ${SITE}
Source, MIT: ${REPO}   Models and recordings: CREDITS.txt
`);

const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
const bad = files(DIR).filter((f) => /\/\._/.test(f));
for (const f of bad) rmSync(f);
const html = readFileSync(join(DIR, 'index.html'), 'utf8');
if (/https?:\/\/|(?:src|href)="\//.test(html)) throw new Error('the page points outside its own folder');
execFileSync('zip', ['-q', '-r', '-X', ZIP, '.', '-x', '*/._*', '._*'], { cwd: DIR, env: { ...process.env, COPYFILE_DISABLE: '1' } });
const mb = (n) => (n / 1048576).toFixed(0) + ' MB';
console.log(`${relative(ROOT, DIR)} ${mb(files(DIR).reduce((s, f) => s + statSync(f).size, 0))}, zip ${mb(statSync(ZIP).size)}`);
