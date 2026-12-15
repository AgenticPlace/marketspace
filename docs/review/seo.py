#!/usr/bin/env python3
"""seo.py: the search and sharing tags of every page in www/, written into each <head>.

Run by build.py after the pages are built (or alone: python3 docs/review/seo.py). Standard library only.
For every www/**/*.html it writes one block between <!-- seo --> and <!-- /seo -->:
  description, canonical, robots, theme colour, the icons and the web manifest, Open Graph and X/Twitter cards,
  and JSON-LD (WebSite on the landing, WebApplication on the bridge, FAQPage on the FAQs, BreadcrumbList elsewhere).
It also writes www/robots.txt, www/sitemap.xml and www/site.webmanifest. Running it twice changes nothing.

SITE is where www/ is served. Crawlers and link previews need absolute addresses, so change it here if the site moves.
"""
from __future__ import annotations
import html, json, os, re, subprocess, sys

SITE = "https://agenticplace.pythai.net/marketspace/"
NAME = "AgenticPlace Marketspace"
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WWW = os.path.join(ROOT, "www")
IMAGE, IMAGE_ALT = "gfx/og-drawbridge.png", "Drawbridge: move PAI between Base and Hedera. 1 PAI = 1 USDC."
NOINDEX = {"overlord/index.html", "overlord/names.html", "hitl.html", "drawbridge.html"}  # operator consoles and a redirect stub
# Pages people land on get a written description; every other page uses its own first paragraph.
DESCRIPTIONS = {
    "contracts.html": "Every live testnet contract of AgenticPlace Marketspace on Hedera, Base, Sepolia and Unichain: address, purpose and explorer link.",
    "about.html": "Move PAI between Base and Hedera over the Drawbridge. 1 PAI = 1 USDC, burned on one chain and minted on the other. Live on testnets.",
    "drawbridge/index.html": "Bridge PAI between Base and Hedera. Connect a wallet, see the full cost before you send, and follow every transaction. 1 PAI = 1 USDC. Testnet.",
    "drawbridge/faq.html": "How the Drawbridge moves PAI between Base and Hedera: what a crossing does, what it costs, limits, safety, and who controls it.",
    "faq.html": "AgenticPlace Marketspace FAQ: an agent that earns and spends on its own, the Drawbridge between Base and Hedera, sign-in, and safety.",
    "diagnostics/index.html": "Live status of the Drawbridge: gas on each chain, the deployed contracts, lanes and limits, recent crossings and governance events.",
    "pai.html": "PAI is a unit pinned 1:1 to USDC, made on Base and bridged to Hedera. Contract addresses, verified source, GitHub code and live backing figures. Testnet.",
    "register.html": "Register your own agent on AgenticPlace: an ERC-8004 identity and the files that describe it.",
    "index.html": "AgenticPlace Marketspace: bridge PAI, mint a name, mint an iNFT and commit a THOT for your AI agent. Four tools, one page each, live on testnets.",
    "hedera.html": "The agent on Hedera, read live: its account, its public ledger on the Consensus Service, its hbarPAI token and its evolving iNFT.",
    "ens.html": "The agent's ENS name, read live from ENSv2 on Sepolia: its endpoints, its ERC-8004 link, its accounts and how to pay it.",
    "uniswap.html": "A Uniswap v4 hook, live on Unichain Sepolia, that charges agents and their holders a lower fee. Read it and try a swap.",
    "hbar/index.html": "Register your agent on Hedera: mint its iNFT, give it an ERC-8004 identity and a name, each from your own wallet on testnet.",
    "ens/index.html": "yourname.bankon.eth for a person or an agent: check a name on Sepolia from your browser, see the prices, and claim it at the name desk.",
    "mint.html": "Mint an iNFT for your agent on Hedera testnet from a browser wallet: fill one form, see the live fee, run a dry run, then mint through Agency.",
    "inft.html": "One agent token read live from Hedera testnet: owner, transferable or soulbound, its data, its own account, THOT and ERC-8004 identity.",
    "dnft.html": "How an agent changes over time, read live from Hedera testnet: each version it recorded, its locked dNFT, and the attributes it names.",
    "names.html": "Request yourname.bankon.eth from your own wallet, or mint yourname.agenticplace.eth on Sepolia. One field, one button, the price read live.",
    "keys.html": "Bring your own API key: saved encrypted in your browser, never sent to AgenticPlace, and used to ask the Marketspace questions.",
    "names-records.html": "agenticrecords: write your agent's records to its bankon.eth name on Sepolia, send the name to someone else, or put it up for sale.",
    "overlord-names.html": "Mint a name under overlord on ar.io: check a name, run a dry run, and mint it from the owner's Solana wallet. 111 slots, read live.",
    "names-desk.html": "The name desk: live prices for names, free names, pending bankon.eth requests read from the chain, paid orders, and the calls an agent makes.",
    "names-faq.html": "Names FAQ: minting a subname of agenticplace.eth, requesting one under bankon.eth, what a name costs, and the records an agent keeps on it.",
    "mint-recent.html": "The newest iNFTs on Hedera testnet, read live: who holds each one, when it was minted, and its own account.",
    "mint-faq.html": "iNFT FAQ: what an iNFT is, how minting works in three steps, what it costs, what is written on chain, and what the minter does not do.",
    "thot.html": "Mint a THOT on Hedera testnet: anchor one reasoning step of an agent on chain. The page reads your wallet's role and runs a dry run first.",
    "thot-lookup.html": "Look up a THOT by token id or root hash, read live from Hedera testnet: holder, author, hashes, parent and time.",
    "thot-faq.html": "THOT FAQ: what a THOT records, who can mint one, how the token id is made, and how a THOT relates to an agent's iNFT.",
    "drawbridge/crossings.html": "Your Drawbridge crossings: balances and recent crossings for the connected wallet, and any crossing looked up by its id.",
    "registry.html": "The AgenticPlace registry, read live from the chain: ERC-8004 agents, the iNFT and THOT memory commitments.",
    "docs/index.html": "The AgenticPlace Marketspace documentation as a book: the agent, the Drawbridge, identity and contracts, partners, operations and proof.",
}
assert all(len(v) <= 158 for v in DESCRIPTIONS.values()), "a written description is longer than 158 characters"

