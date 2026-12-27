"""Rebuild the question bank, offline cache version and optional portable copy."""
import argparse
import base64
import csv
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HEADER = ['Téma', 'Otázka', 'Správně', 'Chybně 1', 'Chybně 2', 'Chybně 3', 'Rodinná', 'Vysvětlení', 'Obtížnost', 'Původní mix']


def normalize(s):
    return ' '.join(s.lower().split())


def build_bank():
    questions = []
    seen = set()
    with (ROOT / 'Na-tahu.csv').open(encoding='utf-8-sig', newline='') as source:
        rows = csv.reader(source, delimiter=';', strict=True)
        if next(rows, []) != HEADER:
            raise ValueError('Chybí záhlaví s deseti sloupci.')
        for i, row in enumerate(rows, 2):
            if not row:
                continue
            row = [v.strip() for v in row]
            if (len(row) != 10 or not all(row[:6]) or row[6] not in ('0', '1')
                    or row[8] not in ('1','2','3','4') or row[9] not in ('0', '1')):
                raise ValueError(f'Řádek {i} má chybné nebo prázdné pole.')
            limits = (28, 155, 40, 40, 40, 40, 1, 190, 1, 1)
            for cell, limit in zip(row, limits):
                if len(cell.encode('utf-16-le')) // 2 > limit or re.search(r'^[=+@-]|[\r\n]', cell):
                    raise ValueError(f'Řádek {i} obsahuje neplatný nebo dlouhý text.')
            prompt = normalize(row[1])
            if row[0] in ('*', ':kids', ':own') or prompt in seen or len(set(map(normalize, row[2:6]))) < 4:
                raise ValueError(f'Řádek {i} má vyhrazené téma nebo opakovanou otázku či odpověď.')
            seen.add(prompt)
            questions.append(json.dumps(row, ensure_ascii=False))
    if not questions:
        raise ValueError('Sada otázek je prázdná.')
    js = 'const questions=[\n' + ',\n'.join(questions) + '\n];\n'
    (ROOT / 'questions.js').write_text(js, encoding='utf-8')
    print(f'Počet otázek je {len(questions)}.')


def version_cache():
    path = ROOT / 'sw.js'
    js = path.read_text(encoding='utf-8')
    template = re.sub(r"const release=prefix\+'[^']+';", "const release=prefix+'VERSION';", js)
    if "prefix+'VERSION'" not in template:
        raise ValueError('Zkontrolujte formát verze v sw.js.')
    digest = hashlib.sha256(template.encode())
    for name in re.findall(r"'([^']+)'", template.split('const files=[')[1].split('];')[0]):
        digest.update((ROOT / name).read_bytes())
    version = digest.hexdigest()[:16]
    path.write_text(template.replace("prefix+'VERSION'", f"prefix+'{version}'"), encoding='utf-8')


def data_uri(filename, mime):
    encoded = base64.b64encode((ROOT / filename).read_bytes()).decode('ascii')
    return f'data:{mime};base64,{encoded}'


def portable(out):
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    html = re.sub(r'<link rel="(manifest|apple-touch-icon)".*?>\n', '', html)
    html = html.replace('href="icon.svg"', 'href="' + data_uri('icon.svg', 'image/svg+xml') + '"')
    css = (ROOT / 'style.css').read_text(encoding='utf-8')
    for f in ROOT.glob('*.woff2'):
        css = css.replace(f'url({f.name})', 'url(' + data_uri(f, 'font/woff2') + ')')
    license_text = (ROOT / 'OFL.txt').read_text(encoding='utf-8')
    html = html.replace('<link rel="stylesheet" href="style.css">',
                        '<style>\n/*\n' + license_text + '\n*/\n' + css + '</style>')
    clips = {f.stem: data_uri(f, 'audio/mpeg') for f in sorted((ROOT / 'audio').glob('*.mp3')) if f.stem != 'lounge'}
    for script in ('questions.js', 'obtiznost.js', 'art.js', 'game.js'):
        code = (ROOT / script).read_text(encoding='utf-8')
        code = re.sub(r'</script', lambda m: '<\\/' + m.group(0)[2:], code, flags=re.I)
        audio = '<script>window.embeddedAudio=' + json.dumps(clips) + '</script>' if script == 'game.js' else ''
        html = html.replace(f'<script src="{script}"></script>', audio + '<script>\n' + code + '\n</script>')
    if out.resolve() == ROOT / 'index.html' or out.suffix.lower() != '.html':
        raise ValueError('Zvolte pro export samostatný soubor HTML.')
    out.write_text(html, encoding='utf-8')
    print(out)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html', type=Path, help='Cesta pro export hry v jediném HTML souboru')
    args = parser.parse_args()
    build_bank()
    version_cache()
    if args.html:
        portable(args.html)
