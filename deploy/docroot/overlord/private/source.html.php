<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>Contract sources</h1>
  <p class="sub">Every contract the launches deploy: its source, and a description of what each part does.</p>
  <p><a class="cta alt" href="/overlord/?tool=launch">Launch on mainnet</a> <a class="cta alt" href="/overlord/?tool=mindx">mindx.eth subname minter</a> <a class="cta alt" href="/overlord/?tool=salt">Salt grinder</a></p>
</div></header>
<main class="wrap">
<style>#src-doc{min-width:0;overflow-wrap:anywhere}#src-list td{vertical-align:top}#src-list .mono{overflow-wrap:anywhere}#src-doc table code{overflow-wrap:normal}</style>
<section class="card wide" id="src-all"><h2>The contracts <span id="src-state" class="tag">loading</span></h2>
  <p id="src-note" class="muted" role="status"></p>
  <div id="src-list"></div>
</section>
<section class="card wide" id="src-doc" hidden><h2 id="src-title" class="mono" tabindex="-1"></h2>
  <p><span id="src-links"></span> <button id="src-back" class="cta alt" type="button">All contracts</button></p>
  <p id="src-meta" class="muted mono"></p>
  <div id="src-body"></div>
</section>
</main>