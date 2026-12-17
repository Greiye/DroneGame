/* Pacing director (src/ai/director.js) and the alert map asking it before sending hunt waves. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Director, PACING, playerStress } from '../../src/ai/director.js';
import { AlertMap } from '../../src/ai/alert.js';

const run = (d, seconds, s, dt = 0.5) => { for (let t = 0; t < seconds; t += dt) d.update(dt, s); };

test('a heavy fight pushes it to peak, then relax; quiet brings it back to build', () => {
  const d = new Director();
  assert.equal(d.phase, 'build');
  run(d, 4, { health: 0.5, hunters: 3, hurt: 0.05 });
  assert.equal(d.phase, 'peak');
  run(d, PACING.PEAK_S, { health: 0.5, hunters: 2 });
  assert.equal(d.phase, 'relax');
  assert.equal(d.allowWave(), false);
  run(d, PACING.RELAX_S + 40, { health: 1, ammo: 1 });
  assert.equal(d.phase, 'build');
  assert.equal(d.allowWave(), true);
});

test('low health keeps it in relax however quiet it gets', () => {
  const d = new Director();
  d.go('relax');
  run(d, 120, { health: 0.4, ammo: 1 });
  assert.equal(d.phase, 'relax');
});

test('waves come sooner and bigger for a rested player, smaller for a strained one', () => {
  const d = new Director();
  assert.ok(d.delay(55) < 55);
  run(d, PACING.QUIET_S + 1, { health: 1 });
  assert.equal(d.size(2), 3);
  d.level = 0.7; d.quietT = 0;
  assert.equal(d.size(2), 1);
  assert.ok(d.delay(55) > 55);
});

test('playerStress reads health, damage this frame and ammo, and tolerates a missing player', () => {
  const h = { alive: true, hp: 60, maxHp: 100, weapon: 'pistol', ammo: { pistol: { mag: 6, reserve: 36 } } };
  const s = playerStress(h, 80, 2, 1, { pistol: { mag: 12, reserve: 72 } });
  assert.equal(s.health, 0.6); assert.equal(s.hurt, 0.2); assert.equal(s.ammo, 0.5); assert.equal(s.hunters, 2); assert.equal(s.kills, 1);
  assert.deepEqual(playerStress(null), { health: 1, ammo: 1, hurt: 0, hunters: 0, kills: 0 });
});

test('the alert map sends no hunt wave while the director says relax', () => {
  const spawned = [];
  const g = {
    net: null, world: { groundAt: () => 0 }, hud: { toast() {} }, human: null, warfront: null, director: new Director(),
    enemies: { list: [], targetCount: 40, pickType: () => 'walker', spawnRandom: (type) => { const e = { type, position: { constructor: function (x, y, z) { Object.assign(this, { x, y, z }); } } }; spawned.push(e); return e; } },
  };
  const a = new AlertMap(g);
  a.raise({ x: 0, z: 0 }, 2.5);
  g.director.go('relax');
  for (let i = 0; i < 60; i++) a.update(1);
  assert.equal(spawned.length, 0);
  g.director.go('build');
  a.update(0.1);
  assert.ok(spawned.length >= 2);
  assert.equal(g.director.waves, 1);
});
