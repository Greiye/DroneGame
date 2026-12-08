/* Procedural pixel-art textures (canvas, nearest-neighbour sampled): facades, concrete, metal, moss
   roofs, terrain detail, and alpha-tested quads for grass tufts, vines, foliage, ladders and railings.
   Deterministic (seeded) so every peer paints the same pixels. */
import * as THREE from 'three';
import { rng } from './arena.js';

export const G = ['#142016', '#223a26', '#33582e', '#4b7c34', '#6fa142', '#9dc95a'];
export const S = ['#2a2e32', '#43494f', '#5e656b', '#7b8389', '#9ca3a8', '#bfc4c7'];

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function toTex(c, alpha = false) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = alpha ? THREE.NearestMipmapNearestFilter : THREE.NearestMipmapLinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const px = (g, x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); };
const pick = (r, a) => a[Math.floor(r() * a.length)];

// 64x64 = 8 m x 8 m of wall: two storeys, four window variants, moss drips, cracks.
function facade(raw = false) {
  const [c, g] = canvas(64, 64), r = rng(11);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) px(g, x, y, r() < 0.7 ? S[3] : r() < 0.5 ? S[4] : S[2]);
  for (let fy = 0; fy < 64; fy += 32) {
    for (let x = 0; x < 64; x++) { px(g, x, fy, S[5]); px(g, x, fy + 1, S[4]); px(g, x, fy + 2, S[1]); px(g, x, fy + 3, S[2]); }
    for (let fx = 0; fx < 64; fx += 32) {
      for (let y = fy + 4; y < fy + 32; y++) px(g, fx, y, S[2]);
      const v = (fy / 32) * 2 + fx / 32; // window variant
      const x0 = fx + 9, y0 = fy + 9, w = 14, h = 17;
      for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) px(g, x, y, S[1]);
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        let col = '#141a20';
        if (v === 0) col = (x - x0) === (y - y0) || (x - x0) === (y - y0) + 1 ? '#2b3b49' : '#16202a';
        if (v === 1) col = r() < 0.15 ? '#0a0c0e' : '#11161b';
        if (v === 2) col = (y - y0) % 4 === 0 ? S[0] : ((x + y) % 7 === 0 ? S[2] : '#5a4632'); // boarded up
        if (v === 3) col = r() < 0.55 ? pick(r, [G[2], G[3], G[4]]) : '#121a14'; // overgrown
        px(g, x, y, col);
      }
      if (v !== 2) for (let y = y0; y < y0 + h; y++) px(g, x0 + 7, y, S[1]);
      for (let x = x0 - 1; x <= x0 + w; x++) px(g, x, y0 + h + 1, S[5]); // sill
    }
    // Moss dripping from the slab.
    for (let k = 0; k < 10; k++) { const x = Math.floor(r() * 64), len = 1 + Math.floor(r() * 7); for (let y = 0; y < len; y++) px(g, x, fy + 3 + y, y < 2 ? G[4] : pick(r, [G[2], G[3]])); }
  }
  for (let k = 0; k < 6; k++) { let x = Math.floor(r() * 64), y = Math.floor(r() * 64); for (let i = 0; i < 9; i++) { px(g, x, y, S[1]); x += Math.floor(r() * 3) - 1; y += 1; } }
  for (let x = 0; x < 64; x++) if (r() < 0.6) px(g, x, 63, pick(r, [G[2], G[3], G[4]])); // grass at the foot
  return raw ? c : toTex(c);
}

/* ---------- facade variants ----------
   All share one layout so props line up on any of them: 64x64 px = 8 m x 8 m, two 4 m storeys
   (slab line at rows 0 and 32), two 4 m bays with the window centred on x = 16 and x = 48.
   Index: 0 concrete, 1 brick, 2 plaster + shutters, 3 timber frame, 4 concrete panels,
   5 glass curtain wall, 6 ribbed concrete, 7 corrugated metal. */
