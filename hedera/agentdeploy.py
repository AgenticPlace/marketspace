#!/usr/bin/env python3
"""agentdeploy: agent-8004 deploys and verifies contracts on Hedera testnet (296) by itself, inside fixed limits.

  python3 -I hedera/agentdeploy.py status
  python3 -I hedera/agentdeploy.py predict --label agenticplace.hedera-testnet.<name>.v1
  python3 -I hedera/agentdeploy.py deploy  --project contracts/inft4 --contract src/X.sol:X --label agenticplace.hedera-testnet.x.v1 \
                                           [--sig 'constructor(address,uint256)' --arg 0x.. --arg 5] [--broadcast]
  python3 -I hedera/agentdeploy.py verify  --project contracts/inft4 --contract src/X.sol:X --address 0x.. [--args 0x..] [--tx 0x..]
  python3 -I hedera/agentdeploy.py verify-receipt hedera/deployments/296.json     # every contract of a forge-script receipt

Why it exists (new work, 2026-12-03). The suite deploy (hedera/scripts/deploy-testnet.sh) was a one-off ceremony run on
the operator's OK. After it, the agent needs to put its own small contracts on testnet (an executor, a test token, a
fixture) without a ceremony each time, and to leave proof behind. This lane is that, and nothing more:

  network    Hedera testnet only: eth_chainId must be 0x128 (296), checked before anything else. There is no flag for
             another chain; mainnet stays a ceremony with the operator's OK each time.
  signer     agent-8004's keystore (bankon-vault/keystore/agent-8004). Its password comes from the BANKON vault into a
             0600 temp file for the one cast call, then is shredded. No key or password is printed, logged or put in argv.
             The keystore's address must equal bankon-vault/agent-8004.address.
  addresses  Create3d only (0xa5A2…320A, code hash checked), salted by the agent's address and a label that must start
             with 'agenticplace.hedera-testnet.'. The address is printed before signing, and an occupied one is refused.
  limits     hedera/agentdeploy.json: max gas per deploy (never above Hedera's 15M cap, llms-full.txt:2197-2199), max HBAR
             per deploy, max HBAR per rolling 24 h (summed from this lane's receipts), and a balance floor the deploy may
             not cross. All are checked against a fresh gas estimate before signing.
  dry run    Default. Nothing is signed without --broadcast.
  proof      After a broadcast: wait for the code (Hashio can lag the receipt), compare runtime bytes with the artifact,
             write hedera/deployments/296-agent/<label>.json, add the contract and its transaction to testnet/proof.json,
             then verify the source on Sourcify, which HashScan reads (llms-full.txt:2864).

Verification uses Sourcify's v2 API (llms-full.txt:75330 POST /v2/verify/{chainId}/{address}, :75339 job status) with
forge's standard JSON input. forge 0.3.0 still calls the retired v1 /verify (404), so it is not used for submitting.
"""
import argparse, json, os, shutil, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CFG = json.loads((ROOT / "hedera" / "agentdeploy.json").read_text())
if os.environ.get("AGENTDEPLOY_CONFIG"):  # tests only: an override may lower the limits, never raise them or change anything else
    _o = json.loads(Path(os.environ["AGENTDEPLOY_CONFIG"]).read_text())
    for _k, _v in _o.get("limits", {}).items():
        _cap = CFG["limits"][_k]
        CFG["limits"][_k] = max(_v, _cap) if _k == "balanceFloorHbar" else min(_v, _cap)
VAULT = ROOT / "bankon-vault"
SIGNER = CFG["signer"]
RPC = os.environ.get("HEDERA_RPC_URL", CFG["rpc"])
MIRROR = CFG["mirror"]
SOURCIFY = CFG["sourcify"]
FACTORY = CFG["create3d"]["address"]
LABEL_PREFIX = "agenticplace.hedera-testnet."
HEDERA_GAS_CAP = 15_000_000
RECEIPTS = ROOT / "hedera" / "deployments" / "296-agent"
PROOF = ROOT / "testnet" / "proof.json"
if os.environ.get("AGENTDEPLOY_OUT"):  # fork rehearsals: receipts and a copy of proof.json go here, never into the repo
    _out = Path(os.environ["AGENTDEPLOY_OUT"]); RECEIPTS = _out / "296-agent"
    if not (_out / "proof.json").exists():
        shutil.copy(PROOF, _out / "proof.json")
    PROOF = _out / "proof.json"
