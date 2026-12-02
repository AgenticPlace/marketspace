#!/usr/bin/env python3
"""examples/brobot/brobot_candidate.py — BROBOT, the first mint candidate of iNFT4. Offline; signs nothing; sends nothing.

    python3 examples/brobot/brobot_candidate.py           # write brobot.mint-candidate.json (rehearsal calldata included)
    python3 examples/brobot/brobot_candidate.py --check   # exit 1 if the candidate, the persona mirror or the test drifted
    python3 examples/brobot/brobot_candidate.py --live    # REFUSES while audit.json says cleared:false or storageURI is a placeholder

Every value is derived from bytes in this folder:
  contentRoot  = keccak256(raw BROBOT.persona bytes)               (the same value ~/THRUST/brobot/BROBOT.commitments.json records)
  metadataRoot = keccak256(canonical brobot.metadata.json)         canonical = json.dumps(sort_keys, (',',':'), ensure_ascii=False)
  storageURI   = brobot.metadata.json brobot.storageURI            ar://<to-be-uploaded> until an upload exists
  dimensions   = 768, parallelUnits = 1                            the values Savante's publish tool uses (768 is on _isValidDimension)
  function     = mintOpenAgent: BROBOT seals nothing, so sealedKeyHash is absent rather than fabricated.
The rehearsal calldata mints to anvil account #1, the OVERLORD stand-in of script/genesis_rehearsal.py, and is valid only on
a local node or in test/BROBOT_example.t.sol. A live mint's `to` is the OVERLORD's choice; this program never picks it.
"""
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SUITE = HERE.parents[1]                       # deploy/iNFT4
PERSONA = HERE / "BROBOT.persona"
CARD = HERE / "brobot.metadata.json"
OUT = HERE / "brobot.mint-candidate.json"
TEST = SUITE / "test" / "BROBOT_example.t.sol"
UPSTREAM = Path.home() / "THRUST" / "brobot" / "BROBOT.persona"
SIG = "mintOpenAgent(address,bytes32,string,bytes32,uint256,uint8,string)"
REHEARSAL_TO = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"   # anvil #1, publicly documented test account
PLACEHOLDER = "ar://<to-be-uploaded>"


def keccak(data: bytes) -> bytes:
    try:
        from Crypto.Hash import keccak as k
        h = k.new(digest_bits=256); h.update(data); return h.digest()
    except ImportError:
        from eth_utils import keccak as k
        return k(data)


assert keccak(b"").hex() == "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470", "keccak backend"


def word(n: int) -> bytes:
    return n.to_bytes(32, "big")


def enc_str(s: str) -> bytes:
    raw = s.encode("utf-8")
    return word(len(raw)) + raw + b"\x00" * ((32 - len(raw) % 32) % 32)


def calldata(to, content_root, storage_uri, metadata_root, dims, units, token_uri) -> str:
    head_len = 7 * 32
    s_uri, t_uri = enc_str(storage_uri), enc_str(token_uri)
    head = (word(int(to, 16)) + bytes.fromhex(content_root[2:]) + word(head_len)
            + bytes.fromhex(metadata_root[2:]) + word(dims) + word(units) + word(head_len + len(s_uri)))
    return "0x" + keccak(SIG.encode())[:4].hex() + (head + s_uri + t_uri).hex()


