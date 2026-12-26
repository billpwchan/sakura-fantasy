// The note itself, on the small ruled paper Japan keeps for a line or two (一筆箋): the same sheet for whoever writes it
// and for whoever it reaches. Japanese and Chinese run down it, English across. What a visitor wrote is set as text, never
// as markup; hand.css brings the characters that the site's own cut of the type does not hold, a few at a time.
import './sheet.css';
import { PATH, SITE, WORDS } from './words.js';
import { clean, cut, pack } from './note.js';

const make = (tag, cls = '', text = null, more = {}) => { const e = Object.assign(document.createElement(tag), more); if (cls) e.className = cls; if (text !== null) e.textContent = text; return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hand = () => import('./hand.css').catch(() => {});

function sheet(lang) {
  const leaf = make('div', 'leaf', null, { lang: WORDS[lang].html }), to = make('div', 'to'), line = make('div', 'line');
  leaf.append(to, line, make('span', 'chop', '除夜', { lang: 'ja' }));
  return { leaf, to, line };
}
// a longer line is written smaller; the rules stay where they are
function fit(box, name) {
  for (let k = 1; k > 0.5; k -= 0.06) {
    box.style.setProperty(name, k.toFixed(2));
    if (box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1) return;
  }
}

// letter by letter, in the order it was written; afterwards it is plain text again, because a letter that has been
// animated stays a layer of its own
function ink(e, text, from, step) {
  const parts = text.match(/[\x21-\x7e\u00a1-\u024f\u2018-\u201d]+|[\s\S]/gu) ?? [];
  e.replaceChildren(...parts.map((t, i) => { const s = make('span', 'inked', t); s.style.animationDelay = `${(from + i * step).toFixed(2)}s`; return s; }));
  const end = from + parts.length * step;
  setTimeout(() => { e.textContent = text; }, (end + 2) * 1000);
  return end;
}

// the note that came with the address, ready to be hung in the scene; `written` when it has been read once already
export async function note({ to, line }, lang, home) {
  const s = sheet(lang), [before, after] = WORDS[lang].to, name = `${before}${before && to ? ' ' : ''}${to}${after}`;
  const box = make('div', `missive of-${lang}`);
  box.append(s.leaf);
  s.to.textContent = to ? name : '';
  s.line.textContent = line;
  await hand();
  home.append(box);
  await Promise.race([wait(80).then(() => document.fonts.ready), wait(4000)]);
  fit(s.to, '--n'); fit(s.line, '--k');
  return {
    box,
    show(written = false) {
      if (!written) ink(s.line, line, ink(s.to, s.to.textContent, 1.5, 0.16) + 0.5, lang === 'en' ? 0.24 : 0.15);
      requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('in')));
    },
    async fold() { box.classList.remove('in'); box.classList.add('fold'); await wait(1500); box.remove(); },
  };
}

