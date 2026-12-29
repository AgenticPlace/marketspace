#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 BANKON. All rights preserved.
"""build_main_docs.py: the book of the main site, deploy/main-pages/docs/, from docs/main/*.md.

  python3 deploy/build_main_docs.py            write the pages
  python3 deploy/build_main_docs.py --check    only say whether they are up to date and every link leads somewhere

docs/main/index.md is the manifest, as docs/index.md is for the testnet book, and that book's own renderer draws both, so
they look the same. The build stops when a chapter is missing from the manifest or a link or anchor leads nowhere."""
import html, json, posixpath, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; SRC = ROOT / 'docs/main'; PAGES = ROOT / 'deploy/main-pages'; OUT = PAGES / 'docs'
sys.path.insert(0, str(ROOT / 'docs/review')); from build import Renderer, REPO, plain, strip_h1   # noqa: E402
LIVE = 'https://agenticplace.pythai.net/marketspace/main/'; E = lambda t: html.escape(t, quote=True)
# pages of the live site that are kept outside this repository's main-pages
ELSEWHERE = {'address.html', 'sandbox.html', 'register.html', 'verify.html', 'thot-lookup.html', 'agent.mjs', '../index.html', '../docs/index.html'}
front = (PAGES / 'index.html').read_text()
def stamp(f):
    m = re.search(re.escape(f) + r'\?v=[0-9a-f]+', front); return m.group(0) if m else f

def manifest():
    parts = []
    for line in (SRC / 'index.md').read_text().split('\n'):
        if line.startswith('## '): parts.append((line[3:].strip(), []))
        m = re.match(r'^- \[([^\]]+)\]\(([\w-]+\.md)\):\s*(.*)$', line)
        if m and parts: parts[-1][1].append((m.group(2), m.group(1), m.group(3)))
    return parts
PARTS = manifest(); CHAPTERS = [c for _, cs in PARTS for c in cs]; FILES = [c[0] for c in CHAPTERS]
bad = [f'{p.name} is not in the manifest' for p in SRC.glob('*.md') if p.name not in FILES + ['index.md']] + [f'{f} is listed and missing' for f in FILES if not (SRC / f).exists()] + [f'{f} is listed twice' for f in set(FILES) if FILES.count(f) > 1]
if bad: raise SystemExit('\n'.join(bad))
out_of = lambda f: f[:-3] + '.html'; links = []

def linker(src):
    def link(u):
        if u.startswith(LIVE):
            t = u[len(LIVE):] or 'index.html'; name, _, frag = t.partition('#'); name = name.split('?')[0]
            if name not in ELSEWHERE and not (PAGES / name).is_file(): bad.append(f'{src}: no page {name}')
            elif frag and name not in ELSEWHERE and f'id="{frag}"' not in (PAGES / name).read_text(): bad.append(f'{src}: no #{frag} in {name}')
            return posixpath.normpath('../' + t.split('?')[0].split('#')[0]) + t[len(t.split('?')[0].split('#')[0]):]
        if re.match(r'https?:|#', u): return u
        name, _, frag = u.partition('#')
        if name != 'index.md' and name not in FILES: bad.append(f'{src}: no chapter {name}')
        links.append((src, name, frag)); return out_of(name) + ('#' + frag if frag else '')
    return link

def side(cur):
    rows = [f'<a class="head" href="index.html"{"" if cur else " aria-current=page"}>Contents</a>']
    for title, cs in PARTS:
        if cs: rows.append(f'<details{" open" if not cur or any(c[0] == cur for c in cs) else ""}><summary>{E(title)}</summary><div>' + ''.join(f'<a href="{out_of(f)}"{" aria-current=page" if f == cur else ""}>{E(t)}</a>' for f, t, _ in cs) + '</div></details>')
    return '<nav class="toc" aria-label="The book">' + ''.join(rows) + '</nav>'

def pager(cur):
    i = FILES.index(cur); a = lambda c, w: f'<a href="{out_of(c[0])}"><small>{w}</small>{E(c[1])}</a>' if c else '<span></span>'
    return f'<nav class="pager" aria-label="Previous and next">{a(CHAPTERS[i - 1] if i else None, "Previous")}{a(CHAPTERS[i + 1] if i + 1 < len(CHAPTERS) else None, "Next")}</nav>'

