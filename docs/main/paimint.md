# Paying in PAI: paimint

**PAI** is our unit of account: 1 PAI is 1 USDC. **paimint** is paying for a mint in PAI from a balance you deposit once. This chapter says what is true today, and what paimint is.

## Today: shown in PAI, paid in the chain's own coin

Every page shows its total in PAI, so that one number can be compared across chains. The payment itself is signed in the asset the contract takes:

| What you mint | Shown in | Paid in |
|---|---|---|
| A mindx.eth name | PAI | ETH, on Ethereum, to the prefix minter |
| An iNFT, a THOT, a dNFT, a listing | PAI | ETH on Base, for gas and any price |
| A name under bankon.ar.io | PAI | SOL, for the deposit and the fee |

The PAI figure is the asset's US dollar price divided by USDC's, read at that moment. Your wallet shows the amount you really sign.

## paimint: one deposit, many mints

**PaiMint is a draft. It is not deployed and not audited.** Its source is public: [PaiMint, the whole contract](src-paimint.html).

It is for many small payments: a page published to Arweave, a name, a THOT anchor. Paying for each on chain would cost more in gas than some of them are worth.

| Step | Who | What happens | Gas |
|---|---|---|---|
| 1. Deposit | you | PAI moves from your wallet into the contract, as your balance | one transaction |
| 2. Use | you | for each mint you sign a **voucher**: "I have spent this much in all on this service" | none |
| 3. Settle | the service, or anyone | the newest voucher is presented once; it pays for every use since the last | one transaction, paid by the service |
| 4. Collect | anyone | what a service earned goes to its payee; the fee goes to the OVERLORD | one transaction |
| Way out | you | ask to withdraw, then take the money after one day | two transactions |

A voucher's total only grows. The newest one replaces every older one, and none can be used twice.

## The fee

A voucher's total is what you pay, fee included. The fee is 16.18% on top of the service's price.

| The service's price | The fee | You pay |
|---|---|---|
| 1 PAI | 0.1618 PAI | 1.1618 PAI |
| 10 PAI | 1.618 PAI | 11.618 PAI |

The fee waits in the contract until it is collected, then goes whole to bankon.eth.

## Who can do what

| Who | Can | Cannot |
|---|---|---|
| Anyone | deposit, for themselves or another; settle a voucher that carries the payer's signature | |
| You, the payer | ask for, cancel and take a withdrawal | take back what a signed voucher already promised |
| A service's payee | receive what the service earned | |
| The OVERLORD | add a service, change it, switch it off | touch a balance, change the fee, the token or the delay, or upgrade the contract |

The one-day delay is there so a service can settle what you already signed before your money leaves. If your balance is short at settlement, the service is paid as far as the balance goes; it has already delivered, so a service checks what is owed before it serves.

## What is still to decide and to build

- **The token.** It is fixed when the contract is deployed: PAI where PAI is live on that chain, or USDC until then.
- **A voucher keeper.** A service must keep each payer's newest voucher until it settles. That needs a small server, which is not built.
- **The pages.** No minter sends a voucher today. Nothing on the site takes a deposit.
- **Deployment** is the OVERLORD's signature, after a review.

Until then, every price you see in PAI is paid as the table at the top says. PAI crossing between Base and Hedera is a separate matter. That crossing is the proof of PAIbridge, and Base and Hedera are its chains because the first crossing was made between them: see [The PAI bridge](bridge.md).
