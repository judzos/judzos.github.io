document.documentElement.classList.add('js');

const reduced = matchMedia('(prefers-reduced-motion: reduce)');


// Use the workspace dark palette until a reader chooses light mode.
const root = document.documentElement;
const toggle = document.querySelector('.mode-toggle');
const isDark = () => root.dataset.mode !== 'light';
const syncToggle = () => {
  toggle.setAttribute('aria-pressed', String(isDark()));
  dispatchEvent(new Event('modechange'));
};
toggle.addEventListener('click', () => {
  root.dataset.mode = isDark() ? 'light' : 'dark';
  try { localStorage.setItem('mode', root.dataset.mode); } catch {}
  syncToggle();
});

syncToggle();

// Copy keys
document.querySelectorAll('[data-copy]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const text = document.getElementById(btn.dataset.copy).textContent.trim();
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(document.getElementById(btn.dataset.copy));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      btn.textContent = 'Selected';
    }
    setTimeout(() => { btn.textContent = 'Copy'; }, 1600);
  });
});

// Lesson phase tabs
const tabs = [...document.querySelectorAll('[role="tab"]')];
const select = (tab, focus) => {
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tab.focus();
};
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => select(tab));
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (e.key === 'Home') select(tabs[0], true);
    else if (e.key === 'End') select(tabs[tabs.length - 1], true);
    else if (step) select(tabs[(i + step + tabs.length) % tabs.length], true);
    else return;
    e.preventDefault();
  });
});
if (tabs.length) select(tabs[0]);

// Videos: play while on screen unless reduced motion; the toggle always works
document.querySelectorAll('.player').forEach((fig) => {
  const video = fig.querySelector('video');
  const btn = fig.querySelector('.player__toggle');
  let userPaused = reduced.matches;
  const sync = () => {
    const playing = !video.paused;
    btn.textContent = playing ? 'Pause' : 'Play';
    btn.setAttribute('aria-pressed', String(playing));
  };
  video.addEventListener('play', sync);
  video.addEventListener('pause', sync);
  btn.addEventListener('click', () => {
    if (video.paused) { userPaused = false; video.play().catch(() => {}); }
    else { userPaused = true; video.pause(); }
  });
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !userPaused) video.play().catch(() => {});
    else if (!entry.isIntersecting) video.pause();
  }, { threshold: 0.35 }).observe(fig);
  sync();
});

