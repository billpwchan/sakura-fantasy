#!/usr/bin/env python3
# Re-cut public/fonts/ShipporiMinchoB1-*.woff2 to the characters the site can print. Run after changing any
# Japanese copy: a character missing from the cut falls back to the system Mincho.
# The Chinese page of the last night (src/joya/words.js) has a cut of its own, NotoSerifSC-*.woff2, from the same run.
# With --hand, also fetches public/fonts/hand/ and writes src/joya/hand.css: both faces whole, in the slices Google Fonts
# serves them in, for the notes visitors write; a browser takes only the slices a note needs.
# needs: pip install fonttools brotli
import pathlib, re, subprocess, sys, tempfile, urllib.parse, urllib.request

root = pathlib.Path(__file__).resolve().parent.parent
src = [root / 'index.html'] + [p for p in (root / 'src').rglob('*') if p.suffix in ('.js', '.css', '.json', '.html')]
words = (root / 'src/joya/words.js').read_text(encoding='utf-8')
chinese = re.search(r"\n  zh: \{.*?\n  \},", words, re.S)[0]  # it has a face of its own
text = ''.join(p.read_text(encoding='utf-8', errors='ignore') for p in src if not p.name.startswith('._')).replace(chinese, '')
text += ''.join(chr(c) for c in range(0x20, 0x7f)) + '、。・「」『』〜ー（）：！？…—–‘’“”'
chars = ''.join(sorted({c for c in text if ord(c) >= 0x20}))

tmp = pathlib.Path(tempfile.mkdtemp())
(tmp / 'chars.txt').write_text(chars)
for weight, name in [(400, 'Regular'), (600, 'SemiBold'), (800, 'ExtraBold')]:
    ttf = tmp / f'{name}.ttf'
    url = f'https://raw.githubusercontent.com/google/fonts/main/ofl/shipporiminchob1/ShipporiMinchoB1-{name}.ttf'
    ttf.write_bytes(urllib.request.urlopen(url).read())
    out = root / 'public' / 'fonts' / f'ShipporiMinchoB1-{weight}.woff2'
    subprocess.run([sys.executable, '-m', 'fontTools.subset', str(ttf), f'--text-file={tmp / "chars.txt"}', '--flavor=woff2',
                    '--layout-features=*', '--no-hinting', '--desubroutinize', f'--output-file={out}'], check=True)
    print(out.name, out.stat().st_size)
print(len(chars), 'characters')


def google(query):
    agent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
    return urllib.request.urlopen(urllib.request.Request(f'https://fonts.googleapis.com/css2?{query}', headers={'User-Agent': agent})).read().decode()


zh = ''.join(sorted(set(chinese) | set('0123456789，。；：？！“”‘’（）《》、·—…')))
for weight in (600, 900):
    css = google(f'family=Noto+Serif+SC:wght@{weight}&text={urllib.parse.quote(zh)}')
    out = root / 'public' / 'fonts' / f'NotoSerifSC-{weight}.woff2'
    out.write_bytes(urllib.request.urlopen(re.search(r'url\((https[^)]+)\)', css)[1]).read())
    print(out.name, out.stat().st_size)

if '--hand' in sys.argv:
    folder = root / 'public' / 'fonts' / 'hand'
    folder.mkdir(exist_ok=True)
    rules = ['/* written by scripts/subset_fonts.py --hand */']
    for family, name, key in [('Shippori+Mincho+B1', 'Shippori Hand', 's'), ('Noto+Serif+SC', 'Noto Serif SC Hand', 'c')]:
        n = 0
        for face in re.findall(r'@font-face \{.*?\}', google(f'family={family}:wght@600'), re.S):
            url, span = re.search(r'url\(([^)]+)\)', face)[1], re.search(r'unicode-range: ([^;]+);', face)[1]
            if span.upper().startswith('U+1F'):
                continue  # emoji: the visitor's own
            n += 1
            (folder / f'{key}{n}.woff2').write_bytes(urllib.request.urlopen(url).read())
            rules.append(f"@font-face {{ font-family: '{name}'; font-weight: 600; font-display: swap; src: url('/fonts/hand/{key}{n}.woff2') format('woff2'); unicode-range: {span}; }}")
        print(name, n, 'slices')
    (root / 'src/joya/hand.css').write_text('\n'.join(rules) + '\n')
