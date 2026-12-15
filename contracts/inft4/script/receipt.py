#!/usr/bin/env python3
"""receipt.py: read a live chain and write what it says about the iNFT4 suite there. Read-only.

  python3 contracts/inft4/script/receipt.py <chainId> [rpc] [--page <file>]    ->  contracts/inft4/deployments/<chainId>/inft4.json

--page: the receipt saved from the launch page (launch-suite-<chainId>.json). Each transaction in it is looked up on the
chain, and must have succeeded, come from the signer and carry exactly the rehearsed call; otherwise nothing is written.

It records only what the chain itself reports: each contract's code hash, who holds each role, the Agency's launch
values, whether the Agency can mint, the commitment registry, and the block and time of the reading. Transaction
hashes are not guessed: they come from that file. It refuses a local copy
(the node answers anvil_nodeInfo), so a rehearsal can never be written into a live chain's folder."""
import datetime, json, subprocess, sys
from pathlib import Path

N4 = Path(__file__).resolve().parent.parent; cfg = json.loads((N4 / "config/mainnet.json").read_text())
args = sys.argv[1:]; page = None
if "--page" in args: at = args.index("--page"); page = json.loads(Path(args[at + 1]).read_text()); del args[at:at + 2]
cid = args[0]; rpc = args[1] if len(args) > 1 else cfg["chains"][cid]["rpc"]; OV = cfg["overlord"]
lst = json.loads((N4.parent.parent / "deploy/docroot/overlord/src/inft.json").read_text())
CH = [c for c in lst["chains"] if str(c["chainId"]) == cid][0]; A = CH["addresses"]


def sh(*a, ok=True):
    r = subprocess.run(a, capture_output=True, text=True)
    if r.returncode and ok: raise SystemExit(r.stderr.strip()[-300:])
    return r.stdout.strip() if not r.returncode else None


def call(to, sig, *args):
    return sh("cast", "call", to, sig, *[str(x) for x in args], "--rpc-url", rpc).split(" ")[0]


if sh("cast", "chain-id", "--rpc-url", rpc) != cid: raise SystemExit("the RPC is not chain " + cid)
if sh("cast", "rpc", "anvil_nodeInfo", "--rpc-url", rpc, ok=False) is not None:
    raise SystemExit("this is a local copy, not the live chain: a rehearsal is never written into deployments/" + cid)
out = {"chainId": int(cid), "network": cfg["chains"][cid]["name"], "status": "deployed, read from the chain; explorer verification is recorded in AFTER_SIGNATURE.md",
       "readAtBlock": int(sh("cast", "block-number", "--rpc-url", rpc)), "readAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
       "deployer": OV, "custody": "overlord-direct", "contracts": {}, "roles": {}, "transactions": {}}
for k, a in A.items():
    code = sh("cast", "code", a, "--rpc-url", rpc)
    if len(code) <= 2: raise SystemExit(f"{k} has no code at {a} on chain {cid}: the deployment is not complete")
    out["contracts"][k] = {"address": a, "runtimeBytes": len(code) // 2 - 1, "runtimeHash": sh("cast", "keccak", code), "salt": cfg["salts"][k]}
if page:
    if page.get("test") or str(page.get("chainId")) != cid or page.get("launch") != "suite:" + cid: raise SystemExit("that file is not the live receipt of suite:" + cid)
    steps = {s["id"]: s for s in CH["steps"]}
    for x in page["transactions"]:
        t = json.loads(sh("cast", "tx", x["hash"], "--json", "--rpc-url", rpc)); r = json.loads(sh("cast", "receipt", x["hash"], "--json", "--rpc-url", rpc)); s = steps[x["id"]]
        if int(r["status"], 16) != 1 or t["from"].lower() != OV.lower() or (t["to"] or "").lower() != s["to"].lower() or t["input"].lower() != s["data"].lower():
            raise SystemExit(f"{x['id']}: {x['hash']} on the chain is not the rehearsed call, sent by bankon.eth and successful")
        out["transactions"][x["id"]] = {"hash": x["hash"], "block": int(r["blockNumber"], 16), "gasUsed": int(r["gasUsed"], 16)}
    out["accepted"] = page["accepted"]
ZERO = "0x" + "00" * 32; k = lambda r: sh("cast", "keccak", r); has = lambda c, r, w: call(A[c], "hasRole(bytes32,address)(bool)", r, w) == "true"
out["roles"] = {"iNFT_7857": {r: has("iNFT_7857", ZERO if r == "DEFAULT_ADMIN_ROLE" else k(r), OV) for r in ("DEFAULT_ADMIN_ROLE", "MINTER_ROLE", "PAUSER_ROLE", "TREASURER_ROLE")},
                "THOT_v3": {"DEFAULT_ADMIN_ROLE": has("THOT_v3", ZERO, OV)},
                "Agency": {"DEFAULT_ADMIN_ROLE": has("Agency", ZERO, OV), "AGENCY_ADMIN_ROLE": has("Agency", k("AGENCY_ADMIN_ROLE"), OV)},
                "THOTCommitmentRegistry": {"DEFAULT_ADMIN_ROLE": has("THOTCommitmentRegistry", ZERO, OV), "CENSURA_ROLE": has("THOTCommitmentRegistry", k("CENSURA_ROLE"), OV)},
                "holder": OV}
out["oracle"] = call(A["iNFT_7857"], "oracle()(address)"); out["treasury"] = call(A["iNFT_7857"], "treasury()(address)")
out["commitmentRegistry"] = call(A["iNFT_7857"], "commitmentRegistry()(address)")
out["agency"] = {"canMint": has("iNFT_7857", k("MINTER_ROLE"), A["Agency"]), "feeRecipient": call(A["Agency"], "feeRecipient()(address)"),
                 **{n: int(call(A["Agency"], f"{n}()(uint256)")) for n in ("SEAT_GAS_UNITS", "CREATION_GAS_UNITS", "GAS_PRICE_FLOOR", "agenciesPerDay", "seatCap")}}
d = N4 / "deployments" / cid; d.mkdir(parents=True, exist_ok=True); (d / "inft4.json").write_text(json.dumps(out, indent=1) + "\n")
print("wrote", d / "inft4.json")
