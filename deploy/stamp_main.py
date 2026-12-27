#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 BANKON. All rights preserved.
"""stamp_main.py [site]: put ?v=<sha256, first 10> on every local script, module and stylesheet named in deploy/main-pages.

The host keeps .js and .css for seven days, so a changed file needs a changed address. Files outside main-pages (ap.css,
ap-login.js, main.css, the vendored viem) are stamped from a copy of the live site when its folder is given, and are
left as they are otherwise. Modules first, imports before importers, until nothing changes."""
import hashlib, pathlib, re, sys
HERE = pathlib.Path(__file__).resolve().parent / 'main-pages'
SITE = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else None
REF = re.compile(r'(\b(?:src|href)=")([^"?#:]+\.(?:js|css))(?:\?v=[0-9a-f]+)?(")')
IMP = re.compile(r"""(\bfrom\s*['"]|\bimport\s*\(\s*['"])(\.{1,2}/[^'"?#]+\.js)(?:\?v=[0-9a-f]+)?(['"])""")
def target(page, ref):
    p = (page.parent / ref).resolve()
    if p.is_file() and HERE in p.parents: return p
    if not SITE: return None
    try: rel = (pathlib.Path('/main') / page.relative_to(HERE)).parent.joinpath(ref)
    except ValueError: return None
    parts = []
    for x in rel.parts[1:]:
        if x == '..': parts and parts.pop()
        elif x != '.': parts.append(x)
    q = SITE.joinpath(*parts); return q if q.is_file() else None
def run(files, rx):
    n = 0
    for f in files:
        t = f.read_text()
        def one(m):
            q = target(f, m.group(2)); return m.group(0) if not q else m.group(1) + m.group(2) + '?v=' + hashlib.sha256(q.read_bytes()).hexdigest()[:10] + m.group(3)
        new = rx.sub(one, t)
        if new != t: f.write_text(new); n += 1; print('stamped', f.relative_to(HERE))
    return n
for _ in range(12):
    if not run(sorted(HERE.rglob('*.js')), IMP): break
else: raise SystemExit('module imports did not settle (an import cycle?)')
run(sorted(HERE.rglob('*.html')), REF)
