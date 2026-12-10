#!/usr/bin/env python3
"""Build the generated pages of the site. Standard library only.

    python3 docs/review/build.py            build everything, then check it
    python3 docs/review/build.py --check    check only (links, the book's coverage)

What it writes (all under www/, self-contained: no CDN, no webfonts):
- www/docs/                     THE BOOK. docs/index.md is its table of contents and this build's manifest: each `## `
                                heading is a part, and each list line that begins with a link to a .md file is a chapter,
                                in reading order. One page per chapter, with the part tree, previous / next, and a link
                                to the source. Links between documents point at the generated pages; links to code
                                point at GitHub.
- www/roadmap.html              from docs/status/ROADMAP.md, with progress and filters.
- www/drawbridge/technical.html from bridge/drawbridge/TECHNICAL.md.
- www/faq.html                  hand-written; only the block between <!--STATS:BEGIN--> and <!--STATS:END--> is refreshed.
- agent/overlord-todo.json     the operator's open items, from the roadmap. Not in www/: served to a signed-in OVERLORD.

The check fails the build if a tracked .md is missing from the book, a relative link or anchor in a .md is broken, or a
page under www/ links to a file that is not there.
"""
import html
import json
import posixpath
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
WWW = ROOT / "www"
BOOK = WWW / "docs"
INDEX = "docs/index.md"
ROADMAP = "docs/status/ROADMAP.md"
TECHNICAL = "bridge/drawbridge/TECHNICAL.md"
REPO = "https://github.com/AgenticPlace/marketspace/"
# chapters that keep their own page (and template) outside www/docs/
SPECIAL = {ROADMAP: "roadmap.html", TECHNICAL: "drawbridge/technical.html"}
# Operator-only material is not published on the site. These documents get no page, a link to one opens the OVERLORD
# console instead, and the roadmap's "Blocked on you" section is left out of both of its pages. The OVERLORD reads the
# open items after signing in: the agent server answers GET /login333/overlord/todo for a session recognised at that
# rung (agent/src/login-wire.ts), from agent/overlord-todo.json, which build_todo writes below.
PRIVATE = {"operator_todo.md", "deploy/OVERLORD_HANDOFF.md"}
PRIVATE_SECTIONS = {ROADMAP: ("Blocked on you (OP)",)}
GATED = "overlord/index.html"
TODO_OUT = ROOT / "agent" / "overlord-todo.json"


def public_md(src: str, md: str) -> str:
    """The document as the site may show it: without its operator-only sections."""
    for name in PRIVATE_SECTIONS.get(src, ()):
        md = re.sub(r"(?ms)^## " + re.escape(name) + r"[ \t]*\n.*?(?=^## |\Z)", "", md)
    return md
SIBLING_OK = ("../markets/",)  # the one link that may leave www/: the markets page is served beside it


# ---------------------------------------------------------------------------------------------- Markdown subset
def slug(text: str) -> str:
    """GitHub-style heading anchors."""
    t = re.sub(r"<[^>]+>", "", text).lower()
    t = re.sub(r"[^\w\- ]", "", t, flags=re.UNICODE)
    return t.strip().replace(" ", "-")


def split_row(row: str) -> list[str]:
    """Split a table row on pipes, but not on \\| or on a pipe inside a code span."""
    cells, cur, in_code, i = [], "", False, 0
    row = row.strip()
    if row.startswith("|"):
        row = row[1:]
    if row.endswith("|") and not row.endswith("\\|"):
        row = row[:-1]
    while i < len(row):
        ch = row[i]
        if ch == "\\" and i + 1 < len(row) and row[i + 1] == "|":
            cur += "|"; i += 2; continue
        if ch == "`":
            in_code = not in_code
        if ch == "|" and not in_code:
            cells.append(cur.strip()); cur = ""
        else:
            cur += ch
        i += 1
    cells.append(cur.strip())
    return cells


