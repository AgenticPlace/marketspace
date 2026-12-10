#!/usr/bin/env python3
"""build_overlord_names.py: the overlord names page as a folder that stands alone (not what overlord.ar.io shows: see build_overlord.py).

Takes the form and its notes from www/names.html (the Names page, which is the overlord minter) and the look of the OVERLORD entrance
(deploy/docroot/overlord/index.html: the grid, the glow, the wordmark), and writes deploy/arns-sites/overlord/ with
every file at the top level (the ar.io console's folder picker is given plain file names).

The page has its own short header and footer. They link to AgenticPlace and to the Marketspace, and to nothing about
bankon.eth names: the site's shell (ap-shell.js), its menus, the command bar and the RAGE search are not in the folder.

    node deploy/arns-bundle/records.mjs      # first, so the list of records is fresh
    python3 deploy/arns-sites/build_overlord_names.py

Every replacement is checked: if the source page changes shape, this stops instead of writing a broken copy.
"""
import json
import re
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
WWW = HERE.parent.parent / "www"
OUT = HERE / "overlord-names"
SITE = "https://agenticplace.pythai.net/marketspace/"


def swap(text, old, new, count=1):
    found = text.count(old)
    if found != count:
        raise SystemExit(f"expected {count} of {old!r}, found {found}")
    return text.replace(old, new)


HOME = "https://agenticplace.pythai.net/"
URL = "https://overlord.ar.io/"
MARK = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
        'aria-hidden="true"><path d="M4 20V6l3-2 3 2v14"/><path d="M10 15h10"/>'
        '<path d="M10 7l10 8" stroke-dasharray="2 2.5" stroke-width="1.4"/></svg>')
