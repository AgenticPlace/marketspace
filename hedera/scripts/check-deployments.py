#!/usr/bin/env python3
"""check-deployments: read hedera/deployments/*.json and compare every statement in them with Hedera testnet.

  python3 -I hedera/scripts/check-deployments.py            # all checks
  python3 -I hedera/scripts/check-deployments.py --quick    # skip the per-transaction pass (about 60 requests)
  python3 -I hedera/scripts/check-deployments.py --deployments DIR   # check another copy of the three receipts

Read-only. It sends GET requests to the mirror node and to Sourcify, and eth_call through the JSON-RPC relay (with
`cast call`). It loads no key, reads nothing under bankon-vault/, signs nothing and writes no file. The agent's address
comes from the receipts themselves.

What is compared:
  296.json             each contract's Hedera id and EVM address (mirror node /contracts/{id}), Create3d's code hash
                       against hedera/agentdeploy.json, the roles (bankon.eth is admin, the deployer holds none, Agency
                       may mint), each recorded Sourcify status, and each transaction: result SUCCESS, the gas used,
                       the callee, the sender and the Hedera transaction id (mirror node /contracts/results/{hash}),
                       and the HBAR that left the agent across the suite against the recorded cost.
  296-erc8004.json     the registry has code, ownerOf(agentId) and getAgentWallet(agentId) are the agent, both transactions.
  296-agent-inft.json  ownerOf(tokenId) is the agent, the token-bound account is the one the registry computes, it has code
                       and names (296, iNFT_7857, tokenId), the bound ERC-8004 agentId, all four transactions.
  the agent's account  its Hedera id, key type and balance against the floor in hedera/agentdeploy.json.
  testnet/proof.json   every contract address and transaction id above is listed there.

Exit status 0 when nothing differs, 1 otherwise. A check that could not be made (the service did not answer) counts as
a failure and says so.
"""
import json, subprocess, sys, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEP = ROOT / "hedera" / "deployments"
CFG = json.loads((ROOT / "hedera" / "agentdeploy.json").read_text())
MIRROR, RPC, SOURCIFY = CFG["mirror"], CFG["rpc"], CFG["sourcify"]
UA = {"User-Agent": "agenticplace-check-deployments"}
ZERO32 = "0x" + "0" * 64
passed, failed = 0, []


def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504):
                return e.code, {}
        except (urllib.error.URLError, TimeoutError, ValueError):
            pass
        time.sleep(2 * (i + 1))
    return 0, {}


def call(to, sig, *args):
    for i in range(3):
        p = subprocess.run(["cast", "call", to, sig, *args, "--rpc-url", RPC], capture_output=True, text=True)
        if p.returncode == 0:
            return p.stdout.strip()
        time.sleep(2 * (i + 1))
    return f"<no answer: {(p.stderr or p.stdout).strip()[-120:]}>"


def keccak(data):
    return subprocess.run(["cast", "keccak", data], capture_output=True, text=True).stdout.strip()


def check(name, got, want):
    global passed
    same = str(got).lower() == str(want).lower()
    if same:
        passed += 1
    else:
        failed.append(name)
    print(f"{'ok  ' if same else 'FAIL'} {name}" + ("" if same else f"\n       recorded {want}\n       on chain {got}"))
    return same


def long_zero(account_id):
    return "0x" + format(int(account_id.split(".")[2]), "040x")


def check_tx(label, t, sender_id, to=None, gas=None):
    """One relayed EVM transaction, on one line: the mirror node's contract result, then the Hedera transaction at that
    timestamp. Returns the tinybars that left the sender in it (gas paid to the relay's account plus any value sent)."""
    global passed
    st, c = get(f"{MIRROR}/contracts/results/{t['evmHash']}")
    if st != 200:
        check(f"{label}: {t['evmHash'][:12]} is on the mirror node", f"HTTP {st}", "HTTP 200")
        return 0
    st, x = get(f"{MIRROR}/transactions?timestamp={c.get('timestamp')}")
    tx = (x.get("transactions") or [{}])[0]
    tid = None
    if tx.get("transaction_id"):
        acct, s, n = tx["transaction_id"].split("-")
        tid = f"{acct}@{s}.{n}"
    diffs = [(what, got, want) for what, got, want in [
        ("result", c.get("result"), "SUCCESS"),
        ("sender", c.get("from"), long_zero(sender_id)),
        ("callee", c.get("to") if to else None, to),
        ("gas used", c.get("gas_used") if gas is not None else None, None if gas is None else int(gas)),
        ("Hedera transaction id", tid, t["hederaTxId"]),
    ] if str(got).lower() != str(want).lower()]
    out = -sum(m["amount"] for m in tx.get("transfers", []) if m["account"] == sender_id)
    if diffs:
        failed.append(label)
        print(f"FAIL {label}" + "".join(f"\n       {what}: recorded {want}, on chain {got}" for what, got, want in diffs))
    else:
        passed += 1
        print(f"ok   {label}: SUCCESS, {c.get('gas_used'):,} gas, {out / 1e8:.4f} HBAR, {tid}")
    return out


