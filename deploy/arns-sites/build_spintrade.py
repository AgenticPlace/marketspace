#!/usr/bin/env python3
"""build_spintrade.py: a landing page for SPINTRADE financial services, for spintrade.ar.io.

Writes deploy/arns-sites/spintrade/ with every file at the top level (the ar.io console's folder picker is given
plain file names): the page, the SPINTRADE mark, and the icons of the chains on the wheels.

The description comes from SPINTRADE's own site (~/BANKON/DEX/SPINTRADE/site) and its two readmes. The colours are
the Drawbridge's dark ground and terminal green (www/ap.css), deepened into jade and emerald, with the green of a
rising candle. The chain wheel is the one in contract.builder's "Choose a chain" dialog (~/contract.builder/src/main.ts
openChains, src/wallet.ts, src/skin.css), written again here without a build step, and there are two of them: a coin
dragged to the centre of either wheel is that side's choice, the two choices are the swapspace, and the paths a fill
can take between them are drawn under the wheels. The twelve chains and their market caps are contract.builder's
snapshot (public/vendor/chains.json).

The page's own files are all in the folder. Two things are read live and the page works without either: prices and
24-hour change from DefiLlama (coins.llama.fi), and headlines from rage.pythai.net. Both answer a browser on another
origin (checked 2026-12-09). The page quotes nothing, signs nothing and sends nothing; the wallet is only asked to
connect and to switch chain.

    python3 deploy/arns-sites/build_spintrade.py
"""
import json
import shutil
from pathlib import Path

HOME = Path.home()
OUT = Path(__file__).resolve().parent / "spintrade"
BUILDER = HOME / "contract.builder" / "public" / "vendor"
MARK = HOME / "BANKON" / "DEX" / "SPINTRADE" / "assets" / "spintrade256.webp"
WHEEL = 12
LIMIT = 107_520   # Turbo's free item size
BOARD = "https://deltaverse.pythai.net/chainmarketcap"

# DefiLlama's price id for each chain's native asset, by chain id (each one checked against the live API)
PRICE_ID = {1: "ethereum", 56: "binancecoin", 43114: "avalanche-2", 295: "hedera-hashgraph", 25: "crypto-com-chain",
            5000: "mantle", 196: "okb", 397: "near", 61: "ethereum-classic", 480: "ethereum",
            137: "polygon-ecosystem-token", 14: "flare-networks"}
EXTRA = [["BTC", "bitcoin"], ["SOL", "solana"]]   # on the tape only

