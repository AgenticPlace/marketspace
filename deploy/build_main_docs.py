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
        if name in EXTRA: return u
        if name != 'index.md' and name not in FILES: bad.append(f'{src}: no chapter {name}')
        links.append((src, name, frag)); return out_of(name) + ('#' + frag if frag else '')
    return link

def under(f):
    """the pages that hang below a chapter: each contract's source below Sources, each document below Records"""
    d = SOL if f == 'sources.md' else REC if f == 'records.md' else {}
    return {v[0]: v[1] for v in sorted(d.values(), key=lambda v: v[1].lower())}

def sub(f, here):
    u = under(f)
    if not u: return ''
    return f'<details class="sub"{" open" if here in u else ""}><summary>{len(u)} {"sources" if f == "sources.md" else "records"}</summary><div>' + ''.join(f'<a href="{p}"{" aria-current=page" if p == here else ""}>{E(n)}</a>' for p, n in u.items()) + '</div></details>'

def side(cur, here=None):
    rows = [f'<a class="head" href="index.html"{"" if cur else " aria-current=page"}>Contents</a>']
    for title, cs in PARTS:
        if cs: rows.append(f'<details{" open" if not cur or any(c[0] == cur for c in cs) else ""}><summary>{E(title)}</summary><div>' + ''.join(f'<a href="{out_of(f)}"{" aria-current=page" if f == cur and not (here in under(f)) else ""}>{E(t)}</a>' + sub(f, here) for f, t, _ in cs) + '</div></details>')
    return '<nav class="toc" aria-label="The book">' + ''.join(rows) + '</nav>'

def pager(cur):
    i = FILES.index(cur); a = lambda c, w: f'<a href="{out_of(c[0])}"><small>{w}</small>{E(c[1])}</a>' if c else '<span></span>'
    return f'<nav class="pager" aria-label="Previous and next">{a(CHAPTERS[i - 1] if i else None, "Previous")}{a(CHAPTERS[i + 1] if i + 1 < len(CHAPTERS) else None, "Next")}</nav>'

