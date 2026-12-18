#!/usr/bin/env python3
"""D_storm.py: THOT v3 and THOTSeal under load on a real anvil node: many wallets, many transactions in one block.

  anvil --accounts 60 --balance 100000 --port 8599 --gas-limit 300000000 --code-size-limit 60000 &
  python3 test/hostile/anvil/D_storm.py http://127.0.0.1:8599 [rounds] [seed]

Only a local node: it refuses any RPC that does not answer anvil_nodeInfo. Needs `cast`, and `forge build` done.
Each round queues a random mix from 50 wallets, mines it as ONE block, then checks the books to the wei. The
sale rounds race two buyers, a price change and a second sale of the same THOT inside that block."""
import json, random, subprocess, sys, time, urllib.request
URL = sys.argv[1]; ROUNDS = int(sys.argv[2]) if len(sys.argv) > 2 else 40; rnd = random.Random(int(sys.argv[3]) if len(sys.argv) > 3 else 1)
def many(calls):
    q = [{"jsonrpc": "2.0", "id": i, "method": m, "params": p} for i, (m, p) in enumerate(calls)]
    r = urllib.request.urlopen(urllib.request.Request(URL, json.dumps(q).encode(), {"Content-Type": "application/json"}), timeout=180)
    return [x for x in sorted(json.load(r), key=lambda x: x["id"])]
def rpc(m, *p):
    x = many([(m, list(p))])[0]
    if "error" in x: raise SystemExit(f"{m}: {x['error']}")
    return x["result"]
sh = lambda *a: subprocess.run(a, capture_output=True, text=True, check=True).stdout.strip()
rpc("anvil_nodeInfo"); ACC = rpc("eth_accounts"); ADMIN, PLAT, ORACLE, *W = ACC[:53]
word = lambda x: (int(x, 16) if isinstance(x, str) else int(x)).to_bytes(32, "big").hex()
SEL = {}
def sel(s):
    if s not in SEL: SEL[s] = sh("cast", "sig", s)
    return SEL[s]
def call(to, s, *a): return rpc("eth_call", {"to": to, "data": sel(s) + "".join(map(word, a))}, "latest")
def send_all(txs):
    rs = many([("eth_sendTransaction", [{"from": f, "to": to, "value": hex(v), "data": d, "gas": hex(g), "gasPrice": "0x77359400"}]) for f, to, v, d, g in txs])
    rpc("evm_mine"); hs = [r.get("result") for r in rs]; got = many([("eth_getTransactionReceipt", [h]) for h in hs if h]); it = iter(got)
    return [bool(h) and next(it)["result"]["status"] == "0x1" for h in hs]
def deploy(f, args):
    code = json.load(open(f"out/{f}.sol/{f}.json"))["bytecode"]["object"]; r = rpc("eth_sendTransaction", {"from": ADMIN, "data": code + args[2:], "gas": hex(12_000_000)}); rpc("evm_mine")
    return rpc("eth_getTransactionReceipt", r)["contractAddress"]
rpc("evm_setAutomine", False)
T = deploy("THOT_v3", sh("cast", "abi-encode", "c(string,string,address,address,uint256)", "THOT", "THOT", ADMIN, PLAT, "2000000000"))
S = deploy("THOTSeal", sh("cast", "abi-encode", "c(address,address,address)", T, ADMIN, ORACLE))
ASIG = "anchor(address,(bytes32,uint8,uint8,uint8,uint32[4],bytes32,bytes32,uint256,uint256,bytes32,address,uint96,uint16,address,string))"
def anchor(to, h, pol, fixed, bps, guard):
    head = [to, 64]; a = [h, 0, pol, 1, 8, 8, 8, 0, 0, 0, 0, 0, 0, 0, fixed, bps, guard, 18 * 32]
    return sel(ASIG) + "".join(map(word, head + a)) + word(9) + b"ar://load".hex().ljust(64, "0")
