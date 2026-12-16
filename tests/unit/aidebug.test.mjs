/* The AI debug overlay's shapes (src/ui/aiDebug.js describe()): what it draws for one machine. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { describe, pacing } from '../../src/ui/aiDebug.js';

const machine = (o = {}) => ({
  id: 7, type: 'walker', T: { name: 'Ironclad', kind: 'humanoid', detect: 120, scale: 1 }, hp: 60, maxHp: 100,
  position: new THREE.Vector3(0, 0, 0), forward: new THREE.Vector3(0, 0, -1), action: 'In cover', role: 'leader',
  seenT: 3, memory: 18, visible: false, ...o,
});

test('label names the machine, its action and its memory of the target', () => {
  const e = machine({ target: { kind: 'human' }, lastSeen: new THREE.Vector3(5, 0, 5) });
  const label = describe(e).find((s) => s.kind === 'label');
  assert.deepEqual(label.lines.slice(0, 3), ['Ironclad #7 · leader', 'In cover', 'lost human · 3.0/18 s']);
});

test('the last-sighting marker fades as the search memory runs out', () => {
  const at = (seenT) => describe(machine({ target: { kind: 'human' }, lastSeen: new THREE.Vector3(5, 0, 5), seenT })).find((s) => s.kind === 'dot').alpha;
  assert.ok(at(2) > at(10));
  assert.equal(at(99), 0.1);
  assert.equal(describe(machine({ target: { kind: 'human' }, lastSeen: new THREE.Vector3(), visible: true })).find((s) => s.kind === 'dot').alpha, 1);
});

test('a chosen cover spot is drawn with its peek spot', () => {
  const e = machine({ cover: { pos: new THREE.Vector3(3, 0, 0), peek: new THREE.Vector2(4, 1) } });
  const shapes = describe(e);
  assert.ok(shapes.some((s) => s.kind === 'poly' && s.close && s.pts.length === 4));
  assert.ok(shapes.some((s) => s.kind === 'dot' && s.at.x === 4 && s.at.z === 1));
});

test('sight is a ring without a field of view, a cone with one', () => {
  const ringPts = describe(machine()).find((s) => s.kind === 'poly' && s.close).pts;
  assert.equal(ringPts.length, 28);
  const cone = describe(machine({ fov: Math.PI / 2 })).find((s) => s.fill);
  assert.ok(cone, 'cone is filled');
  assert.equal(cone.pts.length, 14);
});

test('optional fields show when later AI fills them', () => {
  const label = describe(machine({ utility: { cover: 0.8, flank: 0.4, push: 0.1, retreat: 0.05 }, morale: 0.5, broken: 8 })).find((s) => s.kind === 'label');
  assert.ok(label.lines.includes('cover 0.80 flank 0.40 push 0.10'));
  assert.ok(label.lines.includes('morale 50%'));
  assert.ok(label.lines.at(-1).endsWith('broken legs'));
});

test('label shows a machine closing ranks, and the footer shows the pacing phase', () => {
  const label = describe(machine({ closeRanks: 12.2 })).find((s) => s.kind === 'label');
  assert.ok(label.lines.includes('closing ranks 13s'));
  assert.equal(pacing({ phase: 'relax', level: 0.42 }), ' · pacing relax · stress 42%');
  assert.equal(pacing(null), '');
});

test('label shows a machine\'s senses and injuries', () => {
  const label = describe(machine({ sense: '200° · ground 22 m', inj: { blind: false, lame: true, desperate: true, clawsOnly: false, bare: false } })).find((s) => s.kind === 'label');
  assert.ok(label.lines.includes('senses 200° · ground 22 m'));
  assert.ok(label.lines.includes('hurt: lame, desperate'));
});

test('label shows a scout calling and a Mangonel without marks', () => {
  const scout = describe(machine({ call: { calling: true, t: 2.2 } })).find((s) => s.kind === 'label');
  assert.ok(scout.lines.includes('calling a wave in 3s'));
  const gun = describe(machine({ T: { name: 'Mangonel', kind: 'humanoid', detect: 90, scale: 1.25, artillery: true }, action: 'Patrolling' })).find((s) => s.kind === 'label');
  assert.ok(gun.lines.includes('no fresh mark: blind'));
});