function painter(seed, fn) {
  const [c, g] = canvas(64, 64), r = rng(seed);
  const P = (x, y, col) => px(g, ((x % 64) + 64) % 64, ((y % 64) + 64) % 64, col);
  fn(P, r);
  return c;
}
// A window pane: dark, reflective, boarded or overgrown (weighted), with an optional arch and grid.
function pane(P, r, x0, y0, w, h, o = {}) {
  const k = r(), kind = k < 0.42 ? 'dark' : k < 0.72 ? 'glass' : k < 0.88 ? 'board' : 'green';
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (o.arch && y - y0 < 2 && (x - x0 < 2 - (y - y0) || x0 + w - 1 - x < 2 - (y - y0))) continue;
    let col = '#141a20';
    if (kind === 'glass') col = (x - x0 + (y - y0)) % 9 < 2 ? '#3d5366' : (y - y0) < h / 2 ? '#22313e' : '#18222c';
    if (kind === 'dark') col = r() < 0.12 ? '#0a0c0e' : '#11161b';
    if (kind === 'board') col = (y - y0) % 4 === 0 ? '#3b2c1e' : (x + y) % 7 === 0 ? '#6b5236' : '#8a6a44';
    if (kind === 'green') col = r() < 0.55 ? pick(r, [G[2], G[3], G[4]]) : '#121a14';
    if (o.grid && kind !== 'board' && ((x - x0) % o.grid === 0 || (y - y0) % o.grid === 0)) col = o.gridCol || '#2b2f33';
    P(x, y, col);
  }
  if (o.mullion && kind !== 'board') for (let y = y0; y < y0 + h; y++) P(x0 + (w >> 1), y, o.mullion);
}
const drips = (P, r, n, rows, cols) => { for (let k = 0; k < n; k++) { const x = Math.floor(r() * 64), y0 = pick(r, rows), len = 1 + Math.floor(r() * 7); for (let y = 0; y < len; y++) P(x, y0 + y, y < 2 ? cols[0] : pick(r, cols.slice(1))); } };
const MOSS = [G[4], G[2], G[3]], SOOT = ['#3a3d40', '#4a4d50', '#55585b'];

function brick() {
  return painter(31, (P, r) => {
    const B = ['#8a4a36', '#9b5a40', '#7a3f2e', '#a5654a', '#844634'], M = '#776b60';
    for (let y = 0; y < 64; y++) {
      const course = Math.floor(y / 3), off = (course % 2) * 3, mortarRow = y % 3 === 2;
      let col = pick(r, B);
      for (let x = 0; x < 64; x++) {
        if ((x + off) % 6 === 0) col = pick(r, B);
        P(x, y, mortarRow || (x + off) % 6 === 5 ? M : (r() < 0.08 ? '#6a372a' : col));
      }
    }
    for (const fy of [0, 32]) {
      for (let x = 0; x < 64; x++) { P(x, fy, '#c4b8a0'); P(x, fy + 1, '#a89c86'); }
      for (const cx of [16, 48]) {
        const x0 = cx - 6, y0 = fy + 10;
        for (let y = y0 - 3; y < y0; y++) for (let x = x0 - 1; x < x0 + 13; x++) if (!(y === y0 - 3 && (x < x0 + 1 || x > x0 + 10))) P(x, y, (x + y) % 3 ? '#c9bda5' : '#ab9f88'); // arch
        pane(P, r, x0, y0, 12, 16, { arch: true, mullion: '#3b2f28' });
        for (let x = x0 - 1; x < x0 + 13; x++) { P(x, y0 + 16, '#c9bda5'); P(x, y0 + 17, '#8d826f'); }
      }
    }
    drips(P, r, 8, [2, 34], SOOT);
  });
}

