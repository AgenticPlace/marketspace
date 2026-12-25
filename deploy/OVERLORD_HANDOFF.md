# The OVERLORD handoff: production contracts awaiting a signature

Written 2026-12-07 01:40 UTC. Document of record for what goes to live chains, in the order it goes. Start with
section 0. A live deployment is the OVERLORD's signature, never a script's and never an agent's: every script named here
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

## 0. The mainnet launch: check, deploy, open

Written 2026-12-15 UTC. One page walks every launch below in three buttons:
<https://agenticplace.pythai.net/overlord/?tool=launch> (live since 2026-12-15, bankon.eth only), or on your own machine `python3 deploy/local.py` and `http://127.0.0.1:8790/overlord/launch.html`.

| Button | What it does |
|---|---|
| **1 Check** | Signs nothing. Proves every byte, salt and address, the factory, the signer, the balance and the gas price |
| **2 Deploy** | Locked until Check passes and you have ticked each line you accept. One wallet confirmation per transaction. It stops at the first refusal and goes on from what the chain shows, also after a closed tab. It never opens public minting |
| **3 Open** | Locked until the chain shows everything in place and the sources are published. One transaction |

| Order | Launch | Chain | Signer | Deploy + open | Cost, about (live gas price, 2026-12-15 23:47 UTC for the suite) | Signer holds |
|---|---|---|---|---|---|---|
| 1 | iNFT, dNFT, THOT, Agency (section 3) | Base | bankon.eth | 15 + 1 | 0.00017 ETH | 0.0213 ETH |
| 2 | `yourname.mindx.eth` | Ethereum | the mindx.eth wallet alone: the 666 wallet, `0x66604f48ef245f60C5E0cF8f94446cd6832f0666`. mindx.eth was transferred to it from `0x92d7795EF1e654543b15a3945ABe9a6B620b4871` on 2026-12-25 (block 26707041) | **Done 2026-12-25**: all nine steps, blocks 26707290 to 26707383; open and locked. The nine transactions are in `deploy/mindx-names.json` under `receipts` | 0.0117 ETH paid (gas near 2 gwei; the estimate was 0.0004 ETH at 0.075 gwei) | 0.0093 ETH on 2026-12-25, after the nine steps and one redeem call |
| 3 | BANKON PYTHAI (section 4) | Ethereum | bankon.eth | 1 | 0.0002 ETH | 0.0360 ETH |
| 4 | MASTERMIND, MIND (section 5) | Ethereum | bankon.eth | 1 | 0.0002 ETH | 0.0360 ETH |
| 5 | iNFT, dNFT, THOT, Agency | Ethereum | bankon.eth | 15 + 1 | 0.0040 ETH | 0.0360 ETH |
| 6 | iNFT, dNFT, THOT, Agency | 0G Aristotle | bankon.eth | 16 + 1 | 0.11 0G | 224.27 0G |
| 7 | iNFT, dNFT, THOT, Agency | Hedera | bankon.eth | 16 + 1 | 51 HBAR | 488.58 HBAR |

**Ethereum's gas price ran from 0.04 to 17 gwei in the week to 2026-12-15.** The suite would have cost 0.47 ETH at the top of
that. What bankon.eth holds covers it up to about 1.3 gwei. Check shows the price before you sign.

**For each launch, in order**

1. Press Check, read what it says, tick what you accept, press Deploy. Save the deployment record, as data and as
   text. The page fills it as you sign, from the chain: each address, hash, block, time, cost, and whether the source is
   published. If a browser loses the hashes, load the saved file or paste a hash: it is taken only if the chain confirms it.
2. Publish the sources: `python3 deploy/verify_sources.py suite:8453` (or `names:1`, `token:1`, `mind:1`, `suite:1`,
   `suite:16661`, `suite:295`). It sends them to Sourcify, which covers all four chains and needs no key. That makes
   the source public for good.
3. Press Open.
4. For a suite, write the record: `python3 contracts/inft4/script/receipt.py <chainId> --page <the saved record>`. It
   looks up each transaction and refuses one that is not the rehearsed call.
5. Buy one small agency from an ordinary wallet, then wire the site: `python3 deploy/wire_site.py inft <chainId>`,
   then `python3 deploy/publish_mindx.py`, which moves the names page's agent steps to Base once Base is wired.

**Know before signing**

- **Names are signed by the mindx.eth wallet alone.** It deploys the minter, runs it (prices, fee, payee, reserved labels,
  open and closed) and receives what it earns. bankon.eth has no part in it, so the mindx.eth key can be used by a program without
  touching bankon.eth. Stay signed in to these pages as bankon.eth, and connect the mindx.eth wallet for this launch.
  Nobody has a right over all names to remove, redirect or upgrade them.
