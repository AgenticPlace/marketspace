<?php http_response_code(404); __halt_compiler(); ?>
<header class="top"><div class="wrap">
  <h1>OVERLORD television</h1>
  <p class="sub">Channel 1 is OVERLORD. Channel 2 is off the air. Press power, or tap the screen, to play. Turn the knobs: drag them, scroll on them, or use the arrow keys.</p>
  <p><a class="cta alt" href="/overlord/?tool=launch">Launch on mainnet</a> <a class="cta alt" href="/overlord/?tool=mindx">mindx.eth subname minter</a></p>
</div></header>
<main class="wrap">
<style>
.tv-bar{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;justify-content:center;margin:1rem 0 0}
.tv-bar [role=radiogroup]{display:inline-flex;border-radius:999px;padding:3px;background:rgba(127,127,127,.18)}
.tv-bar [role=radio],.tv-bar .tv-full{border:0;background:transparent;color:inherit;font:600 .85rem/1 system-ui,sans-serif;padding:.5rem .8rem;border-radius:999px;cursor:pointer}
.tv-bar [role=radio][aria-checked=true]{background:#2b2b2b;color:#fff}
.tv-bar .tv-full{background:rgba(127,127,127,.18)}
.tv-bar button:focus-visible{outline:2px solid #5dff7a;outline-offset:2px}
.tv-room{container-type:inline-size;margin:0 auto;padding:3.4em 0 2.2em;width:100%;max-width:1800px}
.tv-room[data-view=mobile]{max-width:390px}.tv-room[data-view=tablet]{max-width:820px}.tv-room[data-view=laptop]{max-width:1180px}.tv-room[data-view=tv]{max-width:1800px}
.tv-room[data-view=auto]{max-width:1100px}
@media (min-width:1700px){.tv-room[data-view=auto]{max-width:1500px}}
.tv{--wood:#5a3419;position:relative;margin:0 auto;font-size:clamp(9px,1.62cqw,30px);display:flex;gap:1.4em;padding:1.4em;border-radius:1.4em;
  background:repeating-linear-gradient(91deg,rgba(0,0,0,.10) 0 2px,transparent 2px 7px,rgba(255,220,170,.04) 7px 9px,transparent 9px 15px),
  repeating-linear-gradient(89.3deg,rgba(0,0,0,.07) 0 1px,transparent 1px 23px),linear-gradient(180deg,#7a4a26 0%,var(--wood) 45%,#3f230f 100%);
  box-shadow:inset 0 2px 0 rgba(255,230,190,.25),inset 0 -3px 0 rgba(0,0,0,.45),0 1.5em 3em -1em rgba(0,0,0,.75),0 2px 0 #2a1709;user-select:none;-webkit-user-select:none}
.tv::before,.tv::after{content:"";position:absolute;bottom:100%;left:50%;width:.2em;height:3.2em;background:linear-gradient(#e8e8e8,#8a8a8a);border-radius:2px;transform-origin:bottom center}
.tv::before{transform:translateX(-50%) rotate(-28deg)}.tv::after{transform:translateX(-50%) rotate(31deg)}
.tv-ears{position:absolute;bottom:100%;left:50%;width:2.8em;height:.9em;transform:translateX(-50%);border-radius:1.4em 1.4em 0 0;background:linear-gradient(#3b3b3b,#151515)}
.tv-feet{position:absolute;top:100%;left:0;right:0;display:flex;justify-content:space-between;padding:0 9%}
.tv-feet i{width:1.9em;height:.75em;background:linear-gradient(#222,#000);border-radius:0 0 .4em .4em}
.tv-bezel{flex:1 1 auto;min-width:0;padding:1em;border-radius:1.1em;background:linear-gradient(160deg,#2c2c2c,#121212 60%,#1d1d1d);box-shadow:inset 0 1px 0 #555,inset 0 -1px 0 #000,0 0 0 2px #1a0e05}
.tv-screen{position:relative;aspect-ratio:4/3;border-radius:16% / 14%;overflow:hidden;background:#0b0d0c;box-shadow:inset 0 0 2.5em .6em rgba(0,0,0,.9),0 0 0 3px #050505;cursor:pointer}
.tv-pic{position:absolute;inset:0;transform-origin:center;opacity:0}
.tv-pic video,.tv-pic canvas{position:absolute;inset:0;width:100%;height:100%;display:block;background:#000}
.tv-pic video{object-fit:contain;filter:saturate(1.18) contrast(1.06) brightness(1.04) blur(.25px)}
.tv-glass{position:absolute;inset:0;pointer-events:none;border-radius:inherit;
  background:repeating-linear-gradient(180deg,rgba(0,0,0,.22) 0 1px,transparent 1px 3px),radial-gradient(ellipse at 50% 50%,transparent 55%,rgba(0,0,0,.55) 100%)}
.tv-glass::after{content:"";position:absolute;inset:0;border-radius:inherit;background:radial-gradient(ellipse 60% 38% at 28% 18%,rgba(255,255,255,.13),transparent 70%),linear-gradient(200deg,rgba(255,255,255,.05),transparent 40%)}
.tv-hint{position:absolute;inset:0;display:grid;place-items:center;font:700 1.5em/1 ui-monospace,"Courier New",monospace;letter-spacing:.2em;color:rgba(200,200,200,.28);pointer-events:none;transition:opacity .3s}
.tv.is-on .tv-hint{opacity:0}
.tv-osd{position:absolute;font:700 2em/1 ui-monospace,"Courier New",monospace;color:#5dff7a;text-shadow:0 0 .3em rgba(93,255,122,.8),.1em .1em 0 rgba(0,0,0,.6);letter-spacing:.08em;pointer-events:none;opacity:0;transition:opacity .25s}
.tv-osd.on{opacity:1}
#tv-osd-ch{top:9%;right:10%}#tv-osd-vol{bottom:10%;left:10%;right:10%;font-size:1.5em}#tv-osd-msg{top:46%;left:0;right:0;text-align:center}
.tv.is-on .tv-pic{opacity:1;animation:tv-on .55s cubic-bezier(.2,.8,.2,1) both,tv-flicker 6s infinite 1s}
.tv.is-off .tv-pic{animation:tv-off .45s ease-in both}
@keyframes tv-on{0%{transform:scale(1,.004);filter:brightness(6)}35%{transform:scale(1,.004);filter:brightness(6)}60%{transform:scale(1,1.04);filter:brightness(2)}100%{transform:none;filter:none}}
@keyframes tv-off{0%{opacity:1;transform:none;filter:brightness(1)}55%{opacity:1;transform:scale(1,.004);filter:brightness(5)}85%{opacity:1;transform:scale(.004,.004);filter:brightness(8)}100%{opacity:0;transform:scale(0,0)}}
@keyframes tv-flicker{0%,100%{opacity:1}48%{opacity:.985}50%{opacity:.96}52%{opacity:.99}}
.tv-panel{flex:0 0 9.5em;display:flex;flex-direction:column;align-items:center;gap:1.1em;padding:1em .4em;border-radius:.75em;
  background:repeating-linear-gradient(90deg,rgba(255,255,255,.04) 0 1px,transparent 1px 3px),linear-gradient(180deg,#c9c9c4,#9d9d97 55%,#b3b3ad);box-shadow:inset 0 1px 0 #f4f4ee,inset 0 -2px 0 #6a6a64,0 0 0 2px #1a0e05}
.tv-badge{font:800 .78em/1 system-ui,sans-serif;letter-spacing:.32em;padding:.45em .6em .45em .9em;border-radius:3px;color:#2b2b2b;background:linear-gradient(180deg,#f7f7f2,#a9a9a2 50%,#e4e4dd);box-shadow:inset 0 0 0 1px #77776f,0 1px 0 #fff}
.tv-ctl{display:flex;flex-direction:column;align-items:center;gap:.35em}
.tv-ctl b{font:700 .62em/1 system-ui,sans-serif;letter-spacing:.2em;color:#3a3a36}
.tv-dial{position:relative;width:5.6em;height:5.6em}
.tv-dial>span{position:absolute;inset:0;font:800 .8em/1 system-ui,sans-serif;color:#2e2e2a}
.tv-dial>span i{position:absolute;left:50%;top:50%;font-style:normal;transform:translate(-50%,-50%) rotate(var(--r)) translateY(-3.19em) rotate(calc(-1*var(--r)))}
.tv-dial>span i.tick{width:.16em;height:.55em;background:#3a3a36;transform:translate(-50%,-50%) rotate(var(--r)) translateY(-3.06em)}
.tv-dial>span i.lit{color:#b3121b}
.knob{position:absolute;inset:18%;border-radius:50%;cursor:grab;touch-action:none;outline:none;
  background:radial-gradient(circle at 50% 50%,#5a5a5a 0 38%,transparent 39%),repeating-conic-gradient(#191919 0 5deg,#383838 5deg 10deg);
  box-shadow:0 .25em .45em rgba(0,0,0,.55),inset 0 0 0 2px #0c0c0c,0 0 0 3px rgba(0,0,0,.18)}
.knob:active{cursor:grabbing}
.knob:focus-visible{box-shadow:0 .25em .45em rgba(0,0,0,.55),inset 0 0 0 2px #0c0c0c,0 0 0 3px #5dff7a}
.knob .cap{position:absolute;inset:22%;border-radius:50%;background:radial-gradient(circle at 35% 30%,#d9d9d4,#8b8b85 55%,#5b5b56);box-shadow:inset 0 1px 1px rgba(255,255,255,.6),0 1px 2px rgba(0,0,0,.6);transform:rotate(var(--a,0deg));transition:transform .08s linear}
.knob .cap::after{content:"";position:absolute;left:50%;top:6%;width:.2em;height:34%;margin-left:-.1em;border-radius:2px;background:#b3121b}
.tv-grille{width:100%;flex:1 1 auto;min-height:3em;border-radius:.5em;background:repeating-linear-gradient(180deg,#1b1b1b 0 .2em,#8f8f89 .2em .4em);box-shadow:inset 0 1px 3px rgba(0,0,0,.6)}
.tv-power{display:flex;align-items:center;gap:.5em}
.tv-power button{min-width:3.6em;height:1.9em;padding:0 .5em;border-radius:.3em;border:0;cursor:pointer;background:linear-gradient(180deg,#3a3a3a,#111);box-shadow:inset 0 1px 0 #666,0 2px 0 #000;color:#ddd;font:700 .6em/1 system-ui,sans-serif;letter-spacing:.1em}
.tv-power button:active{transform:translateY(1px);box-shadow:inset 0 1px 0 #666,0 1px 0 #000}
.tv-power button:focus-visible{outline:2px solid #5dff7a;outline-offset:2px}
.tv-led{width:.55em;height:.55em;border-radius:50%;background:#3b0b0b;box-shadow:inset 0 1px 1px rgba(0,0,0,.6)}
.tv.is-on .tv-led{background:#ff2a2a;box-shadow:0 0 .4em .12em rgba(255,42,42,.7)}
.tv-note{text-align:center;font-size:.85rem;opacity:.75;margin:.4rem 0 0}
/* a phone, or a narrow space: the controls go under the screen, a little larger to the touch */
@container (max-width:560px){
  .tv{flex-direction:column;font-size:clamp(9px,3.6cqw,18px);gap:1em;padding:1em}
  .tv-panel{flex-direction:row;flex-wrap:wrap;justify-content:space-around;padding:.9em .5em}
  .tv-badge{order:-1;flex-basis:100%;text-align:center;max-width:10em}.tv-grille{display:none}
}
/* full screen: the set fills the room, as big as the screen allows */
.tv-room:fullscreen{max-width:none;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 40%,#2a2622,#0d0c0b 75%);padding:2vh 2vw}
.tv-room:fullscreen .tv{width:min(94vw,128vh);font-size:calc(min(94vw,128vh)/58);margin-top:4vh}
.tv-room:fullscreen .tv{flex-direction:row}.tv-room:fullscreen .tv-panel{flex-direction:column;flex-wrap:nowrap}.tv-room:fullscreen .tv-grille{display:block}
@media (orientation:portrait){.tv-room:fullscreen .tv{width:94vw;font-size:3.4vw;flex-direction:column}.tv-room:fullscreen .tv-panel{flex-direction:row;flex-wrap:wrap}.tv-room:fullscreen .tv-grille{display:none}}
@media (prefers-reduced-motion:reduce){.tv.is-on .tv-pic{animation:none;opacity:1}.tv.is-off .tv-pic{animation:none;opacity:0}}
</style>
<div class="tv-bar">
  <span role="radiogroup" aria-label="View size" id="tv-views"><button type="button" role="radio" aria-checked="true" data-v="auto">Auto</button><button type="button" role="radio" aria-checked="false" data-v="mobile">Mobile</button><button type="button" role="radio" aria-checked="false" data-v="tablet">Tablet</button><button type="button" role="radio" aria-checked="false" data-v="laptop">Laptop</button><button type="button" role="radio" aria-checked="false" data-v="tv">TV</button></span>
  <button type="button" class="tv-full" id="tv-full">Full screen</button>
</div>
<div class="tv-room" id="tv-room" data-view="auto">
  <div class="tv is-off" id="tv">
    <span class="tv-ears" aria-hidden="true"></span>
    <div class="tv-bezel">
      <div class="tv-screen" id="tv-screen" role="img" aria-label="The television screen">
        <div class="tv-pic" id="tv-pic">
          <video id="tv-video" playsinline loop preload="none"></video>
          <canvas id="tv-canvas" width="320" height="240"></canvas>
        </div>
        <div class="tv-hint" aria-hidden="true">▶ PRESS POWER</div>
        <div class="tv-glass"></div>
        <div class="tv-osd" id="tv-osd-ch">CH 1</div>
        <div class="tv-osd" id="tv-osd-msg"></div>
        <div class="tv-osd" id="tv-osd-vol"></div>
      </div>
    </div>
    <div class="tv-panel">
      <span class="tv-badge">OVERLORD</span>
      <div class="tv-ctl">
        <div class="tv-dial" id="tv-ch-dial">
          <span aria-hidden="true"><i style="--r:-40deg" id="tv-ch-1">1</i><i style="--r:40deg" id="tv-ch-2">2</i></span>
          <div class="knob" id="tv-ch" role="slider" tabindex="0" aria-label="Channel" aria-valuemin="1" aria-valuemax="2" aria-valuenow="1" aria-valuetext="Channel 1, OVERLORD"><span class="cap"></span></div>
        </div>
        <b>CHANNEL</b>
      </div>
      <div class="tv-ctl">
        <div class="tv-dial" id="tv-vol-dial"><span aria-hidden="true" id="tv-vol-ticks"></span>
          <div class="knob" id="tv-vol" role="slider" tabindex="0" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"><span class="cap"></span></div>
        </div>
        <b>VOLUME</b>
      </div>
      <div class="tv-grille" aria-hidden="true"></div>
      <div class="tv-power"><span class="tv-led" aria-hidden="true"></span><button type="button" id="tv-power" aria-pressed="false" aria-label="Power: play">POWER ▶</button></div>
    </div>
    <div class="tv-feet" aria-hidden="true"><i></i><i></i></div>
  </div>
</div>
<p class="tv-note" id="tv-note" role="status" aria-live="polite">The set is off.</p>
</main>