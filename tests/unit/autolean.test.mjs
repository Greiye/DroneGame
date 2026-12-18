import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshAutoLean, autoLeanStep, AUTO_LEAN } from '../../src/game/autoLean.js';

// A fake world: a wall across z = -1 for x in [x0, x1], up to height h. Facing -z (yaw 0).
const world = (x0, x1, h) => (ox, oy, oz, dx, dz, max, n) => {
  if (dz >= 0 || oy > h || ox < x0 || ox > x1) return -1;
  const d = (oz + 1) / -dz;
  if (d > max) return -1;
  if (n) { n.x = 0; n.y = 0; n.z = 1; }
  return d;
};
const run = (A, secs, s, probe) => { for (let t = 0; t < secs; t += 1 / 60) autoLeanStep(A, 1 / 60, s, probe); return A; };
const base = { on: true, x: 0, z: 0, feetY: 0, eyeY: 1.62, yaw: 0, crouched: false, shoulder: 1 };

test('a wall ending to your right leans right; to your left leans left', () => {
  assert.ok(run(freshAutoLean(), 1, base, world(-5, 0.3, 3)).lean > 0.8);
  assert.ok(run(freshAutoLean(), 1, base, world(-0.3, 5, 3)).lean < -0.8);
});

test('open on both sides (a post) leans to your shoulder', () => {
  assert.ok(run(freshAutoLean(), 1, { ...base, shoulder: -1 }, world(-0.2, 0.2, 3)).lean < -0.8);
});

test('a long wall with no edge, or not aiming, does not lean', () => {
  assert.ok(Math.abs(run(freshAutoLean(), 1, base, world(-5, 5, 3)).lean) < 0.05);
  assert.ok(Math.abs(run(freshAutoLean(), 1, { ...base, on: false }, world(-5, 0.3, 3)).lean) < 0.05);
});

test('crouched behind a low barricade pops up instead of leaning', () => {
  const A = run(freshAutoLean(), 1, { ...base, crouched: true, eyeY: 1.08 }, world(-5, 5, 1.2));
  assert.ok(A.pop > 0.8);
  assert.ok(Math.abs(A.lean) < 0.05);
});

test('it releases after the hold time once you stop aiming at cover', () => {
  const A = run(freshAutoLean(), 1, base, world(-5, 0.3, 3));
  run(A, AUTO_LEAN.HOLD_T + 1, base, () => -1);
  assert.ok(Math.abs(A.lean) < 0.05);
});
