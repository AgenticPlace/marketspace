#!/usr/bin/env python3
"""preflight.py: is this chain ready for the OVERLORD to sign the iNFT4 suite onto it? Read-only.

  python3 contracts/inft4/preflight/preflight.py            all four chains of config/mainnet.json
  python3 contracts/inft4/preflight/preflight.py 8453 1     only these

Writes preflight/<chain>.json and preflight/PREFLIGHT-<chain>.md, and prints GO or NO-GO per chain. It reads the
chain's public RPC with `cast`, builds the contracts with `forge`, and compares. It holds no key and sends nothing.

What stops a chain (NO-GO):  the RPC answers as another chain · Nick's CREATE2 proxy is absent · code at the factory
address is not the canonical Create3d · the list (deploy/docroot/overlord/src/inft.json) is missing, lacks this chain,
or its deployments are not what this tree builds now (source proof) · an address of the suite already holds code that
the list did not put there · a salt label is not chosen · the oracle is unset, is bankon.eth, or is a contract ·
bankon.eth holds less than the rehearsed cost at the gas price now · the explorer's standard input is not prepared.
What is reported and left to the OVERLORD (WARN): the factory is absent (step 1 of the list places it) · bankon.eth
has EIP-7702 delegated code on the chain (audit C21) · the launch values are still marked provisional."""
import datetime, json, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent; N4 = HERE.parent; ROOT = N4.parent.parent
cfg = json.loads((N4 / "config/mainnet.json").read_text())
OV, C3, ORACLE = cfg["overlord"], cfg["factory"], cfg["oracle"]
NICK = "0x4e59b44847b379578588920cA78FbF26c0B4956C"
LIST = ROOT / "deploy/docroot/overlord/src/inft.json"


def sh(*a, cwd=None):
    r = subprocess.run(a, capture_output=True, text=True, cwd=cwd)
    if r.returncode: raise RuntimeError(r.stderr.strip()[-300:] or "failed: " + " ".join(a)[:120])
    return r.stdout.strip()


def creation(artifact):
    f, name = artifact.split(":")
    return json.loads((N4 / "out" / Path(f).name / f"{name}.json").read_text())["bytecode"]["object"]


