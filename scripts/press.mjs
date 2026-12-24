// Compressed copies of a finished build, for the web server to send in place of the originals (Caddy: `file_server {
// precompressed br }`). Geometry, code and raw data shrink by a tenth to three quarters and unpack to the same bytes;
// maps, sound and fonts are compressed already and stay as they are.
//   node scripts/press.mjs dist [paths to leave alone …]
import { readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants as c } from 'node:zlib';

const [dist, ...leave] = process.argv.slice(2);
const FINAL = /\.(ktx2|webp|jpe?g|png|avif|gif|mp3|ogg|opus|m4a|mp4|woff2|br|map)$/i;
const pack = promisify(brotliCompress);
const files = readdirSync(dist, { recursive: true }).map((f) => f.replaceAll('\\', '/'))
  .filter((f) => !FINAL.test(f) && !leave.includes(f) && !/(^|\/)\._/.test(f) && statSync(join(dist, f)).isFile() && statSync(join(dist, f)).size > 20e3);
let from = 0, to = 0, n = 0;
await Promise.all(files.map(async (f) => {
  const path = join(dist, f), data = readFileSync(path), { atime, mtime } = statSync(path);
  const small = await pack(data, { params: { [c.BROTLI_PARAM_QUALITY]: 9, [c.BROTLI_PARAM_LGWIN]: 24, [c.BROTLI_PARAM_SIZE_HINT]: data.length } });
  if (small.length > data.length * 0.95) return;
  writeFileSync(`${path}.br`, small);
  utimesSync(`${path}.br`, atime, mtime); // an unchanged file stays unchanged from one release to the next
  from += data.length; to += small.length; n++;
}));
console.log(`compressed ${n} files, ${(from / 1e6).toFixed(1)} → ${(to / 1e6).toFixed(1)} MB`);
