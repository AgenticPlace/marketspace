#!/usr/bin/env python3
"""Build the review pages (new work, 2026-12-03). Standard library only.

    python3 docs/review/build.py

- www/roadmap.html   <- generated from docs/ROADMAP.md (a small Markdown subset: headings, paragraphs, nested and
                        task lists, tables, fenced code, links, bold, italic, inline code, rules).
- www/faq.html       <- hand-written; only the block between <!--STATS:BEGIN--> and <!--STATS:END--> is refreshed
                        with the roadmap's progress, so the two pages always agree.
- www/drawbridge/technical.html <- generated from bridge/drawbridge/TECHNICAL.md (relative links point at GitHub).
- www/drawbridge/faq.html       <- hand-written; only its <style> is refreshed.
- www/drawbridge/ap.css, ap-login.js <- copied from www/, so the dapp folder runs on its own.
Run it after editing ROADMAP.md. Both pages are self-contained: no CDN, no webfonts, no build step to view them.
"""
import html
import re
import sys
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent
SRC = DOCS / "ROADMAP.md"
WWW = DOCS.parent / "www"
OUT = WWW / "roadmap.html"
FAQ = WWW / "faq.html"
CSS = (Path(__file__).resolve().parent / "style.css").read_text()


def slug(text: str) -> str:
    """GitHub-style heading anchors, so links like ROADMAP.md#funding work on both GitHub and here."""
    t = re.sub(r"<[^>]+>", "", text).lower()
    t = re.sub(r"[^\w\- ]", "", t, flags=re.UNICODE)
    return t.strip().replace(" ", "-")


REPO_BLOB = "https://github.com/AgenticPlace/marketspace/blob/main/"
LINK_BASE = None  # set while rendering a document whose relative links should point at GitHub (e.g. "bridge/drawbridge/")


def www_url(url: str) -> str:
    """ROADMAP.md links are relative to docs/; the pages are served from www/ (a sibling folder)."""
    if url.startswith(("http", "#", "mailto:")):
        return url
    if LINK_BASE is not None:
        import posixpath
        return REPO_BLOB + posixpath.normpath(LINK_BASE + url)
    if url.startswith(("http", "#", "mailto:")):
        return url
    if url.startswith("../www/"):
        return url[len("../www/"):]
    if url.startswith("../"):
        return url  # docs/ and www/ are both one level deep
    return "../docs/" + url


def inline(text: str) -> str:
    codes: list[str] = []

    def keep(m):
        codes.append(f"<code>{html.escape(m.group(1))}</code>")
        return f"\x00{len(codes) - 1}\x00"

    t = re.sub(r"`([^`]+)`", keep, text)
    t = html.escape(t, quote=False)

    def link(m):
        label, url = m.group(1), m.group(2)
        url = www_url(url)
        ext = ' rel="noopener" target="_blank"' if url.startswith("http") else ""
        return f'<a href="{html.escape(url, quote=True)}"{ext}>{label}</a>'

    t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", t)
    t = t.replace("🔒", '<span class="lock" title="needs your explicit OK">🔒</span>')
    return re.sub(r"\x00(\d+)\x00", lambda m: codes[int(m.group(1))], t)


def li_classes(raw: str) -> list[str]:
    c = []
    if raw.startswith("[x]"):
        c.append("task done")
    elif raw.startswith("[ ]"):
        c.append("task open")
    if "🔒" in raw:
        c.append("needs-ok")
    if re.search(r"\(\*\*OP\*\*|\(OP[),]|\*\*OP\*\*\)|\(C→OP|\(OP decides", raw):
        c.append("op")
    return c


