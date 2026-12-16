<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Open the mindx.eth names</h1>
  <p class="sub">Nine steps on Ethereum, all signed by the wallet that holds <code>mindx.eth</code>: it deploys the minter, runs it and is paid by it. After step 8 anyone can mint <code>yourname.mindx.eth</code> on the <a href="/marketspace/mindx.html">mindX names page</a>. Step 9 locks mindx.eth to this registry, so that names can be made sovereign. It cannot be undone. No file has to change.</p>
  <p><a class="cta alt" href="/overlord/?tool=source#sovereign_names.sol">The minter's source</a> <a class="cta alt" href="/overlord/?tool=source#sovereign_names.md">What it does</a> <a class="cta alt" href="/overlord/?tool=salt#minter">Salt grinder</a> <a class="cta alt" href="/overlord/">bankon.eth names deployer</a> <a class="cta alt" href="/overlord/?tool=bridge">Bridge deployer</a> <a class="cta alt" href="/overlord/?tool=inft">iNFT deployer</a></p>
</div></header>
<main class="wrap">
<style>.mn-prices{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:.5rem}.mn-prices label{display:grid;gap:.2rem;font-size:.85rem}.mn-prices input{min-width:0}</style>
<section class="card wide"><h2>1. The wallet <span id="mn-wallet-state" class="tag">not connected</span></h2>
  <p class="muted">Every step is signed by the wallet that holds mindx.eth. The page refuses any other account. bankon.eth has no part in it.</p>
  <p><button id="mn-connect" class="cta" type="button">Connect wallet</button></p>
  <div class="table"><table class="jd-kv"><tbody id="mn-facts"></tbody></table></div>
</section>
<section class="card wide"><h2>2. Prices and payee</h2>
  <p class="muted">In ETH, paid once, by the label's length. mindx.eth can change them later. A name also makes its holder VIP, so the lowest price here is the price of VIP.</p>
  <div id="mn-prices" class="mn-prices"></div>
  <div class="jd-row" style="margin-top:.5rem"><input id="mn-payee" autocomplete="off" spellcheck="false" aria-label="The address payments are redeemed to"></div>
  <p class="muted">Payments stay in the minter until they are redeemed to this address, and can go nowhere else. To change it at any time, edit it here and sign the payee step again.</p>
  <p class="muted">Not for sale: <span id="mn-reserved"></span>. The holder of mindx.eth can still give these out by hand.</p>
</section>
<section class="card wide"><h2>3. The steps <span id="mn-state" class="tag">reading</span></h2>
  <p class="muted">Two contracts are placed. Step 1 is ENS's own registry (<a href="/overlord/?tool=source#UserRegistry.sol">source</a>, <a href="/overlord/?tool=source#UserRegistry.md">description</a>). Step 2 is the minter, SovereignNames, which is ours (<a href="/overlord/?tool=source#sovereign_names.sol">source</a>, <a href="/overlord/?tool=source#sovereign_names.md">description</a>).</p>
  <ol id="mn-steps" class="steps"></ol>
  <p id="mn-msg" class="muted" role="status" aria-live="polite"></p>
  <p><button id="mn-redeem" class="cta" type="button" hidden>Redeem</button> <button id="mn-close" class="cta alt" type="button" hidden>Close minting</button></p>
</section>
<section class="card wide muted"><h2>What can and cannot be undone</h2>
  <ul>
    <li>mindx.eth can close minting and change prices, the sovereign fee, the payee and the reserved labels at any time. It can also stop the minter at any time, by taking its right away or, until step 9, detaching the registry. Names already minted stay with their owners, and resolve only while the registry is attached.</li>
    <li>Creating the registry and placing the registrar each happen once: their addresses are fixed by the mindx.eth wallet's account.</li>
    <li>mindx.eth itself does not move, and its own records are not touched.</li>
    <li>The holder of mindx.eth can remove an ordinary name, and nothing more: it cannot change one or write its records. The owner of a name can pay a fee to end that for good, and the name is then sovereign: nobody but its owner can remove, change or move it.</li>
    <li>Step 9 is permanent. While mindx.eth stays registered, it can never be given another names registry, not by a later owner either. Until it is signed, no sovereign name is sold.</li>
    <li>The registrar is our own contract. It is rehearsed on a copy of Ethereum, and has had no outside audit.</li>
  </ul>
</section>
</main>