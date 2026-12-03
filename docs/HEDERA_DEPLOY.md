# Hedera deployments: testnet and mainnet, the definitive short guide

Sources:
- docs.hedera.com, read 2026-12-02. These pages:
  - evm/tools/foundry/setup
  - evm/development/{deploying, gas-fees, verifying, json-rpc}
  - evm/differences/{index, hbar-decimals}
  - learn/core-concepts/accounts/auto-account-creation
- On-chain checks made from this machine the same day (marked ✔).

## 1. Networks
| | Testnet | Mainnet |
|---|---|---|
| Chain ID | **296** ✔ | **295** ✔ |
| Public JSON-RPC (dev only, rate-limited) | `https://testnet.hashio.io/api` ✔ | `https://mainnet.hashio.io/api` ✔ |
| Alt RPC | `https://296.rpc.thirdweb.com` | `https://295.rpc.thirdweb.com` |
| Production RPC | Validation Cloud · QuickNode · Hgraph · Linkpool · self-hosted relay | same |
| Mirror node REST | `https://testnet.mirrornode.hedera.com/api/v1` | `https://mainnet.mirrornode.hedera.com/api/v1` (50 rps/IP) |
| Explorer | `https://hashscan.io/testnet/…` | `https://hashscan.io/mainnet/…` |
| Funding | faucet: 100 test HBAR per request at portal.hedera.com | buy HBAR; send it to the EVM address (see §2) |

Previewnet is 297 and local is 298.

## 2. Accounts and keys
- **Use ECDSA (secp256k1) keys.** Foundry, the relay and the Agent Kit's EVM tools all need them. Ed25519 accounts can't sign EVM transactions.
- **Testnet:** create an account at portal.hedera.com, choosing ECDSA. Copy the *HEX-encoded* private key into `.env`, never into chat.
- **Mainnet:** send HBAR to the key's EVM address (`0.0.<evmAddress>`). Under HIP-583 that auto-creates a **hollow account**. It becomes complete the first time it pays for a transaction signed by that ECDSA key; the first deploy does this.
- Every account has two identities: `0.0.N` and its EVM alias `0x…`. HashScan shows both. Record both in `deployments/<chainId>.json`.

## 3. Units: the #1 bug source
- **Inside contracts,** `msg.value`, `address.balance` and `call{value:}` are in **tinybars** (8 decimals): 1 HBAR = 1e8.
- **On the JSON-RPC wire,** the transaction `value`, `eth_getBalance` and `eth_gasPrice` are in **weibars** (18 decimals). 1 tinybar = 1e10 weibar.
- **Never scale by 1e10 inside a contract.** A nonzero value below 1 tinybar is rejected (−32602).
- `tx.gasprice` is tinybars per gas.

## 4. EVM compatibility
- **Prague (Pectra) EVM.** Cancun opcodes work (TLOAD/TSTORE/MCOPY). So `solc 0.8.24 --evm-version cancun` (our setting) is fine.
- **Not supported:** blobs (type 3) and EIP-7702 (type 4). Type-2 (EIP-1559) transactions are accepted, but the priority fee is ignored because fees are fixed by the network.
- **Return values that differ from Ethereum:**
  - `block.basefee` = 0
  - `block.difficulty` = 0
  - COINBASE = 0.0.98
  - There is no PREVRANDAO; use the PRNG system contract at `0x169`.
- **Native HBAR transfers do not trigger `receive()`/`fallback()`.** Pay contracts through an explicit payable function. This matters for the ERC-6551 agent accounts.
- **Restrictions:**
  - System contracts (HTS `0x167`, exchange rate `0x168`, PRNG `0x169`) can't be reached through `delegatecall`.
  - HTS tokens need association before a transfer.
  - SELFDESTRUCT follows EIP-6780.
- **Size and gas limits:**
  - Contract creation is about **24 KB** (EIP-170-aligned, set by the network).
  - Calls go up to 128 KB.
  - Gas per transaction is around **15M**; above that, INDIVIDUAL_TX_GAS_LIMIT_EXCEEDED.