- **mindx.eth mints first.** After transaction 7, sign in on the [mindX names page](https://agenticplace.pythai.net/marketspace/mindx.html)
  with the mindx.eth wallet and mint a name there. It costs gas only and works while public minting is closed. Clients
  ask for a name on the same page; mindx.eth confirms and mints it to them. Open stays locked until the chain shows a
  name minted by mindx.eth.
- **Ordinary and sovereign names.** The holder of mindx.eth can remove an ordinary name, and nothing more. Its owner can
  pay the φ fee, 0.001618033988749894 ETH, and that right is destroyed for good. mindx.eth can change
  the fee later. A name made before the lock can be made sovereign after it. What it does: [`sovereign_names.md`](../ens/contracts/src/sovereign_names.md).
- **The minter can own other contracts,** so features can be added beside it. Nothing to sign for that at launch. Guide:
  [How a contract can own another contract](../docs/reference/CONTRACT_OWNERSHIP.md).
- **The lock is transaction 9, after Open, signed by the mindx.eth wallet, and it cannot be undone.** While mindx.eth
  stays registered it can never be given another names registry, by a later owner either. Nothing sovereign is sold
  before it. Names sell normally without it, so there is time to see the minter work first.
- **The names addresses changed on 2026-12-16**, because they follow from the account that deploys, now mindx.eth: registry
  `0xD5821d21e2cF4d1B1819aCED75114d195eFb8335`, minter `0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b`. Nothing was ever
  deployed at the earlier ones.
- **The name prices were set by the operator on 2026-12-16:** 0.1 ETH for 1 to 3 characters, then 0.02, 0.008, 0.004, 0.002, 0.0016,
  0.0012, 0.0008, and 0.0004 for 11 or more. Payments stay in the minter until they are redeemed to the mindx.eth wallet, which can change
  that address and the prices later on the names page. The same page has the Redeem button.
- **iNFT_7857 will show as "match", not "exact match".** The prepared source builds the same code with another metadata
  hash, as on the testnet. The other contracts reproduce exactly (`verify_sources.py <launch> --match`).
- **On Ethereum bankon.eth has MetaMask's delegator code** (EIP-7702). The page names it as a line to accept, and
  refuses if the code is ever a different one.

**Rehearsed 2026-12-15** in a real browser with a stand-in wallet, on copies of all four chains
(`node deploy/test_launch_page.mjs suite:8453`): a wrong signer, too few coins, one changed byte, a declined signature, a
reverted transaction, a tab closed while a transaction was waiting, and Open staying locked. 126 checks, 0 failed.
Nothing was sent to a live network. Not shown by a copy: Hedera's real charges, and a sealed mint, which needs the
kairos-oracle's key online.

**Superseded:** section 1. The subname minter is mindx.eth; NameRegistry for bankon.eth is kept for the record.

## 1. ENS: our own registry for bankon.eth names (superseded 2026-12-15 by section 0)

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
| State | built, 135 fork checks, not deployed | **live on Sepolia** for the test copy of bankon.eth: `AgentNames` `0x0410b4d0b73a54d0e6679d43e6aba68ea8fd43cc`, first name `agent-8004.bankon.eth`; the Names page mints through it. Rehearsed on a mainnet fork 2026-12-08 with the real bankon.eth: migration, registry, registrar, a paid mint, 65 checks, 0 failing ([log](../ens/test/logs/2026-12-08/rehearse-bankon-names-mainnet.log)). Not sent on mainnet |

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

### Armed 2026-12-07 (23:50 UTC)

Read from Ethereum: Create3d is at its address with the recorded code hash; nothing is at `0x137B…8888` yet; bankon.eth
still resolves through `0x231b…8E63`; the wrapped name sits in `0x5416…2A99`; the ETH / USD feed answers (1,454.81).
`deploy/publish.py` was run again and the page's record did not change.

The deployer page itself was then driven on a fresh fork of Ethereum with a stand-in wallet:

- as bankon.eth, 8 transactions: deploy the registry (3,848,336 gas estimated), deploy the rate contract and point the
  registry at it, the nine prices in dollars, the payee, 37 reserved labels (965,482 gas), bankon.eth's own resolver,
  open. The page ended at "open" with the registry at `0x137B…8888` and the rate contract at `0x99A4…1F4e`;
- as `0x5416…2A99`, 1 transaction: the page's ENS step. The ENS registry then gave the registry as bankon.eth's resolver.

The 135-check rehearsal was run again the same hour: 135 passed, 0 failed.

**Money.** The nine transactions used 0.00089 ETH on the fork at about 1.06 gwei. bankon.eth holds 0.00588 ETH. That is
enough at today's price and not at a busy hour: the page's own estimate for the deployment alone was 0.0045 ETH,
because a wallet reserves more than is spent. Holding 0.02 ETH removes the risk. `0x5416…2A99` holds 0.0646 ETH.

**To fire.** `python3 deploy/local.py`, open `http://127.0.0.1:8790/overlord/deploy.html`, connect bankon.eth on
Ethereum: Deploy, then the six set-up buttons in order. Then connect `0x5416…2A99` for the ENS step. Then step 6.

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
| 6 | operator | `python3 deploy/wire_site.py names` reads the registry, the open sale and step 5 from Ethereum, and writes `www/name-mint.json` only if all hold. Upload it with `www/eth.html` (the ETH minter; the Names page is ar.io only), link it from the Names page, mint one name, read it back | Yes |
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

## 2. The bridge and PAI: Base and Hedera

Prepared 2026-12-07 (UTC). Not deployed. Not audited from outside. Everything here was run on local copies (forks) of
Base mainnet and Hedera mainnet with bankon.eth impersonated; nothing was sent to a live chain.

### The short way to deploy

1. On your own machine: `python3 deploy/local.py`, then open `http://127.0.0.1:8790/overlord/bridge.html`. It needs no
   server and no sign-in, and nothing operator-only leaves the machine. (The same page is served by the gate at
   `/overlord/?tool=bridge` behind the sign-in.)
2. Connect bankon.eth, pick a chain, and press the one button: once to arm the next step, once to sign it. The page
   reads the chain to see which steps are done, dry-runs each step from your address before the wallet opens, and
   refuses to offer a deployment step to any wallet but bankon.eth.
3. Day one: steps up to "propose the verifiers" on both chains. Day two, 24 hours later: apply the verifiers, switch
   the lane on, fund the moat. The page shows the exact minute the wait ends.

The command line does the same deployments: `BRIDGE_CONFIG=config/mainnet.json ALLOW_MAINNET=1 forge script
script/DeployDrawbridge.s.sol --rpc-url <chain> --ledger --sender 0x10f7…D169 --broadcast` in `bridge/drawbridge`
(on Hedera add `HTS_INIT_SEPARATE=1` and send `init()` by hand, as on testnet). It does not pin the verifiers; the
page does.

### Where it lands

The same addresses on both chains, and only if bankon.eth signs the deployments (Create3d: factory, deployer, salt).

| Contract | Address | Base | Hedera |
|---|---|---|---|
| Drawbridge | `0x0a52b5fD272eB4dd988B54233D24B9328c1C01AD` | yes | yes |
| Troll | `0x0576DB780BBD5CC74B8A97E80e61f4890aE0a640` | yes | yes |
| Treasury | `0x8f4147272C7b920168248934EaD54fF2dfa5b746` | yes | yes |
| PAI | `0x4E6FC0cbF9e95484f961ec588b3a701dC3A6d24e` | basePAI (ERC-20) | hbarPAI (the contract; it creates the HTS token) |
| CreditWell | `0xb383D3A0EFb1FF279a8c8Db5ee19a6143DD9039e` | yes, over Base USDC `0x8335…2913` | none: hbarPAI arrives only by the bridge |

### What the rehearsal found

| Finding | What it means | What was done |
|---|---|---|
| LayerZero's default verifier for Base and Hedera on mainnet is its dead placeholder (LZDeadDVN) | With defaults the bridge deploys and then refuses every quote: "Please set your OApp's DVNs and/or Executor". Testnet has working defaults, so testnet never showed this | The deployer pins two verifiers on each side through `proposeConfig` and `applyConfig`: LayerZero Labs and Horizen, 10 confirmations from Base, 20 from Hedera. This is the pinning the bridge review asked for (finding 2) |
| The deploy script refuses a lane delay under one day on a live network | The first crossing is possible 24 hours after deployment at the earliest; verifiers wait the same day | `laneDelay` is 86,400 in `config/mainnet.json`; both waits run side by side |
| One answer from Hedera to Base costs 57.8 HBAR at LayerZero's mainnet prices (2.1 HBAR on testnet) | The script's 20 HBAR moat seed pays for none: the Hedera gate would read `UP:MOAT_DRY`. Nearly all of it is LayerZero's delivery charge on Base; the verifiers are 0.06 HBAR | The page funds the moat last, from the fare the chain quotes at that moment, for as many fares as you choose (default 25) |
| Create3d is not on Hedera mainnet | Nothing can be deployed there until it is | Step 1 on Hedera places it through the CREATE2 proxy (present), 305,124 gas; the page checks the code hash |
| bankon.eth holds 10 HBAR on Hedera mainnet, in an account with no key yet | Not enough to deploy. The first transaction it signs completes the account | See costs below |

### What it costs

| | Base | Hedera |
|---|---|---|
| Transactions to sign | 14 (Create3d is there) | 15 |
| Gas, measured on the fork | 6,319,141 | 6,727,576 |
| Gas price read 2026-12-07 | 0.0169 gwei | 171 tinybar per gas |
| Gas cost at that price | about 0.00011 ETH | about 11.5 HBAR |
| Sent with a step | nothing | 35 HBAR to create the token (testnet charged 27.46 and kept the rest in the contract for renewal) |
| One return fare, quoted on the fork | 0.000199 ETH | 57.8 HBAR |
| Moat for 25 fares | about 0.005 ETH | about 1,445 HBAR |
| bankon.eth holds | 0.0213 ETH: enough | 10 HBAR: about 50 needed to deploy, then the moat |

### Checked on the forks

- The whole deployment ran three ways: the forge script on each chain, and the deployer page itself on fresh forks of
  each chain (14 and 15 signatures, one day skipped forward), ending with both gates reading `DOWN` (open) and 25
  fares in each moat.
- Real USDC through the new CreditWell on the Base fork: 5 USDC in, 5 basePAI out; 2 basePAI in, 2 USDC out; 3 and 3
  left.
- A wallet that is not bankon.eth is told it can sign the "anyone" steps only.
- Six verifier choices were quoted from Base; a second verifier adds about 3% to a fare, except Canary, which
  quadruples it.
- Not checked, because a fork cannot: a real message crossing between the two live chains, and Hedera's real token
  service (the fork used the test stand-in; the real `init()` ran on testnet).

The transactions are kept in `bridge/drawbridge/deployments/mainnet-rehearsal/`, the settings in
`bridge/drawbridge/config/mainnet.json`, and `deploy/publish_bridge.py` turns them into the list the page signs.

### Open decisions for the OVERLORD

1. **Go without an outside audit, or wait.** The bridge's own review still says an independent audit is needed. The
   limits bound a fault to 1,000 PAI a day each way.
2. **The verifiers.** LayerZero Labs and Horizen were rehearsed. Any pair on both chains works the same way: edit
   `config/mainnet.json`, run `deploy/publish_bridge.py`, sign.
3. **The limits.** 1,000 PAI a day each way, as on testnet. Raising later waits a day; lowering is instant.
4. **The Hedera return fare.** 57.8 HBAR an answer is 27 times testnet. Decide how many fares to fund, and whether
   the fare a traveller prepays covers it, before opening the lane to others.
5. **A guardian.** None is set by these steps. On testnet the guardian is bankon.eth and the owner is the governed
   account. With bankon.eth as owner on mainnet, a guardian should be a different key.
6. **The owner.** bankon.eth owns the bridge on both chains after these steps. Moving Base to a governed account
   needs that account on Base mainnet first.

### Our own executor and verifier: built and rehearsed, 2026-12-08 (not deployed)

LayerZero's default executor charges about 57.6 HBAR to carry one message out of Hedera. The bridge can name its own.

| Part | Contract | Service | What it does |
|---|---|---|---|
| Porter (executor) | `bridge/drawbridge/src/porter.sol` | `script/porter.mjs` | Paid on the sending chain; delivers on the other. It cannot change a message. If it stops, anyone can deliver. |
| Watch (verifier) | `bridge/drawbridge/src/watch.sol` | `script/watch.mjs` | A third required verifier beside LayerZero Labs and Horizen. It can only withhold. Never name it alone. |

Run `bridge/drawbridge/script/rehearse-suite.sh` (about ten minutes, copies of both mainnets, no key).
Two crossings went both ways with answers, and nothing was delivered until all three verifiers had attested.

| Message | LayerZero's executor | Porter + Watch, at the first prices |
|---|---|---|
| Hedera to Base, 700,000 gas | 57.74 HBAR | 3.41 HBAR |
| An answer from Hedera (what the moat pays) | 57.81 HBAR | 1.49 HBAR |
| Base to Hedera, 1,500,000 gas | 0.000279 ETH | 0.000137 ETH |
| An answer from Base | 0.000199 ETH | 0.000042 ETH |

With these, 25 return fares in the Hedera moat cost about 37 HBAR, not 1,445. Prices are in
`bridge/drawbridge/config/porter.mainnet.json` and are yours to set; each contract has a ceiling fixed at deployment.

**In the suite since 2026-12-08.** The deployer page's list (`deploy/docroot/overlord/src/bridge.json`, written by
`deploy/publish_bridge.py`) now places the Porter and names it as the executor: 17 steps a chain, 7.7 million gas on
Base and 7.8 million on Hedera. `bridge/drawbridge/script/rehearse-suite.sh` writes that list, replays it step by step
on copies of both chains (`deploy/replay_bridge.py`) and then crosses PAI both ways: 18 checks pass with two verifiers,
20 with the Watch as a third (`WATCH=0` or not).

