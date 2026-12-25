# The OVERSEER handoff: opening yourname.mindx.eth

Written 2026-12-25. For the holder of mindx.eth, `0x66604f48ef245f60C5E0cF8f94446cd6832f0666`. The steps come from
[`mindx-names.json`](mindx-names.json); where this sheet and that file differ, the file is right.

## Where to sign

| Page | How |
|---|---|
| On this machine: `node deploy/mindx-local/server.mjs`, then <http://127.0.0.1:7879/> | connect the mindx.eth wallet |
| On the site: <https://agenticplace.pythai.net/overlord/?tool=mindx> | sign in as bankon.eth, then connect the mindx.eth wallet |

Both use the same script. They read Ethereum, hold no key and refuse any other account.

## The nine transactions, all from the mindx.eth wallet

| # | What it does | Gas | Can it be undone? |
|---|---|---|---|
| 1 | create mindx.eth's names registry, `0x66600D1e6a6893C03026A7E232c5a949eE291666` | 229,892 | no, but harmless alone |
| 2 | **place the registrar (the minter)**, `0x6665a32C4E10131dB66f693CDF00fa01191b6666` | 3,765,864 | no, but harmless alone |
| 3 | set the nine prices | 228,328 | yes |
| 4 | **name bankon.eth as the payee** | 47,500 | **no**: afterwards only bankon.eth can change it |
| 5 | reserve the labels that are not for sale | 1,092,421 | yes |
| 6 | tell the registry its name is mindx.eth | 80,780 | yes |
| 7 | attach the registry to mindx.eth | 57,580 | yes, until step 9 |
| 8 | open minting | 29,898 | yes, minting can be closed; names already minted stay |
| 9 | **lock mindx.eth to this registry** | 79,798 | **no**, while mindx.eth stays registered |

Rehearsed 2026-12-25 on a private copy of Ethereum at block 26,707,162, from this wallet as it stood: all nine
succeeded, 5,612,061 gas, 0.00033 ETH. The wallet held 0.0111 ETH. Both addresses came out as planned, the registrar's
controller is the mindx.eth wallet and its payee is bankon.eth. mindx.eth then issued a first name.

## Before signing

- The registrar is our own contract. It has had no outside audit.
- Names of 1 to 12 characters are sold only after step 9. Steps 1 to 8 can be signed first and watched.
- There is no relayer: the wallet sends each transaction itself and pays its gas.

## After signing

A wallet that holds `<name>.mindx.eth` is UNDERSEER on DeltaVerse: **sovereign** when mindx.eth can no longer remove the
name, **bound** while it still can. The holder of mindx.eth is OVERSEER. Both are read from the chain at each sign-in.
