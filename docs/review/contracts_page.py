#!/usr/bin/env python3
"""contracts_page.py: write www/contracts.html, every live contract with a link to its explorer page. Run by build.py.
Testnets: testnet/proof.json, the same record docs/review/testnet_proof.py checks live. Live networks: only what a receipt
read from the chain says (contracts/inft4/deployments/<chain>/inft4.json, written by script/receipt.py), so a contract
that is prepared but not deployed is never listed."""
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NETS = [  # key in proof.json, heading, explorer path for an address, one line about the network
    ("hedera-testnet", "Hedera testnet", "chain 296", "https://hashscan.io/testnet/contract/{a}",
     "The agent lives here: its account, its books, its iNFT and the Hedera side of the bridge."),
    ("base-sepolia", "Base Sepolia", "chain 84532", "https://base-sepolia.blockscout.com/address/{a}",
     "Where PAI is made from USDC: the Treasury, the Base side of the bridge, swaps through Uniswap, and the name escrow."),
    ("sepolia", "Sepolia", "chain 11155111", "https://sepolia.etherscan.io/address/{a}",
     "The agent's name on ENSv2 and its governed account."),
    ("unichain-sepolia", "Unichain Sepolia", "chain 1301", "https://unichain-sepolia.blockscout.com/address/{a}",
     "The Uniswap v4 fee hook."),
]
USE = [  # name starts with -> (page, label): where a visitor can use the contract from this site
    ("Drawbridge", "drawbridge/index.html", "Bridge"), ("Troll", "drawbridge/index.html", "Bridge"),
    ("CreditWell", "diagnostics/index.html", "Diagnostics"), ("Treasury", "pai.html", "PAI"), ("PAI ", "pai.html", "PAI"),
    ("hbarPAI", "pai.html", "PAI"), ("swapPAI", "pai.html", "PAI"), ("NameEscrow", "names-desk.html", "Name desk"), ("AgentNames", "names-desk.html", "Name desk"),
    ("mintPAI", "names-desk.html", "Name desk"), ("iNFT_7857", "mint.html", "Mint"), ("ERC-8004", "register.html", "Register"),
    ("AgentHolderFeeHook", "uniswap.html", "Uniswap"), ("AgentPass", "uniswap.html", "Uniswap"),
    ("HolderSwapRouter", "uniswap.html", "Uniswap"), ("agenticplace.eth", "ens.html", "ENS"),
    ("agent-8004.agenticplace.eth", "ens.html", "ENS"), ("agent-8004's Bloxchain", "hitl.html", "HITL"),
    ("agent-8004 TBA", "inft.html?id=1", "iNFT"), ("iNFTEvolution", "dnft.html?id=1", "dNFT"),
    ("dNFTEvolution", "dnft.html?id=1", "dNFT"), ("iNFTAttributes", "dnft.html?id=1", "dNFT"),
    ("THOT", "inft.html?id=1", "iNFT"), ("ERC6551Registry", "inft.html?id=1", "iNFT"), ("iNFTAccount", "inft.html?id=1", "iNFT"), ("Agency", "registry.html", "Agents"), ("SaucerSwap", "hedera.html", "Hedera"),
]
MAIN = [(8453, "Base", "https://basescan.org/address/{a}"), (1, "Ethereum", "https://etherscan.io/address/{a}"),
        (16661, "0G Aristotle", "https://chainscan.0g.ai/address/{a}"), (295, "Hedera", "https://hashscan.io/mainnet/contract/{a}")]
ROLE = {"iNFT_7857": "The agent as a token (ERC-7857)", "THOT_v1": "Anchors one reasoning step of an agent", "THOT_v3": "A fixed reference to data, with its royalty built in", "THlNK": "Collects and links THOTs as one token", "Agency": "Mints agents for a fee",
        "ERC6551Registry": "Gives each token its own account", "iNFTAccount": "The account of a token", "iNFTEvolution": "Records each version of an agent",
        "dNFTEvolution": "The locked token of a version", "iNFTAttributes": "The attributes of an agent", "THOTCommitmentRegistry": "Who may issue THOT roots"}
USE_MAIN = {"iNFT_7857": ("inft.html", "iNFT"), "Agency": ("mint.html", "Mint"), "THOT_v1": ("thot.html", "THOT"), "THOT_v3": ("thot.html", "THOT"), "dNFTEvolution": ("dnft.html", "dNFT")}
e = html.escape


def row(c, link):
    a = c["address"]
    hit = next(((p, l) for k, p, l in USE if c["name"].startswith(k)), None)
    if hit and not (ROOT / "www" / hit[0].split("?")[0]).exists():  # a page still being built: point at the Hedera page
        hit = ("hedera.html", "Hedera")
    use = f'<a href="{hit[0]}">{e(hit[1])}</a>' if hit else ""
    return (f'<tr><td>{e(c["name"])}</td><td><a class="mono" href="{link.format(a=a)}" rel="noopener">{a}</a> '
            f'<button type="button" class="copy" data-copy="{a}" aria-label="Copy the address of {e(c["name"])}">Copy</button></td>'
            f'<td>{e(c.get("role", ""))}</td><td>{use}</td></tr>')


