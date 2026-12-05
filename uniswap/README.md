<p align="center">
  <img src="brand/Uniswap_horizontallogo_pink.svg" alt="Uniswap" width="240">
</p>

# Uniswap contribution

> Prize pool: [ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation](https://ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation) · Track: **Build with Uniswap** (and the Continuity pool)

## What we are building with Uniswap
1. **A v4 hook** built on OpenZeppelin's [`BaseHook`](https://github.com/OpenZeppelin/uniswap-hooks/blob/master/src/base/BaseHook.sol), the base the official [v4-template](https://github.com/uniswapfoundation/v4-template) uses. Swappers who hold an AgenticPlace iNFT or THOT get a lower fee. It ports the pre-event `BonaFideGateHook` draft, which did not yet inherit `BaseHook`.
2. **An agent treasury sweep.** The agent swaps its earnings through that pool on an EVM testnet with an official PoolManager, within its ERC-6551 module permissions.
3. **Redeem PAI as ETH, pay for PAI with ETH.** [`swapPAI`](../bridge/drawbridge/src/swap_pai.sol) joins the CreditWell to Uniswap v3 (SwapRouter02 `exactInput`, quotes from QuoterV2) so PAI leaves and enters in other coins at the market price while the well stays USDC-only. Live on Base Sepolia since 2026-12-05 at `0x38885F729880F5485B9325B4d5eb05e7Fe326fB3` (verified source; a redeem and a payment through the USDC/WETH pools are in `test/logs/2026-12-05/swap-pai-live.log`). Lines: the swap at [`swap_pai.sol`](../bridge/drawbridge/src/swap_pai.sol) `redeemAs` and `payWith` (`router.exactInput`).
4. **Developer feedback.** [FEEDBACK.md](../FEEDBACK.md) is written as we build, and linked from the [Uniswap hackathon feedback form](https://developers.uniswap.org/hackathon-feedback).

## Where to verify the integration
As the prize rules ask, here are the exact contracts and lines (the hook compiles and passes 24/24; it is not deployed yet; see [hook/README.md](hook/README.md)).

| What | File and lines |
|---|---|
| Hook contract on OpenZeppelin `BaseOverrideFee` → `BaseHook` | [`hook/src/AgentHolderFeeHook.sol:53`](hook/src/AgentHolderFeeHook.sol#L53) |
| Hook permissions | [`hook/src/AgentHolderFeeHook.sol:129-146`](hook/src/AgentHolderFeeHook.sol#L129-L146) |
| Fee override logic | [`hook/src/AgentHolderFeeHook.sol:152-159`](hook/src/AgentHolderFeeHook.sol#L152-L159), with swapper resolution and the holder check at [`:169-256`](hook/src/AgentHolderFeeHook.sol#L169-L256) |
| Router that reports the real swapper | [`hook/src/HolderSwapRouter.sol:40-99`](hook/src/HolderSwapRouter.sol#L40-L99) |
| Pool deployment and swap test | [`hook/test/AgentHolderFeeHook.t.sol`](hook/test/AgentHolderFeeHook.t.sol) |
| Flag mining and deployment | [`hook/script/DeployAgentHolderFeeHook.s.sol`](hook/script/DeployAgentHolderFeeHook.s.sol) |

## Layout (filled in as it is built)
| Path | Contents |
|---|---|
| `hook/src/` | The hook and its reporting router |
| `hook/test/` | Foundry tests against v4-core's PoolManager |
| `hook/script/` | Hook address mining (CREATE2 flag bits) and deployment |
| [`../FEEDBACK.md`](../FEEDBACK.md) | Draft developer feedback from building the hook (repo root, as the form expects) |

## Technology
[Uniswap v4](https://docs.uniswap.org/contracts/v4/overview) · [v4-core](https://github.com/Uniswap/v4-core) · [v4-periphery](https://github.com/Uniswap/v4-periphery) · [OpenZeppelin uniswap-hooks](https://github.com/OpenZeppelin/uniswap-hooks) · [Solidity](https://soliditylang.org) · [Foundry](https://getfoundry.sh)

## Requirement checklist
- [x] Public GitHub repository with open-source code
- [x] `FEEDBACK.md` in the repository
- [ ] Feedback form submitted with the FEEDBACK.md link (submitted by the operator)
- [ ] README points to the exact contracts and lines

## Logo
The Uniswap logo above is the official horizontal pink logo, copied unaltered from [Uniswap/brand-assets](https://github.com/Uniswap/brand-assets) (`brand/`). It appears alone, is not combined with other graphics, and does not imply a relationship with, or endorsement by, Uniswap. See [BRANDING.md](../docs/project/BRANDING.md).
