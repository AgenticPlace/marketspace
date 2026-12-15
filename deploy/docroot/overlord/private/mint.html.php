<?php http_response_code(404); __halt_compiler(); ?>
<link rel="stylesheet" href="/marketspace/ap-tool.css?v=983e556d00">
<main class="wrap">
<p><a class="cta alt" href="/overlord/">Names deployer</a> <a class="cta alt" href="/overlord/?tool=bridge">Bridge deployer</a> <a class="cta alt" href="/marketspace/overlord/index.html">OVERLORD page</a></p>
<div class="tool">
  <header class="tool-head"><h1>Mint <span class="on-a">an</span> <span class="on-name">overlord</span> name <button type="button" class="q" popovertarget="o-what" aria-label="About overlord names">?</button></h1></header>
  <p class="tool-links"><span>ar.io, on Solana mainnet</span> <span id="on-state" class="tag">reading…</span> <button type="button" class="q" popovertarget="o-slots" aria-label="About slots">?</button></p>
  <p class="tool-msg on-active"><b>Active:</b> the OVERLORD minter. Names on ar.io, minted from a Solana wallet, opening pages kept on Arweave. <b>On the backburner:</b> <a href="/marketspace/ens/index.html">bankon.eth names</a> on Ethereum (ENS); no new requests are taken there. <b>For agents:</b> <a href="/marketspace/mindx.html">mindX names</a>, <span class="mono">yourname.mindx.eth</span>.</p>
  <div id="on-slots" class="on-slots" hidden>
    <p class="on-slotbig"><b id="on-free">…</b> <span>slots available under <span class="on-name">overlord</span>, of <span class="on-limit">111</span></span> <select id="on-pick" aria-label="Which name to mint under" hidden></select></p>
    <div role="img" id="on-meter" class="on-meter" aria-label="Slots used"><div id="on-fill"></div></div>
    <p class="tool-msg" id="on-slotline" style="margin:.35rem 0 0"></p>
    <details class="on-why"><summary>What a slot is</summary>
      <p>A slot is room for one name under <b class="on-name">overlord</b>. The owner bought <span class="on-limit">111</span> of them once, with the name, and keeps them for good. Each name minted here takes one; pointing a name somewhere new takes none; removing a name frees its slot and returns its deposit.</p>
      <p>Only the owner of <span class="on-name">overlord</span>, or a controller the owner added, can fill a slot. Anyone else <b>submits</b> a name to the OVERLORD: publish the page, type the name, press SUBMIT. The request goes on Arweave, signed by your wallet, and the owner mints it from their own page.</p>
      <p><span id="on-slotcost">More can be bought by the owner with ARIO.</span> Prices on this page are also shown in PAI: 1 PAI = 1 USDC.</p>
      <p><a href="/marketspace/docs/docs/reference/OVERLORD_SLOTS.html">Slots and submissions, in full</a></p>
    </details>
  </div>
  <form class="tool-card" onsubmit="return false" novalidate>
    <div class="tool-wallet">
      <button id="on-connect" type="button" class="primary" disabled>Connect wallet</button>
      <select id="on-wallets" aria-label="Which wallet" hidden></select>
      <span id="on-wallet" class="tag">not connected</span>
      <span id="on-role" class="tag" hidden></span> <button type="button" class="q" popovertarget="o-who" aria-label="About who can mint">?</button>
    </div>
    <details class="on-why on-guide"><summary>Which wallet does what</summary>
      <table><thead><tr><th>Wallet</th><th>What it is for</th><th>Chain</th><th>Now</th></tr></thead><tbody>
        <tr><th>Solana wallet</th><td>Mints, changes and removes names, and owns them. Needs a little SOL for the deposit and the fee.</td><td>Solana mainnet</td><td><span id="on-w-sol" class="tag">not connected</span></td></tr>
        <tr><th>Ethereum wallet</th><td>Only to pay in USDC: for large files, or to buy a name. It signs the exact amount and needs no ETH.</td><td>Base. The page asks the wallet to switch when you pay</td><td><span id="on-w-evm" class="tag">not connected</span></td></tr>
        <tr><th>Marketspace sign-in</th><td>Who you are on this site, from a free signature. It is kept as you move between pages. Minting does not need it.</td><td>Any; nothing is sent</td><td><span id="on-w-login" class="tag">not signed in</span></td></tr>
      </tbody></table>
      <p>Arweave needs no wallet: small pages are published free from this browser. Any Solana wallet that supports the Wallet Standard works, such as Phantom, Solflare or Backpack. The iNFT step, if you use it, needs the holder's Ethereum wallet on the iNFT's own chain, and the page asks it to switch.</p>
    </details>
    <p id="on-nowallet" class="tool-msg" hidden>No Solana wallet was found in this browser. You can still check a name and make its page.</p>
    <div class="tool-f">
      <label for="on-label">Name <button type="button" class="q" popovertarget="o-name" aria-label="About the name">?</button></label>
      <div class="tool-pair"><input id="on-label" autocomplete="off" spellcheck="false" maxlength="61" placeholder="yourname" autofocus><span class="suffix">_<span class="on-name">overlord</span></span></div>
      <span class="tool-msg" id="on-full"></span>
      <label id="on-taken" hidden><input type="checkbox" id="on-update"> Change an existing name</label>
    </div>
    <div class="tool-f" id="on-page">
      <label id="on-page-l">Page it shows <button type="button" class="q" popovertarget="o-target" aria-label="About the page">?</button></label>
      <div class="on-tabs" role="group" aria-labelledby="on-page-l">
        <button type="button" id="on-tab-pub" class="on-tab" aria-pressed="true">Publish my files</button>
        <button type="button" id="on-tab-make" class="on-tab" aria-pressed="false">Make a simple page</button>
        <button type="button" id="on-tab-id" class="on-tab" aria-pressed="false">Already on Arweave</button>
      </div>
      <div id="on-pub">
        <div id="on-drop" class="on-drop">
          <p id="on-drop-say">Drop your page here: one file, or a whole folder with <span class="mono">index.html</span> in it.</p>
          <p><button type="button" class="on-act" id="on-pick-files">Choose files</button> <button type="button" class="on-act" id="on-pick-dir">Choose a folder</button> <button type="button" class="on-act" id="on-clear" hidden>Start over</button></p>
          <input type="file" id="on-files" multiple hidden><input type="file" id="on-dir" webkitdirectory hidden>
        </div>
        <ul id="on-filelist" class="on-files" hidden></ul>
        <p class="tool-msg" id="on-plan" role="status"></p>
        <div id="on-pay" class="on-pay" hidden>
          <span class="tool-msg">Pay for the large files with</span>
          <label><input type="radio" name="on-payby" value="x402" checked> USDC on Base, from an Ethereum wallet <button type="button" class="q" popovertarget="o-pay" aria-label="About paying">?</button></label>
          <label><input type="radio" name="on-payby" value="credits"> Turbo credits of the connected Solana wallet</label>
          <p id="on-evm"><button type="button" class="on-act" id="on-evm-connect" disabled>Connect Ethereum wallet</button> <select id="on-evm-wallets" aria-label="Which Ethereum wallet" hidden></select> <span class="tool-msg" id="on-evm-state"></span></p>
        </div>
        <ul class="on-warn tool-msg bad" id="on-warn" hidden></ul>
        <p class="tool-msg" id="on-perm" hidden>Publishing puts these files on Arweave for good. Anyone can read them, and they cannot be changed or taken down.</p>
        <p><button type="button" id="on-publish" class="primary" disabled>Publish →</button> <span class="tool-msg" id="on-pubmsg" role="status" aria-live="polite"></span></p>
      </div>
      <div id="on-make" class="on-make" hidden>
        <p class="tool-msg">A landing page for the name: a title, a few words and up to three links. Change it as you type; the preview is the page.</p>
        <div class="tool-f"><label for="on-mk-title">Title</label><input id="on-mk-title" autocomplete="off" maxlength="80"></div>
        <div class="tool-f"><label for="on-mk-text">Words <span class="opt">optional</span></label><textarea id="on-mk-text" rows="3" maxlength="1200" placeholder="What this is. Leave a blank line between paragraphs."></textarea></div>
        <div class="on-mk-links">
          <input id="on-mk-l1" autocomplete="off" spellcheck="false" inputmode="url" placeholder="Link: https://…" aria-label="First link"><input id="on-mk-t1" autocomplete="off" maxlength="40" placeholder="What it says" aria-label="First link's words">
          <input id="on-mk-l2" autocomplete="off" spellcheck="false" inputmode="url" placeholder="Second link, optional" aria-label="Second link"><input id="on-mk-t2" autocomplete="off" maxlength="40" placeholder="What it says" aria-label="Second link's words">
          <input id="on-mk-l3" autocomplete="off" spellcheck="false" inputmode="url" placeholder="Third link, optional" aria-label="Third link"><input id="on-mk-t3" autocomplete="off" maxlength="40" placeholder="What it says" aria-label="Third link's words">
        </div>
        <div class="tool-f"><label for="on-mk-accent">Colour</label><select id="on-mk-accent"></select></div>
        <div class="on-mk-pic">
          <img id="on-mk-thumb" alt="The avatar" width="56" height="56" hidden>
          <div><label class="on-check"><input type="checkbox" id="on-mk-pic" checked> Give it an avatar <span class="opt">a small JPEG, drawn from the name; also the page's favicon</span></label>
          <p><button type="button" class="on-act" id="on-mk-picown">Use my image</button> <button type="button" class="on-act" id="on-mk-picback" hidden>Back to the drawn one</button> <span class="tool-msg" id="on-mk-picmsg"></span><input type="file" id="on-mk-picfile" accept="image/*" hidden></p></div>
        </div>
        <span class="tool-msg" id="on-mk-follownote"></span>
        <div class="on-frame"><div class="on-frame-bar" aria-hidden="true"><i></i><i></i><i></i><span id="on-mk-addr"></span></div><iframe id="on-mk-view" class="on-mk-view" title="Preview of the page" sandbox="" loading="lazy"></iframe></div>
        <p id="on-mk-note" class="tool-msg" role="status"></p>
        <p><button type="button" class="primary" id="on-mk-use">Use this page →</button> <button type="button" class="on-act" id="on-mk-save">Save index.html</button></p>
      </div>
      <div id="on-idpane" hidden>
        <input id="on-target" autocomplete="off" spellcheck="false" placeholder="Arweave id, 43 characters" aria-labelledby="on-page-l">
        <span class="tool-msg" id="on-hint">Paste the id of a page that is already on Arweave, or a link that holds it.</span>
      </div>
      <span class="tool-msg" id="on-found" role="status"></span>
      <details id="on-hist" hidden><summary>Published from this browser</summary><ul class="on-files" id="on-histlist"></ul></details>
    </div>
    <details>
      <summary>More options</summary>
      <div style="display:grid;gap:.8rem">
        <div class="tool-f">
          <label for="on-to">Owner of the name <span class="opt">optional</span> <button type="button" class="q" popovertarget="o-owner" aria-label="About the owner">?</button></label>
          <input id="on-to" autocomplete="off" spellcheck="false" placeholder="A Solana address">
        </div>
        <div class="tool-f">
          <label for="on-ttl">Time to live, in seconds <button type="button" class="q" popovertarget="o-ttl" aria-label="About the time to live">?</button></label>
          <input id="on-ttl" inputmode="numeric" autocomplete="off" value="900">
        </div>
        <div class="tool-f">
          <label for="on-ctl">Controllers <span class="opt">owner only</span> <button type="button" class="q" popovertarget="o-ctl" aria-label="About controllers">?</button></label>
          <p class="tool-msg">Now: <span id="on-ctllist"></span></p>
          <input id="on-ctl" autocomplete="off" spellcheck="false" placeholder="A Solana address">
          <p><label style="font-weight:400"><input type="checkbox" id="on-ctlrm"> Remove it instead</label> <button type="button" class="on-act" id="on-ctldry">testa</button> <button type="button" class="on-act" id="on-ctlgo" disabled>ADD</button></p>
          <p id="on-ctlmsg" class="tool-msg" role="status" aria-live="polite"></p>
          <label for="on-rpc">Solana endpoint <span class="opt">optional</span> <button type="button" class="q" popovertarget="o-rpc" aria-label="About the endpoint">?</button></label>
          <input id="on-rpc" autocomplete="off" spellcheck="false" inputmode="url">
        </div>
      </div>
    </details>
    <div class="tool-bar">
    <p id="on-need" class="tool-msg" role="status"></p>
    <div class="tool-acts on-one">
      <button id="on-go" type="button" class="tool-go push" disabled>MINT</button>
    </div>
    <ol id="on-steps" class="on-steps" aria-label="Steps of the mint"></ol>
    <p class="on-cost">Cost <button type="button" class="q" popovertarget="o-cost" aria-label="About the cost">?</button> <span id="on-fee">reading…</span></p>
    <p id="on-msg" class="tool-msg" role="status" aria-live="polite"></p>
    <div id="on-subbox" class="on-subbox" hidden>
      <p class="on-subhead"><b>Submit to the OVERLORD</b> <button type="button" class="q" popovertarget="o-submit" aria-label="About submitting">?</button></p>
      <input id="on-subnote" autocomplete="off" maxlength="500" placeholder="A note for the owner, optional" aria-label="A note for the owner">
      <button id="on-submit" type="button" class="tool-go second" disabled>SUBMIT</button>
      <p class="tool-msg" id="on-subneed"></p>
      <p class="tool-msg" id="on-submsg" role="status" aria-live="polite"></p>
    </div>
    </div>
    <div id="on-buy" class="on-pay" style="margin-top:1.6rem" hidden>
      <span><b>Buy this name</b> <button type="button" class="q" popovertarget="o-buy" aria-label="About buying">?</button> <span class="tool-msg" id="on-buyprice"></span></span>
      <span class="tool-msg" id="on-buyto"></span>
      <p><button type="button" class="on-act" id="on-buyevm" disabled>Connect Ethereum wallet</button> <button type="button" class="primary" id="on-buygo" disabled>BUY</button></p>
      <span class="tool-msg" id="on-buyneed"></span>
      <p id="on-buymsg" class="tool-msg" role="status" aria-live="polite"></p>
    </div>
  </form>
  <div class="tool-card" id="on-result" hidden>
    <h2 class="on-yours"><img id="on-avatar" alt="" width="52" height="52" hidden><span id="on-yourname">Your name</span></h2>
    <table><tbody id="on-facts"></tbody></table>
    <p id="on-avline" class="tool-msg" hidden></p>
    <p id="on-next"></p>
    <div id="on-follow" class="on-next" hidden></div>
    <p id="on-live" class="tool-msg" role="status"></p>
  </div>
  <div class="tool-card" id="on-names" hidden>
    <h2>Names minted</h2>
    <table class="nd" id="on-list" aria-label="The records of the name, read from its token"><thead><tr><th>Name</th><th>Opens</th><th>Owner</th><th><span style="position:absolute;left:-999em">Actions</span></th></tr></thead><tbody></tbody></table>
    <p class="tool-msg" id="on-rm" role="status" aria-live="polite" hidden></p>
    <p class="tool-msg" id="on-asof"></p>
    <p class="tool-msg">Name token <span id="on-token" class="mono"></span><br>Owner <span id="on-owner" class="mono"></span></p>
  </div>
  <div class="tool-card" id="on-subs" hidden>
    <h2>Submissions <button type="button" class="q" popovertarget="o-subs" aria-label="About submissions">?</button></h2>
    <table class="nd" id="on-sublist" aria-label="Names submitted to the OVERLORD, read from Arweave"><thead><tr><th>Name</th><th>Opens</th><th>For</th><th><span style="position:absolute;left:-999em">Action</span></th></tr></thead><tbody></tbody></table>
    <p class="tool-msg" id="on-subsmsg" role="status"></p>
    <p><button type="button" class="on-act" id="on-subsload">Read again</button></p>
  </div>
  <details class="tool-card on-card" id="nb">
    <summary><h2>Bind the name to an agent <button type="button" class="q" popovertarget="o-bind" aria-label="About binding">?</button></h2></summary>
    <p class="tool-msg">An iNFT is an agent you can hold; its THOT is the agent's memory. Binding writes the name into the token, and the token into the name's record, so each finds the other.</p>
    <div class="tool-f"><label for="nb-chain">Chain</label><select id="nb-chain"></select></div>
    <div class="tool-f"><label for="nb-id">iNFT number</label><div class="tool-pair"><input id="nb-id" inputmode="numeric" autocomplete="off" placeholder="1"><button type="button" class="on-act" id="nb-read">Read</button></div></div>
    <table><tbody id="nb-facts"></tbody></table>
    <p class="tool-msg">Name to bind: <span id="nb-arns" class="mono">(type a name above)</span></p>
    <p><button type="button" class="on-act" id="nb-pub" disabled>1. Put the binding on Arweave</button></p>
    <p><button type="button" class="on-act" id="nb-evm" disabled>Connect the holder's Ethereum wallet</button> <span class="tool-msg" id="nb-who"></span></p>
    <label class="on-check"><input type="checkbox" id="nb-uri"> Also point the token's URI at the name's <span class="mono">agent.json</span> <span class="opt">one more signature; changes how the token shows everywhere</span></label>
    <p><button type="button" class="primary" id="nb-write" disabled>2. Write it to the iNFT</button></p>
    <p id="nb-msg" class="tool-msg" role="status" aria-live="polite"></p>
  </details>
  <div class="tool-card" id="nl">
    <h2>Your transactions <button type="button" class="q" popovertarget="o-ledger" aria-label="About this record">?</button></h2>
    <table class="nd" aria-label="Transactions sent from this page, kept in this browser"><thead><tr><th>When</th><th>What</th><th>Name</th><th>Transaction</th><th>Spent</th><th>In PAI</th></tr></thead><tbody id="nl-rows"></tbody></table>
    <p class="tool-msg" id="nl-total"></p>
    <p><button type="button" class="on-act" id="nl-csv">Export CSV</button> <button type="button" class="on-act" id="nl-json">Export JSON</button> <button type="button" class="on-act" id="nl-clear">Clear</button></p>
  </div>
  <p class="tool-links"><a href="/marketspace/docs/docs/reference/OVERLORD_SLOTS.html">Slots and submissions</a> <a href="/marketspace/names-faq.html">How names work</a> <a id="on-console" href="https://console.ar.io/domains/overlord" rel="noopener">The name on console.ar.io</a> <span>Mainnet</span></p>
