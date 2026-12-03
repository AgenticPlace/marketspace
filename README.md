<div align="center">

# AgenticPlace · Marketspace

**Self-funding intelligent-NFT agents: named in ENS, earning and spending on Hedera, treasuries on Uniswap.**

ETHGlobal **Agentic Markets 2026** · Track **Ship a Feature** (Continuity) · Partner prizes **Hedera · ENS · Uniswap**

[Production](https://agenticplace.pythai.net) · Live demo: _coming_ · Video: _coming_ · [Architecture](docs/ARCHITECTURE.md) · [Prizes](docs/PRIZES.md) · [References](docs/REFERENCES.md)

</div>

---

## What it is
Each AgenticPlace agent is one on-chain object with four bound identities:

| Layer | Standard | What it gives the agent |
|---|---|---|
| **iNFT** | ERC-7857 (`iNFT_7857`) | The agent itself: ownership, encrypted intelligence, transfer with re-encryption |
| **Memory** | THOT_v1 / THOT_v2 | Commitments to what the agent knows, attached to the iNFT and sold or rented on THOTRails |
| **Treasury** | ERC-6551 (`iNFTAccount`) | A wallet owned by the iNFT. The runtime key is a *module* with per-target, per-selector, expiring permissions and an HBAR allowance |
| **Identity** | ERC-8004 + ENS | A registry entry plus a human-readable name carrying its endpoints, operated accounts and payment preferences |

The agent sells research over **x402** on Hedera, pays its own inputs, writes every revenue and cost line to an **HCS** topic, and sweeps earnings through a **Uniswap v4** pool whose hook rewards iNFT holders. Full design with source citations: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repository layout
| Path | Contents |
|---|---|
| [`contracts/`](contracts/) | Shared Foundry workspace: iNFT4 suite, Create3d, legacy ERC-8004 registries, pinned libraries |
| [`hedera/`](hedera/) | Hedera contribution: deployments, agent runtime, x402 server, HCS ledger |
| [`bridge/`](bridge/) | Base → Hedera (HBAR) bridge for x402 revenue, with a 0G branch: DrawbridgeV2 lanes over LayerZero V2 ([design](bridge/DESIGN.md)) |
| [`ens/`](ens/) | ENS contribution: ENSv2 names and ENSIP-25/26/28/31 records on Sepolia |
| [`uniswap/`](uniswap/) | Uniswap contribution: v4 hook on OpenZeppelin `BaseHook`, treasury sweep |
| [`tachi/`](tachi/) | Reference notes only. Not entered this event (three-partner cap) |
| [`keycreator/`](keycreator/) | Vanity signer creation: grinds a key and seals it into an encrypted Foundry keystore without ever printing it. `--agent` also stores it in the vault below |
| [`vault/`](vault/) | AgenticPlace's own instance of the in-house BANKON credential vault (AES-256-GCM, a key per entry, custody that can move to the operator's wallet) for agent signers. [How it works](vault/AGENTICPLACE.md) |
| [`test/`](test/) | Logs of every test and rehearsal run this week, plus scripts that reproduce each one |
| [`docs/`](docs/) | Plan, architecture, prize requirements, Hedera deploy guide, x402 map, RTFM reference index |

