# AgentSlots: agents below a mindx.eth name

`agent_slots.sol` lets the holder of `yourname.mindx.eth` mint `agent.yourname.mindx.eth`. It is tested on a copy of Ethereum. **It has not been audited and is not deployed.**

| Step | Call | Cost beyond gas | Gas measured |
|---|---|---|---|
| First agent, with its space | `beginWith(label, agent, owner)` | PHIfee | 805,000 |
| Point the name at the space | `setSubregistry` on the mindx.eth registry | none | 48,000 |
| Next agents | `mint(label, agent, owner)` | PHIfee | 499,000 |
| More slots | `paiMint(label, packs, singles, coin)` | price and one PHIfee | 80,000 to 117,000 |
| Remove an agent | `retire(label, agent)` | none; frees the slot | |

**Slots.** Three are included. A pack of 1,000 costs $0.87 and a single slot $0.0011523 (0.11523 cents), in any mix, once and for good. The most a name can have is 100,000; the last pack fills up to that. From 756 singles on, a pack is cheaper.

**PHIfee.** The mindx.eth minter's own `phiFee`, on 600,000 gas for a mint and 100,000 for a purchase, at the block's base fee, always in ETH. Payments are exact: another amount is refused, and nothing is refunded.

**Coins.** USDC, USDT and DAI count as one dollar. ETH is priced by Chainlink's ETH/USD feed, refused when older than two hours. The payee can add a coin (PAI, once it is on Ethereum) or stop one with `setCoin`. A coin that loses its dollar value is still taken at a dollar until the payee stops it.

**Money.** It waits in the contract. `redeem` sends it to the minter's current `payee()` and nowhere else; anyone may call it. There is no owner. The holder of mindx.eth can neither take the money nor name agents. They can change the payee only through the minter's own rules.

**Rights follow the name.** Every call asks the registry who holds the name now. A sold name takes its agents and slots along, a name made sovereign keeps them, and a name removed and minted again starts with none.

**Limits to know**
- The holder of the name can remove any agent below it, whoever holds the agent.
- ENS refuses the standard token transfer for agents, because this contract can remove them. The registry's `unsafeTransfer` works.
- A holder may point the name at a registry of their own. Then this contract's limit does not apply, and the agents minted here stop resolving until it is pointed back.
- An agent ends when the name above it does. `extend` brings its end date up to the name's; anyone may call it.

## Constructor

| Argument | Ethereum |
|---|---|
| minter | `0x6665a32C4E10131dB66f693CDF00fa01191b6666` |
| registryFactory | `0x6B9BCAAd92b05ED24D3e01950048B73E8633053F` |
| registryImpl | `0x3269b830b61b3186Dc6d2f57Cab118E2FBC3E2df` |
| feed | `0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419` |
| dollars | USDC `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`, USDT `0xdAC17F958D2ee523a2206206994597C13D831ec7`, DAI `0x6B175474E89094C44Da98b954EedeAC495271d0F` |

Making it uses about 2.94 million gas. Afterwards, put its address in `registrar.slots` and its block in `registrar.slotsSince` of `deploy/main-pages/registrar/profile.json`: the page opens by itself.

## Tests

    cd ens/contracts && forge test --match-path test/agent_slots.t.sol
    node test/profile/fork.test.mjs <viem-2.58.8.js>      # the page's own calls, on a copy of Ethereum
