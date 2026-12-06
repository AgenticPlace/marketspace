# ENS plan: agent names on ENSv2 Sepolia with ENSIP-25/26/28/31 records

**Status on 2026-12-03: live.** `agenticplace.eth` and `agent-8004.agenticplace.eth` are registered on Sepolia with their records verified and linked both ways with ERC-8004 agentId 222 (transactions in [docs/status/ROADMAP.md](../docs/status/ROADMAP.md) and [docs/status/TESTNET_PROOF.md](../docs/status/TESTNET_PROOF.md)). What follows is the plan as written on 2026-12-02, when nothing had been sent. The contracts are verified on-chain, the price was read on-chain, and the whole flow was dry-run against Sepolia with `eth_call`. The parts that are still unverified are listed in section 7.

**Added 2026-12-05 (nothing sent on any chain):** the spawn and prune demo is ready and rehearsed on a fork (`agents/agent-2.json`); subname minting as a service on ENSv2 is written as `service-grant`, `service-revoke` and `service-status` (section 3a); ENSv2 is live on mainnet, and the path that moves bankon.eth to it is written, simulated on mainnet and rehearsed on a mainnet fork (section 6); the tests are in `test/` (section 5a). Every step that still needs a signature is listed in section 8.

Tool: [`scripts/agentens.sh`](scripts/agentens.sh), a bash script built on `cast` and `jq`. Inputs: [`config/sepolia.json`](config/sepolia.json) for protocol addresses, and [`agents/<agent>.json`](agents/agent-8004.json) for every record value.

Sources are cited by file:line. "deploy branch" means `~/ethglobal-refs/src/ensdomains_contracts-v2@deploy-mainnet-v2-20261002/contracts/` (ensdomains/contracts-v2 `deploy/mainnet-v2-20261002` @ 0f10caf). That branch matches the deployed Sepolia bytecode; `main` is stale. "ensips" means `~/ethglobal-refs/src/ensdomains_ensips/ensips/`. "docs" means `~/ethglobal-refs/docs/docs.ens.domains/llms-full.txt`.

---

## 1. Sepolia contracts and how each was verified

Every address below appears in both places:
- the ENS docs deployments table (`docs/docs.ens.domains/learn/deployments.html`, "Sepolia (ENSv2)");
- the deploy branch's `deployments/sepolia/addresses.md` (deployed 2026-10-01).

I checked them on 2026-12-02 against `https://ethereum-sepolia-rpc.publicnode.com` (chain id 11155111) in two ways:
- **Bytecode:** `cast code` returned code at every address. For each contract, I compared the runtime bytecode with the `deployedBytecode` in the deploy branch's `deployments/sepolia/<Contract>.json`. The lengths are equal. Every byte that differs is a zero placeholder in the artifact, which is an immutable slot. There were 0 non-placeholder differences, so the deployed code is the source I read.
- **Function reads:** the `cast call` results are in the table.

