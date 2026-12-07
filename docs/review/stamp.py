#!/usr/bin/env python3
"""stamp.py: add ?v=<hash of the file> to every local script and stylesheet reference in www/*.html, and to every
local module a www/*.js file imports.

The host's CDN and browsers keep .js and .css for seven days (cache-control: max-age=604800), so a changed file
under an unchanged address is not seen. The stamp changes the address whenever the file's content changes.
Run after build.py; it prints the pages it changed. Standard library only.
"""
import hashlib, pathlib, re, sys
WWW = pathlib.Path(__file__).resolve().parents[2] / "www"
REF = re.compile(r'\b(src|href)="([^"?#:]+\.(?:js|css))(?:\?v=[0-9a-f]+)?"')
IMP = re.compile(r"""(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}/[^'"?#]+\.js)(?:\?v=[0-9a-f]+)?\2""")
def modules():
    """The same stamp on a module's own imports of local modules (from './x.js'): a page's stamped script would otherwise
    load an unstamped, week-old copy of what it imports. An importer's content changes when its import is restamped, so
    this runs until nothing changes (imports before importers), and before the pages are stamped."""
    total = 0
    for _ in range(8):
        n = 0
        for mod in sorted(WWW.rglob("*.js")):
            text = mod.read_text()
            def stamp(m):
                target = (mod.parent / m.group(3)).resolve()
                if not target.is_file() or WWW not in target.parents:
                    return m.group(0)
                return "%s%s%s?v=%s%s" % (m.group(1), m.group(2), m.group(3), hashlib.sha256(target.read_bytes()).hexdigest()[:10], m.group(2))
            new = IMP.sub(stamp, text)
            if new != text:
                mod.write_text(new); n += 1
        total += n
        if not n:
            break
    else:
        raise SystemExit("stamp: module imports did not settle (an import cycle?)")
    print("stamp: %d module files restamped" % total, file=sys.stderr)
def main():
    modules()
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
