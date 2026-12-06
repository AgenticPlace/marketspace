#!/usr/bin/env python3
"""stamp.py: add ?v=<hash of the file> to every local script and stylesheet reference in www/*.html.

The host's CDN and browsers keep .js and .css for seven days (cache-control: max-age=604800), so a changed file
under an unchanged address is not seen. The stamp changes the address whenever the file's content changes.
Run after build.py; it prints the pages it changed. Standard library only.
"""
import hashlib, pathlib, re, sys
WWW = pathlib.Path(__file__).resolve().parents[2] / "www"
REF = re.compile(r'\b(src|href)="([^"?#:]+\.(?:js|css))(?:\?v=[0-9a-f]+)?"')
def main():
    changed = 0
    for page in sorted(WWW.rglob("*.html")):
        text = page.read_text()
        def stamp(m):
            target = (page.parent / m.group(2)).resolve()
            if not target.is_file() or WWW not in target.parents:
                return m.group(0)
            return '%s="%s?v=%s"' % (m.group(1), m.group(2), hashlib.sha256(target.read_bytes()).hexdigest()[:10])
        new = REF.sub(stamp, text)
        if new != text:
            page.write_text(new); changed += 1; print(page.relative_to(WWW))
    print("stamp: %d pages changed" % changed, file=sys.stderr)
if __name__ == "__main__":
    main()