| Contract | Address | On-chain check |
|---|---|---|
| UpgradableUniversalResolverProxy | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` | `implementation()` = ManagedUniversalResolverProxy `0x6d80F2172CFdEc5730fE683860C33d26fC42e6F1`, whose `implementation()` = UniversalResolverV2 `0x24e1d8e0…2d72` (bytecode matched). `isENSv2()` = true. The docs say to use only this proxy (docs:10012). |
| RootRegistry | `0xB458D6a3a77919449d03e7A6903C26827c1eC43f` | **Discovered** from `ManagedUniversalResolverProxy.ROOT_REGISTRY()`. |
| ETHRegistry (.eth PermissionedRegistry) | `0xD4eBcbBdF463C9c45784603Db0dDD499BC44A8B4` | **Discovered** from `RootRegistry.getSubregistry("eth")`. It equals `ETHRegistrar.ETH_REGISTRY()`. Bytecode matched. |
| ETHRegistrar | `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` | Bytecode matched. `supportsInterface(0xc1401b80)` (IETHRegistrar) = true. `ETHRegistry.hasRoles(0, ROLE_REGISTRAR=1, registrar)` = true. `MIN_COMMITMENT_AGE` = 60, `MAX_COMMITMENT_AGE` = 86400, `MIN_REGISTER_DURATION` = 2419200, `GRACE_PERIOD` = 2419200. `owner()` = `BENEFICIARY()` = `0x84D3…39D3`. |
| StandardRentPriceOracle | `0x8196665D4ca7488B6474a9EC8E7d2719FB42263A` | **Discovered** from `ETHRegistrar.rentPriceOracle()`. Bytecode matched. `isPaymentToken(MockUSDC)` = true, with ratio (1, 1000000). |
| MockUSDC (payment token) | `0x240b0316df57887dbbe58b586508b19e633a14aa` | Bytecode matched `test/mocks/MockERC20.sol`, whose `mint(address,uint256)` is open to anyone (:26). `decimals()` = 6. An `eth_call` of `mint` succeeds. |
| VerifiableFactory | `0xda70306c98e97ece36f997a21368e53298572991` | Bytecode matched. `proxyLogic()` = `0xC41576B4B809B99CF0fF2e5B41b4F147cd9b6BDd`. The CREATE2 formula in the script reproduced a real `ProxyDeployed` event: sender `0xb60e…20a9` with salt `keccak256(abi.encode(keccak256("OwnedResolver"), sender, 0))` gives proxy `0xfe2308bf…08fc8`. So the ENS app uses the documented salt scheme (docs:11730). |
| PermissionedResolverImpl | `0x115eb53f0c60696633855f90b138178fb40b2b2c` | Bytecode matched (this was already settled in docs/reference/REFERENCES.md). |
| UserRegistryImpl | `0x9bd8a88719068d09ecee662f36c0e3856708366a` | Bytecode matched. |

**Price, read on-chain (open item #7 in docs/project/ARCHITECTURE.md is now answered).**
- `ETHRegistrar.isAvailable("agenticplace")` = **true**. The name is not on v2 and was not pre-migrated from v1.
- `getRegisterPrice("agenticplace", 31536000, MockUSDC)` = **base 8000021, premium 0**, which is 8.000021 MockUSDC for one year.
- The same call with MockDAI gives 8.000020944e18.
- This matches the documented $8/yr for names of 5 or more characters (docs:5943 and following).
- `isAvailable("bankon")` on Sepolia = true. `isAvailable("agentic")` = false.

`agentens.sh check` repeats all of these checks every time it runs. The script hard-codes no protocol address: the six it needs are in `config/sepolia.json`, and it derives the rest (RootRegistry, ETHRegistry, oracle) on-chain.

## 2. Registering agenticplace.eth (ENSv2 commit/reveal, paid in ERC-20)
**Done 2026-12-03:** owner agent-8004, expiry 2027-12-03, 7 transactions (`test/logs/2026-12-03/ens-parent-broadcast*.log`).

ENSv2 keeps commit/reveal, but payment is an ERC-20 pulled with `safeTransferFrom`, not ETH:
- `register()`: ETHRegistrar.sol:123-171.
- Payment: :150.
- Docs: docs:5943 and following.

Registration takes the subregistry and the resolver as arguments, so the parent's resolver and subname registry are deployed first, at deterministic addresses, and wired in at registration.

`agentens.sh parent --sender <OPERATOR> [--mint-mock]` produces these steps:

| # | Call | Source |
|---|---|---|
| 1 | `VerifiableFactory.deployProxy(PermissionedResolverImpl, salt, initialize([(operator, ALL_ROLES)], []))`. Salt = `keccak256(abi.encode(keccak256("OwnedResolver"), operator, 0))`, the ENS app's own convention, so the parent resolver is the operator's normal one. | docs:11652-11900, PermissionedResolver.sol:119-126 |
| 2 | `VerifiableFactory.deployProxy(UserRegistryImpl, keccak256(abi.encode(keccak256("UserRegistry"), namehash("agenticplace.eth"), 0)), initialize([(operator, ALL_ROLES)]))` | docs:11730, UserRegistry.sol:59-70 |
| 3 | (testnet, `--mint-mock`) `MockUSDC.mint(operator, price)` if the balance is short | MockERC20.sol:26 |
| 4 | `MockUSDC.approve(ETHRegistrar, base+premium)`, with the price read live from `getRegisterPrice` | ETHRegistrar.sol:179-191 |
| 5 | `ETHRegistrar.commit(keccak256(abi.encode(label, owner, secret, subregistry, resolver, duration, referrer)))`. The script checks its local hash against the on-chain `makeCommitment`. The secret comes from `openssl rand -hex 32` and is stored at `ens/state/<name>.commit.json` (0600, git-ignored) before the commit is sent. | ETHRegistrar.sol:114-120, :205-221 |
| 6 | Wait at least `MIN_COMMITMENT_AGE` (60 s) and less than `MAX_COMMITMENT_AGE` (86400 s). The script reads both on-chain and sleeps. | ETHRegistrar.sol:230-242 |
| 7 | `ETHRegistrar.register("agenticplace", operator, secret, userRegistry, parentResolver, 31536000, MockUSDC, 0x0)`. The owner receives `REGISTRATION_ROLE_BITMAP`: set-subregistry and set-resolver (each with its admin variant), plus `CAN_TRANSFER_ADMIN`. | ETHRegistrar.sol:18-23, :123-171 |
| 8 | `UserRegistry.setParent(ETHRegistry, "agenticplace")`. This makes the registry canonical: `LibResolution.findCanonicalName` walks `getParent()`. Resolution does not need it, but indexers and explorers do. | PermissionedRegistry.sol:175-182, universalResolver/libraries/LibResolution.sol:169-192 |

Dry-run result against live Sepolia, using `--simulate` from a placeholder sender:
- Steps 1, 2, 4 and 5 succeed under `eth_call`.
- Step 7 reverts with `CommitmentTooOld` (selector 0x0cb9df3f), as it must when there is no commit.
- Step 8 is skipped, because its target does not exist until step 2.

Gas, from `cast estimate`: step 1 is 817k, step 2 is 934k, step 5 is 129k. Step 7 cannot be estimated before a real commit.

Every step is idempotent: on a re-run, the script skips any proxy that is already deployed, a name the sender already owns, a sufficient allowance, a live commitment, and a parent that is already set.

## 3. Creating each agent subname (one resolver per agent)
**Done for agent-8004 2026-12-03:** resolver `0xadfF8632E1632E985C42488881caa235DB88D9eF`, 10 records, 4 delegated keys. `verify` passes (`test/logs/2026-12-03/ens-agent-verify.log`).

The settled design calls for `grantSetterRoles` and one resolver per agent (docs/reference/REFERENCES.md, ENS section).
- **Why one resolver per agent:** a setter role covers its key on every name the resolver serves (decodeSetter, PermissionedResolver.sol:307-338). The docs give the same pattern: "point those names at a separate resolver instance" (docs:9919).
- **Why a UserRegistry:** each subname then has its own resolver pointer and an owned ERC-1155 token (docs:9864-9878).

`agentens.sh agent --sender <OPERATOR>`, with records from `agents/<agent>.json`:

| # | Call | Source |
|---|---|---|
| 1 | `VerifiableFactory.deployProxy(PermissionedResolverImpl, keccak256(abi.encode(keccak256("AgentResolver"), agentSigner, 0, namehash(agentName))), initialize([(operator, ALL_ROLES)], [setText…, setData…, setAddress…]))`. The salt domain is `AgentResolver`, not the app's `OwnedResolver`: with one key as both operator and agent signer (agent-8004 on Sepolia), `OwnedResolver` gave the parent and the agent the same address (found by `--simulate`, 2026-12-03; the script now refuses a match). Since 2026-12-05 the salt also carries the agent name's namehash: without it, two agents with the same signer (agent-8004 and agent-2) were given one resolver address, and the second agent would have been registered against the first agent's resolver with no records of its own. agent-8004's resolver `0xadfF…D9eF` was deployed with the earlier salt; the script finds an existing resolver through the registry's pointer, so nothing changes for it. **All records are written in this same transaction:** `initialize` multicalls the setters, and role checks are skipped while initializing. | PermissionedResolver.sol:119-126, :370-379; AbstractRecordResolver.sol:95-106 |
| 2 | `UserRegistry.register(label, owner, 0x0, agentResolver, tokenRoleBitmap, expiry)`. The operator holds ROLE_REGISTRAR at the registry root. The expiry is the parent's expiry, read on-chain from `ETHRegistry.getExpiry(labelhash)`. | PermissionedRegistry.sol:210-223, :448-514 |
| 3 | `agentResolver.multicall([grantSetterRoles(setText(name, key, ""), agentSigner) …])` for each key in `.delegate`. `multicall` uses delegatecall, so `msg.sender` stays the operator, who holds the admin roles. A key the signer already holds is left out: the script asks the resolver for the setter's resource and role (`decodeSetter`) and reads `roles(resource, signer)`, so a second run of `agent` sends nothing. | PermissionedResolver.sol:254-261, :307-338; AbstractRecordResolver.sol:95 |

Dry-run against live Sepolia used a test JSON with nine records: context, two endpoints, ENSIP-25, coin-60 address, ENSIP-28 listing + proof + chains, and ENSIP-31.
- Step 1 succeeds under `eth_call`. Estimated gas: 5.22M, most of it the `agent-context` text.
- Decoding its calldata gives back exactly the records listed in section 4.

The other commands:
- `records`: rewrites records later, in one `multicall`, on the resolver that the registry points to.
- `prune`: `UserRegistry.unregister(labelhash)` (PermissionedRegistry.sol:227-238). The resolver contract stays deployed; a later `agent` for the same name reuses it and sends only the registration.
- `service-grant`, `service-revoke`, `service-status`: section 3a.
- `selftest`: offline checks, section 5a.
- `verify`: reads everything back through the Universal Resolver proxy with `resolve(dnsName, text|data|addr(...))` (AbstractRecordResolver.sol:110-159).

Names are DNS-encoded for the setters, which take `bytes name` (PermissionedResolver.sol:188, :221). The script accepts only plain lowercase `[a-z0-9-]` labels, which are already ENSIP-15 normal.

## 3a. Subname minting as a service on ENSv2
The operator wants subname minting under its names, and minting offered as a service. On ENSv2 this needs no new contract: the name's UserRegistry has per-role access control, so the holder of a name lets another account mint for it.

- **Grant:** `agentens.sh service-grant --service <ADDR> --sender <HOLDER>` sends `UserRegistry.grantRootRoles(0x1001, <ADDR>)`. `0x1001` is `ROLE_REGISTRAR` (1 << 0) with `ROLE_UNREGISTER` (1 << 12), from `config.serviceRoleBitmap` (RegistryRolesLib.sol:9, :24; EnhancedAccessControl.sol:134-141).
- **What the service can do:** register a subname of the name (`_register` checks `ROLE_REGISTRAR` on the root, PermissionedRegistry.sol:448-466) and unregister one (`unregister` checks `ROLE_UNREGISTER`, :227-238, and a root role covers every subname). It runs the ordinary `agent` and `prune` commands with its own `--sender`. It deploys each customer's resolver itself, so it holds the admin roles on that resolver.
- **What it cannot do:** grant its roles to anyone else, because no admin role is included; change the registry's parent; touch the parent name's own token, resolver or subregistry pointer, which live in the `.eth` registry.
- **Take it back:** `agentens.sh service-revoke --service <ADDR> --sender <HOLDER>` sends `revokeRootRoles(0x1001, <ADDR>)`.
- **Read it:** `agentens.sh service-status --service <ADDR>`.
- **Rehearsed** on a fork of Sepolia with `agenticplace.eth`, and on a fork of mainnet with `bankon.eth` (section 5a): before the grant the service's registration reverts; after it the service spawns and prunes `agent-3`; it cannot pass the roles on or call `setParent`; after the revoke its registration reverts again.
- **Selling names:** the grant itself takes no fee. The paid storefront is the agent's name desk, which charges over x402 and registers with this role: [NAME_DESK.md](NAME_DESK.md). No contract that charges per mint is written.

## 4. Record keys and value encodings

All values come from `agents/<agent>.json`. A value that starts with `TODO` is skipped with a warning. Besides the keys below, a `texts` object in the file is written as plain ENSIP-5 text records (`setText`), one per key; `agents/mainnet/bankon.eth.json` uses it for `avatar` and `com.twitter`.

### ENSIP-26: agent text records (ensips/26.md)
| Key | Value | Spec |
|---|---|---|
| `agent-context` | text: the Markdown in `.contextFile` | 26.md:31-34 (key, any format, published via `text()`) |
| `agent-endpoint[mcp]`, `agent-endpoint[a2a]`, `agent-endpoint[web]` | text: a URL. The script requires `http(s)://` or `ipfs://`. | 26.md:38-39, :43-47 (protocols), :57 (MUST be a valid URL) |

