<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Launch on mainnet</h1>
  <p class="sub">For the OVERLORD. Check, deploy, open. Your wallet confirms every transaction; this page never asks for a key.</p>
  <p><a class="cta alt" href="#handoff" data-gated="handoff.md">Handoff</a> <a class="cta alt" href="/overlord/?tool=inft" data-tool="inft">Suite and tokens in detail</a> <a class="cta alt" href="/overlord/?tool=mindx" data-tool="mindx">Names in detail</a> <a class="cta alt" href="/overlord/?tool=source">Contract sources</a> <a class="cta alt" href="/overlord/?tool=salt">Salt grinder</a></p>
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
#ln-log{margin:.2rem 0 .8rem;padding-left:2rem}
#ln-log li{margin:.35rem 0;overflow-wrap:anywhere}
.ln-rec td{vertical-align:top}
.ln-full a,.ln-hash{overflow-wrap:anywhere;word-break:break-all}
.ln-hash{font-size:.8rem;margin-top:.2rem}
.ln-copy{margin:0;padding:.05rem .5rem;font-size:.78rem}
.ln-row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center}
.ln-row input[type=text]{flex:1 1 20rem;min-width:0}
/* depth: stronger borders on what is pressed, wells for what is read or typed */
main>section.card{border-width:2px;box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 10px 26px rgba(0,0,0,.34)}
main button.cta,main a.cta,.ln-copy{border:2px solid color-mix(in srgb,var(--acc) 70%,#000);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 -2px 0 rgba(0,0,0,.26),0 3px 8px rgba(0,0,0,.38);transition:transform .08s,box-shadow .08s}
main button.cta.alt,main a.cta.alt,.ln-copy{border-color:var(--acc);background:color-mix(in srgb,var(--acc) 7%,transparent);box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 2px 6px rgba(0,0,0,.32)}
main button.cta:not(:disabled):hover,main a.cta:hover,.ln-copy:hover{transform:translateY(-1px);box-shadow:inset 0 1px 0 rgba(255,255,255,.26),inset 0 -2px 0 rgba(0,0,0,.26),0 6px 14px rgba(0,0,0,.45)}
main button.cta:not(:disabled):active,main a.cta:active,.ln-copy:active{transform:translateY(1px);box-shadow:inset 0 2px 6px rgba(0,0,0,.5)}
main button.cta:focus-visible,main a.cta:focus-visible,.ln-copy:focus-visible,.ln-ver:focus-visible{outline:3px solid var(--acc);outline-offset:3px}
main button.cta:disabled{border-style:dashed;box-shadow:none}
.ln-acts>div{border-width:2px;background:rgba(0,0,0,.2);box-shadow:inset 0 2px 9px rgba(0,0,0,.42)}
.ln-acts>div.on{box-shadow:inset 0 2px 9px rgba(0,0,0,.42),0 0 0 1px var(--acc),0 0 18px color-mix(in srgb,var(--acc) 22%,transparent)}
main .table{border:2px solid var(--line);border-radius:var(--r-m);background:rgba(0,0,0,.18);box-shadow:inset 0 2px 8px rgba(0,0,0,.38)}
.ln-row input[type=text],.ln-row input[type=file]{border:2px solid var(--line);border-radius:var(--r-s);background:rgba(0,0,0,.3);box-shadow:inset 0 2px 6px rgba(0,0,0,.5);padding:.45rem .6rem;color:inherit}
.ln-row input[type=text]:focus{border-color:var(--acc);outline:0}
#ln-accept input{accent-color:var(--acc);outline:2px solid var(--line);outline-offset:1px}
main .tag{border-width:2px}
.ln-ver{font-weight:700;text-decoration:none;font-family:inherit;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.ln-ver:hover{background:color-mix(in srgb,var(--ok) 16%,transparent);text-decoration:none}
.ln-handoff{margin:.2rem 0 .8rem;padding:.7rem .9rem;border:2px solid var(--warn);border-radius:var(--r-m);background:rgba(0,0,0,.22);box-shadow:inset 0 2px 8px rgba(0,0,0,.38)}
.ln-handoff.ok{border-color:var(--ok);box-shadow:inset 0 2px 8px rgba(0,0,0,.38),0 0 16px color-mix(in srgb,var(--ok) 20%,transparent)}
.ln-handoff .tag{font-size:.9rem;font-weight:700;padding:.12rem .7rem}
@media (prefers-reduced-motion:reduce){main button.cta,main a.cta,.ln-copy{transition:none}main button.cta:not(:disabled):hover,main a.cta:hover,.ln-copy:hover,main button.cta:not(:disabled):active{transform:none}}
@media (max-width:800px){
  .ln-rec thead{display:none}
  .ln-rec tr,.ln-rec td{display:block;width:auto}
  .ln-rec tr{border-top:1px solid var(--line);padding:.5rem 0}
  .ln-rec td{border:0;padding:.2rem 0}
  .ln-rec td[data-l]::before{content:attr(data-l) ": ";color:var(--mute)}
}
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
  <ol id="ln-log" hidden></ol>
  <div id="ln-accept-box"><h3>Accept before deploying</h3><div id="ln-accept"></div></div>
  <div id="ln-ready-box" hidden><h3>Before it can open</h3><div class="table"><table class="data"><tbody id="ln-ready"></tbody></table></div><p><button id="ln-again" class="cta alt" type="button">Read again</button></p></div>
</section>

<section class="card wide"><h2>Facts</h2>
  <div class="table"><table class="jd-kv"><tbody id="ln-facts"></tbody></table></div>
</section>

<section class="card wide"><h2>Transactions</h2>
  <div class="table"><table class="data"><thead><tr><th>#</th><th>Transaction</th><th>Gas, rehearsed</th><th>Can it be undone?</th><th>State</th></tr></thead><tbody id="ln-steps"></tbody></table></div>
</section>

<section class="card wide" id="ln-record"><h2>Deployment record</h2>
  <p class="muted">Read back from the chain. Save it when the launch is done: this browser keeps only the hashes.</p>
  <p id="ln-handoff" class="ln-handoff" role="status" hidden></p>
  <p id="ln-sum" role="status"></p>
  <p class="ln-row"><button id="ln-verify" class="cta alt" type="button" disabled>Verify the sources</button> <span id="ln-verified-at" class="muted" role="status"></span></p>
  <h3>Contracts</h3>
  <div class="table"><table class="data ln-rec"><thead><tr><th>Contract</th><th>Address</th><th>On chain</th><th>Source</th></tr></thead><tbody id="ln-contracts"></tbody></table></div>
  <h3>Transaction history</h3>
  <div class="table"><table class="data ln-rec"><thead><tr><th>#</th><th>Transaction</th><th>Block</th><th>Time, UTC</th><th>Gas used</th><th>Paid</th><th>Confirmed</th></tr></thead><tbody id="ln-history"></tbody></table></div>
  <p class="ln-row"><button id="ln-save" class="cta alt" type="button" disabled>Save the record</button> <button id="ln-text" class="cta alt" type="button" disabled>Save as text</button></p>
  <div id="ln-lost" hidden><h3>Missing from this record</h3><p id="ln-lost-what"></p>
    <p class="ln-row"><label for="ln-hash">Transaction hash</label> <input id="ln-hash" type="text" spellcheck="false" autocomplete="off" placeholder="0x"> <button id="ln-add" class="cta alt" type="button">Add it</button></p>
    <p class="ln-row"><label for="ln-file">Or load a saved record</label> <input id="ln-file" type="file" accept=".json,application/json"></p>
    <p class="muted">Each one is checked on the chain before it is added.</p></div>
</section>
</main>