import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, ROLE_K, role, normalizeRole } from '../../src/game/roles.js';

test('three roles with unique ids and tags', () => {
  assert.deepEqual(ROLES.map((r) => r.id), ['falconer', 'cunning', 'sapper']);
  assert.equal(new Set(ROLES.map((r) => r.tag)).size, 3);
});

test('unknown or missing role falls back to the Falconer', () => {
  assert.equal(role('cunning').id, 'cunning');
  assert.equal(role('wizard').id, 'falconer');
  assert.equal(normalizeRole(undefined), 'falconer');
  assert.equal(normalizeRole('sapper'), 'sapper');
});

test('every role has tunables', () => {
  for (const r of ROLES) assert.ok(ROLE_K[r.id], r.id);
  assert.ok(ROLE_K.handoff > 0);
  assert.ok(ROLE_K.cunning.battery < 1 && ROLE_K.cunning.trace < 1, 'cunning-man is cheaper and quieter');
  assert.ok(ROLE_K.sapper.empR > 1 && ROLE_K.sapper.empSecs > 1, 'sapper EMP is bigger');
});
