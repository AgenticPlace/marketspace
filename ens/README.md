# ENS contribution

> Prize pool: [ethglobal.com/events/agenticmarkets/prizes#ens](https://ethglobal.com/events/agenticmarkets/prizes#ens) · Track: **Best Integration of AI Agents with ENSv2**

> **Sepolia was redeployed (read 2026-12-15).** ENS replaced its ENSv2 contracts on Sepolia: a new ETHRegistry (`0x8883ad83d864b980e4e59616064435a3e4e13da0`), VerifiableFactory, PermissionedResolverImpl, UserRegistryImpl and payment tokens. `agenticplace.eth`, the test `bankon.eth` and their subnames exist only on the previous ETHRegistry (`0xd4eb…a8b4`), so the Universal Resolver no longer resolves them: `agent-8004.agenticplace.eth` returns no address. Our Sepolia contracts are still on chain; the names have to be registered again on the new deployment, and [`ens/config/sepolia.json`](config/sepolia.json) still lists the old addresses. Mainnet ENSv2 did not change.
>
> **On mainnet:** names for agents under mindx.eth, asked for, minted or issued from the marketspace's mindX tab: [MINDX_NAMES.md](MINDX_NAMES.md).

## What we are building with ENS
Every agent gets a name that others can find, verify and pay, and every record is read live; nothing is hard-coded.

| Need | ENS mechanism | Record |
|---|---|---|
| A fleet you can grow and prune | Subnames under one namespace on ENSv2 (Sepolia) | `<agent>.<namespace>.eth` |
| What the agent does, how to reach it | [ENSIP-26](https://docs.ens.domains/ensip/26) | `agent-context`, `agent-endpoint[mcp]`, `agent-endpoint[a2a]`, `agent-endpoint[web]` |
| Proof it is the registered agent | [ENSIP-25](https://docs.ens.domains/ensip/25) | `agent-registration[<ERC-7930 registry>][<agentId>] = "1"` → ERC-8004 entry |
| Accounts it operates | [ENSIP-28](https://docs.ens.domains/ensip/28) | `accounts[296]` plus EIP-712 consent proofs per account |
| How it wants to be paid | [ENSIP-31](https://docs.ens.domains/ensip/31) | `payment-preference` = HBAR on Hedera |
| The agent edits its own records | ENSv2 Enhanced Access Control | `PermissionedResolver.grantSetterRoles`, one resolver per agent |
| Minting as a service | ENSv2 Enhanced Access Control | `UserRegistry.grantRootRoles`: a service account may register and prune subnames of a name, and nothing else |
| Names anyone can buy | The agent's name desk, paid over x402 | `yourname.agenticplace.eth`, priced by length: [NAME_DESK.md](NAME_DESK.md) |

## Where it stands (2026-12-06)
- **Live on Sepolia since 2026-12-03:** `agenticplace.eth` and `agent-8004.agenticplace.eth`, 11 records, linked both ways with ERC-8004 agentId 222 on Hedera testnet. `agentens.sh verify` read all of it back on 2026-12-05 ([test/logs/2026-12-05/sepolia-verify.log](test/logs/2026-12-05/sepolia-verify.log)).
- **Rehearsed on a fork, not sent:** the spawn and prune of `agent-2.agenticplace.eth`, and the minting service.
- **Written, simulated on mainnet and rehearsed on a mainnet fork, not sent:** moving `bankon.eth` from ENSv1 to ENSv2 and creating `agent-8004.bankon.eth`. This is one-way and is the operator's decision.
- **Built and tested, nothing sold yet:** the [name desk](NAME_DESK.md). The agent quotes a subname, takes payment over x402 in USDC or HBAR, and records the order; a page (`www/names.html`) and plain HTTP for agents. Registering a paid name is a manual step.
- **Live on Sepolia since 2026-12-06 (a testnet copy, held by agent-8004):** `bankon.eth` on ENSv2 with `agenticplace.bankon.eth`, `agent8004.bankon.eth` and `inft.bankon.eth`; `www`, `admin` and `wallet` reserved on chain. How subname holders and the parent are protected: [`agents/bankon-sepolia/README.md`](agents/bankon-sepolia/README.md).
- **Built and rehearsed on a Sepolia fork, not deployed:** free `bankon.eth` names of 10 or more characters, kept by the desk and resolved through CCIP-Read, beside paid names on chain ([`NAME_DESK.md`](NAME_DESK.md#free-and-paid-two-tiers-with-different-promises)).
- **Live since 2026-12-06: names minted from the page.** AgentNames, an ENSv2 registrar on Sepolia (`0x2ECb07C042C1058Abe2285BBDa30d7bD853BD19E`), sells `yourname.agenticplace.eth` in one payment from the buyer's own wallet: the buyer receives the token and its own resolver. NameMint does the same for the real `bankon.eth` on Ethereum and is rehearsed, not deployed: [NAME_MINT.md](NAME_MINT.md). The state of `bankon.eth` on Ethereum and the steps for its holder: [HANDOFF_BANKON.md](HANDOFF_BANKON.md).
- **Escrow live on Base Sepolia since 2026-12-06** (NameEscrow `0xb51aee635743Ba1628faAbD833d08D2EfBBA614F`, mintPAI `0x5F703253C2002A239d4AE4121d287eD886a2A9FA`, two test requests pending); the registration on Ethereum is built and rehearsed on a mainnet fork, not deployed: `yourname.bankon.eth`, paid in PAI (100 for 1 to 3 characters down to 1 for 11 or more) into an escrow, pending until bankon.eth's wallet accepts or rejects, refunded on rejection, payable with PAI, USDC or ETH: [three contracts](contracts/README.md), 61, 27 and 37 checks. Putting it on sale needs three deployments and the holder's approval.
- **Working, read live:** ENS name resolution in the application. The agent answers `GET /ens/resolve` and `GET /ens/reverse` through the Universal Resolver, and the name desk takes an ENS name wherever it takes an owner ([NAME_DESK.md](NAME_DESK.md#ens-names-in-the-application)).
- **What still needs a signature:** [PLAN.md section 8](PLAN.md#8-what-is-left-as-exact-operator-steps).

## ENSv2 facts this design depends on
Verified against the deployed Sepolia bytecode and the `deploy/mainnet-v2-20261002` branch of [ensdomains/contracts-v2](https://github.com/ensdomains/contracts-v2). Full details and file:line citations are in **[PLAN.md](PLAN.md)**; see also [docs/reference/REFERENCES.md](../docs/reference/REFERENCES.md).
- **Resolution:** Sepolia resolves through ENSv2. Every read goes through the Universal Resolver proxy `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`, which forwards to ManagedUniversalResolverProxy and then UniversalResolverV2 `0x24e1…2d72`. The RootRegistry and the `.eth` registry are discovered from it on-chain.
- **Registration:** ETHRegistrar `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` uses commit/reveal: wait 60 s, and register within 86400 s of the commit. Payment is an **ERC-20**, not ETH.
- **Price:** one year of `agenticplace.eth` cost **8.000021 MockUSDC** (base 8000021, premium 0), read on-chain 2026-12-02 before it was registered. MockUSDC can be minted by anyone on Sepolia.
- **Setters:** `setText(bytes name, string key, string value)` and `setData(bytes name, string key, bytes value)` take DNS-encoded names.
- **One resolver per agent:** a delegated setter role covers its key on **every** name the resolver serves.
- **Deployment:** each agent's resolver is a VerifiableFactory proxy whose `initialize` writes all of its records in the same transaction. The agent's subname is a token in the parent's UserRegistry.
- **Mainnet:** ENSv2 is live there too (read 2026-12-05). An ENSv1 name such as `bankon.eth` holds a reserved slot in ENSv2 and moves over when its holder transfers the v1 token to a migration controller.

## How it works
- **Parent name:** `scripts/agentens.sh parent` deploys the name's resolver and subname UserRegistry at predicted CREATE2 addresses. For a free name it then approves the payment token for the price read on-chain, commits, waits, registers the name with both addresses wired in, and calls `setParent`. For an ENSv1 name the sender holds unlocked in the NameWrapper, it migrates the name to ENSv2 with both addresses in the transfer data.
- **Each agent:** `agentens.sh agent` deploys the agent's own PermissionedResolver with every ENSIP-25/26/28/31 record from `agents/<agent>.json`. It registers `<agent>.agenticplace.eth` in the UserRegistry, then calls `grantSetterRoles` so the agent's signer can edit its own context and endpoints.
- **Fleet:** `agent` with another records file adds a name; `prune` removes one. `service-grant` lets another account do both for the name's holder.
- **Checks:** `verify` reads everything back through the Universal Resolver and checks each ENSIP-28 consent proof, by ecrecover or by ERC-1271 on Hedera.
- **Safety:** every command is a **dry-run by default**. It sends only with `--broadcast --keystore --password-file --sender`; private keys are refused.

## Record encodings
- **ENSIP-26:** `agent-context` (text) and `agent-endpoint[mcp|a2a|web]` (URL).
- **ENSIP-25:**
  - The key is `agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][<agentId>]` with the value `"1"`.
  - The bracketed hex is the ERC-7930 encoding of the ERC-8004 IdentityRegistry on Hedera testnet, chain 296.
- **ENSIP-28 (data records):**
  - `accounts[296]` = `abi.encode(address…)`.
  - `accounts[296][0x<account>]` = `abi.encode(uint256 expiresAt, bytes sig)`. The signature is EIP-712 `Consent`, under the domain `{"ENS Name Owned Accounts","1",11155111}`.
- **ENSIP-31 (data record):** `payment-preference` = `0x0001000002012800`, which is native HBAR on Hedera testnet.

## Usage
```bash
export RPC=https://ethereum-sepolia-rpc.publicnode.com NAME=agenticplace.eth AGENT=agent-8004
ens/scripts/agentens.sh selftest                       # offline: encodings, hashes and CREATE2 addresses
ens/scripts/agentens.sh check --sender $OPERATOR       # read-only: contracts, availability, price, predicted addresses
ens/scripts/agentens.sh parent --sender $OPERATOR --mint-mock --simulate                 # dry-run
ens/scripts/agentens.sh parent --sender $OPERATOR --mint-mock --broadcast --keystore $KS --password-file $PW
ens/scripts/agentens.sh agent  --sender $OPERATOR --broadcast --keystore $KS --password-file $PW
ens/scripts/agentens.sh verify
AGENT=agent-2 ens/scripts/agentens.sh agent --sender $OPERATOR --simulate                # spawn a second agent (dry-run)
AGENT=agent-2 ens/scripts/agentens.sh prune --sender $OPERATOR                           # and remove it (dry-run)
ens/scripts/agentens.sh service-grant --service $SERVICE --sender $OPERATOR --simulate   # minting as a service (dry-run)
```

## Tests
```bash
ens/test/run.sh                                        # offline: 28 checks, no RPC and no key
flock <heavy.lock> ens/test/rehearse-fork.sh           # anvil fork of Sepolia: spawn, prune, minting service (34 checks)
flock <heavy.lock> ens/test/rehearse-mainnet-fork.sh   # anvil fork of mainnet: bankon.eth to ENSv2, agent-8004.bankon.eth (26 checks)
```
The rehearsals send the calldata that the dry run prints, from an impersonated account, to a local fork only. Results of 2026-12-05 are in [`test/logs/2026-12-05/`](test/logs/2026-12-05/).

## Layout
| Path | Contents |
|---|---|
| [`NAME_DESK.md`](NAME_DESK.md) | Subnames sold over x402: prices, routes, the page, the agent's path, what is not done |
| [`ROADMAP.md`](ROADMAP.md) | What is done and what is next in this folder |
| [`PLAN.md`](PLAN.md) | Verified contracts, registration and subname flow, record encodings with spec citations, open items |
| [`scripts/`](scripts/README.md) | `check` · `parent` · `agent` · `records` · `delegate` · `consent` · `verify` · `prune` · `service-grant` · `service-revoke` · `service-status` · `selftest` |
| [`contracts/`](contracts/README.md) | NameEscrow (pay in PAI, pending, accept or reject with refund), mintPAI (pay with USDC or ETH, turned into PAI) and NameDesk (registers subnames of `bankon.eth` and nothing else). Not deployed |
| [`config/`](config/README.md) | What each field of the two files below means |
| [`config/sepolia.json`](config/sepolia.json) | ENSv2 Sepolia protocol addresses (each re-checked on-chain by `check`) |
| [`config/mainnet.json`](config/mainnet.json) | ENSv2 mainnet protocol addresses and the two ENSv1 contracts the migration uses (`CONFIG=ens/config/mainnet.json`) |
| [`agents/`](agents/README.md) | One JSON per agent holding every record value (`TODO` values are skipped), plus its `agent-context` Markdown. `agent-8004` is live; `agent-2` is the spawn and prune demo |
| [`agents/mainnet/`](agents/mainnet/README.md) | Records for `bankon.eth` itself and for `agent-8004.bankon.eth`; nothing here is on-chain |
| [`test/`](test/README.md) | `run.sh` (offline), `abi-check.sh`, `vectors.json`, the two fork rehearsals with `lib-fork.sh`, and `logs/` |
| `state/` | Commit secrets and the tx log (git-ignored) |

## Technology
[ENS](https://ens.domains) · [ENSv2](https://docs.ens.domains/ensv2/overview) · [ENSIPs](https://github.com/ensdomains/ensips) · [ens-cli](https://github.com/ensdomains/ens-cli) · [EIP-712](https://eips.ethereum.org/EIPS/eip-712) · [ERC-7930](https://eips.ethereum.org/EIPS/eip-7930) · [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004) · [Foundry](https://getfoundry.sh) · Ethereum Sepolia

## Requirement checklist
- [x] ENS clearly improves identity and discovery: the name carries the agent's context, endpoints, registry proof, accounts and payment preference, and `verify` checks each one
- [x] Agent name registered on Sepolia and resolving: `agent-8004.agenticplace.eth` (2026-12-03, read back 2026-12-05). Mainnet is not done; the path is rehearsed (PLAN.md section 6)
- [ ] Spawn and prune shown on Sepolia: rehearsed on a fork, waits for the operator's OK (PLAN.md section 8, S1 and S2)
- [ ] Demo reads every value live: `agentens.sh verify` does. Whether the page at agenticplace.pythai.net/markets/ does is outside this folder and was not checked here
- [ ] Live demo link: agenticplace.pythai.net/markets/ (a video alone does not qualify). The `mcp` and `a2a` endpoints in the records name a host that is not live yet
