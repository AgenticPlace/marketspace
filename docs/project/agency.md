# The agency build: what goes onto Base, step by step

Written 2026-12-16. **Nothing here is on a mainnet yet, and nothing has had an outside audit.** At 02:50 UTC that day all
ten addresses below were empty on Base.

This build puts AgenticPlace's agent suite on Base: ten contracts, two settings and three founding agents, in 15
transactions. One more transaction then opens it to the public. Afterwards anyone can create an agent that has an identity,
a wallet, knowledge it owns and a history that cannot be rewritten.

bankon.eth (`0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`) signs every transaction, from the
[launch page](https://agenticplace.pythai.net/overlord/?tool=launch). No tool here holds its key. Ethereum, 0G and Hedera
follow with the same contracts at the same addresses.

## What an agency is

An agency is one token that owns a group of agents. Someone pays once, and in one transaction the Agency contract:

1. works out the price, and takes only that; anything extra goes back;
2. mints each agent as an iNFT, held by the Agency contract;
3. mints one parent token to the buyer;
4. sends the whole fee to bankon.eth.

**Selling the parent sells the agency.** To use an agent on its own, the parent's holder calls `releaseAgent`, which moves
it to their wallet. This matters: an agent's account answers to whoever holds the agent, and until release that is the
Agency contract. So an agent has to be released before its account can be used or it can evolve.

**Sealed agents cannot be released.** The Agency contract never hands over a sealed key, so a sealed agent made through it
stays inside and changes hands only with the parent. Agents meant to act on their own should be open.

## Creating an agency, step by step

This is what someone does on the minter once the Agency is open. Each step is one confirmation in their wallet, tried out on
the chain first. The gas was measured on a copy of Base Sepolia on 2026-12-16, for one agent.

| # | Step | What it does | Gas |
|---|---|---|---|
| 1 | **Mint** | The Agency takes its fee, mints the agent and gives the buyer the agency token | 758,131 |
| 2 | **Release** | The agent moves from the agency to the buyer's wallet | 111,258 |
| 3 | **Open its account** | The agent gets its own wallet | 95,993 |
| 4 | **Register in ERC-8004** | That wallet signs the agent up in the public registry, which gives it a number | 708,871 |
| 5 | **Link the number** | The iNFT records that number, once and for good | 72,439 |

All five come to about 1.75 million gas: about 0.0000105 ETH on Base at 0.006 gwei, plus the Agency's fee.

**What ERC-8004 adds.** It is a public registry of agents, shared by everyone who uses the standard. An agent in it can be
found by programs that have never heard of AgenticPlace.

**Why the agent registers itself.** The registry gives an entry to whoever signs up. If the buyer's wallet signed, the entry
would stay behind when the agent is sold. The agent's own account signs instead, so the entry belongs to the agent and the
new holder controls it.

**The link can be checked from both sides.** The registry entry names the iNFT, in metadata called `inft`. The iNFT names the
entry through `bindAgentId`. A claim made from only one side is shown as just a claim.

Steps 4 and 5 are on by default and can be left out. If someone stops part way, the agent's card on the minter finishes the
job without registering twice.

| Chain | ERC-8004 registry |
|---|---|
| Base, Ethereum, 0G | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`, version 2.0.0, read 2026-12-16 |
| Hedera | Not there yet, so the minter leaves steps 4 and 5 out |

The registry is not ours. Its own owner can upgrade it, and our contracts do not depend on it. **It adds nothing to the launch:
no contract to deploy and no transaction to sign.**

**The three founding agents** can be registered the same way after the launch: bankon.eth opens each one on the minter
(`mint.html?chain=8453&id=1`, then 2 and 3) and presses "Register it". That is three confirmations each, because it opens the
agent's account first.

## How the parts fit

```
 buyer ──pays──► Agency ──mints──► iNFT_7857 ◄──revoked?── THOTCommitmentRegistry
                   │                   │                    (sealed agents only)
                   └─ fee to bankon.eth│ whoever holds the agent controls
                                       ▼
        ERC6551Registry ──creates──► iNFTAccount, the agent's wallet
                                       │ holds
                    ┌──────────────────┼───────────────────┐
                    ▼                  ▼                   ▼
                 THOT_v3 ◄─collects─ THlNK           dNFTEvolution
                    ▲                                      │ shows
                    └──────may cite────── iNFTEvolution ◄──┘

 iNFTAttributes names any of these, so one call can read them.
```

| Question about an agent | What answers it |
|---|---|
| Who is it? | iNFT_7857: its token, and a content root that can be minted only once |
| What does it own? | iNFTAccount: coins, tokens, THOTs and contracts |
| What does it know? | THOT_v3 and THlNK |
| Where can strangers find it? | The ERC-8004 registry, which is shared and not ours |
| What has it become? | iNFTEvolution, shown by dNFTEvolution |
| How do other programs read it? | iNFTAttributes |
| How does anyone get one? | Agency |

## The transactions

Transaction 1 on the list places the factory. It is already on Base, so signing starts at 2.

| # | Contract | Purpose | Gas, rehearsed | Can it be undone? |
|---|---|---|---|---|
| 2 | iNFT_7857 | The agent: one token, one intelligence | 5,635,438 | No |
| 3 | THOT_v3 | Knowledge, as a fixed reference to data | 3,846,976 | No |
| 4 | Agency | The public way to make agents, closed for now | 3,735,553 | No |
| 5 | ERC6551Registry | Gives every agent its own account address | 268,752 | No |
| 6 | iNFTAccount | The code behind each of those accounts | 2,332,910 | No |
| 7 | iNFTEvolution | What an agent becomes, version by version | 1,918,828 | No |
| 8 | dNFTEvolution | That history, shown as an NFT | 1,630,226 | No |
| 9 | iNFTAttributes | Named facts about an agent | 1,653,525 | No |
| 10 | THlNK | Collections of linked THOTs | 3,228,952 | No |
| 11 | THOTCommitmentRegistry | Issued and revoked embedding commitments | 1,844,248 | No |
| 12 | iNFT_7857 call | Connects the iNFT to that registry | 48,231 | Yes |
| 13 | THOT_v3 call | Lets bankon.eth anchor THOTs for other authors | 51,217 | Yes |
| 14 | iNFT_7857 call | Token 1, savante | 333,913 | No |
| 15 | iNFT_7857 call | Token 2, jaimla | 299,713 | No |
| 16 | iNFT_7857 call | Token 3, luvai | 299,713 | No |
| 17 | iNFT_7857 call | **Opens minting to everyone** | 51,415 | Yes |

**Cost:** the 15 transactions used 27,128,195 gas in rehearsal. At Base's price of 0.006 gwei (read 2026-12-16 02:50 UTC)
that is about 0.000163 ETH, plus under 0.000001 ETH for posting the data to Ethereum. Gas prices move. The launch page shows
the cost at the time and adds a fifth as a margin.

**Why the order matters:**

- Contracts 4 and 7 to 10 have the addresses of earlier ones built in. Those links can never be changed.
- The three founding agents come before opening. A content root works once, and theirs are already public, so a stranger
  could otherwise mint them first.
- The Agency is deployed without permission to mint. The last transaction gives it that permission, so the rest can be
  checked while nobody can use it.

## How an address is fixed in advance

Every contract is placed through Create3d, the factory at `0xa5A2581d564248801cc5e06DbB764c99c170320A`. The address depends only on the factory, the
signer and a label (the salt). It does not depend on the code. That has two consequences:

- **The same address on every chain**, as long as bankon.eth signs.
- **The address does not prove the code.** So before anything is signed, the launch page rebuilds each deployment call and
  checks its bytes, constructor values, salt and address. The published source proves it again afterwards.

Each salt works once per chain. A mistake in a deployed contract cannot be corrected at the same address.

## Each step in detail

### 2. iNFT_7857: the agent

`0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88` · 5,635,438 gas

The agent's identity, on the ERC-7857 standard for intelligent NFTs. Each token records the hash of its intelligence
(`contentRoot`), where the bytes are kept, and their dimensions. A content root can never be reused, even after a burn.

| Set at deployment | Value |
|---|---|
| Name, symbol | mindX iNFT-7857, MINFT |
| Admin, minter, pauser, treasurer | bankon.eth |
| Resale royalty | 5% to bankon.eth, as an ERC-2981 request that marketplaces may ignore |
| Oracle | `0x8eFfa9e36E32BFD9360326B43988Bf54cC5f22dF`, the kairos-oracle, a separate key |
| Clone fee | 0 |

- **Open agents** can be read by anyone and transfer normally.
- **Sealed agents** are encrypted. They move only when the oracle signs that the key was sealed again for the new holder.
- **Soulbound** is a choice for each agent, and permanent.
- **An enforced royalty** is also a choice at mint. The agent then stays locked until the royalty is paid, and no role can
  change the terms.

**In the protocol:** this is the root. Accounts, versions, attributes and agencies all point to a token here.

### 3. THOT_v3: knowledge as a fixed reference

`0x88877Da0d977536504375DC79c9b36b3465ab888` · 3,846,976 gas

A THOT records the sha256 of some data, its shape, the model behind an embedding, what it descends from and its author's
royalty. The data itself is stored elsewhere. Anyone can write one.

- **Royalty:** by default a THOT is locked until its author's royalty is paid. It can also be open, or never move.
- **Platform fee:** the φ fee on the gas, on top of the price. Nothing is taken from the sale.
- **Admin:** bankon.eth can name pillars and attesters and change who receives the fee. It cannot move, pause or change a THOT.

**In the protocol:** a verified point of departure. An agent's claim to have learned from something can be checked against a
hash that never changes, and its author is paid when it moves. The definitive documentation is the AgenticPlace/THOT repository.

### 4. Agency: the public way in

`0x77AE89c2042777Ad87917922Fb820d79f0619777` · 3,735,553 gas

Creates agencies as described above. Its figures are set once:

| Setting | Value on Base | Can it change? |
|---|---|---|
| Gas counted per agent | 310,000 | Never |
| Gas counted per agency | 222,400 | Never |
| Lowest gas price used for the fee | 0.005 gwei | Never |
| Agencies per UTC day, for everyone together | 25 | Can only be raised |
| Agents in one agency | 10 | Can only be raised, to 50 at most |
| Who receives the fee | bankon.eth | Yes, by the admin |

At these caps, at most 250 agents a day can be made. `pause()` stops creation at once.

**In the protocol:** this is where the public creates agents. It takes one fee, passes all of it on and keeps nothing.
The contract has a slot for an identity adapter, which this build leaves empty. ERC-8004 is done from the agent's own account
instead: an adapter would receive the entry itself, and the registry erases the agent's wallet when an entry is passed on.

### 5. ERC6551Registry: an address for every agent

`0x655147068AB83b996183f597c2d68816c6A93E92` · 268,752 gas

Works out one account address for each agent and creates the account when asked. Anyone may create an agent's account; doing
so gives them no control over it. It has no owner.

**In the protocol:** an agent has an address from the moment it is minted, so it can be sent assets before its account exists.

### 6. iNFTAccount: the agent as a wallet

`0xa65511eb1e10D994FeE7E4cD4ecA34236709A707` · 2,332,910 gas

The code every agent account runs. It holds coins, tokens, NFTs and contracts, and can sign messages (ERC-1271). Whoever
holds the agent controls the account, and control moves with the agent.

The holder can let another program act for the account through a **module** permission: which contract, which function, until
when, and how much ETH.

**In the protocol:** this gives an agent agency of its own. Its software can act within limits its holder set, without
holding the holder's key.

**Take care:** burning an agent strands whatever its account holds. Selling an agent sells the contents of its account too,
and THOTs inside do not pay their authors when that happens. Its ERC-8004 entry goes with it, unless the seller moved it out first.

### 7. iNFTEvolution: what an agent becomes

`0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6` · 1,918,828 gas

Adds numbered versions after the original. Each has a new content root and storage address, and can carry evidence of the
computation that produced it. A version can cite a THOT, but only one the agent's own account holds. The holder, an approved
operator or the agent's own account can add a version. A sealed agent also needs the oracle's signature.

**In the protocol:** the original identity never changes, while growth is public and in order. It has no owner, so nobody can
edit a past version.

### 8. dNFTEvolution: the history made visible

`0xd7857C2F393FE0cD100879e115C52F9997b30EAC` · 1,630,226 gas

One extra NFT per agent, with the same number, kept for good in the agent's account. Its description is built on the chain
from the current version. Anyone can mint it, once per agent.

**In the protocol:** wallets and marketplaces can show an agent's progress without knowing anything about iNFTEvolution.

### 9. iNFTAttributes: facts by name

`0xa78572B180EBD53B0e3A7Fc69c031827C3050e43` · 1,653,525 gas

Gives names to things about an agent: a plain value, a THOT, another token, a contract it owns or one of its versions. If the
agent no longer holds a named item, the registry says it no longer counts.

**In the protocol:** other programs can ask one contract "what is this agent's X?". The iNFT cannot be upgraded, so this is
how agents gain new fields.

### 10. THlNK: linked knowledge

`0x0c69c928b09d9E38c781Ea93f4825876aC35dA69` · 3,228,952 gas

Collects up to 64 THOTs and records how they relate: in time, by cause, by likeness, by prediction or as one new insight.
THOTs can stay with their holders or be put inside. A THlNK is locked until its royalties are paid, and each paid move pays
the author of every THOT in it, then the curator. It has no owner.

**In the protocol:** knowledge can be combined and traded without skipping the people who wrote the parts.

### 11. THOTCommitmentRegistry: issued and revoked

`0xC4096060960c3F44AD41ae2EAF04C9ded50D062F` · 1,844,248 gas

Records commitments to 4,096-dimension embeddings from approved issuers. bankon.eth approves issuers and can mark a
commitment as revoked. The record stays, with a warning on it.

**In the protocol:** a brake for sealed intelligence. If a sealed agent has a commitment attached and it is revoked, the agent
can no longer be handed over or cloned. Open agents are not affected. No step of this build attaches one.

### 12. Connect the registry

`0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88` · 48,231 gas

`setCommitmentRegistry` on the iNFT. Until this is set, no commitment can be attached. The admin can change it later.

### 13. Give bankon.eth the pillar role

`0x88877Da0d977536504375DC79c9b36b3465ab888` · 51,217 gas

`grantRole(PILLAR_ROLE, bankon.eth)` on THOT_v3. A pillar can write a THOT in another author's name, with the author credited.
Writing your own needs no role. The admin can take the role back.

### 14, 15, 16. The founding agents

| # | Token | Name | Content root | Gas |
|---|---|---|---|---|
| 14 | 1 | savante | `0x1115bf789c0cdb1d91c8338f4ac51c968a37c7b90f8bbcc54ecccc08f58e2f55` | 333,913 |
| 15 | 2 | jaimla | `0x99f83aa73cd09d9946ebd56e75cd1336ca67728d31dcdb30e253211ac29e32c8` | 299,713 |
| 16 | 3 | luvai | `0xb48ea09bf110478032f3ddd1dab2596d576ac18bc95a5cf2b0acaaaa895c2302` | 299,713 |

Minted to bankon.eth as open, transferable agents with 4,096 dimensions. They have no picture or description yet; bankon.eth
can add that later. Their storage addresses say where the files will be. They are not proof that the files are there today.

**In the protocol:** the first three identities, fixed before the public can mint.

### 17. Open the Agency

`0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88` · 51,415 gas

`grantRole(MINTER_ROLE, Agency)` on the iNFT. This is button 3, separate from the rest, and it waits until:

- all three founding agents are held by bankon.eth;
- the admin, treasury, oracle and fee settings read back correctly;
- nothing is paused;
- the source of all ten contracts is published.

**In the protocol:** before it, this is bankon.eth's private set of contracts. After it, anyone can make agents. Taking the
role back stops new agencies, and agents already made stay made.

## What it costs a buyer

The fee follows the golden rule: φ's digits, one decimal place after the first digit of the gas cost. It is added on top and
goes to bankon.eth. 0.001 ETH of gas adds 0.000161803398874989 ETH.

For an agency of two agents on Base at 0.006 gwei:

| Part | ETH |
|---|---|
| Fee for the agency | 0.000000161803398874 |
| Fee for two agents | 0.000000323606797749 |
| **Total fee to bankon.eth** | **0.000000485410196623** |
| Gas, about 791,000 units, paid to the network | about 0.0000047 |

The gas counted is a fixed figure, not what the transaction used, so the price can be shown before signing.

## What can still be changed, and by whom

| bankon.eth can | Nobody can |
|---|---|
| Pause the iNFT and the Agency; a holder can still burn | Upgrade any of the ten contracts |
| Raise the Agency's caps | Lower the caps, or change its gas figures |
| Name minters, and change the oracle and the treasury | Reuse a content root |
| Change who receives the fees | Change the φ rule |
| Change the 5% royalty request, up to 25% | Change an agent's enforced royalty after mint |
| Approve issuers and revoke commitments | Move someone's THOT, or edit an agent's past versions |

## Known risks

- **No outside audit.** Testing and reviews so far are our own.
- **One key.** bankon.eth holds every admin role. Whoever has that key has all of the first column above. Moving the roles to
  a shared account with a delay is recommended, and is not part of this build.
- **The oracle.** Sealed agents cannot be transferred, cloned or evolved while its key is offline. Open agents do not need it.
- **The ERC-8004 registry belongs to others.** Its owner can change it. An agent's iNFT, wallet and history do not need it.
- **Data is not checked.** The chain stores hashes. It does not prove a file is available, true or any good.
- **Enforced royalties are not the default for agents.** They are for THOTs. An agent has one only if it is minted that way.
- **Seven of the ten addresses were not chosen by hand.** Six came from a search and THlNK has a plain one. They become final
  when signed.

## How it was tested

| Test | Result |
|---|---|
| Whole suite in use on Base Sepolia, 62 transactions | 43 of 43 checks |
| Rehearsal on copies of Base, Ethereum, 0G and Hedera | 180 of 180 checks |
| Launch page with its deployment record, on copies of the four chains | 30 of 30 checks on each suite |
| Minting with ERC-8004 on a copy of Base Sepolia, in a browser | 28 of 28 checks |

## Doing it

1. **Check.** Sign in as bankon.eth, press Check and read each line to accept. Nothing is signed.
2. **Deploy.** Confirm 15 transactions, one at a time. Each is tried out first and read back afterwards. If one fails it
   stops, and it continues from there next time.
3. **Save the deployment record.** The page lists every contract and transaction: address, hash, block, time, gas, cost, whether
   the chain confirms it and whether its source is published. Save it as data and as text.
4. **Read back and publish.** Every contract is compared with its build, then its source is published on Sourcify
   (`deploy/verify_sources.py suite:8453`). Publishing is permanent and needs bankon.eth's OK.
5. **Open.** One transaction.
6. **Prove it.** Buy an agency of two from an ordinary wallet, and check the fee, the agents and the caps. Register one agent in
   ERC-8004.
7. **Connect the website** to Base (`deploy/wire_site.py inft 8453`), which refuses unless the chain shows the suite is open.
   It adds the ERC-8004 registry where the chain has one.

Not part of this build: names under mindx.eth, the PYTHAI and MIND tokens, the PAI bridge, and encrypted THOTs (THOTSeal).

## Read more

- [The OVERLORD handoff](../../deploy/OVERLORD_HANDOFF.md): the record for every chain
- [The suite](../../contracts/inft4/README.md), [the Agency](../../contracts/inft4/src/Agency.md), [THOT v3 and THlNK](../../contracts/inft4/src/THOT_v3.md), [the fee](../../contracts/inft4/src/Fee.md)
- [Our own audit record](../../contracts/inft4/AUDIT.md) and [red team](../../contracts/inft4/RED_TEAM.md)
- [After the last signature](../../contracts/inft4/AFTER_SIGNATURE.md)
