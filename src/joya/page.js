// The page of the last night of the year, in three languages, made from the site's own index.html when the site is built
// (and on the fly by the dev server): the same scene behind the same scripts, under a head, a picture and words of its own,
// all of them in the HTML. With it come the calendar files, one for each year.
import { readFileSync } from 'node:fs';
import { LANGS, PATH, RECORDING, SITE, WORDS } from './words.js';

const YEARS = [2026, 2045];
const css = () => readFileSync(new URL('./poster.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, ' ');
const text = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function head(lang) {
  const w = WORDS[lang], url = SITE + PATH[lang], image = `${SITE}/og-joya.jpg`;
  const about = {
    '@context': 'https://schema.org', '@type': 'WebPage', name: w.name, url, description: w.description, image, inLanguage: w.html, isAccessibleForFree: true,
    isPartOf: { '@type': 'WebSite', name: 'Sakura Fantasy', alternateName: '桜幻想', url: `${SITE}/` }, author: { '@type': 'Person', name: 'Bill Chan', url: 'https://billpwchan.art/' },
  };
  return `<title>${text(w.title)}</title>
<meta name="description" content="${text(w.description)}">
<meta name="theme-color" content="#0a0e19">
<link rel="canonical" href="${url}">
${LANGS.map((l) => `<link rel="alternate" hreflang="${WORDS[l].html}" href="${SITE}${PATH[l]}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${SITE}${PATH.ja}">
<script type="application/ld+json">${JSON.stringify(about).replace(/</g, '\\u003c')}</script>
<meta property="og:type" content="website">
<meta property="og:site_name" content="桜幻想 Sakura Fantasy">
<meta property="og:locale" content="${w.locale}">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${text(w.card.title)}">
<meta property="og:description" content="${text(w.card.text)}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${text(w.card.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${text(w.card.title)}">
<meta name="twitter:description" content="${text(w.card.text)}">
<meta name="twitter:image" content="${image}">`;
}

function poster(lang) {
  const w = WORDS[lang], sp = lang === 'en' ? ' ' : '', lines = (a) => a.map((s) => `<span>${s}</span>`).join(sp);
  return `<div id="load" class="night poster">
<div class="still"><picture><source media="(orientation: portrait)" srcset="/still-bell-tall.webp"><img class="on" src="/still-bell-wide.webp" alt="${text(w.card.alt)}" fetchpriority="high"></picture></div>
<main>
${lang === 'en' ? '<p class="big" lang="ja" aria-hidden="true">除夜の鐘</p>\n' : ''}<div class="words">
<h1>${w.name}</h1>
<div class="facts">
<p>${lines(w.when)}</p>
<p>${lines(w.how)}</p>
<p>${lines([w.free])}</p>
</div>
<p class="got" hidden>${lines(w.got)}</p>
</div>
<div class="base">
<div class="acts"><button class="go"><span class="seal" lang="ja">除夜</span><span class="lbl"><b>${w.go[0]}</b><i>${w.go[1].day}</i></span></button><button class="pen"><span class="slipseal" lang="ja">一筆</span><span class="lbl"><b>${w.pen[0]}</b><i>${w.pen[1]}</i></span></button></div>
<div class="ends"><p><a class="keep" href="/joya/${YEARS[0]}.ics">${w.keep}</a><a href="/">${w.river}</a></p>
<p class="small">${w.credit[0]}${sp}${w.credit[1]} <a href="${RECORDING}" target="_blank" rel="noopener">LG</a>${lang === 'en' ? ', ' : '、'}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></p>
<nav>${LANGS.filter((l) => l !== lang).map((l) => `<a href="${PATH[l]}" hreflang="${WORDS[l].html}" lang="${WORDS[l].html}">${WORDS[l].here}</a>`).join('')}</nav></div>
</div>
</main>
</div>`;
}

// a page kept for an hour or two on its way (an edge, a browser) can ask for a bundle that a later release has replaced:
// the front page is never kept, and says which one it is now
const FRESH = `<script>
addEventListener('error', function (e) {
  if (!e.target || e.target.type !== 'module' || window.__fresh) return;
  window.__fresh = 1;
  fetch('/', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
    var m = /<script type="module"[^>]* src="\\.?(\\/assets\\/[\\w-]+\\.js)"/.exec(t);
    if (m) document.head.append(Object.assign(document.createElement('script'), { type: 'module', src: m[1] }));
  });
}, true);
</script>
`;

export function page(html, lang) {
  const swap = (from, to) => { const next = html.replace(from, () => to); if (next === html) throw new Error(`the page of the last night: index.html has no ${from}`); html = next; };
  swap(/<html lang="\w+">/, `<html lang="${WORDS[lang].html}" data-joya="${lang}">`);
  swap(/<title>[\s\S]*?<meta name="twitter:image"[^>]*>/, head(lang));
  swap('</style>', `</style>\n<style>${css()}</style>\n${FRESH}`);
  swap(/<div id="load">[\s\S]*?<div class="boot">[^<]*<\/div><\/div>/, poster(lang));
  swap(/<script>\n\/\* what the title opens on[\s\S]*?<\/script>\n/, '');
  swap(/<script>\n\/\* the valley takes a while to come down, so[\s\S]*?<\/script>\n/, '');
  return html.replace(/(src|href)="\.\//g, '$1="/');
}

const calendar = (y) => `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Sakura Fantasy//Joya//EN
METHOD:PUBLISH
BEGIN:VEVENT
UID:joya-${y}@sakura.billpwchan.art
DTSTAMP:20261226T000000Z
DTSTART:${y}1231T230600
DTEND:${y + 1}0101T000100
SUMMARY:除夜の鐘 · The bell of New Year's Eve
DESCRIPTION:108 strokes\\, one every half minute\\; the last falls just after
  midnight. ${SITE}/joya/?ref=cal
URL:${SITE}/joya/?ref=cal
TRANSP:TRANSPARENT
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:除夜の鐘
TRIGGER:-PT5M
END:VALARM
END:VEVENT
END:VCALENDAR
`.replace(/\n/g, '\r\n');

export function joya() {
  const files = {};
  for (let y = YEARS[0]; y <= YEARS[1]; y++) files[`joya/${y}.ics`] = calendar(y);
  return {
    name: 'joya',
    generateBundle: { order: 'post', handler(_, bundle) {
      const html = String(bundle['index.html'].source);
      for (const l of LANGS) this.emitFile({ type: 'asset', fileName: `${PATH[l].slice(1)}index.html`, source: page(html, l) });
      for (const [fileName, source] of Object.entries(files)) this.emitFile({ type: 'asset', fileName, source });
    } },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url.split('?')[0], lang = LANGS.find((l) => PATH[l] === path), ics = files[path.slice(1)];
        if (ics) { res.setHeader('Content-Type', 'text/calendar'); res.end(ics); return; }
        if (!lang) { next(); return; }
        try {
          res.setHeader('Content-Type', 'text/html');
          res.end(await server.transformIndexHtml(req.url, page(readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), lang)));
        } catch (e) { next(e); }
      });
    },
  };
}
