<?php http_response_code(404); __halt_compiler(); ?>
/* tv.js: the OVERLORD television. Channel 1 plays the OVERLORD video, sent by the gate to the signed-in OVERLORD only
 * (overlordGet, from the entrance); on this machine deploy/local.py serves it beside the page. Channel 2 is off the air: colour bars and
 * the 1 kHz tone. The knobs turn by drag, wheel or arrow keys. Every click, burst of static and tone is made here with Web
 * Audio; nothing else is loaded and nothing is sent anywhere. */
const $ = (id) => document.getElementById(id);
const tv = $('tv'), video = $('tv-video'), cv = $('tv-canvas'), g = cv.getContext('2d', { alpha: false });
const VOL0 = 0.5, VOL_A = 135, CH_A = 40;           // volume knob turns -135° to +135°; channel detents at -40° and +40°
const T0 = Date.now();                                 // the broadcast started when the page opened: channel 1 is live
const S = { on: false, ch: 1, vol: VOL0, ready: false, failed: false, pct: 0, burst: 0, raf: 0, ac: null, osd: {} };

/* ---------- the video, through the gate ---------- */
async function loadVideo() {
  try {
    const r = window.overlordGet ? await window.overlordGet('tv.mp4') : await fetch('tv.mp4');
    if (!r.ok) throw new Error(String(r.status));
    const total = Number(r.headers.get('content-length')) || 0, reader = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; if (total) S.pct = Math.min(99, Math.floor(got * 100 / total)); }
    video.src = URL.createObjectURL(new Blob(parts, { type: 'video/mp4' }));
    await new Promise((ok, no) => { video.onloadedmetadata = ok; video.onerror = () => no(new Error('the video could not be read')); });
    S.ready = true; S.pct = 100; if (S.on) tune();
  } catch (e) { S.failed = true; if (S.on) tune(); }
}

/* ---------- sound ---------- */
function audio() {
  if (S.ac) return S.ac.state === 'suspended' && S.ac.resume();
  const ac = S.ac = new (window.AudioContext || window.webkitAudioContext)();
  const n = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  S.noise = n;
  const hiss = ac.createBufferSource(); hiss.buffer = n; hiss.loop = true; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.5;
  S.hiss = ac.createGain(); S.hiss.gain.value = 0; hiss.connect(bp).connect(S.hiss).connect(ac.destination); hiss.start();
  const tone = ac.createOscillator(); tone.frequency.value = 1000; S.tone = ac.createGain(); S.tone.gain.value = 0; tone.connect(S.tone).connect(ac.destination); tone.start();
}
/** the knob's detent: a mechanical click, the same at any volume */
function click(strong = 1) {
  const ac = S.ac; if (!ac) return; const t = ac.currentTime;
  const src = ac.createBufferSource(); src.buffer = S.noise; const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
  const env = ac.createGain(); env.gain.setValueAtTime(0.55 * strong, t); env.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
  src.connect(hp).connect(env).connect(ac.destination); src.start(t, Math.random(), 0.04);
  const o = ac.createOscillator(); o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.04);
  const oe = ac.createGain(); oe.gain.setValueAtTime(0.35 * strong, t); oe.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  o.connect(oe).connect(ac.destination); o.start(t); o.stop(t + 0.06);
}
function sound() {
  const v = S.vol * S.vol, live = S.on && S.ch === 1 && S.ready;   // a knob's travel feels even when the level is its square
  video.volume = v; video.muted = !live;
  if (!S.ac) return; const t = S.ac.currentTime;
  const hiss = !S.on ? 0 : S.burst > performance.now() ? 0.22 * v : S.ch === 1 && !S.ready ? 0.05 * v : 0;
  S.hiss.gain.setTargetAtTime(hiss, t, 0.02);
  S.tone.gain.setTargetAtTime(S.on && S.ch === 2 && S.burst <= performance.now() ? 0.045 * v : 0, t, 0.02);
}

