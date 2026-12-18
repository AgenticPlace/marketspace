# ens/contracts: NameEscrow, mintPAI and NameDesk

**SovereignNames** (`src/sovereign_names.sol`) is the minter for `yourname.mindx.eth` on Ethereum, not deployed yet. It grew from AgentNames: names their owners can make sovereign for a fee, payments held until they are redeemed, and names that resolve on every EVM chain. See [sovereign_names.md](src/sovereign_names.md).

Two more contracts mint a name straight from the buyer's wallet and are described in [NAME_MINT.md](../NAME_MINT.md): **AgentNames** (`src/agent_names.sol`, ENSv2 registrar, live on Sepolia at `0x2ECb07C042C1058Abe2285BBDa30d7bD853BD19E`) and **NameMint** (`src/name_mint.sol`, for `bankon.eth` in the ENSv1 Name Wrapper, not deployed).

Three contracts make the `yourname.bankon.eth` offer of the agent's [name desk](../NAME_DESK.md). None imports anything. **NameEscrow and mintPAI are live on Base Sepolia since 2026-12-06** (`0xb51aee635743Ba1628faAbD833d08D2EfBBA614F` and `0x5F703253C2002A239d4AE4121d287eD886a2A9FA`, [addresses](../deployments/84532.json)); NameDesk is not deployed on any network.

| Contract | Chain it is for | What it does |
|---|---|---|
| [`src/name_escrow.sol`](src/name_escrow.sol) | where PAI is (Base) | takes the payment in PAI and holds it while the request is pending; the approver accepts or rejects |
| [`src/mint_pai.sol`](src/mint_pai.sol) | the same chain as the escrow | takes USDC, the chain's coin or a Uniswap-swappable token, turns it into PAI, and pays the escrow for the buyer |
| [`src/name_desk.sol`](src/name_desk.sol) | where `bankon.eth` is (Ethereum) | registers the accepted name; can do nothing else |

## NameEscrow: pay, pending, accept or reject

| Length | Price, paid once |
|---|---|
| 1 to 3 characters | 100 PAI |
| 4 characters | 50 PAI |
| 5 characters | 20 PAI |
| 6 characters | 10 PAI |
| 7 characters | 5 PAI |
| 8 characters | 4 PAI |
| 9 characters | 3 PAI |
| 10 characters | 2 PAI |
| 11 or more | 1 PAI |

1 PAI is 1 USDC. The nine prices are fixed at deployment and cannot be changed afterwards.

1. **Request.** The buyer allows the escrow to take the price, then calls `request(label, owner)`. (`requestFor(label, owner, refundTo)` is the same, paid by one address for another; mintPAI uses it.) The PAI moves into the escrow and the request is pending. One pending request per label; a sold label cannot be requested again.
2. **Decide.** Only the approver can call `accept(id)` or `reject(id)`. The approver is set at deployment to the wallet `bankon.eth` resolves to, `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`.
   - **Accept:** the payment goes to the payee (the approver, unless it names another address).
   - **Reject:** the whole payment goes back to the address that paid, and the label is free again.
3. **No decision.** After 7 days the requester calls `withdraw(id)` and takes the whole payment back. The approver cannot prevent this.

Those are the only three ways money leaves the contract. The approver has two more powers and no others: name another payee, and offer the approver role to another address, which must accept it.

Rehearsed on a local chain on 2026-12-06 with a test token in place of PAI: 66 checks pass ([`../test/logs/2026-12-06/rehearse-name-escrow.log`](../test/logs/2026-12-06/rehearse-name-escrow.log)). A request cost about 223,000 gas, an acceptance 93,000, a rejection 51,000.

**What it does not do:** it cannot see Ethereum, so it does not know whether a name is free there and it does not register anything. The approver checks before accepting (the page shows availability beside each request), and the name is registered through NameDesk afterwards. If a request is accepted and the registration then fails, the payment has already gone to the payee and a refund is the approver's to send.

## mintPAI: pay with something other than PAI
PAI is what pays; mintPAI makes the PAI. It is named by the project's rule for anything built on PAI (`swapPAI`, `mintPAI`).

| Function | What comes in | How it becomes PAI |
|---|---|---|
| `payWithPAI(label, owner)` | PAI | it already is |
| `payWithUSDC(label, owner)` | USDC, exactly the price | the CreditWell, 1 USDC for 1 PAI |
| `payWithCoin(label, owner, path, amountIn, deadline)` | the chain's coin (ETH on Base) | swapped to USDC on Uniswap v3 and deposited, through the live `swapPAI` |
| `payWithToken(label, owner, path, amountIn, deadline)` | any token with a Uniswap v3 path to USDC | the same |

- Exactly the price goes into the escrow, as a request made **for the payer**: a rejection or a late withdrawal pays the payer, in PAI, which the CreditWell redeems for USDC at 1:1.
- A swap that gives more than the price returns the rest to the payer as PAI in the same transaction. A swap that gives less reverts, and nothing is taken.
- mintPAI holds nothing between calls and has no owner and no setting.

Rehearsed on a fork of Base Sepolia on 2026-12-06 against the live CreditWell, swapPAI, PAI, Circle's test USDC and the Uniswap USDC/WETH pool: 27 checks pass ([`../test/logs/2026-12-06/rehearse-mint-pai.log`](../test/logs/2026-12-06/rehearse-mint-pai.log)). Paying in ETH cost about 490,000 gas.

**What it is not:**
- **Not HBAR.** Paying in HBAR needs an escrow on Hedera and a swap into hbarPAI there; that is not built.
- **Not the Uniswap v4 hook.** The swap is Uniswap v3 through `swapPAI`. The project's v4 hook is not deployed and is not on this path.
- **Not x402.** x402 settles a payment at once, so it cannot hold one pending; names sold over x402 are the `agenticplace.eth` ones.

