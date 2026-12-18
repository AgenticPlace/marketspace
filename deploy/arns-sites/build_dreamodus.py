#!/usr/bin/env python3
"""build_dreamodus.py: the front page of dreamodus.software as a folder that stands alone, for dreamodus.ar.io.

Fetches the live front page with its stylesheet, font and two images, and writes deploy/arns-sites/dreamodus/ with
every file at the top level (the ar.io console's folder picker is given plain file names). The page keeps its look.
Every link that led to another page of the site (Products, About, Contact, Legal, the home link) now leads to
https://dreamodus.software/, since those pages are not in the folder; the canonical address is the live site. The
site's script is left out: it only preloads modules, and the page has none.

    python3 deploy/arns-sites/build_dreamodus.py

Every replacement is checked: if the live page changes shape, this stops instead of writing a broken copy.
"""
import re
import shutil
import urllib.request
from pathlib import Path

SITE = "https://dreamodus.software/"
OUT = Path(__file__).resolve().parent / "dreamodus"


def get(path):
    req = urllib.request.Request(SITE + path.lstrip("/"), headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def one(pattern, text):
    found = re.findall(pattern, text)
    if len(found) != 1:
        raise SystemExit(f"expected one match of {pattern!r}, found {len(found)}")
    return found[0]


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    html = get("").decode()
    css_path = one(r'<link rel="stylesheet" crossorigin href="(/assets/[^"]+\.css)">', html)
    css = get(css_path).decode()
    font_path = one(r"url\((/assets/[^)]+\.woff2)\)", css)
    (OUT / "font.woff2").write_bytes(get(font_path))
    (OUT / "main.css").write_text(css.replace(f"url({font_path})", "url(font.woff2)"))
    for img in ("icon.png", "fleetmouse-icon.png"):
        (OUT / img).write_bytes(get(img))

    html, n = re.subn(r'\s*<script type="module" crossorigin src="/assets/[^"]+\.js"></script>', "", html)
    if n != 1:
        raise SystemExit("the page's script tag was not found")
    html = html.replace(f'<link rel="stylesheet" crossorigin href="{css_path}">',
                        f'<link rel="stylesheet" href="main.css">\n    <link rel="canonical" href="{SITE}" />')
    html = html.replace('"/icon.png"', '"icon.png"').replace('"/fleetmouse-icon.png"', '"fleetmouse-icon.png"')
    html = re.sub(r'href="/([a-z-]*(?:\.html)?)"', lambda m: f'href="{SITE}{m.group(1)}"', html)   # pages of the site
    html = html.replace(' aria-current="page"', "")   # the home link now leaves this page
    left = re.findall(r'(?:src|href)="(/[^"]*)"', html)
    if left:
        raise SystemExit(f"paths still point at the site's root: {left}")
    if html.count(SITE) < 8:
        raise SystemExit("fewer links back to the site than expected")
    (OUT / "index.html").write_text(html)

    total = 0
    for p in sorted(OUT.iterdir()):
        total += p.stat().st_size
        print(f"{p.stat().st_size:>8}  {p.name}")
    print(f"{total:>8}  total, in {OUT}")


if __name__ == "__main__":
    main()
