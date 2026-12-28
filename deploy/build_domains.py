#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 BANKON. All rights preserved.
"""build_domains.py [--check]: one page for each ar.io name, from names.html and domains.json.

names.html is the page to edit; bankon.html, spintrade.html … are written from it, each with its own title, description,
canonical address, card for shared links, structured data and words, so a search engine and a link preview, which run no
script, see that name's page. names.html itself points search engines at the first name's page. --check changes nothing
and fails if a page is not what this would write. Run it after any change to names.html or domains.json, before
stamp_main.py. It writes the names' marks (gfx/icon-<name>.svg) and, through domain_docs.py, their guides and
docs/reference/PREFIX_NAMES.md. The pictures are drawn by domain_cards.mjs."""
import html, json, pathlib, re, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent)); import domain_docs
HERE = pathlib.Path(__file__).resolve().parent / 'main-pages'
SITE = 'https://agenticplace.pythai.net/marketspace/main/'
SEO = re.compile(r'<title>.*?</title>|<!-- seo:.*?<!-- /seo -->', re.S)
E = lambda t: html.escape(t, quote=True)
CSS = (HERE / 'domains.css').read_text()
def mark(n):   # a name's mark: its first letter (or "mark" in domains.json) on its own colour, both from its dark palette in domains.css
    pal = re.search(r'(?m)^\[data-name=' + n + r'\]\{([^}]*)', CSS).group(1); v = lambda k: re.search(r'--' + k + r':(#[0-9a-fA-F]+)', pal).group(1)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="{v("acc")}"/><text x="32" y="46" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-weight="800" font-size="40" fill="{v("acc-ink")}">{cfg['domains'][n].get('mark', n[0].upper())}</text></svg>\n'
icon = lambda n: [f'<link rel="icon" type="image/svg+xml" href="gfx/icon-{n}.svg">'] if n else ['<link rel="icon" type="image/png" sizes="96x96" href="../gfx/fav/favicon-96.png">']

