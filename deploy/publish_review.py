#!/usr/bin/env python3
"""publish_review.py: write what the OVERLORD reads before signing the iNFT suite, the BANKON PYTHAI token, the MASTERMIND token or SCIEN·TIFIC.

  python3 deploy/publish_review.py     ->  deploy/docroot/overlord/src/review.json

The deployer page (inft.html) lists these files and opens them in the review page (review.html): each contract's
source and its technical explanation, the audit, and how every address was chosen (the salt label, the grinder that
found it, the other candidates, and whether the label is the operator's choice or still a pick).

Each file is copied as it is in this tree with its sha256 and the commit it was read at, so what is read is what the
build used. Run it after any change to a source, an explanation or a salt. Reads files only; sends nothing."""
import hashlib, json, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
N4 = ROOT / "contracts/inft4"; TK = ROOT / "contracts/bankon-pythai"
SALT_RECORDS = Path.home() / "DeltaVerse/deploy"   # where confirmed choices are recorded (DeltaVerse repository)
cfg = json.loads((N4 / "config/mainnet.json").read_text())
tok = json.loads((TK / "config/mainnet.json").read_text())
mind = json.loads((ROOT / "contracts/mastermind-token/config/mainnet.json").read_text())
sci = json.loads((ROOT / "contracts/scientific/config/mainnet.json").read_text())
cand = json.loads((N4 / "config/salt-candidates.json").read_text())["candidates"]
lst = json.loads((ROOT / "deploy/docroot/overlord/src/inft.json").read_text())

# what is read for each list: (name shown, path in this repository, what it is)
SUITE = [
    ("iNFT_7857.sol", "contracts/inft4/src/iNFT_7857.sol", "the iNFT (ERC-7857): source"),
    ("iNFT_7857.md", "contracts/inft4/src/iNFT_7857.md", "the iNFT: technical explanation of each part"),
    ("THOT_v3.sol", "contracts/inft4/src/THOT_v3.sol", "THOT v3, the reference for data: source"),
    ("THlNK.sol", "contracts/inft4/src/THlNK.sol", "THlNK, collections of linked THOTs: source"),
    ("THOT_v3.md", "contracts/inft4/src/THOT_v3.md", "THOT v3 and THlNK: technical explanation"),
    ("Agency.sol", "contracts/inft4/src/Agency.sol", "the Agency (bulk agent creation, fee, launch caps): source"),
    ("Agency.md", "contracts/inft4/src/Agency.md", "the Agency: technical explanation"),
    ("ERC6551Registry.sol", "contracts/inft4/src/ERC6551Registry.sol", "token-account registry (ERC-6551): source"),
    ("iNFTAccount.sol", "contracts/inft4/src/iNFTAccount.sol", "token-account implementation: source"),
    ("iNFTEvolution.sol", "contracts/inft4/src/iNFTEvolution.sol", "evolution companion: source"),
    ("dNFTEvolution.sol", "contracts/inft4/src/dNFTEvolution.sol", "dNFT evolution companion: source"),
    ("iNFTAttributes.sol", "contracts/inft4/src/iNFTAttributes.sol", "attributes companion: source"),
    ("THOTCommitmentRegistry.sol", "contracts/inft4/src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol", "THOT commitment registry (mindX, unedited): source"),
    ("THOTLib.sol", "contracts/inft4/src/vendor/mindX/THOT/libraries/THOTLib.sol", "THOT Merkle library used by the registry: source"),
    ("AUDIT.md", "contracts/inft4/AUDIT.md", "the suite's audit package (a house review, not an independent audit)"),
    ("CHANGELOG.md", "contracts/inft4/CHANGELOG.md", "the suite's changes, v4.4.0 first"),
]
TOKEN = [
    ("BankonPythai.sol", "contracts/bankon-pythai/src/BankonPythai.sol", "BANKON PYTHAI: source"),
    ("BankonPythai.md", "contracts/bankon-pythai/src/BankonPythai.md", "BANKON PYTHAI: technical explanation of each part"),
    ("BankonPythai-AUDIT.md", "contracts/bankon-pythai/AUDIT.md", "BANKON PYTHAI: review before the handoff"),
]
MIND = [
    ("mastermind.sol", "contracts/mastermind-token/src/mastermind.sol", "MASTERMIND (MASTER, symbol MIND): source"),
    ("MASTERMIND-AUDIT.md", "contracts/mastermind-token/AUDIT.md", "MASTERMIND: review before the handoff, with the two audits and their fixes"),
]
SCIEN = [
    ("Scientific.sol", "contracts/scientific/Scientific.sol", "SCIEN·TIFIC: source, the same file that is live on four chains"),
    ("SCIENTIFIC.md", "contracts/scientific/README.md", "SCIEN·TIFIC: what goes out, what it proves, what it does not"),
]
COMMON = [("OVERLORD_HANDOFF.md", "deploy/OVERLORD_HANDOFF.md", "the handoff, document of record (sections 3 to 6)")]
RECORDS = {"iNFT_7857": "inft7857-salt.json", "THOT_v3": "thot-salt.json", "Agency": "agency-salt.json",
           "BankonPythai": "bankon-pythai-salt.json", "Scientific": "scientific-salt.json"}
