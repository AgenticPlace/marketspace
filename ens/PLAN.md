# ENS plan: agent names on ENSv2 Sepolia with ENSIP-25/26/28/31 records

**Status on 2026-12-03: live.** `agenticplace.eth` and `agent-8004.agenticplace.eth` are registered on Sepolia with their records verified and linked both ways with ERC-8004 agentId 222 (transactions in [docs/status/ROADMAP.md](../docs/status/ROADMAP.md) and [docs/status/TESTNET_PROOF.md](../docs/status/TESTNET_PROOF.md)). What follows is the plan as written on 2026-12-02, when nothing had been sent. The contracts are verified on-chain, the price was read on-chain, and the whole flow was dry-run against Sepolia with `eth_call`. The parts that are still unverified are listed in section 7.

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
| 1 | `VerifiableFactory.deployProxy(PermissionedResolverImpl, keccak256(abi.encode(keccak256("AgentResolver"), agentSigner, 0)), initialize([(operator, ALL_ROLES)], [setText…, setData…, setAddress…]))`. The salt domain is `AgentResolver`, not the app's `OwnedResolver`: with one key as both operator and agent signer (agent-8004 on Sepolia), `OwnedResolver` gave the parent and the agent the same address (found by `--simulate`, 2026-12-03; the script now refuses a match). **All records are written in this same transaction:** `initialize` multicalls the setters, and role checks are skipped while initializing. | PermissionedResolver.sol:119-126, :370-379; AbstractRecordResolver.sol:95-106 |
| 2 | `UserRegistry.register(label, owner, 0x0, agentResolver, tokenRoleBitmap, expiry)`. The operator holds ROLE_REGISTRAR at the registry root. The expiry is the parent's expiry, read on-chain from `ETHRegistry.getExpiry(labelhash)`. | PermissionedRegistry.sol:210-223, :448-514 |
| 3 | `agentResolver.multicall([grantSetterRoles(setText(name, key, ""), agentSigner) …])` for each key in `.delegate`. `multicall` uses delegatecall, so `msg.sender` stays the operator, who holds the admin roles. | PermissionedResolver.sol:254-261; AbstractRecordResolver.sol:95 |

Dry-run against live Sepolia used a test JSON with nine records: context, two endpoints, ENSIP-25, coin-60 address, ENSIP-28 listing + proof + chains, and ENSIP-31.
- Step 1 succeeds under `eth_call`. Estimated gas: 5.22M, most of it the `agent-context` text.
- Decoding its calldata gives back exactly the records listed in section 4.

The other commands:
- `records`: rewrites records later, in one `multicall`, on the resolver that the registry points to.
- `prune`: `UserRegistry.unregister(labelhash)` (PermissionedRegistry.sol:227-238).
- `verify`: reads everything back through the Universal Resolver proxy with `resolve(dnsName, text|data|addr(...))` (AbstractRecordResolver.sol:110-159).

Names are DNS-encoded for the setters, which take `bytes name` (PermissionedResolver.sol:188, :221). The script accepts only plain lowercase `[a-z0-9-]` labels, which are already ENSIP-15 normal.

## 4. Record keys and value encodings

All values come from `agents/<agent>.json`. A value that starts with `TODO` is skipped with a warning.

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

## 6. Mainnet (bonus): <agent>.bankon.eth
- **Addresses:** the deploy branch lists mainnet ENSv2 at `deployments/mainnet/addresses.md`: ETHRegistrar `0xd6d8369e…cc81`, VerifiableFactory `0x77510ba1…30d2`, PermissionedResolverImpl `0x565b0f45…57c5`, UserRegistryImpl `0xfaa23592…8d72`. None of these were checked on-chain here.
- **Script support:** a `config/mainnet.json` with these addresses and real USDC is enough for `check`/`agent`/`records`.
- **What differs:** bankon.eth is an existing name. The `parent` path changes from register to "migrate or set subregistry/resolver on the existing name". That path is not written.

## 6a. bankon.eth subnames, and subname minting as a service (operator decision, 2026-12-03)
The operator owns bankon.eth. It wants subdomain minting under bankon.eth, and subdomain minting offered as a service. Read live on Ethereum mainnet on 2026-12-03:

| fact | value | why it matters |
|---|---|---|
| ENS registry owner of `bankon.eth` | NameWrapper `0xD4416b13…6401` | the name is wrapped |
| NameWrapper holder | `0x54165AdA93FA752cfec95F3f3bAE2676D3752A99` (an EOA, nonce 1066) | **this wallet signs every parent-side step**, not `0x10f7…D169` |
| `addr(bankon.eth)` | `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` (the OVERLORD address) | |
| fuses | `PARENT_CANNOT_CONTROL`, `IS_DOT_ETH` = **Emancipated, not Locked** | `CANNOT_UNWRAP` is not burned |
| wrapper expiry | 2027-04-20, which includes the 90-day grace; registration ends ~**2027-01-20** | a subname's expiry can't pass its parent's, so renew before selling long terms |

**The ENS docs say:** a parent must be **Locked** before it can issue subnames with fuses burned, or Emancipated subnames (llms-full.txt:590, :808). Burning owner-controlled fuses on a subname needs both `PARENT_CANNOT_CONTROL` and `CANNOT_UNWRAP` at once (:494).

