#!/usr/bin/env python3
"""publish_inft.py: write the list of transactions the OVERLORD deployer signs to place the iNFT4 suite and the
BANKON PYTHAI and MASTERMIND (MIND) tokens on live chains, and SCIEN·TIFIC on the chains it has not reached yet.

  python3 deploy/publish_inft.py     ->  deploy/docroot/overlord/src/inft.json

The suite's transactions are the ones contracts/inft4/script/DeployINFT4.s.sol broadcast on local copies of the live
chains, run as bankon.eth (contracts/inft4/deployments/mainnet-rehearsal/<chain>.json, written by
contracts/inft4/script/rehearse-suite.sh). After them come the steps the run leaves to the OVERLORD: the canonical
mints, then the grant that lets the Agency mint (audit N-3: in that order). Each token is one transaction, built here
from the compiled contract.

Source proof: every deployment's bytes are compared with a build of the source in this tree, made now. A list is
not written if one of them differs. Each step that deploys records the artifact, the keccak of its creation bytes
and its constructor arguments, so the page and the pre-flight can show the same proof.

CHAINS="8453 1" limits the suite's chains; OUT=<file> writes elsewhere (the rehearsal does both).
Needs `cast` and `forge` (Foundry). Reads no chain; writes files only."""
import json, os, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
N4 = ROOT / "contracts/inft4"; TK = ROOT / "contracts/bankon-pythai"; MK = ROOT / "contracts/mastermind-token"; SK = ROOT / "contracts/scientific"; RUNS = N4 / "deployments/mainnet-rehearsal"
cfg = json.loads((N4 / "config/mainnet.json").read_text())
tok = json.loads((TK / "config/mainnet.json").read_text())
mind = json.loads((MK / "config/mainnet.json").read_text())
scien = json.loads((SK / "config/mainnet.json").read_text())
measured = json.loads((RUNS / "measured.json").read_text()) if (RUNS / "measured.json").exists() else {"chains": {}}
OV, CREATE3D = cfg["overlord"], cfg["factory"]
NICK = "0x4e59b44847b379578588920cA78FbF26c0B4956C"
ZERO32 = "0x" + "00" * 32


def sh(*a, cwd=None):
    return subprocess.run(a, capture_output=True, text=True, check=True, cwd=cwd).stdout.strip()


def keccak(x):
    return sh("cast", "keccak", x)


def data(sig, *args):
    return sh("cast", "calldata", sig, *[str(x) for x in args])


def address_of(salt):  # Create3d.addressOf, computed here: no chain is read
    ns = keccak("0x" + OV[2:] + salt[2:])
    proxy = "0x" + keccak("0xff" + CREATE3D[2:] + ns[2:] + keccak("0x67363d3d37363d34f03d5260086018f3")[2:])[26:]
    return sh("cast", "to-check-sum-address", "0x" + keccak("0xd694" + proxy[2:] + "01")[26:])


def creation(root, artifact):
    f, name = artifact.split(":")
    return json.loads((root / "out" / Path(f).name / f"{name}.json").read_text())["bytecode"]["object"]


c3 = json.loads((ROOT / "contracts/artifacts/create3d/Create3d.json").read_text())["bytecode"]
ARTIFACT = {"iNFT_7857": "src/iNFT_7857.sol:iNFT_7857", "THOT_v3": "src/THOT_v3.sol:THOT_v3", "Agency": "src/Agency.sol:Agency",
            "ERC6551Registry": "src/ERC6551Registry.sol:ERC6551Registry", "iNFTAccount": "src/iNFTAccount.sol:iNFTAccount",
            "iNFTEvolution": "src/iNFTEvolution.sol:iNFTEvolution", "dNFTEvolution": "src/dNFTEvolution.sol:dNFTEvolution",
            "iNFTAttributes": "src/iNFTAttributes.sol:iNFTAttributes", "THlNK": "src/THlNK.sol:THlNK",
            "THOTCommitmentRegistry": "src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol:THOTCommitmentRegistry"}
SAYS = {"iNFT_7857": "the iNFT (ERC-7857)", "THOT_v3": "THOT v3, the reference for data", "Agency": "the Agency, which cannot mint yet",
        "ERC6551Registry": "the token-account registry (ERC-6551)", "iNFTAccount": "the token-account implementation",
        "iNFTEvolution": "the evolution companion", "dNFTEvolution": "the dNFT evolution companion",
        "iNFTAttributes": "the attributes companion", "THlNK": "THlNK, collections of linked THOTs", "THOTCommitmentRegistry": "the THOT commitment registry"}
