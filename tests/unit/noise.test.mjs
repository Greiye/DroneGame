/* Noise as a shared signal (src/ai/noise.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NoiseBoard, loudness, approachPoint, LOUD } from '../../src/ai/noise.js';

test('guns are loud; claws, kamikazes and bolts from a crossbow are silent', () => {
  assert.equal(loudness({ proj: 'hitscan' }), LOUD.hitscan);
  assert.ok(loudness({ proj: 'rocket' }) > loudness({ proj: 'bolt' }));
  assert.equal(loudness({ proj: 'melee' }), 0);
  assert.equal(loudness(undefined), 0);
  assert.equal(new NoiseBoard().emit({ x: 0, z: 0 }, 0, 1), null);
});

test('a burst from one spot is one noise; a second fight is another', () => {
  const b = new NoiseBoard();
  const a = b.emit({ x: 0, z: 0 }, 80, 1, 'machine');
  assert.equal(b.emit({ x: 3, z: 2 }, 110, 1.3, 'machine'), a);
  assert.equal(a.r, 110); assert.equal(a.t, 1.3);
  assert.notEqual(b.emit({ x: 60, z: 0 }, 80, 1.4, 'machine'), a);
  assert.notEqual(b.emit({ x: 0, z: 0 }, 80, 1.4, 'folk'), a); // another side's fire there
  assert.equal(b.list.length, 3);
});

test('listeners hear the loudest fresh noise in reach, and not their own side', () => {
  const b = new NoiseBoard();
  b.emit({ x: 0, z: 0 }, 100, 10, 'machine');
  b.emit({ x: 0, z: 70 }, 140, 10, null);
  const near = b.heard({ x: 0, z: 50 }, 10.5);
  assert.equal(near.n.z, 70); // 20 m from a blast beats 50 m from gunfire
  assert.equal(b.heard({ x: 0, z: 50 }, 10.5, 1, { skipSide: null }).n.side, 'machine');
  assert.equal(b.heard({ x: 0, z: 50 }, 12), null); // too old
  assert.equal(b.heard({ x: 0, z: 300 }, 10.5), null); // too far
  assert.equal(b.heard({ x: 0, z: 150 }, 10.5, 0.5), null); // a dull ear
  assert.equal(b.heard({ x: 0, z: 5 }, 10.5, 1, { minD: 30, skipSide: null }), null); // right on top of it
});

test('old noises and a restarted clock are dropped', () => {
  const b = new NoiseBoard();
  b.emit({ x: 0, z: 0 }, 100, 50);
  b.emit({ x: 90, z: 0 }, 100, 53);
  assert.equal(b.list.length, 1);
  assert.equal(b.heard({ x: 90, z: 10 }, 2), null); // clock went back: a new ward
  b.emit({ x: 0, z: 0 }, 100, 1);
  assert.equal(b.list.length, 1);
});

test('a crew stops 25 m short of a fight', () => {
  const p = approachPoint({ x: 0, z: 0 }, { x: 0, z: 100 }, 25);
  assert.deepEqual(p, { x: 0, z: 75 });
  assert.deepEqual(approachPoint({ x: 0, z: 0 }, { x: 10, z: 0 }, 25), { x: 0, z: 0 });
});