GRINDERS = [
    {"name": "contracts/inft4/script/grind-salts.mjs", "what": "Create3d address of <stem><counter> for bankon.eth; prints labels whose address starts with a hex prefix. Single thread, no files written.",
     "run": "node contracts/inft4/script/grind-salts.mjs bankon.pythai. 111111 5",
     "used": "the six companion picks and BANKON PYTHAI (2026-12-09)"},
    {"name": "~/DeltaVerse/saltgrinder/saltgrinder.mjs --target overlord", "what": "the same Create3d math, multi-core (about 260k candidates a second on four workers), with a live page, ledgers under ~/DeltaVerse/deploy/ and named hunts. Scores leading 1s, runs, repeats and patterns; it has no single score for 'six leading 1s, then most 1s'. Never use its own choose on this rail: the pick is the operator's.",
     "run": "node saltgrinder/saltgrinder.mjs --target overlord --prefix bankon.pythai. --stem pythai-vanity --target-ones 7 --time 0   (in ~/DeltaVerse)",
     "used": "iNFT_7857 (2026-08-28), THOT (2026-08-28), Agency (2026-10-03)"},
]


def commit():
    try:
        return subprocess.run(["git", "-C", str(ROOT), "rev-parse", "--short", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    except Exception:
        return None


def record(name):
    p = SALT_RECORDS / RECORDS.get(name, "-")
    return json.loads(p.read_text()) if p.exists() else None


def salt_row(name, label, address):
    rec = record(name)
    others = [c for c in cand.get(name, []) if c["label"] != label]
    if rec and rec.get("salt") == label:
        state, when = "chosen", str(rec.get("chosenAt", ""))[:10]
        how = (rec.get("note") or "").split(". ")[0]
        vanity = rec.get("vanity") or {}
        shape = vanity.get("shape") or vanity.get("category") or ""
    else:
        state, when, how, shape = ("provisional", "2026-12-14", "the label recorded for the suite in ~/DeltaVerse/deploy/suites.json, not ground; the choice is the operator's", "") if name == "MasterMind" else \
            ("provisional", "2026-12-09", "a pick from contracts/inft4/script/grind-salts.mjs; the choice is the operator's", "")
    return {"contract": name, "label": label, "address": address, "state": state, "chosenAt": when, "shape": shape,
            "how": how, "record": ("~/DeltaVerse/deploy/" + RECORDS[name]) if rec else None,
            "candidates": [{"label": c["label"], "address": c["address"]} for c in others]}


files = {}
def take(group):
    names = []
    for name, path, what in group + COMMON:
        b = (ROOT / path).read_bytes()
        files[name] = {"path": path, "what": what, "sha256": hashlib.sha256(b).hexdigest(), "bytes": len(b),
                       "lines": b.count(b"\n"), "text": b.decode("utf-8")}
        names.append(name)
    return names


addrs = lst["chains"][0]["addresses"]
out = {
    "$what": "Generated by deploy/publish_review.py: the files the OVERLORD reads before signing, and how each address was chosen.",
    "commit": commit(),
    "suite": {"files": take(SUITE), "salts": [salt_row(n, cfg["salts"][n], addrs[n]) for n in cfg["salts"]],
              "note": cfg.get("saltsNote", "")},
    "token": {"files": take(TOKEN), "salts": [salt_row("BankonPythai", tok["salt"], tok["address"])], "note": tok.get("saltNote", "")},
    "mind": {"files": take(MIND), "salts": [salt_row("MasterMind", mind["salt"], mind["address"])], "note": mind.get("saltNote", "")},
    "scien": {"files": take(SCIEN), "salts": [salt_row("Scientific", sci["salt"], sci["address"])], "note": sci.get("saltNote", "")},
    "grinders": GRINDERS,
    "check": "cast call 0xa5A2581d564248801cc5e06DbB764c99c170320A \"addressOf(address,bytes32)(address)\" 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 $(cast keccak <label>) --rpc-url https://ethereum-rpc.publicnode.com",
    "files": files,
}
dst = ROOT / "deploy/docroot/overlord/src/review.json"
dst.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
print(f"wrote {dst} {dst.stat().st_size} bytes: {len(files)} files at {out['commit']}; "
      f"salts: {sum(r['state'] == 'chosen' for r in out['suite']['salts'] + out['token']['salts'] + out['mind']['salts'] + out['scien']['salts'])} chosen, "
      f"{sum(r['state'] != 'chosen' for r in out['suite']['salts'] + out['token']['salts'] + out['mind']['salts'] + out['scien']['salts'])} provisional")
