#!/usr/bin/env python3
"""signd.py: the loopback signing service. Agents ask it for signatures; none of them ever holds a key.

The AgenticPlace version of mindX's wordpress.agent service: AuthorAgent never touches a key, it asks a
loopback service, which opens the vault per request (agentsign.py) and locks it again.

  vault/.venv/bin/python vault/signd.py            # listens on bankon-vault/run/signd.sock (mode 0600)

Transport: HTTP over a Unix socket. Only the owner can connect (the file mode is the authentication), nothing
listens on TCP, and no other user or remote host can reach it.

  GET  /address/<agent>                              -> {"agent", "address"}
  POST /provenance {"agent","kind","slug","body"}    -> provenance record (the server hashes the body itself)
  POST /sign       {"agent","message"}               -> {"signature","address"}; only messages allowed by policy
  POST /verify     {"record", "body"?}               -> {"ok": bool}

Policy (bankon-vault/signd.json, optional): {"agents": {"<agent>": {"prefixes": ["..."], "per_minute": 60}}}.
Without a policy file every agent gets one prefix, "AgenticPlace <agent> ", the provenance challenges. A raw
/sign request for anything else (a login challenge for another site, a permit, a transaction hash) is refused.
Every /provenance and /sign request that names a valid agent is appended to bankon-vault/data/signd-audit.jsonl
(mode 0600): agent, endpoint, the message's sha256, result. The message itself and the key are never written.
/address and /verify use no key and are not logged.
"""
from __future__ import annotations

import json
import os
import socketserver
import sys
import time
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import agentsign  # noqa: E402

ROOT = HERE.parent / "bankon-vault"
SOCK = Path(os.environ.get("SIGND_SOCKET", ROOT / "run" / "signd.sock"))
POLICY = Path(os.environ.get("SIGND_POLICY", ROOT / "signd.json"))
AUDIT = Path(os.environ.get("BANKON_DATA_DIR", ROOT / "data")) / "signd-audit.jsonl"
AGENT_OK = set("abcdefghijklmnopqrstuvwxyz0123456789-")
MAX_BODY = 1 << 20


def load_policy() -> dict:
    return json.loads(POLICY.read_text()) if POLICY.exists() else {"agents": {}}


def rules_for(policy: dict, agent: str) -> dict:
    r = policy.get("agents", {}).get(agent, {})
    return {"prefixes": r.get("prefixes", [f"AgenticPlace {agent} "]), "per_minute": int(r.get("per_minute", 60))}


_recent: dict[str, deque] = defaultdict(deque)


def rate_ok(agent: str, per_minute: int) -> bool:
    q, now = _recent[agent], time.time()
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= per_minute:
        return False
    q.append(now)
    return True


def audit(**kw) -> None:
    AUDIT.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(AUDIT, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)  # owner-only from the moment it exists
    with os.fdopen(fd, "a") as f:
        f.write(json.dumps({"ts": time.time(), **kw}) + "\n")
    os.chmod(AUDIT, 0o600)


class Handler(BaseHTTPRequestHandler):
    server_version = "agenticplace-signd/1"

    def log_message(self, *_a) -> None:  # requests go to the audit file, not stderr
        pass

    def _send(self, code: int, obj: dict) -> None:
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def _agent(self, a) -> str | None:
        return a if isinstance(a, str) and 0 < len(a) < 64 and set(a) <= AGENT_OK and a[0] != "-" else None

    def do_GET(self) -> None:
        parts = self.path.strip("/").split("/")
        if len(parts) == 2 and parts[0] == "address" and (agent := self._agent(parts[1])):
            addr = agentsign.address_of(agent)
            return self._send(200 if addr else 404, {"agent": agent, "address": addr})
        self._send(404, {"error": "not found"})

    def do_POST(self) -> None:
        try:
            n = int(self.headers.get("content-length") or 0)
        except ValueError:
            return self._send(400, {"error": "bad content-length"})
        if n <= 0 or n > MAX_BODY:
            return self._send(413, {"error": "body missing or too large"})
        try:
            req = json.loads(self.rfile.read(n))
        except ValueError:  # bad JSON or bytes that are not UTF-8
            return self._send(400, {"error": "bad json"})
        if not isinstance(req, dict):
            return self._send(400, {"error": "the body must be a JSON object"})
        ep = self.path.strip("/")
        if ep == "verify":
            record = req.get("record")
            try:
                ok = isinstance(record, dict) and agentsign.verify(record, req.get("body"))
            except Exception:  # noqa: BLE001  a malformed record or signature is simply not valid
                ok = False
            return self._send(200, {"ok": bool(ok)})
        agent = self._agent(req.get("agent"))
        if not agent:
            return self._send(400, {"error": "bad agent id"})
        rules = rules_for(load_policy(), agent)
        if not rate_ok(agent, rules["per_minute"]):
            audit(agent=agent, ep=ep, result="rate-limited")
            return self._send(429, {"error": "rate limit"})
        if ep == "provenance":
            body, kind, slug = req.get("body"), str(req.get("kind", "")), str(req.get("slug", ""))
            if not isinstance(body, str) or not kind or "|" in kind + slug:
                return self._send(400, {"error": "need body, kind, slug (no '|')"})
            rec = agentsign.provenance(agent, kind, slug, body)
            audit(agent=agent, ep=ep, sha256=rec["content_sha256"], result="signed" if rec["signature"] else "no-key")
            return self._send(200 if rec["signature"] else 404, rec)
        if ep == "sign":
            msg = req.get("message")
            if not isinstance(msg, str):
                return self._send(400, {"error": "need message"})
            h = agentsign.sha256_hex(msg)
            if not any(msg.startswith(p) for p in rules["prefixes"]):
                audit(agent=agent, ep=ep, sha256=h, result="refused-scope")
                return self._send(403, {"error": "message outside this agent's signing scope", "allowed_prefixes": rules["prefixes"]})
            res = agentsign.sign_as(agent, msg)
            audit(agent=agent, ep=ep, sha256=h, result="signed" if res else "no-key")
            if not res:
                return self._send(404, {"error": f"no key for {agent}"})
            return self._send(200, {"agent": agent, "address": res[1], "signature": res[0], "message_sha256": h})
        self._send(404, {"error": "not found"})


class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True

    def get_request(self):  # BaseHTTPRequestHandler wants a (host, port) client address
        sock, _ = super().get_request()
        return sock, ("unix", 0)


def main() -> None:
    if len(str(SOCK).encode()) > 104:
        sys.exit(f"socket path too long for AF_UNIX ({len(str(SOCK))} bytes): set SIGND_SOCKET to a shorter path")
    SOCK.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(SOCK.parent, 0o700)
    if SOCK.exists():
        SOCK.unlink()
    old = os.umask(0o177)
    try:
        srv = Server(str(SOCK), Handler)
    finally:
        os.umask(old)
    os.chmod(SOCK, 0o600)
    print(f"signd listening on {SOCK}", flush=True)
    try:
        srv.serve_forever()
    finally:
        SOCK.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
