// Which way in. The river itself, sailed live; or, on a phone or where the graphics can't carry it, a film of the same
// year on the same river, which starts at once. ?live asks for the river anywhere, ?film for the film.
import { lastStroke } from './journey/joya.js';
import { door } from './door.js';
import { HERE } from './joya/here.js';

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

// the last night of the year begins at once for everybody, on its own film, and the river joins it where it can; it has a
// page of its own (/joya/), which on any other day rings the last three strokes
const night = !scene && !q.has('film') && (HERE || q.has('joya') || lastStroke());
// a link to one view of the river opens on the film there too: the view is one the machine could not draw
const view = [...q.keys()].every((k) => [...NOT_A_SCENE, 'z', 's', 'h', 'w', 'mode'].includes(k) || k.startsWith('utm_'));
const wanted = q.has('film') || (view && !q.has('live') && !night && weak());
// a copy of the site without the film's files sails live
// (in a function: a wait at the top level is unknown to the older browsers the film is for)
(async () => {
  if (night) {
    const alone = !q.has('live') && weak();
    const { vigil } = await import('./film/vigil.js');
    window.__line = alone ? 'film' : window.__line;
    door.first = vigil(q.get('joya') ?? (HERE ? '106' : null), alone);
    if (!alone) door.first.head.then(() => import('./main.js')).catch(() => door.first.stay());
    return;
  }
  const times = () => fetch(`/film/cut.json?${Math.floor(Date.now() / 6e5)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!wanted && !scene && !q.has('year')) { // whoever sets sail before the river is down has its film meanwhile
    const [cut, { film }] = await Promise.all([Promise.race([times(), new Promise((r) => setTimeout(r, 1500, null))]), import('./film/film.js')]);
    if (cut) { door.first = film(cut, false); await door.first.head; }
    import('./main.js').catch(() => door.first?.stay());
    return;
  }
  const cut = wanted ? await times() : null;
  if (cut) {
    const { film } = await import('./film/film.js'); // written so, the build sends its stylesheet along
    film(cut);
  } else await import('./main.js');
})();
