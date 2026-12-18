#!/usr/bin/env python3
"""verify_sources.py: publish the source of what a launch placed, on Sourcify, and read the answer back.

  python3 deploy/verify_sources.py suite:8453 --check     # what Sourcify holds now; nothing is sent
  python3 deploy/verify_sources.py suite:8453 --match     # compile here and compare with the chain; nothing is sent
  python3 deploy/verify_sources.py suite:8453             # publish each source that is not there yet
  also: names:1  token:1  mind:1  suite:1  suite:16661  suite:295

Publishing makes the source public for good. The input is the standard-input/<Contract>.json written beside each contract
by its own tree. Sourcify needs no key and covers Base, Ethereum, 0G and Hedera; the launch page's button 3 waits for it.
With ETHERSCAN_API_KEY in your shell, Ethereum and Base are also sent to Etherscan (--etherscan). Holds no wallet key."""
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "deploy/docroot/overlord/src"
SOURCIFY = os.environ.get("SOURCIFY", "https://sourcify.dev/server")
SOLC = "0.8.24+commit.e11b9ed9"


def http(url, body=None, form=False):
    h = {"user-agent": "agenticplace-verify"}
    if body is not None:
        h["content-type"] = "application/x-www-form-urlencoded" if form else "application/json"
        body = (urllib.parse.urlencode(body) if form else json.dumps(body)).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, body, h), timeout=90) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        t = e.read().decode(errors="replace")
        try:
            return e.code, json.loads(t)
        except ValueError:
            return e.code, {"message": t[:200]}


def jobs(launch):
    """[(name, address, artifact, constructor args, standard input)] and the chain, from the rehearsed lists"""
    kind, cid = launch.split(":")
    if kind == "names":
        c, root = json.loads((SRC / "mindx.json").read_text()), ROOT / "ens/contracts"
    else:
        d = json.loads((SRC / "inft.json").read_text())
        c = next(x for x in (d["chains"] if kind == "suite" else d[kind]["chains"]) if x["chainId"] == int(cid))
        root = ROOT / "contracts" / {"suite": "inft4", "token": "bankon-pythai", "mind": "mastermind-token"}[kind]
    out = []
    for s in c["steps"]:
        if "source" in s:
            name = s["source"]["artifact"].split(":")[1]
            out.append((name, s["at"], {**s["source"], "data": s["data"]}, json.loads((root / "standard-input" / f"{name}.json").read_text())))
    return c, out


def cast(*a):
    return subprocess.run(["cast", *a], capture_output=True, text=True, check=True).stdout.strip()


def proof(src, std):
    """Does the prepared input compile to the creation code in the list? Run with solc itself, not with forge's cache.
    'exact', 'match' (the same code, another metadata hash: Sourcify says "match" for it), or None"""
    solc = next((p for p in (Path.home() / ".local/share/svm/0.8.24/solc-0.8.24", Path.home() / ".svm/0.8.24/solc-0.8.24") if p.exists()), None)
    if not solc:
        raise SystemExit("solc 0.8.24 is not installed: run forge build in contracts/inft4 first")
    std = {**std, "settings": {**std["settings"], "outputSelection": {"*": {"*": ["evm.bytecode.object"]}}}}
    r = json.loads(subprocess.run([str(solc), "--standard-json"], input=json.dumps(std), capture_output=True, text=True, check=True).stdout)
    f, n = src["artifact"].split(":")
    code = "0x" + r["contracts"][f][n]["evm"]["bytecode"]["object"]
    if cast("keccak", code) == src["creationHash"]:
        return "exact"
    listed = "0x" + src["data"][2 + 8 + 64 * 3:][:2 * src["bytes"]]   # the creation code inside deploy(bytes32,bytes)
    bare = lambda x: re.sub("a264697066735822[0-9a-f]{68}64736f6c6343", "", x)
    return "match" if cast("keccak", listed) == src["creationHash"] and bare(listed) == bare(code) else None


def state(cid, at):
    code, j = http(f"{SOURCIFY}/v2/contract/{cid}/{at}")
    if code not in (200, 404):
        raise SystemExit(f"Sourcify answered {code}: {j.get('message')}")
    return j.get("match")


def etherscan(cid, name, at, src, std):
    key = os.environ["ETHERSCAN_API_KEY"]
    url = f"https://api.etherscan.io/v2/api?chainid={cid}"
    _, j = http(url, {"apikey": key, "module": "contract", "action": "verifysourcecode", "codeformat": "solidity-standard-json-input", "sourceCode": json.dumps(std),
                      "contractaddress": at, "contractname": src["artifact"], "compilerversion": "v" + SOLC, "constructorArguements": src["args"][2:]}, form=True)
    if j.get("status") != "1":
        return j.get("result")
    for _ in range(20):
        time.sleep(5)
        _, r = http(url + "&" + urllib.parse.urlencode({"apikey": key, "module": "contract", "action": "checkverifystatus", "guid": j["result"]}))
        if "Pending" not in str(r.get("result")):
            return r.get("result")
    return "still pending"


def main():
    if len(sys.argv) < 2 or ":" not in sys.argv[1]:
        raise SystemExit(__doc__)
    c, todo = jobs(sys.argv[1])
    cid, bad = c["chainId"], 0
    rpc = os.environ.get("RPC", c["rpc"])
    print(f"{c['name']} ({cid})")
    for name, at, src, std in todo:
        if "--match" in sys.argv:
            good = proof(src, std); bad += not good
            says = {"exact": "the prepared input builds the code in the list", "match": "the same code as the list, with another metadata hash"}.get(good, "DIFFERENT from the code in the list")
            print(f"  {name:24} {says}")
            continue
        m = state(cid, at)
        if m or "--check" in sys.argv:
            print(f"  {name:24} {at}  {m or 'not published'}"); bad += not m
        elif cast("code", at, "--rpc-url", rpc) == "0x":
            print(f"  {name:24} {at}  not deployed yet: skipped"); bad += 1; continue
        else:
            code, j = http(f"{SOURCIFY}/v2/verify/{cid}/{at}", {"stdJsonInput": std, "compilerVersion": SOLC, "contractIdentifier": src["artifact"]})
            if code != 202:
                print(f"  {name:24} {at}  refused ({code}): {j.get('message')}"); bad += 1; continue
            for _ in range(40):
                time.sleep(3); _, r = http(f"{SOURCIFY}/v2/verify/{j['verificationId']}")
                if r.get("isJobCompleted"):
                    break
            m = (r.get("contract") or {}).get("match"); bad += not m
            print(f"  {name:24} {at}  {m or (r.get('error') or {}).get('message', 'no answer yet: run again')}")
        if "--etherscan" in sys.argv and cid in (1, 8453):
            print(f"  {'':24} etherscan: {etherscan(cid, name, at, src, std)}")
    print("all published" if not bad and "--match" not in sys.argv else "all hold" if not bad else f"{bad} of {len(todo)} open")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
