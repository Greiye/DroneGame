import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bearingOf, angDiff, stripX } from '../../src/ui/compass.js';
import { TELLS, nextTell, STEP_KIND } from '../../src/core/audiomath.js';

test('compass bearings: north is -Z, east is +X, clockwise', () => {
  assert.equal(Math.round(bearingOf(0, -1)), 0);
  assert.equal(Math.round(bearingOf(1, 0)), 90);
  assert.equal(Math.round(bearingOf(0, 1)), 180);
  assert.equal(Math.round(bearingOf(-1, 0)), 270);
});

test('angle difference folds across north', () => {
  assert.equal(angDiff(10, 350), 20);
  assert.equal(angDiff(350, 10), -20);
  assert.equal(angDiff(180, 0), -180);
});

test('strip position: centred on the heading, null off the strip', () => {
  assert.equal(stripX(90, 90), 0);
  assert.ok(stripX(100, 90) > 0);
  assert.ok(stripX(80, 90) < 0);
  assert.equal(stripX(270, 90), null);
  assert.equal(stripX(5, 355, 520, 150), (10 / 150) * 520);
});

test('audio tells: every walking machine kind with footfalls has a tell, and timings are sane', () => {
  for (const k of Object.keys(STEP_KIND)) if (k !== 'soldier') assert.ok(TELLS[k], `tell for ${k}`);
  for (const [k, T] of Object.entries(TELLS)) {
    assert.ok(T.every[0] > 0 && T.every[1] >= T.every[0], k);
    assert.ok(T.range > 0, k);
    const t0 = nextTell(k, 0), t1 = nextTell(k, 1);
    assert.equal(t0, T.every[0]); assert.equal(t1, T.every[1]);
  }
  assert.equal(nextTell('nobody', 0.5), Infinity);
  assert.ok(TELLS.sniper.windup && TELLS.artillery.windup, 'heavy shots warn first');
});