Written with `setText(bytes name, string key, string value)` (PermissionedResolver.sol:221).

### ENSIP-25: agent registry verification (ensips/25.md)
- **Key:** `agent-registration[<registry>][<agentId>]`, where `<registry>` is the ERC-7930 interoperable address as `0x` hex and `<agentId>` contains no `[` or `]` (25.md:32-38).
- **Value:** `"1"`. Any non-empty value verifies; "1" is RECOMMENDED (25.md:42).
- **EVM registries:** encoded with a 20-byte address (25.md:57), following the example at 25.md:65-74.
- **For the ERC-8004 IdentityRegistry on Hedera testnet (chain 296):**
  - registry = `0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e`;
  - so the key is `agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][<agentId>]`.
  - The hex is lowercase, as in the spec example. A text key is an exact string, so verifiers must use the same case.
- **Reverse leg:** the ERC-8004 registration file for the agentId should list `{"name":"ENS","endpoint":"agent-8004.agenticplace.eth"}` (ERC8004SPEC.md:85-88). ENSIP-25 also requires that clients can read the claimed name from the registry (25.md:48, :86).

### ENSIP-28: owned accounts (ensips/28.md), stored as ENSIP-24 data records
| Key | Value | Spec |
|---|---|---|
| `accounts[296]` | `abi.encode(address, address, …)`: 32-byte words, each address in the low 20 bytes | 28.md:35-46 (chain id in base 10, no leading zeros) |
| `accounts[296][0x<lowercase account>]` | `abi.encode(uint256 expiresAt, bytes signature)` | 28.md:61-67 |
| `accounts-chains` (optional) | `abi.encode(uint256 chainId, …)` | 28.md:51-54 |

