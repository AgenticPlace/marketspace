<p align="center">
  <img src="brand/Uniswap_horizontallogo_pink.svg" alt="Uniswap" width="240">
</p>

# Uniswap contribution

> Prize pool: [ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation](https://ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation) · Track: **Build with Uniswap** (and the Continuity pool)

## What we are building with Uniswap
1. **A v4 hook** built on OpenZeppelin's [`BaseHook`](https://github.com/OpenZeppelin/uniswap-hooks/blob/master/src/base/BaseHook.sol), the base the official [v4-template](https://github.com/uniswapfoundation/v4-template) uses. Swappers who hold an AgenticPlace iNFT or THOT get a lower fee. It ports the pre-event `BonaFideGateHook` draft, which did not yet inherit `BaseHook`.
2. **An agent treasury sweep.** The agent swaps its earnings through that pool on an EVM testnet with an official PoolManager, within its ERC-6551 module permissions.
3. **Developer feedback.** [FEEDBACK.md](../FEEDBACK.md) is written as we build, and linked from the [Uniswap hackathon feedback form](https://developers.uniswap.org/hackathon-feedback).

## Where to verify the integration
Exact contracts and line numbers will be listed here once the hook lands, as the prize rules ask.

| What | File and lines |
|---|---|
| Hook permissions | _pending_ |
| Fee override logic | _pending_ |
| Pool deployment and swap test | _pending_ |

## Layout (filled in as it is built)
| Path | Contents |
|---|---|
| `src/` | The hook |
| `test/` | Foundry tests against v4-core's PoolManager |
| `script/` | Hook address mining (CREATE2 flag bits) and deployment |

## Technology
[Uniswap v4](https://docs.uniswap.org/contracts/v4/overview) · [v4-core](https://github.com/Uniswap/v4-core) · [v4-periphery](https://github.com/Uniswap/v4-periphery) · [OpenZeppelin uniswap-hooks](https://github.com/OpenZeppelin/uniswap-hooks) · [Solidity](https://soliditylang.org) · [Foundry](https://getfoundry.sh)

## Requirement checklist
- [x] Public GitHub repository with open-source code
- [x] `FEEDBACK.md` in the repository
- [ ] Feedback form submitted with the FEEDBACK.md link (submitted by the operator)
- [ ] README points to the exact contracts and lines

## Logo
The Uniswap logo above is the official horizontal pink logo, copied unaltered from [Uniswap/brand-assets](https://github.com/Uniswap/brand-assets) (`brand/`). It appears alone, is not combined with other graphics, and does not imply a relationship with, or endorsement by, Uniswap. See [BRANDING.md](../BRANDING.md).
