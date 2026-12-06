# ens/contracts: NameDesk

One contract, [`src/name_desk.sol`](src/name_desk.sol): it registers subnames of **one** wrapped ENS name and can do nothing else. It is how the agent's [name desk](../NAME_DESK.md) offers `yourname.bankon.eth` while `bankon.eth` is an ENSv1 name in the NameWrapper.

**Not deployed on any network.** Rehearsed on a local fork of Ethereum mainnet on 2026-12-06: 36 checks pass ([`../test/logs/2026-12-06/rehearse-name-desk.log`](../test/logs/2026-12-06/rehearse-name-desk.log)).

## How it follows the ENS documentation
It is the pattern of the ENS guide "Creating a Subname Registrar" (docs.ens.domains/wrapper/creating-subname-registrar), written in-house with no imports:
1. the holder of the parent keeps the name and calls `setApprovalForAll(NameDesk, true)` on the NameWrapper;
2. `register` creates the subname held by the contract, writes its address record on the Public Resolver, then hands the subname to its owner with a second `setSubnodeRecord`;
3. the contract is an ERC-1155 receiver, because the NameWrapper mints the subname to it for a moment.

Payment is not in the contract. The agent's desk takes it over x402 before it calls `register`.

## What it can and cannot do
| | |
|---|---|
| `register(label, owner)` | only the desk account; only a label of 3 to 63 characters of `a-z 0-9 -`; only when nothing exists at that name |
| `setDesk(address)` | only the account that holds the parent in the NameWrapper now; `address(0)` closes the desk |
| Not possible | transferring, unwrapping, renewing or changing the parent; burning a fuse; replacing or removing an existing subname. There is no function for any of these |
| Owner, upgrade | none. Control follows the parent name: whoever holds it names the desk |

The holder stops everything at any time, either with `setDesk(address(0))` or by revoking the approval on the NameWrapper. Names already registered stay with their owners.

## What a buyer should know
- **The approval is wide; the code is narrow.** `setApprovalForAll` covers every wrapped name the holder has. The contract is written to touch only the one parent fixed at deployment, and that cannot be changed.
- **A subname is as permanent as the parent's holder makes it.** `bankon.eth` is not Locked, so subnames are created with no fuses and the holder of `bankon.eth` can still replace or remove one. Guaranteeing otherwise needs the parent Locked, which is irreversible and is the operator's decision.
- **A subname cannot outlive `bankon.eth`**, whose registration ends 2027-01-20 unless renewed.
- An owner that is a contract unable to receive ERC-1155 tokens makes `register` revert.

## ENSv1 or ENSv2
The ENS documentation says new projects should build on ENSv2, where a name's own registry gives a registrar the register role. This project does that for `agenticplace.eth` (Sepolia). `bankon.eth` is still an ENSv1 name; moving it to ENSv2 is one-way. NameDesk serves it where it is today. After a migration the desk needs only a configuration change (`kind: "ensv2"`), and this contract is no longer used.

ENSv2 also allows subnames with no token at all, as records in the parent's resolver. That is cheaper, but the buyer owns nothing; it is not built here.

## Build and rehearse
```bash
cd ens/contracts && forge build --offline      # no libraries, nothing to install
ens/test/rehearse-name-desk.sh                 # anvil fork of mainnet; nothing is sent to mainnet
```
Gas measured on the fork: deployment 842,101; one registration about 250,000.

## To put it on sale (each step is the operator's)
1. Deploy NameDesk on Ethereum with the NameWrapper, the ENS registry, the Public Resolver and `namehash(bankon.eth)`. Needs ETH and an OK.
2. From the holder of `bankon.eth`: `setApprovalForAll(NameDesk, true)` on the NameWrapper, and `setDesk(<the agent's account>)` on NameDesk. The holder's signatures.
3. Set `desk` and `enabled: true` on the `bankon.eth` offer in `agent/market.json`.
4. Decide what the names are paid in. The agent's rails today are test money (Base Sepolia USDC, Hedera testnet HBAR); a real name on Ethereum should not be sold for test money without that being a deliberate choice.
