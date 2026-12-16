/* Utility scoring (src/ai/utility.js): Yuka fuzzy rules rate each combat option 0..1. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rate, best, inputsOf, OPTIONS } from '../../src/ai/utility.js';

const base = { health: 1, ammo: 1, range: 0.5, exposure: 0, support: 0.67, lost: 0, pressure: 0 };
const pick = (o, who) => best(rate({ ...base, ...o }, who));

test('every option gets a score between 0 and 1', () => {
  const s = rate(base);
  assert.deepEqual(Object.keys(s).sort(), [...OPTIONS].sort());
  for (const v of Object.values(s)) assert.ok(v >= 0 && v <= 1, String(v));
});

test('a badly wounded machine wants to retreat', () => {
  assert.equal(pick({ health: 0.1, pressure: 0.8 }), 'retreat');
});

test('caught in the open under fire it wants cover', () => {
  assert.equal(pick({ exposure: 1, pressure: 1 }), 'cover');
});

test('alone and hurt it calls for help', () => {
  assert.equal(pick({ support: 0, health: 0.5, exposure: 0.6 }), 'callHelp');
});

test('a far, healthy machine with a cold trail pushes', () => {
  assert.equal(pick({ range: 1, lost: 0.6 }), 'push');
});

test('type and role biases tilt the choice', () => {
  const plain = rate({ ...base, lost: 0.1 });
  const support = rate({ ...base, lost: 0.1 }, { role: 'support' });
  assert.ok(support.suppress > plain.suppress);
  const far = { ...base, range: 0.9, exposure: 0.6 };
  const runner = rate(far, { type: 'runner' });
  assert.ok(runner.push > rate(far).push && runner.cover < rate(far).cover);
});

test('rate() is deterministic and clamps bad inputs', () => {
  assert.deepEqual(rate(base), rate(base));
  const s = rate({ health: 5, ammo: -1, range: NaN });
  for (const v of Object.values(s)) assert.ok(v >= 0 && v <= 1);
});

test('inputsOf reads a machine state', () => {
  const e = {
    hp: 30, maxHp: 100, T: { keep: [10, 20] }, position: { x: 0, z: 0 }, target: { pos: { x: 40, z: 0 } },
    weapons: [{ W: { proj: 'bolt' }, ammo: 5, full: 10 }, { W: { proj: 'melee' }, ammo: Infinity }],
    squad: { members: [] }, visible: false, seenT: 9, memory: 18, suppressT: 1, hurtT: 99, cover: null,
  };
  const x = inputsOf(e);
  assert.equal(x.health, 0.3); assert.equal(x.ammo, 0.5); assert.equal(x.range, 1);
  assert.equal(x.exposure, 0.6); assert.equal(x.support, 0); assert.equal(x.lost, 0.5); assert.equal(x.pressure, 0.7);
});
