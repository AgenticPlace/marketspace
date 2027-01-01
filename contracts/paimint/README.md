# PaiMint: the prepaid balance for paimint as a service

**Draft. Unaudited. Not deployed.** Written 2026-12-24.

A client deposits PAI once and pays for many small uses (a paid publish to Arweave, a name from the desk, a THOT
anchor) by signing vouchers that cost no gas. The service settles the newest voucher when it chooses; one
transaction covers every use since the last. The phi fee (16.18% on top of the price) is taken at settlement, waits in the contract until collected, and goes
whole to the OVERLORD in one transfer; bankon.eth allocates it onward from its own wallet.

- `src/PaiMint.sol`: the contract, zero imports. Its header says who can do what.
- `test/Ready.t.sol`: random use in any order (PaiMint always holds exactly what it owes), every refusal, and that account code turned on after signing (EIP-7702) cannot disown a voucher.
- `ready.mjs`, `ready.json`: what still stands between these contracts and production. Read [PAIin.md](PAIin.md).
- `test/PaiMint.t.sol`: 11 tests, one of them fuzzed (money in = balances + earnings + fees).

## The parts

| Part | What it is |
|---|---|
| Deposit | `deposit(amount)` or `depositFor(payer, amount)`, after an ERC-20 approval. A token that keeps a fee on transfer is refused. |
| Voucher | EIP-712 `Voucher(address payer, bytes32 service, uint256 total)`: all the payer has spent on that service, fee included. Totals only grow, so the newest replaces the rest and none is used twice. Contract wallets sign by ERC-1271. |
| Settle | `settle(payer, service, total, signature)`, by anyone. Pays `total` less what was settled before, as far as the balance goes. |
| Way out | `askWithdraw(amount)`, then `withdraw()` after one day. Vouchers settled in between come first. |
| Collection | `collect(service)` pays the payee; `collectFees()` pays the OVERLORD. Anyone may call; the money goes only to those addresses. |
| Registry | `setService(id, payee, active, label)` by the OVERLORD. A new service is one entry, not a new contract. |
| Module | `moduleId()` = `keccak256("pythai.paimint")`, `moduleVersion()` = 1, ERC-165 `supportsInterface(IPaiMintModule)`: a registry can list and check it. It needs no registry to work. |

## Decisions still open (the OVERLORD's)

1. **The token.** PAI as deployed on the target chain, or USDC until PAI is live there. Fixed at construction.
2. **The delay.** One day, a constant. Longer protects the service, shorter the client.
3. **Who holds the vouchers.** A service must keep each payer's newest voucher until it settles; a lost voucher is
   lost income. This needs a small server (the name desk on mindX is the natural home).
4. **Credit risk on purpose.** If a balance is short, the service has already delivered. The service should check
   `owing()` before serving.
5. **How a paid publish reaches Turbo.** Turbo is not paid by this contract. The service pays Turbo from its own
   credits and is repaid here: that is our own upload lane, a service to build.

## Not done

No audit, no deployment, no Create3d salt, no script, no client code in the minter, no voucher server. The
contract is the OVERLORD's to deploy.

## Run the tests

`forge-std` is expected at `../lib/forge-std` (a submodule of this repository):

```
git submodule update --init contracts/lib/forge-std
forge test
```
