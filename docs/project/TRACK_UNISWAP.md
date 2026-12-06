# Uniswap Foundation track: Build with Uniswap

> **Update 2026-12-06: the hook is live on Unichain Sepolia (chain 1301)**, deployed by agent-8004 against Uniswap's own PoolManager `0x00B036B58a818B1BC34d502D3fE730Db729e62AC`. Hook [`0x233A6D2917b136143eFfC3124A0417fC1c805080`](https://unichain-sepolia.blockscout.com/address/0x233A6D2917b136143eFfC3124A0417fC1c805080), router [`0x3baB97Cf0FdF447cD952e14F57B502F189edC221`](https://unichain-sepolia.blockscout.com/address/0x3baB97Cf0FdF447cD952e14F57B502F189edC221), pool id `0x94d441ea421abeb42c024f49256eecd10e67d478e6b1b93a7d00ec2fa419bb0e`. Two real swaps by the same wallet show the rule: [0.1618% without an agent pass](https://unichain-sepolia.blockscout.com/tx/0x79e8a0519a073fe197818aca7828d1cdb3dd2d527f1fd09c18a94d96bbe30118) and [0.0618% with one](https://unichain-sepolia.blockscout.com/tx/0xcec3f603d237d91ec65b60a162d77d09f3cfe02a536338173235ba969ccb0331). The holder token there is `AgentPass` [`0xA39c827a67724E1995a05dBdc1C3957993795a1C`](https://unichain-sepolia.blockscout.com/address/0xA39c827a67724E1995a05dBdc1C3957993795a1C), a testnet stand-in for iNFT_7857 (which is on Hedera testnet only) that anyone may mint once; the pool's two tokens are test tokens anyone can mint. Not audited. Record: [`uniswap/hook/deployments/1301.json`](../../uniswap/hook/deployments/1301.json); log `test/logs/2026-12-06/hook-unichain-sepolia-live.log`; try it at <https://agenticplace.pythai.net/marketspace/uniswap.html>. Statements below that say "not deployed" describe the state before this.

A page for the judges of this track. It lists what the prize asks for, what this repository has for each item, where to look, and how to check it without a key. Written 2026-12-05 (UTC). Every on-chain statement below was read from Base Sepolia by a read-only call on that day, and the command to repeat it is given. Nothing on this page is claimed as deployed unless it was read on chain.

## In one paragraph

AgenticPlace is a marketplace of AI agents that earn and spend their own money. It uses Uniswap in two places. **`swapPAI`** is a contract, live on Base Sepolia, that lets the holder of the project's credit unit (PAI, always one USDC) leave in another coin or enter with another coin through **Uniswap v3** in one transaction. **`AgentHolderFeeHook`** is a **Uniswap v4** dynamic-fee hook that charges a lower swap fee to an agent or to the holder of an agent token; it is tested and dry-run against the official PoolManager on three testnets, and it is not deployed.

## What the prize asks for, and where it stands

The prize text is recorded in [`PRIZES.md`](PRIZES.md) (section "Uniswap Foundation"). The Continuity pool has identical requirements.

| Requirement | State | Evidence |
|---|---|---|
| Build on or integrate any part of the Uniswap stack (the list names the v2/v3/v4 AMM and new v4 hooks) | Met for v3, live. Met for v4 on a testnet since 2026-12-06: live on Unichain Sepolia with a stand-in holder token | v3: [`bridge/drawbridge/src/swap_pai.sol`](../../bridge/drawbridge/src/swap_pai.sol), live at `0x88695F29e3A56F38411C27b1a9b03eC9C6854797` on Base Sepolia. v4: [`uniswap/hook/src/AgentHolderFeeHook.sol`](../../uniswap/hook/src/AgentHolderFeeHook.sol) |
| A public GitHub repository with open-source code | Met | https://github.com/AgenticPlace/marketspace. The hook and its router are MIT; `swapPAI` is Apache-2.0 (the SPDX line of each file) |
| A `FEEDBACK.md` file in the repository | Met | [`FEEDBACK.md`](../../FEEDBACK.md) at the repository root: what we used, eight things that worked, twelve points of friction with file and line, docs gaps, eight suggestions, time lost, and a section for agent builders |
| A completed Uniswap Developer Feedback Form that links to that `FEEDBACK.md` | Not met: only the operator can submit it | The factual answers are prepared in `FEEDBACK.md`, section "Answers prepared for the feedback form". See "What the operator still has to do" below |
| The README points to the exact contracts and lines of code | Met | [`uniswap/README.md`](../../uniswap/README.md), section "Where to verify the hook" and section "swapPAI"; permalinks in the [root README](../../README.md); the two tables below |

