<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Deploy the iNFT suite, THOT, BANKON PYTHAI, MASTERMIND and SCIEN·TIFIC</h1>
  <p class="sub">For the OVERLORD. Place the iNFT, THOT, the Agency, the token accounts, the three companions and the THOT commitment registry on a live chain, mint the canonical tokens, then open the Agency: one signature at a time, from your wallet. Each chain is independent; do each in full. The token is its own short list.</p>
  <p><a class="cta alt" href="/overlord/" data-tool="names">Names deployer</a> <a class="cta alt" href="/overlord/?tool=bridge" data-tool="bridge">Bridge deployer</a> <a class="cta alt" href="/marketspace/overlord/index.html">OVERLORD page</a> <a class="cta alt" href="/overlord/?tool=source">Contract sources</a> <a class="cta alt" href="/overlord/?tool=salt">Salt grinder</a></p>
</div></header>
<main class="wrap">
<section class="card wide"><h2>0. Review: source, explanation and salts <span id="rv-state" class="tag">reading</span></h2>
  <p class="muted">Read before you sign. Each file is the one the build used, at commit <span id="rv-commit" class="mono"></span>, with its sha256. Open one to read it here; the list follows the choice in step 1.</p>
  <div class="table"><table class="data"><thead><tr><th>File</th><th>What it is</th><th>Lines</th><th>sha256</th></tr></thead><tbody id="rv-files"></tbody></table></div>
  <h3 style="margin-top:1rem">Salts: how each address was chosen</h3>
  <p class="muted">An address is a function of the Create3d factory, bankon.eth and the salt label only. <b>Chosen</b> is the operator's recorded choice; <b>provisional</b> is a grinder's pick that you can still change (edit the config, re-run the rehearsal and the list).</p>
  <div class="table"><table class="data"><thead><tr><th>Contract</th><th>Label</th><th>Lands at</th><th>State</th><th>Other candidates</th></tr></thead><tbody id="rv-salts"></tbody></table></div>
  <p id="rv-note" class="muted"></p>
  <details style="margin-top:.6rem"><summary>Salt grinders: what found these, and how to grind again</summary><div id="rv-grind"></div></details>
  <section id="rv-doc" class="card wide" hidden style="margin-top:1rem"><h3 id="rv-doc-title"></h3><p class="muted"><span id="rv-doc-meta"></span> <button id="rv-doc-close" class="cta alt" type="button">Close</button></p><div id="rv-doc-body"></div></section>
</section>

<section class="card wide"><h2>1. Load: wallet and chain <span id="nd-chain-state" class="tag">reading</span></h2>
  <div class="jd-row"><select id="nd-list" aria-label="What to deploy"><option value="suite">iNFT suite and THOT</option><option value="token">BANKON PYTHAI token</option><option value="mind">MASTERMIND token (MIND)</option><option value="scien">SCIEN·TIFIC, further chains</option></select> <select id="nd-chain" aria-label="The chain to deploy on"></select> <button id="nd-connect" class="cta" type="button">Connect wallet</button></div>
  <div class="table"><table class="jd-kv"><tbody id="nd-facts"></tbody></table></div>
</section>

<section class="card wide"><h2>2. Verify: what you are about to sign <span id="nd-proof-state" class="tag">not verified</span></h2>
  <p class="muted">Before anything can be armed, the page checks this list against itself and against the chain: the bytes of every deployment hash to the value recorded when the list was written from a build of the source; every deployment lands at the address shown; the factory on this chain is the canonical one; and the signer is the deployer of record. The same proof against a fresh build is <code>contracts/inft4/preflight/preflight.py</code>.</p>
  <div class="table"><table class="data"><thead><tr><th>Contract</th><th>Lands at</th><th>Source</th><th>Creation bytes</th><th>Constructor arguments</th><th>Proof</th></tr></thead><tbody id="nd-proof"></tbody></table></div>
  <p style="margin-top:.8rem"><button id="nd-verify" class="cta" type="button">Verify this list</button></p>
  <p id="nd-proof-msg" class="muted" role="status" aria-live="polite"></p>
</section>

<section class="card wide"><h2>3. Arm and launch: the steps <span id="nd-state" class="tag">reading</span></h2>
  <p class="muted">Each row is one transaction, exactly as it ran on a copy of this chain on <span id="nd-date"></span>. The page reads the chain to see which are done, dry-runs the next one from your address, and only then opens your wallet. Press the button twice: once to arm it, once to sign.</p>
  <div class="table"><table class="data"><thead><tr><th>#</th><th>Step</th><th>Signed by</th><th>Gas, rehearsed</th><th>Can it be undone?</th><th>State</th></tr></thead><tbody id="nd-steps"></tbody></table></div>
  <p style="margin-top:.8rem"><button id="nd-go" class="cta" type="button" disabled>Reading…</button> <button id="nd-read" class="cta alt" type="button">Read the chain again</button></p>
  <p id="nd-msg" class="muted" role="status" aria-live="polite"></p>
</section>

