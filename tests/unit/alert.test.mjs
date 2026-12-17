import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AlertMap, ALERT_NAMES } from '../../src/ai/alert.js';

class V { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } }

function fakeGame(over = {}) {
  const spawned = [];
  const toasts = [];
  const g = {
    net: null,
    enemies: {
      list: [], targetCount: 40,
      pickType: () => 'hound',
      spawnRandom: (type, opts) => { const e = { type, opts, position: new V() }; spawned.push(e); return e; },
    },
    world: { groundAt: () => 1.5 },
    hud: { toast: (m) => toasts.push(m) },
    human: null,
    warfront: null,
    ...over,
  };
  return { g, spawned, toasts };
}

test('four named levels', () => {
  assert.deepEqual(ALERT_NAMES, ['CALM', 'SUSPICIOUS', 'ALERT', 'LOCKDOWN']);
});

test('sectors are 120 m and floor negative coordinates', () => {
  const a = new AlertMap(fakeGame().g);
  assert.equal(a.key(0, 0), '0,0');
  assert.equal(a.key(119.9, 239.9), '0,1');
  assert.equal(a.key(-0.1, -120), '-1,-1');
});

test('unknown sectors read CALM', () => {
  assert.equal(new AlertMap(fakeGame().g).level({ x: 500, z: 500 }), 0);
});

test('raise lifts the sector and a quarter of it into the four neighbours', () => {
  const a = new AlertMap(fakeGame().g);
  a.raise({ x: 10, z: 10 }, 1);
  assert.equal(a.level({ x: 10, z: 10 }), 1);
  for (const [x, z] of [[130, 10], [-110, 10], [10, 130], [10, -110]]) assert.equal(a.level({ x, z }), 0.25);
  assert.equal(a.level({ x: 130, z: 130 }), 0, 'diagonals are untouched');
});

test('levels are capped at LOCKDOWN (3)', () => {
  const a = new AlertMap(fakeGame().g);
  for (let i = 0; i < 10; i++) a.raise({ x: 0, z: 0 }, 2);
  assert.equal(a.level({ x: 0, z: 0 }), 3);
  assert.equal(a.level({ x: 130, z: 0 }), 3);
});

test('cells remember their sector centre', () => {
  const a = new AlertMap(fakeGame().g);
  const c = a.cell(250, -10);
  assert.deepEqual([c.x, c.z], [300, -60]);
});

test('alert cools over time and lockdowns linger longer', () => {
  const { g } = fakeGame({ enemies: null });
  const a = new AlertMap(g);
  a.raise({ x: 0, z: 0 }, 1);       // 1.0: cools at 0.015/s
  a.update(10);
  assert.ok(Math.abs(a.level({ x: 0, z: 0 }) - 0.85) < 1e-9);
  const b = new AlertMap(g);
  b.raise({ x: 0, z: 0 }, 3);       // 3.0: cools at 0.008/s
  b.update(10);
  assert.ok(Math.abs(b.level({ x: 0, z: 0 }) - 2.92) < 1e-9);
});

test('level never goes below zero', () => {
  const a = new AlertMap(fakeGame({ enemies: null }).g);
  a.raise({ x: 0, z: 0 }, 0.1);
  a.update(1000);
  assert.equal(a.level({ x: 0, z: 0 }), 0);
});

test('no reinforcements below ALERT', () => {
  const { g, spawned } = fakeGame();
  const a = new AlertMap(g);
  a.raise({ x: 0, z: 0 }, 1.9);
  for (let i = 0; i < 100; i++) a.update(1);
  assert.equal(spawned.length, 0);
});

test('ALERT sends two hunters after the first 20 s, then every 55 s', () => {
  const { g, spawned } = fakeGame();
  const a = new AlertMap(g);
  a.raise({ x: 0, z: 0 }, 3); // high enough to stay >= 2 for the whole test
  a.cell(0, 0).lvl = 2.5;
  for (let t = 0; t < 19; t++) a.update(1);
  assert.equal(spawned.length, 0);
  a.update(1.01);
  assert.equal(spawned.length, 2);
  assert.ok(spawned.every((e) => e.opts.behavior === 'hunt'));
  for (const e of spawned) {
    assert.ok(e.heard instanceof V, 'hunters get a heard position near the sector');
    assert.equal(e.heard.y, 1.5);
    assert.ok(Math.abs(e.heard.x - 60) <= 20 && Math.abs(e.heard.z - 60) <= 20);
  }
});

test('LOCKDOWN sends three at a time and stops after six sent', () => {
  const { g, spawned } = fakeGame();
  const a = new AlertMap(g);
  a.raise({ x: 0, z: 0 }, 3);
  for (let t = 0; t < 400; t++) { a.cell(0, 0).lvl = 3; a.update(1); }
  const fromHome = spawned.filter((e) => Math.abs(e.heard.x - 60) <= 20 && Math.abs(e.heard.z - 60) <= 20);
  assert.equal(fromHome.length, 6, 'the cap of 6 per sector holds while it stays locked down');
});

test('clients never spawn reinforcements; only the host does', () => {
  const { g, spawned } = fakeGame({ net: { isHost: false } });
  const a = new AlertMap(g);
  a.raise({ x: 0, z: 0 }, 3);
  for (let t = 0; t < 100; t++) a.update(1);
  assert.equal(spawned.length, 0);
});

test('a crowded map gets no more reinforcements', () => {
  const { g, spawned } = fakeGame();
  g.enemies.list = new Array(54).fill({}); // >= 40 * 1.25 + 4
  const a = new AlertMap(g);
  a.raise({ x: 0, z: 0 }, 3);
  for (let t = 0; t < 100; t++) a.update(1);
  assert.equal(spawned.length, 0);
});

test('reinforcements leave from the factory door when there is one', () => {
  const door = new V(900, 0, 900);
  const { g, spawned } = fakeGame({ warfront: { factoryDoor: door } });
  const a = new AlertMap(g);
  a.raise({ x: 0, z: 0 }, 3);
  for (let t = 0; t < 25; t++) a.update(1);
  assert.ok(spawned.length > 0);
  assert.equal(spawned[0].opts.near, door);
});

test('the player is told when reinforcements are sent into their own alerted sector', () => {
  const { g, toasts } = fakeGame({ human: { pos: { x: 5, z: 5 } } });
  const a = new AlertMap(g);
  a.raise({ x: 0, z: 0 }, 3);
  for (let t = 0; t < 25; t++) a.update(1);
  assert.ok(toasts.some((m) => /reinforcements dispatched/.test(m) && /LOCKDOWN|ALERT/.test(m)));
});
