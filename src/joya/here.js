// Whether this is the page of the last night (/joya/, built by page.js), in which language, and the note its address
// carries. The page lies a folder or two below the site, so the scene asks for its files from the root there; anywhere
// else it asks beside the page, which is how the packaged wallpaper finds them.
import { unpack } from './note.js';

const doc = globalThis.document;
export const HERE = doc?.documentElement.dataset.joya ?? '';
export const ROOT = HERE ? '/' : './';
export const HOME = globalThis.location?.href;
export const NOTE = HERE ? unpack(location.hash) : null;
const mine = (globalThis.navigator?.language ?? '').slice(0, 2);
export const LANG = HERE || (mine === 'ja' || mine === 'zh' ? mine : 'en');
if (HERE) addEventListener('hashchange', () => location.reload()); // another note opened in the same tab
