import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, snapSpan, wardSpan, wardArea, spanAreaScale, wardFor, SPAN_MIN, SPAN_MAX } from '../../src/world/grid/ward.js';
import { bakeKey, wardSig } from '../../src/world/bake/bake.js';

test('no span keeps every mode at its own size', () => {
  for (const [k, s] of Object.entries(SIZES)) { assert.equal(wardSpan(k), s); assert.equal(wardSpan(k, 0), s); assert.equal(wardSpan(k, null), s); }
  assert.equal(wardSpan('nonsense'), SIZES.medium);
});

test('spans snap to 50 m steps inside 400–1500 m', () => {
  assert.equal(snapSpan(449), 450); assert.equal(snapSpan(470), 450); assert.equal(snapSpan(476), 500);
  assert.equal(snapSpan(100), SPAN_MIN); assert.equal(snapSpan(9000), SPAN_MAX);
  assert.equal(snapSpan('600'), 600); assert.equal(snapSpan('x'), 0); assert.equal(snapSpan(-5), 0);
  assert.equal(wardSpan('huge', 450), 450);
});

test('area scale compares with the mode size', () => {
  assert.equal(spanAreaScale('small', 0), 1);
  assert.equal(spanAreaScale('small', 600), 1);
  assert.ok(Math.abs(spanAreaScale('small', 450) - wardArea(450) / wardArea(600)) < 1e-9);
  assert.ok(spanAreaScale('medium', 450) < 0.25);
});

test('a span-less ward is unchanged and a span shrinks it', () => {
  const a = wardFor(1, 'small'), b = wardFor(1, 'small', { span: 0 });
  assert.equal(wardSig(a), wardSig(b));
  const c = wardFor(1, 'small', { span: 450 });
  assert.ok(c.buildings.length < a.buildings.length * 0.6, `${c.buildings.length} vs ${a.buildings.length}`);
  assert.ok(c.nx < a.nx);
});

test('every 50 m step from 400 to 800 m makes a ward with buildings and checkpoints', () => {
  for (let s = 400; s <= 800; s += 50) {
    const w = wardFor(7, 'medium', { span: s });
    assert.ok(w.buildings.length > 20, `${s} m: ${w.buildings.length} buildings`);
    assert.ok(w.checkpoints.length > 0, `${s} m: no checkpoints`);
  }
});

test('bakes of different spans never share a cache key', () => {
  const base = { seed: 5, size: 'small', lite: false, pool: 'p' };
  assert.equal(bakeKey(base), bakeKey({ ...base, span: 0 }));
  assert.notEqual(bakeKey(base), bakeKey({ ...base, span: 450 }));
  assert.notEqual(bakeKey({ ...base, span: 450 }), bakeKey({ ...base, span: 500 }));
});
