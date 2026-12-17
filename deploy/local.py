#!/usr/bin/env python3
"""local.py: run the OVERLORD deployer on this machine, with no server and no sign-in.

  python3 deploy/local.py            then open  http://127.0.0.1:8790/overlord/launch.html   (the mainnet launch: check, deploy, open)
                                                http://127.0.0.1:8790/overlord/bridge.html   (bridge and PAI)
                                                http://127.0.0.1:8790/overlord/inft.html     (iNFT suite, THOT, BANKON PYTHAI)
                                                http://127.0.0.1:8790/overlord/deploy.html   (bankon.eth names)
                                                http://127.0.0.1:8790/overlord/bankon.html   (mint a name as bankon.eth's owner)

It serves the built site (www/) and lays the operator-only deployer files (deploy/docroot/overlord/src/) over
/overlord/, on 127.0.0.1 only, so nothing operator-only leaves this machine. The pages read the live chains and open
your own wallet for each signature; this script holds no key and sends nothing. Refresh the transaction lists first:
python3 deploy/publish.py, python3 deploy/publish_bridge.py and python3 deploy/publish_inft.py. Stdlib only."""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "deploy/docroot/overlord/src"
OVERLAY = {"/overlord/" + p.name: p for p in SRC.iterdir() if p.is_file()}
OVERLAY["/overlord/handoff.json"] = ROOT / "deploy/handoff.json"
OVERLAY["/overlord/tv.mp4"] = ROOT / "deploy/docroot/overlord/media/overlord-480.mp4"  # git-ignored; made from the operator's video


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        hit = OVERLAY.get(path.split("?", 1)[0].split("#", 1)[0])
        return str(hit) if hit else super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
    if not (ROOT / "www/ap.css").exists():
        raise SystemExit("www/ is not built: run python3 docs/review/build.py first")
    print(f"OVERLORD deployer on this machine only:\n  http://127.0.0.1:{port}/overlord/launch.html\n  http://127.0.0.1:{port}/overlord/bridge.html\n  http://127.0.0.1:{port}/overlord/inft.html\n  http://127.0.0.1:{port}/overlord/deploy.html\n  http://127.0.0.1:{port}/overlord/bankon.html\nCtrl-C to stop.")
    ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(ROOT / "www"))).serve_forever()
