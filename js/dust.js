/**
 * Portrait dust: where the cursor passes, the photo crumbles into fine grains
 * of sand that drift away, fade, then float back and settle into place.
 *
 * Two canvases sit over the portrait:
 *  - base: the exact photo. A cell is cut out while its grains are away and
 *          pasted back (pixel-perfect) once every grain has landed.
 *  - dust: the grains, written straight into an ImageData buffer at full
 *          device resolution so each grain is only 1-2 screen pixels.
 * Only disturbed cells cost anything, so the resting photo stays sharp.
 */
(() => {
  if (matchMedia('(hover: none), (pointer: coarse)').matches) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const wrap = document.querySelector('.portrait');
  const img = wrap && wrap.querySelector('.portrait__img');
  if (!wrap || !img) return;

  const PAD = 160;          // room around the photo for dust to fly into (css px)
  const RADIUS = 70;        // brush radius (css px)
  const CELL = 3;           // photo cell that crumbles (css px)
  const GRAINS = 4;         // grains per cell
  const MAX = 160000;       // grain pool size
  const SAND = [222, 204, 172];   // grains warm toward this as they drift

  const base = document.createElement('canvas');
  const dust = document.createElement('canvas');
  base.className = 'portrait__base';
  dust.className = 'portrait__dust';
  wrap.append(base, dust);
  const bctx = base.getContext('2d');
  const dctx = dust.getContext('2d');

  let src, pix, ready = false;
  let dpr, c, cols, rows, cssW, cssH, cellCss, W, H;
  let cellOk, cellPending, cellRim;          // per cell: has photo pixels / grains still away
  let dImg, dBuf, dW, dH;           // dust buffer (device px)

  // grain pool
  const gx = new Float32Array(MAX), gy = new Float32Array(MAX);
  const gvx = new Float32Array(MAX), gvy = new Float32Array(MAX);
  const ghx = new Float32Array(MAX), ghy = new Float32Array(MAX);
  const grx = new Float32Array(MAX), gry = new Float32Array(MAX);
  const gt0 = new Float32Array(MAX), glife = new Float32Array(MAX), gdur = new Float32Array(MAX);
  const gw = new Float32Array(MAX);                 // weight: light grains rise, heavy ones sink
  const gr = new Uint8Array(MAX), gg = new Uint8Array(MAX), gb = new Uint8Array(MAX), ga = new Uint8Array(MAX);
  const gs = new Uint8Array(MAX);                   // size in device px
  const gstate = new Uint8Array(MAX);               // 2 drifting, 3 returning
  const gcell = new Int32Array(MAX);
  const free = new Int32Array(MAX);
  let freeTop = 0;
  let active = new Int32Array(MAX), nActive = 0;
  function resetPool() { freeTop = 0; for (let i = MAX - 1; i >= 0; i--) free[freeTop++] = i; nActive = 0; }

  // speckle tile: random single pixels, used to erode cells at the rim of the brush
  const noise = document.createElement('canvas');
  noise.width = noise.height = 96;
  {
    const nctx = noise.getContext('2d');
    const nd = nctx.createImageData(96, 96);
    for (let q = 0; q < nd.data.length; q += 4) nd.data[q + 3] = Math.random() < 0.45 ? 255 : 0;
    nctx.putImageData(nd, 0, 0);
  }
  function erode(i, j) {
    bctx.globalCompositeOperation = 'destination-out';
    bctx.drawImage(noise, (Math.random() * (96 - c)) | 0, (Math.random() * (96 - c)) | 0, c, c, i * c, j * c, c, c);
    bctx.globalCompositeOperation = 'source-over';
  }

  const pointer = { x: -1e4, y: -1e4, lx: -1e4, ly: -1e4, inside: false };
  window.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer.inside = false; });

  function build() {
    cssW = img.offsetWidth; cssH = img.offsetHeight;
    if (!cssW || !cssH) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.round(cssW * dpr); H = Math.round(cssH * dpr);
    c = Math.max(2, Math.round(CELL * dpr));
    cellCss = c / dpr;
    cols = Math.ceil(W / c); rows = Math.ceil(H / c);

    // pristine copy at canvas resolution: every cut/paste copies from here 1:1
    src = document.createElement('canvas');
    src.width = W; src.height = H;
    const sctx = src.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(img, 0, 0, W, H);
    try { pix = sctx.getImageData(0, 0, W, H).data; }
    catch (e) { return false; }          // file:// pages can't read image pixels: keep the plain photo

    base.width = W; base.height = H;
    bctx.clearRect(0, 0, W, H);
    bctx.drawImage(src, 0, 0);

    dW = Math.round((cssW + PAD * 2) * dpr); dH = Math.round((cssH + PAD * 2) * dpr);
    dust.width = dW; dust.height = dH;
    dImg = dctx.createImageData(dW, dH);
    dBuf = new Uint32Array(dImg.data.buffer);

    const n = cols * rows;
    cellOk = new Uint8Array(n); cellPending = new Uint16Array(n); cellRim = new Uint8Array(n);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const sx = Math.min(W - 1, i * c + (c >> 1)), sy = Math.min(H - 1, j * c + (c >> 1));
        if (pix[(sy * W + sx) * 4 + 3] >= 60) cellOk[j * cols + i] = 1;   // skip transparent background
      }
    }
    resetPool();
    return true;
  }

  // crumble one cell into grains
  function crumble(k, i, j, cx, cy, f, svx, svy, now, count) {
    let made = 0;
    for (let g = 0; g < count && freeTop > 0; g++) {
      // colour from a random pixel inside the cell
      const sx = Math.min(W - 1, i * c + ((Math.random() * c) | 0));
      const sy = Math.min(H - 1, j * c + ((Math.random() * c) | 0));
      const o = (sy * W + sx) * 4;
      if (pix[o + 3] < 40) continue;
      const id = free[--freeTop];
      const hx = sx / dpr + PAD, hy = sy / dpr + PAD;            // home, css px in dust space
      ghx[id] = hx; ghy[id] = hy; gx[id] = hx; gy[id] = hy;
      const ox = hx - PAD - cx, oy = hy - PAD - cy;
      const ang = Math.atan2(oy, ox) + (Math.random() - 0.5) * 1.6;
      const sp = 0.6 + Math.random() * 3.4 * (0.3 + f);
      gvx[id] = Math.cos(ang) * sp + svx * (0.5 + Math.random());
      gvy[id] = Math.sin(ang) * sp + svy * (0.5 + Math.random()) - 0.4 - Math.random() * 1.1;
      gw[id] = Math.random();
      const lum = 0.85 + Math.random() * 0.3;                    // grain-to-grain sparkle
      gr[id] = Math.min(255, pix[o] * lum); gg[id] = Math.min(255, pix[o + 1] * lum); gb[id] = Math.min(255, pix[o + 2] * lum);
      ga[id] = pix[o + 3];
      const rnd = Math.random();
      gs[id] = dpr >= 1.5 ? (rnd < 0.55 ? 1 : rnd < 0.93 ? 2 : 3) : (rnd < 0.8 ? 1 : 2);
      gt0[id] = now + Math.random() * 60;                       // grains peel off, not all at once
      glife[id] = 900 + Math.random() * 1100;
      gstate[id] = 2;
      gcell[id] = k;
      active[nActive++] = id;
      made++;
    }
    return made;
  }

  // knock loose every resting cell under a brush stroke from (ax,ay) to (bx,by)
  function brush(ax, ay, bx, by, now) {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(len / (RADIUS * 0.5)));
    const svx = dx * 0.06, svy = dy * 0.06;   // inherit a little of the cursor's motion
    for (let s = 1; s <= steps; s++) {
      const cx = ax + (dx * s) / steps, cy = ay + (dy * s) / steps;
      const i0 = Math.max(0, Math.floor((cx - RADIUS) / cellCss)), i1 = Math.min(cols - 1, Math.ceil((cx + RADIUS) / cellCss));
      const j0 = Math.max(0, Math.floor((cy - RADIUS) / cellCss)), j1 = Math.min(rows - 1, Math.ceil((cy + RADIUS) / cellCss));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = j * cols + i;
          if (!cellOk[k]) continue;
          const busy = cellPending[k] > 0;
          if (busy && !cellRim[k]) continue;                     // already fully crumbled
          const d = Math.hypot(i * cellCss + cellCss / 2 - cx, j * cellCss + cellCss / 2 - cy);
          if (d > RADIUS) continue;
          const rim = d > RADIUS * (0.55 + 0.25 * Math.random());
          if (busy) {
            // a frayed rim cell now under the core of the brush: finish crumbling it
            if (rim) continue;
            cellPending[k] += crumble(k, i, j, cx, cy, 1 - d / RADIUS, svx, svy, now, GRAINS - 2);
            cellRim[k] = 0;
            bctx.clearRect(i * c, j * c, c, c);
            continue;
          }
          // core: cell crumbles completely. rim: only a speckle of it, so the hole frays into grain
          if (rim && Math.random() < 0.35) continue;
          const made = crumble(k, i, j, cx, cy, 1 - d / RADIUS, svx, svy, now, rim ? 2 : GRAINS);
          if (!made) continue;
          cellPending[k] = made;
          cellRim[k] = rim ? 1 : 0;
          if (rim) erode(i, j); else bctx.clearRect(i * c, j * c, c, c);
        }
      }
    }
  }

  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  // x,y in css px (dust space); grain drawn at device resolution
  function plot(id, x, y, alpha, warm) {
    const a = (ga[id] * alpha) | 0;
    if (a < 6) return;
    const r = gr[id] + (SAND[0] - gr[id]) * warm, g = gg[id] + (SAND[1] - gg[id]) * warm, b = gb[id] + (SAND[2] - gb[id]) * warm;
    const s = gs[id];
    const x0 = (x * dpr) | 0, y0 = (y * dpr) | 0;
    if (x0 < 1 || y0 < 1 || x0 + s >= dW - 1 || y0 + s >= dH - 1) return;
    const v = (a << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
    if (s === 1) { dBuf[y0 * dW + x0] = v; return; }
    // round-ish grain: corners at half alpha
    const vc = ((a >> 1) << 24) | (v & 0xffffff);
    for (let yy = 0; yy < s; yy++) {
      const row = (y0 + yy) * dW + x0;
      for (let xx = 0; xx < s; xx++) {
        const corner = s > 2 && (yy === 0 || yy === s - 1) && (xx === 0 || xx === s - 1);
        dBuf[row + xx] = corner ? vc : v;
      }
    }
  }

  let last = performance.now();
  let dirty = false;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(now - last, 50); last = now;
    if (!ready) return;

    const r = dust.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { pointer.lx = -1e4; return; }
    const sc = (dW / dpr) / r.width;   // the stage scales the hero, so map through the real rect
    const lx = (pointer.x - r.left) * sc, ly = (pointer.y - r.top) * sc;

    // only while the hero sits untouched at the top: once scrolling starts the photo is just a photo
    const onHero = window.scrollY < 10;
    if (onHero && pointer.inside && lx > PAD - RADIUS && lx < PAD + cssW + RADIUS && ly > PAD - RADIUS && ly < PAD + cssH + RADIUS) {
      const ax = pointer.lx < -1e3 ? lx : pointer.lx, ay = pointer.lx < -1e3 ? ly : pointer.ly;
      brush(ax - PAD, ay - PAD, lx - PAD, ly - PAD, now);
      pointer.lx = lx; pointer.ly = ly;
    } else {
      pointer.lx = -1e4;
    }

    if (!nActive) {
      if (dirty) { dctx.clearRect(0, 0, dW, dH); dirty = false; }
      return;
    }

    dBuf.fill(0);
    const k60 = dt / 16.667, tt = now * 0.001;
    const drag = Math.pow(0.972, k60);
    for (let n = nActive - 1; n >= 0; n--) {
      const id = active[n];
      const age = now - gt0[id];
      if (gstate[id] === 2) {
        if (age < 0) { plot(id, gx[id], gy[id], 1, 0); continue; }
        // drift: turbulent, slowing; light grains lift, heavy ones settle
        gvx[id] += Math.sin(gy[id] * 0.04 + tt * 1.7 + gw[id] * 6) * 0.07 * k60;
        gvy[id] += (Math.cos(gx[id] * 0.035 + tt * 1.3) * 0.06 + (gw[id] - 0.62) * 0.05) * k60;
        gvx[id] *= drag; gvy[id] *= drag;
        gx[id] += gvx[id] * k60; gy[id] += gvy[id] * k60;
        const p = age / glife[id];
        plot(id, gx[id], gy[id], Math.max(0, 1 - p * p * 1.1), Math.min(1, p * 1.4) * 0.45);
        if (p >= 1) {
          // pause unseen, then gather back
          gstate[id] = 3; grx[id] = gx[id]; gry[id] = gy[id];
          gt0[id] = now + 120 + Math.random() * 700;
          gdur[id] = 650 + Math.random() * 650;
        }
      } else {
        if (age < 0) continue;
        const p = Math.min(1, age / gdur[id]);
        const e = easeIO(p);
        plot(id, grx[id] + (ghx[id] - grx[id]) * e, gry[id] + (ghy[id] - gry[id]) * e, Math.min(1, p * 1.5), 0.45 * (1 - e));
        if (p >= 1) {
          const k = gcell[id];
          if (--cellPending[k] === 0) {
            const i = k % cols, j = (k / cols) | 0;
            bctx.clearRect(i * c, j * c, c, c);
            bctx.drawImage(src, i * c, j * c, c, c, i * c, j * c, c, c);   // whole cell back into the photo, exact
          }
          free[freeTop++] = id;
          active[n] = active[--nActive];
        }
      }
    }
    dctx.putImageData(dImg, 0, 0);
    dirty = true;
  }

  function start() {
    if (!build()) return;
    ready = true;
    wrap.classList.add('has-dust');
  }

  // swap to canvases only after the intro reveal has finished
  const whenIntroDone = () => new Promise((res) => {
    if (document.body.classList.contains('is-intro-done')) return res();
    new MutationObserver((_, mo) => {
      if (document.body.classList.contains('is-intro-done')) { mo.disconnect(); res(); }
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  });
  Promise.all([img.decode ? img.decode().catch(() => {}) : Promise.resolve(), whenIntroDone()]).then(start);

  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { if (ready) { dctx.clearRect(0, 0, dW, dH); start(); } }, 200);
  });

  requestAnimationFrame(frame);
})();