def main():
    global DEP
    args = sys.argv[1:]
    quick = "--quick" in args
    if "--deployments" in args:  # another copy of the three receipts, to show that a wrong statement is caught
        DEP = Path(args[args.index("--deployments") + 1])
    suite = json.loads((DEP / "296.json").read_text())
    ident = json.loads((DEP / "296-erc8004.json").read_text())
    mint = json.loads((DEP / "296-agent-inft.json").read_text())
    proof = json.loads((ROOT / "testnet" / "proof.json").read_text())
    agent, overlord = suite["deployer"], suite["overlord"]

    st, j = get(f"{MIRROR}/network/exchangerate")
    cid = subprocess.run(["cast", "chain-id", "--rpc-url", RPC], capture_output=True, text=True).stdout.strip()
    if not check("the relay answers as Hedera testnet (chain id)", cid, suite["chainId"]) or st != 200:
        sys.exit("check-deployments: the relay or the mirror node did not answer; nothing was compared")

    print("\n== the agent's account")
    st, a = get(f"{MIRROR}/accounts/{agent}?transactions=false")
    agent_id = a.get("account")
    check("mirror node knows the deployer's EVM address", st, 200)
    check("its key is ECDSA (secp256k1), so the relay accepts it", (a.get("key") or {}).get("_type"), "ECDSA_SECP256K1")
    check("the three receipts name the same agent", {ident["evm"].lower(), mint["agent"].lower()}, {agent.lower()})
    hbar = (a.get("balance") or {}).get("balance", 0) / 1e8
    floor = CFG["limits"]["balanceFloorHbar"]
    print(f"     account {agent_id}; balance {hbar:,.4f} HBAR; agentdeploy floor {floor} HBAR; headroom {hbar - floor:,.4f} HBAR")
    check("the balance is above the agentdeploy floor", hbar > floor, True)

    print("\n== 296.json: contracts")
    addr = {"Create3d": suite["create3dFactory"], **{k: suite[k] for k in ("iNFT_7857", "THOT_v1", "Agency", "ERC6551Registry", "iNFTAccount")}}
    runtime = {}
    for name, hid in suite["hederaContractIds"].items():
        st, c = get(f"{MIRROR}/contracts/{hid}")
        check(f"{name} {hid} has EVM address {addr[name][:10]}…", c.get("evm_address"), addr[name])
        runtime[name] = c.get("runtime_bytecode") or "0x"
        check(f"{name} has runtime code", len(runtime[name]) > 2, True)
    check("Create3d code hash equals hedera/agentdeploy.json", keccak(runtime["Create3d"]), CFG["create3d"]["codehash"])
    check("iNFT_7857 runtime hash equals the receipt", keccak(runtime["iNFT_7857"]), suite["iNFT_runtimeHash"])
    check("Create3d address equals hedera/agentdeploy.json", suite["create3dFactory"], CFG["create3d"]["address"])

    print("\n== 296.json: roles")
    for name in ("iNFT_7857", "THOT_v1", "Agency"):
        check(f"{name}: bankon.eth holds DEFAULT_ADMIN_ROLE", call(addr[name], "hasRole(bytes32,address)(bool)", ZERO32, overlord), "true")
        check(f"{name}: the deployer does not", call(addr[name], "hasRole(bytes32,address)(bool)", ZERO32, agent), "false")
    minter = call(addr["iNFT_7857"], "MINTER_ROLE()(bytes32)")
    check("iNFT_7857: Agency holds MINTER_ROLE", call(addr["iNFT_7857"], "hasRole(bytes32,address)(bool)", minter, addr["Agency"]), "true")
    check("iNFT_7857: the deployer does not", call(addr["iNFT_7857"], "hasRole(bytes32,address)(bool)", minter, agent), "false")
    check("Agency points at iNFT_7857", call(addr["Agency"], "inft()(address)"), addr["iNFT_7857"])

    print("\n== 296.json: Sourcify")
    for v in suite["verify"]:
        st, s = get(f"{SOURCIFY}/v2/contract/296/{v['address']}")
        check(f"{v['contract'].split(':')[1]}: {v['sourcify']}", s.get("match"), v["sourcify"])

    print("\n== 296-erc8004.json")
    reg, aid = ident["registry"], ident["agentId"]
    check("ownerOf(agentId) is the agent", call(reg, "ownerOf(uint256)(address)", aid), agent)
    check("getAgentWallet(agentId) is the agent", call(reg, "getAgentWallet(uint256)(address)", aid), agent)
    uri = call(reg, "tokenURI(uint256)(string)", aid)
    check("the agent URI is an on-chain data: URI", uri.strip('"').startswith("data:application/json"), True)

    print("\n== 296-agent-inft.json")
    inft, tok, tba = mint["iNFT_7857"], str(mint["tokenId"]), mint["tba"]
    check("the receipt's iNFT_7857 and Agency are the suite's", (inft, mint["Agency"]), (addr["iNFT_7857"], addr["Agency"]))
    check("ownerOf(tokenId) is the agent", call(inft, "ownerOf(uint256)(address)", tok), agent)
    check("the registry computes the recorded account", call(addr["ERC6551Registry"], "account(address,bytes32,uint256,address,uint256)(address)",
                                                           addr["iNFTAccount"], ZERO32, "296", inft, tok), tba)
    st, c = get(f"{MIRROR}/contracts/{tba}")
    check("the account has code", len(c.get("runtime_bytecode") or "0x") > 2, True)
    print(f"     token-bound account {c.get('contract_id')}")
    check("the account names (296, iNFT_7857, tokenId)", call(tba, "token()(uint256,address,uint256)").split(),
          ["296", inft, tok])
    check("the account's owner is the agent", call(tba, "owner()(address)"), agent)
    check("the bound ERC-8004 agentId", call(inft, "getAgentId(uint256)(string)", tok).strip('"'), mint["boundAgentId"])
    check("the same agentId as the registration", mint["boundAgentId"], aid)

    print("\n== testnet/proof.json lists what the receipts name")
    listed = {c["address"].lower() for c in proof["contracts"]}
    for name, a_ in {**addr, "token-bound account": tba, "ERC-8004 IdentityRegistry": reg}.items():
        check(f"{name} is listed", a_.lower() in listed, True)
    listed_tx = {t["id"] for t in proof["transactions"]}
    every = [("296.json", t) for t in suite["transactions"]] + [("296-erc8004.json", t) for t in ident["txs"]] + [("296-agent-inft.json", t) for t in mint["txs"]]
    missing = [f"{f} {t['hederaTxId']}" for f, t in every if t["hederaTxId"] not in listed_tx]
    check(f"all {len(every)} transaction ids are listed", missing, [])

    if quick:
        print("\n(--quick: the per-transaction pass was skipped)")
    else:
        print(f"\n== transactions ({len(every)}): result, sender, callee, gas, Hedera id")
        spent = {}
        for i, (f, t) in enumerate(every, 1):
            spent[f] = spent.get(f, 0) + check_tx(f"{f} #{i} {t.get('call', '')}", t, agent_id, t.get("to"), t.get("gasUsed"))
            time.sleep(0.15)
        for f, v in spent.items():
            print(f"     {f}: {v / 1e8:.4f} HBAR left the agent in these transactions")
        recorded = float(str(suite["hbarSpent"]).split()[0])
        check("296.json: the recorded cost of the suite, to 0.01 HBAR", round(spent["296.json"] / 1e8, 2), recorded)

    print(f"\n{passed} passed, {len(failed)} failed")
    for f in failed:
        print(f"  failed: {f}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
