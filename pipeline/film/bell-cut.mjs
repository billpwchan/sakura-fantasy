// Cuts the last night (bell.mjs, bell-sound.mjs) into what the site serves, beside the film of the year: the thirty seconds
// that go round, the morning, and their sounds, under names of their own for every cut, and bell.json, which tells the page
// those names. Only the stills go into <site>/public.
// usage: node pipeline/film/bell-cut.mjs <shots dir> <film dir> [public dir]       (needs ffmpeg with libx264 and libsvtav1, cwebp)
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { BELL, FPS } from './shots.mjs';

const [from, film, pub = 'public'] = process.argv.slice(2), { melt, every, dawn } = BELL, v = process.env.CUT || Date.now().toString(36);
for (const d of [film, pub]) mkdirSync(d, { recursive: true });
const run = (cmd, a) => new Promise((ok, no) => { const p = spawn('nice', ['-n', '12', cmd, ...a], { stdio: ['ignore', 'ignore', 'inherit'] }); p.on('exit', (c) => (c ? no(new Error(`${cmd} ${a.at(-1)}`)) : ok())); });
const ffmpeg = (...a) => run('ffmpeg', ['-v', 'error', '-y', ...a]);
const BT709 = ['-movflags', '+faststart', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];
const avc = (crf) => ['-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-maxrate', '5M', '-bufsize', '10M', '-g', '60', '-profile:v', 'high', ...BT709];
const av1 = (crf) => ['-c:v', 'libsvtav1', '-preset', '4', '-crf', String(crf), '-g', '90', '-svtav1-params', 'tune=0:film-grain=0', ...BT709];

async function picture(shape, size, wide, quality) {
  const reel = (name) => ['-framerate', String(FPS), '-i', `${from}/${shape}-${name}.h264`];
  // the ring: its last moments melt into the ones that came before its first
  const ring = `[0:v]scale=${size}:flags=lanczos,format=yuv420p,split[a][b];[a]trim=start=${melt},setpts=PTS-STARTPTS[m];[b]trim=duration=${melt},setpts=PTS-STARTPTS[h];[m][h]xfade=transition=fade:duration=${melt}:offset=${every - melt},format=yuv420p[v]`;
  const png = `${film}/${shape}.png`, day = ['-vf', `scale=${size}:flags=lanczos,format=yuv420p`, '-an'];
  await Promise.all([
    ffmpeg(...reel('bell'), '-filter_complex', ring, '-map', '[v]', '-t', String(every), ...avc(27), `${film}/${shape}-bell.${v}.mp4`),
    ffmpeg(...reel('bell'), '-filter_complex', ring, '-map', '[v]', '-t', String(every), ...av1(43), `${film}/${shape}-bell.${v}.av1.mp4`),
    ffmpeg(...reel('dawn'), ...day, ...avc(26), `${film}/${shape}-dawn.${v}.mp4`),
    ffmpeg(...reel('dawn'), ...day, ...av1(40), `${film}/${shape}-dawn.${v}.av1.mp4`),
    // the still is the moment the visitor arrives in: nine seconds before a stroke
    ffmpeg(...reel('bell'), '-vf', `trim=start=${melt + every - BELL.first}:duration=0.034,setpts=PTS-STARTPTS,scale=${wide}:-2:flags=lanczos`, '-frames:v', '1', png)
      .then(() => run('cwebp', ['-quiet', '-q', String(quality), png, '-o', `${pub}/still-bell-${shape}.webp`])).then(() => unlinkSync(png)),
  ]);
}
async function sound() {
  const aac = (k) => ['-ar', '44100', '-c:a', 'aac', '-b:a', k, '-movflags', '+faststart'], soft = 3, pad = 1; // `pad` as in src/film/vigil.js
  // the night as a ring, and a second more of it at either end; the levels are the mixer's own, or the river would be heard taking over
  await ffmpeg('-i', `${from}/night.webm`, '-filter_complex', `[0:a]asplit[a][b];[a]atrim=start=${soft + 0.5}:duration=${every},asetpts=N/SR/TB[m];[b]atrim=start=0.5:duration=${soft},asetpts=N/SR/TB[h];[m][h]acrossfade=d=${soft}:c1=qsin:c2=qsin[r];[r]asplit=3[x][y][z];[x]atrim=start=${every - pad},asetpts=N/SR/TB[p];[z]atrim=duration=${pad},asetpts=N/SR/TB[q];[p][y][q]concat=n=3:v=0:a=1[o]`, '-map', '[o]', ...aac('96k'), `${film}/bell-night.${v}.m4a`);
  // the stroke begins where it is first heard
  const pcm = new Float32Array(new Uint8Array(execFileSync('ffmpeg', ['-v', 'error', '-i', `${from}/stroke.webm`, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 64e6 })).buffer);
  const loud = pcm.reduce((m, x) => Math.max(m, Math.abs(x)), 0), at = Math.max(0, pcm.findIndex((x) => Math.abs(x) > loud * 0.1) / 44100 - 0.02);
  console.log('the stroke is at', at.toFixed(2), 'peak', loud.toFixed(3));
  await Promise.all([
    ffmpeg('-i', `${from}/stroke.webm`, '-af', `atrim=start=${at}:duration=${every - 1},asetpts=N/SR/TB,afade=t=out:st=${every - 6}:d=5`, ...aac('112k'), `${film}/bell-stroke.${v}.m4a`),
    ffmpeg('-i', `${from}/dawn.webm`, '-af', `atrim=duration=${dawn},afade=t=out:st=${dawn - 4}:d=4`, ...aac('128k'), `${film}/dawn.${v}.m4a`),
  ]);
}
await Promise.all([sound(), picture('wide', '1600:900', 1920, 80), picture('tall', '900:1600', 1080, 78)]);
// every reel is decoded to its end before the page is told of it: a file that two encoders had written to once looked whole
await Promise.all(['wide', 'tall'].flatMap((s) => ['', '.av1'].flatMap((k) => [[`${film}/${s}-bell.${v}${k}.mp4`, every], [`${film}/${s}-dawn.${v}${k}.mp4`, dawn]])).map(([f, secs]) => new Promise((ok, no) => {
  const p = spawn('ffmpeg', ['-v', 'error', '-stats', '-i', f, '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] }); let said = '';
  p.stderr.on('data', (d) => { said += d; });
  p.on('exit', () => { const frames = Number(said.match(/frame=\s*(\d+)(?![\s\S]*frame=)/)?.[1]), odd = said.split(/[\r\n]/).find((l) => l && !/^frame=/.test(l)); if (odd || Math.abs(frames - secs * FPS) > 2) no(new Error(`${f}: ${frames} frames, ${odd || 'too few'}`)); else ok(); });
})));
writeFileSync(`${film}/bell.json`, `${JSON.stringify({ v, dawn })}\n`);
console.log('done', v);
