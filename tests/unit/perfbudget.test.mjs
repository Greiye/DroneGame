// Budget check used by the frame-budget benchmark (bench/run.mjs, npm run bench).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBudget } from '../../bench/budget.mjs';

const budget = { scenes: { a: { p50: 100, p95: 120, drawCalls: 500, drawCallsMax: 700 }, b: { p50: 10, p95: 12, drawCalls: 50 } } };
const tol = { p50: 0.35, p95: 0.5, minMs: 4, drawCalls: 0.1, minCalls: 15, drawCallsDrop: 0.4 };
const ok = { p50: 100, p95: 120, drawCalls: 500, drawCallsMax: 700 };

test('within tolerance passes', () => {
  const [row] = checkBudget({ a: { p50: 134, p95: 179, drawCalls: 550, drawCallsMax: 770 } }, budget, tol);
  assert.equal(row.status, 'ok', row.reasons.join('; '));
});

test('p50 over tolerance fails', () => {
  const [row] = checkBudget({ a: { ...ok, p50: 136 } }, budget, tol);
  assert.equal(row.status, 'over');
  assert.match(row.reasons[0], /^p50 136 ms > 135 ms/);
});

test('p95 over tolerance fails', () => {
  const [row] = checkBudget({ a: { ...ok, p95: 181 } }, budget, tol);
  assert.equal(row.status, 'over');
  assert.match(row.reasons[0], /^p95/);
});

test('small absolute frame-time overshoot below minMs passes', () => {
  // 10 ms budget, 14 ms measured: +40% but only 4 ms over, not more than minMs.
  const [row] = checkBudget({ b: { p50: 14, p95: 12, drawCalls: 50 } }, budget, tol);
  assert.equal(row.status, 'ok');
});

test('draw calls over tolerance fail', () => {
  const [row] = checkBudget({ a: { ...ok, drawCalls: 551 } }, budget, tol);
  assert.equal(row.status, 'over');
  assert.match(row.reasons[0], /^drawCalls 551 > 550/);
});

test('heaviest-frame draw calls over tolerance fail', () => {
  const [row] = checkBudget({ a: { ...ok, drawCallsMax: 771 } }, budget, tol);
  assert.equal(row.status, 'over');
  assert.match(row.reasons[0], /^drawCallsMax/);
});

test('small draw-call growth below minCalls passes', () => {
  // 50 calls budget, 65 measured: +30% but only 15 calls over, not more than minCalls.
  const [row] = checkBudget({ b: { p50: 10, p95: 12, drawCalls: 65 } }, budget, tol);
  assert.equal(row.status, 'ok');
});

test('a large drop in draw calls fails (scene may have stopped rendering)', () => {
  const [row] = checkBudget({ a: { ...ok, drawCalls: 299 } }, budget, tol);
  assert.equal(row.status, 'over');
  assert.match(row.reasons[0], /still rendering/);
});

test('scene with no budget is new, not a failure', () => {
  const [row] = checkBudget({ c: { p50: 999, p95: 999, drawCalls: 9999 } }, budget, tol);
  assert.equal(row.status, 'new');
});

test('no budget file at all marks every scene new', () => {
  const rows = checkBudget({ a: ok, b: ok }, null, tol);
  assert.deepEqual(rows.map((r) => r.status), ['new', 'new']);
});
