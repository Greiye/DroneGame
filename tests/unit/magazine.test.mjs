import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMagazine, looseBolt, magReadout, FEEDS, BOLT_TRACER } from '../../src/game/magazine.js';
import { PARTS } from '../../src/bots/parts.js';
import { LOADOUT_WEAPONS } from '../../src/game/loadout.js';

test('reload tops the magazine up from the spare bolts', () => {
  assert.deepEqual(loadMagazine(7, 30, 210), { mag: 30, reserve: 187, took: 23 });
  assert.deepEqual(loadMagazine(0, 12, 72), { mag: 12, reserve: 60, took: 12 });
});

test('reload with too few spares loads what there is', () => {
  assert.deepEqual(loadMagazine(2, 6, 3), { mag: 5, reserve: 0, took: 3 });
  assert.deepEqual(loadMagazine(0, 30, 0), { mag: 0, reserve: 0, took: 0 });
});

test('reload of a full magazine takes nothing', () => {
  assert.deepEqual(loadMagazine(30, 30, 90), { mag: 30, reserve: 90, took: 0 });
  // A modded-down cap never spits bolts back out.
  assert.deepEqual(loadMagazine(10, 8, 5), { mag: 10, reserve: 5, took: 0 });
});

test('a Sparrow crossbow reloads from an endless hopper', () => {
  const r = loadMagazine(0, 15, Infinity);
  assert.equal(r.mag, 15);
  assert.equal(r.reserve, Infinity);
});

test('loosing bolts empties the magazine and calls for a reload on the last one', () => {
  let mag = 3, reloads = 0, fired = 0;
  for (let i = 0; i < 5; i++) {
    const s = looseBolt(mag, 10);
    if (s.fired) fired++;
    if (s.fired && s.reload) reloads++;
    mag = s.mag;
  }
  assert.equal(fired, 3);
  assert.equal(reloads, 1);
  assert.equal(mag, 0);
});

test('an empty magazine looses nothing, and with no spares no reload is due', () => {
  assert.deepEqual(looseBolt(0, 0), { fired: false, mag: 0, reload: false });
  assert.deepEqual(looseBolt(1, 0), { fired: true, mag: 0, reload: false });
  assert.equal(looseBolt(0, 5).reload, true);
});

test('magazine readout shows bolts left or RELOAD', () => {
  assert.equal(magReadout(4, 15, false), '4/15');
  assert.equal(magReadout(0, 6, true), 'RELOAD');
});

test('a full drone magazine cycle: 15 loosed, one reload, 15 again', () => {
  const cap = 15;
  let mag = cap, reloading = false, loosed = 0;
  for (let i = 0; i < 40 && loosed < 30; i++) {
    if (reloading) { mag = loadMagazine(mag, cap, Infinity).mag; reloading = false; continue; }
    const s = looseBolt(mag);
    if (s.fired) loosed++;
    mag = s.mag; reloading = s.reload;
  }
  assert.equal(loosed, 30);
});

const tools = PARTS.tools || Object.values(PARTS).flat().filter((p) => p.kind);
const xbTools = Object.values(PARTS).flat().filter((p) => p.kind === 'gun');

test('no guns on the Sparrow: its shooting tools are magazine crossbows', () => {
  assert.equal(xbTools.length, 2);
  for (const p of xbTools) {
    assert.match(p.name, /^Crossbow, /, p.id);
    assert.doesNotMatch(`${p.name} ${p.desc}`, /\b(gun|pistol|revolver|rounds?)\b/i, p.id);
    assert.ok(FEEDS[p.feed], `${p.id} feed`);
    assert.ok(p.ammo > 0 && p.reload > 0, `${p.id} magazine and reload`);
  }
  assert.ok(tools.length > 0);
});

test('the Sparrow crossbows keep the old guns\' stats (balance unchanged)', () => {
  const by = Object.fromEntries(xbTools.map((p) => [p.id, p]));
  const pick = (p) => ({ mass: p.mass, damage: p.damage, rate: p.rate, ammo: p.ammo, reload: p.reload, recoil: p.recoil, spread: p.spread });
  assert.deepEqual(pick(by['tool-pistol']), { mass: 0.6, damage: 25, rate: 4, ammo: 15, reload: 1.5, recoil: 0.5, spread: 0.012 });
  assert.deepEqual(pick(by['tool-revolver']), { mass: 0.9, damage: 80, rate: 1.1, ammo: 6, reload: 2.5, recoil: 2.2, spread: 0.004 });
});

test('no guns in the arming list: every ranged weapon is a crossbow, weights unchanged', () => {
  const all = Object.values(LOADOUT_WEAPONS).flat();
  for (const w of all) assert.doesNotMatch(`${w.name} ${w.desc}`, /\b(gun|guns|pistol|shotgun|rifle|carbine|rounds?|pellets?)\b/i, w.id);
  const kg = Object.fromEntries(all.map((w) => [w.id, w.kg]));
  assert.deepEqual({ rifle: kg.rifle, pistol: kg.pistol, shotgun: kg.shotgun }, { rifle: 3.4, pistol: 0.9, shotgun: 3.6 });
  for (const id of ['rifle', 'pistol', 'shotgun']) assert.match(all.find((w) => w.id === id).desc, /crossbow/i, id);
});

test('bolt streaks have their own colour', () => {
  assert.equal(typeof BOLT_TRACER, 'number');
});
