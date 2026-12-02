#!/usr/bin/env python3
"""script/genesis_rehearsal.py — audit U2: a LOCAL token with sealedKeyHash == 0 and the genesis THOT attached.

    anvil --chain-id 1337 --port 8631 &
    python3 script/genesis_rehearsal.py --savante /path/to/savante-clone-at-1fcca89

LOCAL REHEARSAL, CHAIN 1337, NOT A DEPLOYMENT. Not a mint of Savante: VERDICT: DEFER stands.

Offline-local-only, by construction:
  * refuses any RPC that is not http://127.0.0.1 or http://localhost;
  * refuses unless eth_chainId == 1337 AND web3_clientVersion names anvil;
  * signs only with anvil's published test keys (#0 deployer, #1 OVERLORD) — never a real key;
  * refuses a savante tree that is not a clean checkout of 1fcca89.

Sequence: deploy the REAL mindX THOTCommitmentRegistry (vendored under test/vendor/mindX) → DeployINFT4.s.sol
with COMMITMENT_REGISTRY, OVERLORD = anvil #1, EXPECTED_CHAIN_ID=1337 → savante_publish.py --calldata →
OVERLORD sends mintOpenAgent → registry issues merkle.root → OVERLORD attachThotRoot(tokenId, merkle.root)
(never identity.contentRoot) → assert with cast → write deployments/1337/genesis-rehearsal.json.
"""
from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]           # deploy/iNFT4
CHAIN_ID = 1337
SAVANTE_COMMIT = "1fcca89"
# anvil's well-known, publicly documented test accounts — worthless anywhere but a local node.
DEPLOYER_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"   # #0
OVERLORD_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"   # #1
OVERLORD = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
DEPLOYER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
REGISTRY_ID = "test/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol:THOTCommitmentRegistry"
LABEL = "local rehearsal — not a deployment, not a mint of Savante (VERDICT: DEFER)"
ZERO32 = "0x" + "00" * 32


def die(msg: str) -> None:
    print(f"REFUSED: {msg}", file=sys.stderr)
    raise SystemExit(1)


def run(cmd, env=None, cwd=HERE) -> str:
    p = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True)
    if p.returncode != 0:
        die(f"{' '.join(cmd[:3])} … failed:\n{p.stdout[-2000:]}\n{p.stderr[-2000:]}")
    return p.stdout.strip()


class Chain:
    def __init__(self, rpc: str):
        self.rpc = rpc

    def cast(self, *args) -> str:
        return run(["cast", *args, "--rpc-url", self.rpc])

    def call(self, to, sig, *args) -> str:
        return self.cast("call", to, sig, *map(str, args))

    def send(self, pk, to, *args) -> str:
        out = json.loads(run(["cast", "send", "--json", "--private-key", pk, "--rpc-url", self.rpc, to, *args]))
        if out.get("status") not in ("0x1", 1, "1"):
            die(f"tx to {to} did not succeed: {out.get('transactionHash')}")
        return out["transactionHash"]

    def must_revert(self, to, data, sender, error_sig) -> str:
        """eth_call only — changes nothing. Passes iff it reverts with exactly `error_sig`."""
        selector = run(["cast", "sig", error_sig])
        p = subprocess.run(["cast", "call", to, data, "--from", sender, "--rpc-url", self.rpc],
                           cwd=HERE, capture_output=True, text=True)
        if p.returncode == 0:
            die(f"expected {error_sig} but the call succeeded")
        if selector[2:] not in (p.stdout + p.stderr).lower():
            die(f"expected {error_sig} ({selector}) but got: {p.stderr[-600:]}")
        return f"reverted {error_sig} ({selector})"


def guards(rpc: str, savante: Path, chain: Chain) -> None:
    if not re.match(r"^http://(127\.0\.0\.1|localhost)(:\d+)?/?$", rpc):
        die(f"{rpc} is not a local RPC")
    cid = int(chain.cast("chain-id"))
    if cid != CHAIN_ID:
        die(f"chain id {cid}, expected {CHAIN_ID} — this rehearsal never runs anywhere else")
    client = chain.cast("rpc", "web3_clientVersion").strip('"').lower()
    if "anvil" not in client:
        die(f"client is {client!r}, not anvil")
    head = run(["git", "-C", str(savante), "rev-parse", "HEAD"])
    if not head.startswith(SAVANTE_COMMIT):
        die(f"savante HEAD is {head}, expected {SAVANTE_COMMIT}")
    if run(["git", "-C", str(savante), "status", "--porcelain"]):
        die("savante tree is not clean")


