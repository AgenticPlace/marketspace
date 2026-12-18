#!/usr/bin/env python3
"""build_deltaverse.py: the DeltaVerse front page as a folder that stands alone, for deltaverse.ar.io.

Writes deploy/arns-sites/deltaverse/ with every file at the top level (the ar.io console's folder picker is given
plain file names): the live front page of deltaverse.pythai.net, the eleven scripts it runs, and its two icons.

The page has its own mode for a permanent copy, and this build only switches it on: a
<meta name="deltaverse-doorway"> naming the web2 twin. With it the page sends its doors (listen, playdocs, voices,
rage, allchain), its map links and the Solana sign-in to deltaverse.pythai.net, which answers a browser on
deltaverse.ar.io (checked 2026-12-09). The rules are those of DeltaVerse's own ario/arns/web2-to-web3.sh: no path
from the server root, no cache-busting query, server-only links to the twin, and the build fails if a root path
survives. That script keeps folders; this one flattens them, for the console.

Not carried: the camera sense's module (/ollywoo/faicey.js and the MediaPipe files it needs). On the copy that
sense reports that it could not start; the microphone sense and everything else run from the folder.

    python3 deploy/arns-sites/build_deltaverse.py
"""
import re
import shutil
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent / "deltaverse"
TWIN = "https://deltaverse.pythai.net"
LIMIT = 107_520   # Turbo's free item size
UA = "Mozilla/5.0 (X11; Linux x86_64) arns-sites-build"
DIRECTOR = "/engine/ngn/director.js"   # loaded by the page at run time, not named in a tag


def get(path):
    req = urllib.request.Request(TWIN + path, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=40) as r:
        if r.status != 200:
            raise SystemExit(f"{path} answered {r.status}")
        return r.read()


def flat(path):
    """/engine/ngn/director.js?v=1 -> ngn-director.js ; /gfx/fav/apple-touch-icon.png -> apple-touch-icon.png"""
    parts = path.split("?")[0].strip("/").split("/")
    return "-".join(parts[1:]) if parts[0] == "engine" else parts[-1]


def main():
    html = get("/").decode("utf-8")
    if re.search(r'<meta[^>]+name=["\']deltaverse-doorway["\']', html, re.I):   # the tag, not the script that reads it
        raise SystemExit("the live page already carries a doorway tag: read it before building over it")
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    files = {}   # flat name -> source path

    def local(m):
        path = m.group(2)
        name = flat(path)
        if files.setdefault(name, path.split("?")[0]) != path.split("?")[0]:
            raise SystemExit(f"two files would both be called {name}")
        return m.group(1) + name + m.group(3)

    # scripts and icons come into the folder; the two text files for machines stay on the twin
    html = re.sub(r'((?:src|href)=")(/(?:engine|gfx)/[^"]+|/favicon\.ico)(")', local, html)
    html = re.sub(r'(href=")(/(?:llms\.txt|sitemap\.xml))(")', lambda m: m.group(1) + TWIN + m.group(2) + m.group(3), html)

    # the director: the page already asks for a relative file when the doorway is set; give it the flat name
    asked = "DOOR ? 'engine/ngn/director.js' : '/engine/ngn/director.js'"
    if html.count(asked) != 1:
        raise SystemExit("the page no longer loads the director the way this build expects")
    files[flat(DIRECTOR)] = DIRECTOR
    html = html.replace(asked, f"'{flat(DIRECTOR)}'")

    tag = (f'<link rel="alternate" href="{TWIN}/" title="web2 doorway">\n'
           f'  <meta name="deltaverse-doorway" content="{TWIN}">\n')
    html, n = re.subn(r"</head>", tag + "</head>", html, count=1)
    if n != 1:
        raise SystemExit("no </head> to put the doorway tag before")

    left = re.findall(r'(?:src|href|action)="/[^/"][^"]*"', html)
    if left:
        raise SystemExit(f"paths from the server root survived: {left[:5]}")

    for name, path in sorted(files.items()):
        (OUT / name).write_bytes(get(path))
    (OUT / "index.html").write_text(html, encoding="utf-8")

    total = 0
    for p in sorted(OUT.iterdir()):
        size = p.stat().st_size
        total += size
        print(f"{size:>8}  {p.name}{'   over the free item size' if size > LIMIT else ''}")
    print(f"{total:>8}  total, {len(list(OUT.iterdir()))} files in {OUT}")


if __name__ == "__main__":
    main()
