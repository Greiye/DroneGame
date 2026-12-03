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
function facade() {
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
  return toTex(c);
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
  cache = { facade: facade(), concrete: concrete(), metal: metal(), roof: roof(), grass: groundGrass(), stone: groundStone(), tuft: tuft(), vine: vine(), leaves: leaves(), ladder: ladder(), railing: railing(), crate: crate() };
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
