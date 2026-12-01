/* ============================================================
   NEON RUSH — 3D endless hyperbike
   three.js r128 · mobile first · no external assets
   ============================================================ */
(function () {
  'use strict';

  var qs = new URLSearchParams(location.search);
  var DEBUG = qs.has('debug');
  var SELFTEST = qs.has('selftest');
  var SHOT = qs.has('shot');

  // детерминированный генератор для скриншотов/тестов: ?seed=7
  if (qs.has('seed')) {
    var _seed = (parseInt(qs.get('seed'), 10) || 1) % 2147483647;
    if (_seed <= 0) _seed += 2147483646;
    Math.random = function () {
      _seed = (_seed * 16807) % 2147483647;
      return (_seed - 1) / 2147483646;
    };
  }

  function $(s) { return document.querySelector(s); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function damp(a, b, l, dt) { return b + (a - b) * Math.exp(-l * dt); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function ri(n) { return Math.floor(Math.random() * n); }
  function fmt(n) { return Math.floor(n).toLocaleString('ru-RU'); }

  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('nr_' + k); return v === null ? d : JSON.parse(v); }
      catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem('nr_' + k, JSON.stringify(v)); } catch (e) { }
    }
  };

  /* ============================================================
     AUDIO — procedural synthwave + sfx (WebAudio, zero assets)
     ============================================================ */
  var SND = (function () {
    var ctx = null, master = null, musicBus = null, sfxBus = null, delay = null;
    var noiseBuf = null, timer = null, step = 0, nextT = 0, playing = false;
    var enabled = store.get('sound', true);
    var BPM = 118, SIX = 60 / BPM / 4;

    function ensure() {
      if (ctx) return ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
      master = ctx.createGain(); master.gain.value = 0.85;
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 26; comp.ratio.value = 5;
      comp.attack.value = 0.004; comp.release.value = 0.2;
      master.connect(comp); comp.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = enabled ? 0.42 : 0;
      musicBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.gain.value = enabled ? 0.6 : 0;
      sfxBus.connect(master);
      delay = ctx.createDelay(1.0);
      delay.delayTime.value = 0.235;
      var fb = ctx.createGain(); fb.gain.value = 0.3;
      var wet = ctx.createGain(); wet.gain.value = 0.5;
      delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(musicBus);
      var len = Math.floor(ctx.sampleRate * 1.0);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return ctx;
    }

    function tone(freq, dur, type, gain, when, opts) {
      if (!ctx) return;
      opts = opts || {};
      var t = (when === undefined || when === null) ? ctx.currentTime : when;
      if (t < ctx.currentTime) t = ctx.currentTime;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type || 'sawtooth';
      o.frequency.setValueAtTime(Math.max(20, freq), t);
      if (opts.to) o.frequency.exponentialRampToValueAtTime(Math.max(18, opts.to), t + dur);
      if (opts.detune) o.detune.value = opts.detune;
      var node = o;
      if (opts.lp) {
        var f = ctx.createBiquadFilter();
        f.type = 'lowpass'; f.frequency.setValueAtTime(opts.lp, t); f.Q.value = opts.q || 0.7;
        o.connect(f); node = f;
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + (opts.atk || 0.006));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      node.connect(g);
      g.connect(opts.bus || sfxBus);
      if (opts.send) { var s = ctx.createGain(); s.gain.value = opts.send; g.connect(s); s.connect(delay); }
      o.start(t); o.stop(t + dur + 0.04);
    }

    function noise(dur, gain, when, opts) {
      if (!ctx || !noiseBuf) return;
      opts = opts || {};
      var t = when || ctx.currentTime;
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.playbackRate.value = opts.rate || 1;
      var f = ctx.createBiquadFilter();
      f.type = opts.type || 'bandpass';
      f.frequency.setValueAtTime(opts.freq || 1600, t);
      if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
      f.Q.value = opts.q || 1.1;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + (opts.atk || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(opts.bus || sfxBus);
      src.start(t); src.stop(t + dur + 0.02);
    }

    function kick(t) {
      tone(150, 0.19, 'sine', 0.55, t, { to: 42, atk: 0.004, bus: musicBus });
      noise(0.03, 0.12, t, { freq: 120, type: 'lowpass', bus: musicBus });
    }
    function snare(t) {
      noise(0.16, 0.2, t, { freq: 2100, q: 1.4, bus: musicBus });
      tone(210, 0.09, 'triangle', 0.1, t, { to: 140, bus: musicBus });
    }
    function hat(t, open) {
      noise(open ? 0.12 : 0.04, open ? 0.075 : 0.05, t, { freq: open ? 7600 : 9000, type: 'highpass', q: 0.6, bus: musicBus });
    }

    var ROOTS = [110.0, 87.31, 130.81, 98.0];
    var CHORDS = [[0, 3, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12]];

    function playStep(x, t) {
      var bar = Math.floor(x / 16) % 4;
      var s = x % 16;
      var root = ROOTS[bar];
      var tones = CHORDS[bar];
      if (s === 0 || s === 8 || s === 11) kick(t);
      if (s === 4 || s === 12) snare(t);
      if (s % 2 === 1) hat(t, s === 15);
      if (s % 4 === 0) {
        tone(root * 0.5, 0.24, 'sawtooth', 0.15, t, { lp: 340, q: 1.1, bus: musicBus, atk: 0.01 });
      }
      if (s % 2 === 0) {
        var order = [0, 2, 3, 1, 2, 3, 0, 2];
        var idx = order[(s / 2) % 8];
        var semi = tones[idx % tones.length] + (idx < 3 ? 0 : 12);
        var f = root * Math.pow(2, semi / 12) * (bar % 2 ? 2 : 2);
        tone(f, 0.13, 'square', 0.055, t, { lp: 2600, bus: musicBus, send: 0.55, atk: 0.004 });
      }
      if (s === 0) {
        for (var i = 0; i < 3; i++) {
          var cf = root * Math.pow(2, tones[i] / 12);
          tone(cf, 3.4, 'triangle', 0.045, t, { lp: 950, bus: musicBus, atk: 0.5, detune: (i - 1) * 7 });
        }
      }
    }

    function schedule() {
      if (!ctx || !playing) return;
      var guard = 0;
      while (nextT < ctx.currentTime + 0.16 && guard++ < 40) {
        playStep(step, nextT);
        nextT += SIX;
        step++;
      }
    }

    return {
      enabled: function () { return enabled; },
      init: function () { ensure(); },
      unlock: function () {
        if (!ensure()) return;
        if (ctx.state === 'suspended') ctx.resume();
      },
      setEnabled: function (on) {
        enabled = !!on; store.set('sound', enabled);
        if (!ctx) return;
        var t = ctx.currentTime;
        musicBus.gain.setTargetAtTime(enabled ? 0.42 : 0, t, 0.06);
        sfxBus.gain.setTargetAtTime(enabled ? 0.6 : 0, t, 0.06);
      },
      setDucked: function (duck) {
        if (!ctx) return;
        musicBus.gain.setTargetAtTime(enabled ? (duck ? 0.12 : 0.42) : 0, ctx.currentTime, 0.15);
      },
      startMusic: function () {
        if (!ensure() || playing) return;
        if (ctx.state === 'suspended') ctx.resume();
        playing = true; step = 0; nextT = ctx.currentTime + 0.12;
        if (timer) clearInterval(timer);
        timer = setInterval(schedule, 25);
      },
      stopMusic: function () {
        playing = false;
        if (timer) { clearInterval(timer); timer = null; }
      },
      coin: function () {
        if (!ctx) return;
        tone(1046, 0.07, 'sine', 0.16);
        tone(1568, 0.11, 'sine', 0.13, ctx.currentTime + 0.055);
      },
      jump: function () {
        if (!ctx) return;
        noise(0.2, 0.14, null, { type: 'bandpass', freq: 500, to: 2600, q: 1.6 });
        tone(220, 0.14, 'triangle', 0.07, null, { to: 620 });
      },
      slide: function () {
        if (!ctx) return;
        noise(0.26, 0.12, null, { type: 'bandpass', freq: 3200, to: 600, q: 1.2 });
      },
      hit: function () {
        if (!ctx) return;
        noise(0.3, 0.3, null, { type: 'lowpass', freq: 1800, to: 200 });
        tone(180, 0.32, 'sawtooth', 0.2, null, { to: 40, lp: 900 });
      },
      over: function () {
        if (!ctx) return;
        var t = ctx.currentTime;
        [440, 392, 311, 233].forEach(function (f, i) {
          tone(f, 0.4, 'triangle', 0.14, t + i * 0.13, { lp: 1200, to: f * 0.8 });
        });
      },
      ui: function () {
        if (!ctx) return;
        tone(740, 0.06, 'square', 0.06, null, { lp: 3000 });
      },
      shield: function () {
        if (!ctx) return;
        var t = ctx.currentTime;
        [523, 659, 784, 1046].forEach(function (f, i) {
          tone(f, 0.16, 'triangle', 0.1, t + i * 0.06, { lp: 3000 });
        });
      }
    };
  })();

  /* ============================================================
     STATE
     ============================================================ */
  var LANES = [-3.4, 0, 3.4];
  var SPAWN_Z = -195;
  var KILL_Z = 18;

  var S = {
    mode: 'menu',
    t: 0,
    speed: 30,
    dist: 0,
    score: 0,
    best: store.get('best', 0),
    shields: 3,
    energy: 0,
    coins: 0,
    lane: 1,
    x: 0,
    y: 0,
    vy: 0,
    lean: 0,
    slideT: 0,
    invuln: 0,
    slow: 0,
    shake: 0,
    countdown: 0,
    dieT: 0,
    rowAcc: 0,
    obstacles: [],
    coinsArr: [],
    quality: store.get('quality', 'auto'),
    pr: 1,
    fpsAcc: 0, fpsN: 0, fps: 60
  };

  function difficulty() { return clamp(S.dist / 2900, 0, 1); }

  /* ============================================================
     THREE — renderer / scene / camera
     ============================================================ */
  var renderer, scene, camera, clock;
  var TX = {};           // textures
  var MAT = {};          // materials
  var GEO = {};          // geometries
  var world = { pylons: [], arches: [], dashes: [], sky: null, sun: null, stars: null, bike: null, bikeInner: null, flames: [], glow: null };
  var particles = null;
  var speedLines = null;

  function initThree() {
    var canvas = $('#c');
    if (!window.THREE) { fail('Не удалось загрузить движок three.js'); return false; }
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas, antialias: true, alpha: false, stencil: false,
        powerPreference: 'high-performance'
      });
    } catch (e) { fail('WebGL не поддерживается: ' + e.message); return false; }

    renderer.setClearColor(0x06030f, 1);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setPixelRatio(applyQuality());

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x1c0836, 0.0105);

    camera = new THREE.PerspectiveCamera(74, 0.45, 0.1, 1200);
    camera.position.set(0, 4.4, 9.2);

    clock = new THREE.Clock();
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 250); });

    buildTextures();
    buildScene();
    return true;
  }

  function fail(msg) {
    var e = $('#err');
    e.style.display = 'block';
    e.textContent = msg + '\n\n' + (navigator.userAgent || '');
  }

  function applyQuality() {
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    var q = S.quality;
    if (q === 'low') return Math.min(1, dpr);
    if (q === 'high') return dpr;
    return Math.min(dpr, 2);
  }

  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    if (w < 2 || h < 2) return;
    var dpr = renderer.getPixelRatio();
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    var portrait = camera.aspect < 1;
    camera.fov = portrait ? 76 : 62;
    camera.updateProjectionMatrix();
    if (world.sky) world.sky.scale.setScalar(1);
    if (DEBUG) document.title = 'NEON RUSH ' + w + 'x' + h + ' dpr' + dpr.toFixed(2);
  }

  /* ---------------- textures ---------------- */
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    draw(g, w, h);
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  function radialSprite(inner, mid, outer) {
    return canvasTex(128, 128, function (g, w, h) {
      var grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      grd.addColorStop(0, inner);
      grd.addColorStop(0.35, mid);
      grd.addColorStop(1, outer);
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    });
  }

  function buildTextures() {
    TX.sky = canvasTex(8, 512, function (g, w, h) {
      var grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0.00, '#080423');
      grd.addColorStop(0.26, '#150a38');
      grd.addColorStop(0.405, '#3a0f5e');
      grd.addColorStop(0.462, '#8d1470');
      grd.addColorStop(0.489, '#ff4f9d');
      grd.addColorStop(0.502, '#ff9d58');
      grd.addColorStop(0.516, '#4a0f4a');
      grd.addColorStop(0.600, '#170829');
      grd.addColorStop(1.00, '#04010c');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      // faint haze bands
      for (var i = 0; i < 5; i++) {
        var y = h * 0.40 + i * 5;
        g.fillStyle = 'rgba(255,140,210,' + (0.05 - i * 0.008) + ')';
        g.fillRect(0, y, w, 2);
      }
    });

    TX.ground = canvasTex(128, 128, function (g, w, h) {
      g.fillStyle = '#08031a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,58,160,0.42)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 1); g.lineTo(w, 1); g.moveTo(1, 0); g.lineTo(1, h); g.stroke();
      g.strokeStyle = 'rgba(63,233,255,0.12)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    });
    TX.ground.wrapS = TX.ground.wrapT = THREE.RepeatWrapping;
    TX.ground.repeat.set(26, 70);

    TX.road = canvasTex(256, 512, function (g, w, h) {
      g.fillStyle = '#171030'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 1400; i++) {
        g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.05) + ')';
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      // subtle cross ties
      g.fillStyle = 'rgba(120,90,200,0.10)';
      for (var yy = 0; yy < h; yy += 64) g.fillRect(0, yy, w, 3);
      // lane hints
      g.shadowColor = '#3fe9ff'; g.shadowBlur = 10;
      g.strokeStyle = 'rgba(120,240,255,0.55)'; g.lineWidth = 4;
      g.setLineDash([34, 78]);
      g.beginPath(); g.moveTo(w / 3, 0); g.lineTo(w / 3, h); g.stroke();
      g.beginPath(); g.moveTo(2 * w / 3, 0); g.lineTo(2 * w / 3, h); g.stroke();
      g.setLineDash([]);
      // edges
      g.shadowColor = '#ff3aa0'; g.shadowBlur = 22;
      g.strokeStyle = 'rgba(255,90,180,1)'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(4, 0); g.lineTo(4, h); g.stroke();
      g.beginPath(); g.moveTo(w - 4, 0); g.lineTo(w - 4, h); g.stroke();
      g.shadowBlur = 0;
    });
    TX.road.wrapS = TX.road.wrapT = THREE.RepeatWrapping;
    TX.road.repeat.set(1, 22);

    TX.stripCyan = canvasTex(64, 8, function (g, w, h) {
      var grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0, 'rgba(63,233,255,0)');
      grd.addColorStop(0.5, 'rgba(150,246,255,0.95)');
      grd.addColorStop(1, 'rgba(63,233,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
    TX.stripPink = canvasTex(64, 8, function (g, w, h) {
      var grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0, 'rgba(255,58,160,0)');
      grd.addColorStop(0.5, 'rgba(255,150,205,0.95)');
      grd.addColorStop(1, 'rgba(255,58,160,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });

    TX.dot = radialSprite('rgba(255,255,255,1)', 'rgba(160,240,255,0.75)', 'rgba(63,233,255,0)');
    TX.sun = canvasTex(256, 256, function (g, w, h) {
      var grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      grd.addColorStop(0, 'rgba(255,244,205,1)');
      grd.addColorStop(0.40, 'rgba(255,155,88,0.95)');
      grd.addColorStop(0.62, 'rgba(255,70,155,0.8)');
      grd.addColorStop(1, 'rgba(255,58,160,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-out';
      for (var y = h * 0.56; y < h; y += 11) {
        g.fillStyle = 'rgba(0,0,0,0.75)';
        g.fillRect(0, y, w, 5);
      }
      g.globalCompositeOperation = 'source-over';
    });
    TX.glow = radialSprite('rgba(120,245,255,0.85)', 'rgba(63,233,255,0.28)', 'rgba(63,233,255,0)');
    TX.glowPink = radialSprite('rgba(255,120,190,0.9)', 'rgba(255,58,160,0.25)', 'rgba(255,58,160,0)');
  }

  /* ---------------- materials / geometry ---------------- */
  function initMaterials() {
    MAT.neonCyan = new THREE.MeshBasicMaterial({ color: 0x4ff0ff });
    MAT.neonPink = new THREE.MeshBasicMaterial({ color: 0xff3aa0 });
    MAT.neonGold = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    MAT.neonWarm = new THREE.MeshBasicMaterial({ color: 0xff8a3d });
    MAT.road = new THREE.MeshStandardMaterial({ map: TX.road, color: 0xffffff, roughness: 0.72, metalness: 0.15 });
    MAT.ground = new THREE.MeshBasicMaterial({ map: TX.ground, color: 0xffffff });
    MAT.block = new THREE.MeshStandardMaterial({ color: 0x2c0714, roughness: 0.32, metalness: 0.35, emissive: 0x8a0026, emissiveIntensity: 0.85 });
    MAT.fence = new THREE.MeshStandardMaterial({ color: 0x3a2405, roughness: 0.4, metalness: 0.3, emissive: 0xff7a1a, emissiveIntensity: 1.0 });
    MAT.gate = new THREE.MeshStandardMaterial({ color: 0x2a0838, roughness: 0.4, metalness: 0.25, emissive: 0xb12bff, emissiveIntensity: 0.95 });
    MAT.hull = new THREE.MeshStandardMaterial({ color: 0x241a44, roughness: 0.28, metalness: 0.85, emissive: 0x10012a, emissiveIntensity: 1 });
    MAT.glass = new THREE.MeshStandardMaterial({ color: 0x0a3346, roughness: 0.08, metalness: 0.9, emissive: 0x0a5f7a, emissiveIntensity: 1.1 });
    MAT.star = new THREE.PointsMaterial({ color: 0xcfe9ff, size: 1.7, sizeAttenuation: true, transparent: true, opacity: 0.9, fog: false, depthWrite: false });
    MAT.edge = new THREE.LineBasicMaterial({ color: 0xff9ad0, transparent: true, opacity: 0.9 });
  }

  /* ---------------- world ---------------- */
  function buildScene() {
    initMaterials();

    var hemi = new THREE.HemisphereLight(0x7f5bff, 0x220d33, 1.05);
    scene.add(hemi);
    var dir = new THREE.DirectionalLight(0xff9ad6, 1.05);
    dir.position.set(-4, 10, 6);
    scene.add(dir);
    var fill = new THREE.DirectionalLight(0x3fe9ff, 0.7);
    fill.position.set(6, 6, -10);
    scene.add(fill);

    // sky dome
    var sky = new THREE.Mesh(
      new THREE.SphereGeometry(560, 24, 18),
      new THREE.MeshBasicMaterial({ map: TX.sky, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    sky.renderOrder = -20;
    scene.add(sky);
    world.sky = sky;

    // sun
    var sun = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TX.sun, color: 0xffffff, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, fog: false, opacity: 0.95
    }));
    sun.scale.set(168, 168, 1);
    sun.position.set(0, 40, -545);
    scene.add(sun);
    world.sun = sun;

    // stars
    var starGeo = new THREE.BufferGeometry();
    var sc = 700, sp = new Float32Array(sc * 3);
    for (var i = 0; i < sc; i++) {
      var r = 380 + Math.random() * 140;
      var th = Math.random() * Math.PI * 2;
      var ph = Math.random() * Math.PI * 0.6;
      sp[i * 3] = Math.cos(th) * Math.cos(ph) * r;
      sp[i * 3 + 1] = Math.sin(ph) * r * 0.9 + 30;
      sp[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * r;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    var stars = new THREE.Points(starGeo, MAT.star);
    scene.add(stars);
    world.stars = stars;

    // mountains
    scene.add(makeRidge(-430, 0x1b0733, 46, 0.0, false));
    scene.add(makeRidge(-380, 0x2a0b4a, 34, 1.7, true));

    // ground
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 1500), MAT.ground);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.35, -560);
    scene.add(ground);

    // road
    var road = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 1500), MAT.road);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, -0.02, -560);
    scene.add(road);

    // neon rails + additive glow strips
    var railGeo = new THREE.BoxGeometry(0.16, 0.12, 1500);
    var railL = new THREE.Mesh(railGeo, MAT.neonCyan);
    railL.position.set(-6.15, 0.08, -560);
    scene.add(railL);
    var railR = new THREE.Mesh(railGeo, MAT.neonPink);
    railR.position.set(6.15, 0.08, -560);
    scene.add(railR);

    var stripGeoC = new THREE.PlaneGeometry(2.6, 1500);
    var stripMatC = new THREE.MeshBasicMaterial({
      map: TX.stripCyan, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true
    });
    var sc1 = new THREE.Mesh(stripGeoC, stripMatC);
    sc1.rotation.x = -Math.PI / 2; sc1.position.set(-6.15, 0.05, -560);
    scene.add(sc1);
    var stripMatP = stripMatC.clone();
    stripMatP.map = TX.stripPink;
    var sc2 = new THREE.Mesh(stripGeoC, stripMatP);
    sc2.rotation.x = -Math.PI / 2; sc2.position.set(6.15, 0.05, -560);
    scene.add(sc2);

    // pylons (instanced)
    GEO.pylon = new THREE.BoxGeometry(0.16, 4.6, 0.16);
    var pylonCount = 34;
    var pylons = new THREE.InstancedMesh(GEO.pylon, new THREE.MeshBasicMaterial({ color: 0xffffff }), pylonCount);
    var m = new THREE.Matrix4();
    var col = new THREE.Color();
    for (var p = 0; p < pylonCount; p++) {
      var side = p % 2 === 0 ? -1 : 1;
      var z = -(p * 12) + 12;
      m.makeTranslation(side * 6.9, 2.2, z);
      pylons.setMatrixAt(p, m);
      col.setHex(side < 0 ? 0x3fe9ff : 0xff3aa0);
      if (pylons.setColorAt) pylons.setColorAt(p, col);
      world.pylons.push({ z: z, side: side });
    }
    pylons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(pylons);
    world.pylonMesh = pylons;

    // arches
    GEO.arch = new THREE.BoxGeometry(1, 1, 1);
    var archCount = 6;
    var arches = new THREE.InstancedMesh(GEO.arch, new THREE.MeshBasicMaterial({ color: 0x8a4dff }), archCount);
    for (var a = 0; a < archCount; a++) {
      var az = -(a * 68) - 20;
      m.makeScale(14.4, 0.1, 0.1);
      m.setPosition(0, 5.6, az);
      arches.setMatrixAt(a, m);
      world.arches.push({ z: az });
    }
    arches.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(arches);
    world.archMesh = arches;

    // road dashes
    GEO.dash = new THREE.BoxGeometry(0.14, 0.02, 2.6);
    var dashCount = 40;
    var dashes = new THREE.InstancedMesh(GEO.dash, new THREE.MeshBasicMaterial({ color: 0xd8f7ff }), dashCount);
    for (var dI = 0; dI < dashCount; dI++) {
      var laneIdx = dI % 2 === 0 ? -1 : 1;
      var dz = -((dI >> 1) * 11) + 10;
      m.makeTranslation(laneIdx * 1.7, 0.035, dz);
      dashes.setMatrixAt(dI, m);
      world.dashes.push({ z: dz, x: laneIdx * 1.7 });
    }
    dashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(dashes);
    world.dashMesh = dashes;

    buildBike();
    buildParticles();
    buildSpeedLines();
  }

  function makeRidge(z, color, amp, phase, outline) {
    var grp = new THREE.Group();
    var segs = 56, width = 900;
    var verts = [], idx = [], top = [];
    for (var i = 0; i <= segs; i++) {
      var x = -width / 2 + width * i / segs;
      var n = Math.sin(i * 0.53 + phase) * 0.55 + Math.sin(i * 1.31 + phase * 2.1) * 0.3 + Math.sin(i * 0.17 + phase) * 0.55;
      var h = amp * (0.45 + 0.55 * Math.abs(n)) * (0.6 + 0.4 * Math.sin(i * 0.09 + phase));
      verts.push(x, -30, 0, x, h, 0);
      top.push(new THREE.Vector3(x, h, 0));
      if (i < segs) {
        var b = i * 2;
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    var mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: color, fog: false, side: THREE.DoubleSide }));
    grp.add(mesh);
    if (outline) {
      var line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(top),
        new THREE.LineBasicMaterial({ color: 0xff5ab0, transparent: true, opacity: 0.75, fog: false })
      );
      grp.add(line);
    }
    grp.position.z = z;
    return grp;
  }

  /* ---------------- bike ---------------- */
  function buildBike() {
    var group = new THREE.Group();
    var inner = new THREE.Group();
    group.add(inner);

    function box(w, h, d, x, y, z, mat) {
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      inner.add(mesh);
      return mesh;
    }

    // main hull
    box(0.92, 0.3, 2.3, 0, 0.62, 0, MAT.hull);
    box(0.62, 0.22, 1.35, 0, 0.5, -0.75, MAT.hull);
    // nose
    var nose = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.0, 4), MAT.hull);
    nose.rotation.x = -Math.PI / 2;
    nose.rotation.y = Math.PI / 4;
    nose.position.set(0, 0.55, -1.55);
    inner.add(nose);
    // canopy
    box(0.52, 0.24, 0.86, 0, 0.83, -0.12, MAT.glass);
    // neon trim
    box(0.96, 0.035, 2.34, 0, 0.47, 0, MAT.neonCyan);
    box(0.07, 0.05, 1.5, 0.47, 0.6, 0.1, MAT.neonPink);
    box(0.07, 0.05, 1.5, -0.47, 0.6, 0.1, MAT.neonPink);
    // fins
    var finL = box(0.1, 0.42, 0.9, -0.55, 0.62, 0.55, MAT.hull);
    finL.rotation.z = 0.35;
    var finR = box(0.1, 0.42, 0.9, 0.55, 0.62, 0.55, MAT.hull);
    finR.rotation.z = -0.35;

    // thrusters
    var thrGeo = new THREE.CylinderGeometry(0.17, 0.2, 0.55, 10);
    var flameGeo = new THREE.ConeGeometry(0.15, 0.9, 8);
    [-0.31, 0.31].forEach(function (x) {
      var thr = new THREE.Mesh(thrGeo, MAT.hull);
      thr.rotation.x = Math.PI / 2;
      thr.position.set(x, 0.6, 0.95);
      inner.add(thr);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 6, 12), MAT.neonCyan);
      ring.position.set(x, 0.6, 1.2);
      inner.add(ring);
      var flame = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({
        color: 0x7df9ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      flame.rotation.x = Math.PI / 2;
      flame.position.set(x, 0.6, 1.55);
      inner.add(flame);
      world.flames.push(flame);
      var fg = new THREE.Sprite(new THREE.SpriteMaterial({
        map: TX.glow, color: 0x8ff4ff, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      }));
      fg.scale.set(1.35, 1.35, 1);
      fg.position.set(x, 0.6, 1.35);
      inner.add(fg);
    });

    // rider
    var torso = box(0.4, 0.5, 0.34, 0, 1.12, 0.22, MAT.hull);
    torso.rotation.x = -0.28;
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), MAT.hull);
    head.position.set(0, 1.44, 0.1);
    inner.add(head);
    var visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.08), MAT.neonCyan);
    visor.position.set(0, 1.45, -0.05);
    inner.add(visor);
    box(0.34, 0.04, 0.4, 0, 0.88, 0.3, MAT.neonPink);

    // underglow
    var glow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 6.4),
      new THREE.MeshBasicMaterial({
        map: TX.glow, color: 0x6ff0ff, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.02;
    group.add(glow);
    world.glow = glow;

    group.position.set(0, 0, 0);
    scene.add(group);
    world.bike = group;
    world.bikeInner = inner;
  }

  /* ---------------- particles ---------------- */
  var PCAP = 260;
  function buildParticles() {
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(PCAP * 3);
    var col = new Float32Array(PCAP * 3);
    for (var i = 0; i < PCAP; i++) {
      pos[i * 3 + 1] = -999;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var mat = new THREE.PointsMaterial({
      size: 0.26, map: TX.dot, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    particles = {
      mesh: pts, geo: geo, pos: pos, col: col,
      vel: new Float32Array(PCAP * 3),
      life: new Float32Array(PCAP),
      max: new Float32Array(PCAP),
      size: new Float32Array(PCAP),
      cursor: 0
    };
  }

  function emit(x, y, z, vx, vy, vz, life, r, g, b) {
    if (!particles) return;
    var i = particles.cursor;
    particles.cursor = (particles.cursor + 1) % PCAP;
    particles.pos[i * 3] = x; particles.pos[i * 3 + 1] = y; particles.pos[i * 3 + 2] = z;
    particles.vel[i * 3] = vx; particles.vel[i * 3 + 1] = vy; particles.vel[i * 3 + 2] = vz;
    particles.life[i] = life; particles.max[i] = life;
    particles.col[i * 3] = r; particles.col[i * 3 + 1] = g; particles.col[i * 3 + 2] = b;
  }

  function updateParticles(dt) {
    if (!particles) return;
    var p = particles, any = false;
    for (var i = 0; i < PCAP; i++) {
      if (p.life[i] <= 0) continue;
      p.life[i] -= dt;
      if (p.life[i] <= 0) { p.pos[i * 3 + 1] = -999; p.col[i * 3] = p.col[i * 3 + 1] = p.col[i * 3 + 2] = 0; continue; }
      any = true;
      p.pos[i * 3] += p.vel[i * 3] * dt;
      p.pos[i * 3 + 1] += p.vel[i * 3 + 1] * dt;
      p.pos[i * 3 + 2] += p.vel[i * 3 + 2] * dt;
      p.vel[i * 3 + 1] -= 1.1 * dt;
      var k = p.life[i] / p.max[i];
      p.col[i * 3] *= (0.965 + 0.03 * k);
      p.col[i * 3 + 1] *= (0.955 + 0.03 * k);
      p.col[i * 3 + 2] *= (0.95 + 0.03 * k);
    }
    p.geo.attributes.position.needsUpdate = true;
    p.geo.attributes.color.needsUpdate = true;
    if (any) p.mesh.visible = true;
  }

  /* ---------------- speed lines ---------------- */
  function buildSpeedLines() {
    var n = 46;
    var pos = new Float32Array(n * 6);
    var data = [];
    for (var i = 0; i < n; i++) {
      data.push({
        x: rnd(-9, 9), y: rnd(0.4, 7), z: rnd(-160, 4), len: rnd(2.5, 7)
      });
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.LineBasicMaterial({
      color: 0x9ef2ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
    });
    var lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    scene.add(lines);
    speedLines = { mesh: lines, geo: geo, pos: pos, data: data, mat: mat };
  }

  function updateSpeedLines(dt, sp) {
    if (!speedLines) return;
    var op = clamp((sp - 46) / 40, 0, 0.75);
    speedLines.mat.opacity = damp(speedLines.mat.opacity, op, 6, dt);
    if (speedLines.mat.opacity < 0.02) { speedLines.mesh.visible = false; return; }
    speedLines.mesh.visible = true;
    var d = speedLines.data, p = speedLines.pos;
    for (var i = 0; i < d.length; i++) {
      var o = d[i];
      o.z += sp * dt * 2.2;
      if (o.z > 8) { o.z = -170; o.x = rnd(-9, 9); o.y = rnd(0.4, 7); }
      p[i * 6] = o.x; p[i * 6 + 1] = o.y; p[i * 6 + 2] = o.z;
      p[i * 6 + 3] = o.x; p[i * 6 + 4] = o.y; p[i * 6 + 5] = o.z - o.len;
    }
    speedLines.geo.attributes.position.needsUpdate = true;
  }

  /* ============================================================
     OBSTACLES + COINS
     ============================================================ */
  var TYPES = {
    block: { hx: 1.2, y0: 0, y1: 2.15 },
    fence: { hx: 1.55, y0: 0, y1: 0.85 },
    gate: { hx: 1.6, y0: 1.05, y1: 2.7 }
  };
  var pools = { block: [], fence: [], gate: [], coin: [] };

  function makeBlockMesh() {
    var g = new THREE.Group();
    var box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.15, 1.3), MAT.block);
    box.position.y = 1.075;
    g.add(box);
    var edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), MAT.edge);
    edges.position.y = 1.075;
    g.add(edges);
    var glow = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 3.0), new THREE.MeshBasicMaterial({
      map: TX.glowPink, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    glow.position.set(0, 1.0, 0.7);
    g.add(glow);
    g.userData.glow = glow;
    return g;
  }

  function makeFenceMesh() {
    var g = new THREE.Group();
    var barGeo = new THREE.BoxGeometry(3.1, 0.42, 0.3);
    var bar = new THREE.Mesh(barGeo, MAT.fence);
    bar.position.y = 0.62;
    g.add(bar);
    var edges = new THREE.LineSegments(new THREE.EdgesGeometry(barGeo), new THREE.LineBasicMaterial({ color: 0xffc46b }));
    edges.position.y = 0.62;
    g.add(edges);
    var postGeo = new THREE.BoxGeometry(0.12, 1.1, 0.12);
    [-1.5, 1.5].forEach(function (x) {
      var p = new THREE.Mesh(postGeo, MAT.neonWarm);
      p.position.set(x, 0.55, 0);
      g.add(p);
    });
    return g;
  }

  function makeGateMesh() {
    var g = new THREE.Group();
    var barGeo = new THREE.BoxGeometry(3.3, 1.5, 0.4);
    var bar = new THREE.Mesh(barGeo, MAT.gate);
    bar.position.y = 1.85;
    g.add(bar);
    var edges = new THREE.LineSegments(new THREE.EdgesGeometry(barGeo), new THREE.LineBasicMaterial({ color: 0xd9a2ff }));
    edges.position.y = 1.85;
    g.add(edges);
    var postGeo = new THREE.BoxGeometry(0.16, 2.7, 0.16);
    [-1.68, 1.68].forEach(function (x) {
      var p = new THREE.Mesh(postGeo, MAT.gate);
      p.position.set(x, 1.35, 0);
      g.add(p);
    });
    return g;
  }

  function makeCoinMesh() {
    var g = new THREE.Group();
    var core = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), MAT.neonGold);
    core.scale.set(1, 1.35, 0.7);
    g.add(core);
    var halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TX.glow, color: 0xffd166, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    halo.scale.set(1.9, 1.9, 1);
    g.add(halo);
    return g;
  }

  function acquire(type) {
    var pool = pools[type];
    var mesh = null;
    for (var i = 0; i < pool.length; i++) {
      if (!pool[i].visible) { mesh = pool[i]; break; }
    }
    if (!mesh) {
      mesh = type === 'coin' ? makeCoinMesh()
        : type === 'block' ? makeBlockMesh()
          : type === 'fence' ? makeFenceMesh() : makeGateMesh();
      scene.add(mesh);
      pool.push(mesh);
    }
    mesh.visible = true;
    return mesh;
  }

  function spawnObstacle(type, lane, z) {
    var t = TYPES[type];
    var mesh = acquire(type);
    mesh.position.set(LANES[lane], 0, z);
    S.obstacles.push({
      type: type, lane: lane, x: LANES[lane], z: z, prevZ: z + 2,
      hx: t.hx, y0: t.y0, y1: t.y1, mesh: mesh
    });
  }

  function spawnCoin(lane, z) {
    var mesh = acquire('coin');
    mesh.position.set(LANES[lane], 1.2, z);
    S.coinsArr.push({ lane: lane, x: LANES[lane], z: z, prevZ: z + 2, mesh: mesh, spin: Math.random() * 6 });
  }

  function spawnRow() {
    var d = difficulty();
    var safe = ri(3);
    var occupied = [false, false, false];

    // challenge inside the safe lane
    var r = Math.random();
    if (r < 0.16) { spawnObstacle('fence', safe, SPAWN_Z); occupied[safe] = true; }
    else if (r < 0.27) { spawnObstacle('gate', safe, SPAWN_Z); occupied[safe] = true; }

    for (var l = 0; l < 3; l++) {
      if (l === safe) continue;
      var p = 0.55 + 0.35 * d;
      if (Math.random() < p) {
        spawnObstacle('block', l, SPAWN_Z);
        occupied[l] = true;
        if (Math.random() < 0.18 + 0.15 * d) spawnObstacle('block', l, SPAWN_Z - 9);
      }
    }

    // coins in a free lane
    var free = [];
    for (var k = 0; k < 3; k++) if (!occupied[k]) free.push(k);
    if (free.length && Math.random() < 0.85) {
      var cl = free[ri(free.length)];
      var n = 2 + ri(3);
      for (var c = 0; c < n; c++) spawnCoin(cl, SPAWN_Z + 7 + c * 5.2);
    }
  }

  function clearObjects() {
    var i;
    for (i = 0; i < S.obstacles.length; i++) S.obstacles[i].mesh.visible = false;
    for (i = 0; i < S.coinsArr.length; i++) S.coinsArr[i].mesh.visible = false;
    S.obstacles.length = 0;
    S.coinsArr.length = 0;
  }

  /* ============================================================
     GAME FLOW
     ============================================================ */
  function resetRun() {
    clearObjects();
    S.score = 0; S.dist = 0; S.speed = 30; S.coins = 0; S.energy = 0;
    S.shields = 3; S.lane = 1; S.x = 0; S.y = 0; S.vy = 0; S.lean = 0;
    S.slideT = 0; S.invuln = 0; S.slow = 0; S.shake = 0;
    S.rowAcc = 0; S.countdown = 2.4; S.dieT = 0;
    particles && particles.life.fill(0);
    if (particles) {
      for (var i = 0; i < PCAP; i++) { particles.pos[i * 3 + 1] = -999; particles.col[i * 3] = particles.col[i * 3 + 1] = particles.col[i * 3 + 2] = 0; }
      particles.geo.attributes.position.needsUpdate = true;
      particles.geo.attributes.color.needsUpdate = true;
    }
  }

  function startGame() {
    SND.unlock();
    SND.startMusic();
    SND.setDucked(false);
    resetRun();
    S.mode = 'countdown';
    setLayer('menu', false);
    setLayer('over', false);
    setLayer('pause', false);
    setLayer('hud', true);
    setLayer('touch', true);
    syncShields();
    syncHUD(true);
    $('#countdown').classList.add('show');
    $('#countdown').textContent = '3';
  }

  function pauseGame() {
    if (S.mode !== 'play' && S.mode !== 'countdown') return;
    S.mode = 'pause';
    SND.setDucked(true);
    setLayer('pause', true);
    setLayer('touch', false);
  }

  function resumeGame() {
    if (S.mode !== 'pause') return;
    S.mode = 'play';
    SND.setDucked(false);
    setLayer('pause', false);
    setLayer('touch', true);
  }

  function toMenu() {
    S.mode = 'menu';
    SND.setDucked(false);
    clearObjects();
    setLayer('pause', false);
    setLayer('over', false);
    setLayer('hud', false);
    setLayer('touch', false);
    setLayer('menu', true);
    $('#menuBest').textContent = fmt(S.best);
    S.score = 0; S.dist = 0; S.shields = 3;
  }

  function die() {
    if (S.mode !== 'play') return;
    S.mode = 'dying';
    S.dieT = 1.0;
    S.shake = 1.2;
    SND.over();
    SND.setDucked(true);
    flash(0.55);
    for (var i = 0; i < 40; i++) {
      emit(S.x, 1.0, 0, rnd(-8, 8), rnd(0, 10), rnd(-4, 8), rnd(0.3, 0.9), 1, 0.45, 0.55);
    }
  }

  function showOver() {
    S.mode = 'over';
    var isRecord = S.score > S.best;
    if (isRecord) { S.best = Math.floor(S.score); store.set('best', S.best); }
    $('#overScore').textContent = fmt(S.score);
    $('#overBest').textContent = fmt(S.best);
    $('#overCoins').textContent = fmt(S.coins);
    $('#overDist').textContent = fmt(S.dist) + ' м';
    $('#newRecord').classList.toggle('hidden', !isRecord);
    $('#menuBest').textContent = fmt(S.best);
    setLayer('over', true);
    setLayer('touch', false);
    setLayer('hud', false);
    SND.setDucked(false);
  }

  function flash(a) {
    var f = $('#flash');
    f.style.opacity = a;
    setTimeout(function () { f.style.opacity = 0; }, 90);
  }

  function buzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { }
  }

  function onHit() {
    if (S.invuln > 0) return;
    S.shields--;
    syncShields();
    S.shake = 0.9;
    S.slow = 0.32;
    S.invuln = 1.7;
    flash(0.4);
    SND.hit();
    buzz(45);
    for (var i = 0; i < 26; i++) {
      emit(S.x, 0.8, 0.3, rnd(-6, 6), rnd(1, 8), rnd(-2, 6), rnd(0.25, 0.7), 1, 0.35, 0.5);
    }
    if (S.shields <= 0) die();
  }

  function collectCoin(c) {
    S.coins++;
    S.energy++;
    S.score += 45;
    SND.coin();
    for (var i = 0; i < 10; i++) {
      emit(c.x, 1.2, c.z, rnd(-3, 3), rnd(0, 5), rnd(-2, 3), rnd(0.2, 0.5), 1, 0.85, 0.35);
    }
    if (S.energy >= 12) {
      S.energy = 0;
      if (S.shields < 3) { S.shields++; syncShields(); SND.shield(); }
    }
    syncHUD();
  }

  /* ============================================================
     INPUT
     ============================================================ */
  function moveLane(dir) {
    if (S.mode !== 'play') return;
    var next = clamp(S.lane + dir, 0, 2);
    if (next === S.lane) { S.shake = Math.max(S.shake, 0.12); return; }
    S.lane = next;
    SND.ui();
  }

  function doJump() {
    if (S.mode !== 'play') return;
    if (S.y > 0.02 || S.slideT > 0.05) return;
    S.vy = 11.6;
    S.y = 0.01;
    SND.jump();
    for (var i = 0; i < 8; i++) emit(S.x + rnd(-0.4, 0.4), 0.1, 0.6, rnd(-1, 1), rnd(1, 4), rnd(1, 4), 0.35, 0.6, 0.9, 1);
  }

  function doSlide() {
    if (S.mode !== 'play') return;
    if (S.y > 0.05) return;
    if (S.slideT > 0.2) return;
    S.slideT = 0.72;
    SND.slide();
  }

  var swipe = null;
  function bindInput() {
    var el = document.body;

    el.addEventListener('touchstart', function (e) {
      if (!e.touches || !e.touches.length) return;
      var target = e.target;
      if (target && target.closest && target.closest('button')) { swipe = null; return; }
      var t = e.touches[0];
      swipe = { x: t.clientX, y: t.clientY, t: performance.now(), done: false, id: t.identifier };
    }, { passive: true });

    el.addEventListener('touchcancel', function () { swipe = null; }, { passive: true });

    el.addEventListener('touchmove', function (e) {
      if (!swipe || swipe.done || !e.touches || !e.touches.length) return;
      var t = e.touches[0];
      var dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
      if (Math.abs(dx) > 34 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        swipe.done = true;
        moveLane(dx > 0 ? 1 : -1);
      } else if (dy < -38 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        swipe.done = true;
        doJump();
      } else if (dy > 38 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        swipe.done = true;
        doSlide();
      }
    }, { passive: true });

    el.addEventListener('touchend', function (e) {
      if (!swipe) return;
      var dt = performance.now() - swipe.t;
      if (!swipe.done && dt < 320) doJump();
      swipe = null;
    }, { passive: true });

    // on-screen buttons
    var tbtns = document.querySelectorAll('.tbtn');
    for (var i = 0; i < tbtns.length; i++) {
      (function (btn) {
        btn.addEventListener('pointerdown', function (e) {
          e.preventDefault();
          e.stopPropagation();
          swipe = null;
          var act = btn.getAttribute('data-act');
          if (act === 'left') moveLane(-1);
          else if (act === 'right') moveLane(1);
          else if (act === 'jump') doJump();
          else if (act === 'slide') doSlide();
        });
      })(tbtns[i]);
    }

    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      var k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') moveLane(-1);
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') moveLane(1);
      else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') { e.preventDefault(); doJump(); }
      else if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); doSlide(); }
      else if (k === 'p' || k === 'P' || k === 'Escape') {
        if (S.mode === 'play') pauseGame(); else if (S.mode === 'pause') resumeGame();
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && (S.mode === 'play' || S.mode === 'countdown')) pauseGame();
      SND.setDucked(document.hidden || S.mode === 'pause' || S.mode === 'over');
    });

    $('#playBtn').addEventListener('click', function () { SND.ui(); startGame(); });
    $('#againBtn').addEventListener('click', function () { SND.ui(); startGame(); });
    $('#menuBtn').addEventListener('click', function () { SND.ui(); toMenu(); });
    $('#toMenuBtn').addEventListener('click', function () { SND.ui(); toMenu(); });
    $('#restartBtn').addEventListener('click', function () { SND.ui(); startGame(); });
    $('#resumeBtn').addEventListener('click', function () { SND.ui(); resumeGame(); });
    $('#pauseBtn').addEventListener('click', function () { SND.ui(); pauseGame(); });

    $('#soundBtn').addEventListener('click', function () {
      var on = !SND.enabled();
      SND.setEnabled(on);
      this.textContent = 'ЗВУК: ' + (on ? 'ВКЛ' : 'ВЫКЛ');
      this.classList.toggle('on', on);
      if (on) SND.startMusic();
    });

    $('#qualBtn').addEventListener('click', function () {
      var order = ['auto', 'high', 'low'];
      S.quality = order[(order.indexOf(S.quality) + 1) % 3];
      store.set('quality', S.quality);
      var label = S.quality === 'auto' ? 'АВТО' : (S.quality === 'high' ? 'ВЫСОКАЯ' : 'ЭКОНОМ');
      this.textContent = 'ГРАФИКА: ' + label;
      renderer.setPixelRatio(applyQuality());
      resize();
      SND.ui();
    });
  }

  /* ============================================================
     UPDATE
     ============================================================ */
  var bikeVis = { scaleY: 1, bob: 0 };
  var camState = { x: 0, y: 4.4, z: 9.2, fov: 76 };

  function updateWorldScroll(dt, sp) {
    var dz = sp * dt; // world moves toward +z
    var i, o;

    // pylons
    for (i = 0; i < world.pylons.length; i++) {
      var p = world.pylons[i];
      p.z += dz;
      if (p.z > 26) p.z -= world.pylons.length / 2 * 12;
      var m = new THREE.Matrix4();
      m.makeTranslation(p.side * 6.9, 2.2, p.z);
      world.pylonMesh.setMatrixAt(i, m);
    }
    world.pylonMesh.instanceMatrix.needsUpdate = true;

    // arches
    for (i = 0; i < world.arches.length; i++) {
      var a = world.arches[i];
      a.z += dz;
      if (a.z > 40) a.z -= world.arches.length * 68;
      var am = new THREE.Matrix4();
      am.makeScale(14.4, 0.1, 0.1);
      am.setPosition(0, 5.6, a.z);
      world.archMesh.setMatrixAt(i, am);
    }
    world.archMesh.instanceMatrix.needsUpdate = true;

    // dashes
    for (i = 0; i < world.dashes.length; i++) {
      var d = world.dashes[i];
      d.z += dz;
      if (d.z > 14) d.z -= world.dashes.length / 2 * 11;
      var dm = new THREE.Matrix4();
      dm.makeTranslation(d.x, 0.035, d.z);
      world.dashMesh.setMatrixAt(i, dm);
    }
    world.dashMesh.instanceMatrix.needsUpdate = true;
  }

  function checkCollisions() {
    var i, o;
    var by0 = S.y + 0.16, by1 = S.y + (S.slideT > 0 ? 0.62 : 1.22);
    for (i = S.obstacles.length - 1; i >= 0; i--) {
      o = S.obstacles[i];
      if (o.z > KILL_Z) {
        o.mesh.visible = false;
        S.obstacles.splice(i, 1);
        continue;
      }
      if (S.invuln > 0) continue;
      if (o.z > 1.5 || o.prevZ < -1.5) continue;
      if (Math.abs(S.x - o.x) > o.hx + 0.42) continue;
      if (by1 <= o.y0 || by0 >= o.y1) continue;
      onHit();
    }
    for (i = S.coinsArr.length - 1; i >= 0; i--) {
      var c = S.coinsArr[i];
      if (c.z > KILL_Z) {
        c.mesh.visible = false;
        S.coinsArr.splice(i, 1);
        continue;
      }
      if (c.z > 1.5 || c.prevZ < -1.8) continue;
      if (Math.abs(S.x - c.x) > 1.35) continue;
      if (S.y > 2.1 || by1 < 0.6) continue;
      c.mesh.visible = false;
      S.coinsArr.splice(i, 1);
      collectCoin(c);
    }
  }

  function updateObstacleZ(dt, sp) {
    var dz = sp * dt;
    var i, o;
    for (i = 0; i < S.obstacles.length; i++) {
      o = S.obstacles[i];
      o.prevZ = o.z;
      o.z += dz;
      o.mesh.position.z = o.z;
      if (o.type === 'block') {
        o.mesh.rotation.y = Math.sin(S.t * 2 + o.z * 0.1) * 0.03;
        if (o.mesh.userData.glow) {
          // не даём свечению «вспыхивать» на весь экран, когда блок пролетает мимо камеры
          o.mesh.userData.glow.material.opacity = 0.5 * clamp((2.2 - o.z) / 4.5, 0, 1);
        }
      }
    }
    for (i = 0; i < S.coinsArr.length; i++) {
      var c = S.coinsArr[i];
      c.prevZ = c.z;
      c.z += dz;
      c.mesh.position.z = c.z;
      c.mesh.rotation.y += dt * 2.6;
      c.mesh.position.y = 1.2 + Math.sin(S.t * 3 + c.spin) * 0.12;
    }
  }

  function step(dt) {
    S.t += dt;

    if (S.mode === 'menu') {
      S.dist += dt * 8;
      var msp = 9;
      updateWorldScroll(dt, msp);
      S.x = damp(S.x, Math.sin(S.t * 0.35) * 2.4, 1.6, dt);
      S.y = Math.sin(S.t * 1.5) * 0.06;
      S.lean = damp(S.lean, Math.cos(S.t * 0.35) * 0.5, 2, dt);
      camera.position.x = damp(camera.position.x, S.x * 0.5, 4, dt);
      camera.position.y = damp(camera.position.y, 3.6, 4, dt);
      camera.lookAt(0, 1.1, -12);
      camera.rotateZ(S.lean * 0.03);
      updateParticles(dt);
      return;
    }

    if (S.mode === 'countdown') {
      S.countdown -= dt;
      var n = Math.ceil(S.countdown);
      var el = $('#countdown');
      var txt = S.countdown <= 0.15 ? 'ПОЕХАЛИ!' : (n <= 0 ? 'ПОЕХАЛИ!' : String(n));
      if (el.textContent !== txt) el.textContent = txt;
      updateWorldScroll(dt, 6);
      updateParticles(dt);
      if (S.countdown <= -0.45) {
        S.mode = 'play';
        el.classList.remove('show');
      }
      return;
    }

    if (S.mode === 'pause') { return; }

    if (S.mode === 'over') {
      S.dist += dt * 4;
      updateWorldScroll(dt, 4);
      updateParticles(dt);
      return;
    }

    if (S.mode === 'dying') {
      S.dieT -= dt;
      S.speed = damp(S.speed, 4, 3, dt);
      var dz = S.speed * dt;
      updateObstacleZ(dt, S.speed);
      updateWorldScroll(dt, S.speed * 0.8);
      updateParticles(dt);
      checkCollisions();
      S.shake = damp(S.shake, 0, 4, dt);
      if (S.dieT <= 0) showOver();
      return;
    }

    // ---------- play ----------
    var d = difficulty();
    S.speed = lerp(32, 78, Math.pow(d, 0.9));
    S.slow = Math.max(0, S.slow - dt);
    var slowK = S.slow > 0 ? 0.34 : 1;
    var sp = S.speed * slowK;

    S.invuln = Math.max(0, S.invuln - dt);
    S.slideT = Math.max(0, S.slideT - dt);
    S.shake = damp(S.shake, 0, 5, dt);

    S.dist += sp * dt;
    S.score += sp * dt * 2.0;

    // movement
    S.x = damp(S.x, LANES[S.lane], 15, dt);
    S.lean = damp(S.lean, clamp((LANES[S.lane] - S.x) * 1.1, -1, 1), 9, dt);

    if (S.y > 0 || S.vy !== 0) {
      S.vy -= 47 * dt;
      S.y += S.vy * dt;
      if (S.y <= 0) { S.y = 0; S.vy = 0; }
    }

    // spawn
    S.rowAcc += sp * dt;
    var gap = S.speed * lerp(1.28, 0.86, d);
    if (S.rowAcc >= gap) { S.rowAcc -= gap; spawnRow(); }
    if (S.rowAcc > gap * 3) S.rowAcc = 0;

    updateObstacleZ(dt, sp);
    updateWorldScroll(dt, sp);
    checkCollisions();
    updateParticles(dt);
    updateSpeedLines(dt, sp);

    // trail particles
    var emitN = sp > 55 ? 2 : 1;
    for (var i = 0; i < emitN; i++) {
      emit(S.x + rnd(-0.34, 0.34), S.y + 0.6, 1.5,
        rnd(-0.6, 0.6), rnd(0, 0.6), rnd(3, 7),
        rnd(0.16, 0.34), 0.35, 0.9, 1);
    }

    syncHUD();
  }

  /* ============================================================
     RENDER
     ============================================================ */
  function render(dt) {
    if (!renderer) return;

    var aspect = camera.aspect;
    var portrait = aspect < 1;
    var baseY = portrait ? 4.45 : 3.75;
    var baseZ = portrait ? 9.3 : 8.8;

    // camera follow
    var sh = S.shake;
    var sx = sh > 0 ? rnd(-sh, sh) * 0.5 : 0;
    var sy = sh > 0 ? rnd(-sh, sh) * 0.4 : 0;

    if (S.mode === 'dying' || S.mode === 'over') {
      baseY += 1.6; baseZ += 3.2;
    }

    camState.x = damp(camState.x, S.x * 0.45 + sx, 9, dt);
    camState.y = damp(camState.y, baseY + S.y * 0.45 + sy, 9, dt);
    camState.z = damp(camState.z, baseZ, 6, dt);

    camera.position.set(camState.x, camState.y, camState.z);
    camera.lookAt(S.x * 0.32, 1.75 + S.y * 0.42, -12);
    camera.rotateZ(S.lean * 0.045);

    var targetFov = (portrait ? 76 : 62) + (S.speed - 32) * 0.14;
    if (Math.abs(targetFov - camState.fov) > 0.05) {
      camState.fov = damp(camState.fov, targetFov, 3, dt);
      camera.fov = camState.fov;
      camera.updateProjectionMatrix();
    }

    // bike
    var bike = world.bike;
    bike.position.set(S.x, S.y, 0);
    bike.rotation.z = -S.lean * 0.32;
    bike.rotation.x = clamp(-S.vy * 0.012, -0.14, 0.14);
    bikeVis.bob = Math.sin(S.t * 7.5) * 0.025;
    bikeVis.scaleY = damp(bikeVis.scaleY, S.slideT > 0 ? 0.62 : 1, 16, dt);
    world.bikeInner.position.y = bikeVis.bob;
    world.bikeInner.scale.y = bikeVis.scaleY;

    var flick = 0.82 + Math.random() * 0.35;
    for (var i = 0; i < world.flames.length; i++) {
      world.flames[i].scale.set(1, 1 + Math.random() * 0.15, (S.speed / 40) * flick);
    }
    if (world.glow) {
      var gk = 0.44 + (S.mode === 'play' ? 0.2 : 0.04) + Math.sin(S.t * 6) * 0.05;
      world.glow.material.opacity = gk;
      world.glow.scale.set(1 + S.speed * 0.004, 1, 1);
    }

    // sky follows
    if (world.sky) { world.sky.position.set(camera.position.x * 0.9, 0, camera.position.z * 0.2 - 60); }
    if (world.stars) { world.stars.rotation.y = S.t * 0.006; world.stars.position.set(camera.position.x * 0.5, 0, camera.position.z * 0.3 - 40); }
    if (world.sun) { world.sun.position.x = camera.position.x * 0.6; }

    // road scroll
    if (MAT.road && MAT.road.map) MAT.road.map.offset.y = -S.dist / 68;
    if (MAT.ground && MAT.ground.map) MAT.ground.map.offset.y = -S.dist / 24;

    // invulnerability blink
    if (S.mode === 'play' && S.invuln > 0) {
      world.bikeInner.visible = Math.floor(S.invuln * 14) % 2 === 0;
    } else {
      world.bikeInner.visible = true;
    }

    renderer.render(scene, camera);
  }

  /* ============================================================
     UI HELPERS
     ============================================================ */
  function setLayer(id, show) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle('hidden', !show);
  }

  function syncShields() {
    var box = $('#shields');
    if (box.children.length !== 3) {
      box.innerHTML = '';
      for (var i = 0; i < 3; i++) {
        var d = document.createElement('div');
        d.className = 'sh';
        box.appendChild(d);
      }
    }
    for (var k = 0; k < 3; k++) {
      box.children[k].classList.toggle('off', k >= S.shields);
    }
  }

  var lastScore = -1, lastSpeed = -1;
  function syncHUD(force) {
    var sc = Math.floor(S.score);
    if (force || sc !== lastScore) {
      $('#score').textContent = fmt(sc);
      lastScore = sc;
    }
    var kmh = Math.floor(S.speed * 3.6);
    if (force || kmh !== lastSpeed) {
      $('#speed').textContent = kmh;
      lastSpeed = kmh;
    }
    $('#energyFill').style.width = Math.min(100, (S.energy / 12) * 100) + '%';
  }

  /* ============================================================
     MAIN LOOP
     ============================================================ */
  var lastTs = 0, fpsT = 0, fpsN = 0;

  function frame(ts) {
    requestAnimationFrame(frame);
    var t = ts / 1000;
    var dt = lastTs ? t - lastTs : 0.016;
    lastTs = t;
    if (dt > 0.06) dt = 0.06;
    if (dt < 0) dt = 0;

    if (!S.freeze) {
      step(dt);
    } else {
      dt = 1 / 60;
    }
    render(dt);

    // fps sampling + adaptive quality
    fpsT += dt; fpsN++;
    if (fpsT >= 1.0) {
      S.fps = fpsN / fpsT;
      if (DEBUG) console.log('fps', S.fps.toFixed(1), 'pr', renderer.getPixelRatio().toFixed(2));
      if (S.quality === 'auto' && S.fps < 45 && renderer.getPixelRatio() > 1.01) {
        renderer.setPixelRatio(Math.max(1, renderer.getPixelRatio() - 0.25));
        resize();
      }
      fpsT = 0; fpsN = 0;
    }
  }

  /* ============================================================
     SELF TEST (headless verification)
     ============================================================ */
  function selfTest() {
    var out = [];
    var res = { pass: false, frames: 0, hits: 0, coins: 0, maxObs: 0, score: 0, err: null };
    try {
      startGame();
      S.countdown = 0;
      S.mode = 'play';
      var frames = 60 * 90;
      for (var i = 0; i < frames; i++) {
        if (i % 24 === 0) {
          var r = Math.random();
          if (r < 0.5) moveLane(Math.random() < 0.5 ? -1 : 1);
          else if (r < 0.72) doJump();
          else if (r < 0.86) doSlide();
        }
        step(1 / 60);
        res.maxObs = Math.max(res.maxObs, S.obstacles.length);
        if (S.mode === 'dying' || S.mode === 'over') {
          out.push('game over at frame ' + i + ' (shields broken)');
          S.mode = 'play'; S.shields = 99; S.invuln = 0; S.dieT = 0;
        }
        res.frames = i + 1;
      }
      res.score = Math.floor(S.score);
      res.coins = S.coins;
      res.hits = 3 - S.shields;
      res.pass = res.frames === frames && res.score > 1000 && res.maxObs > 0;
      out.push('frames=' + res.frames + ' score=' + res.score + ' coins=' + res.coins + ' maxObstacles=' + res.maxObs + ' dist=' + Math.floor(S.dist));
    } catch (e) {
      res.err = e.message + '\n' + (e.stack || '');
      out.push('ERROR: ' + res.err);
    }
    var el = document.getElementById('selftest');
    el.style.display = 'block';
    el.textContent = (res.pass ? 'SELFTEST PASS\n' : 'SELFTEST FAIL\n') + out.join('\n');
    document.title = res.pass ? 'SELFTEST:PASS' : 'SELFTEST:FAIL';
    window.__test = res;
    return res;
  }

  /* ============================================================
     UI TEST (headless verification of DOM flow)
     ============================================================ */
  function uiTest() {
    var log = [], ok = true;
    function chk(n, c) { log.push((c ? 'ok   ' : 'FAIL ') + n); if (!c) ok = false; }
    function vis(id) { var e = document.getElementById(id); return !!e && !e.classList.contains('hidden'); }
    function inside(el) {
      if (!el) return false;
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top >= -1 && r.left >= -1 &&
        r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1;
    }
    function num(sel) { return parseInt(($(sel).textContent || '0').replace(/[^0-9]/g, '') || '0', 10); }

    try {
      chk('menu shown', vis('menu'));
      chk('hud hidden at start', !vis('hud'));
      chk('play button inside viewport', inside($('#playBtn')));
      chk('no horizontal overflow', document.documentElement.scrollWidth <= window.innerWidth + 1);

      startGame();
      chk('menu hidden after start', !vis('menu'));
      chk('hud shown', vis('hud'));
      chk('countdown visible', $('#countdown').classList.contains('show'));

      for (var i = 0; i < 60 * 4; i++) step(1 / 60);
      chk('state play after countdown', S.mode === 'play');
      chk('countdown hidden', !$('#countdown').classList.contains('show'));
      chk('score hud > 0', num('#score') > 0);
      chk('speed hud > 0', num('#speed') > 0);

      var off0 = document.querySelectorAll('#shields .sh.off').length;
      S.invuln = 0;
      onHit();
      chk('hit consumes shield', document.querySelectorAll('#shields .sh.off').length === off0 + 1);
      chk('hit triggers slow-mo', S.slow > 0);

      pauseGame();
      chk('pause panel shown', vis('pause'));
      chk('pause panel inside', inside($('#pause .panel')));
      resumeGame();
      chk('pause panel hidden', !vis('pause'));

      S.shields = 1; S.invuln = 0;
      onHit();
      chk('zero shields -> dying', S.mode === 'dying');
      for (var j = 0; j < 150; j++) step(1 / 60);
      chk('game over panel shown', vis('over'));
      chk('game over score filled', num('#overScore') > 0);
      chk('game over panel inside', inside($('#over .panel')));
      chk('best score persisted', S.best > 0);

      $('#againBtn').click();
      chk('restart works', S.mode === 'countdown' || S.mode === 'play');
      chk('over hidden after restart', !vis('over'));

      pauseGame(); $('#toMenuBtn').click();
      chk('back to menu', vis('menu'));
      chk('no vertical page overflow', document.documentElement.scrollHeight <= window.innerHeight + 2);
    } catch (e) {
      log.push('ERROR ' + e.message + ' @ ' + (e.stack || '').split('\n')[1]);
      ok = false;
    }

    var el = $('#selftest');
    el.style.display = 'block';
    el.textContent = (ok ? 'UITEST PASS' : 'UITEST FAIL') + '\n' + log.join('\n') +
      '\nviewport ' + window.innerWidth + 'x' + window.innerHeight;
    document.title = ok ? 'UITEST:PASS' : 'UITEST:FAIL';
    return ok;
  }

  /* ============================================================
     BOOT
     ============================================================ */
  function boot() {
    if (!initThree()) return;
    bindInput();
    $('#menuBest').textContent = fmt(S.best);
    syncShields();
    $('#soundBtn').textContent = 'ЗВУК: ' + (SND.enabled() ? 'ВКЛ' : 'ВЫКЛ');
    $('#soundBtn').classList.toggle('on', SND.enabled());
    var ql = S.quality === 'auto' ? 'АВТО' : (S.quality === 'high' ? 'ВЫСОКАЯ' : 'ЭКОНОМ');
    $('#qualBtn').textContent = 'ГРАФИКА: ' + ql;

    window.addEventListener('resize', function () { resize(); });

    if (SELFTEST) {
      selfTest();
      return;
    }

    if (qs.has('uitest')) {
      uiTest();
      return;
    }

    if (qs.has('mshot')) {
      S.mode = 'menu';
      for (var mi = 0; mi < 120; mi++) step(1 / 60);
      S.freeze = true;
      requestAnimationFrame(frame);
      return;
    }

    if (SHOT) {
      var secs = parseFloat(qs.get('shot') || '6') || 6;
      startGame();
      S.countdown = 0;
      S.mode = 'play';
      S.shields = 99;
      var n = Math.floor(60 * secs);
      for (var i = 0; i < n; i++) step(1 / 60);
      S.mode = 'play';
      $('#countdown').classList.remove('show');
      S.freeze = true;
      requestAnimationFrame(frame);
      return;
    }

    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.__nr = {
    S: S, step: step, startGame: startGame, selfTest: selfTest, uiTest: uiTest,
    moveLane: moveLane, doJump: doJump, doSlide: doSlide, damage: onHit
  };
})();
