#!/usr/bin/env python3
"""use.py: the deployed suite in use, one feature after another, and a record of every transaction.
Run by testnet/base-sepolia.sh, which sets the environment. agent-8004 is the author and seller, buyer-1 the second
author and the buyer. oracle-0ac1e signs one THOTSeal delivery off chain, after this script opens the sealed key as the
buyer would. The bytes of the public THOTs are in their locators, so anyone can hash them and compare."""
import base64, hashlib, json, os, struct, subprocess, time
from pathlib import Path
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

E = os.environ; RPC = E["RPC"]; VAULT = Path(E["VAULT"]); PW = Path(E["PW"]); FORK = bool(E.get("FORK"))
D = json.loads(Path(E["RECEIPT"]).read_text()); RUN = json.loads(Path(E["RUN"]).read_text()); cfg = json.loads(Path("config/mainnet.json").read_text())
FACTORY = "0xa5A2581d564248801cc5e06DbB764c99c170320A"; Z32 = "0x" + "00" * 32; Z20 = "0x" + "00" * 20; LIVE_RPC = "https://sepolia.base.org"
who = {a: (VAULT / f"{a}.address").read_text().strip() for a in ("agent-8004", "buyer-1", "oracle-0ac1e")}
SELLER, BUYER, ORACLE = who.values(); BANKON = cfg["overlord"]
NFT, THOT, AG, LINK, ATTR, EVO, REG, IMPL = (D[k] for k in ("iNFT_7857", "THOT_v3", "Agency", "THlNK", "iNFTAttributes", "iNFTEvolution", "ERC6551Registry", "iNFTAccount"))
NAMES = {v.lower(): k for k, v in D.items() if isinstance(v, str) and v.startswith("0x") and len(v) == 42}; txs, checks = [], []

def sh(*a, ok=True):
    for i in range(6):
        p = subprocess.run(a, capture_output=True, text=True)
        if p.returncode == 0: return p.stdout.strip()
        if not any(x in p.stderr for x in ("429", "rate limit", "timed out", "error sending request", "502", "503")): break
        time.sleep(4 * (i + 1))
    if ok: raise SystemExit(f"{' '.join(a[:4])[:120]}: {p.stderr[-500:]}")
first = lambda t: json.JSONDecoder().raw_decode(t[t.index("{"):])[0]  # cast can print a second line after the receipt
def call(to, sig, *a, frm=None): return sh("cast", "call", to, sig, *map(str, a), *(["--from", frm] if frm else []), "--rpc-url", RPC)
def num(to, sig, *a): return int(call(to, sig, *a).split()[0])
def fresh(to, sig):  # a counter just raised from 0: wait until the node answering has seen it
    for _ in range(20):
        if num(to, sig): break
        time.sleep(2)
    return num(to, sig)
def wallet(n): return ["--keystore", str(VAULT / "keystore" / n), "--password-file", str(PW / f"{n}.pw")]
def rec(what, h, who_):
    r = json.loads(sh("cast", "receipt", h, "--json", "--rpc-url", RPC)); assert int(r["status"], 16) == 1, what
    txs.append({"what": what, "hash": h, "from": who_, "to": r["to"], "contract": NAMES.get((r["to"] or "").lower(), ""), "block": int(r["blockNumber"], 16), "gas": int(r["gasUsed"], 16)}); print(f"  sent  {what}  {int(r['gasUsed'],16):,} gas", flush=True); return r
