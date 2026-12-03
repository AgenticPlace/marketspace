# Agent accounts: what Hedera has built, what we built, and how they fit

Hedera is building agent wallets, and we credit that work here. This page compares it with AgenticPlace's agent-account
method (the BANKON vault plus `signerd`), part by part. Each part is marked **adopt** (we use Hedera's), **keep** (ours
does something theirs does not, today), or **align** (we shape ours so it can move onto Hedera's when it ships).

Sources, mirrored locally (`~/ethglobal-refs/INDEX.md`), read 2026-12-03:
- **Blog:** [Introducing Hedera Agent Accounts](https://hedera.com/blog/introducing-hedera-agent-accounts/), 8 October 2026 →
  `docs/hedera.com/blog/introducing-hedera-agent-accounts.txt` (line numbers below).
- **Repo:** [hedera-dev/hedera-skills](https://github.com/hedera-dev/hedera-skills) at `8b1fccd` (= upstream HEAD on 2026-12-03) →
  `src/hedera-dev_hedera-skills/plugins/`.

## 1. Hedera Agent Accounts (announced; not yet available to build on)
What the blog describes:
- **Funding:** a spending account for an agent, funded from the user's existing Hedera wallet (line 64).
- **Rules on chain:** total limit, daily cap, per-transaction maximum and a recipient allowlist, "locked into a smart contract on the Hedera network" (lines 65, 69).
- **Payment path:** the agent "does not hold a balance". It sends spend requests to the contract, which checks them and pays; "your agent never sees your private key" (lines 74–75).
- **Off switch:** pause or revoke in one click from the wallet (line 76).
- **Audit:** every policy, transaction and action is kept on HCS (line 71).
- **Access:** reached through the Agentic Payment Services (an MCP server, REST API and relayer). Works with x402 (lines 78–79).
- **Isolation:** one account per agent (line 82).
- **Availability:** "coming to testnet in Q4 2026 for limited partner validation"; public testnet Q1 2027; mainnet targeted Q2 2027 (line 85).

**No SDK, contract address or API is public yet**, so there is nothing to integrate before the 6 December deadline. We
align with the design instead, and we will move onto it when public testnet opens.

## 2. hedera-skills (available now)
| Skill | What it gives | Our use |
|---|---|---|
| `hiero-cli` (`hiero-cli/skills/hiero-cli/`) | `hcli account create` (default key type ECDSA), `credentials` with `local_encrypted` key storage, `hbar allowance` / `allowance-revoke` (`references/hbar.md:34-74`) | **Adopt for the owner's side**: the operator's own wallet grants and revokes the agent's HBAR allowance with `hcli hbar allowance` (§4) |
| `agent-kit-policy` (`agent-kit-plugin/skills/agent-kit-policy/`) | `AbstractPolicy` hooks that block a Hedera Agent Kit tool call (thresholds, allowlists, `MaxAmountPolicy`) | **Recognised; ours is stronger here.** See §3 |
| `x402-payments`, `hedera-consensus-service` (`native-services-js/`) | x402 on Hedera; HCS topics and messages | Same building blocks as ours: x402 `exact` on `hedera:testnet` through Blocky402; the HCS ledger |
| `hackathon-helper/validate-submission` | A checklist for Hedera hackathon entries | Used alongside our own checklist |

## 3. Side by side
| Concern | Hedera Agent Accounts (announced) | hiero-cli / Agent Kit (today) | AgenticPlace (built, tested) | Verdict |
|---|---|---|---|---|
| **Who holds the agent's key** | The agent holds no spending key; the contract and relayer pay | `hcli account create` **returns the private key in its output**; `account import` takes `accountId:privateKey` **on the command line** (`references/account.md`) | Ground offline by `keycreator`, sealed in the BANKON vault (AES-256-GCM). It reaches `signerd` once over an inherited pipe: never in argv, a file, the environment or stdout. Attacked 19/19, with checks that it leaks nowhere | **Keep ours** for agent keys |
| **Where the rules are enforced** | A smart contract, on chain | Agent Kit policies run **in the same process as the agent and its key**, and "a tool that implements the `Tool` interface directly … bypasses policies entirely" (`agent-kit-policy/SKILL.md`) | A separate keyed process (`signerd`). The deciding process has no key. Each payment is decoded after signing, and the net outflow must equal the ask | **Keep ours** today. **Align:** the on-chain total cap comes from a native allowance (§4); per-transaction and daily caps stay in `signerd` until Agent Accounts' contract is public |
| **Where the funds sit** | With the owner until the moment of purchase | — | Today: in the agent's own account (0.0.11711769) | **Adopt the idea now** with native HBAR allowances (§4) |
| **Off switch** | One click from the wallet | `hcli hbar allowance-revoke` | Stop `signerd`, or move the funds | **Adopt**: `allowance-revoke` from the owner's wallet |
| **Audit trail** | HCS | HCS skill | Every earn, spend, swap and bridge line on the agent's HCS topic, readable at `/markets/` | Same idea: **keep** |
| **Payments** | HBAR, USDC, other Hedera tokens; x402 | x402 skill | x402 on Hedera (HBAR) and Base (USDC); MCP and A2A doors | **Keep**; compatible |
| **One account per agent** | Yes | — | Yes: one vault entry, one account, one policy per agent id | Same |
| **Key type** | — | ECDSA by default | ECDSA, because one key also signs on Base (EIP-3009) and through the JSON-RPC relay | Same choice |

## 4. What we take now: the owner's budget as a native HBAR allowance
Hedera's design keeps the money with the owner and lets the agent spend within on-chain limits. Hedera already
enforces one such limit, the **crypto allowance**: the owner approves a spender up to an amount, and consensus nodes
refuse anything beyond it. With this, the agent's account holds only its fee float. Its budget stays in the owner's
account until it is spent, and the owner can cut it to zero at any time.

| Step | Who | How |
|---|---|---|
| Grant the budget | Owner (their own key, in their wallet or `hcli` with `local_encrypted`) | `hcli hbar allowance --amount 200 --spender 0.0.11711769 --owner <owner>` |
| Spend within it | Agent (`signerd`, vault key) | An approved transfer from the owner's account, still checked against `signerd`'s per-payment and daily caps |
| Check | Anyone | Mirror node `GET /api/v1/accounts/<owner>/allowances/crypto?spender.id=0.0.11711769` |
| Revoke | Owner | `hcli hbar allowance-revoke --spender 0.0.11711769 --owner <owner>` |

Claude never holds the owner's key: the owner signs the grant and the revoke. Spending through the allowance in
`signerd` is the next build step (roadmap 2.4). Until then the agent spends from its own account as now.

## 5. Creating an agent account, our method
1. **Key:** `keycreator/keycreator.sh <agent> --agent --starts-with …`. A vanity ECDSA key, sealed in the vault, never shown.
2. **Account:** send 1 HBAR to the agent's EVM address from any funded account. The network creates the account as a
   hollow account (`llms-full.txt:602`). Then fund it. The record of how we did it for agent-8004 is in
   [HEDERA_DEPLOY.md §0.1](HEDERA_DEPLOY.md).
3. **Complete:** the account's first transaction must have it as fee payer and be signed by its ECDSA key
   (`llms-full.txt:634-640`). `signerd` is the account's operator, so its first ledger write (`POST /hcs/create-topic`)
   completes it. **Done for agent-8004 on 2026-12-03:** topic 0.0.11711903, key now `ECDSA_SECP256K1`.
   This is Hedera's own completion method, run through our vault + signer: the two work together without change.
   The topic follows hedera-skills' HCS skill (`native-services-js/skills/hedera-consensus-service/SKILL.md:36-54`), with
   one difference for a public ledger: no admin key, so the books can't be edited or deleted, by anyone (`SKILL.md:52`).
4. **Budget (optional, §4):** the owner grants an HBAR allowance from their own wallet.
5. **Name and register:** ENS records (`ens/`) and the ERC-8004 registration file (`agent/registration/`).

`agent/src/tools/agent-account.ts status` reads all of this back from the mirror node: account id, hollow or
complete, key type, balance, and any allowances granted to the agent.