ALLOWED_BLOCK = re.compile(r"^\s*</?(div|p|picture|source|img|br|a)\b[^>]*>\s*$", re.I)


class Renderer:
    """Renders one Markdown document. `link(url) -> url` rewrites link targets and image sources."""

    def __init__(self, link=None, asset=None):
        self.link = link or (lambda u: u)
        self.asset = asset or (lambda u: u)
        self.ids: dict[str, int] = {}
        self.toc: list[tuple[int, str, str]] = []

    def uid(self, text: str) -> str:
        s = slug(text)
        n = self.ids.get(s, 0)
        self.ids[s] = n + 1
        return s if n == 0 else f"{s}-{n}"

    def inline(self, text: str) -> str:
        keep: list[str] = []

        def stash(s: str) -> str:
            keep.append(s)
            return f"\x00{len(keep) - 1}\x00"

        t = re.sub(r"`([^`]+)`", lambda m: stash(f"<code>{html.escape(m.group(1))}</code>"), text)
        t = re.sub(r'<a id="([\w\-]+)"></a>', lambda m: stash(f'<a id="{m.group(1)}"></a>'), t)
        t = re.sub(r"<br\s*/?>", lambda m: stash("<br>"), t)
        t = html.escape(t, quote=False)

        def a(url: str, label: str) -> str:
            url = self.link(url)
            ext = ' rel="noopener" target="_blank"' if url.startswith("http") else ""
            return stash(f'<a href="{html.escape(url, quote=True)}"{ext}>') + label + stash("</a>")

        t = re.sub(r"!\[([^\]]*)\]\(([^)\s]+)\)", lambda m: stash(f'<img src="{html.escape(self.asset(m.group(2)), quote=True)}" alt="{m.group(1)}">'), t)
        t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", lambda m: a(html.unescape(m.group(2)), m.group(1)), t)
        t = re.sub(r"(?<![\w/\"=])(https?://[^\s<>\x00]+[^\s<>\x00.,;:!?)\]])", lambda m: a(html.unescape(m.group(1)), m.group(1)), t)
        t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
        t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", t)
        t = re.sub(r"~~(.+?)~~", r"<del>\1</del>", t)
        t = t.replace("🔒", '<span class="lock" title="needs your explicit OK">🔒</span>')
        while "\x00" in t:
            t = re.sub(r"\x00(\d+)\x00", lambda m: keep[int(m.group(1))], t)
        return t

    @staticmethod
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

    def block_html(self, line: str) -> str:
        def src(m):
            return f'{m.group(1)}="{html.escape(self.asset(m.group(2)), quote=True)}"'
        line = re.sub(r'\b(src|srcset)="([^"]+)"', src, line.strip())
        return re.sub(r'\salign="(\w+)"', r' style="text-align:\1"', line)

    def render(self, md: str) -> str:
        lines = md.split("\n")
        out: list[str] = []
        i = 0
        para: list[str] = []
        stack: list[tuple[int, str]] = []  # open lists: (indent, tag)

        def flush():
            if para:
                out.append(f"<p>{self.inline(' '.join(para))}</p>")
                para.clear()

        def close(to: int = -1):
            while stack and stack[-1][0] > to:
                out.append(f"</li></{stack.pop()[1]}>")

        while i < len(lines):
            line = lines[i]
            fence = re.match(r"^(\s*)```+\s*([\w+-]*)\s*$", line)
            if fence:
                flush()
                pad, lang = len(fence.group(1)), fence.group(2)
                j = i + 1
                while j < len(lines) and not re.match(r"^\s*```+\s*$", lines[j]):
                    j += 1
                code = "\n".join(l[pad:] if l[:pad].strip() == "" else l for l in lines[i + 1:j])
                pre = f'<pre><code{f" class=language-{lang}" if lang else ""}>{html.escape(code)}</code></pre>'
                if stack and pad > stack[-1][0]:
                    out[-1] += pre  # a fence inside a list item stays in it
                else:
                    close(); out.append(pre)
                i = j + 1
                continue
            m = re.match(r"^(#{1,6})\s+(.*?)\s*#*$", line)
            if m:
                flush(); close()
                level, text = len(m.group(1)), m.group(2)
                sid = self.uid(text)
                h = self.inline(text)
                self.toc.append((level, h, sid))
                out.append(f'<h{level} id="{sid}">{h}</h{level}>')
                i += 1
                continue
            if re.match(r"^---+\s*$", line):
                flush(); close(); out.append("<hr>"); i += 1
                continue
            # an accordion, written as GitHub renders it too: <details> / <summary>text</summary> / </details>, each on its own line
            acc = re.match(r"^<(details(?: open)?|/details)>\s*$", line)
            if acc:
                flush(); close(); out.append("</div></details>" if acc.group(1) == "/details" else f"<{acc.group(1)}>"); i += 1
                continue
            summ = re.match(r"^<summary>(.*)</summary>\s*$", line)
            if summ:
                flush(); close(); out.append(f"<summary>{self.inline(summ.group(1))}</summary><div>"); i += 1
                continue
            if line.startswith(">"):
                flush(); close()
                j, q = i, []
                while j < len(lines) and lines[j].startswith(">"):
                    q.append(re.sub(r"^> ?", "", lines[j])); j += 1
                sub = Renderer(self.link, self.asset)
                sub.ids = self.ids
                out.append(f"<blockquote>{sub.render(chr(10).join(q))}</blockquote>")
                i = j
                continue
            if ALLOWED_BLOCK.match(line):
                flush(); close(); out.append(self.block_html(line)); i += 1
                continue
            if line.lstrip().startswith("|") and i + 1 < len(lines) and re.match(r"^\s*\|[\s\-:|]+\|\s*$", lines[i + 1]):
                flush(); close()
                head = split_row(line)
                rows, j = [], i + 2
                while j < len(lines) and lines[j].lstrip().startswith("|"):
                    rows.append(split_row(lines[j])); j += 1
                out.append('<div class="table"><table><thead><tr>' + "".join(f"<th>{self.inline(h)}</th>" for h in head) + "</tr></thead><tbody>")
                for r in rows:
                    out.append("<tr>" + "".join(f"<td>{self.inline(c)}</td>" for c in r) + "</tr>")
                out.append("</tbody></table></div>")
                i = j
                continue
            m = re.match(r"^(\s*)([-*+]|\d+\.)\s+(.*)$", line)
            if m:
                flush()
                indent, marker, raw = len(m.group(1)), m.group(2), m.group(3)
                tag = "ol" if marker[0].isdigit() else "ul"
                start = f' start="{marker[:-1]}"' if tag == "ol" and marker != "1." else ""
                if stack and indent > stack[-1][0]:
                    out.append(f"<{tag}{start}>"); stack.append((indent, tag))
                else:
                    close(indent)
                    if stack and stack[-1][0] == indent:
                        out.append("</li>")
                    else:
                        out.append(f"<{tag}{start}>"); stack.append((indent, tag))
                cls = self.li_classes(raw)
                if raw.startswith("[x]") or raw.startswith("[ ]"):
                    mark = "✓" if raw.startswith("[x]") else ""
                    body = f'<span class="box" aria-hidden="true">{mark}</span>' + self.inline(raw[3:].strip())
                else:
                    body = self.inline(raw)
                out.append(f'<li class="{" ".join(cls)}">{body}' if cls else f"<li>{body}")
                i += 1
                continue
            if not line.strip():
                flush()
                nxt = lines[i + 1] if i + 1 < len(lines) else ""
                if not (stack and (re.match(r"^\s+([-*+]|\d+\.)\s", nxt) or re.match(r"^\s{2,}\S", nxt) or re.match(r"^(\d+\.|[-*+])\s", nxt))):
                    close()
                i += 1
                continue
            if stack and line.startswith("  "):
                out[-1] += " " + self.inline(line.strip())  # continuation of a list item
                i += 1
                continue
            close()
            para.append(line.strip())
            i += 1
        flush(); close()
        return "\n".join(out)