def render(md: str) -> tuple[str, list[tuple[int, str, str]]]:
    lines = md.split("\n")
    out: list[str] = []
    toc: list[tuple[int, str, str]] = []
    i = 0
    para: list[str] = []
    list_stack: list[tuple[int, str]] = []  # (indent, tag)

    def flush_para():
        if para:
            out.append(f"<p>{inline(' '.join(para))}</p>")
            para.clear()

    def close_lists(to_indent: int = -1):
        while list_stack and list_stack[-1][0] > to_indent:
            out.append(f"</li></{list_stack.pop()[1]}>")

    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            flush_para(); close_lists()
            j = i + 1
            while j < len(lines) and not lines[j].startswith("```"):
                j += 1
            out.append(f"<pre><code>{html.escape(chr(10).join(lines[i + 1:j]))}</code></pre>")
            i = j + 1
            continue
        m = re.match(r"^(#{1,4})\s+(.*)$", line)
        if m:
            flush_para(); close_lists()
            level, text = len(m.group(1)), m.group(2)
            sid = slug(text)
            toc.append((level, inline(text), sid))
            out.append(f'<h{level} id="{sid}">{inline(text)}</h{level}>')
            i += 1
            continue
        if re.match(r"^---+\s*$", line):
            flush_para(); close_lists()
            out.append("<hr>")
            i += 1
            continue
        if line.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s\-:|]+\|\s*$", lines[i + 1]):
            flush_para(); close_lists()
            cells = lambda r: [c.strip() for c in r.strip().strip("|").split("|")]
            head = cells(line)
            rows = []
            j = i + 2
            while j < len(lines) and lines[j].startswith("|"):
                rows.append(cells(lines[j]))
                j += 1
            out.append('<div class="table"><table><thead><tr>' + "".join(f"<th>{inline(h)}</th>" for h in head) + "</tr></thead><tbody>")
            for r in rows:
                out.append("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>")
            out.append("</tbody></table></div>")
            i = j
            continue
        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", line)
        if m:
            flush_para()
            indent, marker, raw = len(m.group(1)), m.group(2), m.group(3)
            tag = "ol" if marker[0].isdigit() else "ul"
            if list_stack and indent > list_stack[-1][0]:
                out.append(f"<{tag}>")
                list_stack.append((indent, tag))
            else:
                close_lists(indent)
                if list_stack and list_stack[-1][0] == indent:
                    out.append("</li>")
                else:
                    out.append(f"<{tag}>")
                    list_stack.append((indent, tag))
            cls = li_classes(raw)
            body = raw
            if raw.startswith("[x]") or raw.startswith("[ ]"):
                mark = "✓" if raw.startswith("[x]") else ""
                body = f'<span class="box" aria-hidden="true">{mark}</span>' + inline(raw[3:].strip())
            else:
                body = inline(raw)
            out.append(f'<li class="{" ".join(cls)}">{body}' if cls else f"<li>{body}")
            i += 1
            continue
        if not line.strip():
            flush_para()
            if not (i + 1 < len(lines) and re.match(r"^\s+([-*]|\d+\.)\s", lines[i + 1])):
                close_lists()
            i += 1
            continue
        if list_stack and line.startswith("  "):
            out[-1] += " " + inline(line.strip())  # continuation of a list item
            i += 1
            continue
        close_lists()
        para.append(line.strip())
        i += 1
    flush_para(); close_lists()
    return "\n".join(out), toc


def stats(md: str) -> dict:
    phases = []
    cur = None
    for line in md.split("\n"):
        h = re.match(r"^## (.*)$", line)
        if h:
            cur = {"name": h.group(1), "done": 0, "open": 0, "ok": 0}
            phases.append(cur)
            continue
        t = re.match(r"^\s*- \[( |x)\]", line)
        if t and cur is not None:
            cur["done" if t.group(1) == "x" else "open"] += 1
            if t.group(1) == " " and "🔒" in line:
                cur["ok"] += 1
    phases = [p for p in phases if p["done"] + p["open"]]
    return {
        "phases": phases,
        "done": sum(p["done"] for p in phases),
        "open": sum(p["open"] for p in phases),
        "ok": sum(p["ok"] for p in phases),
    }


