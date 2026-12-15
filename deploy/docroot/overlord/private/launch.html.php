<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Launch on mainnet</h1>
  <p class="sub">For the OVERLORD. Check, deploy, open. Your wallet confirms every transaction; this page never asks for a key.</p>
  <p><a class="cta alt" href="#handoff" data-gated="handoff.md">Handoff</a> <a class="cta alt" href="/overlord/?tool=inft" data-tool="inft">Suite and tokens in detail</a> <a class="cta alt" href="/overlord/?tool=mindx" data-tool="mindx">Names in detail</a></p>
</div></header>
<main class="wrap">
<style>
main>section.card{margin-top:1rem}
.ln-test{border-color:var(--warn)}
.ln-acts{display:grid;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));gap:.8rem;margin:1rem 0}
.ln-acts>div{border:1px solid var(--line);border-radius:var(--r-m);padding:.9rem 1rem;min-width:0}
.ln-acts>div.on{border-color:var(--acc)}
.ln-acts button{width:100%;margin:.2rem 0 .5rem;font-size:1.05rem}
.ln-acts button:disabled{opacity:.5;cursor:default}
.ln-acts p{margin:0}
#ln-accept label{display:block;margin:.5rem 0;padding-left:1.7rem;text-indent:-1.7rem}
#ln-accept input{width:1.05rem;height:1.05rem;margin:0 .65rem 0 0;vertical-align:-.15rem}
#ln-order tr.on td{background:color-mix(in srgb,var(--acc) 9%,transparent)}
#ln-order button{margin:0;padding:.2rem .7rem}
</style>
<section id="ln-test" class="card wide ln-test" hidden><b>Test.</b> This page is reading a local copy of the chain, not the live network.</section>

<section class="card wide"><h2>What to launch</h2>
  <div class="table"><table class="data"><thead><tr><th>Order</th><th>Launch</th><th>Chain</th><th>Signed by</th><th>On chain now</th><th></th></tr></thead><tbody id="ln-order"></tbody></table></div>
</section>

<section class="card wide"><h2><span id="ln-title">…</span> <span id="ln-state" class="tag">reading</span></h2>
  <div class="ln-acts">
    <div id="ln-a1"><button id="ln-1" class="cta" type="button" disabled>1 · Check</button><p class="muted">Nothing is signed. Proves every byte, salt and address, and reads the signer, the balance and the gas price.</p></div>
    <div id="ln-a2"><button id="ln-2" class="cta" type="button" disabled>2 · Deploy</button><p class="muted" id="ln-2-what">Walks through the transactions, one wallet confirmation each. Stops before public minting.</p></div>
    <div id="ln-a3"><button id="ln-3" class="cta" type="button" disabled>3 · Open</button><p class="muted" id="ln-3-what">One transaction. Anyone can mint after it.</p></div>
  </div>
  <p id="ln-msg" class="muted" role="status" aria-live="polite"></p>
  <div id="ln-accept-box"><h3>Accept before deploying</h3><div id="ln-accept"></div></div>
  <div id="ln-ready-box" hidden><h3>Before it can open</h3><div class="table"><table class="data"><tbody id="ln-ready"></tbody></table></div><p><button id="ln-again" class="cta alt" type="button">Read again</button></p></div>
</section>

<section class="card wide"><h2>Facts</h2>
  <div class="table"><table class="jd-kv"><tbody id="ln-facts"></tbody></table></div>
</section>

<section class="card wide"><h2>Transactions</h2>
  <div class="table"><table class="data"><thead><tr><th>#</th><th>Transaction</th><th>Gas, rehearsed</th><th>Can it be undone?</th><th>State</th></tr></thead><tbody id="ln-steps"></tbody></table></div>
  <p><button id="ln-save" class="cta alt" type="button" disabled>Save the receipt</button> <span class="muted">Transaction hashes, blocks and what you accepted. Kept in this browser until you save it.</span></p>
</section>
</main>