#!/usr/bin/env python3
"""build_tv_landing.py: the OVERLORD television as a landing for the minter.

Takes the page tv_overlord.ar.io serves and adds one row under the set: type a name, and the minter opens with it filled
in. Nothing else in the page changes. A plain form, so it works with no script and with the set switched off.

    curl -s https://tv_overlord.ar.io/ -o live.html
    python3 deploy/arns-sites/build_tv_landing.py live.html <folder for index.html>
"""
import sys
from pathlib import Path

MINTER = "https://agenticplace.pythai.net/marketspace/main/names.html"
ROW = """<!-- the way to the minter -->
<style>
.tv-name{display:grid;gap:.7rem;max-width:1100px;margin:1.4rem auto 2.4rem;padding:1.3rem;border:1px solid rgba(127,127,127,.35);border-radius:16px;background:rgba(127,127,127,.1)}
.tv-name>*{margin:0}.tv-name h2{font-size:1.35rem;line-height:1.2}.tv-name p{opacity:.8}
.tv-name .f{display:flex;min-height:3.6rem;border:2px solid rgba(127,127,127,.5);border-radius:12px;overflow:hidden}
.tv-name .f:focus-within{border-color:#1f9d3a;box-shadow:0 0 0 3px rgba(93,255,122,.3)}
.tv-name input{flex:1 1 auto;min-width:0;border:0;outline:0;background:none;color:inherit;font:600 1.2rem system-ui,sans-serif;padding:.5rem .9rem}
.tv-name .f span{display:flex;align-items:center;padding-right:.9rem;opacity:.75;white-space:nowrap}
.tv-name button{min-height:3.6rem;border:0;border-radius:12px;background:#0a7d14;color:#fff;font:800 1.05rem system-ui,sans-serif;padding:.5rem 1.6rem;cursor:pointer}
.tv-name button:hover{background:#0c9018}.tv-name button:focus-visible{outline:3px solid #1f9d3a;outline-offset:3px}
@media (min-width:760px){.tv-name{grid-template-columns:minmax(0,1fr) auto}.tv-name h2,.tv-name p{grid-column:1/-1}}
@media (min-width:1700px){.tv-name{max-width:1500px;font-size:1.25rem}}
</style>
<form class="tv-name" action="%s" method="get">
  <h2><label for="tv-label">This is tv_overlord.ar.io. Choose your own name.</label></h2>
  <div class="f"><input id="tv-label" name="label" required maxlength="51" pattern="[A-Za-z0-9]([A-Za-z0-9\\-]*[A-Za-z0-9])?" title="Letters, numbers and hyphens, with no hyphen first or last" placeholder="yourname" autocomplete="off" autocapitalize="off" spellcheck="false"><span>_overlord.ar.io</span></div>
  <button type="submit">See if it is free</button>
  <p>A permanent page on Arweave, made for you from the name. Looking and publishing need no wallet.</p>
</form>
""" % MINTER

page = Path(sys.argv[1]).read_text()
if "tv-name" in page: raise SystemExit("this page has the row already")
if page.count("</main>") != 1: raise SystemExit("the end of the page's main part was not found")
out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
(out / "index.html").write_text(page.replace("</main>", ROW + "</main>"))
print(out / "index.html", (out / "index.html").stat().st_size, "bytes; free to publish under 107,520")
