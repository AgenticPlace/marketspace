#!/usr/bin/env python3
"""build_main.py: www/main/, the production copy of the token screens, on Base.

  python3 deploy/build_main.py <folder holding the live marketspace files>

Copies mint.html, mint.js, dnft.html and dnft.js from the live marketspace almost as they are and points them at Base
(8453): the chain id, the explorer's paths, the names in the text. Writes main/chains.json from the handoff's own list
(deploy/docroot/overlord/src/inft.json). It reads no chain and uploads nothing; every state the pages show is read by
the visitor's browser. index.html, thot.html and thot.js in www/main/ are written by hand and are not touched here."""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]; OUT = ROOT / "www/main"; SRC = Path(sys.argv[1]); CID = 8453
OWN = {"mint-faq.html", "thot-faq.html", "mint-recent.html", "manage.html", "mint.html", "dnft.html", "thot.html", "thot-lookup.html", "index.html", "mint.js", "dnft.js", "thot.js", "chains.json", "mindx-names.js", "mindx-names.json", "main.js", "main-8004.js", "registrar.html", "registrar.js", "registrar.json", "main.css", "verify.html", "verify.js", "agent.json", "agent.mjs", "names.html", "names.js", "inft.html"}


def need(s, a, n=None):
    c = s.count(a)
    if c == 0 or (n is not None and c != n): raise SystemExit(f"expected {n or 'some'} of {a[:60]!r}, found {c}")


def swap(s, a, b, n=None): need(s, a, n); return s.replace(a, b)


def paths(h):
    """every address in the page that points at a file of the marketspace, one folder up, except this folder's own"""
    def fix(m):
        attr, url = m.group(1), m.group(2); name = re.split(r"[?#]", url)[0]
        if re.match(r"(https?:|#|/|data:|mailto:)", url) or name in OWN or not name: return m.group(0)
        return f'{attr}="../{url}"'
    h = re.sub(r'\b(href|src)="([^"]*)"', fix, h)
    # the shell is one folder up; ap-chains.js keeps data-root="" so it reads this folder's own chains.json
    return re.sub(r'(ap-shell\.js[^"]*" data-root=")"', r'\1../"', h)


def words(t):
    for a, b in (("Hedera testnet", "Base"), ("HashScan", "BaseScan"), ("on Hedera", "on Base"), ("for Hedera", "for Base")): t = t.replace(a, b)
    return t