# ---------------------------------------------------------------------------------------------- the manifest
def tracked_md() -> list[str]:
    r = subprocess.run(["git", "-C", str(ROOT), "ls-files", "*.md"], capture_output=True, text=True, check=True)
    return sorted(p for p in r.stdout.split("\n") if p and "node_modules/" not in p and (ROOT / p).exists())


def norm(base_file: str, url: str) -> str:
    """Repo path a relative url points at, from the file that holds it."""
    return posixpath.normpath(posixpath.join(posixpath.dirname(base_file), url))


def manifest() -> list[dict]:
    """Parts and chapters, from docs/index.md."""
    parts: list[dict] = []
    for line in (ROOT / INDEX).read_text().split("\n"):
        h = re.match(r"^## (.+)$", line)
        if h:
            parts.append({"title": h.group(1).strip(), "chapters": []})
            continue
        m = re.match(r"^- \[([^\]]+)\]\(([^)#\s]+\.md)\)(.*)$", line)
        if m and parts:
            path = norm(INDEX, m.group(2))
            desc = re.sub(r"^\s*[:·\-–—]\s*", "", m.group(3)).strip()
            parts[-1]["chapters"].append({"title": m.group(1).strip("`"), "path": path, "desc": desc})
    return parts


def out_of(path: str) -> str:
    """Where a chapter's page lives, relative to www/."""
    return SPECIAL.get(path) or "docs/" + re.sub(r"\.md$", ".html", path)


