#!/usr/bin/env python3
"""build_overlord.py: the OVERLORD landing, one page that stands alone, for overlord.ar.io.

Its one job: a visitor types a name and lands in the minter (MINTER below) with that name filled in. A plain form does
it, so the page still has no script. The gates stay, smaller, under it.

Writes deploy/arns-sites/overlord/: index.html and the site's favicon. The page has the look of the OVERLORD entrance
(deploy/docroot/overlord/index.html: the grid, the glow, the wordmark) with its colours written into the page, and
five gates, each a link:

    OVERLORD      https://agenticplace.pythai.net/marketspace/overlord/index.html
    BANKON        https://bankon.ar.io/
    AgenticPlace  https://agenticplace.pythai.net/
    mindX         https://mindx.pythai.net/
    DeltaVerse    https://deltaverse.pythai.net/

Nothing is loaded from another site and there is no script. Nothing is minted here: the form only opens the minter.

    python3 deploy/arns-sites/build_overlord.py
"""
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
WWW = HERE.parent.parent / "www"
OUT = HERE / "overlord"
URL = "https://overlord.ar.io/"
MINTER = "https://agenticplace.pythai.net/marketspace/main/names.html"

# name, address, the line under the name, what the address is shown as
GATES = [
    ("OVERLORD", "https://agenticplace.pythai.net/marketspace/overlord/index.html",
     "The entrance. A wallet signs in; nothing is sent on chain.", "agenticplace.pythai.net/marketspace/overlord"),
    ("BANKON", "https://bankon.ar.io/", "Sovereign identity infrastructure.", "bankon.ar.io"),
    ("AgenticPlace", "https://agenticplace.pythai.net/", "The marketspace for agents.", "agenticplace.pythai.net"),
    ("mindX", "https://mindx.pythai.net/", "The autonomous multi-agent system.", "mindx.pythai.net"),
    ("DeltaVerse", "https://deltaverse.pythai.net/", "The participant experience.", "deltaverse.pythai.net"),
]

CSS = """
:root{--bg:#0E1117;--panel:#1b1f23;--ink:#ffffff;--mute:#9aa3ad;--line:#30363d;--acc:#00cc00;--acc-ink:#031a06;
  --sans:Inter,"SF Pro Text",system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;
  --mono:ui-monospace,SFMono-Regular,Menlo,monospace}
@media (prefers-color-scheme:light){:root{--bg:#f6f8f7;--panel:#ffffff;--ink:#0E1117;--mute:#57606a;--line:#d0d7de;--acc:#0a7d14;--acc-ink:#fff}}
*{box-sizing:border-box}html,body{margin:0}
body{background:var(--bg);color:var(--ink);font-family:var(--sans);line-height:1.5;min-height:100vh;display:flex;flex-direction:column}
.ov{position:relative;flex:1;display:grid;place-items:center;overflow:hidden;padding:3.5rem 1rem 2.5rem}
.ov::before{content:"";position:absolute;inset:-20%;pointer-events:none;
  background:radial-gradient(38rem 24rem at 50% 30%,color-mix(in srgb,var(--acc) 16%,transparent),transparent 70%),
    repeating-linear-gradient(0deg,transparent 0 39px,color-mix(in srgb,var(--line) 55%,transparent) 39px 40px),
    repeating-linear-gradient(90deg,transparent 0 39px,color-mix(in srgb,var(--line) 55%,transparent) 39px 40px);
  -webkit-mask-image:radial-gradient(closest-side,#000 35%,transparent);mask-image:radial-gradient(closest-side,#000 35%,transparent)}
.ov-in{position:relative;text-align:center;width:min(58rem,100%)}
.ov-eye{font:600 .78rem/1 var(--mono);letter-spacing:.42em;color:var(--mute);margin:0 0 1.1rem;text-transform:uppercase}
h1{font:800 clamp(2.6rem,10vw,5.6rem)/1 var(--sans);letter-spacing:.14em;margin:0 0 0 .14em;
  background:linear-gradient(180deg,var(--ink) 30%,color-mix(in srgb,var(--acc) 70%,var(--ink)));-webkit-background-clip:text;background-clip:text;color:transparent}
.ov-rule{width:5rem;height:2px;margin:1.5rem auto;background:linear-gradient(90deg,transparent,var(--acc),transparent)}
.ov-sub{font-size:clamp(1.15rem,1rem + 1vw,1.6rem);line-height:1.35;margin:0 auto 1.8rem;max-width:34ch}
.claim{display:grid;gap:.7rem;margin:0 auto;text-align:left}
.claim label{font-weight:600}
.claim .f{display:flex;min-height:4rem;border:2px solid var(--line);border-radius:14px;background:var(--panel);overflow:hidden}
.claim .f:focus-within{border-color:var(--acc);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 30%,transparent)}
.claim input{flex:1 1 auto;min-width:0;border:0;outline:0;background:none;color:inherit;font:600 1.35rem var(--sans);padding:.6rem 1.1rem}
.claim .f span{display:flex;align-items:center;padding:0 1.1rem 0 .3rem;color:var(--mute);font-size:1.1rem;white-space:nowrap}
.claim button{min-height:4rem;border:0;border-radius:14px;background:var(--acc);color:var(--acc-ink);font:800 1.15rem var(--sans);padding:.6rem 1.8rem;cursor:pointer}
.claim button:hover{filter:brightness(1.08)}
.claim button:focus-visible,a:focus-visible{outline:3px solid var(--acc);outline-offset:3px}
.ov-fine{color:var(--mute);margin:.9rem 0 0;text-align:left}
.ov-fine a{color:var(--acc)}
.how{list-style:none;counter-reset:h;margin:2.4rem 0 0;padding:0;text-align:left;border-top:1px solid var(--line)}
.how li{counter-increment:h;display:grid;grid-template-columns:2.2rem minmax(0,1fr);gap:.1rem .6rem;padding:.95rem 0;border-bottom:1px solid var(--line)}
.how li::before{content:counter(h);font:800 1.2rem var(--sans);color:var(--acc);grid-row:1/3}
.how span{color:var(--mute)}
.gates{display:flex;flex-wrap:wrap;justify-content:center;gap:.4rem 1.6rem;margin:2.2rem 0 0}
.gates a{color:var(--mute);text-decoration:none;padding:.6rem 0;font-weight:600}
.gates a:hover{color:var(--acc)}
@media (min-width:760px){.claim{grid-template-columns:minmax(0,1fr) auto}.claim label{grid-column:1/-1}.how li{grid-template-columns:2.2rem 15rem minmax(0,1fr)}.how li::before{grid-row:auto}}
@media (max-width:480px){.claim input{font-size:1.1rem;padding:.6rem .8rem}.claim .f span{font-size:.92rem;padding-right:.8rem}}
@media (min-width:1800px){html{font-size:125%}}
footer{color:var(--mute);font-size:.82rem;text-align:center;padding:1rem 1.25rem 1.4rem;border-top:1px solid var(--line)}
"""


