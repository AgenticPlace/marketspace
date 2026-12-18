<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Salt grinder</h1>
  <p class="sub">A contract's address follows from its salt. This tries salts until the address looks the way you want, before anything is deployed.</p>
  <p><a class="cta alt" href="/overlord/?tool=mindx">mindx.eth subname minter</a> <a class="cta alt" href="/overlord/?tool=source">Contract sources</a> <a class="cta alt" href="/overlord/?tool=launch">Launch on mainnet</a></p>
</div></header>
<main class="wrap">
<style>#sg-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:.6rem}#sg-form label{display:grid;gap:.2rem;font-size:.85rem;align-content:start}#sg-form select,#sg-form input{min-width:0;width:100%}.sg-wide{grid-column:1/-1}.mono{overflow-wrap:anywhere}#sg-use-cmd{white-space:pre-wrap}#sg-now,#sg-use-text,#sg-msg{overflow-wrap:anywhere}#sg-form label,main section.card{min-width:0}#sg-found td:first-child,#sg-found td:nth-child(2){min-width:10rem}</style>
<section class="card wide"><h2>1. The contract <span id="sg-state" class="tag">loading</span></h2>
  <form id="sg-form">
    <label class="sg-wide">Contract<select id="sg-target"></select></label>
    <label>Address begins with<input id="sg-start" autocomplete="off" spellcheck="false" maxlength="12"></label>
    <label>Address ends with<input id="sg-end" autocomplete="off" spellcheck="false" maxlength="12"></label>
    <label>Processor cores<input id="sg-cores" type="number" min="1" step="1"></label>
  </form>
  <p id="sg-now" class="muted"></p>
  <p id="sg-cost" class="muted" role="status"></p>
  <p><button id="sg-go" class="cta" type="button" disabled>Start</button></p>
  <p id="sg-msg" class="muted" role="status" aria-live="polite"></p>
</section>
<section class="card wide"><h2>2. Found</h2>
  <div class="table"><table class="data"><thead><tr><th>Address</th><th>Salt</th><th>Checked</th><th></th></tr></thead><tbody id="sg-found"></tbody></table></div>
  <div id="sg-use" hidden><h3>To use it</h3><p id="sg-use-text"></p><pre id="sg-use-cmd" class="mono"></pre></div>
</section>
<section class="card wide muted"><h2>Good to know</h2>
  <ul>
    <li>It only computes addresses. It asks for no key and no signature, and it changes nothing in the launch by itself.</li>
    <li>A new salt is a new address. The plan is rebuilt and rehearsed with it before you sign.</li>
    <li>Once a contract is deployed, its address is final.</li>
    <li>Each extra character takes 16 times as long.</li>
  </ul>
</section>
</main>