class Site:
    def __init__(self):
        self.parts = manifest()
        for p in self.parts:
            p["chapters"] = [c for c in p["chapters"] if c["path"] not in PRIVATE]
        self.parts = [p for p in self.parts if p["chapters"]]
        self.chapters = [c for p in self.parts for c in p["chapters"]]
        self.by_path = {c["path"]: c for c in self.chapters}
        self.assets: set[str] = set()

    def linker(self, src: str, out: str):
        """Link rewriter for a document at repo path `src`, rendered to www/`out`."""
        here = posixpath.dirname(out)

        def rel(target_www: str) -> str:
            return posixpath.relpath(target_www, here or ".")

        def link(url: str) -> str:
            if re.match(r"^(https?:|mailto:|#)", url):
                return url
            path, _, frag = url.partition("#")
            target = norm(src, path) if path else src
            if frag and target.endswith(".md"):
                frag = re.sub(r"[^\w\-]", "", frag, flags=re.UNICODE)  # the same characters slug() keeps
            tail = "#" + frag if frag else ""
            if target in PRIVATE:
                return rel(GATED)
            if target == INDEX:
                return rel("docs/index.html") + tail
            if target in self.by_path:
                return rel(out_of(target)) + tail
            if target.startswith("www/") and (ROOT / target).exists():
                t = target[4:]
                if (ROOT / target).is_dir():
                    t = t.rstrip("/") + "/index.html"
                return rel(t) + tail
            kind = "tree/" if (ROOT / target).is_dir() else "blob/"
            return REPO + kind + "main/" + target + tail

        def asset(url: str) -> str:
            if re.match(r"^(https?:|data:)", url):
                return url
            target = norm(src, url)
            if not (ROOT / target).is_file():
                return url
            self.assets.add(target)
            return rel("docs/_assets/" + target)

        return link, asset

    def render(self, src: str, out: str) -> tuple[str, list]:
        link, asset = self.linker(src, out)
        r = Renderer(link, asset)
        return r.render(public_md(src, (ROOT / src).read_text())), r.toc


def root_of(out: str) -> str:
    return "../" * out.count("/")


