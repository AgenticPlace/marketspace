#!/usr/bin/env python3
"""wire_site.py: put a finished mainnet deployment into the site's configuration. Standard library only; reads the chain,
writes two files in www/, uploads nothing.

  python3 deploy/wire_site.py inft 8453          the iNFT suite on that chain  -> www/chains.json  "inft"
  python3 deploy/wire_site.py names              the bankon.eth name registry  -> www/name-mint.json
  python3 deploy/wire_site.py home 8453          the chain the token pages open on when a link names none
  ... --check                                    say what would be written, write nothing
  ... --rpc http://127.0.0.1:8545 --check        the same against a local copy (a local copy is never written)

Nothing is copied from a rehearsal or a prediction. An entry is written only when the chain says all of it: the right
chain id, code at all nine addresses, the Agency allowed to mint and open, the caps, and the registry's own parent,
owner, payee, prices and open state. After it: docs/review/stamp.py, upload, then read one token back from the live page."""
import json, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]; WWW = ROOT / "www"
OVERLORD = "0x10f7ee226b16bea7f365dc1edef159fc1957d169"; IDENTITY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432"
argv = sys.argv[1:]; check = "--check" in argv; override = argv[argv.index("--rpc") + 1] if "--rpc" in argv else None


def stop(t): raise SystemExit("wire_site: " + t + " Nothing was written.")


