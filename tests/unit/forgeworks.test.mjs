import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORGE_SHOPS, SHOP_IDS, forgeMods, forgeAmmo, rescaleHp, nearestForge, layoutShops, NO_MODS } from '../../src/game/forgeworks.js';

test('four shops, one job each: frame, optics, armour, weapons', () => {
  assert.deepEqual(SHOP_IDS, ['frame', 'optics', 'armour', 'weapons']);
  for (const s of FORGE_SHOPS) assert.ok(s.hp > 0 && s.name && s.fell);
});

test('a standing forge changes nothing', () => {
  assert.deepEqual(forgeMods([]), { ...NO_MODS });
  assert.deepEqual(forgeMods(new Set()), { ...NO_MODS });
});

test('each fallen shop weakens only its own stat', () => {
  const f = forgeMods(['frame']);
  assert.ok(f.hp < 1 && f.speed < 1);
  assert.equal(f.detect, 1); assert.equal(f.taken, 1); assert.equal(f.ammo, 1);
  const o = forgeMods(['optics']);
  assert.ok(o.detect < 1 && o.spread > 1); assert.equal(o.hp, 1);
  assert.ok(forgeMods(['armour']).taken > 1);
  assert.ok(forgeMods(['weapons']).ammo < 1);
});

test('shops stack, and the core stops rearming', () => {
  const all = forgeMods([...SHOP_IDS, 'core']);
  assert.ok(all.hp < 1 && all.detect < 1 && all.taken > 1 && all.ammo < 1);
  assert.equal(all.rearm, false);
  assert.equal(forgeMods(SHOP_IDS).rearm, true);
});

test('ammo and hp rescale sensibly', () => {
  assert.equal(forgeAmmo(20, forgeMods(['weapons'])), 10);
  assert.equal(forgeAmmo(1, forgeMods(['weapons'])), 1);
  assert.equal(forgeAmmo(Infinity, forgeMods(['weapons'])), Infinity);
  assert.equal(rescaleHp(50, 100, 75), 37.5);
});

test('nearest forge', () => {
  assert.equal(nearestForge([], 0, 0), -1);
  assert.equal(nearestForge([{ x: 0, z: 0 }, { x: 100, z: 0 }], 80, 5), 1);
});

test('layout: four separate shops round the hall, facing it, deterministic', () => {
  const a = layoutShops(10, 20, () => true, 0.5), b = layoutShops(10, 20, () => true, 0.5);
  assert.deepEqual(a, b);
  assert.equal(a.length, 4);
  for (const s of a) { const d = Math.hypot(s.x - 10, s.z - 20); assert.ok(d >= 15 && d <= 23); }
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z) >= 10);
  const blocked = layoutShops(0, 0, () => false);
  assert.equal(blocked.length, 4);
});