To deploy:

1. `python3 deploy/local.py`, open `/overlord/?tool=bridge`, connect bankon.eth, sign the steps for Base, then Hedera.
   The verifier and executor steps wait one day between "propose" and "apply".
2. Before the lane is switched on, start the delivery service with a funded key that is not bankon.eth:
   `node bridge/drawbridge/script/porter.mjs --config bridge/drawbridge/config/porter.mainnet.json --keystore <file> --password-file <file>`.
   Without it messages wait; anyone may deliver them, nothing is lost.
3. Fees go to bankon.eth (`collect()`, anyone may call). The service's key pays the delivery gas and any native drop
   out of its own balance: top it up from those fees.

The Watch is left out until watchers are named. Put their addresses and the quorum in `watch.watchers` and
`watch.quorum` of `config/porter.mainnet.json`, run `python3 deploy/publish_bridge.py`, and the list gains three
steps a chain and a third verifier. Each watcher runs `script/watch.mjs` with its own key and its own nodes.

Still open: no one but their author has reviewed the two contracts; delivery and fee withdrawal have not run on the
real Hedera network (its token service is a stand-in on a copy); the gated pages are on the site since 2026-12-15.

## 3. The iNFT suite, THOT, the agent companions and the THOT commitment registry

Prepared 2026-12-09 (UTC), changed 2026-12-15: **THOT_v3 replaces THOT_v1 and THlNK is added**. Armed for a capped launch.
Not deployed on any mainnet. Not audited from outside. The same code was deployed and used on Base Sepolia on 2026-12-15:
62 transactions, 43 checks, all hold ([`base-sepolia.json`](../contracts/inft4/testnet/base-sepolia.json)). Everything here was run
on local copies (forks) of Base, Ethereum, 0G Aristotle and Hedera mainnet with bankon.eth impersonated; nothing was
sent to a live chain. The suite's own record: [`contracts/inft4/`](../contracts/inft4/) (v4.4.0,
[`CHANGELOG.md`](../contracts/inft4/CHANGELOG.md), [`audit.json`](../contracts/inft4/audit.json)).