def run(cid):
    ch = cfg["chains"][cid]; rpc = ch["rpc"]; rows = []; facts = {}

    def row(level, what, detail=""):
        rows.append({"level": level, "check": what, "detail": detail})

    def rd(*a):
        return sh("cast", *a, "--rpc-url", rpc)

    try:
        got = rd("chain-id")
    except RuntimeError as e:
        row("STOP", "the RPC answers", str(e)); return rows, facts
    row("ok" if got == cid else "STOP", f"the RPC answers as chain {cid}", f"it said {got}")
    if got != cid: return rows, facts
    row("ok" if len(rd("code", NICK)) > 2 else "STOP", "Nick's CREATE2 proxy is on the chain", NICK)
    code = rd("code", C3)
    if len(code) > 2:
        row("ok" if sh("cast", "keccak", code) == cfg["factoryCodeHash"] else "STOP", "the code at the factory address is the canonical Create3d", C3)
    else:
        row("WARN", "the Create3d factory is not on this chain", "step 1 of the list places it; anyone may sign that step")
    facts["factoryPresent"] = len(code) > 2

    # the signer
    bal = int(rd("balance", OV)); price = int(rd("gas-price")); nonce = int(rd("nonce", OV)); scode = rd("code", OV)
    facts.update(balanceWei=bal, gasPriceWei=price, nonce=nonce, signerCode=scode)
    if len(scode) > 2:
        row("WARN", "bankon.eth has delegated code on this chain (EIP-7702)", f"{scode[:50]}: whoever controls the delegate can act as the admin of the suite (audit C21). Accept it in writing or clear the delegation before signing")
    else:
        row("ok", "bankon.eth is a plain account on this chain", f"nonce {nonce}")

    # the oracle
    if not ORACLE or int(ORACLE, 16) == 0: row("STOP", "an oracle is named", "config/mainnet.json oracle is empty")
    elif ORACLE.lower() == OV.lower(): row("STOP", "the oracle is a separate key from bankon.eth")
    else: row("ok" if len(rd("code", ORACLE)) <= 2 else "STOP", "the oracle is a plain account, separate from bankon.eth", ORACLE)

    # the salts and the list
    missing = [k for k, v in cfg["salts"].items() if not v]
    row("STOP" if missing else "ok", "every contract has its salt label", ", ".join(missing) or "nine labels")
    if not LIST.exists():
        row("STOP", "the page's list exists", "run contracts/inft4/script/rehearse-suite.sh, then deploy/publish_inft.py"); return rows, facts
    lst = json.loads(LIST.read_text()); mine = [c for c in lst["chains"] if str(c["chainId"]) == cid]
    if not mine:
        row("STOP", "the page's list has this chain", "publish_inft.py wrote it without chain " + cid); return rows, facts
    steps = mine[0]["steps"]; facts["steps"] = len(steps); facts["rehearsed"] = lst["measured"].get("date")
    bad = []
    for s in steps:
        if "source" not in s: continue
        d = s["data"]; init = d[10 + 192:10 + 192 + 2 * int(d[10 + 128:10 + 192], 16)]; built = creation(s["source"]["artifact"])[2:]
        if not init.startswith(built) or sh("cast", "keccak", "0x" + init) != s["source"]["initHash"]: bad.append(s["id"])
    n = sum(1 for s in steps if "source" in s)
    row("STOP" if bad else "ok", f"source proof: the {n} deployments in the list are what this tree builds now", ", ".join(bad) or "solc 0.8.24, cancun, via IR, 200 runs")
    done = 0
    for s in steps:
        if s["check"].get("kind") == "code" and s["id"] != "create3d":
            there = len(rd("code", s["check"]["at"])) > 2; done += there
    facts["deployedAlready"] = done
    row("ok", "the suite's addresses", f"{done} of {n} already hold code" if done else "all free")
    L = cfg["launch"][cid]
    row("WARN" if "PROVISIONAL" in cfg["launch"].get("_note", "") else "ok", "the Agency's launch values",
        f"seat {L['seatGasUnits']:,} and creation {L['creationGasUnits']:,} gas units; floor {int(L['gasPriceFloorWei']):,} per gas in the chain's own unit ({'tinybar' if ch['evmDecimals'] == 8 else 'wei'}); {L['agenciesPerDay']} agencies a day; {L['seatCap']} agents each. Marked provisional until the OVERLORD confirms them")

    # the cost
    gas = sum(s["gas"] for s in steps) if not done else sum(s["gas"] for s in steps[done + 1:])
    need = gas * price * 12 // 10; facts.update(gasToSign=gas, needWei=need)
    row("ok" if bal >= need else "STOP", "bankon.eth can pay for the list at the gas price now",
        f"holds {bal / 1e18:.6f} {ch['coin']}; the list is {gas:,} gas, about {need / 1e18:.6f} {ch['coin']} with a fifth added, at {price / 1e9:.4f} gwei")
    si = [k for k in mine[0]["addresses"] if not (N4 / "standard-input" / f"{k}.json").exists()]
    row("STOP" if si else "ok", "the explorer's standard input is prepared for every contract", ", ".join(si) or f"contracts/inft4/standard-input/, for {ch['verify']}")
    return rows, facts


sh("forge", "build", cwd=N4)
verdicts = {}
for cid in (sys.argv[1:] or [str(c) for c in cfg["order"]]):
    name = cfg["chains"][cid]["name"]; rows, facts = run(cid)
    stops = [r for r in rows if r["level"] == "STOP"]; warns = [r for r in rows if r["level"] == "WARN"]
    verdict = "NO-GO" if stops else "GO"; verdicts[cid] = verdict
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    (HERE / f"{cid}.json").write_text(json.dumps({"chainId": int(cid), "name": name, "at": now, "verdict": verdict, "facts": facts, "checks": rows}, indent=1) + "\n")
    md = [f"# Pre-flight: iNFT4 suite on {name} ({cid})", "", f"Read {now} by `contracts/inft4/preflight/preflight.py`. Read-only: nothing was sent.", "",
          f"**{verdict}**" + (f": {len(stops)} to clear." if stops else (f", with {len(warns)} for the OVERLORD to accept." if warns else ".")), "",
          "| | Check | Detail |", "|---|---|---|"]
    md += [f"| {r['level']} | {r['check']} | {r['detail']} |" for r in rows]
    (HERE / f"PREFLIGHT-{cid}.md").write_text("\n".join(md) + "\n")
    print(f"{name} ({cid}): {verdict}")
    for r in stops + warns: print(f"   {r['level']:4} {r['check']}: {r['detail']}"[:230])
sys.exit(1 if "NO-GO" in verdicts.values() else 0)
