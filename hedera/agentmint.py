#!/usr/bin/env python3
"""agentmint: agent-8004 mints its own iNFT_7857 through Agency on Hedera testnet and opens its ERC-6551 account.

  python3 -I hedera/agentmint.py status
  python3 -I hedera/agentmint.py mint            # dry run: the spec, the fee quote, an eth_call simulation, gas
  python3 -I hedera/agentmint.py mint --broadcast
  python3 -I hedera/agentmint.py bind --broadcast   # later, once the ERC-8004 agentId exists (one-shot per token)

Why the agent can do this itself (read 2026-12-03, contracts/inft4/src/Agency.sol):
  createAgency(AgencyParams, AgentSpec[]) :166 has no role check: anyone who pays the stated fee gets an agency. Agency
  holds MINTER_ROLE on iNFT_7857 (stage 5 of the deploy, read back on chain) and mints each agent to itself; the parent
  token goes to AgencyParams.owner (:231). The owner then calls releaseAgent(agencyId, tokenId) :409 and receives the
  agent token. The fee (goldenFee of CREATION_GAS_UNITS and of SEAT_GAS_UNITS x gas price, :54/:50, Fee.sol:82) goes
  to the fee recipient, bankon.eth; overpayment is refunded (:256). bankon.eth's key is not needed.

Steps on --broadcast, each signed with agent-8004's keystore (password from the BANKON vault, shredded after):
  1. Agency.createAgency({owner: agent-8004, identity: 0, royaltyPolicy: 0, label}, [one OPEN agent]), value = 2x quote
  2. Agency.releaseAgent(agencyId, tokenId)                       -> the iNFT is agent-8004's
  3. ERC6551Registry.createAccount(iNFTAccount, 0, 296, iNFT_7857, tokenId) -> the agent's token-bound account
  4. iNFT_7857.bindAgentId(tokenId, "<ERC-8004 agentId>")          only if hedera/deployments/296-erc8004.json exists
The agent spec is OPEN (no sealed key: nothing is sealed, and the contract refuses a fabricated hash). contentRoot and
metadataRoot are keccak256 of the agent's ERC-8004 registration file, so the token commits to the same file the
IdentityRegistry holds. Limits come from hedera/agentdeploy.json (per-step HBAR, balance floor); Hedera testnet only.
Receipt: hedera/deployments/296-agent-inft.json; every transaction and the account go into testnet/proof.json.
"""
import contextlib, json, os, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agentdeploy as AD  # noqa: E402  (shared guards: chain 296, vault password, rpc, mirror, limits)

ROOT = AD.ROOT
SUITE = json.loads((ROOT / "hedera" / "deployments" / "296.json").read_text())
INFT, AGENCY, REGISTRY, IMPL = SUITE["iNFT_7857"], SUITE["Agency"], SUITE["ERC6551Registry"], SUITE["iNFTAccount"]
REG_FILE = ROOT / "agent" / "registration" / "agent-8004.json"
ERC8004 = ROOT / "hedera" / "deployments" / "296-erc8004.json"
OUT = ROOT / "hedera" / "deployments" / "296-agent-inft.json"
HOST = "https://agents.agenticplace.pythai.net"
TINYBAR_WEI = 10**10  # msg.value: weibar on the RPC wire, tinybar inside the EVM (docs/reference/HEDERA_DEPLOY.md, the unit trap)
FEE_PER_HBAR = 10**8  # Agency.quote() answers in tinybar on Hedera

# Fork rehearsal (test/run/agentmint-fork.sh): AGENTMINT_FORK=1 against a LOCAL anvil fork of 296 only. The agent is
# impersonated (cast send --unlocked): no key is loaded and no chain-296 transaction is ever signed. Anvil is plain EVM,
# so there is no weibar/tinybar conversion: quote() answers in wei and msg.value is sent as is. Receipts go to
# AGENTDEPLOY_OUT (agentdeploy redirects proof.json there too), never into the repo.
FORK = os.environ.get("AGENTMINT_FORK") == "1"
if FORK:
    if not AD.RPC.startswith(("http://127.0.0.1:", "http://localhost:")) or not os.environ.get("AGENTDEPLOY_OUT"):
        AD.die("AGENTMINT_FORK=1 needs HEDERA_RPC_URL on 127.0.0.1 and AGENTDEPLOY_OUT")
    TINYBAR_WEI, FEE_PER_HBAR = 1, 10**18
    _o = Path(os.environ["AGENTDEPLOY_OUT"])
    OUT, ERC8004 = _o / "296-agent-inft.json", Path(os.environ.get("AGENTMINT_ERC8004", _o / "296-erc8004.json"))

