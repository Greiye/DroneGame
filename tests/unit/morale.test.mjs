/* Rebel morale (src/ai/morale.js): breaks on the leader's death or heavy losses, rallies after a quiet spell. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Morale, MORALE } from '../../src/ai/morale.js';

test('a crew of three shrugs off one loss but breaks when its leader falls', () => {
  const m = new Morale(3);
  assert.equal(m.loss(1), false); assert.equal(m.broken, false);
  const n = new Morale(3);
  assert.equal(n.loss(1, { leader: true }), true); assert.equal(n.broken, true);
});

test('a crew of three breaks after two losses', () => {
  const m = new Morale(3);
  m.loss(1); assert.equal(m.loss(2), true);
});

test('a squad of five breaks on its leader, or on the third loss', () => {
  const lead = new Morale(5);
  assert.equal(lead.loss(0, { leader: true }), true);
  const m = new Morale(5);
  assert.equal(m.loss(0), false); assert.equal(m.loss(1), false); assert.equal(m.loss(2), true);
});

test('it stays broken for at least BREAK_S, then rallies once quiet long enough', () => {
  const m = new Morale(3);
  m.loss(0, { leader: true });
  let t = 0, rallied = null;
  while (t < 200 && rallied === null) { t += 0.5; if (m.tick(t, 0.5)) rallied = t; }
  assert.ok(rallied >= MORALE.BREAK_S, String(rallied));
  assert.equal(m.broken, false); assert.ok(m.value >= MORALE.rallyAt);
});

test('fresh losses hold off the rally', () => {
  const m = new Morale(5);
  m.loss(0, { leader: true });
  for (let t = 1; t < 60; t++) { if (t % 8 === 0) m.loss(t); m.tick(t, 1); }
  assert.equal(m.broken, true);
});
