// Joins the shots with a dissolve, lays the sound under them and writes what the site serves from /film/:
// tall|wide-year|spring.<cut> .mp4 (H.264), .hevc.mp4 and .av1.mp4, and cut.json with the times the page needs. Every cut has names
// of its own, so a release never changes a film somebody is watching.
// usage: node pipeline/film/cut.mjs <shots dir> <out dir>       (needs ffmpeg with libx264, libx265, libsvtav1)
// FORMATS=hevc CUT=<cut> adds one format to a cut that is there already
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { YEAR, SPRING, FADE, FPS } from './shots.mjs';

const [from, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const v = process.env.CUT || Date.now().toString(36);
const formats = (process.env.FORMATS || 'avc,hevc,av1').split(',');
const run = (args) => new Promise((ok, no) => { const p = spawn('nice', ['-n', '12', 'ffmpeg', '-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] }); p.on('exit', (c) => (c ? no(new Error(args.at(-1))) : ok())); });

// the start of every shot on the film's own clock
let at = 0;
const starts = YEAR.map((s) => { const t = at; at += s.sec - FADE; return t; });
const cards = YEAR.map((s, i) => (s.card === undefined ? null : starts[i] + s.card)).filter((t) => t !== null);
const last = YEAR.at(-1);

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
  const reels = {
    year: { shots: YEAR, graph: YEAR.slice(1).map((_, i) => `[${i ? 'x' + i : '0:v'}][${i + 1}:v]xfade=duration=${FADE}:offset=${starts[i + 1]}[x${i + 1}]`).join(';') + `;[x${YEAR.length - 1}]` },
    spring: { shots: [SPRING], graph: '[0:v]' },
  };
  for (const [reel, { shots, graph }] of Object.entries(reels)) {
    const n = shots.length;
    const input = [...shots.flatMap((s) => ['-framerate', String(FPS), '-i', `${from}/${shape}-${s.name}.h264`]), '-i', `${from}/${reel}.webm`,
      '-filter_complex', `${graph}scale=${size}:flags=lanczos,format=yuv420p[v];[${n}:a]${sound[reel]}${reel === 'spring' ? `,afade=t=out:st=${SPRING.sec - 3}:d=3` : ''}[a]`,
      '-map', '[v]', '-map', '[a]', '-shortest', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];
    if (formats.includes('avc')) jobs.push(() => run([...input, '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-maxrate', '5M', '-bufsize', '10M', '-g', '60', '-profile:v', 'high', `${out}/${shape}-${reel}.${v}.mp4`]));
    if (formats.includes('hevc')) jobs.push(() => run([...input, '-c:v', 'libx265', '-preset', 'medium', '-crf', '28', '-tag:v', 'hvc1', '-g', '90', '-x265-params', 'log-level=error:vbv-maxrate=3500:vbv-bufsize=7000', `${out}/${shape}-${reel}.${v}.hevc.mp4`]));
    if (formats.includes('av1')) jobs.push(() => run([...input, '-c:v', 'libsvtav1', '-preset', '5', '-crf', '40', '-g', '120', '-svtav1-params', 'tune=0:film-grain=0', `${out}/${shape}-${reel}.${v}.av1.mp4`]));
  }
}
await Promise.all([0, 1].map(async () => { while (jobs.length) await jobs.shift()(); }));
writeFileSync(`${out}/cut.json`, JSON.stringify({ v, cards, slip: starts.at(-1) + last.slip, end: starts.at(-1) + last.sec, spring: SPRING.title }) + '\n');
console.log('done', cards, starts.at(-1) + last.slip);
