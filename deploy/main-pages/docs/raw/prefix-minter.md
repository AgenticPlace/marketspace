# The prefix minter

mindx.eth is the prefix minter: you choose a prefix, and the contract mints prefix.mindx.eth to your wallet. The contract is **SovereignNames**, our own, at [0x6665a32C4E10131dB66f693CDF00fa01191b6666](https://etherscan.io/address/0x6665a32C4E10131dB66f693CDF00fa01191b6666) on Ethereum. [Read its source](src-sovereign-names.html).

It was read on 2026-12-31: open, locked, 4 names minted.

## What one mint does

1. Checks the prefix: 1 to 63 of a to z, 0 to 9 and hyphens, not reserved, not taken.
2. Takes exactly the price, or exactly the service fee for a free name. Any other amount is refused.
3. Registers the name in mindx.eth's own registry, which is ENS's registry code.
4. Makes a resolver for that one name, with your address already in it.
5. Sends the token to your wallet.

Nothing is paid out during a mint. What you paid stays in the contract until it is redeemed to bankon.eth.

## Prices, read from the contract

| Length | Price | Kind |
|---|---|---|
| 1 to 3 | 0.161803398874989484 ETH | sovereign from the mint |
| 4 to 6 | 0.016180339887498948 ETH | sovereign from the mint |
| 7 to 9 | 0.001618033988749894 ETH | sovereign from the mint |
| 10 to 12 | 0.000632 ETH | sovereign from the mint |
| 13 or more | none: gas and the service fee | bound; sovereign for 0.000632 ETH and the service fee |

The contract keeps nine prices (1 to 3, then 4, 5, 6, 7, 8, 9, 10, and 11 or more) and one length from which names are free. The controller can change them for names not yet minted. A name's term is 200 years, and it lives only while mindx.eth itself is registered: see [How long a name lasts](years.md).

**The service fee** is the golden ratio's digits set one decimal place below the gas fee of a mint, counted as 600,000 gas at the block's base fee. `serviceFee` gives the exact amount for the present block.

## Who can do what

| Call | Who | What |
|---|---|---|
| `mint` | anyone | a name with a price, sovereign, for exactly the price; a free name, bound, for exactly the service fee |
| `mintSovereign` | anyone | a free name minted sovereign at once: the sovereign fee and the service fee |
| `makeSovereign` | the owner of a bound name | pays the sovereign fee and the service fee; the right to remove it is destroyed |
| `issue` | the holder of mindx.eth | gives a name away, reserved ones included. Always bound |
| `remove` | the holder of mindx.eth | removes a bound name and reserves its label. No refund |
| `setPrices`, `setFreeFrom`, `setSovereignFee`, `setOpen`, `reserve` | the controller, mindx.eth | prices, the free length, the fee, open or closed, reserved labels |
| `redeem` | the controller or the payee | sends everything held to the payee, bankon.eth |
| `setPayee` | the payee only | who is paid |
| `quote`, `priceOf`, `available`, `isSovereign`, `removable`, `locked`, `serviceFee` | anyone, free | reads |

All of them, with every refusal: [the description kept beside the source](src-sovereign-names.html).

## The parts

| Contract | What it does | Address | Source |
|---|---|---|---|
| SovereignNames | the registrar: mints prefix.mindx.eth, holds the prices, makes a name sovereign | [0x6665a32C4E10131dB66f693CDF00fa01191b6666](https://etherscan.io/address/0x6665a32C4E10131dB66f693CDF00fa01191b6666) | [read it](src-sovereign-names.html) |
| UserRegistry (mindx.eth's) (**not ours**) | ENS's own registry code, holding every name under mindx.eth | [0x66600D1e6a6893C03026A7E232c5a949eE291666](https://etherscan.io/address/0x66600D1e6a6893C03026A7E232c5a949eE291666) | [read it](src-names-registry.html) |
| Keeper | made by SovereignNames; holds the one right to remove a bound name | [0x4ab8eD971A74827B925aF184c9C80Bf01b7B5639](https://etherscan.io/address/0x4ab8eD971A74827B925aF184c9C80Bf01b7B5639) | [read it](src-sovereign-names.html) |
| SignedMint | mints a name on mindx.eth's signature | [0xaD9c610CaFcFff07A34d176Ab9EA4453d93898dF](https://etherscan.io/address/0xaD9c610CaFcFff07A34d176Ab9EA4453d93898dF) | [read it](src-signed-mint.html) |

**The Keeper** holds the one right to remove a bound name, and obeys only the minter. Making a name sovereign registers it again without that right. **SignedMint** mints a name on mindx.eth's signature, for names it has agreed to give.

42 labels are reserved, among them the names of mindX's own agents.

## The launch, as signed

Nine transactions from the mindx.eth wallet on 2026-12-25, after a rehearsal on a private copy of Ethereum at block 26,707,162.

| # | What | Transaction | Can it be undone? |
|---|---|---|---|
| 1 | create mindx.eth's names registry | [0x5075bdf9…a60b](https://etherscan.io/tx/0x5075bdf96923b9062c7908cce3af629612fb01313fecbdbfbad14e2d6baaa60b) | no, harmless alone |
| 2 | place the minter | [0x48778d80…4196](https://etherscan.io/tx/0x48778d80ee1d9832d41a34166940dfc85e16d85d9a0841454ba559cf2d294196) | no, harmless alone |
| 3 | set the nine prices | [0xb8889e50…51c7](https://etherscan.io/tx/0xb8889e5042381f635224fd5c3fe0fc3e4623c757e49c43edf646a00336ed51c7) | yes |
| 4 | name bankon.eth as the payee | [0x7d96eaee…a4d8](https://etherscan.io/tx/0x7d96eaee597674231cf821a75c684b4e7f1f3f949a36db9ad7b851bd9a57a4d8) | no: only bankon.eth can change it now |
| 5 | reserve the labels not for sale | [0x98316e6a…3359](https://etherscan.io/tx/0x98316e6a92aa1ae6ab21b82a40d0b63ea91da504398660379f2c07366ea53359) | yes |
| 6 | tell the registry its name is mindx.eth | [0x09dd5213…a893](https://etherscan.io/tx/0x09dd52139e42700ecde288bea610585e6991b9a21ee266aaff44b2f48369a893) | yes |
| 7 | attach the registry to mindx.eth | [0x30c1b7c9…53ba](https://etherscan.io/tx/0x30c1b7c9e524e0cc2649a7a151ce330f73d077318d1521cba1cc8387c53453ba) | no longer, since step 9 |
| 8 | open minting | [0xe7a252d8…6739](https://etherscan.io/tx/0xe7a252d8366957bbd546c3bb115a1cad54f80cf51d67a97ea5246944b6b36739) | yes; names already minted stay |
| 9 | lock mindx.eth to this registry | [0xb7aad1a3…c259](https://etherscan.io/tx/0xb7aad1a3a4582e3a2ed890eea2840973ac9080b9ef0ef5e4fc8645697ac7c259) | **no**, while mindx.eth stays registered |

## The lock

A sovereign name is only as safe as the registry it sits in. Before step 9, the holder of mindx.eth could have pointed mindx.eth at another registry and left every name behind. Step 9 gave that right up. `locked()` reads true, and no later holder of mindx.eth can undo it.

## Know before you mint

- A sovereign name cannot be made bound again, and no fee is returned.
- A bound name can be removed at the holder's word, with no refund.
- If mindx.eth ever lapsed, every name under it would stop working, sovereign or not. Anyone may pay ENS to renew it.
- Nobody can upgrade the registry, so later ENS fixes to it cannot be applied.
- **No outside audit.**

Use it: [the minter](https://agenticplace.pythai.net/marketspace/main/index.html) · [the registrar's office](https://agenticplace.pythai.net/marketspace/main/registrar.html) · [Mint yourname.mindx.eth](name.md)
