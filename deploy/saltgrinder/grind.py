#!/usr/bin/env python3
"""grind.py: find a salt for a contract in the launch plans, with the deployer and factory filled in.

  python3 deploy/saltgrinder/grind.py minter   --start 1111111          yourname.mindx.eth's minter (SovereignNames)
  python3 deploy/saltgrinder/grind.py registry --start 1111111          its names registry (ENS's UserRegistry)
  python3 deploy/saltgrinder/grind.py Agency   --start 77 --end 777     any contract of the suite or the tokens
      --hits 3   --threads 2   --from 0   --stem my.label.   --check    (--check asks the live factory about each hit)

Build it once with deploy/saltgrinder/build.sh. It computes addresses and reads one public RPC; it holds no key and
writes nothing. To use a find: python3 deploy/publish_mindx.py --salt <label> --registry-version <number>."""
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RPC = os.environ.get("MAINNET_RPC", "https://ethereum-rpc.publicnode.com")
read = lambda p: json.loads((ROOT / p).read_text())


def targets() -> dict:
    """Every contract whose salt can be ground, as the gated page lists them (deploy/publish_review.py uses this too)."""
    m, p, e, s = read("deploy/mindx-names.json"), read("deploy/mindx-names.config.json"), read("ens/config/mainnet.json"), read("contracts/inft4/config/mainnet.json")
    c3 = {"kind": "create3d", "deployer": m["deployer"], "factory": m["create3d"]}
    stem = lambda label: label if label.count(".") < 2 else label.rsplit(".", 1)[0] + "."
    out = {"minter": {**c3, "contract": "SovereignNames", "stem": "mindx.agent.names.", "now": p["salt"], "address": m["registrar"]},
           "registry": {"kind": "registry", "deployer": m["deployer"], "factory": e["userRegistryFactory"], "node": m["node"], "logic": p["registryLogic"],
                        "contract": "UserRegistry", "now": str(p["registrySaltVersion"]), "address": m["registry"]}}
    suite = read("deploy/docroot/overlord/src/inft.json")
    addr, c3 = suite["chains"][0]["addresses"], {**c3, "deployer": suite["deployer"]}  # bankon.eth; only the names are mindx.eth's
    for name, label in s["salts"].items():
        out[name] = {**c3, "contract": name, "stem": stem(label), "now": label, "address": addr[name]}
    for name, f in (("BankonPythai", "contracts/bankon-pythai"), ("MasterMind", "contracts/mastermind-token")):
        c = read(f + "/config/mainnet.json")
        out[name] = {**c3, "contract": name, "stem": stem(c["salt"]), "now": c["salt"], "address": c["address"]}
    return out


def command(t: dict, *more: str) -> list:
    base = [str(HERE / "bin/grind"), "--kind", t["kind"], "--deployer", t["deployer"], "--factory", t["factory"]]
    return base + (["--node", t["node"], "--logic", t["logic"]] if t["kind"] == "registry" else ["--stem", t["stem"]]) + list(more)


def live(t: dict, salt: str) -> str:
    """What the factory on the chain itself says this salt gives."""
    cast = lambda *a: subprocess.run(["cast", *a], check=True, capture_output=True, text=True).stdout.strip()
    if t["kind"] == "create3d":
        return cast("call", "--rpc-url", RPC, t["factory"], "addressOf(address,bytes32)(address)", t["deployer"], cast("keccak", salt))
    s = cast("keccak", cast("abi-encode", "f(bytes32,bytes32,uint256)", cast("keccak", "UserRegistry"), t["node"], salt))
    return cast("call", "--rpc-url", RPC, t["factory"], "predictProxyAddress(address,uint256)(address)", t["deployer"], str(int(s, 16)))


def main() -> int:
    a, T = sys.argv[1:], targets()
    if not a or a[0] not in T:
        print(__doc__, "\ncontracts:", ", ".join(T), file=sys.stderr)
        return 2
    t, rest = dict(T[a[0]]), a[1:]
    if "--stem" in rest:
        i = rest.index("--stem"); t["stem"] = rest[i + 1]; del rest[i:i + 2]
    check = "--check" in rest
    rest = [x for x in rest if x != "--check"]
    with subprocess.Popen(["nice", "-n", "19", *command(t, *rest)], stdout=subprocess.PIPE, text=True) as p:
        for line in p.stdout:
            h = json.loads(line)
            h = {"contract": a[0], **h}
            if check:
                h["address"], same = live(t, h["salt"]), live(t, h["salt"]).lower() == h["address"].lower()
                h["factory agrees"] = same
            print(json.dumps(h), flush=True)
    return p.returncode


if __name__ == "__main__":
    raise SystemExit(main())
