// Rotating ASCII primitives (donut.c style): sampled surface points with
// normals, rotated, z-buffered and shaded into a <pre>. Cheap enough to run
// on menus and overlays; pauses itself when the element is not on screen.

const RAMP = '.,-~:;=!*#$@';

function torus(out, R, r, cx = 0, cy = 0, cz = 0, axis = 'y', n = 1) {
  const su = Math.round(48 * n), sv = Math.round(16 * n);
  for (let i = 0; i < su; i++) {
    const u = (i / su) * Math.PI * 2;
    for (let j = 0; j < sv; j++) {
      const v = (j / sv) * Math.PI * 2;
      const nx = Math.cos(u) * Math.cos(v), ny = Math.sin(v), nz = Math.sin(u) * Math.cos(v);
      const px = (R + r * Math.cos(v)) * Math.cos(u), py = r * Math.sin(v), pz = (R + r * Math.cos(v)) * Math.sin(u);
      if (axis === 'y') out.push([px + cx, py + cy, pz + cz, nx, ny, nz]);
      else out.push([px + cx, pz + cy, py + cz, nx, nz, ny]);
    }
  }
}

function sphere(out, r, cx = 0, cy = 0, cz = 0, n = 1) {
  const s = Math.round(26 * n);
  for (let i = 0; i <= s; i++) {
    const t = (i / s) * Math.PI;
    const ring = Math.max(1, Math.round(2 * s * Math.sin(t)));
    for (let j = 0; j < ring; j++) {
      const p = (j / ring) * Math.PI * 2;
      const nx = Math.sin(t) * Math.cos(p), ny = Math.cos(t), nz = Math.sin(t) * Math.sin(p);
      out.push([cx + r * nx, cy + r * ny, cz + r * nz, nx, ny, nz]);
    }
  }
}

function box(out, cx, cy, cz, sx, sy, sz, d = 0.09) {
  const faces = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
  const h = [sx / 2, sy / 2, sz / 2], c = [cx, cy, cz];
  for (const [ax, sg] of faces) {
    const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3;
    for (let u = -h[a1]; u <= h[a1] + 1e-6; u += d) {
      for (let v = -h[a2]; v <= h[a2] + 1e-6; v += d) {
        const p = [0, 0, 0], nrm = [0, 0, 0];
        p[ax] = c[ax] + sg * h[ax]; p[a1] = c[a1] + u; p[a2] = c[a2] + v; nrm[ax] = sg;
        out.push([...p, ...nrm]);
      }
    }
  }
}

function cyl(out, r, h, cx, cy, cz, n = 1) {
  const s = Math.round(36 * n);
  for (let i = 0; i < s; i++) {
    const a = (i / s) * Math.PI * 2, nx = Math.cos(a), nz = Math.sin(a);
    for (let y = -h / 2; y <= h / 2; y += 0.08) out.push([cx + r * nx, cy + y, cz + r * nz, nx, 0, nz]);
    for (let k = 0; k < r; k += 0.08) { out.push([cx + k * nx, cy + h / 2, cz + k * nz, 0, 1, 0]); out.push([cx + k * nx, cy - h / 2, cz + k * nz, 0, -1, 0]); }
  }
}

// Each shape: points in roughly a unit-ish box, a caption, a tilt.
export const SHAPES = {
  sparrow: { cap: 'SPARROW · QUAD-RIG', build(o) {
    box(o, 0, 0, 0, 0.7, 0.28, 0.7, 0.06);
    box(o, 0, 0, 0, 2.1, 0.1, 0.16, 0.06); box(o, 0, 0, 0, 0.16, 0.1, 2.1, 0.06);
    for (const [x, z] of [[1.05, 0], [-1.05, 0], [0, 1.05], [0, -1.05]]) torus(o, 0.42, 0.06, x, 0.12, z, 'y', 0.7);
    sphere(o, 0.13, 0, -0.18, 0.36, 0.5);
  } },
  halo: { cap: 'WARDSTONE · HALO', build(o) {
    torus(o, 1.25, 0.12, 0, 0, 0, 'x', 1.2);
    torus(o, 0.9, 0.06, 0, 0, 0, 'y', 1);
    box(o, 0, 0, 0, 0.42, 1.1, 0.42, 0.06);
  } },
  eye: { cap: 'WATCHER · IRIS', build(o) {
    sphere(o, 0.95, 0, 0, 0, 1.2);
    torus(o, 0.52, 0.1, 0, 0, 0.86, 'x', 0.8);
    cyl(o, 0.08, 1.2, 0, -1.4, 0, 0.6);
  } },
  forge: { cap: 'FORGE · CORE', build(o) {
    box(o, 0, -0.2, 0, 1.5, 1.1, 1.5, 0.08);
    cyl(o, 0.22, 1.0, 0.4, 0.85, 0.4, 0.7); cyl(o, 0.16, 0.7, -0.45, 0.7, -0.3, 0.6);
    torus(o, 0.95, 0.07, 0, -0.2, 0, 'y', 1);
  } },
  bolt: { cap: 'CROSSBOW · QUARREL', build(o) {
    cyl(o, 0.07, 2.6, 0, 0, 0, 0.5);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; box(o, Math.cos(a) * 0.14, -1.05, Math.sin(a) * 0.14, 0.04 + Math.abs(Math.cos(a)) * 0.2, 0.5, 0.04 + Math.abs(Math.sin(a)) * 0.2, 0.04); }
    sphere(o, 0.16, 0, 1.35, 0, 0.5);
  } },
  torus: { cap: 'THE OLD SIGN', build(o) { torus(o, 1.0, 0.42, 0, 0, 0, 'y', 1.4); } },
};

