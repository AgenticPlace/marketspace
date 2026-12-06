#!/usr/bin/env python3
"""Proof of testnet: check every entry of testnet/proof.json live, then write docs/status/TESTNET_PROOF.md. Stdlib only.

  python3 docs/review/testnet_proof.py            # check + render (exit 1 if any entry fails)
  python3 docs/review/testnet_proof.py --offline  # render from the file alone, marked unchecked

Each entry is read back from the network itself: the Hedera mirror node for accounts, topics and transactions; the
chain's JSON-RPC (eth_getCode) for contracts. Status words:
  ✅ verified   the chain says what the entry says
  ⏳ planned    a contract we expect not to exist yet (predicted or rehearsed) and that indeed has no code
  🆕 on chain   a 'planned' contract that now has code: change its status to 'deployed' and add the deploy tx
  ❌ mismatch   the chain disagrees, or the entry could not be read
"""
import time
import json, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "testnet" / "proof.json"
OUT = ROOT / "docs" / "status" / "TESTNET_PROOF.md"
UA = {"User-Agent": "agenticplace-testnet-proof", "Content-Type": "application/json"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return json.load(r)


def rpc(url, method, params):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    with urllib.request.urlopen(urllib.request.Request(url, data=body, headers=UA), timeout=30) as r:
        j = json.load(r)
    if "error" in j:
        raise RuntimeError(j["error"])
    return j["result"]


def mirror_tx_id(tid):  # 0.0.X@S.N -> 0.0.X-S-N
    acct, ts = tid.split("@")
    s, n = ts.split(".")
    return f"{acct}-{s}-{n}"


def check_account(e, net):
    a = get(f"{net['mirror']}/accounts/{e['id']}?transactions=false")
    kt = (a.get("key") or {}).get("_type")
    ok = kt == e["expect"].get("keyType") and (not e["expect"].get("evm") or a.get("evm_address") == e["expect"]["evm"])
    return ok, f"key {kt}; balance {a['balance']['balance'] / 1e8:,.2f} HBAR", f"{net['explorer']}/account/{e['id']}"


def check_topic(e, net):
    t = get(f"{net['mirror']}/topics/{e['id']}")
    x = e["expect"]
    sk = (t.get("submit_key") or {}).get("_type")
    ok = t.get("admin_key") == x["adminKey"] and sk == x["submitKeyType"] and t.get("auto_renew_account") == x["autoRenewAccount"] and not t.get("deleted")
    msgs = get(f"{net['mirror']}/topics/{e['id']}/messages?order=desc&limit=1").get("messages", [])
    n = msgs[0]["sequence_number"] if msgs else 0
    return ok, f"admin key {'none' if t.get('admin_key') is None else 'SET'}; submit key {sk}; {n} message(s)", f"{net['explorer']}/topic/{e['id']}"


def check_evm_tx(e, net):  # an EVM chain with no mirror node: the receipt, and from/to/value from the tx itself
    r = None
    for wait in (0, 2, 5, 10):  # a public endpoint under load answers "no receipt" for a mined transaction: ask again
        time.sleep(wait)
        for url in [net["rpc"]] + net.get("rpcFallback", []):  # a second endpoint, if the network names one
            try:
                r = rpc(url, "eth_getTransactionReceipt", [e["id"]])
            except Exception:  # noqa: BLE001  an endpoint that is down is the same as one with no answer
                r = None
            if r:
                break
        if r:
            break
    t = rpc(net["rpc"], "eth_getTransactionByHash", [e["id"]])
    x = e["expect"]
    ok = bool(r) and r["status"] == "0x1" and all(str(t[k]).lower() == str(x[k]).lower() for k in ("from", "to") if k in x) \
        and ("value" not in x or int(t["value"], 16) == int(x["value"]))
    detail = f"status {r['status'] if r else 'none'}, block {int(r['blockNumber'], 16) if r else '?'}, {int(t['value'], 16) / 1e18:g} ETH {t['from'][:8]}… → {(t['to'][:8] + '…') if t['to'] else 'creates ' + ((r or {}).get('contractAddress') or '?')}" if t else "not found"
    return ok, detail, f"{net['explorer']}/{'transaction' if 'hashscan' in net['explorer'] else 'tx'}/{e['id']}"


def check_tx(e, net):
    if "mirror" not in net:
        return check_evm_tx(e, net)
    txs = get(f"{net['mirror']}/transactions/{mirror_tx_id(e['id'])}")["transactions"]
    main = [t for t in txs if t["name"] == e["expect"]]
    ok = bool(main) and all(t["result"] == "SUCCESS" for t in txs)
    ts = main[0]["consensus_timestamp"] if main else (txs[0]["consensus_timestamp"] if txs else "")
    fee = sum(t["charged_tx_fee"] for t in txs) / 1e8
    detail = " + ".join(f"{t['name']} {t['result']}" for t in txs) + f"; fee {fee:.8f} HBAR"
    return ok, detail, f"{net['explorer']}/transaction/{ts}"


def check_contract(e, net):
    code = rpc(net["rpc"], "eth_getCode", [e["address"], "latest"])
    has = code not in ("0x", "0x0", None)
    link = f"{net['explorer']}/{'contract' if 'hashscan' in net['explorer'] else 'address'}/{e['address']}"
    if e["status"] == "planned":
        return ("onchain" if has else "planned"), f"{'code present' if has else 'no code yet'}", link
    detail = f"{(len(code) - 2) // 2:,} bytes of code" if has else "NO CODE"
    if e.get("sourcify") and net.get("sourcify"):  # source verified on Sourcify, which HashScan reads
        m = get(f"{net['sourcify']}/v2/contract/{net['chainId']}/{e['address']}").get("match")
        detail += f"; Sourcify {m or 'NOT verified'}"
        has = has and m == e["sourcify"]
    return has, detail, link


def mark(v):
    return {True: "✅ verified", False: "❌ mismatch", "planned": "⏳ planned", "onchain": "🆕 on chain", None: "· unchecked"}[v]


def main():
    offline = "--offline" in sys.argv
    p = json.loads(SRC.read_text())
    nets = p["networks"]
    rows, bad = {}, 0
    for kind, fn, key in (("accounts", check_account, "id"), ("topics", check_topic, "id"), ("transactions", check_tx, "id"), ("contracts", check_contract, "address")):
        rows[kind] = []
        for e in p[kind]:
            net = nets[e["network"]]
            if offline:
                v, detail, link = None, "", ""
            else:
                try:
                    v, detail, link = fn(e, net)
                except Exception as ex:  # unreadable is a failure, never a pass
                    v, detail, link = False, f"could not read: {ex}", ""
            bad += v is False
            rows[kind].append((e, v, detail, link))
            print(f"{mark(v):14} {kind[:-1]:11} {e[key]}  {detail}")

    when = time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime())
    md = ["# Proof of testnet", "",
          "Every account, topic, transaction and contract AgenticPlace has on a public testnet, or plans to, **checked live against the network**",
          f"(Hedera mirror node; chain JSON-RPC). Source: [`testnet/proof.json`](../../testnet/proof.json). Checker: [`docs/review/testnet_proof.py`](../review/testnet_proof.py).",
          f"Last checked: **{when}**{' (offline: not checked)' if offline else ''}. {'All entries agree with the chain.' if not bad and not offline else f'{bad} entr' + ('y' if bad == 1 else 'ies') + ' disagree.' if bad else ''}",
          "", "✅ verified on chain · ⏳ planned: predicted or rehearsed, not deployed yet (no code at that address, as expected) · 🆕 on chain: a planned contract now has code · ❌ the chain disagrees", ""]
    md += ["## Hedera accounts", "", "| Account | Name | Role | Chain says | Status | Evidence |", "|---|---|---|---|---|---|"]
    for e, v, d, l in rows["accounts"]:
        md.append(f"| [{e['id']}]({l}) | {e['name']} | {e['role']} | {d} | {mark(v)} | `{e['evidence']}` |")
    md += ["", "## HCS topics", "", "| Topic | Name | Role | Chain says | Status | Evidence |", "|---|---|---|---|---|---|"]
    for e, v, d, l in rows["topics"]:
        md.append(f"| [{e['id']}]({l}) | {e['name']} | {e['role']} | {d} | {mark(v)} | `{e['evidence']}` |")
    md += ["", "## Transactions", "", "| Transaction | What | Chain says | Status | Evidence |", "|---|---|---|---|---|"]
    for e, v, d, l in rows["transactions"]:
        md.append(f"| [`{e['id']}`]({l}) | {e['what']} | {d} | {mark(v)} | `{e['evidence']}` |")
    md += ["", "## Contracts", "", "| Network | Contract | Address | Ours? | Role | Chain says | Status | Evidence |", "|---|---|---|---|---|---|---|---|"]
    for e, v, d, l in rows["contracts"]:
        dep = (f" · {e['hederaId']}" if e.get("hederaId") else "") + f" · deploy tx `{e['deployTx']}`" if e.get("deployTx") else ""
        md.append(f"| {e['network']} | {e['name']} | [`{e['address']}`]({l}) | {e['owner']} | {e['role']} | {d}{dep} | {mark(v)} | `{e.get('evidence', '—')}` |")
    md += ["", "## Keeping it current", "- Every new testnet action adds its entry to `testnet/proof.json` in the same commit, then this page is regenerated.",
           "- Hedera testnet suite deployed 2026-12-03 (receipt [`hedera/deployments/296.json`](../../hedera/deployments/296.json)). Any later deploy: set its status to `deployed` and add its transactions. The checker flags any planned address that gains code (🆕).",
           "- Rehearsals are never listed as deployed. Their receipts are in [`hedera/deployments/rehearsals/`](../../hedera/deployments/rehearsals/)."]
    OUT.write_text("\n".join(md) + "\n")
    # docs/TESTNET_PROOF.md is the path the public project description names: a short page that always exists and points here
    n = sum(len(r) for r in rows.values())
    (ROOT / "docs" / "TESTNET_PROOF.md").write_text("\n".join([
        "# Proof of testnet", "",
        "Every account, topic, transaction and contract AgenticPlace has on a public testnet is checked live against the network",
        "by [`docs/review/testnet_proof.py`](review/testnet_proof.py), from the list in [`testnet/proof.json`](../testnet/proof.json).", "",
        f"**The full page, entry by entry: [status/TESTNET_PROOF.md](status/TESTNET_PROOF.md).**", "",
        f"Last checked: **{when}**{' (offline: not checked)' if offline else ''}. {n} entries; {'all agree with the chain' if not bad and not offline else f'{bad} disagree'}.", "",
        "Run it yourself, with no key: `python3 docs/review/testnet_proof.py`. Every test run is logged under [`test/logs/`](../test/logs/) and listed in [`test/README.md`](../test/README.md).", "",
        "This file stays at `docs/TESTNET_PROOF.md` because the project description names that path. The page it points to moved to `docs/status/` when the documents were ordered into a book."]) + "\n")
    print(f"{'offline render' if offline else f'{bad} failing'} -> {OUT.relative_to(ROOT)}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
