#!/usr/bin/env python3
"""build.py: make the gated copies of the OVERLORD deploy page, for upload to /overlord/ on agenticplace.pythai.net.

  python3 deploy/docroot/overlord/build.py          # writes private/*.php here and prints the upload list

src/ holds the pages as they are written and tested: the names deployer (deploy.html, deploy.js, name-registry.json from
deploy/publish.py) the bridge deployer (bridge.html, bridge.js, bridge.json from deploy/publish_bridge.py) and the iNFT suite deployer
(inft.html, inft.js, inft.json from deploy/publish_inft.py, review.json from deploy/publish_review.py), and the mindx.eth names
(mindx.html, mindx.js, mindx.json from deploy/publish_mindx.py). The mainnet launch (launch.html, launch.js) walks the last two lists
in three buttons; deploy-core.js is the engine it shares with inft.js. source.html shows every contract's source and
description, and salt.html grinds salts; both read source.json (deploy/publish_source.py).
The names minter and publisher (/overlord/?tool=mint) is built from www/: names.html and names.js (overlord-names.*
until 2026-12-10, now a redirect), with the modules names.js loads (overlord-publish.js, overlord-x402.js,
overlord-landing.js, pai-oracle.js, names-ledger.js, names-submit.js, names-bind.js) and arns-mint.json and
arns-records.json, become mint.html, mint.js and the mint-*.js / mint*.json names in names.js's GATED map. It is built here and kept out of the live site until payments are handled.
None of it is uploaded as it is. Each file becomes private/<name>.php: one PHP line that answers any direct request
with 404 and stops, then the content as inert data. Only gate.php reads past that line, and only for a session the
agent server recognises as bankon.eth. index.html (the entrance, public) is uploaded as it is; gate.php goes to
/api/overlord-gate.php, because the host runs PHP only in /api/. Test the gate with gate_test.py before an upload.

The page's markup is cut down to what goes inside the entrance (its header and main), and its links are made absolute.
Stdlib only; reads and writes files here, nothing else.
"""
import hashlib
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
STOP = "<?php http_response_code(404); __halt_compiler(); ?>\n"
NAMES = "names"  # the minter page in www/ (was overlord-names until 2026-12-10)
VIEM = "viem-2.58.8-" + hashlib.sha256((Path(__file__).resolve().parent / "src/viem.js").read_bytes()).hexdigest()[:8] + ".js"  # src/viem.js, a public library file: uploaded as it is, beside the entrance; the hash in its name means a changed bundle is never served from a cache


def page(name: str = "deploy.html") -> str:
    h = (HERE / "src" / name).read_text(encoding="utf-8")
    m = re.search(r'(?s)<header class="top">.*</main>', h)
    if not m:
        raise SystemExit(f"src/{name}: header and main not found")
    f = m.group(0)
    f = re.sub(r'href="\.\./docs/deploy/OVERLORD_HANDOFF\.html"', 'href="#handoff" data-gated="handoff.md"', f)
    f = re.sub(r'href="\.\./', 'href="/marketspace/', f)
    f = re.sub(r'href="(names\.html|index\.html)"', r'href="/marketspace/overlord/\1"', f)
    f = f.replace('href="deploy.html"', 'href="/overlord/"').replace('href="bridge.html"', 'href="/overlord/?tool=bridge"').replace('href="inft.html"', 'href="/overlord/?tool=inft"').replace('href="mindx.html"', 'href="/overlord/?tool=mindx"')
    f = re.sub(r'href="(launch|source|salt)\.html(#[^"]*)?"', r'href="/overlord/?tool=\1\2"', f)
    return f


