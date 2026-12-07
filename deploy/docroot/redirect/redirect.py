#!/usr/bin/env python3
"""redirect.py: send visitors of the original agenticplace.pythai.net landing page to /marketspace/, and take it back.

  python3 deploy/docroot/redirect/redirect.py status   # which live pages carry the redirect (reads only)
  python3 deploy/docroot/redirect/redirect.py on       # upload the landing page with the redirect block added (REDIRECT
                                                       # lists which pages get it); every other page as saved
  python3 deploy/docroot/redirect/redirect.py off      # upload each original page exactly as saved: the site is restored

Temporary. Only the landing page (/) redirects; /browse, /register, /agents and the other pages are served as they were.
The landing page is not changed apart from one marked block at the top of <head>:

  <!-- marketspace-redirect:begin ... --> a short script and a <noscript> refresh <!-- marketspace-redirect:end -->

original/ holds each page byte for byte as the live site served it on 2026-12-06, before the block was added. "off"
uploads those files, so restoring needs nothing but this command. Nothing else on the site is touched: no .htaccess, no
script, no stylesheet, no API, and nothing under /marketspace/.

A visitor is not redirected when
  - the address carries ?original (for example https://agenticplace.pythai.net/?original), or
  - they arrive from a page under /marketspace/ (its links to the Algorand register and the agent browser still work).
Either one is remembered for that browser tab, so the original site can be walked through as before.

If an original page is edited while the redirect is on, save the new version in original/ (without the block) first.
Uploads go through ~/mindX/AgenticPlace/live-sync/tools/hpanel.py, one operator OK per run. Stdlib only.
"""
import hashlib, re, subprocess, sys, time, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ORIG = HERE / "original"
SITE = "https://agenticplace.pythai.net"
HPANEL = Path.home() / "mindX/AgenticPlace/live-sync/tools/hpanel.py"
PAGES = ["index.html", "agents.html", "browse.html", "chainmarketcap.html", "deploy.html", "docs.html", "minter.html",
         "register.html", "explore-agents.html", "allchain.html", "listings/index.html"]
REDIRECT = ["index.html"]  # the pages that carry the block when on: the landing page only. The rest stay as they were
BLOCK = """
<!-- OVERLORD ----------------------------------> /marketspace/ -->
<!-- marketspace-redirect:begin (temporary: remove this block, or run deploy/docroot/redirect/redirect.py off, to restore the page) -->
<script>(function(){try{var s=sessionStorage;if(/[?&]original\\b/.test(location.search)||document.referrer.indexOf(location.origin+'/marketspace/')===0)s.setItem('apOriginal','1');if(s.getItem('apOriginal'))return}catch(e){}location.replace('/marketspace/')})();</script>
<noscript><meta http-equiv="refresh" content="0;url=/marketspace/"></noscript>
<!-- marketspace-redirect:end -->"""


def with_block(html: str) -> str:
    out, n = re.subn(r"(<head[^>]*>)", lambda m: m.group(1) + BLOCK, html, count=1, flags=re.I)
    if n != 1:
        raise SystemExit("no <head> found")
    return out


def live(page: str) -> bytes:
    req = urllib.request.Request(f"{SITE}/{page}?c={time.time_ns()}", headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read()


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
    want = {}
    for p in PAGES:
        raw = (ORIG / p).read_bytes()
        if b"marketspace-redirect" in raw:
            raise SystemExit(f"original/{p} already carries the block: it is not an original")
        want[p] = with_block(raw.decode("utf-8")).encode("utf-8") if cmd == "on" and p in REDIRECT else raw
    if cmd in ("on", "off"):
        out = HERE / ".build"
        pairs = []
        for p, b in want.items():
            f = out / p
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(b)
            pairs += [str(f), p]
        subprocess.run([sys.executable, str(HPANEL), "put", "agenticplace.pythai.net", *pairs], check=True)
    bad = 0
    for p in PAGES:
        b = live(p)
        state = "redirects" if b"marketspace-redirect:begin" in b else "original"
        if cmd in ("on", "off"):
            ok = sha(b) == sha(want[p])
            bad += not ok
            state += "  live file matches" if ok else "  LIVE FILE DIFFERS"
        elif state == "original" and sha(b) != sha((ORIG / p).read_bytes()):
            state += " (but differs from the saved copy)"
        print(f"{state:40} /{p}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