# The OVERLORD entrance's look, from deploy/docroot/overlord/index.html, cut down to a heading above the form.
STYLE = """
  body{display:flex;flex-direction:column;min-height:100vh}
  .ov{position:relative;display:grid;place-items:center;overflow:hidden;padding:3.2rem 1rem 1.2rem}
  .ov::before{content:"";position:absolute;inset:-20%;pointer-events:none;
    background:radial-gradient(38rem 24rem at 50% 38%,color-mix(in srgb,var(--acc) 16%,transparent),transparent 70%),
      repeating-linear-gradient(0deg,transparent 0 39px,color-mix(in srgb,var(--line) 55%,transparent) 39px 40px),
      repeating-linear-gradient(90deg,transparent 0 39px,color-mix(in srgb,var(--line) 55%,transparent) 39px 40px);
    -webkit-mask-image:radial-gradient(closest-side,#000 35%,transparent);mask-image:radial-gradient(closest-side,#000 35%,transparent)}
  .ov-in{position:relative;text-align:center;width:min(40rem,100%)}
  .ov-eye{font:600 .78rem/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.42em;color:var(--mute);margin:0 0 1.1rem;text-transform:uppercase}
  .ov-eye a{color:inherit;text-decoration:none}
  .ov h1{font:800 clamp(2.6rem,10vw,5.6rem)/1 var(--sans);letter-spacing:.14em;margin:0 0 0 .14em;
    background:linear-gradient(180deg,var(--ink) 30%,color-mix(in srgb,var(--acc) 70%,var(--ink)));-webkit-background-clip:text;background-clip:text;color:transparent}
  .ov-rule{width:5rem;height:2px;margin:1.5rem auto 1rem;background:linear-gradient(90deg,transparent,var(--acc),transparent)}
  .ov-sub{font:600 .82rem/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.2em;color:var(--mute);margin:0;text-transform:uppercase}
  .tool-head h1{font-size:1.5rem}
"""


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    src = (WWW / "names.html").read_text()
    slots = json.loads((WWW / "arns-records.json").read_text())["undernameLimit"]   # the page's prose names the count
    title = "OVERLORD names: permanent names under overlord on ar.io"
    about = (f"Mint a name under overlord on ar.io: check a name, run a dry run, and mint it from the owner's Solana "
             f"wallet. {slots} slots, read live.")
    a, b = src.index('<main class="wrap">'), src.index("</body>")
    body = src[a:b]
    body = re.sub(r"The name holds \d+ of them\.", f"The name holds {slots} of them.", body)
    body = swap(body, '<h1>Mint <span class="on-a">an</span> <span class="on-name">overlord</span> name',
                '<h2 style="margin:0">Mint <span class="on-a">an</span> <span class="on-name">overlord</span> name')
    body = swap(body, 'aria-label="About overlord names">?</button></h1>', 'aria-label="About overlord names">?</button></h2>')
    body = swap(body, '<a href="docs/docs/reference/OVERLORD_SLOTS.html">Slots and submissions</a> <a href="names-faq.html">How names work</a> ',
                f'<a href="{HOME}">AgenticPlace</a> <a href="{SITE}">Marketspace</a> <a href="{SITE}docs/docs/reference/OVERLORD_SLOTS.html">Slots and submissions</a> ')
    body = re.sub(r'href="((?:docs/|names-faq\.html)[^"]*)"', lambda m: f'href="{SITE}{m.group(1)}"', body)   # the site's pages, by full address
    if "bankon" in body.lower():
        raise SystemExit("the page still mentions bankon")
    html = f"""<!DOCTYPE html>
<html lang="en" data-page="overlord">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{about}">
<link rel="canonical" href="{URL}">
<meta name="theme-color" content="#0E1117" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f6f8f7" media="(prefers-color-scheme: light)">
<link rel="icon" href="favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png">
<link rel="icon" type="image/png" sizes="96x96" href="favicon-96.png">
<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="AgenticPlace">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{about}">
<meta property="og:url" content="{URL}">
<link rel="stylesheet" href="ap.css">
<link rel="stylesheet" href="ap-tool.css">
<style>{STYLE}</style>
</head>
<body>
<header class="shell"><div class="wrap shell-row">
  <a class="brand" href="{HOME}">{MARK}AgenticPlace</a>
  <nav class="nav" aria-label="Main"><a href="{SITE}">Marketspace</a></nav>
</div></header>
<section class="ov"><div class="ov-in">
  <p class="ov-eye"><a href="{HOME}">AgenticPlace</a></p>
  <h1>OVERLORD</h1>
  <div class="ov-rule"></div>
  <p class="ov-sub">Permanent names on ar.io</p>
</div></section>
{body}<footer class="foot"><div class="wrap foot-row"><span>overlord, a permanent name on ar.io, by AgenticPlace.</span>
<nav aria-label="Footer"><a href="{HOME}">AgenticPlace</a><a href="{SITE}">Marketspace</a></nav></div>
<div class="wrap foot-rights">You hold your own private key: this page never asks for it. © AgenticPlace. All rights preserved.</div></footer>
</body>
</html>
"""
    local = set(re.findall(r'(?:src|href)="([^":#]+?)(?:\?[^"]*)?"', html))
    (OUT / "index.html").write_text(html)

    js = (WWW / "names.js").read_text()
    js = swap(js, "'./vendor/ario-sdk.js", "'./ario-sdk.js")
    (OUT / "names.js").write_text(js)

    if "bankon" in js.lower():
        raise SystemExit("the script still mentions bankon")
    copies = {
        "ap.css": "ap.css", "ap-tool.css": "ap-tool.css", "vendor/ario-sdk.js": "ario-sdk.js",
        "arns-mint.json": "arns-mint.json", "arns-records.json": "arns-records.json", "chains.json": "chains.json",
        "overlord-publish.js": "overlord-publish.js", "overlord-x402.js": "overlord-x402.js", "overlord-landing.js": "overlord-landing.js",
        "pai-oracle.js": "pai-oracle.js", "names-ledger.js": "names-ledger.js", "names-submit.js": "names-submit.js", "names-bind.js": "names-bind.js",
        "gfx/fav/favicon.ico": "favicon.ico", "gfx/fav/favicon-32.png": "favicon-32.png",
        "gfx/fav/favicon-96.png": "favicon-96.png", "gfx/fav/apple-touch-icon.png": "apple-touch-icon.png",
    }
    for src, dst in copies.items():
        shutil.copyfile(WWW / src, OUT / dst)

    have = {p.name for p in OUT.iterdir()}
    missing = sorted(f for f in local if f not in have)
    if missing:
        raise SystemExit(f"the page names files that are not in the folder: {missing}")
    total = 0
    for p in sorted(OUT.iterdir()):
        total += p.stat().st_size
        print(f"{p.stat().st_size:>8}  {p.name}")
    print(f"{total:>8}  total, {len(have)} files in {OUT}")


if __name__ == "__main__":
    main()