def mint_page() -> str:
    """The names minter (www/names.html): its main, notes and styles, without head, shell or script tag."""
    h = (ROOT / f"www/{NAMES}.html").read_text(encoding="utf-8")
    m = re.search(rf'(?s)<main class="wrap">.*?(?=<script type="module" src="{NAMES}\.js)', h)
    if not m:
        raise SystemExit(f"www/{NAMES}.html: main not found")
    # every link relative to the site (names-faq.html, docs/…) is made absolute: the entrance is not in /marketspace/
    f = re.sub(r'(href|src)="(?!https?:|/|#|data:|mailto:)([^"]+)"', r'\1="/marketspace/\2"', m.group(0))
    tool = re.search(r'href="(ap-tool\.css\?v=[0-9a-f]+)"', h)   # the form's own stylesheet, which the entrance does not load
    if not tool:
        raise SystemExit(f"www/{NAMES}.html: ap-tool.css not found")
    f = f'<link rel="stylesheet" href="/marketspace/{tool.group(1)}">\n' + f
    return f.replace('<main class="wrap">', '<main class="wrap">\n<p><a class="cta alt" href="/overlord/">Names deployer</a> '
                     '<a class="cta alt" href="/overlord/?tool=bridge">Bridge deployer</a> <a class="cta alt" href="/marketspace/overlord/index.html">OVERLORD page</a></p>', 1)


def mint_js() -> str:
    """The minter's script, with the one static import made a full address: the entrance loads it from a blob."""
    js = (ROOT / f"www/{NAMES}.js").read_text(encoding="utf-8")
    out, n = re.subn(r"from '\./vendor/(ario-sdk\.js\?v=[0-9a-f]+)'", r"from 'https://agenticplace.pythai.net/marketspace/vendor/\1'", js)
    if n != 1:
        raise SystemExit(f"www/{NAMES}.js: the SDK import was not found")
    return out


def mint_files() -> dict:
    """The minter's other files, under the names its GATED map asks the gate for (read from names.js, so the two agree)."""
    js = (ROOT / f"www/{NAMES}.js").read_text(encoding="utf-8")
    m = re.search(r"const GATED = (\{[^}]*\})", js)
    if not m:
        raise SystemExit(f"www/{NAMES}.js: the GATED map was not found")
    pairs = re.findall(r"'([^']+)':\s*'([^']+)'", m.group(1))
    if not pairs:
        raise SystemExit(f"www/{NAMES}.js: the GATED map is empty")
    return {gated: (ROOT / "www" / site).read_text(encoding="utf-8") for site, gated in pairs}


def inft_js(name: str = "inft.js") -> str:
    """The iNFT deployer's script (or its records module), with its viem import made a full address: the entrance loads it from a blob."""
    js = (HERE / "src" / name).read_text(encoding="utf-8")
    out, n = re.subn(r"from '\./viem\.js'", f"from 'https://agenticplace.pythai.net/overlord/{VIEM}'", js)
    if n != 1:
        raise SystemExit(f"src/{name}: the viem import was not found")
    return out


def own_viem(name: str) -> str:
    """A deployer's script with viem taken from our own bundle: no other site's code runs on a gated page."""
    js = (HERE / "src" / name).read_text(encoding="utf-8")
    out, n = re.subn(r"from 'https://esm\.sh/viem@2\.58\.8'", f"from 'https://agenticplace.pythai.net/overlord/{VIEM}'", js)
    if n != 1:
        raise SystemExit(f"src/{name}: the viem import was not found")
    return out


def x402_kit() -> str:
    """The x402 suite (~/agenticplace-x402) as a base64 zip: what a person needs to put a paywall on another domain."""
    import base64, io, subprocess, zipfile
    src, buf = Path.home() / "agenticplace-x402", io.BytesIO()
    names = subprocess.run(["git", "ls-files", "--cached", "--others", "--exclude-standard"], cwd=src, check=True, capture_output=True, text=True).stdout.split("\n")
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for n in sorted(set(filter(None, names))):
            if n != "AUDIT.md":       # open findings in other repositories: not part of a kit
                z.writestr(zipfile.ZipInfo("x402-kit/" + n, (2026, 12, 15, 0, 0, 0)), (src / n).read_bytes(), zipfile.ZIP_DEFLATED)
    return base64.b64encode(buf.getvalue()).decode() + "\n"


def tv_video() -> bytes:
    """The television's video: media/overlord-480.mp4, a 480p copy of the operator's overlord.mp4. Neither is in git: the
    repository is public and the video is for the OVERLORD only. Make it with
      ffmpeg -i overlord.mp4 -vf scale=854:480:flags=lanczos -c:v libx264 -preset slow -crf 25 -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart media/overlord-480.mp4"""
    f = HERE / "media/overlord-480.mp4"
    if not f.is_file():
        raise SystemExit(f"{f}: missing; see tv_video() in build.py")
    return f.read_bytes()
