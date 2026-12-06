<p align="center">
  <img src="brand/Uniswap_horizontallogo_pink.svg" alt="Uniswap" width="240">
</p>

# Uniswap contribution

> **Update 2026-12-06: the hook is live on Unichain Sepolia (chain 1301)**, deployed by agent-8004 against Uniswap's own PoolManager `0x00B036B58a818B1BC34d502D3fE730Db729e62AC`. Hook [`0x233A6D2917b136143eFfC3124A0417fC1c805080`](https://unichain-sepolia.blockscout.com/address/0x233A6D2917b136143eFfC3124A0417fC1c805080), router [`0x3baB97Cf0FdF447cD952e14F57B502F189edC221`](https://unichain-sepolia.blockscout.com/address/0x3baB97Cf0FdF447cD952e14F57B502F189edC221), pool id `0x94d441ea421abeb42c024f49256eecd10e67d478e6b1b93a7d00ec2fa419bb0e`. Two real swaps by the same wallet show the rule: [0.1618% without an agent pass](https://unichain-sepolia.blockscout.com/tx/0x79e8a0519a073fe197818aca7828d1cdb3dd2d527f1fd09c18a94d96bbe30118) and [0.0618% with one](https://unichain-sepolia.blockscout.com/tx/0xcec3f603d237d91ec65b60a162d77d09f3cfe02a536338173235ba969ccb0331). The holder token there is `AgentPass` [`0xA39c827a67724E1995a05dBdc1C3957993795a1C`](https://unichain-sepolia.blockscout.com/address/0xA39c827a67724E1995a05dBdc1C3957993795a1C), a testnet stand-in for iNFT_7857 (which is on Hedera testnet only) that anyone may mint once; the pool's two tokens are test tokens anyone can mint. Not audited. Record: [`uniswap/hook/deployments/1301.json`](hook/deployments/1301.json); log `test/logs/2026-12-06/hook-unichain-sepolia-live.log`; try it at <https://agenticplace.pythai.net/marketspace/uniswap.html>. Statements below that say "not deployed" describe the state before this.

