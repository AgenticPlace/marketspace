#!/usr/bin/env python3
"""gate_test.py: run gate.php in a real PHP and try to get past it. PHP=/path/to/php python3 gate_test.py

The files are laid out as on the site (api/overlord-gate.php, overlord/private/). Only the call to the agent server is
replaced: each token stands for one answer it could give. Stdlib only; nothing leaves this machine."""
import json, os, pathlib, shutil, socket, subprocess, sys, tempfile, time, urllib.error, urllib.parse, urllib.request
HERE = pathlib.Path(__file__).resolve().parent
PHP = os.environ.get("PHP") or shutil.which("php") or sys.exit("no PHP: set PHP=")
ME = "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169"
def who(rung, rank, *hits, **more): return 200, {"address": ME, "rung": {"id": rung, "rank": rank}, "recognized": [dict(zip(("id", "rung", "chain"), h)) for h in hits], "errors": [], **more}
OWN, PRIM = ("bankon-owner", "overlord", 1), ("bankon-primary", "overlord", 1)
NFT, MINDZ = ("mastermind", "mastermind", 137), ("mindz", "mastermind", 137)
CASES = {  # name: (agent server's answer, what the gate must say)
    "owner of bankon.eth": (who("overlord", 7, OWN), 200), "primary name bankon.eth": (who("overlord", 7, PRIM), 200),
    "the name's other holder 0x5416, owner of bankon.eth": (who("overlord", 7, OWN, address="0x54165AdA93FA752cfec95F3f3bAE2676D3752A99"), 403),
    "0x5416 with both rules": (who("overlord", 7, OWN, PRIM, address="0x54165AdA93FA752cfec95F3f3bAE2676D3752A99"), 403),
    "the holder of mindx.eth": (who("owner", 5, ("mindx-owner", "owner", 1), address="0x92d7795EF1e654543b15a3945ABe9a6B620b4871"), 403),
    "the OVERLORD wallet, bankon.eth no longer its name": (who("member", 2), 403), "the OVERLORD wallet in lower case": (who("overlord", 7, PRIM, address=ME.lower()), 200),
    "bankon.eth holding a MASTERMIND NFT": (who("mastermind", 8, NFT, OWN), 200),
    "MASTERMIND NFT holder": (who("mastermind", 8, NFT), 403), "MINDZ holder": (who("mastermind", 8, MINDZ), 403),
    "OVERSEER: holds mindx.eth": (who("overseer", 6, ("mindx-owner", "overseer", 1), address="0x92d7795EF1e654543b15a3945ABe9a6B620b4871"), 403),
    "OVERSEER: mindx.eth moved to the 666 wallet": (who("overseer", 6, ("mindx-owner", "overseer", 1), address="0x66604f48ef245f60C5E0cF8f94446cd6832f0666"), 403),
    "OVERSEER rule on a test chain": (who("overseer", 6, ("mindx-owner", "overseer", 11155111), address="0x92d7795EF1e654543b15a3945ABe9a6B620b4871"), 403),
    "OVERSEER: a name under mindx.eth": (who("owner", 5, ("mindx-subname", "owner", 1), address="0x92d7795EF1e654543b15a3945ABe9a6B620b4871"), 403),
    "OVERSEER rule, no address": (who("overseer", 6, ("mindx-owner", "overseer", 1), address=None), 403),
    "overseer": (who("overseer", 6), 403), "any signed wallet": (who("member", 2), 403), "another ENS name": (who("recognized-participant", 1, ("ens-name", "recognized-participant", 1)), 403),
    "rank says overlord, nothing recognised": (who("overlord", 7), 403), "right id, wrong rung": (who("owner", 5, ("bankon-owner", "owner", 1)), 403),
    "right id, a test chain": (who("overlord", 7, ("bankon-owner", "overlord", 11155111)), 403), "rank as text 9": (who("overlord", "9"), 403),
    "no address": (who("overlord", 7, OWN, address=None), 403), "recognized is true": (who("overlord", 7, recognized=True), 403), "recognized id is 0": (who("overlord", 7, recognized=[{"id": 0, "rung": "overlord", "chain": 1}]), 403),
    "session refused": ((401, {"error": "Sign in first."}), 401), "agent server 403": ((403, {}), 403), "agent server down": ((0, None), 502), "agent server 500": ((500, {}), 502),
    "not JSON": ((200, "<html>overlord</html>"), 403), "redirect with a good body": ((302, who("overlord", 7, OWN)[1]), 403), "empty": ((200, ""), 403)}