CSS = """
:root{--bg:#050b09;--bg2:#08130f;--panel:rgba(80,200,120,.04);--ink:#e4f1ea;--dim:#8ea99c;--faint:#5d7a6d;
  --jade:#00a86b;--jade-deep:#0a5c44;--emerald:#50c878;--term:#00cc00;--term-hi:#39ff7a;--candle:#26a69a;--down:#ef5350;
  --line:rgba(80,200,120,.16);--line-hi:rgba(80,200,120,.42);
  --grad:linear-gradient(100deg,#0b6e4f 0%,#00a86b 28%,#50c878 52%,#26a69a 76%,#00cc00 100%);
  --serif:Georgia,'Times New Roman',serif;--sans:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
  --mono:ui-monospace,'SF Mono',Menlo,Consolas,monospace}
*{box-sizing:border-box}html,body{margin:0;padding:0}
body{background:
    radial-gradient(1100px 640px at 50% -14%,rgba(0,168,107,.17),transparent 62%),
    radial-gradient(700px 500px at 100% 38%,rgba(38,166,154,.07),transparent 70%),
    radial-gradient(700px 500px at 0% 70%,rgba(0,204,0,.045),transparent 70%),var(--bg);
  color:var(--ink);font-family:var(--sans);line-height:1.65;-webkit-font-smoothing:antialiased;min-height:100vh}
a{color:var(--emerald)}
::selection{background:rgba(0,168,107,.45)}
/* the tape */
.tape{position:sticky;top:0;z-index:20;display:flex;align-items:stretch;height:38px;font-family:var(--mono);font-size:12px;
  background:linear-gradient(180deg,rgba(5,11,9,.96),rgba(8,19,15,.92));border-bottom:1px solid var(--line);
  -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.tape::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:1px;background:var(--grad);opacity:.55}
.tape-tag{flex:none;display:flex;align-items:center;gap:7px;padding:0 13px;letter-spacing:.2em;font-size:10px;color:var(--bg);
  background:var(--grad);font-weight:700;text-decoration:none}
.tape-tag i{width:6px;height:6px;border-radius:50%;background:var(--bg);animation:beat 2s ease-in-out infinite}
.tape-view{flex:1;overflow:hidden;position:relative;-webkit-mask-image:linear-gradient(90deg,transparent,#000 28px,#000 calc(100% - 28px),transparent);
  mask-image:linear-gradient(90deg,transparent,#000 28px,#000 calc(100% - 28px),transparent)}
.tape-track{display:flex;align-items:center;height:100%;width:max-content;animation:roll var(--dur,80s) linear infinite}
.tape:hover .tape-track,.tape:focus-within .tape-track{animation-play-state:paused}
.tk{display:inline-flex;align-items:baseline;gap:7px;padding:0 16px;white-space:nowrap;color:var(--dim);text-decoration:none;
  border-right:1px solid var(--line);height:100%;align-items:center}
.tk:hover,.tk:focus-visible{background:rgba(80,200,120,.08);color:var(--ink);outline:none}
.tk b{color:var(--ink);font-weight:700;letter-spacing:.06em}
.tk .up{color:var(--candle)}.tk .dn{color:var(--down)}
.tk.news b{color:var(--term);font-size:9.5px;letter-spacing:.2em;border:1px solid rgba(0,204,0,.4);border-radius:3px;padding:1px 5px}
.tk.news span{color:var(--ink)}.tk.news small{color:var(--faint);font-size:10.5px}
@keyframes roll{to{transform:translateX(-50%)}}
@keyframes beat{50%{opacity:.25}}
.wrap{max-width:1040px;margin:0 auto;padding:58px 24px 80px}
.narrow{max-width:800px;margin-left:auto;margin-right:auto}
header{text-align:center;margin-bottom:50px}
header img{width:150px;height:150px;display:block;margin:0 auto 24px;border-radius:50%;
  box-shadow:0 0 0 1px var(--line-hi),0 0 0 7px rgba(0,168,107,.07),0 0 70px -8px rgba(0,168,107,.55)}
h1{font-family:var(--serif);font-size:clamp(38px,8vw,64px);font-weight:400;letter-spacing:.16em;margin:0;text-indent:.16em;
  background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.tag{font-family:var(--mono);font-size:11px;letter-spacing:.28em;text-transform:uppercase;color:var(--faint);margin-top:16px}
.candles{display:flex;justify-content:center;align-items:flex-end;gap:5px;height:34px;margin:26px auto 0}
.candles i{width:5px;border-radius:1px;background:linear-gradient(180deg,var(--emerald),var(--jade-deep));position:relative;height:var(--h)}
.candles i::before{content:"";position:absolute;left:2px;width:1px;top:calc(var(--w)*-1);bottom:calc(var(--w)*-.6);background:currentColor;color:var(--jade)}
.candles i.d{background:linear-gradient(180deg,#7a2f2d,var(--down));opacity:.75}.candles i.d::before{color:var(--down)}
.lede{font-family:var(--serif);font-size:clamp(19px,2.6vw,23px);line-height:1.62;margin:30px auto 0;max-width:660px}
.lede em{font-style:normal;color:var(--emerald)}
h2{font-family:var(--mono);font-size:11px;font-weight:600;letter-spacing:.24em;text-transform:uppercase;color:var(--jade);
  margin:62px 0 20px;padding-bottom:10px;border-bottom:1px solid transparent;border-image:linear-gradient(90deg,var(--line-hi),transparent) 1}
p{color:var(--dim);margin:0 0 18px}p strong{color:var(--ink);font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin-top:22px}
.card{border:1px solid var(--line);background:linear-gradient(160deg,rgba(80,200,120,.07),rgba(80,200,120,.015));border-radius:10px;padding:18px 18px 16px}
.card h3{font-family:var(--mono);font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--emerald);margin:0 0 8px;font-weight:600}
.card p{font-size:13.5px;margin:0;line-height:1.6}
.st{display:inline-block;margin-top:11px;font-family:var(--mono);font-size:10px;letter-spacing:.1em;text-transform:uppercase;
  color:var(--faint);border:1px solid var(--line);border-radius:999px;padding:3px 9px}
.fact{border-left:2px solid var(--jade);padding:4px 0 4px 20px;margin:26px 0}.fact b{color:var(--emerald);font-weight:600}
button{font:inherit;color:inherit}
.btn{font-family:var(--mono);font-size:11.5px;letter-spacing:.16em;text-transform:uppercase;cursor:pointer;padding:11px 20px;
  border-radius:999px;border:1px solid var(--jade-deep);background:rgba(0,168,107,.06);color:var(--emerald);transition:all .2s ease}
.btn:hover,.btn:focus-visible{background:rgba(0,168,107,.18);border-color:var(--emerald);outline:none}
.btn.go{background:var(--grad);color:#03110b;border-color:transparent;font-weight:700}
.btn.go:hover,.btn.go:focus-visible{filter:brightness(1.12)}
.btn[disabled]{opacity:.4;cursor:default}
select{font:inherit;font-size:13px;background:var(--bg2);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:8px 10px}
/* the two wheels and the swapspace between them */
.bar{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;align-items:center}
.who{font-family:var(--mono);font-size:12px;color:var(--dim);min-height:1.4em;margin:10px 0 0;text-align:center}
.deck{display:grid;grid-template-columns:minmax(0,1fr) 190px minmax(0,1fr);align-items:center;gap:8px;margin-top:30px}
.side{text-align:center;min-width:0}
.side h3{font-family:var(--mono);font-size:10.5px;letter-spacing:.3em;text-transform:uppercase;color:var(--faint);margin:0 0 22px;font-weight:600}
.stage{position:relative;width:min(360px,100%);aspect-ratio:1;margin:0 auto}
.stage::before{content:"";position:absolute;left:50%;top:-12px;margin-left:-8px;border:8px solid transparent;border-top:13px solid var(--emerald);z-index:3;
  filter:drop-shadow(0 0 6px rgba(80,200,120,.8))}
.wheel{position:absolute;inset:0;border-radius:50%;touch-action:none;cursor:grab;border:1px solid var(--line-hi);
  background:radial-gradient(circle,transparent 57%,rgba(0,168,107,.10) 58%,rgba(0,168,107,.03) 100%),
    radial-gradient(circle at 50% 30%,rgba(80,200,120,.10),transparent 60%);
  box-shadow:inset 0 0 40px rgba(0,0,0,.6),0 0 60px -20px rgba(0,168,107,.5)}
.wheel::before{content:"";position:absolute;inset:3px;border-radius:50%;pointer-events:none;transform:rotate(var(--rot,0rad));
  background:repeating-conic-gradient(from -.4deg,rgba(80,200,120,.55) 0 .8deg,transparent .8deg 6deg);
  -webkit-mask-image:radial-gradient(circle,transparent calc(71% - 7px),#000 calc(71% - 6px));mask-image:radial-gradient(circle,transparent calc(71% - 7px),#000 calc(71% - 6px));opacity:.5}
.wheel.held{cursor:grabbing}
.coin{position:absolute;width:15%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;border:1px solid var(--line-hi);
  background:radial-gradient(circle at 35% 28%,#17352a,#07110d 70%);display:grid;place-items:center;overflow:hidden;font-family:var(--mono);
  font-size:10px;font-weight:700;color:var(--emerald);cursor:grab;padding:0;touch-action:none;
  box-shadow:0 2px 8px rgba(0,0,0,.6);transition:border-color .2s ease,box-shadow .2s ease,opacity .2s ease}
.coin img{width:66%;height:66%;border-radius:50%;pointer-events:none}
.coin:focus-visible{outline:2px solid var(--term-hi);outline-offset:2px}
.coin.top{border-color:var(--emerald);box-shadow:0 0 20px rgba(80,200,120,.6)}
.coin.lifted{opacity:.3}
.coin.wallet::after{content:"";position:absolute;right:8%;top:8%;width:18%;height:18%;border-radius:50%;background:var(--term);box-shadow:0 0 6px var(--term)}
.hub{position:absolute;inset:25%;border-radius:50%;display:grid;place-content:center;justify-items:center;text-align:center;padding:8px;pointer-events:none;
  border:1px solid var(--line-hi);
  background:radial-gradient(circle at 34% 26%,rgba(120,230,170,.30),rgba(0,168,107,.16) 34%,rgba(10,92,68,.30) 62%,rgba(5,11,9,.9) 100%);
  box-shadow:inset 0 2px 14px rgba(160,255,205,.14),inset 0 -12px 26px rgba(0,0,0,.6),0 0 34px -8px rgba(0,168,107,.6);transition:box-shadow .2s ease,border-color .2s ease}
.hub img,.hub .sym{width:38px;height:38px;border-radius:50%;margin-bottom:5px}
.hub .sym{display:grid;place-items:center;font-family:var(--mono);font-size:11px;font-weight:700;color:var(--emerald);border:1px solid var(--line-hi)}
.hub b{font-size:13.5px;line-height:1.2;color:var(--ink);font-weight:600}
.hub span{font-family:var(--mono);font-size:11px;color:var(--emerald);margin-top:2px}
.hub small{font-family:var(--mono);font-size:9.5px;color:var(--faint)}
.dragging .hub{border-color:var(--term-hi);border-style:dashed;box-shadow:inset 0 0 26px rgba(57,255,122,.22),0 0 40px -6px rgba(57,255,122,.6)}
.hub.over{box-shadow:inset 0 0 40px rgba(57,255,122,.5),0 0 60px -4px rgba(57,255,122,.9)}
.ghost{position:fixed;z-index:50;width:60px;height:60px;margin:-30px 0 0 -30px;border-radius:50%;pointer-events:none;display:grid;place-items:center;
  background:radial-gradient(circle at 35% 28%,#1c4435,#07110d 70%);border:1px solid var(--term-hi);box-shadow:0 0 26px rgba(57,255,122,.7);
  font-family:var(--mono);font-size:11px;font-weight:700;color:var(--emerald)}
.ghost img{width:40px;height:40px;border-radius:50%}
.spin1{margin-top:20px}
.mid{text-align:center;padding:0 4px}
.mid .pair{font-family:var(--serif);font-size:21px;letter-spacing:.04em;color:var(--ink);line-height:1.3}
.mid .pair i{display:block;font-style:normal;color:var(--jade);font-size:17px;line-height:1.1}
.mid .rate{font-family:var(--mono);font-size:12px;color:var(--emerald);margin:12px 0 2px;min-height:2.6em;overflow-wrap:anywhere}
.mid .asof{font-family:var(--mono);font-size:9.5px;color:var(--faint);letter-spacing:.08em;min-height:1.4em}
.mid .trade{margin-top:12px;padding:10px 26px}
.flip{width:46px;height:46px;border-radius:50%;border:1px solid var(--line-hi);background:rgba(0,168,107,.08);color:var(--emerald);cursor:pointer;
  font-size:19px;line-height:1;margin:12px 0;transition:all .25s ease}
.flip:hover,.flip:focus-visible{background:rgba(0,168,107,.22);border-color:var(--emerald);transform:rotate(180deg);outline:none}
.notice{max-width:720px;margin:14px auto 18px;text-align:center;font-size:14px;color:var(--ink);border:1px solid rgba(239,83,80,.45);
  border-left:3px solid var(--down);border-radius:10px;padding:12px 18px;background:rgba(239,83,80,.07)}
.notice b{color:#ff8a80;font-family:var(--mono);font-size:12px;letter-spacing:.14em;text-transform:uppercase;display:block;margin-bottom:3px}
.msg{font-size:13.5px;min-height:1.6em;margin:16px 0 0;text-align:center}.msg.bad{color:var(--down)}.msg.ok{color:var(--candle)}
.small{font-size:12.5px;color:var(--faint);text-align:center}
/* the connection paths */
.paths{margin-top:34px;border:1px solid var(--line);border-radius:14px;padding:18px 18px 14px;
  background:linear-gradient(180deg,rgba(80,200,120,.05),rgba(80,200,120,.01))}
.paths h3{font-family:var(--mono);font-size:10.5px;letter-spacing:.3em;text-transform:uppercase;color:var(--jade);margin:0 0 4px;font-weight:600;text-align:center}
.paths .what{text-align:center;font-family:var(--serif);font-size:18px;color:var(--ink);margin:0 0 6px}
.paths svg{display:block;width:100%;height:auto}
.paths svg text{font-family:var(--mono);font-size:10.5px;fill:var(--dim)}
.paths svg text.end{font-size:12px;fill:var(--ink);font-weight:700}
.paths svg text.cap{font-size:9px;letter-spacing:.2em;fill:var(--faint)}
.flow{fill:none;stroke-width:1.6;stroke-linecap:round;stroke-dasharray:3 9;animation:flow 1.4s linear infinite}
.rail{fill:none;stroke-width:1;opacity:.28}
@keyframes flow{to{stroke-dashoffset:-12}}
.legs{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.legs li{font-size:12.5px;color:var(--dim);line-height:1.55;border-top:2px solid;padding-top:8px}
.legs li b{display:block;font-family:var(--mono);font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--ink);margin-bottom:2px}
.board{display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between;border:1px solid var(--line-hi);border-radius:12px;
  padding:18px 20px;background:linear-gradient(110deg,rgba(0,168,107,.14),rgba(38,166,154,.05))}
.board p{margin:0;flex:1 1 300px}
.board a.btn{text-decoration:none;white-space:nowrap}
footer{margin-top:70px;padding-top:22px;border-top:1px solid var(--line);text-align:center;font-family:var(--mono);font-size:11px;
  letter-spacing:.14em;color:var(--faint)}
footer a{color:var(--jade);text-decoration:none;margin:0 .5em;white-space:nowrap}footer a:hover{color:var(--emerald)}
@media (max-width:780px){.deck{grid-template-columns:1fr;gap:26px}.stage{width:min(340px,86vw)}.mid{order:0}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}.tape-view{overflow-x:auto}}
"""