def stats_html(s: dict) -> str:
    total = s["done"] + s["open"]
    pct = round(100 * s["done"] / total) if total else 0
    rows = []
    for p in s["phases"]:
        n = p["done"] + p["open"]
        w = round(100 * p["done"] / n)
        rows.append(
            f'<li><a href="roadmap.html#{slug(p["name"])}">{inline(p["name"])}</a>'
            f'<span class="bar" role="img" aria-label="{p["done"]} of {n} done"><span style="width:{w}%"></span></span>'
            f'<span class="num">{p["done"]}/{n}</span></li>'
        )
    return (
        f'<div class="stats"><div class="kpis">'
        f'<div><b>{pct}%</b><span>of roadmap items done</span></div>'
        f'<div><b>{s["done"]}</b><span>done and verified</span></div>'
        f'<div><b>{s["open"]}</b><span>open</span></div>'
        f'<div><b>{s["ok"]}</b><span>open items needing your OK 🔒</span></div>'
        f'</div><ul class="phases">{"".join(rows)}</ul></div>'
    )


COUNTDOWN_JS = """
(function(){var end=Date.UTC(2026,11,6,17,0,0),el=document.getElementById('countdown');
function tick(){var ms=end-Date.now();if(ms<=0){el.textContent='deadline passed';return}
var d=Math.floor(ms/864e5),h=Math.floor(ms%864e5/36e5),m=Math.floor(ms%36e5/6e4);
el.textContent=d+'d '+h+'h '+m+'m left';}tick();setInterval(tick,30000);})();
"""

FILTER_JS = """
(function(){var q=document.getElementById('q'),chips=document.querySelectorAll('[data-f]'),f='all';
function apply(){var s=q.value.trim().toLowerCase();
document.querySelectorAll('main li').forEach(function(li){
 var ok=f==='all'||(f==='open'&&li.classList.contains('open'))||(f==='done'&&li.classList.contains('done'))||
  (f==='ok'&&li.classList.contains('needs-ok')&&li.classList.contains('open'))||(f==='op'&&li.classList.contains('op')&&li.classList.contains('open'));
 if(f!=='all'&&!li.classList.contains('task'))ok=false;
 if(ok&&s)ok=li.textContent.toLowerCase().indexOf(s)>=0;
 li.hidden=!ok;});
document.querySelectorAll('main table tr').forEach(function(tr){if(tr.parentNode.tagName!=='TBODY')return;
 tr.hidden=!!s&&tr.textContent.toLowerCase().indexOf(s)<0;});}
chips.forEach(function(c){c.addEventListener('click',function(){chips.forEach(function(x){x.setAttribute('aria-pressed','false')});
 c.setAttribute('aria-pressed','true');f=c.dataset.f;apply();});});q.addEventListener('input',apply);})();
"""


def build_roadmap(md: str, s: dict) -> str:
    body, toc = render(md)
    title_html = toc[0][1] if toc else "Roadmap"
    nav = "".join(
        f'<a class="l{lvl}" href="#{sid}">{re.sub(r"</?a[^>]*>", "", txt)}</a>' for lvl, txt, sid in toc[1:] if lvl in (2, 3)
    )
    body = re.sub(r"^<h1[^>]*>.*?</h1>\n", "", body, count=1)
    body = re.sub(r"<hr>\n(?=<h2)", "", body)  # h2 already draws a rule
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Roadmap · AgenticPlace × ETHGlobal Agentic Markets 2026</title>
<meta name="generator" content="docs/review/build.py from docs/ROADMAP.md">
<style>{CSS}</style>
</head>
<body>
<header class="top">
  <div class="wrap">
    <a class="crumb" href="faq.html">← FAQ &amp; doc summary</a>
    <h1>{title_html}</h1>
    <p class="sub">Generated from <a href="../docs/ROADMAP.md">docs/ROADMAP.md</a> · <span id="countdown" class="pill">deadline Sun Dec 6, 17:00 UTC</span></p>
    {stats_html(s)}
    <div class="tools" role="toolbar" aria-label="Filter roadmap items">
      <button data-f="all" aria-pressed="true">All</button>
      <button data-f="open" aria-pressed="false">Open</button>
      <button data-f="done" aria-pressed="false">Done</button>
      <button data-f="ok" aria-pressed="false">Needs your OK 🔒</button>
      <button data-f="op" aria-pressed="false">Yours (OP)</button>
      <input id="q" type="search" placeholder="Search the roadmap…" aria-label="Search the roadmap">
    </div>
  </div>
