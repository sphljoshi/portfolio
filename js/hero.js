/**
 * Hero: preloader, intro animation and subtle mouse parallax.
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
  const par = { x: 0, y: 0, tx: 0, ty: 0 };
  if (!isTouch && !reduceMotion) {
    window.addEventListener('pointermove', (e) => {
      par.tx = e.clientX / window.innerWidth - 0.5;
      par.ty = e.clientY / window.innerHeight - 0.5;
    }, { passive: true });
  }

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
    }
    requestAnimationFrame(frame);
  }

  /* ---------------- boot ---------------- */
  const loader = document.querySelector('.loader');
  const count = document.querySelector('.loader__count');

  function runCounter(ms) {
    return new Promise((res) => {
      const start = performance.now();
      const step = (now) => {
        const p = Math.min((now - start) / ms, 1);
        count.textContent = Math.round((1 - Math.pow(1 - p, 3)) * 100);
        p < 1 ? requestAnimationFrame(step) : res();
      };
      requestAnimationFrame(step);
    });
  }

  const loadImg = (im) => (im.decode ? im.decode().catch(() => {}) : Promise.resolve());
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();

  Promise.all([loadImg(img), fontsReady, runCounter(reduceMotion ? 10 : 1300)]).then(() => {
    document.body.classList.add('is-loaded');
    setTimeout(() => document.body.classList.add('is-intro-done'), 2400);
    loader.addEventListener('transitionend', () => loader.remove(), { once: true });
  });

  requestAnimationFrame(frame);
})();
