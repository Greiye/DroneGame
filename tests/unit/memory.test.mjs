/* Memory with decay (src/ai/memory.js): beliefs fade, guesses drift with the last velocity, search widens. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MemoryBook, confidence, predict, searchRadius, FORGET_BELOW } from '../../src/ai/memory.js';

const v = (x, z) => new THREE.Vector3(x, 0, z);

test('confidence starts at the source certainty and fades to zero over the span', () => {
  assert.equal(confidence(1, 0, 18), 1);
  assert.ok(confidence(1, 9, 18) < 1 && confidence(1, 9, 18) > 0.5);
  assert.equal(confidence(1, 18, 18), 0);
  assert.equal(confidence(0.5, 100, Infinity), 0.5);
});

test('the guess follows the last velocity for a few seconds only', () => {
  assert.deepEqual(predict(v(0, 0), v(2, 0), 1).toArray(), [2, 0, 0]);
  assert.deepEqual(predict(v(0, 0), v(2, 0), 10).toArray(), [5, 0, 0]);
});

test('search widens with age and speed, and starts wider for sounds', () => {
  assert.ok(searchRadius(5) > searchRadius(1));
  assert.ok(searchRadius(5, 6) > searchRadius(5, 0));
  assert.ok(searchRadius(0, 0, 'heard') > searchRadius(0, 0, 'seen'));
  assert.equal(searchRadius(999, 6), 35);
});

test('a sighting is not overwritten by a vaguer sound right after', () => {
  const m = new MemoryBook();
  m.note('p', v(1, 1), null, 10, 'seen');
  m.note('p', v(9, 9), null, 10.5, 'heard');
  assert.equal(m.recall('p', 10.5, 18).source, 'seen');
  m.note('p', v(9, 9), null, 13, 'heard');
  assert.equal(m.recall('p', 13, 18).source, 'heard');
});

test('recall reports age, confidence and a guess; sweep drops faded records', () => {
  const m = new MemoryBook();
  m.note('p', v(0, 0), v(1, 0), 0, 'seen');
  const b = m.recall('p', 2, 10);
  assert.equal(b.age, 2); assert.ok(b.conf < 1 && b.conf > FORGET_BELOW); assert.equal(b.guess.x, 2);
  m.sweep(20, 10);
  assert.equal(m.recall('p', 20, 10), null);
});
