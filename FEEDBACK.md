# Uniswap developer feedback (draft)

Project: AgenticPlace · Repo: https://github.com/AgenticPlace/marketspace · Built: ETHGlobal Agentic Markets, December 2026

> This is a draft, written while building the hook in [`hook/`](uniswap/hook/). **Tested 2026-12-03:** `forge test` passes 24/24, including a 256-run fuzz test ([log](test/logs/2026-12-03/uniswap-hook-tests.log)). Nothing here has run on chain yet; entries will be updated after the first testnet swap.

## What we used
- **Uniswap v4 hooks**: a dynamic-fee hook ([`hook/src/AgentHolderFeeHook.sol`](uniswap/hook/src/AgentHolderFeeHook.sol)) on OpenZeppelin uniswap-hooks `BaseOverrideFee` / `BaseHook` (v1.3.0, `b5f1057`).
- **v4-core** `PoolManager`, `Hooks`, `LPFeeLibrary`, the `Deployers` test harness, `PoolSwapTest` (uniswap-hooks pins `d153b04`; our mirror is at `bea7f6d`).
- **v4-periphery**: the `IMsgSender` convention, `HookMiner`'s algorithm, and the deployment broadcast logs (`c6e4754`).
- **v4-template** (`1fbf955`) as the reference project layout.
- **docs.uniswap.org** `llms.txt` / `llms-full.txt` (the site now redirects to developers.uniswap.org).

## What worked well
1. **`BaseOverrideFee` reduced a dynamic-fee hook to one function.** We implement `_getFee`, and the base contract validates the fee, sets `OVERRIDE_FEE_FLAG`, and rejects pools without `DYNAMIC_FEE_FLAG` in `afterInitialize` (`src/fee/BaseOverrideFee.sol:35-65`). Our pre-event drafts had hand-rolled the struct types and the `0x400000` flag. One of them referenced an undefined `FEE_PHI` constant, so it would not have compiled. The base contract removes that whole class of mistake.
2. **`IMsgSender` exists and is documented where you need it.** The comment in `v4-periphery/src/interfaces/IMsgSender.sol:7-11` says exactly why hooks lose the caller and what to do about it.
3. **The `Swap` event includes the fee charged** (`IPoolManager.sol:91-100`). Tests can assert the fee that was actually applied, rather than inferring it from amounts.
4. **The broadcast logs committed to v4-periphery** (`broadcast/01_PoolManager.s.sol/<chainId>/run-latest.json`) let us recover and verify every testnet address offline. We confirmed each one with `cast code`. Across Sepolia, Base Sepolia and Unichain Sepolia, the PoolManager runtime bytecode is identical except for the contract's own address (the `NoDelegateCall` immutable), which is reassuring.
5. **`llms-full.txt:116-118`** says plainly where v4 deployments live and warns not to cache addresses. That is the right message for agents.