def main():
    icon = (OUT / "favicon.png").read_bytes() if (OUT / "favicon.png").exists() else (WWW / "gfx/fav/favicon-96.png").read_bytes()   # www/ is not in the public repository
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    (OUT / "favicon.png").write_bytes(icon)
    title = "OVERLORD: your name on ar.io"
    about = "Choose a name: yourname_overlord.ar.io, with its own permanent page on Arweave. See if it is free and what it will show."
    gates = "\n".join(f'    <a href="{href}" title="{line}">{name}</a>' for name, href, line, _ in GATES)
    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{about}">
<link rel="canonical" href="{URL}">
<meta name="theme-color" content="#0E1117">
<link rel="icon" type="image/png" href="favicon.png">
<meta property="og:type" content="website">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{about}">
<meta property="og:url" content="{URL}">
<style>{CSS}</style>
</head>
<body>
<main class="ov"><div class="ov-in">
  <p class="ov-eye">AgenticPlace</p>
  <h1>OVERLORD</h1>
  <div class="ov-rule"></div>
  <p class="ov-sub">Your name on ar.io, with a permanent page of its own.</p>
  <form class="claim" action="{MINTER}" method="get">
    <label for="n">Choose a name</label>
    <div class="f"><input id="n" name="label" required maxlength="51" pattern="[A-Za-z0-9]([A-Za-z0-9\\-]*[A-Za-z0-9])?" title="Letters, numbers and hyphens, with no hyphen first or last" placeholder="yourname" autocomplete="off" autocapitalize="off" spellcheck="false"><span>_overlord.ar.io</span></div>
    <button type="submit">See if it is free</button>
  </form>
  <p class="ov-fine">No wallet is needed to look, or to publish your page. See one working: <a href="https://tv_overlord.ar.io/">tv_overlord.ar.io</a></p>
  <ol class="how">
    <li><b>Choose the name</b><span>The minter reads the registry and shows at once whether it is free.</span></li>
    <li><b>Publish its page</b><span>Made for you from the name, or your own files. The default page is free, and stays on Arweave for good.</span></li>
    <li><b>Submit the name</b><span>Free. The owner of overlord decides, and mints it to your Solana address.</span></li>
  </ol>
  <nav class="gates" aria-label="Gates">
{gates}
  </nav>
</div></main>
<footer>overlord, a permanent name on ar.io. You hold your own private key: no page here asks for it.</footer>
</body>
</html>
"""
    (OUT / "index.html").write_text(html)
    for p in sorted(OUT.iterdir()):
        print(f"{p.stat().st_size:>8}  {p.name}")


if __name__ == "__main__":
    main()