PARAMS_T = "(address,address,address,string)"
SPEC_T = "(bytes32,string,bytes32,uint256,uint8,string,bool,bytes32,bytes,bool)"
CREATE_SIG = f"createAgency({PARAMS_T},{SPEC_T}[])"
TOPIC_AGENCY = AD.keccak_hex("AgencyCreated(uint256,address,uint256,uint256,address)")
TOPIC_OPEN = AD.keccak_hex("OpenAgentMinted(uint256,bytes32,address)")


def cast_call(to, sig, *args, frm=None, value=None):
    cmd = ["cast", "call", to, sig, *args, "--rpc-url", AD.RPC]
    if frm:
        cmd += ["--from", frm]
    if value:
        cmd += ["--value", str(value)]
    return AD.sh(cmd)


def spec(me):
    if not REG_FILE.exists():
        AD.die(f"missing {AD._rel(REG_FILE)}: run `cd agent && node --import tsx src/tools/registration.ts` first")
    raw = REG_FILE.read_bytes()
    root = AD.keccak_hex("0x" + raw.hex())
    meta = AD.keccak_hex("0x" + (b"agent-8004/metadata/" + raw).hex())
    uri = f"{HOST}/.well-known/agent-registration.json"
    agent = f"({root},{uri},{meta},1024,1,{uri},false,0x{'0' * 64},0x,false)"
    params = f"({me},0x{'0' * 40},0x{'0' * 40},agent-8004)"
    return params, f"[{agent}]", root


def quote_tinybar():
    gp = int(AD.rpc("eth_gasPrice", []), 16)
    out = AD.sh(["cast", "call", AGENCY, "quote(uint256,address)(uint256,uint256,uint256,uint256)", "1", "0x" + "0" * 40,
                 "--gas-price", str(gp), "--from", AD.agent_address(), "--rpc-url", AD.RPC]).split("\n")
    return int(out[3].split()[0])


def owned_tokens(me):
    return int(cast_call(INFT, "balanceOf(address)(uint256)", me).split()[0])


def cmd_status(_a):
    AD.guard_chain()
    me = AD.agent_address()
    print(f"agent         {me}; balance {AD.balance_weibar(me) / AD.WEIBAR_PER_HBAR:,.4f} HBAR")
    print(f"suite         iNFT_7857 {INFT} · Agency {AGENCY} · ERC6551Registry {REGISTRY} · iNFTAccount {IMPL}")
    print(f"paused        Agency {cast_call(AGENCY, 'paused()(bool)')} · iNFT {cast_call(INFT, 'paused()(bool)')}")
    print(f"iNFTs held    {owned_tokens(me)} (agent tokens; agency parents are Agency ERC-721s)")
    print(f"fee quote     {quote_tinybar():,} tinybar for one agent (refund of any overpayment)")
    print(f"ERC-8004 id   {json.loads(ERC8004.read_text())['agentId'] if ERC8004.exists() else 'not registered yet (bind waits)'}")
    if OUT.exists():
        r = json.loads(OUT.read_text())
        print(f"minted        token {r['tokenId']} · agency {r['agencyId']} · TBA {r['tba']}")


def send(to, sig, *args, value=None, pw=None, label=""):
    if FORK:
        cmd = ["cast", "send", to, sig, *args, "--unlocked", "--from", AD.agent_address(), "--rpc-url", AD.RPC, "--json"]
    else:
        ks = AD.VAULT / "keystore" / AD.SIGNER
        cmd = ["cast", "send", to, sig, *args, "--keystore", str(ks), "--password-file", pw, "--rpc-url", AD.RPC, "--json"]
    if value:
        cmd += ["--value", str(value)]
    out = json.loads(AD.sh(cmd))
    if out.get("status") not in ("0x1", 1, "1"):
        AD.die(f"{label}: {out.get('transactionHash')} reverted")
    tid = None if FORK else AD.mirror_tx_id(out["transactionHash"])[0]  # a fork tx never reaches the mirror
    print(f"sent          {label}: {out['transactionHash']} = {tid or 'no Hedera id (fork)'}; {int(out['gasUsed'], 16):,} gas")
    return out, tid


