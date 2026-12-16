/* Damage-driven behaviour (src/ai/injury.js): broken parts change what a machine chooses. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { injuries, bias, hearK } from '../../src/ai/injury.js';
import { PART_BIT } from '../../src/enemies/parts-bits.js';

const gun = { W: { proj: 'bullet' }, ammo: 10 }, claws = { W: { proj: 'melee' }, ammo: Infinity };
const base = { retreat: 0.3, cover: 0.5, flank: 0.6, suppress: 0.4, push: 0.4, callHelp: 0.2 };

test('an intact machine has no injuries and keeps its scores', () => {
  const inj = injuries({ broken: 0, weapons: [gun], hp: 100, maxHp: 100 });
  assert.deepEqual(Object.values(inj).filter(Boolean), []);
  assert.deepEqual(bias(base, inj), base);
  assert.equal(hearK(inj), 1);
});

test('a blinded machine stops advancing, rakes and listens harder', () => {
  const inj = injuries({ broken: PART_BIT.head, weapons: [gun], hp: 100, maxHp: 100 });
  assert.equal(inj.blind, true);
  const s = bias(base, inj);
  assert.ok(s.push < base.push && s.flank < base.flank && s.suppress > base.suppress);
  assert.equal(hearK(inj), 1.6);
});

test('lame machines stop flanking and running; badly hurt ones get desperate', () => {
  const lame = injuries({ broken: PART_BIT.legs, weapons: [gun], hp: 80, maxHp: 100 });
  assert.equal(lame.lame, true); assert.equal(lame.desperate, false);
  const s = bias(base, lame);
  assert.ok(s.flank < 0.1 && s.retreat < 0.1);
  const des = injuries({ broken: PART_BIT.legs, weapons: [gun], hp: 40, maxHp: 100 });
  assert.equal(des.desperate, true);
  assert.ok(bias(base, des).push > bias(base, lame).push);
});

test('a gunner left with only claws closes in and stops suppressing', () => {
  const inj = injuries({ broken: PART_BIT.armR, weapons: [claws], hp: 100, maxHp: 100 });
  assert.equal(inj.clawsOnly, true);
  const s = bias(base, inj);
  assert.equal(s.suppress, 0);
  assert.ok(s.push > base.push && s.cover < base.cover);
  // Gun arm gone but a second gun still carried: not claws-only.
  assert.equal(injuries({ broken: PART_BIT.armR, weapons: [gun, claws], hp: 100, maxHp: 100 }).clawsOnly, false);
});

test('a knocked-off armour plate makes it careful; scores stay within 0..1', () => {
  const inj = injuries({ broken: 0, plates: { off: 1 }, weapons: [gun], hp: 100, maxHp: 100 });
  assert.equal(inj.bare, true);
  const s = bias({ ...base, cover: 0.95 }, inj);
  assert.equal(s.cover, 1);
  assert.ok(s.push < base.push);
  assert.equal(bias(null, inj), null);
});
