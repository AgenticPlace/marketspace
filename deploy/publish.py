#!/usr/bin/env python3
"""publish.py: write the copy of the deployment record that the OVERLORD deploy page reads.

  python3 deploy/publish.py        # deploy/name-registry.json + the artifact  ->  deploy/docroot/overlord/src/name-registry.json

The page (www/overlord/deploy.html) needs the creation code, the salt and the per-chain settings in one file it can
fetch. Run this after rebuilding the contract or editing deploy/name-registry.json. It reads and writes files only."""
import json, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
m = json.loads((ROOT / "deploy/name-registry.json").read_text())
a = json.loads((ROOT / m["artifact"]).read_text())
RPC = {"1": ("https://ethereum-rpc.publicnode.com", "https://etherscan.io", "ETH"),
       "10": ("https://optimism-rpc.publicnode.com", "https://optimistic.etherscan.io", "ETH"),
       "137": ("https://polygon-bor-rpc.publicnode.com", "https://polygonscan.com", "POL"),
       "42161": ("https://arbitrum-one-rpc.publicnode.com", "https://arbiscan.io", "ETH"),
       "8453": ("https://base-rpc.publicnode.com", "https://basescan.org", "ETH"),
       "84532": ("https://base-sepolia-rpc.publicnode.com", "https://sepolia.basescan.org", "ETH"),
       "296": ("https://testnet.hashio.io/api", "https://hashscan.io/testnet", "HBAR"),
       "295": ("https://mainnet.hashio.io/api", "https://hashscan.io/mainnet", "HBAR"),
       "56": ("https://bsc-rpc.publicnode.com", "https://bscscan.com", "BNB"),
       "43114": ("https://avalanche-c-chain-rpc.publicnode.com", "https://snowtrace.io", "AVAX"),
       "11155111": ("https://ethereum-sepolia-rpc.publicnode.com", "https://sepolia.etherscan.io", "ETH")}
def sh(*a):
    return subprocess.run(a, capture_output=True, text=True, check=True).stdout.strip()


# The Create3d factory itself: placed on a chain through the CREATE2 proxy with one fixed salt and the published creation
# code, never a rebuild (contracts/create3d/README.md), so it lands at the same address everywhere.
c3 = json.loads((ROOT / "contracts/artifacts/create3d/Create3d.json").read_text())
C3_VIA, C3_SALT = "0x4e59b44847b379578588920cA78FbF26c0B4956C", "deltaverse.create3d.v1"
def by_chain():
    """Each chain's default unit and prices, with its rate contract made ready: salt, creation code with its
    arguments, and the address Create3d gives the planned deployer for that salt (one read of the factory on Ethereum;
    the address is the same on every chain)."""
    res = {}
    for chain, d in m["defaults"]["byChain"].items():
        r = d["rate"]
        code = json.loads((ROOT / m["rates"][r["contract"]]["artifact"]).read_text())["creationCode"]
        if r["contract"] == "CoinRate":
            args = sh("cast", "abi-encode", "c(address,bool,uint8,uint8,uint256)", r["feed"], str(r["coinPerUnit"]).lower(),
                      str(d["unitDecimals"]), str(r["coinDecimals"]), str(r["maxAge"]))
        else:
            args = sh("cast", "abi-encode", "c(uint8)", str(d["unitDecimals"]))
        salt = sh("cast", "keccak", r["salt"])
        addr = sh("cast", "call", "--rpc-url", RPC["1"][0], m["factory"]["address"], "addressOf(address,bytes32)(address)", m["deployer"], salt)
        res[chain] = {"unit": d["unit"], "unitDecimals": d["unitDecimals"], "prices": d["prices"],
                      "rate": {"contract": r["contract"], "salt": r["salt"], "saltBytes32": salt, "address": addr,
                               "init": code + args[2:], "feedName": r.get("feedName", "Hedera's own exchange rate (0x168)")}}
    return res


out = {
    "$what": "Written by deploy/publish.py from deploy/name-registry.json and its artifact. Do not edit by hand.",
    "contract": m["contract"], "parent": m["parent"], "parentNode": m["parentNode"],
    "factory": m["factory"]["address"], "factoryCodeHash": m["factory"]["runtimeCodeHash"],
    "deployer": m["deployer"], "owner": m["owner"], "salt": m["salt"], "saltBytes32": m["saltBytes32"], "address": m["address"],
    "create3d": {"via": C3_VIA, "salt": C3_SALT, "saltBytes32": sh("cast", "keccak", C3_SALT), "creationCode": c3["bytecode"],
                 "creationCodeKeccak": sh("cast", "keccak", c3["bytecode"]), "doc": "contracts/create3d/README.md"},
    "creationCode": a["creationCode"], "creationCodeKeccak": a["creationCodeKeccak"], "compiler": a["compiler"],
    "defaults": {"prices": m["defaults"]["coinPrices"], "reserved": m["defaults"]["reserved"], "payee": m["owner"],
                 "byChain": by_chain()},
    "ens": m["chains"]["1"]["ens"] | {"registry": "0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e"},
    "chains": [{"chainId": int(k), "name": v["name"], "role": v["role"], "rpc": RPC[k][0], "explorer": RPC[k][1], "coin": RPC[k][2]}
               for k, v in m["chains"].items() if k in RPC],
}
dst = ROOT / "deploy/docroot/overlord/src/name-registry.json"
dst.parent.mkdir(parents=True, exist_ok=True)
dst.write_text(json.dumps(out, indent=1) + "\n")
print(f"{dst.relative_to(ROOT)}: {len(out['chains'])} chains, creation code {a['creationCodeBytes']} bytes")