</div>
<style>main{--b:var(--line,rgba(128,128,128,.35));--e:var(--edge,rgba(128,128,128,.55));--w:var(--well,rgba(0,0,0,.22));--k:var(--card,transparent);--in:inset 0 1px 3px rgba(0,0,0,.35);--up:0 1px 0 rgba(255,255,255,.06) inset,0 1px 2px rgba(0,0,0,.35)}
@media (prefers-color-scheme:light){main{--in:inset 0 1px 2px rgba(28,37,48,.14);--up:0 1px 0 #fff inset,0 1px 2px rgba(28,37,48,.14)}}
.on-make[hidden],.on-next[hidden],.on-frame[hidden]{display:none}
.on-meter{height:.6rem;border-radius:999px;background:var(--w);border:1px solid var(--b);box-shadow:var(--in);overflow:hidden}
.on-meter>div{height:100%;width:0;min-width:.3rem;border-radius:999px;background:var(--acc,currentColor);transition:width .4s}
.on-tabs{display:inline-flex;flex-wrap:wrap;gap:.2rem;padding:.22rem;margin:.1rem 0 .7rem;background:var(--w);border:1px solid var(--b);border-radius:.75rem;box-shadow:var(--in)}
.on-tab{font:inherit;font-size:.86rem;padding:.42rem .85rem;border:1px solid transparent;border-radius:.55rem;background:none;color:var(--mute,inherit);cursor:pointer;transition:color .12s,background .12s}
.on-tab:hover{color:var(--ink,inherit)}
.on-tab[aria-pressed=true]{color:var(--ink,inherit);font-weight:600;background:var(--k);border-color:var(--e);box-shadow:var(--up)}
.on-drop{border:1.5px dashed var(--e);border-radius:.8rem;padding:1.2rem 1rem;text-align:center;background:var(--w);box-shadow:var(--in);transition:border-color .12s,background .12s}
.on-drop.over{border-style:solid;border-color:var(--acc,currentColor);background:color-mix(in srgb,var(--acc,#888) 10%,var(--w))}
.on-drop p{margin:.3rem 0}
.on-files{list-style:none;margin:.6rem 0 0;padding:.15rem .75rem;max-height:11rem;overflow:auto;font-size:.82rem;background:var(--w);border:1px solid var(--b);border-radius:.6rem;box-shadow:var(--in)}
.on-files:empty{display:none}
.on-files li{display:flex;justify-content:space-between;gap:1rem;padding:.3rem 0;border-bottom:1px solid var(--b)}
.on-files li:last-child{border-bottom:0}
.on-files li span:first-child{overflow-wrap:anywhere}
.on-files li span:last-child{white-space:nowrap;color:var(--mute,inherit)}
.on-pay{display:grid;gap:.3rem;margin:.6rem 0;padding:.7rem .9rem;background:var(--w);border:1px solid var(--b);border-left:3px solid var(--acc,currentColor);border-radius:.6rem;box-shadow:var(--in)}
.on-pay label,.on-check{display:flex;gap:.5rem;align-items:center;font-weight:400}
.on-pay p{margin:.2rem 0 0}
#on-evm select{width:auto;display:inline-block;padding:.2rem .4rem;font-size:.85rem}
.on-warn{margin:.4rem 0;padding-left:1.1rem}
.on-warn li{margin:.2rem 0}
.on-act{font:inherit;font-size:.8rem;padding:.3rem .7rem;border:1px solid var(--e);border-radius:.5rem;background:var(--k);color:inherit;cursor:pointer;box-shadow:var(--up)}
.on-act:hover,.on-act:focus-visible{border-color:var(--acc,currentColor)}
.on-act:active{box-shadow:var(--in)}
.on-make{display:grid;gap:.8rem;margin-top:.2rem;padding:1rem;background:var(--k);border:1px solid var(--b);border-radius:.9rem;box-shadow:var(--up)}
.on-make>p{margin:0}
.on-make textarea,.on-mk-links input{width:100%;min-width:0;box-sizing:border-box;font:inherit;padding:.6rem .75rem;border-radius:var(--r-s,.6rem);border:1px solid var(--b);background:var(--w);color:inherit;box-shadow:var(--in)}
.on-make textarea{resize:vertical;min-height:5.5rem}
.on-make textarea:focus,.on-mk-links input:focus{outline:2px solid var(--acc,currentColor);outline-offset:1px;border-color:var(--acc,currentColor)}
.on-mk-links{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:.45rem}
.on-mk-pic{display:flex;gap:.9rem;align-items:center}.on-mk-pic p{margin:.35rem 0 0}.on-mk-pic img{flex:none;width:3.5rem;height:3.5rem;border-radius:.8rem;border:1px solid var(--e);box-shadow:var(--up)}
.on-frame{border:1px solid var(--e);border-radius:.85rem;overflow:hidden;background:#0a0c0f;box-shadow:var(--lift,0 14px 34px -12px rgba(0,0,0,.6))}
.on-frame-bar{display:flex;align-items:center;gap:.35rem;padding:.5rem .75rem;background:var(--k);border-bottom:1px solid var(--b);font:.74rem var(--mono,ui-monospace,monospace);color:var(--mute,inherit)}
.on-frame-bar i{flex:none;width:.6rem;height:.6rem;border-radius:50%;background:var(--e)}
.on-frame-bar span{flex:1;min-width:0;margin-left:.45rem;padding:.18rem .7rem;border-radius:999px;background:var(--w);box-shadow:var(--in);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.on-mk-view{display:block;width:100%;height:27rem;border:0}
@media (max-height:720px){.tool-bar{position:static}}
.tool-acts.on-one{grid-template-columns:minmax(0,1fr)}
#on-need,.tool-bar>#on-msg{text-align:center}
#on-go{justify-self:center;width:min(100%,19rem);min-height:3.7rem;font-size:1.15rem;letter-spacing:.18em;border:2px solid color-mix(in srgb,var(--acc,#0c0) 55%,#fff);border-radius:.9rem;
  background:linear-gradient(90deg,color-mix(in srgb,var(--acc,#0c0) 62%,#000) 0%,var(--acc,#0c0) 50%,color-mix(in srgb,var(--acc,#0c0) 70%,#fff) 100%);text-shadow:0 1px 0 rgba(255,255,255,.25)}
#on-go:disabled{opacity:.45;filter:saturate(.6)}
.on-cost{margin:0;text-align:center;font-size:.86rem;color:var(--mute,inherit)}
.on-cost span{color:var(--ink,inherit);font-weight:600}
.on-lead{animation:on-lead 1.3s ease-out 3}
@keyframes on-lead{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--acc,#0c0) 70%,transparent)}100%{box-shadow:0 0 0 14px transparent}}
@media (prefers-reduced-motion:reduce){.on-lead{animation:none;outline:2px solid var(--acc,currentColor);outline-offset:3px}}
.on-steps{list-style:none;display:flex;gap:.35rem;margin:0;padding:0;font-size:.74rem;counter-reset:s}
.on-steps li{flex:1;min-width:0;counter-increment:s;padding:.28rem .4rem;text-align:center;color:var(--mute,inherit);background:var(--w);border:1px solid var(--b);border-radius:999px;box-shadow:var(--in);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.on-steps li::before{content:counter(s) " ";opacity:.6}
.on-steps li.done{color:var(--ok,var(--acc,inherit));border-color:color-mix(in srgb,var(--ok,var(--acc,#888)) 55%,transparent)}
.on-steps li.done::before{content:"\2713 ";opacity:1}
.on-steps li.next{color:var(--ink,inherit);border-color:var(--acc,currentColor)}
.on-steps li.now{color:var(--acc-ink,#000);background:var(--acc,currentColor);border-color:var(--acc,currentColor);box-shadow:var(--up);font-weight:600}
.on-yours{display:flex;align-items:center;gap:.8rem;overflow-wrap:anywhere}
.on-yours img{flex:none;width:3.25rem;height:3.25rem;border-radius:.8rem;border:1px solid var(--e);box-shadow:var(--up);object-fit:cover}
.on-next{display:grid;grid-template-columns:repeat(auto-fit,minmax(13rem,1fr));gap:.6rem;margin:.7rem 0 .3rem}
.on-next a{display:grid;gap:.15rem;padding:.8rem .95rem;background:var(--w);border:1px solid var(--b);border-radius:.75rem;box-shadow:var(--in);color:inherit;text-decoration:none;transition:border-color .12s,transform .12s}
.on-next a:hover,.on-next a:focus-visible{border-color:var(--acc,currentColor);transform:translateY(-1px)}
.on-next b::after{content:" \2192";color:var(--acc,currentColor)}
.on-next span{font-size:.84rem;color:var(--mute,inherit)}
#on-list td{vertical-align:middle}
#on-list th{white-space:nowrap}
#on-list td:nth-child(2){word-break:break-all;font-size:.8rem}
#on-list td:first-child{overflow-wrap:anywhere}
@media(max-width:560px){.on-mk-links{grid-template-columns:minmax(0,1fr)}.on-make{padding:.8rem}.on-mk-view{height:22rem}
#on-list thead{display:none}
#on-list tr{display:block;padding:.5rem 0;border-bottom:1px solid var(--b)}
#on-list td{display:block;border:0;padding:.1rem 0;text-align:left!important}}
@media (prefers-reduced-motion:reduce){.on-next a,.on-tab,.on-drop,.on-meter>div{transition:none}.on-next a:hover{transform:none}}
.on-slots{margin:.2rem 0 1rem}
.on-slotbig{display:flex;flex-wrap:wrap;align-items:baseline;gap:.2rem .6rem;margin:0 0 .45rem}
.on-slotbig b{font:800 2.3rem/1 var(--sans,inherit);color:var(--acc,currentColor);font-variant-numeric:tabular-nums}
.on-slotbig span{color:var(--mute,inherit)}
.on-slotbig select{margin-left:auto}
.on-active{margin:.5rem .3rem 0}.on-guide{margin:.2rem 0 .8rem}.on-guide table{font-size:.88rem;margin:.5rem 0}.on-guide tbody th{font-weight:600}@media (max-width:620px){.on-guide thead{display:none}.on-guide tr{display:block;padding:.5rem 0;border-top:1px solid var(--b)}.on-guide td,.on-guide tbody th{display:block;padding:.1rem 0!important}}
.on-why{margin:.55rem 0 0;font-size:.9rem}.on-why summary{cursor:pointer;color:var(--mute,inherit)}.on-why p{margin:.45rem 0}
.on-subbox{display:grid;gap:.5rem;margin-top:1.1rem;padding:.9rem 1rem;border:1px dashed var(--e);border-radius:.8rem;background:var(--w)}
.on-subbox[hidden]{display:none}.on-subhead{margin:0}
.on-card>summary{list-style:none;cursor:pointer;display:block;padding:0}.on-card>summary::-webkit-details-marker{display:none}.on-card>summary::before,.on-card>summary::after{content:none!important;display:none!important}.on-card>summary h2{margin:0;display:inline}.on-card[open]>summary{margin-bottom:.6rem}
#nl td:nth-child(5),#nl td:nth-child(6),#nl td:first-child{white-space:nowrap}
.on-card>summary h2::after{content:" \25BE";color:var(--mute,inherit);font-size:.8em}.on-card[open]>summary h2::after{content:" \25B4"}
#nl td,#on-sublist td{font-size:.84rem;vertical-align:middle}
@media (max-width:640px){#nl thead,#on-sublist thead{display:none}#nl tr,#on-sublist tr{display:block;padding:.45rem 0;border-bottom:1px solid var(--b)}#nl td,#on-sublist td{display:block;border:0;padding:.08rem 0}}
.on-film{margin:1.4rem 0 0;text-align:center;font-size:.86rem;color:var(--mute,inherit)}
</style>
<p class="on-film">ar.io, Solana mainnet. Names are permanent. · <a href="https://ethglobal.com/showcase/agenticplace-gpcf5" rel="noopener" target="_blank">The hackathon entry, with the first OVERLORD video</a></p>
</main>
<div id="o-submit" popover class="note"><h2>Submitting to the OVERLORD</h2>
<p>Only the owner of <span class="on-name"></span> can mint under it. Your wallet is not the owner, so it submits: the page puts a small record on Arweave saying which name, which page it opens, and which Solana address should own it, and your wallet signs it so the owner can see it is yours.</p>
<p>It is free, and it sends nothing on chain. It is public and permanent, like everything on Arweave. The owner sees it on their own page and mints it with one press, after a dry run. Nothing obliges the owner to mint it.</p>
<p class="more"><a href="/marketspace/docs/docs/reference/OVERLORD_SLOTS.html#submitting">How submissions work</a><button type="button" popovertarget="o-submit" popovertargetaction="hide">Close</button></p></div>
<div id="o-subs" popover class="note"><h2>Submissions</h2>
<p>Names that participants asked for, read from Arweave by their tags. <b>signed</b> means the record was signed by the wallet that will own the name. Fill in copies one into the form; MINT runs it as a dry run before your wallet opens. A name that is already taken is marked and cannot be filled in.</p>
<p class="more"><button type="button" popovertarget="o-subs" popovertargetaction="hide">Close</button></p></div>
<div id="o-bind" popover class="note"><h2>Binding a name to an agent</h2>
<p><b>1.</b> A binding record goes on Arweave: the iNFT by chain, contract and number, its own account, its agent id, its THOT root, and the name. Free.</p>
<p><b>2.</b> The holder of the iNFT writes two attributes to the token: <span class="mono">arns</span>, the name, and <span class="mono">binding</span>, the record. Each is a dry run first, then one signature in the holder's Ethereum wallet. Only the holder can write them; the contract checks.</p>
<p>The chains listed are those where the iNFT suite is deployed. Hedera testnet is live today; the livenet chains join the list when the suite is deployed there. Nothing here is audited.</p>
<p class="more"><button type="button" popovertarget="o-bind" popovertargetaction="hide">Close</button></p></div>
<div id="o-ledger" popover class="note"><h2>Your transactions</h2>
<p>Every mint, change, removal, controller, publish, purchase, submission and binding sent from this page, with its chain, its transaction and what it spent, in its own asset and in PAI. Dry runs are not listed: nothing happened.</p>
<p><b>In PAI</b> is the amount valued when it was sent, at 1 PAI = 1 USDC, from a public price source (DeFiLlama, else CoinGecko). It is for your records, not a payment. A deposit returned on removal shows as a negative amount.</p>
<p>The list is kept in this browser only and never sent anywhere. Export it as CSV for a spreadsheet, or JSON for everything. The chains hold the transactions themselves.</p>
<p class="more"><button type="button" popovertarget="o-ledger" popovertargetaction="hide">Close</button></p></div>
<div id="o-what" popover class="note"><h2>Overlord names</h2>
<p><b>overlord</b> is a permanent name on ar.io, the access network for Arweave. A name under it, called an undername, opens a page stored on Arweave at <span class="mono">yourname_overlord.ar.io</span>, on every ar.io gateway.</p><p>The name holds <span class="on-limit">111</span> of them, its slots. This page reads how many are used, checks a name, and mints it.</p>
<p class="more"><button type="button" popovertarget="o-what" popovertargetaction="hide">Close</button></p></div>
<div id="o-slots" popover class="note"><h2>Slots</h2>
<p>A slot is room for one name under <b>overlord</b>. Each name minted here is one record on the name's token, and each record takes one slot. The name itself, <span class="mono">overlord.ar.io</span>, is not counted.</p>
<p>Pointing a name you already minted somewhere else uses no new slot. Removing a name gives its slot back and returns its deposit: press Remove beside it in the list of names minted.</p>
<p>overlord has <span class="on-limit">111</span> slots, paid for once and kept for good, like the name. <span id="on-slotcost">More can be bought by the owner with ARIO.</span></p>
<p class="more"><button type="button" popovertarget="o-slots" popovertargetaction="hide">Close</button></p></div>
<div id="o-who" popover class="note"><h2>Who can mint</h2>
<p>Only the owner of the name, or a controller the owner has added, can mint under it. The name's token checks this, not this page. Connect a Solana wallet and the page says which you are.</p><p>MINT checks the mint as a simulation before the wallet opens, so a wallet that may not mint is told so and signs nothing.</p>
<p class="more"><button type="button" popovertarget="o-who" popovertargetaction="hide">Close</button></p></div>
<div id="o-name" popover class="note"><h2>The name</h2>
<p>1 to <span class="on-max">54</span> characters: lowercase a to z, 0 to 9 and hyphens, with no hyphen first or last. It is joined to overlord with an underscore, so it is one label in the address: <span class="mono">yourname_overlord.ar.io</span>. The form with a dot, <span class="mono">yourname.overlord.ar.io</span>, does not open on public gateways.</p><p>The name token takes up to 61 characters, but a part of a web address holds 63, and that part is the name, the underscore and overlord together.</p>
<p class="more"><button type="button" popovertarget="o-name" popovertargetaction="hide">Close</button></p></div>
<div id="o-target" popover class="note"><h2>The page this name shows</h2>
<p>A name is an address. Here you give it the page it shows.</p>
<p><b>Publish a page from this computer.</b> Drop a file or a folder, or choose one. A folder needs <span class="mono">index.html</span> at its top; that is the page that opens, and the other files keep their paths beside it. Press Publish and the page goes onto Arweave from this browser. Then mint the name and it shows your page.</p>
<p>Files up to 105 KB each are free, and no wallet is asked for them. A larger file is paid for in USDC on Base from an Ethereum wallet, or from the Turbo credits of the Solana wallet; the page shows the price first.</p>
<p>What is published stays for good and anyone can read it. It cannot be changed or removed. To show something new later, publish again and press Change beside the name.</p>
<p><b>It is already on Arweave.</b> If the page was uploaded some other way, paste its id, the 43 characters it was given, or a link that holds it.</p>
<p class="more"><button type="button" popovertarget="o-target" popovertargetaction="hide">Close</button></p></div>
<div id="o-owner" popover class="note"><h2>Owner of the name</h2>
<p>A Solana address that the record is given to. Leave it empty to keep the name with the owner of overlord.</p>
<p class="more"><button type="button" popovertarget="o-owner" popovertargetaction="hide">Close</button></p></div>
<div id="o-ttl" popover class="note"><h2>Time to live</h2>
<p>How long a gateway may keep its answer before reading the name again, from 60 to 86,400 seconds. A change to the name shows within this time.</p>
<p class="more"><button type="button" popovertarget="o-ttl" popovertargetaction="hide">Close</button></p></div>
<div id="o-pay" popover class="note"><h2>Paying for large files</h2>
<p>Files up to 105 KB each are free. A larger file is paid for once, when it is published, and then stays for good.</p>
<p><b>USDC on Base.</b> The upload service names its price for each file, at least 0.01 USDC. Your Ethereum wallet shows that amount and you sign it. It is a signed permission for that exact amount to the upload service, not a transaction you send: you need no ETH, and nothing else can be taken. The page checks the network, the token and the receiver before it asks you, and never asks for more in all than the figure it showed. This is the x402 method that ar.io's upload service uses.</p>
<p><b>Turbo credits.</b> If the connected Solana wallet holds Turbo credits, they can pay instead. Credits are bought on console.ar.io.</p>
<p>The name itself is minted from the Solana wallet either way.</p>
<p class="more"><button type="button" popovertarget="o-pay" popovertargetaction="hide">Close</button></p></div>
<div id="o-buy" popover class="note"><h2>Buying a name</h2>
<p>Only the owner of <span class="on-name"></span> can mint a name here directly. Anyone else can buy one: you pay once, and the name is yours for good.</p>
<p><b>What you need.</b> A page on Arweave for the name to open (publish it above; small pages are free), a Solana address for the name to belong to, and USDC on Base in an Ethereum wallet to pay.</p>
<p><b>What happens.</b> The desk checks the name is free before it names a price. Your Ethereum wallet shows the amount and you sign it: a signature for that exact amount to the desk, with no ETH needed. The desk then mints the name to your page and hands it to your Solana address, so you can point it at another page later.</p>
<p><b>If the mint fails</b> after you paid, the page says so and offers to try again; you are not charged twice. If someone else took the name in that moment, the page says your payment is owed back and shows the payment id.</p>
<p class="more"><button type="button" popovertarget="o-buy" popovertargetaction="hide">Close</button></p></div>
<div id="o-ctl" popover class="note"><h2>Controllers</h2>
<p>A controller is another key the owner lets mint, change and remove names under <span class="on-name"></span>. It cannot transfer <span class="on-name"></span> itself, and the owner can remove it at any time.</p>
<p>The name desk needs to be a controller to sell names: a buyer pays the desk, and the desk mints the name with its own key. The owner's key never goes near a server.</p>
<p>Adding or removing a controller is the owner's signature. Run it as a dry run first; nothing is signed until the second button opens the wallet.</p>
<p class="more"><button type="button" popovertarget="o-ctl" popovertargetaction="hide">Close</button></p></div>
<div id="o-rpc" popover class="note"><h2>Solana endpoint</h2>
<p>The address this page reads the name through and sends the mint to. The usual one is public and now and then refuses a call. If you have your own, paste it here; it is kept in this browser only and used after a reload. Empty means the usual one.</p>
<p class="more"><button type="button" popovertarget="o-rpc" popovertargetaction="hide">Close</button></p></div>
<div id="o-cost" popover class="note"><h2>Cost</h2>
<p>A new name pays a small deposit in SOL for the account that holds its record, and the network's fee. The slot itself is already paid for. The page reads the deposit.</p><p>Changing where a name points pays only the network's fee.</p>
<p class="more"><button type="button" popovertarget="o-cost" popovertargetaction="hide">Close</button></p></div>

<script src="/marketspace/ap-login.js?v=5a60ccd8e2"></script>
