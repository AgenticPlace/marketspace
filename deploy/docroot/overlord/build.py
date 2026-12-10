#!/usr/bin/env python3
"""build.py: make the gated copies of the OVERLORD deploy page, for upload to /overlord/ on agenticplace.pythai.net.

  python3 deploy/docroot/overlord/build.py          # writes private/*.php here and prints the upload list

src/ holds the pages as they are written and tested: the names deployer (deploy.html, deploy.js, name-registry.json from
deploy/publish.py) the bridge deployer (bridge.html, bridge.js, bridge.json from deploy/publish_bridge.py) and the iNFT suite deployer
(inft.html, inft.js, inft.json from deploy/publish_inft.py).
The names minter and publisher (/overlord/?tool=mint) is built from www/: names.html, names.js,
overlord-publish.js, arns-mint.json and arns-records.json become mint.html, mint.js, mint-publish.js, mint.json and
mint-records.json. It is built here and kept out of the live site until payments are handled.
None of it is uploaded as it is. Each file becomes private/<name>.php: one PHP line that answers any direct request
with 404 and stops, then the content as inert data. Only gate.php reads past that line, and only for a session the
agent server recognises as OVERLORD. index.html (the entrance, public) and gate.php are uploaded as they are.

The page's markup is cut down to what goes inside the entrance (its header and main), and its links are made absolute.
Stdlib only; reads and writes files here, nothing else.
"""
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
STOP = "<?php http_response_code(404); __halt_compiler(); ?>\n"
VIEM = "viem-2.58.8.js"  # src/viem.js, a public library file: uploaded as it is, beside the entrance


def page(name: str = "deploy.html") -> str:
    h = (HERE / "src" / name).read_text(encoding="utf-8")
    m = re.search(r'(?s)<header class="top">.*</main>', h)
    if not m:
        raise SystemExit(f"src/{name}: header and main not found")
    f = m.group(0)
    f = re.sub(r'href="\.\./docs/deploy/OVERLORD_HANDOFF\.html"', 'href="#handoff" data-gated="handoff.md"', f)
    f = re.sub(r'href="\.\./', 'href="/marketspace/', f)
    f = re.sub(r'href="(names\.html|index\.html)"', r'href="/marketspace/overlord/\1"', f)
    f = f.replace('href="deploy.html"', 'href="/overlord/"').replace('href="bridge.html"', 'href="/overlord/?tool=bridge"').replace('href="inft.html"', 'href="/overlord/?tool=inft"')
    return f


def mint_page() -> str:
    """The names minter (www/names.html): its main, notes and styles, without head, shell or script tag."""
    h = (ROOT / "www/names.html").read_text(encoding="utf-8")
    m = re.search(r'(?s)<main class="wrap">.*?(?=<script type="module" src="names\.js)', h)
    if not m:
        raise SystemExit("www/names.html: main not found")
    f = re.sub(r'href="(names\.html|names-faq\.html|docs/[^"]+)"', r'href="/marketspace/\1"', m.group(0))
    tool = re.search(r'href="(ap-tool\.css\?v=[0-9a-f]+)"', h)   # the form's own stylesheet, which the entrance does not load
    if not tool:
        raise SystemExit("www/names.html: ap-tool.css not found")
    f = f'<link rel="stylesheet" href="/marketspace/{tool.group(1)}">\n' + f
    return f.replace('<main class="wrap">', '<main class="wrap">\n<p><a class="cta alt" href="/overlord/">Names deployer</a> '
                     '<a class="cta alt" href="/overlord/?tool=bridge">Bridge deployer</a> <a class="cta alt" href="/marketspace/overlord/index.html">OVERLORD page</a></p>', 1)


def mint_js() -> str:
    """The minter's script, with the one static import made a full address: the entrance loads it from a blob."""
    js = (ROOT / "www/names.js").read_text(encoding="utf-8")
    out, n = re.subn(r"from '\./vendor/(ario-sdk\.js\?v=[0-9a-f]+)'", r"from 'https://agenticplace.pythai.net/marketspace/vendor/\1'", js)
    if n != 1:
        raise SystemExit("www/names.js: the SDK import was not found")
    return out


def inft_js() -> str:
    """The iNFT deployer's script, with its one import made a full address: the entrance loads it from a blob."""
    js = (HERE / "src/inft.js").read_text(encoding="utf-8")
    out, n = re.subn(r"from '\./viem\.js'", f"from 'https://agenticplace.pythai.net/overlord/{VIEM}'", js)
    if n != 1:
        raise SystemExit("src/inft.js: the viem import was not found")
    return out


def main() -> int:
    out = HERE / "private"
    out.mkdir(exist_ok=True)
    made = {"deploy.html": page(),
            "deploy.js": (HERE / "src/deploy.js").read_text(encoding="utf-8"),
            "bridge.html": page("bridge.html"),
            "bridge.js": (HERE / "src/bridge.js").read_text(encoding="utf-8"),
            "bridge.json": (HERE / "src/bridge.json").read_text(encoding="utf-8"),
            "inft.html": page("inft.html"),
            "inft.js": inft_js(),
            "inft.json": (HERE / "src/inft.json").read_text(encoding="utf-8"),
            "name-registry.json": (HERE / "src/name-registry.json").read_text(encoding="utf-8"),
            "mint.html": mint_page(),
            "mint.js": mint_js(),
            "mint-publish.js": (ROOT / "www/overlord-publish.js").read_text(encoding="utf-8"),
            "mint-x402.js": (ROOT / "www/overlord-x402.js").read_text(encoding="utf-8"),
            "mint-landing.js": (ROOT / "www/overlord-landing.js").read_text(encoding="utf-8"),
            "mint-oracle.js": (ROOT / "www/pai-oracle.js").read_text(encoding="utf-8"),
            "mint-ledger.js": (ROOT / "www/names-ledger.js").read_text(encoding="utf-8"),
            "mint-submit.js": (ROOT / "www/names-submit.js").read_text(encoding="utf-8"),
            "mint-bind.js": (ROOT / "www/names-bind.js").read_text(encoding="utf-8"),
            "mint.json": (ROOT / "www/arns-mint.json").read_text(encoding="utf-8"),
            "mint-records.json": (ROOT / "www/arns-records.json").read_text(encoding="utf-8"),
            "handoff.md": (ROOT / "deploy/OVERLORD_HANDOFF.md").read_text(encoding="utf-8"),
            "handoff.json": (ROOT / "deploy/handoff.json").read_text(encoding="utf-8")}
    pairs = [(HERE / "index.html", "overlord/index.html"), (HERE / "gate.php", "overlord/gate.php"),
             (HERE / "src/viem.js", f"overlord/{VIEM}")]
    for name, text in made.items():
        (out / (name + ".php")).write_text(STOP + text, encoding="utf-8")
        pairs.append((out / (name + ".php"), f"overlord/private/{name}.php"))
    for local, remote in pairs:
        print(f"{local} {remote}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
