# The Turbo test service: trying a page before it is permanent

Read on 2026-12-24. Figures marked *live* were read from the services that day; figures marked *docs* are from
ar.io's documentation (docs.ar.io/build/testnet, read 2026-09-10) and were not measured here.

## What it is

Turbo is ar.io's upload service. It has two instances:

| | Mainnet | Test service |
|---|---|---|
| Upload | `https://upload.ardrive.io` | `https://upload.services.ar-io.dev` |
| Payment | `https://payment.ardrive.io` | `https://payment.services.ar-io.dev` |
| Gateway that opens the result | `turbo-gateway.com` (also `arweave.net`, `ar.io`) | `ar-io.dev` only |
| What is stored | Arweave, for good | a test store, deleted after about 3 days (*docs*) |
| Names (ArNS) | Solana mainnet | Solana devnet; mainnet names cannot point at it |

A page sent to the test service is a real upload with a real id, opened at `https://ar-io.dev/<id>/`. It is not
on Arweave, mainnet gateways do not have it, and it disappears. That makes it the place to check that a folder
publishes and opens as expected before anything permanent is made.

## Limits (*live*, from each service's `/v1/info`)

| | Mainnet | Test service |
|---|---|---|
| Largest free item | 107,520 bytes (105 KiB) | 5,242,880 bytes (5 MiB) |
| Free bytes for one signing address, for good | 10,485,760 (10 MiB) | 104,857,600 (100 MiB) |
| Free bytes for one network address (IP), for good | 10,485,760 (10 MiB) | 104,857,600 (100 MiB) |

Notes on these:

- **An item is one file as signed**: the file's bytes plus its tags and a 116-byte header. A 105,000-byte file
  with two tags fits on mainnet; a 107,000-byte file does not.
- **The mainnet allowance per network address is the one that matters to the minter.** The minter signs free
  files with a key made in the browser for one publish, so the per-address allowance starts fresh each time. The
  per-IP allowance does not: one connection can publish about 10 MiB free in total, then Turbo asks for payment
  (the minter shows Turbo's refusal). A typical name page is 10 to 120 KB, so that is roughly 85 to 1,000 pages.
  The minter's editor sends only the files that changed, which stretches it further.
- **The test service's bigger item limit hides a problem.** A 300 KB file is free on the test service and paid on
  mainnet. The minter says so in test mode ("Free: every file is under 5.00 MB"); read the mainnet plan before
  publishing for real.
- Both limits are the services' to change. The minter reads `/v1/info` on every load and uses what it says.

## Using it from the minter

Add `?turbo=test` to the minter's address:

```
https://agenticplace.pythai.net/marketspace/names.html?turbo=test
https://agenticplace.pythai.net/marketspace/names.html?turbo=test&edit=tv
```

What changes in test mode:

1. **Publish** sends the files to the test service. The result opens on `ar-io.dev`. No wallet is asked for free
   files.
2. **MINT or CHANGE stops after its check.** The mint is simulated against the real name on Solana mainnet (a dry
   run: nothing is signed, nothing is sent), and the page reports whether it would pass. It never signs, because
   a permanent name must not point at a page that will be deleted.
3. **Editing a live page** (`&edit=name`) reads the name's live files from the mainnet gateway and sends all of
   them to the test service, since the test service does not hold them. On mainnet only the changed files are sent.
4. Paid files use test money: USDC on Base Sepolia (`0x036CbD53842c5426634e7929541eC2318f3dCF7e`), paid to the
   address the test service names. An offer that differs from the one in `arns-mint.json` is refused.
5. "Published from this browser" marks test pages, and they cannot be used for a mainnet mint.

A full run checked on 2026-12-24: the live page of `tv_overlord` (4 files, 114 KB) loaded into the editor, its
title changed, published free to the test service as `bOW8iIOqTq4XEPhVfIy9X3X145P89LjRtmrgfGUKp8k`, and the
change passed its dry run as the owner. Nothing was signed.

## Using it from code

`@ardrive/turbo-sdk`, pointed at the test service:

```js
import { TurboFactory } from '@ardrive/turbo-sdk';
const turbo = TurboFactory.authenticated({
  privateKey, token: 'solana',
  uploadServiceConfig: { url: 'https://upload.services.ar-io.dev' },
  paymentServiceConfig: { url: 'https://payment.services.ar-io.dev' },
});
const { id } = await turbo.uploadFile({ file, dataItemOpts: { tags: [{ name: 'Content-Type', value: 'text/html' }] } });
// opens at https://ar-io.dev/<id>
```

Without the SDK, as the minter does it: sign an ANS-104 data item and `POST` its bytes to
`<upload>/v1/tx/solana` with `content-type: application/octet-stream`. The answer's `id` must equal the id of the
item that was signed.

For files over the free size on the test service, the faucet at `faucet.services.ar-io.dev` gives test credits
(one sign-in, then it can be scripted) (*docs*).

## What the test service does not tell you

- **Whether a mainnet gateway will serve the page.** It is a different store. After a real publish, open
  `https://turbo-gateway.com/<id>/`; `arweave.net` and `ar.io` follow within minutes.
- **Whether a name resolves.** Test names live on Solana devnet and need 8 characters or more (*docs*); the minter
  does not mint them. The minter's dry run checks the mainnet mint instead.
- **Verification headers.** `x-ar-io-verified: false` is expected on `ar-io.dev` (*docs*).
- **Cost on mainnet.** See the limits table: a file that is free here may be paid there.

## Where this is set

`arns-mint.json`, keys `turbo` and `turboTest` (upload, payment, gateway, and the x402 offer the page will sign).
`names.js` picks `turboTest` when the address carries `?turbo=test`; `overlord-publish.js` reads the limits.
