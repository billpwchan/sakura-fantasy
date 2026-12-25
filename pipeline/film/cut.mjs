// Lays the sound under the two reels and writes what the site serves from /film/:
// tall|wide-year|spring.<cut> .mp4 (H.264), .hevc.mp4 and .av1.mp4, and cut.json with the times the page needs. Every cut has names
// of its own, so a release never changes a film somebody is watching.
// usage: node pipeline/film/cut.mjs <shots dir> <out dir>       (needs ffmpeg with libx264, libx265, libsvtav1)
// FORMATS=hevc CUT=<cut> adds one format to a cut that is there already
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SPRING, FPS } from './shots.mjs';

const [from, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const v = process.env.CUT || Date.now().toString(36);
const formats = (process.env.FORMATS || 'avc,hevc,av1').split(',');
const run = (args) => new Promise((ok, no) => { const p = spawn('nice', ['-n', '12', 'ffmpeg', '-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] }); p.on('exit', (c) => (c ? no(new Error(args.at(-1))) : ok())); });

const { year, spring } = JSON.parse(readFileSync(`${from}/${existsSync(`${from}/tall.json`) ? 'tall' : 'wide'}.json`)); // when the cards come, in seconds

// level the sound without squeezing it: one gain, and a limiter for the odd bell
const gain = (f) => {
  const r = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${f}" -af ebur128 -f null - 2>&1 | grep "I:" | tail -1`]).toString();
  return (-18 - parseFloat(r.split('I:')[1])).toFixed(1);
};
const sound = {};
for (const reel of ['year', 'spring']) sound[reel] = `volume=${gain(`${from}/${reel}.webm`)}dB,alimiter=limit=0.8:level=false,aresample=48000`;

const jobs = [];
for (const shape of ['tall', 'wide']) {
  if (!existsSync(`${from}/${shape}-spring.h264`)) continue;
  const size = shape === 'tall' ? '900:1600' : '1600:900';
  for (const reel of ['year', 'spring']) {
    const input = ['-framerate', String(FPS), '-i', `${from}/${shape}-${reel}.h264`, '-i', `${from}/${reel}.webm`,
      '-filter_complex', `[0:v]scale=${size}:flags=lanczos,format=yuv420p[v];[1:a]${sound[reel]}${reel === 'spring' ? `,afade=t=out:st=${SPRING - 3}:d=3` : ''}[a]`,
      '-map', '[v]', '-map', '[a]', '-shortest', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];
    if (formats.includes('avc')) jobs.push(() => run([...input, '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-maxrate', '5M', '-bufsize', '10M', '-g', '60', '-profile:v', 'high', `${out}/${shape}-${reel}.${v}.mp4`]));
    if (formats.includes('hevc')) jobs.push(() => run([...input, '-c:v', 'libx265', '-preset', 'medium', '-crf', '28', '-tag:v', 'hvc1', '-g', '90', '-x265-params', 'log-level=error:vbv-maxrate=3500:vbv-bufsize=7000', `${out}/${shape}-${reel}.${v}.hevc.mp4`]));
    if (formats.includes('av1')) jobs.push(() => run([...input, '-c:v', 'libsvtav1', '-preset', '5', '-crf', '40', '-g', '120', '-svtav1-params', 'tune=0:film-grain=0', `${out}/${shape}-${reel}.${v}.av1.mp4`]));
  }
}
await Promise.all([0, 1].map(async () => { while (jobs.length) await jobs.shift()(); }));
const cut = { v, cards: year.cards, slip: year.slip[0], end: year.sec, verse: spring.verse[0], spring: spring.words[0] };
writeFileSync(`${out}/cut.json`, JSON.stringify(cut) + '\n');
console.log('done', cut);