def mirror_contract_id(addr):
    for _ in range(10):  # the mirror lags the relay by a few seconds
        st, c = AD.http(f"{AD.MIRROR}/contracts/{addr}")
        if st == 200 and c.get("contract_id"):
            return c["contract_id"]
        time.sleep(3)
    return None


def topic_val(logs, topic, idx, addr):
    for l in logs:
        if l["address"].lower() == addr.lower() and l["topics"][0].lower() == topic.lower():
            return int(l["topics"][idx], 16)
    AD.die(f"event {topic[:10]} not found in the receipt")


def cmd_mint(a):
    L = AD.CFG["limits"]
    AD.guard_chain()
    me = AD.agent_address()
    if OUT.exists():
        AD.die(f"already minted: {AD._rel(OUT)} (one agent token for agent-8004)")
    params, agents, root = spec(me)
    if cast_call(INFT, "paused()(bool)") != "false" or cast_call(AGENCY, "paused()(bool)") != "false":
        AD.die("iNFT_7857 or Agency is paused")
    q = quote_tinybar()
    value = 2 * q * TINYBAR_WEI
    print(f"spec          OPEN agent; contentRoot {root} (keccak of agent/registration/agent-8004.json); dimensions 1024; tokenURI {HOST}/.well-known/agent-registration.json")
    print(f"fee           quote {q:,} {'wei (fork)' if FORK else 'tinybar'} ({q / FEE_PER_HBAR:.6f} HBAR); sending 2x, the rest is refunded")
    sim = cast_call(AGENCY, f"{CREATE_SIG}(uint256,uint256[])", params, agents, frm=me, value=value)
    print(f"simulate      createAgency -> agencyId, tokenIds = {sim.replace(chr(10), ' ')}")
    gas = int(AD.sh(["cast", "estimate", AGENCY, CREATE_SIG, params, agents, "--from", me, "--value", str(value), "--rpc-url", AD.RPC]))
    price = int(AD.rpc("eth_gasPrice", []), 16)
    cost = gas * price / AD.WEIBAR_PER_HBAR + 2 * q / FEE_PER_HBAR
    bal = AD.balance_weibar(me) / AD.WEIBAR_PER_HBAR
    print(f"estimate      createAgency {gas:,} gas, at most {cost:.4f} HBAR incl. the value sent; then release, createAccount (and bind) ~0.1–0.5 HBAR each")
    if gas > min(L["maxGasPerDeploy"], AD.HEDERA_GAS_CAP) or cost > L["maxHbarPerDeploy"] or bal - cost - 2 < L["balanceFloorHbar"]:
        AD.die("refused by the limits in hedera/agentdeploy.json")
    if not a.broadcast:
        print("dry run       nothing signed. Add --broadcast to mint, release, open the account (and bind if registered).")
        return
    rec = {"chainId": 296, "agent": me, "iNFT_7857": INFT, "Agency": AGENCY, "contentRoot": root, "txs": []}
    proof = json.loads(AD.PROOF.read_text())
    with (contextlib.nullcontext(None) if FORK else AD.VaultPassword()) as pw:
        out, tid = send(AGENCY, CREATE_SIG, params, agents, value=value, pw=pw, label="createAgency")
        agency_id = topic_val(out["logs"], TOPIC_AGENCY, 1, AGENCY)
        token_id = topic_val(out["logs"], TOPIC_OPEN, 1, INFT)
        rec.update(agencyId=agency_id, tokenId=token_id); rec["txs"].append({"call": "createAgency", "evmHash": out["transactionHash"], "hederaTxId": tid})
        out, tid = send(AGENCY, "releaseAgent(uint256,uint256)", str(agency_id), str(token_id), pw=pw, label="releaseAgent")
        rec["txs"].append({"call": "releaseAgent", "evmHash": out["transactionHash"], "hederaTxId": tid})
        owner = cast_call(INFT, "ownerOf(uint256)(address)", str(token_id))
        if owner.lower() != me.lower():
            AD.die(f"token {token_id} is owned by {owner} after release, not the agent")
        tba = cast_call(REGISTRY, "account(address,bytes32,uint256,address,uint256)(address)", IMPL, "0x" + "0" * 64, "296", INFT, str(token_id))
        out, tid = send(REGISTRY, "createAccount(address,bytes32,uint256,address,uint256)", IMPL, "0x" + "0" * 64, "296", INFT, str(token_id), pw=pw, label="createAccount")
        rec["txs"].append({"call": "createAccount", "evmHash": out["transactionHash"], "hederaTxId": tid})
        if AD.wait_for_code(tba) in ("0x", "0x0"):
            AD.die(f"createAccount succeeded but {tba} has no code yet: check HashScan")
        rec["tba"] = tba
        print(f"minted        iNFT_7857 #{token_id} (agency #{agency_id}) owned by agent-8004; TBA {tba} (token() = {cast_call(tba, 'token()(uint256,address,uint256)').replace(chr(10), ' ')})")
    rec["at"] = int(time.time())
    OUT.write_text(json.dumps(rec, indent=2) + "\n")
    for t in rec["txs"]:
        if t["hederaTxId"]:
            proof["transactions"].append({"network": "hedera-testnet", "id": t["hederaTxId"], "what": f"agentmint: {t['call']} (iNFT_7857 #{token_id}, agency #{agency_id}); EVM {t['evmHash'][:10]}…", "expect": "ETHEREUMTRANSACTION", "evidence": "hedera/deployments/296-agent-inft.json"})
    proof["contracts"].append({"network": "hedera-testnet", "address": tba, "name": f"agent-8004 TBA (iNFT_7857 #{token_id})", "owner": "ours", "status": "deployed",
                               "role": "agent-8004's ERC-6551 token-bound account (iNFTAccount proxy); ENSIP-28 account", "deployTx": rec["txs"][2]["hederaTxId"], "hederaId": None if FORK else mirror_contract_id(tba), "evidence": "hedera/deployments/296-agent-inft.json"})
    AD.PROOF.write_text(json.dumps(proof, indent=2) + "\n")
    print(f"receipt       {AD._rel(OUT)}; {AD._rel(AD.PROOF)} updated")
    if ERC8004.exists():
        cmd_bind(a)


