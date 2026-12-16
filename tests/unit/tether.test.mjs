import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tetherPath } from '../../src/bots/tether.js';

// A flat, dry world; add buildings/trees/water per test.
const world = (o = {}) => ({ buildings: [], trees: [], waterLevelAt: () => -100, groundAt: () => 0, ...o });
const P = (x, y, z) => ({ x, y, z });
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('no world: plain horizontal distance', () => {
  const r = tetherPath(null, P(0, 0, 0), P(30, 50, 40));
  assert.equal(r.eff, 50);
  assert.equal(r.cause, null);
});

test('clear line of sight carries 10% further (eff = 0.9 × flat distance)', () => {
  const r = tetherPath(world(), P(0, 2, 0), P(100, 2, 0));
  close(r.eff, 90);
  assert.equal(r.clear, true);
  assert.equal(r.cause, null);
});

test('effective distance uses the flat distance even when climbing', () => {
  close(tetherPath(world(), P(0, 2, 0), P(30, 42, 40)).eff, 45);
});

const block = { ax: 40, az: -10, bx: 60, bz: 10, y0: 0, h: 20 }; // 20 m of solid stone across the line

test('solid stone costs 9 lost metres per metre', () => {
  const r = tetherPath(world({ buildings: [{ ...block }] }), P(0, 5, 0), P(100, 5, 0));
  assert.equal(r.clear, false);
  assert.equal(r.cause, 'stone');
  // 100 m flat + ~20 m inside × 9 (sampled every 2 m)
  assert.ok(r.eff > 100 + 20 * 9 * 0.85 && r.eff < 100 + 20 * 9 * 1.15, `eff ${r.eff}`);
});

test('hollow halls cost a third of stone', () => {
  const stone = tetherPath(world({ buildings: [{ ...block }] }), P(0, 5, 0), P(100, 5, 0)).eff - 100;
  const hall = tetherPath(world({ buildings: [{ ...block, hollow: true }] }), P(0, 5, 0), P(100, 5, 0));
  assert.equal(hall.cause, 'hall');
  close(hall.eff - 100, stone / 3, 1e-6);
});

test('Diversity Ears (wallK) scale wall loss', () => {
  const full = tetherPath(world({ buildings: [{ ...block }] }), P(0, 5, 0), P(100, 5, 0)).eff - 100;
  const ears = tetherPath(world({ buildings: [{ ...block }] }), P(0, 5, 0), P(100, 5, 0), 0.6).eff - 100;
  close(ears, full * 0.6, 1e-6);
});

test('a line over the roof is clear', () => {
  const r = tetherPath(world({ buildings: [{ ...block }] }), P(0, 25, 0), P(100, 25, 0));
  assert.equal(r.clear, true);
});

test('wrecked buildings do not block', () => {
  assert.equal(tetherPath(world({ buildings: [{ ...block, wrecked: true }] }), P(0, 5, 0), P(100, 5, 0)).clear, true);
});

test('rotated buildings use their oriented box', () => {
  // A 10×10 box centred at (50, 0), rotated 45°: the line along z=0 passes through it.
  const c = Math.cos(Math.PI / 4), s = Math.sin(Math.PI / 4);
  const rot = { ax: 40, az: -10, bx: 60, bz: 10, cx: 50, cz: 0, hx: 5, hz: 5, c, s, y0: 0, h: 20 };
  const through = tetherPath(world({ buildings: [rot] }), P(0, 5, 0), P(100, 5, 0));
  assert.equal(through.clear, false);
  const past = tetherPath(world({ buildings: [{ ...rot }] }), P(0, 5, 9), P(100, 5, 9));
  assert.equal(past.clear, true, 'a line 9 m off the centre misses the diamond');
});

test('flood water is the worst: 30 lost metres per metre', () => {
  const w = world({ waterLevelAt: (x) => (x > 40 && x < 60 ? 10 : -100) });
  const r = tetherPath(w, P(0, 5, 0), P(100, 5, 0));
  assert.equal(r.cause, 'water');
  assert.ok(r.eff > 100 + 20 * 30 * 0.85, `eff ${r.eff}`);
});

test('tree canopy costs a little', () => {
  const w = world({ trees: [{ x: 50, z: 0, s: 1, y: 0 }] });
  const r = tetherPath(w, P(0, 5, 0), P(100, 5, 0));
  assert.equal(r.clear, false);
  assert.ok(r.eff > 100 && r.eff < 110, `eff ${r.eff}`);
  assert.equal(r.cause, null, 'small losses are not named as the cause');
  const below = tetherPath(world({ trees: [{ x: 50, z: 0, s: 1, y: 0 }] }), P(0, 1, 0), P(100, 1, 0));
  assert.equal(below.clear, true, 'under the canopy (trunk height) is clear');
});

test('the spatial grid is built once per world and reused', () => {
  const w = world({ buildings: [{ ...block }] });
  tetherPath(w, P(0, 5, 0), P(100, 5, 0));
  const g = w._tetherGrid;
  assert.ok(g);
  tetherPath(w, P(0, 5, 0), P(100, 5, 0));
  assert.equal(w._tetherGrid, g);
});

test('long links are sampled at most 90 times (cost is bounded)', () => {
  let calls = 0;
  const w = world({ waterLevelAt: () => { calls++; return -100; } });
  tetherPath(w, P(0, 5, 0), P(5000, 5, 0));
  assert.equal(calls, 89);
});
