# Proof of testnet

Every account, topic, transaction and contract AgenticPlace has on a public testnet is checked live against the network
by [`docs/review/testnet_proof.py`](review/testnet_proof.py), from the list in [`testnet/proof.json`](../testnet/proof.json).

**The full page, entry by entry: [status/TESTNET_PROOF.md](status/TESTNET_PROOF.md).**

Last checked: **2026-12-07 00:56 UTC**. 261 entries; all agree with the chain.

Run it yourself, with no key: `python3 docs/review/testnet_proof.py`. Every test run is logged under [`test/logs/`](../test/logs/) and listed in [`test/README.md`](../test/README.md).

This file stays at `docs/TESTNET_PROOF.md` because the project description names that path. The page it points to moved to `docs/status/` when the documents were ordered into a book.