def thot(c, A):
    """thot.js for THOT_v3: anyone anchors a THOT of their own; a pillar may anchor for another author"""
    t = (SRC / "thot.js").read_text()
    t = swap(t, "const HOME = 296; // Hedera testnet: where THOT_v1 is deployed", f"const HOME = {CID}; // Base: THOT_v3 (deploy/build_main.py)", 1)
    t = swap(t, "dep.THOT_v1", "dep.THOT_v3")
    t = swap(t, """  'function commit(address author, bytes32 rootHash, bytes32 chatID, address provider, bytes32 parentRootHash) returns (uint256 tokenId)',
  'function memories(uint256 tokenId) view returns (bytes32 rootHash, bytes32 chatID, address provider, bytes32 parentRootHash, uint40 timestamp, address pillar, address author)',
  'function rootIndex(bytes32 rootHash) view returns (uint256)',
""", """  'struct Anchor { bytes32 hash; uint8 kind; uint8 policy; uint8 element; uint32[4] shape; bytes32 vectorRoot; bytes32 modelId; uint256 parentId; uint256 runId; bytes32 provenance; address node; uint96 fixedWei; uint16 bps; address guard; string locator; }',
  'struct Reference { bytes32 hash; uint8 kind; uint8 policy; uint8 element; uint32[4] shape; bytes32 vectorRoot; bytes32 modelId; uint256 parentId; uint256 runId; bytes32 provenance; address node; address author; address guard; address pillar; uint40 timestamp; uint96 fixedWei; uint16 bps; }',
  'function anchor(address holder, Anchor a) returns (uint256)',
  'function commit(address author, address holder, Anchor a) returns (uint256)',
  'function idOf(address author, address sender, bytes32 hash, bytes32 provenance, bytes32 vectorRoot, bytes32 modelId) view returns (uint256)',
  'function referenceOf(uint256 id) view returns (Reference)',
  'function hashIndex(bytes32 hash) view returns (uint256)',
  'error AlreadyAnchored(uint256 tokenId)', 'error UnknownThot(uint256 tokenId)', 'error BadShape()', 'error BadEmbedding()', 'error BadLocator()',
""", 1)
    t = swap(t, "'error ZeroBytes32()', 'error ZeroAddress()', 'error UnknownParent(bytes32 parentRootHash)',", "'error ZeroBytes32()', 'error ZeroAddress()',", 1)
    t = swap(t, "  AccessControlUnauthorizedAccount: 'This wallet does not hold the pillar role, so the contract refuses the mint.',",
             "  AccessControlUnauthorizedAccount: 'Only a pillar may mint for another author. Leave Author empty to mint a THOT of your own.',\n"
             "  AlreadyAnchored: 'This THOT is on chain already: the same author, memory and attestation give the same token.',\n"
             "  UnknownThot: 'No THOT has the parent given.',", 1)
    t = swap(t, "  ZeroBytes32: 'The root hash and the attestation must both be given.',", "  ZeroBytes32: 'The root hash must be given.',", 1)
    # the form: the attestation is optional; the id is the contract's own answer (idOf), read once typing stops
    t = swap(t, "  if (!chat) need.push('an attestation'); else if (chat === zeroHash) need.push('an attestation that is not zero');\n", "", 1)
    t = swap(t, "  const ok = author && root && chat && root !== zeroHash && chat !== zeroHash;\n  const tokenId = ok ? BigInt(keccak256(encodePacked(['address', 'bytes32', 'bytes32'], [author, root, chat]))) : null;\n",
             "  const ok = !!(author && root && root !== zeroHash), prove = chat || zeroHash;\n  const tokenId = null;   // asked of the contract (idOf): it depends on who sends\n"
             "  // sane defaults for a memory: a dataset of bytes, free to move, no royalty, no embedding, no guard\n"
             "  const anchor = (parentId) => ({ hash: root, kind: 0, policy: 1, element: 0, shape: [0, 0, 0, 0], vectorRoot: zeroHash, modelId: zeroHash, parentId, runId: 0n, provenance: prove, node: prov, fixedWei: 0n, bps: 0, guard: zeroAddress, locator: '' });\n", 1)
    t = swap(t, "tokenId, args: [author || zeroAddress, root || zeroHash, chat || zeroHash, prov, parent] };", "tokenId, ok, prove, anchor };", 1)
    t = swap(t, "const p = await read('rootIndex', [s.parent]); if (mine !== seq) return;", "const p = await read('hashIndex', [s.parent]); if (mine !== seq) return;", 1)
    t = swap(t, "    if (s.tokenId !== null) { const o = await read('ownerOf', [s.tokenId]).catch(() => null); if (mine !== seq) return; if (o)",
             "    if (s.ok && account) { const id = await read('idOf', [s.author, account, s.root, s.prove, zeroHash, zeroHash]); if (mine !== seq) return;\n"
             "      $('th-id').textContent = short('0x' + id.toString(16).padStart(64, '0')); $('th-id').title = id.toString();\n"
             "      const o = await read('ownerOf', [id]).catch(() => null); if (mine !== seq) return; if (o)", 1)
    t = swap(t, "tag('th-role', r ? 'pillar' : 'not a pillar', r ? 'ok' : 'warn');", "tag('th-role', r ? 'pillar' : 'author', 'ok');", 1)
    t = swap(t, "    const call = { address: THOT, abi: ABI, functionName: 'commit', args: s.args, account };",
             "    const parentId = s.parent === zeroHash ? 0n : await read('hashIndex', [s.parent]);\n"
             "    if (s.parent !== zeroHash && parentId === 0n) throw new Error(WORDS.UnknownParent);\n"
             "    // your own THOT: anchor(holder, a), open to everyone. For another author: commit(author, holder, a), pillars only\n"
             "    const call = same(s.author, account) ? { address: THOT, abi: ABI, functionName: 'anchor', args: [account, s.anchor(parentId)], account }\n"
             "      : { address: THOT, abi: ABI, functionName: 'commit', args: [s.author, s.author, s.anchor(parentId)], account };", 1)
    t = swap(t, "quoted = { s, tokenId: sim.result, signed };", "quoted = { s, tokenId: sim.result, signed, call };", 1)
    t = swap(t, "wallet.writeContract({ chain: ch, address: THOT, abi: ABI, functionName: 'commit', args: q.s.args });", "wallet.writeContract({ chain: ch, address: THOT, abi: ABI, functionName: q.call.functionName, args: q.call.args });", 1)
    t = swap(t, "  const [owner, m] = await Promise.all([read('ownerOf', [tokenId]).catch(() => null), read('memories', [tokenId])]);", "  const [owner, m] = await Promise.all([read('ownerOf', [tokenId]).catch(() => null), read('referenceOf', [tokenId]).catch(() => null)]);", 1)
    t = swap(t, "  if (!owner) { kv(body,", "  if (!owner || !m) { kv(body,", 1)
    t = swap(t, "  const [root, chat, prov, parent, ts, by, author] = m;", "  const root = m.hash, chat = m.provenance, prov = m.node, parent = m.parentId, ts = m.timestamp, by = m.pillar, author = m.author;", 1)
    t = swap(t, "kv(body, 'Minted by', [code(by), ' (the pillar)']);", "kv(body, 'Minted by', [code(by), same(by, author) ? ' (the author)' : ' (a pillar)']);", 1)
    t = swap(t, "kv(body, 'Attestation', code(chat));", "kv(body, 'Attestation', chat === zeroHash ? 'none' : code(chat));", 1)
    t = swap(t, "kv(body, 'Parent', parent === zeroHash ? 'none: a root memory' : link('thot-lookup.html?id=' + parent, parent));", "kv(body, 'Parent', parent === 0n ? 'none: a root memory' : link('thot-lookup.html?id=' + parent, 'THOT ' + short('0x' + parent.toString(16).padStart(64, '0'))));", 1)
    t = swap(t, "const byRoot = await read('rootIndex', [v]);", "const byRoot = await read('hashIndex', [v]);", 1)
    # the memory typed as text: THOT_v3 names the bytes by sha256
    t = swap(t, "$('th-text').addEventListener('input', () => { const t = $('th-text').value; $('th-root').value = t ? keccak256(stringToHex(t)) : ''; changed(); });",
             "const sha = async (t) => '0x' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');\n"
             "  const typed = async () => { const t = $('th-text').value, h = t ? await sha(t) : ''; if ($('th-text').value !== t) return; $('th-root').value = h; changed(); };\n"
             "  $('th-text').addEventListener('input', typed);\n"
             "  { const q = new URLSearchParams(location.search), text = q.get('text'), parent = (q.get('parent') || '').trim();   // from the name's page: the memory, and the root it follows\n"
             "    if (parent && isHash(parent)) { $('th-parent').value = parent; $('th-more').open = true; }\n"
             "    if (text) { $('th-text').value = text.slice(0, 20000); await typed(); } }", 1)
    t = swap(t, "dep.explorer + '/contract/' + ", "dep.explorer + '/address/' + "); t = swap(t, "dep.explorer + '/transaction/' + ", "dep.explorer + '/tx/' + ")
    t = t.replace(" * Library: viem", " * www/main/: adapted to THOT_v3 on Base by deploy/build_main.py (anchor for yourself, commit as a pillar, sha256 roots).\n * Library: viem", 1)
    t = swap(t, "go('thot-lookup.html?id=' + q.tokenId, 'Its page');", "go('thot-lookup.html?id=' + q.tokenId, 'Its page'); if (q.signed) go('verify.html', 'Verify the signature', true);", 1)
    (OUT / "thot.js").write_text(words(t))

    for page in ("thot.html", "thot-lookup.html"):
        h = words(paths((SRC / page).read_text()))
        h = re.sub(r'(<link rel="canonical" href="https://agenticplace\.pythai\.net/marketspace/)', r"\1main/", h)
        h = h.replace("<span>Testnet</span>", "<span>Base mainnet</span>")
        if page == "thot.html":
            h = swap(h, '<label for="th-chat">Attestation <button', '<label for="th-chat">Attestation <span class="opt">optional</span> <button', 1)
            h = swap(h, "<p>Only an address with the pillar role can mint a THOT. The contract checks it, not this page. Connect a wallet and the page reads its role from the chain.</p><p>A wallet without the role can fill the form and press testaMINT, the dry run, and it will say the contract refuses.</p>",
                     "<p>Anyone can mint a THOT of their own: the wallet that sends is the author. Only an address with the pillar role can mint one for another author. The contract checks it, not this page.</p><p>The dry run, testaMINT, is a free call: it asks the contract from your address and sends nothing.</p>", 1)
            h = swap(h, "The page hashes it in your browser with keccak-256", "The page hashes it in your browser with SHA-256", 1)
            h = swap(h, "<p>The hash of the author, the root hash and the attestation together. The same three always give the same token, so minting the same step twice changes nothing.</p>",
                     "<p>The contract's own answer (idOf) for the author, the sender, the root hash and the attestation together. The same four always give the same token, so the same step cannot be minted twice.</p>", 1)
            h = swap(h, "<p>The agent the step belongs to. The THOT is minted to this address. Leave it empty to use your wallet.</p>", "<p>The agent the step belongs to. The THOT is minted to this address. Leave it empty to use your wallet. Another address needs the pillar role.</p>", 1)
        h = h.replace('<a href="thot-lookup.html">Look up a THOT</a>', '<a href="thot-lookup.html">Look up a THOT</a> <a href="verify.html">Verify a signature</a>').replace('<a href="thot.html">Mint a THOT</a>', '<a href="thot.html">Mint a THOT</a> <a href="verify.html">Verify a signature</a>')
        (OUT / page).write_text(h)

    # verify.html: the lookup page's shell around the proof form (verify.js is written by hand)
    v = (OUT / "thot-lookup.html").read_text()
    v, n = re.subn(r"(?s)<main class=\"wrap\">.*?</main>.*?(<script src=\"\.\./ap-login\.js)", lambda m: VERIFY + m.group(1), v, count=1)
    if n != 1: raise SystemExit("thot-lookup.html: main not found")
    v = re.sub(r"<title>[^<]*</title>", "<title>Verify a THOT signature: proof of self, checked on Base with no wallet</title>", v, count=1)
    v = re.sub(r'(<meta name="description" content=")[^"]*', r"\1Paste a signed THOT attestation. The page checks the signature and reads Base to confirm the THOT carries its hash. No wallet, no gas.", v, count=1)
    v = v.replace("main/thot-lookup.html", "main/verify.html").replace('data-page="thot-lookup"', 'data-page="thot-verify"')
    v = swap(v, '<script type="module" src="thot.js', '<script type="module" src="verify.js"></script>\n<!-- script type="module" src="thot.js', 1)
    v = re.sub(r'(<!-- script type="module" src="thot\.js[^>]*)></script>', r"\1 -->", v, count=1)
    (OUT / "verify.html").write_text(v)