def cmd_bind(a):
    AD.guard_chain()
    if not OUT.exists() or not ERC8004.exists():
        AD.die("bind needs both the mint receipt and hedera/deployments/296-erc8004.json")
    rec = json.loads(OUT.read_text())
    agent_id = str(json.loads(ERC8004.read_text())["agentId"])
    if rec.get("boundAgentId"):
        AD.die(f"already bound to {rec['boundAgentId']} (one-shot)")
    print(f"bind          iNFT_7857 #{rec['tokenId']} -> ERC-8004 agentId {agent_id} (one-shot: it can never be changed)")
    if not a.broadcast:
        print("dry run       nothing signed. Add --broadcast.")
        return
    with (contextlib.nullcontext(None) if FORK else AD.VaultPassword()) as pw:
        out, tid = send(INFT, "bindAgentId(uint256,string)", str(rec["tokenId"]), agent_id, pw=pw, label="bindAgentId")
    rec["boundAgentId"] = agent_id
    rec["txs"].append({"call": "bindAgentId", "evmHash": out["transactionHash"], "hederaTxId": tid})
    OUT.write_text(json.dumps(rec, indent=2) + "\n")
    if tid:
        proof = json.loads(AD.PROOF.read_text())
        proof["transactions"].append({"network": "hedera-testnet", "id": tid, "what": f"agentmint: bindAgentId(#{rec['tokenId']}, {agent_id}); EVM {out['transactionHash'][:10]}…", "expect": "ETHEREUMTRANSACTION", "evidence": "hedera/deployments/296-agent-inft.json"})
        AD.PROOF.write_text(json.dumps(proof, indent=2) + "\n")


def main():
    import argparse
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    s = p.add_subparsers(dest="cmd", required=True)
    s.add_parser("status")
    for n in ("mint", "bind"):
        x = s.add_parser(n); x.add_argument("--broadcast", action="store_true")
    a = p.parse_args()
    {"status": cmd_status, "mint": cmd_mint, "bind": cmd_bind}[a.cmd](a)


if __name__ == "__main__":
    main()