- **Setter:** `setData(bytes name, string key, bytes value)` (PermissionedResolver.sol:188). It is read back with `data(bytes32,string)` (24.md:44-47).
- **`expiresAt`:** must be non-zero and in the future, at most 2 years ahead (28.md:72). The script enforces both.
- **Consent signature:** EIP-712 (28.md:80-93).
  - Domain: `{name:"ENS Name Owned Accounts", version:"1", chainId:<chain of the name's records = 11155111>}`, with no verifyingContract.
  - Struct: `Consent(bytes32 node, uint256 accountChainId, address account, uint256 expiresAt)`.
  - Checked against the spec with `cast keccak`: Consent typehash `0x8dff32c1…a94d` and Sepolia domain separator `0x0e8de794…9cd6` (28.md:95-100).
  - `cast wallet sign --data --from-file` gives the same signature as signing the hand-computed digest. With a throwaway key, `ecrecover` returned the signer.
- **Who signs:**
  - an EOA account signs for itself;
  - for the agent's ERC-6551 account, the holder of the bound iNFT signs. The account validates through ERC-1271 (`iNFTAccount.sol:186-191`, which calls `SignatureChecker` on `owner()`; 28.md:113-115, :153). The TBA and its token must be on the same chain, Hedera testnet (28.md:166).
- **Producing the proofs:** `agentens.sh consent` writes the typed-data JSON per account and, given `--keystore`/`--password-file`, signs it locally. `verify` checks each proof: by ERC-1271 on the chain's RPC (`config.accountRpcs`) if the account has code, otherwise by `ecrecover`.

### ENSIP-31: payment preference (ensips/31.md), stored as an ENSIP-24 data record
- **Key:** `payment-preference` (31.md:38).
- **Value:** ERC-7930 entries concatenated directly, with no delimiter (31.md:41-44). A token is an interoperable address. A native asset is a chain identifier with a zero-length address (31.md:53-57).
- **Native HBAR on Hedera testnet:** `0x0001000002012800`. On Hedera mainnet (295) it would be `0x0001000002012700`.
- **Format check:** `agentens.sh selftest` reproduces the spec's three-entry example byte for byte (31.md:85-92), and the ENSIP-25 example (25.md:68).