VERIFY = """<main class="wrap">
<div class="tool wide">
  <header class="tool-head"><h1>Verify a signature <span id="vf-state" class="tag">reading…</span> <button type="button" class="q" popovertarget="v-what" aria-label="About verifying">?</button></h1></header>
  <p class="tool-links"><span>Chain: Base</span> <span>No wallet, no gas: every check is a free read</span></p>
  <form class="tool-card" id="vf-form" autocomplete="off">
    <div class="tool-f">
      <label for="vf-proof">The proof <button type="button" class="q" popovertarget="v-proof" aria-label="About the proof">?</button></label>
      <textarea id="vf-proof" rows="9" spellcheck="false" placeholder='{ "message": "THOT attestation…", "signature": "0x…", "signer": "0x…", "attestation": "0x…" }'></textarea>
    </div>
    <div class="tool-f">
      <label for="vf-id">THOT token id <span class="opt">optional</span> <button type="button" class="q" popovertarget="v-id" aria-label="About the token id">?</button></label>
      <input id="vf-id" spellcheck="false" placeholder="Found from the proof when empty">
    </div>
    <button id="vf-go" type="submit" class="tool-go push">Verify</button>
    <p id="vf-msg" class="tool-msg" role="status" aria-live="polite"></p>
  </form>
  <div class="tool-card" id="vf-card" hidden>
    <h2>What the chain says</h2>
    <table><tbody id="vf-rows"></tbody></table>
    <p id="vf-verdict" class="tool-msg" role="status" aria-live="polite" hidden></p>
  </div>
  <p class="tool-links"><a href="thot.html">Mint a THOT</a> <a href="thot-lookup.html">Look up a THOT</a> <a href="index.html">Name, iNFT, THOT, dNFT</a> <span>Base mainnet</span></p>
</div>
</main>
<div id="v-what" popover class="note"><h2>Proof of self</h2>
<p>An agent signs the hash of what it remembered with its own key. Nothing is sent and no gas is paid. The THOT on chain carries only the hash of that signature.</p><p>Whoever holds the signature can show it. This page hashes it, checks who made it, and reads the THOT. If all lines hold, that address vouched for that memory, and the chain has said so since the THOT was minted.</p>
<p class="more"><button type="button" popovertarget="v-what" popovertargetaction="hide">Close</button></p></div>
<div id="v-proof" popover class="note"><h2>The proof</h2>
<p>On the THOT page, press Sign, then “Copy signature”. That gives the message, the signature, the signer and the attestation as JSON. Paste it here whole.</p><p>It is not sent anywhere. The page computes with it in your browser and asks Base's public node read-only questions.</p>
<p class="more"><button type="button" popovertarget="v-proof" popovertargetaction="hide">Close</button></p></div>
<div id="v-id" popover class="note"><h2>Token id</h2>
<p>Leave it empty when the signer minted the THOT itself: the contract gives the id from the signer, the root and the attestation. Give the id when a pillar minted it for the signer.</p>
<p class="more"><button type="button" popovertarget="v-id" popovertargetaction="hide">Close</button></p></div>

"""


