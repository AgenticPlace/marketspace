# NameRegistry: our own registry for bankon.eth names

Written 2026-12-07. **Not deployed. Not audited.** Rehearsed on local forks of Ethereum and Base only. The steps to
go live, and who signs each, are in [`deploy/OVERLORD_HANDOFF.md`](../deploy/OVERLORD_HANDOFF.md).

Source: [`contracts/src/name_registry.sol`](contracts/src/name_registry.sol). It imports nothing and cannot be upgraded.

## One contract, three jobs

| Job | What it does |
|---|---|
| Registry | Every name is an ERC-721 token (token id = the name's ENS node). Only its owner, or an account its owner approved, can move it or edit its records. The owner of the contract cannot, and neither can the wallet holding bankon.eth |
| Registrar | `mint(label, owner)` with the exact price: anyone, one transaction, the payment goes straight to the payee. `quote(label)` tells a page everything about a label in one read. `grant(label, to)` lets the contract's owner give a name out unpaid, reserved labels included |
| Resolver | `setAddr`, `setAddr(node, coinType, bytes)` for other chains, `setText`, `setContenthash`. `resolve(name, data)` answers ENS clients for every name under the parent (ENSIP-10) |

Prices are by the label's length, nine tiers, in the chain's coin or in one ERC-20 fixed at deployment. Labels are 1 to
63 characters of a-z, 0-9 and hyphen, with no hyphen first or last.

## Who controls what
| | The name's owner | The registry's owner (bankon.eth's address) | The wallet where bankon.eth sits |
|---|---|---|---|
| Move the name, edit its records, choose it as a primary name | Yes, or an account it approved | No | No |
| Take a name back, replace it, or mint a taken label again | No | No | No |
| Prices, payee, reserved labels, open or close minting, grant an unpaid name | No | Yes | No |
| Give the registry's ownership up for good (`renounceOwnership`) | No | Yes, one way | No |
| Decide whether ENS resolves the names (bankon.eth's resolver) | No | No | Yes: one call, undone the same way |

- A name has no expiry and no renewal fee, as the name desk promises ([NAME_DESK.md](NAME_DESK.md)). ENS resolves it for as long as bankon.eth is registered and points at the registry.
- Only direct names are minted (`alice.bankon.eth`). A name beneath one (`x.alice.bankon.eth`) does not exist here and resolves to nothing.
- `multicall` lets an owner write several records in one transaction, for example the agent records of ENSIP-25 and ENSIP-26. If one entry fails, none is kept.
- A label with two hyphens as its third and fourth characters is refused: ENS clients normalise names (ENSIP-15) and reject that pair, so such a name could never be looked up.

## Defaults, from the earlier specifications
[`deploy/name-registry.json`](../deploy/name-registry.json) holds them; the deploy script and the deploy page read that file.
- **Priced in dollars, paid in the chain's own coin.** The desk's table (100, 50, 20, 10, 5, 4, 3, 2 and 1 for 1 to 3 characters up to 11 or more) is kept in dollars. The buyer pays in ETH on Ethereum and in HBAR on Hedera, at the rate of the moment, and the payee receives that coin directly. No token is used, so nothing depends on USDC or its issuer.
- **The rate comes from a small separate contract** that the registry asks (`rate`, set with `setRate`):

  | Chain | Rate contract | Reads | Refuses |
  |---|---|---|---|
  | Ethereum | [`CoinRate`](contracts/src/coin_rate.sol) | the Chainlink "ETH / USD" feed | an answer older than 3 hours |
  | Ethereum, priced in bitcoin instead | `CoinRate` | the Chainlink "BTC / ETH" feed, prices kept in sats | an answer older than 26 hours |
  | Hedera | [`HbarRate`](contracts/src/hbar_rate.sol) | Hedera's own exchange rate (system contract `0x168`) | no answer |

  A rate contract has no owner and cannot be changed; to use another source the registry's owner points at another one. With no rate set the prices are plain amounts of the coin. While a feed has no fresh answer nothing can be bought: a stale price is never used.
- **The buyer sends the price or a little more.** Exactly the price goes to the payee and the rest returns in the same transaction, so a rate that moved between the quote and the transaction does not fail the mint. The Names page sends 2% over the quote.
- **The trust this takes on:** whoever runs the feed can move the price of new names (never a minted name). On Ethereum that is Chainlink's feed; on Hedera the network's governing council. The owner can fall back to plain coin prices at any time.
- **Fixed for good at deployment:** whether a copy is paid in the coin or in one ERC-20. Everything else about price can be changed by the owner.
- **PAI.** There is no PAI on Ethereum. On Hedera a copy could be paid in hbarPAI instead of HBAR (`TOKEN=` at deployment); that is not rehearsed, the payee's account would have to be associated with the token first, and hbarPAI rests on the bridge, whose internal audit says an independent audit is still needed before a live network ([bridge audit](../bridge/drawbridge/AUDIT.md)). HBAR is the default until then.
- **Holding bitcoin.** The registry pays ETH or HBAR to the payee. Turning any of it into bitcoin is the payee's own step; the contract holds nothing and swaps nothing.
- **Reserved labels:** the desk's list in `agent/market.json`, plus ens, eth, support, help, security and official. The owner may still grant a reserved label.
- **Owner and payee:** bankon.eth's address, `0x10f7…D169`.

## How ENS comes to resolve the names
On Ethereum the wallet holding bankon.eth sets the registry as bankon.eth's resolver: one `setResolver` call on the
Name Wrapper, undone by the same call. ENS clients look for the resolver of `alice.bankon.eth`, find none, walk up to
`bankon.eth`, find the registry, and ask it through `resolve`. This is wildcard resolution, the route the ENS
documentation gives for a parent with its own logic.

Questions about `bankon.eth` itself are passed on to `parentResolver`, the resolver bankon.eth uses today, so its
address and records keep answering.

## Every EVM chain, one address
The registry needs nothing from the chain: no ENS registry and no Name Wrapper. Through the Create3d factory, from one
account with one salt, it sits at `0x137B60cE0929E119bf8C9ECE6f9Ae131CfE88888` on every chain where the factory is,
whatever its constructor arguments (the price currency may differ by chain). It is compiled for the "paris" EVM:
`FOUNDRY_PROFILE=allchain forge build` in `contracts/`.

ENS resolves from Ethereum only. A copy on another chain is a name layer for that chain: `ownerOf`, `addr`, `text` and
`nameOf(address)` read there directly. The copies do not know each other.

## Beside NameMint
[NameMint](NAME_MINT.md) creates Name Wrapper subnames. Its names can be replaced by the wallet holding bankon.eth
(bankon.eth is not Locked), exist on Ethereum only, and would be stranded by a move to ENSv2. NameRegistry has none of
the three limits. Its names are not Name Wrapper tokens, so the ENS app does not list them. Deploy one of the two,
not both. The Names page works with either: both answer `quote(string)` and `mint(string,address)`.

## Rehearsed
[`test/rehearse-name-registry.sh`](test/rehearse-name-registry.sh): 135 checks, 0 failing
([log](test/logs/2026-12-07/rehearse-name-registry.log)). What they cover, the gas figures and what was not rehearsed
are listed in the handoff.

## Documentation read
From the local mirror of docs.ens.domains (fetched 2026-12-02): [Subdomains](https://docs.ens.domains/web/subdomains),
[Issuing Subnames in ENSv2](https://docs.ens.domains/ensv2/subnames), [Creating a Subname Registrar](https://docs.ens.domains/wrapper/creating-subname-registrar),
[Writing a Resolver](https://docs.ens.domains/resolvers/writing), [Offchain / L2 Resolvers](https://docs.ens.domains/resolvers/ccip-read),
[The Registry](https://docs.ens.domains/registry/ens), [Registry Hierarchy](https://docs.ens.domains/ensv2/registry-hierarchy),
[ENSIP-10](https://docs.ens.domains/ensip/10). Read again 2026-12-07, with [Primary Names](https://docs.ens.domains/web/reverse), [ENSIP-19](https://docs.ens.domains/ensip/19), [ENSIP-22](https://docs.ens.domains/ensip/22), [ENSIP-23](https://docs.ens.domains/ensip/23), [Migration](https://docs.ens.domains/ensv2/migration) and [Deployments](https://docs.ens.domains/learn/deployments): the default-address rule of ENSIP-19 was added to the address reads, and ENS primary names were found to work and rehearsed. The full list is in [`docs/reference/REFERENCES.md`](../docs/reference/REFERENCES.md).
