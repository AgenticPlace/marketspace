# keycreator

Make a vanity EOA signer and lock it in an encrypted keystore, without the private key ever appearing on screen, in logs or in git.

```bash
keycreator/keycreator.sh agent-8004 --starts-with 8004 --ends-with 777
```

| Step | Script | What it does |
|---|---|---|
| 1 | `grind.sh` | `cast wallet vanity` searches for an address with the pattern. Its stdout, which contains the key, is discarded, and the result goes to `<vault>/grind.json` (mode 600) |
| 2 | `seal.sh` | Generates a random 32-byte password and imports the key into a Foundry v3 keystore (scrypt + AES-128-CTR). It checks the keystore decrypts to the same address, then `shred`s the plaintext |

## Result in the vault (`../bankon-vault/`, gitignored)
| File | Secret? |
|---|---|
| `keystore/<name>` | encrypted |
| `<name>.password` | **yes** (mode 600) |
| `<name>.address` | no |

## Signing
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
- **Exposure window:** during sealing, the key passes through `cast wallet import --private-key` inside a command substitution. So it is briefly in that process's argument list, which only processes on this machine can read. It is never echoed.
- **The password file is the weak point.** Anyone who can read both files can sign. Keep the vault mode 700 on a single-user machine. For mainnet funds, use a hardware wallet or the operator's own key instead.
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