BODY = """
<div class="tape" role="region" aria-label="Prices and news">
  <a class="tape-tag" href="__BOARD__" title="chainmarketcap, the full board"><i></i>LIVE</a>
  <div class="tape-view"><div class="tape-track" id="track"><span class="tk">reading prices and headlines&hellip;</span></div></div>
</div>
<div class="wrap">
  <header>
    <img src="spintrade.webp" alt="" width="150" height="150">
    <h1>SPINTRADE</h1>
    <div class="tag">financial services &middot; settlement &middot; allchains</div>
    <div class="candles" aria-hidden="true">__CANDLES__</div>
    <p class="lede">One <em>confirmed price</em>, satisfied from any venue: a pool, an exchange, a bridged route, or
    liquidity already held. Quoted in PAI, which is one dollar by definition.</p>
  </header>

  <h2 id="swapspace">Swapspace</h2>
  <div class="bar">
    <button id="connect" class="btn go" type="button">Connect wallet</button>
    <select id="wallets" aria-label="Which wallet" hidden></select>
    <button id="spin" class="btn" type="button">Spin both</button>
    <button id="use" class="btn" type="button" disabled>Wallet to the From chain</button>
  </div>
  <p class="who" id="who">No wallet connected. The wheels still turn.</p>
  <div class="deck" id="deck">
    <div class="side">
      <h3>From</h3>
      <div class="stage"><div class="wheel" id="wheelA" role="group" aria-label="From: the twelve largest EVM mainnets by market cap"></div>
        <div class="hub" id="hubA" aria-live="polite"></div></div>
      <button class="btn spin1" type="button" data-spin="0">Spin</button>
    </div>
    <div class="mid">
      <div class="pair" id="pair"></div>
      <button class="flip" id="flip" type="button" title="Swap the two sides" aria-label="Swap the two sides">&#8646;</button>
      <div class="rate" id="rate"></div>
      <div class="asof" id="asof"></div>
      <button class="btn go trade" id="trade" type="button">Trade</button>
    </div>
    <div class="side">
      <h3>To</h3>
      <div class="stage"><div class="wheel" id="wheelB" role="group" aria-label="To: the twelve largest EVM mainnets by market cap"></div>
        <div class="hub" id="hubB" aria-live="polite"></div></div>
      <button class="btn spin1" type="button" data-spin="1">Spin</button>
    </div>
  </div>
  <p class="msg" id="msg" role="status" aria-live="polite"></p>
  <p class="notice" id="notice" role="alert" hidden><b>Trades are not available.</b> <span id="noticeText"></span></p>
  <p class="small">Drag a coin to the centre of either wheel to set that side, or turn a wheel (drag the ring, roll it,
  press Spin) and the coin that stops under the marker is chosen. From the keyboard: Enter on a coin sets its own
  wheel, Shift&nbsp;+&nbsp;Enter sets the other.<br>
  The twelve largest EVM mainnets by market cap, as counted on __TAKEN__. Nothing is signed and nothing is sent.</p>

  <div class="paths" id="spinbridge">
    <h3>Spinbridge</h3>
    <p class="what" id="what"></p>
    <svg id="map" viewBox="0 0 760 250" role="img" aria-labelledby="what"></svg>
    <ol class="legs" id="legs"></ol>
    <p class="small" style="margin:14px 0 0">These are the paths a fill can take between the two points. The page draws
    them; it does not quote, sign or send, and Trade answers that trades are not available. The rate shown is the two market prices divided, before any fee.</p>
  </div>

  <div class="narrow">
  <h2>The whole board</h2>
  <div class="board">
    <p><strong>chainmarketcap</strong> ranks more than two thousand chains by market cap, with 1-hour, 24-hour and
    7-day change, RPC endpoints, and a button that adds a chain to your wallet.</p>
    <a class="btn go" href="__BOARD__">Open chainmarketcap</a>
  </div>

  <h2>What it does</h2>
  <p>A client asking for a price should not have to know where the fill comes from. SPINTRADE holds no opinion about
  the venue: it prices from several sources at once, takes the <strong>median</strong>, refuses to quote when too few
  of them agree, and then satisfies the trade wherever it is cheapest to do so.</p>
  <div class="fact"><p>A confident wrong number is worse than an honest <b>not enough agreement</b>. That rule is
  enforced in the code, not in the marketing.</p></div>

  <h2>Services</h2>
  <div class="grid">
    <div class="card"><h3>Settlement</h3><p>Pools of the constant-product kind and a fee-taking routing boundary, the
    same contracts at the same address on every EVM chain, with prices agreed by median across sources.</p></div>
    <div class="card"><h3>Bridge routes</h3><p>Routes between chains, found live and signed by your own wallet.
    SPINTRADE holds no client keys. Each hop carries its own small fee, paid on that hop's chain.</p></div>
    <div class="card"><h3>Checkout</h3><p>Pay with a stablecoin over x402, or send crypto directly, and receive
    permanent storage on Arweave with a receipt on chain.</p></div>
  </div>

  <h2>The legs</h2>
  <p>Where the machine differs, the leg is built for that machine rather than pretending it is the EVM.</p>
  <div class="grid">
    <div class="card"><h3>EVM</h3><p>A cross-chain lockbox holds value while the mint side issues against it.</p>
      <span class="st">Base &middot; BSC &middot; Zilliqa</span></div>
    <div class="card"><h3>Algorand</h3><p>The peg controller and its oracles: time, direction, and price read from
    live pool reserves rather than taken on trust.</p><span class="st">peg &middot; oracles</span></div>
    <div class="card"><h3>Stacks</h3><p>Clarity, settling in Bitcoin. One unit is one satoshi, backed one-for-one and
    redeemable on demand.</p><span class="st">in development</span></div>
  </div>

  <h2>Permanence</h2>
  <p>Every file this page is made of sits in one permanent folder on Arweave, served through the ar.io gateways, so
  it does not depend on any one machine staying paid for. Two things are read live and the page works without
  either: prices from DefiLlama, and headlines from rage.pythai.net. Beyond those it reaches only for your own
  wallet, when you ask.</p>
  </div>

  <footer>ar://spintrade<br><br>
    <a href="__BOARD__">chainmarketcap</a><a href="https://bankon.ar.io/">BANKON</a><a href="https://overlord.ar.io/">OVERLORD</a><a href="https://agenticplace.pythai.net/">AgenticPlace</a>
  </footer>
</div>
"""