def landing(c, A):
    """index.html: the mindx.eth subminter as the landing. Names stay on Ethereum; the agent's tokens are on Base."""
    cfg = json.loads((SRC / "mindx-names.json").read_text())
    cfg["$what"] = "www/main/: the same names (mindx.eth, on Ethereum), with the agent's tokens on Base. Written by deploy/build_main.py. " + cfg["$what"]
    cfg["agent"] = {"chainId": CID, "network": "Base", "rpc": c["rpc"], "explorer": c["explorer"], "inft": A["iNFT_7857"], "agency": A["Agency"], "evolution": A["iNFTEvolution"], "identity": "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432", "dnft": A["dNFTEvolution"], "thot": A["THOT_v3"]}
    (OUT / "mindx-names.json").write_text(json.dumps(cfg, indent=1) + "\n")

    j = (SRC / "mindx-names.js").read_text()
    j = swap(j, "from './vendor/viem-2.58.8.js", "from '../vendor/viem-2.58.8.js", 1)
    j = swap(j, "import('./mindx-ledger.js", "import('../mindx-ledger.js", 1); j = swap(j, "import('./pai-oracle.js", "import('../pai-oracle.js", 1)
    j, n = re.subn(r"const THOT = parseAbi\(\[.*?\]\);", "const THOT = parseAbi(['struct Reference { bytes32 hash; uint8 kind; uint8 policy; uint8 element; uint32[4] shape; bytes32 vectorRoot; bytes32 modelId; uint256 parentId; uint256 runId; bytes32 provenance; address node; address author; address guard; address pillar; uint40 timestamp; uint96 fixedWei; uint16 bps; }', 'function ownerOf(uint256 tokenId) view returns (address)', 'function referenceOf(uint256 id) view returns (Reference)']);   // THOT_v3", j, count=1)
    if n != 1: raise SystemExit("mindx-names.js: THOT abi not found")
    j = swap(j, "const m = await read(A.thot, THOT, 'memories', [id]); if (mine !== S.m) return null;\n    if (!m || same(m[0], ZERO32))", "const m = await read(A.thot, THOT, 'referenceOf', [id]); if (mine !== S.m) return null;\n    if (!m)", 1)
    j = swap(j, "const by = m[6]; if (owner", "const by = m.author; if (owner", 1)
    j = swap(j, "if (m) { root = m[0]; F.ok.first", "if (m) { root = m.hash; F.ok.first", 1)
    j = swap(j, "say('mx-m2', 'Written by ' + m[6] + ' on ' + new Date(Number(m[4]) * 1000)", "say('mx-m2', 'Written by ' + m.author + ' on ' + new Date(Number(m.timestamp) * 1000)", 1)
    j = swap(j, "const child = !!root && same(m[3], root);", "const child = !!root && m.parentId === ids.first;", 1)
    j = swap(j, "link('mx-a4', 'thot.html', { text: name + ', its state now.' });", "link('mx-a4', 'thot.html', S.found && S.found.root ? { text: name + ', its state now.', parent: S.found.root } : { text: name + ', its state now.' });", 1)
    j = swap(j, "  S.found = F; drawSave();\n}", "  F.root = root; S.found = F; drawSave();\n  if (root) link('mx-a4', 'thot.html', { text: name + ', its state now.', parent: root });   // the second THOT opens with its parent filled in\n}", 1)
    (OUT / "mindx-names.js").write_text(j)

    h = paths((SRC / "mindx.html").read_text())
    h = re.sub(r'(<link rel="canonical" href="https://agenticplace\.pythai\.net/marketspace/)mindx\.html', r"\1main/", h)
    h = swap(h, '<p class="tool-links"><span>ENS, on Ethereum mainnet</span> <span id="mx-state" class="tag">reading…</span></p>',
             '<p class="tool-links"><span>ENS, on Ethereum mainnet</span> <span id="mx-state" class="tag">reading…</span> <span>Agent tokens, on Base mainnet</span> <span id="mn-state" class="tag">reading…</span></p>\n'
             '  <p class="tool-msg" id="mn-line" role="status" aria-live="polite"></p>\n'
             '  <nav class="mn-path" aria-label="From the name to the agent"><a href="names.html"><b>1</b> Permaweb name</a><a href="#mx-form"><b>1</b> ENS name</a><a id="mn-p1" href="mint.html"><b>2</b> iNFT</a><a id="mn-p2" href="thot.html"><b>3</b> THOT</a><a id="mn-p3" href="dnft.html"><b>4</b> dNFT</a><a id="mn-p4" href="thot.html"><b>5</b> THOT</a></nav>', 1)
    h = swap(h, "</head>", '<link rel="stylesheet" href="main.css">\n</head>', 1)
    h = swap(h, "</head>", '<link rel="alternate" type="application/json" href="agent.json" title="This flow, for an agent">\n</head>', 1)
    h = swap(h, '<a href="dnft.html">dNFT</a> <a href="../names-faq.html">Names FAQ</a>', '<a href="dnft.html">dNFT</a> <a href="verify.html">Verify a signature</a> <a href="agent.json">For agents: agent.json</a> <a href="agent.mjs">agent.mjs</a> <a href="../names-faq.html">Names FAQ</a>', 1)
    h = swap(h, '<script type="module" src="mindx-names.js', '<script type="module" src="main.js"></script>\n<script type="module" src="mindx-names.js', 1)
    (OUT / "index.html").write_text(h)
    for page in ("mint.html", "dnft.html", "thot.html", "thot-lookup.html"):
        x = (OUT / page).read_text()
        (OUT / page).write_text(swap(x, "</head>", '<link rel="stylesheet" href="main.css">\n</head>', 1))



def agent(c, A):
    """agent.json: the same flow, for a program. It states no open or closed: that is read from the chain."""
    T = "(bytes32 hash, uint8 kind, uint8 policy, uint8 element, uint32[4] shape, bytes32 vectorRoot, bytes32 modelId, uint256 parentId, uint256 runId, bytes32 provenance, address node, uint96 fixedWei, uint16 bps, address guard, string locator)"
    base = "https://agenticplace.pythai.net/marketspace/main/"
    d = {
        "$what": "The name -> iNFT -> THOT -> dNFT flow of " + base + " for an agent. Written by deploy/build_main.py. Whether a step is open is never stated here: read the chain (node agent.mjs status). Views are free calls; nothing here holds a key.",
        "chainId": CID, "network": "Base", "rpc": c["rpc"], "explorer": c["explorer"], "audited": False,
        "contracts": {k: A[k] for k in ("iNFT_7857", "Agency", "THOT_v3", "iNFTEvolution", "dNFTEvolution", "iNFTAttributes", "ERC6551Registry", "iNFTAccount")},
        "minterRole": "0x9f2df0fed2c77648de5860a4cc508cd0818c85b8b8a1ab4ceeef8d981c8956a6",
        "flow": [
            {"step": "name", "what": "yourname.mindx.eth, an ENS name on Ethereum (chain 1). It holds the agent's tokens as text records.", "page": base, "records": {"agenticplace.inft": f"eip155:{CID}/erc721:{A['iNFT_7857']}/<id>", "agenticplace.thot.genesis": f"eip155:{CID}/erc721:{A['THOT_v3']}/<id>", "agenticplace.thot.latest": f"eip155:{CID}/erc721:{A['THOT_v3']}/<id>"}},
            {"step": "inft", "what": "The identity. Minted through the Agency, then released to the caller.", "page": base + "mint.html", "query": ["name", "uri", "desc", "image", "content", "from"], "openWhen": "iNFT_7857.hasRole(minterRole, Agency) and not Agency.paused()", "calls": ["Agency.quote(1, 0x0) with a gas price", "Agency.createAgency(p, agents) payable, value = 2 x quote", "Agency.releaseAgent(agencyId, tokenId)"]},
            {"step": "thot", "what": "A memory: the sha256 of its bytes, anchored. Anyone may anchor their own.", "page": base + "thot.html", "query": ["text", "parent"], "script": "node agent.mjs thot --from 0x… --text \"…\"", "calls": ["THOT_v3.anchor(holder, a)"], "defaults": {"kind": 0, "policy": 1, "element": 0, "shape": [0, 0, 0, 0], "fixedWei": 0, "bps": 0}},
            {"step": "dnft", "what": "The state now: one locked token per iNFT, held by the iNFT's own account. Anyone may mint it, once.", "page": base + "dnft.html", "query": ["id"], "script": "node agent.mjs dnft --from 0x… --id N", "calls": ["dNFTEvolution.mint(tokenId)"]},
            {"step": "thot", "what": "The memory of that state: a second THOT whose parentId is the first.", "script": "node agent.mjs thot --from 0x… --text \"…\" --parent 0xROOT"},
        ],
        "proofOfSelf": {"what": "The agent signs, off chain, a message naming the root hash, the contract and the chain. The THOT carries keccak256(signature) as provenance. Whoever holds the signature can prove who vouched; the check is free.",
                        "sign": "personal_sign", "message": "THOT attestation\nRoot hash: <0x root>\nContract: " + A["THOT_v3"] + "\nChain: " + str(CID), "attestation": "keccak256(signature)", "proof": {"message": "", "signature": "", "signer": "", "attestation": ""}, "verify": base + "verify.html"},
        "selectors": {"anchor": "0xbcb23349", "commit": "0x53b62bb5", "idOf": "0xbf3fecab", "hashIndex": "0x6ca8c7cc", "referenceOf": "0x98ce9e74", "ownerOf": "0x6352211e", "mint": "0xa0712d68", "hasRole": "0x91d14854", "paused": "0x5c975abb", "totalMinted": "0xa2309ff8", "accountOf": "0x8f4e4321", "versionCount": "0x03190e6d"},
        "errors": {},
        "abi": {
            "THOT_v3": [f"function anchor(address holder, {T} a) returns (uint256)", f"function commit(address author, address holder, {T} a) returns (uint256)", "function idOf(address author, address sender, bytes32 hash, bytes32 provenance, bytes32 vectorRoot, bytes32 modelId) view returns (uint256)", "function hashIndex(bytes32 hash) view returns (uint256)", "function ownerOf(uint256 tokenId) view returns (address)",
                        "function referenceOf(uint256 id) view returns ((bytes32 hash, uint8 kind, uint8 policy, uint8 element, uint32[4] shape, bytes32 vectorRoot, bytes32 modelId, uint256 parentId, uint256 runId, bytes32 provenance, address node, address author, address guard, address pillar, uint40 timestamp, uint96 fixedWei, uint16 bps))"],
            "dNFTEvolution": ["function mint(uint256 tokenId)", "function ownerOf(uint256 tokenId) view returns (address)", "function tokenURI(uint256 tokenId) view returns (string)"],
            "iNFTEvolution": ["function accountOf(uint256 tokenId) view returns (address)", "function versionCount(uint256 tokenId) view returns (uint256)"],
            "iNFT_7857": ["function hasRole(bytes32 role, address who) view returns (bool)", "function ownerOf(uint256 tokenId) view returns (address)", "function totalMinted() view returns (uint256)"],
            "Agency": [x.strip().strip("',") for x in re.findall(r"^\s*'(?:struct|function|error) [^\n]*',?$", (OUT / "mint.js").read_text(), re.M)][:40],
        },
        "pages": {"landing": base, "mint": base + "mint.html", "thot": base + "thot.html", "lookup": base + "thot-lookup.html", "dnft": base + "dnft.html", "verify": base + "verify.html", "script": base + "agent.mjs"},
    }
    d["errors"] = ERRORS
    (OUT / "agent.json").write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n")


