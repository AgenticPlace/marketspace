#!/usr/bin/env python3
"""publish_bridge.py: write the list of transactions the OVERLORD deployer signs to place the bridge on live chains.

  python3 deploy/publish_bridge.py     ->  deploy/docroot/overlord/src/bridge.json

The bridge is five contracts whose addresses depend on each other, then a dozen settings calls. Nothing is rebuilt
here: the deployment transactions are the ones bridge/drawbridge/script/DeployDrawbridge.s.sol broadcast on local forks
of Base mainnet and Hedera mainnet, run as bankon.eth (bridge/drawbridge/deployments/mainnet-rehearsal/<chain>.json).
The verifier settings come from bridge/drawbridge/config/mainnet.json ("verifiers"). The moat is funded last, by the
page, from the return fare the chain quotes then.

The suite also places the bridge's own executor, the Porter (bridge/drawbridge/src/porter.sol), and names it in the
same proposal as the verifiers, with prices from bridge/drawbridge/config/porter.mainnet.json. The bridge's own
verifier, the Watch (src/watch.sol), is placed and named as a third required verifier only when watchers are given
("watch.watchers" and "watch.quorum" in that file): a Watch with no watcher would stop every message.

For a rehearsal: WATCHERS=0x..,0x.. QUORUM=1 (or NO_WATCH=1) PAYEE=0x.. OUT=<file> override the file's values and the output path.
Needs `cast` and `forge` (Foundry). Reads the Create3d address book on Base; writes files only."""
import json, os, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "bridge/drawbridge"
cfg = json.loads((DB / "config/mainnet.json").read_text())
measured = json.loads((DB / "deployments/mainnet-rehearsal/measured.json").read_text())
own = json.loads((DB / "config/porter.mainnet.json").read_text())
suite_gas = DB / "deployments/mainnet-rehearsal/measured-suite.json"   # written by deploy/replay_bridge.py --measure
suite_gas = json.loads(suite_gas.read_text()) if suite_gas.exists() else {}
KEY = {"8453": "base", "295": "hedera"}
PAYEE = os.environ.get("PAYEE") or own["porter"].get("payee") or cfg["overlord"]
WATCHERS = [] if os.environ.get("NO_WATCH") else [w for w in (os.environ.get("WATCHERS") or ",".join(own["watch"].get("watchers") or [])).split(",") if w]
QUORUM = int(os.environ.get("QUORUM") or own["watch"].get("quorum") or 0)
if WATCHERS and not 1 <= QUORUM <= len(WATCHERS):
    raise SystemExit("watch.quorum must be between 1 and the number of watchers")
CREATE3D = "0xa5A2581d564248801cc5e06DbB764c99c170320A"
NICK = "0x4e59b44847b379578588920cA78FbF26c0B4956C"
CHAINS = {"8453": ("Base", "https://mainnet.base.org", "https://basescan.org", "ETH", 18),
          "295": ("Hedera", "https://mainnet.hashio.io/api", "https://hashscan.io/mainnet", "HBAR", 8)}
ULN = "f((uint64,uint8,uint8,uint8,address[],address[]))"


def sh(*a):
    return subprocess.run(a, capture_output=True, text=True, check=True).stdout.strip()


def keccak(text):
    return sh("cast", "keccak", text)


def data(sig, *args):
    return sh("cast", "calldata", sig, *[str(x) for x in args])


SALTS = {keccak(f"agenticplace/bridge/{k}/v2"): k for k in ("treasury", "troll", "pai", "creditwell", "drawbridge")}
NAMES = {"treasury": "Treasury", "troll": "Troll", "pai": "PAI", "creditwell": "CreditWell", "drawbridge": "Drawbridge"}
c3 = json.loads((ROOT / "contracts/artifacts/create3d/Create3d.json").read_text())["bytecode"]
out = {"$what": "Written by deploy/publish_bridge.py. Do not edit by hand. Each chain's steps, in order, as the exact "
                "transactions rehearsed on forks of the live chains on " + measured["date"] + ". Operator-only.",
       "deployer": cfg["overlord"], "factory": CREATE3D,
       "factoryCodeHash": "0xf037271d4209e2a2207589c8f7029da6ef29a4c7f833190d4d936e91d3f663a7",
       "laneDelay": cfg["laneDelay"], "measured": measured, "chains": []}

