# Uniswap developer feedback

Project: AgenticPlace · Repo: https://github.com/AgenticPlace/marketspace · Built: ETHGlobal Agentic Markets, December 2026

> Written while building two integrations, and updated on 2026-12-05 (UTC). Paths are relative to the repository root.
>
> - **Uniswap v4:** a dynamic-fee hook and its router in [`uniswap/hook/`](uniswap/hook/). 66 tests pass in three files ([log](uniswap/hook/logs/2026-12-05-forge-test.log)). The operator's deploy, pool and swap scripts have been dry-run, unchanged, against the official PoolManager on Sepolia, Base Sepolia and Unichain Sepolia ([log](uniswap/hook/logs/2026-12-05-dry-run.log)). The hook is **not deployed** on any chain.
> - **Uniswap v3:** `swapPAI` ([`bridge/drawbridge/src/swap_pai.sol`](bridge/drawbridge/src/swap_pai.sol)) calls SwapRouter02 and is **live on Base Sepolia** at [`0x88695F29e3A56F38411C27b1a9b03eC9C6854797`](https://base-sepolia.blockscout.com/address/0x88695F29e3A56F38411C27b1a9b03eC9C6854797?tab=contract), with two real swaps recorded in [`testnet/proof.json`](testnet/proof.json).
>
> The judges' page for this track, with the evidence for each statement, is [`docs/project/TRACK_UNISWAP.md`](docs/project/TRACK_UNISWAP.md).

## What we used
- **Uniswap v4 hooks**: a dynamic-fee hook ([`hook/src/AgentHolderFeeHook.sol`](uniswap/hook/src/AgentHolderFeeHook.sol)) on OpenZeppelin uniswap-hooks `BaseOverrideFee` / `BaseHook` (v1.3.0, `b5f1057`).
- **v4-core** `PoolManager`, `Hooks`, `LPFeeLibrary`, the `Deployers` test harness, `PoolSwapTest` (uniswap-hooks pins `d153b04`; our mirror is at `bea7f6d`).
- **v4-periphery**: the `IMsgSender` convention, `HookMiner`'s algorithm, and the deployment broadcast logs (`c6e4754`).
- **v4-template** (`1fbf955`) as the reference project layout.
- **docs.uniswap.org** `llms.txt` / `llms-full.txt` (the site now redirects to developers.uniswap.org).
- **Uniswap v3 SwapRouter02** `exactInput` on Base Sepolia (`0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4`), called from a contract (`swap_pai.sol:134` and `:179`).
- **Uniswap v3 QuoterV2** `quoteExactInputSingle` on Base Sepolia (`0xC5290058841028F1614F3A6F0F5816cAd0df5E27`), called from a web page before the user signs ([`www/drawbridge/drawbridge-cross.js:534-538`](www/drawbridge/drawbridge-cross.js#L534-L538)).

## What worked well
1. **`BaseOverrideFee` reduced a dynamic-fee hook to one function.** We implement `_getFee`, and the base contract validates the fee, sets `OVERRIDE_FEE_FLAG`, and rejects pools without `DYNAMIC_FEE_FLAG` in `afterInitialize` (`src/fee/BaseOverrideFee.sol:35-65`). Our pre-event drafts had hand-rolled the struct types and the `0x400000` flag. One of them referenced an undefined `FEE_PHI` constant, so it would not have compiled. The base contract removes that whole class of mistake.
2. **`IMsgSender` exists and is documented where you need it.** The comment in `v4-periphery/src/interfaces/IMsgSender.sol:7-11` says exactly why hooks lose the caller and what to do about it.
3. **The `Swap` event includes the fee charged** (`IPoolManager.sol:91-100`). Tests can assert the fee that was actually applied, rather than inferring it from amounts.
4. **The broadcast logs committed to v4-periphery** (`broadcast/01_PoolManager.s.sol/<chainId>/run-latest.json`) let us recover and verify every testnet address offline. We confirmed each one with `cast code`. Across Sepolia, Base Sepolia and Unichain Sepolia, the PoolManager runtime bytecode is identical except for the contract's own address (the `NoDelegateCall` immutable), which is reassuring.
5. **`llms-full.txt:116-118`** says plainly where v4 deployments live and warns not to cache addresses. That is the right message for agents.

6. **The operator scripts ran unchanged against all three official testnet PoolManagers.** One `forge script` simulation per chain deploys the router, mines the CREATE2 salt, deploys the hook through the CREATE2 proxy `0x4e59…956C`, creates a dynamic-fee pool, adds liquidity through `PoolModifyLiquidityTest`, and swaps twice. The PoolManager's `Swap` event showed 1618 pips for a non-holder and 618 pips for a holder on each chain ([`uniswap/hook/script/rehearsal/DryRun.s.sol`](uniswap/hook/script/rehearsal/DryRun.s.sol)). Having `PoolModifyLiquidityTest` deployed on the testnets made this possible without writing a liquidity router.
7. **v3: one call from a contract was enough.** `swapPAI` hands SwapRouter02 an encoded path and a minimum, and the first live transaction went through as written: `redeemAs` and `payWith` each produced one v3 `Swap` event from the USDC/WETH 0.3% pool `0x46880b40…f4ad` (transactions [`0xbc242439…f7386`](https://base-sepolia.blockscout.com/tx/0xbc24243983cd1504bebb9c180b2b3ae53331bb541ec956dbcf5f409d7fef7386) and [`0x2566c4c8…9857f`](https://base-sepolia.blockscout.com/tx/0x2566c4c8a306d5b833fc564fbf5e2a1faf47a918f5da910f570d5b34a4e9857f)). The packed path format (token, 3-byte fee, token) is small enough to validate on chain in a few lines (`swap_pai.sol:190-199`).
8. **`factory()` on the router and on the quoter gave us a cheap cross-check.** Both return `0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24` on Base Sepolia, which told us the two addresses belong to the same deployment before we trusted either.

## Friction / bugs (with repro)
1. **We could not get the v4 addresses from the docs offline.** We fetched `llms.txt` and `llms-full.txt` to work offline. `llms.txt:212` links "Uniswap v4 Deployments", but neither file contains the addresses. The link sits among about 40 "Deployments" entries, mostly the v3 per-chain list (lines 153-186), and on a first pass we concluded the v4 page was missing altogether. → Expected: a machine-readable table (chainId → PoolManager, PositionManager, Universal Router, StateView, Quoter) in `llms-full.txt`, or a `deployments.json` in a repo. → Workaround: read Uniswap's own `forge script` broadcast logs in v4-periphery.
2. **`HookMiner` moved, and the template still imports the old path.** `v4-template/script/00_DeployHook.s.sol:5` imports `@uniswap/v4-periphery/src/utils/HookMiner.sol`. In v4-periphery at `c6e4754` the file is `test/shared/HookMiner.sol`, and `src/utils/` no longer exists. The template works only because it pins an older uniswap-hooks, which pins an older periphery. → Repro: bump the template's uniswap-hooks submodule to `b5f1057`, then `forge build`; we expect a missing import (not run here, inferred from the paths). → Workaround: we inlined the 15-line mining loop, citing `HookMiner.sol:22-41`.
3. **Dead link in `BaseHook`.** OpenZeppelin's `BaseHook.sol:19` says it is "Based on … v4-periphery/blob/main/src/base/hooks/BaseHook.sol". At periphery `c6e4754` there is no `BaseHook` anywhere under `src/`. New hook authors searching for "BaseHook" find two generations of tutorials that import different paths.
4. **Three different v4-core commits in one dependency graph.** uniswap-hooks `b5f1057` pins v4-core `d153b04`, periphery `c6e4754` pins `59d3ecf`, and v4-core main is `bea7f6d`. Combining uniswap-hooks with periphery means two v4-core copies and remapping conflicts. → Workaround: depend only on uniswap-hooks, and declare `IMsgSender` inline.
5. **The template's compiler and v4-core's pragma disagree.** `v4-template/foundry.toml` sets `solc_version = "0.8.30"`, while `v4-core/src/PoolManager.sol:2` is `pragma solidity 0.8.26` exactly. The template avoids compiling PoolManager by deploying precompiled bytecode from `hookmate` (`test/utils/Deployers.sol:15-17`), a third-party repo. That is clever, but it is invisible to newcomers. A project that switches to v4-core's own `Deployers` (as the OpenZeppelin tests and we do) must use 0.8.26.
6. **The official template depends on a personal repo.** `hookmate` (github.com/akshatmittal/hookmate) supplies the template's router interface, address constants and PoolManager bytecode. That may be fine, but the docs should say so, because the template's on-chain addresses come from it.
7. **Heavy builds on small machines.** v4-core's `foundry.toml` uses `via_ir = true` with `optimizer_runs = 44444444`. On our 5.8 GB build box, a second via-IR compile alongside another project risks running out of memory, so we followed OpenZeppelin's profile (legacy pipeline, 200 runs). A "low-memory profile" line in the hook guide would help.
8. **A selector gotcha in tests.** `MockERC20.approve.selector` does not compile, because `approve` is inherited from solmate's `ERC20` and not declared on `MockERC20`. `abi.encodeWithSignature("approve(address,uint256)", …)` works. A one-line note in the hook testing guide would save a compile cycle.

9. **v3: SwapRouter02 dropped the deadline from `ExactInputParams`, and it is easy to miss.** The original SwapRouter's struct has a `deadline` field; SwapRouter02's `IV3SwapRouter.ExactInputParams` is `(path, recipient, amountIn, amountOutMinimum)` and the deadline moved to `multicall(uint256 deadline, bytes[] data)`. A contract that calls `exactInput` directly, as most integrations do, therefore has no deadline unless it writes its own. Ours does (`swap_pai.sol:84-87`). → Expected: a one-line warning on the SwapRouter02 reference page, next to `exactInput`. Most v3 examples on the web still show the five-field struct, and the four-field call compiles and runs without complaint.
10. **v3: QuoterV2 is not `view`, so it cannot be read like other getters.** `quoteExactInputSingle` has to be simulated (`eth_call`; viem's `simulateContract`), and a contract cannot use it for a price inside a transaction at reasonable cost. That is by design, but it surprises every first-time integrator; we call it only from the page (`drawbridge-cross.js:535`).
11. **v3: there is no "best fee tier" quote on chain.** To offer the best price for one pair the page quotes all four tiers (100, 500, 3000, 10000) in parallel and treats a revert as "no pool" (`drawbridge-cross.js:534-538`). → Suggested: a quoter entry point that takes a pair and returns the best single-pool route, or a documented recipe for it.
12. **v3 testnet addresses per chain.** We needed SwapRouter02 and QuoterV2 on Base Sepolia. We did not trust an address until `router.factory()` and `quoter.factory()` agreed on chain (item 8 under "What worked well"). The same machine-readable table asked for in item 1 would have covered v3 as well.

## Docs gaps
- **Who is the swapper?** Every sender-dependent hook (fee discounts, allowlists, KYC pools) needs the real swapper. We found no page comparing `sender`, `tx.origin`, signed `hookData` and router-reported `msgSender()`, and none listing which deployed routers implement `msgSender()` (Universal Router? the v4 Quoter?). `llms.txt` and `llms-full.txt` do not mention `msgSender` at all.
- **Quoting with sender-dependent fees.** The v4 Quoter calls the PoolManager itself, so a hook that keys on the caller quotes the wrong fee. A note on the dynamic-fee page would save agents (and their users) from bad quotes.
- **An override fee on a non-dynamic pool is silently ignored.** `Hooks.sol:263` drops the override unless `key.fee.isDynamicFee()`; nothing reverts. `BaseOverrideFee` catches this at initialization, but hand-written hooks do not.
- **Testnet lifecycle.** The testnet PoolManagers were deployed in December 2024 (broadcast timestamps). The docs could say whether testnet deployments are ever replaced, and who owns them (`owner()` is `0x5b73…0519` on all three).

- **A hook-aware quote.** With v3 we quote through QuoterV2 and send through SwapRouter02, and the two agree. With a v4 hook that prices by swapper, the quote and the swap disagree unless the quoter is told who will swap. An agent that plans its trades from quotes needs this more than a person does.

## Suggestions
1. Publish `deployments.json` (or put the v4 table in `llms-full.txt`) with chainId, contract name, address and commit.
2. Fix the HookMiner import in v4-template, or restore a re-export at `src/utils/HookMiner.sol`.
3. Add a short "identifying the swapper in a hook" guide, including which official routers implement `IMsgSender`.
4. Point `BaseHook.sol:19` at a permalink, or at OpenZeppelin's own docs.
5. Document a memory-friendly Foundry profile for hook projects.
6. Warn about the missing deadline on the SwapRouter02 `exactInput` reference, and show the `multicall(deadline, …)` form beside it.
7. Offer a quote that accepts the swapper's address (or `hookData`), so that pools whose hook prices by swapper can be quoted correctly by agents.
8. Keep `PoolModifyLiquidityTest` and `PoolSwapTest` deployed on every testnet and list them with the core addresses: they let a hook author rehearse a whole pool with `forge script` alone.

## Time lost per issue (rough)
| Issue | Time |
|---|---|
| Finding the v4 testnet addresses (1) | ~1 h, across two sessions |
| HookMiner / BaseHook path confusion (2, 3) | ~20 min |
| Working out a consistent dependency pin set (4, 5, 6) | ~30 min |
| Designing swapper identity without a reference (docs gap) | ~45 min |

## For agent builders in particular
The project is an agent that earns, holds and swaps its own money, so three things mattered more to us than they would to a person at a web page:

1. **An agent swaps from a contract account, not from a key.** Our agents hold their earnings in ERC-6551 accounts. Every identity scheme based on `tx.origin` or on the immediate caller fails for them, which is why the hook resolves the swapper through `IMsgSender` and recognises an ERC-6551 account by its code footer (`uniswap/hook/src/AgentHolderFeeHook.sol:169-187`, `:224-255`). A documented, supported way for a hook to learn the swapper would let agent-specific pools interoperate across routers.
2. **An agent decides from quotes.** See "A hook-aware quote" above.
3. **An agent works offline from files.** Address tables and interface references as plain files (`llms-full.txt`, a `deployments.json`) are worth more to an agent than a rendered page. The broadcast logs in v4-periphery served that purpose for us by accident.

## Answers prepared for the feedback form
The form at https://developers.uniswap.org/hackathon-feedback is submitted by the project's operator. The factual answers are prepared here so that the form and this file say the same thing. The ratings, the contact fields and the follow-up choice are the operator's own.

| Form question | Answer |
|---|---|
| Which hackathon did you participate in? | ETHGlobal Agentic Markets, December 2026 |
| What did you build? | AgenticPlace: a marketplace of AI agents that earn and spend their own money. Two Uniswap integrations. (1) `AgentHolderFeeHook`, a v4 dynamic-fee hook on OpenZeppelin `BaseOverrideFee`, which charges a lower fee to a swapper that holds an agent token or is an agent's ERC-6551 account, with `HolderSwapRouter`, which reports the swapper through `msgSender()`. (2) `swapPAI`, a contract that redeems the project's 1:1 USDC credit (PAI) into another coin, or pays for PAI with another coin, through Uniswap v3 SwapRouter02 in one transaction. |
| Are you building an AI-powered or agentic project? | Yes |
| Were you able to successfully integrate Uniswap? | v3: yes, live on Base Sepolia with real swaps. v4: the hook is tested (66 tests) and dry-run against the official PoolManager on three testnets, and, since 2026-12-06, is live on Unichain Sepolia (hook `0x233A6D2917b136143eFfC3124A0417fC1c805080`). Before that it was not deployed. |
| Biggest blocker | Finding the v4 testnet addresses in a form usable offline (friction 1), and working out a consistent set of dependency commits across v4-core, v4-periphery, uniswap-hooks and the template (friction 2 to 6). |
| Hardest part of building an agentic app on Uniswap | Telling a hook who is swapping when the swapper is a contract account behind a router, and getting a quote that reflects a fee that depends on the swapper (see "For agent builders in particular"). |
| What type of support did you use? | Technical docs (`llms.txt`, `llms-full.txt`); code examples and templates (v4-template, OpenZeppelin uniswap-hooks, the v4-periphery broadcast logs). |
| What support was missing? | The eight suggestions above, the first above all: a machine-readable deployments table. |
| Link to this file | https://github.com/AgenticPlace/marketspace/blob/main/FEEDBACK.md |