ERRORS = {}   # selector -> name, filled by: python3 deploy/build_main.py <live> with cast on the PATH


FLOW_HTML = """    <section id="nf-show" class="nf-show" aria-labelledby="nf-h" hidden>
      <h2 id="nf-h">What it will show</h2>
      <div class="on-frame" id="nf-frame"><div class="on-frame-bar" aria-hidden="true"><i></i><i></i><i></i><span id="nf-addr"></span></div><iframe id="nf-view" class="on-mk-view" title="The page the name shows" sandbox></iframe></div>
      <p class="tool-msg" id="nf-what"></p>
      <button id="nf-go" type="button" class="tool-go push nf-big" disabled>PUBLISH</button>
      <p class="tool-msg" id="nf-why" role="status"></p>
      <p class="tool-msg nf-say" id="nf-say" role="status" aria-live="polite"></p>
      <p id="nf-next" class="nf-next" hidden></p>
      <h3>Done, and still to do</h3>
      <ol id="nf-tasks" class="nf-tasks" aria-label="Each task, and whether it is done"></ol>
      <p class="tool-msg" id="nf-sum" role="status" aria-live="polite"></p>
      <p class="tool-msg">Everything below is filled in already from the name. Leave it and press the button above, or change any of it first.</p>
    </section>
"""