/* ---------- the picture ---------- */
function staticFrame() {
  if (cv.width !== 320) { cv.width = 320; cv.height = 240; }
  const im = g.createImageData(320, 240), p = im.data;
  for (let i = 0; i < p.length; i += 4) { const y = Math.random() * 235 | 0; p[i] = p[i + 1] = p[i + 2] = y; p[i + 3] = 255; }
  g.putImageData(im, 0, 0);
}
function bars() {   // SMPTE colour bars, with the station's slate
  if (cv.width !== 640) { cv.width = 640; cv.height = 480; }
  const W = 640, H = 480, w = W / 7, top = H * 0.67, mid = H * 0.075;
  ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'].forEach((c, i) => { g.fillStyle = c; g.fillRect(Math.floor(i * w), 0, Math.ceil(w), top); });
  ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'].forEach((c, i) => { g.fillStyle = c; g.fillRect(Math.floor(i * w), top, Math.ceil(w), mid); });
  const b = top + mid, q = W / 7 * 5 / 4;
  [['#00214c', q], ['#ffffff', q], ['#32006a', q], ['#131313', q], ['#090909', w / 3], ['#131313', w / 3], ['#1d1d1d', w / 3], ['#131313', w]]
    .reduce((x, [c, wd]) => { g.fillStyle = c; g.fillRect(Math.floor(x), b, Math.ceil(wd), H - b); return x + wd; }, 0);
  g.fillStyle = 'rgba(0,0,0,.78)'; g.fillRect(W / 2 - 150, top / 2 - 46, 300, 92);
  g.fillStyle = '#f2f2f2'; g.textAlign = 'center'; g.font = '700 30px "Courier New",monospace'; g.fillText('OVERLORD', W / 2, top / 2 - 6);
  g.font = '700 20px "Courier New",monospace'; g.fillText('OFF THE AIR', W / 2, top / 2 + 26);
}
function frame() {
  S.raf = 0; if (!S.on) return;
  const burst = S.burst > performance.now(), noVideo = S.ch === 1 && !S.ready;
  cv.style.display = burst || noVideo || S.ch === 2 ? 'block' : 'none';
  if (burst || noVideo) staticFrame(); else if (S.ch === 2) bars();
  if (noVideo) osd('msg', S.failed ? 'NO SIGNAL' : 'TUNING ' + S.pct + '%', 400);
  sound();
  if (burst || noVideo) S.raf = requestAnimationFrame(frame);
  else if (S.ch === 2) S.raf = setTimeout(frame, 500);   // the bars are still: no need to draw them each frame
}
function wake() { if (S.raf) { cancelAnimationFrame(S.raf); clearTimeout(S.raf); S.raf = 0; } frame(); }

/** show the live broadcast: where channel 1 would be if it had played since the page opened */
function tune() {
  if (S.ready && S.on) {
    const d = video.duration || 0, live = d ? ((Date.now() - T0) / 1000) % d : 0;
    if (Math.abs(video.currentTime - live) > 2) video.currentTime = live;
    video.play().catch(() => {});
  }
  sound(); wake();
}

/* ---------- the on-screen display ---------- */
function osd(which, text, ms) {
  const el = $('tv-osd-' + which); el.textContent = text; el.classList.add('on');
  clearTimeout(S.osd[which]); S.osd[which] = setTimeout(() => el.classList.remove('on'), ms);
}
function note(t) { $('tv-note').textContent = t; }
const chName = (c) => c === 1 ? 'Channel 1, OVERLORD' : 'Channel 2, off the air';

/* ---------- power ---------- */
function power(on = !S.on) {
  audio(); click(1.2); S.on = on;
  tv.classList.toggle('is-on', on); tv.classList.toggle('is-off', !on); $('tv-power').setAttribute('aria-pressed', String(on)); $('tv-power').textContent = on ? 'POWER ■' : 'POWER ▶'; $('tv-power').setAttribute('aria-label', on ? 'Power: switch off' : 'Power: play');
  if (on) { S.burst = performance.now() + 450; osd('ch', 'CH ' + S.ch, 2500); note('On. ' + chName(S.ch) + '.'); tune(); }
  else { video.pause(); ['ch', 'msg', 'vol'].forEach((k) => $('tv-osd-' + k).classList.remove('on')); note('The set is off.'); sound(); }
}

/* ---------- the knobs ---------- */
const angleAt = (el, e) => { const r = el.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI; };
const wrap = (a) => ((a + 540) % 360) - 180;
const turn = (knob, a) => knob.querySelector('.cap').style.setProperty('--a', a + 'deg');

function setVolume(v, show = true) {
  v = Math.max(0, Math.min(1, v)); const step = Math.round(v * 20), was = Math.round(S.vol * 20); S.vol = v;
  turn($('tv-vol'), -VOL_A + v * 2 * VOL_A);
  $('tv-vol').setAttribute('aria-valuenow', String(Math.round(v * 100)));
  if (step !== was && S.ac) click(0.18);   // the pot's faint detent
  if (show && S.on) osd('vol', 'VOLUME ' + '▮'.repeat(step) + '▯'.repeat(20 - step), 1800);
  sound();
}
function setChannel(c) {
  if (c === S.ch) return turn($('tv-ch'), c === 1 ? -CH_A : CH_A);
  audio(); click(); S.ch = c; turn($('tv-ch'), c === 1 ? -CH_A : CH_A);
  $('tv-ch').setAttribute('aria-valuenow', String(c)); $('tv-ch').setAttribute('aria-valuetext', chName(c));
  $('tv-ch-1').classList.toggle('lit', c === 1); $('tv-ch-2').classList.toggle('lit', c === 2);
  if (S.on) { S.burst = performance.now() + 220; osd('ch', 'CH ' + c, 2500); $('tv-osd-msg').classList.remove('on'); note(chName(c) + '.'); tune(); }
}

