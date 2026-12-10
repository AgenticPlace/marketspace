# `src/vendor/mindX/`: the real THOT commitment registry, vendored and, since v4.4.0, part of the deploy run

Three files, copied **byte-for-byte** from mindX on 2026-09-14. They are not edited here; they keep their
Apache-2.0 headers and their relative imports, which is why the `THOT/{commitment,interfaces,libraries}`
layout is kept.

| file | mindX path | sha256 |
|---|---|---|
| `THOT/commitment/THOTCommitmentRegistry.sol` | `daio/contracts/THOT/commitment/THOTCommitmentRegistry.sol` | `936cbc32…c2dd` |
| `THOT/interfaces/ITHOTCommitmentRegistry.sol` | `daio/contracts/THOT/interfaces/ITHOTCommitmentRegistry.sol` | `a3308cfd…86c1` |
| `THOT/libraries/THOTLib.sol` | `daio/contracts/THOT/libraries/THOTLib.sol` | `6d949015…c794` |

Source commit: mindX `56fa394` (2026-05-13, "THOT commitment substrate"), the last commit touching all
three; the files were clean in the mindX working tree when copied. The interface is identical to
`src/interfaces/ITHOTCommitmentRegistry.sol`, which is what `iNFT_7857` calls. It compiles here unchanged
against OpenZeppelin 5.0.2 (mindX builds against 5.6.1) under this project's solc 0.8.24 / via_ir.

Used by `test/iNFT_7857_attach.t.sol`, `script/genesis_rehearsal.py` and, since v4.4.0 (2026-12-09), by
`script/DeployINFT4.s.sol`, which places the registry through Create3d when `COMMITMENT_REGISTRY_SALT` is set and
points the iNFT at it (audit B-2). It moved from `test/vendor/` to `src/vendor/` with `git mv` for that reason;
the three files are unchanged and their hashes are the ones above. Its own suites, copied from mindX's tests with
only the import paths changed, are `test/THOTCommitmentRegistry.t.sol` (25) and `test/THOTLib.t.sol` (21).
If mindX changes these files, re-copy and re-hash. Do not edit them here.