// writing one. `reply`: to somebody whose note has just been read
export function compose({ lang, reply = false, onclose }) {
  hand();
  const w = WORDS[lang], view = make('section', `write of-${lang}`, null, { lang: w.html }), s = sheet(lang);
  view.setAttribute('aria-label', w.pen[0]);
  const field = (kind, label) => {
    const grow = make('span', 'grow'), t = make('textarea', '', null, { rows: 1, placeholder: label, spellcheck: false, autocomplete: 'off' });
    t.setAttribute('aria-label', label);
    grow.append(t);
    const see = () => {
      if (!t.composing) { const v = cut(t.value, kind); if (v !== t.value) { const at = t.selectionStart; t.value = v; t.setSelectionRange(at, at); } }
      grow.dataset.v = t.value || label;
      fit(kind === 'to' ? s.to : s.line, kind === 'to' ? '--n' : '--k');
      changed();
    };
    t.addEventListener('compositionstart', () => { t.composing = true; });
    t.addEventListener('compositionend', () => { t.composing = false; see(); });
    t.addEventListener('input', see);
    return { grow, t, see };
  };
  let changed = () => {};
  const to = field('to', w.hint[0]), line = field('line', w.hint[1]);
  to.t.enterKeyHint = 'next';
  to.t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); line.t.focus(); } });
  if (w.to[0]) s.to.append(make('span', '', w.to[0]));
  s.to.append(to.grow);
  if (w.to[1]) s.to.append(make('span', '', w.to[1]));
  s.line.append(line.grow);

  // lines to start from; one's own words are kept beside them when one of these is tried on
  const lines = make('div', 'lines'), given = reply ? [w.reply, ...w.lines.slice(0, 4)] : w.lines;
  lines.setAttribute('role', 'group');
  lines.setAttribute('aria-label', w.choose);
  const choice = (text) => {
    const b = make('button', '', null, { type: 'button' });
    b.append(...text.split('\n').map((l) => make('span', '', l)));
    b.text = text;
    b.addEventListener('click', () => {
      const now = line.t.value;
      if (now.trim() && ![...lines.children].some((x) => x.text === now)) { lines.querySelector('.own')?.remove(); const own = choice(now); own.classList.add('own'); lines.append(own); }
      line.t.value = text;
      line.see();
    });
    return b;
  };
  lines.append(...given.map(choice));

  const touch = matchMedia('(pointer: coarse)').matches && !!navigator.share;
  const send = make('button', 'send', null, { type: 'button' }), said = make('span', 'lbl'), went = make('div', 'went');
  send.append(make('span', 'seal', '送る', { lang: 'ja' }), said);
  said.setAttribute('aria-live', 'polite');
  const say = ([a, b]) => said.replaceChildren(make('b', '', a), make('i', '', b));
  const link = make('a', 'link', null, { target: '_blank', rel: 'noopener' }), look = make('a', 'look', w.look, { target: '_blank', rel: 'noopener' });
  went.append(link, look);
  changed = () => {
    for (const b of lines.children) b.classList.toggle('on', b.text === line.t.value);
    view.classList.remove('sent');
    view.classList.toggle('empty', !clean(line.t.value, 'line'));
    say(touch ? w.send : w.copy);
  };
  const address = () => `${/\.billpwchan\.art$/.test(location.hostname) ? SITE : location.origin}${PATH[lang]}#${pack(to.t.value, line.t.value)}`;
  async function copy(url) {
    try { await navigator.clipboard.writeText(url); return true; } catch { /* an old browser, or a page inside an app */ }
    const t = make('textarea', '', null, { value: url, readOnly: true });
    Object.assign(t.style, { position: 'fixed', opacity: '0' });
    document.body.append(t);
    t.select();
    t.setSelectionRange(0, url.length);
    try { return document.execCommand('copy'); } catch { return false; } finally { t.remove(); }
  }
  send.addEventListener('click', async () => {
    if (!clean(line.t.value, 'line')) { line.t.focus(); return; }
    const url = address(), name = clean(to.t.value, 'to');
    let how = '';
    if (touch) {
      try { await navigator.share({ title: w.card.title, text: name ? `${w.to[0]}${w.to[0] && ' '}${name}${w.to[1]}` : undefined, url }); how = 'sent'; } catch (e) { if (e.name === 'AbortError') return; }
    }
    if (!how) how = (await copy(url)) ? 'copied' : 'byHand';
    link.href = look.href = url;
    link.textContent = how === 'byHand' ? url : url.replace('https://', '');
    say(w[how]);
    view.classList.add('sent');
    view.classList.toggle('byhand', how === 'byHand');
  });

  const back = make('button', 'back', w.back, { type: 'button' });
  const close = () => { removeEventListener('keydown', esc, true); view.classList.remove('in'); setTimeout(() => view.remove(), 700); onclose?.(); };
  const esc = (e) => { if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); close(); } };
  addEventListener('keydown', esc, true);
  back.addEventListener('click', close);
  // the scene has keys of its own: what is typed here is not for the oar
  for (const k of ['keydown', 'keyup']) view.addEventListener(k, (e) => e.stopPropagation());

  const beside = make('div', 'beside'), off = make('div', 'off');
  off.append(send, went);
  beside.append(lines, off);
  view.append(s.leaf, beside, back);
  document.body.append(view);
  line.t.value = given[0];
  to.see(); line.see();
  document.fonts?.ready.then(() => { to.see(); line.see(); });
  requestAnimationFrame(() => requestAnimationFrame(() => { view.classList.add('in'); if (!matchMedia('(pointer: coarse)').matches) to.t.focus({ preventScroll: true }); }));
  return { view, close };
}