### ENSIP-9 address (optional)
- `.addresses[]`: `setAddress(name, coinType, bytes)` (PermissionedResolver.sol:164).
- ENSIP-28 keeps payment addresses in address records, not in `accounts` (28.md:121, :127).

## 5. Operator runbook

```bash
export RPC=https://ethereum-sepolia-rpc.publicnode.com NAME=agenticplace.eth AGENT=agent-8004
ens/scripts/agentens.sh selftest
ens/scripts/agentens.sh check  --sender $OPERATOR                     # read-only
ens/scripts/agentens.sh parent --sender $OPERATOR --mint-mock --simulate   # dry-run
ens/scripts/agentens.sh parent --sender $OPERATOR --mint-mock --broadcast --keystore $KS --password-file $PW
# fill agents/agent-8004.json (signer, owner, endpoints, agentId, account addresses + expiresAt)
ens/scripts/agentens.sh consent --keystore $HOLDER_KS --password-file $HOLDER_PW   # local signing only; paste signatures
ens/scripts/agentens.sh agent  --sender $OPERATOR --simulate
ens/scripts/agentens.sh agent  --sender $OPERATOR --broadcast --keystore $KS --password-file $PW
ens/scripts/agentens.sh verify
```

- **Password files:** with the BANKON vault, pass the password through `keycreator/with-password.sh <name> -- ens/scripts/agentens.sh … --password-file {PW}`, so it lives only in a 0600 temp file.
- **Broadcast safety:** `--broadcast` refuses to run unless all of `--keystore`, `--password-file` and `--sender` are given. It also checks that the keystore's address equals `--sender`.
- **No private keys:** `--private-key` is rejected, and so is any `PRIVATE_KEY`/`ETH_PRIVATE_KEY` in the environment.
- **Log:** every sent transaction is appended to `ens/state/txlog`.

## 5a. Tests
| Command | What it covers | Result on 2026-12-05 |
|---|---|---|
| `ens/test/run.sh` | Offline, no RPC. `selftest`: the ENSIP-25 and ENSIP-31 examples, the ENSIP-28 type hash and both domain separators from the spec (28.md:95-100), the DNS encoding, the CREATE2 addresses of the two proxies that are live on Sepolia, the digests of the two consents that verify on-chain. `abi-check.sh`: every function the script sends or reads exists with those argument types in the ABI of the contract deployed on Sepolia. Then: private keys, mnemonics and a broadcast without keystore are refused before any RPC is read; every JSON file parses; context files exist; consent expiries are more than 30 days ahead. | 28 passed, 0 failed (`test/logs/2026-12-05/offline.log`) |
| `flock <heavy.lock> ens/test/rehearse-fork.sh` | A local anvil fork of Sepolia, the holder of `agenticplace.eth` impersonated. Sends the exact `to` and `calldata` the dry run prints: spawn `agent-2` (3 transactions), read it back through the Universal Resolver, prune it, spawn it again, then the whole minting service flow of section 3a. | 34 passed, 0 failed (`test/logs/2026-12-05/rehearse-fork.log`) |
| `flock <heavy.lock> ens/test/rehearse-mainnet-fork.sh` | A local anvil fork of mainnet, the holder of `bankon.eth` impersonated: section 6. | 26 passed, 0 failed (`test/logs/2026-12-05/rehearse-mainnet-fork.log`) |

The fork rehearsals use no key and send nothing to a real network. They read the public RPC to fill the fork.

## 6. Mainnet: bankon.eth on ENSv2, and <agent>.bankon.eth
**Nothing in this section has been sent.** Everything below was read on Ethereum mainnet on 2026-12-05, simulated there with `eth_call`, and rehearsed on a local fork.

**ENSv2 is live on mainnet.** `config/mainnet.json` holds the addresses from the deploy branch's `deployments/mainnet/addresses.md`. `agentens.sh check` passes against them (`test/logs/2026-12-05/mainnet-check.log`): the Universal Resolver proxy `0xeEeE…EeEe` reports `isENSv2()` = true and leads to RootRegistry `0x2553…a91e` and the `.eth` registry `0xf60a…85e2`, which equals `ETHRegistrar.ETH_REGISTRY()`; the ETHRegistrar `0xd6d8…cc81` holds `ROLE_REGISTRAR` there; its oracle accepts USDC. The mainnet bytecode was not compared with the artifacts byte for byte, as section 1 did for Sepolia.

**Where bankon.eth stands (read 2026-12-05):**

| fact | value |
|---|---|
| ENSv1 | wrapped; NameWrapper `0xD4416b13…6401` holder `0x54165AdA93FA752cfec95F3f3bAE2676D3752A99`; fuses 196608 = `PARENT_CANNOT_CONTROL` and `IS_DOT_ETH`, so it is not Locked |
| ENSv1 expiry | registration ends 2027-01-20 (BaseRegistrar `nameExpires` 1800403583); wrapper expiry 2027-04-20 |
| ENSv2 | status RESERVED (1), no owner, resolver `ENSV1Resolver` `0x394d…c398`, expiry 2027-03-23 (1805760383). This is the premigration slot every v1 name was given (docs:7158-7167) |
| records on the v1 resolver `0x231b…8E63` | `addr` = `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`, `avatar` = `https://euc.li/bankon.eth`, `com.twitter` = `bankonwallet`; contenthash empty. Other text keys may exist: the public RPC refused the log query that would list them |
| primary name | `0x10f7…D169` has `bankon.eth` as its primary name |

