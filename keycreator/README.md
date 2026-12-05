# keycreator

Make a vanity EOA signer and lock it in an encrypted keystore, without the private key ever appearing on screen, in logs or in git.

```bash
keycreator/keycreator.sh agent-8004 --starts-with 8004 --ends-with 777            # keystore + password file
keycreator/keycreator.sh agent-8004 --agent --starts-with 8004 --ends-with 777    # keystore + BANKON vault (recommended)
keycreator/keycreator.sh agent-8004 --agent --from bankon-vault/grind.json        # seal a key ground earlier
```

| Option | Effect |
|---|---|
| `--agent` | Also stores `<name>:pk`, `<name>:address` and `<name>:keystore_password` in AgenticPlace's BANKON vault (AES-256-GCM, [`../vault/AGENTICPLACE.md`](../vault/AGENTICPLACE.md)). Then it shreds the password file, so no plaintext secret is left on disk. It refuses before grinding if the vault already holds `<name>` |
| `--from FILE` | Skips grinding and seals an existing grind file |
| anything else | Passed to `cast wallet vanity` (`--starts-with`, `--ends-with`, …) |

The name must be lowercase `a-z 0-9 -`, start with a letter or digit, and be at most 63 characters. `VAULT` sets the vault directory (default `../bankon-vault`).

| Step | Script | What it does |
|---|---|---|
| 1 | `grind.sh` | `cast wallet vanity` searches for an address with the pattern. Its stdout, which contains the key, is discarded, and the result goes to `<vault>/grind.json` (mode 600) |
| 2 | `seal.sh` | Generates a random 32-byte password and imports the key into a Foundry v3 keystore (scrypt + AES-128-CTR). It checks the keystore decrypts to the same address, then `shred`s the plaintext grind file |
| 3, with `--agent` | `keycreator.sh` | Before step 2 it copies the key and address from the grind file into the BANKON vault. After step 2 it moves the password into the vault, shreds the password file and runs `agentvault.py verify` |

## Result in the vault (`../bankon-vault/`, gitignored)
| File | Secret? |
|---|---|
| `keystore/<name>` | encrypted |
| `<name>.password` | **yes** (mode 600). Absent with `--agent`, which keeps it encrypted in `store/` instead |
| `store/` (with `--agent`) | the BANKON vault: `.master.key` 0400, `.salt` and `entries.json` 0600 |
| `<name>.address` | no |

## Signing
With `--agent`, the password lives in the vault. `with-password.sh` hands it to one command as a 0600 temp file (`{PW}`) and shreds it afterwards:
```bash
keycreator/with-password.sh <name> -- cast send <to> "f()" --keystore bankon-vault/keystore/<name> --password-file {PW} --rpc-url $HEDERA_RPC_URL
```
Without `--agent`:
```bash
cast send <to> "f()" --keystore bankon-vault/keystore/<name> --password-file bankon-vault/<name>.password --rpc-url $HEDERA_RPC_URL
forge script script/X.s.sol --keystore bankon-vault/keystore/<name> --password-file bankon-vault/<name>.password --broadcast
```

## How long a grind takes
Expected tries = 16^n for n hex characters in the pattern. This 4-core machine manages about 110k keys/s:

| Pattern length | Average time |
|---|---|
| 5 | ~10 s |
| 6 | ~2.5 min |
| 7 | ~40 min |
| 8 | ~10 h |

## Security notes
- **Exposure window:** between grinding and sealing, the plaintext key is in `<vault>/grind.json` (mode 600, in a 700 directory). During sealing, the key is passed to `cast wallet import --private-key`, because cast 0.3.0 has no other non-interactive way to take it. While that command runs, the key is in its argument list, which every user on this machine can read (`ps`, `/proc/<pid>/cmdline`) unless `/proc` is mounted with `hidepid`; on this machine it is not. The keystore password is passed in the environment (`CAST_UNSAFE_PASSWORD`), which only the owner and root can read. Neither is echoed or logged. Make keys on a machine where you are the only user.
- **If a step fails:** with `--agent`, the key goes into the vault before the keystore is sealed. If sealing then fails, the vault holds the agent but no keystore exists, the grind file is kept, and a re-run is refused because the vault already holds the name; finish with `keycreator/seal.sh <grind.json> <vault> <name>` and `agentvault.py store-password`. The check that the vault does not yet hold the name treats any error, including a vault that cannot be unlocked, as "not held"; the grind then runs, storing fails, and `grind.json` stays on disk with the plaintext key until it is sealed or shredded by hand.
- **The password file is the weak point.** Anyone who can read both files can sign. `--agent` removes the plaintext file, but while the vault's custody is its machine key file, the same user can still decrypt it. See `vault/AGENTICPLACE.md`, "What it does not protect against". Keep the vault mode 700 on a single-user machine. For mainnet funds, use a hardware wallet or the operator's own key instead.
- **Vanity patterns:** grinding only picks among random keys, so a vanity key is exactly as strong as any other key from the same generator. Foundry's generator is a CSPRNG.
- **No key reuse:** never use a key for a vanity address that an online grinding service produced.

## Requirements
[Foundry](https://getfoundry.sh) (`cast`), `python3`, `openssl` and `shred` (coreutils).

## Tested
2026-12-02, on anvil, the full pipeline ran on a throwaway key:
1. It ground and sealed the key, then shredded `grind.json`.
2. The vault came out mode 700, and the keystore and password files mode 600.
3. `cast send --keystore … --password-file …` signed a transfer (status 1).

`cast wallet vanity --save-path` writes `{"wallets":[{"address","private_key"}]}`.

2026-12-05, `seal.sh` alone, on the public anvil test key in a temporary folder, after the password was moved from the argument list to the environment: it sealed, the keystore opened with the password file and gave the same address, the modes were 700/600/600, the grind file was shredded, a second run refused to overwrite the keystore, and a name starting with `-` was refused. The full `test/run/hostile-env.sh` was not re-run that day.

2026-12-03, `--agent` on a throwaway vault:
1. The key was ground, stored in the vault, sealed and verified. The password file was shredded.
2. Only the keystore (0600), the address and `store/` were left.
3. A re-run was refused before grinding.
4. `with-password.sh … cast wallet sign` produced a signature that `cast wallet verify` accepted.
5. No 64-hex string appeared in the output.

The test harness `test/run/hostile-env.sh` (H8) checks that the key never reaches stdout or stderr and that nothing is overwritten.
