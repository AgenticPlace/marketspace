#!/usr/bin/env python3
"""build.py: make the gated copies of the OVERLORD deploy page, for upload to /overlord/ on agenticplace.pythai.net.

  python3 deploy/docroot/overlord/build.py          # writes private/*.php here and prints the upload list

src/ holds the page as it is written and tested (deploy.html, deploy.js, and name-registry.json from deploy/publish.py).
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


def page() -> str:
    h = (HERE / "src/deploy.html").read_text(encoding="utf-8")
    m = re.search(r'(?s)<header class="top">.*</main>', h)
    if not m:
        raise SystemExit("src/deploy.html: header and main not found")
    f = m.group(0)
    f = re.sub(r'href="\.\./docs/deploy/OVERLORD_HANDOFF\.html"', 'href="#handoff" data-gated="handoff.md"', f)
    f = re.sub(r'href="\.\./', 'href="/marketspace/', f)
    f = re.sub(r'href="(names\.html|index\.html)"', r'href="/marketspace/overlord/\1"', f)
    return f


def main() -> int:
    out = HERE / "private"
    out.mkdir(exist_ok=True)
    made = {"deploy.html": page(),
            "deploy.js": (HERE / "src/deploy.js").read_text(encoding="utf-8"),
            "name-registry.json": (HERE / "src/name-registry.json").read_text(encoding="utf-8"),
            "handoff.md": (ROOT / "deploy/OVERLORD_HANDOFF.md").read_text(encoding="utf-8"),
            "handoff.json": (ROOT / "deploy/handoff.json").read_text(encoding="utf-8")}
    pairs = [(HERE / "index.html", "overlord/index.html"), (HERE / "gate.php", "overlord/gate.php")]
    for name, text in made.items():
        (out / (name + ".php")).write_text(STOP + text, encoding="utf-8")
        pairs.append((out / (name + ".php"), f"overlord/private/{name}.php"))
    for local, remote in pairs:
        print(f"{local} {remote}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
