// Which way in. The river itself, sailed live; or, on a phone or where the graphics can't carry it, a film of the same
// year on the same river, which starts at once. ?live asks for the river anywhere, ?film for the film.
import { lastStroke } from './journey/joya.js';

const q = new URLSearchParams(location.search);
const NOT_A_SCENE = ['ref', 'joya', 'year', 'live', 'film', 'intro'];
const scene = [...q.keys()].some((k) => !NOT_A_SCENE.includes(k) && !k.startsWith('utm_'));

function weak() {
  if (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600) return true;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    const soft = /swiftshader|llvmpipe|basic render|software/i.test(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return soft;
  } catch { return true; }
}

const wanted = q.has('film') || (!scene && !q.has('live') && !q.has('year') && !q.has('joya') && !lastStroke() && weak());
// a copy of the site without the film's files sails live
// (in a function: a wait at the top level is unknown to the older browsers the film is for)
(async () => {
  const cut = wanted ? await fetch(`/film/cut.json?${Math.floor(Date.now() / 6e5)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
  if (cut) {
    const { film } = await import('./film/film.js'); // written so, the build sends its stylesheet along
    film(cut);
  } else await import('./main.js');
})();
