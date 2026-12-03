# The AgenticPlace vault

AgenticPlace runs its **own instance** of the in-house BANKON credential vault. It holds the keys of the agents that sign for AgenticPlace on testnet, such as `agent-8004`, the Hedera testnet deployer.

**It never holds bankon.eth.** The bankon.eth key is reserved for the OVERLORD handoff, and the operator signs every bankon.eth transaction outside this vault.

| | |
|---|---|
| Code | `bankon_vault/`, copied code-only from the in-house vault (`~/BANKON/bankon_vault/bankon_vault_py`, itself extracted from mindX). **The vault code is in-house and private: only this layer is published here.** On the operator's machine `vault/` also holds the package, its tests and its docs (gitignored). [`PROVENANCE.sha256`](PROVENANCE.sha256) pins the exact files used |
| Store | `bankon-vault/store/` at the repo root: its own `.salt`, `.master.key` and `entries.json`. It is gitignored and never copied. **Nothing comes from the mindX or BANKON live vaults**, and its secrets are stored here one at a time |
| CLI | [`agentvault.py`](agentvault.py): the AgenticPlace layer over `BankonVault` |
| Key maker | [`../keycreator/`](../keycreator/) with `--agent`: grinds a vanity key, seals a Foundry keystore, and puts the key and password into this vault |
| Tests | the upstream suite, **46/46**, plus the AgenticPlace end-to-end tests below |

## How the vault works

```
 .master.key (64 random bytes, mode 0400)         later: an overseer signature (the operator's wallet)
          │                                                 │
          └──────── HKDF-SHA512, salt = .salt (32 B) ───────┘
                                  │
                          vault key (32 B, memory only, dropped on lock)
                                  │
            HKDF-SHA512(info = "bankon-entry:<id>:<context>")  ← one key per entry
                                  │
            AES-256-GCM, random 12-byte IV per write, AAD = the entry id
                                  │
                         entries.json (ciphertext only, mode 0600)
```

- **One key per entry.** Each secret is encrypted under its own key, derived from the vault key, the entry id and its context. A ciphertext copied to another entry id fails authentication, because the id is the AAD.
- **Locked by default.** `agentvault.py` unlocks for a single command and locks again before it prints anything. No process holds the vault key between commands.
- **No silent re-keying.** If `.master.key` is missing while ciphertext exists, the vault refuses to make a new key, because that would orphan every entry. The upstream hardening of 2026-08-17 covers this.
- **Custody can move.** `manage_custody.py` (preflight → challenge → dry-run → commit) can move the root of trust from the machine key file to a wallet (the Human overseer). After that move, unlocking needs the operator's signature, and a missing key file can never regenerate machine control. The procedure is in `docs/BANKON_VAULT_HANDOFF.md`.

The details are in the in-house `technical.md` §2–3 (local, not published).

## What an agent looks like in the vault
| Entry | Holds | Written by |
|---|---|---|
| `<agent>:pk` | the private key | `keycreator.sh --agent` (from the grind file, before it is shredded) |
| `<agent>:address` | its address, so it can be checked against the key | same |
| `<agent>:keystore_password` | the password of `bankon-vault/keystore/<agent>` | same; the plaintext password file is then shredded |

Every entry uses the context `agenticplace`. The `<agent>:pk` naming is the one the vault's signing oracle (`POST /vault/sign/<agent>`) already reads, so the same agents can later sign over HTTP without a migration.

## Make an agent signer
```bash
python3 -m venv vault/.venv && vault/.venv/bin/pip install -r vault/requirements.txt   # once
keycreator/keycreator.sh agent-8004 --agent --starts-with 8004 --ends-with 777        # grind, seal, vault
keycreator/keycreator.sh agent-8004 --agent --from bankon-vault/grind.json            # seal a key ground earlier
vault/.venv/bin/python vault/agentvault.py import-keystore --agent oracle-0ac1e \
  --keystore bankon-vault/keystore/oracle-0ac1e --password-file bankon-vault/oracle-0ac1e.password   # an existing keystore
```
`import-keystore` decrypts the keystore in memory, without writing a plaintext key file. It stores the key, address and password, and checks that the vault's copy of the password re-opens the keystore and gives the same key. Only then does it shred the password file.
Afterwards, `bankon-vault/` holds only:
- `keystore/<agent>`: encrypted (scrypt + AES-128-CTR), mode 0600;
- `<agent>.address`: public;
- `store/`: the vault (`.master.key` 0400, `.salt` and `entries.json` 0600).

No plaintext key or password is left on disk.

## Sign
| What | How |
|---|---|
| A transaction (forge, cast) | `keycreator/with-password.sh <agent> -- forge script … --keystore bankon-vault/keystore/<agent> --password-file {PW} --sender <addr>`. The password goes to a 0600 temp file for that one command and is shredded when the command exits |
| The Hedera testnet deploy | `hedera/scripts/deploy-testnet.sh` does the above by itself when `bankon-vault/<agent>.password` is absent |
| An EIP-191 message, offline | `vault/.venv/bin/python vault/agentvault.py sign-message --agent <agent> --message "…"` |
| Over HTTP (not running yet) | `uvicorn app:app --host 127.0.0.1 --port 8800`, then `POST /vault/sign/<agent>`. Each request needs a fresh challenge signed by `SHADOW_OVERLORD_ADDRESS`, a single-use nonce, and a JWT. The server recomputes the message hash, so a stolen JWT cannot redirect it. See the in-house `usage.md` |

