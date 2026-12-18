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

import { whiteIfCool, HUD_WHITE } from '../../src/ui/compass.js';
test('HUD colours: greens and blues turn white, warm colours and greys stay', () => {
  for (const c of ['#7cf3ff', '#3ddc97', '#6bff9a', '#9fd0ff', '#38bdf8', '#4fe8ff', '#3cff6a']) assert.equal(whiteIfCool(c), HUD_WHITE, c);
  for (const c of ['#ff4d5e', '#ffd166', '#f2c230', '#c9a27a', '#e8e2d4', '#555555']) assert.equal(whiteIfCool(c), c, c);
  assert.equal(whiteIfCool(undefined), undefined);
});

import { wheelIndex, slicePos } from '../../src/ui/wheelMath.js';
test('action wheel: up is slice 0, clockwise, dead zone in the middle', () => {
  assert.equal(wheelIndex(0, -1, 10), 0);
  assert.equal(wheelIndex(1, 0, 4), 1);
  assert.equal(wheelIndex(0, 1, 4), 2);
  assert.equal(wheelIndex(-1, 0, 4), 3);
  assert.equal(wheelIndex(0.1, 0.1, 10), -1);
  assert.equal(wheelIndex(-0.05, -1, 10), 0, 'just left of up still rounds to 0');
  for (let i = 0; i < 10; i++) { const p = slicePos(i, 10, 1); assert.equal(wheelIndex(p.x, p.y, 10), i); }
});

// Screen wear helpers: deterministic per seed, never touch Math.random.
import { rng as sfRng, crackPath, corrupt } from '../../src/ui/screenFx.js';
test('screen wear: crack paths and corruption are seeded', () => {
  const a = crackPath(sfRng(7), 10, 80, 14), b = crackPath(sfRng(7), 10, 80, 14);
  assert.equal(a, b); assert.match(a, /^M10\.0 80\.0/);
  const keep = Math.random; let called = 0; Math.random = () => { called++; return 0.5; };
  try { corrupt('HUNTED', sfRng(1), 1); crackPath(sfRng(2), 50, 50, 10); } finally { Math.random = keep; }
  assert.equal(called, 0);
  assert.equal(corrupt('A B', sfRng(3), 0), 'A B');
  assert.equal(corrupt('ABC', sfRng(3), 1).length, 3);
});
