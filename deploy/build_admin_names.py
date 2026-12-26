#!/usr/bin/env python3
"""build_admin_names.py: the registrar's history for the admin page (www/main/admin-names.json).

    python3 deploy/build_admin_names.py

The page's own node answers for about the last 9,000 blocks only, so the older events are written here: every label
the registrar minted, reserved, released, removed or made sovereign, up to the block read. The page adds what is newer.
Reads only. Standard library and `cast`."""
import json, subprocess, sys, time, urllib.request
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
C = json.loads((ROOT / "www/main/mindx-names.json").read_text())
RPC, START, STEP = "https://rpc.mevblocker.io", 26_690_000, 9_000
SIG = {"Minted(string,address,address,address,uint256,uint256,uint64)": "minted", "Reserved(string,bool)": "reserved",
       "Removed(string,address,address)": "removed", "Sovereign(string,address,uint256,uint256)": "sovereign"}
TOP = {subprocess.run(["cast", "keccak", s], capture_output=True, text=True).stdout.strip(): k for s, k in SIG.items()}
def rpc(method, params):
    for i in range(6):
        try:
            r = subprocess.run(["curl", "-s", "-m", "40", "-X", "POST", "-H", "content-type: application/json", RPC, "-d",
                                json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})], capture_output=True, text=True).stdout
            j = json.loads(r)
            if "result" in j: return j["result"]
        except Exception: pass
        time.sleep(2 + i)
    sys.exit(f"{method} did not answer")
def label(data):  # the first field of the data is the offset of the string
    b = bytes.fromhex(data[2:]); off = int.from_bytes(b[:32], "big"); n = int.from_bytes(b[off:off + 32], "big"); return b[off + 32:off + 32 + n].decode()
head = int(rpc("eth_blockNumber", []), 16); events = []; a = START
while a <= head:
    b = min(a + STEP, head)
    for l in rpc("eth_getLogs", [{"address": C["registrar"], "fromBlock": hex(a), "toBlock": hex(b)}]):
        k = TOP.get(l["topics"][0])
        if not k: continue
        e = {"kind": k, "label": label(l["data"]), "block": int(l["blockNumber"], 16), "tx": l["transactionHash"]}
        if k == "reserved": e["on"] = int(l["data"][2 + 64:2 + 128], 16) == 1
        events.append(e)
    a = b + 1
out = {"$what": "The registrar's events up to `block`, written by deploy/build_admin_names.py. The admin page adds newer ones from the chain.",
       "registrar": C["registrar"], "from": START, "block": head, "events": events}
(ROOT / "www/main/admin-names.json").write_text(json.dumps(out, indent=1) + "\n")
print(len(events), "events to block", head)
for e in events: print(" ", e["block"], e["kind"], e["label"], e.get("on", ""))