function plaster() {
  return painter(41, (P, r) => {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) P(x, y, r() < 0.6 ? '#cfc5b3' : r() < 0.5 ? '#c2b8a6' : '#d9d0bf');
    for (let k = 0; k < 5; k++) { // peeling patches showing brick
      const cx = r() * 64, cy = r() * 64, rw = 2 + r() * 4, rh = 1.5 + r() * 3;
      for (let y = -5; y <= 5; y++) for (let x = -6; x <= 6; x++) if ((x * x) / (rw * rw) + (y * y) / (rh * rh) < 1) P(Math.floor(cx + x), Math.floor(cy + y), (Math.floor(cy + y) % 3 === 2) ? '#776b60' : '#8f4f3a');
    }
    for (const fy of [0, 32]) {
      for (let x = 0; x < 64; x++) { P(x, fy, '#e9e2d4'); P(x, fy + 1, '#ddd5c6'); P(x, fy + 2, '#a39a89'); }
      for (const cx of [16, 48]) {
        const x0 = cx - 5, y0 = fy + 10, sh = ['#3e6a5c', '#4c7a6b', '#5b4636', '#3f566e'][Math.floor(r() * 4)];
        for (let y = y0 - 1; y <= y0 + 16; y++) for (let x = x0 - 1; x <= x0 + 10; x++) P(x, y, '#ece6da');
        pane(P, r, x0, y0, 10, 16, { mullion: '#e2dccf' });
        for (const side of [-1, 1]) { // shutters: some missing, some hanging askew
          if (r() < 0.2) continue;
          const sx = side < 0 ? x0 - 5 : x0 + 11, droop = r() < 0.2 ? 2 : 0;
          for (let y = y0; y < y0 + 16; y++) for (let x = sx; x < sx + 4; x++) P(x, y + (side > 0 ? droop : 0), (y - y0) % 2 ? sh : '#2a3a33');
        }
        for (let x = x0 - 2; x < x0 + 12; x++) P(x, y0 + 17, '#b2a998');
      }
    }
    drips(P, r, 7, [3, 35], ['#9a9283', '#8a8273', '#7a7263']);
  });
}

function timber() {
  return painter(51, (P, r) => {
    const BEAM = ['#3a2a1e', '#4a3626', '#33251a'];
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) P(x, y, r() < 0.7 ? '#ddd5c4' : '#cfc7b6');
    const beam = (x, y) => P(x, y, pick(r, BEAM));
    for (const fy of [0, 32]) {
      for (let x = 0; x < 64; x++) { beam(x, fy); beam(x, fy + 1); beam(x, fy + 30); beam(x, fy + 31); }
      for (const fx of [0, 32]) {
        for (let y = fy; y < fy + 32; y++) { beam(fx, y); beam(fx + 1, y); }
        for (let t = 0; t < 26; t++) { const y = fy + 29 - t; beam(fx + 2 + Math.floor(t * 0.3), y); beam(fx + 3 + Math.floor(t * 0.3), y); beam(fx + 30 - Math.floor(t * 0.3), y); beam(fx + 29 - Math.floor(t * 0.3), y); }
        const x0 = fx + 11, y0 = fy + 10;
        for (let y = y0 - 1; y <= y0 + 11; y++) for (let x = x0 - 1; x <= x0 + 10; x++) beam(x, y);
        pane(P, r, x0, y0, 10, 11, { grid: 3, gridCol: '#3a3530' });
      }
    }
    drips(P, r, 6, [2, 34], MOSS);
  });
}

function panels() {
  return painter(61, (P, r) => {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) P(x, y, x % 16 === 0 || y % 16 === 0 ? '#7f8380' : r() < 0.7 ? '#a7a9a6' : '#9a9d99');
    for (const fy of [0, 32]) {
      for (let x = 0; x < 64; x++) for (let y = fy + 12; y < fy + 22; y++) P(x, y, x % 8 === 0 ? '#5d6266' : (x + y) % 11 < 2 ? '#3b4f60' : '#1b252e');
      for (let k = 0; k < 2; k++) { const x0 = Math.floor(r() * 8) * 8 + 1; for (let y = fy + 12; y < fy + 22; y++) for (let x = x0; x < x0 + 7; x++) P(x, y, (y % 4 === 0) ? '#3b2c1e' : '#8a6a44'); } // boarded bays
      for (let x = 0; x < 64; x++) { P(x, fy + 22, '#c3c5c1'); P(x, fy + 23, '#6f7370'); }
    }
    drips(P, r, 10, [23, 55], ['#6d6f6c', '#7b7d7a', '#5f615e']);
  });
}

