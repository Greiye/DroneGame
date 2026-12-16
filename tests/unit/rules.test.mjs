/* The hit, armour, bolt, rebel and ballast rules that the game and the deterministic replays share. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BODY_PARTS, randomPart, partAtHeight, woundHit } from '../../src/game/wounds.js';
import { boltEffect, ARMOUR } from '../../src/game/crossbow.js';
import { mercHitChance, mercBoltDamage, MAX_HIT } from '../../src/game/mercs.js';
import { DIVE_RATE, subDepthStep, subBallastForce, subThrust, subPower } from '../../src/bots/ballast.js';
import { seeded, stream } from '../../src/sim/rng.js';

test('randomPart follows the part weights and stays on the body', () => {
  const R = seeded(1), n = {};
  for (let i = 0; i < 20000; i++) { const k = randomPart(R); n[k] = (n[k] || 0) + 1; }
  assert.deepEqual(Object.keys(n).sort(), Object.keys(BODY_PARTS).sort());
  assert.ok(Math.abs(n.torso / 20000 - 0.45) < 0.02);
  assert.ok(Math.abs(n.head / 20000 - 0.09) < 0.01);
  assert.equal(randomPart(() => 0), 'torso');
  assert.equal(randomPart(() => 0.999999), 'legR');
});

test('partAtHeight maps height and side to a part, and a crouch squashes the body', () => {
  assert.equal(partAtHeight(1.6, 0), 'head');
  assert.equal(partAtHeight(1.2, 0), 'torso');
  assert.equal(partAtHeight(1.2, 0.3), 'armR');
  assert.equal(partAtHeight(1.2, -0.3), 'armL');
  assert.equal(partAtHeight(0.5, -0.1), 'legL');
  assert.equal(partAtHeight(1.2, 0, true), 'head');
});

test('armour soaks its share and wears out', () => {
  const armor = { torso: { protect: 0.5, dur: 6 } };
  const a = woundHit(20, 'torso', armor);
  assert.equal(a.total, 14); // 6 soaked (capped by durability), 14 through at torso x1
  assert.equal(armor.torso.dur, 0);
  assert.deepEqual(a.hits, [{ k: 'torso', dd: 14, broke: true }]);
  assert.equal(woundHit(20, 'torso', armor).total, 20);
});

test('falls ignore armour; a crippled head takes half again; blasts spread over the body', () => {
  const armor = { legL: { protect: 1, dur: 100 }, legR: { protect: 1, dur: 100 } };
  assert.equal(woundHit(10, 'legs', armor, { cause: 'Fell' }).total, 5);
  assert.equal(armor.legL.dur, 100);
  assert.equal(woundHit(10, 'head', {}, { headCrippled: true }).total, 30);
  const b = woundHit(100, 'blast', {});
  assert.equal(b.hits.length, 6);
  assert.ok(Math.abs(b.hits.reduce((s, h) => s + h.dd, 0) - 105) < 1e-9);
});

test('bolt effect: armour scaling, exposed crawlers, perched flyers, blinding and laming', () => {
  assert.deepEqual(boltEffect('walker', { dist: 60 }), { k: ARMOUR.walker, blind: false, lame: false });
  assert.equal(boltEffect('crawler', { hpFrac: 0.4, dist: 60 }).k, 1.4);
  assert.equal(boltEffect('hk', { speed: 0, dist: 60, flyer: true }).k, ARMOUR.hk * 1.5);
  assert.deepEqual(boltEffect('heavy', { headshot: true, dist: 20 }), { k: 0.3, blind: true, lame: false });
  assert.equal(boltEffect('runner', { dist: 10 }).lame, true);
  assert.equal(boltEffect('hk', { dist: 10, flyer: true }).lame, false);
});

test('rebel hit chance and bolt damage', () => {
  const K = { acc: 0.1, dmgE: 20, silent: true };
  assert.equal(mercHitChance(K, 0), MAX_HIT);
  assert.ok(Math.abs(mercHitChance(K, 130) - 0.5) < 1e-9);
  assert.equal(mercBoltDamage({ dmgE: 20 }, 'walker'), 20);
  assert.equal(mercBoltDamage(K, 'walker'), 20 * ARMOUR.walker);
  assert.equal(mercBoltDamage(K, 'crawler', 0.4), 20 * ARMOUR.crawler * 3.5);
});

test('sub depth setpoint moves at DIVE_RATE and stays in the water', () => {
  const env = { floor: -6, y: -2, wl: 0 };
  assert.equal(subDepthStep(-2, -1, 0.1, env), -2 - DIVE_RATE * 0.1);
  assert.equal(subDepthStep(-2.9, -1, 1, env), -3); // a metre ahead of the hull at most
  assert.equal(subDepthStep(-0.2, 1, 1, { floor: -6, y: -0.2, wl: 0 }), -0.15);
  assert.equal(subDepthStep(-5.9, -1, 1, { floor: -6, y: -5.9, wl: 0 }), -6);
});

test('ballast holds a hull at its setpoint and thrust/power follow the throttle', () => {
  assert.equal(subBallastForce({ m: 2, G: 9.81, floatF: 5, depth: -3, y: -3, vy: 0, submerged: 1 }), 2 * 9.81 - 5);
  assert.ok(subBallastForce({ m: 2, G: 9.81, floatF: 0, depth: -2, y: -3, vy: 0, submerged: 1 }) > 2 * 9.81);
  assert.equal(subThrust(1, 10), 10);
  assert.equal(subThrust(-1, 10), -6);
  assert.ok(Math.abs(subThrust(1, 10, true, 0.5) - 6.75) < 1e-9);
  assert.equal(subPower(0, 0), 3);
  assert.equal(subPower(10, -1), 29);
});

test('seeded streams repeat and differ per actor', () => {
  const a = seeded(42), b = seeded(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.notEqual(stream(42, 'falconer')(), stream(42, 'sparrow')());
});