**What it is.** Ten contracts, placed by bankon.eth and held by bankon.eth (OVERLORD-direct: no second account, so
no handoff step that can be forgotten). `iNFT_7857` is the agent token (ERC-7857, with per-token soulbound or
transferable and an enforced royalty). `THOT_v3` anchors data anyone can
prove: no role is needed, and a THOT moves only when its royalty is paid. `THlNK` collects and links THOTs as one token, and
every paid move pays their authors. `Agency` sells agents in bulk for the φ/10 fee, all
of which goes to bankon.eth. `ERC6551Registry` and `iNFTAccount` give every agent its own account. `iNFTEvolution`,
`dNFTEvolution` and `iNFTAttributes` record what an agent becomes and carries; they have no owner. The
`THOTCommitmentRegistry` is mindX's own, unedited: the iNFT accepts a THOT root only if that registry issued it.

### The short way to deploy

1. On your own machine: `python3 deploy/local.py`, then open `http://127.0.0.1:8790/overlord/inft.html`. (The gate
   serves the same page at `/overlord/?tool=inft`, behind the sign-in.)
2. **Load.** Pick a chain and connect bankon.eth. The page reads the chain and marks what is already done, so a run
   that stopped half way continues where it stopped.
3. **Verify.** Press "Verify this list". The page rebuilds every deployment call from its parts and checks that the
   bytes hash to what was recorded from a build of the source, that each lands at the address shown, that the factory
   on the chain is the canonical one, and that nothing else rides along. Until this passes, nothing can be armed.
   The same proof against a fresh build on your machine: `python3 contracts/inft4/preflight/preflight.py`.
