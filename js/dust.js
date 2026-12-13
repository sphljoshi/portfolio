/**
 * Portrait dust: where the cursor passes, the photo breaks into specks that
 * drift away like dust, fade, then float back and settle into place.
 *
 * Two canvases sit over the portrait:
 *  - base: the exact photo. A cell is cut out of it while its speck is away,
 *          and pasted back (pixel-perfect) when the speck lands.
 *  - dust: the flying specks, written straight into an ImageData buffer.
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
  const CELL = 3;           // speck size (css px)

  const base = document.createElement('canvas');
  const dust = document.createElement('canvas');
  base.className = 'portrait__base';
  dust.className = 'portrait__dust';
  wrap.append(base, dust);
  const bctx = base.getContext('2d');
  const dctx = dust.getContext('2d');

  let src, ready = false;
  let dpr, c, cols, rows, cssW, cssH, cellCss;
  let homeX, homeY, px, py, vx, vy, t0, dur, rx, ry, life, state, colR, colG, colB, colA;
  let active = [];
  let dImg, dBuf, dW, dH;

  const pointer = { x: -1e4, y: -1e4, lx: -1e4, ly: -1e4, inside: false };
  window.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer.inside = false; });

  function build() {
    const r = img.getBoundingClientRect();
    cssW = img.offsetWidth; cssH = img.offsetHeight;
    if (!cssW || !cssH) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(cssW * dpr), H = Math.round(cssH * dpr);
    c = Math.max(2, Math.round(CELL * dpr));
    cellCss = c / dpr;
    cols = Math.ceil(W / c); rows = Math.ceil(H / c);

    // pristine copy at canvas resolution: every cut/paste copies from here 1:1
    src = document.createElement('canvas');
    src.width = W; src.height = H;
    const sctx = src.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(img, 0, 0, W, H);
    let px32;
    try { px32 = sctx.getImageData(0, 0, W, H).data; }
    catch (e) { return false; }          // file:// pages can't read image pixels: keep the plain photo

    base.width = W; base.height = H;
    bctx.clearRect(0, 0, W, H);
    bctx.drawImage(src, 0, 0);

    dW = Math.round(cssW + PAD * 2); dH = Math.round(cssH + PAD * 2);
    dust.width = dW; dust.height = dH;
    dImg = dctx.createImageData(dW, dH);
    dBuf = new Uint32Array(dImg.data.buffer);

    const n = cols * rows;
    homeX = new Float32Array(n); homeY = new Float32Array(n);
    px = new Float32Array(n); py = new Float32Array(n);
    vx = new Float32Array(n); vy = new Float32Array(n);
    rx = new Float32Array(n); ry = new Float32Array(n);
    t0 = new Float32Array(n); dur = new Float32Array(n); life = new Float32Array(n);
    state = new Uint8Array(n);           // 0 none, 1 home, 2 drifting, 3 returning
    colR = new Uint8Array(n); colG = new Uint8Array(n); colB = new Uint8Array(n); colA = new Uint8Array(n);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const sx = Math.min(W - 1, i * c + (c >> 1)), sy = Math.min(H - 1, j * c + (c >> 1));
        const o = (sy * W + sx) * 4;
        const a = px32[o + 3];
        homeX[k] = (i * c) / dpr + PAD; homeY[k] = (j * c) / dpr + PAD;
        if (a < 60) continue;            // transparent background: no speck
        colR[k] = px32[o]; colG[k] = px32[o + 1]; colB[k] = px32[o + 2]; colA[k] = a;
        state[k] = 1;
      }
    }
    active = [];
    return true;
  }

  // knock loose every resting cell under a brush stroke from (ax,ay) to (bx,by)
  function brush(ax, ay, bx, by, now) {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(len / (RADIUS * 0.5)));
    const svx = dx * 0.08, svy = dy * 0.08;   // inherit a little of the cursor's motion
    for (let s = 1; s <= steps; s++) {
      const cx = ax + (dx * s) / steps, cy = ay + (dy * s) / steps;
      const i0 = Math.max(0, Math.floor((cx - RADIUS) / cellCss)), i1 = Math.min(cols - 1, Math.ceil((cx + RADIUS) / cellCss));
      const j0 = Math.max(0, Math.floor((cy - RADIUS) / cellCss)), j1 = Math.min(rows - 1, Math.ceil((cy + RADIUS) / cellCss));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = j * cols + i;
          if (state[k] !== 1) continue;
          const hx = i * cellCss + cellCss / 2 - cx, hy = j * cellCss + cellCss / 2 - cy;
          const d = Math.hypot(hx, hy);
          // ragged, crumbling edge rather than a clean circle
          if (d > RADIUS * (0.55 + 0.45 * Math.random())) continue;
          const f = 1 - d / RADIUS;
          const ang = Math.atan2(hy, hx) + (Math.random() - 0.5) * 1.2;
          const sp = 0.8 + Math.random() * 3.2 * (0.35 + f);
          px[k] = homeX[k]; py[k] = homeY[k];
          vx[k] = Math.cos(ang) * sp + svx;
          vy[k] = Math.sin(ang) * sp + svy - 0.6 - Math.random() * 0.9;   // dust rises
          t0[k] = now;
          life[k] = 900 + Math.random() * 900;     // how long it drifts
          state[k] = 2;
          active.push(k);
          bctx.clearRect(i * c, j * c, c, c);
        }
      }
    }
  }

  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function plot(x, y, size, k, alpha) {
    const a = (colA[k] * alpha) | 0;
    if (a < 4) return;
    const v = (a << 24) | (colB[k] << 16) | (colG[k] << 8) | colR[k];
    const x0 = x | 0, y0 = y | 0, s = Math.max(1, Math.round(size));
    if (x0 < 0 || y0 < 0 || x0 + s >= dW || y0 + s >= dH) return;
    for (let yy = 0; yy < s; yy++) {
      const row = (y0 + yy) * dW + x0;
      for (let xx = 0; xx < s; xx++) dBuf[row + xx] = v;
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
    const sc = dW / r.width;          // the stage scales the hero, so map through the real rect
    const lx = (pointer.x - r.left) * sc, ly = (pointer.y - r.top) * sc;

    if (pointer.inside && lx > PAD - RADIUS && lx < PAD + cssW + RADIUS && ly > PAD - RADIUS && ly < PAD + cssH + RADIUS) {
      const ax = pointer.lx < -1e3 ? lx : pointer.lx, ay = pointer.lx < -1e3 ? ly : pointer.ly;
      brush(ax - PAD, ay - PAD, lx - PAD, ly - PAD, now);
      pointer.lx = lx; pointer.ly = ly;
    } else {
      pointer.lx = -1e4;
    }

    if (!active.length) {
      if (dirty) { dctx.clearRect(0, 0, dW, dH); dirty = false; }
      return;
    }

    dBuf.fill(0);
    const k60 = dt / 16.667, tt = now * 0.001;
    for (let n = active.length - 1; n >= 0; n--) {
      const k = active[n];
      const age = now - t0[k];
      if (state[k] === 2) {
        // drift: turbulent, slowing, rising, fading out
        vx[k] += Math.sin(py[k] * 0.035 + tt * 1.7) * 0.06 * k60;
        vy[k] += (Math.cos(px[k] * 0.03 + tt * 1.3) * 0.06 - 0.02) * k60;
        const drag = Math.pow(0.975, k60);
        vx[k] *= drag; vy[k] *= drag;
        px[k] += vx[k] * k60; py[k] += vy[k] * k60;
        const p = age / life[k];
        plot(px[k], py[k], cellCss * (1 - p * 0.55), k, Math.max(0, 1 - p * 1.15));
        if (p >= 1) {
          // pause unseen, then gather back
          state[k] = 3; rx[k] = px[k]; ry[k] = py[k];
          t0[k] = now + 150 + Math.random() * 650;
          dur[k] = 700 + Math.random() * 600;
        }
      } else {
        if (age < 0) continue;
        const p = Math.min(1, age / dur[k]);
        const e = easeIO(p);
        const x = rx[k] + (homeX[k] - rx[k]) * e, y = ry[k] + (homeY[k] - ry[k]) * e;
        plot(x, y, cellCss * (0.45 + 0.55 * e), k, Math.min(1, p * 1.6));
        if (p >= 1) {
          const kk = k, i = kk % cols, j = (kk / cols) | 0;
          bctx.drawImage(src, i * c, j * c, c, c, i * c, j * c, c, c);   // settle back into the photo
          state[k] = 1;
          active[n] = active[active.length - 1]; active.pop();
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