- **Gas billing:** since HIP-1249 you pay **gas used**, with no minimum share of the limit. Running out of gas costs everything used. Hitting the ops throttle costs only intrinsic gas.

## 5. Deterministic addresses (Create3d)
- **Nick's CREATE2 proxy `0x4e59b44847b379578588920cA78FbF26c0B4956C` is deployed on 296 and 295** ✔.
- So Create3d can be placed at its canonical address **`0xa5A2581d564248801cc5e06DbB764c99c170320A`** on both: salt `deltaverse.create3d.v1`, and the published bytecode `contracts/artifacts/create3d/Create3d.json`. Never recompile that bytecode.
- Not yet placed on either chain ✔ (2026-12-02).
- Create3d salts are namespaced by the caller, so the same deployer key and the same salt give the same address on every chain.
- **ERC-8004:** the official registries are on **testnet** at Identity `0x8004A818BFB912233c491871b3d84c89A494BD9e` ✔ and Reputation `0x8004B663056A597Dffe9eCcC1965A193B7388713`. They are **not on mainnet** ✔. For mainnet, deploy them ourselves via Create3d, or reuse the official vanity procedure (`VANITY_DEPLOYMENT_GUIDE.md` in erc-8004/erc-8004-contracts).

## 6. Foundry: deploy and verify
`foundry.toml`:
```toml
[rpc_endpoints]
hedera_testnet = "https://testnet.hashio.io/api"
hedera_mainnet = "https://mainnet.hashio.io/api"
```

Steps:
```bash
# 0. preflight (read-only)
cast chain-id --rpc-url hedera_testnet                                 # 296
cast code 0x4e59b44847b379578588920cA78FbF26c0B4956C --rpc-url hedera_testnet   # non-empty
cast balance $DEPLOYER --rpc-url hedera_testnet --ether                # weibar → shown as "HBAR"

# 1. deploy (key from env; never on the command line or in chat)
forge script script/Deploy.s.sol --rpc-url hedera_testnet --broadcast

# 2. verify through Sourcify (HashScan reads Sourcify status; manual HashScan verify is disabled)
forge verify-contract <addr> src/X.sol:X --chain-id 296 \
  --verifier sourcify --verifier-url https://sourcify.dev/server \
  --constructor-args $(cast abi-encode "constructor(address)" $ARG)
```

Tips:
- If simulation fails on HTS precompile calls (Foundry's local EVM doesn't know `0x167`), keep HTS calls out of scripts, or broadcast them from the SDK.
- With Hashio's rate limits, add `--slow` for multi-transaction scripts.

## 7. Native services from code (`@hiero-ledger/sdk` / `@hashgraph/hedera-agent-kit`)
- **HCS:**
  - `TopicCreateTransaction` creates a topic; `TopicMessageSubmitTransaction` submits to it.
  - Read messages at `GET /api/v1/topics/{id}/messages?order=desc&limit=25` (the payload is base64).
- **HTS:** create, associate and transfer with the SDK. From EVM, use the HTS system contract (HIP-719 `associate()` on the token address).
- **Account activity:** `GET /api/v1/transactions?account.id=0.0.N&type=credit|debit`. HashScan link: `https://hashscan.io/<net>/transaction/<txId>`.
- **x402 on Hedera:**
  - Blocky402 facilitator `https://api.testnet.blocky402.com`, network `hedera:testnet`, scheme `exact`.
  - HBAR is asset `0.0.0`, priced in tinybars.
  - Its mainnet availability is "coming soon" in the quickstart; re-check before the mainnet demo.

## 8. Testnet → mainnet checklist
1. Testnet deploy, verify and smoke test pass. Record addresses in `deployments/296.json`.
2. `forge build --sizes`: every contract under 24 KB.
3. Mainnet ECDSA account funded, hollow account completed, balance checked.
4. **The operator approves each mainnet transaction individually.**
5. Use the same Create3d salts, so addresses match testnet where the deployer is the same.
6. Verify on Sourcify (chain 295) and check HashScan shows "verified".
7. Record `deployments/295.json` and update the README proof table.