def main():
    root = pathlib.Path(tempfile.mkdtemp()); (root / "api").mkdir(); (root / "overlord").mkdir(); shutil.copy(HERE / "gate.php", root / "api/overlord-gate.php"); shutil.copytree(HERE / "private", root / "overlord/private")
    for f in (root / "overlord/private").glob("mint*"): f.unlink()
    table = {"token-for-case-%02d" % i: [a[0][0], a[0][1] if isinstance(a[0][1], str) else json.dumps(a[0][1])] for i, a in enumerate(CASES.values())}
    (root / "stub.php").write_text("<?php const CURLOPT_RETURNTRANSFER=1,CURLOPT_TIMEOUT=2,CURLOPT_CONNECTTIMEOUT=3,CURLOPT_FOLLOWLOCATION=4,CURLOPT_USERAGENT=5,CURLOPT_HTTPHEADER=6,CURLINFO_HTTP_CODE=7;\n"
        "function curl_init($u){ return (object)['u'=>$u]; } function curl_setopt_array($c,$o){ $c->o=$o; }\n"
        "function curl_exec($c){ if($c->u!=='https://agents.agenticplace.pythai.net/login333/recognize'||$c->o[4]!==false) return false; $t=json_decode(file_get_contents(__DIR__.'/table.json'),true); $k=substr($c->o[6][1],22); $c->r=$t[$k]??[401,'{}']; return $c->r[0]?$c->r[1]:false; }\n"
        "function curl_getinfo($c,$w){ return $c->r[0]??0; } function curl_close($c){}")
    (root / "table.json").write_text(json.dumps(table)); s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    srv = subprocess.Popen([PHP, "-n", "-d", "auto_prepend_file=" + str(root / "stub.php"), "-S", "127.0.0.1:%d" % port, "-t", str(root)], stderr=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
    def ask(path, data=None, method="POST"):
        r = urllib.request.Request("http://127.0.0.1:%d/%s" % (port, path), data=urllib.parse.urlencode(data).encode() if data is not None else None, method=method)
        try:
            with urllib.request.urlopen(r, timeout=10) as a: return a.status, a.read(), a.headers
        except urllib.error.HTTPError as e: return e.code, e.read(), e.headers
    bad = 0
    def check(name, ok):
        nonlocal bad; bad += not ok; print(("ok    " if ok else "FAIL  ") + name)
    try:
        for _ in range(50):
            try: socket.create_connection(("127.0.0.1", port), 1).close(); break
            except OSError: time.sleep(.1)
        G = "api/overlord-gate.php?f="; secret = (HERE / "private/inft.html.php").read_bytes().split(b"?>\n", 1)[1]
        for i, (name, (_, want)) in enumerate(CASES.items()):
            code, body, h = ask(G + "inft.html", {"token": "token-for-case-%02d" % i}); check("%s: %d" % (name, want), code == want and (body == secret if want == 200 else secret[:60] not in body and len(body) < 200) and h["Cache-Control"] == "no-store")
        good = {"token": "token-for-case-00"}
        # the OVERSEER: the holder of mindx.eth gets the names launch and nothing else
        over = {n: {"token": "token-for-case-%02d" % list(CASES).index(n)} for n in CASES if n.startswith("OVERSEER")}
        seer = over["OVERSEER: holds mindx.eth"]; mine = ("launch.html", "launch.js", "deploy-core.js", "mindx.json", "inft.json", "mindx.html", "mindx.js")
        check("the OVERSEER is sent the names launch whole (%d files)" % len(mine), all(ask(G + f, seer)[:2] == (200, (root / "overlord/private" / (f + ".php")).read_bytes().split(b"?>\n", 1)[1]) for f in mine))
        rest = [f.name[:-4] for f in sorted((root / "overlord/private").iterdir()) if f.name[:-4] not in mine]
        check("the OVERSEER is refused every other file (%d)" % len(rest), all(ask(G + f, seer)[0] == 403 for f in rest))
        check("a moved name moves the right: another wallet holding mindx.eth gets in", ask(G + "launch.html", over["OVERSEER: mindx.eth moved to the 666 wallet"])[0] == 200)
        check("not the OVERSEER: the old rung, a test chain, a rank alone, a subname, no address", [ask(G + "launch.html", {"token": "token-for-case-%02d" % list(CASES).index(n)})[0] for n in ("the holder of mindx.eth", "OVERSEER rule on a test chain", "overseer", "OVERSEER: a name under mindx.eth", "OVERSEER rule, no address")] == [403] * 5)
        check("GET is refused, token in the address or not", ask(G + "inft.html&token=token-for-case-00", method="GET")[0] == 405)
        check("no token, a short one, a list, a line break", [ask(G + "inft.html", d)[0] for d in ({}, {"token": "x"}, {"token[]": "token-for-case-00"}, {"token": "token-for-case-00\r\nX: y"}, {"token": "token-for-case-00\n"})] == [401] * 5)
        check("names outside the list, and paths", [ask("api/overlord-gate.php" + q, good)[0] for q in ("", "?f=", "?f[]=inft.html", "?f=../private/inft.html", "?f=inft.html.php", "?f=inft.html%00", "?f=gate.php")] == [404] * 7)
        check("the minter is not there, even for the OVERLORD", ask(G + "mint.html", good)[0] == 404)
        files = sorted((root / "overlord/private").iterdir()); check("every private file answers a direct request with an empty 404 (%d)" % len(files), all(ask("overlord/private/" + f.name, method="GET")[:2] == (404, b"") for f in files))
        check("every private file reaches the OVERLORD whole", all(ask(G + f.name[:-4], good)[1] == f.read_bytes().split(b"?>\n", 1)[1] for f in files))
        if (root / "overlord/private/tv.mp4.php").exists():
            code, body, h = ask(G + "tv.mp4", good); want = (root / "overlord/private/tv.mp4.php").read_bytes().split(b"?>\n", 1)[1]
            check("the television's video: whole, video/mp4, its length announced (%d bytes)" % len(want), code == 200 and body == want and h["Content-Type"] == "video/mp4" and h["Content-Length"] == str(len(want)))
            check("the video is refused to anyone else", ask(G + "tv.mp4", {"token": "token-for-case-02"})[0] == 403 and ask("overlord/private/tv.mp4.php", method="GET")[:2] == (404, b""))
    finally: srv.terminate(); srv.wait(); shutil.rmtree(root)
    print("%d failed" % bad); return bad
if __name__ == "__main__": sys.exit(1 if main() else 0)