**What the ENS docs and source say about a name in this state:**
- Renewal no longer goes through the v1 controller. An unmigrated name is renewed through `ETHRenewerV1` `0x56c4…cb68`, paid in an ERC-20; a migrated name through the ETHRegistrar (docs:7069, :4726).
- Migration is one transfer: the holder sends the v1 token to a migration controller with the label, the new owner, the subregistry and the resolver in the transfer data (docs:7080-7086). An unlocked wrapped name goes to `UnlockedMigrationController` `0xab82…eb64`. It keeps its reserved expiry and gets the same roles as a fresh registration (docs:7187-7195; UnlockedMigrationController.sol:132-166).
- **Migration clears the v1 resolver** (UnlockedMigrationController.sol:146), and the v1 token goes to the Graveyard. It cannot be undone. Every record the name should keep has to be written to the new resolver.
- A Locked name migrates through a different controller, which ignores the subregistry in the transfer data (LibMigration.sol:24-26). `agentens.sh` stops on a Locked name; that path is not written.

**The path, as `agentens.sh parent` now writes it** (`CONFIG=ens/config/mainnet.json NAME=bankon.eth PARENT_RECORDS=ens/agents/mainnet/bankon.eth.json`, sender = the holder):

| # | Call | Gas on the fork |
|---|---|---|
| 1 | `VerifiableFactory.deployProxy(PermissionedResolverImpl, …)`: bankon.eth's resolver at `0x566fA2330117Ff7d14e707270D06988E8565a6A5`, with the three records of `agents/mainnet/bankon.eth.json` written by `initialize` | 323,883 |
| 2 | `VerifiableFactory.deployProxy(UserRegistryImpl, …)`: the subname registry at `0x12D94DE549AB8Df41a920fEcbA3C4e228c65F2b2` | 202,194 |
| 3 | `NameWrapper.safeTransferFrom(holder, UnlockedMigrationController, uint256(namehash("bankon.eth")), 1, abi.encode(("bankon", holder, subnameRegistry, resolver)))` | 226,453 |
| 4 | `UserRegistry.setParent(.eth registry, "bankon")` | 80,747 |

- **Simulated on mainnet** from the holder with `eth_call`: steps 1, 2 and 3 succeed; step 4 has no target until step 2 is mined (`test/logs/2026-12-05/mainnet-parent-simulate.log`, which holds the full calldata).
- **Rehearsed on a mainnet fork** (`test/rehearse-mainnet-fork.sh`, 26 of 26): after the four transactions the ENSv2 owner of bankon.eth is the holder, the expiry is unchanged, `bankon.eth` still resolves to `0x10f7…D169` and that address still has it as its primary name, and the avatar and com.twitter records read back. Then `agent-8004.bankon.eth` is created in three transactions (990,197 + 129,954 + 269,780 gas) from `agents/mainnet/agent-8004.json` and its ENSIP-25, ENSIP-26 and ENSIP-31 records read back through the Universal Resolver. Then the service flow of section 3a runs under bankon.eth.
- **Cost:** 833,277 gas for the migration and 1,389,931 for the agent name. At the gas price read during the rehearsal (2.67 gwei) that is about 0.0022 ETH and 0.0037 ETH. The holder had 0.0646 ETH and 18.897636 USDC on 2026-12-05.
- **ENSIP-28 on the mainnet name:** a consent is bound to the name's node and to the chain of its records (28.md:80-100), so the two Sepolia signatures do not carry over. `agents/mainnet/agent-8004.json` marks both as TODO, and the script skips the accounts until they are signed (section 8, step M5).

## 6a. bankon.eth subnames, and subname minting as a service (operator decision, 2026-12-03)
The operator owns bankon.eth. It wants subdomain minting under bankon.eth, and subdomain minting offered as a service. There are now two ways to do it, and **they exclude each other**: migrating bankon.eth to ENSv2 sends its NameWrapper token to the Graveyard, and the v1 contracts below work through the NameWrapper.

**Way 1, ENSv2 (written and rehearsed here):** migrate bankon.eth (section 6), mint agent names with `agentens.sh agent`, and let a service account mint with `service-grant` (section 3a). This is the system the ENS prize is judged on. It has no payment logic.

**Way 2, ENSv1 NameWrapper (pre-existing contracts, `~/mindX/openagents/bankoneth/contracts/`, not rehearsed here):**
- `BankonSubnameRegistrar` (Flow A) mints `<label>.bankon.eth` in three steps: temp-self-own, write records, then transfer with `DEFAULT_FUSES`. Those fuses are soulbound: `PARENT_CANNOT_CONTROL | CANNOT_UNWRAP | CANNOT_TRANSFER | CAN_EXTEND_EXPIRY`.
  - Payment is by EIP-712 gateway vouchers, with a reputation gate and length-tiered pricing.
  - There is an optional ERC-8004 bundle.
  - `registerAgentSubname` is free for mindX agents.
