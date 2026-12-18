#!/usr/bin/env python3
"""tty_test.py: the guards and the shell of www/tty/aptty.py, checked against a running copy on a test port.

    python3 tools/tty_test.py

It starts the helper (as you, with a test origin), speaks WebSocket to it as a browser would, and stops it.
Standard library only. Written 2026-12-18."""
import base64, json, os, re, secrets, socket, struct, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HELPER = os.path.join(ROOT, "www", "tty", "aptty.py")
PORT, ORIGIN = 7699, "http://127.0.0.1:8803"
passed = failed = 0


def ok(cond, name, got=None):
    global passed, failed
    passed += bool(cond); failed += not cond
    print(("ok   " if cond else "FAIL ") + name + ("" if cond or got is None else ": " + str(got)[:300]))


def start(*extra):
    p = subprocess.Popen([sys.executable, HELPER, "--port", str(PORT), "--origin", ORIGIN, "--shell", "/bin/sh"] + list(extra),
                         stderr=subprocess.PIPE, stdout=subprocess.DEVNULL, text=True)
    word, lines, t = None, [], time.time()
    while time.time() - t < 10:
        line = p.stderr.readline()
        lines.append(line)
        m = re.search(r"pairing word:\s+(\S+)", line)
        if m:
            word = m.group(1)
        if "Ctrl-C here" in line:
            break
    os.set_blocking(p.stderr.fileno(), False)
    return p, word


def stop(p):
    p.terminate()
    try:
        p.wait(5)
    except subprocess.TimeoutExpired:
        p.kill()


def logs(p):
    try:
        return p.stderr.read() or ""
    except (TypeError, OSError):
        return ""


class WS:
    def __init__(self, origin=ORIGIN, host="127.0.0.1:%d" % PORT, path="/tty"):
        self.s = socket.create_connection(("127.0.0.1", PORT), timeout=5)
        key = base64.b64encode(secrets.token_bytes(16)).decode()
        self.s.sendall(("GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\n"
                        "Sec-WebSocket-Version: 13\r\nOrigin: %s\r\n\r\n" % (path, host, key, origin)).encode())
        data = b""
        while b"\r\n\r\n" not in data:
            c = self.s.recv(4096)
            if not c:
                break
            data += c
        head, _, self.buf = data.partition(b"\r\n\r\n")
        self.status = int(head.split(b" ")[1]) if head else 0

    def send(self, obj):
        data = json.dumps(obj).encode(); mask = secrets.token_bytes(4); n = len(data)
        head = bytes([0x81]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack("!H", n))
        self.s.sendall(head + mask + bytes(b ^ mask[i & 3] for i, b in enumerate(data)))

    def _read(self, n):
        while len(self.buf) < n:
            c = self.s.recv(65536)
            if not c:
                raise EOFError()
            self.buf += c
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def frame(self, timeout=5):
        self.s.settimeout(timeout)
        b1, b2 = self._read(2)
        n = b2 & 0x7F
        if n == 126:
            n = struct.unpack("!H", self._read(2))[0]
        elif n == 127:
            n = struct.unpack("!Q", self._read(8))[0]
        return b1 & 0x0F, self._read(n)

    def until(self, pattern, timeout=6):
        """Read output until pattern appears; returns (text, close code or None)."""
        text, end = "", time.time() + timeout
        while time.time() < end:
            try:
                op, data = self.frame(max(0.1, end - time.time()))
            except (socket.timeout, EOFError):
                break
            if op == 8:
                return text, struct.unpack("!H", data[:2])[0] if len(data) >= 2 else 1005
            if op in (1, 2):
                text += data.decode("utf-8", "replace")
                if re.search(pattern, text):
                    return text, None
        return text, None

    def close(self):
        try:
            self.s.close()
        except OSError:
            pass


