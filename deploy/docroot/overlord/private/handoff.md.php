<?php http_response_code(404); __halt_compiler(); ?>
# The OVERLORD handoff: production contracts awaiting a signature

Written 2026-12-07 01:40 UTC. Document of record for what goes to live chains, in the order it goes. It starts with
ENS. A live deployment is the OVERLORD's signature, never a script's and never an agent's: every script named here
prints by default and sends only with `--send` and a signer the operator supplies.

Machine twins: [`name-registry.json`](name-registry.json) and [`handoff.json`](handoff.json), the step tables below as requests waiting, which the OVERLORD page shows under *Requests waiting* after sign-in (through the server gate, never from the site's files). Artifact: [`artifacts/name-registry/NameRegistry.json`](artifacts/name-registry/NameRegistry.json).

Nothing in this document is deployed. Nothing in it is audited.

## The rail these deployments ride

Every contract here is placed through **Create3d** at `0xa5A2581d564248801cc5e06DbB764c99c170320A`
([`contracts/create3d/README.md`](../contracts/create3d/README.md)). The address of a contract placed through it
depends on the factory, the deploying account and a salt, and on nothing else, so one account and one salt give one
address on every chain where the factory is.

Two earlier projects of this estate proved the rail on live networks, and this handoff follows them:

| | What it proved | Read from the chain 2026-12-07 |
|---|---|---|
| **SCIEN·TIFIC**, the create3d pioneer | One address on several chains | `0x99999923fAb5D50Df0F3b2F89a49d18EC82Bea79` has code on Ethereum, Optimism, Arbitrum One and Base (`name()` = SCIEN, `symbol()` = TIFIC on Ethereum). No code on Polygon |
| **SHAMBA LUV**, which followed it to a live market | Price and value on Ethereum | The LUV token `0x2711111111683B8708cb9a48cBf36a51315F8254` (`name()` = SHAMBA, `symbol()` = LUV) and its launcher `0xBAAc0a44698230661018A9eED48b4e52F14d7523` have code on Ethereum. That it trades and that its liquidity is locked is from the DeltaVerse record (`deploy/OVERLORD_HANDOFF.md` there, read at block 26,513,117); not re-read today |

Both were deployed from bankon.eth's address `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`. The plan below uses the
same account.

## 1. ENS: our own registry for bankon.eth names

**What it is.** [`NameRegistry`](../ens/contracts/src/name_registry.sol): one contract that is the registry (each name
an ERC-721 token), the registrar (anyone mints by paying the price) and the resolver (the name's owner writes its
records). Full description: [`ens/NAME_REGISTRY.md`](../ens/NAME_REGISTRY.md).

**Why our own registry.** The ENS documentation gives three kinds of subname: on Ethereum through the Name Wrapper, on
a layer 2, or offchain, and for a parent that wants its own logic it gives the custom resolver with wildcard
resolution ([Subdomains](https://docs.ens.domains/web/subdomains), [Writing a Resolver](https://docs.ens.domains/resolvers/writing),
[ENSIP-10](https://docs.ens.domains/ensip/10)). The same pages say "New projects should not build on the Name Wrapper".
A wrapped subname of bankon.eth could also be replaced by the wallet holding bankon.eth, because bankon.eth is not
Locked. In our own registry a minted name belongs to its owner and nobody else can move it.

**Where it goes.** One address everywhere: `0x137B60cE0929E119bf8C9ECE6f9Ae131CfE88888`
(deployer `0x10f7…D169`, salt `bankon.names.11wof0o`). The salt was chosen on 2026-12-07 from the candidates the DeltaVerse salt grinder had already ground, and recorded with its chooser as `~/DeltaVerse/deploy/bankon-names-salt.json`: the address opens `888888`. An 8 on its side is the sign for forever: the number stands for the eternal registry of bankon.eth names (the operator's choice). The chooser found it free on every chain it checks. Read 2026-12-07 01:26 UTC:

| Chain | Create3d there | Registry there | Role |
|---|---|---|---|
| Ethereum (1) | yes | no | Canonical. The only chain where ENS resolves the names. The public sale opens here |
| Optimism (10), Polygon (137), Arbitrum One (42161), Base (8453) | yes | no | A local copy each. Owner grants only, until a cross-chain rule exists (see "Open decisions") |
| Base Sepolia (84532), Hedera testnet (296) | yes | no | Testnets: deploy here first |
| BNB Smart Chain (56), Avalanche (43114), Sepolia (11155111) | **no** | no | Place the Create3d factory first |

It is compiled for the "paris" EVM and its code was scanned for newer opcodes (none), so it does not need a recent
fork of the EVM. Runtime code 16,480 bytes (limit 24,576).

### ENSv2 is live, and what that means here (docs read again 2026-12-07)
The deployments page now says ENSv2 is live on Ethereum mainnet and is the default; the ENSv1 contracts only back names
that have not migrated. bankon.eth has not migrated: the live Universal Resolver finds `ENSV1Resolver`
(`0x394D…c398`) for it, which falls back to the ENSv1 registry. So the `setResolver` on the Name Wrapper below is still
the step that makes names resolve, and the rehearsal ran against that live Universal Resolver.

There are now two routes to `label.bankon.eth`, and they are a choice:

| | (a) NameRegistry, this section | (b) the ENSv2 way: migrate, UserRegistry, a registrar |
|---|---|---|
| Needs bankon.eth migrated to ENSv2 | No | Yes, first (`UnlockedMigrationController`; the old resolver is cleared) |
| The name is | a token in our own contract | a token in bankon.eth's own ENS registry |
| Listed as an ENS name in the ENS app and wallets | No | Yes |
| Expiry | none | a term set at mint (100 years on the test copy) |
| Can the holder of bankon.eth take a name back | No, by construction | Only if it keeps root roles on the registry; emancipation gives them up |
| State | built, 135 fork checks, not deployed | **live on Sepolia** for the test copy of bankon.eth: `AgentNames` `0x0410b4d0b73a54d0e6679d43e6aba68ea8fd43cc`, first name `agent-8004.bankon.eth`; the Names page mints through it. Not rehearsed on a mainnet fork |

Route (a) survives a later migration: the names stay in our contract and bankon.eth's v2 resolver is set to it.

### What was rehearsed
[`ens/test/rehearse-name-registry.sh`](../ens/test/rehearse-name-registry.sh), 135 checks, 0 failing, on local forks of
Ethereum and Base ([log](../ens/test/logs/2026-12-07/rehearse-name-registry.log)). With the real bankon.eth, the real
Name Wrapper and the real Universal Resolver:

- deployed through Create3d from bankon.eth's address, at the predicted address; another account using the same salt lands elsewhere;
- before the owner acts nothing works; after set-up a buyer mints with one payment and the payee receives exactly the price;
- the owner of the contract and the wallet holding bankon.eth are both refused when they try to move or edit a minted name;
- after one `setResolver` on the Name Wrapper, the Universal Resolver resolves `alice1.bankon.eth` and its text record, a name minted afterwards resolves with no further step, and `bankon.eth` itself still resolves to `0x10f7…D169` with its avatar record;
- the undo (`setResolver` back) restores the old state; the tokens stay in the registry;
- a copy priced in a token; the same address on the Base fork with different constructor arguments.

- a holder sets `alice1.bankon.eth` as its reverse record on ENS's own L1 Reverse Registrar, and the Universal Resolver gives it back as that address's primary name;
- the default address (ENSIP-19): once a holder sets one, every EVM chain with no address of its own answers with it; a coin that is not an EVM chain does not.

Gas on the fork: 3,742,098 to deploy, 156,750 for a mint paid in ETH, 37,659 for the `setResolver`.

Not rehearsed: a real wallet and signature, mainnet itself, Hedera's gas rules, the Names page against this contract
(it uses the same two calls as NameMint, `quote(string)` `0x088f0dc2` and `mint(string,address)` `0x1c351a9d`).

### The steps, and what each costs that cannot be taken back

`ens/scripts/deploy-name-registry.sh` prints every call below with its data for the chain it is pointed at.

| # | Who signs | What | Can it be undone |
|---|---|---|---|
| 0 | anyone | **Done 2026-12-07.** bankon.eth renewed by its own address for three years: registration now ends 2030-01-20 ([tx](https://etherscan.io/tx/0x8dfb99f61884288eff79d35fcafceafd3aeba0d355ba24f67a976f67aaeb4f11), block 26,576,391; `nameExpires` read back as 1895097983). The names resolve in ENS only while it lives ([HANDOFF_BANKON.md](../ens/HANDOFF_BANKON.md) step 1) | n/a |
| 1 | `0x10f7…D169` | Deploy on a testnet first (Base Sepolia or Hedera testnet), run steps 2 to 4 there, mint one name | The testnet copy stays; harmless |
| 2 | `0x10f7…D169` | Deploy on Ethereum: `Create3d.deploy(salt, code)` | **No.** The salt is spent on that chain. A mistake means a new salt and a different address there |
| 3 | owner (`0x10f7…D169`) | `setPrices`, `setPayee`, `reserve`, `setParentResolver(0x231b…8E63)` | Yes, each with the same call |
| 4 | owner | `setOpen(true)` | Yes: `setOpen(false)`. Names already minted stay with their owners, permanently |
| 5 | `0x5416…2A99`, the wallet where the wrapped name sits | `setResolver(bankon.eth, registry)` on the Name Wrapper. From this moment ENS resolves the names | Yes: `setResolver` back to `0x231b…8E63` |
| 6 | operator | Put the address in `www/name-mint.json`, upload it, mint one name from the Names page, read it back | Yes |
| 7 | `0x10f7…D169` | Other chains, one at a time, same script with `RPC=` | No per chain, as step 2 |

bankon.eth's address `0x10f7…D169` cannot sign step 5 today: the Name Wrapper answers only to the wallet that holds
the token, `0x5416…2A99`. Moving the name to `0x10f7…D169` first (a `safeTransferFrom` on the Name Wrapper, reversible)
would let one wallet sign everything.

### What a buyer gets, stated plainly
- A token in our registry for `label.bankon.eth`, theirs to keep, transfer and edit. It does not expire.
- It resolves in ENS on Ethereum while bankon.eth points at the registry. The wallet holding bankon.eth can point it elsewhere; that would stop ENS resolution, not ownership.
- It is not a Name Wrapper token, so it will not be listed as an ENS name in the ENS app or in wallets that list ENS names by token. Addresses and records resolve everywhere ENS resolution is used.
- An ENS primary name on Ethereum works: the holder sets the reverse record on ENS's Reverse Registrar and ENS checks it against the name's address (rehearsed). On a layer 2 it needs the name to have an address for that chain, or a default address; that lookup could not be rehearsed on a fork. The registry's own `setPrimary` and `nameOf` are separate and ENS clients do not read them.
- A new name has an Ethereum address only (its owner). One call, `setAddr(node, 0x80000000, address)`, gives it the same address on every EVM chain (ENSIP-19). It is not set at mint, because an owner that is a contract may not exist on other chains.

### Open decisions for the OVERLORD
1. **Prices and currency (operator, 2026-12-07: collect in ETH, or the chain's own coin, not in USDC).** Names are priced in dollars with the name desk's table and paid for in the chain's coin through a rate contract: `CoinRate` on Ethereum (Chainlink ETH / USD), `HbarRate` on Hedera (the network's own rate). The script prints two extra steps for it, 0b (place the rate contract through Create3d) and 0c (`setRate`), before the prices; the deploy page has the same step. **Still to choose:** dollars or bitcoin as the pricing unit on Ethereum. Both are rehearsed; dollars is the default, and bitcoin pricing uses the BTC / ETH feed with prices in sats (`deploy/name-registry.json`, "alternative"). It can be changed after deployment with `setRate` and `setPrices`. What cannot be changed after deployment: coin or token as the means of payment.
2. **Sales off Ethereum.** The copies do not know each other: the same label could be bought on two chains by two people, and ENS would show only the Ethereum one. Recommended: open the public sale on Ethereum only; on other chains the owner grants names that mirror Ethereum. A trust-minimised bridge of names to a layer 2 (CCIP Read, [docs](https://docs.ens.domains/resolvers/ccip-read)) is not built.
3. **NameMint.** The Name Wrapper route ([`ens/NAME_MINT.md`](../ens/NAME_MINT.md)) stays written and rehearsed but should not be deployed beside this: two sources of names under one parent would conflict.
4. **The one existing subname** of bankon.eth (created 2024, HANDOFF_BANKON.md section 1) has its own entry in the ENS registry and keeps resolving as it does now.
5. **ENSv2.** If bankon.eth moves to ENSv2 later, its resolver is set again there to this registry. The names stay, because they live in our contract and not in the Name Wrapper.
6. **Editing bankon.eth's own records after step 5.** The ENS app will address the registry, which does not store the parent's records. They are edited on the old resolver directly. Not rehearsed.

7. **Giving up ownership.** `renounceOwnership()` freezes prices, payee, reserved labels and the open state for good, and ends grants. Names are unaffected. One way; not needed to go live.

### Checked against the earlier specifications (2026-12-07)
- **Control:** a name can be moved or edited only by its owner or an account it approved. The registry's owner and the wallet where bankon.eth sits are both refused (rehearsed). This is what the desk promises a paid name: transferable, edited only by its owner, no renewal fee.
- **Label rule:** a-z, 0-9 and hyphen, 1 to 63 characters, no hyphen first or last, and now no two hyphens as the third and fourth characters (ENSIP-15: ENS clients refuse such a label, so it could be sold but never resolved).
- **Records in one transaction:** `multicall` added, so an agent's ENSIP-25 and ENSIP-26 records are written in one wallet step, as on the Sepolia names.
- **Payment:** priced in dollars, collected in the chain's coin, excess returned in the same transaction; a stale rate stops sales and is never used (rehearsed with the real feeds on the fork, and Hedera's rate read live on testnet).
- **Reserved labels:** the default list is now the desk's (`agent/market.json`) plus ens, eth, support, help, security and official: 37 labels.
- **Not in this contract, by design:** soulbound names (the earlier Name Wrapper plan needed bankon.eth Locked, which is one way), the free tier (a separate contract, `FreeNames`), request-and-accept (the escrow on Base; an accepted request can be honoured here with `grant`), names beneath a name.

## 2. Next, not prepared here
The bridge (Drawbridge, Troll, Treasury, PAI), the iNFT suite and THOT have their own handoffs
([`contracts/inft4/OVERLORD_HANDOFF.md`](../contracts/inft4/OVERLORD_HANDOFF.md), [`bridge/drawbridge`](../bridge/drawbridge/README.md)).
They join this document as each is made ready for a live chain.