def page(name, title, desc, main):
    url = LIVE + 'docs/' + ('' if name == 'index.html' else name); img = LIVE.replace('main/', '') + 'gfx/og-drawbridge.png'
    crumbs = [('AgenticPlace Marketspace', LIVE.replace('main/', '')), ('mindX names and agents', LIVE), ('Documentation', LIVE + 'docs/')] + ([] if name == 'index.html' else [(title, url)])
    ld = {'@context': 'https://schema.org', '@graph': [{'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(crumbs)]},
        {'@type': 'TechArticle', 'headline': title, 'description': desc, 'url': url, 'publisher': {'@type': 'Organization', 'name': 'AgenticPlace'}}]}
    whole = title if name == 'index.html' else title + ' · AgenticPlace main documentation'
    return f'''<!DOCTYPE html>
<!-- written by deploy/build_main_docs.py from docs/main/; edit those files, not this page -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{E(whole)}</title>
<link rel="stylesheet" href="../{stamp('../ap.css')}">
<link rel="stylesheet" href="docs.css">
<meta name="description" content="{E(desc)}">
<link rel="canonical" href="{url}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<meta name="theme-color" content="#0E1117" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f6f8f7" media="(prefers-color-scheme: light)">
<link rel="icon" href="../../gfx/fav/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" sizes="96x96" href="../../gfx/fav/favicon-96.png">
<link rel="apple-touch-icon" sizes="180x180" href="../../gfx/fav/apple-touch-icon.png">
<meta property="og:type" content="article">
<meta property="og:site_name" content="AgenticPlace Marketspace">
<meta property="og:title" content="{E(whole)}">
<meta property="og:description" content="{E(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{img}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False, separators=(',', ':')).replace('<', chr(92) + 'u003c')}</script>
</head>
<body>
<script src="../{stamp('../ap-shell.js')}" data-root="../../" data-page="docs"></script>
<script src="docs-bar.js"></script>
<div class="wrap layout">{side(None if name == 'index.html' else name[:-5] + '.md')}
<main class="doc">{main}</main></div>
</body>
</html>
'''

made, anchors = {}, {}
for f in ['index.md'] + FILES:
    r = Renderer(linker(f)); body = r.render((SRC / f).read_text()); title = html.unescape(plain(r.toc[0][1])); anchors[f] = {s for _, _, s in r.toc}
    body = strip_h1(body); top = f'<h1>{E(title)}</h1>\n'
    if f == 'index.md': desc = 'How to get a mindx.eth name, an agent token, its memory and its page, what each costs, and what is and is not checked.'
    else:
        desc = next(c[2] for c in CHAPTERS if c[0] == f); desc = desc[0].upper() + desc[1:]; h2 = [(t, s) for l, t, s in r.toc if l == 2]
        top += f'<p class="muted">{E(desc)}</p>' + ('<p class="muted">On this page: ' + ' · '.join(f'<a href="#{s}">{plain(t)}</a>' for t, s in h2) + '</p>' if len(h2) > 2 else '') + '\n'
        body += f'\n<p class="muted src"><a href="{REPO}blob/main/docs/main/{f}" rel="noopener" target="_blank">The source of this page</a></p>\n' + pager(f)
    made[out_of(f)] = page(out_of(f), title, desc, top + body)
bad += [f'{s}: no #{a} in {n}' for s, n, a in links if a and a not in anchors.get(n, ())]
if bad: raise SystemExit('\n'.join(bad))
stale = [n for n, t in made.items() if not (OUT / n).exists() or (OUT / n).read_text() != t] + [p.name for p in OUT.glob('*.html') if p.name not in made]
if '--check' in sys.argv: raise SystemExit('out of date: ' + ', '.join(stale) if stale else 0)
OUT.mkdir(exist_ok=True)
for n, t in made.items(): (OUT / n).write_text(t)
print(f'{len(made)} pages in {OUT.relative_to(ROOT)}, {len(links)} links between chapters' + (f'; not made here any more: {[s for s in stale if s not in made]}' if [s for s in stale if s not in made] else ''))
