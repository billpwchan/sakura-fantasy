// A note for one person: a name and a short line, carried whole in the part of the address after the #, which no browser
// sends to a server. Whatever comes out of an address was written by a stranger: it is cut to length, stripped of
// addresses and of characters that steer the text around them, and only ever set as text.
const CAP = { to: 24, line: 84 }, ROWS = 3; // a Latin letter counts one and a Japanese or Chinese character two

const wide = (g) => (g.codePointAt(0) >= 0x1100 ? 2 : 1);
const split = globalThis.Intl?.Segmenter ? (s) => Array.from(new Intl.Segmenter().segment(s), (x) => x.segment) : (s) => [...s];
// no longer than it may be, in length and in rows; what is being typed is otherwise left alone
export function cut(s, kind) {
  let out = '', n = 0, rows = 1;
  for (const g of split(s)) {
    if (g === '\n' && (kind === 'to' || ++rows > ROWS)) continue;
    n += g === '\n' ? 0 : wide(g);
    if (n > CAP[kind]) break;
    if (g.length < 24) out += g; // (a letter under a tower of marks)
  }
  return out;
}

export function clean(text, kind) {
  let s = String(text ?? '').slice(0, 1500).normalize('NFC').replace(/\r\n?|[\u2028\u2029]/g, '\n');
  s = s.replace(/(?![\n\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, (c) => (c === '\t' ? ' ' : ''))
    .replace(/(\p{M}{3})\p{M}+/gu, '$1')
    .replace(/\b[a-z][a-z\d+.-]*:\/\/\S*|\bwww\.\S*|[\w@-]+(?:\.[\w-]+)*\.(?:(?:com|net|org|info|biz|xyz|top|shop|site|online|app|dev|link|click|icu|vip|cn|jp|hk|tw|ru|io|co|cc|ly|gl)(?![\w-])|[a-z]{2,}\/)\S*/gi, '')
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
  s = s.replace(/\n+/g, '\n');
  return cut(kind === 'to' ? s.replace(/\n/g, ' ') : s, kind).trim();
}

const tail = (bytes) => String.fromCharCode(97 + bytes.reduce((n, b) => (n * 31 + b) % 9973, 7) % 26);
// its last letter is a check, so that a link cut short on its way opens the page and not half a sentence
export function pack(to, line) {
  const bytes = new TextEncoder().encode(`${clean(to, 'to')}\n${clean(line, 'line')}`);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + tail(bytes);
}
export function unpack(hash) {
  const s = String(hash).replace(/^#/, '');
  if (!/^[\w-]{6,2400}$/.test(s)) return null;
  try {
    const bytes = Uint8Array.from(atob(s.slice(0, -1).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    if (tail(bytes) !== s.at(-1)) return null;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes), at = text.indexOf('\n');
    const line = at < 0 ? '' : clean(text.slice(at + 1), 'line');
    return line ? { to: clean(text.slice(0, at), 'to'), line } : null;
  } catch { return null; }
}
