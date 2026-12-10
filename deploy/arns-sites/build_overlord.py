#!/usr/bin/env python3
"""build_overlord.py: the OVERLORD gates, one page that stands alone, for overlord.ar.io.

Writes deploy/arns-sites/overlord/: index.html and the site's favicon. The page has the look of the OVERLORD entrance
(deploy/docroot/overlord/index.html: the grid, the glow, the wordmark) with its colours written into the page, and
five gates, each a link:

    OVERLORD      https://agenticplace.pythai.net/marketspace/overlord/index.html
    BANKON        https://bankon.ar.io/
    AgenticPlace  https://agenticplace.pythai.net/
    mindX         https://mindx.pythai.net/
    DeltaVerse    https://deltaverse.pythai.net/
    Names         https://agenticplace.pythai.net/marketspace/names.html

and under them one strip for the film: the hackathon entry at ETHGlobal, with the first OVERLORD video
(https://ethglobal.com/showcase/agenticplace-gpcf5).

Nothing is loaded from another site and there is no script: the page is links. The mint form for names under overlord
is not here; it stays on the Marketspace (www/overlord-names.html; build_overlord_names.py makes a standalone copy).

    python3 deploy/arns-sites/build_overlord.py
"""
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
WWW = HERE.parent.parent / "www"
OUT = HERE / "overlord"
URL = "https://overlord.ar.io/"

# name, address, the line under the name, what the address is shown as
GATES = [
    ("OVERLORD", "https://agenticplace.pythai.net/marketspace/overlord/index.html",
     "The entrance. A wallet signs in; nothing is sent on chain.", "agenticplace.pythai.net/marketspace/overlord"),
    ("BANKON", "https://bankon.ar.io/", "Sovereign identity infrastructure.", "bankon.ar.io"),
    ("AgenticPlace", "https://agenticplace.pythai.net/", "The marketspace for agents.", "agenticplace.pythai.net"),
    ("mindX", "https://mindx.pythai.net/", "The autonomous multi-agent system.", "mindx.pythai.net"),
    ("DeltaVerse", "https://deltaverse.pythai.net/", "The participant experience.", "deltaverse.pythai.net"),
    ("Names", "https://agenticplace.pythai.net/marketspace/names.html", "A permanent name under overlord, yourname_overlord. Not the owner? Submit it.", "yourname_overlord.ar.io"),
]
FILM = ("https://ethglobal.com/showcase/agenticplace-gpcf5", "The first OVERLORD video",
        "The hackathon entry at ETHGlobal Agentic Markets 2026. Complete; thank you, ETHGlobal.", "ethglobal.com/showcase/agenticplace-gpcf5")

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
.ov-sub{font:600 .82rem/1.4 var(--mono);letter-spacing:.3em;color:var(--mute);margin:0 0 2.4rem;text-transform:uppercase}
.gates{display:grid;grid-template-columns:repeat(auto-fit,minmax(12.5rem,1fr));gap:1rem;text-align:left}
.gate{display:block;position:relative;text-decoration:none;color:inherit;padding:1.25rem 1.3rem 1.15rem;border:1px solid var(--line);
  border-radius:14px;background:color-mix(in srgb,var(--panel) 86%,transparent);transition:transform .15s,border-color .15s,box-shadow .15s}
.gate:hover,.gate:focus-visible{transform:translateY(-2px);border-color:var(--acc);outline:none;
  box-shadow:0 0 0 1px var(--acc),0 0 2rem -.6rem color-mix(in srgb,var(--acc) 70%,transparent)}
.gate b{display:block;font:800 1.15rem/1.2 var(--sans);letter-spacing:.12em}
.gate span{display:block;margin:.45rem 0 .8rem;color:var(--mute);font-size:.92rem}
.gate i{display:block;font:normal .74rem/1.3 var(--mono);color:var(--acc);overflow-wrap:anywhere}
.gate.first{grid-column:1/-1;text-align:center;border-color:var(--acc);padding:1.6rem 1.3rem 1.4rem}
.gate.first b{font-size:1.5rem;letter-spacing:.26em;margin-left:.26em}
footer{color:var(--mute);font-size:.82rem;text-align:center;padding:1rem 1.25rem 1.4rem;border-top:1px solid var(--line)}
.film{display:block;margin:1rem 0 0;text-decoration:none;color:inherit;padding:1rem 1.3rem;border:1px dashed var(--acc);border-radius:14px;
 background:color-mix(in srgb,var(--acc) 7%,transparent);text-align:center;transition:transform .15s,box-shadow .15s}
.film:hover,.film:focus-visible{transform:translateY(-2px);outline:none;box-shadow:0 0 0 1px var(--acc),0 0 2rem -.6rem var(--acc)}
.film b{display:block;font:800 1rem/1.2 var(--sans);letter-spacing:.2em;text-transform:uppercase}
.film b::before{content:"\25B6\00a0\00a0";color:var(--acc)}
.film span{display:block;margin:.4rem 0 .5rem;color:var(--mute);font-size:.9rem}
.film i{font:normal .74rem/1.3 var(--mono);color:var(--acc)}
@media (prefers-reduced-motion:reduce){.film{transition:none}.film:hover{transform:none}.gate{transition:none}.gate:hover,.gate:focus-visible{transform:none}}
"""


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    shutil.copyfile(WWW / "gfx" / "fav" / "favicon-96.png", OUT / "favicon.png")
    title = "OVERLORD: the gates"
    about = "The gates of the OVERLORD: the entrance, BANKON, AgenticPlace, mindX, DeltaVerse and Names, and the first OVERLORD video."
    film = f'  <a class="film" href="{FILM[0]}" rel="noopener"><b>{FILM[1]}</b><span>{FILM[2]}</span><i>{FILM[3]}</i></a>'
    gates = "\n".join(
        f'    <a class="gate{" first" if n == 0 else ""}" href="{href}"><b>{name}</b><span>{line}</span><i>{shown}</i></a>'
        for n, (name, href, line, shown) in enumerate(GATES))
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
  <p class="ov-sub">The gates</p>
  <nav class="gates" aria-label="Gates">
{gates}
  </nav>
{film}
</div></main>
<footer>overlord, a permanent name on ar.io. You hold your own private key: no gate here asks for it.</footer>
</body>
</html>
"""
    (OUT / "index.html").write_text(html)
    for p in sorted(OUT.iterdir()):
        print(f"{p.stat().st_size:>8}  {p.name}")


if __name__ == "__main__":
    main()
