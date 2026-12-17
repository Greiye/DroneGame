import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBuildingFile, wrapBuildWorld } from '../../src/world/grid/prefab.js';
import { loadPool } from '../../src/world/grid/pool.node.js';
import { vineEdges, prefabVines, inBox } from '../../src/world/grid/vines.js';
import { rng } from '../../src/world/grid/rng.js';

const POOL = loadPool();
const box = (x, y, z, w, h, d, extra = {}) => ({ x, y, z, w, h, d, yaw: 0, pitch: 0, mat: 'concrete', ...extra });
const prefab = (boxes, vines = 1) => ({ id: 'test', boxes, vines, w: 10, d: 10, h: 10 });

test('every starter building grows vines, the same ones for the same seed', () => {
  for (const p of POOL) {
    const a = prefabVines(p, rng(11)), b = prefabVines(p, rng(11)), c = prefabVines(p, rng(12));
    assert.ok(a.length >= 5, `${p.id}: ${a.length} strips`);
    assert.ok(a.length <= 90, `${p.id}: capped`);
    assert.deepEqual(a, b, `${p.id}: seeded`);
    assert.notDeepEqual(a, c, `${p.id}: another seed, other vines`);
  }
});

test('vines stay on the building: inside its footprint margin, above the ground, outside every box', () => {
  for (const p of POOL) for (const v of prefabVines(p, rng(3), { amount: 1.5 })) {
    assert.ok(Math.abs(v.x) <= p.w / 2 + 0.6 && Math.abs(v.z) <= p.d / 2 + 0.6, `${p.id}: strip at ${v.x}, ${v.z}`);
    assert.ok(v.y - v.len > 0.1, `${p.id}: strip reaches the ground`);
    assert.ok(Math.abs(Math.hypot(v.nx, v.nz) - 1) < 1e-6);
    // The strip's centre line is in free air (it hangs in front of faces, not inside walls).
    for (let y = v.y - 0.2; y > v.y - v.len; y -= 0.3) assert.ok(!p.boxes.some((q) => inBox(q, v.x, y, v.z)), `${p.id}: strip inside a box at y ${y.toFixed(2)}`);
  }
});

test('no vines at amount 0 or with "vines": 0 in the file', () => {
  assert.equal(prefabVines(POOL[0], rng(1), { amount: 0 }).length, 0);
  assert.equal(prefabVines({ ...POOL[0], vines: 0 }, rng(1), { amount: 1 }).length, 0);
});

test('the file field: "vines" is read, clamped, and written by wrapBuildWorld', () => {
  const save = { format: 'build-world', version: 3, cell: 0.5, mats: ['stone'], cells: [[0, 0, 0, 0]] };
  assert.equal(parseBuildingFile(save).vines, 1);
  assert.equal(parseBuildingFile(wrapBuildWorld(save, { name: 'A', vines: 2 })).vines, 2);
  assert.equal(parseBuildingFile(wrapBuildWorld(save, { name: 'B', vines: 9 })).vines, 2);
  assert.equal(parseBuildingFile(wrapBuildWorld(save, { name: 'C', vines: 0 })).vines, 0);
  assert.equal(wrapBuildWorld(save, { name: 'D' }).vines, undefined);
});

test('a free wall gets rim vines on both faces; a ground slab gets none', () => {
  const runs = vineEdges(prefab([box(0, 1.5, 0, 4, 3, 0.2), box(6, 0.15, 0, 4, 0.3, 4)]));
  const rims = runs.filter((e) => e.kind === 'rim');
  assert.equal(rims.length, 2, JSON.stringify(runs));
  assert.deepEqual(rims.map((e) => e.nz).sort(), [-1, 1]);
  for (const e of rims) assert.ok(Math.abs(e.y - 3) < 1e-6 && Math.abs(Math.hypot(e.bx - e.ax, e.bz - e.az) - 4) < 1e-6);
});

test('a room: roof rims outside, short ceiling vines inside, nothing on covered or seam faces', () => {
  // A 4 x 4 m room: four 3 m walls under a 0.3 m roof slab that overhangs by 0.2 m. A second wall
  // stacked on the east wall's line (a seam) must not count as an edge.
  const boxes = [
    box(0, 1.5, -2, 4, 3, 0.2), box(0, 1.5, 2, 4, 3, 0.2), box(-2, 1.5, 0, 0.2, 3, 4),
    box(2, 0.75, 0, 0.2, 1.5, 4), box(2, 2.25, 0, 0.2, 1.5, 4), // east wall in two pieces: seam at 1.5 m
    box(0, 3.15, 0, 4.6, 0.3, 4.6),
  ];
  const runs = vineEdges(prefab(boxes));
  const rims = runs.filter((e) => e.kind === 'rim'), ceil = runs.filter((e) => e.kind === 'ceiling');
  assert.equal(rims.length, 4, 'the four roof edges');
  for (const e of rims) assert.ok(Math.abs(e.y - 3.3) < 1e-6);
  assert.ok(ceil.length >= 4 && ceil.every((e) => Math.abs(e.y - 3) < 1e-6), 'under the ceiling, inside');
  // Inside faces only: each ceiling run's normal points back into the room.
  for (const e of ceil) { const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2; assert.ok(mx * e.nx + mz * e.nz < 0); }
  assert.ok(!runs.some((e) => Math.abs(e.y - 1.5) < 1e-6), 'no vines at the seam');
  const strips = prefabVines(prefab(boxes), rng(9), { amount: 2 });
  for (const v of strips.filter((s) => s.kind === 'ceiling')) assert.ok(v.len <= 1.05);
  // Roof vines hang in front of the walls, not through them.
  for (const v of strips.filter((s) => s.kind === 'rim')) assert.ok(Math.abs(v.x) > 2.1 || Math.abs(v.z) > 2.1, `${v.x}, ${v.z}`);
});

test('a turned piece and stairs: edges follow the yaw, pitched boxes give none', () => {
  const runs = vineEdges(prefab([box(0, 1, 0, 2, 2, 0.2, { yaw: Math.PI / 4 }), box(4, 1, 0, 2, 0.2, 2.8, { pitch: -0.78, stairs: true })]));
  assert.equal(runs.length, 2);
  for (const e of runs) assert.ok(Math.abs(Math.abs(e.nx) - Math.SQRT1_2) < 1e-6 && Math.abs(Math.abs(e.nz) - Math.SQRT1_2) < 1e-6);
});
