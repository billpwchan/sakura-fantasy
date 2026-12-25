// Cuts everything that stands in for the film out of its own reels: the loader's clips and stills, the link picture,
// GitHub's preview and the README's moving picture. Writes into public/ and docs/media/, or into <out> laid out the same.
// usage: node pipeline/film/stills.mjs <shots dir> [out]       (needs ffmpeg with libx264 and libsvtav1, cwebp, img2webp)
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [from, out = '.'] = process.argv.slice(2);
const AT = 7.6, LOOP = 14, MELT = 1.4; // seconds into the reel: snow on the banks, then the flowers coming out of the water
const tmp = mkdtempSync(join(tmpdir(), 'stills-'));
for (const d of ['public', 'docs/media']) mkdirSync(join(out, d), { recursive: true });
const run = (cmd, args) => new Promise((ok, no) => { const p = spawn('nice', [cmd, ...args], { stdio: ['ignore', 'ignore', 'inherit'] }); p.on('exit', (c) => (c ? no(new Error(`${cmd} ${args.at(-1)}`)) : ok())); });
const ffmpeg = (...a) => run('ffmpeg', ['-v', 'error', '-y', ...a]);
const BT709 = ['-movflags', '+faststart', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];

async function shape(name, size, still, quality) {
  const reel = ['-framerate', '30', '-i', `${from}/${name}-year.h264`], loop = `${tmp}/${name}.mkv`, png = `${tmp}/${name}.png`, clip = `${out}/public/film-${name}`;
  // the loop's end melts back into its beginning
  await ffmpeg(...reel, '-filter_complex', `[0:v]trim=start=${AT}:duration=${LOOP + MELT},setpts=PTS-STARTPTS,fps=24,scale=${size}:flags=lanczos,format=yuv420p,split[a][b];`
    + `[a]trim=start=${MELT},setpts=PTS-STARTPTS[m];[b]trim=duration=${MELT},setpts=PTS-STARTPTS[h];[m][h]xfade=transition=fade:duration=${MELT}:offset=${LOOP - MELT}[v]`, '-map', '[v]', '-an', '-c:v', 'ffv1', '-t', String(LOOP), loop);
  await Promise.all([
    ffmpeg('-i', loop, '-c:v', 'libx264', '-preset', 'slow', '-crf', '29.5', '-pix_fmt', 'yuv420p', '-g', '48', ...BT709, `${clip}.mp4`),
    ffmpeg('-i', loop, '-c:v', 'libsvtav1', '-preset', '5', '-crf', '42', '-g', '96', '-svtav1-params', 'tune=0', ...BT709, `${clip}.av1.mp4`),
    // the still is the loop's first frame, so the clip starts out of it unseen
    ffmpeg(...reel, '-vf', `trim=start=${AT + MELT}:duration=0.034,setpts=PTS-STARTPTS,scale=${still}:-2:flags=lanczos`, '-frames:v', '1', png)
      .then(() => run('cwebp', ['-quiet', '-q', String(quality), png, '-o', `${out}/public/still-${name}.webp`])),
  ]);
}

async function hero() {
  await ffmpeg('-framerate', '30', '-i', `${from}/wide-year.h264`, '-vf', 'trim=start=1.6:duration=15.6,setpts=(PTS-STARTPTS)/1.2,fps=10,scale=880:-2:flags=lanczos,crop=880:440:0:30', `${tmp}/hero-%03d.png`);
  const frames = readdirSync(tmp).filter((f) => f.startsWith('hero-')).sort().map((f) => join(tmp, f));
  await run('img2webp', ['-loop', '0', '-lossy', '-q', '46', '-m', '4', '-d', '100', ...frames, '-o', `${out}/docs/media/hero.webp`]);
}

async function link() {
  const b64 = (f) => readFileSync(f).toString('base64'), fonts = readdirSync('public/fonts').filter((f) => !f.startsWith('._'));
  const font = (re) => b64(join('public/fonts', fonts.find((f) => re.test(f))));
  const jp = font(/Shippori.*800.*woff2$/), en = font(/Cormorant.*italic-400-latin\.woff2$/), bg = b64(`${tmp}/wide.png`);
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  for (const [w, h, file] of [[1200, 630, 'public/og.jpg'], [1280, 640, 'docs/media/social-preview.jpg']]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.setContent(`<style>@font-face{font-family:jp;src:url(data:font/woff2;base64,${jp})}@font-face{font-family:en;font-style:italic;src:url(data:font/woff2;base64,${en})}
body{margin:0;width:${w}px;height:${h}px;overflow:hidden;position:relative;background:url(data:image/png;base64,${bg}) 50% 46%/cover}
i{position:absolute;inset:0;background:radial-gradient(90% 90% at 0% 20%,rgba(16,20,34,.62),rgba(16,20,34,.25) 45%,rgba(16,20,34,0) 70%)}
div{position:absolute;left:62px;top:56px;color:#fbf5ec;text-shadow:0 2px 18px rgba(12,14,26,.55)}
h1{margin:0;font:800 92px jp;letter-spacing:.12em}p{margin:4px 0 0;font:italic 400 38px en;letter-spacing:.02em}p+p{font-size:28px;margin-top:10px;opacity:.94}</style>
<i></i><div><h1>桜幻想</h1><p>Sakura Fantasy</p><p>Snow on the banks, blossom in the water.</p></div>`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, file), type: 'jpeg', quality: 88 });
  }
  await browser.close();
}

await Promise.all([shape('wide', '1280:720', 1920, 80).then(link), shape('tall', '720:1280', 1080, 78), hero()]);
rmSync(tmp, { recursive: true });
