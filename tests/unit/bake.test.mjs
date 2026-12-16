import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wardFor } from '../../src/world/grid/ward.js';
import { loadPool } from '../../src/world/grid/pool.node.js';
import { bakeGrid, withPacks, packBoxes, boxRows, wardSig, transferables, bakeKey, VERTS_PER_BOX, BOX_STRIDE } from '../../src/world/bake/bake.js';
import { memoryCache, idbCache } from '../../src/world/bake/cache.js';

const POOL = loadPool();
const W = wardFor(1337, 'small', { prefabs: POOL });
const B = withPacks(bakeGrid(W, { seed: 1337 }));

test('the bake is deterministic and fingerprints its ward', () => {
  const again = bakeGrid(wardFor(1337, 'small', { prefabs: POOL }), { seed: 1337 });
  assert.equal(again.sig, B.sig);
  assert.deepEqual(again.boxes, B.boxes);
  assert.deepEqual(again.colliders, B.colliders);
  assert.notEqual(wardSig(wardFor(1338, 'small', { prefabs: POOL })), B.sig);
  assert.notEqual(bakeKey({ seed: 1, lite: true }), bakeKey({ seed: 1, lite: false }));
});

test('merged boxes: 36 vertices a box, outward faces, finite uvs', () => {
  const packs = Object.values(B.packs).flat();
  assert.equal(packs.reduce((a, p) => a + p.count, 0), (B.boxes.length / BOX_STRIDE) * VERTS_PER_BOX);
  for (const p of packs) {
    assert.ok(p.uv.every(Number.isFinite) && p.color.every((c) => c >= 0 && c <= 1.5));
    for (let t = 0; t < p.count; t += 3) {
      const P = p.position, o = t * 3;
      const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      const dot = cx * p.normal[o] + cy * p.normal[o + 1] + cz * p.normal[o + 2];
      assert.ok(dot > -1e-6, 'triangle wound along its normal');
    }
  }
});

test('a turned box lies where THREE.Euler(pitch, yaw, 0, YXZ) puts it', () => {
  const rows = boxRows([{ x: 10, y: 1, z: 5, w: 4, h: 2, d: 1, yaw: Math.PI / 2, pitch: 0, mat: 'wood' }]);
  const { wood: [p] } = packBoxes(rows);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let v = 0; v < p.count; v++) { x0 = Math.min(x0, p.position[v * 3]); x1 = Math.max(x1, p.position[v * 3]); z0 = Math.min(z0, p.position[v * 3 + 2]); z1 = Math.max(z1, p.position[v * 3 + 2]); }
  assert.ok(Math.abs(x1 - x0 - 1) < 1e-5 && Math.abs(z1 - z0 - 4) < 1e-5, 'width runs along z after a quarter turn');
  // Pitch tips the box's +z end down, as Rx(pitch) does: a long flat box pitched by -30 deg rises toward +z.
  const r2 = boxRows([{ x: 0, y: 0, z: 0, w: 1, h: 0.1, d: 10, yaw: 0, pitch: -Math.PI / 6, mat: 'metal' }]);
  const { metal: [q] } = packBoxes(r2);
  let hiZ = 0, hiY = -Infinity;
  for (let v = 0; v < q.count; v++) if (q.position[v * 3 + 1] > hiY) { hiY = q.position[v * 3 + 1]; hiZ = q.position[v * 3 + 2]; }
  assert.ok(hiZ > 3 && hiY > 2, `top end at z=${hiZ.toFixed(2)} y=${hiY.toFixed(2)}`);
});

test('ground chunks carry a 0..1 lightmap uv', () => {
  for (const c of B.ground) {
    assert.equal(c.uv1.length, (c.pos.length / 3) * 2);
    assert.ok(c.uv1.every((u) => u >= -0.01 && u <= 1.01));
  }
});

test('Low preset: fewer drawn boxes, the same colliders', () => {
  const L = bakeGrid(W, { seed: 1337, lite: true });
  assert.ok(L.boxes.length < B.boxes.length * 0.9);
  assert.deepEqual(L.colliders, B.colliders);
  assert.equal(L.sig, B.sig);
});

test('every typed array is listed once for transfer', () => {
  const t = transferables(B);
  assert.equal(new Set(t).size, t.length);
  assert.ok(t.length >= B.ground.length * 4 + 3);
});

test('cache: memory LRU, and IndexedDB falls back to memory where there is none', async () => {
  const c = memoryCache(2);
  await c.put('a', 1); await c.put('b', 2); await c.get('a'); await c.put('c', 3);
  assert.equal(await c.get('b'), null);
  assert.equal(await c.get('a'), 1);
  assert.equal(idbCache(undefined).kind, 'memory');
});
