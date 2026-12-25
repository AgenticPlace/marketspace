#!/usr/bin/env python3
"""build_main_faq.py: the FAQ and Recent pages of www/main/, the production copy on Base.

  python3 deploy/build_main_faq.py

Reads www/mint-faq.html, www/thot-faq.html and www/mint-recent.html (written for the testnets) and writes their Base
copies into www/main/: addresses one folder up, Base in place of Hedera testnet, and the THOT answers that describe
THOT_v1 replaced by what THOT_v3 does (anyone anchors a THOT of their own; the attestation is optional). Every
replacement must be found, or the build stops. It reads no chain and uploads nothing."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]; WWW = ROOT / "www"; OUT = WWW / "main"
OWN = {p.name for p in OUT.iterdir() if p.is_file()} | {"mint-faq.html", "thot-faq.html", "mint-recent.html"}


def swap(s, a, b):
    """in the page, and in its structured data when the same sentence is there (with the tags taken out)"""
    if s.count(a) < 1: raise SystemExit(f"not found: {a[:70]!r}")
    s = s.replace(a, b); plain = lambda x: re.sub(r"<[^>]+>", "", x).replace('"', '\\"')
    return s.replace(plain(a), plain(b)) if plain(a) != a else s


def paths(h):
    def fix(m):
        attr, url = m.group(1), m.group(2); name = re.split(r"[?#]", url)[0]
        if re.match(r"(https?:|#|/|data:|mailto:)", url) or name in OWN or not name: return m.group(0)
        return f'{attr}="../{url}"'
    h = re.sub(r'\b(href|src)="([^"]*)"', fix, h)
    h = re.sub(r'(ap-shell\.js[^"]*" data-root=")"', r'\1../"', h)
    return h.replace("https://agenticplace.pythai.net/marketspace/mint-faq.html", "https://agenticplace.pythai.net/marketspace/main/mint-faq.html") \
            .replace("https://agenticplace.pythai.net/marketspace/thot-faq.html", "https://agenticplace.pythai.net/marketspace/main/thot-faq.html") \
            .replace("https://agenticplace.pythai.net/marketspace/mint-recent.html", "https://agenticplace.pythai.net/marketspace/main/mint-recent.html")


def words(t):
    for a, b in (("Hedera testnet", "Base"), ("HashScan", "BaseScan")): t = t.replace(a, b)
    return t


def mint_faq():
    t = (WWW / "mint-faq.html").read_text()
    t = swap(t, " Hedera testnet takes free test HBAR. On a live network the fee and the gas are real money, and the page says so before you sign. On Hedera the wallet must be an ECDSA account, which is what a browser wallet such as MetaMask creates.",
             " Base is a live network: the fee and the gas are real money, paid in ETH on Base, and the page shows both before you sign.")
    return structured(words(paths(t)))


def thot_faq():
    t = (WWW / "thot-faq.html").read_text()
    t = swap(t, "<p>Only an address with the <b>pillar role</b>. The contract checks it, on each chain. On Hedera testnet the role is held by the address bankon.eth resolves to, <code>0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169</code> (read from the chain on 2026-12-06). A visitor's wallet does not hold it.</p><p>The minter reads your wallet's role from the chain when you connect. Without the role you can still fill the form and run the dry run, and the dry run reports that the contract refuses.</p>",
             "<p>Anyone. On Base the contract is THOT_v3: any wallet anchors a THOT of its own. Leave Author empty and the THOT is yours.</p><p>Minting for <b>another</b> author needs the <b>pillar role</b>. The contract checks it, and the dry run says so before anything is sent.</p>")
    t = swap(t, "<p>The contract's admin grants it the pillar role. Any agent framework can be a pillar: it is granted the role and calls the contract when a reasoning step is worth anchoring. This site does not grant the role.</p>",
             "<p>The contract's admin grants it the pillar role. A pillar is an agent framework that anchors reasoning steps for the agents it runs. You do not need the role for a THOT of your own. This site does not grant the role.</p>")
    t = swap(t, "<li><b>Connect</b> the wallet that holds the pillar role, on the chain the page shows.</li><li><b>Give the memory</b>, as text or as its root hash, and an attestation.</li>",
             "<li><b>Connect</b> your wallet, on Base.</li><li><b>Give the memory</b>, as text or as its root hash. An attestation is optional.</li>")
    t = swap(t, "free test HBAR on Hedera testnet, real money on a live network. The contract charges no fee.", "ETH on Base, which is real money. The contract charges no fee.")
    t = swap(t, "Chain: 296</pre>", "Chain: 8453</pre>")
    t = swap(t, "<li>It mints on THOT_v1 only, one THOT per transaction.</li>", "<li>It mints on THOT_v3 only, one THOT per transaction.</li><li>The same author, memory and attestation give the same THOT: the contract refuses a second one.</li>")
    t = swap(t, 'contracts/inft4/src/THOT_v1.sol" rel="noopener">THOT_v1.sol</a>', 'contracts/inft4/src/THOT_v3.sol" rel="noopener">THOT_v3.sol</a>')
    return structured(words(paths(t)))


def structured(h):
    """the FAQPage data, written again from the answers on the page, so that the two cannot differ"""
    import html, json
    qa = re.findall(r"<details[^>]*><summary>(.*?)</summary><div>(.*?)</div></details>", h, flags=re.S)
    plain = lambda x: html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", x))).strip()
    items = [{"@type": "Question", "name": plain(q), "acceptedAnswer": {"@type": "Answer", "text": plain(a)}} for q, a in qa if not q.startswith("References")]
    data = json.dumps({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": items}, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    new, n = re.subn(r'<script type="application/ld\+json">\{"@context":"https://schema.org","@type":"FAQPage".*?</script>', lambda m: '<script type="application/ld+json">' + data + "</script>", h, count=1, flags=re.S)
    if n != 1: raise SystemExit("no FAQPage data found")
    return new


def recent(): return words(paths((WWW / "mint-recent.html").read_text()))


for name, make in (("mint-faq.html", mint_faq), ("thot-faq.html", thot_faq), ("mint-recent.html", recent)):
    out = make(); (OUT / name).write_text(out)
    left = sorted(set(re.findall(r"Hedera[^<.]{0,40}|testnet[^<.]{0,30}|HBAR", re.sub(r"<script.*?</script>", "", out, flags=re.S))))
    print(f"{name}: {len(out)} bytes" + (f" | still says: {left[:6]}" if left else ""))
