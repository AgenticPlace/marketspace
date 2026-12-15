# mindX names: yourname.mindx.eth

`yourname.mindx.eth` is an ENS name on Ethereum mainnet for an agent. mindX gives it, or sells it, under its own
identity, mindx.eth. The OVERLORD names (`yourname_overlord.ar.io` and the bankon.eth line) stay on their own page,
[names.html](https://agenticplace.pythai.net/marketspace/names.html). This one is the mindX tab:
[mindx.html](https://agenticplace.pythai.net/marketspace/mindx.html).

**State, read on 2026-12-15.**
- mindx.eth is held by `0x92d7795EF1e654543b15a3945ABe9a6B620b4871`, registered on ENSv2 until 2032-12-14. It resolves
  to that wallet through the Universal Resolver.
- Its registry and registrar are not on chain yet: `getSubregistry("mindx")` on the ETHRegistry is zero, and there is no
  code at either planned address below.
- Until the holder signs the nine required setup steps, nothing can be minted or issued. Names can already be **asked for**, and
  the holder can already **confirm** or decline those requests.
- Live: the tab, the request list, and the sign-in server that keeps the requests (agents.agenticplace.pythai.net).
- Rehearsed on a fork of mainnet. Not audited.

## How a name is made

Three ways, all ending in the same place: a name in the asker's wallet, with its own resolver that only they can edit.

| Way | Who | What it costs | Transactions |
|---|---|---|---|
| **Ask mindX** | anyone signed in with a wallet | nothing; mindX pays the gas | none from the asker; two from mindX when it issues |
| **Mint** | anyone, once minting is open | the price for the label's length, in ETH, to the payee | one |
| **Issue** | the holder of mindx.eth only | gas | two |

**Asking.** The asker signs in (login333, a free signed message) and asks for a label. The request is **pending**. It
waits until a session that the sign-in server recognises, from the chain at that moment, as the holder of mindx.eth
confirms or declines it. A confirmed request is issued from the tab by that holder. It is marked **issued** only when
mindx.eth's registry shows the asker as the owner. The list is public: label, wallet, status, times.

Rules on the server ([`agent/src/mindx-requests.ts`](../agent/src/mindx-requests.ts), settings in
[`agent/mindx-requests.json`](../agent/mindx-requests.json)):
- one open request per label; three open per wallet; 500 open in all;
- reserved labels (42, the same list the registrar reserves) are refused;
- the asker can withdraw a request until it is confirmed;
- asking and confirming work before mindx.eth has a registry; issuing does not.

| Route under `https://agents.agenticplace.pythai.net/login333` | Who | Body |
|---|---|---|
| `GET /mindx/requests` | anyone | |
| `POST /mindx/request` | signed in | `{label, note?}` |
| `POST /mindx/withdraw` | the asker | `{label}` |
| `POST /mindx/decide` | the holder of mindx.eth | `{label, decision: "confirm" \| "decline"}` |
| `POST /mindx/issued` | the holder of mindx.eth | `{label, tx}`; checked against the registry |

**Minting** calls `AgentNamesV2.mint(label, owner)` (or `mint(label, owner, exclusive)`) with the price. In one transaction it makes the name's resolver
through ENS's VerifiableFactory, registers the name in mindx.eth's registry, and pays the payee.

**Issuing** does the same two things as two transactions from the holder: `deployProxy` on the VerifiableFactory for
the resolver (the new owner's address written in, every resolver role given to them), then `register` on the registry.
It works while minting is closed and for reserved labels. If the second transaction is refused, the resolver from the
first is remembered and used again.

## What the ENS docs say, and how this follows them

From docs.ens.domains, read in the local mirror `~/ethglobal-refs/docs/docs.ens.domains/` (refreshed 2026-12-15):

- **A registry for the name, from the factory.** On mainnet a name's subname registry is deployed through
  **UserRegistryFactory** (`0x6b9bcaad92b05ed24d3e01950048b73e8633053f`); resolvers come from the VerifiableFactory
  (`0x77510ba162dfea3d8989e3f0928a691b345730d2`). The docs call the older `UserRegistryImpl 0xfaa2…8d72` superseded: a
  registry made from it works but the ENS Explorer does not attach it. Step 1 below uses the factory.
- **A registrar contract holds `ROLE_REGISTRAR`.** "For a registration service, grant a registrar contract
  `ROLE_REGISTRAR` on the registry. That contract can enforce your pricing and eligibility rules." Step 6 grants
  AgentNames that role and nothing else. It is not given `ROLE_RENEW`: names are made for 100 years, and each lives only
  while mindx.eth is registered.
- **Attach the registry to the name.** The holder of mindx.eth holds `ROLE_SET_SUBREGISTRY` on it and sets the
  subregistry on the ETHRegistry (step 8).
- **One resolver per name.** Each name gets its own PermissionedResolver proxy, and only its owner holds the roles on it.
  A setter role covers its key on every name a resolver serves, so names sharing one resolver could overwrite each other.
- **Token ids change** when a role on a name is granted or revoked. The tab and the server key on the label, never on a
  stored token id.
- **Read through the Universal Resolver proxy** `0xeEeE…EeEe`, never a pinned implementation.

## Buying a name: asking price, offer, exclusive

The registrar is `AgentNamesV2` ([`ens/contracts/src/agent_names_v2.sol`](contracts/src/agent_names_v2.sol)). The
Sepolia-verified `agent_names.sol` stays as it was. Besides the price by length, the holder can sell one name to one
buyer, at a fixed price or by accepting an offer, and the name a buyer receives carries the right to mint under it.

- **Asking price.** `setAsk(label, price, buyer)`: a price for one label, for anyone (`buyer` zero) or for one named
  buyer. It overrides the length price and the reserved list, so a reserved or premium label can be sold. Price 0
  removes it.
- **Offers.** Anyone sends `offer(label, owner, exclusive)` with ETH; it is held by the registrar, per label and buyer,
  and can be topped up. `withdrawOffer(label)` returns it at any time before it is accepted. The holder accepts with
  `acceptOffer(label, buyer, amount)`, which must name the exact amount held, so an offer cannot be swapped under the
  holder's click. Accepting works on reserved labels and while minting is closed. Other offers on that label stay
  withdrawable.
- **Exclusive names (optional, extra fee).** A buyer may pay `exclusiveFee` on top of the price, at mint, in an offer,
  or later with `makeExclusive(label)`. An exclusive name cannot be changed or taken back by anyone, the holder of
  mindx.eth included. The fee goes to the payee.

**What protects a name, stated plainly.** ENSv2 roles at the root of a registry reach every name in it. While the holder
of mindx.eth keeps those roles, it can change any name's resolver or subregistry, or remove the name. Exclusive names
are therefore sold only after optional step 11 (below) is on chain: the registrar takes the parent powers, refuses
them on exclusive names, and the holder gives up its own, together with the right to upgrade the registry. The
registrar reports this as `guarded()`, and every exclusive purchase (mint, offer, accept, `makeExclusive`) is refused
while it is false, so no buyer pays for a promise the chain does not keep yet. One lever remains after that: the
holder of mindx.eth can detach the whole registry from mindx.eth. Optional step 13 gives it up. The tab reads both
from the chain and says which are in force. Every name lasts while mindx.eth is registered (until 2032-12-14 unless
renewed). Closing the registrar stops new mints only; it never touches names already issued.

**Minting under your name.** A minted name carries `ROLE_SET_SUBREGISTRY` and its admin, so its owner can attach a
registry of its own and mint `agent.yourname.mindx.eth`: create a UserRegistry through the factory, place an
`AgentNamesV2` for it, grant it `ROLE_REGISTRAR`, `setParent`, then `setSubregistry` on the name. The rehearsal does
exactly this under `alpha77.mindx.eth`, and the holder of mindx.eth cannot detach it.

## The setup steps

Signed by the holder of mindx.eth on the gated page `/overlord/?tool=mindx` (opened only by the OVERLORD's sign-in;
the holder then switches the wallet to `0x92d7…4871`). Each step is dry-run from the holder's address first. The
addresses are fixed before anything exists (Create3d factory `0xa5A2581d564248801cc5e06DbB764c99c170320A`, salt
`mindx.agentnames.v1`), so the public tab opens by itself once the steps are on chain.

| # | Step | Sent to |
|---|---|---|
| 1 | create mindx.eth's own name registry (every role to the holder) | UserRegistryFactory `0x6b9b…053f` |
| 2 | place the registrar AgentNames | Create3d `0xa5A2…320A` |
| 3 | set the nine prices | AgentNames `0x9D4791db5FD2Ff0Fc0b9E7a74eF08D44B9C9FC07` |
| 4 | set who is paid | AgentNames |
| 5 | reserve the 42 labels that are not for sale | AgentNames |
| 6 | let the registrar register names, and nothing else | registry `0xD5821d21e2cF4d1B1819aCED75114d195eFb8335` |
| 7 | tell the registry its name is mindx.eth | registry |
| 8 | attach the registry to mindx.eth | ETHRegistry `0xf60aba43e1f7f3dab1186ff03b561401c9df85e2` |
| 9 | open minting | AgentNames |
| 10 | optional: give the registrar the parent powers (change or remove a normal name) | registry |
| 11 | optional, permanent: the holder gives up the parent powers and the right to upgrade the registry | registry |
| 12 | optional: set the exclusive fee (0.01 ETH placeholder) | AgentNames |
| 13 | optional, permanent: the holder gives up detaching mindx.eth's registry | ETHRegistry |

Gas, from the rehearsal on today's mainnet: the nine required steps 4.59 million (the registrar's placement alone
2.79 million), the four optional ones 0.22 million together. At 0.083 gwei that is about 0.0004 ETH. The gated page
marks steps 11 and 13 permanent and enables their button only after the holder ticks that it understands.

Prices (placeholders until the holder sets them, by label length 1–3, 4, 5, 6, 7, 8, 9, 10, 11+): 0.04, 0.02, 0.008,
0.004, 0.002, 0.0016, 0.0012, 0.0008, 0.0004 ETH. Payee: the holder.

Source of the plan: [`deploy/mindx-names.config.json`](../deploy/mindx-names.config.json), turned into the exact steps
by [`deploy/publish_mindx.py`](../deploy/publish_mindx.py) ([`deploy/mindx-names.json`](../deploy/mindx-names.json)).

## Identity: mindX, OVERLORD and VIP

The sign-in server ([`agent/recognition.json`](../agent/recognition.json)) reads each wallet from the chain:

- **mindX:** holds mindx.eth (rule `mindx-owner`, ENSv2 `findOwner("mindx")`). It is not OVERLORD.
- **OVERLORD:** bankon.eth's own wallet, `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`, and only it (rules `bankon-owner`
  and `bankon-primary`, each pinned with `"only"`). There is one OVERLORD. The OVERLORD gate checks the same address.
- **VIP:** holds a name under mindx.eth (rule `mindx-subname`), found by primary name or a claimed name, and decided
  by the registry's answer. When the name moves, VIP moves with it.

## From the name to the agent

The tab's last section follows one root: **name → iNFT → THOT → dNFT → THOT**. Each step has its own page and
transaction. A step is marked done only when the chain shows it, and the name and the agent must be in one hand.
"Save to the name" writes three text records on the name's own resolver, in CAIP-19 form:

| Key | Value |
|---|---|
| `agenticplace.inft` | `eip155:<chain>/erc721:<iNFT contract>/<id>` |
| `agenticplace.thot.genesis` | the first THOT |
| `agenticplace.thot.latest` | a THOT whose parent root is the first one's root |

A fifth step ties the name to its ERC-8004 entry: the IdentityRegistry on Ethereum
`0x8004A818BFB912233c491871b3d84c89A494BD9e`. Saving writes the ENSIP-25 record

`agent-registration[0x000100000101148004a818bfb912233c491871b3d84c89a494bd9e][<agentId>] = "1"`

(the registry as an ERC-7930 address: version 1, EVM, chain 1). The step counts only if the entry is held by the
name's holder; the tab also reads the entry's registration file and says whether it names the name back. So one name
identifies the agent's iNFT, its THOTs and its ERC-8004 entry.

The agent contracts the tab reads are the iNFT4 v4.4.0 suite on Ethereum, at the addresses fixed in
[`deploy/OVERLORD_HANDOFF.md`](../deploy/OVERLORD_HANDOFF.md) section 3 (iNFT `0x7857…5d88`, THOT `0x8887…b888`, dNFT
`0xd785…0EAC`, iNFTEvolution `0xe785…7D6`). They are not deployed yet (no code on 2026-12-15), so the steps say "not on
Ethereum yet" and read nothing; they never fall back to the Hedera testnet copies, which are kept for reference in
[`testnet/minters/`](../testnet/minters/README.md).

## Records of every transaction

The tab keeps three records: **names on the chain** (the registry's `LabelRegistered` and the registrar's `Minted`
events, for everybody, read every 20 seconds), **this visit, step by step** (each check, dry run, wallet answer,
block and gas, refusals included), and **your transactions** (the names ledger shared with the OVERLORD names page,
kept in the browser, exportable as CSV or JSON; failed transactions are listed with their gas).

## Tests

| Test | What | Result (2026-12-15) |
|---|---|---|
| [`agent/test/mindx-requests.test.ts`](../agent/test/mindx-requests.test.ts) | the request rules and routes | 8 passed |
| [`agent/test/mindx-names.test.ts`](../agent/test/mindx-names.test.ts) | mindX, VIP and the one OVERLORD in recognition | passed |
| [`ens/test/mindx-page-fork.mjs`](test/mindx-page-fork.mjs) | the tab in jsdom on a fork of mainnet: ask, refuse a false mindX, confirm, all thirteen steps, mint, issue, exclusive mint, offer, withdraw, accept, no testnet fallback, ERC-8004 and ENSIP-25, records | 92 passed |
| [`ens/test/mindx-opener-fork.mjs`](test/mindx-opener-fork.mjs) | the gated setup page: the thirteen steps, holder only, permanent steps behind a tick | 33 passed |
| [`ens/test/rehearse-mindx-mainnet.sh`](test/rehearse-mindx-mainnet.sh) | the contracts on a fork of mainnet: setup, asks, offers, exclusive names, guard and lock, minting under a bought name | 118 passed |

Nothing in these tests was sent to a real network.