def blob(s, *a):  # (…words, bytes): one trailing bytes argument
    b = a[-1]; return sel(s) + "".join(map(word, list(a[:-1]) + [32 * len(a)])) + word(len(b)) + b.hex().ljust((len(b) + 31) // 32 * 64, "0")
idof = lambda w, h: int(call(T, "idOf(address,address,bytes32,bytes32,bytes32,bytes32)", w, w, h, 0, 0, 0), 16)
val = lambda to, s, *a: int(call(to, s, *a), 16); addr = lambda to, s, *a: "0x" + call(to, s, *a)[-40:]
E18 = 10**18; FEE = 16180339887498  # φ/10 of 0.0001: 120,000 gas at 2 gwei costs 0.00024
if val(T, "phiFee(uint256)", 120000) != FEE: raise SystemExit("the φ fee is not what the rule gives")
LIVE = []; n = sent = landed = blocks = 0; bad = []; races = raced_ok = 0; t0 = time.time(); kinds = {}
def books(where):
    for c in (T, S):
        owed = sum(int(x["result"], 16) for x in many([("eth_call", [{"to": c, "data": sel("balanceDue(address)") + word(a)}, "latest"]) for a in ACC + [S]]))
        if c == S: owed += sum(int(x["result"][-64:], 16) for x in many([("eth_call", [{"to": S, "data": sel("offers(uint256)") + word(i)}, "latest"]) for i in range(1, val(S, "offerCount()") + 1)] or [("eth_call", [{"to": S, "data": sel("offers(uint256)") + word(0)}, "latest"])]))
        held = int(rpc("eth_getBalance", c, "latest"), 16)
        if held != owed: bad.append(f"{where}: {c} holds {held}, owes {owed}")
send_all([(w, S, 0, blob("setReadingKey(bytes)", bytes([7]) * 32), 200_000) for w in W])
for r in range(ROUNDS):
    # 1. fifty anchors in one block
    plan = []
    for w in W:
        n += 1; h = int.from_bytes(rnd.randbytes(31), "big") + 1; plan.append((w, h, rnd.choice([0, 0, 0, 1, 2]), rnd.choice([0, 10**15]), rnd.choice([0, 500, 2500])))
    ok = send_all([(w, T, 0, anchor(w, h, p, f, b, 0), 900_000) for w, h, p, f, b in plan]); sent += len(ok); landed += sum(ok)
    if not all(ok): bad.append(f"round {r}: {ok.count(False)} honest anchors failed")
    fresh = [(idof(w, h), w, p) for w, h, p, f, b in plan]
    again = send_all([(w, T, 0, anchor(w, h, p, f, b, 0), 900_000) for w, h, p, f, b in plan[:10]]); sent += 10
    if any(again): bad.append(f"round {r}: an anchor was accepted twice")
    # 2. prices
    sale = [(i, w, rnd.randrange(2 * 10**15, 3 * E18)) for i, w, p in fresh if p != 2]
    send_all([(w, T, 0, sel("setPrice(uint256,uint256)") + word(i) + word(v), 150_000) for i, w, v in sale]); sent += len(sale)
    # 3. the race: for each, two buyers, a thief, an unpaid move and (sometimes) a price change, shuffled into one block
    txs = []; tag = []
    for i, w, v in sale:
        b1, b2, thief = rnd.sample([x for x in W if x != w], 3)
        BUY = sel("buy(uint256,uint256)") + word(i) + word(v)
        mix = [(b1, T, v + FEE, BUY, 400_000, "buy"), (b2, T, v + FEE + 10**15, BUY, 400_000, "buy"),
               (thief, T, 0, sel("transferFrom(address,address,uint256)") + word(w) + word(thief) + word(i), 200_000, "steal"),
               (thief, T, v + FEE - 1, BUY, 400_000, "cheap")]
        if rnd.random() < .3: mix.append((w, T, 0, sel("setPrice(uint256,uint256)") + word(i) + word(v * 2), 150_000, "reprice"))
        rnd.shuffle(mix)
        for m in mix: txs.append(m[:5]); tag.append((i, m[5], m[0]))
    ok = send_all(txs); sent += len(ok); landed += sum(ok); wins = {}
    for (i, k, who), o in zip(tag, ok):
        kinds[k + (" in" if o else " refused")] = kinds.get(k + (" in" if o else " refused"), 0) + 1
        if o and k in ("steal", "cheap"): bad.append(f"round {r}: {k} went through on {i}")
        if o and k == "buy": wins.setdefault(i, []).append(who)
    for i, w, v in sale:
        races += 1; won = wins.get(i, []); o = addr(T, "ownerOf(uint256)", i).lower()
        if len(won) > 1 or o != (won[0] if won else w).lower(): bad.append(f"round {r}: {i} sold {len(won)} times, held by {o}")
        raced_ok += len(won) == 1
    # 4. royal tokens that did not sell never move unpaid; a paid one moves once
    roy = [(i, addr(T, "ownerOf(uint256)", i)) for i, w, p in fresh if p == 0][:15]
    due = [int(call(T, "royaltyDue(uint256,uint256)", i, 0)[2:66], 16) + int(call(T, "royaltyDue(uint256,uint256)", i, 0)[66:], 16) for i, _ in roy]
    mv = lambda i, o: sel("transferFrom(address,address,uint256)") + word(o) + word(W[0]) + word(i)
    if any(send_all([(o, T, 0, mv(i, o), 200_000) for i, o in roy])): bad.append(f"round {r}: moved unpaid")
    if any(send_all([(o, T, d - 1, sel("payRoyalty(uint256,uint256)") + word(i) + word(0), 200_000) for (i, o), d in zip(roy, due)])): bad.append(f"round {r}: underpaid royalty taken")
    if not all(send_all([(o, T, d, sel("payRoyalty(uint256,uint256)") + word(i) + word(0), 200_000) for (i, o), d in zip(roy, due)])): bad.append(f"round {r}: an honest royalty was refused")
    m = send_all([(o, T, 0, mv(i, o), 200_000) for i, o in roy for _ in (0, 1)]); sent += 5 * len(roy); landed += sum(m)
    for k, (i, o) in enumerate(roy):
        if m[2 * k:2 * k + 2] != [True, o.lower() == W[0].lower() and False]: bad.append(f"round {r}: one payment gave {m[2*k:2*k+2]}")
    # 5. withdrawals, everyone at once, twice each
    send_all([(a, T, 0, sel("withdraw(address)") + word(a), 100_000) for a in W[:25] + [PLAT] for _ in (0, 1)]); sent += 52
    books(f"round {r}")
print(json.dumps({"rounds": ROUNDS, "wallets": len(W), "transactions": sent, "thots": n, "races": races, "soldOnce": raced_ok, "outcomes": kinds, "seconds": round(time.time() - t0), "thot": T, "failures": bad[:20]}, indent=1))
sys.exit(1 if bad else 0)
