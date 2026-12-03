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
Verified against the deployed Sepolia bytecode and the `deploy/mainnet-v2-20261002` branch of [ensdomains/contracts-v2](https://github.com/ensdomains/contracts-v2) (details in [docs/REFERENCES.md](../docs/REFERENCES.md)):
- Sepolia resolves through ENSv2. UniversalResolverV2 `0x24e1d8e068620b647ca097f961a61055f4f42d72`, ETHRegistrar `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3`.
- `setText(bytes name, string key, string value)` and `setData(bytes name, string key, bytes value)` take DNS-encoded names.
- A delegated setter role covers that key on **every** name the resolver serves, so each agent gets its own resolver.

## Layout (filled in as it is built)
| Path | Contents |
|---|---|
| `scripts/` | Register, spawn and prune subnames; write ENSIP records; delegate setter roles |
| `records/` | The record set per agent, generated from on-chain state |

## Technology
[ENS](https://ens.domains) · [ENSv2](https://docs.ens.domains/ensv2/overview) · [ENSIPs](https://github.com/ensdomains/ensips) · [ens-cli](https://github.com/ensdomains/ens-cli) · [EIP-712](https://eips.ethereum.org/EIPS/eip-712) · [ERC-7930](https://eips.ethereum.org/EIPS/eip-7930) · [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004) · [Foundry](https://getfoundry.sh) · Ethereum Sepolia

## Requirement checklist
- [ ] ENS clearly improves identity and discovery
- [ ] Agent names registered on Sepolia (mainnet as a bonus) and resolving
- [ ] Demo reads every value live
- [ ] Live demo link: agenticplace.pythai.net/markets/ (a video alone does not qualify)