FLOW_JS = r"""
/* ---------- www/main/: the name's page is shown first, with one large button under it, and every task is listed ----------
 * Added by deploy/build_main.py. It draws from the page's own state and calls the page's own publishNow() and mint();
 * it adds no way of sending anything. A task is ticked only from what the chain, the gateway or the wallet answered. */
var flow = { label: '', t: {} }, flowDoc = '', flowKey = '';
function flowDraw(f) {
  const box = $('nf-show'); if (!box || !cfg || !rec) return; f = f || form();
  const ok = LABEL.test(f.label) && f.label.length <= maxLen(); box.hidden = !ok; if (!ok) return;
  if (flow.label !== f.label) flow = { label: f.label, t: {} };
  const full = f.label + '_' + name + '.' + cfg.gateway, r = records[f.label], m = flow.minted, own = mine.length > 0, change = !!r && $('on-update').checked;
  const has = TX.test(f.target), free = !r && (known[f.label] || !listAt), can = may();
  // the picture: what is there, or what will be
  const fr = $('nf-view'), show = (key, src, doc) => { $('nf-frame').hidden = false; if (flowKey === key && (!doc || doc === flowDoc)) return; flowKey = key; flowDoc = doc || ''; if (doc) { fr.removeAttribute('src'); fr.srcdoc = doc; } else { fr.removeAttribute('srcdoc'); fr.src = src; } };
  let what;
  $('nf-h').textContent = m ? full + ' is minted' : has ? 'The page is on Arweave' : 'What ' + full + ' will show';
  $('nf-addr').textContent = 'https://' + full + '/';
  if (m) { show('id:' + m.target, 'https://' + turbo.gateway + '/' + m.target + '/'); what = 'This is the page as it is on Arweave now. The name opens it once the gateways have read the mint.'; }
  else if (has) { show('id:' + f.target, 'https://' + turbo.gateway + '/' + f.target + '/'); what = publishedId ? 'Published: this is the page, read back from Arweave. It has no name yet.' : 'The page at the address given.'; }
  else if (r && !change) { show('id:' + r.transactionId, 'https://' + turbo.gateway + '/' + r.transactionId + '/'); what = full + ' exists. This is what it shows now.'; }
  else if (own || !$('on-idpane').hidden) { $('nf-frame').hidden = true; flowKey = ''; what = own ? 'Your own files are the page. “Preview my edit” below shows them.' : 'Paste the id of the page below.'; }
  else { const o = madePage(), p = $('on-mk-pic').checked ? picture() : null; show('made', '', LAND.landing(Object.assign({}, o, { avatar: p ? p.url : '', share: !!o.address, favicon: ownFav }))); what = 'The default page, made from the name: its picture, its card for shared links and its record for agents. Nothing is sent yet.'; }
  $('nf-what').textContent = what;
  // the tasks
  const T = [], task = (k, text, done, note, href) => T.push({ k, text, done: !!done, note: note || '', href });
  const short = (a) => String(a).slice(0, 4) + '…' + String(a).slice(-4);
  task('name', 'Name chosen', free || change || m, m ? full : r ? (change ? full + ' is yours: this changes what it shows' : full + ' is taken') : free ? full + ' is free' : 'checking…');
  task('page', 'Page made', has || (pl && !pl.problem), has && !pl ? 'given by its id' : pl ? (pl.problem || pl.items.length + (pl.items.length === 1 ? ' file, ' : ' files, ') + kb(pl.bytes) + (pl.paid.length ? ', ' + pl.paid.length + ' paid for' : ', free to publish') + (mine.length ? '' : ': the defaults')) : 'not yet');
  task('pub', 'Published to Arweave', has, has ? f.target : publishing ? 'sending…' : 'the button above does this: free for the default page, and no wallet is asked', has ? 'https://' + turbo.gateway + '/' + f.target + '/' : '');
  task('wallet', 'Solana wallet connected', account || m, account ? short(account.address) + (can ? ': may mint under ' + name : ': cannot mint under ' + name + ' itself, and submits the name to the OVERLORD instead') : wallets.length ? 'asked for when the name is minted' : 'none found in this browser: the page can still be published');
  task('check', 'Mint checked, nothing signed', flow.checked || m, flow.checked || m ? 'the chain accepted the dry run' : 'a free call, before the wallet opens');
  task('mint', change ? 'Name changed' : 'Name minted', m, m ? 'transaction ' + short(m.sig) : flow.submitted ? 'submitted to the OVERLORD, who mints it' : 'one signature', m && m.sig ? 'https://solscan.io/tx/' + m.sig : '');
  task('live', 'Gateways open the name', flow.live, flow.gates || 'asked after the mint, every 20 seconds');
  task('thot', 'First THOT anchored on Base', flow.thot, flow.thot ? 'THOT ' + String(flow.thot).slice(0, 10) + '…, found on Base by the hash of its text' : has ? (flow.thotErr || 'not on Base yet: “Anchor its first THOT” below opens the minter with this text filled in') : 'after the page is published', flow.thot ? 'thot-lookup.html?id=' + flow.thot : '');
  const list = $('nf-tasks'); list.textContent = ''; let n = 0;
  T.forEach((x) => {
    if (x.done) { n++; if (!flow.t[x.k]) flow.t[x.k] = new Date().toISOString().slice(11, 19) + ' UTC'; } else delete flow.t[x.k];
    const li = el('li', null, { class: x.done ? 'done' : '' }); li.appendChild(el('b', (x.done ? '✓ ' : '○ ') + x.text));
    li.appendChild(document.createTextNode(' ')); li.appendChild(x.href ? el('a', x.note, { href: x.href, rel: 'noopener', target: '_blank', class: 'mono' }) : el('span', x.note));
    if (x.done) li.appendChild(el('time', flow.t[x.k])); list.appendChild(li);
  });
  $('nf-sum').textContent = n === T.length ? 'Completed successfully: all ' + n + ' tasks are done, each read back from where it happened.' : n + ' of ' + T.length + ' done.';
  $('nf-sum').className = 'tool-msg' + (n === T.length ? ' ok' : '');
  // the one large button: publish first, then the name
  const go = $('nf-go'), why = $('nf-why'); let label, off = false, note = '';
  if (m) { label = change ? 'CHANGED' : 'MINTED'; off = true; }
  else if (!has) { label = publishing ? 'PUBLISHING…' : 'PUBLISH'; off = publishing || busy || !pl || !!pl.problem || $('on-publish').disabled || (r && !change);
    note = r && !change ? $('on-need').textContent : !pl || pl.problem ? $('on-need').textContent : $('on-publish').disabled && !publishing ? $('on-plan').textContent : 'Publishing puts this page on Arweave for good: anyone can read it, and it cannot be changed or taken down.'; }
  else if (account && !can) { label = 'SUBMIT THE NAME'; off = $('on-submit').disabled || !!flow.submitted; note = $('on-subneed').textContent; }
  else { label = (change ? 'CHANGE ' : 'MINT ') + f.label + '_' + name; off = $('on-go').disabled; note = $('on-need').textContent; }
  go.textContent = label; go.disabled = off; why.textContent = note;
  // from the published page to its iNFT: the same links the page itself carries, to the minters on Base
  const nx = $('nf-next'); nx.hidden = !has; if (has && nx.dataset.key !== f.label + f.target) {
    nx.dataset.key = f.label + f.target; nx.textContent = '';
    const o = Object.assign(madePage(), { address: full }), withPic = picked.some((x) => x.path === LAND.avatarName(full)); o.avatar = withPic;
    const record = picked.some((x) => x.path === 'agent.json' && x.std) ? LAND.agentRecord(o) : '';
    LAND.followLinks(cfg.follow, full, $('on-mk-title').value.trim() || f.label, $('on-mk-text').value, record, withPic).forEach((l, i) => {
      const a = el('a', null, { href: l.href, class: 'cta' + (i ? ' alt' : ' nf-big'), 'aria-label': l.label }); a.appendChild(el('b', i === 0 ? 'MINT ITS iNFT ON BASE →' : i === 1 ? 'ANCHOR ITS FIRST THOT →' : l.head)); a.appendChild(el('span', l.note)); nx.appendChild(a);
      if (i === 1) { try { flow.thotText = new URL(l.href).searchParams.get('text') || ''; } catch (e) { flow.thotText = ''; } } });
    flowThot();
  }
}
/* The first THOT, confirmed from the chain: THOT_v3 names a memory by the sha256 of its bytes and keeps hashIndex(hash),
   so whether this name's first line is anchored is one free call to Base. No wallet, and nothing is sent. */
const FLOW_BASE = { rpc: '__RPC__', thot: '__THOT__', hashIndex: '0x6ca8c7cc' };
async function flowThot() {
  const text = flow.thotText, label = flow.label; if (!text || flow.thot) return;
  try {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const r = await fetch(FLOW_BASE.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: FLOW_BASE.thot, data: FLOW_BASE.hashIndex + hash }, 'latest'] }), signal: AbortSignal.timeout(20000) });
    const j = await r.json(); if (flow.label !== label) return; if (!j.result) throw new Error('no answer');
    const id = BigInt(j.result); flow.thot = id === 0n ? '' : id.toString(); flow.thotErr = '';
  } catch (e) { if (flow.label === label) flow.thotErr = 'Base could not be read just now; it is asked again in a moment'; }
  flowDraw();
}
async function flowGo() {
  const f = form();
  if (!TX.test(f.target)) { await publishNow(); flowDraw(); if (publishedId) $('nf-show').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (account && !may()) { lead('on-submit'); return; }
  await mint();
}
function wireFlow() {
  $('nf-go').addEventListener('click', flowGo);
  setInterval(() => { if (!document.hidden && flow.thotText && !flow.thot) flowThot(); }, 20000);   // the minter opens in its own tab: on coming back, the answer is here
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flowThot(); });
  // every word the page says about the publish and the mint is repeated under the large button
  const echo = () => { const a = $('on-pubmsg'), b = $('on-msg'), s = $('nf-say'), src = b.textContent ? b : a; s.textContent = ''; s.className = 'tool-msg nf-say' + (/\bbad\b/.test(src.className) ? ' bad' : ''); src.childNodes.forEach((x) => s.appendChild(x.cloneNode(true))); flowDraw(); };
  [$('on-pubmsg'), $('on-msg'), $('on-plan'), $('on-submsg')].forEach((x) => new MutationObserver(() => { if (x.id === 'on-submsg' && /on Arweave|submitted|sent/i.test(x.textContent) && !/bad/.test(x.className)) flow.submitted = true; echo(); }).observe(x, { childList: true, characterData: true, subtree: true }));
  ['on-mk-title', 'on-mk-text', 'on-mk-accent', 'on-mk-pic', 'on-update', 'on-std'].forEach((id) => $(id).addEventListener('input', () => setTimeout(flowDraw, 300)));
}
"""