def main() -> int:
    out = HERE / "private"
    out.mkdir(exist_ok=True)
    made = {"deploy.html": page(),
            "deploy.js": own_viem("deploy.js"),
            "bridge.html": page("bridge.html"),
            "bridge.js": own_viem("bridge.js"),
            "bridge.json": (HERE / "src/bridge.json").read_text(encoding="utf-8"),
            "launch.html": page("launch.html"),  # the mainnet launch in three buttons, over inft.json and mindx.json
            "launch.js": inft_js("launch.js"),
            "deploy-core.js": inft_js("deploy-core.js"),   # the engine launch.js and inft.js share
            "inft.html": page("inft.html"),
            "inft.js": inft_js(),
            "inft-meta.js": inft_js("inft-meta.js"),
            "inft.json": (HERE / "src/inft.json").read_text(encoding="utf-8"),
            "review.json": (HERE / "src/review.json").read_text(encoding="utf-8"),
            "name-registry.json": (HERE / "src/name-registry.json").read_text(encoding="utf-8"),
            "source.html": page("source.html"),  # every contract's source and description (deploy/publish_source.py)
            "source.js": (HERE / "src/source.js").read_text(encoding="utf-8"),
            "source.json": (HERE / "src/source.json").read_text(encoding="utf-8"),
            "doc-view.js": (HERE / "src/doc-view.js").read_text(encoding="utf-8"),  # the viewer source.js and inft.js share
            "salt.html": page("salt.html"),      # the salt grinder (deploy/saltgrinder/), fed by source.json
            "salt.js": inft_js("salt.js"),
            "mindx.html": page("mindx.html"),   # the steps that open yourname.mindx.eth (deploy/publish_mindx.py)
            "mindx.js": own_viem("mindx.js"),
            "mindx.json": (HERE / "src/mindx.json").read_text(encoding="utf-8"),
            "x402.html": page("x402.html"),     # pay the live testnet demo, and write x402.json for another domain
            "x402.js": (HERE / "src/x402.js").read_text(encoding="utf-8"),
            "x402-kit.txt": x402_kit(),
            "mint.html": mint_page(),
            "mint.js": mint_js(),
            **mint_files(),
            "handoff.md": (ROOT / "deploy/OVERLORD_HANDOFF.md").read_text(encoding="utf-8"),
            "handoff.json": (ROOT / "deploy/handoff.json").read_text(encoding="utf-8"),
            "tv.html": page("tv.html"),          # the OVERLORD television: channel 1 the video, channel 2 off the air
            "tv.js": (HERE / "src/tv.js").read_text(encoding="utf-8"),
            "tv.mp4": tv_video()}
    pairs = [(HERE / "index.html", "overlord/index.html"), (HERE / "gate.php", "api/overlord-gate.php"),
             (HERE / "src/viem.js", f"overlord/{VIEM}"),
             # a gated folder opened by its address goes to the sign-in; so does the names deployer's old public address
             (HERE / "folder.html", "overlord/private/index.html"), (HERE / "folder.html", "marketspace/overlord/deploy/index.html"),
             (HERE / "folder.html", "marketspace/overlord/deploy.html"), (HERE / "folder.js", "marketspace/overlord/deploy.js")]
    served = set(re.findall(r"'([^']+)'\s*=>", (HERE / "gate.php").read_text(encoding="utf-8")))
    missing = sorted(set(made) - served)
    if missing:
        raise SystemExit("gate.php does not serve: " + ", ".join(missing))
    for name, text in made.items():
        data = text if isinstance(text, bytes) else text.encode("utf-8")
        (out / (name + ".php")).write_bytes(STOP.encode("utf-8") + data)
        if name.startswith("mint") and "--with-minter" not in sys.argv:
            continue  # built, not listed: the minter stays off the live site until payments are handled
        pairs.append((out / (name + ".php"), f"overlord/private/{name}.php"))
    for local, remote in pairs:
        print(f"{local} {remote}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