def page(out: str, key: str, title: str, body: str, head: str = "", scripts: str = "", generator: str = "") -> str:
    root = root_of(out)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<meta name="generator" content="docs/review/build.py{(' from ' + generator) if generator else ''}; edit the source, not this file">
<link rel="stylesheet" href="{root}ap.css">
</head>
<body>
<script src="{root}ap-shell.js" data-root="{root}" data-page="{key}"></script>
{head}{body}
<script src="{root}ap-login.js"></script>{scripts}
</body>
</html>
"""


def plain(h: str) -> str:
    return re.sub(r"<[^>]+>", "", h)


def strip_h1(body: str) -> str:
    body = re.sub(r"^(?:<div[^>]*>\n)?<h1[^>]*>.*?</h1>\n", "", body, count=1)
    return re.sub(r"<hr>\n(?=<h2)", "", body)  # h2 already draws a rule


# ---------------------------------------------------------------------------------------------- the book
def sidebar(site: Site, out: str, current: str | None) -> str:
    here = posixpath.dirname(out)
    rows = [f'<a class="head" href="{posixpath.relpath("docs/index.html", here)}"{" aria-current=page" if current is None else ""}>Contents</a>']
    for p in site.parts:
        if not p["chapters"]:
            continue
        opened = any(c["path"] == current for c in p["chapters"])
        links = "".join(
            f'<a href="{posixpath.relpath(out_of(c["path"]), here)}"{" aria-current=page" if c["path"] == current else ""}>{html.escape(c["title"])}</a>'
            for c in p["chapters"])
        rows.append(f'<details{" open" if opened else ""}><summary>{html.escape(p["title"])}</summary><div>{links}</div></details>')
    return '<nav class="toc" aria-label="The book">' + "".join(rows) + "</nav>"


def pager(site: Site, out: str, path: str) -> str:
    here = posixpath.dirname(out)
    i = site.chapters.index(site.by_path[path])
    prev = site.chapters[i - 1] if i > 0 else None
    nxt = site.chapters[i + 1] if i + 1 < len(site.chapters) else None

    def a(c, label):
        if not c:
            return "<span></span>"
        return f'<a href="{posixpath.relpath(out_of(c["path"]), here)}"><small>{label}</small>{html.escape(c["title"])}</a>'

    return f'<nav class="pager" aria-label="Previous and next">{a(prev, "Previous")}{a(nxt, "Next")}</nav>'


def build_book(site: Site) -> int:
    if BOOK.exists():
        shutil.rmtree(BOOK)
    n = 0
    for c in site.chapters:
        if c["path"] in SPECIAL:
            continue
        out = out_of(c["path"])
        body, toc = site.render(c["path"], out)
        title = plain(toc[0][1]) if toc and toc[0][0] == 1 else c["title"]
        body = strip_h1(body)
        h2 = [(t, s) for lvl, t, s in toc if lvl == 2]
        onpage = ""
        if len(h2) > 3:
            onpage = '<p class="muted">On this page: ' + " · ".join(f'<a href="#{s}">{plain(t)}</a>' for t, s in h2) + "</p>"
        wide = " full" if re.search(r"<thead><tr>(?:<th>.*?</th>){6,}", body) else ""
        src = f'<a href="{REPO}blob/main/{c["path"]}" rel="noopener" target="_blank"><code>{c["path"]}</code></a>'
        main = (f'<div class="wrap layout">{sidebar(site, out, c["path"])}<main class="doc{wide}">'
                f'<h1>{html.escape(title)}</h1><p class="muted">Source: {src}</p>{onpage}\n{body}\n{pager(site, out, c["path"])}</main></div>')
        p = WWW / out
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(page(out, "docs", f"{title} · AgenticPlace documentation", main, generator=c["path"]))
        n += 1
    # the contents page: docs/index.md itself
    out = "docs/index.html"
    body, toc = site.render(INDEX, out)
    title = plain(toc[0][1]) if toc else "Documentation"
    main = (f'<div class="wrap layout">{sidebar(site, out, None)}<main class="doc"><h1>{html.escape(title)}</h1>\n{strip_h1(body)}\n</main></div>')
    (WWW / out).write_text(page(out, "docs", f"{title} · AgenticPlace", main, generator=INDEX))
    for a in sorted(site.assets):
        dst = BOOK / "_assets" / a
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / a, dst)
    return n


# ---------------------------------------------------------------------------------------------- roadmap, technical
def stats(md: str) -> dict:
    phases, cur = [], None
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
    return {"phases": phases, "done": sum(p["done"] for p in phases), "open": sum(p["open"] for p in phases), "ok": sum(p["ok"] for p in phases)}


def stats_html(s: dict) -> str:
    total = s["done"] + s["open"]
    pct = round(100 * s["done"] / total) if total else 0
    r = Renderer()
    rows = []
    for p in s["phases"]:
        n = p["done"] + p["open"]
        w = round(100 * p["done"] / n)
        rows.append(
            f'<li><a href="roadmap.html#{slug(p["name"])}">{r.inline(p["name"])}</a>'
            f'<span class="bar" role="img" aria-label="{p["done"]} of {n} done"><span style="width:{w}%"></span></span>'
            f'<span class="num">{p["done"]}/{n}</span></li>')
    return (f'<div class="stats"><div class="kpis">'
            f'<div><b>{pct}%</b><span>of roadmap items done</span></div>'
            f'<div><b>{s["done"]}</b><span>done and verified</span></div>'
            f'<div><b>{s["open"]}</b><span>open</span></div>'
            f'</div><ul class="phases">{"".join(rows)}</ul></div>')


COUNTDOWN_JS = """
(function(){var end=Date.UTC(2026,11,6,17,0,0),el=document.getElementById('countdown');if(!el)return;
function tick(){var ms=end-Date.now();if(ms<=0){el.textContent='deadline passed';return}
var d=Math.floor(ms/864e5),h=Math.floor(ms%864e5/36e5),m=Math.floor(ms%36e5/6e4);
el.textContent=d+'d '+h+'h '+m+'m left';}tick();setInterval(tick,30000);})();
"""

FILTER_JS = """
(function(){var q=document.getElementById('q'),chips=document.querySelectorAll('[data-f]'),f='all';
function apply(){var s=q.value.trim().toLowerCase();
document.querySelectorAll('main li').forEach(function(li){
 var ok=f==='all'||(f==='open'&&li.classList.contains('open'))||(f==='done'&&li.classList.contains('done'));
 if(f!=='all'&&!li.classList.contains('task'))ok=false;
 if(ok&&s)ok=li.textContent.toLowerCase().indexOf(s)>=0;
 li.hidden=!ok;});
document.querySelectorAll('main table tr').forEach(function(tr){if(tr.parentNode.tagName!=='TBODY')return;
 tr.hidden=!!s&&tr.textContent.toLowerCase().indexOf(s)<0;});}
chips.forEach(function(c){c.addEventListener('click',function(){chips.forEach(function(x){x.setAttribute('aria-pressed','false')});
 c.setAttribute('aria-pressed','true');f=c.dataset.f;apply();});});q.addEventListener('input',apply);})();
