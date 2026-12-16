/* Per-type senses (src/ai/senses.js): field of view, ground vibration, sonar. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sensesOf, senseLabel, coneFactor, vibrationRate, sonarRate, PERIPHERAL, SNEAK_SPEED } from '../../src/ai/senses.js';

test('a sniper sees far ahead but little to the side; a gunship sees all round', () => {
  const S = sensesOf('sniper'), fwd = { x: 0, z: -1 };
  assert.equal(coneFactor(S, fwd, { x: 0.1, z: -1 }), 1);
  assert.equal(coneFactor(S, fwd, { x: 1, z: -1 }), PERIPHERAL); // 45° off: outside a 50° scope
  assert.equal(coneFactor(sensesOf('hk'), fwd, { x: 0, z: 1 }), 1);
  assert.equal(coneFactor(sensesOf('walker'), fwd, { x: 1, z: -1 }), 1); // inside 130°
});

test('unknown types get plain all-round senses', () => {
  assert.deepEqual(sensesOf('nope'), { fov: 360, sight: 1, hear: 1 });
});

test('a crawler feels a brisk walk through the ground but not a sneak', () => {
  const S = sensesOf('crawler');
  assert.equal(vibrationRate(S, 10, SNEAK_SPEED, true), 0);
  assert.equal(vibrationRate(S, 10, 1.2, true), 0);
  assert.ok(vibrationRate(S, 10, 3.5, true) > 0);
  assert.ok(vibrationRate(S, 5, 3.5, true) > vibrationRate(S, 15, 3.5, true)); // fades with distance
  assert.ok(vibrationRate(S, 10, 6, true) > vibrationRate(S, 10, 2.5, true)); // grows with speed
  assert.equal(vibrationRate(S, 30, 6, true), 0);  // beyond its reach
  assert.equal(vibrationRate(S, 5, 6, false), 0);  // airborne or a drone
  assert.equal(vibrationRate(sensesOf('walker'), 5, 6, true), 0);
});

test('sonar only works through water', () => {
  const S = sensesOf('diver');
  assert.equal(sonarRate(S, 10, false), 0);
  assert.ok(sonarRate(S, 10, true) > sonarRate(S, 40, true));
  assert.equal(sonarRate(S, 50, true), 0);
  assert.equal(sonarRate(sensesOf('walker'), 5, true), 0);
});

test('the overlay label lists the special senses', () => {
  assert.equal(senseLabel(sensesOf('walker')), '130°');
  assert.equal(senseLabel(sensesOf('crawler')), '200° · ground 22 m · sonar 40 m');
  assert.equal(senseLabel(sensesOf('commander')), '150° · thermal');
});
