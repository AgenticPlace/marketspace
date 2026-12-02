# examples/brobot — BROBOT, the pioneering iNFT (first mint candidate, not a mint)

BROBOT was the AI companion of the original deltavthrust.com. It is now the **first agent the iNFT4 deployment is
proven on**: the test flight before anyone else's. The operator chose it for three reasons: enthusiasm, recognition
of a successful mission, and the marketing and customer-relations work it saves the team.

| file | what it is |
|---|---|
| `BROBOT.persona` | mirror of `~/THRUST/brobot/BROBOT.persona` (the source). The two must be byte-equal; `--check` compares them |
| `brobot.metadata.json` | example token metadata: EIP-721 fields plus ERC-8004 registration-v1, in the shape of `cryptoAGI/savante/savante.agentcard.json` |
| `brobot_candidate.py` | derives the mint parameters and writes `brobot.mint-candidate.json`. Offline; signs and sends nothing |
| `brobot.mint-candidate.json` | the candidate: `mintOpenAgent` params, the gate state read from `audit.json`, and rehearsal calldata |
| `../../test/BROBOT_example.t.sol` | the rehearsal: forge's in-memory EVM deploys `iNFT_7857` and mints exactly these params (4 tests) |

## The parameters

| param | value | from |
|---|---|---|
| function | `mintOpenAgent` (selector `0x493752e6`) | BROBOT seals nothing, so `sealedKeyHash` is absent rather than fabricated |
| contentRoot | `0x1797d912…ac26be` | keccak256 of the raw persona bytes (also in `~/THRUST/brobot/BROBOT.commitments.json`) |
| storageURI | `ar://<to-be-uploaded>` | a placeholder. It is replaced with `ar://<txid>` only after the operator signs an Arweave upload of exactly those bytes |
| metadataRoot | `0xbf0fb147…af651e` | keccak256 of canonical `brobot.metadata.json` |
| dimensions / parallelUnits | 768 / 1 | the values Savante's publish tool uses |
| persona sha256 | `aa86fb7e…f8cd81` (`thot:` the same; CIDv1 `bafkreifkq35x4arflgnbcpeg3p3ocv4irhu5qbs2pvxn25ht76a6v6gnqe`) | raw bytes |
| to | not chosen | the OVERLORD's custody choice |

## Commands

```bash
python3 examples/brobot/brobot_candidate.py            # regenerate the candidate after any persona or metadata edit
python3 examples/brobot/brobot_candidate.py --check    # mirror, candidate and test constants agree
python3 examples/brobot/brobot_candidate.py --live     # refuses while audit.json is cleared:false or storageURI is the placeholder
forge test --match-contract BROBOT_ExampleTest -vv     # the rehearsal (in-memory EVM; no node, no key, no broadcast)
```

## Status

- Gate: `audit.json` is `cleared: false` with B1–B5 open. BROBOT is the first **candidate**. It is not a mint.
- The mint is the OVERLORD's signature, never an agent's. `test_BROBOT_CannotSelfMint` pins that an address
  without `MINTER_ROLE` cannot mint.
- The rehearsal calldata mints to anvil #1 (the stand-in in `script/genesis_rehearsal.py`). It means nothing on a
  public chain.
- Tags on deltavthrust.com: BROBOT's persona is **Built**; its iNFT is **Planned**; BROBOT live on the site is
  **Planned**.
