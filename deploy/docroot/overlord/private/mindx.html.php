<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Open the mindx.eth names</h1>
  <p class="sub">Nine steps on Ethereum, signed by the wallet that holds <code>mindx.eth</code>. When the last one lands, anyone can mint <code>yourname.mindx.eth</code> on the <a href="/marketspace/mindx.html">mindX names page</a>. No file has to change.</p>
  <p><a class="cta alt" href="/overlord/">bankon.eth names deployer</a> <a class="cta alt" href="/overlord/?tool=bridge">Bridge deployer</a> <a class="cta alt" href="/overlord/?tool=inft">iNFT deployer</a></p>
</div></header>
<main class="wrap">
<style>.mn-prices{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:.5rem}.mn-prices label{display:grid;gap:.2rem;font-size:.85rem}.mn-prices input{min-width:0}</style>
<section class="card wide"><h2>1. The wallet <span id="mn-wallet-state" class="tag">not connected</span></h2>
  <p class="muted">You signed in here as bankon.eth. The steps below need a different account: the holder of mindx.eth. Choose that account in your wallet, then connect.</p>
  <p><button id="mn-connect" class="cta" type="button">Connect the holder's wallet</button></p>
  <div class="table"><table class="jd-kv"><tbody id="mn-facts"></tbody></table></div>
</section>
<section class="card wide"><h2>2. Prices and payee</h2>
  <p class="muted">In ETH, paid once, by the label's length. These are placeholders: set your own before step 3. A name also makes its holder VIP, so the lowest price here is the price of VIP.</p>
  <div id="mn-prices" class="mn-prices"></div>
  <div class="jd-row" style="margin-top:.5rem"><input id="mn-payee" autocomplete="off" spellcheck="false" aria-label="The address every payment goes to"></div>
  <p class="muted">Not for sale: <span id="mn-reserved"></span>. The holder can still give these out by hand, or sell one at an asking price or by accepting an offer, from the public tab.</p>
  <label style="display:block;margin-top:.5rem">Exclusive fee, in ETH, on top of the price <input id="mn-fee" inputmode="decimal"></label>
  <p class="muted">An exclusive name is one that no one, you included, can change or take back. The optional steps below make that true on chain: the registrar takes over the parent powers, then you give up yours and the right to upgrade the registry (permanent), then the fee is set. Without them no exclusive name can be sold. The last optional step gives up detaching mindx.eth's registry (permanent), which protects every name under it.</p>
</section>
<section class="card wide"><h2>3. The steps <span id="mn-state" class="tag">reading</span></h2>
  <ol id="mn-steps" class="steps"></ol>
  <p id="mn-msg" class="muted" role="status" aria-live="polite"></p>
  <p><button id="mn-close" class="cta alt" type="button" hidden>Close minting</button></p>
</section>
<section class="card wide muted"><h2>What can and cannot be undone</h2>
  <ul>
    <li>Closing minting, changing prices and detaching the registry can be done at any time. Names already minted stay with their owners, and resolve only while the registry is attached.</li>
    <li>Creating the registry and placing the registrar each happen once: their addresses are fixed by the holder's account.</li>
    <li>mindx.eth itself does not move, and its own records are not touched.</li>
    <li>The holder keeps every role over the registry, so it could also change or remove a name. Buyers trust the holder for that.</li>
    <li>The registrar is our own contract. It is rehearsed on a copy of Ethereum and live on Sepolia, and has had no outside audit.</li>
  </ul>
</section>
</main>