/**
 * Site-wide: smooth scroll, cursor, pinned hero stage (card shrink, marquees,
 * signature), statement word reveal, portfolio cards.
 */
(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = matchMedia('(hover: none), (pointer: coarse)').matches;
  const damp = (k, dt) => 1 - Math.exp(-k * dt);
  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  /* ---------------- smooth scroll (Lenis) ---------------- */
  let lenis = null;
  if (window.Lenis && !reduceMotion) {
    lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: true });
    document.querySelectorAll('a[href^="#"]').forEach((a) => {
      a.addEventListener('click', (e) => {
        const id = a.getAttribute('href');
        if (id.length > 1 && document.querySelector(id)) { e.preventDefault(); lenis.scrollTo(id, { duration: 1.6 }); }
      });
    });
  }

  /* ---------------- cursor ---------------- */
  const cursor = document.querySelector('.cursor');
  const cur = { x: -100, y: -100, tx: -100, ty: -100, seen: false };
  if (!isTouch) {
    window.addEventListener('pointermove', (e) => {
      cur.tx = e.clientX; cur.ty = e.clientY;
      if (!cur.seen) { cur.x = cur.tx; cur.y = cur.ty; cur.seen = true; }
      cursor.classList.remove('is-hidden');
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => cursor.classList.add('is-hidden'));
  }

  /* ---------------- card frames: border with the notched label tab ---------------- */
  const cards = [...document.querySelectorAll('.card')];
  function framePath(w, h, tab, labelW) {
    const r = 12, dw = 34;                          // corner radius, width of the diagonal step
    const nx = Math.max(r + 10, w - labelW - dw - 18); // where the step starts
    const top = h - tab;                             // bottom edge of the right part
    return [
      `M${r} .5`, `H${w - r}`, `Q${w - 0.5} .5 ${w - 0.5} ${r}`,
      `V${top - r}`, `Q${w - 0.5} ${top} ${w - r} ${top}`,
      `H${nx + dw}`,
      `C${nx + dw * 0.45} ${top} ${nx + dw * 0.55} ${h - 0.5} ${nx} ${h - 0.5}`,
      `H${r}`, `Q.5 ${h - 0.5} .5 ${h - r}`, `V${r}`, `Q.5 .5 ${r} .5`, 'Z',
    ].join(' ');
  }
  function layoutCard(card) {
    const w = card.clientWidth, h = card.clientHeight;
    const tab = parseFloat(getComputedStyle(card).getPropertyValue('--tab')) || 46;
    const label = card.querySelector('.card__label');
    const svg = card.querySelector('.card__frame');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.querySelector('path').setAttribute('d', framePath(w, h, tab, label.offsetWidth));
  }
  const ro = new ResizeObserver((entries) => entries.forEach((e) => layoutCard(e.target)));
  cards.forEach((c) => ro.observe(c));
  document.fonts && document.fonts.ready.then(() => cards.forEach(layoutCard));

  /* ---------------- card hover: mockup turns to face you, follows the pointer ---------------- */
  const tilt = cards.map((card) => ({
    card, img: card.querySelector('.card__media img'),
    hover: false, mx: 0, my: 0, ry: -16, rx: 7, s: 1,
  }));
  tilt.forEach((t) => {
    t.card.addEventListener('pointerenter', () => { t.hover = true; document.body.classList.add('cursor-view'); });
    t.card.addEventListener('pointerleave', () => { t.hover = false; document.body.classList.remove('cursor-view'); });
    t.card.addEventListener('pointermove', (e) => {
      const r = t.card.getBoundingClientRect();
      t.mx = (e.clientX - r.left) / r.width - 0.5;
      t.my = (e.clientY - r.top) / r.height - 0.5;
    });
  });

  /* ---------------- scroll reveal ---------------- */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      const col = e.target.closest('.work__col');
      const delay = col ? Number(col.dataset.col) * 90 : 0;
      setTimeout(() => e.target.classList.add('is-in'), delay);
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));

  /* ---------------- nav: liquid-glass lens follows the section under the 45% line ---------------- */
  const navLinks = document.querySelector('.nav__links');
  const links = [...navLinks.querySelectorAll('a')];
  const pill = navLinks.querySelector('.nav__pill');
  const cta = document.querySelector('.nav__cta');
  const inView = new Set();
  let lensOn = null;
  // lens edges ride springs (stepped in the main loop); the leading edge is stiffer,
  // so the lens stretches toward its target and the tail catches up
  const lens = { l: 0, r: 0, vl: 0, vr: 0, tl: 0, tr: 0, idle: true };
  const aimLens = (snap) => {
    lens.tl = lensOn.offsetLeft; lens.tr = lens.tl + lensOn.offsetWidth;
    if (snap || reduceMotion) { lens.l = lens.tl; lens.r = lens.tr; lens.vl = lens.vr = 0; }
    lens.idle = false;
  };
  function stepLens(dt) {
    if (lens.idle) return;
    const right = lens.tl + lens.tr > lens.l + lens.r;
    const kl = right ? 110 : 420, kr = right ? 420 : 110;
    for (let i = 0, h = dt / 4; i < 4; i++) {
      lens.vl += (kl * (lens.tl - lens.l) - 1.5 * Math.sqrt(kl) * lens.vl) * h; lens.l += lens.vl * h;
      lens.vr += (kr * (lens.tr - lens.r) - 1.5 * Math.sqrt(kr) * lens.vr) * h; lens.r += lens.vr * h;
    }
    const speed = Math.abs(lens.vl) + Math.abs(lens.vr);
    if (speed < 1 && Math.abs(lens.tl - lens.l) + Math.abs(lens.tr - lens.r) < 0.2) {
      lens.l = lens.tl; lens.r = lens.tr; lens.vl = lens.vr = 0; lens.idle = true;
    }
    const w = lens.r - lens.l;
    const lift = Math.min(1, speed / 2400);                                      // lifts (taller, clearer) while moving
    const squash = Math.min(0.2, Math.max(0, w / (lens.tr - lens.tl) - 1) * 0.3); // and thins as it stretches
    pill.style.setProperty('--x', `${lens.l.toFixed(2)}px`);
    pill.style.setProperty('--w', `${w.toFixed(2)}px`);
    pill.style.setProperty('--lift', lift.toFixed(3));
    pill.style.setProperty('--sy', (1 + lift * 0.22 - squash).toFixed(3));
  }
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((e) => (e.isIntersecting ? inView.add(e.target.id) : inView.delete(e.target.id)));
    const active = links.find((a) => inView.has(a.hash.slice(1)));
    links.forEach((a) => {
      a.classList.toggle('is-active', a === active);
      if (a === active) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
    });
    const wasShown = navLinks.classList.contains('has-active');
    navLinks.classList.toggle('has-active', !!active);
    cta.classList.toggle('is-active', inView.has('contact'));
    if (active) { lensOn = active; aimLens(!wasShown); }   // appears in place, slides from then on
  }, { rootMargin: '-45% 0px -55% 0px' });
  [...links.map((a) => a.hash), '#contact'].forEach((id) => { const s = document.querySelector(id); if (s) spy.observe(s); });
  new ResizeObserver(() => lensOn && aimLens(true)).observe(navLinks);   // link widths shift when the web font lands

  // refraction maps: red = x shift, green = y shift, neutral (128) in the middle, strongest at the rim.
  // Only Chromium applies SVG filters in backdrop-filter; elsewhere the glass stays blurred.
  if (/Chrome\//.test(navigator.userAgent)) {
    const prof = [[0, 1], [0.25, 0.55], [0.6, 0.18], [1, 0]];                  // rim -> inside: shift strength
    const stops = (zone, ch) => {
      const c = (d) => { const v = Math.round(128 + 127 * d); return ch === 'r' ? `rgb(${v},0,0)` : `rgb(0,${v},0)`; };
      const s = (o, d) => `<stop offset="${o.toFixed(2)}%" stop-color="${c(d)}"/>`;
      return prof.map(([t, d]) => s(t * zone * 100, d)).join('') + [...prof].reverse().map(([t, d]) => s(100 - t * zone * 100, -d)).join('');
    };
    const glassMap = (el) => {
      const w = Math.max(el.offsetWidth, 1), h = Math.max(el.offsetHeight, 1);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`
        + `<linearGradient id="x">${stops(Math.min(0.5, h * 0.5 / w), 'r')}</linearGradient>`
        + `<linearGradient id="y" x2="0" y2="1">${stops(0.45, 'g')}</linearGradient>`
        + '<rect width="100%" height="100%" fill="url(#x)"/><rect width="100%" height="100%" fill="url(#y)" style="mix-blend-mode:screen"/></svg>';
      return `data:image/svg+xml,${encodeURIComponent(svg)}`;
    };
    [['glass-bar', navLinks], ['glass-lens', links[0]], ['glass-cta', cta]].forEach(([id, el]) => {
      document.querySelector(`#${id} feImage`).setAttribute('href', glassMap(el));
    });
    document.documentElement.classList.add('has-refraction');
  }

  /* ---------------- pinned stage ---------------- */
  const stage = document.getElementById('stage');
  const heroEl = document.getElementById('hero');
  const sigSvg = stage && stage.querySelector('.signature');
  const sigText = sigSvg && sigSvg.querySelector('text');
  const rows = [...document.querySelectorAll('.marquee__row')];
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);   // easeInOutCubic
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (c1, c2, t) => `rgb(${c1.map((v, i) => Math.round(lerp(v, c2[i], t))).join(',')})`;
  const BG_BASE = [14, 14, 16], BG_STAGE = [30, 10, 13];

  /* ---------------- statement: split into words ---------------- */
  const stmt = document.querySelector('.statement');
  const stmtText = stmt && stmt.querySelector('.statement__text');
  const words = [];
  if (stmtText) {
    const frag = document.createDocumentFragment();
    stmtText.childNodes.forEach((node) => {
      const hl = node.nodeName === 'EM';
      node.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
        const s = document.createElement('span');
        s.className = hl ? 'w w--hl' : 'w';
        s.textContent = part;
        frag.appendChild(s); words.push({ el: s, hl });
      });
    });
    stmtText.textContent = '';
    stmtText.appendChild(frag);
  }

  /* ---------------- column parallax ---------------- */
  const cols = [...document.querySelectorAll('.work__col')];
  const grid = document.querySelector('.work__grid');
  const colY = cols.map(() => 0);
  const workEl = document.getElementById('services') || document.getElementById('work');   // page colour returns to base as this arrives

  /* ---------------- one loop for everything ---------------- */
  let last = performance.now();
  function raf(now) {
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    if (lenis) lenis.raf(now);
    const vh = window.innerHeight;

    // cursor
    if (!isTouch) {
      cur.x += (cur.tx - cur.x) * damp(22, dt);
      cur.y += (cur.ty - cur.y) * damp(22, dt);
      cursor.style.transform = `translate3d(${cur.x}px, ${cur.y}px, 0)`;
    }

    // ---- pinned stage timeline (p: 0 -> 1 while the stage is pinned) ----
    if (stage) {
      const sr = stage.getBoundingClientRect();
      const p = clamp01(-sr.top / Math.max(1, stage.offsetHeight - vh));
      const W = window.innerWidth;
      const e1 = ease(clamp01(p / 0.32));                 // full screen -> card
      const e2 = ease(clamp01((p - 0.36) / 0.32));        // card -> smaller card
      const out = ease(clamp01((p - 0.8) / 0.16));        // card leaves
      const cardW = lerp(1, Math.max(0.36, Math.min(0.8, 460 / W)), e1) * lerp(1, 0.6, e2);
      const cardH = lerp(1, 0.76, e1) * lerp(1, 0.62, e2);
      heroEl.style.setProperty('--is', `${((1 - cardW) * 50).toFixed(3)}%`);
      heroEl.style.setProperty('--it', `${((1 - cardH) * 50).toFixed(3)}%`);
      heroEl.style.setProperty('--ir', `${(16 * e1).toFixed(1)}px`);
      heroEl.style.setProperty('--hs', (1 - out * 0.12).toFixed(4));
      heroEl.style.opacity = (1 - out).toFixed(3);
      // name + side copy fade so the card holds just the portrait, like Lando's face card
      heroEl.style.setProperty('--chrome', (1 - clamp01(e1 * 1.8)).toFixed(3));
      // portrait drains to black & white as it becomes the card
      heroEl.style.setProperty('--gs', clamp01(e1 * 1.3).toFixed(3));

      // marquees slide in opposite directions behind the card
      const mq = clamp01((p - 0.08) / 0.18) * (1 - out);
      stage.style.setProperty('--mq-o', mq.toFixed(3));
      rows.forEach((row) => {
        const dir = Number(row.dataset.dir);
        const x = dir < 0 ? lerp(0, -45, p) : lerp(-45, 0, p);
        row.style.transform = `translate3d(${x.toFixed(2)}vw, 0, 0)`;
      });

      // signature draws over the card, then leaves with it
      if (sigText) {
        const sv = reduceMotion ? 1 : clamp01((p - 0.3) / 0.42);
        sigText.style.setProperty('--sig', sv.toFixed(4));
        sigText.style.setProperty('--sig-fill', clamp01((sv - 0.8) / 0.2).toFixed(3));
        sigSvg.style.setProperty('--sig-o', (1 - out).toFixed(3));
      }

      // page colour: deep crimson-black around the card, back to base for the work section
      let bgT = e1;
      if (workEl) {
        const wr = workEl.getBoundingClientRect();
        bgT *= 1 - clamp01((vh * 0.75 - wr.top) / (vh * 0.4));
      }
      document.body.style.backgroundColor = mix(BG_BASE, BG_STAGE, bgT);
    }

    // ---- statement: words light up, highlighted words are wiped in with a bar ----
    if (stmt && words.length) {
      const r = stmt.getBoundingClientRect();
      const q = reduceMotion ? 1 : clamp01((vh * 0.6 - r.top) / Math.max(1, r.height - vh * 0.4));
      const n = words.length, pos = q * (n + 3);
      words.forEach((w, i) => {
        if (!w.hl) {
          w.el.style.setProperty('--wo', (0.12 + 0.88 * clamp01(pos - i)).toFixed(3));
        } else {
          const lp = clamp01((pos - i) / 2.2);
          const grow = lp < 0.5;
          w.el.style.setProperty('--bar-origin', grow ? 'left' : 'right');
          w.el.style.setProperty('--bar', (grow ? lp * 2 : (1 - lp) * 2).toFixed(3));
          w.el.style.setProperty('--wo', lp < 0.5 ? '0' : '1');
        }
      });
    }

    // column parallax: offset columns drift at a different speed (desktop only)
    if (grid && !reduceMotion && window.innerWidth > 1100) {
      const r = grid.getBoundingClientRect();
      const p = (vh - r.top) / (vh + r.height);           // 0 -> 1 across the section
      cols.forEach((c, i) => {
        const goal = (i % 2 ? -1 : 0.35) * (p - 0.5) * 140;
        colY[i] += (goal - colY[i]) * damp(10, dt);
        c.style.transform = `translate3d(0, ${colY[i].toFixed(2)}px, 0)`;
      });
    } else cols.forEach((c) => { c.style.transform = ''; });

    stepLens(dt);

    // card tilt
    tilt.forEach((t) => {
      const gy = t.hover ? t.mx * 22 : -16, gx = t.hover ? -t.my * 14 : 7, gs = t.hover ? 1.06 : 1;
      const k = damp(7, dt);
      t.ry += (gy - t.ry) * k; t.rx += (gx - t.rx) * k; t.s += (gs - t.s) * k;
      t.img.style.setProperty('--ry', `${t.ry.toFixed(2)}deg`);
      t.img.style.setProperty('--rx', `${t.rx.toFixed(2)}deg`);
      t.img.style.setProperty('--s', t.s.toFixed(4));
    });

    requestAnimationFrame(raf);
  }
  requestAnimationFrame(raf);
})();