4. **Arm, then launch.** One button, pressed twice per step: once to arm, once to sign. Before the wallet opens the
   step is dry-run from your address. A wallet that is not bankon.eth is refused every deployment.
5. **The Agency opens last.** Steps 2 to 13 place and wire the contracts; the Agency exists but cannot mint. Steps 14
   to 16 mint the canonical tokens to bankon.eth. Step 17 grants the Agency its right to mint: from that signature the
   public can buy. Stopping before step 17 is a complete, closed deployment.
6. **Then verify on the explorer, the same day.** A chain is done when the source shows there, not before:
   [`contracts/inft4/AFTER_SIGNATURE.md`](../contracts/inft4/AFTER_SIGNATURE.md).

Base first: the factory is there, bankon.eth is a plain account there, and the whole list costs about
0.00017 ETH. Each chain is independent.

The command line does the same deployments (`forge script script/DeployINFT4.s.sol --rpc-url <chain> --ledger --sender
0x10f7…D169 --broadcast` in `contracts/inft4`, with the values of `config/mainnet.json` in the environment, as
`script/rehearse-suite.sh` sets them). It does not mint the canonical tokens or open the Agency; the page does.

### Where it lands

The same ten addresses on all four chains, and only if bankon.eth signs (Create3d: factory, deployer, salt).

| Contract | Address | Salt label | Size (limit 24,576) |
|---|---|---|---|
| iNFT_7857 | `0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88` | `deltaverse.inft7857.pisfuu8j` | 24,076 |
| THOT_v3 | `0x88877Da0d977536504375DC79c9b36b3465ab888` | `deltaverse.thot.pisd1vol` | 16,685 |
| Agency | `0x77AE89c2042777Ad87917922Fb820d79f0619777` | `deltaverse.agency.inft4.nm63` | 15,859 |
| ERC6551Registry | `0x655147068AB83b996183f597c2d68816c6A93E92` | `deltaverse.erc6551registry.203g` (provisional) | 806 |
| iNFTAccount | `0xa65511eb1e10D994FeE7E4cD4ecA34236709A707` | `deltaverse.inftaccount.g9y` (provisional) | 10,237 |
| iNFTEvolution | `0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6` | `deltaverse.inftevolution.2e0fc` (provisional) | 8,229 |
| dNFTEvolution | `0xd7857C2F393FE0cD100879e115C52F9997b30EAC` | `deltaverse.dnftevolution.xfeu` (provisional) | 6,823 |
| iNFTAttributes | `0xa78572B180EBD53B0e3A7Fc69c031827C3050e43` | `deltaverse.inftattributes.zqhv` (provisional) | 7,183 |
| THlNK | `0x0c69c928b09d9E38c781Ea93f4825876aC35dA69` | `deltaverse.thlnk.v3` (provisional, not a vanity address) | 14,107 |
| THOTCommitmentRegistry | `0xC4096060960c3F44AD41ae2EAF04C9ded50D062F` | `deltaverse.thotcommitment.u1rk` (provisional) | 7,695 |

The first three labels are the operator's choices of 2026-08-28 and 2026-10-03. The other six are picks of 2026-12-09
from [`contracts/inft4/config/salt-candidates.json`](../contracts/inft4/config/salt-candidates.json); the choice is
yours. The first nine addresses were empty on all four chains when read on 2026-12-10; Check on the launch page reads all ten again.

### What changed to make it ready (v4.4.0)

`iNFT_7857` is byte for byte what runs on Hedera testnet. (THOT_v1 was too; THOT_v3 replaced it on 2026-12-15.) The iNFT has 500 bytes of room, so every
change is in the Agency or in the deploy run.

| Was open | What was done |
|---|---|
| **N-3**: anyone could take a canonical content root through the Agency before you minted it | The Agency is deployed without the right to mint. The canonical tokens are minted first; the last step grants the right |
| **N-6**: at a gas price of nothing the Agency's fee was nothing | A gas-price floor, fixed per chain at deployment. Below it the fee is priced at the floor |
| **B-4**: the gas figures the fee is built from were constants measured on a test node | They are given per chain at deployment and read back. Measured on each fork: an agency of two uses 785,000 to 794,000 gas, against 842,400 by the figures |
| **B-2**: no THOT commitment registry existed anywhere | The run places mindX's registry and points the iNFT at it. On every fork a root was issued and attached to canonical token 1, and a root never issued was refused |
| No bound on a first day | Launch caps: 25 agencies a day, 10 agents each. You can raise them, never lower them; pausing is the brake |
| The companions were not in any run | The run places all five and reads back from each what it was told |
| **B-3**: soulbound or transferable | The contract has had both, per token, since v4.1 (your decision of 2026-10-02). Nothing to build; see the open decisions |
| **B-1**: no independent audit | **Still true.** Signing is your written acceptance of it. What bounds a fault: the caps, the pause, a fee that only ever flows to bankon.eth, and that the Agency can be closed again by revoking its right to mint |

