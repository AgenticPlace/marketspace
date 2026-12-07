#!/usr/bin/env python3
"""rage_index.py: write www/rage-index.json, the index the RAGE panel searches in the reader's own browser.

  python3 docs/review/rage_index.py

Every public page under www/ (the tool pages and the book in www/docs/) is cut at its h2 and h3 headings. Each piece
becomes one entry: the page's address with the heading's anchor, the page title, the heading, and the words under it.
ap-rage.js fetches the file the first time the panel is opened and ranks the entries with BM25 (k1 1.2, b 0.75) as the
reader types. Nothing about the question leaves the browser for this: there is no server and no embedding. RAGE's
own search (articles on rage.pythai.net) runs beside it.

Left out: www/overlord/ (the operator's pages) and pages that only forward. Run after build.py. Stdlib only.
"""
import html, json, re
from pathlib import Path

WWW = Path(__file__).resolve().parents[2] / "www"
SKIP_DIRS = ("overlord",)
MAX_WORDS = 170  # words kept from one piece: enough to rank on, small enough to ship

def text(s: str) -> str:
    s = re.sub(r"(?is)<(script|style|nav|footer|svg|noscript|template|pre)\b.*?</\1>", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()

def main() -> int:
    out = []
    for f in sorted(WWW.rglob("*.html")):
        rel = f.relative_to(WWW).as_posix()
        if rel.split("/")[0] in SKIP_DIRS:
            continue
        raw = f.read_text(encoding="utf-8", errors="replace")
        if re.search(r'(?i)http-equiv=["\']refresh', raw):
            continue
        m = re.search(r"(?is)<title>(.*?)</title>", raw)
        title = html.unescape(text(m.group(1))) if m else rel
        m = re.search(r"(?is)<main\b.*?</main>", raw) or re.search(r"(?is)<body\b.*?</body>", raw)
        if not m:
            continue
        body = m.group(0)
        cuts = [(mm.start(), mm.group(2), text(mm.group(3)))
                for mm in re.finditer(r'(?is)<h[23]\b([^>]*?\bid="([^"]+)")?[^>]*>(.*?)</h[23]>', body)]
        marks = [(0, "", "")] + [(p, i or "", h) for p, i, h in cuts]
        for n, (pos, anchor, head) in enumerate(marks):
            end = marks[n + 1][0] if n + 1 < len(marks) else len(body)
            words = text(body[pos:end]).split()
            if len(words) < 8:
                continue
            out.append({"u": rel + ("#" + anchor if anchor else ""), "t": title, "h": html.unescape(head), "x": " ".join(words[:MAX_WORDS])})
    dest = WWW / "rage-index.json"
    dest.write_text(json.dumps({"what": "Search index of the public pages, made by docs/review/rage_index.py; read by ap-rage.js.",
                                "entries": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{dest.relative_to(WWW.parent)}: {len(out)} entries, {dest.stat().st_size // 1024} KB")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