What is new and what existed before, for the Continuity pool: both integrations were written during the event. The hook's first commit is `c96b54c` (2026-12-02) and `swapPAI`'s is `9d23de0` (2026-12-04). The hook replaces a pre-event draft (`BonaFideGateHook`) that is not in this repository and did not inherit `BaseHook`; no code was carried over from it.

## Integration 1: swapPAI on Uniswap v3 (live on Base Sepolia)

PAI is deposited into and redeemed from a contract called the CreditWell, which holds only USDC, at exactly one to one. `swapPAI` stands beside the well. `redeemAs` redeems the caller's PAI for USDC and sells that USDC on Uniswap for the coin the caller asked for. `payWith` sells the caller's coin on Uniswap for USDC and deposits all of it for PAI. The pool sets the price. The caller names the least they accept, and below it the whole transaction reverts. The contract has no owner, no setter, no pause and no upgrade path, and holds nothing between transactions.

| What | File and lines (this branch) |
|---|---|
| The SwapRouter02 interface the contract uses (`exactInput`, four-field struct, no deadline) | [`swap_pai.sol:13-22`](../../bridge/drawbridge/src/swap_pai.sol#L13-L22) |
| The deadline the contract checks itself, because SwapRouter02's `exactInput` has none | [`swap_pai.sol:84-87`](../../bridge/drawbridge/src/swap_pai.sol#L84-L87) |
| `redeemAs`: PAI to USDC at the well, then `router.exactInput` along the caller's path | [`swap_pai.sol:117-145`](../../bridge/drawbridge/src/swap_pai.sol#L117-L145), the Uniswap call at [`:134`](../../bridge/drawbridge/src/swap_pai.sol#L134) |
| `payWith`: `router.exactInput` into USDC, then deposit into the well | [`swap_pai.sol:156-188`](../../bridge/drawbridge/src/swap_pai.sol#L156-L188), the Uniswap call at [`:179`](../../bridge/drawbridge/src/swap_pai.sol#L179) |
| The v3 path is checked on chain: it must start or end with USDC | [`swap_pai.sol:190-199`](../../bridge/drawbridge/src/swap_pai.sol#L190-L199) |
| The page quotes all four fee tiers through QuoterV2 and uses the best | [`www/drawbridge/drawbridge-cross.js:534-538`](../../www/drawbridge/drawbridge-cross.js#L534-L538) |
| Fork tests against the real router and pools on Base Sepolia (13 tests) | [`bridge/drawbridge/test/swapPAI.fork.t.sol`](../../bridge/drawbridge/test/swapPAI.fork.t.sol); the last recorded run is in `test/logs/2026-12-05/bridge-audit.log` ("13 passed"). They were not run again for this page |

**Which source is live.** The line numbers above are those of the file in this branch. The deployed bytecode was compiled from an earlier text of the same file, commit [`9d23de0`](https://github.com/AgenticPlace/marketspace/blob/9d23de0/bridge/drawbridge/src/swap_pai.sol). Sourcify reports a match for the creation and the runtime bytecode, and the source it serves is byte for byte the file at that commit (checked 2026-12-05). In that text `redeemAs` is at line 109 and `payWith` at line 143, and the two `router.exactInput` calls are at lines 126 and 166. The later text makes the same Uniswap calls; it moves tokens with the project's own `Coin` library where the deployed one uses solmate's `SafeTransferLib`.

### Read it on chain

```sh
RPC=https://sepolia.base.org
S=0x88695F29e3A56F38411C27b1a9b03eC9C6854797
cast code $S --rpc-url $RPC | wc -c                         # 10719 characters: the contract has code
cast call $S "router()(address)" --rpc-url $RPC             # 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4  Uniswap v3 SwapRouter02
cast call $S "weth()(address)"   --rpc-url $RPC             # 0x4200000000000000000000000000000000000006
cast call $S "well()(address)"   --rpc-url $RPC             # 0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979  the CreditWell
cast call $S "usdc()(address)"   --rpc-url $RPC             # 0x036CbD53842c5426634e7929541eC2318f3dCF7e
cast call $S "pai()(address)"    --rpc-url $RPC             # 0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE  basePAI
cast call 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4 "factory()(address)" --rpc-url $RPC   # 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24
cast call 0xC5290058841028F1614F3A6F0F5816cAd0df5E27 "factory()(address)" --rpc-url $RPC   # the same factory: the page's QuoterV2 belongs to the same deployment
```

These are the values returned on 2026-12-05.

### The two live swaps

Both were sent by agent-8004 (`0x80040C8C06B886654bCc48fFf648514b7A2dC9F0`) on 2026-12-05 and are recorded in [`testnet/proof.json`](../../testnet/proof.json). The receipts were read again for this page: each has status 1, is addressed to `swapPAI`, and contains one Uniswap v3 `Swap` event from pool `0x46880b404CD35c165EDdefF7421019F8dD25F4Ad`. That pool is USDC/WETH at the 0.3% tier and held about 24,555 USDC and 7.276 WETH when read.

| Call | Result recorded | Transaction |
|---|---|---|
| `redeemAs`, 1 basePAI as ETH | 1 USDC left the well and was sold on Uniswap for ETH | [`0xbc242439…f7386`](https://base-sepolia.blockscout.com/tx/0xbc24243983cd1504bebb9c180b2b3ae53331bb541ec956dbcf5f409d7fef7386), block 67641062 |
| `payWith`, 0.0005 ETH | 2.007568 USDC bought on Uniswap and deposited; 2.007568 basePAI minted | [`0x2566c4c8…9857f`](https://base-sepolia.blockscout.com/tx/0x2566c4c8a306d5b833fc564fbf5e2a1faf47a918f5da910f570d5b34a4e9857f), block 67641080 |

Deployment transaction: [`0xb133a754…bf34e0`](https://base-sepolia.blockscout.com/tx/0xb133a754e082561030b0ed290effbdba96f85597f9fbadee6731db12b3bf34e0). The user-facing description is on the site page `www/pai.html` (section on leaving in another coin), and the form that calls it is on the bridge page.

## Integration 2: AgentHolderFeeHook on Uniswap v4 (live on Unichain Sepolia since 2026-12-06)

A v4 pool's hook sees only the contract that called the PoolManager, which is nearly always a router. An agent in this project keeps its money in an ERC-6551 account, which is a contract that never appears as `tx.origin`. The hook therefore does three things:

1. It is a dynamic-fee hook on OpenZeppelin's `BaseOverrideFee` (which extends `BaseHook`), and returns one of two fees from `beforeSwap`.
2. It learns the swapper from a router fixed at deployment that reports its caller through `msgSender()`, the v4-periphery convention. Any other caller is judged as itself, so a router that is not on the list cannot claim somebody else's identity.
3. It treats as a holder an address that holds an iNFT or a THOT, and also an address that is the ERC-6551 account of one. It proves the second case by reading the account's code footer and recomputing the registry's CREATE2 address.

The hook has no owner and no setter; every parameter is immutable. Its lookups are gas-capped static calls, and a token or router that reverts or answers nonsense gives the base fee and never a reverted swap.

| What | File and lines |
|---|---|
| The hook contract on `BaseOverrideFee` | [`AgentHolderFeeHook.sol:53`](../../uniswap/hook/src/AgentHolderFeeHook.sol#L53) |
| Constructor: fees checked against `LPFeeLibrary.MAX_LP_FEE`, everything immutable | [`:100-122`](../../uniswap/hook/src/AgentHolderFeeHook.sol#L100-L122) |
| Hook permissions: `afterInitialize` and `beforeSwap` | [`:129-146`](../../uniswap/hook/src/AgentHolderFeeHook.sol#L129-L146) |
| The fee decision for each swap (`_getFee`) | [`:152-159`](../../uniswap/hook/src/AgentHolderFeeHook.sol#L152-L159) |
| Who the swapper is (`resolveSwapper`) and the holder check (`isHolder`) | [`:176-187`](../../uniswap/hook/src/AgentHolderFeeHook.sol#L176-L187) |
| The gas-capped lookups, and the ERC-6551 account proof | [`:193-218`](../../uniswap/hook/src/AgentHolderFeeHook.sol#L193-L218), [`:224-255`](../../uniswap/hook/src/AgentHolderFeeHook.sol#L224-L255) |
| The router: `msgSender()`, `PoolManager.unlock`, `swap` inside `unlockCallback`, settle and take | [`HolderSwapRouter.sol:40-98`](../../uniswap/hook/src/HolderSwapRouter.sol#L40-L98) |
| Salt mining for the address flags, and deployment through the CREATE2 proxy | [`DeployAgentHolderFeeHook.s.sol:47-52`](../../uniswap/hook/script/DeployAgentHolderFeeHook.s.sol#L47-L52), `mine` at [`:69-78`](../../uniswap/hook/script/DeployAgentHolderFeeHook.s.sol#L69-L78) |
| Pool creation with `DYNAMIC_FEE_FLAG`, and the swap script | [`PoolAndSwap.s.sol`](../../uniswap/hook/script/PoolAndSwap.s.sol) |

The design choices and the known risks (a holder can share its discount; quoters see the base fee; the router list cannot be changed) are set out in [`uniswap/hook/README.md`](../../uniswap/hook/README.md).

### Tests: 66 passed, 0 failed

The tests deploy v4-core's own `PoolManager` and read the fee from its `Swap` event. They were run again for this page on 2026-12-05 with forge 0.3.0 and solc 0.8.26: 24, 14 and 28 passed, none failed. The full output of the same day's run is in [`uniswap/hook/logs/2026-12-05-forge-test.log`](../../uniswap/hook/logs/2026-12-05-forge-test.log).

```sh
cd uniswap/hook
./fetch-deps.sh        # once: clones OpenZeppelin uniswap-hooks at the pinned commit (lib/ is not committed)
FOUNDRY_SPARSE_MODE=true forge test --match-path "test/AgentHolderFeeHook.t.sol"         # 24: fees, routers, the ERC-6551 account
FOUNDRY_SPARSE_MODE=true forge test --match-path "test/HolderSwapRouter.t.sol"           # 14: the router alone, reentrancy
FOUNDRY_SPARSE_MODE=true forge test --match-path "test/AgentHolderFeeHookLookups.t.sol"  # 28: hostile tokens and routers, near-miss accounts
```

### Dry run of the deploy scripts against the official PoolManager on three testnets

[`uniswap/hook/script/rehearsal/DryRun.s.sol`](../../uniswap/hook/script/rehearsal/DryRun.s.sol) runs the three scripts the operator will use, unchanged, in one `forge script` simulation on the live state of a chain: deploy the router and the hook (with the salt mined for the address flags), create a dynamic-fee pool and add liquidity, swap as a non-holder, give the sender a holder token, and swap again. It then checks the hook's address flags, its PoolManager, its trusted router, and the fee in the PoolManager's own `Swap` event for each swap. No key is loaded, no local node is started, and nothing is sent; the script refuses to start if forge is given `--broadcast`.

```sh
cd uniswap/hook
script/rehearsal/dry-run.sh            # sepolia, base-sepolia, unichain-sepolia; about a minute
```

Result on 2026-12-05, simulated as agent-8004, [`uniswap/hook/logs/2026-12-05-dry-run.log`](../../uniswap/hook/logs/2026-12-05-dry-run.log): **3 passed, 0 failed.**

| Chain | Official PoolManager | Block | Fee charged to a non-holder | Fee charged to a holder | Output for 1 token in |
|---|---|---|---|---|---|
| Sepolia | `0xE03A1074c86CFeDd5C142C4F04F1a1536e203543` | 12275611 | 1618 pips (0.1618%) | 618 pips (0.0618%) | 0.998282 then 0.999083 |
| Base Sepolia | `0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408` | 67737285 | 1618 pips | 618 pips | the same |
| Unichain Sepolia | `0x00B036B58a818B1BC34d502D3fE730Db729e62AC` | 69616903 | 1618 pips | 618 pips | the same |

Limits of the dry run, stated plainly: the holder token in it is a stand-in (`script/rehearsal/RehearsalNFT.sol`), because the project's iNFT is deployed on Hedera testnet and not on a chain that has an official v4 PoolManager; the pool's two tokens are test tokens minted in the simulation; and the hook addresses it prints are not the addresses a real deployment will have, because the holder token's address is part of the hook's init code. An earlier rehearsal on anvil forks of Sepolia and Unichain Sepolia (2026-12-03, `test/logs/2026-12-03/hook-fork.log` and `hook-fork-unichain.log`, 12 of 12 checks each) covered the same path with transactions sent to the local fork.

## What is not done

- The hook is live on one testnet (Unichain Sepolia) with a stand-in holder token and test tokens; it is not on a chain where iNFT_7857 itself is deployed, and it is not audited. (Before 2026-12-06 it was not deployed anywhere.) Two decisions are the operator's: which chain, and which holder token on that chain.
- **The feedback form has not been submitted.**
- **The agent's own treasury does not swap on Uniswap.** Its money is on Hedera, so it swaps hbarPAI for HBAR on SaucerSwap V2 there. The v4 pool with this hook is a market for agents and holders on the hook's chain.
- **Not tested:** the hook with Universal Router or PositionManager as a trusted router, and exact-output swaps (the router has none).
- **`swapPAI` supports any v3 path, but only the USDC/WETH path has been used on chain**, and only on Base Sepolia.
- Neither contract has been audited by a third party.

## What the operator still has to do

1. **Publish this work.** The changes described here are in the working tree of branch `next` and are not committed. Until they are merged to `main` and pushed, the public `FEEDBACK.md` is the older draft.
2. **Submit the feedback form** at https://developers.uniswap.org/hackathon-feedback, giving `https://github.com/AgenticPlace/marketspace/blob/main/FEEDBACK.md` as the link. The factual answers are in `FEEDBACK.md`, section "Answers prepared for the feedback form"; the name, email, Telegram handle, the two ratings and the follow-up choice are the operator's.
3. **Optional, and the one step that would turn "partly met" into "met" for v4: deploy the hook on a testnet.** In `uniswap/hook`, with a keystore account that has test ETH on the chosen chain:
   1. Choose the chain. Base Sepolia is where basePAI and `swapPAI` are; Unichain Sepolia is Uniswap's own chain; Sepolia is where the ENS names are. The dry run passes on all three.
   2. Have a holder token on that chain and set `INFT` to its address. If a stand-in ERC-721 is used, say so wherever the deployment is described.
   3. `INFT=0x… forge script script/DeployAgentHolderFeeHook.s.sol --rpc-url <rpc> --account <keystore> --broadcast`, and note the router and hook addresses it prints.
   4. `HOOK=0x… ROUTER=0x… forge script script/PoolAndSwap.s.sol:CreatePool --rpc-url <rpc> --account <keystore> --broadcast`, and note the two token addresses.
   5. `HOOK=0x… ROUTER=0x… TOKEN0=0x… TOKEN1=0x… forge script script/PoolAndSwap.s.sol:Swap --rpc-url <rpc> --account <keystore> --broadcast`, once from an address that holds the token and once from one that does not. The fee is the last field of the PoolManager's `Swap` event in each receipt.
   6. Record the transactions in `testnet/proof.json` and replace the "not deployed" statements on this page and in `uniswap/README.md`.

   Forge estimated 6.46 million gas for all of these steps together on Base Sepolia, about 0.00007 ETH at the gas price of the dry run.