> Prize pool: [ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation](https://ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation) · Track: **Build with Uniswap** (and the Continuity pool)

## What we are building with Uniswap
There are two Uniswap integrations in this repository. One is live on a testnet; the other is tested and rehearsed but not deployed.

1. **A v4 hook: `AgentHolderFeeHook`** ([`hook/`](hook/)). It is a dynamic-fee hook built on OpenZeppelin's [`BaseOverrideFee`](https://github.com/OpenZeppelin/uniswap-hooks/blob/master/src/fee/BaseOverrideFee.sol), which extends [`BaseHook`](https://github.com/OpenZeppelin/uniswap-hooks/blob/master/src/base/BaseHook.sol), the base the official [v4-template](https://github.com/uniswapfoundation/v4-template) uses. A swapper who holds an AgenticPlace iNFT or a THOT, or who is the ERC-6551 account of one (an agent's own account), pays a lower fee. It takes the place of the pre-event `BonaFideGateHook` draft, which is not in this repository and did not inherit `BaseHook`. **Status: 66 tests pass, and the whole path (deploy, pool, two swaps) has been rehearsed on forks of Sepolia and Unichain Sepolia against the official PoolManager. It is not deployed on any chain.**
2. **A router that tells the hook who is swapping: `HolderSwapRouter`** ([`hook/src/HolderSwapRouter.sol`](hook/src/HolderSwapRouter.sol)). The hook only sees the contract that called the PoolManager, so this router reports its caller through `msgSender()`, the v4-periphery convention. It is deployed with the hook and has the same status.
3. **Redeem PAI as another coin, or pay for PAI with another coin: `swapPAI`** ([`../bridge/drawbridge/src/swap_pai.sol`](../bridge/drawbridge/src/swap_pai.sol)). This one uses **Uniswap v3** and is **live on Base Sepolia** at [`0x88695F29e3A56F38411C27b1a9b03eC9C6854797`](https://base-sepolia.blockscout.com/address/0x88695F29e3A56F38411C27b1a9b03eC9C6854797?tab=contract). It is described in its own section below. Its code belongs to the bridge folder, not to this one.
4. **Developer feedback.** [FEEDBACK.md](../FEEDBACK.md) is written as we build, and is the link for the [Uniswap hackathon feedback form](https://developers.uniswap.org/hackathon-feedback).

### Which pool the agent's treasury uses
The agent's own treasury swaps do not go through Uniswap. Its money is on Hedera, so it swaps hbarPAI for HBAR on SaucerSwap V2 there. The v4 pool with this hook is a market for agents and holders on the hook's chain: any agent's ERC-6551 account that swaps there pays the holder fee. The hook's chain is still the operator's decision (roadmap 3.2).

## Where to verify the hook
As the prize rules ask, here are the exact contracts and lines.

| What | File and lines |
|---|---|
| Hook contract on OpenZeppelin `BaseOverrideFee`, which extends `BaseHook` | [`hook/src/AgentHolderFeeHook.sol:53`](hook/src/AgentHolderFeeHook.sol#L53) |
| Constructor: fees checked against `LPFeeLibrary.MAX_LP_FEE`, every parameter immutable | [`hook/src/AgentHolderFeeHook.sol:100-122`](hook/src/AgentHolderFeeHook.sol#L100-L122) |
| Hook permissions: `afterInitialize` and `beforeSwap` | [`hook/src/AgentHolderFeeHook.sol:129-146`](hook/src/AgentHolderFeeHook.sol#L129-L146) |
| The fee decision for each swap (`_getFee`) | [`hook/src/AgentHolderFeeHook.sol:152-159`](hook/src/AgentHolderFeeHook.sol#L152-L159) |
| Who the swapper is, and the holder check | [`hook/src/AgentHolderFeeHook.sol:169-187`](hook/src/AgentHolderFeeHook.sol#L169-L187), internals at [`:193-255`](hook/src/AgentHolderFeeHook.sol#L193-L255) |
| Router: `PoolManager.unlock`, then `swap` inside `unlockCallback`, then settle and take | [`hook/src/HolderSwapRouter.sol:40-98`](hook/src/HolderSwapRouter.sol#L40-L98) |
| Tests on v4-core's own `PoolManager` (66 in three files) | [`hook/test/`](hook/test/) |
| Flag mining (CREATE2 salt) and deployment | [`hook/script/DeployAgentHolderFeeHook.s.sol:47-52`](hook/script/DeployAgentHolderFeeHook.s.sol#L47-L52), `mine` at [`:69-78`](hook/script/DeployAgentHolderFeeHook.s.sol#L69-L78) |
| Pool creation and swap scripts | [`hook/script/PoolAndSwap.s.sol`](hook/script/PoolAndSwap.s.sol) |
| Dry run of those three scripts, unchanged, against the official PoolManager on Sepolia, Base Sepolia and Unichain Sepolia (2026-12-05: 3 passed; nothing sent) | [`hook/script/rehearsal/DryRun.s.sol`](hook/script/rehearsal/DryRun.s.sol), run by [`hook/script/rehearsal/dry-run.sh`](hook/script/rehearsal/dry-run.sh); output in [`hook/logs/2026-12-05-dry-run.log`](hook/logs/2026-12-05-dry-run.log) |

Details, the design choices, the deployment plan and the known risks are in [hook/README.md](hook/README.md). The page written for the judges of this track, with every requirement and its evidence, is [docs/project/TRACK_UNISWAP.md](../docs/project/TRACK_UNISWAP.md).

## swapPAI: the Uniswap v3 integration that is live

**Built on it, not deployed:** [`mintPAI`](../ens/contracts/README.md) pays for a `bankon.eth` name with ETH or any token that has a Uniswap v3 path to USDC. It calls `swapPAI.payWith`, puts exactly the price in PAI into an escrow, and returns the rest to the payer. Rehearsed on a Base Sepolia fork against the live pool: 27 checks.
PAI is the project's credit unit: one PAI is always one USDC, deposited into and redeemed from a contract called the CreditWell, which holds only USDC. `swapPAI` stands beside the well and lets a holder leave or enter in another coin at the Uniswap market price, in one transaction, without changing the well.

| Call | What happens | Uniswap call |
|---|---|---|
| `redeemAs` ([`swap_pai.sol:117`](../bridge/drawbridge/src/swap_pai.sol#L117)) | Takes PAI from the caller, redeems it for USDC at one to one, swaps the USDC along the caller's v3 path, and sends the result to the recipient. With `asEth`, the path must end in WETH, which is unwrapped. | `router.exactInput` at [`:134`](../bridge/drawbridge/src/swap_pai.sol#L134) |
| `payWith` ([`swap_pai.sol:156`](../bridge/drawbridge/src/swap_pai.sol#L156)) | Takes a coin (or the chain's coin, wrapped to WETH), swaps it along the path into USDC, deposits all of that USDC into the well, and mints the PAI to the recipient. | `router.exactInput` at [`:179`](../bridge/drawbridge/src/swap_pai.sol#L179) |

What the code does and does not do:

- The router is Uniswap v3 **SwapRouter02**, fixed at deployment. Its `exactInput` takes no deadline, so `swapPAI` checks one itself (`swap_pai.sol:14`, `:84-87`).
- The pool sets the price. The contract uses no oracle and calls no quoter. The caller names the least they accept (`minOut` or `minPai`), and below that the whole transaction reverts. The bridge's page gets its quote from Uniswap's QuoterV2 before sending; that is in the page, not in the contract.
- Besides network gas, the caller pays the φ fee: 16.18% of the call's gas fee, in the chain's coin, to the Treasury. What the caller sends beyond the fee is returned in the same transaction (`swap_pai.sol:91-98`). This fee belongs to `swapPAI`. It is separate from the bridge's Tfee.
- It has no owner, no setter, no pause and no upgrade path, and it holds no coin or token between transactions.

Read on chain (Base Sepolia, 2026-12-05, read-only calls): the contract has code; `router()` is `0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4` (SwapRouter02), `weth()` is `0x4200000000000000000000000000000000000006`, `well()` is `0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979`, and `treasury()` is `0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3`.

Recorded in [`testnet/proof.json`](../testnet/proof.json) and [`bridge/drawbridge/deployments/testnet.json`](../bridge/drawbridge/deployments/testnet.json):

- Deployment: transaction [`0xb133a754…bf34e0`](https://base-sepolia.blockscout.com/tx/0xb133a754e082561030b0ed290effbdba96f85597f9fbadee6731db12b3bf34e0). The deployment file records the source as an exact match on Sourcify.
- `redeemAs`, 1 basePAI to ETH: [`0xbc242439…f7386`](https://base-sepolia.blockscout.com/tx/0xbc24243983cd1504bebb9c180b2b3ae53331bb541ec956dbcf5f409d7fef7386).
- `payWith`, 0.0005 ETH to 2.007568 basePAI: [`0x2566c4c8…9857f`](https://base-sepolia.blockscout.com/tx/0x2566c4c8a306d5b833fc564fbf5e2a1faf47a918f5da910f570d5b34a4e9857f).
- The log of both is `test/logs/2026-12-05/bridge-redeploy-v2.log`. An earlier deployment at `0x38885F72…6fB3` was replaced the same day; its two test swaps are in `test/logs/2026-12-05/swap-pai-live.log`.

The line numbers above are those of the file in this branch. The contract that is live was compiled from an earlier text of the same file, commit [`9d23de0`](https://github.com/AgenticPlace/marketspace/blob/9d23de0/bridge/drawbridge/src/swap_pai.sol), which Sourcify matches to the deployed bytecode; there `redeemAs` is at line 109 and `payWith` at line 143, and the two `router.exactInput` calls are at lines 126 and 166. The later text makes the same Uniswap calls and moves tokens with the project's own `Coin` library instead of solmate's `SafeTransferLib`.

The USDC/WETH pools on Base Sepolia hold little, so the prices in those swaps are not real-world prices. The full description is in [`bridge/drawbridge/TECHNICAL.md`](../bridge/drawbridge/TECHNICAL.md).

## Layout
| Path | Contents |
|---|---|
| `hook/src/` | The hook and its reporting router |
| `hook/test/` | Foundry tests against v4-core's PoolManager, three files |
| `hook/script/` | Hook address mining (CREATE2 flag bits), deployment, pool creation and swap; `rehearsal/` holds a stand-in token used only on a local fork |
| `hook/logs/` | The latest test run |
| `brand/` | The Uniswap logo, unaltered |
| [`../FEEDBACK.md`](../FEEDBACK.md) | Developer feedback from building the hook (repo root, as the form expects) |
| [`../bridge/drawbridge/src/swap_pai.sol`](../bridge/drawbridge/src/swap_pai.sol) | `swapPAI`, kept with the bridge |

## Technology
[Uniswap v4](https://docs.uniswap.org/contracts/v4/overview) · [Uniswap v3 SwapRouter02](https://github.com/Uniswap/swap-router-contracts) · [v4-core](https://github.com/Uniswap/v4-core) · [v4-periphery](https://github.com/Uniswap/v4-periphery) · [OpenZeppelin uniswap-hooks](https://github.com/OpenZeppelin/uniswap-hooks) · [Solidity](https://soliditylang.org) · [Foundry](https://getfoundry.sh)

## Requirement checklist
- [x] Public GitHub repository with open-source code
- [x] `FEEDBACK.md` in the repository
- [ ] Feedback form submitted with the FEEDBACK.md link (submitted by the operator)
- [x] README points to the exact contracts and lines (this file, and the permalinks in the [root README](../README.md))
- [ ] Hook deployed, with a holder swap and a non-holder swap on a testnet (waits on the operator's choice of chain)

## Logo
The Uniswap logo above is the official horizontal pink logo, copied unaltered from [Uniswap/brand-assets](https://github.com/Uniswap/brand-assets) (`brand/`). It appears alone, is not combined with other graphics, and does not imply a relationship with, or endorsement by, Uniswap. See [BRANDING.md](../docs/project/BRANDING.md).