sh("forge", "build", "--skip", "test", cwd=N4); sh("forge", "build", cwd=TK); sh("forge", "build", cwd=MK); sh("forge", "build", cwd=SK)
SALT = {keccak(label): name for name, label in cfg["salts"].items() if label}
ADDR = {name: address_of(keccak(label)) for name, label in cfg["salts"].items() if label}
WHO = {a.lower(): n for n, a in ADDR.items()}; WHO[OV.lower()] = "bankon.eth"; WHO[cfg["oracle"].lower()] = "the kairos-oracle"
ROLES = {keccak(r): r for r in ("MINTER_ROLE", "ORACLE_ROLE", "PAUSER_ROLE", "TREASURER_ROLE", "AGENCY_ADMIN_ROLE", "PILLAR_ROLE", "CENSURA_ROLE")}
ROLES[ZERO32] = "DEFAULT_ADMIN_ROLE"


def create3d_step(add, gas):
    add(id="create3d", what="Place the Create3d factory (once per chain, by anyone)", to=NICK, signer="anyone",
        data="0x" + keccak("deltaverse.create3d.v1")[2:] + c3[2:], gas=gas or 420_000,
        undo="No. It is the same factory at the same address on every chain; it holds nothing and has no owner",
        check={"kind": "code", "at": CREATE3D})


def stepper(steps, gas_of):
    def add(**s):
        s["gas"] = gas_of.get(s["id"], s["gas"])
        s["n"] = len(steps) + 1; s.setdefault("value", "0x0"); s.setdefault("signer", "owner"); steps.append(s)
    return add


out = {"$what": "Written by deploy/publish_inft.py. Do not edit by hand. Each chain's steps, in order: the exact transactions "
                "rehearsed on local copies of the live chains on " + str(measured.get("date")) + ", then the canonical mints "
                "and the grant that opens the Agency. Operator-only.",
       "deployer": OV, "factory": CREATE3D, "factoryCodeHash": cfg["factoryCodeHash"], "oracle": cfg["oracle"],
       "measured": measured, "chains": [], "token": None, "mind": None, "scien": None,
       "create2": NICK, "create2CodeHash": "0x2fa86add0aed31f33a762c9d88e807c475bd51d0f52bd0955754b2608f7e4989"}

