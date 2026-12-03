#!/usr/bin/env python3
"""agentvault.py: AgenticPlace's own BANKON vault, used for agent signers.

The vault itself is the in-house BANKON credential vault (bankon_vault/, copied code-only from
~/BANKON/bankon_vault/bankon_vault_py; see PROVENANCE.sha256). This CLI is the AgenticPlace layer:
it stores agent keys under the entry names the vault's signing oracle already uses (`<agent>:pk`),
so the HTTP oracle (`POST /vault/sign/<agent>`) can sign for the same agents later.

Store: BANKON_VAULT_DIR (default <repo>/bankon-vault/store), gitignored, never copied.
Unlock: machine key file (<store>/.master.key, mode 0400), created on first use. Custody can later
move to a wallet (Human overseer) with manage_custody.py; see README.md.

  agentvault.py init
  agentvault.py store-agent    --agent ID --grind FILE        # key + address from a keycreator grind file
  agentvault.py import-keystore --agent ID --keystore KS --password-file PW   # existing keystore: key decrypted in memory;
                                                              # PW shredded only after the vault copy re-opens KS
  agentvault.py store-password --agent ID --file FILE         # keystore password; FILE is shredded after
  agentvault.py password-to    --agent ID --out FILE          # write it to a new 0600 file (for one forge run)
  agentvault.py address        --agent ID
  agentvault.py verify         --agent ID                     # decrypt, re-derive, compare to stored address
  agentvault.py sign-message   --agent ID --message TEXT      # EIP-191 signature, offline
  agentvault.py list
  agentvault.py run-with-key   --agent ID -- CMD ...          # CMD reads the key once from the pipe fd in $AGENT_KEY_FD

No command ever prints a private key or a password.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
os.environ.setdefault("BANKON_VAULT_DIR", str(REPO / "bankon-vault" / "store"))
os.environ.setdefault("BANKON_DATA_DIR", str(REPO / "bankon-vault" / "data"))
sys.path.insert(0, str(HERE))

from bankon_vault.vault import BankonVault  # noqa: E402
from eth_account import Account  # noqa: E402
from eth_account.messages import encode_defunct  # noqa: E402

CONTEXT = "agenticplace"
AGENT_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,62}$")


def _vault() -> BankonVault:
    d = Path(os.environ["BANKON_VAULT_DIR"])
    d.mkdir(parents=True, exist_ok=True)
    os.chmod(d, 0o700)
    os.chmod(d.parent, 0o700)
    v = BankonVault(vault_dir=str(d))
    v.unlock_with_key_file()
    return v


def _agent(a: str) -> str:
    if not AGENT_RE.match(a or ""):
        sys.exit("agent id must be lowercase a-z 0-9 - (max 63 chars)")
    return a


def _shred(p: Path) -> None:
    n = p.stat().st_size
    with open(p, "r+b") as f:
        f.write(secrets.token_bytes(max(n, 1)))
        f.flush()
        os.fsync(f.fileno())
    p.unlink()


def _grind_entry(path: Path) -> dict:
    d = json.loads(path.read_text())
    d = d.get("wallets", d) if isinstance(d, dict) else d
    return d[-1] if isinstance(d, list) else d


def cmd_init(_a) -> None:
    v = _vault()
    info = v.info()
    v.lock()
    print(json.dumps({k: info[k] for k in ("vault_dir", "entries", "cipher", "kdf", "version")}, default=str))


def cmd_store_agent(a) -> None:
    agent = _agent(a.agent)
    e = _grind_entry(Path(a.grind))
    pk = e.get("private_key") or e.get("privateKey")
    acct = Account.from_key(pk)
    if e.get("address") and e["address"].lower() != acct.address.lower():
        sys.exit("grind file address does not match its key")
    v = _vault()
    if v.retrieve(f"{agent}:pk") is not None and not a.force:
        v.lock()
        sys.exit(f"agent {agent!r} already has a key in the vault (use --force to replace)")
    v.store(f"{agent}:pk", pk if pk.startswith("0x") else "0x" + pk, context=f"agenticplace/{agent}")
    v.store(f"{agent}:address", acct.address, context=f"agenticplace/{agent}")
    ok = (v.retrieve(f"{agent}:address") == acct.address)
    v.lock()
    pk = None  # noqa: F841
    print(f"stored {agent}: {acct.address}" if ok else "store failed")
    sys.exit(0 if ok else 1)


def cmd_import_keystore(a) -> None:
    agent = _agent(a.agent)
    ks, pwf = Path(a.keystore), Path(a.password_file)
    blob = json.loads(ks.read_text())
    pw = pwf.read_text().strip()
    pk = "0x" + bytes(Account.decrypt(blob, pw)).hex()
    addr = Account.from_key(pk).address
    if blob.get("address") and blob["address"].lower().removeprefix("0x") != addr.lower().removeprefix("0x"):
        sys.exit("keystore address field does not match its key")
    v = _vault()
    if v.retrieve(f"{agent}:pk") is not None:
        v.lock()
        sys.exit(f"agent {agent!r} already has a key in the vault")
    v.store(f"{agent}:pk", pk, context=f"agenticplace/{agent}")
    v.store(f"{agent}:address", addr, context=f"agenticplace/{agent}")
    v.store(f"{agent}:keystore_password", pw, context=f"agenticplace/{agent}")
    back_pw, back_pk = v.retrieve(f"{agent}:keystore_password"), v.retrieve(f"{agent}:pk")
    v.lock()
    # The vault copy must re-open the keystore and give the same key before the plaintext file goes.
    ok = back_pk == pk and Account.from_key(bytes(Account.decrypt(blob, back_pw))).address == addr
    pk = pw = back_pw = back_pk = None  # noqa: F841
    if not ok:
        sys.exit("vault round-trip failed; password file kept")
    _shred(pwf)
    print(f"imported {agent}: {addr}; {pwf.name} shredded")


def cmd_store_password(a) -> None:
    agent = _agent(a.agent)
    p = Path(a.file)
    pw = p.read_text().strip()
    v = _vault()
    v.store(f"{agent}:keystore_password", pw, context=f"agenticplace/{agent}")
    ok = v.retrieve(f"{agent}:keystore_password") == pw
    v.lock()
    pw = None  # noqa: F841
    if not ok:
        sys.exit("store failed; password file kept")
    _shred(p)
    print(f"stored {agent}:keystore_password; {p.name} shredded")


def cmd_password_to(a) -> None:
    agent = _agent(a.agent)
    out = Path(a.out)
    if out.exists():
        sys.exit(f"refusing to overwrite {out}")
    v = _vault()
    pw = v.retrieve(f"{agent}:keystore_password")
    v.lock()
    if pw is None:
        sys.exit(f"no keystore password for {agent!r}")
    fd = os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(pw)
    pw = None  # noqa: F841


def cmd_address(a) -> None:
    agent = _agent(a.agent)
    v = _vault()
    addr = v.retrieve(f"{agent}:address")
    v.lock()
    if addr is None:
        sys.exit(f"no agent {agent!r}")
    print(addr)


def cmd_verify(a) -> None:
    agent = _agent(a.agent)
    v = _vault()
    pk, addr = v.retrieve(f"{agent}:pk"), v.retrieve(f"{agent}:address")
    v.lock()
    if pk is None or addr is None:
        sys.exit(f"no agent {agent!r}")
    ok = Account.from_key(pk).address == addr
    pk = None  # noqa: F841
    print(f"{agent} {addr} {'ok' if ok else 'MISMATCH'}")
    sys.exit(0 if ok else 1)


def cmd_sign_message(a) -> None:
    agent = _agent(a.agent)
    v = _vault()
    pk = v.retrieve(f"{agent}:pk")
    v.lock()
    if pk is None:
        sys.exit(f"no agent {agent!r}")
    acct = Account.from_key(pk)
    sig = acct.sign_message(encode_defunct(text=a.message)).signature.hex()
    pk = None  # noqa: F841
    print(json.dumps({"agent": agent, "address": acct.address, "signature": sig if sig.startswith("0x") else "0x" + sig}))


def cmd_run_with_key(a) -> None:
    """Start CMD with the agent's key on an inherited pipe. It never passes through env, argv, a file or stdout.

    CMD's environment gets AGENT_KEY_FD (the read end) and AGENT_ADDRESS. CMD must read the fd once and close it.
    """
    import subprocess
    agent = _agent(a.agent)
    cmd = a.command[1:] if a.command[:1] == ["--"] else a.command
    if not cmd:
        sys.exit("run-with-key: no command given")
    v = _vault()
    pk, addr = v.retrieve(f"{agent}:pk"), v.retrieve(f"{agent}:address")
    v.lock()
    if pk is None or addr is None:
        sys.exit(f"no agent {agent!r}")
    r, w = os.pipe()
    os.write(w, pk.encode())  # 66 bytes; far below the pipe buffer, so this never blocks
    os.close(w)
    pk = None  # noqa: F841
    env = {k: val for k, val in os.environ.items() if not k.startswith(("BANKON_", "DEPLOYER_PRIVATE_KEY"))}
    env.update(AGENT_KEY_FD=str(r), AGENT_ADDRESS=addr, AGENT_ID=agent)
    try:
        p = subprocess.Popen(cmd, pass_fds=(r,), env=env)
    finally:
        os.close(r)
    # Forward SIGTERM and SIGHUP to the child, so stopping the wrapper stops the key-holding process too. Before
    # (found 2026-12-03), only Ctrl-C was forwarded: a plain `kill` left signerd running, orphaned, with the key.
    import signal
    def _forward(signum, _frame):
        p.send_signal(signum)
    signal.signal(signal.SIGTERM, _forward)
    signal.signal(signal.SIGHUP, _forward)
    try:
        sys.exit(p.wait())
    except KeyboardInterrupt:
        p.terminate()
        sys.exit(p.wait())


def cmd_list(_a) -> None:
    v = _vault()
    rows = v.list_entries()
    v.lock()
    for r in rows:
        print(json.dumps({k: r[k] for k in ("id", "context", "access_count", "updated_at")}, default=str))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init")
    s = sub.add_parser("store-agent"); s.add_argument("--agent", required=True); s.add_argument("--grind", required=True); s.add_argument("--force", action="store_true")
    s = sub.add_parser("import-keystore"); s.add_argument("--agent", required=True); s.add_argument("--keystore", required=True); s.add_argument("--password-file", required=True)
    s = sub.add_parser("store-password"); s.add_argument("--agent", required=True); s.add_argument("--file", required=True)
    s = sub.add_parser("password-to"); s.add_argument("--agent", required=True); s.add_argument("--out", required=True)
    for n in ("address", "verify"):
        s = sub.add_parser(n); s.add_argument("--agent", required=True)
    s = sub.add_parser("sign-message"); s.add_argument("--agent", required=True); s.add_argument("--message", required=True)
    sub.add_parser("list")
    s = sub.add_parser("run-with-key"); s.add_argument("--agent", required=True); s.add_argument("command", nargs=argparse.REMAINDER)
    a = ap.parse_args()
    {"init": cmd_init, "store-agent": cmd_store_agent, "import-keystore": cmd_import_keystore, "store-password": cmd_store_password, "password-to": cmd_password_to,
     "address": cmd_address, "verify": cmd_verify, "sign-message": cmd_sign_message, "list": cmd_list, "run-with-key": cmd_run_with_key}[a.cmd](a)


if __name__ == "__main__":
    main()