- `BankonDomainHosting` (Flow C) is subname minting as a service for *other* owners' wrapped `.eth` names. The parent must have `CANNOT_UNWRAP` burned. The parent owner gets `ownerShareBps` of each sale; the rest goes to `BankonPaymentRouter`.
- `BankonInftAdapter` binds a subname to an iNFT and its ERC-6551 TBA, so the resolver's `addr` returns the TBA.
- The ENS docs say a parent must be **Locked** before it can issue subnames with fuses burned, or Emancipated subnames (llms-full.txt:590, :808). Locking is `NameWrapper.setFuses(namehash("bankon.eth"), CANNOT_UNWRAP)` from the holder. **It is one-way.** Since ENSv2, it also changes how the name can migrate later: a Locked name goes through `LockedMigrationController`, which keeps the fuses as roles and deploys its own WrapperRegistry (docs:7096-7108).
- Not checked: whether new NameWrapper subnames of an unmigrated name are still created and resolved as before, now that ENSv2 is live. The docs say unmigrated names keep their v1 record-write paths and resolve through the v1 mirror (docs:1512, :7091).
- No operator is approved on the NameWrapper today: `isApprovedForAll(0x5416…2A99, 0x10f7…D169)` = false.

**Do not lock bankon.eth before choosing.** Locking is needed only for Way 2 with soulbound subnames, and it closes the migration path of section 6.

## 7. Still unverified, said plainly

Items 1, 3, 4 and 5 of the list written on 2026-12-02 are closed: the transactions were sent on 2026-12-03, agentId 222 exists and is linked both ways, the ERC-6551 consent verifies by ERC-1271 on chain 296, and no value in `agents/agent-8004.json` is TODO. `agentens.sh verify` on 2026-12-05 still reads all of it back (`test/logs/2026-12-05/sepolia-verify.log`). What remains:

1. **The full ERC-7930 text was not read.** It is not in the local mirror, and I did not download it. The encoder is built from the ENSIP-25 and ENSIP-31 examples, which `selftest` reproduces. Its handling of a 2-byte chain reference (296 = `0x0128`) follows the Base example (8453 = `0x2105`, 31.md:86). Using EVM chain type `0x0000` for Hedera assumes Hedera's EIP-155 chain id 296 counts as an eip155 chain.
2. **Explorer display:** whether the ENS app or an explorer displays ENSIP-26/28/31 records, or finds per-agent resolvers, was not checked. The per-agent resolvers are salted with the agent's signer and name, not with the deployer alone, so the ENS app's "one resolver per owner" lookup will not find them. Resolution is not affected, because it follows the registry's resolver pointer.
3. **Gas:** the figure of 5.22M for the agent resolver in section 3 was a `cast estimate` from before anything was deployed. On the forks the same deployment used 795,504 gas for agent-2 (4 records) and 990,197 for agent-8004 on mainnet (7 records). I did not go back to the receipt of the 2026-12-03 transaction to compare.
4. **The agent endpoints are not live.** `agent-endpoint[mcp]` and `agent-endpoint[a2a]` name `agents.agenticplace.pythai.net`, the planned host. They resolve from ENS; nothing answers there until the agent is hosted (operator_todo.md D1).
5. **agent-2 is not on Sepolia.** The spawn and prune demo was rehearsed on a fork only. The two sets of transactions in section 8 put it on-chain.
6. **Mainnet:** nothing was sent. The migration was simulated by `eth_call` and rehearsed on a fork that impersonates the holder; a fork does not prove what a wallet will display or accept. The list of bankon.eth's existing records may be incomplete (section 6). The Locked migration path and the unwrapped (BaseRegistrar ERC-721) path are not written.
7. **The minting service has no payment.** Section 3a gives a service account the right to mint. Charging a customer for it is not written on ENSv2.

## 8. What is left, as exact operator steps

Nothing below has been done. Each line is its own decision or signature. Sepolia steps are signed by agent-8004 `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0`, the account that holds `agenticplace.eth`. Mainnet steps are signed by the bankon.eth holder wallet `0x54165AdA93FA752cfec95F3f3bAE2676D3752A99`, by the operator only.

### Sepolia: the spawn and prune demo (for the video)
```bash
export RPC=https://ethereum-sepolia-rpc.publicnode.com NAME=agenticplace.eth AGENT=agent-2
S=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0
# S1  spawn: 3 transactions (resolver with 4 records, subname, 2 delegated keys); about 1.07M gas
ens/scripts/agentens.sh agent --sender $S --broadcast --keystore <agent-8004 keystore> --password-file <PW>
ens/scripts/agentens.sh verify          # reads agent-2.agenticplace.eth back through the Universal Resolver
# S2  prune: 1 transaction, UserRegistry.unregister; about 70k gas
ens/scripts/agentens.sh prune --sender $S --broadcast --keystore <agent-8004 keystore> --password-file <PW>
ens/scripts/agentens.sh verify          # the records no longer resolve
```
The calldata of all four transactions is in `test/logs/2026-12-05/agent-2-dryrun.log`. After S1 and S2, add the transaction hashes from `ens/state/txlog` to `testnet/proof.json`.