// The hero: a walk through a stoa. The Lyceum was a school of covered walks,
// where people learned on their feet. Two rows of fluted columns pass by, lit
// from the far end, under a map of ideas that joins up as you approach it.
// Still under reduced motion.
const canvas = document.querySelector('.field');
if (canvas && canvas.getContext) {
  const ctx = canvas.getContext('2d');
  const pause = document.querySelector('.field__toggle');
  const css = getComputedStyle(root);
  const readInks = () => Object.fromEntries(['paper', 'ink', 'accent', 'star'].map((n) => [n, css.getPropertyValue(`--color-${n}`).trim()]));
  let inks = readInks();

  // Metres, more or less. The eye is at the origin and z runs away from it.
  const AISLE = 1.75, GAP = 2.1, TALL = 3.5, EYE = 1.15, BASE_R = 0.36, TOP_R = 0.28;
  const DEPTH = 15, NEAR = 0.3, FAR = DEPTH * GAP, PACE = 0.62;
  const FLUTES = 18;
  const flutes = Array.from({ length: FLUTES + 1 }, (_, i) => {
    const a = (i / FLUTES) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)];
  });

  // The map overhead repeats every SPAN metres, so the walk never ends
  let seed = 23;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const SPAN = 24;
  const stars = Array.from({ length: 34 }, (_, i) => ({
    x: (rand() - 0.5) * 5.4, y: 4.1 + rand() * 2.6, z: ((i + rand() * 0.8) / 34) * SPAN, big: rand() < 0.22,
  }));
  // Each idea builds on its nearest one or two earlier ones
  const links = [];
  stars.forEach((s, i) => {
    const before = [1, 2, 3, 4, 5].map((k) => {
      const j = (i - k + stars.length) % stars.length, wrap = i - k < 0 ? -SPAN : 0;
      return { j, wrap, d: Math.hypot(s.x - stars[j].x, s.y - stars[j].y, s.z - stars[j].z - wrap) };
    }).sort((a, b) => a.d - b.d);
    links.push([i, before[0]]);
    if (i % 3 === 0) links.push([i, before[1]]);
  });

  let w = 0, h = 0, cx = 0, cy = 0, f = 0, words = 0, wide = true;
  let raf = 0, visible = true, paused = false, last = 0, walked = 1.2, lit = 0, gaze = 0, gazeTo = 0;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const px = (x, z) => cx + ((x - gaze * 0.55) * f) / z - gaze * f * 0.12;
  const py = (y, z) => cy - ((y - EYE) * f) / z;

  const quad = (x1, y1, z1, x2, y2, z2, x3, y3, z3, x4, y4, z4) => {
    ctx.beginPath();
    ctx.moveTo(px(x1, z1), py(y1, z1));
    ctx.lineTo(px(x2, z2), py(y2, z2));
    ctx.lineTo(px(x3, z3), py(y3, z3));
    ctx.lineTo(px(x4, z4), py(y4, z4));
    ctx.closePath();
  };
  // Paint opaque paper first so nearer stone hides what is behind it
  const stone = (alpha, shade, ink = inks.ink) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = inks.paper;
    ctx.fill();
    ctx.globalAlpha = alpha * shade;
    ctx.fillStyle = ink;
    ctx.fill();
  };

  // Columns light up from the far end toward the reader when the page opens
  const seen = (z) => clamp((FAR - z) / (GAP * 2.5)) * clamp((lit * (FAR + 5) - (FAR - z)) / 5);

  const column = (side, z) => {
    const show = seen(z);
    if (show <= 0) return;
    const x = side * AISLE, near = clamp(1 - z / FAR), dark = isDark();
    const base = 0.12, neck = TALL - 0.34;
    // Outline of the shaft in one opaque piece, so the flutes leave no seams.
    // Its foot follows the curve of the flutes that face the eye.
    ctx.beginPath();
    ctx.moveTo(px(x - TOP_R, z), py(neck, z));
    ctx.lineTo(px(x + TOP_R, z), py(neck, z));
    flutes.filter(([c, s]) => c * -x + s * -z > BASE_R * 0.9)
      .map(([c, s]) => [px(x + c * BASE_R, z + s * BASE_R), py(base, z + s * BASE_R)])
      .sort((a, b) => b[0] - a[0])
      .forEach(([sx, sy]) => ctx.lineTo(sx, sy));
    ctx.closePath();
    stone(show, dark ? 0.05 : 0.1);
    for (let i = 0; i < FLUTES; i++) {
      const [c1, s1] = flutes[i], [c2, s2] = flutes[i + 1];
      const c = (c1 + c2) / 2, s = (s1 + s2) / 2;
      // Skip flutes facing away from the eye
      if (c * -x + s * -z < BASE_R * 0.9) continue;
      const rim = clamp(s + 0.62) ** 1.5, inner = clamp(-c * side);
      const shade = dark ? 0.05 + rim * 0.75 * (0.35 + inner) + inner * 0.16 : 0.44 - rim * 0.3 * (0.4 + inner) - inner * 0.2;
      const t1 = 0.1, t2 = 0.9, a1 = c1 + (c2 - c1) * t1, a2 = c1 + (c2 - c1) * t2, b1 = s1 + (s2 - s1) * t1, b2 = s1 + (s2 - s1) * t2;
      quad(x + a1 * BASE_R, base, z + b1 * BASE_R, x + a1 * TOP_R, neck, z + b1 * TOP_R, x + a2 * TOP_R, neck, z + b2 * TOP_R, x + a2 * BASE_R, base, z + b2 * BASE_R);
      ctx.globalAlpha = show * shade * (0.55 + near * 0.45);
      ctx.fillStyle = inks.ink;
      ctx.fill();
      if (rim * inner > 0.05) {
        ctx.globalAlpha = show * rim * inner * 0.8;
        ctx.fillStyle = inks.accent;
        ctx.fill();
      }
    }
    // Plinth, then the flared cushion and square slab of a Doric capital
    const face = z - BASE_R, slab = BASE_R, foot = 0.43, k = dark ? 1 : 1.5;
    quad(x - foot, 0, face, x - foot, base, face, x + foot, base, face, x + foot, 0, face);
    stone(show, 0.14 * k);
    quad(x - TOP_R, neck, z, x - slab, TALL - 0.16, face, x + slab, TALL - 0.16, face, x + TOP_R, neck, z);
    stone(show, 0.2 * k);
    quad(x - slab, TALL - 0.16, face, x - slab, TALL, face, x + slab, TALL, face, x + slab, TALL - 0.16, face);
    stone(show, 0.28 * k);
    const inside = x - side * slab;
    if (face > NEAR) {
      quad(inside, TALL - 0.16, face, inside, TALL, face, inside, TALL, z + BASE_R, inside, TALL - 0.16, z + BASE_R);
      stone(show, 0.45, inks.accent);
    }
  };

  // The beam resting on one bay of columns: underside, then the face you see
  const beam = (side, z) => {
    const a = Math.max(NEAR, z - GAP), b = z, show = seen(z);
    if (show <= 0 || b <= a) return;
    const inner = side * (AISLE - BASE_R), outer = side * (AISLE + BASE_R), top = TALL + 0.62, k = isDark() ? 1 : 1.4;
    quad(inner, TALL, a, outer, TALL, a, outer, TALL, b, inner, TALL, b);
    stone(show, 0.05 * k);
    quad(inner, TALL, a, inner, top, a, inner, top, b, inner, TALL, b);
    stone(show, 0.13 * k);
    quad(inner, TALL + 0.24, a, inner, TALL + 0.29, a, inner, TALL + 0.29, b, inner, TALL + 0.24, b);
    ctx.globalAlpha = show * 0.5;
    ctx.fillStyle = inks.accent;
    ctx.fill();
    quad(inner, top - 0.05, a, inner, top, a, inner, top, b, inner, top - 0.05, b);
    ctx.globalAlpha = show * 0.45;
    ctx.fillStyle = inks.ink;
    ctx.fill();
  };

  const floor = (offset) => {
    ctx.strokeStyle = inks.ink;
    ctx.lineWidth = 1;
    for (let k = 0; k <= DEPTH * 2; k++) {
      const z = k * (GAP / 2) - (offset % (GAP / 2));
      if (z < NEAR) continue;
      ctx.globalAlpha = 0.2 * seen(z);
      ctx.beginPath();
      ctx.moveTo(px(-AISLE, z), py(0, z));
      ctx.lineTo(px(AISLE, z), py(0, z));
      ctx.stroke();
    }
    ctx.globalAlpha = 0.16 * lit;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(px((i / 2) * AISLE, 1), py(0, 1));
      ctx.lineTo(px((i / 2) * AISLE, FAR), py(0, FAR));
      ctx.stroke();
    }
    // Light from the far door, spilling along the paving
    const spill = ctx.createLinearGradient(0, py(0, FAR), 0, py(0, 1.8));
    spill.addColorStop(0, inks.accent);
    spill.addColorStop(1, inks.accent + '00');
    quad(-0.35, 0, FAR, 0.35, 0, FAR, AISLE * 0.8, 0, 1.8, -AISLE * 0.8, 0, 1.8);
    ctx.globalAlpha = 0.3 * lit;
    ctx.fillStyle = spill;
    ctx.fill();
  };

  const sky = () => {
    const place = (s, wrap = 0) => {
      const from = ((s.z - (walked % SPAN)) % SPAN + SPAN) % SPAN;
      return from + wrap;
    };
    // An idea joins the map as you come within reach of it
    const reach = (z) => clamp((19 - z) / 7) * clamp((z - 1) / 1.5) * lit;
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = inks.star;
    links.forEach(([i, to]) => {
      const a = stars[i], b = stars[to.j], za = place(a);
      const zb = za - (a.z - b.z - to.wrap);
      if (zb < 0.9) return;
      const grow = reach(za);
      if (grow <= 0) return;
      const x1 = px(b.x, zb), y1 = py(b.y, zb), x2 = px(a.x, za), y2 = py(a.y, za);
      ctx.globalAlpha = 0.6 * grow * clamp((zb - 0.9) / 1.5);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + (x2 - x1) * grow, y1 + (y2 - y1) * grow);
      ctx.stroke();
    });
    stars.forEach((s) => {
      const z = place(s);
      if (z < 0.9) return;
      const near = reach(z), r = Math.min(7, ((s.big ? 0.055 : 0.032) * f) / z + 0.7);
      const x = px(s.x, z), y = py(s.y, z);
      ctx.fillStyle = inks.star;
      ctx.globalAlpha = 0.16 * near;
      ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, 7); ctx.fill();
      ctx.globalAlpha = (0.25 + 0.75 * near) * clamp((SPAN - z) / 4) * clamp((z - 0.9) / 1.5) * lit;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    });
  };

  // Fade the scene out where the words sit
  const mask = () => {
    const g = wide ? ctx.createLinearGradient(words, 0, words + w * 0.14, 0) : ctx.createLinearGradient(0, h, 0, 0);
    if (wide) { g.addColorStop(0, 'transparent'); g.addColorStop(1, '#000'); }
    else {
      const end = clamp(1 - Math.min(w, 480) / h);
      g.addColorStop(0, 'transparent'); g.addColorStop(end, 'transparent'); g.addColorStop(Math.min(1, end + 90 / h), '#000'); g.addColorStop(1, '#000');
    }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  };

  const draw = () => {
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    const gx = px(0, FAR), gy = py(1.3, FAR), glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, f * 0.42);
    glow.addColorStop(0, inks.accent);
    glow.addColorStop(1, inks.accent + '00');
    ctx.globalAlpha = 0.5 * lit;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    sky();
    const offset = walked % GAP;
    floor(walked);
    for (let k = DEPTH; k >= 0; k--) {
      const z = k * GAP - offset;
      for (const side of [-1, 1]) {
        beam(side, z - BASE_R + GAP);
        if (z > BASE_R + NEAR) column(side, z);
      }
    }
    mask();
  };

  const resize = () => {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    w = r.width; h = r.height;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    wide = innerWidth > 960;
    const tall = wide ? h : Math.min(w, 480);
    words = canvas.parentElement.querySelector('.hero__text').getBoundingClientRect().right - r.left;
    cx = wide ? (words + w) / 2 : w * 0.5;
    cy = tall * (wide ? 0.68 : 0.7);
    f = wide ? Math.min(h * 0.85, w * 0.55) : tall * 0.85;
  };

  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    walked += dt * PACE;
    lit = Math.min(1, lit + dt / 2.8);
    gaze += (gazeTo - gaze) * Math.min(1, dt * 2.5);
    draw();
  };
  const start = () => { if (!raf && visible && !paused && !reduced.matches) { last = 0; raf = requestAnimationFrame(loop); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  const still = () => { lit = 1; draw(); };

  resize();
  reduced.matches ? still() : start();
  addEventListener('resize', () => { resize(); draw(); });
  addEventListener('modechange', () => { inks = readInks(); draw(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); }).observe(canvas);
  const hero = canvas.parentElement;
  hero.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') gazeTo = (e.clientX / innerWidth - 0.5) * 1.2; });
  hero.addEventListener('pointerleave', () => { gazeTo = 0; });
  const sync = () => { pause.hidden = reduced.matches; };
  sync();
  reduced.addEventListener('change', () => { sync(); reduced.matches ? (stop(), still()) : start(); });
  pause.addEventListener('click', () => {
    paused = !paused;
    pause.setAttribute('aria-pressed', String(!paused));
    pause.textContent = paused ? 'Play motion' : 'Pause motion';
    paused ? (stop(), still()) : start();
  });
}