function curtain() {
  return painter(71, (P, r) => {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const fy = y % 32;
      let col = (x - y + 64) % 16 < 2 ? '#56748b' : fy < 16 ? '#2f4252' : '#273745';
      if (x % 8 === 0) col = '#6f777d';
      if (fy < 3) col = fy === 0 ? '#8b9296' : '#4b5258';
      P(x, y, col);
    }
    for (let k = 0; k < 7; k++) { // broken or boarded panes
      const x0 = Math.floor(r() * 8) * 8 + 1, y0 = Math.floor(r() * 2) * 32 + 3 + Math.floor(r() * 2) * 14, bad = r() < 0.6;
      for (let y = y0; y < y0 + 13; y++) for (let x = x0; x < x0 + 7; x++) P(x, y, bad ? (r() < 0.2 ? '#3d5366' : '#0b0e11') : ((y % 4) ? '#8a6a44' : '#3b2c1e'));
    }
    drips(P, r, 6, [3, 35], SOOT);
  });
}

function ribbed() {
  return painter(81, (P, r) => {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const m = x % 8;
      P(x, y, m === 0 ? '#c4c6c2' : m === 1 ? '#b0b3af' : m === 7 ? '#6f7370' : r() < 0.7 ? '#9c9f9b' : '#8f928e');
    }
    for (const fy of [0, 32]) {
      for (let x = 0; x < 64; x++) { P(x, fy, '#d0d2ce'); P(x, fy + 1, '#7a7e7b'); }
      for (let fx = 0; fx < 64; fx += 8) pane(P, r, fx + 3, fy + 8, 3, 18);
    }
    drips(P, r, 9, [2, 34], ['#6d6f6c', '#5f615e', '#7b7d7a']);
  });
}

function corrugated() {
  return painter(91, (P, r) => {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) P(x, y, ['#8d9497', '#a9b0b3', '#6c7376'][x % 3]);
    for (let k = 0; k < 12; k++) { const x = Math.floor(r() * 64), y0 = Math.floor(r() * 64), len = 4 + Math.floor(r() * 18); for (let y = 0; y < len; y++) P(x, y0 + y, y < len / 2 ? '#8a5a3a' : '#6e432a'); }
    for (const fy of [0, 32]) {
      for (let x = 0; x < 64; x++) { P(x, fy, '#5b6164'); P(x, fy + 1, '#b7bec1'); }
      for (const cx of [16, 48]) for (let y = fy + 6; y < fy + 11; y++) for (let x = cx - 10; x < cx + 10; x++) P(x, y, (x - cx + 10) % 5 === 0 ? '#4b5155' : (x + y) % 9 < 2 ? '#3d5366' : '#161d23');
    }
    for (let x = 0; x < 64; x++) if (r() < 0.5) P(x, 63, pick(r, [G[2], G[3]]));
  });
}

