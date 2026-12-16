/* Magpie scouts and Mangonels (src/ai/spotters.js) and the alert map's scout call. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ScoutCall, MarkBoard, CALL_S, CALL_COOLDOWN, MARK_FRESH, shellVelocity, scatterOf } from '../../src/ai/spotters.js';
import { AlertMap } from '../../src/ai/alert.js';

const run = (c, s, sees, dt = 0.1) => { const out = []; for (let t = 0; t < s; t += dt) { const r = c.update(dt, sees); if (r) out.push(r); } return out; };

test('a scout that keeps the target in view gets its call out after CALL_S seconds', () => {
  const c = new ScoutCall();
  assert.equal(c.update(0.1, true), 'start');
  assert.ok(c.calling);
  assert.deepEqual(run(c, CALL_S - 0.3, false), []); // losing sight doesn't stop a call on the air
  assert.deepEqual(run(c, 0.5, true), ['sent']);
  assert.equal(c.calls, 1);
  assert.deepEqual(run(c, CALL_COOLDOWN - 1, true), []); // no second call during the cooldown
  assert.deepEqual(run(c, 1.5, true), ['start']);
});

test('a scout that never sees anything never calls', () => {
  assert.deepEqual(run(new ScoutCall(), 20, false), []);
});

test('a Mangonel gets the newest fresh mark in range, and none from a dead scout', () => {
  const a = { alive: true }, b = { alive: true }, M = new MarkBoard();
  M.put({ x: 0, z: 100 }, 1, a);
  M.put({ x: 5, z: 100 }, 2, b);
  M.put({ x: 1, z: 100 }, 3, a); // a scout's newer mark replaces its old one
  assert.equal(M.list.length, 2);
  const m = M.fresh(4, { x: 0, z: 0 }, 230);
  assert.equal(m.x, 1); assert.equal(m.age, 1);
  assert.equal(M.fresh(4, { x: 0, z: 0 }, 50), null); // out of range
  assert.equal(M.fresh(3 + MARK_FRESH + 0.1, { x: 0, z: 0 }), null); // gone stale
  a.alive = false; b.alive = false;
  assert.equal(M.fresh(4, { x: 0, z: 0 }), null); // kill the spotters and it goes blind
});

test('a lobbed shell lands on its aim point and arcs higher at range', () => {
  const g = 9.81, from = { x: 0, y: 3, z: 0 };
  for (const to of [{ x: 0, y: 0, z: 40 }, { x: 60, y: 1, z: 150 }]) {
    const v = shellVelocity(from, to), T = v.T;
    assert.ok(Math.abs(from.x + v.x * T - to.x) < 1e-6 && Math.abs(from.z + v.z * T - to.z) < 1e-6);
    assert.ok(Math.abs(from.y + v.y * T - 0.5 * g * T * T - to.y) < 1e-6);
  }
  assert.ok(shellVelocity(from, { x: 0, y: 0, z: 150 }).y > shellVelocity(from, { x: 0, y: 0, z: 40 }).y);
  assert.ok(scatterOf(6, 150) > scatterOf(0, 40));
});

test('a scout call raises the sector a whole step and asks for a wave right there', () => {
  const A = new AlertMap({});
  A.raise({ x: 10, z: 10 }, 0.4);
  A.call({ x: 30, z: 40 });
  const c = A.cell(30, 40);
  assert.equal(c.lvl, 1);
  assert.deepEqual(c.callAt, { x: 30, z: 40 });
  assert.equal(c.reinforceT, 0);
  assert.equal(A.calls, 1);
  A.call({ x: 30, z: 40 });
  assert.equal(A.cell(30, 40).lvl, 2);
});