</header>
<div class="wrap layout">
  <nav class="toc" aria-label="Sections">{nav}</nav>
  <main class="doc">
{body}
  </main>
</div>
<footer class="wrap foot">Regenerate with <code>python3 docs/review/build.py</code> after editing ROADMAP.md. · <a href="faq.html">FAQ &amp; doc summary</a></footer>
<script>{COUNTDOWN_JS}{FILTER_JS}</script>
</body>
</html>
"""


DRAW = WWW / "drawbridge"
TECH_SRC = DOCS.parent / "bridge" / "drawbridge" / "TECHNICAL.md"


def build_technical() -> str:
    global LINK_BASE
    LINK_BASE = "bridge/drawbridge/"
    try:
        body, toc = render(TECH_SRC.read_text())
    finally:
        LINK_BASE = None
    title_html = toc[0][1] if toc else "Drawbridge"
    nav = "".join(f'<a class="l{lvl}" href="#{sid}">{re.sub(r"</?a[^>]*>", "", txt)}</a>' for lvl, txt, sid in toc[1:] if lvl == 2)
    body = re.sub(r"^<h1[^>]*>.*?</h1>\n", "", body, count=1)
    body = re.sub(r"<hr>\n(?=<h2)", "", body)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Drawbridge · technical reference · AgenticPlace</title>
<meta name="generator" content="docs/review/build.py from bridge/drawbridge/TECHNICAL.md">
<style>{CSS}</style>
</head>
<body>
<header class="top">
  <div class="wrap">
    <a class="crumb" href="index.html">← Drawbridge</a> · <a class="crumb" href="faq.html">Bridge FAQ</a>
    <h1>{title_html}</h1>
    <p class="sub">Generated from <a href="{REPO_BLOB}bridge/drawbridge/TECHNICAL.md" rel="noopener" target="_blank">bridge/drawbridge/TECHNICAL.md</a>; links to files open on GitHub.</p>
  </div>
</header>
<div class="wrap layout">
  <nav class="toc" aria-label="Sections">{nav}</nav>
  <main class="doc">
{body}
  </main>
</div>
<footer class="wrap foot"><a href="index.html">Drawbridge</a> · <a href="faq.html">Bridge FAQ</a> · <a href="../faq.html">AgenticPlace FAQ</a></footer>
</body>
</html>
"""


def build_drawbridge() -> None:
    (DRAW / "technical.html").write_text(build_technical())
    for f in ("ap.css", "ap-login.js"):
        (DRAW / f).write_text((WWW / f).read_text())
    bf = DRAW / "faq.html"
    if bf.exists():
        bf.write_text(re.sub(r"<style>.*?</style>", lambda _: f"<style>{CSS}</style>", bf.read_text(), count=1, flags=re.S))


def main() -> int:
    md = SRC.read_text()
    build_drawbridge()
    s = stats(md)
    OUT.write_text(build_roadmap(md, s))
    faq = FAQ.read_text()
    a, b = "<!--STATS:BEGIN-->", "<!--STATS:END-->"
    if a not in faq or b not in faq:
        print("faq.html has no STATS markers", file=sys.stderr)
        return 1
    faq = faq[: faq.index(a) + len(a)] + stats_html(s) + faq[faq.index(b):]
    faq = re.sub(r"<style>.*?</style>", lambda _: f"<style>{CSS}</style>", faq, count=1, flags=re.S)
    FAQ.write_text(faq)
    print(f"roadmap.html: {s['done']} done, {s['open']} open, {s['ok']} open needing OK; faq.html stats refreshed; drawbridge/ technical.html, faq style, ap.css, ap-login.js")
    return 0


if __name__ == "__main__":
    sys.exit(main())
