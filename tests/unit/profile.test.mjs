import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { PROFILE_KEY, MAKER_KEY, readProfile, loadProfile, saveProfile, clearProfile, serializeProfile, callsign, epithet, statLine, FaceMood, registry } from '../../src/game/profile.js';
import { createCharacter } from '@greiye/character-designer';

beforeEach(() => localStorage.clear());

const make = (over = {}) => ({ ...createCharacter(registry), name: 'Wren', stats: { str: 5, dex: 5, con: 5, int: 5, wis: 5, cha: 5, luck: 5 }, face: { expression: 'smug' }, ...over });

test('no profile until one is chosen or the web maker has a draft', () => {
  assert.equal(loadProfile(), null);
  localStorage.setItem(MAKER_KEY, serializeProfile(make({ name: 'Draft' })));
  const p = loadProfile();
  assert.equal(p.source, 'maker');
  assert.equal(p.character.name, 'Draft');
});

test('a chosen profile wins over the maker draft and keeps its checksum', () => {
  localStorage.setItem(MAKER_KEY, serializeProfile(make({ name: 'Draft' })));
  saveProfile(serializeProfile(make()));
  const p = loadProfile();
  assert.equal(p.source, 'profile');
  assert.equal(p.character.name, 'Wren');
  assert.equal(p.integrity, 'ok');
});

test('a hand-edited file still loads, tagged modified', () => {
  const text = serializeProfile(make()).replace('"Wren"', '"Wren the Great"');
  saveProfile(text);
  const p = loadProfile();
  assert.equal(p.character.name, 'Wren the Great');
  assert.equal(p.integrity, 'modified');
});

test('v1 files (no stats, no check) load as unsealed', () => {
  const v1 = { format: 'greiye.character', version: 1, id: 'x', name: 'Old', registry: 'placeholder', parts: {}, tints: {}, meta: {}, created: '2026-01-01T00:00:00Z', updated: '2026-01-01T00:00:00Z' };
  const r = readProfile(JSON.stringify(v1));
  assert.equal(r.character.name, 'Old');
  assert.equal(r.integrity, 'unsealed');
});

test('a file that is not a character is refused before anything is stored', () => {
  assert.throws(() => saveProfile('{"hello":1}'));
  assert.throws(() => saveProfile('not json'));
  assert.equal(localStorage.getItem(PROFILE_KEY), null);
});

test('a broken stored file is skipped, not thrown', () => {
  localStorage.setItem(PROFILE_KEY, '{broken');
  localStorage.setItem(MAKER_KEY, serializeProfile(make({ name: 'Draft' })));
  assert.equal(loadProfile(), null);
});

test('clearing stops the maker draft from coming back', () => {
  localStorage.setItem(MAKER_KEY, serializeProfile(make({ name: 'Draft' })));
  clearProfile();
  assert.equal(loadProfile(), null);
  assert.ok(localStorage.getItem(MAKER_KEY), 'the web maker\'s own draft is left alone');
});

test('callsign fits the 16-char pilot name', () => {
  assert.equal(callsign({ name: '  Wren   of the  Long Road ' }), 'Wren of the Long');
  assert.equal(callsign({ name: '' }), 'Pilot');
});

test('epithet comes from a stat that stands out; stats stay cosmetic', () => {
  assert.equal(epithet(make()), '');
  assert.equal(epithet(make({ stats: { str: 6, luck: 6 } })), '');
  assert.equal(epithet(make({ stats: { str: 7, luck: 9 } })), 'the Lucky');
  assert.equal(epithet(make({ stats: { dex: 8, cha: 8 } })), 'Quickhand', 'ties go to the first stat');
  assert.match(statLine(make()), /^STR 5 · DEX 5 · CON 5 · INT 5 · WIS 5 · CHA 5 · LUCK 5$/);
});

test('the HUD face reacts to hits, kills and wounds, then settles', () => {
  const m = new FaceMood(make());
  assert.equal(m.update(0.016, { hp: 100, kills: 0 }), 'smug');
  assert.equal(m.update(0.016, { hp: 90, kills: 0 }), 'shout');
  assert.equal(m.update(1, { hp: 90, kills: 0 }), 'smug');
  assert.equal(m.update(0.016, { hp: 60, kills: 0 }), 'surprised', 'a big hit');
  assert.equal(m.update(1, { hp: 60, kills: 1 }), 'smug');
  assert.equal(m.update(2, { hp: 40, kills: 1 }), 'shout');
  assert.equal(m.update(1, { hp: 40, kills: 1 }), 'smug');
  m.update(0, { hp: 30, kills: 1 });
  assert.equal(m.update(1, { hp: 30, kills: 1 }), 'sad', 'badly hurt');
});

test('CHA and CON only change which face shows', () => {
  const m = new FaceMood(make({ stats: { cha: 8, con: 8 } }));
  m.update(0, { hp: 100, kills: 0 });
  assert.equal(m.update(0, { hp: 100, kills: 1 }), 'laugh');
  assert.equal(m.update(2, { hp: 20, kills: 1 }), 'surprised');
  assert.equal(m.update(1, { hp: 20, kills: 1 }), 'angry');
});
