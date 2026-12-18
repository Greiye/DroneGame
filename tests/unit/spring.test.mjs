import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSpring, step, kick, reset, tune } from '../../src/core/spring.js';

const run = (s, secs, x, dt = 1 / 60) => { let peak = -Infinity; for (let t = 0; t < secs; t += dt) peak = Math.max(peak, step(s, dt, x)); return peak; };

test('critically damped spring reaches its target without overshoot', () => {
  const s = makeSpring(2, 1);
  const peak = run(s, 3 / 2 + 1, 1);
  assert.ok(Math.abs(s.y - 1) < 0.01, `settled at ${s.y}`);
  assert.ok(peak <= 1.001, `peak ${peak}`);
});

test('underdamped spring overshoots, then settles', () => {
  const s = makeSpring(3, 0.35);
  const peak = run(s, 4, 1);
  assert.ok(peak > 1.2, `peak ${peak}`);
  assert.ok(Math.abs(s.y - 1) < 0.01);
});

test('stays finite at dt 0 and on long frames', () => {
  const s = makeSpring(6, 0.2);
  assert.equal(step(s, 0, 1), 0);
  for (const dt of [1 / 240, 0.1, 0.25]) {
    const q = makeSpring(6, 0.2);
    for (let i = 0; i < 200; i++) step(q, dt, i % 2);
    assert.ok(Number.isFinite(q.y) && Math.abs(q.y) < 5, `dt ${dt}: ${q.y}`);
  }
});

test('frame rate changes the result only a little', () => {
  const a = makeSpring(2.2, 0.65), b = makeSpring(2.2, 0.65);
  run(a, 0.4, 1, 1 / 30); run(b, 0.4, 1, 1 / 144);
  assert.ok(Math.abs(a.y - b.y) < 0.05, `${a.y} vs ${b.y}`);
});

test('kick moves it and it returns; reset and tune keep working', () => {
  const s = makeSpring(3, 0.5);
  kick(s, 2);
  step(s, 1 / 60, 0);
  assert.ok(s.y > 0);
  run(s, 3, 0);
  assert.ok(Math.abs(s.y) < 0.01);
  reset(s, 0.5); assert.equal(s.y, 0.5); assert.equal(s.v, 0);
  tune(s, 1, 1); assert.equal(s.y, 0.5);
});
