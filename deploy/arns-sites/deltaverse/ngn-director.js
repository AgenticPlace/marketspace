/*!
 * DeltaVerse nGn — director (DVDirector: substrate interaction sequencing, driven by live audio + video).
 *
 * The director is the ollywoo director-ovie brought to the substrate layer: it SEQUENCES substrate
 * expressions along the page/interaction lifecycle (a lifecycle chain), and drives whichever expression is
 * on stage from LIVE CAPTURE — voaice (the microphone) and faicey (the webcam, via facerig / MediaPipe
 * FaceLandmarker, vendored at /vendor/mediapipe). Facial expression EMERGES MORE THEMES: blendshape
 * combinations are mapped into a generated DeltaVerse theme and applied live, so the face paints the fabric.
 *
 *   Lifecycle chain (default):
 *     load ─▶ [mindX veil] ─▶ window 'load' ─▶ [automindX field] ─▶ dwell/click/gesture ─▶ [cognitive] ─▶ …
 *
 *   Senses (opt-in, permission-gated, nothing leaves the browser):
 *     voaice  — getUserMedia({audio}) → AnalyserNode → { level, peak, bands[4] }   (field energy)
 *     faicey  — getUserMedia({video}) → ollywoo/faicey.js → { present, proximity, head, blendshapes }
 *
 *   Actuation (combination + action): senses are projected onto the active substrate as SYNTHETIC POINTER
 *   events — head position → pointer, audio peak / jawOpen → click — so ANY pointer-reactive expression
 *   (Fabric, automindX, cognitive) is driven by voice and face without per-substrate glue.
 *
 *   var d = DVDirector.create({ host: document.body });
 *   d.start();                       // begins the chain (mindX veil first)
 *   d.enableSenses();                // call from a user gesture (mic/cam permission)
 *   d.on('theme', fn); d.on('stage', fn); d.next(); d.stop();
 *
 * Zero-dependency UMD (dynamic-imports the faicey ES module on demand). No CDN; runs offline. Honors
 * prefers-reduced-motion. Homage to the ollywoo ovie (voaice + faicey) + Dr. Richard S. Wallace.
 */
