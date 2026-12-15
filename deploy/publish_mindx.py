#!/usr/bin/env python3
"""publish_mindx.py: the steps that open yourname.mindx.eth, from deploy/mindx-names.config.json.

  python3 deploy/publish_mindx.py          # writes deploy/mindx-names.json, the gated copy and www/mindx-names.json
  python3 deploy/publish_mindx.py --check  # exits 1 when deploy/mindx-names.json is not what the config gives

Both contracts get addresses known beforehand: the registry from UserRegistryFactory (holder and salt), the registrar
from the Create3d factory (holder and salt). So the public page carries them now and opens by itself when the holder has
signed. Reads the chain through cast (MAINNET_RPC); sends nothing."""
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RPC = os.environ.get("MAINNET_RPC", "https://ethereum-rpc.publicnode.com")
P = json.loads((ROOT / "deploy/mindx-names.config.json").read_text())
E = json.loads((ROOT / "ens/config/mainnet.json").read_text())
ART = json.loads((ROOT / "ens/contracts/out/agent_names_v2.sol/AgentNamesV2.json").read_text())
# Roles (docs.ens.domains/ensv2/permissioned-registry). The same constants as AgentNamesV2.PARENT_POWERS and NOBODY.
PARENT_POWERS = (1 << 12) | (1 << 20) | (1 << 24)
NOBODY = (PARENT_POWERS << 128) | ((1 << 28) << 128) | (1 << 124) | ((1 << 124) << 128)
SUBREGISTRY = (1 << 20) | ((1 << 20) << 128)
ALL = "0x" + "1" * 64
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
    label, holder, parent = P["label"], P["holder"], P["label"] + ".eth"
    node = cast("namehash", parent)
    reg_salt = cast("keccak", cast("abi-encode", "f(bytes32,bytes32,uint256)", cast("keccak", "UserRegistry"), node, str(P["registrySaltVersion"])))
    registry = predict(E["userRegistryFactory"], holder, reg_salt)
    salt = cast("keccak", P["salt"])
    registrar = call(P["create3d"], "addressOf(address,bytes32)(address)", holder, salt)
    dns = "0x" + "".join(f"{len(x):02x}{x.encode().hex()}" for x in parent.split(".")) + "00"
    args = cast("abi-encode", "c(address,address,address,bytes,uint64,address)", registry, E["verifiableFactory"], E["permissionedResolverImpl"], dns, str(P["termSeconds"]), holder)
    code = ART["bytecode"]["object"] + args[2:]
    wei = [cast("to-wei", x) for x in P["pricesEth"]]
    d = lambda sig, *a: cast("calldata", sig, *a)
    steps = [
        ("registry", "create mindx.eth's own name registry (ENS's UserRegistry, every role to the holder)", E["userRegistryFactory"],
         d("deployProxy(address,uint256,bytes)", E["userRegistryImpl"], str(int(reg_salt, 16)), d("initialize((address,uint256)[])", f"[({holder},{ALL})]"))),
        ("registrar", "place the registrar AgentNames through the Create3d factory", P["create3d"], d("deploy(bytes32,bytes)", salt, code)),
        ("prices", "set the nine prices", registrar, d("setPrices(uint256[9])", "[" + ",".join(wei) + "]")),
        ("payee", "set who is paid", registrar, d("setPayee(address)", P["payee"])),
        ("reserve", "reserve the labels that are not for sale", registrar, d("reserve(string[],bool)", "[" + ",".join(P["reserved"]) + "]", "true")),
        ("grant", "let the registrar register names in the registry, and nothing else", registry, d("grantRootRoles(uint256,address)", "1", registrar)),
        ("parent", "tell the registry its name is mindx.eth", registry, d("setParent(address,string)", P["ethRegistry"], label)),
        ("attach", "attach the registry to mindx.eth", P["ethRegistry"], d("setSubregistry(uint256,address)", str(int(cast("keccak", label), 16)), registry)),
        ("open", "open minting", registrar, d("setOpen(bool)", "true")),
        # Optional, for exclusive names (ens/MINDX_NAMES.md, "Exclusive names"). Each is one-way where it says so.
        ("powers", "optional: give the registrar the parent powers (change or remove a normal name)", registry,
         d("grantRootRoles(uint256,address)", str(PARENT_POWERS), registrar)),
        ("guard", "optional, permanent: give up the parent powers and the right to upgrade the registry, so exclusive names cannot be overridden", registry,
         d("revokeRootRoles(uint256,address)", str(PARENT_POWERS | NOBODY), holder)),
        ("exclusive", "optional: set the extra fee for an exclusive name", registrar, d("setExclusiveFee(uint256)", cast("to-wei", P["exclusiveFeeEth"]))),
        ("lock", "optional, permanent: give up detaching mindx.eth's registry, so no name under it can be cut off", P["ethRegistry"],
         d("revokeRoles(uint256,uint256,address)", str(int(cast("keccak", label), 16)), str(SUBREGISTRY), holder)),
    ]
    return {"$what": "Written by deploy/publish_mindx.py from deploy/mindx-names.config.json. Do not edit by hand.",
            "parent": parent, "label": label, "node": node, "chainId": 1, "holder": holder, "payee": P["payee"], "ethRegistry": P["ethRegistry"],
            "create3d": P["create3d"], "create3dCodeHash": P["create3dCodeHash"], "registry": registry, "registrar": registrar,
            "termSeconds": P["termSeconds"], "pricesEth": P["pricesEth"], "reserved": P["reserved"], "contract": "AgentNamesV2 (ens/contracts/src/agent_names_v2.sol)", "exclusiveFeeEth": P["exclusiveFeeEth"], "optionalFrom": "powers",
            "steps": [{"id": i, "what": w, "to": t, "data": x, **({"optional": True} if w.startswith("optional") else {})} for i, w, t, x in steps]}


