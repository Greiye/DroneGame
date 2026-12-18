import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAIT, freshGait, gaitStep, IDLE, START, MOVE, STOP, PIVOT, LAND_LIGHT, STUMBLE } from '../../src/game/gait.js';

const dt = 1 / 60;
const tick = (G, n, s) => { for (let i = 0; i < n; i++) gaitStep(G, dt, { target: 5.6, grounded: true, land: 0, inX: 0, inZ: 0, inMag: 0, vx: 0, vz: 0, ...s }); return G; };

test('idle -> start -> move as you push off and pick up speed', () => {
  const G = freshGait();
  tick(G, 1, { inMag: 1, inZ: -1 });
  assert.equal(G.state, START);
  tick(G, 1, { inMag: 1, inZ: -1, vz: -4 });
  assert.equal(G.state, MOVE);
});

test('start times out into move even against a wall', () => {
  const G = tick(freshGait(), 1, { inMag: 1, inZ: -1 });
  tick(G, Math.ceil(GAIT.START_MAX_T / dt) + 1, { inMag: 1, inZ: -1, vz: -0.1 });
  assert.equal(G.state, MOVE);
});

test('letting go at speed plants a stop, then idles', () => {
  const G = tick(freshGait(), 2, { inMag: 1, inZ: -1, vz: -5 });
  tick(G, 1, { inMag: 0, vz: -5 });
  assert.equal(G.state, STOP);
  tick(G, 1, { inMag: 0, vz: -0.1 });
  assert.equal(G.state, IDLE);
});

test('hysteresis: input hovering between the thresholds does not flicker', () => {
  const G = tick(freshGait(), 30, { inMag: 1, inZ: -1, vz: -1 });
  const s = G.state;
  assert.equal(s, MOVE);
  tick(G, 30, { inMag: 0.17, inZ: -1, vz: -1 });
  assert.equal(G.state, s);
});

test('reversing hard at speed pivots, brakes, then restarts; cooldown blocks a repeat', () => {
  const G = tick(freshGait(), 3, { inMag: 1, inZ: -1, vz: -8 });
  tick(G, 1, { inMag: 1, inZ: 1, vz: -8 });
  assert.equal(G.state, PIVOT);
  assert.equal(G.brake, true);
  tick(G, Math.ceil(GAIT.PIVOT_T / dt) + 1, { inMag: 1, inZ: 1, vz: -6 });
  assert.ok(G.state === START || G.state === MOVE);
  assert.equal(G.brake, false);
  tick(G, 1, { inMag: 1, inZ: 1, vz: -6 });
  assert.notEqual(G.state, PIVOT, 'cooldown');
});

test('no pivot when slow or turning less than the dot threshold', () => {
  const slow = tick(freshGait(), 3, { inMag: 1, inZ: -1, vz: -3 });
  tick(slow, 1, { inMag: 1, inZ: 1, vz: -3 });
  assert.notEqual(slow.state, PIVOT);
  const side = tick(freshGait(), 3, { inMag: 1, inZ: -1, vz: -8 });
  tick(side, 1, { inMag: 1, inX: 1, vz: -8 });
  assert.notEqual(side.state, PIVOT);
});

test('landings are gated on impact speed', () => {
  const soft = tick(freshGait(), 1, { land: 2 });
  assert.equal(soft.state, IDLE);
  const light = tick(freshGait(), 1, { land: 5.6 });
  assert.equal(light.state, LAND_LIGHT);
  const hard = tick(freshGait(), 1, { land: 9 });
  assert.equal(hard.state, STUMBLE);
  tick(hard, 10, {});
  assert.ok(hard.speedK < 1, 'stumbling slows you');
  tick(hard, Math.ceil(GAIT.STUMBLE_T / dt) + 30, {});
  assert.equal(hard.state, IDLE);
  assert.ok(hard.speedK > 0.97);
});

test('spring-shanks halves the stumble', () => {
  const G = tick(freshGait(), 1, { land: 9, stumbleK: 0.5 });
  tick(G, Math.ceil((GAIT.STUMBLE_T * 0.5) / dt) + 1, {});
  assert.notEqual(G.state, STUMBLE);
});

test('blend weights ease in over the blend window and sum to about one', () => {
  const G = tick(freshGait(), 1, { inMag: 1, inZ: -1 });
  assert.ok(G.w[START] > 0 && G.w[START] < 0.5, 'not snapped');
  const H = tick(freshGait(), Math.ceil(GAIT.BLEND_T / dt) + 1, { inMag: 0 });
  assert.ok(H.w[IDLE] > 0.94);
  assert.ok(Math.abs(G.w.reduce((a, b) => a + b, 0) - 1) < 1e-6);
  void STOP;
});
