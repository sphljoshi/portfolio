/**
 * Footer playground: the letters of LET'S TALK and the skill pills drop into
 * the footer as physical objects. Grab and throw them, brush past to nudge
 * them, double-click (or tap empty space) to kick everything into the air.
 *
 * Physics: Matter.js. The pieces stay real DOM elements (crisp text, the
 * "Start a project" pill stays a link); js only moves them with transforms.
 */
(() => {
  const pit = document.querySelector('.foot__pit');
  if (!pit || !window.Matter) return;                                   // static layout stays
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const { Engine, Bodies, Body, Composite, Constraint, Query } = Matter;
  const els = [...pit.querySelectorAll('.fb')];
  const counter = pit.querySelector('.foot__count');

  pit.classList.add('is-physics');

  const engine = Engine.create({ enableSleeping: true });
  engine.gravity.y = 1.15;
  const world = engine.world;

  let W = 0, H = 0, walls = [];
  const items = [];                        // { el, body, w, h }

  function setWalls() {
    if (walls.length) Composite.remove(world, walls);
    const t = 200, o = { isStatic: true, friction: 0.6, restitution: 0.2 };
    walls = [
      Bodies.rectangle(W / 2, H + t / 2, W * 3, t, o),                  // floor
      Bodies.rectangle(-t / 2, H / 2 - 1500, t, H + 3000, o),           // left
      Bodies.rectangle(W + t / 2, H / 2 - 1500, t, H + 3000, o),        // right
      Bodies.rectangle(W / 2, -2600, W * 3, t, o),                      // lid, far above
    ];
    Composite.add(world, walls);
  }

  // Size a letter to its actual ink, not its text box: Anton's glyphs overflow the
  // line box, which would make letters sink into the floor and overlap.
  const measureCtx = document.createElement('canvas').getContext('2d');
  function fitLetter(el) {
    const cs = getComputedStyle(el);
    measureCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = measureCtx.measureText(el.textContent);
    const inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    // wrap the text in a plain block (the .fb itself is a flex box), then find its baseline
    const inner = document.createElement('span');
    inner.style.cssText = `display:block;line-height:${cs.lineHeight}`;
    inner.textContent = el.textContent;
    el.textContent = '';
    el.appendChild(inner);
    const mark = document.createElement('i');
    mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    inner.appendChild(mark);
    const baseline = mark.offsetTop - inner.offsetTop;
    inner.removeChild(mark);
    // shift so the ink's top-left corner sits at the element's top-left
    inner.style.transform = `translate(${m.actualBoundingBoxLeft.toFixed(1)}px, ${(m.actualBoundingBoxAscent - baseline).toFixed(1)}px)`;
    el.style.width = `${inkW}px`; el.style.height = `${inkH}px`;
    el.style.display = 'block'; el.style.overflow = 'visible';
    return { w: inkW, h: inkH };
  }

  function build() {
    W = pit.clientWidth; H = pit.clientHeight;
    setWalls();
    const letters = els.filter((e) => e.classList.contains('fb--letter'));
    const sizes = new Map(letters.map((el) => [el, fitLetter(el)]));
    // lay LET'S TALK out in a row so the first drop spells it; shrink to fit narrow screens
    const gap = W * 0.012, wordGap = W * 0.035;
    let total = letters.reduce((a, el) => a + sizes.get(el).w, 0) + gap * (letters.length - 1) + wordGap;
    const fit = Math.min(1, (W * 0.94) / total);
    if (fit < 1) {
      letters.forEach((el) => {
        const base = parseFloat(getComputedStyle(el).fontSize);
        el.replaceChildren(el.textContent);                               // undo fitLetter's wrapper
        el.removeAttribute('style');
        el.style.fontSize = `${base * fit}px`;
        sizes.set(el, fitLetter(el));
      });
      total = letters.reduce((a, el) => a + sizes.get(el).w, 0) + gap * (letters.length - 1) + wordGap;
    }
    let cursorX = (W - total) / 2;
    let li = 0;
    els.forEach((el, i) => {
      const isLetter = el.classList.contains('fb--letter');
      const { w, h } = isLetter ? sizes.get(el) : { w: el.offsetWidth, h: el.offsetHeight };
      let x, y, angle;
      if (isLetter) {
        x = cursorX + w / 2;
        cursorX += w + gap + (li === 3 ? wordGap : 0);                    // space after LET'S
        y = -h / 2 - 60 - li * 55; angle = 0; li++;
      } else {
        x = w / 2 + Math.random() * Math.max(1, W - w); y = -500 - i * 110; angle = (Math.random() - 0.5) * 0.8;
      }
      const body = Bodies.rectangle(x, y, w, h, {
        chamfer: { radius: isLetter ? Math.min(w, h) * 0.04 : h / 2 - 0.5 },
        restitution: isLetter ? 0.08 : 0.4,
        friction: isLetter ? 0.7 : 0.35, frictionAir: 0.012,
        density: isLetter ? 0.0022 : 0.0012,
        angle,
      });
      items.push({ el, body, w, h });
      Composite.add(world, body);
    });
  }

  const local = (e) => { const r = pit.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const bodyOf = (target) => { const it = items.find((i) => i.el === target.closest('.fb')); return it && it.body; };
  const bodies = () => items.map((i) => i.body);

  /* ---------------- grab & throw ---------------- */
  let grab = null;                         // { body, constraint, start, moved, el }
  let throws = 0;
  const lines = [
    [1, ''], [10, ' · okay, you’re hooked'], [25, ' · seriously, let’s talk'], [50, ' · this is a sign. email me'],
  ];
  function bumpCounter() {
    throws++;
    let tail = '';
    for (const [n, t] of lines) if (throws >= n) tail = t;
    counter.textContent = `${throws} throw${throws === 1 ? '' : 's'}${tail}`;
  }

  pit.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const p = local(e);
    const body = (e.target.closest('.fb') && bodyOf(e.target)) || Query.point(bodies(), p)[0];
    if (!body) return;
    e.preventDefault();
    Body.setStatic(body, false);
    body.isSleeping && Matter.Sleeping.set(body, false);
    const offset = Matter.Vector.rotate({ x: p.x - body.position.x, y: p.y - body.position.y }, -body.angle);
    const constraint = Constraint.create({ pointA: p, bodyB: body, pointB: offset, stiffness: 0.18, damping: 0.08, length: 0 });
    Composite.add(world, constraint);
    const it = items.find((i) => i.body === body);
    it.el.classList.add('is-held');
    grab = { body, constraint, start: p, moved: 0, el: it.el };
    pit.setPointerCapture(e.pointerId);
  });

  let lastPointer = null;
  pit.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (grab) {
      grab.moved = Math.max(grab.moved, Math.hypot(p.x - grab.start.x, p.y - grab.start.y));
      grab.constraint.pointA = p;
    } else if (e.pointerType === 'mouse' && lastPointer) {
      // brushing past pieces nudges them along with the cursor
      const dx = p.x - lastPointer.x, dy = p.y - lastPointer.y;
      const speed = Math.hypot(dx, dy);
      if (speed > 1) {
        for (const b of bodies()) {
          const d = Math.hypot(b.position.x - p.x, b.position.y - p.y);
          const reach = 60 + Math.max(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y) / 2;
          if (d < reach) {
            Matter.Sleeping.set(b, false);
            const k = 0.00006 * b.mass * (1 - d / reach) * Math.min(speed, 40);
            Body.applyForce(b, p, { x: dx * k, y: dy * k - 0.0004 * b.mass });
          }
        }
      }
    }
    lastPointer = p;
  });
  pit.addEventListener('pointerleave', () => { lastPointer = null; });

  function release(e) {
    if (!grab) return;
    Composite.remove(world, grab.constraint);
    grab.el.classList.remove('is-held');
    if (grab.moved > 6) {
      grab.el.dataset.dragged = '1';                                   // so the CTA link doesn't fire after a throw
      if (Matter.Vector.magnitude(grab.body.velocity) > 4) bumpCounter();
    }
    grab = null;
    if (e && pit.hasPointerCapture(e.pointerId)) pit.releasePointerCapture(e.pointerId);
  }
  pit.addEventListener('pointerup', release);
  pit.addEventListener('pointercancel', release);

  pit.addEventListener('click', (e) => {
    const fb = e.target.closest('.fb');
    if (fb && fb.dataset.dragged) { e.preventDefault(); delete fb.dataset.dragged; }
  });

  /* ---------------- kick everything into the air ---------------- */
  function shake() {
    for (const b of bodies()) {
      Matter.Sleeping.set(b, false);
      Body.setVelocity(b, { x: (Math.random() - 0.5) * 16, y: -10 - Math.random() * 12 });
      Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.35);
    }
  }
  pit.addEventListener('dblclick', (e) => { if (!e.target.closest('.fb')) shake(); });
  let tap = null;
  pit.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !e.target.closest('.fb')) tap = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  pit.addEventListener('pointerup', (e) => {
    if (tap && performance.now() - tap.t < 300 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) shake();
    tap = null;
  });

  /* ---------------- run only while the footer is on screen ---------------- */
  let visible = false, built = false;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !built) { built = true; build(); }
  }, { threshold: 0.2 }).observe(pit);

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(now - last, 33); last = now;
    if (!visible || !built) return;
    Engine.update(engine, dt);
    for (const { el, body, w, h } of items) {
      const { x, y } = body.position;
      el.style.transform = `translate3d(${(x - w / 2).toFixed(1)}px, ${(y - h / 2).toFixed(1)}px, 0) rotate(${body.angle.toFixed(4)}rad)`;
    }
  }
  requestAnimationFrame(frame);

  /* ---------------- keep everything inside on resize ---------------- */
  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (!built) return;
      W = pit.clientWidth; H = pit.clientHeight;
      setWalls();
      for (const { body, w } of items) {
        Matter.Sleeping.set(body, false);
        const x = Math.min(Math.max(body.position.x, w / 2), W - w / 2);
        Body.setPosition(body, { x, y: Math.min(body.position.y, H - 40) });
      }
    }, 150);
  });
})();
