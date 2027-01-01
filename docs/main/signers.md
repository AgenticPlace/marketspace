# Who signs

Three holders, kept apart on purpose.

| Name | Role | Address | What it does |
|---|---|---|---|
| **bankon.eth** | OVERLORD | [0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169](https://etherscan.io/address/0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169) | deployed and owns the agent contracts on Base; receives every name price and fee; will sign the PAI bridge |
| **mindx.eth** | OVERSEER | [0x66604f48ef245f60C5E0cF8f94446cd6832f0666](https://etherscan.io/address/0x66604f48ef245f60C5E0cF8f94446cd6832f0666) | holds mindx.eth; launched and controls the prefix minter; issues and reserves names, and can remove a bound one |
| **The Solflare wallet** | owner of the four ar.io names | on Solana | mints prefixes under bankon, overlord, spintrade and deltaverse on ar.io |

## Why two keys for the names

mindx.eth's key is used often: it runs the minter. So it holds no money. Every price and fee is kept in the minter until `redeem` sends it to bankon.eth, and only bankon.eth can change that. Someone who stole the mindx.eth key could change prices or close minting. They could not take the payments, and could not touch a sovereign name.

## mindx.eth and the ar.io names are separate

The ar.io names live on Solana and are owned by the Solflare wallet. mindx.eth lives on Ethereum. Neither mints for the other, and a name under one gives no right under the other. See [Permanent pages and ar.io names](permaweb.md).

## How it came to be

| When | What |
|---|---|
| before 2026-12-07 | bankon.eth deployed SCIEN·TIFIC and SHAMBA LUV, which proved the factory used for everything since |
| 2026-12-07 | bankon.eth renewed for three years, to 2030-01-20 |
| 2026-12-15 | mindx.eth chosen as the prefix minter in place of bankon.eth, so that its key can be used by a program without touching bankon.eth |
| 2026-12-25 | mindx.eth moved to its present wallet (block 26707041), and the nine steps of the names launch signed the same day |
| 2026-12-29 | the agent contracts on Base complete; bankon.eth holds iNFT number 1, Savante |

Records: [the OVERSEER handoff](rec-overseer-handoff.html), [the OVERLORD handoff](handoff.md).
