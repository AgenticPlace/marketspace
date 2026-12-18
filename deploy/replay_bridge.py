#!/usr/bin/env python3
"""replay_bridge.py: send the deployer's own list of transactions to local copies of the live chains, in order.

  python3 deploy/replay_bridge.py <bridge.json> <8453=rpc> <295=rpc> [--measure <file>]

Each step is sent exactly as the OVERLORD page would send it (same to, data and value), from the deployer's address,
which the copy must let us use (anvil --auto-impersonate). A step that waits for the lane delay moves the copy's clock
past it first. After each step its own check is read from the chain and must hold. A step whose check already holds
is skipped, as the page does. --measure writes the gas each step used. Never point this at a real network: it only
works where the node signs for any address."""
import json, subprocess, sys

argv = sys.argv[1:]; out = None
if "--measure" in argv:
    i = argv.index("--measure"); out = argv[i + 1]; del argv[i:i + 2]
suite = json.load(open(argv[0])); rpcs = dict(a.split("=", 1) for a in argv[1:])


def sh(*a):
    r = subprocess.run(a, capture_output=True, text=True)
    if r.returncode: raise SystemExit(f"failed: {' '.join(a)[:200]}\n{r.stderr[-600:]}")
    return r.stdout.strip()


def word(rpc, c, i=None):
    h = sh("cast", "call", c["to"], c["data"], "--rpc-url", rpc)[2:]
    return h if i is None else int(h[64 * i:64 * i + 64] or "0", 16)


def holds(rpc, c):
    if "any" in c: return any(holds(rpc, x) for x in c["any"])
    try:
        if c["kind"] == "code": return len(sh("cast", "code", c["at"], "--rpc-url", rpc)) > 2
        if c["kind"] == "word": return word(rpc, c, c["word"]) != 0
        if c["kind"] == "equals": return "0x" + word(rpc, c) == c["expect"].lower()
    except SystemExit:
        return False
    raise SystemExit("unknown check " + json.dumps(c))


gas = {}
for ch in suite["chains"]:
    cid = str(ch["chainId"]); rpc = rpcs[cid]; gas[cid] = {}
    assert int(sh("cast", "chain-id", "--rpc-url", rpc)) == ch["chainId"]
    for s in ch["steps"]:
        if holds(rpc, s["check"]):
            print(f"  {ch['name']:7} {s['n']:2} {s['id']:26} already done"); continue
        if s.get("readyAt"):
            at = word(rpc, s["readyAt"], s["readyAt"]["word"]); now = int(sh("cast", "block", "latest", "-f", "timestamp", "--rpc-url", rpc))
            if at > now:
                sh("cast", "rpc", "evm_increaseTime", str(at - now + 60), "--rpc-url", rpc); sh("cast", "rpc", "evm_mine", "--rpc-url", rpc)
        value = int(s["value"], 16)
        if s.get("kind") == "fund":  # as the page: the fare the chain quotes now, in the wire's 18 decimals, times the fares
            value = word(rpc, s["fare"], 0) * 10 ** (18 - ch["evmDecimals"]) * s["fares"]
        r = json.loads(sh("cast", "send", s["to"], *([] if s["data"] == "0x" else [s["data"]]), "--value", str(value), "--from", suite["deployer"],
                          "--unlocked", "--gas-limit", str(max(3_000_000, int(s["gas"] * 1.5))), "--rpc-url", rpc, "--json"))
        if r["status"] not in ("0x1", 1): raise SystemExit(f"step {s['id']} on {ch['name']} reverted")
        if not holds(rpc, s["check"]): raise SystemExit(f"step {s['id']} on {ch['name']}: sent, but its check does not hold")
        used = int(r["gasUsed"], 16)
        if s["id"] != "hts-init": gas[cid][s["id"]] = used  # on a copy the token service is a stand-in: its gas is not the network's
        print(f"  {ch['name']:7} {s['n']:2} {s['id']:26} {used:>9,} gas")
if out: json.dump(gas, open(out, "w"), indent=1)
print("replayed", sum(len(c["steps"]) for c in suite["chains"]), "steps; every check holds")
