import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WARD_MODES, normalizeWardSize, wardMode } from '../../src/game/wardmodes.js';

test('internal sizes unchanged, Held is the baseline', () => {
  assert.deepEqual(Object.values(WARD_MODES).map((m) => m.size), [600, 800, 1100, 1500]);
  const held = WARD_MODES.medium;
  assert.equal(held.song, 1);
  assert.equal(held.loot, 1);
  assert.equal(held.dormancy, 0);
  assert.equal(held.patrols, 1);
});

test('dials move the lore way as wards grow', () => {
  const modes = ['small', 'medium', 'large', 'huge'].map((k) => WARD_MODES[k]);
  for (let i = 1; i < modes.length; i++) {
    assert.ok(modes[i].song < modes[i - 1].song, 'Song thins');
    assert.ok(modes[i].loot > modes[i - 1].loot, 'loot rises as Song falls');
    assert.ok(modes[i].dormancy >= modes[i - 1].dormancy, 'more sleep');
  }
  assert.equal(WARD_MODES.large.forges, 2);
  assert.equal(WARD_MODES.huge.forges, 1);
});

test('saved settings compatibility: old values and names map back', () => {
  for (const k of ['small', 'medium', 'large', 'huge']) assert.equal(normalizeWardSize(k), k);
  assert.equal(normalizeWardSize('Close Ward'), 'small');
  assert.equal(normalizeWardSize('held'), 'medium');
  assert.equal(normalizeWardSize('Sundered Ward'), 'large');
  assert.equal(normalizeWardSize('The Long Dark'), 'huge');
  assert.equal(normalizeWardSize(undefined), 'medium');
  assert.equal(normalizeWardSize('nonsense'), 'medium');
  assert.equal(wardMode('huge').name, 'The Long Dark');
});