def main() -> int:
    ap = argparse.ArgumentParser(description="Local-only genesis rehearsal on anvil chain 1337. Not a deployment.")
    ap.add_argument("--savante", required=True, type=Path, help="a clean clone of cryptoAGI/savante at 1fcca89")
    ap.add_argument("--rpc", default="http://127.0.0.1:8631")
    a = ap.parse_args()
    savante = a.savante.resolve()
    chain = Chain(a.rpc)
    guards(a.rpc, savante, chain)
    head = run(["git", "-C", str(savante), "rev-parse", "HEAD"])

    manifest = json.loads((savante / "savante.thot.json").read_text(encoding="utf-8"))
    ident, merkle = manifest["identity"], manifest["merkle"]
    content_root, thot_root = ident["contentRoot"], merkle["root"]
    if content_root.lower() == thot_root.lower():
        die("contentRoot equals merkle.root — the manifest is not what this rehearsal expects")

    # The merkle root recomputed from the manifest's facet digests with savante's own binder, and the
    # ternary head as leaf `ternary_head_index` under the documented leaf rule.
    sys.path.insert(0, str(savante / "bind"))
    import savante_bind as sb  # noqa: E402
    leaves = [sb.keccak256(f["facet"].encode() + b"\x1f" + f["sha256"].encode("ascii")) for f in manifest["facets"]]
    recomputed = sb.merkle_root(leaves)
    head_idx = merkle["ternary_head_index"]
    if manifest["facets"][head_idx]["facet"] != merkle["ternary_head"]:
        die("ternary_head does not name the facet at ternary_head_index")
    ternary_head = "0x" + leaves[head_idx].hex()

    assertions = []

    def check(name, observed, expected):
        ok = str(observed).lower() == str(expected).lower()
        assertions.append({"assert": name, "expected": expected, "observed": observed, "pass": ok})
        print(f"  {'PASS' if ok else 'FAIL'}  {name}: {observed}")
        if not ok:
            die(f"assertion failed: {name}")

    check("merkle.root reproduces from manifest facets (savante_bind.merkle_root)", recomputed, thot_root)

    # a. the registry — the real one, vendored.
    reg_out = run(["forge", "create", "--json", "--broadcast", "--rpc-url", a.rpc, "--private-key", OVERLORD_PK,
                   REGISTRY_ID, "--constructor-args", OVERLORD, OVERLORD])
    reg = json.loads(reg_out[reg_out.index("{"):])  # pretty-printed, possibly after compiler lines
    registry, tx = reg["deployedTo"], {"registry_deploy": reg["transactionHash"]}
    tx["registry_authorizeIssuer_overlord"] = chain.send(OVERLORD_PK, registry, "authorizeIssuer(address)", OVERLORD)
    print(f"registry (real, vendored mindX): {registry}")

    # b. the suite, through all eight stages, with the registry wired at stage 5.
    stage = "genesis-rehearsal-suite"
    env = {k: os.environ[k] for k in ("PATH", "HOME") if k in os.environ}
    env.update({"DEPLOYER_PRIVATE_KEY": DEPLOYER_PK, "OVERLORD": OVERLORD, "EXPECTED_CHAIN_ID": str(CHAIN_ID),
                "COMMITMENT_REGISTRY": registry, "RECEIPT_STAGE": stage})
    run(["forge", "script", "script/DeployINFT4.s.sol", "--rpc-url", a.rpc, "--broadcast"], env=env)
    suite_path = HERE / "deployments" / str(CHAIN_ID) / f"{stage}.json"
    suite = json.loads(suite_path.read_text())
    suite_path.unlink()  # folded into the one receipt below
    nft = suite["iNFT_7857"]
    bc = json.loads((HERE / "broadcast" / "DeployINFT4.s.sol" / str(CHAIN_ID) / "run-latest.json").read_text())
    tx["DeployINFT4"] = [t["hash"] for t in bc["transactions"]]
    check("suite receipt handoff_done", suite["handoff_done"], True)
    check("suite receipt deployer_holds_none", suite["deployer_holds_none"], True)
    check("iNFT_7857.commitmentRegistry()", chain.call(nft, "commitmentRegistry()(address)"), registry)
    minter = chain.call(nft, "MINTER_ROLE()(bytes32)")
    admin = chain.call(nft, "DEFAULT_ADMIN_ROLE()(bytes32)")
    check("hasRole(MINTER_ROLE, OVERLORD)", chain.call(nft, "hasRole(bytes32,address)(bool)", minter, OVERLORD), "true")
    check("hasRole(DEFAULT_ADMIN_ROLE, deployer)", chain.call(nft, "hasRole(bytes32,address)(bool)", admin, DEPLOYER),
          "false")

    # c. mint calldata, exactly as savante_publish prints it.
    pub = run(["python3", str(savante / "bind" / "savante_publish.py"), str(savante), "--calldata", "--to", OVERLORD])
    lines = pub.splitlines()
    calldata = lines[[i for i, l in enumerate(lines) if l.startswith("CALLDATA")][0] + 1].strip()
    field = lambda k: next(l.split(None, 1)[1] for l in lines if l.strip().startswith(k + " "))
    storage_uri, metadata_root = field("storageURI").strip(), field("metadataRoot").strip()
    check("calldata selector (mintOpenAgent)", calldata[:10], run(["cast", "sig",
          "mintOpenAgent(address,bytes32,string,bytes32,uint256,uint8,string)"]))
    # Why --to is a custody EOA and not the iNFT's own address: _mintCore uses _safeMint, and the iNFT is
    # not an ERC721Receiver. eth_call only.
    to_nft = run(["python3", str(savante / "bind" / "savante_publish.py"), str(savante), "--calldata", "--to", nft])
    to_nft_cd = to_nft.splitlines()[[i for i, l in enumerate(to_nft.splitlines()) if l.startswith("CALLDATA")][0] + 1].strip()
    refusal_to_nft = chain.must_revert(nft, to_nft_cd, OVERLORD, "ERC721InvalidReceiver(address)")

    # d. mint as OVERLORD, register merkle.root, attach it.
    before = int(chain.call(nft, "totalMinted()(uint256)").split()[0])
    tx["mintOpenAgent"] = chain.send(OVERLORD_PK, nft, calldata)
    token_id = int(chain.call(nft, "totalMinted()(uint256)").split()[0])
    check("exactly one token minted", token_id - before, 1)
    metadata_uri = f"local-rehearsal:chain-{CHAIN_ID}:not-a-deployment"
    tx["registry_issueTHOT4096_merkle_root"] = chain.send(
        OVERLORD_PK, registry, "issueTHOT4096(bytes32,bytes32,uint256,string,string)",
        thot_root, ternary_head, str(head_idx), ident["cid"], metadata_uri)
    attach_cd = lambda root: run(["cast", "calldata", "attachThotRoot(uint256,bytes32)", str(token_id), root])
    refusal_content_root = chain.must_revert(nft, attach_cd(content_root), OVERLORD, "ThotRootNotRegistered(bytes32)")
    tx["attachThotRoot_merkle_root"] = chain.send(OVERLORD_PK, nft, attach_cd(thot_root))

    # e. assertions — sealedKeyHash has no getter of its own; it is field 7 of getPayload's struct.
    payload_sig = "getPayload(uint256)((bytes32,string,bytes32,uint256,uint8,uint40,bytes32,bool))"
    raw = chain.cast("call", nft, payload_sig, str(token_id), "--json")
    payload = json.loads(raw)[0]
    p = payload if isinstance(payload, list) else re.findall(r'"[^"]*"|[^,()\s]+', payload)
    p = [x.strip('"') for x in p]
    check("getPayload(tokenId).sealedKeyHash", p[6], ZERO32)
    check("openMint(tokenId)", chain.call(nft, "openMint(uint256)(bool)", token_id), "true")
    check("thotRootOf(tokenId) == merkle.root", chain.call(nft, "thotRootOf(uint256)(bytes32)", token_id), thot_root)
    check("getPayload(tokenId).contentRoot == identity.contentRoot", p[0], content_root)
    check("getPayload(tokenId).storageURI", p[1], storage_uri)
    check("getPayload(tokenId).metadataRoot", p[2], metadata_root)
    check("getPayload(tokenId).dimensions", p[3].split()[0], "768")
    check("ownerOf(tokenId)", chain.call(nft, "ownerOf(uint256)(address)", token_id), OVERLORD)
    check("registry.isRegistered(merkle.root)", chain.call(registry, "isRegistered(bytes32)(bool)", thot_root), "true")
    check("registry.isRevoked(merkle.root)", chain.call(registry, "isRevoked(bytes32)(bool)", thot_root), "false")
    check("registry.isRegistered(identity.contentRoot)",
          chain.call(registry, "isRegistered(bytes32)(bool)", content_root), "false")
    check("registry.ternaryHeadOf(merkle.root) == leaf[ternary_head_index]",
          chain.call(registry, "ternaryHeadOf(bytes32)(bytes32)", thot_root), ternary_head)
    assertions.append({"assert": "eth_call attachThotRoot(tokenId, identity.contentRoot) before attach",
                       "observed": refusal_content_root, "pass": True})
    assertions.append({"assert": "eth_call mintOpenAgent with to = iNFT_7857 address", "observed": refusal_to_nft,
                       "pass": True})

    receipt = {
        "chainId": CHAIN_ID,
        "label": LABEL,
        "what_this_is": "local rehearsal, chain 1337, not a deployment — audit U2's 'Done when'",
        "rehearsed_on": datetime.date.today().isoformat(),
        "rpc": "anvil (local)",
        "registry_kind": "real — mindX THOTCommitmentRegistry, vendored unedited at test/vendor/mindX (mindX 56fa394)",
        "contracts": {"THOTCommitmentRegistry": registry, "iNFT_7857": nft, "THOT_v1": suite["THOT_v1"],
                      "Agency": suite["Agency"], "create3dFactory": suite["create3dFactory"]},
        "accounts": {"deployer": DEPLOYER + " (anvil #0)", "overlord": OVERLORD + " (anvil #1)",
                     "minter": "OVERLORD (holds MINTER_ROLE after stage 6)",
                     "registry_admin_gate_issuer": "OVERLORD"},
        "suite_receipt": suite,
        "reproducibility": {
            "run_specific": "tx and rehearsed_on. A tx hash covers the whole signed transaction, including the "
                            "nonce and the gas fields forge and cast fill in from the node at send time, so the "
                            "hashes identify THIS run's transactions and a re-run on a fresh anvil need not repeat "
                            "them. Compare the fields below, not the hashes.",
            "reproduces": ["contracts", "accounts", "suite_receipt (including iNFT_runtimeHash)", "tokenId",
                           "contentRoot", "merkle_root", "ternaryHead", "mint_parameters", "registry_issue",
                           "savante", "assertions"],
            "given": "a fresh anvil at chain 1337, the same build, and a clean savante checkout at 1fcca89",
        },
        "tx": tx,
        "tokenId": token_id,
        "contentRoot": content_root,
        "merkle_root": thot_root,
        "attached_root_is": "merkle.root — never identity.contentRoot",
        "ternaryHead": ternary_head,
        "mint_parameters": {"to": OVERLORD, "storageURI": storage_uri, "metadataRoot": metadata_root,
                            "dimensions": 768, "parallelUnits": 1, "tokenURI": "",
                            "calldata_source": "bind/savante_publish.py --calldata --to <OVERLORD>"},
        "registry_issue": {"cid": ident["cid"], "metadataURI": metadata_uri},
        "savante": {"repo": "github.com/cryptoAGI/savante", "commit": head, "thot": ident["thot"],
                    "cid": ident["cid"], "rung": manifest["rung"]["value"]},
        "assertions": assertions,
        "not": ["not a deployment", "not a mint of Savante — VERDICT: DEFER",
                "not evidence of anything on a public chain", "not an audit"],
    }
    out = HERE / "deployments" / str(CHAIN_ID) / "genesis-rehearsal.json"
    out.write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"receipt: {out.relative_to(HERE)}  — {LABEL}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