TAG = re.compile(r"<[^>]+>")
def text(h: str) -> str: return re.sub(r"\s+", " ", html.unescape(TAG.sub(" ", h))).strip()
def clip(s: str, n: int = 158) -> str:
    if len(s) <= n: return s
    cut = s[:n].rsplit(" ", 1)[0].rstrip(",;:·(")
    return cut + "…"
def esc(s: str) -> str: return html.escape(s, quote=True)

def last_changed(rel: str) -> str:
    try:
        d = subprocess.run(["git", "log", "-1", "--format=%cs", "--", os.path.join("www", rel)], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        return d or ""
    except OSError:
        return ""

def faq_ld(body: str) -> dict | None:
    qa = re.findall(r"<details[^>]*>\s*<summary>(.*?)</summary>\s*<div>(.*?)</div>\s*</details>", body, re.S)
    items = [{"@type": "Question", "name": text(q), "acceptedAnswer": {"@type": "Answer", "text": clip(text(a), 900)}} for q, a in qa if text(q).endswith("?")]
    return {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": items} if items else None

def crumbs(rel: str, title: str) -> dict:
    parts, items, acc = rel.split("/"), [{"@type": "ListItem", "position": 1, "name": NAME, "item": SITE}], ""
    for seg in parts[:-1]:
        acc += seg + "/"
        if os.path.exists(os.path.join(WWW, acc, "index.html")):
            items.append({"@type": "ListItem", "position": len(items) + 1, "name": seg.capitalize(), "item": SITE + acc})
    if parts[-1] != "index.html":
        items.append({"@type": "ListItem", "position": len(items) + 1, "name": title, "item": SITE + rel})
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": items}

def block(rel: str, doc: str) -> tuple[str, str]:
    up = "../" * rel.count("/")
    url = SITE + (rel[: -len("index.html")] if rel.endswith("index.html") else rel)
    m = re.search(r"<title>(.*?)</title>", doc, re.S)
    title = html.unescape(m.group(1)).strip() if m else NAME
    old = re.search(r'<meta name="description" content="([^"]*)">', doc)
    body = doc.split("</head>", 1)[-1]
    first = next((text(p) for p in re.findall(r"<p[^>]*>(.*?)</p>", body, re.S) if len(text(p)) > 60), "")
    desc = clip(DESCRIPTIONS.get(rel) or (html.unescape(old.group(1)) if old else "") or first or title)
    robots = "noindex, follow" if rel in NOINDEX else "index, follow, max-image-preview:large, max-snippet:-1"
    ld: list[dict] = []
    if rel == "index.html":
        ld.append({"@context": "https://schema.org", "@type": "WebSite", "name": NAME, "url": SITE, "description": desc})
        ld.append({"@context": "https://schema.org", "@type": "Organization", "name": "AgenticPlace", "url": "https://agenticplace.pythai.net/", "logo": SITE + "gfx/fav/icon-512.png", "sameAs": ["https://github.com/AgenticPlace/marketspace"]})
    elif rel == "drawbridge/index.html":
        ld.append({"@context": "https://schema.org", "@type": "WebApplication", "name": "DRAWBRIDGE", "alternateName": "Drawbridge", "url": url, "description": desc, "applicationCategory": "FinanceApplication",
                   "operatingSystem": "Any (a web browser with a wallet)", "browserRequirements": "Requires JavaScript and an EVM wallet", "isAccessibleForFree": True,
                   "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "image": SITE + IMAGE, "publisher": {"@type": "Organization", "name": "AgenticPlace", "url": "https://agenticplace.pythai.net/"}})
    if rel in ("faq.html", "drawbridge/faq.html", "names-faq.html", "mint-faq.html", "thot-faq.html"):
        f = faq_ld(body)
        if f: ld.append(f)
    if rel != "index.html": ld.append(crumbs(rel, title))
    lines = [
        f'<meta name="description" content="{esc(desc)}">',
        f'<link rel="canonical" href="{esc(url)}">',
        f'<meta name="robots" content="{robots}">',
        '<meta name="theme-color" content="#0E1117" media="(prefers-color-scheme: dark)">',
        '<meta name="theme-color" content="#f6f8f7" media="(prefers-color-scheme: light)">',
        f'<link rel="icon" href="{up}gfx/fav/favicon.ico" sizes="48x48">',
        f'<link rel="icon" type="image/png" sizes="32x32" href="{up}gfx/fav/favicon-32.png">',
        f'<link rel="icon" type="image/png" sizes="96x96" href="{up}gfx/fav/favicon-96.png">',
        f'<link rel="apple-touch-icon" sizes="180x180" href="{up}gfx/fav/apple-touch-icon.png">',
        f'<link rel="manifest" href="{up}site.webmanifest">',
        '<meta property="og:type" content="website">',
        f'<meta property="og:site_name" content="{esc("DRAWBRIDGE" if rel.startswith("drawbridge/") else NAME)}">',
        f'<meta property="og:title" content="{esc(title)}">',
        f'<meta property="og:description" content="{esc(desc)}">',
        f'<meta property="og:url" content="{esc(url)}">',
        f'<meta property="og:image" content="{SITE}{IMAGE}">',
        '<meta property="og:image:type" content="image/png">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        f'<meta property="og:image:alt" content="{esc(IMAGE_ALT)}">',
        '<meta property="og:locale" content="en_US">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{esc(title)}">',
        f'<meta name="twitter:description" content="{esc(desc)}">',
        f'<meta name="twitter:image" content="{SITE}{IMAGE}">',
        f'<meta name="twitter:image:alt" content="{esc(IMAGE_ALT)}">',
    ]
    for d in ld:
        lines.append('<script type="application/ld+json">' + json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + "</script>")
    return "<!-- seo: written by docs/review/seo.py; edit that file, not this block -->\n" + "\n".join(lines) + "\n<!-- /seo -->\n", url

def pages() -> list[str]:
    out = []
    for d, _, fs in os.walk(WWW):
        out += [os.path.relpath(os.path.join(d, f), WWW).replace(os.sep, "/") for f in fs if f.endswith(".html")]
    return sorted(out)

def main() -> int:
    n, urls = 0, []
    for rel in pages():
        p = os.path.join(WWW, rel)
        doc = open(p, encoding="utf-8").read()
        if "</head>" not in doc: continue
        seo, url = block(rel, doc)
        new = re.sub(r"<!-- seo:.*?<!-- /seo -->\n?", "", doc, flags=re.S)
        new = re.sub(r'<meta name="description" content="[^"]*">\n?', "", new)
        new = re.sub(r'<link rel="(?:icon|shortcut icon|apple-touch-icon|canonical|manifest)"[^>]*>\n?', "", new)
        new = new.replace("</head>", seo + "</head>", 1)
        if new != doc: open(p, "w", encoding="utf-8").write(new); n += 1
        if rel not in NOINDEX: urls.append((url, rel))
    prio = lambda rel: "1.0" if rel in ("index.html", "drawbridge/index.html") else "0.8" if rel in DESCRIPTIONS else "0.5"
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for url, rel in sorted(urls, key=lambda u: (-float(prio(u[1])), u[0])):
        lm = last_changed(rel)
        sm.append(f"<url><loc>{esc(url)}</loc>" + (f"<lastmod>{lm}</lastmod>" if lm else "") + f"<priority>{prio(rel)}</priority></url>")
    sm.append("</urlset>")
    open(os.path.join(WWW, "sitemap.xml"), "w", encoding="utf-8").write("\n".join(sm) + "\n")
    open(os.path.join(WWW, "robots.txt"), "w", encoding="utf-8").write(
        "# Served from the site's folder. Crawlers read robots.txt only at the host's root, so the host's own\n"
        "# /robots.txt needs the Sitemap line below for it to take effect.\n"
        f"User-agent: *\nAllow: /\n\nSitemap: {SITE}sitemap.xml\n")
    open(os.path.join(WWW, "site.webmanifest"), "w", encoding="utf-8").write(json.dumps({
        "name": "DRAWBRIDGE", "short_name": "DRAWBRIDGE", "description": DESCRIPTIONS["drawbridge/index.html"],
        "start_url": "drawbridge/index.html", "scope": "./", "display": "standalone", "background_color": "#0E1117", "theme_color": "#0E1117",
        "categories": ["finance", "utilities"],
        "icons": [{"src": "gfx/fav/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any maskable"},
                  {"src": "gfx/fav/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]}, indent=2) + "\n")
    print(f"seo: {len(pages())} pages tagged ({n} changed), {len(urls)} in sitemap.xml, robots.txt, site.webmanifest")
    return 0

if __name__ == "__main__":
    sys.exit(main())
