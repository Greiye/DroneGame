/* Tactical position scoring (src/ai/tactics.js): profiles weigh travel, range, flank angle, crowding, sight. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { terms, score, flankAngle } from '../../src/ai/tactics.js';

const threat = { x: 0, z: 0 }, from = { x: 0, z: 20 };

test('flank angle is 0 in front of the threat and 1 straight behind it', () => {
  assert.equal(flankAngle({ x: 0, z: 10 }, threat, from), 0);
  assert.equal(flankAngle({ x: 0, z: -10 }, threat, from), 1);
  assert.ok(Math.abs(flankAngle({ x: 10, z: 0 }, threat, from) - 0.5) < 1e-9);
});

test('cover prefers the near spot at the ideal range', () => {
  const q = { from, threat, ideal: 15 };
  assert.ok(score(terms({ x: 0, z: 15 }, q), 'cover') > score(terms({ x: 12, z: 8 }, q), 'cover'));
});

test('flank prefers the spot around the side', () => {
  const q = { from, threat, ideal: 12, flankFrom: from };
  assert.ok(score(terms({ x: 12, z: 0 }, q), 'flank') > score(terms({ x: 0, z: 12 }, q), 'flank'));
});

test('retreat prefers distance from the threat', () => {
  const q = { from, threat };
  assert.ok(score(terms({ x: 0, z: 30 }, q), 'retreat') > score(terms({ x: 0, z: 12 }, q), 'retreat'));
});

test('crowding next to a squadmate and a blocked sight line cost points', () => {
  const q = { from, threat, ideal: 15, crowd: [{ x: 1, z: 15 }] };
  const t = terms({ x: 0, z: 15 }, q);
  assert.equal(t.crowd, 1);
  const alone = terms({ x: 0, z: 15 }, { ...q, crowd: [] });
  assert.ok(score(alone, 'cover') > score(t, 'cover'));
  assert.ok(score({ ...alone, peek: 1 }, 'overwatch') > score(alone, 'overwatch'));
});