def main() -> int:
    out, text = ROOT / "deploy/mindx-names.json", json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        return 0 if out.exists() and out.read_text() == text else 1
    j = json.loads(text)
    out.write_text(text)
    (ROOT / "deploy/docroot/overlord/src/mindx.json").write_text(text)
    www = ROOT / "www/mindx-names.json"
    if www.parent.is_dir():
        pub = {"$what": "Where yourname.mindx.eth is minted, and what each step of the agent workflow reads. Written by deploy/publish_mindx.py. The addresses are fixed beforehand; the page reads the chain and opens when the contracts are there and open.",
               "parent": j["parent"], "chainId": 1, "network": "Ethereum", "rpc": "https://ethereum-rpc.publicnode.com", "explorer": "https://etherscan.io",
               "ensApp": "https://app.ens.domains/", "universalResolver": E["universalResolver"], "ethRegistry": j["ethRegistry"], "registry": j["registry"], "registrar": j["registrar"],
               # iNFT4 v4.4.0 on Ethereum: the vanity addresses of deploy/OVERLORD_HANDOFF.md section 3, signed by bankon.eth. Until they have
               # code the tab says "not on Ethereum yet"; it never falls back to the Hedera testnet copies (testnet/minters/README.md).
               "agent": {"chainId": 1, "network": "Ethereum", "rpc": "https://ethereum-rpc.publicnode.com", "explorer": "https://etherscan.io", "suite": "iNFT4 v4.4.0",
                         "inft": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88", "evolution": "0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6", "dnft": "0xd7857C2F393FE0cD100879e115C52F9997b30EAC",
                         "thot": "0x88877Da0d977536504375DC79c9b36b3465ab888",
                         # ERC-8004 IdentityRegistry on Ethereum (name() "AgentIdentity"), and the same address as an ERC-7930 interoperable
                         # address for ENSIP-25: version 0001, EVM 0000, chain reference length 01, chain 01, address length 14, address
                         "identity": "0x8004A818BFB912233c491871b3d84c89A494BD9e", "identity7930": "0x000100000101148004a818bfb912233c491871b3d84c89a494bd9e"}}
        www.write_text(json.dumps(pub, indent=1, ensure_ascii=False) + "\n")
    print(f"registry  {j['registry']}\nregistrar {j['registrar']}\nsteps     {len(j['steps'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