const cache = {};
function pts(name) {
  if (!cache[name]) {
    const o = []; SHAPES[name].build(o);
    // Centre and normalise to a unit radius so every shape fills the frame.
    let cx = 0, cy = 0, cz = 0;
    for (const p of o) { cx += p[0]; cy += p[1]; cz += p[2]; }
    cx /= o.length; cy /= o.length; cz /= o.length;
    let r = 0;
    for (const p of o) { p[0] -= cx; p[1] -= cy; p[2] -= cz; r = Math.max(r, Math.hypot(p[0], p[1], p[2])); }
    for (const p of o) { p[0] /= r; p[1] /= r; p[2] /= r; }
    cache[name] = o;
  }
  return cache[name];
}

export function renderFrame(name, A, B, cols = 60, rows = 30) {
  const P = pts(name), N = cols * rows;
  const out = new Array(N).fill(' '), zb = new Float32Array(N);
  const cA = Math.cos(A), sA = Math.sin(A), cB = Math.cos(B), sB = Math.sin(B);
  const K2 = 4, K1 = Math.min(rows, cols / 2) * K2 * 0.42;
  const L = [0.3, 0.75, -0.6]; // light from up-front
  for (const [x, y, z, nx, ny, nz] of P) {
    // rotate about Y by B, then X by A
    const x1 = x * cB + z * sB, z1 = -x * sB + z * cB;
    const y2 = y * cA - z1 * sA, z2 = y * sA + z1 * cA;
    const nx1 = nx * cB + nz * sB, nz1 = -nx * sB + nz * cB;
    const ny2 = ny * cA - nz1 * sA, nz2 = ny * sA + nz1 * cA;
    const ooz = 1 / (z2 + K2);
    const xp = Math.floor(cols / 2 + 2 * K1 * ooz * x1), yp = Math.floor(rows / 2 - K1 * ooz * y2);
    if (xp < 0 || xp >= cols || yp < 0 || yp >= rows) continue;
    const i = xp + yp * cols;
    if (ooz <= zb[i]) continue;
    zb[i] = ooz;
    const lum = nx1 * L[0] + ny2 * L[1] + nz2 * L[2];
    out[i] = RAMP[Math.max(0, Math.min(RAMP.length - 1, Math.floor((lum * 0.5 + 0.5) * RAMP.length)))];
  }
  let s = '';
  for (let r = 0; r < rows; r++) s += out.slice(r * cols, r * cols + cols).join('') + '\n';
  return s;
}

// Mount a spinner into `el` (a container). Cycles through `shapes` every
// `cycle` seconds with a short static glitch between them.
export function mountSpin(el, { shapes = Object.keys(SHAPES), cycle = 9, cols = 60, rows = 30, fps = 14, random = true } = {}) {
  if (!el) return () => {};
  el.classList.add('aspin');
  el.innerHTML = '<pre class="aspin-art"></pre><div class="aspin-cap"></div>';
  const pre = el.firstChild, cap = el.lastChild;
  const order = random ? [...shapes].sort(() => Math.random() - 0.5) : [...shapes];
  let idx = 0, t0 = performance.now(), last = 0, raf = 0, A = 0.5, B = 0, glitch = 0;
  const setCap = () => { cap.textContent = '// ' + SHAPES[order[idx]].cap; };
  setCap();
  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    if (now - last < 1000 / fps) return;
    const dt = Math.min(0.2, (now - (last || now)) / 1000); last = now;
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return; // hidden
    B += dt * 0.9; A = 0.45 + Math.sin(now / 2300) * 0.35;
    if ((now - t0) / 1000 > cycle && order.length > 1) { t0 = now; idx = (idx + 1) % order.length; glitch = 0.35; setCap(); }
    let s = renderFrame(order[idx], A, B, cols, rows);
    if (glitch > 0) { glitch -= dt; s = s.replace(/[^\n]/g, (c) => (Math.random() < glitch * 1.6 ? RAMP[(Math.random() * RAMP.length) | 0] : c)); }
    pre.textContent = s;
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