### What the rehearsal found

| Finding | What it means | What was done |
|---|---|---|
| Create3d is not on 0G Aristotle or Hedera | Nothing can be placed there until it is | Step 1 on those chains places it through the CREATE2 proxy (present on both), 305,124 gas; the page checks the code hash then and again before every deployment |
| On Ethereum bankon.eth carries delegated code (EIP-7702, `0xef0100…63c0c19a…e32b`) | Whoever can make that delegate act, acts as bankon.eth: the admin of all nine contracts (audit C21). The run itself works from the delegated account | Shown by the page and the pre-flight as a warning. Accept it in writing or clear the delegation before signing on Ethereum. Base, 0G and Hedera show a plain account |
| Inside Hedera's EVM the gas price is counted in tinybar, not wei | A floor written in wei would have priced an agency out of reach, for good: the floor cannot be changed after deployment | The Hedera floor is 100 (tinybar per gas; the network read 174). A fork cannot show this, it counts in wei: the unit is now stated in the config, the page and the pre-flight |
| `iNFTEvolution` reads `rootOf` from THOT, and THOT_v1 has none | With THOT_v1 an evolution can never cite a THOT memory; it reverts. An evolution that cites none works. `iNFTAttributes` was written for this and reads a THOT as (contract, id) | **Solved 2026-12-15:** THOT_v3 has `rootOf`, and an evolution citing a THOT was rehearsed on all four forks and done on Base Sepolia. The THOT_v1 finding stays pinned (`test/CompanionsReview.t.sol`, K-1) |
| bankon.eth holds 10 HBAR on Hedera | The list costs about 38 HBAR at today's price; the pre-flight says NO-GO until about 45 are there | See costs |
| Hedera's public RPC answered HTTP 500 once in mid-run | A run can stop half way | The page reads the chain before every step and goes on from the first one not done. The first attempt on the fork failed this way; the second went through |
| A sealed mint and a clone need the kairos-oracle's signature | They cannot be rehearsed without that key, and this work does not touch it | Not rehearsed on the forks. Covered by the unit tests and by the Hedera testnet proofs. The canonical tokens are open, so no step of the list needs the oracle |

### What it costs

Gas counts from the rehearsal of 2026-12-15; gas prices read 2026-12-10 02:16 UTC.

| | Base | Ethereum | 0G Aristotle | Hedera |
|---|---|---|---|---|
| Transactions to sign | 16 (Create3d is there) | 16 | 17 | 17 |
| Gas, measured on the fork | 27,599,610 | 27,612,906 | 27,484,734 | 27,484,686 |
| Largest single transaction | 5,635,438 (the iNFT) | the same | the same | the same |
| Gas price read | 0.006 gwei | 0.109 gwei | 4.0 gwei | 174 tinybar per gas |
| Cost at that price | about 0.00017 ETH | about 0.0030 ETH | about 0.11 0G | about 47.8 HBAR |
| bankon.eth holds | 0.0213 ETH: enough | 0.0360 ETH: enough | 224 0G: enough | 488 HBAR: enough (balances read 2026-12-15) |
| Fee floor for the Agency | 0.005 gwei | 0.05 gwei | 1 gwei | 100 tinybar per gas |
| Fee for an agency of two, at the floor | 0.00000049 ETH | 0.0000049 ETH | 0.000097 0G | 0.097 HBAR |
| Pre-flight | GO | GO, with the delegation to accept | GO | Run again: it last read 10 HBAR |

### The one-way doors, together

- **Every deployment spends its salt on that chain.** Ten per chain.
- **THOT's fee rule is fixed at deployment:** the φ fee on the gas of each paid move, on top of the price, priced at no less
  than the Agency's gas-price floor. 0.001 of gas adds 0.000161803398874989. Only the payee can change.
- **The Agency's gas figures and its fee floor are fixed at deployment.** To change them is to deploy another Agency
  at another address.
- **The caps only rise.**
- **A canonical mint is final.** A content root is used once, even if the token is later burned.
- **The canonical tokens are minted without a record.** Steps 14 to 16 pass an empty `tokenURI` and a zero
  `metadataRoot`, as rehearsed, so `tokenURI()` returns nothing until a record is set. **Decided 2026-12-11
  (operator):** keep the steps as rehearsed; bankon.eth sets each record later with `setTokenURI`, once the bundle is
  uploaded and has an image (ERC-721, or HIP-412 with `name`, `image`, `type`). `metadataRoot` stays zero: no record was
  committed at mint. See `contracts/inft4/AFTER_SIGNATURE.md` §3a.
- **The companions are tied to this iNFT, this THOT and this account implementation for good.** They have no owner.
- Everything else can be taken back by bankon.eth: the Agency's right to mint, the registry the iNFT reads, the
  pillar role on THOT, the oracle, the treasury, the royalty default, a pause.

### Checked on the forks

- The whole deployment ran three ways on each of the four chains: the forge script as bankon.eth; the page's own
  list replayed on a fresh fork with each step's check read from the chain (`contracts/inft4/script/rehearse-suite.sh`,
  180 checks on 2026-12-15, all passing); and the launch page pressed through in a real browser on all
  four (`deploy/test_launch_page.mjs`: 30 checks each on 2026-12-16).