function volumeKnob() {
  const k = $('tv-vol'); let last = null, a = 0;
  k.addEventListener('pointerdown', (e) => { k.setPointerCapture(e.pointerId); last = angleAt(k, e); a = -VOL_A + S.vol * 2 * VOL_A; audio(); });
  k.addEventListener('pointermove', (e) => {
    if (last === null) return; const now = angleAt(k, e); a = Math.max(-VOL_A, Math.min(VOL_A, a + wrap(now - last))); last = now;
    setVolume((a + VOL_A) / (2 * VOL_A));
  });
  const end = () => { last = null; }; k.addEventListener('pointerup', end); k.addEventListener('pointercancel', end);
  k.addEventListener('wheel', (e) => { e.preventDefault(); audio(); setVolume(S.vol - Math.sign(e.deltaY) * 0.05); }, { passive: false });
  k.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05, PageUp: 0.2, PageDown: -0.2 }[e.key];
    if (d !== undefined) { e.preventDefault(); audio(); setVolume(S.vol + d); } else if (e.key === 'Home') { e.preventDefault(); setVolume(0); } else if (e.key === 'End') { e.preventDefault(); setVolume(1); }
  });
}
function channelKnob() {
  const k = $('tv-ch'); let last = null, a = 0, moved = 0;
  k.addEventListener('pointerdown', (e) => { k.setPointerCapture(e.pointerId); last = angleAt(k, e); a = S.ch === 1 ? -CH_A : CH_A; moved = 0; audio(); k.querySelector('.cap').style.transition = 'none'; });
  k.addEventListener('pointermove', (e) => {
    if (last === null) return; const now = angleAt(k, e), d = wrap(now - last); last = now; moved += Math.abs(d);
    a = Math.max(-CH_A - 8, Math.min(CH_A + 8, a + d)); turn(k, a);   // it follows the hand a little past each stop
    const c = a > 0 ? 2 : 1; if (c !== S.ch) setChannel(c), turn(k, a);
  });
  const end = () => {
    if (last === null) return; last = null; k.querySelector('.cap').style.transition = '';
    if (moved < 4) setChannel(S.ch === 1 ? 2 : 1); else turn(k, S.ch === 1 ? -CH_A : CH_A);   // a tap turns it to the other stop
  };
  k.addEventListener('pointerup', end); k.addEventListener('pointercancel', end);
  k.addEventListener('wheel', (e) => { e.preventDefault(); setChannel(e.deltaY > 0 ? 2 : 1); }, { passive: false });
  k.addEventListener('keydown', (e) => {
    const c = { ArrowUp: 2, ArrowRight: 2, ArrowDown: 1, ArrowLeft: 1, Home: 1, End: 2, '1': 1, '2': 2 }[e.key];
    if (c !== undefined) { e.preventDefault(); setChannel(c); }
  });
}

/* ---------- start ---------- */
$('tv-vol-ticks').innerHTML = Array.from({ length: 11 }, (_, i) => `<i class="tick" style="--r:${-VOL_A + i * 27}deg"></i>`).join('');
$('tv-ch-1').classList.add('lit'); turn($('tv-ch'), -CH_A); setVolume(VOL0, false);
$('tv-power').addEventListener('click', () => power());
$('tv-screen').addEventListener('click', () => { if (!S.on) power(true); });
volumeKnob(); channelKnob();
video.addEventListener('playing', () => { if (S.on) wake(); });
/* ---------- view size and full screen ---------- */
const room = $('tv-room'), VIEW = 'overlordTvView';
function view(v) {
  room.dataset.view = v; for (const b of $('tv-views').querySelectorAll('[role=radio]')) b.setAttribute('aria-checked', String(b.dataset.v === v));
  try { localStorage.setItem(VIEW, v); } catch (e) { /* no storage: the choice lasts this visit */ }
}
$('tv-views').addEventListener('click', (e) => { const b = e.target.closest('[role=radio]'); if (b) view(b.dataset.v); });
$('tv-views').addEventListener('keydown', (e) => {
  const all = [...$('tv-views').querySelectorAll('[role=radio]')], i = all.findIndex((b) => b.dataset.v === room.dataset.view), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (d) { e.preventDefault(); const b = all[(i + d + all.length) % all.length]; view(b.dataset.v); b.focus(); }
});
try { const v = localStorage.getItem(VIEW); if (['auto', 'mobile', 'tablet', 'laptop', 'tv'].includes(v)) view(v); } catch (e) { /* the default */ }
const full = $('tv-full');
if (!room.requestFullscreen && !room.webkitRequestFullscreen) full.hidden = true;
full.addEventListener('click', () => {
  if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else (room.requestFullscreen || room.webkitRequestFullscreen).call(room);
});
document.addEventListener('fullscreenchange', () => { full.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });
loadVideo();
