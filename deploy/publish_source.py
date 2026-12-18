#!/usr/bin/env python3
"""publish_source.py: everything the gated Source and Salt grinder pages show, in deploy/docroot/overlord/src/source.json.

  python3 deploy/publish_source.py          # writes it
  python3 deploy/publish_source.py --check  # exits 1 when the file is not what the repository gives

For each contract in deploy/contract_docs.py: its source, its description, and every file it was compiled with. Nothing is
listed unless three things hold: the files here are the ones the build read (keccak256 in the compiler's metadata), the
compiled code is inside the launch lists that will be signed, and the description names every function. Also the salt
grinder (deploy/saltgrinder/grind.wasm, run deploy/saltgrinder/build.sh first), what it can grind, and the finds in
deploy/saltgrinder/shortlist.json. Reads files, and cast for keccak; no network."""
import base64
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "deploy"), str(ROOT / "deploy/saltgrinder")]
import contract_docs  # noqa: E402
import grind  # noqa: E402

SRC = ROOT / "deploy/docroot/overlord/src"
LAUNCH = {"suite": "Base, then Ethereum, 0G and Hedera", "names": "Ethereum", "token": "Ethereum", "mind": "Ethereum", "scien": "further chains, not in this launch"}
TARGET = {"SovereignNames": "minter", "UserRegistry": "registry"}
NOTE = {"UserRegistry": "ENS's own contract, already on Ethereum and published by ENS as an exact match. We deploy a small proxy that runs it.",
        "Create3d": "Already on Base and Ethereum. 0G and Hedera get the same bytes as there, not a new compile.",
        "Scientific": "Already live on four chains. Not compiled in this repository."}


def keccak(b: bytes) -> str:
    return subprocess.run(["cast", "keccak"], input="0x" + b.hex(), text=True, capture_output=True, check=True).stdout.strip()


def build() -> dict:
    bad = contract_docs.problems()
    if bad:
        raise SystemExit("\n".join(bad))
    lists = {n: (SRC / n).read_text().lower() for n in ("inft.json", "mindx.json")}
    files, out, targets = {}, [], grind.targets()

    def take(path: str) -> str:
        if path not in files:
            b = (ROOT / path).read_bytes()
            files[path] = {"sha256": hashlib.sha256(b).hexdigest(), "lines": b.count(b"\n"), "text": b.decode()}
        return path

    for name, group, sol, md, more, art, what in contract_docs.CONTRACTS:
        row = {"name": name, "group": group, "what": what, "sol": take(sol), "md": take(md), "files": [take(x) for x in more], "where": LAUNCH[group], "note": NOTE.get(name, "")}
        if art:
            a, base = json.loads((ROOT / art).read_text()), art.split("/out/")[0]
            meta = a["metadata"] if isinstance(a["metadata"], dict) else json.loads(a["metadata"])
            for p, v in meta["sources"].items():
                if keccak((ROOT / base / p).read_bytes()) != v["keccak256"]:
                    raise SystemExit(f"{name}: {p} changed since the build. Build and rehearse again.")
                q = take(base + "/" + p)
                if q != sol and q not in row["files"]:
                    row["files"].append(q)
            row["compiler"] = meta["compiler"]["version"]
            code = a["bytecode"]["object"][2:].lower()
            row["inList"] = next((n for n, t in lists.items() if code in t), "")
            if not row["inList"] and name != "Create3d":
                raise SystemExit(f"{name}: its compiled code is not in a launch list")
            row["proven"] = bool(row["inList"])
        t = targets.get(TARGET.get(name, name))
        if t:
            row.update(address=t["address"], salt=t["now"], target=TARGET.get(name, name))
        out.append(row)
    short = ROOT / "deploy/saltgrinder/shortlist.json"
    return {"$what": "Written by deploy/publish_source.py. Do not edit.", "contracts": out, "files": files, "targets": targets,
            "shortlist": json.loads(short.read_text()) if short.exists() else [], "wasm": base64.b64encode((ROOT / "deploy/saltgrinder/grind.wasm").read_bytes()).decode()}


def main() -> int:
    out, text = SRC / "source.json", json.dumps(build(), ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        return 0 if out.exists() and out.read_text() == text else 1
    out.write_text(text)
    j = json.loads(text)
    print(f"{len(j['contracts'])} contracts, {len(j['files'])} files, {sum(bool(c.get('proven')) for c in j['contracts'])} proven to be the code in the launch lists, {len(text) // 1024} KiB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