last = {}
def send(n, what, to, sig, *a, value=0):
    # the public RPC can lag its own receipts: the nonce is counted here, and gas is estimated with a fifth added
    if n not in last: last[n] = int(sh("cast", "nonce", who[n], "--rpc-url", RPC))
    for i in range(8):
        p = subprocess.run(["cast", "estimate", to, sig, *map(str, a), "--from", who[n], "--value", str(value), "--rpc-url", RPC], capture_output=True, text=True)
        if p.returncode == 0: break
        time.sleep(3)
    else: raise SystemExit(f"{what}: would fail: {p.stderr[-400:]}")
    h = first(sh("cast", "send", to, sig, *map(str, a), "--value", str(value), "--gas-limit", str(int(p.stdout) * 6 // 5), "--nonce", str(last[n]), *wallet(n), "--json", "--rpc-url", RPC))["transactionHash"]
    last[n] += 1; return rec(what, h, n)
def check(what, got, want):
    for _ in range(8):
        g = got() if callable(got) else got
        if str(g).lower() == str(want).lower(): break
        if not callable(got): break
        time.sleep(3)
    ok = str(g).lower() == str(want).lower(); checks.append({"what": what, "ok": ok, "got": str(g)[:140]}); print(("  ok    " if ok else "  FAIL  ") + what + ("" if ok else f": {g}, wanted {want}"), flush=True)
def refused(what, error, frm, to, sig, *a, value=0):
    sel = sh("cast", "sig", error)
    def ask():
        p = subprocess.run(["cast", "call", to, sig, *map(str, a), "--from", frm, "--value", str(value), "--rpc-url", RPC], capture_output=True, text=True)
        return p.returncode != 0 and (sel[2:] in p.stderr or error.split("(")[0] in p.stderr)
    check(f"{what}: refused with {error.split('(')[0]}", ask, True)

# the deployment, from its own receipts
for t, r in zip(RUN["transactions"], RUN["receipts"]): txs.append({"what": "deploy run: " + (t.get("function") or "").split("(")[0], "hash": t["hash"], "from": "agent-8004", "to": t["transaction"]["to"], "contract": NAMES.get((t["transaction"]["to"] or "").lower(), "Create3d"), "block": int(r["blockNumber"], 16), "gas": int(r["gasUsed"], 16)})
for c in ("iNFT_7857", "THOT_v3", "Agency", "THOTCommitmentRegistry"):
    check(f"bankon.eth is the admin of {c}", lambda c=c: call(D[c], "hasRole(bytes32,address)(bool)", Z32, BANKON), "true"); check(f"agent-8004 kept no admin role on {c}", lambda c=c: call(D[c], "hasRole(bytes32,address)(bool)", Z32, SELLER), "false")
FLOOR = int(cfg["launch"]["8453"]["gasPriceFloorWei"]); check("THOT's gas-price floor", num(THOT, "GAS_PRICE_FLOOR()(uint256)"), FLOOR)
# the φ fee worked out here, apart from the contract: φ's digits one decimal place after the first digit of the gas cost
phi = lambda gas, price: 1618033988749894848 * 10 ** (len(str(gas * max(price, FLOOR))) - 1) // 10 ** 19
paid = lambda r: int(r["effectiveGasPrice"], 16)
MAX = 10 ** 14  # sent beyond the price; the contract keeps the fee and returns the rest
check("the fee on 0.001 of gas is 0.000161803398874989", phi(100000, 10 ** 10), 161803398874989)
check("THlNK reads this THOT", call(LINK, "thot()(address)"), THOT)

# THOTSeal, placed beside the suite
art = json.loads(Path("out/THOTSeal.sol/THOTSeal.json").read_text())["bytecode"]["object"] + sh("cast", "abi-encode", "c(address,address,address)", THOT, BANKON, ORACLE)[2:]
salt = sh("cast", "keccak", E["SEAL_LABEL"]); SEAL = call(FACTORY, "addressOf(address,bytes32)(address)", SELLER, salt); NAMES[SEAL.lower()] = "THOTSeal"
send("agent-8004", "deploy THOTSeal", FACTORY, "deploy(bytes32,bytes)", salt, art); check("THOTSeal reads this THOT", lambda: call(SEAL, "thot()(address)"), THOT)
if int(sh("cast", "balance", BUYER, "--rpc-url", RPC)) < 12 * 10**15: 
    h = first(sh("cast", "send", BUYER, "--value", "20000000000000000", *wallet("agent-8004"), "--json", "--rpc-url", RPC))["transactionHash"]; rec("fund buyer-1 with test ETH", h, "agent-8004"); last["agent-8004"] += 1

# an agent, through the Agency
PRICE = 2 * 10**15; run_id = str(RUN["timestamp"]); GAS = int(sh("cast", "gas-price", "--rpc-url", RPC))
spec = f'({sh("cast","keccak","base-sepolia-agent-"+run_id)},"ar://base-sepolia-rehearsal",{Z32},768,1,"",false,{Z32},0x,false)'
fee = int(sh("cast", "call", AG, "quote(uint256,address)(uint256,uint256,uint256,uint256)", "1", Z20, "--gas-price", str(GAS * 4), "--gas-limit", "300000", "--from", SELLER, "--rpc-url", RPC).split("\n")[3].split()[0])
send("agent-8004", "buy an agency of one agent", AG, "createAgency((address,address,address,string),(bytes32,string,bytes32,uint256,uint8,string,bool,bytes32,bytes,bool)[])", f"({SELLER},{Z20},{Z20},testnet)", f"[{spec}]", value=fee)
AID = TID = 1
send("agent-8004", "release the agent to its holder", AG, "releaseAgent(uint256,uint256)", AID, TID); check("agent-8004 holds agent 1", lambda: call(NFT, "ownerOf(uint256)(address)", TID), SELLER)
ACCT = call(ATTR, "accountOf(uint256)(address)", TID); send("agent-8004", "open the agent's account (ERC-6551)", REG, "createAccount(address,bytes32,uint256,address,uint256)", IMPL, Z32, 84532, NFT, TID)

# three arrays with their bytes in the locator
ASIG = "anchor(address,(bytes32,uint8,uint8,uint8,uint32[4],bytes32,bytes32,uint256,uint256,bytes32,address,uint96,uint16,address,string))"
def anchor(n, what, holder, raw, shape, element, bps=500, fixed=0, guard=Z20, policy=0, loc=None, parent=0):
    h = "0x" + hashlib.sha256(raw).hexdigest(); loc = loc or "data:application/octet-stream;base64," + base64.b64encode(raw).decode(); me = who[n]
    i = num(THOT, "idOf(address,address,bytes32,bytes32,bytes32,bytes32)(uint256)", me, me, h, Z32, Z32, Z32)
    send(n, what, THOT, ASIG, holder, f'({h},0,{policy},{element},[{",".join(map(str, shape))}],{Z32},{Z32},{parent},0,{Z32},{Z20},{fixed},{bps},{guard},"{loc}")'); check(f"{what}: the chain holds the hash of the bytes", lambda: call(THOT, "rootOf(uint256)(bytes32)", i), h); return i
f32 = lambda n: b"".join(struct.pack("<f", ((k * 37 + int(run_id)) % 200 - 100) / 100) for k in range(n))
T8 = anchor("agent-8004", "anchor THOT8, eight f32 values", SELLER, f32(8), [8, 0, 0, 0], 1)
T64 = anchor("buyer-1", "anchor THOT64, by a second author", BUYER, f32(64), [8, 8, 0, 0], 1, bps=1000)
T512 = anchor("agent-8004", "anchor THOT512 [8,8,8] into the agent's account", ACCT, bytes((k * 31 + int(run_id)) % 251 for k in range(512)), [8, 8, 8, 0], 4, parent=T8)
loc = call(THOT, "locatorAt(uint256,uint256)(string)", T512, 0).strip('"'); check("the THOT512 bytes read from the chain hash to its identity", "0x" + hashlib.sha256(base64.b64decode(loc.split(",")[1])).hexdigest(), call(THOT, "rootOf(uint256)(bytes32)", T512)); check("THOT512 counts 512 values", num(THOT, "cellsOf(uint256)(uint256)", T512), 512)
send("agent-8004", "the agent evolves, naming the THOT it grew from", EVO, "evolve(uint256,(bytes32,string,bytes32,uint256,bytes32),uint256,bytes)", TID, f'({sh("cast","keccak","evolved-"+run_id)},"ar://base-sepolia-v1",{Z32},{T512},{Z32})', 0, "0x")
check("the evolution is recorded with its THOT", lambda: num(EVO, "versionCount(uint256)(uint256)", TID), 1); send("agent-8004", "show the THOT as an attribute of the agent", ATTR, "set(uint256,string,uint8,address,uint256,bytes)", TID, "memory", 2, Z20, T512, "0x")

# a THOT changes hands
refused("a THOT sent without its royalty", "RoyaltyNotPaid(uint256)", SELLER, THOT, "transferFrom(address,address,uint256)", SELLER, BUYER, T8)
refused("a move declared at a price of 0, with nothing paid", "WrongPayment(uint256,uint256)", SELLER, THOT, "payRoyalty(uint256,uint256)", T8, 0)
send("agent-8004", "offer THOT8 at 0.002 ETH", THOT, "setPrice(uint256,uint256)", T8, PRICE); refused("buying without the fee", "WrongPayment(uint256,uint256)", BUYER, THOT, "buy(uint256,uint256)", T8, PRICE, value=PRICE); refused("buying at another price than asked", "PriceChanged(uint256,uint256)", BUYER, THOT, "buy(uint256,uint256)", T8, PRICE - 1, value=PRICE + MAX)
P0 = num(THOT, "balanceDue(address)(uint256)", BANKON); r = send("buyer-1", "buy THOT8", THOT, "buy(uint256,uint256)", T8, PRICE, value=PRICE + MAX); check("buyer-1 holds THOT8", lambda: call(THOT, "ownerOf(uint256)(address)", T8), BUYER)
check(f"bankon.eth is owed the φ fee on the gas: {phi(120000, paid(r))} wei at {paid(r)} wei per gas", lambda: num(THOT, "balanceDue(address)(uint256)", BANKON) - P0, phi(120000, paid(r)))
check("what was sent beyond the price and the fee came back", lambda: int(sh("cast", "balance", THOT, "--rpc-url", RPC)), PRICE + phi(120000, paid(r)))
send("buyer-1", "pay the royalty for a gift", THOT, "payRoyalty(uint256,uint256)", T8, 0, value=MAX); send("buyer-1", "give THOT8 back", THOT, "transferFrom(address,address,uint256)", BUYER, SELLER, T8)
refused("a second move on one payment", "RoyaltyNotPaid(uint256)", SELLER, THOT, "transferFrom(address,address,uint256)", SELLER, BUYER, T8)

# THlNK: collected, linked, filled, sold
send("agent-8004", "make a THlNK of three THOTs", LINK, "create(address,string,uint96,uint16,uint256[])", SELLER, "Base Sepolia rehearsal", 0, 200, f"[{T8},{T64},{T512}]"); K = fresh(LINK, "count()(uint256)")
send("agent-8004", "link them: THOT8 caused THOT512, and THOT64 resembles it", LINK, "link(uint256,(uint8,uint8,uint8,uint16)[])", K, "[(0,2,1,9000),(1,2,2,4000)]"); check("two links", lambda: num(LINK, "linkCount(uint256)(uint256)", K), 2)
send("agent-8004", "approve THlNK on THOT8", THOT, "approve(address,uint256)", LINK, T8); send("agent-8004", "put THOT8 inside the THlNK", LINK, "putIn(uint256,uint256)", K, T8, value=MAX); check("the THlNK holds one THOT inside", lambda: num(LINK, "heldCount(uint256)(uint256)", K), 1)
refused("a THlNK sent without its royalties", "RoyaltyNotPaid(uint256)", SELLER, LINK, "transferFrom(address,address,uint256)", SELLER, BUYER, K)
send("agent-8004", "offer the THlNK at 0.002 ETH", LINK, "setPrice(uint256,uint256)", K, PRICE); ST = call(LINK, "stateOf(uint256)(bytes32)", K)
refused("buying a THlNK with other contents than it has", "StateChanged(uint256,bytes32)", BUYER, LINK, "buy(uint256,bytes32,uint256)", K, sh("cast", "keccak", "other"), PRICE, value=PRICE + MAX)
r = send("buyer-1", "buy the THlNK", LINK, "buy(uint256,bytes32,uint256)", K, ST, PRICE, value=PRICE + MAX); check(f"bankon.eth is owed the φ fee on the THlNK's gas: {phi(218000, paid(r))} wei", lambda: num(LINK, "balanceDue(address)(uint256)", BANKON), phi(218000, paid(r))); check("buyer-1 holds the THlNK", lambda: call(LINK, "ownerOf(uint256)(address)", K), BUYER)
check("the second author is owed 10% of their third", lambda: num(LINK, "balanceDue(address)(uint256)", BUYER), PRICE // 3 * 1000 // 10000)
send("buyer-1", "take THOT8 out of it", LINK, "takeOut(uint256,uint256,address)", K, T8, BUYER, value=MAX); check("THOT8 went with the THlNK to its buyer", lambda: call(THOT, "ownerOf(uint256)(address)", T8), BUYER)

# a sealed THOT: really encrypted, sold with its key, opened by the buyer from chain data
def seal_to(pub, key):
    e = X25519PrivateKey.generate(); k = hashlib.sha256(e.exchange(X25519PublicKey.from_public_bytes(pub)) + pub).digest(); return e.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw) + ChaCha20Poly1305(k).encrypt(b"\0" * 12, key, None)
def open_with(priv, env):
    pub = priv.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw); return ChaCha20Poly1305(hashlib.sha256(priv.exchange(X25519PublicKey.from_public_bytes(env[:32])) + pub).digest()).decrypt(b"\0" * 12, env[32:], None)
pk = {n: X25519PrivateKey.generate() for n in ("agent-8004", "buyer-1")}; pub = {n: p.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw) for n, p in pk.items()}; hx = lambda b: "0x" + b.hex()
secret = b"private field of a THOT, rehearsed on Base Sepolia, run " + run_id.encode(); ck = os.urandom(32); nonce = os.urandom(12); cipher = nonce + ChaCha20Poly1305(ck).encrypt(nonce, secret, None); cloc = "data:application/octet-stream;base64," + base64.b64encode(cipher).decode()
TS = anchor("agent-8004", "anchor an encrypted THOT, guarded by THOTSeal", SELLER, cipher, [0, 0, 0, 0], 0, guard=SEAL, loc=cloc); scheme = sh("cast", "keccak", "chacha20poly1305+x25519-sha256")
for n in pk: send(n, f"{n} publishes a reading key", SEAL, "setReadingKey(bytes)", hx(pub[n]))
send("agent-8004", "seal the private field", SEAL, "seal(uint256,bytes32,bytes32,bytes32,string,bytes)", TS, hx(hashlib.sha256(cipher).digest()), hx(hashlib.sha256(os.urandom(32) + secret).digest()), scheme, cloc, hx(seal_to(pub["agent-8004"], ck)))
send("agent-8004", "approve THOTSeal on it", THOT, "approve(address,uint256)", SEAL, TS); refused("selling the sealed THOT without its key", "Guarded(uint256,address)", SELLER, THOT, "setPrice(uint256,uint256)", TS, PRICE)
dl = int(sh("cast", "block", "latest", "-f", "timestamp", "--rpc-url", RPC)) + 7200; send("buyer-1", "offer 0.002 ETH for the sealed THOT", SEAL, "offer(uint256,uint40)", TS, dl, value=PRICE); OID = fresh(SEAL, "offerCount()(uint256)")
env = seal_to(pub["buyer-1"], ck); assert ChaCha20Poly1305(open_with(pk["buyer-1"], env)).decrypt(cipher[:12], cipher[12:], None) == secret  # what an oracle checks before it signs
dg = call(SEAL, "deliveryDigest(uint256,uint256,address,address,bytes32,bytes32,uint256)(bytes32)", TS, 1, SELLER, BUYER, sh("cast", "keccak", hx(pub["buyer-1"])), sh("cast", "keccak", hx(env)), OID); proof = sh("cast", "wallet", "sign", "--no-hash", dg, *wallet("oracle-0ac1e"))
refused("a delivery with another key than the oracle checked", "BadDeliveryProof()", SELLER, SEAL, "fill(uint256,bytes,bytes)", OID, hx(os.urandom(80)), proof)
send("agent-8004", "deliver: payment, royalty, key and token in one transaction", SEAL, "fill(uint256,bytes,bytes)", OID, hx(env), proof); check("buyer-1 holds the sealed THOT", lambda: call(THOT, "ownerOf(uint256)(address)", TS), BUYER)
got = bytes.fromhex(call(SEAL, "sealedKeyOf(uint256,uint256,address)(bytes)", TS, 1, BUYER)[2:]); c = base64.b64decode(call(THOT, "locatorAt(uint256,uint256)(string)", TS, 0).strip('"').split(",")[1]); check("buyer-1 reads the private field from chain data alone", ChaCha20Poly1305(open_with(pk["buyer-1"], got)).decrypt(c[:12], c[12:], None) == secret, True)

# the money
for name, at in (("THOT_v3", THOT), ("THlNK", LINK), ("THOTSeal", SEAL)): check(f"{name} holds exactly what it owes", lambda at=at: int(sh("cast", "balance", at, "--rpc-url", RPC)) - sum(num(at, "balanceDue(address)(uint256)", a) for a in (SELLER, BUYER, BANKON)), 0)
for n, name, at in (("agent-8004", "THOT_v3", THOT), ("agent-8004", "THlNK", LINK), ("agent-8004", "THOTSeal", SEAL), ("buyer-1", "THlNK", LINK)): send(n, f"{n} withdraws from {name}", at, "withdraw(address)", who[n])
owed = {n: num(a, "balanceDue(address)(uint256)", BANKON) for n, a in (("THOT_v3", THOT), ("THlNK", LINK))}
C = {k: v for k, v in D.items() if isinstance(v, str) and v.startswith("0x") and len(v) == 42 and v.lower() not in (SELLER.lower(), BANKON.lower(), ORACLE.lower(), FACTORY.lower())}; C["THOTSeal"] = SEAL
out = {"network": "a local copy of Base Sepolia: NOT a public network" if FORK else "Base Sepolia", "chainId": 84532, "utc": time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()), "deployer": SELLER, "overlord": BANKON, "oracle": ORACLE, "buyer": BUYER, "contracts": C,
       "tokens": {"agent": TID, "agentAccount": ACCT, "THOT8": str(T8), "THOT64": str(T64), "THOT512": str(T512), "sealed": str(TS), "THlNK": K}, "platformOwedWei": owed, "transactions": txs, "checks": checks}
Path(E["OUT"]).write_text(json.dumps(out, indent=1) + "\n"); bad = [c for c in checks if not c["ok"]]
print(f"{len(txs)} transactions, {sum(t['gas'] for t in txs):,} gas; {len(checks) - len(bad)} of {len(checks)} checks hold; wrote {E['OUT']}"); raise SystemExit(1 if bad else 0)