// All facades as one texture array (one material, one draw call per tile); layer chosen per vertex.
function facadeArray() {
  const list = [facade(true), brick(), plaster(), timber(), panels(), curtain(), ribbed(), corrugated()];
  const N = list.length, S2 = 64 * 64 * 4, data = new Uint8Array(S2 * N);
  list.forEach((c, i) => {
    const src = c.getContext('2d').getImageData(0, 0, 64, 64).data;
    for (let y = 0; y < 64; y++) data.set(src.subarray((63 - y) * 256, (64 - y) * 256), i * S2 + y * 256); // flip: canvas rows are top-down
  });
  const t = new THREE.DataArrayTexture(data, 64, 64, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// 32x32 = 2 m: concrete blocks with seams and moss.
function concrete() {
  const [c, g] = canvas(32, 32), r = rng(21);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const seam = y % 8 === 0 || (x + (Math.floor(y / 8) % 2) * 8) % 16 === 0;
    px(g, x, y, seam ? S[2] : r() < 0.75 ? S[3] : S[4]);
  }
  for (let k = 0; k < 7; k++) { const cx = r() * 32, cy = r() * 32, rad = 1 + r() * 2.5; for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y < rad * rad && r() < 0.8) px(g, (Math.floor(cx + x) + 32) % 32, (Math.floor(cy + y) + 32) % 32, pick(r, [G[2], G[3], G[4]])); }
  return toTex(c);
}

// 32x32 = 2 m: riveted plates, a little rust.
function metal() {
  const [c, g] = canvas(32, 32), r = rng(31);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const lx = x % 16, ly = y % 16;
    let col = r() < 0.8 ? S[2] : S[3];
    if (ly === 0 || lx === 0) col = S[1]; else if (ly === 1) col = S[4];
    if ((lx === 2 || lx === 13) && (ly === 3 || ly === 13)) col = S[5];
    px(g, x, y, col);
  }
  for (let k = 0; k < 5; k++) { const x = Math.floor(r() * 32), y = Math.floor(r() * 32); for (let i = 0; i < 4; i++) px(g, (x + i) % 32, (y + (i % 2)) % 32, i % 2 ? '#6b4630' : '#7d5435'); }
  return toTex(c);
}

// 32x32 = 4 m: mossy roof / terrace.
function roof() {
  const [c, g] = canvas(32, 32), r = rng(41);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const n = Math.sin(x * 0.7) * Math.cos(y * 0.5) + r() * 0.8;
    px(g, x, y, n > 0.9 ? S[3] : n > 0.6 ? G[2] : n > 0.1 ? G[3] : G[4]);
  }
  return toTex(c);
}

// Terrain detail (near-neutral; the terrain's vertex colours supply the hue). 32x32 = 4 m.
function groundGrass() {
  const [c, g] = canvas(32, 32), r = rng(51);
  const L = ['#7d7d7d', '#919191', '#a6a6a6', '#bdbdbd', '#d4d4d4'];
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) px(g, x, y, L[1 + Math.floor(r() * 3)]);
  for (let k = 0; k < 70; k++) { const x = Math.floor(r() * 32), y = Math.floor(r() * 32); px(g, x, y, L[4]); px(g, x, (y + 1) % 32, L[3]); px(g, x, (y + 2) % 32, L[0]); }
  for (let k = 0; k < 4; k++) { const x = Math.floor(r() * 32), y = Math.floor(r() * 32); px(g, x, y, '#f0e39a'); }
  return toTex(c);
}
function groundStone() {
  const [c, g] = canvas(32, 32), r = rng(61);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const row = Math.floor(y / 8), lx = (x + (row % 2) * 4) % 8, ly = y % 8;
    const mortar = lx === 0 || ly === 0;
    const shade = 0.62 + ((row * 7 + Math.floor((x + (row % 2) * 4) / 8) * 13) % 5) * 0.06;
    const v = Math.round(255 * (mortar ? 0.42 : shade - (ly === 7 || lx === 7 ? 0.08 : 0) + (ly === 1 ? 0.06 : 0) + (r() - 0.5) * 0.05));
    px(g, x, y, mortar && r() < 0.35 ? '#7a9a62' : `rgb(${v},${v},${v})`);
  }
  return toTex(c);
}