def candidate() -> dict:
    raw = PERSONA.read_bytes()
    card = json.loads(CARD.read_text(encoding="utf-8"))
    canon = json.dumps(card, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    sha = hashlib.sha256(raw).hexdigest()
    if card["brobot"]["persona"]["sha256"] != sha:
        sys.exit("REFUSED: brobot.metadata.json names a different persona sha256 than BROBOT.persona")
    content_root = "0x" + keccak(raw).hex()
    metadata_root = "0x" + keccak(canon).hex()
    storage_uri = card["brobot"]["storageURI"]
    audit = json.loads((SUITE / "audit.json").read_text())
    params = {"contentRoot": content_root, "storageURI": storage_uri, "metadataRoot": metadata_root,
              "dimensions": 768, "parallelUnits": 1, "tokenURI": ""}
    return {
        "$comment": "DERIVED OUTPUT of brobot_candidate.py; regenerable; never hand-edited.",
        "what_this_is": "the FIRST MINT CANDIDATE of iNFT4 — not a mint, not a deployment. BROBOT is the pioneering iNFT: the test flight that proves the deployment before anyone else's.",
        "status": "candidate",
        "gate": {"audit_json_cleared": audit.get("cleared"),
                 "open_blockers": [b["id"] for b in audit.get("blockers", []) if b.get("state") == "open"],
                 "rule": "no live mint while cleared is false; the mint is the OVERLORD's signature, never an agent's"},
        "contract": "iNFT_7857 (deploy/iNFT4/src)",
        "function": SIG,
        "selector": "0x" + keccak(SIG.encode())[:4].hex(),
        "why_open": "BROBOT seals nothing; mintAgent would revert on a zero sealedKeyHash and a non-zero one would claim a key that does not exist",
        "to": None,
        "to_note": "the OVERLORD's custody choice; not chosen here",
        "params": params,
        "sources": {
            "contentRoot": "keccak256(raw BROBOT.persona bytes)",
            "metadataRoot": "keccak256(canonical brobot.metadata.json)",
            "storageURI": "placeholder until an Arweave upload of the persona bytes exists" if storage_uri == PLACEHOLDER else "operator-supplied upload",
            "dimensions": "768, as cryptoAGI/savante/bind/savante_publish.py (on the _isValidDimension whitelist)",
        },
        "persona": {"sha256": sha, "bytes": len(raw), "thot": "thot:" + sha,
                    "mirror_of": "~/THRUST/brobot/BROBOT.persona"},
        "metadata": {"file": "brobot.metadata.json", "canonical_bytes": len(canon)},
        "rehearsal": {
            "where": "test/BROBOT_example.t.sol (forge's in-memory EVM): deploys iNFT_7857, mints these exact params with mintOpenAgent, asserts the payload; never a public chain",
            "run": "forge test --match-contract BROBOT_ExampleTest -vv",
            "to": REHEARSAL_TO,
            "to_note": "anvil #1, the OVERLORD stand-in of script/genesis_rehearsal.py",
            "calldata": calldata(REHEARSAL_TO, content_root, storage_uri, metadata_root, 768, 1, ""),
        },
    }


def main() -> int:
    c = candidate()
    text = json.dumps(c, indent=2, ensure_ascii=False) + "\n"
    if "--live" in sys.argv:
        if c["gate"]["audit_json_cleared"] is not True:
            print("REFUSED: audit.json cleared is " + json.dumps(c["gate"]["audit_json_cleared"]) + "; open: " + ", ".join(c["gate"]["open_blockers"]))
            return 1
        if c["params"]["storageURI"] == PLACEHOLDER:
            print("REFUSED: storageURI is still the placeholder " + PLACEHOLDER)
            return 1
        print("gate open; the OVERLORD signs the mint with their own tooling. This program sends nothing.")
        return 0
    if "--check" in sys.argv:
        problems = []
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            problems.append("brobot.mint-candidate.json is stale")
        if UPSTREAM.exists() and UPSTREAM.read_bytes() != PERSONA.read_bytes():
            problems.append("BROBOT.persona differs from ~/THRUST/brobot/BROBOT.persona")
        t = TEST.read_text() if TEST.exists() else ""
        for k in ("contentRoot", "metadataRoot"):
            if c["params"][k][2:] not in t:
                problems.append(f"test/BROBOT_example.t.sol does not carry the current {k}")
        print("BROBOT candidate: " + ("; ".join(problems) if problems else "consistent"))
        return 1 if problems else 0
    OUT.write_text(text, encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
