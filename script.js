(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const lowPower = navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4;
  const mosaic = $('mosaic');
  const ctx = mosaic.getContext('2d', { alpha: true });
  const finalLayer = document.createElement('canvas');
  const finalCtx = finalLayer.getContext('2d');
  const backdrop = document.createElement('canvas');
  const backCtx = backdrop.getContext('2d');
  const photos = [];
  let tiles = [], frame = 0, start = 0, current = 'intro', resizeTimer, lastPaint = 0;
  let width = 0, height = 0, scale = 1, completed = false;
  const random = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let telegramReady = false;
  function telegramSetup() {
    const app = window.Telegram?.WebApp;
    if (telegramReady || !app || (!app.initData && (!app.platform || app.platform === 'unknown'))) return;
    try {
      app.ready();
      telegramReady = true;
      app.expand();
      if (app.isVersionAtLeast?.('8.0') && app.requestFullscreen && !app.isFullscreen) app.requestFullscreen();
      const sync = () => {
        const inset = app.contentSafeAreaInset || {};
        for (const side of ['top', 'right', 'bottom', 'left']) {
          if (Number.isFinite(inset[side])) document.documentElement.style.setProperty('--tg-content-safe-area-inset-' + side, inset[side] + 'px');
        }
      };
      sync();
      app.onEvent?.('contentSafeAreaChanged', sync);
    } catch (_) { /* Ordinary browser and older Telegram clients remain usable. */ }
  }
  telegramSetup();
  window.addEventListener('load', telegramSetup, { once: true });

  // Original illustrated samples keep the project usable before personal photos are added.
  function sampleArt(index) {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d');
    const palettes = [
      ['#302745','#db9c83','#5c5578','#d6b8ae','#392d4c'],
      ['#23394b','#88a3b1','#4d7082','#c1d2d0','#263e50'],
      ['#4d303a','#e2b18b','#845c60','#efc9a8','#4b3541'],
      ['#252c46','#a18da6','#515b7b','#c8bfcb','#30364e'],
      ['#382944','#bd8795','#785b76','#dbb0aa','#463348'],
      ['#283d3d','#c5aa83','#587474','#ded0ae','#304a48']
    ];
    const p = palettes[index % palettes.length];
    const sky = g.createLinearGradient(0, 0, 0, 160);
    sky.addColorStop(0, p[0]); sky.addColorStop(.65, p[1]); sky.addColorStop(1, p[3]);
    g.fillStyle = sky; g.fillRect(0, 0, 160, 160);
    g.fillStyle = '#ffe0a7';
    g.beginPath(); g.arc(24 + random(index + 2) * 108, 22 + random(index + 8) * 36, 7 + random(index + 3) * 9, 0, Math.PI * 2); g.fill();
    for (let j = 0; j < 26; j++) {
      g.fillStyle = 'rgba(255,239,210,.55)';
      g.fillRect(random(index * 41 + j + 1) * 160, random(index * 29 + j + 7) * 70, 1.5, 1.5);
    }
    for (let layer = 0; layer < 3; layer++) {
      const y = 75 + layer * 23;
      g.fillStyle = [p[2], p[3], p[4]][layer];
      g.beginPath(); g.moveTo(0, 160); g.lineTo(0, y + 12);
      for (let j = 0; j <= 8; j++) g.lineTo(j * 22, y - random(index * 47 + layer * 19 + j) * (28 - layer * 5));
      g.lineTo(160, 160); g.closePath(); g.fill();
    }
    g.fillStyle = p[4];
    for (let j = 0; j < 9; j++) {
      const x = random(index * 71 + j + 10) * 160;
      const y = 128 + random(index * 17 + j + 4) * 29;
      const h = 7 + random(index * 31 + j) * 19;
      g.beginPath(); g.moveTo(x, y - h); g.lineTo(x - h * .32, y); g.lineTo(x + h * .32, y); g.fill();
    }
    return c;
  }

  function squareSource(image) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
    const s = Math.min(w, h);
    c.getContext('2d').drawImage(image, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 128, 128);
    return c;
  }
  function loadImage(path) {
    return new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve({ path, thumb: squareSource(image) });
      image.onerror = () => resolve(null);
      image.src = path;
    });
  }
  async function loadPhotos() {
    const paths = Array.isArray(window.PHOTO_PATHS) ? window.PHOTO_PATHS.filter(p => typeof p === 'string' && p) : [];
    const loaded = [];
    // Limit simultaneous image decodes on mobile.
    for (let i = 0; i < paths.length; i += 6) {
      loaded.push(...(await Promise.all(paths.slice(i, i + 6).map(loadImage))).filter(Boolean));
    }
    if (loaded.length < paths.length) console.warn('Некоторые фотографии не удалось загрузить. Проверьте пути в photos.js.');
    if (loaded.length) photos.push(...loaded);
    else for (let i = 0; i < 36; i++) {
      const image = sampleArt(i);
      photos.push({ image, thumb: image, sample: true });
    }
  }

  function buildMosaic() {
    const rect = mosaic.getBoundingClientRect();
    if (!rect.width || !rect.height || !photos.length) return;
    width = rect.width; height = rect.height;
    scale = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.75);
    mosaic.width = finalLayer.width = Math.round(width * scale);
    mosaic.height = finalLayer.height = Math.round(height * scale);
    backdrop.width = mosaic.width; backdrop.height = mosaic.height;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    finalCtx.setTransform(scale, 0, 0, scale, 0, 0);
    backCtx.setTransform(scale, 0, 0, scale, 0, 0);
    // A few loose prints and glints sit around the central lettering.
    const accents = [[.065,.23,-.22],[.935,.23,.19],[.07,.78,.16],[.93,.78,-.19]];
    const printSize = Math.min(48, width * .047);
    accents.forEach(([ax, ay, angle], i) => {
      backCtx.save();
      backCtx.translate(width * ax, height * ay);
      backCtx.rotate(angle);
      backCtx.globalAlpha = .68;
      backCtx.fillStyle = '#cba774';
      backCtx.fillRect(-printSize / 2 - 1, -printSize / 2 - 1, printSize + 2, printSize + 2);
      backCtx.drawImage(photos[(i * 7 + 3) % photos.length].thumb, -printSize / 2, -printSize / 2, printSize, printSize);
      backCtx.restore();
    });
    for (let i = 0; i < 20; i++) {
      const x = random(i + 2000) * width, y = random(i + 2100) * height;
      if (x > width * .12 && x < width * .88 && y > height * .12 && y < height * .88) continue;
      backCtx.fillStyle = '#e8c89099';
      backCtx.fillRect(x, y, 2, 2);
    }
    const mask = document.createElement('canvas');
    mask.width = Math.ceil(width); mask.height = Math.ceil(height);
    const m = mask.getContext('2d', { willReadFrequently: true });
    const lines = ['С НОВЫМ', 'ГОДОМ!'];
    let font = Math.min(width / 5.05, height / 2.75);
    const face = 'Georgia, "Times New Roman", serif';
    m.font = 'bold ' + font + 'px ' + face;
    const longest = Math.max(...lines.map(t => m.measureText(t).width));
    font *= Math.min(1, width * .84 / longest);
    m.font = 'bold ' + font + 'px ' + face;
    m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillStyle = '#fff';
    const lineHeight = font * .95;
    lines.forEach((line, i) => m.fillText(line, width / 2, height / 2 + (i - .5) * lineHeight + font * .035));
    const pixels = m.getImageData(0, 0, mask.width, mask.height).data;
    const size = Math.max(5, Math.min(lowPower ? 16 : 14, width / (width < 600 ? 58 : 74)));
    const gap = Math.max(.65, size * .075);
    tiles = [];
    let index = 0;
    let order = [];
    function nextPhoto(n) {
      if (n % photos.length === 0) {
        order = photos.map((_, i) => i);
        for (let j = order.length - 1; j > 0; j--) {
          const k = Math.floor(random(n + j + 1900) * (j + 1));
          [order[j], order[k]] = [order[k], order[j]];
        }
      }
      return photos[order[n % photos.length]].thumb;
    }
    for (let y = 0; y + size <= height; y += size) {
      for (let x = 0; x + size <= width; x += size) {
        const cx = Math.min(mask.width - 1, Math.floor(x + size / 2));
        const cy = Math.min(mask.height - 1, Math.floor(y + size / 2));
        if (pixels[(cy * mask.width + cx) * 4 + 3] < 95) continue;
        const n = index++;
        const side = Math.floor(random(n + 300) * 4);
        const sx = side === 0 ? -size * 2 : side === 1 ? width + size : random(n + 21) * width;
        const sy = side === 2 ? -size * 2 : side === 3 ? height + size : random(n + 43) * height;
        tiles.push({ x, y, sx, sy, size: size - gap, image: nextPhoto(n),
          delay: random(n + 70) * 1.65, angle: (random(n + 99) - .5) * 1.5 });
      }
    }
    finalCtx.clearRect(0, 0, width, height);
    finalCtx.drawImage(backdrop, 0, 0, width, height);
    for (const t of tiles) finalCtx.drawImage(t.image, t.x, t.y, t.size, t.size);
  }
  function paintFinal() {
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(finalLayer, 0, 0, width, height);
  }
  function finish() {
    cancelAnimationFrame(frame);
    completed = true;
    paintFinal();
    $('intro-bottom').classList.add('ready');
  }
  function animate(now) {
    if (current !== 'intro') return;
    if (!start) start = now;
    const elapsed = (now - start) / 1000;
    if (elapsed >= 3.7) { finish(); return; }
    if (now - lastPaint >= (lowPower ? 48 : 30)) {
      lastPaint = now;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(backdrop, 0, 0, width, height);
      for (const t of tiles) {
        const p = clamp((elapsed - t.delay - .15) / 1.8, 0, 1);
        if (!p) continue;
        const e = 1 - Math.pow(1 - p, 3);
        if (p === 1) { ctx.drawImage(t.image, t.x, t.y, t.size, t.size); continue; }
        const x = t.sx + (t.x - t.sx) * e, y = t.sy + (t.y - t.sy) * e;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p * 4);
        ctx.translate(x + t.size / 2, y + t.size / 2);
        ctx.rotate(t.angle * (1 - e));
        ctx.drawImage(t.image, -t.size / 2, -t.size / 2, t.size, t.size);
        ctx.restore();
      }
    }
    frame = requestAnimationFrame(animate);
  }
  function play() {
    cancelAnimationFrame(frame);
    start = 0; lastPaint = 0; completed = false;
    $('intro-bottom').classList.remove('ready');
    buildMosaic();
    if (reduced.matches) finish();
    else frame = requestAnimationFrame(animate);
  }

  function photoNode(photo, full = false) {
    if (photo.sample || !full) {
      const canvas = document.createElement('canvas');
      const source = photo.thumb;
      canvas.width = canvas.height = source.width;
      canvas.getContext('2d').drawImage(source, 0, 0);
      return canvas;
    }
    const image = document.createElement('img');
    image.src = photo.path;
    image.alt = 'Фотография Леры';
    return image;
  }
  function renderGallery() {
    const grid = $('photo-grid');
    grid.replaceChildren();
    if (photos[0]?.sample) $('gallery-note').textContent = 'Пока здесь зимние иллюстрации. Нажми на кадр, чтобы увидеть его крупнее.';
    photos.forEach((photo, i) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'photo-tile';
      button.setAttribute('aria-label', (photo.sample ? 'Открыть иллюстрацию ' : 'Открыть фотографию ') + (i + 1));
      button.style.animationDelay = Math.min(i, 12) * 35 + 'ms';
      button.append(photoNode(photo));
      button.addEventListener('click', () => {
        $('lightbox-content').replaceChildren(photoNode(photo, true));
        $('lightbox').showModal();
      });
      grid.append(button);
    });
  }
  function show(screen) {
    cancelAnimationFrame(frame);
    current = screen;
    for (const id of ['intro', 'gallery', 'greeting']) {
      $(id).hidden = id !== screen;
      $(id).classList.toggle('active', id === screen);
    }
    const step = ['intro', 'gallery', 'greeting'].indexOf(screen);
    document.querySelectorAll('.step').forEach(el => el.classList.toggle('current', Number(el.dataset.step) === step));
    $('step-label').textContent = '0' + (step + 1) + ' / 03';
    window.scrollTo(0, 0);
  }
  $('continue').addEventListener('click', () => show('gallery'));
  $('to-greeting').addEventListener('click', () => show('greeting'));
  $('replay').addEventListener('click', () => { show('intro'); play(); });
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => {
    show(b.dataset.back);
    if (b.dataset.back === 'intro') finish();
  }));
  $('close-lightbox').addEventListener('click', () => $('lightbox').close());
  $('lightbox').addEventListener('click', e => { if (e.target === $('lightbox')) $('lightbox').close(); });
  const greeting = window.GREETING || {};
  $('greeting-title').textContent = greeting.title || '';
  (greeting.paragraphs || []).forEach(text => {
    const p = document.createElement('p'); p.textContent = text; $('greeting-body').append(p);
  });
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (current !== 'intro') return;
      buildMosaic();
      if (completed) paintFinal();
    }, 180);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(frame);
    else if (current === 'intro' && !completed && tiles.length) finish();
  });

  const snow = $('snow'), snowCtx = snow.getContext('2d');
  let flakes = [], sw = 0, sh = 0, snowFrame = 0, snowLast = 0, snowPaint = 0;
  function resizeSnow() {
    sw = window.innerWidth; sh = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    snow.width = sw * dpr; snow.height = sh * dpr;
    snowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    flakes = Array.from({ length: lowPower ? 28 : 55 }, (_, i) => ({
      x: random(i + 600) * sw, y: random(i + 700) * sh,
      r: .5 + random(i + 800) * 1.4, speed: 5 + random(i + 900) * 13
    }));
    if (reduced.matches) drawSnow(0);
  }
  function drawSnow(now) {
    if (document.hidden) return;
    if (reduced.matches || now - snowPaint >= 32) {
      const dt = Math.min(.08, (now - (snowLast || now)) / 1000); snowLast = now;
      snowPaint = now;
      snowCtx.clearRect(0, 0, sw, sh);
      for (const f of flakes) {
        f.y += f.speed * dt; f.x += dt * 3;
        if (f.y > sh + 3) f.y = -3;
        if (f.x > sw + 3) f.x = -3;
        snowCtx.fillStyle = 'rgba(255,224,179,.42)';
        snowCtx.beginPath(); snowCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2); snowCtx.fill();
      }
    }
    if (!reduced.matches) snowFrame = requestAnimationFrame(drawSnow);
  }
  resizeSnow();
  if (!reduced.matches) snowFrame = requestAnimationFrame(drawSnow);
  window.addEventListener('resize', resizeSnow);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(snowFrame); snowLast = 0;
    if (!document.hidden && !reduced.matches) snowFrame = requestAnimationFrame(drawSnow);
  });
  loadPhotos().then(() => { $('loading').hidden = true; renderGallery(); play(); });
})();