// ---- alpha-tested quads ----
function tuft() {
  const [c, g] = canvas(32, 32), r = rng(71);
  for (let k = 0; k < 18; k++) {
    let x = 2 + Math.floor(r() * 28);
    const h = 8 + Math.floor(r() * 23), lean = r() < 0.5 ? -1 : 1, col = pick(r, [G[2], G[3], G[4], G[4], G[5]]);
    for (let i = 0; i < h; i++) { px(g, x, 31 - i, i > h - 3 ? G[5] : col); if (i < 3) px(g, x + 1, 31 - i, G[2]); if (i % 7 === 6 && r() < 0.6) x += lean; }
  }
  return toTex(c, true);
}
function vine() {
  const [c, g] = canvas(32, 64), r = rng(81);
  for (let y = 0; y < 7; y++) for (let x = 0; x < 32; x++) if (r() < 0.85 - y * 0.08) px(g, x, y, pick(r, [G[2], G[3], G[4]]));
  for (let k = 0; k < 6; k++) {
    let x = 2 + Math.floor(r() * 28);
    const len = 26 + Math.floor(r() * 38);
    for (let y = 0; y < len; y++) {
      px(g, x, y, G[1]);
      if (y % 4 === 0 && r() < 0.85) { const side = r() < 0.5 ? -1 : 1; px(g, x + side, y, G[3]); px(g, x + side * 2, y, G[4]); px(g, x + side, y + 1, G[3]); px(g, x + side * 2, y - 1, G[5]); }
      if (y % 9 === 8) x = Math.max(1, Math.min(30, x + (r() < 0.5 ? -1 : 1)));
    }
  }
  return toTex(c, true);
}
function leaves() {
  const [c, g] = canvas(64, 64), r = rng(91);
  for (let cy = 0; cy < 64; cy += 3) for (let cx = 0; cx < 64; cx += 3) {
    const dx = cx - 31, dy = cy - 33, d = Math.hypot(dx, dy * 1.15) + (r() - 0.5) * 9;
    if (d > 29 || r() < 0.06) continue;
    const shade = dy > 8 ? 1 : dy > -6 ? 2 : 3;
    const base = G[Math.max(1, Math.min(5, shade + Math.floor(r() * 2)))];
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) if (r() < 0.85) px(g, cx + x, cy + y, x === 0 && y === 0 && r() < 0.5 ? G[Math.min(5, shade + 2)] : base);
  }
  return toTex(c, true);
}
// 16x16 = 0.7 m x 0.5 m of ladder: two rails, one rung.
function ladder() {
  const [c, g] = canvas(16, 16);
  for (let y = 0; y < 16; y++) { for (const x of [1, 2, 13, 14]) px(g, x, y, x === 1 || x === 13 ? S[4] : S[1]); }
  for (let x = 3; x < 13; x++) { px(g, x, 7, S[3]); px(g, x, 8, S[1]); }
  return toTex(c, true);
}
// 32x32 = 1 m of railing: top and mid bars, balusters.
function railing() {
  const [c, g] = canvas(32, 32);
  for (let x = 0; x < 32; x++) { px(g, x, 1, S[4]); px(g, x, 2, S[1]); px(g, x, 15, S[3]); px(g, x, 16, S[1]); }
  for (let y = 3; y < 32; y++) for (const x of [3, 4, 19, 20]) px(g, x, y, x % 2 ? S[3] : S[1]);
  return toTex(c, true);
}
function crate() {
  const [c, g] = canvas(16, 16), r = rng(101);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const edge = x === 0 || y === 0 || x === 15 || y === 15, plank = y % 5 === 0;
    px(g, x, y, edge ? '#4a321c' : plank ? '#5e4126' : r() < 0.7 ? '#8a6438' : '#9c7444');
  }
  for (let i = 1; i < 15; i++) { px(g, i, i, '#5e4126'); }
  return toTex(c);
}

let cache = null;
export function pixelTextures() {
  if (cache) return cache;
  cache = { facade: facade(), facades: facadeArray(), concrete: concrete(), metal: metal(), roof: roof(), grass: groundGrass(), stone: groundStone(), tuft: tuft(), vine: vine(), leaves: leaves(), ladder: ladder(), railing: railing(), crate: crate() };
  return cache;
}