(function (global) {
  'use strict';

  var doc = global.document;
  var now = function () { return (global.performance && performance.now) ? performance.now() : 0; };
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // ── Tiny event emitter ─────────────────────────────────────────────────
  function Emitter() { this._h = {}; }
  Emitter.prototype.on = function (ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; };
  Emitter.prototype.off = function (ev, fn) { var a = this._h[ev]; if (a) this._h[ev] = a.filter(function (f) { return f !== fn; }); return this; };
  Emitter.prototype.emit = function (ev, data) { var a = this._h[ev]; if (a) for (var i = 0; i < a.length; i++) { try { a[i](data); } catch (e) {} } };

  // ══════════════════════════════════════════════════════════════════════
  //  Senses — voaice (mic) + faicey (webcam/facerig)
  // ══════════════════════════════════════════════════════════════════════
  function Senses() {
    Emitter.call(this);
    this.state = {
      /* VOICE. level/peak/bands/inflection were the whole of it; the rest is derived here rather than in
       * each consumer, because "is someone speaking" and "did a syllable just land" are questions every
       * surface asks and none of them should answer differently.
       *   onset     a spectral-flux onset, which fires on a consonant or a struck note that a
       *             level-rising-edge misses entirely — a steady loud vowel has no rising edge
       *   speaking  hysteretic voice-activity, so it does not flicker on every pause between words
       *   tempo     onsets per second over a 6 s window — the rhythm of speech, not its volume
       *   centroid  spectral centroid 0..1: brightness. A hiss and a hum have the same level. */
      audio: { level: 0, peak: 0, bands: [0, 0, 0, 0], inflection: 0, active: false,
               onset: 0, flux: 0, speaking: false, speechT: 0, silenceT: 0, tempo: 0, centroid: 0 },
      /* VISION. proximity, distance_m, iod and pose were all computed by ollywoo/faicey.js and three of
       * the four were dropped on the floor here. pose is a real head orientation in radians and
       * distance_m a metric estimate from the inter-ocular distance — the depth signal a webcam actually
       * gives you, and the reason the ladder can have a depth rung that is not the mouse wheel. */
      face:  { present: false, proximity: 0, distance_m: 0, iod: 0,
               head: { x: 0.5, y: 0.5, z: 0 }, pose: { pitch: 0, yaw: 0, roll: 0 },
               blendshapes: {}, engagement: 0, lean: 'neutral', active: false,
               motion: 0, gesture: null, gestureAt: 0,
               points: null, transform: null, expr: null },
      // Pacing/inflection — the tempo the participant sets. Leaning in + energetic voice → fast pace;
      // backing off + quiet → slow, contemplative pace. The director paces the sequence by this.
      pace: 0.5
    };
    this._audio = null; this._video = null; this._faicey = null; this._raf = 0;
    this._lastLevel = 0; this._peakCooldown = 0;
    this._prevBands = null; this._headHist = []; this._lean = 'neutral'; this._shrugCooldown = 0;
    this._prevSpec = null; this._fluxHist = []; this._onsetAt = 0; this._onsets = [];
    this._poseHist = []; this._motionCooldown = {};
  }
  Senses.prototype = Object.create(Emitter.prototype);
  Senses.prototype.constructor = Senses;

  // voaice — the microphone. Distilled from the ollywoo ovie mic layer.
  Senses.prototype._enableAudio = function () {
    var self = this;
    if (!global.navigator || !navigator.mediaDevices) return Promise.reject(new Error('no mediaDevices'));
    return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var AC = global.AudioContext || global.webkitAudioContext;
      var actx = new AC();
      var src = actx.createMediaStreamSource(stream);
      var an = actx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.8;
      src.connect(an);
      self._audio = { stream: stream, ctx: actx, an: an, freq: new Uint8Array(an.frequencyBinCount) };
      self.state.audio.active = true;
      self.emit('audio-on');
    });
  };

  // faicey — the webcam, via the vendored facerig (MediaPipe FaceLandmarker).
  Senses.prototype._enableVideo = function () {
    var self = this;
    if (!global.navigator || !navigator.mediaDevices) return Promise.reject(new Error('no mediaDevices'));
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false }).then(function (stream) {
      var v = doc.createElement('video');
      v.autoplay = true; v.muted = true; v.playsInline = true; v.srcObject = stream;
      v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-10px;top:-10px';
      doc.body.appendChild(v);
      self._video = { stream: stream, el: v };
      // Dynamic-import the ollywoo faicey ES module (clean-room MediaPipe wrapper).
      return import('/ollywoo/faicey.js').then(function (mod) {
        self._faicey = mod;
        return mod.initFaicey();
      }).then(function () {
        self.state.face.active = true;
        self.emit('video-on');
      }).catch(function (e) {
        // Webcam is on even if the face model failed — degrade to presence only.
        self.state.face.active = true; self._faicey = null;
        self.emit('video-on', { faceModel: false, error: String(e && e.message || e) });
      });
    });
  };

  // Enable requested senses. MUST be called from a user gesture (permission prompt).
  Senses.prototype.enable = function (opts) {
    opts = opts || { audio: true, video: true };
    var jobs = [];
    if (opts.audio) jobs.push(this._enableAudio().catch(function (e) { return { err: 'audio', e: e }; }));
    if (opts.video) jobs.push(this._enableVideo().catch(function (e) { return { err: 'video', e: e }; }));
    var self = this;
    return Promise.all(jobs).then(function (res) {
      if (!self._raf) self._loop();
      return res;
    });
  };

  Senses.prototype._loop = function () {
    var self = this;
    this._raf = global.requestAnimationFrame(function () { self._tick(); self._loop(); });
  };

  Senses.prototype._tick = function () {
    // ── voaice ──
    if (this._audio) {
      var an = this._audio.an, freq = this._audio.freq;
      an.getByteFrequencyData(freq);
      var n = freq.length, sum = 0, bands = [0, 0, 0, 0], counts = [0, 0, 0, 0];
      for (var i = 0; i < n; i++) {
        var val = freq[i] / 255; sum += val;
        var bi = i < n * 0.12 ? 0 : i < n * 0.35 ? 1 : i < n * 0.65 ? 2 : 3;
        bands[bi] += val; counts[bi]++;
      }
      for (var b = 0; b < 4; b++) bands[b] = counts[b] ? bands[b] / counts[b] : 0;
      var level = sum / n;
      var a = this.state.audio; a.level = level; a.bands = bands;

      /* SPECTRAL CENTROID — where the energy sits, 0 (dark) to 1 (bright). Level alone cannot tell a hiss
       * from a hum, and a substrate colouring by loudness colours both the same. */
      var wsum = 0;
      for (var ci = 0; ci < n; ci++) wsum += (freq[ci] / 255) * ci;
      a.centroid = sum > 1e-6 ? clamp(wsum / (sum * n), 0, 1) : 0;

      /* ONSET by HALF-WAVE-RECTIFIED SPECTRAL FLUX, which is the standard because it is the one that
       * works: a rising edge in level fires on the attack of a word and stays silent through a sustained
       * loud vowel, and misses a consonant inside a phrase entirely. Flux sums only the bins that GREW,
       * so it responds to a change of spectrum at constant loudness. The threshold is adaptive — a median
       * of the recent flux plus a margin — because a fixed one is either deaf in a quiet room or
       * permanently triggered in a loud one. */
      var sflux = 0, bi2;
      if (this._prevSpec) {
        for (bi2 = 0; bi2 < n; bi2++) {
          var d2 = freq[bi2] / 255 - this._prevSpec[bi2];
          if (d2 > 0) sflux += d2;
        }
        sflux /= n;
      }
      if (!this._prevSpec || this._prevSpec.length !== n) this._prevSpec = new Float32Array(n);
      for (bi2 = 0; bi2 < n; bi2++) this._prevSpec[bi2] = freq[bi2] / 255;
      a.flux = sflux;
      this._fluxHist.push(sflux);
      if (this._fluxHist.length > 43) this._fluxHist.shift();          // ~1.4 s at 30fps
      var med = 0;
      if (this._fluxHist.length > 8) {
        var srt = this._fluxHist.slice().sort(function (x, y) { return x - y; });
        med = srt[srt.length >> 1];
      }
      var tOn = now();
      a.onset *= 0.82;
      if (sflux > med * 2.2 + 0.0016 && level > 0.035 && tOn - this._onsetAt > 90) {
        this._onsetAt = tOn; a.onset = 1;
        this._onsets.push(tOn);
        this.emit('onset', { flux: sflux, level: level, centroid: a.centroid });
      }
      // tempo: onsets per second over the last 6 s — the rhythm of speech, not its volume
      while (this._onsets.length && tOn - this._onsets[0] > 6000) this._onsets.shift();
      a.tempo = this._onsets.length / 6;

      /* SPEAKING, with hysteresis. One threshold makes `speaking` flicker on every pause between words
       * and every consonant gap, and anything driven by it strobes. Enter at 0.045, leave at 0.022, and
       * require 250 ms of quiet before declaring silence. */
      var dtS = this._lastTickAt ? Math.min((tOn - this._lastTickAt) / 1000, 0.25) : 1 / 30;
      this._lastTickAt = tOn;
      if (!a.speaking && level > 0.045) { a.speaking = true; a.speechT = 0; this.emit('speech', { on: true }); }
      else if (a.speaking && level < 0.022) {
        a.silenceT += dtS;
        if (a.silenceT > 0.25) { a.speaking = false; a.silenceT = 0; this.emit('speech', { on: false }); }
      } else if (a.speaking) { a.silenceT = 0; }
      if (a.speaking) a.speechT += dtS;
      // Inflection — spectral flux between frames (rate of tonal change ≈ vocal inflection).
      var flux = 0;
      if (this._prevBands) for (var q = 0; q < 4; q++) flux += Math.abs(bands[q] - this._prevBands[q]);
      this._prevBands = bands.slice();
      a.inflection = a.inflection * 0.7 + flux * 0.3;
      // Rising-edge peak detector with a cooldown.
      var t = now();
      if (level - this._lastLevel > 0.06 && level > 0.14 && t > this._peakCooldown) {
        a.peak = level; this._peakCooldown = t + 220;
        this.emit('peak', { level: level, bands: bands });
      } else { a.peak = a.peak * 0.9; }
      this._lastLevel = level;
    }
    // Pace — fuse voice energy + inflection + face engagement into a 0..1 tempo (smoothed).
    var eng = this.state.face.engagement || 0;
    var target = clamp(this.state.audio.level * 1.6 + this.state.audio.inflection * 0.8 + eng * 0.5, 0, 1);
    this.state.pace = this.state.pace * 0.9 + target * 0.1;
    // ── faicey ──
    if (this._video && this._video.el) {
      var f = this.state.face;
      if (this._faicey) {
        var r = this._faicey.detect(this._video.el, now());
        if (r && r.present) {
          f.present = true;
          f.proximity = r.proximity != null ? r.proximity : f.proximity;
          // the metric depth estimate and the raw inter-ocular distance it comes from — both were
          // computed by faicey and both were being discarded here
          if (r.distance_m != null) f.distance_m = r.distance_m;
          if (r.iod != null) f.iod = r.iod;
          if (r.pose) f.pose = { pitch: r.pose.pitch || 0, yaw: r.pose.yaw || 0, roll: r.pose.roll || 0 };
          /* The landmark cloud, the decomposed transform and the derived expression vocabulary, all by
           * reference. faicey computes them once per frame and they were reaching nothing — the cloud in
           * particular is a live depth image of the participant, which is what a depth substrate is for. */
          f.points = r.points || null;
          f.transform = r.transform || null;
          f.expr = r.expr || null;
          var prevH = f.head;
          if (r.head) f.head = { x: clamp(0.5 + (r.head.x || 0), 0, 1), y: clamp(0.5 + (r.head.y || 0), 0, 1), z: r.head.z || 0 };
          // how much the head is moving at all — the "is anyone there and awake" signal, which presence
          // alone does not give you (a photograph is present)
          f.motion = f.motion * 0.85 + Math.hypot(f.head.x - prevH.x, f.head.y - prevH.y) * 0.15 * 30;
          f.blendshapes = r.blendshapes || f.blendshapes;
          // Engagement — a prominent face (close, filling the frame) is engaged/asserting; a face that
          // backs off is receding/thinking. Drives inflection + pacing.
          f.engagement = f.engagement * 0.8 + f.proximity * 0.2;
          var lean = f.engagement > 0.6 ? 'prominent' : f.engagement < 0.32 ? 'receding' : 'neutral';
          if (lean !== this._lean) { this._lean = lean; f.lean = lean; this.emit('lean', { lean: lean, engagement: f.engagement }); }
          // Head vertical history → shoulder-shrug proxy (FaceLandmarker has no shoulders: a shrug reads
          // as the head briefly sinking then rising). Approximate + labelled as such.
          this._headHist.push({ y: f.head.y, t: now() });
          if (this._headHist.length > 20) this._headHist.shift();
          this._detectShrug();
          this._detectGesture(f.blendshapes);
          this._detectHeadMotion(f);
        } else if (r && r.present === false) { f.present = false; f.engagement *= 0.9; }
      }
    }
  };

  // Notable facial gestures → 'gesture' events (jaw open / smile / brows up).
  Senses.prototype._detectGesture = function (bs) {
    if (!bs) return;
    var t = now();
    if (!this._gCooldown) this._gCooldown = {};
    var self = this;
    function fire(name, v) {
      if (v == null || v < 0.5) return;
      if ((self._gCooldown[name] || 0) > t) return;
      self._gCooldown[name] = t + 600;
      self.emit('gesture', { name: name, value: v });
    }
    var browUp = Math.max(bs['browInnerUp'] || 0, bs['browOuterUpLeft'] || 0, bs['browOuterUpRight'] || 0);
    fire('jawOpen', bs['jawOpen']);
    fire('smile', Math.max(bs['mouthSmileLeft'] || 0, bs['mouthSmileRight'] || 0));
    fire('browsUp', browUp);
    fire('eyebrowLift', browUp);   // alias — the eyebrow-lift inflection cue
  };

  /* GESTURE FROM MOTION, not from expression. The blendshape gestures above are things the FACE does —
   * a jaw opening, a brow lifting. These are things the HEAD does, and they are the ones with agreed
   * meanings: a nod, a shake, a tilt. FaceLandmarker gives a real orientation matrix, so these are read
   * from pitch/yaw/roll in radians rather than guessed from the nose moving around the frame.
   *
   * The test for each is an OSCILLATION, not a displacement — that distinction is the whole thing. Turning
   * to look at something is a yaw displacement; shaking your head is yaw crossing its own centre twice.
   * Counting zero-crossings of the de-meaned signal separates them, and nothing else does: a threshold on
   * |yaw| calls every glance sideways a "no".
   *
   * Amplitudes are deliberately modest (~0.10 rad ≈ 6°) because a real nod is small, and the window is
   * 1.2 s because a slower movement is a look, not a gesture. */
  Senses.prototype._detectHeadMotion = function (f) {
    var t = now();
    this._poseHist.push({ t: t, pitch: f.pose.pitch, yaw: f.pose.yaw, roll: f.pose.roll });
    while (this._poseHist.length && t - this._poseHist[0].t > 1200) this._poseHist.shift();
    var h = this._poseHist;
    if (h.length < 8) return;
    var self = this;

    function analyse(key) {
      var i, mean = 0, lo = Infinity, hi = -Infinity;
      for (i = 0; i < h.length; i++) { mean += h[i][key]; }
      mean /= h.length;
      var crossings = 0, prev = h[0][key] - mean;
      for (i = 1; i < h.length; i++) {
        var v = h[i][key] - mean;
        if (v < lo) lo = v; if (v > hi) hi = v;
        if ((prev < 0 && v > 0) || (prev > 0 && v < 0)) crossings++;
        prev = v;
      }
      return { amp: hi - lo, crossings: crossings, mean: mean };
    }

    function fire(name, a, minAmp) {
      // two crossings of the mean is one there-and-back: the minimum that is an oscillation at all
      if (a.amp < minAmp || a.crossings < 2) return false;
      if ((self._motionCooldown[name] || 0) > t) return false;
      self._motionCooldown[name] = t + 900;
      f.gesture = name; f.gestureAt = t;
      self.emit('gesture', { name: name, value: a.amp, source: 'head', crossings: a.crossings });
      return true;
    }

    var p = analyse('pitch'), y = analyse('yaw'), r = analyse('roll');
    // whichever axis dominates wins, so a nod with a little sway is a nod and not both
    if (p.amp >= y.amp && p.amp >= r.amp) { if (fire('nod', p, 0.10)) return; }
    if (y.amp >= p.amp && y.amp >= r.amp) { if (fire('shake', y, 0.12)) return; }
    if (r.amp >= p.amp && r.amp >= y.amp) { fire('tilt', r, 0.10); }
  };

  // Shoulder-shrug proxy: a quick head sink (y rises) then recover within a short window.
  Senses.prototype._detectShrug = function () {
    var h = this._headHist; if (h.length < 6) return;
    var t = now(); if (t < this._shrugCooldown) return;
    var win = h.filter(function (p) { return t - p.t < 900; });
    if (win.length < 5) return;
    var base = win[0].y, lo = base, hi = base;
    for (var i = 0; i < win.length; i++) { if (win[i].y > hi) hi = win[i].y; if (win[i].y < lo) lo = win[i].y; }
    var end = win[win.length - 1].y;
    // sank (hi well below start), then returned near start → shrug.
    if (hi - base > 0.06 && Math.abs(end - base) < 0.03) {
      this._shrugCooldown = t + 1200;
      this.emit('gesture', { name: 'shoulderShrug', value: hi - base, approx: true });
    }
  };

  // The live AnalyserNode (for a voice oscilloscope), or null until audio is enabled.
  Senses.prototype.analyser = function () { return this._audio ? this._audio.an : null; };

  // Release ONE organ and leave the other running. stop() is all-or-nothing, which
  // is wrong for two independent buttons — turning the mic off must not take the
  // camera with it. Stopping the MediaStream tracks is the whole point: the
  // browser's recording indicator only goes out once every track is stopped, so
  // "off" has to mean the hardware is released, not merely ignored. State is
  // zeroed too, otherwise the substrate keeps reacting to the last value it saw.
  Senses.prototype.disable = function (opts) {
    opts = opts || {};
    if (opts.audio && this._audio) {
      try { this._audio.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      try { this._audio.ctx.close(); } catch (e) {}
      this._audio = null;
      var a = this.state.audio;
      a.active = false; a.level = 0; a.peak = 0; a.inflection = 0; a.bands = [0, 0, 0, 0];
      this._lastLevel = 0; this._peakCooldown = 0; this._prevBands = null;
    }
    if (opts.video && this._video) {
      try { this._video.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      try { this._video.el.remove(); } catch (e) {}
      try { this._faicey && this._faicey.disposeFaicey && this._faicey.disposeFaicey(); } catch (e) {}
      this._video = null; this._faicey = null;
      var f = this.state.face;
      f.active = false; f.present = false; f.proximity = 0; f.engagement = 0;
      f.lean = 'neutral'; f.blendshapes = {}; f.head = { x: 0.5, y: 0.5, z: 0 };
      this._headHist = []; this._lean = 'neutral'; this._shrugCooldown = 0;
    }
    // Nothing left to sample: drop the rAF loop rather than spinning on zeros,
    // and let pace fall back to its resting value.
    if (!this._audio && !this._video) {
      if (this._raf) global.cancelAnimationFrame(this._raf);
      this._raf = 0;
      this.state.pace = 0.5;
    }
    return this.state;
  };

  Senses.prototype.stop = function () {
    if (this._raf) global.cancelAnimationFrame(this._raf); this._raf = 0;
    try { this._audio && this._audio.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { this._audio && this._audio.ctx.close(); } catch (e) {}
    try { this._video && this._video.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { this._video && this._video.el.remove(); } catch (e) {}
    try { this._faicey && this._faicey.disposeFaicey && this._faicey.disposeFaicey(); } catch (e) {}
    this._audio = this._video = this._faicey = null;
    this.state.audio.active = this.state.face.active = false;
  };

  // ══════════════════════════════════════════════════════════════════════
  //  Theme emergence — face blendshapes → a generated DeltaVerse theme
  // ══════════════════════════════════════════════════════════════════════
  // Combine expressions into palette shifts so the face paints the fabric. Smile warms (gold),
  // brows-up electrifies (cyan), jaw-open energizes (brightness), a neutral face rests on the base.
  function hsl(h, s, l) { return 'hsl(' + Math.round(((h % 360) + 360) % 360) + ',' + Math.round(clamp(s, 0, 100)) + '%,' + Math.round(clamp(l, 0, 100)) + '%)'; }
  function ThemeEmergence(dvThemes) {
    this.themes = dvThemes || global.DVThemes;
    // -Infinity so the FIRST emergence always fires (performance.now() is small early in page life,
    // which would otherwise trip the "too soon" throttle against a 0 baseline).
    this._last = -Infinity; this._lastKey = '';
  }
  // Emotion → color. Classify a felt emotion from blendshapes and give it its emotional hue, so the
  // fabric wears the participant's expression. Colors carry the emotion (joy=gold, surprise=electric
  // cyan, anger=red, sadness=deep blue, calm=violet).
  var EMOTION_HUE = { joy: 45, surprise: 190, anger: 5, sadness: 220, calm: 275 };
  ThemeEmergence.prototype.classify = function (bs) {
    bs = bs || {};
    var smile = Math.max(bs['mouthSmileLeft'] || 0, bs['mouthSmileRight'] || 0);
    var frown = Math.max(bs['mouthFrownLeft'] || 0, bs['mouthFrownRight'] || 0);
    var brows = Math.max(bs['browInnerUp'] || 0, bs['browOuterUpLeft'] || 0, bs['browOuterUpRight'] || 0);
    var browDown = Math.max(bs['browDownLeft'] || 0, bs['browDownRight'] || 0);
    var jaw = bs['jawOpen'] || 0;
    var scores = {
      joy: smile * 1.2,
      surprise: brows * 0.7 + jaw * 0.6,
      anger: browDown * 1.1 + (bs['noseSneerLeft'] || bs['noseSneerRight'] || 0) * 0.5,
      sadness: frown * 1.0 + brows * 0.3,
      calm: 0.35
    };
    var best = 'calm', bv = -1;
    for (var k in scores) if (scores[k] > bv) { bv = scores[k]; best = k; }
    return { emotion: best, intensity: clamp(bv, 0, 1), jaw: jaw };
  };
  ThemeEmergence.prototype.fromFace = function (face) {
    if (!face || !face.present || !this.themes) return null;
    var em = this.classify(face.blendshapes);
    var hue = EMOTION_HUE[em.emotion] != null ? EMOTION_HUE[em.emotion] : 275;
    // Engagement/intensity brighten + saturate; a receding, thinking face is cooler and dimmer.
    var eng = face.engagement != null ? face.engagement : 0.5;
    var sat = clamp(48 + em.intensity * 34 + eng * 12, 30, 96);
    var lig = clamp(46 + em.jaw * 10 + eng * 10, 30, 74);
    // Throttle + only emit on meaningful change, so themes emerge without flicker.
    var key = em.emotion + ':' + Math.round(sat / 10) + ':' + Math.round(lig / 8);
    var t = now();
    if (key === this._lastKey || t - this._last < 900) return null;
    this._last = t; this._lastKey = key;
    var primary = hsl(hue, sat, lig), accent = hsl(hue + 40, sat, lig + 6),
        warn = hsl(hue - 120, sat, lig), ok = hsl(hue + 140, sat - 6, lig - 6),
        chart5 = hsl(hue + 180, sat, lig);
    var theme = {
      id: 'faice-emergent', name: 'faicey · ' + em.emotion, isDark: true, emotion: em.emotion,
      colors: {
        bg: hsl(hue, 30, 6), surface: hsl(hue, 26, 12), fg: hsl(hue, 20, 92), dim: hsl(hue, 14, 62),
        primary: primary, accent: accent, warn: warn, ok: ok, border: hsl(hue, 20, 22), ring: primary,
        chart1: primary, chart2: accent, chart3: warn, chart4: ok, chart5: chart5
      }
    };
    this.themes.applyTheme(theme);
    return theme;
  };

  // ══════════════════════════════════════════════════════════════════════
  //  Actuator — project senses onto the active substrate as pointer events
  // ══════════════════════════════════════════════════════════════════════
  // The universal glue: head position → a synthetic pointer move, audio peak / jawOpen → a click. Any
  // pointer-reactive substrate (Fabric, automindX, cognitive) responds without bespoke wiring.
  //
  // THIS USED TO DISPATCH ONLY MouseEvent, AND THAT QUIETLY EXCLUDED MOST OF THE LIBRARY. Every
  // substrate written since the `pointermove` convention arrived listens for pointermove and nothing
  // else, so voice and face reached the three ancestors that predate it and no one else. A real device
  // fires the pointer event AND its mouse compatibility event, so the actuator must send both, in that
  // order, and consumers de-duplicate (DVParticipantInput does, by DEDUP ms).
  function emit(target, kind, x, y) {
    if (!target || !target.dispatchEvent) return;
    var init = { clientX: x, clientY: y, bubbles: true, cancelable: true, view: global };
    var PE = global.PointerEvent;
    if (PE) {
      var pk = kind === 'click' ? 'pointerdown' : 'pointermove';
      try {
        target.dispatchEvent(new PE(pk, Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, init)));
        if (kind === 'click') target.dispatchEvent(new PE('pointerup', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, init)));
      } catch (e) {}
    }
    try { target.dispatchEvent(new MouseEvent(kind === 'click' ? 'click' : 'mousemove', init)); } catch (e) {}
  }
  function dispatchMove(target, x, y) { emit(target, 'move', x, y); }
  function dispatchClick(target, x, y) { emit(target, 'click', x, y); }

  // ══════════════════════════════════════════════════════════════════════
  //  Director — the lifecycle-chain sequencer
  // ══════════════════════════════════════════════════════════════════════
  function defaultChain() {
    return [
      { id: 'mindx',     enter: stageMindX,     advanceOn: ['load', 'click'] },
      { id: 'automindx', enter: stageAutomindX, advanceOn: ['dwell:14000', 'click', 'gesture:jawOpen'] },
      { id: 'cognitive', enter: stageCognitive, advanceOn: ['dwell:14000', 'click'] }
    ];
  }
  // ── stage factories: each returns a handle { canvas, target, dismiss(), drive(senses) } ──
  function bgCanvas(host, z) {
    var cv = doc.createElement('canvas');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:' + (z || 0) + ';display:block;pointer-events:auto';
    host.appendChild(cv);
    return cv;
  }
  function stageMindX(host) {
    if (!global.DVMindX) return null;
    var veil = global.DVMindX.mount({ z: 40 });
    return {
      target: host,
      dismiss: function () { veil.dismiss(); },
      drive: function (s) { if (s.state.audio.active) veil.progress(clamp(0.3 + s.state.audio.level * 2, 0, 0.95)); }
    };
  }
  function stageAutomindX(host) {
    if (!global.DVAutomindX) return null;
    if (global.DVThemes) try { global.DVThemes.applyTheme('automindx'); } catch (e) {}
    var cv = bgCanvas(host, 0);
    var h = global.DVAutomindX.mount({ canvas: cv, z: 0 });
    return { target: cv, dismiss: function () { try { h.destroy(); } catch (e) {} try { cv.remove(); } catch (e) {} },
             drive: null };
  }
  function stageCognitive(host) {
    if (!global.DVCognitive || !global.DVCognitive.Field) return null;
    var cv = bgCanvas(host, 0);
    var f = new global.DVCognitive.Field(cv); f.start();
    return { target: cv, dismiss: function () { try { f.stop && f.stop(); } catch (e) {} try { cv.remove(); } catch (e) {} },
             drive: null };
  }

  function Director(opts) {
    Emitter.call(this);
    opts = opts || {};
    this.host = opts.host || (doc && doc.body);
    this.chain = opts.chain || defaultChain();
    this.senses = new Senses();
    this.emergence = new ThemeEmergence(opts.themes);
    this.emergeTheme = opts.emergeTheme !== false;   // face → themes
    this.i = -1; this.stage = null; this._timers = []; this._loaded = (doc && doc.readyState === 'complete');
    this._raf = 0; this._bound = {};
    this._wireSenses();
  }
  Director.prototype = Object.create(Emitter.prototype);
  Director.prototype.constructor = Director;

  Director.prototype._wireSenses = function () {
    var self = this;
    this.senses.on('peak', function (d) { self._advanceIf('peak'); self.emit('peak', d); });
    this.senses.on('gesture', function (d) { self._advanceIf('gesture:' + d.name); self._advanceIf('gesture'); self.emit('gesture', d); });
  };

  Director.prototype.start = function () {
    var self = this;
    // Lifecycle: window 'load' is a first-class advance cue for the mindX veil.
    this._bound.load = function () { self._loaded = true; self._advanceIf('load'); };
    if (this._loaded) setTimeout(this._bound.load, 0);
    else global.addEventListener('load', this._bound.load, { once: true });
    // Per-frame: drive the active stage + let the face emerge themes.
    this._drive();
    this.next();
    return this;
  };

  Director.prototype._drive = function () {
    var self = this;
    this._raf = global.requestAnimationFrame(function () {
      if (self.stage && self.stage.drive) self.stage.drive(self.senses);
      var s = self.senses.state;
      if (self.stage && self.stage.target && s.face.active && s.face.present) {
        var x = s.face.head.x * (global.innerWidth || 1), y = s.face.head.y * (global.innerHeight || 1);
        dispatchMove(self.stage.target, x, y);
      }
      if (self.emergeTheme && s.face.active) { var th = self.emergence.fromFace(s.face); if (th) self.emit('theme', th); }
      self._drive();
    });
  };

  // Move to the next stage; wire its advance cues.
  Director.prototype.next = function () {
    this._clearTimers();
    if (this.stage) { try { this.stage.dismiss(); } catch (e) {} this.stage = null; }
    this.i = (this.i + 1) % this.chain.length;
    var def = this.chain[this.i], self = this;
    var handle = def.enter ? def.enter(this.host, this) : null;
    // Skip stages whose substrate module is absent.
    if (!handle) { if (this.i < this.chain.length - 1) return this.next(); }
    this.stage = handle;
    this.emit('stage', { id: def.id, index: this.i });
    // Arm advance cues.
    (def.advanceOn || []).forEach(function (cue) {
      if (cue === 'click' && self.stage && self.stage.target) {
        var fn = function () { self.next(); };
        self.stage.target.addEventListener('click', fn, { once: true });
        self._timers.push({ off: function () { try { self.stage && self.stage.target.removeEventListener('click', fn); } catch (e) {} } });
      } else if (cue.indexOf('dwell:') === 0) {
        var base = parseInt(cue.slice(6), 10) || 12000;
        // Inflection pacing: pace 0 (quiet/receding/thinking) → up to 1.8× longer dwell;
        // pace 1 (energetic/leaning-in) → down to 0.5× — the participant sets the tempo.
        var scale = 1.8 - self.senses.state.pace * 1.3;
        var ms = Math.round(base * scale);
        var id = setTimeout(function () { self.next(); }, ms);
        self._timers.push({ off: function () { clearTimeout(id); } });
      }
      // 'load', 'peak', 'gesture[:name]' are handled by _advanceIf against the CURRENT stage's cues.
    });
    this._currentCues = def.advanceOn || [];
    return this;
  };

  Director.prototype._advanceIf = function (cue) {
    if (this.stage && this._currentCues && this._currentCues.indexOf(cue) !== -1) this.next();
  };

  Director.prototype.enableSenses = function (opts) {
    var self = this;
    return this.senses.enable(opts).then(function (r) { self.emit('senses', r); return r; });
  };

  Director.prototype._clearTimers = function () { this._timers.forEach(function (t) { try { t.off(); } catch (e) {} }); this._timers = []; };

  Director.prototype.stop = function () {
    this._clearTimers();
    if (this._raf) global.cancelAnimationFrame(this._raf);
    if (this._bound.load) global.removeEventListener('load', this._bound.load);
    if (this.stage) { try { this.stage.dismiss(); } catch (e) {} this.stage = null; }
    this.senses.stop();
  };

  var DVDirector = {
    create: function (opts) { return new Director(opts); },
    Director: Director, Senses: Senses, ThemeEmergence: ThemeEmergence,
    defaultChain: defaultChain, dispatchMove: dispatchMove, dispatchClick: dispatchClick, version: '1.0.0',
    absorbed: 'ollywoo director-ovie (voaice + faicey) + facerig/mediapipe (clean-room)'
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = DVDirector;
  else global.DVDirector = DVDirector;

})(typeof window !== 'undefined' ? window : this);
