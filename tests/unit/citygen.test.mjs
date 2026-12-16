import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../../src/world/citygen.js';

// Same PRNG as world/arena.js (mulberry32), copied so this test does not load three.js.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The medium map, laid out the way arena.js asks for it.
const H = 800 / 2 - 55;
const GATE_RES = [[-H + 16, 0], [-4, -H + 16], [-4, H - 16]];
const opts = (seed) => ({
  r: rng(seed + 7), x0: -H, x1: -8, z0: -H, z1: H,
  gates: [{ x: -H + 16, z: 0 }, { x: -4, z: -H + 16 }, { x: -4, z: H - 16 }, { x: -8, z: 0 }],
  reserved: (x, z, p) => GATE_RES.some(([a, b]) => Math.hypot(x - a, z - b) < 22 + p),
});
const SEEDS = [1337, 1, 42, 2026];
const cities = new Map(SEEDS.map((s) => [s, generateCity(opts(s))]));

// Footprint corners, using citygen's local frame (a along w, b along d).
const corners = (b) => {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const a = (i * b.w) / 2, d = (j * b.d) / 2;
    return [b.cx + a * c + d * s, b.cz - a * s + d * c];
  });
};
// Separating-axis test for two convex quads; `shrink` ignores touching edges.
function overlap(p, q, shrink = 0.05) {
  for (const poly of [p, q]) for (let i = 0; i < 4; i++) {
    const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % 4];
    const nx = z1 - z2, nz = x2 - x1, len = Math.hypot(nx, nz);
    const proj = (pts) => pts.map(([x, z]) => (x * nx + z * nz) / len);
    const a = proj(p), b = proj(q);
    if (Math.max(...a) - shrink <= Math.min(...b) || Math.max(...b) - shrink <= Math.min(...a)) return false;
  }
  return true;
}

test('the same seed gives the same city', () => {
  const a = generateCity(opts(1337)), b = cities.get(1337);
  assert.equal(a.buildings.length, b.buildings.length);
  assert.deepEqual(a.buildings.slice(0, 20), b.buildings.slice(0, 20));
  assert.deepEqual(a.centres.map((c) => [c.x, c.z, c.kind]), b.centres.map((c) => [c.x, c.z, c.kind]));
});

test('different seeds give different cities', () => {
  const a = cities.get(1), b = cities.get(42);
  assert.notDeepEqual(a.centres.map((c) => c.x), b.centres.map((c) => c.x));
});

test('a city has a downtown, satellites and an old quarter, and a few hundred buildings', () => {
  for (const [seed, city] of cities) {
    const kinds = city.centres.map((c) => c.kind);
    assert.equal(kinds[0], 'downtown', `seed ${seed}`);
    assert.ok(kinds.filter((k) => k === 'satellite').length >= 2, `seed ${seed} satellites`);
    assert.ok(kinds.includes('old'), `seed ${seed} old quarter`);
    assert.ok(city.buildings.length > 150, `seed ${seed}: ${city.buildings.length} buildings`);
  }
});

test('buildings have sane sizes, heights, styles and unique ids', () => {
  for (const [seed, city] of cities) {
    const ids = new Set();
    for (const b of city.buildings) {
      assert.ok(b.w >= 6 && b.d >= 6, `seed ${seed} building ${b.id} too small`);
      assert.ok(b.h > 5 && b.h < 140, `seed ${seed} building ${b.id} height ${b.h}`);
      assert.ok(['tower', 'old', 'mid', 'downtown'].includes(b.style), b.style);
      assert.ok(Number.isFinite(b.yaw));
      ids.add(b.id);
    }
    assert.equal(ids.size, city.buildings.length);
    assert.ok(city.buildings.some((b) => b.style === 'tower'), `seed ${seed} has towers`);
  }
});

test('every building lies inside the city bounds', () => {
  for (const [seed, city] of cities) for (const b of city.buildings) for (const [x, z] of corners(b)) {
    assert.ok(x >= -H - 0.5 && x <= -8 + 0.5 && z >= -H - 0.5 && z <= H + 0.5, `seed ${seed} building ${b.id} corner ${x},${z}`);
  }
});

test('no building stands on a street', () => {
  for (const [seed, city] of cities) for (const b of city.buildings) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    for (let i = -0.45; i <= 0.45; i += 0.15) for (let j = -0.45; j <= 0.45; j += 0.15) {
      const a = i * b.w, d = j * b.d, x = b.cx + a * c + d * s, z = b.cz - a * s + d * c;
      assert.ok(!city.isStreet(x, z), `seed ${seed}: building ${b.id} covers a street at ${x.toFixed(1)},${z.toFixed(1)}`);
    }
  }
});

test('no two buildings overlap', () => {
  for (const [seed, city] of cities) {
    const bs = city.buildings.map((b) => ({ b, p: corners(b), r: Math.hypot(b.w, b.d) / 2 }));
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const A = bs[i], B = bs[j];
      if (Math.hypot(A.b.cx - B.b.cx, A.b.cz - B.b.cz) > A.r + B.r) continue;
      assert.ok(!overlap(A.p, B.p), `seed ${seed}: buildings ${A.b.id} and ${B.b.id} overlap`);
    }
  }
});

test('gate approaches are kept clear of buildings', () => {
  for (const [seed, city] of cities) for (const b of city.buildings) for (const [gx, gz] of GATE_RES) {
    assert.ok(Math.hypot(b.cx - gx, b.cz - gz) >= 22 + Math.max(b.w, b.d) / 2 - 1e-6, `seed ${seed}: building ${b.id} in a gate approach`);
  }
});

test('every map gate is joined to the others by road', () => {
  for (const [seed, city] of cities) {
    const { road, nx, nz, x0, z0, C } = city.raster;
    const cell = (x, z) => Math.floor((z - z0) / C) * nx + Math.floor((x - x0) / C);
    const gates = opts(seed).gates.map((g) => cell(Math.min(-8 - 4, Math.max(-H + 4, g.x)), Math.min(H - 4, Math.max(-H + 4, g.z))));
    for (const g of gates) assert.ok(road[g] > 0, `seed ${seed}: gate cell is not road`);
    const seen = new Uint8Array(nx * nz), q = [gates[0]]; seen[gates[0]] = 1;
    while (q.length) {
      const k = q.pop(), i = k % nx, j = (k - i) / nx;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const kk = jj * nx + ii; if (!seen[kk] && road[kk]) { seen[kk] = 1; q.push(kk); }
      }
    }
    for (const g of gates) assert.ok(seen[g], `seed ${seed}: a gate is cut off from the others`);
  }
});

test('road queries: kinds and directions', () => {
  const city = cities.get(1337);
  const { road } = city.raster;
  assert.ok(road.some((v) => v === 2), 'has arterials');
  assert.ok(road.some((v) => v === 1), 'has streets');
  assert.ok(city.arterials.length >= 4);
  assert.equal(city.roadKind(1e6, 1e6), 0, 'outside the raster is not road');
  assert.equal(city.isStreet(1e6, 1e6), false);
  assert.equal(city.occupied(1e6, 1e6), false);
});

test('density peaks near downtown and fades out', () => {
  for (const city of cities.values()) {
    const d = city.centres[0];
    assert.ok(city.density(d.x, d.z) > city.density(d.x + 300, d.z + 300) || city.density(d.x, d.z) > 0.5);
  }
});
