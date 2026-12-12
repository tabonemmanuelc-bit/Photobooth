/* Snapbooth - a photo booth that runs entirely in the browser.
   No uploads, no accounts, no tracking. */
(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ------------------------------------------------------------------ */
  /* Config                                                              */
  /* ------------------------------------------------------------------ */
  const LAYOUTS = {
    strip4: { n: 4, cols: 1, cw: 520, ch: 390 },
    strip3: { n: 3, cols: 1, cw: 520, ch: 390 },
    grid4:  { n: 4, cols: 2, cw: 400, ch: 300 },
  };
  const PAD = 40, GAP = 24, FOOTER = 130;
  const PHOTO_W = 1024, PHOTO_H = 768;           // 4:3 capture size

  const COLORS = [
    ['Paper white', '#fffdf8'], ['Ink', '#12172b'], ['Coral', '#ff8a8a'], ['Sky', '#9fd0ff'],
    ['Mint', '#a8ecc9'], ['Butter', '#ffe58a'], ['Lilac', '#cdb9ff'], ['Blush', '#ffc9df'],
  ];

  // css = live filter; fb = fallback for browsers without canvas filter support; ov = overlays
  const EFFECTS = {
    original: { name: 'Original', dot: 'linear-gradient(135deg,#ffd23f,#ff6b6b)', css: 'none', fb: null, ov: [] },
    noir:     { name: 'Noir', dot: 'linear-gradient(135deg,#fff,#222)', css: 'grayscale(1) contrast(1.15)', fb: { gray: 1, contrast: 1.15 }, ov: ['grain'] },
    vintage:  { name: 'Vintage', dot: 'linear-gradient(135deg,#e8c48a,#8a5a2b)', css: 'sepia(.55) contrast(1.05) saturate(1.2) brightness(1.05)', fb: { sepia: .55, contrast: 1.05, saturate: 1.2, brightness: 1.05 }, ov: ['leak', 'vignette'] },
    dreamy:   { name: 'Dreamy', dot: 'linear-gradient(135deg,#ffd6ea,#e3d1ff)', css: 'brightness(1.1) contrast(.92) saturate(1.3) blur(.8px)', fb: { brightness: 1.1, contrast: .92, saturate: 1.3 }, ov: ['pinkglow'] },
    ice:      { name: 'Ice', dot: 'linear-gradient(135deg,#d9f1ff,#6aa9ff)', css: 'saturate(1.1) hue-rotate(12deg) brightness(1.05) contrast(1.05)', fb: { saturate: 1.1, brightness: 1.05, contrast: 1.05 }, ov: ['icetint'] },
    pop:      { name: 'Pop', dot: 'linear-gradient(135deg,#ff3d81,#ffd23f)', css: 'contrast(1.35) saturate(1.8)', fb: { contrast: 1.35, saturate: 1.8 }, ov: [] },
    film:     { name: 'Film', dot: 'linear-gradient(135deg,#d7c9a8,#4a5a45)', css: 'sepia(.25) contrast(1.15) saturate(.9)', fb: { sepia: .25, contrast: 1.15, saturate: .9 }, ov: ['grain', 'vignette'] },
    sparkle:  { name: 'Sparkle', dot: 'linear-gradient(135deg,#fff7c2,#ffd23f)', css: 'brightness(1.05) saturate(1.2)', fb: { brightness: 1.05, saturate: 1.2 }, ov: ['sparkles'] },
  };

  const STICKERS = ['❤️', '💖', '✨', '⭐', '🌸', '🦋', '🎀', '😎', '🥰', '🎈', '🍓', '🌈', '☁️', '🐱', '🔥', '🎉', '🍒', '👑', '🌙', '💌'];
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */
  const state = {
    step: 'frame',
    layout: 'strip4',
    color: COLORS[0][1],
    footer: 'SNAPBOOTH',
    showDate: true,
    effect: 'original',
    timer: 3,
    mirror: true,
    sound: true,
    facing: 'user',
    photos: [],            // array of canvases (PHOTO_W x PHOTO_H), index = slot
    retakeIndex: null,
    busy: false,
    stickers: [],          // {e, x, y, size, rot}
    selected: -1,
    stream: null,
    raf: 0,
  };

  const hasCtxFilter = (() => {
    try { return 'filter' in document.createElement('canvas').getContext('2d'); } catch (_) { return false; }
  })();

  /* ------------------------------------------------------------------ */
  /* Elements                                                            */
  /* ------------------------------------------------------------------ */
  const el = {
    steps: [...document.querySelectorAll('#steps li')],
    sections: {
      frame: $('#step-frame'), shoot: $('#step-shoot'), decorate: $('#step-decorate'),
    },
    swatches: $('#swatches'), footerText: $('#footerText'), showDate: $('#showDate'),
    framePreview: $('#framePreview'), toShoot: $('#toShoot'),
    video: $('#video'), cam: $('#cam'), countdown: $('#countdown'), flash: $('#flash'),
    camError: $('#camError'), camErrorText: $('#camErrorText'), retryCam: $('#retryCam'),
    progress: $('#progressText'), effects: $('#effects'), timer: $('#timer'), mirror: $('#mirror'),
    sound: $('#sound'), flip: $('#flip'), thumbs: $('#thumbs'), shootBtn: $('#shootBtn'),
    continueBtn: $('#continueBtn'), upload: $('#upload'), upload2: $('#upload2'), backToFrame: $('#backToFrame'),
    strip: $('#strip'), stripWrap: $('#stripWrap'), stickers: $('#stickers'),
    selHint: $('#selHint'), selTools: $('#selTools'), sSize: $('#sSize'), sRot: $('#sRot'),
    sFwd: $('#sFwd'), sDel: $('#sDel'), download: $('#download'), share: $('#share'),
    clearStickers: $('#clearStickers'), retake: $('#retake'), again: $('#again'), status: $('#status'),
  };
  const camCtx = el.cam.getContext('2d');

  /* ------------------------------------------------------------------ */
  /* Helpers: geometry, drawing                                          */
  /* ------------------------------------------------------------------ */
  function geometry() {
    const L = LAYOUTS[state.layout];
    const rows = Math.ceil(L.n / L.cols);
    const W = PAD * 2 + L.cols * L.cw + (L.cols - 1) * GAP;
    const H = PAD + rows * L.ch + (rows - 1) * GAP + FOOTER;
    const cells = [];
    for (let i = 0; i < L.n; i++) {
      const c = i % L.cols, r = Math.floor(i / L.cols);
      cells.push({ x: PAD + c * (L.cw + GAP), y: PAD + r * (L.ch + GAP), w: L.cw, h: L.ch });
    }
    return { W, H, cells, n: L.n };
  }

  function luminance(hex) {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4);
    });
    return .2126 * r + .7152 * g + .0722 * b;
  }

  function dateString() {
    const d = new Date();
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Draw the photo canvas into a cell, cropping to fill (like object-fit: cover)
  function drawCover(ctx, src, sw, sh, x, y, w, h) {
    const sr = sw / sh, dr = w / h;
    let sx = 0, sy = 0, cw = sw, ch = sh;
    if (sr > dr) { cw = sh * dr; sx = (sw - cw) / 2; } else { ch = sw / dr; sy = (sh - ch) / 2; }
    ctx.drawImage(src, sx, sy, cw, ch, x, y, w, h);
  }

  function drawStrip(ctx, opts = {}) {
    const g = geometry();
    const { W, H, cells } = g;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = state.color;
    ctx.fillRect(0, 0, W, H);

    const dark = luminance(state.color) < .35;
    cells.forEach((c, i) => {
      ctx.save();
      roundRect(ctx, c.x, c.y, c.w, c.h, 6);
      ctx.clip();
      const photo = state.photos[i];
      if (photo) {
        drawCover(ctx, photo, photo.width, photo.height, c.x, c.y, c.w, c.h);
      } else {
        ctx.fillStyle = dark ? 'rgba(255,255,255,.12)' : 'rgba(18,23,43,.10)';
        ctx.fillRect(c.x, c.y, c.w, c.h);
        ctx.fillStyle = dark ? 'rgba(255,255,255,.35)' : 'rgba(18,23,43,.35)';
        ctx.font = '700 64px "DM Sans",system-ui,sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), c.x + c.w / 2, c.y + c.h / 2);
      }
      ctx.restore();
    });

    // footer
    const ink = dark ? '#fffdf8' : '#1b2240';
    ctx.fillStyle = ink;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const text = (state.footer || '').trim();
    let y = H - FOOTER + 62;
    if (text) {
      ctx.font = '400 44px "Bagel Fat One","Arial Rounded MT Bold","Trebuchet MS",sans-serif';
      ctx.fillText(text, W / 2, y);
      y += 40;
    }
    if (state.showDate) {
      ctx.font = '500 26px "DM Sans",system-ui,sans-serif';
      ctx.globalAlpha = .7;
      ctx.fillText(dateString(), W / 2, text ? y : H - FOOTER + 78);
      ctx.globalAlpha = 1;
    }

    // stickers
    state.stickers.forEach((s, i) => {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate((s.rot * Math.PI) / 180);
      ctx.font = `${s.size}px ${EMOJI_FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.e, 0, 0);
      if (opts.selection && i === state.selected) {
        const r = s.size * .62;
        ctx.setLineDash([12, 9]); ctx.lineWidth = 4; ctx.strokeStyle = '#ff6b6b';
        ctx.strokeRect(-r, -r, r * 2, r * 2);
      }
      ctx.restore();
    });
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Effects                                                             */
  /* ------------------------------------------------------------------ */
  const grainCanvas = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); const d = x.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.random() * 255;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    return c;
  })();

  const OVERLAYS = {
    vignette(ctx, w, h) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .35, w / 2, h / 2, Math.max(w, h) * .72);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    },
    grain(ctx, w, h) {
      ctx.save(); ctx.globalAlpha = .13; ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = ctx.createPattern(grainCanvas, 'repeat'); ctx.fillRect(0, 0, w, h); ctx.restore();
    },
    leak(ctx, w, h) {
      const g = ctx.createLinearGradient(w, 0, w * .35, h * .6);
      g.addColorStop(0, 'rgba(255,140,60,.42)'); g.addColorStop(1, 'rgba(255,140,60,0)');
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.restore();
    },
    pinkglow(ctx, w, h) {
      const g = ctx.createRadialGradient(w / 2, h * .45, 0, w / 2, h * .45, Math.max(w, h) * .7);
      g.addColorStop(0, 'rgba(255,170,205,.32)'); g.addColorStop(1, 'rgba(255,170,205,.05)');
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.restore();
    },
    icetint(ctx, w, h) {
      ctx.save(); ctx.globalAlpha = .16; ctx.fillStyle = '#6aa9ff'; ctx.fillRect(0, 0, w, h); ctx.restore();
    },
    sparkles(ctx, w, h, t) {
      const pts = [[.12, .18, 1], [.82, .14, .8], [.9, .5, 1.1], [.2, .7, .7], [.65, .82, 1], [.42, .1, .6], [.08, .46, .6], [.75, .66, .7]];
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      pts.forEach(([px, py, s], i) => {
        const tw = .55 + .45 * Math.sin(t / 380 + i * 1.7);
        const r = Math.min(w, h) * .05 * s * (.7 + tw * .5);
        const x = px * w, y = py * h;
        ctx.globalAlpha = .45 + tw * .5; ctx.fillStyle = '#fff6b0';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4, rr = k % 2 ? r * .22 : r;
          ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        ctx.closePath(); ctx.fill();
      });
      ctx.restore();
    },
  };

  function applyFallback(ctx, w, h, f) {
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    const br = f.brightness ?? 1, ct = f.contrast ?? 1, sat = f.saturate ?? 1, sp = f.sepia ?? 0, gr = f.gray ?? 0;
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i] * br, g = d[i + 1] * br, b = d[i + 2] * br;
      r = (r - 128) * ct + 128; g = (g - 128) * ct + 128; b = (b - 128) * ct + 128;
      const l = .2126 * r + .7152 * g + .0722 * b;
      r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
      if (sp) {
        const sr = .393 * r + .769 * g + .189 * b, sg = .349 * r + .686 * g + .168 * b, sb = .272 * r + .534 * g + .131 * b;
        r = r + (sr - r) * sp; g = g + (sg - g) * sp; b = b + (sb - b) * sp;
      }
      if (gr) { const l2 = .2126 * r + .7152 * g + .0722 * b; r = r + (l2 - r) * gr; g = g + (l2 - g) * gr; b = b + (l2 - b) * gr; }
      d[i] = r < 0 ? 0 : r > 255 ? 255 : r; d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g; d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
    ctx.putImageData(img, 0, 0);
  }

  // One code path for both the live preview and the saved photo.
  function renderPhoto(ctx, src, sw, sh, w, h, effectId, mirror, t) {
    const eff = EFFECTS[effectId] || EFFECTS.original;
    const sr = sw / sh, dr = w / h;
    let sx = 0, sy = 0, cw = sw, ch = sh;
    if (sr > dr) { cw = sh * dr; sx = (sw - cw) / 2; } else { ch = sw / dr; sy = (sh - ch) / 2; }
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    if (mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    if (hasCtxFilter) {
      ctx.filter = eff.css;
      ctx.drawImage(src, sx, sy, cw, ch, 0, 0, w, h);
      ctx.filter = 'none';
      ctx.restore();
    } else {
      ctx.drawImage(src, sx, sy, cw, ch, 0, 0, w, h);
      ctx.restore();
      if (eff.fb) applyFallback(ctx, w, h, eff.fb);
    }
    eff.ov.forEach((name) => OVERLAYS[name](ctx, w, h, t || 0));
  }

  /* ------------------------------------------------------------------ */
  /* Navigation                                                          */
  /* ------------------------------------------------------------------ */
  const ORDER = ['frame', 'shoot', 'decorate'];

  function go(step, opts = {}) {
    state.step = step;
    Object.entries(el.sections).forEach(([k, node]) => { node.hidden = k !== step; });
    const idx = ORDER.indexOf(step);
    el.steps.forEach((li) => {
      const key = li.dataset.step;
      const i = key === 'save' ? 2 : ORDER.indexOf(key);
      li.classList.toggle('on', key === 'save' ? false : i === idx);
      li.classList.toggle('done', i < idx);
      li.removeAttribute('aria-current');
    });
    const current = el.steps[Math.min(idx, 2)];
    current.setAttribute('aria-current', 'step');
    window.scrollTo({ top: 0, behavior: 'auto' });

    if (step === 'shoot') { startCamera(); renderThumbs(); updateShootUI(); startLoop(); } else { stopCamera(); stopLoop(); }
    if (step === 'frame') drawFramePreview();
    if (step === 'decorate') {
      redrawStrip(); renderSelectionUI();
      if (opts.develop && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.stripWrap.classList.add('dev');
        setTimeout(() => el.stripWrap.classList.remove('dev'), 2500);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Step 1: strip                                                       */
  /* ------------------------------------------------------------------ */
  function buildSwatches() {
    COLORS.forEach(([name, hex]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'swatch'; b.style.background = hex; b.title = name;
      b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', String(hex === state.color));
      b.addEventListener('click', () => setColor(hex));
      el.swatches.appendChild(b);
    });
    const custom = document.createElement('label');
    custom.className = 'swatch custom'; custom.title = 'Pick any color';
    custom.innerHTML = '<span class="sr-only">Pick any color</span><input type="color" value="#ffffff" aria-label="Pick any color" />';
    custom.querySelector('input').addEventListener('input', (e) => setColor(e.target.value));
    el.swatches.appendChild(custom);
  }
  function setColor(hex) {
    state.color = hex;
    el.swatches.querySelectorAll('.swatch:not(.custom)').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.style.background && rgbToHex(b.style.background) === hex.toLowerCase()));
    });
    drawFramePreview();
    if (state.step === 'decorate') redrawStrip();
  }
  function rgbToHex(rgb) {
    const m = rgb.match(/\d+/g); if (!m) return rgb;
    return '#' + m.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('');
  }
  function drawFramePreview() {
    const g = geometry();
    el.framePreview.width = g.W; el.framePreview.height = g.H;
    const ctx = el.framePreview.getContext('2d');
    const saved = state.stickers; state.stickers = [];
    drawStrip(ctx, {});
    state.stickers = saved;
  }

  /* ------------------------------------------------------------------ */
  /* Step 2: camera + capture                                            */
  /* ------------------------------------------------------------------ */
  async function startCamera() {
    stopCamera();
    el.camError.hidden = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCamError('This browser can’t open the camera. Try a recent Chrome, Edge, Firefox or Safari, and make sure the page uses https.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: state.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
      });
      if (state.step !== 'shoot') { stream.getTracks().forEach((t) => t.stop()); return; }
      state.stream = stream;
      el.video.srcObject = stream;
      await el.video.play().catch(() => {});
    } catch (err) {
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      showCamError(denied
        ? 'Camera access is blocked. Allow the camera for this site in your browser’s address bar, then try again. You can also upload photos instead.'
        : 'No camera was found. Connect one and try again, or upload photos instead.');
    }
    updateShootUI();
  }
  function stopCamera() {
    if (state.stream) { state.stream.getTracks().forEach((t) => t.stop()); state.stream = null; }
    el.video.srcObject = null;
  }
  function showCamError(msg) { el.camErrorText.textContent = msg; el.camError.hidden = false; updateShootUI(); }
  const camReady = () => !!state.stream && el.video.readyState >= 2 && el.video.videoWidth > 0;

  function startLoop() {
    cancelAnimationFrame(state.raf);
    const loop = (t) => {
      if (state.step !== 'shoot') return;
      if (camReady()) {
        renderPhoto(camCtx, el.video, el.video.videoWidth, el.video.videoHeight, el.cam.width, el.cam.height, state.effect, state.mirror, t);
      } else {
        camCtx.fillStyle = '#0a0d1a'; camCtx.fillRect(0, 0, el.cam.width, el.cam.height);
      }
      state.raf = requestAnimationFrame(loop);
    };
    state.raf = requestAnimationFrame(loop);
  }
  function stopLoop() { cancelAnimationFrame(state.raf); }

  function buildEffects() {
    Object.entries(EFFECTS).forEach(([id, e]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(id === state.effect)); b.dataset.id = id;
      b.innerHTML = `<i style="background:${e.dot}"></i>${e.name}`;
      b.addEventListener('click', () => {
        state.effect = id;
        el.effects.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-checked', String(c.dataset.id === id)));
      });
      el.effects.appendChild(b);
    });
  }

  function beep(freq = 660, dur = .08, vol = .06) {
    if (!state.sound) return;
    try {
      const ctx = beep.ctx || (beep.ctx = new (window.AudioContext || window.webkitAudioContext)());
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = freq; g.gain.value = vol;
      o.connect(g); g.connect(ctx.destination); o.start();
      g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + dur); o.stop(ctx.currentTime + dur);
    } catch (_) { /* sound is optional */ }
  }

  async function countdown(sec) {
    for (let s = sec; s > 0; s--) {
      el.countdown.innerHTML = `<span>${s}</span>`;
      beep(520 + (sec - s) * 60);
      await sleep(1000);
    }
    el.countdown.innerHTML = '';
  }
  function doFlash() {
    el.flash.classList.remove('go'); void el.flash.offsetWidth; el.flash.classList.add('go');
    beep(980, .14, .09);
  }
  function snapshot(src, sw, sh, mirror) {
    const c = document.createElement('canvas'); c.width = PHOTO_W; c.height = PHOTO_H;
    renderPhoto(c.getContext('2d'), src, sw, sh, PHOTO_W, PHOTO_H, state.effect, mirror, performance.now());
    return c;
  }

  function filledCount() { return state.photos.filter(Boolean).length; }
  function allFilled() { return filledCount() === geometry().n; }

  function updateShootUI() {
    const n = geometry().n;
    const ready = camReady() && !state.busy;
    el.shootBtn.disabled = !ready;
    el.continueBtn.hidden = !allFilled();
    let label;
    if (state.busy) label = 'Hold still…';
    else if (state.retakeIndex !== null) label = `Retake photo ${state.retakeIndex + 1}`;
    else if (allFilled()) label = 'All photos taken. Retake any photo, or continue.';
    else label = `Photo ${Math.min(filledCount() + 1, n)} of ${n}`;
    el.progress.textContent = label;
    el.shootBtn.setAttribute('aria-label', state.retakeIndex !== null ? `Retake photo ${state.retakeIndex + 1}` : allFilled() ? 'Retake all photos' : 'Start taking photos');
  }

  function renderThumbs() {
    const n = geometry().n;
    el.thumbs.innerHTML = '';
    for (let i = 0; i < n; i++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'thumb';
      const p = state.photos[i];
      if (p) {
        b.classList.add('filled');
        const c = document.createElement('canvas'); c.width = 152; c.height = 114;
        c.getContext('2d').drawImage(p, 0, 0, 152, 114); b.appendChild(c);
        b.setAttribute('aria-label', `Photo ${i + 1}. Select to retake.`);
      } else {
        b.setAttribute('aria-label', `Photo ${i + 1} is empty`); b.disabled = true;
      }
      if (state.retakeIndex === i) b.classList.add('target');
      const tag = document.createElement('span'); tag.textContent = String(i + 1); b.appendChild(tag);
      b.addEventListener('click', () => {
        state.retakeIndex = state.retakeIndex === i ? null : i; renderThumbs(); updateShootUI();
      });
      el.thumbs.appendChild(b);
    }
  }

  async function runSession() {
    if (state.busy || !camReady()) return;
    const n = geometry().n;
    state.busy = true; updateShootUI();
    let slots;
    if (state.retakeIndex !== null) slots = [state.retakeIndex];
    else { slots = [...Array(n).keys()]; state.photos = []; renderThumbs(); }
    for (const idx of slots) {
      await countdown(state.timer);
      if (state.step !== 'shoot') { state.busy = false; return; }
      doFlash();
      state.photos[idx] = snapshot(el.video, el.video.videoWidth, el.video.videoHeight, state.mirror);
      renderThumbs(); updateShootUI();
      await sleep(state.timer ? 900 : 350);
    }
    state.busy = false; state.retakeIndex = null;
    renderThumbs(); updateShootUI();
    if (allFilled()) { await sleep(300); state.stickers = []; state.selected = -1; go('decorate', { develop: true }); }
  }

  async function handleUpload(files) {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    if (!list.length) return;
    const n = geometry().n;
    let slots;
    if (state.retakeIndex !== null) slots = [state.retakeIndex];
    else { state.photos = []; slots = [...Array(n).keys()]; }
    for (let i = 0; i < slots.length && i < list.length; i++) {
      const bmp = await loadBitmap(list[i]);
      state.photos[slots[i]] = snapshot(bmp, bmp.width, bmp.height, false);
    }
    state.retakeIndex = null;
    if (state.step !== 'shoot') go('shoot');
    renderThumbs(); updateShootUI();
    if (allFilled()) { state.stickers = []; state.selected = -1; go('decorate', { develop: true }); }
  }
  function loadBitmap(file) {
    if (window.createImageBitmap) return createImageBitmap(file);
    return new Promise((res, rej) => {
      const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = URL.createObjectURL(file);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Step 3: decorate                                                    */
  /* ------------------------------------------------------------------ */
  function redrawStrip() {
    const g = geometry();
    if (el.strip.width !== g.W || el.strip.height !== g.H) { el.strip.width = g.W; el.strip.height = g.H; }
    drawStrip(el.strip.getContext('2d'), { selection: true });
  }

  function buildStickers() {
    STICKERS.forEach((e) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sticker'; b.textContent = e; b.setAttribute('aria-label', `Add ${e} sticker`);
      b.addEventListener('click', () => {
        const g = geometry();
        const k = state.stickers.length;   // fan new stickers out so they don't pile up in the middle
        const cols = 3, col = k % cols, row = Math.floor(k / cols) % 4;
        state.stickers.push({ e, x: g.W * (0.25 + col * 0.25), y: g.H * (0.18 + row * 0.2), size: 130, rot: Math.round((Math.random() - .5) * 30) });
        state.selected = state.stickers.length - 1;
        redrawStrip(); renderSelectionUI();
      });
      el.stickers.appendChild(b);
    });
  }

  function renderSelectionUI() {
    const s = state.stickers[state.selected];
    el.selTools.hidden = !s; el.selHint.hidden = !!s;
    if (s) { el.sSize.value = s.size; el.sRot.value = s.rot; }
  }

  function canvasPoint(ev) {
    const r = el.strip.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * (el.strip.width / r.width), y: (ev.clientY - r.top) * (el.strip.height / r.height) };
  }
  function hitTest(p) {
    for (let i = state.stickers.length - 1; i >= 0; i--) {
      const s = state.stickers[i];
      if (Math.hypot(p.x - s.x, p.y - s.y) <= s.size * .62) return i;
    }
    return -1;
  }
  let drag = null;
  el.strip.addEventListener('pointerdown', (ev) => {
    const p = canvasPoint(ev); const i = hitTest(p);
    state.selected = i; renderSelectionUI();
    if (i >= 0) {
      const s = state.stickers[i]; drag = { dx: p.x - s.x, dy: p.y - s.y };
      el.strip.setPointerCapture(ev.pointerId); el.strip.style.cursor = 'grabbing';
    }
    redrawStrip();
  });
  el.strip.addEventListener('pointermove', (ev) => {
    const p = canvasPoint(ev);
    if (drag && state.selected >= 0) {
      const s = state.stickers[state.selected]; s.x = p.x - drag.dx; s.y = p.y - drag.dy; redrawStrip();
    } else { el.strip.style.cursor = hitTest(p) >= 0 ? 'grab' : 'default'; }
  });
  const endDrag = () => { drag = null; el.strip.style.cursor = 'default'; };
  el.strip.addEventListener('pointerup', endDrag);
  el.strip.addEventListener('pointercancel', endDrag);
  el.strip.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && state.selected >= 0) { deleteSelected(); ev.preventDefault(); }
  });
  function deleteSelected() {
    if (state.selected < 0) return;
    state.stickers.splice(state.selected, 1); state.selected = -1; redrawStrip(); renderSelectionUI();
  }

  el.sSize.addEventListener('input', () => { const s = state.stickers[state.selected]; if (s) { s.size = +el.sSize.value; redrawStrip(); } });
  el.sRot.addEventListener('input', () => { const s = state.stickers[state.selected]; if (s) { s.rot = +el.sRot.value; redrawStrip(); } });
  el.sDel.addEventListener('click', deleteSelected);
  el.sFwd.addEventListener('click', () => {
    if (state.selected < 0) return;
    const [s] = state.stickers.splice(state.selected, 1); state.stickers.push(s); state.selected = state.stickers.length - 1; redrawStrip();
  });
  el.clearStickers.addEventListener('click', () => { state.stickers = []; state.selected = -1; redrawStrip(); renderSelectionUI(); });

  /* ------------------------------------------------------------------ */
  /* Step 4: save                                                        */
  /* ------------------------------------------------------------------ */
  function exportCanvas() {
    const g = geometry();
    const c = document.createElement('canvas'); c.width = g.W; c.height = g.H;
    drawStrip(c.getContext('2d'), { selection: false });
    return c;
  }
  const toBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));
  function fileName() {
    const d = new Date(), p = (v) => String(v).padStart(2, '0');
    return `snapbooth-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.png`;
  }
  function say(msg) { el.status.textContent = msg; clearTimeout(say.t); say.t = setTimeout(() => { el.status.textContent = ''; }, 4000); }

  el.download.addEventListener('click', async () => {
    const blob = await toBlob(exportCanvas());
    if (!blob) { say('Could not create the image. Try again.'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = fileName(); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    say('Downloaded. Check your downloads folder.');
  });
  if (navigator.canShare && navigator.share) {
    el.share.hidden = false;
    el.share.addEventListener('click', async () => {
      const blob = await toBlob(exportCanvas());
      const file = new File([blob], fileName(), { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'My Snapbooth strip' }); } catch (_) { /* cancelled */ } }
      else say('Sharing files isn’t supported here. Use Download instead.');
    });
  }

  /* ------------------------------------------------------------------ */
  /* Wiring                                                              */
  /* ------------------------------------------------------------------ */
  document.querySelectorAll('input[name="layout"]').forEach((r) => r.addEventListener('change', () => {
    if (!r.checked) return;
    state.layout = r.value; state.photos = []; state.stickers = []; state.retakeIndex = null; drawFramePreview();
  }));
  el.footerText.addEventListener('input', () => { state.footer = el.footerText.value; drawFramePreview(); });
  el.showDate.addEventListener('change', () => { state.showDate = el.showDate.checked; drawFramePreview(); });
  el.toShoot.addEventListener('click', () => go('shoot'));
  el.backToFrame.addEventListener('click', () => go('frame'));
  el.continueBtn.addEventListener('click', () => { state.stickers = []; state.selected = -1; go('decorate', { develop: true }); });
  el.shootBtn.addEventListener('click', runSession);
  el.retryCam.addEventListener('click', startCamera);
  el.timer.addEventListener('change', () => { state.timer = +el.timer.value; });
  el.mirror.addEventListener('change', () => { state.mirror = el.mirror.checked; });
  el.sound.addEventListener('change', () => { state.sound = el.sound.checked; });
  el.flip.addEventListener('click', () => {
    state.facing = state.facing === 'user' ? 'environment' : 'user';
    state.mirror = state.facing === 'user'; el.mirror.checked = state.mirror; startCamera();
  });
  [el.upload, el.upload2].forEach((inp) => inp.addEventListener('change', () => { handleUpload(inp.files); inp.value = ''; }));
  el.retake.addEventListener('click', () => { state.retakeIndex = null; go('shoot'); });
  el.again.addEventListener('click', () => { state.photos = []; state.stickers = []; state.selected = -1; state.retakeIndex = null; go('frame'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(); else if (state.step === 'shoot') startCamera(); });
  window.addEventListener('pagehide', stopCamera);

  buildSwatches(); buildEffects(); buildStickers();
  go('frame');
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (state.step === 'frame') drawFramePreview(); else if (state.step === 'decorate') redrawStrip(); });
})();