JS = r"""
(function () {
  'use strict';
  var CHAINS = __CHAINS__, EXTRA = __EXTRA__, BOARD = '__BOARD__';
  var LLAMA = 'https://coins.llama.fi', NEWS = 'https://rage.pythai.net/wp-json/wp/v2/posts?per_page=8&_fields=title,link,date';
  var $ = function (id) { return document.getElementById(id); };
  var N = CHAINS.length, STEP = 2 * Math.PI / N;
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var found = [], session = null;   // session: { provider, account, chainId }
  var price = {}, change = {}, asof = 0, news = [];
  var wheels = [];

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function svg(tag, attrs, text) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
  function short(a) { return a.slice(0, 6) + '…' + a.slice(-4); }
  function say(text, cls) { var m = $('msg'); m.textContent = text || ''; m.className = 'msg' + (cls ? ' ' + cls : ''); }
  function nameOf(id) { for (var i = 0; i < N; i++) if (CHAINS[i].id === id) return CHAINS[i].name; return 'chain ' + id; }
  function brief(c) { return c.name.replace(/ (Mainnet|C-Chain|Protocol)$/, '').replace(' Smart Chain', ' Chain'); }
  function num(n) {   // a price or a rate, to about five figures
    if (!isFinite(n)) return '';
    if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
    if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return n.toPrecision(4).replace(/0+$/, '').replace(/\.$/, '');
  }
  function face(c, big) {   // the chain's picture, or its symbol where the snapshot has none
    if (c.ico) { var im = el('img'); im.src = 'c' + c.id + '.png'; im.alt = ''; im.draggable = false; return im; }
    return el('span', big ? 'sym' : '', c.sym.slice(0, 4));
  }

  // one wheel: coin i sits at angle i*STEP + rot, measured from the marker at the top
  function makeWheel(side, wheel, hub, start) {
    var rot = -start * STEP, vel = 0, raf = 0, coins = [], top = -1, chosen = start;
    var w = { side: side, hub: hub };

    function draw() {
      var best = 0, bestD = 9;
      for (var i = 0; i < N; i++) {
        var a = i * STEP + rot - Math.PI / 2;
        coins[i].style.left = (50 + 41 * Math.cos(a)).toFixed(2) + '%';
        coins[i].style.top = (50 + 41 * Math.sin(a)).toFixed(2) + '%';
        var d = Math.abs(Math.atan2(Math.sin(i * STEP + rot), Math.cos(i * STEP + rot)));
        if (d < bestD) { bestD = d; best = i; }
      }
      wheel.style.setProperty('--rot', rot.toFixed(4) + 'rad');
      if (best !== top) { top = best; for (var j = 0; j < N; j++) coins[j].classList.toggle('top', j === top); }
    }
    function glide(t, then) {   // ease round to angle t by the short way
      cancelAnimationFrame(raf); vel = 0;
      if (calm) { rot = t; draw(); if (then) then(); return; }
      (function ease() { var d = Math.atan2(Math.sin(t - rot), Math.cos(t - rot));
        if (Math.abs(d) < 0.002) { rot += d; draw(); raf = 0; if (then) then(); return; }
        rot += d * 0.2; draw(); raf = requestAnimationFrame(ease); })();
    }
    function run() {   // coast, then come to rest with a coin exactly under the marker, and choose it
      cancelAnimationFrame(raf);
      (function tick() { rot += vel; vel *= 0.965; draw();
        if (Math.abs(vel) < 0.004) { var i = top; glide(-i * STEP, function () { choose(i); }); return; }
        raf = requestAnimationFrame(tick); })();
    }
    function choose(i) { if (chosen !== i) { chosen = i; } showHub(); changed(); }
    function showHub() {
      var c = CHAINS[chosen], p = price[c.px];
      hub.textContent = '';
      hub.appendChild(face(c, true)); hub.appendChild(el('b', '', brief(c)));
      hub.appendChild(el('span', '', p ? c.sym + ' $' + num(p) : c.sym));
      hub.appendChild(el('small', '', 'chain ' + c.id));
    }
    w.place = function (i) { chosen = i; showHub(); changed(); glide(-i * STEP); };
    w.spin = function () {
      if (calm) { w.place(Math.floor(Math.random() * N)); return; }
      vel = (0.22 + Math.random() * 0.22) * (Math.random() < 0.5 ? -1 : 1); run();
    };
    w.chosen = function () { return chosen; };
    w.refresh = showHub;
    w.mark = function (chainId) { for (var i = 0; i < N; i++) coins[i].classList.toggle('wallet', CHAINS[i].id === chainId); };
    w.inHub = function (x, y) { var r = hub.getBoundingClientRect(), dx = x - r.left - r.width / 2, dy = y - r.top - r.height / 2;
      return dx * dx + dy * dy < Math.pow(r.width * 0.62, 2); };

    CHAINS.forEach(function (c, i) {
      var b = el('button', 'coin'); b.type = 'button'; b.title = c.name + ' · chain ' + c.id + ' · drag to a centre';
      b.setAttribute('aria-label', c.name + ', ' + c.sym); b.appendChild(face(c));
      b.addEventListener('pointerdown', function (e) { if (e.button) return; e.stopPropagation(); lift(e, w, i, b); });
      b.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault();
        (e.shiftKey ? wheels[1 - side] : w).place(i);
      });
      wheel.appendChild(b); coins.push(b);
    });

    // turning the ring: the angle of the pointer about the centre
    var held = false, moved = false, lastA = 0, lastT = 0;
    function angle(e) { var r = wheel.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); }
    wheel.addEventListener('pointerdown', function (e) { if (e.button) return; held = true; moved = false; lastA = angle(e); lastT = e.timeStamp;
      vel = 0; cancelAnimationFrame(raf); wheel.classList.add('held'); });
    window.addEventListener('pointermove', function (e) {
      if (!held) return;
      var a = angle(e), d = Math.atan2(Math.sin(a - lastA), Math.cos(a - lastA));
      if (Math.abs(d) > 0.01) moved = true;
      rot += d; vel = d / Math.max(1, (e.timeStamp - lastT) / 16); lastA = a; lastT = e.timeStamp; draw();
    });
    function release() {
      if (!held) return; held = false; wheel.classList.remove('held');
      if (!moved) { glide(-chosen * STEP); return; }
      if (calm || Math.abs(vel) < 0.01) { vel = 0; var i = top; glide(-i * STEP, function () { choose(i); }); }
      else { vel = Math.max(-0.5, Math.min(0.5, vel)); run(); }
    }
    window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);
    wheel.addEventListener('wheel', function (e) { e.preventDefault(); w.place((chosen + (e.deltaY > 0 ? 1 : N - 1)) % N); }, { passive: false });
    wheel.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); w.place((chosen + 1) % N); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); w.place((chosen + N - 1) % N); }
    });
    draw(); showHub();
    return w;
  }

  // lifting a coin: it follows the pointer, and let go over a centre it becomes that side's choice
  function lift(e, from, i, btn) {
    var x0 = e.clientX, y0 = e.clientY, ghost = null, id = e.pointerId;
    function over(x, y) { for (var k = 0; k < 2; k++) if (wheels[k].inHub(x, y)) return wheels[k]; return null; }
    function move(ev) {
      if (ev.pointerId !== id) return;
      if (!ghost) {
        if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 7) return;
        ghost = el('div', 'ghost'); ghost.appendChild(face(CHAINS[i])); document.body.appendChild(ghost);
        btn.classList.add('lifted'); $('deck').classList.add('dragging');
      }
      ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
      var o = over(ev.clientX, ev.clientY);
      for (var k = 0; k < 2; k++) wheels[k].hub.classList.toggle('over', wheels[k] === o);
    }
    function up(ev) {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (!ghost) { if (ev.type === 'pointerup') from.place(i); return; }   // a plain press: this wheel's choice
      ghost.remove(); btn.classList.remove('lifted'); $('deck').classList.remove('dragging');
      for (var k = 0; k < 2; k++) wheels[k].hub.classList.remove('over');
      var o = ev.type === 'pointerup' ? over(ev.clientX, ev.clientY) : null;
      if (o) { o.place(i); say(brief(CHAINS[i]) + ' set as ' + (o.side ? 'To' : 'From') + '.', 'ok'); }
      else say('Let go over the centre of a wheel to set that side.');
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }

  // the swapspace: the two choices, the rate between them, and the paths drawn
  var PATHS = { cross: [
      ['Bridged route', 'var(--emerald)', ['{a} → PAI', 'bridge hop', 'PAI → {b}'],
        'Sold into PAI in a pool on {A}, carried across, and bought out of a pool on {B}. Each hop takes its own small fee on its own chain.'],
      ['Exchange', 'var(--candle)', ['deposit', 'order book', 'withdrawal'],
        'Filled on an exchange that takes {a} in on {A} and pays {b} out on {B}.'],
      ['Held liquidity', 'var(--term)', ['{a} paid in', '{b} paid out'],
        '{b} already held on {B} is paid out against {a} received on {A}. Nothing crosses at the moment of the fill.']],
    same: [
      ['Pool', 'var(--emerald)', ['constant-product pool'], 'Swapped in a pool on {A}, priced against PAI.'],
      ['Exchange', 'var(--candle)', ['order book'], 'Filled on an exchange and settled back on {A}.'],
      ['Held liquidity', 'var(--term)', ['inventory'], 'Paid from {b} already held on {A}.']] };
  function changed() {
    if (wheels.length < 2) return;
    var A = CHAINS[wheels[0].chosen()], B = CHAINS[wheels[1].chosen()], pa = price[A.px], pb = price[B.px];
    var pair = $('pair'); pair.textContent = ''; pair.appendChild(document.createTextNode(A.sym)); pair.appendChild(el('i', '', '↓'));
    pair.appendChild(document.createTextNode(B.sym));
    var same = A.id === B.id;
    $('rate').textContent = same ? 'The same point on both sides.' : pa && pb ? '1 ' + A.sym + ' ≈ ' + num(pa / pb) + ' ' + B.sym : 'No price read yet.';
    $('asof').textContent = !same && pa && pb && asof ? 'market prices, ' + new Date(asof).toISOString().slice(11, 16) + ' UTC' : '';
    $('what').textContent = same ? 'Choose two different points to see the paths between them.'
      : A.sym + ' on ' + brief(A) + ' to ' + B.sym + ' on ' + brief(B);
    drawMap(A, B, same);
    $('notice').hidden = true;   // a new pair: the last refusal no longer describes it
    paint();
  }
  function fill(s, A, B) { return s.replace(/\{A\}/g, brief(A)).replace(/\{B\}/g, brief(B)).replace(/\{a\}/g, A.sym).replace(/\{b\}/g, B.sym); }
  function drawMap(A, B, same) {
    var map = $('map'), legs = $('legs'); map.textContent = ''; legs.textContent = '';
    var x1 = 96, x2 = 664, y = 125;
    function end(x, c, cap) {
      map.appendChild(svg('circle', { cx: x, cy: y, r: 31, fill: 'rgba(0,168,107,.14)', stroke: 'rgba(80,200,120,.6)' }));
      if (c.ico) map.appendChild(svg('image', { href: 'c' + c.id + '.png', x: x - 19, y: y - 19, width: 38, height: 38, 'clip-path': 'circle(19px)' }));
      else map.appendChild(svg('text', { x: x, y: y + 4, 'text-anchor': 'middle', 'class': 'end' }, c.sym.slice(0, 4)));
      map.appendChild(svg('text', { x: x, y: y + 52, 'text-anchor': 'middle', 'class': 'end' }, c.sym));
      map.appendChild(svg('text', { x: x, y: y + 67, 'text-anchor': 'middle' }, brief(c)));
      map.appendChild(svg('text', { x: x, y: y - 44, 'text-anchor': 'middle', 'class': 'cap' }, cap));
    }
    if (!same) {
      var set = A.chain === B.chain ? PATHS.same : PATHS.cross, bend = [-98, 0, 98];
      set.forEach(function (p, k) {
        var d = 'M' + (x1 + 31) + ' ' + y + ' C ' + (x1 + 150) + ' ' + (y + bend[k]) + ', ' + (x2 - 150) + ' ' + (y + bend[k]) + ', ' + (x2 - 31) + ' ' + y;
        var rail = svg('path', { d: d, 'class': 'rail', stroke: p[1] }), flow = svg('path', { d: d, 'class': 'flow', stroke: p[1] });
        flow.style.animationDelay = (-k * 0.45) + 's';
        map.appendChild(rail); map.appendChild(flow);
        var stops = p[2], len = rail.getTotalLength ? rail.getTotalLength() : 0;
        stops.forEach(function (label, j) {
          var t = (j + 1) / (stops.length + 1), pt = len ? rail.getPointAtLength(len * (0.1 + t * 0.8)) : { x: x1 + (x2 - x1) * t, y: y + bend[k] * 0.75 };
          map.appendChild(svg('circle', { cx: pt.x, cy: pt.y, r: 4.5, fill: '#050b09', stroke: p[1], 'stroke-width': 1.6 }));
          var up = k === 0 || (k === 1 && j % 2 === 0);
          map.appendChild(svg('text', { x: pt.x, y: pt.y + (up ? -10 : 18), 'text-anchor': 'middle' }, fill(label, A, B)));
        });
        var li = el('li'); li.style.borderColor = p[1]; li.appendChild(el('b', '', p[0])); li.appendChild(document.createTextNode(fill(p[3], A, B))); legs.appendChild(li);
      });
    }
    end(x1, A, 'FROM'); end(x2, B, 'TO');
  }

  // the tape: prices and 24-hour change from DefiLlama, headlines from rage.pythai.net
  function tape() {
    var track = $('track'), items = [];
    var seen = {}, rows = EXTRA.map(function (x) { return { sym: x[0], px: x[1] }; }).concat(CHAINS);
    rows.forEach(function (r) {
      if (seen[r.px] || !price[r.px]) return; seen[r.px] = 1;
      var a = el('a', 'tk'); a.href = BOARD; a.title = 'Open chainmarketcap';
      a.appendChild(el('b', '', r.px === 'ethereum' ? 'ETH' : r.sym)); a.appendChild(el('span', '', '$' + num(price[r.px])));
      var c = change[r.px];
      if (typeof c === 'number') a.appendChild(el('span', c >= 0 ? 'up' : 'dn', (c >= 0 ? '▲ +' : '▼ ') + c.toFixed(1) + '%'));
      items.push(a);
    });
    if (!items.length) { var none = el('a', 'tk', 'Live prices could not be read just now. The full board is at chainmarketcap.'); none.href = BOARD; items.push(none); }
    var mixed = [], per = news.length ? Math.max(2, Math.ceil(items.length / news.length)) : 0, at = 0;   // a headline after every few prices
    news.forEach(function (n) {
      var a = el('a', 'tk news'); a.href = n.link; a.appendChild(el('b', '', 'NEWS')); a.appendChild(el('span', '', n.title)); a.appendChild(el('small', '', n.date));
      mixed = mixed.concat(items.slice(at, at + per)); at += per; mixed.push(a);
    });
    items = mixed.concat(items.slice(at));
    track.textContent = '';
    items.forEach(function (a) { track.appendChild(a); });
    if (!calm) items.forEach(function (a) { var c = a.cloneNode(true); c.setAttribute('aria-hidden', 'true'); c.tabIndex = -1; track.appendChild(c); });
    track.style.setProperty('--dur', Math.max(40, items.length * 5) + 's');
  }
  function get(url) { return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function readPrices() {
    var ids = {}; EXTRA.forEach(function (x) { ids[x[1]] = 1; }); CHAINS.forEach(function (c) { ids[c.px] = 1; });
    var q = Object.keys(ids).map(function (i) { return 'coingecko:' + i; }).join(',');
    return get(LLAMA + '/prices/current/' + q).then(function (d) {
      for (var k in d.coins) { var v = d.coins[k]; if (v && typeof v.price === 'number' && v.price > 0) price[k.slice(10)] = v.price; }
      asof = Date.now();
      return get(LLAMA + '/percentage/' + q + '?period=24h').then(function (p) {
        for (var k in p.coins) if (typeof p.coins[k] === 'number') change[k.slice(10)] = p.coins[k];
      }).catch(function () {});
    }).catch(function () {}).then(function () { tape(); wheels.forEach(function (w) { w.refresh(); }); changed(); });
  }
  function readNews() {
    return get(NEWS).then(function (posts) {
      var out = [];
      (Array.isArray(posts) ? posts : []).forEach(function (p) {
        var link = String(p && p.link || ''), raw = String(p && p.title && p.title.rendered || '');
        if (link.indexOf('https://rage.pythai.net/') !== 0 || !raw) return;
        var title = new DOMParser().parseFromString(raw, 'text/html').documentElement.textContent.trim().slice(0, 120);
        if (title) out.push({ link: link, title: title, date: String(p.date || '').slice(0, 10) });
      });
      news = out; tape();
    }).catch(function () {});
  }

  // wallets: EIP-6963 first, then window.ethereum
  window.addEventListener('eip6963:announceProvider', function (e) {
    var d = e.detail; if (!d || !d.info || !d.provider) return;
    for (var i = 0; i < found.length; i++) if (found[i].uuid === d.info.uuid) return;
    found.push({ uuid: d.info.uuid, name: String(d.info.name), provider: d.provider }); list();
  });
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  function wallets() { return found.length ? found : (window.ethereum ? [{ uuid: 'legacy', name: 'Browser wallet', provider: window.ethereum }] : []); }
  function list() {
    var w = wallets(), sel = $('wallets'); sel.textContent = '';
    w.forEach(function (x, i) { var o = el('option', '', x.name); o.value = i; sel.appendChild(o); });
    sel.hidden = w.length < 2 || !!session;
  }
  function paint() {
    if (wheels.length < 2) return;
    var from = CHAINS[wheels[0].chosen()];
    $('connect').textContent = session ? 'Forget wallet' : 'Connect wallet';
    $('who').textContent = session ? short(session.account) + ' on ' + nameOf(session.chainId) : 'No wallet connected. The wheels still turn.';
    $('use').disabled = !session || session.chainId === from.id;
    $('use').textContent = 'Wallet to ' + brief(from);
    wheels.forEach(function (w) { w.mark(session ? session.chainId : -1); });
    $('wallets').hidden = wallets().length < 2 || !!session;
  }
  $('connect').addEventListener('click', function () {
    if (session) { session = null; say('Wallet forgotten by this page. To revoke access fully, disconnect the site in the wallet.'); paint(); return; }
    var w = wallets(); if (!w.length) { say('No EVM wallet was found in this browser.', 'bad'); return; }
    var p = w[Number($('wallets').value) || 0].provider;
    p.request({ method: 'eth_requestAccounts' }).then(function (accs) {
      if (!accs || !accs.length) throw new Error('the wallet returned no account');
      return p.request({ method: 'eth_chainId' }).then(function (id) {
        session = { provider: p, account: accs[0], chainId: Number(BigInt(id)) };
        if (p.on) {
          p.on('chainChanged', function (c) { if (session && session.provider === p) { session.chainId = Number(BigInt(c)); paint(); } });
          p.on('accountsChanged', function (a) { if (session && session.provider === p) { if (a.length) session.account = a[0]; else session = null; paint(); } });
        }
        say('Connected. The green dot marks the chain your wallet is on.', 'ok'); paint();
      });
    }).catch(function (e) { say(/reject|denied|4001/i.test(String(e && (e.code || e.message))) ? 'You closed the wallet. Nothing changed.' : 'The wallet did not connect: ' + (e && e.message || e), 'bad'); });
  });
  $('use').addEventListener('click', function () {
    if (!session) return;
    var c = CHAINS[wheels[0].chosen()], p = session.provider, hex = '0x' + c.id.toString(16);
    say('Asking the wallet for ' + c.name + '…');
    p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }).catch(function (e) {
      if (e && e.code !== 4902 && e.code !== -32603) throw e;   // unknown to the wallet: offer to add it
      return p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: c.name,
        nativeCurrency: { name: c.cur, symbol: c.sym, decimals: c.dec }, rpcUrls: c.rpc, blockExplorerUrls: c.exp ? [c.exp] : [] }] });
    }).then(function () { return p.request({ method: 'eth_chainId' }); }).then(function (id) {
      session.chainId = Number(BigInt(id)); paint();
      say(session.chainId === c.id ? 'Your wallet is on ' + c.name + '.' : 'The wallet stayed on ' + nameOf(session.chainId) + '.', session.chainId === c.id ? 'ok' : 'bad');
    }).catch(function (e) { say(e && e.code === 4001 ? 'You closed the wallet. Nothing changed.' : 'The wallet did not switch: ' + (e && e.message || e), 'bad'); });
  });

  CHAINS.forEach(function (c) { c.chain = c.id; });
  wheels.push(makeWheel(0, $('wheelA'), $('hubA'), 0));
  wheels.push(makeWheel(1, $('wheelB'), $('hubB'), __START_B__));
  $('spin').addEventListener('click', function () { wheels[0].spin(); wheels[1].spin(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-spin]'), function (b) {
    b.addEventListener('click', function () { wheels[Number(b.getAttribute('data-spin'))].spin(); });
  });
  $('trade').addEventListener('click', function () {   // an attempted trade: say plainly that there is none to be had
    var A = CHAINS[wheels[0].chosen()], B = CHAINS[wheels[1].chosen()];
    $('noticeText').textContent = (A.id === B.id ? '' : A.sym + ' on ' + brief(A) + ' to ' + B.sym + ' on ' + brief(B) + ' was not traded. ')
      + 'Trading is not open on SPINTRADE yet. Nothing was quoted, signed or sent, and your wallet was not asked for anything.';
    $('notice').hidden = false; say('');
    $('notice').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  });
  $('flip').addEventListener('click', function () { var a = wheels[0].chosen(), b = wheels[1].chosen(); wheels[0].place(b); wheels[1].place(a); });
  list(); changed(); tape();
  readPrices(); readNews();
  setInterval(readPrices, 90000);
})();
"""