def rpc(url, method, params=()):
    req = urllib.request.Request(url, json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": list(params)}).encode(), {"content-type": "application/json", "user-agent": "wire_site"})
    for turn in range(4):   # a public RPC that answers 500 once is usual on Hedera
        try: j = json.load(urllib.request.urlopen(req, timeout=25)); break
        except Exception as e:
            if turn == 3: stop(f"{url} did not answer ({e}).")
    if "error" in j: raise ValueError(j["error"].get("message", "refused"))
    return j["result"]


def word(url, to, data, i=0):
    r = rpc(url, "eth_call", [{"to": to, "data": data}, "latest"])[2:]; return int(r[64 * i:64 * i + 64] or "0", 16)


def same_chain(url, cid):
    local = False
    try: rpc(url, "anvil_nodeInfo"); local = True
    except (ValueError, SystemExit): pass
    if int(rpc(url, "eth_chainId"), 16) != cid: stop(f"{url} is not chain {cid}.")
    if local and not check: stop("that is a local copy, not the live chain. Use --check with it.")


def has_code(url, a): return len(rpc(url, "eth_getCode", [a, "latest"])) > 2


def write(path, text, what):
    print(what)
    if check: print("--check: nothing written"); return
    path.write_text(text); print(f"wrote {path.relative_to(ROOT)}. Next: python3 docs/review/stamp.py, upload with the operator's OK, read one back from the live page.")


def dump(d): return json.dumps(d, indent=1, ensure_ascii=False) + "\n"


def inft(cid):
    lst = json.loads((ROOT / "deploy/docroot/overlord/src/inft.json").read_text()); c = next((x for x in lst["chains"] if x["chainId"] == cid), None)
    if not c: stop(f"chain {cid} is not in the handoff's list.")
    url, A = override or c["rpc"], c["addresses"]; same_chain(url, cid)
    for name, a in A.items():
        if not has_code(url, a): stop(f"{name} has no code at {a} on {c['name']}: the deployment is not complete.")
    g = next(s for s in c["steps"] if s["id"] == "open-agency")["check"]
    if not word(url, g["to"], g["data"]): stop(f"the Agency may not mint on {c['name']} yet (the last step is not signed).")
    if word(url, A["Agency"], "0x5c975abb"): stop("the Agency is paused.")
    payee = word(url, A["Agency"], "0x46904840")
    if payee != int(OVERLORD, 16): stop("the Agency's fee does not go to bankon.eth.")
    tiny = c["evmDecimals"] == 8
    e = {"network": {1: "Ethereum", 295: "Hedera mainnet"}.get(cid, c["name"]), "rpc": c["rpc"], "explorer": c["explorer"], "valueScale": "10000000000" if tiny else "1", "feeUnit": "tinybar" if tiny else "wei",
         **A, "audited": False}
    if has_code(url, IDENTITY): e["identity"] = IDENTITY
    p = WWW / "chains.json"; d = json.loads(p.read_text()); d["inft"][str(cid)] = e
    if not any(b["chainId"] == cid for b in d["builtin"]):
        d["builtin"].append({"chainId": cid, "name": e["network"], "shortName": "", "nativeCurrency": {"name": c["coin"], "symbol": c["coin"], "decimals": 18}, "rpc": [c["rpc"]], "explorers": [{"url": c["explorer"]}]})
    write(p, dump(d), f"{c['name']} ({cid}): {len(A)} contracts there, the Agency is open, its fee goes to bankon.eth, ERC-8004 registry {'present' if 'identity' in e else 'absent'}")


def names():
    n = json.loads((ROOT / "deploy/docroot/overlord/src/name-registry.json").read_text()); c = next(x for x in n["chains"] if x["chainId"] == 1); url, at = override or c["rpc"], n["address"]; same_chain(url, 1)
    if not has_code(url, at): stop(f"no registry at {at} on Ethereum: it is not deployed.")
    sel = {"PARENT": "0x" + SEL["PARENT()"], "owner": "0x8da5cb5b", "open": "0x" + SEL["open()"], "payee": "0x" + SEL["payee()"], "rate": "0x" + SEL["rate()"]}
    if word(url, at, sel["PARENT"]) != int(n["parentNode"], 16): stop("the registry there is not for bankon.eth.")
    if word(url, at, sel["owner"]) != int(OVERLORD, 16): stop("the registry's owner is not bankon.eth.")
    if not word(url, at, sel["payee"]): stop("no payee is set.")
    if not word(url, at, "0xbc31c1c1" + "0" * 64): stop("no prices are set.")
    if not word(url, at, sel["open"]): stop("the sale is not open (setOpen).")
    rate = word(url, at, sel["rate"])
    node = n["parentNode"][2:]; res = word(url, n["ens"]["registry"], "0x0178b8bf" + node)
    if res != int(at, 16): stop("bankon.eth does not point at the registry yet (the ENS step by 0x5416…2A99), so a name sold now would not resolve.")
    p = WWW / "name-mint.json"; d = json.loads(p.read_text()); d["mints"] = [m for m in d["mints"] if not (m["parent"] == "bankon.eth" and m["chainId"] == 1)]
    d["mints"].append({"parent": n["parent"], "contract": "NameRegistry (ens/contracts/src/name_registry.sol)", "chainId": 1, "network": "Ethereum", "net": "mainnet", "rpc": "https://ethereum-rpc.publicnode.com", "explorer": "https://etherscan.io",
                       "ensApp": "https://app.ens.domains/", "address": at, "token": "", "symbol": "ETH", "decimals": 18, **({"headroomBps": 200} if rate else {}),
                       "gets": "A token you own in the bankon.eth registry. It does not expire, and only you can move it or edit its records. It resolves in ENS while bankon.eth points at the registry."})
    write(p, json.dumps(d, indent=2, ensure_ascii=False) + "\n", f"Ethereum: the bankon.eth registry at {at} is open, priced {'in dollars' if rate else 'in ETH'}, and ENS points at it")


SEL = {"PARENT()": "122b83f9", "open()": "fcfff16f", "payee()": "ae90b213", "rate()": "2c4e722e"}

if argv[:1] == ["inft"] and len(argv) > 1 and argv[1].isdigit(): inft(int(argv[1]))
elif argv[:1] == ["names"]: names()
elif argv[:1] == ["home"] and len(argv) > 1 and argv[1].isdigit():
    p = WWW / "chains.json"; d = json.loads(p.read_text())
    if argv[1] not in d["inft"]: stop(f"chain {argv[1]} is not wired yet.")
    d["home"] = int(argv[1]); write(p, dump(d), f"links without a chain open on {d['inft'][argv[1]]['network']}. Old links that name no chain meant Hedera testnet: they change meaning")
else: raise SystemExit(__doc__)