<section class="card wide"><h2>4. After the last signature</h2>
  <p class="muted">Deployed is not verified. A chain is finished only when each contract shows its source on the explorer. The commands, the receipt to fill in and the site's settings are in <code>contracts/inft4/AFTER_SIGNATURE.md</code>.</p>
  <div class="table"><table class="jd-kv"><tbody id="nd-addr"></tbody></table></div>
</section>

<section class="card wide" id="md"><h2>5. Records: a token's metadata, after the list <span class="tag">setTokenURI</span></h2>
  <p class="muted">The canonical tokens are minted without a record; their holder sets it here, one signature per token and chain. The record is ERC-721; HIP-412 is an option, off unless ticked. Only the presentation changes: the content root, the storage address and the record commitment made at mint never move. Explained in <code>contracts/inft4/src/iNFT_7857.md</code>, "Token metadata".</p>
  <div class="jd-row"><select id="md-pick" aria-label="Token"></select> <input id="md-id" type="number" min="1" value="1" aria-label="Token id" style="width:7rem"> <button id="md-read" class="cta alt" type="button">Read the token</button></div>
  <div class="table"><table class="jd-kv"><tbody id="md-facts"></tbody></table></div>
  <div class="table"><table class="jd-kv"><tbody>
    <tr><td><label for="md-name">Name</label></td><td><input id="md-name" type="text" maxlength="120" autocomplete="off" style="width:100%"></td></tr>
    <tr><td><label for="md-desc">Description <span class="muted">optional</span></label></td><td><textarea id="md-desc" rows="3" maxlength="1000" style="width:100%"></textarea></td></tr>
    <tr><td><label for="md-image">Image <span class="muted">optional; required by HIP-412</span></label></td><td><input id="md-image" type="text" placeholder="ipfs://… or ar://… or https://…" autocomplete="off" spellcheck="false" style="width:100%"></td></tr>
    <tr><td>HIP-412</td><td><label><input id="md-hip" type="checkbox"> Write the record as HIP-412 (<code>HIP412@2.0.0</code>) <span class="muted">optional, off</span></label></td></tr>
    <tbody id="md-hip-f" hidden>
    <tr><td><label for="md-mime">Image type</label></td><td><select id="md-mime"></select></td></tr>
    <tr><td><label for="md-creator">Creator <span class="muted">optional</span></label></td><td><input id="md-creator" type="text" maxlength="120" autocomplete="off" style="width:100%"></td></tr>
    <tr><td><label for="md-sum">Image SHA-256 <span class="muted">optional</span></label></td><td><input id="md-sum" type="text" maxlength="64" placeholder="64 hex characters" autocomplete="off" spellcheck="false" style="width:100%"></td></tr>
    </tbody>
    <tr><td><label for="md-at">Record address <span class="muted">where the file below is uploaded</span></label></td><td><input id="md-at" type="text" placeholder="ipfs://… or ar://… (empty: written on chain as a data address)" autocomplete="off" spellcheck="false" style="width:100%"></td></tr>
  </tbody></table></div>
  <ul id="md-check"></ul>
  <div class="table"><table class="jd-kv"><tbody>
    <tr><td>Token URI to set</td><td class="mono" id="md-uri"></td></tr>
    <tr><td>Record SHA-256</td><td class="mono" id="md-sha"></td></tr>
    <tr><td>Record keccak-256</td><td class="mono" id="md-kec"></td></tr>
  </tbody></table></div>
  <pre id="md-json" class="mono"></pre>
  <p><button id="md-save" class="cta alt" type="button">Save the record file</button> <button id="md-cmp" class="cta alt" type="button">Compare with the record address</button> <button id="md-go" class="cta" type="button" disabled>Read a deployed token first</button></p>
  <p id="md-msg" class="muted" role="status" aria-live="polite"></p>
</section>

<section class="card wide muted"><h2>What to know before you sign</h2>
  <ul>
    <li><b>Not audited from outside.</b> The contracts have in-house tests, hostile tests and this rehearsal. An independent audit has not been done. Signing is your written acceptance of that; the handoff says what bounds it.</li>
    <li><b>The Agency opens last.</b> It is deployed unable to mint. The canonical tokens are minted first, so nobody can take their content roots; the last step grants the Agency its right to mint. Until then nothing can be bought.</li>
    <li><b>The launch is capped.</b> A number of agencies a day and of agents per agency, fixed at deployment. You can raise the caps, never lower them; pausing is the brake.</li>
    <li><b>The fee has a floor.</b> It is priced at the chain's gas price, and never below the floor fixed at deployment.</li>
    <li><b>The addresses hold only for bankon.eth.</b> Any other signer gets other addresses, so the page refuses.</li>
    <li><b>Each token is one supply per chain.</b> BANKON PYTHAI and MASTERMIND (MIND) are listed for Ethereum only. The same address on another chain would be a second supply. SCIEN·TIFIC is the exception by design: every chain mints its own 2^256-1, and no bridge joins them.</li>
    <li>This page never asks for a key. The record: <a href="#handoff" data-gated="handoff.md">the handoff</a>.</li>
  </ul>
</section>
</main>