- The page loads nothing from another site: its one library, viem 2.58.8, is a local bundle of the ten functions it
  uses (`deploy/docroot/overlord/src/viem.js`, rebuilt by `vendor-viem.sh`), and the test runs against that same file.
- From the page: nothing can be armed before Verify passes; a list with one byte of code changed fails Verify; a call
  with bytes added after the deployment fails Verify; a wallet that is not bankon.eth is refused, by the page itself
  and not only by a greyed button.
- On each chain an outsider bought an agency of two at the chain's own gas price: the fee reached bankon.eth, all of
  it, priced at the floor where the gas price was under it, and the change came back. An agency over the cap was
  refused. An outsider could not raise the caps or mint. A released agent moved to a new holder.
- bankon.eth holds the admin role of the iNFT, THOT, the Agency and the registry; the oracle is the kairos-oracle
  `0x8eFf…22dF`, a separate key; the three canonical tokens are bankon.eth's.
- Tests: counts are in [`contracts/inft4/audit.json`](../contracts/inft4/audit.json) (`v4_4_0`).
- **From the rehearsal of 2026-12-15** (the site's own pages in a browser, after the 16 signatures): a mint sent with the exact
  gas estimate ran out of gas, because the Agency's fee arithmetic follows the gas price. The pages now name the estimate and
  a fifth. The deployer page already did.
- Not checked, because a fork cannot: Hedera's own gas schedule and its tinybar accounting (the testnet deployment of
  the earlier build used the same gas, to the unit, for the iNFT and THOT), the explorers' verification, and the kairos-oracle's
  signature. The Hedera testnet suite (296) is the earlier Agency; it has not been replaced.

The transactions are kept in `contracts/inft4/deployments/mainnet-rehearsal/`, the settings in
`contracts/inft4/config/mainnet.json`, and `deploy/publish_inft.py` turns them into the list the page signs
(`deploy/docroot/overlord/src/inft.json`). Change a setting, then run `script/rehearse-suite.sh` and
`deploy/publish_inft.py` again: the publisher refuses to write a list whose deployments are not what the tree builds.

### Open decisions for the OVERLORD

1. **Go without an outside audit, or wait.** Three machine reviews by the house, 522 tests and this rehearsal are
   not an audit. `audit.json` still reads `cleared: false` for that one reason, and will until you record your
   acceptance or an audit is done.
2. **The delegation on Ethereum.** Accept it or clear it before signing there.
3. **Decided 2026-12-15: THOT_v3 ships, and its fee is the φ fee on the gas**, paid to bankon.eth. It takes nothing from the
   sale price.
4. **The launch values.** Floors, 25 agencies a day, 10 agents each: mine, provisional. The floor and the gas figures
   are for good.
5. **The canonical tokens.** The three canon manifests (savante, jaimla, luvai), minted to bankon.eth as open and
   transferable. Their manifests say "referenced": nothing is uploaded yet, so the token's storage address says where
   the bytes will be. Confirm the list, change it, or mint none (then N-3 is closed only for roots you mint before
   step 17).
6. **Soulbound or transferable.** The contract does both per token. The canonical three are prepared transferable.
7. **The seven new salt labels.** Provisional picks; yours to change.
8. **The oracle.** The kairos-oracle key must be online for sealed mints and clones, and it is a single key.
9. **A pauser held apart from the admin, and where the roles go later** (a multisig, the DAIO). Not part of these
   steps. Today one key holds everything.
10. **Who may issue THOT roots.** The registry's gate is bankon.eth: it names the issuers.

## 4. BANKON PYTHAI: the token

Prepared 2026-12-09 (UTC). Not deployed. Not audited from outside. Review:
[`contracts/bankon-pythai/AUDIT.md`](../contracts/bankon-pythai/AUDIT.md).

**What it is.** [`BankonPythai`](../contracts/bankon-pythai/src/BankonPythai.sol): name BANKON, symbol PYTHAI, 18
decimals, a fixed supply of 111,111.111111111111111111 minted once to bankon.eth. No mint, no burn, no fee. Trade
caps on registered pairs only, which the overlord can raise and never lower below 1,000; wallet to wallet is never
capped. 8,925 bytes. The earlier `BKPY.sol` is retired: under Create3d it would have minted the supply to the
factory's one-use proxy.

| | |
|---|---|
| Address | `0x1111114b410DbD1d47B874a211Df1BF025487999`, salt label `bankon.pythai.p0wtm`: chosen by the OVERLORD 2026-12-10 (six leading 1s, eleven in all; read back from the live factory on Ethereum and Base, empty on both) |
| Chain | **Ethereum only.** The same address on another chain would be a second supply |
| Steps | One signature: `http://127.0.0.1:8790/overlord/inft.html?list=token` |
| Gas | 2,243,305, measured on a fork of Ethereum; about 0.00025 ETH at 0.109 gwei |
| Can it be undone | No. The salt is spent and the supply is fixed |
| Rehearsed | `contracts/bankon-pythai/script/rehearse.sh`: the supply is bankon.eth's, the proxy holds nothing, wBTC is the first pair asset on Ethereum, a transfer moves. From the page with a stand-in wallet: one signature |
| Tests | 25 pass (2 invariants); the first 13 also at 20,000 fuzz runs |

**Decided 2026-12-10 (operator):** BANKON PYTHAI, this contract (name BANKON, symbol PYTHAI), is the token that
represents PYTHAI. The BKPY token in `thot_proposal/` (v1.0.1) is not adopted; see `thot_proposal/ASSESSMENT.md`.