### Sepolia: show the minting service (optional)
- **S3, decide:** which account acts as the service. The rehearsal used `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`.
- **S4:** `ens/scripts/agentens.sh service-grant --service <ADDR> --sender $S --broadcast --keystore <agent-8004 keystore> --password-file <PW>`. One transaction to the UserRegistry `0x4191e5AbE53c9d8f93276c7834e3b37A3AD0eCa2`. For `<ADDR>` = `0x10f7…D169` the calldata is `0x072d5d77000000000000000000000000000000000000000000000000000000000000100100000000000000000000000010f7ee226b16bea7f365dc1edef159fc1957d169` (`test/logs/2026-12-05/service-dryrun.log`).
- **S5:** the service account then runs `agent` and `prune` with its own `--sender` and keystore, and a records file for the name it mints.

### Mainnet: bankon.eth
- **M1, decide:** Way 1 (ENSv2, section 6) or Way 2 (ENSv1 NameWrapper registrar, section 6a). They exclude each other. Steps M2 to M8 are Way 1.
- **M2, renew (either way, before 2027-01-20):** two transactions from any wallet that holds 8.000021 USDC; the price was read from `ETHRenewerV1.getRenewPrice("bankon", 31536000, USDC)` on 2026-12-05 and should be read again on the day.
  1. To USDC `0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`: `approve(0x56c447f308f463a01121c41e72b0e7e7557fcb68, 8000021)`, calldata `0x095ea7b300000000000000000000000056c447f308f463a01121c41e72b0e7e7557fcb6800000000000000000000000000000000000000000000000000000000007a1215`.
  2. To ETHRenewerV1 `0x56c447f308f463a01121c41e72b0e7e7557fcb68`: `renew(("bankon", 31536000, 0x0), USDC)`, calldata `0x2d06649b0000000000000000000000000000000000000000000000000000000000000040000000000000000000000000a0b86991c6218b36c1d19d4a2e9eb0ce3606eb4800000000000000000000000000000000000000000000000000000000000000600000000000000000000000000000000000000000000000000000000001e133800000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000662616e6b6f6e0000000000000000000000000000000000000000000000000000`.
  This pair was not simulated: the second call needs the first one mined. After a migration the same `renew` is sent to the ETHRegistrar `0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81` instead, with the approval given to that address.
- **M3, check the records:** open bankon.eth in the ENS app and compare its records with `ens/agents/mainnet/bankon.eth.json` (addr, avatar, com.twitter). Add any record that is missing under `texts` or `addresses`. A record that is not in the file is gone after M4.
- **M4, migrate (one-way):** four transactions from the holder wallet, in this order. The `to` and `calldata` of each are in `test/logs/2026-12-05/mainnet-parent-simulate.log`; they are valid only for sender `0x5416…2A99` and only while the records file is unchanged. To print them again, or to send from a keystore:
  ```bash
  export RPC=<mainnet RPC> NAME=bankon.eth CONFIG=ens/config/mainnet.json PARENT_RECORDS=ens/agents/mainnet/bankon.eth.json
  H=0x54165AdA93FA752cfec95F3f3bAE2676D3752A99
  ens/scripts/agentens.sh parent --sender $H --simulate
  ens/scripts/agentens.sh parent --sender $H --broadcast --keystore <holder keystore> --password-file <PW>
  ```
  A second run prints only the steps that are still missing. About 0.0022 ETH at 2.67 gwei.
- **M5, sign the two ENSIP-28 consents for the mainnet name:** `AGENT=agent-8004 RECORDS=ens/agents/mainnet/agent-8004.json ens/scripts/agentens.sh consent --keystore <agent-8004 keystore> --password-file <PW>` (local signing, no transaction; agent-8004 signs both, as the EOA and as the holder of iNFT #1). Put each signature in the file in place of its TODO. Skipping M5 leaves the name without `accounts[296]`.
- **M6, decide the owner of `agent-8004.bankon.eth`:** the file names `0x10f7…D169`. Then create it, three transactions from the holder wallet, about 0.0037 ETH at 2.67 gwei:
  ```bash
  export AGENT=agent-8004 RECORDS=ens/agents/mainnet/agent-8004.json
  ens/scripts/agentens.sh agent --sender $H --simulate
  ens/scripts/agentens.sh agent --sender $H --broadcast --keystore <holder keystore> --password-file <PW>
  ens/scripts/agentens.sh verify
  ```
- **M7, the reverse leg:** `setAgentURI` on ERC-8004 agentId 222 (Hedera testnet, signed by agent-8004) with a registration file that also lists `{"name":"ENS","endpoint":"agent-8004.bankon.eth"}`. The file is built in `agent/`, outside this folder.
- **M8, the service:** decide the service account, then `ens/scripts/agentens.sh service-grant --service <ADDR> --sender $H --broadcast …` (one transaction to bankon.eth's UserRegistry `0x12D94DE549AB8Df41a920fEcbA3C4e228c65F2b2`).

### When the agent is hosted
- **E1:** once `agents.agenticplace.pythai.net` answers (operator_todo.md D1), nothing changes in ENS if the host name stays the same. If it changes, edit `endpoints` in `ens/agents/agent-8004.json` and send `AGENT=agent-8004 ens/scripts/agentens.sh records --sender $S --broadcast …` (one multicall), together with `setAgentURI` so both sides name the same host.
