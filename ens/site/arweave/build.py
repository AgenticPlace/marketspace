#!/usr/bin/env python3
"""build.py: the Names minter as a folder that can be published to Arweave and opened under an ar.io name.

    python3 build.py <folder with the minter as served> <output folder> [--address https://overlord_overlord.ar.io/]

Every file comes out under Turbo's free size (107,520 bytes a signed item), so the minter can publish itself.
What changes from the served copy:
  - names.html becomes index.html; its links to other pages of the site become full addresses on agenticplace.pythai.net;
  - the site menu (ap-shell.js, ap-login.js) is loaded from agenticplace.pythai.net, with data-root set to it;
  - the library (vendor/ario-sdk.js, about 700 KB) is cut into parts under the free size (sdk-0.txt, sdk-1.txt, ...),
    and names.js puts them together again in the browser before it starts;
  - the ?v= stamps are taken off: a published folder never changes.
Stdlib only.
"""
import argparse, re, shutil
from pathlib import Path

SITE = "https://agenticplace.pythai.net/marketspace/"
FREE, HEADROOM, PART = 107520, 1024, 96 * 1024  # a signed item is the file plus 116 bytes and its two tags, about 200 in all
MODULES = ["overlord-publish.js", "overlord-x402.js", "overlord-landing.js", "pai-oracle.js", "names-ledger.js", "names-submit.js", "names-bind.js", "qsig.js"]
PLAIN = ["ap.css", "ap-tool.css", "arns-mint.json", "arns-records.json"]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src"); ap.add_argument("out"); ap.add_argument("--address", default="https://overlord_overlord.ar.io/")
    a = ap.parse_args()
    src, out = Path(a.src), Path(a.out)
    shutil.rmtree(out, ignore_errors=True); out.mkdir(parents=True)
    stamp = re.compile(r"\?v=[0-9a-f]{6,}")

    sdk = (src / "vendor" / "ario-sdk.js").read_bytes()
    if re.search(rb"from\s*['\"]\.{1,2}/|import\.meta", sdk):
        raise SystemExit("vendor/ario-sdk.js reads other files of its own: it cannot be cut into parts")
    parts = [sdk[i:i + PART] for i in range(0, len(sdk), PART)]
    for i, part in enumerate(parts):
        (out / f"sdk-{i}.txt").write_bytes(part)

    js = stamp.sub("", (src / "names.js").read_text())
    m = re.search(r"^import \{([^}]+)\} from '\./vendor/ario-sdk\.js';$", js, re.M)
    if not m or " as " in m.group(1):
        raise SystemExit("names.js: the import of vendor/ario-sdk.js is not in the form this script knows")
    js = js.replace(m.group(0), (
        "/* On Arweave: the library is published in parts under the free size, and put together here. */\n"
        f"const {{{m.group(1)}}} = await import(URL.createObjectURL(new Blob(await Promise.all(Array.from({{ length: {len(parts)} }}, (_, i) => "
        "fetch('sdk-' + i + '.txt').then((r) => { if (!r.ok) throw new Error('Part ' + i + ' of the library did not load.'); return r.arrayBuffer(); }))), "
        "{ type: 'text/javascript' })));"), 1)
    # names.js is close to the free size: the copy on Arweave leaves out the comments that stand on lines of their own
    # (the source, with them, is in the repository). A comment after code on the same line is kept.
    js = re.sub(r"(?m)^[ \t]*/\*.*?\*/[ \t]*\n", "", js, flags=re.S)
    js = re.sub(r"(?m)^[ \t]*//.*\n", "", js)
    # and the comments that follow code on its line, where the code plainly ends first: after ; { } , or ) and two
    # or more spaces. A // inside a string (an address) is never preceded by that, so it is left alone.
    js = re.sub(r"(?m)(?<=[;{},)])[ \t]{2,}// [^\n]*$", "", js)
    # and the indentation, unless a text between backticks runs over lines (then its spaces are the text's own)
    if not re.search(r"`[^`]*\n[^`]*`", js):
        js = re.sub(r"(?m)^[ \t]+", "", js)
    # names.js grows with the minter. Past the free size it is published in parts too (names-0.txt, ...), and
    # names.js becomes the few lines that put them together. A module made from a blob has no address of its own,
    # so the files it imports from beside it are given their full address first.
    raw = js.encode()
    if len(raw) > FREE - HEADROOM:
        if "import.meta" in js:
            raise SystemExit("names.js uses import.meta: it cannot be cut into parts")
        cut = [raw[i:i + PART] for i in range(0, len(raw), PART)]
        for i, part in enumerate(cut):
            (out / f"names-{i}.txt").write_bytes(part)
        js = ("/* On Arweave: the minter's own code is published in parts under the free size, and put together here. */\n"
              "const base = new URL('.', import.meta.url).href;\n"
              f"const parts = await Promise.all(Array.from({{ length: {len(cut)} }}, (_, i) => fetch(base + 'names-' + i + '.txt').then((r) => {{ if (!r.ok) throw new Error('Part ' + i + ' of the minter did not load.'); return r.arrayBuffer(); }})));\n"
              "const text = new TextDecoder().decode(await new Blob(parts).arrayBuffer()).replace(/(\\bfrom\\s*|\\bimport\\()'\\.\\//g, (m, a) => a + \"'\" + base);\n"
              "await import(URL.createObjectURL(new Blob([text], { type: 'text/javascript' })));\n")
    (out / "names.js").write_text(js)
    for f in MODULES:
        (out / f).write_text(stamp.sub("", (src / f).read_text()))
    for f in PLAIN:
        shutil.copy2(src / f, out / f)

    page = stamp.sub("", (src / "names.html").read_text())
    page, n = re.subn(r'<script src="(ap-shell|ap-login)\.js"( data-root="")?', lambda m: f'<script src="{SITE}{m.group(1)}.js"' + (f' data-root="{SITE}"' if m.group(2) else ""), page)
    if n != 2:
        raise SystemExit(f"names.html: expected the two site scripts, found {n}")
    keep = {"ap.css", "ap-tool.css"}
    page = re.sub(r'href="(?!https?:|#|mailto:|data:)([^"]+)"', lambda m: m.group(0) if m.group(1) in keep else f'href="{SITE}{m.group(1)}"', page)
    page = page.replace(f'<link rel="canonical" href="{SITE}names.html">', f'<link rel="canonical" href="{a.address}">')
    (out / "index.html").write_text(page)

    total = 0
    for f in sorted(out.rglob("*")):
        if f.is_file():
            size = f.stat().st_size; total += size
            if size > FREE - HEADROOM:
                raise SystemExit(f"{f.relative_to(out)} is {size} bytes: over the free size of {FREE} less {HEADROOM} for the item's tags")
    print(f"{out}: {sum(1 for f in out.rglob('*') if f.is_file())} files, {total} bytes, the library in {len(parts)} parts; every file is under the free size. Opens at {a.address}")


if __name__ == "__main__":
    main()