**What exists already (pre-existing, `~/mindX/openagents/bankoneth/contracts/`):**
- `BankonSubnameRegistrar` (Flow A) mints `<label>.bankon.eth` in three steps: temp-self-own, write records, then transfer with `DEFAULT_FUSES`. Those fuses are soulbound: `PARENT_CANNOT_CONTROL | CANNOT_UNWRAP | CANNOT_TRANSFER | CAN_EXTEND_EXPIRY`.
  - Payment is by EIP-712 gateway vouchers, with a reputation gate and length-tiered pricing.
  - There is an optional ERC-8004 bundle.
  - `registerAgentSubname` is free for mindX agents.
- `BankonDomainHosting` (Flow C) is **subname minting as a service** for *other* owners' wrapped `.eth` names. The parent must have `CANNOT_UNWRAP` burned. The parent owner gets `ownerShareBps` of each sale; the rest goes to `BankonPaymentRouter`.
- `BankonInftAdapter` binds a subname to an iNFT and its ERC-6551 TBA, so the resolver's `addr` returns the TBA.

**Operator steps for bankon.eth, each signed by the holder wallet `0x5416…2A99`, each its own OK. None of these is done.**
1. **Decide the subname mode.**
   - *Managed:* fuses 0. The parent keeps control and can revoke. No parent lock is needed.
   - *Soulbound/Emancipated:* the registrar default. Needs step 2.
2. **(Soulbound only) Lock bankon.eth:** `NameWrapper.setFuses(namehash("bankon.eth"), CANNOT_UNWRAP)`. **This is one-way:** bankon.eth can never be unwrapped again. Once Locked, the name is lost at expiry plus grace if it isn't renewed (llms-full.txt:757).
3. **Renew bankon.eth** well past the subname terms you plan to sell.
4. **Deploy** `BankonSubnameRegistrar`, its resolver, the price oracle, the reputation gate and the payment router on mainnet. Claude prepares and rehearses this on a mainnet fork; the operator signs.
5. **Authorise the registrar:** `NameWrapper.setApprovalForAll(registrar, true)` from `0x5416…2A99`. Today no operator is approved (`isApprovedForAll(0x5416…, 0x10f7…) = false`).
6. **Mint `agent-8004.bankon.eth`.** The free path is `registerAgentSubname`. Point its records at the same ENSIP-25/26/28/31 values as the Sepolia name, then `setAgentURI` on ERC-8004 agentId 222 to add it.
7. **The service:** `BankonDomainHosting.enroll(...)` for each external parent; that parent must be Locked.

**ENSv2 vs this path:** the ENS prize is judged on ENSv2. bankon.eth on mainnet today is a NameWrapper (v1) name, so this path is v1. The ENSv2 existing-name path (section 6) is still not written. The Sepolia name `agent-8004.agenticplace.eth` stays the ENSv2 demo.

## 7. Still unverified, said plainly

1. **No transaction has been sent.** Registration, subname creation and record writes were checked only by `eth_call` simulation and calldata decoding. The `register` step, and every step after a deployment, cannot be simulated until the earlier steps are mined.
2. **The full ERC-7930 text was not read.** It is not in the local mirror, and I did not download it. The encoder is built from the ENSIP-25 and ENSIP-31 examples, which `selftest` reproduces. Its handling of a 2-byte chain reference (296 = `0x0128`) follows the Base example (8453 = `0x2105`, 31.md:86). Using EVM chain type `0x0000` for Hedera assumes Hedera's EIP-155 chain id 296 counts as an eip155 chain.
3. **ENSIP-28 proofs on chain 296 are untested end to end.** The ERC-6551 registry and iNFTAccount are on chain 296 (2026-12-03), but the agent's iNFT is not minted yet, so its TBA does not exist. ERC-1271 checks through `https://testnet.hashio.io/api` have not been tried.
4. **ERC-8004 `agentId` does not exist yet.** The ENSIP-25 record is skipped until the agent is registered on Hedera testnet. The registration file must carry the ENS service entry, which is the reverse leg.
5. **Values still marked TODO in `agents/agent-8004.json`** (2026-12-03): only the ERC-8004 agentId and the ERC-6551 account with its consent. Owner and signer are agent-8004, the endpoints use the planned agent host, and the EOA account's ENSIP-28 consent is signed (ecrecover checked). `parent` and `agent` both simulate (`test/logs/2026-12-03/ens-sepolia-simulate.log`); the operator still needed Sepolia ETH at that point. I did not read the BANKON vault. *(Since then: agentId 222 and the ERC-6551 account are set, and the name is live.)*
6. **Explorer display:** whether the ENS app or explorer displays ENSIP-26/28/31 records, or finds per-agent resolvers, was not checked. The per-agent resolvers are salted with the agent's signer, not with the deployer, so the ENS app's "one resolver per owner" lookup will not find them. Resolution is not affected, because it follows the registry's resolver pointer.
7. **Gas:** the resolver deployment with records was estimated at 5.22M gas. Sepolia's base fee was 8 wei at the time. `register` itself has not been estimated.
8. **Mainnet:** the addresses were read from the deploy branch only, and the existing-name path for bankon.eth is not written (section 6).