def names(c, A):
    """names.html: the overlord subminter, with the page shown first, one large button, and the list of tasks"""
    j = (SRC / "names.js").read_text()
    j = swap(j, "from './vendor/", "from '../vendor/", 1)
    j, n = re.subn(r"import\('\./", "import('../", j); 
    if n < 8: raise SystemExit("names.js: its modules were not found")
    j = swap(j, "window.overlordGet(GATED[n]) : fetch(n, opt));", "window.overlordGet(GATED[n]) : fetch('../' + n, opt));", 1)
    j = swap(j, "cfg = await (await file('arns-mint.json', { cache: 'no-cache' })).json();", "cfg = await (await file('arns-mint.json', { cache: 'no-cache' })).json(); cfg.follow = 'https://agenticplace.pythai.net/marketspace/main/';   // www/main/: the page's next steps are the minters on Base", 1)
    j = swap(j, "  drawBuy(f, why);\n}", "  drawBuy(f, why); flowDraw(f);\n}", 1)
    j = swap(j, "catch (e) { if (!(e instanceof Dry)) throw e; if (e.v.err) throw new Error(refusal(e.v)); }\n    if (testMode) {", "catch (e) { if (!(e instanceof Dry)) throw e; if (e.v.err) throw new Error(refusal(e.v)); }\n    flow.checked = true; flowDraw();\n    if (testMode) {", 1)
    j = swap(j, "say(was ? 'Changed.' : 'Minted.'); delete gone[f.label];", "say(was ? 'Changed.' : 'Minted.'); delete gone[f.label]; flow.minted = { target: f.target, sig: String(sig) }; flowDraw();", 1)
    j = swap(j, "    $('on-result').scrollIntoView({ block: 'center', behavior: 'smooth' });\n    await read().catch(() => {});", "    $('nf-show').scrollIntoView({ block: 'start', behavior: 'smooth' });   // straight to the picture of what was made\n    await read().catch(() => {});", 1)
    j = swap(j, "    if (seen.every(Boolean) || tries > 60) {", "    flow.live = seen.every(Boolean); flow.gates = out.textContent.replace('On the gateways: ', ''); flowDraw();\n    if (seen.every(Boolean) || tries > 60) {", 1)
    # MINT names what it mints; with no name typed it stays live and leads to the first field, "Search for a name"
    j = swap(j, "go.textContent = records[f.label] && $('on-update').checked ? 'CHANGE' : 'MINT';", "go.textContent = (records[f.label] && $('on-update').checked ? 'CHANGE ' : 'MINT ') + (LABEL.test(f.label) ? f.label : 'name') + '_' + name;", 1)
    j = swap(j, "  } else if (why) need.textContent = why;", "  } else if (why) { need.textContent = why; if (!f.label && rec) { need.textContent = 'First: '; const a = el('a', 'search for a name', { href: '#on-label' }); a.addEventListener('click', (e) => { e.preventDefault(); lead('on-label'); }); need.appendChild(a); need.appendChild(document.createTextNode('. Everything after it is filled in for you.')); } }", 1)
    j = swap(j, "  go.disabled = !!why || busy || publishing;", "  go.disabled = (!!why && !(rec && !f.label)) || busy || publishing;", 1)
    j = swap(j, "async function mint() {\n  if (busy || publishing) return;", "async function mint() {\n  if (busy || publishing) return;\n  if (!form().label) { lead('on-label'); return; }   // no name yet: MINT leads to the first field", 1)
    j = swap(j, "$('on-go').addEventListener('click', mint);", "$('on-go').addEventListener('click', mint); wireFlow();", 1)
    j = swap(j, "/** The search under the name field:", FLOW_JS.replace("__RPC__", c["rpc"]).replace("__THOT__", A["THOT_v3"]) + "\n/** The search under the name field:", 1)
    (OUT / "names.js").write_text(j)

    h = paths((SRC / "names.html").read_text())
    h = re.sub(r'(<link rel="canonical" href="https://agenticplace\.pythai\.net/marketspace/)', r"\1main/", h)
    h = swap(h, '    <div class="tool-f" id="on-page">', FLOW_HTML + '    <div class="tool-f" id="on-page">', 1)
    h = swap(h, "</head>", '<link rel="stylesheet" href="main.css">\n</head>', 1)
    h = re.sub(r'href="\.\./(mint|thot|dnft)\.html', r'href="\1.html', h)
    (OUT / "names.html").write_text(h)
    # the published page links to <follow>inft.html: here that is the Base view of an iNFT
    (OUT / "inft.html").write_text('<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>iNFT on Base</title><meta http-equiv="refresh" content="1; url=dnft.html"><script>location.replace("dnft.html" + location.search)</script><link rel="canonical" href="https://agenticplace.pythai.net/marketspace/main/dnft.html"></head>\n<body><p><a href="dnft.html">The iNFT and its dNFT, read from Base</a></p></body></html>\n')


