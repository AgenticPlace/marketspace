#!/usr/bin/env python3
"""publish_mindx.py: the steps that open yourname.mindx.eth, from deploy/mindx-names.config.json.

  python3 deploy/publish_mindx.py          # writes deploy/mindx-names.json, the gated copy and www/mindx-names.json
  python3 deploy/publish_mindx.py --salt mindx.agent.names   # first puts a ground salt for the minter in the config
  python3 deploy/publish_mindx.py --registry-version <n>        # and one for the names registry (deploy/saltgrinder/)
  python3 deploy/publish_mindx.py --check  # exits 1 when deploy/mindx-names.json is not what the config gives

Both contracts get addresses known beforehand: the registry from UserRegistryFactory (deployer and salt), the registrar
from the Create3d factory (deployer and salt). One account signs: the wallet that holds
mindx.eth deploys, runs and is paid by the registrar. Each step names its signer in "from". The public page carries the addresses now and opens
by itself once it has signed. Reads the chain through cast (MAINNET_RPC); sends nothing."""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RPC = os.environ.get("MAINNET_RPC", "https://ethereum-rpc.publicnode.com")
P = json.loads((ROOT / "deploy/mindx-names.config.json").read_text())
E = json.loads((ROOT / "ens/config/mainnet.json").read_text())
ART = json.loads((ROOT / "ens/contracts/out/sovereign_names.sol/SovereignNames.json").read_text())
QART = json.loads((ROOT / "ens/contracts/out/signed_mint.sol/SignedMint.json").read_text())
ALL = "0x" + "1" * 64
# Rights over the whole registry that could harm a name somebody owns: transfer, remove, set child registry, set resolver
# (ENS's UNEMANCIPATED_ROLE_BITMAP, ens/vendor/registry/RegistryRolesLib.sol) and upgrade. Nobody gets them, ever.
_h = (1 << 12) | (1 << 20) | (1 << 24) | (1 << 124)
HARMFUL = _h | _h << 128 | 1 << 156
HOLDER_ROLES = "0x%064x" % (int(ALL, 16) & ~HARMFUL)
LINK = (1 << 20) | (1 << 148)  # on mindx.eth itself: to set its registry, and to let someone set it
ZERO = "0x" + "0" * 40


def cast(*a: str) -> str:
    return subprocess.run(["cast", *a], capture_output=True, text=True, check=True).stdout.strip()


def call(to: str, sig: str, *a: str) -> str:
    return cast("call", "--rpc-url", RPC, to, sig, *a)


def predict(factory: str, sender: str, salt: str) -> str:
    """The address a VerifiableFactory gives a proxy (as ens/scripts/agentens.sh predict_proxy)."""
    logic = call(factory, "proxyLogic()(address)").lower()[2:]
    outer = cast("keccak", cast("abi-encode", "f(address,uint256)", sender, salt))
    init = cast("keccak", f"0x3d604d80600a3d3981f3363d3d373d3d3d363d73{logic}5af43d82803e903d91602b57fd5bf3{outer[2:]}")
    return cast("to-check-sum-address", "0x" + cast("keccak", "0xff" + factory.lower()[2:] + outer[2:] + init[2:])[26:])