## Signing without holding the key (AuthorAgent's method)
mindX's AuthorAgent signs every article it publishes, yet never holds a key. `agents/wordpress_agent/vault_creds.py` opens the vault for each request, decrypts `<agent>:pk`, locks the vault again before signing, and hands back only `(signature, address)`. AgenticPlace has the same mechanism:

| mindX | AgenticPlace | What it does |
|---|---|---|
| `vault_creds.sign_as(agent, msg)` | `agentsign.sign_as(agent, msg)` | Decrypt on demand, re-lock, sign; `None` if the agent has no key, so a chain of custody degrades link by link |
| the `wordpress.agent.keys` context | `agenticplace/<agent>` | One HKDF namespace per agent |
| key file, then the Human-overseer proof | `agentsign.open_unlocked_vault()` | The unlock chain after a custody handoff |
| the publication footer `mindX AuthorAgent publication \| slug \| sha256` | `agentsign.provenance()` / `verify()` | Anyone can recover who wrote a body; changing one byte breaks it |
| WordPress credentials decrypted per publish | `agentsign.secret(agent, name)` | API keys decrypted per call, never in env |
| wordpress.agent loopback service (127.0.0.1:8765) | `vault/signd.py` on `bankon-vault/run/signd.sock` | Agents ask for signatures over an owner-only Unix socket, scoped to `AgenticPlace <agent> …` messages, rate-limited, with each message's sha256 in an audit log |

Hedera transactions (x402 payments, HCS) cannot be signed by an EIP-191 service, so they go to `agent/src/signerd.ts`. It receives the key from `agentvault.py run-with-key` on an inherited pipe and enforces the spend policy. The process that decides still never holds the key. See [`../agent/README.md`](../agent/README.md).

## Other commands
```bash
A="vault/.venv/bin/python vault/agentvault.py"
$A init                      # create the store (first use), print vault info
$A list                      # entry ids and metadata, never values
$A address --agent agent-8004
$A verify  --agent agent-8004 # decrypt, re-derive the address from the key, compare
$A run-with-key --agent agent-8004 -- CMD   # CMD reads the key once from the pipe fd in $AGENT_KEY_FD
```
No command prints a private key or a password. `BANKON_VAULT_DIR` and `BANKON_DATA_DIR` move the store elsewhere.

## What it protects against, and what it does not
**It protects against:**
- plaintext keys or passwords on disk;
- a secret committed by accident (the store is gitignored, and is ciphertext anyway);
- a copied `entries.json` without its key file;
- swapping ciphertexts between entries.

**It does not protect against** (the in-house `technical.md` §5):
- **The same user or root on this machine.** While custody is the machine key file, `.master.key` sits beside the ciphertext. Anyone who can read the account's files can decrypt. Moving custody to the operator's wallet (the Human overseer) closes this for unattended reads.
- **Memory.** Python cannot guarantee that a decrypted value is wiped from memory.
- **The signing moment.** `cast`/`forge` receive the keystore password through a temp file. The key itself is decrypted inside Foundry.

This is why the vault holds **testnet and agent keys only**. Mainnet value is signed by the operator as bankon.eth, with a hardware wallet or the operator's own key.

## Changes from the upstream copy
1. `agentvault.py` added (this layer).
2. `requirements.txt`: `pytest-asyncio` added. `tests/test_reunlock_endpoint.py` is async, and without it 4 of the 46 tests could not run.
3. `.gitignore`: `.venv/` added.

The vault package `bankon_vault/` itself is unchanged. To check it, run `(cd vault && sha256sum -c PROVENANCE.sha256)`. Every line matches except `requirements.txt` and `.gitignore`, the two deliberate changes (checked 2026-12-03, and upstream still matches all 29).

## In the vault now
| Agent | Address | Role |
|---|---|---|
| `oracle-0ac1e` | `0x0AC1E4f98c1B61b5fD42ad5636975582164E3cf1` | The iNFT oracle on Hedera testnet. A separate signer from the deployer and the OVERLORD. Imported 2026-12-03; the password file has been shredded |

## Tested (2026-12-03)
| Test | Result |
|---|---|
| Upstream suite, `vault/.venv/bin/python -m pytest vault/tests -q` | 46 passed |
| `agentvault.py` on a throwaway store | It stored a key, refused a duplicate, verified the address, stored a password (the file was shredded), handed it back as a 0600 file, and signed EIP-191 (`cast wallet verify`: valid). It refused a bad agent id. The key appeared nowhere in plaintext in the store |
| `keycreator.sh demo --agent` on a throwaway vault | The key was ground, stored, sealed and verified. Only the keystore (0600), the address and the store were left. A re-run was refused before grinding. `with-password.sh … cast wallet sign` signed, and the signature verified |
| `import-keystore` on a throwaway keystore, then on `oracle-0ac1e` | The address was kept, and the password file was shredded only after the vault copy re-opened the keystore. `verify` passed and `with-password.sh … cast wallet address` returned the same address. A wrong password was refused (MAC mismatch) and nothing was stored |