def main():
    p, word = start()
    ok(bool(word) and re.fullmatch(r"[a-z]+-[a-z]+-[a-z]+-\d\d", word or ""), "the helper prints a pairing word", word)
    try:
        listen = open("/proc/net/tcp").read()
        mine = [l.split()[1] for l in listen.splitlines()[1:] if l.split()[1].endswith(":%04X" % PORT) and l.split()[3] == "0A"]
        ok(mine == ["0100007F:%04X" % PORT], "it listens on 127.0.0.1 only", mine)

        w = WS(origin="https://evil.example"); ok(w.status == 403, "a page from another origin is refused (403)", w.status); w.close()
        w = WS(origin="null"); ok(w.status == 403, "an origin of null is refused", w.status); w.close()
        w = WS(host="attacker.example:%d" % PORT); ok(w.status == 403, "a wrong Host header is refused (DNS rebinding)", w.status); w.close()
        w = WS(path="/"); ok(w.status == 400, "anything but the WebSocket at /tty is refused", w.status); w.close()

        for i in range(6):  # a page that connects and goes away without a word is not guessing
            w = WS(); w.s.sendall(bytes([0x88, 0x82]) + b"\0\0\0\0" + struct.pack("!H", 1000)); w.close()
        time.sleep(0.4)
        ok(p.poll() is None, "six connections closed before pairing do not count as wrong words", p.poll())
        w = WS(); w.send({"pair": "wrong-word-here-11"}); _, code = w.until("x", 3)
        ok(code == 4001, "a wrong pairing word closes with 4001", code); w.close()

        w = WS(); ok(w.status == 101, "the right origin gets the WebSocket", w.status)
        w.send({"pair": word.upper(), "cols": 100, "rows": 30})
        op, data = w.frame(); info = json.loads(data.decode()) if op == 1 else {}
        ok(info.get("ok") is True and info.get("shell") == "/bin/sh", "the right word (any case) pairs, and says which shell", info)

        w2 = WS(); w2.send({"pair": word}); _, code2 = w2.until("x", 3)
        ok(code2 == 4009, "a second connection is told busy (4009) while the first holds the shell", code2); w2.close()

        w.send({"in": "echo hi-$((40+2))\n"}); text, _ = w.until(r"hi-42")
        ok("hi-42" in text, "a command runs in the real shell (echo hi-$((40+2)) → hi-42)", text[-200:])
        w.send({"in": "stty size\n"}); text, _ = w.until(r"\b30 100\b")
        ok("30 100" in text, "the pty has the size the page gave (30 rows, 100 columns)", text[-120:])
        w.send({"size": [120, 40]}); w.send({"in": "stty size\n"}); text, _ = w.until(r"\b40 120\b")
        ok("40 120" in text, "a new size reaches the pty", text[-120:])
        w.send({"in": "echo $TERM $PAGER $APTTY\n"}); text, _ = w.until(r"dumb cat 1")
        ok("dumb cat 1" in text, "the shell gets TERM=dumb, PAGER=cat and APTTY=1", text[-120:])
        # the pty echoes what is typed, so each answer is computed: its text is not in the echo
        t0 = time.time(); w.send({"in": "sleep 30; echo SL$((1))EPT\n"}); time.sleep(0.6); w.send({"in": "\u0003"}); w.send({"in": "echo after-$((1+1))\n"})
        text, _ = w.until(r"after-2\b", 6)
        ok("after-2" in text and "SL1EPT" not in text and time.time() - t0 < 5, "Ctrl-C stops sleep 30 at once", "%.1f s: %r" % (time.time() - t0, text[-160:]))
        w.send({"in": "exit\n"}); _, code = w.until(r"$^", 5)
        ok(code == 1000, "exit ends the shell and closes the connection (1000)", code); w.close()

        w = WS(); w.send({"pair": word}); w.frame(); w.close(); time.sleep(0.5)
        w = WS(); w.send({"pair": word}); op, _ = w.frame()
        ok(op == 1, "after a page goes away, the next one can pair", op); w.close()
    finally:
        stop(p)
    out = logs(p)
    ok("page → shell: echo hi-$((40+2))" in out and "Ctrl-C" in out, "the helper's terminal shows each line the page sent", out[-300:])
    ok("refused: Origin 'https://evil.example'" in out and "WRONG pairing word" in out, "and every refusal")

    p, word = start("--idle", "2")
    try:
        w = WS(); w.send({"pair": word}); w.frame(); _, code = w.until(r"$^", 6)
        ok(code == 4008, "after --idle seconds without input the session ends (4008)", code); w.close()
    finally:
        stop(p)

    p, word = start()
    try:
        for i in range(5):
            w = WS(); w.send({"pair": "no-no-no-%d" % (10 + i)}); w.until("x", 2); w.close()
        time.sleep(0.5)
        ok(p.poll() == 3, "five wrong words and the helper exits", p.poll())
    finally:
        stop(p)

    r = subprocess.run([sys.executable, HELPER, "--origin", "https://agenticplace.pythai.net/"], capture_output=True, text=True, timeout=10)
    ok(r.returncode != 0 and "no path" in r.stderr, "an --origin with a path is refused at start", r.stderr.strip())
    print("%d passed, %d failed" % (passed, failed))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