**Open decisions.** (1) ~~The salt label~~: chosen 2026-12-10. (2) Other chains: leave the address unused there, or bridge later; do not
deploy the same contract twice. (3) The delegation on Ethereum, as in section 3: bankon.eth is the overlord of the
token and holds the whole supply. (4) After deployment, explorer verification the same day
(`contracts/bankon-pythai/standard-input/BankonPythai.json`, constructor argument: bankon.eth's address).

## 5. MASTERMIND: the token (MASTER, symbol MIND)

Prepared 2026-12-14 (UTC). Not deployed on any live chain. Not audited from outside. Review:
[`contracts/mastermind-token/AUDIT.md`](../contracts/mastermind-token/AUDIT.md).

**What it is.** [`MasterMind`](../contracts/mastermind-token/src/mastermind.sol): a fixed supply of 221,200,200, the
number struck on the MASTERMIND MINT coin, minted once to bankon.eth. No mint, no fee. Its controller can run
campaigns (batches of calls) from the contract's own treasury. The controller is bankon.eth until `bindAgent` hands it
to the owner of an iNFT. The MASTERMIND and MINDZ NFTs on Polygon are live already and are separate contracts; this is
the token.

| | |
|---|---|
| Address | `0xDE35C92c9382d161B1212bd17537f48c4e2A75C0`, salt label `deltaverse.mastermind.v1`: **provisional**. Read from the live factory on Ethereum, Polygon and Base 2026-12-14; empty on all three |
| Chain | **Ethereum only**, as for BANKON PYTHAI: the same address on another chain would be a second supply |
| Steps | One signature: `http://127.0.0.1:8790/overlord/inft.html?list=mind` |
| Gas | 2,336,972, measured on a fork of Ethereum |
| Can it be undone | No. The salt is spent and the supply is fixed |
| Rehearsed | `contracts/mastermind-token/script/rehearse.sh`: 10 checks pass. From the page with a stand-in wallet: one signature |
| Tests | 24 pass. The creation code is the same 10,515 bytes as the audited artifact in the DeltaVerse repository |

**Open decisions.** (1) The salt label: keep `deltaverse.mastermind.v1`, or grind one that starts with 1s as for
PYTHAI. (2) The chain: Ethereum is assumed; the lineage NFTs are on Polygon. (3) The DeltaVerse plan had the BANKON
DAIO hold this deployment. The DAIO is not deployed, so bankon.eth signs, and the address differs from a DAIO one.
(4) The agent: none is bound. Bind one only after the iNFT suite is live with a real oracle (section 3).
(5) The delegation on Ethereum, as in section 3: bankon.eth holds the whole supply and controls the treasury.

## 6. SCIEN·TIFIC: Injective, 0G, Hedera, Polygon and Avalanche

Prepared 2026-12-14 (UTC). Not deployed on these chains. Not audited from outside. Record:
[`contracts/scientific/README.md`](../contracts/scientific/README.md).

**What it is.** The creation call bankon.eth already signed on Ethereum, Optimism, Base and Arbitrum One on 2026-07-22,
sent unchanged to five more networks. It goes through the CREATE2 proxy `0x4e59b448…956C`, not Create3d. The address
comes from the bytes, so the same bytes give the same address: `0x99999923fAb5D50Df0F3b2F89a49d18EC82Bea79`.

| Order | Chain | Cost, about | bankon.eth holds (2026-12-14) |
|---|---|---|---|
| 1 | Injective testnet (1439), the rehearsal | 0.0002 test INJ | 1 |
| 2 | 0G Aristotle (16661) | 0.003 0G | 224.27 |
| 3 | Hedera (295) | 1.4 HBAR | 488.58 |
| 4 | Polygon (137) | 0.21 POL | 21.58 |
| 5 | Avalanche C-Chain (43114) | 0.006 AVAX | 3.14 |
| 6 | Injective (1776) | 0.0002 INJ | **0: fund it first** |

Steps: one signature per chain, from `http://127.0.0.1:8790/overlord/inft.html?list=scien`. Any order works; this one
puts a free rehearsal first and the one unfunded chain last. It cannot be undone: the address is spent on that chain and the supply is fixed.

**Rehearsed.** `contracts/scientific/script/rehearse.sh`, on copies of all six networks: the code equals Ethereum's, the
supply is bankon.eth's, and the page signs it with a stand-in wallet and refuses a changed byte, salt, receiver or
value. The live networks each answered a dry run of the call with the address above.

**Know before signing.**
- **Every chain mints its own full supply,** 2^256-1 units, as the first four did. Nothing joins them: this is not one
  supply spread over ten chains, and no contract is the parent of another.
- **On Injective this is a normal ERC-20, not a MultiVM token.** It tests deploying, the address, the explorer and the
  wallet. It does not test the Bank precompile, the native orderbook or a bridge
  (`~/injective/docs/multimv.md` covers the token that would).
- **0G is Aristotle, the mainnet.** The earlier DeltaVerse plan listed Galileo, the testnet.

## 7. Next, not prepared here

- **The BankonPAI basket.** Its review holds 27 defect proofs that have not been triaged.
- **THOTSeal and THOTRails.** THOTSeal, the private field, runs on Base Sepolia; who runs its oracle is not decided.
  THOTRails has no v3 deployment.
- **Replacing the earlier Agency and THOT_v1 on Hedera testnet.** The present code is on Base Sepolia.