def build() -> dict:
    label, holder, deployer, parent = P["label"], P["holder"], P["deployer"], P["label"] + ".eth"
    node = cast("namehash", parent)
    reg_salt = cast("keccak", cast("abi-encode", "f(bytes32,bytes32,uint256)", cast("keccak", "UserRegistry"), node, str(P["registrySaltVersion"])))
    registry = predict(E["userRegistryFactory"], deployer, reg_salt)
    salt = cast("keccak", P["salt"])
    registrar = call(P["create3d"], "addressOf(address,bytes32)(address)", deployer, salt)
    dns = "0x" + "".join(f"{len(x):02x}{x.encode().hex()}" for x in parent.split(".")) + "00"
    args = cast("abi-encode", "c(address,address,address,address,string,bytes,uint64,address,uint256)", registry, P["ethRegistry"], E["verifiableFactory"], E["permissionedResolverImpl"], label, dns, str(P["termSeconds"]), deployer, cast("to-wei", P["sovereignFeeEth"]))
    code = ART["bytecode"]["object"] + args[2:]
    # SignedMint: mints through the registrar's public mint on a quote signed by the holder or by a key the holder delegated
    qsalt = cast("keccak", P["quoteSalt"])
    quotes = call(P["create3d"], "addressOf(address,bytes32)(address)", deployer, qsalt)
    qargs = cast("abi-encode", "c(address)", registrar)
    qcode = QART["bytecode"]["object"] + qargs[2:]
    wei = [cast("to-wei", x) for x in P["pricesEth"]]
    d = lambda sig, *a: cast("calldata", sig, *a)
    steps = [
        ("registry", "create mindx.eth's own name registry (ENS's UserRegistry): the mindx.eth holder may mint names and manage the registry, the registrar may register names, and nobody can remove, redirect or upgrade them all", E["userRegistryFactory"],
         d("deployProxy(address,uint256,bytes)", E["userRegistryImpl"], str(int(reg_salt, 16)), d("initialize((address,uint256)[])", f"[({holder},{HOLDER_ROLES}),({registrar},1)]"))),
        ("registrar", "place the registrar SovereignNames through the Create3d factory", P["create3d"], d("deploy(bytes32,bytes)", salt, code)),
        ("prices", "set the nine prices", registrar, d("setPrices(uint256[9])", "[" + ",".join(wei) + "]")),
        ("payee", "name bankon.eth as the payee of every price and fee: done once, and after it only the payee can change it", registrar, d("setPayee(address)", P["payee"])),
        ("reserve", "reserve the labels that are not for sale", registrar, d("reserve(string[],bool)", "[" + ",".join(P["reserved"]) + "]", "true")),
        ("parent", "tell the registry its name is mindx.eth", registry, d("setParent(address,string)", P["ethRegistry"], label)),
        ("attach", "attach the registry to mindx.eth", P["ethRegistry"], d("setSubregistry(uint256,address)", str(int(cast("keccak", label), 16)), registry)),
        ("open", "open minting", registrar, d("setOpen(bool)", "true")),
        ("lock", "lock mindx.eth to this registry, for good, so that names can be made sovereign", P["ethRegistry"], d("revokeRoles(uint256,uint256,address)", str(int(cast("keccak", label), 16)), str(LINK), holder)),
        ("quotes", "place SignedMint through the Create3d factory: it mints a name on mindx.eth's signature, and the client pays the price, the PHIfee on the gas, the markup and the gas", P["create3d"], d("deploy(bytes32,bytes)", qsalt, qcode)),
    ]
    # what the chain answers when a step is done: the same form as deploy/docroot/overlord/src/inft.json, read by deploy-core.js
    h32 = lambda x: "0x" + x.lower().replace("0x", "").rjust(64, "0")
    eq = lambda to, sig, expect, *a: {"kind": "equals", "to": to, "data": d(sig, *a), "expect": expect}
    yes = lambda to, sig, *a: {"kind": "word", "to": to, "data": d(sig, *a), "word": 0, "expect": "nonzero"}
    checks = {
        # who holds which right on the registry, all of it: the holder everything, the registrar one, nobody else any
        "registry": {"all": [{"kind": "code", "at": registry}, eq(registry, "roles(uint256,address)", HOLDER_ROLES, "0", holder), eq(registry, "roles(uint256,address)", h32("0x1"), "0", registrar),
                             eq(registry, "roleCount(uint256)", h32(hex(int(HOLDER_ROLES, 16) + 1)), "0")]},
        "registrar": {"all": [{"kind": "code", "at": registrar}, eq(registrar, "REGISTRY()", h32(registry)), eq(registrar, "controller()", h32(deployer)), eq(registrar, "PARENT()", h32(P["ethRegistry"]))]},
        "prices": {"all": [eq(registrar, "prices(uint256)", h32(hex(int(w))), str(i)) for i, w in enumerate(wei)]},
        "payee": eq(registrar, "payee()", h32(P["payee"])),
        "reserve": {"all": [yes(registrar, "reserved(bytes32)", cast("keccak", x)) for x in P["reserved"]]},
        "parent": eq(registry, "getParent()", cast("abi-encode", "f(address,string)", P["ethRegistry"], label)),
        "attach": eq(P["ethRegistry"], "getSubregistry(string)", h32(registry), label),
        "open": yes(registrar, "open()"),
        "lock": yes(registrar, "locked()"),
        "quotes": {"all": [{"kind": "code", "at": quotes}, eq(quotes, "NAMES()", h32(registrar))]},
    }
    more = {"registry": {"at": registry, "returns": h32(registry), "undo": "No. The salt is spent; unattached, it changes nothing"},
            "registrar": {"at": registrar, "undo": "No. The salt is spent; until mindx.eth is attached, its names resolve nowhere",
                          "source": {"artifact": "src/sovereign_names.sol:SovereignNames", "creationHash": cast("keccak", ART["bytecode"]["object"]), "bytes": len(ART["bytecode"]["object"]) // 2 - 1,
                                     "args": args, "initHash": cast("keccak", code), "salt": P["salt"]}},
            "parent": {"undo": "Yes, with the same call, by the mindx.eth holder"},
            "attach": {"undo": "Yes, until the last step: setSubregistry to another registry, by the mindx.eth holder"}, "open": {"undo": "Yes: setOpen(false). Names already minted stay"},
            "lock": {"undo": "No. While mindx.eth stays registered, it can never be given another names registry"},
            "quotes": {"at": quotes, "undo": "No need: it holds no right over any name and mints nothing without a signature of the mindx.eth holder. Unused, it changes nothing",
                       "source": {"artifact": "src/signed_mint.sol:SignedMint", "creationHash": cast("keccak", QART["bytecode"]["object"]), "bytes": len(QART["bytecode"]["object"]) // 2 - 1,
                                  "args": qargs, "initHash": cast("keccak", qcode), "salt": P["quoteSalt"]}}}
    return {"$what": "Written by deploy/publish_mindx.py from deploy/mindx-names.config.json. Do not edit by hand.",
            "parent": parent, "label": label, "node": node, "chainId": 1, "holder": holder, "deployer": deployer, "payee": P["payee"], "ethRegistry": P["ethRegistry"],
            "create3d": P["create3d"], "create3dCodeHash": P["create3dCodeHash"], "registry": registry, "registrar": registrar, "signedMint": quotes,
            "termSeconds": P["termSeconds"], "pricesEth": P["pricesEth"], "reserved": P["reserved"], "contract": "SovereignNames (ens/contracts/src/sovereign_names.sol)", "holderRoles": HOLDER_ROLES, "sovereignFeeEth": P["sovereignFeeEth"],
            "name": "Ethereum", "rpc": "https://ethereum-rpc.publicnode.com", "explorer": "https://etherscan.io", "coin": "ETH",
            "steps": [{"id": i, "n": n + 1, "what": w, "to": t, "data": x, "value": "0x0", "signer": "owner", "from": holder if i in ("parent", "attach", "lock") else deployer, "gas": P["gas"][i], "check": checks[i],
                       "undo": "Yes, with the same call, by mindx.eth", **more.get(i, {})} for n, (i, w, t, x) in enumerate(steps)]}