for cid in map(str, cfg["order"]):
    run = json.loads((DB / f"deployments/mainnet-rehearsal/{cid}.json").read_text())
    v = cfg["verifiers"][cid]; peer = v["peerEid"]; name, rpc, explorer, coin, dec = CHAINS[cid]
    hts = cfg["chains"][cid].get("paiKind") == "hts"
    steps, addr = [], {}

    def add(**s):
        s["gas"] = suite_gas.get(cid, {}).get(s["id"], s["gas"])
        s["n"] = len(steps) + 1; s.setdefault("value", "0x0"); s.setdefault("signer", "owner"); steps.append(s)

    add(id="create3d", what="Place the Create3d factory (once per chain, by anyone)", to=NICK, signer="anyone",
        data="0x" + keccak("deltaverse.create3d.v1")[2:] + c3[2:], gas=measured["extraGas"]["create3d"],
        undo="No. It is the same factory at the same address on every chain; it holds nothing and has no owner",
        check={"kind": "code", "at": CREATE3D})
    for t, r in zip(run["transactions"], run["receipts"]):
        x = t["transaction"]; d = x.get("input") or x.get("data"); gas = int(r["gasUsed"], 16); f = t.get("function") or ""
        val = hex(int(x.get("value", "0x0"), 16))
        if f.startswith("deploy("):
            k = SALTS["0x" + d[10:74]]
            at = sh("cast", "call", CREATE3D, "addressOf(address,bytes32)(address)", cfg["overlord"], "0x" + d[10:74], "--rpc-url", CHAINS["8453"][1])
            addr[k] = at
            label = "hbarPAI" if (k == "pai" and hts) else ("basePAI" if k == "pai" else NAMES[k])
            add(id="deploy-" + k, what=f"Deploy {label}", to=x["to"], data=d, gas=gas, at=at,
                undo="No. The salt is spent on this chain", check={"kind": "code", "at": at})
        elif f.startswith("init("):
            add(id="hts-init", what="Create the hbarPAI token in Hedera's token service (sends 35 HBAR; the network charges its "
                "token fee, about 27.5 HBAR on testnet, and the rest stays in the contract to pay the token's renewal)",
                to=x["to"], data=d, value=val, gas=measured["htsInitTestnet"]["gas"], undo="No. The token is created once",
                check={"kind": "word", "to": x["to"], "data": data("token()"), "word": 0, "expect": "nonzero"})
        elif f.startswith("proposeLane"):
            add(id="propose-lane", what=f"Propose the lane to {CHAINS[[c for c in CHAINS if c != cid][0]][0]} (the peer is this bridge's own address there)",
                to=x["to"], data=d, gas=gas, undo="Yes, until it is activated: the guardian or owner can freeze it after",
                check={"kind": "word", "to": x["to"], "data": data("lanes(uint32)", peer), "word": 1, "expect": "nonzero"})
        elif f.startswith("setLimits"):
            lim = int(cfg["laneLimit"]) // 10**18
            add(id="limits", what=f"Set the lane's limits: {lim:,} PAI each way per {cfg['laneWindow'] // 3600} hours", to=x["to"], data=d, gas=gas,
                undo="Lowering is instant; raising waits the delay",
                check={"kind": "word", "to": x["to"], "data": data("available(uint32)", peer), "word": 0, "expect": "nonzero"})
        elif f.startswith("setEnforcedOptions"):
            add(id="options", what="Set the least delivery gas a crossing must pay for", to=x["to"], data=d, gas=gas, undo="Yes, with the same call",
                check={"kind": "word", "to": x["to"], "data": data("enforcedOptions(uint32,uint16)", peer, 1), "word": 1, "expect": "nonzero"})
        # the script's own moat seed is left out: the page funds the moat last, from the fare the chain quotes
    bridge, troll = addr["drawbridge"], addr["troll"]
    k = KEY[cid]; required = list(v["required"])

    def place(what, sol, salt_text, ctor_sig, ctor_args, est):
        salt = keccak(salt_text)
        at = sh("cast", "call", CREATE3D, "addressOf(address,bytes32)(address)", cfg["overlord"], salt, "--rpc-url", CHAINS["8453"][1])
        code = sh("forge", "inspect", "--root", str(DB), f"src/{sol}", "bytecode").split()[-1]
        init = code + sh("cast", "abi-encode", ctor_sig, *[str(a) for a in ctor_args])[2:]
        add(id="deploy-" + what.lower(), what=f"Deploy the {what}", to=CREATE3D, data=data("deploy(bytes32,bytes)", salt, init), gas=est, at=at,
            undo="No. The salt is spent on this chain", check={"kind": "code", "at": at})
        return at

    pc = own["porter"][k]; pp = pc["price"]
    porter = place("Porter", "porter.sol:Porter", own["porter"]["salt"], "c(address,address,address,address,uint256)",
                   [cfg["overlord"], v["sendLib"], bridge, PAYEE, pc["maxFee"]], 1_300_000)
    addr["porter"] = porter
    add(id="porter-price", what=f"Set the Porter's price for a delivery ({pc['_price']})", to=porter, gas=80_000,
        data=data("setPrice(uint32,(uint128,uint128,uint64,uint128))", pp["dstEid"], f"({pp['gasPrice']},{pp['coinRate']},{pp['overhead']},{pp['maxDrop']})"),
        undo="Yes, with the same call; never above the ceiling fixed at deployment",
        check={"kind": "word", "to": porter, "data": data("prices(uint32)", peer), "word": 0, "expect": "nonzero"})
    if WATCHERS:
        wc = own["watch"][k]
        watch = place("Watch", "watch.sol:Watch", own["watch"]["salt"], "c(address,address,address,address,address,uint256)",
                      [cfg["overlord"], v["sendLib"], v["receiveLib"], bridge, PAYEE, wc["maxFee"]], 1_500_000)
        addr["watch"] = watch
        add(id="watch-watchers", what=f"Name the Watch's {len(WATCHERS)} watcher(s); {QUORUM} must sign", to=watch, gas=60_000 + 50_000 * len(WATCHERS),
            data=data("setWatchers(address[],uint256)", "[" + ",".join(WATCHERS) + "]", QUORUM), undo="Yes, with the same call",
            check={"kind": "word", "to": watch, "data": data("quorum()"), "word": 0, "expect": "nonzero"})
        add(id="watch-fee", what=f"Set the Watch's fee for a message ({wc['_fee']})", to=watch, gas=60_000,
            data=data("setFee(uint32,uint256)", wc["fee"]["dstEid"], wc["fee"]["amount"]), undo="Yes, with the same call",
            check={"kind": "word", "to": watch, "data": data("fee(uint32)", peer), "word": 0, "expect": "nonzero"})
        required.append(["the Watch", watch])
    dvns = sorted((a for _, a in required), key=lambda a: int(a, 16))
    who = ", ".join(n for n, _ in required)
    executor = sh("cast", "abi-encode", "f((uint32,address))", f"({own['porter']['maxMessageSize']},{porter})")
    applied = []
    for side, lib, conf in (("send", v["sendLib"], v["sendConfirmations"]), ("receive", v["receiveLib"], v["receiveConfirmations"])):
        enc = sh("cast", "abi-encode", ULN, f"({conf},{len(dvns)},0,0,[{','.join(dvns)}],[])")
        entries = f"({peer},2,{enc})" if side == "receive" else f"({peer},1,{executor}),({peer},2,{enc})"
        call = data("setConfig(address,address,(uint32,uint32,bytes)[])", bridge, lib, f"[{entries}]")
        cid_ = keccak(call)
        uln_set = {"kind": "equals", "to": lib, "data": data("getUlnConfig(address,uint32)", bridge, peer), "expect": enc}
        done = uln_set if side == "receive" else {"kind": "equals", "to": lib, "data": data("getExecutorConfig(address,uint32)", bridge, peer), "expect": executor}
        add(id=f"propose-verifiers-{side}", what=(f"Propose the verifiers for messages we {side}: {who}, {conf} confirmations" + (", and the Porter as executor" if side == "send" else "")),
            to=bridge, data=data("proposeConfig(bytes)", call), gas=measured["extraGas"]["proposeConfig"],
            undo="Yes: cancelConfig, by the owner or the guardian, before it is applied",
            check={"any": [{"kind": "word", "to": bridge, "data": data("configReadyAt(bytes32)", cid_), "word": 0, "expect": "nonzero"}, done]})
        applied.append(dict(id=f"apply-verifiers-{side}", what=f"Apply the verifiers for messages we {side}" + (" and the executor" if side == "send" else ""), to=bridge, signer="anyone",
                            data=data("applyConfig(bytes)", call), gas=measured["extraGas"]["applyConfig"],
                            undo="Replaced only by a new proposal, which waits the delay again", check=done,
                            readyAt={"to": bridge, "data": data("configReadyAt(bytes32)", cid_), "word": 0}))
    for s in applied:
        add(**s)
    lanes = data("lanes(uint32)", peer)
    add(id="activate", what="Switch the lane on", to=bridge, signer="anyone", data=data("activateLane(uint32)", peer), gas=measured["extraGas"]["activateLane"],
        undo="No. A lane can be frozen for good, never switched off and on",
        check={"kind": "word", "to": bridge, "data": lanes, "word": 2, "expect": "nonzero"}, readyAt={"to": bridge, "data": lanes, "word": 1})
    add(id="fund", kind="fund", what="Fund the moat: it pays for the answers this side sends back", to=troll, data="0x", gas=43231, signer="anyone",
        fare={"to": bridge, "data": data("ackFee(uint32)", peer)}, fares=25, rehearsedFare=measured["ackFee"][cid],
        undo="No. The moat only pays return fares",
        check={"kind": "word", "to": troll, "data": data("moat()"), "word": 0, "expect": "nonzero"})
    out["chains"].append({"chainId": int(cid), "name": name, "rpc": rpc, "explorer": explorer, "coin": coin, "evmDecimals": dec,
                          "peerEid": peer, "addresses": addr, "bridge": bridge, "steps": steps,
                          "gasTotal": sum(s["gas"] for s in steps)})

dst = Path(os.environ["OUT"]).resolve() if os.environ.get("OUT") else ROOT / "deploy/docroot/overlord/src/bridge.json"
dst.write_text(json.dumps(out, indent=1) + "\n")
for c in out["chains"]:
    print(f"{c['name']}: {len(c['steps'])} steps, {c['gasTotal']:,} gas measured, bridge {c['bridge']}")
print("wrote", dst, dst.stat().st_size, "bytes;", "three verifiers (with the Watch)" if WATCHERS else "two verifiers (no watchers named: the Watch is left out)")
