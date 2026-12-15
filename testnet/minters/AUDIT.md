# The testnet deployment, audited for going live

Read on 2026-12-15 from the chains and from this repository. This is a review of what is deployed and what it does.
It is **not an independent audit**: item B-1 in [`contracts/inft4/audit.json`](../../contracts/inft4/audit.json) stays
open until one is done.

## 1. Every testnet address has code

All 50 addresses in [`testnet/proof.json`](../proof.json) return code: Hedera testnet (296), Sepolia, Base Sepolia,
Unichain Sepolia. Nothing listed there is a dead address.

## 2. The deployed bytes are the repo's source

| Contract (Hedera testnet) | Address | Sourcify | Runtime bytecode vs a fresh `forge build` |
|---|---|---|---|
| iNFT_7857 | `0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953` | verified; verified source equals `contracts/inft4/src` | equal |
| THOT_v1 | `0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6` | verified; verified source equals the repo | equal |
| iNFTAccount | (testnet/proof.json) | verified, exact match | equal |
| dNFTEvolution | `0xE261103BF53a5e7A8c35546D4Ae797a515ba93b9` | **not submitted** | equal, metadata hash included |
| iNFTEvolution | `0xe740A0f4869032096d2A7F11a6F5C7495b74bA27` | **not submitted** | equal, metadata hash included |
| iNFTAttributes | `0xA8407fD779f9C288EE4c6c9A67ef936983Dd4585` | **not submitted** | equal, metadata hash included |

Equal metadata hashes mean the source files are the same byte for byte, so the three unsubmitted contracts can be
verified on Sourcify from this repo. Submitting is a public act and waits for the operator.

## 3. What the chain says about them

- **iNFT_7857:** name "mindX iNFT-7857", symbol MINFT, not paused. Answers ERC-721, ERC-721 metadata, ERC-2981 and
  `0x49064906` (ERC-4906). bankon.eth holds `DEFAULT_ADMIN_ROLE` and `MINTER_ROLE`. Oracle
  `0x0AC1E4f98c1B61b5fD42ad5636975582164E3cf1`.
- **THOT_v1:** ERC-721 and metadata, no ERC-2981. bankon.eth holds `DEFAULT_ADMIN_ROLE` and `PILLAR_ROLE`.
- **dNFTEvolution:** "iNFT Evolution" (dEVO). ERC-721 and metadata, no ERC-2981.
- **iNFTEvolution:** `thot()` points at THOT_v1 `0xD29e…9Aa6`.

## 4. Can iNFT and THOT be traded as commodities?

Tested in [`contracts/inft4/test/CommodityTrade.t.sol`](../../contracts/inft4/test/CommodityTrade.t.sol) (7 passed).
Each test sells the way an ordinary ERC-721 marketplace does: the holder approves the venue with
`setApprovalForAll`, and the venue moves the token with `safeTransferFrom`.

| Token | On a marketplace | Why |
|---|---|---|
| **iNFT, open, unbound, no enforced royalty** (`mintOpenAgent`) | **yes** | an open token is exempt from the sealed-key gate; ERC-2981 pays 5% to the receiver set at deploy |
| iNFT, sealed (`mintAgent`) | no | reverts `TransferRequiresSealedKey`; it moves only by `transferWithSealedKey` with an oracle signature, so the key moves with it |
| iNFT with an enforced royalty | only on a venue that calls `payRoyalty` first | an ordinary transfer reverts `RoyaltyUnpaid`; `royaltyInfo` answers 0 because the token collects its own royalty (credited, then withdrawn by the receiver); it is due again before the next move |
| iNFT, soulbound (`bind`) | never | reverts `Soulbound`; binding is one-way |
| **THOT_v1** | **yes** | plain ERC-721; but no ERC-2981 (no creator royalty) and an empty `tokenURI` (a venue shows nothing) |
| dNFTEvolution | never, by design | reverts `Bound`; it lives in the iNFT's own account and changes hands when the iNFT does |

**So the commodity is the open, unbound iNFT**, and THOT_v1 trades but looks empty on a venue. Risks a buyer carries
today, found in the source review:

- a listing is not escrow: the seller can rewrite `tokenURI` (shown in the test), evolve the agent, or clone it
  before the fill;
- the seller can empty the iNFT's token-bound account before the sale, and approvals granted from that account
  survive it;
- the admin can pause, change the oracle, swap the commitment registry and change the default royalty. The
  contracts are not upgradeable;
- a pillar can commit a THOT naming any author (item C8).

## 5. One wiring problem for mainnet

`iNFTEvolution` reads `rootOf()` from the THOT it is given, and only THOT_v2 has `rootOf`. The mainnet plan (v4.4.0)
deploys THOT_v1 and wires Evolution to it (`contracts/inft4/script/DeployINFT4.s.sol`), so recording an evolution that cites a THOT
would revert. [`deploy/OVERLORD_HANDOFF.md`](../../deploy/OVERLORD_HANDOFF.md) already lists this as an open decision.
The addresses cannot be re-pointed after the deploy.

## 6. The Sepolia names

ENS redeployed its Sepolia contracts (ETHRegistry now `0x8883ad83d864b980e4e59616064435a3e4e13da0`). agenticplace.eth
and the test bankon.eth live only on the old ETHRegistry and no longer resolve. Their registrars still have code; the
names are kept here for reference only. Mainnet ENSv2 is unchanged.

## 7. Decisions for the operator before mainnet

1. **THOT for iNFTEvolution:** ship THOT_v2 (has `rootOf`) or hold Evolution, dNFT and Attributes back. It cannot be
   changed after the deploy.
2. **Marketplace stock:** mint iNFTs meant for sale as open, unbound, with a `tokenURI`. Sealed, enforced-royalty and
   bound tokens do not trade on ordinary venues.
3. **B-3, transferable or soulbound by default:** decide per collection.
4. **THOT metadata:** give THOTs a `tokenURI` and ERC-2981 (THOT_v2 or a wrapper), or accept that they show empty.
5. **Admin keys:** a multisig and a timelock for the admin roles before value sits in the contracts.
6. **Sourcify:** submit dNFTEvolution, iNFTEvolution and iNFTAttributes (public; needs an OK).
7. **The independent audit (B-1).**

Nothing in this review sent a transaction or changed a contract.