"""


def section_nav(toc: list, levels: tuple) -> str:
    return "".join(f'<a class="l{lvl}" href="#{sid}">{plain(txt)}</a>' for lvl, txt, sid in toc[1:] if lvl in levels)


def build_roadmap(site: Site, s: dict) -> None:
    out = SPECIAL[ROADMAP]
    body, toc = site.render(ROADMAP, out)
    title = plain(toc[0][1]) if toc else "Roadmap"
    head = f"""<header class="top"><div class="wrap">
  <h1>{html.escape(title)}</h1>
  <p class="sub">Where we got to, where this goes, and every item with its proof. Generated from <a href="{REPO}blob/main/{ROADMAP}" rel="noopener" target="_blank"><code>{ROADMAP}</code></a>; part of <a href="docs/index.html">the documentation</a>. <a class="pill" href="https://ethglobal.com/showcase/agenticplace-gpcf5" rel="noopener" target="_blank">ETHGlobal hackathon complete</a></p>
  {stats_html(s)}
  <div class="tools" role="toolbar" aria-label="Filter roadmap items">
    <button data-f="all" aria-pressed="true">All</button>
    <button data-f="open" aria-pressed="false">Open</button>
    <button data-f="done" aria-pressed="false">Done</button>
    <input id="q" type="search" placeholder="Search the roadmap…" aria-label="Search the roadmap">
  </div>
