# PAIin: AR comes in, credited in PAI

**Draft. Unaudited. Not deployed.** Written 2027-01-01.

PAI is the unit: 1 PAI = 1 USDC. **PAIin** is value coming in, here AR. **PAIout** is value going out, and is not built
beyond PaiMint's own withdrawal of PAI. **PAImint** is the collection from the service of minting. None of these is a
bank rail: an onramp or offramp, with a bank on one side, is something else.

## How a payment goes

1. The client sends AR to one Arweave address. Three tags say what it is (`App-Name: PAIin`), which chain and contract it is for (`PAIin-To`), and which account to credit (`PAIin-Payer`).
2. Each watcher checks it alone: that the id is the hash of the signature, and that the signature covers the amount, the address and the tags. Two Arweave gateways must name the same block, 15 or more deep.
3. Each watcher prices AR as the median of five markets. Three must answer and agree within 2%. A watcher signs only if the proposed price is within 1% of its own.
4. With enough signatures from both benches, anyone delivers the receipt. PAIin pays PAI from its float into the client's PaiMint balance. Each AR payment counts once.

## Who can do what

| Who | What |
|---|---|
| anyone | deliver a signed receipt; add PAI to the float |
| both benches of watchers | sign that a payment happened, and its price |
| OVERLORD | set the smallest and largest payment, the price band and the day's limit; pause; take the float back. It cannot credit anyone without the watchers |

## What a client relies on

Between sending AR and being credited, the client relies on the watchers to sign and the OVERLORD to keep the float
filled. The contract cannot return AR. If both benches lied together, the loss is held to the price band, the largest
payment, the day's limit and the float.

## What the OVERLORD carries

The AR that arrives and the PAI that leaves are in different places. Until the AR is sold, its price can move. The AR
address, the float and selling the AR are the OVERLORD's to run.

## The parts

| File | What |
|---|---|
| `src/PAIin.sol`, `test/PAIin.t.sol` | the contract, and 10 tests |
| `paiin/arweave.mjs`, `paiin/price.mjs` | check a payment; price AR |
| `paiin/watch.mjs` | one watcher. Its key stays in Foundry's encrypted keystore |
| `paiin/check.test.mjs` | 15 checks on real payments from the Arweave network |
| `paiin/e2e.mjs` | 11 checks of the whole way on a local chain, with the bridge's own PAIVerifier and three watchers |

## Before it can open

1. PAI, PaiMint and a PAIVerifier with seated benches on the chain. PAI is not on any mainnet yet.
2. An Arweave address to receive on. It is fixed in the contract.
3. Watchers run by different people or on different machines. Run on one machine they are one watcher.
4. A review of this contract by someone who did not write it, then a run on a test network.
5. Terms set, float filled, and `paiin.json` filled in with `open: true`.

`node ready.mjs` says which of these still stand in the way. The review, the test network run and who runs the watchers
are written in `ready.json`, and a review counts only for the exact source it names. When every line holds,
`node ready.mjs --include` adds both contracts to contract.builder as a locked suite, and not before.

Not handled: payments without the tags, and payments from Arweave wallets that do not use a 4096-bit RSA key. Both
arrive, and have to be settled by hand.
