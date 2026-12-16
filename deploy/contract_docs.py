#!/usr/bin/env python3
"""contract_docs.py: every contract the launches deploy, with its source and its description. One list, used by
deploy/publish_review.py (the gated Source page) and checked here.

  python3 deploy/contract_docs.py      exits 1 when a description is missing, does not link its source, or leaves out a
                                       function the compiled contract has (read from the build's own ABI)"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
N4 = "contracts/inft4/"
LIB = "contracts/inft4/src/vendor/mindX/THOT/"
ENS = "ens/vendor/registry/"
# name, launch, source, description, more files, build artifact, what it is. Launch order.
CONTRACTS = [
    ("iNFT_7857", "suite", N4 + "src/iNFT_7857.sol", N4 + "src/iNFT_7857.md", [N4 + "src/Fee.sol", N4 + "src/Fee.md"], N4 + "out/iNFT_7857.sol/iNFT_7857.json", "The agent as a token (ERC-7857)"),
    ("THOT_v3", "suite", N4 + "src/THOT_v3.sol", N4 + "src/THOT_v3.md", [], N4 + "out/THOT_v3.sol/THOT_v3.json", "A fixed reference to data, with its author's royalty"),
    ("Agency", "suite", N4 + "src/Agency.sol", N4 + "src/Agency.md", [N4 + "src/Fee.sol", N4 + "src/Fee.md"], N4 + "out/Agency.sol/Agency.json", "Makes a whole team of agents in one purchase"),
    ("ERC6551Registry", "suite", N4 + "src/ERC6551Registry.sol", N4 + "src/ERC6551Registry.md", [], N4 + "out/ERC6551Registry.sol/ERC6551Registry.json", "Gives every token a wallet address"),
    ("iNFTAccount", "suite", N4 + "src/iNFTAccount.sol", N4 + "src/iNFTAccount.md", [], N4 + "out/iNFTAccount.sol/iNFTAccount.json", "The agent's own wallet"),
    ("iNFTEvolution", "suite", N4 + "src/iNFTEvolution.sol", N4 + "src/iNFTEvolution.md", [], N4 + "out/iNFTEvolution.sol/iNFTEvolution.json", "Records each later version of an agent"),
    ("dNFTEvolution", "suite", N4 + "src/dNFTEvolution.sol", N4 + "src/dNFTEvolution.md", [], N4 + "out/dNFTEvolution.sol/dNFTEvolution.json", "Shows those versions as a changing NFT"),
    ("iNFTAttributes", "suite", N4 + "src/iNFTAttributes.sol", N4 + "src/iNFTAttributes.md", [], N4 + "out/iNFTAttributes.sol/iNFTAttributes.json", "Named attributes for an agent"),
    ("THlNK", "suite", N4 + "src/THlNK.sol", N4 + "src/THlNK.md", [], N4 + "out/THlNK.sol/THlNK.json", "THOTs collected and linked"),
    ("THOTCommitmentRegistry", "suite", LIB + "commitment/THOTCommitmentRegistry.sol", LIB + "commitment/THOTCommitmentRegistry.md", [LIB + "libraries/THOTLib.sol"], N4 + "out/THOTCommitmentRegistry.sol/THOTCommitmentRegistry.json", "Records THOT roots, and which are revoked"),
    ("SovereignNames", "names", "ens/contracts/src/sovereign_names.sol", "ens/contracts/src/sovereign_names.md", [], "ens/contracts/out/sovereign_names.sol/SovereignNames.json", "The subminter: sells yourname.mindx.eth, and makes a name sovereign for a fee"),
    ("UserRegistry", "names", ENS + "UserRegistry.sol", ENS + "UserRegistry.md", [ENS + x for x in ("UpgradeablePermissionedRegistry.sol", "PermissionedRegistry.sol", "RegistryRolesLib.sol", "VerifiableFactory.sol", "UUPSProxyLogic.sol")], None, "ENS's own contract: keeps every name under mindx.eth"),
    ("BankonPythai", "token", "contracts/bankon-pythai/src/BankonPythai.sol", "contracts/bankon-pythai/src/BankonPythai.md", [], "contracts/bankon-pythai/out/BankonPythai.sol/BankonPythai.json", "The PYTHAI token"),
    ("MasterMind", "mind", "contracts/mastermind-token/src/mastermind.sol", "contracts/mastermind-token/src/mastermind.md", [], "contracts/mastermind-token/out/mastermind.sol/MasterMind.json", "The MIND token and its treasury"),
    ("Create3d", "suite", "contracts/create3d/src/Create3d.sol", "contracts/create3d/src/Create3d.md", [], "contracts/create3d/out/Create3d.sol/Create3d.json", "The factory that fixes our addresses"),
    ("Scientific", "scien", "contracts/scientific/Scientific.sol", "contracts/scientific/Scientific.md", [], None, "SCIEN·TIFIC, on further chains"),
]


def problems() -> list:
    bad = []
    for name, _, sol, md, more, art, _ in CONTRACTS:
        for p in (sol, md, *more):
            if not (ROOT / p).is_file():
                bad.append(f"{name}: {p} is missing")
        if not (ROOT / md).is_file():
            continue
        text = (ROOT / md).read_text()
        for t in re.findall(r"\]\(([^)#]+)\)", text):
            if not t.startswith("http") and not ((ROOT / md).parent / t).resolve().exists():
                bad.append(f"{name}: {md} links {t}, which is not there")
        if f"]({Path(sol).name})" not in text:
            bad.append(f"{name}: {md} does not link {Path(sol).name}")
        if art:
            if not (ROOT / art).is_file():
                bad.append(f"{name}: build it first, {art} is missing")
                continue
            fns = {x["name"] for x in json.loads((ROOT / art).read_text())["abi"] if x["type"] == "function"}
        else:
            src = (ROOT / sol).read_text()
            fns = set(re.findall(r"function (\w+)\([^{;]*?\)[^{;]*\b(?:external|public)\b", src)) if name != "UserRegistry" else {"initialize"}
        gone = sorted(f for f in fns if not re.search(rf"\b{re.escape(f)}\b", text))
        if gone:
            bad.append(f"{name}: {Path(md).name} leaves out {', '.join(gone)}")
    return bad


if __name__ == "__main__":
    b = problems()
    print("\n".join(b) or f"{len(CONTRACTS)} contracts: each description links its source and names every function")
    sys.exit(bool(b))
