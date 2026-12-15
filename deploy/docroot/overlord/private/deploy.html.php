<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Deploy the bankon.eth name registry</h1>
  <p class="sub">For the OVERLORD. Place our own registry for <code>yourname.bankon.eth</code> through the Create3d factory and open it, one step at a time, from your wallet. Start on Ethereum.</p>
  <p><a class="cta alt" href="/overlord/?tool=mindx">mindx.eth names</a> <a class="cta alt" href="/overlord/?tool=bridge">Bridge and PAI deployer</a> <a class="cta alt" href="/marketspace/overlord/index.html">OVERLORD page</a></p>
</div></header>
<main class="wrap">
<section class="card wide"><h2>1. Wallet and chain <span id="dp-chain-state" class="tag">reading</span></h2>
  <div class="jd-row"><select id="dp-chain" aria-label="The chain to deploy on"></select> <button id="dp-connect" class="cta" type="button">Connect wallet</button></div>
  <div class="table"><table class="jd-kv"><tbody id="dp-facts"></tbody></table></div>
</section>

<section class="card wide" id="dp-renew-box" hidden><h2>Renew bankon.eth <span id="dp-renew-state" class="tag">reading</span></h2>
  <p class="muted">Names sold here resolve in ENS only while bankon.eth is registered. A name not yet moved to ENSv2 is renewed through the ENSv2 renewer contract, in USDC, by any wallet that pays: two wallet steps (approve the exact amount, then renew). Or use <a href="https://app.ens.domains/bankon.eth" target="_blank" rel="noopener">Extend in the ENS app</a>.</p>
  <div class="table"><table class="jd-kv"><tbody id="dp-renew-facts"></tbody></table></div>
  <div class="jd-row"><select id="dp-renew-years" aria-label="How many years to add"><option value="1">1 year</option><option value="2">2 years</option><option value="3">3 years</option><option value="5">5 years</option></select> <button id="dp-renew" class="cta" type="button" disabled>Renew bankon.eth</button></div>
  <p id="dp-renew-msg" class="muted" role="status" aria-live="polite"></p>
</section>

<section class="card wide"><h2>The Create3d factory <span id="dp-factory-state" class="tag">reading</span></h2>
  <p class="muted">Everything below is placed through this factory, so it must be on the chain first, at its one address. It is placed by anyone, once per chain, through the CREATE2 proxy with a fixed salt and the published code; it has no owner and holds nothing. On Ethereum it is already there.</p>
  <div class="table"><table class="jd-kv"><tbody id="dp-factory-facts"></tbody></table></div>
  <p><button id="dp-factory" class="cta" type="button" disabled>Place the Create3d factory on this chain</button></p>
  <p id="dp-factory-msg" class="muted" role="status" aria-live="polite"></p>
</section>

<section class="card wide"><h2>2. Deploy <span id="dp-deploy-state" class="tag">not deployed</span></h2>
  <p class="muted">One transaction to the Create3d factory. The address depends only on the factory, your account and the salt, so it is the same on every chain. <strong>It cannot be repeated:</strong> the salt is spent on a chain once the registry is there.</p>
  <div class="jd-row" id="dp-token-row" hidden><input id="dp-token" autocomplete="off" spellcheck="false" placeholder="Price currency: an ERC-20 address, or empty for the chain's coin" aria-label="The token names are priced in, or empty"></div>
  <div class="jd-row" style="margin-top:.5rem"><input id="dp-owner" autocomplete="off" spellcheck="false" aria-label="The owner of the registry"></div>
  <p><button id="dp-deploy" class="cta" type="button" disabled>Deploy the registry</button></p>
  <p id="dp-deploy-msg" class="muted" role="status" aria-live="polite">Reading the chain…</p>
</section>

<section class="card wide" id="dp-setup-box" hidden><h2>3. Set up and open <span id="dp-setup-state" class="tag">not finished</span></h2>
  <div class="table"><table class="jd-kv"><tbody id="dp-setup-facts"></tbody></table></div>
  <div id="dp-inputs" hidden>
    <p class="muted">Prices by the label's length, in the price currency. They are placeholders: set your own.</p>
    <div id="dp-prices" class="dp-prices"></div>
    <div class="jd-row" style="margin-top:.5rem"><input id="dp-payee" autocomplete="off" spellcheck="false" placeholder="Payee: the address that receives every payment" aria-label="The payee"></div>
    <p class="muted">Reserved labels (nobody can buy them; you can still grant them): <span id="dp-reserved"></span>.</p>
  </div>
  <ol id="dp-setup" class="steps"></ol>
  <p id="dp-setup-msg" class="muted" role="status" aria-live="polite">Each step can be undone with the same call. Names already minted stay with their owners.</p>
</section>

<section class="card wide" id="dp-ens-box" hidden><h2>4. ENS: point bankon.eth at the registry <span id="dp-ens-state" class="tag">not yet</span></h2>
  <p class="muted">Ethereum only. One call on the ENS Name Wrapper, signed by the wallet where the wrapped name sits. From then on ENS resolves every name in the registry, and bankon.eth itself keeps resolving through its old resolver.</p>
  <div class="table"><table class="jd-kv"><tbody id="dp-ens-facts"></tbody></table></div>
  <p><button id="dp-ens-go" class="cta" type="button" disabled>Point bankon.eth at the registry</button> <button id="dp-ens-undo" class="cta alt" type="button" disabled>Undo</button></p>
  <p id="dp-ens-msg" class="muted" role="status" aria-live="polite"></p>
  <div id="dp-page-box" hidden><p class="why">Last step: run <code>python3 deploy/wire_site.py names</code>. It checks this registry on Ethereum, writes <code>www/name-mint.json</code> (<code id="dp-page"></code>), and the ETH names page then mints.</p></div>
</section>

<section class="card wide muted"><h2>What this page does and does not do</h2>
  <ul>
    <li>Each step is dry-run from your address first. If the chain would refuse it, your wallet never opens.</li>
    <li>Nothing is deployed or audited yet. The contract, the rehearsal and what cannot be undone: <a href="#handoff" data-gated="handoff.md">the handoff</a> and <a href="/marketspace/docs/ens/NAME_REGISTRY.html">the registry</a>.</li>
    <li>It never locks bankon.eth, never burns a fuse, and never moves bankon.eth itself.</li>
    <li>To give one name out by hand without any contract, use <a href="/marketspace/overlord/names.html">mint a name under bankon.eth</a>.</li>
  </ul>
</section>
</main>