// UVs by planar projection in world metres (per face: top-down for floors/roofs, side-on for walls).
export function projUV(g, tile) {
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/* ---------- skyline cards ----------
   The Unending Burgh beyond the walls: 8 tall-building silhouettes side by side in a 1024x512 atlas
   (128 px columns). Returns { day, lit }: the silhouettes (alpha cut-out) and a matching lit-window
   layer for dusk and night. Many tops are broken off: it is a ruined city. */
export function skylineAtlas(seed = 5) {
  const W = 1024, Hh = 512, CW = 128;
  const [c, g] = canvas(W, Hh), [cl, gl] = canvas(W, Hh), r = rng(seed);
  for (let v = 0; v < 8; v++) {
    const ox = v * CW, n = 2 + Math.floor(r() * 3);
    const towers = [];
    for (let k = 0; k < n; k++) {
      const w = 22 + Math.floor(r() * 46), x = ox + 2 + Math.floor(r() * (CW - w - 4));
      const h = 140 + Math.floor(r() * 330);
      towers.push({ x, w, h, shade: 58 + Math.floor(r() * 40), k });
    }
    towers.sort((a, b) => b.h - a.h); // tall ones behind
    for (const t of towers) {
      const y0 = Hh - t.h, base = t.shade;
      const col = (d) => `rgb(${base + d},${base + d + 4},${base + d + 10})`;
      g.fillStyle = col(0); g.fillRect(t.x, y0, t.w, t.h);
      // Setbacks and crown.
      const kind = r();
      if (kind < 0.3) { const sw = Math.max(6, t.w * 0.6), sh = 20 + r() * 50; g.fillRect(t.x + (t.w - sw) / 2, y0 - sh, sw, sh); g.fillRect(t.x + t.w / 2 - 1, y0 - sh - 30 - r() * 40, 2, 70); }
      else if (kind < 0.5) { for (let s = 0; s < 4; s++) { const sw = t.w * (0.8 - s * 0.18); g.fillRect(t.x + (t.w - sw) / 2, y0 - (s + 1) * 9, sw, 9); } }
      else if (kind < 0.65) { g.beginPath(); g.moveTo(t.x, y0); g.lineTo(t.x + t.w / 2, y0 - t.w * 1.2); g.lineTo(t.x + t.w, y0); g.fill(); } // gothic spire
      else { // broken top: jagged bite out of the crown
        g.clearRect(t.x, y0, t.w, 6);
        let yy = y0 + 4;
        for (let x = t.x; x < t.x + t.w; x += 3) { yy = Math.max(y0, Math.min(y0 + 40, yy + (r() - 0.45) * 14)); g.clearRect(x, y0 - 1, 3, yy - y0); }
      }
      // Edge shading and window grid.
      g.fillStyle = col(-14); g.fillRect(t.x + t.w - 3, y0, 3, t.h);
      const ww = 2 + Math.floor(r() * 2), gapx = ww + 2 + Math.floor(r() * 2), gapy = 6 + Math.floor(r() * 3);
      for (let y = y0 + 8; y < Hh - 6; y += gapy) for (let x = t.x + 3; x < t.x + t.w - 4; x += gapx) {
        const q = r();
        g.fillStyle = q < 0.15 ? col(-26) : col(14); g.fillRect(x, y, ww, 3);
        if (q > 0.93) { gl.fillStyle = r() < 0.8 ? '#ffb45a' : '#ffe2a8'; gl.fillRect(x, y, ww, 3); }
      }
      // Fires in a few broken floors.
      if (r() < 0.3) { const fy = y0 + 20 + r() * t.h * 0.5; gl.fillStyle = '#ff7a2a'; gl.fillRect(t.x + 2, fy, t.w - 4, 4); }
    }
  }
  const mk = (cv) => { const t = new THREE.CanvasTexture(cv); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  return { day: mk(c), lit: mk(cl) };
}
