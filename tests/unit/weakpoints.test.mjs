import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zoneAt, freshPlates, strike, exposed, zoneMult, localHit, WEAK, PLATE_BIT, PRY, EXPOSED_K } from '../../src/enemies/weakpoints.js';
import { boltEffect, ARMOUR } from '../../src/game/crossbow.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('humanoid zones: sensor, knee, leg, arm, chest from the front, back from behind', () => {
  assert.equal(zoneAt('humanoid', { h: 1.6 }), 'sensor');
  assert.equal(zoneAt('humanoid', { h: 1.3 }, true), 'sensor', 'a crouched head is lower');
  assert.equal(zoneAt('humanoid', { h: 0.5 }), 'knee');
  assert.equal(zoneAt('humanoid', { h: 0.2 }), 'leg');
  assert.equal(zoneAt('humanoid', { h: 0.7 }), 'leg');
  assert.equal(zoneAt('humanoid', { h: 1.1, side: 0.3 }), 'arm');
  assert.equal(zoneAt('humanoid', { h: 1.1, front: 1 }), 'chest');
  assert.equal(zoneAt('humanoid', { h: 1.1, front: -1 }), 'back');
});

test('crawler and flyer zones', () => {
  assert.equal(zoneAt('crawler', { h: 0.2 }), 'joint');
  assert.equal(zoneAt('crawler', { h: 0.8, front: 1 }), 'shell');
  assert.equal(zoneAt('crawler', { h: 0.8, front: -1 }), 'vent');
  assert.equal(zoneAt('flyer', { r: 0.9 }), 'rotor');
  assert.equal(zoneAt('flyer', { r: 0.2 }), 'core');
});

test('a knee hit takes the joint bonus; a sensor hit adds nothing (the headshot rule covers it)', () => {
  const s = freshPlates();
  close(strike('walker', 'knee', 10, s).dmg, 15);
  close(strike('walker', 'sensor', 10, s).dmg, 10);
  close(strike('crawler', 'joint', 10, s).dmg, 15);
});

test('an unplated back is the power core: bonus damage, and bolts count it as bare', () => {
  const s = freshPlates();
  close(strike('walker', 'back', 10, s).dmg, 16);
  assert.ok(exposed('walker', 'back', s));
  assert.ok(!exposed('walker', 'chest', s), 'the chest plate is still on');
});

test('a plate soaks its share until hits pry it off, then the zone is bare', () => {
  const s = freshPlates();
  const a = strike('walker', 'chest', 20, s);
  close(a.dmg, 20 * (1 - WEAK.walker.plates.chest.soak));
  assert.equal(a.plate, 'chest');
  assert.equal(a.knocked, null);
  assert.equal(s.hp.chest, 25);
  const b = strike('walker', 'chest', 30, s);
  assert.equal(b.knocked, 'chest');
  assert.ok(s.off & PLATE_BIT.chest);
  const c = strike('walker', 'chest', 20, s);
  assert.equal(c.plate, null);
  close(c.dmg, 25, 1e-9);
  assert.ok(exposed('walker', 'chest', s));
});

test('a bolt pries with its raw damage, not the armour-reduced damage', () => {
  const s = freshPlates();
  const k = boltEffect('walker', {}).k;
  const raw = 60;
  strike('walker', 'chest', raw * k, s, { pry: raw * PRY });
  assert.equal(s.hp.chest, WEAK.walker.plates.chest.hp - raw * PRY);
  const knocked = strike('walker', 'chest', raw * k, s, { pry: raw * PRY }).knocked;
  assert.equal(knocked, 'chest', 'two crossbow bolts pry an Ironclad chest plate off');
});

test("a Siegebreaker's back plate guards its core: soaked hard until it falls, then the core takes 2.5×", () => {
  const s = freshPlates();
  close(strike('heavy', 'back', 40, s).dmg, 40 * 0.15, 1e-9);
  strike('heavy', 'back', 100, s);
  assert.ok(s.off & PLATE_BIT.back);
  close(strike('heavy', 'back', 40, s).dmg, 100);
  assert.ok(exposed('heavy', 'back', s));
});

test('a Testudo shell soaks until cracked; its rear vent is always bare', () => {
  const s = freshPlates();
  close(strike('crawler', 'shell', 20, s).dmg, 8, 1e-9);
  assert.ok(exposed('crawler', 'vent', s));
  close(strike('crawler', 'vent', 10, s).dmg, 14, 1e-9);
  strike('crawler', 'shell', 60, s);
  assert.ok(s.off & PLATE_BIT.shell);
  close(zoneMult('crawler', 'shell', s), WEAK.crawler.core);
});

test("a Wyvern's rotor takes bonus damage, soaks nothing, and can be shot out", () => {
  const s = freshPlates();
  close(strike('hk', 'rotor', 10, s).dmg, 14, 1e-9);
  const r = strike('hk', 'rotor', 70, s);
  assert.equal(r.knocked, 'rotor');
  assert.ok(!exposed('hk', 'rotor', s), 'a rotor is a part, not armour over a core');
});

test('machines without weak-point entries take plain damage', () => {
  const s = freshPlates();
  close(strike('swarmer', 'core', 7, s).dmg, 7);
  close(strike('nosuch', 'chest', 7, s).dmg, 7);
});

test('boltEffect: a bare zone raises the armour factor to the exposed one, never lowers it', () => {
  assert.equal(boltEffect('walker', { bare: false }).k, ARMOUR.walker);
  assert.equal(boltEffect('walker', { bare: true }).k, EXPOSED_K.walker);
  assert.equal(boltEffect('hk', { bare: true, speed: 20 }).k, ARMOUR.hk, 'a flyer keeps its higher factor');
});

test('localHit: front and back by the shot direction, scale divides height and side', () => {
  const m = { px: 0, py: 0, pz: 0, yaw: 0, scale: 1.35 }; // facing -z
  const fromFront = localHit({ x: 0, y: 1.35, z: -0.3 }, m, { x: 0, z: 1 });
  assert.ok(fromFront.front > 0);
  close(fromFront.h, 1);
  const fromBehind = localHit({ x: 0, y: 1.35, z: 0.3 }, m, { x: 0, z: -1 });
  assert.ok(fromBehind.front < 0);
  const byPoint = localHit({ x: 0, y: 1, z: 0.3 }, m);
  assert.ok(byPoint.front < 0, 'without a direction, a point behind the centre is the back');
});