</div></header>
"""
    main = f'<div class="wrap layout"><nav class="toc" aria-label="Sections">{section_nav(toc, (2, 3))}</nav><main class="doc">\n{strip_h1(body)}\n</main></div>'
    (WWW / out).write_text(page(out, "roadmap", "Roadmap · AgenticPlace", main, head, f"\n<script>{FILTER_JS}</script>", ROADMAP))


def build_technical(site: Site) -> None:
    out = SPECIAL[TECHNICAL]
    body, toc = site.render(TECHNICAL, out)
    title = plain(toc[0][1]) if toc else "Drawbridge"
    head = f"""<header class="top"><div class="wrap">
  <p class="crumb"><span><a href="index.html">Bridge</a> / <a href="faq.html">Bridge FAQ</a> / Technical reference</span></p>
  <h1>{html.escape(title)}</h1>
  <p class="sub">Generated from <a href="{REPO}blob/main/{TECHNICAL}" rel="noopener" target="_blank"><code>{TECHNICAL}</code></a>; part of <a href="../docs/index.html">the documentation</a>. Links to code open on GitHub.</p>
</div></header>
"""
    wide = '<div class="wrap layout"><nav class="toc" aria-label="Sections">' + section_nav(toc, (2,)) + '</nav><main class="doc full">\n' + strip_h1(body) + "\n</main></div>"
    (WWW / out).write_text(page(out, "bridge-tech", "DRAWBRIDGE technical reference · AgenticPlace", wide, head, generator=TECHNICAL))


def build_todo(md: str) -> int:
    """The operator's open items that need an OK or are the operator's own. Not written into www/: the agent server
    serves the file to a signed-in OVERLORD only."""
    r = Renderer(lambda u: u if re.match(r"^(https?:|#)", u) else REPO + "blob/main/" + norm(ROADMAP, u.split("#")[0]))
    items, section = [], ""
    for line in md.split("\n"):
        h = re.match(r"^#{2,3} (.*)$", line)
        if h:
            section = h.group(1)
            continue
        m = re.match(r"^\s*- \[ \] (.*)$", line)
        if m and ("🔒" in m.group(1) or "op" in Renderer.li_classes("[ ] " + m.group(1))):
            items.append({"section": section, "html": r.inline(m.group(1)), "yours": "op" in Renderer.li_classes("[ ] " + m.group(1))})
    TODO_OUT.write_text(json.dumps({"source": ROADMAP, "items": items}, ensure_ascii=False, indent=1) + "\n")
    return len(items)


# ---------------------------------------------------------------------------------------------- checks
def md_anchors(path: str) -> set[str]:
    r = Renderer()
    r.render((ROOT / path).read_text())
    ids = {s for _, _, s in r.toc}
    ids |= set(re.findall(r'<a id="([\w\-]+)"', (ROOT / path).read_text()))
    return ids


def check(site: Site) -> list[str]:
    errs: list[str] = []
    mds = tracked_md()
    for p in mds:
        if p != INDEX and p not in site.by_path and p not in PRIVATE:
            errs.append(f"not in the book (add it to {INDEX}): {p}")
    for c in site.chapters:
        if not (ROOT / c["path"]).is_file():
            errs.append(f"{INDEX} lists a file that does not exist: {c['path']}")
    cache: dict[str, set[str]] = {}
    for p in mds:
        text = re.sub(r"```.*?```", "", (ROOT / p).read_text(), flags=re.S)
        text = re.sub(r"`[^`\n]*`", "", text)
        for m in re.finditer(r"\[[^\]]*\]\(([^)\s]+)\)", text):
            url = m.group(1)
            if re.match(r"^(https?:|mailto:)", url):
                continue
            path, _, frag = url.partition("#")
            target = norm(p, path) if path else p
            if not (ROOT / target).exists():
                errs.append(f"{p}: broken link {url}")
                continue
            if frag and target.endswith(".md"):
                ids = cache.setdefault(target, md_anchors(target))
                if re.sub(r"[^\w\-]", "", frag, flags=re.UNICODE) not in ids:
                    errs.append(f"{p}: no such heading {url}")
    ids_of: dict[Path, set[str]] = {}
    for f in sorted(WWW.rglob("*.html")):
        text = f.read_text()
        text = re.sub(r"<script\b.*?</script>", "", text, flags=re.S)
        for m in re.finditer(r'\b(?:href|src)="([^"]+)"', text):
            url = html.unescape(m.group(1))
            if re.match(r"^(https?:|mailto:|data:|javascript:)", url) or url.startswith(SIBLING_OK):
                continue
            path, _, frag = url.partition("#")
            path = path.split("?")[0]
            target = (f.parent / path).resolve() if path else f
            if target.is_dir():
                target = target / "index.html"
            where = f.relative_to(WWW)
            if WWW not in target.parents:
                errs.append(f"www/{where}: link leaves www/: {url}")
                continue
            if not target.exists():
                errs.append(f"www/{where}: broken link {url}")
                continue
            if frag and target.suffix == ".html":
                ids = ids_of.setdefault(target, set(re.findall(r'\bid="([^"]+)"', target.read_text())))
                if frag not in ids:
                    errs.append(f"www/{where}: no such anchor {url}")
    return errs


def main() -> int:
    site = Site()
    if "--check" not in sys.argv:
        md = (ROOT / ROADMAP).read_text()
        s = stats(md)
        n = build_book(site)
        build_roadmap(site, s)
        build_technical(site)
        todo = build_todo(md)
        faq_p = WWW / "faq.html"
        faq = faq_p.read_text()
        a, b = "<!--STATS:BEGIN-->", "<!--STATS:END-->"
        if a not in faq or b not in faq:
            print("faq.html has no STATS markers", file=sys.stderr)
            return 1
        faq_p.write_text(faq[: faq.index(a) + len(a)] + stats_html(s) + faq[faq.index(b):])
        print(f"book: {n} chapters + contents in www/docs/ ({len(site.assets)} images); roadmap.html: {s['done']} done, {s['open']} open, "
              f"drawbridge/technical.html; agent/overlord-todo.json: {todo} items (not public); faq.html stats refreshed")
        import contracts_page  # docs/review/contracts_page.py: www/contracts.html from testnet/proof.json
        contracts_page.main()
        import seo  # docs/review/seo.py: search and sharing tags, sitemap.xml, robots.txt, site.webmanifest
        seo.main()
        import rage_index  # docs/review/rage_index.py: www/rage-index.json, the index the RAGE panel searches in the browser
        rage_index.main()
        import stamp  # docs/review/stamp.py: ?v=<hash> on local scripts and stylesheets, so the CDN's 7-day cache cannot serve an old file
        import contextlib, io
        with contextlib.redirect_stdout(io.StringIO()):
            stamp.main()
    errs = check(site)
    for e in errs:
        print("CHECK", e, file=sys.stderr)
    print(f"check: {len(errs)} problem{'s' if len(errs) != 1 else ''}")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())