def agent_side() -> dict:
    """Where a new name's agent is minted: Base once wire_site.py has written it into www/chains.json, the testnet until then."""
    c = json.loads((ROOT / "www/chains.json").read_text())["inft"]
    cid = "8453" if "8453" in c else "296"
    e = c[cid]
    return {"chainId": int(cid), "network": e["network"], "rpc": e["rpc"], "explorer": e["explorer"], "inft": e["iNFT_7857"],
            "evolution": e["iNFTEvolution"], "dnft": e["dNFTEvolution"], "thot": e.get("THOT_v3") or e["THOT_v1"]}


def choose(args: list) -> None:
    """Puts a ground salt in the config. Refused once the contract it moves is on the chain."""
    path = ROOT / "deploy/mindx-names.config.json"
    text, now = path.read_text(), json.loads((ROOT / "deploy/mindx-names.json").read_text())
    for flag, key, at, shape in (("--salt", "salt", "registrar", r"[a-z0-9.]{3,64}"), ("--registry-version", "registrySaltVersion", "registry", r"[0-9]{1,18}")):
        if flag not in args:
            continue
        v = args[args.index(flag) + 1] if args.index(flag) + 1 < len(args) else ""
        if not re.fullmatch(shape, v):
            raise SystemExit(f"{flag}: {v or 'nothing'} is not a usable salt")
        if any(cast("code", "--rpc-url", RPC, now[x]) != "0x" for x in ("registry", "registrar")):
            raise SystemExit("A contract of this plan is already on Ethereum: its addresses are final.")
        P[key] = v if key == "salt" else int(v)
        text, n = re.subn(rf'("{key}": )[^,\n]+', lambda m: m[1] + json.dumps(P[key]), text)
        if n != 1:
            raise SystemExit(f"{key} was not found in the config")
    path.write_text(text)