def live_section(cid, name, link, rc):
    """One live network, from its receipt."""
    rows = ""
    for k, c in rc["contracts"].items():
        use = f'<a href="{USE_MAIN[k][0]}?chain={cid}">{USE_MAIN[k][1]}</a>' if k in USE_MAIN else ""
        rows += f'<tr><td>{e(k)}</td><td><a class="mono" href="{link.format(a=c["address"])}" rel="noopener">{c["address"]}</a></td><td>{e(ROLE[k])}</td><td>{use}</td></tr>'
    return (f'<section id="live-{cid}"><h2>{name} <small>live network, chain {cid} · {len(rc["contracts"])} live</small></h2>'
            f'<p>The fee and the gas are real money, paid in this chain&#39;s coin. Read from the chain {e(rc["readAt"])}.</p>'
            '<div class="table"><table><thead><tr><th>Contract</th><th>Address</th><th>What it does</th><th>Use it</th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div></section>')


def main():
    d = json.loads((ROOT / "testnet" / "proof.json").read_text())
    old = lambda c: "superseded" in c["name"]
    parts, total = [], 0
    for key, name, chain, link, about in NETS:
        cs = [c for c in d["contracts"] if c["network"] == key]
        live, past = [c for c in cs if not old(c)], [c for c in cs if old(c)]
        total += len(live)
        head = '<thead><tr><th>Contract</th><th>Address</th><th>What it does</th><th>Use it</th></tr></thead>'
        t = (f'<section id="{key}"><h2>{name} <small>{chain} · {len(live)} live</small></h2><p>{e(about)}</p>'
             f'<div class="table"><table>{head}<tbody>{"".join(row(c, link) for c in live)}</tbody></table></div>')
        if past:
            t += (f'<details><summary>{len(past)} earlier deployments, replaced on 2026-12-05</summary>'
                  f'<div class="table"><table>{head}<tbody>{"".join(row(c, link) for c in past)}</tbody></table></div></details>')
        parts.append(t + "</section>")
    receipts = [(cid, n, link, ROOT / f"contracts/inft4/deployments/{cid}/inft4.json") for cid, n, link in MAIN]
    receipts = [(cid, n, link, json.loads(f.read_text())) for cid, n, link, f in receipts if f.exists()]
    parts = [live_section(*x) for x in receipts] + parts
    real = sum(len(x[3]["contracts"]) for x in receipts)
    jump = " · ".join(f'<a href="#{k}">{n}</a>' for k, n in [(f"live-{x[0]}", x[1]) for x in receipts] + [x[:2] for x in NETS])
    each = 'Each address opens on its explorer, and "Use it" opens the page of this site that calls it.'
    sub = (f"{real} contracts on {len(receipts)} live network{'s' if len(receipts) > 1 else ''} and {total} on four public testnets. {each} Nothing has had an outside audit."
           if real else f"{total} contracts live on four public testnets. {each} Nothing here is on a mainnet, and nothing is audited.")
    word = "" if real else "testnet "
    page = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Contracts: every live {word}contract of AgenticPlace Marketspace</title>
<link rel="stylesheet" href="ap.css">
</head>
<body>
<script src="ap-shell.js" data-root="" data-page="contracts"></script>
<header class="top"><div class="wrap">
  <h1>Contracts</h1>
  <p class="sub">{sub}</p>
  <p>{jump}</p>
</div></header>
<main class="wrap">
<section><h2>The agent</h2>
<p>agent-8004 is Hedera account <a href="https://hashscan.io/testnet/account/0.0.11711769" rel="noopener">0.0.11711769</a> (<span class="mono">0x80040C8C06B886654bCc48fFf648514b7A2dC9F0</span>), ERC-8004 agentId 222. Its books are Consensus Service topic <a href="https://hashscan.io/testnet/topic/0.0.11711903" rel="noopener">0.0.11711903</a>. <a href="hedera.html">Read them live</a>.</p></section>
{"".join(parts)}
<section><h2>Check them yourself</h2>
<p>This page is written from <a href="https://github.com/AgenticPlace/marketspace/blob/main/testnet/proof.json">testnet/proof.json</a>. The same record is checked against the chains in <a href="docs/docs/status/TESTNET_PROOF.html">Proof of testnet</a>, and <a href="diagnostics/index.html">Diagnostics</a> reads the bridge's contracts live in your browser.</p></section>
</main>
</body>
</html>
"""
    (ROOT / "www" / "contracts.html").write_text(page)
    # the Hedera page carries the same rows for Hedera testnet, between two markers
    hp = ROOT / "www" / "hedera.html"; h = hp.read_text(); b0, b1 = "<!--HEDERA-CONTRACTS:BEGIN-->", "<!--HEDERA-CONTRACTS:END-->"
    if b0 in h and b1 in h:
        key, _, _, link, _ = NETS[0]
        rows = "".join(row(c, link) for c in d["contracts"] if c["network"] == key and not old(c))
        table = '<div class="table"><table><thead><tr><th>Contract</th><th>Address</th><th>What it does</th><th>Use it</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        hp.write_text(h[: h.index(b0) + len(b0)] + table + h[h.index(b1):])
    print(f"contracts.html: {total} live contracts on {len(NETS)} testnets")


if __name__ == "__main__":
    main()
