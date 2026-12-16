<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Open the mindx.eth names</h1>
  <p class="sub">Eight steps on Ethereum, from two wallets: bankon.eth deploys and runs the minter, and the wallet that holds <code>mindx.eth</code> allows it. When the last one lands, anyone can mint <code>yourname.mindx.eth</code> on the <a href="/marketspace/mindx.html">mindX names page</a>. No file has to change.</p>
  <p><a class="cta alt" href="/overlord/?tool=source#agent_names.sol">The minter's source</a> <a class="cta alt" href="/overlord/?tool=source#agent_names.md">What it does</a> <a class="cta alt" href="/overlord/?tool=salt#minter">Salt grinder</a> <a class="cta alt" href="/overlord/">bankon.eth names deployer</a> <a class="cta alt" href="/overlord/?tool=bridge">Bridge deployer</a> <a class="cta alt" href="/overlord/?tool=inft">iNFT deployer</a></p>
</div></header>
<main class="wrap">
<style>.mn-prices{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:.5rem}.mn-prices label{display:grid;gap:.2rem;font-size:.85rem}.mn-prices input{min-width:0}</style>
<section class="card wide"><h2>1. The wallets <span id="mn-wallet-state" class="tag">not connected</span></h2>
  <p class="muted">Steps 1 to 5 and 8 are signed by bankon.eth. Steps 6 and 7 are signed by the holder of mindx.eth. The page says when to switch, and refuses the wrong account.</p>
  <p><button id="mn-connect" class="cta" type="button">Connect wallet</button></p>
  <div class="table"><table class="jd-kv"><tbody id="mn-facts"></tbody></table></div>
</section>
<section class="card wide"><h2>2. Prices and payee</h2>
  <p class="muted">In ETH, paid once, by the label's length. These are placeholders: set your own before step 3. A name also makes its holder VIP, so the lowest price here is the price of VIP.</p>
  <div id="mn-prices" class="mn-prices"></div>
  <div class="jd-row" style="margin-top:.5rem"><input id="mn-payee" autocomplete="off" spellcheck="false" aria-label="The address every payment goes to"></div>
  <p class="muted">Not for sale: <span id="mn-reserved"></span>. The holder of mindx.eth can still give these out by hand.</p>
</section>
<section class="card wide"><h2>3. The steps <span id="mn-state" class="tag">reading</span></h2>
  <p class="muted">Two contracts are placed. Step 1 is ENS's own registry (<a href="/overlord/?tool=source#UserRegistry.sol">source</a>, <a href="/overlord/?tool=source#UserRegistry.md">description</a>). Step 2 is the minter, AgentNames, which is ours (<a href="/overlord/?tool=source#agent_names.sol">source</a>, <a href="/overlord/?tool=source#agent_names.md">description</a>).</p>
  <ol id="mn-steps" class="steps"></ol>
  <p id="mn-msg" class="muted" role="status" aria-live="polite"></p>
  <p><button id="mn-close" class="cta alt" type="button" hidden>Close minting</button></p>
</section>
<section class="card wide muted"><h2>What can and cannot be undone</h2>
  <ul>
    <li>bankon.eth can close minting and change prices, the payee and the reserved labels at any time. The holder of mindx.eth can stop the minter at any time, by taking its right away or detaching the registry. Names already minted stay with their owners, and resolve only while the registry is attached.</li>
    <li>Creating the registry and placing the registrar each happen once: their addresses are fixed by bankon.eth's account.</li>
    <li>mindx.eth itself does not move, and its own records are not touched.</li>
    <li>The holder of mindx.eth keeps every role over the registry, so it could also change or remove a name. Buyers trust it for that. bankon.eth has no role there.</li>
    <li>The registrar is our own contract. It is rehearsed on a copy of Ethereum and live on Sepolia, and has had no outside audit.</li>
  </ul>
</section>
</main>