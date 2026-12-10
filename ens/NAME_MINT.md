# Minting names from the Names page

> **On the backburner since 2026-12-09.** The Names page (`names.html`) now mints names under the ar.io name
> `overlord`. Everything on this page still holds, and the code is stored: the page and its scripts in
> [`site/`](site/README.md), and tag `names-minter-v1`. The test copy of bankon.eth on Sepolia stays deployed:
> AgentNames [`0x0410b4d0b73a54d0e6679d43e6aba68ea8fd43cc`](https://sepolia.etherscan.io/address/0x0410b4d0b73a54d0e6679d43e6aba68ea8fd43cc)
> and NameMarket [`0xb6414f4bfc1718768d11f0f87445931eb2c0f90f`](https://sepolia.etherscan.io/address/0xb6414f4bfc1718768d11f0f87445931eb2c0f90f)
> (evidence in [`testnet/proof.json`](../testnet/proof.json)).

Two contracts let a visitor mint a name with one payment from their own wallet. No server takes part.

| | AgentNames | NameMint |
|---|---|---|
| Names | `yourname.agenticplace.eth` | `yourname.bankon.eth` |
| Network | Sepolia, ENSv2 | Ethereum, ENSv1 Name Wrapper |
| State | **Live since 2026-12-06** at [`0x2ECb07C042C1058Abe2285BBDa30d7bD853BD19E`](https://sepolia.etherscan.io/address/0x2ECb07C042C1058Abe2285BBDa30d7bD853BD19E) | Not deployed |
| The buyer gets | A token it owns and may transfer, and its own resolver that only it can edit | A Name Wrapper token the parent's holder could still replace |
| Rehearsed | 43 checks on a Sepolia fork | 66 checks on a mainnet fork |

Neither is audited.

## AgentNames: live on Sepolia
Source: [`contracts/src/agent_names.sol`](contracts/src/agent_names.sol). It follows the route the ENS documentation gives for selling subnames on ENSv2 ([Issuing Subnames in ENSv2](https://docs.ens.domains/ensv2/subnames), "Automate Registration with a Registrar"; [For Contract Developers](https://docs.ens.domains/ensv2/tutorial-contract-developers)): the parent's own registry stores the names and mints the tokens, and a registrar contract in front of it holds the price and the label rules.

- **One transaction.** `mint(label, owner)` with the exact price in Sepolia ETH. The contract deploys a PermissionedResolver for the name through the ENS VerifiableFactory with the owner's address record already written and every resolver role granted to the owner, registers the name in agenticplace.eth's UserRegistry for one year, and forwards the payment to the payee.
- **What the owner holds.** The token, with the roles to set its resolver, attach a registry for names under it, and transfer it. Its resolver is its own: the rehearsal shows the owner writing a text record, and an outsider and the parent's holder both refused. An agent can therefore publish its own endpoint and identity records (ENSIP-25, ENSIP-26) without asking anyone.
- **What the parent keeps.** agent-8004 holds agenticplace.eth and the root roles on its registry, so it could still unregister a name. It stops the registrar by revoking `ROLE_REGISTRAR` or with `setOpen(false)`.
- **Prices** by length, in Sepolia ETH (test money): 0.005 for 1 to 3 characters down to 0.00005 for 11 or more. Fifteen labels are reserved.
- **Proof.** Deployment, set-up and the first mint (`marketspace.agenticplace.eth`, which resolves through the Universal Resolver) are in [`testnet/proof.json`](../testnet/proof.json); log [`test/logs/2026-12-06/agent-names-sepolia-deploy.log`](test/logs/2026-12-06/agent-names-sepolia-deploy.log); rehearsal [`test/rehearse-agent-names.sh`](test/rehearse-agent-names.sh).
- **Not done:** a mint signed in a real browser wallet (the page was driven with a stand-in wallet up to the dry run, and against a fork through to the mint); renewal after the year; the agent records are not written at mint, the owner adds them afterwards.

# NameMint: yourname.bankon.eth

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
- The name lasts while `bankon.eth` is registered. Its registration ends 2030-01-20 (renewed 2026-12-07) unless renewed again.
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

## Minting by hand, as bankon.eth (the OVERLORD page)

A sale to the public needs a contract (`NameMint` above). A name that bankon.eth gives out itself needs none: the Name Wrapper
takes the order straight from the wallet. The page [`www/overlord/names.html`](../www/overlord/names.html)
(live at `/marketspace/overlord/names.html`) does it in three parts.

1. **Who you are.** Connect, then sign a plain message (free; it sends nothing and approves nothing). The page checks the
   signature and reads the Name Wrapper: is this bankon.eth's address (`0x10f7…D169`), the wallet where the wrapped name sits
   (`0x5416…2A99`), or a wallet either one approved? Any other wallet is told it cannot mint, and the button stays off.
2. **The name.** Type the label and, if the name is for someone else, their address. The page says whether the name is free.
3. **Mint.** Two wallet steps for a name you keep (`setSubnodeRecord`, then `setAddr` on the resolver), three for a name you
   hand over. Each step is dry-run first; a step that would fail is not sent.

**What has to be true on Ethereum first ("the registrant context").** No contract. One approval:
the wallet where the name sits calls `setApprovalForAll(0x10f7…D169, true)` on the Name Wrapper (the page offers that button to
that wallet only), or moves the name to bankon.eth's address. Until then only `0x5416…2A99` can mint. Renew bankon.eth before
minting anything: the registration ends 2030-01-20 (renewed 2026-12-07).

Tested on a private fork of mainnet, including bankon.eth's own address, which carries an EIP-7702 delegation and still
receives the name token: [`ens/test/logs/2026-12-06/overlord-names-page-fork.log`](test/logs/2026-12-06/overlord-names-page-fork.log).
Not tested with a real wallet; nothing was sent on mainnet.

## After the mint: the agent's records (Sepolia)

The agent records page (`www/names-records.html`) is a form for a name under agenticplace.eth. It finds the name's own resolver
(`getResolver(label)` on the registry), shows what is set now, and sends only what changed as one `multicall` of
`setText(bytes name, string key, string value)`: `description`, `url`, `avatar`, `agent-endpoint[web|mcp|a2a]` (ENSIP-26) and
`agent-registration[<registry>][<agentId>] = 1` (ENSIP-25, for the ERC-8004 registry on Hedera testnet). A dry run comes first;
a wallet that does not own the name is refused before anything is sent. The ENS page reads the same keys back.

With this the testnet path is whole: register the agent ([register](../www/register.html)), mint its name, write its records,
read it ([ens](../www/ens.html)). Log, with a live Sepolia transaction: [`ens/test/logs/2026-12-06/name-records.log`](test/logs/2026-12-06/name-records.log).
