# Hedera deployments: testnet and mainnet

**Sources:**
- docs.hedera.com, read 2026-12-02 and mirrored in `~/ethglobal-refs/docs/docs.hedera.com/`. The whole-site dump is `llms-full.txt`; line numbers below refer to it.
- Pages:
  - `evm/quickstart/{get-test-hbar, deploy-with-foundry}`
  - `evm/tools/foundry/setup`
  - `evm/development/{deploying, gas-fees, verifying, json-rpc}`
  - `evm/differences/{index, hbar-decimals}`
  - `learn/core-concepts/accounts/auto-account-creation`
- **✔** marks an on-chain check made from this machine.
- **⚒** marks a rehearsal run on a local anvil chain (§9).

The docs ask for these terms, and this guide uses them: "Hedera testnet" and "Hedera mainnet" in lowercase, "HBAR" (always singular), "tinybars", and "EVM address". Don't say "EVM alias", which is a retired term.

## 0. Where to access Hedera testnet
Each entry links to its source in the docs. ✔ means it answered from this machine on 2026-12-02. 🌐 means it needs a browser, because it refuses scripted requests.

| What | Where | Notes |
|---|---|---|
| **Account and keys** | 🌐 [portal.hedera.com](https://portal.hedera.com/register) | Hedera Developer Portal. Create an **ECDSA** testnet account. Seal the key in an encrypted keystore (`keycreator/`), never in `.env` |
| **Test HBAR** | 🌐 [portal.hedera.com/faucet](https://portal.hedera.com/faucet) | **Signed in at the portal, the faucet sends up to 1,000 testnet HBAR every 24 hours to any of your accounts** (operator, 2026-12-07; the limit is shared with the faucet CLI). The public form without sign-in: paste an EVM address and press *Receive 100 testnet HBAR*. A new address becomes a hollow account (§2). Guide: [Get test HBAR](https://docs.hedera.com/evm/quickstart/get-test-hbar) ✔ |
| **JSON-RPC (Hashio)** | `https://testnet.hashio.io/api` ✔ | `eth_chainId` returns `0x128` (296). Development only and rate-limited. A plain GET returns 405; use POST |
| **JSON-RPC (alternative)** | `https://296.rpc.thirdweb.com` ✔ | Also returns `0x128` |
| **Mirror node REST** | `https://testnet.mirrornode.hedera.com/api/v1` ✔ | Accounts, transactions, topics (HCS), tokens and contract results |
| **Explorer** | [hashscan.io](https://hashscan.io/) ✔ → choose *Testnet* | Links take the form `https://hashscan.io/testnet/{account,contract,transaction,topic,token}/<id>` |
| **Contract verification** | [sourcify.dev](https://sourcify.dev) ✔ | HashScan shows Sourcify's verified status (§7) |
| **Network status and resets** | [status.hedera.com](https://status.hedera.com/) ✔ | Subscribe for reset notices |
| **Testnet reference** | [docs.hedera.com/networks/testnet](https://docs.hedera.com/networks/testnet) ✔ | Resets, throttles, service availability |
| **x402 facilitator** | `https://api.testnet.blocky402.com` (`/supported` ✔) | Network `hedera:testnet`, scheme `exact` (§8) |
| **Local network (no resets or throttles)** | [Solo](https://solo.hiero.org/docs/) ✔ | Relay at `http://localhost:37546`, chain 298 |
| **Help** | 🌐 [hedera.com/discord](https://hedera.com/discord) | |

**Testnet throttles** (`networks/testnet`): above them the network answers `BUSY`.
- `ContractCreateTransaction` and `ContractExecuteTransaction`: 350 tps each.
- `AccountCreateTransaction`: 2 tps. `TopicCreateTransaction`: 5 tps.
- `TokenAssociateTransaction`: 100 tps. NFT mint: 50 tps.

**Shortest path from zero to a deploy:**
1. Make a signer with `keycreator/keycreator.sh <name> …`; it prints only the address. Then fund that address at the faucet.
2. Set `HEDERA_RPC_URL=https://testnet.hashio.io/api`.
3. Run `cast chain-id --rpc-url $HEDERA_RPC_URL`. It should print 296.
4. Run `hedera/scripts/deploy-testnet.sh` for the preflight, then the same command with `--broadcast`.

### 0.1 How we got testnet access (done 2026-12-03)
The agent's key was made first, with no network at all: `keycreator/keycreator.sh agent-8004 --agent` ground the vanity ECDSA address `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` and sealed it in the AgenticPlace BANKON vault. The key has never been on screen, in a file or on a command line. Funding the address then created its Hedera account.

| Step | What happened | Proof |
|---|---|---|
| 1. Portal account | The operator signed in at portal.hedera.com and created testnet account **0.0.11597507** (ED25519, 1,000 HBAR) | Mirror node: key type `ED25519` |
| 2. Faucet tried | The portal faucet form **rejected** the agent's EVM address | (operator's report) |
| 3. Why not ED25519 for the agent | The agent needs ECDSA (secp256k1): Hashio only relays EVM transactions from ECDSA keys, and `signerd` derives the agent's Base address (EIP-3009, bridge) from the same key. ED25519 can't do either. The portal account became a **funding source only** | Docs: "Hedera ED25519 accounts do not work over the JSON-RPC relay" (`docs.hedera.com/evm/tools/foundry/setup.md:100`); "The EVM toolchain only handles ECDSA" (`llms-full.txt:2826`) |
| 4. A 1 HBAR test | A plain transfer to the EVM alias. The network **auto-created the agent's account 0.0.11711769** as a hollow account (`llms-full.txt:602`: "created automatically when HBAR or tokens are first sent to an EVM address"). Creation fee 1.02 HBAR, paid by the sender | tx `0.0.11597507@1796290062.599419788`: a `CRYPTOCREATEACCOUNT` + `CRYPTOTRANSFER`, both `SUCCESS` |
| 5. Funding | 399 HBAR to 0.0.11711769 | tx `0.0.11597507@1796290100.913153422` `SUCCESS` |
| 6. Sweep | The portal account's key had been pasted into chat, so its whole balance moved to the agent: 598.96 HBAR. A second pass with a 0.002 HBAR fee cap was refused at precheck (`INSUFFICIENT_TX_FEE`, no charge); 0.008 HBAR of dust remains | tx `0.0.11597507@1796290253.207963564` `SUCCESS` |
| 7. Suite deploy | `hedera/scripts/deploy-testnet.sh --broadcast` (OK 2026-12-03). Create3d placed via Nick's proxy (0.0.11718620, code hash `0xf037…63a7` as on Ethereum/Base); then iNFT_7857, THOT_v1, Agency, ERC6551Registry, iNFTAccount through it, roles to bankon.eth, the deployer's renounced. Lesson: Hashio returned no code for a few seconds after the receipt, so the landing check now retries | 22 txs `SUCCESS`, 23.72 HBAR; [`hedera/deployments/296.json`](../../hedera/deployments/296.json), [`docs/status/TESTNET_PROOF.md`](../status/TESTNET_PROOF.md) |
| 8. Verification | All six contracts submitted to Sourcify v2 (`hedera/agentdeploy.py verify`, `verify-receipt`). forge 0.3.0's `--verifier sourcify` calls the retired v1 `/verify` (404), so the tool posts forge's standard JSON itself. Create3d needed its own project (built from a copy of `~/DeltaVerse/contracts-evm/create3d`, identical creation code) | 5 exact match, iNFT_7857 match; `docs/status/TESTNET_PROOF.md` re-checks live |
| Result | **agent-8004 = 0.0.11711769, 998.96 HBAR**, hollow until its first transaction signed by the vault key (which sets its key on chain) |
| 6. Completion + ledger | `signerd` started under the vault (`run-with-key --agent agent-8004`, `AGENT_ACCOUNT_ID=0.0.11711769`) and called `POST /hcs/create-topic`. Payer = the agent, signed by its vault key, so the network ran a `CRYPTOUPDATEACCOUNT` (nonce 1, fee 0) that set the key, then created topic **0.0.11711903** (0.408 HBAR). Topic: submit key = the agent's, **no admin key** (cannot be deleted), auto-renew paid by the agent. Line #1 books that fee | tx `0.0.11711769@1796290998.202343812`; mirror shows `key: ECDSA_SECP256K1`; [`test/logs/2026-12-03/agent-ledger-topic.log`](../../test/logs/2026-12-03/agent-ledger-topic.log) | [HashScan](https://hashscan.io/testnet/account/0.0.11711769), [`test/logs/2026-12-03/agent-funding.log`](../../test/logs/2026-12-03/agent-funding.log) |

**How the funding transfers were signed.** Each was a one-off script with `@hiero-ledger/sdk` (`TransferTransaction`):
- It read the funder's key **once from stdin**, never from argv, a file or the environment, and deleted itself afterwards.
- It checked that the key's public half matched the account's key on the mirror node, and that the client was `Client.forTestnet()`, before signing anything.
- It read balances from the mirror node, not `AccountBalanceQuery`: the first try hit `BUSY` from node 0.0.6 ten times and stopped before sending anything.

**Lessons, for the next agent:**
- Fund the EVM alias with a direct transfer from any funded account. It works where the faucet form refused, and it auto-creates the account.
- Send 1 HBAR first; the auto-creation costs about 1 HBAR on top.
- Never paste a key into chat. If it happens, move the funds out, and treat the account as burnt.
- An auto-created account is hollow (`key: null` on the mirror node). Its first transaction, with it as fee payer and signed by its own ECDSA key, completes it (`llms-full.txt:634-640`). Here that was `signerd`'s topic creation: the mirror node lists the completion as a child `CRYPTOUPDATEACCOUNT` record with no fee.
- Stopping the vault wrapper with `kill` used to leave `signerd` running with the key. The wrapper now forwards SIGTERM/SIGHUP, and `test/run/agent-signerd.sh` checks it (case 19; it fails on the old wrapper).

## 1. Networks
| | Testnet | Mainnet |
|---|---|---|
| Chain ID | **296** ✔ | **295** ✔ |
| Public JSON-RPC (Hashio: development only, rate-limited) | `https://testnet.hashio.io/api` ✔ | `https://mainnet.hashio.io/api` ✔ |
| Alternative RPC | `https://296.rpc.thirdweb.com` | `https://295.rpc.thirdweb.com` |
| Production RPC | a commercial relay, or a self-hosted [Hiero JSON-RPC relay](https://github.com/hiero-ledger/hiero-json-rpc-relay) | same |
| Mirror node REST | `https://testnet.mirrornode.hedera.com/api/v1` | `https://mainnet.mirrornode.hedera.com/api/v1` (50 rps per IP) |
| Explorer | `https://hashscan.io/testnet/…` | `https://hashscan.io/mainnet/…` |
| Funding | Portal faucet, signed in: up to 1,000 testnet HBAR every 24 hours. Public form: 100 per request | Buy HBAR and send it to the account's EVM address (§2) |

- Previewnet is chain 297. A local network is 298 (`CHAINID` table, llms-full:1561).
- **Testnet is reset periodically** (`networks/testnet`, mirrored at `docs/docs.hedera.com/networks/testnet.md`).
  - **Announcement:** resets are announced 2–4 weeks ahead on [status.hedera.com](https://status.hedera.com/), so subscribe there.
  - **What a reset wipes:** balances, history, contracts and their state, topics and tokens. Key pairs survive, but account IDs change; get new ones from the Portal.
  - **History:** the last completed reset was 2024-02-01. The resets planned for Apr, Jul and Oct 2024 were skipped.
  - **Why it matters:** keep every deploy scripted and deterministic so it can be replayed. The Portal's Personal Access Token can recreate accounts (llms-full:50791-50849).
- **Local Hedera network:** [Solo](https://solo.hiero.org/docs/) runs a consensus node, mirror node, relay and explorer locally, with the relay at `http://localhost:37546` on chain 298 (`evm/tools/foundry/setup`). It needs Docker and Node.js 22 or later. Use Solo, not anvil, to test behaviour that is specific to Hedera (§9).

## 2. Accounts and keys
- **Use ECDSA (secp256k1) keys.** EVM transactions need them.
  - When you create the account, set its **EVM address from the public key**.
  - That address is fixed: rotating the key does not change it.
- **Testnet account, two ways** (`evm/quickstart/get-test-hbar`):
  1. **Portal:** create an account at portal.hedera.com and pick ECDSA. You get a stable `0.0.N` and the **HEX-encoded** private key.
  2. **Faucet:** paste an EVM address at portal.hedera.com/faucet and press *Receive 100 testnet HBAR*. This auto-creates a **hollow account** (HIP-583): it can receive HBAR and tokens, but cannot send until it is completed.
- **Completing a hollow account:** use it as the **fee payer** of a transaction signed with the matching ECDSA key. Our first deploy does this.
- **Mainnet:** send HBAR to the key's EVM address. This auto-creates a hollow account; complete it the same way.
- **Two identities per account:** every account has a `0.0.N` account ID and an EVM address. HashScan shows both; record both in `deployments/<chainId>.json`.
- **Signers in this project:**

  | Network | Signer | How it signs |
  |---|---|---|
  | **Testnet** | Claude's own key `agent-8004` (`0x8004…777`) | Encrypted keystore in the gitignored `bankon-vault/`, made by `keycreator/ --agent`. Its key and keystore password are also held in AgenticPlace's BANKON vault ([`vault/AGENTICPLACE.md`](../../vault/AGENTICPLACE.md)), so no plaintext password file is left. The deploy script fetches the password into a temp file that is shredded on exit |
  | **Mainnet** | **bankon.eth** `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` | **The operator signs**, for example with `--ledger --sender 0x10f7…D169`. Claude never holds this key |
  | **Oracle** | `0x0AC1E4f98c1B61b5fD42ad5636975582164E3cf1` | A separate keystore, whose key and password are held in the BANKON vault (`oracle-0ac1e`). The deploy script refuses an oracle that is the deployer or the OVERLORD |

- **Environment variables:** Hedera's Foundry quickstart uses `HEDERA_PRIVATE_KEY` and `HEDERA_RPC_URL`. In this project only `HEDERA_RPC_URL` is set. No private key goes in `.env`.

## 3. Units: the #1 source of bugs
| Where | Unit | Decimals |
|---|---|---|
| Inside contracts: `msg.value`, `address.balance`, `call{value:}` | tinybars | 8 (1 HBAR = 10^8) |
| `tx.gasprice` inside contracts | tinybars per gas | — |
| On the JSON-RPC wire: transaction `value`, `eth_getBalance`, `eth_gasPrice` | weibars | 18 (1 tinybar = 10^10 weibar) |

- **Never scale by 10^10 inside a contract.**
- The relay rejects a nonzero `value` below 1 tinybar with error `-32602` (llms-full:3282). Precision finer than a tinybar is dropped.
- Because weibars have 18 decimals, `cast balance --ether` prints HBAR.

## 4. EVM compatibility
- **EVM version.** Hedera runs the Prague (Pectra) EVM. Cancun opcodes (TLOAD, TSTORE, MCOPY) work, so our `solc 0.8.24, evm_version = cancun` is fine.
- **Transaction types:**
  - Types 0, 1 and 2 are accepted.
  - On type 2, the priority fee is ignored because the network sets fees (llms-full:1521).
  - Type 3 (blob) and type 4 (EIP-7702) are rejected (llms-full:37991).
- **Opcodes that differ from Ethereum** (llms-full:1555-1575):
  - `block.basefee` = 0 and `block.difficulty` = 0.
  - `COINBASE` = `0.0.98`.
  - `block.number` is the record-file index. Use `block.timestamp` instead.
  - `block.gaslimit` = the transaction's gas limit.
  - `msg.sender` and `tx.origin` at the root are the paying account.
  - There is **no randomness opcode**. Call `getPseudorandomSeed()` on the PRNG system contract at `0x169` (HIP-351).
  - System contracts report no code.
  - `delegatecall` into system contracts is not allowed; use `call`.
  - `SELFDESTRUCT` follows EIP-6780. The address is never reused, and it fails if a recipient can't take the contract's HTS tokens.
- **When `receive()` and `fallback()` run** (llms-full:1583-1619, 2809ff):

  | HBAR arrives via | Runs `receive()`/`fallback()`? |
  |---|---|
  | EVM paths: `call{value:}`, `transfer`, an `eth_sendRawTransaction` carrying value | **Yes**, as on Ethereum |
  | A native HAPI `CryptoTransfer` (SDK, wallet, or the x402 `exact` scheme) | **No.** The balance is credited with no EVM frame, and nothing is logged |

  - **For our ERC-6551 accounts:** x402 earnings credit the balance without running code, which `iNFTAccount` doesn't need.
  - Any logic that has to run when funds arrive must use an explicit payable function.
- **Native tokens.** HTS tokens must be associated before transfer (the HIP-719 `associate()` on the token address).

## 5. Size, gas and fees
- **Code size:**
  - Runtime code is limited to **24,576 bytes** (EIP-170).
  - Initcode is validated against EIP-3860, so 49,152 bytes (llms-full:64093).
- **Transaction payload size (HIP-1086 jumbo transactions; network-configurable, llms-full:1435, 2115):**
  - About **24 KB for a contract-creation transaction** and **128 KB for a contract call**.
  - Anything larger needs the File Service (`callDataFileId`).
- **What this means for iNFT_7857** (`forge build --sizes`, 2026-12-02): runtime 24,076 B (500 B under the limit) and initcode **27,568 B**.
  - That initcode is **larger than the creation-transaction payload**.
  - **Deploy it through Create3d.** The initcode then travels as calldata of `deploy(bytes32,bytes)`, which is a contract call under the 128 KB cap, and the runtime still fits EIP-170.
  - Every other contract in the suite fits comfortably (§9).
- **Gas:**
  - **15M gas per transaction.** Going above it fails at precheck with `INDIVIDUAL_TX_GAS_LIMIT_EXCEEDED` (llms-full:2197-2199).
  - Network throughput is managed by operations-based throttling (HIP-1249).
- **Billing (HIP-1249):**
  - You pay for **gas used**; there is no minimum share of the gas limit.
  - Intrinsic gas is 21000 + 4 per zero byte + 16 per nonzero byte of calldata, with the Pectra calldata floor (EIP-7623).
  - Running out of gas charges everything used.
- **Gas price is fixed by the fee schedule and the exchange rate.** A Foundry run on testnet shows an estimate of "720 gwei" and pays about 340 gwei (in weibar units) per gas (`evm/tools/foundry/setup`). Budget from `eth_gasPrice`; don't hard-code it.

## 6. Deterministic addresses (Create3d)
- Nick's CREATE2 proxy **`0x4e59b44847b379578588920cA78FbF26c0B4956C` is deployed on 296 and 295** ✔.
- Create3d is placed by sending `keccak256("deltaverse.create3d.v1") ‖ initcode` to Nick's proxy.
  - The initcode is the published `contracts/artifacts/create3d/Create3d.json`; never recompile it.
  - The result is **`0xa5A2581d564248801cc5e06DbB764c99c170320A`**, ⚒ checked on anvil (305,124 gas).
  - Not yet placed on 295 or 296 ✔ (2026-12-02).
- **Salts are namespaced by the caller:**
  - `addressOf(deployer, salt)` mixes in the deployer, so a second deployer with the same salt gets a different address ⚒.
  - A repeated salt reverts ⚒.
  - Use **the same deployer key and the same salt** on every chain to get the same address.
- **Mainnet deployer: bankon.eth** `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`, signed by the operator (operator decision, 2026-12-02).
  - The recorded vanity salts give these addresses on every chain (⚒ `addressOf` on anvil). All three are free on 295 and 296 ✔:

    | Contract | Salt label | Address |
    |---|---|---|
    | iNFT_7857 | `deltaverse.inft7857.pisfuu8j` | `0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88` |
    | THOT_v1 | `deltaverse.thot.pisd1vol` | `0x88877Da0d977536504375DC79c9b36b3465ab888` |
    | Agency | `deltaverse.agency.inft4.nm63` | `0x77AE89c2042777Ad87917922Fb820d79f0619777` |

- **Testnet deployer: the agent signer** `agent-8004`, using testnet-only salt labels `agenticplace.hedera-testnet.{inft7857,thot,agency}.v1`, so testnet addresses never look like the mainnet vanity set.
  - Every role is handed to bankon.eth; stage 7 proves the deployer kept nothing.
  - Runbook: `hedera/scripts/deploy-testnet.sh`. It runs the preflight by default; add `--broadcast` to deploy.
  - Fund the signer's EVM address at the faucet first, which auto-creates the account.
- **ERC-8004 registries:**
  - **Testnet** has them at Identity `0x8004A818BFB912233c491871b3d84c89A494BD9e` ✔ and Reputation `0x8004B663056A597Dffe9eCcC1965A193B7388713`.
  - **Mainnet does not** ✔. Deploy them ourselves through Create3d, or use the official vanity procedure (`VANITY_DEPLOYMENT_GUIDE.md` in erc-8004/erc-8004-contracts).
- **ERC-6551:** the canonical registry `0x000000006551c19487814612e58FE06813775758` is **absent on 295 and 296** ✔. Deploy `inft4/src/ERC6551Registry.sol` through Create3d.

## 7. Foundry: deploy and verify
**`foundry.toml`:**
```toml
[rpc_endpoints]
hedera_testnet = "${HEDERA_RPC_URL}"            # https://testnet.hashio.io/api
hedera_mainnet = "https://mainnet.hashio.io/api"
```

**Steps:**
```bash
# 0. preflight (read-only)
cast chain-id --rpc-url hedera_testnet                                          # 296
cast code 0x4e59b44847b379578588920cA78FbF26c0B4956C --rpc-url hedera_testnet  # non-empty
cast code 0xa5A2581d564248801cc5e06DbB764c99c170320A --rpc-url hedera_testnet  # 0x until placed
cast balance $(cat bankon-vault/agent-8004.address) --rpc-url hedera_testnet --ether        # HBAR
forge build --sizes                                                             # §5 limits

# 1. deploy from an encrypted keystore (--sender is required with --keystore in Foundry 0.3.0; --slow sends one tx at a time)
#    With keycreator --agent the password is in the BANKON vault: wrap the command in
#    keycreator/with-password.sh agent-8004 -- … --password-file {PW} …   (hedera/scripts/deploy-testnet.sh does this itself)
forge script script/DeployINFT4.s.sol --rpc-url hedera_testnet --broadcast --slow \
  --keystore bankon-vault/keystore/agent-8004 --password-file bankon-vault/agent-8004.password --sender $(cat bankon-vault/agent-8004.address)

# 2. verify through Sourcify (HashScan reads Sourcify; manual HashScan verification is disabled)
forge verify-contract <0x address> src/X.sol:X --chain-id 296 \
  --verifier sourcify --verifier-url https://sourcify.dev/server \
  --constructor-args $(cast abi-encode "constructor(address)" $ARG)
```

**Tips:**
- Verification needs the EVM address. The `0.0.N` form can't be used (`evm/development/verifying`).
- Deploying from the same compile artifacts gives a full (perfect) match on Sourcify.
- Foundry simulates locally first, and its local EVM doesn't know the HTS system contract at `0x167`. Keep HTS calls out of Foundry scripts and send them from the SDK.
- Rehearse every script on anvil first (§9), then on Solo if it touches Hedera-specific behaviour.

## 8. Native services from code (`@hiero-ledger/sdk`, `@hashgraph/hedera-agent-kit`)
- **SDK package:** for JavaScript, import from `@hiero-ledger/sdk` (new releases), not `@hashgraph/sdk`.
- **HCS:**
  - Create a topic with `TopicCreateTransaction` and post with `TopicMessageSubmitTransaction`.
  - Read messages at `GET /api/v1/topics/{id}/messages?order=desc&limit=25`; each payload is base64.
- **HTS:** create, associate and transfer with the SDK. From the EVM, use the HTS system contract (HIP-719 `associate()` on the token address).
- **Account activity:**
  - `GET /api/v1/transactions?account.id=0.0.N&type=credit|debit`.
  - HashScan link: `https://hashscan.io/<network>/transaction/<txId>`.
- **x402:**
  - Facilitator: Blocky402 at `https://api.testnet.blocky402.com`, network `hedera:testnet`, scheme `exact`.
  - Asset: HBAR is `0.0.0`, priced in tinybars.
  - Settlement is a native CryptoTransfer, so a contract `payTo` gets the balance without running any code (§4).
  - Mainnet is "coming soon" in the quickstart. Check again before the mainnet demo.

## 9. Local rehearsal with Foundry and anvil
- **What anvil can and can't show.** Anvil is a plain Ethereum chain. It proves our deploy logic, addresses and access control. It does **not** model tinybars, CryptoTransfer credits, HTS, or the Hedera payload caps. Those are checked on Solo or on testnet.
- **What has been rehearsed** (⚒, 2026-12-02):

| Step | Result |
|---|---|
| Nick's proxy present on anvil | yes (anvil ships it) |
| Create3d placed via Nick's proxy with the published initcode | `0xa5A2581d564248801cc5e06DbB764c99c170320A` (matches the address on 1, 10, 137, 8453 and 42161), 305,124 gas |
| `Create3d.deploy`: prediction, deploy, call | `addressOf` = deployed address; `isDeployed` = true; the code runs |
| Same salt again | reverts |
| Same salt, other deployer | different address (namespaced) |
| `forge build --sizes`, iNFT4 sources | all deployable contracts under EIP-170; iNFT_7857 initcode 27,568 B (§5) |
| `DeployINFT4.s.sol` as bankon.eth, impersonated (`anvil --auto-impersonate`, `--unlocked --sender`, no key) | 8/8 stages. Vanity addresses `0x7857…5d88`, `0x8887…b888` and `0x77AE…9777`. Gas: iNFT_7857 5,635,426 · Agency 3,536,172 · THOT_v1 1,321,892 · factory 305,124 (all under 15M) |
| `hedera/scripts/deploy-testnet.sh --broadcast` on anvil `--chain-id 296`, throwaway keystore | 8/8 with every live-chain guard on. Create3d placed; roles handed to bankon.eth; deployer holds nothing |
| Found by the rehearsal | Foundry 0.3.0 does not take `msg.sender` from `--keystore` alone, so pass `--sender`. The script's no-signer guard caught it |
| iNFT4 tests, one file at a time | every file run so far passes (see `hedera/README.md`) |

- **Receipts** from these rehearsals are in `hedera/deployments/rehearsals/`. They are local only.
- **Machine note.** The via-IR build of the whole iNFT4 suite (124 files) runs out of memory on 5.8 GB of RAM. Build the sources alone (`forge build --skip test --skip script`, 0.8 GB peak), and run tests in sparse mode by path: `FOUNDRY_SPARSE_MODE=true forge test --match-path 'test/*.t.sol'`.

## 10. Testnet → mainnet checklist
1. Rehearse on anvil (§9), then deploy to testnet, verify and smoke-test. Record `deployments/296.json`, with each address's EVM address, `0.0.N` ID, tx hash and HashScan link.
2. Run `forge build --sizes`. Every deployed contract must be under EIP-170. Anything with initcode over ~24 KB goes through Create3d.
3. Fund the mainnet ECDSA account, complete the hollow account, and check the balance.
4. **The operator signs every mainnet transaction as bankon.eth and approves each one individually.** Claude prepares the commands and never holds the key.
5. Use the same deployer key and the same Create3d salts, so addresses match testnet.
6. Verify on Sourcify (chain 295) and confirm that HashScan shows the contract as verified.
7. Record `deployments/295.json` and update the README proof table.
