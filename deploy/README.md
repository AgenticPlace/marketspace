# deploy/

What goes to live chains, and the record of it. Modelled on the DeltaVerse `deploy/` folder: a document of record for
the signer, a machine twin beside it, and the exact artifact that is placed.

| File | What |
|---|---|
| [`OVERLORD_HANDOFF.md`](OVERLORD_HANDOFF.md) | Everything awaiting a signature, in order, with what each step costs that cannot be undone. Starts with ENS |
| [`name-registry.json`](name-registry.json) | Where NameRegistry goes: factory, deployer, salt, address, and the state of each chain |
| [`handoff.json`](handoff.json) | The handoff's steps as requests waiting for bankon.eth: who signs, on which chain, whether it can be undone, and how the OVERLORD page reads each step's state |
| [`artifacts/name-registry/NameRegistry.json`](artifacts/name-registry/NameRegistry.json) | The creation code, its hash, the ABI and compiler settings |
| [`docroot/`](docroot) | Pages for the site's root folder, including the temporary redirect of the old landing page |

Nothing here sends a transaction. Scripts that can are in `ens/scripts/` and send only with `--send`.
