<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Open the mindx.eth names</h1>
  <p class="sub">Ten steps on Ethereum, all signed by the wallet that holds <code>mindx.eth</code>: it deploys the minter, runs it and is paid by it. After step 8 anyone can mint <code>yourname.mindx.eth</code> on the <a href="/marketspace/mindx.html">mindX names page</a>. Step 9 locks mindx.eth to this registry, so that names can be made sovereign. It cannot be undone. Step 10 places SignedMint, which sells a name on mindx.eth's signature: the client sends the transaction and pays the price, the PHIfee on the gas, the markup and the gas. No file has to change.</p>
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
  <p class="muted">PHIprice, in ETH, paid once for the life of mindx.eth, by the label's length: premium for 1 to 3 characters, standard for 4 to 6, common for 7 to 9, one dollar for 10 to 12. A name with a price is sovereign from its mint. mindx.eth can change the prices later. A name of 13 characters or more has no price: its buyer pays the gas and the PHIfee on that gas, a service fee. Every price and fee is held by the minter for the payee below, bankon.eth, and redeemed in one transaction; sending each payment in its mint would cost every buyer about 12,000 gas more. A name also makes its holder VIP.</p>
  <div id="mn-prices" class="mn-prices"></div>
  <div class="jd-row" style="margin-top:.5rem"><input id="mn-payee" autocomplete="off" spellcheck="false" aria-label="The address payments are redeemed to"></div>
  <p class="muted">The payee is bankon.eth, which collects the PHIprice and the PHIfee. Payments stay in the minter until they are redeemed to this address, and can go nowhere else. Step 4 names it once. After that this wallet cannot change it, so a theft of the mindx.eth key cannot reach the payments: only the payee itself can hand them to another address. This wallet or the payee can ask for the redeem; either way it goes to the payee.</p>
  <p class="muted">Not for sale: <span id="mn-reserved"></span>. The holder of mindx.eth can still give these out by hand.</p>
</section>
<section class="card wide"><h2>3. The steps <span id="mn-state" class="tag">reading</span></h2>
  <p class="muted">Two contracts are placed. Step 1 is ENS's own registry (<a href="/overlord/?tool=source#UserRegistry.sol">source</a>, <a href="/overlord/?tool=source#UserRegistry.md">description</a>). Step 2 is the minter, SovereignNames, which is ours (<a href="/overlord/?tool=source#sovereign_names.sol">source</a>, <a href="/overlord/?tool=source#sovereign_names.md">description</a>).</p>
  <ol id="mn-steps" class="steps"></ol>
  <p id="mn-msg" class="muted" role="status" aria-live="polite"></p>
  <p class="muted">After step 10, names are sold by signature. <a href="https://agenticplace.pythai.net/marketspace/main/delegate.html">Delegate a quote key</a> once, so this wallet can stay offline; then <a href="https://agenticplace.pythai.net/marketspace/main/sign.html">sign a quote</a> for each name, and the client mints on the <a href="https://agenticplace.pythai.net/marketspace/main/signed.html">client page</a>. SignedMint holds no right over any name.</p>
  <p><button id="mn-redeem" class="cta" type="button" hidden>Redeem</button> <button id="mn-close" class="cta alt" type="button" hidden>Close minting</button></p>
</section>
<section class="card wide muted"><h2>What can and cannot be undone</h2>
  <ul>
    <li>mindx.eth can close minting and change prices, the sovereign fee and the reserved labels at any time. It cannot change the payee after step 4; only bankon.eth, the payee, can. If the payee's key is lost, what the minter holds can never be redeemed. It can also stop the minter at any time, by taking its right away or, until step 9, detaching the registry. Names already minted stay with their owners, and resolve only while the registry is attached.</li>
    <li>Creating the registry and placing the registrar each happen once: their addresses are fixed by the mindx.eth wallet's account.</li>
    <li>mindx.eth itself does not move, and its own records are not touched.</li>
    <li>A name with a price, 1 to 12 characters, is sovereign from its mint, for the price alone: nobody but its owner can remove, change or move it, so it is sold only after step 9. A name of 13 characters or more has no price and is ordinary: the holder of mindx.eth can remove it, and nothing more. Its owner can pay the sovereign fee, one dollar in ETH, with the PHIfee to bankon.eth, to end that for good.</li>
    <li>Step 9 is permanent. While mindx.eth stays registered, it can never be given another names registry, not by a later owner either. Until it is signed, no sovereign name is sold.</li>
    <li>The registrar is our own contract. It is rehearsed on a copy of Ethereum, and has had no outside audit.</li>
  </ul>
</section>
</main>