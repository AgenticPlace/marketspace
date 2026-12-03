# AgentHolderFeeHook

A Uniswap v4 hook that charges a lower swap fee to AgenticPlace agents and their holders. It is built on OpenZeppelin's `BaseHook` through `BaseOverrideFee`, and it is the pool the agent treasury sweeps its earnings through.

> Status (2026-12-03): **compiled and tested, 24/24** with `forge test`, including a 256-run fuzz test (see "Tested" at the end). **Not deployed yet.**

## What it does

| Swapper (after resolution) | Fee |
|---|---|
| Holds an iNFT_7857 (`balanceOf > 0`) | `holderFee` |
| Holds a THOT (`balanceOf > 0`, if a THOT address is configured) | `holderFee` |
| Is the canonical ERC-6551 account of an iNFT or THOT token (the agent treasury) | `holderFee` |
| Anyone else, including address(0) | `baseFee` |

Proposed defaults: `baseFee = 1618` (0.1618%) and `holderFee = 618` (0.0618%), the φ and 1/φ values from the pre-event `GoldenRatioFeeHook` draft (its lines 98 and 161). Both are constructor arguments.

## Where to look

| What | File and lines |
|---|---|
| Contract, inherits `BaseOverrideFee` → `BaseHook` | [`src/AgentHolderFeeHook.sol:53`](src/AgentHolderFeeHook.sol#L53) |
| Immutable config and its checks (no owner, no setters) | [`src/AgentHolderFeeHook.sol:62-124`](src/AgentHolderFeeHook.sol#L62-L124) |
| `getHookPermissions`: afterInitialize + beforeSwap | [`src/AgentHolderFeeHook.sol:129-146`](src/AgentHolderFeeHook.sol#L129-L146) |
| Fee choice (`_getFee`) | [`src/AgentHolderFeeHook.sol:152-159`](src/AgentHolderFeeHook.sol#L152-L159) |
| Fee returned with `OVERRIDE_FEE_FLAG` (inherited) | OpenZeppelin `src/fee/BaseOverrideFee.sol:56-65` |
| Non-dynamic-fee pools rejected (inherited) | OpenZeppelin `src/fee/BaseOverrideFee.sol:35-43` |
| Swapper resolution (trusted router → `msgSender()`) | [`src/AgentHolderFeeHook.sol:169-179`](src/AgentHolderFeeHook.sol#L169-L179), [`:204-219`](src/AgentHolderFeeHook.sol#L204-L219) |
| Holder check (iNFT, THOT, ERC-6551 account) | [`src/AgentHolderFeeHook.sol:181-201`](src/AgentHolderFeeHook.sol#L181-L201), [`:224-256`](src/AgentHolderFeeHook.sol#L224-L256) |
| Router that reports its caller | [`src/HolderSwapRouter.sol:40-99`](src/HolderSwapRouter.sol#L40-L99) |
| Pool + swap tests on a real v4 `PoolManager` (v4-core `Deployers`) | [`test/AgentHolderFeeHook.t.sol`](test/AgentHolderFeeHook.t.sol) |
| Flag mining and deployment | [`script/DeployAgentHolderFeeHook.s.sol`](script/DeployAgentHolderFeeHook.s.sol) |

How v4 applies the fee: the PoolManager reads the hook's third return value only when the pool's fee is `DYNAMIC_FEE_FLAG` (v4-core `src/libraries/Hooks.sol:263`), and `Pool.swap` uses it when the override bit is set (`src/libraries/Pool.sol:303-304`). Line numbers are from v4-core `bea7f6d`, the mirrored copy.

## Who is the swapper?

The `sender` that `beforeSwap` receives is whoever called `PoolManager.swap`. For almost every swap that is a router, not the person. Options considered:

| Option | Trust | Cost | Verdict |
|---|---|---|---|
| Use `sender` as is | None | — | Wrong for every routed swap: the router is judged, not the person. |
| `tx.origin` | None | Cheap | Breaks smart accounts: through an ERC-4337 bundler, `tx.origin` is the bundler. An ERC-6551 treasury is never `tx.origin`. Rejected. |
| Holder signs `hookData` (EIP-712) | None in the router | ECDSA plus a nonce write (~25k gas) on every swap, and a signing round-trip for agents | A signature proves consent, not who pays, so a holder can hand signatures to anyone, which gets the same result as the next option. Without a nonce, signatures can be replayed. Rejected for now. |
| **Router reports its caller (`IMsgSender.msgSender()`)** | The router must report honestly | One `staticcall` | **Chosen**, but only for routers fixed at deploy. |

The hook resolves the swapper like this:

1. If `sender` is one of up to three `trustedRouter`s fixed in the constructor, the hook asks it `msgSender()` and judges that address. This follows v4-periphery's convention (`src/interfaces/IMsgSender.sol:6`, implemented by `PositionManager.sol:191` and `BaseActionsRouter.sol:58`).
2. Otherwise, `sender` is judged as itself. A contract that unlocks the PoolManager and swaps directly gets the discount if it holds the token. An untrusted router is never asked about its caller, so it cannot claim a holder's identity.

`HolderSwapRouter` is the trusted router we ship. It is about 100 lines and exact-input ERC-20 only. The caller always pays and always receives, and `msgSender()` returns address(0) outside a swap. Universal Router could be added as a second trusted router, but its testnet addresses are not in our mirror and we have not checked them on chain (see Risks).

### The agent treasury (ERC-6551)

The agent's earnings sit in its `iNFTAccount` (`contracts/inft4/src/iNFTAccount.sol`). That account does not hold the iNFT: the iNFT's holder controls the account. So the hook also counts as a holder any address that is the ERC-6551 account of an iNFT or THOT token on this chain. To check, it reads the salt, chainId, token contract and tokenId from the account's own 128-byte code footer, then recomputes the registry's CREATE2 address using the trusted `accountImplementation` (`src/AgentHolderFeeHook.sol:224-256`). The two addresses match only if the registry deployed exactly that proxy for that implementation. A copycat contract, a different implementation, or a token from another collection all fail the check. The layout is the same as `contracts/inft4/src/ERC6551Registry.sol:49-68`.

## Hook address flags (HookMiner step)

v4 reads a hook's permissions from the low 14 bits of its address. This hook needs `AFTER_INITIALIZE_FLAG | BEFORE_SWAP_FLAG` = `1<<12 | 1<<7` = `0x1080`, and no other bit set. `BaseHook`'s constructor calls `Hooks.validateHookPermissions` and reverts on any other address.

`script/DeployAgentHolderFeeHook.s.sol` mines a CREATE2 salt with the algorithm of v4-periphery's `HookMiner.find` (`test/shared/HookMiner.sol:22-41` at `c6e4754`), computing the init-code hash once rather than once per iteration. The deployer is forge's CREATE2 proxy `0x4e59b44847b379578588920cA78FbF26c0B4956C`, the address `HookMiner` names for `forge script` (its line 17). On average about 2^14 = 16,384 tries are needed. The constructor arguments are part of the init code, so **any change to the config means mining again**.

In tests the hook is placed with `vm.etch` at `0x1080 ^ (0x4444 << 144)`, the same way as forge-std's `deployCodeTo`. That function is inlined in the test so constructor reverts can be checked by selector.

## Deployment plan

### Verified v4 addresses

Source: Uniswap's own broadcast logs in `Uniswap/v4-periphery` (`broadcast/<script>/<chainId>/run-latest.json`, mirrored at `~/ethglobal-refs/src/Uniswap_v4-periphery`, periphery commit `645fbc2e`, December 2024). The docs index points to the live page https://developers.uniswap.org/docs/protocols/v4/deployments (`docs/docs.uniswap.org/llms.txt:212`, `llms-full.txt:116-118`), but that page is not in the mirror. Each address below was checked read-only on 2026-12-02:

| Chain (id) | PoolManager | PositionManager | PoolSwapTest | PoolModifyLiquidityTest | StateView |
|---|---|---|---|---|---|
| Sepolia (11155111) | `0xE03A1074c86CFeDd5C142C4F04F1a1536e203543` | `0x429ba70129df741B2Ca2a85BC3A2a3328e5c09b4` | `0x9B6b46e2c869aa39918Db7f52f5557FE577B6eEe` | `0x0C478023803a644c94c4CE1C1e7b9A087e411B0A` | `0xE1Dd9c3fA50EDB962E442f60DfBc432e24537E4C` |
| Base Sepolia (84532) | `0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408` | `0x4B2C77d209D3405F41a037Ec6c77F7F5b8e2ca80` | `0x8B5bcC363ddE2614281aD875bad385E0A785D3B9` | `0x37429cD17Cb1454C34E7F50b09725202Fd533039` | `0x571291b572ed32ce6751a2Cb2486EbEe8DEfB9B4` |
| Unichain Sepolia (1301) | `0x00B036B58a818B1BC34d502D3fE730Db729e62AC` | `0xf969Aee60879C54bAAed9F3eD26147Db216Fd664` | `0x9140a78c1A137c7fF1c151EC8231272aF78a99A4` | `0x5fa728C0A5cfd51BEe4B060773f50554c0C8A7AB` | `0xc199F1072a74D4e905ABa1A84d9a45E2546B6222` |

How each was checked (no transactions):

- `cast chain-id` returned the expected id on each RPC: `https://ethereum-sepolia-rpc.publicnode.com`, `https://sepolia.base.org` and `https://sepolia.unichain.org`.
- `cast code <PoolManager>` returned 24,009 bytes on all three chains. Byte-for-byte, the three runtimes differ in exactly 20 bytes. Those 20 bytes are each contract's own address: the `NoDelegateCall` immutable that v4's PoolManager embeds. With each contract's own address masked out, the three bytecodes are identical.
- `cast call <PoolManager> "owner()(address)"` returned `0x5b73C5498c1E3b4dbA84de0F1833c4a029d90519` on all three, the constructor argument in the broadcast logs.
- `PositionManager.poolManager()` and `PoolSwapTest.manager()` each return that chain's PoolManager. PoolModifyLiquidityTest (6,050 bytes) and StateView (3,531 bytes) have code.
- Permit2 `0x000000000022D473030F116dDEE9F6B43aC78BA3` and the CREATE2 proxy `0x4e59…956C` have code on all three chains.

### Rehearsed on a Sepolia fork (2026-12-03)

The same run passes on Unichain Sepolia with `HOOK_CHAIN=unichain-sepolia` (12/12, `hook-fork-unichain.log`).

`test/run/hook-fork.sh` runs steps 4–6 below end to end on an anvil fork of Sepolia, against the official PoolManager `0xE03A…3543`, with agent-8004 impersonated. No key is loaded, and forge's broadcast files go to a temp directory. Result: **12/12**, log `test/logs/2026-12-03/hook-fork.log`.

| Step | Script | Fork result |
|---|---|---|
| Deploy | `script/DeployAgentHolderFeeHook.s.sol` | router + hook; hook address low bits `0x1080` (AFTER_INITIALIZE \| BEFORE_SWAP) |
| Pool | `script/PoolAndSwap.s.sol:CreatePool` | aUSD/aPAI test tokens, `fee = DYNAMIC_FEE_FLAG`, spacing 60, liquidity through PoolModifyLiquidityTest |
| Swap as non-holder | `script/PoolAndSwap.s.sol:Swap` | PoolManager `Swap` event fee = **1618** pips (0.1618%) |
| Swap as holder | same, after the NFT is minted to the agent | fee = **618** pips (0.0618%) |

On the fork, the "iNFT" is `script/rehearsal/RehearsalNFT.sol`, a stand-in that exists only there, because iNFT_7857 isn't on Sepolia. The real deploy needs a real holder token on the chain (step 2).

### Order of operations (per chain, operator-run)

1. **Choose the chain.** Unichain Sepolia is Uniswap's own chain. Base Sepolia or Sepolia are also fine; the hook's code is the same everywhere.
2. **Deploy or locate iNFT_7857 (and THOT) on that chain.** `contracts/inft4/deployments/` only has local chains (1337, 31337) today. The hook stores these addresses as immutables, so they must exist first.
3. **For the treasury discount**, deploy or locate the ERC-6551 registry and the `iNFTAccount` implementation on that chain. Otherwise leave both unset (zero).
4. **Dry-run** `INFT=… [THOT=…] [ACCOUNT_REGISTRY=… ACCOUNT_IMPLEMENTATION=…] forge script script/DeployAgentHolderFeeHook.s.sol --rpc-url <rpc>`. The script deploys `HolderSwapRouter`, mines the salt, and deploys the hook through the CREATE2 proxy. Add `--broadcast` only when the operator chooses to.
5. **Create the pool** with `fee = LPFeeLibrary.DYNAMIC_FEE_FLAG` (`0x800000`), `hooks = <hook>`, and a tick spacing such as 60. Add liquidity through PositionManager, or PoolModifyLiquidityTest on a testnet.
6. **Treasury sweep.** From the iNFTAccount (holder-signed `execute`, or an ERC-6551 module with permission for exactly `HolderSwapRouter.swapExactIn`), approve the router and call `swapExactIn`. The PoolManager's `Swap` event records the fee charged as its last field.

## Dependencies (not fetched; operator approval needed)

None of these is in the repo. Under `~/ethglobal-refs/src`, every repo's `lib/` submodule folder is empty.

| Needed as | Repo | Commit | Local copy |
|---|---|---|---|
| `lib/uniswap-hooks` (BaseHook, BaseOverrideFee, CurrencySettler) | https://github.com/OpenZeppelin/uniswap-hooks | `b5f10574f943911635754dd76ed6ce95858b7d93` (v1.3.0 headers) | **Yes, source only**: `~/ethglobal-refs/src/OpenZeppelin_uniswap-hooks` (its `lib/` is empty) |
| `lib/uniswap-hooks/lib/v4-core` (PoolManager, Hooks, Deployers, PoolSwapTest) | https://github.com/Uniswap/v4-core | `d153b048868a60c2403a3ef5b2301bb247884d46` (uniswap-hooks' pin) | No. The mirror has `bea7f6d` instead, a different commit. |
| `…/v4-core/lib/solmate` (`MockERC20` for Deployers, `Owned` for PoolManager) | https://github.com/transmissions11/solmate | whatever v4-core `d153b04` pins | No |
| `…/v4-core/lib/forge-std`, `…/lib/openzeppelin-contracts` | v4-core's own submodules | v4-core `d153b04` pins | No |
| `lib/uniswap-hooks/lib/openzeppelin-contracts` (SafeERC20 for CurrencySettler) | https://github.com/OpenZeppelin/openzeppelin-contracts | `fcbae5394ae8ad52d8e580a3477db99814b9d565` | No. `contracts/lib/openzeppelin-contracts` (5.x) would also satisfy the imports. |
| `lib/uniswap-hooks/lib/forge-std` | https://github.com/foundry-rs/forge-std | `a6d71da563bbb8d6eef8fbec3a16c61c603d2764` | No. `contracts/lib/forge-std` v1.16.2 is a drop-in (point the `forge-std/` remapping at it). |
| `lib/uniswap-hooks/lib/v4-periphery` | https://github.com/Uniswap/v4-periphery | `7ebd04b161745b75ed0c24ba2df3bc7c25f65606` | **Not needed**: no file here imports periphery. `IMsgSender` is declared inline and HookMiner's loop is inlined. |

One command does all of it, once approved:

```sh
cd uniswap/hook
./fetch-deps.sh    # or by hand:
git clone https://github.com/OpenZeppelin/uniswap-hooks lib/uniswap-hooks
git -C lib/uniswap-hooks checkout b5f10574f943911635754dd76ed6ce95858b7d93
git -C lib/uniswap-hooks submodule update --init --recursive   # v4-core (+solmate, forge-std, OZ), v4-periphery, OZ, forge-std
```

As a git submodule in this repo instead: `git submodule add https://github.com/OpenZeppelin/uniswap-hooks uniswap/hook/lib/uniswap-hooks`, then the same checkout and recursive update. `remappings.txt` already points at these paths. Compiler: solc 0.8.26, already installed under `~/.local/share/svm/0.8.26`. It is required because v4-core's `PoolManager.sol` has `pragma solidity 0.8.26` exactly.

## Verification so far

- `solc 0.8.26 --stop-after parsing` passes on all four files.
- `solc 0.8.26 --ast-compact-json` (the full type checker, no code generation, memory capped) passes on the hook, router and script. It ran against the mirrored uniswap-hooks `b5f1057`, v4-core `bea7f6d` (not the pinned `d153b04`), local OpenZeppelin 5.x and forge-std 1.16.2. The test also type-checks against the same sources with small API-shaped stubs standing in for solmate's `MockERC20` and `Owned`. The stubs live only in the scratchpad and are not committed.
- **Since done:** code generation and `forge test` (24/24; see "Tested" below). **Still not done:** any deployment.

## Risks

- **Holders can share the discount.** A holder can route other people's swaps through a contract that holds an iNFT or THOT, since an untrusted `sender` is judged as itself (`test_untrustedSender_isJudgedAsItself`). The same happens if a holder signs for others under any signature scheme. iNFTs are mostly soulbound (`iNFT_7857.sol:207`, ERC-5192), which limits renting them out. THOT is more open: THOT_v1 transfers freely (`THOT_v1.sol:167-180`), and THOT_v2 blocks a transfer only once a token is bound (`THOT_v2.sol:259-263`). Configuring THOT_v2 narrows this, but the hook does not check `bound`.
- **Flash-borrowed THOT.** If THOT can be transferred and borrowed within one transaction, a non-holder can hold one for the length of a swap. The discount is bounded at `baseFee - holderFee` per swap, and LPs bear the cost. A minimum holding period would need state and a snapshot; out of scope for now.
- **Trusted routers are trusted.** A trusted router that reports a false `msgSender()` grants the discount to anyone. The list is immutable: if a router turns out to be bad, the only fix is a new hook and a new pool (no owner exists to remove it). Universal Router is not on the list: its testnet addresses are not in the mirror and are unverified.
- **Quotes show the base fee.** The v4 Quoter and other simulators call the PoolManager themselves, so the hook judges the quoter and quotes `baseFee`. Agents should compute holder output off chain or use `feeForSwapper`.
- **External calls.** Lookups are `staticcall`s capped at 50k gas that copy at most 32 bytes back. A token or router that reverts gives the base fee rather than reverting the swap. A token that makes `balanceOf` cost more than 50k gas would deny the discount, not block swaps.
- **Version drift.** The testnet PoolManagers are the December 2024 v4 release. The hook compiles against uniswap-hooks' pinned v4-core `d153b04`. v4's `IHooks` ABI has not changed between them (only Solidity file locations moved), but the swap path has not been run against the live testnet PoolManager.
- **Deploy order.** The hook stores iNFT/THOT, registry, implementation and router addresses as immutables. All must exist, with final addresses, before mining, and any change means a new hook and a new pool.
- **Experimental base.** OpenZeppelin marks `BaseHook` "experimental software … as is" (`BaseHook.sol:31-34`). Neither this hook nor `HolderSwapRouter` has been audited.

## Tested (2026-12-03)
`./fetch-deps.sh && forge test -vv`: **24 passed, 0 failed**, including a 256-run fuzz test. That took 10.7 s, with a 263 MB peak, solc 0.8.26. The log is at `test/logs/2026-12-03/uniswap-hook-tests.log`. One fix was needed at first compile: `MockERC20.approve.selector` does not resolve, because `approve` is inherited from solmate's ERC20. The test now uses `abi.encodeWithSignature`.