def main() -> int:
    moved = [x for x in ("--salt", "--registry-version") if x in sys.argv]
    if moved:
        choose(sys.argv)
    out, text = ROOT / "deploy/mindx-names.json", json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        return 0 if out.exists() and {k: v for k, v in json.loads(out.read_text()).items() if k != "receipts"} == json.loads(text) else 1
    j = json.loads(text)
    # the transactions already signed are a record kept in the file itself: a rebuild carries them over
    if out.exists() and "receipts" in (old := json.loads(out.read_text())):
        j["receipts"] = old["receipts"]
        text = json.dumps(j, indent=1, ensure_ascii=False) + "\n"
    out.write_text(text)
    (ROOT / "deploy/docroot/overlord/src/mindx.json").write_text(text)
    www = ROOT / "www/mindx-names.json"
    if www.parent.is_dir():
        pub = {"$what": "Where yourname.mindx.eth is minted, and what each step of the agent workflow reads. Written by deploy/publish_mindx.py. The addresses are fixed beforehand; the page reads the chain and opens when the contracts are there and open.",
               "parent": j["parent"], "chainId": 1, "network": "Ethereum", "rpc": "https://ethereum-rpc.publicnode.com", "explorer": "https://etherscan.io",
               "ensApp": "https://app.ens.domains/", "universalResolver": E["universalResolver"], "ethRegistry": j["ethRegistry"], "registry": j["registry"], "registrar": j["registrar"],
               "agent": agent_side()}
        www.write_text(json.dumps(pub, indent=1, ensure_ascii=False) + "\n")
    sm = ROOT / "www/main/signed-mint.json"   # the signing tool and the client page: they stay shut until there is code at this address
    if sm.exists():
        sm.write_text(re.sub(r'("gate": )(null|"0x[0-9a-fA-F]{40}")', lambda m: m[1] + json.dumps(j["signedMint"]), sm.read_text()))
    if moved:
        req = ROOT / "agent/mindx-requests.json"
        req.write_text(re.sub(r'("registry": ")0x[0-9a-fA-F]{40}', lambda m: m[1] + j["registry"], req.read_text()))
        print("The addresses moved. Still to do: HOME in agent/test/mindx-names.test.ts; the addresses in deploy/OVERLORD_HANDOFF.md, deploy/handoff.json\n"
              "and parsec-wallet src/lib/ens/config.ts (then ens/subminter); python3 deploy/publish_source.py; ens/test/rehearse-mindx-mainnet.sh;\n"
              "then the page uploads and the sign-in server.")
    print(f"registry  {j['registry']}\nregistrar {j['registrar']}\nsteps     {len(j['steps'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
