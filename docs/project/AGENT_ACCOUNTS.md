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
| **Where the funds sit** | With the owner until the moment of purchase | — | The owner's budget stays with the owner, behind a native allowance. The agent draws a capped float when it runs low (§4) | **Adopted, built** (§4) |
| **Off switch** | One click from the wallet | `hcli hbar allowance-revoke` | `hcli hbar allowance-revoke` from the owner's wallet, or stop `signerd` | **Adopted** |
| **Audit trail** | HCS | HCS skill | Every earn, spend, swap and bridge line on the agent's HCS topic, readable at `/markets/` | Same idea: **keep** |
| **Payments** | HBAR, USDC, other Hedera tokens; x402 | x402 skill | x402 on Hedera (HBAR) and Base (USDC); MCP and A2A doors | **Keep**; compatible |
| **One account per agent** | Yes | — | Yes: one vault entry, one account, one policy per agent id | Same |
| **Key type** | — | ECDSA by default | ECDSA, because one key also signs on Base (EIP-3009) and through the JSON-RPC relay | Same choice |

## 4. What we take now: the owner's budget as a native HBAR allowance (built 2026-12-03)
Hedera's design keeps the money with the owner and lets the agent spend within on-chain limits. Hedera already
enforces one such limit today, the **crypto allowance** (HIP-336): the owner approves a spender up to an amount,
consensus nodes refuse anything beyond it, and the owner can set it to zero at any time.

### Why the agent draws, rather than paying x402 straight from the allowance
- **The spender pays the fee.** "The allowance spender must pay the fee for the transaction" (`llms-full.txt:30881`).
- **x402 can't spend it directly.** In x402's default Hedera method the **facilitator** pays the fee
  (`scheme_exact_hedera.md:19`, `:61`). That would make the facilitator the spender, and the network would refuse.
- **x402's other route needs a contract.** Its `transferExecutor` method is the route for "accounts that have delegated
  spending to a contract through a HIP-336 allowance" (`:214-222`). It needs an executor contract the facilitator
  admits. We plan for it (below), but there is none to use yet.

So **`signerd` is the spender and the fee payer**. When the float runs low, it moves a capped amount of HBAR from the
owner to the agent itself, as an approved transfer. The agent then pays x402 from its float, as before, still under
the per-payment and daily caps.

### How it works
| Layer | Who | What it limits |
|---|---|---|
| Network | Hedera consensus nodes | The allowance itself: never more than the owner granted, and zero after a revoke |
| `signerd` (vault key) | `POST /allowance/draw` | Per draw (`maxPerDrawTinybar`, 50 HBAR) · per 24 h (`maxPerDayTinybar`, 200 HBAR) · float ceiling after a draw (`floatCeilingTinybar`, 100 HBAR) · never more than the mirror node says is left on the allowance |
| `signerd`, after building | `inspectDraw` on the frozen bytes | Exactly two HBAR entries: the owner −amount (**approved**), the agent +amount. No tokens or NFTs. The agent is the payer. Anything else is refused and never sent |
| Keyless server | `decideDraw` | Asks only when the balance is under `drawBelowTinybar` (25 HBAR, above pricing's 20 HBAR raise threshold), and asks for enough to reach `drawToTinybar` (60 HBAR). It then waits two balance refreshes, because the mirror node lags |
| The books | HCS ledger | Each draw is one line of `kind: "fund"`, `counterparty` = the owner. `/markets/` shows it apart as "funded by the owner": **never counted as revenue** |

Code: [`agent/src/allowance.ts`](../../agent/src/allowance.ts) (policy, decision, checks, build, inspect) ·
[`agent/src/signerd.ts`](../../agent/src/signerd.ts) `/allowance/draw` · [`agent/src/server.ts`](../../agent/src/server.ts) (the draw loop) ·
`policy.json` → `allowance`. Tests: `agent/test/allowance.test.ts` (5, including six forged transactions that are
refused) · `test/run/agent-signerd.sh` (draw refusals against the real daemon, 24/24).

### The owner's side: Hedera's official CLI, the owner's own key
Claude never holds the owner's key. The owner runs these with `hiero-cli` (`references/hbar.md:34-74`), keeping their
key in `local_encrypted` storage:
```bash
hcli hbar allowance --amount 200 --spender 0.0.11711769 --owner <owner> --key-manager local_encrypted   # grant 200 HBAR
hcli hbar allowance-revoke --spender 0.0.11711769 --owner <owner>                                       # cut it to zero
```
Then set `policy.json` → `allowance.owner` to the owner's `0.0.N` and restart `signerd`. Check what is left from
the agent's side at any time:
```bash
cd agent && node --import tsx src/tools/agent-account.ts status --owner 0.0.N     # allowance granted and left, from the mirror node
```

### When the float still sits with the agent
A draw tops the agent up; it doesn't empty it. agent-8004 holds 998 HBAR today, far above the 100 HBAR ceiling, so
no draw happens until it falls below 25 HBAR. To put the budget fully in the owner's hands, the agent would send its
float back to the owner. That needs the owner's account id and your OK.

### Next: x402 straight from the allowance
When a facilitator advertises `transferExecutor` (`extra.executors`), a small `ITransferExecutor` contract holding
the allowance would let x402 payments come straight out of the owner's account. Hedera Agent Accounts' contract is
the same idea, so we will use theirs once it is public instead of writing our own.

## 5. Creating an agent account, our method
1. **Key:** `keycreator/keycreator.sh <agent> --agent --starts-with …`. A vanity ECDSA key, sealed in the vault, never shown.
2. **Account:** send 1 HBAR to the agent's EVM address from any funded account. The network creates the account as a
   hollow account (`llms-full.txt:602`). Then fund it. The record of how we did it for agent-8004 is in
   [HEDERA_DEPLOY.md §0.1](../reference/HEDERA_DEPLOY.md).
3. **Complete:** the account's first transaction must have it as fee payer and be signed by its ECDSA key
   (`llms-full.txt:634-640`). `signerd` is the account's operator, so its first ledger write (`POST /hcs/create-topic`)
   completes it. **Done for agent-8004 on 2026-12-03:** topic 0.0.11711903, key now `ECDSA_SECP256K1`.
   This is Hedera's own completion method, run through our vault + signer: the two work together without change.
   The topic follows hedera-skills' HCS skill (`native-services-js/skills/hedera-consensus-service/SKILL.md:36-54`), with
   one difference for a public ledger: no admin key, so the books can't be edited or deleted, by anyone (`SKILL.md:52`).
4. **Budget (optional, §4):** the owner grants an HBAR allowance from their own wallet, sets `policy.allowance.owner`, and `signerd` draws within its caps.
5. **Name and register:** ENS records (`ens/`) and the ERC-8004 registration file (`agent/registration/`).

`agent/src/tools/agent-account.ts status` reads all of this back from the mirror node: account id, hollow or
complete, key type, balance, and any allowances granted to the agent.
