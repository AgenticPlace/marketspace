"""Tests for vault/agentsign.py and vault/signd.py on a throwaway vault.

  vault/.venv/bin/python -m pytest test/vault -q

Each test run makes a fresh vault with a fresh agent key, starts signd on a short Unix socket path,
and attacks it: out-of-scope messages, bad agent ids, tampered bodies, a key-less agent.
"""
from __future__ import annotations

import http.client
import json
import os
import socket
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
PY = str(ROOT / "vault" / ".venv" / "bin" / "python")


class UnixHTTP(http.client.HTTPConnection):
    def __init__(self, path: str):
        super().__init__("localhost", timeout=10)
        self.unix_path = path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.connect(self.unix_path)


@pytest.fixture(scope="module")
def env():
    work = Path(tempfile.mkdtemp(prefix="ap-", dir="/tmp"))  # short: AF_UNIX paths are capped near 108 bytes
    os.chmod(work, 0o700)
    e = dict(os.environ, BANKON_VAULT_DIR=str(work / "store"), BANKON_DATA_DIR=str(work / "data"),
             SIGND_SOCKET=str(work / "run" / "s.sock"), SIGND_POLICY=str(work / "none.json"))
    from eth_account import Account
    acct = Account.create()
    pk = acct.key.hex()
    g = work / "g.json"
    g.write_text(json.dumps({"wallets": [{"address": acct.address, "private_key": pk if pk.startswith("0x") else "0x" + pk}]}))
    r = subprocess.run([PY, str(ROOT / "vault" / "agentvault.py"), "store-agent", "--agent", "t1", "--grind", str(g)],
                       env=e, capture_output=True, text=True)
    g.unlink()
    assert r.returncode == 0, r.stderr
    proc = subprocess.Popen([PY, str(ROOT / "vault" / "signd.py")], env=e, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    sock = work / "run" / "s.sock"
    for _ in range(50):
        if sock.exists():
            break
        time.sleep(0.1)
    yield {"work": work, "sock": str(sock), "address": acct.address, "pk": pk.lower().removeprefix("0x"), "env": e}
    proc.terminate()
    proc.wait(5)
    subprocess.run(["rm", "-rf", str(work)])


def call(env, method, path, body=None):
    c = UnixHTTP(env["sock"])
    c.request(method, path, body=json.dumps(body) if body is not None else None,
              headers={"content-type": "application/json"} if body is not None else {})
    r = c.getresponse()
    return r.status, json.loads(r.read() or b"{}")


def test_socket_is_owner_only(env):
    mode = stat.S_IMODE(os.stat(env["sock"]).st_mode)
    assert mode == 0o600
    assert stat.S_IMODE(os.stat(Path(env["sock"]).parent).st_mode) == 0o700


def test_address(env):
    assert call(env, "GET", "/address/t1") == (200, {"agent": "t1", "address": env["address"]})


def test_out_of_scope_message_refused(env):
    code, r = call(env, "POST", "/sign", {"agent": "t1", "message": "Sign in to evil.example nonce 1"})
    assert code == 403 and "scope" in r["error"]


def test_in_scope_message_signed_and_recoverable(env):
    from eth_account import Account
    from eth_account.messages import encode_defunct
    msg = "AgenticPlace t1 note | hello"
    code, r = call(env, "POST", "/sign", {"agent": "t1", "message": msg})
    assert code == 200
    assert Account.recover_message(encode_defunct(text=msg), signature=r["signature"]) == env["address"]


def test_provenance_verifies_and_tamper_fails(env):
    code, rec = call(env, "POST", "/provenance", {"agent": "t1", "kind": "research", "slug": "r1", "body": "HBAR note v1"})
    assert code == 200 and rec["address"] == env["address"]
    assert rec["challenge"].startswith("AgenticPlace t1 research | slug=r1 | sha256=0x")
    assert call(env, "POST", "/verify", {"record": rec, "body": "HBAR note v1"}) == (200, {"ok": True})
    assert call(env, "POST", "/verify", {"record": rec, "body": "HBAR note v2"}) == (200, {"ok": False})
    forged = dict(rec, address="0x000000000000000000000000000000000000dEaD")
    assert call(env, "POST", "/verify", {"record": forged}) == (200, {"ok": False})


def test_pipe_in_slug_refused(env):
    # '|' would let a caller forge a different challenge layout
    code, _ = call(env, "POST", "/provenance", {"agent": "t1", "kind": "x", "slug": "a | sha256=0x00", "body": "b"})
    assert code == 400


def test_bad_agent_ids(env):
    for a in ("../x", "T1", "", "-x", "a" * 80, 7):
        assert call(env, "POST", "/sign", {"agent": a, "message": "AgenticPlace x"})[0] == 400


def test_keyless_agent_degrades(env):
    code, rec = call(env, "POST", "/provenance", {"agent": "nokey", "kind": "k", "slug": "s", "body": "b"})
    assert code == 404 and rec["signature"] is None


def test_audit_has_hashes_never_keys_or_messages(env):
    audit = Path(env["env"]["BANKON_DATA_DIR"]) / "signd-audit.jsonl"
    text = audit.read_text()
    assert stat.S_IMODE(os.stat(audit).st_mode) == 0o600
    assert "refused-scope" in text and "signed" in text
    assert env["pk"] not in text.lower()
    assert "evil.example" not in text  # only the sha256 of a message is logged


def test_oversized_body_refused(env):
    c = UnixHTTP(env["sock"])
    c.putrequest("POST", "/sign")
    c.putheader("content-length", str(2 << 20))
    c.endheaders()
    assert c.getresponse().status == 413
