/**
 * Hero: preloader, intro animation, subtle mouse parallax and eyes that follow the cursor.
 */
(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = matchMedia('(hover: none), (pointer: coarse)').matches;

  const hero = document.getElementById('hero');
  const img = hero.querySelector('.portrait__img');
  const portrait = hero.querySelector('.portrait');
  const title = hero.querySelector('.hero__title');

  const damp = (k, dt) => 1 - Math.exp(-k * dt);

  /* ---------------- parallax: portrait one way, headline the other ---------------- */
  const par = { x: 0, y: 0, tx: 0, ty: 0, cx: null, cy: null };
  if (!isTouch && !reduceMotion) {
    window.addEventListener('pointermove', (e) => {
      par.tx = e.clientX / window.innerWidth - 0.5;
      par.ty = e.clientY / window.innerHeight - 0.5;
      par.cx = e.clientX; par.cy = e.clientY;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { par.cx = null; });
  }

  /* ---------------- eyes: each iris turns toward the cursor ---------------- */
  // reach, as a share of the iris width: well to the side, clearly down, only a little up
  // (the upper lid hides the iris and its highlight past that; the lower lid clips the rest)
  const REACH_X = 0.25, REACH_DOWN = 0.2, REACH_UP = 0.07;
  const irises = [...hero.querySelectorAll('.portrait__iris')].map((el) => ({ el, x: 0, y: 0 }));
  function look(dt) {
    const k = damp(14, dt);
    for (const i of irises) {
      const w = i.el.offsetWidth;
      if (!w) continue;
      let gx = 0, gy = 0;
      if (par.cx !== null) {
        const r = i.el.getBoundingClientRect();
        const s = r.width / w;                    // the pinned stage scales the hero
        const dx = par.cx - (r.left + r.width / 2 - i.x * s);
        const dy = par.cy - (r.top + r.height / 2 - i.y * s);
        const d = Math.hypot(dx, dy) || 1;
        const f = Math.min(1, d / 260) / d;       // full turn once the cursor is ~260px away
        gx = dx * f * w * REACH_X;
        gy = dy * f * w * (dy > 0 ? REACH_DOWN : REACH_UP);
      }
      i.x += (gx - i.x) * k;
      i.y += (gy - i.y) * k;
      i.el.style.transform = `translate3d(${i.x.toFixed(2)}px, ${i.y.toFixed(2)}px, 0)`;
    }
  }

  /* ---------------- description sits on the baseline of "Joshi" ---------------- */
  // Both blocks carry a zero-size .base-probe on their baseline. offsetTop ignores the intro/parallax
  // transforms, so this lines up the resting layout. Mobile stacks the hero differently: CSS only there.
  const metaLeft = hero.querySelector('.meta--left');
  const nameProbe = title.querySelector('.line--2 .base-probe');
  const textProbe = metaLeft && metaLeft.querySelector('.base-probe');
  const stacked = matchMedia('(max-width: 820px)');
  function alignMeta() {
    if (!nameProbe || !textProbe) return;
    metaLeft.style.top = metaLeft.style.bottom = '';
    if (stacked.matches) return;
    // sum offsetTop up to the hero (transformed spans count as offset parents too)
    const topIn = (el, root) => { let y = 0; for (; el && el !== root; el = el.offsetParent) y += el.offsetTop; return y; };
    metaLeft.style.top = `${topIn(nameProbe, hero) - topIn(textProbe, metaLeft)}px`;
    metaLeft.style.bottom = 'auto';
  }
  alignMeta();
  window.addEventListener('resize', alignMeta);
  if (document.fonts) document.fonts.ready.then(alignMeta);

  /* ---------------- stats count up as they fade in ---------------- */
  const counters = [...hero.querySelectorAll('[data-count]')];
  function countUp() {
    if (reduceMotion) return;
    const start = performance.now(), ms = 1600;
    const step = (now) => {
      const p = Math.min((now - start) / ms, 1), e = 1 - Math.pow(1 - p, 4);   // easeOutQuart
      for (const c of counters) c.textContent = Math.round(e * +c.dataset.count);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  if (!reduceMotion) for (const c of counters) c.textContent = '0';

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    const r = hero.getBoundingClientRect();
    if (r.bottom > 0) {                       // only while the hero is on screen
      par.x += (par.tx - par.x) * damp(3, dt);
      par.y += (par.ty - par.y) * damp(3, dt);
      portrait.style.setProperty('--px', `${(-par.x * 16).toFixed(2)}px`);
      portrait.style.setProperty('--py', `${(-par.y * 8).toFixed(2)}px`);
      title.style.setProperty('--tx', `${(par.x * 34).toFixed(2)}px`);
      title.style.setProperty('--ty', `${(par.y * 14).toFixed(2)}px`);
      look(dt);
    }
    requestAnimationFrame(frame);
  }

  /* ---------------- boot ---------------- */
  const loader = document.querySelector('.loader');
  const count = document.querySelector('.loader__count');

  const sig = document.querySelector('.loader__sig');

  // counter + signature share one progress value
  function runCounter(ms) {
    return new Promise((res) => {
      const start = performance.now();
      const step = (now) => {
        const p = Math.min((now - start) / ms, 1);
        const w = Math.min(p / 0.85, 1);
        const ls = w < 0.5 ? 2 * w * w : 1 - Math.pow(-2 * w + 2, 2) / 2;   // easeInOutQuad
        count.textContent = Math.round(ls * 100);                          // counter tracks the pen
        if (sig) {
          sig.style.setProperty('--ls', ls.toFixed(4));
          sig.style.setProperty('--ls-fill', Math.max(0, (p - 0.7) / 0.3).toFixed(3));
        }
        p < 1 ? requestAnimationFrame(step) : res();
      };
      requestAnimationFrame(step);
    });
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const loadImg = (im) => (im.decode ? im.decode().catch(() => {}) : Promise.resolve());
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  // don't start writing until the script font is in (max 1.5s), so it never draws in a fallback font
  const sigFont = document.fonts
    ? Promise.race([document.fonts.load('190px "Mrs Saint Delafield"', 'Saphal Joshi'), wait(1500)]).catch(() => {})
    : Promise.resolve();

  sigFont.then(() => {
    const counter = runCounter(reduceMotion ? 10 : 2200);
    return Promise.all([loadImg(img), fontsReady, counter]);
  }).then(() => wait(reduceMotion ? 0 : 350)).then(() => {
    document.body.classList.add('is-loaded');
    alignMeta();
    setTimeout(countUp, 1100);                       // with the meta fade-in (.meta transition delay)
    setTimeout(() => document.body.classList.add('is-intro-done'), 2400);
    loader.addEventListener('transitionend', (e) => { if (e.target === loader) loader.remove(); });
  });

  requestAnimationFrame(frame);
})();