UA = {"User-Agent": "agenticplace-agentdeploy", "Content-Type": "application/json"}
WEIBAR_PER_HBAR = 10**18  # the relay reports balances and gas prices in weibar (18 decimals)


def _rel(p):
    try:
        return str(Path(p).resolve().relative_to(ROOT))
    except ValueError:
        return str(p)


def die(msg):
    sys.exit(f"agentdeploy: {msg}")


def http(url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=UA, method="POST" if data else "GET")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.load(e)
        except Exception:
            return e.code, {"error": e.reason}


def rpc(method, params):
    _, j = http(RPC, {"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
    if "error" in j:
        die(f"rpc {method}: {j['error']}")
    return j["result"]


def sh(cmd, cwd=None):
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if p.returncode:
        die(f"{cmd[0]} {cmd[1] if len(cmd) > 1 else ''} failed: {(p.stderr or p.stdout).strip()[-600:]}")
    return p.stdout.strip()


def keccak_hex(data):  # a 0x-hex string is hashed as bytes, anything else as UTF-8 text (cast keccak)
    return sh(["cast", "keccak", data])


def code_at(addr):
    return rpc("eth_getCode", [addr, "latest"])


def wait_for_code(addr, tries=20, pause=3):
    for _ in range(tries):  # Hashio returned 0x for a few seconds after a receipt on 2026-12-03 (docs/reference/HEDERA_DEPLOY.md §0.1 row 7)
        c = code_at(addr)
        if c not in ("0x", "0x0"):
            return c
        time.sleep(pause)
    return "0x"


def agent_address():
    return (VAULT / f"{SIGNER}.address").read_text().strip()


def guard_chain():
    cid = int(rpc("eth_chainId", []), 16)
    if cid != 296:
        die(f"chain id {cid}: this lane deploys to Hedera testnet (296) only")
    return cid


def guard_factory():
    c = code_at(FACTORY)
    if c in ("0x", "0x0"):
        die(f"Create3d absent at {FACTORY}")
    h = keccak_hex(c)
    if h.lower() != CFG["create3d"]["codehash"].lower():
        die(f"Create3d code hash {h} is not the expected {CFG['create3d']['codehash']}")


def predict(label, me=None):
    if not label.startswith(LABEL_PREFIX):
        die(f"label must start with '{LABEL_PREFIX}' (testnet salts never resemble the mainnet set)")
    me = me or agent_address()
    return sh(["cast", "call", FACTORY, "addressOf(address,bytes32)(address)", me, keccak_hex(label), "--rpc-url", RPC])


def artifact(project, ident):
    path, name = ident.split(":")
    a = Path(project) / "out" / Path(path).name / f"{name}.json"
    if not a.exists():
        die(f"no artifact {a}: run forge build in {project} first (one forge job at a time)")
    return json.loads(a.read_text())


def encode_args(sig, args):
    if not sig:
        if args:
            die("--arg given without --sig")
        return "0x"
    return sh(["cast", "abi-encode", sig, *args])


def balance_weibar(addr):
    return int(rpc("eth_getBalance", [addr, "latest"]), 16)


def spent_last_24h():
    total, now = 0.0, time.time()
    for f in RECEIPTS.glob("*.json") if RECEIPTS.exists() else []:
        r = json.loads(f.read_text())
        if now - r.get("unixTime", 0) < 86400:
            total += float(r.get("hbarSpent", 0))
    return total


def mirror_tx_id(evm_hash):
    for _ in range(20):
        st, c = http(f"{MIRROR}/contracts/results/{evm_hash}")
        if st == 200 and c.get("timestamp"):
            _, t = http(f"{MIRROR}/transactions?timestamp={c['timestamp']}")
            tid = t["transactions"][0]["transaction_id"]  # 0.0.X-S-N
            acct, s, n = tid.split("-")
            return f"{acct}@{s}.{n}", c
        time.sleep(3)
    return None, None


class VaultPassword:
    """The keystore password, from the BANKON vault into a 0600 file in a 0700 dir, shredded on exit. Never read here."""

    def __enter__(self):
        self.dir = tempfile.mkdtemp(prefix="agentdeploy-")
        os.chmod(self.dir, 0o700)
        self.path = os.path.join(self.dir, "pw")
        env = dict(os.environ, BANKON_VAULT_DIR=os.environ.get("BANKON_VAULT_DIR", str(VAULT / "store")),
                   BANKON_DATA_DIR=os.environ.get("BANKON_DATA_DIR", str(VAULT / "data")))
        p = subprocess.run([str(ROOT / "vault" / ".venv" / "bin" / "python"), str(ROOT / "vault" / "agentvault.py"),
                            "password-to", "--agent", SIGNER, "--out", self.path], env=env, capture_output=True, text=True)
        if p.returncode:
            self.__exit__(None, None, None)
            die(f"vault: no keystore password for {SIGNER} ({p.stderr.strip()[-200:]})")
        return self.path

    def __exit__(self, *_):
        if os.path.exists(self.path):
            subprocess.run(["shred", "-u", self.path], capture_output=True)
        shutil.rmtree(self.dir, ignore_errors=True)


# ---------------------------------------------------------------- Sourcify

def standard_json(project, ident, address, ctor_args):
    cmd = ["forge", "verify-contract", address, ident, "--show-standard-json-input", "--chain-id", "296"]
    if ctor_args and ctor_args != "0x":
        cmd += ["--constructor-args", ctor_args]
    return json.loads(sh(cmd, cwd=project))


def sourcify_status(address):
    _, j = http(f"{SOURCIFY}/v2/contract/296/{address}")
    return j.get("match")


def verify(project, ident, address, ctor_args="0x", creation_tx=None):
    """Submit to Sourcify v2 and wait for the job. Returns 'exact_match' / 'match' or raises with the reason."""
    already = sourcify_status(address)
    if already:
        print(f"verified      {ident} {address}: already {already} on Sourcify")
        return already
    art = artifact(project, ident)
    body = {"stdJsonInput": standard_json(project, ident, address, ctor_args),
            "compilerVersion": art["metadata"]["compiler"]["version"], "contractIdentifier": ident}
    if creation_tx:
        body["creationTransactionHash"] = creation_tx
    st, j = http(f"{SOURCIFY}/v2/verify/296/{address}", body)
    if st not in (200, 202) or "verificationId" not in j:
        die(f"sourcify refused {ident} {address}: HTTP {st} {json.dumps(j)[:400]}")
    vid = j["verificationId"]
    for _ in range(60):
        time.sleep(5)
        _, s = http(f"{SOURCIFY}/v2/verify/{vid}")
        if s.get("isJobCompleted"):
            if s.get("error"):
                die(f"sourcify job {vid} for {ident}: {s['error'].get('customCode')} {s['error'].get('message', '')[:300]}")
            m = (s.get("contract") or {}).get("match")
            print(f"verified      {ident} {address}: {m} (runtime {s['contract'].get('runtimeMatch')}, creation {s['contract'].get('creationMatch')}); job {vid}")
            return m
    die(f"sourcify job {vid} for {ident} did not finish in 5 minutes")


# ---------------------------------------------------------------- commands

def cmd_status(_a):
    guard_chain()
    me = agent_address()
    b = balance_weibar(me) / WEIBAR_PER_HBAR
    L = CFG["limits"]
    print(f"signer        {SIGNER} {me}")
    print(f"balance       {b:,.4f} HBAR (floor {L['balanceFloorHbar']})")
    print(f"24 h spent    {spent_last_24h():.4f} of {L['maxHbarPer24h']} HBAR (this lane's receipts)")
    print(f"limits        gas/deploy {L['maxGasPerDeploy']:,}; HBAR/deploy {L['maxHbarPerDeploy']}")
    print(f"create3d      {FACTORY}")


def cmd_predict(a):
    guard_chain(); guard_factory()
    addr = predict(a.label)
    has = code_at(addr) not in ("0x", "0x0")
    print(f"{a.label} -> {addr} ({'OCCUPIED' if has else 'free'})")


def cmd_deploy(a):
    L = CFG["limits"]
    guard_chain(); guard_factory()
    me = agent_address()
    ks = VAULT / "keystore" / SIGNER
    if not ks.exists():
        die(f"missing keystore {ks}")
    art = artifact(a.project, a.contract)
    ctor = encode_args(a.sig, a.arg or [])
    initcode = art["bytecode"]["object"] + ctor[2:]
    salt = keccak_hex(a.label)
    addr = predict(a.label, me)
    if code_at(addr) not in ("0x", "0x0"):
        die(f"{a.label} -> {addr} already has code: pick a new label (…v2)")
    proof = json.loads(PROOF.read_text())
    if any(c["address"].lower() == addr.lower() for c in proof["contracts"]):
        die(f"{addr} is already listed in testnet/proof.json")
    gas = int(sh(["cast", "estimate", FACTORY, "deploy(bytes32,bytes)", salt, initcode, "--from", me, "--rpc-url", RPC]))
    price = int(rpc("eth_gasPrice", []), 16)
    cost = gas * price / WEIBAR_PER_HBAR  # upper bound: Hedera charges gas used (HIP-1249, llms-full.txt:2193), and the quoted price runs high
    bal = balance_weibar(me) / WEIBAR_PER_HBAR
    day = spent_last_24h()
    print(f"deploy        {a.contract} -> {addr}")
    print(f"label         {a.label} (salt {salt})")
    print(f"constructor   {a.sig or '(none)'} {' '.join(a.arg or [])}")
    print(f"estimate      {gas:,} gas x {price / 1e9:,.0f} gwei-equivalent = {cost:.4f} HBAR at most; balance {bal:,.4f}; 24 h {day:.4f}")
    limit = min(L["maxGasPerDeploy"], HEDERA_GAS_CAP)
    problems = [p for p, bad in [
        (f"gas {gas:,} > limit {limit:,}", gas > limit),
        (f"cost {cost:.4f} > {L['maxHbarPerDeploy']} HBAR per deploy", cost > L["maxHbarPerDeploy"]),
        (f"24 h {day:.4f} + {cost:.4f} > {L['maxHbarPer24h']} HBAR", day + cost > L["maxHbarPer24h"]),
        (f"balance {bal:,.4f} - {cost:.4f} < floor {L['balanceFloorHbar']}", bal - cost < L["balanceFloorHbar"]),
    ] if bad]
    if problems:
        die("refused: " + "; ".join(problems))
    if not a.broadcast:
        print("dry run       within limits; nothing signed. Add --broadcast to deploy.")
        return
    gas_limit = min(int(gas * 1.2), limit)
    with VaultPassword() as pw:
        if sh(["cast", "wallet", "address", "--keystore", str(ks), "--password-file", pw]).lower() != me.lower():
            die("keystore address does not match bankon-vault/agent-8004.address")
        out = json.loads(sh(["cast", "send", FACTORY, "deploy(bytes32,bytes)", salt, initcode, "--keystore", str(ks),
                             "--password-file", pw, "--gas-limit", str(gas_limit), "--rpc-url", RPC, "--json"]))
    if out.get("status") not in ("0x1", 1, "1"):
        die(f"transaction {out.get('transactionHash')} reverted")
    evm_hash = out["transactionHash"]
    runtime = wait_for_code(addr)
    if runtime in ("0x", "0x0"):
        die(f"{evm_hash} succeeded but {addr} still has no code; check HashScan before retrying")
    immut = art.get("deployedBytecode", {}).get("immutableReferences") or {}
    same = None if immut else runtime.lower() == art["deployedBytecode"]["object"].lower()
    bal_after = balance_weibar(me) / WEIBAR_PER_HBAR
    spent = round(bal - bal_after, 8)
    tid, cres = mirror_tx_id(evm_hash)
    hid = (cres or {}).get("created_contract_ids", [None])[-1] if cres else None
    print(f"deployed      {addr} ({hid}); tx {evm_hash} = {tid}; {int(out['gasUsed'], 16):,} gas; {spent} HBAR")
    print(f"runtime       {(len(runtime) - 2) // 2:,} bytes; " + ("matches the artifact" if same else "has immutables: compared by Sourcify below" if same is None else "DIFFERS from the artifact"))
    if not tid:
        print("warning       the mirror node did not return this transaction in 60 s: add its Hedera id to the receipt and proof.json by hand")
    RECEIPTS.mkdir(parents=True, exist_ok=True)
    rec = {"label": a.label, "contract": a.contract, "project": _rel(a.project), "address": addr,
           "hederaId": hid, "chainId": 296, "deployer": me, "salt": salt, "constructorSig": a.sig, "constructorArgs": ctor,
           "evmHash": evm_hash, "hederaTxId": tid, "gasUsed": int(out["gasUsed"], 16), "hbarSpent": spent,
           "runtimeMatchesArtifact": same, "unixTime": int(time.time()), "sourcify": None}
    rf = RECEIPTS / f"{a.label[len(LABEL_PREFIX):]}.json"
    rf.write_text(json.dumps(rec, indent=2) + "\n")
    proof["contracts"].append({"network": "hedera-testnet", "address": addr, "name": a.contract.split(":")[1], "owner": "ours",
                               "status": "deployed", "role": a.role or f"Deployed by agent-8004 via hedera/agentdeploy.py ({a.label})",
                               "hederaId": hid, "deployTx": tid, "evidence": _rel(rf)})
    if tid:
        proof["transactions"].append({"network": "hedera-testnet", "id": tid, "what": f"agentdeploy: {a.contract.split(':')[1]} via Create3d ({hid}); EVM {evm_hash[:10]}…",
                                      "expect": "ETHEREUMTRANSACTION", "evidence": _rel(rf)})
    PROOF.write_text(json.dumps(proof, indent=2) + "\n")
    print(f"receipt       {_rel(rf)}; testnet/proof.json updated (run docs/review/testnet_proof.py)")
    if not a.no_verify:
        rec["sourcify"] = verify(a.project, a.contract, addr, ctor, evm_hash)
        rf.write_text(json.dumps(rec, indent=2) + "\n")


def cmd_verify(a):
    guard_chain()
    verify(a.project, a.contract, a.address, a.args or "0x", a.tx)


def cmd_verify_receipt(a):
    """Verify every contract of a forge-script receipt that carries 'verify' entries (hedera/deployments/296.json)."""
    guard_chain()
    r = json.loads(Path(a.receipt).read_text())
    bad = 0
    for v in r.get("verify", []):
        try:
            v["sourcify"] = verify(str(ROOT / v["project"]), v["contract"], v["address"], v.get("constructorArgs", "0x"), v.get("evmHash"))
        except SystemExit as e:
            print(e); bad += 1
    Path(a.receipt).write_text(json.dumps(r, indent=2) + "\n")
    sys.exit(1 if bad else 0)


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    s = p.add_subparsers(dest="cmd", required=True)
    s.add_parser("status")
    x = s.add_parser("predict"); x.add_argument("--label", required=True)
    x = s.add_parser("deploy")
    x.add_argument("--project", required=True); x.add_argument("--contract", required=True, help="src/File.sol:Name")
    x.add_argument("--label", required=True); x.add_argument("--sig"); x.add_argument("--arg", action="append")
    x.add_argument("--role", help="one line for testnet/proof.json"); x.add_argument("--broadcast", action="store_true")
    x.add_argument("--no-verify", action="store_true")
    x = s.add_parser("verify")
    x.add_argument("--project", required=True); x.add_argument("--contract", required=True); x.add_argument("--address", required=True)
    x.add_argument("--args", help="ABI-encoded constructor args"); x.add_argument("--tx", help="creation transaction hash")
    x = s.add_parser("verify-receipt"); x.add_argument("receipt")
    a = p.parse_args()
    {"status": cmd_status, "predict": cmd_predict, "deploy": cmd_deploy, "verify": cmd_verify, "verify-receipt": cmd_verify_receipt}[a.cmd](a)


if __name__ == "__main__":
    main()
