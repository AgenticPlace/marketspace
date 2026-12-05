"""Malformed requests to vault/signd.py get an HTTP answer, and none of them needs a key.

  vault/.venv/bin/python -m pytest vault/test_signd_requests.py -q

The service runs in this process on a throwaway socket, with the store pointed at an empty temporary
directory, so no vault and no key exist. The tests that sign are in test/vault/test_signd.py.
"""
from __future__ import annotations

import http.client
import json
import os
import socket
import sys
import tempfile
import threading
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent


class UnixHTTP(http.client.HTTPConnection):
    def __init__(self, path: str):
        super().__init__("localhost", timeout=10)
        self.unix_path = path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.connect(self.unix_path)


@pytest.fixture(scope="module")
def sock():
    with tempfile.TemporaryDirectory(prefix="ap-", dir="/tmp") as work:  # short: AF_UNIX paths are capped near 108 bytes
        saved = {k: os.environ.get(k) for k in ("BANKON_VAULT_DIR", "BANKON_DATA_DIR", "SIGND_SOCKET", "SIGND_POLICY")}
        os.environ.update(BANKON_VAULT_DIR=f"{work}/store", BANKON_DATA_DIR=f"{work}/data",
                          SIGND_SOCKET=f"{work}/s.sock", SIGND_POLICY=f"{work}/none.json")
        sys.path.insert(0, str(HERE))
        for m in ("signd", "agentsign"):
            sys.modules.pop(m, None)
        import signd
        srv = signd.Server(f"{work}/s.sock", signd.Handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            yield f"{work}/s.sock"
        finally:
            srv.shutdown()
            srv.server_close()
            for k, v in saved.items():
                os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
            assert not Path(work, "store", ".master.key").exists()  # no request made or unlocked a vault


def call(sock, path, body):
    c = UnixHTTP(sock)
    c.request("POST", path, body=json.dumps(body), headers={"content-type": "application/json"})
    r = c.getresponse()
    return r.status, json.loads(r.read() or b"{}")


def test_body_that_is_not_an_object(sock):
    assert call(sock, "/sign", ["agent", "t1"])[0] == 400
    assert call(sock, "/provenance", "text")[0] == 400


def test_content_length_that_is_not_a_number(sock):
    c = UnixHTTP(sock)
    c.putrequest("POST", "/sign")
    c.putheader("content-length", "abc")
    c.endheaders()
    assert c.getresponse().status == 400


def test_body_that_is_not_json(sock):
    c = UnixHTTP(sock)
    c.request("POST", "/sign", body=b"\xff\xfe{", headers={"content-type": "application/json"})
    assert c.getresponse().status == 400


def test_verify_of_a_malformed_record_is_false(sock):
    addr = "0x000000000000000000000000000000000000dEaD"
    assert call(sock, "/verify", {"record": "not a record"}) == (200, {"ok": False})
    assert call(sock, "/verify", {}) == (200, {"ok": False})
    wrong_length = {"challenge": "AgenticPlace t1 k | slug=s | sha256=0x00", "address": addr, "signature": "0x1234"}
    assert call(sock, "/verify", {"record": wrong_length}) == (200, {"ok": False})
    no_challenge = {"address": addr, "signature": "0x" + "11" * 65}
    assert call(sock, "/verify", {"record": no_challenge}) == (200, {"ok": False})
