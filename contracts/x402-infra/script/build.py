#!/usr/bin/env python3
"""build.py: the x402 infrastructure calls for 0G Aristotle and Injective, signed by mindx.eth. 2026-12-14.
Inputs are upstream's own bytes: MetaMask delegation-framework's Ethereum broadcast (DelegationManager,
EIP7702StatelessDeleGator) and coinbase/x402's exact-proxy-initcode.hex. Only constructor arguments change:
the DelegationManager's owner becomes mindx.eth, and the DeleGator points at that DelegationManager.
Each call goes to the CREATE2 proxy (0x4e59…956C); data = salt ++ init code. Writes calls/calls.json."""
import json, subprocess, pathlib
H = pathlib.Path(__file__).resolve().parent.parent
NICK = "0x4e59b44847b379578588920cA78FbF26c0B4956C"
MINDX = "0x92d7795EF1e654543b15a3945ABe9a6B620b4871"           # mindx.eth (ENSv2 findOwner, 2026-12-14)
MM_OWNER = "b0403b32f54d0bd752113f4009e8b534c6669f44"           # MetaMask's deployer, the owner in their bytes
MM_DM = "db9b1e94b5b69df7e401ddbede43491141047db3"
ENTRYPOINT = "0000000071727de22e5e9d8baf0edac6f37da032"         # ERC-4337 v0.7, present on both chains
X402_SALT = "0000000000000000000000000000000000000000000000003000000007263b0e"

def c2(data):  # address CREATE2 gives for salt ++ initcode
    salt, init = data[:64], data[64:]
    h = subprocess.check_output(["cast", "keccak", "0x" + init], text=True).strip()
    return subprocess.check_output(["cast", "create2", "--deployer", NICK, "--salt", "0x" + salt, "--init-code-hash", h], text=True).split()[-1]
def swap_tail(data, old, new):
    assert data.endswith(old), "upstream bytes changed: refusing"; return data[: len(data) - len(old)] + new
pad = lambda a: a.lower().replace("0x", "").rjust(64, "0")

dm0 = (H / "calls/metamask-DelegationManager.input.hex").read_text().strip()
sd0 = (H / "calls/metamask-EIP7702StatelessDeleGator.input.hex").read_text().strip()
xp = X402_SALT + (H / "calls/x402-exact-proxy.initcode.hex").read_text().strip().removeprefix("0x")
# the upstream bytes still give upstream's addresses, or nothing is written
assert c2(dm0).lower() == "0x" + MM_DM, c2(dm0)
assert c2(sd0).lower() == "0x63c0c19a282a1b52b07dd5a65b58948a07dae32b", c2(sd0)
assert c2(xp).lower() == "0x402085c248eea27d92e8b30b2c58ed07f9e20001", c2(xp)
dm = swap_tail(dm0, pad(MM_OWNER), pad(MINDX)); DM = c2(dm)
sd = swap_tail(sd0, pad(MM_DM) + pad(ENTRYPOINT), pad(DM) + pad(ENTRYPOINT)); SD = c2(sd)
step = lambda n, what, data, at: {"n": n, "what": what, "to": NICK, "data": "0x" + data, "value": "0x0", "address": at}
out = {"signer": MINDX, "signerName": "mindx.eth", "create2": NICK, "delegationManager": DM, "statelessDeleGator": SD,
       "x402ExactPermit2Proxy": c2(xp),
       "chains": {
         "16661": {"name": "0G Aristotle", "rpc": "https://evmrpc.0g.ai", "steps": [
             step(1, "DelegationManager, owner mindx.eth", dm, DM),
             step(2, "EIP7702StatelessDeleGator on that DelegationManager (for bankon.eth on 0G)", sd, SD)]},
         "1776": {"name": "Injective", "rpc": "https://sentry.evm-rpc.injective.network", "steps": [
             step(1, "x402ExactPermit2Proxy at its usual address (no owner)", xp, c2(xp)),
             step(2, "DelegationManager, owner mindx.eth (smart accounts only: Injective ignored 7702 in a test)", dm, DM)]}}}
(H / "calls/calls.json").write_text(json.dumps(out, indent=1) + "\n")
print("DelegationManager", DM, "· StatelessDeleGator", SD, "· x402 proxy", out["x402ExactPermit2Proxy"])
