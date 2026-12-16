import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAMINA, maxStamina, regenK, groundAccel, freshStamina, spend, tickStamina, canSprint, canJump, breathing, swayDeg, swayAt, stepNoiseR } from '../../src/game/stamina.js';
import { COMFORT_KG } from '../../src/game/loadout.js';

const run = (st, secs, opts, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) tickStamina(st, dt, opts); return st; };

test('weight lowers how much stamina you have and how fast it returns, with floors', () => {
  assert.equal(maxStamina(COMFORT_KG), STAMINA.max);
  assert.ok(maxStamina(COMFORT_KG + 25) < maxStamina(COMFORT_KG + 5));
  assert.equal(maxStamina(500), STAMINA.max * 0.55);
  assert.equal(regenK(COMFORT_KG), 1);
  assert.equal(regenK(500), 0.45);
});

test('weight makes you slow to get going and to stop', () => {
  assert.equal(groundAccel(COMFORT_KG), 12);
  assert.ok(groundAccel(COMFORT_KG + 15) < 12);
  assert.equal(groundAccel(500), 12 * 0.45);
});

test('a light kit sprints about seven seconds before it is winded; a heavy one less', () => {
  const light = run(freshStamina(COMFORT_KG), 6.5, { sprinting: true, kg: COMFORT_KG });
  assert.ok(!light.winded && light.v > 0);
  run(light, 1, { sprinting: true, kg: COMFORT_KG });
  assert.ok(light.winded);
  const heavyKg = COMFORT_KG + 20, heavy = run(freshStamina(heavyKg), 5, { sprinting: true, kg: heavyKg });
  assert.ok(heavy.winded, 'about 20 kg over comfort runs out inside five seconds');
});

test('winded: no sprint and no jump until back to the recover mark; regen waits a moment', () => {
  const st = freshStamina();
  run(st, 10, { sprinting: true });
  assert.ok(st.winded && !canSprint(st) && !canJump(st));
  run(st, STAMINA.delay * 0.9, {});
  assert.equal(st.v, 0, 'nothing comes back during the delay');
  run(st, 1.5, {});
  assert.ok(st.v > 0 && st.winded, 'still winded below the recover mark');
  run(st, 2, {});
  assert.ok(!st.winded && canSprint(st));
});

test('jumps spend a lump; a winded jump is refused', () => {
  const st = freshStamina();
  assert.ok(spend(st, STAMINA.jump));
  assert.equal(st.v, STAMINA.max - STAMINA.jump);
  st.winded = true;
  assert.equal(spend(st, STAMINA.jump), false);
});

test('standing still recovers faster than walking', () => {
  const a = freshStamina(), b = freshStamina();
  a.v = b.v = 20;
  run(a, 2, {}); run(b, 2, { moving: true });
  assert.ok(a.v > b.v);
});

test('breathing and sway grow as you tire; prone steadies; hip sway is small', () => {
  const rested = freshStamina(), spent = freshStamina();
  spent.v = 0; spent.winded = true;
  assert.equal(breathing(rested).tired, 0);
  assert.equal(breathing(spent).tired, 1);
  assert.ok(breathing(spent).rate > breathing(rested).rate);
  assert.ok(swayDeg(spent) > 5 * swayDeg(rested));
  assert.ok(swayDeg(spent, { stance: 'prone' }) < swayDeg(spent, { stance: 'stand' }));
  assert.ok(swayDeg(spent, { ads: 0.25 }) < swayDeg(spent, { ads: 1 }));
  const s = swayAt(spent, 0.7, {});
  assert.ok(Number.isFinite(s.yaw) && Number.isFinite(s.pitch));
  assert.ok(Math.abs(s.yaw) <= swayDeg(spent) && Math.abs(s.pitch) <= swayDeg(spent));
});

test('machines hear heavier steps further, capped at +50%', () => {
  assert.equal(stepNoiseR(3, 'stand', false, COMFORT_KG), 10);
  assert.equal(stepNoiseR(0.2, 'stand', false, 40), 0);
  assert.ok(stepNoiseR(3, 'stand', false, COMFORT_KG + 10) > 10);
  assert.equal(stepNoiseR(8, 'stand', true, 500), 36);
  assert.equal(stepNoiseR(3, 'prone', false, COMFORT_KG), 1.5);
});
