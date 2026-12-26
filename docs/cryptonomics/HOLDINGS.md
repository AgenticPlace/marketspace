# What an iNFT can hold

Yes: an iNFT can hold other assets, including other iNFTs. This is a capability of the contracts already
deployed on Base, read from their source and rehearsed on a fork of Base on 25 December 2026
(`agent/test/run/permagent-holdings.sh`). Nothing in the rehearsal was sent to a real chain.

[Mint an iNFT on the main minter](https://agenticplace.pythai.net/marketspace/main/mint.html).

## How it works

The iNFT itself is a token (ERC-7857, `iNFT_7857` at `0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88`). A token
cannot hold things. What holds things is the iNFT's **account**: every iNFT has one address of its own, a
token-bound account (ERC-6551), worked out from the token's number.

| Contract on Base | Address |
|---|---|
| ERC6551Registry, which makes the accounts | `0x655147068AB83b996183f597c2d68816c6A93E92` |
| iNFTAccount, the code every account runs | `0xa65511eb1e10D994FeE7E4cD4ecA34236709A707` |
| iNFTEvolution, whose `accountOf(tokenId)` gives the address | `0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6` |

- The address exists from the moment the iNFT is minted. Anything can be sent to it at once.
- The account must be **opened** (one transaction, by anyone) before it can send anything out.
- **Whoever holds the iNFT controls its account.** Sell or give the iNFT and everything in its account goes with it.

## What the account can hold

| Asset | Held? | Notes |
|---|---|---|
| ETH | yes | rehearsed |
| ERC-20 tokens | yes | from the contract's source; not rehearsed |
| THOTs | yes | they are ERC-721 tokens; from the source, not rehearsed |
| Other iNFTs | yes | rehearsed, see below |
| Other ERC-721 and ERC-1155 tokens | yes | from the source; not rehearsed |
| Contracts it owns | yes | the account can adopt, deploy, release and renounce contracts; from the source, not rehearsed |
| A `mindx.eth` name | **no** | the name is on Ethereum and the account is on Base: a name sent there is lost. See [the permagent](PERMAGENT.md) |

## iNFTs holding iNFTs

Rehearsed with the three prototypes, all held by bankon.eth:

1. iNFT #2 was sent into the account of iNFT #1. The holder of #2 became #1's account, and #2's own account
   then answered to #1's account.
2. iNFT #3 was sent into the account of iNFT #2. That is three deep: bankon.eth holds #1, #1 holds #2, #2 holds #3.
3. bankon.eth, holding only #1, moved #3 out again by acting through #1's account and then #2's, in one
   transaction (176,947 gas), and then moved #2 out (83,218 gas).

So an agent can own agents, to any depth, and whoever holds the top one controls them all. Giving away the
top iNFT gives away the whole tree.

## Three ways to lose an iNFT for good

All three went through on the fork. None can be undone, and the deployed contracts cannot be changed.

1. **An iNFT inside its own account.** A safe transfer is refused. A plain `transferFrom` is not: the iNFT
   then owns itself and nobody can act for it.
2. **A ring.** #2 into #1's account, then #1 into #2's account. Each now answers only to the other, and no
   wallet controls either. Both transfers were accepted; every attempt to take them back was refused.
   The same holds for a longer ring.
3. **Burning an iNFT whose account is not empty.** The account answers to nobody afterwards, and what it
   holds is stranded. This is stated in the contract; it was not rehearsed.

The rule that avoids all three: **the top of every tree is held by a wallet, and an iNFT is never sent to
an account below itself.**

## What the pages do today

- The agents page shows each prototype's account and whether it is opened.
- No page yet shows what an account holds, or moves anything through one. Putting an iNFT or a THOT into
  an account, and taking it out, is done today with a direct transaction.
- When the pages do offer it, they must refuse the three cases above before anything is signed.