def head(name, d, shared):
    url, img, alt = SITE + name + '.html', SITE + 'gfx/og-' + name + '.png', d['card'] + ' yourname_' + name + '.ar.io'
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebApplication', 'name': d['title'], 'url': url, 'description': d['description'], 'applicationCategory': 'UtilitiesApplication', 'operatingSystem': 'Any', 'image': img, 'publisher': {'@type': 'Organization', 'name': 'AgenticPlace', 'url': 'https://agenticplace.pythai.net/marketspace/'}},
        {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': 1, 'name': 'AgenticPlace Marketspace', 'item': 'https://agenticplace.pythai.net/marketspace/'}, {'@type': 'ListItem', 'position': 2, 'name': name + ' names', 'item': url}]}]}
    icons = icon(name)
    colour = re.findall(r'<meta name="theme-color"[^>]*>', shared)
    return '\n'.join(['<!-- seo: written by deploy/build_domains.py from domains.json; edit that, not this block -->',
        f'<meta name="description" content="{E(d["description"])}">', f'<link rel="canonical" href="{url}">',
        '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">', *colour, *icons,
        '<meta property="og:type" content="website">', '<meta property="og:site_name" content="' + name.upper() + ' on ar.io">',
        f'<meta property="og:title" content="{E(d["title"])}">', f'<meta property="og:description" content="{E(d["description"])}">', f'<meta property="og:url" content="{url}">',
        f'<meta property="og:image" content="{img}">', '<meta property="og:image:type" content="image/png">', '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
        f'<meta property="og:image:alt" content="{E(alt)}">', '<meta property="og:locale" content="en_US">', '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{E(d["title"])}">', f'<meta name="twitter:description" content="{E(d["description"])}">', f'<meta name="twitter:image" content="{img}">', f'<meta name="twitter:image:alt" content="{E(alt)}">',
        '<script type="application/ld+json">' + json.dumps(ld, separators=(',', ':')).replace('<', '\\u003c') + '</script>', '<!-- /seo -->'])

def headline(name, d):   # the opening words: a name's own lines, {name} standing for it, or "Mint a <name> name". names.js dress() writes the same
    mark = f'<span class="on-name">{name}</span>'
    if 'headline' in d: return ' '.join(f'<span class="nd-l">{E(t).replace("{name}", mark)}</span>' for t in d['headline'])
    return f'Mint <span class="on-a">{"an" if name[0] in "aeiou" else "a"}</span> {mark} name'

def page(src, name, d, own):
    old = re.search(r'<!-- seo:.*?<!-- /seo -->', src, re.S).group(0)
    s = re.sub(r'<title>.*?</title>', lambda m: f'<title>{E(d["title"])}</title>', src, count=1, flags=re.S)
    s = s.replace(old, head(name, d, old), 1)
    if own:
        s = re.sub(r'<html lang="en"[^>]*>', f'<html lang="en" data-page-name="{name}" data-name="{name}">', s, count=1)
        s = s.replace('<!DOCTYPE html>', '<!DOCTYPE html>\n<!-- written by deploy/build_domains.py from names.html; edit that, not this page -->', 1)
        s = re.sub(r'(<(\w+)[^>]*class="on-name"[^>]*>)[^<]*', lambda m: m.group(1) + name, s)
        s = re.sub(r'(<span class="on-a">)[^<]*', lambda m: m.group(1) + ('an' if name[0] in 'aeiou' else 'a'), s)
        s = re.sub(r'(<span class="on-ask">)[^<]*', lambda m: m.group(1) + E(domain_docs.asked(name, d)), s); s = s.replace('href="overlord-docs.html', f'href="{name}-docs.html')
        s = s.replace('console.ar.io/domains/overlord', 'console.ar.io/domains/' + name)
        put = lambda s, id_, text: re.sub(r'(<(\w+)[^>]*id="' + id_ + r'"[^>]*>).*?(</\2>)', lambda m: m.group(1) + text + m.group(3), s, count=1, flags=re.S)
        s = re.sub(r'(<h1><span id="nd-h1">).*?(</span> <button)', lambda m: m.group(1) + headline(name, d) + m.group(2), s, count=1, flags=re.S)
        if d.get('claim'): s = s.replace('id="nd-claim" hidden>', 'id="nd-claim">', 1); s = put(s, 'nd-claimgo', E(d['claim']))
        s = put(s, 'nd-tagline', E(d['tagline'])); s = put(s, 'nd-for', 'For: ' + E(d['for'][0].lower() + d['for'][1:]))
        s = put(s, 'nd-words', ''.join(f'<p>{E(t)}</p>' for t in d['about']))
    return s

cfg, src, bad = json.loads((HERE / 'domains.json').read_text()), (HERE / 'names.html').read_text(), []
for n in cfg['order']:
    d = cfg['domains'][n]
    if len(d['title']) > 70 or not 70 <= len(d['description']) <= 160: bad.append(f'{n}: the title is {len(d["title"])} characters (70 at most), the description {len(d["description"])} (70 to 160)')
first = cfg['order'][0]
tabs = lambda t: re.sub(r'(<nav class="nav nd-tabs"[^>]*>).*?(<a class="nd-end")', lambda m: m.group(1) + ''.join(f'<a href="{n}.html" data-n="{n}">{n}</a>' for n in cfg['order']) + m.group(2), t, count=1, flags=re.S)   # the tabs, in the order of domains.json
src = tabs(src)
out = {'names.html': page(src, first, cfg['domains'][first], False), **{n + '.html': page(src, n, cfg['domains'][n], True) for n in cfg['order']}, 'permascalp.html': tabs((HERE / 'permascalp.html').read_text()), **domain_docs.pages(cfg, icon),
       **{f'gfx/icon-{n}.svg': mark(n) for n in cfg['order']}, '../../docs/reference/PREFIX_NAMES.md': domain_docs.markdown(cfg)}
for f, t in out.items():
    p = HERE / f
    if p.exists() and p.read_text() == t: continue
    if '--check' in sys.argv: bad.append(f + ' is not up to date')
    else: p.write_text(t); print('wrote', f)
sys.exit('\n'.join(bad) if bad else 0)
