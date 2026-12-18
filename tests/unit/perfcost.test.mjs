import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVERS, HIGH, leverCost, totalLoad, spanFrame, buildingsOf, haOf, ft2Of, tooltipOf, MAX_COST } from '../../src/ui/perfCost.js';

test('the High preset on an 800 m ward is 100%', () => { assert.ok(Math.abs(totalLoad(HIGH, 800) - 1) < 1e-9); });

test('every lever has a zero-cost choice and a note, and every cost fits the bar', () => {
  for (const [id, L] of Object.entries(LEVERS)) {
    assert.ok(Object.values(L.cost).includes(0), id);
    assert.ok(L.note && L.name, id);
    assert.ok(['measured', 'est'].includes(L.src), id);
    for (const c of Object.values(L.cost)) assert.ok(c >= 0 && c <= MAX_COST, id);
    assert.ok(tooltipOf(id).includes(L.src === 'est' ? 'estimate' : 'measured'), id);
  }
});

test('turning things down lowers the load; a smaller ward lowers it too', () => {
  const low = { ...HIGH, 'perf-scale': 0.5, 'perf-dist': 300, 'opt-shadows': false, 'perf-grass': false, 'perf-pip': false };
  assert.ok(totalLoad(low, 800) < 0.8);
  assert.ok(totalLoad(HIGH, 600) < totalLoad(HIGH, 800));
  assert.ok(Math.abs(spanFrame(600) - 163.75 / 238.85) < 0.01, 'fit matches the measured small/medium wards');
});

test('options that depend on another cost nothing when it is off', () => {
  assert.equal(leverCost('perf-shadowq', 2048, { 'opt-shadows': false }), 0);
  assert.ok(leverCost('perf-shadowq', 2048, { 'opt-shadows': true }) > 0);
});

test('area and building estimates', () => {
  assert.ok(Math.abs(haOf(600) - 24.01) < 0.01);
  assert.ok(Math.abs(ft2Of(450) / 1e6 - 1.244) < 0.01);
  assert.equal(buildingsOf(600), 383); assert.equal(buildingsOf(450), 162);
  assert.ok(buildingsOf(1500) > buildingsOf(800));
});
