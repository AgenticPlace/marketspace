# NameMint: yourname.bankon.eth, minted from the Names page

Written 2026-12-06. **Not deployed. Not audited.** Rehearsed on a local copy of Ethereum mainnet only.

A visitor types a name on the [Names page](../www/names.html), sees the price read from the contract, and mints it with one payment from their own wallet on Ethereum. No server takes part and nobody has to accept the request. The name is a subname of the real `bankon.eth` in the ENSv1 Name Wrapper.

Read [HANDOFF_BANKON.md](HANDOFF_BANKON.md) first: it gives the state of `bankon.eth` on chain and what the official ENS documentation says about issuing subnames.

## What the contract does
Source: [`contracts/src/name_mint.sol`](contracts/src/name_mint.sol). It imports nothing.

| | |
|---|---|
| Who can mint | Anyone, by paying the price. `mint(label, owner)` |
| Price | By the label's length, nine tiers: 1 to 3 characters, 4, 5, 6, 7, 8, 9, 10, and 11 or more. A tier with no price cannot be minted |
| Paid in | ETH, or one ERC-20 fixed at deployment (USDC, for example). The payment must equal the price exactly |
| Where the money goes | Straight to the payee in the same transaction. The contract keeps nothing |
| Who controls it | Whoever holds `bankon.eth` in the Name Wrapper, today `0x5416…2A99`. That wallet sets prices, the payee and reserved labels, and opens or closes minting. There is no owner variable and nothing to upgrade |
| What it can touch | Only new subnames of `bankon.eth`. It cannot transfer, unwrap, renew or change `bankon.eth`, burn a fuse, or overwrite a name that exists |
| How it is stopped | `setOpen(false)`, or revoke the approval on the Name Wrapper. Names already minted stay |

## Two addresses, not one
Read from Ethereum on 2026-12-06 (`ownerOf` on the Name Wrapper; `cast resolve-name`):
- `bankon.eth` **resolves to** `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`. That is bankon.eth's public address, and its primary name is `bankon.eth`.
- The wrapped name, the token itself, **sits in** wallet `0x54165AdA93FA752cfec95F3f3bAE2676D3752A99`. That wallet is not bankon.eth's address. It is only where the token is kept.

The Name Wrapper takes orders about a name from the wallet that holds its token, so today the setup calls must be signed by `0x5416…2A99`. If bankon.eth's own address should control the mint, move the name to it first (`safeTransferFrom` on the Name Wrapper, signed by `0x5416…2A99`; it can be moved back). The contract follows the token: whoever holds it is in control, with nothing to redeploy.

## What a buyer gets, stated plainly
- A Name Wrapper token for `label.bankon.eth`, with its address record set to the owner, on the resolver `bankon.eth` already uses.
- **No fuses.** `bankon.eth` is not Locked, so the Name Wrapper does not let any name under it be made independent. The holder of `bankon.eth` can replace or remove a minted name. A buyer is trusting the holder.
- The name lasts while `bankon.eth` is registered. Its registration ends 2027-01-20 unless renewed.
- If `bankon.eth` later moves to ENSv2, names minted here do not move with it. They would have to be issued again there (HANDOFF_BANKON.md, section 3).

## Rehearsed
[`test/rehearse-name-mint.sh`](test/rehearse-name-mint.sh): 66 checks pass on a fork of mainnet with the real `bankon.eth` and its real holder impersonated ([log](test/logs/2026-12-06/rehearse-name-mint.log)).
- Before the holder acts nothing works: outsiders and the deployer cannot set anything, and nobody can mint.
- After the holder sets it up and approves it, a buyer mints with ETH. The buyer holds the name, it resolves through the resolver and through the Universal Resolver, and the payee received exactly the price.
- Refused: a taken name, a reserved label, a bad label, the wrong amount in either direction, the zero address, an owner contract that cannot receive the name. No refusal moved money.
- The holder releases a label, closes, reopens and revokes; each takes effect.
- A second copy paid in USDC: no allowance means no mint; with an allowance of the exact price it mints and the payee receives it.
- Gas on the fork: 1,448,617 to deploy; about 291,000 for a mint paid in ETH; about 308,000 paid in USDC.

The page was also run against that fork in a headless browser with a stand-in wallet: it showed free, reserved and invalid labels in words, sent one `mint` with the exact value, and the fork then held the name for the buyer.

Not rehearsed: a real wallet extension, a real signature, mainnet itself.

## Going live
1. **Renew `bankon.eth` first** (HANDOFF_BANKON.md step 1).
2. **Deploy.** Any funded wallet: `ens/scripts/deploy-name-mint.sh` prints everything and sends nothing; add `--send --ledger` (or `--account <keystore>`) to deploy. `TOKEN=<address>` makes a copy paid in that token instead of ETH.
3. **The holder signs five calls**, which the script prints with their data: prices, payee, reserved labels, the approval on the Name Wrapper, open.
   - The approval is `setApprovalForAll`. It covers every wrapped name that wallet holds, which is why the contract is written to touch only `bankon.eth`. Revoke it with the same call and `false`.
   - The default prices in the script are placeholders in ETH. Set your own with `PRICES=[…]`.
   - The default reserved list is short. The desk's longer list is in `agent/market.json`.
4. **Tell the page.** Put the contract's address in [`www/name-mint.json`](../www/name-mint.json) (and the token, symbol and decimals if it is not ETH) and upload that one file. The panel on the Names page changes from "not open yet" to the live price and a Mint button.
5. **Mint one name yourself** and read it back before telling anyone.

## Why Ethereum and not Base
The name lives in the Name Wrapper on Ethereum, so the transaction that creates it must be on Ethereum. Paying on Base would need someone to carry the payment across and register the name: that is the request-and-accept desk that already exists on Base Sepolia ([NAME_DESK.md](NAME_DESK.md)). The two can run side by side.
