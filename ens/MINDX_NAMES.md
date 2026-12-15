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
- Until the holder signs the nine setup steps, nothing can be minted or issued. Names can already be **asked for**, and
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

**Minting** calls `AgentNames.mint(label, owner)` with the price. In one transaction it makes the name's resolver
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

## The nine setup steps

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

The iNFT, THOT and dNFT contracts are on Hedera testnet today.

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
| [`ens/test/mindx-page-fork.mjs`](test/mindx-page-fork.mjs) | the tab in jsdom on a fork of mainnet: ask, refuse a false mindX, confirm, the nine steps, mint, issue, records | 73 passed |
| [`ens/test/mindx-opener-fork.mjs`](test/mindx-opener-fork.mjs) | the gated setup page: the nine steps, holder only | 23 passed |
| [`ens/test/rehearse-mindx-mainnet.sh`](test/rehearse-mindx-mainnet.sh) | the contracts on a fork of mainnet | 48 passed |

Nothing in these tests was sent to a real network.
