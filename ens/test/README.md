# ens/test

| File | What it checks | Needs |
|---|---|---|
| [`run.sh`](run.sh) | the offline suite: the script's self-test, the vectors, and the ABI check. 28 checks | nothing: no RPC, no key |
| [`abi-check.sh`](abi-check.sh) | every function the script calls exists, with the same argument types, in the ABI deployed on Sepolia | a local copy of the ENSv2 deployment artifacts; skipped when absent |
| [`vectors.json`](vectors.json) | 6 known-answer vectors for the encodings | |
| [`rehearse-fork.sh`](rehearse-fork.sh) | spawn, prune and the minting service on a fork of Sepolia. 34 checks | `anvil`, a Sepolia RPC to fork |
| [`rehearse-mainnet-fork.sh`](rehearse-mainnet-fork.sh) | `bankon.eth` moved to ENSv2 and `agent-8004.bankon.eth` created, on a fork of mainnet. 26 checks | `anvil`, a mainnet RPC to fork |
| [`rehearse-bankon-names-mainnet.sh`](rehearse-bankon-names-mainnet.sh) | Paid `yourname.bankon.eth` the ENSv2 way, on a fork of mainnet: `bankon.eth` migrates, gets a UserRegistry from UserRegistryFactory, `AgentNames` is put in front, a buyer mints by paying. 65 checks | `anvil`, `forge`, a mainnet RPC to fork |
| [`rehearse-name-desk.sh`](rehearse-name-desk.sh) | the NameDesk contract for `bankon.eth` subnames on a fork of mainnet: deploy, approve, register, every refusal, both ways to stop it. 37 checks | `anvil`, `forge`, a mainnet RPC to fork |
| [`rehearse-name-escrow.sh`](rehearse-name-escrow.sh) | the NameEscrow contract on a local chain: prices, pending, accept, reject with refund, refund after 7 days, who may decide, paying on another's behalf. 66 checks | `anvil`, `forge`; no RPC |
| [`rehearse-bankon-sepolia.sh`](rehearse-bankon-sepolia.sh) | `bankon.eth` on a fork of Sepolia ENSv2: subnames with no expiry, reserved labels, a desk that can only register, what a malicious subname owner cannot do, and what the holder gives up for good (38 checks) |
| [`rehearse-free-names.sh`](rehearse-free-names.sh) | free names through the FreeNames resolver and a local gateway on a fork of Sepolia: the 10-character rule on chain and off, a name served from Hedera testnet, edit and removal by the desk, a wrong signer refused, and a paid name out of the gateway's reach (45 checks) |
| [`rehearse-mint-pai.sh`](rehearse-mint-pai.sh) | mintPAI on a fork of Base Sepolia against the live CreditWell, swapPAI and Uniswap pool: pay in ETH, USDC and PAI, refund on rejection, payout on acceptance. 27 checks | `anvil`, `forge`, a Base Sepolia RPC to fork |
| [`rehearse-mindx-mainnet.sh`](rehearse-mindx-mainnet.sh) | opening `yourname.mindx.eth` on a fork of mainnet with one signer, the mindx.eth wallet: what it, a buyer and an outsider can and cannot do, sovereign names, the payee, redeeming and rescuing, and contracts the minter owns. 171 checks | `anvil`, `jq`, a mainnet RPC to fork |
| [`mindx-login-fork.mjs`](mindx-login-fork.mjs) | mindx.eth signs in, is recognised and mints for itself and for a client while public minting is closed: the real sign-in server, real signatures, a real browser. On the fork mindx.eth is handed to a key made by the test. 25 checks | `anvil`, Brave or Chrome |
| [`../contracts/test/sovereign_execute.t.sol`](../contracts/test/sovereign_execute.t.sol) | attacks on the minter's `execute`, after the exact launch transactions: random calls, a hostile owned contract, names pushed in. 15 Foundry tests, about 8 minutes | `forge`, a mainnet RPC to fork |
| [`../contracts/test/sovereign_names.t.sol`](../contracts/test/sovereign_names.t.sol) | the whole minter: labels, prices, rights, removal, sovereign names, money, odd tokens, the end of mindx.eth and of a name, and a random market that checks who owns what and what is held. 23 Foundry tests | `forge`, a mainnet RPC to fork |
| [`mindx-opener-fork.mjs`](mindx-opener-fork.mjs) | the gated names page: its nine transactions, another payee, Redeem, closing. 28 checks | `anvil`, jsdom |
| [`mindx-page-fork.mjs`](mindx-page-fork.mjs) | the public names page: mint, sovereign, issue, remove. 86 checks | `anvil`, jsdom |
| [`subminter-fork.mjs`](subminter-fork.mjs) | the importable subminter (`ens/subminter/`): module, agent over MCP, iframe. 44 checks | `anvil`, Brave or Chrome |
| [`lib-fork.sh`](lib-fork.sh) | shared by the two rehearsals: starts the fork, impersonates the sender | |
| [`logs/`](logs/README.md) | dated results | |

```bash
ens/test/run.sh
ens/test/rehearse-fork.sh
ens/test/rehearse-mainnet-fork.sh
ens/test/rehearse-name-desk.sh
ens/test/rehearse-name-escrow.sh
ens/test/rehearse-mint-pai.sh
ens/test/rehearse-bankon-sepolia.sh
ens/test/rehearse-free-names.sh
```
Run one rehearsal at a time; each starts its own `anvil`.

**What a rehearsal proves:** the script runs in its dry-run mode against the fork, and the rehearsal sends exactly the `to` and `calldata` it prints, from an impersonated account. So the bytes the operator would sign are the bytes that were tried. Nothing is sent to a real network and no key is used.

The name desk's rules are tested with the agent: `agent/test/names.test.ts` (12 tests) and `agent/test/ens-resolve.test.ts` (3). See [`../NAME_DESK.md`](../NAME_DESK.md).
