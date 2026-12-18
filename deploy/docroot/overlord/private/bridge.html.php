<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Deploy the bridge and PAI</h1>
  <p class="sub">For the OVERLORD. Place the Drawbridge, the Troll, the Treasury, PAI and the CreditWell on a live chain, pin the verifiers, switch the lane on and fund the moat: one signature at a time, from your wallet. The two chains are independent; do each in full.</p>
  <p><a class="cta alt" href="/overlord/" data-tool="names">Names deployer</a> <a class="cta alt" href="/marketspace/overlord/index.html">OVERLORD page</a></p>
</div></header>
<main class="wrap">
<section class="card wide"><h2>1. Wallet and chain <span id="bd-chain-state" class="tag">reading</span></h2>
  <div class="jd-row"><select id="bd-chain" aria-label="The chain to deploy on"></select> <button id="bd-connect" class="cta" type="button">Connect wallet</button></div>
  <div class="table"><table class="jd-kv"><tbody id="bd-facts"></tbody></table></div>
  <p id="bd-wallet-msg" class="muted" role="status" aria-live="polite"></p>
</section>

<section class="card wide"><h2>2. The steps <span id="bd-state" class="tag">reading</span></h2>
  <p class="muted">Each row is one transaction, exactly as it ran on a copy of this chain on <span id="bd-date"></span>. The page reads the chain to see which are done, dry-runs the next one from your address, and only then opens your wallet. Press the button twice: once to arm it, once to sign.</p>
  <div class="table"><table class="data"><thead><tr><th>#</th><th>Step</th><th>Signed by</th><th>Gas, rehearsed</th><th>Can it be undone?</th><th>State</th></tr></thead><tbody id="bd-steps"></tbody></table></div>
  <div id="bd-fund" hidden class="jd-row" style="margin-top:.6rem"><label for="bd-fares">Return fares to fund</label> <input id="bd-fares" type="number" min="1" max="1000" step="1" value="25" style="max-width:7rem"> <span id="bd-fund-note" class="muted"></span></div>
  <p style="margin-top:.8rem"><button id="bd-go" class="cta" type="button" disabled>Reading…</button> <button id="bd-read" class="cta alt" type="button">Read the chain again</button></p>
  <p id="bd-msg" class="muted" role="status" aria-live="polite"></p>
</section>

<section class="card wide"><h2>3. Where everything lands</h2>
  <p class="muted">The addresses depend only on the factory, the deployer and the salt, so they are the same on both chains, and only when <b>bankon.eth</b> itself signs the deployments.</p>
  <div class="table"><table class="jd-kv"><tbody id="bd-addr"></tbody></table></div>
</section>

<section class="card wide muted"><h2>What to know before you sign</h2>
  <ul>
    <li><b>One day must pass.</b> A new lane and new verifiers each wait 24 hours in public before anyone can switch them on. Sign steps up to "propose the verifiers" on both chains on day one; finish on day two.</li>
    <li><b>Verifiers.</b> LayerZero's own default for Base and Hedera is a placeholder that refuses every message, so the bridge pins its own. Which verifiers to trust is your decision; the pair here was rehearsed. To change it, edit <code>bridge/drawbridge/config/mainnet.json</code> and run <code>deploy/publish_bridge.py</code> again before signing.</li>
    <li><b>The moat comes last.</b> Its size is taken from the return fare the chain quotes at that moment. Until it is funded the gate reads <code>UP:MOAT_DRY</code> and no crossing can start.</li>
    <li><b>Not audited from outside.</b> The contracts have in-house tests, attack tests and a rehearsal on copies of both live chains. An independent audit has not been done. The limits (1,000 PAI a day each way) bound what a fault could mint.</li>
    <li><b>Owner and guardian.</b> After these steps bankon.eth owns the bridge on both chains and no guardian is set. A guardian held apart from the owner, and a move to a governed account, are separate steps described in the handoff.</li>
    <li>This page never asks for a key. The record: <a href="#handoff" data-gated="handoff.md">the handoff</a>.</li>
  </ul>
</section>
</main>