# ENS contribution

> Prize pool: [ethglobal.com/events/agenticmarkets/prizes#ens](https://ethglobal.com/events/agenticmarkets/prizes#ens) · Track: **Best Integration of AI Agents with ENSv2**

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

## ENSv2 facts this design depends on
Verified against the deployed Sepolia bytecode and the `deploy/mainnet-v2-20261002` branch of [ensdomains/contracts-v2](https://github.com/ensdomains/contracts-v2). Full details and file:line citations are in **[PLAN.md](PLAN.md)**; see also [docs/reference/REFERENCES.md](../docs/reference/REFERENCES.md).
- **Resolution:** Sepolia resolves through ENSv2. Every read goes through the Universal Resolver proxy `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`, which forwards to ManagedUniversalResolverProxy and then UniversalResolverV2 `0x24e1…2d72`. The RootRegistry and the `.eth` registry are discovered from it on-chain.
- **Registration:** ETHRegistrar `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` uses commit/reveal: wait 60 s, and register within 86400 s of the commit. Payment is an **ERC-20**, not ETH.
- **Price and availability:** `agenticplace.eth` is available. One year costs **8.000021 MockUSDC** (base 8000021, premium 0), read on-chain 2026-12-02. MockUSDC can be minted by anyone on Sepolia.
- **Setters:** `setText(bytes name, string key, string value)` and `setData(bytes name, string key, bytes value)` take DNS-encoded names.
- **One resolver per agent:** a delegated setter role covers its key on **every** name the resolver serves.
- **Deployment:** each agent's resolver is a VerifiableFactory proxy whose `initialize` writes all of its records in the same transaction. The agent's subname is a token in the parent's UserRegistry.

## Plan in one paragraph
- **Parent name:** `scripts/agentens.sh parent` deploys `agenticplace.eth`'s resolver and subname UserRegistry at predicted CREATE2 addresses. It then approves MockUSDC for the price read on-chain, commits, waits, registers the name with both addresses wired in, and calls `setParent`.
- **Each agent:** `agentens.sh agent` deploys the agent's own PermissionedResolver with every ENSIP-25/26/28/31 record from `agents/<agent>.json`. It registers `<agent>.agenticplace.eth` in the UserRegistry, then calls `grantSetterRoles` so the agent's signer can edit its own context and endpoints.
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
ens/scripts/agentens.sh selftest                       # encodings vs the ENSIP examples
ens/scripts/agentens.sh check --sender $OPERATOR       # read-only: contracts, availability, price, predicted addresses
ens/scripts/agentens.sh parent --sender $OPERATOR --mint-mock --simulate                 # dry-run
ens/scripts/agentens.sh parent --sender $OPERATOR --mint-mock --broadcast --keystore $KS --password-file $PW
ens/scripts/agentens.sh agent  --sender $OPERATOR --broadcast --keystore $KS --password-file $PW
ens/scripts/agentens.sh verify
```

## Layout
| Path | Contents |
|---|---|
| [`PLAN.md`](PLAN.md) | Verified contracts, registration and subname flow, record encodings with spec citations, open items |
| [`scripts/agentens.sh`](scripts/agentens.sh) | `check` · `parent` · `agent` · `records` · `delegate` · `consent` · `verify` · `prune` · `selftest` |
| [`config/sepolia.json`](config/sepolia.json) | ENSv2 Sepolia protocol addresses (each re-checked on-chain by `check`) |
| [`agents/`](agents/) | One JSON per agent holding every record value (`TODO` values are skipped), plus its `agent-context` Markdown |
| `state/` | Commit secrets and the tx log (git-ignored) |

## Technology
[ENS](https://ens.domains) · [ENSv2](https://docs.ens.domains/ensv2/overview) · [ENSIPs](https://github.com/ensdomains/ensips) · [ens-cli](https://github.com/ensdomains/ens-cli) · [EIP-712](https://eips.ethereum.org/EIPS/eip-712) · [ERC-7930](https://eips.ethereum.org/EIPS/eip-7930) · [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004) · [Foundry](https://getfoundry.sh) · Ethereum Sepolia

## Requirement checklist
- [ ] ENS clearly improves identity and discovery
- [ ] Agent names registered on Sepolia (mainnet as a bonus) and resolving
- [ ] Demo reads every value live
- [ ] Live demo link: agenticplace.pythai.net/markets/ (a video alone does not qualify)