for cid in (os.environ.get("CHAINS") or " ".join(map(str, cfg["order"]))).split():
    run = json.loads((RUNS / f"{cid}.json").read_text()); ch = cfg["chains"][cid]; m = measured["chains"].get(cid, {})
    steps = []; add = stepper(steps, m.get("steps", {})); L = cfg["launch"][cid]
    create3d_step(add, m.get("create3dGas"))
    for t, r in zip(run["transactions"], run["receipts"]):
        x = t["transaction"]; d = x.get("input") or x.get("data"); gas = int(r["gasUsed"], 16); f = t.get("function") or ""
        assert int(x.get("value", "0x0"), 16) == 0 and x["from"].lower() == OV.lower(), f
        to = sh("cast", "to-check-sum-address", x["to"]); target = WHO.get(to.lower(), to)
        if f.startswith("deploy("):
            salt = "0x" + d[10:74]; k = SALT[salt]; code = "0x" + d[10 + 64 * 3:10 + 64 * 3 + 2 * int(d[10 + 128:10 + 192], 16)]
            built = creation(N4, ARTIFACT[k])
            if not code.startswith(built):
                raise SystemExit(f"source proof failed on chain {cid}: {k} as rehearsed is not what this tree builds. Run the rehearsal again.")
            add(id="deploy-" + k, what=f"Deploy {SAYS[k]}", to=to, data=d, gas=gas, at=ADDR[k],
                undo="No. The salt is spent on this chain",
                check={"kind": "code", "at": ADDR[k]},
                source={"artifact": ARTIFACT[k], "creationHash": keccak(built), "bytes": len(built) // 2 - 1, "args": "0x" + code[len(built):],
                        "initHash": keccak(code), "salt": cfg["salts"][k]})
        elif f.startswith("grantRole("):
            role, who = "0x" + d[10:74], sh("cast", "to-check-sum-address", "0x" + d[98:138])
            add(id=f"grant-{ROLES[role]}-{target}-{WHO.get(who.lower(), who[:8])}".lower(), to=to, data=d, gas=gas,
                what=f"On {target}: grant {ROLES[role]} to {WHO.get(who.lower(), who)}", undo="Yes: revokeRole, by the admin",
                check={"kind": "word", "to": to, "data": data("hasRole(bytes32,address)", role, who), "word": 0, "expect": "nonzero"})
        elif f.startswith("setCommitmentRegistry("):
            add(id="set-commitment-registry", what="Point the iNFT at the THOT commitment registry", to=to, data=d, gas=gas,
                undo="Yes, with the same call, by the admin",
                check={"kind": "equals", "to": to, "data": data("commitmentRegistry()"), "expect": "0x" + d[10:74]})
        elif f.startswith("setTreasury("):
            add(id="set-treasury", what="Name the treasury the clone fee goes to: bankon.eth", to=to, data=d, gas=gas,
                undo="Yes, with the same call, by the admin",
                check={"kind": "equals", "to": to, "data": data("treasury()"), "expect": "0x" + d[10:74]})
        else:
            raise SystemExit(f"chain {cid}: the run sent {f or d[:10]} to {target}, which this publisher has no words for. Add them; nothing is written.")
    for i, root in enumerate(cfg["canonicalRoots"]):
        add(id="mint-" + root["label"], to=ADDR["iNFT_7857"], gas=330_000,
            what=f"Mint canonical token {i + 1}, {root['label']}, to bankon.eth (open, transferable), before the Agency can mint",
            data=data("mintOpenAgent(address,bytes32,string,bytes32,uint256,uint8,string)", OV, root["contentRoot"], root["storageURI"], ZERO32,
                      cfg["canonicalDimensions"], 1, ""),
            undo="No. A content root is minted once, and stays used even if the token is burned",
            check={"kind": "word", "to": ADDR["iNFT_7857"], "data": data("isRootUsed(bytes32)", root["contentRoot"]), "word": 0, "expect": "nonzero"})
    minter = keccak("MINTER_ROLE")
    add(id="open-agency", what=f"Open the Agency: grant it MINTER_ROLE on the iNFT. From here anyone can buy an agency, up to "
        f"{L['agenciesPerDay']} a day and {L['seatCap']} agents each", to=ADDR["iNFT_7857"], gas=60_000,
        data=data("grantRole(bytes32,address)", minter, ADDR["Agency"]), undo="Yes: revokeRole, by the admin. The Agency can also be paused",
        check={"kind": "word", "to": ADDR["iNFT_7857"], "data": data("hasRole(bytes32,address)", minter, ADDR["Agency"]), "word": 0, "expect": "nonzero"})
    out["chains"].append({"chainId": int(cid), "name": ch["name"], "rpc": ch["rpc"], "explorer": ch["explorer"], "coin": ch["coin"],
                          "evmDecimals": ch["evmDecimals"], "verify": ch["verify"], "addresses": ADDR, "launch": L, "steps": steps,
                          "gasTotal": sum(s["gas"] for s in steps)})

# The tokens: one deployment each, on the chains their config names (Ethereum only; the same address elsewhere would be
# a second supply: contracts/bankon-pythai/AUDIT.md R-5). Each is its own list on the deployer page.
def token_list(key, root, conf, artifact, name, args, gas, what):
    built = creation(root, artifact); salt = keccak(conf["salt"]); at = address_of(salt); tchains = []
    if conf.get("address") and conf["address"] != at:
        raise SystemExit(f"{name}: the salt {conf['salt']} gives {at}, and its config says {conf['address']}. Nothing is written.")
    for cid in map(str, conf["chains"]):
        ch = cfg["chains"][cid]; steps = []; add = stepper(steps, measured.get(key, {}).get(cid, {}))
        create3d_step(add, measured["chains"].get(cid, {}).get("create3dGas"))
        add(id="deploy-" + key, what=what, to=CREATE3D,
            data=data("deploy(bytes32,bytes)", salt, built + args), gas=gas, at=at, undo="No. The salt is spent on this chain, and the supply is fixed",
            check={"kind": "code", "at": at},
            source={"artifact": artifact, "creationHash": keccak(built), "bytes": len(built) // 2 - 1, "args": "0x" + args,
                    "initHash": keccak(built + args), "salt": conf["salt"]})
        tchains.append({"chainId": int(cid), "name": ch["name"], "rpc": ch["rpc"], "explorer": ch["explorer"], "coin": ch["coin"],
                        "evmDecimals": ch["evmDecimals"], "verify": ch["verify"], "addresses": {name: at}, "steps": steps,
                        "gasTotal": sum(s["gas"] for s in steps)})
    return at, tchains