def main():
    if (OUT / 'index.html').exists() and 'id="fl-steps"' in (OUT / 'index.html').read_text(): raise SystemExit('www/main holds the guided pages (deploy/main-pages, written by hand since 2026-12-27): this build would overwrite them')
    lst = json.loads((ROOT / "deploy/docroot/overlord/src/inft.json").read_text()); c = next(x for x in lst["chains"] if x["chainId"] == CID); A = c["addresses"]
    live = json.loads((SRC / "chains.json").read_text())
    live["note"] = "www/main/: Base only. Written by deploy/build_main.py from the handoff's list. " + live["note"]
    live["home"] = CID
    live["inft"] = {str(CID): {"network": "Base", "rpc": c["rpc"], "explorer": c["explorer"], "valueScale": "1", "feeUnit": "wei", **A, "audited": False, "identity": "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432"}}   # the ERC-8004 registry on Base, read by main-8004.js
    if not any(b["chainId"] == CID for b in live["builtin"]):
        live["builtin"].insert(0, {"chainId": CID, "name": "Base", "shortName": "base", "nativeCurrency": {"name": "Ether", "symbol": "ETH", "decimals": 18}, "rpc": [c["rpc"]], "explorers": [{"url": c["explorer"]}]})
    (OUT / "chains.json").write_text(json.dumps(live, indent=1, ensure_ascii=False) + "\n")

    for page in ("mint.html", "dnft.html"):
        h = words(paths((SRC / page).read_text()))
        h = re.sub(r'(<link rel="canonical" href="https://agenticplace\.pythai\.net/marketspace/)', r"\1main/", h)
        h = re.sub(r'(<meta property="og:url" content="https://agenticplace\.pythai\.net/marketspace/)', r"\1main/", h)
        h = h.replace('placeholder="hedera, 8453, ETH"', 'placeholder="base, 8453, ETH"').replace("<span>Testnet</span>", "<span>Base mainnet</span>")
        (OUT / page).write_text(h)

    m = (SRC / "mint.js").read_text()
    m = swap(m, "const HOME = 296;          // Hedera testnet: the chain where the iNFT suite is deployed", f"const HOME = {CID};         // Base: www/main/ is the production copy (deploy/build_main.py)", 1)
    m = swap(m, "dep.explorer + '/contract/' + ", "dep.explorer + '/address/' + "); m = swap(m, "dep.explorer + '/transaction/' + ", "dep.explorer + '/tx/' + ")
    m = swap(m, "'not audited: use a test network wallet'", "'not audited'", 1)
    (OUT / "mint.js").write_text(words(m))

    d = (SRC / "dnft.js").read_text()
    d = swap(d, "const CHAIN = 296, MIRROR = 'https://testnet.mirrornode.hedera.com/api/v1';", f"const CHAIN = {CID};   // Base: www/main/ is the production copy (deploy/build_main.py)", 1)
    d = re.sub(r"(?s)const DEP = \{.*?\n\};\nconst THOT = '0x[0-9a-fA-F]{40}';[^\n]*",
               "const DEP = {   // used when chains.json cannot be read; the same addresses as main/chains.json\n"
               f"  network: 'Base', rpc: '{c['rpc']}', explorer: '{c['explorer']}',\n"
               f"  iNFT_7857: '{A['iNFT_7857']}', iNFTEvolution: '{A['iNFTEvolution']}',\n"
               f"  dNFTEvolution: '{A['dNFTEvolution']}', iNFTAttributes: '{A['iNFTAttributes']}',\n"
               "};\n" f"const THOT = '{A['THOT_v3']}';", d, count=1); need(d, f"const THOT = '{A['THOT_v3']}';", 1)
    # the transaction behind a record: Hedera's mirror node has no counterpart here, so a record shows without that link
    d, n = re.subn(r"(?s)async function findLog\(address, at, topics, pick\) \{.*?\n\}\nasync function sender\(hash\) \{.*?\n\}",
                   "async function findLog() { return null; }   // no index of events by time on Base's public node: the record shows without its transaction link\n"
                   "async function sender(hash) { try { const t = await pub.getTransaction({ hash }); return t && t.from ? getAddress(t.from) : null; } catch (e) { return null; } }", d)
    if n != 1: raise SystemExit("dnft.js: findLog and sender not found")
    d = swap(d, "dep.explorer + '/contract/' + ", "dep.explorer + '/address/' + "); d = swap(d, "dep.explorer + '/transaction/' + ", "dep.explorer + '/tx/' + ")
    d = swap(d, "add('hedera.html', 'Everything this site has on Hedera testnet');", "add('index.html', 'Name, iNFT, THOT and dNFT on Base');", 1)
    d = swap(d, "'THOT_v1'", "'THOT_v3'")
    # no image in the dNFT's own metadata: the picture of the name the iNFT points at now (label_overlord.ar.io/label.jpg)
    d = swap(d, "j.image ? 'The metadata names an image this page will not load.' : 'The metadata carries no image.', 'dn-cap')); }",
             "j.image ? 'The metadata names an image this page will not load.' : 'The metadata carries no image.', 'dn-cap')); nameArt(id, art, version.ok ? String(version.v) : '?'); }", 1)
    d = swap(d, "function imageSrc(u) {", """/* The dNFT's metadata is written by the contract and carries no image. When the iNFT's record is kept at a permaweb
   name (https://label_name.gateway/...), that name's own picture stands in, under the version number. It is read from
   where the iNFT points now (iNFTEvolution.current), so it follows the agent when a version moves the record. */
let artSeq = 0;
async function nameArt(id, art, v) {
  const mine = ++artSeq, cur = await soft(read(dep.iNFTEvolution, EVO, 'current', [id])); let u = cur.ok ? cur.v[2] : '';
  if (!u) { const p = await soft(read(dep.iNFT_7857, INFT, 'getPayload', [id])); u = p.ok ? p.v.storageURI : ''; }
  const m = /^https:\\/\\/(([a-z0-9][a-z0-9-]*)_[a-z0-9-]+\\.[a-z0-9.-]+)\\//.exec(u || ''); if (!m || mine !== artSeq) return;
  const img = el('img'); img.alt = 'The picture of ' + m[1];
  img.onload = () => { if (mine !== artSeq) return; art.textContent = ''; art.append(img, el('span', 'version ' + v + ' · the picture of ' + m[1] + ', where this agent\\'s record is kept now', 'dn-cap')); };
  img.onerror = () => { img.onerror = null; img.src = 'https://' + m[1] + '/avatar.jpg'; };   // a page made before the picture took the name's prefix
  img.src = 'https://' + m[1] + '/' + m[2] + '.jpg';
}
function imageSrc(u) {""", 1)
    d = swap(d, "{ name: 'HBAR', symbol: 'HBAR', decimals: 18 }", "{ name: 'Ether', symbol: 'ETH', decimals: 18 }", 1)
    d = swap(d, "'· the transaction was not found on the mirror node'", "''", 1); d = swap(d, "'· the mirror node could not be read for the transaction'", "''", 1)
    d = words(d).replace("Waiting for Hedera to confirm", "Waiting for Base to confirm").replace("hederaChain", "homeChain")
    (OUT / "dnft.js").write_text(d)
    thot(c, A); landing(c, A)
    import shutil, subprocess
    if shutil.which("cast"):
        for sig in ("ZeroBytes32()", "ZeroAddress()", "AlreadyAnchored(uint256)", "UnknownThot(uint256)", "BadShape()", "BadEmbedding()", "BadLocator()", "RoyaltyTooHigh(uint256)", "RunIsNotAManifest(uint256)", "AccessControlUnauthorizedAccount(address,bytes32)", "ERC721InvalidReceiver(address)", "ERC721NonexistentToken(uint256)", "ERC721InvalidSender(address)", "NoSuchAgent(uint256)"):
            ERRORS[subprocess.run(["cast", "sig", sig], capture_output=True, text=True, check=True).stdout.strip()] = sig.split("(")[0]
    agent(c, A); names(c, A)
    for f in sorted(OUT.iterdir()): print(f.relative_to(ROOT), f.stat().st_size)


main()
