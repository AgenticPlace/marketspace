"""agentsign.py: sign as an AgenticPlace agent without the caller ever holding its key.

The technique is mindX's AuthorAgent (agents/wordpress_agent/vault_creds.py), brought into AgenticPlace's own vault:

1. Decrypt on demand. sign_as() opens the vault, decrypts <agent>:pk, locks the vault again before it signs,
   and returns only (signature, address). The key lives on this function's stack for the length of one signature.
2. A namespace per agent. Secrets are stored under the HKDF context "agenticplace/<agent>", so each agent's
   entries are keyed apart from every other agent's.
3. An unlock chain: the machine key file first, then the Human-overseer proof after a custody handoff.
   (A missing key file never silently regenerates machine control: the vault refuses.)
4. Provenance records. provenance() signs "AgenticPlace <agent> <kind> | slug=<slug> | sha256=<body hash>" and
   returns the challenge with the signature, so any reader can recover the signer; verify() does that.
5. Credentials per request. secret() decrypts one named credential for one call. Nothing goes into os.environ.
6. Graceful degradation. Each function returns None when an agent has no key, so a chain of custody across
   agents can degrade link by link instead of failing whole (AuthorAgent's sign_as convention).

Import from the repo root:  sys.path.insert(0, "vault"); import agentsign
"""
from __future__ import annotations

import hashlib
import logging
import os
import sys
from pathlib import Path
from typing import Optional

HERE = Path(__file__).resolve().parent
os.environ.setdefault("BANKON_VAULT_DIR", str(HERE.parent / "bankon-vault" / "store"))
os.environ.setdefault("BANKON_DATA_DIR", str(HERE.parent / "bankon-vault" / "data"))
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from bankon_vault.vault import BankonVault  # noqa: E402

log = logging.getLogger("agenticplace.agentsign")


def context_for(agent: str) -> str:
    """The HKDF namespace of one agent's secrets."""
    return f"agenticplace/{agent}"


def open_unlocked_vault() -> Optional[BankonVault]:
    """Machine key file, then the Human-overseer proof; None if neither unlocks."""
    vault = BankonVault(vault_dir=os.environ["BANKON_VAULT_DIR"])
    try:
        vault.unlock_with_key_file()
        return vault
    except RuntimeError as e:
        try:
            from bankon_vault import overseer as ov
            proof = vault.vault_dir / ".overseer_proof.json"
            if proof.exists():
                human, challenge, evidence = ov.load_human_from_proof(proof, vault._salt)
                vault.unlock_with_overseer(human, challenge, evidence)
                return vault
        except Exception as ee:  # noqa: BLE001
            log.warning("Human-overseer re-unlock failed: %s", ee)
        log.warning("vault unlock refused: %s", e)
        return None


def _retrieve(entry: str) -> Optional[str]:
    vault = open_unlocked_vault()
    if vault is None:
        return None
    try:
        return vault.retrieve(entry)
    finally:
        vault.lock()


def address_of(agent: str) -> Optional[str]:
    return _retrieve(f"{agent}:address")


def sign_as(agent: str, message: str) -> Optional[tuple[str, str]]:
    """EIP-191 personal_sign of `message` with the agent's vault key. Returns (signature, address) or None."""
    from eth_account import Account
    from eth_account.messages import encode_defunct

    pk = _retrieve(agent if agent.endswith(":pk") else f"{agent}:pk")  # the vault is locked again before we sign
    if not pk:
        return None
    try:
        acct = Account.from_key(pk)
        sig = acct.sign_message(encode_defunct(text=message)).signature.hex()
        return (sig if sig.startswith("0x") else "0x" + sig), acct.address
    except Exception as e:  # noqa: BLE001
        log.warning("sign_as(%s) failed: %s", agent, e)
        return None
    finally:
        pk = None  # noqa: F841  (best effort: Python strings are immutable)


def sha256_hex(body: str | bytes) -> str:
    b = body.encode("utf-8") if isinstance(body, str) else body
    return "0x" + hashlib.sha256(b).hexdigest()


def challenge_for(agent: str, kind: str, slug: str, body: str | bytes) -> str:
    return f"AgenticPlace {agent} {kind} | slug={slug} | sha256={sha256_hex(body)}"


def provenance(agent: str, kind: str, slug: str, body: str | bytes) -> dict:
    """A verifiable record that `agent` produced `body`. signature is None if the agent has no key."""
    challenge = challenge_for(agent, kind, slug, body)
    res = sign_as(agent, challenge)
    sig, addr = res if res else (None, address_of(agent))
    return {"agent": agent, "kind": kind, "slug": slug, "content_sha256": sha256_hex(body),
            "challenge": challenge, "address": addr, "signature": sig}


def verify(record: dict, body: str | bytes | None = None) -> bool:
    """Recover the signer of record['challenge']; if body is given, also re-derive the challenge from it."""
    from eth_account import Account
    from eth_account.messages import encode_defunct

    if not record.get("signature") or not record.get("address"):
        return False
    if body is not None and record["challenge"] != challenge_for(record["agent"], record["kind"], record["slug"], body):
        return False
    who = Account.recover_message(encode_defunct(text=record["challenge"]), signature=record["signature"])
    return who.lower() == record["address"].lower()


def secret(agent: str, name: str) -> Optional[str]:
    """Decrypt one named credential (e.g. an API key) for one call. Callers must not cache or export it."""
    return _retrieve(f"{agent}:{name}")


def store_secret(agent: str, name: str, value: str) -> bool:
    vault = open_unlocked_vault()
    if vault is None:
        return False
    try:
        return bool(vault.store(f"{agent}:{name}", value, context=context_for(agent)))
    finally:
        vault.lock()
