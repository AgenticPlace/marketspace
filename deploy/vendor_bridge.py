#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""vendor_bridge.py: copy PAIbridge's contracts and documents of record into bridge/paibridge/, for the main book.

  python3 deploy/vendor_bridge.py [path to the PAIbridge checkout]     default ~/PAIbridge

Copies only committed files, at the checkout's HEAD, and writes PROVENANCE.json: the commit and the sha256 of each file.
It stops when a file looks as if it holds a key, a token or a password."""
import hashlib, json, re, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; OUT = ROOT / 'bridge/paibridge'
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else Path.home() / 'PAIbridge').resolve()
WANT = ['core/*.sol', 'core/*.md', 'core/base/*.sol', 'core/base/*.md', 'spans/evm-house/*.sol', 'spans/evm-house/*.md', 'spans/evm-layerzero/drawbridge.sol',
        'spans/evm-layerzero/drawbridge.md', 'spans/hedera/*.sol', 'spans/hedera/*.md', 'docs/OVERLORD_HANDOFF.md', 'docs/GUARDIAN.md', 'docs/LAUNCH.md',
        'docs/COLLATERAL.md', 'docs/DESIGN.md', 'docs/INDEPENDENCE.md', 'docs/VERIFIER.md', 'docs/VERSIONS.md', 'docs/handoff.json', 'docs/runs/2026-12-28-testnet-house.md',
        'networks/mainnet.json', 'networks/testnet.json', 'deployments/testnet.json', 'deployments/mainnet.json', 'records/BYTECODE', 'LICENSE']
SECRET = re.compile(r'(?i)(private[_ ]?key\s*[:=]\s*["\']?0x[0-9a-f]{64}|\b0x[0-9a-f]{64}\b(?=.*(secret|priv))|api[_-]?key\s*[:=]\s*\S{12,}|bearer\s+[a-z0-9._-]{20,}|password\s*[:=]\s*\S+|BEGIN [A-Z ]*PRIVATE KEY|mnemonic\s*[:=])')
git = lambda *a: subprocess.run(['git', '-C', str(SRC), *a], capture_output=True, text=True, check=True).stdout
commit = git('rev-parse', 'HEAD').strip(); tracked = set(git('ls-files').split('\n'))
files, bad = {}, []
for pat in WANT:
    for p in sorted(SRC.glob(pat)):
        rel = p.relative_to(SRC).as_posix()
        if rel not in tracked: continue
        data = git('show', f'HEAD:{rel}')
        for n, line in enumerate(data.split('\n'), 1):
            if SECRET.search(line): bad.append(f'{rel}:{n}: {line.strip()[:100]}')
        files[rel] = data
if bad: raise SystemExit('looks like a secret, nothing copied:\n' + '\n'.join(bad))
for rel, data in files.items():
    (OUT / rel).parent.mkdir(parents=True, exist_ok=True); (OUT / rel).write_text(data)
(OUT / 'PROVENANCE.json').write_text(json.dumps({'$what': 'Copied by deploy/vendor_bridge.py from the PAIbridge repository at this commit. Edit there, not here.',
    'repository': 'PrivateMap/PAIbridge', 'branch': git('rev-parse', '--abbrev-ref', 'HEAD').strip(), 'commit': commit,
    'sha256': {r: hashlib.sha256(d.encode()).hexdigest() for r, d in sorted(files.items())}}, indent=1) + '\n')
print(f'{len(files)} files from {commit[:7]} in {OUT.relative_to(ROOT)}')