if tok.get("salt") and not os.environ.get("CHAINS"):
    at, tchains = token_list("token", TK, tok, "src/BankonPythai.sol:BankonPythai", "BankonPythai", sh("cast", "abi-encode", "c(address)", OV)[2:], 2_300_000,
                             "Deploy BANKON PYTHAI: the whole supply, 111,111.111111111111111111, is minted to bankon.eth")
    out["token"] = {"name": "BANKON", "symbol": "PYTHAI", "address": at, "chains": tchains}
if mind.get("salt") and not os.environ.get("CHAINS"):
    at, tchains = token_list("mind", MK, mind, "src/mastermind.sol:MasterMind", "MasterMind", sh("cast", "abi-encode", "c(address,address)", OV, mind["agentNFT"])[2:], 2_500_000,
                             "Deploy MASTERMIND (MASTER, symbol MIND): the whole supply, 221,200,200, is minted to bankon.eth, which controls it")
    out["mind"] = {"name": "MASTER", "symbol": "MIND", "address": at, "chains": tchains}

# SCIEN·TIFIC: the creation call already signed on four chains, sent unchanged to the next ones. It goes through the
# CREATE2 proxy, not Create3d, so one different byte is another address: the call must be the live one, whole.
if not os.environ.get("CHAINS"):
    built = creation(SK, "Scientific.sol:Scientific"); args = sh("cast", "abi-encode", "c(address)", OV)[2:]; salt = keccak(scien["salt"])
    call = "0x" + salt[2:] + built[2:] + args
    at = sh("cast", "to-check-sum-address", "0x" + keccak("0xff" + NICK[2:] + salt[2:] + keccak(built + args)[2:])[26:])
    if keccak(call) != scien["liveCallHash"] or at != scien["address"]:
        raise SystemExit("SCIEN·TIFIC: this build is not the call that is live on Ethereum. Nothing is written.")
    out["scien"] = {"name": "SCIEN", "symbol": "TIFIC", "address": at, "live": scien["live"], "chains": []}
    for cid in map(str, scien["order"]):
        ch = scien["chains"][cid]; steps = []; add = stepper(steps, {})  # gas: each network's own estimate, in the config
        add(id="deploy-scien", to=NICK, data=call, gas=ch["gas"], at=at, undo="No. The address is spent on this chain, and the supply is fixed",
            what=("Rehearsal with test coins: " if ch.get("testnet") else "") + "Deploy SCIEN·TIFIC: the call already live on Ethereum, unchanged. This chain's own supply, 2^256-1 units, is minted to bankon.eth",
            check={"kind": "code", "at": at},
            source={"via": "create2", "artifact": "Scientific.sol:Scientific", "creationHash": keccak(built), "bytes": len(built) // 2 - 1, "args": "0x" + args,
                    "initHash": keccak(built + args), "salt": scien["salt"]})
        out["scien"]["chains"].append({"chainId": int(cid), **{k: ch[k] for k in ("name", "rpc", "explorer", "coin", "evmDecimals", "verify")},
                                       "addresses": {"Scientific": at}, "steps": steps, "gasTotal": sum(s["gas"] for s in steps)})

dst = Path(os.environ["OUT"]).resolve() if os.environ.get("OUT") else ROOT / "deploy/docroot/overlord/src/inft.json"
dst.write_text(json.dumps(out, indent=1) + "\n")
for c in out["chains"]:
    print(f"{c['name']}: {len(c['steps'])} steps, {c['gasTotal']:,} gas, iNFT {c['addresses']['iNFT_7857']}")
if out["token"]:
    print(f"BANKON PYTHAI at {out['token']['address']} on {', '.join(c['name'] for c in out['token']['chains'])}")
if out["mind"]:
    print(f"MASTERMIND (MIND) at {out['mind']['address']} on {', '.join(c['name'] for c in out['mind']['chains'])}")
if out["scien"]:
    print(f"SCIEN·TIFIC at {out['scien']['address']}, next: {', '.join(c['name'] for c in out['scien']['chains'])}")
print("wrote", dst, dst.stat().st_size, "bytes; source proof held for every deployment")
