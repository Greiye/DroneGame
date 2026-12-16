import { test } from 'node:test';
import assert from 'node:assert/strict';
import { falloff, airLp, occlusion, STEP_KIND, stepLoudness, audible, stepIndex, earFrame, wallsBetween } from '../../src/core/audiomath.js';

test('falloff keeps the old curve: about half at 12 m, a tenth at 50 m', () => {
  assert.equal(falloff(0), 1);
  assert.ok(Math.abs(falloff(12) - 0.5) < 1e-9);
  assert.ok(falloff(50) > 0.08 && falloff(50) < 0.12);
  assert.ok(falloff(100) < falloff(50));
  assert.ok(airLp(100) < airLp(10) && airLp(0) === 1);
});

test('each wall cuts the level and the top end; two or more count as two', () => {
  const [o0, o1, o2, o5] = [0, 1, 2, 5].map(occlusion);
  assert.deepEqual(o0, { gain: 1, cutoff: 20000 });
  assert.ok(o1.gain < o0.gain && o1.cutoff < o0.cutoff);
  assert.ok(o2.gain < o1.gain && o2.cutoff < o1.cutoff);
  assert.deepEqual(o5, o2);
});

test('heavier machines are heard further and lower', () => {
  const { soldier, walker, heavy, commander, infiltrator } = STEP_KIND;
  assert.ok(soldier.range < walker.range && walker.range < heavy.range && heavy.range < commander.range);
  assert.ok(heavy.f < walker.f && walker.f < soldier.f);
  assert.ok(heavy.gain > walker.gain && walker.gain > soldier.gain);
  assert.ok(infiltrator.range <= soldier.range, 'a Fetch moves quietly');
});

test('step loudness: prone and standing still are silent, crouch soft, sprint loud, load adds weight', () => {
  assert.equal(stepLoudness({ stance: 'prone', speed: 3 }), 0);
  assert.equal(stepLoudness({ speed: 0.2 }), 0);
  const walk = stepLoudness({ speed: 3 }), crouch = stepLoudness({ speed: 2, stance: 'crouch' }), sprint = stepLoudness({ speed: 7, sprint: true });
  assert.ok(crouch < walk && walk < sprint);
  assert.ok(stepLoudness({ speed: 3, kg: 30 }) > stepLoudness({ speed: 3, kg: 4 }));
  assert.ok(stepLoudness({ speed: 3, kg: 200 }) <= 0.85 * 1.2 + 1e-9, 'capped');
});

test('audible: walls shrink how far a sound carries', () => {
  assert.ok(audible(50, 60, 0));
  assert.ok(!audible(50, 60, 1));
  assert.ok(audible(30, 60, 1));
  assert.ok(!audible(30, 60, 2));
});

test('a step sounds on each half-turn of the walk cycle', () => {
  assert.equal(stepIndex(0.1), 0);
  assert.equal(stepIndex(Math.PI + 0.1), 1);
  assert.equal(stepIndex(2 * Math.PI + 0.1), 2);
});

test('earFrame reads position, forward (-Z) and up from a camera matrix', () => {
  // identity rotation at (1, 2, 3): looking down -Z with +Y up
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1];
  const f = earFrame(m);
  assert.deepEqual(f.pos, [1, 2, 3]);
  assert.deepEqual(f.fwd.map((v) => v + 0), [0, 0, -1]);
  assert.deepEqual(f.up, [0, 1, 0]);
});

test('wallsBetween: open line 0, one slab 1, a building between 2', () => {
  assert.equal(wallsBetween(20, null, null), 0);
  assert.equal(wallsBetween(20, 8, null), 1);
  assert.equal(wallsBetween(20, 9.8, 9.8), 1, 'both rays stop on the same thin wall');
  assert.equal(wallsBetween(20, 5, 5), 2, 'ten metres of building between the two faces');
});
