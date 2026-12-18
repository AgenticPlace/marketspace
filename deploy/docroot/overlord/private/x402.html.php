<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>x402 payments</h1>
  <p class="sub">Test the live paywall with your own wallet, then set one up on another domain. Testnet only: nothing here costs real money.</p>
</div></header>
<main class="wrap">
<style>#x4 input,#x4 select{width:100%;min-width:0}#x4 label{display:grid;gap:.2rem;font-size:.9rem;margin:.5rem 0}#x4 pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:24rem;overflow:auto}</style>
<div id="x4">
<section class="card wide"><h2>1. Test a payment <span id="x4-state" class="tag">reading</span></h2>
  <p class="muted"><code>https://agenticplace.pythai.net/api/x402-demo.php</code></p>
  <div class="table"><table class="jd-kv"><tbody id="x4-facts"></tbody></table></div>
  <p><button id="x4-connect" class="cta alt" type="button">Connect wallet</button> <button id="x4-pay" class="cta" type="button" disabled>Pay</button></p>
  <p class="muted">You sign a message; no gas is needed. Testnet USDC is free from <a href="https://faucet.circle.com/" target="_blank" rel="noopener">Circle's faucet</a>: choose Base Sepolia.</p>
  <p id="x4-msg" class="muted" role="status" aria-live="polite"></p>
  <pre id="x4-out" hidden></pre>
</section>
<section class="card wide"><h2>2. Set up a domain</h2>
  <label>Domain <select id="x4-domain"><option value="mindx">mindx.pythai.net (FastAPI)</option><option value="bankon">bankon.pythai.net (PHP)</option><option value="php">Another PHP site</option><option value="node">Another Node site</option></select></label>
  <label id="x4-site-l">Site address <input id="x4-site" autocomplete="off" spellcheck="false" placeholder="https://example.com"></label>
  <label>Address that receives the payments (Base Sepolia) <input id="x4-payto" autocomplete="off" spellcheck="false" placeholder="0x…"></label>
  <label>Paid route <input id="x4-route" autocomplete="off" spellcheck="false"></label>
  <label>Price in US dollars <input id="x4-price" inputmode="decimal" autocomplete="off" value="0.001"></label>
  <label>Description, shown to buyers <input id="x4-desc" autocomplete="off" value="Demo"></label>
  <label>When to charge <select id="x4-settle"><option value="after">After the call succeeds</option><option value="before">Before the call (for calls that cost you money)</option></select></label>
  <p><button id="x4-config" class="cta" type="button">Download x402.json</button> <button id="x4-kit" class="cta alt" type="button">Download the kit (.zip)</button></p>
  <p id="x4-cmsg" class="muted" role="status" aria-live="polite"></p>
  <ol id="x4-steps" class="steps"></ol>
</section>
</div>
</main>