def page(name, title, desc, main, cur=None):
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
<div class="wrap layout">{side(None if name == 'index.html' else cur or name[:-5] + '.md', name)}
<main class="doc">{main}</main></div>
<script src="docs-toc.js"></script>
<script src="docs-rage.js"></script>
{'<script type="module" src="docs-price.js"></script>' + chr(10) if name == 'start.html' else ''}</body>
</html>
'''

# ---- the mainnet map, the sources and the records: pages written from files, never by hand ----
import hashlib
MAP = json.loads((SRC / 'mainnet.json').read_text()); RECORDS = json.loads((SRC / 'records.json').read_text())
sha = lambda rel: hashlib.sha256((ROOT / rel).read_bytes()).hexdigest()
SOL = {}                                                     # source file -> (page, title, companion description)
for g in MAP['groups']:
    for c in g['contracts']:
        if c.get('sol') and c['sol'] not in SOL: SOL[c['sol']] = ('src-' + c['id'] + '.html', c['name'], c.get('md'))
for r in RECORDS.get('sources', []): SOL.setdefault(r['sol'], ('src-' + r['id'] + '.html', r['title'], r.get('md')))
REC = {r['md']: ('rec-' + r['id'] + '.html', r['title'], r.get('note', '')) for r in RECORDS['records']}
BYPATH = {**{k: v[0] for k, v in SOL.items()}, **{k: v[0] for k, v in REC.items()}, **{v[2]: v[0] for v in SOL.values() if v[2]}}
EXTRA = set(BYPATH.values()) | {'suite/mainnet.json', 'llms.txt', 'llms-full.txt'}
def chain_link(chain, a): return f'[{a}]({MAP["chains"][chain]["explorer"]}{a})'
def table(gid):
    g = next(x for x in MAP['groups'] if x['id'] == gid); rows = ['| Contract | What it does | Address | Source |', '|---|---|---|---|']
    for c in g['contracts']:
        src = f'[read it]({SOL[c["sol"]][0]})' if c.get('sol') else 'not ours'
        if g['state'] == 'live': a = chain_link(g['chain'], c['address'])
        elif g['state'] == 'planned': a = f'`{c["address"]}`, **not deployed**' + (f'; on the test networks: {chain_link(g["testnet"]["chains"][0], c["testnetAddress"])}' if c.get('testnetAddress') else '')
        else: a = f'`{c["address"]}`, never deployed'
        rows.append(f'| {c["name"]}{"" if c.get("ours", True) else " (**not ours**)"} | {c["does"]} | {a} | {src} |')
    return '\n'.join(rows)
def mints():
    where = {'1': 'Ethereum', '8453': 'Base', 'arweave': 'Arweave', 'solana': 'Solana, through ar.io'}
    rows = ['| Part | What is minted | Chain | Contract and call | You pay |', '|---|---|---|---|---|']
    return '\n'.join(rows + [f'| **{m["part"]}** | {m["what"]} | {where[m["chain"]]} | {(m["contract"] + ": ") if m["contract"] else ""}`{m["call"]}` | {m["pays"]} |' for m in MAP['mints']])
def sources_index():
    out = []
    for g in MAP['groups']:
        mine = [c for c in g['contracts'] if c.get('sol')]
        if mine: out += [f'### {g["title"]}', ''] + [f'- [{c["name"]}]({SOL[c["sol"]][0]}): {c["does"]}. `{c["sol"].replace("bridge/paibridge/", "PAIbridge: ")}`' for c in mine] + ['']
    extra = [r for r in RECORDS.get('sources', [])]
    if extra: out += ['### Parts the contracts above are built from', ''] + [f'- [{r["title"]}]({SOL[r["sol"]][0]}): {r["does"]}' for r in extra] + ['']
    return '\n'.join(out)
def records_index(): return '\n'.join(f'- [{t}]({pg}){": " + n if n else ""}' for _, (pg, t, n) in REC.items())
def expand(md):
    md = re.sub(r'<!-- map:([\w-]+) -->', lambda m: table(m.group(1)), md)
    return md.replace('<!-- mints -->', mints()).replace('<!-- sources -->', sources_index()).replace('<!-- records -->', records_index())
def foreign(rel):
    """Links inside a file written for another place: to its page here when it has one, to the public repository when the file is there, else to the list of sources."""
    base = posixpath.dirname(rel)
    def link(u):
        if re.match(r'https?:|mailto:', u): return u
        if u.startswith('#'): return u
        name, _, frag = u.partition('#'); t = posixpath.normpath(posixpath.join(base, name))
        if t in BYPATH: return BYPATH[t] + ('#' + frag if frag and t.endswith('.md') else '')
        if (ROOT / t).exists() and not t.startswith('bridge/paibridge/'): return REPO + ('tree' if (ROOT / t).is_dir() else 'blob') + '/main/' + t
        return 'sources.html'
    return link
def meta(rel, extra=''):
    where = ('PAIbridge, ' + rel[len('bridge/paibridge/'):]) if rel.startswith('bridge/paibridge/') else rel
    return f'<p class="muted">{E(where)} · sha256 <code>{sha(rel)[:16]}…</code>{extra}</p>\n'
def generated():
    out = {}
    for rel, (pg, title, md) in SOL.items():
        text = (ROOT / rel).read_text(); body = f'<h1>{E(title)}: the source</h1>\n' + meta(rel, f' · {text.count(chr(10))} lines · <a href="raw/{pg[4:-5]}.sol">the file alone</a>')
        if md and (ROOT / md).exists():
            r = Renderer(foreign(md)); body += '<details open><summary>Its description, as kept beside the source</summary>\n' + strip_h1(r.render((ROOT / md).read_text())) + '</details>\n'
        body += f'<h2 id="source">Source</h2>\n<pre class="sol"><code>{html.escape(text)}</code></pre>\n<p class="muted src"><a href="sources.html">All sources</a></p>'
        out[pg] = page(pg, title + ': the source', f'The Solidity source of {title}, whole, with its description.', body, 'sources.md')
    for rel, (pg, title, note) in REC.items():
        r = Renderer(foreign(rel)); inner = strip_h1(r.render((ROOT / rel).read_text()))
        body = f'<h1>{E(title)}</h1>\n' + meta(rel) + (f'<blockquote><p>{Renderer(lambda u: out_of(u) if u.endswith(".md") else u).inline(note)}</p></blockquote>\n' if note else '') + inner + '\n<p class="muted src"><a href="records.html">All records</a></p>'
        out[pg] = page(pg, title, 'A document of record, shown whole as it was written.', body, 'records.md')
    return out
def suite(texts):
    """What a program or a model reads instead of the pages: the map with a hash of every source, and the book as plain text."""
    m = json.loads(json.dumps(MAP)); m['$built'] = 'by deploy/build_main_docs.py from docs/main/mainnet.json; hashes are sha256 of the files as published under raw/'
    m['book'] = LIVE + 'docs/'; raw = {}
    for g in m['groups']:
        for c in g['contracts']:
            if c.get('sol'):
                pg = SOL[c['sol']][0]; name = pg[4:-5] + '.sol'; raw[name] = (ROOT / c['sol']).read_text()
                c['source'] = {'file': c.pop('sol'), 'raw': LIVE + 'docs/raw/' + name, 'page': LIVE + 'docs/' + pg, 'sha256': sha(SOL_REV[pg])}
            if c.get('md'): c['description'] = c.pop('md')
    for r in RECORDS.get('sources', []): raw[SOL[r['sol']][0][4:-5] + '.sol'] = (ROOT / r['sol']).read_text()
    m['chapters'] = [{'file': f, 'title': t, 'about': d, 'page': LIVE + 'docs/' + out_of(f), 'text': LIVE + 'docs/raw/' + f} for f, t, d in CHAPTERS]
    m['records'] = [{'title': t, 'page': LIVE + 'docs/' + pg, 'file': rel} for rel, (pg, t, _) in REC.items()]
    index = ['# AgenticPlace marketspace on mainnet', '', '> Names on Ethereum under mindx.eth, agents on Base, the PAI bridge prepared for Base and Hedera. Every address, who signed it, whether it is live, and the source of every contract.', '',
             f'The map as data: {LIVE}docs/suite/mainnet.json', f'The whole book as one text: {LIVE}docs/llms-full.txt', '']
    # the agentic flow: the three paths of start.md, row by row, with every link made whole so a program can follow it
    flow = re.search(r'(?s)\n## Three ways in\n(.*?)(?=\n## )', texts['start.md'])
    if flow:
        whole = lambda mm: '(' + (LIVE + 'docs/raw/' + mm.group(1) + (mm.group(2) or '') if mm.group(1) else LIVE + 'docs/start.html' + mm.group(2)) + ')'
        body = re.sub(r'\((?!https?:)([a-z0-9-]+\.md)?(#[^)]*)?\)', whole, flow.group(1).strip()).replace('\n### ', '\n### Path ')
        index += ['## Agentic flow', '', 'Three paths. Each step has a gateway (where to arrive), access (what to read and hold first), a sale (where the mint or payment happens), and where to go when the sale is complete. Do the sale, confirm it on the chain, then follow "Go on to". Nothing is sent without a signature from the wallet that pays.', '', body, '']
    for title, cs in PARTS: index += [f'## {title}', ''] + [f'- [{t}]({LIVE}docs/raw/{f}): {d}' for f, t, d in cs] + ['']
    index += ['## Sources', ''] + [f'- [{n}]({LIVE}docs/raw/{n})' for n in sorted(raw)] + ['']
    full = '\n\n---\n\n'.join(texts[f] for f in FILES)
    files = {'suite/mainnet.json': json.dumps(m, indent=1, ensure_ascii=False) + '\n', 'llms.txt': '\n'.join(index), 'llms-full.txt': full + '\n'}
    files.update({'raw/' + n: t for n, t in raw.items()}); files.update({'raw/' + f: texts[f] for f in FILES}); return files
SOL_REV = {v[0]: k for k, v in SOL.items()}

made, anchors, texts = {}, {}, {}
for f in ['index.md'] + FILES:
    texts[f] = expand((SRC / f).read_text()); r = Renderer(linker(f)); body = r.render(texts[f]); title = html.unescape(plain(r.toc[0][1])); anchors[f] = {s for _, _, s in r.toc}
    body = strip_h1(body); top = f'<h1>{E(title)}</h1>\n'
    if f == 'index.md': desc = 'How to get a mindx.eth name, an agent token, its memory and its page, what each costs, and what is and is not checked.'
    else:
        desc = next(c[2] for c in CHAPTERS if c[0] == f); desc = desc[0].upper() + desc[1:]; h2 = [(t, s) for l, t, s in r.toc if l == 2]
        top += f'<p class="muted">{E(desc)}</p>' + ('<p class="muted">On this page: ' + ' · '.join(f'<a href="#{s}">{plain(t)}</a>' for t, s in h2) + '</p>' if len(h2) > 2 else '') + '\n'
        body += f'\n<p class="muted src"><a href="{REPO}blob/main/docs/main/{f}" rel="noopener" target="_blank">The source of this page</a></p>\n' + pager(f)
    made[out_of(f)] = page(out_of(f), title, desc, top + body)
made.update(generated()); other = suite(texts)

def rage_index(pages):
    """The book cut at its headings, for the RAGE bar to rank in the reader's browser: the same entries docs/review/rage_index.py
    writes for the test network's site (u: page and anchor, t: title, h: heading, x: the words under it)."""
    def text(s):
        s = re.sub(r"(?is)<(script|style|nav|footer|svg|noscript|template|pre)\b.*?</\1>", " ", s)
        return re.sub(r"\s+", " ", html.unescape(re.sub(r"(?s)<[^>]+>", " ", s))).strip()
    out = []
    for name in sorted(pages):
        raw = pages[name]; m = re.search(r"(?is)<main\b.*?</main>", raw)
        if not m or name.startswith('src-'): continue            # a contract's source is read on its page, not searched as prose
        body = m.group(0); tm = re.search(r"(?is)<h1\b[^>]*>(.*?)</h1>", body); title = text(tm.group(1)) if tm else name
        marks = [(0, "", "")] + [(mm.start(), mm.group(2) or "", text(mm.group(3))) for mm in re.finditer(r'(?is)<h[23]\b([^>]*?\bid="([^"]+)")?[^>]*>(.*?)</h[23]>', body)]
        for n, (pos, anchor, head) in enumerate(marks):
            words = text(body[pos:marks[n + 1][0] if n + 1 < len(marks) else len(body)]).split()
            if len(words) >= 8: out.append({"u": name + ("#" + anchor if anchor else ""), "t": title, "h": head, "x": " ".join(words[:170])})
    return json.dumps({"what": "Search index of the main book, made by deploy/build_main_docs.py; read by docs-rage.js.", "entries": out}, ensure_ascii=False, separators=(",", ":"))
other['rage-index.json'] = rage_index(made)
bad += [f'{s}: no #{a} in {n}' for s, n, a in links if a and a not in anchors.get(n, ())]
if bad: raise SystemExit('\n'.join(bad))
stale = [n for n, t in {**made, **other}.items() if not (OUT / n).exists() or (OUT / n).read_text() != t] + [p.name for p in OUT.glob('*.html') if p.name not in made] + [p.relative_to(OUT).as_posix() for d in ('raw', 'suite') for p in (OUT / d).glob('*') if p.relative_to(OUT).as_posix() not in other]
if '--check' in sys.argv: raise SystemExit('out of date: ' + ', '.join(stale) if stale else 0)
OUT.mkdir(exist_ok=True)
for n, t in {**made, **other}.items(): (OUT / n).parent.mkdir(exist_ok=True); (OUT / n).write_text(t)
for n in stale:
    if n not in made and n not in other and (OUT / n).is_file(): (OUT / n).unlink()
print(f'{len(made)} pages in {OUT.relative_to(ROOT)}, {len(links)} links between chapters' + (f'; not made here any more: {[s for s in stale if s not in made and s not in other]}' if [s for s in stale if s not in made and s not in other] else ''))