## Friction / bugs (with repro)
1. **We could not get the v4 addresses from the docs offline.** We fetched `llms.txt` and `llms-full.txt` to work offline. `llms.txt:212` links "Uniswap v4 Deployments", but neither file contains the addresses. The link sits among about 40 "Deployments" entries, mostly the v3 per-chain list (lines 153-186), and on a first pass we concluded the v4 page was missing altogether. → Expected: a machine-readable table (chainId → PoolManager, PositionManager, Universal Router, StateView, Quoter) in `llms-full.txt`, or a `deployments.json` in a repo. → Workaround: read Uniswap's own `forge script` broadcast logs in v4-periphery.
2. **`HookMiner` moved, and the template still imports the old path.** `v4-template/script/00_DeployHook.s.sol:5` imports `@uniswap/v4-periphery/src/utils/HookMiner.sol`. In v4-periphery at `c6e4754` the file is `test/shared/HookMiner.sol`, and `src/utils/` no longer exists. The template works only because it pins an older uniswap-hooks, which pins an older periphery. → Repro: bump the template's uniswap-hooks submodule to `b5f1057`, then `forge build`; we expect a missing import (not run here, inferred from the paths). → Workaround: we inlined the 15-line mining loop, citing `HookMiner.sol:22-41`.
3. **Dead link in `BaseHook`.** OpenZeppelin's `BaseHook.sol:19` says it is "Based on … v4-periphery/blob/main/src/base/hooks/BaseHook.sol". At periphery `c6e4754` there is no `BaseHook` anywhere under `src/`. New hook authors searching for "BaseHook" find two generations of tutorials that import different paths.
4. **Three different v4-core commits in one dependency graph.** uniswap-hooks `b5f1057` pins v4-core `d153b04`, periphery `c6e4754` pins `59d3ecf`, and v4-core main is `bea7f6d`. Combining uniswap-hooks with periphery means two v4-core copies and remapping conflicts. → Workaround: depend only on uniswap-hooks, and declare `IMsgSender` inline.
5. **The template's compiler and v4-core's pragma disagree.** `v4-template/foundry.toml` sets `solc_version = "0.8.30"`, while `v4-core/src/PoolManager.sol:2` is `pragma solidity 0.8.26` exactly. The template avoids compiling PoolManager by deploying precompiled bytecode from `hookmate` (`test/utils/Deployers.sol:15-17`), a third-party repo. That is clever, but it is invisible to newcomers. A project that switches to v4-core's own `Deployers` (as the OpenZeppelin tests and we do) must use 0.8.26.
6. **The official template depends on a personal repo.** `hookmate` (github.com/akshatmittal/hookmate) supplies the template's router interface, address constants and PoolManager bytecode. That may be fine, but the docs should say so, because the template's on-chain addresses come from it.
7. **Heavy builds on small machines.** v4-core's `foundry.toml` uses `via_ir = true` with `optimizer_runs = 44444444`. On our 5.8 GB build box, a second via-IR compile alongside another project risks running out of memory, so we followed OpenZeppelin's profile (legacy pipeline, 200 runs). A "low-memory profile" line in the hook guide would help.
8. **A selector gotcha in tests.** `MockERC20.approve.selector` does not compile, because `approve` is inherited from solmate's `ERC20` and not declared on `MockERC20`. `abi.encodeWithSignature("approve(address,uint256)", …)` works. A one-line note in the hook testing guide would save a compile cycle.

## Docs gaps
- **Who is the swapper?** Every sender-dependent hook (fee discounts, allowlists, KYC pools) needs the real swapper. We found no page comparing `sender`, `tx.origin`, signed `hookData` and router-reported `msgSender()`, and none listing which deployed routers implement `msgSender()` (Universal Router? the v4 Quoter?). `llms.txt` and `llms-full.txt` do not mention `msgSender` at all.
- **Quoting with sender-dependent fees.** The v4 Quoter calls the PoolManager itself, so a hook that keys on the caller quotes the wrong fee. A note on the dynamic-fee page would save agents (and their users) from bad quotes.
- **An override fee on a non-dynamic pool is silently ignored.** `Hooks.sol:263` drops the override unless `key.fee.isDynamicFee()`; nothing reverts. `BaseOverrideFee` catches this at initialization, but hand-written hooks do not.
- **Testnet lifecycle.** The testnet PoolManagers were deployed in December 2024 (broadcast timestamps). The docs could say whether testnet deployments are ever replaced, and who owns them (`owner()` is `0x5b73…0519` on all three).

## Suggestions
1. Publish `deployments.json` (or put the v4 table in `llms-full.txt`) with chainId, contract name, address and commit.
2. Fix the HookMiner import in v4-template, or restore a re-export at `src/utils/HookMiner.sol`.
3. Add a short "identifying the swapper in a hook" guide, including which official routers implement `IMsgSender`.
4. Point `BaseHook.sol:19` at a permalink, or at OpenZeppelin's own docs.
5. Document a memory-friendly Foundry profile for hook projects.

## Time lost per issue (rough)
| Issue | Time |
|---|---|
| Finding the v4 testnet addresses (1) | ~1 h, across two sessions |
| HookMiner / BaseHook path confusion (2, 3) | ~20 min |
| Working out a consistent dependency pin set (4, 5, 6) | ~30 min |
| Designing swapper identity without a reference (docs gap) | ~45 min |