# the row of candles under the title: fixed heights, decoration only
CANDLES = [(12, 4, 0), (18, 5, 0), (10, 6, 1), (22, 4, 0), (15, 7, 1), (26, 5, 0), (20, 3, 0), (13, 6, 1), (24, 5, 0),
           (30, 4, 0), (19, 6, 1), (27, 5, 0), (33, 4, 0)]


def main():
    data = json.loads((BUILDER / "chains.json").read_text())
    top = [c for c in data["chains"] if not c["test"] and c["cap"] > 0][:WHEEL]
    if len(top) != WHEEL:
        raise SystemExit(f"expected {WHEEL} ranked chains, found {len(top)}")
    missing = [c["id"] for c in top if c["id"] not in PRICE_ID]
    if missing:
        raise SystemExit(f"no price id for chain(s) {missing}: the snapshot's top {WHEEL} changed, add them to PRICE_ID")
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    shutil.copyfile(MARK, OUT / "spintrade.webp")
    chains, seen = [], set()
    for c in top:
        icon = BUILDER / "icons" / f"{c['id']}.png"
        has = bool(c.get("ico")) and icon.exists()
        if has and icon.read_bytes() in seen:   # the snapshot gives some chains another chain's picture: show the symbol
            has = False
        if has:
            seen.add(icon.read_bytes())
            shutil.copyfile(icon, OUT / f"c{c['id']}.png")
        chains.append({"id": c["id"], "name": c["name"], "sym": c["sym"], "cur": c["cur"], "dec": c["dec"],
                       "px": PRICE_ID[c["id"]], "rpc": c["rpc"][:3], "exp": c.get("exp", ""), "ico": 1 if has else 0})
    start_b = next((n for n, c in enumerate(chains) if c["id"] == 295), 1)   # the To wheel opens on Hedera
    candles = "".join(f'<i{" class=d" if d else ""} style="--h:{h}px;--w:{w}px"></i>' for h, w, d in CANDLES)
    title = "SPINTRADE: financial services, settlement across allchains"
    about = ("SPINTRADE: one confirmed price, satisfied from any venue, across allchains. Two wheels, a swapspace "
             "between any two points, and the paths a fill can take.")
    body = (BODY.replace("__TAKEN__", data.get("taken", "an earlier date")).replace("__BOARD__", BOARD)
            .replace("__CANDLES__", candles))
    js = (JS.replace("__CHAINS__", json.dumps(chains, separators=(",", ":")))
          .replace("__EXTRA__", json.dumps(EXTRA, separators=(",", ":"))).replace("__BOARD__", BOARD)
          .replace("__START_B__", str(start_b)))
    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<meta name="description" content="{about}">
<meta name="theme-color" content="#050b09">
<link rel="icon" type="image/webp" href="spintrade.webp">
<link rel="canonical" href="https://spintrade.ar.io/">
<meta property="og:type" content="website">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{about}">
<meta property="og:url" content="https://spintrade.ar.io/">
<style>{CSS}</style>
</head>
<body>{body}
<script>{js}</script>
</body>
</html>
"""
    (OUT / "index.html").write_text(html)
    total = 0
    for p in sorted(OUT.iterdir()):
        size = p.stat().st_size
        total += size
        print(f"{size:>8}  {p.name}{'   OVER THE FREE LIMIT' if size > LIMIT else ''}")
    print(f"{total:>8}  total, in {OUT}")


if __name__ == "__main__":
    main()
