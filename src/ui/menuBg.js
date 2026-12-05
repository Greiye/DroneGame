// Title-menu backdrop: the ruined-Burgh painting with a slow push-in, drifting storm clouds and smoke plumes.
// Canvas 2D, capped resolution, runs only while the title menu is up (not the pause menu).
import bgUrl from '../assets/menu-bg.webp';
import matteUrl from '../assets/menu-fg-matte.png'; // alpha = foreground sparrow + ledge

const IMG_W = 1380, IMG_H = 752;
// Plume sources in image fractions: behind the leaning towers and the street.
const PLUMES = [
  { x: 0.335, y: 0.47, rate: 7, size: 1.0 },
  { x: 0.205, y: 0.58, rate: 5, size: 0.8 },
  { x: 0.47, y: 0.45, rate: 6, size: 0.9 },
  { x: 0.64, y: 0.55, rate: 4, size: 0.7 },
  { x: 0.10, y: 0.80, rate: 3, size: 1.2 },
];

// Tileable (horizontally) fractal value noise, as a grey cloud sprite with alpha.
function cloudTexture(w, h, seed, scale) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const octaves = [];
  for (let o = 0; o < 5; o++) {
    const gx = Math.round(scale * 2 ** o), gy = Math.max(2, Math.round(gx * h / w));
    const g = new Float32Array(gx * (gy + 1));
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    octaves.push({ gx, gy, g });
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0, amp = 0.5;
    for (const { gx, gy, g } of octaves) {
      const fx = x / w * gx, fy = y / h * gy, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = sm(fx - x0), ty = sm(fy - y0), x1 = (x0 + 1) % gx;
      const a = g[y0 * gx + x0], b = g[y0 * gx + x1], c2 = g[(y0 + 1) * gx + x0], e = g[(y0 + 1) * gx + x1];
      v += amp * ((a + (b - a) * tx) + ((c2 + (e - c2) * tx) - (a + (b - a) * tx)) * ty);
      amp *= 0.5;
    }
    const fy = y / (h - 1), edge = Math.min(1, fy / 0.25, (1 - fy) / 0.45);
    const k = Math.max(0, Math.min(1, (v - 0.42) * 2.6)) * edge * edge * (3 - 2 * edge);
    const i = (y * w + x) * 4, sh = 38 + v * 70;
    d[i] = sh; d[i + 1] = sh + 2; d[i + 2] = sh + 6; d[i + 3] = k * 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function puffSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  g.addColorStop(0, 'rgba(118,116,110,.5)'); g.addColorStop(0.5, 'rgba(96,95,92,.22)'); g.addColorStop(1, 'rgba(80,80,80,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 96, 96);
  return c;
}

export function initMenuBg(isActive) {
  const canvas = document.getElementById('menu-fx'), host = canvas?.parentElement;
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  host.querySelector('.mb-img').style.backgroundImage = `url(${bgUrl})`;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const img = new Image(); img.src = bgUrl;
  const matte = new Image(); matte.src = matteUrl;
  const fx = document.createElement('canvas'), fctx = fx.getContext('2d');
  // Low ground haze rolling down the street.
  const haze = Array.from({ length: 7 }, (_, i) => ({ x: i / 6, y: 0.66 + Math.random() * 0.2, r: 0.18 + Math.random() * 0.12, v: 0.004 + Math.random() * 0.004, a: 0.18 + Math.random() * 0.12 }));
  let clouds = null, puff = null, parts = [], t = 0, last = 0, raf = 0, ready = false;
  const spawnAcc = PLUMES.map(() => Math.random());

  const emit = (p) => {
    parts.push({
      x: p.x + (Math.random() - 0.5) * 0.012, y: p.y, vx: 0.004 + Math.random() * 0.004, vy: -(0.010 + Math.random() * 0.006),
      r0: 0.012 * p.size, r1: (0.12 + Math.random() * 0.07) * p.size, age: 0, life: 12 + Math.random() * 6, a: 0.36 + Math.random() * 0.24,
    });
  };
  const step = (dt) => {
    t += dt;
    PLUMES.forEach((p, i) => { spawnAcc[i] += dt * p.rate; while (spawnAcc[i] >= 1) { spawnAcc[i]--; emit(p); } });
    const gust = 0.5 + 0.5 * Math.sin(t * 0.21);
    for (const q of parts) { q.age += dt; q.x += (q.vx + gust * 0.004 * (q.age / q.life)) * dt; q.y += q.vy * dt; q.vy *= 1 - 0.04 * dt; }
    parts = parts.filter((q) => q.age < q.life);
  };

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 1.5), w = innerWidth, h = innerHeight;
    const k = Math.min(1, 1400 / (w * dpr));
    canvas.width = Math.round(w * dpr * k); canvas.height = Math.round(h * dpr * k);
    fx.width = canvas.width >> 1; fx.height = canvas.height >> 1; // soft effects: half resolution
  };

  const draw = () => {
    const W = canvas.width, H = canvas.height;
    // Cover-fit with a slow breathing push-in; everything else is placed in image fractions.
    const zoom = 1.04 + 0.035 * (0.5 - 0.5 * Math.cos(t * 0.05));
    const s = Math.max(W / IMG_W, H / IMG_H) * zoom, iw = IMG_W * s, ih = IMG_H * s;
    const ox = (W - iw) * 0.62 + Math.sin(t * 0.031) * W * 0.008, oy = (H - ih) * 0.45;
    const X = (fx) => ox + fx * iw, Y = (fy) => oy + fy * ih;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(img, ox, oy, iw, ih);

    // Effects go on their own layer, then the foreground sparrow and ledge are cut out of it.
    const c = fctx;
    c.setTransform(0.5, 0, 0, 0.5, 0, 0);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.clearRect(0, 0, W, H);
    const pulse = 0.10 + 0.05 * Math.sin(t * 0.37) + 0.03 * Math.sin(t * 1.3);
    const sun = c.createRadialGradient(X(0.47), Y(0.33), 0, X(0.47), Y(0.33), ih * 0.42);
    sun.addColorStop(0, `rgba(255,236,190,${pulse})`); sun.addColorStop(1, 'rgba(255,236,190,0)');
    c.fillStyle = sun; c.fillRect(0, 0, W, H);

    // Storm clouds: two scrolling layers over the sky band.
    const layer = (speed, yf, hf, alpha, sc) => {
      const th = ih * hf, tw = th * (clouds.width / clouds.height) * sc;
      let x0 = (-(t * speed * iw) % tw) + ox; if (x0 > ox) x0 -= tw;
      c.globalAlpha = alpha;
      for (let x = x0; x < W; x += tw) c.drawImage(clouds, x, Y(yf), tw, th);
    };
    layer(0.006, -0.08, 0.5, 0.6, 1.4);
    layer(0.013, -0.02, 0.4, 0.45, 1.0);

    for (const q of parts) {
      const u = q.age / q.life, r = (q.r0 + (q.r1 - q.r0) * Math.sqrt(u)) * ih;
      c.globalAlpha = q.a * Math.min(1, u * 5) * (1 - u) ** 1.3;
      c.drawImage(puff, X(q.x) - r, Y(q.y) - r, r * 2, r * 2);
    }
    for (const z of haze) {
      const x = ((z.x + t * z.v) % 1.4) - 0.2, r = z.r * ih;
      c.globalAlpha = z.a;
      c.drawImage(puff, X(x) - r * 2, Y(z.y) - r * 0.6, r * 4, r * 1.2);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'destination-out';
    c.drawImage(matte, ox, oy, iw, ih);
    ctx.drawImage(fx, 0, 0, W, H);
  };

  const frame = (now) => {
    raf = 0;
    if (!isActive()) { host.classList.remove('on'); return; }
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    step(dt); draw();
    if (!reduced) raf = requestAnimationFrame(frame);
  };
  const start = () => {
    if (!ready || raf || !isActive()) return;
    host.classList.add('on'); last = 0; resize(); raf = requestAnimationFrame(frame);
  };

  Promise.all([img.decode(), matte.decode()]).then(() => {
    clouds = cloudTexture(384, 128, 1234567, 3);
    puff = puffSprite();
    for (let i = 0; i < 160; i++) step(0.1); // pre-warm so plumes are already standing
    ready = true; start();
  }).catch(() => {});
  addEventListener('resize', () => { if (raf || reduced) { resize(); if (ready) draw(); } });
  const menu = document.getElementById('menu');
  new MutationObserver(start).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  setInterval(start, 1000);
}