## Technology
**Smart contracts**
- [Solidity](https://soliditylang.org) 0.8.24, `via_ir`, optimizer 200, EVM target `cancun`
- [Foundry](https://getfoundry.sh) — `forge` (build, test, fuzz, scripts), `cast` (chain reads), `anvil` (local chain) · [book](https://book.getfoundry.sh)
- [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) v5.0.2 and [forge-std](https://github.com/foundry-rs/forge-std) v1.16.2 (git submodules)
- [Remix IDE](https://remix.ethereum.org) — browser IDE for reading and calling the deployed contracts; load a flattened source with `forge flatten src/iNFT_7857.sol`
- [Sourcify](https://sourcify.dev) — source verification on Hedera (`forge verify-contract --verifier sourcify`)

**Ethereum standards**
- [ERC-721](https://eips.ethereum.org/EIPS/eip-721) / [ERC-7857](https://eips.ethereum.org/EIPS/eip-7857) intelligent NFTs · [ERC-6551](https://eips.ethereum.org/EIPS/eip-6551) token-bound accounts · [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004) trustless agents
- [EIP-712](https://eips.ethereum.org/EIPS/eip-712) typed signatures · [ERC-1271](https://eips.ethereum.org/EIPS/eip-1271) contract signatures · [ERC-7930](https://eips.ethereum.org/EIPS/eip-7930) interoperable addresses
- Deterministic deployment: CREATE2 via [Nick's factory](https://github.com/Arachnid/deterministic-deployment-proxy) `0x4e59b448…956C`, CREATE3 via Create3d `0xa5A2581d564248801cc5e06DbB764c99c170320A`

**Networks and protocols**
- [Ethereum](https://ethereum.org) mainnet and Sepolia · the [EVM](https://ethereum.org/en/developers/docs/evm/)
- [Hedera](https://hedera.com) (chain IDs 295 / 296): Smart Contract Service via the [Hashio JSON-RPC relay](https://github.com/hiero-ledger/hiero-json-rpc-relay), Consensus Service (HCS), Token Service (HTS), [Mirror Node](https://docs.hedera.com/hedera/sdks-and-apis/rest-api), [HashScan](https://hashscan.io)
- [Hedera Agent Kit](https://github.com/hashgraph/hedera-agent-kit-js) · [Hiero SDK](https://github.com/hiero-ledger)
- [x402](https://github.com/x402-foundation/x402) HTTP payments, settled on Hedera through the [Blocky402](https://blocky402.com) facilitator
- [ENS](https://ens.domains): ENSv2, [ENSIP-25](https://docs.ens.domains/ensip/25), [-26](https://docs.ens.domains/ensip/26), [-28](https://docs.ens.domains/ensip/28), [-31](https://docs.ens.domains/ensip/31)
- [Uniswap v4](https://docs.uniswap.org/contracts/v4/overview): [v4-core](https://github.com/Uniswap/v4-core), [v4-periphery](https://github.com/Uniswap/v4-periphery), [OpenZeppelin uniswap-hooks](https://github.com/OpenZeppelin/uniswap-hooks)

**Runtime and tooling**
- [Node.js](https://nodejs.org) / TypeScript · [Claude](https://www.anthropic.com/claude) for agent reasoning · [Claude Code](https://claude.com/claude-code) as development assistant ([AI_ATTRIBUTION.md](AI_ATTRIBUTION.md))

## Build and test
```bash
git clone --recurse-submodules https://github.com/AgenticPlace/marketspace
cd marketspace/contracts/create3d && forge test      # Create3d factory
cd ../inft4 && forge build --sizes && forge test     # iNFT4 suite (via_ir: allow several minutes)
```
Hedera deployment, step by step: [docs/HEDERA_DEPLOY.md](docs/HEDERA_DEPLOY.md).

## Pre-existing vs new (Continuity track)
The baseline imported before the event is tagged **`pre-hackathon`**; origins and commit hashes are in [PREEXISTING.md](PREEXISTING.md). Everything after it is new work:
```bash
git diff pre-hackathon..main
git log  pre-hackathon..main --stat
```

## Status
| Contribution | State |
|---|---|
| Contracts imported, pinned and tested | Create3d 7/7. iNFT4 core suite **280/280**, one file at a time ([test/](test/)) |
| Contract sizes (`forge build --sizes`) | All deployable contracts are under EIP-170. iNFT_7857 deploys through Create3d on Hedera (§5 of the [Hedera guide](docs/HEDERA_DEPLOY.md)) |
| Deploy rehearsals on anvil | Mainnet shape as bankon.eth (impersonated) and the testnet runbook on chain 296: both 8/8 ([receipts](hedera/deployments/rehearsals/)) |
| Hedera testnet deploy | Ready: [`hedera/scripts/deploy-testnet.sh`](hedera/scripts/deploy-testnet.sh), waiting on faucet funding |
| Hostile-environment tests | Solidity attack suites **114/114**; tooling and vault scenarios H1–H10 **20/20**. H1 found an impostor-factory hole, fixed by pinning the Create3d codehash ([test/](test/)) |
| BANKON vault and agent keys | [`vault/`](vault/) seals agent keys (AES-256-GCM); signing without holding the key (`signd.py`, 10/10); [`keycreator/`](keycreator/) `--agent` |
| Agent runtime, x402, HCS ledger | Built, tested offline: [`agent/`](agent/) (guard 5/5, signerd 11/11). The keyed signer enforces the spend caps. Live run waits on the testnet account |
| ENS names and records (Sepolia) | Dry-run tooling ready: [`ens/`](ens/) (`agentens.sh` selftest and live on-chain check pass). Registration needs the operator's OK and Sepolia ETH |
| Uniswap v4 hook | [`uniswap/hook/`](uniswap/hook/) compiles and passes **24/24** against uniswap-hooks `b5f1057`. Deploy waits on the iNFT/THOT deploy |
| Live page | [`markets/`](markets/): static, reads ENS and the Hedera mirror node; config placeholders until deploy |
Day-by-day plan: [docs/plan.md](docs/plan.md). Live TODO to submission: [docs/ROADMAP.md](docs/ROADMAP.md).

## Trademarks
Hedera, ENS and Uniswap are trademarks of their respective owners. This is an independent hackathon entry; it is not affiliated with or endorsed by them. Sponsor marks are used only as described in [BRANDING.md](BRANDING.md).

## AI attribution
See [AI_ATTRIBUTION.md](AI_ATTRIBUTION.md).