## FreeNames: the resolver for the free tier
[`src/free_names.sol`](src/free_names.sol) is set as the parent name's resolver. A lookup for the parent itself is passed to the resolver that held its records. A lookup for an unregistered subname of 10 or more characters (a-z, 0-9) is sent to the gateway through CCIP-Read (ERC-3668), and the answer is accepted only with the signer's signature over the resolver's address, the chain id, an expiry, the request and the result. Everything else is refused on chain. The owner can change the signer and the gateway addresses, in two steps for ownership. See [`../NAME_DESK.md`](../NAME_DESK.md#free-and-paid-two-tiers-with-different-promises).

## NameDesk

[`src/name_desk.sol`](src/name_desk.sol) registers subnames of **one** wrapped ENS name and can do nothing else. It is how the agent's [name desk](../NAME_DESK.md) offers `yourname.bankon.eth` while `bankon.eth` is an ENSv1 name in the NameWrapper.

Rehearsed on a local fork of Ethereum mainnet on 2026-12-06: 37 checks pass ([`../test/logs/2026-12-06/rehearse-name-desk.log`](../test/logs/2026-12-06/rehearse-name-desk.log)).

### How it follows the ENS documentation
It is the pattern of the ENS guide "Creating a Subname Registrar" (docs.ens.domains/wrapper/creating-subname-registrar), written in-house with no imports:
1. the holder of the parent keeps the name and calls `setApprovalForAll(NameDesk, true)` on the NameWrapper;
2. `register` creates the subname held by the contract, writes its address record on the Public Resolver, then hands the subname to its owner with a second `setSubnodeRecord`;
3. the contract is an ERC-1155 receiver, because the NameWrapper mints the subname to it for a moment.

Payment is not in this contract; NameEscrow takes it.

### What it can and cannot do
| | |
|---|---|
| `register(label, owner)` | only the desk account; only a label of 1 to 63 characters of `a-z 0-9 -`; only when nothing exists at that name |
| `setDesk(address)` | only the account that holds the parent in the NameWrapper now; `address(0)` closes the desk |
| Not possible | transferring, unwrapping, renewing or changing the parent; burning a fuse; replacing or removing an existing subname. There is no function for any of these |
| Owner, upgrade | none. Control follows the parent name: whoever holds it names the desk |

The holder stops everything at any time, either with `setDesk(address(0))` or by revoking the approval on the NameWrapper. Names already registered stay with their owners.

## What a buyer should know
- **The approval is wide; the code is narrow.** `setApprovalForAll` covers every wrapped name the holder has. The contract is written to touch only the one parent fixed at deployment, and that cannot be changed.
- **A subname is as permanent as the parent's holder makes it.** `bankon.eth` is not Locked, so subnames are created with no fuses and the holder of `bankon.eth` can still replace or remove one. Guaranteeing otherwise needs the parent Locked, which is irreversible and is the operator's decision.
- **"Lifetime" means the lifetime of `bankon.eth`.** A subname has no expiry and no renewal fee of its own, and it cannot outlive `bankon.eth`, whose current registration ends 2030-01-20. It lasts for as long as `bankon.eth` keeps being renewed.
- An owner that is a contract unable to receive ERC-1155 tokens makes `register` revert.

## ENSv1 or ENSv2
The ENS documentation says new projects should build on ENSv2, where a name's own registry gives a registrar the register role. This project does that for `agenticplace.eth` (Sepolia). `bankon.eth` is still an ENSv1 name; moving it to ENSv2 is one-way. NameDesk serves it where it is today. After a migration the desk needs only a configuration change (`kind: "ensv2"`), and this contract is no longer used.

ENSv2 also allows subnames with no token at all, as records in the parent's resolver. That is cheaper, but the buyer owns nothing; it is not built here.

## Build and rehearse
```bash
cd ens/contracts && forge build --offline      # no libraries, nothing to install
ens/test/rehearse-name-escrow.sh               # local chain, test token in place of PAI
ens/test/rehearse-mint-pai.sh                  # anvil fork of Base Sepolia; nothing is sent there
ens/test/rehearse-name-desk.sh                 # anvil fork of mainnet; nothing is sent to mainnet
```
Gas measured on the fork: deployment 842,101; one registration about 250,000.

## To put it on sale (each step is the operator's)
0. (Done on Base Sepolia, 2026-12-06, with `ens/scripts/deploy-escrow-base-sepolia.sh`.) Deploy NameEscrow where PAI is, with the PAI address, the approver and the nine prices, and set its address as `escrow.address` on the offer. On Base Sepolia this costs test ETH only; it still needs an OK. Then deploy mintPAI beside it (the escrow, the CreditWell, swapPAI) and set `escrow.mint.address`.
1. Deploy NameDesk on Ethereum with the NameWrapper, the ENS registry, the Public Resolver and `namehash(bankon.eth)`. Needs ETH and an OK.
2. From the holder of `bankon.eth`: `setApprovalForAll(NameDesk, true)` on the NameWrapper, and `setDesk(<the agent's account>)` on NameDesk. The holder's signatures.
3. Set `desk` and `enabled: true` on the `bankon.eth` offer in `agent/market.json`.
4. Decide what the names are paid in. PAI exists only on testnets today (basePAI on Base Sepolia, hbarPAI on Hedera testnet), so until PAI is on a mainnet a real `bankon.eth` name would be sold for test money. That should be a deliberate choice.
5. The approver in the escrow is the wallet `bankon.eth` resolves to (`0x10f7…D169`); the wrapped name itself is held by `0x5416…2A99`, which is the wallet that approves NameDesk. Both are needed.
